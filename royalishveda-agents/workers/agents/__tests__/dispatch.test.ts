/**
 * Dispatch Agent (v4.0) — TDD Test Suite
 * Updated to use upload-post.com instead of Ayrshare.
 * Run: npm test
 */

// ─── Mock Supabase ────────────────────────────────────────────────────────────

const mockSupabaseFrom = jest.fn();
const mockSupabaseInsert = jest.fn();
const mockSupabaseUpdate = jest.fn();
const mockSupabaseSelect = jest.fn();
const mockSupabaseSingle = jest.fn();
const mockSupabaseEq = jest.fn();
const mockSupabaseRpc = jest.fn();

jest.mock("@supabase/supabase-js", () => ({
  createClient: jest.fn(() => ({
    from: mockSupabaseFrom,
    rpc: mockSupabaseRpc,
  })),
}));

// ─── Mock fetch (upload-post.com calls) ──────────────────────────────────────

const mockFetch = jest.fn();
global.fetch = mockFetch;

// ─── Helpers ─────────────────────────────────────────────────────────────────

function makeAsset(overrides: Partial<MockAsset> = {}): MockAsset {
  return {
    id: "asset-uuid-1",
    brief_id: "brief-uuid-1",
    platform: "instagram",
    asset_type: "video",
    storage_url: "https://storage.supabase.co/media/assets/request-id/compressed.mp4",
    approval_status: "approved",
    content_briefs: {
      checkpoint_state: {
        caption: {
          caption: "Ancient Himalayan Shilajit — 3,000 years of wisdom.",
          hashtags: ["royalishveda", "shilajit", "ayurveda"],
          cta: "Use code ROYAL25 for 25% off. Link in bio.",
          alt_text: "Dark amber shilajit resin on stone",
          image_prompt: "cinematic shot",
          content_type: "reel",
        },
        reflectionScores: { hook_score: 8, brand_voice_score: 9, cta_clarity_score: 9, uniqueness_score: 8, suggestions: "" },
      },
    },
    ...overrides,
  };
}

interface MockAsset {
  id: string;
  brief_id: string;
  platform: string;
  asset_type: string;
  storage_url: string | null;
  approval_status: string;
  content_briefs: Record<string, unknown> | null;
}

function setupSupabaseMock(asset: MockAsset | null, insertError?: string) {
  const chain = {
    select: jest.fn().mockReturnThis(),
    eq: jest.fn().mockReturnThis(),
    single: jest.fn().mockResolvedValue({
      data: asset,
      error: asset ? null : { message: "Asset not found" },
    }),
    insert: jest.fn().mockResolvedValue({
      data: [{ id: "scheduled-post-uuid" }],
      error: insertError ? { message: insertError } : null,
    }),
    update: jest.fn().mockReturnThis(),
  };

  mockSupabaseFrom.mockReturnValue(chain);
  return chain;
}

// upload-post.com returns:
//   scheduled (202): { success: true, job_id: "...", scheduled_date: "...", platforms: [...] }
//   immediate (200): { success: true, uploaded_posts: [{ platform, url, post_id }] }
//   error:           { success: false, error: "..." }
function setupUploadPostMock(success = true, postId = "up-post-id-123") {
  mockFetch.mockResolvedValue({
    ok: success,
    status: success ? 202 : 422,
    json: jest.fn().mockResolvedValue(
      success
        ? { success: true, job_id: postId }
        : { success: false, error: "Invalid media URL" }
    ),
  });
}

// ─── Import the module under test ─────────────────────────────────────────────

import { runDispatchAgent, calculateScheduleTime } from "../dispatch";

// ─────────────────────────────────────────────────────────────────────────────

beforeEach(() => {
  process.env.SUPABASE_URL = "https://test.supabase.co";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-key";
  process.env.UPLOAD_POST_API_KEY = "test-upload-post-key";
  process.env.UPLOAD_POST_USER = "royalishveda";
  process.env.CLOUD_RUN_URL = "https://royalishveda-agents-test.run.app";
});

// ─── TEST SUITE 1: Asset Loading ──────────────────────────────────────────────

describe("Dispatch Agent — load_asset", () => {
  test("loads asset and brief from Supabase by assetId", async () => {
    setupSupabaseMock(makeAsset());
    setupUploadPostMock();

    const result = await runDispatchAgent("asset-uuid-1", "instagram");

    expect(mockSupabaseFrom).toHaveBeenCalledWith("assets");
    expect(result.status).toBe("dispatched");
    expect(result.assetId).toBe("asset-uuid-1");
  });

  test("skips (no throw) if asset storage_url is missing", async () => {
    setupSupabaseMock(makeAsset({ storage_url: null }));

    const result = await runDispatchAgent("asset-uuid-1", "instagram");

    expect(result.status).toBe("skipped");
    expect(result.reason).toMatch(/storage_url/i);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  test("skips (no throw) if caption checkpoint is missing", async () => {
    setupSupabaseMock(makeAsset({ content_briefs: null }));

    const result = await runDispatchAgent("asset-uuid-1", "instagram");

    expect(result.status).toBe("skipped");
    expect(result.reason).toMatch(/caption|checkpoint/i);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  test("throws if Supabase asset lookup fails (so QStash retries)", async () => {
    setupSupabaseMock(null);

    await expect(runDispatchAgent("bad-uuid", "instagram")).rejects.toThrow(
      /asset not found/i
    );
  });
});

// ─── TEST SUITE 2: Schedule Time Calculation ──────────────────────────────────

describe("Dispatch Agent — calculateScheduleTime", () => {
  test("returns 7:00 AM EST for instagram when current time is before 7am EST", () => {
    // Mock: current time = 5:00 AM EST (10:00 UTC)
    const now = new Date("2026-04-06T10:00:00Z"); // 6am EST
    const scheduleDate = calculateScheduleTime("instagram", now);
    const parsed = new Date(scheduleDate!);

    // Should be today at 7:00 AM EST = 12:00 UTC
    expect(parsed.getUTCHours()).toBe(12);
    expect(parsed.getUTCMinutes()).toBe(0);
  });

  test("returns next day 7:00 AM EST for instagram when current time is already past 7am EST", () => {
    // Mock: current time = 9:00 AM EST (14:00 UTC) — past the 7am window
    const now = new Date("2026-04-06T14:00:00Z");
    const scheduleDate = calculateScheduleTime("instagram", now);
    const parsed = new Date(scheduleDate!);

    // Should be tomorrow at 7:00 AM EST = 2026-04-07T12:00:00Z
    expect(parsed.getUTCDate()).toBe(7);
    expect(parsed.getUTCHours()).toBe(12);
  });

  test("returns 6:00 PM EST for tiktok", () => {
    const now = new Date("2026-04-06T10:00:00Z"); // 6am EST — before 6pm window
    const scheduleDate = calculateScheduleTime("tiktok", now);
    const parsed = new Date(scheduleDate!);

    // 6:00 PM EST = 23:00 UTC
    expect(parsed.getUTCHours()).toBe(23);
  });

  test("returns 8:00 PM EST for pinterest", () => {
    const now = new Date("2026-04-06T10:00:00Z");
    const scheduleDate = calculateScheduleTime("pinterest", now);
    const parsed = new Date(scheduleDate!);

    // 8:00 PM EST (UTC-5 in April it's EDT = UTC-4) = 00:00 UTC next day
    expect(parsed.getUTCHours()).toBe(0);
  });
});

// ─── TEST SUITE 3: Post Formatting ────────────────────────────────────────────

describe("Dispatch Agent — format_post", () => {
  test("calls upload-post.com /upload for video with correct FormData fields", async () => {
    setupSupabaseMock(makeAsset({ platform: "instagram", asset_type: "video" }));
    setupUploadPostMock();

    await runDispatchAgent("asset-uuid-1", "instagram");

    const [url, options] = mockFetch.mock.calls[0];
    expect(url).toContain("api.uploadpost.com/upload");

    const body = options.body as FormData;
    expect(body.get("platform[]")).toBe("instagram");
    expect(body.get("video")).toBe(
      "https://storage.supabase.co/media/assets/request-id/compressed.mp4"
    );
    expect((body.get("title") as string)).toContain("ROYAL25");
    expect((body.get("title") as string)).toContain("#royalishveda");
  });

  test("calls upload-post.com /upload_photos for image assets", async () => {
    setupSupabaseMock(makeAsset({ platform: "instagram", asset_type: "image" }));
    setupUploadPostMock();

    await runDispatchAgent("asset-uuid-1", "instagram");

    const [url, options] = mockFetch.mock.calls[0];
    expect(url).toContain("api.uploadpost.com/upload_photos");

    const body = options.body as FormData;
    expect(body.get("photos[]")).toBe(
      "https://storage.supabase.co/media/assets/request-id/compressed.mp4"
    );
  });

  test("adds pinterest_link for Pinterest posts", async () => {
    setupSupabaseMock(makeAsset({ platform: "pinterest", asset_type: "image" }));
    setupUploadPostMock();

    await runDispatchAgent("asset-uuid-1", "pinterest");

    const [, options] = mockFetch.mock.calls[0];
    const body = options.body as FormData;
    expect(body.get("pinterest_link")).toBe("https://royalishveda.com");
  });

  test("sets user field from UPLOAD_POST_USER env", async () => {
    setupSupabaseMock(makeAsset());
    setupUploadPostMock();

    await runDispatchAgent("asset-uuid-1", "instagram");

    const [, options] = mockFetch.mock.calls[0];
    const body = options.body as FormData;
    expect(body.get("user")).toBe("royalishveda");
  });
});

// ─── TEST SUITE 4: upload-post.com Integration ───────────────────────────────

describe("Dispatch Agent — post_to_upload_post", () => {
  test("sends x-api-key header with UPLOAD_POST_API_KEY", async () => {
    setupSupabaseMock(makeAsset());
    setupUploadPostMock();

    await runDispatchAgent("asset-uuid-1", "instagram");

    const [, options] = mockFetch.mock.calls[0];
    expect(options.headers["x-api-key"]).toBe("test-upload-post-key");
  });

  test("throws on upload-post.com non-ok HTTP response (so QStash will retry)", async () => {
    setupSupabaseMock(makeAsset());
    setupUploadPostMock(false);

    await expect(runDispatchAgent("asset-uuid-1", "instagram")).rejects.toThrow(
      /upload-post\.com error/i
    );
  });

  test("throws on upload-post.com success:false in JSON body", async () => {
    setupSupabaseMock(makeAsset());
    mockFetch.mockResolvedValue({
      ok: true,
      status: 200,
      json: jest.fn().mockResolvedValue({ success: false, error: "Rate limited" }),
    });

    await expect(runDispatchAgent("asset-uuid-1", "instagram")).rejects.toThrow(
      /rate limited/i
    );
  });

  test("extracts job_id from scheduled response", async () => {
    setupSupabaseMock(makeAsset());
    setupUploadPostMock(true, "job-abc-789");

    const result = await runDispatchAgent("asset-uuid-1", "instagram");

    expect(result.ayrshare_post_id).toBe("job-abc-789");
  });

  test("extracts post_id from immediate (sync) response", async () => {
    setupSupabaseMock(makeAsset());
    mockFetch.mockResolvedValue({
      ok: true,
      status: 200,
      json: jest.fn().mockResolvedValue({
        success: true,
        uploaded_posts: [{ platform: "instagram", url: "https://instagram.com/p/abc", post_id: "ig-native-456" }],
      }),
    });

    const result = await runDispatchAgent("asset-uuid-1", "instagram");

    expect(result.ayrshare_post_id).toBe("ig-native-456");
  });
});

// ─── TEST SUITE 5: Database Writes ───────────────────────────────────────────

describe("Dispatch Agent — save_and_log", () => {
  test("inserts record into scheduled_posts on success", async () => {
    const chain = setupSupabaseMock(makeAsset());
    setupUploadPostMock(true, "up-instagram-456");

    await runDispatchAgent("asset-uuid-1", "instagram");

    const insertCall = chain.insert.mock.calls.find(() => true);
    expect(insertCall).toBeDefined();
    const insertedRow = insertCall[0];
    expect(insertedRow.ayrshare_post_id).toBe("up-instagram-456");
    expect(insertedRow.platform).toBe("instagram");
    expect(insertedRow.asset_id).toBe("asset-uuid-1");
  });

  test("logs dispatch_complete event to agent_events", async () => {
    setupSupabaseMock(makeAsset());
    setupUploadPostMock();

    await runDispatchAgent("asset-uuid-1", "instagram");

    const agentEventInsert = mockSupabaseFrom.mock.calls.find(
      (call) => call[0] === "agent_events"
    );
    expect(agentEventInsert).toBeDefined();
  });

  test("returns summary with status:dispatched + ayrshare_post_id on success", async () => {
    setupSupabaseMock(makeAsset());
    setupUploadPostMock(true, "up-post-789");

    const result = await runDispatchAgent("asset-uuid-1", "instagram");

    expect(result.status).toBe("dispatched");
    expect(result.ayrshare_post_id).toBe("up-post-789");
    expect(result.platform).toBe("instagram");
    expect(typeof result.durationMs).toBe("number");
  });
});
