/**
 * Tells Telegram where the platform's bot (TELEGRAM_BOT_TOKEN) sends its
 * messages. Run it once after setting the token. Vercel runs it with --deploy.
 */
if (process.argv.includes('--deploy') && process.env.VERCEL_ENV !== 'production') {
  console.log('A test deployment: the bot stays with the real site.');
} else {
  await import('../src/server/env.js');
  const { default: config } = await import('../src/server/config.js');
  const { canConnect, refreshShopBots, registerPlatformBot } = await import('../src/server/services/telegram.js');
  const { default: db } = await import('../src/server/db/connection.js');
  if (!config.telegramBotToken) {
    console.log('TELEGRAM_BOT_TOKEN is not set, so sellers cannot use a shared bot.');
  } else {
    const { ok, code, username, secretary, canMakeBots } = await registerPlatformBot();
    if (ok) {
      console.log(`✅ @${username} sends its messages to ${config.publicUrl}.`);
      if (!secretary) console.warn('⚠️  Telegram did not switch it on by itself: turn on Secretary Mode for this bot in @BotFather. Until then no seller can add it to their account.');
      if (!canMakeBots) console.warn('⚠️  Telegram did not switch it on by itself: turn on Bot Management Mode for this bot in @BotFather. Until then it cannot make bots for shops.');
    } else if (code === 401 || code === 404) {
      console.error('❌ Telegram does not accept TELEGRAM_BOT_TOKEN. Copy it again from @BotFather.');
      process.exitCode = 1;
    } else {
      // Telegram keeps the address from before, so this need not stop a deployment.
      console.warn(code === 'settings' ? '⚠️  The bot needs CHANNEL_WEBHOOK_SECRET and a public address.' : '⚠️  Telegram did not answer. Run this again: npm run bot:connect');
    }
  }
  if (canConnect()) {
    const { count, failed } = await refreshShopBots();
    if (count) console.log(`${failed ? '⚠️ ' : '✅'} ${count - failed} of ${count} bots of shops are up to date.`);
  }
  await db.destroy();
}
