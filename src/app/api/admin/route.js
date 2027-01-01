import config from '#server/config.js';
import db from '#server/db/connection.js';
import { adminOnly, signedIn } from '#server/auth.js';
import { ok, route } from '#server/http.js';
import { listShops } from '#server/services/platformAdmin.js';
import { billing } from '#server/services/shopStatus.js';

/** Everything the page about all shops shows. */
export const GET = route(signedIn, adminOnly, async () => {
  const [shops, payments, feedback] = await Promise.all([
    listShops(),
    db('payments as p').join('businesses as b', 'b.id', 'p.business_id').where({ 'p.status': 'waiting' }).orderBy('p.created_at').select('p.*', 'b.name as shop'),
    db('feedback as f').join('businesses as b', 'b.id', 'f.business_id').leftJoin('users as u', 'u.id', 'f.user_id').whereNull('f.done_at').orderBy('f.created_at', 'desc').limit(200)
      .select('f.id', 'f.text', 'f.created_at', 'b.name as shop', 'u.name as person', 'u.email'),
  ]);
  return ok({ shops, payments, feedback, billing: billing(), ai_daily_limit_usd: config.aiDailyBudgetUsd });
});
