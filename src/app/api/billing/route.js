import db from '#server/db/connection.js';
import { member, ownerOnly } from '#server/auth.js';
import { fail, ok, route } from '#server/http.js';
import { later } from '#server/lib/later.js';
import { reportPayment, tellAdmins } from '#server/services/platformAdmin.js';
import { billing, describePlan } from '#server/services/shopStatus.js';

const COLUMNS = ['id', 'months', 'amount', 'reference', 'status', 'created_at'];

export const GET = route(member, ownerOnly, async (req) => ok({
  plan: describePlan(req.business), billing: billing(),
  payments: await db('payments').where({ business_id: req.businessId }).orderBy('created_at', 'desc').limit(12).select(COLUMNS),
}));

/** "I have paid." Someone checks it before it counts. */
export const POST = route(member, ownerOnly, async (req) => {
  const terms = billing();
  if (!terms) return fail(409, 'There is nothing to pay right now.');
  const payment = await reportPayment(req.business, terms.price, req.body);
  later(() => tellAdmins('Payment to check', `${req.business.name} says it has paid ${Number(payment.amount)} Birr for ${payment.months} month(s).\nReference: ${payment.reference}`)
    .catch((err) => console.error('Admin message error:', err.message)));
  return ok(Object.fromEntries(COLUMNS.map((c) => [c, payment[c]])), 201);
});
