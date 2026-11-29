import { describe, expect, it } from "vitest";
import {
  arabicForwardBody,
  arabicForwardSubject,
  arabicMailBody,
  arabicQuoteMessage,
  arabicReplySubject,
} from "./compose-ar";
import type { InboxMessage } from "./types";

function msg(partial: Partial<InboxMessage> = {}): InboxMessage {
  return {
    id: "1",
    externalId: "e1",
    folder: "inbox",
    fromName: "Sara Guest",
    fromEmail: "sara@example.com",
    toEmails: "gm@hotel.com",
    subject: "Late checkout",
    bodyText: "Can we stay until 14:00?",
    preview: "Can we stay",
    receivedAt: "2026-11-29T10:30:00.000Z",
    isRead: false,
    isFlagged: false,
    hasAttachments: false,
    category: "guest",
    summary: "Guest asks for late checkout.",
    summaryAr: "ضيف يطلب مغادرة متأخرة.",
    bodyAr: "هل يمكننا البقاء حتى الساعة ١٤:٠٠؟",
    detectedLanguage: "en",
    enriched: true,
    ...partial,
  };
}

describe("arabic compose scaffolds", () => {
  it("prefers bodyAr for the mail body", () => {
    expect(arabicMailBody(msg())).toContain("هل يمكننا");
    expect(arabicMailBody(msg({ bodyAr: "" }))).toBe("Can we stay until 14:00?");
  });

  it("builds Arabic reply and forward subjects without stacking prefixes", () => {
    expect(arabicReplySubject("Late checkout")).toBe("رد: Late checkout");
    expect(arabicReplySubject("Re: Late checkout")).toBe("رد: Late checkout");
    expect(arabicReplySubject("رد: Late checkout")).toBe("رد: Late checkout");
    expect(arabicForwardSubject("Late checkout")).toBe("إعادة توجيه: Late checkout");
    expect(arabicForwardSubject("Fwd: Late checkout")).toBe("إعادة توجيه: Late checkout");
  });

  it("quotes in Arabic using the Arabic body", () => {
    const quoted = arabicQuoteMessage(msg());
    expect(quoted).toContain("كتب");
    expect(quoted).toContain("Sara Guest <sara@example.com>");
    expect(quoted).toContain("> هل يمكننا البقاء حتى الساعة ١٤:٠٠؟");
    expect(quoted).not.toContain("On ");
    expect(quoted).not.toContain("wrote:");
  });

  it("forwards with Arabic headers and Arabic body", () => {
    const body = arabicForwardBody(msg());
    expect(body).toContain("رسالة محوّلة");
    expect(body).toContain("من:");
    expect(body).toContain("التاريخ:");
    expect(body).toContain("الموضوع:");
    expect(body).toContain("إلى:");
    expect(body).toContain("هل يمكننا البقاء حتى الساعة ١٤:٠٠؟");
    expect(body).not.toContain("Forwarded message");
    expect(body).not.toContain("From:");
    expect(body).not.toContain("Subject:");
  });
});
