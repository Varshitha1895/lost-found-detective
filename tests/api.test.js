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
