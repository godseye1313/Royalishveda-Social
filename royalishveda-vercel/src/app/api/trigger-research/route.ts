/**
 * /api/trigger-research
 *
 * Fires the Research Agent via QStash → Cloud Run.
 * Called by:
 *   - Vercel Cron every 6 hours (vercel.json)
 *   - Dashboard "Run Now" button (POST with x-dashboard-secret header)
 *
 * Never runs AI workloads here — just dispatches and returns immediately.
 */

import { NextRequest, NextResponse } from "next/server";
import { dispatchToAgent } from "@/lib/qstash";
import { sendSlackResearchAlert } from "@/lib/slack-notify";

// Vercel cron calls this as GET
export async function GET(req: NextRequest) {
  return handleTrigger(req, "cron");
}

// Dashboard manual trigger calls this as POST
export async function POST(req: NextRequest) {
  // Validate dashboard secret to prevent unauthorized manual triggers
  const secret = req.headers.get("x-dashboard-secret");
  if (secret !== process.env.DASHBOARD_SECRET?.trim()) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return handleTrigger(req, "manual");
}

async function handleTrigger(req: NextRequest, trigger: "cron" | "manual") {
  try {
    const messageId = await dispatchToAgent(
      "/agents/research",
      {
        trigger,
        timestamp: Date.now(),
        platforms: ["instagram", "tiktok", "pinterest"],
      },
      { retries: 3 }
    );

    console.log(`[trigger-research] Dispatched to Cloud Run — messageId: ${messageId}`);

    // Fire off Slack notification (non-blocking)
    sendSlackResearchAlert({
      title: "Research Agent Triggered",
      summary: "Scout is now scraping Reddit, TikTok, Meta Ads Library, and competitor Instagram profiles.",
      dashboardUrl: "https://royalishveda-vercel.vercel.app/intelligence",
    }).catch((err) => console.error("[trigger-research] Failed to send Slack alert:", err));

    return NextResponse.json({
      queued: true,
      messageId,
      trigger,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    console.error("[trigger-research] Failed to dispatch:", error);
    return NextResponse.json(
      { error: "Failed to queue research job" },
      { status: 500 }
    );
  }
}
