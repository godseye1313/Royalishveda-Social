# RoyalishVeda — Production Accounts Checklist
**Last Updated: 20 March 2026**

---

## Summary

| Status | Count |
|---|---|
| ✅ Already Created | 3 |
| 🔴 Still Needed | 9 |
| **Total Accounts** | **12** |

---

## ✅ Already Created

| # | Service | What It's For | Action Needed |
|---|---|---|---|
| 1 | **Supabase** | Database — stores all agent state, briefs, assets, analytics | Run schema SQL (in Build Plan) |
| 2 | **Windsor.ai** | Analytics — pulls performance data from Instagram, TikTok, Pinterest | Get API key from account settings |
| 3 | **Apify** | Scraping — Reddit + TikTok trend data for Research Agent | Get API token: Settings → Integrations |

---

## 🔴 Still Need to Create

| # | Service | What It's For | Sign Up URL | Approx. Cost |
|---|---|---|---|---|
| 4 | **Ayrshare** | Social posting — publish to Instagram, TikTok, Pinterest, Facebook + receive comment/DM webhooks | ayrshare.com | $29/mo (Business) |
| 5 | **Fal.ai** | AI media generation — Kling 3.0 video, Flux 1.1 image, Veo 3.1 hero video | fal.ai | Pay-as-you-go (~$20 to start) |
| 6 | **Anthropic** | Claude API — Research Agent trend analysis | console.anthropic.com | Pay-as-you-go (~$10–20/mo) |
| 7 | **Google AI Studio** | Gemini API — Creative Agent captions + image prompts | aistudio.google.com | Free tier / Pay-as-you-go |
| 8 | **Upstash** | QStash message queue — bridges Vercel → Cloud Run async jobs | upstash.com | ~$10/mo |
| 9 | **Google Cloud** | Cloud Run — hosts all 4 agent workers (60 min timeout) | console.cloud.google.com | ~$15–30/mo |
| 10 | **Vercel** | Next.js dashboard + cron job triggers | vercel.com | $20/mo (Pro) |
| 11 | **GitHub** | Code repository — monorepo for all agent code | github.com | Free |
| 12 | **Cloudflare R2 or Supabase Storage** | Asset storage — compressed videos + images before posting | Built into Supabase (free tier) or r2.cloudflarestorage.com | Free / ~$0.015/GB |

---

## What Each Account Does in the System

```
GitHub
  └── Hosts the codebase

Vercel (deploys from GitHub)
  └── Dashboard UI
  └── Cron triggers → fires Research + Scheduler agents every 6h

Upstash QStash
  └── Receives jobs from Vercel
  └── Delivers them to Cloud Run (bridges the 300s → 3600s timeout gap)

Google Cloud Run
  └── Runs all 4 agents:
       ├── Research Agent  → uses Apify + Anthropic (Claude)
       ├── Creative Agent  → uses Gemini + Fal.ai
       ├── Scheduler Agent → uses Ayrshare (posting)
       └── Engagement Agent→ uses Gemini + Ayrshare (replies)

Supabase
  └── Stores: content_briefs, assets, scheduled_posts, brand_knowledge, post_analytics

Fal.ai
  └── Generates: Kling 3.0 videos, Flux 1.1 images, Veo 3.1 hero videos

Ayrshare
  └── Posts content to: Instagram, TikTok, Pinterest, Facebook
  └── Receives: incoming comments + DMs → triggers Engagement Agent

Windsor.ai
  └── Pulls analytics from: Instagram, TikTok, Pinterest, Facebook, Shopify
  └── Data stored in Supabase post_analytics → powers dashboard KPIs
```

---

## Credentials to Collect (Add to .env)

Once each account is created, grab these keys and store them securely:

| Account | Key to Collect | Where to Find It |
|---|---|---|
| Supabase | `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` | Settings → API |
| Windsor.ai | `WINDSOR_API_KEY` | Account → API settings |
| Apify | `APIFY_TOKEN` | Settings → Integrations → API tokens |
| Ayrshare | `AYRSHARE_API_KEY` | Dashboard → API Key |
| Fal.ai | `FAL_KEY` | Dashboard → API Keys |
| Anthropic | `ANTHROPIC_API_KEY` | console.anthropic.com → API Keys |
| Google AI Studio | `GEMINI_API_KEY` | aistudio.google.com → Get API key |
| Upstash | `QSTASH_TOKEN` + `QSTASH_CURRENT_SIGNING_KEY` + `QSTASH_NEXT_SIGNING_KEY` | Upstash Console → QStash |
| Google Cloud | No key — authenticate via `gcloud auth login` CLI | — |
| Vercel | No key — deploy via `vercel` CLI or GitHub integration | — |

---

## Priority Order to Create

```
Step 1 (Do now — free or quick):
  □ GitHub — create repo
  □ Anthropic — get API key (console.anthropic.com)
  □ Google AI Studio — get Gemini key (free, instant)

Step 2 (Before building agents):
  □ Ayrshare — Business plan ($29/mo)
  □ Fal.ai — fund account (~$20)
  □ Upstash — QStash account

Step 3 (Before deploying):
  □ Google Cloud — create project, enable Cloud Run
  □ Vercel — connect to GitHub repo

Step 4 (Already done — just get keys):
  □ Supabase — copy URL + service role key
  □ Windsor.ai — copy API key
  □ Apify — copy API token
```

---

*RoyalishVeda Agentic System — Production Accounts v1.0 — March 2026*
