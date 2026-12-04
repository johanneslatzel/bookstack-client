import { env } from './env.js';

/** Default request timeout in milliseconds. */
export const DEFAULT_TIMEOUT_MS = 10000;
/** Default number of retries for rate limited (HTTP 429) responses. */
export const DEFAULT_MAX_RETRIES = 5;
/** Default base delay of the 429 retry backoff in ms (doubles per attempt). */
export const DEFAULT_RETRY_BASE_DELAY_MS = 1000;
/** Default cap for a single 429 retry delay in ms. */
export const DEFAULT_RETRY_MAX_DELAY_MS = 30000;
/** Default concurrent page detail requests when loading page texts. */
export const DEFAULT_CONCURRENCY = 3;
/** Default time a cached read stays fresh in milliseconds. */
export const DEFAULT_CACHE_TTL_MS = 300_000;
/** Default bound for cached page details. */
export const DEFAULT_CACHE_MAX_PAGE_DETAILS = 1000;

/** Progress report emitted while a collection is being read. */
export interface ProgressReport {
    /** Label of the collection being read, e.g. `books` or `pages-md`. */
    label: string;
    /** Number of rows processed so far. */
    done: number;
    /** Total number of rows reported by the server. */
    total: number;
}

/** BookStack connection settings. */
export interface BookstackConfig {
    /** Base URL, without a trailing slash. May end in `/api`. */
    baseUrl: string;
    /** API token id. */
    tokenId: string;
    /** API token secret. */
    tokenSecret: string;
    /** Request timeout in milliseconds. */
    timeoutMs: number;
    /** Number of retries for rate limited (HTTP 429) responses. */
    maxRetries: number;
    /** Base delay of the 429 retry backoff in ms (doubles per attempt). */
    retryBaseDelayMs: number;
    /** Cap for a single 429 retry delay in ms. */
    retryMaxDelayMs: number;
    /** Concurrent page detail requests when loading page texts. */
    concurrency: number;
    /** Milliseconds a cached read stays fresh; `0` disables expiry. */
    cacheTtlMs: number;
    /** Maximum cached page details; `0` disables the bound. */
    cacheMaxPageDetails: number;
    /** Optional reporter called while collections are being read. */
    onProgress?: (report: ProgressReport) => void;
}

/** Validates a constructor override; environment values are already parsed by the env reader. */
function positiveIntOverride(value: unknown, fallback: number): number {
    const number = typeof value === 'number' ? value : Number(value);
    return Number.isInteger(number) && number > 0 ? number : fallback;
}

/** Validates a non-negative constructor override. */
function nonNegativeIntOverride(value: unknown, fallback: number): number {
    const number = typeof value === 'number' ? value : Number(value);
    return Number.isInteger(number) && number >= 0 ? number : fallback;
}

function normalizeBaseUrl(value: string): string {
    return value.trim().replace(/\/+$/, '');
}

/**
 * BookStack client configuration resolved from `BOOKSTACK_*` environment
 * variables, with constructor overrides taking precedence.
 */
export class BookstackClientConfiguration implements BookstackConfig {
    /** Base URL, without a trailing slash. May end in `/api`. */
    baseUrl: string = normalizeBaseUrl(env.string('BOOKSTACK_URL', ''));
    /** API token id. */
    tokenId: string = env.string('BOOKSTACK_TOKEN_ID', '');
    /** API token secret. */
    tokenSecret: string = env.string('BOOKSTACK_TOKEN_SECRET', '');
    /** Request timeout in milliseconds. */
    timeoutMs: number = env.int('BOOKSTACK_TIMEOUT_MS', DEFAULT_TIMEOUT_MS, 1);
    /** Number of retries for rate limited (HTTP 429) responses. */
    maxRetries: number = env.int('BOOKSTACK_MAX_RETRIES', DEFAULT_MAX_RETRIES, 1);
    /** Base delay of the 429 retry backoff in ms (doubles per attempt). */
    retryBaseDelayMs: number = env.int(
        'BOOKSTACK_RETRY_BASE_DELAY_MS',
        DEFAULT_RETRY_BASE_DELAY_MS,
        1,
    );
    /** Cap for a single 429 retry delay in ms. */
    retryMaxDelayMs: number = env.int(
        'BOOKSTACK_RETRY_MAX_DELAY_MS',
        DEFAULT_RETRY_MAX_DELAY_MS,
        1,
    );
    /** Concurrent page detail requests when loading page texts. */
    concurrency: number = env.int('BOOKSTACK_CONCURRENCY', DEFAULT_CONCURRENCY, 1);
    /** Milliseconds a cached read stays fresh; `0` disables expiry. */
    cacheTtlMs: number = env.int('BOOKSTACK_CACHE_TTL_MS', DEFAULT_CACHE_TTL_MS, 0);
    /** Maximum cached page details; `0` disables the bound. */
    cacheMaxPageDetails: number = env.int(
        'BOOKSTACK_CACHE_MAX_PAGE_DETAILS',
        DEFAULT_CACHE_MAX_PAGE_DETAILS,
        0,
    );
    /** Optional reporter called while collections are being read. */
    onProgress?: (report: ProgressReport) => void;

    /**
     * @param overrides - Values that take precedence over the environment and defaults.
     */
    constructor(overrides: Partial<BookstackConfig> = {}) {
        if (overrides.baseUrl !== undefined) this.baseUrl = normalizeBaseUrl(overrides.baseUrl);
        if (overrides.tokenId !== undefined) this.tokenId = overrides.tokenId;
        if (overrides.tokenSecret !== undefined) this.tokenSecret = overrides.tokenSecret;
        if (overrides.timeoutMs !== undefined) {
            this.timeoutMs = positiveIntOverride(overrides.timeoutMs, DEFAULT_TIMEOUT_MS);
        }
        if (overrides.maxRetries !== undefined) {
            this.maxRetries = positiveIntOverride(overrides.maxRetries, DEFAULT_MAX_RETRIES);
        }
        if (overrides.retryBaseDelayMs !== undefined) {
            this.retryBaseDelayMs = positiveIntOverride(
                overrides.retryBaseDelayMs,
                DEFAULT_RETRY_BASE_DELAY_MS,
            );
        }
        if (overrides.retryMaxDelayMs !== undefined) {
            this.retryMaxDelayMs = positiveIntOverride(
                overrides.retryMaxDelayMs,
                DEFAULT_RETRY_MAX_DELAY_MS,
            );
        }
        if (overrides.concurrency !== undefined) {
            this.concurrency = positiveIntOverride(overrides.concurrency, DEFAULT_CONCURRENCY);
        }
        if (overrides.cacheTtlMs !== undefined) {
            this.cacheTtlMs = nonNegativeIntOverride(overrides.cacheTtlMs, DEFAULT_CACHE_TTL_MS);
        }
        if (overrides.cacheMaxPageDetails !== undefined) {
            this.cacheMaxPageDetails = nonNegativeIntOverride(
                overrides.cacheMaxPageDetails,
                DEFAULT_CACHE_MAX_PAGE_DETAILS,
            );
        }
        if (overrides.onProgress !== undefined) this.onProgress = overrides.onProgress;
    }
}
