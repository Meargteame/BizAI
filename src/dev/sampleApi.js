/** Answers API calls from memory in preview mode. See lib/preview.js. Changes last until a reload. */
import { AxiosError } from 'axios';
import { PREVIEW_SHOP, previewMode } from '@/lib/preview';
import { localDate } from '@/lib/format';

const ago = (minutes) => new Date(Date.now() - minutes * 60000).toISOString();
let nextId = 100;
const id = () => String(nextId++);

const day = (open, close, closed = false) => ({ open, close, closed });
let business = {
  id: '1', name: 'Lucy Coffee', slug: PREVIEW_SHOP, business_type: 'Café / Coffee Shop', currency: 'ETB',
  description: 'Freshly roasted Ethiopian coffee, with same-day delivery in Addis Ababa.',
  location: 'Bole, Addis Ababa', takes_orders: true,
  return_info: 'Unopened coffee can be returned within 7 days.',
  delivery_areas: [{ name: 'Bole', price: 150 }, { name: 'Kality', price: 250 }],
  delivery_info: 'We deliver in Addis Ababa for 150 Birr, usually the same day.', payment_info: 'Telebirr 0911 00 00 00 (Sara Kebede), or cash on delivery.', phone: '+251 911 000 000', email: 'hello@example.com', website: '',
  opening_hours: {
    monday: day('07:30', '20:30'), tuesday: day('07:30', '20:30'), wednesday: day('07:30', '20:30'), thursday: day('07:30', '20:30'),
    friday: day('07:30', '21:00'), saturday: day('08:30', '21:00'), sunday: day('09:00', '18:00', true),
  },
  ai_tone: 'friendly', ai_language_preference: 'auto', ai_can_capture_leads: true, ai_can_create_appointments: true, ai_draft_channels: ['telegram_business'], onboarding_completed: true,
  ai_enabled: true, weekly_report: true, shop_template: 'pop', shop_notice: null, shop_first_product: null, shop_hidden: [],
  plan: { problem: null, reason: null, contact: 'help@example.com', until: ago(-12 * 1440), is_trial: true, days_left: 12, has_billing: true },
};
if (previewMode === 'new') business = null;

const product = (name, category, price, description, is_available = true) => ({ id: id(), name, category, price, description, is_available, currency: 'ETB', image_url: null, pictures: [], options: [] });
const option = (name, price = null, is_available = true) => ({ id: id(), name, price, is_available });
const lead = (name, phone, interest, status, source, minutes) => ({ id: id(), name, phone, email: '', interest, status, source, created_at: ago(minutes) });
const appointment = (customer_name, customer_phone, service, offset, start_time, status) => ({ id: id(), customer_name, customer_phone, service, date: localDate(offset), start_time, status, notes: '', created_at: ago(300) });
const chat = (customer_name, channel, phone, lines) => {
  const messages = lines.map(([role, content, minutes]) => ({ id: id(), role, content, created_at: ago(minutes) }));
  return { id: id(), customer_name, title: customer_name, channel, customer: { name: customer_name, phone }, is_public: true, ai_enabled: true, ai_paused_until: null, created_at: messages[0].created_at, messages };
};

const data = {
  products: [
    product('Yirgacheffe, 1 kg', 'Coffee beans', '850.00', 'Light roast with floral notes'),
    product('Sidamo, 500 g', 'Coffee beans', '450.00', 'Medium roast'),
    product('Coffee tasting', 'Experiences', '600.00', 'One hour for two people'),
    product('Jebena set', 'Accessories', null, 'Clay pot and six cups'),
    product('Harar, 1 kg', 'Coffee beans', '920.00', 'Dark roast', false),
  ],
  leads: [
    lead('Hana Bekele', '+251 911 223 344', 'Coffee tasting for four people', 'new', 'web_widget', 25),
    lead('Abebe Girma', '+251 922 334 455', '5 kg of Yirgacheffe every month', 'contacted', 'telegram', 200),
    lead('Meron Tadesse', '+251 933 445 566', 'Jebena set as a wedding gift', 'converted', 'web_widget', 1700),
    lead('Dawit Alemu', '+251 944 556 677', 'Office coffee delivery', 'new', 'telegram', 3100),
  ],
  appointments: [
    appointment('Hana Bekele', '+251 911 223 344', 'Coffee tasting', 0, '19:00', 'pending'),
    appointment('Dawit Alemu', '+251 944 556 677', 'Office visit', 1, '10:00', 'confirmed'),
    appointment('Sara Kebede', '+251 955 667 788', 'Coffee tasting', 3, '14:30', 'pending'),
    appointment('Meron Tadesse', '+251 933 445 566', 'Pick up an order', -2, '11:00', 'completed'),
  ],
  faqs: [
    { id: id(), question: 'Do you deliver to Bole?', answer: 'Yes, on the same day.' },
    { id: id(), question: 'Can I pay with Telebirr?', answer: 'Yes, Telebirr and cash are both fine.' },
  ],
  conversations: [
    chat('Abebe Girma', 'telegram', '+251 922 334 455', [['user', 'Hello, are you open today?', 14], ['assistant', 'Yes, we are open until 20:30.', 13], ['user', 'Can I speak to the owner about a monthly order?', 6]]),
    chat('Hana Bekele', 'web_widget', '+251 911 223 344', [['user', 'Hello! How much is it?', 40], ['assistant', 'Hello! 1 kg of Yirgacheffe is 850 birr.', 39]]),
    chat('Dawit Alemu', 'web_widget', '+251 944 556 677', [['user', 'Do you deliver to offices?', 95], ['assistant', 'Yes, we deliver in Addis Ababa on the same day.', 94], ['owner', 'Hello Dawit, I can visit tomorrow at 10:00.', 80]]),
    chat('Sara Kebede', 'telegram', '+251 955 667 788', [['user', 'Is the tasting good for beginners?', 1500], ['assistant', 'Yes. It takes one hour and is for two people.', 1499]]),
  ],
};

data.products[0].options = [option('Whole beans'), option('Ground'), option('Green beans', '790.00', false)];

const order = (number, status, chatIndex, minutes, lines, more = {}) => {
  const conv = data.conversations[chatIndex];
  const items = lines.map(([name, quantity, price, choice = null]) => ({ id: id(), name, option: choice, quantity, price }));
  return {
    id: id(), number, status, conversation_id: conv.id, channel: conv.channel, customer_name: conv.customer_name, phone: conv.customer.phone, address: null, note: null, currency: 'ETB',
    delivery_fee: 0, paid_at: null, receipt: null, created_at: ago(minutes), items, total: items.reduce((sum, i) => sum + i.price * i.quantity, more.delivery_fee || 0), ...more,
  };
};
data.orders = [
  order(5, 'new', 1, 12, [['Yirgacheffe, 1 kg', 2, 850, 'Ground'], ['Sidamo, 500 g', 1, 450]], { address: 'Bole, behind Edna Mall', note: 'After 5 pm please' }),
  order(4, 'new', 0, 55, [['Coffee tasting', 1, 600]]),
  order(3, 'confirmed', 3, 300, [['Yirgacheffe, 1 kg', 1, 850, 'Whole beans']], { address: 'CMC, near the school', delivery_fee: 150 }),
  order(2, 'on_the_way', 2, 1500, [['Sidamo, 500 g', 6, 450]], { address: 'Kazanchis', paid_at: ago(1400) }),
  order(1, 'delivered', 0, 4400, [['Yirgacheffe, 1 kg', 5, 850, 'Ground']], { paid_at: ago(4000) }),
];

const draftFor = (conv, text, warnings = []) => Object.assign(conv, { drafts_only: true, ai_draft: text, ai_draft_for: conv.messages.at(-1).id, ai_draft_warnings: warnings });
data.conversations.unshift(draftFor(
  chat('Liya Tesfaye', 'telegram_business', '+251 966 778 899', [['user', 'Hello! Do you have Yirgacheffe?', 4], ['user', 'How much would 2 kg be?', 3]]),
  'Hello Liya! Yes, we have Yirgacheffe. 2 x 850 = 1700 birr.',
));
data.conversations.push(Object.assign(
  chat('Samuel Haile', 'telegram', null, [['user', 'I want 20 kg for a wedding. Can I talk to someone?', 160], ['assistant', 'I told the shop. They will answer you here.', 159]]),
  { handoff_at: ago(159), handoff_reason: 'Wants 20 kg of coffee for a wedding' },
));

const person = (name, email, role) => ({ id: email === 'sara@example.com' ? '1' : id(), name, email, role, created_at: ago(9000) });
data.team = [person('Sara Kebede', 'sara@example.com', 'owner'), person('Yonas Tadesse', 'yonas@example.com', 'helper')];
data.payments = [{ id: id(), months: 1, amount: 1000, reference: 'CFT8K2M1QX', status: 'confirmed', created_at: ago(40000) }];
const billing = { price: 1000, trial_days: 30, payment_info: 'Telebirr 0911 00 00 00 (Sellumi)' };
const shop = (name, owner, more = {}) => ({
  id: id(), name, slug: PREVIEW_SHOP, owner_name: owner, owner_email: 'owner@example.com', phone: '+251 911 000 000', created_at: ago(40000), onboarding_completed: true, paused_at: null, pause_reason: null,
  ai_enabled: true, ai_daily_limit_usd: null, products: 12, bot: '@shop_bot', accounts: 1, chats: 24, last_message_at: ago(12), orders: 6, sales: 8400, ai_cost: 0.61,
  plan: { problem: null, until: ago(-20000), is_trial: false }, ...more,
});
const admin = {
  billing, ai_daily_limit_usd: 1,
  shops: [
    shop('Lucy Coffee', 'Sara Kebede'),
    shop('Habesha Leather', 'Dawit Alemu', { chats: 9, orders: 2, sales: 5200, last_message_at: ago(300), plan: { problem: null, until: ago(-9000), is_trial: true } }),
    shop('Addis Phones', 'Meron Tadesse', { chats: 0, orders: 0, sales: 0, ai_cost: 0, last_message_at: null, onboarding_completed: false }),
    shop('Mimi Fashion', 'Mimi Haile', { chats: 3, orders: 0, sales: 0, plan: { problem: 'unpaid', until: ago(9000), is_trial: true } }),
  ],
  payments: [{ id: id(), shop: 'Mimi Fashion', months: 3, amount: 3000, reference: 'CFT8K2M1QX', created_at: ago(50) }],
  feedback: [{ id: id(), shop: 'Habesha Leather', person: 'Dawit Alemu', email: 'dawit@example.com', text: 'Can I change the picture of my bot?', created_at: ago(200) }],
};
data.leads.forEach((l) => { l.conversation_id = data.conversations.find((c) => c.customer_name === l.name)?.id || null; });
data.appointments.forEach((a) => { a.conversation_id = data.conversations.find((c) => c.customer_name === a.customer_name)?.id || null; });

const summary = ({ messages, ...conv }) => ({ ...conv, last_message: messages.at(-1), updated_at: messages.at(-1).created_at });
const waiting = () => data.conversations.filter((c) => c.handoff_at || c.messages.at(-1).role === 'user').length;
const say = (conv, role, content) => conv.messages.push({ id: id(), role, content, created_at: ago(0) });

const telegram = { shared_bot: 'SellumiBot', can_make_bot: true, connected: true, bot_username: 'lucy_coffee_bot', can_connect: true, needs_reconnect: false, alerts: false, accounts: [
  { id: 'a1', name: 'Sara Kebede', username: 'sara_lucy', approved: true, enabled: true, can_reply: true, added: true, shared: true },
  { id: 'a2', name: 'Yonas', username: null, approved: false, enabled: true, can_reply: true, added: true },
], channels: [
  { id: 'c1', title: 'Lucy Coffee', username: 'lucycoffee', approved: true },
  { id: 'c2', title: 'Best deals', username: null, added_by: 'Yonas @yonas_b', approved: false },
] };
const CHATS = [5, 8, 6, 11, 9, 14, 12];
const LEADS = [1, 3, 2, 4, 2, 5, 4];

const refuse = (status, error) => ({ status, body: { success: false, error } });
const NOTE = 'This is a preview, so the AI does not really answer here.';

function answer(method, path, query, body) {
  const [area, key, action] = path.split('/').filter(Boolean);
  const route = `${method} /${area}${key ? `/${key}` : ''}`;

  if (area === 'auth') {
    if (key === 'me') return { user: { id: '1', role: 'owner', is_admin: true, name: 'Sara Kebede', email: 'sara@example.com', has_password: true, identities: [{ provider: 'google', label: 'sara@example.com' }] }, business, hasBusiness: !!business };
    if (key === 'providers') return ['google', 'telegram'];
    return refuse(503, 'This is a preview. Leave it to use a real account.');
  }
  if (area === 'business') {
    if (key === 'username') { business = { ...business, slug: body.username }; return { slug: body.username }; }
    if (method !== 'get') business = { id: '1', slug: PREVIEW_SHOP, ...business, ...body };
    return business;
  }
  if (area === 'team') {
    if (key === 'invites') return { url: `${window.location.origin}/join?code=preview`, days: 3 };
    if (key === 'join') return { shop: 'Lucy Coffee' };
    if (method === 'delete') data.team = data.team.filter((p) => p.id !== action);
    return [...data.team];
  }
  if (area === 'feedback') return {};
  if (area === 'billing') {
    if (method === 'post') data.payments.unshift({ id: id(), months: body.months, amount: body.months * billing.price, reference: body.reference, status: 'waiting', created_at: ago(0) });
    return { plan: business.plan, billing, payments: [...data.payments] };
  }
  if (area === 'admin') {
    if (key === 'payments' || key === 'feedback') admin[key] = admin[key].filter((x) => x.id !== action);
    if (key === 'shops') {
      const found = admin.shops.find((s) => s.id === action);
      if (body.paused !== undefined) Object.assign(found, { paused_at: body.paused ? ago(0) : null, pause_reason: body.paused ? body.reason : null, plan: { ...found.plan, problem: body.paused ? 'paused' : null } });
      if (body.ai_daily_limit_usd !== undefined) found.ai_daily_limit_usd = body.ai_daily_limit_usd;
    }
    return admin;
  }
  if (area === 'analytics') {
    if (key === 'waiting') return { waiting: waiting(), new_orders: data.orders.filter((o) => o.status === 'new').length };
    if (key === 'daily') {
      const days = query.get('days') === '30' ? 30 : 7;
      return Array.from({ length: days }, (_, i) => ({ date: localDate(i - days + 1), conversations: CHATS[i % 7], leads: LEADS[i % 7] }));
    }
    return { cards: { conversations: 12, new_leads: 4, appointments: data.appointments.filter((a) => a.date >= localDate()).length, follow_ups: 2, sales: { count: 3, total: 7950, currency: 'ETB' } } };
  }
  if (area === 'integrations' && action === 'alerts') {
    telegram.alerts = method === 'post';
    return { url: 'https://t.me/' };
  }
  telegram.alerts_bot = 'SellumiBot';
  if (area === 'integrations' && action === 'link') return { url: 'https://t.me/' };
  if (area === 'integrations' && action === 'accounts') {
    if (method === 'delete') { telegram.accounts = telegram.accounts.filter((a) => a.id !== path.split('/').at(-1)); return {}; }
    telegram.accounts.find((a) => a.id === path.split('/').at(-1)).approved = body.approved;
    return {};
  }
  if (area === 'integrations' && action === 'channels') {
    const channelId = path.split('/').at(-1);
    if (method === 'delete') telegram.channels = telegram.channels.filter((c) => c.id !== channelId);
    else telegram.channels.find((c) => c.id === channelId).approved = true;
    return {};
  }
  if (area === 'integrations') {
    if (method === 'delete') Object.assign(telegram, { connected: false, bot_username: null });
    if (method === 'post') Object.assign(telegram, { connected: true, bot_username: 'lucy_coffee_bot' });
    const { origin } = window.location;
    const web_widget = { enabled: true, portal_url: `${origin}/c/${PREVIEW_SHOP}`, embed_code: `<script src="${origin}/widget.js" data-business="${PREVIEW_SHOP}"></script>` };
    return { web_widget, telegram, whatsapp: { linked: false, connected: false, can_reply: true }, ai: { enabled: true, answers: business.ai_enabled, model: 'preview', daily_budget: { used_usd: 0.42, limit_usd: 1, visitor_percent: 20 } } };
  }
  if (area === 'ai') return { message: key === 'follow-up' ? 'Hello! Thank you for your interest. Would you like to visit us this week?' : NOTE, conversation_id: 'preview' };

  if (area === 'conversations') {
    if (!key) return data.conversations.map(summary);
    const conv = data.conversations.find((c) => c.id === key);
    if (!conv) return refuse(404, 'Conversation not found');
    if (method === 'delete' && !action) { data.conversations.splice(data.conversations.indexOf(conv), 1); return { deleted: true }; }
    const paused = new Date(Date.now() + 12 * 3600000).toISOString();
    const done = { ai_draft: null, handoff_at: null };
    if (action === 'reply') { say(conv, 'owner', body.photo ? `[Photo] ${body.content}` : body.content); if (body.photo) conv.messages.at(-1).image_url = `data:image/jpeg;base64,${body.photo}`; Object.assign(conv, done, !conv.drafts_only && { ai_paused_until: paused }); }
    if (action === 'draft') { if (method === 'post') say(conv, 'assistant', conv.ai_draft); Object.assign(conv, done); }
    if (body?.handled) conv.handoff_at = null;
    if (action === 'ai') conv.ai_paused_until = body.paused ? paused : null;
    return { ...conv, messages: [...conv.messages] };
  }

  if (area === 'orders') {
    if (!key) return [...data.orders];
    const found = data.orders.find((o) => o.id === key);
    if (!found) return refuse(404, 'Order not found');
    if (method === 'put') {
      found.items = found.items.map((i) => ({ ...i, ...body.items?.find((c) => c.id === i.id) })).filter((i) => i.quantity > 0);
      Object.assign(found, { delivery_fee: Number(body.delivery_fee), phone: body.phone, address: body.address, note: body.note });
      found.total = found.items.reduce((sum, i) => sum + i.price * i.quantity, found.delivery_fee);
      return found;
    }
    const to = { confirm: 'confirmed', on_the_way: 'on_the_way', delivered: 'delivered', cancel: 'cancelled' }[body?.action];
    if (to) found.status = to;
    else found.paid_at = body.action === 'paid' ? ago(0) : null;
    return { order: found, warning: null };
  }

  if (area === 'public') {
    if (key === 'shop') return path.endsWith('/order') ? { sent: true, number: 6, conversation_id: 'preview' } : { sent: true };
    if (key === 'business') return { business, ai_enabled: true, telegram_bot: 'lucy_coffee_bot', products: data.products.filter((p) => p.is_available), faqs: data.faqs, policies: [] };
    if (key === 'chat') return method === 'post' ? { conversation_id: 'preview', sent_message_id: id(), message_id: id(), reply: NOTE } : { messages: [], has_contact: false };
    if (key === 'appointments') return { conversation_id: 'preview', message_id: id(), message: 'We have your request. Lucy Coffee will confirm it here. It is not final until then.' };
    return {};
  }

  if (area === 'products' && key === 'read') {
    return [
      { name: 'Guji, 1 kg', description: 'Fruity, washed', price: 900, currency: 'ETB', is_available: true, note: null, existing: null },
      { name: 'Ceramic cup', description: null, price: null, currency: 'ETB', is_available: true, note: 'More than one price: 150, 120', existing: null },
      { name: 'Sidamo, 500 g', description: null, price: 480, currency: 'ETB', is_available: true, note: null, existing: { price: '450.00', currency: 'ETB' } },
    ];
  }
  if (area === 'products' && key === 'import') {
    const same = (p) => data.products.find((q) => q.name === p.name);
    const added = body.products.filter((p) => !same(p));
    body.products.filter(same).forEach((p) => Object.assign(same(p), { price: p.price ?? same(p).price }));
    data.products.unshift(...added.map((p) => ({ id: id(), created_at: ago(0), ...p })));
    return { added: added.length, updated: body.products.length - added.length };
  }
  if (area === 'products' && action === 'images') {
    const item = data.products.find((p) => p.id === key);
    const url = method === 'post' && URL.createObjectURL(body);
    item.pictures = url ? [...(item.pictures || []), url] : body.pictures;
    item.image_url = item.pictures[0] || null;
    return url ? { url } : { pictures: item.pictures };
  }

  // Products, leads, appointments and FAQs all work the same way
  const list = data[area];
  if (!list) return refuse(404, `The preview has no answer for ${route}`);
  if (method === 'post') {
    const item = { id: id(), status: 'pending', created_at: ago(0), ...body };
    list.unshift(item);
    return item;
  }
  if (!key) return query.get('from') ? list.filter((a) => a.date >= query.get('from')) : [...list];
  const index = list.findIndex((item) => item.id === key);
  if (index < 0) return refuse(404, 'Not found');
  if (method === 'delete') list.splice(index, 1);
  else list[index] = { ...list[index], ...body };
  return list[index] || {};
}

export default async function sampleApi(config) {
  const [path, search] = config.url.split('?');
  const body = typeof config.data === 'string' ? JSON.parse(config.data) : config.data;
  await new Promise((r) => { setTimeout(r, 150); });
  const result = answer(config.method, path, new URLSearchParams(search), body);
  const failed = result?.body && result.status >= 400;
  // Copied, as from a real server, so pages notice every change
  const payload = structuredClone(failed ? result.body : { success: true, data: result });
  const response = { data: payload, status: failed ? result.status : 200, statusText: '', headers: {}, config };
  if (failed) throw new AxiosError(result.body.error, AxiosError.ERR_BAD_REQUEST, config, null, response);
  return response;
}
