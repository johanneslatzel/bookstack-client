import { describe, it, expect, vi, afterEach } from 'vitest';
import { Entity } from '../../src/lib/client.js';
import {
    config,
    json,
    makeClient,
    BOOK_ROW,
    BOOK_ROW_2,
    PAGE_ROW,
    PAGE_ROW_2,
    PAGE_ROW_3,
    fetchMock,
} from '../helper/client.js';

afterEach(() => {
    vi.restoreAllMocks();
});

describe('caching and typed reads', () => {
    it('caches the book list per instance', async () => {
        const fetchFn = vi
            .fn<typeof fetch>()
            .mockResolvedValue(json({ data: [BOOK_ROW, { id: 2 }], total: 2 }));
        const client = makeClient(fetchFn);
        const first = await client.listBooks();
        const second = await client.listBooks();
        expect(first).toEqual([
            { id: 1, name: 'Alpha', slug: 'alpha', updatedAt: '2026-01-01' },
            { id: 2, name: '', slug: '', updatedAt: '' },
        ]);
        expect(second).toBe(first);
        expect(fetchFn).toHaveBeenCalledTimes(1);
        expect(String(fetchFn.mock.calls[0]![0])).toContain('/api/books?count=500&offset=0');
    });

    it('coalesces concurrent book list reads', async () => {
        const resolvers: Array<(response: Response) => void> = [];
        const fetchFn = vi.fn<typeof fetch>(
            () => new Promise<Response>((resolve) => resolvers.push(resolve)),
        );
        const client = makeClient(fetchFn);
        const first = client.listBooks();
        const second = client.listBooks();
        await vi.waitFor(() => expect(fetchFn).toHaveBeenCalledTimes(1));
        resolvers[0]!(json({ data: [BOOK_ROW], total: 1 }));
        const [a, b] = await Promise.all([first, second]);
        expect(a).toBe(b);
        expect(fetchFn).toHaveBeenCalledTimes(1);
    });

    it('returns immutable book and page snapshots', async () => {
        const client = makeClient(fetchMock({}));
        const books = await client.listBooks();
        expect(Object.isFrozen(books)).toBe(true);
        expect(Object.isFrozen(books[0])).toBe(true);
        const pages = await client.listAllPages();
        expect(Object.isFrozen(pages)).toBe(true);
        expect(Object.isFrozen(pages[0])).toBe(true);
    });

    it('caches the page list per instance', async () => {
        const fetchFn = vi
            .fn<typeof fetch>()
            .mockResolvedValue(json({ data: [PAGE_ROW, { id: 2 }], total: 2 }));
        const client = makeClient(fetchFn);
        const pages = await client.listAllPages();
        await client.listAllPages();
        expect(pages).toEqual([
            { id: 1, name: 'P1', slug: 'p1', updatedAt: '2026-01-01', bookId: 1 },
            { id: 2, name: '', slug: '', updatedAt: '', bookId: 0 },
        ]);
        expect(fetchFn).toHaveBeenCalledTimes(1);
    });

    it('caches page details', async () => {
        const fetchFn = vi
            .fn<typeof fetch>()
            .mockResolvedValue(json({ id: 9, name: 'P', slug: 'p', markdown: 'x' }));
        const client = makeClient(fetchFn);
        expect(await client.getPage(9)).toEqual({ id: 9, name: 'P', slug: 'p', markdown: 'x' });
        await client.getPage(9);
        expect(fetchFn).toHaveBeenCalledTimes(1);
    });

    it('caches page details through getPageDetail', async () => {
        const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(
            json({
                id: 9,
                name: 'P',
                raw_html: '<p>x</p>',
                editor: 'wysiwyg',
                updated_at: '2026-12-01T10:00:00Z',
                revision_count: 2,
            }),
        );
        const client = makeClient(fetchFn);
        expect(await client.getPageDetail(9)).toMatchObject({
            raw_html: '<p>x</p>',
            editor: 'wysiwyg',
            updated_at: '2026-12-01T10:00:00Z',
            revision_count: 2,
        });
        await client.getPageDetail(9);
        expect(fetchFn).toHaveBeenCalledTimes(1);
    });

    it('does not cache a read that started before clearCache', async () => {
        const resolvers: Array<(response: Response) => void> = [];
        const fetchFn = vi.fn<typeof fetch>(
            () => new Promise<Response>((resolve) => resolvers.push(resolve)),
        );
        const client = makeClient(fetchFn);
        const first = client.listBooks();
        await vi.waitFor(() => expect(fetchFn).toHaveBeenCalledTimes(1));
        client.clearCache();
        resolvers[0]!(json({ data: [BOOK_ROW], total: 1 }));
        await first;
        const second = client.listBooks();
        await vi.waitFor(() => expect(fetchFn).toHaveBeenCalledTimes(2));
        resolvers[1]!(json({ data: [BOOK_ROW], total: 1 }));
        expect(await second).toHaveLength(1);
    });

    it('refreshes cached reads after the TTL', async () => {
        vi.useFakeTimers();
        vi.setSystemTime(0);
        try {
            const fetchFn = vi
                .fn<typeof fetch>()
                .mockImplementation(async () => json({ data: [BOOK_ROW], total: 1 }));
            const client = makeClient(fetchFn, { cacheTtlMs: 1000 });
            await client.listBooks();
            await client.listBooks();
            expect(fetchFn).toHaveBeenCalledTimes(1);
            vi.setSystemTime(1001);
            await client.listBooks();
            expect(fetchFn).toHaveBeenCalledTimes(2);
        } finally {
            vi.useRealTimers();
        }
    });

    it('keeps caches when only non-connection settings change', async () => {
        const fetchFn = vi
            .fn<typeof fetch>()
            .mockImplementation(async () => json({ data: [BOOK_ROW], total: 1 }));
        const client = makeClient(fetchFn);
        await client.listBooks();
        client.setConfig({ ...client.currentConfig, timeoutMs: 2000 });
        await client.listBooks();
        expect(fetchFn).toHaveBeenCalledTimes(1);
        client.setConfig({ ...client.currentConfig, cacheTtlMs: 0 });
        await client.listBooks();
        expect(fetchFn).toHaveBeenCalledTimes(2);
        client.setConfig({ ...client.currentConfig, cacheMaxPageDetails: 5 });
        await client.listBooks();
        expect(fetchFn).toHaveBeenCalledTimes(3);
    });

    it('clears cached reads when the token changes', async () => {
        const fetchFn = vi
            .fn<typeof fetch>()
            .mockImplementation(async () => json({ data: [BOOK_ROW], total: 1 }));
        const client = makeClient(fetchFn);
        await client.listBooks();
        client.setConfig({ ...client.currentConfig, tokenId: 'other' });
        await client.listBooks();
        expect(fetchFn).toHaveBeenCalledTimes(2);
        client.setConfig({ ...client.currentConfig, tokenSecret: 'other' });
        await client.listBooks();
        expect(fetchFn).toHaveBeenCalledTimes(3);
    });

    it('clears cached reads when the config changes', async () => {
        const fetchFn = vi
            .fn<typeof fetch>()
            .mockImplementation(async () => json({ data: [BOOK_ROW], total: 1 }));
        const client = makeClient(fetchFn);
        await client.listBooks();
        client.setConfig(config({ baseUrl: 'http://other.local' }));
        await client.listBooks();
        expect(fetchFn).toHaveBeenCalledTimes(2);
        expect(String(fetchFn.mock.calls[1]![0])).toContain('http://other.local/api/books');
    });

    it('clears cached reads after writes', async () => {
        const fetchFn = vi.fn<typeof fetch>().mockImplementation(async () => json({ id: 1 }));
        const client = makeClient(fetchFn);
        const clear = vi.spyOn(client, 'clearCache');
        await client.create(Entity.Book, { name: 'x' });
        await client.update(Entity.Book, 1, { name: 'y' });
        await client.remove(Entity.Book, 1);
        expect(clear).toHaveBeenCalledTimes(3);
    });

    it('caches page details by slug', async () => {
        const fetchFn = vi
            .fn<typeof fetch>()
            .mockResolvedValue(json({ id: 9, name: 'P', slug: 'p', markdown: 'x' }));
        const client = makeClient(fetchFn);
        await client.getPage('p');
        await client.getPage('p');
        expect(fetchFn).toHaveBeenCalledTimes(1);
    });

    it('reads a page by slug and caches it under the id', async () => {
        const fetchFn = vi
            .fn<typeof fetch>()
            .mockResolvedValue(json({ id: 9, name: 'P', slug: 'p', markdown: 'x' }));
        const client = makeClient(fetchFn);
        expect(await client.getPage('p')).toEqual({ id: 9, name: 'P', slug: 'p', markdown: 'x' });
        await client.getPage('9');
        expect(fetchFn).toHaveBeenCalledTimes(1);
        expect(String(fetchFn.mock.calls[0]![0])).toBe('http://wiki.local/api/pages/p');
    });

    it('resolves book slugs through the cached book list', async () => {
        const fetchFn = vi
            .fn<typeof fetch>()
            .mockResolvedValueOnce(json({ data: [BOOK_ROW, BOOK_ROW_2], total: 2 }))
            .mockResolvedValue(json({ data: [PAGE_ROW, PAGE_ROW_2, PAGE_ROW_3], total: 3 }));
        const client = makeClient(fetchFn);
        const pages = await client.listBookPages('alpha');
        expect(pages.map((p) => p.id)).toEqual([1, 2]);
        await client.listBookPages('alpha');
        expect(fetchFn).toHaveBeenCalledTimes(2);
    });

    it('accepts numeric book ids without listing books', async () => {
        const fetchFn = vi
            .fn<typeof fetch>()
            .mockResolvedValue(json({ data: [PAGE_ROW, PAGE_ROW_2, PAGE_ROW_3], total: 3 }));
        const client = makeClient(fetchFn);
        const pages = await client.listBookPages(2);
        expect(pages.map((p) => p.id)).toEqual([3]);
        const byString = await client.listBookPages('2');
        expect(byString.map((p) => p.id)).toEqual([3]);
        expect(fetchFn).toHaveBeenCalledTimes(1);
    });

    it('rejects unknown slugs', async () => {
        const fetchFn = vi
            .fn<typeof fetch>()
            .mockResolvedValue(json({ data: [BOOK_ROW], total: 1 }));
        const client = makeClient(fetchFn);
        await expect(client.listBookPages('nope')).rejects.toThrow(
            'BookStack book not found: nope',
        );
    });

    it('fills missing page fields', async () => {
        const fetchFn = vi
            .fn<typeof fetch>()
            .mockImplementation(async () => json({ markdown: 'md' }));
        const client = makeClient(fetchFn);
        expect(await client.getPage('p')).toEqual({
            id: 0,
            name: '',
            slug: '',
            markdown: 'md',
        });
    });
});

describe('listAll pagination', () => {
    it('reads a full collection across pages', async () => {
        const fetchFn = vi
            .fn<typeof fetch>()
            .mockResolvedValueOnce(json({ data: [BOOK_ROW], total: 3 }))
            .mockResolvedValueOnce(
                json({ data: [BOOK_ROW_2, { id: 3, name: 'Gamma', slug: 'gamma' }], total: 3 }),
            );
        const client = makeClient(fetchFn);
        const rows = await client.listAll(Entity.Book);
        expect(rows).toHaveLength(3);
        expect(fetchFn).toHaveBeenCalledTimes(2);
        expect(String(fetchFn.mock.calls[0]![0])).toContain('offset=0');
        expect(String(fetchFn.mock.calls[1]![0])).toContain('offset=1');
    });

    it('stops on an empty page', async () => {
        const fetchFn = vi
            .fn<typeof fetch>()
            .mockResolvedValueOnce(json({ data: [BOOK_ROW], total: 2 }))
            .mockResolvedValueOnce(json({ data: [], total: 2 }));
        const client = makeClient(fetchFn);
        const rows = await client.listAll(Entity.Book);
        expect(rows).toHaveLength(1);
        expect(fetchFn).toHaveBeenCalledTimes(2);
    });

    it('continues while total is missing', async () => {
        const fetchFn = vi
            .fn<typeof fetch>()
            .mockResolvedValueOnce(json({ data: [BOOK_ROW] }))
            .mockResolvedValueOnce(json({ data: [] }));
        const client = makeClient(fetchFn);
        const rows = await client.listAll(Entity.Book);
        expect(rows).toEqual([BOOK_ROW]);
        expect(fetchFn).toHaveBeenCalledTimes(2);
    });

    it('drops rows without a positive id', async () => {
        const fetchFn = vi
            .fn<typeof fetch>()
            .mockResolvedValue(
                json({ data: [{ name: 'x' }, { id: 0 }, { id: 5, slug: 's' }], total: 3 }),
            );
        const client = makeClient(fetchFn);
        expect(await client.listAll(Entity.Book)).toEqual([{ id: 5, slug: 's' }]);
    });

    it('handles a list page without data', async () => {
        const fetchFn = vi.fn<typeof fetch>().mockImplementation(async () => json({}));
        const client = makeClient(fetchFn);
        expect(await client.listAll(Entity.Book)).toEqual([]);
    });

    it('handles a list page without total while reporting progress', async () => {
        const fetchFn = vi
            .fn<typeof fetch>()
            .mockImplementationOnce(async () => json({ data: [BOOK_ROW] }))
            .mockImplementationOnce(async () => json({ data: [] }));
        const reports: Array<{ label: string; done: number; total: number }> = [];
        const client = makeClient(fetchFn, { onProgress: (report) => reports.push(report) });
        expect(await client.listAll(Entity.Book)).toEqual([BOOK_ROW]);
        expect(reports).toEqual([{ label: 'books', done: 1, total: 0 }]);
    });
});

describe('page texts', () => {
    const DETAILS: Record<number, Record<string, unknown>> = {
        1: { id: 1, name: 'P1', slug: 'p1', markdown: 'md1', html: 'h1' },
        2: { id: 2, name: 'P2', slug: 'p2', markdown: '', html: '<p>h2</p>' },
        3: { id: 3, name: 'P3', slug: 'p3', markdown: 'md3' },
    };

    it('prefers markdown, falls back to html, returns empty when both are missing', async () => {
        const client = makeClient(fetchMock(DETAILS));
        expect((await client.getPage(1)).markdown).toBe('md1');
        expect((await client.getPage(2)).markdown).toBe('<p>h2</p>');
        const fetchFn = vi
            .fn<typeof fetch>()
            .mockImplementation(async () => json({ name: 'P', slug: 'p' }));
        const bare = makeClient(fetchFn);
        expect((await bare.getPage('p')).markdown).toBe('');
        await bare.getPage('p');
        expect(fetchFn).toHaveBeenCalledTimes(1);
    });

    it('returns page texts of one book with the markdown fallback', async () => {
        const client = makeClient(fetchMock(DETAILS));
        const texts = await client.bookPageTexts('alpha');
        expect(texts).toEqual([
            { id: 1, name: 'P1', slug: 'p1', text: 'md1' },
            { id: 2, name: 'P2', slug: 'p2', text: '<p>h2</p>' },
        ]);
    });

    it('shares the detail cache with allPageTexts', async () => {
        const fetchFn = fetchMock(DETAILS);
        const client = makeClient(fetchFn);
        await client.bookPageTexts('alpha');
        const all = await client.allPageTexts();
        expect(all.map((t) => t.id)).toEqual([1, 2, 3]);
        expect(fetchFn).toHaveBeenCalledTimes(5);
    });

    it('fills missing page text fields', async () => {
        const fetchFn = vi.fn<typeof fetch>(async (url) => {
            const s = String(url);
            if (s.includes('/api/pages?')) return json({ data: [{ id: 4, book_id: 1 }], total: 1 });
            return json({});
        });
        const client = makeClient(fetchFn);
        expect(await client.allPageTexts()).toEqual([{ id: 0, name: '', slug: '', text: '' }]);
    });

    it('returns no texts for a book without pages', async () => {
        const fetchFn = vi.fn<typeof fetch>(async (url) => {
            const s = String(url);
            if (s.includes('/api/books')) return json({ data: [BOOK_ROW], total: 1 });
            return json({ data: [PAGE_ROW_3], total: 1 });
        });
        const client = makeClient(fetchFn);
        expect(await client.bookPageTexts(1)).toEqual([]);
    });

    it('skips pages that 404 between list and detail', async () => {
        const fetchFn = vi.fn<typeof fetch>(async (url) => {
            const s = String(url);
            if (s.includes('/api/books')) return json({ data: [BOOK_ROW], total: 1 });
            if (s.includes('/api/pages?')) {
                return json({ data: [PAGE_ROW, PAGE_ROW_2], total: 2 });
            }
            const id = Number(s.split('/').pop());
            if (id === 1) return json(DETAILS[1]);
            return json({ error: { message: 'Not Found' } }, 404);
        });
        const client = makeClient(fetchFn);
        const texts = await client.bookPageTexts(1);
        expect(texts).toHaveLength(1);
    });

    it('reports progress for skipped pages', async () => {
        const fetchFn = vi.fn<typeof fetch>(async (url) => {
            const s = String(url);
            if (s.includes('/api/books')) return json({ data: [BOOK_ROW], total: 1 });
            if (s.includes('/api/pages?')) {
                return json({ data: [PAGE_ROW, PAGE_ROW_2], total: 2 });
            }
            const id = Number(s.split('/').pop());
            if (id === 1) return json(DETAILS[1]);
            return json({ error: { message: 'Not Found' } }, 404);
        });
        const onProgress = vi.fn();
        const client = makeClient(fetchFn, { onProgress });
        await client.bookPageTexts(1);
        expect(onProgress).toHaveBeenLastCalledWith({
            label: 'book 1 pages-md',
            done: 2,
            total: 2,
        });
    });

    it('rethrows non-404 detail errors', async () => {
        const fetchFn = vi.fn<typeof fetch>(async (url) => {
            const s = String(url);
            if (s.includes('/api/books')) return json({ data: [BOOK_ROW], total: 1 });
            if (s.includes('/api/pages?')) {
                return json({ data: [PAGE_ROW, PAGE_ROW_2], total: 2 });
            }
            const id = Number(s.split('/').pop());
            if (id === 1) return json(DETAILS[1]);
            return json({ error: { message: 'boom' } }, 500);
        });
        const client = makeClient(fetchFn);
        await expect(client.bookPageTexts(1)).rejects.toMatchObject({ status: 500 });
    });

    it('rethrows fetch failures while loading details', async () => {
        const fetchFn = vi.fn<typeof fetch>(async (url) => {
            const s = String(url);
            if (s.includes('/api/books')) return json({ data: [BOOK_ROW], total: 1 });
            if (s.includes('/api/pages?')) {
                return json({ data: [PAGE_ROW], total: 1 });
            }
            throw new Error('boom');
        });
        const client = makeClient(fetchFn);
        await expect(client.bookPageTexts(1)).rejects.toThrow('BookStack request failed: boom');
    });

    it('limits the concurrency of detail fetches', async () => {
        let inflight = 0;
        let peak = 0;
        const rows = [11, 12, 13, 14, 15].map((id) => ({
            id,
            name: 'P' + id,
            slug: 'p' + id,
            updated_at: 'u',
            book_id: 1,
        }));
        const fetchFn = vi.fn<typeof fetch>(async (url) => {
            const s = String(url);
            if (s.includes('/api/pages?')) return json({ data: rows, total: rows.length });
            const id = Number(s.split('/').pop());
            inflight += 1;
            peak = Math.max(peak, inflight);
            await new Promise((resolve) => setTimeout(resolve, 2));
            inflight -= 1;
            return json({ id, name: 'P' + id, slug: 'p' + id, markdown: 'x' });
        });
        const client = makeClient(fetchFn, { concurrency: 2 });
        const texts = await client.allPageTexts();
        expect(texts.map((t) => t.id)).toEqual([11, 12, 13, 14, 15]);
        expect(peak).toBe(2);
    });

    it('reports progress while reading collections', async () => {
        const reports: Array<{ label: string; done: number; total: number }> = [];
        const fetchFn = vi.fn<typeof fetch>(async (url) => {
            const s = String(url);
            if (s.includes('/api/books')) return json({ data: [BOOK_ROW, BOOK_ROW_2], total: 2 });
            if (s.includes('/api/pages?')) {
                return json({ data: [PAGE_ROW, PAGE_ROW_2], total: 2 });
            }
            const id = Number(s.split('/').pop());
            return json({ id, name: 'P' + id, slug: 'p' + id, markdown: 'x' });
        });
        const client = makeClient(fetchFn, { onProgress: (r) => reports.push(r) });
        await client.listBooks();
        expect(reports).toEqual([
            { label: 'books', done: 1, total: 2 },
            { label: 'books', done: 2, total: 2 },
        ]);
        reports.length = 0;
        await client.allPageTexts();
        expect(reports).toEqual([
            { label: 'pages', done: 1, total: 2 },
            { label: 'pages', done: 2, total: 2 },
            { label: 'pages-md', done: 1, total: 2 },
            { label: 'pages-md', done: 2, total: 2 },
        ]);
    });
});
