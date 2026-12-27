# 03. Technical architecture audit

**Verdict: not deployable.** The structure is reasonable. The isolation, webhook and core-flow defects are not acceptable with real customer data.

## How this was tested

A temporary local database was created, migrated, seeded, tested and dropped. Your development database was not written to, and no LLM calls were made. The existing suite passes: 11 of 11 checks (Node reports 12 because it counts the parent). The frontend builds. Lint reports warnings, no errors.

## Critical

### C1. One tenant can write into another tenant's conversation, and feed it to their own AI
- **Evidence (ran it):** `routes/ai.js:58-63,81` loads and writes messages by `conversation_id` with no `business_id` check. A second tenant posted into the first tenant's conversation and got HTTP 200; the message appeared in the victim's history.
- **Why it matters:** that history is also sent to the LLM answering the attacker, so they could ask for its contents. This read path follows from the code; it was not run against a live LLM.
- **Fix:** load the conversation by `id` and `business_id`; return 404 otherwise.

### C2. One tenant can read another tenant's customer record
- **Evidence (ran it):** `PUT /api/conversations/:id` accepts any `customer_id` (`conversations.js:130`), and `GET` returns that customer without a tenant check (`:55`). Tenant B read tenant A's customer name and phone. Leads and appointments accept foreign IDs the same way.
- **Why it matters:** IDs need not be guessed. The public lead endpoint finds an existing customer by phone and returns the lead with its `customer_id` (`public.js:228,265`). Knowing a phone number is enough to start. The two halves were confirmed separately, not as one chained exploit.
- **Fix:** validate every foreign key against the tenant, use composite foreign keys `(business_id, id)`, add PostgreSQL row-level security, and stop returning internal IDs publicly.

### C3. Channel webhooks accept anything from anyone
- **Evidence (ran it):** a forged Telegram update with no credentials returned an AI reply and wrote a lead. With no `business_id`, it landed in the **first business in the database** (`integrations.js:167-169`). WhatsApp verification accepted a wrong token (`:244`), and POST signatures are never checked.
- **Why it matters:** forged leads, polluted data and unlimited AI spend. These routes have no rate limit, and `business_id` is exposed by the public profile.
- **Fix:** a per-connection secret, Telegram's `secret_token` header, Meta's `X-Hub-Signature-256`, no default tenant, and deduplication by update ID.

### C4. The main user journeys are broken
Returning login, chat lead capture and booking all fail (see [01](01-product-overview.md)). **Fix:** share request schemas between frontend and backend, and cover these three flows with browser tests.

### C5. The default AI model no longer exists
- **Evidence:** `config.js` defaults to `gemini-2.0-flash`. Google lists its shutdown as [June 1, 2026, with `gemini-3.6-flash` as replacement](https://aistudio.google.com/docs/deprecations?hl=en).
- **Unknown:** your `.env` may override this; values were not inspected.
- **Why it matters:** failures are returned as a normal chat reply with HTTP 200, so no monitor would notice.
- **Fix:** set a supported model, fail visibly, and check the model at startup.

## High

| ID | Issue | Evidence | Recommended solution |
|---|---|---|---|
| H1 | No root `.gitignore`. `git add .` would commit `backend/.env` and about 7,400 `node_modules` files | `git status` shows `?? backend/.env`; no commits exist yet | Add `.gitignore` **before the first commit** |
| H2 | Known fallback JWT secret | `config.js`: `'dev-secret-change-me'` | Refuse to start in production without a strong secret |
| H3 | No login throttling | 30 wrong passwords, 30 × 401 | Limit per account and IP |
| H4 | Unbounded public AI input | A 1 MB chat message was accepted | Cap length, history and daily spend per tenant |
| H5 | The AI forgets recent messages | History takes the **oldest** 16 or 20 rows (`public.js:154`, `ai.js:61`). Past that, newer messages are never seen. | Order descending, limit, then reverse |
| H6 | Public booking ignores all rules | Disabled setting, past date and duplicate slot all accepted | Validate, and use a database exclusion constraint |
| H7 | WhatsApp creates a new lead per message | 3 messages gave 3 leads, 0 conversations, 0 replies | One shared inbound pipeline |
| H8 | Telegram customers merged by display name | `integrations.js:176`: two people named "Abebe" become one record | Key on the platform user ID |
| H9 | Migrations cannot change an existing table | `migrate.js` only creates missing tables | Versioned Knex migrations |

## Medium

| ID | Issue | Evidence | Recommended solution |
|---|---|---|---|
| M1 | No transactions | Business and membership inserts are separate (`business.js:39-59`); chunk rebuild deletes first | Wrap multi-step writes |
| M2 | N+1 queries, no pagination | `conversations.js:21-32` runs up to 2 extra queries per row over every conversation | Join, cursor pagination |
| M3 | Missing indexes and constraints | No unique `(business_id, phone)`, no composite message index, free-text statuses | Add constraints; use enums |
| M4 | CORS reflects any origin; no security headers | `index.js`; `FRONTEND_URL` is loaded and never used. Impact is reduced because auth uses a header, not cookies. | Allowlist, plus `helmet` |
| M5 | Token in `localStorage`; no revocation, reset or email verification | `lib/api.js`, `auth.js` | Short-lived token with rotating refresh cookie |
| M6 | Weak validation outside auth | A malformed UUID returns 500; `role` on messages is caller-supplied | Schema validation on every route |
| M7 | Rate limits are per process and per IP | No shared store; no `trust proxy` | Redis store, tenant-level limits |
| M8 | LLM call has no timeout and blocks the webhook | `services/ai.js` | Queue, 15-second timeout, retry with backoff |
| M9 | Errors swallowed in the UI | Many empty `catch {}` blocks | Error states and reporting |
| M10 | Console logs only; none per request in production | `index.js` | Structured logs, request IDs, error tracking |
| M11 | Vulnerable dependencies | `npm audit`: backend 6 (1 critical, 1 high), frontend 1 critical in Vite's dev server | `npm audit fix`, then retest |
| M12 | Seed wipes every tenant | `db/seed.js` | Refuse outside development |

## Low

- Unused backend packages: `multer`, `uuid`, `semver`.
- Dead frontend code: `public/app.js`, `sideshift.css`, `DesignSystemComponents.jsx`.
- Status names disagree: comments say `won`, the UI and seed use `converted`; conversations default to `active`, code writes `open`.
- "Today" uses server time, not Addis Ababa time.
- The LLM key is sent in the URL, where proxies may log it; use a header.

## Area summary

| Area | Assessment |
|---|---|
| Frontend | Simple and readable. One context for state is enough at this size. No types, no tests. |
| API design | Consistent response shape and naming. The chat pipeline is copied three times (`public.js`, two places in `integrations.js`). |
| Schema | Sensible tables and cascades. Lacks orders, channel connections, external IDs and message delivery state. |
| Tenant isolation | Direct CRUD is scoped correctly everywhere. References between records are not. |
| Permissions | One role in practice; none enforced |
| Caching and jobs | None |
| Scalability | Fine for tens of tenants once fixed. The first limit is synchronous LLM work inside requests. |
| Testing | 11 happy-path checks that need a seeded database and **pass with the AI turned off**, so they prove nothing about answers |
| Deployment | Nothing exists: no container, CI, backups or staging |

## Target architecture

```mermaid
flowchart LR
  TG[Telegram] --> GW[Verified webhook gateway]
  WEB[Web widget] --> GW
  WA[WhatsApp, later] -.-> GW
  GW -->|dedupe, store| PG[(PostgreSQL + RLS)]
  GW --> Q[Job queue]
  Q --> ORCH[One conversation engine]
  ORCH --> CTX[Context builder]
  ORCH --> LLM[LLM adapter]
  LLM --> TOOLS[Validated tools]
  TOOLS --> PG
  TOOLS -->|sensitive action| APPR[Owner approval]
  ORCH --> OUT[Outbound sender]
```

Keep Express, PostgreSQL and React. A Postgres-backed queue avoids adding Redis early. Do not split into services.
