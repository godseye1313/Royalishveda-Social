/**
 * RoyalishVeda — Slack HITL Approval Webhook Relay (Vercel)
 * ─────────────────────────────────────────────────────────────────────────────
 * Slack sends interactive action payloads here (within 3s timeout).
 * This endpoint RELAYS to Cloud Run /webhooks/slack-approval via QStash
 * (Vercel's 300s limit is fine here — we just relay immediately).
 *
 * Slack → Vercel /api/webhooks/approve → QStash → Cloud Run /webhooks/slack-approval
 */

import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { Client as QStashClient } from "@upstash/qstash";

const qstash = new QStashClient({ token: process.env.QSTASH_TOKEN! });

function verifySlackRequest(
  rawBody: string,
  timestamp: string,
  signature: string
): boolean {
  const signingSecret = process.env.SLACK_SIGNING_SECRET;
  if (!signingSecret) return true; // dev mode

  const now = Math.floor(Date.now() / 1000);
  if (Math.abs(now - parseInt(timestamp)) > 300) return false;

  const baseString = `v0:${timestamp}:${rawBody}`;
  const hmac = crypto
    .createHmac("sha256", signingSecret)
    .update(baseString)
    .digest("hex");

  const expected = `v0=${hmac}`;
  try {
    return crypto.timingSafeEqual(
      Buffer.from(expected),
      Buffer.from(signature)
    );
  } catch {
    return false;
  }
}

export async function POST(request: NextRequest) {
  const rawBody = await request.text();
  const timestamp = request.headers.get("x-slack-request-timestamp") ?? "";
  const signature = request.headers.get("x-slack-signature") ?? "";

  if (!verifySlackRequest(rawBody, timestamp, signature)) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
  }

  const cloudRunUrl = process.env.CLOUD_RUN_URL;
  if (!cloudRunUrl) {
    return NextResponse.json({ error: "CLOUD_RUN_URL not set" }, { status: 500 });
  }

  // Acknowledge Slack immediately (must respond within 3 seconds)
  // Then relay to Cloud Run via QStash
  try {
    await qstash.publishJSON({
      url: `${cloudRunUrl}/webhooks/slack-approval`,
      body: {
        rawBody,
        timestamp,
        signature,
      },
      retries: 2,
    });
  } catch (err) {
    console.error("[approve-webhook] QStash relay failed:", err);
    // Still return 200 to Slack — log the error server-side
  }

  // Return empty 200 to Slack immediately
  return new NextResponse("", { status: 200 });
}
