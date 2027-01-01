"use client";

import { useEffect, useRef, useState } from "react";
import { User } from "lucide-react";
import {
  DEPARTMENT_HEADS,
  HOD_GUIDES,
  type OrganiserPerson,
} from "@/components/auth/register-organisers";

function PortraitMedia({
  person,
  iconSizeClass = "h-12 w-12",
  isActive = true,
  isStacked = false,
}: {
  person: OrganiserPerson;
  iconSizeClass?: string;
  isActive?: boolean;
  isStacked?: boolean;
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const showImage = Boolean(person.hasPhoto) && !imgFailed;

  if (showImage) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={person.photoSrc}
        alt={`${person.name} — ${person.title}`}
        onError={() => setImgFailed(true)}
        className={`h-full w-full object-cover object-[50%_15%] brightness-100 transition-transform duration-300 ${
          isStacked && !isActive
            ? person.id === "task-force"
              ? "scale-[1.22] -translate-x-[20%]"
              : "scale-[1.18] -translate-x-[14%]"
            : "scale-100 translate-x-0"
        }`}
      />
    );
  }

  return (
    <div
      aria-label={`${person.title} photo frame`}
      className={`flex h-full w-full flex-col items-center justify-center bg-[radial-gradient(circle_at_50%_38%,rgba(212,175,90,0.08),#0B0B0A_65%,#000000_100%)] px-2 pb-12 transition-all duration-300 ${
        isStacked && !isActive ? "lg:pr-28" : ""
      }`}
    >
      <div className="flex aspect-square w-14 items-center justify-center rounded-full border border-dashed border-[var(--border-gold)] bg-black/80 text-[var(--gold)]/75 sm:w-16">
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
 * 2. Organising Team — 9:16 Book Pages overlapping stack with click/tap to expand.
 */
export function OrganisersBookStack() {
  const [activeId, setActiveId] = useState<string | null>("finance");
  const stackRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleOutsidePointerDown(event: PointerEvent) {
      if (stackRef.current && !stackRef.current.contains(event.target as Node)) {
        setActiveId(null);
      }
    }
    document.addEventListener("pointerdown", handleOutsidePointerDown);
    return () => document.removeEventListener("pointerdown", handleOutsidePointerDown);
  }, []);

  return (
    <section id="organisers" className="scroll-mt-20 px-5 py-20 sm:px-8">
      <div className="mx-auto max-w-6xl">
        <div className="flex flex-wrap items-end justify-between gap-4">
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
          <p className="text-xs text-[var(--text-muted)]">
            {activeId ? "Tap card again or outside to close" : "Click or tap any card to open"}
          </p>
        </div>

        <div
          ref={stackRef}
          className="mt-10 flex w-full snap-x snap-mandatory items-center overflow-x-auto px-2 py-6 lg:justify-center lg:overflow-visible lg:px-0"
        >
          {DEPARTMENT_HEADS.map((head, idx) => {
            const isActive = activeId === head.id;
            const activeIndex = activeId
              ? DEPARTMENT_HEADS.findIndex((h) => h.id === activeId)
              : -1;
            const isRightNeighborOfActive = activeIndex !== -1 && idx === activeIndex + 1;
            const isLast = idx === DEPARTMENT_HEADS.length - 1;

            return (
              <button
                key={head.id}
                type="button"
                aria-pressed={isActive}
                onClick={() => setActiveId((prev) => (prev === head.id ? null : head.id))}
                style={{ zIndex: isActive ? 40 : idx + 1 }}
                className={[
                  "group relative h-[350px] w-[197px] shrink-0 snap-center overflow-hidden rounded-sm bg-[var(--bg-surface)] text-left transition-all duration-300 ease-out focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--gold)] lg:h-[390px] lg:w-[219px]",
                  idx > 0
                    ? isActive
                      ? "-ml-10 sm:-ml-14 lg:-ml-14"
                      : isRightNeighborOfActive
                        ? "ml-2 lg:ml-3"
                        : "-ml-24 sm:-ml-28 lg:-ml-[109px]"
                    : "ml-0",
                  isActive
                    ? "-translate-y-2 scale-[1.03] border-2 border-[var(--gold)] shadow-[0_0_28px_rgba(212,175,90,0.35)]"
                    : "border border-[var(--border-gold)] shadow-[-8px_0_20px_rgba(0,0,0,0.85)] hover:-translate-y-1.5 hover:border-[var(--gold)] hover:shadow-[0_0_20px_rgba(212,175,90,0.22)]",
                ].join(" ")}
              >
                <PortraitMedia
                  person={head}
                  iconSizeClass="h-8 w-8"
                  isActive={isActive}
                  isStacked={!isLast}
                />

                <div
                  className={`pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black via-black/90 to-transparent px-3 pb-3.5 pt-20 ${
                    !isActive && !isLast ? "lg:pr-28" : ""
                  }`}
                >
                  <p className="truncate text-sm font-bold leading-snug text-white">
                    {head.name}
                  </p>
                  <p className="mt-0.5 line-clamp-2 text-[9px] font-semibold uppercase tracking-[0.1em] text-[var(--gold)]">
                    {head.title}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}
