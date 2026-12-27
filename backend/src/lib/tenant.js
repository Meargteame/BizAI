/**
 * Tenant isolation helpers.
 *
 * Any record ID supplied by a caller must be proven to belong to the caller's
 * business before it is read, written or linked. A record owned by another
 * business is reported exactly like one that does not exist.
 */
const db = require('../db/connection');

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isUuid(value) {
  return typeof value === 'string' && UUID_RE.test(value);
}

/** Express `router.param('id', uuidParam)` handler: malformed IDs are a 404, not a database error. */
function uuidParam(req, res, next, id) {
  if (!isUuid(id)) return res.status(404).json({ success: false, error: 'Not found' });
  return next();
}

async function ownsRecord(table, id, businessId) {
  if (!isUuid(id)) return false;
  const row = await db(table).where({ id, business_id: businessId }).first('id');
  return !!row;
}

const REFERENCES = {
  customer_id: { table: 'customers', label: 'Customer' },
  lead_id: { table: 'leads', label: 'Lead' },
};

/**
 * Check the foreign keys in a request body. Returns an error message for the
 * first reference this business does not own, or null when all are fine.
 * Empty references are allowed; they mean "not linked".
 */
async function findForeignReference(businessId, refs) {
  for (const [field, { table, label }] of Object.entries(REFERENCES)) {
    const id = refs[field];
    if (id === undefined || id === null || id === '') continue;
    if (!(await ownsRecord(table, id, businessId))) return `${label} not found`;
  }
  return null;
}

module.exports = { isUuid, uuidParam, findForeignReference };
