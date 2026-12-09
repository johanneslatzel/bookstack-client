# API Reference

## `BookstackClient`

`new BookstackClient(config: BookstackConfig, fetchFn?: typeof fetch)`

Generic entity API:

| Method                                                                           | Description                                                                                          |
| -------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `testConnection()`                                                               | GET `/system`; returns the system info.                                                              |
| `search(query, options?)`                                                        | Search all content, a book, or a chapter.                                                            |
| `list(entity, options?)`                                                         | One list page: `count` (server max 500), `offset`, `sort`, `filters`.                                |
| `listAll(entity)`                                                                | Full collection via `count`/`offset` pagination (cached by `listBooks`/`listAllPages`).              |
| `get(entity, id)`                                                                | Read one entity by id.                                                                               |
| `create(entity, payload)` / `update(entity, id, payload)` / `remove(entity, id)` | Write operations; delete goes to the recycle bin.                                                    |
| `export(entity, id, format)`                                                     | `html`/`plaintext`/`markdown` return text; `pdf`/`zip` return a `RawResponse`; shelves are rejected. |

Typed read API (cached per instance):

| Method                | Description                                                                       |
| --------------------- | --------------------------------------------------------------------------------- |
| `listBooks()`         | All books as a read-only `BookSummary[]`.                                         |
| `listAllPages()`      | All pages as a read-only `PageSummary[]`.                                         |
| `listBookPages(book)` | Pages of one book (id, id as string, or slug); derived from the cached page list. |
| `getPageDetail(page)` | One page detail (id or slug) as `PageDetail`; cached.                             |
| `getPage(page)`       | One page (id or slug) as `PageContent`; markdown with html fallback.              |
| `bookPageTexts(book)` | `PageText[]` of one book; details fetched with bounded concurrency.               |
| `allPageTexts()`      | `PageText[]` of every page.                                                       |

Cached reads coalesce concurrent misses, expire after `cacheTtlMs`, and page details are bounded by `cacheMaxPageDetails`. Cached book and page snapshots are frozen.

Config access: `currentConfig` returns a snapshot, `setConfig(config)` validates and replaces it, and `clearCache()` drops cached reads. `setConfig` clears caches when the connection target or cache settings change; other settings keep them.

## Page sources

`selectPageSource(detail: PageDetail, requested?: 'markdown' | 'raw' | 'html'): PageSource`

Selects the stored source of a page. Markdown-editor pages expose `markdown`. WYSIWYG pages have no Markdown source, so markdown requests fall back to the stored `raw_html` editor source instead of the rendered `html` view. The result reports the actual `format`, the `content`, the `editor`, and whether a fallback was used. This helper is pure and does not perform a request.

## Types

- `Entity`: string enum `Book`, `Chapter`, `Page`, `Shelf`
- `ExportFormat`: string enum `Html`, `Plaintext`, `Markdown`, `Pdf`, `Zip`
- `SearchScope`: string enum `All`, `Book`, `Chapter`
- `BookSummary`: `id`, `name`, `slug`, `updatedAt`
- `PageSummary`: `id`, `name`, `slug`, `updatedAt`, `bookId`
- `PageDetail`: `id`, `name`, `slug`, `markdown`, `raw_html`, `html`, `editor`, `updated_at`, `revision_count`
- `PageContent`: `id`, `name`, `slug`, `markdown`
- `PageText`: `id`, `name`, `slug`, `text`
- `PageSourceFormat`: `markdown`, `raw_html`, `html`
- `PageSourceRequest`: `markdown`, `raw`, `html`
- `PageSource`: `format`, `content`, `editor`, `fallback`
- `RawResponse`: `data` (Buffer), `contentType`
- `JsonObject`: loose entity row
- `BookstackApiError`: `status`, `code`
- `BookstackConfig`: connection settings accepted by the client and the configuration class
- `ProgressReport`: `label`, `done`, `total`
- `DEFAULT_TIMEOUT_MS`, `DEFAULT_MAX_RETRIES`, `DEFAULT_RETRY_BASE_DELAY_MS`, `DEFAULT_RETRY_MAX_DELAY_MS`, `DEFAULT_CONCURRENCY`, `DEFAULT_CACHE_TTL_MS`, `DEFAULT_CACHE_MAX_PAGE_DETAILS`: exported defaults

## Configuration

`new BookstackClientConfiguration(overrides?)` reads `BOOKSTACK_*` environment variables and applies constructor overrides. `cacheTtlMs` defaults to `300000` and `cacheMaxPageDetails` defaults to `1000`; either value can be `0` to disable that limit.
