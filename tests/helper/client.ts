import { vi } from 'vitest';
import { BookstackClient } from '../../src/lib/client.js';
import { DEFAULT_CACHE_MAX_PAGE_DETAILS, DEFAULT_CACHE_TTL_MS } from '../../src/lib/config.js';
import type { BookstackConfig } from '../../src/lib/config.js';

/** Test config with BookStack defaults. */
export function config(overrides: Partial<BookstackConfig> = {}): BookstackConfig {
    return {
        baseUrl: 'http://wiki.local',
        tokenId: 'id',
        tokenSecret: 'secret',
        timeoutMs: 1000,
        maxRetries: 5,
        retryBaseDelayMs: 1,
        retryMaxDelayMs: 100,
        concurrency: 3,
        cacheTtlMs: DEFAULT_CACHE_TTL_MS,
        cacheMaxPageDetails: DEFAULT_CACHE_MAX_PAGE_DETAILS,
        ...overrides,
    };
}

/** JSON response helper. */
export function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
    return new Response(JSON.stringify(body), {
        status,
        headers: { 'content-type': 'application/json', ...headers },
    });
}

/** Plain-text response helper. */
export function text(body: string, status = 200): Response {
    return new Response(body, { status, headers: { 'content-type': 'text/plain' } });
}

/** Creates a client with the test config. */
export function makeClient(
    fetchFn: ReturnType<typeof vi.fn<typeof fetch>>,
    overrides: Partial<BookstackConfig> = {},
): BookstackClient {
    return new BookstackClient(config(overrides), fetchFn);
}

export const BOOK_ROW = { id: 1, name: 'Alpha', slug: 'alpha', updated_at: '2026-01-01' };
export const BOOK_ROW_2 = { id: 2, name: 'Beta', slug: 'beta', updated_at: '2026-01-02' };
export const PAGE_ROW = { id: 1, name: 'P1', slug: 'p1', updated_at: '2026-01-01', book_id: 1 };
export const PAGE_ROW_2 = { id: 2, name: 'P2', slug: 'p2', updated_at: '2026-01-02', book_id: 1 };
export const PAGE_ROW_3 = { id: 3, name: 'P3', slug: 'p3', updated_at: '2026-01-03', book_id: 2 };

/** Fetch mock serving books, the page list, and page details by URL. */
export function fetchMock(
    details: Record<number, Record<string, unknown>>,
): ReturnType<typeof vi.fn<typeof fetch>> {
    return vi.fn<typeof fetch>(async (url) => {
        const s = String(url);
        if (s.includes('/api/books')) return json({ data: [BOOK_ROW, BOOK_ROW_2], total: 2 });
        if (s.includes('/api/pages?')) {
            return json({ data: [PAGE_ROW, PAGE_ROW_2, PAGE_ROW_3], total: 3 });
        }
        const id = Number(s.split('/').pop());
        if (id in details) return json(details[id]);
        return json({ error: { message: 'Not Found' } }, 404);
    });
}
