# ShieldSure — Motor Insurance Platform

> **Built by Euron Code** — an AI coding agent that explores, tests first, and
> ships working software end to end: backend, frontend, docs, CI, and
> screenshots, with every gate (tests, lint, production build) verified before
> a single commit is pushed.

A complete, runnable motor insurance platform: versioned products, transparent
rating, underwriting decisions, issuance, renewals, and a claims workflow where
assessment, approval, and payment are separated and every step is auditable.

Built tests-first: 30 backend tests and 17 frontend tests pin the rating maths,
snapshot freezing, settlement waterfall, delegated approval limits, and role
gates before any UI was written.

## The workflow

```
product (versioned) ──▶ quote (draft) ──▶ submitted ──▶ approved / declined / referred
                                                          │
                                                      issue ──▶ policy (365-day term)
                                                          │
                                        renew ──▶ new policy, old one expires

policy ──▶ claim (registered) ──▶ assessed ──▶ pending_approval ──▶ approved ──▶ payments ──▶ settled
```

## Rules that are enforced, not just displayed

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
  reason code, timestamp). Claim history is browsable in the UI.
- **Roles are server-side.** The UI hides actions it cannot perform, but every
  guard is also enforced in the API: brokers cannot underwrite, intake cannot
  assess, auditors are read-only.

## Screenshots

| Sign in (role picker) | Dashboard | Products |
|---|---|---|
| ![Sign in](docs/assets/screenshots/01-login.png) | ![Dashboard](docs/assets/screenshots/02-dashboard.png) | ![Products](docs/assets/screenshots/03-products.png) |

| Quotes | Policies | Claims workspace |
|---|---|---|
| ![Quotes](docs/assets/screenshots/04-quotes.png) | ![Policies](docs/assets/screenshots/05-policies.png) | ![Claims](docs/assets/screenshots/06-claims.png) |

| Audit trail |
|---|
| ![Audit trail](docs/assets/screenshots/07-audit.png) |

## Quick start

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

Or with Docker:

```bash
docker compose up --build
```

Demo accounts (password `secret123` for all):

| Role | Email | Can |
|---|---|---|
| Admin | `admin@demo.test` | Everything |
| Underwriter | `underwriter@demo.test` | Decide submitted quotes |
| Broker | `broker@demo.test` | Create & submit quotes, register claims |
| Ops | `ops@demo.test` | Issue & renew policies |
| Intake | `intake@demo.test` | Register claims |
| Assessor | `assessor@demo.test` | Assess registered claims |
| Approver | `approver@demo.test` | Approve (≤ $50,000 delegated limit) & record payments |
| Auditor | `auditor@demo.test` | Read-only, including audit history |

Seeded products: `MOTOR-COMP-V1` (comprehensive, $18,000 base) and
`MOTOR-TP-V1` (third-party only, $4,500 base).

## Verification (tests, lint, build — all green)

```bash
cd backend && .venv/bin/python -m pytest -q   # 30 passed
npm test                                       # 17 passed (vitest)
npm run lint                                    # 0 warnings, 0 errors (oxlint)
npm run build                                   # production build
```

CI runs the same four checks on every push and pull request
(`.github/workflows/ci.yml`).

## API summary

| Area | Endpoints |
|---|---|
| Auth | `POST /api/auth/login`, `GET /api/auth/me` |
| Products | `GET /api/products`, `POST /api/products` (admin), `PATCH /api/products/{version_code}` (admin) |
| Quotes | `GET /api/quotes`, `POST /api/quotes`, `POST /{id}/submit`, `POST /{id}/decision` |
| Policies | `POST /api/policies/issue`, `GET /api/policies`, `GET /{id}`, `POST /{id}/renew` |
| Claims | `POST /api/claims`, `GET /api/claims`, `GET /{id}`, `POST /{id}/assess`, `POST /{id}/approve`, `POST /{id}/payments`, `GET /{id}/history` |
| Dashboard | `GET /api/dashboard` |
| Audit | `GET /api/audit` (any authenticated role, newest first)

## Project layout

```
backend/app/
  main.py            application factory, CORS, lifespan seeding
  models.py          User, ProductVersion, Quote, Policy, Claim, Payment, AuditEvent
  database.py        engine/session factory, password hashing, SQLite pragmas
  domain/rating.py   rating factors, settlement waterfall, term coverage
  routers/           auth deps + all route handlers
  seed.py            demo users and product versions
backend/tests/      30 tests across quotes, policies, claims, list filters
src/                React + TypeScript + Tailwind 4 frontend
docs/ARCHITECTURE.md
```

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

## License

MIT — see [LICENSE](LICENSE).
