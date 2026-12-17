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

const sampleEvidence = {
  protocol_version: 'evidence-read-v1',
  resource_id: 'p-atoms',
  status: 'evidence',
  citations: [
    {
      passage_id: 'a'.repeat(64),
      source_id: 'feynman-vol1',
      title: 'Atoms in Motion',
      author: 'Richard P. Feynman',
      url: 'https://www.feynmanlectures.caltech.edu/I_01.html',
      license_label: 'Publisher web edition',
      license_url: null,
      attribution_notice: 'Caltech / Feynman Lectures website.',
      changes_notice: 'Unmodified short quotation.',
      version: 'v1',
      checksum: 'b'.repeat(64),
      normalization_version: 'nfc-lf-v1',
      start: 0,
      end: 120,
      line_start: 1,
      line_end: 3,
      quote:
        'All things are made of atoms, little particles moving in perpetual motion.',
    },
  ],
  retriever_version: 'lexical-overlap-v1',
  limitations: [
    'Quotations are limited to reviewed passages for this single resource.',
  ],
  request_id: '22222222-2222-4222-8222-222222222222',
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

describe('mobile resource research deep-dive UI (M2-04m)', () => {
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

  it('asks a resource question, renders validated citations and limitations, and opens citation links', async () => {
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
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
        return jsonResponse(sampleResource);
      }
      if (url.pathname === '/v2/evidence/search') {
        return jsonResponse(sampleEvidence);
      }
      return jsonResponse({ items: [sampleResource], next_cursor: null });
    }) as typeof fetch;

    await renderRouter('./src/app', { initialUrl: '/resources/p-atoms' });
    const detail = within(await screen.findByTestId('resource-detail'));
    const input = await detail.findByLabelText(
      'Ask a question about this resource',
    );
    await fireEvent.changeText(input, 'What are all things made of?');
    await fireEvent.press(
      detail.getByRole('button', { name: 'Search source evidence' }),
    );

    expect(
      await detail.findByText(/All things are made of atoms/),
    ).toBeVisible();
    expect(
      detail.getByText(/Quotations are limited to reviewed passages/),
    ).toBeVisible();

    await fireEvent.press(
      detail.getByRole('link', {
        name: 'Open citation source: Atoms in Motion',
      }),
    );
    await waitFor(() =>
      expect(open).toHaveBeenCalledWith(
        'https://www.feynmanlectures.caltech.edu/I_01.html',
      ),
    );
  }, 90_000);

  it('supports cancellation of an in-flight search and Retry after transient unavailability', async () => {
    let evidenceAttempt = 0;
    globalThis.fetch = jest.fn(
      async (input: string | URL | Request, init?: RequestInit) => {
        const url = new URL(
          typeof input === 'string' ? input : input.toString(),
        );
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
          return jsonResponse(sampleResource);
        }
        if (url.pathname === '/v2/evidence/search') {
          evidenceAttempt += 1;
          if (evidenceAttempt === 1) {
            return await new Promise<Response>((_resolve, reject) => {
              init?.signal?.addEventListener('abort', () =>
                reject(new Error('aborted')),
              );
            });
          }
          if (evidenceAttempt === 2) {
            return jsonResponse(
              {
                error: {
                  code: 'evidence_unavailable',
                  message: 'Research is unavailable.',
                  request_id: '33333333-3333-4333-8333-333333333333',
                  retryable: true,
                },
              },
              503,
            );
          }
          return jsonResponse(sampleEvidence);
        }
        return jsonResponse({ items: [sampleResource], next_cursor: null });
      },
    ) as typeof fetch;

    await renderRouter('./src/app', { initialUrl: '/resources/p-atoms' });
    const detail = within(await screen.findByTestId('resource-detail'));
    const input = await detail.findByLabelText(
      'Ask a question about this resource',
    );
    await fireEvent.changeText(input, 'Explain atomic motion');
    await fireEvent.press(
      detail.getByRole('button', { name: 'Search source evidence' }),
    );

    // 1. Cancel in-flight request.
    await fireEvent.press(
      await detail.findByRole('button', { name: 'Cancel research search' }),
    );
    expect(await detail.findByText('Search cancelled.')).toBeVisible();

    // 2. Retry hits 503 unavailable -> displays honest Retry state.
    await fireEvent.press(
      detail.getByRole('button', { name: 'Retry research search' }),
    );
    expect(
      await detail.findByText('Source research is unavailable right now.'),
    ).toBeVisible();

    // 3. Second Retry succeeds and shows citations.
    await fireEvent.press(
      detail.getByRole('button', { name: 'Retry research search' }),
    );
    expect(
      await detail.findByText(/All things are made of atoms/),
    ).toBeVisible();
  });
});
