/**
 * Sellumi.ai Database Seed
 * Populates realistic Ethiopian SME sample data for immediate test & showcase.
 */
import '../src/server/env.js';
import bcrypt from 'bcryptjs';
import db from '../src/server/db/connection.js';
import config from '../src/server/config.js';

async function seed() {
  // This script empties every table for every business.
  const host = new URL(config.databaseUrl).hostname;
  if (config.nodeEnv === 'production' || !['localhost', '127.0.0.1', '[::1]'].includes(host)) {
    throw new Error('Refusing to seed: this deletes all data and is only allowed on a local development database');
  }

  console.log('🌱 Seeding Sellumi.ai database...\n');

  // Clear existing data in reverse FK order
  await db('analytics_events').del();
  await db('ai_generations').del();
  await db('appointments').del();
  await db('messages').del();
  await db('conversations').del();
  await db('leads').del();
  await db('customers').del();
  await db('knowledge_chunks').del();
  await db('knowledge_documents').del();
  await db('business_policies').del();
  await db('faqs').del();
  await db('products').del();
  await db('business_members').del();
  await db('businesses').del();
  await db('users').del();

  // 1. Create Demo User
  const passwordHash = await bcrypt.hash('Password123!', 10);
  const [user] = await db('users').insert({
    name: 'Abebe Bikila',
    email: 'demo@bizai.et',
    password_hash: passwordHash,
  }).returning('*');

  console.log(`  👤 Created user: ${user.email} (Password: Password123!)`);

  // 2. Create Business
  const [business] = await db('businesses').insert({
    name: 'Lucy Specialty Coffee & Roastery',
    slug: 'lucy-coffee',
    business_type: 'Cafe & Specialty Coffee Roastery',
    description: 'Artisanal coffee roastery and modern specialty café in Bole, Addis Ababa. We source single-origin specialty beans directly from Yirgacheffe, Sidama, and Guji farmers.',
    location: 'Bole Medhanialem, Behind Edna Mall, Addis Ababa, Ethiopia',
    phone: '+251 911 234 567',
    email: 'hello@lucycoffee.et',
    website: 'https://lucycoffee.et',
    currency: 'ETB',
    onboarding_completed: true,
    ai_tone: 'friendly_professional',
    ai_language_preference: 'auto',
    ai_can_capture_leads: true,
    ai_can_create_appointments: true,
    opening_hours: JSON.stringify({
      Monday: { open: '07:30', close: '20:30' },
      Tuesday: { open: '07:30', close: '20:30' },
      Wednesday: { open: '07:30', close: '20:30' },
      Thursday: { open: '07:30', close: '20:30' },
      Friday: { open: '07:30', close: '21:00' },
      Saturday: { open: '08:30', close: '21:00' },
      Sunday: { open: '09:00', close: '18:00' },
    }),
  }).returning('*');

  console.log(`  🏢 Created business: ${business.name} (slug: ${business.slug})`);

  // Link member
  await db('business_members').insert({
    business_id: business.id,
    user_id: user.id,
    role: 'owner',
  });

  // 3. Products & Services
  const products = [
    {
      business_id: business.id,
      name: 'Yirgacheffe Grade 1 Natural (250g)',
      description: 'Floral aroma with delicate jasmine, peach notes, and bright bergamot acidity. Freshly roasted weekly.',
      category: 'Whole Bean Coffee',
      price: 650.00,
      currency: 'ETB',
      is_available: true,
    },
    {
      business_id: business.id,
      name: 'Sidama Reserve Anaerobic (250g)',
      description: 'Complex anaerobic natural process with rich berry notes, dark chocolate finish, and velvety body.',
      category: 'Whole Bean Coffee',
      price: 750.00,
      currency: 'ETB',
      is_available: true,
    },
    {
      business_id: business.id,
      name: 'Guji Organic Espresso Blend (500g)',
      description: 'Balanced medium-dark roast ideal for espresso machines and stovetop moka pots.',
      category: 'Espresso Beans',
      price: 1100.00,
      currency: 'ETB',
      is_available: true,
    },
    {
      business_id: business.id,
      name: 'Handcrafted Cold Brew Bottle (500ml)',
      description: '18-hour slow steeped cold brew coffee. Ready to drink, ultra-smooth and refreshing.',
      category: 'Beverages',
      price: 220.00,
      currency: 'ETB',
      is_available: true,
    },
    {
      business_id: business.id,
      name: 'Specialty Coffee Tasting & Cupping Experience',
      description: 'Guided 90-minute private coffee cupping session for 2-4 persons. Learn Ethiopian coffee grading, aromas, and brewing.',
      category: 'Experiences',
      price: 1800.00,
      currency: 'ETB',
      is_available: true,
    },
  ];

  await db('products').insert(products);
  console.log(`  ☕ Added ${products.length} products`);

  // 4. FAQs
  const faqs = [
    {
      business_id: business.id,
      question: 'Do you deliver in Addis Ababa?',
      answer: 'Yes! We deliver anywhere in Addis Ababa via Deliver Addis and local dispatch. Orders placed before 2:00 PM are delivered same-day. Delivery fee is typically 100-200 ETB depending on sub-city.',
      sort_order: 1,
    },
    {
      business_id: business.id,
      question: 'What payment methods do you accept?',
      answer: 'We accept Telebirr, CBE Birr, Awash Birr, and Cash on delivery. Telebirr merchant payment code is provided upon checkout.',
      sort_order: 2,
    },
    {
      business_id: business.id,
      question: 'Can you grind the beans for my coffee maker?',
      answer: 'Absolutely! Tell us your brewing method (French Press, V60, Espresso, or Jebena traditional pot) and we will grind it fresh right before packaging.',
      sort_order: 3,
    },
    {
      business_id: business.id,
      question: 'Do you supply coffee beans in bulk to offices or cafes?',
      answer: 'Yes, we offer wholesale 5kg and 10kg bags with competitive discounts for offices, restaurants, and hotels. Contact us directly or book a consultation.',
      sort_order: 4,
    },
  ];
  await db('faqs').insert(faqs);
  console.log(`  ❓ Added ${faqs.length} FAQs`);

  // 5. Business Policies
  const policies = [
    {
      business_id: business.id,
      title: 'Payment & Telebirr Policy',
      policy_type: 'payment',
      content: 'All digital payments via Telebirr or CBE Birr require sending the SMS confirmation screenshot or transaction number to our Telegram/WhatsApp number +251 911 234 567 before order dispatch.',
    },
    {
      business_id: business.id,
      title: 'Freshness & Returns Guarantee',
      policy_type: 'refund',
      content: 'We guarantee that all roasted beans are packaged within 7 days of roasting. If you receive coffee that is unsatisfactory, notify us within 48 hours for a replacement bag or full refund.',
    },
    {
      business_id: business.id,
      title: 'Appointment Cancellation Policy',
      policy_type: 'cancellation',
      content: 'Private cupping sessions can be rescheduled or cancelled with at least 12 hours advance notice without penalty.',
    },
  ];
  await db('business_policies').insert(policies);
  console.log(`  📜 Added ${policies.length} policies`);

  // 6. Knowledge Documents & Chunks
  const [doc] = await db('knowledge_documents').insert({
    business_id: business.id,
    title: 'Lucy Coffee Roasting & Location Guide',
    document_type: 'text',
    content: 'Full roasting profiles and visit guidelines for Lucy Specialty Coffee.',
  }).returning('*');

  const chunks = [
    {
      document_id: doc.id,
      business_id: business.id,
      chunk_index: 0,
      content: 'Lucy Specialty Coffee roasting profile: Light-medium roast for Yirgacheffe highlighting floral jasmine notes. Medium roast for Sidama enhancing blackcurrant notes. Dark roast blend for traditional Jebena boiling.',
    },
    {
      document_id: doc.id,
      business_id: business.id,
      chunk_index: 1,
      content: 'How to find us: We are situated 200m behind Edna Mall in Bole Medhanialem, right across from Morning Star Mall. Parking is available on premises.',
    },
  ];
  await db('knowledge_chunks').insert(chunks);
  console.log(`  📚 Added knowledge document and chunks`);

  // 7. Customers & Leads
  const customers = [
    {
      business_id: business.id,
      name: 'Selamawit Tadesse',
      phone: '+251 922 111 222',
      email: 'selam@example.com',
      notes: 'Loves Yirgacheffe, regular weekly subscriber',
    },
    {
      business_id: business.id,
      name: 'Dawit Yohannes',
      phone: '+251 933 444 555',
      email: 'dawit.y@example.com',
      notes: 'Inquired about wholesale office supply for 30 people',
    },
    {
      business_id: business.id,
      name: 'Michael Chen',
      phone: '+251 944 777 888',
      email: 'mchen@addisexpats.org',
      notes: 'Interested in booking cupping session for weekend visitors',
    },
  ];
  const [c1, c2, c3] = await db('customers').insert(customers).returning('*');

  // Leads
  await db('leads').insert([
    {
      business_id: business.id,
      customer_id: c2.id,
      name: c2.name,
      phone: c2.phone,
      email: c2.email,
      status: 'new',
      interest: 'Office Wholesale 10kg monthly subscription',
      source: 'web_widget',
      notes: 'Wants quote by end of week',
    },
    {
      business_id: business.id,
      customer_id: c3.id,
      name: c3.name,
      phone: c3.phone,
      email: c3.email,
      status: 'contacted',
      interest: 'Coffee Cupping Session for 4 people on Saturday',
      source: 'telegram',
      notes: 'Confirmed time slot, pending payment',
    },
    {
      business_id: business.id,
      customer_id: c1.id,
      name: c1.name,
      phone: c1.phone,
      email: c1.email,
      status: 'converted',
      interest: 'Yirgacheffe Grade 1 (2 bags)',
      source: 'whatsapp',
      notes: 'Paid via Telebirr and dispatched',
    },
  ]);
  console.log(`  👥 Added customers and leads`);

  // 8. Conversations & Messages
  const [conv1] = await db('conversations').insert({
    business_id: business.id,
    customer_id: c1.id,
    channel: 'web_widget',
    title: 'Inquiry regarding Yirgacheffe beans and delivery',
    status: 'closed',
    is_public: true,
  }).returning('*');

  await db('messages').insert([
    {
      conversation_id: conv1.id,
      role: 'user',
      content: 'Hello! Do you have Yirgacheffe coffee? How much is it?',
    },
    {
      conversation_id: conv1.id,
      role: 'assistant',
      content: 'Hello! Yes, we have freshly roasted Yirgacheffe Grade 1 Natural (250g) for 650 ETB. In the Bole area we can deliver today.',
    },
    {
      conversation_id: conv1.id,
      role: 'user',
      content: 'OK, I want 2 bags. Can I pay with Telebirr?',
    },
    {
      conversation_id: conv1.id,
      role: 'assistant',
      content: 'Great! Yes, you can pay with Telebirr. Send us your name and address and we will prepare your order.',
    },
  ]);

  // 9. Appointments
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  const tomorrowStr = tomorrow.toISOString().split('T')[0];

  await db('appointments').insert({
    business_id: business.id,
    customer_id: c3.id,
    customer_name: c3.name,
    customer_phone: c3.phone,
    service: 'Specialty Coffee Tasting & Cupping Experience',
    date: tomorrowStr,
    start_time: '14:00',
    end_time: '15:30',
    status: 'confirmed',
    notes: 'Group of 3 expats, English guide requested',
  });
  console.log(`  📅 Added upcoming appointments`);

  // 10. Analytics Events
  const events = [
    { business_id: business.id, event_type: 'customer_inquiry', event_data: JSON.stringify({ channel: 'web_widget' }) },
    { business_id: business.id, event_type: 'customer_inquiry', event_data: JSON.stringify({ channel: 'telegram' }) },
    { business_id: business.id, event_type: 'lead_captured', event_data: JSON.stringify({ channel: 'web_widget' }) },
    { business_id: business.id, event_type: 'lead_captured', event_data: JSON.stringify({ channel: 'whatsapp' }) },
    { business_id: business.id, event_type: 'appointment_booked', event_data: JSON.stringify({ channel: 'web_widget' }) },
  ];
  await db('analytics_events').insert(events);

  console.log('\n✨ Database seeding completed successfully!\n');
  process.exit(0);
}

seed().catch(err => {
  console.error('Seed error:', err);
  process.exit(1);
});
