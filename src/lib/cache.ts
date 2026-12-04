import { Mutex } from 'async-mutex';

/** Settings for {@link AsyncCache}. */
export interface AsyncCacheOptions {
    /** Milliseconds a value stays fresh; `0` disables expiry. */
    ttlMs: number;
    /** Maximum entries kept; `0` disables the bound. */
    maxEntries: number;
}

interface CacheEntry {
    value: unknown;
    expiresAt: number;
}

interface PendingEntry {
    generation: number;
    promise: Promise<unknown>;
}

type CacheLookup<T> =
    | { readonly kind: 'value'; readonly value: T }
    | { readonly kind: 'pending'; readonly promise: Promise<T> };

/**
 * Async keyed cache with in-flight request coalescing, optional TTL, and an
 * optional entry bound.
 *
 * State changes run under a mutex. Loads run outside the lock, so slow reads
 * do not serialize unrelated keys. A load that started before {@link clear}
 * returns its value to the caller but is not written back to the cache.
 */
export class AsyncCache {
    private readonly mutex = new Mutex();
    private readonly entries = new Map<string, CacheEntry>();
    private readonly pending = new Map<string, PendingEntry>();
    private readonly ttlMs: number;
    private readonly maxEntries: number;
    private generation = 0;

    /** @param options - TTL and entry bound. */
    constructor(options: AsyncCacheOptions) {
        this.ttlMs = options.ttlMs;
        this.maxEntries = options.maxEntries;
    }

    /**
     * Returns the cached value for a key or loads it. Concurrent calls for the
     * same key share one in-flight load.
     *
     * @param key - Cache key.
     * @param load - Loader invoked on a miss.
     */
    async get<T>(key: string, load: () => Promise<T>): Promise<T> {
        const generation = this.generation;
        const lookup = await this.mutex.runExclusive<CacheLookup<T>>(() => {
            const entry = this.entries.get(key);
            if (entry !== undefined && !this.isExpired(entry)) {
                this.entries.delete(key);
                this.entries.set(key, entry);
                // The cache is keyed by T; the lookup that stored it typed it.
                return { kind: 'value', value: entry.value as T };
            }
            if (entry !== undefined) this.entries.delete(key);
            const pending = this.pending.get(key);
            if (pending !== undefined && pending.generation === generation) {
                // The pending load started in the same generation and has type T.
                return { kind: 'pending', promise: pending.promise as Promise<T> };
            }
            const promise = this.run(key, generation, load);
            this.pending.set(key, { generation, promise });
            return { kind: 'pending', promise };
        });
        return lookup.kind === 'value' ? lookup.value : lookup.promise;
    }

    /** Drops every value and prevents in-flight loads from writing back. */
    clear(): void {
        this.generation += 1;
        this.entries.clear();
        this.pending.clear();
    }

    private async run<T>(key: string, generation: number, load: () => Promise<T>): Promise<T> {
        try {
            const value = await load();
            await this.mutex.runExclusive(() => {
                this.commit(key, generation, value);
            });
            return value;
        } finally {
            await this.mutex.runExclusive(() => {
                if (this.generation === generation) this.pending.delete(key);
            });
        }
    }

    private commit(key: string, generation: number, value: unknown): void {
        if (this.generation !== generation) return;
        this.entries.set(key, { value, expiresAt: this.deadline() });
        this.trim();
    }

    private trim(): void {
        if (this.maxEntries <= 0 || this.entries.size <= this.maxEntries) return;
        const excess = this.entries.size - this.maxEntries;
        const keys = [...this.entries.keys()];
        for (const key of keys.slice(0, excess)) {
            this.entries.delete(key);
        }
    }

    private isExpired(entry: CacheEntry): boolean {
        return this.ttlMs > 0 && entry.expiresAt <= Date.now();
    }

    private deadline(): number {
        return this.ttlMs > 0 ? Date.now() + this.ttlMs : Number.POSITIVE_INFINITY;
    }
}
