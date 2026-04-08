-- ============================================================
-- RoyalishVeda — Supabase Schema
-- Run this in Supabase SQL Editor: Dashboard → SQL Editor → New query
--
-- Run in order — each section depends on the previous.
-- ============================================================


-- ── Extensions ────────────────────────────────────────────────────────────────

-- pgvector: required for Engagement Agent RAG memory
CREATE EXTENSION IF NOT EXISTS vector;


-- ── Table: content_briefs ─────────────────────────────────────────────────────
-- Research Agent output. One row per content opportunity identified.

CREATE TABLE IF NOT EXISTS content_briefs (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  trend_summary       TEXT NOT NULL,
  platform            TEXT NOT NULL CHECK (platform IN ('instagram', 'tiktok', 'pinterest')),
  content_type        TEXT NOT NULL DEFAULT 'video' CHECK (content_type IN ('video', 'image')),
  hook_angle          TEXT,
  keywords            TEXT[] NOT NULL DEFAULT '{}',
  competitor_insights JSONB NOT NULL DEFAULT '{}',
  priority            INTEGER NOT NULL DEFAULT 2 CHECK (priority BETWEEN 1 AND 3),
  status              TEXT NOT NULL DEFAULT 'pending'
                      CHECK (status IN ('pending', 'generating', 'done', 'failed'))
);

CREATE INDEX IF NOT EXISTS content_briefs_status_idx ON content_briefs (status);
CREATE INDEX IF NOT EXISTS content_briefs_platform_idx ON content_briefs (platform);
CREATE INDEX IF NOT EXISTS content_briefs_created_at_idx ON content_briefs (created_at DESC);


-- ── Table: assets ─────────────────────────────────────────────────────────────
-- Creative Agent output. One row per generated media asset + caption.

CREATE TABLE IF NOT EXISTS assets (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  brief_id        UUID NOT NULL REFERENCES content_briefs(id) ON DELETE CASCADE,
  asset_type      TEXT NOT NULL CHECK (asset_type IN ('video', 'image', 'caption')),
  fal_request_id  TEXT,                   -- Fal.ai async job ID (null until submitted)
  storage_url     TEXT,                   -- Final compressed asset URL (null until done)
  caption         TEXT,                   -- Generated caption text
  hashtags        TEXT[] NOT NULL DEFAULT '{}', -- Platform hashtags
  fal_model       TEXT,                   -- Fal.ai model used (e.g. kling-video/v2.1)
  image_prompt    TEXT,                   -- Prompt used for Fal.ai generation
  platform        TEXT NOT NULL,
  file_size_mb    NUMERIC(6, 2),
  status          TEXT NOT NULL DEFAULT 'pending'
                  CHECK (status IN ('pending', 'generating', 'compressing', 'ready', 'failed'))
);

CREATE INDEX IF NOT EXISTS assets_brief_id_idx ON assets (brief_id);
CREATE INDEX IF NOT EXISTS assets_status_idx ON assets (status);
CREATE INDEX IF NOT EXISTS assets_fal_request_id_idx ON assets (fal_request_id)
  WHERE fal_request_id IS NOT NULL;


-- ── Table: scheduled_posts ────────────────────────────────────────────────────
-- Scheduler Agent queue. One row per post to be published.

CREATE TABLE IF NOT EXISTS scheduled_posts (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  asset_id          UUID NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
  platform          TEXT NOT NULL,
  scheduled_at      TIMESTAMPTZ NOT NULL,
  caption           TEXT,
  hashtags          TEXT[] NOT NULL DEFAULT '{}',
  status            TEXT NOT NULL DEFAULT 'scheduled'
                    CHECK (status IN ('scheduled', 'posting', 'posted', 'failed')),
  ayrshare_post_id  TEXT,               -- Ayrshare response ID after posting
  error_message     TEXT,               -- Error details if status = 'failed'
  posted_at         TIMESTAMPTZ         -- Actual publish timestamp
);

CREATE INDEX IF NOT EXISTS scheduled_posts_status_scheduled_at_idx
  ON scheduled_posts (status, scheduled_at)
  WHERE status = 'scheduled';

CREATE INDEX IF NOT EXISTS scheduled_posts_asset_id_idx ON scheduled_posts (asset_id);


-- ── Table: brand_knowledge ────────────────────────────────────────────────────
-- Engagement Agent RAG memory. Seeded with product FAQs, brand voice, policies.

CREATE TABLE IF NOT EXISTS brand_knowledge (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  content     TEXT NOT NULL,
  embedding   VECTOR(1536),             -- text-embedding-3-small dimensions
  category    TEXT NOT NULL DEFAULT 'faq'
              CHECK (category IN ('faq', 'product', 'brand_voice', 'policy', 'ingredient')),
  source      TEXT                      -- e.g. 'manual', 'shopify_product', 'support_ticket'
);

-- IVFFlat index for fast approximate nearest-neighbor search
-- NOTE: Only create this AFTER seeding with at least 100 rows for good clusters
CREATE INDEX IF NOT EXISTS brand_knowledge_embedding_idx
  ON brand_knowledge USING ivfflat (embedding vector_cosine_ops)
  WITH (lists = 100);


-- ── RPC: match_brand_knowledge ────────────────────────────────────────────────
-- Called by Engagement Agent for semantic search over brand knowledge.

CREATE OR REPLACE FUNCTION match_brand_knowledge(
  query_embedding  VECTOR(1536),
  match_threshold  FLOAT DEFAULT 0.78,
  match_count      INT DEFAULT 5
)
RETURNS TABLE (
  id          UUID,
  content     TEXT,
  category    TEXT,
  similarity  FLOAT
)
LANGUAGE plpgsql
AS $$
BEGIN
  RETURN QUERY
  SELECT
    bk.id,
    bk.content,
    bk.category,
    1 - (bk.embedding <=> query_embedding) AS similarity
  FROM brand_knowledge bk
  WHERE 1 - (bk.embedding <=> query_embedding) > match_threshold
  ORDER BY bk.embedding <=> query_embedding
  LIMIT match_count;
END;
$$;


-- ── Seed: brand_knowledge ─────────────────────────────────────────────────────
-- Initial FAQs and brand knowledge. Embeddings filled in by seed script.
-- Run agents/seed-knowledge.js after applying this schema.

INSERT INTO brand_knowledge (content, category, source) VALUES

-- Product facts
('RoyalishVeda Pure Shilajit Resin is sourced from high-altitude Himalayan rock formations at elevations above 16,000 feet, where mineral-rich exudate accumulates over centuries. Each batch undergoes Shodhana purification — a traditional Ayurvedic detoxification process that removes heavy metals and impurities.',
 'product', 'manual'),

('RoyalishVeda is manufactured in-house through Herbalfarm, our own Ayurvedic manufacturing facility. We do not source and rebrand — this is rare in the supplement industry and ensures full traceability and quality control at every step.',
 'product', 'manual'),

('Our Shilajit contains a natural fulvic acid complex with over 85 ionic trace minerals. Fulvic acid acts as a carrier molecule, enhancing the bioavailability of nutrients and supporting mitochondrial ATP production.',
 'ingredient', 'manual'),

('Recommended dosage for Pure Shilajit Resin: a pea-sized amount (approximately 300–500mg) dissolved in warm (not hot) water, milk, or herbal tea, taken once daily in the morning on an empty stomach. Do not exceed the recommended dose.',
 'product', 'manual'),

('Our Shilajit Honey Sticks combine pure Himalayan Shilajit resin with raw wildflower honey for convenient on-the-go use. Each stick contains a precise measured dose — no messy scooping required.',
 'product', 'manual'),

('Every batch of RoyalishVeda Shilajit is third-party tested and comes with a Certificate of Analysis (COA) verifiable on our website. We test for heavy metals, microbial contamination, and fulvic acid content.',
 'product', 'manual'),

-- FAQs
('Q: Is Shilajit safe to take every day? A: Yes, daily use is traditional in Ayurveda and supported by modern research when taken at recommended doses. We recommend a 2-month on, 2-week off cycling protocol for best results.',
 'faq', 'manual'),

('Q: Can women take Shilajit? A: Absolutely. Shilajit benefits both men and women — supporting energy, cognitive function, and mineral replenishment. Avoid during pregnancy or breastfeeding without consulting a healthcare provider.',
 'faq', 'manual'),

('Q: How long until I feel results from Shilajit? A: Most users report noticeable energy and focus improvements within 2–4 weeks of consistent daily use. Maximum benefits are typically seen after 6–8 weeks.',
 'faq', 'manual'),

('Q: How do I know my Shilajit is authentic and not fake? A: Authentic Shilajit dissolves completely in warm water without leaving residue. It should have a distinctive earthy, slightly bitter smell. RoyalishVeda provides a COA for every batch.',
 'faq', 'manual'),

('Q: Can I mix Shilajit with coffee or hot tea? A: We recommend warm (not boiling) water or milk. Very high temperatures can degrade some bioactive compounds. Below 60°C / 140°F is ideal.',
 'faq', 'manual'),

-- Brand voice and policies
('RoyalishVeda brand voice: Premium yet approachable. Scientifically credible without being clinical. Calm, wise, rooted in Ayurvedic tradition. We speak like a knowledgeable friend — never salesy, never defensive, always genuinely helpful.',
 'brand_voice', 'manual'),

('RoyalishVeda shipping policy: Orders ship within 1–2 business days. Standard US shipping is 3–5 business days. Expedited 2-day shipping available at checkout. Free shipping on orders over $50.',
 'policy', 'manual'),

('RoyalishVeda return policy: 30-day satisfaction guarantee. If you are not completely satisfied, contact us for a full refund — no questions asked. We stand behind the quality of every product.',
 'policy', 'manual')

ON CONFLICT DO NOTHING;


-- ── View: pipeline_summary ────────────────────────────────────────────────────
-- Quick dashboard view of the content pipeline status.

CREATE OR REPLACE VIEW pipeline_summary AS
SELECT
  (SELECT COUNT(*) FROM content_briefs WHERE status = 'pending')    AS briefs_pending,
  (SELECT COUNT(*) FROM content_briefs WHERE status = 'generating') AS briefs_generating,
  (SELECT COUNT(*) FROM content_briefs WHERE status = 'done')       AS briefs_done,
  (SELECT COUNT(*) FROM content_briefs WHERE status = 'failed')     AS briefs_failed,
  (SELECT COUNT(*) FROM assets WHERE status = 'ready')              AS assets_ready,
  (SELECT COUNT(*) FROM assets WHERE status = 'generating')         AS assets_generating,
  (SELECT COUNT(*) FROM scheduled_posts WHERE status = 'scheduled') AS posts_scheduled,
  (SELECT COUNT(*) FROM scheduled_posts
    WHERE status = 'posted'
    AND posted_at >= CURRENT_DATE)                                   AS posts_today,
  NOW() AS as_of;
