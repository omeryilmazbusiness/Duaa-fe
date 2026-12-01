import { describe, expect, it } from "vitest";
import { mapInboxComposeTranslate, mapInboxList, mapInboxMessage, mapInboxStatus } from "./mappers";

describe("inbox mappers", () => {
  it("maps workspace mailbox status including sealed app credentials", () => {
    const status = mapInboxStatus({
      connected: true,
      provider: "gmail",
      email: "gm@duaa-cafe.com",
      displayName: "Duaa Cafe",
      lastSyncAt: "2026-11-29T08:00:00Z",
      lastSyncStatus: "ok",
      unreadCount: 3,
      folderCounts: { inbox: 6, drafts: 1, spam: 1, trash: 1, archive: 1, sent: 1 },
      gmailReady: true,
      hasAppCredentials: true,
      redirectUrl: "http://localhost:8080/v1/inbox/gmail/callback",
    });
    expect(status).toMatchObject({
      connected: true,
      provider: "gmail",
      email: "gm@duaa-cafe.com",
      unreadCount: 3,
      folderCounts: { inbox: 6, drafts: 1, spam: 1, trash: 1, archive: 1, sent: 1 },
      gmailReady: true,
      hasAppCredentials: true,
    });
  });

  it("maps enriched Arabic fields without inventing content", () => {
    const message = mapInboxMessage({
      id: "m1",
      externalId: "g-1",
      folder: "inbox",
      fromName: "Guest",
      fromEmail: "guest@example.com",
      subject: "Late checkout",
      bodyText: "Can we stay until 14:00?",
      preview: "Can we stay",
      receivedAt: "2026-11-29T09:00:00Z",
      isRead: false,
      isFlagged: true,
      hasAttachments: false,
      category: "guest",
      summary: "Guest asks for late checkout.",
      summaryAr: "ضيف يطلب مغادرة متأخرة.",
      bodyAr: "هل يمكننا البقاء حتى الساعة ١٤:٠٠؟",
      detectedLanguage: "en",
      enriched: true,
    });
    expect(message.enriched).toBe(true);
    expect(message.summaryAr).toContain("ضيف");
    expect(message.bodyAr).toContain("١٤");
    expect(message.category).toBe("guest");
  });

  it("maps an inbox list with empty messages safely", () => {
    const list = mapInboxList({
      status: { connected: true, email: "a@b.c", unreadCount: 0, gmailReady: true },
      messages: null,
    });
    expect(list.messages).toEqual([]);
    expect(list.status.email).toBe("a@b.c");
  });

  it("maps compose translate payloads", () => {
    expect(mapInboxComposeTranslate({ translated: "Hello", targetLang: "en" })).toEqual({
      translated: "Hello",
      targetLang: "en",
    });
  });
});
