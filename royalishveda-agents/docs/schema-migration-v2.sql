-- RoyalishVeda Schema Migration v2 — Competitor Intelligence + Platform Expansion
-- Run this in Supabase SQL Editor

-- ─── Competitors Table ────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS competitors (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  niche text DEFAULT 'shilajit',
  active boolean DEFAULT true,
  instagram_handle text,
  tiktok_handle text,
  pinterest_handle text,
  facebook_page_id text,        -- Meta page ID for Ads Library API
  facebook_page_slug text,      -- e.g. "betteraltusa" for profile scraping
  youtube_channel text,         -- e.g. "@betteraltusa"
  facebook_ads_library_url text,-- full URL pasted from Ads Library
  notes text,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

-- Seed with BetterAlt from the analysis report
INSERT INTO competitors (name, niche, instagram_handle, tiktok_handle, facebook_page_slug, notes)
VALUES (
  'BetterAlt USA', 'shilajit', 'thebetteralt', '@thebetteralt', 'betteraltusa',
  'Main rival. 12K IG followers, 0.2% engagement. Targets women. GNC/Vitamin Shoppe retail. Heavy discounting (20-60% off). No manufacturing proof. Weakness: zero male targeting, no lab transparency.'
) ON CONFLICT DO NOTHING;

-- ─── Competitor Intel Table ───────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS competitor_intel (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  competitor_id uuid REFERENCES competitors(id) ON DELETE CASCADE,
  platform text NOT NULL CHECK (platform IN ('instagram','tiktok','pinterest','facebook_ads','facebook','youtube')),
  scraped_at timestamptz DEFAULT now(),
  top_posts jsonb DEFAULT '[]'::jsonb,
  ad_creatives jsonb DEFAULT '[]'::jsonb,
  engagement_signals jsonb DEFAULT '{}'::jsonb,
  ai_insights text,
  raw_data jsonb DEFAULT '{}'::jsonb,
  created_at timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_competitor_intel_lookup
  ON competitor_intel(competitor_id, platform, scraped_at DESC);

-- ─── Update content_briefs: add facebook + youtube platforms ─────────────────

-- Add facebook and youtube to the platform check constraint if it exists
-- (Supabase may not have a check constraint — this is safe to run either way)
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'content_briefs' AND column_name = 'platform'
  ) THEN
    -- Add pillar column if not exists
    IF NOT EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_name = 'content_briefs' AND column_name = 'pillar'
    ) THEN
      ALTER TABLE content_briefs ADD COLUMN pillar text;
    END IF;

    -- Add scheduled_for column if not exists
    IF NOT EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_name = 'content_briefs' AND column_name = 'scheduled_for'
    ) THEN
      ALTER TABLE content_briefs ADD COLUMN scheduled_for timestamptz;
    END IF;

    -- Add competitor_insights column if not exists
    IF NOT EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_name = 'content_briefs' AND column_name = 'competitor_insights'
    ) THEN
      ALTER TABLE content_briefs ADD COLUMN competitor_insights jsonb DEFAULT '{}'::jsonb;
    END IF;
  END IF;
END $$;

-- ─── Enable RLS (Row Level Security) — allow service role full access ─────────

ALTER TABLE competitors ENABLE ROW LEVEL SECURITY;
ALTER TABLE competitor_intel ENABLE ROW LEVEL SECURITY;

-- Service role bypass (used by Cloud Run agents)
CREATE POLICY "service_role_all_competitors" ON competitors
  FOR ALL TO service_role USING (true) WITH CHECK (true);

CREATE POLICY "service_role_all_competitor_intel" ON competitor_intel
  FOR ALL TO service_role USING (true) WITH CHECK (true);

-- Anon read for dashboard (public data)
CREATE POLICY "anon_read_competitors" ON competitors
  FOR SELECT TO anon USING (true);

CREATE POLICY "anon_read_competitor_intel" ON competitor_intel
  FOR SELECT TO anon USING (true);
