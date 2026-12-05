/** Decorative action glyphs. The adjacent text or button label names the action. */
export default function ActionIcon({
  name,
}: {
  name:
    | 'save'
    | 'check'
    | 'download'
    | 'retry'
    | 'up'
    | 'down'
    | 'close'
    | 'play'
    | 'external'
    | 'signout';
}) {
  const paths = {
    save: <path d="M6 3h12v18l-6-4-6 4V3Z" />,
    check: <path d="m5 12 4 4L19 6" />,
    download: (
      <>
        <path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5" />
      </>
    ),
    retry: (
      <>
        <path d="M20 7v5h-5M4 17v-5h5" />
        <path d="M6.1 6.1a8 8 0 0 1 13 3M4.9 14.9a8 8 0 0 0 13 3" />
      </>
    ),
    up: <path d="M12 20V4m-6 6 6-6 6 6" />,
    down: <path d="M12 4v16m-6-6 6 6 6-6" />,
    close: <path d="m6 6 12 12M6 18 18 6" />,
    play: <path d="m8 4 12 8-12 8V4Z" />,
    external: (
      <>
        <path d="M14 3h7v7m0-7L10 14" />
        <path d="M10 3H3v18h18v-7" />
      </>
    ),
    signout: (
      <>
        <path d="M9 3H3v18h6m6-14 5 5-5 5M8 12h12" />
      </>
    ),
  };
  return (
    <svg
      className="action-icon"
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {paths[name]}
    </svg>
  );
}
