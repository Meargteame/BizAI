const db = require('../db/connection');

/**
 * Query for conversations in which a customer wrote since `since`. Channel
 * chats stay open for months, so the date a conversation started says little.
 * The owner's own co-pilot chats are not public and do not count.
 */
function activeConversations(businessId, since) {
  return db('conversations as c')
    .join('messages as m', 'm.conversation_id', 'c.id')
    .where({ 'c.business_id': businessId, 'm.role': 'user', 'c.is_public': true })
    .where('m.created_at', '>=', since);
}

module.exports = { activeConversations };
