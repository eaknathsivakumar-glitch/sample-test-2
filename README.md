# boardly-lite

A tiny board of cards (test fixture for Revolte). The server needs a PostgreSQL database: it checks `DATABASE_URL`
(default `postgres://app@127.0.0.1:5432/boardly`) before it listens, and exits with an error when it cannot reach it.

- `npm start` runs it on port 3000 (`PORT` to change).
- `GET /api/cards` lists cards; `POST /api/cards` with `{ "title": "..." }` adds one (400 without a title).
- The page at `/` shows the cards and a form to add one.
