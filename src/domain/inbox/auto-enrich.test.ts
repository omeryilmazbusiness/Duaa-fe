import { describe, expect, it, vi } from "vitest";
import {
  AUTO_ENRICH_PAGE_SIZE,
  mapPool,
  mergeEnrichedMessage,
  needsArabicEnrichment,
  selectAutoEnrichTargets,
} from "./auto-enrich";
import type { InboxList, InboxMessage } from "./types";

function msg(partial: Partial<InboxMessage> & { id: string }): InboxMessage {
  return {
    externalId: partial.id,
    folder: "inbox",
    fromName: "",
    fromEmail: "a@b.c",
    toEmails: "",
    subject: "s",
    bodyText: "hello",
    preview: "hello",
    receivedAt: "2026-11-29T10:00:00Z",
    isRead: false,
    isFlagged: false,
    hasAttachments: false,
    category: "",
    summary: "",
    summaryAr: "",
    bodyAr: "",
    detectedLanguage: "",
    enriched: false,
    ...partial,
  };
}

describe("inbox auto-enrich", () => {
  it("requires both Arabic summary and body", () => {
    expect(needsArabicEnrichment(msg({ id: "1" }))).toBe(true);
    expect(needsArabicEnrichment(msg({ id: "2", summaryAr: "مرحبا" }))).toBe(true);
    expect(needsArabicEnrichment(msg({ id: "3", bodyAr: "النص" }))).toBe(true);
    expect(needsArabicEnrichment(msg({ id: "4", summaryAr: "مرحبا", bodyAr: "النص" }))).toBe(false);
  });

  it("skips sent mail and empty ids", () => {
    expect(needsArabicEnrichment(msg({ id: "1", folder: "sent" }))).toBe(false);
    expect(needsArabicEnrichment(msg({ id: "" }))).toBe(false);
  });

  it("selects only the first page that still needs Arabic", () => {
    const messages = Array.from({ length: 14 }, (_, i) =>
      msg({
        id: `m${i + 1}`,
        summaryAr: i < 2 ? "جاهز" : "",
        bodyAr: i < 2 ? "جاهز" : "",
      }),
    );
    const targets = selectAutoEnrichTargets(messages);
    expect(targets).toHaveLength(8);
    expect(targets[0]).toBe("m3");
    expect(targets.at(-1)).toBe("m10");
    expect(targets).not.toContain("m11");
    expect(AUTO_ENRICH_PAGE_SIZE).toBe(10);
  });

  it("merges an enriched message into the list cache", () => {
    const list: InboxList = {
      status: { connected: true, unreadCount: 1, gmailReady: true },
      messages: [msg({ id: "a" }), msg({ id: "b" })],
    };
    const next = mergeEnrichedMessage(list, msg({ id: "b", summaryAr: "س", bodyAr: "ن", enriched: true }));
    expect(next.messages[1]?.summaryAr).toBe("س");
    expect(next.messages[1]?.enriched).toBe(true);
    expect(next.messages[0]?.id).toBe("a");
  });

  it("runs the worker pool with bounded concurrency", async () => {
    const seen: string[] = [];
    let active = 0;
    let peak = 0;
    await mapPool(["a", "b", "c", "d"], 2, async (id) => {
      active += 1;
      peak = Math.max(peak, active);
      await new Promise((r) => setTimeout(r, 5));
      seen.push(id);
      active -= 1;
    });
    expect(peak).toBeLessThanOrEqual(2);
    expect(seen.sort()).toEqual(["a", "b", "c", "d"]);
  });

  it("stops scheduling when shouldContinue becomes false", async () => {
    const worker = vi.fn(async () => {
      await Promise.resolve();
    });
    let tickets = 2;
    await mapPool(["1", "2", "3", "4"], 1, worker, () => {
      if (tickets <= 0) return false;
      tickets -= 1;
      return true;
    });
    expect(worker).toHaveBeenCalledTimes(2);
  });
});
