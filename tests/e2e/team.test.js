/** An owner invites a helper, who sends a photo. Also switching the AI off, paying, and the page about all shops. */
import test from 'node:test';
import assert from 'node:assert';
import { startTestApp, aiReply } from '../helpers/testApp.js';
import { launchBrowser } from '../helpers/browser.js';

test('Helpers, photos and plans in a browser', async (t) => {
  const app = await startTestApp({ realServer: true, env: {
    LLM_API_KEY: 'k', LLM_MODEL: 'test-model', PLAN_PRICE_BIRR: '500', PLAN_PAYMENT_INFO: 'telebirr 0911000000', ADMIN_EMAILS: 'boss@example.com',
  } });
  let browser;
  t.after(async () => { await browser?.close(); await app.close(); });
  app.ai.handler = () => aiReply('Hello!');
  const shop = await app.createOwner('shop');
  const { id, slug } = shop.business;
  await app.db('businesses').where({ id }).update({ onboarding_completed: true });
  const { id: userId } = await app.db('users').where({ email: shop.email }).first('id');
  await app.db('user_identities').insert({ user_id: userId, provider: 'google', subject: '1', label: 'boss@example.com' });
  browser = await launchBrowser();
  const customer = await browser.newPage();
  const owner = await browser.newPage();
  const helper = await browser.newPage();

  await t.test('the owner makes a link, and a helper registers with it', async () => {
    await owner.goto(`${app.url}/login`);
    await owner.type('input[name=email]', shop.email);
    await owner.type('input[name=password]', shop.password);
    await owner.click('Sign in');
    await owner.waitForPath('/dashboard');
    await owner.goto(`${app.url}/settings?tab=team`);
    await owner.click('Invite a helper');
    await owner.waitForText('/join?code=');
    const code = (await owner.evaluate('document.querySelector(".bz-copyline code").textContent')).split('code=')[1];
    await helper.goto(`${app.url}/join?code=${code}`);
    await helper.waitForText('Help at shop shop');
    await helper.click('Create an account');
    await helper.waitForPath('/register');
    await helper.type('input[name=name]', 'Yonas');
    await helper.type('input[name=email]', 'yonas@example.com');
    await helper.type('input[name=password]', 'Password123!');
    await helper.clickSelector('button[type=submit]');
    await helper.waitForPath('/join');
    await helper.waitForText('Signed in as yonas@example.com');
    await helper.clickSelector('button.au-submit');
    await helper.waitForPath('/dashboard');
    await helper.waitForText('Conversations');
    await helper.clickSelector('.bz-tour .bz-btn--ghost'); // a new person is shown around
    await helper.waitFor('!document.querySelector(".bz-tour")', 'the tour to close');
    assert.ok(!await helper.evaluate('!!document.querySelector("nav a[href=\'/integrations\'], nav a[href=\'/admin\']")'));
  });

  await t.test('the helper sends a photo, and the customer sees it', async () => {
    await customer.goto(`${app.url}/c/${slug}`);
    await customer.type('textarea', 'Do you have it in red?');
    await customer.clickSelector('button[aria-label=Send]');
    await customer.waitForText('Hello!');
    await helper.goto(`${app.url}/conversations`);
    await helper.waitForText('Do you have it in red?');
    await helper.waitFor('!!document.querySelector(".bz-thread-foot input[type=file]")', 'the photo field');
    await helper.evaluate(`new Promise((done) => {
      const canvas = document.createElement('canvas');
      canvas.width = 1400; canvas.height = 700;
      canvas.toBlob((blob) => {
        const files = new DataTransfer();
        files.items.add(new File([blob], 'red.png', { type: 'image/png' }));
        const input = document.querySelector('.bz-thread-foot input[type=file]');
        input.files = files.files;
        input.dispatchEvent(new Event('change', { bubbles: true }));
        done(true);
      });
    })`);
    await helper.waitFor('!!document.querySelector(".bz-reply-photo img")', 'the chosen photo');
    await helper.type('textarea[aria-label=Reply]', 'This one');
    await helper.click('Send reply');
    await helper.waitFor('document.querySelector(".bz-msg-image")?.naturalWidth === 1000', 'the photo in the thread');
    await customer.waitFor('document.querySelector(".ct-bubble img")?.naturalWidth === 1000', 'the photo on the chat page');
    assert.ok(await customer.hasText('This one'));
    assert.ok(!await customer.hasText('[Photo]'));
  });

  await t.test('the owner turns the AI off and on', async () => {
    const save = async () => { await owner.evaluate('[...document.querySelectorAll(".bz-checkbox-row")].find((e) => e.innerText.includes("The AI answers my customers")).click()'); await owner.click('Save changes'); await owner.waitForText('Saved'); await owner.waitFor('!document.querySelector(".bz-success-box")', 'the note to go'); };
    await owner.goto(`${app.url}/settings`);
    await owner.waitForText('The AI answers my customers');
    await save();
    await owner.waitForText('The AI is off.');
    assert.strictEqual((await app.db('businesses').where({ id }).first()).ai_enabled, false);
    await save();
    await owner.waitFor('!document.body.innerText.includes("The AI is off.")', 'the notice to go');
  });

  await t.test('a payment is reported, checked and counted', async () => {
    await app.db('businesses').where({ id }).update({ trial_ends_at: new Date(Date.now() - 10 * 86400000) });
    await owner.goto(`${app.url}/dashboard`);
    await owner.waitForText('Your free trial has ended');
    await owner.click('See my plan');
    await owner.waitForText('telebirr 0911000000');
    await owner.type('input[placeholder^="e.g. CFT"]', 'FT99');
    await owner.click('I have paid');
    await owner.waitForText('We are checking your payment');
    await owner.goto(`${app.url}/admin`);
    await owner.waitForText('Sellumi Admin');
    assert.ok(!await owner.hasText('AI Co-Pilot'), 'the admin has its own menu');
    await owner.click('Payments');
    await owner.waitForText('says it has paid 500 Birr');
    await owner.click('It is there');
    await owner.waitFor('!document.body.innerText.includes("says it has paid")', 'the payment to go');
    await owner.goto(`${app.url}/settings?tab=plan`);
    await owner.waitForText('Received');
    assert.ok(!await owner.hasText('has ended'));
  });

  await t.test('a seller writes to us from the help page', async () => {
    await helper.goto(`${app.url}/help`);
    await helper.type('textarea', 'How do I print orders?');
    await helper.click('Send');
    await helper.waitForText('We have your message');
    await helper.goto(`${app.url}/admin`);
    await helper.waitForText('There is no such page');
    await owner.goto(`${app.url}/admin?view=messages`);
    await owner.waitForText('How do I print orders?');
  });
});
