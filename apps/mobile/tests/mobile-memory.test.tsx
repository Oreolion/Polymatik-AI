import {
  fireEvent,
  renderRouter,
  screen,
  waitFor,
  within,
} from 'expo-router/testing-library';
import * as SecureStore from 'expo-secure-store';
import { Alert } from 'react-native';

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

const ID_1 = '11111111-1111-4111-8111-111111111111';
const ID_2 = '22222222-2222-4222-8222-222222222222';
const REV_1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const REV_2 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const REV_3 = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const REV_4 = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';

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

describe('mobile Profile Memory controls (M3-01m)', () => {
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

  it('hides account memory controls when signed out and performs zero memory fetches', async () => {
    (SecureStore.getItemAsync as jest.Mock).mockResolvedValue(null);
    const seenUrls: string[] = [];
    globalThis.fetch = jest.fn(async (input) => {
      const url = String(input);
      seenUrls.push(url);
      if (url.includes('/v2/resources')) {
        return jsonResponse({ items: [], next_cursor: null });
      }
      return jsonResponse(
        {
          error: {
            code: 'not_found',
            message: 'no',
            request_id: '99999999-9999-4999-8999-999999999991',
            retryable: false,
          },
        },
        404,
      );
    }) as unknown as typeof fetch;

    await renderRouter('./src/app', { initialUrl: '/profile' });
    const profile = within(await screen.findByTestId('page-profile'));

    expect(await profile.findByText(/Not signed in/i)).toBeTruthy();
    expect(profile.queryByText(/Open memory controls/i)).toBeNull();
    expect(seenUrls.some((u) => u.includes('/v2/memory'))).toBe(false);
  }, 60_000);

  it('loads opt-in memory, confirms/corrects inferred items, adds explicit memory, handles 409 conflict, toggles pause, and deletes', async () => {
    (SecureStore.getItemAsync as jest.Mock).mockResolvedValue('opaque-token-1');
    const alertSpy = jest
      .spyOn(Alert, 'alert')
      .mockImplementation((_title, _msg, buttons) => {
        const destructive = buttons?.find((b) => b.style === 'destructive');
        destructive?.onPress?.();
      });

    let memoryCalls = 0;
    let triggerConflictOnce = true;

    const inferredItem = {
      memory_id: ID_1,
      kind: 'depth',
      value: 'Short summaries',
      origin: 'inferred',
      confidence: 0.75,
      confirmed: false,
      source_ref: 'session:intro',
      consent_scope: 'agent_context',
      observed_at: '2026-12-24T10:00:00.000Z',
      expires_at: null,
      revision: REV_1,
    };

    const correctedItem = {
      ...inferredItem,
      value: 'First-principles derivations',
      origin: 'user_corrected',
      confidence: 1,
      confirmed: true,
      revision: REV_2,
    };

    const createdItem = {
      memory_id: ID_2,
      kind: 'goal',
      value: 'Connect calculus to classical mechanics',
      origin: 'user_selected',
      confidence: 1,
      confirmed: true,
      source_ref: null,
      consent_scope: 'agent_context',
      observed_at: '2026-12-24T12:00:00.000Z',
      expires_at: null,
      revision: REV_3,
    };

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
        return jsonResponse({ status: 'unset', subjects: [] });
      }
      if (url.includes('/v2/resources')) {
        return jsonResponse({ items: [], next_cursor: null });
      }
      if (url.endsWith('/v2/memory') && method === 'GET') {
        memoryCalls += 1;
        return jsonResponse({
          memory_enabled: true,
          settings_revision: REV_1,
          items: [memoryCalls === 1 ? inferredItem : correctedItem],
        });
      }
      if (url.endsWith('/v2/memory/items') && method === 'POST') {
        return jsonResponse(createdItem, 201);
      }
      if (url.endsWith(`/v2/memory/items/${ID_1}`) && method === 'PATCH') {
        if (triggerConflictOnce) {
          triggerConflictOnce = false;
          return jsonResponse(
            {
              error: {
                code: 'memory_conflict',
                message: 'Changed elsewhere.',
                request_id: '99999999-9999-4999-8999-999999999992',
                retryable: false,
              },
            },
            409,
          );
        }
        return jsonResponse(correctedItem);
      }
      if (url.endsWith('/v2/memory/settings') && method === 'PUT') {
        return jsonResponse({
          memory_enabled: false,
          settings_revision: REV_4,
        });
      }
      if (url.endsWith(`/v2/memory/items/${ID_2}`) && method === 'DELETE') {
        return jsonResponse({
          memory_id: ID_2,
          deleted: true,
          revision: REV_4,
        });
      }
      return jsonResponse(
        {
          error: {
            code: 'not_found',
            message: 'Missing',
            request_id: '99999999-9999-4999-8999-999999999993',
            retryable: false,
          },
        },
        404,
      );
    }) as unknown as typeof fetch;

    await renderRouter('./src/app', { initialUrl: '/profile' });
    const profile = within(await screen.findByTestId('page-profile'));

    expect(await profile.findByText('Signed in (verified)')).toBeTruthy();
    // Zero memory fetch before explicit user open
    expect(memoryCalls).toBe(0);

    await fireEvent.press(profile.getByText('Open memory controls'));
    expect(await profile.findByText('Short summaries')).toBeTruthy();
    expect(profile.getByText('Inferred (75%)')).toBeTruthy();

    // Trigger 409 conflict on Confirm -> freezes edits & exposes Reload account memory
    await fireEvent.press(profile.getByText('Confirm'));
    expect(await profile.findByText('Reload account memory')).toBeTruthy();

    // Reload account memory -> loads updated revision cleanly
    await fireEvent.press(profile.getByText('Reload account memory'));
    expect(
      await profile.findByText('First-principles derivations'),
    ).toBeTruthy();
    expect(profile.getByText('Confirmed')).toBeTruthy();

    // Add confirmed memory item
    await fireEvent.changeText(
      profile.getByLabelText('Preference or learning goal'),
      'Connect calculus to classical mechanics',
    );
    await fireEvent.press(profile.getByText('Add confirmed memory'));
    expect(
      await profile.findByText('Connect calculus to classical mechanics'),
    ).toBeTruthy();

    // Pause agent memory
    await fireEvent.press(profile.getByText('Pause agent memory'));
    expect(await profile.findByText('Resume agent memory')).toBeTruthy();

    // Delete newly created item (confirmed via Alert mock)
    const deleteButtons = profile.getAllByText('Delete');
    await fireEvent.press(deleteButtons[0]!);
    await waitFor(() => {
      expect(
        profile.queryByText('Connect calculus to classical mechanics'),
      ).toBeNull();
    });

    alertSpy.mockRestore();
  }, 60_000);
});
