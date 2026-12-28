import db from '#server/db/connection.js';
import { member } from '#server/auth.js';
import { fail, ok, route } from '#server/http.js';
import { findForeignReference } from '#server/lib/tenant.js';
import { findFormatError } from '#server/lib/booking.js';

export const GET = route(member, async (req) => {
  const { status, date, from, to } = req.query;
  let query = db('appointments').where({ business_id: req.businessId }).orderBy('date', 'asc').orderBy('start_time', 'asc');

  if (status) query = query.where({ status });
  if (date) query = query.where({ date });
  if (from) query = query.where('date', '>=', from);
  if (to) query = query.where('date', '<=', to);

  const appointments = await query;
  return ok(appointments);
});

export const POST = route(member, async (req) => {
  const { customer_id, service, date, start_time, end_time, status, notes, customer_name, customer_phone } = req.body;
  if (!date) return fail(422, 'Date is required');

  const refError = await findForeignReference(req.businessId, { customer_id });
  if (refError) return fail(404, refError);

  const formatError = findFormatError({ date, start_time, end_time });
  if (formatError) return fail(422, formatError);

  // Validate date is not in the past
  const appointmentDate = new Date(date);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  if (appointmentDate < today) {
    return fail(422, 'Cannot create appointment in the past');
  }

  const [apt] = await db('appointments')
    .insert({
      business_id: req.businessId,
      customer_id: customer_id || null,
      service: service || null,
      date,
      start_time: start_time || null,
      end_time: end_time || null,
      status: status || 'pending',
      notes: notes || null,
      customer_name: customer_name || null,
      customer_phone: customer_phone || null,
    })
    .returning('*');

  // Track analytics
  await db('analytics_events').insert({
    business_id: req.businessId,
    event_type: 'appointment_created',
    event_data: JSON.stringify({ appointment_id: apt.id, service: apt.service }),
  });

  return ok(apt, 201);
});
