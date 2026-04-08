# RoyalishVeda — Per-Platform Agent System + Pro Dashboard v1
_Approved: 2026-04-07_

## Summary
Full rebuild of the content pipeline and dashboard to support 5 social platforms independently (Instagram, TikTok, Pinterest, Facebook, YouTube Shorts), each with its own content calendar, agent behavior, and competitor intelligence. Replaces the minimal API-only web app with a professional dark-theme ops dashboard.

## Architecture

### Backend (Cloud Run — workers/)
- `platform-config.ts` — single source of truth for all 5 platforms (content pillars, schedules, formats, caption rules, aspect ratios)
- `research.ts` — reads competitors from Supabase DB, scrapes all 5 platform channels + Facebook Ads Library per competitor, generates briefs for all 5 platforms with competitor counter-intelligence baked in
- `creative.ts` — uses platform config for per-platform prompt tuning, aspect ratio, caption length, hashtag count
- `dispatch.ts` — adds Facebook + YouTube Shorts to schedule map + upload-post.com platform mapping
- `karma.ts` — adds Facebook + YouTube to analytics aggregation

### Frontend (Vercel — web/)
Full Next.js 14 App Router dashboard with Tailwind CSS, Supabase Realtime, dark brand theme.

**Views:**
1. Pipeline Board — 5-platform Kanban (Brief → Generating → Review → Scheduled → Live)
2. Weekly Calendar — day grid with per-platform post blocks
3. Competitor Window — CRUD table, per-platform handles, Research Now trigger
4. Analytics Strip — per-platform KPIs from Karma Agent data

### Database (Supabase)
New tables:
- `competitors` — competitor profiles with all platform handles + Facebook page ID
- `competitor_intel` — scraped intel per competitor per platform (top posts, ad creatives, AI insights)

## Platform Strategies

### Instagram — 7 posts/week
Pillars: PROOF 25% · EDUCATION 25% · RESULTS 20% · PRODUCT 20% · LIFESTYLE 10%
Schedule: Mon-Sun 7am EST | Sat 3pm EST (stories)
Formats: Reel (primary), Carousel, Static, Story

### TikTok — 5 posts/week
Pillars: HOOK 35% · EDUCATION 30% · PRODUCT 20% · RESULTS 15%
Schedule: Mon/Tue/Wed/Fri/Sun 6pm EST
Formats: Video only (9:16)

### Pinterest — 7 posts/week
Pillars: EVERGREEN/SEO 40% · PRODUCT 35% · LIFESTYLE 25%
Schedule: Daily 8pm EST
Formats: Static (primary, 2:3), Carousel

### Facebook — 3 posts/week
Pillars: EDUCATION 35% · COMMUNITY 30% · PRODUCT 20% · RESULTS 15%
Schedule: Tue/Thu/Sat 12pm EST
Formats: Video, Carousel, Static

### YouTube Shorts — 3 posts/week
Pillars: EDUCATION 40% · RESULTS 30% · PRODUCT 30%
Schedule: Mon/Wed/Fri 3pm EST
Formats: Short video (9:16, 45-60s)

## Competitor Intelligence
- `competitors` DB table with all platform handles + Facebook page ID
- Dashboard Competitor Window: add/edit/remove competitors, toggle active/inactive, Research Now button
- Research Agent scrapes: Instagram top posts, TikTok top videos, Pinterest top pins, Facebook Ads Library (active ads + spend), YouTube top Shorts
- Every brief includes `competitor_insights` counter-positioning from latest intel
