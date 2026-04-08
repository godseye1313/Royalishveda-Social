# RoyalishVeda Social — Agentic Social Media System

**Godseye v4.0** — Autonomous content creation, scheduling, and engagement for RoyalishVeda (Premium Himalayan Shilajit brand).

## 🏗️ Architecture

Multi-agent system with 4 specialized agents:

| Agent | Role | Trigger |
|-------|------|---------|
| **Research** | Trend analysis, competitor intel, Reddit/TikTok scraping | Every 6h via Vercel Cron |
| **Creative** | AI-generated content (images, videos, captions) | After research approval |
| **Scheduler** | Posts to Instagram, TikTok, Pinterest via Ayrshare | Scheduled time or manual trigger |
| **Engagement** | Replies to comments/DMs, community management | Incoming webhook events |

## 📁 Project Structure

```
Royalishveda Social/
├── royalishveda-agents/      # Agent workers (Cloud Run)
│   ├── src/agents/
│   │   ├── research/         # Research agent
│   │   ├── creative/         # Creative agent
│   │   ├── scheduler/        # Scheduler agent
│   │   └── engagement/       # Engagement agent
│   └── web/                  # Web interface for agents
├── royalishveda-vercel/      # Next.js dashboard + API routes
│   ├── src/app/api/          # API endpoints
│   └── src/app/              # Dashboard UI
├── royalishveda-dashboard/   # War Room dashboard (separate)
└── royalishveda-workers/     # Cloud Functions/Workers
```

## 🚀 Quick Start

### 1. Clone and Install

```bash
git clone <repo-url>
cd "Royalishveda Social"

# Install dependencies for each workspace
cd royalishveda-vercel && npm install
cd ../royalishveda-agents/web && npm install
cd ../royalishveda-dashboard && npm install
```

### 2. Environment Setup

```bash
# Copy example env files
cp .env.example .env
cp royalishveda-vercel/.env.local.example royalishveda-vercel/.env.local
cp royalishveda-agents/.env.example royalishveda-agents/.env

# Fill in your actual API keys (see Production Accounts doc)
```

### 3. Required Services

See `RoyalishVeda_Production_Accounts.md` for full list. Key services:

- **Supabase** — Database & auth
- **Vercel** — Dashboard hosting + cron triggers
- **Google Cloud Run** — Agent workers (60min timeout)
- **Upstash QStash** — Message queue between Vercel → Cloud Run
- **Ayrshare** — Social media posting
- **Fal.ai** — AI image/video generation
- **Anthropic** — Claude API for research
- **Google AI Studio** — Gemini for creative

## 🔒 Security Notes

- **Never commit `.env` files** — they contain production secrets
- **Rotate exposed keys immediately** if accidentally committed
- **Use Supabase RLS** — Row Level Security is enabled on all tables
- **Cloud Run secrets** — Use Secret Manager, not env vars for production

## 📊 Dashboard

The War Room dashboard provides:

- Real-time agent status
- Content approval queue (HITL)
- Scheduled posts calendar
- Analytics from Windsor.ai
- Competitor intelligence feed

## 📝 Content Pipeline

```
Research Agent → Content Brief → Human Approval → Creative Agent 
→ Asset Generation → Human Approval → Scheduler Agent → Posted
```

## 🛠️ Development

```bash
# Run dashboard locally
cd royalishveda-vercel && npm run dev

# Run agent workers locally
cd royalishveda-agents && npm run dev

# Deploy to Cloud Run
gcloud run deploy research-agent --source .
```

## 📄 License

Private — RoyalishVeda internal use only.

---

**Maintainer:** Godseye Agentic System  
**Version:** 4.0 TypeScript  
**Last Updated:** April 2026
