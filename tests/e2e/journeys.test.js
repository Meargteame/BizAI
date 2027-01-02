/** The three core journeys, in a real browser against the real server and a throwaway database. */
import test from 'node:test';
import assert from 'node:assert';
import { startTestApp, aiReply, aiAsks } from '../helpers/testApp.js';
import { launchBrowser } from '../helpers/browser.js';
import { startMailbox } from '../helpers/mailbox.js';

test('Core journeys in a browser', async (t) => {
  const mailbox = await startMailbox();
  t.after(() => mailbox.close());
  const app = await startTestApp({ realServer: true, env: { SMTP_URL: mailbox.url, MAIL_FROM: 'Sellumi <hello@bizai.example>', LLM_API_KEY: 'test-key', LLM_MODEL: 'test-model', PUBLIC_URL: 'https://bizai.example', ANSWER_DELAY_MS: '150' } });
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

  // The dashboard lists recent chats too, so wait for something only the inbox has.
  const openInbox = async (page) => {
    await page.click('Conversations');
    await page.waitForPath('/conversations');
    await page.waitForText('All · ');
  };

  await t.test('new owner registers and completes onboarding', async () => {
    const page = await browser.newPage();
    await page.goto(app.url); // visitors start on the landing page
    await page.click('Sign Up');
    await page.waitForPath('/register');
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
    await page.waitForText('Delivery and payment');
    await page.type('.ob-step textarea, form textarea', 'We come to you in Bole for 100 Birr');
    await page.clickSelector('button[type=submit]');
    await page.type('.au-combo input', 'Haircut');
    await page.clickSelector('button[type=submit]');
    await page.waitForText('Your shop is ready');
    assert.strictEqual((await app.db('businesses').first('delivery_info')).delivery_info, 'We come to you in Bole for 100 Birr');
    assert.strictEqual((await app.db('products').where({ name: 'Haircut' }).first()).price, null, 'no price is not a price of 0');
    await page.click('Edit');
    await page.type('#username', 'Abeba');
    await page.click('Save');
    await page.waitForText('/shop/abeba');
    assert.ok(await app.db('businesses').where({ slug: 'abeba' }).first());
    await page.click('Go to dashboard');
    await page.waitForPath('/dashboard');

    // A new owner is shown around, once
    await page.waitForText('A quick look around');
    await page.clickSelector('.bz-tour .bz-btn--primary');
    await page.waitForText('1 of 10');
    await page.screenshot('tour');
    await page.clickSelector('.bz-tour .bz-btn--ghost');
    await page.waitFor('!document.querySelector(".bz-tour")', 'the tour to close');
    await page.reload();
    await page.waitForText('Main menu');
    assert.strictEqual(await page.evaluate('!!document.querySelector(".bz-tour")'), false);
    await page.waitForText('Abeba Salon');
  });

  await t.test('details typed before the page has come to life are not lost', async () => {
    const page = await browser.newPage();
    await page.cdp('Emulation.setCPUThrottlingRate', { rate: 20 }); // a slow phone
    // Types as soon as the box exists, which is before React runs.
    await page.cdp('Page.addScriptToEvaluateOnNewDocument', { source: `new MutationObserver((_, o) => {
      const box = document.querySelector('input[name=email]');
      if (!box) return;
      o.disconnect();
      box.value = 'early@example.com';
      window.lockedAtFirst = document.querySelector('button[type=submit]')?.disabled ?? true;
    }).observe(document, { childList: true, subtree: true })` });
    await page.goto(`${app.url}/login`);
    await page.waitFor("document.querySelector('button[type=submit]') && !document.querySelector('button[type=submit]').disabled", 'the page to come to life', 30000);
    assert.strictEqual(await page.evaluate('window.lockedAtFirst'), true, 'a form sent too early would put the password in the address');
    await page.type('input[name=password]', 'whatever-123'); // draws the form again with what the page remembers
    assert.strictEqual(await page.evaluate("document.querySelector('input[name=email]').value"), 'early@example.com');
    await page.click('Sign in');
    await page.waitForText('Invalid email or password');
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
    const { id: business_id } = await app.db('businesses').first('id');
    await app.db('products').insert({ business_id, name: 'Haircut', price: 300 }); // what the AI says below
    const page = await browser.newPage();
    await page.goto(`${app.url}/c/${slug}`);
    for (const message of ['How much is a haircut?', 'Can I come today?']) {
      await page.type('textarea', message);
      await page.clickSelector('.ct-input button');
      await page.waitFor(`document.querySelectorAll('.ct-msg--user').length === ${message.startsWith('How') ? 1 : 2} && !document.querySelector('.ct-typing')`, 'reply');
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
    await owner.waitForText('+251911223344'); // the name alone also appears on the dashboard
    assert.ok(await owner.hasText('Hana Bekele'));
    await openInbox(owner);
    await owner.waitForText('Hana Bekele');

    // What is saved about her, as a file for her
    await owner.click('Hana Bekele');
    await owner.waitFor('!!document.querySelector("[aria-label^=Download]")', 'the download button');
    await owner.evaluate('HTMLAnchorElement.prototype.click = function () { window.saved = this.download; }; true');
    await owner.clickSelector('[aria-label^=Download]');
    await owner.waitFor('window.saved === "Hana Bekele.txt"', 'the file');
  });

  await t.test('a Telegram chat appears in the owner\'s inbox', async () => {
    const { telegramSecretFor } = await import('#server/lib/webhookAuth.js'); // only after startTestApp()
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
    await openInbox(owner);
    await owner.click('Telegram');
    await owner.waitForText('Meron');
    await owner.clickSelector('.bz-inbox-item');
    await owner.waitFor('document.querySelector(".bz-thread")?.innerText.includes("A haircut is 300 ETB.")', 'the reply in the conversation');
    assert.ok(await owner.hasText('Do you cut long hair?'));
  });

  await t.test('the owner takes over a chat, and the customer sees the reply', async () => {
    const customer = await browser.newPage();
    await customer.goto(`${app.url}/c/${slug}`);
    await customer.type('textarea', 'Can you do a wedding on Sunday?');
    await customer.clickSelector('.ct-input button');
    await customer.waitForText('A haircut is 300 ETB.');

    const owner = await browser.newPage();
    await owner.goto(`${app.url}/login`);
    await signIn(owner);
    await owner.waitForPath('/dashboard');
    await openInbox(owner);
    await owner.waitForText('Can you do a wedding on Sunday?');
    await owner.clickSelector('.bz-inbox-item');
    await owner.type('.bz-thread textarea', 'Yes, we can. This is Abeba.');
    await owner.click('Send reply');
    await owner.waitForText('The AI is paused here until');
    await owner.screenshot('inbox');

    await customer.waitFor('document.body.innerText.includes("Yes, we can. This is Abeba.")', 'the reply on the chat page', 20000);
    const calls = app.ai.calls.length;
    await customer.type('textarea', 'Great, thank you!');
    await customer.clickSelector('.ct-input button');
    await customer.waitForText('Their reply will appear here.');
    await customer.screenshot('customer');
    assert.strictEqual(app.ai.calls.length, calls, 'the AI stays quiet');

    await customer.reload();
    await customer.waitForText('Great, thank you!');
    assert.ok(await customer.hasText('Yes, we can. This is Abeba.'));

    await owner.waitForText('Great, thank you!');
    app.ai.handler = () => aiReply('You are welcome!');
    await owner.click('Let AI answer');
    await owner.waitForText('The AI answers here.');
    await owner.waitForText('You are welcome!');
    await customer.waitFor('document.body.innerText.includes("You are welcome!")', 'the late answer on the chat page', 20000);
    app.ai.handler = () => aiReply('A haircut is 300 ETB.');
  });

  await t.test('the owner pastes a price list, corrects it and saves it', async () => {
    const owner = await browser.newPage();
    await owner.goto(`${app.url}/login`);
    await signIn(owner);
    await owner.waitForPath('/dashboard');
    await owner.click('Products');
    await owner.click('Paste a list');
    await owner.type('.bz-modal textarea', 'Beard trim - 150\nማኒኪዩር 250 ብር\nBraids 800-1200 birr');
    await owner.click('Find products');
    await owner.waitForText('Found 3 products');
    await owner.waitForText('More than one price: 800, 1,200');
    await owner.type('input[aria-label="Price of Braids in ETB"]', '900');
    await owner.click('Save 3 products');
    await owner.waitForText('3 products added.');
    const saved = await app.db('products').whereIn('name', ['Beard trim', 'ማኒኪዩር', 'Braids']).orderBy('price');
    assert.deepStrictEqual(saved.map((p) => Number(p.price)), [150, 250, 900]);
  });

  await t.test('the owner connects a Telegram bot', async () => {
    app.telegram.handler = ({ method }) => ({ ok: true, result: method === 'getMe' ? { id: 123456, username: 'abeba_salon_bot' } : true });
    const owner = await browser.newPage();
    await owner.goto(`${app.url}/login`);
    await signIn(owner);
    await owner.waitForPath('/dashboard');
    await owner.click('Integrations');
    await owner.clickSelector('#bot button');
    await owner.type('input[aria-label="Bot token"]', 'wrong');
    await owner.click('Connect bot');
    await owner.waitForText('does not look like a bot token');
    await owner.type('input[aria-label="Bot token"]', `123456:${'k'.repeat(35)}`);
    await owner.click('Connect bot');
    await owner.waitForText('@abeba_salon_bot');
    await owner.screenshot('integrations');
    assert.ok(!(await owner.evaluate('document.querySelector("input[aria-label=\\"Bot token\\"]")')));
    await owner.goto(`${app.url}/dashboard`);
    await owner.waitForText('Alerts are off');
    await owner.screenshot('alerts-off');
  });

  await t.test('a customer writes to the owner personally, and the owner sends the draft', async () => {
    const { telegramSecretFor } = await import('#server/lib/webhookAuth.js');
    const { id } = await app.db('businesses').first('id');
    let updateId = 100;
    const fromTelegram = async (body) => {
      const res = await app.request('POST', `/api/integrations/telegram/webhook?business_id=${id}&bot_id=123456`, {
        headers: { 'X-Telegram-Bot-Api-Secret-Token': telegramSecretFor(id, '123456') }, body: { update_id: updateId++, ...body },
      });
      assert.strictEqual(res.status, 200, res.text);
    };
    const write = (text) => fromTelegram({ business_message: {
      message_id: updateId, business_connection_id: 'conn-1', date: 1, chat: { id: 70, type: 'private' }, from: { id: 70, first_name: 'Liya' }, text,
    } });
    const personal = () => app.telegram.calls.filter((c) => c.params.business_connection_id === 'conn-1' && c.method === 'sendMessage').map((c) => c.params.text);
    app.telegram.handler = ({ method }) => ({ ok: true, result: method === 'getMe' ? { id: 123456, username: 'abeba_salon_bot' } : { message_id: 1 } });

    await fromTelegram({ business_connection: { id: 'conn-1', user: { id: 500, first_name: 'Abeba', username: 'abeba_t' }, user_chat_id: 500, date: 1, rights: { can_reply: true }, is_enabled: true } });
    const owner = await browser.newPage();
    await owner.goto(`${app.url}/login`);
    await signIn(owner);
    await owner.waitForPath('/dashboard');
    await owner.click('Integrations');
    await owner.waitForText('An account waits for your OK');
    await owner.clickSelector('#account button');
    await owner.clickSelector('.bz-linked input[type=checkbox]');
    await owner.click('Allow');
    await owner.waitForText('Connected: @abeba_t');
    await owner.clickSelector('dialog [aria-label=Close]');
    assert.strictEqual(await owner.evaluate('document.activeElement.closest("li")?.id'), 'account', 'the keyboard goes on where it was');

    await write('Hello Abeba, how much is a haircut?');
    await openInbox(owner);
    await owner.waitForText('Draft ready');
    await owner.click('Liya');
    await owner.waitForText('Draft by the AI. Not sent yet.');
    assert.deepStrictEqual(personal(), [], 'nothing goes out by itself');
    await owner.screenshot('draft');
    await owner.click('Send draft');
    await owner.waitFor("!document.body.innerText.includes('Draft by the AI')", 'the draft to go away');
    assert.deepStrictEqual(personal(), ['A haircut is 300 ETB.']);

    await write('And can you come to my house?');
    await owner.waitForText('Draft by the AI. Not sent yet.');
    await owner.click('Edit');
    await owner.waitFor("document.querySelector('.bz-thread textarea').value === 'A haircut is 300 ETB.'", 'the draft in the reply box');
    await owner.type('.bz-thread textarea', ' At home it is 500.');
    await owner.click('Send reply');
    await owner.waitForText('At home it is 500.');
    assert.match(personal().at(-1), /At home it is 500\./);
  });

  await t.test('the AI calls the owner when a customer wants a person', async () => {
    app.ai.handler = ({ body }) => (body.contents.at(-1).parts[0].functionResponse
      ? aiReply('I told the shop. They will answer you here.')
      : aiAsks(['request_handoff', { reason: 'Wants to book six people' }]));
    const customer = await browser.newPage();
    await customer.goto(`${app.url}/c/${slug}`);
    await customer.type('textarea', 'We are six people. Can I talk to someone?');
    await customer.clickSelector('.ct-input button');
    await customer.waitForText('I told the shop.');
    app.ai.handler = () => aiReply('A haircut is 300 ETB.');

    const owner = await browser.newPage();
    await owner.goto(`${app.url}/login`);
    await signIn(owner);
    await owner.waitForPath('/dashboard');
    await openInbox(owner);
    await owner.click('Needs you');
    await owner.waitForText('This customer needs you: Wants to book six people');
    await owner.click('Done');
    await owner.waitFor("!document.body.innerText.includes('This customer needs you')", 'the request to be marked as done');
  });

  await t.test('when the AI fails, the customer gets an honest notice and a way to leave details', async () => {
    app.ai.handler = () => new Response('{}', { status: 500 });
    const page = await browser.newPage();
    await page.goto(`${app.url}/c/${slug}`);
    await page.type('textarea', 'Do you have parking?');
    await page.clickSelector('.ct-input button');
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
    await page.waitForText('will confirm it here');

    const owner = await browser.newPage();
    await owner.goto(`${app.url}/login`);
    await signIn(owner);
    await owner.waitForPath('/dashboard');
    await owner.click('Appointments');
    await owner.waitForPath('/appointments');
    await owner.waitForText('5 Mar 2099');
    assert.ok(await owner.hasText('5 Mar 2099'));
    assert.ok(await owner.hasText('15:30'));

    // Editing must keep the date and time that were booked.
    await owner.click('Confirm');
    await page.waitForText('Your appointment is confirmed');
    await owner.clickSelector('[aria-label="Edit appointment with Dawit Alemu"]');
    await owner.waitFor('document.querySelector(".bz-modal input[type=time]")?.value === "15:30"', 'time in the edit form');
    assert.strictEqual(await owner.evaluate('document.querySelector(".bz-modal input[type=date]").value'), '2099-03-05');
    await owner.click('Save changes');
    await owner.waitFor('!document.querySelector(".bz-modal")', 'dialog to close');
    const saved = await app.db('appointments').first('date', 'start_time');
    assert.deepStrictEqual({ ...saved }, { date: '2099-03-05', start_time: '15:30:00' });
  });

  await t.test('an owner who forgot the password sets a new one from the email', async () => {
    const page = await browser.newPage();
    await page.goto(`${app.url}/login`);
    await page.click('Forgot password?');
    await page.waitForPath('/forgot-password');
    await page.type('input[name=email]', email);
    await page.click('Send reset link');
    await page.waitForText('Check your email');
    const link = (await mailbox.next(1)).match(/https:\/\/bizai\.example(\/reset-password#[0-9a-f]{64})/)[1];

    await page.goto(app.url + link);
    await page.type('input[name=password]', 'BrandNew456!');
    await page.click('Change password');
    await page.waitForText('Your password was changed');
    await signIn(page, 'BrandNew456!');
    await page.waitForPath('/dashboard');

    // An expired session in the browser must not send the owner away from the link.
    const later = await browser.newPage();
    await later.goto(`${app.url}/login`);
    await later.waitForText('Welcome back');
    await later.evaluate('localStorage.setItem("bizai_token", "expired")');
    await later.goto(app.url + link);
    await later.type('input[name=password]', 'Another789!');
    await later.click('Change password');
    await later.waitForText('This link was already used');
  });
});
