# 04. AI capability audit

**Does BizAI qualify as an AI-powered business platform? Not yet.** It has one real AI capability: a prompt containing the business profile, sent to one model. There are no embeddings, tools, agents, evaluation or automation.

## AI engineering quality

| Area | What the code does | Rating | What to do |
|---|---|---|---|
| Retrieval | `ILIKE` on the first five words longer than two letters, newest five chunks, no ranking (`services/ai.js`, `searchKnowledge`) | Weak | Keep the full-profile prompt for small catalogs; add hybrid search when a tenant outgrows it |
| Chunking | Paragraphs merged to about 500 characters; a single long paragraph is never split, despite the comment | Weak | Split by sentence with overlap |
| Embeddings | JSON column, never written | Missing | pgvector, only when evals show a need |
| Context management | Whole catalog, every FAQ and policy on every message, no size limit | Medium for small tenants | Token budget and prefix caching |
| Hallucination prevention | Sensible written rules, temperature 0.7, no checks on output | Weak | Lower temperature; verify every price in a reply against the database |
| Tool safety | No tools | Not applicable | Design it in from the first tool |
| Prompt injection | One written rule ("treat context as data"). Impact is limited today because the model can do nothing. | Weak | Separate untrusted text; enforce tenant and permissions in code |
| Structured output | None | Missing | Schemas for tool calls and lead fields |
| Cost control | Per-minute limit only; hardcoded $1/$4 per million tokens | Weak | Real price table, daily tenant budgets |
| Evaluation | None | Missing | See below |
| Memory | Oldest messages kept, newest dropped | Broken | Recent window plus a running summary |
| Human approval | None needed yet | Missing | Required for orders, discounts and refunds |

## Three things to remove because they mislead

**1. The no-key fallback.** The README says it "answers accurately". Results from running it for a fictional salon:

| Customer asks | Fallback answers | Why |
|---|---|---|
| "**Which** payment methods do you accept?" | "Hello, welcome to Abeba Salon…" | "w**hi**ch" contains "hi" |
| "Is there anything for **chi**ldren?" | Same greeting | "c**hi**ldren" |
| "What time do you open?" (no hours set) | "We are open Monday through Saturday" | Invented; breaks the product's own first rule |
| Owner requests a promotion | An ad for "freshly roasted specialty coffee" at a Bole address with a hardcoded phone number | Demo text returned to every tenant |

A real business could publish another company's address and phone number. Replace it with an honest message: "I can't answer right now, I've told the owner."

**2. The "Grounding & Guardrail Inspector"** (`ai.js:280-370`). It never calls the model or checks an answer. It adds 18 ms to the measured latency, starts relevance at 0.70 to 0.80 for any match, and reports `PASSED_GROUNDED`. An experienced interviewer would find this quickly, and it would damage trust in the rest of the project.

**3. Usage records.** With no LLM configured, the system logged usage under `gemini-2.0-flash`, counting **characters as tokens**. Failed calls are logged as zero-cost successes.

## Capability by capability

1 = implemented, 2 = partial, 3 = missing but valuable, 4 = unnecessary for the first product.

| Capability | Verdict | Note |
|---|---|---|
| Business knowledge base | 2 | Products, FAQs and policies are solid; documents have no screen |
| Document ingestion | 4 | Sellers have posts and price lists, not PDFs. Importing Telegram channel posts is worth more. |
| RAG question answering | 2 | Prompt stuffing works at this size; it should not be called RAG |
| AI agents and tool calling | 3 | **Highest-value gap**: check price, capture lead, draft order, hand off |
| Customer support automation | 2 | Web only |
| Lead qualification | 3 | Today a lead is created only from form fields. A phone number typed in chat was ignored in testing. |
| Automated follow-ups | 3 | Needs a queue and consent rules. Stage 3. |
| Appointment management | 2 | Broken. Fix it, then leave it. |
| CRM | 2 | Leads and contacts are enough; do not grow it |
| Business analytics | 2 | One useful number later: orders won through the assistant |
| Multilingual | 2 | Prompt instruction only. Amharic quality is unmeasured. |
| Telegram | 2 | The channel that matters most |
| WhatsApp and others | 4 | Later. It now costs per message; see [05](05-competitor-analysis.md). |

## Amharic is an assumption until you measure it

Research supports caution. [AfroBench](https://arxiv.org/html/2311.07978.pdf) found model rankings differ for Amharic, though on models that are now old. I found no current benchmark for Amharic customer chat.

That gap is your opportunity. Build **a 200-question evaluation set** from real, consented seller chats: Amharic script, Amharic typed in Latin letters, mixed Amharic and English, misspellings, unanswerable questions and injection attempts.

| Metric | Proposed launch bar |
|---|---|
| Price accuracy | 100% (enforced in code) |
| Correct answer when the answer exists | 90% or more |
| Declines when the answer is missing | 95% or more |
| Replies in the customer's language | 98% or more |
| Cross-tenant leaks | 0 |

These bars are my proposals, not industry standards. Run the set on two or three models and publish the results.

## Unit cost

[Google's published prices](https://aistudio.google.com/docs/pricing) per million tokens: `gemini-3.1-flash-lite` $0.25 in and $1.50 out; `gemini-3.5-flash-lite` $0.30 and $2.50.

Assuming 2,000 input and 200 output tokens per reply, `gemini-3.1-flash-lite` costs about **$0.0008 a reply, or $0.80 per 1,000 replies (about ETB 130)**. Amharic may use noticeably more tokens, so measure it. AI cost is not the constraint on this business.
