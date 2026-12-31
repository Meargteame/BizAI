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
const SOLD_OUT = /sold ?out|out of stock|not available|አልቋል|አልቆአል|ተሽጧል|ተሸጧል|የለም/i;
/** "SOLD" counts only alone on its line, or in capitals at the end: "best sold shoes" is for sale. */
const SOLD_ALONE = /^[^\p{L}\p{N}]*(?:[Ss][Oo][Ll][Dd]|ተሸጠ)[^\p{L}\p{N}]*$|(?<!\p{L})SOLD[^\p{L}\p{N}]*$/u;
/** What "not available" or "የለም" is often about instead of the product. */
const OTHER_THING = /sizes?|colou?rs?|deliver|shipping|exchange|return|refund|discount|available in |credit|install?ment|negotia|warranty|kutir|ሳይዝ|ቁጥር|ቀለም|ቅናሽ|ድርድር|መመለስ|መቀየር|ለውጥ|ዱቤ|ማድረ|ዴሊቨሪ/i;
const ABOUT_SOLD_OUT = words('this|the|item|product|one|it|is|are|now|currently|already|sorry|all|completely|temporarily|for|stock|ሁሉም|አሁን|ለጊዜው|እቃው');
/** Words of job adverts and giveaways. Such a product is kept, with a note, since it may well be one. */
const DOUBTFUL = /give ?away|vacancy|hiring|salary|ደመወዝ|ደሞዝ|ቅጥር/i;
/** A whole line, or a whole name, that only draws attention. */
const HEADLINE = /^(?:(?:brand )?new (?:arrivals?|stock|collection)|just arrived|(?:price )?drop|(?:(?:big|huge|flash|holiday|mega|new year) )?(?:sale|discount|offer|promo(?:tion)?)s?|special offer|only \d+(?: pieces?| pcs)?(?: left)?|hurry(?: up)?|limited (?:stock|offer|time)|(?:now )?available(?: now)?|back in stock|good (?:morning|afternoon|evening)(?: (?:all|everyone|dear customers))?|(?:hello|hi|hey|dear)(?: (?:dear|all|everyone|customers?|family))*|happy (?:new year|holidays?|easter|eid|christmas|meskel|timket|enkutatash)(?: (?:to )?(?:all|everyone))?|ሰላም(?: ለሁላችሁ| ውድ ደንበኞቻችን| ደንበኞቻችን)?|እንኳን (?:[\p{L}\p{M} ]* )?(?:አደረሳችሁ|አደረሰን)|እንኳን ደህና መጣችሁ|መልካም (?:በዓል|አዲስ ዓመት|ቀን|ገና|ፋሲካ)|አዲስ(?: እቃ)?(?: ገብቷል)?|ቅናሽ)$/iu;
/** A name that only says which one: a size, an amount, or how many are bought. */
const VARIANT = /^(?:(?:size|ሳይዝ|ቁጥር)\s*)?(?:\d+(?:\.\d+)?\s*(?:gb|tb|ml|l|lt|liters?|litres?|ሊትር|kg|ኪሎ|g|gm|grams?|ግራም|ሚሊ|cm|inch)|\d{1,2}(?:\s*[-–]\s*\d{1,2})?|x{0,3}[sl]|m|small|medium|large|extra large|retail|wholesale|ችርቻሮ|ጅምላ)$/iu;
const MILLION = /(\d+(?:\.\d+)?)\s*(?:(?:million|mln)(?!\p{L})|ሚሊዮን|ሚልዮን)/giu; // not "mil": that is millilitres
const FREE_DELIVERY = /(?:with |plus |and )?(?:free (?:home )?(?:delivery|shipping)|(?:delivery|shipping) (?:is )?(?:free|included))|ነ[ጻፃ] (?:ማድረሻ|ዴሊቨሪ)|(?:ማድረሻ|ዴሊቨሪ) ነ[ጻፃ]/giu;
/** Terms of sale with their own amounts. Only these words are taken out: the rest of the line may name a product. */
const TERMS = /(?:free )?(?:(?:delivery|shipping|transport)(?!\p{L})[^,;\n\d]{0,30}?|orders? )(?:above|over|more than) (?:etb |birr )?(?:\d[\d,]*\s*(?:birr|etb|ብር)|\d[\d,]{2,})|(?:advance payment|pre-?payment|ቅድመ ?ክፍያ|ቅድሚያ ክፍያ)(?:\s*(?:of|is|[:=–—-])?\s*\d[\d,]*(?:\s*(?:birr|etb|ብር))?)?(?:\s*(?:is )?(?:required|ያስፈልጋል))?/giu;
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
/** The same for every way of writing a name. */
export const keyOf = (name) => name.toLowerCase().replace(NOT_IN_KEY, ' ').replace(/\s+/g, ' ').trim() || name.trim();

/** Amounts in a line, or null when it names no price. `pure` is a list without any currency. */
function priceOf(line, pure) {
  const money = moneyIn(line);
  const bare = bareNumbersIn(line);
  if (money.length) {
    const { value, currency } = money[0];
    // "5000 now 4500 birr" and "650-800 birr" name two prices
    const others = bare.filter((n) => n.value >= 100 && n.value >= value / 5);
    const amounts = [...new Set([...others, ...money].map((m) => m.value))];
    const range = RANGE.test(line.slice(Math.max(0, money[0].index - 12), money[0].index + money[0].text.length + 12)) && bare.length > 0 && bare[0].value >= value / 5;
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
  const bareRange = RANGE.test(before.slice(-8) + last.text) && bare.length > 1 && bare.at(-2).value >= last.value / 5 && /\d\s*\D{1,6}$/.test(before);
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

/** Whether a line with words like "sold out" says that of the product. `title` is true for a product's first line. */
function saysSoldOut(line, price, title, name) {
  if (SOLD_ALONE.test(line)) return true;
  if (!SOLD_OUT.test(line)) return false;
  const afterPrice = price && line.slice(line.lastIndexOf(price.texts[0]) + price.texts[0].length);
  if (afterPrice && !/\p{L}/u.test(afterPrice.replace(SOLD_OUT, ''))) return true; // "2000 birr SOLD OUT"
  let rest = line.replace(SOLD_OUT, ' ');
  for (const text of price?.texts ?? []) rest = rest.replace(text, ' ');
  rest = rest.replace(PRICE, ' ');
  const nameWords = new Set(keyOf(name).split(' '));
  const more = keyOf(rest.replace(ABOUT_SOLD_OUT, ' ')).split(' ').filter((word) => !nameWords.has(word));
  return letters(more.join('')) < 3 || ((title || !!price) && !OTHER_THING.test(rest));
}

/** The size or option a priced line is about, or ''. */
function variantIn(line, price) {
  let rest = line;
  for (const text of price.texts) rest = rest.replace(text, ' ');
  const label = tidy(rest.replace(PRICE, ' '));
  if (!VARIANT.test(label)) return '';
  // "S 500 birr" alone stays one product with more than one price; "S - 500 birr" names it
  return /^[sml]$/i.test(label) && !/^[^\p{L}]*[sml]\s*[-–—:=]/iu.test(line) ? '' : label;
}

/** Only reads, saves nothing: [{ name, description, price, currency, is_available, note }] */
export function readProducts(text) {
  const lines = text.replace(/\r\n?/g, '\n').normalize('NFKC').split('\n').map((l) => l.slice(0, MAX_LINE)); // long lines are slow to search
  const pure = !lines.some((l) => moneyIn(l).length || has(PRICE, l));
  const found = [];
  let waiting = []; // lines of a product whose price has not come yet
  let current = null; // lines right after a price still belong to it
  let last = null; // the latest product of this post
  let base = null; // the product whose sizes or options are being listed: { name, sure }
  let soldOut = false;
  let headline = ''; // the name of a price that nothing else names
  const forget = () => { waiting = []; current = null; base = null; soldOut = false; headline = ''; };
  const add = (product) => {
    found.push(product);
    current = last = product;
    waiting = [];
    soldOut = false;
  };

  for (const [index, original] of lines.entries()) {
    let line = original.replace(POST_HEADER, '').replace(/#[\p{L}\p{N}_]+/gu, ' ').replace(LIST_NUMBER, '')
      .replace(MILLION, (_, number) => String(Math.round(number * 1e6)));
    if (POST_HEADER.test(original)) { forget(); last = null; }
    line = line.replace(TERMS, ' ').replace(FREE_DELIVERY, ' ');
    if (!tidy(line)) {
      if (!original.trim()) current = null;
      continue;
    }

    let price = priceOf(line, pure);
    // "Jebena 450 birr, delivery 100 birr": the price is what stands before the fee
    const before = line.slice(0, Math.max(0, line.search(FEE)));
    if (price && moneyIn(before).length && /(?:[,;+|(–-]|\s(?:and|plus))\s*$/i.test(before)) {
      line = before;
      price = priceOf(line, pure);
    }

    const isSoldOut = saysSoldOut(line, price, !current && !waiting.length, current?.name ?? waiting[0] ?? '');
    if (isSoldOut && !price) {
      const rest = tidy(line.replace(SOLD_OUT, ' ').replace(SOLD_ALONE, ' ').replace(ABOUT_SOLD_OUT, ' '));
      const next = lines[index + 1] ?? '';
      // On its own after a product, with nothing right below it, it is about that product
      const about = current ?? (!waiting.length && (!next.trim() || POST_HEADER.test(next)) ? last : null);
      if (about) about.is_available = false; else soldOut = true;
      if (letters(rest) < 3 || about) continue;
    }

    const asks = !price && ASK_FOR_PRICE.test(line);
    if (price || asks) {
      const labelled = PRICE_FIRST.test(line);
      if (price && !labelled && FEE.test(line)) continue;
      const gone = isSoldOut || soldOut;
      const variant = price ? variantIn(line, price) : '';
      if (variant) {
        if (waiting.length) base = { name: waiting[0], lines: waiting.slice(1), sure: true };
        if (base) {
          const product = makeProduct(`${base.name} ${variant}`, base.lines, price, gone);
          if (!base.sure) Object.assign(product, { price: null, note: `Check the name: is this still ${base.name}?` });
          add(product);
        } else if (current) {
          Object.assign(current, { price: null, note: 'More than one price' });
        } else {
          add(Object.assign(makeProduct(variant, [], price, gone), { price: null, note: 'The name of the product is missing' }));
        }
        continue;
      }
      let own = labelled || asks ? '' : nameIn((isSoldOut ? line.replace(SOLD_ALONE, ' ') : line).replace(SOLD_OUT, ' '), price);
      const attention = HEADLINE.test(own) ? own : '';
      if (attention) own = '';
      // What may be a job advert or a giveaway is kept, for a person to judge
      const flag = (product) => (DOUBTFUL.test(`${product.name}\n${line}`) ? Object.assign(product, { note: product.note || 'May not be a product: check it' }) : product);
      if (own) {
        base = null;
        const product = flag(makeProduct(own, [], price, gone));
        if (DOUBTFUL.test(waiting[0] ?? '')) product.note ||= 'May not be a product: check it';
        add(product);
      } else if (waiting.length) {
        base = null;
        add(flag(makeProduct(waiting[0], waiting.slice(1), price, gone)));
      } else if (current && price) {
        // A second price for the same product, such as one for each size
        Object.assign(current, { price: null, note: 'More than one price' });
      } else if (price && (attention || headline)) {
        add(Object.assign(makeProduct(attention || headline, [], price, gone), { note: 'The name of the product is missing' }));
      }
      continue;
    }

    if (CONTACT.test(line) || FEE.test(line)) continue;
    const plain = tidy(isSoldOut ? line.replace(SOLD_OUT, ' ') : line);
    if (letters(plain) < 2) continue;
    if (HEADLINE.test(plain)) { headline = plain; continue; }
    if (base) base.sure = false; // it may be the name of the next product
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
