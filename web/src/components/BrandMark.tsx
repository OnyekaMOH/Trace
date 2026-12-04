// TraceStock mark, "Piece released": a solid block with one piece released from its top corner.
// Decorative in most places (the name sits beside it), so it is hidden from screen readers by default.
// Matches web/public/favicon.svg.
export function BrandMark({ className, decorative = true }: { className?: string; decorative?: boolean }) {
  return (
    <svg
      viewBox="0 0 32 32"
      className={className}
      aria-hidden={decorative ? "true" : undefined}
      role={decorative ? undefined : "img"}
      aria-label={decorative ? undefined : "TraceStock"}
      focusable="false"
    >
      <rect width="32" height="32" rx="7" fill="#0f766e" />
      <rect x="5" y="12" width="15" height="15" rx="3" fill="#ffffff" />
      <rect x="23" y="3.5" width="6" height="6" rx="1.6" fill="#ffffff" />
    </svg>
  );
}
