const ATTACHMENTS = {
  photo: 'Photo', voice: 'Voice message', audio: 'Audio', video: 'Video', video_note: 'Video message', document: 'File', location: 'Location', contact: 'Contact',
};

/**
 * What someone sent, as text. The AI cannot see photos or hear voice messages,
 * but the owner should know that there was one. Null when there is nothing to
 * answer, such as a sticker or "Sara joined the group".
 */
export function telegramText(message) {
  if (typeof message?.text === 'string') return message.text;
  const kind = Object.keys(ATTACHMENTS).find((key) => message?.[key]);
  if (!kind && !message?.caption) return null;
  const more = message.caption || message.contact?.phone_number;
  return `[${ATTACHMENTS[kind] || 'Attachment'}]${typeof more === 'string' && more ? ` ${more}` : ''}`;
}
