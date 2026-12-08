/**
 * Application configuration and domain constants.
 * All secrets are read exclusively from environment variables.
 */

export const CATEGORIES = Object.freeze([
  'Electronics',
  'ID Card',
  'Wallet',
  'Books',
  'Accessories',
  'Other',
]);

export const ITEM_TYPES = Object.freeze(['lost', 'found']);

export const ALLOWED_IMAGE_MIME_TYPES = Object.freeze([
  'image/jpeg',
  'image/png',
]);

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB limit
export const MAX_IMAGES = 3;
export const MATCH_CONFIDENCE_THRESHOLD = 50;
export const GEMINI_MODEL = 'gemini-2.5-flash';

export function getConfig() {
  const port = Number.parseInt(process.env.PORT || '8080', 10);
  const geminiApiKey = (process.env.GEMINI_API_KEY || '').trim();

  const smtpHost = (process.env.SMTP_HOST || '').trim();
  const parsedSmtpPort = Number.parseInt(process.env.SMTP_PORT || '587', 10);
  const smtpPort =
    Number.isFinite(parsedSmtpPort) && parsedSmtpPort > 0 ? parsedSmtpPort : 587;
  const smtpUser = (process.env.SMTP_USER || '').trim();
  const smtpPass = process.env.SMTP_PASS || '';
  const smtpSecure =
    process.env.SMTP_SECURE === 'true' || smtpPort === 465;
  const fromEmail =
    (process.env.FROM_EMAIL || '').trim() ||
    smtpUser ||
    'Lost & Found Detective <no-reply@campus-lostfound.local>';

  return {
    port: Number.isFinite(port) && port > 0 ? port : 8080,
    geminiApiKey,
    geminiConfigured: geminiApiKey.length > 0,
    geminiModel: GEMINI_MODEL,
    smtp: {
      host: smtpHost,
      port: smtpPort,
      secure: smtpSecure,
      user: smtpUser,
      pass: smtpPass,
      fromEmail,
      configured: smtpHost.length > 0,
    },
    nodeEnv: process.env.NODE_ENV || 'development',
  };
}
