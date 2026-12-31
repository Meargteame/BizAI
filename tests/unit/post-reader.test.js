import test from 'node:test';
import assert from 'node:assert';
import { numbersIn } from '#server/services/postReader.js';

test('Prices in a post are found the way people write them', () => {
  for (const [text, price] of [
    ['Price 2,500 birr', 2500], ['2 500 ብር', 2500], ['Size 42 950 birr', 950], ['Sizes 38 39 40 500 birr', 500],
    ['8.2 million birr', 8200000], ['12 ሚሊዮን ብር', 12000000], ['16.1k', 16100], ['85K', 85000], ['3ሺህ ብር', 3000], ['1,250.50', 1250.5],
  ]) assert.ok(numbersIn(text).includes(price), `${text}: ${numbersIn(text)}`);
  assert.ok(!numbersIn('Price 12 million birr').includes(12));
  assert.ok(!numbersIn('Price 85k').includes(85));
});
