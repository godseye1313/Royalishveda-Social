/**
 * RoyalishVeda v4.0 — Slack Approval Callback Webhook (Phase A4)
 *
 * Receives interactive button callbacks from Slack approval cards
 * (sent by sendSlackApprovalCard in src/lib/slack-notify.ts).
 *
 * Setup in Slack App:
 *   Settings → Interactivity & Shortcuts → Request URL:
 *   https://royalishveda-vercel.vercel.app/api/webhooks/approve
 *
 * Supported actions:
 *   approve_queue_item  — approve an approval_queue entry + trigger Dispatch
 *   reject_queue_item   — reject an approval_queue entry
 *
 * Env vars required:
 *   SLACK_SIGNING_SECRET
 *   SLACK_BOT_TOKEN
 *   SLACK_APPROVAL_CHANNEL
 *   SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY
 *   QSTASH_TOKEN + CLOUD_RUN_URL
 */

import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { Client as QStashClient } from "@upstash/qstash";
import { updateSlackApprovalCard } from "@/lib/slack-notify";
import crypto from "crypto";

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────

function getSupabase() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );
}

async function verifySlackSignature(
  req: NextRequest,
  rawBody: string
): Promise<boolean> {
  const secret = process.env.SLACK_SIGNING_SECRET;
  if (!secret) return false;

  const timestamp = req.headers.get("x-slack-request-timestamp");
  const slackSig = req.headers.get("x-slack-signature");
  if (!timestamp || !slackSig) return false;

  // Reject requests older than 5 minutes
  if (Math.abs(Math.floor(Date.now() / 1000) - parseInt(timestamp)) > 300) {
    return false;
  }

  const baseString = `v0:${timestamp}:${rawBody}`;
  const computed = `v0=${crypto
    .createHmac("sha256", secret)
    .update(baseString)
    .digest("hex")}`;

  return crypto.timingSafeEqual(
    Buffer.from(computed, "utf8"),
    Buffer.from(slackSig, "utf8")
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// POST handler
// ─────────────────────────────────────────────────────────────────────────────

export async function POST(req: NextRequest) {
  const rawBody = await req.text();

  // 1. Verify Slack signature
  const isValid = await verifySlackSignature(req, rawBody);
  if (!isValid) {
    console.error("[webhooks/approve] Slack signature verification failed");
    return new NextResponse("Unauthorized", { status: 401 });
  }

  // 2. Parse payload
  const params = new URLSearchParams(rawBody);
  const payload = JSON.parse(params.get("payload") ?? "{}");

  const action = payload.actions?.[0];
  const user = payload.user;
  if (!action || !user) {
    return NextResponse.json({ ok: true }); // Ack
  }

  const actionId = action.action_id as string;
  const approvalId = action.value as string;
  const reviewerName = user.name ?? user.username ?? "Slack user";
  const reviewerSlackId = user.id ?? "";
  const messageTs = payload.message?.ts as string | undefined;
  const channelId = payload.channel?.id as string | undefined;

  console.log(`[webhooks/approve] ${actionId} on ${approvalId} by ${reviewerName}`);

  const supabase = getSupabase();

  // 3. Fetch queue item
  const { data: item, error: fetchErr } = await supabase
    .from("approval_queue")
    .select("*")
    .eq("id", approvalId)
    .single();

  if (fetchErr || !item) {
    console.error(`[webhooks/approve] Approval item ${approvalId} not found`);
    return NextResponse.json({ ok: true }); // Ack anyway
  }

  // Idempotency guard
  if (item.status !== "pending") {
    console.warn(`[webhooks/approve] Item ${approvalId} already ${item.status} — ignoring`);
    return NextResponse.json({ ok: true });
  }

  const now = new Date().toISOString();

  // 4. Process action
  if (actionId === "approve_queue_item") {
    // Update approval_queue
    await supabase.from("approval_queue").update({
      status: "approved",
      reviewer_email: reviewerSlackId,
      reviewed_at: now,
    }).eq("id", approvalId);

    // Mirror on assets
    await supabase.from("assets").update({
      approval_status: "approved",
    }).eq("id", item.asset_id);

    // Audit event
    await supabase.from("agent_events").insert({
      agent_name: "dispatch",
      event_type: "approval_received",
      payload: {
        approval_id: approvalId,
        asset_id: item.asset_id,
        action: "approve",
        reviewer: reviewerName,
        source: "slack",
      },
    });

    // Trigger Dispatch Agent via QStash
    try {
      const qstash = new QStashClient({ token: process.env.QSTASH_TOKEN! });
      await qstash.publishJSON({
        url: `${process.env.CLOUD_RUN_URL}/agents/dispatch`,
        body: {
          approval_id: approvalId,
          asset_id: item.asset_id,
          platform: item.platform,
          caption: item.caption,
          media_url: item.media_url,
          scheduled_at: item.scheduled_at,
        },
        retries: 3,
      });
      console.log(`[webhooks/approve] ✅ Dispatch queued for asset ${item.asset_id}`);
    } catch (qErr) {
      console.error("[webhooks/approve] QStash failed:", qErr);
      // Non-fatal — manual trigger available
    }

    // Update Slack message in-place
    if (messageTs && channelId) {
      await updateSlackApprovalCard({
        channel: channelId,
        ts: messageTs,
        approvalId,
        action: "approved",
        reviewerName,
      });
    }

  } else if (actionId === "reject_queue_item") {
    // Update approval_queue
    await supabase.from("approval_queue").update({
      status: "rejected",
      reviewer_email: reviewerSlackId,
      reviewed_at: now,
      rejection_reason: "Rejected via Slack",
    }).eq("id", approvalId);

    // Mirror on assets
    await supabase.from("assets").update({
      approval_status: "rejected",
    }).eq("id", item.asset_id);

    // Audit event
    await supabase.from("agent_events").insert({
      agent_name: "dispatch",
      event_type: "approval_received",
      payload: {
        approval_id: approvalId,
        asset_id: item.asset_id,
        action: "reject",
        reviewer: reviewerName,
        source: "slack",
      },
    });

    // Update Slack message in-place
    if (messageTs && channelId) {
      await updateSlackApprovalCard({
        channel: channelId,
        ts: messageTs,
        approvalId,
        action: "rejected",
        reviewerName,
      });
    }

    console.log(`[webhooks/approve] ❌ Rejected asset ${item.asset_id} by ${reviewerName}`);
  } else {
    console.warn(`[webhooks/approve] Unknown action_id: ${actionId}`);
  }

  // Always return 200 to Slack (Slack retries on non-2xx)
  return NextResponse.json({ ok: true });
}
