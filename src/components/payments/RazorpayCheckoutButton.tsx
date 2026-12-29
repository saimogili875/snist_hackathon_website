"use client";

import { useState } from "react";
import { apiPostJson } from "@/lib/client-csrf";

export interface RazorpayOrderPayload {
  orderId: string;
  razorpayOrderId: string;
  amountPaise: number;
  currency: string;
  receipt?: string;
  reused: boolean;
  mockMode: boolean;
  keyId: string | null;
  teamStatus: string;
}

export interface VerifyHintPayload {
  status?: string;
  paid?: boolean;
  paymentState?: "paid" | "authorized_pending_capture" | "pending";
  whatsappCommunityUrl?: string | null;
  error?: { message?: string };
}

interface OrderApiResponse {
  order?: RazorpayOrderPayload;
  error?: { message?: string };
}

interface RazorpayFailureEvent {
  error?: {
    description?: string;
    reason?: string;
  };
}

interface RazorpayOptions {
  key: string;
  amount: number;
  currency: string;
  name: string;
  description: string;
  order_id: string;
  prefill?: {
    name?: string;
    email?: string;
    contact?: string;
  };
  notes?: Record<string, string>;
  theme?: { color: string };
  handler: () => void | Promise<void>;
  modal?: {
    ondismiss?: () => void;
    escape?: boolean;
    backdropclose?: boolean;
  };
}

interface RazorpayInstance {
  open: () => void;
  on: (event: "payment.failed", handler: (response: RazorpayFailureEvent) => void) => void;
}

interface RazorpayConstructor {
  new (options: RazorpayOptions): RazorpayInstance;
}

declare global {
  interface Window {
    Razorpay?: RazorpayConstructor;
  }
}

const CHECKOUT_SCRIPT_URL = "https://checkout.razorpay.com/v1/checkout.js";
let checkoutScriptPromise: Promise<boolean> | null = null;

/**
 * Idempotently loads Razorpay Checkout.js once in the browser.
 */
export function loadRazorpayCheckoutScript(): Promise<boolean> {
  if (typeof window === "undefined") return Promise.resolve(false);
  if (window.Razorpay) return Promise.resolve(true);
  if (checkoutScriptPromise) return checkoutScriptPromise;

  checkoutScriptPromise = new Promise<boolean>((resolve) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${CHECKOUT_SCRIPT_URL}"]`,
    );
    if (existing) {
      existing.addEventListener("load", () => resolve(Boolean(window.Razorpay)), { once: true });
      existing.addEventListener("error", () => {
        checkoutScriptPromise = null;
        resolve(false);
      }, { once: true });
      return;
    }

    const script = document.createElement("script");
    script.src = CHECKOUT_SCRIPT_URL;
    script.async = true;
    script.onload = () => resolve(Boolean(window.Razorpay));
    script.onerror = () => {
      checkoutScriptPromise = null;
      resolve(false);
    };
    document.head.appendChild(script);
  });

  return checkoutScriptPromise;
}

/**
 * Calls the server-side verification hint endpoint. Never marks PAID from browser state.
 */
export async function checkServerPaymentStatus(
  teamId: string,
  razorpayOrderId?: string,
): Promise<{ ok: boolean; data: VerifyHintPayload }> {
  const res = await apiPostJson<VerifyHintPayload>("/api/payments/verify-hint", {
    teamId,
    ...(razorpayOrderId ? { razorpayOrderId } : {}),
  });
  return { ok: res.ok, data: res.data };
}

export interface RazorpayCheckoutButtonProps {
  teamId: string;
  teamCode: string;
  eventName: string;
  label: string;
  className?: string;
  disabled?: boolean;
  prefill?: {
    name?: string;
    email?: string;
    contact?: string;
  };
  onOrderReady?: (order: RazorpayOrderPayload) => void;
  onStatusUpdate?: (result: VerifyHintPayload) => void;
  onFeedback?: (feedback: { kind: "ok" | "err" | "info"; text: string }) => void;
}

/**
 * Shared Razorpay Checkout button used by PostSavePaymentPanel, HackathonDashboard,
 * and IdeathonDashboard. Always uses the server-created order/amount and verifies
 * payment status strictly on the server.
 */
export function RazorpayCheckoutButton({
  teamId,
  teamCode,
  eventName,
  label,
  className,
  disabled = false,
  prefill,
  onOrderReady,
  onStatusUpdate,
  onFeedback,
}: RazorpayCheckoutButtonProps) {
  const [busy, setBusy] = useState(false);

  async function verifyAfterCheckout(orderId: string) {
    onFeedback?.({ kind: "info", text: "Verifying payment status with server..." });
    try {
      const { ok, data } = await checkServerPaymentStatus(teamId, orderId);
      if (!ok) {
        onFeedback?.({
          kind: "err",
          text: data.error?.message ?? "Unable to verify payment status right now. Please click Refresh Status.",
        });
        return;
      }

      onStatusUpdate?.(data);

      if (data.paid) {
        onFeedback?.({
          kind: "ok",
          text: "Payment verified on the server. Your registration is now confirmed.",
        });
      } else if (data.paymentState === "authorized_pending_capture") {
        onFeedback?.({
          kind: "info",
          text: "Payment is authorized and awaiting capture confirmation. Click Refresh Status shortly.",
        });
      } else {
        onFeedback?.({
          kind: "info",
          text: "Payment is still awaiting server confirmation. If money was deducted, click Refresh Status in a few moments.",
        });
      }
    } catch {
      onFeedback?.({
        kind: "err",
        text: "Network error while verifying payment status. Please click Refresh Status.",
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleClick() {
    if (busy || disabled) return;
    setBusy(true);

    try {
      const res = await apiPostJson<OrderApiResponse>("/api/payments/orders", { teamId });
      if (!res.ok || !res.data.order) {
        onFeedback?.({
          kind: "err",
          text: res.data.error?.message ?? "Unable to create payment order.",
        });
        setBusy(false);
        return;
      }

      const order = res.data.order;
      onOrderReady?.(order);

      if (order.mockMode || !order.keyId) {
        onFeedback?.({
          kind: "info",
          text: `Mock order ${order.razorpayOrderId} prepared. Live Checkout modal is disabled in mock mode.`,
        });
        setBusy(false);
        return;
      }

      const loaded = await loadRazorpayCheckoutScript();
      if (!loaded || !window.Razorpay) {
        onFeedback?.({
          kind: "err",
          text: "Could not load Razorpay Checkout. Check your internet connection or ad blocker and retry.",
        });
        setBusy(false);
        return;
      }

      let settled = false;
      const rzp = new window.Razorpay({
        key: order.keyId,
        order_id: order.razorpayOrderId,
        amount: order.amountPaise,
        currency: order.currency,
        name: "NavaSrushti'27",
        description: `${eventName} — Team ${teamCode}`,
        prefill,
        notes: { teamCode },
        theme: { color: "#D4AF5A" },
        handler: () => {
          // Never trust browser callback as proof of payment — verify strictly on server.
          settled = true;
          void verifyAfterCheckout(order.razorpayOrderId);
        },
        modal: {
          escape: true,
          backdropclose: false,
          ondismiss: () => {
            if (settled) return;
            settled = true;
            onFeedback?.({
              kind: "info",
              text: "Payment cancelled. Your team is saved and you can resume payment anytime.",
            });
            setBusy(false);
          },
        },
      });

      rzp.on("payment.failed", (response) => {
        if (settled) return;
        settled = true;
        const reason = response.error?.description?.trim();
        onFeedback?.({
          kind: "err",
          text: reason
            ? `Payment failed: ${reason} You can retry anytime.`
            : "Payment failed. Your team is saved and you can retry anytime.",
        });
        setBusy(false);
      });

      rzp.open();
    } catch {
      onFeedback?.({
        kind: "err",
        text: "Network error while initializing payment. Please retry.",
      });
      setBusy(false);
    }
  }

  return (
    <button
      type="button"
      disabled={busy || disabled}
      onClick={() => void handleClick()}
      className={className}
    >
      {busy ? "Processing..." : label}
    </button>
  );
}
