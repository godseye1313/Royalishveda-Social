/**
 * RoyalishVeda — Research Agent Trigger Endpoint
 * ------------------------------------------------
 * Lives on Vercel (Layer 1) — lightweight, under 300s limit.
 * Called by Vercel Cron every 6 hours.
 * Dispatches job to Cloud Run via QStash (Layer 2 → Layer 3).
 *
 * Security:
 *   - CRON_SECRET header required (prevents unauthorized triggers)
 *   - Only fires QStash message — no AI work done here
 */

import { Client as QStashClient } from "@upstash/qstash";
import { NextRequest, NextResponse } from "next/server";

const qstash = new QStashClient({ token: process.env.QSTASH_TOKEN! });

export async function GET(request: NextRequest) {
  // ── Security: Verify Vercel cron secret ─────────────────────────────────
  const authHeader = request.headers.get("authorization");
  const cronSecret = process.env.CRON_SECRET;

  if (cronSecret && authHeader !== `Bearer ${cronSecret}`) {
    console.warn("[trigger-research] Unauthorized request — invalid cron secret");
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const cloudRunUrl = process.env.CLOUD_RUN_URL;
  if (!cloudRunUrl) {
    console.error("[trigger-research] CLOUD_RUN_URL not set");
    return NextResponse.json({ error: "CLOUD_RUN_URL not configured" }, { status: 500 });
  }

  try {
    const response = await qstash.publishJSON({
      url: `${cloudRunUrl}/agents/research`,
      body: {
        trigger: "cron",
        timestamp: new Date().toISOString(),
        source: "vercel-cron",
      },
      retries: 3,
    });

    console.log(`[trigger-research] Job queued — messageId: ${response.messageId}`);

    return NextResponse.json({
      success: true,
      messageId: response.messageId,
      queuedAt: new Date().toISOString(),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    console.error("[trigger-research] QStash publish failed:", message);

    return NextResponse.json(
      { error: "Failed to queue research job", details: message },
      { status: 500 }
    );
  }
}

// Also allow manual POST trigger from dashboard
export async function POST(request: NextRequest) {
  return GET(request);
}
