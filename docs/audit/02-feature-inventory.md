# 02. Feature inventory

Status reflects what a user can reach today. "API only" means there is no screen in the React app.

## Customer-facing

| Feature | Status | Implementation evidence | Technical quality | Recommendation |
|---|---|---|---|---|
| Public chat page | Implemented | `PublicWidgetPage.jsx`, `routes/public.js:62` | Medium: no streaming, no message length cap | Improve |
| Embeddable widget | Implemented | `frontend/public/widget.js` | Medium: clean iframe; defaults to `lucy-coffee` if misconfigured | Keep |
| Lead capture in chat | Broken | UI waits for `capture_lead`, never sent (`PublicWidgetPage.jsx:121`) | Weak | Build (as a tool call) |
| Public lead endpoint | Implemented, API only in practice | `routes/public.js:213` | Medium: returns internal IDs | Improve |
| Customer booking | Broken | `time` vs `start_time`; HTTP 422 | Weak | Improve later |
| Booking rules (hours, conflicts, past dates, on/off setting) | Missing | `routes/public.js:275-317`; a 2020 date at 03:00 was accepted twice with booking disabled | Weak | Build later |

## Channels

| Feature | Status | Implementation evidence | Technical quality | Recommendation |
|---|---|---|---|---|
| Telegram inbound | Partial | `integrations.js:157`; replies in the webhook response | Weak: no auth, no history, customers matched by display name | **Build properly** |
| Telegram Business (seller's own DMs) | Missing | No `business_message` handling | None | **Build: main differentiator** |
| WhatsApp inbound | Broken | `integrations.js:250`; no reply, no conversation, a new lead per message | Weak | Remove from claims; rebuild later |
| Channel simulator | Implemented, API only | `integrations.js:46` | Medium: duplicates the chat pipeline | Keep for tests |
| Channel connection screen | Broken | `IntegrationsPage.jsx:75-121` | Weak: inert inputs, wrong variable names | Build |

## AI

| Feature | Status | Implementation evidence | Technical quality | Recommendation |
|---|---|---|---|---|
| LLM call (Gemini) | Partial | `services/ai.js`; default `gemini-2.0-flash` is retired | Weak: no timeout, retry, streaming or provider layer | Improve |
| Business context in prompt | Implemented | `buildBusinessContext` | Medium: fine for small catalogs | Keep, then cap |
| Knowledge documents | Partial, API only | `routes/knowledge.js` | Weak: pasted text only | Improve |
| File ingestion | Missing | `multer` is installed; no upload route | None | Defer |
| Vector retrieval | Missing | `embedding` column never written | None | Defer until evals justify it |
| Owner co-pilot | Implemented | `routes/ai.js:23` | Medium: counts only; a cross-tenant hole | Improve |
| Follow-up drafts | Implemented | `routes/ai.js:107`, `LeadsPage.jsx:32` | Medium | Keep |
| Promotions, summaries, write-reply | Partial, API only | `routes/ai.js:165,206,243` | Medium | Remove promotions; keep summaries for handoff |
| Grounding test | Partial, misleading | `routes/ai.js:280-370` | Weak: scores and latency are invented | **Remove**; replace with evals |
| No-key fallback | Broken | `generateFallbackResponse` | Weak: wrong answers, coffee text for every tenant | **Remove** |
| Tone and language settings | Broken | Saved, never put in the prompt | Weak | Improve |
| Tool calling / agent | Missing | No tools anywhere | None | **Build** |
| Usage tracking | Partial | `trackAIUsage` | Weak: hardcoded prices; logs fake Gemini usage | Improve |

## Business operations

| Feature | Status | Implementation evidence | Technical quality | Recommendation |
|---|---|---|---|---|
| Register, login, account | Partial | `routes/auth.js`; login redirect bug | Medium: bcrypt 12; no throttle, reset or revocation | Improve |
| Team roles | Planned | `memberRole` is set and never checked | Weak | Defer |
| Products | Implemented | `routes/products.js`, `ProductsPage.jsx` | Medium: no price validation or stock | Keep |
| FAQs | Implemented | `routes/faqs.js`, `SettingsPage.jsx` (no edit in UI) | Medium | Keep |
| Policies | Partial, API only | `routes/policies.js` | Medium | Improve: add a screen |
| Leads | Implemented | `routes/leads.js`, `LeadsPage.jsx` | Medium: any status string accepted | Improve |
| Customers | Partial, API only | `routes/customers.js` | Medium: no unique phone | Keep |
| Appointments (owner) | Broken | Time dropped on save and blank in the list | Weak | Improve |
| Conversations | Partial | `ConversationsPage.jsx`, read-only | Weak: no reply or takeover | **Build** |
| Orders and payments | Missing | No table | None | **Build** |
| Dashboard counters | Implemented | `routes/analytics.js:97` | Medium | Keep |
| Full analytics | Partial, API only | `routes/analytics.js:9`; "popular products" groups raw message text | Weak | Improve later |
| Billing | Missing | None | None | Build in Stage 4 |
| Automated follow-ups | Missing | No scheduler or queue | None | Build in Stage 3 |

## Platform

| Feature | Status | Implementation evidence | Technical quality | Recommendation |
|---|---|---|---|---|
| Migrations | Partial | One `hasTable` script; cannot alter existing tables | Weak | Improve |
| Tests | Partial | `tests/runner.js`: 11 checks, all pass with no LLM; `api.test.js` is not run by `npm test` | Weak | Build |
| CI, containers, deployment | Missing | No such files | None | Build |
| Seed script | Implemented, dangerous | Empties shared tables for **all** tenants (`seed.js:19-20` and nearby) | Weak | Add an environment guard |
