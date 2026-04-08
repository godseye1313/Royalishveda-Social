"use client";

/**
 * /settings/team — Team Management (Appendix K, Architecture v3.1)
 *
 * Lists all users with role, avatar, last login, and status.
 * Actions: change role, deactivate/reactivate, add new member.
 * Only accessible to owner / admin (enforced by middleware + Nav).
 *
 * Reads/writes via /api/settings/team (server-side Supabase admin client).
 */

import { useEffect, useState, useCallback } from "react";
import { useSession } from "next-auth/react";
import WarRoomLayout from "@/components/WarRoomLayout";

// ── Types ──────────────────────────────────────────────────────────────────────

type Role = "owner" | "admin" | "approver" | "viewer";

interface TeamMember {
  id: string;
  email: string;
  name: string | null;
  role: Role;
  is_active: boolean;
  slack_user_id: string | null;
  last_login_at: string | null;
  created_at: string;
}

// ── Role Badge ─────────────────────────────────────────────────────────────────

const ROLE_COLORS: Record<Role, string> = {
  owner:    "bg-amber-100 text-amber-800",
  admin:    "bg-purple-100 text-purple-800",
  approver: "bg-blue-100  text-blue-800",
  viewer:   "bg-gray-100  text-gray-600",
};

function RoleBadge({ role }: { role: Role }) {
  return (
    <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${ROLE_COLORS[role]}`}>
      {role}
    </span>
  );
}

// ── Avatar ─────────────────────────────────────────────────────────────────────

function Avatar({ name, email }: { name: string | null; email: string }) {
  const initials = (name ?? email)
    .split(" ")
    .map((w) => w[0])
    .join("")
    .toUpperCase()
    .slice(0, 2);
  const colors = ["bg-amber-500", "bg-purple-500", "bg-blue-500", "bg-green-500", "bg-rose-500"];
  const color   = colors[email.charCodeAt(0) % colors.length];
  return (
    <div className={`w-8 h-8 rounded-full ${color} flex items-center justify-center text-white text-xs font-bold shrink-0`}>
      {initials}
    </div>
  );
}

// ── Time Ago ───────────────────────────────────────────────────────────────────

function timeAgo(iso: string | null): string {
  if (!iso) return "Never";
  const diff = Date.now() - new Date(iso).getTime();
  const m = Math.floor(diff / 60000);
  if (m < 1)   return "Just now";
  if (m < 60)  return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24)  return `${h}h ago`;
  const d = Math.floor(h / 24);
  if (d < 30)  return `${d}d ago`;
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

// ── Add Member Form ─────────────────────────────────────────────────────────────

interface AddFormState {
  email: string;
  name: string;
  role: Role;
}

const EMPTY_ADD: AddFormState = { email: "", name: "", role: "viewer" };

// ── Main Component ─────────────────────────────────────────────────────────────

export default function TeamPage() {
  const { data: session } = useSession();
  const myRole = (session?.user as { role?: Role })?.role ?? "viewer";

  const [members, setMembers]     = useState<TeamMember[]>([]);
  const [loading, setLoading]     = useState(true);
  const [showAdd, setShowAdd]     = useState(false);
  const [addForm, setAddForm]     = useState<AddFormState>(EMPTY_ADD);
  const [adding, setAdding]       = useState(false);
  const [savingId, setSavingId]   = useState<string | null>(null);
  const [slackId, setSlackId]     = useState<Record<string, string>>({});
  const [toast, setToast]         = useState<{ msg: string; type: "ok" | "err" } | null>(null);

  function showToast(msg: string, type: "ok" | "err" = "ok") {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3500);
  }

  // ── Load ────────────────────────────────────────────────────────────────────

  const loadMembers = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/settings/team");
      if (!res.ok) throw new Error(await res.text());
      const { users } = await res.json();
      setMembers(users ?? []);
    } catch (e: unknown) {
      showToast((e as Error).message ?? "Failed to load team", "err");
    }
    setLoading(false);
  }, []);

  useEffect(() => { loadMembers(); }, [loadMembers]);

  // ── Change Role ─────────────────────────────────────────────────────────────

  async function handleRoleChange(member: TeamMember, newRole: Role) {
    if (myRole !== "owner" && myRole !== "admin") return;
    if (member.role === "owner") { showToast("Cannot change owner role", "err"); return; }
    setSavingId(member.id);
    try {
      const res = await fetch("/api/settings/team", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: member.id, role: newRole }),
      });
      if (!res.ok) throw new Error(await res.text());
      showToast(`${member.name ?? member.email} → ${newRole}`);
      await loadMembers();
    } catch (e: unknown) {
      showToast((e as Error).message ?? "Failed to update role", "err");
    }
    setSavingId(null);
  }

  // ── Toggle Active ───────────────────────────────────────────────────────────

  async function handleToggleActive(member: TeamMember) {
    if (member.role === "owner") { showToast("Cannot deactivate the owner", "err"); return; }
    setSavingId(member.id);
    try {
      const res = await fetch("/api/settings/team", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: member.id, is_active: !member.is_active }),
      });
      if (!res.ok) throw new Error(await res.text());
      showToast(`${member.name ?? member.email} ${member.is_active ? "deactivated" : "reactivated"}`);
      await loadMembers();
    } catch (e: unknown) {
      showToast((e as Error).message ?? "Failed to update status", "err");
    }
    setSavingId(null);
  }

  // ── Link Slack ID ───────────────────────────────────────────────────────────

  async function handleLinkSlack(member: TeamMember) {
    const sid = (slackId[member.id] ?? "").trim();
    if (!sid) { showToast("Enter a Slack Member ID first", "err"); return; }
    setSavingId(member.id);
    try {
      const res = await fetch("/api/settings/team", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: member.id, slack_user_id: sid }),
      });
      if (!res.ok) throw new Error(await res.text());
      showToast(`Slack ID linked for ${member.name ?? member.email}`);
      setSlackId((s) => ({ ...s, [member.id]: "" }));
      await loadMembers();
    } catch (e: unknown) {
      showToast((e as Error).message ?? "Failed to link Slack ID", "err");
    }
    setSavingId(null);
  }

  // ── Add Member ──────────────────────────────────────────────────────────────

  async function handleAdd() {
    if (!addForm.email.trim()) { showToast("Email is required", "err"); return; }
    setAdding(true);
    try {
      const res = await fetch("/api/settings/team", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: addForm.email.trim().toLowerCase(),
          name:  addForm.name.trim() || null,
          role:  addForm.role,
        }),
      });
      if (!res.ok) throw new Error(await res.text());
      showToast(`${addForm.email} added as ${addForm.role}`);
      setAddForm(EMPTY_ADD);
      setShowAdd(false);
      await loadMembers();
    } catch (e: unknown) {
      showToast((e as Error).message ?? "Failed to add member", "err");
    }
    setAdding(false);
  }

  // ── Render ──────────────────────────────────────────────────────────────────

  const canEdit = myRole === "owner" || myRole === "admin";

  return (
    <WarRoomLayout>
      {/* Toast */}
      {toast && (
        <div
          className={`fixed top-4 right-4 z-50 px-4 py-3 rounded-lg shadow-lg text-sm text-white transition-all ${
            toast.type === "ok" ? "bg-green-600" : "bg-red-600"
          }`}
        >
          {toast.type === "ok" ? "✓" : "✗"} {toast.msg}
        </div>
      )}

      <div className="max-w-5xl mx-auto px-6 py-8 space-y-6">

        {/* Page Header */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-stone-900">Team Management</h1>
            <p className="text-sm text-stone-500 mt-0.5">
              Manage team access, roles, and Slack notification routing
            </p>
          </div>
          {canEdit && (
            <button
              onClick={() => setShowAdd(!showAdd)}
              className="px-4 py-2 bg-stone-900 text-white text-sm font-medium rounded-lg hover:bg-stone-700 transition-colors"
            >
              + Add Member
            </button>
          )}
        </div>

        {/* Role Guide */}
        <div className="bg-white rounded-xl border border-stone-200 p-4">
          <p className="text-xs font-semibold text-stone-700 uppercase tracking-wide mb-3">Role Permissions</p>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {(["owner", "admin", "approver", "viewer"] as Role[]).map((r) => (
              <div key={r} className="flex items-start gap-2">
                <RoleBadge role={r} />
                <p className="text-xs text-stone-500 leading-tight">
                  {r === "owner"    && "Full control, billing, cannot be removed"}
                  {r === "admin"    && "Manage team, settings, agents"}
                  {r === "approver" && "Approve/reject posts in Slack"}
                  {r === "viewer"   && "Read-only dashboard + analytics"}
                </p>
              </div>
            ))}
          </div>
        </div>

        {/* Add Member Form */}
        {showAdd && canEdit && (
          <div className="bg-white rounded-xl border border-stone-200 shadow-sm p-6">
            <h2 className="text-base font-semibold text-stone-900 mb-4">Add Team Member</h2>
            <div className="grid grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-stone-700 mb-1">Email *</label>
                <input
                  type="email"
                  placeholder="name@company.com"
                  value={addForm.email}
                  onChange={(e) => setAddForm({ ...addForm, email: e.target.value })}
                  className="w-full border border-stone-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-stone-700 mb-1">Name</label>
                <input
                  type="text"
                  placeholder="Full name (optional)"
                  value={addForm.name}
                  onChange={(e) => setAddForm({ ...addForm, name: e.target.value })}
                  className="w-full border border-stone-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-stone-700 mb-1">Role</label>
                <select
                  value={addForm.role}
                  onChange={(e) => setAddForm({ ...addForm, role: e.target.value as Role })}
                  className="w-full border border-stone-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400"
                >
                  <option value="viewer">Viewer</option>
                  <option value="approver">Approver</option>
                  <option value="admin">Admin</option>
                </select>
              </div>
            </div>
            <div className="flex gap-3 mt-4">
              <button
                onClick={handleAdd}
                disabled={adding}
                className="px-5 py-2 bg-stone-900 text-white text-sm font-medium rounded-lg hover:bg-stone-700 disabled:opacity-50 transition-colors"
              >
                {adding ? "Adding…" : "Add Member"}
              </button>
              <button
                onClick={() => { setShowAdd(false); setAddForm(EMPTY_ADD); }}
                className="px-5 py-2 bg-white border border-stone-200 text-sm text-stone-600 rounded-lg hover:bg-stone-50 transition-colors"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {/* Team Table */}
        <div className="bg-white rounded-xl border border-stone-200 shadow-sm overflow-hidden">
          {loading ? (
            <div className="text-center py-16 text-stone-400">
              <div className="w-8 h-8 border-4 border-amber-400 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
              <p className="text-sm">Loading team…</p>
            </div>
          ) : members.length === 0 ? (
            <div className="text-center py-16 text-stone-400">
              <p className="text-4xl mb-2">👥</p>
              <p className="text-sm font-medium">No team members yet</p>
              <p className="text-xs mt-1">Add members above to get started.</p>
            </div>
          ) : (
            <table className="w-full text-sm">
              <thead className="bg-stone-50 border-b border-stone-100">
                <tr className="text-left text-xs text-stone-500 uppercase tracking-wide">
                  <th className="px-5 py-3">Member</th>
                  <th className="px-5 py-3">Role</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3">Last Login</th>
                  <th className="px-5 py-3">Slack ID</th>
                  {canEdit && <th className="px-5 py-3">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-50">
                {members.map((member) => {
                  const isSaving = savingId === member.id;
                  return (
                    <tr key={member.id} className={`hover:bg-stone-50 transition-colors ${!member.is_active ? "opacity-50" : ""}`}>
                      {/* Member */}
                      <td className="px-5 py-3">
                        <div className="flex items-center gap-3">
                          <Avatar name={member.name} email={member.email} />
                          <div>
                            <p className="font-medium text-stone-900 leading-tight">
                              {member.name ?? "—"}
                            </p>
                            <p className="text-xs text-stone-400">{member.email}</p>
                          </div>
                        </div>
                      </td>

                      {/* Role */}
                      <td className="px-5 py-3">
                        {canEdit && member.role !== "owner" ? (
                          <select
                            value={member.role}
                            disabled={isSaving}
                            onChange={(e) => handleRoleChange(member, e.target.value as Role)}
                            className={`text-xs border border-stone-200 rounded-lg px-2 py-1 focus:outline-none focus:ring-2 focus:ring-amber-400 ${ROLE_COLORS[member.role]}`}
                          >
                            <option value="viewer">viewer</option>
                            <option value="approver">approver</option>
                            <option value="admin">admin</option>
                          </select>
                        ) : (
                          <RoleBadge role={member.role} />
                        )}
                      </td>

                      {/* Status */}
                      <td className="px-5 py-3">
                        <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${member.is_active ? "bg-green-100 text-green-700" : "bg-stone-100 text-stone-500"}`}>
                          {member.is_active ? "Active" : "Inactive"}
                        </span>
                      </td>

                      {/* Last Login */}
                      <td className="px-5 py-3 text-xs text-stone-400">
                        {timeAgo(member.last_login_at)}
                      </td>

                      {/* Slack ID */}
                      <td className="px-5 py-3">
                        {member.slack_user_id ? (
                          <span className="font-mono text-xs text-stone-500 bg-stone-100 px-2 py-0.5 rounded">
                            {member.slack_user_id}
                          </span>
                        ) : canEdit ? (
                          <div className="flex items-center gap-1">
                            <input
                              type="text"
                              placeholder="U0XXXXXXX"
                              value={slackId[member.id] ?? ""}
                              onChange={(e) => setSlackId((s) => ({ ...s, [member.id]: e.target.value }))}
                              className="text-xs border border-stone-200 rounded px-2 py-1 w-24 focus:outline-none focus:ring-1 focus:ring-amber-400"
                            />
                            <button
                              onClick={() => handleLinkSlack(member)}
                              disabled={isSaving}
                              className="text-xs text-amber-600 hover:text-amber-700 font-medium disabled:opacity-50"
                            >
                              Link
                            </button>
                          </div>
                        ) : (
                          <span className="text-xs text-stone-300">—</span>
                        )}
                      </td>

                      {/* Actions */}
                      {canEdit && (
                        <td className="px-5 py-3">
                          {member.role !== "owner" && (
                            <button
                              onClick={() => handleToggleActive(member)}
                              disabled={isSaving}
                              className={`text-xs font-medium transition-colors disabled:opacity-50 ${
                                member.is_active
                                  ? "text-stone-400 hover:text-red-500"
                                  : "text-green-600 hover:text-green-700"
                              }`}
                            >
                              {isSaving ? "…" : member.is_active ? "Deactivate" : "Reactivate"}
                            </button>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        <p className="text-center text-xs text-gray-500 pb-4">
          Team access managed in Supabase · Sign-in via Google OAuth
        </p>
      </div>
    </WarRoomLayout>
  );
}
