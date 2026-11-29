import type { InboxMessage } from "./types";

const REPLY_PREFIX = "رد:";
const FORWARD_PREFIX = "إعادة توجيه:";

/** Prefer the Arabic translation; fall back to the original body. */
export function arabicMailBody(message: InboxMessage): string {
  const ar = message.bodyAr.trim();
  if (ar) return ar;
  return (message.bodyText || message.preview || "").trim();
}

function withArabicPrefix(subject: string, prefix: string): string {
  const s = subject.trim();
  if (!s) return prefix;
  if (s === prefix || s.startsWith(`${prefix} `) || s.startsWith(`${prefix}\u00a0`)) return s;
  const stripped = s
    .replace(/^(re|fwd|fw)\s*:\s*/i, "")
    .replace(/^(رد|إعادة توجيه)\s*:\s*/, "")
    .trim();
  return `${prefix} ${stripped || s}`;
}

export function arabicReplySubject(subject: string): string {
  return withArabicPrefix(subject, REPLY_PREFIX);
}

export function arabicForwardSubject(subject: string): string {
  return withArabicPrefix(subject, FORWARD_PREFIX);
}

function formatArabicWhen(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("ar", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(d);
}

function formatArabicFrom(message: InboxMessage): string {
  if (message.fromName.trim()) {
    return `${message.fromName.trim()} <${message.fromEmail || "—"}>`;
  }
  return message.fromEmail.trim() || "—";
}

/** Reply scaffold: blank Arabic draft above a fully Arabic quote block. */
export function arabicQuoteMessage(message: InboxMessage): string {
  const when = formatArabicWhen(message.receivedAt);
  const from = formatArabicFrom(message);
  const quoted = arabicMailBody(message)
    .split("\n")
    .map((line) => `> ${line}`)
    .join("\n");
  return `\n\nفي ${when}، كتب ${from}:\n${quoted}`;
}

/** Forward scaffold: Arabic headers + Arabic body. */
export function arabicForwardBody(message: InboxMessage): string {
  const when = formatArabicWhen(message.receivedAt);
  const from = formatArabicFrom(message);
  const to = message.toEmails.trim() || "—";
  return [
    "",
    "",
    "---------- رسالة محوّلة ---------",
    `من: ${from}`,
    `التاريخ: ${when}`,
    `الموضوع: ${message.subject.trim() || "—"}`,
    `إلى: ${to}`,
    "",
    arabicMailBody(message),
  ].join("\n");
}
