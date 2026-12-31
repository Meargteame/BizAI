import test from 'node:test';
import assert from 'node:assert';
import { matchProducts } from '#server/services/actions.js';
import { normalizePhone } from '#server/services/contacts.js';

test('Phone numbers are written one way, and only complete ones count', () => {
  for (const [written, expected] of [
    ['0911 22 33 44', '+251911223344'], ['0711-223344', '+251711223344'], ['911223344', '+251911223344'],
    ['+251 911 223 344', '+251911223344'], ['251911223344', '+251911223344'], ['+1 (202) 555-0143', '+12025550143'],
    ['12345', null], ['0911 22 33', null], ['', null], [undefined, null], [911223344, null],
  ]) assert.strictEqual(normalizePhone(written), expected, String(written));
});

test('Products are found by what they are called, first by name', () => {
  const products = [
    { name: 'Leather Shoes', category: 'Men', description: 'Black' },
    { name: 'Handbag', category: 'Women', description: 'Real leather' },
    { name: 'የሐበሻ ቀሚስ', category: 'Women', description: null },
  ];
  const names = (query) => matchProducts(products, query).map((p) => p.name);
  assert.deepStrictEqual(names('leather shoe'), ['Leather Shoes', 'Handbag']);
  assert.deepStrictEqual(names('handbags?'), ['Handbag']);
  assert.deepStrictEqual(names('ቀሚስ'), ['የሐበሻ ቀሚስ']);
  assert.deepStrictEqual(names('phone'), []);
  assert.deepStrictEqual(names(''), []);
});
