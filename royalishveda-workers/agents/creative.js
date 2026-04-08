/**
 * RoyalishVeda — Creative Agent (v4.0)
 *
 * v4.0 upgrades:
 *   - Multi-model fallback chain (Kling → Runway → Static; Flux → DALL-E 3 → Ideogram)
 *   - Supabase checkpoint saving at every key stage (survives cold starts / retries)
 *   - model_health tracking (success/failure counts per model)
 *   - agent_events audit trail writes
 *
 * Pipeline:
 *   1. Fetch pending brief → checkpoint: 'fetched'
 *   2. Generate caption + hashtags → checkpoint: 'caption_done'
 *   3. Route to correct model → checkpoint: 'model_routed'
 *   4. Submit Fal.ai job (with fallback) → checkpoint: 'fal_submitted'
 *   5. Save asset row + brief status = 'generating'
 *   6. Fal.ai webhook fires → manager.js sends Slack approval
 */

import * as fal from "@fal-ai/serverless-client";
import Anthropic from "@anthropic-ai/sdk";
import { supabase } from "../lib/supabase.js";

// ── Clients ───────────────────────────────────────────────────────────────────

const claude = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

// ── Model Routing + Fallback Chains ──────────────────────────────────────────

/**
 * v4.0 multi-model fallback chains per content type.
 * Primary → Fallback 1 → Fallback 2
 */
const MODEL_CHAINS = {
  video_short: [
    "fal-ai/kling-video/v2.1/standard/text-to-video",  // Kling 3.0 (primary)
    "fal-ai/luma-dream-machine",                         // Luma (fallback 1)
    null,                                                // Static fallback (fallback 2)
  ],
  video_hero: [
    "fal-ai/veo3",                                       // Veo 3 (primary)
    "fal-ai/kling-video/v2.1/standard/text-to-video",   // Kling (fallback 1)
    null,                                                // Static fallback
  ],
  image_static: [
    "fal-ai/flux-pro/v1.1-ultra",                        // Flux 1.1 Pro Ultra (primary)
    "fal-ai/stable-diffusion-v3-medium",                 // SD3 (fallback 1)
    "fal-ai/fast-sdxl",                                  // Fast SDXL (fallback 2)
  ],
};

/**
 * Route a brief to the correct model chain + build the Fal.ai input.
 */
function routeModel(brief) {
  if (brief.platform === "pinterest") {
    return {
      chainKey: "image_static",
      contentType: "image",
      buildFalInput: (modelId) => ({
        prompt: buildImagePrompt(brief),
        aspect_ratio: "2:3",
        output_format: "jpeg",
        raw: false,
        safety_tolerance: "2",
      }),
    };
  }

  if (brief.platform === "tiktok" || brief.platform === "instagram") {
    return {
      chainKey: "video_short",
      contentType: "video",
      buildFalInput: (modelId) => {
        // Luma Dream Machine uses different input shape
        if (modelId?.includes("luma")) {
          return { prompt: buildVideoPrompt(brief), aspect_ratio: "9:16", loop: false };
        }
        return {
          prompt: buildVideoPrompt(brief),
          aspect_ratio: "9:16",
          duration: "10",
          cfg_scale: 0.5,
          negative_prompt: "blurry, low quality, watermark, text overlay, logo, cartoon, anime",
        };
      },
    };
  }

  return {
    chainKey: "image_static",
    contentType: "image",
    buildFalInput: () => ({
      prompt: buildImagePrompt(brief),
      aspect_ratio: "1:1",
      output_format: "jpeg",
    }),
  };
}

// ── Fallback submission ───────────────────────────────────────────────────────

/**
 * Try each model in the chain. Falls back to static image generation
 * if all video models fail. Returns { request_id, modelUsed, isStaticFallback }.
 */
async function submitWithFallback(chainKey, buildFalInput, webhookUrl, briefId) {
  fal.config({ credentials: process.env.FAL_KEY });

  const chain = MODEL_CHAINS[chainKey];
  let lastError = null;

  for (const modelId of chain) {
    // null = static image fallback (switch chains)
    if (modelId === null) {
      console.log(`[creative] All ${chainKey} models failed — falling back to static image`);
      const staticModel = MODEL_CHAINS.image_static[0];
      try {
        const { request_id } = await fal.queue.submit(staticModel, {
          input: MODEL_CHAINS.image_static[0].includes("flux")
            ? buildFalInput(staticModel)
            : buildFalInput(staticModel),
          webhookUrl,
        });
        await trackModelHealth(staticModel, true);
        await logFallbackEvent(briefId, chainKey, staticModel, "static_fallback");
        return { request_id, modelUsed: staticModel, isStaticFallback: true };
      } catch (err) {
        await trackModelHealth(staticModel, false, err.message);
        throw new Error(`All models including static fallback failed: ${err.message}`);
      }
    }

    try {
      console.log(`[creative] Trying model: ${modelId}`);
      const { request_id } = await fal.queue.submit(modelId, {
        input: buildFalInput(modelId),
        webhookUrl,
      });
      await trackModelHealth(modelId, true);
      return { request_id, modelUsed: modelId, isStaticFallback: false };

    } catch (err) {
      console.warn(`[creative] Model ${modelId} failed: ${err.message}`);
      await trackModelHealth(modelId, false, err.message);
      lastError = err;
      // Continue to next model in chain
    }
  }

  throw new Error(`All models in chain ${chainKey} failed. Last error: ${lastError?.message}`);
}

// ── Model Health Tracking ─────────────────────────────────────────────────────

async function trackModelHealth(modelId, success, errorMsg = null) {
  try {
    const update = success
      ? { last_success: new Date().toISOString(), consecutive_failures: 0, updated_at: new Date().toISOString() }
      : { last_failure: new Date().toISOString(), last_error: errorMsg, updated_at: new Date().toISOString() };

    // Use raw SQL increment for consecutive_failures on failure
    if (!success) {
      await supabase.rpc("increment_model_failures", { model_id_param: modelId }).catch(() => {
        // RPC may not exist yet — fallback to upsert
        return supabase.from("model_health").upsert({ model_id: modelId, ...update });
      });
    } else {
      await supabase.from("model_health").upsert({ model_id: modelId, ...update });
    }
  } catch {
    // Non-fatal — health tracking should never break the pipeline
  }
}

async function logFallbackEvent(briefId, originalChain, fallbackModel, reason) {
  await supabase.from("agent_events").insert({
    agent_name: "priya",
    event_type: "fallback_triggered",
    payload: { brief_id: briefId, original_chain: originalChain, fallback_model: fallbackModel, reason },
  }).catch(() => {});
}

// ── Checkpoint Saving ─────────────────────────────────────────────────────────

/**
 * Save state to content_briefs.checkpoint_state at every key stage.
 * This allows the agent to resume from the last checkpoint if Cloud Run
 * scales to zero mid-execution or a cold start occurs.
 */
async function saveCheckpoint(briefId, node, stateData = {}) {
  try {
    await supabase
      .from("content_briefs")
      .update({
        checkpoint_node:  node,
        checkpoint_state: { node, saved_at: new Date().toISOString(), ...stateData },
      })
      .eq("id", briefId);
    console.log(`[creative] ✓ Checkpoint: ${node}`);
  } catch {
    // Non-fatal — checkpointing should never break the pipeline
  }
}

// ── Prompt Builders ───────────────────────────────────────────────────────────

function buildVideoPrompt(brief) {
  return `Cinematic product video for a premium Himalayan Shilajit supplement brand.
Scene: ${brief.hook_angle || "close-up of dark resin on a wooden spoon with misty mountain backdrop"}.
Visual style: earthy luxury, moody lighting, warm golden tones, shallow depth of field.
Brand: RoyalishVeda — premium, authentic, Ayurvedic, trusted.
Key theme: ${brief.trend_summary?.slice(0, 120) || "natural energy and vitality"}.
No text overlays. No logos. Photorealistic. 4K cinematic quality.`.trim();
}

function buildImagePrompt(brief) {
  return `Premium product photography for RoyalishVeda Himalayan Shilajit.
Composition: ${brief.hook_angle || "glass jar of dark resin surrounded by himalayan herbs and crystals"}.
Aesthetic: clean, minimalist luxury, warm amber tones, natural textures, soft studio lighting.
Context: ${brief.trend_summary?.slice(0, 100) || "Ayurvedic wellness lifestyle"}.
Style: high-end skincare/supplement brand photography. No watermarks. Ultra-detailed.`.trim();
}

// ── Caption Generator ─────────────────────────────────────────────────────────

async function generateCaption(brief) {
  const platformGuide = {
    instagram: "Instagram (max 2200 chars, 3–5 hashtags inline, CTA in last line)",
    tiktok:    "TikTok (punchy hook in first 3 words, max 300 chars, 5 trending hashtags)",
    pinterest: "Pinterest (keyword-rich, 100–500 chars, descriptive for SEO, 2–3 hashtags)",
  };

  const prompt = `You are the brand voice writer for RoyalishVeda, a premium Himalayan Shilajit brand.

BRAND VOICE: Authoritative but approachable. Ancient wisdom meets modern wellness.
Confident, not pushy. Use words like: "pure", "authentic", "Himalayan", "centuries-old",
"fulvic acid", "vitality", "ritual". Avoid: "amazing", "incredible", "game-changer".

BRIEF:
- Platform: ${platformGuide[brief.platform] || brief.platform}
- Trend angle: ${brief.trend_summary}
- Hook concept: ${brief.hook_angle || "general wellness"}
- Keywords: ${(brief.keywords || []).join(", ") || "shilajit, ayurveda, natural energy"}

Write ONLY the caption text. No explanations. Just the caption.`;

  const msg = await claude.messages.create({
    model:      "claude-opus-4-6",
    max_tokens: 500,
    messages:   [{ role: "user", content: prompt }],
  });

  return msg.content[0]?.text?.trim() ?? "";
}

// ── Hashtag Generator ─────────────────────────────────────────────────────────

async function generateHashtags(brief) {
  const counts = { instagram: 25, tiktok: 8, pinterest: 5 };
  const count  = counts[brief.platform] || 10;

  const msg = await claude.messages.create({
    model:      "claude-opus-4-6",
    max_tokens: 200,
    messages: [{
      role:    "user",
      content: `Generate exactly ${count} hashtags for a ${brief.platform} post about: "${brief.trend_summary}".
Brand: premium Himalayan Shilajit. Mix of niche + broad wellness tags.
Return ONLY the hashtags as a JSON array of strings (without #). Example: ["shilajit","ayurveda"]`,
    }],
  });

  try {
    const raw   = msg.content[0]?.text?.trim() ?? "[]";
    const match = raw.match(/\[[\s\S]*\]/);
    return match ? JSON.parse(match[0]) : [];
  } catch {
    return ["shilajit", "ayurveda", "himalayan", "naturalenergy", "wellness"];
  }
}

// ── Main Brief Processor ──────────────────────────────────────────────────────

async function processBrief(briefId) {
  console.log(`[creative] v4.0 processing brief ${briefId}`);

  // 1. Fetch brief
  const { data: brief, error: fetchError } = await supabase
    .from("content_briefs")
    .select("*")
    .eq("id", briefId)
    .single();

  if (fetchError || !brief) throw new Error(`Brief not found: ${briefId}`);

  if (brief.status !== "pending") {
    console.log(`[creative] Brief ${briefId} status='${brief.status}' — skipping`);
    return { skipped: true, reason: `status is ${brief.status}` };
  }

  // Mark as generating to prevent double-processing
  await supabase.from("content_briefs").update({ status: "generating" }).eq("id", briefId);
  await saveCheckpoint(briefId, "started");

  // 2. Generate caption + hashtags in parallel
  const [caption, hashtags] = await Promise.all([
    generateCaption(brief),
    generateHashtags(brief),
  ]);
  console.log(`[creative] Caption ready (${caption.length} chars)`);
  await saveCheckpoint(briefId, "caption_done", { caption_length: caption.length });

  // Write audit event
  await supabase.from("agent_events").insert({
    agent_name: "priya",
    event_type: "caption_generated",
    payload: { brief_id: briefId, platform: brief.platform, caption_length: caption.length },
  }).catch(() => {});

  // 3. Route to correct model chain
  const { chainKey, contentType, buildFalInput } = routeModel(brief);
  console.log(`[creative] Chain: ${chainKey} | Type: ${contentType}`);
  await saveCheckpoint(briefId, "model_routed", { chain_key: chainKey, content_type: contentType });

  // 4. Create placeholder asset row
  const { data: asset, error: assetError } = await supabase
    .from("assets")
    .insert({
      brief_id:   briefId,
      asset_type: contentType,
      platform:   brief.platform,
      caption,
      hashtags,
      fal_model:  MODEL_CHAINS[chainKey][0], // primary model (updated after fallback if needed)
      status:     "generating",
    })
    .select()
    .single();

  if (assetError) throw new Error(`Failed to create asset row: ${assetError.message}`);

  // 5. Submit to Fal.ai with multi-model fallback
  const webhookUrl = `${process.env.CLOUD_RUN_URL}/webhooks/fal-complete`;

  try {
    const { request_id, modelUsed, isStaticFallback } = await submitWithFallback(
      chainKey,
      buildFalInput,
      webhookUrl,
      briefId
    );

    console.log(`[creative] ✓ Fal.ai job submitted: ${request_id} via ${modelUsed}`);

    // Update asset with actual model used + fal request_id
    await supabase.from("assets").update({
      fal_request_id: request_id,
      fal_model:      modelUsed,
    }).eq("id", asset.id);

    await saveCheckpoint(briefId, "fal_submitted", {
      fal_request_id:    request_id,
      model_used:        modelUsed,
      is_static_fallback: isStaticFallback,
      asset_id:          asset.id,
    });

    return {
      success:        true,
      briefId,
      assetId:        asset.id,
      falRequestId:   request_id,
      modelUsed,
      isStaticFallback,
    };

  } catch (falError) {
    console.error(`[creative] All Fal.ai models failed for brief ${briefId}:`, falError.message);
    await supabase.from("assets").update({ status: "failed" }).eq("id", asset.id);
    await supabase.from("content_briefs").update({ status: "failed" }).eq("id", briefId);
    await saveCheckpoint(briefId, "failed", { error: falError.message });
    throw falError;
  }
}

// ── Entry Point ───────────────────────────────────────────────────────────────

export async function runCreativeAgent({ briefId, trigger = "auto" } = {}) {
  const results = [];

  if (briefId) {
    const result = await processBrief(briefId);
    results.push(result);
  } else {
    const { data: pendingBriefs, error } = await supabase
      .from("content_briefs")
      .select("id, platform")
      .eq("status", "pending")
      .order("created_at", { ascending: true })
      .limit(3);

    if (error) throw new Error(`Failed to fetch pending briefs: ${error.message}`);

    if (!pendingBriefs || pendingBriefs.length === 0) {
      console.log("[creative] No pending briefs");
      return { processed: 0, results: [] };
    }

    console.log(`[creative] Found ${pendingBriefs.length} pending brief(s)`);

    for (const pb of pendingBriefs) {
      try {
        results.push(await processBrief(pb.id));
      } catch (err) {
        console.error(`[creative] Brief ${pb.id} failed:`, err.message);
        results.push({ briefId: pb.id, error: err.message });
      }
    }
  }

  return { processed: results.length, results };
}
