/**
 * /api/cron/auto-escalate (NEW v3.1)
 *
 * Vercel Cron: every hour (0 * * * *)
 * Checks for pending_approval posts older than 4 hours.
 * Auto-approves them and updates the Slack card.
 *
 * This prevents content from getting stuck forever if the approver is busy.
 * The 4-hour window is set when the post is created (approval_escalate_at).
 *
 * Env vars required:
 *   SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY
 *   SLACK_BOT_TOKEN + SLACK_CHANNEL_ID
 *   QSTASH_TOKEN + CLOUD_RUN_URL
 */

import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { dispatchToAgent } from "@/lib/qstash";

export const runtime = "nodejs";

export async function GET() {
  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );

  const staleThreshold = new Date(Date.now() - 4 * 60 * 60 * 1000).toISOString();

  // Find all posts that have been pending_approval for more than 4 hours
  const { data: stalePosts, error } = await supabase
    .from("scheduled_posts")
    .select("id, platform, slack_message_ts, slack_channel_id")
    .eq("status", "pending_approval")
    .eq("approval_status", "pending_review")
    .lt("created_at", staleThreshold);

  if (error) {
    console.error("[cron/auto-escalate] DB error:", error.message);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  if (!stalePosts?.length) {
    return NextResponse.json({ escalated: 0, message: "No stale posts" });
  }

  console.log(`[cron/auto-escalate] Found ${stalePosts.length} stale posts — auto-approving`);

  const now     = new Date().toISOString();
  let escalated = 0;

  for (const post of stalePosts) {
    try {
      // Auto-approve the post
      await supabase.from("scheduled_posts").update({
        status:          "scheduled",
        approval_status: "approved",
        approved_by:     "auto-escalation",
        reviewed_at:     now,
        approval_window: "auto",
      }).eq("id", post.id);

      // Trigger Scheduler to pick it up
      await dispatchToAgent(
        "/agents/scheduler",
        { trigger: "auto-escalation", postId: post.id },
        { retries: 2 }
      );

      // Update the Slack card to show auto-approval
      if (post.slack_message_ts && post.slack_channel_id) {
        await fetch("https://slack.com/api/chat.update", {
          method:  "POST",
          headers: {
            "Content-Type":  "application/json; charset=utf-8",
            "Authorization": `Bearer ${process.env.SLACK_BOT_TOKEN}`,
          },
          body: JSON.stringify({
            channel: post.slack_channel_id,
            ts:      post.slack_message_ts,
            text:    "⏰ Auto-approved after 4hr timeout",
            blocks: [{
              type: "section",
              text: {
                type: "mrkdwn",
                text: `⏰ *Auto-approved* after 4hr timeout\n_Content was approved automatically and scheduled for publishing._`,
              },
            }, {
              type: "context",
              elements: [{ type: "mrkdwn", text: `Post ID: \`${post.id}\` | Auto-escalated at ${now}` }],
            }],
          }),
        });
      }

      escalated++;
      console.log(`[cron/auto-escalate] ✓ Auto-approved post ${post.id}`);

    } catch (postErr) {
      console.error(`[cron/auto-escalate] Failed for post ${post.id}:`, postErr);
    }
  }

  return NextResponse.json({ escalated, total: stalePosts.length });
}
