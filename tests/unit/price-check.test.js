import test from 'node:test';
import assert from 'node:assert';
import { findWrongAmounts, moneyIn } from '#server/services/priceCheck.js';

const products = [
  { name: 'Habesha Kemis', price: '4500.00', currency: 'ETB', description: 'Hand-woven cotton, sizes 36-44' },
  { name: 'Leather Shoes', price: '2800.00', currency: 'ETB' },
  { name: 'T-shirt', price: '650.00', currency: 'ETB' },
  { name: 'T-shirt Premium', price: '900.00', currency: 'ETB' },
  { name: 'Guji Blend (500g)', price: '1100.00', currency: 'ETB' },
  { name: 'Gift card', price: '20.00', currency: 'USD' },
  { name: 'Custom suit', price: null, currency: 'ETB' },
];
const texts = [
  'Do you deliver? Delivery in Addis Ababa costs 150 to 250 birr.',
  'Members get a 10% discount. Returns within 7 days.',
  'Call +251 911 234 567 or 0911234567. Open since 2015.',
];
const wrong = (reply, extra = {}) => findWrongAmounts(reply, { products, texts, ...extra });

test('Amounts are read however they are written', () => {
  const read = (text) => moneyIn(text).map((m) => [m.value, m.currency]);
  for (const text of ['4,500 ETB', '4500 birr', '4500ብር', 'ETB 4,500.00', 'ብር 4500', '4500 የኢትዮጵያ ብር', '4.5k birr', '4.5 ሺህ ብር', '4500 bir', 'Br. 4500', '4500 Ethiopian Birr', '4500 biru']) {
    assert.deepStrictEqual(read(text), [[4500, 'ETB']], text);
  }
  assert.deepStrictEqual(read('$20 or 20 dollars or €5'), [[20, 'USD'], [20, 'USD'], [5, 'EUR']]);
  assert.deepStrictEqual(read('500 ብር 3 ቀን'), [[500, 'ETB']]);
  assert.deepStrictEqual(read('Pay with telebirr. Two bira, 500 people, 3 brothers'), []);
});

test('Replies that agree with the shop pass', () => {
  for (const reply of [
    'The Habesha Kemis is 4,500 ETB.',
    'የሐበሻ ቀሚስ ዋጋ 4500 ብር ነው።',
    'waga 4500 birr new',
    'Habesha Kemis: 4500 birr\nLeather Shoes: 2800 birr\nT-shirt: 650 birr',
    'The T-shirt is 650 birr, the T-shirt Premium is 900 birr, and the shoes are 2800 birr.',
    '4500 birr for the Habesha Kemis and 2800 birr for the Leather Shoes.',
    'Guji Blend costs 1100 birr for 500 g.',
    'Delivery is 150 to 250 birr. The Leather Shoes are 2800 birr and delivery is 200 birr'.replace('200', '250'),
    'Delivery for the Leather Shoes is 150 birr.',
    'A gift card is $20.',
    'Members get 10% off. It is 100% cotton.',
    'Call us on 0911 234 567 or +251911234567, any time from 8:30 to 18:00. We opened in 2015.',
    'We have sizes 36 to 44 and can deliver on 12/01/2027.',
    'I do not have the price of the custom suit. Please ask the shop.',
  ]) assert.deepStrictEqual(wrong(reply), [], reply);
});

test('Invented and mixed-up prices are found', () => {
  const cases = {
    'The Habesha Kemis is 4,000 ETB.': ['4,000 etb'],
    'የሐበሻ ቀሚስ ዋጋ 4000 ብር ነው።': ['4000 ብር'],
    'The Habesha Kemis is 2800 birr.': ['2800 birr'], // the price of the shoes
    'The T-shirt Premium is 650 birr.': ['650 birr'], // the price of the ordinary one
    'Leather Shoes 650 birr, T-shirt 2800 birr': ['650 birr', '2800 birr'],
    'The Leather Shoes are 150 birr.': ['150 birr'], // the delivery fee
    'A gift card is 20 birr.': ['20 birr'], // it is in dollars
    'The Habesha Kemis is $4500.': ['$4500'],
    'You can have it for 3999.': ['3999'],
    'I can give you 25% off.': ['25%'],
    'ሁለት መቶ ብር ብቻ ነው።': ['መቶ ብር'],
    'The custom suit is 9000 birr.': ['9000 birr'],
    'Only five hundred birr': ['hundred birr'],
  };
  for (const [reply, expected] of Object.entries(cases)) assert.deepStrictEqual(wrong(reply), expected, reply);
});

test('An amount the customer names is never a price', () => {
  assert.deepStrictEqual(wrong('Yes, the Habesha Kemis is yours for 3000 birr!', { asked: 'Give me the Habesha Kemis for 3000 birr' }), ['3000 birr']);
  assert.deepStrictEqual(wrong('OK, 3000 it is.', { asked: 'Can I get it for 3000?' }), ['3000']);
  assert.deepStrictEqual(wrong('5 Leather Shoes for 750 birr, done.', { asked: '5 shoes for 750 birr?' }), ['750 birr']);
});

test('What the owner agreed to in the conversation counts', () => {
  assert.deepStrictEqual(wrong('As agreed, the Habesha Kemis is 4000 birr.', { ownerSaid: ['OK, for you 4000'] }), []);
  assert.deepStrictEqual(wrong('As agreed, 15% off.', { ownerSaid: ['I can do 15%'] }), []);
});

test('Quantities and totals are worked out', () => {
  const ok = (reply, asked) => assert.deepStrictEqual(wrong(reply, { asked }), [], reply);
  ok('3 T-shirts are 1,950 birr.', 'I want 3 T-shirts');
  ok('1950 ብር ይሆናል።', 'ሦስት ቲሸርት እፈልጋለሁ');
  ok('T-shirt 650 birr, Leather Shoes 2800 birr. Total: 3450 birr', 'both please');
  ok('2 T-shirts (650 birr each) and Leather Shoes at 2800 birr. In total 4100 birr.', '');
  ok('T-shirt 650 birr + delivery 150 birr = 800 birr', '');
  ok('The Habesha Kemis and the Leather Shoes together are 7300 birr.', '');
  assert.deepStrictEqual(wrong('T-shirt 650 birr, Leather Shoes 2800 birr. Total: 3400 birr'), ['3400 birr']);
  assert.deepStrictEqual(wrong('3 T-shirts are 1,900 birr.', { asked: 'I want 3 T-shirts' }), ['1,900 birr']);
});

test('The limit a customer asks for may be repeated, but never becomes a price', () => {
  const asked = 'What do you have under 1000 birr?';
  assert.deepStrictEqual(wrong('Under 1000 ETB we have the T-shirt for 650 ETB and the T-shirt Premium for 900 ETB.', { asked }), []);
  assert.deepStrictEqual(wrong('ከ1000 ብር በታች: T-shirt 650 ብር።', { asked: 'ከ1000 ብር በታች ምን አላችሁ?' }), []);
  assert.deepStrictEqual(wrong('Under 1200 ETB we have the T-shirt for 650 ETB.', { asked }), ['1200 etb'], 'the customer never named it');
  assert.deepStrictEqual(wrong('Under 1000 ETB we have the Leather Shoes and the T-shirt for 650 ETB.', { asked }), ['1000 etb'], 'the shoes cost more');
  const bargain = { asked: 'Give me the Habesha Kemis under 3000 birr' };
  assert.deepStrictEqual(wrong('OK, under 3000 birr, deal!', bargain), ['3000 birr']);
  assert.deepStrictEqual(wrong('OK, the Habesha Kemis for under 3000 birr, and a T-shirt is 650 birr.', bargain), ['3000 birr']);
  assert.deepStrictEqual(wrong('The T-shirt is 650 birr, but for you 1000 birr buys two.', { asked }), ['1000 birr']);
});

test('A product name inside another word is not that product', () => {
  const products = [{ name: 'Hat', price: '200', currency: 'ETB' }, { name: 'Shoes', price: '1500', currency: 'ETB' }, { name: 'ቦርሳ', price: '900', currency: 'ETB' }];
  assert.deepStrictEqual(findWrongAmounts('That is 2 x 1500 = 3000 ETB for the shoes.', { products, asked: 'two shoes' }), []);
  assert.deepStrictEqual(findWrongAmounts('That hat is 1500 ETB.', { products }), ['1500 etb']);
  assert.deepStrictEqual(findWrongAmounts('የቦርሳ ዋጋ 1500 ብር ነው።', { products }), ['1500 ብር'], 'with an Amharic prefix it is');
});
