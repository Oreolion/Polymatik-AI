'use client';

import { useEffect, useState } from 'react';
import { beginGoogleSignIn } from '../../src/auth-entry';
import { useManagedClient, type AuthClient } from '../use-managed-client';

export default function SignInView() {
  const { client, loadFailed } = useManagedClient();
  return (
    <main className="sign-in-page" id="main-content">
      <nav className="sign-in-nav" aria-label="Account navigation">
        <a className="sign-in-brand" href="/">
          Polymatik AI
        </a>
        <a href="/">
          Keep exploring <span aria-hidden="true">↗</span>
        </a>
      </nav>
      <div className="sign-in-layout">
        <header className="sign-in-intro">
          <p className="eyebrow">A HOME FOR YOUR CURIOSITY</p>
          <h1>
            Follow the thread.
            <br />
            <em>Make it yours.</em>
          </h1>
          <p className="intro-description">
            Keep a private Library of what catches your attention, and shape
            your next discovery with the subjects you love.
          </p>
          <p className="sign-in-footnote">
            A saved resource is a beginning. Where you take it is up to you.
          </p>
        </header>
        <section className="sign-in-panel" aria-labelledby="sign-in-title">
          <p className="eyebrow">YOUR ATLAS</p>
          <h2 id="sign-in-title">Sign in or create an account</h2>
          {client ? (
            <ConnectedSignIn client={client} />
          ) : loadFailed ? (
            <>
              <p role="alert">
                Account access could not be loaded. Reload to try again.
              </p>
              <a href="/sign-in">Reload sign-in</a>
            </>
          ) : (
            <p role="status">Preparing secure sign-in…</p>
          )}
          <p className="sign-in-privacy">
            Your account Library is private. Resources saved only in this
            browser stay separate until you choose to copy them.
          </p>
        </section>
      </div>
    </main>
  );
}

function ConnectedSignIn({ client }: { client: AuthClient }) {
  const { data, error: sessionError, isPending } = client.useSession();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    if (new URL(window.location.href).searchParams.has('authError'))
      setError('Google sign-in was not completed. You can try again.');
  }, []);
  async function signIn() {
    if (busy) return;
    setBusy(true);
    setError('');
    const message = await beginGoogleSignIn(client, 'sign-in');
    setError(message ?? '');
    setBusy(false);
  }
  if (isPending) return <p role="status">Checking your account…</p>;
  if (data?.user && !sessionError)
    return (
      <div className="sign-in-actions">
        <p role="status">You’re already signed in.</p>
        <a className="detail-primary" href="/">
          Explore your atlas
        </a>
        <a href="/profile">Manage your account</a>
      </div>
    );
  return (
    <div className="sign-in-actions" aria-busy={busy || undefined}>
      <p>
        New here? Continuing with Google creates your account. You can choose up
        to five subjects next, or skip and explore.
      </p>
      {sessionError && (
        <p role="status">
          We couldn’t confirm an existing session. You can try signing in again.
        </p>
      )}
      <button
        className="detail-primary"
        type="button"
        onClick={signIn}
        disabled={busy}
      >
        {busy ? 'Opening Google…' : 'Continue with Google'}
      </button>
      {busy && <p role="status">Connecting to Google…</p>}
      {error && (
        <p className="profile-error" role="alert">
          {error}
        </p>
      )}
      <a href="/">Browse without an account</a>
    </div>
  );
}
