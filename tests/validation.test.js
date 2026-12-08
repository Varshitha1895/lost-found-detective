import assert from 'node:assert/strict';
import test from 'node:test';
import {
  isValidEmail,
  isValidPhone,
  maskCoordinates,
  maskEmail,
  maskLocation,
  maskPhone,
  sanitizeAndMaskVerificationId,
  sanitizeText,
  validateImageFile,
  validateItemPayload,
  validateMeetupPayload,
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

test('phone validation, masking, coordinates, and meetup validation work cleanly', () => {
  assert.equal(isValidPhone('+1 (555) 234-5678'), true);
  assert.equal(isValidPhone('9876543210'), true);
  assert.equal(isValidPhone('123'), false);
  assert.equal(isValidPhone('abc-123-4567'), false);
  assert.equal(maskPhone('+1 (555) 234-5678'), '+***-***-5678');

  const withPhoneAndCoords = validateItemPayload({
    type: 'found',
    title: 'Silver Water Bottle',
    category: 'Accessories',
    description: 'Insulated silver water bottle with campus astronomy sticker.',
    location: 'Science Building Atrium',
    timestamp: new Date().toISOString(),
    contactEmail: 'finder@campus.edu',
    contactPhone: '+1 (555) 321-7654',
    latitude: '37.4292',
    longitude: '-122.1695',
  });
  assert.equal(withPhoneAndCoords.valid, true);
  assert.equal(withPhoneAndCoords.data.contactPhone, '+1 (555) 321-7654');
  assert.deepEqual(withPhoneAndCoords.data.coordinates, {
    latitude: 37.4292,
    longitude: -122.1695,
  });

  const invalidCoords = validateItemPayload({
    type: 'lost',
    title: 'Keys on Lanyard',
    category: 'Accessories',
    description: 'Silver key set on blue lanyard lost near library steps.',
    location: 'Main Library',
    timestamp: new Date().toISOString(),
    contactEmail: 'student@campus.edu',
    contactPhone: '123',
    latitude: '120',
  });
  assert.equal(invalidCoords.valid, false);
  assert.ok(invalidCoords.errors.length >= 2);

  const meetupOk = validateMeetupPayload({
    locationName: 'Campus Security Desk',
    latitude: 37.4262,
    longitude: -122.1698,
    notes: 'Ask for desk officer',
  });
  assert.equal(meetupOk.valid, true);
  assert.equal(meetupOk.data.locationName, 'Campus Security Desk');
  assert.deepEqual(meetupOk.data.coordinates, {
    latitude: 37.4262,
    longitude: -122.1698,
  });
});

test('location masking, coordinate generalization, and safe Aadhar/Campus ID masking protect privacy', () => {
  const maskedLoc = maskLocation('Main Campus Library - 2nd Floor Room 204');
  assert.equal(maskedLoc.includes('204'), false);
  assert.equal(maskedLoc.includes('2nd'), false);
  assert.match(maskedLoc, /area/i);

  assert.deepEqual(
    maskCoordinates({ latitude: 37.4292, longitude: -122.1695 }),
    { latitude: 37.43, longitude: -122.17 },
  );

  // Raw 12-digit Aadhar is stripped to last 4 digits only
  const fullAadhar = sanitizeAndMaskVerificationId('1234 5678 9012');
  assert.equal(fullAadhar.valid, true);
  assert.equal(fullAadhar.idType, 'aadhar-last4');
  assert.equal(fullAadhar.maskedId, 'Aadhar •••• •••• 9012');
  assert.equal(fullAadhar.maskedId.includes('1234'), false);

  // Last 4 digits or masked Aadhar accepted cleanly
  const last4Aadhar = sanitizeAndMaskVerificationId('XXXX-XXXX-4321');
  assert.equal(last4Aadhar.valid, true);
  assert.equal(last4Aadhar.maskedId, 'Aadhar •••• •••• 4321');

  // Campus ID masked safely
  const campusId = sanitizeAndMaskVerificationId('STU-2026-4819');
  assert.equal(campusId.valid, true);
  assert.equal(campusId.idType, 'campus-id');
  assert.equal(campusId.maskedId, 'Campus ID ST***4819');

  // Invalid ID rejected
  const badId = sanitizeAndMaskVerificationId('12345');
  assert.equal(badId.valid, false);
});
