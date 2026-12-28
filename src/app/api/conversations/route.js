import db from '#server/db/connection.js';
import { member } from '#server/auth.js';
import { fail, ok, route } from '#server/http.js';
import { findForeignReference } from '#server/lib/tenant.js';

export const GET = route(member, async (req) => {
  const { status, channel } = req.query;
  let query = db('conversations')
    .where({ business_id: req.businessId })
    .orderBy('updated_at', 'desc');
  if (status) query = query.where({ status });
  if (channel) query = query.where({ channel });

  // The open inbox asks for this again and again, so it is one query.
  const conversations = await query.select(
    'conversations.*',
    db.raw(`(select cu.name from customers cu
      where cu.id = conversations.customer_id and cu.business_id = conversations.business_id) as customer_name`),
    db.raw(`(select row_to_json(m) from messages m
      where m.conversation_id = conversations.id order by m.created_at desc limit 1) as last_message`)
  );

  return ok(conversations);
});

export const POST = route(member, async (req) => {
  const { title, customer_id, channel } = req.body;
  const refError = await findForeignReference(req.businessId, { customer_id });
  if (refError) return fail(404, refError);

  const [conv] = await db('conversations')
    .insert({
      business_id: req.businessId,
      title: title || 'New conversation',
      customer_id: customer_id || null,
      channel: channel || 'web',
      is_public: false,
    })
    .returning('*');

  return ok(conv, 201);
});
