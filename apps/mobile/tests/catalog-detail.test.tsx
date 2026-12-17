import {
  fireEvent,
  renderRouter,
  screen,
  within,
  waitFor,
} from 'expo-router/testing-library';
import { Linking } from 'react-native';
import type { CatalogEntry } from '@polymatik/domain-types/catalog-v2';
import { encodeCatalogCursor } from '@polymatik/domain-types/catalog-v2';

const liveCatalog: readonly CatalogEntry[] = [
  {
    id: 'p-feynman-atoms',
    title: 'Atoms in Motion',
    source: 'The Feynman Lectures on Physics',
    publisher: 'Caltech',
    kind: 'Chapter',
    topic: 'Physics',
    secondary_subjects: ['Chemistry'],
    url: 'https://www.feynmanlectures.caltech.edu/I_01.html',
    description:
      'An introduction to atomic motion, matter, and scientific observation.',
    note: 'Volume I · Chapter 1',
    cover: null,
  },
  {
    id: 'm-3b1b-calculus',
    title: 'The Essence of Calculus',
    source: '3Blue1Brown',
    publisher: '3Blue1Brown',
    kind: 'Video',
    topic: 'Mathematics',
    secondary_subjects: ['Physics'],
    url: 'https://www.youtube.com/watch?v=WUvTyaaNkzM',
    description:
      'Visual intuition for derivatives, integrals, and the fundamental theorem.',
    note: 'Visual lecture series',
    cover: null,
  },
  {
    id: 'e-structures',
    title: 'Structures: Or Why Things Do Not Fall Down',
    source: 'MIT OpenCourseWare',
    publisher: 'MIT',
    kind: 'Course',
    topic: 'Engineering',
    secondary_subjects: ['Physics'],
    url: 'https://ocw.mit.edu/courses/structures/',
    description: 'Tension, compression, and load paths in engineered systems.',
    note: 'Engineering fundamentals',
    cover: null,
  },
];

const page1Items: readonly CatalogEntry[] = [
  liveCatalog[0]!,
  liveCatalog[1]!,
  ...Array.from(
    { length: 8 },
    (_, index): CatalogEntry => ({
      id: `c-filler-${index + 1}`,
      title: `Computing Primer ${index + 1}`,
      source: 'Open Systems Archive',
      publisher: 'Open Systems',
      kind: 'Article',
      topic: 'Computing',
      secondary_subjects: [],
      url: `https://example.org/computing-primer-${index + 1}`,
      description:
        'Foundational reading in computing systems and abstractions.',
      note: `Part ${index + 1}`,
      cover: null,
    }),
  ),
];

function mockCatalogResponse(body: unknown, status = 200) {
  const bytes = new TextEncoder().encode(JSON.stringify(body));
  return {
    ok: status >= 200 && status < 300,
    status,
    type: 'basic',
    body: new ReadableStream({
      start(controller) {
        controller.enqueue(bytes);
        controller.close();
      },
    }),
  } as unknown as Response;
}

describe('mobile Catalog v2, format filters, and native resource details', () => {
  const originalOrigin = process.env.EXPO_PUBLIC_API_ORIGIN;
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    if (originalOrigin === undefined) {
      delete process.env.EXPO_PUBLIC_API_ORIGIN;
    } else {
      process.env.EXPO_PUBLIC_API_ORIGIN = originalOrigin;
    }
    globalThis.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it('filters by content type and opens a native resource detail screen offline', async () => {
    delete process.env.EXPO_PUBLIC_API_ORIGIN;
    const rendered = await renderRouter('./src/app', { initialUrl: '/' });
    const tab = within(await screen.findByTestId('discovery-discover'));
    expect(await tab.findByText('Let curiosity take the lead.')).toBeVisible();

    await fireEvent.press(tab.getByRole('button', { name: 'Interactive' }));
    expect(
      tab.getByRole('link', { name: 'View details for Seeing Theory' }),
    ).toBeVisible();
    expect(tab.queryByText('Atoms in Motion')).toBeNull();

    await fireEvent.press(
      tab.getByRole('link', { name: 'View details for Seeing Theory' }),
    );
    await waitFor(() =>
      expect(rendered.getPathname()).toBe('/resources/theory'),
    );
    const detail = within(await screen.findByTestId('resource-detail'));
    expect(detail.getByRole('header', { name: 'Seeing Theory' })).toBeVisible();
    expect(detail.getByText('Brown University')).toBeVisible();
    expect(detail.getByText('Archived resource')).toBeVisible();

    await fireEvent.press(
      detail.getByRole('button', {
        name: 'Save Seeing Theory for this session',
      }),
    );
    expect(
      detail.getByRole('button', {
        name: 'Remove Seeing Theory from session Library',
      }),
    ).toBeVisible();
  }, 90_000);

  it('recovers cleanly on unknown or invalid resource detail IDs', async () => {
    delete process.env.EXPO_PUBLIC_API_ORIGIN;
    const rendered = await renderRouter('./src/app', {
      initialUrl: '/resources/unknown-item',
    });
    expect(await screen.findByText('Resource not found.')).toBeVisible();
    await fireEvent.press(
      screen.getByRole('link', { name: 'Back to Discover' }),
    );
    await waitFor(() => expect(rendered.getPathname()).toBe('/'));
  });

  it('loads live Catalog v2 pages, combines subject/format filters, paginates, and opens live detail', async () => {
    process.env.EXPO_PUBLIC_API_ORIGIN = 'https://api.test';
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    const cursor1 = encodeCatalogCursor(
      { sort_order: 9, id: 'c-filler-8' },
      { limit: 10, subject: null, kind: null, q: null, after: null },
    );

    globalThis.fetch = jest.fn(async (input: string | URL | Request) => {
      const url = new URL(typeof input === 'string' ? input : input.toString());
      if (url.pathname === '/v2/resources') {
        const subject = url.searchParams.get('subject');
        const kind = url.searchParams.get('kind');
        const cursor = url.searchParams.get('cursor');
        if (subject === 'Mathematics' && kind === 'Video') {
          return mockCatalogResponse({
            items: [liveCatalog[1]],
            next_cursor: null,
          });
        }
        if (cursor === cursor1) {
          return mockCatalogResponse({
            items: [liveCatalog[2]],
            next_cursor: null,
          });
        }
        return mockCatalogResponse({
          items: page1Items,
          next_cursor: cursor1,
        });
      }
      if (url.pathname === '/v2/resources/m-3b1b-calculus') {
        return mockCatalogResponse(liveCatalog[1]);
      }
      return mockCatalogResponse(
        {
          error: {
            code: 'not_found',
            message: 'Not found',
            request_id: '11111111-1111-4111-8111-111111111111',
            retryable: false,
          },
        },
        404,
      );
    }) as typeof fetch;

    const rendered = await renderRouter('./src/app', { initialUrl: '/' });
    const tab = within(await screen.findByTestId('discovery-discover'));
    expect(await tab.findByText('The Essence of Calculus')).toBeVisible();
    expect(tab.getByRole('button', { name: 'Engineering' })).toBeVisible();
    expect(tab.getByRole('button', { name: 'Video' })).toBeVisible();

    // Cursor pagination appends page 2 cleanly inside the virtualized list.
    expect(tab.getByText('10 resources shown')).toBeVisible();
    await fireEvent.press(
      tab.getByRole('button', { name: 'Load more resources' }),
    );
    expect(await tab.findByText('11 resources')).toBeVisible();
    expect(
      tab.queryByRole('button', { name: 'Load more resources' }),
    ).toBeNull();

    // Combined subject + format filter triggers API reload.
    await fireEvent.press(tab.getByRole('button', { name: 'Mathematics' }));
    await fireEvent.press(tab.getByRole('button', { name: 'Video' }));
    expect(await tab.findByText('1 resource')).toBeVisible();
    expect(tab.getByText('The Essence of Calculus')).toBeVisible();

    // Navigate to Video resource detail and open original source.
    await fireEvent.press(
      tab.getByRole('link', {
        name: 'View details for The Essence of Calculus',
      }),
    );
    await waitFor(() =>
      expect(rendered.getPathname()).toBe('/resources/m-3b1b-calculus'),
    );
    const detail = within(await screen.findByTestId('resource-detail'));
    expect(detail.getByText('Visual lecture series')).toBeVisible();
    expect(detail.getAllByText('3Blue1Brown').length).toBeGreaterThanOrEqual(1);
    expect(
      detail.getByText(/opens directly at its original source/i),
    ).toBeVisible();
    await fireEvent.press(
      detail.getByRole('link', {
        name: 'Open The Essence of Calculus at the original source',
      }),
    );
    await waitFor(() =>
      expect(open).toHaveBeenCalledWith(
        'https://www.youtube.com/watch?v=WUvTyaaNkzM',
      ),
    );
  });

  it('shows honest unavailable state with Retry when the catalog API fails', async () => {
    process.env.EXPO_PUBLIC_API_ORIGIN = 'https://api.test';
    let attempt = 0;
    globalThis.fetch = jest.fn(async () => {
      attempt += 1;
      if (attempt === 1) throw new Error('network error');
      return mockCatalogResponse({
        items: [liveCatalog[0]],
        next_cursor: null,
      });
    }) as typeof fetch;

    await renderRouter('./src/app', { initialUrl: '/' });
    const tab = within(await screen.findByTestId('discovery-discover'));
    expect(
      await tab.findByText('The catalog could not be reached right now.'),
    ).toBeVisible();
    await fireEvent.press(tab.getByRole('button', { name: 'Retry catalog' }));
    expect(await tab.findByText('Atoms in Motion')).toBeVisible();
  });
});
