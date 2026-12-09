export { BookstackApiError, BookstackClient } from './lib/client.js';
export { PageSourceFormat, PageSourceRequest, selectPageSource } from './lib/page-source.js';
export { Entity, ExportFormat, SearchScope } from './lib/client.js';
export type {
    BookSummary,
    JsonObject,
    PageContent,
    PageSummary,
    PageText,
    RawResponse,
} from './lib/client.js';
export {
    BookstackClientConfiguration,
    DEFAULT_CACHE_MAX_PAGE_DETAILS,
    DEFAULT_CACHE_TTL_MS,
    DEFAULT_CONCURRENCY,
    DEFAULT_MAX_RETRIES,
    DEFAULT_RETRY_BASE_DELAY_MS,
    DEFAULT_RETRY_MAX_DELAY_MS,
    DEFAULT_TIMEOUT_MS,
} from './lib/config.js';
export type { PageDetail, PageSource } from './lib/page-source.js';
export type { BookstackConfig, ProgressReport } from './lib/config.js';
