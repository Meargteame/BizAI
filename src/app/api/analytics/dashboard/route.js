import db from '#server/db/connection.js';
import { member } from '#server/auth.js';
import { ok, route } from '#server/http.js';
import { localDate, startOfDay } from '#server/lib/time.js';
import { activeConversations } from '#server/lib/activity.js';
import { SOLD } from '#server/services/orders.js';

// Quick stats for the dashboard home cards
export const GET = route(member, async (req) => {
  const bid = req.businessId;
  const today = startOfDay();

  const [{ count: newLeads }] = await db('leads')
    .where({ business_id: bid })
    .where('created_at', '>=', today)
    .count('id as count');

  const [{ count: totalConversations }] = await activeConversations(bid, today).countDistinct('c.id as count');

  const [{ count: appointments }] = await db('appointments')
    .where({ business_id: bid })
    .where('date', '>=', localDate())
    .whereIn('status', ['pending', 'confirmed'])
    .count('id as count');

  const [{ count: followUps }] = await db('leads')
    .where({ business_id: bid, status: 'new' })
    .count('id as count');

  // Sales of the last 7 days: confirmed orders, in the shop's own currency
  const sales = await db('orders').where({ business_id: bid, currency: req.business.currency || 'ETB' }).whereIn('status', SOLD)
    .where('confirmed_at', '>=', new Date(today.getTime() - 6 * 24 * 60 * 60 * 1000))
    .first(db.raw('cast(count(*) as int) as count'), db.raw('cast(coalesce(sum(total), 0) as float) as total'));
  const { count: newOrders } = await db('orders').where({ business_id: bid, status: 'new' }).first(db.raw('cast(count(*) as int) as count'));

  // Recent activity
  const recentLeads = await db('leads')
    .where({ business_id: bid })
    .orderBy('created_at', 'desc')
    .limit(5);

  const recentAppointments = await db('appointments')
    .where({ business_id: bid })
    .orderBy('created_at', 'desc')
    .limit(5);

  // Merge into recent activity feed
  const activity = [];
  for (const lead of recentLeads) {
    activity.push({
      type: 'lead',
      message: `${lead.name || 'Someone'} showed interest in ${lead.interest || 'your services'}`,
      timestamp: lead.created_at,
    });
  }
  for (const apt of recentAppointments) {
    activity.push({
      type: 'appointment',
      message: `${apt.customer_name || 'A customer'} booked an appointment for ${apt.service || 'a service'}`,
      timestamp: apt.created_at,
    });
  }

  // Sort by most recent
  activity.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));

  return ok({
    cards: {
      new_leads: parseInt(newLeads),
      conversations: parseInt(totalConversations),
      appointments: parseInt(appointments),
      follow_ups: parseInt(followUps),
      sales: { ...sales, currency: req.business.currency || 'ETB' },
      new_orders: newOrders,
    },
    recent_activity: activity.slice(0, 10),
  });
});
