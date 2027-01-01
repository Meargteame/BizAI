/**
 * Whether a shop can use Sellumi.ai right now: paused by the people who run the
 * platform, in its trial, paid or not. Prices come from the environment; without
 * them every shop is free and nothing here ever stops one.
 */
import config from '../config.js';
import db from '../db/connection.js';

const DAY = 24 * 60 * 60 * 1000;
/** A payment can be late by this much, since a person checks each one. */
export const GRACE_DAYS = 3;

/** What a month costs, or null while nobody has to pay. */
export const billing = () => (config.planPriceBirr && config.planPaymentInfo
  ? { price: config.planPriceBirr, trial_days: config.trialDays, payment_info: config.planPaymentInfo } : null);

/** Until when the shop has paid or tries it for free; null without an end. */
export function activeUntil({ paid_until: paid, trial_ends_at: trial }) {
  if (!billing()) return null;
  if (paid && trial) return paid > trial ? paid : trial;
  return paid || trial || null; // neither: the trial begins with the next daily job
}

/** Why the AI does not work for this shop: "paused", "unpaid" or null. */
export function shopProblem(shop) {
  if (shop.paused_at) return 'paused';
  const until = activeUntil(shop);
  return until && Date.now() > until.getTime() + GRACE_DAYS * DAY ? 'unpaid' : null;
}

/** What the owner sees of it. What the AI costs is not their business. */
export function describePlan(shop) {
  const until = activeUntil(shop);
  return {
    problem: shopProblem(shop), reason: shop.paused_at ? shop.pause_reason : null, contact: config.contactEmail || null,
    until, is_trial: !!until && !shop.paid_until, days_left: until ? Math.ceil((until - Date.now()) / DAY) : null, has_billing: !!billing(),
  };
}

const INTERNAL = ['ai_daily_limit_usd', 'pause_reason', 'paused_at', 'paid_until', 'trial_ends_at', 'reported_on', 'reminded_on'];
/** A business as its own pages get it. */
export const forOwner = (business) => ({ ...Object.fromEntries(Object.entries(business).filter(([key]) => !INTERNAL.includes(key))), plan: describePlan(business) });

/** Shops without a trial get one, also those from before prices existed. */
export async function startTrials() {
  if (!billing()) return;
  await db('businesses').whereNull('trial_ends_at').whereNull('paid_until')
    .update({ trial_ends_at: db.raw('now() + make_interval(days => ?)', [config.trialDays]) });
}

/** { problem, dailyLimit } for one AI call. */
export async function aiTerms(businessId) {
  const shop = await db('businesses').where({ id: businessId }).first('paused_at', 'paid_until', 'trial_ends_at', 'ai_daily_limit_usd');
  return { problem: shop ? shopProblem(shop) : null, dailyLimit: shop?.ai_daily_limit_usd === null || !shop ? config.aiDailyBudgetUsd : Number(shop.ai_daily_limit_usd) };
}
