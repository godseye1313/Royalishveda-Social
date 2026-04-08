/**
 * /api/webhooks/qstash
 *
 * Receives status callbacks from QStash (job success / failure / dead-letter).
 * QStash POSTs here when a Cloud Run job:
 *   - Succeeds (status: "DELIVERED")
 *   - Fails after all retries (status: "FAILED")
 *   - Is moved to dead-letter queue (status: "CANCELLED")
 *
 * All requests are verified with QStash's HMAC signature before processing.
 */

import { NextRequest, NextResponse } from "next/server";
import { qstashReceiver } from "@/lib/qstash";
import { supabaseAdmin } from "@/lib/supabase";

export async function POST(req: NextRequest) {
  const body = await req.text();

  // --- QStash Signature Verification ---
  const signature = req.headers.get("upstash-signature");
  if (!signature) {
    console.warn("[qstash-webhook] Missing signature header");
    return NextResponse.json({ error: "Missing signature" }, { status: 401 });
  }

  const isValid = await qstashReceiver.verify({
    signature,
    body,
    url: `${process.env.NEXT_PUBLIC_APP_URL}/api/webhooks/qstash`,
  });

  if (!isValid) {
    console.warn("[qstash-webhook] Invalid signature — possible spoofed request");
    return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
  }

  // --- Parse Callback ---
  let event: QStashCallback;
  try {
    event = JSON.parse(body);
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  console.log(`[qstash-webhook] Event: ${event.state} — url: ${event.url}`);

  // Route to handler by state
  if (event.state === "FAILED" || event.state === "CANCELLED") {
    await handleFailedJob(event);
  }

  // Always return 200 so QStash doesn't retry the callback
  return NextResponse.json({ received: true });
}

async function handleFailedJob(event: QStashCallback) {
  const url = event.url ?? "";

  if (url.includes("/agents/research")) {
    console.error("[qstash-webhook] Research Agent job FAILED:", event);
    // Could alert via Slack/email here
  }

  if (url.includes("/agents/creative")) {
    // Extract briefId from the request body if available
    try {
      const reqBody = JSON.parse(event.body ?? "{}");
      if (reqBody.briefId) {
        await supabaseAdmin
          .from("content_briefs")
          .update({ status: "failed" })
          .eq("id", reqBody.briefId);
        console.error(`[qstash-webhook] Creative Agent FAILED for brief ${reqBody.briefId}`);
      }
    } catch {
      console.error("[qstash-webhook] Could not parse creative job body");
    }
  }

  if (url.includes("/agents/scheduler")) {
    console.error("[qstash-webhook] Scheduler Agent job FAILED:", event);
  }
}

// QStash callback payload shape
type QStashCallback = {
  messageId: string;
  topicName?: string;
  url?: string;
  state: "DELIVERED" | "FAILED" | "CANCELLED" | "RETRY";
  maxRetries?: number;
  retried?: number;
  notBefore?: number;
  createdAt?: number;
  body?: string;
  responseStatus?: number;
  responseBody?: string;
};
