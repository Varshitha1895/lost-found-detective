import assert from 'node:assert/strict';
import test from 'node:test';
import { EmailService } from '../src/services/emailService.js';

test('EmailService runs safely in mock-console fallback when SMTP is unconfigured', async () => {
  const logs = [];
  const emailService = new EmailService({
    logger: {
      info: (msg) => logs.push(msg),
      warn: (msg) => logs.push(msg),
    },
  });

  assert.equal(emailService.isLiveEnabled(), false);
  assert.equal(emailService.getMode(), 'mock-console');

  const res = await emailService.sendItemReportConfirmation(
    {
      type: 'found',
      title: 'Black Leather Wallet',
      category: 'Wallet',
      location: 'Main Library',
      timestamp: '2026-12-08T10:00:00.000Z',
      contactEmail: 'finder@campus.edu',
      description: 'Secret sticker inside fold',
      publicSummary: 'Black wallet found near Main Library.',
      coordinates: { latitude: 37.4269, longitude: -122.167 },
    },
    { analysisMode: 'heuristic-fallback', matchesCount: 1 },
  );

  assert.equal(res.status, 'mock_sent');
  assert.equal(res.mode, 'mock-console');
  assert.equal(res.recipient, 'f***@campus.edu');
  assert.equal(res.event, 'item_reported');
  assert.equal(logs.length, 1);
});

test('EmailService uses injected Nodemailer transporter and handles SMTP failures without crashing', async () => {
  const sentMessages = [];
  const mockTransporter = {
    async sendMail(mail) {
      sentMessages.push(mail);
      return { messageId: '<msg-123@campus.edu>' };
    },
  };

  const liveEmail = new EmailService({
    host: 'smtp.campus.edu',
    port: 587,
    fromEmail: 'detective@campus.edu',
    transporter: mockTransporter,
  });

  assert.equal(liveEmail.isLiveEnabled(), true);
  assert.equal(liveEmail.getMode(), 'smtp-live');

  const matchAlerts = await liveEmail.sendMatchFoundAlerts({
    lostItem: {
      title: 'Blue Dell Backpack',
      location: 'Main Library',
      contactEmail: 'owner@campus.edu',
    },
    foundItem: {
      title: 'Blue Dell Bag',
      category: 'Electronics',
      location: 'Main Library East Wing',
      description: 'Secret Pikachu pin inside',
      publicSummary: 'Blue Dell bag found near Main Library East Wing.',
      contactEmail: 'finder@campus.edu',
    },
    match: {
      confidenceScore: 94,
      reasoning: 'High color and location match.',
    },
  });

  assert.equal(matchAlerts.length, 2);
  assert.equal(matchAlerts[0].status, 'sent');
  assert.equal(matchAlerts[0].mode, 'smtp-live');
  assert.equal(sentMessages[0].to, 'owner@campus.edu');
  assert.equal(sentMessages[0].text.includes('Pikachu'), false);
  assert.equal(sentMessages[1].to, 'finder@campus.edu');

  // Simulate failing SMTP transport -> must never throw
  const brokenEmail = new EmailService({
    host: 'smtp.broken.local',
    transporter: {
      async sendMail() {
        throw new Error('ECONNREFUSED');
      },
    },
    logger: { info() {}, warn() {} },
  });

  const failedRes = await brokenEmail.sendEmail({
    to: 'student@campus.edu',
    subject: 'Test',
    text: 'Body',
    event: 'test_event',
  });
  assert.equal(failedRes.status, 'failed');
  assert.equal(failedRes.mode, 'smtp-live');
  assert.match(failedRes.error, /ECONNREFUSED/);
});
