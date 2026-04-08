# Vercel Deployment Guide — RoyalishVeda Layer 1

This is the Next.js 15 frontend gateway. It handles cron triggers, the dashboard UI, and hands off all heavy work to Cloud Run via QStash.

---

## Prerequisites

- Cloud Run worker already deployed (Layer 3 ✅ done)
- Upstash QStash project created
- Supabase project with schema applied
- Vercel Pro account (required for cron + 60s function timeout)

---

## Step 1 — Clone & install

```bash
git clone <your-repo>
cd royalishveda-vercel
npm install
```

---

## Step 2 — Set up environment variables

```bash
cp .env.local.example .env.local
```

Fill in every value in `.env.local`. Key ones:

| Variable | Where to get it |
|---|---|
| `QSTASH_TOKEN` | Upstash Console → QStash → API Keys |
| `QSTASH_CURRENT_SIGNING_KEY` | Same page |
| `QSTASH_NEXT_SIGNING_KEY` | Same page |
| `CLOUD_RUN_URL` | GCP Console → Cloud Run → your service URL |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase → Settings → API |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase → Settings → API (keep secret!) |
| `DASHBOARD_SECRET` | Run: `openssl rand -hex 32` |
| `NEXT_PUBLIC_DASHBOARD_SECRET` | Same value as `DASHBOARD_SECRET` |
| `NEXT_PUBLIC_APP_URL` | Your Vercel URL (set after first deploy) |

---

## Step 3 — Configure QStash callback URL

In Upstash Console → QStash → Settings, set the **Callback URL** to:

```
https://YOUR_VERCEL_URL/api/webhooks/qstash
```

This is how QStash notifies you when Cloud Run jobs fail or succeed.

---

## Step 4 — Deploy to Vercel

### Option A: Vercel CLI

```bash
npx vercel --prod
```

### Option B: GitHub integration

1. Push to GitHub
2. Import repo at vercel.com/new
3. Add all env vars in Vercel Dashboard → Settings → Environment Variables
4. Deploy

---

## Step 5 — Verify cron jobs

After deploy, go to:
**Vercel Dashboard → Your project → Cron Jobs**

You should see two crons:
- `/api/trigger-research` — every 6 hours
- `/api/trigger-scheduler` — every 15 minutes

Trigger them manually from the Vercel UI to confirm they fire correctly.

---

## Step 6 — Update NEXT_PUBLIC_APP_URL

Once deployed, copy your Vercel URL and update the env var:

```
NEXT_PUBLIC_APP_URL=https://royalishveda.vercel.app
```

Redeploy for QStash signature verification to work correctly.

---

## Step 7 — Test the dashboard

Navigate to `https://YOUR_VERCEL_URL/dashboard`

Try clicking **"Run Research Agent"** — you should see:
1. Toast notification with a QStash messageId
2. Cloud Run logs showing the Research Agent starting
3. A new row in `content_briefs` in Supabase

---

## API Routes Summary

| Route | Method | Trigger | Purpose |
|---|---|---|---|
| `/api/trigger-research` | GET/POST | Cron (6h) / Dashboard | Fire Research Agent |
| `/api/trigger-creative` | POST | Dashboard | Re-run Creative Agent for a brief |
| `/api/trigger-scheduler` | GET/POST | Cron (15m) / Dashboard | Publish due posts |
| `/api/agents/status` | GET | Dashboard polling | Real-time system stats |
| `/api/webhooks/qstash` | POST | QStash callback | Handle job failures |

---

## Architecture Reminder

```
Vercel Cron (/api/trigger-research every 6h)
    ↓ publishJSON()
QStash Message Queue  ← handles retries, dead-letter
    ↓ POST to Cloud Run
Cloud Run Worker (3600s timeout)
    ↓ async Fal.ai generation
Supabase (state persistence)
    ↓ Fal.ai webhook
Cloud Run resumes → compresses → stores → schedules
```

The Vercel layer NEVER runs AI workloads. It fires and forgets.
