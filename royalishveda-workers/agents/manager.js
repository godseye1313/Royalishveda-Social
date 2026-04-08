/**
 * RoyalishVeda — Manager Agent (v4.0)
 *
 * Upgraded for v4.0: uses approval_queue table (HITL gate) instead of
 * writing directly to scheduled_posts. This connects the Slack approval
 * buttons to the correct /api/webhooks/approve handler on Vercel.
 *
 * Flow:
 *   1. Fal.ai webhook → asset is 'ready'
 *   2. Manager creates approval_queue row (status: pending)
 *   3. Manager sends Slack Block Kit card with approvalQueue.id as button value
 *   4. User clicks Approve/Reject → Vercel /api/webhooks/approve
 *   5. If Approved → approval_queue.status = 'approved'
 *                  → QStash → Cloud Run /agents/scheduler
 *   6. If Rejected → approval_queue.status = 'rejected' (no post)
 *
 * A/B variant flow: same as v3.1 but approval IDs are now approval_queue.id
 */

import { supabase } from "../lib/supabase.js";
import axios from "axios";

// ── Platform config ───────────────────────────────────────────────────────────

const PLATFORM_EMOJI = {
  instagram: "📸",
  tiktok:    "🎵",
  pinterest: "📌",
};

const BEST_HOURS_UTC = {
  instagram: [12, 17, 20],
  tiktok:    [13, 18, 21],
  pinterest: [14, 20],
};

// ── Scheduling Helper ─────────────────────────────────────────────────────────

function calcNextSlot(platform) {
  const bestHours = BEST_HOURS_UTC[platform] ?? [14];
  const now       = new Date();
  const candidate = new Date(now);
  candidate.setMinutes(0, 0, 0);

  for (let day = 0; day <= 1; day++) {
    for (const hour of bestHours) {
      const slot = new Date(candidate);
      slot.setDate(slot.getDate() + day);
      slot.setHours(hour);
      if (slot > now) return slot;
    }
  }
  return new Date(Date.now() + 60 * 60 * 1000);
}

// ── Slack helpers ─────────────────────────────────────────────────────────────

const SLACK_API = "https://slack.com/api";

function slackHeaders() {
  if (!process.env.SLACK_BOT_TOKEN) throw new Error("SLACK_BOT_TOKEN is not set");
  return {
    Authorization:  `Bearer ${process.env.SLACK_BOT_TOKEN}`,
    "Content-Type": "application/json; charset=utf-8",
  };
}

// ── Approval Queue helper ─────────────────────────────────────────────────────

/**
 * Create an approval_queue row and update assets.approval_status.
 * Returns the created approval_queue row.
 */
async function createApprovalQueueEntry(asset, brief) {
  const scheduledAt = calcNextSlot(asset.platform);

  // Mirror approval_status on assets table
  await supabase
    .from("assets")
    .update({ approval_status: "pending" })
    .eq("id", asset.id);

  const { data: queueItem, error } = await supabase
    .from("approval_queue")
    .insert({
      asset_id:          asset.id,
      brief_id:          asset.brief_id ?? null,
      platform:          asset.platform,
      caption:           asset.caption ?? "",
      media_url:         asset.storage_url ?? "",
      thumbnail_url:     asset.storage_url ?? null,
      reflection_scores: asset.reflection_scores ?? null,
      scheduled_at:      scheduledAt.toISOString(),
      status:            "pending",
    })
    .select()
    .single();

  if (error || !queueItem) {
    throw new Error(`Failed to create approval_queue entry: ${error?.message}`);
  }

  // Write audit event
  await supabase.from("agent_events").insert({
    agent_name: "priya",
    event_type: "approval_requested",
    payload: {
      approval_id: queueItem.id,
      asset_id:    asset.id,
      platform:    asset.platform,
    },
  }).catch(() => {}); // non-fatal

  return queueItem;
}

// ── Standard Slack Card ───────────────────────────────────────────────────────

/**
 * Post a single-variant approval card.
 * Button value = approval_queue.id (picked up by /api/webhooks/approve).
 */
async function postStandardSlackCard({ asset, brief, queueItem }) {
  const platform    = asset.platform;
  const emoji       = PLATFORM_EMOJI[platform] ?? "🌐";
  const caption     = asset.caption ?? "(no caption)";
  const mediaUrl    = asset.storage_url ?? null;
  const scheduledAt = new Date(queueItem.scheduled_at).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short",
  });

  const keyword  = (brief?.keywords ?? []).slice(0, 3).join(", ");
  const preview  = caption.length > 200 ? caption.slice(0, 197) + "…" : caption;
  const mediaNote = mediaUrl ? `<${mediaUrl}|📎 View media>` : "_Media processing…_";

  // Show reflection scores if available
  let reflectionNote = "";
  if (queueItem.reflection_scores) {
    const s = queueItem.reflection_scores;
    reflectionNote = `\n*Scores:* Hook ${s.hook_score}/10 · Brand ${s.brand_voice_score}/10 · CTA ${s.cta_clarity_score}/10 · Unique ${s.uniqueness_score}/10`;
  }

  const vercelUrl = process.env.VERCEL_URL ?? "https://royalishveda-dashboard.vercel.app";

  const blocks = [
    {
      type: "header",
      text: { type: "plain_text", text: `${emoji} New Content Ready — Approval Required`, emoji: true },
    },
    {
      type: "section",
      fields: [
        { type: "mrkdwn", text: `*Platform*\n${emoji} ${platform.charAt(0).toUpperCase() + platform.slice(1)}` },
        { type: "mrkdwn", text: `*Scheduled For*\n${scheduledAt} IST` },
        { type: "mrkdwn", text: `*Type*\n${asset.asset_type ?? "image"}` },
        { type: "mrkdwn", text: `*Keywords*\n${keyword || "_none_"}` },
      ],
    },
    { type: "divider" },
    {
      type: "section",
      text: { type: "mrkdwn", text: `*Caption Preview*\n\`\`\`${preview}\`\`\`${reflectionNote}` },
    },
    {
      type: "section",
      text: { type: "mrkdwn", text: `${mediaNote}\n<${vercelUrl}/command/approval|📋 Open War Room Approval Queue>` },
    },
    { type: "divider" },
    {
      type: "actions",
      block_id: `v4_approval_${queueItem.id}`,
      elements: [
        {
          type: "button",
          text: { type: "plain_text", text: "✅  Approve & Schedule", emoji: true },
          style: "primary",
          action_id: "approve_post",
          value: queueItem.id,  // ← approval_queue.id (v4.0 key change)
          confirm: {
            title:   { type: "plain_text", text: "Confirm Approval" },
            text:    { type: "mrkdwn",     text: `Post to *${platform}* at *${scheduledAt} IST*?` },
            confirm: { type: "plain_text", text: "Yes, Schedule It" },
            deny:    { type: "plain_text", text: "Not Yet" },
          },
        },
        {
          type:      "button",
          text:      { type: "plain_text", text: "❌  Reject", emoji: true },
          style:     "danger",
          action_id: "reject_post",
          value:     queueItem.id,  // ← approval_queue.id
        },
      ],
    },
    {
      type: "context",
      elements: [
        { type: "mrkdwn", text: `Approval ID: \`${queueItem.id.slice(0, 8)}…\` · Asset: \`${asset.id.slice(0, 8)}…\`` },
      ],
    },
  ];

  const response = await axios.post(
    `${SLACK_API}/chat.postMessage`,
    {
      channel: process.env.SLACK_CHANNEL_ID,
      text:    `${emoji} New ${platform} content needs your approval`,
      blocks,
    },
    { headers: slackHeaders() }
  );

  if (!response.data.ok) throw new Error(`Slack API error: ${response.data.error}`);
  return { ts: response.data.ts, channel: response.data.channel };
}

// ── A/B Slack Card ────────────────────────────────────────────────────────────

async function postABSlackCard({
  queueIdA, queueIdB,
  captionA, captionB,
  mediaUrlA, mediaUrlB,
  platform,
}) {
  const emoji   = PLATFORM_EMOJI[platform] ?? "🌐";
  const previewA = (captionA ?? "").slice(0, 200);
  const previewB = (captionB ?? "").slice(0, 200);
  const linkA    = mediaUrlA ? `<${mediaUrlA}|📎 View A>` : "_Media A processing_";
  const linkB    = mediaUrlB ? `<${mediaUrlB}|📎 View B>` : "_Media B processing_";
  const value    = JSON.stringify({ queueIdA, queueIdB });

  const blocks = [
    {
      type: "header",
      text: { type: "plain_text", text: "🆎 A/B Test: Pick Your Winner", emoji: true },
    },
    {
      type: "section",
      fields: [
        { type: "mrkdwn", text: `*Platform*\n${emoji} ${platform}` },
        { type: "mrkdwn", text: `*Variants*\nA (Educational) vs B (Emotional)` },
      ],
    },
    { type: "divider" },
    { type: "section", text: { type: "mrkdwn", text: `*VARIANT A:*\n\`\`\`${previewA}\`\`\`\n${linkA}` } },
    { type: "divider" },
    { type: "section", text: { type: "mrkdwn", text: `*VARIANT B:*\n\`\`\`${previewB}\`\`\`\n${linkB}` } },
    { type: "divider" },
    {
      type: "actions",
      block_id: `ab_approval_${queueIdA}`,
      elements: [
        { type: "button", text: { type: "plain_text", text: "✅ Pick A", emoji: true }, style: "primary", action_id: "approve_post", value: queueIdA },
        { type: "button", text: { type: "plain_text", text: "✅ Pick B", emoji: true }, style: "primary", action_id: "approve_post_b", value: queueIdB },
        { type: "button", text: { type: "plain_text", text: "❌ Reject Both", emoji: true }, style: "danger", action_id: "reject_post", value: value },
      ],
    },
  ];

  const response = await axios.post(
    `${SLACK_API}/chat.postMessage`,
    { channel: process.env.SLACK_CHANNEL_ID, text: `🆎 A/B Test for ${platform} — pick the winner`, blocks },
    { headers: slackHeaders() }
  );

  if (!response.data.ok) throw new Error(`Slack A/B error: ${response.data.error}`);
  return { ts: response.data.ts, channel: response.data.channel };
}

// ── Main Entry Point ──────────────────────────────────────────────────────────

export async function runManagerAgent({ assetId }) {
  if (!assetId) throw new Error("Manager Agent requires assetId");
  console.log(`[manager] v4.0 processing asset ${assetId}`);

  // 1. Fetch asset + brief
  const { data: asset, error: assetErr } = await supabase
    .from("assets")
    .select("id, brief_id, asset_type, platform, caption, hashtags, fal_model, storage_url, experiment_group_id, reflection_scores")
    .eq("id", assetId)
    .single();

  if (assetErr || !asset) throw new Error(`Asset ${assetId} not found: ${assetErr?.message}`);

  const { data: brief } = await supabase
    .from("content_briefs")
    .select("trend_summary, keywords, platform")
    .eq("id", asset.brief_id)
    .single();

  // ── A/B EXPERIMENT FLOW ──────────────────────────────────────────────────

  if (asset.experiment_group_id) {
    console.log(`[manager] A/B experiment: ${asset.experiment_group_id}`);

    const { data: siblings } = await supabase
      .from("assets")
      .select("id, storage_url, caption")
      .eq("experiment_group_id", asset.experiment_group_id)
      .neq("id", assetId);

    const sibling = siblings?.[0];

    if (!sibling?.storage_url) {
      // Sibling not ready yet — create approval_queue entry and wait
      const queueItem = await createApprovalQueueEntry(asset, brief);
      console.log(`[manager] Sibling not ready — created approval queue ${queueItem.id}, waiting`);
      return { status: "waiting_for_sibling", approvalId: queueItem.id };
    }

    // Both ready — create approval_queue entries for both
    const queueA = await createApprovalQueueEntry(asset, brief);

    // Fetch sibling's existing approval_queue entry
    const { data: queueBRow } = await supabase
      .from("approval_queue")
      .select("id, caption, media_url")
      .eq("asset_id", sibling.id)
      .single();

    // Send A/B Slack card
    const { ts, channel } = await postABSlackCard({
      queueIdA:   queueA.id,
      queueIdB:   queueBRow?.id ?? sibling.id,
      captionA:   asset.caption,
      captionB:   sibling.caption ?? queueBRow?.caption,
      mediaUrlA:  asset.storage_url,
      mediaUrlB:  sibling.storage_url,
      platform:   asset.platform,
    });

    // Save Slack ts on both queue entries
    await supabase.from("approval_queue").update({ slack_message_ts: ts }).eq("id", queueA.id);
    if (queueBRow?.id) {
      await supabase.from("approval_queue").update({ slack_message_ts: ts }).eq("id", queueBRow.id);
    }

    console.log(`[manager] ✓ A/B Slack card sent (ts=${ts})`);
    return { status: "ab_card_sent", approvalIdA: queueA.id, approvalIdB: queueBRow?.id, slackTs: ts };
  }

  // ── STANDARD SINGLE-VARIANT FLOW ────────────────────────────────────────

  // Create approval_queue entry (v4.0 HITL gate)
  const queueItem = await createApprovalQueueEntry(asset, brief);
  console.log(`[manager] Created approval_queue entry ${queueItem.id}`);

  // Send Slack card with queueItem.id as button value
  const { ts, channel } = await postStandardSlackCard({ asset, brief, queueItem });

  // Save Slack ts for later update-in-place
  await supabase
    .from("approval_queue")
    .update({ slack_message_ts: ts })
    .eq("id", queueItem.id);

  console.log(`[manager] ✓ Slack approval card sent (ts=${ts}) for approval ${queueItem.id}`);

  return {
    approvalId:  queueItem.id,
    assetId:     asset.id,
    platform:    asset.platform,
    scheduledAt: queueItem.scheduled_at,
    slackTs:     ts,
  };
}
