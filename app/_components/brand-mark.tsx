interface BrandMarkProps {
  size?: number;
  className?: string;
}

/**
 * Inline-SVG recreation of the real logo's node/graph mark (see repo-root
 * logo.png) — stroke-based and `currentColor`-driven so one component covers
 * every size/color context (nav, hero, footer) without shipping a raster
 * asset into the render path.
 */
export function BrandMark({ size = 32, className }: BrandMarkProps) {
  return (
    <svg
      viewBox="0 0 100 100"
      width={size}
      height={size}
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth={7}
      strokeLinecap="round"
      aria-hidden="true"
    >
      <path d="M22 16 L78 64" />
      <path d="M78 16 L22 64" />
      <path d="M50 40 L50 78" />
      <circle cx="22" cy="16" r="7" fill="currentColor" stroke="none" />
      <circle cx="78" cy="16" r="7" fill="currentColor" stroke="none" />
      <circle cx="22" cy="64" r="7" fill="currentColor" stroke="none" />
      <circle cx="78" cy="64" r="7" fill="currentColor" stroke="none" />
      <circle cx="50" cy="40" r="8" fill="currentColor" stroke="none" />
      <circle cx="50" cy="83" r="6" fill="none" strokeWidth={6} />
    </svg>
  );
}
