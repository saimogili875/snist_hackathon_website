"use client";

import { useState } from "react";
import { User } from "lucide-react";
import {
  DEPARTMENT_HEADS,
  HOD_GUIDES,
  type OrganiserPerson,
} from "@/components/auth/register-organisers";

function PersonCard({ person }: { person: OrganiserPerson }) {
  const [imgFailed, setImgFailed] = useState(false);
  const showImage = Boolean(person.hasPhoto) && !imgFailed;

  return (
    <div className="group flex flex-col items-center rounded-sm border border-[var(--border-subtle)] bg-black px-2 py-3.5 text-center transition-transform duration-200 hover:scale-[1.03] hover:border-[var(--border-gold)] active:scale-[1.02]">
      <div className="relative aspect-square w-16 overflow-hidden rounded-full border-2 border-[var(--gold)] bg-[var(--bg-elevated)] p-1 sm:w-20">
        {showImage ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={person.photoSrc}
            alt={`${person.name} — ${person.title}`}
            onError={() => setImgFailed(true)}
            className="h-full w-full rounded-full object-cover object-center brightness-100"
          />
        ) : (
          <div
            aria-label={`${person.title} photo frame`}
            className="flex h-full w-full flex-col items-center justify-center rounded-full border border-dashed border-[var(--border-gold)] bg-black/70 text-[var(--gold)]/70"
          >
            <User className="h-6 w-6 sm:h-7 sm:w-7" strokeWidth={1.4} aria-hidden="true" />
          </div>
        )}
      </div>

      <p className="mt-2.5 line-clamp-2 text-xs font-bold leading-snug text-white sm:text-[13px]">
        {person.name}
      </p>
      <p className="mt-0.5 text-[10px] font-semibold uppercase tracking-[0.1em] text-[var(--gold)]">
        {person.title}
      </p>
    </div>
  );
}

export function OrganisersPhotoPanel() {
  return (
    <div
      aria-label="Organising heads and HODs"
      className="editorial-card rounded-sm border border-[var(--border-gold)] bg-[var(--bg-surface)] p-6 sm:p-8"
    >
      <div>
        <h2 className="font-brand text-2xl font-semibold text-[var(--gold)]">
          Meet the Heads Behind NavaSrushti&apos;27
        </h2>
        <p className="mt-1 text-xs text-[var(--text-secondary)]">
          Organised by CSE, Cyber Security &amp; IT, SNIST Hyderabad
        </p>
      </div>

      <div className="mt-5 grid grid-cols-3 gap-2.5 sm:gap-3">
        {DEPARTMENT_HEADS.map((head) => (
          <PersonCard key={head.id} person={head} />
        ))}
      </div>

      <div className="mt-6 border-t border-[var(--border-subtle)] pt-5">
        <h3 className="font-brand text-lg font-semibold text-[var(--gold-bright)]">
          Guided by our HODs
        </h3>
        <div className="mt-3 grid grid-cols-3 gap-2.5 sm:gap-3">
          {HOD_GUIDES.map((hod) => (
            <PersonCard key={hod.id} person={hod} />
          ))}
        </div>
      </div>
    </div>
  );
}
