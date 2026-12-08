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
 * Validates a phone number (7 to 15 digits, standard formatting chars allowed).
 * @param {string} phone
 * @returns {boolean}
 */
export function isValidPhone(phone) {
  if (typeof phone !== 'string') {
    return false;
  }
  const trimmed = phone.trim();
  if (!trimmed || trimmed.length > 32) {
    return false;
  }
  if (!/^\+?[0-9\s\-()]+$/.test(trimmed)) {
    return false;
  }
  const digits = trimmed.replace(/\D/g, '');
  return digits.length >= 7 && digits.length <= 15;
}

/**
 * Masks a phone number for public display before ownership verification.
 * @param {string} phone
 * @returns {string}
 */
export function maskPhone(phone) {
  if (!isValidPhone(phone)) {
    return '***';
  }
  const digits = phone.replace(/\D/g, '');
  const last4 = digits.slice(-4);
  const hasPlus = phone.trim().startsWith('+');
  return `${hasPlus ? '+' : ''}***-***-${last4}`;
}

/**
 * Generalizes a location string for public display until ownership verification succeeds,
 * removing specific floor/room/apt/street numbers while keeping broad area context.
 * @param {string} location
 * @returns {string}
 */
export function maskLocation(location) {
  const clean = sanitizeText(location, 150);
  if (!clean) return 'Campus area (protected)';
  const baseSegment = clean.split(/[-–,/]/)[0].trim();
  const stripped = baseSegment
    .replace(/\b\d+[a-zA-Z]?\b/g, '')
    .replace(/\b(room|rm|floor|fl|apt|unit|suite|desk|kiosk|bleachers|wing|counter)\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
  const area = stripped.length >= 3 ? stripped : 'Campus';
  return `${area} area (exact spot protected)`;
}

/**
 * Generalizes map coordinates to ~1 km precision for public display before verification.
 * @param {{ latitude: number, longitude: number } | null} coords
 * @returns {{ latitude: number, longitude: number } | null}
 */
export function maskCoordinates(coords) {
  if (
    !coords ||
    !Number.isFinite(coords.latitude) ||
    !Number.isFinite(coords.longitude)
  ) {
    return null;
  }
  return {
    latitude: Math.round(coords.latitude * 100) / 100,
    longitude: Math.round(coords.longitude * 100) / 100,
  };
}

/**
 * Safely validates and masks an optional verification ID (Aadhar last-4 / full Aadhar stripped
 * immediately to last 4 digits, or Campus ID). Never returns or stores raw 12-digit Aadhar numbers.
 * @param {unknown} rawId
 * @returns {{ valid: true, maskedId: string | null, idType: string | null } | { valid: false, error: string }}
 */
export function sanitizeAndMaskVerificationId(rawId) {
  if (rawId === undefined || rawId === null) {
    return { valid: true, maskedId: null, idType: null };
  }
  const clean = sanitizeText(String(rawId), 32);
  if (!clean) {
    return { valid: true, maskedId: null, idType: null };
  }

  // Masked Aadhar (e.g. XXXX-XXXX-9012 or ****9012) or 12-digit Aadhar or 4-digit last-4
  const maskedAadharMatch = clean.match(/^[xX*]{4}[\s-]?[xX*]{4}[\s-]?(\d{4})$/) ||
    clean.match(/^[xX*]{4,8}(\d{4})$/);
  if (maskedAadharMatch) {
    return {
      valid: true,
      maskedId: `XXXX-XXXX-${maskedAadharMatch[1]}`,
      idType: 'aadhar-last4',
    };
  }

  const digitsOnly = clean.replace(/[\s-]/g, '');
  if (/^\d+$/.test(digitsOnly)) {
    if (digitsOnly.length === 12 || digitsOnly.length === 4) {
      const last4 = digitsOnly.slice(-4);
      return {
        valid: true,
        maskedId: `XXXX-XXXX-${last4}`,
        idType: 'aadhar-last4',
      };
    }
    return {
      valid: false,
      error:
        'Aadhar verification ID must be either the last 4 digits, masked XXXX-XXXX-1234, or a 12-digit Aadhar (automatically masked to XXXX-XXXX-1234).',
    };
  }

  // Alphanumeric Campus / Student ID (4 to 24 chars)
  if (!/^[a-zA-Z0-9\-_]{4,24}$/.test(clean) || !/[a-zA-Z]/.test(clean)) {
    return {
      valid: false,
      error:
        'Verification ID must be a last-4/12-digit Aadhar or an alphanumeric Campus ID (4–24 characters).',
    };
  }

  const compact = clean.replace(/[^a-zA-Z0-9]/g, '');
  const maskedCampus =
    compact.length <= 6
      ? `${compact.slice(0, 1)}***${compact.slice(-2)}`
      : `${compact.slice(0, 2)}***${compact.slice(-4)}`;

  return {
    valid: true,
    maskedId: `Campus ID ${maskedCampus.toUpperCase()}`,
    idType: 'campus-id',
  };
}

function parseOptionalCoordinate(value, min, max, label, errors) {
  if (value === undefined || value === null || String(value).trim() === '') {
    return null;
  }
  const num = Number(value);
  if (!Number.isFinite(num) || num < min || num > max) {
    errors.push(`${label} must be a valid number between ${min} and ${max}.`);
    return null;
  }
  return Math.round(num * 1000000) / 1000000;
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

  const rawPhone =
    raw.contactPhone !== undefined && raw.contactPhone !== null
      ? sanitizeText(String(raw.contactPhone), 32)
      : '';
  if (rawPhone && !isValidPhone(rawPhone)) {
    errors.push('Please provide a valid phone number (7 to 15 digits).');
  }

  const latitude = parseOptionalCoordinate(
    raw.latitude,
    -90,
    90,
    'Latitude',
    errors,
  );
  const longitude = parseOptionalCoordinate(
    raw.longitude,
    -180,
    180,
    'Longitude',
    errors,
  );
  if ((latitude === null) !== (longitude === null)) {
    errors.push(
      'Both latitude and longitude are required when specifying map coordinates.',
    );
  }

  const verificationIdCheck = sanitizeAndMaskVerificationId(raw.verificationId);
  if (!verificationIdCheck.valid) {
    errors.push(verificationIdCheck.error);
  }

  if (errors.length > 0) {
    return { valid: false, errors };
  }

  const urgentKeywords = [
    'id card', 'student id', 'passport', 'license', 'aadhar', 'wallet',
    'purse', 'keys', 'keychain', 'medication', 'medicine', 'insulin', 'inhaler',
  ];
  const combinedUrgentText = `${title} ${description}`.toLowerCase();
  const autoUrgent =
    category === 'ID Card' ||
    category === 'Wallet' ||
    urgentKeywords.some((kw) => combinedUrgentText.includes(kw));
  const rawUrgent = raw.isUrgentEssential ?? raw.urgent;
  const isUrgentEssential =
    rawUrgent === false || rawUrgent === 'false'
      ? false
      : Boolean(rawUrgent === true || rawUrgent === 'true' || rawUrgent === 'on' || autoUrgent);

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
      contactPhone: rawPhone || '',
      isUrgentEssential,
      maskedVerificationId: verificationIdCheck.valid
        ? verificationIdCheck.maskedId
        : null,
      verificationIdType: verificationIdCheck.valid
        ? verificationIdCheck.idType
        : null,
      coordinates:
        latitude !== null && longitude !== null
          ? { latitude, longitude }
          : null,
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
  const fileName = sanitizeText(file.originalname || '', 120);
  let dimensions = null;
  if (
    file.mimetype === 'image/png' &&
    buf.length >= 24 &&
    buf.toString('ascii', 12, 16) === 'IHDR'
  ) {
    dimensions = {
      width: buf.readUInt32BE(16),
      height: buf.readUInt32BE(20),
    };
  }

  return {
    valid: true,
    mimeType: file.mimetype,
    base64,
    dataUrl: `data:${file.mimetype};base64,${base64}`,
    fileName,
    sizeBytes: file.size || buf.length,
    dimensions,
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

/**
 * Validates a meetup spot selection for a verified match.
 * @param {Record<string, unknown>} body
 * @returns {{ valid: true, data: object } | { valid: false, error: string }}
 */
export function validateMeetupPayload(body) {
  const errors = [];
  const raw = body && typeof body === 'object' ? body : {};

  const locationName = sanitizeText(raw.locationName, 150);
  if (locationName.length < 2) {
    errors.push('Meetup location name must be at least 2 characters.');
  }

  const latitude = parseOptionalCoordinate(
    raw.latitude,
    -90,
    90,
    'Meetup latitude',
    errors,
  );
  const longitude = parseOptionalCoordinate(
    raw.longitude,
    -180,
    180,
    'Meetup longitude',
    errors,
  );
  if ((latitude === null) !== (longitude === null)) {
    errors.push('Both meetup latitude and longitude are required when pinning on the map.');
  }

  const notes = sanitizeText(raw.notes, 300);
  const rawTime = sanitizeText(raw.scheduledTime, 64);
  let scheduledTime = '';
  if (rawTime) {
    const parsed = new Date(rawTime);
    if (Number.isNaN(parsed.getTime())) {
      errors.push('Meetup time must be a valid date and time.');
    } else {
      scheduledTime = parsed.toISOString();
    }
  }

  const rawBy = sanitizeText(raw.proposedBy, 20).toLowerCase();
  const proposedBy = ['owner', 'finder', 'both'].includes(rawBy)
    ? rawBy
    : 'both';

  if (errors.length > 0) {
    return { valid: false, error: errors[0] };
  }

  return {
    valid: true,
    data: {
      locationName,
      coordinates:
        latitude !== null && longitude !== null
          ? { latitude, longitude }
          : null,
      notes,
      scheduledTime,
      proposedBy,
    },
  };
}
