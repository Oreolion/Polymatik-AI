import {
  fireEvent,
  renderRouter,
  screen,
  testRouter,
  waitFor,
  within,
} from 'expo-router/testing-library';
import * as SecureStore from 'expo-secure-store';
import type { CatalogEntry } from '@polymatik/domain-types/catalog-v2';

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

const sampleResource: CatalogEntry = {
  id: 'p-atoms',
  title: 'Atoms in Motion',
  source: 'The Feynman Lectures on Physics',
  publisher: 'Caltech',
  kind: 'Chapter',
  topic: 'Physics',
  secondary_subjects: [],
  url: 'https://www.feynmanlectures.caltech.edu/I_01.html',
  description: 'An introduction to atomic motion and matter.',
  note: 'Volume I · Chapter 1',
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

describe('authenticated mobile Library, Interests, and For you parity', () => {
  const originalApiOrigin = process.env.EXPO_PUBLIC_API_ORIGIN;
  const originalAuthOrigin = process.env.EXPO_PUBLIC_AUTH_ORIGIN;
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env.EXPO_PUBLIC_API_ORIGIN = 'https://api.test';
    process.env.EXPO_PUBLIC_AUTH_ORIGIN = 'https://web.test';
    (SecureStore.getItemAsync as jest.Mock).mockResolvedValue(
      'verified_mobile_token_123',
    );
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

  it('edits and saves persisted Interests on Profile', async () => {
    let savedSubjects: string[] = ['Physics'];
    globalThis.fetch = jest.fn(
      async (input: string | URL | Request, init?: RequestInit) => {
        const url = new URL(
          typeof input === 'string' ? input : input.toString(),
        );
        if (url.pathname === '/v1/me') {
          return jsonResponse({ user_id: 'user-mobile-1' });
        }
        if (url.pathname === '/v2/interests' && init?.method === 'PUT') {
          const body = JSON.parse(String(init.body ?? '{}')) as {
            subjects: string[];
          };
          savedSubjects = body.subjects;
          return jsonResponse({ status: 'selected', subjects: savedSubjects });
        }
        if (url.pathname === '/v2/interests') {
          return jsonResponse({ status: 'selected', subjects: savedSubjects });
        }
        if (url.pathname === '/v2/library') {
          return jsonResponse({ items: [], next_cursor: null });
        }
        return jsonResponse({ items: [sampleResource], next_cursor: null });
      },
    ) as typeof fetch;

    await renderRouter('./src/app', { initialUrl: '/profile' });
    const profile = within(await screen.findByTestId('page-profile'));
    expect(await profile.findByText('Signed in (verified)')).toBeVisible();
    await fireEvent.press(
      await profile.findByRole('button', { name: 'Interest Mathematics' }),
    );
    await fireEvent.press(
      profile.getByRole('button', { name: 'Save interests' }),
    );
    expect(await profile.findByText('Interests saved.')).toBeVisible();
    expect(savedSubjects).toEqual(['Physics', 'Mathematics']);
  }, 90_000);

  it('switches Discover to For you, shows explanations, saves to account Library, and persists dismissals with Undo', async () => {
    const calls: Array<{ method: string; path: string }> = [];
    let accountLibrary: Array<{ id: string; resource: CatalogEntry }> = [];

    globalThis.fetch = jest.fn(
      async (input: string | URL | Request, init?: RequestInit) => {
        const url = new URL(
          typeof input === 'string' ? input : input.toString(),
        );
        const method = init?.method ?? 'GET';
        calls.push({ method, path: url.pathname });

        if (url.pathname === '/v1/me') {
          return jsonResponse({ user_id: 'user-mobile-1' });
        }
        if (url.pathname === '/v2/interests') {
          return jsonResponse({ status: 'selected', subjects: ['Physics'] });
        }
        if (url.pathname === '/v2/library' && method === 'GET') {
          return jsonResponse({ items: accountLibrary, next_cursor: null });
        }
        if (url.pathname === '/v2/library/p-atoms' && method === 'PUT') {
          accountLibrary = [{ id: 'p-atoms', resource: sampleResource }];
          return jsonResponse({ id: 'p-atoms', saved: true });
        }
        if (url.pathname === '/v2/feed' && method === 'POST') {
          return jsonResponse({
            basis: 'interests',
            limited: false,
            items: [
              {
                resource: sampleResource,
                reason: { kind: 'interest', subject: 'Physics' },
              },
            ],
            next_cursor: null,
          });
        }
        if (url.pathname === '/v2/feed/dismissals/p-atoms') {
          return jsonResponse({
            id: 'p-atoms',
            dismissed: method === 'PUT',
          });
        }
        return jsonResponse({ items: [sampleResource], next_cursor: null });
      },
    ) as typeof fetch;

    await renderRouter('./src/app', { initialUrl: '/' });
    const discover = within(await screen.findByTestId('discovery-discover'));
    const forYouBtn = await discover.findByRole('button', { name: 'For you' });
    await fireEvent.press(forYouBtn);

    expect(
      await discover.findByText('Matches your interest in Physics'),
    ).toBeVisible();

    // Save to private account Library.
    await fireEvent.press(
      discover.getByRole('button', {
        name: 'Save Atoms in Motion to account Library',
      }),
    );
    await waitFor(() =>
      expect(
        discover.getByRole('button', {
          name: 'Remove Atoms in Motion from account Library',
        }),
      ).toBeVisible(),
    );

    // Dismiss persists via PUT and Undo restores via DELETE.
    await fireEvent.press(
      discover.getByRole('button', { name: 'Dismiss Atoms in Motion' }),
    );
    expect(discover.queryByText('Atoms in Motion')).toBeNull();
    await fireEvent.press(
      discover.getByRole('button', { name: 'Undo dismissal' }),
    );
    expect(await discover.findByText('Atoms in Motion')).toBeVisible();

    expect(calls).toContainEqual({
      method: 'PUT',
      path: '/v2/feed/dismissals/p-atoms',
    });
    expect(calls).toContainEqual({
      method: 'DELETE',
      path: '/v2/feed/dismissals/p-atoms',
    });

    // Private account Library tab displays the saved item.
    await testRouter.push('/library');
    const library = within(await screen.findByTestId('discovery-library'));
    expect(await library.findByText('PRIVATE ACCOUNT LIBRARY')).toBeVisible();
    expect(await library.findByText('Atoms in Motion')).toBeVisible();
  });
});
