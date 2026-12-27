/**
 * Daily AI budget per business.
 *
 * A call first reserves its worst-case cost in one atomic statement, then
 * settles to the real cost. Parallel requests therefore cannot slip past the
 * limit together, and a crash leaves the budget over-counted, never under.
 */
const config = require('../config');
const db = require('../db/connection');
const { localDate } = require('../lib/time');

/** Published USD prices per million tokens [input, output], checked 2026-12-27. */
const MODEL_PRICES = {
  'gemini-3.5-flash-lite': [0.30, 2.50],
  'gemini-3.1-flash-lite': [0.25, 1.50],
  'gemini-3.6-flash': [1.50, 7.50],
};
// Used only for the limit when a model's price is unknown: assume it is expensive.
const UNKNOWN_MODEL_PRICE = [5, 25];

const isPriceKnown = () => config.llmModel in MODEL_PRICES;

function costOf({ inputTokens, outputTokens }) {
  const [input, output] = MODEL_PRICES[config.llmModel] || UNKNOWN_MODEL_PRICE;
  return (inputTokens * input + outputTokens * output) / 1e6;
}

/** Returns a reservation, or null when the call could exceed today's budget. */
async function reserve(businessId, promptBytes, maxOutputTokens) {
  // Half a token per byte is deliberately high for both English and Amharic.
  const amount = costOf({ inputTokens: Math.ceil(promptBytes / 2), outputTokens: maxOutputTokens });
  const limit = config.aiDailyBudgetUsd;
  if (amount > limit) return null;

  const day = localDate();
  const { rows } = await db.raw(
    `insert into ai_daily_usage (business_id, day, cost_usd) values (?, ?, ?)
     on conflict (business_id, day) do update
       set cost_usd = ai_daily_usage.cost_usd + excluded.cost_usd
       where ai_daily_usage.cost_usd + excluded.cost_usd <= ?
     returning cost_usd`,
    [businessId, day, amount.toFixed(6), limit]
  );
  return rows.length ? { businessId, day, amount } : null;
}

/** Replace a reservation with what the call really cost. */
async function settle({ businessId, day, amount }, actual) {
  try {
    await db('ai_daily_usage')
      .where({ business_id: businessId, day })
      .update({ cost_usd: db.raw('greatest(0, cost_usd + ?::numeric)', [(actual - amount).toFixed(6)]) });
  } catch (err) {
    // The reply is already paid for; keep the higher reserved amount.
    console.error('AI budget settle error:', err.message);
  }
}

async function status(businessId) {
  const row = await db('ai_daily_usage').where({ business_id: businessId, day: localDate() }).first('cost_usd');
  return { limit_usd: config.aiDailyBudgetUsd, used_usd: Number(row?.cost_usd || 0) };
}

module.exports = { isPriceKnown, costOf, reserve, settle, status };
