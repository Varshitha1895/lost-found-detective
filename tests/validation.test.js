import assert from 'node:assert/strict';
import test from 'node:test';
import {
  isValidEmail,
  maskEmail,
  sanitizeText,
  validateImageFile,
  validateItemPayload,
  validateVerificationAnswers,
} from '../src/utils/validation.js';

test('sanitizeText strips control characters and HTML angle brackets', () => {
  const dirty = '  <script>alert(1)</script> Blue\u0000 Wallet  ';
  const clean = sanitizeText(dirty, 200);
  assert.equal(clean, 'scriptalert(1)/script Blue Wallet');
  assert.equal(clean.includes('<'), false);
  assert.equal(clean.includes('>'), false);
});

test('email validation and masking behave safely', () => {
  assert.equal(isValidEmail('student@campus.edu'), true);
  assert.equal(isValidEmail('not-an-email'), false);
  assert.equal(maskEmail('maya.chen@campus.edu'), 'm***@campus.edu');
});

test('validateItemPayload rejects invalid fields and accepts valid payload', () => {
  const invalid = validateItemPayload({
    type: 'stolen',
    title: 'ab',
    category: 'Spaceships',
    description: 'short',
    location: 'x',
    timestamp: 'invalid-date',
    contactEmail: 'bad-email',
  });
  assert.equal(invalid.valid, false);
  assert.ok(invalid.errors.length >= 5);

  const valid = validateItemPayload({
    type: 'lost',
    title: 'Black Leather Wallet',
    category: 'Wallet',
    description: 'Black bifold leather wallet with transit pass and silver initials.',
    location: 'Student Union Cafeteria',
    timestamp: new Date().toISOString(),
    contactEmail: 'alex@campus.edu',
  });
  assert.equal(valid.valid, true);
  assert.equal(valid.data.type, 'lost');
  assert.equal(valid.data.category, 'Wallet');
});

test('validateImageFile verifies MIME type, size limit, and magic bytes', () => {
  // Valid PNG header
  const pngBuffer = Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00,
  ]);
  const okPng = validateImageFile({
    mimetype: 'image/png',
    size: pngBuffer.length,
    buffer: pngBuffer,
  });
  assert.equal(okPng.valid, true);
  assert.ok(okPng.dataUrl.startsWith('data:image/png;base64,'));

  // Valid JPEG header
  const jpgBuffer = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
  const okJpg = validateImageFile({
    mimetype: 'image/jpeg',
    size: jpgBuffer.length,
    buffer: jpgBuffer,
  });
  assert.equal(okJpg.valid, true);

  // Spoofed PNG (wrong magic bytes)
  const fakePng = Buffer.from('not really a png file');
  const rejectedFake = validateImageFile({
    mimetype: 'image/png',
    size: fakePng.length,
    buffer: fakePng,
  });
  assert.equal(rejectedFake.valid, false);

  // Disallowed MIME type
  const rejectedMime = validateImageFile({
    mimetype: 'image/svg+xml',
    size: 20,
    buffer: Buffer.from('<svg></svg>'),
  });
  assert.equal(rejectedMime.valid, false);
});

test('validateVerificationAnswers requires exactly 3 non-empty strings', () => {
  assert.equal(validateVerificationAnswers(['a', 'b']).valid, false);
  assert.equal(validateVerificationAnswers(['a', '', 'c']).valid, false);
  assert.equal(
    validateVerificationAnswers(['Pikachu pin', 'Logitech mouse', 'Green strap'])
      .valid,
    true,
  );
});
