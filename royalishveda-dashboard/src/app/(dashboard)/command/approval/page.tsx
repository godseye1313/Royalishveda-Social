import { createClient } from "@/lib/supabase/server";
import Header from "@/components/layout/header";
import ApprovalQueue from "@/components/dashboard/approval-queue";
import type { Database } from "@/types/database";

type QueueItem = Database["public"]["Tables"]["approval_queue"]["Row"];

export const dynamic = "force-dynamic";

export default async function ApprovalPage() {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const supabase = await createClient() as any;

  const { data } = await supabase
    .from("approval_queue")
    .select("*")
    .in("status", ["pending", "approved", "rejected"])
    .order("created_at", { ascending: false })
    .limit(50);

  const items    = (data ?? []) as QueueItem[];
  const pending  = items.filter((i) => i.status === "pending");
  const reviewed = items.filter((i) => i.status !== "pending");

  return (
    <div className="flex flex-col flex-1 overflow-hidden">
      <Header
        title="Approval Queue"
        subtitle={`${pending.length} pending review · HITL gate · Realtime`}
      />
      <ApprovalQueue initialPending={pending} initialReviewed={reviewed} />
    </div>
  );
}
