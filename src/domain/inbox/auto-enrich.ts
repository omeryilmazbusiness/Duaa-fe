import type { InboxList, InboxMessage } from "./types";

/** First page of the inbox is always Arabic-enriched on open. */
export const AUTO_ENRICH_PAGE_SIZE = 10;

/** Cap concurrent enrich calls so AI rate limits stay healthy. */
export const AUTO_ENRICH_CONCURRENCY = 3;

/**
 * A message is ready for Arabic GM triage when the list summary and full
 * body translation are both present. Sent mail is never auto-enriched.
 */
export function needsArabicEnrichment(message: InboxMessage): boolean {
  if (!message.id) return false;
  if (message.folder === "sent") return false;
  return !(message.summaryAr.trim() && message.bodyAr.trim());
}

/**
 * Selects the first N inbox rows shown on open that still need Arabic AI.
 * Order follows the list as returned by the API (newest first).
 */
export function selectAutoEnrichTargets(
  messages: readonly InboxMessage[],
  limit: number = AUTO_ENRICH_PAGE_SIZE,
): string[] {
  const page = messages.slice(0, Math.max(0, limit));
  const ids: string[] = [];
  for (const message of page) {
    if (needsArabicEnrichment(message)) ids.push(message.id);
  }
  return ids;
}

/** Immutable cache merge after a single enrich response. */
export function mergeEnrichedMessage(list: InboxList, message: InboxMessage): InboxList {
  const idx = list.messages.findIndex((m) => m.id === message.id);
  if (idx < 0) {
    return { ...list, messages: [message, ...list.messages] };
  }
  const messages = list.messages.slice();
  messages[idx] = message;
  return { ...list, messages };
}

/**
 * Runs async work over items with a fixed concurrency pool.
 * Stops scheduling new work once `shouldContinue` returns false.
 */
export async function mapPool<T>(
  items: readonly T[],
  concurrency: number,
  worker: (item: T) => Promise<void>,
  shouldContinue: () => boolean = () => true,
): Promise<void> {
  if (items.length === 0) return;
  const queue = items.slice();
  const runners = Array.from({ length: Math.min(Math.max(1, concurrency), queue.length) }, async () => {
    while (queue.length > 0) {
      if (!shouldContinue()) return;
      const next = queue.shift();
      if (next === undefined) return;
      await worker(next);
    }
  });
  await Promise.all(runners);
}
