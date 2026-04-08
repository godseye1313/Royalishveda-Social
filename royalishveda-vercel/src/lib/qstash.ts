import { Client, Receiver } from "@upstash/qstash";

// Lazy getters — env vars only required at request time, not build time.
function getQstashClient(): Client {
  if (!process.env.QSTASH_TOKEN) throw new Error("QSTASH_TOKEN is not set");
  return new Client({
    token: process.env.QSTASH_TOKEN,
    // Required for EU-region QStash accounts (eu-central-1)
    // Falls back to default US endpoint if not set
    ...(process.env.QSTASH_URL ? { baseUrl: process.env.QSTASH_URL } : {}),
  });
}

function getQstashReceiver(): Receiver {
  if (!process.env.QSTASH_CURRENT_SIGNING_KEY)
    throw new Error("QSTASH_CURRENT_SIGNING_KEY is not set");
  if (!process.env.QSTASH_NEXT_SIGNING_KEY)
    throw new Error("QSTASH_NEXT_SIGNING_KEY is not set");
  return new Receiver({
    currentSigningKey: process.env.QSTASH_CURRENT_SIGNING_KEY,
    nextSigningKey: process.env.QSTASH_NEXT_SIGNING_KEY,
  });
}

// Lazy proxy so imports don't fail at build time
export const qstash = new Proxy({} as Client, {
  get(_t, prop) {
    return (getQstashClient() as unknown as Record<string | symbol, unknown>)[prop];
  },
});

export const qstashReceiver = new Proxy({} as Receiver, {
  get(_t, prop) {
    return (getQstashReceiver() as unknown as Record<string | symbol, unknown>)[prop];
  },
});

// Cloud Run base URL — all agent routes live here
export const CLOUD_RUN_URL = process.env.CLOUD_RUN_URL!;

// Helper: dispatch a job to a Cloud Run agent endpoint
export async function dispatchToAgent(
  agentPath: string,
  body: Record<string, unknown>,
  options?: { retries?: number; delaySeconds?: number }
): Promise<string> {
  const secret = process.env.CLOUD_RUN_SECRET;
  const response = await qstash.publishJSON({
    url: `${CLOUD_RUN_URL}${agentPath}`,
    body,
    retries: options?.retries ?? 3,
    delay: options?.delaySeconds,
    ...(secret ? { headers: { Authorization: `Bearer ${secret}` } } : {}),
  });
  return response.messageId;
}
