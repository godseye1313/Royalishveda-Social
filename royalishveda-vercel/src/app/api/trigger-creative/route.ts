/**
 * /api/trigger-creative
 *
 * Manually triggers the Creative Agent for a specific content brief.
 * Used by the dashboard to re-run generation or force a specific brief.
 *
 * POST body:
 *   { briefId: string, platform?: string, priority?: "normal" | "high" }
 */

import { NextRequest, NextResponse } from "next/server";
import { dispatchToAgent } from "@/lib/qstash";
import { supabaseAdmin } from "@/lib/supabase";

export async function POST(req: NextRequest) {
  // Auth check
  const secret = req.headers.get("x-dashboard-secret");
  if (secret !== process.env.DASHBOARD_SECRET?.trim()) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: { briefId?: string; platform?: string; priority?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const { briefId, platform, priority = "normal" } = body;

  if (!briefId) {
    return NextResponse.json({ error: "briefId is required" }, { status: 400 });
  }

  // Verify brief exists in Supabase
  const { data: brief, error } = await supabaseAdmin
    .from("content_briefs")
    .select("id, status, platform")
    .eq("id", briefId)
    .single();

  if (error || !brief) {
    return NextResponse.json({ error: "Brief not found" }, { status: 404 });
  }

  if (brief.status === "generating") {
    return NextResponse.json(
      { error: "Brief is already being processed" },
      { status: 409 }
    );
  }

  // Mark as pending so Creative Agent picks it up
  await supabaseAdmin
    .from("content_briefs")
    .update({ status: "pending" })
    .eq("id", briefId);

  // Dispatch to Cloud Run
  const messageId = await dispatchToAgent(
    "/agents/creative",
    {
      briefId,
      platform: platform ?? brief.platform,
      priority,
      trigger: "manual",
    },
    { retries: 2 }
  );

  console.log(`[trigger-creative] Dispatched briefId=${briefId} — messageId: ${messageId}`);

  return NextResponse.json({
    queued: true,
    messageId,
    briefId,
    platform: platform ?? brief.platform,
  });
}
