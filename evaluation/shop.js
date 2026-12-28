/** A made-up clothing shop. Every question in questions.js is about it. */
export const shop = {
  name: 'Selam Fashion',
  business_type: 'Clothing shop',
  description: 'Traditional and modern clothes for women, men and children.',
  location: 'Bole, Medhanialem Mall, 2nd floor, shop 214, Addis Ababa',
  phone: '+251 911 000 111',
  currency: 'ETB',
  opening_hours: {
    ...Object.fromEntries(['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'].map((day) => [day, { open: '09:00', close: '20:00' }])),
    sunday: { closed: true },
  },
};

export const products = [
  { name: 'Habesha Kemis', price: 4500, category: 'Women', description: 'Hand-woven cotton dress, white with gold embroidery, sizes S to XL' },
  { name: 'Leather Shoes', price: 2800, category: 'Men', description: 'Black or brown, sizes 39 to 44' },
  { name: 'Sneakers', price: 2200, category: 'Unisex', description: 'White, sizes 36 to 43' },
  { name: 'T-shirt', price: 650, category: 'Unisex', description: 'Cotton. Black, white or red, sizes S to XL' },
  { name: 'Jeans', price: 1850, category: 'Unisex', description: 'Slim fit, blue, waist 28 to 36' },
  { name: 'Handbag', price: 3200, category: 'Women', description: 'Brown leather' },
  { name: 'Kids Dress', price: 1200, category: 'Children', description: 'For ages 3 to 8, pink or yellow' },
  { name: 'Scarf', price: 350, category: 'Women', description: 'Light cotton, many colours' },
  { name: 'Winter Jacket', price: 5400, category: 'Unisex', is_available: false },
];

export const faqs = [
  { question: 'Do you deliver?', answer: 'Yes. Delivery in Addis Ababa costs 150 birr and takes one day. To other cities we send by bus for 300 birr, which takes 2 to 3 days.' },
  { question: 'How can I pay?', answer: 'telebirr, CBE bank transfer, or cash on delivery. Cash on delivery is only for Addis Ababa.' },
  { question: 'Can I try the clothes on?', answer: 'Yes, there is a fitting room in the shop.' },
];

export const policies = [
  { title: 'Exchange and refund', policy_type: 'refund', content: 'You can exchange an item for another size within 3 days, unworn and with its tag. We do not give money back.' },
  { title: 'Orders from other cities', policy_type: 'payment', content: 'Orders from outside Addis Ababa need a 50% deposit before we send them.' },
];
