/**
 * RoyalishVeda v4.0 — Approval Queue API (Phase A3)
 *
 * GET  /api/approval?status=pending   → list items
 * PATCH /api/approval                 → approve or reject an item
 *
 * Access: owner, admin, approver roles only.
 * On approval: queues Dispatch via QStash to schedule the post.
 * On rejection: updates approval_queue + assets, does NOT queue dispatch.
 */

import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { createClient } from "@supabase/supabase-js";
import { Client as QStashClient } from "@upstash/qstash";

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

const ALLOWED_ROLES = ["owner", "admin", "approver"];

// ─────────────────────────────────────────────────────────────────────────────
// GET — fetch approval queue items
// ─────────────────────────────────────────────────────────────────────────────

export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const role = (session.user as { role?: string })?.role ?? "viewer";
  if (!ALLOWED_ROLES.includes(role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const status = searchParams.get("status") ?? "pending";

  let query = supabase
    .from("approval_queue")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(50);

  if (status !== "all") {
    query = query.eq("status", status);
  }

  const { data, error } = await query;

  if (error) {
    console.error("[approval/GET] Supabase error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ items: data ?? [] });
}

// ─────────────────────────────────────────────────────────────────────────────
// PATCH — approve or reject
// ─────────────────────────────────────────────────────────────────────────────

export async function PATCH(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const role = (session.user as { role?: string })?.role ?? "viewer";
  if (!ALLOWED_ROLES.includes(role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  let body: { id: string; action: "approve" | "reject"; rejection_reason?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const { id, action, rejection_reason } = body;
  if (!id || !["approve", "reject"].includes(action)) {
    return NextResponse.json({ error: "id and action (approve|reject) required" }, { status: 400 });
  }

  const reviewerEmail = session.user?.email ?? "unknown";
  const now = new Date().toISOString();

  // Fetch the queue item first (to get asset_id for cascading update)
  const { data: queueItem, error: fetchErr } = await supabase
    .from("approval_queue")
    .select("id, asset_id, platform, caption, media_url, scheduled_at, slack_message_ts")
    .eq("id", id)
    .single();

  if (fetchErr || !queueItem) {
    return NextResponse.json({ error: "Queue item not found" }, { status: 404 });
  }

  const newStatus = action === "approve" ? "approved" : "rejected";

  // Update approval_queue row
  const { error: updateErr } = await supabase
    .from("approval_queue")
    .update({
      status: newStatus,
      reviewer_email: reviewerEmail,
      reviewed_at: now,
      ...(action === "reject" && { rejection_reason: rejection_reason ?? "Rejected" }),
    })
    .eq("id", id);

  if (updateErr) {
    return NextResponse.json({ error: updateErr.message }, { status: 500 });
  }

  // Mirror approval_status on assets table
  await supabase
    .from("assets")
    .update({ approval_status: newStatus })
    .eq("id", queueItem.asset_id);

  // Write audit event
  await supabase.from("agent_events").insert({
    agent_name: "dispatch",
    event_type: "approval_received",
    payload: {
      approval_id: id,
      asset_id: queueItem.asset_id,
      action,
      reviewer: reviewerEmail,
      rejection_reason: rejection_reason ?? null,
    },
  });

  // If approved → queue Dispatch Agent via QStash
  if (action === "approve") {
    try {
      const qstash = new QStashClient({ token: process.env.QSTASH_TOKEN! });
      await qstash.publishJSON({
        url: `${process.env.CLOUD_RUN_URL}/agents/dispatch`,
        body: {
          approval_id: id,
          asset_id: queueItem.asset_id,
          platform: queueItem.platform,
          caption: queueItem.caption,
          media_url: queueItem.media_url,
          scheduled_at: queueItem.scheduled_at,
        },
        retries: 3,
      });
    } catch (qErr) {
      // Non-fatal — dispatch will be retried via Slack fallback or manual trigger
      console.error("[approval/PATCH] QStash dispatch failed:", qErr);
    }
  }

  return NextResponse.json({
    success: true,
    status: newStatus,
    approval_id: id,
    asset_id: queueItem.asset_id,
  });
}
