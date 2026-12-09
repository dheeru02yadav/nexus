const s = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };

export const Icon = {
  sound: (on: boolean) => (
    <svg viewBox="0 0 24 24" {...s}>
      <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" />
      {on ? (
        <>
          <path d="M15.5 9a4 4 0 0 1 0 6" />
          <path d="M18 6.5a7.5 7.5 0 0 1 0 11" />
        </>
      ) : (
        <path d="M16 9.5l5 5M21 9.5l-5 5" />
      )}
    </svg>
  ),
  settings: (
    <svg viewBox="0 0 24 24" {...s}>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 2.8v2.4M12 18.8v2.4M21.2 12h-2.4M5.2 12H2.8M18.5 5.5l-1.7 1.7M7.2 16.8l-1.7 1.7M18.5 18.5l-1.7-1.7M7.2 7.2L5.5 5.5" />
    </svg>
  ),
  help: (
    <svg viewBox="0 0 24 24" {...s}>
      <circle cx="12" cy="12" r="9" />
      <path d="M9.6 9.3a2.5 2.5 0 1 1 3.4 2.3c-.7.3-1 .8-1 1.5v.6" />
      <circle cx="12" cy="17" r=".6" fill="currentColor" />
    </svg>
  ),
  fullscreen: (on: boolean) => (
    <svg viewBox="0 0 24 24" {...s}>
      {on ? <path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" /> : <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />}
    </svg>
  ),
  reset: (
    <svg viewBox="0 0 24 24" {...s}>
      <path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3" />
      <path d="M4 4v4h4" />
      <circle cx="12" cy="12" r="1.6" />
    </svg>
  ),
  explore: (
    <svg viewBox="0 0 24 24" {...s}>
      <circle cx="12" cy="12" r="9" />
      <path d="M15.5 8.5l-2 5-5 2 2-5z" />
    </svg>
  ),
  portals: (
    <svg viewBox="0 0 24 24" {...s}>
      <ellipse cx="12" cy="12" rx="5" ry="8" />
      <ellipse cx="12" cy="12" rx="9" ry="3.5" />
    </svg>
  ),
  transform: (
    <svg viewBox="0 0 24 24" {...s}>
      <path d="M12 3v3M12 18v3M3 12h3M18 12h3" />
      <circle cx="12" cy="12" r="4" />
      <path d="M6.3 6.3l1.4 1.4M16.3 16.3l1.4 1.4M6.3 17.7l1.4-1.4M16.3 7.7l1.4-1.4" />
    </svg>
  ),
  back: (
    <svg viewBox="0 0 24 24" {...s}>
      <path d="M14.5 6l-6 6 6 6" />
    </svg>
  ),
  close: (
    <svg viewBox="0 0 24 24" {...s}>
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  ),
};
