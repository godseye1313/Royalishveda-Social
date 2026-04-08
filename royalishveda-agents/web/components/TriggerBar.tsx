"use client";
import { useState } from "react";

export default function TriggerBar() {
  const [loading, setLoading] = useState<"research" | "karma" | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  async function trigger(type: "research" | "karma") {
    setLoading(type);
    try {
      const res = await fetch(`/api/trigger-${type}`, { method: "POST" });
      const data = await res.json();
      if (data.success) {
        setToast(`${type === "research" ? "🔍 Research" : "📊 Karma"} job queued`);
      } else {
        setToast(`❌ Failed: ${data.error ?? "unknown"}`);
      }
    } catch {
      setToast("❌ Request failed");
    } finally {
      setLoading(null);
      setTimeout(() => setToast(null), 3000);
    }
  }

  return (
    <div className="flex items-center gap-2">
      {toast && (
        <div className="text-xs bg-brand-card border border-brand-border rounded-lg px-3 py-1.5 text-brand-gold">
          {toast}
        </div>
      )}
      <button
        onClick={() => trigger("research")}
        disabled={!!loading}
        className="flex items-center gap-1.5 px-3 py-1.5 bg-brand-card border border-brand-border rounded-lg text-xs font-medium text-brand-text hover:border-brand-gold hover:text-brand-gold transition-colors disabled:opacity-50"
      >
        {loading === "research" ? (
          <span className="w-3 h-3 border border-brand-gold border-t-transparent rounded-full animate-spin" />
        ) : "🔍"}
        Research
      </button>
      <button
        onClick={() => trigger("karma")}
        disabled={!!loading}
        className="flex items-center gap-1.5 px-3 py-1.5 bg-brand-card border border-brand-border rounded-lg text-xs font-medium text-brand-text hover:border-brand-gold hover:text-brand-gold transition-colors disabled:opacity-50"
      >
        {loading === "karma" ? (
          <span className="w-3 h-3 border border-brand-gold border-t-transparent rounded-full animate-spin" />
        ) : "📊"}
        Analytics
      </button>
      <a
        href="/dashboard/calendar"
        className="flex items-center gap-1.5 px-3 py-1.5 bg-brand-gold rounded-lg text-xs font-black text-black hover:bg-brand-goldDim transition-colors"
      >
        📅 Calendar
      </a>
    </div>
  );
}
