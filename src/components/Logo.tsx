/** A sheet of paper with its corner folded, carrying the A. The same drawing is in public/icon.svg. */
export function Logo({ className }: { className: string }) {
  return (
    <svg viewBox="0 0 28 28" className={className} aria-hidden="true">
      <path className="fill-sky" d="M0 0h20l8 8v20H0z" />
      <path className="fill-white" d="m20 0 8 8h-8z" />
      <path className="fill-navy" d="m5 23 8-16h2l8 16h-4.6L14 13.6 9.6 23z" />
    </svg>
  );
}
