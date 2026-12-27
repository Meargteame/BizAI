const request = require('supertest');
const app = require('../src/index');
const db = require('../src/db/connection');

describe('BizAI Express API Integration Tests', () => {
  let authToken = '';
  let businessId = '';

  beforeAll(async () => {
    // Authenticate with seeded demo user
    const res = await request(app)
      .post('/api/auth/login')
      .send({
        email: 'demo@bizai.et',
        password: 'Password123!',
      });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    authToken = res.body.data.token;

    // Get current business
    const bizRes = await request(app)
      .get('/api/business')
      .set('Authorization', `Bearer ${authToken}`);

    expect(bizRes.status).toBe(200);
    expect(bizRes.body.data.slug).toBe('lucy-coffee');
    businessId = bizRes.body.data.id;
  });

  afterAll(async () => {
    await db.destroy();
  });

  test('GET /api/health should return healthy status', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('healthy');
  });

  test('GET /api/products should list seeded products', async () => {
    const res = await request(app)
      .get('/api/products')
      .set('Authorization', `Bearer ${authToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.length).toBeGreaterThanOrEqual(5);
  });

  test('GET /api/leads should list leads', async () => {
    const res = await request(app)
      .get('/api/leads')
      .set('Authorization', `Bearer ${authToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.length).toBeGreaterThanOrEqual(3);
  });

  test('GET /api/appointments should list appointments', async () => {
    const res = await request(app)
      .get('/api/appointments')
      .set('Authorization', `Bearer ${authToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.length).toBeGreaterThanOrEqual(1);
  });

  test('GET /api/public/business/lucy-coffee should return public profile and catalog', async () => {
    const res = await request(app).get('/api/public/business/lucy-coffee');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.business.name).toBe('Lucy Specialty Coffee & Roastery');
    expect(res.body.data.products.length).toBeGreaterThanOrEqual(5);
  });

  test('POST /api/public/chat/lucy-coffee should respond to price inquiry', async () => {
    const res = await request(app)
      .post('/api/public/chat/lucy-coffee')
      .send({
        message: 'How much is the Yirgacheffe coffee?',
        customer_name: 'Test Customer',
        customer_phone: '+251 912 345 678',
      });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.reply).toBeDefined();
    expect(res.body.data.conversation_id).toBeDefined();
  });

  test('POST /api/ai/chat should respond to owner assistant inquiry', async () => {
    const res = await request(app)
      .post('/api/ai/chat')
      .set('Authorization', `Bearer ${authToken}`)
      .send({
        message: 'How many leads do we have today?',
      });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.message).toBeDefined();
  });

  test('POST /api/public/appointments/lucy-coffee should book an appointment', async () => {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 2);
    const dateStr = tomorrow.toISOString().split('T')[0];

    const res = await request(app)
      .post('/api/public/appointments/lucy-coffee')
      .send({
        customer_name: 'Tsegaye Gebre',
        customer_phone: '+251 911 888 999',
        service_name: 'Coffee Cupping Session',
        date: dateStr,
        start_time: '15:00',
      });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.appointment.customer_name).toBe('Tsegaye Gebre');
  });
});
