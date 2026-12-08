import {
  ALLOWED_IMAGE_MIME_TYPES,
  CATEGORIES,
  ITEM_TYPES,
  MAX_IMAGE_BYTES,
} from '../config.js';

const EMAIL_REGEX = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;

/**
 * Strips ASCII control characters and angle brackets to prevent HTML/script injection.
 * @param {unknown} value
 * @param {number} maxLength
 * @returns {string}
 */
export function sanitizeText(value, maxLength = 1000) {
  if (typeof value !== 'string') {
    return '';
  }
  return value
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/[<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength);
}

/**
 * Validates an email address.
 * @param {string} email
 * @returns {boolean}
 */
export function isValidEmail(email) {
  return (
    typeof email === 'string' &&
    email.length <= 254 &&
    EMAIL_REGEX.test(email)
  );
}

/**
 * Masks an email address for public display (e.g., "m***@campus.edu").
 * @param {string} email
 * @returns {string}
 */
export function maskEmail(email) {
  if (!isValidEmail(email)) {
    return '***';
  }
  const [local, domain] = email.split('@');
  const visible = local.slice(0, 1);
  return `${visible}***@${domain}`;
}

/**
 * Validates and normalizes an item report payload.
 * @param {Record<string, unknown>} body
 * @returns {{ valid: true, data: object } | { valid: false, errors: string[] }}
 */
export function validateItemPayload(body) {
  const errors = [];
  const raw = body && typeof body === 'object' ? body : {};

  const type = sanitizeText(raw.type, 10).toLowerCase();
  if (!ITEM_TYPES.includes(type)) {
    errors.push('Item type must be either "lost" or "found".');
  }

  const title = sanitizeText(raw.title, 120);
  if (title.length < 3) {
    errors.push('Item title must be at least 3 characters.');
  }

  const category = sanitizeText(raw.category, 40);
  if (!CATEGORIES.includes(category)) {
    errors.push(`Category must be one of: ${CATEGORIES.join(', ')}.`);
  }

  const description = sanitizeText(raw.description, 1500);
  if (description.length < 10) {
    errors.push('Detailed description must be at least 10 characters.');
  }

  const location = sanitizeText(raw.location, 150);
  if (location.length < 2) {
    errors.push('Location must be at least 2 characters.');
  }

  const rawTimestamp = sanitizeText(raw.timestamp, 64);
  const parsedDate = rawTimestamp ? new Date(rawTimestamp) : new Date();
  if (Number.isNaN(parsedDate.getTime())) {
    errors.push('Timestamp must be a valid date and time.');
  }

  const contactEmail = sanitizeText(raw.contactEmail, 254).toLowerCase();
  if (!isValidEmail(contactEmail)) {
    errors.push('Please provide a valid contact email address.');
  }

  if (errors.length > 0) {
    return { valid: false, errors };
  }

  return {
    valid: true,
    data: {
      type,
      title,
      category,
      description,
      location,
      timestamp: parsedDate.toISOString(),
      contactEmail,
    },
  };
}

/**
 * Verifies image size, declared MIME type, and actual binary magic bytes (JPEG/PNG).
 * @param {{ mimetype?: string, size?: number, buffer?: Buffer } | undefined} file
 * @returns {{ valid: true, mimeType: string, base64: string, dataUrl: string } | { valid: false, error: string }}
 */
export function validateImageFile(file) {
  if (!file) {
    return { valid: false, error: 'No image file provided.' };
  }

  if (!ALLOWED_IMAGE_MIME_TYPES.includes(file.mimetype)) {
    return {
      valid: false,
      error: 'Unsupported image format. Only JPEG and PNG images are allowed.',
    };
  }

  if (!file.buffer || !Buffer.isBuffer(file.buffer) || file.size === 0) {
    return { valid: false, error: 'Uploaded image file is empty.' };
  }

  if (file.size > MAX_IMAGE_BYTES || file.buffer.length > MAX_IMAGE_BYTES) {
    return {
      valid: false,
      error: 'Image exceeds maximum allowed size of 5 MB.',
    };
  }

  const buf = file.buffer;
  const isJpeg =
    buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  const isPng =
    buf.length >= 8 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a;

  if (file.mimetype === 'image/jpeg' && !isJpeg) {
    return {
      valid: false,
      error: 'Invalid JPEG file signature.',
    };
  }

  if (file.mimetype === 'image/png' && !isPng) {
    return {
      valid: false,
      error: 'Invalid PNG file signature.',
    };
  }

  const base64 = buf.toString('base64');
  return {
    valid: true,
    mimeType: file.mimetype,
    base64,
    dataUrl: `data:${file.mimetype};base64,${base64}`,
  };
}

/**
 * Validates the 3 verification answers submitted by a claimant.
 * @param {unknown} rawAnswers
 * @returns {{ valid: true, answers: string[] } | { valid: false, error: string }}
 */
export function validateVerificationAnswers(rawAnswers) {
  if (!Array.isArray(rawAnswers) || rawAnswers.length !== 3) {
    return {
      valid: false,
      error: 'Exactly 3 verification answers are required.',
    };
  }

  const sanitized = rawAnswers.map((ans) => sanitizeText(ans, 500));
  if (sanitized.some((ans) => ans.length === 0)) {
    return {
      valid: false,
      error: 'All 3 verification questions must be answered.',
    };
  }

  return { valid: true, answers: sanitized };
}
