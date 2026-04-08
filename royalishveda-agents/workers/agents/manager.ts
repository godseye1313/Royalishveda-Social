/**
 * RoyalishVeda — HITL Approval Manager (v4.0)
 * ─────────────────────────────────────────────────────────────────────────────
 * Handles the Human-in-the-Loop approval gate between Priya and Dispatch.
 *
 * Flow:
 *   Slack user clicks Approve/Reject
 *     → Vercel /api/webhooks/approve (Layer 1) verifies Slack signature
 *     → POSTs to Cloud Run /webhooks/slack-approval (Layer 3)
 *     → This module processes the action:
 *         Approve → update approval_queue.status = 'approved'
 *                 → update asset.approval_status = 'approved'
 *                 → queue Dispatch via QStash
 *                 → update Slack message in-place (green confirmation)
 *         Reject  → update approval_queue.status = 'rejected'
 *                 → update asset.approval_status = 'rejected'
 *                 → update Slack message in-place (red rejection)
 *                 → optionally queue regeneration
 */

import { createClient } from "@supabase/supabase-js";
import { Client as QStashClient } from "@upstash/qstash";
import axios from "axios";
import crypto from "crypto";

// ─── Clients ─────────────────────────────────────────────────────────────────

const supabase = createClient(
  process.env.SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

const qstash = new QStashClient({ token: process.env.QSTASH_TOKEN!, baseUrl: process.env.QSTASH_URL || "https://qstash.upstash.io" });

// ─── Slack signature verification ────────────────────────────────────────────

export function verifySlackSignature(
  rawBody: string,
  timestamp: string,
  signature: string
): boolean {
  if (!process.env.SLACK_SIGNING_SECRET) {
    console.warn("[Manager] SLACK_SIGNING_SECRET not set — skipping verification");
    return true;
  }

  const sigBaseString = `v0:${timestamp}:${rawBody}`;
  const hmac = crypto
    .createHmac("sha256", process.env.SLACK_SIGNING_SECRET)
    .update(sigBaseString)
    .digest("hex");

  const expectedSignature = `v0=${hmac}`;

  // Prevent replay attacks — reject if timestamp > 5 minutes old
  const now = Math.floor(Date.now() / 1000);
  if (Math.abs(now - parseInt(timestamp)) > 300) {
    console.warn("[Manager] Slack timestamp too old — possible replay attack");
    return false;
  }

  return crypto.timingSafeEqual(
    Buffer.from(expectedSignature),
    Buffer.from(signature)
  );
}

// ─── Load approval queue entry ────────────────────────────────────────────────

async function loadApprovalEntry(approvalId: string) {
  const { data, error } = await supabase
    .from("approval_queue")
    .select(
      `
      *,
      assets (
        id,
        brief_id,
        platform,
        storage_url,
        asset_type
      )
    `
    )
    .eq("id", approvalId)
    .single();

  if (error || !data) {
    throw new Error(`Approval entry not found: ${approvalId}`);
  }

  return data;
}

// ─── Update Slack message in-place ───────────────────────────────────────────

async function updateSlackMessage(
  messageTs: string,
  status: "approved" | "rejected",
  reviewerInfo: string
): Promise<void> {
  if (!process.env.SLACK_BOT_TOKEN || !messageTs) {
    console.warn("[Manager] Cannot update Slack message — missing bot token or message ts");
    return;
  }

  const emoji = status === "approved" ? "✅" : "❌";
  const label = status === "approved" ? "APPROVED" : "REJECTED";
  const color = status === "approved" ? "#1A7A1A" : "#B22222";

  const blocks = [
    {
      type: "section",
      text: {
        type: "mrkdwn",
        text: `${emoji} *Post ${label}* by ${reviewerInfo}`,
      },
    },
    {
      type: "context",
      elements: [
        {
          type: "mrkdwn",
          text: `Reviewed at ${new Date().toLocaleString("en-US", { timeZone: "America/New_York" })} ET`,
        },
      ],
    },
  ];

  try {
    await axios.post(
      "https://slack.com/api/chat.update",
      {
        channel: process.env.SLACK_CHANNEL_ID ?? "#approvals",
        ts: messageTs,
        blocks,
        attachments: [{ color }],
      },
      {
        headers: {
          Authorization: `Bearer ${process.env.SLACK_BOT_TOKEN}`,
          "Content-Type": "application/json",
        },
        timeout: 10_000,
      }
    );
  } catch (err) {
    console.warn("[Manager] Slack message update failed (non-fatal):", (err as Error).message);
  }
}

// ─── Queue Dispatch Agent ─────────────────────────────────────────────────────

async function queueDispatch(assetId: string, platform: string): Promise<void> {
  console.log(`[Manager] Queuing Dispatch Agent for asset ${assetId}...`);

  await qstash.publishJSON({
    url: `${process.env.CLOUD_RUN_URL}/agents/scheduler`,
    body: {
      assetId,
      platform,
      triggeredAt: new Date().toISOString(),
      source: "hitl_approval",
    },
    retries: 3,
  });

  console.log("[Manager] Dispatch job queued successfully");
}

// ─── Queue Regeneration ───────────────────────────────────────────────────────

async function queueRegeneration(
  briefId: string,
  rejectionReason?: string
): Promise<void> {
  console.log(`[Manager] Queuing regeneration for brief ${briefId}...`);

  // Reset brief status to pending so Priya will pick it up again
  await supabase
    .from("content_briefs")
    .update({
      status: "pending",
      checkpoint_state: null,
    })
    .eq("id", briefId);

  await qstash.publishJSON({
    url: `${process.env.CLOUD_RUN_URL}/agents/creative`,
    body: {
      briefId,
      triggeredAt: new Date().toISOString(),
      source: "hitl_rejection",
      rejectionReason: rejectionReason ?? "Human reviewer rejected",
    },
    retries: 3,
    delay: 60, // 1-minute delay before regeneration
  });
}

// ─── Main: Process Approval Action ───────────────────────────────────────────

export async function processApprovalAction(params: {
  approvalId: string;
  action: "approve_post" | "reject_post";
  reviewerUserId?: string;
  reviewerName?: string;
  regenerateOnReject?: boolean;
}): Promise<{
  success: boolean;
  approvalId: string;
  action: string;
  assetId?: string;
  message: string;
}> {
  const {
    approvalId,
    action,
    reviewerUserId = "unknown",
    reviewerName = "Team Member",
    regenerateOnReject = true,
  } = params;

  console.log(`[Manager] Processing ${action} for approval: ${approvalId}`);

  const entry = await loadApprovalEntry(approvalId);

  // Guard against double-processing
  if (entry.status !== "pending") {
    console.warn(`[Manager] Approval ${approvalId} already processed: ${entry.status}`);
    return {
      success: false,
      approvalId,
      action,
      message: `Already processed: ${entry.status}`,
    };
  }

  const asset = Array.isArray(entry.assets) ? entry.assets[0] : entry.assets;
  const assetId = entry.asset_id;
  const briefId = entry.brief_id;
  const slackTs = entry.slack_message_ts;

  if (action === "approve_post") {
    // ── APPROVE ──────────────────────────────────────────────────────────────

    // Update approval_queue
    await supabase
      .from("approval_queue")
      .update({
        status: "approved",
        reviewer_email: reviewerUserId,
        reviewed_at: new Date().toISOString(),
      })
      .eq("id", approvalId);

    // Update asset
    await supabase
      .from("assets")
      .update({ approval_status: "approved" })
      .eq("id", assetId);

    // Update brief to approved
    await supabase
      .from("content_briefs")
      .update({ status: "approved" })
      .eq("id", briefId);

    // Log event
    await supabase.from("agent_events").insert({
      agent_name: "manager",
      event_type: "post_approved",
      payload: {
        approval_id: approvalId,
        asset_id: assetId,
        brief_id: briefId,
        reviewer: reviewerName,
      },
    });

    // Queue Dispatch Agent
    await queueDispatch(assetId, entry.platform);

    // Update Slack message
    await updateSlackMessage(slackTs, "approved", reviewerName);

    console.log(`[Manager] Post approved and queued for dispatch: ${assetId}`);

    return {
      success: true,
      approvalId,
      action,
      assetId,
      message: `Post approved. Dispatch queued for asset ${assetId}.`,
    };
  } else {
    // ── REJECT ───────────────────────────────────────────────────────────────

    await supabase
      .from("approval_queue")
      .update({
        status: "rejected",
        reviewer_email: reviewerUserId,
        reviewed_at: new Date().toISOString(),
      })
      .eq("id", approvalId);

    await supabase
      .from("assets")
      .update({ approval_status: "rejected" })
      .eq("id", assetId);

    await supabase.from("agent_events").insert({
      agent_name: "manager",
      event_type: "post_rejected",
      payload: {
        approval_id: approvalId,
        asset_id: assetId,
        brief_id: briefId,
        reviewer: reviewerName,
      },
    });

    // Update Slack message
    await updateSlackMessage(slackTs, "rejected", reviewerName);

    // Optionally queue regeneration
    if (regenerateOnReject) {
      await queueRegeneration(briefId);
      console.log(`[Manager] Post rejected. Regeneration queued for brief ${briefId}`);
    }

    return {
      success: true,
      approvalId,
      action,
      assetId,
      message: `Post rejected. ${regenerateOnReject ? "Regeneration queued." : "No regeneration."}`,
    };
  }
}

// ─── Auto-approve after SLA window ───────────────────────────────────────────

export async function autoApproveExpired(slaHours = 24): Promise<number> {
  const cutoff = new Date(Date.now() - slaHours * 60 * 60 * 1000).toISOString();

  const { data: expired, error } = await supabase
    .from("approval_queue")
    .select("id, asset_id, brief_id, platform")
    .eq("status", "pending")
    .lt("created_at", cutoff);

  if (error || !expired?.length) return 0;

  console.log(`[Manager] Auto-approving ${expired.length} posts past ${slaHours}h SLA`);

  for (const entry of expired) {
    await supabase
      .from("approval_queue")
      .update({
        status: "auto_approved",
        reviewed_at: new Date().toISOString(),
      })
      .eq("id", entry.id);

    await supabase
      .from("assets")
      .update({ approval_status: "approved" })
      .eq("id", entry.asset_id);

    await queueDispatch(entry.asset_id, entry.platform);
  }

  return expired.length;
}
