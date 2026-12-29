"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Lock,
  Mail,
  Phone,
  RefreshCw,
} from "lucide-react";
import { apiPostJson, getCsrfToken } from "@/lib/client-csrf";
import { formatIst } from "@/lib/time";
import type { TeamDashboardPayload } from "@/modules/events/dashboard";
import { CircuitTreeEmblem } from "@/components/brand/CircuitTreeEmblem";
import { QrDisplay } from "@/components/ui/QrDisplay";
import { SignOutButton } from "@/components/ui/SignOutButton";
import { AskDoubtWidget } from "@/components/chatbot/AskDoubtWidget";
import {
  RazorpayCheckoutButton,
  checkServerPaymentStatus,
} from "@/components/payments/RazorpayCheckoutButton";
import {
  HACKATHON_SECTIONS,
  HACKATHON_TABS,
  type HackathonSectionDef,
  type HackathonTabId,
} from "@/components/hackathon/sections";

export function HackathonDashboard({ initial }: { initial: TeamDashboardPayload }) {
  const [data, setData] = useState<TeamDashboardPayload>(initial);
  const [activeTab, setActiveTab] = useState<HackathonTabId>("overview");
  const [refreshing, setRefreshing] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const navigateToSection = useCallback((sec: HackathonSectionDef) => {
    setActiveTab(sec.tab);
    requestAnimationFrame(() => {
      document.getElementById(sec.id)?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  }, []);

  // Submission draft
  const [subType, setSubType] = useState<"IDEA" | "PPT" | "GITHUB" | "DEMO">("IDEA");
  const [subTitle, setSubTitle] = useState("");
  const [subDesc, setSubDesc] = useState("");
  const [subUrl, setSubUrl] = useState("");
  const [subFile, setSubFile] = useState<File | null>(null);

  const isPaid = data.team.status === "PAID";
  const isFree = data.event.feePaise <= 0;
  const leadMember = data.members.find((m) => m.isLead);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      const res = await fetch("/api/dashboard/hackathon", {
        credentials: "same-origin",
        cache: "no-store",
      });
      if (res.ok) {
        setData((await res.json()) as TeamDashboardPayload);
      }
    } finally {
      setRefreshing(false);
    }
  }, []);

  // Live refresh polling every 30s while tab is visible (announcements & status)
  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") {
        void refresh();
      }
    }, 30_000);
    return () => clearInterval(timer);
  }, [refresh]);

  async function handleCheckPaymentStatus() {
    setFeedback(null);
    setBusy(true);
    try {
      const { ok, data: hint } = await checkServerPaymentStatus(data.team.id);
      if (!ok) {
        setFeedback({ kind: "err", text: hint.error?.message ?? "Unable to check payment status." });
        return;
      }
      setFeedback({
        kind: hint.paid ? "ok" : "err",
        text: hint.paid
          ? "Payment verified on the server. Registration confirmed."
          : hint.paymentState === "authorized_pending_capture"
            ? "Payment is authorized and awaiting capture confirmation."
            : "No captured payment verified yet.",
      });
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleLockProblem(problemId: string) {
    setFeedback(null);
    setBusy(true);
    try {
      const res = await apiPostJson<{ error?: { message?: string } }>(
        `/api/teams/${data.team.id}/problems/lock`,
        { problemStatementId: problemId },
      );
      if (!res.ok) {
        setFeedback({ kind: "err", text: res.data.error?.message ?? "Could not lock problem statement." });
        return;
      }
      setFeedback({ kind: "ok", text: "Problem statement locked successfully." });
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleSubmitWork(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    setBusy(true);
    try {
      if (subFile) {
        const csrfToken = await getCsrfToken();
        const fd = new FormData();
        fd.set("type", subType);
        if (subTitle) fd.set("title", subTitle);
        if (subDesc) fd.set("description", subDesc);
        fd.set("file", subFile);
        const res = await fetch(`/api/teams/${data.team.id}/submissions`, {
          method: "POST",
          credentials: "same-origin",
          headers: { "x-csrf-token": csrfToken },
          body: fd,
        });
        const j = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
        if (!res.ok) {
          setFeedback({ kind: "err", text: j.error?.message ?? "Upload failed." });
          return;
        }
      } else {
        const res = await apiPostJson<{ error?: { message?: string } }>(
          `/api/teams/${data.team.id}/submissions`,
          {
            type: subType,
            ...(subTitle ? { title: subTitle } : {}),
            ...(subDesc ? { description: subDesc } : {}),
            ...(subUrl ? { url: subUrl } : {}),
          },
        );
        if (!res.ok) {
          setFeedback({ kind: "err", text: res.data.error?.message ?? "Submission failed." });
          return;
        }
      }
      setSubTitle("");
      setSubDesc("");
      setSubUrl("");
      setSubFile(null);
      setFeedback({ kind: "ok", text: "Submission saved as a new version." });
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  const deskQrFlag = data.flags["hackathon.desk_qr"];
  const countdownFlag = data.flags["hackathon.countdown_checkpoints"];
  const announcementsFlag = data.flags["hackathon.live_announcements"];
  const certificateFlag = data.flags["hackathon.certificate"];
  const feedbackFlag = data.flags["hackathon.feedback"];

  return (
    <div className="flex min-h-dvh bg-black text-[var(--text-primary)]">
      {/* Sidebar */}
      <aside className="hidden w-72 shrink-0 border-r border-[var(--border-subtle)] bg-[var(--bg-surface)] lg:flex lg:flex-col">
        <div className="border-b border-[var(--border-subtle)] p-5">
          <Link href="/" className="flex items-center gap-2.5">
            <CircuitTreeEmblem className="h-8 w-8" decorative />
            <div>
              <span className="font-brand block text-lg font-semibold text-[var(--gold)]">
                NavaSrushti&apos;27
              </span>
              <span className="block text-[10px] uppercase tracking-[0.18em] text-[var(--mustard-text)]">
                Hackathon Dashboard
              </span>
            </div>
          </Link>
        </div>

        <nav aria-label="Hackathon sections" className="flex-1 overflow-y-auto px-3 py-4">
          <ol className="space-y-1 text-xs">
            {HACKATHON_SECTIONS.map((sec) => {
              const isInActiveTab = sec.tab === activeTab;
              return (
                <li key={sec.id}>
                  <button
                    type="button"
                    onClick={() => navigateToSection(sec)}
                    aria-current={isInActiveTab ? "true" : undefined}
                    className={`block w-full rounded-sm px-3 py-2 text-left transition-colors ${
                      isInActiveTab
                        ? "bg-[#D4AF5A]/15 font-medium text-[var(--gold-bright)]"
                        : "text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--gold-bright)]"
                    }`}
                  >
                    {sec.label}
                  </button>
                </li>
              );
            })}
          </ol>
        </nav>

        <div className="border-t border-[var(--border-subtle)] p-4">
          <SignOutButton />
        </div>
      </aside>

      {/* Main content */}
      <main className="flex-1 overflow-y-auto px-5 py-8 sm:px-8 lg:px-10">
        <div className="mx-auto max-w-4xl space-y-8">
          <header className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--border-subtle)] pb-6">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[var(--mustard-text)]">
                36-Hour National Hackathon &middot; 27–28 Feb 2027
              </p>
              <h1 id="main-content" tabIndex={-1} className="font-brand mt-1 text-3xl font-semibold text-[var(--gold)] sm:text-4xl">
                {data.team.name}
              </h1>
              <p className="mt-1 font-mono text-xs text-[var(--text-muted)]">
                Team ID: <span className="text-[var(--teal-text)]">{data.team.code}</span>
              </p>
            </div>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => void refresh()}
                disabled={refreshing}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-sm border border-[var(--border-default)] px-3 text-xs text-[var(--text-primary)] hover:border-[var(--gold)]"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} aria-hidden="true" />
                Refresh
              </button>
              <div className="lg:hidden">
                <SignOutButton />
              </div>
            </div>
          </header>

          {feedback && (
            <div
              role={feedback.kind === "err" ? "alert" : "status"}
              className={`flex items-start gap-2 rounded-sm border px-4 py-3 text-sm ${
                feedback.kind === "err"
                  ? "border-[var(--maroon)] bg-[#7A2E3A]/15 text-[var(--maroon-text)]"
                  : "border-[var(--emerald)] bg-[#3D6E52]/15 text-[var(--emerald-text)]"
              }`}
            >
              {feedback.kind === "err" ? (
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              ) : (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              )}
              <span>{feedback.text}</span>
            </div>
          )}

          {/* Tab Bar (mirrors Ideathon tabbed navigation while preserving exact SPEC 1–15 order) */}
          <div
            role="tablist"
            aria-label="Hackathon dashboard tabs"
            className="flex gap-2 overflow-x-auto border-b border-[var(--border-subtle)] pb-3"
          >
            {HACKATHON_TABS.map((tab) => {
              const selected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  id={`tab-${tab.id}`}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  aria-controls={`panel-${tab.id}`}
                  onClick={() => setActiveTab(tab.id)}
                  className={`shrink-0 rounded-sm border px-3.5 py-2 text-xs font-semibold transition-colors ${
                    selected
                      ? "border-[var(--gold)] bg-[var(--gold)] text-black"
                      : "border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--gold)] hover:text-[var(--gold-bright)]"
                  }`}
                >
                  {tab.label}
                  <span className={`ml-1.5 font-mono text-[10px] ${selected ? "text-black/75" : "text-[var(--text-muted)]"}`}>
                    ({tab.rangeLabel})
                  </span>
                </button>
              );
            })}
          </div>

          {activeTab === "overview" && (
            <div id="panel-overview" role="tabpanel" aria-labelledby="tab-overview" className="space-y-8">
          {/* 1. Team Details */}
          <section id="sec-1-team" className="editorial-card rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
            <h2 className="font-brand text-2xl font-semibold text-[var(--gold)]">1. Team Details</h2>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <caption className="visually-hidden">Hackathon team members</caption>
                <thead className="border-b border-[var(--border-subtle)] text-xs uppercase tracking-wider text-[var(--text-muted)]">
                  <tr>
                    <th scope="col" className="py-2 pr-4">Name</th>
                    <th scope="col" className="py-2 pr-4">Role</th>
                    <th scope="col" className="py-2 pr-4">Email</th>
                    <th scope="col" className="py-2 pr-4">Phone</th>
                    <th scope="col" className="py-2 pr-4">College / Year / Roll</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {data.members.map((m) => (
                    <tr key={m.id}>
                      <td className="py-2.5 pr-4 font-medium">{m.name}</td>
                      <td className="py-2.5 pr-4 text-xs text-[var(--mustard-text)]">{m.isLead ? "Lead" : "Member"}</td>
                      <td className="py-2.5 pr-4 text-[var(--text-secondary)]">{m.email}</td>
                      <td className="py-2.5 pr-4 font-mono text-xs">{m.phoneE164}</td>
                      <td className="py-2.5 pr-4 text-xs text-[var(--text-secondary)]">
                        {m.college} &middot; Yr {m.academicYear} &middot; {m.rollNumber}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* 2. Registration Status (+ Payment Status, Pay Now, Receipt) */}
          <section id="sec-2-status" className="editorial-card rounded-sm border border-[var(--border-gold)] bg-[var(--bg-surface)] p-6">
            <h2 className="font-brand text-2xl font-semibold text-[var(--gold)]">2. Registration Status</h2>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className={`inline-flex items-center gap-2 rounded-sm border px-3 py-1 text-xs font-semibold uppercase tracking-[0.16em] ${
                  isPaid
                    ? "border-[var(--emerald)] bg-[#3D6E52]/15 text-[var(--emerald-text)]"
                    : data.team.status === "REJECTED" || data.team.status === "ON_HOLD"
                      ? "border-[var(--maroon)] bg-[#7A2E3A]/15 text-[var(--maroon-text)]"
                      : "border-[var(--mustard)] bg-[#B58E38]/15 text-[var(--mustard-text)]"
                }`}>
                  {isPaid ? <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> : <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />}
                  {isPaid ? (isFree ? "Confirmed" : "Confirmed (Paid)") : data.team.status === "PAYMENT_PENDING" ? "Incomplete — Payment Pending" : data.team.status}
                </p>
                {data.team.statusReason && (
                  <p className="mt-2 text-sm text-[var(--maroon-text)]">Reason: {data.team.statusReason}</p>
                )}
                {!isFree && (
                  <p className="mt-2 text-sm text-[var(--text-secondary)]">
                    Registration fee: <strong>{data.event.currency} {(data.event.feePaise / 100).toLocaleString("en-IN")}</strong>
                  </p>
                )}
              </div>

              <div className="flex flex-wrap gap-2.5">
                {!isPaid && !isFree && data.team.status !== "ON_HOLD" && data.team.status !== "REJECTED" && (
                  <>
                    <RazorpayCheckoutButton
                      teamId={data.team.id}
                      teamCode={data.team.code}
                      eventName={data.event.name}
                      label="Pay Now (Razorpay)"
                      disabled={busy}
                      prefill={
                        leadMember
                          ? { name: leadMember.name, email: leadMember.email, contact: leadMember.phoneE164 }
                          : undefined
                      }
                      className="inline-flex min-h-[42px] items-center rounded-sm bg-[var(--gold)] px-5 text-sm font-semibold text-black hover:bg-[var(--gold-bright)] disabled:opacity-60"
                      onFeedback={(f) => setFeedback({ kind: f.kind === "err" ? "err" : "ok", text: f.text })}
                      onStatusUpdate={() => void refresh()}
                    />
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleCheckPaymentStatus()}
                      className="inline-flex min-h-[42px] items-center gap-1.5 rounded-sm border border-[var(--border-default)] px-4 text-sm text-[var(--text-primary)] hover:border-[var(--gold)] disabled:opacity-60"
                    >
                      <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                      Refresh Status
                    </button>
                  </>
                )}
                {isPaid && !isFree && (
                  <a
                    href={`/api/teams/${data.team.id}/receipt`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[42px] items-center rounded-sm border border-[var(--gold)] px-4 text-sm font-medium text-[var(--gold)] hover:bg-[#D4AF5A]/10"
                  >
                    View Payment Receipt
                  </a>
                )}
              </div>
            </div>

            {isPaid && data.event.whatsappCommunityUrl ? (
              <div className="mt-4 border-t border-[var(--border-subtle)] pt-4">
                <a
                  href={data.event.whatsappCommunityUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-sm font-medium text-[var(--emerald-text)] underline underline-offset-4"
                >
                  Join Official Hackathon WhatsApp Community &rarr;
                </a>
              </div>
            ) : !isPaid ? (
              <p className="mt-4 inline-flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
                <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                {isFree
                  ? "WhatsApp community link unlocks once your registration is confirmed."
                  : "WhatsApp community link unlocks only after server-verified payment."}
              </p>
            ) : null}
          </section>

          {/* 3. Registration Desk Team QR (DB Toggle) */}
          <section id="sec-3-desk-qr" className="editorial-card rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
            <h2 className="font-brand text-2xl font-semibold text-[var(--gold)]">3. Registration Desk Team QR</h2>
            {!deskQrFlag?.isEnabled ? (
              <p className="mt-3 inline-flex items-center gap-2 text-sm text-[var(--mustard-text)]">
                <Clock className="h-4 w-4" aria-hidden="true" />
                Coming Soon &mdash; {deskQrFlag?.comingSoonMessage ?? "Registration Desk Team QR will be enabled closer to check-in."}
              </p>
            ) : (
              <>
                <p className="mt-2 mb-4 text-sm text-[var(--text-secondary)]">
                  Show this QR at the SNIST registration desk for member-wise check-in.
                </p>
                <QrDisplay teamId={data.team.id} purpose="registration" label={`Registration Desk QR for ${data.team.code}`} />
              </>
            )}
          </section>
            </div>
          )}

          {activeTab === "problems-schedule" && (
            <div id="panel-problems-schedule" role="tabpanel" aria-labelledby="tab-problems-schedule" className="space-y-8">
          {/* 4. Problem Statements & Themes */}
          <section id="sec-4-problems" className="editorial-card rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
            <h2 className="font-brand text-2xl font-semibold text-[var(--gold)]">4. Problem Statements &amp; Themes</h2>
            <p className="mt-1 text-sm text-[var(--text-secondary)]">
              Select and lock one problem statement. Selection is atomic and cannot be changed once locked.
            </p>
            <div className="mt-4 grid gap-4 md:grid-cols-2">
              {data.problems.map((p) => {
                const isSelected = data.team.problemStatementId === p.id;
                const locked = Boolean(data.team.lockedAt);
                return (
                  <article
                    key={p.id}
                    className={`rounded-sm border p-4 ${isSelected ? "border-[var(--emerald)] bg-[#3D6E52]/10" : "border-[var(--border-subtle)] bg-black"}`}
                  >
                    <p className="text-xs font-semibold uppercase tracking-wider text-[var(--mustard-text)]">
                      {p.code} &middot; {p.track}
                    </p>
                    <h3 className="font-brand mt-1 text-lg font-semibold text-[var(--text-primary)]">{p.title}</h3>
                    <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">{p.description}</p>
                    <div className="mt-3 flex items-center justify-between gap-2 text-xs">
                      <span className="text-[var(--text-muted)]">
                        {p.teamLimit === null ? "Open capacity" : `${p.usedSlots}/${p.teamLimit} slots used`}
                      </span>
                      {isSelected ? (
                        <span className="font-semibold text-[var(--emerald-text)]">Locked</span>
                      ) : (
                        <button
                          type="button"
                          disabled={busy || locked || !isPaid || p.isFull}
                          onClick={() => void handleLockProblem(p.id)}
                          className="rounded-sm border border-[var(--gold)] px-3 py-1.5 text-xs font-semibold text-[var(--gold)] hover:bg-[#D4AF5A]/10 disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                          {p.isFull ? "Full" : locked ? "Already Locked" : !isPaid ? (isFree ? "Confirm First" : "Pay First") : "Select & Lock"}
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          </section>

          {/* 5. Event Schedule */}
          <section id="sec-5-schedule" className="editorial-card rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
            <h2 className="font-brand text-2xl font-semibold text-[var(--gold)]">5. Event Schedule (IST)</h2>
            <ol className="mt-4 space-y-3">
              {data.schedule.map((item) => (
                <li key={item.id} className="rounded-sm border border-[var(--border-subtle)] bg-black p-4">
                  <p className="text-xs font-medium text-[var(--teal-text)]">
                    {formatIst(new Date(item.startsAt))} &ndash; {formatIst(new Date(item.endsAt))} IST
                  </p>
                  <h3 className="font-brand mt-1 text-lg font-semibold">{item.title}</h3>
                  {item.description && <p className="mt-1 text-sm text-[var(--text-secondary)]">{item.description}</p>}
                  {item.location && <p className="mt-1 text-xs text-[var(--text-muted)]">Venue: {item.location}</p>}
                </li>
              ))}
            </ol>
          </section>

          {/* 6. Countdown Checkpoints (DB Toggle) */}
          <section id="sec-6-countdown" className="editorial-card rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
            <h2 className="font-brand text-2xl font-semibold text-[var(--gold)]">6. Countdown Checkpoints</h2>
            {!countdownFlag?.isEnabled ? (
              <p className="mt-3 inline-flex items-center gap-2 text-sm text-[var(--mustard-text)]">
                <Clock className="h-4 w-4" aria-hidden="true" />
                Coming Soon &mdash; {countdownFlag?.comingSoonMessage ?? "Checkpoints will appear closer to kickoff."}
              </p>
            ) : (
              <ul className="mt-4 space-y-2.5 text-sm">
                {data.countdowns.map((c) => (
                  <li key={c.id} className="flex flex-wrap justify-between gap-2 rounded-sm border border-[var(--border-subtle)] bg-black p-3.5">
                    <span>
                      <strong className="text-[var(--text-primary)]">{c.title}</strong>
                      {c.description ? <span className="block text-xs text-[var(--text-muted)]">{c.description}</span> : null}
                    </span>
                    <span className="font-mono text-xs text-[var(--gold)]">{formatIst(new Date(c.targetAt))} IST</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
            </div>
          )}

          {activeTab === "submissions-venue" && (
            <div id="panel-submissions-venue" role="tabpanel" aria-labelledby="tab-submissions-venue" className="space-y-8">
          {/* 7. Submissions (idea, PPT, GitHub, demo) */}
          <section id="sec-7-submissions" className="editorial-card rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
            <h2 className="font-brand text-2xl font-semibold text-[var(--gold)]">7. Submissions</h2>
            <form onSubmit={(e) => void handleSubmitWork(e)} className="mt-4 grid gap-3 rounded-sm border border-[var(--border-subtle)] bg-black p-4 sm:grid-cols-2">
              <div>
                <label htmlFor="hk-sub-type" className="block text-xs font-medium text-[var(--text-secondary)]">Type</label>
                <select
                  id="hk-sub-type"
                  value={subType}
                  onChange={(e) => setSubType(e.target.value as typeof subType)}
                  className="mt-1 block w-full rounded-sm border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-2 text-sm"
                >
                  <option value="IDEA">Idea</option>
                  <option value="PPT">PPT (.pdf / .pptx or link)</option>
                  <option value="GITHUB">GitHub Repository</option>
                  <option value="DEMO">Demo Link</option>
                </select>
              </div>
              <div>
                <label htmlFor="hk-sub-title" className="block text-xs font-medium text-[var(--text-secondary)]">Title</label>
                <input
                  id="hk-sub-title"
                  type="text"
                  value={subTitle}
                  onChange={(e) => setSubTitle(e.target.value)}
                  className="mt-1 block w-full rounded-sm border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-2 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="hk-sub-url" className="block text-xs font-medium text-[var(--text-secondary)]">HTTPS Link (optional if uploading file or text)</label>
                <input
                  id="hk-sub-url"
                  type="url"
                  placeholder="https://..."
                  value={subUrl}
                  onChange={(e) => setSubUrl(e.target.value)}
                  className="mt-1 block w-full rounded-sm border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-2 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="hk-sub-desc" className="block text-xs font-medium text-[var(--text-secondary)]">Description / Notes</label>
                <textarea
                  id="hk-sub-desc"
                  rows={2}
                  value={subDesc}
                  onChange={(e) => setSubDesc(e.target.value)}
                  className="mt-1 block w-full rounded-sm border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-2 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="hk-sub-file" className="block text-xs font-medium text-[var(--text-secondary)]">Upload File (.pdf or .pptx, max 10 MB)</label>
                <input
                  id="hk-sub-file"
                  type="file"
                  accept=".pdf,.pptx"
                  onChange={(e) => setSubFile(e.target.files?.[0] ?? null)}
                  className="mt-1 block w-full text-xs text-[var(--text-secondary)]"
                />
              </div>
              <div className="sm:col-span-2">
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex min-h-[40px] items-center rounded-sm bg-[var(--gold)] px-5 text-sm font-semibold text-black hover:bg-[var(--gold-bright)] disabled:opacity-60"
                >
                  Save Submission Version
                </button>
              </div>
            </form>

            {data.submissions.length > 0 && (
              <ul className="mt-4 space-y-2.5 text-sm">
                {data.submissions.map((s) => (
                  <li key={s.id} className="rounded-sm border border-[var(--border-subtle)] bg-black p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-medium">
                        {s.type} v{s.version} {s.title ? `— ${s.title}` : ""}
                      </span>
                      <span className="text-xs uppercase tracking-wider text-[var(--teal-text)]">{s.reviewStatus}</span>
                    </div>
                    {s.url && <a href={s.url} target="_blank" rel="noopener noreferrer" className="mt-1 block text-xs text-[var(--gold)] underline">{s.url}</a>}
                    {s.downloadUrl && (
                      <a href={s.downloadUrl} className="mt-1 block text-xs text-[var(--gold)] underline">
                        Download {s.fileNameOriginal ?? "file"}
                      </a>
                    )}
                    {s.reviewerNotes && <p className="mt-1 text-xs text-[var(--text-secondary)]">Reviewer: {s.reviewerNotes}</p>}
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* 8. Mentor Allotted */}
          <section id="sec-8-mentor" className="editorial-card rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
            <h2 className="font-brand text-2xl font-semibold text-[var(--gold)]">8. Mentor Allotted</h2>
            {data.mentors.length === 0 ? (
              <p className="mt-2 text-sm text-[var(--text-secondary)]">Mentor allotment will appear here once assigned by organisers.</p>
            ) : (
              <ul className="mt-4 grid gap-3 sm:grid-cols-2">
                {data.mentors.map((m) => (
                  <li key={m.id} className="rounded-sm border border-[var(--border-subtle)] bg-black p-4 text-sm">
                    <p className="font-semibold text-[var(--text-primary)]">{m.name}</p>
                    <p className="text-xs text-[var(--teal-text)]">{m.expertise}</p>
                    {m.organization && <p className="text-xs text-[var(--text-muted)]">{m.organization}</p>}
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* 9. Food Coupons QR */}
          <section id="sec-9-food-qr" className="editorial-card rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
            <h2 className="font-brand text-2xl font-semibold text-[var(--gold)]">9. Food Coupons QR</h2>
            <p className="mt-2 mb-4 text-sm text-[var(--text-secondary)]">
              One coupon per member per meal, single use.
            </p>
            <QrDisplay
              teamId={data.team.id}
              purpose="food"
              label={`Food Coupons QR for ${data.team.code}`}
              unlocked={isPaid}
              lockedMessage={isFree ? "Food Coupons QR unlocks once registration is confirmed." : "Food Coupons QR unlocks after server-verified payment."}
            />
          </section>

          {/* 10. Venue & Hall Allotment */}
          <section id="sec-10-venue" className="editorial-card rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
            <h2 className="font-brand text-2xl font-semibold text-[var(--gold)]">10. Venue &amp; Hall Allotment</h2>
            {!data.venue ? (
              <p className="mt-2 text-sm text-[var(--text-secondary)]">Hall and seat allotment will be published before check-in.</p>
            ) : (
              <div className="mt-3 rounded-sm border border-[var(--border-subtle)] bg-black p-4 text-sm">
                <p className="font-semibold">{data.venue.name} &mdash; {data.venue.hall}</p>
                <p className="text-xs text-[var(--text-secondary)]">
                  {data.venue.building}{data.venue.floor ? `, Floor ${data.venue.floor}` : ""}
                  {data.venue.seatLabel ? ` · Seat ${data.venue.seatLabel}` : ""}
                </p>
              </div>
            )}
          </section>
            </div>
          )}

          {activeTab === "updates-doubt" && (
            <div id="panel-updates-doubt" role="tabpanel" aria-labelledby="tab-updates-doubt" className="space-y-8">
          {/* 11. Live Announcements (DB Toggle) */}
          <section id="sec-11-announcements" className="editorial-card rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
            <h2 className="font-brand text-2xl font-semibold text-[var(--gold)]">11. Live Announcements</h2>
            {!announcementsFlag?.isEnabled ? (
              <p className="mt-3 inline-flex items-center gap-2 text-sm text-[var(--mustard-text)]">
                <Clock className="h-4 w-4" aria-hidden="true" />
                Coming Soon &mdash; {announcementsFlag?.comingSoonMessage ?? "Announcements will go live during the event."}
              </p>
            ) : data.announcements.length === 0 ? (
              <p className="mt-3 text-sm text-[var(--text-secondary)]">No announcements yet. Refreshes automatically every 30 seconds.</p>
            ) : (
              <ul className="mt-4 space-y-3">
                {data.announcements.map((a) => (
                  <li key={a.id} className="rounded-sm border border-[var(--border-subtle)] bg-black p-4 text-sm">
                    <p className="font-semibold text-[var(--gold-bright)]">{a.title}</p>
                    <p className="mt-1 text-[var(--text-secondary)]">{a.body}</p>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* 12. Ask a Doubt */}
          <section id="sec-12-doubt" className="editorial-card rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
            <h2 className="font-brand text-2xl font-semibold text-[var(--gold)]">12. Ask a Doubt</h2>
            <p className="mt-2 text-sm text-[var(--text-secondary)]">{data.help.askDoubtIntro}</p>
            <div className="mt-4 flex flex-wrap gap-4 text-sm">
              <a href={`tel:+91${data.help.phone}`} className="inline-flex items-center gap-2 text-[var(--gold)] hover:underline">
                <Phone className="h-4 w-4" aria-hidden="true" />
                {data.help.phone}
              </a>
              <a href={`mailto:${data.help.email}`} className="inline-flex items-center gap-2 text-[var(--gold)] hover:underline">
                <Mail className="h-4 w-4" aria-hidden="true" />
                {data.help.email}
              </a>
            </div>
            <AskDoubtWidget enabled={data.help.chatbotEnabled} />
          </section>
            </div>
          )}

          {activeTab === "rules-wrapup" && (
            <div id="panel-rules-wrapup" role="tabpanel" aria-labelledby="tab-rules-wrapup" className="space-y-8">
          {/* 13. Rules & Code of Conduct */}
          <section id="sec-13-rules" className="editorial-card rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
            <h2 className="font-brand text-2xl font-semibold text-[var(--gold)]">13. Rules &amp; Code of Conduct</h2>
            <div className="mt-4 space-y-4">
              {data.rules.map((r) => (
                <div key={r.id}>
                  <h3 className="font-semibold text-[var(--text-primary)]">{r.title}</h3>
                  <p className="mt-1 text-sm leading-relaxed text-[var(--text-secondary)]">{r.bodyMarkdown}</p>
                </div>
              ))}
            </div>
          </section>

          {/* 14. Certificate (DB Toggle) */}
          <section id="sec-14-certificate" className="editorial-card rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
            <h2 className="font-brand text-2xl font-semibold text-[var(--gold)]">14. Certificate</h2>
            <p className="mt-3 text-sm text-[var(--mustard-text)]">
              {certificateFlag?.isEnabled
                ? "Certificates are enabled. Your download link will appear here once issued."
                : `Coming Soon — ${certificateFlag?.comingSoonMessage ?? "Certificates unlock after the closing ceremony."}`}
            </p>
          </section>

          {/* 15. Feedback (DB Toggle) */}
          <section id="sec-15-feedback" className="editorial-card rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
            <h2 className="font-brand text-2xl font-semibold text-[var(--gold)]">15. Feedback</h2>
            <p className="mt-3 text-sm text-[var(--mustard-text)]">
              {feedbackFlag?.isEnabled
                ? "Feedback form is now open."
                : `Coming Soon — ${feedbackFlag?.comingSoonMessage ?? "Feedback opens at the conclusion of the hackathon."}`}
            </p>
          </section>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
