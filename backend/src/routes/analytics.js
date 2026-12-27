const express = require('express');
const db = require('../db/connection');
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
    const [{ count: totalConversations }] = await db('conversations')
      .where({ business_id: bid })
      .where('created_at', '>=', dateFilter)
      .count('id as count');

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
    const conversationVolume = await db('conversations')
      .where({ business_id: bid })
      .where('created_at', '>=', new Date(Date.now() - 7 * 24 * 60 * 60 * 1000))
      .select(db.raw("DATE(created_at) as date"))
      .count('id as count')
      .groupBy(db.raw("DATE(created_at)"))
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
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const [{ count: newLeads }] = await db('leads')
      .where({ business_id: bid })
      .where('created_at', '>=', today)
      .count('id as count');

    const [{ count: totalConversations }] = await db('conversations')
      .where({ business_id: bid })
      .where('created_at', '>=', today)
      .count('id as count');

    const [{ count: appointments }] = await db('appointments')
      .where({ business_id: bid })
      .where('date', '>=', today.toISOString().split('T')[0])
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
