import db from '#server/db/connection.js';
import { member } from '#server/auth.js';
import { ok, route } from '#server/http.js';

// Real-time audit trail and system events (Stripe / Datadog style)
export const GET = route(member, async (req) => {
  const bid = req.businessId;
  const events = await db('analytics_events')
    .where({ business_id: bid })
    .orderBy('created_at', 'desc')
    .limit(20);

  const aiUsage = await db('ai_generations')
    .where({ business_id: bid })
    .orderBy('created_at', 'desc')
    .limit(10);

  return ok({
    events: events.map((e) => ({
      id: e.id,
      type: e.event_type,
      data: e.event_data,
      timestamp: e.created_at,
    })),
    ai_ops: aiUsage.map((a) => ({
      id: a.id,
      model: a.model,
      type: a.request_type,
      tokens: (a.input_tokens || 0) + (a.output_tokens || 0),
      cost: a.estimated_cost === null ? null : parseFloat(a.estimated_cost), // null = unknown
      timestamp: a.created_at,
    })),
  });
}, 'Failed to fetch event stream');
