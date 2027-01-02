"use client";

let cachedCsrfToken: string | null = null;

export async function getCsrfToken(forceRefresh = false): Promise<string> {
  if (cachedCsrfToken && !forceRefresh) return cachedCsrfToken;
  const res = await fetch("/api/csrf", {
    method: "GET",
    credentials: "same-origin",
    cache: "no-store",
  });
  if (!res.ok) {
    throw new Error("Could not initialize security token. Please refresh the page.");
  }
  const data = (await res.json()) as { csrfToken: string };
  cachedCsrfToken = data.csrfToken;
  return data.csrfToken;
}

export async function apiPostJson<T>(
  url: string,
  body: unknown,
): Promise<{ ok: boolean; status: number; data: T }> {
  const send = async (csrfToken: string) =>
    fetch(url, {
      method: "POST",
      credentials: "same-origin",
      headers: {
        "Content-Type": "application/json",
        "x-csrf-token": csrfToken,
      },
      body: JSON.stringify(body),
    });

  let csrfToken = await getCsrfToken();
  let res = await send(csrfToken);

  // If CSRF cookie rotated/expired, refresh once and retry automatically.
  if (res.status === 403) {
    const peek = (await res.clone().json().catch(() => ({}))) as {
      error?: { code?: string };
    };
    if (peek.error?.code === "CSRF_INVALID") {
      cachedCsrfToken = null;
      csrfToken = await getCsrfToken(true);
      res = await send(csrfToken);
    }
  }

  const data = (await res.json().catch(() => ({}))) as T;
  return { ok: res.ok, status: res.status, data };
}
