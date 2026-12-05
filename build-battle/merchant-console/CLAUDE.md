# Northwind Payments — Merchant Console

The internal tool support and ops staff use to look up a payment, refund it, work the dispute queue, and issue virtual cards.

Northwind Payments is fictional. Every merchant, cardholder, amount, and card in this app is generated.

## Run it

```bash
npm install
npm run dev
```

No database, no seed step, no Docker.

Other commands (run from `build-battle/merchant-console/`):

```bash
npm test                                   # vitest run, node env, no DOM; only src/**/*.test.ts
npx vitest run src/lib/csv.test.ts         # one test file
npx vitest run -t "writes a header row"    # tests matching a name
npm run lint                               # eslint .
npm run build                              # production build, also type-checks
```

`@/*` maps to `src/*` (tsconfig paths; vitest picks it up via `vite-tsconfig-paths`).

## How the pieces connect

- Pages in `src/app/` are server components. They call the query builder in `src/data/queries.ts` directly against the in-memory store rather than fetching their own API. The route handlers in `src/app/api/` are thin wrappers over the same functions, so a list, a page, and an export all see identical filtering.
- Plain links drive downloads. The Export button on `/payments` opens a drawer (`src/app/payments/export-dialog.tsx`, a client component) where ops pick columns and scope. Its Download button is an `<a href="/api/payments/export?scope=...&columns=...">`, and the route validates both, then returns CSV with a `content-disposition` header. There is no client-side fetch.
- The CSV serializer in `src/lib/csv.ts` is shared by the export route and its tests. It takes an explicit column list, so changes to what gets exported belong there, not in the route. The column ids, labels and last-four-off default live in `src/lib/export-columns.ts`, which the dialog also imports.

## Data lives in memory

Seed data is JSON, loaded into a store module at boot. Route handlers read and write that store.

- Writes last for the life of the dev server and vanish on restart. That is expected.
- Persistence is tracked separately as NWP-203. **Do not add a database, an ORM, or migrations.**
- If you need more seed data, add it to the JSON. Never edit seed data to make a failing case disappear.

## Where the rest of the context lives

This file loads every session, so it stays short. Detail that only matters once you open a particular kind of file lives in `.claude/rules/` and loads when you do:

| Rule | Applies to |
| --- | --- |
| `money.md` | `src/lib/`, `src/app/api/`, `src/data/` |
| `api-routes.md` | `src/app/api/` |
| `cards.md` | anything card-related |
| `components.md` | `src/components/`, `src/app/` |

## Conventions

These four explain most of the code, and breaking them is how bugs get in here.

1. **Money is integer minor units.** `$250.00` is `25000`. No floats, no strings with currency symbols. Format once, at the edge, next to its currency code.
2. **Storage and bucketing are UTC.** Display converts to the merchant's timezone. Nothing else does.
3. **One query builder.** Payment filtering goes through the builder behind `GET /api/payments`. A second implementation is a bug, not a shortcut.
4. **Validate on the server.** Anything from the client — column names, currencies, limits, statuses — is checked against an allowlist before it reaches a query, a filename, or the store.

## Card rules

- Generated numbers use the `4242` test BIN and a valid Luhn check digit. Nothing here may resemble a real PAN.
- The full number is returned exactly once, in the creation response. After that, last four only.
- Status is a state machine: `active ⇄ frozen`, either to `cancelled`, and `cancelled` is terminal.

## Layout

| Path | What lives there |
| --- | --- |
| `src/app/` | Console routes: overview, payments, disputes, payouts. Cards is NWP-201 and does not exist yet |
| `src/app/api/` | Route handlers |
| `src/data/` | Seed JSON, the in-memory store, and types |
| `src/components/` | Tremor-based primitives and the console's own components |
| `src/lib/` | Money, date, and CSV helpers, each with a `.test.ts` beside it. Read these before touching an amount |

## Before you push

Run `npm test`, then `/ship-ready`. The skill checks the rules above, not just formatting.
