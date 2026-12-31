/**
 * Checks the amounts in an AI reply against what the shop itself wrote, so
 * that an invented price, total or discount never reaches a customer.
 *
 * It is strict on purpose. A correct reply that is refused costs one more
 * attempt; a wrong price costs the shop money or a customer.
 */

const NUMBER = String.raw`(?:\d{1,3}(?:[,\u00a0\u202f]\d{3})+(?!\d)|\d+)(?:\.\d+)?`;
const THOUSAND = String.raw`(?:\s*(?:k|ሺህ|ሺ|shih?|thousand)(?![a-z]))`;
const BIRR = String.raw`(?:(?:ethiopian|የኢትዮጵያ)\s+)?(?:etb|birr?(?:un?|och|s)?|brr?|ብር|ብሩ)(?![a-z])`;
const FOREIGN = {
  USD: String.raw`us\$|\$|usd|dollars?|ዶላር`,
  EUR: String.raw`€|eur(?:os?)?|ዩሮ`,
  GBP: String.raw`£|gbp|pounds?|ፓውንድ`,
  SAR: String.raw`sar|riyals?|ሪያል`,
  AED: String.raw`aed|dirhams?|ድርሃም`,
};
const FOREIGN_WORDS = Object.values(FOREIGN).map((words) => `(?:${words})(?![a-z])`).join('|');
const CURRENCY = `(?:${BIRR}|${FOREIGN_WORDS})`;

const MONEY = new RegExp(`(${NUMBER})(${THOUSAND})?\\s*(${CURRENCY})|(?<![a-z])(${CURRENCY})\\.?\\s*(${NUMBER})(${THOUSAND})?`, 'giu');
const PERCENT = /(\d+(?:\.\d+)?)\s*(?:%|percent|per cent|በመቶ|ፐርሰንት|bemeto)/giu;
/** Prices in words, such as "ሁለት መቶ ብር", cannot be compared with anything. */
const PRICE_IN_WORDS = new RegExp(String.raw`(?:hundred|thousand|መቶ|ሺህ|ሺ|(?<![a-z])(?:meto|shih?))\s+(?:and\s+)?${BIRR}`, 'giu');
const NOT_AMOUNTS = [
  /https?:\/\/\S+/gi,
  /(?:\+|(?<!\d)0)\d[\d\s()-]{6,}\d/g, // phone numbers
  /\d{7,}/g,
  /\d{1,2}:\d{2}/g, // times
  /\d{1,4}[/-]\d{1,2}[/-]\d{1,4}/g, // dates
  /(?<!\d)20[1-4]\d(?!\d)/g, // years, in both calendars
  new RegExp(`${NUMBER}\\s*(?:%|ml|l|g|gr|gm|gram|kg|cm|mm|m|gb|tb|mb|mah|w|v|inch|ግራም|ሚሊ|ሴሜ)(?![a-z])`, 'giu'), // sizes
];
const PRICE_WORDS = /price|cost|fee|charge|pay|deposit|ዋጋ|ክፍያ|ቀብድ|(?<![a-z])waga/i;
/** What an amount in the shop's texts can be for, besides a product. */
const FEE_WORDS = /deliver|shipping|transport|fee|charge|deposit|advance|ማድረሻ|ማድረስ|ማጓጓዣ|ዴሊቨሪ|ዲሊቨሪ|ክፍያ|ቀብድ|(?<![a-z])(?:madresha|kefya|kebd)/i;
const TOTAL_WORDS = /total|altogether|together|both|sum|plus|including|[+=]|ድምር|ጠቅላላ|አጠቃላይ|ሁለቱ|ሁሉም|ጨምሮ|ጋር|dimir|chemro|hulet?um?(?![a-z])/i;

/** Smaller numbers without a currency are quantities, sizes or list numbers. */
const SMALLEST_BARE_PRICE = 100;
const LARGEST_QUANTITY = 100;

const QUANTITY_WORDS = [
  [2, /(?<![a-z])(?:two|hulet)(?![a-z])|ሁለት/i], [3, /(?<![a-z])(?:three|sost)(?![a-z])|ሦስት|ሶስት/i],
  [4, /(?<![a-z])(?:four|arat)(?![a-z])|አራት/i], [5, /(?<![a-z])(?:five|amist)(?![a-z])|አምስት/i],
  [6, /(?<![a-z])(?:six|sidist)(?![a-z])|ስድስት/i], [7, /(?<![a-z])(?:seven|sebat)(?![a-z])|ሰባት/i],
  [8, /(?<![a-z])(?:eight|simint)(?![a-z])|ስምንት/i], [9, /(?<![a-z])(?:nine|zetegn)(?![a-z])|ዘጠኝ/i],
  [10, /(?<![a-z])(?:ten|asir)(?![a-z])|አስር|ዐሥር/i], [12, /(?<![a-z])(?:dozen|derzen)(?![a-z])|ደርዘን/i],
];

const toNumber = (digits, thousand) => Number(digits.replace(/[^\d.]/g, '')) * (thousand ? 1000 : 1);
const same = (a, b) => Math.abs(a - b) < 0.005;

function currencyCode(word) {
  for (const [code, words] of Object.entries(FOREIGN)) {
    if (new RegExp(`^(?:${words})$`, 'iu').test(word)) return code;
  }
  return 'ETB';
}

/** Amounts written with a currency: [{ value, currency, text, index }] */
export function moneyIn(text) {
  return [...text.matchAll(MONEY)].map((m) => ({
    value: toNumber(m[1] ?? m[5], m[2] ?? m[6]),
    currency: currencyCode(m[3] ?? m[4]),
    text: m[0].trim(),
    index: m.index,
  }));
}

/** Numbers without a currency that are not a time, date, phone number or size. */
export function bareNumbersIn(text) {
  const rest = [MONEY, PERCENT, ...NOT_AMOUNTS].reduce((left, pattern) => left.replace(pattern, ' ; '), text);
  return [...rest.matchAll(new RegExp(`(?<![a-z\\d.])(${NUMBER})(${THOUSAND})?`, 'giu'))]
    .map((m) => ({ value: toNumber(m[1], m[2]), text: m[0].trim() }));
}

const percentsIn = (text) => [...text.matchAll(PERCENT)].map((m) => ({ value: Number(m[1]), text: m[0] }));
const allNumbersIn = (text) => [...text.matchAll(new RegExp(NUMBER, 'gu'))].map((m) => toNumber(m[0]));
const plain = (text) => text.toLowerCase().replace(/\s+/g, ' ');
const sentencesIn = (text) => text.split(/\n|[.!?](?=\s|$)|[።፧;]/).filter((s) => s.trim());

/** Amounts the shop wrote as prices, such as both ends of "100 to 200 birr". */
function pricesWrittenIn(text) {
  return sentencesIn(text).flatMap((sentence) => {
    const money = moneyIn(sentence);
    if (!money.length && !PRICE_WORDS.test(sentence)) return [];
    const bare = bareNumbersIn(sentence).filter(({ value }) => value >= 10).map(({ value }) => ({ value, currency: null }));
    return [...money, ...bare].map((amount) => ({ ...amount, sentence: plain(sentence) }));
  });
}

function quantitiesIn(text) {
  const written = bareNumbersIn(text).map((n) => n.value).filter((n) => Number.isInteger(n) && n > 1 && n <= LARGEST_QUANTITY);
  const inWords = QUANTITY_WORDS.filter(([, word]) => word.test(text)).map(([n]) => n);
  return [...new Set([1, ...written, ...inWords])].slice(0, 12);
}

/** "Guji Blend (500g)" is also written as "Guji Blend". */
function namesOf(product) {
  const full = plain(product.name).trim();
  return [...new Set([full, full.replace(/\s*\([^)]*\)\s*$/, '')])].filter((name) => name.length > 1);
}

/** A name inside a longer word is not that product: "Hat" in "that". Amharic puts prefixes before a name, so only Latin letters count. */
const wholeName = (name) => new RegExp(`(?<![a-z\\d])${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'gu');

/**
 * The amounts in a sentence, and which products each could be the price of.
 * Longer names are matched first, so "Coffee beans" is not also taken for
 * "Coffee".
 */
function clausesOf(sentence, products) {
  let text = plain(sentence);
  const named = [];
  const FIRST_MARK = 0xe000; // characters without a meaning, so they survive the split below
  for (const name of [...new Set(products.flatMap(namesOf))].sort((a, b) => b.length - a.length)) {
    if (!wholeName(name).test(text)) continue;
    text = text.replace(wholeName(name), String.fromCharCode(FIRST_MARK + named.length));
    named.push(products.filter((p) => namesOf(p).includes(name)));
  }
  // A comma inside a number does not end a clause.
  const clauses = text.split(/,(?!\d{3})|፣|\s(?:and|or|but|እና|ወይም|ግን|ena|weyim|gin)\s/u).map((clause) => ({
    text: clause,
    money: moneyIn(clause),
    products: named.filter((_, i) => clause.includes(String.fromCharCode(FIRST_MARK + i))).flat(),
  }));
  // "The dress, which is cotton, costs 500 birr": the amount belongs to a
  // product from another clause, unless that one has an amount of its own.
  const unpriced = clauses.filter((c) => !c.money.length).flatMap((c) => c.products);
  return clauses.map((c) => ({
    ...c, sentence, inSentence: named.flat(), candidates: [c.products, unpriced, products].find((list) => list.length) || [],
  }));
}

const UNDER = new RegExp([
  String.raw`(?<![a-z])(?:under|below|less than|cheaper than)\s+(?:${BIRR}\s*)?(${NUMBER})(?:\s*${BIRR})?`,
  String.raw`ከ\s*(${NUMBER})\s*(?:${BIRR})?\s*(?:በታች|ያነሰ|የሚያንስ)`,
].join('|'), 'giu');

/**
 * Leaves out "under 1500 birr" when it only repeats the limit the customer
 * asked for. The reply must then name a real price, and every price and
 * product in it must be below the limit, so it can never be a discount.
 */
function withoutLimits(reply, asked, priced) {
  const limits = allNumbersIn(asked);
  const rest = reply.replace(UNDER, ' ');
  const money = moneyIn(rest);
  const named = priced.filter((p) => namesOf(p).some((name) => plain(rest).includes(name)));
  if (!money.some((m) => priced.some((p) => p.currency === m.currency && same(p.price, m.value)))) return reply;
  return reply.replace(UNDER, (phrase, english, amharic) => {
    const limit = toNumber(english ?? amharic);
    const isTrue = limits.some((n) => same(n, limit)) && [...money.map((m) => m.value), ...named.map((p) => p.price)].every((n) => n < limit);
    return isTrue ? ' ' : phrase;
  });
}

/** Can the amount be reached by adding up these prices, each times a quantity? */
function isTotalOf(amount, prices, quantities) {
  let sums = new Set([0]);
  for (const price of [...new Set(prices)].slice(0, 8)) {
    const next = new Set(sums);
    for (const sum of sums) {
      for (const quantity of quantities) if (sum + price * quantity <= amount + 0.005) next.add(sum + price * quantity);
    }
    if (next.size > 5000) return false;
    sums = next;
  }
  return [...sums].some((sum) => sum > 0 && same(sum, amount));
}

/**
 * Returns the amounts in the reply that the shop's data does not support, as
 * they were written but in small letters. An empty list means that the reply may be sent.
 *
 *   products   [{ name, price, currency, description }]
 *   texts      other text by the shop, such as FAQs and policies
 *   ownerSaid  what the owner wrote in this conversation; they set the price
 *   asked      what the customer wrote. Only used for quantities and limits: an
 *              amount the customer names is never a price ("500 birr, deal?")
 */
export function findWrongAmounts(fullReply, { products, texts = [], ownerSaid = [], asked = '', currency = 'ETB' }) {
  const priced = products
    .filter((p) => p.price !== null && p.price !== undefined)
    .map((p) => ({ name: p.name, price: Number(p.price), currency: (p.currency || currency).toUpperCase() }));
  const reply = withoutLimits(fullReply, asked, priced);
  const shopTexts = [...texts, ...products.map((p) => p.description || '')];
  const written = shopTexts.flatMap(pricesWrittenIn);
  const agreed = ownerSaid.flatMap(allNumbersIn);
  const quantities = quantitiesIn(`${asked}\n${reply}`);
  const problems = new Set();

  const isPriceOf = (money, product) => product.currency === money.currency
    && quantities.some((q) => same(product.price * q, money.value));

  const isWritten = (money, clause) => {
    const matches = written.filter((w) => (w.currency === null || w.currency === money.currency)
      && (clause.products.length ? [1] : quantities).some((q) => same(w.value * q, money.value)));
    if (!clause.products.length || FEE_WORDS.test(clause.text)) return matches.length > 0;
    // "The dress is 200 birr" is wrong when 200 birr is only the delivery fee.
    return matches.some((w) => clause.products.some((p) => namesOf(p).some((name) => w.sentence.includes(name))));
  };

  const known = [];
  const unknown = [];
  for (const sentence of sentencesIn(reply)) {
    for (const clause of clausesOf(sentence, priced)) {
      for (const money of clause.money) {
        const isKnown = agreed.some((n) => same(n, money.value)) || isWritten(money, clause)
          || clause.candidates.some((p) => isPriceOf(money, p));
        if (isKnown) known.push(money);
        else unknown.push({ money, clause });
      }
    }
  }
  for (const { money, clause } of unknown) {
    const parts = [...known, ...clause.inSentence.map((p) => ({ value: p.price, currency: p.currency }))]
      .filter((part) => part.currency === money.currency).map((part) => part.value);
    if (!TOTAL_WORDS.test(clause.sentence) || !isTotalOf(money.value, parts, quantities)) problems.add(money.text);
  }

  const shopNumbers = [
    ...priced.flatMap((p) => quantities.map((q) => p.price * q)),
    ...[...shopTexts, ...products.map((p) => p.name)].flatMap(allNumbersIn),
    ...agreed,
    ...known.map((k) => k.value),
  ];
  for (const { value, text } of bareNumbersIn(reply)) {
    if (value >= SMALLEST_BARE_PRICE && !shopNumbers.some((n) => same(n, value))) problems.add(text);
  }

  const shopPercents = [...shopTexts, ...ownerSaid].flatMap(percentsIn);
  for (const { value, text } of percentsIn(reply)) {
    if (value !== 100 && !shopPercents.some((p) => same(p.value, value))) problems.add(text); // 100% cotton
  }

  for (const [text] of reply.replace(MONEY, ' ').matchAll(PRICE_IN_WORDS)) problems.add(text);
  return [...problems];
}
