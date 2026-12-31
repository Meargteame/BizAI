/** Product pictures, channels and the shop inside Telegram, in a real browser on a phone-sized screen. */
import test from 'node:test';
import assert from 'node:assert';
import crypto from 'node:crypto';
import { startTestApp } from '../helpers/testApp.js';
import { launchBrowser } from '../helpers/browser.js';

const TOKEN = `888000:${'s'.repeat(35)}`;
const WIDTH = 380;

/** What Telegram signs when it opens a shop from the bot. */
function signedInitData() {
  const fields = { auth_date: String(Math.floor(Date.now() / 1000)), query_id: 'a', user: JSON.stringify({ id: 9, first_name: 'Hana' }) };
  const text = Object.keys(fields).sort().map((k) => `${k}=${fields[k]}`).join('\n');
  const key = crypto.createHmac('sha256', 'WebAppData').update(TOKEN).digest();
  return new URLSearchParams({ ...fields, hash: crypto.createHmac('sha256', key).update(text).digest('hex') }).toString();
}

/** Stands in for telegram.org's script. The page is inside Telegram when `initData` is not empty. */
const telegramScript = (initData) => `window.Telegram = { WebApp: {
  initData: ${JSON.stringify(initData)}, ready() {}, expand() {}, close() { window.shopClosed = true; },
  BackButton: { onClick() {}, offClick() {}, show() {}, hide() {} },
} };`;

test('Pictures, channels and the Telegram shop in a browser', async (t) => {
  const app = await startTestApp({ realServer: true, env: { PUBLIC_URL: 'https://bizai.example' } });
  let browser;
  t.after(async () => {
    await browser?.close();
    await app.close();
  });
  app.telegram.handler = ({ method }) => ({ ok: true, result: method === 'getMe' ? { id: 888000, username: 'shop_bot' } : { message_id: 1 } });

  const shop = await app.createOwner('shop');
  const { id: business_id, slug } = shop.business;
  const owner = async (method, route, body) => {
    const res = await app.request(method, `/api${route}`, { token: shop.token, body });
    assert.ok(res.status < 300, res.text);
    return res.body.data;
  };
  await owner('POST', '/integrations/telegram/connection', { token: TOKEN });
  const shoes = await owner('POST', '/products', { name: 'Leather shoes', price: 1500, category: 'Shoes', description: 'Made in Addis Ababa' });
  await owner('POST', '/products', { name: 'Traditional hand-woven dress with embroidery', category: 'Clothes' });

  // The helper keeps its connection to itself, and only that connection hears
  // about paused requests.
  let connection;
  const RealWebSocket = globalThis.WebSocket;
  globalThis.WebSocket = class extends RealWebSocket {
    constructor(...args) { super(...args); connection = this; }
  };
  try { browser = await launchBrowser(); } finally { globalThis.WebSocket = RealWebSocket; }

  const newPhone = async () => {
    const page = await browser.newPage();
    await page.cdp('Emulation.setDeviceMetricsOverride', { width: WIDTH, height: 800, deviceScaleFactor: 1, mobile: true });
    return page;
  };

  /** A customer's phone. The test browser has no internet, so the test answers for telegram.org. */
  const openShop = async (initData) => {
    const page = await newPhone();
    let requestId = 1e9; // far from the numbers the helper uses
    const answer = ({ data }) => {
      const { method, params, sessionId } = JSON.parse(data);
      if (method !== 'Fetch.requestPaused' || !params.request.url.includes('telegram-web-app.js')) return;
      connection.removeEventListener('message', answer);
      connection.send(JSON.stringify({ id: requestId++, sessionId, method: 'Fetch.fulfillRequest', params: {
        requestId: params.requestId, responseCode: 200,
        responseHeaders: [{ name: 'Content-Type', value: 'text/javascript' }],
        body: Buffer.from(telegramScript(initData)).toString('base64'),
      } }));
    };
    connection.addEventListener('message', answer);
    await page.cdp('Fetch.enable', { patterns: [{ urlPattern: 'https://telegram.org/*' }] });
    await page.goto(`${app.url}/shop/${slug}`);
    await page.waitForText('Leather shoes');
    await page.waitFor('!!window.Telegram', 'Telegram\'s script');
    return page;
  };

  const fitsTheScreen = async (page) => {
    const width = await page.evaluate('document.documentElement.scrollWidth');
    assert.ok(width <= WIDTH, `the page is ${width}px wide`);
  };

  const seller = await newPhone();
  await t.test('the seller signs in', async () => {
    await seller.goto(`${app.url}/login`);
    await seller.type('input[name=email]', shop.email);
    await seller.type('input[name=password]', shop.password);
    await seller.click('Sign in');
    await seller.waitForPath('/dashboard');
  });

  await t.test('the seller adds a picture to a product and removes it again', async () => {
    const pictures = () => app.db('product_images').where({ business_id });
    const edit = () => seller.clickSelector('[aria-label="Edit Leather shoes"]');
    const closed = () => seller.waitFor('!document.querySelector("dialog")', 'the form to close');
    await seller.goto(`${app.url}/products`);
    await edit();
    await seller.waitFor('!!document.querySelector("dialog input[type=file]")', 'the picture field');
    await seller.evaluate(`new Promise((done) => {
      const canvas = document.createElement('canvas');
      canvas.width = 1600;
      canvas.height = 1200;
      canvas.getContext('2d').fillRect(100, 100, 800, 800);
      canvas.toBlob((blob) => {
        const files = new DataTransfer();
        files.items.add(new File([blob], 'shoes.png', { type: 'image/png' }));
        const input = document.querySelector('dialog input[type=file]');
        input.files = files.files;
        input.dispatchEvent(new Event('change', { bubbles: true }));
        done(true);
      });
    })`);
    await seller.waitFor('!!document.querySelector("dialog img.bz-thumb")', 'the chosen picture');
    await seller.click('Save changes');
    await closed();
    await seller.waitFor('document.querySelector(".bz-table img.bz-thumb")?.naturalWidth === 1000', 'the thumbnail');
    assert.strictEqual((await pictures()).length, 1);
    assert.match((await app.db('products').where({ id: shoes.id }).first()).image_url, /^\/api\/public\/images\//);
    await fitsTheScreen(seller);
    await seller.screenshot('products');

    await edit();
    await seller.click('Remove');
    await seller.click('Save changes');
    await closed();
    await seller.waitFor('!document.querySelector(".bz-table img.bz-thumb")', 'the thumbnail to go');
    assert.strictEqual((await pictures()).length, 0);
    assert.strictEqual((await app.db('products').where({ id: shoes.id }).first()).image_url, null);
  });

  await t.test('the seller allows a waiting channel', async () => {
    await app.db('telegram_channels').insert({ business_id, bot_id: '888000', chat_id: '-1001', title: 'Abeba Fashion', added_by: '999', added_by_name: 'Sara' });
    await seller.goto(`${app.url}/integrations`);
    await seller.waitForText('A channel waits for your OK');
    await fitsTheScreen(seller);
    await seller.clickSelector('#channel button');
    await seller.waitForText('Added by Sara');
    await fitsTheScreen(seller);
    await seller.click('Allow');
    await seller.waitForText('Connected: Abeba Fashion');
    assert.ok(!(await seller.hasText('@null')), 'no bot is shown as "@null"');
    assert.ok((await app.db('telegram_channels').first()).approved_at);
    await seller.screenshot('channel');
  });

  await t.test('a customer looks through the shop and orders inside Telegram', async () => {
    const page = await openShop(signedInitData());
    const names = () => page.evaluate('[...document.querySelectorAll(".sh-card b")].map((b) => b.textContent).sort()');
    assert.deepStrictEqual(await names(), ['Leather shoes', 'Traditional hand-woven dress with embroidery']);
    assert.ok(await page.hasText('Ask for the price'));
    await fitsTheScreen(page);
    await page.screenshot('shop');

    await page.type('input[type=search]', 'leather');
    await page.waitFor('document.querySelectorAll(".sh-card").length === 1', 'the search result');
    await page.setValue('input[type=search]', 'nothing like this');
    await page.waitForText('Nothing matches your search.');
    await page.setValue('input[type=search]', '');

    await page.click('Leather shoes');
    await page.waitForText('Made in Addis Ababa');
    await fitsTheScreen(page);
    await page.screenshot('product');
    await page.click('Order');
    await page.waitFor('window.shopClosed === true', 'the shop to close');
    const conversation = await app.db('conversations').where({ business_id, external_chat_id: '9' }).first();
    assert.match(conversation.handoff_reason, /order: Leather shoes/);
  });

  await t.test('outside Telegram the shop leads to the chat page', async () => {
    const page = await openShop('');
    await page.click('Leather shoes');
    await page.waitForText('Chat with the shop');
    assert.strictEqual(await page.evaluate('document.querySelector("dialog a").getAttribute("href")'), `/c/${slug}`);
    await page.click('Chat with the shop');
    await page.waitForPath(`/c/${slug}`);
  });
});
