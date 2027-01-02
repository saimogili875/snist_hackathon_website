"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Download, Menu, RefreshCw, Search, Send, Shield, X } from "lucide-react";
import { apiPostJson, getCsrfToken } from "@/lib/client-csrf";
import { formatIst } from "@/lib/time";
import { CircuitTreeEmblem } from "@/components/brand/CircuitTreeEmblem";
import { SignOutButton } from "@/components/ui/SignOutButton";
import { TeamDetailDrawer } from "@/components/admin/TeamDetailDrawer";
import { NotificationsPanel } from "@/components/admin/NotificationsPanel";
import { LiveEventsPanel } from "@/components/admin/LiveEventsPanel";

type AdminTab =
  | "overview"
  | "teams"
  | "payments"
  | "notifications"
  | "live"
  | "flags"
  | "content"
  | "audit";

interface EventBreakdown {
  totalTeams: number;
  paidTeams: number;
  unpaidTeams: number;
  revenuePaise: number;
}

interface SummaryData {
  totalTeams: number;
  savedButUnpaidTotal: number;
  paidTeams: number;
  onHoldTeams: number;
  rejectedTeams: number;
  mismatchPayments: number;
  totalRevenuePaise: number;
  totalCheckIns: number;
  totalCoupons: number;
  dateWisePayments: Array<{ dateIst: string; count: number; amountPaise: number }>;
  byEvent?: {
    hackathon: EventBreakdown;
    ideathon: EventBreakdown;
  };
}

interface TeamRow {
  id: string;
  code: string;
  name: string;
  eventSlug?: string;
  eventName: string;
  status: string;
  statusReason: string | null;
  leadName: string;
  leadMobile: string;
  leadEmail: string;
  college: string;
  memberCount: number;
  problemTrack: string | null;
}

interface PaymentRow {
  id: string;
  teamId: string;
  teamCode: string;
  teamName: string;
  teamStatus: string;
  eventSlug: string;
  eventName: string;
  utr: string | null;
  amountPaise: number;
  currency: string;
  status: "SUBMITTED" | "APPROVED" | "REJECTED";
  rejectReason: string | null;
  screenshotUrl: string;
  reviewerName: string | null;
  ageMinutes: number;
  dateIst: string;
  createdAt: string;
  reviewedAt: string | null;
}

interface EventConfigRow {
  id: string;
  slug: string;
  name: string;
  feePaise: number;
  currency: string;
  whatsappCommunityUrl: string | null;
}

interface FlagRow {
  key: string;
  label: string;
  isEnabled: boolean;
  comingSoonMessage: string | null;
}

interface AuditRow {
  id: string;
  action: string;
  targetType: string;
  targetId: string | null;
  actorRole: string | null;
  createdAt: string;
  actor: { email: string; role: string } | null;
}

interface PendingStatusChange {
  team: TeamRow;
  nextStatus: string;
  reason: string;
}

interface PendingPaymentLink {
  team: TeamRow;
  channel: "EMAIL" | "WHATSAPP" | "BOTH";
}

interface PendingEventSave {
  event: EventConfigRow;
  feePaise: number;
  whatsappCommunityUrl: string | null;
}

const PAGE_SIZE = 25;

export function AdminConsole({ initialSummary }: { initialSummary: SummaryData }) {
  const [tab, setTab] = useState<AdminTab>("overview");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [summary, setSummary] = useState<SummaryData>(initialSummary);

  const [teams, setTeams] = useState<TeamRow[]>([]);
  const [teamsTotal, setTeamsTotal] = useState(0);
  const [teamsPage, setTeamsPage] = useState(0);
  const [teamEventFilter, setTeamEventFilter] = useState<"" | "hackathon" | "ideathon">("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [groupByStatus, setGroupByStatus] = useState(false);

  const [payments, setPayments] = useState<PaymentRow[]>([]);
  const [paymentsTotal, setPaymentsTotal] = useState(0);
  const [paymentsPage, setPaymentsPage] = useState(0);
  const [paymentEventFilter, setPaymentEventFilter] = useState<"" | "hackathon" | "ideathon">("");
  const [paymentSearch, setPaymentSearch] = useState("");

  const [events, setEvents] = useState<EventConfigRow[]>([]);
  const [eventDrafts, setEventDrafts] = useState<Record<string, { feeInr: string; whatsappUrl: string }>>({});
  const [savingEventId, setSavingEventId] = useState<string | null>(null);
  const [flags, setFlags] = useState<FlagRow[]>([]);
  const [logs, setLogs] = useState<AuditRow[]>([]);

  const [tabLoading, setTabLoading] = useState(false);
  const [tabError, setTabError] = useState<string | null>(null);

  const [selectedTeamId, setSelectedTeamId] = useState<string | null>(null);
  const [pendingChange, setPendingChange] = useState<PendingStatusChange | null>(null);
  const [pendingFlag, setPendingFlag] = useState<FlagRow | null>(null);
  const [pendingEventSave, setPendingEventSave] = useState<PendingEventSave | null>(null);
  const [pendingPayLink, setPendingPayLink] = useState<PendingPaymentLink | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  const loadTabData = useCallback(async () => {
    if (tab === "notifications" || tab === "live") {
      setTabLoading(false);
      setTabError(null);
      return;
    }

    setTabLoading(true);
    setTabError(null);
    try {
      if (tab === "overview") {
        const r = await fetch("/api/admin/reports/summary", { credentials: "same-origin", cache: "no-store" });
        if (!r.ok) {
          setTabError("Could not load overview summary.");
          return;
        }
        setSummary((await r.json()) as SummaryData);
      } else if (tab === "teams") {
        const params = new URLSearchParams({
          limit: String(PAGE_SIZE),
          offset: String(teamsPage * PAGE_SIZE),
        });
        if (search.trim()) params.set("q", search.trim());
        if (teamEventFilter) params.set("eventSlug", teamEventFilter);
        if (statusFilter) params.set("status", statusFilter);
        if (groupByStatus) params.set("groupByStatus", "true");
        const r = await fetch(`/api/admin/teams?${params.toString()}`, {
          credentials: "same-origin",
          cache: "no-store",
        });
        if (!r.ok) {
          setTabError("Could not load teams.");
          setTeams([]);
          return;
        }
        const j = (await r.json()) as { rows: TeamRow[]; total?: number };
        setTeams(j.rows);
        setTeamsTotal(j.total ?? j.rows.length);
      } else if (tab === "payments") {
        const params = new URLSearchParams({
          limit: String(PAGE_SIZE),
          offset: String(paymentsPage * PAGE_SIZE),
        });
        if (paymentEventFilter) params.set("eventSlug", paymentEventFilter);
        if (paymentSearch.trim()) params.set("q", paymentSearch.trim());
        const r = await fetch(`/api/admin/payments?${params.toString()}`, {
          credentials: "same-origin",
          cache: "no-store",
        });
        if (!r.ok) {
          setTabError("Could not load payments.");
          setPayments([]);
          return;
        }
        const j = (await r.json()) as { payments: PaymentRow[]; total?: number };
        setPayments(j.payments);
        setPaymentsTotal(j.total ?? j.payments.length);
      } else if (tab === "flags" || tab === "content") {
        const r = await fetch("/api/admin/content", { credentials: "same-origin", cache: "no-store" });
        if (!r.ok) {
          setTabError("Could not load configuration.");
          return;
        }
        const j = (await r.json()) as { flags: FlagRow[]; events?: EventConfigRow[] };
        setFlags(j.flags);
        if (j.events) {
          setEvents(j.events);
          setEventDrafts(
            Object.fromEntries(
              j.events.map((ev) => [
                ev.id,
                {
                  feeInr: (ev.feePaise / 100).toString(),
                  whatsappUrl: ev.whatsappCommunityUrl ?? "",
                },
              ]),
            ),
          );
        }
      } else if (tab === "audit") {
        const r = await fetch("/api/admin/audit-logs?limit=100", { credentials: "same-origin", cache: "no-store" });
        if (!r.ok) {
          setTabError("Could not load audit logs.");
          setLogs([]);
          return;
        }
        const j = (await r.json()) as { logs: AuditRow[] };
        setLogs(j.logs);
      }
    } catch {
      setTabError("Network error while loading data.");
    } finally {
      setTabLoading(false);
    }
  }, [
    tab,
    teamsPage,
    search,
    teamEventFilter,
    statusFilter,
    groupByStatus,
    paymentsPage,
    paymentEventFilter,
    paymentSearch,
  ]);

  useEffect(() => {
    void loadTabData();
  }, [loadTabData]);

  useEffect(() => {
    if (!mobileMenuOpen && !pendingChange && !pendingFlag && !pendingEventSave && !pendingPayLink) {
      return;
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setMobileMenuOpen(false);
        setPendingChange(null);
        setPendingFlag(null);
        setPendingEventSave(null);
        setPendingPayLink(null);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileMenuOpen, pendingChange, pendingFlag, pendingEventSave, pendingPayLink]);

  function requestStatusChange(team: TeamRow, nextStatus: string) {
    if (nextStatus === team.status) return;
    setPendingChange({ team, nextStatus, reason: "" });
  }

  async function confirmStatusChange() {
    if (!pendingChange) return;
    const { team, nextStatus, reason } = pendingChange;
    const requiresReason = nextStatus === "ON_HOLD" || nextStatus === "REJECTED";
    if (requiresReason && !reason.trim()) {
      setFeedback({ kind: "err", text: `A reason is required when setting a team to ${nextStatus}.` });
      return;
    }

    setConfirmBusy(true);
    try {
      const csrfToken = await getCsrfToken();
      const res = await fetch(`/api/admin/teams/${team.id}`, {
        method: "PATCH",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", "x-csrf-token": csrfToken },
        body: JSON.stringify({
          status: nextStatus,
          ...(reason.trim() ? { statusReason: reason.trim() } : {}),
        }),
      });
      const j = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
      setFeedback(
        res.ok
          ? { kind: "ok", text: `Updated ${team.code} status to ${nextStatus} (audit logged).` }
          : { kind: "err", text: j.error?.message ?? "Update failed." },
      );
      setPendingChange(null);
      void loadTabData();
    } finally {
      setConfirmBusy(false);
    }
  }

  function requestSaveEventConfig(ev: EventConfigRow) {
    const draft = eventDrafts[ev.id];
    if (!draft) return;

    const feeNumber = Number(draft.feeInr);
    if (!Number.isFinite(feeNumber) || feeNumber < 0) {
      setFeedback({ kind: "err", text: `Enter a valid non-negative INR fee for ${ev.name}.` });
      return;
    }
    const feePaise = Math.round(feeNumber * 100);
    const trimmedUrl = draft.whatsappUrl.trim();
    if (trimmedUrl && !/^https:\/\//i.test(trimmedUrl)) {
      setFeedback({ kind: "err", text: "WhatsApp community link must start with https://" });
      return;
    }

    setPendingEventSave({
      event: ev,
      feePaise,
      whatsappCommunityUrl: trimmedUrl || null,
    });
  }

  async function confirmSaveEventConfig() {
    if (!pendingEventSave) return;
    const { event, feePaise, whatsappCommunityUrl } = pendingEventSave;
    setSavingEventId(event.id);
    setConfirmBusy(true);
    setFeedback(null);
    try {
      const res = await apiPostJson<{ error?: { message?: string } }>("/api/admin/content", {
        action: "updateEventConfig",
        payload: {
          eventId: event.id,
          feePaise,
          whatsappCommunityUrl,
        },
      });
      setFeedback(
        res.ok
          ? { kind: "ok", text: `Saved ${event.name} fee & WhatsApp link (audit logged).` }
          : { kind: "err", text: res.data.error?.message ?? "Could not save event configuration." },
      );
      setPendingEventSave(null);
      if (res.ok) void loadTabData();
    } finally {
      setSavingEventId(null);
      setConfirmBusy(false);
    }
  }

  async function confirmToggleFlag() {
    if (!pendingFlag) return;
    setConfirmBusy(true);
    try {
      const res = await apiPostJson<{ error?: { message?: string } }>("/api/admin/content", {
        action: "toggleFeatureFlag",
        payload: { key: pendingFlag.key, isEnabled: !pendingFlag.isEnabled },
      });
      setFeedback(
        res.ok
          ? {
              kind: "ok",
              text: `Toggled ${pendingFlag.key} -> ${!pendingFlag.isEnabled ? "ON" : "OFF"} (audit logged).`,
            }
          : { kind: "err", text: res.data.error?.message ?? "Failed." },
      );
      setPendingFlag(null);
      void loadTabData();
    } finally {
      setConfirmBusy(false);
    }
  }

  async function confirmSendPaymentLink() {
    if (!pendingPayLink) return;
    setConfirmBusy(true);
    try {
      const res = await apiPostJson<{
        sentCount?: number;
        failedCount?: number;
        skippedCount?: number;
        errors?: string[];
        error?: { message?: string };
      }>("/api/admin/notifications/payment-link", {
        teamId: pendingPayLink.team.id,
        channel: pendingPayLink.channel,
      });
      if (!res.ok) {
        setFeedback({ kind: "err", text: res.data.error?.message ?? "Failed to send payment link." });
      } else {
        const { sentCount = 0, failedCount = 0, skippedCount = 0, errors = [] } = res.data;
        if (failedCount > 0 && sentCount === 0) {
          setFeedback({ kind: "err", text: errors[0] ?? "Payment link dispatch failed." });
        } else {
          setFeedback({
            kind: "ok",
            text: `Payment link for ${pendingPayLink.team.code}: ${sentCount} sent, ${skippedCount} skipped, ${failedCount} failed (audit logged).`,
          });
        }
      }
      setPendingPayLink(null);
    } finally {
      setConfirmBusy(false);
    }
  }

  async function reviewPaymentSubmission(
    submissionId: string,
    action: "APPROVE" | "REJECT",
    reason?: string,
  ) {
    const res = await apiPostJson<{
      idempotent?: boolean;
      status?: string;
      error?: { message?: string };
    }>(`/api/admin/payments/${submissionId}/review`, {
      action,
      ...(reason ? { reason } : {}),
    });
    setFeedback(
      res.ok
        ? {
            kind: "ok",
            text:
              action === "APPROVE"
                ? "Payment approved. Team marked PAID and confirmation artifacts queued."
                : "Payment rejected. Team returned to INCOMPLETE with reason.",
          }
        : { kind: "err", text: res.data.error?.message ?? "Payment review failed." },
    );
    void loadTabData();
  }

  const navItems: Array<[AdminTab, string]> = [
    ["overview", "Overview & Reports"],
    ["teams", "Teams Directory"],
    ["payments", "UPI Payments Queue"],
    ["notifications", "Notifications"],
    ["live", "Submissions & Check-ins"],
    ["flags", "Feature Flags (Toggles)"],
    ["content", "Content & Links"],
    ["audit", "Audit Log"],
  ];

  const groupedTeams = groupByStatus
    ? teams.reduce<Record<string, TeamRow[]>>((acc, t) => {
        const list = acc[t.status] ?? [];
        list.push(t);
        acc[t.status] = list;
        return acc;
      }, {})
    : { All: teams };

  const teamsTotalPages = Math.max(1, Math.ceil(teamsTotal / PAGE_SIZE));
  const paymentsTotalPages = Math.max(1, Math.ceil(paymentsTotal / PAGE_SIZE));
  const maxDateRevenuePaise = Math.max(
    1,
    ...summary.dateWisePayments.map((d) => d.amountPaise),
  );

  function renderNavButtons(onSelect?: () => void) {
    return (
      <>
        {navItems.map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => {
              setTab(key);
              onSelect?.();
            }}
            className={`block w-full rounded-sm px-3 py-2.5 text-left transition-colors ${
              tab === key
                ? "bg-[#D4AF5A]/15 font-semibold text-[var(--gold-bright)]"
                : "text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
            }`}
          >
            {label}
          </button>
        ))}
        <Link
          href="/desk"
          onClick={onSelect}
          className="mt-4 block rounded-sm border border-[var(--border-subtle)] px-3 py-2 text-xs text-[var(--teal-text)] hover:border-[var(--teal)]"
        >
          Open Registration Desk Scanner &rarr;
        </Link>
      </>
    );
  }

  const requiresReason =
    pendingChange?.nextStatus === "ON_HOLD" || pendingChange?.nextStatus === "REJECTED";

  return (
    <div className="flex min-h-dvh flex-col bg-black text-[var(--text-primary)] lg:flex-row">
      {/* Mobile Header & Drawer */}
      <div className="flex items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 lg:hidden">
        <Link href="/" className="flex items-center gap-2">
          <CircuitTreeEmblem className="h-7 w-7" decorative />
          <div>
            <span className="font-brand block text-base font-semibold text-[var(--gold)]">NavaSrushti&apos;27</span>
            <span className="block text-[9px] uppercase tracking-[0.18em] text-[var(--maroon-text)]">Super Admin</span>
          </div>
        </Link>
        <button
          type="button"
          aria-expanded={mobileMenuOpen}
          aria-controls="admin-mobile-nav"
          aria-label={mobileMenuOpen ? "Close admin menu" : "Open admin menu"}
          onClick={() => setMobileMenuOpen((v) => !v)}
          className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-sm border border-[var(--border-default)] text-[var(--gold)]"
        >
          {mobileMenuOpen ? <X className="h-5 w-5" aria-hidden="true" /> : <Menu className="h-5 w-5" aria-hidden="true" />}
        </button>
      </div>

      {mobileMenuOpen && (
        <nav
          id="admin-mobile-nav"
          aria-label="Admin sections mobile"
          className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 text-sm lg:hidden"
        >
          <div className="space-y-1">{renderNavButtons(() => setMobileMenuOpen(false))}</div>
          <div className="mt-4 border-t border-[var(--border-subtle)] pt-3">
            <SignOutButton />
          </div>
        </nav>
      )}

      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 border-r border-[var(--border-subtle)] bg-[var(--bg-surface)] lg:flex lg:flex-col">
        <div className="border-b border-[var(--border-subtle)] p-5">
          <Link href="/" className="flex items-center gap-2.5">
            <CircuitTreeEmblem className="h-8 w-8" decorative />
            <div>
              <span className="font-brand block text-lg font-semibold text-[var(--gold)]">NavaSrushti&apos;27</span>
              <span className="block text-[10px] uppercase tracking-[0.18em] text-[var(--maroon-text)]">Super Admin</span>
            </div>
          </Link>
        </div>

        <nav aria-label="Admin sections" className="flex-1 space-y-1 p-3 text-sm">
          {renderNavButtons()}
        </nav>

        <div className="border-t border-[var(--border-subtle)] p-4">
          <SignOutButton />
        </div>
      </aside>

      <main className="flex-1 overflow-x-auto px-5 py-8 sm:px-8">
        <div className="mx-auto max-w-6xl space-y-6">
          <header className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--border-subtle)] pb-5">
            <div>
              <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.18em] text-[var(--maroon-text)]">
                <Shield className="h-3.5 w-3.5" aria-hidden="true" />
                SUPER_ADMIN Console
              </p>
              <h1 id="main-content" tabIndex={-1} className="font-brand mt-1 text-3xl font-semibold text-[var(--gold)]">
                {navItems.find(([k]) => k === tab)?.[1]}
              </h1>
            </div>
            <button
              type="button"
              onClick={() => void loadTabData()}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-sm border border-[var(--border-default)] px-3.5 text-xs hover:border-[var(--gold)]"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Refresh
            </button>
          </header>

          {feedback && (
            <div
              role={feedback.kind === "err" ? "alert" : "status"}
              className={`rounded-sm border px-4 py-2.5 text-sm ${
                feedback.kind === "err"
                  ? "border-[var(--maroon)] bg-[#7A2E3A]/15 text-[var(--maroon-text)]"
                  : "border-[var(--emerald)] bg-[#3D6E52]/15 text-[var(--emerald-text)]"
              }`}
            >
              {feedback.text}
            </div>
          )}

          {tabError && (
            <div className="rounded-sm border border-[var(--maroon)] bg-[#7A2E3A]/15 p-5 text-sm text-[var(--maroon-text)]">
              <p>{tabError}</p>
              <button
                type="button"
                onClick={() => void loadTabData()}
                className="mt-3 inline-flex items-center gap-1.5 rounded-sm border border-[var(--border-default)] px-3 py-1.5 text-xs text-[var(--text-primary)] hover:border-[var(--gold)]"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Retry
              </button>
            </div>
          )}

          {tabLoading && !tabError && (
            <div className="rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-8 text-center text-sm text-[var(--text-muted)]">
              Loading...
            </div>
          )}

          {tab === "overview" && !tabLoading && !tabError && (
            <div className="space-y-6">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {[
                  ["Total Teams", summary.totalTeams],
                  ["Saved & Unpaid", summary.savedButUnpaidTotal],
                  ["Paid Teams", summary.paidTeams],
                  ["Revenue (INR)", (summary.totalRevenuePaise / 100).toLocaleString("en-IN")],
                  ["On Hold / Rejected", `${summary.onHoldTeams} / ${summary.rejectedTeams}`],
                  ["Pending UPI Reviews", summary.mismatchPayments],
                  ["Check-ins", summary.totalCheckIns],
                  ["Meals Redeemed", summary.totalCoupons],
                ].map(([label, val]) => (
                  <div key={String(label)} className="editorial-card rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
                    <p className="text-xs uppercase tracking-[0.14em] text-[var(--text-muted)]">{label}</p>
                    <p className="font-brand mt-2 text-3xl font-semibold text-[var(--gold-bright)]">{val}</p>
                  </div>
                ))}
              </div>

              {summary.byEvent && (
                <div className="grid gap-4 sm:grid-cols-2">
                  {(
                    [
                      ["Hackathon", summary.byEvent.hackathon],
                      ["Ideathon", summary.byEvent.ideathon],
                    ] as const
                  ).map(([title, stats]) => (
                    <div
                      key={title}
                      className="rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5"
                    >
                      <h2 className="font-brand text-xl font-semibold text-[var(--gold)]">{title}</h2>
                      <div className="mt-3 grid grid-cols-2 gap-3 text-xs">
                        <div>
                          <span className="text-[var(--text-muted)]">Total / Paid</span>
                          <p className="mt-0.5 text-base font-semibold text-[var(--text-primary)]">
                            {stats.totalTeams} / {stats.paidTeams}
                          </p>
                        </div>
                        <div>
                          <span className="text-[var(--text-muted)]">Unpaid / Revenue</span>
                          <p className="mt-0.5 text-base font-semibold text-[var(--gold-bright)]">
                            {stats.unpaidTeams} &middot; INR {(stats.revenuePaise / 100).toLocaleString("en-IN")}
                          </p>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Date-wise Payments (IST) */}
              <div className="editorial-card rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-brand text-xl font-semibold text-[var(--gold)]">
                    Date-wise Payments (IST)
                  </h2>
                  <span className="text-xs text-[var(--text-secondary)]">
                    Total Revenue:{" "}
                    <strong className="text-[var(--gold-bright)]">
                      INR {(summary.totalRevenuePaise / 100).toLocaleString("en-IN")}
                    </strong>
                  </span>
                </div>

                {summary.dateWisePayments.length === 0 ? (
                  <p className="mt-4 text-sm text-[var(--text-muted)]">No captured payments yet.</p>
                ) : (
                  <div className="mt-4 overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-[var(--border-subtle)] uppercase tracking-wider text-[var(--text-muted)]">
                        <tr>
                          <th scope="col" className="py-2 pr-3">Date (IST)</th>
                          <th scope="col" className="py-2 px-3">Count</th>
                          <th scope="col" className="py-2 px-3">Amount (INR)</th>
                          <th scope="col" className="py-2 pl-3 w-1/3">Share</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border-subtle)]">
                        {summary.dateWisePayments.map((d) => {
                          const pct = Math.max(4, Math.round((d.amountPaise / maxDateRevenuePaise) * 100));
                          return (
                            <tr key={d.dateIst}>
                              <td className="py-2.5 pr-3 font-mono">{d.dateIst}</td>
                              <td className="py-2.5 px-3">{d.count}</td>
                              <td className="py-2.5 px-3 font-medium text-[var(--gold-bright)]">
                                {(d.amountPaise / 100).toLocaleString("en-IN")}
                              </td>
                              <td className="py-2.5 pl-3">
                                <div className="h-2 w-full rounded-sm bg-black">
                                  <div
                                    className="h-2 rounded-sm bg-[var(--gold)]"
                                    style={{ width: `${pct}%` }}
                                  />
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                      <tfoot className="border-t border-[var(--border-gold)] font-semibold text-[var(--gold-bright)]">
                        <tr>
                          <td className="py-2.5 pr-3">Total</td>
                          <td className="py-2.5 px-3">
                            {summary.dateWisePayments.reduce((s, d) => s + d.count, 0)}
                          </td>
                          <td className="py-2.5 px-3">
                            {(summary.totalRevenuePaise / 100).toLocaleString("en-IN")}
                          </td>
                          <td className="py-2.5 pl-3" />
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                )}
              </div>

              <div className="editorial-card rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
                <h2 className="font-brand text-xl font-semibold text-[var(--gold)]">Safe Formula-Escaped Exports</h2>
                <div className="mt-4 flex flex-wrap gap-2.5">
                  {(["teams", "payments", "submissions", "checkins", "coupons"] as const).map((res) => (
                    <span key={res} className="inline-flex overflow-hidden rounded-sm border border-[var(--border-default)] text-xs">
                      <a href={`/api/admin/exports/${res}?format=csv`} className="inline-flex items-center gap-1 px-3 py-2 hover:bg-[var(--bg-hover)]">
                        <Download className="h-3.5 w-3.5 text-[var(--gold)]" aria-hidden="true" />
                        {res}.csv
                      </a>
                      <a href={`/api/admin/exports/${res}?format=xlsx`} className="border-l border-[var(--border-default)] px-3 py-2 text-[var(--teal-text)] hover:bg-[var(--bg-hover)]">
                        .xlsx
                      </a>
                    </span>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === "teams" && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-3">
                <div className="relative min-w-[220px] flex-1">
                  <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[var(--text-muted)]" aria-hidden="true" />
                  <input
                    type="search"
                    aria-label="Search teams by name, code, UUID, lead name, mobile, or email"
                    placeholder="Search team, NS27-HK-0001, lead name, mobile, or email..."
                    value={search}
                    onChange={(e) => {
                      setSearch(e.target.value);
                      setTeamsPage(0);
                    }}
                    className="w-full rounded-sm border border-[var(--border-default)] bg-black py-2 pl-9 pr-3 text-sm"
                  />
                </div>
                <select
                  aria-label="Filter by event"
                  value={teamEventFilter}
                  onChange={(e) => {
                    setTeamEventFilter(e.target.value as "" | "hackathon" | "ideathon");
                    setTeamsPage(0);
                  }}
                  className="rounded-sm border border-[var(--border-default)] bg-black px-3 py-2 text-sm"
                >
                  <option value="">All Events</option>
                  <option value="hackathon">Hackathon</option>
                  <option value="ideathon">Ideathon</option>
                </select>
                <select
                  aria-label="Filter by status"
                  value={statusFilter}
                  onChange={(e) => {
                    setStatusFilter(e.target.value);
                    setTeamsPage(0);
                  }}
                  className="rounded-sm border border-[var(--border-default)] bg-black px-3 py-2 text-sm"
                >
                  <option value="">All Statuses</option>
                  {["INCOMPLETE", "PAYMENT_PENDING", "PAID", "ON_HOLD", "REJECTED", "REFUNDED"].map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
                <label className="inline-flex items-center gap-2 text-xs text-[var(--text-secondary)]">
                  <input
                    type="checkbox"
                    checked={groupByStatus}
                    onChange={(e) => setGroupByStatus(e.target.checked)}
                    className="accent-[#D4AF5A]"
                  />
                  Group by status
                </label>
              </div>

              {!tabLoading && !tabError && teams.length === 0 && (
                <div className="rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-8 text-center text-sm text-[var(--text-muted)]">
                  No teams found.
                </div>
              )}

              {!tabLoading &&
                !tabError &&
                teams.length > 0 &&
                Object.entries(groupedTeams).map(([groupName, groupRows]) => (
                  <section key={groupName} className="overflow-x-auto rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
                    {groupByStatus && (
                      <h2 className="border-b border-[var(--border-subtle)] px-4 py-2.5 text-xs font-semibold uppercase tracking-wider text-[var(--gold)]">
                        {groupName} ({groupRows.length})
                      </h2>
                    )}
                    <table className="w-full text-left text-xs">
                      <caption className="visually-hidden">Registered teams table</caption>
                      <thead className="border-b border-[var(--border-subtle)] uppercase tracking-wider text-[var(--text-muted)]">
                        <tr>
                          <th scope="col" className="p-3">Team ID</th>
                          <th scope="col" className="p-3">Team Name</th>
                          <th scope="col" className="p-3">Event</th>
                          <th scope="col" className="p-3">Team-Lead</th>
                          <th scope="col" className="p-3">Status</th>
                          <th scope="col" className="p-3">Mobile / Email</th>
                          <th scope="col" className="p-3">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border-subtle)]">
                        {groupRows.map((t) => {
                          const canPayLink = t.status === "INCOMPLETE" || t.status === "PAYMENT_PENDING";
                          return (
                            <tr key={t.id} className="hover:bg-[var(--bg-hover)]/40">
                              <td className="p-3 font-mono">
                                <button
                                  type="button"
                                  onClick={() => setSelectedTeamId(t.id)}
                                  className="text-[var(--gold)] hover:underline"
                                >
                                  {t.code}
                                </button>
                              </td>
                              <td className="p-3 font-medium">
                                <button
                                  type="button"
                                  onClick={() => setSelectedTeamId(t.id)}
                                  className="text-left hover:text-[var(--gold-bright)]"
                                >
                                  {t.name}
                                </button>
                              </td>
                              <td className="p-3 text-[var(--text-secondary)]">{t.eventName}</td>
                              <td className="p-3">{t.leadName}</td>
                              <td className="p-3">{t.status}</td>
                              <td className="p-3">
                                <span className="block font-mono">{t.leadMobile}</span>
                                <span className="block text-[var(--text-muted)]">{t.leadEmail}</span>
                              </td>
                              <td className="p-3">
                                <div className="flex flex-wrap items-center gap-2">
                                  <select
                                    aria-label={`Change status for ${t.code}`}
                                    value={t.status}
                                    onChange={(e) => requestStatusChange(t, e.target.value)}
                                    className="rounded-sm border border-[var(--border-default)] bg-black px-2 py-1 text-xs"
                                  >
                                    {["INCOMPLETE", "PAYMENT_PENDING", "PAID", "ON_HOLD", "REJECTED", "REFUNDED"].map((s) => (
                                      <option key={s} value={s}>{s}</option>
                                    ))}
                                  </select>
                                  {canPayLink && (
                                    <button
                                      type="button"
                                      onClick={() => setPendingPayLink({ team: t, channel: "EMAIL" })}
                                      className="inline-flex items-center gap-1 rounded-sm border border-[var(--teal)] px-2 py-1 text-[11px] text-[var(--teal-text)] hover:bg-[var(--teal)]/15"
                                    >
                                      <Send className="h-3 w-3" />
                                      Send Payment Link
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </section>
                ))}

              <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-[var(--text-secondary)]">
                <span>
                  Total Teams: <strong>{teamsTotal}</strong> &middot; Page {teamsPage + 1} of {teamsTotalPages}
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={teamsPage === 0 || tabLoading}
                    onClick={() => setTeamsPage((p) => Math.max(0, p - 1))}
                    className="rounded-sm border border-[var(--border-default)] px-3 py-1.5 hover:border-[var(--gold)] disabled:opacity-40"
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    disabled={teamsPage + 1 >= teamsTotalPages || tabLoading}
                    onClick={() => setTeamsPage((p) => p + 1)}
                    className="rounded-sm border border-[var(--border-default)] px-3 py-1.5 hover:border-[var(--gold)] disabled:opacity-40"
                  >
                    Next
                  </button>
                </div>
              </div>
            </div>
          )}

          {tab === "payments" && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-3">
                <div className="relative min-w-[220px] flex-1">
                  <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[var(--text-muted)]" aria-hidden="true" />
                  <input
                    type="search"
                    aria-label="Search payments by team code, team name, or UTR"
                    placeholder="Search team code, team name, or 12-digit UTR..."
                    value={paymentSearch}
                    onChange={(e) => {
                      setPaymentSearch(e.target.value);
                      setPaymentsPage(0);
                    }}
                    className="w-full rounded-sm border border-[var(--border-default)] bg-black py-2 pl-9 pr-3 text-sm"
                  />
                </div>
                <select
                  aria-label="Filter payments by event"
                  value={paymentEventFilter}
                  onChange={(e) => {
                    setPaymentEventFilter(e.target.value as "" | "hackathon" | "ideathon");
                    setPaymentsPage(0);
                  }}
                  className="rounded-sm border border-[var(--border-default)] bg-black px-3 py-2 text-sm"
                >
                  <option value="">All Events</option>
                  <option value="hackathon">Hackathon</option>
                  <option value="ideathon">Ideathon</option>
                </select>
              </div>

              {!tabLoading && !tabError && payments.length === 0 && (
                <div className="rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-8 text-center text-sm text-[var(--text-muted)]">
                  No payments found.
                </div>
              )}

              {!tabLoading && !tabError && payments.length > 0 && (
                <div className="overflow-x-auto rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
                  <table className="w-full text-left text-xs">
                    <caption className="visually-hidden">UPI payment submissions</caption>
                    <thead className="border-b border-[var(--border-subtle)] uppercase tracking-wider text-[var(--text-muted)]">
                      <tr>
                        <th scope="col" className="p-3">Date (IST)</th>
                        <th scope="col" className="p-3">Team</th>
                        <th scope="col" className="p-3">Event</th>
                        <th scope="col" className="p-3">Amount</th>
                        <th scope="col" className="p-3">UTR</th>
                        <th scope="col" className="p-3">Screenshot</th>
                        <th scope="col" className="p-3">Status</th>
                        <th scope="col" className="p-3">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-subtle)]">
                      {payments.map((p) => (
                        <tr key={p.id}>
                          <td className="p-3 font-mono">
                            <div>{p.dateIst}</div>
                            {p.status === "SUBMITTED" && (
                              <div className="text-[10px] text-[var(--text-muted)]">{p.ageMinutes}m ago</div>
                            )}
                          </td>
                          <td className="p-3">
                            <button
                              type="button"
                              onClick={() => setSelectedTeamId(p.teamId)}
                              className="font-mono text-[var(--gold)] hover:underline"
                            >
                              {p.teamCode}
                            </button>{" "}
                            — {p.teamName}
                          </td>
                          <td className="p-3 text-[var(--text-secondary)]">{p.eventName}</td>
                          <td className="p-3">{p.currency} {(p.amountPaise / 100).toLocaleString("en-IN")}</td>
                          <td className="p-3 font-mono">{p.utr ?? "Screenshot only"}</td>
                          <td className="p-3">
                            <a
                              href={p.screenshotUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-[var(--gold)] underline hover:text-[var(--gold-bright)]"
                            >
                              View Proof
                            </a>
                          </td>
                          <td className="p-3">
                            <span className={
                              p.status === "APPROVED"
                                ? "text-[var(--emerald-text)]"
                                : p.status === "REJECTED"
                                  ? "text-[var(--maroon-text)]"
                                  : "text-[var(--mustard-text)]"
                            }>
                              {p.status}
                            </span>
                            {p.rejectReason ? ` (${p.rejectReason})` : ""}
                          </td>
                          <td className="p-3">
                            {p.status === "SUBMITTED" ? (
                              <div className="flex flex-wrap gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => void reviewPaymentSubmission(p.id, "APPROVE")}
                                  className="rounded-sm border border-[var(--emerald)] bg-[#3D6E52]/20 px-2.5 py-1 font-semibold text-[var(--emerald-text)] hover:bg-[#3D6E52]/35"
                                >
                                  Approve
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    const reason = window.prompt("Enter rejection reason (min 3 chars):");
                                    if (reason && reason.trim().length >= 3) {
                                      void reviewPaymentSubmission(p.id, "REJECT", reason.trim());
                                    }
                                  }}
                                  className="rounded-sm border border-[var(--maroon)] bg-[#7A2E3A]/20 px-2.5 py-1 font-semibold text-[var(--maroon-text)] hover:bg-[#7A2E3A]/35"
                                >
                                  Reject
                                </button>
                              </div>
                            ) : (
                              <span className="text-[var(--text-muted)]">
                                {p.reviewerName ?? "Reviewed"}
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-[var(--text-secondary)]">
                <span>
                  Total Payments: <strong>{paymentsTotal}</strong> &middot; Page {paymentsPage + 1} of {paymentsTotalPages}
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={paymentsPage === 0 || tabLoading}
                    onClick={() => setPaymentsPage((p) => Math.max(0, p - 1))}
                    className="rounded-sm border border-[var(--border-default)] px-3 py-1.5 hover:border-[var(--gold)] disabled:opacity-40"
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    disabled={paymentsPage + 1 >= paymentsTotalPages || tabLoading}
                    onClick={() => setPaymentsPage((p) => p + 1)}
                    className="rounded-sm border border-[var(--border-default)] px-3 py-1.5 hover:border-[var(--gold)] disabled:opacity-40"
                  >
                    Next
                  </button>
                </div>
              </div>
            </div>
          )}

          {tab === "notifications" && <NotificationsPanel onFeedback={setFeedback} />}

          {tab === "live" && <LiveEventsPanel onSelectTeam={(id) => setSelectedTeamId(id)} />}

          {tab === "flags" && !tabLoading && !tabError && (
            flags.length === 0 ? (
              <div className="rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-8 text-center text-sm text-[var(--text-muted)]">
                No feature flags configured.
              </div>
            ) : (
              <ul className="space-y-3">
                {flags.map((f) => (
                  <li key={f.key} className="flex flex-wrap items-center justify-between gap-4 rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
                    <div>
                      <p className="font-medium text-[var(--text-primary)]">{f.label}</p>
                      <p className="font-mono text-xs text-[var(--text-muted)]">{f.key}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setPendingFlag(f)}
                      className={`rounded-sm border px-4 py-1.5 text-xs font-semibold ${
                        f.isEnabled
                          ? "border-[var(--emerald)] bg-[#3D6E52]/20 text-[var(--emerald-text)]"
                          : "border-[var(--border-default)] text-[var(--text-muted)]"
                      }`}
                    >
                      {f.isEnabled ? "ENABLED" : "COMING SOON (OFF)"}
                    </button>
                  </li>
                ))}
              </ul>
            )
          )}

          {tab === "content" && !tabLoading && !tabError && (
            <div className="space-y-5">
              <section className="rounded-sm border border-[var(--border-gold)] bg-[var(--bg-surface)] p-6">
                <h2 className="font-brand text-2xl font-semibold text-[var(--gold)]">
                  Event Fees &amp; WhatsApp Community Links
                </h2>
                <p className="mt-1 text-xs text-[var(--text-secondary)]">
                  Changes apply immediately on the server and are recorded in the append-only audit log.
                  Set fee to <strong className="text-[var(--gold-bright)]">0</strong> for a free event.
                </p>

                {events.length === 0 ? (
                  <p className="mt-4 text-sm text-[var(--text-muted)]">No events configured.</p>
                ) : (
                  <div className="mt-5 space-y-4">
                    {events.map((ev) => {
                      const draft = eventDrafts[ev.id] ?? {
                        feeInr: (ev.feePaise / 100).toString(),
                        whatsappUrl: ev.whatsappCommunityUrl ?? "",
                      };
                      const isPlaceholder = /REPLACE_ME_PLACEHOLDER/i.test(draft.whatsappUrl);
                      return (
                        <form
                          key={ev.id}
                          onSubmit={(e) => {
                            e.preventDefault();
                            requestSaveEventConfig(ev);
                          }}
                          className="rounded-sm border border-[var(--border-subtle)] bg-black p-4"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <h3 className="font-brand text-lg font-semibold text-[var(--text-primary)]">{ev.name}</h3>
                              <p className="font-mono text-xs text-[var(--teal-text)]">{ev.slug}</p>
                            </div>
                            <span className="text-xs text-[var(--text-muted)]">
                              Current: {ev.feePaise <= 0 ? "Free (0)" : `${ev.currency} ${(ev.feePaise / 100).toLocaleString("en-IN")}`}
                            </span>
                          </div>

                          <div className="mt-4 grid gap-4 sm:grid-cols-[180px_1fr]">
                            <div>
                              <label htmlFor={`fee-${ev.id}`} className="block text-xs text-[var(--text-secondary)]">
                                Fee ({ev.currency})
                              </label>
                              <input
                                id={`fee-${ev.id}`}
                                type="number"
                                min={0}
                                step="0.01"
                                value={draft.feeInr}
                                onChange={(e) =>
                                  setEventDrafts((prev) => ({
                                    ...prev,
                                    [ev.id]: { ...draft, feeInr: e.target.value },
                                  }))
                                }
                                className="mt-1 w-full rounded-sm border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-2 text-sm"
                              />
                            </div>
                            <div>
                              <label htmlFor={`wa-${ev.id}`} className="block text-xs text-[var(--text-secondary)]">
                                WhatsApp Community Link (https://)
                              </label>
                              <input
                                id={`wa-${ev.id}`}
                                type="url"
                                placeholder="https://chat.whatsapp.com/..."
                                value={draft.whatsappUrl}
                                onChange={(e) =>
                                  setEventDrafts((prev) => ({
                                    ...prev,
                                    [ev.id]: { ...draft, whatsappUrl: e.target.value },
                                  }))
                                }
                                className="mt-1 w-full rounded-sm border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-2 text-sm"
                              />
                              {isPlaceholder && (
                                <p className="mt-1 text-xs text-[var(--mustard-text)]">
                                  Placeholder link detected — confirmation emails and dashboards hide this until replaced with a real invite URL.
                                </p>
                              )}
                            </div>
                          </div>

                          <div className="mt-4">
                            <button
                              type="submit"
                              disabled={savingEventId === ev.id}
                              className="inline-flex min-h-[38px] items-center rounded-sm bg-[var(--gold)] px-4 text-xs font-semibold text-black hover:bg-[var(--gold-bright)] disabled:opacity-60"
                            >
                              {savingEventId === ev.id ? "Saving..." : `Save ${ev.name}`}
                            </button>
                          </div>
                        </form>
                      );
                    })}
                  </div>
                )}
              </section>

              <div className="rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 text-xs text-[var(--text-secondary)]">
                Additional CRUD endpoints for problems &amp; limits, schedule, countdowns,
                announcements, mentors, venues, rules, Ask-a-Doubt settings, and
                submission review remain available at{" "}
                <code className="text-[var(--gold)]">POST /api/admin/content</code>.
              </div>
            </div>
          )}

          {tab === "audit" && !tabLoading && !tabError && (
            logs.length === 0 ? (
              <div className="rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-8 text-center text-sm text-[var(--text-muted)]">
                No audit logs found.
              </div>
            ) : (
              <div className="overflow-x-auto rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
                <table className="w-full text-left text-xs">
                  <caption className="visually-hidden">Append-only audit logs</caption>
                  <thead className="border-b border-[var(--border-subtle)] uppercase tracking-wider text-[var(--text-muted)]">
                    <tr>
                      <th scope="col" className="p-3">Time (IST)</th>
                      <th scope="col" className="p-3">Actor</th>
                      <th scope="col" className="p-3">Action</th>
                      <th scope="col" className="p-3">Target</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    {logs.map((l) => (
                      <tr key={l.id}>
                        <td className="p-3 font-mono">{formatIst(new Date(l.createdAt))}</td>
                        <td className="p-3">{l.actor?.email ?? "system"} ({l.actorRole ?? "—"})</td>
                        <td className="p-3 font-medium text-[var(--gold)]">{l.action}</td>
                        <td className="p-3 font-mono">{l.targetType}:{l.targetId ?? "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          )}
        </div>
      </main>

      {selectedTeamId && (
        <TeamDetailDrawer
          teamId={selectedTeamId}
          onClose={() => setSelectedTeamId(null)}
          onTeamUpdated={() => void loadTabData()}
          onFeedback={setFeedback}
        />
      )}

      {/* Status Change Confirmation Modal */}
      {pendingChange && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-status-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
        >
          <div className="w-full max-w-md rounded-sm border border-[var(--border-gold)] bg-[var(--bg-surface)] p-6">
            <h2 id="confirm-status-title" className="font-brand text-2xl font-semibold text-[var(--gold)]">
              Confirm Status Change
            </h2>
            <p className="mt-2 text-sm text-[var(--text-secondary)]">
              Change <strong>{pendingChange.team.code}</strong> ({pendingChange.team.name}) from{" "}
              <strong className="text-[var(--text-primary)]">{pendingChange.team.status}</strong> to{" "}
              <strong className="text-[var(--gold-bright)]">{pendingChange.nextStatus}</strong>?
              This action is recorded in the audit log.
            </p>

            <div className="mt-4">
              <label htmlFor="status-change-reason" className="block text-xs text-[var(--text-secondary)]">
                {requiresReason ? "Reason (required)" : "Reason (optional)"}
              </label>
              <textarea
                id="status-change-reason"
                rows={3}
                required={requiresReason}
                value={pendingChange.reason}
                onChange={(e) =>
                  setPendingChange((prev) => (prev ? { ...prev, reason: e.target.value } : null))
                }
                placeholder={
                  requiresReason
                    ? `Explain why ${pendingChange.team.code} is being set to ${pendingChange.nextStatus}...`
                    : "Optional note for audit trail"
                }
                className="mt-1.5 w-full rounded-sm border border-[var(--border-default)] bg-black px-3 py-2 text-sm"
              />
            </div>

            <div className="mt-5 flex justify-end gap-3">
              <button
                type="button"
                disabled={confirmBusy}
                onClick={() => setPendingChange(null)}
                className="min-h-[40px] rounded-sm border border-[var(--border-default)] px-4 text-xs text-[var(--text-primary)] hover:border-[var(--gold)]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={confirmBusy || (requiresReason && !pendingChange.reason.trim())}
                onClick={() => void confirmStatusChange()}
                className="min-h-[40px] rounded-sm bg-[var(--gold)] px-4 text-xs font-semibold text-black hover:bg-[var(--gold-bright)] disabled:opacity-50"
              >
                {confirmBusy ? "Updating..." : "Confirm Change"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Feature Flag Confirmation Modal */}
      {pendingFlag && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-flag-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
        >
          <div className="w-full max-w-md rounded-sm border border-[var(--border-gold)] bg-[var(--bg-surface)] p-6">
            <h2 id="confirm-flag-title" className="font-brand text-2xl font-semibold text-[var(--gold)]">
              Confirm Feature Flag Toggle
            </h2>
            <p className="mt-2 text-sm text-[var(--text-secondary)]">
              Switch <strong>{pendingFlag.label}</strong> (<code className="font-mono">{pendingFlag.key}</code>) to{" "}
              <strong className="text-[var(--gold-bright)]">
                {!pendingFlag.isEnabled ? "ENABLED" : "COMING SOON (OFF)"}
              </strong>? This change takes effect immediately and is recorded in the audit log.
            </p>
            <div className="mt-5 flex justify-end gap-3">
              <button
                type="button"
                disabled={confirmBusy}
                onClick={() => setPendingFlag(null)}
                className="min-h-[40px] rounded-sm border border-[var(--border-default)] px-4 text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={confirmBusy}
                onClick={() => void confirmToggleFlag()}
                className="min-h-[40px] rounded-sm bg-[var(--gold)] px-4 text-xs font-semibold text-black hover:bg-[var(--gold-bright)] disabled:opacity-50"
              >
                {confirmBusy ? "Saving..." : "Confirm Toggle"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Event Config Save Confirmation Modal */}
      {pendingEventSave && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-event-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
        >
          <div className="w-full max-w-md rounded-sm border border-[var(--border-gold)] bg-[var(--bg-surface)] p-6">
            <h2 id="confirm-event-title" className="font-brand text-2xl font-semibold text-[var(--gold)]">
              Confirm Event Configuration
            </h2>
            <p className="mt-2 text-sm text-[var(--text-secondary)]">
              Save configuration for <strong>{pendingEventSave.event.name}</strong>?
            </p>
            <ul className="mt-3 space-y-1 rounded-sm border border-[var(--border-subtle)] bg-black p-3 text-xs text-[var(--text-secondary)]">
              <li>
                Fee:{" "}
                <strong className="text-[var(--gold-bright)]">
                  {pendingEventSave.feePaise <= 0
                    ? "Free (0)"
                    : `${pendingEventSave.event.currency} ${(pendingEventSave.feePaise / 100).toLocaleString("en-IN")}`}
                </strong>
              </li>
              <li className="break-all">
                WhatsApp Link:{" "}
                <strong className="text-[var(--text-primary)]">
                  {pendingEventSave.whatsappCommunityUrl ?? "(Cleared)"}
                </strong>
              </li>
            </ul>
            <div className="mt-5 flex justify-end gap-3">
              <button
                type="button"
                disabled={confirmBusy}
                onClick={() => setPendingEventSave(null)}
                className="min-h-[40px] rounded-sm border border-[var(--border-default)] px-4 text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={confirmBusy}
                onClick={() => void confirmSaveEventConfig()}
                className="min-h-[40px] rounded-sm bg-[var(--gold)] px-4 text-xs font-semibold text-black hover:bg-[var(--gold-bright)] disabled:opacity-50"
              >
                {confirmBusy ? "Saving..." : "Confirm Save"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Send Payment Link Modal */}
      {pendingPayLink && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-paylink-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
        >
          <div className="w-full max-w-md rounded-sm border border-[var(--border-gold)] bg-[var(--bg-surface)] p-6">
            <h2 id="confirm-paylink-title" className="font-brand text-2xl font-semibold text-[var(--gold)]">
              Send Payment Link
            </h2>
            <p className="mt-2 text-sm text-[var(--text-secondary)]">
              Send a payment link to <strong>{pendingPayLink.team.code}</strong> ({pendingPayLink.team.name})?
            </p>
            <div className="mt-4">
              <label htmlFor="paylink-channel" className="block text-xs text-[var(--text-secondary)]">
                Delivery Channel
              </label>
              <select
                id="paylink-channel"
                value={pendingPayLink.channel}
                onChange={(e) =>
                  setPendingPayLink((prev) =>
                    prev ? { ...prev, channel: e.target.value as "EMAIL" | "WHATSAPP" | "BOTH" } : null,
                  )
                }
                className="mt-1.5 w-full rounded-sm border border-[var(--border-default)] bg-black px-3 py-2 text-sm"
              >
                <option value="EMAIL">Email</option>
                <option value="WHATSAPP">WhatsApp</option>
                <option value="BOTH">Email &amp; WhatsApp</option>
              </select>
            </div>
            <div className="mt-5 flex justify-end gap-3">
              <button
                type="button"
                disabled={confirmBusy}
                onClick={() => setPendingPayLink(null)}
                className="min-h-[40px] rounded-sm border border-[var(--border-default)] px-4 text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={confirmBusy}
                onClick={() => void confirmSendPaymentLink()}
                className="min-h-[40px] rounded-sm bg-[var(--teal)] px-4 text-xs font-semibold text-black hover:opacity-90 disabled:opacity-50"
              >
                {confirmBusy ? "Sending..." : "Send Link"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
