"use client";

import { useCallback, useEffect, useState } from "react";
import { Eye, Plus, RefreshCw, Send } from "lucide-react";
import { apiPostJson } from "@/lib/client-csrf";
import { formatIst } from "@/lib/time";

type AudienceKey =
  | "ALL"
  | "SAVED_UNPAID"
  | "PAYMENT_PENDING"
  | "PAID"
  | "HACKATHON"
  | "IDEATHON"
  | "SINGLE_TEAM";

interface TemplateRow {
  id: string;
  name: string;
  channel: "EMAIL" | "WHATSAPP";
  providerTemplateName: string | null;
  providerTemplateLang: string;
  subject: string | null;
  bodyTemplate: string;
  variablesJson: string[];
  isActive: boolean;
}

interface DeliveryRow {
  id: string;
  channel: string;
  purpose: string;
  recipientMasked: string;
  templateName: string;
  status: string;
  attempts: number;
  lastError: string | null;
  scheduledFor: string;
  sentAt: string | null;
  team: { code: string; name: string } | null;
}

interface TeamOption {
  id: string;
  code: string;
  name: string;
  eventSlug: string;
  status: string;
}

interface PreviewResult {
  recipientCount: number;
  channels: string[];
  templateName: string;
  previewSubject: string | null;
  previewBody: string;
}

export function NotificationsPanel({
  onFeedback,
}: {
  onFeedback: (fb: { kind: "ok" | "err"; text: string }) => void;
}) {
  const [templates, setTemplates] = useState<TemplateRow[]>([]);
  const [deliveries, setDeliveries] = useState<DeliveryRow[]>([]);
  const [teamOptions, setTeamOptions] = useState<TeamOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [campaignName, setCampaignName] = useState("NavaSrushti'27 Update");
  const [audience, setAudience] = useState<AudienceKey>("SAVED_UNPAID");
  const [selectedTeamId, setSelectedTeamId] = useState("");
  const [channel, setChannel] = useState<"EMAIL" | "WHATSAPP" | "BOTH">("EMAIL");
  const [templateId, setTemplateId] = useState("");

  const [preview, setPreview] = useState<PreviewResult | null>(null);
  const [previewBusy, setPreviewBusy] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [sendBusy, setSendBusy] = useState(false);

  const [showTemplateEditor, setShowTemplateEditor] = useState(false);
  const [tplName, setTplName] = useState("");
  const [tplChannel, setTplChannel] = useState<"EMAIL" | "WHATSAPP">("EMAIL");
  const [tplSubject, setTplSubject] = useState("");
  const [tplBody, setTplBody] = useState(
    "Hi {{leadName}}, update for {{teamName}} ({{teamCode}}) in {{eventName}}.",
  );
  const [tplBusy, setTplBusy] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [tplRes, delRes, teamsRes] = await Promise.all([
        fetch("/api/admin/notifications/templates", { credentials: "same-origin", cache: "no-store" }),
        fetch("/api/admin/notifications/deliveries", { credentials: "same-origin", cache: "no-store" }),
        fetch("/api/admin/teams?limit=200", { credentials: "same-origin", cache: "no-store" }),
      ]);
      if (!tplRes.ok || !delRes.ok) {
        setError("Failed to load notification templates or deliveries.");
        return;
      }
      const tplJson = (await tplRes.json()) as { templates: TemplateRow[] };
      const delJson = (await delRes.json()) as { deliveries: DeliveryRow[] };
      setTemplates(tplJson.templates);
      setDeliveries(delJson.deliveries);
      if (tplJson.templates[0] && !templateId) {
        setTemplateId(tplJson.templates[0].id);
      }
      if (teamsRes.ok) {
        const tJson = (await teamsRes.json()) as { rows: TeamOption[] };
        setTeamOptions(tJson.rows);
        if (tJson.rows[0] && !selectedTeamId) {
          setSelectedTeamId(tJson.rows[0].id);
        }
      }
    } catch {
      setError("Network error while loading notifications.");
    } finally {
      setLoading(false);
    }
  }, [templateId, selectedTeamId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  function buildFilter() {
    switch (audience) {
      case "SAVED_UNPAID":
        return { statuses: ["INCOMPLETE", "PAYMENT_PENDING"] };
      case "PAYMENT_PENDING":
        return { statuses: ["PAYMENT_PENDING"] };
      case "PAID":
        return { statuses: ["PAID"] };
      case "HACKATHON":
        return { eventSlug: "hackathon" as const };
      case "IDEATHON":
        return { eventSlug: "ideathon" as const };
      case "SINGLE_TEAM":
        return selectedTeamId ? { teamIds: [selectedTeamId] } : {};
      case "ALL":
      default:
        return {};
    }
  }

  async function handlePreview() {
    if (!templateId) {
      onFeedback({ kind: "err", text: "Select or create a message template first." });
      return;
    }
    if (audience === "SINGLE_TEAM" && !selectedTeamId) {
      onFeedback({ kind: "err", text: "Select a team for Single Team audience." });
      return;
    }
    setPreviewBusy(true);
    try {
      const res = await apiPostJson<PreviewResult & { error?: { message?: string } }>(
        "/api/admin/notifications/preview",
        {
          templateId,
          channel,
          filter: buildFilter(),
        },
      );
      if (!res.ok) {
        onFeedback({ kind: "err", text: res.data.error?.message ?? "Preview failed." });
        return;
      }
      setPreview(res.data);
    } finally {
      setPreviewBusy(false);
    }
  }

  async function handleConfirmSend() {
    if (!templateId || !preview) return;
    setSendBusy(true);
    try {
      const res = await apiPostJson<{
        recipientCount?: number;
        queuedDeliveries?: number;
        error?: { message?: string };
      }>("/api/admin/notifications/campaigns", {
        name: campaignName.trim() || "Admin Campaign",
        templateId,
        channel,
        filter: buildFilter(),
        confirmed: true,
      });
      if (!res.ok) {
        onFeedback({ kind: "err", text: res.data.error?.message ?? "Campaign send failed." });
        return;
      }
      onFeedback({
        kind: "ok",
        text: `Campaign queued for ${res.data.recipientCount ?? 0} teams (${res.data.queuedDeliveries ?? 0} deliveries, audit logged).`,
      });
      setConfirmOpen(false);
      setPreview(null);
      void loadData();
    } finally {
      setSendBusy(false);
    }
  }

  async function handleSaveTemplate(e: React.FormEvent) {
    e.preventDefault();
    setTplBusy(true);
    try {
      const res = await apiPostJson<{ template?: TemplateRow; error?: { message?: string } }>(
        "/api/admin/notifications/templates",
        {
          name: tplName.trim(),
          channel: tplChannel,
          subject: tplChannel === "EMAIL" ? tplSubject.trim() || null : null,
          bodyTemplate: tplBody.trim(),
          variablesJson: ["leadName", "teamName", "teamCode", "eventName", "paymentUrl"],
          isActive: true,
        },
      );
      if (!res.ok || !res.data.template) {
        onFeedback({ kind: "err", text: res.data.error?.message ?? "Could not save template." });
        return;
      }
      onFeedback({ kind: "ok", text: `Saved template "${res.data.template.name}" (audit logged).` });
      setTemplateId(res.data.template.id);
      setShowTemplateEditor(false);
      setTplName("");
      setTplSubject("");
      void loadData();
    } finally {
      setTplBusy(false);
    }
  }

  const selectedTemplate = templates.find((t) => t.id === templateId);

  if (loading) {
    return (
      <div className="rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-8 text-center text-sm text-[var(--text-muted)]">
        Loading notifications &amp; templates...
      </div>
    );
  }

  if (error) {
    return (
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
    );
  }

  return (
    <div className="space-y-6">
      {/* Campaign Composer */}
      <section className="rounded-sm border border-[var(--border-gold)] bg-[var(--bg-surface)] p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-brand text-2xl font-semibold text-[var(--gold)]">
              Send Campaign / Notification
            </h2>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              Payment reminder templates automatically exclude PAID teams and stop after payment.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              if (selectedTemplate && !showTemplateEditor) {
                setTplName(selectedTemplate.name);
                setTplChannel(selectedTemplate.channel);
                setTplSubject(selectedTemplate.subject ?? "");
                setTplBody(selectedTemplate.bodyTemplate);
              }
              setShowTemplateEditor((v) => !v);
            }}
            className="inline-flex items-center gap-1.5 rounded-sm border border-[var(--border-default)] px-3 py-1.5 text-xs hover:border-[var(--gold)]"
          >
            <Plus className="h-3.5 w-3.5 text-[var(--gold)]" />
            {showTemplateEditor ? "Close Template Editor" : "New / Edit Template"}
          </button>
        </div>

        {showTemplateEditor && (
          <form onSubmit={(e) => void handleSaveTemplate(e)} className="mt-4 space-y-3 rounded-sm border border-[var(--border-subtle)] bg-black p-4 text-xs">
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label htmlFor="tpl-name" className="block text-[var(--text-secondary)]">Template Name</label>
                <input
                  id="tpl-name"
                  required
                  placeholder="event_update_email"
                  value={tplName}
                  onChange={(e) => setTplName(e.target.value)}
                  className="mt-1 w-full rounded-sm border border-[var(--border-default)] bg-[var(--bg-surface)] px-2.5 py-1.5"
                />
              </div>
              <div>
                <label htmlFor="tpl-channel" className="block text-[var(--text-secondary)]">Channel</label>
                <select
                  id="tpl-channel"
                  value={tplChannel}
                  onChange={(e) => setTplChannel(e.target.value as "EMAIL" | "WHATSAPP")}
                  className="mt-1 w-full rounded-sm border border-[var(--border-default)] bg-[var(--bg-surface)] px-2.5 py-1.5"
                >
                  <option value="EMAIL">EMAIL</option>
                  <option value="WHATSAPP">WHATSAPP</option>
                </select>
              </div>
              {tplChannel === "EMAIL" && (
                <div>
                  <label htmlFor="tpl-subject" className="block text-[var(--text-secondary)]">Email Subject</label>
                  <input
                    id="tpl-subject"
                    placeholder="NavaSrushti'27 — {{teamCode}}"
                    value={tplSubject}
                    onChange={(e) => setTplSubject(e.target.value)}
                    className="mt-1 w-full rounded-sm border border-[var(--border-default)] bg-[var(--bg-surface)] px-2.5 py-1.5"
                  />
                </div>
              )}
            </div>
            <div>
              <label htmlFor="tpl-body" className="block text-[var(--text-secondary)]">
                Body Template (variables: {"{{leadName}}"}, {"{{teamName}}"}, {"{{teamCode}}"}, {"{{eventName}}"}, {"{{paymentUrl}}"})
              </label>
              <textarea
                id="tpl-body"
                required
                rows={3}
                value={tplBody}
                onChange={(e) => setTplBody(e.target.value)}
                className="mt-1 w-full rounded-sm border border-[var(--border-default)] bg-[var(--bg-surface)] px-2.5 py-1.5"
              />
            </div>
            <button
              type="submit"
              disabled={tplBusy}
              className="rounded-sm bg-[var(--gold)] px-4 py-1.5 font-semibold text-black hover:bg-[var(--gold-bright)] disabled:opacity-50"
            >
              {tplBusy ? "Saving..." : "Save Template"}
            </button>
          </form>
        )}

        <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4 text-xs">
          <div>
            <label htmlFor="camp-name" className="block text-[var(--text-secondary)]">Campaign Name</label>
            <input
              id="camp-name"
              value={campaignName}
              onChange={(e) => setCampaignName(e.target.value)}
              className="mt-1 w-full rounded-sm border border-[var(--border-default)] bg-black px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor="camp-audience" className="block text-[var(--text-secondary)]">Audience</label>
            <select
              id="camp-audience"
              value={audience}
              onChange={(e) => {
                setAudience(e.target.value as AudienceKey);
                setPreview(null);
              }}
              className="mt-1 w-full rounded-sm border border-[var(--border-default)] bg-black px-3 py-2 text-sm"
            >
              <option value="ALL">All Teams</option>
              <option value="SAVED_UNPAID">Saved &amp; Unpaid</option>
              <option value="PAYMENT_PENDING">Payment Pending</option>
              <option value="PAID">Paid Teams</option>
              <option value="HACKATHON">Hackathon Only</option>
              <option value="IDEATHON">Ideathon Only</option>
              <option value="SINGLE_TEAM">One Selected Team</option>
            </select>
          </div>
          <div>
            <label htmlFor="camp-channel" className="block text-[var(--text-secondary)]">Channel</label>
            <select
              id="camp-channel"
              value={channel}
              onChange={(e) => {
                setChannel(e.target.value as "EMAIL" | "WHATSAPP" | "BOTH");
                setPreview(null);
              }}
              className="mt-1 w-full rounded-sm border border-[var(--border-default)] bg-black px-3 py-2 text-sm"
            >
              <option value="EMAIL">Email</option>
              <option value="WHATSAPP">WhatsApp</option>
              <option value="BOTH">Email &amp; WhatsApp</option>
            </select>
          </div>
          <div>
            <label htmlFor="camp-template" className="block text-[var(--text-secondary)]">Template</label>
            <select
              id="camp-template"
              value={templateId}
              onChange={(e) => {
                setTemplateId(e.target.value);
                setPreview(null);
              }}
              className="mt-1 w-full rounded-sm border border-[var(--border-default)] bg-black px-3 py-2 text-sm"
            >
              {templates.length === 0 && <option value="">No templates yet</option>}
              {templates.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} ({t.channel})
                </option>
              ))}
            </select>
          </div>
        </div>

        {audience === "SINGLE_TEAM" && (
          <div className="mt-3 text-xs">
            <label htmlFor="camp-single-team" className="block text-[var(--text-secondary)]">Select Team</label>
            <select
              id="camp-single-team"
              value={selectedTeamId}
              onChange={(e) => {
                setSelectedTeamId(e.target.value);
                setPreview(null);
              }}
              className="mt-1 w-full max-w-md rounded-sm border border-[var(--border-default)] bg-black px-3 py-2 text-sm"
            >
              {teamOptions.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.code} — {t.name} ({t.status})
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={previewBusy || !templateId}
            onClick={() => void handlePreview()}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-sm border border-[var(--border-gold)] px-4 text-xs font-semibold text-[var(--gold)] hover:bg-[#D4AF5A]/15 disabled:opacity-50"
          >
            <Eye className="h-3.5 w-3.5" />
            {previewBusy ? "Loading Preview..." : "Preview Message"}
          </button>

          {preview && (
            <button
              type="button"
              disabled={preview.recipientCount === 0}
              onClick={() => setConfirmOpen(true)}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-sm bg-[var(--gold)] px-4 text-xs font-semibold text-black hover:bg-[var(--gold-bright)] disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" />
              Send Campaign ({preview.recipientCount} teams)
            </button>
          )}
        </div>

        {preview && (
          <div className="mt-4 rounded-sm border border-[var(--border-subtle)] bg-black p-4 text-xs">
            <p className="text-[var(--gold-bright)]">
              Audience Preview: <strong>{preview.recipientCount}</strong> team(s) &middot; Channels:{" "}
              <strong>{preview.channels.join(", ")}</strong>
            </p>
            {preview.previewSubject && (
              <p className="mt-2 text-[var(--text-primary)]">
                <strong>Subject:</strong> {preview.previewSubject}
              </p>
            )}
            <pre className="mt-2 whitespace-pre-wrap font-sans text-[var(--text-secondary)]">
              {preview.previewBody}
            </pre>
          </div>
        )}
      </section>

      {/* Delivery History */}
      <section className="overflow-x-auto rounded-sm border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
        <div className="border-b border-[var(--border-subtle)] px-4 py-3">
          <h3 className="font-brand text-lg font-semibold text-[var(--gold)]">
            Delivery History ({deliveries.length})
          </h3>
        </div>
        {deliveries.length === 0 ? (
          <p className="p-6 text-center text-sm text-[var(--text-muted)]">No notifications sent yet.</p>
        ) : (
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[var(--border-subtle)] uppercase tracking-wider text-[var(--text-muted)]">
              <tr>
                <th scope="col" className="p-3">Team</th>
                <th scope="col" className="p-3">Channel</th>
                <th scope="col" className="p-3">Recipient</th>
                <th scope="col" className="p-3">Template / Purpose</th>
                <th scope="col" className="p-3">Status</th>
                <th scope="col" className="p-3">Time (IST)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {deliveries.map((d) => {
                const isOk = d.status === "SENT" || d.status === "DELIVERED" || d.status === "READ";
                const isFail = d.status === "FAILED" || d.status === "DEAD_LETTER";
                return (
                  <tr key={d.id}>
                    <td className="p-3 font-mono">{d.team ? `${d.team.code} — ${d.team.name}` : "—"}</td>
                    <td className="p-3">{d.channel}</td>
                    <td className="p-3 font-mono">{d.recipientMasked}</td>
                    <td className="p-3">{d.templateName} ({d.purpose})</td>
                    <td className="p-3">
                      <span
                        className={
                          isOk
                            ? "text-[var(--emerald-text)]"
                            : isFail
                              ? "text-[var(--maroon-text)]"
                              : "text-[var(--mustard-text)]"
                        }
                      >
                        {d.status}
                      </span>
                      {d.lastError ? <span className="block text-[10px] text-[var(--text-muted)]">{d.lastError}</span> : null}
                    </td>
                    <td className="p-3 font-mono">
                      {formatIst(new Date(d.sentAt ?? d.scheduledFor))}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>

      {confirmOpen && preview && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-campaign-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
        >
          <div className="w-full max-w-md rounded-sm border border-[var(--border-gold)] bg-[var(--bg-surface)] p-6">
            <h2 id="confirm-campaign-title" className="font-brand text-2xl font-semibold text-[var(--gold)]">
              Confirm Campaign Send
            </h2>
            <p className="mt-2 text-sm text-[var(--text-secondary)]">
              Queue <strong>{preview.templateName}</strong> via{" "}
              <strong className="text-[var(--text-primary)]">{preview.channels.join(" & ")}</strong> to{" "}
              <strong className="text-[var(--gold-bright)]">{preview.recipientCount}</strong> team(s)?
              This action is recorded in the audit log.
            </p>
            <div className="mt-5 flex justify-end gap-3">
              <button
                type="button"
                disabled={sendBusy}
                onClick={() => setConfirmOpen(false)}
                className="min-h-[38px] rounded-sm border border-[var(--border-default)] px-4 text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={sendBusy}
                onClick={() => void handleConfirmSend()}
                className="min-h-[38px] rounded-sm bg-[var(--gold)] px-4 text-xs font-semibold text-black hover:bg-[var(--gold-bright)] disabled:opacity-50"
              >
                {sendBusy ? "Queueing..." : "Confirm & Send"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
