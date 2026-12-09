# @johannes.latzel/bookstack-client

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](https://opensource.org/licenses/MIT)
[![NPM](https://nodei.co/npm/@johannes.latzel/bookstack-client.svg?style=shields&data=n,v,u,d,s)](https://www.npmjs.com/package/@johannes.latzel/bookstack-client)
[![version](https://img.shields.io/github/package-json/v/johanneslatzel/bookstack-client)](https://github.com/johanneslatzel/bookstack-client/releases)
[![TypeScript](https://img.shields.io/badge/TypeScript-6.0-blue)](https://www.typescriptlang.org/)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen)](https://github.com/johanneslatzel/bookstack-client/pulls)
[![Feedback Welcome](https://img.shields.io/badge/feedback-welcome-brightgreen)](https://github.com/johanneslatzel/bookstack-client/discussions)
[![codecov](https://codecov.io/gh/johanneslatzel/bookstack-client/graph/badge.svg)](https://codecov.io/gh/johanneslatzel/bookstack-client)
[![CI](https://github.com/johanneslatzel/bookstack-client/actions/workflows/ci.yml/badge.svg)](https://github.com/johanneslatzel/bookstack-client/actions/workflows/ci.yml)
[![Socket Badge](https://badge.socket.dev/npm/package/@johannes.latzel/bookstack-client/latest)](https://socket.dev/npm/package/@johannes.latzel/bookstack-client)
[![AI Assisted Yes](https://img.shields.io/badge/AI%20Assisted-Yes-green)](https://github.com/mefengl/made-by-ai)

Caching BookStack REST client for Node.js.

## Features

- Token authentication, request timeouts, and configurable 429 retries
- Per-instance caches with request coalescing, TTL, and a page-detail bound
- Typed book and page reads, cached page details, and editor-aware page source selection
- CRUD support for books, chapters, pages, and shelves
- Export support for books, chapters, and pages; shelves have no export endpoint

## Prerequisites

- Node.js >= 22
- ESM

## Installation

```bash
npm install @johannes.latzel/bookstack-client
```

## Documentation

Full documentation at **[johanneslatzel.github.io/bookstack-client](https://johanneslatzel.github.io/bookstack-client/)**.

## Contributing

Issues and PRs are welcome at [github.com/johanneslatzel/bookstack-client](https://github.com/johanneslatzel/bookstack-client).

## License

MIT. See [`LICENSE`](LICENSE).
