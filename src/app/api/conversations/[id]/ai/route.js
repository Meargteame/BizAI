import { member } from '#server/auth.js';
import db from '#server/db/connection.js';
import { fail, ok, route, UserError } from '#server/http.js';
import { pauseEnd } from '#server/services/assistant.js';
import { answerWaitingCustomer } from '#server/services/inbox.js';

// Pause the AI in one conversation, or let it answer again
export const PUT = route(member, async (req) => {
  const { paused } = req.body;
  if (typeof paused !== 'boolean') return fail(422, '"paused" must be true or false');

  const ai_paused_until = paused ? pauseEnd() : null;
  const [conv] = await db('conversations')
    .where({ id: req.params.id, business_id: req.businessId, is_public: true })
    .update({ ai_paused_until })
    .returning('*');
  if (!conv) return fail(404, 'Conversation not found');

  if (!paused) {
    await answerWaitingCustomer(conv).catch((err) => {
      if (!(err instanceof UserError)) throw err;
      throw new UserError(err.status, `The AI is on again, but its answer was not delivered. ${err.message}`);
    });
  }
  return ok({ ai_paused_until });
});
