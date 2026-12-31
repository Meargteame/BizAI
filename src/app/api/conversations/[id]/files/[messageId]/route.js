import db from '#server/db/connection.js';
import { member } from '#server/auth.js';
import { fail, route } from '#server/http.js';
import { isUuid } from '#server/lib/tenant.js';
import * as telegram from '#server/services/telegram.js';

const MAX_BYTES = 4 * 1024 * 1024; // Vercel sends no more than 4.5 MB

/** Types that a browser only shows or plays. A customer's web page, for example, must never run on this site. */
const SAFE = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf', 'audio/ogg', 'audio/mpeg', 'audio/mp4', 'video/mp4'];
const TYPES = { photo: 'image/jpeg', voice: 'audio/ogg', video_note: 'video/mp4' };

/** A photo or file from the chat. It stays with Telegram and is only passed through. */
export const GET = route(member, async (req) => {
  const { id, messageId } = req.params;
  const message = isUuid(messageId) && await db('messages as m').join('conversations as c', 'c.id', 'm.conversation_id')
    .where({ 'm.id': messageId, 'c.id': id, 'c.business_id': req.businessId }).first('m.attachment');
  if (!message?.attachment) return fail(404, 'File not found');
  const { kind, file_id: fileId, bot_id: botId, mime } = message.attachment;
  const bytes = await telegram.download(req.businessId, botId, fileId, MAX_BYTES);
  if (!bytes) return fail(404, 'This file cannot be loaded. It may be too large, or belong to a bot that is no longer connected.');
  const type = TYPES[kind] || mime;
  return new Response(bytes, { headers: {
    'Content-Type': SAFE.includes(type) ? type : 'application/octet-stream',
    'Content-Disposition': 'attachment',
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'private, max-age=3600',
  } });
}, 'The file could not be loaded. Please try again.');
