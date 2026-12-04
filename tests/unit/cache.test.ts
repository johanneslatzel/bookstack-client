import { describe, it, expect, vi } from 'vitest';
import { AsyncCache } from '../../src/lib/cache.js';

function deferred<T>(): {
    promise: Promise<T>;
    resolve: (value: T) => void;
} {
    let resolve!: (value: T) => void;
    const promise = new Promise<T>((settle) => {
        resolve = settle;
    });
    return { promise, resolve };
}

describe('AsyncCache', () => {
    it('coalesces concurrent loads and reuses the value', async () => {
        const cache = new AsyncCache({ ttlMs: 0, maxEntries: 0 });
        const result = deferred<string>();
        const load = vi.fn(() => result.promise);
        const first = cache.get('key', load);
        const second = cache.get('key', load);
        await vi.waitFor(() => expect(load).toHaveBeenCalledTimes(1));
        result.resolve('value');
        expect(await Promise.all([first, second])).toEqual(['value', 'value']);
        expect(await cache.get('key', load)).toBe('value');
        expect(load).toHaveBeenCalledTimes(1);
    });

    it('does not cache a rejected load', async () => {
        const cache = new AsyncCache({ ttlMs: 0, maxEntries: 0 });
        const load = vi
            .fn<() => Promise<string>>()
            .mockRejectedValueOnce(new Error('boom'))
            .mockResolvedValueOnce('value');
        await expect(cache.get('key', load)).rejects.toThrow('boom');
        await expect(cache.get('key', load)).resolves.toBe('value');
    });

    it('expires entries after the TTL', async () => {
        vi.useFakeTimers();
        vi.setSystemTime(0);
        try {
            const cache = new AsyncCache({ ttlMs: 1000, maxEntries: 0 });
            const load = vi.fn(async () => 'value');
            await cache.get('key', load);
            await cache.get('key', load);
            expect(load).toHaveBeenCalledTimes(1);
            vi.setSystemTime(1001);
            await cache.get('key', load);
            expect(load).toHaveBeenCalledTimes(2);
        } finally {
            vi.useRealTimers();
        }
    });

    it('keeps entries without a TTL or bound', async () => {
        vi.useFakeTimers();
        vi.setSystemTime(0);
        try {
            const cache = new AsyncCache({ ttlMs: 0, maxEntries: 0 });
            const load = vi.fn(async (value: string) => value);
            await cache.get('a', () => load('a'));
            vi.setSystemTime(1_000_000);
            expect(await cache.get('a', () => load('a'))).toBe('a');
            expect(load).toHaveBeenCalledTimes(1);
        } finally {
            vi.useRealTimers();
        }
    });

    it('evicts the oldest entries when bounded', async () => {
        const cache = new AsyncCache({ ttlMs: 0, maxEntries: 2 });
        const load = vi.fn(async (value: string) => value);
        await cache.get('a', () => load('a'));
        await cache.get('b', () => load('b'));
        await cache.get('c', () => load('c'));
        expect(await cache.get('b', () => load('b'))).toBe('b');
        expect(load).toHaveBeenCalledTimes(3);
        expect(await cache.get('a', () => load('a'))).toBe('a');
        expect(load).toHaveBeenCalledTimes(4);
    });

    it('does not write back a load that started before clear', async () => {
        const cache = new AsyncCache({ ttlMs: 0, maxEntries: 0 });
        const stale = deferred<string>();
        const first = cache.get('key', () => stale.promise);
        cache.clear();
        const fresh = deferred<string>();
        const second = cache.get('key', () => fresh.promise);
        stale.resolve('stale');
        expect(await first).toBe('stale');
        fresh.resolve('fresh');
        expect(await second).toBe('fresh');
        expect(await cache.get('key', async () => 'next')).toBe('fresh');
    });
});
