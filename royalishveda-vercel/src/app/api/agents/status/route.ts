/**
 * /api/agents/status
 *
 * Returns a real-time snapshot of the system for the dashboard.
 * Reads from Supabase — no Cloud Run calls needed here.
 */

import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";

export async function GET(req: NextRequest) {
  const secret = req.headers.get("x-dashboard-secret");
  if (secret !== process.env.DASHBOARD_SECRET) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const now        = new Date();
  const todayStart = new Date(now);
  todayStart.setHours(0, 0, 0, 0);
  const last24h = new Date(now.getTime() - 24 * 60 * 60 * 1000);

  const [
    briefCounts,
    assetTotal,
    assetsLast24h,
    pendingApprovalCount,
    scheduledCount,
    postedToday,
    failedPosts,
    recentBriefs,
    upcomingPosts,
    pendingApprovalPosts,
    // Agent activity signals
    lastBrief,
    lastAsset,
    lastPosted,
    lastAnalyticsInsight,
    lastPendingApproval,
    failedJobsCount,
  ] = await Promise.all([
    // Brief status counts
    supabaseAdmin
      .from("content_briefs")
      .select("status", { count: "exact" }),

    // Total assets
    supabaseAdmin
      .from("assets")
      .select("id", { count: "exact", head: true }),

    // Assets generated in last 24h
    supabaseAdmin
      .from("assets")
      .select("id", { count: "exact", head: true })
      .gte("created_at", last24h.toISOString()),

    // Posts pending Manager approval
    supabaseAdmin
      .from("scheduled_posts")
      .select("id", { count: "exact", head: true })
      .eq("status", "pending_approval"),

    // Approved + scheduled posts
    supabaseAdmin
      .from("scheduled_posts")
      .select("id", { count: "exact", head: true })
      .eq("status", "scheduled"),

    // Posted today
    supabaseAdmin
      .from("scheduled_posts")
      .select("id", { count: "exact", head: true })
      .eq("status", "posted")
      .gte("scheduled_at", todayStart.toISOString()),

    // Failed posts
    supabaseAdmin
      .from("scheduled_posts")
      .select("id", { count: "exact", head: true })
      .eq("status", "failed"),

    // Recent briefs (last 10)
    supabaseAdmin
      .from("content_briefs")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(10),

    // Next 5 upcoming approved posts
    supabaseAdmin
      .from("scheduled_posts")
      .select("*")
      .eq("status", "scheduled")
      .gte("scheduled_at", now.toISOString())
      .order("scheduled_at", { ascending: true })
      .limit(5),

    // Posts pending Slack approval (for the approval queue section)
    supabaseAdmin
      .from("scheduled_posts")
      .select("id, platform, scheduled_at, caption, status, approval_status")
      .eq("status", "pending_approval")
      .order("created_at", { ascending: false })
      .limit(10),

    // ── Agent activity signals ───────────────────────────────────────────

    // Research Agent: last content brief created
    supabaseAdmin
      .from("content_briefs")
      .select("created_at")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),

    // Creative Agent: last asset created
    supabaseAdmin
      .from("assets")
      .select("created_at")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),

    // Scheduler Agent: last post published
    supabaseAdmin
      .from("scheduled_posts")
      .select("created_at")
      .eq("status", "posted")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),

    // Analytics Agent: last insight generated
    supabaseAdmin
      .from("analytics_insights")
      .select("created_at")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),

    // Manager Agent: last scheduled_post created (Slack card sent)
    supabaseAdmin
      .from("scheduled_posts")
      .select("created_at")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),

    // Failed jobs dead-letter count
    supabaseAdmin
      .from("failed_jobs")
      .select("id", { count: "exact", head: true }),
  ]);

  // Tally brief statuses
  const statusTally = { pending: 0, generating: 0, done: 0, failed: 0 };
  for (const row of briefCounts.data ?? []) {
    const s = row.status as keyof typeof statusTally;
    if (s in statusTally) statusTally[s]++;
  }

  // Build agent workforce status
  const agents = [
    {
      name:     "Research Agent",
      endpoint: "/agents/research",
      schedule: "Daily cron",
      icon:     "🔍",
      lastRun:  lastBrief.data?.created_at ?? null,
    },
    {
      name:     "Creative Agent",
      endpoint: "/agents/creative",
      schedule: "Chained from Research",
      icon:     "🎨",
      lastRun:  lastAsset.data?.created_at ?? null,
    },
    {
      name:     "Manager Agent",
      endpoint: "/agents/manager",
      schedule: "After Fal.ai webhook",
      icon:     "📋",
      lastRun:  lastPendingApproval.data?.created_at ?? null,
    },
    {
      name:     "Scheduler Agent",
      endpoint: "/agents/scheduler",
      schedule: "Every 15 min",
      icon:     "📅",
      lastRun:  lastPosted.data?.created_at ?? null,
    },
    {
      name:     "Analytics Agent",
      endpoint: "/agents/analytics",
      schedule: "Every 6 hours",
      icon:     "📊",
      lastRun:  lastAnalyticsInsight.data?.created_at ?? null,
    },
  ];

  return NextResponse.json({
    briefs: statusTally,
    assets: {
      total:   assetTotal.count ?? 0,
      last24h: assetsLast24h.count ?? 0,
    },
    posts: {
      pending_approval: pendingApprovalCount.count ?? 0,
      scheduled:        scheduledCount.count ?? 0,
      posted_today:     postedToday.count ?? 0,
      failed:           failedPosts.count ?? 0,
    },
    recentBriefs:    recentBriefs.data ?? [],
    upcomingPosts:   upcomingPosts.data ?? [],
    pendingApproval: pendingApprovalPosts.data ?? [],
    agents,
    failedJobs:      failedJobsCount.count ?? 0,
    fetchedAt:       now.toISOString(),
  });
}
