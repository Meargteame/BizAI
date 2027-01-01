# Sellumi.ai — AI Business Assistant SaaS

> **Tagline:** Your AI Business Assistant  
> Tailored for small and medium-sized businesses in Ethiopia and emerging markets.

---

## 🚀 Overview

**Sellumi.ai** empowers business owners to give their business information—products, services, prices in Ethiopian Birr (ETB), policies, opening hours, and FAQs—to an AI business assistant. The assistant answers customer inquiries on a **public web page**, captures leads, drafts follow-up messages in **Amharic and English**, and takes appointment requests.

**Channel status**

| Channel | What works |
| :--- | :--- |
| Chat page (`/c/your-shop`) | The AI answers by itself |
| Telegram bot | The AI answers by itself, with the product's picture and buttons to order, see prices or talk to the shop. The answer appears while it is being written, but only sentences whose prices are checked. The owner connects a bot under Integrations |
| Shop inside Telegram (`/shop/your-shop`) | Customers look through the products without leaving Telegram. They put an order together there, and the shop confirms it. Nothing is paid there |
| Any Telegram chat | A seller types `@SellumiBot` and a product's name, and sends the product with its picture and price. The same works for everybody with a shop's own bot |
| The seller's Telegram channel | New and edited posts update products, prices and photos. An unclear price is never guessed; the owner is told instead |
| The seller's own Telegram account | The AI writes drafts for people who write to the seller personally. The seller sends, changes or skips them on the Conversations page or in Telegram |
| WhatsApp (optional) | The AI answers by itself, within 24 hours of the customer's last message. An administrator links the shop's number. Tested only against a stand-in for WhatsApp so far |

Telegram needs `CHANNEL_WEBHOOK_SECRET` and an https `PUBLIC_URL` on the server. Under Settings, owners choose for each channel whether the AI answers by itself or asks first. When an owner replies, the AI pauses in that chat for 12 hours. Follow-ups are always drafts; nothing is sent automatically.

**What the AI may do:** look up a product, save a phone number the customer wrote, and tell the owner that a customer needs a person. Every amount of money in an answer is compared with the shop's own prices, FAQs and policies before it is sent. If an amount is not there, the AI has to answer again, and if it still is not, the owner gets the question instead.

---

## 🛠️ Tech Stack & Architecture

- **App:** one Next.js 16 app (App Router, React 19) with both the pages and the API
- **Data:** PostgreSQL 15 or newer, through Knex.js
- **AI Engine:** Google Gemini API. Requires `LLM_API_KEY`; without it, AI replies are off and customers see a notice instead. `LLM_MODEL` defaults to `gemini-3.5-flash-lite`. Each business can spend up to `AI_DAILY_BUDGET_USD` per day (default $1, Addis Ababa time); after that, customers see the notice until midnight. One visitor can use about `AI_VISITOR_BUDGET_PERCENT` of it (default 20%). Behind a reverse proxy, set `TRUST_PROXY_HOPS` to the number of proxies, or all web visitors count as one.

| Folder | What is in it |
| :--- | :--- |
| `src/app` | Pages. `(owner)` holds the dashboard pages, which need a signed-in owner |
| `src/app/api` | The API: one `route.js` per address |
| `src/server` | Server code the API uses: database, migrations, AI, Telegram, email, sign-in and limits |
| `src/components`, `src/lib`, `src/styles` | What the pages share |
| `src/dev` | Sample data for the preview, left out of production builds |
| `scripts` | Commands such as `npm run migrate` |
| `tests` | Tests of single functions (`unit`), of the API (`integration`) and in a browser (`e2e`) |
| `evaluation` | Questions for the real AI, with the right answers |
| `deploy` | What `docker-compose.yml` needs to run everything on a server |

The reports in `docs/` were written before the move to Next.js. Where they say `backend/src` and `frontend/src`, look in `src/server`, `src/app` and `src/components`.

---

## 🌟 Key Features

1. **Business Knowledge Hub**:
   - Business Profile & Hours (Addis Ababa sub-cities, support phone, opening hours)
   - Products & Services Catalog with prices in ETB and stock availability
   - Frequently Asked Questions (delivery zones, Telebirr payment instructions)
   - Business Policies (Same-day delivery in Addis Ababa, return guarantee)
   - Document chunks for grounding the AI

2. **AI Business Assistant Co-Pilot**:
   - Owner interactive chat grounded in live business data
   - Automatic Amharic and English language detection and responses
   - 1-Click follow-up message composer with customized tone (Friendly, Professional, Special Offer)
   - Social media & Telegram promo post generator
   - Conversation summarizer

3. **Customer Inquiries & Leads Inbox**:
   - Multi-channel inquiry tracking (Web Widget, Telegram, WhatsApp)
   - AI drafts to send, change or skip, and alerts in Telegram when a customer needs you
   - Pipeline statuses: `New` 🟡, `Contacted` 🔵, `Converted` 🟢, `Lost` ⚪
   - 1-Click AI follow-up message generator ready to copy and paste to customers

4. **Appointments & Bookings**:
   - Schedule and manage customer tastings, consultations, and visits
   - Status updates: `Pending`, `Confirmed`, `Completed`, `Cancelled`. The customer hears about them in their chat

5. **Live Customer Widget Simulator & Public Link**:
   - Standalone customer view: `http://localhost:5180/c/lucy-coffee`
   - Real-time customer chat in English & Amharic
   - Lead capture form & direct appointment booking

---

## 🏃 Quick Start Guide

You need Node.js 22.12 or newer and PostgreSQL.

### 1. Install and set up the database
Copy `.env.example` to `.env` and fill in your own values. Make sure PostgreSQL is running on `localhost:5432`, then run:

```bash
npm install
npm run migrate
```

**Hosted database (Neon):** install the tool with `npm i -g neon`, then run `neon login`, `neon link` and `neon deploy`. That writes `DATABASE_URL` to `.env`. Run `npm run migrate` and start the app. [neon.ts](neon.ts) lists what the project uses at Neon, which is only the database. `npm run seed` refuses to run there, because it deletes everything. The tests still need a local PostgreSQL: set `TEST_DATABASE_ADMIN_URL=postgresql://postgres:root@localhost:5432/postgres` in `.env`.

`npm run migrate:status` lists applied and pending migrations. To change the schema, add a new file to `src/server/db/migrations/`; never edit or rename one that has already shipped.

**Password reset emails:** set `SMTP_URL` and `MAIL_FROM` in `.env` (examples are in `.env.example`). Without them, development prints the email in the terminal, and production turns password reset off.

**Sign in with Google or Telegram:** set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, or `TELEGRAM_LOGIN_CLIENT_ID` and `TELEGRAM_LOGIN_CLIENT_SECRET`. `.env.example` says where to get them. A button appears only when its settings are filled in.

**See the design without a database:** run `npm run dev` and open `http://localhost:5180/preview` (dashboard), `/preview/setup` (onboarding) or `/c/preview-coffee` (customer chat). These show sample data and exist only in development.

### 2. Seed Realistic Sample Data
> ⚠️ This **deletes everything** in the database first. It only runs against a local, non-production database.

Populate realistic Ethiopian SME demo data (*Lucy Specialty Coffee & Roastery* in Bole Medhanialem):

```bash
npm run seed
```

**Default Demo Credentials:**
- **Email:** `demo@bizai.et`
- **Password:** `Password123!`

### 3. Run the app
```bash
npm run dev
```

**To put it on the internet, follow [the ten steps to launch](docs/launch.md).** To run everything on your own server instead, follow [docs/deploy.md](docs/deploy.md). It covers https, daily backups and problem alerts. To only try the production version on your computer:

```bash
npm run build
npm start
```

Use `npm start`, not `next start`: it runs `server.js`, which adds each visitor's real address. Without that, visitors could dodge the rate limits and the AI spending limit. It needs a strong `JWT_SECRET`.

`npm run check:setup` says which settings are still missing, and tries the ones that are there. `npm run backup` saves a copy of the database, see [docs/vercel.md](docs/vercel.md#good-to-know).

- **Owner Dashboard & AI Suite:** [http://localhost:5180](http://localhost:5180)
- **Public Customer Assistant Page:** [http://localhost:5180/c/lucy-coffee](http://localhost:5180/c/lucy-coffee)
- **Health Check Endpoint:** [http://localhost:5180/api/health](http://localhost:5180/api/health) (answers 503 when the database cannot be reached)

### 4. Link a WhatsApp Number (server administrator)
Messages are matched to a business by the number they were sent to, using the `phone_number_id` shown in Meta's WhatsApp settings. Messages to a number that is not linked are ignored. [docs/deploy.md](docs/deploy.md#whatsapp-optional) explains the setup at Meta.

```bash
npm run whatsapp:link -- <business-slug> <phone_number_id> [+251911000000]
```

### 5. Run Test Suite
Tests need a local PostgreSQL server. They create temporary databases and drop them afterwards, so your development data is not touched. No real AI calls are made.

```bash
npm test           # functions, API, security and AI behaviour
npm run test:e2e   # builds the app, then core journeys in an installed Chrome or Edge
```

### 6. Measure the Real AI
The tests above use a scripted AI. This asks the real one about 70 questions in Amharic, Amharic in Latin letters, and English, about a made-up shop:

```bash
npm run evaluate                # all questions
npm run evaluate -- am- do-     # only those whose name starts like this
```

It needs `LLM_API_KEY` in `.env` and costs a few cents. It checks amounts, facts, language, actions, and that the AI says so when it does not know. Then have someone who speaks Amharic read the answers in `evaluation/results/`. Run it again whenever you change the model or the instructions in `src/server/services/ai.js`.

---

## 📡 API Reference Summary

| Endpoint | Method | Description |
| :--- | :--- | :--- |
| `/api/health` | `GET` | Whether the app and its database work |
| `/api/auth/register` | `POST` | Create owner account |
| `/api/auth/login` | `POST` | Authenticate & get JWT |
| `/api/auth/providers` | `GET` | Which of Google and Telegram can be used to sign in |
| `/api/auth/:provider/start` | `POST` | Begin signing in with Google or Telegram, or connect it to your account |
| `/api/auth/account` | `DELETE` | Delete your account and your shop with everything in it |
| `/api/auth/:provider` | `DELETE` | Disconnect Google or Telegram from your account |
| `/api/business` | `GET`, `PUT` | Manage business profile & hours |
| `/api/business/username` | `PUT` | Change the shop's username, the last part of its chat page's address. Earlier ones keep working |
| `/api/products` | `GET`, `POST`, `PUT`, `DELETE` | Product & service catalog management |
| `/api/products/read` | `POST` | Find products in pasted Telegram posts or a price list |
| `/api/products/import` | `POST` | Save many products at once; a product with the same name gets the new price |
| `/api/faqs` | `GET`, `POST`, `PUT`, `DELETE` | FAQ knowledge management |
| `/api/policies` | `GET`, `POST` | Payment, delivery, & return policies |
| `/api/leads` | `GET`, `POST`, `PUT`, `DELETE` | Leads pipeline management |
| `/api/appointments` | `GET`, `POST`, `PUT`, `DELETE` | Booking & appointment scheduling |
| `/api/conversations` | `GET`, `POST`, `PUT`, `DELETE` | Chats with customers. Deleting one deletes everything about that customer |
| `/api/conversations/:id/reply` | `POST` | Write to the customer yourself |
| `/api/conversations/:id/draft` | `POST`, `DELETE` | Send or skip the AI's draft |
| `/api/conversations/:id/ai` | `PUT` | Pause or resume the AI in one chat |
| `/api/integrations/status` | `GET` | What is connected, and today's AI spending |
| `/api/integrations/telegram/connection` | `POST`, `DELETE` | Connect or disconnect the Telegram bot |
| `/api/integrations/telegram/link` | `POST` | A link that connects the seller's own Telegram account through the shared bot, or lets them make a bot for the shop |
| `/api/integrations/telegram/accounts/:id` | `PUT`, `DELETE` | Allow, stop or remove a seller's own Telegram account |
| `/api/integrations/telegram/channels/:id` | `PUT`, `DELETE` | Allow or remove a channel whose posts update the products |
| `/api/integrations/telegram/alerts` | `POST`, `DELETE` | Turn alerts in Telegram on or off |
| `/api/ai/chat` | `POST` | Owner AI co-pilot chat |
| `/api/ai/follow-up` | `POST` | Generate grounded follow-up message |
| `/api/ai/generate-promotion`| `POST` | Generate Telegram/Instagram promo |
| `/api/orders`, `/api/orders/:id` | `GET`, `PUT` | Orders. One that is not confirmed yet can be corrected |
| `/api/orders/:id/status` | `POST` | Confirm, on the way, delivered, paid or cancel; the customer is told |
| `/api/team`, `/api/team/invites`, `/api/team/join`, `/api/team/members/:id` | `GET`, `POST`, `DELETE` | Helpers of a shop |
| `/api/billing` | `GET`, `POST` | The shop's plan, and "I have paid" |
| `/api/feedback` | `POST` | A message to the people who run Sellumi.ai |
| `/api/admin`, `/api/admin/...` | `GET`, `PUT` | All shops, payments and feedback. Only for `ADMIN_EMAILS` |
| `/api/cron/daily` | `GET` | Weekly reports, forgotten answers and free trials |
| `/api/public/business/:slug` | `GET` | Public business profile for customers |
| `/api/products/:id/image` | `POST`, `DELETE` | Save a product's picture (a JPEG of at most 1 MB as the body) or remove it |
| `/api/public/images/:id` | `GET` | A product's picture |
| `/api/public/shop/:slug/order` | `POST` | An order from the shop window |
| `/api/public/chat/:slug` | `POST` | Public AI chat & inquiry interaction |
| `/api/public/appointments/:slug`| `POST` | Public customer appointment booking |
