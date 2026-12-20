import nodemailer, { type Transporter } from 'nodemailer';
import { env, isTest } from '../../config/env.js';
import { logger } from '../../config/logger.js';

/**
 * Email delivery (§5, §15).
 *
 * When SMTP_HOST is configured, mail is sent via nodemailer. In local
 * development (no SMTP), mail is logged instead — including verification/reset
 * links — so flows are testable without a mail server. Every send is wrapped so
 * a mail failure never breaks the request that triggered it.
 */
let transporter: Transporter | null = null;

// Credentials may be provided as SMTP_* or EMAIL_* (the latter takes effect when
// the former is unset). Port 465 implies an implicit TLS connection (secure).
const smtpUser = env.SMTP_USER || env.EMAIL_USER;
const smtpPass = env.SMTP_PASSWORD || env.EMAIL_PASS;
const smtpFrom = env.EMAIL_FROM || env.SMTP_FROM;
const smtpSecure = env.SMTP_SECURE || env.SMTP_PORT === 465;

function getTransporter(): Transporter | null {
  // Never send real email during tests — log instead (keeps tests fast/offline).
  if (isTest || !env.SMTP_HOST) return null;
  transporter ??= nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: smtpSecure,
    auth: smtpUser ? { user: smtpUser, pass: smtpPass } : undefined,
  });
  return transporter;
}

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

export async function sendMail(message: MailMessage): Promise<void> {
  const tx = getTransporter();
  if (!tx) {
    logger.info(
      { to: message.to, subject: message.subject, body: message.text },
      'Email (dev mode — not sent; SMTP not configured)',
    );
    return;
  }
  try {
    await tx.sendMail({ from: smtpFrom, ...message });
    logger.info({ to: message.to, subject: message.subject }, 'Email sent');
  } catch (err) {
    logger.error({ err, to: message.to }, 'Failed to send email');
  }
}

export function sendVerificationEmail(to: string, name: string, token: string): Promise<void> {
  const link = `${env.APP_DEEP_LINK_URL}verify-email?token=${encodeURIComponent(token)}`;
  return sendMail({
    to,
    subject: 'Verify your Macro email address',
    text: `Hi ${name},\n\nConfirm your email address to finish setting up your Macro account:\n${link}\n\nThis link expires in ${env.EMAIL_VERIFICATION_TTL}. If you didn't create an account, you can ignore this email.`,
  });
}

export function sendPasswordResetEmail(to: string, name: string, token: string): Promise<void> {
  const link = `${env.APP_DEEP_LINK_URL}reset-password?token=${encodeURIComponent(token)}`;
  return sendMail({
    to,
    subject: 'Reset your Macro password',
    text: `Hi ${name},\n\nReset your Macro password using the link below:\n${link}\n\nThis link expires in ${env.PASSWORD_RESET_TTL}. If you didn't request a reset, you can safely ignore this email — your password will not change.`,
  });
}
