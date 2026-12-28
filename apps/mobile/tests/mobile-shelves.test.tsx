import {
  fireEvent,
  renderRouter,
  screen,
  waitFor,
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

const SHELF_1 = '11111111-1111-4111-8111-111111111111';
const SHELF_2 = '22222222-2222-4222-8222-222222222222';
const REV_1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const REV_2 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const REV_3 = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const REV_4 = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const REV_5 = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';

const SAVED_RESOURCE = {
  id: 'atoms',
  title: 'What Are Atoms Made Of?',
  source: 'OpenStax',
  publisher: 'Rice University',
  kind: 'Chapter',
  topic: 'Physics',
  url: 'https://openstax.org/books/chemistry-2e/pages/2-1-early-ideas-in-atomic-theory',
  description: 'A readable chapter on atomic structure.',
  note: 'Open textbook chapter',
  secondary_subjects: [],
  cover: null,
};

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

describe('mobile Library private named shelves (Handoff V2 Order 4)', () => {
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

  it('hides My shelves when signed out and makes zero /v2/shelves requests', async () => {
    (SecureStore.getItemAsync as jest.Mock).mockResolvedValue(null);
    const seenUrls: string[] = [];
    globalThis.fetch = jest.fn(async (input) => {
      const url = String(input);
      seenUrls.push(url);
      if (url.includes('/v2/resources')) {
        return jsonResponse({ items: [], next_cursor: null });
      }
      return jsonResponse({ items: [], next_cursor: null });
    }) as unknown as typeof fetch;

    await renderRouter('./src/app', { initialUrl: '/library' });
    await screen.findByText(/Keep a thought for later/i);
    expect(screen.queryByTestId('mobile-account-shelves')).toBeNull();
    expect(seenUrls.some((u) => u.includes('/v2/shelves'))).toBe(false);
  }, 60_000);

  it('supports opt-in load, multi-shelf membership, stale-write rename conflict recovery, and delete preserving saves', async () => {
    (SecureStore.getItemAsync as jest.Mock).mockResolvedValue('opaque-token-1');
    const alertSpy = jest
      .spyOn(Alert, 'alert')
      .mockImplementation((_title, _msg, buttons) => {
        const destructive = buttons?.find((b) => b.style === 'destructive');
        destructive?.onPress?.();
      });

    let shelfCalls = 0;
    let triggerConflictOnce = true;
    let shelves = [
      {
        shelf_id: SHELF_1,
        name: 'Feedback systems',
        revision: REV_1,
        created_at: '2026-12-28T10:00:00.000Z',
        updated_at: '2026-12-28T10:00:00.000Z',
        item_count: 1,
        items: [
          {
            content_id: 'atoms',
            position: 0,
            added_at: '2026-12-28T10:01:00.000Z',
          },
        ],
      },
    ];

    globalThis.fetch = jest.fn(async (input, init) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      if (url.endsWith('/v1/me')) {
        return jsonResponse({ user_id: 'alice' });
      }
      if (url.includes('/v2/interests')) {
        return jsonResponse({ status: 'not_started', subjects: [] });
      }
      if (url.includes('/v2/library')) {
        return jsonResponse({
          items: [
            {
              id: 'atoms',
              resource: SAVED_RESOURCE,
            },
          ],
          next_cursor: null,
        });
      }
      if (url.includes('/v2/resources')) {
        return jsonResponse({ items: [SAVED_RESOURCE], next_cursor: null });
      }
      if (url.endsWith('/v2/shelves') && method === 'GET') {
        shelfCalls += 1;
        return jsonResponse({ shelves });
      }
      if (url.endsWith('/v2/shelves') && method === 'POST') {
        const body = JSON.parse(String(init?.body ?? '{}'));
        const created = {
          shelf_id: SHELF_2,
          name: body.name,
          revision: REV_2,
          created_at: '2026-12-28T10:05:00.000Z',
          updated_at: '2026-12-28T10:05:00.000Z',
          item_count: 0,
          items: [],
        };
        shelves = [created, ...shelves];
        return jsonResponse(created, 201);
      }
      if (url.endsWith(`/v2/shelves/${SHELF_2}/items`) && method === 'POST') {
        const updated = {
          ...shelves.find((s) => s.shelf_id === SHELF_2)!,
          revision: REV_3,
          item_count: 1,
          items: [
            {
              content_id: 'atoms',
              position: 0,
              added_at: '2026-12-28T10:06:00.000Z',
            },
          ],
        };
        shelves = shelves.map((s) => (s.shelf_id === SHELF_2 ? updated : s));
        return jsonResponse(updated);
      }
      if (url.endsWith(`/v2/shelves/${SHELF_2}`) && method === 'PATCH') {
        if (triggerConflictOnce) {
          triggerConflictOnce = false;
          // Simulate another device advancing the revision before reload.
          shelves = shelves.map((s) =>
            s.shelf_id === SHELF_2
              ? { ...s, name: 'Remote Edit', revision: REV_4 }
              : s,
          );
          return jsonResponse(
            {
              error: {
                code: 'shelf_conflict',
                message: 'conflict',
                request_id: '99999999-9999-4999-8999-999999999992',
                retryable: false,
              },
            },
            409,
          );
        }
        const body = JSON.parse(String(init?.body ?? '{}'));
        const updated = {
          ...shelves.find((s) => s.shelf_id === SHELF_2)!,
          name: body.name,
          revision: REV_5,
        };
        shelves = shelves.map((s) => (s.shelf_id === SHELF_2 ? updated : s));
        return jsonResponse(updated);
      }
      if (url.endsWith(`/v2/shelves/${SHELF_2}`) && method === 'DELETE') {
        shelves = shelves.filter((s) => s.shelf_id !== SHELF_2);
        return jsonResponse({
          shelf_id: SHELF_2,
          deleted: true,
          revision: REV_5,
        });
      }
      return jsonResponse({ items: [], next_cursor: null });
    }) as unknown as typeof fetch;

    await renderRouter('./src/app', { initialUrl: '/library' });

    // Opt-in collapsed default: zero /v2/shelves calls before tapping Open my shelves.
    const openBtn = await screen.findByLabelText('Open my shelves');
    expect(shelfCalls).toBe(0);

    await fireEvent.press(openBtn);
    expect(await screen.findByText('Feedback systems')).toBeTruthy();
    expect(shelfCalls).toBe(1);

    // Create Shelf 2 and add the same saved resource (multi-shelf membership).
    await fireEvent.changeText(
      screen.getByLabelText('New shelf name'),
      'Queue control',
    );
    await fireEvent.press(screen.getByLabelText('Create shelf'));
    expect(await screen.findByText(/Created private shelf/i)).toBeTruthy();

    const addBtn = await screen.findByLabelText(
      'Add What Are Atoms Made Of? to Queue control',
    );
    await fireEvent.press(addBtn);
    expect(await screen.findByText(/Also on: Feedback systems/i)).toBeTruthy();

    // Rename Shelf 2 -> triggers 409 conflict -> unsent draft is preserved across Reload shelves!
    await fireEvent.press(screen.getByLabelText('Rename shelf Queue control'));
    await fireEvent.changeText(
      screen.getByLabelText('Edit shelf name'),
      'Recovered Mobile Name',
    );
    await fireEvent.press(screen.getByLabelText('Save shelf name'));
    expect(await screen.findByText(/changed on another device/i)).toBeTruthy();

    // Reload shelves and confirm unsent draft is still in the input.
    await fireEvent.press(screen.getByLabelText('Reload shelves'));
    await waitFor(() => {
      expect(screen.getByLabelText('Edit shelf name').props.value).toBe(
        'Recovered Mobile Name',
      );
    });

    // Save recovered rename now succeeds.
    await fireEvent.press(screen.getByLabelText('Save shelf name'));
    expect(
      await screen.findByText(/Renamed shelf to “Recovered Mobile Name”/i),
    ).toBeTruthy();

    // Delete Shelf 2 with Alert confirmation; Shelf 1 and the saved Library resource remain intact.
    await fireEvent.press(
      screen.getByLabelText('Delete shelf Recovered Mobile Name'),
    );
    expect(alertSpy).toHaveBeenCalled();
    expect(
      await screen.findByText(
        /Every saved resource and other shelf membership stays in Account Library/i,
      ),
    ).toBeTruthy();
    expect(screen.getByText('Feedback systems')).toBeTruthy();
    expect(
      screen.getAllByText('What Are Atoms Made Of?').length,
    ).toBeGreaterThan(0);
    alertSpy.mockRestore();
  }, 60_000);
});
