import express from 'express';
import multer from 'multer';
import {
  CATEGORIES,
  GEMINI_MODEL,
  MATCH_CONFIDENCE_THRESHOLD,
  MAX_IMAGE_BYTES,
  MAX_IMAGES,
} from '../config.js';
import {
  sanitizeAndMaskVerificationId,
  validateImageFile,
  validateItemPayload,
  validateMeetupPayload,
  validateVerificationAnswers,
} from '../utils/validation.js';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_IMAGE_BYTES,
    files: MAX_IMAGES,
    fields: 20,
  },
});

function handleImageUpload(req, res, next) {
  const contentType = req.headers['content-type'] || '';
  if (!contentType.includes('multipart/form-data')) {
    return next();
  }

  upload.fields([
    { name: 'image', maxCount: MAX_IMAGES },
    { name: 'images', maxCount: MAX_IMAGES },
  ])(req, res, (err) => {
    if (err) {
      if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({
          error: 'Each uploaded photo must be 5 MB or smaller.',
        });
      }
      if (
        err instanceof multer.MulterError &&
        (err.code === 'LIMIT_FILE_COUNT' || err.code === 'LIMIT_UNEXPECTED_FILE')
      ) {
        return res.status(400).json({
          error: `Maximum ${MAX_IMAGES} photos allowed per report.`,
        });
      }
      return res.status(400).json({
        error: err.message || 'Invalid file upload request.',
      });
    }
    return next();
  });
}

function extractValidatedUploadedImages(req) {
  const uploadedFiles = [
    ...(Array.isArray(req.files?.images) ? req.files.images : []),
    ...(Array.isArray(req.files?.image) ? req.files.image : []),
  ];
  if (req.file) {
    uploadedFiles.push(req.file);
  }

  if (uploadedFiles.length > MAX_IMAGES) {
    return { error: `Maximum ${MAX_IMAGES} photos allowed per report.` };
  }

  const validatedImages = [];
  for (const file of uploadedFiles) {
    const imgCheck = validateImageFile(file);
    if (!imgCheck.valid) {
      return { error: imgCheck.error };
    }
    validatedImages.push(imgCheck);
  }

  return { images: validatedImages };
}

/**
 * Creates the REST API router for Lost & Found Detective.
 */
export function createApiRouter({ store, geminiService, detectiveService, emailService }) {
  const router = express.Router();

  router.get('/health', (_req, res) => {
    res.json({
      ok: true,
      status: 'ok',
      service: 'lost-found-detective',
      model: GEMINI_MODEL,
      geminiConfigured: geminiService.isLiveEnabled(),
      aiMode: geminiService.isLiveEnabled() ? 'gemini-live' : 'heuristic-fallback',
      emailConfigured: emailService ? emailService.isLiveEnabled() : false,
      emailMode: emailService ? emailService.getMode() : 'mock-console',
      categories: CATEGORIES,
      matchThreshold: MATCH_CONFIDENCE_THRESHOLD,
      stats: store.getStats(),
    });
  });

  router.get('/items', (req, res) => {
    const type =
      typeof req.query.type === 'string' && req.query.type !== 'all'
        ? req.query.type.toLowerCase()
        : undefined;
    const category =
      typeof req.query.category === 'string' && req.query.category !== 'All'
        ? req.query.category
        : undefined;
    const status =
      typeof req.query.status === 'string' && req.query.status !== 'all'
        ? req.query.status
        : undefined;
    const urgent = req.query.urgent === 'true';
    const search = typeof req.query.search === 'string' ? req.query.search : '';

    const items = store.listItems({ type, category, status, urgent, search });
    res.json({
      ok: true,
      items,
      stats: store.getStats(),
    });
  });

  router.post('/items', handleImageUpload, async (req, res, next) => {
    try {
      const payloadCheck = validateItemPayload(req.body);
      if (!payloadCheck.valid) {
        return res.status(400).json({
          ok: false,
          error: payloadCheck.errors[0],
          errors: payloadCheck.errors,
        });
      }

      const imageResult = extractValidatedUploadedImages(req);
      if (imageResult.error) {
        return res.status(400).json({ ok: false, error: imageResult.error });
      }

      const outcome = await detectiveService.reportItem(
        payloadCheck.data,
        imageResult.images,
      );

      return res.status(201).json({
        ok: true,
        message: `${payloadCheck.data.type === 'lost' ? 'Lost' : 'Found'} item reported and analyzed.`,
        ...outcome,
        stats: store.getStats(),
      });
    } catch (err) {
      return next(err);
    }
  });

  const handleUpdateItem = async (req, res, next) => {
    try {
      const imageResult = extractValidatedUploadedImages(req);
      if (imageResult.error) {
        return res.status(400).json({ ok: false, error: imageResult.error });
      }

      const providedEditToken = req.get('x-edit-token') || req.body?.editToken || '';
      const outcome = await detectiveService.updateItem(
        req.params.id,
        req.body,
        imageResult.images,
        providedEditToken,
      );
      if (outcome.error) {
        return res.status(outcome.status).json({
          ok: false,
          error: outcome.error,
          errors: outcome.errors,
        });
      }

      return res.status(200).json({
        ok: true,
        ...outcome.result,
        stats: store.getStats(),
      });
    } catch (err) {
      return next(err);
    }
  };

  router.patch('/items/:id', handleImageUpload, handleUpdateItem);
  router.put('/items/:id', handleImageUpload, handleUpdateItem);

  router.get('/items/:id', (req, res) => {
    const item = store.getItemById(req.params.id);
    if (!item) {
      return res.status(404).json({ ok: false, error: 'Item not found.' });
    }

    const minScoreParam = Number.parseInt(req.query.minScore || '', 10);
    const minScore = Number.isFinite(minScoreParam)
      ? minScoreParam
      : MATCH_CONFIDENCE_THRESHOLD;

    return res.json({
      ok: true,
      item: store.toPublicItem(item),
      matches: store.getMatchesForItem(item.id, { minScore }),
      stats: store.getStats(),
    });
  });

  router.post('/items/:id/rematch', async (req, res, next) => {
    try {
      const item = store.getItemById(req.params.id);
      if (!item) {
        return res.status(404).json({ ok: false, error: 'Item not found.' });
      }
      const matches = await detectiveService.matchItemAgainstStore(item);
      const emailAlerts = matches.flatMap((m) => m.lastEmailAlerts || []);
      return res.json({
        ok: true,
        matches: matches.map((m) => store.toPublicMatch(m)),
        emailMode: emailService ? emailService.getMode() : 'mock-console',
        emailAlerts,
        stats: store.getStats(),
      });
    } catch (err) {
      return next(err);
    }
  });

  router.get('/matches', (req, res) => {
    const minScoreParam = Number.parseInt(req.query.minScore || '', 10);
    const minScore = Number.isFinite(minScoreParam)
      ? minScoreParam
      : MATCH_CONFIDENCE_THRESHOLD;
    const itemId =
      typeof req.query.itemId === 'string' && req.query.itemId.trim()
        ? req.query.itemId.trim()
        : undefined;
    const urgent = req.query.urgent === 'true';
    const search = typeof req.query.search === 'string' ? req.query.search : '';

    res.json({
      ok: true,
      matches: store.listMatches({ minScore, itemId, urgent, search }),
      stats: store.getStats(),
    });
  });

  router.post('/matches/:id/verify', async (req, res, next) => {
    try {
      const answerCheck = validateVerificationAnswers(req.body?.answers);
      if (!answerCheck.valid) {
        return res.status(400).json({ ok: false, error: answerCheck.error });
      }

      const idCheck = sanitizeAndMaskVerificationId(req.body?.verificationId);
      if (!idCheck.valid) {
        return res.status(400).json({ ok: false, error: idCheck.error });
      }

      const outcome = await detectiveService.verifyOwnership(
        req.params.id,
        answerCheck.answers,
        idCheck.maskedId,
      );

      if (outcome.error) {
        return res.status(outcome.status).json({ ok: false, error: outcome.error });
      }

      return res.status(200).json({
        ok: true,
        ...outcome.result,
        stats: store.getStats(),
      });
    } catch (err) {
      return next(err);
    }
  });

  router.post('/matches/:id/meetup', async (req, res, next) => {
    try {
      const check = validateMeetupPayload(req.body);
      if (!check.valid) {
        return res.status(400).json({ ok: false, error: check.error });
      }

      const outcome = await detectiveService.setMeetupSpot(req.params.id, check.data);
      if (outcome.error) {
        return res.status(outcome.status).json({ ok: false, error: outcome.error });
      }

      return res.status(200).json({
        ok: true,
        ...outcome.result,
        stats: store.getStats(),
      });
    } catch (err) {
      return next(err);
    }
  });

  router.post('/matches/:id/handover', async (req, res, next) => {
    try {
      const role = typeof req.body?.role === 'string' ? req.body.role : '';
      const code = typeof req.body?.code === 'string' ? req.body.code : '';
      const outcome = await detectiveService.confirmHandover(req.params.id, {
        role,
        code,
      });
      if (outcome.error) {
        return res.status(outcome.status).json({ ok: false, error: outcome.error });
      }
      return res.status(200).json({
        ok: true,
        ...outcome.result,
        stats: store.getStats(),
      });
    } catch (err) {
      return next(err);
    }
  });

  router.get('/notifications', (_req, res) => {
    res.json({
      ok: true,
      notifications: store.listNotifications(),
      emailMode: emailService ? emailService.getMode() : 'mock-console',
      emailConfigured: emailService ? emailService.isLiveEnabled() : false,
      emailOutbox: emailService ? emailService.sentLog.slice(0, 20) : [],
    });
  });

  router.post('/demo/reset', (_req, res) => {
    store.resetToDemo();
    res.json({
      ok: true,
      message: 'Demo data restored to initial 3 Lost and 3 Found campus items.',
      stats: store.getStats(),
    });
  });

  return router;
}
