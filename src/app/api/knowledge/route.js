import db from '#server/db/connection.js';
import { member } from '#server/auth.js';
import { fail, ok, route } from '#server/http.js';
import { splitIntoChunks } from '#server/lib/chunks.js';

export const GET = route(member, async (req) => {
  const docs = await db('knowledge_documents')
    .where({ business_id: req.businessId })
    .orderBy('created_at', 'desc');
  return ok(docs);
});

// Add a text-based knowledge document
export const POST = route(member, async (req) => {
  const { title, content, document_type } = req.body;
  if (!title || !content) {
    return fail(422, 'Title and content are required');
  }

  const [doc] = await db('knowledge_documents')
    .insert({
      business_id: req.businessId,
      title,
      content,
      document_type: document_type || 'text',
    })
    .returning('*');

  // Create chunks for RAG (simple splitting by paragraphs)
  const chunks = splitIntoChunks(content);
  for (let i = 0; i < chunks.length; i++) {
    await db('knowledge_chunks').insert({
      document_id: doc.id,
      business_id: req.businessId,
      content: chunks[i],
      chunk_index: i,
    });
  }

  return ok(doc, 201);
});
