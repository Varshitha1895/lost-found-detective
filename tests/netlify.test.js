import assert from 'node:assert/strict';
import test from 'node:test';
import { handler } from '../netlify/functions/api.js';
import { DataStore } from '../src/store/dataStore.js';

test('Netlify Function handler routes /api and /.netlify/functions/api requests and supports multipart upload', async () => {
  const healthRes = await handler({
    httpMethod: 'GET',
    path: '/.netlify/functions/api/health',
    headers: {},
    queryStringParameters: null,
    body: null,
  });

  assert.equal(healthRes.statusCode, 200);
  const healthJson = JSON.parse(healthRes.body);
  assert.equal(healthJson.status, 'ok');

  const itemsRes = await handler({
    httpMethod: 'GET',
    path: '/api/items',
    headers: {},
    queryStringParameters: { type: 'lost' },
    body: null,
  });
  assert.equal(itemsRes.statusCode, 200);
  const itemsJson = JSON.parse(itemsRes.body);
  assert.ok(itemsJson.items.length >= 3);

  // Multipart form upload through Netlify base64 body
  const jpegBuf = Buffer.alloc(220, 0xbb);
  Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]).copy(jpegBuf, 0);

  const form = new FormData();
  form.set('type', 'lost');
  form.set('title', 'Grey Lenovo Laptop');
  form.set('category', 'Electronics');
  form.set('description', 'Lenovo laptop of grey color with silver hinge sticker.');
  form.set('location', 'University Recreation Center');
  form.set('timestamp', new Date().toISOString());
  form.set('contactEmail', 'netlify.user@campus.edu');
  form.set('contactPhone', '+1 (555) 700-8000');
  form.set('image', new Blob([jpegBuf], { type: 'image/jpeg' }), 'lenovo_laptop.jpg');

  const serializedReq = new Request('https://example.netlify.app/api/items', {
    method: 'POST',
    body: form,
  });
  const bodyBuf = Buffer.from(await serializedReq.arrayBuffer());

  const postRes = await handler({
    httpMethod: 'POST',
    path: '/.netlify/functions/api/items',
    headers: {
      'content-type': serializedReq.headers.get('content-type'),
    },
    isBase64Encoded: true,
    body: bodyBuf.toString('base64'),
  });

  assert.equal(postRes.statusCode, 201);
  const postJson = JSON.parse(postRes.body);
  assert.equal(postJson.item.title, 'Grey Lenovo Laptop');
  assert.equal(postJson.item.flagged, false);
  assert.equal(postJson.item.imageDataUrls.length, 1);
  assert.equal(postJson.item.maskedPhone, '+***-***-8000');
  assert.ok(postJson.editToken);

  // PATCH update works through Netlify Function handler with owner editToken
  const patchRes = await handler({
    httpMethod: 'PATCH',
    path: `/.netlify/functions/api/items/${postJson.item.id}`,
    headers: {
      'content-type': 'application/json',
      'x-edit-token': postJson.editToken,
    },
    body: JSON.stringify({
      title: 'Grey Lenovo ThinkPad X1',
      location: 'Engineering Hall',
    }),
  });
  assert.equal(patchRes.statusCode, 200);
  const patchJson = JSON.parse(patchRes.body);
  assert.equal(patchJson.item.title, 'Grey Lenovo ThinkPad X1');
  assert.equal(patchJson.item.imageDataUrls.length, 1);
});

test('DataStore exportState and importState preserve items, matches, and notifications across serverless invocations', () => {
  const storeA = new DataStore({ seed: true });
  storeA.addItem({
    id: 'item-lost-custom',
    type: 'lost',
    title: 'Grey Lenovo Laptop',
    category: 'Electronics',
    description: 'Grey Lenovo ThinkPad laptop.',
    publicSummary: 'Grey Lenovo laptop lost.',
    location: 'Main Library',
    timestamp: new Date().toISOString(),
    contactEmail: 'user@campus.edu',
    contactPhone: '+1 (555) 111-0000',
    attributes: {},
  });

  const snapshot = storeA.exportState();
  const storeB = new DataStore({ seed: false });
  assert.equal(storeB.importState(snapshot), true);
  assert.equal(storeB.getItemById('item-lost-custom')?.title, 'Grey Lenovo Laptop');
  assert.equal(storeB.listMatches({ minScore: 50 }).length, 3);
});
