/** The blue verified tick: the reviewer signed in with Google, so a real account stands behind the review. */
export function VerifiedTick({ size = 16, label = "Verified: signed in with Google" }: { size?: number; label?: string }) {
  return (
    <svg className="vtick" viewBox="0 0 24 24" width={size} height={size} role="img" aria-label={label}>
      <title>{label}</title>
      <defs>
        <linearGradient id="vtick-g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#4cb7ff" />
          <stop offset="1" stopColor="#1773e6" />
        </linearGradient>
      </defs>
      {/* scalloped seal */}
      <path fill="url(#vtick-g)" d="M12 1.6l2.36 1.73 2.92-.12.93 2.77 2.42 1.64-.83 2.8 1.04 2.73-2.27 1.83-.53 2.88-2.9.38L13.2 20.8 12 23.4l-1.2-2.6-1.94-2.16-2.9-.38-.53-2.88L3.16 13.55l1.04-2.73-.83-2.8 2.42-1.64.93-2.77 2.92.12z" />
      <path d="M7.6 12.2l2.9 2.9 5.9-6" fill="none" stroke="#fff" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
