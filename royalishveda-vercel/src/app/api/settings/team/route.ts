/**
 * /api/settings/team
 *
 * CRUD for the users table (Appendix K, Architecture v3.1).
 * Uses supabaseAdmin (service-role key) — never expose to client.
 *
 * GET    → list all users (owner/admin only)
 * POST   → create user record (owner/admin only)
 * PATCH  → update role / is_active / slack_user_id (owner/admin only)
 */

import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabase";

type Role = "owner" | "admin" | "approver" | "viewer";

// ── Auth guard ──────────────────────────────────────────────────────────────────

async function requireAdminSession() {
  const session = await getServerSession(authOptions);
  if (!session?.user) return null;
  const role = (session.user as { role?: Role }).role;
  if (role !== "owner" && role !== "admin") return null;
  return session;
}

// ── GET /api/settings/team ──────────────────────────────────────────────────────

export async function GET() {
  const session = await requireAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { data, error } = await supabaseAdmin
    .from("users")
    .select("id, email, name, role, is_active, slack_user_id, last_login_at, created_at")
    .order("created_at", { ascending: true });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ users: data ?? [] });
}

// ── POST /api/settings/team ─────────────────────────────────────────────────────

export async function POST(req: NextRequest) {
  const session = await requireAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = await req.json().catch(() => null);
  if (!body?.email) {
    return NextResponse.json({ error: "email is required" }, { status: 400 });
  }

  const allowedRoles: Role[] = ["admin", "approver", "viewer"];
  const role: Role = allowedRoles.includes(body.role) ? body.role : "viewer";

  const { data, error } = await supabaseAdmin
    .from("users")
    .insert({
      email:     body.email.trim().toLowerCase(),
      name:      body.name?.trim() || null,
      role,
      is_active: true,
    })
    .select("id, email, name, role, is_active, created_at")
    .single();

  if (error) {
    // Unique violation → already exists
    if (error.code === "23505") {
      return NextResponse.json({ error: "A user with this email already exists" }, { status: 409 });
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ user: data }, { status: 201 });
}

// ── PATCH /api/settings/team ────────────────────────────────────────────────────

export async function PATCH(req: NextRequest) {
  const session = await requireAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = await req.json().catch(() => null);
  if (!body?.id) {
    return NextResponse.json({ error: "id is required" }, { status: 400 });
  }

  // Fetch the target user first to enforce ownership rules
  const { data: target, error: fetchErr } = await supabaseAdmin
    .from("users")
    .select("role")
    .eq("id", body.id)
    .single();

  if (fetchErr || !target) {
    return NextResponse.json({ error: "User not found" }, { status: 404 });
  }

  // Protect owner record from role changes / deactivation
  if (target.role === "owner") {
    return NextResponse.json({ error: "Cannot modify the owner account" }, { status: 403 });
  }

  // Build safe update payload
  const update: Record<string, unknown> = {};

  if (body.role !== undefined) {
    const allowed: Role[] = ["admin", "approver", "viewer"];
    if (!allowed.includes(body.role)) {
      return NextResponse.json({ error: "Invalid role" }, { status: 400 });
    }
    update.role = body.role;
  }

  if (body.is_active !== undefined) {
    update.is_active = Boolean(body.is_active);
  }

  if (body.slack_user_id !== undefined) {
    update.slack_user_id = body.slack_user_id?.trim() || null;
  }

  if (Object.keys(update).length === 0) {
    return NextResponse.json({ error: "Nothing to update" }, { status: 400 });
  }

  const { data, error } = await supabaseAdmin
    .from("users")
    .update(update)
    .eq("id", body.id)
    .select("id, email, name, role, is_active, slack_user_id")
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ user: data });
}
