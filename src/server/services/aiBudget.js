/**
 * Daily AI budget per business, and the share of it one visitor may use.
 *
 * A call first reserves its worst-case cost in one atomic statement, then
 * settles to the real cost. Parallel requests therefore cannot slip past the
 * limit together, and a crash leaves the budget over-counted, never under.
 */
import config from '../config.js';
import db from '../db/connection.js';
import { localDate } from '../lib/time.js';
import { aiTerms } from './shopStatus.js';

/** Published USD prices per million tokens [input, output], checked 2026-12-27. */
const MODEL_PRICES = {
  'gemini-3.5-flash-lite': [0.30, 2.50],
  'gemini-3.1-flash-lite': [0.25, 1.50],
  'gemini-3.6-flash': [1.50, 7.50],
};
// Used only for the limit when a model's price is unknown: assume it is expensive.
const UNKNOWN_MODEL_PRICE = [5, 25];

/** Rolls a reservation back; the message says which limit was reached. */
class Refused extends Error {}

const isPriceKnown = () => config.llmModel in MODEL_PRICES;

function costOf({ inputTokens, outputTokens }) {
  const [input, output] = MODEL_PRICES[config.llmModel] || UNKNOWN_MODEL_PRICE;
  return (inputTokens * input + outputTokens * output) / 1e6;
}

/**
 * Returns { reservation }, or { refused: 'daily_budget' | 'visitor_budget' }.
 * `visitor` is a key from lib/visitor.js, or null for the business's own staff.
 */
async function reserve(businessId, visitor, promptBytes, maxOutputTokens, limit = config.aiDailyBudgetUsd) {
  // Text never has more tokens than bytes; digits come close to one each.
  const amount = costOf({ inputTokens: promptBytes, outputTokens: maxOutputTokens });
  if (amount > limit) return { refused: 'daily_budget' };

  const day = localDate();
  const cost = amount.toFixed(6);
  let firstToday = false;
  try {
    await db.transaction(async (trx) => {
      // The visitor comes first, so someone over their share never locks the
      // row every other customer of the business needs.
      if (visitor) {
        // Compares what is already used, not used plus this call. A small
        // budget then still answers everyone, and a visitor can go over their
        // share by one call at most.
        const { rows } = await trx.raw(
          `insert into ai_visitor_usage (business_id, day, visitor_key, cost_usd) values (?, ?, ?, ?)
           on conflict (business_id, day, visitor_key) do update
             set cost_usd = ai_visitor_usage.cost_usd + excluded.cost_usd
             where ai_visitor_usage.cost_usd < ?
           returning 1`,
          [businessId, day, visitor, cost, (limit * config.aiVisitorBudgetPercent) / 100]
        );
        if (!rows.length) throw new Refused('visitor_budget');
      }
      const { rows } = await trx.raw(
        `insert into ai_daily_usage (business_id, day, cost_usd) values (?, ?, ?)
         on conflict (business_id, day) do update
           set cost_usd = ai_daily_usage.cost_usd + excluded.cost_usd
           where ai_daily_usage.cost_usd + excluded.cost_usd <= ?
         returning (xmax = 0) as inserted`,
        [businessId, day, cost, limit]
      );
      if (!rows.length) throw new Refused('daily_budget');
      firstToday = rows[0].inserted;
    });
  } catch (err) {
    if (err instanceof Refused) return { refused: err.message };
    throw err;
  }

  if (firstToday) {
    await db('ai_visitor_usage').where({ business_id: businessId }).where('day', '<', day).del()
      .catch((err) => console.error('AI visitor usage cleanup error:', err.message));
  }
  return { reservation: { businessId, visitor, day, amount } };
}

/** Replace a reservation with what the call really cost. */
async function settle({ businessId, visitor, day, amount }, actual) {
  const change = { cost_usd: db.raw('greatest(0, cost_usd + ?::numeric)', [(actual - amount).toFixed(6)]) };
  try {
    await db('ai_daily_usage').where({ business_id: businessId, day }).update(change);
    if (visitor) await db('ai_visitor_usage').where({ business_id: businessId, day, visitor_key: visitor }).update(change);
  } catch (err) {
    // The reply is already paid for; keep the higher reserved amount.
    console.error('AI budget settle error:', err.message);
  }
}

async function status(businessId) {
  const row = await db('ai_daily_usage').where({ business_id: businessId, day: localDate() }).first('cost_usd');
  return {
    limit_usd: (await aiTerms(businessId)).dailyLimit,
    used_usd: Number(row?.cost_usd || 0),
    visitor_percent: config.aiVisitorBudgetPercent,
  };
}

export { isPriceKnown, costOf, reserve, settle, status };
