/**
 * RoyalishVeda — Shared Agent Error Handler
 *
 * Dead-letter queue pattern: after QStash exhausts retries (3x),
 * we write the failed job to `failed_jobs` and alert on Slack.
 *
 * Usage in every agent's catch block:
 *   await handleAgentError("research", req.body, err, supabase);
 */

const SLACK_API = "https://slack.com/api";

/**
 * @param {string} agentName  - "research" | "creative" | "manager" | "scheduler" | "analytics"
 * @param {object} payload    - The original request body (for debugging)
 * @param {Error}  error      - The caught error
 * @param {object} supabase   - Supabase client instance
 * @param {object} [headers]  - Optional: request headers (for QStash retry count)
 */
export async function handleAgentError(agentName, payload, error, supabase, headers = {}) {
  console.error(`[${agentName}] Error:`, error.message);

  // Check QStash retry count from headers
  const retryCount = parseInt(
    headers?.["upstash-retried"] ?? payload?.headers?.["upstash-retried"] ?? "0"
  );

  // On final retry (3rd attempt, 0-indexed = 2), write to dead-letter queue
  if (retryCount >= 2) {
    try {
      // 1. Write to failed_jobs table
      await supabase.from("failed_jobs").insert({
        agent:         agentName,
        payload:       typeof payload === "object" ? payload : { raw: String(payload) },
        error_message: error.message,
        retry_count:   retryCount + 1,
      });

      // 2. Alert in Slack
      const slackToken = process.env.SLACK_BOT_TOKEN;
      const channelId  = process.env.SLACK_CHANNEL_ID;

      if (slackToken && channelId) {
        await fetch(`${SLACK_API}/chat.postMessage`, {
          method:  "POST",
          headers: {
            "Content-Type":  "application/json; charset=utf-8",
            "Authorization": `Bearer ${slackToken}`,
          },
          body: JSON.stringify({
            channel: channelId,
            text: [
              `:rotating_light: *Job Failed After ${retryCount + 1} Retries*`,
              `*Agent:* ${agentName}`,
              `*Error:* ${error.message}`,
              `*Time:* ${new Date().toISOString()}`,
              `Check \`failed_jobs\` table in Supabase for payload.`,
            ].join("\n"),
          }),
        });
      }

      console.error(`[${agentName}] Written to failed_jobs dead-letter queue`);
    } catch (dlqErr) {
      // Don't throw — the original error is more important
      console.error(`[${agentName}] Failed to write to dead-letter queue:`, dlqErr.message);
    }
  } else {
    console.warn(`[${agentName}] Retry ${retryCount + 1}/3 — QStash will retry`);
  }
}
