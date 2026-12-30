"use client";

import { useCallback, useEffect, useState } from "react";
import { Download, RefreshCw, Search } from "lucide-react";
import { formatIst } from "@/lib/time";

type LiveResource = "submissions" | "checkins" | "coupons";

interface LiveRow {
  id: string;
  teamId: string;
  teamCode: string;
  teamName: string;
  eventName: string;
  type?: string;
  version?: number;
  title?: string;
  url?: string | null;
  fileName?: string | null;
  reviewStatus?: string;
  memberName?: string;
  memberEmail?: string;
  isLead?: boolean;
  mealName?: string;
  createdAt?: string;
  checkedInAt?: string;
  redeemedAt?: string;
}

const PAGE_SIZE = 25;

export function LiveEventsPanel({
  onSelectTeam,
}: {
  onSelectTeam: (teamId: string) => void;
}) {
  const [resource, setResource] = useState<LiveResource>("submissions");
  const [eventSlug, setEventSlug] = useState<"" | "hackathon" | "ideathon">("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const [rows, setRows] = useState<LiveRow[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        resource,
        limit: String(PAGE_SIZE),
        offset: String(page * PAGE_SIZE),
      });
      if (eventSlug) params.set("eventSlug", eventSlug);
      if (search.trim()) params.set("q", search.trim());

      const res = await fetch(`/api/admin/live?${params.toString()}`, {
        credentials: "same-origin",
        cache: "no-store",
      });
      const j = (await res.json().catch(() => ({}))) as {
        rows?: LiveRow[];
        total?: number;
        error?: { message?: string };
      };
      if (!res.ok) {
        setError(j.error?.message ?? "Failed to load live event records.");
        setRows([]);
        return;
      }
      setRows(j.rows ?? []);
      setTotal(j.total ?? 0);
    } catch {
      setError("Network error while loading live event records.");
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [resource, eventSlug, search, page]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {(
            [
              ["submissions", "Submissions"],
              ["checkins", "Check-ins"],
              ["coupons", "Food Coupons"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => {
                setResource(key);
                setPage(0);
              }}
              className={`rounded-sm border px-3.5 py-2 text-xs font-semibold ${
                resource === key
                  ? "border-[var(--gold)] bg-[#D4AF5A]/15 text-[var(--gold-bright)]"
                  : "border-[var(--border-default)] text-[var(--text-secondary)] hover:border-[var(--gold)]"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <span className="inline-flex overflow-hidden rounded-sm border border-[var(--border-default)] text-xs">
          <a
            href={`/api/admin/exports/${resource}?format=csv`}
            className="inline-flex items-center gap-1 px-3 py-2 hover:bg-[var(--bg-hover)]"
          >
            <Download className="h-3.5 w-3.5 text-[var(--gold)]" />
            {resource}.csv
          </a>
          <a
            href={`/api/admin/exports/${resource}?format=xlsx`}
            className="border-l border-[var(--border-default)] px-3 py-2 text-[var(--teal-text)] hover:bg-[var(--bg-hover)]"
          >
            .xlsx
          </a>
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[var(--text-muted)]" />
          <input
            type="search"
            aria-label="Filter by team code or name"
            placeholder="Filter by team code or team name..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(0);
            }}
            className="w-full rounded-sm border border-[var(--border-default)] bg-black py-2 pl-9 pr-3 text-sm"
          />
        </div>
        <select
          aria-label="Filter by event"
          value={eventSlug}
          onChange={(e) => {
            setEventSlug(e.target.value as "" | "hackathon" | "ideathon");
            setPage(0);
          }}
          className="rounded-sm border border-[var(--border-default)] bg-black px-3 py-2 text-sm"
        >
          <option value="">All Events</option>
          <option value="hackathon">Hackathon</option>
          <option value="ideathon">Ideathon</option>
        </select>
      </div>

      {loading && (
        <div className="rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-8 text-center text-sm text-[var(--text-muted)]">
          Loading {resource}...
        </div>
      )}

      {!loading && error && (
        <div className="rounded-sm border border-[var(--maroon)] bg-[#7A2E3A]/15 p-6 text-sm text-[var(--maroon-text)]">
          <p>{error}</p>
          <button
            type="button"
            onClick={() => void loadData()}
            className="mt-3 inline-flex items-center gap-1.5 rounded-sm border border-[var(--border-default)] px-3 py-1.5 text-xs text-[var(--text-primary)] hover:border-[var(--gold)]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Retry
          </button>
        </div>
      )}

      {!loading && !error && rows.length === 0 && (
        <div className="rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-8 text-center text-sm text-[var(--text-muted)]">
          No {resource} found.
        </div>
      )}

      {!loading && !error && rows.length > 0 && (
        <div className="overflow-x-auto rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[var(--border-subtle)] uppercase tracking-wider text-[var(--text-muted)]">
              <tr>
                <th scope="col" className="p-3">Team</th>
                <th scope="col" className="p-3">Event</th>
                {resource === "submissions" && (
                  <>
                    <th scope="col" className="p-3">Submission</th>
                    <th scope="col" className="p-3">Status</th>
                  </>
                )}
                {resource === "checkins" && <th scope="col" className="p-3">Member</th>}
                {resource === "coupons" && (
                  <>
                    <th scope="col" className="p-3">Member</th>
                    <th scope="col" className="p-3">Meal</th>
                  </>
                )}
                <th scope="col" className="p-3">Time (IST)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className="p-3">
                    <button
                      type="button"
                      onClick={() => onSelectTeam(r.teamId)}
                      className="font-mono text-[var(--gold)] hover:underline"
                    >
                      {r.teamCode}
                    </button>{" "}
                    — {r.teamName}
                  </td>
                  <td className="p-3">{r.eventName}</td>
                  {resource === "submissions" && (
                    <>
                      <td className="p-3">
                        {r.type} v{r.version}: {r.title}
                      </td>
                      <td className="p-3">{r.reviewStatus}</td>
                    </>
                  )}
                  {resource === "checkins" && (
                    <td className="p-3">
                      {r.memberName} {r.isLead ? "(Lead)" : ""}
                    </td>
                  )}
                  {resource === "coupons" && (
                    <>
                      <td className="p-3">
                        {r.memberName} {r.isLead ? "(Lead)" : ""}
                      </td>
                      <td className="p-3 text-[var(--gold)]">{r.mealName}</td>
                    </>
                  )}
                  <td className="p-3 font-mono">
                    {formatIst(new Date(r.createdAt ?? r.checkedInAt ?? r.redeemedAt ?? Date.now()))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-[var(--text-secondary)]">
        <span>
          Total: <strong>{total}</strong> &middot; Page {page + 1} of {totalPages}
        </span>
        <div className="flex gap-2">
          <button
            type="button"
            disabled={page === 0 || loading}
            onClick={() => setPage((p) => Math.max(0, p - 1))}
            className="rounded-sm border border-[var(--border-default)] px-3 py-1.5 hover:border-[var(--gold)] disabled:opacity-40"
          >
            Previous
          </button>
          <button
            type="button"
            disabled={page + 1 >= totalPages || loading}
            onClick={() => setPage((p) => p + 1)}
            className="rounded-sm border border-[var(--border-default)] px-3 py-1.5 hover:border-[var(--gold)] disabled:opacity-40"
          >
            Next
          </button>
        </div>
      </div>
    </div>
  );
}
