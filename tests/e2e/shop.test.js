/** Product pictures, channels and the shop inside Telegram, in a real browser on a phone-sized screen. */
import test from 'node:test';
import assert from 'node:assert';
import crypto from 'node:crypto';
import { startTestApp } from '../helpers/testApp.js';
import { launchBrowser } from '../helpers/browser.js';
import { SHOP_TEMPLATES } from '../../src/lib/shopTemplates.js';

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
  const openShop = async (initData, query = '') => {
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
    await page.goto(`${app.url}/shop/${slug}${query}`);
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

  await t.test('the seller adds pictures to a product, puts another first and removes them', async () => {
    const rows = () => app.db('product_images').where({ business_id }).orderBy('sort_order');
    const addresses = async () => (await rows()).map((row) => `/api/public/images/${row.id}`);
    const cover = async () => (await app.db('products').where({ id: shoes.id }).first()).image_url;
    const edit = () => seller.clickSelector('[aria-label="Edit Leather shoes"]');
    const closed = () => seller.waitFor('!document.querySelector("dialog")', 'the form to close');
    const chosen = (count) => seller.waitFor(`document.querySelectorAll("dialog img.bz-thumb").length === ${count}`, `${count} pictures in the form`);
    await seller.goto(`${app.url}/products`);
    await edit();
    await seller.waitFor('!!document.querySelector("dialog input[type=file]")', 'the picture field');
    // Two photos at once, drawn in the browser
    await seller.evaluate(`Promise.all(['#a33', '#36a'].map((color) => new Promise((done) => {
      const canvas = Object.assign(document.createElement('canvas'), { width: 1600, height: 1200 });
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = color;
      ctx.fillRect(100, 100, 800, 800);
      canvas.toBlob((blob) => done(new File([blob], 'shoes.png', { type: 'image/png' })));
    }))).then((made) => {
      const files = new DataTransfer();
      made.forEach((file) => files.items.add(file));
      const input = document.querySelector('dialog input[type=file]');
      input.files = files.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    })`);
    await chosen(2);
    await fitsTheScreen(seller);
    await seller.evaluate('document.querySelector(".bz-pictures").scrollIntoView({ block: "center" }); true');
    await seller.screenshot('product-pictures');
    await seller.click('Save changes');
    await closed();
    await seller.waitFor('document.querySelector(".bz-table img.bz-thumb")?.naturalWidth === 1000', 'the thumbnail');
    const added = await addresses();
    assert.strictEqual(added.length, 2);
    assert.strictEqual(await cover(), added[0]);

    const page = await openShop('');
    await page.click('Leather shoes');
    await page.waitFor('document.querySelectorAll(".sh-dots button").length === 2', 'a dot for each picture');
    await page.clickSelector('[aria-label="Picture 2"]');
    await page.waitFor('document.querySelector(".sh-dots button:last-child").getAttribute("aria-pressed") === "true"', 'the second picture');
    await page.waitFor('[...document.querySelectorAll(".sh-slides img")].filter((i) => i.naturalWidth).length === 2', 'both pictures');
    await fitsTheScreen(page);
    await page.screenshot('product-gallery');

    await edit();
    await chosen(2);
    await seller.clickSelector('[aria-label="Put picture 2 first"]');
    await seller.click('Save changes');
    await closed();
    assert.deepStrictEqual(await addresses(), [added[1], added[0]]);
    assert.strictEqual(await cover(), added[1]);

    await edit();
    await chosen(2);
    await seller.clickSelector('[aria-label="Remove picture 1"]');
    await chosen(1);
    await seller.clickSelector('[aria-label="Remove picture 1"]');
    await chosen(0);
    await seller.click('Save changes');
    await closed();
    await seller.waitFor('!document.querySelector(".bz-table img.bz-thumb")', 'the thumbnail to go');
    assert.strictEqual((await rows()).length, 0);
    assert.strictEqual(await cover(), null);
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
    await page.clickSelector('[aria-label="One more"]');
    await page.click('Add · 3,000 Birr');
    await page.click('See my order · 2');
    await page.waitForText('Send order');
    assert.ok(!(await page.hasText('Your name')), 'Telegram knows the name');
    await page.type('.sh-form input[type=tel]', '0911223344');
    await page.type('.sh-form input[autocomplete=street-address]', 'Bole, behind Edna Mall');
    await fitsTheScreen(page);
    await page.screenshot('checkout');
    await page.click('Send order');
    await page.waitFor('window.shopClosed === true', 'the shop to close');
    const order = await app.db('orders').where({ business_id }).first();
    assert.deepStrictEqual([order.number, order.status, order.customer_name, Number(order.total), order.address], [1, 'new', 'Hana', 3000, 'Bole, behind Edna Mall']);
  });

  await t.test('every shop design fits a phone and opens a product', async () => {
    const page = await openShop('', `?look=${SHOP_TEMPLATES[0].id}`);
    await page.cdp('Fetch.disable');
    for (const { id } of SHOP_TEMPLATES) {
      await page.goto(`${app.url}/shop/${slug}?look=${id}`);
      await page.waitFor(`document.querySelectorAll('.sht-${id} .sh-card').length === 2`, `the products in ${id}`);
      await fitsTheScreen(page);
      await page.clickSelector('.sh-card');
      await page.waitFor('!!document.querySelector("dialog[open]")', `the product in ${id}`);
    }
  });

  await t.test('the seller chooses a shop design, and customers see it', async () => {
    await seller.goto(`${app.url}/settings?tab=design`);
    await seller.waitFor('document.querySelectorAll("select.bz-select option").length === 3 && document.fonts.status === "loaded" && !!document.querySelector("iframe").contentDocument?.querySelector(".sh-card")', 'the settings with the preview'); // nothing moves any more
    await seller.click('Bakery');
    await seller.click('Use Bakery');
    await seller.waitForText('Bakery is in use');
    await fitsTheScreen(seller);
    assert.strictEqual((await app.db('businesses').where({ id: business_id }).first()).shop_template, 'bakery');
    const page = await openShop('');
    await page.waitFor('!!document.querySelector(".sht-bakery")', 'the chosen design');
    await app.db('businesses').where({ id: business_id }).update({ shop_template: 'pop' });
  });

  await t.test('the seller sets what the shop window says and shows', async () => {
    await app.db('businesses').where({ id: business_id }).update({ phone: '0911223344', location: 'Piassa' });
    await seller.goto(`${app.url}/settings?tab=design`);
    await seller.waitFor('document.querySelectorAll("select.bz-select option").length === 3 && document.fonts.status === "loaded" && !!document.querySelector("iframe").contentDocument?.querySelector(".sh-card")', 'the settings with the preview'); // nothing moves any more
    await seller.type('input[maxlength="160"]', 'Closed for Timkat, back on Thursday');
    await seller.evaluate(`(() => { const s = document.querySelector('select.bz-select'); s.value = [...s.options].find((o) => o.text.startsWith('Traditional')).value; s.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
    await seller.clickSelector('.bz-fieldset input[type=checkbox]'); // the phone number
    await seller.click('Save changes');
    await seller.waitForText('Saved');
    await fitsTheScreen(seller);
    await seller.screenshot('shop-settings');

    const page = await openShop('');
    await page.waitForText('Closed for Timkat, back on Thursday');
    await page.waitForText('Piassa');
    assert.ok(!(await page.hasText('0911223344')));
    assert.match(await page.evaluate('document.querySelector(".sh-card b").textContent'), /^Traditional/);
    await page.cdp('Fetch.disable');
    for (const { id } of SHOP_TEMPLATES) {
      await page.goto(`${app.url}/shop/${slug}?look=${id}`);
      await page.waitFor(`!!document.querySelector('.sht-${id} .sh-notice')`, `the message in ${id}`);
      await fitsTheScreen(page);
      await page.screenshot(`message-${id}`);
    }
    await app.db('businesses').where({ id: business_id }).update({ shop_notice: null, shop_first_product: null, shop_hidden: [], phone: null, location: null });
  });

  await t.test('the seller says how many there are, and the customer cannot take more', async () => {
    const cup = await owner('POST', '/products', { name: 'Clay cup', price: 100 });
    await seller.goto(`${app.url}/products`);
    await seller.clickSelector('[aria-label="Edit Clay cup"]');
    await seller.type('input[max="99999"]', '2');
    await seller.screenshot('stock-product');
    await seller.click('Save changes');
    await seller.waitForText('2 left');
    assert.strictEqual((await app.db('products').where({ id: cup.id }).first()).stock, 2);

    const page = await openShop('');
    await page.click('Clay cup');
    await page.waitForText('Only 2 left');
    await page.clickSelector('[aria-label="One more"]');
    assert.ok(await page.evaluate('document.querySelector("[aria-label=\'One more\']").disabled'));
    await page.screenshot('stock-sheet');
    await page.click('Add · 200 Birr');
    await page.click('Clay cup');
    await page.waitForText('all in your order already');
    assert.ok(!(await page.hasText('Add ·')));
    await page.evaluate('sessionStorage.clear(); true');

    await seller.clickSelector('[aria-label="Edit Clay cup"]');
    await seller.type('#new-options', 'Small, Large with handle');
    await seller.click('Add');
    await seller.type('[aria-label="How many of Small you have"]', '0');
    await seller.waitForText('Sold out');
    await fitsTheScreen(seller);
    await seller.screenshot('stock-sizes');
    await seller.click('Save changes');
    await seller.waitFor('!document.querySelector("#new-options")', 'the saved product');
    const sizes = await app.db('product_options').where({ product_id: cup.id }).orderBy('sort_order').select('stock', 'is_available');
    assert.deepStrictEqual(sizes, [{ stock: 0, is_available: false }, { stock: null, is_available: true }]);
    await owner('DELETE', `/products/${cup.id}`);
  });

  await t.test('the seller sets delivery prices, and the total includes them', async () => {
    await seller.goto(`${app.url}/settings`);
    await seller.waitForText('Your shop page');
    await seller.waitFor('document.fonts.status === "loaded"', 'the fonts'); // nothing moves any more
    await seller.click('Add an area');
    await seller.type('[aria-label="Area 1"]', 'Bole');
    await seller.type('[aria-label="Price for area 1"]', '150');
    await fitsTheScreen(seller);
    await seller.screenshot('delivery-settings');
    await seller.type('textarea[placeholder^="e.g. You can return"]', 'Return it within 7 days.');
    await seller.click('Save changes');
    await seller.waitForText('Saved');
    assert.deepStrictEqual((await app.db('businesses').where({ id: business_id }).first()).delivery_areas, [{ name: 'Bole', price: 150 }]);

    const page = await openShop('');
    await page.click('Leather shoes');
    await page.click('Add · 1,500 Birr');
    await page.click('See my order · 1');
    await page.waitForText('Total, without delivery');
    await page.waitForText('Return it within 7 days.');
    await page.evaluate(`(() => { const s = document.querySelector('.sh-field select'); s.value = 'Bole'; s.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
    await page.waitForText('Delivery to Bole: 150 Birr');
    await page.waitForText('1,650 Birr');
    await fitsTheScreen(page);
    await page.screenshot('delivery-checkout');
    await page.evaluate('sessionStorage.clear(); true');
    await app.db('businesses').where({ id: business_id }).update({ delivery_areas: '[]', return_info: null });
  });

  await t.test('the seller confirms the order', async () => {
    await seller.goto(`${app.url}/dashboard`);
    await seller.waitForText('1 new order');
    await seller.waitForText('t.me/shop_bot'); // all is loaded, so nothing moves any more
    await seller.click('See orders');
    await seller.waitForPath('/orders');
    await seller.click('#1');
    await seller.waitForText('Bole, behind Edna Mall');
    await fitsTheScreen(seller);
    await seller.screenshot('order');
    await seller.click('Confirm order');
    await seller.waitForText('Mark as paid');
    assert.strictEqual((await app.db('orders').where({ business_id }).first()).status, 'confirmed');
    await seller.goto(`${app.url}/dashboard`);
    await seller.waitForText('1 confirmed order');
    assert.ok(await seller.hasText('3,000 Birr'));
  });

  await t.test('outside Telegram an order goes on in the chat page, and is found again later', async () => {
    const page = await openShop('');
    await page.click('Leather shoes');
    await page.waitFor('!!document.querySelector("dialog a")', 'the link to the chat');
    assert.strictEqual(await page.evaluate('document.querySelector("dialog a").getAttribute("href")'), `/shop/${slug}?chat=1&product=${shoes.id}`);
    await page.click('Add · 1,500 Birr');
    await page.reload(); // the basket survives it
    await page.click('See my order · 1');
    await page.type('.sh-form input[autocomplete=name]', 'Sara');
    await page.type('.sh-form input[type=tel]', '0922334455');
    await page.click('Send order');
    await page.waitForPath(`/shop/${slug}`);
    await page.waitForText('We have your order #2'); // in the chat, over the products
    await page.screenshot('chat-over-shop');
    await page.type('.ct-input textarea', 'half a question');
    await page.clickSelector('[aria-label="Back to the shop"]');
    await page.waitFor('document.querySelector(".sh-chat").hidden && location.search === ""', 'the products again');
    assert.strictEqual(await page.evaluate('document.documentElement.style.overflow'), '');
    await page.click('Chat with us');
    await page.waitFor('!document.querySelector(".sh-chat").hidden', 'the chat again');
    assert.strictEqual(await page.evaluate('document.querySelector(".ct-input textarea").value'), 'half a question');

    await page.evaluate('sessionStorage.clear(); true'); // as in a new tab
    await page.goto('about:blank');
    await page.goto(`${app.url}/c/${slug}`);
    await page.waitForText('We have your order #2');
    assert.strictEqual(await page.evaluate('location.pathname + location.search'), `/shop/${slug}?chat=1`, 'the old address of the chat still works');
  });
});
