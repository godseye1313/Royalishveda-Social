/**
 * /api/webhooks/slack (v3.1)
 *
 * Handles Slack interactive component callbacks (button clicks from approval cards).
 * Supports both single-variant and A/B experiment flows.
 *
 * Setup in Slack App:
 *   Settings → Interactivity & Shortcuts → Request URL:
 *   https://royalishveda-vercel.vercel.app/api/webhooks/slack
 *
 * Supported actions:
 *   approve_post  — standard single-variant approval
 *   reject_post   — standard single-variant rejection
 *   pick_a        — NEW v3.1: approve A/B variant A, reject variant B
 *   pick_b        — NEW v3.1: approve A/B variant B, reject variant A
 *   reject_all    — NEW v3.1: reject both A/B variants
 *
 * Env vars required:
 *   SLACK_SIGNING_SECRET  — from Slack App → Basic Information → App Credentials
 *   SLACK_BOT_TOKEN       — xoxb-... for updating messages
 *   SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY — for DB updates
 *   QSTASH_TOKEN + CLOUD_RUN_URL — to trigger scheduler after approval
 */

import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { Client as QStashClient } from "@upstash/qstash";
import crypto from "crypto";

// ── Supabase ──────────────────────────────────────────────────────────────────

function getSupabase() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );
}

// ── QStash ────────────────────────────────────────────────────────────────────

function getQStash() {
  return new QStashClient({ token: process.env.QSTASH_TOKEN! });
}

// ── Slack signature verification ──────────────────────────────────────────────

async function verifySlackSignature(req: NextRequest, rawBody: string): Promise<boolean> {
  const signingSecret = process.env.SLACK_SIGNING_SECRET;
  if (!signingSecret) {
    console.error("[slack-webhook] SLACK_SIGNING_SECRET is not set");
    return false;
  }

  const timestamp = req.headers.get("x-slack-request-timestamp");
  const slackSig  = req.headers.get("x-slack-signature");

  if (!timestamp || !slackSig) return false;

  // Reject requests older than 5 minutes (replay attack protection)
  const now = Math.floor(Date.now() / 1000);
  if (Math.abs(now - parseInt(timestamp)) > 300) {
    console.warn("[slack-webhook] Request timestamp too old — possible replay attack");
    return false;
  }

  const baseString = `v0:${timestamp}:${rawBody}`;
  const hmac       = crypto.createHmac("sha256", signingSecret);
  hmac.update(baseString);
  const computed   = `v0=${hmac.digest("hex")}`;

  return crypto.timingSafeEqual(
    Buffer.from(computed, "utf8"),
    Buffer.from(slackSig, "utf8")
  );
}

// ── Slack API helpers ─────────────────────────────────────────────────────────

async function updateSlackMessage({
  channel,
  ts,
  text,
  blocks,
}: {
  channel: string;
  ts: string;
  text: string;
  blocks?: object[];
}) {
  const token = process.env.SLACK_BOT_TOKEN;
  if (!token) throw new Error("SLACK_BOT_TOKEN not set");

  const res = await fetch("https://slack.com/api/chat.update", {
    method:  "POST",
    headers: {
      Authorization:  `Bearer ${token}`,
      "Content-Type": "application/json; charset=utf-8",
    },
    body: JSON.stringify({ channel, ts, text, blocks }),
  });

  const data = await res.json();
  if (!data.ok) throw new Error(`Slack chat.update failed: ${data.error}`);
  return data;
}

async function triggerScheduler(postId?: string) {
  try {
    const qstash = getQStash();
    await qstash.publishJSON({
      url:  `${process.env.CLOUD_RUN_URL}/agents/scheduler`,
      body: { trigger: "approval", postId },
    });
  } catch (qErr) {
    console.error("[slack-webhook] QStash trigger failed:", qErr);
    // Not fatal — scheduler cron will catch it in 15 min
  }
}

// ── Platform emoji ────────────────────────────────────────────────────────────

const PLATFORM_EMOJI: Record<string, string> = {
  instagram: "📸",
  facebook:  "📘",
  tiktok:    "🎵",
  pinterest: "📌",
};

// ── Main handler ──────────────────────────────────────────────────────────────

export async function POST(req: NextRequest) {
  const rawBody = await req.text();

  // Verify the request is genuinely from Slack
  const isValid = await verifySlackSignature(req, rawBody);
  if (!isValid) {
    console.error("[slack-webhook] Signature verification failed");
    return new NextResponse("Unauthorized", { status: 401 });
  }

  // Slack sends payload as URL-encoded form data
  const params  = new URLSearchParams(rawBody);
  const payload = JSON.parse(params.get("payload") ?? "{}");

  const action  = payload.actions?.[0];
  const user    = payload.user?.name ?? payload.user?.username ?? "unknown";
  const userId  = payload.user?.id ?? "";

  if (!action) {
    return NextResponse.json({ ok: true }); // Ack with no-op
  }

  const actionId  = action.action_id as string;
  const rawValue  = action.value as string;

  console.log(`[slack-webhook] Action: ${actionId} by ${user}`);

  const supabase = getSupabase();

  // ── STANDARD SINGLE-VARIANT ACTIONS ────────────────────────────────────────

  if (actionId === "approve_post" || actionId === "reject_post") {
    const scheduledPostId = rawValue; // value is just the post ID for standard cards

    // Fetch the scheduled_post
    const { data: post, error: fetchErr } = await supabase
      .from("scheduled_posts")
      .select("id, platform, scheduled_at, slack_message_ts, slack_channel_id, approval_status")
      .eq("id", scheduledPostId)
      .single();

    if (fetchErr || !post) {
      console.error(`[slack-webhook] Post ${scheduledPostId} not found`);
      return NextResponse.json({ ok: true });
    }

    // Prevent double-processing
    if (post.approval_status !== "pending_review") {
      console.warn(`[slack-webhook] Post ${scheduledPostId} already processed (${post.approval_status})`);
      return NextResponse.json({ ok: true });
    }

    const emoji = PLATFORM_EMOJI[post.platform] ?? "🌐";
    const platformLabel = post.platform.charAt(0).toUpperCase() + post.platform.slice(1);

    if (actionId === "approve_post") {
      await supabase.from("scheduled_posts").update({
        status:          "scheduled",
        approval_status: "approved",
        approved_by:     userId,
        reviewed_at:     new Date().toISOString(),
      }).eq("id", scheduledPostId);

      console.log(`[slack-webhook] ✅ Post ${scheduledPostId} approved by ${user}`);
      await triggerScheduler(scheduledPostId);

      if (post.slack_message_ts && post.slack_channel_id) {
        const scheduledAt = new Date(post.scheduled_at).toLocaleString("en-IN", {
          timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short",
        });
        await updateSlackMessage({
          channel: post.slack_channel_id,
          ts:      post.slack_message_ts,
          text:    `✅ ${emoji} ${platformLabel} post approved by ${user}`,
          blocks: [{
            type: "section",
            text: { type: "mrkdwn", text: `✅ *${emoji} ${platformLabel} post approved* by <@${userId}>\n📅 Scheduled for *${scheduledAt} IST*` },
          }, {
            type: "context",
            elements: [{ type: "mrkdwn", text: `Post ID: \`${scheduledPostId}\`` }],
          }],
        });
      }

    } else {
      await supabase.from("scheduled_posts").update({
        status:          "rejected",
        approval_status: "rejected",
        reviewed_at:     new Date().toISOString(),
      }).eq("id", scheduledPostId);

      console.log(`[slack-webhook] ❌ Post ${scheduledPostId} rejected by ${user}`);

      if (post.slack_message_ts && post.slack_channel_id) {
        await updateSlackMessage({
          channel: post.slack_channel_id,
          ts:      post.slack_message_ts,
          text:    `❌ ${emoji} ${platformLabel} post rejected by ${user}`,
          blocks: [{
            type: "section",
            text: { type: "mrkdwn", text: `❌ *${emoji} ${platformLabel} post rejected* by <@${userId}>\n_This content will not be published._` },
          }, {
            type: "context",
            elements: [{ type: "mrkdwn", text: `Post ID: \`${scheduledPostId}\`` }],
          }],
        });
      }
    }

    return NextResponse.json({ ok: true });
  }

  // ── A/B EXPERIMENT ACTIONS ──────────────────────────────────────────────────

  if (actionId === "pick_a" || actionId === "pick_b" || actionId === "reject_all") {
    let parsedValue: { experimentGroupId: string; postIdA: string; postIdB: string };

    try {
      parsedValue = JSON.parse(rawValue);
    } catch {
      console.error("[slack-webhook] Failed to parse A/B action value:", rawValue);
      return NextResponse.json({ ok: true });
    }

    const { experimentGroupId, postIdA, postIdB } = parsedValue;

    // Fetch both posts
    const { data: posts } = await supabase
      .from("scheduled_posts")
      .select("id, platform, scheduled_at, slack_message_ts, slack_channel_id, approval_status")
      .in("id", [postIdA, postIdB].filter(Boolean));

    const postA = posts?.find((p) => p.id === postIdA);
    const postB = posts?.find((p) => p.id === postIdB);

    // Prevent double-processing
    const alreadyProcessed = posts?.some((p) => p.approval_status !== "pending_review");
    if (alreadyProcessed) {
      console.warn(`[slack-webhook] A/B experiment ${experimentGroupId} already processed`);
      return NextResponse.json({ ok: true });
    }

    const platform      = postA?.platform ?? postB?.platform ?? "instagram";
    const emoji         = PLATFORM_EMOJI[platform] ?? "🌐";
    const platformLabel = platform.charAt(0).toUpperCase() + platform.slice(1);

    let winnerPostId: string | undefined;
    let loserPostId:  string | undefined;
    let winnerLabel   = "";
    let statusText    = "";

    if (actionId === "pick_a") {
      winnerPostId = postIdA;
      loserPostId  = postIdB;
      winnerLabel  = "Variant A";
      statusText   = `🏆 ${emoji} ${platformLabel} — *Variant A wins!* Picked by <@${userId}>`;
    } else if (actionId === "pick_b") {
      winnerPostId = postIdB;
      loserPostId  = postIdA;
      winnerLabel  = "Variant B";
      statusText   = `🏆 ${emoji} ${platformLabel} — *Variant B wins!* Picked by <@${userId}>`;
    } else {
      // reject_all
      statusText = `❌ ${emoji} ${platformLabel} — *Both variants rejected* by <@${userId}>`;
    }

    const now = new Date().toISOString();

    if (actionId === "reject_all") {
      // Reject both
      await supabase.from("scheduled_posts").update({
        status:          "rejected",
        approval_status: "rejected",
        reviewed_at:     now,
      }).in("id", [postIdA, postIdB].filter(Boolean));

      // Update experiment record
      if (experimentGroupId) {
        await supabase.from("experiments")
          .update({ winner: null, winner_reason: "rejected", decided_by: userId, decided_at: now })
          .eq("experiment_group_id", experimentGroupId);
      }

    } else {
      // Schedule winner
      if (winnerPostId) {
        await supabase.from("scheduled_posts").update({
          status:          "scheduled",
          approval_status: "approved",
          approved_by:     userId,
          reviewed_at:     now,
        }).eq("id", winnerPostId);
        await triggerScheduler(winnerPostId);
      }

      // Reject loser
      if (loserPostId) {
        await supabase.from("scheduled_posts").update({
          status:          "rejected",
          approval_status: "rejected",
          reviewed_at:     now,
        }).eq("id", loserPostId);
      }

      // Update experiment record
      if (experimentGroupId) {
        await supabase.from("experiments")
          .update({
            winner:        actionId === "pick_a" ? "a" : "b",
            winner_reason: "human_pick",
            decided_by:    userId,
            decided_at:    now,
          })
          .eq("experiment_group_id", experimentGroupId);
      }
    }

    console.log(`[slack-webhook] A/B action '${actionId}' — experiment ${experimentGroupId} by ${user}`);

    // Update the Slack message to show the result
    const slackTs  = postA?.slack_message_ts ?? postB?.slack_message_ts;
    const slackCh  = postA?.slack_channel_id ?? postB?.slack_channel_id;

    if (slackTs && slackCh) {
      await updateSlackMessage({
        channel: slackCh,
        ts:      slackTs,
        text:    statusText.replace(/\*/g, ""),
        blocks: [{
          type: "section",
          text: { type: "mrkdwn", text: statusText },
        }, {
          type: "context",
          elements: [{ type: "mrkdwn", text: `Experiment: \`${experimentGroupId}\`` }],
        }],
      });
    }

    return NextResponse.json({ ok: true });
  }

  // Unknown action — ack anyway
  console.warn(`[slack-webhook] Unknown action_id: ${actionId}`);
  return NextResponse.json({ ok: true });
}
