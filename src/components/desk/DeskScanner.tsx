"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import { AlertCircle, Camera, CheckCircle2, QrCode, Utensils } from "lucide-react";
import { apiPostJson } from "@/lib/client-csrf";
import { CircuitTreeEmblem } from "@/components/brand/CircuitTreeEmblem";
import { SignOutButton } from "@/components/ui/SignOutButton";
import { CameraQrReader } from "@/components/desk/CameraQrReader";

interface CheckInResolved {
  team: {
    id: string;
    code: string;
    name: string;
    status: string;
    eventName: string;
    eligibleForCheckIn: boolean;
  };
  members: Array<{
    id: string;
    name: string;
    rollNumber: string;
    college: string;
    phoneMasked: string;
    isLead: boolean;
    checkedInAt: string | null;
  }>;
}

interface CouponResolved {
  team: { id: string; code: string; name: string; status: string };
  meals: Array<{ id: string; code: string; name: string }>;
  members: Array<{
    id: string;
    name: string;
    rollNumber: string;
    redemptions: Record<string, string | null>;
  }>;
}

export function DeskScanner({ roleLabel }: { roleLabel: string }) {
  const [mode, setMode] = useState<"checkin" | "coupon">("checkin");
  const [token, setToken] = useState("");
  const [cameraOpen, setCameraOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  const [checkInData, setCheckInData] = useState<CheckInResolved | null>(null);
  const [selectedMembers, setSelectedMembers] = useState<Record<string, boolean>>({});

  const [couponData, setCouponData] = useState<CouponResolved | null>(null);
  const [selectedMealId, setSelectedMealId] = useState("");

  const resolveTokenValue = useCallback(
    async (rawToken: string) => {
      const value = rawToken.trim();
      if (!value) return;
      setFeedback(null);
      setBusy(true);
      try {
        if (mode === "checkin") {
          const res = await apiPostJson<CheckInResolved & { error?: { message?: string } }>(
            "/api/checkin/resolve",
            { token: value },
          );
          if (!res.ok) {
            setCheckInData(null);
            setFeedback({ kind: "err", text: res.data.error?.message ?? "QR scan failed." });
            return;
          }
          setCheckInData(res.data);
          const initialSel: Record<string, boolean> = {};
          for (const m of res.data.members) {
            initialSel[m.id] = !m.checkedInAt;
          }
          setSelectedMembers(initialSel);
        } else {
          const res = await apiPostJson<CouponResolved & { error?: { message?: string } }>(
            "/api/coupons/resolve",
            { token: value },
          );
          if (!res.ok) {
            setCouponData(null);
            setFeedback({ kind: "err", text: res.data.error?.message ?? "Food QR scan failed." });
            return;
          }
          setCouponData(res.data);
          if (res.data.meals[0]) setSelectedMealId(res.data.meals[0].id);
        }
      } finally {
        setBusy(false);
      }
    },
    [mode],
  );

  async function resolveToken(e: React.FormEvent) {
    e.preventDefault();
    await resolveTokenValue(token);
  }

  const handleCameraScan = useCallback(
    (scannedToken: string) => {
      setCameraOpen(false);
      setToken(scannedToken);
      void resolveTokenValue(scannedToken);
    },
    [resolveTokenValue],
  );

  async function commitCheckIn() {
    if (!checkInData) return;
    const memberIds = Object.entries(selectedMembers)
      .filter(([, checked]) => checked)
      .map(([id]) => id);
    if (memberIds.length === 0) {
      setFeedback({ kind: "err", text: "Select at least one member to check in." });
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      const res = await apiPostJson<{ newlyCheckedIn?: number; alreadyCheckedIn?: number; error?: { message?: string } }>(
        "/api/checkin/commit",
        { token, memberIds, checkpoint: "REGISTRATION_DESK" },
      );
      if (!res.ok) {
        setFeedback({ kind: "err", text: res.data.error?.message ?? "Check-in failed." });
        return;
      }
      setFeedback({
        kind: "ok",
        text: `Checked in ${res.data.newlyCheckedIn ?? 0} member(s) (${res.data.alreadyCheckedIn ?? 0} already checked in).`,
      });
      const reload = await apiPostJson<CheckInResolved>("/api/checkin/resolve", { token });
      if (reload.ok) setCheckInData(reload.data);
    } finally {
      setBusy(false);
    }
  }

  async function redeemCoupon(memberId: string) {
    if (!selectedMealId) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await apiPostJson<{ memberName?: string; mealName?: string; error?: { message?: string } }>(
        "/api/coupons/redeem",
        { token, memberId, mealId: selectedMealId },
      );
      if (!res.ok) {
        setFeedback({ kind: "err", text: res.data.error?.message ?? "Coupon redemption rejected." });
        return;
      }
      setFeedback({
        kind: "ok",
        text: `Redeemed ${res.data.mealName ?? "meal"} for ${res.data.memberName ?? "member"}.`,
      });
      const reload = await apiPostJson<CouponResolved>("/api/coupons/resolve", { token });
      if (reload.ok) setCouponData(reload.data);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-dvh bg-black text-[var(--text-primary)]">
      <header className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-5 py-4">
        <div className="mx-auto flex max-w-2xl items-center justify-between gap-3">
          <Link href="/" className="flex items-center gap-2.5">
            <CircuitTreeEmblem className="h-8 w-8" decorative />
            <div>
              <span className="font-brand block text-lg font-semibold text-[var(--gold)]">NavaSrushti&apos;27</span>
              <span className="block text-[10px] uppercase tracking-[0.18em] text-[var(--teal-text)]">
                Desk Scanner &middot; {roleLabel}
              </span>
            </div>
          </Link>
          <SignOutButton />
        </div>
      </header>

      <main className="mx-auto max-w-2xl space-y-6 px-5 py-8">
        <h1 id="main-content" tabIndex={-1} className="font-brand text-3xl font-semibold text-[var(--gold)]">
          Registration &amp; Coupon Desk
        </h1>

        <div className="grid grid-cols-2 gap-3" role="tablist" aria-label="Scanner mode">
          <button
            type="button"
            role="tab"
            aria-selected={mode === "checkin"}
            onClick={() => { setMode("checkin"); setCameraOpen(false); setFeedback(null); setCouponData(null); }}
            className={`inline-flex min-h-[44px] items-center justify-center gap-2 rounded-sm border text-sm font-semibold ${mode === "checkin"
              ? "border-[var(--gold)] bg-[var(--gold)] text-black"
              : "border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-secondary)]"
              }`}
          >
            <QrCode className="h-4 w-4" aria-hidden="true" />
            Team Check-in
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "coupon"}
            onClick={() => { setMode("coupon"); setCameraOpen(false); setFeedback(null); setCheckInData(null); }}
            className={`inline-flex min-h-[44px] items-center justify-center gap-2 rounded-sm border text-sm font-semibold ${mode === "coupon"
              ? "border-[var(--teal-text)] bg-[#3B7A75]/25 text-[var(--teal-text)]"
              : "border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-secondary)]"
              }`}
          >
            <Utensils className="h-4 w-4" aria-hidden="true" />
            Food Coupons
          </button>
        </div>

        <div className="editorial-card space-y-4 rounded-sm border border-[var(--border-gold)] bg-[var(--bg-surface)] p-5">
          {cameraOpen ? (
            <CameraQrReader
              onScan={handleCameraScan}
              onClose={() => setCameraOpen(false)}
            />
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setFeedback(null);
                setCameraOpen(true);
              }}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-sm border border-[var(--teal-text)] bg-[#3B7A75]/20 px-4 text-sm font-semibold text-[var(--teal-text)] hover:bg-[#3B7A75]/30 disabled:opacity-60"
            >
              <Camera className="h-4 w-4" aria-hidden="true" />
              Scan QR with Camera
            </button>
          )}

          <div className="flex items-center gap-3 text-[11px] uppercase tracking-[0.16em] text-[var(--text-muted)]">
            <span className="h-px flex-1 bg-[var(--border-subtle)]" aria-hidden="true" />
            <span>Or enter token manually</span>
            <span className="h-px flex-1 bg-[var(--border-subtle)]" aria-hidden="true" />
          </div>

          <form onSubmit={(e) => void resolveToken(e)} className="space-y-3">
            <label htmlFor="qr-token-input" className="block text-sm font-medium">
              Manual QR Token (ns27.&hellip;)
            </label>
            <input
              id="qr-token-input"
              type="text"
              required
              placeholder="Paste or scan opaque ns27 token"
              value={token}
              onChange={(e) => setToken(e.target.value)}
              className="block w-full rounded-sm border border-[var(--border-default)] bg-black px-3.5 py-2.5 font-mono text-xs text-[var(--gold-bright)]"
            />
            <button
              type="submit"
              disabled={busy}
              className="min-h-[42px] w-full rounded-sm bg-[var(--gold)] px-4 text-sm font-semibold text-black hover:bg-[var(--gold-bright)] disabled:opacity-60"
            >
              {busy ? "Verifying..." : mode === "checkin" ? "Verify Registration QR" : "Verify Food Coupon QR"}
            </button>
          </form>
        </div>

        {feedback && (
          <div
            role={feedback.kind === "err" ? "alert" : "status"}
            className={`flex items-start gap-2 rounded-sm border px-4 py-3 text-sm ${feedback.kind === "err"
              ? "border-[var(--maroon)] bg-[#7A2E3A]/15 text-[var(--maroon-text)]"
              : "border-[var(--emerald)] bg-[#3D6E52]/15 text-[var(--emerald-text)]"
              }`}
          >
            {feedback.kind === "err" ? <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" /> : <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />}
            <span>{feedback.text}</span>
          </div>
        )}

        {mode === "checkin" && checkInData && (
          <section className="editorial-card space-y-4 rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
            <div>
              <p className="font-mono text-xs text-[var(--gold)]">{checkInData.team.code} &middot; {checkInData.team.status}</p>
              <h2 className="font-brand text-2xl font-semibold">{checkInData.team.name}</h2>
              <p className="text-xs text-[var(--text-muted)]">{checkInData.team.eventName}</p>
            </div>

            <div className="space-y-2">
              {checkInData.members.map((m) => (
                <label
                  key={m.id}
                  className="flex cursor-pointer items-center justify-between gap-3 rounded-sm border border-[var(--border-subtle)] bg-black p-3 text-sm"
                >
                  <span className="flex items-center gap-3">
                    <input
                      type="checkbox"
                      disabled={Boolean(m.checkedInAt)}
                      checked={Boolean(selectedMembers[m.id])}
                      onChange={(e) => setSelectedMembers((prev) => ({ ...prev, [m.id]: e.target.checked }))}
                      className="h-4 w-4 accent-[#D4AF5A]"
                    />
                    <span>
                      <span className="block font-medium">{m.name} {m.isLead ? "(Lead)" : ""}</span>
                      <span className="block text-xs text-[var(--text-muted)]">{m.rollNumber} &middot; {m.college} &middot; {m.phoneMasked}</span>
                    </span>
                  </span>
                  {m.checkedInAt && <span className="text-xs font-semibold text-[var(--emerald-text)]">Checked In</span>}
                </label>
              ))}
            </div>

            <button
              type="button"
              disabled={busy || !checkInData.team.eligibleForCheckIn}
              onClick={() => void commitCheckIn()}
              className="min-h-[44px] w-full rounded-sm bg-[var(--emerald)] px-4 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-40"
            >
              {checkInData.team.eligibleForCheckIn ? "Confirm Selected Members Check-In" : "Unpaid Team — Admin Override Required"}
            </button>
          </section>
        )}

        {mode === "coupon" && couponData && (
          <section className="editorial-card space-y-4 rounded-sm border border-[var(--teal)] bg-[var(--bg-surface)] p-5">
            <div>
              <p className="font-mono text-xs text-[var(--teal-text)]">{couponData.team.code}</p>
              <h2 className="font-brand text-2xl font-semibold">{couponData.team.name}</h2>
            </div>

            <div>
              <label htmlFor="meal-select" className="block text-xs font-medium text-[var(--text-secondary)]">Meal Slot</label>
              <select
                id="meal-select"
                value={selectedMealId}
                onChange={(e) => setSelectedMealId(e.target.value)}
                className="mt-1 block w-full rounded-sm border border-[var(--border-default)] bg-black px-3 py-2 text-sm"
              >
                {couponData.meals.map((meal) => (
                  <option key={meal.id} value={meal.id}>{meal.code} — {meal.name}</option>
                ))}
              </select>
            </div>

            <div className="space-y-2">
              {couponData.members.map((m) => {
                const usedAt = selectedMealId ? m.redemptions[selectedMealId] : null;
                return (
                  <div key={m.id} className="flex items-center justify-between gap-3 rounded-sm border border-[var(--border-subtle)] bg-black p-3 text-sm">
                    <span>
                      <span className="block font-medium">{m.name}</span>
                      <span className="block text-xs text-[var(--text-muted)]">{m.rollNumber}</span>
                    </span>
                    {usedAt ? (
                      <span className="text-xs font-semibold text-[var(--maroon-text)]">Already Used</span>
                    ) : (
                      <button
                        type="button"
                        disabled={busy || !selectedMealId}
                        onClick={() => void redeemCoupon(m.id)}
                        className="rounded-sm border border-[var(--gold)] px-3 py-1.5 text-xs font-semibold text-[var(--gold)] hover:bg-[#D4AF5A]/10 disabled:opacity-40"
                      >
                        Redeem 1 Coupon
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
