# Design: Dispatch Agent v4.0 + Full Stack Deploy

**Date:** 2026-04-06
**Status:** Approved — ready for implementation
**Author:** Claude (brainstorming skill)

---

## Problem

The flywheel is broken. Posts get approved in Slack but `/agents/scheduler` returns `"phase-3-coming-soon"`. No post has ever been published. The full v4.0 stack (TypeScript, Priya with reflection/guardrail/dedup, Karma analytics, competitor intelligence) is built but undeployed.

---

## Decision

**Option A: Port + Deploy v4.0 stack in one shot.**

Write `dispatch.ts`, wire it into `server.js`, add jest tests, compile, deploy to Cloud Run. Everything goes live together.

Rejected alternatives:
- **Option B (patch JS workers)**: Leaves two diverging codebases. Tech debt accumulates.
- **Option C (dashboard first)**: War room with no data is meaningless. Fix the pipeline first.

---

## Architecture

### Dispatch Agent Input

QStash POSTs to `/agents/scheduler` after HITL approval:

```json
{
  "assetId": "uuid",
  "platform": "instagram | tiktok | pinterest",
  "triggeredAt": "ISO timestamp",
  "source": "hitl_approval"
}
```

### Pipeline (5 nodes)

```
load_asset
  → reads assets table (storage_url, asset_type)
  → reads content_briefs via brief_id (checkpoint_state.caption for full caption object)
  → throws if storage_url is missing (no retry)

calculate_schedule_time
  → platform-optimal EST windows: instagram=07:00, tiktok=18:00, pinterest=20:00
  → if current time already past today's window → schedule next day
  → returns scheduleDate as ISO string (or null for immediate post)

format_post
  → caption: checkpoint_state.caption.caption + "\n\n" + hashtags + "\n\n" + cta
  → Pinterest: add title (first 100 chars of caption) + link (royalishveda.com)
  → TikTok video: set isVideo: true

post_to_ayrshare
  → POST https://app.ayrshare.com/api/post
  → body: { post, platforms: [platform], mediaUrls: [storageUrl], scheduleDate? }
  → returns { postId, status }
  → throws on Ayrshare error (QStash retries up to 3x)

save_and_log
  → INSERT scheduled_posts: (asset_id, platform, scheduled_at, caption, hashtags, status='posted'|'scheduled', ayrshare_post_id)
  → UPDATE assets: approval_status = 'dispatched'
  → INSERT agent_events: (dispatch_complete, { asset_id, platform, ayrshare_post_id, schedule_time })
```

### Schedule Time Logic

```typescript
const PLATFORM_SCHEDULE: Record<string, { hour: number; minute: number }> = {
  instagram: { hour: 7,  minute: 0  },  // 7:00 AM EST
  tiktok:    { hour: 18, minute: 0  },  // 6:00 PM EST
  pinterest: { hour: 20, minute: 0  },  // 8:00 PM EST
};

// If current EST time already past today's window → next day
// Returns ISO string for Ayrshare scheduleDate, or null for immediate
```

### Error Handling

| Scenario | Action |
|---|---|
| `storage_url` missing | Log `dispatch_skipped` event, return early (no throw) |
| `checkpoint_state.caption` missing | Log `dispatch_skipped`, asset needs regeneration |
| Ayrshare 4xx/5xx | Throw (QStash retries 3x with exponential backoff) |
| Ayrshare returns `status: "error"` | Throw (same) |
| `platform` not in allowed list | Log warning, return early |

### Database

Reads: `assets`, `content_briefs`
Writes: `scheduled_posts`, `agent_events`
Updates: `assets.approval_status = 'dispatched'`

No new tables needed — `scheduled_posts` already exists in v4.0 schema.

---

## Files to Create/Change

| File | Action |
|---|---|
| `workers/agents/dispatch.ts` | CREATE — new Dispatch Agent |
| `workers/server.js` | CHANGE — replace stub with `runDispatchAgent` |
| `workers/package.json` | CHANGE — add `jest`, `ts-jest`, `@types/jest` |
| `workers/jest.config.js` | CREATE — jest config for ts-jest |
| `workers/agents/__tests__/dispatch.test.ts` | CREATE — TDD tests (RED first) |

---

## TDD Test Plan

Tests to write (all failing before implementation):

1. `loads asset and brief from Supabase by assetId`
2. `skips post if storage_url is missing (no throw)`
3. `skips post if caption checkpoint is missing (no throw)`
4. `calculates correct schedule time for instagram (7am EST, next day if past)`
5. `calculates correct schedule time for tiktok (6pm EST)`
6. `calculates correct schedule time for pinterest (8pm EST)`
7. `formats post correctly for Pinterest (adds title + link)`
8. `formats post correctly for TikTok video (sets isVideo: true)`
9. `calls Ayrshare POST /api/post with correct body`
10. `inserts scheduled_posts record with ayrshare_post_id on success`
11. `throws on Ayrshare error (allows QStash retry)`
12. `logs dispatch_complete event to agent_events`

---

## Full Deploy Sequence

After Dispatch Agent is green:

1. `npm run build` (tsc → dist/)
2. `node --check dist/agents/dispatch.js dist/agents/karma.js dist/agents/manager.js`
3. `gcloud run deploy royalishveda-agents --source=. --region=us-central1 --quiet`
4. Verify `/health` endpoint shows all 5 agents ✅
5. Trigger test run via dashboard → verify full pipeline (Scout → Priya → HITL → Dispatch)

Then deploy `royalishveda-vercel`:
1. `vercel deploy --prod` from `royalishveda-vercel/`
2. Set env vars in Vercel dashboard
3. Enable Supabase Realtime on `approval_queue` table

---

## Cost Impact

Each dispatch: ~$0 (Ayrshare included in plan, Supabase writes are negligible)
Unlocks: The entire flywheel. Karma can now collect real performance data → feeds Scout with signals → better briefs → better content.

---

*Spec written by Claude using /superpowers-brainstorming — 2026-04-06*
