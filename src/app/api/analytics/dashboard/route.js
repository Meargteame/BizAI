import db from '#server/db/connection.js';
import { member } from '#server/auth.js';
import { ok, route } from '#server/http.js';
import { localDate, startOfDay } from '#server/lib/time.js';
import { activeConversations } from '#server/lib/activity.js';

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
    },
    recent_activity: activity.slice(0, 10),
  });
});
