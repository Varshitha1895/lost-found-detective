import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getConfig } from './config.js';
import { createApiRouter } from './routes/api.js';
import { DetectiveService } from './services/detectiveService.js';
import { EmailService } from './services/emailService.js';
import { GeminiService } from './services/geminiService.js';
import { DataStore } from './store/dataStore.js';

const __dirname =
  typeof import.meta?.url === 'string' && import.meta.url
    ? path.dirname(fileURLToPath(import.meta.url))
    : path.resolve(process.cwd(), 'src');
const PUBLIC_DIR = path.resolve(__dirname, '..', 'public');

/**
 * Applies defensive HTTP security headers on every response.
 */
function securityHeaders(req, res, next) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(self), microphone=(), geolocation=(self)');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader(
    'Content-Security-Policy',
    [
      "default-src 'self'",
      "img-src 'self' data: https://*.tile.openstreetmap.org",
      "style-src 'self' 'unsafe-inline'",
      "script-src 'self'",
      "connect-src 'self' https:",
      "object-src 'none'",
      "frame-ancestors 'none'",
      "base-uri 'self'",
      "form-action 'self'",
    ].join('; '),
  );

  // Allow configurable cross-origin requests when frontend is deployed separately (e.g. Netlify -> Render)
  const allowedOrigin = (process.env.CORS_ORIGIN || '*').trim();
  const reqOrigin = req.headers.origin;
  if (allowedOrigin === '*' && reqOrigin) {
    res.setHeader('Access-Control-Allow-Origin', reqOrigin);
    res.setHeader('Vary', 'Origin');
  } else if (allowedOrigin && allowedOrigin !== '*') {
    res.setHeader('Access-Control-Allow-Origin', allowedOrigin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, PUT, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Edit-Token');

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }
  return next();
}

/**
 * Factory creating an isolated Express app instance (used by both server.js and tests).
 */
export function createApp(options = {}) {
  const config = getConfig();
  const store = options.store || new DataStore({ seed: options.seed ?? true });
  const geminiService =
    options.geminiService ||
    new GeminiService({
      apiKey: options.geminiApiKey ?? config.geminiApiKey,
      model: config.geminiModel,
      client: options.geminiClient || null,
    });
  const emailService =
    options.emailService ||
    new EmailService({
      ...(options.smtp || config.smtp),
      transporter: options.emailTransporter || null,
    });
  const detectiveService =
    options.detectiveService ||
    new DetectiveService({ store, geminiService, emailService });

  const app = express();
  app.disable('x-powered-by');
  app.use(securityHeaders);
  app.use(express.json({ limit: '1mb' }));

  app.use(
    '/api',
    createApiRouter({ store, geminiService, detectiveService, emailService }),
  );

  app.use(express.static(PUBLIC_DIR));

  // Fallback for root and dedicated SPA client routes
  const spaRoutes = [
    '/',
    '/overview',
    '/lost',
    '/lost/:id',
    '/found',
    '/found/:id',
    '/report',
    '/matches',
    '/notifications',
  ];
  app.get(spaRoutes, (_req, res) => {
    res.sendFile(path.join(PUBLIC_DIR, 'index.html'));
  });

  // Return 404 JSON for unknown API routes
  app.use('/api', (_req, res) => {
    res.status(404).json({ ok: false, error: 'API endpoint not found.' });
  });

  // Global error handler
  app.use((err, _req, res, _next) => {
    console.error('[Server Error]', err?.message || err);
    if (err?.type === 'entity.parse.failed') {
      return res.status(400).json({ ok: false, error: 'Invalid JSON request body.' });
    }
    const status = Number.isInteger(err?.status) ? err.status : 500;
    return res.status(status).json({
      ok: false,
      error:
        status < 500
          ? err.message
          : 'An unexpected internal error occurred. Please try again.',
    });
  });

  return { app, store, geminiService, emailService, detectiveService };
}
