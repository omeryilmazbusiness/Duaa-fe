import type { InboxFolder } from "@/domain/inbox/types";

const FOLDERS = new Set<InboxFolder>(["inbox", "sent", "drafts", "archive", "spam", "trash"]);

export function parseInboxFolder(raw: string | null | undefined): InboxFolder {
  if (!raw) return "inbox";
  const key = raw.trim().toLowerCase() as InboxFolder;
  return FOLDERS.has(key) ? key : "inbox";
}
