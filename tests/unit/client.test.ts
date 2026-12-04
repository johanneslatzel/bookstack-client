import { describe, it, expect, vi, afterEach } from 'vitest';
import {
    BookstackApiError,
    BookstackClient,
    Entity,
    ExportFormat,
    SearchScope,
    retryDelayMs,
} from '../../src/lib/client.js';
import { config, json, text, makeClient } from '../helper/client.js';

afterEach(() => {
    vi.restoreAllMocks();
});

describe('BookstackClient', () => {
    it('exposes and replaces config', () => {
        const client = new BookstackClient(config());
        expect(client.currentConfig.baseUrl).toBe('http://wiki.local');
        const next = config({ baseUrl: 'http://other.local' });
        client.setConfig(next);
        expect(client.currentConfig).toEqual(next);
        expect(client.currentConfig).not.toBe(next);
    });

    it('testConnection sends the token header and system path', async () => {
        const fetchFn = vi
            .fn<typeof fetch>()
            .mockResolvedValue(json({ name: 'BookStack', version: '1' }));
        const client = makeClient(fetchFn);
        expect(await client.testConnection()).toEqual({ name: 'BookStack', version: '1' });
        const [url, init] = fetchFn.mock.calls[0]!;
        expect(String(url)).toBe('http://wiki.local/api/system');
        expect((init?.headers as Record<string, string>).Authorization).toBe('Token id:secret');
    });

    it('accepts a base URL that already ends in /api', async () => {
        const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(json({ ok: true }));
        const client = makeClient(fetchFn, { baseUrl: ' http://wiki.local/rz/api/ ' });
        await client.testConnection();
        expect(String(fetchFn.mock.calls[0]![0])).toBe('http://wiki.local/rz/api/system');
    });

    it('search builds all/book/chapter queries', async () => {
        const fetchFn = vi
            .fn<typeof fetch>()
            .mockImplementation(async () => json({ data: [], total: 0 }));
        const client = makeClient(fetchFn);
        await client.search('cats', { page: 2, count: 5 });
        expect(String(fetchFn.mock.calls[0]![0])).toContain(
            '/api/search?query=cats&page=2&count=5',
        );
        await client.search('cats', { scope: SearchScope.Book, id: 4 });
        expect(String(fetchFn.mock.calls[1]![0])).toContain('/api/search/book/4?query=cats');
        await client.search('cats', { scope: SearchScope.Chapter, id: 7 });
        expect(String(fetchFn.mock.calls[2]![0])).toContain('/api/search/chapter/7?query=cats');
    });

    it('search requires parent ids for scoped searches', async () => {
        const client = makeClient(vi.fn<typeof fetch>());
        await expect(client.search('x', { scope: SearchScope.Book })).rejects.toThrow('book_id');
        await expect(client.search('x', { scope: SearchScope.Chapter })).rejects.toThrow(
            'chapter_id',
        );
    });

    it('list builds pagination, sort, filter, and a bare request', async () => {
        const fetchFn = vi.fn<typeof fetch>().mockImplementation(async () => json({ data: [] }));
        const client = makeClient(fetchFn);
        await client.list(Entity.Page, {
            count: 10,
            offset: 20,
            sort: '-name',
            filters: ['name:like=%cat%'],
        });
        const url = String(fetchFn.mock.calls[0]![0]);
        expect(url).toContain('/api/pages?');
        expect(url).toContain('count=10');
        expect(url).toContain('offset=20');
        expect(url).toContain('sort=-name');
        expect(url).toContain('filter%5Bname%3Alike%5D=%25cat%25');
        await client.list(Entity.Book);
        expect(String(fetchFn.mock.calls[1]![0])).toBe('http://wiki.local/api/books');
    });

    it('list supports a bare filter and rejects an empty key', async () => {
        const fetchFn = vi.fn<typeof fetch>().mockImplementation(async () => json({ data: [] }));
        const client = makeClient(fetchFn);
        await client.list(Entity.Book, { filters: ['name=Test', 'id:gt=2'] });
        expect(String(fetchFn.mock.calls[0]![0])).toContain('filter%5Bname%5D=Test');
        expect(String(fetchFn.mock.calls[0]![0])).toContain('filter%5Bid%3Agt%5D=2');
        await client.list(Entity.Book, { filters: ['name'] });
        expect(String(fetchFn.mock.calls[1]![0])).toContain('filter%5Bname%5D=');
        await expect(client.list(Entity.Book, { filters: [''] })).rejects.toThrow('filter');
        await expect(client.list(Entity.Book, { filters: ['=x'] })).rejects.toThrow('filter');
    });

    it('get/create/update/remove call the right methods and paths', async () => {
        const fetchFn = vi
            .fn<typeof fetch>()
            .mockResolvedValueOnce(json({ id: 1 }))
            .mockResolvedValueOnce(json({ id: 2 }))
            .mockResolvedValueOnce(json({ id: 3 }))
            .mockResolvedValueOnce(new Response(null, { status: 204 }));
        const client = makeClient(fetchFn);
        expect(await client.get(Entity.Page, 1)).toEqual({ id: 1 });
        expect(await client.create(Entity.Page, { name: 'x' })).toEqual({ id: 2 });
        expect(await client.update(Entity.Page, 3, { name: 'y' })).toEqual({ id: 3 });
        await client.remove(Entity.Page, 3);
        expect(fetchFn.mock.calls.map((call) => call[1]?.method)).toEqual([
            'GET',
            'POST',
            'PUT',
            'DELETE',
        ]);
    });

    it('export returns text for text formats and a buffer for binary formats', async () => {
        const fetchFn = vi
            .fn<typeof fetch>()
            .mockResolvedValueOnce(text('<h1>x</h1>'))
            .mockResolvedValueOnce(new Response(Buffer.from([1, 2, 3]), { status: 200 }));
        const client = makeClient(fetchFn);
        expect(await client.export(Entity.Page, 1, ExportFormat.Html)).toBe('<h1>x</h1>');
        const raw = await client.export(Entity.Page, 1, ExportFormat.Pdf);
        expect(typeof raw).toBe('object');
        if (typeof raw !== 'string') expect([...raw.data]).toEqual([1, 2, 3]);
    });

    it('rejects shelf export', async () => {
        const client = makeClient(vi.fn<typeof fetch>());
        await expect(client.export(Entity.Shelf, 1, ExportFormat.Html)).rejects.toThrow('shelves');
    });

    it('requestRaw handles 204', async () => {
        const fetchFn = vi
            .fn<typeof fetch>()
            .mockResolvedValue(new Response(null, { status: 204 }));
        const client = makeClient(fetchFn);
        const raw = await client.export(Entity.Page, 1, ExportFormat.Pdf);
        if (typeof raw !== 'string') {
            expect(raw.data.length).toBe(0);
            expect(raw.contentType).toBe('');
        }
    });

    it('rejects an empty base URL', async () => {
        const client = makeClient(vi.fn<typeof fetch>(), { baseUrl: '' });
        await expect(client.testConnection()).rejects.toThrow('base URL');
    });

    it('wraps fetch failures', async () => {
        const fetchFn = vi.fn<typeof fetch>().mockRejectedValue(new Error('boom'));
        const client = makeClient(fetchFn);
        await expect(client.testConnection()).rejects.toThrow('BookStack request failed: boom');
    });

    it('retries 429 and succeeds', async () => {
        const fetchFn = vi
            .fn<typeof fetch>()
            .mockResolvedValueOnce(json({}, 429, { 'retry-after': '0' }))
            .mockResolvedValueOnce(json({ ok: true }));
        const client = makeClient(fetchFn);
        expect(await client.testConnection()).toEqual({ ok: true });
        expect(fetchFn).toHaveBeenCalledTimes(2);
    });

    it('uses the fallback delay when Retry-After is missing', async () => {
        const fetchFn = vi
            .fn<typeof fetch>()
            .mockResolvedValueOnce(json({}, 429))
            .mockResolvedValueOnce(json({ ok: true }));
        const client = makeClient(fetchFn);
        expect(await client.testConnection()).toEqual({ ok: true });
    });

    it('fails after the configured number of 429 responses', async () => {
        const rateLimited = () =>
            vi.fn<typeof fetch>().mockResolvedValue(json({}, 429, { 'retry-after': '0' }));
        const client = makeClient(rateLimited());
        await expect(client.testConnection()).rejects.toThrow('HTTP 429');
        expect(client.currentConfig.maxRetries).toBe(5);
        const few = makeClient(rateLimited(), { maxRetries: 2 });
        await expect(few.testConnection()).rejects.toThrow('HTTP 429');
        expect(few.currentConfig.maxRetries).toBe(2);
    });

    it('computes retry delays', () => {
        const noHeader = new Response(null, { status: 429 });
        const header = (value: string) =>
            new Response(null, { status: 429, headers: { 'retry-after': value } });
        expect(retryDelayMs(noHeader, 0, 1000, 30000, () => 0)).toBe(1000);
        expect(retryDelayMs(noHeader, 1, 1000, 30000, () => 0)).toBe(2000);
        expect(retryDelayMs(noHeader, 2, 1000, 30000, () => 0)).toBe(4000);
        expect(retryDelayMs(header('0'), 0, 1000, 30000, () => 0)).toBe(0);
        expect(retryDelayMs(header('abc'), 1, 1000, 30000, () => 0)).toBe(2000);
        expect(retryDelayMs(header('-1'), 2, 1000, 30000, () => 0)).toBe(4000);
        expect(retryDelayMs(header('999'), 0, 1000, 30000, () => 0)).toBe(30000);
        expect(retryDelayMs(header(' 5 '), 0, 1000, 30000, () => 0)).toBe(5000);
        expect(retryDelayMs(header('5x'), 0, 1000, 30000, () => 0)).toBe(1000);
        expect(retryDelayMs(noHeader, 0, 1000, 30000, () => 1)).toBe(2000);
        const withDefaults = retryDelayMs(noHeader, 0);
        expect(withDefaults).toBeGreaterThanOrEqual(1000);
        expect(withDefaults).toBeLessThan(2000);
    });

    it('maps JSON error responses', async () => {
        const fetchFn = vi
            .fn<typeof fetch>()
            .mockResolvedValue(json({ error: { code: 403, message: 'Forbidden' } }, 403));
        const client = makeClient(fetchFn);
        await expect(client.testConnection()).rejects.toMatchObject({
            name: 'BookstackApiError',
            status: 403,
            code: 403,
            message: 'Forbidden',
        });
    });

    it('maps non-JSON error responses', async () => {
        const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(text('nope', 500));
        const client = makeClient(fetchFn);
        await expect(client.testConnection()).rejects.toThrow('HTTP 500');
    });

    it('rejects a success response that is not JSON', async () => {
        const fetchFn = vi
            .fn<typeof fetch>()
            .mockResolvedValue(
                new Response(new Uint8Array([112, 108, 97, 105, 110]), { status: 200 }),
            );
        const client = makeClient(fetchFn);
        await expect(client.testConnection()).rejects.toThrow('unexpected content type');
    });

    it('maps incomplete JSON error bodies', async () => {
        for (const body of [{}, { error: {} }, { error: { message: 1, code: 'x' } }, [1]]) {
            const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(json(body, 400));
            const client = makeClient(fetchFn);
            await expect(client.testConnection()).rejects.toThrow('HTTP 400');
        }
    });

    it('exports the error class', () => {
        const error = new BookstackApiError(400, 'bad', 400);
        expect(error).toBeInstanceOf(Error);
        expect(error.status).toBe(400);
    });
});
