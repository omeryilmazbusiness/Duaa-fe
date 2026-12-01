"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import type { LucideIcon } from "lucide-react";
import {
  AlertCircle,
  Banknote,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Inbox,
  Languages,
  ListFilter,
  Loader2,
  Forward,
  Mail,
  MailOpen,
  MailPlus,
  Package,
  Paperclip,
  RefreshCw,
  Reply,
  Search,
  Sparkles,
  Star,
  Unplug,
  UserRound,
  X,
} from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";
import { AiMark } from "@/components/assistant/ai-mark";
import {
  AUTO_ENRICH_CONCURRENCY,
  AUTO_ENRICH_PAGE_SIZE,
  mapPool,
  mergeEnrichedMessage,
  selectAutoEnrichTargets,
} from "@/domain/inbox/auto-enrich";
import {
  arabicForwardBody,
  arabicForwardSubject,
  arabicQuoteMessage,
  arabicReplySubject,
} from "@/domain/inbox/compose-ar";
import { canStartGmailOAuth } from "@/domain/inbox/tenancy";
import { parseInboxFolder } from "@/domain/inbox/folder";
import type { InboxCategory, InboxFolder, InboxList, InboxMessage, InboxStatus } from "@/domain/inbox/types";
import { MailboxNav, MessageActionBar } from "@/components/manager/tabs/inbox-mailbox-nav";
import type { SessionPayload } from "@/domain/session/types";
import type { Messages } from "@/lib/i18n";
import { kernel } from "@/lib/kernel";
import { qk } from "@/lib/query-keys";
import { cn } from "@/lib/utils";
import { useLocale } from "@/providers/locale-provider";

type FilterKey = "all" | "unread" | "flagged" | InboxCategory;
type ComposeMode = "new" | "reply" | "forward";

const PAGE_SIZE = AUTO_ENRICH_PAGE_SIZE;
const EMPTY_MESSAGES: InboxMessage[] = [];
const soft = { type: "spring" as const, stiffness: 380, damping: 32 };

function dayKey(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

const FILTER_ICON: Record<Exclude<FilterKey, InboxCategory> | Exclude<InboxCategory, "">, LucideIcon> = {
  all: Inbox,
  unread: MailOpen,
  flagged: Star,
  guest: UserRound,
  reservation: CalendarDays,
  complaint: AlertCircle,
  supplier: Package,
  finance: Banknote,
  staff: UserRound,
  marketing: Mail,
  internal: Inbox,
  other: Mail,
};

function categoryLabel(cat: string, t: Messages): string {
  switch (cat as InboxCategory) {
    case "guest":
      return t.catGuest;
    case "reservation":
      return t.catReservation;
    case "supplier":
      return t.catSupplier;
    case "staff":
      return t.catStaff;
    case "finance":
      return t.catFinance;
    case "complaint":
      return t.catComplaint;
    case "marketing":
      return t.catMarketing;
    case "internal":
      return t.catInternal;
    case "other":
      return t.catOther;
    default:
      return "";
  }
}

function formatWhen(iso: string, locale: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  return new Intl.DateTimeFormat(locale, sameDay ? { timeStyle: "short" } : { month: "short", day: "numeric" }).format(d);
}

function matchesQuery(m: InboxMessage, q: string): boolean {
  if (!q) return true;
  const hay = [m.fromName, m.fromEmail, m.subject, m.preview, m.summary, m.summaryAr, m.bodyText, m.bodyAr]
    .join("\n")
    .toLowerCase();
  return hay.includes(q);
}

function initials(name: string, email: string): string {
  const src = (name || email || "?").trim();
  const parts = src.split(/\s+/).filter(Boolean);
  const first = parts[0]?.[0] ?? "?";
  const second = parts[1]?.[0];
  if (second) return (first + second).toUpperCase();
  return src.slice(0, 2).toUpperCase() || "?";
}

function GmailMark({ className }: { className?: string }) {
  return (
    <span className={cn("relative inline-flex h-14 w-14 items-center justify-center rounded-[22px]", className)} aria-hidden>
      <span className="absolute inset-0 rounded-[22px] bg-gradient-to-br from-rose-400 via-amber-300 to-sky-400 opacity-90 shadow-[0_16px_36px_-18px_rgba(234,67,53,0.55)]" />
      <span className="absolute inset-[1px] rounded-[21px] bg-white/25" />
      <Mail className="relative h-7 w-7 text-white drop-shadow-sm" strokeWidth={1.8} />
    </span>
  );
}

export function InboxTab({ session }: { session: SessionPayload }) {
  const { t, locale } = useLocale();
  const qc = useQueryClient();
  const reduce = useReducedMotion();
  const router = useRouter();
  const searchParams = useSearchParams();
  const wid = session.workspace.id;
  const mailboxFolder = parseInboxFolder(searchParams.get("folder"));
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [composeOpen, setComposeOpen] = useState(false);
  const [composeMode, setComposeMode] = useState<ComposeMode>("new");
  const [to, setTo] = useState("");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [englishPreview, setEnglishPreview] = useState<string | null>(null);
  const [clientId, setClientId] = useState("");
  const [clientSecret, setClientSecret] = useState("");
  const [search, setSearch] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [filter, setFilter] = useState<FilterKey>("all");
  const [filterOpen, setFilterOpen] = useState(false);
  const [dateOpen, setDateOpen] = useState(false);
  const [page, setPage] = useState(0);
  const [enrichingIds, setEnrichingIds] = useState<Set<string>>(() => new Set());
  const [autoEnrichTotal, setAutoEnrichTotal] = useState(0);
  const [autoEnrichDone, setAutoEnrichDone] = useState(0);
  const [enrichEpoch, setEnrichEpoch] = useState(0);
  const [mobilePane, setMobilePane] = useState<"list" | "detail">("list");
  const attemptedEnrichRef = useRef<Set<string>>(new Set());

  const setMailboxFolder = (folder: InboxFolder) => {
    const qs = new URLSearchParams(searchParams.toString());
    qs.set("tab", "inbox");
    if (folder === "inbox") qs.delete("folder");
    else qs.set("folder", folder);
    qs.delete("compose");
    router.replace(`?${qs.toString()}`, { scroll: false });
  };

  useEffect(() => {
    attemptedEnrichRef.current = new Set();
    setEnrichingIds(new Set());
    setAutoEnrichTotal(0);
    setAutoEnrichDone(0);
    setEnrichEpoch((n) => n + 1);
  }, [wid]);

  const statusQ = useQuery({
    queryKey: qk.inboxStatus(wid),
    queryFn: () => kernel.getInboxStatus(wid),
    staleTime: 20_000,
  });
  const inbox = useQuery({
    queryKey: qk.inbox(wid, mailboxFolder),
    queryFn: () => kernel.listInbox(wid, mailboxFolder),
    enabled: Boolean(statusQ.data?.connected),
    staleTime: 20_000,
  });

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const flag = params.get("gmail");
    if (!flag) return;
    if (flag === "connected") toast.success(t.inboxConnectedToast);
    if (flag === "error") toast.error(t.inboxConnectError);
    params.delete("gmail");
    const next = `${window.location.pathname}?${params.toString()}`.replace(/\?$/, "");
    window.history.replaceState({}, "", next);
    void qc.invalidateQueries({ queryKey: qk.inboxStatus(wid) });
    void qc.invalidateQueries({ queryKey: ["inbox", wid] });
  }, [qc, t.inboxConnectError, t.inboxConnectedToast, wid]);

  const status = statusQ.data ?? inbox.data?.status;
  const messages = inbox.data?.messages ?? EMPTY_MESSAGES;
  // Stable across enrich cache merges so in-flight Arabic jobs are not cancelled.
  const firstPageKey = useMemo(
    () => messages.slice(0, AUTO_ENRICH_PAGE_SIZE).map((m) => m.id).join("|"),
    [messages],
  );

  // First page opens Arabic-ready: enrich missing translations with bounded concurrency.
  useEffect(() => {
    if (!inbox.isSuccess || !firstPageKey) return;
    if (mailboxFolder !== "inbox") return;
    const list = qc.getQueryData<InboxList>(qk.inbox(wid, mailboxFolder));
    if (!list) return;
    const targets = selectAutoEnrichTargets(list.messages).filter(
      (id) => !attemptedEnrichRef.current.has(id),
    );
    if (targets.length === 0) return;

    let cancelled = false;
    for (const id of targets) attemptedEnrichRef.current.add(id);
    setAutoEnrichTotal(targets.length);
    setAutoEnrichDone(0);
    setEnrichingIds(new Set(targets));

    void (async () => {
      await mapPool(
        targets,
        AUTO_ENRICH_CONCURRENCY,
        async (id) => {
          try {
            const enriched = await kernel.enrichInboxMessage(wid, id);
            if (cancelled) return;
            qc.setQueryData<InboxList>(qk.inbox(wid, mailboxFolder), (prev) =>
              prev ? mergeEnrichedMessage(prev, enriched) : prev,
            );
          } catch {
            // Leave the row on original text; GM can retry via Run with AI.
          } finally {
            if (cancelled) return;
            setAutoEnrichDone((n) => n + 1);
            setEnrichingIds((prev) => {
              const next = new Set(prev);
              next.delete(id);
              return next;
            });
          }
        },
        () => !cancelled,
      );
    })();

    return () => {
      cancelled = true;
    };
  }, [firstPageKey, enrichEpoch, inbox.isSuccess, mailboxFolder, qc, wid]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return messages.filter((m) => {
      if (filter === "unread" && m.isRead) return false;
      if (filter === "flagged" && !m.isFlagged) return false;
      if (filter !== "all" && filter !== "unread" && filter !== "flagged" && m.category !== filter) return false;
      const day = dayKey(m.receivedAt);
      if (dateFrom && day && day < dateFrom) return false;
      if (dateTo && day && day > dateTo) return false;
      return matchesQuery(m, q);
    });
  }, [messages, search, filter, dateFrom, dateTo]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount - 1);
  const pageStart = safePage * PAGE_SIZE;
  const pageItems = filtered.slice(pageStart, pageStart + PAGE_SIZE);

  useEffect(() => {
    setPage(0);
  }, [search, filter, dateFrom, dateTo]);

  useEffect(() => {
    setPage(0);
    setSelectedId(null);
    setMobilePane("list");
  }, [mailboxFolder]);


  useEffect(() => {
    if (page > pageCount - 1) setPage(Math.max(0, pageCount - 1));
  }, [page, pageCount]);

  const selected = useMemo(
    () => filtered.find((m) => m.id === selectedId) ?? pageItems[0] ?? filtered[0] ?? null,
    [filtered, selectedId, pageItems],
  );

  useEffect(() => {
    if (!selectedId && pageItems[0]) setSelectedId(pageItems[0].id);
    if (selectedId && filtered.length > 0 && !filtered.some((m) => m.id === selectedId)) {
      setSelectedId(pageItems[0]?.id ?? filtered[0]?.id ?? null);
    }
  }, [filtered, selectedId, pageItems]);

  const invalidateInbox = async () => {
    await Promise.all([
      qc.invalidateQueries({ queryKey: qk.inboxStatus(wid) }),
      qc.invalidateQueries({ queryKey: ["inbox", wid] }),
    ]);
  };

  const saveApp = useMutation({
    mutationFn: () => kernel.saveGmailApp(wid, { clientId, clientSecret }),
    onSuccess: async (next) => {
      toast.success(t.inboxAppSaved);
      setClientSecret("");
      qc.setQueryData(qk.inboxStatus(wid), next);
      await invalidateInbox();
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : t.errorTitle),
  });

  const connectGmail = useMutation({
    mutationFn: async () => {
      if (status?.authUrl) return { authUrl: status.authUrl };
      return kernel.startGmailConnect(wid);
    },
    onSuccess: (res) => {
      if (res.authUrl) window.location.href = res.authUrl;
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : t.errorTitle),
  });

  const connectDemo = useMutation({
    mutationFn: () => kernel.connectInboxDemo(wid),
    onSuccess: async (next) => {
      toast.success(t.inboxConnectDemo);
      qc.setQueryData(qk.inboxStatus(wid), next);
      await invalidateInbox();
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : t.errorTitle),
  });

  const sync = useMutation({
    mutationFn: () => kernel.syncInbox(wid),
    onSuccess: async (data) => {
      attemptedEnrichRef.current = new Set();
      if (data.status) qc.setQueryData(qk.inboxStatus(wid), data.status);
      if (mailboxFolder === "inbox") qc.setQueryData(qk.inbox(wid, "inbox"), data);
      await invalidateInbox();
      setEnrichEpoch((n) => n + 1);
      toast.success(t.inboxSync);
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : t.errorTitle),
  });

  const disconnect = useMutation({
    mutationFn: () => kernel.disconnectInbox(wid),
    onSuccess: async () => {
      setSelectedId(null);
      attemptedEnrichRef.current = new Set();
      setEnrichingIds(new Set());
      setEnrichEpoch((n) => n + 1);
      await invalidateInbox();
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : t.errorTitle),
  });

  const enrich = useMutation({
    mutationFn: (id: string) => {
      attemptedEnrichRef.current.add(id);
      setEnrichingIds((prev) => new Set(prev).add(id));
      return kernel.enrichInboxMessage(wid, id);
    },
    onSuccess: (msg) => {
      qc.setQueryData<InboxList>(qk.inbox(wid, mailboxFolder), (prev) => (prev ? mergeEnrichedMessage(prev, msg) : prev));
      setSelectedId(msg.id);
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : t.errorTitle),
    onSettled: (_data, _err, id) => {
      setEnrichingIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    },
  });

  const flag = useMutation({
    mutationFn: ({ id, flagged }: { id: string; flagged: boolean }) => kernel.flagInboxMessage(wid, id, flagged),
    onSuccess: async (msg) => {
      await invalidateInbox();
      setSelectedId(msg.id);
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : t.errorTitle),
  });

  const moveMsg = useMutation({
    mutationFn: ({ id, folder }: { id: string; folder: InboxFolder }) => kernel.moveInboxMessage(wid, id, folder),
    onSuccess: async () => {
      setSelectedId(null);
      setMobilePane("list");
      await invalidateInbox();
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : t.errorTitle),
  });

  const setRead = useMutation({
    mutationFn: ({ id, read }: { id: string; read: boolean }) => kernel.setInboxMessageRead(wid, id, read),
    onSuccess: async (msg) => {
      await invalidateInbox();
      setSelectedId(msg.id);
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : t.errorTitle),
  });

  const deleteMsg = useMutation({
    mutationFn: (id: string) => kernel.deleteInboxMessage(wid, id),
    onSuccess: async () => {
      setSelectedId(null);
      setMobilePane("list");
      await invalidateInbox();
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : t.errorTitle),
  });

  const saveDraft = useMutation({
    mutationFn: () =>
      kernel.saveInboxDraft(wid, {
        to: to.split(/[,;\s]+/).map((x) => x.trim()).filter(Boolean),
        subject,
        body: englishPreview || body,
      }),
    onSuccess: async () => {
      toast.success(t.inboxDraftSaved);
      setComposeOpen(false);
      setComposeMode("new");
      setEnglishPreview(null);
      setTo("");
      setSubject("");
      setBody("");
      setMailboxFolder("drafts");
      await invalidateInbox();
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : t.errorTitle),
  });

  const convert = useMutation({
    mutationFn: async () => {
      const res = await kernel.translateInboxCompose(wid, body, "en");
      return res.translated;
    },
    onSuccess: (english) => setEnglishPreview(english),
    onError: (err) => toast.error(err instanceof Error ? err.message : t.errorTitle),
  });

  const send = useMutation({
    mutationFn: (finalBody: string) =>
      kernel.sendInboxMail(wid, {
        to: to.split(/[,;\s]+/).map((x) => x.trim()).filter(Boolean),
        subject,
        body: finalBody,
      }),
    onSuccess: async () => {
      toast.success(t.inboxSendOk);
      setComposeOpen(false);
      setComposeMode("new");
      setEnglishPreview(null);
      setTo("");
      setSubject("");
      setBody("");
      await invalidateInbox();
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : t.errorTitle),
  });

  const openCompose = (mode: ComposeMode, message?: InboxMessage) => {
    setComposeMode(mode);
    setEnglishPreview(null);
    if (mode === "reply" && message) {
      setTo(message.fromEmail || "");
      setSubject(arabicReplySubject(message.subject));
      setBody(arabicQuoteMessage(message));
    } else if (mode === "forward" && message) {
      setTo("");
      setSubject(arabicForwardSubject(message.subject));
      setBody(arabicForwardBody(message));
    } else if (message && (message.folder === "drafts" || mailboxFolder === "drafts")) {
      setTo(message.toEmails || "");
      setSubject(message.subject || "");
      setBody(message.bodyText || "");
    } else {
      setTo("");
      setSubject("");
      setBody("");
    }
    setComposeOpen(true);
  };

  const selectMessage = (m: InboxMessage) => {
    if (m.folder === "drafts" || mailboxFolder === "drafts") {
      openCompose("new", m);
      return;
    }
    setSelectedId(m.id);
    setMobilePane("detail");
    if (!m.isRead) setRead.mutate({ id: m.id, read: true });
  };


  useEffect(() => {
    if (searchParams.get("compose") !== "1") return;
    openCompose("new");
    const qs = new URLSearchParams(searchParams.toString());
    qs.delete("compose");
    router.replace(`?${qs.toString()}`, { scroll: false });
  }, [searchParams, router]);

  const actionBusy = moveMsg.isPending || deleteMsg.isPending;

  if (statusQ.isLoading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-zinc-400" />
      </div>
    );
  }

  if (statusQ.isError) {
    return (
      <div className="mx-auto flex min-h-[40vh] max-w-md flex-col items-center justify-center gap-3 px-4 text-center">
        <p className="text-[15px] font-medium text-zinc-800">{t.errorTitle}</p>
        <p className="text-[13px] text-zinc-500">
          {statusQ.error instanceof Error ? statusQ.error.message : t.inboxConnectError}
        </p>
        <button
          type="button"
          onClick={() => void statusQ.refetch()}
          className="rounded-2xl bg-zinc-900 px-4 py-2.5 text-[14px] font-semibold text-white"
        >
          {t.inboxSync}
        </button>
      </div>
    );
  }

  if (!status?.connected) {
    return (
      <ConnectPane
        status={status}
        workspaceName={session.workspace.name}
        t={t}
        clientId={clientId}
        clientSecret={clientSecret}
        onClientId={setClientId}
        onClientSecret={setClientSecret}
        saving={saveApp.isPending}
        connecting={connectGmail.isPending}
        demoPending={connectDemo.isPending}
        onSave={() => saveApp.mutate()}
        onConnect={() => connectGmail.mutate()}
        onDemo={() => connectDemo.mutate()}
      />
    );
  }

  const autoEnrichPending = enrichingIds.size > 0;

  if (inbox.isLoading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-zinc-400" />
      </div>
    );
  }

  if (inbox.isError) {
    return (
      <div className="mx-auto flex min-h-[40vh] max-w-lg flex-col items-center justify-center gap-3 px-4 text-center">
        <p className="text-[15px] font-medium text-zinc-800">{t.inboxConnectedAs.replace("{email}", status.email || "—")}</p>
        <p className="text-[13px] text-zinc-500">
          {inbox.error instanceof Error ? inbox.error.message : t.errorTitle}
        </p>
        <div className="flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            onClick={() => void inbox.refetch()}
            className="rounded-2xl bg-zinc-900 px-4 py-2.5 text-[14px] font-semibold text-white"
          >
            {t.inboxSync}
          </button>
          <button
            type="button"
            onClick={() => sync.mutate()}
            disabled={sync.isPending}
            className="rounded-2xl px-4 py-2.5 text-[14px] font-medium text-zinc-600 ring-1 ring-inset ring-zinc-200"
          >
            {sync.isPending ? t.inboxEnriching : t.inboxSync}
          </button>
        </div>
      </div>
    );
  }

  const filters: { key: FilterKey; label: string }[] = [
    { key: "all", label: t.inboxFilterAll },
    { key: "unread", label: t.inboxFilterUnread },
    { key: "flagged", label: t.inboxFilterFlagged },
    { key: "guest", label: t.catGuest },
    { key: "reservation", label: t.catReservation },
    { key: "complaint", label: t.catComplaint },
    { key: "supplier", label: t.catSupplier },
    { key: "finance", label: t.catFinance },
  ];
  const activeFilter = filters.find((f) => f.key === filter) ?? filters[0];

  return (
    <div className="-mx-1 flex min-h-0 flex-col" data-testid="inbox-board">
      <header className="flex shrink-0 flex-wrap items-end justify-between gap-3 px-1 pb-5 pt-1">
        <div className="min-w-0">
          <h1 className="text-[26px] font-semibold tracking-tight text-zinc-950">
            {mailboxFolder === "sent"
              ? t.inboxFolderSent
              : mailboxFolder === "drafts"
                ? t.inboxFolderDrafts
                : mailboxFolder === "archive"
                  ? t.inboxFolderArchive
                  : mailboxFolder === "spam"
                    ? t.inboxFolderSpam
                    : mailboxFolder === "trash"
                      ? t.inboxFolderTrash
                      : t.inboxFolderInbox}
          </h1>
          <p className="mt-0.5 truncate text-[13px] text-zinc-500">
            {t.inboxConnectedAs.replace("{email}", status.email || "—")}
            {status.unreadCount > 0 ? ` · ${t.inboxUnread.replace("{count}", String(status.unreadCount))}` : ""}
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          <ToolbarBtn label={t.inboxSync} onClick={() => sync.mutate()} disabled={sync.isPending}>
            <RefreshCw className={cn("h-4 w-4", sync.isPending && "animate-spin")} />
          </ToolbarBtn>
          <motion.button
            type="button"
            whileTap={reduce ? undefined : { scale: 0.97 }}
            onClick={() => openCompose("new")}
            className="inline-flex h-10 items-center gap-2 rounded-full px-3.5 text-[14px] font-semibold text-zinc-900 transition hover:bg-zinc-100"
          >
            <MailPlus className="h-4 w-4" />
            {t.inboxNewEmail}
          </motion.button>
        </div>
      </header>

      <motion.div
        layout
        className="grid h-[min(72vh,780px)] min-h-[420px] gap-3 lg:grid-cols-[minmax(0,168px)_minmax(0,340px)_minmax(0,1fr)] lg:gap-4"
      >
        <aside className="hidden min-h-0 flex-col overflow-hidden rounded-[24px] border border-zinc-200/70 bg-white shadow-[0_18px_40px_-32px_rgba(15,23,42,0.28)] lg:flex">
          <MailboxNav
            t={t}
            active={mailboxFolder}
            counts={status?.folderCounts}
            onSelect={setMailboxFolder}
            className="min-h-0 flex-1 overflow-y-auto"
          />
        </aside>

        <aside
          className={cn(
            "min-h-0 flex-col overflow-hidden rounded-[24px] border border-zinc-200/70 bg-white shadow-[0_18px_40px_-32px_rgba(15,23,42,0.28)]",
            mobilePane === "detail" ? "hidden lg:flex" : "flex",
          )}
        >
          <div className="relative z-20 flex items-center gap-1.5 border-b border-zinc-100 px-3.5 py-3">
            <label className="flex min-w-0 flex-1 items-center gap-2">
              <Search className="h-4 w-4 shrink-0 text-zinc-400" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t.inboxSearchPlaceholder}
                className="min-w-0 flex-1 bg-transparent text-[14px] text-zinc-900 outline-none placeholder:text-zinc-400"
              />
            </label>
            <DateRangeMenu
              open={dateOpen}
              onOpenChange={(next) => {
                setDateOpen(next);
                if (next) setFilterOpen(false);
              }}
              dateFrom={dateFrom}
              dateTo={dateTo}
              onChangeFrom={setDateFrom}
              onChangeTo={setDateTo}
              onClear={() => {
                setDateFrom("");
                setDateTo("");
              }}
              locale={locale}
              t={t}
            />
            <FilterMenu
              open={filterOpen}
              onOpenChange={(next) => {
                setFilterOpen(next);
                if (next) setDateOpen(false);
              }}
              filters={filters}
              value={filter}
              activeLabel={activeFilter?.label ?? t.inboxFilterAll}
              onChange={(next) => {
                setFilter(next);
                setFilterOpen(false);
              }}
            />
          </div>

          {autoEnrichPending ? (
            <div
              className="duaa-ai-ring mx-2.5 mt-2 rounded-[14px] p-[1px]"
              data-testid="inbox-ai-generating"
              role="status"
              aria-live="polite"
            >
              <div className="flex items-center gap-2 rounded-[13px] bg-gradient-to-r from-violet-50/95 via-white to-sky-50/90 px-3 py-2">
                <span className="duaa-ai-orb inline-flex h-6 w-6 items-center justify-center rounded-full text-white">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="duaa-ai-text truncate text-[12.5px] font-semibold tracking-[0.02em]">
                    {t.inboxAiGenerating}
                  </p>
                  <p className="truncate text-[11px] text-zinc-500">
                    {t.inboxAiGeneratingProgress
                      .replace("{done}", String(autoEnrichDone))
                      .replace("{total}", String(autoEnrichTotal))}
                  </p>
                </div>
              </div>
            </div>
          ) : null}

          <ul className="flex-1 overflow-y-auto px-1.5 py-1.5" data-testid="inbox-list">
            {pageItems.length === 0 ? (
              <li className="px-3 py-12 text-center text-[14px] text-zinc-500">{t.inboxNoResults}</li>
            ) : (
              pageItems.map((m) => {
                const active = selected?.id === m.id;
                const rowEnriching = enrichingIds.has(m.id);
                return (
                  <motion.li
                    key={m.id}
                    layout
                    initial={reduce ? false : { opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={soft}
                    className="mb-0.5"
                  >
                    <div
                      className={cn(
                        "flex w-full items-stretch gap-0.5 rounded-[16px] transition-colors",
                        active ? "bg-zinc-50" : "hover:bg-zinc-50/80",
                      )}
                    >
                      <button
                        type="button"
                        aria-label={m.isFlagged ? t.inboxUnflag : t.inboxFlag}
                        title={m.isFlagged ? t.inboxUnflag : t.inboxFlag}
                        disabled={flag.isPending}
                        onClick={(e) => {
                          e.stopPropagation();
                          flag.mutate({ id: m.id, flagged: !m.isFlagged });
                        }}
                        className="flex w-8 shrink-0 items-center justify-center text-zinc-300 transition hover:text-amber-500"
                      >
                        <Star className={cn("h-3.5 w-3.5", m.isFlagged && "fill-amber-400 text-amber-400")} strokeWidth={1.8} />
                      </button>
                      <button type="button" onClick={() => selectMessage(m)} className="min-w-0 flex-1 py-3 pe-2.5 text-start">
                        <span className="flex items-start gap-2.5">
                          <span
                            className={cn(
                              "mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold tracking-wide",
                              m.isRead ? "bg-zinc-100 text-zinc-500" : "bg-zinc-900 text-white",
                            )}
                          >
                            {initials(m.fromName, m.fromEmail)}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="flex items-baseline justify-between gap-2">
                              <span className={cn("truncate text-[14px]", m.isRead ? "font-medium text-zinc-700" : "font-semibold text-zinc-950")}>
                                {m.fromName || m.fromEmail}
                              </span>
                              <span className="shrink-0 text-[11px] text-zinc-400">{formatWhen(m.receivedAt, locale)}</span>
                            </span>
                            <span className="mt-0.5 block truncate text-[13px] text-zinc-800">{m.subject || "—"}</span>
                            {rowEnriching && !m.summaryAr ? (
                              <span className="mt-1 flex items-center gap-1.5 text-[12px] text-zinc-400">
                                <Loader2 className="h-3 w-3 animate-spin" />
                                {t.inboxAiGenerating}
                              </span>
                            ) : (
                              <span
                                className="mt-0.5 block line-clamp-2 text-[12px] leading-snug text-zinc-500"
                                dir={m.summaryAr ? "rtl" : undefined}
                                lang={m.summaryAr ? "ar" : undefined}
                              >
                                {m.summaryAr || m.preview}
                              </span>
                            )}
                          </span>
                        </span>
                      </button>
                    </div>
                  </motion.li>
                );
              })
            )}
          </ul>

          {filtered.length > 0 ? (
            <div className="flex items-center justify-between gap-2 border-t border-zinc-100 px-3.5 py-2.5">
              <p className="text-[12px] font-medium tabular-nums text-zinc-500">
                {t.inboxPageOf
                  .replace("{from}", String(pageStart + 1))
                  .replace("{to}", String(Math.min(pageStart + PAGE_SIZE, filtered.length)))
                  .replace("{total}", String(filtered.length))}
              </p>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  aria-label={t.inboxPagePrev}
                  disabled={safePage <= 0}
                  onClick={() => setPage((p) => Math.max(0, p - 1))}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-zinc-600 transition hover:bg-zinc-50 disabled:opacity-35"
                >
                  <ChevronLeft className="h-4 w-4 rtl:rotate-180" strokeWidth={1.9} />
                </button>
                <button
                  type="button"
                  aria-label={t.inboxPageNext}
                  disabled={safePage >= pageCount - 1}
                  onClick={() => setPage((p) => Math.min(pageCount - 1, p + 1))}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-zinc-600 transition hover:bg-zinc-50 disabled:opacity-35"
                >
                  <ChevronRight className="h-4 w-4 rtl:rotate-180" strokeWidth={1.9} />
                </button>
              </div>
            </div>
          ) : null}
        </aside>

        <section
          className={cn(
            "min-h-0 flex-col overflow-hidden rounded-[24px] border border-zinc-200/70 bg-white px-4 py-4 shadow-[0_18px_40px_-32px_rgba(15,23,42,0.28)] sm:px-6 sm:py-5",
            mobilePane === "list" ? "hidden lg:flex" : "flex",
          )}
          data-testid="inbox-detail"
        >
          <div className="mb-2 flex items-center gap-2 lg:hidden">
            <button
              type="button"
              onClick={() => setMobilePane("list")}
              className="inline-flex h-9 items-center gap-1 rounded-full px-2.5 text-[13px] font-semibold text-zinc-600 hover:bg-zinc-100"
            >
              <ChevronLeft className="h-4 w-4 rtl:rotate-180" />
              {t.inboxTitle}
            </button>
          </div>
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
            <AnimatePresence mode="wait">
              {!selected ? (
                <EmptyDetail key="empty" t={t} />
              ) : (
                <Detail
                  key={selected.id}
                  message={selected}
                  folder={mailboxFolder}
                  t={t}
                  locale={locale}
                  enriching={enrichingIds.has(selected.id)}
                  flagging={flag.isPending}
                  actionBusy={actionBusy}
                  reduce={!!reduce}
                  onEnrich={() => enrich.mutate(selected.id)}
                  onFlag={() => flag.mutate({ id: selected.id, flagged: !selected.isFlagged })}
                  onReply={() => openCompose("reply", selected)}
                  onForward={() => openCompose("forward", selected)}
                  onArchive={() => moveMsg.mutate({ id: selected.id, folder: "archive" })}
                  onSpam={() => moveMsg.mutate({ id: selected.id, folder: "spam" })}
                  onTrash={() => {
                    if (mailboxFolder === "trash") deleteMsg.mutate(selected.id);
                    else moveMsg.mutate({ id: selected.id, folder: "trash" });
                  }}
                  onInbox={() => moveMsg.mutate({ id: selected.id, folder: "inbox" })}
                  onToggleRead={() => setRead.mutate({ id: selected.id, read: !selected.isRead })}
                />
              )}
            </AnimatePresence>
          </div>
        </section>
      </motion.div>

      <div className="mt-3 flex shrink-0 items-center justify-between px-1">
        <button
          type="button"
          onClick={() => disconnect.mutate()}
          className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-[13px] font-medium text-rose-600 transition hover:bg-rose-50"
        >
          <Unplug className="h-3.5 w-3.5" />
          {t.inboxDisconnect}
        </button>
      </div>

      {typeof document !== "undefined"
        ? createPortal(
            <AnimatePresence>
              {composeOpen ? (
                <ComposeSheet
                  t={t}
                  mode={composeMode}
                  to={to}
                  subject={subject}
                  body={body}
                  englishPreview={englishPreview}
                  converting={convert.isPending}
                  sending={send.isPending}
                  savingDraft={saveDraft.isPending}
                  reduce={!!reduce}
                  onTo={setTo}
                  onSubject={setSubject}
                  onBody={(v) => {
                    setBody(v);
                    if (englishPreview) setEnglishPreview(null);
                  }}
                  onClose={() => {
                    setComposeOpen(false);
                    setComposeMode("new");
                    setEnglishPreview(null);
                  }}
                  onConvert={() => convert.mutate()}
                  onSaveDraft={() => saveDraft.mutate()}
                  onEditDraft={() => setEnglishPreview(null)}
                  onConfirmSend={() => send.mutate(englishPreview || body)}
                />
              ) : null}
            </AnimatePresence>,
            document.body,
          )
        : null}
    </div>
  );
}

function Detail({
  message,
  folder,
  t,
  locale,
  enriching,
  flagging,
  actionBusy,
  reduce,
  onEnrich,
  onFlag,
  onReply,
  onForward,
  onArchive,
  onSpam,
  onTrash,
  onInbox,
  onToggleRead,
}: {
  message: InboxMessage;
  folder: string;
  t: Messages;
  locale: string;
  enriching: boolean;
  flagging: boolean;
  actionBusy: boolean;
  reduce: boolean;
  onEnrich: () => void;
  onFlag: () => void;
  onReply: () => void;
  onForward: () => void;
  onArchive: () => void;
  onSpam: () => void;
  onTrash: () => void;
  onInbox: () => void;
  onToggleRead: () => void;
}) {
  const [showOriginal, setShowOriginal] = useState(false);
  const cat = categoryLabel(message.category, t);
  const CatIcon = message.category && message.category in FILTER_ICON ? FILTER_ICON[message.category as keyof typeof FILTER_ICON] : Mail;
  const hasArabicSummary = Boolean(message.summaryAr.trim());
  const hasArabicBody = Boolean(message.bodyAr.trim());
  const hasArabic = hasArabicSummary || hasArabicBody;
  const waitingForArabic = enriching && !hasArabic;

  useEffect(() => {
    setShowOriginal(false);
  }, [message.id]);

  return (
    <motion.article
      initial={reduce ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={reduce ? undefined : { opacity: 0, y: -6 }}
      transition={soft}
      className="flex h-full min-h-0 flex-col overflow-hidden"
    >
      <header className="shrink-0 pb-4 pt-1 lg:pt-2">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="text-[22px] font-semibold leading-snug tracking-tight text-zinc-950">
              {message.subject || "—"}
            </h2>
            <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-zinc-500">
              <span className="inline-flex items-center gap-1.5 font-medium text-zinc-800">
                <UserRound className="h-3.5 w-3.5 text-zinc-400" strokeWidth={1.8} />
                {message.fromName || message.fromEmail}
              </span>
              {message.fromEmail ? <span className="text-zinc-400">{message.fromEmail}</span> : null}
              <span className="text-zinc-300">·</span>
              <span className="text-zinc-400">{formatWhen(message.receivedAt, locale)}</span>
            </p>
            <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-zinc-500">
              {cat ? (
                <span className="inline-flex items-center gap-1.5">
                  <CatIcon className="h-3.5 w-3.5 text-zinc-400" strokeWidth={1.8} />
                  {cat}
                </span>
              ) : null}
              {message.hasAttachments ? (
                <span className="inline-flex items-center gap-1.5">
                  <Paperclip className="h-3.5 w-3.5 text-zinc-400" strokeWidth={1.8} />
                  {t.inboxAttachment}
                </span>
              ) : null}
            </div>
          </div>
          <div className="flex shrink-0 flex-wrap items-center justify-end gap-1">
            <button
              type="button"
              aria-label={t.inboxReply}
              title={t.inboxReply}
              onClick={onReply}
              data-testid="inbox-reply"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-[13px] font-medium text-zinc-600 transition hover:bg-zinc-50 hover:text-zinc-900"
            >
              <Reply className="h-4 w-4" strokeWidth={1.8} />
              <span>{t.inboxReply}</span>
            </button>
            <button
              type="button"
              aria-label={t.inboxForward}
              title={t.inboxForward}
              onClick={onForward}
              data-testid="inbox-forward"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-[13px] font-medium text-zinc-600 transition hover:bg-zinc-50 hover:text-zinc-900"
            >
              <Forward className="h-4 w-4" strokeWidth={1.8} />
              <span>{t.inboxForward}</span>
            </button>
            <button
              type="button"
              aria-label={message.isFlagged ? t.inboxUnflag : t.inboxFlag}
              disabled={flagging}
              onClick={onFlag}
              className={cn(
                "inline-flex h-9 w-9 items-center justify-center rounded-lg transition",
                message.isFlagged ? "text-amber-500" : "text-zinc-400 hover:bg-zinc-50 hover:text-amber-500",
              )}
            >
              <Star className={cn("h-4 w-4", message.isFlagged && "fill-current")} strokeWidth={1.8} />
            </button>
            <button
              type="button"
              onClick={onEnrich}
              disabled={enriching}
              data-testid="inbox-run-ai"
              className="inline-flex h-9 items-center gap-2 rounded-lg px-2.5 text-[13px] font-medium text-zinc-700 transition hover:bg-zinc-50 disabled:opacity-50"
            >
              {enriching ? <Loader2 className="h-3.5 w-3.5 animate-spin text-zinc-400" /> : <AiMark />}
              <span>{enriching ? t.inboxEnriching : t.inboxRunWithAI}</span>
            </button>
          </div>
        </div>
      </header>

      <div className="mb-3 shrink-0 border-b border-zinc-100 pb-3">
        <MessageActionBar
          t={t}
          folder={folder}
          isRead={message.isRead}
          busy={actionBusy}
          onArchive={onArchive}
          onSpam={onSpam}
          onTrash={onTrash}
          onInbox={onInbox}
          onToggleRead={onToggleRead}
        />
      </div>

      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain pb-2 pe-0.5">
        {waitingForArabic ? (
          <ContentFrame icon={Sparkles} label={t.inboxAiGenerating} tone="ai">
            <div className="flex items-center gap-2.5 text-[16px] text-zinc-500" data-testid="inbox-detail-ai-generating">
              <Loader2 className="h-4 w-4 animate-spin text-zinc-400" />
              {t.inboxEnriching}
            </div>
          </ContentFrame>
        ) : null}

        {hasArabicSummary ? (
          <ContentFrame icon={Sparkles} label={t.inboxAiSummary} tone="ai">
            <p
              className="text-[22px] font-medium leading-[1.7] tracking-[-0.01em] text-zinc-950 sm:text-[24px] sm:leading-[1.65]"
              dir="rtl"
              lang="ar"
            >
              {message.summaryAr}
            </p>
          </ContentFrame>
        ) : null}

        {hasArabicBody ? (
          <ContentFrame icon={Languages} label={t.inboxArabic} labelDir="ltr" tone="reading">
            <div dir="rtl" lang="ar">
              <p className="whitespace-pre-wrap text-[19px] font-normal leading-[1.85] text-zinc-800 sm:text-[20px] sm:leading-[1.9]">
                {message.bodyAr}
              </p>
            </div>
          </ContentFrame>
        ) : null}

        {!hasArabic && !waitingForArabic && message.bodyText ? (
          <ContentFrame icon={Mail} label={t.inboxOriginalMail} tone="reading">
            <p className="whitespace-pre-wrap text-[17px] leading-[1.75] text-zinc-700">{message.bodyText}</p>
          </ContentFrame>
        ) : null}

        {hasArabic && message.bodyText ? (
          <div className="w-full pt-1">
            <button
              type="button"
              onClick={() => setShowOriginal((v) => !v)}
              data-testid="inbox-toggle-original"
              className="inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-[13px] font-medium text-zinc-500 transition hover:bg-zinc-100/80 hover:text-zinc-800"
            >
              <Mail className="h-3.5 w-3.5" strokeWidth={1.8} />
              {showOriginal ? t.inboxHideOriginal : t.inboxShowOriginal}
            </button>
            {showOriginal ? (
              <div className="mt-3">
                <ContentFrame icon={Mail} label={t.inboxOriginalMail} tone="muted">
                  <p className="whitespace-pre-wrap text-[15px] leading-[1.7] text-zinc-600">{message.bodyText}</p>
                </ContentFrame>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </motion.article>
  );
}

function ContentFrame({
  icon: Icon,
  label,
  labelDir,
  tone = "plain",
  children,
}: {
  icon: LucideIcon;
  label: string;
  labelDir?: "ltr" | "rtl";
  tone?: "plain" | "ai" | "reading" | "muted";
  children: React.ReactNode;
}) {
  if (tone === "ai") {
    return (
      <section className="duaa-ai-ring w-full rounded-[24px] p-[1.5px] shadow-[0_20px_48px_-32px_rgba(124,58,237,0.4)]">
        <div className="rounded-[22.5px] bg-gradient-to-br from-violet-50/95 via-white to-sky-50/90 px-5 py-5 sm:px-6 sm:py-6">
          <p className="mb-3.5 inline-flex items-center gap-2" dir={labelDir}>
            <span className="duaa-ai-orb inline-flex h-6 w-6 items-center justify-center rounded-full text-white shadow-sm shadow-violet-500/25">
              <Icon className="h-3 w-3" strokeWidth={2} />
            </span>
            <span className="duaa-ai-text text-[12px] font-semibold tracking-[0.08em]">{label}</span>
          </p>
          {children}
        </div>
      </section>
    );
  }
  if (tone === "reading") {
    return (
      <section className="w-full rounded-[22px] border border-zinc-200/60 bg-white px-5 py-5 sm:px-7 sm:py-7">
        <p className="mb-4 inline-flex items-center gap-2 text-[11px] font-medium uppercase tracking-[0.12em] text-zinc-400" dir={labelDir}>
          <Icon className="h-3.5 w-3.5" strokeWidth={1.7} />
          {label}
        </p>
        {children}
      </section>
    );
  }
  if (tone === "muted") {
    return (
      <section className="w-full rounded-[18px] border border-zinc-100 bg-zinc-50/50 px-5 py-4 sm:px-6 sm:py-5">
        <p className="mb-3 inline-flex items-center gap-2 text-[11px] font-medium uppercase tracking-[0.12em] text-zinc-400" dir={labelDir}>
          <Icon className="h-3.5 w-3.5" strokeWidth={1.7} />
          {label}
        </p>
        {children}
      </section>
    );
  }
  return (
    <section className="w-full rounded-[20px] border border-zinc-200/70 bg-zinc-50/40 px-5 py-4 sm:px-6 sm:py-5">
      <p className="mb-3 inline-flex items-center gap-1.5 text-[12px] font-medium text-zinc-500" dir={labelDir}>
        <Icon className="h-3.5 w-3.5" strokeWidth={1.8} />
        {label}
      </p>
      {children}
    </section>
  );
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function toDayKey(y: number, m: number, d: number): string {
  return `${y}-${pad2(m + 1)}-${pad2(d)}`;
}

function monthLabel(y: number, m: number, locale: string): string {
  return new Intl.DateTimeFormat(locale, { month: "long", year: "numeric" }).format(new Date(y, m, 1));
}

function formatShortDate(iso: string, locale: string): string {
  if (!iso) return "";
  const [y, m, d] = iso.split("-").map(Number);
  if (!y || !m || !d) return iso;
  return new Intl.DateTimeFormat(locale, { month: "short", day: "numeric" }).format(new Date(y, m - 1, d));
}

function DateRangeMenu({
  open,
  onOpenChange,
  dateFrom,
  dateTo,
  onChangeFrom,
  onChangeTo,
  onClear,
  locale,
  t,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  dateFrom: string;
  dateTo: string;
  onChangeFrom: (v: string) => void;
  onChangeTo: (v: string) => void;
  onClear: () => void;
  locale: string;
  t: Messages;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const seed = dateFrom || dateTo || dayKey(new Date().toISOString());
  const [viewY, setViewY] = useState(() => Number(seed.slice(0, 4)));
  const [viewM, setViewM] = useState(() => Number(seed.slice(5, 7)) - 1);
  const [picking, setPicking] = useState<"from" | "to">("from");

  useEffect(() => {
    if (!open) return;
    function onPointer(e: MouseEvent) {
      if (!rootRef.current?.contains(e.target as Node)) onOpenChange(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onOpenChange(false);
    }
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, onOpenChange]);

  useEffect(() => {
    if (!open) return;
    const src = picking === "from" ? dateFrom || dateTo : dateTo || dateFrom;
    if (!src) return;
    setViewY(Number(src.slice(0, 4)));
    setViewM(Number(src.slice(5, 7)) - 1);
  }, [open, picking, dateFrom, dateTo]);

  const active = Boolean(dateFrom || dateTo);
  const firstWeekday = new Date(viewY, viewM, 1).getDay();
  const daysInMonth = new Date(viewY, viewM + 1, 0).getDate();
  const cells: Array<number | null> = [...Array(firstWeekday).fill(null), ...Array.from({ length: daysInMonth }, (_, i) => i + 1)];
  while (cells.length % 7 !== 0) cells.push(null);

  function shiftMonth(delta: number) {
    const next = new Date(viewY, viewM + delta, 1);
    setViewY(next.getFullYear());
    setViewM(next.getMonth());
  }

  function pickDay(day: number) {
    const key = toDayKey(viewY, viewM, day);
    if (picking === "from") {
      onChangeFrom(key);
      if (dateTo && key > dateTo) onChangeTo("");
      setPicking("to");
      return;
    }
    if (dateFrom && key < dateFrom) {
      onChangeTo(dateFrom);
      onChangeFrom(key);
    } else {
      onChangeTo(key);
    }
    onOpenChange(false);
  }

  const weekdays = useMemo(() => {
    const base = new Date(2024, 0, 7); // Sunday
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(base);
      d.setDate(base.getDate() + i);
      return new Intl.DateTimeFormat(locale, { weekday: "narrow" }).format(d);
    });
  }, [locale]);

  return (
    <div ref={rootRef} className="relative shrink-0">
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={t.inboxDateFrom}
        onClick={() => onOpenChange(!open)}
        className={cn(
          "inline-flex h-9 items-center gap-1.5 rounded-xl px-2.5 text-[12.5px] font-medium transition",
          active || open ? "bg-zinc-100 text-zinc-900" : "text-zinc-500 hover:bg-zinc-50 hover:text-zinc-800",
        )}
        data-testid="inbox-date-trigger"
      >
        <CalendarDays className="h-3.5 w-3.5" strokeWidth={1.9} />
        {active ? (
          <span className="max-w-[7.5rem] truncate tabular-nums">
            {formatShortDate(dateFrom, locale) || "…"}
            {dateTo ? `–${formatShortDate(dateTo, locale)}` : ""}
          </span>
        ) : null}
      </button>
      <AnimatePresence>
        {open ? (
          <motion.div
            role="dialog"
            initial={{ opacity: 0, y: 6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 4, scale: 0.98 }}
            transition={{ duration: 0.16, ease: [0.32, 0.72, 0, 1] }}
            className="absolute end-0 top-[calc(100%+8px)] z-40 w-[272px] overflow-hidden rounded-[18px] border border-zinc-200/80 bg-white p-3 shadow-[0_24px_48px_-28px_rgba(15,23,42,0.5)]"
            data-testid="inbox-date-menu"
          >
            <div className="mb-2.5 grid grid-cols-2 gap-1 rounded-xl bg-zinc-50 p-1">
              <button
                type="button"
                onClick={() => setPicking("from")}
                className={cn(
                  "rounded-lg px-2 py-1.5 text-[12px] font-medium transition",
                  picking === "from" ? "bg-white text-zinc-900 shadow-sm" : "text-zinc-500",
                )}
              >
                {t.inboxDateFrom}
                <span className="mt-0.5 block truncate text-[11px] font-normal tabular-nums text-zinc-400">
                  {dateFrom ? formatShortDate(dateFrom, locale) : "—"}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setPicking("to")}
                className={cn(
                  "rounded-lg px-2 py-1.5 text-[12px] font-medium transition",
                  picking === "to" ? "bg-white text-zinc-900 shadow-sm" : "text-zinc-500",
                )}
              >
                {t.inboxDateTo}
                <span className="mt-0.5 block truncate text-[11px] font-normal tabular-nums text-zinc-400">
                  {dateTo ? formatShortDate(dateTo, locale) : "—"}
                </span>
              </button>
            </div>

            <div className="mb-2 flex items-center justify-between">
              <button type="button" onClick={() => shiftMonth(-1)} className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-50" aria-label="Previous month">
                <ChevronLeft className="h-4 w-4 rtl:rotate-180" strokeWidth={1.9} />
              </button>
              <p className="text-[13px] font-semibold capitalize text-zinc-900">{monthLabel(viewY, viewM, locale)}</p>
              <button type="button" onClick={() => shiftMonth(1)} className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-50" aria-label="Next month">
                <ChevronRight className="h-4 w-4 rtl:rotate-180" strokeWidth={1.9} />
              </button>
            </div>

            <div className="mb-1 grid grid-cols-7 gap-0.5">
              {weekdays.map((w, i) => (
                <span key={`${w}-${i}`} className="py-1 text-center text-[10px] font-medium text-zinc-400">
                  {w}
                </span>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-0.5">
              {cells.map((day, i) => {
                if (!day) return <span key={`e-${i}`} className="h-8" />;
                const key = toDayKey(viewY, viewM, day);
                const isFrom = key === dateFrom;
                const isTo = key === dateTo;
                const inRange = Boolean(dateFrom && dateTo && key >= dateFrom && key <= dateTo);
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => pickDay(day)}
                    className={cn(
                      "h-8 rounded-lg text-[12.5px] font-medium tabular-nums transition",
                      isFrom || isTo
                        ? "bg-zinc-900 text-white"
                        : inRange
                          ? "bg-zinc-100 text-zinc-800"
                          : "text-zinc-700 hover:bg-zinc-50",
                    )}
                  >
                    {day}
                  </button>
                );
              })}
            </div>

            {active ? (
              <button
                type="button"
                onClick={() => {
                  onClear();
                  setPicking("from");
                }}
                className="mt-2.5 w-full rounded-xl px-2 py-2 text-[12.5px] font-medium text-zinc-500 transition hover:bg-zinc-50 hover:text-zinc-800"
              >
                {t.inboxDateClear}
              </button>
            ) : null}
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

function FilterMenu({
  open,
  onOpenChange,
  filters,
  value,
  activeLabel,
  onChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  filters: { key: FilterKey; label: string }[];
  value: FilterKey;
  activeLabel: string;
  onChange: (key: FilterKey) => void;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    function onPointer(e: MouseEvent) {
      if (!rootRef.current?.contains(e.target as Node)) onOpenChange(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onOpenChange(false);
    }
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, onOpenChange]);

  const ActiveIcon = FILTER_ICON[value === "" ? "other" : value] ?? ListFilter;
  const filtered = value !== "all";

  return (
    <div ref={rootRef} className="relative shrink-0">
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={activeLabel}
        onClick={() => onOpenChange(!open)}
        className={cn(
          "inline-flex h-9 items-center gap-1.5 rounded-xl px-2.5 text-[12.5px] font-medium transition",
          filtered || open ? "bg-zinc-100 text-zinc-900" : "text-zinc-500 hover:bg-zinc-50 hover:text-zinc-800",
        )}
        data-testid="inbox-filter-trigger"
      >
        <ListFilter className="h-3.5 w-3.5" strokeWidth={1.9} />
        <span className="max-w-[7.5rem] truncate">{activeLabel}</span>
        <ChevronDown className={cn("h-3.5 w-3.5 text-zinc-400 transition", open && "rotate-180")} strokeWidth={1.9} />
      </button>
      <AnimatePresence>
        {open ? (
          <motion.div
            role="listbox"
            initial={{ opacity: 0, y: 6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 4, scale: 0.98 }}
            transition={{ duration: 0.16, ease: [0.32, 0.72, 0, 1] }}
            className="absolute end-0 top-[calc(100%+8px)] z-40 w-56 overflow-hidden rounded-[18px] border border-zinc-200/80 bg-white p-1.5 shadow-[0_24px_48px_-28px_rgba(15,23,42,0.5)]"
            data-testid="inbox-filter-menu"
          >
            {filters.map((f) => {
              const Icon = FILTER_ICON[f.key === "" ? "other" : f.key] ?? ActiveIcon;
              const selected = value === f.key;
              return (
                <button
                  key={f.key}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  onClick={() => onChange(f.key)}
                  className={cn(
                    "flex w-full items-center gap-2.5 rounded-[12px] px-2.5 py-2 text-start text-[13px] transition",
                    selected ? "bg-zinc-100 font-medium text-zinc-950" : "text-zinc-600 hover:bg-zinc-50 hover:text-zinc-900",
                  )}
                >
                  <Icon className={cn("h-3.5 w-3.5", selected ? "text-zinc-800" : "text-zinc-400")} strokeWidth={1.8} />
                  <span className="min-w-0 flex-1 truncate">{f.label}</span>
                  {selected ? <Check className="h-3.5 w-3.5 text-zinc-700" strokeWidth={2} /> : null}
                </button>
              );
            })}
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

function ComposeSheet({
  t,
  mode,
  to,
  subject,
  body,
  englishPreview,
  converting,
  sending,
  savingDraft,
  reduce,
  onTo,
  onSubject,
  onBody,
  onClose,
  onConvert,
  onSaveDraft,
  onEditDraft,
  onConfirmSend,
}: {
  t: Messages;
  mode: ComposeMode;
  to: string;
  subject: string;
  body: string;
  englishPreview: string | null;
  converting: boolean;
  sending: boolean;
  savingDraft: boolean;
  reduce: boolean;
  onTo: (v: string) => void;
  onSubject: (v: string) => void;
  onBody: (v: string) => void;
  onClose: () => void;
  onConvert: () => void;
  onSaveDraft: () => void;
  onEditDraft: () => void;
  onConfirmSend: () => void;
}) {
  const canConvert = Boolean(body.trim() && to.trim() && subject.trim());
  const title =
    mode === "reply" ? t.inboxReplyTitle : mode === "forward" ? t.inboxForwardTitle : t.inboxNewEmail;
  const TitleIcon = mode === "reply" ? Reply : mode === "forward" ? Forward : MailPlus;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <motion.div
      className="fixed inset-0 z-[80] flex items-end justify-center bg-zinc-950/30 p-3 backdrop-blur-md sm:items-center sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      data-testid="inbox-compose"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={onClose}
    >
      <motion.div
        initial={reduce ? { opacity: 0 } : { opacity: 0, y: 28, scale: 0.96 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={reduce ? { opacity: 0 } : { opacity: 0, y: 20, scale: 0.97 }}
        transition={soft}
        onClick={(e) => e.stopPropagation()}
        className="ios-glass flex max-h-[min(880px,calc(100dvh-1.5rem))] w-full max-w-3xl flex-col overflow-hidden rounded-[28px] bg-white/90 shadow-[0_40px_100px_-30px_rgba(15,23,42,0.45)] ring-1 ring-inset ring-white/70"
      >
        <div className="flex items-center justify-between px-5 py-4 sm:px-6">
          <button type="button" onClick={onClose} className="inline-flex h-9 w-9 items-center justify-center rounded-full text-zinc-500 hover:bg-zinc-100">
            <X className="h-4 w-4" />
          </button>
          <p className="inline-flex items-center gap-2 text-[16px] font-semibold text-zinc-950">
            <TitleIcon className="h-4 w-4 text-zinc-500" strokeWidth={1.8} />
            {title}
          </p>
          {englishPreview ? (
            <button
              type="button"
              onClick={onConfirmSend}
              disabled={sending}
              className="rounded-full bg-zinc-900 px-4 py-2 text-[14px] font-semibold text-white disabled:opacity-40"
            >
              {sending ? "…" : t.inboxConfirmSend}
            </button>
          ) : (
            <span className="w-16" />
          )}
        </div>

        {!englishPreview ? (
          <div className="flex min-h-0 flex-1 flex-col px-5 pb-5 sm:px-6">
            <Field label={t.inboxTo} value={to} onChange={onTo} placeholder="guest@example.com" />
            <Field label={t.inboxSubject} value={subject} onChange={onSubject} dir="rtl" />
            <label className="mt-2 flex min-h-0 flex-1 flex-col">
              <span className="text-[12px] font-medium text-zinc-500">{t.inboxBody}</span>
              <textarea
                className="mt-2 min-h-[280px] flex-1 resize-none rounded-2xl bg-zinc-50/90 px-4 py-3 text-[15px] leading-relaxed text-zinc-900 outline-none ring-1 ring-inset ring-zinc-900/[0.04] focus:bg-white sm:min-h-[360px]"
                dir="rtl"
                lang="ar"
                value={body}
                onChange={(e) => onBody(e.target.value)}
                placeholder={t.inboxComposePlaceholder}
              />
            </label>
            <p className="mt-3 text-[12px] text-zinc-500">{t.inboxSendHint}</p>
            <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={onSaveDraft}
                disabled={!body.trim() || savingDraft}
                className="inline-flex h-11 items-center gap-2 rounded-full px-4 text-[13px] font-semibold text-zinc-700 ring-1 ring-inset ring-zinc-200 transition hover:bg-zinc-50 disabled:opacity-40"
              >
                {savingDraft ? "…" : t.inboxSaveDraft}
              </button>
              <button
                type="button"
                onClick={onConvert}
                disabled={!canConvert || converting}
                className="duaa-ai-ring inline-flex h-11 items-center gap-2 rounded-full ps-2.5 pe-4 shadow-[0_12px_40px_-16px_rgba(124,58,237,0.45)] disabled:opacity-40"
              >
                {converting ? (
                  <span className="duaa-ai-orb inline-flex h-7 w-7 items-center justify-center rounded-full text-white">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  </span>
                ) : (
                  <AiMark />
                )}
                <span className="duaa-ai-text text-[13px] font-semibold tracking-[0.04em]">
                  {converting ? t.inboxEnriching : t.inboxConvertToEnglish}
                </span>
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4 px-5 pb-6 sm:px-6">
            <p className="text-[11px] font-medium uppercase tracking-[0.08em] text-zinc-400">{t.inboxEnglishPreview}</p>
            <p className="min-h-[240px] whitespace-pre-wrap rounded-2xl bg-zinc-50/90 px-4 py-4 text-[15px] leading-relaxed text-zinc-900 sm:min-h-[320px]">
              {englishPreview}
            </p>
            <button type="button" onClick={onEditDraft} className="text-[14px] font-medium text-sky-600">
              {t.inboxEditArabic}
            </button>
          </div>
        )}
      </motion.div>
    </motion.div>
  );
}

function ConnectPane({
  status,
  workspaceName,
  t,
  clientId,
  clientSecret,
  onClientId,
  onClientSecret,
  saving,
  connecting,
  demoPending,
  onSave,
  onConnect,
  onDemo,
}: {
  status?: InboxStatus;
  workspaceName: string;
  t: Messages;
  clientId: string;
  clientSecret: string;
  onClientId: (v: string) => void;
  onClientSecret: (v: string) => void;
  saving: boolean;
  connecting: boolean;
  demoPending: boolean;
  onSave: () => void;
  onConnect: () => void;
  onDemo: () => void;
}) {
  const ready = canStartGmailOAuth(status);
  const title = workspaceName.trim()
    ? t.inboxConnectTitleFor.replace("{name}", workspaceName)
    : t.inboxConnectTitle;
  return (
    <div className="mx-auto max-w-lg py-4" data-testid="inbox-connect">
      <div className="relative overflow-hidden rounded-[32px] bg-gradient-to-br from-rose-50 via-white to-sky-50 p-[1px] shadow-[0_28px_60px_-36px_rgba(15,23,42,0.45)]">
        <div className="ios-glass rounded-[31px] bg-white/75 px-5 py-6 backdrop-blur-xl sm:px-7 sm:py-8">
          <div className="flex flex-col items-start gap-4">
            <GmailMark />
            <div>
              <h1 className="text-[28px] font-semibold tracking-tight text-zinc-950">{title}</h1>
              <p className="mt-2 text-[14px] leading-relaxed text-zinc-500">{t.inboxConnectBody}</p>
              <p className="mt-2 text-[12.5px] leading-relaxed text-zinc-500">{t.inboxTenantIsolation}</p>
            </div>
          </div>

          <div className="mt-7 flex flex-col gap-2.5">
            <button
              type="button"
              onClick={onConnect}
              disabled={connecting || !ready}
              className="rounded-2xl bg-zinc-900 px-4 py-3.5 text-[15px] font-semibold text-white shadow-[0_14px_30px_-16px_rgba(24,24,27,0.55)] transition enabled:hover:bg-zinc-800 disabled:opacity-40"
            >
              {connecting ? t.inboxEnriching : t.inboxConnectGmail}
            </button>
            {!ready ? <p className="text-[12.5px] leading-relaxed text-zinc-500">{t.inboxGmailMissing}</p> : null}
            <button
              type="button"
              onClick={onDemo}
              disabled={demoPending}
              className="rounded-2xl px-4 py-2.5 text-[14px] font-medium text-zinc-500 transition hover:bg-zinc-50 hover:text-zinc-700 disabled:opacity-40"
            >
              {t.inboxConnectDemo}
            </button>
          </div>

          <div className="mt-6 space-y-3 rounded-[20px] border border-zinc-100 bg-zinc-50/70 p-4" data-testid="inbox-gmail-app">
            <div>
              <p className="text-[13px] font-semibold text-zinc-900">{t.inboxGmailAppTitle}</p>
              <p className="mt-1 text-[12.5px] leading-relaxed text-zinc-500">{t.inboxGmailAppHint}</p>
            </div>
            <label className="block">
              <span className="text-[12px] font-medium text-zinc-500">Client ID</span>
              <input
                className="mt-1.5 w-full rounded-2xl bg-white px-3.5 py-2.5 text-[14px] text-zinc-900 outline-none ring-1 ring-inset ring-zinc-900/[0.05]"
                value={clientId}
                onChange={(e) => onClientId(e.target.value)}
                autoComplete="off"
              />
            </label>
            <label className="block">
              <span className="text-[12px] font-medium text-zinc-500">Client secret</span>
              <input
                type="password"
                className="mt-1.5 w-full rounded-2xl bg-white px-3.5 py-2.5 text-[14px] text-zinc-900 outline-none ring-1 ring-inset ring-zinc-900/[0.05]"
                value={clientSecret}
                onChange={(e) => onClientSecret(e.target.value)}
                autoComplete="off"
              />
            </label>
            {status?.redirectUrl ? (
              <div className="rounded-2xl bg-sky-50/70 px-3.5 py-3">
                <p className="text-[12px] font-medium text-sky-800">{t.inboxRedirectLabel}</p>
                <p className="mt-1 break-all font-mono text-[11px] leading-relaxed text-sky-950/80">{status.redirectUrl}</p>
              </div>
            ) : null}
            <button
              type="button"
              onClick={onSave}
              disabled={saving || !clientId.trim() || !clientSecret.trim()}
              className="w-full rounded-2xl bg-white px-4 py-3 text-[14px] font-semibold text-zinc-800 ring-1 ring-inset ring-zinc-200 transition enabled:hover:bg-zinc-50 disabled:opacity-40"
            >
              {saving ? t.inboxEnriching : t.inboxSaveApp}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function Field({
  label,
  value,
  onChange,
  placeholder,
  dir,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  dir?: "ltr" | "rtl" | "auto";
}) {
  return (
    <label className="flex items-center gap-3 border-b border-zinc-900/[0.06] py-3">
      <span className="w-14 shrink-0 text-[13px] text-zinc-500">{label}</span>
      <input
        className="min-w-0 flex-1 bg-transparent text-[15px] text-zinc-900 outline-none placeholder:text-zinc-400"
        dir={dir}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
      />
    </label>
  );
}

function ToolbarBtn({
  children,
  onClick,
  disabled,
  label,
}: {
  children: React.ReactNode;
  onClick: () => void;
  disabled?: boolean;
  label: string;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-zinc-600 transition hover:bg-zinc-100 disabled:opacity-40"
    >
      {children}
    </button>
  );
}

function EmptyDetail({ t }: { t: Messages }) {
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="flex h-full min-h-0 flex-col items-center justify-center gap-3 text-center"
    >
      <span className="flex h-14 w-14 items-center justify-center rounded-[22px] bg-zinc-100 text-zinc-400">
        <Mail className="h-6 w-6" strokeWidth={1.7} />
      </span>
      <p className="text-[14px] text-zinc-500">{t.inboxEmpty}</p>
    </motion.div>
  );
}
