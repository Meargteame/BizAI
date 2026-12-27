/**
 * Encryption for channel credentials, so a copy of the database alone does not
 * give control of a customer's bot. The key comes from CHANNEL_WEBHOOK_SECRET;
 * changing that secret means bots have to be connected again.
 */
const crypto = require('crypto');
const config = require('../config');

const key = () => Buffer.from(crypto.hkdfSync('sha256', config.channelWebhookSecret, '', 'bizai:channel-credentials', 32));

/** `owner` is bound to the result: it cannot be decrypted for anyone else. */
function encrypt(text, owner) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key(), iv).setAAD(Buffer.from(owner));
  const data = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), data]).toString('base64');
}

/** Returns null when the text was encrypted with another key or for another owner. */
function decrypt(encrypted, owner) {
  try {
    const raw = Buffer.from(encrypted, 'base64');
    const decipher = crypto.createDecipheriv('aes-256-gcm', key(), raw.subarray(0, 12), { authTagLength: 16 })
      .setAAD(Buffer.from(owner))
      .setAuthTag(raw.subarray(12, 28));
    return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString('utf8');
  } catch {
    return null;
  }
}

module.exports = { encrypt, decrypt };
