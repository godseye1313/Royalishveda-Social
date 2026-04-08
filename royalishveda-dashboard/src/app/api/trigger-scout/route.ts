import { NextResponse } from "next/server";
import { Client } from "@upstash/qstash";

const qstash = new Client({ token: process.env.QSTASH_TOKEN! });

export async function GET() {
  try {
    const { messageId } = await qstash.publishJSON({
      url: `${process.env.CLOUD_RUN_URL}/agents/research`,
      body:    { trigger: "cron", timestamp: new Date().toISOString() },
      retries: 3,
    });

    return NextResponse.json({ ok: true, messageId });
  } catch (err) {
    console.error("[trigger-scout]", err);
    return NextResponse.json({ ok: false, error: String(err) }, { status: 500 });
  }
}
