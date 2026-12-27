const test = require('node:test');
const assert = require('node:assert');
const app = require('../src/index');
const db = require('../src/db/connection');

// Helper to make requests against Express app
function makeServer() {
  return new Promise((resolve) => {
    const server = app.listen(0, () => {
      const port = server.address().port;
      resolve({
        server,
        url: `http://localhost:${port}`,
        close: () => new Promise(r => server.close(r)),
      });
    });
  });
}

test('BizAI Backend End-to-End Suite', async (t) => {
  const { server, url, close } = await makeServer();
  let token = '';

  t.after(async () => {
    await close();
    await db.destroy();
  });

  await t.test('Health check endpoint returns 200', async () => {
    const res = await fetch(`${url}/api/health`);
    assert.strictEqual(res.status, 200);
    const data = await res.json();
    assert.strictEqual(data.status, 'healthy');
  });

  await t.test('Login with demo user', async () => {
    const res = await fetch(`${url}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'demo@bizai.et', password: 'Password123!' }),
    });
    assert.strictEqual(res.status, 200);
    const data = await res.json();
    assert.strictEqual(data.success, true);
    assert.ok(data.data.token);
    token = data.data.token;
  });

  await t.test('Fetch business profile', async () => {
    const res = await fetch(`${url}/api/business`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.strictEqual(res.status, 200);
    const data = await res.json();
    assert.strictEqual(data.data.slug, 'lucy-coffee');
  });

  await t.test('Fetch products catalog', async () => {
    const res = await fetch(`${url}/api/products`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.strictEqual(res.status, 200);
    const data = await res.json();
    assert.ok(data.data.length >= 5);
  });

  await t.test('Fetch leads list', async () => {
    const res = await fetch(`${url}/api/leads`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.strictEqual(res.status, 200);
    const data = await res.json();
    assert.ok(data.data.length >= 3);
  });

  await t.test('Fetch public business catalog and FAQs', async () => {
    const res = await fetch(`${url}/api/public/business/lucy-coffee`);
    assert.strictEqual(res.status, 200);
    const data = await res.json();
    assert.strictEqual(data.data.business.name, 'Lucy Specialty Coffee & Roastery');
    assert.ok(data.data.products.length >= 5);
    assert.ok(data.data.faqs.length >= 4);
  });

  await t.test('Public chat with AI assistant (price inquiry)', async () => {
    const res = await fetch(`${url}/api/public/chat/lucy-coffee`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: 'What is the price of Yirgacheffe coffee?',
        customer_name: 'Sara K',
        customer_phone: '+251 911 333 444',
      }),
    });
    assert.strictEqual(res.status, 200);
    const data = await res.json();
    assert.strictEqual(data.success, true);
    assert.ok(data.data.reply.length > 0);
  });

  await t.test('Book public appointment', async () => {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 2);
    const dateStr = tomorrow.toISOString().split('T')[0];

    const res = await fetch(`${url}/api/public/appointments/lucy-coffee`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        customer_name: 'Solomon T',
        customer_phone: '+251 922 888 777',
        service_name: 'Coffee Cupping Session',
        date: dateStr,
        start_time: '11:00',
      }),
    });
    assert.strictEqual(res.status, 201);
    const data = await res.json();
    assert.strictEqual(data.success, true);
    assert.strictEqual(data.data.appointment.customer_name, 'Solomon T');
  });

  await t.test('Owner AI Assistant chat', async () => {
    const res = await fetch(`${url}/api/ai/chat`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        message: 'Can you show me the business summary and leads?',
      }),
    });
    assert.strictEqual(res.status, 200);
    const data = await res.json();
    assert.strictEqual(data.success, true);
    assert.ok(data.data.message);
  });

  await t.test('Fetch integration channels status', async () => {
    const res = await fetch(`${url}/api/integrations/status`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.strictEqual(res.status, 200);
    const data = await res.json();
    assert.strictEqual(data.success, true);
    assert.ok(data.data.telegram.webhook_url);
    assert.ok(data.data.whatsapp.webhook_url);
  });

  await t.test('Simulate incoming Telegram customer inquiry', async () => {
    const res = await fetch(`${url}/api/integrations/simulate`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        channel: 'telegram',
        customer_handle: '@alex_telegram',
        message: 'Do you offer bulk delivery?',
      }),
    });
    assert.strictEqual(res.status, 200);
    const data = await res.json();
    assert.strictEqual(data.success, true);
    assert.strictEqual(data.data.channel, 'telegram');
    assert.ok(data.data.reply.length > 0);
  });
});
