# Estate — apartment & room tracking

A property manager for one building: floors through rooms, who is moving in and
out, and what rent has come in.

React 19 + [HeroUI v3](https://heroui.com) + Tailwind 4 on the front, Node +
Express 5 + SQLite on the back. One process, one database file, one container.

---

## Running it

### With Docker (how you would deploy it)

> **Putting it on a server?** [`DEPLOY.md`](DEPLOY.md) is the step-by-step:
> domain, HTTPS, firewall, off-site backups, adding your staff.

```bash
cp .env.example .env      # set ADMIN_EMAIL and ADMIN_PASSWORD
docker compose up -d
```

The first start creates the database, applies migrations and makes your owner
account. There is no demo data in production, and **the server refuses to start
in production without `ADMIN_PASSWORD`** rather than creating an owner with a
password anyone could look up.

### Locally

```bash
npm install
npm run dev:server   # API + database on :3000
npm run dev          # client on :5173, proxying /api to :3000
```

Or serve the built client from the API, exactly as production does:

```bash
npm run build && npm start   # everything on :3000
```

```bash
npm run lint
npm run test         # 60 tests: client logic, components, and the server
```

CI runs lint, tests, a build, the "refuses to seed in production" check, and a
Docker build with a health check — see `.github/workflows/ci.yml`.

### Demo accounts

Only outside production, and only when the database is empty:

| Role    | Email              | Password     | Can do                                     |
| ------- | ------------------ | ------------ | ------------------------------------------ |
| Owner   | admin@estate.app   | `admin123`   | Everything, including accounts and backups |
| Manager | manager@estate.app | `manager123` | Floors, apartments, rooms and rent         |
| Staff   | staff@estate.app   | `staff123`   | Room status and recording rent             |

---

## Security

This app used to run entirely in the browser, which meant the permission checks
ran on the same machine as the person being checked. Changing one field in
`localStorage` from `"staff"` to `"admin"` was enough to become an owner. That
is no longer possible, and the difference is where the checks live.

- **Passwords** are hashed with **scrypt** — a memory-hard KDF, not a plain
  digest — with a per-account salt, on the server. Comparison is constant-time,
  and a login attempt for an address that does not exist still runs a hash so
  the response time cannot be used to discover which accounts are real.
- **Sessions** are opaque tokens in an **HttpOnly, SameSite=Lax** cookie
  (`Secure` in production), backed by a row in the database. Script on the page
  cannot read them, and a session can be *revoked* — changing somebody's
  password, role or status drops their sessions immediately.
- **Permissions** are enforced in the server. `PERMISSIONS` in
  `server/permissions.js` is the authority; the client keeps a copy of the same
  table only to decide what to *show*.
- **Brute force** is slowed: eight failures for one address locks it for fifteen
  minutes.
- **CSRF**: cookies travel automatically, so any state-changing request carrying
  a cross-origin `Origin` header is refused.
- **Headers**: a strict CSP, `nosniff`, `X-Frame-Options: DENY` and HSTS in
  production.

| Role    | structure | roomStatus | rent | users | data |
| ------- | :-------: | :--------: | :--: | :---: | :--: |
| Owner   |     ✓     |     ✓      |  ✓   |   ✓   |  ✓   |
| Manager |     ✓     |     ✓      |  ✓   |       |      |
| Staff   |           |     ✓      |  ✓   |       |      |
| Viewer  |           |            |      |       |      |

One rule sits beside them: the **last owner who can still sign in** cannot be
demoted, deactivated or deleted. Without it, one owner setting their own role to
"Can look only" locked the app permanently, with no way back.

---

## Data

**Money is stored as whole minor units** — paisa, cents — everywhere on the
server and everywhere on the wire. `0.1 + 0.2 !== 0.3` in binary floating point
and rent gets added up, so a decimal point exists only at the moment a person
reads or types one. The API rejects a fractional amount rather than rounding it
quietly.

**Every row carries a `version`.** A client sends back the version it read, and
a write against a stale one is refused with `409` instead of silently erasing
whatever happened in between. Last-write-wins loses data quietly; this does not.

**The rent ledger is append-only.** A payment records that money changed hands,
so it is never edited or deleted — only **voided**, which keeps the row, who
voided it and why. A mistake and its correction stay visible to whoever
reconciles the books later.

**Rent is owed by the month.** Each payment names the month it settles, which
need not be the month it arrived, so a payment can be back-dated. A space is
paid when the total against the current month covers its price; anything short
is *part paid*, and every month since move-in with a shortfall is arrears. A
**deposit** settles no month at all — it is money held, and giving it one would
make that month read as paid.

**Occupancy is stamped.** Each space carries `occupiedSince`, set when it is
taken and cleared when it is freed. That is what separates one occupancy from
the next, and it lets a room be let, paid, freed, re-let and paid again in the
same week without either payment overwriting the other:

```
Mon   BC1 occupiedSince = Mon    ledger: A paid Mon             -> paid
      tenant leaves               occupiedSince cleared, ledger untouched
Tue   BC1 occupiedSince = Tue    ledger: A paid Mon, B paid Tue -> paid
```

Monday's payment survives the turnover, still attributed to A, and still
findable by filtering the ledger to Monday.

### Backups

Three layers, and only one of them is automatic:

1. **Nightly snapshots** — `VACUUM INTO` writes a consistent copy while the app
   runs (copying the file by hand under WAL can capture a torn state). Kept in
   `data/backups`, pruned to `BACKUP_KEEP`.
2. **Download / restore** on the home page, for an owner.
3. **The volume** — `data/` holds everything.

> The nightly snapshots are on the same disk. They protect against a bad restore
> or a mistaken delete, **not** against losing the machine. Copy `data/` off the
> box on a schedule.

---

## Structure

```
server/
  db.js            SQLite connection, PRAGMAs, migrations. The only SQL layer —
                   moving to Postgres means rewriting this and nothing above it
  auth.js          scrypt hashing, sessions, cookies, login rate limiting
  permissions.js   the authoritative role table
  core.js          ids, money, version checks, audit, row <-> JSON
  routes.js        every endpoint
  app.js           middleware, CSP, the built client, error handling
  seed.js          first-run data
  index.js         boot, housekeeping, nightly backup, graceful shutdown
  server.test.js   28 tests over the guarantees above

src/
  lib/
    api.js         HTTP client. Was the database; now a thin fetch layer
    constants.js   enums with labels and chip colours
    format.js      dates, month keys, money, countdowns
  context/
    AuthContext    asks the server who we are; derives what to show
    DataContext    one snapshot, derived roll-ups, resync on focus
  components/      AppShell, ErrorBoundary, DataGrid, FilterBar, FormModal,
                   BookingDialog, ConfirmDialog, BackupControls, LegacyImport,
                   Fields, StatusCard, StatusChip, Countdown, RowActions, Icons
  hooks/           useCascade — what a delete would take with it
  pages/           Login, Dashboard, Floors, Apartments, Rooms, Notices,
                   Reservations, Payments, Users, Activity
```

Pages load on demand (`React.lazy`), so opening the login screen does not
download the booking dialog and the rent ledger with it.

---

## Upgrading from the browser-only version

Sign in as an owner. If this browser still holds data from before there was a
server, the home page offers to move it across — once. A copy is downloaded
first, so a failed import is never the moment the data was lost. Amounts are
converted to minor units on the way in, and anything already on the server with
the same id is left alone.

---

## Moving to Postgres

`server/db.js` is the seam: it is the only module that speaks SQL, and every
statement goes through it. The schema is plain SQL with no SQLite-only types.
Swap the driver, keep the migrations, and nothing above it changes.

SQLite is a real choice here rather than a placeholder — one property and a
handful of staff is orders of magnitude below what it handles, and "the backup
is one file" is a genuine operational advantage. Reach for Postgres when you
need several machines serving the same data.

---

## What this does not do

Worth knowing before you rely on it:

- **One machine.** No horizontal scaling; SQLite is a file on a disk.
- **No TLS of its own.** Put it behind a reverse proxy (Caddy, nginx, a load
  balancer) that terminates HTTPS. `Secure` cookies and HSTS assume you have.
- **No email.** No password reset, no invitations — an owner sets passwords.
- **No per-tenant isolation.** One building, one set of books.
- **Concurrency is optimistic, not locked.** Two people editing the very same
  record still race; the loser is told, rather than silently overwritten.
