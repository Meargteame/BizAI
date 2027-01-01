import db from '#server/db/connection.js';
import config from '#server/config.js';
import { member } from '#server/auth.js';
import { ok, route } from '#server/http.js';
import { isAIEnabled } from '#server/services/ai.js';
import * as telegram from '#server/services/telegram.js';
import { listAccounts } from '#server/services/telegramAccounts.js';
import { listChannels } from '#server/services/telegramChannels.js';
import * as whatsapp from '#server/services/whatsapp.js';
import * as webhookAuth from '#server/lib/webhookAuth.js';
import * as budget from '#server/services/aiBudget.js';

export const GET = route(member, async (req) => {
  const business = await db('businesses').where({ id: req.businessId }).first();
  const baseUrl = config.publicUrl || `${req.headers.get('x-forwarded-proto')?.split(',')[0] || 'http'}://${req.headers.get('host')}`;
  const bot = await telegram.getConnection(business.id);
  const shared = await telegram.getPlatformBot();
  // For WhatsApp, "connected" means that a verified message has arrived.
  const number = await db('channel_connections').where({ business_id: business.id, channel: 'whatsapp' }).first('display_name');
  const whatsappLinked = !!number;
  const seen = await db('webhook_events').where({ business_id: business.id }).distinct('channel').pluck('channel');

  return ok({
    ai: { enabled: isAIEnabled(), answers: business.ai_enabled, model: config.llmModel, daily_budget: await budget.status(business.id) },
    web_widget: {
      enabled: true,
      portal_url: `${baseUrl}/shop/${business.slug}`,
      embed_code: `<script src="${baseUrl}/widget.js" data-business="${business.slug}"></script>`,
    },
    telegram: {
      enabled: webhookAuth.telegramWebhooksEnabled(),
      can_connect: telegram.canConnect(),
      shared_bot: shared?.username || null, // sellers connect their own account to it
      shared_bot_down: !shared && telegram.hasPlatformBot(), // Telegram does not answer
      can_make_bot: !!shared?.canMakeBots,
      connected: !!bot?.token,
      bot_username: bot?.username || null,
      needs_reconnect: !!bot && !bot.token, // the server's secret has changed
      webhook_url: `${baseUrl}/api/integrations/telegram/webhook?business_id=${business.id}`,
      alerts: !!business.owner_chat_id && !!await telegram.tokenFor(business.id, business.owner_bot_id),
      alerts_bot: (business.owner_bot_id === telegram.PLATFORM_BOT_ID ? shared?.username : bot?.username) || null,
      channels: await listChannels(business.id, [telegram.PLATFORM_BOT_ID, bot?.botId].filter(Boolean)),
      accounts: await listAccounts(business.id, [telegram.PLATFORM_BOT_ID, bot?.botId].filter(Boolean)),
    },
    whatsapp: {
      enabled: !!(config.whatsappAppSecret && config.whatsappVerifyToken) && whatsappLinked,
      linked: whatsappLinked,
      connected: whatsappLinked && seen.includes('whatsapp'),
      can_reply: whatsapp.canReply(),
      number: number?.display_name || null,
      contact: config.contactEmail || null, // who connects a number
      webhook_url: `${baseUrl}/api/integrations/whatsapp/webhook`, // one address for every business
    },
  });
}, 'Failed to fetch integration status');
