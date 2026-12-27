# BizAI audit: executive summary

2026-12-27 · No source code was changed during the audit. Line references are to the `stage1-baseline` tag; fixes since then are in the [Stage 1 report](../stage-1-report.md).

**BizAI is worth continuing, but not as it is positioned, and it must not hold real customer data yet.** It works as a web FAQ chatbot with an admin panel. Most of what makes the pitch interesting is missing or broken.

## Scores

| Product | Engineering | AI depth | Market | Differentiation | Portfolio | Shipping readiness |
|---|---|---|---|---|---|---|
| 3/10 | 4/10 | 2/10 | 5/10 | 2/10 | 3/10 | 1/10 |

## Major findings

1. **Tenants can reach each other's data.** One test account wrote into another's conversation and read another's customer name and phone number.
2. **Webhooks accept forged messages.** With no business specified, they are filed under the first business in the database.
3. **Core journeys fail.** Booking returns an error, chat never captures a lead, and returning owners are sent back to onboarding.
4. **The default AI model was retired** by Google on June 1, 2026.
5. **Some features mislead.** The "grounding inspector" invents its scores, and the no-key fallback gives every business a coffee shop's advert.
6. **WhatsApp never replies, and nothing automates follow-ups,** despite the README.
7. **The tests pass with the AI switched off,** so they say nothing about answer quality.
8. **The general chatbot market is crowded.** SendPulse offers Telegram with AI agents from $9.60 a month.

## Recommended positioning

> The Amharic sales assistant for Telegram sellers. It answers buyers in your own Telegram account and turns chats into confirmed orders.

Since May 2026, Telegram lets business bots work on ordinary accounts without Premium. That makes this practical. Willingness to pay is still unproven.

## Next steps

1. Add a root `.gitignore` **before your first commit**; `backend/.env` is currently exposed to `git add .`.
2. Fix tenant isolation and webhooks, with tests.
3. Repair login, lead capture and booking, and set a supported model.
4. Remove the fallback bot and the grounding inspector.
5. Interview 15 Telegram sellers, and ask for payment.
6. Get legal advice on Ethiopia's data-location rules.

## Reports

| Report | Question it answers |
|---|---|
| [01 Product overview](01-product-overview.md) | What does it really do? |
| [02 Feature inventory](02-feature-inventory.md) | What exists, and what should stay? |
| [03 Technical audit](03-technical-audit.md) | What is unsafe or fragile? |
| [04 AI capabilities](04-ai-capabilities.md) | How real is the AI? |
| [05 Competitor analysis](05-competitor-analysis.md) | Who else does this, at what price? |
| [06 Market opportunity](06-market-opportunity.md) | Who would pay? |
| [07 Product roadmap](07-product-roadmap.md) | What to build, in what order? |
| [08 Portfolio evaluation](08-portfolio-evaluation.md) | Would it impress? |
| [09 Final recommendation](09-final-recommendation.md) | What should you decide? |

## Limits of this audit

- `.env` values were not read. The test script loaded the database connection internally and never displayed it.
- No live LLM was called, so real answer quality and Amharic quality are unmeasured.
- The login bug was traced in code, not clicked through in a browser.
- Several market and pricing facts come from search excerpts or third-party pages, and are marked where used.
- No sellers were interviewed.
