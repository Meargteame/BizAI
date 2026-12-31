import db from '#server/db/connection.js';
import { fail, ok, route } from '#server/http.js';
import { findBusinessByUsername } from '#server/services/usernames.js';
import { isValidDate, isValidTime, isPast } from '#server/lib/booking.js';
import { later } from '#server/lib/later.js';
import { findContactError, publicLimit } from '#server/lib/publicApi.js';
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

  // Find or create customer
  let customer = await db('customers')
    .where({ business_id: business.id, phone: customer_phone.trim() })
    .orderBy('created_at') // the contact form can add the same number again
    .first();

  if (!customer) {
    const [newCust] = await db('customers').insert({
      business_id: business.id,
      name: customer_name.trim(),
      phone: customer_phone.trim(),
      email: customer_email ? customer_email.trim() : null,
    }).returning('*');
    customer = newCust;
  }

  const [appointment] = await db('appointments').insert({
    business_id: business.id,
    customer_id: customer.id,
    service: (service_name || service || 'Consultation').trim(),
    customer_name: customer_name.trim(),
    customer_phone: customer_phone.trim(),
    date,
    start_time,
    end_time: end_time || null,
    status: 'pending',
    notes: notes || 'Booked online via public widget',
  }).returning('*');

  await db('analytics_events').insert({
    business_id: business.id,
    event_type: 'appointment_booked',
    event_data: JSON.stringify({ channel: 'web_widget', appointment_id: appointment.id }),
  });

  later(() => alertBooking(business, appointment).catch((err) => console.error('Owner alert error:', err.message)));

  return ok({
    appointment: {
      service: appointment.service,
      customer_name: appointment.customer_name,
      date: appointment.date,
      start_time: appointment.start_time,
      status: appointment.status,
    },
    message: 'Appointment requested successfully!',
  }, 201);
}, 'Failed to schedule appointment');
