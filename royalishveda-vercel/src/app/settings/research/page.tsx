"use client";

/**
 * /settings/research — Competitor Intelligence Management (NEW v3.1)
 *
 * CRUD for competitor_profiles table.
 * Shows: name, IG handle, website, status, last_scraped_at, focus_keywords
 * Actions: Add / Edit / Toggle active / Delete / "Run Research Now"
 *
 * "Run Research Now" calls /api/agents/trigger?agent=research
 * which pushes a QStash job to the Research Agent.
 */

import { useEffect, useState } from "react";
import { createClient } from "@supabase/supabase-js";
import WarRoomLayout from "@/components/WarRoomLayout";

// ── Types ──────────────────────────────────────────────────────────────────────

interface Competitor {
  id: string;
  name: string;
  instagram_handle: string;
  website_url: string | null;
  focus_keywords: string[];
  is_active: boolean;
  last_scraped_at: string | null;
  created_at: string;
}

// ── Supabase Client ────────────────────────────────────────────────────────────

function getSupabase() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  );
}

// ── Form State ─────────────────────────────────────────────────────────────────

const EMPTY_FORM = {
  name:             "",
  instagram_handle: "",
  website_url:      "",
  focus_keywords:   "",
};

// ── Main Component ─────────────────────────────────────────────────────────────

export default function ResearchSettingsPage() {
  const [competitors, setCompetitors] = useState<Competitor[]>([]);
  const [loading, setLoading]         = useState(true);
  const [showForm, setShowForm]       = useState(false);
  const [editId, setEditId]           = useState<string | null>(null);
  const [form, setForm]               = useState(EMPTY_FORM);
  const [saving, setSaving]           = useState(false);
  const [running, setRunning]         = useState(false);
  const [toast, setToast]             = useState<{ msg: string; type: "ok" | "err" } | null>(null);

  function showToast(msg: string, type: "ok" | "err" = "ok") {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3500);
  }

  async function loadCompetitors() {
    const supabase = getSupabase();
    const { data, error } = await supabase
      .from("competitor_profiles")
      .select("*")
      .order("created_at", { ascending: true });
    if (error) showToast(error.message, "err");
    setCompetitors(data ?? []);
    setLoading(false);
  }

  useEffect(() => { loadCompetitors(); }, []);

  // ── CRUD ─────────────────────────────────────────────────────────────────────

  async function handleSave() {
    if (!form.name.trim() || !form.instagram_handle.trim()) {
      showToast("Name and Instagram handle are required", "err");
      return;
    }

    setSaving(true);
    const supabase = getSupabase();

    const payload = {
      name:             form.name.trim(),
      instagram_handle: form.instagram_handle.replace(/^@/, "").trim().toLowerCase(),
      website_url:      form.website_url.trim() || null,
      focus_keywords:   form.focus_keywords
        .split(",")
        .map((k) => k.trim().toLowerCase())
        .filter(Boolean),
    };

    let error;
    if (editId) {
      ({ error } = await supabase.from("competitor_profiles").update(payload).eq("id", editId));
    } else {
      ({ error } = await supabase.from("competitor_profiles").insert(payload));
    }

    setSaving(false);

    if (error) {
      showToast(error.message, "err");
    } else {
      showToast(editId ? "Competitor updated" : "Competitor added");
      setForm(EMPTY_FORM);
      setShowForm(false);
      setEditId(null);
      loadCompetitors();
    }
  }

  async function handleToggle(competitor: Competitor) {
    const supabase = getSupabase();
    const { error } = await supabase
      .from("competitor_profiles")
      .update({ is_active: !competitor.is_active })
      .eq("id", competitor.id);
    if (error) showToast(error.message, "err");
    else {
      showToast(`${competitor.name} ${competitor.is_active ? "deactivated" : "activated"}`);
      loadCompetitors();
    }
  }

  async function handleDelete(competitor: Competitor) {
    if (!confirm(`Delete "${competitor.name}"? This cannot be undone.`)) return;
    const supabase = getSupabase();
    const { error } = await supabase.from("competitor_profiles").delete().eq("id", competitor.id);
    if (error) showToast(error.message, "err");
    else { showToast(`${competitor.name} deleted`); loadCompetitors(); }
  }

  function handleEdit(competitor: Competitor) {
    setForm({
      name:             competitor.name,
      instagram_handle: competitor.instagram_handle,
      website_url:      competitor.website_url ?? "",
      focus_keywords:   competitor.focus_keywords.join(", "),
    });
    setEditId(competitor.id);
    setShowForm(true);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function handleRunResearch() {
    setRunning(true);
    try {
      const res = await fetch("/api/agents/trigger?agent=research", { method: "POST" });
      if (res.ok) showToast("Research Agent triggered — check Cloud Run logs in ~2 min");
      else showToast("Failed to trigger Research Agent", "err");
    } catch {
      showToast("Network error", "err");
    }
    setRunning(false);
  }

  // ── Render ────────────────────────────────────────────────────────────────────

  return (
    <WarRoomLayout>
      <div className="p-6">
      <div className="max-w-4xl mx-auto space-y-6">

        {/* Toast */}
        {toast && (
          <div className={`fixed top-4 right-4 z-50 px-4 py-3 rounded-lg shadow-lg text-sm text-white ${toast.type === "ok" ? "bg-green-600" : "bg-red-600"}`}>
            {toast.type === "ok" ? "✓" : "✗"} {toast.msg}
          </div>
        )}

        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Competitor Intelligence</h1>
            <p className="text-sm text-gray-500 mt-0.5">
              Manage competitors scraped by the Research Agent on each daily run
            </p>
          </div>
          <div className="flex gap-2">
            <button
              onClick={handleRunResearch}
              disabled={running}
              className="px-4 py-2 bg-amber-600 text-white text-sm font-medium rounded-lg hover:bg-amber-700 disabled:opacity-50 transition-colors"
            >
              {running ? "Triggering…" : "▶ Run Research Now"}
            </button>
          </div>
        </div>

        {/* Add/Edit Form */}
        {showForm ? (
          <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-6">
            <h2 className="text-base font-semibold text-gray-900 mb-4">
              {editId ? "Edit Competitor" : "Add Competitor"}
            </h2>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">Brand Name *</label>
                <input
                  type="text"
                  placeholder="e.g. Kapiva"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">Instagram Handle *</label>
                <input
                  type="text"
                  placeholder="kapivawellness (no @)"
                  value={form.instagram_handle}
                  onChange={(e) => setForm({ ...form, instagram_handle: e.target.value })}
                  className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">Website URL</label>
                <input
                  type="url"
                  placeholder="https://kapiva.in"
                  value={form.website_url}
                  onChange={(e) => setForm({ ...form, website_url: e.target.value })}
                  className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">
                  Focus Keywords <span className="text-gray-400">(comma-separated)</span>
                </label>
                <input
                  type="text"
                  placeholder="shilajit, ashwagandha, ayurveda"
                  value={form.focus_keywords}
                  onChange={(e) => setForm({ ...form, focus_keywords: e.target.value })}
                  className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400"
                />
              </div>
            </div>
            <div className="flex gap-3 mt-4">
              <button
                onClick={handleSave}
                disabled={saving}
                className="px-5 py-2 bg-amber-600 text-white text-sm font-medium rounded-lg hover:bg-amber-700 disabled:opacity-50 transition-colors"
              >
                {saving ? "Saving…" : editId ? "Update" : "Add Competitor"}
              </button>
              <button
                onClick={() => { setShowForm(false); setEditId(null); setForm(EMPTY_FORM); }}
                className="px-5 py-2 bg-white border border-gray-200 text-sm text-gray-600 rounded-lg hover:bg-gray-50 transition-colors"
              >
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <button
            onClick={() => setShowForm(true)}
            className="w-full py-3 border-2 border-dashed border-gray-200 text-sm text-gray-500 rounded-xl hover:border-amber-300 hover:text-amber-600 transition-colors"
          >
            + Add Competitor
          </button>
        )}

        {/* How It Works */}
        <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 text-sm text-blue-700">
          <p className="font-medium mb-1">How competitor intelligence works</p>
          <p className="text-xs text-blue-600">
            Each day, the Research Agent scrapes the last 10 Instagram posts from each active competitor via Apify.
            Perplexity analyzes what they cover and what gaps exist. This context is stored as{" "}
            <code className="bg-blue-100 px-1 rounded">competitor_context</code> on each content brief,
            so the Creative Agent can position RoyalishVeda content to fill those gaps.
          </p>
        </div>

        {/* Competitor List */}
        {loading ? (
          <div className="text-center py-12 text-gray-400">
            <div className="w-8 h-8 border-4 border-amber-400 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
            <p className="text-sm">Loading competitors…</p>
          </div>
        ) : competitors.length === 0 ? (
          <div className="text-center py-12 bg-white rounded-xl border border-gray-100 text-gray-400">
            <p className="text-4xl mb-2">🔍</p>
            <p className="text-sm font-medium">No competitors added yet</p>
            <p className="text-xs mt-1">Add competitors above to enable intelligence-driven content.</p>
          </div>
        ) : (
          <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 border-b border-gray-100">
                <tr className="text-left text-xs text-gray-500 uppercase tracking-wide">
                  <th className="px-4 py-3">Brand</th>
                  <th className="px-4 py-3">Instagram</th>
                  <th className="px-4 py-3">Keywords</th>
                  <th className="px-4 py-3">Last Scraped</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {competitors.map((comp) => (
                  <tr key={comp.id} className={`hover:bg-gray-50 transition-colors ${!comp.is_active ? "opacity-50" : ""}`}>
                    <td className="px-4 py-3">
                      <p className="font-medium text-gray-900">{comp.name}</p>
                      {comp.website_url && (
                        <a href={comp.website_url} target="_blank" rel="noreferrer"
                           className="text-xs text-gray-400 hover:text-amber-600">
                          {comp.website_url.replace(/^https?:\/\//, "")}
                        </a>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <a
                        href={`https://instagram.com/${comp.instagram_handle}`}
                        target="_blank"
                        rel="noreferrer"
                        className="text-amber-600 hover:text-amber-700 font-medium"
                      >
                        @{comp.instagram_handle}
                      </a>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1">
                        {comp.focus_keywords.slice(0, 4).map((kw) => (
                          <span key={kw} className="bg-gray-100 text-gray-600 text-xs px-2 py-0.5 rounded-full">{kw}</span>
                        ))}
                        {comp.focus_keywords.length > 4 && (
                          <span className="text-xs text-gray-400">+{comp.focus_keywords.length - 4}</span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs text-gray-400">
                      {comp.last_scraped_at
                        ? new Date(comp.last_scraped_at).toLocaleDateString("en-IN", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })
                        : "Never"}
                    </td>
                    <td className="px-4 py-3">
                      <button
                        onClick={() => handleToggle(comp)}
                        className={`text-xs px-2 py-1 rounded-full font-medium transition-colors ${
                          comp.is_active
                            ? "bg-green-100 text-green-700 hover:bg-green-200"
                            : "bg-gray-100 text-gray-500 hover:bg-gray-200"
                        }`}
                      >
                        {comp.is_active ? "Active" : "Inactive"}
                      </button>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex gap-2">
                        <button
                          onClick={() => handleEdit(comp)}
                          className="text-xs text-gray-500 hover:text-amber-600 font-medium"
                        >
                          Edit
                        </button>
                        <button
                          onClick={() => handleDelete(comp)}
                          className="text-xs text-gray-400 hover:text-red-500"
                        >
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <p className="text-center text-xs text-gray-500 pb-4">
          Competitor data scraped daily via Apify · Analyzed by Perplexity AI
        </p>
      </div>
      </div>
    </WarRoomLayout>
  );
}
