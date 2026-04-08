-- ============================================================
-- Migration 003 — Manager Agent Approval Flow
-- Run this in Supabase SQL Editor → New Query
-- ============================================================

-- 1. Extend scheduled_posts with approval columns
ALTER TABLE scheduled_posts
  ADD COLUMN IF NOT EXISTS approval_status TEXT NOT NULL DEFAULT 'pending_review'
    CHECK (approval_status IN ('pending_review', 'approved', 'rejected')),
  ADD COLUMN IF NOT EXISTS slack_message_ts  TEXT,    -- Slack msg timestamp (for updates)
  ADD COLUMN IF NOT EXISTS slack_channel_id  TEXT,    -- Slack channel ID
  ADD COLUMN IF NOT EXISTS rejection_reason  TEXT,    -- Optional note from reviewer
  ADD COLUMN IF NOT EXISTS approved_by       TEXT,    -- Slack user who approved
  ADD COLUMN IF NOT EXISTS reviewed_at       TIMESTAMPTZ; -- When the decision was made

-- 2. Update the status CHECK to include 'pending_approval'
--    (pending_review = waiting for Slack approval, approved = ready for posting)
ALTER TABLE scheduled_posts
  DROP CONSTRAINT IF EXISTS scheduled_posts_status_check;

ALTER TABLE scheduled_posts
  ADD CONSTRAINT scheduled_posts_status_check
    CHECK (status IN ('pending_approval', 'scheduled', 'posting', 'posted', 'failed', 'rejected'));

-- 3. Index to quickly find posts awaiting approval
CREATE INDEX IF NOT EXISTS scheduled_posts_approval_idx
  ON scheduled_posts (approval_status)
  WHERE approval_status = 'pending_review';

-- 4. Update the dashboard view to reflect new status
DROP VIEW IF EXISTS dashboard_summary;

CREATE OR REPLACE VIEW dashboard_summary AS
SELECT
  (SELECT COUNT(*) FROM content_briefs WHERE status = 'pending')     AS briefs_pending,
  (SELECT COUNT(*) FROM content_briefs WHERE status = 'generating')  AS briefs_generating,
  (SELECT COUNT(*) FROM content_briefs WHERE status = 'done')        AS briefs_done,
  (SELECT COUNT(*) FROM content_briefs WHERE status = 'failed')      AS briefs_failed,
  (SELECT COUNT(*) FROM assets)                                       AS assets_total,
  (SELECT COUNT(*) FROM assets WHERE created_at >= NOW() - INTERVAL '24 hours') AS assets_last_24h,
  (SELECT COUNT(*) FROM scheduled_posts WHERE status = 'pending_approval') AS posts_pending_approval,
  (SELECT COUNT(*) FROM scheduled_posts WHERE status = 'scheduled')  AS posts_scheduled,
  (SELECT COUNT(*) FROM scheduled_posts WHERE status = 'posted'
    AND posted_at >= CURRENT_DATE)                                    AS posts_today,
  NOW() AS as_of;
