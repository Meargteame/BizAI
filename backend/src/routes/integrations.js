/**
 * BizAI — Channel Integrations & Webhooks
 * Handles Telegram, WhatsApp, and Multi-channel message simulation
 */
const express = require('express');
const db = require('../db/connection');
const { buildBusinessContext, searchKnowledge, buildSystemPrompt, isAIEnabled, callLLM, unavailableNotice, trackAIUsage } = require('../services/ai');
const { authenticate, resolveBusiness } = require('../middleware/auth');
const config = require('../config');
const { isUuid } = require('../lib/tenant');
const webhookAuth = require('../lib/webhookAuth');

const router = express.Router();

// ── GET /api/integrations/status ──────────────────
router.get('/status', authenticate, resolveBusiness, async (req, res) => {
  try {
    const business = await db('businesses').where({ id: req.businessId }).first();
    const baseUrl = `${req.protocol}://${req.get('host')}`;
    // "Connected" means a verified message has actually arrived on the channel.
    const seen = await db('webhook_events').where({ business_id: business.id }).distinct('channel').pluck('channel');

    return res.json({
      success: true,
      data: {
        ai: { enabled: isAIEnabled(), model: config.llmModel },
        web_widget: {
          enabled: true,
          portal_url: `${baseUrl}/c/${business.slug}`,
          embed_code: `<script src="${baseUrl}/widget.js" data-business="${business.slug}"></script>`,
        },
        telegram: {
          enabled: webhookAuth.telegramWebhooksEnabled(),
          connected: seen.includes('telegram'),
          webhook_url: `${baseUrl}/api/integrations/telegram/webhook?business_id=${business.id}`,
        },
        whatsapp: {
          enabled: !!(config.whatsappAppSecret && config.whatsappVerifyToken),
          connected: seen.includes('whatsapp'),
          webhook_url: `${baseUrl}/api/integrations/whatsapp/webhook?business_id=${business.id}`,
        },
      },
    });
  } catch (err) {
    console.error('Integrations status error:', err);
    return res.status(500).json({ success: false, error: 'Failed to fetch integration status' });
  }
});

// ── GET /api/integrations/telegram/webhook-secret ─
// The value the owner passes to Telegram's setWebhook as `secret_token`.
router.get('/telegram/webhook-secret', authenticate, resolveBusiness, (req, res) => {
  if (req.memberRole !== 'owner') {
    return res.status(403).json({ success: false, error: 'Only the business owner can view this' });
  }
  if (!webhookAuth.telegramWebhooksEnabled()) {
    return res.status(503).json({ success: false, error: 'Telegram webhooks are not configured on this server' });
  }
  res.set('Cache-Control', 'no-store');
  return res.json({ success: true, data: { secret_token: webhookAuth.telegramSecretFor(req.businessId) } });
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

    const answered = llmResult.status === 'ok';
    const reply = answered ? llmResult.content : unavailableNotice(business, message);
    await db('messages').insert({
      conversation_id: conv.id,
      role: answered ? 'assistant' : 'system',
      content: reply,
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
        reply,
        ai_status: llmResult.status,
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
  if (!webhookAuth.telegramWebhooksEnabled()) return res.sendStatus(503);

  // Authenticate before reading anything else from the request.
  const businessId = req.query.business_id;
  if (!isUuid(businessId) || !webhookAuth.verifyTelegram(req, businessId.toLowerCase())) {
    return res.sendStatus(401);
  }

  const update = req.body;
  if (!Number.isSafeInteger(update?.update_id)) return res.sendStatus(400);
  if (typeof update.message?.text !== 'string' || !update.message.chat) {
    return res.sendStatus(200); // authentic, but not a text message
  }

  let claim = null;
  try {
    const { chat, from, text } = update.message;
    const business = await db('businesses').where({ id: businessId }).first();
    if (!business) return res.sendStatus(401);

    const event = { channel: 'telegram', scope: business.id, eventId: update.update_id, businessId: business.id };
    if (!(await webhookAuth.claimEvent(event))) return res.sendStatus(200); // already handled
    claim = event;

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
      text: result.status === 'ok' ? result.content : unavailableNotice(business, text),
    });
  } catch (err) {
    console.error('Telegram webhook error:', err);
    if (claim) await webhookAuth.releaseEvent(claim).catch(() => {});
    return res.sendStatus(500); // Telegram will retry
  }
});

// ── POST /api/integrations/whatsapp/webhook ───────
// Real incoming WhatsApp Cloud API Webhook
router.get('/whatsapp/webhook', (req, res) => {
  // Webhook challenge verification for WhatsApp Meta developer platform
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];

  if (!config.whatsappVerifyToken) return res.sendStatus(503);
  if (mode === 'subscribe' && webhookAuth.safeEqual(token, config.whatsappVerifyToken)) {
    return res.status(200).type('text/plain').send(String(challenge ?? ''));
  }
  return res.sendStatus(403);
});

router.post('/whatsapp/webhook', async (req, res) => {
  if (!config.whatsappAppSecret) return res.sendStatus(503);
  if (!webhookAuth.verifyWhatsAppSignature(req)) return res.sendStatus(401);

  let claim = null;
  try {
    const body = req.body;
    const businessId = req.query.business_id;
    const business = isUuid(businessId) ? await db('businesses').where({ id: businessId }).first() : null;
    if (!business) return res.sendStatus(404);

    const message = body?.entry?.[0]?.changes?.[0]?.value?.messages?.[0];
    if (!message || message.type !== 'text' || !message.id || typeof message.from !== 'string') {
      return res.sendStatus(200);
    }

    const event = { channel: 'whatsapp', scope: 'global', eventId: message.id, businessId: business.id };
    if (!(await webhookAuth.claimEvent(event))) return res.sendStatus(200); // already handled
    claim = event;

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
    if (claim) await webhookAuth.releaseEvent(claim).catch(() => {});
    return res.sendStatus(500); // Meta will retry
  }
});

module.exports = router;
