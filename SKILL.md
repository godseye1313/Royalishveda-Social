---
name: royalishveda-tech-architecture
description: Design, build, debug, and extend the RoyalishVeda Agentic Social Media System. Use this skill for any technical task involving the 3-layer hybrid infrastructure (Next.js → Upstash QStash → Google Cloud Run), the 5-agent workforce, Supabase schema, Fal.ai model routing, LangGraph state machines, or webhook patterns. Trigger when the user asks to "build an agent", "set up the queue", "fix the timeout issue", "deploy a worker", "design the database schema", "connect to Fal.ai", or any infrastructure/backend task for the RoyalishVeda system.
---

# RoyalishVeda — Tech Architecture Skill (v4.0 Godseye)

This skill covers the complete technical architecture of the RoyalishVeda Agentic Social Media System — a 3-layer hybrid infrastructure powering fully autonomous content generation, scheduling, and engagement, upgraded to v4.0 with a performance flywheel, HITL approval gates, and a War Room dashboard.

---

## System Overview

```
[Layer 1: Next.js 15 / Vercel Pro — War Room Dashboard]
        ↓ Fire-and-forget jobs
[Layer 2: Upstash QStash — Message Queue]
        ↓ Async handoff (bridges serverless → long-running)
[Layer 3: Google Cloud Run — Containerized Node.js Workers]
        ↕ State, memory & checkpoints
[Supabase: PostgreSQL + pgvector]
        ↕ AI generation
[Fal.ai: Kling 3.0, Veo 3.1, Flux 1.1 Pro Ultra]
        ↕ Analytics & posting
[Ayrshare — Multi-platform publishing + analytics API]
```

**Core problem solved**: Vercel Pro caps at 300s (5 min) — not enough for AI video generation (Kling 3.0: 60–180s, Veo 3.1: 90–240s per request, plus orchestration overhead). Google Cloud Run allows 3600s (60 min), making it the only viable layer for AI media generation.

---

## Layer 1 — War Room Dashboard (Frontend Gateway)

**Stack**: Next.js 15 on Vercel Pro

**4-section War Room layout (inspired by Chris West RAWGROWTH):**

| Section | Pages | Purpose |
|---|---|---|
| **COMMAND** | Dashboard · Agents · Approval Queue | System health, agent status, HITL gate |
| **CONTENT** | Instagram · TikTok · Pinterest · Brief Board · Weekly Report | Content pipeline management |
| **REVENUE** | Shopify Feed · Revenue Attribution · A/B Tests | ROI per post, UTM tracking |
| **INTELLIGENCE** | Brand Knowledge · Top Performers · Competitor Signals | Strategic memory & flywheel data |

| Component | Detail |
|---|---|
| Dashboard UI | Analytics visualization, content calendar, agent status |
| Approval Queue | Human-in-the-Loop (HITL) gate — Slack + web interface for caption/image review |
| Secure API | Route authentication, agent trigger endpoints |
| Cron triggers | Vercel cron jobs → fire Scout every 6 hours, Karma every 24 hours |
| Deployments | Zero-config, git-push deploys |
| Timeout budget | <300s only — never run AI generation here |

```typescript
// Vercel cron example — triggers Scout (Research Agent)
// vercel.json
{
  "crons": [
    { "path": "/api/trigger-scout",  "schedule": "0 */6 * * *" },
    { "path": "/api/trigger-karma",  "schedule": "0 6 * * *"  }
  ]
}
```

---

## Layer 2 — Message Queue Orchestrator

**Stack**: Upstash QStash

| Feature | Purpose |
|---|---|
| Fire-and-forget | Frontend posts job, immediately returns 200 — no waiting |
| Automatic retries | Failed jobs retry with exponential backoff |
| Dead-letter queues | Permanently failed jobs captured for inspection |
| Async bridge | Hands off from Vercel (300s limit) to Cloud Run (3600s) |
| Approval flow | HITL approval → QStash → Dispatch Agent to resume post scheduling |

```typescript
import { Client } from "@upstash/qstash";

const qstash = new Client({ token: process.env.QSTASH_TOKEN! });

// Dispatch a content generation job
await qstash.publishJSON({
  url: `${process.env.CLOUD_RUN_URL}/agents/priya`,
  body: { briefId: "brief_123", platform: "instagram" },
  retries: 3,
  delay: 0,
});
```

---

## Layer 3 — Autonomous Agent Workers

**Stack**: Containerized Node.js on Google Cloud Run

| Config | Value |
|---|---|
| Timeout | 3600s (60 minutes) |
| Scaling | Scale-to-zero when idle (cost optimization) |
| Video processing | ffmpeg installed in container for compression |
| Entry point | Express.js server exposing `/agents/*` routes |
| Checkpointing | LangGraph state saved to Supabase at every node (survives cold starts) |

```dockerfile
FROM node:20-alpine
RUN apk add --no-cache ffmpeg
WORKDIR /app
COPY package*.json ./
RUN npm ci --only=production
COPY . .
EXPOSE 8080
CMD ["node", "server.js"]
```

```bash
# Deploy to Cloud Run
gcloud run deploy royalishveda-agents \
  --image gcr.io/PROJECT_ID/royalishveda-agents \
  --platform managed \
  --region us-central1 \
  --timeout 3600 \
  --min-instances 0 \
  --max-instances 10
```

---

## The 5-Agent Workforce (v4.0 Named Agents)

### Agent 1 — Scout (Research Agent)
- **Trigger**: Vercel cron every 6 hours
- **Tech**: Apify (Reddit, TikTok scraping) + social trend APIs + `performance_signals` from Karma
- **Output**: Structured JSON → `content_briefs` table
- **Key logic**: Extracts trending hooks, competitor content patterns, keyword opportunities
- **v4.0 upgrade**: Reads `performance_signals` from Karma to bias briefs toward proven content formats

### Agent 2 — Priya (Creative Agent)
- **Trigger**: New row in `content_briefs` with `status = 'pending'`
- **Tech**: Gemini 1.5 Pro (reasoning + captions) → Fal.ai (media generation) + Zod validation
- **Output**: Captions + media URLs → `assets` table
- **Key logic**: Routes to correct generative model based on platform + content type
- **v4.0 upgrades**:
  - **Zod validation** — all LLM outputs validated against typed schemas before storage
  - **Reflection pattern** — second LLM call scores content (hook 1–10, brand voice 1–10, CTA clarity 1–10, uniqueness 1–10); regenerate if any < 7
  - **Guardrail check** — Claude Haiku fast-check: no prohibited health claims, correct discount code ROYAL25, brand tone
  - **Deduplication** — pgvector cosine similarity > 0.85 against last 30 posts triggers regeneration
  - **Multi-model fallback** — see AI Model Routing section
  - **LangGraph checkpointing** — CreativeState saved to Supabase at every node

### Agent 3 — Dispatch (Scheduler Agent)
- **Trigger**: Content calendar schedule + HITL approval gate
- **Tech**: Ayrshare API (multi-platform posting)
- **Output**: Published posts → `scheduled_posts` updated to `posted`
- **Key logic**: Platform-specific formatting, file size enforcement, optimal timing
- **v4.0 upgrade**: Waits for Slack approval before posting; supports 2-variant A/B testing (post both variants, track winner)

### Agent 4 — Nadia (Engagement Agent)
- **Trigger**: Incoming comments/DMs via webhook
- **Tech**: RAG via Supabase pgvector + Gemini for response generation
- **Output**: Contextual, brand-voice replies
- **Key logic**: Semantic search over `brand_knowledge`, never breaks character
- **v4.0 upgrade**: Sentiment gating — negative sentiment → escalate to human; purchase-intent DMs → SDR mode with ROYAL25 code

### Agent 5 — Karma (Analytics Agent) ← NEW in v4.0
- **Trigger**: Daily cron at 6am + post-event webhooks from Ayrshare
- **Tech**: Ayrshare analytics API + Supabase writes
- **Output**: `performance_log` rows → `performance_signals` summary
- **Key logic**: Identifies daily winner post → generates 4 similar briefs + 1 new idea; monthly top-10 outliers seed next month's strategy
- **Flywheel**: Karma → performance_signals → Scout → Priya → Dispatch → Karma (closed loop)

---

## The Performance Flywheel (War Room Pattern)

```
Scout → researches trends + reads performance_signals
  ↓
Priya → creates content + validates + reflects + deduplicates
  ↓
HITL → Slack approval gate (human reviews caption + image)
  ↓
Dispatch → posts at optimal time + A/B variant tracking
  ↓
Karma → pulls Ayrshare analytics → writes performance_log
  ↓
performance_signals → feeds back into Scout (loop closes)
```

---

## State Management — Supabase (v4.0 Schema)

**Stack**: PostgreSQL + pgvector extension

### Core Tables

```sql
-- Research Agent outputs
CREATE TABLE content_briefs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  trend_summary TEXT NOT NULL,
  platform TEXT NOT NULL, -- 'instagram' | 'tiktok' | 'pinterest'
  keywords TEXT[],
  competitor_insights JSONB,
  status TEXT DEFAULT 'pending' -- pending | generating | done
);

-- Generated media assets
CREATE TABLE assets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  brief_id UUID REFERENCES content_briefs(id),
  asset_type TEXT NOT NULL, -- 'video' | 'image' | 'caption'
  fal_request_id TEXT,      -- Fal.ai async job ID
  storage_url TEXT,         -- Final compressed asset URL
  platform TEXT NOT NULL,
  file_size_mb NUMERIC,
  approval_status TEXT DEFAULT 'pending', -- NEW: pending | approved | rejected
  reflection_scores JSONB,               -- NEW: {hook, brand_voice, cta_clarity, uniqueness}
  caption_embedding vector(1536),        -- NEW: for deduplication check
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Scheduled distribution queue
CREATE TABLE scheduled_posts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  asset_id UUID REFERENCES assets(id),
  platform TEXT NOT NULL,
  scheduled_at TIMESTAMPTZ NOT NULL,
  caption TEXT,
  hashtags TEXT[],
  status TEXT DEFAULT 'scheduled', -- scheduled | posted | failed
  ayrshare_post_id TEXT,
  variant TEXT DEFAULT 'A',         -- NEW: A/B variant tracking
  ab_test_id UUID                   -- NEW: links paired A/B posts
);

-- pgvector for Nadia Engagement Agent RAG memory
CREATE TABLE brand_knowledge (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  content TEXT NOT NULL,
  embedding vector(1536),
  category TEXT, -- 'faq' | 'product' | 'brand_voice' | 'policy'
  created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX ON brand_knowledge USING ivfflat (embedding vector_cosine_ops);
```

### New v4.0 Tables

```sql
-- HITL approval queue
CREATE TABLE approval_queue (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  asset_id UUID REFERENCES assets(id),
  brief_id UUID REFERENCES content_briefs(id),
  platform TEXT NOT NULL,
  caption TEXT,
  media_url TEXT,
  status TEXT DEFAULT 'pending', -- pending | approved | rejected | auto_approved
  reviewer_email TEXT,
  reviewed_at TIMESTAMPTZ,
  slack_message_ts TEXT,         -- Slack message ID for update-in-place
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Karma analytics log (raw Ayrshare data)
CREATE TABLE performance_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id TEXT NOT NULL,          -- Ayrshare post ID
  platform TEXT NOT NULL,
  asset_id UUID REFERENCES assets(id),
  likes INT DEFAULT 0,
  comments INT DEFAULT 0,
  shares INT DEFAULT 0,
  saves INT DEFAULT 0,
  reach INT DEFAULT 0,
  engagement_rate NUMERIC,
  recorded_at TIMESTAMPTZ DEFAULT NOW()
);

-- Distilled performance signals fed back to Scout
CREATE TABLE performance_signals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  signal_date DATE NOT NULL,
  top_hook_patterns TEXT[],
  top_formats TEXT[],
  winning_platforms TEXT[],
  avoid_patterns TEXT[],
  raw_summary JSONB,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 3-tier agent memory (CrewAI pattern)
CREATE TABLE agent_memory (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_name TEXT NOT NULL,       -- 'scout' | 'priya' | 'dispatch' | 'nadia' | 'karma'
  memory_type TEXT NOT NULL,      -- 'short_term' | 'long_term' | 'entity'
  content TEXT NOT NULL,
  embedding vector(1536),
  relevance_score NUMERIC,
  expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Shopify revenue attribution
CREATE TABLE revenue_attribution (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id TEXT,                   -- Ayrshare post ID
  asset_id UUID REFERENCES assets(id),
  order_id TEXT NOT NULL,         -- Shopify order ID
  utm_source TEXT,
  utm_campaign TEXT,
  revenue_usd NUMERIC,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Immutable agent event audit trail
CREATE TABLE agent_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_name TEXT NOT NULL,
  event_type TEXT NOT NULL,       -- 'brief_created' | 'asset_generated' | 'approval_requested' | etc.
  payload JSONB,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
```

---

## AI Model Routing (v4.0 Fallback Chain)

| Content Type | Primary | Fallback 1 | Fallback 2 |
|---|---|---|---|
| **Short-form Video** (Reels/TikTok) | Kling 3.0 (Fal.ai) | Runway Gen-4 | Static + Ken Burns |
| **Hero Brand Video** | Veo 3.1 (Fal.ai) | Kling 3.0 | Luma Dream Machine |
| **Static Image** (Pins/Carousels) | Flux 1.1 Pro Ultra | DALL-E 3 | Ideogram 3 |
| **Captions / Copy** | Gemini 1.5 Pro | Claude Sonnet 4 | GPT-4o |
| **Guardrails / Scoring** | Claude Haiku | Gemini Flash 2.0 | GPT-4o Mini |
| **Embeddings** (dedup) | text-embedding-3-small | Gemini embedding-001 | Cohere embed-v3 |

```typescript
async function generateWithFallback(
  primaryModel: string,
  fallbacks: string[],
  input: GenerationInput
): Promise<GenerationResult> {
  const chain = [primaryModel, ...fallbacks];
  for (const model of chain) {
    try {
      const result = await fal.queue.submit(model, { input });
      await supabase.from("model_health").upsert({
        model_id: model, last_success: new Date().toISOString(),
        success_count: supabase.raw("success_count + 1")
      });
      return result;
    } catch (err) {
      console.warn(`[fallback] ${model} failed, trying next`, err);
      await supabase.from("model_health").upsert({
        model_id: model, last_failure: new Date().toISOString(),
        failure_count: supabase.raw("failure_count + 1")
      });
    }
  }
  throw new Error("All models in fallback chain failed");
}

function routeModel(platform: string, contentType: string): string {
  if (contentType === "static") return "fal-ai/flux-pro/v1.1-ultra";
  if (platform === "instagram" || platform === "tiktok") return "fal-ai/kling-video/v2.1";
  if (contentType === "hero") return "fal-ai/veo3";
  return "fal-ai/flux-pro/v1.1-ultra"; // safe default
}
```

---

## Key v4.0 Architectural Patterns

### 1. Human-in-the-Loop (HITL) — P0

```
Priya generates asset → saves to approval_queue (status: pending)
  → POST to Slack webhook: caption + image thumbnail + Approve/Reject buttons
  → Slack interactive callback → /api/webhooks/approve
  → Updates approval_queue.status → queues Dispatch via QStash (if approved)
```

```typescript
// Slack approval notification
await axios.post(process.env.SLACK_WEBHOOK_URL!, {
  blocks: [
    { type: "image", image_url: mediaUrl, alt_text: "Generated asset" },
    { type: "section", text: { type: "mrkdwn", text: `*Caption:* ${caption}` }},
    { type: "actions", elements: [
      { type: "button", text: { type: "plain_text", text: "✅ Approve" },
        style: "primary", action_id: "approve_post", value: approvalId },
      { type: "button", text: { type: "plain_text", text: "❌ Reject" },
        style: "danger", action_id: "reject_post", value: approvalId },
    ]}
  ]
});
```

### 2. Zod Structured Output Validation — P0

```typescript
import { z } from "zod";

const ContentBriefSchema = z.object({
  platform:          z.enum(["instagram", "tiktok", "pinterest"]),
  trend_summary:     z.string().min(20),
  hook_ideas:        z.array(z.string()).min(3).max(10),
  keywords:          z.array(z.string()),
  competitor_posts:  z.array(z.object({ url: z.string().url(), insight: z.string() })),
  content_format:    z.enum(["reel", "carousel", "static", "story"]),
});

const CaptionSchema = z.object({
  caption:   z.string().min(10).max(2200),
  hashtags:  z.array(z.string()).min(5).max(30),
  cta:       z.string(),
  alt_text:  z.string(),
});

// Usage in Priya agent:
const rawOutput = await gemini.generateContent(prompt);
const parsed = CaptionSchema.safeParse(JSON.parse(rawOutput));
if (!parsed.success) throw new ZodError(parsed.error);
```

### 3. Reflection Pattern (Brand Voice Scoring) — P1

```typescript
const REFLECTION_PROMPT = `Score this social media caption on 4 dimensions (1-10):
- hook_score: Does the opening line stop the scroll?
- brand_voice_score: Does it sound like RoyalishVeda (premium, Ayurvedic, US wellness)?
- cta_clarity_score: Is the call-to-action clear?
- uniqueness_score: Is this meaningfully different from generic wellness posts?

Respond as JSON: { hook_score, brand_voice_score, cta_clarity_score, uniqueness_score, suggestions }

Caption: "${caption}"`;

const scores = await gemini.generateContent(REFLECTION_PROMPT);
const { hook_score, brand_voice_score, cta_clarity_score, uniqueness_score } = JSON.parse(scores);

if (Math.min(hook_score, brand_voice_score, cta_clarity_score, uniqueness_score) < 7) {
  // Regenerate with suggestions as additional context
  return regenerateCaption(originalBrief, suggestions);
}
```

### 4. pgvector Deduplication — P2

```typescript
// Before storing a new asset, check similarity to last 30 posts
const { data: embedding } = await openai.embeddings.create({
  model: "text-embedding-3-small",
  input: newCaption,
});

const { data: similar } = await supabase.rpc("check_caption_similarity", {
  new_embedding: embedding.data[0].embedding,
  similarity_threshold: 0.85,
  lookback_days: 30,
});

if (similar.length > 0) {
  console.warn("[dedup] Caption too similar to recent post — regenerating");
  return regenerateCaption(brief, { avoid: similar[0].caption });
}
```

### 5. LangGraph Checkpointing (Survives Cold Starts) — P1

```typescript
import { StateGraph, END } from "@langchain/langgraph";

interface CreativeState {
  briefId: string;
  caption?: string;
  imagePrompt?: string;
  modelRoute?: string;
  falRequestId?: string;
  assetUrl?: string;
  reflectionScores?: Record<string, number>;
  checkpoint: string; // which node we're resuming from
}

const creativeWorkflow = new StateGraph<CreativeState>({ channels: { ... } })
  .addNode("generate_copy",       generateCaption)     // Gemini + Zod
  .addNode("reflect_and_score",   reflectOnCaption)    // Reflection pattern
  .addNode("route_model",         selectGenerativeModel)
  .addNode("submit_fal_job",      submitToFalQueue)    // Async -> webhook
  .addNode("compress_asset",      runFfmpeg)
  .addNode("request_approval",    sendSlackApproval)   // HITL gate
  .addEdge("generate_copy",       "reflect_and_score")
  .addConditionalEdges("reflect_and_score", scoreGate, {
    pass: "route_model",
    retry: "generate_copy"
  })
  .addEdge("route_model",         "submit_fal_job")
  .addEdge("submit_fal_job",      END)                 // Pause — webhook resumes
  .addEdge("compress_asset",      "request_approval")
  .addEdge("request_approval",    END)                 // Pause — Slack resumes
  .compile();

// Save state to Supabase at every node transition
async function saveCheckpoint(briefId: string, state: CreativeState) {
  await supabase.from("content_briefs").update({
    checkpoint_state: state,
    status: state.checkpoint
  }).eq("id", briefId);
}
```

---

## Asynchronous Webhook Pattern (Solving the Timeout Problem)

```
Cloud Run Worker
  1. POST to fal.ai queue with webhookUrl -> get request_id immediately
  2. Save state to Supabase (checkpoint)
  3. Worker container scales to ZERO (no cost during generation)
  4. Fal.ai generates asset (can take 60-240s)
  5. Fal.ai POSTs result to webhookUrl
  6. Cloud Run scales back up, pipeline resumes from saved checkpoint
```

```typescript
// Submit async job to Fal.ai
const { request_id } = await fal.queue.submit("fal-ai/kling-video/v2.1", {
  input: { prompt, aspect_ratio: "9:16", duration: "10" },
  webhookUrl: `${CLOUD_RUN_URL}/webhooks/fal-complete`,
});

// Save state before scaling to zero
await supabase.from("assets").update({
  fal_request_id: request_id,
  status: "generating"
}).eq("id", assetId);

// Webhook handler — called by Fal.ai when done
app.post("/webhooks/fal-complete", async (req, res) => {
  const { request_id, payload } = req.body;
  const videoUrl = payload.video.url;
  // Compress with ffmpeg, upload to storage, update DB, -> send to Slack for approval
  await compressAndStore(videoUrl, request_id);
  res.sendStatus(200);
});
```

---

## Media Constraints & ffmpeg Compression

| Platform | Size Limit | Target |
|---|---|---|
| Instagram Reels | 650 MB | 150 MB |
| TikTok | 287.6 MB | 150 MB |
| Pinterest Video | 2 GB | 200 MB |

```bash
# Standard compression command
ffmpeg -i input.mp4 \
  -vcodec libx264 \
  -crf 23 \
  -preset medium \
  -acodec aac \
  -b:a 128k \
  -movflags +faststart \
  output_compressed.mp4
```

---

## Cost Analysis (v4.0)

| Component | Current/mo | Post v4.0/mo | Notes |
|---|---|---|---|
| Google Cloud Run | $15-25 | $20-35 | 5th agent + reflection adds ~30% compute |
| Fal.ai Generation | $30-60 | $35-70 | Fallback calls add 5-10% overhead |
| Gemini 1.5 Pro | $5-10 | $10-20 | Reflection + guardrails = 2x LLM calls/post |
| Supabase Pro | $25 | $25 | New tables fit within Pro tier limits |
| Ayrshare | $59 | $59 | Analytics API included in current plan |
| Upstash QStash | $2 | $3 | More messages for approval flow |
| Claude Haiku (guardrails) | $0 | $2-5 | New: fast guardrail checks per post |
| **TOTAL** | **$136-181** | **$154-217** | **Delta: +$18-36/month** |

---

## Implementation Roadmap

### Phase A — Foundation (Week 1-2) — P0/P1
- Add Zod validation schemas for all LLM outputs (`src/lib/schemas.ts`)
- Add `approval_queue` table + `assets.approval_status` column migration
- Build Approval Queue page in War Room dashboard (`src/app/approval/page.tsx`)
- Slack webhook -> approval notification with caption + image preview
- Multi-model fallback chain in Priya

### Phase B — Intelligence (Week 3-4) — P1/P2
- Build `agent_memory` table + memory query/write logic for Scout
- Add pgvector deduplication to Priya (`caption_embedding` column)
- Add Reflection node to Priya's LangGraph state machine
- Guardrail fast-model check (Claude Haiku) for all outputs
- Build Karma (Analytics Agent 5) with Ayrshare analytics + daily cron
- Wire `performance_log` -> `performance_signals` -> Scout's brief prompt

### Phase C — War Room (Week 5-6) — P2/P3
- 2-variant caption generation + A/B tracking in Dispatch
- War Room dashboard redesign: COMMAND / CONTENT / REVENUE / INTELLIGENCE
- Shopify UTM -> `revenue_attribution` pipeline
- Intelligence section: Top Performers, Competitor Signals, Agent SOPs
- Sentiment gating in Nadia + SDR mode for purchase-intent DMs

---

## Environment Variables Required

```env
# Vercel (Layer 1)
QSTASH_TOKEN=
QSTASH_CURRENT_SIGNING_KEY=
CLOUD_RUN_URL=
SLACK_WEBHOOK_URL=
SLACK_SIGNING_SECRET=

# Cloud Run (Layer 3)
SUPABASE_URL=
SUPABASE_SERVICE_ROLE_KEY=
FAL_KEY=
GEMINI_API_KEY=
AYRSHARE_API_KEY=
APIFY_TOKEN=
OPENAI_API_KEY=        # text-embedding-3-small for dedup
ANTHROPIC_API_KEY=     # Claude Haiku for guardrails
RUNWAY_API_KEY=        # Fallback video model
SHOPIFY_WEBHOOK_SECRET=
```
