import { NextRequest, NextResponse } from "next/server";
import { Client as QStashClient } from "@upstash/qstash";

const qstash = new QStashClient({ token: process.env.QSTASH_TOKEN! });

export async function POST(_req: NextRequest, { params }: { params: { id: string } }) {
  const cloudRunUrl = process.env.CLOUD_RUN_URL;
  if (!cloudRunUrl) {
    return NextResponse.json({ error: "CLOUD_RUN_URL not configured" }, { status: 500 });
  }

  try {
    const result = await qstash.publishJSON({
      url: `${cloudRunUrl}/agents/research`,
      body: {
        trigger: "manual-competitor",
        competitorId: params.id,
        timestamp: new Date().toISOString(),
      },
      retries: 2,
    });

    return NextResponse.json({ success: true, messageId: result.messageId });
  } catch (err) {
    return NextResponse.json(
      { error: String(err) },
      { status: 500 }
    );
  }
}
