# RoyalishVeda — Agentic Social Media System
## Tech Build Plan & Status Tracker
**Version 1.2 — Updated: 20 March 2026**
**Build Status: 🟡 Infrastructure Partially Started**

---

## Tool Roles — Confirmed

| Tool | Role | What It Does |
|---|---|---|
| **Ayrshare** | Posting layer | Publish posts + replies to Instagram, TikTok, Pinterest, Facebook |
| **Windsor.ai** | Analytics layer | Pull performance data (impressions, reach, engagement) back into Supabase |

> Windsor.ai is a **read-only** analytics connector — it aggregates data from 300+ platforms but **cannot publish content**. Ayrshare handles all publishing. Windsor.ai handles all performance tracking.

---

## Windsor.ai API — How We Use It

Windsor.ai's API pulls marketing performance data via:
```
GET https://connectors.windsor.ai/{connector}?api_key=API_KEY&fields=field1,field2,...
```

Connectors relevant to RoyalishVeda:

| Connector | Fields We Pull |
|---|---|
| `instagram` | date, impressions, reach, engagement_rate, saves, profile_views |
| `tiktok` | date, views, likes, shares, comments, engagement_rate |
| `pinterest` | date, impressions, clicks, saves, engagement_rate |
| `facebook` | date, reach, impressions, clicks, spend (for paid posts) |
| `shopify` | date, orders, revenue, sessions (cross-reference social traffic) |

Example query — pull last 30 days of Instagram performance:
```typescript
const metrics = await fetch(
  `https://connectors.windsor.ai/instagram?api_key=${WINDSOR_API_KEY}&fields=date,impressions,reach,engagement_rate,saves&date_preset=last_30d`
).then(r => r.json());
```

---

## Current Setup Status

| Service | Status | Notes |
|---|---|---|
| Supabase | ✅ Account created | Schema not run yet — run SQL below |
| Windsor.ai | ✅ Account created | Analytics only — get API key from account settings |
| Apify | ✅ Account created | Reddit + TikTok scraping ready |
| Ayrshare | 🔴 Not yet | Social posting API — ayrshare.com (~$29/mo Business) |
| Fal.ai | 🔴 Not yet | AI media generation — fal.ai |
| Google Cloud Run | 🔴 Not yet | Agent worker containers |
| Upstash QStash | 🔴 Not yet | Message queue — upstash.com |
| Vercel | 🔴 Not yet | Next.js dashboard + cron triggers |
| Anthropic API | 🔴 Not yet | Claude — Research Agent — console.anthropic.com |
| Gemini API | 🔴 Not yet | Creative Agent — aistudio.google.com |

---

## System Architecture

```
[Layer 1: Next.js 15 / Vercel Pro]          ← Dashboard + Cron triggers
        ↓ Fire-and-forget jobs
[Layer 2: Upstash QStash]                   ← Async message queue
        ↓ Hands off long-running work
[Layer 3: Google Cloud Run (Node.js)]        ← 4 Agent Workers (60 min timeout)
        ↕ State & memory
[Supabase: PostgreSQL + pgvector]
        ↕ AI media generation
[Fal.ai: Kling 3.0 / Veo 3.1 / Flux 1.1]
        ↕ Publishing                        ↕ Analytics
[Ayrshare API]                          [Windsor.ai API]
  Post to Instagram, TikTok,              Pull impressions, reach,
  Pinterest, Facebook                     engagement → Supabase
```

---

## The 4-Agent Workforce

| Agent | Trigger | Core Tech | Output |
|---|---|---|---|
| **1. Research Agent** | Vercel cron every 6h | Apify + Claude API | `content_briefs` rows |
| **2. Creative Agent** | New `content_briefs` row | Gemini + Fal.ai | `assets` rows |
| **3. Scheduler Agent** | Content calendar | Ayrshare Publishing API | Posts go live |
| **4. Engagement Agent** | Incoming comment/DM | RAG + Gemini + Ayrshare | Brand-voice replies |
| **Analytics (Phase 5)** | Daily cron | Windsor.ai Data API | `post_analytics` rows |

---

## Build Phases — Master Roadmap

---

### PHASE 0 — Infrastructure Setup

| Task | Status | Notes |
|---|---|---|
| Supabase project created | ✅ Done | Get URL + service role key: Settings → API |
| Run database schema | 🔴 TODO | Run SQL from bottom of this doc in Supabase SQL Editor |
| Enable pgvector extension | 🔴 TODO | `CREATE EXTENSION IF NOT EXISTS vector;` |
| Windsor.ai account created | ✅ Done | Get API key from account settings |
| Apify account created | ✅ Done | Get token: Apify → Settings → Integrations |
| Create Ayrshare account | 🔴 TODO | ayrshare.com — Business plan ~$29/mo |
| Create Fal.ai account | 🔴 TODO | fal.ai — fund ~$20 to start |
| Get Anthropic API key | 🔴 TODO | console.anthropic.com |
| Get Gemini API key | 🔴 TODO | aistudio.google.com |
| Create Google Cloud project | 🔴 TODO | Enable Cloud Run + Container Registry APIs |
| Set up Upstash QStash | 🔴 TODO | upstash.com — copy QSTASH_TOKEN + signing keys |
| Create Vercel project (Next.js 15) | 🔴 TODO | Link to GitHub repo |
| Set up GitHub repo + monorepo | 🔴 TODO | `/apps/web` + `/apps/workers` |

---

### PHASE 1 — Research Agent ⬅ BUILD NEXT

**Architecture:**
```
Vercel Cron (every 6h)
  → POST /api/trigger-research (Next.js)
  → QStash publishJSON → Cloud Run /agents/research
  → Apify: scrape Reddit (r/Supplements, r/Ayurveda, r/Biohackers) + TikTok trending
  → Claude API: analyze data → extract 3 content briefs (structured JSON)
  → Supabase: INSERT into content_briefs (status: 'pending')
```

**Data Sources:**

| Source | Apify Actor | Targets |
|---|---|---|
| Reddit | `trudax/reddit-scraper` | r/Supplements, r/Ayurveda, r/Biohackers, r/MensHealth |
| TikTok | `clockworks/tiktok-scraper` | #shilajit, #ayurveda, #naturalenergy, #himalayan |
| Competitor | TikTok scraper | @betteraltusa content |

**Build Tasks:**

| # | Task | File | Status |
|---|---|---|---|
| 1 | Express server entry point | `workers/server.js` | 🔴 TODO |
| 2 | Research Agent module | `workers/agents/research.ts` | 🔴 TODO |
| 3 | Apify Reddit scraper | `workers/agents/research.ts` | 🔴 TODO |
| 4 | Apify TikTok scraper | `workers/agents/research.ts` | 🔴 TODO |
| 5 | Claude analysis prompt (brief extraction) | `workers/agents/research.ts` | 🔴 TODO |
| 6 | Supabase write (`content_briefs` INSERT) | `workers/agents/research.ts` | 🔴 TODO |
| 7 | Vercel trigger endpoint | `web/app/api/trigger-research/route.ts` | 🔴 TODO |
| 8 | QStash dispatch logic | `web/lib/qstash.ts` | 🔴 TODO |
| 9 | Vercel cron config | `web/vercel.json` | 🔴 TODO |
| 10 | Dockerfile for Cloud Run | `workers/Dockerfile` | 🔴 TODO |
| 11 | `.env.example` | `.env.example` | 🔴 TODO |
| 12 | Local dry-run test | Manual | 🔴 TODO |
| 13 | Deploy to Cloud Run | `gcloud` CLI | 🔴 TODO |
| 14 | Verify: cron → briefs in Supabase | Supabase Table Editor | 🔴 TODO |

**Estimated build time: 3–4 hours | Cost per run: ~$0.10–0.20**

---

### PHASE 2 — Creative Agent

**Architecture:**
```
Supabase webhook (new content_briefs row, status='pending')
  → QStash → Cloud Run /agents/creative
  → LangGraph state machine:
      [fetch_brief] → [generate_copy (Gemini)]
      → [generate_image_prompt (Gemini)] → [route_model]
      → [create_asset_record] → [submit_fal_job (async)]
  → Container scales to ZERO while Fal.ai generates (60–240s)
  → Fal.ai POSTs to /webhooks/fal-complete
  → ffmpeg compress → Supabase Storage → UPDATE assets status='ready'
```

**Build Tasks:**

| # | Task | File | Status |
|---|---|---|---|
| 1 | LangGraph state machine | `workers/agents/creative.ts` | 🔴 TODO |
| 2 | Gemini caption generation node | `workers/agents/creative.ts` | 🔴 TODO |
| 3 | Gemini image prompt node | `workers/agents/creative.ts` | 🔴 TODO |
| 4 | Model router (Kling / Veo / Flux) | `workers/lib/modelRouter.ts` | 🔴 TODO |
| 5 | Fal.ai async job submission | `workers/lib/falClient.ts` | 🔴 TODO |
| 6 | Fal.ai webhook handler | `workers/webhooks/falComplete.ts` | 🔴 TODO |
| 7 | ffmpeg compression pipeline | `workers/lib/mediaProcessor.ts` | 🔴 TODO |
| 8 | Supabase Storage upload | `workers/lib/storage.ts` | 🔴 TODO |
| 9 | State persistence (scale-to-zero safe) | `workers/lib/stateManager.ts` | 🔴 TODO |
| 10 | Supabase webhook trigger config | Supabase Dashboard | 🔴 TODO |
| 11 | End-to-end test (brief → asset in storage) | Manual | 🔴 TODO |

**Estimated build time: 6–8 hours | Cost per asset: ~$0.05–0.45**

---

### PHASE 3 — Scheduler Agent (Ayrshare)

**Architecture:**
```
Vercel cron (daily at 6am EST)
  → Cloud Run /agents/scheduler
  → Query Supabase: assets WHERE status='ready'
  → POST to Ayrshare API (with scheduleDate per platform)
  → UPDATE scheduled_posts (status: 'scheduled', ayrshare_post_id)
  → Ayrshare posts at scheduled time → UPDATE to 'posted'
```

**Optimal Posting Times:**

| Platform | Time | Rationale |
|---|---|---|
| Instagram | 7:00 AM EST | Pre-work scroll — peak male audience |
| TikTok | 6:00 PM EST | Evening peak volume |
| Pinterest | 8:00 PM EST | Evening save-browsing time |

**Build Tasks:**

| # | Task | File | Status |
|---|---|---|---|
| 1 | Scheduler Agent module | `workers/agents/scheduler.ts` | 🔴 TODO |
| 2 | Ayrshare API client | `workers/lib/ayrshare.ts` | 🔴 TODO |
| 3 | Optimal time slot calculator | `workers/lib/timeSlotter.ts` | 🔴 TODO |
| 4 | Platform-specific formatting rules | `workers/lib/platformFormatter.ts` | 🔴 TODO |
| 5 | Supabase post status updates | `workers/agents/scheduler.ts` | 🔴 TODO |
| 6 | Vercel cron trigger | `web/vercel.json` | 🔴 TODO |
| 7 | End-to-end test (asset → posted live) | Manual | 🔴 TODO |

**Estimated build time: 2–3 hours**

---

### PHASE 4 — Engagement Agent (RAG + Ayrshare)

**Architecture:**
```
Incoming comment/DM (Instagram/TikTok → Ayrshare webhook)
  → Cloud Run /agents/engagement
  → Embed incoming message
  → pgvector similarity search over brand_knowledge
  → Gemini: generate brand-voice reply
  → Ayrshare: post reply to platform
```

**Build Tasks:**

| # | Task | File | Status |
|---|---|---|---|
| 1 | Brand knowledge seeding script | `workers/scripts/seedKnowledge.ts` | 🔴 TODO |
| 2 | Supabase RPC: `match_brand_knowledge` | SQL migration | 🔴 TODO |
| 3 | Embedding generation | `workers/lib/embeddings.ts` | 🔴 TODO |
| 4 | Engagement Agent module | `workers/agents/engagement.ts` | 🔴 TODO |
| 5 | Ayrshare engagement webhook handler | `workers/webhooks/engagement.ts` | 🔴 TODO |
| 6 | Reply posting via Ayrshare | `workers/lib/ayrshare.ts` | 🔴 TODO |
| 7 | End-to-end test (comment → auto-reply) | Manual | 🔴 TODO |

**Estimated build time: 3–4 hours**

---

### PHASE 5 — Analytics Layer (Windsor.ai → Supabase)

**Architecture:**
```
Vercel cron (daily at midnight)
  → Cloud Run /agents/analytics
  → Windsor.ai Connectors API: fetch metrics per platform (last 7d)
  → Supabase: UPSERT into post_analytics
  → Dashboard reads from post_analytics for KPI display
```

**Windsor.ai connectors used:**

```typescript
// workers/agents/analytics.ts
const connectors = ["instagram", "tiktok", "pinterest", "facebook"];
const fields = "date,impressions,reach,engagement_rate,clicks,saves";

for (const connector of connectors) {
  const url = `https://connectors.windsor.ai/${connector}` +
    `?api_key=${WINDSOR_API_KEY}&fields=${fields}&date_preset=last_7d`;
  const { data } = await fetch(url).then(r => r.json());
  await supabase.from("post_analytics").upsert(
    data.map(row => ({ ...row, platform: connector, fetched_at: new Date() }))
  );
}
```

**Build Tasks:**

| # | Task | File | Status |
|---|---|---|---|
| 1 | Analytics Agent module | `workers/agents/analytics.ts` | 🔴 TODO |
| 2 | Windsor.ai API client | `workers/lib/windsor.ts` | 🔴 TODO |
| 3 | Supabase post_analytics UPSERT logic | `workers/agents/analytics.ts` | 🔴 TODO |
| 4 | Vercel cron trigger (midnight daily) | `web/vercel.json` | 🔴 TODO |
| 5 | Test: Windsor.ai data appearing in Supabase | Supabase Table Editor | 🔴 TODO |

**Estimated build time: 2 hours**

---

### PHASE 6 — Dashboard (Next.js)
*Build last.*

| Task | Status |
|---|---|
| Content calendar (scheduled posts) | 🔴 TODO |
| Agent status cards | 🔴 TODO |
| Asset preview gallery | 🔴 TODO |
| Brief list | 🔴 TODO |
| Manual trigger buttons | 🔴 TODO |
| KPI panel (Windsor.ai data from `post_analytics`) | 🔴 TODO |

---

## Supabase Schema — Full SQL (Run in Order)

```sql
-- Step 1: Enable pgvector
CREATE EXTENSION IF NOT EXISTS vector;

-- Step 2: Research Agent outputs
CREATE TABLE content_briefs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  trend_summary TEXT NOT NULL,
  hook_angle TEXT,
  platform TEXT NOT NULL CHECK (platform IN ('instagram', 'tiktok', 'pinterest')),
  keywords TEXT[],
  competitor_insights JSONB,
  priority INTEGER DEFAULT 2,
  status TEXT DEFAULT 'pending' CHECK (status IN ('pending', 'generating', 'done', 'failed'))
);

-- Step 3: Creative Agent outputs
CREATE TABLE assets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  brief_id UUID REFERENCES content_briefs(id),
  asset_type TEXT NOT NULL CHECK (asset_type IN ('video', 'image', 'caption')),
  caption TEXT,
  fal_request_id TEXT,
  storage_url TEXT,
  platform TEXT NOT NULL,
  file_size_mb NUMERIC,
  status TEXT DEFAULT 'pending' CHECK (status IN ('pending', 'generating', 'ready', 'failed')),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Step 4: Scheduler Agent outputs (Ayrshare post IDs)
CREATE TABLE scheduled_posts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  asset_id UUID REFERENCES assets(id),
  platform TEXT NOT NULL,
  scheduled_at TIMESTAMPTZ NOT NULL,
  caption TEXT,
  hashtags TEXT[],
  status TEXT DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'posted', 'failed')),
  ayrshare_post_id TEXT,
  posted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Step 5: Windsor.ai analytics data
CREATE TABLE post_analytics (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  scheduled_post_id UUID REFERENCES scheduled_posts(id),
  platform TEXT NOT NULL,
  date DATE,
  impressions INTEGER DEFAULT 0,
  reach INTEGER DEFAULT 0,
  engagement_rate NUMERIC DEFAULT 0,
  clicks INTEGER DEFAULT 0,
  saves INTEGER DEFAULT 0,
  shares INTEGER DEFAULT 0,
  fetched_at TIMESTAMPTZ DEFAULT NOW()
);

-- Step 6: Engagement Agent RAG memory
CREATE TABLE brand_knowledge (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  content TEXT NOT NULL,
  embedding vector(1536),
  category TEXT CHECK (category IN ('faq', 'product', 'brand_voice', 'policy', 'ingredient')),
  created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX ON brand_knowledge USING ivfflat (embedding vector_cosine_ops);

-- Step 7: pgvector RPC for RAG similarity search
CREATE OR REPLACE FUNCTION match_brand_knowledge(
  query_embedding vector(1536),
  match_threshold float,
  match_count int
)
RETURNS TABLE (id UUID, content TEXT, category TEXT, similarity float)
LANGUAGE sql STABLE AS $$
  SELECT id, content, category, 1 - (embedding <=> query_embedding) AS similarity
  FROM brand_knowledge
  WHERE 1 - (embedding <=> query_embedding) > match_threshold
  ORDER BY similarity DESC
  LIMIT match_count;
$$;
```

---

## Environment Variables — Complete Reference

```env
# ── LAYER 1: Vercel ──────────────────────────────────
QSTASH_TOKEN=
QSTASH_CURRENT_SIGNING_KEY=
QSTASH_NEXT_SIGNING_KEY=
CLOUD_RUN_URL=                     # e.g. https://royalishveda-agents-xxx-uc.a.run.app

# ── LAYER 3: Cloud Run Workers ───────────────────────
SUPABASE_URL=                      # Settings → API → Project URL
SUPABASE_SERVICE_ROLE_KEY=         # Settings → API → service_role (NOT anon)

FAL_KEY=                           # fal.ai API key
GEMINI_API_KEY=                    # aistudio.google.com
ANTHROPIC_API_KEY=                 # console.anthropic.com

APIFY_TOKEN=                       # Apify → Settings → Integrations
AYRSHARE_API_KEY=                  # Ayrshare dashboard → API Key
WINDSOR_API_KEY=                   # Windsor.ai account settings (analytics only)

# ── INTERNAL ─────────────────────────────────────────
QSTASH_WEBHOOK_SECRET=             # Shared secret — validate QStash → Cloud Run calls
NODE_ENV=production
PORT=8080
```

---

## Monorepo File Structure

```
royalishveda-agents/
├── apps/
│   ├── web/                           # Next.js 15 — Vercel
│   │   ├── app/api/
│   │   │   ├── trigger-research/route.ts
│   │   │   ├── trigger-creative/route.ts
│   │   │   ├── trigger-scheduler/route.ts
│   │   │   └── trigger-analytics/route.ts
│   │   ├── lib/qstash.ts
│   │   └── vercel.json
│   │
│   └── workers/                       # Cloud Run — Node.js
│       ├── server.js
│       ├── agents/
│       │   ├── research.ts            ← BUILD FIRST
│       │   ├── creative.ts
│       │   ├── scheduler.ts
│       │   ├── engagement.ts
│       │   └── analytics.ts           ← Windsor.ai data pull
│       ├── webhooks/
│       │   ├── falComplete.ts
│       │   └── engagement.ts          ← Ayrshare incoming comment/DM webhook
│       ├── lib/
│       │   ├── supabase.ts
│       │   ├── falClient.ts
│       │   ├── modelRouter.ts
│       │   ├── mediaProcessor.ts
│       │   ├── storage.ts
│       │   ├── ayrshare.ts            ← Publishing + reply posting
│       │   ├── windsor.ts             ← Analytics data pull (read-only)
│       │   ├── embeddings.ts
│       │   └── stateManager.ts
│       ├── scripts/seedKnowledge.ts
│       ├── Dockerfile
│       └── package.json
│
├── supabase/migrations/
│   ├── 001_initial_schema.sql
│   └── 002_brand_knowledge.sql
│
└── .env.example
```

---

## Build Sequence

```
THIS WEEK
  ✅ Supabase account
  ✅ Windsor.ai account (analytics)
  ✅ Apify account
  □  Run Supabase schema SQL (10 mins)
  □  Create Ayrshare account (posting)
  □  Get remaining API keys (Fal.ai, Anthropic, Gemini, QStash)
  □  Set up GitHub repo
  □  Phase 1: Research Agent — build + deploy

WEEK 2   □  Phase 2: Creative Agent — LangGraph + Fal.ai + ffmpeg
WEEK 3   □  Phase 3: Scheduler Agent — Ayrshare posting
WEEK 4   □  Phase 4: Engagement Agent — RAG + Ayrshare replies
          □  Phase 5: Analytics — Windsor.ai data pull into Supabase
WEEK 5–6 □  Phase 6: Dashboard — KPIs from Windsor.ai data
```

---

## Monthly Cost Estimate (4x daily posts, 3 platforms)

| Service | Role | Est. Monthly Cost |
|---|---|---|
| Vercel Pro | Dashboard + cron | $20 |
| Upstash QStash | Message queue | ~$10 |
| Google Cloud Run | Agent workers | ~$15–30 |
| Supabase Pro | Database + storage | $25 |
| Apify | Reddit + TikTok scraping | ~$30–50 |
| Fal.ai (Kling 3.0 videos) | Video generation | ~$160–320 |
| Fal.ai (Flux 1.1 images) | Image generation | ~$10 |
| Gemini API | Captions + prompts | ~$5–15 |
| Anthropic API | Research analysis | ~$10–20 |
| Ayrshare Business | Social posting | $29 |
| Windsor.ai | Analytics data | TBC from your plan |
| **TOTAL** | | **~$314–529/mo + Windsor.ai** |

---

**Immediate next step: Run Supabase schema SQL → create Ayrshare account → then build Phase 1**

*RoyalishVeda Agentic System — Build Plan v1.2 — March 2026*
