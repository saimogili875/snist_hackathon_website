"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AlertCircle, CheckCircle2, Clock, Lock, RefreshCw } from "lucide-react";
import { apiPostJson, getCsrfToken } from "@/lib/client-csrf";
import { formatIst } from "@/lib/time";
import type { TeamDashboardPayload } from "@/modules/events/dashboard";
import { CircuitTreeEmblem } from "@/components/brand/CircuitTreeEmblem";
import { QrDisplay } from "@/components/ui/QrDisplay";
import { SignOutButton } from "@/components/ui/SignOutButton";
import {
  RazorpayCheckoutButton,
  checkServerPaymentStatus,
} from "@/components/payments/RazorpayCheckoutButton";

type IdeathonTab = "overview" | "tracks" | "schedule" | "submissions" | "updates";

/**
 * Ideathon Dashboard — built separately from HackathonDashboard with a distinct
 * top-tabbed deck layout and muted-teal visual system.
 */
export function IdeathonDashboard({ initial }: { initial: TeamDashboardPayload }) {
  const [data, setData] = useState<TeamDashboardPayload>(initial);
  const [activeTab, setActiveTab] = useState<IdeathonTab>("overview");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  const [subType, setSubType] = useState<"IDEA" | "PPT" | "PROTOTYPE">("IDEA");
  const [subTitle, setSubTitle] = useState("");
  const [subUrl, setSubUrl] = useState("");
  const [subDesc, setSubDesc] = useState("");
  const [subFile, setSubFile] = useState<File | null>(null);

  const isPaid = data.team.status === "PAID";
  const isFree = data.event.feePaise <= 0;
  const leadMember = data.members.find((m) => m.isLead);

  const refresh = useCallback(async () => {
    const res = await fetch("/api/dashboard/ideathon", {
      credentials: "same-origin",
      cache: "no-store",
    });
    if (res.ok) setData((await res.json()) as TeamDashboardPayload);
  }, []);

  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, 30_000);
    return () => clearInterval(timer);
  }, [refresh]);

  async function checkPaymentStatus() {
    setBusy(true);
    setNote(null);
    try {
      const { ok, data: hint } = await checkServerPaymentStatus(data.team.id);
      if (!ok) {
        setNote({ kind: "err", text: hint.error?.message ?? "Unable to check payment status." });
        return;
      }
      setNote({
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

  async function lockTrack(problemId: string) {
    setBusy(true);
    setNote(null);
    try {
      const res = await apiPostJson<{ error?: { message?: string } }>(
        `/api/teams/${data.team.id}/problems/lock`,
        { problemStatementId: problemId },
      );
      if (!res.ok) {
        setNote({ kind: "err", text: res.data.error?.message ?? "Could not select track." });
        return;
      }
      setNote({ kind: "ok", text: "Ideathon track locked." });
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  async function submitPitchAsset(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setNote(null);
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
        if (!res.ok) {
          const j = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
          setNote({ kind: "err", text: j.error?.message ?? "Upload failed." });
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
          setNote({ kind: "err", text: res.data.error?.message ?? "Submission failed." });
          return;
        }
      }
      setSubTitle("");
      setSubUrl("");
      setSubDesc("");
      setSubFile(null);
      setNote({ kind: "ok", text: "Ideathon submission saved." });
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  const annFlag = data.flags["ideathon.announcements"];
  const certFlag = data.flags["ideathon.certificate"];
  const fbFlag = data.flags["ideathon.feedback"];

  return (
    <div className="min-h-dvh bg-black text-[var(--text-primary)]">
      {/* Top Ideathon Header (distinct from Hackathon sidebar layout) */}
      <header className="border-b border-[var(--teal)]/60 bg-[var(--bg-surface)]">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-4 px-5 py-4">
          <Link href="/" className="flex items-center gap-3">
            <CircuitTreeEmblem className="h-9 w-9" decorative />
            <div>
              <span className="font-brand block text-xl font-semibold text-[var(--gold)]">
                NavaSrushti&apos;27
              </span>
              <span className="block text-[10px] uppercase tracking-[0.2em] text-[var(--teal-text)]">
                Ideathon Studio &middot; 19 Feb 2027
              </span>
            </div>
          </Link>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => void refresh()}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-sm border border-[var(--border-default)] px-3 text-xs hover:border-[var(--teal)]"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Sync
            </button>
            <SignOutButton />
          </div>
        </div>

        <nav aria-label="Ideathon workspace tabs" className="mx-auto flex max-w-5xl gap-1 overflow-x-auto px-5">
          {(
            [
              ["overview", "Overview & QR"],
              ["tracks", "Problem Cards & Tracks"],
              ["schedule", "Schedule"],
              ["submissions", "Idea, PPT & Prototype"],
              ["updates", "Announcements & Extras"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setActiveTab(key)}
              aria-current={activeTab === key ? "page" : undefined}
              className={`whitespace-nowrap border-b-2 px-4 py-3 text-xs font-semibold uppercase tracking-[0.12em] transition-colors ${
                activeTab === key
                  ? "border-[var(--teal-text)] text-[var(--gold-bright)]"
                  : "border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              }`}
            >
              {label}
            </button>
          ))}
        </nav>
      </header>

      <main className="mx-auto max-w-5xl px-5 py-8">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="font-mono text-xs text-[var(--teal-text)]">
              Team ID: {data.team.code}
            </p>
            <h1 id="main-content" tabIndex={-1} className="font-brand text-3xl font-semibold text-[var(--gold)] sm:text-4xl">
              {data.team.name}
            </h1>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <span className={`rounded-sm border px-3 py-1 text-xs font-semibold uppercase tracking-wider ${
              isPaid
                ? "border-[var(--emerald)] text-[var(--emerald-text)]"
                : "border-[var(--mustard)] text-[var(--mustard-text)]"
            }`}>
              {isPaid ? (isFree ? "Confirmed" : "Confirmed (Paid)") : data.team.status === "PAYMENT_PENDING" ? "Incomplete — Pending" : data.team.status}
            </span>
            {!isPaid && !isFree && data.team.status !== "ON_HOLD" && data.team.status !== "REJECTED" && (
              <>
                <RazorpayCheckoutButton
                  teamId={data.team.id}
                  teamCode={data.team.code}
                  eventName={data.event.name}
                  label={`Pay Now (${data.event.currency} ${(data.event.feePaise / 100).toLocaleString("en-IN")})`}
                  disabled={busy}
                  prefill={
                    leadMember
                      ? { name: leadMember.name, email: leadMember.email, contact: leadMember.phoneE164 }
                      : undefined
                  }
                  className="rounded-sm bg-[var(--gold)] px-4 py-2 text-xs font-semibold text-black hover:bg-[var(--gold-bright)] disabled:opacity-60"
                  onFeedback={(f) => setNote({ kind: f.kind === "err" ? "err" : "ok", text: f.text })}
                  onStatusUpdate={() => void refresh()}
                />
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void checkPaymentStatus()}
                  className="inline-flex items-center gap-1 rounded-sm border border-[var(--border-default)] px-3 py-2 text-xs text-[var(--text-primary)] hover:border-[var(--gold)] disabled:opacity-60"
                >
                  <RefreshCw className="h-3 w-3" aria-hidden="true" />
                  Refresh Status
                </button>
              </>
            )}
            {isPaid && !isFree && (
              <a
                href={`/api/teams/${data.team.id}/receipt`}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-sm border border-[var(--gold)] px-4 py-2 text-xs font-medium text-[var(--gold)]"
              >
                Receipt
              </a>
            )}
          </div>
        </div>

        {note && (
          <div
            role={note.kind === "err" ? "alert" : "status"}
            className={`mb-6 flex items-center gap-2 rounded-sm border px-4 py-3 text-sm ${
              note.kind === "err"
                ? "border-[var(--maroon)] bg-[#7A2E3A]/15 text-[var(--maroon-text)]"
                : "border-[var(--emerald)] bg-[#3D6E52]/15 text-[var(--emerald-text)]"
            }`}
          >
            {note.kind === "err" ? <AlertCircle className="h-4 w-4" aria-hidden="true" /> : <CheckCircle2 className="h-4 w-4" aria-hidden="true" />}
            <span>{note.text}</span>
          </div>
        )}

        {activeTab === "overview" && (
          <div className="grid gap-6 md:grid-cols-[1.35fr_0.65fr]">
            <section className="editorial-card rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
              <h2 className="font-brand text-2xl font-semibold text-[var(--gold)]">Pitch Team Roster</h2>
              <ul className="mt-4 divide-y divide-[var(--border-subtle)] text-sm">
                {data.members.map((m) => (
                  <li key={m.id} className="py-3">
                    <p className="font-medium text-[var(--text-primary)]">
                      {m.name} {m.isLead ? <span className="ml-2 text-xs text-[var(--teal-text)]">(Team Lead)</span> : null}
                    </p>
                    <p className="text-xs text-[var(--text-secondary)]">
                      {m.email} &middot; {m.phoneE164} &middot; {m.college} (Yr {m.academicYear}, {m.rollNumber})
                    </p>
                  </li>
                ))}
              </ul>
              <div className="mt-5 border-t border-[var(--border-subtle)] pt-4">
                {isPaid && data.event.whatsappCommunityUrl ? (
                  <a href={data.event.whatsappCommunityUrl} target="_blank" rel="noopener noreferrer" className="text-sm text-[var(--emerald-text)] underline underline-offset-4">
                    Join Ideathon WhatsApp Community &rarr;
                  </a>
                ) : !isPaid ? (
                  <p className="inline-flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
                    <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                    {isFree
                      ? "WhatsApp community link unlocks once registration is confirmed."
                      : "WhatsApp community link unlocks after server-verified payment."}
                  </p>
                ) : null}
              </div>
            </section>

            <section className="editorial-card flex flex-col items-center rounded-sm border border-[var(--teal)]/60 bg-[var(--bg-surface)] p-6">
              <h2 className="font-brand mb-3 text-xl font-semibold text-[var(--gold)]">Ideathon Desk QR</h2>
              <QrDisplay teamId={data.team.id} purpose="registration" label={`Ideathon QR for ${data.team.code}`} />
            </section>
          </div>
        )}

        {activeTab === "tracks" && (
          <div className="grid gap-5 md:grid-cols-2">
            {data.problems.map((p) => {
              const selected = data.team.problemStatementId === p.id;
              return (
                <article
                  key={p.id}
                  className={`editorial-card rounded-sm border p-5 ${selected ? "border-[var(--emerald)] bg-[#3D6E52]/10" : "border-[var(--border-subtle)] bg-[var(--bg-surface)]"}`}
                >
                  <span className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--teal-text)]">
                    {p.code} &middot; {p.track}
                  </span>
                  <h2 className="font-brand mt-2 text-xl font-semibold">{p.title}</h2>
                  <p className="mt-2 text-sm text-[var(--text-secondary)]">{p.description}</p>
                  <div className="mt-4">
                    {selected ? (
                      <span className="text-xs font-semibold text-[var(--emerald-text)]">Selected Track</span>
                    ) : (
                      <button
                        type="button"
                        disabled={busy || Boolean(data.team.lockedAt) || !isPaid || p.isFull}
                        onClick={() => void lockTrack(p.id)}
                        className="rounded-sm border border-[var(--teal-text)] px-3.5 py-1.5 text-xs font-semibold text-[var(--teal-text)] hover:bg-[#3B7A75]/20 disabled:opacity-40"
                      >
                        {!isPaid ? (isFree ? "Confirm Registration First" : "Complete Payment First") : p.isFull ? "Track Full" : "Choose Track"}
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}

        {activeTab === "schedule" && (
          <ol className="space-y-3">
            {data.schedule.map((item) => (
              <li key={item.id} className="editorial-card rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
                <p className="text-xs text-[var(--teal-text)]">
                  {formatIst(new Date(item.startsAt))} &ndash; {formatIst(new Date(item.endsAt))} IST
                </p>
                <h2 className="font-brand mt-1 text-xl font-semibold">{item.title}</h2>
                {item.description && <p className="mt-1 text-sm text-[var(--text-secondary)]">{item.description}</p>}
              </li>
            ))}
          </ol>
        )}

        {activeTab === "submissions" && (
          <div className="space-y-6">
            <form onSubmit={(e) => void submitPitchAsset(e)} className="editorial-card grid gap-4 rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 sm:grid-cols-2">
              <div>
                <label htmlFor="id-sub-type" className="block text-xs font-medium text-[var(--text-secondary)]">Asset Type</label>
                <select id="id-sub-type" value={subType} onChange={(e) => setSubType(e.target.value as typeof subType)} className="mt-1 block w-full rounded-sm border border-[var(--border-default)] bg-black px-3 py-2 text-sm">
                  <option value="IDEA">Idea Brief</option>
                  <option value="PPT">Pitch Deck (PPT / PDF)</option>
                  <option value="PROTOTYPE">Prototype Link / Demo</option>
                </select>
              </div>
              <div>
                <label htmlFor="id-sub-title" className="block text-xs font-medium text-[var(--text-secondary)]">Title</label>
                <input id="id-sub-title" type="text" value={subTitle} onChange={(e) => setSubTitle(e.target.value)} className="mt-1 block w-full rounded-sm border border-[var(--border-default)] bg-black px-3 py-2 text-sm" />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="id-sub-url" className="block text-xs font-medium text-[var(--text-secondary)]">HTTPS URL</label>
                <input id="id-sub-url" type="url" placeholder="https://..." value={subUrl} onChange={(e) => setSubUrl(e.target.value)} className="mt-1 block w-full rounded-sm border border-[var(--border-default)] bg-black px-3 py-2 text-sm" />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="id-sub-desc" className="block text-xs font-medium text-[var(--text-secondary)]">Summary</label>
                <textarea id="id-sub-desc" rows={3} value={subDesc} onChange={(e) => setSubDesc(e.target.value)} className="mt-1 block w-full rounded-sm border border-[var(--border-default)] bg-black px-3 py-2 text-sm" />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="id-sub-file" className="block text-xs font-medium text-[var(--text-secondary)]">Upload Deck (.pdf or .pptx, max 10 MB)</label>
                <input id="id-sub-file" type="file" accept=".pdf,.pptx" onChange={(e) => setSubFile(e.target.files?.[0] ?? null)} className="mt-1 block w-full text-xs text-[var(--text-secondary)]" />
              </div>
              <div className="sm:col-span-2">
                <button type="submit" disabled={busy} className="rounded-sm bg-[var(--gold)] px-5 py-2.5 text-sm font-semibold text-black hover:bg-[var(--gold-bright)] disabled:opacity-60">
                  Submit Ideathon Asset
                </button>
              </div>
            </form>

            <ul className="space-y-2.5 text-sm">
              {data.submissions.map((s) => (
                <li key={s.id} className="rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
                  <div className="flex justify-between gap-2">
                    <span className="font-medium">{s.type} v{s.version} {s.title ? `— ${s.title}` : ""}</span>
                    <span className="text-xs uppercase text-[var(--teal-text)]">{s.reviewStatus}</span>
                  </div>
                  {s.downloadUrl && <a href={s.downloadUrl} className="mt-1 block text-xs text-[var(--gold)] underline">Download {s.fileNameOriginal}</a>}
                </li>
              ))}
            </ul>
          </div>
        )}

        {activeTab === "updates" && (
          <div className="grid gap-5 md:grid-cols-3">
            <section className="editorial-card rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
              <h2 className="font-brand text-xl font-semibold text-[var(--gold)]">Announcements</h2>
              {!annFlag?.isEnabled ? (
                <p className="mt-2 inline-flex items-center gap-1.5 text-xs text-[var(--mustard-text)]">
                  <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                  Coming Soon
                </p>
              ) : (
                <ul className="mt-3 space-y-2 text-xs text-[var(--text-secondary)]">
                  {data.announcements.map((a) => (
                    <li key={a.id}><strong className="text-[var(--text-primary)]">{a.title}:</strong> {a.body}</li>
                  ))}
                </ul>
              )}
            </section>
            <section className="editorial-card rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
              <h2 className="font-brand text-xl font-semibold text-[var(--gold)]">Certificate</h2>
              <p className="mt-2 text-xs text-[var(--mustard-text)]">
                {certFlag?.isEnabled ? "Certificates enabled." : `Coming Soon — ${certFlag?.comingSoonMessage ?? "Issued after evaluation."}`}
              </p>
            </section>
            <section className="editorial-card rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
              <h2 className="font-brand text-xl font-semibold text-[var(--gold)]">Feedback</h2>
              <p className="mt-2 text-xs text-[var(--mustard-text)]">
                {fbFlag?.isEnabled ? "Feedback open." : `Coming Soon — ${fbFlag?.comingSoonMessage ?? "Opens after pitching."}`}
              </p>
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
