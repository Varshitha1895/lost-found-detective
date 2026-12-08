import { connectLambda, getStore } from '@netlify/blobs';
import serverless from 'serverless-http';
import { createApp } from '../../src/app.js';

const BLOB_STORE_NAME = 'lost-found-detective';
const BLOB_STATE_KEY = 'state-v1';
const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

const appContext = createApp();
const expressHandler = serverless(appContext.app, {
  binary: ['image/*', 'application/octet-stream'],
});

function normalizeApiPath(rawPath = '/') {
  if (rawPath.startsWith('/.netlify/functions/api')) {
    const suffix = rawPath.slice('/.netlify/functions/api'.length);
    return `/api${suffix.startsWith('/') || suffix === '' ? suffix : `/${suffix}`}`;
  }
  if (!rawPath.startsWith('/api')) {
    return `/api${rawPath.startsWith('/') ? rawPath : `/${rawPath}`}`;
  }
  return rawPath;
}

function getBlobsStoreIfAvailable(event) {
  try {
    if (event?.blobs) {
      connectLambda(event);
      return getStore({ name: BLOB_STORE_NAME, consistency: 'strong' });
    }
  } catch (err) {
    console.warn('[Netlify Blobs] unavailable, using in-memory store:', err?.message || err);
  }
  return null;
}

export const handler = async (event, context) => {
  const normalizedPath = normalizeApiPath(event?.path || event?.rawPath || '/');
  const normalizedEvent = {
    ...event,
    headers: event?.headers || {},
    requestContext: event?.requestContext || {
      identity: { sourceIp: '127.0.0.1' },
    },
    path: normalizedPath,
    rawPath: normalizedPath,
  };

  const blobStore = getBlobsStoreIfAvailable(event);
  if (blobStore) {
    try {
      const saved = await blobStore.get(BLOB_STATE_KEY, {
        type: 'json',
        consistency: 'strong',
      });
      if (saved) {
        appContext.store.importState(saved);
      }
    } catch (err) {
      console.warn('[Netlify Blobs] load error:', err?.message || err);
    }
  }

  const response = await expressHandler(normalizedEvent, context);

  const method = String(event?.httpMethod || 'GET').toUpperCase();
  if (blobStore && MUTATING_METHODS.has(method) && (response?.statusCode || 500) < 500) {
    try {
      await blobStore.setJSON(BLOB_STATE_KEY, appContext.store.exportState());
    } catch (err) {
      console.warn('[Netlify Blobs] save error:', err?.message || err);
    }
  }

  return response;
};
