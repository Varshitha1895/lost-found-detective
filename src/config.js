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
export const MATCH_CONFIDENCE_THRESHOLD = 50;
export const GEMINI_MODEL = 'gemini-2.5-flash';

export function getConfig() {
  const port = Number.parseInt(process.env.PORT || '8080', 10);
  const geminiApiKey = (process.env.GEMINI_API_KEY || '').trim();

  return {
    port: Number.isFinite(port) && port > 0 ? port : 8080,
    geminiApiKey,
    geminiConfigured: geminiApiKey.length > 0,
    geminiModel: GEMINI_MODEL,
    nodeEnv: process.env.NODE_ENV || 'development',
  };
}
