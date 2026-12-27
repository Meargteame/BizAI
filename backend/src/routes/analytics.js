const express = require('express');
const db = require('../db/connection');
const { activeConversations } = require('../lib/activity');
const { TIME_ZONE, localDate, startOfDay } = require('../lib/time');
const { authenticate, resolveBusiness } = require('../middleware/auth');

const router = express.Router();
router.use(authenticate, resolveBusiness);

// ── GET /api/analytics ───────────────────────────
router.get('/', async (req, res) => {
  try {
    const { period } = req.query; // today, 7d, 30d
    const bid = req.businessId;
    let dateFilter;

    if (period === 'today') {
      dateFilter = new Date();
      dateFilter.setHours(0, 0, 0, 0);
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

    return res.json({
      success: true,
      data: {
        total_conversations: parseInt(totalConversations),
        new_leads: parseInt(newLeads),
        leads_by_status: leadsByStatus.map(l => ({ status: l.status, count: parseInt(l.count) })),
        total_appointments: parseInt(totalAppointments),
        popular_products: popularProducts.map(p => ({ interest: p.interest, count: parseInt(p.count) })),
        follow_ups_needed: parseInt(followUpsNeeded),
        conversation_volume: conversationVolume.map(c => ({ date: c.date, count: parseInt(c.count) })),
      },
    });
  } catch (err) {
    console.error('Analytics error:', err);
    return res.status(500).json({ success: false, error: 'Something went wrong' });
  }
});

// ── GET /api/analytics/dashboard ─────────────────
// Quick stats for the dashboard home cards
router.get('/dashboard', async (req, res) => {
  try {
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

    const recentConversations = await db('conversations')
      .where({ business_id: bid })
      .orderBy('updated_at', 'desc')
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

    return res.json({
      success: true,
      data: {
        cards: {
          new_leads: parseInt(newLeads),
          conversations: parseInt(totalConversations),
          appointments: parseInt(appointments),
          follow_ups: parseInt(followUps),
        },
        recent_activity: activity.slice(0, 10),
      },
    });
  } catch (err) {
    console.error('Dashboard analytics error:', err);
    return res.status(500).json({ success: false, error: 'Something went wrong' });
  }
});

// ── GET /api/analytics/daily ─────────────────────
// Customer chats and new leads per day, for the dashboard chart. Quiet days are 0.
router.get('/daily', async (req, res) => {
  try {
    const days = req.query.days === '30' ? 30 : 7;
    const today = localDate();
    const since = new Date(startOfDay(today).getTime() - (days - 1) * 24 * 60 * 60 * 1000);
    const { rows } = await db.raw(`
      with chats as (
        select cast(m.created_at at time zone :tz as date) as day, cast(count(distinct c.id) as int) as total
        from conversations c join messages m on m.conversation_id = c.id
        where c.business_id = :bid and c.is_public and m.role = 'user' and m.created_at >= :since
        group by 1
      ), new_leads as (
        select cast(created_at at time zone :tz as date) as day, cast(count(*) as int) as total
        from leads where business_id = :bid and created_at >= :since
        group by 1
      )
      select d.day as date, coalesce(chats.total, 0) as conversations, coalesce(new_leads.total, 0) as leads
      from (select cast(:today as date) - i as day from generate_series(0, cast(:days as int) - 1) i) d
      left join chats on chats.day = d.day
      left join new_leads on new_leads.day = d.day
      order by d.day`, { tz: TIME_ZONE, bid: req.businessId, since, today, days });
    return res.json({ success: true, data: rows });
  } catch (err) {
    console.error('Daily analytics error:', err);
    return res.status(500).json({ success: false, error: 'Something went wrong' });
  }
});

// ── GET /api/analytics/waiting ───────────────────
// Customers who wrote last or only got an automatic notice. Every page asks for
// this now and then, so it is one small query.
router.get('/waiting', async (req, res) => {
  try {
    const { rows: [{ waiting }] } = await db.raw(`
      select cast(count(*) as int) as waiting from conversations c
      where c.business_id = ? and c.is_public and (
        select m.role from messages m where m.conversation_id = c.id order by m.created_at desc limit 1
      ) in ('user', 'system')`, [req.businessId]);
    return res.json({ success: true, data: { waiting } });
  } catch (err) {
    console.error('Waiting customers error:', err);
    return res.status(500).json({ success: false, error: 'Something went wrong' });
  }
});

// ── GET /api/analytics/events ────────────────────
// Real-time audit trail and system events (Stripe / Datadog style)
router.get('/events', async (req, res) => {
  try {
    const bid = req.businessId;
    const events = await db('analytics_events')
      .where({ business_id: bid })
      .orderBy('created_at', 'desc')
      .limit(20);

    const aiUsage = await db('ai_generations')
      .where({ business_id: bid })
      .orderBy('created_at', 'desc')
      .limit(10);

    return res.json({
      success: true,
      data: {
        events: events.map((e) => ({
          id: e.id,
          type: e.event_type,
          data: e.event_data,
          timestamp: e.created_at,
        })),
        ai_ops: aiUsage.map((a) => ({
          id: a.id,
          model: a.model,
          type: a.request_type,
          tokens: (a.input_tokens || 0) + (a.output_tokens || 0),
          cost: a.estimated_cost === null ? null : parseFloat(a.estimated_cost), // null = unknown
          timestamp: a.created_at,
        })),
      },
    });
  } catch (err) {
    console.error('Events audit error:', err);
    return res.status(500).json({ success: false, error: 'Failed to fetch event stream' });
  }
});

module.exports = router;
