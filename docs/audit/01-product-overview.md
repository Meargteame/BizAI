# 01. Product overview

Audit date: 2026-12-27. Code paths are relative to the repository root.

**How to read the evidence labels**

- **Ran it**: executed during this audit, either against a throwaway database with the LLM key blanked, or as a request that needs no database.
- **Read it**: established by tracing the code, not executed.

## What BizAI actually does today

BizAI is a multi-tenant Express + PostgreSQL API with a React dashboard. An owner registers, enters a profile, hours, products and FAQs, and gets a public chat page at `/c/:slug`. Customer questions are answered by sending the whole business profile plus the question to Google Gemini. Without an API key, a keyword-matching script answers instead.

Around that chat sit basic screens for leads, appointments, products and conversations.

It is a **web FAQ chatbot with a small admin panel**. It is not yet a multi-channel assistant, a CRM, an agent platform or an automation tool.

## Problem and intended customer

- **Problem:** small sellers answer the same price, hours, location and payment questions by hand, and lose buyers when they reply late.
- **Customer (README):** small and medium businesses "in Ethiopia and emerging markets". The onboarding list spans 12 categories, from cafés to real estate (`frontend/src/pages/OnboardingPage.jsx:7-11`), so no segment has really been chosen.

## Primary workflows, traced end to end

| Workflow | Works in the shipped React UI? | Where it breaks |
|---|---|---|
| Register and onboard | Yes (read) | None found |
| **Returning owner logs in** | **No (read)** | `login()` never sets `business` (`frontend/src/contexts/AuthContext.jsx:35-43`), so `ProtectedRoute` sends the owner to onboarding, where creating a business returns 409. A page reload fixes it. |
| Customer asks a question on the web page | Yes | Answer quality depends on a working LLM key and model |
| **Customer leaves contact details in chat** | **No (read)** | The form waits for a `capture_lead` flag (`PublicWidgetPage.jsx:121`) that no backend code returns |
| **Customer books an appointment** | **No (ran it: HTTP 422)** | The form sends `time`; the API requires `start_time` (`PublicWidgetPage.jsx:27`, `backend/src/routes/public.js:279`) |
| **Owner books an appointment** | **Time is lost (read)** | Same field mismatch, but this route silently stores no time (`AppointmentsPage.jsx:15,33-35`) |
| Owner drafts a follow-up | Yes | Copy and paste only; nothing is sent |
| Customer writes on Telegram | API only | Replies if a webhook is set by hand; the conversation is never stored |
| Customer writes on WhatsApp | **No** | The handler creates a lead and never replies |

The core promise is "answer the customer, capture the lead, book the visit". Only the first step works in the current UI.

## What separates it from a conventional chatbot

Today, very little. The useful differences are structured inputs (catalog, hours, FAQs and policies as tables, not one text blob), Amharic awareness and birr pricing. These are good foundations, not differentiators.

## Functional, unfinished, broken

**Functional:** auth API, tenant-scoped CRUD, public profile, web chat, owner chat with counts, follow-up drafting, dashboard counters, embeddable iframe widget, simulator endpoint.

**Unfinished:** Telegram, retrieval, promotions, summaries, policies and knowledge screens (API only), roles, analytics screen.

**Broken:** returning login, chat lead capture, booking, WhatsApp replies, AI tone and language settings, long-conversation memory, and the default LLM model, which Google has retired.

## The frontend rewrite lost features

There are two frontends. The legacy vanilla SPA (`frontend/public/app.js`, 3,274 lines) calls knowledge-related, policy, promotion, simulator and event endpoints. The React app replaced it and exposes none of those. The legacy script is still copied into `dist/`, but the React `index.html` does not load it.

## Documentation versus code

| Claim | Reality |
|---|---|
| README: frontend is "Vanilla CSS & modern ES6 JavaScript… zero bundler" | React 19 + Vite, served from `frontend/dist` (`backend/src/index.js`) |
| README: answers "across Web, Telegram, and WhatsApp" | Web works. Telegram needs manual setup. WhatsApp never replies. |
| README: "automates follow-up messages" | Drafts text to copy. There is no sending, scheduler or queue. |
| README: fallback "answers accurately even before adding an external API key" | False. See [04](04-ai-capabilities.md). |
| README: "Document chunks for grounding" | Keyword search over pasted text; no upload, no embeddings |
| Integrations page: set `TELEGRAM_BOT_TOKEN`, `WHATSAPP_TOKEN`, `GEMINI_API_KEY`; webhook "auto-registered" | The backend reads none of these. The LLM key is `LLM_API_KEY`. Nothing registers a webhook. |
| Integrations API: Telegram `status: 'connected'` | Hardcoded for every tenant (`integrations.js:26-30`). The UI reads a different field, so it always shows "Not connected". |
| README: 15 relational tables | True |
| `frontend/README.md` | Unmodified Vite template |
