"use client";

import { useState } from "react";
import { User } from "lucide-react";
import {
  DEPARTMENT_HEADS,
  HOD_GUIDES,
  type OrganiserPerson,
} from "@/components/auth/register-organisers";

const PORTRAIT_POSITION_BY_ID: Record<string, string> = {
  finance: "object-[52%_14%]",
  documentation: "object-[52%_14%]",
  sponsorship: "object-[46%_16%]",
  volunteering: "object-[50%_14%]",
  "task-force": "object-[58%_18%]",
};

function PortraitMedia({
  person,
  iconSizeClass = "h-12 w-12",
  stripOnlyDesktop = false,
}: {
  person: OrganiserPerson;
  iconSizeClass?: string;
  stripOnlyDesktop?: boolean;
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const showImage = Boolean(person.hasPhoto) && !imgFailed;
  const containerClass = stripOnlyDesktop
    ? "h-full w-1/2"
    : "h-full w-full";

  if (showImage) {
    const objectPos = PORTRAIT_POSITION_BY_ID[person.id] ?? "object-top";
    return (
      <div className={containerClass}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={person.photoSrc}
          alt={`${person.name} — ${person.title}`}
          onError={() => setImgFailed(true)}
          className={`h-full w-full object-cover ${objectPos} brightness-100`}
        />
      </div>
    );
  }

  return (
    <div
      aria-label={`${person.title} photo frame`}
      className={`${containerClass} flex flex-col items-center justify-center bg-[radial-gradient(circle_at_50%_38%,rgba(212,175,90,0.08),#0B0B0A_65%,#000000_100%)] px-2 pb-12`}
    >
      <div className="flex aspect-square w-7 items-center justify-center rounded-full border border-dashed border-[var(--border-gold)] bg-black/80 text-[var(--gold)]/75 sm:w-12 lg:w-14">
        <User className={iconSizeClass} strokeWidth={1.3} aria-hidden="true" />
      </div>
    </div>
  );
}

/**
 * 1. HODs Section — 3 equal 9:16 portrait cards side by side, no overlap.
 */
export function HodsSection() {
  return (
    <section
      id="hods"
      className="scroll-mt-20 border-b border-[var(--border-subtle)] px-4 py-16 sm:px-8 sm:py-20"
    >
      <div className="mx-auto max-w-6xl">
        <div className="max-w-2xl">
          <p className="text-xs font-semibold uppercase tracking-[0.22em] text-[var(--mustard-text)]">
            Department Leadership
          </p>
          <h2 className="font-brand mt-2 text-3xl font-semibold text-[var(--gold)] sm:text-4xl">
            Guided by our HODs
          </h2>
        </div>

        <div className="mt-8 grid grid-cols-3 gap-2.5 sm:mt-10 sm:gap-6 lg:gap-8">
          {HOD_GUIDES.map((hod) => (
            <article
              key={hod.id}
              className="group relative aspect-[9/16] overflow-hidden rounded-sm border border-[var(--border-gold)] bg-[var(--bg-surface)] transition-transform duration-300 hover:-translate-y-1 hover:shadow-[0_0_24px_rgba(212,175,90,0.2)]"
            >
              <PortraitMedia person={hod} iconSizeClass="h-8 w-8 sm:h-11 sm:w-11" />
              <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black via-black/80 to-transparent px-2.5 pb-3 pt-12 sm:px-5 sm:pb-5 sm:pt-16">
                <h3 className="text-xs font-bold leading-tight text-white sm:text-lg">
                  {hod.name}
                </h3>
                <p className="mt-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--gold)] sm:text-xs">
                  {hod.title}
                </p>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

/**
 * 2. Organising Team — Book-stack row on desktop (>=1200px: 9 cards 219x390px,
 * 110px visible per overlapped card, last card full 219px), no-overlap grid below 1200px.
 */
export function OrganisersBookStack() {
  return (
    <section id="organisers" className="scroll-mt-20 px-4 py-16 sm:px-8 sm:py-20">
      <div className="mx-auto max-w-6xl">
        <div className="max-w-2xl">
          <p className="text-xs font-semibold uppercase tracking-[0.22em] text-[var(--teal-text)]">
            Organising Team
          </p>
          <h2 className="font-brand mt-2 text-3xl font-semibold text-[var(--gold)] sm:text-4xl">
            Meet the Heads Behind NavaSrushti&apos;27
          </h2>
          <p className="mt-2 text-sm text-[var(--text-secondary)]">
            Organised by CSE, Cyber Security &amp; IT, SNIST Hyderabad
          </p>
        </div>

        <div className="mt-10 flex w-full flex-nowrap items-stretch">
          {DEPARTMENT_HEADS.map((head, idx) => {
            const isLast = idx === DEPARTMENT_HEADS.length - 1;
            return (
              <article
                key={head.id}
                style={{ zIndex: idx + 1 }}
                className={[
                  "group relative h-[180px] w-[20%] shrink-0 overflow-hidden rounded-sm border border-[var(--border-gold)] bg-[var(--bg-surface)] shadow-[-6px_0_16px_rgba(0,0,0,0.85)] transition-all duration-300 hover:-translate-y-2 hover:border-[var(--gold)] hover:shadow-[0_0_24px_rgba(212,175,90,0.28)] sm:h-auto sm:aspect-[9/16]",
                  idx > 0 ? "-ml-[10%]" : "",
                ].join(" ")}
              >
                <PortraitMedia
                  person={head}
                  iconSizeClass="h-4 w-4 sm:h-8 sm:w-8"
                  stripOnlyDesktop={!isLast}
                />

                <div
                  className={`pointer-events-none absolute bottom-0 left-0 bg-gradient-to-t from-black via-black/90 to-transparent px-1 pb-1.5 pt-10 sm:px-2 sm:pb-3 sm:pt-16 ${
                    isLast ? "w-full" : "w-1/2"
                  }`}
                >
                  <h3 className="break-words text-[7.5px] font-bold leading-tight text-white sm:text-[10px] lg:text-sm">
                    {head.name}
                  </h3>
                  <p className="mt-0.5 break-words text-[5px] font-semibold uppercase leading-tight tracking-tight text-[var(--gold)] sm:mt-1 sm:text-[6.5px] sm:tracking-[0.02em] lg:text-[8.5px]">
                    {head.title}
                  </p>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
