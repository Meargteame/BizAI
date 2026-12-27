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

### Stage 1: Foundation
**Exit:** isolation tests pass, three core journeys pass in a browser, one deployed environment.

| Feature | Priority | Customer Value | Engineering Complexity | Dependencies | Stage |
|---|---|---|---|---|---|
| Root `.gitignore`, then first commit | P0 | Protects secrets | S | None | 1 |
| Fix cross-tenant holes (C1, C2) with regression tests | P0 | Trust | M | None | 1 |
| Close or verify webhooks (C3) | P0 | Trust | S | None | 1 |
| Fix login, lead capture and booking | P0 | Product works | S | None | 1 |
| Supported model, timeout, visible failures | P0 | Answers work | S | None | 1 |
| Remove fallback bot and fake grounding inspector | P0 | Honest answers | S | None | 1 |
| Fix conversation memory order | P0 | Coherent chat | S | None | 1 |
| Login limits, input caps, tenant spend cap | P0 | Safety and cost | S | None | 1 |
| Versioned migrations and constraints | P1 | Reliability | M | None | 1 |
| CI, container, staging, backups, error tracking | P1 | Reliability | M | Migrations | 1 |
| Delete legacy frontend and unused packages; correct README | P1 | Clarity | S | None | 1 |

### Stage 2: MVP
**Exit:** five sellers use it weekly, three have paid, evaluation bars met.

| Feature | Priority | Customer Value | Engineering Complexity | Dependencies | Stage |
|---|---|---|---|---|---|
| 15 seller interviews | P0 | Validates the plan | S | None | 2 |
| Legal advice on data location and consent | P0 | Permission to operate | S | None | 2 |
| One conversation engine with queue | P0 | Consistent replies | M | Stage 1 | 2 |
| Telegram connection, including Business accounts | P0 | Works where buyers are | M | Engine | 2 |
| Inbox with takeover and AI pause | P0 | Owner stays in control | M | Engine | 2 |
| Tools: product lookup, lead capture, handoff | P0 | Real assistance | M | Engine | 2 |
| Amharic evaluation set in CI | P0 | Trustworthy answers | M | Consented chats | 2 |
| Draft mode by default, automatic mode by choice | P1 | Reduces fear | S | Inbox | 2 |

### Stage 3: Differentiation
**Exit:** assistant-won orders are measurable for each seller.

| Feature | Priority | Customer Value | Engineering Complexity | Dependencies | Stage |
|---|---|---|---|---|---|
| Order drafts with approval | P0 | Sales | L | Tools | 3 |
| Product import from channel posts | P1 | Fast setup | M | Telegram | 3 |
| Telebirr receipt matching | P1 | Fewer losses | L | Orders, API access | 3 |
| Consent-aware follow-up for unfinished orders | P1 | Recovered sales | M | Queue, orders | 3 |
| Hybrid retrieval | P2 | Large catalogs | M | Evals show need | 3 |

### Stage 4: Growth

| Feature | Priority | Customer Value | Engineering Complexity | Dependencies | Stage |
|---|---|---|---|---|---|
| Birr billing by telebirr or Chapa | P1 | Easy payment | M | Paying pilots | 4 |
| "Orders won" weekly report | P1 | Proves value | S | Orders | 4 |
| Self-service onboarding | P2 | Scale | M | Stable setup | 4 |
| Delivery partner link | P2 | Complete sale | M | Orders | 4 |
| Afaan Oromo | P2 | Wider reach | M | Evals | 4 |
| Team roles | P3 | Larger shops | M | Demand | 4 |
| WhatsApp or Instagram | P3 | Reach | L | Customers asking | 4 |

## Deliberately not on the roadmap

Voice agents, email marketing, a visual flow builder, a full CRM, promotional post generation, PDF ingestion, a mobile app, multi-agent orchestration and microservices.
