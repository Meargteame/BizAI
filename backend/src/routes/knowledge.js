const express = require('express');
const db = require('../db/connection');
const { authenticate, resolveBusiness } = require('../middleware/auth');
const { uuidParam } = require('../lib/tenant');

const router = express.Router();
router.use(authenticate, resolveBusiness);
router.param('id', uuidParam);

// ── GET /api/knowledge ───────────────────────────
router.get('/', async (req, res) => {
  try {
    const docs = await db('knowledge_documents')
      .where({ business_id: req.businessId })
      .orderBy('created_at', 'desc');
    return res.json({ success: true, data: docs });
  } catch (err) {
    console.error('Get knowledge error:', err);
    return res.status(500).json({ success: false, error: 'Something went wrong' });
  }
});

// ── POST /api/knowledge ──────────────────────────
// Add a text-based knowledge document
router.post('/', async (req, res) => {
  try {
    const { title, content, document_type } = req.body;
    if (!title || !content) {
      return res.status(422).json({ success: false, error: 'Title and content are required' });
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

    return res.status(201).json({ success: true, data: doc });
  } catch (err) {
    console.error('Create knowledge error:', err);
    return res.status(500).json({ success: false, error: 'Something went wrong' });
  }
});

// ── GET /api/knowledge/:id ───────────────────────
router.get('/:id', async (req, res) => {
  try {
    const doc = await db('knowledge_documents')
      .where({ id: req.params.id, business_id: req.businessId })
      .first();
    if (!doc) return res.status(404).json({ success: false, error: 'Document not found' });

    const chunks = await db('knowledge_chunks')
      .where({ document_id: doc.id, business_id: req.businessId })
      .orderBy('chunk_index', 'asc');
    doc.chunks = chunks;

    return res.json({ success: true, data: doc });
  } catch (err) {
    console.error('Get knowledge doc error:', err);
    return res.status(500).json({ success: false, error: 'Something went wrong' });
  }
});

// ── PUT /api/knowledge/:id ───────────────────────
router.put('/:id', async (req, res) => {
  try {
    const doc = await db('knowledge_documents')
      .where({ id: req.params.id, business_id: req.businessId })
      .first();
    if (!doc) return res.status(404).json({ success: false, error: 'Document not found' });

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
    return res.json({ success: true, data: updated });
  } catch (err) {
    console.error('Update knowledge error:', err);
    return res.status(500).json({ success: false, error: 'Something went wrong' });
  }
});

// ── DELETE /api/knowledge/:id ────────────────────
router.delete('/:id', async (req, res) => {
  try {
    const doc = await db('knowledge_documents')
      .where({ id: req.params.id, business_id: req.businessId })
      .first();
    if (!doc) return res.status(404).json({ success: false, error: 'Document not found' });

    await db('knowledge_documents').where({ id: req.params.id, business_id: req.businessId }).del();
    return res.json({ success: true, message: 'Document deleted' });
  } catch (err) {
    console.error('Delete knowledge error:', err);
    return res.status(500).json({ success: false, error: 'Something went wrong' });
  }
});

/**
 * Split text into chunks for RAG indexing.
 * Uses paragraph splitting with a target chunk size.
 */
function splitIntoChunks(text, maxChunkLength = 500) {
  if (!text) return [];
  const paragraphs = text.split(/\n\s*\n/);
  const chunks = [];
  let current = '';

  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (!trimmed) continue;

    if (current.length + trimmed.length > maxChunkLength && current.length > 0) {
      chunks.push(current.trim());
      current = trimmed;
    } else {
      current += (current ? '\n\n' : '') + trimmed;
    }
  }
  if (current.trim()) chunks.push(current.trim());

  // If no paragraph splits, split by sentences
  if (chunks.length === 0 && text.trim()) {
    chunks.push(text.trim());
  }
  return chunks;
}

module.exports = router;
