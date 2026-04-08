-- ============================================================
-- RoyalishVeda — Users / Team Management Table
-- Architecture v3.1, Appendix K
--
-- Run this in Supabase SQL Editor (Dashboard -> SQL Editor -> New query)
-- ============================================================

-- 1. Create the users table
CREATE TABLE IF NOT EXISTS public.users (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email           text NOT NULL UNIQUE,
  name            text,
  role            text NOT NULL DEFAULT 'viewer'
                    CHECK (role IN ('owner', 'admin', 'approver', 'viewer')),
  is_active       boolean NOT NULL DEFAULT true,
  slack_user_id   text,
  last_login_at   timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);

-- 2. Auto-update updated_at on any row change
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS users_set_updated_at ON public.users;
CREATE TRIGGER users_set_updated_at
  BEFORE UPDATE ON public.users
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 3. Row-Level Security
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;

-- Service-role (server-side API) can do everything
CREATE POLICY "service_role_all" ON public.users
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

-- Authenticated users can read their own row (needed by NextAuth callback)
CREATE POLICY "auth_users_read_own" ON public.users
  FOR SELECT
  TO authenticated
  USING (email = auth.jwt() ->> 'email');

-- 4. Seed the owner account
INSERT INTO public.users (email, name, role, is_active)
VALUES ('sunny@spunkads.com', 'Sunny Singh', 'owner', true)
ON CONFLICT (email) DO UPDATE
  SET role = 'owner', is_active = true, name = EXCLUDED.name;

-- 5. Index for fast email lookups (NextAuth uses this on every sign-in)
CREATE INDEX IF NOT EXISTS users_email_idx ON public.users (email);

COMMENT ON TABLE public.users IS
  'RoyalishVeda team members. Roles: owner > admin > approver > viewer. '
  'Managed via /settings/team. Role is injected into NextAuth JWT on sign-in.';
