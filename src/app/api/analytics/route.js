import db from '#server/db/connection.js';
import { member } from '#server/auth.js';
import { ok, route } from '#server/http.js';
import { activeConversations } from '#server/lib/activity.js';
import { startOfDay } from '#server/lib/time.js';

export const GET = route(member, async (req) => {
  const { period } = req.query; // today, 7d, 30d
  const bid = req.businessId;
  let dateFilter;

  if (period === 'today') {
    dateFilter = startOfDay();
  } else if (period === '7d') {
    dateFilter = new Date();
    dateFilter.setDate(dateFilter.getDate() - 7);
  } else {
    // Default: 30 days
    dateFilter = new Date();
    dateFilter.setDate(dateFilter.getDate() - 30);
  }

  // Total conversations in period
  const [{ count: totalConversations }] = await activeConversations(bid, dateFilter).countDistinct('c.id as count');

  // New leads in period
  const [{ count: newLeads }] = await db('leads')
    .where({ business_id: bid })
    .where('created_at', '>=', dateFilter)
    .count('id as count');

  // Leads by status
  const leadsByStatus = await db('leads')
    .where({ business_id: bid })
    .select('status')
    .count('id as count')
    .groupBy('status');

  // Appointments in period
  const [{ count: totalAppointments }] = await db('appointments')
    .where({ business_id: bid })
    .where('created_at', '>=', dateFilter)
    .count('id as count');

  // Popular products (by lead interest)
  const popularProducts = await db('leads')
    .where({ business_id: bid })
    .whereNotNull('interest')
    .where('interest', '!=', '')
    .select('interest')
    .count('id as count')
    .groupBy('interest')
    .orderBy('count', 'desc')
    .limit(10);

  // Follow-ups needed (new leads with no status change)
  const [{ count: followUpsNeeded }] = await db('leads')
    .where({ business_id: bid, status: 'new' })
    .count('id as count');

  // Conversation volume by day (last 7 days)
  const conversationVolume = await activeConversations(bid, new Date(Date.now() - 7 * 24 * 60 * 60 * 1000))
    .select(db.raw('DATE(m.created_at) as date'))
    .countDistinct('c.id as count')
    .groupBy(db.raw('DATE(m.created_at)'))
    .orderBy('date', 'asc');

  return ok({
    total_conversations: parseInt(totalConversations),
    new_leads: parseInt(newLeads),
    leads_by_status: leadsByStatus.map(l => ({ status: l.status, count: parseInt(l.count) })),
    total_appointments: parseInt(totalAppointments),
    popular_products: popularProducts.map(p => ({ interest: p.interest, count: parseInt(p.count) })),
    follow_ups_needed: parseInt(followUpsNeeded),
    conversation_volume: conversationVolume.map(c => ({ date: c.date, count: parseInt(c.count) })),
  });
});
