"use client";

import { formatDistanceToNow } from "date-fns";
import { Clock, CheckCircle2, AlertCircle, Send, Circle, Image, Film } from "lucide-react";
import Link from "next/link";

export interface PlatformAsset {
  id: string;
  platform: string;
  asset_type: string;
  storage_url: string | null;
  approval_status: string;
  created_at: string;
  content_briefs: {
    checkpoint_state: {
      caption?: {
        caption: string;
        hashtags: string[];
        cta: string;
        alt_text?: string;
      };
    } | null;
  } | null;
}

const STATUS_CONFIG: Record<string, { label: string; color: string; icon: React.ElementType }> = {
  pending:    { label: "Pending",    color: "text-status-warn  bg-status-warn/10  border-status-warn/20",     icon: Clock },
  approved:   { label: "Approved",  color: "text-status-ok    bg-status-ok/10    border-status-ok/20",       icon: CheckCircle2 },
  rejected:   { label: "Rejected",  color: "text-status-error bg-status-error/10 border-status-error/20",    icon: AlertCircle },
  dispatched: { label: "Dispatched",color: "text-brand-gold   bg-brand-gold-muted border-brand-border-gold", icon: Send },
};

function AssetCard({ asset }: { asset: PlatformAsset }) {
  const cfg = STATUS_CONFIG[asset.approval_status] ?? { label: asset.approval_status, color: "text-ink-muted bg-brand-surface2 border-brand-border", icon: Circle };
  const Icon = cfg.icon;
  const TypeIcon = asset.asset_type === "video" ? Film : Image;
  const caption = asset.content_briefs?.checkpoint_state?.caption?.caption;
  const hashtags = asset.content_briefs?.checkpoint_state?.caption?.hashtags ?? [];

  return (
    <div className="card p-4 hover:border-brand-border-gold transition-colors duration-150 space-y-3">
      {/* Thumbnail or placeholder */}
      <div className="w-full aspect-square rounded-lg bg-brand-surface2 border border-brand-border overflow-hidden flex items-center justify-center">
        {asset.storage_url ? (
          asset.asset_type === "video"
            ? <div className="flex flex-col items-center gap-1 text-ink-muted"><Film className="w-8 h-8" /><span className="text-2xs">Video</span></div>
            // eslint-disable-next-line @next/next/no-img-element
            : <img src={asset.storage_url} alt="" className="w-full h-full object-cover" />
        ) : (
          <TypeIcon className="w-10 h-10 text-ink-muted opacity-30" />
        )}
      </div>

      {/* Meta */}
      <div>
        <div className="flex items-center justify-between mb-1.5">
          <span className={`inline-flex items-center gap-1 text-2xs font-semibold px-2 py-0.5 rounded border ${cfg.color}`}>
            <Icon className="w-2.5 h-2.5" />
            {cfg.label}
          </span>
          <span className="text-2xs text-ink-muted capitalize">{asset.asset_type}</span>
        </div>
        {caption ? (
          <p className="text-xs text-ink-secondary line-clamp-3">{caption}</p>
        ) : (
          <p className="text-xs text-ink-muted italic">No caption</p>
        )}
        {hashtags.length > 0 && (
          <p className="text-2xs text-brand-gold mt-1.5 line-clamp-1">
            {hashtags.slice(0, 4).map((h: string) => `#${h}`).join(" ")}
          </p>
        )}
        <p className="text-2xs text-ink-muted mt-1.5">
          {formatDistanceToNow(new Date(asset.created_at), { addSuffix: true })}
        </p>
      </div>
    </div>
  );
}

interface Props {
  assets: PlatformAsset[];
  platform: string;
  backHref?: string;
}

export default function PlatformAssetsGrid({ assets, platform, backHref = "/content" }: Props) {
  const counts = assets.reduce((acc: Record<string, number>, a) => {
    acc[a.approval_status] = (acc[a.approval_status] ?? 0) + 1;
    return acc;
  }, {});

  return (
    <div className="flex-1 overflow-y-auto p-6 space-y-5">
      {/* Summary */}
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
        {assets.length === 0 && (
          <span className="text-xs text-ink-muted">No assets yet</span>
        )}
      </div>

      {assets.length === 0 ? (
        <div className="card p-10 text-center">
          <Image className="w-10 h-10 text-ink-muted mx-auto mb-3 opacity-40" />
          <p className="text-sm font-medium text-ink-secondary">No {platform} assets yet</p>
          <p className="text-xs text-ink-muted mt-1">Priya will generate assets once briefs are approved.</p>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
          {assets.map((asset) => (
            <AssetCard key={asset.id} asset={asset} />
          ))}
        </div>
      )}

      <div className="text-center pt-2">
        <Link href={backHref} className="text-xs text-ink-muted hover:text-brand-gold transition-colors">
          ← Back to Content Pipeline
        </Link>
      </div>
    </div>
  );
}
