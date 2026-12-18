import {
  fireEvent,
  renderRouter,
  screen,
  waitFor,
  within,
} from 'expo-router/testing-library';
import * as SecureStore from 'expo-secure-store';
import { Linking } from 'react-native';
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

const videoOne: CatalogEntry = {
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

const videoTwo: CatalogEntry = {
  id: 'p-relativity',
  title: 'Spacetime Diagrams',
  source: 'MinutePhysics',
  publisher: 'MinutePhysics',
  kind: 'Video',
  topic: 'Physics',
  secondary_subjects: ['Mathematics'],
  url: 'https://www.youtube.com/watch?v=1rLWVZVWfdY',
  description: 'Visualizing Lorentz transformations.',
  note: 'Short lecture',
  cover: null,
};

const REV_1 = '11111111-1111-4111-8111-111111111111';
const REV_2 = '22222222-2222-4222-8222-222222222222';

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

describe('mobile state-of-the-art Learn & Study workspace (M3-02m)', () => {
  const originalApiOrigin = process.env.EXPO_PUBLIC_API_ORIGIN;
  const originalAuthOrigin = process.env.EXPO_PUBLIC_AUTH_ORIGIN;
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    jest.clearAllMocks();
    delete process.env.EXPO_PUBLIC_API_ORIGIN;
    delete process.env.EXPO_PUBLIC_AUTH_ORIGIN;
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

  it('navigates Lesson/Curriculum/Notes & Review, runs practice check + secant micro-lab, opens reading link, and tracks reversible progress', async () => {
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    await renderRouter('./src/app', { initialUrl: '/learn' });

    const learn = within(await screen.findByTestId('page-learn'));
    expect(learn.getByText('Make room for understanding.')).toBeVisible();
    expect(learn.getByText('0 of 5 lessons completed')).toBeVisible();

    // 1. Practice check: wrong answer adds to Review; correct answer clears retry.
    const practiceInput = learn.getByLabelText('Practice answer');
    await fireEvent.changeText(practiceInput, '5');
    await fireEvent.press(learn.getByRole('button', { name: 'Check answer' }));
    expect(await learn.findByText(/Not quite/i)).toBeVisible();

    // Write reflection and flag revisit on Lesson 1.
    await fireEvent.changeText(
      learn.getByLabelText('Lesson reflection notes'),
      'Check how 2t + 1 shifts the intercept.',
    );
    await fireEvent.press(
      learn.getByRole('button', { name: 'Flag lesson to revisit' }),
    );
    await fireEvent.press(
      learn.getByRole('button', { name: 'Mark lesson completed' }),
    );
    expect(learn.getByText('1 of 5 lessons completed')).toBeVisible();

    // Open primary reading HTTPS link.
    await fireEvent.press(
      learn.getByRole('link', {
        name: 'Open reading: Functions and Function Notation',
      }),
    );
    await waitFor(() =>
      expect(open).toHaveBeenCalledWith(
        'https://openstax.org/books/precalculus-2e/pages/1-1-functions-and-function-notation',
      ),
    );

    // 2. Switch to Notes & Review tab and confirm transparent review reasons + reflection appear.
    await fireEvent.press(learn.getByRole('tab', { name: 'Notes & Review' }));
    expect(await learn.findByText(/You chose to revisit this\./)).toBeVisible();
    expect(
      learn.getByText(/The last example needs another try\./),
    ).toBeVisible();
    expect(
      learn.getByText('Check how 2t + 1 shifts the intercept.'),
    ).toBeVisible();

    // 3. Switch to Curriculum tab and jump directly to Lesson 3 interactive secant micro-lab.
    await fireEvent.press(learn.getByRole('tab', { name: 'Curriculum' }));
    await fireEvent.press(
      await learn.findByRole('button', {
        name: /Lesson 3: Look through a smaller window/i,
      }),
    );

    // Interactive h = 0.01 window button updates average rate to 4.01.
    await fireEvent.press(
      await learn.findByRole('button', { name: 'Interval h = 0.01' }),
    );
    expect(await learn.findByText(/Average rate: 4\.01/)).toBeVisible();
  }, 90_000);

  it('displays and reorders the signed-in Watch later study queue inside the Curriculum tab', async () => {
    process.env.EXPO_PUBLIC_API_ORIGIN = 'https://api.test';
    process.env.EXPO_PUBLIC_AUTH_ORIGIN = 'https://web.test';
    (SecureStore.getItemAsync as jest.Mock).mockResolvedValue(
      'verified_mobile_token_123',
    );
    (SecureStore.deleteItemAsync as jest.Mock).mockResolvedValue(undefined);

    let queueIds = ['m-calculus', 'p-relativity'];
    let queueRev = REV_1;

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
          return jsonResponse({ status: 'selected', subjects: ['Physics'] });
        }
        if (url.pathname === '/v2/library') {
          return jsonResponse({
            items: [
              { id: 'm-calculus', resource: videoOne },
              { id: 'p-relativity', resource: videoTwo },
            ],
            next_cursor: null,
          });
        }
        if (url.pathname === '/v2/study/queue') {
          if (method === 'PUT') {
            const body = JSON.parse(String(init?.body ?? '{}')) as {
              ids: string[];
            };
            queueIds = body.ids;
            queueRev = REV_2;
          }
          return jsonResponse({ revision: queueRev, ids: queueIds });
        }
        return jsonResponse({ items: [videoOne, videoTwo], next_cursor: null });
      },
    ) as typeof fetch;

    await renderRouter('./src/app', { initialUrl: '/learn' });
    const learn = within(await screen.findByTestId('page-learn'));

    await fireEvent.press(learn.getByRole('tab', { name: 'Curriculum' }));
    expect(await learn.findByText('Watch later queue')).toBeVisible();
    expect(await learn.findByText(/The Essence of Calculus/)).toBeVisible();
    expect(learn.getByText(/Spacetime Diagrams/)).toBeVisible();

    // Move second video up in the Watch later queue.
    await fireEvent.press(
      learn.getByRole('button', {
        name: 'Move Spacetime Diagrams up in Watch later',
      }),
    );
    await waitFor(() =>
      expect(queueIds).toEqual(['p-relativity', 'm-calculus']),
    );
  });

  it('syncs signed-in Learn progress explicitly, preserves local draft on 409 conflict, and reloads the account copy on demand', async () => {
    process.env.EXPO_PUBLIC_API_ORIGIN = 'https://api.test';
    process.env.EXPO_PUBLIC_AUTH_ORIGIN = 'https://web.test';
    (SecureStore.getItemAsync as jest.Mock).mockResolvedValue(
      'verified_mobile_token_123',
    );
    (SecureStore.deleteItemAsync as jest.Mock).mockResolvedValue(undefined);

    const serverRecord = {
      version: 'draft-1',
      current: 'functions',
      steps: {
        functions: { status: 'completed', practice: 'correct' },
        'average-change': { status: 'planned', practice: 'not-tried' },
        'limiting-rate': { status: 'planned', practice: 'not-tried' },
        accumulation: { status: 'planned', practice: 'not-tried' },
        motion: { status: 'planned', practice: 'not-tried' },
      },
      notebook: {
        functions: {
          reflection: 'Synced from web desk.',
          confidence: 'comfortable',
          revisit: false,
        },
        'average-change': {
          reflection: '',
          confidence: 'unset',
          revisit: false,
        },
        'limiting-rate': {
          reflection: '',
          confidence: 'unset',
          revisit: false,
        },
        accumulation: { reflection: '', confidence: 'unset', revisit: false },
        motion: { reflection: '', confidence: 'unset', revisit: false },
      },
    };
    let conflictOnPut = true;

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
          return jsonResponse({ status: 'selected', subjects: ['Physics'] });
        }
        if (url.pathname === '/v2/library') {
          return jsonResponse({ items: [], next_cursor: null });
        }
        if (url.pathname === '/v2/study/queue') {
          return jsonResponse({ revision: null, ids: [] });
        }
        if (url.pathname === '/v2/learn/paths/functions-to-motion') {
          if (method === 'PUT' && conflictOnPut) {
            conflictOnPut = false;
            return jsonResponse(
              {
                error: {
                  code: 'learn_conflict',
                  message: 'Learning path progress changed.',
                  request_id: REV_1,
                  retryable: false,
                },
              },
              409,
            );
          }
          return jsonResponse({ revision: REV_2, record: serverRecord });
        }
        return jsonResponse({ items: [], next_cursor: null });
      },
    ) as typeof fetch;

    await renderRouter('./src/app', { initialUrl: '/learn' });
    const learn = within(await screen.findByTestId('page-learn'));

    // Author a local draft note before syncing.
    await fireEvent.changeText(
      learn.getByLabelText('Lesson reflection notes'),
      'Local mobile draft note.',
    );

    // Switch to Notes & Review and explicitly save -> server returns 409 learn_conflict.
    await fireEvent.press(learn.getByRole('tab', { name: 'Notes & Review' }));
    await fireEvent.press(
      await learn.findByRole('button', { name: 'Save path to account' }),
    );

    expect(
      await learn.findByText(/Your account copy changed elsewhere/i),
    ).toBeVisible();
    // Local draft must remain preserved on conflict!
    expect(learn.getByText('Local mobile draft note.')).toBeVisible();

    // User explicitly clicks Reload account copy -> server state replaces local draft.
    await fireEvent.press(
      learn.getByRole('button', { name: 'Reload account path copy' }),
    );
    expect(await learn.findByText('Synced from web desk.')).toBeVisible();
    expect(learn.getByText('1 of 5 lessons completed')).toBeVisible();
  });
});
