/**
 * RoyalishVeda — Cloud Run Express Server (v4.0)
 * ─────────────────────────────────────────────────────────────────────────────
 * Entry point for all agent workers running on Google Cloud Run.
 * Receives jobs from Upstash QStash, delegates to agent modules.
 *
 * Routes:
 *   POST /agents/research         ← Scout Agent  (trend scraping + brief creation)
 *   POST /agents/creative         ← Priya Agent  (caption gen + Fal.ai submission)
 *   POST /agents/scheduler        ← Dispatch Agent (upload-post.com publishing) [Phase 3]
 *   POST /agents/karma            ← Karma Agent  (analytics + flywheel)       [v4.0]
 *   POST /webhooks/fal-complete   ← Fal.ai async webhook
 *   POST /webhooks/slack-approval ← Slack HITL approval/reject                [v4.0]
 *   GET  /health                  ← Cloud Run health check
 */

require("dotenv").config();

const express = require("express");
const { Receiver } = require("@upstash/qstash");
const { runResearchAgent } = require("./dist/agents/research");
const { runCreativeAgent, compressAsset, requestApproval } = require("./dist/agents/creative");
const { processApprovalAction, verifySlackSignature } = require("./dist/agents/manager");
const { runKarmaAgent } = require("./dist/agents/karma");
const { runDispatchAgent } = require("./dist/agents/dispatch");

const app = express();

// Raw body buffer for Slack signature verification
app.use((req, res, next) => {
  let data = "";
  req.on("data", (chunk) => { data += chunk; });
  req.on("end", () => {
    req.rawBody = data;
    req.body = data ? (() => { try { return JSON.parse(data); } catch { return {}; } })() : {};
    next();
  });
});

// ─── QStash Signature Verifier ───────────────────────────────────────────────

const qstashReceiver = new Receiver({
  currentSigningKey: process.env.QSTASH_CURRENT_SIGNING_KEY,
  nextSigningKey:    process.env.QSTASH_NEXT_SIGNING_KEY,
});

async function verifyQStashSignature(req, res, next) {
  if (process.env.NODE_ENV === "development") return next();

  try {
    const signature = req.headers["upstash-signature"];
    if (!signature) {
      return res.status(401).json({ error: "Missing QStash signature" });
    }

    const isValid = await qstashReceiver.verify({
      signature,
      body: req.rawBody || JSON.stringify(req.body),
    });

    if (!isValid) {
      return res.status(401).json({ error: "Invalid QStash signature" });
    }

    next();
  } catch (err) {
    console.error("[Server] QStash verification error:", err.message);
    res.status(401).json({ error: "Signature verification failed" });
  }
}

// ─── Health Check ─────────────────────────────────────────────────────────────

app.get("/health", (req, res) => {
  res.json({
    status: "ok",
    service: "royalishveda-agents",
    version: "4.0.0",
    timestamp: new Date().toISOString(),
    agents: [
      "scout (research)  ✅",
      "priya (creative)  ✅",
      "dispatch (scheduler) ✅",
      "nadia (engagement)   🔜",
      "karma (analytics) ✅",
    ],
  });
});

// ─── Scout Agent Route ─────────────────────────────────────────────────────────

app.post("/agents/research", verifyQStashSignature, async (req, res) => {
  const jobId = req.headers["upstash-message-id"] ?? "local";
  console.log(`[Server] Scout Agent triggered — job: ${jobId}`);

  res.status(202).json({ accepted: true, jobId });

  try {
    const result = await runResearchAgent();
    console.log("[Server] Scout Agent completed:", result);
  } catch (err) {
    console.error("[Server] Scout Agent failed:", err.message);
  }
});

// ─── Priya (Creative) Agent Route ─────────────────────────────────────────────

app.post("/agents/creative", verifyQStashSignature, async (req, res) => {
  const { briefId } = req.body;
  const jobId = req.headers["upstash-message-id"] ?? "local";

  if (!briefId) {
    return res.status(400).json({ error: "briefId required" });
  }

  console.log(`[Server] Priya Agent triggered — briefId: ${briefId}, job: ${jobId}`);

  res.status(202).json({ accepted: true, briefId, jobId });

  try {
    const result = await runCreativeAgent(briefId);
    console.log("[Server] Priya Agent submitted to Fal.ai:", result);
  } catch (err) {
    console.error("[Server] Priya Agent failed:", err.message);
  }
});

// ─── Dispatch (Scheduler) Agent Route ─────────────────────────────────────────

app.post("/agents/scheduler", verifyQStashSignature, async (req, res) => {
  const { assetId, platform } = req.body;
  const jobId = req.headers["upstash-message-id"] ?? "local";

  if (!assetId) {
    return res.status(400).json({ error: "assetId required" });
  }

  console.log(`[Server] Dispatch Agent triggered — assetId: ${assetId}, job: ${jobId}`);

  res.status(202).json({ accepted: true, assetId, platform, jobId });

  try {
    const result = await runDispatchAgent(assetId, platform ?? "instagram");
    console.log("[Server] Dispatch Agent completed:", result);
  } catch (err) {
    console.error("[Server] Dispatch Agent failed:", err.message);
  }
});

// ─── Karma (Analytics) Agent Route ────────────────────────────────────────────

app.post("/agents/karma", verifyQStashSignature, async (req, res) => {
  const { daysBack = 1 } = req.body;
  const jobId = req.headers["upstash-message-id"] ?? "local";

  console.log(`[Server] Karma Agent triggered — daysBack: ${daysBack}, job: ${jobId}`);

  res.status(202).json({ accepted: true, daysBack, jobId });

  try {
    const result = await runKarmaAgent(daysBack);
    console.log("[Server] Karma Agent completed:", result);
  } catch (err) {
    console.error("[Server] Karma Agent failed:", err.message);
  }
});

// ─── Fal.ai Async Webhook ─────────────────────────────────────────────────────

app.post("/webhooks/fal-complete", async (req, res) => {
  // No QStash signature — this comes directly from Fal.ai
  const { request_id, status, payload } = req.body;
  console.log(`[Server] Fal.ai webhook — request_id: ${request_id}, status: ${status}`);

  // Acknowledge immediately to prevent Fal.ai from retrying
  res.sendStatus(200);

  if (status !== "OK" && status !== "COMPLETED") {
    console.error(`[Server] Fal.ai job failed for request_id: ${request_id}`);

    const { createClient } = require("@supabase/supabase-js");
    const supabase = createClient(
      process.env.SUPABASE_URL,
      process.env.SUPABASE_SERVICE_ROLE_KEY
    );

    // Mark asset as failed
    await supabase
      .from("assets")
      .update({ status: "failed" })
      .eq("fal_request_id", request_id);

    // Also reset the brief to pending so it can be re-queued
    const { data: asset } = await supabase
      .from("assets")
      .select("brief_id")
      .eq("fal_request_id", request_id)
      .single();

    if (asset?.brief_id) {
      // Only reset brief if still "generating" — don't touch "done" briefs
      // (a late ERROR webhook after a successful COMPLETED webhook would otherwise
      //  undo the "done" status and re-queue the brief unnecessarily)
      const { data: brief } = await supabase
        .from("content_briefs")
        .select("status")
        .eq("id", asset.brief_id)
        .single();

      if (brief?.status === "generating") {
        await supabase
          .from("content_briefs")
          .update({ status: "pending", checkpoint_state: null })
          .eq("id", asset.brief_id);
        console.log(`[Server] Brief ${asset.brief_id} reset to pending after Fal.ai error`);
      } else {
        console.log(`[Server] Brief ${asset.brief_id} is "${brief?.status}" — not resetting after Fal.ai error`);
      }
    }

    return;
  }

  try {
    const { createClient } = require("@supabase/supabase-js");
    const supabase = createClient(
      process.env.SUPABASE_URL,
      process.env.SUPABASE_SERVICE_ROLE_KEY
    );

    // Look up the asset record by fal_request_id
    const { data: asset, error } = await supabase
      .from("assets")
      .select("*, content_briefs(platform, hook_angle, trend_summary, keywords, competitor_insights, checkpoint_state)")
      .eq("fal_request_id", request_id)
      .single();

    if (error || !asset) {
      console.error("[Server] Asset not found for request_id:", request_id);
      return;
    }

    // Extract media URL from Fal.ai payload
    const mediaUrl =
      payload?.video?.url ??
      payload?.images?.[0]?.url ??
      payload?.image?.url ??
      null;

    if (!mediaUrl) {
      console.error("[Server] No media URL in Fal.ai payload:", JSON.stringify(payload));
      return;
    }

    const platform = asset.content_briefs?.platform ?? asset.platform;

    // Compress asset (ffmpeg)
    console.log("[Server] Compressing asset for platform:", platform);
    const compressedUrl = await compressAsset(mediaUrl, platform, request_id);

    // Update asset with final URL and mark ready
    await supabase
      .from("assets")
      .update({
        storage_url: compressedUrl,
        asset_type: compressedUrl.match(/\.(mp4|mov)/) ? "video" : "image",
        status: "ready",
      })
      .eq("id", asset.id);

    // Recover caption from brief checkpoint_state
    const checkpoint = asset.content_briefs?.checkpoint_state;
    const caption = checkpoint?.caption;

    if (!caption) {
      console.error("[Server] No caption found in checkpoint state for asset:", asset.id, "brief:", asset.brief_id);
      console.error("[Server] checkpoint_state keys:", Object.keys(checkpoint ?? {}));
      return;
    }

    // Validate caption object before calling requestApproval
    if (!caption.caption || !Array.isArray(caption.hashtags) || !caption.cta || !caption.alt_text) {
      console.error("[Server] Caption object malformed:", JSON.stringify(caption).slice(0, 300));
      return;
    }

    console.log("[Server] Calling requestApproval — platform:", platform, "assetId:", asset.id, "briefId:", asset.brief_id);

    // Request HITL approval via Slack
    const approvalId = await requestApproval({
      briefId: asset.brief_id,
      assetId: asset.id,
      platform,
      caption,
      mediaUrl: compressedUrl,
      reflectionScores: checkpoint?.reflectionScores ?? {
        hook_score: 0,
        brand_voice_score: 0,
        cta_clarity_score: 0,
        uniqueness_score: 0,
        suggestions: "",
      },
    });

    console.log("[Server] Fal.ai webhook processed. Approval queued:", approvalId);
  } catch (err) {
    console.error("[Server] Fal.ai webhook processing error:", err.message, err.stack?.split("\n").slice(0, 3).join(" | "));
  }
});

// ─── Slack HITL Approval Webhook ──────────────────────────────────────────────

app.post("/webhooks/slack-approval", async (req, res) => {
  const timestamp  = req.headers["x-slack-request-timestamp"] ?? "";
  const signature  = req.headers["x-slack-signature"] ?? "";
  const rawBody    = req.rawBody ?? "";

  // Verify Slack signature
  if (!verifySlackSignature(rawBody, timestamp, signature)) {
    console.warn("[Server] Slack signature verification failed");
    return res.status(401).json({ error: "Invalid Slack signature" });
  }

  // Slack sends URL-encoded payload for interactive actions
  let payload;
  try {
    const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body;
    payload =
      typeof body.payload === "string" ? JSON.parse(body.payload) : body.payload ?? body;
  } catch {
    return res.status(400).json({ error: "Invalid payload" });
  }

  const action    = payload?.actions?.[0];
  const actionId  = action?.action_id;
  const approvalId = action?.value;
  const user      = payload?.user;

  if (!actionId || !approvalId) {
    return res.status(400).json({ error: "Missing action_id or approval value" });
  }

  // Acknowledge Slack immediately (3s timeout)
  res.status(200).send("");

  try {
    const result = await processApprovalAction({
      approvalId,
      action: actionId,
      reviewerUserId: user?.id,
      reviewerName:   user?.name ?? user?.username ?? "Team Member",
      regenerateOnReject: true,
    });

    console.log("[Server] Slack approval processed:", result.message);
  } catch (err) {
    console.error("[Server] Slack approval error:", err.message);
  }
});

// ─── Global Error Handler ─────────────────────────────────────────────────────

app.use((err, req, res, _next) => {
  console.error("[Server] Unhandled error:", err.message);
  res.status(500).json({ error: "Internal server error" });
});

// ─── Start ────────────────────────────────────────────────────────────────────

const PORT = process.env.PORT || 8080;
app.listen(PORT, () => {
  console.log(`[Server] RoyalishVeda agents v4.0 running on port ${PORT}`);
  console.log(`[Server] Environment: ${process.env.NODE_ENV ?? "production"}`);
});

module.exports = app;
