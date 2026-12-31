/**
 * Finds products in what a seller pastes: Telegram posts, or a price list.
 *
 * It never guesses a price. When a text is unclear, the price stays empty and
 * `note` says why, and the seller corrects it before anything is saved.
 */
import { bareNumbersIn, moneyIn } from './priceCheck.js';

export const MAX_TEXT = 60000;
export const MAX_PRODUCTS = 300;
const MAX_LINE = 1000;

/** Telegram puts "Selam Fashion, [30.12.26 10:15]" above every message copied together. */
const POST_HEADER = /^.{1,80}, ?\[\d{1,4}[./-]\d{1,2}[./-]\d{1,4}[^\]]*\]:?\s*/;
const LETTER = '[\\p{L}\\p{M}]';
const words = (list) => new RegExp(`(?<!${LETTER})(?:${list})(?!${LETTER})`, 'giu');
const has = (pattern, line) => line.search(pattern) >= 0; // unlike test(), it keeps no position

const PRICE = words('(?:new |old |last |our )?prices?|cost|waga(?:w)?|wagaw|የ?ዋጋ(?:ው)?');
const PRICE_FIRST = /^[^\p{L}\p{N}]*(?:(?:new|our|sale|selling)\s+)?(?:price|cost|waga|የ?ዋጋ|አዲስ ዋጋ)/iu;
const FILLER = words('only|just|now|was|before|from|at|for|is|birr|br|etb|bicha|ብቻ|ነው|አሁን|በ|new|fixed|negotiable|discount(?:ed)?|sale|ቅናሽ');
const ASK_FOR_PRICE = /\b(?:dm|inbox|pm|call|contact|ask)\b[^.\n]{0,20}\bprice|\bprice\b[^.\n]{0,20}\b(?:dm|inbox|pm|call|on request)\b|ዋጋ[^\n]{0,20}(?:ኢንቦክስ|በውስጥ|inbox|dm|ይደውሉ)/i;
const SOLD_OUT = /sold ?out|out of stock|not available|አልቋል|አልቆአል|ተሽጧል|የለም/i;
/** Costs that are not products. */
const FEE = /deliver|shipping|ማድረሻ|ዴሊቨሪ|ደሊቨሪ|መላኪያ|deposit|ቀብድ|telebirr|ቴሌብር|account|አካውንት|\bcbe\b/i;
const CONTACT = /https?:|t\.me\/|www\.|@\w{4,}|(?:\+251|(?<!\d)0[79])[\d\s-]{7,}|^\s*(?:call|contact|phone|address|location|order|follow|join|share|ለማዘዝ|ይደውሉ|አድራሻ|ስልክ|adrasha|silk)(?!\p{L})/iu;
const NOT_A_PRICE = /sizes?|numbers?|kutir|ቁጥር|ሳይዝ|stock|pieces|pcs|quantity|years?|ዓመት|አመት|months?|warranty|colou?rs?|ቀለም|model|battery/i;
const RANGE = /\d\s*(?:-|–|—|to|እስከ|\/|→|->|>)\s*(?:etb|birr|br\.?|ብር)?\s*\d/i;

// Emoji, bullets and dashes around a text. The plus of "Galaxy S23+" is part of the name.
const ENDS = /^[^\p{L}\p{N}(]+|(?:(?!(?<=[\p{L}\p{N}])\+)[^\p{L}\p{N})%])+$/gu;
const LIST_NUMBER = /^\s*\d{1,3}[.)]\s+/;
const tidy = (line) => line.replace(/\s+/g, ' ').replace(ENDS, '').trim();
const letters = (text) => (text.match(/\p{L}/gu) || []).length;
/** Ignores symbols, except a plus at the end of a word: S23 and S23+ are two products. */
const NOT_IN_KEY = /(?<![\p{L}\p{N}])\+|\+(?=[\p{L}\p{N}])|[^\p{L}\p{N}+]+/gu;
const keyOf = (name) => name.toLowerCase().replace(NOT_IN_KEY, ' ').replace(/\s+/g, ' ').trim() || name.trim();

/** Amounts in a line, or null when it names no price. `pure` is a list without any currency. */
function priceOf(line, pure) {
  const money = moneyIn(line);
  const bare = bareNumbersIn(line);
  if (money.length) {
    const { value, currency } = money[0];
    // "5000 now 4500 birr" and "650-800 birr" name two prices
    const others = bare.filter((n) => n.value >= 100 && n.value >= value / 5);
    const amounts = [...new Set([...others, ...money].map((m) => m.value))];
    const range = RANGE.test(line.slice(Math.max(0, money[0].index - 12), money[0].index + money[0].text.length + 12)) && bare.length > 0;
    return { amounts: range && amounts.length === 1 ? [...amounts, bare[0].value] : amounts, currency, texts: [...money, ...others].map((m) => m.text) };
  }
  const last = bare.at(-1);
  if (!last || last.value < 10) return null;
  const labelled = has(PRICE, line);
  const ends = line.replace(/[\s/=.-]+$/u, '').endsWith(last.text);
  const before = line.slice(0, line.lastIndexOf(last.text));
  const separated = /(?:[-–—:=|,\t…፡]|\.{2,}|\s{2,})\s*$/.test(before);
  if (!labelled && (NOT_A_PRICE.test(line) || !ends || !(separated || (pure && last.value >= 50)))) return null;
  const amounts = [...new Set(bare.filter((n) => n === last || (n.value >= 100 && n.value >= last.value / 5)).map((n) => n.value))];
  const bareRange = RANGE.test(before.slice(-8) + last.text) && bare.length > 1 && /\d\s*\D{1,6}$/.test(before);
  return { amounts: bareRange && amounts.length === 1 ? [...amounts, bare.at(-2).value] : amounts, currency: 'ETB', texts: [last.text, ...bare.filter((n) => amounts.includes(n.value)).map((n) => n.text)] };
}

/** What is left of a line without its price: the name, in a price list. */
function nameIn(line, price) {
  let rest = line;
  for (const text of price.texts) rest = rest.replace(text, ' ');
  const name = tidy(rest.replace(PRICE, ' ').replace(/[([]\s*[)\]]|\/-/g, ' '));
  return letters(name.replace(FILLER, '')) >= 2 ? tidy(name.replace(/(?:\s|^)(?:only|ብቻ|bicha|is|ነው|at|for|new|now|=|-)$/i, '')) : '';
}

function makeProduct(name, lines, price, soldOut) {
  const product = { name: name.slice(0, 255), description: lines.join('\n').slice(0, 2000) || null, price: null, currency: 'ETB', is_available: !soldOut, note: null };
  if (!price) product.note = 'No price found';
  else if (price.amounts.length > 1) product.note = `More than one price: ${price.amounts.map((a) => a.toLocaleString('en-US')).join(', ')}`;
  else if (!['ETB', 'USD', 'EUR'].includes(price.currency)) product.note = `The price is in ${price.currency}`;
  else Object.assign(product, { price: price.amounts[0], currency: price.currency });
  return product;
}

/** Only reads, saves nothing: [{ name, description, price, currency, is_available, note }] */
export function readProducts(text) {
  const lines = text.replace(/\r\n?/g, '\n').normalize('NFKC').split('\n').map((l) => l.slice(0, MAX_LINE)); // long lines are slow to search
  const pure = !lines.some((l) => moneyIn(l).length || has(PRICE, l));
  const found = [];
  let waiting = []; // lines of a product whose price has not come yet
  let current = null; // lines right after a price still belong to it
  let soldOut = false;
  const forget = () => { waiting = []; current = null; soldOut = false; };

  for (const original of lines) {
    const line = original.replace(POST_HEADER, '').replace(/#[\p{L}\p{N}_]+/gu, ' ').replace(LIST_NUMBER, '');
    if (line.length < original.length && POST_HEADER.test(original)) forget();
    if (!tidy(line)) {
      if (!original.trim()) current = null;
      continue;
    }
    const isSoldOut = SOLD_OUT.test(line);
    const price = priceOf(line, pure);
    if (isSoldOut && !price) {
      if (current) current.is_available = false; else soldOut = true;
      if (letters(tidy(line.replace(SOLD_OUT, ''))) < 3) continue;
    }

    const asks = !price && ASK_FOR_PRICE.test(line);
    if (price || asks) {
      const labelled = PRICE_FIRST.test(line);
      if (price && !labelled && FEE.test(line)) continue;
      const own = labelled || asks ? '' : nameIn(line.replace(SOLD_OUT, ' '), price);
      if (own) {
        current = makeProduct(own, [], price, isSoldOut || soldOut);
      } else if (waiting.length) {
        current = makeProduct(waiting[0], waiting.slice(1), price, isSoldOut || soldOut);
      } else {
        // A second price for the same product, such as one for each size
        if (current && price) Object.assign(current, { price: null, note: 'More than one price' });
        continue;
      }
      found.push(current);
      waiting = [];
      soldOut = false;
      continue;
    }

    if (CONTACT.test(line) || FEE.test(line)) continue;
    const plain = tidy(line.replace(SOLD_OUT, ' '));
    if (letters(plain) < 2) continue;
    if (current) current.description = [current.description, plain].filter(Boolean).join('\n').slice(0, 2000);
    else waiting.push(plain);
  }

  // The same product posted twice: the later post counts
  const byName = new Map();
  for (const product of found) {
    const key = keyOf(product.name);
    const earlier = byName.get(key);
    if (earlier && earlier.price !== null && product.price !== null && earlier.price !== product.price) {
      product.note = `Also written with ${earlier.price.toLocaleString('en-US')}`;
    }
    byName.delete(key);
    byName.set(key, product);
  }
  return [...byName.values()].slice(0, MAX_PRODUCTS);
}

export const sameName = (a, b) => keyOf(a) === keyOf(b);
