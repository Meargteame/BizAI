/** Sends email through any SMTP service (Gmail, Resend, SendGrid and others). */
import nodemailer from 'nodemailer';
import config from '../config.js';

const isDevelopment = config.nodeEnv === 'development';
let transport;

const isMailConfigured = () => !!(config.smtpUrl && config.mailFrom);

/** In development, emails can be read in the server's terminal instead. */
const canSendMail = () => isMailConfigured() || isDevelopment;

async function sendMail({ to, subject, text }) {
  if (!isMailConfigured()) {
    if (!isDevelopment) throw new Error('Email is not set up. Set SMTP_URL and MAIL_FROM.');
    console.log(`\n📧 Email is not set up, so this was not sent.\nTo: ${to}\nSubject: ${subject}\n\n${text}\n`);
    return;
  }
  transport ??= nodemailer.createTransport(config.smtpUrl, { connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 20000 });
  await transport.sendMail({ from: config.mailFrom, to, subject, text });
}

export { canSendMail, isMailConfigured, sendMail };
