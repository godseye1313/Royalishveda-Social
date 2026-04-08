import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { Client } from "@upstash/qstash";

const qstash = new Client({ token: process.env.QSTASH_TOKEN! });

// Slack interactive component callback — approve/reject buttons
export async function POST(req: NextRequest) {
  try {
    const body = await req.text();
    const params   = new URLSearchParams(body);
    const payloadRaw = params.get("payload");
    if (!payloadRaw) return NextResponse.json({ error: "No payload" }, { status: 400 });

    const payload = JSON.parse(payloadRaw) as {
      actions: { action_id: string; value: string }[];
      user: { name: string };
    };

    const action = payload.actions?.[0];
    if (!action) return NextResponse.json({ error: "No action" }, { status: 400 });

    const approvalId = action.value;
    const isApprove  = action.action_id === "approve_post";
    const newStatus  = isApprove ? "approved" : "rejected";

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const supabase = await createClient() as any;

    const { data: queueItem, error } = await supabase
      .from("approval_queue")
      .update({ status: newStatus, reviewer_email: payload.user?.name ?? "slack_user", reviewed_at: new Date().toISOString() })
      .eq("id", approvalId)
      .select()
      .single();

    if (error) throw error;

    if (isApprove && queueItem) {
      await qstash.publishJSON({
        url:     `${process.env.CLOUD_RUN_URL}/agents/scheduler`,
        body:    { approvalId, assetId: queueItem.asset_id, platform: queueItem.platform },
        retries: 3,
      });
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[approve-webhook]", err);
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
