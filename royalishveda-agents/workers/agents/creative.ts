/**
 * RoyalishVeda — Priya: Creative Agent (v4.0)
 * ─────────────────────────────────────────────────────────────────────────────
 * Triggered by: QStash message to POST /agents/creative with { briefId }
 *
 * Pipeline (LangGraph nodes):
 *   1. load_brief         → fetch content_brief from Supabase
 *   2. generate_copy      → Gemini 1.5 Pro → caption + image prompt (Zod validated)
 *   3. reflect_and_score  → Score on 4 dimensions; retry if any < 7
 *   4. guardrail_check    → Claude Haiku fast-check (no false health claims, correct CTA)
 *   5. dedup_check        → pgvector cosine similarity vs last 30 posts
 *   6. route_model        → select Fal.ai model based on platform + content_type
 *   7. submit_fal_job     → async Fal.ai queue submit → save request_id → pause
 *   (Fal.ai webhook resumes at step 8 via /webhooks/fal-complete)
 *   8. compress_asset     → ffmpeg compression to meet platform limits
 *   9. request_approval   → write to approval_queue + Slack Block Kit notification
 */

import { createClient } from "@supabase/supabase-js";
import { BRAND, getProductImageForBrief } from "./brand-config";
import { Client as QStashClient } from "@upstash/qstash";
import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import * as fal from "@fal-ai/serverless-client";
import axios from "axios";
import { exec } from "child_process";
import { jsonrepair } from "jsonrepair";
import { promisify } from "util";
import * as fs from "fs/promises";
import * as path from "path";
import * as os from "os";

const execAsync = promisify(exec);

// ─── Gemini Image Generation ──────────────────────────────────────────────────

async function generateImageWithGemini(prompt: string, platform: string): Promise<string> {
  const { GoogleGenAI } = await import('@google/genai');
  const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY! });

  const response = await ai.models.generateContent({
    model: 'gemini-2.0-flash-preview-image-generation',
    contents: prompt,
    config: {
      responseModalities: ['Text', 'Image'],
    },
  });

  let imageBase64: string | null = null;
  for (const part of response.candidates?.[0]?.content?.parts ?? []) {
    if (part.inlineData?.mimeType?.startsWith('image/')) {
      imageBase64 = part.inlineData.data ?? null;
      break;
    }
  }
  if (!imageBase64) throw new Error('Gemini returned no image');

  // Upload to Supabase Storage
  const fileName = `gemini/${Date.now()}-${platform}.png`;
  const buffer = Buffer.from(imageBase64, 'base64');
  const { error } = await supabase.storage
    .from('royalishveda-assets')
    .upload(fileName, buffer, { contentType: 'image/png', upsert: true });
  if (error) throw error;

  const { data: { publicUrl } } = supabase.storage
    .from('royalishveda-assets')
    .getPublicUrl(fileName);
  return publicUrl;
}

// ─── JSON Extraction Helper ───────────────────────────────────────────────────
// Extracts the first complete JSON object or array from a string.
// Handles trailing text that LLMs sometimes add after the JSON block.
function extractJSON(text: string): string {
  const start = text.search(/[{[]/);
  if (start === -1) return text.trim();
  const opener = text[start];
  const closer = opener === "{" ? "}" : "]";
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (escaped) { escaped = false; continue; }
    if (ch === "\\" && inString) { escaped = true; continue; }
    if (ch === '"') { inString = !inString; continue; }
    if (inString) continue;
    if (ch === opener) depth++;
    if (ch === closer) { depth--; if (depth === 0) return text.slice(start, i + 1); }
  }
  return text.slice(start).trim();
}

// ─── Safe JSON Parser ─────────────────────────────────────────────────────────
// Tries standard parse first; falls back to jsonrepair for malformed LLM output.
// Throws a clearly-labelled error on total failure so the caller can decide
// whether to retry (transient) vs. fail hard.
function safeParseJSON(text: string): unknown {
  const extracted = extractJSON(text);
  if (!extracted) {
    throw new Error("JSON_PARSE_ERROR: Empty response from LLM — will retry");
  }
  try {
    return JSON.parse(extracted);
  } catch {
    // LLM sometimes outputs unquoted keys, trailing commas, truncated JSON, etc.
    try {
      return JSON.parse(jsonrepair(extracted));
    } catch {
      throw new Error(
        `JSON_PARSE_ERROR: Failed even after jsonrepair. Input start: ${extracted.slice(0, 120)}`
      );
    }
  }
}

// ─── Clients ─────────────────────────────────────────────────────────────────

const supabase = createClient(
  process.env.SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

const qstash = new QStashClient({ token: process.env.QSTASH_TOKEN!, baseUrl: process.env.QSTASH_URL || "https://qstash.upstash.io" });

const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY! });

fal.config({ credentials: process.env.FAL_KEY! });

// ─── Zod Schemas ─────────────────────────────────────────────────────────────

const CaptionOutputSchema = z.object({
  caption: z
    .string()
    .min(10)
    .transform((s) => s.slice(0, 2200))
    .describe("The full social media caption"),
  hashtags: z
    .array(z.string().regex(/^[a-zA-Z0-9_]+$/))
    .min(5)
    .max(30)
    .describe("Hashtags without the # symbol"),
  cta: z
    .string()
    .min(5)
    .describe("Clear call-to-action line"),
  alt_text: z
    .string()
    .min(10)
    .transform((s) => s.slice(0, 125))
    .describe("Accessibility alt text for the media"),
  image_prompt: z
    .string()
    .min(20)
    .describe("Detailed Fal.ai generation prompt for the visual"),
  content_type: z
    .enum(["reel", "carousel", "static", "story"])
    .optional()
    .default("reel")
    .describe("Format of the content"),
});

type CaptionOutput = z.infer<typeof CaptionOutputSchema>;

const ReflectionScoreSchema = z.object({
  hook_score: z.number().min(1).max(10),
  brand_voice_score: z.number().min(1).max(10),
  cta_clarity_score: z.number().min(1).max(10),
  uniqueness_score: z.number().min(1).max(10),
  suggestions: z.string().describe("Improvement suggestions if any score < 7"),
});

type ReflectionScore = z.infer<typeof ReflectionScoreSchema>;

// ─── LangGraph State ─────────────────────────────────────────────────────────

interface CreativeState {
  briefId: string;
  platform: string;
  trendSummary: string;
  hookAngle: string;
  keywords: string[];
  competitorInsights: Record<string, unknown>;
  caption?: CaptionOutput;
  reflectionScores?: ReflectionScore;
  falRequestId?: string;
  assetUrl?: string;
  localFilePath?: string;
  compressedFilePath?: string;
  approvalQueueId?: string;
  retryCount: number;
  checkpoint: string;
  error?: string;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

async function saveCheckpoint(state: CreativeState): Promise<void> {
  // NOTE: We only save checkpoint_state here — never status.
  // content_briefs.status CHECK only allows ('pending','generating','done','failed').
  // Setting status: state.checkpoint (e.g. "generate_copy") would silently roll back
  // the entire UPDATE including checkpoint_state, breaking the checkpoint system.
  const { error } = await supabase
    .from("content_briefs")
    .update({ checkpoint_state: state })
    .eq("id", state.briefId);
  if (error) {
    console.warn("[Priya] saveCheckpoint failed (non-fatal):", error.message);
  }
}

async function logEvent(
  briefId: string,
  eventType: string,
  payload: Record<string, unknown>
): Promise<void> {
  await supabase.from("agent_events").insert({
    agent_name: "priya",
    event_type: eventType,
    payload: { brief_id: briefId, ...payload },
  });
}

// ─── Model Router ─────────────────────────────────────────────────────────────

function routeModel(
  platform: string,
  contentType: string
): { model: string; fallbacks: string[] } {
  if (contentType === "static" || contentType === "carousel") {
    return {
      model: "fal-ai/nano-banana-2",
      fallbacks: ["fal-ai/flux-pro/v1.1-ultra", "fal-ai/flux/dev"],
    };
  }
  if (platform === "instagram" || platform === "tiktok") {
    return {
      model: "fal-ai/kling-video/v2.5-turbo/pro/text-to-video",
      fallbacks: ["fal-ai/wan/v2.7/text-to-video", "fal-ai/kling-video/v2.1/pro/text-to-video"],
    };
  }
  if (contentType === "reel") {
    return {
      model: "fal-ai/kling-video/v2.5-turbo/pro/text-to-video",
      fallbacks: ["fal-ai/wan/v2.7/text-to-video", "fal-ai/kling-video/v2.1/pro/text-to-video"],
    };
  }
  // Default: static image
  return {
    model: "fal-ai/flux-pro/v1.1-ultra",
    fallbacks: ["fal-ai/flux/dev"],
  };
}

// ─── Platform file-size limits (bytes) ───────────────────────────────────────

const FILE_SIZE_LIMITS: Record<string, number> = {
  instagram: 150 * 1024 * 1024, // 150 MB target (limit 650 MB)
  tiktok: 150 * 1024 * 1024,    // 150 MB target (limit 287.6 MB)
  pinterest: 200 * 1024 * 1024, // 200 MB target (limit 2 GB)
};

// ─── NODE 1: Load Brief ───────────────────────────────────────────────────────

async function loadBrief(briefId: string): Promise<CreativeState> {
  console.log("[Priya] Loading brief:", briefId);

  const { data, error } = await supabase
    .from("content_briefs")
    .select("*")
    .eq("id", briefId)
    .single();

  if (error || !data) {
    throw new Error(`Failed to load brief ${briefId}: ${error?.message}`);
  }

  // Resume from checkpoint if available.
  // status "generating" = in-flight, checkpoint_state has saved progress (resume it).
  // status "pending" = fresh start even if checkpoint_state somehow exists (shouldn't).
  // status "done" = should not reach here; guard at top of runCreativeAgent handles it.
  if (data.checkpoint_state && data.status === "generating") {
    console.log("[Priya] Resuming from checkpoint:", data.checkpoint_state.checkpoint);
    return data.checkpoint_state as CreativeState;
  }

  return {
    briefId,
    platform: data.platform,
    trendSummary: data.trend_summary,
    hookAngle: data.hook_angle ?? "",
    keywords: data.keywords ?? [],
    competitorInsights: data.competitor_insights ?? {},
    retryCount: 0,
    checkpoint: "generate_copy",
  };
}

// ─── NODE 2: Generate Copy ────────────────────────────────────────────────────

async function generateCopy(state: CreativeState): Promise<CreativeState> {
  console.log(`[Priya] Generating copy for ${state.platform} (attempt ${state.retryCount + 1})`);

  const improvementContext =
    state.reflectionScores?.suggestions
      ? `\n\nPREVIOUS ATTEMPT FEEDBACK: ${state.reflectionScores.suggestions}\nPlease address these issues in this regeneration.`
      : "";

  const prompt = `You are Priya, the Creative Agent for RoyalishVeda — a premium Himalayan Shilajit brand.

BRAND IDENTITY:
- Manufacturer-owned through Herbalfarm (NOT a reseller/rebrand)
- Shodhana purification method — authentic Rasayana therapy tradition
- Products: Pure Shilajit Resin + Shilajit Honey Sticks
- Voice: Premium, science-backed, ancient wisdom meets modern performance. Never bro-science.
- Key differentiator: "We manufacture. Everyone else rebrands."
- CTA always uses discount code ROYAL25 for 25% off
- Do NOT make specific health claims like "cures", "treats", or "prevents" any disease

CONTENT BRIEF:
Platform: ${state.platform}
Trend: ${state.trendSummary}
Hook Angle: ${state.hookAngle}
Keywords: ${state.keywords.join(", ")}
Competitor Gaps: ${JSON.stringify(state.competitorInsights, null, 2)}
${improvementContext}

Generate a complete social media post for ${state.platform}.

For content_type selection:
- instagram → "reel" or "carousel" (prefer reel for trending hooks)
- tiktok → "reel"
- pinterest → "static" or "carousel"

The image_prompt must describe a cinematic, premium visual — include lighting, mood, composition.

BRAND VISUAL STYLE (always apply to image_prompt):
- Background: deep black (#111111) or near-black — never white or light backgrounds
- Primary accent: gold (#FFBC00) for light sources, halos, and product highlights
- Secondary: earth brown (#6E3C1B) for depth and shadow
- Typography in image: Roboto bold uppercase if any text overlay is described
- Aesthetic: luxury Ayurvedic premium — ancient stone meets modern editorial
- ${BRAND.captionVoiceGuide}

Example good image_prompt: "Cinematic macro shot of dark amber Shilajit resin on ancient stone, dramatic gold side lighting (#FFBC00), steam rising, hyper-realistic, 4K, mountain backdrop bokeh, deep black background, gold and earth-brown tones"

Return ONLY valid JSON matching this exact schema:
{
  "caption": "Full caption text (no hashtags inline — keep those separate)",
  "hashtags": ["royalishveda", "shilajit", "..."],
  "cta": "Use code ROYAL25 for 25% off. Link in bio.",
  "alt_text": "Descriptive alt text under 125 chars",
  "image_prompt": "Detailed visual generation prompt",
  "content_type": "reel|carousel|static|story"
}`;

  // Try Gemini 1.5 Pro first, fallback to Claude Sonnet
  let rawText = "";

  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${process.env.GEMINI_API_KEY}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text: prompt }] }],
          generationConfig: { maxOutputTokens: 2048, temperature: 0.7 },
        }),
      }
    );
    const json = await response.json() as any;
    rawText = json?.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
    if (!rawText) throw new Error(`Gemini returned empty response (status ${response.status})`);
  } catch (geminiErr) {
    console.warn("[Priya] Gemini failed, falling back to Claude Sonnet:", geminiErr);
    const msg = await anthropic.messages.create({
      model: "claude-sonnet-4-6",
      max_tokens: 2048,
      messages: [{ role: "user", content: prompt }],
    });
    rawText = msg.content[0].type === "text" ? msg.content[0].text : "";
  }

  // Clean and parse
  const cleaned = rawText
    .replace(/^```json\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim();

  if (!cleaned) {
    throw new Error("Both Gemini and Claude returned empty content for copy generation");
  }

  const parsed = CaptionOutputSchema.safeParse(safeParseJSON(cleaned));
  if (!parsed.success) {
    throw new Error(`Zod validation failed: ${parsed.error.message}`);
  }

  // Ensure content_type makes sense for the platform
  const captionData = parsed.data;
  if (state.platform === "pinterest" && captionData.content_type === "reel") {
    captionData.content_type = "static";
  } else if (state.platform === "tiktok" && captionData.content_type !== "reel") {
    captionData.content_type = "reel";
  }

  await logEvent(state.briefId, "copy_generated", {
    platform: state.platform,
    content_type: captionData.content_type,
    attempt: state.retryCount + 1,
  });

  return {
    ...state,
    caption: captionData,
    checkpoint: "reflect_and_score",
  };
}

// ─── NODE 3: Reflect & Score ──────────────────────────────────────────────────

async function reflectAndScore(state: CreativeState): Promise<CreativeState> {
  if (!state.caption) throw new Error("No caption to score");
  console.log("[Priya] Running reflection scoring...");

  const reflectionPrompt = `You are a brand quality evaluator for RoyalishVeda (premium Himalayan Shilajit).
Score this social media caption on 4 dimensions (each 1–10):

- hook_score: Does the opening line stop the scroll? Is it curiosity-inducing or bold?
- brand_voice_score: Does it sound premium, science-backed, Ayurvedic? NOT bro-science or generic wellness.
- cta_clarity_score: Is the call-to-action clear? Does it use ROYAL25?
- uniqueness_score: Is this meaningfully different from generic "boost your energy" wellness posts?

SCORING RULES:
- Score 8–10: Excellent, publish as-is
- Score 7: Acceptable but borderline
- Score < 7: Must regenerate

Caption to evaluate:
"""
${state.caption.caption}

${state.caption.hashtags.map((h) => `#${h}`).join(" ")}

${state.caption.cta}
"""

Return ONLY valid JSON:
{
  "hook_score": <1-10>,
  "brand_voice_score": <1-10>,
  "cta_clarity_score": <1-10>,
  "uniqueness_score": <1-10>,
  "suggestions": "Specific improvements if any score < 7, else empty string"
}`;

  // Use Claude Haiku for fast scoring
  const msg = await anthropic.messages.create({
    model: "claude-haiku-4-5-20251001",
    max_tokens: 512,
    messages: [{ role: "user", content: reflectionPrompt }],
  });

  const raw = msg.content[0].type === "text" ? msg.content[0].text : "{}";
  const cleaned = raw.replace(/^```json\s*/i, "").replace(/```\s*$/i, "").trim();
  const scores = ReflectionScoreSchema.parse(safeParseJSON(cleaned));

  const minScore = Math.min(
    scores.hook_score,
    scores.brand_voice_score,
    scores.cta_clarity_score,
    scores.uniqueness_score
  );

  console.log("[Priya] Reflection scores:", scores, "Min:", minScore);

  await logEvent(state.briefId, "reflection_complete", {
    scores,
    min_score: minScore,
    retry_count: state.retryCount,
  });

  const newState = { ...state, reflectionScores: scores };

  if (minScore < 7 && state.retryCount < 2) {
    console.log(
      `[Priya] Score ${minScore} < 7 — regenerating (retry ${state.retryCount + 1}/2)`
    );
    // Loop back to generate_copy with suggestions in context
    return {
      ...newState,
      retryCount: state.retryCount + 1,
      checkpoint: "generate_copy",
    };
  }

  if (minScore < 7 && state.retryCount >= 2) {
    console.warn("[Priya] Max retries reached — accepting best effort content");
  }

  return { ...newState, checkpoint: "guardrail_check" };
}

// ─── NODE 4: Guardrail Check ──────────────────────────────────────────────────

async function guardrailCheck(state: CreativeState): Promise<CreativeState> {
  if (!state.caption) throw new Error("No caption for guardrail check");
  console.log("[Priya] Running guardrail check...");

  const guardrailPrompt = `You are a compliance reviewer for RoyalishVeda health supplement marketing.

Check this caption for violations:
1. No prohibited health claims (cures, treats, prevents, heals any disease)
2. Contains correct discount code ROYAL25 (not ROYAL10 or any other)
3. No misleading comparative claims (e.g., "best shilajit in the world" without evidence)
4. No claims about FDA approval or specific medical benefits

Caption:
"""
${state.caption.caption}
${state.caption.cta}
"""

Return ONLY valid JSON:
{ "passes": true|false, "violations": ["list of specific violations if any"] }`;

  const msg = await anthropic.messages.create({
    model: "claude-haiku-4-5-20251001",
    max_tokens: 256,
    messages: [{ role: "user", content: guardrailPrompt }],
  });

  const raw = msg.content[0].type === "text" ? msg.content[0].text : "{}";
  const cleaned = raw.replace(/^```json\s*/i, "").replace(/```\s*$/i, "").trim();
  const result = safeParseJSON(cleaned) as { passes: boolean; violations: string[] };

  if (!result.passes) {
    console.warn("[Priya] Guardrail violations found:", result.violations);
    await logEvent(state.briefId, "guardrail_failed", {
      violations: result.violations,
    });
    // Force a regeneration with violation context
    return {
      ...state,
      retryCount: state.retryCount + 1,
      reflectionScores: {
        ...state.reflectionScores!,
        suggestions: `COMPLIANCE VIOLATIONS: ${result.violations.join("; ")}`,
      },
      checkpoint: "generate_copy",
    };
  }

  await logEvent(state.briefId, "guardrail_passed", {});
  return { ...state, checkpoint: "dedup_check" };
}

// ─── NODE 5: Deduplication Check ─────────────────────────────────────────────

async function dedupCheck(state: CreativeState): Promise<CreativeState> {
  if (!state.caption) throw new Error("No caption for dedup check");
  console.log("[Priya] Running deduplication check...");

  try {
    // Generate embedding via OpenAI
    const embedResponse = await fetch("https://api.openai.com/v1/embeddings", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
      },
      body: JSON.stringify({
        model: "text-embedding-3-small",
        input: state.caption.caption,
      }),
    });

    const embedData = await embedResponse.json() as any;
    const embedding = embedData?.data?.[0]?.embedding;

    if (!embedding) {
      console.warn("[Priya] Embedding failed — skipping dedup check");
      return { ...state, checkpoint: "route_model" };
    }

    // Check similarity against last 30 days of assets
    const { data: similar } = await supabase.rpc("check_caption_similarity", {
      new_embedding: embedding,
      similarity_threshold: 0.85,
      lookback_days: 30,
    });

    if (similar && similar.length > 0) {
      console.warn("[Priya] Caption too similar to recent post — regenerating");
      await logEvent(state.briefId, "dedup_triggered", {
        similar_asset_id: similar[0].id,
      });
      return {
        ...state,
        retryCount: state.retryCount + 1,
        reflectionScores: {
          ...state.reflectionScores!,
          suggestions:
            "This caption is too similar to a recent post. Create something distinctly different.",
        },
        checkpoint: "generate_copy",
      };
    }
  } catch (err) {
    console.warn("[Priya] Dedup check error (non-fatal):", (err as Error).message);
  }

  return { ...state, checkpoint: "route_model" };
}

// ─── NODE 6: Route Model ──────────────────────────────────────────────────────

async function routeModelNode(state: CreativeState): Promise<CreativeState> {
  if (!state.caption) throw new Error("No caption for routing");
  console.log("[Priya] Routing to generative model...");

  const contentType = state.caption.content_type ?? "reel";

  // ── Try Gemini first for static / carousel content types ─────────────────
  if (contentType === "static" || contentType === "carousel") {
    try {
      console.log("[Priya] Trying Gemini image generation for", contentType, "content...");
      const geminiPrompt = `${state.caption.image_prompt} ${BRAND.imagePromptSuffix}`;
      const assetUrl = await generateImageWithGemini(geminiPrompt, state.platform);
      console.log("[Priya] Gemini image generated successfully:", assetUrl);

      await logEvent(state.briefId, "model_routed", {
        model: "gemini-2.0-flash-preview-image-generation",
        content_type: contentType,
        platform: state.platform,
        source: "gemini",
      });

      return {
        ...state,
        assetUrl,
        checkpoint: "compress_asset",
      };
    } catch (geminiErr) {
      console.warn("[Priya] Gemini image generation failed — falling back to Fal.ai:", (geminiErr as Error).message);
    }
  }

  // ── Fal.ai path (default and fallback) ───────────────────────────────────
  const route = routeModel(state.platform, contentType);
  console.log("[Priya] Selected Fal.ai model:", route.model, "fallbacks:", route.fallbacks);

  await logEvent(state.briefId, "model_routed", {
    model: route.model,
    content_type: contentType,
    platform: state.platform,
    source: "fal",
  });

  return {
    ...state,
    checkpoint: "submit_fal_job",
  };
}

// ─── NODE 7: Submit Fal.ai Job ────────────────────────────────────────────────

async function submitFalJob(
  state: CreativeState,
  assetId: string
): Promise<CreativeState> {
  if (!state.caption) throw new Error("No caption for Fal submission");
  console.log("[Priya] Submitting to Fal.ai...");

  const route = routeModel(state.platform, state.caption.content_type);
  // Determine if this is a video model by inspecting the routed model name
  const isVideo = route.model.includes("video") || route.model.includes("veo");

  // ── Brand-enhance the image prompt ────────────────────────────────────────
  // Append brand visual style suffix so every generated asset matches the
  // RoyalishVeda color palette and luxury aesthetic.
  const brandedImagePrompt = `${state.caption.image_prompt}, ${BRAND.imagePromptSuffix}`;

  // ── Product image reference ────────────────────────────────────────────────
  // For static/carousel posts: pass a product image as a reference so Fal.ai
  // uses real RoyalishVeda product shots as compositional grounding.
  const isStaticOrCarousel = ["static", "carousel"].includes(state.caption.content_type ?? "");
  const productImageUrl = isStaticOrCarousel ? getProductImageForBrief(state.briefId) : undefined;

  // ⚡ CRITICAL: Save checkpoint_state WITH caption BEFORE submitting to Fal.ai.
  // Fast image models (FLUX Pro ~10s) deliver webhook before main loop saveCheckpoint.
  // We update ONLY checkpoint_state here — NOT status — to avoid accidentally
  // re-triggering the resume path if QStash retries this brief.
  const preSubmitState: CreativeState = { ...state, checkpoint: "awaiting_fal_webhook" };
  await supabase.from("content_briefs")
    .update({ checkpoint_state: preSubmitState })
    .eq("id", state.briefId);

  const webhookUrl = `${process.env.CLOUD_RUN_URL}/webhooks/fal-complete`;
  let requestId = "";

  const modelsToTry = [route.model, ...route.fallbacks];

  for (const model of modelsToTry) {
    try {
      const input = isVideo
        ? {
            prompt: brandedImagePrompt,
            aspect_ratio: "9:16",
            duration: "10",
          }
        : {
            prompt: brandedImagePrompt,
            aspect_ratio: "9:16",
            num_images: 1,
            output_format: "jpeg",
            // Include product image as reference for static/carousel posts.
            // Flux-based models use this as img2img conditioning (strength ~0.6 = style guide).
            // nano-banana-2 (Gemini Flash) also accepts image_url for reference.
            ...(productImageUrl ? { image_url: productImageUrl, strength: 0.55 } : {}),
          };

      const result = await (fal.queue as any).submit(model, {
        input,
        webhookUrl,
      });

      requestId = result.request_id;
      console.log(`[Priya] Fal.ai job submitted: ${requestId} (model: ${model})`);

      // Record model health success
      await supabase.from("model_health").upsert(
        {
          model_id: model,
          last_success: new Date().toISOString(),
          success_count: 1,
        },
        {
          onConflict: "model_id",
          ignoreDuplicates: false,
        }
      );

      break;
    } catch (falErr) {
      console.warn(`[Priya] Model ${model} failed:`, (falErr as Error).message);

      await supabase.from("model_health").upsert(
        {
          model_id: model,
          last_failure: new Date().toISOString(),
          failure_count: 1,
        },
        {
          onConflict: "model_id",
          ignoreDuplicates: false,
        }
      );
    }
  }

  if (!requestId) {
    throw new Error("All Fal.ai models in fallback chain failed");
  }

  // Save asset record with fal_request_id
  await supabase
    .from("assets")
    .update({
      fal_request_id: requestId,
      status: "generating",
      reflection_scores: state.reflectionScores,
    })
    .eq("id", assetId);

  await logEvent(state.briefId, "fal_job_submitted", {
    fal_request_id: requestId,
    asset_id: assetId,
  });

  return {
    ...state,
    falRequestId: requestId,
    checkpoint: "awaiting_fal_webhook",
  };
}

// ─── NODE 8: Compress Asset (called from webhook handler) ────────────────────

export async function compressAsset(
  mediaUrl: string,
  platform: string,
  requestId: string
): Promise<string> {
  console.log(`[Priya] Downloading and compressing asset for ${platform}...`);

  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "priya-"));
  const inputPath = path.join(tmpDir, "input.mp4");
  const outputPath = path.join(tmpDir, "output.mp4");

  // Download the asset
  const response = await fetch(mediaUrl);
  if (!response.ok) {
    throw new Error(`Failed to download asset: ${response.status}`);
  }
  const buffer = Buffer.from(await response.arrayBuffer());
  await fs.writeFile(inputPath, buffer);

  const isImage = mediaUrl.match(/\.(jpg|jpeg|png|webp)(\?|$)/i) ||
    mediaUrl.includes("fal.media");  // Fal CDN URLs may lack extension

  if (isImage && !mediaUrl.match(/\.(mp4|mov|webm)(\?|$)/i)) {
    // ── Logo overlay ───────────────────────────────────────────────────────
    // Download generated image, composite RoyalishVeda logo in bottom-right,
    // upload to Supabase Storage, and return Supabase public URL.
    try {
      const sharp = await import("sharp");

      // Download logo (PNG with transparency)
      const logoResponse = await fetch(BRAND.logo.url);
      if (!logoResponse.ok) throw new Error(`Logo fetch failed: ${logoResponse.status}`);
      const logoBuffer = Buffer.from(await logoResponse.arrayBuffer());

      // Get main image dimensions
      const mainMeta = await sharp.default(buffer).metadata();
      const imgWidth  = mainMeta.width  ?? 1080;
      const imgHeight = mainMeta.height ?? 1920;

      // Resize logo to 22% of image width, preserving aspect ratio
      const logoWidth = Math.round(imgWidth * 0.22);
      const resizedLogo = await sharp.default(logoBuffer)
        .resize(logoWidth, undefined, { fit: "inside" })
        .toBuffer();

      const resizedLogoMeta = await sharp.default(resizedLogo).metadata();
      const logoH = resizedLogoMeta.height ?? 60;

      // Bottom-right position with 24px padding
      const padding = 24;
      const left = imgWidth  - logoWidth - padding;
      const top  = imgHeight - logoH     - padding;

      const outputImagePath = path.join(tmpDir, "branded.jpg");
      await sharp.default(buffer)
        .composite([{ input: resizedLogo, left, top, blend: "over" }])
        .jpeg({ quality: 90 })
        .toFile(outputImagePath);

      const brandedBuffer = await fs.readFile(outputImagePath);
      const storagePath   = `assets/${requestId}/branded.jpg`;

      const { error: uploadError } = await supabase.storage
        .from("media")
        .upload(storagePath, brandedBuffer, { contentType: "image/jpeg", upsert: true });

      await fs.rm(tmpDir, { recursive: true });

      if (uploadError) {
        console.warn("[Priya] Logo overlay upload failed, using original URL:", uploadError.message);
        return mediaUrl;
      }

      const { data: { publicUrl } } = supabase.storage.from("media").getPublicUrl(storagePath);
      console.log("[Priya] Logo overlay applied and uploaded:", publicUrl);
      return publicUrl;

    } catch (overlayErr) {
      console.warn("[Priya] Logo overlay failed (non-fatal), using original:", (overlayErr as Error).message);
      await fs.rm(tmpDir, { recursive: true }).catch(() => {});
      return mediaUrl;
    }
  }

  // Video compression with ffmpeg
  const sizeLimit = FILE_SIZE_LIMITS[platform] ?? FILE_SIZE_LIMITS.instagram;
  const targetBitrate = Math.floor((sizeLimit * 8) / (60 * 1000)); // kbps for 60s video

  const ffmpegCmd = [
    "ffmpeg -y",
    `-i "${inputPath}"`,
    "-vcodec libx264",
    "-crf 23",
    "-preset medium",
    "-acodec aac",
    "-b:a 128k",
    `-b:v ${targetBitrate}k`,
    "-movflags +faststart",
    `"${outputPath}"`,
  ].join(" ");

  await execAsync(ffmpegCmd);

  // Upload compressed file to Supabase Storage
  const compressedBuffer = await fs.readFile(outputPath);
  const storagePath = `assets/${requestId}/compressed.mp4`;

  const { error: uploadError } = await supabase.storage
    .from("media")
    .upload(storagePath, compressedBuffer, {
      contentType: "video/mp4",
      upsert: true,
    });

  await fs.rm(tmpDir, { recursive: true });

  if (uploadError) {
    console.warn("[Priya] Storage upload failed, using original URL:", uploadError.message);
    return mediaUrl;
  }

  const {
    data: { publicUrl },
  } = supabase.storage.from("media").getPublicUrl(storagePath);

  console.log("[Priya] Asset compressed and uploaded:", publicUrl);
  return publicUrl;
}

// ─── NODE 9: Request HITL Approval ───────────────────────────────────────────

export async function requestApproval(params: {
  briefId: string;
  assetId: string;
  platform: string;
  caption: CaptionOutput;
  mediaUrl: string;
  reflectionScores: ReflectionScore;
}): Promise<string> {
  const { briefId, assetId, platform, caption, mediaUrl, reflectionScores } =
    params;

  console.log("[Priya] Writing to approval_queue and notifying Slack...");

  // Write to approval_queue
  const { data: queueRow, error } = await supabase
    .from("approval_queue")
    .insert({
      asset_id: assetId,
      brief_id: briefId,
      platform,
      caption: `${caption.caption}\n\n${caption.hashtags.map((h) => `#${h}`).join(" ")}\n\n${caption.cta}`,
      media_url: mediaUrl,
      status: "pending",
    })
    .select("id")
    .single();

  if (error || !queueRow) {
    throw new Error(`Failed to create approval_queue entry: ${error?.message}`);
  }

  const approvalId = queueRow.id;
  const scores = reflectionScores;

  // Send Slack Block Kit notification
  const slackBlocks = [
    {
      type: "header",
      text: {
        type: "plain_text",
        text: `🎨 New ${platform.charAt(0).toUpperCase() + platform.slice(1)} Post Ready for Review`,
        emoji: true,
      },
    },
    {
      type: "section",
      fields: [
        { type: "mrkdwn", text: `*Platform:* ${platform}` },
        { type: "mrkdwn", text: `*Brief ID:* ${briefId.slice(0, 8)}...` },
      ],
    },
    {
      type: "image",
      image_url: mediaUrl,
      alt_text: caption.alt_text,
    },
    {
      type: "section",
      text: {
        type: "mrkdwn",
        text: `*Caption Preview:*\n${caption.caption.slice(0, 300)}${caption.caption.length > 300 ? "..." : ""}`,
      },
    },
    {
      type: "section",
      fields: [
        {
          type: "mrkdwn",
          text: `*Quality Scores:*\nHook: ${scores.hook_score}/10 | Voice: ${scores.brand_voice_score}/10 | CTA: ${scores.cta_clarity_score}/10 | Unique: ${scores.uniqueness_score}/10`,
        },
      ],
    },
    {
      type: "actions",
      block_id: "approval_actions",
      elements: [
        {
          type: "button",
          text: { type: "plain_text", text: "✅ Approve & Schedule", emoji: true },
          style: "primary",
          action_id: "approve_post",
          value: approvalId,
        },
        {
          type: "button",
          text: { type: "plain_text", text: "❌ Reject", emoji: true },
          style: "danger",
          action_id: "reject_post",
          value: approvalId,
        },
      ],
    },
  ];

  try {
    // Use Slack Bot Token + chat.postMessage for proper message TS (update-in-place)
    // Fall back to SLACK_WEBHOOK_URL if bot token not configured
    const slackBotToken = process.env.SLACK_BOT_TOKEN;
    const slackChannelId = process.env.SLACK_CHANNEL_ID;

    let slackTs: string | null = null;

    if (slackBotToken && slackChannelId) {
      const slackResponse = await axios.post(
        "https://slack.com/api/chat.postMessage",
        { channel: slackChannelId, blocks: slackBlocks, text: `New ${platform} post ready for review` },
        { headers: { Authorization: `Bearer ${slackBotToken}`, "Content-Type": "application/json" }, timeout: 10_000 }
      );
      if (slackResponse.data?.ok) {
        slackTs = slackResponse.data.ts ?? null;
        console.log("[Priya] Slack notification sent (bot API), ts:", slackTs);
      } else {
        console.warn("[Priya] Slack API error:", slackResponse.data?.error);
      }
    } else if (process.env.SLACK_WEBHOOK_URL) {
      await axios.post(process.env.SLACK_WEBHOOK_URL, { blocks: slackBlocks }, { timeout: 10_000 });
      console.log("[Priya] Slack notification sent (webhook)");
    } else {
      console.warn("[Priya] No Slack credentials configured (SLACK_BOT_TOKEN or SLACK_WEBHOOK_URL)");
    }

    // Save Slack message timestamp for update-in-place on approval/rejection
    if (slackTs) {
      await supabase
        .from("approval_queue")
        .update({ slack_message_ts: slackTs })
        .eq("id", approvalId);
    }

    console.log("[Priya] Approval notification complete for:", approvalId);
  } catch (slackErr) {
    console.warn("[Priya] Slack notification failed (non-fatal):", (slackErr as Error).message);
  }

  await logEvent(briefId, "approval_requested", {
    approval_queue_id: approvalId,
    asset_id: assetId,
    platform,
  });

  return approvalId;
}

// ─── Main Entry Point ─────────────────────────────────────────────────────────

export async function runCreativeAgent(briefId: string): Promise<{
  status: string;
  briefId: string;
  assetId?: string;
  approvalQueueId?: string;
  durationMs: number;
  checkpoint: string;
}> {
  const startTime = Date.now();
  console.log(`[Priya] Creative Agent starting for brief: ${briefId}`);

  // Guard: skip briefs already completed or in-flight at Fal.ai
  const { data: briefMeta } = await supabase
    .from("content_briefs")
    .select("status, checkpoint_state")
    .eq("id", briefId)
    .single();

  if (briefMeta?.status === "done") {
    console.log("[Priya] Brief already done — skipping:", briefId);
    return { status: "already_done", briefId, durationMs: Date.now() - startTime, checkpoint: "done" };
  }

  if (briefMeta?.checkpoint_state?.checkpoint === "awaiting_fal_webhook") {
    console.log("[Priya] Brief already awaiting Fal.ai webhook — skipping:", briefId);
    return { status: "already_submitted", briefId, durationMs: Date.now() - startTime, checkpoint: "awaiting_fal_webhook" };
  }

  let state = await loadBrief(briefId);
  let assetId = "";

  try {
    // Create initial asset record
    const { data: assetRow, error: assetError } = await supabase
      .from("assets")
      .insert({
        brief_id: briefId,
        asset_type: state.platform === "tiktok" ? "video" : "image",
        platform: state.platform,
        approval_status: "pending",
        status: "generating",
      })
      .select("id")
      .single();

    if (assetError || !assetRow) {
      throw new Error(`Failed to create asset record: ${assetError?.message}`);
    }
    assetId = assetRow.id;

    // Update brief status
    await supabase
      .from("content_briefs")
      .update({ status: "generating" })
      .eq("id", briefId);

    // ── Run pipeline (with retry loops for reflect + guardrail) ──

    let iteration = 0;
    const MAX_ITERATIONS = 6; // prevent infinite loops

    while (
      state.checkpoint !== "submit_fal_job" &&
      state.checkpoint !== "awaiting_fal_webhook" &&
      state.checkpoint !== "compress_asset" &&
      iteration < MAX_ITERATIONS
    ) {
      iteration++;

      switch (state.checkpoint) {
        case "generate_copy":
          state = await generateCopy(state);
          await saveCheckpoint(state);
          break;

        case "reflect_and_score":
          state = await reflectAndScore(state);
          await saveCheckpoint(state);
          break;

        case "guardrail_check":
          state = await guardrailCheck(state);
          await saveCheckpoint(state);
          break;

        case "dedup_check":
          state = await dedupCheck(state);
          await saveCheckpoint(state);
          break;

        case "route_model":
          state = await routeModelNode(state);
          await saveCheckpoint(state);
          break;

        default:
          console.warn("[Priya] Unknown checkpoint:", state.checkpoint);
          state = { ...state, checkpoint: "generate_copy" };
      }
    }

    // ── Gemini path: image already generated, process inline ─────────────────
    if (state.checkpoint === "compress_asset" && state.assetUrl) {
      console.log("[Priya] Gemini image generated — running compress + approval inline");

      // Apply logo overlay / compression
      const finalUrl = await compressAsset(state.assetUrl, state.platform, assetId);

      // Update asset record with final URL
      await supabase
        .from("assets")
        .update({
          storage_url: finalUrl,
          approval_status: "pending",
          reflection_scores: state.reflectionScores,
        })
        .eq("id", assetId);

      // Request HITL approval (writes to approval_queue + Slack)
      const approvalQueueId = await requestApproval({
        briefId,
        assetId,
        platform: state.platform,
        caption: state.caption!,
        mediaUrl: finalUrl,
        reflectionScores: state.reflectionScores!,
      });

      state = { ...state, approvalQueueId, checkpoint: "done" };
      await saveCheckpoint(state);

      await supabase
        .from("content_briefs")
        .update({ status: "done" })
        .eq("id", briefId);

      const durationMs = Date.now() - startTime;
      console.log(`[Priya] Gemini path complete in ${(durationMs / 1000).toFixed(1)}s`);

      return {
        status: "approved_pending",
        briefId,
        assetId,
        approvalQueueId,
        durationMs,
        checkpoint: state.checkpoint,
      };
    }

    // ── Fal.ai path: submit async job (will resume via webhook) ──────────────
    state = await submitFalJob(state, assetId);
    await saveCheckpoint(state);

    // Mark brief as "done" so it won't be re-queued.
    // The Fal.ai webhook will handle the approval flow from here.
    await supabase
      .from("content_briefs")
      .update({ status: "done" })
      .eq("id", briefId);

    const durationMs = Date.now() - startTime;
    console.log(`[Priya] Brief submitted to Fal.ai in ${(durationMs / 1000).toFixed(1)}s`);

    return {
      status: "submitted",
      briefId,
      assetId,
      durationMs,
      checkpoint: state.checkpoint,
    };
  } catch (err) {
    const errMsg = (err as Error).message ?? String(err);
    const isRateLimit = errMsg.includes("rate_limit") || errMsg.includes("429");
    const isJsonError  = errMsg.startsWith("JSON_PARSE_ERROR") ||
                         errMsg.includes("Unexpected end of JSON") ||
                         errMsg.includes("SyntaxError");
    // Transient errors: keep brief pending so QStash retry picks it up
    const isRetryable = isRateLimit || isJsonError;

    console.error("[Priya] Agent failed:", errMsg);

    if (isRetryable) {
      // Keep brief as "generating" with checkpoint_state intact so QStash retry
      // can resume from the last saved checkpoint (copy_generated → reflection → etc.)
      // rather than restarting from scratch. loadBrief resumes when status !== "pending".
      const reason = isRateLimit ? "Rate limit" : "JSON parse error";
      console.warn(`[Priya] ${reason} — preserving checkpoint for QStash retry:`, briefId);
      // No DB update needed: status is already "generating", checkpoint_state was saved
      // by the last successful saveCheckpoint call.
    } else {
      await supabase
        .from("content_briefs")
        .update({ status: "failed", checkpoint_state: null })
        .eq("id", briefId);
    }

    await logEvent(briefId, "agent_failed", {
      error: errMsg,
      asset_id: assetId,
      rate_limited: isRateLimit,
      json_error: isJsonError,
    });

    throw err;
  }
}
