export const dynamic = 'force-dynamic';
import { createServerClient } from '@/lib/supabase';
import CreativeApprovalPanel from '@/components/CreativeApprovalPanel';

export default async function ApprovalsPage() {
  const supabase = createServerClient();

  const { data: pending } = await supabase
    .from('approval_queue')
    .select('*')
    .eq('status', 'pending')
    .order('created_at', { ascending: false })
    .limit(50);

  const { data: reviewed } = await supabase
    .from('approval_queue')
    .select('*')
    .in('status', ['approved', 'rejected', 'auto_approved'])
    .order('reviewed_at', { ascending: false })
    .limit(20);

  return (
    <div className="p-6">
      <h1 className="text-2xl font-bold text-white mb-2">Creative Approvals</h1>
      <p className="text-gray-400 mb-6 text-sm">Review and approve Priya&apos;s generated content before it goes live</p>
      <CreativeApprovalPanel initialPending={pending ?? []} initialReviewed={reviewed ?? []} />
    </div>
  );
}
