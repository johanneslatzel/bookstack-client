# Environment Variables

| Variable                           | Type    | Default  | Description                                          |
| ---------------------------------- | ------- | -------- | ---------------------------------------------------- |
| `BOOKSTACK_URL`                    | string  | empty    | BookStack base URL (root or `/api`)                  |
| `BOOKSTACK_TOKEN_ID`               | string  | empty    | API token id                                         |
| `BOOKSTACK_TOKEN_SECRET`           | string  | empty    | API token secret                                     |
| `BOOKSTACK_TIMEOUT_MS`             | integer | `10000`  | Request timeout in milliseconds                      |
| `BOOKSTACK_MAX_RETRIES`            | integer | `5`      | 429 retries                                          |
| `BOOKSTACK_RETRY_BASE_DELAY_MS`    | integer | `1000`   | 429 backoff base delay in milliseconds (doubles)     |
| `BOOKSTACK_RETRY_MAX_DELAY_MS`     | integer | `30000`  | 429 backoff delay cap in milliseconds                |
| `BOOKSTACK_CONCURRENCY`            | integer | `3`      | Concurrent page detail requests                      |
| `BOOKSTACK_CACHE_TTL_MS`           | integer | `300000` | Cached read TTL in milliseconds; `0` disables expiry |
| `BOOKSTACK_CACHE_MAX_PAGE_DETAILS` | integer | `1000`   | Maximum cached page details; `0` is unlimited        |

Constructor overrides take precedence. The progress reporter cannot be set from the environment.
