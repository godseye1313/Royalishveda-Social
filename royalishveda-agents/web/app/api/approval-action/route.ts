/**
 * Dashboard Approval Action
 * Approve or reject a post directly from the dashboard (same effect as Slack buttons).
 * Relays to Cloud Run via QStash — same path as Slack webhook.
 */
import { NextRequest, NextResponse } from "next/server";
import { Client as QStashClient } from "@upstash/qstash";

const qstash = new QStashClient({ token: process.env.QSTASH_TOKEN! });

export async function POST(req: NextRequest) {
  const { approvalId, action } = await req.json();

  if (!approvalId || !["approve", "reject"].includes(action)) {
    return NextResponse.json({ error: "approvalId and action (approve|reject) required" }, { status: 400 });
  }

  const cloudRunUrl = process.env.CLOUD_RUN_URL;
  if (!cloudRunUrl) {
    return NextResponse.json({ error: "CLOUD_RUN_URL not configured" }, { status: 500 });
  }

  try {
    // Mirror the same payload the Slack webhook sends
    const result = await qstash.publishJSON({
      url: `${cloudRunUrl}/webhooks/slack-approval`,
      body: {
        approvalId,
        action,
        reviewer: "dashboard",
        reviewedAt: new Date().toISOString(),
        source: "dashboard",
      },
      retries: 3,
    });

    return NextResponse.json({ success: true, messageId: result.messageId });
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
