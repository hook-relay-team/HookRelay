import nodemailer from 'nodemailer';
import { env } from '../config/env.js';
import { logger } from './logger.js';

interface Mail {
  to: string;
  subject: string;
  text: string;
}

/** Captured mails when no SMTP is configured (dev console output + test assertions). */
export const outbox: Mail[] = [];

const transport = env.SMTP_URL ? nodemailer.createTransport(env.SMTP_URL) : null;

export async function sendMail(mail: Mail): Promise<void> {
  if (!transport) {
    outbox.push(mail);
    if (outbox.length > 100) outbox.shift();
    // Dev: print so links can be copied from the terminal.
    if (env.NODE_ENV !== 'test') {
      console.log(`\n--- email to ${mail.to}: ${mail.subject}\n${mail.text}\n---\n`);
    }
    return;
  }
  try {
    await transport.sendMail({ from: env.MAIL_FROM, ...mail });
  } catch (err) {
    // A mail failure must not fail signup/forgot-password; the user can retry.
    logger.error({ err, to: mail.to }, 'failed to send email');
  }
}
