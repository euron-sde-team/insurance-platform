# ShieldSure — Motor Insurance Platform

<p align="center">
  <strong>Motor insurance, with the maths on show.</strong><br />
  Versioned products, transparent rating, audited underwriting, and a claims
  workflow where assessment, approval, and payment are separated — and every
  step carries a reason code and a name.
</p>

<p align="center">
  <a href="https://github.com/euron-sde-team/insurance-platform/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/euron-sde-team/insurance-platform/actions/workflows/ci.yml/badge.svg" /></a>
  <img alt="Tests passing" src="https://img.shields.io/badge/tests-passing-brightgreen" />
  <img alt="Backend coverage 100%" src="https://img.shields.io/badge/backend%20coverage-100%25-brightgreen" />
  <img alt="Python 3.12" src="https://img.shields.io/badge/python-3.12-blue" />
  <img alt="FastAPI" src="https://img.shields.io/badge/FastAPI-0.168.1-teal" />
  <img alt="React 19" src="https://img.shields.io/badge/React-19-61dafb" />
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-7.1-blue" />
  <img alt="Tailwind CSS 4" src="https://img.shields.io/badge/Tailwind%20CSS-4-38bdf8" />
  <img alt="SQLite" src="https://img.shields.io/badge/SQLite-3-003550" />
  <a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-green" /></a>
  <a href="https://github.com/euron-sde-team/insurance-platform"><img alt="GitHub stars" src="https://img.shields.io/github/stars/euron-sde-team/insurance-platform" /></a>
</p>

<p align="center">
  <img alt="ShieldSure dashboard" src="docs/assets/screenshots/02-dashboard.png" width="920" />
</p>

> **Built by Euron Code** — an AI coding agent that explores, tests first, and
> ships working software end to end: backend, frontend, docs, CI, and
> screenshots, with every gate (tests, lint, production build) verified before
> a single commit is pushed.

---

## Table of contents

- [Overview](#overview)
- [Features](#features)
- [Screenshots](#screenshots)
- [Architecture](#architecture)
- [Workflow](#workflow)
- [Enforced rules](#enforced-rules)
- [Roles & demo accounts](#roles--demo-accounts)
- [Quick start](#quick-start)
- [Verification](#verification)
- [API reference](#api-reference)
- [Project layout](#project-layout)
- [Design decisions](#design-decisions)
- [UI & design system](#ui--design-system)
- [Troubleshooting](#troubleshooting)
- [License](#license)

---

## Overview

ShieldSure is a complete, runnable motor insurance platform — not a mockup.
It covers the full lifecycle an insurer actually runs:

1. **Product versions** — comprehensive and third-party policies with base
   premiums, own-damage / third-party limits, deductibles, and tax rates,
   versioned so edits never rewrite history.
2. **Quoting** — deterministic, explained rating. Age and prior-claims factors
   are applied to a versioned base premium, and every quote carries a
   human-readable breakdown plus a frozen coverage snapshot.
3. **Underwriting** — brokers submit; underwriters decide with a reason code
   (approved / declined / referred).
4. **Issuance & renewal** — approved quotes become 365-day policies; renewal
   issues a fresh policy and expires the old one.
5. **Claims** — intake registers, assessors assess, approvers approve within a
   delegated limit, and payments settle against a stored settlement
   calculation. No single role can do the whole chain.

The stack is deliberately boring and deployable: **FastAPI + SQLAlchemy**
(SQLite, integer cents everywhere) behind a **React 19 + Vite + TypeScript +
Tailwind CSS 4** frontend. No API keys, no external services, no build-time
secrets. The whole thing runs with `docker compose up --build` or two
terminal commands.

## Features

| Area | What it does |
|---|---|
| **Versioned products** | Create and patch product versions (admin only). Patches affect future quotes only — issued policies keep the coverage and premium they were sold with. |
| **Transparent rating** | Age factors (young/old drivers) and prior-claims factors applied to the base premium; tax rounds half-up; every quote shows its full breakdown. |
| **Snapshot freezing** | Quotes and policies store JSON snapshots of coverage and premium — never references into mutable product rows. |
| **Underwriting decisions** | Submit + decide with mandatory reason codes; invalid decision/reason pairs are rejected with `422`. |
| **Policy issuance & renewal** | Only approved quotes can be issued. Renewal creates a new 365-day policy and expires the previous one. |
| **Claims workspace** | Register → assess → approve → partial payments → settle. Settlement waterfall: OD limit caps first, then the deductible is subtracted. |
| **Delegated approval limits** | Approvers carry an approval ceiling (seeded at $50,000); over-limit approvals return `403`, and no one can approve their own assessment. |
| **Coverage-window guard** | A claim whose incident date falls outside the policy term is rejected with `422` at registration. |
| **Audit trail** | Every state change writes an audit event (entity, from → to, actor, reason code, timestamp) in the same transaction. Browsable per-claim history and a global, filterable audit page with CSV export. |
| **Role-based access** | 8 roles enforced server-side on every mutating route. The UI hides actions a role cannot perform; the API enforces the same gates. |
| **Dashboard** | Live counts, premium and payout totals, "your next actions" per role, recent quotes/policies/claims, and a recent-activity feed. |
| **CSV export** | Filtered quotes, policies, claims, and audit lists export to CSV from the UI. |

## Screenshots

All screenshots are captured at 1280 × 813 against a seeded end-to-end
workflow (quote → approval → policy → claim). Recapture them with
[`scripts/shots.mjs`](scripts/shots.mjs) — see [Troubleshooting](#troubleshooting).

<table>
  <tr>
    <td align="center" width="50%">
      <img alt="Sign-in screen with one-click role picker" src="docs/assets/screenshots/01-login.png" width="100%" />
      <br /><strong>Sign in</strong> — one-click role picker for all 8 demo accounts
    </td>
    <td align="center" width="50%">
      <img alt="Dashboard with stats, next actions, and recent activity" src="docs/assets/screenshots/02-dashboard.png" width="100%" />
      <br /><strong>Dashboard</strong> — counts, money totals, role-aware next actions
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img alt="Products workspace listing versioned product versions" src="docs/assets/screenshots/03-products.png" width="100%" />
      <br /><strong>Products</strong> — versioned product catalogue (admin-editable)
    </td>
    <td align="center" width="50%">
      <img alt="Quotes workspace with rating breakdown" src="docs/assets/screenshots/04-quotes.png" width="100%" />
      <br /><strong>Quotes</strong> — rating breakdown and decision workflow
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img alt="Policies workspace" src="docs/assets/screenshots/05-policies.png" width="100%" />
      <br /><strong>Policies</strong> — issuance and renewal, 365-day terms
    </td>
    <td align="center" width="50%">
      <img alt="Claims workspace with settlement calculation and history" src="docs/assets/screenshots/06-claims.png" width="100%" />
      <br /><strong>Claims workspace</strong> — assessment, approval, payments, history
    </td>
  </tr>
</table>

<table>
  <tr>
    <td align="center">
      <img alt="Audit trail page" src="docs/assets/screenshots/07-audit.png" width="880" />
      <br /><strong>Audit trail</strong> — every state change, with actor and reason code
    </td>
  </tr>
</table>


---

## Architecture

A two-tier web app: a **FastAPI + SQLAlchemy** backend (SQLite, integer cents)
and a **React 19 + Vite + TypeScript + Tailwind CSS 4** frontend. The frontend
talks to the backend through the Vite dev proxy (`/api` →
`http://localhost:8011`); there are no API keys or external services. A full
write-up lives in [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

```
┌───────────────────────────────┐   /api (Vite proxy)   ┌─────────────────────────────────────────────┐
│  React 19 frontend            │ ───────────────────▶  │  FastAPI app  (backend/app/main.py)          │
│  src/App.tsx        shell     │                       │  routers/insurance.py  — 22 route handlers   │
│  src/pages/        6 workspaces│                      │  routers/deps.py       — auth + role guards   │
│  src/api.ts        typed API  │                       │  domain/rating.py     — rating & settlement   │
│  src/types.ts      money & gates│                     │  models.py / database.py / seed.py          │
└───────────────────────────────┘                       └──────────────────┬──────────────────────────┘
                                                                             ▼
                                                                   SQLite  data/insurance.db
                                                                   (WAL, busy_timeout, pool 20/20)
```

### Backend layering

| Layer | Responsibility |
|---|---|
| `backend/app/main.py` | `create_app()` factory, JSON-logging config, CORS for the dev origins, lifespan hook that idempotently seeds demo users and products. |
| `backend/app/models.py` | SQLAlchemy 2 tables: `User` (with `approval_limit_cents`), `ProductVersion`, `Quote`, `Policy`, `Claim`, `Payment`, `AuditEvent`. Quotes and policies store `coverage_json` / `premium_json` snapshots. |
| `backend/app/database.py` | Engine/session factory, PBKDF2 password hashing, in-memory `SESSIONS` bearer-token store, SQLite pragmas (WAL, `busy_timeout`, `synchronous=NORMAL`) and a 20/20 connection pool. |
| `backend/app/domain/rating.py` | Pure maths, no I/O: `rate()` (age + prior-claims factors, tax rounded half-up, full breakdown), `settle()` (OD cap first, then deductible), `PolicyTerm.covers()` (incident-date-within-term check). |
| `backend/app/routers/deps.py` | `make_auth(database_url)` closes over the DB URL and returns `get_session`, `bearer`, `current_user`, and the `role()` guard used by every mutating route. |
| `backend/app/routers/insurance.py` | All route handlers plus `REASON_CODES` (the single source of truth for decision/recommendation reason pairs) and the `audit()` helper that appends an `AuditEvent` row inside the same transaction as every state change. |
| `backend/app/seed.py` | Idempotent demo users (8 roles, approver delegated ceiling $50,000) and two product versions. |

### Frontend layering

| Module | Responsibility |
|---|---|
| `src/App.tsx` | Login screen (role picker, busy/error states) and the role-aware navy sidebar shell; owns view state and the signed-in user. |
| `src/pages/` | One page per workspace: `Dashboard`, `Products`, `Quotes`, `Policies`, `Claims`, `Audit`. Each loads its own data, mirrors server gates via `canAct`, and exports CSV. |
| `src/api.ts` | Token storage (`insurance.token` in localStorage) and typed endpoint wrappers: `authApi`, `productsApi`, `quotesApi`, `policiesApi`, `claimsApi`, `dashboardApi`, `auditApi`. |
| `src/types.ts` | API types plus pure helpers: `money`, `premiumTotal`, `payableOf`, `formatDate`, `prettyStatus`, `statusTone`, `nextAction`, `canAct`, and the list filters + CSV builders. |
| `src/components/ui.tsx` | `Logo`, `PageHeader`, `Card`, `StatusChip`, `EmptyState`, `ErrorBanner`, `BreakDown`, `MoneyStat`, `Skeleton`, and form primitives. |

### State machines

| Entity | States | Transitions |
|---|---|---|
| Quote | `draft → submitted → approved \| declined \| referred` | Submit (broker/admin); decision (underwriter/admin, reason code required) |
| Policy | `active → expired` | Issue (ops/admin, approved quotes only); renew creates a new 365-day policy and expires the old |
| Claim | `registered → pending_approval → approved → settled` (or `rejected`) | Assess (assessor/admin); approve (approver/admin, delegated limit + not own assessment); payments (approver/admin, ≤ payable) |

Invalid transitions return `409`; invalid reason pairs and out-of-term
incidents return `422`; wrong roles return `403`.

---

## Workflow

```
product (versioned) ──▶ quote (draft) ──▶ submitted ──▶ approved / declined / referred
                                                          │
                                                      issue ──▶ policy (365-day term)
                                                          │
                                        renew ──▶ new policy, old one expires

policy ──▶ claim (registered) ──▶ assessed ──▶ pending_approval ──▶ approved ──▶ payments ──▶ settled
```

---

## Enforced rules

- **Money is integer cents everywhere.** Premiums, limits, deductibles, and
  settlements never touch floats. Tax rounds half-up.
- **Rating is deterministic and explained.** Age and prior-claims factors are
  applied to a versioned base premium; every quote carries a human-readable
  breakdown and a frozen coverage snapshot.
- **Snapshots never rewrite history.** Editing a product version changes only
  future quotes. Issued policies keep the coverage and premium they were sold
  with.
- **Coverage is checked against the term.** A claim whose incident date falls
  outside the policy term is rejected with `422` at registration.
- **Settlement order is fixed:** OD limit caps the assessed amount first, then
  the deductible is subtracted. The calculation is stored and shown.
- **Assessment is not approval.** The assessor cannot approve their own
  recommendation, and an approver cannot approve above their delegated limit.
  Rejected claims and rejected payment attempts carry reason codes.
- **Payment cannot exceed the payable.** Payments are partial by design; a
  claim settles only when paid in full, and overpayment is a `422`.
- **Every state change writes an audit event** (entity, from → to, actor,
  reason code, timestamp) in the same transaction as the change.
- **Roles are server-side.** The UI hides actions it cannot perform, but every
  guard is also enforced in the API: brokers cannot underwrite, intake cannot
  assess, auditors are read-only.


---

## Roles & demo accounts

Every account uses the password `secret123`. Seeded on first startup, and
idempotently re-seeded on every restart (existing rows are never duplicated).
The sign-in screen fills the email for you — pick a role, then sign in.

| Role | Email | Can |
|---|---|---|
| **Admin** | `admin@demo.test` | Everything — products, quotes, policies, claims, audit |
| **Underwriter** | `underwriter@demo.test` | Decide submitted quotes (approved / declined / referred) |
| **Broker** | `broker@demo.test` | Create & submit quotes, register claims |
| **Ops** | `ops@demo.test` | Issue & renew policies |
| **Intake** | `intake@demo.test` | Register claims |
| **Assessor** | `assessor@demo.test` | Assess registered claims |
| **Approver** | `approver@demo.test` | Approve (delegated limit ≤ $50,000) & record payments |
| **Auditor** | `auditor@demo.test` | Read-only, including the full audit history |

Seeded products: `MOTOR-COMP-V1` (Motor Comprehensive, $18,000 base, OD limit
$100,000, TP limit $75,000, deductible $5,000) and `MOTOR-TP-V1` (Motor Third
Party, $4,500 base, TP limit $75,000, no deductible). Both at 18% tax.

---

## Quick start

### Local development

```bash
# Backend — Python 3.12
cd backend
python3.12 -m venv .venv
.venv/bin/pip install -r requirements.txt
.venv/bin/uvicorn app.main:app --port 8011

# Frontend (in a second terminal)
npm install
npm run dev          # http://localhost:5173 — /api proxied to :8011
```

### Docker

```bash
docker compose up --build
# frontend → http://localhost:5173   backend → http://localhost:8011
```

The compose file builds both services, waits for the backend healthcheck
(`GET /api/health`) before starting the frontend, and persists the SQLite
database in the `backend-data` volume.

### Configuration

The only setting is the database location. Copy `.env.example` to `.env` if
you want to change it:

```bash
DATABASE_URL=sqlite:///./data/insurance.db   # backend default
```

Tests always use their own temp-file database and never touch this path.

---

## Verification

**All test cases pass.** The backend suite runs at **100% coverage**
(`--cov-fail-under=100`); the frontend suite runs at 100% thresholds for
lines, branches, functions, and statements. CI enforces all of it on every
push and pull request.

```bash
# Backend — 66 tests, 100% coverage
cd backend
.venv/bin/python -m pytest -q --cov=app --cov-report=term-missing --cov-fail-under=100

# Frontend — 145 tests
npm run test:coverage        # vitest + v8, 100% thresholds

# Gates
npm test                     # plain vitest run
npm run lint                 # 0 warnings, 0 errors (oxlint)
npm run build                # tsc -b && vite build
```

CI (`.github/workflows/ci.yml`) runs the same four checks — backend tests,
frontend tests, lint, and the production build — on every push and pull
request.

### What the tests pin down

- **Rating maths** — age and prior-claims factors, tax rounding, breakdown
  contents, and determinism.
- **Snapshot freezing** — editing a product version never changes a sold
  policy or an existing quote.
- **State-machine guards** — invalid transitions (`409`), bad reason pairs and
  out-of-term incidents (`422`), wrong-role calls (`403`).
- **Settlement waterfall** — OD cap before deductible; payment ceiling; partial
  payments; self-approval and delegated-limit rejections.
- **Idempotent claim registration** — retries with the same idempotency key
  return the existing claim instead of duplicating it.
- **Frontend** — money formatting, filters, workflow gates (`canAct`), and
  every page's loading, empty, error, and action flows.


---

## API reference

Base URL: `http://localhost:8011`. Mutating routes require
`Authorization: Bearer <token>` from `POST /api/auth/login`. Invalid
transitions return `409`, invalid payloads `422`, wrong roles `403`, and
unknown records `404`.

| Area | Endpoints |
|---|---|
| Health | `GET /api/health` |
| Auth | `POST /api/auth/login` · `GET /api/auth/me` |
| Products | `GET /api/products` · `POST /api/products` (admin) · `PATCH /api/products/{version_code}` (admin) |
| Quotes | `GET /api/quotes` · `POST /api/quotes` (broker, admin) · `POST /api/quotes/{id}/submit` (broker, admin) · `POST /api/quotes/{id}/decision` (underwriter, admin) |
| Policies | `POST /api/policies/issue` (ops, admin) · `GET /api/policies` · `GET /api/policies/{id}` · `POST /api/policies/{id}/renew` (ops, admin) |
| Claims | `POST /api/claims` (intake, broker, admin) · `GET /api/claims` · `GET /api/claims/{id}` · `POST /api/claims/{id}/assess` (assessor, admin) · `POST /api/claims/{id}/approve` (approver, admin) · `POST /api/claims/{id}/payments` (approver, admin) · `GET /api/claims/{id}/history` |
| Dashboard | `GET /api/dashboard` |
| Audit | `GET /api/audit` (any authenticated role, newest first; `entity_type` / `limit` query params) |

Reason codes are validated against `REASON_CODES` in
`backend/app/routers/insurance.py` — the single source of truth shared by the
decision, assessment, and rejection flows.

---

## Project layout

```
.
├── backend/
│   ├── app/
│   │   ├── main.py            application factory, CORS, lifespan seeding
│   │   ├── models.py          User, ProductVersion, Quote, Policy, Claim, Payment, AuditEvent
│   │   ├── database.py        engine/session factory, password hashing, SQLite pragmas
│   │   ├── domain/rating.py   rating factors, settlement waterfall, term coverage
│   │   ├── routers/
│   │   │   ├── deps.py        auth (bearer tokens) + role() guard factory
│   │   │   └── insurance.py   all route handlers, REASON_CODES, audit() helper
│   │   └── seed.py            demo users and product versions
│   ├── tests/                 pytest suite (TestClient, temp-file SQLite per test)
│   ├── requirements.txt
│   └── Dockerfile
├── src/
│   ├── App.tsx                login screen + navy sidebar shell
│   ├── api.ts                 typed endpoint wrappers, token storage
│   ├── types.ts               API types, money/format helpers, workflow gates
│   ├── index.css              design tokens (Tailwind 4 @theme)
│   ├── components/            ui.tsx (PageHeader, Card, StatusChip, …) + icons.tsx
│   └── pages/                 Dashboard, Products, Quotes, Policies, Claims, Audit
├── docs/
│   ├── ARCHITECTURE.md        full architecture write-up
│   └── assets/screenshots/    7 screenshots (1280 × 813)
├── scripts/shots.mjs          screenshot capture via Chrome DevTools Protocol
├── .github/workflows/ci.yml   backend tests, frontend tests, lint, build
├── docker-compose.yml
└── Dockerfile                 frontend (vite preview, /api proxy retained)
```

---

## Design decisions

- **Snapshot over reference.** Quotes and policies store JSON snapshots of
  coverage and premium, not foreign keys into mutable product rows. Simpler
  correctness: a product edit can never silently change a sold policy.
- **Integer cents.** All money fields end in `_cents`; display formatting
  happens only in `src/types.ts` (`money()`), never in domain code.
- **One domain module for the maths.** `backend/app/domain/rating.py` owns
  rating, settlement, and term coverage; routers stay thin and testable.
- **Bearer tokens, in-memory sessions.** A demo-grade auth layer: passwords
  are PBKDF2-hashed, tokens are random, role checks run per-route server-side.
  Swap `SESSIONS` for a database-backed token store when real sessions arrive.
- **Idempotent claim registration.** An optional idempotency key on claim
  creation (unique index) makes double-submits safe; retries return the
  existing claim instead of duplicating it.
- **Audit in the same transaction.** State changes and their `AuditEvent` rows
  commit together, so the trail can never diverge from the data.
- **Tests first, then UI.** The backend suite pins the rating maths, snapshot
  freezing, settlement waterfall, delegated approval limits, and role gates
  before any UI was written.

---

## UI & design system

Enterprise-grade, dark-anchored, and quiet: a **navy sidebar shell**
(`#0b1622` / `#101f30` / `#16324d`, sticky, full-height on desktop, top bar on
mobile) with a teal active indicator, cool-grey content surface (`#f2f4f7`),
and a single teal accent (`#0e8a6f` / `#10b981`).

- **Type** — Fraunces for display headings, system sans for body/UI text.
- **Tokens** — all colours and fonts live in `src/index.css` as Tailwind 4
  `@theme` custom properties (`--color-navy`, `--color-teal`, `--color-paper`,
  `--color-ink`, `--color-line`, `--color-amber`, `--color-red`, …). Components
  reference tokens, never hard-coded hex.
- **Shared components** (`src/components/ui.tsx`) — `Logo`, `PageHeader`
  (title + subtitle + actions), `Card`, `StatusChip` (dot + pretty status),
  `EmptyState`, `ErrorBanner`, `BreakDown`, `MoneyStat`, `Skeleton`, and form
  primitives (`Field`, `Input`, `Select`, `Textarea`).
- **Consistent workspaces** — every page follows the same skeleton: header →
  toolbar (search, status filter, CSV export, refresh) → list + detail split
  → empty/loading/error states. Detail panels show the maths: rating
  breakdowns, settlement calculations, and audit history.
- **Role-aware UI** — actions render only when `canAct(role, entity, status,
  action)` allows them, mirroring the server gates; the API still enforces
  everything independently.
- **Favicon** — gradient shield mark in `public/favicon.svg`, with
  `theme-color` and title set in `index.html`.

---

## Troubleshooting

| Problem | Fix |
|---|---|
| `python3.12: command not found` | Install Python 3.12, or use the `python3` on your system to create the venv — any CPython ≥ 3.11 works. |
| Frontend loads but every `/api/*` call fails | The backend isn't running on `:8011`. Start it first; Vite proxies `/api` to `http://localhost:8011`. |
| `sqlite:///./data/insurance.db` permission error | The `data/` directory is created by the app on startup — if it fails, check the working directory is `backend/` and the directory is writable. |
| Port `8011` / `5173` already in use | Stop the other process, or run the backend on a different port and set the Vite proxy target in `vite.config.ts`. |
| Sign-in says "Invalid email or password" | All demo accounts use `secret123`. If the DB predates a seed change, delete `backend/data/insurance.db` and restart — seeding is idempotent. |
| `npm ci` fails on a fresh clone | Run `npm install` once to regenerate `package-lock.json`, then `npm ci` works. |
| Recapturing screenshots | `scripts/shots.mjs` hard-codes the Chrome binary path and output directory for the author's machine. Edit `BIN` and `OUT` at the top of the file to point at your Chrome (`/Applications/Google Chrome.app/Contents/MacOS/Google Chrome` on macOS) and this repo's `docs/assets/screenshots/`, run the backend on `:8011` and the frontend on `:5174`, then `node scripts/shots.mjs`. |

---

## License

MIT — see [LICENSE](LICENSE).
