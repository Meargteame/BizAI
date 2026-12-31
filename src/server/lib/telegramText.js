const ATTACHMENTS = {
  photo: 'Photo', voice: 'Voice message', audio: 'Audio', video: 'Video', video_note: 'Video message', document: 'File', location: 'Location', contact: 'Contact',
};
const PHOTO_WIDTH = 1600;

const mapLink = (location) => (Number.isFinite(location?.latitude) && Number.isFinite(location?.longitude)
  ? `https://maps.google.com/?q=${location.latitude},${location.longitude}` : null);

/**
 * What someone sent, as text. The AI cannot see photos or hear voice messages,
 * but the owner should know that there was one. Null when there is nothing to
 * answer, such as a sticker or "Sara joined the group".
 */
export function telegramText(message) {
  if (typeof message?.text === 'string') return message.text;
  const kind = Object.keys(ATTACHMENTS).find((key) => message?.[key]);
  if (!kind && !message?.caption) return null;
  const more = message.caption || message.contact?.phone_number || mapLink(message.location);
  return `[${ATTACHMENTS[kind] || 'Attachment'}]${typeof more === 'string' && more ? ` ${more}` : ''}`;
}

const cut = (value, max) => (typeof value === 'string' ? value.slice(0, max) : null);

/** The file in a message, for messages.attachment, or null. Telegram keeps it; `botId` is the bot that can load it. */
export function telegramFile(message, botId) {
  const kind = ['photo', 'voice', 'audio', 'video', 'video_note', 'document'].find((key) => message?.[key]);
  if (!kind || !botId) return null;
  // Every photo comes in several sizes, smallest first.
  const file = kind === 'photo' ? message.photo.findLast?.((size) => size.width <= PHOTO_WIDTH) || message.photo[0] : message[kind];
  if (typeof file?.file_id !== 'string') return null;
  return { kind, file_id: file.file_id, bot_id: String(botId), name: cut(file.file_name, 200), mime: cut(file.mime_type, 100) };
}
