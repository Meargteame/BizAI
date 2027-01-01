import db from '#server/db/connection.js';
import { member } from '#server/auth.js';
import { fail, ok, route } from '#server/http.js';
import { findForeignReference } from '#server/lib/tenant.js';
import { findFormatError } from '#server/lib/booking.js';
import { tellAboutBooking } from '#server/services/bookings.js';

const STATUSES = ['pending', 'confirmed', 'completed', 'cancelled'];

export const GET = route(member, async (req) => {
  const apt = await db('appointments').where({ id: req.params.id, business_id: req.businessId }).first();
  if (!apt) return fail(404, 'Appointment not found');

  if (apt.customer_id) {
    apt.customer = await db('customers').where({ id: apt.customer_id, business_id: req.businessId }).first();
  }
  return ok(apt);
});

export const PUT = route(member, async (req) => {
  const apt = await db('appointments').where({ id: req.params.id, business_id: req.businessId }).first();
  if (!apt) return fail(404, 'Appointment not found');

  const { customer_id, service, date, start_time, end_time, status, notes, customer_name, customer_phone } = req.body;
  const refError = await findForeignReference(req.businessId, { customer_id });
  if (refError) return fail(404, refError);

  const formatError = findFormatError({ date, start_time, end_time });
  if (formatError) return fail(422, formatError);
  if (status !== undefined && !STATUSES.includes(status)) return fail(422, `Status must be one of: ${STATUSES.join(', ')}`);

  // It was confirmed or cancelled in Telegram while the page was open.
  if (req.body.seen_status !== undefined && req.body.seen_status !== apt.status) return fail(409, `This appointment is ${apt.status} now. Please look at it again.`);

  const updates = { updated_at: new Date() };
  if (customer_id !== undefined) updates.customer_id = customer_id;
  if (service !== undefined) updates.service = service;
  if (date !== undefined) updates.date = date;
  if (start_time !== undefined) updates.start_time = start_time || null;
  if (end_time !== undefined) updates.end_time = end_time || null;
  if (status !== undefined) updates.status = status;
  if (notes !== undefined) updates.notes = notes;
  if (customer_name !== undefined) updates.customer_name = customer_name;
  if (customer_phone !== undefined) updates.customer_phone = customer_phone;

  await db('appointments').where({ id: req.params.id, business_id: req.businessId }).update(updates);
  const updated = await db('appointments').where({ id: req.params.id, business_id: req.businessId }).first();

  return ok({ ...updated, warning: await tellAboutBooking(req.business, apt, updated) });
});

export const DELETE = route(member, async (req) => {
  const apt = await db('appointments').where({ id: req.params.id, business_id: req.businessId }).first();
  if (!apt) return fail(404, 'Appointment not found');

  await db('appointments').where({ id: req.params.id, business_id: req.businessId }).del();
  return Response.json({ success: true, message: 'Appointment deleted' });
});
