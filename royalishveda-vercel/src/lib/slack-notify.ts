/**
 * RoyalishVeda v4.0 — Slack Notification Helper (Phase A4)
 *
 * Sends a formatted approval card to Slack when Priya generates a new asset.
 * Called from the Cloud Run Creative Agent after asset generation completes.
 *
 * Requires env vars:
 *   SLACK_BOT_TOKEN       — xoxb-... (Slack App bot token)
 *   SLACK_APPROVAL_CHANNEL — channel ID where approval cards are posted (e.g. C0123ABCD)
 */

export type SlackApprovalCardInput = {
  approvalId: string;
  platform: "instagram" | "tiktok" | "pinterest";
  caption: string;
  mediaUrl: string;
  thumbnailUrl?: string;
  scheduledAt?: string;
  reflectionScores?: {
    hook_score: number;
    brand_voice_score: number;
    cta_clarity_score: number;
    uniqueness_score: number;
  };
};

const PLATFORM_EMOJI: Record<string, string> = {
  instagram: "📸",
  tiktok: "🎵",
  pinterest: "📌",
};

function scoreBar(score: number): string {
  const filled = Math.round(score / 2); // 1-10 → 1-5
  const empty = 5 - filled;
  const color = score >= 8 ? "🟢" : score >= 7 ? "🟡" : "🔴";
  return `${color} ${"█".repeat(filled)}${"░".repeat(empty)} ${score}/10`;
}

/**
 * Sends an approval card to Slack.
 * Returns the Slack message timestamp (ts) for later update-in-place.
 */
export async function sendSlackApprovalCard(
  input: SlackApprovalCardInput
): Promise<string | null> {
  const token = process.env.SLACK_BOT_TOKEN;
  // Use dedicated approval channel if set, otherwise fall back to the existing SLACK_CHANNEL_ID
  const channel = process.env.SLACK_APPROVAL_CHANNEL ?? process.env.SLACK_CHANNEL_ID;

  if (!token || !channel) {
    console.error("[slack-notify] SLACK_BOT_TOKEN or SLACK_APPROVAL_CHANNEL not set");
    return null;
  }

  const emoji = PLATFORM_EMOJI[input.platform] ?? "🌐";
  const platformLabel =
    input.platform.charAt(0).toUpperCase() + input.platform.slice(1);

  // Truncate caption for display
  const captionPreview =
    input.caption.length > 300
      ? input.caption.slice(0, 297) + "…"
      : input.caption;

  // Build score block if reflection scores are available
  const scoreText = input.reflectionScores
    ? [
        `*AI Quality Scores:*`,
        `Hook:        ${scoreBar(input.reflectionScores.hook_score)}`,
        `Brand Voice: ${scoreBar(input.reflectionScores.brand_voice_score)}`,
        `CTA Clarity: ${scoreBar(input.reflectionScores.cta_clarity_score)}`,
        `Uniqueness:  ${scoreBar(input.reflectionScores.uniqueness_score)}`,
      ].join("\n")
    : "";

  const scheduledText = input.scheduledAt
    ? `\n📅 Proposed: *${new Date(input.scheduledAt).toLocaleString("en-US", {
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
        timeZoneName: "short",
      })}*`
    : "";

  const blocks = [
    // Header
    {
      type: "header",
      text: {
        type: "plain_text",
        text: `${emoji} New ${platformLabel} Post — Approval Required`,
        emoji: true,
      },
    },
    // Caption
    {
      type: "section",
      text: {
        type: "mrkdwn",
        text: `*Caption:*\n${captionPreview}${scheduledText}`,
      },
      // Thumbnail if available
      ...(input.thumbnailUrl && {
        accessory: {
          type: "image",
          image_url: input.thumbnailUrl,
          alt_text: "Content preview",
        },
      }),
    },
    // Divider
    { type: "divider" },
    // Scores (if available)
    ...(scoreText
      ? [
          {
            type: "section",
            text: { type: "mrkdwn", text: scoreText },
          },
        ]
      : []),
    // Media link
    {
      type: "section",
      text: {
        type: "mrkdwn",
        text: `🎬 <${input.mediaUrl}|View full asset>`,
      },
    },
    // Action buttons
    {
      type: "actions",
      elements: [
        {
          type: "button",
          text: { type: "plain_text", text: "✅ Approve", emoji: true },
          style: "primary",
          action_id: "approve_queue_item",
          value: input.approvalId,
          confirm: {
            title: { type: "plain_text", text: "Approve this post?" },
            text: {
              type: "mrkdwn",
              text: `This will queue the ${platformLabel} post for scheduling.`,
            },
            confirm: { type: "plain_text", text: "Yes, approve" },
            deny: { type: "plain_text", text: "Cancel" },
          },
        },
        {
          type: "button",
          text: { type: "plain_text", text: "❌ Reject", emoji: true },
          style: "danger",
          action_id: "reject_queue_item",
          value: input.approvalId,
        },
      ],
    },
    // Footer
    {
      type: "context",
      elements: [
        {
          type: "mrkdwn",
          text: `Approval ID: \`${input.approvalId}\` • RoyalishVeda Godseye v4.0`,
        },
      ],
    },
  ];

  try {
    const res = await fetch("https://slack.com/api/chat.postMessage", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json; charset=utf-8",
      },
      body: JSON.stringify({
        channel,
        text: `${emoji} New ${platformLabel} post needs approval`,
        blocks,
        unfurl_links: false,
        unfurl_media: false,
      }),
    });

    const data = await res.json();
    if (!data.ok) {
      console.error("[slack-notify] chat.postMessage failed:", data.error);
      return null;
    }

    return data.ts as string; // message timestamp for update-in-place
  } catch (err) {
    console.error("[slack-notify] Fetch error:", err);
    return null;
  }
}

/**
 * Updates an existing Slack approval card after a decision is made.
 */
export async function updateSlackApprovalCard({
  channel,
  ts,
  approvalId,
  action,
  reviewerName,
}: {
  channel: string;
  ts: string;
  approvalId: string;
  action: "approved" | "rejected";
  reviewerName: string;
}) {
  const token = process.env.SLACK_BOT_TOKEN;
  if (!token) return;

  const icon = action === "approved" ? "✅" : "❌";
  const verb = action === "approved" ? "approved" : "rejected";

  await fetch("https://slack.com/api/chat.update", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json; charset=utf-8",
    },
    body: JSON.stringify({
      channel,
      ts,
      text: `${icon} Post ${verb} by ${reviewerName}`,
      blocks: [
        {
          type: "section",
          text: {
            type: "mrkdwn",
            text: `${icon} *Post ${verb}* by *${reviewerName}*`,
          },
        },
        {
          type: "context",
          elements: [
            {
              type: "mrkdwn",
              text: `Approval ID: \`${approvalId}\` • ${new Date().toLocaleString()}`,
            },
          ],
        },
      ],
    }),
  });
}

/**
 * Sends a research completion alert to Slack.
 * Called after Research Agent queues or completes a run.
 */
export async function sendSlackResearchAlert({
  title,
  summary,
  briefCount,
  dashboardUrl,
}: {
  title: string;
  summary: string;
  briefCount?: number;
  dashboardUrl?: string;
}): Promise<void> {
  const token = process.env.SLACK_BOT_TOKEN;
  const channel = process.env.SLACK_APPROVAL_CHANNEL ?? process.env.SLACK_CHANNEL_ID;
  if (!token || !channel) return;

  const blocks = [
    {
      type: "header",
      text: { type: "plain_text", text: "🔬 Research Agent Update", emoji: true },
    },
    {
      type: "section",
      text: { type: "mrkdwn", text: `*${title}*\n${summary}` },
    },
    ...(briefCount !== undefined ? [{
      type: "section",
      text: { type: "mrkdwn", text: `📋 *${briefCount}* content briefs queued for generation` },
    }] : []),
    ...(dashboardUrl ? [{
      type: "actions",
      elements: [{
        type: "button",
        text: { type: "plain_text", text: "View Intelligence Dashboard", emoji: true },
        url: dashboardUrl,
        action_id: "view_dashboard",
      }],
    }] : []),
    {
      type: "context",
      elements: [{ type: "mrkdwn", text: `RoyalishVeda Godseye v4.0 · ${new Date().toLocaleString()}` }],
    },
  ];

  try {
    await fetch("https://slack.com/api/chat.postMessage", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json; charset=utf-8",
      },
      body: JSON.stringify({
        channel,
        text: `🔬 ${title}`,
        blocks,
        unfurl_links: false,
      }),
    });
  } catch (err) {
    console.error("[slack-notify] sendSlackResearchAlert error:", err);
  }
}
