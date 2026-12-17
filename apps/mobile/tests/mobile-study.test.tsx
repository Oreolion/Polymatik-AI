import {
  fireEvent,
  renderRouter,
  screen,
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

const videoResource: CatalogEntry = {
  id: 'm-calculus',
  title: 'The Essence of Calculus',
  source: '3Blue1Brown',
  publisher: '3Blue1Brown',
  kind: 'Video',
  topic: 'Mathematics',
  secondary_subjects: ['Physics'],
  url: 'https://www.youtube.com/watch?v=WUvTyaaNkzM',
  description: 'Visual intuition for derivatives and integrals.',
  note: 'Visual series',
  cover: null,
};

const chapterResource: CatalogEntry = {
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

const REV_1 = '11111111-1111-4111-8111-111111111111';
const REV_2 = '22222222-2222-4222-8222-222222222222';
const REV_3 = '33333333-3333-4333-8333-333333333333';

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

describe('mobile private Video Study notes & Watch later queue (M1-05m-c)', () => {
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
    jest.restoreAllMocks();
  });

  it('adds a Video to Watch later, saves a note with timestamp/flags, deletes via tombstone, and hides on non-Video resources', async () => {
    let queueIds: string[] = [];
    let queueRevision: string | null = null;
    let savedNote: {
      text: string;
      seconds: number | null;
      watched: boolean;
      practiced: boolean;
    } | null = null;
    let noteRevision: string | null = null;

    globalThis.fetch = jest.fn(
      async (input: string | URL | Request, init?: RequestInit) => {
        const url = new URL(
          typeof input === 'string' ? input : input.toString(),
        );
        const method = init?.method ?? 'GET';
        if (url.pathname === '/v1/me') {
          return jsonResponse({ user_id: 'user-mobile-1' });
        }
        if (url.pathname === '/v2/interests') {
          return jsonResponse({
            status: 'selected',
            subjects: ['Mathematics'],
          });
        }
        if (url.pathname === '/v2/library') {
          return jsonResponse({ items: [], next_cursor: null });
        }
        if (url.pathname === '/v2/resources/m-calculus') {
          return jsonResponse(videoResource);
        }
        if (url.pathname === '/v2/resources/p-atoms') {
          return jsonResponse(chapterResource);
        }
        if (url.pathname === '/v2/study/queue') {
          if (method === 'PUT') {
            const body = JSON.parse(String(init?.body ?? '{}')) as {
              ids: string[];
            };
            queueIds = body.ids;
            queueRevision = REV_1;
          }
          return jsonResponse({ revision: queueRevision, ids: queueIds });
        }
        if (url.pathname === '/v2/study/notes/m-calculus') {
          if (method === 'PUT') {
            const body = JSON.parse(String(init?.body ?? '{}')) as {
              note: typeof savedNote;
            };
            savedNote = body.note;
            noteRevision = noteRevision === null ? REV_2 : REV_3;
          }
          return jsonResponse({ revision: noteRevision, note: savedNote });
        }
        return jsonResponse({ items: [videoResource], next_cursor: null });
      },
    ) as typeof fetch;

    await renderRouter('./src/app', { initialUrl: '/resources/m-calculus' });
    const detail = within(await screen.findByTestId('resource-detail'));
    const study = within(await detail.findByTestId('video-study'));

    // Toggle Watch later queue.
    await fireEvent.press(
      await study.findByRole('button', { name: 'Add to Watch later' }),
    );
    expect(
      await study.findByRole('button', { name: 'Remove from Watch later' }),
    ).toBeVisible();

    // Fill note, manual timestamp, and Watched flag, then save.
    await fireEvent.changeText(
      study.getByLabelText('Video study notes'),
      'Derivatives measure local rate of change.',
    );
    await fireEvent.changeText(
      study.getByLabelText('Manual timestamp (mm:ss)'),
      '05:30',
    );
    await fireEvent.press(study.getByRole('button', { name: 'Watched' }));
    await fireEvent.press(
      study.getByRole('button', { name: 'Save study note' }),
    );
    expect(await study.findByText('Study note saved.')).toBeVisible();
    expect(savedNote).toEqual({
      text: 'Derivatives measure local rate of change.',
      seconds: 330,
      watched: true,
      practiced: false,
    });

    // Delete saved note cleanly.
    await fireEvent.press(
      await study.findByRole('button', { name: 'Delete study note' }),
    );
    expect(await study.findByText('Study note deleted.')).toBeVisible();
    expect(savedNote).toBeNull();
  }, 90_000);

  it('retains unsaved draft on study_conflict and lets the user explicitly reload the account copy', async () => {
    let remoteNote = {
      text: 'Updated from another device.',
      seconds: 120,
      watched: true,
      practiced: true,
    };
    let getCount = 0;

    globalThis.fetch = jest.fn(
      async (input: string | URL | Request, init?: RequestInit) => {
        const url = new URL(
          typeof input === 'string' ? input : input.toString(),
        );
        const method = init?.method ?? 'GET';
        if (url.pathname === '/v1/me') {
          return jsonResponse({ user_id: 'user-mobile-1' });
        }
        if (url.pathname === '/v2/interests') {
          return jsonResponse({
            status: 'selected',
            subjects: ['Mathematics'],
          });
        }
        if (url.pathname === '/v2/library') {
          return jsonResponse({ items: [], next_cursor: null });
        }
        if (url.pathname === '/v2/resources/m-calculus') {
          return jsonResponse(videoResource);
        }
        if (url.pathname === '/v2/study/queue') {
          return jsonResponse({ revision: null, ids: [] });
        }
        if (url.pathname === '/v2/study/notes/m-calculus') {
          if (method === 'GET') {
            getCount += 1;
            if (getCount === 1) {
              return jsonResponse({ revision: null, note: null });
            }
            return jsonResponse({ revision: REV_2, note: remoteNote });
          }
          return jsonResponse(
            {
              error: {
                code: 'study_conflict',
                message: 'Study data changed.',
                request_id: '44444444-4444-4444-8444-444444444444',
                retryable: false,
              },
            },
            409,
          );
        }
        return jsonResponse({ items: [videoResource], next_cursor: null });
      },
    ) as typeof fetch;

    await renderRouter('./src/app', { initialUrl: '/resources/m-calculus' });
    const detail = within(await screen.findByTestId('resource-detail'));
    const study = within(await detail.findByTestId('video-study'));

    const notesInput = await study.findByLabelText('Video study notes');
    await fireEvent.changeText(notesInput, 'My local draft before conflict');
    await fireEvent.press(
      study.getByRole('button', { name: 'Save study note' }),
    );

    // Conflict message shown and local draft is preserved!
    expect(await study.findByText(/changed on another device/i)).toBeVisible();
    expect(
      study.getByDisplayValue('My local draft before conflict'),
    ).toBeVisible();

    // Explicit Reload account copy replaces draft with server state.
    await fireEvent.press(
      study.getByRole('button', { name: 'Reload account copy' }),
    );
    expect(
      await study.findByDisplayValue('Updated from another device.'),
    ).toBeVisible();
  });

  it('does not render Video Study on non-Video resources', async () => {
    globalThis.fetch = jest.fn(async (input: string | URL | Request) => {
      const url = new URL(typeof input === 'string' ? input : input.toString());
      if (url.pathname === '/v1/me') {
        return jsonResponse({ user_id: 'user-mobile-1' });
      }
      if (url.pathname === '/v2/interests') {
        return jsonResponse({ status: 'selected', subjects: ['Physics'] });
      }
      if (url.pathname === '/v2/library') {
        return jsonResponse({ items: [], next_cursor: null });
      }
      if (url.pathname === '/v2/resources/p-atoms') {
        return jsonResponse(chapterResource);
      }
      return jsonResponse({ items: [chapterResource], next_cursor: null });
    }) as typeof fetch;

    await renderRouter('./src/app', { initialUrl: '/resources/p-atoms' });
    const detail = within(await screen.findByTestId('resource-detail'));
    expect(await detail.findByText('Atoms in Motion')).toBeVisible();
    expect(detail.queryByTestId('video-study')).toBeNull();
  });
});
