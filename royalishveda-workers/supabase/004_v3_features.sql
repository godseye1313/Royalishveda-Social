-- ================================================================
-- Migration: 004_v3_features.sql
-- RoyalishVeda v3.1 — Run in Supabase SQL Editor
-- NOTE: post_analytics already exists (original schema).
--       Using ALTER TABLE to add missing v3.1 columns.
-- ================================================================

-- 1. Modify existing tables

ALTER TABLE content_briefs ADD COLUMN IF NOT EXISTS competitor_context jsonb;
ALTER TABLE content_briefs ADD COLUMN IF NOT EXISTS ab_media_enabled boolean DEFAULT false;

ALTER TABLE assets ADD COLUMN IF NOT EXISTS experiment_group_id uuid;

CREATE INDEX IF NOT EXISTS idx_assets_experiment_group ON assets(experiment_group_id);

-- 2. competitor_profiles

CREATE TABLE IF NOT EXISTS competitor_profiles (
  id                uuid          DEFAULT gen_random_uuid() PRIMARY KEY,
  name              text          NOT NULL,
  instagram_handle  text          NOT NULL UNIQUE,
  website_url       text,
  focus_keywords    text[]        DEFAULT '{}',
  is_active         boolean       DEFAULT true,
  last_scraped_at   timestamptz,
  created_at        timestamptz   DEFAULT now()
);

-- 3. experiments

CREATE TABLE IF NOT EXISTS experiments (
  id                    uuid        DEFAULT gen_random_uuid() PRIMARY KEY,
  experiment_group_id   uuid        NOT NULL,
  brief_id              uuid        REFERENCES content_briefs(id),
  variant_a_asset_id    uuid        REFERENCES assets(id),
  variant_b_asset_id    uuid        REFERENCES assets(id),
  winner                text        CHECK (winner IN ('a', 'b')),
  winner_reason         text,
  decided_by            text,
  decided_at            timestamptz,
  variant_a_engagement  jsonb,
  variant_b_engagement  jsonb,
  created_at            timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_experiments_group ON experiments(experiment_group_id);

-- 4. post_analytics — table already exists in original schema
--    Adding missing v3.1 columns via ALTER TABLE

ALTER TABLE post_analytics ADD COLUMN IF NOT EXISTS likes           integer DEFAULT 0;
ALTER TABLE post_analytics ADD COLUMN IF NOT EXISTS comments        integer DEFAULT 0;
ALTER TABLE post_analytics ADD COLUMN IF NOT EXISTS profile_visits  integer DEFAULT 0;

-- Unique index: one analytics row per post per day
-- Uses existing 'date' column (date type — IMMUTABLE-safe, no expression cast needed)
CREATE UNIQUE INDEX IF NOT EXISTS idx_post_analytics_post_date
  ON post_analytics (scheduled_post_id, date);

CREATE INDEX IF NOT EXISTS idx_post_analytics_post ON post_analytics(scheduled_post_id);

-- 5. analytics_insights

CREATE TABLE IF NOT EXISTS analytics_insights (
  id                uuid        DEFAULT gen_random_uuid() PRIMARY KEY,
  insight_type      text        NOT NULL,
  period_start      date        NOT NULL,
  period_end        date        NOT NULL,
  insights_json     jsonb,
  research_weights  jsonb,
  created_at        timestamptz DEFAULT now()
);

-- 6. failed_jobs (dead-letter queue)

CREATE TABLE IF NOT EXISTS failed_jobs (
  id             uuid        DEFAULT gen_random_uuid() PRIMARY KEY,
  agent          text        NOT NULL,
  payload        jsonb,
  error_message  text,
  retry_count    integer     DEFAULT 0,
  failed_at      timestamptz DEFAULT now(),
  resolved       boolean     DEFAULT false,
  resolved_at    timestamptz
);

-- 7. users (team management + approval cascade)

CREATE TABLE IF NOT EXISTS users (
  id                  uuid        DEFAULT gen_random_uuid() PRIMARY KEY,
  email               text        NOT NULL UNIQUE,
  name                text,
  avatar_url          text,
  role                text        NOT NULL DEFAULT 'viewer'
                                  CHECK (role IN ('owner', 'admin', 'approver', 'viewer')),
  slack_user_id       text,
  is_primary_approver boolean     DEFAULT false,
  is_active           boolean     DEFAULT true,
  last_login_at       timestamptz,
  created_at          timestamptz DEFAULT now(),
  invited_by          uuid        REFERENCES users(id)
);

CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);

-- Seed owner
INSERT INTO users (email, name, role, is_primary_approver, is_active)
VALUES ('rohit@royalishveda.com', 'Rohit', 'owner', true, true)
ON CONFLICT (email) DO NOTHING;

-- 8. Approval cascade columns on scheduled_posts

ALTER TABLE scheduled_posts ADD COLUMN IF NOT EXISTS
  approval_window text DEFAULT 'primary'
  CHECK (approval_window IN ('primary', 'team', 'auto'));

ALTER TABLE scheduled_posts ADD COLUMN IF NOT EXISTS
  approval_escalate_at timestamptz;

-- 9. Enable RLS

ALTER TABLE competitor_profiles   ENABLE ROW LEVEL SECURITY;
ALTER TABLE experiments            ENABLE ROW LEVEL SECURITY;
ALTER TABLE post_analytics         ENABLE ROW LEVEL SECURITY;
ALTER TABLE analytics_insights     ENABLE ROW LEVEL SECURITY;
ALTER TABLE failed_jobs            ENABLE ROW LEVEL SECURITY;
ALTER TABLE users                  ENABLE ROW LEVEL SECURITY;

-- RLS Policies (anon read for dashboard display)

DROP POLICY IF EXISTS "anon_read_competitors" ON competitor_profiles;
CREATE POLICY "anon_read_competitors" ON competitor_profiles
  FOR SELECT USING (true);

DROP POLICY IF EXISTS "anon_read_experiments" ON experiments;
CREATE POLICY "anon_read_experiments" ON experiments
  FOR SELECT USING (true);

DROP POLICY IF EXISTS "anon_read_analytics" ON post_analytics;
CREATE POLICY "anon_read_analytics" ON post_analytics
  FOR SELECT USING (true);

DROP POLICY IF EXISTS "anon_read_insights" ON analytics_insights;
CREATE POLICY "anon_read_insights" ON analytics_insights
  FOR SELECT USING (true);

DROP POLICY IF EXISTS "anon_read_users" ON users;
CREATE POLICY "anon_read_users" ON users
  FOR SELECT USING (true);

-- failed_jobs: NO anon access (service_role only via agents)
-- No policy = blocked by default with RLS enabled

-- ================================================================
-- Done. Verify with:
-- SELECT table_name FROM information_schema.tables
-- WHERE table_schema = 'public' ORDER BY table_name;
-- ================================================================
