import test from 'node:test';
import assert from 'node:assert';
import { startTestApp, aiReply } from '../helpers/testApp.js';

test('Sellumi.ai Backend End-to-End Suite', async (t) => {
  const { url, close, ai } = await startTestApp({ env: { LLM_API_KEY: 'test-key', LLM_MODEL: 'test-model' } });
  ai.handler = () => aiReply('Test reply');
  let token = '';

  t.after(async () => {
    await close();
  });

  await t.test('Health check endpoint returns 200', async () => {
    const res = await fetch(`${url}/api/health`);
    assert.strictEqual(res.status, 200);
    const data = await res.json();
    assert.strictEqual(data.status, 'healthy');
  });

  await t.test('Sign up and create a shop', async () => {
    const post = (path, body) => fetch(`${url}/api/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
      body: JSON.stringify(body),
    });
    await post('auth/register', { name: 'Owner', email: 'owner@example.com', password: 'Password123!' });
    const res = await post('auth/login', { email: 'owner@example.com', password: 'Password123!' });
    assert.strictEqual(res.status, 200);
    token = (await res.json()).data.token;
    assert.strictEqual((await post('business', { name: 'Smoke Coffee' })).status, 201);
    assert.strictEqual((await post('products', { name: 'Coffee beans', price: 650 })).status, 201);
    assert.strictEqual((await post('faqs', { question: 'Do you deliver?', answer: 'Yes.' })).status, 201);
    assert.strictEqual((await post('leads', { name: 'Marta' })).status, 201);
    const bookings = await fetch(`${url}/api/business`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ ai_can_create_appointments: true }),
    });
    assert.strictEqual(bookings.status, 200);
  });

  await t.test('Fetch business profile', async () => {
    const res = await fetch(`${url}/api/business`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.strictEqual(res.status, 200);
    const data = await res.json();
    assert.strictEqual(data.data.slug, 'smoke-coffee');
  });

  await t.test('Fetch products catalog', async () => {
    const res = await fetch(`${url}/api/products`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.strictEqual(res.status, 200);
    const data = await res.json();
    assert.ok(data.data.length === 1);
  });

  await t.test('Fetch leads list', async () => {
    const res = await fetch(`${url}/api/leads`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.strictEqual(res.status, 200);
    const data = await res.json();
    assert.ok(data.data.length === 1);
  });

  await t.test('Fetch public business catalog and FAQs', async () => {
    const res = await fetch(`${url}/api/public/business/smoke-coffee`);
    assert.strictEqual(res.status, 200);
    const data = await res.json();
    assert.strictEqual(data.data.business.name, 'Smoke Coffee');
    assert.ok(data.data.products.length === 1);
    assert.ok(data.data.faqs.length === 1);
  });

  await t.test('Public chat with AI assistant (price inquiry)', async () => {
    const res = await fetch(`${url}/api/public/chat/smoke-coffee`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: 'What is the price of coffee beans?',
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

    const res = await fetch(`${url}/api/public/appointments/smoke-coffee`, {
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

});
