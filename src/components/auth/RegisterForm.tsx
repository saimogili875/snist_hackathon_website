"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AlertCircle, CheckCircle2, Plus, Trash2, Lock } from "lucide-react";
import { apiPostJson } from "@/lib/client-csrf";
import { PasswordRulesChecklist } from "@/components/auth/PasswordRulesChecklist";
import { PostSavePaymentPanel } from "@/components/payments/PostSavePaymentPanel";

interface MemberDraft {
  name: string;
  phone: string;
  college: string;
  academicYear: string;
  rollNumber: string;
  email: string;
}

interface SavedTeamSummary {
  id: string;
  code: string;
  name: string;
  status: string;
  eventSlug: string;
  eventName: string;
  feePaise: number;
  currency: string;
  memberCount: number;
  isFree?: boolean;
  confirmed?: boolean;
  whatsappCommunityUrl?: string | null;
}

const emptyMember = (): MemberDraft => ({
  name: "",
  phone: "",
  college: "",
  academicYear: "",
  rollNumber: "",
  email: "",
});

export function RegisterForm({
  defaultEvent = "hackathon",
  signedInEmail,
  reason,
}: {
  defaultEvent?: "podcast" | "hackathon" | "ideathon";
  signedInEmail?: string | null;
  reason?: string;
}) {
  const [eventSlug, setEventSlug] = useState<"podcast" | "hackathon" | "ideathon">(defaultEvent);
  const isSolo = eventSlug === "podcast";
  const maxMembers = isSolo ? 1 : eventSlug === "ideathon" ? 3 : 4;
  const [teamName, setTeamName] = useState("");
  const isSnistOnly = eventSlug === "podcast" || eventSlug === "ideathon";
  const [password, setPassword] = useState("");
  const [members, setMembers] = useState<MemberDraft[]>(
    defaultEvent === "podcast"
      ? [{ ...emptyMember(), email: signedInEmail ?? "", college: "SNIST" }]
      : [
          { ...emptyMember(), email: signedInEmail ?? "", college: defaultEvent === "ideathon" ? "SNIST" : "" },
          { ...emptyMember(), college: defaultEvent === "ideathon" ? "SNIST" : "" },
        ],
  );
  const [privacyConsent, setPrivacyConsent] = useState(false);
  const [whatsappOptIn, setWhatsappOptIn] = useState(false);

  // Lead-email OTP state
  const [otpSent, setOtpSent] = useState(false);
  const [otpCode, setOtpCode] = useState("");
  const [verificationToken, setVerificationToken] = useState<string | null>(null);
  const [otpStatus, setOtpStatus] = useState<string | null>(null);
  const [otpBusy, setOtpBusy] = useState(false);
  const [otpCooldown, setOtpCooldown] = useState(0);

  useEffect(() => {
    if (otpCooldown <= 0) return;
    const timer = setTimeout(() => setOtpCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearTimeout(timer);
  }, [otpCooldown]);

  const [error, setError] = useState<string | null>(
    reason === "not_registered"
      ? "That Google email is not registered yet. Please complete team registration below."
      : null,
  );
  const [saving, setSaving] = useState(false);
  const [savedTeam, setSavedTeam] = useState<SavedTeamSummary | null>(null);

  const leadEmail = members[0]?.email ?? "";

  function updateMember(index: number, field: keyof MemberDraft, value: string) {
    setMembers((prev) => prev.map((m, i) => (i === index ? { ...m, [field]: value } : m)));
    if (index === 0 && field === "email") {
      setVerificationToken(null);
      setOtpSent(false);
      setOtpCode("");
      setOtpCooldown(0);
      setOtpStatus(null);
    }
  }

  function addMember() {
    setMembers((prev) =>
      prev.length >= maxMembers
        ? prev
        : [...prev, { ...emptyMember(), college: isSnistOnly ? "SNIST" : "" }],
    );
  }

  function removeMember(index: number) {
    if (index === 0 || members.length <= 2) return;
    setMembers((prev) => prev.filter((_, i) => i !== index));
  }

  async function handleSendOtp() {
    setError(null);
    setOtpStatus(null);
    if (!leadEmail.trim()) {
      setError(
        isSolo
          ? "Enter your participant email address first."
          : "Enter the Team Lead email address first.",
      );
      return;
    }
    setOtpBusy(true);
    try {
      const res = await apiPostJson<{
        message?: string;
        cooldownSeconds?: number;
        error?: { code?: string; message?: string; retryAfterSeconds?: number };
      }>("/api/auth/otp/send", { email: leadEmail, purpose: "LEAD_EMAIL_VERIFY" });
      if (!res.ok) {
        if (res.data.error?.code === "OTP_COOLDOWN") {
          setOtpSent(true);
          setOtpCooldown(res.data.error.retryAfterSeconds ?? 90);
        }
        setError(res.data.error?.message ?? "Could not send verification code.");
        return;
      }
      setOtpSent(true);
      setOtpCooldown(res.data.cooldownSeconds ?? 90);
      setOtpStatus(res.data.message ?? "Verification code sent to the team-lead email.");
    } catch {
      setError("Network error while requesting verification code. Please try again.");
    } finally {
      setOtpBusy(false);
    }
  }

  async function handleVerifyOtp() {
    setError(null);
    setOtpStatus(null);
    setOtpBusy(true);
    try {
      const res = await apiPostJson<{ verificationToken?: string; error?: { message?: string } }>(
        "/api/auth/otp/verify",
        { email: leadEmail, purpose: "LEAD_EMAIL_VERIFY", code: otpCode },
      );
      if (!res.ok || !res.data.verificationToken) {
        setError(res.data.error?.message ?? "Invalid or expired OTP code.");
        return;
      }
      setVerificationToken(res.data.verificationToken);
      setOtpStatus("Team-lead email verified.");
    } catch {
      setError("Network error while verifying code. Please try again.");
    } finally {
      setOtpBusy(false);
    }
  }

  async function handleSaveTeam(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (!verificationToken) {
      setError("Please verify the Team Lead email address with the 6-digit OTP before saving.");
      return;
    }

    const visibleMembers = isSolo ? members.slice(0, 1) : members;
    setSaving(true);
    try {
      const payload = {
        eventSlug,
        ...(isSolo ? {} : { teamName }),
        ...(signedInEmail ? {} : { password }),
        verificationToken,
        members: visibleMembers.map((m, i) => ({
          ...m,
          isLead: i === 0,
        })),
        privacyConsent: privacyConsent as true,
        whatsappOptIn,
        emailUpdatesOptIn: true,
      };

      const res = await apiPostJson<{
        team?: SavedTeamSummary;
        error?: { code?: string; message?: string };
      }>("/api/auth/register", payload);

      if (!res.ok || !res.data.team) {
        if (res.data.error?.code === "INVALID_VERIFICATION") {
          setVerificationToken(null);
          setOtpSent(false);
          setOtpCode("");
          setOtpStatus(null);
        }
        setError(res.data.error?.message ?? "Could not save team registration.");
        return;
      }

      setSavedTeam(res.data.team);
    } catch {
      setError("Network error while saving your team. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  if (savedTeam) {
    return <PostSavePaymentPanel team={savedTeam} />;
  }

  return (
    <div className="editorial-card rounded-sm border border-[var(--border-gold)] bg-[var(--bg-surface)] p-6 sm:p-9">
      <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[var(--teal-text)]">
        {isSolo ? "Save Registration First, Then Confirm" : "Save Team First, Then Pay"}
      </p>
      <h1 id="main-content" tabIndex={-1} className="font-brand mt-2 text-3xl font-semibold text-[var(--gold)] sm:text-4xl">
        {isSolo ? "Individual Registration" : "Register Your Team"}
      </h1>
      <p className="mt-2 text-sm text-[var(--text-secondary)]">
        Each event maintains its own registration record and dashboard. The same
        email may join multiple events.
      </p>

      {error && (
        <div
          role="alert"
          className="mt-5 flex items-start gap-2.5 rounded-sm border border-[var(--maroon)] bg-[#7A2E3A]/15 px-4 py-3 text-sm text-[var(--maroon-text)]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleSaveTeam} className="mt-7 space-y-8">
        {/* Event Picker */}
        <fieldset>
          <legend className="text-sm font-semibold text-[var(--text-primary)]">
            Choose Event
          </legend>
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            {(["podcast", "ideathon", "hackathon"] as const).map((slug) => {
              const active = eventSlug === slug;
              const title =
                slug === "podcast"
                  ? "Podcast & Launch"
                  : slug === "ideathon"
                    ? "Ideathon"
                    : "36-Hour National Hackathon";
              const dateLabel =
                slug === "podcast"
                  ? "29 Jan 2027"
                  : slug === "ideathon"
                    ? "19 Feb 2027"
                    : "27–28 Feb 2027";
              return (
                <label
                  key={slug}
                  className={`flex cursor-pointer items-start gap-3 rounded-sm border p-4 transition-colors ${
                    active
                      ? "border-[var(--gold)] bg-[#D4AF5A]/10"
                      : "border-[var(--border-default)] bg-black hover:border-[var(--border-gold)]"
                  }`}
                >
                  <input
                    type="radio"
                    name="eventSlug"
                    value={slug}
                    checked={active}
                    onChange={() => {
                      setEventSlug(slug);
                      if (slug === "podcast" || slug === "ideathon") {
                        setMembers((prev) => {
                          const updated = prev.map((m) => ({ ...m, college: "SNIST" }));
                          if (slug === "ideathon") {
                            if (updated.length < 2) return [...updated, { ...emptyMember(), college: "SNIST" }];
                            return updated.slice(0, 3);
                          }
                          return updated;
                        });
                      } else {
                        setMembers((prev) => (prev.length < 2 ? [...prev, emptyMember()] : prev));
                      }
                    }}
                    className="mt-1 accent-[#D4AF5A]"
                  />
                  <span>
                    <span className="font-brand block text-lg font-semibold text-[var(--text-primary)]">
                      {title}
                    </span>
                    <span className="block text-xs text-[var(--text-muted)]">
                      {dateLabel}
                    </span>
                    {slug === "podcast" && (
                      <span className="mt-2 flex flex-wrap gap-1.5">
                        <span className="inline-flex items-center gap-1.5 rounded-sm border border-[var(--border-gold)] bg-[#D4AF5A]/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--gold-bright)]">
                          Solo Registration
                        </span>
                        <span className="inline-flex items-center gap-1.5 rounded-sm border border-[var(--teal)] bg-[#3B7A75]/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--teal-text)]">
                          <span className="h-1.5 w-1.5 rounded-full bg-[var(--teal-text)]" aria-hidden="true" />
                          Only for SNIST Students
                        </span>
                      </span>
                    )}
                    {slug === "ideathon" && (
                      <span className="mt-2 inline-flex items-center gap-1.5 rounded-sm border border-[var(--teal)] bg-[#3B7A75]/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--teal-text)]">
                        <span className="h-1.5 w-1.5 rounded-full bg-[var(--teal-text)]" aria-hidden="true" />
                        Only for SNIST Students
                      </span>
                    )}
                  </span>
                </label>
              );
            })}
          </div>
          {eventSlug === "hackathon" && (
            <div className="mt-3 rounded-sm border border-[var(--border-gold)] bg-[#D4AF5A]/10 px-3.5 py-2.5 text-xs text-[var(--text-primary)]">
              <strong className="text-[var(--gold-bright)]">36-Hour National Hackathon:</strong>{" "}
              Inter-College Competition &middot; Team Size: <strong>2–4 Members</strong> &middot;
              Registration Fee: <strong>₹1,999 Per Team</strong> &middot; Prize Pool: <strong>₹1,00,000</strong> &middot;
              3 Meals, Internet &amp; Power Sockets Included &middot; Venue: SNIST Hyderabad.
            </div>
          )}
          {eventSlug === "ideathon" && (
            <p className="mt-3 rounded-sm border border-[var(--teal)] bg-[#3B7A75]/10 px-3.5 py-2 text-xs font-medium text-[var(--teal-text)]">
              Ideathon: Exclusively for SNIST students &middot; Team Size: 2–3 Members &middot; Registration Fee: ₹199 Per Team &middot; SNIST Hyderabad.
            </p>
          )}
          {eventSlug === "podcast" && (
            <p className="mt-3 rounded-sm border border-[var(--teal)] bg-[#3B7A75]/10 px-3.5 py-2 text-xs font-medium text-[var(--teal-text)]">
              Podcast &amp; Launch: Exclusively for SNIST students &middot; Solo Registration &middot; Free &middot; SNIST Hyderabad.
            </p>
          )}
        </fieldset>

        {/* Team Info / Account Password */}
        {(!isSolo || !signedInEmail) && (
          <div className={`grid gap-4 ${!isSolo ? "sm:grid-cols-2" : ""}`}>
            {!isSolo && (
              <div>
                <label htmlFor="team-name" className="block text-sm font-medium text-[var(--text-primary)]">
                  Team Name
                </label>
                <input
                  id="team-name"
                  type="text"
                  required
                  minLength={3}
                  maxLength={80}
                  value={teamName}
                  onChange={(e) => setTeamName(e.target.value)}
                  className="mt-1.5 block w-full rounded-sm border border-[var(--border-default)] bg-black px-3.5 py-2.5 text-sm text-[var(--text-primary)]"
                />
              </div>
            )}

            {!signedInEmail && (
              <div>
                <label htmlFor="lead-password" className="block text-sm font-medium text-[var(--text-primary)]">
                  {isSolo ? "Account Password" : "Password for Team-Lead Account"}
                </label>
                <input
                  id="lead-password"
                  type="password"
                  required
                  minLength={10}
                  maxLength={128}
                  autoComplete="new-password"
                  aria-describedby="lead-password-hint"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="mt-1.5 block w-full rounded-sm border border-[var(--border-default)] bg-black px-3.5 py-2.5 text-sm text-[var(--text-primary)]"
                />
                <PasswordRulesChecklist id="lead-password-hint" password={password} />
              </div>
            )}
          </div>
        )}

        {/* Team Members / Solo Participant */}
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-brand text-xl font-semibold text-[var(--gold)]">
              {isSolo ? "Participant Details" : `Team Members (${members.length} of 2–${maxMembers})`}
            </h2>
            {!isSolo && members.length < maxMembers && (
              <button
                type="button"
                onClick={addMember}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-sm border border-[var(--border-default)] px-3 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--gold)]"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Add Member
              </button>
            )}
          </div>

          {(isSolo ? members.slice(0, 1) : members).map((member, idx) => (
            <fieldset
              key={idx}
              className="rounded-sm border border-[var(--border-subtle)] bg-black p-4 sm:p-5"
            >
              <div className="mb-4 flex items-center justify-between gap-2">
                <legend className="text-sm font-semibold text-[var(--text-primary)]">
                  {isSolo
                    ? "Student Details (OTP Verified)"
                    : idx === 0
                      ? "Member 1 — Team Lead (OTP Verified)"
                      : `Member ${idx + 1}`}
                </legend>
                {!isSolo && idx > 0 && members.length > 2 && (
                  <button
                    type="button"
                    onClick={() => removeMember(idx)}
                    aria-label={`Remove member ${idx + 1}`}
                    className="inline-flex items-center gap-1 text-xs text-[var(--maroon-text)] hover:underline"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Remove
                  </button>
                )}
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor={`m-${idx}-name`} className="block text-xs font-medium text-[var(--text-secondary)]">
                    Full Name
                  </label>
                  <input
                    id={`m-${idx}-name`}
                    type="text"
                    required
                    value={member.name}
                    onChange={(e) => updateMember(idx, "name", e.target.value)}
                    className="mt-1 block w-full rounded-sm border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--text-primary)]"
                  />
                </div>
                <div>
                  <label htmlFor={`m-${idx}-phone`} className="block text-xs font-medium text-[var(--text-secondary)]">
                    Phone Number
                  </label>
                  <div className="mt-1 flex items-stretch rounded-sm border border-[var(--border-default)] bg-[var(--bg-surface)] focus-within:border-[var(--gold)]">
                    <span
                      aria-hidden="true"
                      className="flex shrink-0 items-center border-r border-[var(--border-default)] bg-black px-3 font-mono text-sm text-[var(--text-secondary)] select-none"
                    >
                      +91
                    </span>
                    <input
                      id={`m-${idx}-phone`}
                      type="tel"
                      inputMode="numeric"
                      pattern="[6-9]\d{9}"
                      maxLength={10}
                      required
                      placeholder="9876543210"
                      value={member.phone}
                      onChange={(e) => {
                        let digits = e.target.value.replace(/\D/g, "");
                        if (digits.length > 10 && digits.startsWith("91")) {
                          digits = digits.slice(2);
                        }
                        updateMember(idx, "phone", digits.slice(0, 10));
                      }}
                      className="block w-full bg-transparent px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
                    />
                  </div>
                </div>
                <div>
                  <label htmlFor={`m-${idx}-email`} className="block text-xs font-medium text-[var(--text-secondary)]">
                    Email Address
                  </label>
                  <input
                    id={`m-${idx}-email`}
                    type="email"
                    required
                    readOnly={idx === 0 && Boolean(signedInEmail)}
                    value={member.email}
                    onChange={(e) => updateMember(idx, "email", e.target.value)}
                    className="mt-1 block w-full rounded-sm border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--text-primary)] read-only:opacity-75"
                  />
                </div>
                <div>
                  <label htmlFor={`m-${idx}-college`} className="block text-xs font-medium text-[var(--text-secondary)]">
                    College {isSnistOnly ? "(SNIST Only)" : ""}
                  </label>
                  <input
                    id={`m-${idx}-college`}
                    type="text"
                    required
                    readOnly={isSnistOnly}
                    value={isSnistOnly ? "SNIST" : member.college}
                    onChange={(e) => updateMember(idx, "college", e.target.value)}
                    className="mt-1 block w-full rounded-sm border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--text-primary)] read-only:opacity-80"
                  />
                </div>
                <div>
                  <label htmlFor={`m-${idx}-year`} className="block text-xs font-medium text-[var(--text-secondary)]">
                    Academic Year
                  </label>
                  <select
                    id={`m-${idx}-year`}
                    required
                    value={member.academicYear}
                    onChange={(e) => updateMember(idx, "academicYear", e.target.value)}
                    className="mt-1 block w-full rounded-sm border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--text-primary)]"
                  >
                    <option value="">Select year</option>
                    <option value="1">1st Year</option>
                    <option value="2">2nd Year</option>
                    <option value="3">3rd Year</option>
                    <option value="4">4th Year</option>
                    <option value="PG">PG / Other</option>
                  </select>
                </div>
                <div>
                  <label htmlFor={`m-${idx}-roll`} className="block text-xs font-medium text-[var(--text-secondary)]">
                    {isSnistOnly ? "SNIST Roll Number (e.g. 24311A0501)" : "Roll Number"}
                  </label>
                  <input
                    id={`m-${idx}-roll`}
                    type="text"
                    required
                    pattern={isSnistOnly ? "[0-9]{2}31[0-9A-Za-z]{5,10}" : undefined}
                    title={isSnistOnly ? "Enter a valid SNIST roll number (e.g. 24311A0501)" : undefined}
                    placeholder={isSnistOnly ? "24311A0501" : undefined}
                    value={member.rollNumber}
                    onChange={(e) => updateMember(idx, "rollNumber", e.target.value)}
                    className="mt-1 block w-full rounded-sm border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--text-primary)]"
                  />
                </div>
              </div>

              {idx === 0 && (
                <div className="mt-4 border-t border-[var(--border-subtle)] pt-4">
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      disabled={otpBusy || Boolean(verificationToken) || otpCooldown > 0}
                      onClick={handleSendOtp}
                      className="inline-flex min-h-[38px] items-center rounded-sm border border-[var(--gold)] px-4 text-xs font-semibold text-[var(--gold)] hover:bg-[#D4AF5A]/10 disabled:opacity-50"
                    >
                      {verificationToken
                        ? "Email Verified"
                        : otpCooldown > 0
                          ? `Resend OTP (${otpCooldown}s)`
                          : otpSent
                            ? "Resend OTP"
                            : "Send Team-Lead OTP"}
                    </button>
                  </div>

                  {otpSent && !verificationToken && (
                    <div className="mt-3 rounded-sm border border-[var(--border-gold)] bg-[var(--bg-surface)] p-3.5">
                      <label
                        htmlFor="lead-otp-code"
                        className="block text-xs font-medium text-[var(--text-primary)]"
                      >
                        Enter the 6-digit code sent to{" "}
                        <span className="text-[var(--gold-bright)]">{leadEmail}</span>
                      </label>
                      <div className="mt-2 flex flex-wrap items-center gap-2.5">
                        <input
                          id="lead-otp-code"
                          type="text"
                          inputMode="numeric"
                          pattern="\d{6}"
                          maxLength={6}
                          autoFocus
                          autoComplete="one-time-code"
                          placeholder="000000"
                          value={otpCode}
                          onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              if (otpCode.length === 6 && !otpBusy) {
                                void handleVerifyOtp();
                              }
                            }
                          }}
                          className="w-36 rounded-sm border border-[var(--border-default)] bg-black px-3 py-2 font-mono text-sm tracking-[0.25em] text-[var(--gold-bright)] focus:border-[var(--gold)]"
                        />
                        <button
                          type="button"
                          disabled={otpBusy || otpCode.length !== 6}
                          onClick={handleVerifyOtp}
                          className="inline-flex min-h-[38px] items-center rounded-sm bg-[var(--emerald)] px-4 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50"
                        >
                          Verify OTP
                        </button>
                      </div>
                    </div>
                  )}

                  {otpStatus && (
                    <p
                      aria-live="polite"
                      className="mt-2 flex items-center gap-1.5 text-xs text-[var(--emerald-text)]"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      {otpStatus}
                    </p>
                  )}
                </div>
              )}
            </fieldset>
          ))}
        </div>

        {/* Consents (DPDP) */}
        <div className="space-y-3 rounded-sm border border-[var(--border-subtle)] bg-black p-4 text-sm">
          <label className="flex items-start gap-2.5">
            <input
              type="checkbox"
              required
              checked={privacyConsent}
              onChange={(e) => setPrivacyConsent(e.target.checked)}
              className="mt-1 accent-[#D4AF5A]"
            />
            <span className="text-[var(--text-secondary)]">
              I have read and accept the{" "}
              <Link href="/privacy" className="text-[var(--gold)] underline underline-offset-4">
                Privacy Notice &amp; DPDP Consent
              </Link>{" "}
              for collecting the team fields listed above. (Required)
            </span>
          </label>
          <label className="flex items-start gap-2.5">
            <input
              type="checkbox"
              checked={whatsappOptIn}
              onChange={(e) => setWhatsappOptIn(e.target.checked)}
              className="mt-1 accent-[#D4AF5A]"
            />
            <span className="text-[var(--text-secondary)]">
              Opt in to official WhatsApp Business updates &amp; payment reminders
              (you may withdraw consent at any time).
            </span>
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="submit"
            disabled={saving || !verificationToken}
            className="inline-flex min-h-[44px] items-center rounded-sm border border-[var(--gold)] bg-[var(--gold)] px-6 text-sm font-semibold text-black hover:bg-[var(--gold-bright)] disabled:opacity-50"
          >
            {saving
              ? isSolo
                ? "Saving Registration..."
                : "Saving Team..."
              : isSolo
                ? "Save Registration"
                : "Save Team"}
          </button>
          <button
            type="button"
            disabled
            className="inline-flex min-h-[44px] items-center gap-2 rounded-sm border border-[var(--border-subtle)] px-6 text-sm font-medium text-[var(--text-muted)] opacity-60 cursor-not-allowed"
          >
            <Lock className="h-4 w-4" aria-hidden="true" />
            Pay Now (Save team first)
          </button>
        </div>
      </form>
    </div>
  );
}
