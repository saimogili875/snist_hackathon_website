interface CircuitTreeEmblemProps {
  className?: string;
  decorative?: boolean;
}

/**
 * Placeholder circuit-tree emblem representing "Where Ideas Take Root"
 * until official sponsor/event artwork is supplied.
 */
export function CircuitTreeEmblem({ className = "h-12 w-12", decorative = false }: CircuitTreeEmblemProps) {
  return (
    <svg
      viewBox="0 0 120 120"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      role={decorative ? undefined : "img"}
      aria-hidden={decorative ? true : undefined}
      aria-label={decorative ? undefined : "NavaSrushti'27 circuit-tree emblem placeholder"}
    >
      {!decorative && <title>NavaSrushti&apos;27 circuit-tree emblem placeholder</title>}
      {/* Outer hairline medallion */}
      <circle cx="60" cy="60" r="55" stroke="#7D6530" strokeWidth="1.25" />
      <circle cx="60" cy="60" r="49" stroke="#3B3426" strokeWidth="0.75" strokeDasharray="3 3" />

      {/* Trunk */}
      <path d="M60 96V42" stroke="#D4AF5A" strokeWidth="2.5" strokeLinecap="round" />
      <path d="M56 80V58" stroke="#9C7C32" strokeWidth="1.25" strokeLinecap="round" />
      <path d="M64 80V58" stroke="#9C7C32" strokeWidth="1.25" strokeLinecap="round" />

      {/* Roots (circuit traces) */}
      <path d="M60 88L46 96H34" stroke="#D4AF5A" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M60 92L50 100H42" stroke="#9C7C32" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M60 88L74 96H86" stroke="#D4AF5A" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M60 92L70 100H78" stroke="#9C7C32" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />

      {/* Branches (circuit traces) */}
      <path d="M60 56L40 46V34" stroke="#D4AF5A" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M60 56L80 46V34" stroke="#D4AF5A" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M60 46L48 34V24" stroke="#D4AF5A" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M60 46L72 34V24" stroke="#D4AF5A" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M60 66L34 60L26 50" stroke="#9C7C32" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M60 66L86 60L94 50" stroke="#9C7C32" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />

      {/* Muted earthy canopy nodes */}
      <circle cx="60" cy="36" r="4" fill="#000000" stroke="#D4AF5A" strokeWidth="1.75" />
      <circle cx="48" cy="24" r="3.5" fill="#3B7A75" stroke="#D4AF5A" strokeWidth="1.25" />
      <circle cx="72" cy="24" r="3.5" fill="#3D6E52" stroke="#D4AF5A" strokeWidth="1.25" />
      <circle cx="40" cy="34" r="3.5" fill="#B58E38" stroke="#D4AF5A" strokeWidth="1.25" />
      <circle cx="80" cy="34" r="3.5" fill="#B86135" stroke="#D4AF5A" strokeWidth="1.25" />
      <circle cx="26" cy="50" r="3" fill="#7A2E3A" stroke="#D4AF5A" strokeWidth="1.2" />
      <circle cx="94" cy="50" r="3" fill="#3B7A75" stroke="#D4AF5A" strokeWidth="1.2" />

      {/* Root terminal nodes */}
      <circle cx="34" cy="96" r="2.2" fill="#D4AF5A" />
      <circle cx="86" cy="96" r="2.2" fill="#D4AF5A" />
      <circle cx="42" cy="100" r="1.8" fill="#9C7C32" />
      <circle cx="78" cy="100" r="1.8" fill="#9C7C32" />
    </svg>
  );
}
