import db from '#server/db/connection.js';
import { member } from '#server/auth.js';
import { fail, ok, route } from '#server/http.js';
import { splitIntoChunks } from '#server/lib/chunks.js';

export const GET = route(member, async (req) => {
  const doc = await db('knowledge_documents')
    .where({ id: req.params.id, business_id: req.businessId })
    .first();
  if (!doc) return fail(404, 'Document not found');

  const chunks = await db('knowledge_chunks')
    .where({ document_id: doc.id, business_id: req.businessId })
    .orderBy('chunk_index', 'asc');
  doc.chunks = chunks;

  return ok(doc);
});

export const PUT = route(member, async (req) => {
  const doc = await db('knowledge_documents')
    .where({ id: req.params.id, business_id: req.businessId })
    .first();
  if (!doc) return fail(404, 'Document not found');

  const { title, content } = req.body;
  const updates = { updated_at: new Date() };
  if (title !== undefined) updates.title = title;
  if (content !== undefined) {
    updates.content = content;
    // Re-chunk
    await db('knowledge_chunks').where({ document_id: doc.id, business_id: req.businessId }).del();
    const chunks = splitIntoChunks(content);
    for (let i = 0; i < chunks.length; i++) {
      await db('knowledge_chunks').insert({
        document_id: doc.id,
        business_id: req.businessId,
        content: chunks[i],
        chunk_index: i,
      });
    }
  }

  await db('knowledge_documents').where({ id: req.params.id, business_id: req.businessId }).update(updates);
  const updated = await db('knowledge_documents').where({ id: req.params.id, business_id: req.businessId }).first();
  return ok(updated);
});

export const DELETE = route(member, async (req) => {
  const doc = await db('knowledge_documents')
    .where({ id: req.params.id, business_id: req.businessId })
    .first();
  if (!doc) return fail(404, 'Document not found');

  await db('knowledge_documents').where({ id: req.params.id, business_id: req.businessId }).del();
  return Response.json({ success: true, message: 'Document deleted' });
});
