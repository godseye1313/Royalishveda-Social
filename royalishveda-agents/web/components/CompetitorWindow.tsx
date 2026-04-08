"use client";
import { useState } from "react";
import { PLATFORM_META, type Competitor, type CompetitorIntel } from "@/lib/types";

const PLATFORMS_TO_SHOW = ["instagram", "tiktok", "pinterest", "facebook", "youtube"] as const;

export default function CompetitorWindow({
  competitors: initial,
  intel,
}: {
  competitors: Competitor[];
  intel: CompetitorIntel[];
}) {
  const [competitors, setCompetitors] = useState<Competitor[]>(initial);
  const [adding, setAdding] = useState(false);
  const [researching, setResearching] = useState<string | null>(null);
  const [toggling, setToggling] = useState<string | null>(null);
  const [form, setForm] = useState({
    name: "", niche: "shilajit",
    instagram_handle: "", tiktok_handle: "", pinterest_handle: "",
    facebook_page_slug: "", facebook_page_id: "", youtube_channel: "",
    facebook_ads_library_url: "", notes: "",
  });

  async function handleAdd() {
    setAdding(true);
    try {
      const res = await fetch("/api/competitors", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (data.competitor) {
        setCompetitors((prev) => [data.competitor, ...prev]);
        setForm({ name: "", niche: "shilajit", instagram_handle: "", tiktok_handle: "", pinterest_handle: "", facebook_page_slug: "", facebook_page_id: "", youtube_channel: "", facebook_ads_library_url: "", notes: "" });
      }
    } finally {
      setAdding(false);
    }
  }

  async function handleToggle(id: string, active: boolean) {
    setToggling(id);
    try {
      await fetch(`/api/competitors/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ active: !active }),
      });
      setCompetitors((prev) =>
        prev.map((c) => (c.id === id ? { ...c, active: !active } : c))
      );
    } finally {
      setToggling(null);
    }
  }

  async function handleResearch(id: string) {
    setResearching(id);
    try {
      await fetch(`/api/competitors/${id}/research`, { method: "POST" });
      alert("Research job queued — intel will update in ~2 minutes");
    } finally {
      setResearching(null);
    }
  }

  function getLastIntel(competitorId: string, platform: string) {
    return intel.find((i) => i.competitor_id === competitorId && i.platform === platform);
  }

  return (
    <div className="p-6 space-y-6">
      {/* Add Competitor Form */}
      <div className="bg-brand-card border border-brand-border rounded-xl p-5">
        <h2 className="text-sm font-black uppercase tracking-widest text-brand-gold mb-4">Add Competitor</h2>
        <div className="grid grid-cols-2 gap-3">
          <div className="col-span-2 grid grid-cols-2 gap-3">
            <Field label="Brand Name *" value={form.name} onChange={(v) => setForm({ ...form, name: v })} placeholder="BetterAlt USA" />
            <Field label="Niche" value={form.niche} onChange={(v) => setForm({ ...form, niche: v })} placeholder="shilajit" />
          </div>
          <Field label="Instagram Handle" value={form.instagram_handle} onChange={(v) => setForm({ ...form, instagram_handle: v })} placeholder="thebetteralt" prefix="@" />
          <Field label="TikTok Handle" value={form.tiktok_handle} onChange={(v) => setForm({ ...form, tiktok_handle: v })} placeholder="@thebetteralt" />
          <Field label="Pinterest Handle" value={form.pinterest_handle} onChange={(v) => setForm({ ...form, pinterest_handle: v })} placeholder="betteraltusa" />
          <Field label="Facebook Page Slug" value={form.facebook_page_slug} onChange={(v) => setForm({ ...form, facebook_page_slug: v })} placeholder="betteraltusa" />
          <Field label="Facebook Page ID" value={form.facebook_page_id} onChange={(v) => setForm({ ...form, facebook_page_id: v })} placeholder="123456789012345" />
          <Field label="YouTube Channel" value={form.youtube_channel} onChange={(v) => setForm({ ...form, youtube_channel: v })} placeholder="@betteraltusa" />
          <div className="col-span-2">
            <Field label="Facebook Ads Library URL" value={form.facebook_ads_library_url} onChange={(v) => setForm({ ...form, facebook_ads_library_url: v })} placeholder="https://www.facebook.com/ads/library/?id=..." />
          </div>
          <div className="col-span-2">
            <label className="text-[10px] font-bold text-brand-muted uppercase tracking-widest block mb-1">Notes</label>
            <textarea
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              placeholder="Key weaknesses, target audience, strategy notes…"
              rows={2}
              className="w-full bg-brand-bg border border-brand-border rounded-lg px-3 py-2 text-xs text-brand-text placeholder-brand-muted focus:outline-none focus:border-brand-gold resize-none"
            />
          </div>
        </div>
        <button
          onClick={handleAdd}
          disabled={adding || !form.name.trim()}
          className="mt-4 px-4 py-2 bg-brand-gold text-black text-xs font-black rounded-lg hover:bg-brand-goldDim transition-colors disabled:opacity-50"
        >
          {adding ? "Adding…" : "+ Add Competitor"}
        </button>
      </div>

      {/* Competitor Table */}
      <div className="space-y-3">
        {competitors.map((comp) => (
          <div
            key={comp.id}
            className={`bg-brand-card border rounded-xl overflow-hidden transition-opacity ${
              comp.active ? "border-brand-border" : "border-brand-border opacity-50"
            }`}
          >
            {/* Competitor header */}
            <div className="flex items-center justify-between px-5 py-3 border-b border-brand-border">
              <div className="flex items-center gap-3">
                <div className={`w-2 h-2 rounded-full ${comp.active ? "bg-green-500" : "bg-brand-muted"}`} />
                <div>
                  <div className="text-sm font-black text-brand-text">{comp.name}</div>
                  <div className="text-[10px] text-brand-muted">{comp.niche} · {comp.notes?.slice(0, 60)}…</div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => handleResearch(comp.id)}
                  disabled={researching === comp.id}
                  className="px-3 py-1.5 bg-brand-bg border border-brand-border rounded-lg text-[10px] font-bold text-brand-gold hover:border-brand-gold transition-colors disabled:opacity-50"
                >
                  {researching === comp.id ? (
                    <span className="flex items-center gap-1">
                      <span className="w-2.5 h-2.5 border border-brand-gold border-t-transparent rounded-full animate-spin" />
                      Queuing…
                    </span>
                  ) : "🔍 Research Now"}
                </button>
                <button
                  onClick={() => handleToggle(comp.id, comp.active)}
                  disabled={toggling === comp.id}
                  className={`px-3 py-1.5 rounded-lg text-[10px] font-bold border transition-colors disabled:opacity-50 ${
                    comp.active
                      ? "bg-brand-bg border-brand-border text-brand-muted hover:text-red-400 hover:border-red-800"
                      : "bg-green-900/30 border-green-800 text-green-400 hover:bg-green-900/50"
                  }`}
                >
                  {comp.active ? "Disable" : "Enable"}
                </button>
              </div>
            </div>

            {/* Platform handles + last intel */}
            <div className="grid grid-cols-5 divide-x divide-brand-border">
              {PLATFORMS_TO_SHOW.map((platform) => {
                const meta = PLATFORM_META[platform];
                const handle = platform === "instagram" ? comp.instagram_handle
                  : platform === "tiktok" ? comp.tiktok_handle
                  : platform === "pinterest" ? comp.pinterest_handle
                  : platform === "facebook" ? comp.facebook_page_slug
                  : comp.youtube_channel;
                const lastIntel = getLastIntel(comp.id, platform);

                return (
                  <div key={platform} className="p-3 text-center">
                    <div className="text-base mb-1">{meta.emoji}</div>
                    <div className="text-[9px] font-bold text-brand-muted mb-1">{meta.label}</div>
                    {handle ? (
                      <div className="text-[9px] text-brand-text font-medium truncate">{handle}</div>
                    ) : (
                      <div className="text-[9px] text-brand-border">—</div>
                    )}
                    {lastIntel && (
                      <div className="mt-1 text-[8px] text-green-500">
                        ✓ {new Date(lastIntel.scraped_at).toLocaleDateString("en-US", { month: "short", day: "numeric" })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        ))}

        {competitors.length === 0 && (
          <div className="text-center py-12 text-brand-muted text-sm">
            No competitors tracked yet. Add one above.
          </div>
        )}
      </div>
    </div>
  );
}

function Field({
  label, value, onChange, placeholder, prefix,
}: {
  label: string; value: string; onChange: (v: string) => void; placeholder?: string; prefix?: string;
}) {
  return (
    <div>
      <label className="text-[10px] font-bold text-brand-muted uppercase tracking-widest block mb-1">{label}</label>
      <div className="flex">
        {prefix && <span className="px-2 py-2 bg-brand-border text-brand-muted text-xs rounded-l-lg border border-brand-border border-r-0">{prefix}</span>}
        <input
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className={`flex-1 bg-brand-bg border border-brand-border ${prefix ? "rounded-r-lg" : "rounded-lg"} px-3 py-2 text-xs text-brand-text placeholder-brand-muted focus:outline-none focus:border-brand-gold`}
        />
      </div>
    </div>
  );
}
