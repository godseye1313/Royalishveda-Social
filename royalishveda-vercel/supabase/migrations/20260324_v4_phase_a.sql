-- ============================================================================
-- RoyalishVeda v4.0 — Phase A Migration
-- Run: paste into Supabase SQL Editor → Run
-- Date: 2026-03-24
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 0. Enable extensions (idempotent)
-- ----------------------------------------------------------------------------
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS vector;

-- ----------------------------------------------------------------------------
-- 1. Add v4.0 columns to existing `assets` table
-- ----------------------------------------------------------------------------
ALTER TABLE assets
  ADD COLUMN IF NOT EXISTS approval_status   TEXT    NOT NULL DEFAULT 'pending'
    CHECK (approval_status IN ('pending','approved','rejected','auto_approved')),
  ADD COLUMN IF NOT EXISTS reflection_scores JSONB,
  ADD COLUMN IF NOT EXISTS caption_embedding vector(1536),
  ADD COLUMN IF NOT EXISTS guardrail_passed  BOOLEAN,
  ADD COLUMN IF NOT EXISTS variant           TEXT    NOT NULL DEFAULT 'A'
    CHECK (variant IN ('A','B')),
  ADD COLUMN IF NOT EXISTS ab_test_id        UUID;

-- Index for fast approval queue queries
CREATE INDEX IF NOT EXISTS assets_approval_status_idx
  ON assets (approval_status, created_at DESC);

-- pgvector index for deduplication similarity search (Phase B)
CREATE INDEX IF NOT EXISTS assets_caption_embedding_idx
  ON assets USING ivfflat (caption_embedding vector_cosine_ops)
  WITH (lists = 50);

-- ----------------------------------------------------------------------------
-- 2. Add v4.0 columns to existing `scheduled_posts` table
-- ----------------------------------------------------------------------------
ALTER TABLE scheduled_posts
  ADD COLUMN IF NOT EXISTS variant    TEXT DEFAULT 'A'
    CHECK (variant IN ('A','B')),
  ADD COLUMN IF NOT EXISTS ab_test_id UUID;

-- ----------------------------------------------------------------------------
-- 3. Create `approval_queue` table (HITL gate)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS approval_queue (
  id               UUID        PRIMARY KEY DEFAULT uuid_generate_v4(),
  asset_id         UUID        NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
  brief_id         UUID        REFERENCES content_briefs(id) ON DELETE SET NULL,
  platform         TEXT        NOT NULL
    CHECK (platform IN ('instagram','tiktok','pinterest')),
  caption          TEXT        NOT NULL,
  media_url        TEXT        NOT NULL,
  thumbnail_url    TEXT,
  reflection_scores JSONB,
  scheduled_at     TIMESTAMPTZ,
  status           TEXT        NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','approved','rejected','auto_approved')),
  reviewer_email   TEXT,
  reviewed_at      TIMESTAMPTZ,
  slack_message_ts TEXT,         -- Slack message ID for update-in-place
  rejection_reason TEXT,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Index for dashboard: latest pending first
CREATE INDEX IF NOT EXISTS approval_queue_status_idx
  ON approval_queue (status, created_at DESC);

-- RLS policies
ALTER TABLE approval_queue ENABLE ROW LEVEL SECURITY;

CREATE POLICY IF NOT EXISTS "service_role_all_approval_queue"
  ON approval_queue FOR ALL
  USING (auth.role() = 'service_role');

CREATE POLICY IF NOT EXISTS "auth_read_own_approval_queue"
  ON approval_queue FOR SELECT
  USING (auth.role() = 'authenticated');

-- ----------------------------------------------------------------------------
-- 4. Create `agent_events` table (immutable audit trail)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS agent_events (
  id           UUID        PRIMARY KEY DEFAULT uuid_generate_v4(),
  agent_name   TEXT        NOT NULL
    CHECK (agent_name IN ('scout','priya','dispatch','nadia','karma')),
  event_type   TEXT        NOT NULL,
  payload      JSONB,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Partition-friendly index
CREATE INDEX IF NOT EXISTS agent_events_agent_name_idx
  ON agent_events (agent_name, created_at DESC);

CREATE INDEX IF NOT EXISTS agent_events_event_type_idx
  ON agent_events (event_type, created_at DESC);

-- Append-only: no updates or deletes via authenticated role
ALTER TABLE agent_events ENABLE ROW LEVEL SECURITY;

CREATE POLICY IF NOT EXISTS "service_role_insert_agent_events"
  ON agent_events FOR INSERT
  USING (auth.role() = 'service_role');

CREATE POLICY IF NOT EXISTS "auth_read_agent_events"
  ON agent_events FOR SELECT
  USING (auth.role() = 'authenticated');

-- ----------------------------------------------------------------------------
-- 5. Create `performance_log` table (raw Ayrshare analytics — Karma Agent)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS performance_log (
  id               UUID        PRIMARY KEY DEFAULT uuid_generate_v4(),
  post_id          TEXT        NOT NULL,   -- Ayrshare post ID
  platform         TEXT        NOT NULL
    CHECK (platform IN ('instagram','tiktok','pinterest')),
  asset_id         UUID        REFERENCES assets(id) ON DELETE SET NULL,
  likes            INT         NOT NULL DEFAULT 0,
  comments         INT         NOT NULL DEFAULT 0,
  shares           INT         NOT NULL DEFAULT 0,
  saves            INT         NOT NULL DEFAULT 0,
  reach            INT         NOT NULL DEFAULT 0,
  engagement_rate  NUMERIC(6,4),
  recorded_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS performance_log_post_platform_idx
  ON performance_log (post_id, platform);

CREATE INDEX IF NOT EXISTS performance_log_recorded_at_idx
  ON performance_log (recorded_at DESC);

ALTER TABLE performance_log ENABLE ROW LEVEL SECURITY;

CREATE POLICY IF NOT EXISTS "service_role_all_performance_log"
  ON performance_log FOR ALL
  USING (auth.role() = 'service_role');

CREATE POLICY IF NOT EXISTS "auth_read_performance_log"
  ON performance_log FOR SELECT
  USING (auth.role() = 'authenticated');

-- ----------------------------------------------------------------------------
-- 6. Create `performance_signals` table (distilled Karma output → feeds Scout)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS performance_signals (
  id                     UUID        PRIMARY KEY DEFAULT uuid_generate_v4(),
  signal_date            DATE        NOT NULL UNIQUE,
  top_hook_patterns      TEXT[]      NOT NULL DEFAULT '{}',
  top_formats            TEXT[]      NOT NULL DEFAULT '{}',
  winning_platforms      TEXT[]      NOT NULL DEFAULT '{}',
  avoid_patterns         TEXT[]      NOT NULL DEFAULT '{}',
  daily_winner_post_id   TEXT,
  brief_suggestions      TEXT[]      NOT NULL DEFAULT '{}',
  raw_summary            JSONB,
  created_at             TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS performance_signals_date_idx
  ON performance_signals (signal_date DESC);

ALTER TABLE performance_signals ENABLE ROW LEVEL SECURITY;

CREATE POLICY IF NOT EXISTS "service_role_all_performance_signals"
  ON performance_signals FOR ALL
  USING (auth.role() = 'service_role');

CREATE POLICY IF NOT EXISTS "auth_read_performance_signals"
  ON performance_signals FOR SELECT
  USING (auth.role() = 'authenticated');

-- ----------------------------------------------------------------------------
-- 7. Create `model_health` table (multi-model fallback tracker)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS model_health (
  model_id              TEXT        PRIMARY KEY,
  last_success          TIMESTAMPTZ,
  last_failure          TIMESTAMPTZ,
  last_error            TEXT,
  consecutive_failures  INT         NOT NULL DEFAULT 0,
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE model_health ENABLE ROW LEVEL SECURITY;

CREATE POLICY IF NOT EXISTS "service_role_all_model_health"
  ON model_health FOR ALL
  USING (auth.role() = 'service_role');

CREATE POLICY IF NOT EXISTS "auth_read_model_health"
  ON model_health FOR SELECT
  USING (auth.role() = 'authenticated');

-- Seed known models so dashboard can show them even before first use
INSERT INTO model_health (model_id, consecutive_failures)
VALUES
  ('fal-ai/kling-video/v2.1',      0),
  ('fal-ai/veo3',                  0),
  ('fal-ai/flux-pro/v1.1-ultra',   0),
  ('runway-gen4',                  0),
  ('dall-e-3',                     0),
  ('ideogram-3',                   0),
  ('gemini-1.5-pro',               0),
  ('claude-sonnet-4',              0),
  ('gpt-4o',                       0),
  ('claude-haiku',                 0),
  ('gemini-flash-2.0',             0),
  ('gpt-4o-mini',                  0),
  ('text-embedding-3-small',       0),
  ('gemini-embedding-001',         0),
  ('static-ken-burns',             0)
ON CONFLICT (model_id) DO NOTHING;

-- ----------------------------------------------------------------------------
-- Done
-- ----------------------------------------------------------------------------
-- Tables created / altered:
--   assets                  (+ approval_status, reflection_scores, caption_embedding, guardrail_passed, variant, ab_test_id)
--   scheduled_posts         (+ variant, ab_test_id)
--   approval_queue          (NEW)
--   agent_events            (NEW)
--   performance_log         (NEW)
--   performance_signals     (NEW)
--   model_health            (NEW)
-- ============================================================================
