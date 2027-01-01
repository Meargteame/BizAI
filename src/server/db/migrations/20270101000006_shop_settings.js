/** What the seller sets for the shop window besides its design. */
export async function up(knex) {
  await knex.schema.alterTable('businesses', (t) => {
    t.string('shop_notice', 160);
    t.uuid('shop_first_product'); // no foreign key: products point at businesses already. One that is gone is ignored
    t.specificType('shop_hidden', 'text[]').notNullable().defaultTo(knex.raw(`'{}'`)); // ids of SHOP_DETAILS
  });
}

export async function down(knex) {
  await knex.schema.alterTable('businesses', (t) => t.dropColumns('shop_notice', 'shop_first_product', 'shop_hidden'));
}
