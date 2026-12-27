/**
 * BizAI — Channel Integrations & Webhooks
 * Handles Telegram, WhatsApp, and Multi-channel message simulation
 */
const express = require('express');
const db = require('../db/connection');
const { buildBusinessContext, searchKnowledge, buildSystemPrompt, callLLM, trackAIUsage } = require('../services/ai');
const { authenticate, resolveBusiness } = require('../middleware/auth');

const router = express.Router();

// ── GET /api/integrations/status ──────────────────
router.get('/status', authenticate, resolveBusiness, async (req, res) => {
  try {
    const business = await db('businesses').where({ id: req.businessId }).first();
    const baseUrl = `${req.protocol}://${req.get('host')}`;

    return res.json({
      success: true,
      data: {
        web_widget: {
          enabled: true,
          portal_url: `${baseUrl}/c/${business.slug}`,
          embed_code: `<script src="${baseUrl}/widget.js" data-business="${business.slug}"></script>`,
        },
        telegram: {
          enabled: true,
          webhook_url: `${baseUrl}/api/integrations/telegram/webhook?business_id=${business.id}`,
          status: 'connected',
        },
        whatsapp: {
          enabled: true,
          webhook_url: `${baseUrl}/api/integrations/whatsapp/webhook?business_id=${business.id}`,
          status: 'ready',
        },
      },
    });
  } catch (err) {
    console.error('Integrations status error:', err);
    return res.status(500).json({ success: false, error: 'Failed to fetch integration status' });
  }
});

// ── POST /api/integrations/simulate ───────────────
// Test and simulate incoming customer inquiry from Telegram or WhatsApp
router.post('/simulate', authenticate, resolveBusiness, async (req, res) => {
  try {
    const { channel = 'telegram', customer_name, customer_phone, customer_handle, message } = req.body;
    if (!message || !message.trim()) {
      return res.status(422).json({ success: false, error: 'Message cannot be empty' });
    }

    const business = await db('businesses').where({ id: req.businessId }).first();
    if (!business) return res.status(404).json({ success: false, error: 'Business not found' });

    // 1. Identify or register customer
    const name = customer_name || customer_handle || (channel === 'telegram' ? '@telegram_user' : 'WhatsApp Contact');
    const phone = customer_phone || (channel === 'whatsapp' ? '+251 911 000 000' : null);

    let customer = null;
    if (phone) {
      customer = await db('customers').where({ business_id: business.id, phone }).first();
    }

    if (!customer) {
      const [newCust] = await db('customers').insert({
        business_id: business.id,
        name,
        phone,
        notes: `Simulated via ${channel} test`,
      }).returning('*');
      customer = newCust;
    }

    // 2. Capture / Update Lead
    let lead = await db('leads')
      .where({ business_id: business.id, customer_id: customer.id })
      .first();

    if (!lead) {
      const [newLead] = await db('leads').insert({
        business_id: business.id,
        customer_id: customer.id,
        name: customer.name,
        phone: customer.phone,
        status: 'new',
        source: channel,
        interest: message.substring(0, 160),
      }).returning('*');
      lead = newLead;
    } else {
      await db('leads').where({ id: lead.id }).update({
        interest: message.substring(0, 160),
        updated_at: new Date(),
      });
    }

    // 3. Create conversation & message record
    const [conv] = await db('conversations').insert({
      business_id: business.id,
      customer_id: customer.id,
      lead_id: lead.id,
      channel,
      title: `${channel.toUpperCase()} message from ${name}`,
      status: 'open',
      is_public: true,
    }).returning('*');

    await db('messages').insert({
      conversation_id: conv.id,
      role: 'user',
      content: message.trim(),
    });

    // 4. Build context & generate grounded reply
    const businessContext = await buildBusinessContext(business.id);
    const knowledgeSnippets = await searchKnowledge(business.id, message);
    let augmented = businessContext;
    if (knowledgeSnippets.length > 0) {
      augmented += '\n\nRelevant Knowledge:\n' + knowledgeSnippets.join('\n---\n');
    }

    const systemPrompt = buildSystemPrompt(augmented, true);
    const llmResult = await callLLM([{ role: 'user', content: message.trim() }], systemPrompt);

    await db('messages').insert({
      conversation_id: conv.id,
      role: 'assistant',
      content: llmResult.content,
    });

    await trackAIUsage(business.id, req.userId, `${channel}_simulation`, llmResult);

    await db('analytics_events').insert({
      business_id: business.id,
      event_type: 'customer_inquiry',
      event_data: JSON.stringify({ channel, conversation_id: conv.id, lead_id: lead.id }),
    });

    return res.json({
      success: true,
      data: {
        reply: llmResult.content,
        lead,
        conversation_id: conv.id,
        channel,
      },
    });
  } catch (err) {
    console.error('Simulation error:', err);
    return res.status(500).json({ success: false, error: 'Failed to simulate message' });
  }
});

// ── POST /api/integrations/telegram/webhook ───────
// Real incoming Telegram Bot Webhook
router.post('/telegram/webhook', async (req, res) => {
  try {
    const update = req.body;
    if (!update || !update.message || !update.message.text) {
      return res.sendStatus(200); // Telegram requires HTTP 200 acknowledgment
    }

    const { chat, from, text } = update.message;
    const businessId = req.query.business_id;

    let businessQuery = db('businesses');
    if (businessId) businessQuery = businessQuery.where({ id: businessId });
    const business = await businessQuery.first();

    if (!business) return res.sendStatus(200);

    const senderName = [from?.first_name, from?.last_name].filter(Boolean).join(' ') || from?.username || 'Telegram Contact';

    // Find or create customer
    let customer = await db('customers')
      .where({ business_id: business.id, name: senderName })
      .first();

    if (!customer) {
      const [newCust] = await db('customers').insert({
        business_id: business.id,
        name: senderName,
        notes: `Telegram handle: @${from?.username || ''}`,
      }).returning('*');
      customer = newCust;
    }

    // Capture lead
    let lead = await db('leads')
      .where({ business_id: business.id, customer_id: customer.id })
      .first();

    if (!lead) {
      const [newLead] = await db('leads').insert({
        business_id: business.id,
        customer_id: customer.id,
        name: customer.name,
        status: 'new',
        source: 'telegram',
        interest: text.substring(0, 160),
      }).returning('*');
      lead = newLead;
    }

    // Build context & reply
    const businessContext = await buildBusinessContext(business.id);
    const knowledgeSnippets = await searchKnowledge(business.id, text);
    let augmented = businessContext;
    if (knowledgeSnippets.length > 0) {
      augmented += '\n\nRelevant Knowledge:\n' + knowledgeSnippets.join('\n---\n');
    }

    const systemPrompt = buildSystemPrompt(augmented, true);
    const result = await callLLM([{ role: 'user', content: text }], systemPrompt);

    await trackAIUsage(business.id, null, 'telegram_webhook', result);

    await db('analytics_events').insert({
      business_id: business.id,
      event_type: 'customer_inquiry',
      event_data: JSON.stringify({ channel: 'telegram', chat_id: chat.id }),
    });

    return res.json({
      method: 'sendMessage',
      chat_id: chat.id,
      text: result.content,
    });
  } catch (err) {
    console.error('Telegram webhook error:', err);
    return res.sendStatus(200);
  }
});

// ── POST /api/integrations/whatsapp/webhook ───────
// Real incoming WhatsApp Cloud API Webhook
router.get('/whatsapp/webhook', (req, res) => {
  // Webhook challenge verification for WhatsApp Meta developer platform
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];

  if (mode === 'subscribe') {
    return res.status(200).send(challenge);
  }
  return res.sendStatus(400);
});

router.post('/whatsapp/webhook', async (req, res) => {
  try {
    const body = req.body;
    const businessId = req.query.business_id;

    let businessQuery = db('businesses');
    if (businessId) businessQuery = businessQuery.where({ id: businessId });
    const business = await businessQuery.first();

    if (!business) return res.sendStatus(200);

    const message = body?.entry?.[0]?.changes?.[0]?.value?.messages?.[0];
    if (!message || message.type !== 'text') {
      return res.sendStatus(200);
    }

    const fromPhone = message.from;
    const text = message.text?.body;

    // Register customer
    let customer = await db('customers')
      .where({ business_id: business.id, phone: fromPhone })
      .first();

    if (!customer) {
      const [newCust] = await db('customers').insert({
        business_id: business.id,
        name: `WhatsApp ${fromPhone.slice(-4)}`,
        phone: fromPhone,
      }).returning('*');
      customer = newCust;
    }

    // Capture lead
    await db('leads').insert({
      business_id: business.id,
      customer_id: customer.id,
      name: customer.name,
      phone: fromPhone,
      status: 'new',
      source: 'whatsapp',
      interest: text ? text.substring(0, 160) : 'WhatsApp message',
    });

    return res.sendStatus(200);
  } catch (err) {
    console.error('WhatsApp webhook error:', err);
    return res.sendStatus(200);
  }
});

module.exports = router;
