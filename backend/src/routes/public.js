const express = require('express');
const rateLimit = require('express-rate-limit');
const db = require('../db/connection');
const config = require('../config');
const { isUuid } = require('../lib/tenant');
const { webVisitor, networkOf } = require('../lib/visitor');
const { isValidDate, isValidTime, isPast } = require('../lib/booking');
const { isAIEnabled, loadHistory } = require('../services/ai');
const { answerCustomer, isPaused } = require('../services/assistant');

const router = express.Router();

const MAX_MESSAGE_LENGTH = 4000;

// Column sizes for contact details typed by customers
const CONTACT_LIMITS = {
  name: 255, customer_name: 255, phone: 50, customer_phone: 50, email: 255, customer_email: 255,
  service: 255, service_name: 255,
};

/** Returns an error message for the first unusable contact field, or null. */
function findContactError(body) {
  for (const [field, max] of Object.entries(CONTACT_LIMITS)) {
    const value = body[field];
    if (value === undefined || value === null) continue;
    if (typeof value !== 'string' || value.length > max) {
      return `${field.replace(/_/g, ' ')} must be text of at most ${max} characters`;
    }
  }
  return null;
}

// Rate limiting for public endpoints
const publicLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: config.publicRateLimitPerMinute,
  keyGenerator: (req) => networkOf(req.ip),
  message: { success: false, error: 'Too many requests. Please try again shortly.' },
});

// ── GET /api/public/chat/:slug/:conversationId ───
// The customer's own conversation, so that the chat page can show the owner's
// replies and survive a reload. The random conversation ID is the only key to
// it. An open page asks every few seconds, so this has its own, higher limit.
router.get('/chat/:slug/:conversationId', rateLimit({
  windowMs: 60 * 1000,
  max: config.publicRateLimitPerMinute * 10,
  keyGenerator: (req) => networkOf(req.ip),
  message: { success: false, error: 'Too many requests. Please try again shortly.' },
}), async (req, res) => {
  try {
    const { slug, conversationId } = req.params;
    const conversation = isUuid(conversationId) && await db('conversations as c')
      .join('businesses as b', 'b.id', 'c.business_id')
      .where({ 'c.id': conversationId, 'b.slug': slug, 'c.is_public': true, 'c.channel': 'web_widget' })
      .first('c.id', 'c.lead_id');
    if (!conversation) return res.status(404).json({ success: false, error: 'Conversation not found' });

    const messages = await db('messages')
      .where({ conversation_id: conversation.id })
      .orderBy('created_at', 'desc')
      .limit(100)
      .select('id', 'role', 'content');
    res.set('Cache-Control', 'no-store');
    return res.json({
      success: true,
      data: { messages: messages.reverse(), ai_paused: await isPaused(conversation.id), has_contact: !!conversation.lead_id },
    });
  } catch (err) {
    console.error('Public conversation error:', err);
    return res.status(500).json({ success: false, error: 'Failed to load conversation' });
  }
});

router.use(publicLimiter);

// ── GET /api/public/business/:slug ───────────────
// Get public business profile, catalog, FAQs, policies
router.get('/business/:slug', async (req, res) => {
  try {
    const business = await db('businesses')
      .where({ slug: req.params.slug })
      .select('id', 'name', 'slug', 'business_type', 'description', 'location', 'phone', 'email', 'website', 'opening_hours', 'currency', 'ai_tone', 'ai_can_capture_leads', 'ai_can_create_appointments')
      .first();

    if (!business) {
      return res.status(404).json({ success: false, error: 'Business not found' });
    }

    const products = await db('products')
      .where({ business_id: business.id, is_available: true })
      .select('id', 'name', 'description', 'category', 'price', 'currency', 'image_url')
      .orderBy('name', 'asc');

    const faqs = await db('faqs')
      .where({ business_id: business.id })
      .select('id', 'question', 'answer')
      .orderBy('sort_order', 'asc');

    const policies = await db('business_policies')
      .where({ business_id: business.id })
      .select('id', 'title', 'content', 'policy_type');

    const { id, ...publicBusiness } = business; // the internal ID is not public
    return res.json({
      success: true,
      data: {
        business: publicBusiness,
        ai_enabled: isAIEnabled(),
        products,
        faqs,
        policies,
      },
    });
  } catch (err) {
    console.error('Public business profile error:', err);
    return res.status(500).json({ success: false, error: 'Failed to load business profile' });
  }
});

// ── POST /api/public/chat/:slug ──────────────────
// Public customer chatbot interaction
router.post('/chat/:slug', async (req, res) => {
  try {
    const { message, conversation_id, customer_name, customer_phone, customer_email } = req.body;
    const channel = 'web_widget'; // never trust a caller-supplied channel
    if (typeof message !== 'string' || !message.trim()) {
      return res.status(422).json({ success: false, error: 'Message cannot be empty' });
    }
    if (message.length > MAX_MESSAGE_LENGTH) {
      return res.status(422).json({ success: false, error: `Message is too long (max ${MAX_MESSAGE_LENGTH} characters)` });
    }
    const contactError = findContactError(req.body);
    if (contactError) return res.status(422).json({ success: false, error: contactError });

    const business = await db('businesses').where({ slug: req.params.slug }).first();
    if (!business) {
      return res.status(404).json({ success: false, error: 'Business not found' });
    }

    // Identify or create customer if contact info is provided
    let customerId = null;
    let leadId = null;

    if (customer_phone || customer_email) {
      let customerQuery = db('customers').where({ business_id: business.id });
      if (customer_phone) customerQuery = customerQuery.where({ phone: customer_phone });
      else customerQuery = customerQuery.where({ email: customer_email });

      let existingCustomer = await customerQuery.first();

      if (!existingCustomer) {
        const [newCust] = await db('customers').insert({
          business_id: business.id,
          name: customer_name || 'Customer',
          phone: customer_phone || null,
          email: customer_email || null,
          notes: 'Interacted via public web widget',
        }).returning('*');
        existingCustomer = newCust;
      }
      customerId = existingCustomer.id;

      // Automatically create or update lead if business captures leads
      if (business.ai_can_capture_leads) {
        let existingLead = await db('leads')
          .where({ business_id: business.id, customer_id: customerId })
          .first();

        if (!existingLead) {
          const [newLead] = await db('leads').insert({
            business_id: business.id,
            customer_id: customerId,
            name: customer_name || existingCustomer.name,
            phone: customer_phone || existingCustomer.phone,
            email: customer_email || existingCustomer.email,
            status: 'new',
            source: channel,
            interest: message.substring(0, 200),
          }).returning('*');
          leadId = newLead.id;
        } else {
          leadId = existingLead.id;
        }
      }
    }

    // Resolve or create public conversation
    let convId = conversation_id;
    let conversation = null;

    if (isUuid(convId)) {
      conversation = await db('conversations')
        .where({ id: convId, business_id: business.id, is_public: true, channel })
        .first();
    }

    if (!conversation) {
      const [newConv] = await db('conversations').insert({
        business_id: business.id,
        customer_id: customerId,
        lead_id: leadId,
        channel,
        title: message.substring(0, 80),
        status: 'open',
        is_public: true,
      }).returning('*');
      conversation = newConv;
      convId = conversation.id;
    } else {
      // Update customer or lead id on existing conversation if now known
      const updates = { updated_at: new Date() };
      if (customerId && !conversation.customer_id) updates.customer_id = customerId;
      if (leadId && !conversation.lead_id) updates.lead_id = leadId;
      await db('conversations').where({ id: convId, business_id: business.id }).update(updates);
    }

    // Fetch message history for context
    const pastMessages = await loadHistory(convId, 16);

    // Save user's message
    const [sentMsg] = await db('messages').insert({
      conversation_id: convId,
      role: 'user',
      content: message.trim(),
    }).returning('id');

    const answer = await answerCustomer({
      business, conversationId: convId, history: pastMessages, text: message.trim(),
      type: 'public_chat', visitor: webVisitor(req, business.id),
    });
    let savedMsg = null;
    if (answer.content !== null) {
      [savedMsg] = await db('messages').insert({
        conversation_id: convId, role: answer.role, content: answer.content,
      }).returning('id');
    }

    // Log analytics event
    await db('analytics_events').insert({
      business_id: business.id,
      event_type: 'customer_inquiry',
      event_data: JSON.stringify({ channel, conversation_id: convId, customer_id: customerId }),
    });

    return res.json({
      success: true,
      data: {
        reply: answer.content, // null while a person is handling the conversation
        ai_status: answer.status, // ok | disabled | limited | error | paused
        conversation_id: convId,
        sent_message_id: sentMsg.id,
        message_id: savedMsg?.id || null,
        // Ask for contact details once the customer is engaged and not yet
        // known, or at once when the AI could not help them.
        capture_lead: business.ai_can_capture_leads
          && !leadId && !conversation.lead_id
          && (answer.role === 'system' || pastMessages.some((m) => m.role === 'user')),
      },
    });
  } catch (err) {
    console.error('Public chat error:', err);
    return res.status(500).json({ success: false, error: 'Failed to process inquiry' });
  }
});

// ── POST /api/public/leads/:slug ─────────────────
// Direct lead capture / contact form
router.post('/leads/:slug', async (req, res) => {
  try {
    const contactError = findContactError(req.body);
    if (contactError) return res.status(422).json({ success: false, error: contactError });

    const text = (value) => (typeof value === 'string' && value.trim()) || null;
    const name = text(req.body.name);
    const phone = text(req.body.phone);
    const email = text(req.body.email);
    const notes = text(req.body.notes);
    const interest = text(req.body.interest)?.slice(0, 500) || null; // column limit
    const source = 'web_form';
    if (!name || (!phone && !email)) {
      return res.status(422).json({ success: false, error: 'Name and either phone or email are required' });
    }

    const business = await db('businesses').where({ slug: req.params.slug }).first();
    if (!business) {
      return res.status(404).json({ success: false, error: 'Business not found' });
    }

    if (!business.ai_can_capture_leads) {
      return res.status(403).json({ success: false, error: 'This business is not collecting contact details online' });
    }

    // Find or create customer
    let customer = null;
    if (phone) {
      customer = await db('customers').where({ business_id: business.id, phone }).first();
    } else if (email) {
      customer = await db('customers').where({ business_id: business.id, email }).first();
    }

    if (!customer) {
      const [newCustomer] = await db('customers').insert({
        business_id: business.id,
        name,
        phone,
        email,
        notes: notes || 'Submitted contact form',
      }).returning('*');
      customer = newCustomer;
    }

    // Create lead
    const [lead] = await db('leads').insert({
      business_id: business.id,
      customer_id: customer.id,
      name,
      phone,
      email,
      interest,
      notes,
      source,
      status: 'new',
    }).returning('*');

    // Attach the chat it came from, so the owner sees what the customer asked
    if (isUuid(req.body.conversation_id)) {
      await db('conversations')
        .where({ id: req.body.conversation_id, business_id: business.id, is_public: true, channel: 'web_widget' })
        .whereNull('lead_id')
        .update({ lead_id: lead.id, customer_id: customer.id, updated_at: new Date() });
    }

    await db('analytics_events').insert({
      business_id: business.id,
      event_type: 'lead_captured',
      event_data: JSON.stringify({ channel: source, lead_id: lead.id, customer_id: customer.id }),
    });

    return res.status(201).json({
      success: true,
      // Internal IDs stay private: an existing customer can be matched by phone.
      data: { lead: { name: lead.name, interest: lead.interest, status: lead.status }, message: 'Thank you! We have received your request and will follow up shortly.' },
    });
  } catch (err) {
    console.error('Public lead capture error:', err);
    return res.status(500).json({ success: false, error: 'Failed to submit contact request' });
  }
});

// ── POST /api/public/appointments/:slug ──────────
// Direct appointment booking
router.post('/appointments/:slug', async (req, res) => {
  try {
    const { customer_name, customer_phone, customer_email, service_name, service, date, start_time, end_time, notes } = req.body;
    const contactError = findContactError(req.body);
    if (contactError) return res.status(422).json({ success: false, error: contactError });

    if (!customer_name?.trim() || !customer_phone?.trim() || !date || !start_time) {
      return res.status(422).json({
        success: false,
        error: 'Name, phone, date, and start time are required',
      });
    }
    if (!isValidDate(date) || !isValidTime(start_time) || (end_time && !isValidTime(end_time))) {
      return res.status(422).json({ success: false, error: 'Please choose a valid date and time' });
    }
    if (isPast(date, start_time)) {
      return res.status(422).json({ success: false, error: 'Please choose a time in the future' });
    }

    const business = await db('businesses').where({ slug: req.params.slug }).first();
    if (!business) {
      return res.status(404).json({ success: false, error: 'Business not found' });
    }

    if (!business.ai_can_create_appointments) {
      return res.status(403).json({ success: false, error: 'This business is not taking online bookings' });
    }

    // A repeated submission is not a second booking. Different customers may
    // share a time: requests stay pending until the owner confirms them.
    const duplicate = await db('appointments')
      .where({ business_id: business.id, customer_phone: customer_phone.trim(), date, start_time })
      .whereNot({ status: 'cancelled' })
      .first('id');
    if (duplicate) {
      return res.status(409).json({ success: false, error: 'You have already requested this time' });
    }

    // Find or create customer
    let customer = await db('customers')
      .where({ business_id: business.id, phone: customer_phone.trim() })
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

    return res.status(201).json({
      success: true,
      data: {
        appointment: {
          service: appointment.service,
          customer_name: appointment.customer_name,
          date: appointment.date,
          start_time: appointment.start_time,
          status: appointment.status,
        },
        message: 'Appointment requested successfully!',
      },
    });
  } catch (err) {
    console.error('Public appointment booking error:', err);
    return res.status(500).json({ success: false, error: 'Failed to schedule appointment' });
  }
});

module.exports = router;
