import { describe, it, expect, afterEach } from 'vitest';
import { BookstackClientConfiguration } from '../../src/lib/config.js';

const KEYS = [
    'BOOKSTACK_URL',
    'BOOKSTACK_TOKEN_ID',
    'BOOKSTACK_TOKEN_SECRET',
    'BOOKSTACK_TIMEOUT_MS',
    'BOOKSTACK_MAX_RETRIES',
    'BOOKSTACK_RETRY_BASE_DELAY_MS',
    'BOOKSTACK_RETRY_MAX_DELAY_MS',
    'BOOKSTACK_CONCURRENCY',
    'BOOKSTACK_CACHE_TTL_MS',
    'BOOKSTACK_CACHE_MAX_PAGE_DETAILS',
];

afterEach(() => {
    for (const key of KEYS) delete process.env[key];
});

describe('BookstackClientConfiguration', () => {
    it('uses defaults', () => {
        expect(new BookstackClientConfiguration()).toEqual({
            baseUrl: '',
            tokenId: '',
            tokenSecret: '',
            timeoutMs: 10000,
            maxRetries: 5,
            retryBaseDelayMs: 1000,
            retryMaxDelayMs: 30000,
            concurrency: 3,
            cacheTtlMs: 300000,
            cacheMaxPageDetails: 1000,
        });
    });

    it('reads env and applies constructor overrides', () => {
        process.env.BOOKSTACK_URL = 'http://wiki.local/';
        process.env.BOOKSTACK_TOKEN_ID = 'id';
        process.env.BOOKSTACK_TOKEN_SECRET = 'secret';
        process.env.BOOKSTACK_TIMEOUT_MS = '5000';
        process.env.BOOKSTACK_MAX_RETRIES = '2';
        process.env.BOOKSTACK_RETRY_BASE_DELAY_MS = '50';
        process.env.BOOKSTACK_RETRY_MAX_DELAY_MS = '5000';
        process.env.BOOKSTACK_CONCURRENCY = '4';
        process.env.BOOKSTACK_CACHE_TTL_MS = '60000';
        process.env.BOOKSTACK_CACHE_MAX_PAGE_DETAILS = '50';
        expect(new BookstackClientConfiguration()).toEqual({
            baseUrl: 'http://wiki.local',
            tokenId: 'id',
            tokenSecret: 'secret',
            timeoutMs: 5000,
            maxRetries: 2,
            retryBaseDelayMs: 50,
            retryMaxDelayMs: 5000,
            concurrency: 4,
            cacheTtlMs: 60000,
            cacheMaxPageDetails: 50,
        });
        expect(
            new BookstackClientConfiguration({
                baseUrl: ' http://x/// ',
                tokenId: 'a',
                tokenSecret: 'b',
                timeoutMs: 1,
                maxRetries: 1,
                retryBaseDelayMs: 1,
                retryMaxDelayMs: 2,
                concurrency: 1,
                cacheTtlMs: 1,
                cacheMaxPageDetails: 1,
            }),
        ).toEqual({
            baseUrl: 'http://x',
            tokenId: 'a',
            tokenSecret: 'b',
            timeoutMs: 1,
            maxRetries: 1,
            retryBaseDelayMs: 1,
            retryMaxDelayMs: 2,
            concurrency: 1,
            cacheTtlMs: 1,
            cacheMaxPageDetails: 1,
        });
    });

    it('falls back for invalid numbers', () => {
        process.env.BOOKSTACK_TIMEOUT_MS = 'x';
        process.env.BOOKSTACK_MAX_RETRIES = '-1';
        process.env.BOOKSTACK_RETRY_BASE_DELAY_MS = '';
        process.env.BOOKSTACK_RETRY_MAX_DELAY_MS = 'abc';
        process.env.BOOKSTACK_CONCURRENCY = '0';
        process.env.BOOKSTACK_CACHE_TTL_MS = '-1';
        process.env.BOOKSTACK_CACHE_MAX_PAGE_DETAILS = 'x';
        expect(new BookstackClientConfiguration()).toMatchObject({
            timeoutMs: 10000,
            maxRetries: 5,
            retryBaseDelayMs: 1000,
            retryMaxDelayMs: 30000,
            concurrency: 3,
            cacheTtlMs: 300000,
            cacheMaxPageDetails: 1000,
        });
        expect(
            new BookstackClientConfiguration({
                timeoutMs: 0,
                maxRetries: 0,
                retryBaseDelayMs: 0,
                retryMaxDelayMs: 0,
                concurrency: 0,
                cacheTtlMs: -1,
                cacheMaxPageDetails: -1,
            }),
        ).toMatchObject({
            timeoutMs: 10000,
            maxRetries: 5,
            retryBaseDelayMs: 1000,
            retryMaxDelayMs: 30000,
            concurrency: 3,
            cacheTtlMs: 300000,
            cacheMaxPageDetails: 1000,
        });
    });

    it('allows zero to disable caching limits', () => {
        expect(
            new BookstackClientConfiguration({
                cacheTtlMs: 0,
                cacheMaxPageDetails: 0,
            }),
        ).toMatchObject({ cacheTtlMs: 0, cacheMaxPageDetails: 0 });
    });

    it('parses numeric strings in overrides', () => {
        expect(
            new BookstackClientConfiguration({
                timeoutMs: '5' as unknown as number,
                cacheTtlMs: '6' as unknown as number,
                cacheMaxPageDetails: '7' as unknown as number,
            }),
        ).toMatchObject({ timeoutMs: 5, cacheTtlMs: 6, cacheMaxPageDetails: 7 });
    });

    it('passes through the progress reporter', () => {
        const onProgress = () => {};
        expect(new BookstackClientConfiguration({ onProgress }).onProgress).toBe(onProgress);
    });
});
