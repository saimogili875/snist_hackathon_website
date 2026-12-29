"use client";

import { CheckCircle2, Circle } from "lucide-react";

const PASSWORD_RULES = [
  {
    id: "length",
    label: "10–128 characters",
    test: (value: string) => value.length >= 10 && value.length <= 128,
  },
  {
    id: "upper",
    label: "1 uppercase",
    test: (value: string) => /[A-Z]/.test(value),
  },
  {
    id: "lower",
    label: "1 lowercase",
    test: (value: string) => /[a-z]/.test(value),
  },
  {
    id: "number",
    label: "1 number",
    test: (value: string) => /[0-9]/.test(value),
  },
  {
    id: "special",
    label: "1 special character",
    test: (value: string) => /[^A-Za-z0-9]/.test(value),
  },
] as const;

export function PasswordRulesChecklist({
  password,
  id,
}: {
  password: string;
  id?: string;
}) {
  return (
    <ul
      id={id}
      aria-live="polite"
      className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-xs sm:grid-cols-3"
    >
      {PASSWORD_RULES.map((rule) => {
        const met = rule.test(password);
        return (
          <li
            key={rule.id}
            className={`flex items-center gap-1.5 transition-colors ${
              met ? "text-[var(--emerald-text)] font-medium" : "text-[var(--text-muted)]"
            }`}
          >
            {met ? (
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            ) : (
              <Circle className="h-3.5 w-3.5 shrink-0 opacity-60" aria-hidden="true" />
            )}
            <span>{rule.label}</span>
          </li>
        );
      })}
    </ul>
  );
}
