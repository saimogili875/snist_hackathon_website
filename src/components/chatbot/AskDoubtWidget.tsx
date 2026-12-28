"use client";

import { useState } from "react";
import { Send } from "lucide-react";
import { apiPostJson } from "@/lib/client-csrf";

export function AskDoubtWidget({ enabled }: { enabled: boolean }) {
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!enabled) {
    return (
      <p className="mt-3 text-xs text-[var(--text-muted)]">
        Automated Q&amp;A is currently paused. Use the helpline number or email above.
      </p>
    );
  }

  async function ask(e: React.FormEvent) {
    e.preventDefault();
    if (!question.trim()) return;
    setBusy(true);
    setAnswer(null);
    try {
      const res = await apiPostJson<{ answer?: string; error?: { message?: string } }>(
        "/api/chatbot",
        { message: question },
      );
      setAnswer(
        res.ok
          ? (res.data.answer ?? "Call 9441714975 or email navasrushti@sreenidhi.edu.in.")
          : (res.data.error?.message ?? "Unable to answer right now. Call 9441714975."),
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-4 rounded-sm border border-[var(--border-subtle)] bg-black p-4">
      <form onSubmit={(e) => void ask(e)} className="flex flex-wrap gap-2">
        <label htmlFor="ask-doubt-input" className="visually-hidden">
          Ask a question about NavaSrushti&apos;27
        </label>
        <input
          id="ask-doubt-input"
          type="text"
          maxLength={500}
          placeholder="Ask about dates, schedule, rules, or tracks..."
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          className="min-w-[200px] flex-1 rounded-sm border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--text-primary)]"
        />
        <button
          type="submit"
          disabled={busy || !question.trim()}
          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-sm bg-[var(--gold)] px-4 text-xs font-semibold text-black hover:bg-[var(--gold-bright)] disabled:opacity-50"
        >
          <Send className="h-3.5 w-3.5" aria-hidden="true" />
          {busy ? "Asking..." : "Ask"}
        </button>
      </form>
      {answer && (
        <p aria-live="polite" className="mt-3 text-sm leading-relaxed text-[var(--text-secondary)]">
          {answer}
        </p>
      )}
    </div>
  );
}
