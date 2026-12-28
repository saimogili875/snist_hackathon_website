"use client";

let cachedCsrfToken: string | null = null;

export async function getCsrfToken(): Promise<string> {
  if (cachedCsrfToken) return cachedCsrfToken;
  const res = await fetch("/api/csrf", { method: "GET", credentials: "same-origin", cache: "no-store" });
  if (!res.ok) {
    throw new Error("Could not initialize security token. Please refresh.");
  }
  const data = (await res.json()) as { csrfToken: string };
  cachedCsrfToken = data.csrfToken;
  return data.csrfToken;
}

export async function apiPostJson<T>(url: string, body: unknown): Promise<{ ok: boolean; status: number; data: T }> {
  const csrfToken = await getCsrfToken();
  const res = await fetch(url, {
    method: "POST",
    credentials: "same-origin",
    headers: {
      "Content-Type": "application/json",
      "x-csrf-token": csrfToken,
    },
    body: JSON.stringify(body),
  });

  // If CSRF rotated/expired once, clear cache so next retry fetches a fresh token.
  if (res.status === 403) {
    cachedCsrfToken = null;
  }

  const data = (await res.json().catch(() => ({}))) as T;
  return { ok: res.ok, status: res.status, data };
}
