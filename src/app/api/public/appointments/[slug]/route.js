import db from '#server/db/connection.js';
import { fail, ok, route } from '#server/http.js';
import { findBusinessByUsername } from '#server/services/usernames.js';
import { isValidDate, isValidTime, isPast } from '#server/lib/booking.js';
import { later } from '#server/lib/later.js';
import { findContactError, publicLimit } from '#server/lib/publicApi.js';
import { bookingButtons, bookingText, requestBooking } from '#server/services/bookings.js';
import { alertBooking } from '#server/services/ownerAlerts.js';

// Direct appointment booking
export const POST = route(publicLimit, async (req) => {
  const { customer_name, customer_phone, customer_email, service_name, service, date, start_time, end_time, notes } = req.body;
  const contactError = findContactError(req.body);
  if (contactError) return fail(422, contactError);

  if (!customer_name?.trim() || !customer_phone?.trim() || !date || !start_time) {
    return fail(422, 'Name, phone, date, and start time are required');
  }
  if (!isValidDate(date) || !isValidTime(start_time) || (end_time && !isValidTime(end_time))) {
    return fail(422, 'Please choose a valid date and time');
  }
  if (isPast(date, start_time)) {
    return fail(422, 'Please choose a time in the future');
  }

  const business = await findBusinessByUsername(req.params.slug);
  if (!business) {
    return fail(404, 'Business not found');
  }

  if (!business.ai_can_create_appointments) {
    return fail(403, 'This business is not taking online bookings');
  }

  // A repeated submission is not a second booking. Different customers may
  // share a time: requests stay pending until the owner confirms them.
  const duplicate = await db('appointments')
    .where({ business_id: business.id, customer_phone: customer_phone.trim(), date, start_time })
    .whereNot({ status: 'cancelled' })
    .first('id');
  if (duplicate) {
    return fail(409, 'You have already requested this time');
  }

  const text = (value, max) => (typeof value === 'string' && value.trim().slice(0, max)) || null;
  const { appointment, conversationId, reply, messageId } = await requestBooking(business, req.body.conversation_id, {
    name: customer_name.trim(), phone: customer_phone.trim(), email: text(customer_email, 255), service: text(service_name, 255) || text(service, 255) || 'Consultation',
    date, start_time, end_time: end_time || null, notes: text(notes, 2000),
  });
  later(() => alertBooking(business, bookingText(appointment), bookingButtons(appointment), conversationId).catch((err) => console.error('Owner alert error:', err.message)));

  return ok({
    appointment: {
      service: appointment.service,
      customer_name: appointment.customer_name,
      date: appointment.date,
      start_time: appointment.start_time,
      status: appointment.status,
    },
    conversation_id: conversationId,
    message_id: messageId,
    message: reply,
  }, 201);
}, 'Failed to schedule appointment');
