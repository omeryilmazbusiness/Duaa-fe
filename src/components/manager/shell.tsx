"use client";

import { Loader2 } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { ManagerTab } from "@/domain/catalog";
import { parseInboxFolder } from "@/domain/inbox/folder";
import type { InboxFolder } from "@/domain/inbox/types";
import { resolveActiveTab, managerGuard, postLoginPath } from "@/domain/staff-scope";
import { useSwitchBusiness } from "@/components/manager/use-switch-business";
import { readSetupLater, setupPath } from "@/domain/cafe/setup";
import { AssistantWidget } from "@/components/assistant/assistant-widget";
import { ManagerDashboardHeader } from "@/components/manager/header";
import { ManagerDesktopSidebar } from "@/components/manager/sidebar";
import { ManagerTabBody } from "@/components/manager/tab-registry";
import { ManagerTabPanel } from "@/components/manager/tab-panel";
import { SettingsScreen } from "@/components/settings/settings-screen";
import { PageShell, ScreenMain } from "@/components/theme/page-shell";
import { parseSettingsPane, settingsQuery, type SettingsPane } from "@/domain/settings/pane";
import { navForTabs } from "@/lib/nav";
import { useAuth } from "@/providers/auth-provider";
import { useLocale } from "@/providers/locale-provider";
import { useQuery } from "@tanstack/react-query";
import { kernel } from "@/lib/kernel";
import { qk } from "@/lib/query-keys";

export function ManagerShell({ slug }: { slug: string }) {
  const { session, isLoading, isAuthenticated, logout } = useAuth();
  const { t } = useLocale();
  const router = useRouter();
  const params = useSearchParams();

  useEffect(() => {
    if (isLoading) return;
    if (!isAuthenticated || !session) {
      router.replace(`/${slug}/login`);
      return;
    }
    const gate = managerGuard(session.scope);
    if (gate === "staff") {
      router.replace(postLoginPath({ slug: session.workspace.slug, surface: "staff_portal" }));
    }
  }, [isLoading, isAuthenticated, session, router, slug]);

  const cafeDef = useQuery({
    queryKey: qk.cafeDefinition(session?.workspace.id ?? ""),
    queryFn: () => kernel.getCafeDefinition(session!.workspace.id),
    enabled:
      !!session &&
      session.scope === "general_manager" &&
      session.workspace.kind === "cafe",
    staleTime: 30_000,
    retry: 1,
  });

  useEffect(() => {
    if (!session || session.scope !== "general_manager" || session.workspace.kind !== "cafe") return;
    if (!cafeDef.data) return;
    if (cafeDef.data.completeness.readyForReviews) return;
    if (readSetupLater(session.workspace.id)) return;
    router.replace(setupPath(session.workspace.slug || slug));
  }, [session, cafeDef.data, router, slug]);

  const tabs = session?.tabs ?? [];
  const urlSettings = params.get("view") === "settings";
  const settingsPane = parseSettingsPane(params.get("pane"));
  const urlTab = urlSettings ? "" : resolveActiveTab(params.get("tab"), tabs, session?.defaultTab ?? "");
  const mailboxFolder = parseInboxFolder(params.get("folder"));
  const [pendingTab, setPendingTab] = useState<ManagerTab | "settings" | null>(null);

  useEffect(() => {
    if (pendingTab === "settings" && urlSettings) setPendingTab(null);
    if (pendingTab && pendingTab !== "settings" && urlTab === pendingTab) setPendingTab(null);
  }, [pendingTab, urlSettings, urlTab]);

  const settingsOpen = pendingTab === "settings" || (pendingTab === null && urlSettings);
  const pendingManagerTab =
    pendingTab !== null && pendingTab !== "settings" && tabs.includes(pendingTab) ? pendingTab : null;
  const active = settingsOpen ? "" : (pendingManagerTab ?? urlTab);

  const setTab = useCallback(
    (tab: ManagerTab) => {
      setPendingTab(tab);
      const qs = tab === "inbox" && mailboxFolder !== "inbox" ? `tab=inbox&folder=${mailboxFolder}` : `tab=${tab}`;
      router.replace(`/${slug}/manager?${qs}`, { scroll: false });
    },
    [router, slug, mailboxFolder],
  );

  const setMailboxFolder = useCallback(
    (folder: InboxFolder) => {
      setPendingTab("inbox");
      const qs = folder === "inbox" ? "tab=inbox" : `tab=inbox&folder=${folder}`;
      router.replace(`/${slug}/manager?${qs}`, { scroll: false });
    },
    [router, slug],
  );

  const openComposeMail = useCallback(() => {
    setPendingTab("inbox");
    router.replace(`/${slug}/manager?tab=inbox&compose=1`, { scroll: false });
  }, [router, slug]);

  const openSettings = useCallback(() => {
    setPendingTab("settings");
    router.replace(`/${slug}/manager?${settingsQuery("root")}`, { scroll: false });
  }, [router, slug]);

  const setSettingsPane = useCallback(
    (pane: SettingsPane) => {
      router.replace(`/${slug}/manager?${settingsQuery(pane)}`, { scroll: false });
    },
    [router, slug],
  );

  const brief = useQuery({
    queryKey: qk.brief(session?.workspace.id ?? ""),
    queryFn: () => kernel.getBrief(session!.workspace.id),
    enabled: !!session && (session.scope === "general_manager" || session.scope === "department_manager"),
  });

  const reports = useQuery({
    queryKey: qk.reports(session?.workspace.id ?? ""),
    queryFn: () => kernel.listReports(session!.workspace.id),
    enabled: !!session && (session.scope === "general_manager" || session.scope === "floor_ops"),
  });

  const inboxStatus = useQuery({
    queryKey: qk.inboxStatus(session?.workspace.id ?? ""),
    queryFn: () => kernel.getInboxStatus(session!.workspace.id),
    enabled: !!session && tabs.includes("inbox"),
    staleTime: 20_000,
  });

  const badges = useMemo<Partial<Record<ManagerTab, number>>>(() => {
    const pulse = brief.data?.pulse;
    const openReports = (reports.data ?? []).filter((r) => r.status === "open" || r.status === "assigned").length;
    return {
      today: brief.data?.isClear ? 0 : brief.data?.cards.length,
      ops: pulse?.overdueTasks,
      feedback: openReports,
      requests: openReports,
      inbox: inboxStatus.data?.unreadCount || undefined,
    };
  }, [brief.data, reports.data, inboxStatus.data?.unreadCount]);

  const handleSwitchWorkspace = useSwitchBusiness();

  const workshopGatePending =
    !!session &&
    session.scope === "general_manager" &&
    session.workspace.kind === "cafe" &&
    cafeDef.isPending &&
    !readSetupLater(session.workspace.id);

  if (isLoading || !session || workshopGatePending) {
    return (
      <div className="ios-canvas flex min-h-dvh items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-zinc-300" />
      </div>
    );
  }

  const isGm = session.scope === "general_manager";
  const workspaces = session.workspaces ?? [];
  const title = settingsOpen
    ? t.settings
    : (navForTabs(tabs).find((n) => n.id === active)?.label(t) ?? t.tabToday);

  return (
    <PageShell>
      <ManagerDesktopSidebar
        appName={session.workspace.name}
        roleLine={session.scopeLabel}
        tabs={tabs}
        activeTab={active}
        badges={badges}
        workspaces={workspaces}
        activeWorkspaceId={session.workspace.id}
        onSwitchWorkspace={isGm ? handleSwitchWorkspace : undefined}
        logoutLabel={t.logout}
        settingsLabel={isGm ? t.settings : undefined}
        settingsActive={settingsOpen}
        onTabChange={setTab}
        onSettings={isGm ? openSettings : undefined}
        onLogout={() => {
          logout();
          router.replace(`/${slug}/login`);
        }}
      />
      <div
        className={
          settingsOpen
            ? "ios-settings min-h-dvh bg-zinc-50 lg:ps-64"
            : active === "dashboard" || active === "today" || active === "ops" || active === "feedback" || active === "reservations" || active === "inbox"
              ? "min-h-dvh bg-[#F9FAFB] lg:ps-64"
              : "lg:ps-64"
        }
      >
        <ManagerDashboardHeader
          appName={session.workspace.name}
          roleLine={session.scopeLabel}
          tabs={tabs}
          activeTab={active}
          badges={badges}
          desktopTitle={title}
          workspaces={workspaces}
          activeWorkspaceId={session.workspace.id}
          onSwitchWorkspace={isGm ? handleSwitchWorkspace : undefined}
          logoutLabel={t.logout}
          settingsLabel={isGm ? t.settings : undefined}
          settingsChrome={settingsOpen}
          boardChrome={active === "dashboard" || active === "today" || active === "ops" || active === "feedback" || active === "reservations" || active === "inbox"}
          onTabChange={setTab}
          onSettings={isGm ? openSettings : undefined}
          onLogout={() => {
            logout();
            router.replace(`/${slug}/login`);
          }}
          mailboxFolder={mailboxFolder}
          mailboxEmail={inboxStatus.data?.email}
          mailboxDisplayName={inboxStatus.data?.displayName || session.workspace.name}
          mailboxCounts={inboxStatus.data?.folderCounts}
          onMailboxFolder={setMailboxFolder}
          onComposeMail={openComposeMail}
        />
        <ScreenMain
          className={
            settingsOpen
              ? "max-w-none px-4 py-5 lg:px-8"
              : active === "dashboard" || active === "today" || active === "ops" || active === "feedback" || active === "inbox"
                ? "max-w-[1400px] px-5 py-6 sm:px-8 sm:py-7 lg:px-10"
                : undefined
          }
        >
          <ManagerTabPanel tabKey={`${session.workspace.id}:${settingsOpen ? `settings:${settingsPane}` : active || "empty"}`}>
            {settingsOpen && isGm ? (
              <SettingsScreen
                session={session}
                pane={settingsPane}
                onPane={setSettingsPane}
                onLogout={() => {
                  logout();
                  router.replace(`/${slug}/login`);
                }}
              />
            ) : active ? (
              <ManagerTabBody tab={active} session={session} onOpenTab={setTab} />
            ) : null}
          </ManagerTabPanel>
        </ScreenMain>
      </div>
      {isGm ? <AssistantWidget key={session.workspace.id} session={session} /> : null}
    </PageShell>
  );
}
