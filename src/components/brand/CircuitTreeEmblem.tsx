interface CircuitTreeEmblemProps {
  className?: string;
  decorative?: boolean;
  variant?: "icon" | "full";
}

/**
 * Official NavaSrushti'27 circuit-tree emblem ("Where Ideas Take Root").
 */
export function CircuitTreeEmblem({
  className = "h-12 w-12",
  decorative = false,
  variant = "icon",
}: CircuitTreeEmblemProps) {
  const layoutClasses =
    variant === "full"
      ? "object-contain rounded-sm"
      : "object-cover object-top rounded-full border border-[var(--border-gold)]";

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src="/images/navasrushti-logo.jpg"
      alt={decorative ? "" : "NavaSrushti'27 official emblem"}
      aria-hidden={decorative ? true : undefined}
      className={`${layoutClasses} ${className}`}
    />
  );
}
