'use client';

import { useManagedClient, type AuthClient } from './use-managed-client';

/** Public SSR stays anonymous. The SDK is loaded only after hydration. */
export default function AccountEntry() {
  const { client } = useManagedClient();
  return client ? <ConnectedEntry client={client} /> : <SignInLink />;
}

function ConnectedEntry({ client }: { client: AuthClient }) {
  const { data, error } = client.useSession();
  return data?.user && !error ? (
    <a className="account-entry" href="/profile">
      Your account
    </a>
  ) : (
    <SignInLink />
  );
}

function SignInLink() {
  return (
    <a className="account-entry" href="/sign-in">
      Sign in <span aria-hidden="true">↗</span>
    </a>
  );
}
