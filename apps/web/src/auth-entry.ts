type GoogleClient = {
  signIn: {
    social: (options: {
      provider: 'google';
      callbackURL: string;
      errorCallbackURL: string;
    }) => Promise<{ error?: unknown }>;
  };
};

/** Fixed same-origin destinations; never use a caller-selected return URL. */
export async function beginGoogleSignIn(
  client: GoogleClient | null,
  entry: 'sign-in' | 'profile',
): Promise<string | null> {
  if (!client)
    return 'Account access could not be loaded. Reload to try again.';
  try {
    const result = await client.signIn.social({
      provider: 'google',
      callbackURL: '/onboarding',
      errorCallbackURL: `/${entry}?authError=1`,
    });
    return result.error
      ? 'Google sign-in could not be started. Please try again.'
      : null;
  } catch {
    return 'Google sign-in could not be reached. Please try again.';
  }
}
