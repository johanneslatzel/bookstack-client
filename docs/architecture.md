# Architecture

`BookstackClient` is a fetch-based client for the BookStack REST API. It sends `Authorization: Token <tokenId>:<tokenSecret>`, applies a request timeout (`AbortSignal.timeout`), and retries rate limited (HTTP 429) responses with exponential backoff, honoring a `Retry-After` header when present.

## Caching

The book list, the page list, and page details are cached per client instance. A run that lists books once and loads many page texts shares the requests. Concurrent misses for the same key share one in-flight request, and a load that started before `clearCache` is not written back.

Cached book and page snapshots are frozen. The cached list reads (`listBooks`, `listAllPages`, `listBookPages`) return readonly arrays, so callers cannot mutate cached state.

Entries expire after `cacheTtlMs` (default five minutes). Page details are bounded by `cacheMaxPageDetails` (default 1000). Set either value to `0` to disable that limit. A page slug lookup is cached under the slug and under the id returned by BookStack.

`setConfig` clears the caches when the base URL, token, TTL, or page-detail bound changes. Timeout, retry, concurrency, and progress changes keep the caches. Every create, update, or delete clears the caches so a long-running client does not serve stale reads after a write.

`listBookPages` and `bookPageTexts` derive a book's pages from the cached global page list instead of issuing a filtered request per book; `allPageTexts` reads every page from the same list.

## Page sources

`getPageDetail` returns the editor source (`markdown` or `raw_html`), the rendered `html`, the `editor`, and the revision metadata. Page details are cached.

`selectPageSource` turns a detail into a writable source. Markdown pages use `markdown`; WYSIWYG pages fall back to `raw_html`. The rendered `html` view is never selected for editing because BookStack expands page includes and filters editor attributes there. `getPage` keeps the separate readable-text policy: markdown when present, otherwise rendered HTML.

## Progress

Long-running collection reads (`listAll` and page text loads) call the optional `onProgress` reporter per row with `label`, `done`, and `total`.

## Error handling

Non-2xx responses raise `BookstackApiError` (HTTP status plus, when present, the BookStack error code and message). Credentials never appear in error messages. Page detail fetches that 404 while loading texts are skipped instead of failing the run.

## BookStack contract

- Search: `/api/search`, `/api/search/book/{id}`, `/api/search/chapter/{id}`
- CRUD: `/api/books`, `/api/chapters`, `/api/pages`, `/api/shelves`
- Exports: book, chapter, and page `html|pdf|plaintext|markdown|zip`; shelves have no export
- Lists: `count` (server default 100, server max 500), `offset`, `sort`, `filters`
- Full reads page 500 rows per request until `offset >= total`
- The base URL may point at the site root or already end in `/api`
- Deletes normally go to the recycle bin
- Image/cover upload uses multipart and is not exposed
