/** The three core journeys, in a real browser against the real server and a throwaway database. */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { startTestApp, aiReply, BACKEND } = require('../helpers/testApp');
const { launchBrowser } = require('../helpers/browser');

const FRONTEND = path.join(BACKEND, '..', 'frontend');

test('Core journeys in a browser', async (t) => {
  const dist = fs.mkdtempSync(path.join(os.tmpdir(), 'bizai-dist-'));
  t.after(() => fs.rmSync(dist, { recursive: true, force: true }));
  const build = spawnSync(process.execPath, [path.join(FRONTEND, 'node_modules', 'vite', 'bin', 'vite.js'), 'build', '--outDir', dist, '--emptyOutDir'],
    { cwd: FRONTEND, encoding: 'utf8', env: { ...process.env, NODE_ENV: 'production' }, timeout: 60000 });
  assert.strictEqual(build.status, 0, build.stderr);

  const app = await startTestApp({ env: { FRONTEND_DIST: dist, LLM_API_KEY: 'test-key', LLM_MODEL: 'test-model' } });
  let browser;
  t.after(async () => {
    await browser?.close(); // first, so no page is still loading when the database goes
    await app.close();
  });
  app.ai.handler = () => aiReply('A haircut is 300 ETB.');
  browser = await launchBrowser();

  const email = 'first.last@gmail.com';
  const password = 'Password123!';
  const signIn = async (page, pw = password) => {
    await page.type('input[name=email]', email);
    await page.type('input[name=password]', pw);
    await page.click('Sign in');
  };

  await t.test('new owner registers and completes onboarding', async () => {
    const page = await browser.newPage();
    await page.goto(`${app.url}/register`);
    await page.type('input[name=name]', 'Abeba Tesfaye');
    await page.type('input[name=email]', email);
    for (const css of await page.waitFor('[...document.querySelectorAll("input[type=password]")].map((e) => `input[name=${e.name}]`)', 'password fields')) {
      await page.type(css, password);
    }
    await page.clickSelector('button[type=submit]');
    await page.waitForPath('/onboarding');
    await page.type('input[placeholder^="e.g. Addis Coffee"]', 'Abeba Salon');
    await page.clickSelector('button[type=submit]');
    await page.waitForText('Skip');

    // Leaving half-way and coming back must resume, not fail with "already have a business".
    await page.goto(`${app.url}/onboarding`);
    await page.click('Skip');
    await page.type('input[placeholder="e.g. Latte Coffee"]', 'Haircut');
    await page.clickSelector('button[type=submit]');
    await page.waitForPath('/dashboard');
    assert.ok(await page.hasText('Abeba Salon'));
  });

  await t.test('returning owner signs in and lands on the dashboard', async () => {
    const page = await browser.newPage();
    await page.goto(`${app.url}/login`);
    await signIn(page, 'wrong-password');
    await page.waitForText('Invalid email or password');
    assert.strictEqual(await page.path(), '/login');

    await signIn(page);
    await page.waitForPath('/dashboard');
    await page.waitForText('Welcome back, Abeba');
    await page.reload();
    await page.waitForText('Welcome back, Abeba');
    await page.goto(`${app.url}/onboarding`);
    await page.waitForPath('/dashboard');
  });

  const { slug } = await app.db('businesses').first('slug');
  await app.db('businesses').update({ ai_can_create_appointments: true });

  await t.test('customer chats and leaves contact details, and the owner sees both', async () => {
    const page = await browser.newPage();
    await page.goto(`${app.url}/c/${slug}`);
    for (const message of ['How much is a haircut?', 'Can I come today?']) {
      await page.type('textarea', message);
      await page.clickSelector('.bz-chat-input-area button');
      await page.waitFor(`document.querySelectorAll('.bz-message--user').length === ${message.startsWith('How') ? 1 : 2} && !document.querySelector('.bz-chat-typing')`, 'reply');
    }
    await page.waitForText('Leave your contact info'); // appears without the customer asking

    await page.type('input[placeholder="Your name"]', 'Hana Bekele');
    await page.click('Send details');
    await page.waitForText('Please add a phone number or an email');
    await page.type('input[placeholder="Phone number"]', '+251911223344');
    await page.click('Send details');
    await page.waitForText('Thank you, Hana Bekele');

    const owner = await browser.newPage();
    await owner.goto(`${app.url}/login`);
    await signIn(owner);
    await owner.waitForPath('/dashboard');
    await owner.click('Leads');
    await owner.waitForText('Hana Bekele');
    assert.ok(await owner.hasText('+251911223344'));
    await owner.click('Conversations');
    await owner.waitForText('Hana Bekele');
  });

  await t.test('a Telegram chat appears in the owner\'s inbox', async () => {
    const { telegramSecretFor } = require('../../src/lib/webhookAuth'); // only after startTestApp()
    const { id } = await app.db('businesses').first('id');
    const res = await app.request('POST', `/api/integrations/telegram/webhook?business_id=${id}`, {
      headers: { 'X-Telegram-Bot-Api-Secret-Token': telegramSecretFor(id) },
      body: { update_id: 1, message: { chat: { id: 7 }, from: { id: 7, first_name: 'Meron' }, text: 'Do you cut long hair?' } },
    });
    assert.strictEqual(res.body.method, 'sendMessage');

    const owner = await browser.newPage();
    await owner.goto(`${app.url}/login`);
    await signIn(owner);
    await owner.waitForPath('/dashboard');
    await owner.click('Conversations');
    await owner.click('Telegram');
    await owner.waitForText('Meron');
    await owner.clickSelector('tbody tr');
    await owner.waitFor('document.querySelector(".bz-modal")?.innerText.includes("A haircut is 300 ETB.")', 'the reply in the conversation');
    assert.ok(await owner.hasText('Do you cut long hair?'));
  });

  await t.test('when the AI fails, the customer gets an honest notice and a way to leave details', async () => {
    app.ai.handler = () => new Response('{}', { status: 500 });
    const page = await browser.newPage();
    await page.goto(`${app.url}/c/${slug}`);
    await page.type('textarea', 'Do you have parking?');
    await page.clickSelector('.bz-chat-input-area button');
    await page.waitForText("can't answer automatically right now");
    await page.waitForText('Leave your contact info');
    app.ai.handler = () => aiReply('ok');
  });

  await t.test('customer requests a booking, and the owner sees the right day and time', async () => {
    const page = await browser.newPage();
    await page.goto(`${app.url}/c/${slug}`);
    await page.click('Book appointment');
    await page.type('input[placeholder="Your name"]', 'Dawit Alemu');
    await page.type('input[placeholder="Phone number"]', '+251922334455');
    await page.type('input[placeholder="Service / purpose"]', 'Haircut');
    await page.setValue('input[type=date]', '2020-01-01');
    await page.setValue('input[type=time]', '15:30');
    await page.click('Request booking');
    await page.waitForText('Please choose a time in the future');
    await page.setValue('input[type=date]', '2099-03-05');
    await page.click('Request booking');
    await page.waitForText('Your booking request was sent');

    const owner = await browser.newPage();
    await owner.goto(`${app.url}/login`);
    await signIn(owner);
    await owner.waitForPath('/dashboard');
    await owner.click('Appointments');
    await owner.waitForText('Dawit Alemu');
    assert.ok(await owner.hasText('2099-03-05'));
    assert.ok(await owner.hasText('15:30'));

    // Editing must keep the date and time that were booked.
    await owner.clickSelector('tbody button');
    await owner.waitFor('document.querySelector(".bz-modal input[type=time]")?.value === "15:30"', 'time in the edit form');
    assert.strictEqual(await owner.evaluate('document.querySelector(".bz-modal input[type=date]").value'), '2099-03-05');
    await owner.click('Save changes');
    await owner.waitFor('!document.querySelector(".bz-modal")', 'dialog to close');
    const saved = await app.db('appointments').first('date', 'start_time');
    assert.deepStrictEqual({ ...saved }, { date: '2099-03-05', start_time: '15:30:00' });
  });
});
