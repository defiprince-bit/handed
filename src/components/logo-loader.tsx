// Handed logo as a loader: the circle drops onto the bar, squashes as it lands, bounces back up, on a loop.
export function LogoLoader({ size = 44, label }: { size?: number; label?: string }) {
  return (
    <span className="logo-loader" role="status" aria-label={label ?? "Loading"}>
      <svg viewBox="-60 -70 120 130" width={size} height={size} aria-hidden="true">
        <defs>
          <linearGradient id="ll-g" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" className="ll-s1" />
            <stop offset="1" className="ll-s2" />
          </linearGradient>
        </defs>
        <g className="ll-ball">
          <circle cx="16" cy="0" r="27" fill="url(#ll-g)" />
        </g>
        <rect className="ll-bar" x="-54" y="39" width="108" height="17" rx="8.5" fill="url(#ll-g)" />
      </svg>
      {label && <span className="quiet">{label}</span>}
    </span>
  );
}
