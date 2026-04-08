/**
 * /api/agents/trigger
 *
 * Manual trigger endpoint for all agents.
 * Used by the dashboard and /settings/research "Run Research Now" button.
 *
 * Usage:
 *   POST /api/agents/trigger?agent=research
 *   POST /api/agents/trigger?agent=creative
 *   POST /api/agents/trigger?agent=analytics
 *   POST /api/agents/trigger?agent=scheduler
 *
 * Body (optional): { briefId?: string }
 *
 * Env vars required:
 *   QSTASH_TOKEN
 *   CLOUD_RUN_URL
 */

import { NextRequest, NextResponse } from "next/server";
import { Client as QStashClient } from "@upstash/qstash";

const ALLOWED_AGENTS = ["research", "creative", "manager", "scheduler", "analytics"] as const;
type AgentName = typeof ALLOWED_AGENTS[number];

export async function POST(req: NextRequest) {
  const agent = req.nextUrl.searchParams.get("agent") as AgentName | null;

  if (!agent || !ALLOWED_AGENTS.includes(agent)) {
    return NextResponse.json(
      { error: `Invalid agent. Must be one of: ${ALLOWED_AGENTS.join(", ")}` },
      { status: 400 }
    );
  }

  const cloudRunUrl = process.env.CLOUD_RUN_URL;
  const qstashToken = process.env.QSTASH_TOKEN;

  if (!cloudRunUrl || !qstashToken) {
    return NextResponse.json({ error: "Missing CLOUD_RUN_URL or QSTASH_TOKEN" }, { status: 500 });
  }

  let body: Record<string, unknown> = { trigger: "manual", timestamp: Date.now() };

  // Parse optional body
  try {
    const reqBody = await req.json().catch(() => ({}));
    if (reqBody.briefId) body.briefId = reqBody.briefId;
    if (reqBody.platforms) body.platforms = reqBody.platforms;
  } catch {
    // No body — use defaults
  }

  const qstash = new QStashClient({ token: qstashToken });

  await qstash.publishJSON({
    url:  `${cloudRunUrl}/agents/${agent}`,
    body,
  });

  console.log(`[api/agents/trigger] Triggered ${agent} agent manually`);
  return NextResponse.json({ ok: true, agent, triggered: true, timestamp: Date.now() });
}

// Also allow GET for convenience (from browser)
export async function GET(req: NextRequest) {
  return POST(req);
}
