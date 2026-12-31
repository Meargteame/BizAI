/** The message the AI is about to answer, so that a restart in between is noticed. See answerSoon.js. */
export async function up(knex) {
  await knex.schema.alterTable('conversations', (t) => {
    t.uuid('answer_due_for');
    t.timestamp('answer_due_at'); // by then it has been answered, or its server has died
  });
  await knex.raw('create index conversations_answer_due on conversations (answer_due_at) where answer_due_at is not null');
}

export async function down(knex) {
  await knex.schema.alterTable('conversations', (t) => t.dropColumns('answer_due_for', 'answer_due_at'));
}
