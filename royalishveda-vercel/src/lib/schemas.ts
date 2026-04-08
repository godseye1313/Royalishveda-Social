/**
 * RoyalishVeda v4.0 — Zod Schemas (Phase A1)
 *
 * All LLM output is validated against these schemas before being stored in
 * Supabase or passed to the next agent. Any parse failure throws a ZodError,
 * which is caught by the agent wrapper and triggers a retry (max 3 attempts).
 *
 * Schema hierarchy:
 *   ContentBriefSchema      — Scout Agent output
 *   CaptionSchema           — Priya Agent caption output
 *   ImagePromptSchema       — Priya Agent image/video prompt output
 *   ReflectionScoreSchema   — Priya reflection node output
 *   GuardrailResultSchema   — Claude Haiku guardrail output
 *   ApprovalPayloadSchema   — HITL approval queue entry
 *   PerformanceSignalSchema — Karma Agent distilled signal output
 *   AgentEventSchema        — Immutable audit trail payload
 */

import { z } from "zod";

// ─────────────────────────────────────────────────────────────────────────────
// Shared enums
// ─────────────────────────────────────────────────────────────────────────────

export const PlatformEnum = z.enum(["instagram", "tiktok", "pinterest"]);
export type Platform = z.infer<typeof PlatformEnum>;

export const ContentFormatEnum = z.enum(["reel", "carousel", "static", "story"]);
export type ContentFormat = z.infer<typeof ContentFormatEnum>;

export const AssetTypeEnum = z.enum(["video", "image", "caption"]);
export type AssetType = z.infer<typeof AssetTypeEnum>;

export const ApprovalStatusEnum = z.enum([
  "pending",
  "approved",
  "rejected",
  "auto_approved",
]);
export type ApprovalStatus = z.infer<typeof ApprovalStatusEnum>;

export const AgentNameEnum = z.enum([
  "scout",
  "priya",
  "dispatch",
  "nadia",
  "karma",
]);
export type AgentName = z.infer<typeof AgentNameEnum>;

// ─────────────────────────────────────────────────────────────────────────────
// Scout Agent — ContentBriefSchema
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Scout produces this JSON which is stored in the `content_briefs` table.
 * Every field is required — Scout must fully populate the brief.
 */
export const ContentBriefSchema = z.object({
  platform: PlatformEnum,
  content_format: ContentFormatEnum,
  trend_summary: z
    .string()
    .min(30, "trend_summary must be at least 30 characters")
    .max(1000),
  hook_ideas: z
    .array(z.string().min(5).max(200))
    .min(3, "At least 3 hook ideas required")
    .max(10),
  keywords: z.array(z.string().min(1).max(50)).min(3).max(20),
  competitor_posts: z.array(
    z.object({
      url: z.string().url().optional(),
      insight: z.string().min(10).max(300),
    })
  ).max(5),
  target_audience: z.string().min(10).max(200),
  brand_angle: z
    .string()
    .min(10)
    .max(200)
    .describe(
      "How this brief ties to RoyalishVeda brand pillars (Ayurveda, purity, US wellness)"
    ),
  performance_signal_applied: z
    .boolean()
    .describe("True if Karma performance signals influenced this brief"),
});

export type ContentBrief = z.infer<typeof ContentBriefSchema>;

// ─────────────────────────────────────────────────────────────────────────────
// Priya Agent — CaptionSchema
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Priya outputs this for every platform post.
 * Instagram/TikTok limit: 2200 chars. Pinterest: 500 chars.
 */
export const CaptionSchema = z.object({
  caption: z
    .string()
    .min(20, "Caption too short — minimum 20 characters")
    .max(2200, "Caption exceeds 2200 character Instagram limit"),
  caption_short: z
    .string()
    .max(500)
    .describe("Pinterest-safe version, max 500 chars")
    .optional(),
  hashtags: z
    .array(z.string().regex(/^#\w+$/, "Each hashtag must start with #"))
    .min(5, "Minimum 5 hashtags")
    .max(30, "Maximum 30 hashtags (Instagram limit)"),
  cta: z.string().min(5).max(150).describe("Call to action text"),
  alt_text: z.string().min(10).max(300).describe("Accessibility alt text for the asset"),
  discount_code: z
    .literal("ROYAL25")
    .optional()
    .describe("If a discount is mentioned it must be exactly ROYAL25"),
});

export type Caption = z.infer<typeof CaptionSchema>;

// ─────────────────────────────────────────────────────────────────────────────
// Priya Agent — ImagePromptSchema
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Priya produces this before calling Fal.ai.
 * The model_route is validated against the allowed model list.
 */
export const ImagePromptSchema = z.object({
  prompt: z
    .string()
    .min(20, "Image prompt too short")
    .max(1500, "Image prompt exceeds Fal.ai limit"),
  negative_prompt: z.string().max(500).optional(),
  model_route: z.enum([
    "fal-ai/kling-video/v2.1",
    "fal-ai/veo3",
    "fal-ai/flux-pro/v1.1-ultra",
    // fallback models — set by model-router.ts
    "fal-ai/stable-diffusion-v3-medium",
  ]),
  aspect_ratio: z.enum(["9:16", "1:1", "4:5", "16:9"]),
  duration_seconds: z.number().min(3).max(60).optional().describe("For video only"),
  platform: PlatformEnum,
  style_notes: z
    .string()
    .max(300)
    .optional()
    .describe("e.g. warm earthy tones, Ayurvedic aesthetic, premium DTC brand"),
});

export type ImagePrompt = z.infer<typeof ImagePromptSchema>;

// ─────────────────────────────────────────────────────────────────────────────
// Priya Agent — ReflectionScoreSchema (Phase B3)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Second Gemini call scores the generated caption before it proceeds.
 * If ANY score < 7 the Creative Agent regenerates the caption (max 3 retries).
 */
export const ReflectionScoreSchema = z.object({
  hook_score: z
    .number()
    .int()
    .min(1)
    .max(10)
    .describe("Does the opening line stop the scroll?"),
  brand_voice_score: z
    .number()
    .int()
    .min(1)
    .max(10)
    .describe("Does it sound like RoyalishVeda — premium, Ayurvedic, US wellness?"),
  cta_clarity_score: z
    .number()
    .int()
    .min(1)
    .max(10)
    .describe("Is the call to action clear and compelling?"),
  uniqueness_score: z
    .number()
    .int()
    .min(1)
    .max(10)
    .describe("Is this meaningfully different from generic wellness posts?"),
  suggestions: z
    .string()
    .max(500)
    .describe("Specific improvements if any score < 7"),
  passes: z
    .boolean()
    .describe("True only if ALL four scores are >= 7"),
});

export type ReflectionScore = z.infer<typeof ReflectionScoreSchema>;

// Convenience helper used by the reflection node
export const REFLECTION_PASS_THRESHOLD = 7;

export function reflectionPasses(scores: ReflectionScore): boolean {
  return (
    scores.hook_score >= REFLECTION_PASS_THRESHOLD &&
    scores.brand_voice_score >= REFLECTION_PASS_THRESHOLD &&
    scores.cta_clarity_score >= REFLECTION_PASS_THRESHOLD &&
    scores.uniqueness_score >= REFLECTION_PASS_THRESHOLD
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Guardrail — GuardrailResultSchema (Phase B4)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Claude Haiku fast-checks every caption before it enters the approval queue.
 * Violations block the post from proceeding — the agent retries with corrections.
 */
export const GuardrailResultSchema = z.object({
  passes: z.boolean().describe("True if the content passes all guardrails"),
  violations: z
    .array(
      z.object({
        type: z.enum([
          "prohibited_health_claim",  // e.g. "cures diabetes"
          "wrong_discount_code",      // must be ROYAL25
          "off_brand_tone",           // aggressive, crass, or not premium
          "competitor_mention",       // naming competitors directly
          "regulatory_risk",          // FDA-triggering language
        ]),
        excerpt: z.string().max(200).describe("The offending text snippet"),
        suggestion: z.string().max(300).describe("How to fix it"),
      })
    )
    .max(10),
  corrected_caption: z
    .string()
    .max(2200)
    .optional()
    .describe("Auto-corrected version if violations are minor and fixable"),
});

export type GuardrailResult = z.infer<typeof GuardrailResultSchema>;

// ─────────────────────────────────────────────────────────────────────────────
// HITL — ApprovalPayloadSchema (Phase A2/A4)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Payload sent to the approval_queue table and to Slack.
 */
export const ApprovalPayloadSchema = z.object({
  asset_id: z.string().uuid(),
  brief_id: z.string().uuid(),
  platform: PlatformEnum,
  caption: z.string().min(10).max(2200),
  media_url: z.string().url(),
  thumbnail_url: z.string().url().optional(),
  reflection_scores: ReflectionScoreSchema.optional(),
  scheduled_at: z
    .string()
    .datetime()
    .optional()
    .describe("Proposed posting time (ISO 8601)"),
});

export type ApprovalPayload = z.infer<typeof ApprovalPayloadSchema>;

// ─────────────────────────────────────────────────────────────────────────────
// Slack callback — SlackApprovalCallbackSchema (Phase A4)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Validated when Slack POSTs the interactive callback to /api/webhooks/approve.
 */
export const SlackApprovalCallbackSchema = z.object({
  approval_id: z.string().uuid(),
  action: z.enum(["approve", "reject"]),
  reviewer_slack_id: z.string(),
  reviewer_name: z.string().optional(),
  rejection_reason: z.string().max(500).optional(),
});

export type SlackApprovalCallback = z.infer<typeof SlackApprovalCallbackSchema>;

// ─────────────────────────────────────────────────────────────────────────────
// Karma Agent — PerformanceSignalSchema (Phase B5/B6)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Karma distils raw Ayrshare analytics into actionable signals.
 * These are stored in `performance_signals` and read by Scout each cycle.
 */
export const PerformanceSignalSchema = z.object({
  signal_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Must be YYYY-MM-DD"),
  top_hook_patterns: z
    .array(z.string().max(200))
    .min(1)
    .max(10)
    .describe("Opening lines / hooks from the day's best-performing posts"),
  top_formats: z
    .array(ContentFormatEnum)
    .min(1)
    .describe("Formats (reel/carousel/static) that outperformed today"),
  winning_platforms: z
    .array(PlatformEnum)
    .min(1)
    .describe("Platforms with highest engagement today"),
  avoid_patterns: z
    .array(z.string().max(200))
    .max(10)
    .describe("Patterns from underperforming posts to avoid"),
  daily_winner_post_id: z
    .string()
    .optional()
    .describe("Ayrshare post ID of today's top performer"),
  brief_suggestions: z
    .array(z.string().max(300))
    .min(1)
    .max(5)
    .describe("Concrete brief ideas generated from today's top performer"),
  raw_summary: z
    .record(z.unknown())
    .optional()
    .describe("Raw Ayrshare analytics payload for audit"),
});

export type PerformanceSignal = z.infer<typeof PerformanceSignalSchema>;

// ─────────────────────────────────────────────────────────────────────────────
// Agent Events — AgentEventSchema (audit trail)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Every significant agent action is written as an immutable event to `agent_events`.
 * This gives a full audit trail for debugging, compliance, and flywheel analysis.
 */
export const AgentEventSchema = z.object({
  agent_name: AgentNameEnum,
  event_type: z.enum([
    "brief_created",
    "caption_generated",
    "caption_reflected",
    "guardrail_passed",
    "guardrail_failed",
    "asset_generated",
    "approval_requested",
    "approval_received",
    "post_scheduled",
    "post_published",
    "engagement_replied",
    "analytics_pulled",
    "performance_signal_written",
    "fallback_triggered",
  ]),
  payload: z.record(z.unknown()).optional(),
});

export type AgentEvent = z.infer<typeof AgentEventSchema>;

// ─────────────────────────────────────────────────────────────────────────────
// Utility: safe parse wrapper
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Wraps Zod safeParse and throws a descriptive error on failure.
 * Use this in all agent code instead of calling .parse() directly.
 *
 * @example
 *   const brief = parseOrThrow(ContentBriefSchema, rawLLMOutput, "Scout brief");
 */
export function parseOrThrow<T>(
  schema: z.ZodSchema<T>,
  data: unknown,
  label: string
): T {
  const result = schema.safeParse(data);
  if (!result.success) {
    const issues = result.error.issues
      .map((i) => `  [${i.path.join(".")}] ${i.message}`)
      .join("\n");
    throw new Error(
      `[Zod] ${label} validation failed:\n${issues}\n\nRaw input: ${JSON.stringify(data, null, 2)}`
    );
  }
  return result.data;
}
