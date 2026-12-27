# Stage 1 report: safety and reliability

2026-12-27 · Branch `stage-1-hardening` · Not pushed, not deployed

**All four phases are complete.** The security holes and broken journeys that the audit marked critical are fixed and covered by tests. BizAI is still not ready for real customer accounts; see [What is still open](#what-is-still-open).

## Test results

| Suite | Command (in `backend/`) | Result |
|---|---|---|
| API, security and AI behaviour | `npm test` | 69 of 69 pass |
| Core journeys in a real browser | `npm run test:e2e` | 5 of 5 journeys pass |

- Counts are as reported by Node. For `npm test`, that includes the parent entry of each group.
- Run against the original code, 18 of the 29 Phase 2 security subtests failed. They detect the real holes.
- Tests use temporary local databases and never call a real AI provider.
- **Not tested:** a live Gemini reply, a real Telegram or WhatsApp message, and the quality of Amharic answers.

## What you need to do

1. **Run `npm run migrate` in `backend/`.** I did not touch your development database. Until you migrate, the Integrations page fails. The migration only adds one table and some constraints. On a copy of the old schema, existing rows stayed identical.
2. **Replace `JWT_SECRET` in `backend/.env`.** It looks like a placeholder, and production will refuse to start with it. Changing it signs everyone out.
   `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`
3. **Update `LLM_MODEL` in `backend/.env`,** or delete the line. It names a model Google has shut down. The server currently substitutes `gemini-3.5-flash-lite` and warns.
4. **Set `LLM_API_KEY`** when you want AI replies. It is empty today, so the AI is off.

### Credential rotation

| Credential | Exposed in Git? | Action |
|---|---|---|
| `JWT_SECRET` | No | Replace before any deployment |
| Database password | No | Local default; use a strong one anywhere else |
| `LLM_API_KEY` | No, it is empty | None |
| Demo login | Shown on the login page | Never seed it outside development |

Nothing had been committed before this work, so no secret has ever been in Git history.

## Phase 1: Repository safety

- Added a root `.gitignore` covering environment files, keys, dependencies, builds, uploads, logs and local databases.
- Committed your original code unchanged on `main`, tagged `stage1-baseline`.
- **Tests:** a dry run and a check of staged files confirmed no secrets, dependencies or builds were included.

**Files:** `.gitignore`, `backend/uploads/.gitkeep`

## Phase 2: Security (bdbcc58)

**Tenant isolation**
- Every lookup, update and link checks the business. Another business's record looks the same as a missing one.
- The database now refuses cross-business links between conversations, leads, customers, appointments and knowledge chunks.
- Public endpoints no longer return customer or business IDs. A customer chat cannot open an owner's private AI chat.

**Webhooks**
- Telegram needs a secret that differs for each business. WhatsApp needs Meta's signature over the exact request.
- Each message is handled once, even when copies arrive together. A failed one can be retried.
- With no secret configured, webhooks are closed. Nothing falls back to "the first business" any more.

**Also fixed**
- Login attempts are limited to 10 failures in 15 minutes per account and address.
- The built-in JWT secret is gone. Public messages are capped at 4,000 characters. Malformed IDs return 404.
- The seed script refuses production and remote databases, because it deletes everything.

<details><summary>Files</summary>

- `backend/.env.example`
- `backend/package.json`
- `backend/src/config.js`
- `backend/src/db/migrate.js`
- `backend/src/db/seed.js`
- `backend/src/index.js`
- `backend/src/lib/tenant.js` (new)
- `backend/src/lib/webhookAuth.js` (new)
- `backend/src/middleware/auth.js`
- `backend/src/routes/ai.js`
- `backend/src/routes/appointments.js`
- `backend/src/routes/auth.js`
- `backend/src/routes/conversations.js`
- `backend/src/routes/customers.js`
- `backend/src/routes/faqs.js`
- `backend/src/routes/integrations.js`
- `backend/src/routes/knowledge.js`
- `backend/src/routes/leads.js`
- `backend/src/routes/policies.js`
- `backend/src/routes/products.js`
- `backend/src/routes/public.js`
- `backend/tests/helpers/testApp.js` (new)
- `backend/tests/integration/access-hardening.test.js` (new)
- `backend/tests/integration/tenant-isolation.test.js` (new)
- `backend/tests/integration/webhook-security.test.js` (new)
- `backend/tests/integration/webhooks-disabled.test.js` (new)
- `backend/tests/runner.js`

</details>

## Phase 3: Core journeys (1782452)

| Journey | Causes fixed |
|---|---|
| Returning owner | Dashboard opened before the business loaded. Gmail addresses with dots were stored differently from how login looked them up. A wrong password reloaded the page and hid the error. Half-finished onboarding could not resume. |
| Booking | Forms sent the wrong time field. Dates could shift by a day. The owner's on/off setting, past dates and repeated requests were ignored. |
| Contact form | The server never asked for it. Long chats overflowed a column. Errors were hidden. The lead was not linked to its chat. |

Customers can now also open the contact form from the chat header.

<details><summary>Files</summary>

- `backend/package.json`
- `backend/src/config.js`
- `backend/src/db/connection.js`
- `backend/src/index.js`
- `backend/src/lib/booking.js` (new)
- `backend/src/routes/appointments.js`
- `backend/src/routes/auth.js`
- `backend/src/routes/public.js`
- `backend/tests/e2e/journeys.test.js` (new)
- `backend/tests/helpers/browser.js` (new)
- `backend/tests/integration/access-hardening.test.js`
- `backend/tests/integration/journeys-api.test.js` (new)
- `frontend/src/contexts/AuthContext.jsx`
- `frontend/src/lib/api.js`
- `frontend/src/pages/AppointmentsPage.jsx`
- `frontend/src/pages/OnboardingPage.jsx`
- `frontend/src/pages/PublicWidgetPage.jsx`

</details>

## Phase 4: AI reliability (9111153)

- Removed the invented grounding scores, the scripted fallback bot and its coffee shop advert.
- Every AI call now reports `ok`, `disabled` or `error`. Customers get a short notice with the business's real contact details; owners get a clear error. Failures are never stored or costed as AI answers.
- The default model is `gemini-3.5-flash-lite`, set through `LLM_MODEL`. Google lists it as stable, with [no shutdown date announced](https://aistudio.google.com/docs/deprecations?hl=en).
- Long chats now send the newest messages; before, they sent the oldest.
- Calls time out after 20 seconds, and the API key is no longer in the URL.
- Removed the unused legacy frontend, which displayed the invented scores. It remains in the `stage1-baseline` tag.
- Corrected false claims in the README, dashboard and Integrations page.

<details><summary>Files</summary>

- `README.md`
- `backend/.env.example`
- `backend/package-lock.json`
- `backend/src/config.js`
- `backend/src/db/migrate.js`
- `backend/src/index.js`
- `backend/src/routes/ai.js`
- `backend/src/routes/analytics.js`
- `backend/src/routes/integrations.js`
- `backend/src/routes/public.js`
- `backend/src/services/ai.js`
- `backend/tests/e2e/journeys.test.js`
- `backend/tests/helpers/browser.js`
- `backend/tests/helpers/testApp.js`
- `backend/tests/integration/ai-disabled.test.js` (new)
- `backend/tests/integration/ai-reliability.test.js` (new)
- `backend/tests/runner.js`
- `frontend/package-lock.json`
- `frontend/public/app.js` (removed)
- `frontend/public/index.html` (removed)
- `frontend/public/style.css` (removed)
- `frontend/src/pages/AIChatPage.jsx`
- `frontend/src/pages/ConversationsPage.jsx`
- `frontend/src/pages/DashboardPage.jsx`
- `frontend/src/pages/IntegrationsPage.jsx`
- `frontend/src/pages/LeadsPage.jsx`
- `frontend/src/pages/PublicWidgetPage.jsx`

</details>

## Dependencies

No packages were added. `npm audit fix` applied compatible updates, including a high-severity fix in `body-parser`, which handles public requests. Known advisories in production packages: 0. Two moderate ones remain in `nodemon`, a development tool.

## What is still open

No known critical issue remains from the audit. These should be settled before real customers:

| Severity | Issue |
|---|---|
| High | No daily AI spending limit per business. Per-minute limits exist on web chat only, not on verified Telegram traffic. |
| High | Telegram customers are matched by display name, so two people with the same name share one record. |
| High | WhatsApp trusts the business ID in the URL once Meta's signature is valid. The receiving phone number must be mapped to a business first. |
| High | Migrations are still one script without version history. |
| Medium | Rate limits are per server and per address. Behind a proxy, all visitors could share one limit until `trust proxy` is configured. |
| Medium | Any website may call the API (CORS). Impact is limited, because login does not use cookies. No security headers are set. |
| Medium | Login tokens are kept in browser storage and cannot be revoked. There is no password reset or email verification. |
| Medium | Anyone who types an existing customer's phone number has their lead or chat attached to that customer. Nothing is revealed to them. |
| Medium | Bookings are not checked against opening hours or capacity. |
| Low | Telegram chats are not stored. WhatsApp creates one lead per message. The AI tone and language settings do nothing. |
| Low | `tests/api.test.js` is an older duplicate that would write to the development database if run with Jest. |

## Assumptions to confirm

- Different customers may request the same time, because bookings wait for the owner's confirmation.
- All businesses are in Ethiopia's time zone.
- Turning off "AI can capture leads" also closes the public contact form.
- The Amharic notice shown when the AI is unavailable needs checking by a fluent speaker.
- PostgreSQL 15 or newer is available wherever this is deployed.
