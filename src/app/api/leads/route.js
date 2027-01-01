import db from '#server/db/connection.js';
import { member } from '#server/auth.js';
import { fail, ok, route } from '#server/http.js';
import { findForeignReference } from '#server/lib/tenant.js';

export const GET = route(member, async (req) => {
  const { status, search } = req.query;
  let query = db('leads').where({ business_id: req.businessId }).orderBy('created_at', 'desc');
  if (status) query = query.where({ status });
  if (search) {
    query = query.where(function () {
      this.where('name', 'ilike', `%${search}%`)
        .orWhere('interest', 'ilike', `%${search}%`)
        .orWhere('email', 'ilike', `%${search}%`)
        .orWhere('phone', 'ilike', `%${search}%`);
    });
  }
  const leads = await query.select('leads.*', db.raw(`(select c.id from conversations c where c.business_id = leads.business_id and c.is_public
    and (c.lead_id = leads.id or c.customer_id = leads.customer_id) order by c.lead_id = leads.id desc nulls last, c.updated_at desc limit 1) as conversation_id`));
  return ok(leads);
});

export const POST = route(member, async (req) => {
  const { name, phone, email, source, interest, status, notes, customer_id } = req.body;
  if (!name) return fail(422, 'Lead name is required');

  const refError = await findForeignReference(req.businessId, { customer_id });
  if (refError) return fail(404, refError);

  const [lead] = await db('leads')
    .insert({
      business_id: req.businessId,
      customer_id: customer_id || null,
      name,
      phone: phone || null,
      email: email || null,
      source: source || 'manual',
      interest: interest || null,
      status: status || 'new',
      notes: notes || null,
    })
    .returning('*');

  // Track analytics event
  await db('analytics_events').insert({
    business_id: req.businessId,
    event_type: 'lead_created',
    event_data: JSON.stringify({ lead_id: lead.id, source: lead.source }),
  });

  return ok(lead, 201);
});
