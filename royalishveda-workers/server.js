/**
 * RoyalishVeda — Cloud Run Agent Server (v3.1)
 * Layer 3: Long-running worker processes (3600s timeout)
 *
 * Routes:
 *   POST /agents/research   ← fired by QStash from Vercel cron (daily 3AM UTC)
 *   POST /agents/creative   ← fired by QStash when new brief is pending
 *   POST /agents/manager    ← fired internally after Fal.ai media is ready
 *   POST /agents/scheduler  ← fired by QStash every 15min
 *   POST /agents/analytics  ← NEW v3.1: fired by QStash every 6hr
 *   POST /webhooks/fal-complete  ← fired by Fal.ai when media is ready (HMAC verified)
 *   GET  /health            ← Cloud Run health check
 */

import "express-async-errors";
import express from "express";
import { runResearchAgent }   from "./agents/research.js";
import { runCreativeAgent }   from "./agents/creative.js";
import { runManagerAgent }    from "./agents/manager.js";
import { runSchedulerAgent }  from "./agents/scheduler.js";
import { runAnalyticsAgent }  from "./agents/analytics.js";
import { handleFalWebhook }   from "./webhooks/fal-complete.js";

const app  = express();
const PORT = parseInt(process.env.PORT ?? "8080", 10);

// ── Middleware ────────────────────────────────────────────────────────────────

app.use(express.json({ limit: "10mb" }));

// Request logging
app.use((req, _res, next) => {
  console.log(`[${new Date().toISOString()}] ${req.method} ${req.path}`);
  next();
});

// ── Health Check ─────────────────────────────────────────────────────────────

app.get("/health", (_req, res) => {
  res.json({ status: "ok", version: "3.1", timestamp: new Date().toISOString() });
});

// ── Agent Route Auth ─────────────────────────────────────────────────────────
// All /agents/* routes require Authorization: Bearer <CLOUD_RUN_SECRET>
// This secret is set by Vercel when dispatching via QStash headers.

app.use("/agents", (req, res, next) => {
  const secret = process.env.CLOUD_RUN_SECRET;
  if (!secret) { next(); return; } // skip check if secret not configured
  const auth = req.headers["authorization"] ?? "";
  if (auth === `Bearer ${secret}`) { next(); return; }
  console.warn(`[auth] Rejected ${req.method} ${req.path} — missing/invalid CLOUD_RUN_SECRET`);
  res.status(403).json({ error: "Forbidden" });
});

// ── Agent Routes ──────────────────────────────────────────────────────────────

/**
 * Research Agent
 * Body: { trigger: "cron"|"manual", platforms: string[], timestamp: number }
 */
app.post("/agents/research", async (req, res) => {
  // Return 200 immediately — QStash requires a fast ack to avoid retries
  res.json({ accepted: true, agent: "research", timestamp: Date.now() });

  // Run agent asynchronously after response is sent
  try {
    console.log("[research] Starting agent run:", req.body);
    const result = await runResearchAgent({
      trigger:   req.body.trigger   ?? "cron",
      platforms: req.body.platforms ?? ["instagram", "facebook"],
    });
    console.log(`[research] Completed. Briefs created: ${result.briefsCreated}`);
  } catch (err) {
    console.error("[research] Agent failed:", err);
  }
});

/**
 * Creative Agent
 * Body: { briefId?: string, trigger?: "auto" }
 *
 * If briefId → process that specific brief.
 * Otherwise  → auto-pick all pending briefs (max 3).
 */
app.post("/agents/creative", async (req, res) => {
  res.json({ accepted: true, agent: "creative", timestamp: Date.now() });
  try {
    console.log("[creative] Starting agent run:", req.body);
    const result = await runCreativeAgent({
      briefId: req.body.briefId,
      trigger: req.body.trigger ?? "auto",
    });
    console.log(`[creative] Completed. Processed: ${result.processed}`, result.results);
  } catch (err) {
    console.error("[creative] Agent failed:", err);
  }
});

/**
 * Scheduler Agent
 * Body: { trigger: "cron" }
 *
 * Finds all posts due in the next 15 min and publishes them via Ayrshare.
 */
app.post("/agents/scheduler", async (req, res) => {
  res.json({ accepted: true, agent: "scheduler", timestamp: Date.now() });
  try {
    console.log("[scheduler] Starting agent run:", req.body);
    const result = await runSchedulerAgent();
    console.log(`[scheduler] Completed — attempted: ${result.attempted}, posted: ${result.posted}, failed: ${result.failed}`);
  } catch (err) {
    console.error("[scheduler] Agent failed:", err);
  }
});

/**
 * Manager Agent
 * Body: { assetId: string }
 *
 * Called internally (by fal-complete webhook) after media is processed.
 * Creates a pending_approval scheduled_post and sends Slack approval card.
 * Handles both single-variant and A/B experiment flows.
 */
app.post("/agents/manager", async (req, res) => {
  res.json({ accepted: true, agent: "manager", timestamp: Date.now() });
  try {
    const { assetId } = req.body;
    if (!assetId) { console.error("[manager] Missing assetId in body"); return; }
    const result = await runManagerAgent({ assetId });
    if (result.status === "waiting_for_sibling") {
      console.log(`[manager] Waiting for A/B sibling — postId: ${result.scheduledPostId}`);
    } else if (result.status === "ab_card_sent") {
      console.log(`[manager] A/B card sent — experiment: ${result.experimentGroupId}`);
    } else {
      console.log(`[manager] Approval sent — postId: ${result.scheduledPostId}, slackTs: ${result.slackTs}`);
    }
  } catch (err) {
    console.error("[manager] Agent failed:", err);
  }
});

/**
 * Analytics Agent (NEW v3.1)
 * Body: { trigger: "cron" | "manual" }
 *
 * Pulls engagement metrics from Ayrshare for all published posts (last 30 days).
 * On Sundays: runs Gemini weekly insight analysis.
 * Feeds research_weights back to Research Agent.
 */
app.post("/agents/analytics", async (req, res) => {
  res.json({ accepted: true, agent: "analytics", timestamp: Date.now() });
  try {
    console.log("[analytics] Starting agent run:", req.body);
    const result = await runAnalyticsAgent(req.body);
    console.log(`[analytics] Completed — analyzed: ${result.analyzed}, errors: ${result.errors ?? 0}`);
  } catch (err) {
    console.error("[analytics] Agent failed:", err);
  }
});

/**
 * Fal.ai completion webhook
 * Called by Fal.ai when async media generation (Kling/Veo/Flux) finishes.
 * Triggers: HMAC verify → download → compress → Supabase Storage → Manager Agent → Slack.
 */
app.post("/webhooks/fal-complete", handleFalWebhook);

// ── Error Handler ─────────────────────────────────────────────────────────────

app.use((err, _req, res, _next) => {
  console.error("[server] Unhandled error:", err);
  res.status(500).json({ error: "Internal server error" });
});

// ── Boot ──────────────────────────────────────────────────────────────────────

app.listen(PORT, () => {
  console.log(`[server] RoyalishVeda workers v3.1 running on port ${PORT}`);
  console.log(`[server] Environment: ${process.env.NODE_ENV ?? "development"}`);
  console.log(`[server] Agents: research | creative | manager | scheduler | analytics`);
});
