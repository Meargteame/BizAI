/**
 * BizAI — Channel Integrations & Webhooks
 * Handles Telegram, WhatsApp, and Multi-channel message simulation
 */
const express = require('express');
const db = require('../db/connection');
const { buildBusinessContext, searchKnowledge, buildSystemPrompt, isAIEnabled, generate, unavailableNotice, loadHistory } = require('../services/ai');
const { authenticate, resolveBusiness } = require('../middleware/auth');
const config = require('../config');
const { isUuid } = require('../lib/tenant');
const webhookAuth = require('../lib/webhookAuth');
const { findOrCreateContact, findOrCreateConversation, findBusinessByConnection } = require('../lib/channels');
const { telegramVisitor } = require('../lib/visitor');
const budget = require('../services/aiBudget');

const router = express.Router();

// ── GET /api/integrations/status ──────────────────
router.get('/status', authenticate, resolveBusiness, async (req, res) => {
  try {
    const business = await db('businesses').where({ id: req.businessId }).first();
    const baseUrl = `${req.protocol}://${req.get('host')}`;
    // "Connected" means a verified message has actually arrived on the channel.
    const whatsappLinked = !!(await db('channel_connections').where({ business_id: business.id, channel: 'whatsapp' }).first('id'));
    const seen = await db('webhook_events').where({ business_id: business.id }).distinct('channel').pluck('channel');

    return res.json({
      success: true,
      data: {
        ai: { enabled: isAIEnabled(), model: config.llmModel, daily_budget: await budget.status(business.id) },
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
          enabled: !!(config.whatsappAppSecret && config.whatsappVerifyToken) && whatsappLinked,
          connected: whatsappLinked && seen.includes('whatsapp'),
          webhook_url: `${baseUrl}/api/integrations/whatsapp/webhook`, // one address for every business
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
    const llmResult = await generate({
      businessId: business.id, userId: req.userId, type: `${channel}_simulation`,
      messages: [{ role: 'user', content: message.trim() }], systemPrompt,
    });

    const answered = llmResult.status === 'ok';
    const reply = answered ? llmResult.content : unavailableNotice(business, message);
    await db('messages').insert({
      conversation_id: conv.id,
      role: answered ? 'assistant' : 'system',
      content: reply,
    });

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

/** Telegram refuses longer messages, and the customer would get nothing. */
const TELEGRAM_MAX_LENGTH = 4096;

function fitTelegram(text) {
  if (text.length <= TELEGRAM_MAX_LENGTH) return text;
  return `${text.slice(0, TELEGRAM_MAX_LENGTH - 1).replace(/[\uD800-\uDBFF]$/, '')}…`;
}

/** What the customer wrote. Text sent with a photo or file is its caption. */
function telegramText(message) {
  if (typeof message?.text === 'string') return message.text;
  if (typeof message?.caption === 'string' && message.caption) return `[Attachment] ${message.caption}`;
  return null;
}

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
  const text = telegramText(update.message);
  if (text === null || !update.message.chat) {
    return res.sendStatus(200); // authentic, but nothing written
  }
  const senderId = update.message.from?.id;
  if (!Number.isSafeInteger(senderId)) return res.sendStatus(200); // no identifiable person

  let claim = null;
  let exchange = null;
  try {
    const { chat, from } = update.message;
    const business = await db('businesses').where({ id: businessId }).first();
    if (!business) return res.sendStatus(401);

    const event = { channel: 'telegram', scope: business.id, eventId: update.update_id, businessId: business.id };
    const state = await webhookAuth.claimEvent(event);
    if (state !== 'claimed') return res.sendStatus(state === 'done' ? 200 : 503);
    claim = event;

    // Telegram sends this when someone opens the bot. It is not a question, so
    // it needs no AI answer and must not become the topic of the conversation.
    if (/^\/start(@\w+)?(\s|$)/.test(text)) {
      await webhookAuth.completeEvent(event);
      return res.json({
        method: 'sendMessage',
        chat_id: chat.id,
        text: `Welcome to ${business.name}! Write your question here.\n\nእንኳን ወደ ${business.name} በደህና መጡ! ጥያቄዎን እዚህ ይጻፉ።`,
      });
    }

    const senderName = [from?.first_name, from?.last_name].filter(Boolean).join(' ') || from?.username || 'Telegram Contact';

    const { customerId, leadId } = await findOrCreateContact({
      businessId: business.id,
      channel: 'telegram',
      externalId: String(senderId),
      name: senderName,
      notes: from.username ? `Telegram handle: @${from.username}` : null,
      interest: text.substring(0, 160),
      captureLead: business.ai_can_capture_leads,
    });
    const conversationId = await findOrCreateConversation({
      businessId: business.id,
      channel: 'telegram',
      chatId: String(chat.id),
      customerId,
      leadId,
      title: text.substring(0, 80),
    });

    // Both messages carry the update ID, so an attempt that was cut short can
    // be removed and redone without leaving copies.
    exchange = { conversation_id: conversationId, external_id: String(update.update_id) };
    await db('messages').where(exchange).del();
    const history = await loadHistory(conversationId, 16);
    await db('messages').insert({ ...exchange, role: 'user', content: text });
    await db('conversations').where({ id: conversationId, business_id: business.id }).update({ updated_at: new Date() });

    // Build context & reply
    const businessContext = await buildBusinessContext(business.id);
    const knowledgeSnippets = await searchKnowledge(business.id, text);
    let augmented = businessContext;
    if (knowledgeSnippets.length > 0) {
      augmented += '\n\nRelevant Knowledge:\n' + knowledgeSnippets.join('\n---\n');
    }

    const systemPrompt = buildSystemPrompt(augmented, true);
    const result = await generate({
      businessId: business.id, visitor: telegramVisitor(senderId, business.id), type: 'telegram_webhook',
      messages: [...history, { role: 'user', content: text }], systemPrompt,
    });

    // Store exactly what is sent. A notice is "system", never an AI answer.
    const answered = result.status === 'ok';
    const reply = fitTelegram(answered ? result.content : unavailableNotice(business, text));
    await db('messages').insert({ ...exchange, role: answered ? 'assistant' : 'system', content: reply });

    await db('analytics_events').insert({
      business_id: business.id,
      event_type: 'customer_inquiry',
      event_data: JSON.stringify({ channel: 'telegram', chat_id: chat.id, conversation_id: conversationId }),
    });
    await webhookAuth.completeEvent(event);

    return res.json({
      method: 'sendMessage',
      chat_id: chat.id,
      text: reply,
    });
  } catch (err) {
    console.error('Telegram webhook error:', err);
    // Telegram will send this message again; do not keep it twice.
    if (exchange) await db('messages').where(exchange).del().catch(() => {});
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
  let busy = false;
  try {
    // One request can carry messages for several numbers.
    const changes = (Array.isArray(req.body?.entry) ? req.body.entry : []).flatMap((e) => e?.changes || []);
    for (const change of changes) {
      const value = change?.value;
      if (!Array.isArray(value?.messages)) continue; // delivery receipts and similar

      // Only the signed body says which number was messaged. The URL is not
      // signed, so nothing in it may choose the business.
      const businessId = await findBusinessByConnection('whatsapp', value.metadata?.phone_number_id);
      if (!businessId) {
        console.warn('WhatsApp message ignored: its number is not linked to a business');
        continue;
      }

      for (const message of value.messages) {
        if (message?.type !== 'text' || !message.id || typeof message.from !== 'string') continue;

        const event = { channel: 'whatsapp', scope: 'global', eventId: message.id, businessId };
        const state = await webhookAuth.claimEvent(event);
        if (state === 'busy') busy = true;
        if (state !== 'claimed') continue;
        claim = event;
        const business = await db('businesses').where({ id: businessId }).first('ai_can_capture_leads');
        await findOrCreateContact({
          businessId,
          channel: 'whatsapp',
          externalId: message.from,
          name: `WhatsApp ${message.from.slice(-4)}`,
          phone: message.from,
          interest: message.text?.body?.substring(0, 160) || 'WhatsApp message',
          captureLead: business.ai_can_capture_leads,
        });
        await webhookAuth.completeEvent(event);
        claim = null;
      }
    }
    return res.sendStatus(busy ? 503 : 200);
  } catch (err) {
    console.error('WhatsApp webhook error:', err);
    if (claim) await webhookAuth.releaseEvent(claim).catch(() => {});
    return res.sendStatus(500); // Meta will retry
  }
});

module.exports = router;
