/**
 * /api/cron/analytics (NEW v3.1)
 *
 * Vercel Cron: every 6 hours (0 * /6 * * *)
 * Vercel calls this → we push a job to QStash → QStash calls Cloud Run /agents/analytics
 *
 * The Analytics Agent:
 *   - Pulls engagement metrics from Ayrshare for all published posts (last 30 days)
 *   - Upserts into post_analytics table (idempotent)
 *   - On Sundays: runs Gemini weekly insight analysis → analytics_insights table
 *   - Research weights feed back into the Research Agent's topic prioritization
 *
 * Env vars required:
 *   QSTASH_TOKEN   — Upstash QStash API token
 *   CLOUD_RUN_URL  — Cloud Run service URL
 */

import { NextResponse } from "next/server";
import { dispatchToAgent } from "@/lib/qstash";

export const runtime = "nodejs";

export async function GET() {
  try {
    const messageId = await dispatchToAgent(
      "/agents/analytics",
      { trigger: "cron", timestamp: Date.now() },
      { retries: 2 }
    );
    console.log("[cron/analytics] QStash job published → /agents/analytics", messageId);
    return NextResponse.json({ ok: true, trigger: "analytics", messageId, timestamp: Date.now() });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[cron/analytics] Failed to publish QStash job:", message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
