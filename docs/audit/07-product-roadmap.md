# 07. Differentiation and product roadmap

Complexity: **S** is a contained change, **M** touches several modules, **L** is a new subsystem.

## Differentiating features (four, not five)

### 1. Answers inside the seller's own Telegram account
- **Customer problem:** buyers message the seller's personal account, not a bot.
- **Alternatives:** replying by hand, or a separate bot buyers must find. Whether Manychat or SendPulse support connected accounts was not verified.
- **Why customers would care:** nothing changes for their buyers.
- **Implementation:** handle `business_connection` and `business_message`, and reply with `business_connection_id`. Respect the seller's granted rights and [chat-level pause](https://core.telegram.org/api/bots/connected-business-bots).
- **Advantage:** first-mover speed, not a permanent barrier.
- **Complexity:** M. **Commercial potential:** high.

### 2. Chat to confirmed order, with owner approval
- **Customer problem:** agreed sales get lost between chat, price, address and payment.
- **Alternatives:** notebooks, storefront apps, generic flows.
- **Why customers would care:** it shows money, not messages.
- **Implementation:** tools `find_product`, `create_order_draft`, `request_handoff`. The server sets every price. The owner approves with a Telegram button.
- **Advantage:** ties the product to revenue.
- **Complexity:** L. **Commercial potential:** highest.

### 3. Measured Amharic quality
- **Customer problem:** owners fear a bot that embarrasses them.
- **Alternatives:** vendors quoting accuracy without a method.
- **Why customers would care:** it earns permission to automate.
- **Implementation:** the evaluation set in [04](04-ai-capabilities.md), run in CI; low-confidence replies become drafts.
- **Advantage:** compounds with real data.
- **Complexity:** M. **Commercial potential:** indirect, but it unlocks the rest.

### 4. Telebirr receipt matching
- **Customer problem:** checking payment screenshots by hand invites mistakes and fraud.
- **Alternatives:** manual checks, or verification APIs such as [ShegerPay](https://shegerpay.com/verify/cbe).
- **Why customers would care:** it protects their money directly.
- **Implementation:** read the reference and amount, match to the order, verify through an official or partner API. **Never mark an order paid from an image alone.**
- **Advantage:** strongly local.
- **Complexity:** L, and depends on API access not yet confirmed. **Commercial potential:** high.

## Roadmap

Status as of 2026-12-31, checked against the code and project notes. It includes work not yet committed. Built does not mean the stage's exit goal is met.

### Stage 1: Foundation
**Exit:** isolation tests pass, three core journeys pass in a browser, one deployed environment.  
**Now:** met, going by the last recorded CI run.

| Feature | Priority | Customer Value | Engineering Complexity | Dependencies | Stage | Status |
|---|---|---|---|---|---|---|
| Root `.gitignore`, then first commit | P0 | Protects secrets | S | None | 1 | Done |
| Fix cross-tenant holes (C1, C2) with regression tests | P0 | Trust | M | None | 1 | Done |
| Close or verify webhooks (C3) | P0 | Trust | S | None | 1 | Done |
| Fix login, lead capture and booking | P0 | Product works | S | None | 1 | Done |
| Supported model, timeout, visible failures | P0 | Answers work | S | None | 1 | Done |
| Remove fallback bot and fake grounding inspector | P0 | Honest answers | S | None | 1 | Done |
| Fix conversation memory order | P0 | Coherent chat | S | None | 1 | Done |
| Login limits, input caps, tenant spend cap | P0 | Safety and cost | S | None | 1 | Done |
| Versioned migrations and constraints | P1 | Reliability | M | None | 1 | Done |
| CI, container, staging, backups, error tracking | P1 | Reliability | M | Migrations | 1 | Partly: CI, container and error emails are built; no staging site; the live database can only go back 6 hours; email is not set up on the live site |
| Delete legacy frontend and unused packages; correct README | P1 | Clarity | S | None | 1 | Done |

### Stage 2: MVP
**Exit:** five sellers use it weekly, three have paid, evaluation bars met.  
**Now:** not met.

| Feature | Priority | Customer Value | Engineering Complexity | Dependencies | Stage | Status |
|---|---|---|---|---|---|---|
| 15 seller interviews | P0 | Validates the plan | S | None | 2 | Not started: none recorded |
| Legal advice on data location and consent | P0 | Permission to operate | S | None | 2 | Not started: blocks real customers |
| One conversation engine with queue | P0 | Consistent replies | M | Stage 1 | 2 | Partly: one engine; waiting messages are held in memory, so a restart can leave one unanswered |
| Telegram connection, including Business accounts | P0 | Works where buyers are | M | Engine | 2 | Done; the shared bot is not yet committed or live |
| Inbox with takeover and AI pause | P0 | Owner stays in control | M | Engine | 2 | Done |
| Tools: product lookup, lead capture, handoff | P0 | Real assistance | M | Engine | 2 | Done |
| Amharic evaluation set in CI | P0 | Trustworthy answers | M | Consented chats | 2 | Partly: run by hand with made-up questions; the last full run missed 2 of 5 targets |
| Draft mode by default, automatic mode by choice | P1 | Reduces fear | S | Inbox | 2 | Done for the seller's own account; other channels answer automatically by default |

### Stage 3: Differentiation
**Exit:** assistant-won orders are measurable for each seller.  
**Now:** not met.

| Feature | Priority | Customer Value | Engineering Complexity | Dependencies | Stage | Status |
|---|---|---|---|---|---|---|
| Order drafts with approval | P0 | Sales | L | Tools | 3 | Not started |
| Product import from channel posts | P1 | Fast setup | M | Telegram | 3 | Done: from pasted posts |
| Telebirr receipt matching | P1 | Fewer losses | L | Orders, API access | 3 | Not started |
| Consent-aware follow-up for unfinished orders | P1 | Recovered sales | M | Queue, orders | 3 | Not started |
| Hybrid retrieval | P2 | Large catalogs | M | Evals show need | 3 | Not started |

### Stage 4: Growth

| Feature | Priority | Customer Value | Engineering Complexity | Dependencies | Stage | Status |
|---|---|---|---|---|---|---|
| Birr billing by telebirr or Chapa | P1 | Easy payment | M | Paying pilots | 4 | Not started |
| "Orders won" weekly report | P1 | Proves value | S | Orders | 4 | Not started |
| Self-service onboarding | P2 | Scale | M | Stable setup | 4 | Partly: sign-up and setup pages exist |
| Delivery partner link | P2 | Complete sale | M | Orders | 4 | Not started |
| Afaan Oromo | P2 | Wider reach | M | Evals | 4 | Not started |
| Team roles | P3 | Larger shops | M | Demand | 4 | Not started |
| WhatsApp or Instagram | P3 | Reach | L | Customers asking | 4 | Partly: WhatsApp is built, tested only against a stand-in; no Instagram |

## Deliberately not on the roadmap

Voice agents, email marketing, a visual flow builder, a full CRM, promotional post generation, PDF ingestion, a mobile app, multi-agent orchestration and microservices.
