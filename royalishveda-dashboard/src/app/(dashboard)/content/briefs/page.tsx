import { createClient } from "@/lib/supabase/server";
import Header from "@/components/layout/header";
import { FileText, Clock, CheckCircle2, AlertCircle, Circle } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import Link from "next/link";

export const revalidate = 30;

const STATUS_CONFIG: Record<string, { label: string; color: string; icon: React.ElementType }> = {
  pending:    { label: "Pending",    color: "text-status-warn  bg-status-warn/10  border-status-warn/20",  icon: Clock },
  approved:   { label: "Approved",  color: "text-status-ok    bg-status-ok/10    border-status-ok/20",    icon: CheckCircle2 },
  rejected:   { label: "Rejected",  color: "text-status-error bg-status-error/10 border-status-error/20", icon: AlertCircle },
  dispatched: { label: "Dispatched",color: "text-brand-gold   bg-brand-gold-muted border-brand-border-gold", icon: CheckCircle2 },
};

/* eslint-disable @typescript-eslint/no-explicit-any */
async function getBriefs() {
  const supabase = await createClient();
  const { data } = await (supabase as any)
    .from("content_briefs")
    .select("id, status, created_at, checkpoint_state")
    .order("created_at", { ascending: false })
    .limit(50);
  return (data ?? []) as any[];
}
/* eslint-enable @typescript-eslint/no-explicit-any */

export default async function BriefsPage() {
  const briefs = await getBriefs();

  const counts = briefs.reduce((acc: Record<string, number>, b) => {
    acc[b.status] = (acc[b.status] ?? 0) + 1;
    return acc;
  }, {});

  return (
    <div className="flex flex-col flex-1 overflow-hidden">
      <Header title="Brief Board" subtitle="All content briefs · Scout output" />
      <div className="flex-1 overflow-y-auto p-6 space-y-5">

        {/* Summary pills */}
        <div className="flex flex-wrap gap-2">
          {Object.entries(counts).map(([status, count]) => {
            const cfg = STATUS_CONFIG[status] ?? { label: status, color: "text-ink-muted bg-brand-surface2 border-brand-border", icon: Circle };
            const Icon = cfg.icon;
            return (
              <div key={status} className={`flex items-center gap-1.5 px-3 py-1 rounded-full border text-xs font-semibold ${cfg.color}`}>
                <Icon className="w-3 h-3" />
                {count} {cfg.label}
              </div>
            );
          })}
        </div>

        {briefs.length === 0 ? (
          <div className="card p-10 text-center">
            <FileText className="w-10 h-10 text-ink-muted mx-auto mb-3 opacity-40" />
            <p className="text-sm font-medium text-ink-secondary">No briefs yet</p>
            <p className="text-xs text-ink-muted mt-1">Scout will populate this when the next cron fires.</p>
          </div>
        ) : (
          <div className="space-y-2">
            {briefs.map((brief) => {
              const cfg = STATUS_CONFIG[brief.status] ?? { label: brief.status, color: "text-ink-muted bg-brand-surface2 border-brand-border", icon: Circle };
              const Icon = cfg.icon;
              const caption = brief.checkpoint_state?.caption?.caption;
              const hashtags = brief.checkpoint_state?.caption?.hashtags ?? [];
              return (
                <div key={brief.id} className="card p-4 hover:border-brand-border-gold transition-colors duration-150">
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-2">
                        <span className={`inline-flex items-center gap-1 text-2xs font-semibold px-2 py-0.5 rounded border ${cfg.color}`}>
                          <Icon className="w-2.5 h-2.5" />
                          {cfg.label}
                        </span>
                        <span className="text-2xs text-ink-muted">
                          {formatDistanceToNow(new Date(brief.created_at), { addSuffix: true })}
                        </span>
                      </div>
                      {caption ? (
                        <p className="text-xs text-ink-secondary line-clamp-2">{caption}</p>
                      ) : (
                        <p className="text-xs text-ink-muted italic">No caption generated yet</p>
                      )}
                      {hashtags.length > 0 && (
                        <p className="text-2xs text-ink-muted mt-1 truncate">
                          {hashtags.slice(0, 5).map((h: string) => `#${h}`).join(" ")}
                          {hashtags.length > 5 && ` +${hashtags.length - 5} more`}
                        </p>
                      )}
                    </div>
                    <code className="text-2xs text-ink-muted font-mono flex-shrink-0 hidden sm:block">
                      {brief.id.slice(0, 8)}
                    </code>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <div className="text-center pt-2">
          <Link href="/content" className="text-xs text-ink-muted hover:text-brand-gold transition-colors">
            ← Back to Content Pipeline
          </Link>
        </div>
      </div>
    </div>
  );
}
