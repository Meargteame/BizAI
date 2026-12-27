# 08. Portfolio evaluation

**Today: 3/10.** Showing it now would hurt more than help. A reviewer who opens the repository will find the invented grounding score and the coffee advert returned to every tenant. After Stages 1 and 2, it could be a credible flagship.

## Skills: what is demonstrated now

| Skill | Now | Evidence that would prove it |
|---|---|---|
| Full-stack engineering | Medium | Core journeys working, with browser tests |
| AI application engineering | Weak | Evaluation results and failure analysis |
| LLM integration | Weak | Timeouts, retries, cost per conversation |
| RAG architecture | None | A comparison of full-prompt against hybrid search, with numbers |
| Agentic workflows | None | Tools with validation, approval and an audit log |
| Database design | Medium | Row-level security, composite keys, real migrations |
| API architecture | Medium | Shared schemas, idempotent webhooks |
| Production deployment | None | Public URL, CI, monitoring |
| Security | Weak | Isolation tests and a written threat model |
| Real-world problem solving | Weak | Named sellers using it, with permission |

## What would impress each audience

| Audience | Achievement | What they would ask |
|---|---|---|
| AI Engineer hiring managers | An Amharic and code-mixed evaluation set, compared across models, gating CI | "How do you know it works? What did it get wrong?" |
| Senior Software Engineer hiring managers | Found and fixed a cross-tenant leak, then made it structurally impossible with row-level security; exactly-once webhook handling | "What happens when a message arrives twice?" |
| Forward Deployed Engineer hiring managers | Sat with sellers, changed the product from what you saw, measured the result | "What did customers want that you had not expected?" |
| Customers and investors | Paying sellers, retention, orders won | "Would they be upset if you turned it off?" |

## The strongest story available

> "I audited my own SaaS, proved a cross-tenant data leak, closed it at the database level, removed a fake quality metric, and replaced it with a real Amharic evaluation. Then I put it in front of paying sellers."

It is specific, verifiable and shows judgement. It becomes true only when the work is done.

## Evidence to collect

| Artifact | Contents |
|---|---|
| Architecture diagram | Start from the one in [03](03-technical-audit.md) |
| Decision records | Why not vector search yet, why Telegram first, why owner approval |
| Evaluation report | Method, results per model, worst failures |
| Benchmarks | Median and 95th percentile reply time; cost per conversation; duplicate-webhook test |
| Tests | Isolation, webhook signature, tool permissions, three browser journeys |
| Demo | A video under two minutes: Amharic question to approved order |
| Customer proof | Permissioned quotes, weekly active sellers, messages handled |
| Security note | Threat model, and this audit's findings with fixes |

## Presentation

- Start clean. There are no commits yet, so make a sensible first commit and build a readable history.
- Rewrite the README around the problem, a demo, the architecture and results.
- State limits openly. Reviewers trust that more than a feature list.
- Never display a metric the code does not measure.
