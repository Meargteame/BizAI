const knex = require('knex');
const { types } = require('pg');
const config = require('../config');

// Return DATE columns as plain "YYYY-MM-DD". The default converts them to a
// timestamp, which moves the day whenever the server is not on UTC.
types.setTypeParser(types.builtins.DATE, (value) => value);

const db = knex({
  client: 'pg',
  connection: config.databaseUrl,
  pool: {
    min: 2,
    max: 10,
  },
});

module.exports = db;
