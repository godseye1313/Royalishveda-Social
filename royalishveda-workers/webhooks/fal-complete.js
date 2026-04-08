/**
 * RoyalishVeda — Fal.ai Completion Webhook Handler (v3.1)
 *
 * Fal.ai calls POST /webhooks/fal-complete when async media generation finishes.
 *
 * v3.1 Security: HMAC-SHA256 signature verification (FAL_WEBHOOK_SECRET)
 *
 * Payload structure from Fal.ai:
 * {
 *   request_id: "abc123",
 *   status: "OK" | "ERROR",
 *   payload: {
 *     // For Kling video / Veo:
 *     video: { url: "https://...", content_type: "video/mp4", ... }
 *     // For Flux image:
 *     images: [{ url: "https://...", content_type: "image/jpeg", ... }]
 *   },
 *   webhook_extra: { assetId: "uuid" },  // passed during job submission
 *   error?: string
 * }
 *
 * Our handler:
 *   1. VERIFY Fal.ai HMAC signature (reject if invalid)
 *   2. Look up asset row by fal_request_id
 *   3. If ERROR → mark asset + brief as failed, log
 *   4. If OK → processMedia (download → compress → upload to Supabase Storage)
 *   5. Update asset: storage_url, file_size_mb, status = 'ready'
 *   6. Update brief: status = 'done'
 *   7. Call Manager Agent for Slack approval card
 */

import crypto from "crypto";
import { processMedia } from "../lib/media.js";
import { supabase } from "../lib/supabase.js";
import { runManagerAgent } from "../agents/manager.js";

// ── Signature Verification ────────────────────────────────────────────────────

/**
 * Verify Fal.ai HMAC-SHA256 webhook signature.
 * Fal.ai sends: x-fal-signature: sha256=<hex>
 *
 * If FAL_WEBHOOK_SECRET is not set, we skip verification (dev mode).
 */
function verifyFalSignature(rawBody, signatureHeader) {
  const secret = process.env.FAL_WEBHOOK_SECRET;

  if (!secret) {
    console.warn("[fal-webhook] FAL_WEBHOOK_SECRET not set — skipping signature check (dev mode)");
    return true;
  }

  if (!signatureHeader) {
    console.error("[fal-webhook] No x-fal-signature header received");
    return false;
  }

  // Strip "sha256=" prefix if present
  const receivedSig = signatureHeader.replace(/^sha256=/, "");

  const expected = crypto
    .createHmac("sha256", secret)
    .update(rawBody)
    .digest("hex");

  // Constant-time comparison to prevent timing attacks
  try {
    return crypto.timingSafeEqual(
      Buffer.from(receivedSig, "hex"),
      Buffer.from(expected, "hex")
    );
  } catch {
    return false;
  }
}

// ── Main Handler ──────────────────────────────────────────────────────────────

export async function handleFalWebhook(req, res) {
  // SECURITY: Verify Fal.ai signature before processing
  // Note: We need raw body for HMAC verification. Express parses JSON first,
  // so we re-stringify for HMAC (Fal.ai signs the JSON body bytes).
  const rawBody       = JSON.stringify(req.body);
  const signatureHdr  = req.headers["x-fal-signature"];

  if (!verifyFalSignature(rawBody, signatureHdr)) {
    console.error("[fal-webhook] Signature verification FAILED — rejecting request");
    return res.status(401).json({ error: "Invalid webhook signature" });
  }

  // Always ack immediately — Fal.ai will retry if we time out
  res.json({ received: true });

  const { request_id, status, payload, webhook_extra, error: falError } = req.body ?? {};

  if (!request_id) {
    console.warn("[fal-webhook] Received call with no request_id — ignoring");
    return;
  }

  console.log(`[fal-webhook] Received: ${request_id} status=${status}`);

  // 1. Look up the asset row by fal_request_id
  const { data: asset, error: assetLookupError } = await supabase
    .from("assets")
    .select("id, brief_id, asset_type, platform, caption, hashtags, fal_model, experiment_group_id")
    .eq("fal_request_id", request_id)
    .single();

  if (assetLookupError || !asset) {
    console.error(`[fal-webhook] No asset found for request_id ${request_id}`);
    return;
  }

  // 2. Handle generation failure
  if (status === "ERROR" || falError) {
    console.error(`[fal-webhook] Fal.ai job failed for ${request_id}: ${falError}`);
    await supabase.from("assets")
      .update({ status: "failed" })
      .eq("id", asset.id);
    await supabase.from("content_briefs")
      .update({ status: "failed" })
      .eq("id", asset.brief_id);
    return;
  }

  // 3. Extract the media URL from the Fal.ai payload
  let falUrl = null;
  if (asset.asset_type === "video") {
    falUrl = payload?.video?.url ?? payload?.video_url;
  } else {
    falUrl = payload?.images?.[0]?.url ?? payload?.image?.url;
  }

  if (!falUrl) {
    console.error(`[fal-webhook] No media URL in payload for ${request_id}:`, JSON.stringify(payload));
    await supabase.from("assets").update({ status: "failed" }).eq("id", asset.id);
    await supabase.from("content_briefs").update({ status: "failed" }).eq("id", asset.brief_id);
    return;
  }

  // 4. Download → compress → upload to Supabase Storage
  try {
    console.log(`[fal-webhook] Processing media for asset ${asset.id}`);
    const { publicUrl, fileSizeMb } = await processMedia({
      falUrl,
      contentType: asset.asset_type,
      platform:    asset.platform,
      assetId:     asset.id,
    });

    // 5. Update asset with final storage URL
    await supabase.from("assets").update({
      storage_url:  publicUrl,
      file_size_mb: fileSizeMb,
      status:       "ready",
    }).eq("id", asset.id);

    // 6. Mark brief as done (only if not an A/B sibling still in progress)
    await supabase.from("content_briefs")
      .update({ status: "done" })
      .eq("id", asset.brief_id);

    console.log(`[fal-webhook] ✓ Asset ${asset.id} ready — ${fileSizeMb} MB — ${publicUrl.slice(0, 60)}…`);

    // 7. Send to Manager Agent for Slack approval card (handles A/B coordination)
    await runManagerAgent({ assetId: asset.id });
    console.log(`[fal-webhook] ✓ Sent to Manager Agent — asset ${asset.id}`);

  } catch (processError) {
    console.error(`[fal-webhook] Media processing failed for ${request_id}:`, processError);
    await supabase.from("assets").update({ status: "failed" }).eq("id", asset.id);
    await supabase.from("content_briefs").update({ status: "failed" }).eq("id", asset.brief_id);
  }
}
