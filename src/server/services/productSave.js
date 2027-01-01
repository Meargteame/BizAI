import { sameName } from './productImport.js';

/**
 * Adds products, all or none. One with a known name gets the new price instead
 * of a copy; without a price, it keeps the one it has. With `knownOnly` a
 * product is only updated, never added. A new description takes the place of an
 * imported one, but never of what the owner has written.
 *
 * Resolves to { added, updated }: rows after the change, `updated` also with
 * `before`, the price, availability and description they had, and with
 * `keptDescription` when the new details were not taken over. One that was sold
 * out and is offered again is not counted until the owner says how many.
 */
export async function saveProducts(trx, businessId, products) {
  // One at a time for each shop, so that the same products sent twice are added once
  await trx('businesses').where({ id: businessId }).forUpdate().first('id');
  const columns = ['id', 'name', 'price', 'currency', 'is_available', 'image_url', 'description', 'imported_description'];
  const known = await trx('products').where({ business_id: businessId }).select(columns);
  const added = [];
  const updated = [];
  for (const p of products) {
    const is_available = p.is_available !== false;
    const at = known.findIndex((k) => sameName(k.name, p.name));
    if (at >= 0) {
      const { price, currency, is_available: wasAvailable, description, imported_description } = known[at];
      const details = p.description?.trim() || null;
      const isOwners = !!description && description !== imported_description;
      const isNews = !!details && details !== description && details !== imported_description;
      [known[at]] = await trx('products').where({ id: known[at].id, business_id: businessId })
        .update({ is_available, updated_at: new Date(), ...(is_available && { stock: trx.raw('case when is_available and stock > 0 then stock end') }), ...(p.price !== null && { price: p.price, currency: p.currency }), ...(isNews && !isOwners && { description: details, imported_description: details }) }).returning(columns);
      updated.push({ ...known[at], before: { price, currency, is_available: wasAvailable, description }, ...(isNews && isOwners && { keptDescription: details }) });
    } else if (!p.knownOnly) {
      const [row] = await trx('products').insert({
        business_id: businessId, name: p.name.trim(), description: p.description?.trim() || null, imported_description: p.description?.trim() || null, price: p.price, currency: p.currency, is_available,
      }).returning(columns);
      known.push(row);
      added.push(row);
    }
  }
  return { added, updated };
}
