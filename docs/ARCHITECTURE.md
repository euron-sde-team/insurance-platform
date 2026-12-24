# Architecture

## Overview

ShieldSure is a two-tier web app: a FastAPI + SQLAlchemy backend (SQLite,
integer cents) and a React 19 + Vite + TypeScript + Tailwind CSS 4 frontend.
The frontend talks to the backend through the Vite dev proxy (`/api` →
`http://localhost:8011`); no API keys or external services are involved.

```
┌──────────────┐   /api (proxy)   ┌─────────────────────────┐
│ React frontend│ ───────────────▶ │ FastAPI app (main.py)   │
│  src/pages    │                  │  routers/insurance.py   │
│  src/api.ts   │                  │  domain/rating.py       │
└──────────────┘                  │  models.py / database.py│
                                  └──────────┬──────────────┘
                                             ▼
                                        SQLite (data/insurance.db)
```

## Backend

### Application factory

`create_app(database_url=None)` builds the FastAPI app. Tests pass a temp-file
database URL; production uses the `DATABASE_URL` env var, defaulting to
`sqlite:///./data/insurance.db`. The lifespan hook seeds demo users and
product versions (idempotently) on startup.

### Layers

- **`models.py`** — SQLAlchemy 2 tables: `User` (with `approval_limit_cents`),
  `ProductVersion`, `Quote`, `Policy`, `Claim`, `Payment`, `AuditEvent`.
  Quotes and policies store `coverage_json` and `premium_json` snapshots.
- **`database.py`** — engine/session factory, PBKDF2 password hashing,
  in-memory `SESSIONS` token store, SQLite pragmas (WAL, `busy_timeout`,
  `synchronous=NORMAL`) and a 20/20 connection pool.
- **`domain/rating.py`** — pure maths, no I/O:
  - `rate()` — age factor (young/old drivers) and prior-claims factor applied
    to the base premium; tax rounded half-up; returns a breakdown.
  - `settle()` — OD cap first, then deductible; returns the full calculation.
  - `PolicyTerm.covers()` — incident-date-within-term check.
- **`routers/deps.py`** — `make_auth(database_url)` closes over the DB URL and
  returns `get_session`, `bearer`, `current_user`, and the `role()` guard.
- **`routers/insurance.py`** — all 20 route handlers plus `REASON_CODES`
  (the single source of truth for decision/recommendation reason pairs) and
  the `audit()` helper that appends `AuditEvent` rows on every state change.

### State machines

| Entity | States | Transitions |
|---|---|---|
| Quote | `draft → submitted → approved \| declined \| referred` | submit (broker/admin), decision (underwriter/admin, reason code required) |
| Policy | `active → expired` | issue (ops/admin, approved quotes only), renew (creates a new 365-day policy, expires the old) |
| Claim | `registered → pending_approval → approved → settled` (or `rejected`) | assess (assessor/admin), approve (approver/admin, delegated limit + not own assessment), payments (approver/admin, ≤ payable) |

Invalid transitions return `409`; invalid reason pairs and out-of-term
incidents return `422`; wrong roles return `403`.

### Money

All amounts are integer cents in the DB and API. The frontend converts only
for display (`money()` in `src/types.ts`). Premium tax uses round-half-up so
`$30.00 × 18%` style edge cases are deterministic.

### Audit

`AuditEvent(entity_type, entity_id, from_status, to_status, actor_id,
reason_code, detail, timestamp)` is written by `audit()` inside the same
transaction as the state change. `GET /api/claims/{id}/history` returns the
claim's events in order.

## Frontend

- **`src/api.ts`** — token storage (`insurance.token` in localStorage) and
  typed endpoint wrappers (`authApi`, `productsApi`, `quotesApi`,
  `policiesApi`, `claimsApi`, `dashboardApi`).
- **`src/types.ts`** — API types plus the pure helpers unit-tested by
  `src/types.test.ts`: `money`, `premiumTotal`, `payableOf`, `statusTone`,
  and `canAct` (a client-side mirror of the server's workflow gates, used to
  hide actions the current role cannot perform).
- **`src/pages/`** — one page per workspace: `Dashboard`, `Products`,
  `Quotes`, `Policies`, `Claims`. `App.tsx` owns the login screen and the
  role-aware shell (sticky header, nav, user menu).
- **`src/components/ui.tsx`** — `Logo`, `StatusChip`, `Card`, `Field`,
  `EmptyState`, `ErrorBanner`, `BreakDown`, `MoneyStat`.
- **Design** — warm paper/ink palette with Fraunces display type, teal
  accent, and the ShieldSure mark (inline SVG, also used as the favicon).

## Testing

- Backend: `backend/tests/` — 27 pytest tests (TestClient, temp-file SQLite
  per test). Written first: rating determinism and factors, snapshot freezing
  against later product edits, issuance rules and unique policy numbers,
  renewal, coverage-window 422s, settlement caps/deductibles, partial and
  reject flows, delegated-limit 403, payment ceiling 422, duplicate flagging,
  self-approval 403, and audit history.
- Frontend: `src/types.test.ts` — 7 vitest tests for money formatting,
  premium/payable helpers, status tones, and workflow gates.

CI (`.github/workflows/ci.yml`) runs backend tests, frontend tests, oxlint,
and the production build on every push and pull request.
