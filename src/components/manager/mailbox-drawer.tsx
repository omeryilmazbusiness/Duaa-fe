"use client";

import {
  Archive,
  FileText,
  Inbox,
  MailPlus,
  Send,
  ShieldAlert,
  Trash2,
  type LucideIcon,
} from "lucide-react";
import type { InboxFolder } from "@/domain/inbox/types";
import type { Messages } from "@/lib/i18n";
import { cn } from "@/lib/utils";

const FOLDERS: { id: InboxFolder; icon: LucideIcon; label: (t: Messages) => string }[] = [
  { id: "inbox", icon: Inbox, label: (t) => t.inboxFolderInbox },
  { id: "sent", icon: Send, label: (t) => t.inboxFolderSent },
  { id: "drafts", icon: FileText, label: (t) => t.inboxFolderDrafts },
  { id: "archive", icon: Archive, label: (t) => t.inboxFolderArchive },
  { id: "spam", icon: ShieldAlert, label: (t) => t.inboxFolderSpam },
  { id: "trash", icon: Trash2, label: (t) => t.inboxFolderTrash },
];

export function MailboxDrawerPanel({
  t,
  email,
  displayName,
  activeFolder,
  counts,
  onSelectFolder,
  onCompose,
}: {
  t: Messages;
  email?: string;
  displayName?: string;
  activeFolder: string;
  counts?: Partial<Record<string, number>>;
  onSelectFolder: (folder: InboxFolder) => void;
  onCompose?: () => void;
}) {
  return (
    <div className="flex h-full flex-col bg-[#F8F9FA] text-zinc-900">
      <div className="border-b border-zinc-200/80 px-4 pb-4 pt-5">
        <div className="flex items-center gap-3">
          <span className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-gradient-to-br from-sky-500 to-indigo-500 text-[15px] font-semibold text-white shadow-sm">
            {(displayName || email || "M").trim().slice(0, 1).toUpperCase()}
          </span>
          <div className="min-w-0">
            <p className="truncate text-[15px] font-semibold tracking-tight text-zinc-950">
              {displayName || t.inboxTitle}
            </p>
            <p className="truncate text-[12px] text-zinc-500">{email || t.inboxConnectTitle}</p>
          </div>
        </div>
        {onCompose ? (
          <button
            type="button"
            onClick={onCompose}
            className="mt-4 inline-flex h-10 w-full items-center justify-center gap-2 rounded-full bg-white text-[13px] font-semibold text-zinc-800 shadow-[0_1px_2px_rgba(15,23,42,0.06)] ring-1 ring-inset ring-zinc-200/80 transition active:scale-[0.99]"
          >
            <MailPlus className="h-4 w-4" strokeWidth={1.9} />
            {t.inboxNewEmail}
          </button>
        ) : null}
      </div>

      <nav className="flex-1 overflow-y-auto px-2 py-3" aria-label={t.inboxTitle}>
        <ul className="space-y-0.5">
          {FOLDERS.map((item) => {
            const Icon = item.icon;
            const count = counts?.[item.id] ?? 0;
            const selected = activeFolder === item.id;
            return (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => onSelectFolder(item.id)}
                  className={cn(
                    "flex w-full items-center gap-3 rounded-r-full rounded-l-lg px-3 py-2.5 text-start transition",
                    selected ? "bg-[#D3E3FD] text-[#041E49]" : "text-zinc-700 active:bg-zinc-200/60",
                  )}
                >
                  <Icon
                    className={cn("h-[18px] w-[18px] shrink-0", selected ? "text-[#041E49]" : "text-zinc-500")}
                    strokeWidth={selected ? 2.1 : 1.85}
                  />
                  <span className={cn("min-w-0 flex-1 truncate text-[14px]", selected ? "font-semibold" : "font-medium")}>
                    {item.label(t)}
                  </span>
                  {count > 0 ? (
                    <span
                      className={cn(
                        "tabular-nums text-[12px] font-semibold",
                        selected ? "text-[#041E49]/80" : "text-zinc-500",
                      )}
                    >
                      {count}
                    </span>
                  ) : null}
                </button>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}
