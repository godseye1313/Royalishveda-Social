/**
 * /api/trigger-scheduler
 *
 * Fires the Scheduler Agent every 15 minutes via Vercel Cron.
 * The Scheduler Agent checks for due posts in `scheduled_posts` and publishes
 * them via Ayrshare. Running every 15 min keeps post timing accurate.
 *
 * Called by Vercel Cron (GET) or dashboard (POST).
 */

import { NextRequest, NextResponse } from "next/server";
import { dispatchToAgent } from "@/lib/qstash";
import { supabaseAdmin } from "@/lib/supabase";

export async function GET() {
  return handleTrigger("cron");
}

export async function POST(req: NextRequest) {
  const secret = req.headers.get("x-dashboard-secret");
  if (secret !== process.env.DASHBOARD_SECRET?.trim()) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return handleTrigger("manual");
}

async function handleTrigger(trigger: "cron" | "manual") {
  // Quick pre-check: any posts due in the next 20 minutes?
  const lookahead = new Date(Date.now() + 20 * 60 * 1000).toISOString();
  const { count } = await supabaseAdmin
    .from("scheduled_posts")
    .select("id", { count: "exact", head: true })
    .eq("status", "scheduled")
    .lte("scheduled_at", lookahead);

  if (count === 0) {
    // Nothing to do — skip dispatching to Cloud Run to save costs
    return NextResponse.json({ queued: false, reason: "no_pending_posts" });
  }

  const messageId = await dispatchToAgent(
    "/agents/scheduler",
    {
      trigger,
      lookaheadUntil: lookahead,
      timestamp: Date.now(),
    },
    { retries: 3 }
  );

  console.log(`[trigger-scheduler] ${count} post(s) due — dispatched messageId: ${messageId}`);

  return NextResponse.json({ queued: true, messageId, pendingCount: count });
}
