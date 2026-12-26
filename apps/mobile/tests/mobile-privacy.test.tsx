import {
  fireEvent,
  renderRouter,
  screen,
  within,
} from 'expo-router/testing-library';
import * as SecureStore from 'expo-secure-store';
import { Alert, Share } from 'react-native';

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

describe('mobile Profile Data & Privacy controls (M6-04a)', () => {
  const originalApiOrigin = process.env.EXPO_PUBLIC_API_ORIGIN;
  const originalAuthOrigin = process.env.EXPO_PUBLIC_AUTH_ORIGIN;
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env.EXPO_PUBLIC_API_ORIGIN = 'https://api.example.test';
    process.env.EXPO_PUBLIC_AUTH_ORIGIN = 'https://app.example.test';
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

  it('hides Data & Privacy controls when signed out', async () => {
    (SecureStore.getItemAsync as jest.Mock).mockResolvedValue(null);
    globalThis.fetch = jest.fn(async () =>
      jsonResponse({ items: [], next_cursor: null }),
    ) as unknown as typeof fetch;

    await renderRouter('./src/app', { initialUrl: '/profile' });
    const profile = within(await screen.findByTestId('page-profile'));

    expect(await profile.findByText(/Not signed in/i)).toBeTruthy();
    expect(profile.queryByText(/DATA & PRIVACY/i)).toBeNull();
  }, 60_000);

  it('exports portable JSON archive and permanently purges account data with explicit confirmation and sign-out', async () => {
    (SecureStore.getItemAsync as jest.Mock).mockResolvedValue('opaque-token-1');
    (SecureStore.deleteItemAsync as jest.Mock).mockResolvedValue(undefined);
    const shareSpy = jest.spyOn(Share, 'share').mockResolvedValue({
      action: Share.sharedAction,
      activityType: undefined,
    });
    const alertSpy = jest
      .spyOn(Alert, 'alert')
      .mockImplementation((_title, _msg, buttons) => {
        const destructive = buttons?.find((b) => b.style === 'destructive');
        destructive?.onPress?.();
      });

    let deletedCalled = false;
    let revokedCalled = false;

    globalThis.fetch = jest.fn(async (input, init) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      if (url.endsWith('/v1/me')) {
        return jsonResponse({ user_id: 'alice' });
      }
      if (url.includes('/v2/library')) {
        return jsonResponse({ items: [], next_cursor: null });
      }
      if (url.endsWith('/v2/interests')) {
        return jsonResponse({ status: 'selected', subjects: ['Physics'] });
      }
      if (url.includes('/v2/resources')) {
        return jsonResponse({ items: [], next_cursor: null });
      }
      if (url.endsWith('/v2/account/export') && method === 'GET') {
        return jsonResponse({
          schema_version: 'account-export-v1',
          exported_at: '2026-12-26T10:00:00.000Z',
          saved_items: [{ id: 'atoms', saved_at: '2026-12-25T10:00:00.000Z' }],
          interests: { status: 'selected', subjects: ['Physics'] },
          feed_dismissals: [],
          video_queue: [],
          video_notes: [],
          learning_paths: [],
          memory: { memory_enabled: true, items: [] },
        });
      }
      if (url.endsWith('/v2/account/delete') && method === 'POST') {
        const body = JSON.parse(String(init?.body ?? '{}'));
        expect(body).toEqual({ confirm: 'DELETE MY ACCOUNT' });
        deletedCalled = true;
        return jsonResponse({
          deleted: true,
          purged_at: '2026-12-26T10:05:00.000Z',
          counts: {
            saved_items: 1,
            interests: 1,
            feed_batches: 0,
            feed_dismissals: 0,
            video_notes: 0,
            video_queue_items: 0,
            learning_paths: 0,
            memories: 0,
          },
        });
      }
      if (url.includes('/api/auth/mobile/sign-out')) {
        revokedCalled = true;
        return jsonResponse({ signedOut: true });
      }
      return jsonResponse(
        {
          error: {
            code: 'not_found',
            message: 'Missing',
            request_id: '99999999-9999-4999-8999-999999999999',
            retryable: false,
          },
        },
        404,
      );
    }) as unknown as typeof fetch;

    await renderRouter('./src/app', { initialUrl: '/profile' });
    const profile = within(await screen.findByTestId('page-profile'));

    expect(await profile.findByText('Signed in (verified)')).toBeTruthy();

    // Export all account data
    await fireEvent.press(profile.getByText('Export account data'));
    expect(await profile.findByText(/Exported 1 saved items/i)).toBeTruthy();
    expect(shareSpy).toHaveBeenCalledTimes(1);

    // Open delete danger zone, type exact phrase, confirm purge -> signs out automatically
    await fireEvent.press(profile.getByText('Delete account data'));
    await fireEvent.changeText(
      profile.getByLabelText('Confirm account deletion phrase'),
      'DELETE MY ACCOUNT',
    );
    await fireEvent.press(profile.getByText('Permanently delete account data'));

    expect(await profile.findByText(/Not signed in/i)).toBeTruthy();
    expect(deletedCalled).toBe(true);
    expect(revokedCalled).toBe(true);
    expect(SecureStore.deleteItemAsync).toHaveBeenCalled();

    shareSpy.mockRestore();
    alertSpy.mockRestore();
  }, 60_000);
});
