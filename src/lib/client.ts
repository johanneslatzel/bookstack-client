import { AsyncCache } from './cache.js';
import type { PageDetail } from './page-source.js';
import type { BookstackConfig } from './config.js';
import {
    BookstackClientConfiguration,
    DEFAULT_RETRY_BASE_DELAY_MS,
    DEFAULT_RETRY_MAX_DELAY_MS,
} from './config.js';

/** BookStack content entities supported by the client. */
export enum Entity {
    Book = 'book',
    Chapter = 'chapter',
    Page = 'page',
    Shelf = 'shelf',
}

/** Export formats supported by BookStack for books, chapters and pages. */
export enum ExportFormat {
    Html = 'html',
    Plaintext = 'plaintext',
    Markdown = 'markdown',
    Pdf = 'pdf',
    Zip = 'zip',
}

/** Search scopes supported by the BookStack search endpoint. */
export enum SearchScope {
    All = 'all',
    Book = 'book',
    Chapter = 'chapter',
}

/** Maps a singular entity name to its BookStack API path. */
export const ENTITY_PATHS: Record<Entity, string> = {
    [Entity.Book]: 'books',
    [Entity.Chapter]: 'chapters',
    [Entity.Page]: 'pages',
    [Entity.Shelf]: 'shelves',
};

/** Formats that return text rather than binary data. */
export const TEXT_EXPORT_FORMATS: ReadonlySet<ExportFormat> = new Set([
    ExportFormat.Html,
    ExportFormat.Plaintext,
    ExportFormat.Markdown,
]);

/** Summary of one book as returned by the list endpoint. */
export interface BookSummary {
    readonly id: number;
    readonly name: string;
    readonly slug: string;
    readonly updatedAt: string;
}

/** Summary of one page as returned by the list endpoint. */
export interface PageSummary {
    readonly id: number;
    readonly name: string;
    readonly slug: string;
    readonly updatedAt: string;
    readonly bookId: number;
}

/** One page including its markdown source (html fallback applied). */
export interface PageContent {
    readonly id: number;
    readonly name: string;
    readonly slug: string;
    readonly markdown: string;
}

/** One page with its markdown text (html fallback applied). */
export interface PageText {
    readonly id: number;
    readonly name: string;
    readonly slug: string;
    readonly text: string;
}

/** Error raised for a non-2xx BookStack API response. */
export class BookstackApiError extends Error {
    /** HTTP status code. */
    readonly status: number;
    /** BookStack error code when present. */
    readonly code: number | undefined;

    /**
     * @param status - HTTP status.
     * @param message - Human-readable message.
     * @param code - BookStack error code from the JSON body, when present.
     */
    constructor(status: number, message: string, code?: number) {
        super(message);
        this.name = 'BookstackApiError';
        this.status = status;
        this.code = code;
    }
}

/** Raw response body used for exports. */
export interface RawResponse {
    data: Buffer;
    contentType: string;
}

type FetchLike = typeof fetch;

/** A result row from BookStack; kept loose because each entity has different fields. */
export type JsonObject = Record<string, unknown>;

/** List envelope of the BookStack API: `data` plus the reported `total`. */
interface BookstackList {
    data?: JsonObject[];
    total?: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** Rows per list request (the server clamps it to its configured max). */
const LIST_COUNT = 500;

/** Matches a positive integer given as a string (no sign, no decimals). */
const DIGITS = /^[0-9]+$/;

/** Number of keys kept in the list cache (books and pages). */
const LIST_CACHE_ENTRIES = 2;

function sleep(ms: number): Promise<void> {
    return new Promise((resolve) => {
        setTimeout(resolve, ms);
    });
}

/**
 * Builds the request URL. The base URL may point at the site root or already
 * end in `/api`; a trailing slash is ignored.
 */
function apiUrl(baseUrl: string, apiPath: string, query?: URLSearchParams): URL {
    const trimmed = baseUrl.trim().replace(/\/+$/, '');
    const root = trimmed.toLowerCase().endsWith('/api') ? trimmed : `${trimmed}/api`;
    const url = new URL(`${root}/${apiPath.replace(/^\/+/, '')}`);
    if (query) {
        for (const [key, value] of query) {
            url.searchParams.set(key, value);
        }
    }
    return url;
}

/**
 * Delay before the next 429 retry. Honors a `Retry-After` header (seconds)
 * when present, otherwise exponential backoff; the result gets jitter and is
 * capped.
 */
export function retryDelayMs(
    response: Response,
    attempt: number,
    baseDelayMs: number = DEFAULT_RETRY_BASE_DELAY_MS,
    maxDelayMs: number = DEFAULT_RETRY_MAX_DELAY_MS,
    jitter: () => number = Math.random,
): number {
    const raw = response.headers.get('retry-after');
    const seconds = raw !== null && DIGITS.test(raw.trim()) ? Number(raw) : Number.NaN;
    const base =
        Number.isFinite(seconds) && seconds >= 0 ? seconds * 1000 : baseDelayMs * 2 ** attempt;
    return Math.min(base * (1 + jitter()), maxDelayMs);
}

/**
 * Page text: the markdown source, else the rendered html, else empty.
 * Pages last edited with the HTML editor carry an empty markdown field.
 */
function markdownOf(detail: PageDetail): string {
    if (detail.markdown !== undefined && detail.markdown !== '') return detail.markdown;
    return detail.html ?? '';
}

/** Map one raw book list row to the summary shape. */
function toBookSummary(row: JsonObject): BookSummary {
    return Object.freeze({
        // List rows are filtered to positive numeric ids by listAll.
        id: row.id as number,
        name: typeof row.name === 'string' ? row.name : '',
        slug: typeof row.slug === 'string' ? row.slug : '',
        updatedAt: typeof row.updated_at === 'string' ? row.updated_at : '',
    });
}

/** Map one raw page list row to the summary shape. */
function toPageSummary(row: JsonObject): PageSummary {
    return Object.freeze({
        // List rows are filtered to positive numeric ids by listAll.
        id: row.id as number,
        name: typeof row.name === 'string' ? row.name : '',
        slug: typeof row.slug === 'string' ? row.slug : '',
        updatedAt: typeof row.updated_at === 'string' ? row.updated_at : '',
        bookId: typeof row.book_id === 'number' ? row.book_id : 0,
    });
}

/**
 * BookStack REST client with token auth, request timeouts, 429 retries, and
 * per-instance caches for the book list, the page list, and the page details.
 *
 * The caches make repeated reads cheap: a run that lists books once and loads
 * many page texts shares the requests. Concurrent misses for the same key
 * share one request. Entries expire after `cacheTtlMs`, page details are
 * bounded by `cacheMaxPageDetails`, and every create, update, or delete
 * clears the caches. List and text phases call the optional `onProgress`
 * reporter. Page detail fetches that 404 while loading texts are skipped
 * instead of failing the run.
 */
export class BookstackClient {
    private config: BookstackConfig;
    private readonly fetchFn: FetchLike;
    private listCache: AsyncCache;
    private detailCache: AsyncCache;

    /**
     * @param config - BookStack connection config; copied and validated.
     * @param fetchFn - Fetch implementation, injectable for tests.
     */
    constructor(config: BookstackConfig, fetchFn: FetchLike = fetch) {
        this.config = new BookstackClientConfiguration(config);
        this.fetchFn = fetchFn;
        this.listCache = this.createListCache();
        this.detailCache = this.createDetailCache();
    }

    /** Snapshot of the current connection config. */
    get currentConfig(): BookstackConfig {
        return { ...this.config };
    }

    /**
     * Replaces the connection config. Clears cached reads when the connection
     * target or cache settings change.
     */
    setConfig(config: BookstackConfig): void {
        const next = new BookstackClientConfiguration(config);
        const connectionChanged =
            next.baseUrl !== this.config.baseUrl ||
            next.tokenId !== this.config.tokenId ||
            next.tokenSecret !== this.config.tokenSecret;
        const cacheChanged =
            next.cacheTtlMs !== this.config.cacheTtlMs ||
            next.cacheMaxPageDetails !== this.config.cacheMaxPageDetails;
        this.config = next;
        if (cacheChanged) {
            this.listCache = this.createListCache();
            this.detailCache = this.createDetailCache();
        } else if (connectionChanged) {
            this.clearCache();
        }
    }

    /** Clears the book list, page list, and page details. */
    clearCache(): void {
        this.listCache.clear();
        this.detailCache.clear();
    }

    private createListCache(): AsyncCache {
        return new AsyncCache({ ttlMs: this.config.cacheTtlMs, maxEntries: LIST_CACHE_ENTRIES });
    }

    private createDetailCache(): AsyncCache {
        return new AsyncCache({
            ttlMs: this.config.cacheTtlMs,
            maxEntries: this.config.cacheMaxPageDetails,
        });
    }

    /** Verifies that the base URL and token work by reading the system endpoint. */
    async testConnection(): Promise<JsonObject> {
        return this.requestJson<JsonObject>('GET', '/system');
    }

    /**
     * Runs a search across all content, a book, or a chapter.
     *
     * @param query - BookStack search query.
     * @param options - Scope plus optional parent id, page and count.
     */
    async search(
        query: string,
        options: {
            scope?: SearchScope;
            id?: number | undefined;
            page?: number | undefined;
            count?: number | undefined;
        } = {},
    ): Promise<JsonObject> {
        const scope = options.scope ?? SearchScope.All;
        let path = '/search';
        if (scope === SearchScope.Book) {
            if (options.id === undefined) {
                throw new Error('book_id is required for a book search');
            }
            path = `/search/book/${options.id}`;
        } else if (scope === SearchScope.Chapter) {
            if (options.id === undefined) {
                throw new Error('chapter_id is required for a chapter search');
            }
            path = `/search/chapter/${options.id}`;
        }
        const params = new URLSearchParams({ query });
        if (options.page !== undefined) params.set('page', String(options.page));
        if (options.count !== undefined) params.set('count', String(options.count));
        return this.requestJson<JsonObject>('GET', path, { query: params });
    }

    /**
     * Lists a BookStack entity.
     *
     * @param entity - Entity to list.
     * @param options - Pagination, sort and `field:op=value` filters.
     */
    async list(
        entity: Entity,
        options: {
            count?: number | undefined;
            offset?: number | undefined;
            sort?: string | undefined;
            filters?: readonly string[] | undefined;
        } = {},
    ): Promise<JsonObject> {
        const params = new URLSearchParams();
        if (options.count !== undefined) params.set('count', String(options.count));
        if (options.offset !== undefined) params.set('offset', String(options.offset));
        if (options.sort) params.set('sort', options.sort);
        for (const filter of options.filters ?? []) {
            const equals = filter.indexOf('=');
            const key = (equals === -1 ? filter : filter.slice(0, equals)).trim();
            const value = equals === -1 ? '' : filter.slice(equals + 1);
            if (!key) throw new Error('filter must have the form field[:op]=value');
            params.append(`filter[${key}]`, value);
        }
        return this.requestJson<JsonObject>('GET', `/${ENTITY_PATHS[entity]}`, { query: params });
    }

    /**
     * Reads a collection completely via `count`/`offset` pagination.
     * Each request asks for 500 rows at a running offset; the loop stops when
     * a page comes back empty or the offset reaches the reported `total`.
     * Rows without a positive numeric id are dropped as malformed.
     */
    async listAll(entity: Entity): Promise<JsonObject[]> {
        const rows: JsonObject[] = [];
        const onProgress = this.config.onProgress;
        let reported = 0;
        let offset = 0;
        for (;;) {
            const params = new URLSearchParams({
                count: String(LIST_COUNT),
                offset: String(offset),
            });
            const page = await this.requestJson<BookstackList>('GET', `/${ENTITY_PATHS[entity]}`, {
                query: params,
            });
            const data = page.data ?? [];
            for (const item of data) {
                reported += 1;
                onProgress?.({
                    label: ENTITY_PATHS[entity],
                    done: reported,
                    total: page.total ?? 0,
                });
                if (typeof item.id === 'number' && item.id > 0) rows.push(item);
            }
            offset += data.length;
            if (data.length === 0 || (page.total !== undefined && offset >= page.total)) break;
        }
        return rows;
    }

    /** Reads one entity by id. */
    async get(entity: Entity, id: number): Promise<JsonObject> {
        return this.requestJson<JsonObject>('GET', `/${ENTITY_PATHS[entity]}/${id}`);
    }

    /** Creates an entity, returns the created record, and clears cached reads. */
    async create(entity: Entity, payload: JsonObject): Promise<JsonObject> {
        const created = await this.requestJson<JsonObject>('POST', `/${ENTITY_PATHS[entity]}`, {
            body: payload,
        });
        this.clearCache();
        return created;
    }

    /** Updates an entity, returns the updated record, and clears cached reads. */
    async update(entity: Entity, id: number, payload: JsonObject): Promise<JsonObject> {
        const updated = await this.requestJson<JsonObject>(
            'PUT',
            `/${ENTITY_PATHS[entity]}/${id}`,
            { body: payload },
        );
        this.clearCache();
        return updated;
    }

    /** Deletes an entity and clears cached reads. BookStack normally moves it to the recycle bin. */
    async remove(entity: Entity, id: number): Promise<void> {
        await this.requestJson<void>('DELETE', `/${ENTITY_PATHS[entity]}/${id}`);
        this.clearCache();
    }

    /**
     * Exports a book, chapter or page.
     *
     * @param entity - Book, chapter or page.
     * @param id - Entity id.
     * @param format - Export format.
     */
    async export(entity: Entity, id: number, format: ExportFormat): Promise<string | RawResponse> {
        if (entity === Entity.Shelf) {
            throw new Error('shelves do not have an export endpoint');
        }
        const response = await this.requestRaw(
            'GET',
            `/${ENTITY_PATHS[entity]}/${id}/export/${format}`,
        );
        if (TEXT_EXPORT_FORMATS.has(format)) {
            return response.data.toString('utf8');
        }
        return response;
    }

    /** Lists all books (cached per instance). */
    async listBooks(): Promise<readonly BookSummary[]> {
        return this.listCache.get('books', async () =>
            Object.freeze((await this.listAll(Entity.Book)).map(toBookSummary)),
        );
    }

    /** Lists every page in the knowledge base (cached per instance). */
    async listAllPages(): Promise<readonly PageSummary[]> {
        return this.listCache.get('pages', async () =>
            Object.freeze((await this.listAll(Entity.Page)).map(toPageSummary)),
        );
    }

    /**
     * Lists the pages of one book (numeric id, id as string, or slug).
     * Derived from the cached page list, so no extra request is made.
     */
    async listBookPages(book: number | string): Promise<readonly PageSummary[]> {
        const id = await this.resolveBookId(book);
        return Object.freeze((await this.listAllPages()).filter((page) => page.bookId === id));
    }

    /** Reads one page detail including editor source and revision metadata (id or slug). Cached. */
    async getPageDetail(page: number | string): Promise<PageDetail> {
        return this.pageDetail(page);
    }

    /** Reads one page including its markdown source (id or slug). */
    async getPage(page: number | string): Promise<PageContent> {
        const detail = await this.getPageDetail(page);
        return {
            id: detail.id ?? 0,
            name: detail.name ?? '',
            slug: detail.slug ?? '',
            markdown: markdownOf(detail),
        };
    }

    /**
     * Page texts (markdown, html fallback) of one book (id or slug).
     * Page details are cached, so later sweeps reuse the fetched rows.
     */
    async bookPageTexts(book: number | string): Promise<PageText[]> {
        const id = await this.resolveBookId(book);
        const pages = (await this.listAllPages()).filter((page) => page.bookId === id);
        return this.pageTexts(
            pages.map((page) => page.id),
            `book ${id} pages-md`,
        );
    }

    /** Page texts (markdown, html fallback) of every page in the knowledge base. */
    async allPageTexts(): Promise<PageText[]> {
        return this.pageTexts(
            (await this.listAllPages()).map((page) => page.id),
            'pages-md',
        );
    }

    private async resolveBookId(book: number | string): Promise<number> {
        if (typeof book === 'number') return book;
        // DIGITS guarantees a base-10 integer string.
        if (DIGITS.test(book)) return Number.parseInt(book, 10);
        const match = (await this.listBooks()).find((b) => b.slug === book);
        if (match === undefined) throw new Error(`BookStack book not found: ${book}`);
        return match.id;
    }

    private async pageDetail(page: number | string): Promise<PageDetail> {
        const numeric =
            typeof page === 'number' ? page : DIGITS.test(page) ? Number.parseInt(page, 10) : 0;
        if (numeric > 0) return this.pageDetailById(numeric);
        const key = String(page);
        const detail = await this.detailCache.get(`page:${key}`, () => this.fetchPageDetail(page));
        const id = detail.id ?? 0;
        if (id > 0) await this.detailCache.get(`page:${id}`, async () => detail);
        return detail;
    }

    private pageDetailById(id: number): Promise<PageDetail> {
        return this.detailCache.get(`page:${id}`, () => this.fetchPageDetail(id));
    }

    private fetchPageDetail(page: number | string): Promise<PageDetail> {
        return this.requestJson<PageDetail>('GET', `/pages/${encodeURIComponent(String(page))}`);
    }

    private async pageTexts(ids: number[], label: string): Promise<PageText[]> {
        const onProgress = this.config.onProgress;
        let done = 0;
        const details = await fetchPool(
            ids,
            Math.max(1, Math.floor(this.config.concurrency)),
            async (id) => {
                try {
                    const detail = await this.pageDetail(id);
                    done += 1;
                    onProgress?.({ label, done, total: ids.length });
                    return detail;
                } catch (error) {
                    if (error instanceof BookstackApiError && error.status === 404) {
                        // Deleted between list and detail - skip, do not fail the run.
                        done += 1;
                        onProgress?.({ label, done, total: ids.length });
                        return undefined;
                    }
                    throw error;
                }
            },
        );
        return details
            .filter((detail): detail is PageDetail => detail !== undefined)
            .map((detail) => ({
                id: detail.id ?? 0,
                name: detail.name ?? '',
                slug: detail.slug ?? '',
                text: markdownOf(detail),
            }));
    }

    private async requestJson<T>(
        method: string,
        path: string,
        options: { query?: URLSearchParams; body?: JsonObject } = {},
    ): Promise<T> {
        const response = await this.request(method, path, options);
        // DELETE endpoints return 204 with no body; callers use T = void.
        if (response.status === 204) return undefined as T;
        const contentType = response.headers.get('content-type') ?? '';
        if (contentType.includes('application/json')) {
            // Every requestJson caller expects a JSON body.
            return (await response.json()) as T;
        }
        throw new Error(`BookStack returned an unexpected content type: ${contentType}`);
    }

    private async requestRaw(
        method: string,
        path: string,
        options: { query?: URLSearchParams; body?: JsonObject } = {},
    ): Promise<RawResponse> {
        const response = await this.request(method, path, options);
        if (response.status === 204) return { data: Buffer.alloc(0), contentType: '' };
        return {
            data: Buffer.from(await response.arrayBuffer()),
            contentType: response.headers.get('content-type') ?? '',
        };
    }

    private async request(
        method: string,
        path: string,
        options: { query?: URLSearchParams; body?: JsonObject } = {},
    ): Promise<Response> {
        if (!this.config.baseUrl) {
            throw new Error('BookStack base URL is not configured');
        }
        const url = apiUrl(this.config.baseUrl, path, options.query);
        const headers: Record<string, string> = {
            Authorization: `Token ${this.config.tokenId}:${this.config.tokenSecret}`,
            Accept: 'application/json, text/plain, */*',
        };
        if (options.body !== undefined) headers['Content-Type'] = 'application/json';

        for (let attempt = 0; ; attempt++) {
            let response: Response;
            try {
                const init: RequestInit = {
                    method,
                    headers,
                    signal: AbortSignal.timeout(this.config.timeoutMs),
                };
                if (options.body !== undefined) init.body = JSON.stringify(options.body);
                response = await this.fetchFn(url, init);
            } catch (error) {
                // fetch rejects with an Error; keep its message for the caller.
                throw new Error(`BookStack request failed: ${(error as Error).message}`, {
                    cause: error,
                });
            }
            if (response.status === 429 && attempt < this.config.maxRetries) {
                await sleep(
                    retryDelayMs(
                        response,
                        attempt,
                        this.config.retryBaseDelayMs,
                        this.config.retryMaxDelayMs,
                    ),
                );
                continue;
            }
            if (!response.ok) {
                throw await this.toApiError(response);
            }
            return response;
        }
    }

    private async toApiError(response: Response): Promise<BookstackApiError> {
        let message = `BookStack request failed with HTTP ${response.status}`;
        let code: number | undefined;
        try {
            const body: unknown = await response.json();
            if (isRecord(body) && isRecord(body.error)) {
                if (typeof body.error.message === 'string') message = body.error.message;
                if (typeof body.error.code === 'number') code = body.error.code;
            }
        } catch {
            // Non-JSON error body: keep the status-based message.
        }
        return new BookstackApiError(response.status, message, code);
    }
}

/**
 * Runs one async job per id with a bounded number of concurrent requests,
 * preserving the input order in the result array.
 */
async function fetchPool<T>(
    ids: number[],
    size: number,
    job: (id: number) => Promise<T | undefined>,
): Promise<Array<T | undefined>> {
    const results: Array<T | undefined> = new Array(ids.length);
    let next = 0;
    async function worker(): Promise<void> {
        for (;;) {
            const index = next;
            next += 1;
            if (index >= ids.length) return;
            // The loop guard above keeps index inside the array.
            results[index] = await job(ids[index] as number);
        }
    }
    const workers: Array<Promise<void>> = [];
    for (let i = 0; i < size; i++) workers.push(worker());
    await Promise.all(workers);
    return results;
}
