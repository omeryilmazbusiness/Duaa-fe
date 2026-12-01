"use client";

import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { LogOut, Menu } from "lucide-react";
import { useState } from "react";
import type { ManagerTab } from "@/domain/catalog";
import type { InboxFolder } from "@/domain/inbox/types";
import type { WorkspaceOption } from "@/domain/session/types";
import { DuaMark } from "@/components/brand/dua-mark";
import { LanguagePicker } from "@/components/login/language-picker";
import { ManagerAnimatedTabs } from "@/components/manager/animated-tabs";
import { MailboxDrawerPanel } from "@/components/manager/mailbox-drawer";
import { AppHeader } from "@/components/theme/page-shell";
import { Button } from "@/components/ui/button";
import { DRAWER_SPRING } from "@/lib/motion";
import { useLocale } from "@/providers/locale-provider";

export function ManagerDashboardHeader({
  appName,
  roleLine,
  tabs,
  activeTab,
  badges,
  desktopTitle,
  logoutLabel,
  settingsLabel,
  onTabChange,
  onSettings,
  onLogout,
  settingsChrome = false,
  boardChrome = false,
  mailboxFolder = "inbox",
  mailboxEmail,
  mailboxDisplayName,
  mailboxCounts,
  onMailboxFolder,
  onComposeMail,
}: {
  appName: string;
  roleLine: string;
  tabs: readonly ManagerTab[];
  activeTab: ManagerTab | "";
  badges: Partial<Record<ManagerTab, number>>;
  desktopTitle?: string;
  workspaces?: readonly WorkspaceOption[];
  activeWorkspaceId?: string;
  onSwitchWorkspace?: (workspaceId: string) => void;
  logoutLabel: string;
  settingsLabel?: string;
  onTabChange: (tab: ManagerTab) => void;
  onSettings?: () => void;
  onLogout: () => void;
  settingsChrome?: boolean;
  boardChrome?: boolean;
  mailboxFolder?: InboxFolder | string;
  mailboxEmail?: string;
  mailboxDisplayName?: string;
  mailboxCounts?: Partial<Record<string, number>>;
  onMailboxFolder?: (folder: InboxFolder) => void;
  onComposeMail?: () => void;
}) {
  const { t, dir } = useLocale();
  const reduce = useReducedMotion();
  const [open, setOpen] = useState(false);
  const hiddenX = dir === "rtl" ? "100%" : "-100%";

  return (
    <>
      <AppHeader
        hairline={false}
        className={settingsChrome || boardChrome ? "bg-[#F9FAFB]/80" : undefined}
        start={
          <>
            <button
              type="button"
              className="flex h-10 w-10 items-center justify-center rounded-2xl bg-white/40 text-zinc-900 shadow-[inset_0_1px_0_rgba(255,255,255,0.7)] backdrop-blur-md lg:hidden"
              onClick={() => setOpen(true)}
              aria-label={t.inboxTitle}
              data-testid="mailbox-menu"
            >
              <Menu className="h-5 w-5" strokeWidth={1.7} />
            </button>
            {settingsChrome ? null : (
              <div className="flex min-w-0 flex-1 items-center gap-2.5 lg:hidden">
                <DuaMark className="h-8 w-8 rounded-xl text-sm" />
                <div className="min-w-0">
                  <p className="truncate font-serif text-[15px] text-zinc-900">{appName}</p>
                  <p className="truncate text-[11px] text-zinc-900/45">{roleLine}</p>
                </div>
              </div>
            )}
            {settingsChrome || boardChrome ? null : (
              <p className="hidden min-w-0 flex-1 truncate font-serif text-lg text-zinc-900 lg:block">{desktopTitle}</p>
            )}
          </>
        }
        end={
          settingsChrome ? undefined : (
            <>
              <LanguagePicker />
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                onClick={onLogout}
                aria-label={logoutLabel}
                className="inline-flex"
              >
                <LogOut />
              </Button>
            </>
          )
        }
      />
      {settingsChrome ? null : (
        <div className="sticky top-14 z-10 lg:hidden">
          <div className="pointer-events-none absolute inset-x-0 -top-1 h-8 bg-gradient-to-b from-white/65 to-transparent" aria-hidden />
          <div className="relative flex justify-start px-3 pb-1.5 pt-1">
            <ManagerAnimatedTabs
              tabs={tabs}
              active={activeTab}
              badges={badges}
              onChange={onTabChange}
              settingsLabel={settingsLabel}
              settingsActive={false}
              onSettings={onSettings}
            />
          </div>
        </div>
      )}
      <AnimatePresence>
        {open ? (
          <motion.div key="mailbox-drawer" className="fixed inset-0 z-40 lg:hidden" initial={{ opacity: 1 }} exit={{ opacity: 1 }}>
            <motion.button
              type="button"
              className="absolute inset-0 bg-zinc-950/35"
              onClick={() => setOpen(false)}
              aria-label="Close"
              initial={reduce ? false : { opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.22 }}
            />
            <motion.aside
              className="absolute inset-y-0 start-0 flex w-[min(19rem,88vw)] flex-col overflow-hidden rounded-e-[22px] bg-[#F8F9FA] shadow-[8px_0_40px_-18px_rgba(15,23,42,0.35)]"
              initial={reduce ? false : { x: hiddenX }}
              animate={{ x: 0 }}
              exit={{ x: hiddenX }}
              transition={reduce ? { duration: 0.01 } : DRAWER_SPRING}
              data-testid="mailbox-drawer"
            >
              <MailboxDrawerPanel
                t={t}
                email={mailboxEmail}
                displayName={mailboxDisplayName || appName}
                activeFolder={mailboxFolder}
                counts={mailboxCounts}
                onSelectFolder={(folder) => {
                  onMailboxFolder?.(folder);
                  setOpen(false);
                }}
                onCompose={
                  onComposeMail
                    ? () => {
                        onComposeMail();
                        setOpen(false);
                      }
                    : undefined
                }
              />
            </motion.aside>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </>
  );
}
