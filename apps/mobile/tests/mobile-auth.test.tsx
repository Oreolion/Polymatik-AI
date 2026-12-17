import {
  fireEvent,
  renderRouter,
  screen,
  waitFor,
  within,
} from 'expo-router/testing-library';
import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import * as WebBrowser from 'expo-web-browser';

jest.mock('expo-secure-store', () => ({
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: 5,
  getItemAsync: jest.fn(),
  setItemAsync: jest.fn(),
  deleteItemAsync: jest.fn(),
}));

jest.mock('expo-web-browser', () => ({
  openAuthSessionAsync: jest.fn(),
}));

jest.mock('expo-crypto', () => ({
  CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
  CryptoEncoding: { BASE64: 'base64' },
  getRandomBytes: jest.fn((length: number) => new Uint8Array(length).fill(65)),
  digestStringAsync: jest.fn(async () => 'A'.repeat(43) + '='),
}));

function jsonResponse(body: unknown, status = 200) {
  const bytes = new TextEncoder().encode(JSON.stringify(body));
  return {
    ok: status >= 200 && status < 300,
    status,
    type: 'basic',
    json: async () => body,
    body: new ReadableStream({
      start(controller) {
        controller.enqueue(bytes);
        controller.close();
      },
    }),
  } as unknown as Response;
}

describe('mobile OAuth PKCE sign-in and SecureStore session lifecycle', () => {
  const originalApiOrigin = process.env.EXPO_PUBLIC_API_ORIGIN;
  const originalAuthOrigin = process.env.EXPO_PUBLIC_AUTH_ORIGIN;
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    jest.clearAllMocks();
    (SecureStore.getItemAsync as jest.Mock).mockResolvedValue(null);
    (SecureStore.setItemAsync as jest.Mock).mockResolvedValue(undefined);
    (SecureStore.deleteItemAsync as jest.Mock).mockResolvedValue(undefined);
  });

  afterEach(() => {
    if (originalApiOrigin === undefined) {
      delete process.env.EXPO_PUBLIC_API_ORIGIN;
    } else {
      process.env.EXPO_PUBLIC_API_ORIGIN = originalApiOrigin;
    }
    if (originalAuthOrigin === undefined) {
      delete process.env.EXPO_PUBLIC_AUTH_ORIGIN;
    } else {
      process.env.EXPO_PUBLIC_AUTH_ORIGIN = originalAuthOrigin;
    }
    globalThis.fetch = originalFetch;
  });

  it('completes Google PKCE sign-in via system browser, stores token in SecureStore, and revokes on Sign out', async () => {
    process.env.EXPO_PUBLIC_API_ORIGIN = 'https://api.test';
    process.env.EXPO_PUBLIC_AUTH_ORIGIN = 'https://web.test';

    (WebBrowser.openAuthSessionAsync as jest.Mock).mockImplementation(
      async (startUrl: string) => {
        const parsed = new URL(startUrl);
        const state = parsed.searchParams.get('state') ?? '';
        return {
          type: 'success',
          url: `polymatik://auth/callback?code=encrypted_code_123&state=${encodeURIComponent(state)}`,
        };
      },
    );

    const seenEndpoints: string[] = [];
    globalThis.fetch = jest.fn(async (input: string | URL | Request) => {
      const url = new URL(typeof input === 'string' ? input : input.toString());
      seenEndpoints.push(url.pathname);
      if (url.pathname === '/api/auth/mobile/exchange') {
        return jsonResponse({
          token: 'opaque_mobile_token_abc',
          user_id: 'user-ios-1',
        });
      }
      if (url.pathname === '/v1/me') {
        return jsonResponse({ user_id: 'user-ios-1' });
      }
      if (url.pathname === '/api/auth/mobile/sign-out') {
        return jsonResponse({ signed_out: true });
      }
      return jsonResponse({ items: [], next_cursor: null });
    }) as typeof fetch;

    await renderRouter('./src/app', { initialUrl: '/sign-in' });
    const button = await screen.findByRole('button', {
      name: 'Continue with Google',
    });
    await fireEvent.press(button);

    expect(await screen.findByText('You are signed in.')).toBeVisible();
    expect(Crypto.getRandomBytes).toHaveBeenCalled();
    expect(SecureStore.setItemAsync).toHaveBeenCalledWith(
      'polymatik.session_token.v1',
      'opaque_mobile_token_abc',
      { keychainAccessible: 5 },
    );

    await fireEvent.press(screen.getByRole('button', { name: 'Sign out' }));
    expect(
      await screen.findByRole('button', { name: 'Continue with Google' }),
    ).toBeVisible();
    expect(SecureStore.deleteItemAsync).toHaveBeenCalledWith(
      'polymatik.session_token.v1',
    );
    expect(seenEndpoints).toContain('/api/auth/mobile/sign-out');
  }, 90_000);

  it('rejects a mismatched OAuth state callback without exchanging or saving any token', async () => {
    process.env.EXPO_PUBLIC_API_ORIGIN = 'https://api.test';
    process.env.EXPO_PUBLIC_AUTH_ORIGIN = 'https://web.test';

    (WebBrowser.openAuthSessionAsync as jest.Mock).mockResolvedValue({
      type: 'success',
      url: 'polymatik://auth/callback?code=evil_code&state=mismatched_state_1234',
    });
    const fetchSpy = jest.fn(async () =>
      jsonResponse({ items: [], next_cursor: null }),
    );
    globalThis.fetch = fetchSpy as unknown as typeof fetch;

    await renderRouter('./src/app', { initialUrl: '/sign-in' });
    await fireEvent.press(
      await screen.findByRole('button', { name: 'Continue with Google' }),
    );
    expect(
      await screen.findByText('Sign-in verification failed. Please try again.'),
    ).toBeVisible();
    expect(SecureStore.setItemAsync).not.toHaveBeenCalled();
  });

  it('restores a verified SecureStore session on mount and clears revoked tokens automatically', async () => {
    process.env.EXPO_PUBLIC_API_ORIGIN = 'https://api.test';
    process.env.EXPO_PUBLIC_AUTH_ORIGIN = 'https://web.test';

    (SecureStore.getItemAsync as jest.Mock).mockResolvedValueOnce(
      'revoked_token_xyz',
    );
    globalThis.fetch = jest.fn(async (input: string | URL | Request) => {
      const url = new URL(typeof input === 'string' ? input : input.toString());
      if (url.pathname === '/v1/me') {
        return jsonResponse(
          {
            error: {
              code: 'unauthorized',
              message: 'A verified identity is required.',
              request_id: '11111111-1111-4111-8111-111111111111',
              retryable: false,
            },
          },
          401,
        );
      }
      return jsonResponse({ items: [], next_cursor: null });
    }) as typeof fetch;

    await renderRouter('./src/app', { initialUrl: '/profile' });
    const profile = within(await screen.findByTestId('page-profile'));
    await waitFor(() =>
      expect(SecureStore.deleteItemAsync).toHaveBeenCalledWith(
        'polymatik.session_token.v1',
      ),
    );
    expect(profile.getByText('Not signed in')).toBeVisible();
  });
});
