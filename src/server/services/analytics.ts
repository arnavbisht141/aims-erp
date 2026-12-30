import "server-only";

/**
 * Product analytics (docs/07 §2: adoption is the success metric). Events are sent from the server to
 * PostHog's capture API when NEXT_PUBLIC_POSTHOG_KEY is set, so there's no tracking script, no cookie
 * banner and nothing a member's browser has to download. Weekly actives don't depend on this at all:
 * the admin "Society health" page reads members.last_seen_at.
 *
 * Privacy: identify by member ID only. Never send names, emails, roll numbers or free text.
 */
export type AnalyticsProps = Record<string, string | number | boolean | null>;

export async function track(memberId: string, event: string, properties: AnalyticsProps = {}): Promise<void> {
  if (process.env.NODE_ENV === "test") return;
  const key = process.env.NEXT_PUBLIC_POSTHOG_KEY;
  if (!key) return;
  const host = (process.env.NEXT_PUBLIC_POSTHOG_HOST ?? "https://eu.i.posthog.com").replace(/\/$/, "");
  try {
    await fetch(`${host}/i/v0/e/`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        api_key: key,
        event,
        distinct_id: memberId,
        timestamp: new Date().toISOString(),
        properties: { ...properties, $process_person_profile: false },
      }),
      signal: AbortSignal.timeout(2500),
    });
  } catch {
    // Analytics must never break a user action.
  }
}
