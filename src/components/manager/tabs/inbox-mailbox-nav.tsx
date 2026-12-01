"use client";

import {
  Archive,
  FileText,
  Inbox,
  Mail,
  Send,
  ShieldAlert,
  Trash2,
  type LucideIcon,
} from "lucide-react";
import type { InboxFolder } from "@/domain/inbox/types";
import type { Messages } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export const MAILBOX_FOLDERS: InboxFolder[] = ["inbox", "sent", "drafts", "archive", "spam", "trash"];

function folderItems(t: Messages): { id: InboxFolder; icon: LucideIcon; label: string }[] {
  return [
    { id: "inbox", icon: Inbox, label: t.inboxFolderInbox },
    { id: "sent", icon: Send, label: t.inboxFolderSent },
    { id: "drafts", icon: FileText, label: t.inboxFolderDrafts },
    { id: "archive", icon: Archive, label: t.inboxFolderArchive },
    { id: "spam", icon: ShieldAlert, label: t.inboxFolderSpam },
    { id: "trash", icon: Trash2, label: t.inboxFolderTrash },
  ];
}

export function MailboxNav({
  t,
  active,
  counts,
  onSelect,
  className,
  compact,
}: {
  t: Messages;
  active: string;
  counts?: Partial<Record<string, number>>;
  onSelect: (folder: InboxFolder) => void;
  className?: string;
  compact?: boolean;
}) {
  return (
    <nav
      className={cn(compact ? "flex gap-1 overflow-x-auto pb-1" : "flex flex-col gap-0.5 p-2", className)}
      aria-label={t.inboxTitle}
    >
      {folderItems(t).map((item) => {
        const Icon = item.icon;
        const count = counts?.[item.id] ?? 0;
        const selected = active === item.id;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => onSelect(item.id)}
            className={cn(
              "inline-flex items-center gap-2 rounded-2xl text-[13px] font-semibold transition",
              compact ? "shrink-0 px-3 py-2" : "w-full px-3 py-2.5",
              selected ? "bg-zinc-900 text-white shadow-sm" : "text-zinc-600 hover:bg-zinc-100",
            )}
          >
            <Icon className="h-4 w-4 shrink-0" strokeWidth={1.9} />
            <span className="truncate">{item.label}</span>
            {count > 0 ? (
              <span
                className={cn(
                  "ms-auto rounded-full px-1.5 py-0.5 text-[11px] tabular-nums",
                  selected ? "bg-white/15 text-white" : "bg-zinc-100 text-zinc-500",
                )}
              >
                {count}
              </span>
            ) : (
              <span className="ms-auto" />
            )}
          </button>
        );
      })}
    </nav>
  );
}

export function MessageActionBar({
  t,
  folder,
  isRead,
  busy,
  onArchive,
  onSpam,
  onTrash,
  onInbox,
  onToggleRead,
}: {
  t: Messages;
  folder: string;
  isRead: boolean;
  busy?: boolean;
  onArchive: () => void;
  onSpam: () => void;
  onTrash: () => void;
  onInbox: () => void;
  onToggleRead: () => void;
}) {
  const btn =
    "inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-[12px] font-semibold text-zinc-700 transition hover:bg-zinc-100 disabled:opacity-40";
  return (
    <div className="flex flex-wrap items-center gap-1">
      {folder !== "archive" ? (
        <button type="button" className={btn} disabled={busy} onClick={onArchive}>
          <Archive className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">{t.inboxActionArchive}</span>
        </button>
      ) : (
        <button type="button" className={btn} disabled={busy} onClick={onInbox}>
          <Inbox className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">{t.inboxActionMoveInbox}</span>
        </button>
      )}
      {folder !== "spam" ? (
        <button type="button" className={btn} disabled={busy} onClick={onSpam}>
          <ShieldAlert className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">{t.inboxActionSpam}</span>
        </button>
      ) : (
        <button type="button" className={btn} disabled={busy} onClick={onInbox}>
          <Inbox className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">{t.inboxActionNotSpam}</span>
        </button>
      )}
      <button type="button" className={btn} disabled={busy} onClick={onTrash}>
        <Trash2 className="h-3.5 w-3.5" />
        <span className="hidden sm:inline">{folder === "trash" ? t.inboxActionDeleteForever : t.inboxActionTrash}</span>
      </button>
      <button type="button" className={btn} disabled={busy} onClick={onToggleRead}>
        <Mail className="h-3.5 w-3.5" />
        <span className="hidden sm:inline">{isRead ? t.inboxActionMarkUnread : t.inboxActionMarkRead}</span>
      </button>
    </div>
  );
}
