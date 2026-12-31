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

const stock = (text) => readProducts(text).map((p) => [p.name, p.price, p.is_available]);

test('Millions are read as millions', () => {
  assert.deepStrictEqual(read('House - Price 12 million birr'), [['House', 12000000]]);
  assert.deepStrictEqual(read('መኪና ዋጋ 1.5 ሚሊዮን ብር\nVilla 3 mln birr'), [['መኪና', 1500000], ['Villa', 3000000]]);
});

test('Only a line about the product says that it is sold out', () => {
  for (const line of ['ዋጋ 2500 ብር ቅናሽ የለም', 'Price 2500 birr\nDelivery not available', 'Price 2500 birr\nSize 42 አልቋል', 'Price 2500 birr\nExchange not available']) {
    assert.deepStrictEqual(stock(`Shoe\n${line}`), [['Shoe', 2500, true]], line);
  }
  assert.deepStrictEqual(stock('Red size 42 sneakers 2000 birr SOLD OUT'), [['Red size 42 sneakers', 2000, false]]);
  assert.deepStrictEqual(stock('Best sold shoes 900 birr'), [['Best sold shoes', 900, true]]);
  for (const text of ['Bag\n500 birr\n\nSOLD OUT', 'SOLD\nBag\n500 birr', 'ተሸጧል\nBag\n500 birr', 'Bag 500 birr SOLD', 'Bag\n500 birr\nThis item is sold out']) {
    assert.deepStrictEqual(stock(text), [['Bag', 500, false]], text);
  }
  assert.deepStrictEqual(stock('Cap 400 birr\n\nSOLD OUT\nBag 500 birr'), [['Cap', 400, true], ['Bag', 500, false]]);
});

test('Sizes and options carry the name of their product', () => {
  assert.deepStrictEqual(read('iPhone 13\n128GB - 65,000 birr\n256GB - 72,000 birr'), [['iPhone 13 128GB', 65000], ['iPhone 13 256GB', 72000]]);
  assert.deepStrictEqual(read('T-shirt\nS - 500 birr\nL - 600 birr'), [['T-shirt S', 500], ['T-shirt L', 600]]);
  assert.deepStrictEqual(read('Honey\nRetail 500 birr\nWholesale 450 birr'), [['Honey Retail', 500], ['Honey Wholesale', 450]]);
  assert.deepStrictEqual(read('Oil\n500 ml - 300 birr\n\nJuice\n500 ml - 90 birr'), [['Oil 500 ml', 300], ['Juice 500 ml', 90]]);
  // Without a blank line, it cannot be known whose size it is
  assert.deepStrictEqual(read('iPhone 13\n128GB - 65,000 birr\nSamsung A15\n128GB - 20,000 birr').at(-1), ['iPhone 13 128GB', null]);
  assert.strictEqual(readProducts('128GB - 65,000 birr')[0].price, null);
});

test('Headlines are not names, and terms of sale are not products', () => {
  for (const headline of ['NEW ARRIVAL 🔥', 'Price drop!!', 'Only 3 left!', 'Hello dear customers', 'Happy New Year', 'እንኳን አደረሳችሁ']) {
    assert.deepStrictEqual(read(`${headline}\nBag\n500 birr`), [['Bag', 500]], headline);
  }
  for (const text of ['Prepayment 500 birr', 'Free transport for orders above 3000 birr']) assert.deepStrictEqual(read(text), [], text);
  assert.deepStrictEqual(read('Bag\n500 birr\nPrepayment 200 birr'), [['Bag', 500]]);
  assert.deepStrictEqual(readProducts('NEW ARRIVAL\n2500 birr').map((p) => [p.price, p.note]), [[2500, 'The name of the product is missing']]);
});

test('A job advert or a giveaway is kept, with a note', () => {
  for (const text of ['GIVEAWAY\nWin 5000 birr', 'We are hiring\nSales person\n6000 birr', 'Sales person\nSalary: 6000 birr', 'Vacancy sign board 500 birr']) {
    assert.deepStrictEqual(readProducts(text).map((p) => p.note), ['May not be a product: check it'], text);
  }
});

test('Nothing with its own price disappears', () => {
  for (const [text, expected] of [
    ['Free size pullover 900 birr\nJeans 1500 birr', [['Free size pullover', 900], ['Jeans', 1500]]],
    ['Free size turtleneck pullover\nዋጋ 850 ብር', [['Free size turtleneck pullover', 850]]],
    ['Sugar free biscuits, more than 20 flavours, 120 birr', [['Sugar free biscuits, more than 20 flavours', 120]]],
    ['Cake 1200 birr (advance payment required)', [['Cake', 1200]]],
    ['ቶርታ 900 ብር ቅድመ ክፍያ ያስፈልጋል', [['ቶርታ', 900]]],
    ['Sofa set\nPrice 45000 birr, advance payment 10000', [['Sofa set', 45000]]],
    ['Wedding dress 15000 birr, prepayment 5000', [['Wedding dress', 15000]]],
    ['Happy Cow Cheese - 450 birr\nButter 600 birr', [['Happy Cow Cheese', 450], ['Butter', 600]]],
    ['Happy Baby Diapers\n750 birr', [['Happy Baby Diapers', 750]]],
    ['ሰላም ዳቦ 15 ብር\nኬክ 300 ብር', [['ሰላም ዳቦ', 15], ['ኬክ', 300]]],
    ['እንኳን ደህና መጣችሁ ምንጣፍ 700 ብር', [['እንኳን ደህና መጣችሁ ምንጣፍ', 700]]],
    ['Samsung A15\nGiveaway: free cover\nPrice 20,000 birr', [['Samsung A15', 20000]]],
    ['Tecno Spark 20 - 14500 birr\nFree giveaway charger\nInfinix Hot 40 - 13000 birr', [['Tecno Spark 20', 14500], ['Infinix Hot 40', 13000]]],
    ['የሽልማት ዋንጫ 1200 ብር\nሜዳሊያ 150 ብር', [['የሽልማት ዋንጫ', 1200], ['ሜዳሊያ', 150]]],
    ['Vacancy sign board 500 birr\nOpen sign 400 birr', [['Vacancy sign board', 500], ['Open sign', 400]]],
    ['iPhone 13 - 65000 birr', [['iPhone 13', 65000]]],
    ['Transport box for more than 20 cakes 300 birr', [['Transport box for more than 20 cakes', 300]]],
    ['Perfume 100 mil - 1500 birr', [['Perfume 100 mil', 1500]]],
    ['Body spray 200 mil\nprice 450 birr', [['Body spray 200 mil', 450]]],
  ]) assert.deepStrictEqual(read(text), expected, text);
  assert.strictEqual(readProducts('Mattress 9000 birr, free transport over Addis')[0].price, 9000);
});

test('Delivery written beside a price does not hide it', () => {
  assert.deepStrictEqual(read('Blender\n3200 birr, free delivery'), [['Blender', 3200]]);
  assert.deepStrictEqual(read('Jebena 450 birr, delivery 100 birr'), [['Jebena', 450]]);
  assert.deepStrictEqual(read('Mixer\n2800 birr + delivery 150 birr'), [['Mixer', 2800]]);
});
