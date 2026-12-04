# Quick Start

## Install

```bash
npm install @johannes.latzel/bookstack-client
```

Set `BOOKSTACK_URL`, `BOOKSTACK_TOKEN_ID`, and `BOOKSTACK_TOKEN_SECRET` before creating the client. See [Environment Variables](env.md).

```ts
import {
    BookstackClient,
    BookstackClientConfiguration,
    Entity,
    ExportFormat,
    SearchScope,
} from '@johannes.latzel/bookstack-client';

const client = new BookstackClient(new BookstackClientConfiguration());
```

Examples:

```ts
await client.testConnection();
await client.search('cats', { scope: SearchScope.Book, id: 4 });
await client.list(Entity.Page, { count: 10, offset: 20, sort: '-name', filters: ['book_id=4'] });
await client.listAll(Entity.Book);
await client.get(Entity.Page, 12);
await client.getPage('some-page-slug');
await client.export(Entity.Page, 12, ExportFormat.Markdown);

const books = await client.listBooks();
const pages = await client.listBookPages('some-book-slug');
const texts = await client.bookPageTexts('some-book-slug');
const all = await client.allPageTexts();

// full write support (same client)
await client.create(Entity.Page, { book_id: 4, name: 'Notes', markdown: '# Notes' });
await client.update(Entity.Page, 12, { name: 'Renamed' });
await client.remove(Entity.Page, 12);
```

## Progress Reporting

```ts
const client = new BookstackClient(
    new BookstackClientConfiguration({
        onProgress: ({ label, done, total }) => console.log(label + ': ' + done + '/' + total),
    }),
);
```

## Full API

See [API Reference](api-reference.md).
