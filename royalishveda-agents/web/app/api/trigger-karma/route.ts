/**
 * RoyalishVeda — Karma Agent Trigger Endpoint
 * ─────────────────────────────────────────────────────────────────────────────
 * Lives on Vercel (Layer 1) — lightweight, under 300s limit.
 * Called by Vercel Cron daily at 6am.
 * Dispatches job to Cloud Run via QStash (Layer 2 → Layer 3).
 */

import { Client as QStashClient } from "@upstash/qstash";
import { NextRequest, NextResponse } from "next/server";

const qstash = new QStashClient({ token: process.env.QSTASH_TOKEN! });

export async function GET(request: NextRequest) {
  const authHeader = request.headers.get("authorization");
  const cronSecret = process.env.CRON_SECRET;

  if (cronSecret && authHeader !== `Bearer ${cronSecret}`) {
    console.warn("[trigger-karma] Unauthorized request — invalid cron secret");
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const cloudRunUrl = process.env.CLOUD_RUN_URL;
  if (!cloudRunUrl) {
    return NextResponse.json({ error: "CLOUD_RUN_URL not configured" }, { status: 500 });
  }

  try {
    const response = await qstash.publishJSON({
      url: `${cloudRunUrl}/agents/karma`,
      body: {
        trigger: "cron",
        daysBack: 1,
        timestamp: new Date().toISOString(),
        source: "vercel-cron",
      },
      retries: 3,
    });

    console.log(`[trigger-karma] Karma job queued — messageId: ${response.messageId}`);

    return NextResponse.json({
      success: true,
      messageId: response.messageId,
      queuedAt: new Date().toISOString(),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    console.error("[trigger-karma] QStash publish failed:", message);
    return NextResponse.json(
      { error: "Failed to queue karma job", details: message },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  return GET(request);
}
