import { member, ownerOnly } from '#server/auth.js';
import { route } from '#server/http.js';
import { ordersCsv } from '#server/services/exports.js';

/** The orders as a spreadsheet. */
export const GET = route(member, ownerOnly, async (req) => new Response(await ordersCsv(req.businessId), {
  headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="orders.csv"' },
}), 'The file could not be made. Please try again.');
