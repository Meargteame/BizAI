import db from '#server/db/connection.js';
import { member } from '#server/auth.js';
import { fail, ok, route } from '#server/http.js';
import { findForeignReference } from '#server/lib/tenant.js';

export const GET = route(member, async (req) => {
  const lead = await db('leads').where({ id: req.params.id, business_id: req.businessId }).first();
  if (!lead) return fail(404, 'Lead not found');

  // Get conversation history if linked
  let conversations = [];
  if (lead.customer_id) {
    conversations = await db('conversations')
      .where({ customer_id: lead.customer_id, business_id: req.businessId })
      .orderBy('created_at', 'desc');
  }

  return ok({ ...lead, conversations });
});

export const PUT = route(member, async (req) => {
  const lead = await db('leads').where({ id: req.params.id, business_id: req.businessId }).first();
  if (!lead) return fail(404, 'Lead not found');

  const { name, phone, email, source, interest, status, notes, customer_id } = req.body;
  const refError = await findForeignReference(req.businessId, { customer_id });
  if (refError) return fail(404, refError);

  const updates = { updated_at: new Date() };
  if (name !== undefined) updates.name = name;
  if (phone !== undefined) updates.phone = phone;
  if (email !== undefined) updates.email = email;
  if (source !== undefined) updates.source = source;
  if (interest !== undefined) updates.interest = interest;
  if (status !== undefined) updates.status = status;
  if (notes !== undefined) updates.notes = notes;
  if (customer_id !== undefined) updates.customer_id = customer_id;

  await db('leads').where({ id: req.params.id, business_id: req.businessId }).update(updates);
  const updated = await db('leads').where({ id: req.params.id, business_id: req.businessId }).first();

  // Track status change
  if (status && status !== lead.status) {
    await db('analytics_events').insert({
      business_id: req.businessId,
      event_type: 'lead_status_changed',
      event_data: JSON.stringify({ lead_id: lead.id, from: lead.status, to: status }),
    });
  }

  return ok(updated);
});

export const DELETE = route(member, async (req) => {
  const lead = await db('leads').where({ id: req.params.id, business_id: req.businessId }).first();
  if (!lead) return fail(404, 'Lead not found');

  await db('leads').where({ id: req.params.id, business_id: req.businessId }).del();
  return Response.json({ success: true, message: 'Lead deleted' });
});
