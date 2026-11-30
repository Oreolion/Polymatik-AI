import assert from 'node:assert/strict';
import test from 'node:test';
import { beginGoogleSignIn } from '../../apps/web/src/auth-entry.ts';

test('sign-in and registration use one Google flow with fixed local destinations', async () => {
  /** @type {unknown[]} */ const calls = [];
  /** @type {readonly ('sign-in' | 'profile')[]} */ const destinations = [
    'sign-in',
    'profile',
  ];
  for (const destination of destinations) {
    const error = await beginGoogleSignIn(
      {
        signIn: {
          social: async (options) => {
            calls.push(options);
            return {};
          },
        },
      },
      destination,
    );
    assert.equal(error, null);
  }
  assert.deepEqual(calls, [
    {
      provider: 'google',
      callbackURL: '/onboarding',
      errorCallbackURL: '/sign-in?authError=1',
    },
    {
      provider: 'google',
      callbackURL: '/onboarding',
      errorCallbackURL: '/profile?authError=1',
    },
  ]);
});

test('SDK startup and provider failures become safe retry messages without rejected promises', async () => {
  assert.match((await beginGoogleSignIn(null, 'sign-in')) ?? '', /Reload/);
  assert.match(
    (await beginGoogleSignIn(
      { signIn: { social: async () => ({ error: { secret: 'hidden' } }) } },
      'sign-in',
    )) ?? '',
    /could not be started/,
  );
  const result = await beginGoogleSignIn(
    {
      signIn: {
        social: async () => {
          throw new Error('private upstream contents');
        },
      },
    },
    'sign-in',
  );
  assert.match(result ?? '', /could not be reached/);
  assert.ok(!result?.includes('private'));
});
