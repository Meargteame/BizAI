const test = require('node:test');
const assert = require('node:assert');
const { startTestApp } = require('../helpers/testApp');

test('Dashboard numbers', async (t) => {
  const app = await startTestApp();
  t.after(() => app.close());
  const { request, db } = app;
  const { localDate, startOfDay } = require('../../src/lib/time');
  const owner = await app.createOwner('first');
  const other = await app.createOwner('second');
  const business_id = owner.business.id;
  const get = async (path, o = owner) => (await request('GET', `/api/analytics/${path}`, { token: o.token })).body.data;
  const daysAgo = (n, hours = 0) => new Date(startOfDay().getTime() + (hours - n * 24) * 60 * 60 * 1000);

  const chat = async (roles, { at = new Date(), is_public = true, channel = 'web_widget' } = {}) => {
    const [conv] = await db('conversations').insert({ business_id, channel, is_public }).returning('id');
    await db('messages').insert(roles.map((role, i) => ({
      conversation_id: conv.id, role, content: 'x', created_at: new Date(at.getTime() + i),
    })));
  };

  await t.test('only customers who wrote last or got a notice are waiting', async () => {
    await chat(['user', 'assistant']);
    await chat(['user', 'owner']);
    assert.strictEqual((await get('waiting')).waiting, 0);
    await chat(['user']);
    await chat(['user', 'system']);
    await chat(['user'], { is_public: false, channel: 'ai_assistant' }); // the owner's own chat
    assert.strictEqual((await get('waiting')).waiting, 2);
    assert.strictEqual((await get('waiting', other)).waiting, 0, 'other businesses see nothing');
    assert.strictEqual((await get('dashboard')).cards.conversations, 4, 'the owner\'s own chat is not counted');
  });

  await t.test('chats and leads are counted per local day, with quiet days as zero', async () => {
    await db('conversations').where({ business_id }).del();
    await chat(['user', 'assistant', 'user'], { at: daysAgo(2, 0.5) }); // 00:30 local time, still the day before in UTC
    await chat(['user'], { at: daysAgo(6) }); // the first moment of the range
    await chat(['user'], { at: daysAgo(7, 23.9) }); // just before it
    await db('leads').insert({ business_id, name: 'A', created_at: daysAgo(2, 1) });

    const week = await get('daily?days=7');
    assert.strictEqual(week.length, 7);
    assert.strictEqual(week.at(-1).date, localDate());
    assert.deepStrictEqual(week.map((d) => d.conversations), [1, 0, 0, 0, 1, 0, 0]);
    assert.deepStrictEqual(week.map((d) => d.leads), [0, 0, 0, 0, 1, 0, 0]);
    assert.strictEqual((await get('daily?days=30')).length, 30);
    assert.ok((await get('daily', other)).every((d) => d.conversations === 0 && d.leads === 0));
  });

  await t.test('cancelled, completed and past appointments are not upcoming', async () => {
    const date = (n) => localDate(daysAgo(-n, 12));
    await db('appointments').insert([
      { business_id, date: date(0), status: 'pending' },
      { business_id, date: date(3), status: 'confirmed' },
      { business_id, date: date(3), status: 'cancelled' },
      { business_id, date: date(0), status: 'completed' },
      { business_id, date: date(-1), status: 'confirmed' },
    ]);
    assert.strictEqual((await get('dashboard')).cards.appointments, 2);
  });
});
