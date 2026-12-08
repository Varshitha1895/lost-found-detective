import assert from 'node:assert/strict';
import test from 'node:test';
import { createApp } from '../src/app.js';

async function startTestServer(options = {}) {
  const context = createApp({ geminiApiKey: '', ...options });
  const server = context.app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const address = server.address();
  const baseUrl = `http://127.0.0.1:${address.port}`;
  return {
    baseUrl,
    ...context,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

test('GET /api/health returns ok status, fallback mode, and security headers', async () => {
  const srv = await startTestServer();
  try {
    const res = await fetch(`${srv.baseUrl}/api/health`);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(res.headers.get('x-frame-options'), 'DENY');
    assert.equal(res.headers.get('x-powered-by'), null);

    const data = await res.json();
    assert.equal(data.status, 'ok');
    assert.equal(data.model, 'gemini-2.5-flash');
    assert.equal(data.geminiConfigured, false);
    assert.equal(data.aiMode, 'heuristic-fallback');
    assert.equal(data.stats.lostCount, 3);
    assert.equal(data.stats.foundCount, 3);
  } finally {
    await srv.close();
  }
});

test('Preloaded demo data loads 3 Lost + 3 Found items without leaking secrets', async () => {
  const srv = await startTestServer();
  try {
    const itemsRes = await fetch(`${srv.baseUrl}/api/items`);
    assert.equal(itemsRes.status, 200);
    const itemsData = await itemsRes.json();
    assert.equal(itemsData.items.length, 6);

    for (const item of itemsData.items) {
      assert.equal(item.contactEmail, undefined);
      assert.ok(item.maskedContact.includes('***@'));
      if (item.type === 'found') {
        assert.equal(item.isDescriptionProtected, true);
      }
    }

    const matchesRes = await fetch(`${srv.baseUrl}/api/matches`);
    assert.equal(matchesRes.status, 200);
    const matchesData = await matchesRes.json();
    assert.equal(matchesData.matches.length, 3);

    for (const match of matchesData.matches) {
      assert.ok(match.confidenceScore >= 50);
      assert.equal(match.verificationQuestions.length, 3);
      assert.equal(match.expectedClues, undefined);
    }
  } finally {
    await srv.close();
  }
});

test('POST /api/items validates inputs and rejects spoofed image uploads', async () => {
  const srv = await startTestServer();
  try {
    const badRes = await fetch(`${srv.baseUrl}/api/items`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'lost', title: 'x' }),
    });
    assert.equal(badRes.status, 400);

    const form = new FormData();
    form.set('type', 'found');
    form.set('title', 'Red Hydro Flask');
    form.set('category', 'Accessories');
    form.set('description', 'Red metal water bottle with mountain sticker near gym.');
    form.set('location', 'Gym Lobby');
    form.set('timestamp', new Date().toISOString());
    form.set('contactEmail', 'finder@campus.edu');
    form.set(
      'image',
      new Blob([Buffer.from('not-a-real-jpeg')], { type: 'image/jpeg' }),
      'fake.jpg',
    );

    const spoofRes = await fetch(`${srv.baseUrl}/api/items`, {
      method: 'POST',
      body: form,
    });
    assert.equal(spoofRes.status, 400);
    const spoofBody = await spoofRes.json();
    assert.match(spoofBody.error, /JPEG/i);
  } finally {
    await srv.close();
  }
});

test('End-to-end matching and ownership verification workflow (reject + approve)', async () => {
  const srv = await startTestServer();
  try {
    const nowIso = new Date().toISOString();

    // 1. Report a Found item with subtle detail
    const foundRes = await fetch(`${srv.baseUrl}/api/items`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'found',
        title: 'Silver MacBook Pro 14 Sleeve',
        category: 'Electronics',
        description:
          'Found a dark gray zip laptop sleeve for a MacBook Pro, featuring a rocket sticker inside the flap and an orange key tag on the zipper.',
        location: 'Science Building Atrium',
        timestamp: nowIso,
        contactEmail: 'science.desk@campus.edu',
      }),
    });
    assert.equal(foundRes.status, 201);

    // 2. Report matching Lost item -> should trigger >= 50% match automatically
    const lostRes = await fetch(`${srv.baseUrl}/api/items`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'lost',
        title: 'Gray MacBook Pro 14 Laptop Sleeve',
        category: 'Electronics',
        description:
          'Lost my dark gray MacBook Pro 14 zip sleeve with a rocket sticker inside the flap and an orange key tag on the zipper.',
        location: 'Science Building Atrium',
        timestamp: nowIso,
        contactEmail: 'owner.sam@campus.edu',
      }),
    });
    assert.equal(lostRes.status, 201);
    const lostData = await lostRes.json();
    assert.ok(lostData.matchesFound.length >= 1);

    const match = lostData.matchesFound[0];
    assert.ok(match.confidenceScore >= 50);
    assert.equal(match.verificationQuestions.length, 3);

    // 3. Submit wrong answers -> rejected
    const rejectRes = await fetch(
      `${srv.baseUrl}/api/matches/${match.id}/verify`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          answers: ['bright pink', 'unicorn tattoo', 'gold chain'],
        }),
      },
    );
    assert.equal(rejectRes.status, 200);
    const rejectData = await rejectRes.json();
    assert.equal(rejectData.approved, false);

    // 4. Submit accurate answers on preloaded Dell backpack match -> approved + notification
    const approveRes = await fetch(
      `${srv.baseUrl}/api/matches/match-demo-1/verify`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          answers: [
            'Yellow Pikachu enamel pin',
            'Silver Logitech wireless mouse',
            'Green velcro strap',
          ],
        }),
      },
    );
    assert.equal(approveRes.status, 200);
    const approveData = await approveRes.json();
    assert.equal(approveData.approved, true);
    assert.ok(approveData.evaluation.recoveryCode.startsWith('REC-'));
    assert.equal(approveData.notification.type, 'recovery_approved');
    assert.equal(approveData.stats.recoveredCount, 2);
  } finally {
    await srv.close();
  }
});

test('Live Gemini SDK integration path works with injected @google/genai client and PNG upload', async () => {
  const calls = [];
  const mockGeminiClient = {
    models: {
      async generateContent(payload) {
        calls.push(payload);
        const promptText = payload.contents[0]?.text || '';
        if (promptText.includes('Analyze this reported campus item')) {
          return {
            text: JSON.stringify({
              primaryColor: 'Crimson Red',
              brand: 'Fjallraven',
              itemType: 'Backpack',
              distinctiveFeatures: ['Fox logo patch', 'Brass snap buttons'],
              keywords: ['red', 'fjallraven', 'kanken', 'backpack'],
              aiSummary: 'Crimson Red Fjallraven Kanken backpack.',
              publicSummary:
                'Red backpack found near Student Center. Subtle pocket contents secured.',
            }),
          };
        }
        if (promptText.includes('Compare the LOST item report')) {
          return {
            text: JSON.stringify({
              confidenceScore: 88,
              reasoning: 'Strong color, brand, and campus location match.',
              matchingAttributes: ['Color: Crimson Red', 'Brand: Fjallraven'],
              verificationQuestions: [
                'What patch design is on the front pocket?',
                'What small notebook is inside the main compartment?',
                'What color keychain is clipped to the side loop?',
              ],
              expectedClues: [
                'Reflective fox patch',
                'Spiral grid notebook',
                'Blue carabiner keychain',
              ],
            }),
          };
        }
        return {
          text: JSON.stringify({
            approved: true,
            score: 100,
            perQuestionFeedback: ['Exact', 'Exact', 'Exact'],
            reasoning: 'All 3 details verified by Gemini 2.5 Flash.',
          }),
        };
      },
    },
  };

  const srv = await startTestServer({
    geminiApiKey: 'test-key-placeholder',
    geminiClient: mockGeminiClient,
  });

  try {
    const healthRes = await fetch(`${srv.baseUrl}/api/health`);
    const health = await healthRes.json();
    assert.equal(health.geminiConfigured, true);
    assert.equal(health.aiMode, 'gemini-live');

    // Valid PNG upload
    const pngBytes = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
    ]);
    const form = new FormData();
    form.set('type', 'found');
    form.set('title', 'Red Kanken Backpack');
    form.set('category', 'Accessories');
    form.set(
      'description',
      'Red backpack with reflective fox patch, spiral grid notebook inside, and blue carabiner keychain.',
    );
    form.set('location', 'Student Center Patio');
    form.set('timestamp', new Date().toISOString());
    form.set('contactEmail', 'center.desk@campus.edu');
    form.set('image', new Blob([pngBytes], { type: 'image/png' }), 'bag.png');

    const postRes = await fetch(`${srv.baseUrl}/api/items`, {
      method: 'POST',
      body: form,
    });
    assert.equal(postRes.status, 201);
    const postData = await postRes.json();
    assert.equal(postData.analysisMode, 'gemini-2.5-flash');
    assert.equal(postData.item.attributes.brand, 'Fjallraven');
    assert.ok(
      calls.some(
        (c) =>
          c.model === 'gemini-2.5-flash' &&
          c.contents.some((p) => p.inlineData?.mimeType === 'image/png'),
      ),
    );
  } finally {
    await srv.close();
  }
});

test('GET /api/items/:id and /api/matches?itemId= support side-by-side comparison without leaking Found subtle details', async () => {
  const srv = await startTestServer();
  try {
    // 1. Inspect Lost item -> returns matching Found item(s) with protected summary
    const lostRes = await fetch(`${srv.baseUrl}/api/items/item-lost-1`);
    assert.equal(lostRes.status, 200);
    const lostData = await lostRes.json();
    assert.equal(lostData.item.id, 'item-lost-1');
    assert.equal(lostData.item.type, 'lost');
    assert.ok(lostData.matches.length >= 1);

    const bestMatch = lostData.matches[0];
    assert.equal(bestMatch.lostItemId, 'item-lost-1');
    assert.equal(bestMatch.foundItemId, 'item-found-1');
    assert.equal(bestMatch.expectedClues, undefined);
    assert.equal(bestMatch.foundItem.isDescriptionProtected, true);
    assert.equal(bestMatch.foundItem.contactEmail, undefined);
    assert.equal(bestMatch.foundItem.description.includes('Pikachu'), false);

    // 2. Inspect Found item -> returns matching Lost item(s) while keeping Found item protected
    const foundRes = await fetch(`${srv.baseUrl}/api/items/item-found-1`);
    assert.equal(foundRes.status, 200);
    const foundData = await foundRes.json();
    assert.equal(foundData.item.id, 'item-found-1');
    assert.equal(foundData.item.type, 'found');
    assert.equal(foundData.item.isDescriptionProtected, true);
    assert.equal(foundData.item.description.includes('Pikachu'), false);
    assert.ok(foundData.matches.length >= 1);
    assert.equal(foundData.matches[0].lostItem.id, 'item-lost-1');
    assert.equal(foundData.matches[0].expectedClues, undefined);

    // 3. Filter /api/matches by itemId
    const filteredMatchesRes = await fetch(
      `${srv.baseUrl}/api/matches?itemId=item-found-2`,
    );
    assert.equal(filteredMatchesRes.status, 200);
    const filteredMatches = await filteredMatchesRes.json();
    assert.equal(filteredMatches.matches.length, 1);
    assert.equal(filteredMatches.matches[0].id, 'match-demo-2');

    // 4. Unknown item returns 404
    const missingRes = await fetch(`${srv.baseUrl}/api/items/does-not-exist`);
    assert.equal(missingRes.status, 404);
  } finally {
    await srv.close();
  }
});

test('Dedicated Lost & Found SPA routes serve index.html while unknown /api routes return 404 JSON', async () => {
  const srv = await startTestServer();
  try {
    for (const route of [
      '/',
      '/lost',
      '/lost/item-lost-1',
      '/found',
      '/found/item-found-1',
      '/report',
      '/matches',
      '/notifications',
    ]) {
      const res = await fetch(`${srv.baseUrl}${route}`);
      assert.equal(res.status, 200, `Expected 200 for ${route}`);
      const html = await res.text();
      assert.match(html, /id="view-lost"/);
      assert.match(html, /id="view-found"/);
    }

    const unknownApi = await fetch(`${srv.baseUrl}/api/unknown-route`);
    assert.equal(unknownApi.status, 404);
    const errJson = await unknownApi.json();
    assert.equal(errJson.error, 'API endpoint not found.');
  } finally {
    await srv.close();
  }
});

test('Phone privacy masking, map coordinates, verified contact unlock, and meetup spot coordination', async () => {
  const srv = await startTestServer();
  try {
    // 1. Report Lost item with phone + map coordinates -> raw phone & email stay masked
    const postRes = await fetch(`${srv.baseUrl}/api/items`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'lost',
        title: 'Blue Casio Scientific Calculator',
        category: 'Electronics',
        description: 'Blue Casio fx-991EX calculator with initials A.K. scratched on back cover.',
        location: 'Science Building Atrium',
        timestamp: new Date().toISOString(),
        contactEmail: 'alex.k@campus.edu',
        contactPhone: '+1 (555) 777-8899',
        latitude: 37.4292,
        longitude: -122.1695,
      }),
    });
    assert.equal(postRes.status, 201);
    const postData = await postRes.json();
    assert.equal(postData.item.contactEmail, undefined);
    assert.equal(postData.item.contactPhone, undefined);
    assert.equal(postData.item.maskedContact, 'a***@campus.edu');
    assert.equal(postData.item.maskedPhone, '+***-***-8899');
    assert.equal(postData.item.isLocationProtected, true);
    assert.deepEqual(postData.item.coordinates, {
      latitude: 37.43,
      longitude: -122.17,
    });

    // 2. Meetup spot rejected before match is verified
    const preVerifyMeetup = await fetch(
      `${srv.baseUrl}/api/matches/match-demo-1/meetup`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          locationName: 'Main Library Security Desk',
          latitude: 37.4269,
          longitude: -122.167,
        }),
      },
    );
    assert.equal(preVerifyMeetup.status, 409);

    // 3. Verify ownership -> unlocks both Email & Phone + coordinates
    const verifyRes = await fetch(
      `${srv.baseUrl}/api/matches/match-demo-1/verify`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          answers: [
            'Yellow Pikachu enamel pin',
            'Silver Logitech wireless mouse',
            'Green velcro strap',
          ],
        }),
      },
    );
    assert.equal(verifyRes.status, 200);
    const verifyData = await verifyRes.json();
    assert.equal(verifyData.approved, true);
    assert.equal(verifyData.evaluation.handoffContact, 'library.desk@campus.edu');
    assert.equal(verifyData.evaluation.handoffPhone, '+1 (555) 890-1122');
    assert.equal(verifyData.evaluation.ownerContact, 'maya.lin@campus.edu');
    assert.equal(verifyData.evaluation.ownerPhone, '+1 (555) 234-8910');
    assert.ok(verifyData.evaluation.lostCoordinates);
    assert.ok(verifyData.evaluation.foundCoordinates);

    // 4. Coordinate meetup spot on the map -> persists on match & emits notification
    const meetupRes = await fetch(
      `${srv.baseUrl}/api/matches/match-demo-1/meetup`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          locationName: 'Campus Security & Lost/Found Desk',
          latitude: 37.4262,
          longitude: -122.1698,
          notes: 'Meet at reception counter at 4 PM',
        }),
      },
    );
    assert.equal(meetupRes.status, 200);
    const meetupData = await meetupRes.json();
    assert.equal(
      meetupData.meetupSpot.locationName,
      'Campus Security & Lost/Found Desk',
    );
    assert.deepEqual(meetupData.meetupSpot.coordinates, {
      latitude: 37.4262,
      longitude: -122.1698,
    });
    assert.equal(meetupData.notification.type, 'meetup_scheduled');
  } finally {
    await srv.close();
  }
});

test('Automatic email alerts trigger on report, match, verification, and meetup with live SMTP transporter', async () => {
  const outbound = [];
  const srv = await startTestServer({
    smtp: {
      host: 'smtp.campus.edu',
      port: 587,
      fromEmail: 'detective@campus.edu',
    },
    emailTransporter: {
      async sendMail(mail) {
        outbound.push(mail);
        return { messageId: `<test-${outbound.length}@campus.edu>` };
      },
    },
  });

  try {
    const healthRes = await fetch(`${srv.baseUrl}/api/health`);
    const health = await healthRes.json();
    assert.equal(health.emailConfigured, true);
    assert.equal(health.emailMode, 'smtp-live');

    // 1. Report Found item -> confirmation email sent
    const foundRes = await fetch(`${srv.baseUrl}/api/items`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'found',
        title: 'Silver MacBook Pro 14 Sleeve',
        category: 'Electronics',
        description:
          'Dark gray zip laptop sleeve with rocket sticker inside flap and orange key tag on zipper.',
        location: 'Science Building Atrium',
        timestamp: new Date().toISOString(),
        contactEmail: 'finder.one@campus.edu',
        contactPhone: '+1 (555) 111-2222',
      }),
    });
    assert.equal(foundRes.status, 201);
    const foundData = await foundRes.json();
    assert.equal(foundData.emailStatus, 'sent');
    assert.equal(foundData.emailMode, 'smtp-live');
    assert.ok(outbound.some((m) => m.to === 'finder.one@campus.edu'));

    // 2. Report matching Lost item -> confirmation + match alert emails sent
    const lostRes = await fetch(`${srv.baseUrl}/api/items`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'lost',
        title: 'Gray MacBook Pro 14 Laptop Sleeve',
        category: 'Electronics',
        description:
          'Lost dark gray MacBook Pro 14 zip sleeve with rocket sticker inside flap and orange key tag on zipper.',
        location: 'Science Building Atrium',
        timestamp: new Date().toISOString(),
        contactEmail: 'owner.two@campus.edu',
        contactPhone: '+1 (555) 333-4444',
      }),
    });
    assert.equal(lostRes.status, 201);
    const lostData = await lostRes.json();
    assert.equal(lostData.emailStatus, 'sent');
    assert.ok(lostData.emailAlerts.length >= 2);
    assert.ok(outbound.some((m) => m.to === 'owner.two@campus.edu' && m.subject.includes('Match Found')));

    // 3. Verification reject & approve on preloaded match -> verification emails sent
    const matchId = lostData.matchesFound[0].id;
    const rejectRes = await fetch(`${srv.baseUrl}/api/matches/${matchId}/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ answers: ['wrong', 'wrong', 'wrong'] }),
    });
    assert.equal(rejectRes.status, 200);
    const rejectData = await rejectRes.json();
    assert.equal(rejectData.approved, false);
    assert.equal(rejectData.emailStatus, 'sent');

    const approveRes = await fetch(`${srv.baseUrl}/api/matches/match-demo-1/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        answers: [
          'Yellow Pikachu enamel pin',
          'Silver Logitech wireless mouse',
          'Green velcro strap',
        ],
      }),
    });
    assert.equal(approveRes.status, 200);
    const approveData = await approveRes.json();
    assert.equal(approveData.approved, true);
    assert.equal(approveData.emailStatus, 'sent');
    assert.ok(outbound.some((m) => m.to === 'maya.lin@campus.edu' && m.subject.includes('Recovery Code')));

    // 4. Meetup confirmation -> meetup email alerts sent
    const meetupRes = await fetch(`${srv.baseUrl}/api/matches/match-demo-1/meetup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        locationName: 'Main Library Security Desk',
        latitude: 37.4269,
        longitude: -122.167,
      }),
    });
    assert.equal(meetupRes.status, 200);
    const meetupData = await meetupRes.json();
    assert.equal(meetupData.emailStatus, 'sent');
    assert.ok(outbound.some((m) => m.subject.includes('Meetup Spot Confirmed')));
  } finally {
    await srv.close();
  }
});

function buildTestPngBuffer(width = 640, height = 480, totalLength = 200) {
  const buf = Buffer.alloc(totalLength, 0x20);
  // PNG signature + IHDR chunk header + width + height
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(buf, 0);
  buf.writeUInt32BE(13, 8);
  buf.write('IHDR', 12, 'ascii');
  buf.writeUInt32BE(width, 16);
  buf.writeUInt32BE(height, 20);
  return buf;
}

test('Fake, mismatched, and suspicious uploaded images are flagged and cap match scores until verified', async () => {
  const srv = await startTestServer();
  try {
    // 1. Upload legitimate aligned PNG -> not flagged
    const legitForm = new FormData();
    legitForm.set('type', 'lost');
    legitForm.set('title', 'Blue Dell Laptop Backpack');
    legitForm.set('category', 'Electronics');
    legitForm.set(
      'description',
      'Navy blue Dell padded laptop backpack lost near Main Library 2nd Floor.',
    );
    legitForm.set('location', 'Main Library 2nd Floor');
    legitForm.set('timestamp', new Date().toISOString());
    legitForm.set('contactEmail', 'legit.owner@campus.edu');
    legitForm.set('contactPhone', '+1 (555) 123-4567');
    legitForm.set(
      'image',
      new Blob([buildTestPngBuffer(800, 600, 256)], { type: 'image/png' }),
      'dell_backpack.png',
    );

    const legitRes = await fetch(`${srv.baseUrl}/api/items`, {
      method: 'POST',
      body: legitForm,
    });
    assert.equal(legitRes.status, 201);
    const legitData = await legitRes.json();
    assert.equal(legitData.item.flagged, false);
    assert.deepEqual(legitData.item.flagReasons, []);
    assert.equal(legitData.item.imageDataUrls.length, 1);

    // 2. Upload suspicious/mismatched PNG (stock/unrelated filename) against strong text match -> flagged & score capped
    const fakeForm = new FormData();
    fakeForm.set('type', 'lost');
    fakeForm.set('title', 'Blue Dell Laptop Backpack');
    fakeForm.set('category', 'Electronics');
    fakeForm.set(
      'description',
      'Blue Dell padded laptop backpack lost near Main Library 2nd Floor East Wing with accessories.',
    );
    fakeForm.set('location', 'Main Library 2nd Floor East Wing');
    fakeForm.set('timestamp', new Date().toISOString());
    fakeForm.set('contactEmail', 'suspicious.user@campus.edu');
    fakeForm.set('contactPhone', '+1 (555) 999-0000');
    fakeForm.set(
      'image',
      new Blob([buildTestPngBuffer(640, 480, 256)], { type: 'image/png' }),
      'shutterstock_cat_meme.png',
    );

    const fakeRes = await fetch(`${srv.baseUrl}/api/items`, {
      method: 'POST',
      body: fakeForm,
    });
    assert.equal(fakeRes.status, 201);
    const fakeData = await fakeRes.json();
    assert.equal(fakeData.item.flagged, true);
    assert.ok(fakeData.item.flagReasons.length >= 1);

    // Check match with item-found-1 is penalized/capped <= 64% and still protects secrets/meetup
    const match = fakeData.matchesFound.find((m) => m.foundItemId === 'item-found-1');
    assert.ok(match);
    assert.ok(match.confidenceScore <= 64, `Expected capped score <= 64, got ${match.confidenceScore}`);
    assert.equal(match.flagged, true);
    assert.ok(match.flagReasons.length >= 1);
    assert.equal(match.foundItem.isDescriptionProtected, true);
    assert.equal(match.foundItem.contactEmail, undefined);
    assert.equal(match.foundItem.contactPhone, undefined);

    // Meetup coordination remains blocked until ownership verification succeeds
    const meetupBlocked = await fetch(
      `${srv.baseUrl}/api/matches/${match.id}/meetup`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ locationName: 'Library Desk' }),
      },
    );
    assert.equal(meetupBlocked.status, 409);

    // 3. Tiny 1x1 pixel stub PNG -> flagged as suspicious
    const tinyForm = new FormData();
    tinyForm.set('type', 'found');
    tinyForm.set('title', 'Leather Wallet');
    tinyForm.set('category', 'Wallet');
    tinyForm.set('description', 'Brown leather wallet found by Student Center steps.');
    tinyForm.set('location', 'Student Center');
    tinyForm.set('timestamp', new Date().toISOString());
    tinyForm.set('contactEmail', 'finder.tiny@campus.edu');
    tinyForm.set('contactPhone', '+1 (555) 444-3322');
    tinyForm.set(
      'image',
      new Blob([buildTestPngBuffer(1, 1, 180)], { type: 'image/png' }),
      'wallet_photo.png',
    );
    const tinyRes = await fetch(`${srv.baseUrl}/api/items`, {
      method: 'POST',
      body: tinyForm,
    });
    assert.equal(tinyRes.status, 201);
    const tinyData = await tinyRes.json();
    assert.equal(tinyData.item.flagged, true);
    assert.match(tinyData.item.flagReasons.join(' '), /1x1|small/i);
  } finally {
    await srv.close();
  }
});

test('Gemini multimodal flagged=true flags item and caps match confidence', async () => {
  const mockGeminiClient = {
    models: {
      async generateContent(payload) {
        const promptText = payload.contents[0]?.text || '';
        if (promptText.includes('Analyze this reported campus item')) {
          return {
            text: JSON.stringify({
              primaryColor: 'Blue',
              brand: 'Dell',
              itemType: 'Laptop Backpack',
              distinctiveFeatures: ['Padded sleeve'],
              keywords: ['dell', 'backpack', 'blue'],
              aiSummary: 'Blue Dell backpack report.',
              publicSummary: 'Blue backpack reported.',
              flagged: true,
              flagReasons: ['Attached photo depicts a coffee cup rather than a Dell laptop backpack.'],
            }),
          };
        }
        return {
          text: JSON.stringify({
            confidenceScore: 92,
            reasoning: 'Text and location align closely with found Dell backpack.',
            matchingAttributes: ['Color: Blue', 'Brand: Dell'],
            verificationQuestions: ['Q1?', 'Q2?', 'Q3?'],
            expectedClues: ['Clue 1', 'Clue 2', 'Clue 3'],
          }),
        };
      },
    },
  };

  const srv = await startTestServer({
    geminiApiKey: 'test-key-placeholder',
    geminiClient: mockGeminiClient,
  });

  try {
    const form = new FormData();
    form.set('type', 'lost');
    form.set('title', 'Blue Dell Backpack');
    form.set('category', 'Electronics');
    form.set('description', 'Lost blue Dell backpack near Main Library 2nd Floor.');
    form.set('location', 'Main Library');
    form.set('timestamp', new Date().toISOString());
    form.set('contactEmail', 'gemini.check@campus.edu');
    form.set(
      'image',
      new Blob([buildTestPngBuffer(640, 480, 220)], { type: 'image/png' }),
      'backpack.png',
    );

    const res = await fetch(`${srv.baseUrl}/api/items`, {
      method: 'POST',
      body: form,
    });
    assert.equal(res.status, 201);
    const data = await res.json();
    assert.equal(data.item.flagged, true);
    assert.match(data.item.flagReasons.join(' '), /coffee cup/i);
    assert.ok(data.matchesFound.length >= 1);
    assert.ok(data.matchesFound[0].confidenceScore <= 64);
    assert.equal(data.matchesFound[0].flagged, true);
  } finally {
    await srv.close();
  }
});

test('Customer safety protections: masked Aadhar/ID, location protection, camera JPEG upload, and Permissions-Policy', async () => {
  const srv = await startTestServer();
  try {
    const healthRes = await fetch(`${srv.baseUrl}/api/health`);
    assert.match(
      healthRes.headers.get('permissions-policy') || '',
      /camera=\(self\)/,
    );

    // 1. Camera-captured JPEG upload + full 12-digit Aadhar + exact location
    const jpegBuf = Buffer.alloc(220, 0xaa);
    Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]).copy(jpegBuf, 0);

    const form = new FormData();
    form.set('type', 'lost');
    form.set('title', 'Navy Blue Dell Laptop Backpack');
    form.set('category', 'Electronics');
    form.set(
      'description',
      'Lost navy blue Dell laptop backpack with yellow Pikachu pin and silver Logitech mouse.',
    );
    form.set('location', 'Main Campus Library - 2nd Floor Room 215');
    form.set('latitude', '37.4268');
    form.set('longitude', '-122.1672');
    form.set('timestamp', new Date().toISOString());
    form.set('contactEmail', 'camera.user@campus.edu');
    form.set('contactPhone', '+1 (555) 222-3344');
    form.set('verificationId', '1234 5678 9012');
    form.set('image', new Blob([jpegBuf], { type: 'image/jpeg' }), 'camera_capture_item.jpg');

    const postRes = await fetch(`${srv.baseUrl}/api/items`, {
      method: 'POST',
      body: form,
    });
    assert.equal(postRes.status, 201);
    const postData = await postRes.json();
    const rawResponseText = JSON.stringify(postData);
    assert.equal(rawResponseText.includes('1234 5678 9012'), false);
    assert.equal(rawResponseText.includes('Room 215'), false);
    assert.equal(postData.item.maskedVerificationId, 'XXXX-XXXX-9012');
    assert.equal(postData.item.isLocationProtected, true);
    assert.equal(postData.item.flagged, false);
    assert.equal(postData.item.imageDataUrls.length, 1);

    // 2. Verify match with optional claimant Verification ID -> unlocks exact locations & masked claimant ID
    const verifyRes = await fetch(
      `${srv.baseUrl}/api/matches/match-demo-1/verify`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          answers: [
            'Yellow Pikachu enamel pin',
            'Silver Logitech wireless mouse',
            'Green velcro strap',
          ],
          verificationId: 'STU-2026-9988',
        }),
      },
    );
    assert.equal(verifyRes.status, 200);
    const verifyData = await verifyRes.json();
    assert.equal(verifyData.approved, true);
    assert.equal(verifyData.evaluation.claimantMaskedId, 'Campus ID ST***9988');
    assert.equal(verifyData.evaluation.pickupLocation, 'Main Library 2nd Floor East Wing');
    assert.equal(verifyData.evaluation.ownerLocation, 'Main Campus Library - 2nd Floor');
  } finally {
    await srv.close();
  }
});

test('0-photo optional reporting works seamlessly for text+location matching, verification, and notifications', async () => {
  const srv = await startTestServer();
  try {
    const lostRes = await fetch(`${srv.baseUrl}/api/items`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'lost',
        title: 'Casio Scientific Calculator FX-991EX',
        category: 'Electronics',
        description:
          'Black Casio scientific calculator with initial M.K. scratched on back cover and cracked slide case.',
        location: 'Science Building Room 104',
        timestamp: new Date().toISOString(),
        contactEmail: 'owner.calc@campus.edu',
        contactPhone: '+1 (555) 701-8899',
      }),
    });
    assert.equal(lostRes.status, 201);
    const lostJson = await lostRes.json();
    assert.equal(lostJson.item.flagged, false);
    assert.deepEqual(lostJson.item.imageDataUrls, []);

    const foundRes = await fetch(`${srv.baseUrl}/api/items`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'found',
        title: 'Casio Scientific Calculator FX-991EX',
        category: 'Electronics',
        description:
          'Black Casio scientific calculator found with scratched M.K. initials and cracked slide case.',
        location: 'Science Building Desk',
        timestamp: new Date().toISOString(),
        contactEmail: 'finder.calc@campus.edu',
        contactPhone: '+1 (555) 702-9900',
      }),
    });
    assert.equal(foundRes.status, 201);
    const foundJson = await foundRes.json();
    assert.equal(foundJson.item.flagged, false);
    assert.deepEqual(foundJson.item.imageDataUrls, []);

    const match = foundJson.matchesFound.find((m) => m.lostItemId === lostJson.item.id);
    assert.ok(match, 'Expected 0-photo lost/found match');
    assert.ok(match.confidenceScore >= 50);

    // Notifications & outbox reflect automated alerts
    const notifRes = await fetch(`${srv.baseUrl}/api/notifications`);
    assert.equal(notifRes.status, 200);
    const notifJson = await notifRes.json();
    assert.ok(
      notifJson.notifications.some(
        (n) => n.type === 'match_alert' && (n.emailStatus === 'mock_sent' || n.emailStatus === 'sent'),
      ),
    );
    assert.ok(Array.isArray(notifJson.emailOutbox) && notifJson.emailOutbox.length >= 2);
  } finally {
    await srv.close();
  }
});

test('Multi-photo (2-3) upload succeeds, >3 photos is rejected, and conflicting photos are flagged', async () => {
  const srv = await startTestServer();
  try {
    // 1. Valid 3-photo upload
    const threeForm = new FormData();
    threeForm.set('type', 'lost');
    threeForm.set('title', 'Grey Lenovo Laptop');
    threeForm.set('category', 'Electronics');
    threeForm.set(
      'description',
      'Grey Lenovo ThinkPad laptop with silver hinge sticker and black charger sleeve.',
    );
    threeForm.set('location', 'Engineering Atrium');
    threeForm.set('timestamp', new Date().toISOString());
    threeForm.set('contactEmail', 'multi.photo@campus.edu');
    threeForm.set('contactPhone', '+1 (555) 606-7070');
    threeForm.append(
      'images',
      new Blob([buildTestPngBuffer(640, 480, 220)], { type: 'image/png' }),
      'lenovo_front.png',
    );
    threeForm.append(
      'images',
      new Blob([buildTestPngBuffer(640, 480, 220)], { type: 'image/png' }),
      'lenovo_hinge.png',
    );
    threeForm.append(
      'images',
      new Blob([buildTestPngBuffer(640, 480, 220)], { type: 'image/png' }),
      'lenovo_sleeve.png',
    );

    const threeRes = await fetch(`${srv.baseUrl}/api/items`, {
      method: 'POST',
      body: threeForm,
    });
    assert.equal(threeRes.status, 201);
    const threeData = await threeRes.json();
    assert.equal(threeData.item.imageDataUrls.length, 3);
    assert.equal(threeData.item.flagged, false);

    // 2. Conflicting 2 photos (laptop vs banana) -> flagged
    const conflictForm = new FormData();
    conflictForm.set('type', 'found');
    conflictForm.set('title', 'Grey Lenovo Laptop');
    conflictForm.set('category', 'Electronics');
    conflictForm.set('description', 'Grey Lenovo laptop found near cafeteria seating.');
    conflictForm.set('location', 'Student Union');
    conflictForm.set('timestamp', new Date().toISOString());
    conflictForm.set('contactEmail', 'conflict.photo@campus.edu');
    conflictForm.append(
      'images',
      new Blob([buildTestPngBuffer(640, 480, 220)], { type: 'image/png' }),
      'lenovo_laptop.png',
    );
    conflictForm.append(
      'images',
      new Blob([buildTestPngBuffer(640, 480, 220)], { type: 'image/png' }),
      'banana_snack.png',
    );
    const conflictRes = await fetch(`${srv.baseUrl}/api/items`, {
      method: 'POST',
      body: conflictForm,
    });
    assert.equal(conflictRes.status, 201);
    const conflictData = await conflictRes.json();
    assert.equal(conflictData.item.flagged, true);
    assert.ok(conflictData.item.flagReasons.length >= 1);

    // 3. Reject 4th photo (> MAX_IMAGES = 3)
    const fourForm = new FormData();
    fourForm.set('type', 'lost');
    fourForm.set('title', 'Blue Water Bottle');
    fourForm.set('category', 'Accessories');
    fourForm.set('description', 'Hydro Flask water bottle left near gym lockers.');
    fourForm.set('location', 'Recreation Center');
    fourForm.set('timestamp', new Date().toISOString());
    fourForm.set('contactEmail', 'four.photos@campus.edu');
    for (let i = 1; i <= 4; i += 1) {
      fourForm.append(
        'images',
        new Blob([buildTestPngBuffer(640, 480, 200)], { type: 'image/png' }),
        `bottle_${i}.png`,
      );
    }
    const fourRes = await fetch(`${srv.baseUrl}/api/items`, {
      method: 'POST',
      body: fourForm,
    });
    assert.equal(fourRes.status, 400);
  } finally {
    await srv.close();
  }
});

test('Multi-angle fraud protection flags category contradiction, future timestamps, duplicates, extreme date gaps, and failed verification attempts', async () => {
  const srv = await startTestServer();
  try {
    // 1. Category contradiction (iPhone listed under Books)
    const catRes = await fetch(`${srv.baseUrl}/api/items`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'lost',
        title: 'iPhone 15 Pro Titanium',
        category: 'Books',
        description: 'Lost my iPhone 15 Pro near West Quad fountain.',
        location: 'West Quad',
        timestamp: new Date().toISOString(),
        contactEmail: 'cat.mismatch@campus.edu',
      }),
    });
    assert.equal(catRes.status, 201);
    const catData = await catRes.json();
    assert.equal(catData.item.flagged, true);
    assert.match(catData.item.flagReasons.join(' '), /Category contradiction/i);

    // 2. Future timestamp + spam/repetitive text
    const futureIso = new Date(Date.now() + 72 * 60 * 60 * 1000).toISOString();
    const spamRes = await fetch(`${srv.baseUrl}/api/items`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'found',
        title: 'Found item asap',
        category: 'Other',
        description: 'Click here https://spam.example asap free money contact asap',
        location: 'Main Gate',
        timestamp: futureIso,
        contactEmail: 'spam.user@campus.edu',
      }),
    });
    assert.equal(spamRes.status, 201);
    const spamData = await spamRes.json();
    assert.equal(spamData.item.flagged, true);
    assert.match(spamData.item.flagReasons.join(' '), /future/i);
    assert.match(spamData.item.flagReasons.join(' '), /spam|suspicious phrasing/i);

    // 3. Duplicate submission detection + extreme date mismatch score cap
    const pastIso = new Date(Date.now() - 60 * 24 * 60 * 60 * 1000).toISOString();
    const firstPayload = {
      type: 'lost',
      title: 'Blue Dell Laptop Backpack',
      category: 'Electronics',
      description: 'Navy blue Dell padded laptop backpack lost near Main Library 2nd Floor.',
      location: 'Main Library 2nd Floor',
      timestamp: pastIso,
      contactEmail: 'dup.owner@campus.edu',
    };
    const firstRes = await fetch(`${srv.baseUrl}/api/items`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(firstPayload),
    });
    assert.equal(firstRes.status, 201);
    const firstData = await firstRes.json();
    const dateGapMatch = firstData.matchesFound.find((m) => m.foundItemId === 'item-found-1');
    if (dateGapMatch) {
      assert.equal(dateGapMatch.flagged, true);
      assert.ok(dateGapMatch.confidenceScore <= 64);
    }

    const dupRes = await fetch(`${srv.baseUrl}/api/items`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(firstPayload),
    });
    assert.equal(dupRes.status, 201);
    const dupData = await dupRes.json();
    assert.equal(dupData.item.flagged, true);
    assert.match(dupData.item.flagReasons.join(' '), /Duplicate report/i);

    // 4. Repeated failed verification attempts set suspiciousClaimant flag
    for (let attempt = 1; attempt <= 2; attempt += 1) {
      const failVerifyRes = await fetch(
        `${srv.baseUrl}/api/matches/match-demo-1/verify`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            answers: ['wrong answer', 'do not know', 'maybe orange'],
          }),
        },
      );
      assert.equal(failVerifyRes.status, 200);
      const failJson = await failVerifyRes.json();
      assert.equal(failJson.approved, false);
      assert.equal(failJson.match.failedAttempts, attempt);
      if (attempt >= 2) {
        assert.equal(failJson.match.suspiciousClaimant, true);
      }
    }
  } finally {
    await srv.close();
  }
});

test('Editing a submitted item report updates details, coordinates, masked ID, and optional photos before recovery, and locks after verification', async () => {
  const srv = await startTestServer();
  try {
    // 1. Create an open Lost item with 1 initial photo
    const createForm = new FormData();
    createForm.set('type', 'lost');
    createForm.set('title', 'Blue Water Bottle');
    createForm.set('category', 'Accessories');
    createForm.set(
      'description',
      'Matte blue insulated water bottle lost near Library Café entrance.',
    );
    createForm.set('location', 'Library Café');
    createForm.set('timestamp', new Date().toISOString());
    createForm.set('contactEmail', 'bottle.owner@campus.edu');
    createForm.set('contactPhone', '+1 (555) 310-4455');
    createForm.set(
      'image',
      new Blob([buildTestPngBuffer(640, 480, 220)], { type: 'image/png' }),
      'water_bottle_1.png',
    );

    const createRes = await fetch(`${srv.baseUrl}/api/items`, {
      method: 'POST',
      body: createForm,
    });
    assert.equal(createRes.status, 201);
    const created = await createRes.json();
    const itemId = created.item.id;
    const editToken = created.editToken;
    const initialPhotoUrl = created.item.imageDataUrls[0];
    assert.ok(editToken);
    assert.equal(created.item.editToken, undefined);
    assert.equal(created.item.imageDataUrls.length, 1);

    // 1b. Unauthorized edit without valid editToken is rejected with 403
    const unauthRes = await fetch(`${srv.baseUrl}/api/items/${itemId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Unauthorized Edit' }),
    });
    assert.equal(unauthRes.status, 403);

    // 2. PATCH with valid x-edit-token updates title/location/map pin/masked ID while preserving existing photo & contactEmail
    const patchJsonRes = await fetch(`${srv.baseUrl}/api/items/${itemId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'x-edit-token': editToken,
      },
      body: JSON.stringify({
        title: 'Teal Hydro Flask Water Bottle 32oz',
        location: 'Main Campus Library - Café Wing Room 102',
        latitude: 37.427,
        longitude: -122.167,
        verificationId: '9876',
        description:
          'Teal matte Hydro Flask 32oz bottle with silver bottom dent and campus trail sticker.',
      }),
    });
    assert.equal(patchJsonRes.status, 200);
    const patchJson = await patchJsonRes.json();
    assert.equal(patchJson.item.title, 'Teal Hydro Flask Water Bottle 32oz');
    assert.equal(patchJson.item.maskedVerificationId, 'XXXX-XXXX-9876');
    assert.equal(patchJson.item.flagged, false);
    assert.equal(patchJson.item.imageDataUrls.length, 1);
    assert.ok(patchJson.item.updatedAt);

    // 3. PATCH via multipart keeping initial photo + adding 2nd photo
    const editForm = new FormData();
    editForm.set('title', 'Teal Hydro Flask Water Bottle 32oz');
    editForm.set('retainImageDataUrls', JSON.stringify([initialPhotoUrl]));
    editForm.append(
      'images',
      new Blob([buildTestPngBuffer(640, 480, 220)], { type: 'image/png' }),
      'hydro_flask_sticker.png',
    );
    const multiEditRes = await fetch(`${srv.baseUrl}/api/items/${itemId}`, {
      method: 'PATCH',
      headers: { 'x-edit-token': editToken },
      body: editForm,
    });
    assert.equal(multiEditRes.status, 200);
    const multiEditData = await multiEditRes.json();
    assert.equal(multiEditData.item.imageDataUrls.length, 2);

    // Reject adding > 3 total photos during edit
    const tooManyForm = new FormData();
    tooManyForm.set('retainImageDataUrls', JSON.stringify(multiEditData.item.imageDataUrls));
    tooManyForm.append(
      'images',
      new Blob([buildTestPngBuffer(640, 480, 220)], { type: 'image/png' }),
      'bottle_extra_1.png',
    );
    tooManyForm.append(
      'images',
      new Blob([buildTestPngBuffer(640, 480, 220)], { type: 'image/png' }),
      'bottle_extra_2.png',
    );
    const tooManyRes = await fetch(`${srv.baseUrl}/api/items/${itemId}`, {
      method: 'PATCH',
      headers: { 'x-edit-token': editToken },
      body: tooManyForm,
    });
    assert.equal(tooManyRes.status, 400);

    // 4. Editing a recovered item returns 409 Conflict even with valid editToken
    const verifyRes = await fetch(
      `${srv.baseUrl}/api/matches/match-demo-1/verify`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          answers: [
            'Yellow Pikachu enamel pin',
            'Silver Logitech wireless mouse',
            'Green velcro strap',
          ],
        }),
      },
    );
    assert.equal(verifyRes.status, 200);

    const blockedEditRes = await fetch(`${srv.baseUrl}/api/items/item-lost-1`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'x-edit-token': 'seed-edit-token-lost-1',
      },
      body: JSON.stringify({ title: 'Should Fail After Recovery' }),
    });
    assert.equal(blockedEditRes.status, 409);
  } finally {
    await srv.close();
  }
});

test('Transparent match breakdown ("Why It Matched") and search + urgent essentials filters work across endpoints', async () => {
  const srv = await startTestServer();
  try {
    // 1. Seeded & computed matches expose structured matchBreakdown signals
    const matchesRes = await fetch(`${srv.baseUrl}/api/matches`);
    assert.equal(matchesRes.status, 200);
    const matchesData = await matchesRes.json();
    assert.ok(matchesData.matches.length >= 3);
    for (const m of matchesData.matches) {
      assert.ok(m.matchBreakdown);
      assert.equal(typeof m.matchBreakdown.categoryMatch?.matched, 'boolean');
      assert.ok(m.matchBreakdown.locationCloseness?.label);
      assert.ok(m.matchBreakdown.timeProximity?.label);
      assert.ok(Array.isArray(m.matchBreakdown.keywordOverlap?.matchedKeywords));
    }

    // 2. Urgent Essentials filter includes preloaded Student ID Card + newly marked urgent items
    const urgentPostRes = await fetch(`${srv.baseUrl}/api/items`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'lost',
        title: 'Dorm Room Keys with Silver Fob',
        category: 'Accessories',
        description: 'Lost dorm apartment keys with silver fob and gym swipe tag near West Quad.',
        location: 'West Quad',
        timestamp: new Date().toISOString(),
        contactEmail: 'keys.owner@campus.edu',
        isUrgentEssential: true,
      }),
    });
    assert.equal(urgentPostRes.status, 201);
    const urgentPostJson = await urgentPostRes.json();
    assert.equal(urgentPostJson.item.isUrgentEssential, true);

    const urgentListRes = await fetch(`${srv.baseUrl}/api/items?urgent=true`);
    assert.equal(urgentListRes.status, 200);
    const urgentList = await urgentListRes.json();
    assert.ok(urgentList.items.length >= 3);
    assert.ok(urgentList.items.every((item) => item.isUrgentEssential === true));

    const searchRes = await fetch(`${srv.baseUrl}/api/items?search=sony`);
    assert.equal(searchRes.status, 200);
    const searchData = await searchRes.json();
    assert.ok(searchData.items.some((i) => i.title.toLowerCase().includes('sony')));

    const urgentMatchesRes = await fetch(`${srv.baseUrl}/api/matches?urgent=true`);
    assert.equal(urgentMatchesRes.status, 200);
    const urgentMatchesData = await urgentMatchesRes.json();
    assert.ok(urgentMatchesData.matches.some((m) => m.id === 'match-demo-2'));
  } finally {
    await srv.close();
  }
});

test('Safe handover code generation and two-party handover confirmation flow complete cleanly', async () => {
  const srv = await startTestServer();
  try {
    // 1. Pre-verification handover is rejected with 409
    const preHandoverRes = await fetch(
      `${srv.baseUrl}/api/matches/match-demo-1/handover`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role: 'owner', code: 'HND-0000' }),
      },
    );
    assert.equal(preHandoverRes.status, 409);

    // 2. Ownership verification generates handoverCode & initializes awaiting_handover state
    const verifyRes = await fetch(
      `${srv.baseUrl}/api/matches/match-demo-1/verify`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          answers: [
            'Yellow Pikachu enamel pin',
            'Silver Logitech wireless mouse',
            'Green velcro strap',
          ],
        }),
      },
    );
    assert.equal(verifyRes.status, 200);
    const verifyData = await verifyRes.json();
    assert.ok(verifyData.evaluation.handoverCode.startsWith('HND-'));
    assert.equal(verifyData.match.handover.status, 'awaiting_handover');

    const code = verifyData.evaluation.handoverCode;

    // 3. Invalid code is rejected with 400
    const badCodeRes = await fetch(
      `${srv.baseUrl}/api/matches/match-demo-1/handover`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role: 'owner', code: 'WRONG-99' }),
      },
    );
    assert.equal(badCodeRes.status, 400);

    // 4. Owner confirms first -> partial_confirmed
    const ownerRes = await fetch(
      `${srv.baseUrl}/api/matches/match-demo-1/handover`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role: 'owner', code }),
      },
    );
    assert.equal(ownerRes.status, 200);
    const ownerData = await ownerRes.json();
    assert.equal(ownerData.completed, false);
    assert.equal(ownerData.handover.ownerConfirmed, true);
    assert.equal(ownerData.handover.finderConfirmed, false);
    assert.equal(ownerData.handover.status, 'partial_confirmed');

    // 5. Finder confirms second -> completed & emits handover_completed notification
    const finderRes = await fetch(
      `${srv.baseUrl}/api/matches/match-demo-1/handover`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role: 'finder', code }),
      },
    );
    assert.equal(finderRes.status, 200);
    const finderData = await finderRes.json();
    assert.equal(finderData.completed, true);
    assert.equal(finderData.handover.status, 'completed');
    assert.equal(finderData.match.lostItem.handoverCompleted, true);
    assert.equal(finderData.match.foundItem.handoverCompleted, true);
    assert.equal(finderData.notification.type, 'handover_completed');
  } finally {
    await srv.close();
  }
});
