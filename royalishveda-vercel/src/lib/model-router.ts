/**
 * RoyalishVeda v4.0 — Multi-Model Fallback Router (Phase A5)
 *
 * Provides 99.5%+ uptime on AI generation by automatically falling back
 * through a chain of models when the primary fails.
 *
 * Fallback chains:
 *   Short-form Video : Kling 3.0 → Runway Gen-4 → Static + Ken Burns
 *   Hero Video       : Veo 3.1  → Kling 3.0   → Luma Dream Machine
 *   Static Image     : Flux 1.1 Pro Ultra → DALL-E 3 → Ideogram 3
 *   Captions / Copy  : Gemini 1.5 Pro → Claude Sonnet 4 → GPT-4o
 *   Guardrails       : Claude Haiku → Gemini Flash 2.0 → GPT-4o Mini
 *   Embeddings       : text-embedding-3-small → Gemini embedding-001
 *
 * Model health is tracked in Supabase `model_health` table so we can
 * automatically skip recently-failing models.
 */

import { createClient } from "@supabase/supabase-js";

// ─────────────────────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────────────────────

export type ContentType =
  | "short_video"   // Reels, TikTok
  | "hero_video"    // Long-form brand video
  | "static_image"  // Pinterest pins, carousels
  | "caption"       // Text generation
  | "guardrail"     // Fast safety check
  | "embedding";    // Vector embedding for dedup

export type Platform = "instagram" | "tiktok" | "pinterest";

export type ModelChain = {
  primary: string;
  fallbacks: string[];
};

export type GenerationResult<T = Record<string, unknown>> = {
  success: boolean;
  model_used: string;
  result?: T;
  error?: string;
  fallback_count: number; // how many models were tried before success
};

// ─────────────────────────────────────────────────────────────────────────────
// Model chains
// ─────────────────────────────────────────────────────────────────────────────

const MODEL_CHAINS: Record<ContentType, ModelChain> = {
  short_video: {
    primary:   "fal-ai/kling-video/v2.1",
    fallbacks: ["runway-gen4", "static-ken-burns"],
  },
  hero_video: {
    primary:   "fal-ai/veo3",
    fallbacks: ["fal-ai/kling-video/v2.1", "luma-dream-machine"],
  },
  static_image: {
    primary:   "fal-ai/flux-pro/v1.1-ultra",
    fallbacks: ["dall-e-3", "ideogram-3"],
  },
  caption: {
    primary:   "gemini-1.5-pro",
    fallbacks: ["claude-sonnet-4", "gpt-4o"],
  },
  guardrail: {
    primary:   "claude-haiku",
    fallbacks: ["gemini-flash-2.0", "gpt-4o-mini"],
  },
  embedding: {
    primary:   "text-embedding-3-small",
    fallbacks: ["gemini-embedding-001"],
  },
};

// ─────────────────────────────────────────────────────────────────────────────
// Platform → content type mapping
// ─────────────────────────────────────────────────────────────────────────────

export function getContentType(
  platform: Platform,
  format: "reel" | "carousel" | "static" | "story" | "hero"
): ContentType {
  if (format === "hero") return "hero_video";
  if (format === "static" || format === "carousel") return "static_image";
  if (platform === "instagram" || platform === "tiktok") return "short_video";
  if (platform === "pinterest") return "static_image";
  return "short_video";
}

export function getModelChain(contentType: ContentType): ModelChain {
  return MODEL_CHAINS[contentType];
}

// ─────────────────────────────────────────────────────────────────────────────
// Model health tracker
// ─────────────────────────────────────────────────────────────────────────────

let _supabase: ReturnType<typeof createClient> | null = null;

function getSupabase() {
  if (!_supabase) {
    _supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    );
  }
  return _supabase;
}

async function recordModelSuccess(modelId: string) {
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await getSupabase().from("model_health").upsert(
      {
        model_id: modelId,
        last_success: new Date().toISOString(),
        consecutive_failures: 0,
      } as any,
      { onConflict: "model_id" }
    );
  } catch {
    // Non-fatal
  }
}

async function recordModelFailure(modelId: string, errorMsg: string) {
  try {
    const supabase = getSupabase();

    // Increment consecutive_failures using a function call
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data } = await supabase
      .from("model_health")
      .select("consecutive_failures")
      .eq("model_id", modelId)
      .single() as any;

    const currentFailures = ((data as any)?.consecutive_failures ?? 0) + 1;

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await supabase.from("model_health").upsert(
      {
        model_id: modelId,
        last_failure: new Date().toISOString(),
        last_error: errorMsg.slice(0, 500),
        consecutive_failures: currentFailures,
      } as any,
      { onConflict: "model_id" }
    );
  } catch {
    // Non-fatal
  }
}

/**
 * Returns true if a model should be skipped based on recent failure history.
 * Skip if: >3 consecutive failures AND last failure < 30 minutes ago.
 */
async function shouldSkipModel(modelId: string): Promise<boolean> {
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data } = await getSupabase()
      .from("model_health")
      .select("consecutive_failures, last_failure")
      .eq("model_id", modelId)
      .single() as any;

    if (!data) return false;

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const d = data as any;
    if (d.consecutive_failures >= 3 && d.last_failure) {
      const minutesSinceFailure =
        (Date.now() - new Date(d.last_failure).getTime()) / 60_000;
      return minutesSinceFailure < 30;
    }

    return false;
  } catch {
    return false; // If health check fails, try the model anyway
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Core: withFallback — wraps any async generation function
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Executes the provided generator function, automatically falling back
 * through the model chain on failure.
 *
 * @param contentType  What kind of content is being generated
 * @param generator    Function that receives a modelId and performs generation
 *
 * @example
 * const result = await withFallback("short_video", async (modelId) => {
 *   return await fal.queue.submit(modelId, { input: { prompt, aspect_ratio: "9:16" } });
 * });
 */
export async function withFallback<T>(
  contentType: ContentType,
  generator: (modelId: string) => Promise<T>
): Promise<GenerationResult<T>> {
  const chain = MODEL_CHAINS[contentType];
  const allModels = [chain.primary, ...chain.fallbacks];

  let fallbackCount = 0;

  for (const modelId of allModels) {
    // Check recent health before attempting
    const skip = await shouldSkipModel(modelId);
    if (skip) {
      console.warn(`[model-router] Skipping ${modelId} — recent failures`);
      fallbackCount++;
      continue;
    }

    try {
      console.log(
        `[model-router] Trying ${modelId} (attempt ${fallbackCount + 1}/${allModels.length})`
      );

      const result = await generator(modelId);

      await recordModelSuccess(modelId);

      if (fallbackCount > 0) {
        console.log(`[model-router] ✅ Succeeded with fallback model: ${modelId}`);
      } else {
        console.log(`[model-router] ✅ Succeeded with primary model: ${modelId}`);
      }

      return {
        success: true,
        model_used: modelId,
        result,
        fallback_count: fallbackCount,
      };
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : String(err);
      console.error(`[model-router] ❌ ${modelId} failed: ${errorMsg}`);

      await recordModelFailure(modelId, errorMsg);
      fallbackCount++;
    }
  }

  // All models exhausted
  console.error(
    `[model-router] 💀 All ${allModels.length} models failed for ${contentType}`
  );

  return {
    success: false,
    model_used: "none",
    error: `All models in fallback chain failed for ${contentType}`,
    fallback_count: fallbackCount,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Convenience: get current health status for dashboard display
// ─────────────────────────────────────────────────────────────────────────────

export type ModelHealthStatus = {
  model_id: string;
  status: "healthy" | "degraded" | "down";
  consecutive_failures: number;
  last_success: string | null;
  last_failure: string | null;
  last_error: string | null;
};

export async function getModelHealthStatuses(): Promise<ModelHealthStatus[]> {
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data } = await getSupabase()
      .from("model_health")
      .select("*")
      .order("model_id") as any;

    if (!data) return [];

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return (data as any[]).map((row) => ({
      model_id: row.model_id,
      status:
        row.consecutive_failures === 0
          ? "healthy"
          : row.consecutive_failures < 3
          ? "degraded"
          : "down",
      consecutive_failures: row.consecutive_failures ?? 0,
      last_success: row.last_success,
      last_failure: row.last_failure,
      last_error: row.last_error,
    }));
  } catch {
    return [];
  }
}
