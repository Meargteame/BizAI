const db = require('../db/connection');

/**
 * Query for conversations in which someone wrote since `since`. Channel chats
 * stay open for months, so the date a conversation started says little.
 */
function activeConversations(businessId, since) {
  return db('conversations as c')
    .join('messages as m', 'm.conversation_id', 'c.id')
    .where({ 'c.business_id': businessId, 'm.role': 'user' })
    .where('m.created_at', '>=', since);
}

module.exports = { activeConversations };
