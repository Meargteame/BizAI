import test from 'node:test';
import assert from 'node:assert';
import { readProducts, sameName } from '#server/services/productImport.js';

const read = (text) => readProducts(text).map((p) => [p.name, p.price]);

test('Telegram posts become products, without contacts and fees', () => {
  const found = readProducts(`Selam Fashion, [30.12.26 10:15]
🔥 Habesha Kemis 🔥
Hand-woven, sizes S to XL
💰 Price: 4,500 birr
📞 0911 000 111
@selam_fashion

Selam Fashion, [30.12.26 11:00]
የቆዳ ጫማ
ቁጥር 39-44
ዋጋ፡ 2800 ብር ብቻ
Delivery 150 birr`);
  assert.deepStrictEqual(found.map((p) => [p.name, p.price, p.description]), [
    ['Habesha Kemis', 4500, 'Hand-woven, sizes S to XL'], ['የቆዳ ጫማ', 2800, 'ቁጥር 39-44'],
  ]);
});

test('Price lists in many styles', () => {
  assert.deepStrictEqual(read('1. T-shirt - 650\n2. Jeans 1850 birr\n3) Scarf ..... 350\nCap = 400/-'), [['T-shirt', 650], ['Jeans', 1850], ['Scarf', 350], ['Cap', 400]]);
  assert.deepStrictEqual(read('Name\tPrice\nHandbag\t3200\nKids dress\t1,200'), [['Handbag', 3200], ['Kids dress', 1200]]);
  assert.deepStrictEqual(read('Latte 120\nMacchiato 90'), [['Latte', 120], ['Macchiato', 90]]);
  assert.deepStrictEqual(read('የሐበሻ ቀሚስ ዋጋ 4500 ብር\nchama waga 2800'), [['የሐበሻ ቀሚስ', 4500], ['chama', 2800]]);
  assert.deepStrictEqual(read('Samsung A15 128GB 18,500 birr\niPhone 13 256GB - 75k birr'), [['Samsung A15 128GB', 18500], ['iPhone 13 256GB', 75000]]);
});

test('An unclear price stays empty and says why', () => {
  const [was, range, ask, sizes] = readProducts('Nike Air Max 270\nWas 5000 now 4500 birr\n\nPerfume 100 ml 650-800 birr\n\nWinter jacket\nDM for price\n\nBag\nSmall 500 birr'.replace('\nSmall 500 birr', '\nS 500 birr\nM 600 birr'));
  assert.deepStrictEqual([was.name, was.price, was.note], ['Nike Air Max 270', null, 'More than one price: 5,000, 4,500']);
  assert.deepStrictEqual([range.name, range.price], ['Perfume 100 ml', null]);
  assert.deepStrictEqual([ask.name, ask.price, ask.note], ['Winter jacket', null, 'No price found']);
  assert.deepStrictEqual([sizes.name, sizes.price, sizes.note], ['Bag', null, 'More than one price']);
});

test('Sold out, repeated posts, and texts without products', () => {
  assert.deepStrictEqual(readProducts('ስካርፍ 350 ብር አልቋል').map((p) => [p.name, p.is_available]), [['ስካርፍ', false]]);
  const [cap, ...rest] = readProducts('Cap 400 birr\nCAP 450 birr');
  assert.deepStrictEqual([cap.price, cap.note, rest.length], [450, 'Also written with 400', 0]);
  assert.deepStrictEqual(readProducts('Good morning! We are open until 8:00. Call 0911223344'), []);
});

test('A plus at the end of a word makes another product', () => {
  assert.deepStrictEqual(read('Galaxy S23 - 60000 birr\nGalaxy S23+ - 75000 birr'), [['Galaxy S23', 60000], ['Galaxy S23+', 75000]]);
  assert.deepStrictEqual(read('🔥 Galaxy S23+ 🔥 75000 birr'), [['Galaxy S23+', 75000]]);
  assert.deepStrictEqual(read('Bag + - 500 birr'), [['Bag', 500]]);
  assert.strictEqual(sameName('S23+ 256GB', 'S23 256GB'), false);
  assert.strictEqual(sameName('galaxy s23+', 'Galaxy  S23+ !'), true);
  assert.strictEqual(sameName('Bag + belt', 'Bag belt'), true);
  assert.strictEqual(sameName('👟', '👜'), false);
});

test('A huge or strange text is read quickly', () => {
  const start = Date.now();
  for (const text of ['!'.repeat(59999) + 'a', '1 '.repeat(30000), 'a 5 birr\n'.repeat(6000), '9'.repeat(60000), ' '.repeat(59990) + 'x', '+'.repeat(59999) + 'a', 'a+'.repeat(30000)]) readProducts(text);
  assert.ok(Date.now() - start < 5000, `${Date.now() - start} ms`);
});
