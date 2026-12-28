/**
 * Split text into chunks for RAG indexing.
 * Uses paragraph splitting with a target chunk size.
 */
export function splitIntoChunks(text, maxChunkLength = 500) {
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
