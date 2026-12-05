/** Local Google branding asset; authentication remains owned by the caller. */
export default function GoogleSignInButton({
  busy = false,
  disabled = false,
  onClick,
}: {
  busy?: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      className="google-sign-in"
      type="button"
      onClick={onClick}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
    >
      <img
        src="/brand/google-g.png"
        alt=""
        aria-hidden="true"
        width="20"
        height="20"
      />
      <span>{busy ? 'Opening Google…' : 'Continue with Google'}</span>
    </button>
  );
}
