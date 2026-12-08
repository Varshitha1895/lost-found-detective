import crypto from 'node:crypto';
import { MATCH_CONFIDENCE_THRESHOLD, MAX_IMAGES } from '../config.js';
import { detectRepeatedSubmission } from '../utils/fraudChecks.js';
import { validateItemPayload } from '../utils/validation.js';
import { EmailService } from './emailService.js';

/**
 * Orchestrates the end-to-end Lost & Found Detective workflow:
 * 1. Analyze reported item (multimodal image + text)
 * 2. Cross-compare against opposite-type open items
 * 3. Create matches & autonomous 3-question verification challenges for >= 50% confidence
 * 4. Evaluate claimant answers and dispatch automatic email + recovery notifications
 */
export class DetectiveService {
  constructor({ store, geminiService, emailService = new EmailService() }) {
    this.store = store;
    this.gemini = geminiService;
    this.email = emailService;
  }

  /**
   * Registers a new Lost or Found item, analyzes it, searches for matches,
   * and triggers confirmation + match alert emails.
   */
  async reportItem(validatedData, validatedImagesInput = []) {
    const validatedImages = Array.isArray(validatedImagesInput)
      ? validatedImagesInput.slice(0, 3)
      : validatedImagesInput
        ? [validatedImagesInput]
        : [];
    const primaryImage = validatedImages[0] || null;

    const analysisInput = {
      ...validatedData,
      images: validatedImages,
      imageBase64: primaryImage?.base64 || null,
      imageMimeType: primaryImage?.mimeType || null,
    };

    const analysis = await this.gemini.analyzeItem(analysisInput);
    const repeatReasons = detectRepeatedSubmission(this.store, validatedData);
    const allFlagReasons = [
      ...new Set([...(analysis.flagReasons || []), ...repeatReasons]),
    ];
    const isFlagged = Boolean(analysis.flagged || allFlagReasons.length > 0);

    const editToken = crypto.randomBytes(16).toString('hex');

    const savedItem = this.store.addItem({
      ...validatedData,
      editToken,
      images: validatedImages.map((img) => ({
        dataUrl: img.dataUrl,
        mimeType: img.mimeType,
        base64: img.base64,
        fileName: img.fileName || '',
      })),
      imageDataUrl: primaryImage?.dataUrl || null,
      imageMimeType: primaryImage?.mimeType || null,
      imageBase64: primaryImage?.base64 || null,
      flagged: isFlagged,
      flagReasons: allFlagReasons,
      attributes: analysis.attributes,
      publicSummary: analysis.publicSummary,
    });

    const newMatches = await this.matchItemAgainstStore(savedItem);

    const reportEmail = await this.email.sendItemReportConfirmation(savedItem, {
      analysisMode: analysis.aiMode,
      matchesCount: newMatches.length,
    });

    const matchAlerts = newMatches.flatMap((m) => m.lastEmailAlerts || []);
    const emailAlerts = [reportEmail, ...matchAlerts];

    const publicSaved = this.store.toPublicItem(savedItem);
    this.store.addNotification({
      type: isFlagged ? 'fraud_warning' : 'report_confirmed',
      matchId: newMatches[0]?.id || null,
      recipientEmail: publicSaved.maskedContact,
      title: isFlagged
        ? `Safety Flag on "${savedItem.title}"`
        : `${savedItem.type === 'lost' ? 'Lost' : 'Found'} Report Confirmed — "${savedItem.title}"`,
      message: isFlagged
        ? `Report saved near ${publicSaved.location}, but flagged for review: ${allFlagReasons[0]}`
        : `Report registered near ${publicSaved.location}. ${newMatches.length} potential match${newMatches.length === 1 ? '' : 'es'} detected.`,
      recoveryCode: null,
      emailStatus: reportEmail.status,
      emailMode: reportEmail.mode,
    });

    return {
      item: this.store.toPublicItem(savedItem),
      editToken,
      analysisMode: analysis.aiMode,
      matchesFound: newMatches.map((m) => this.store.toPublicMatch(m)),
      emailStatus: reportEmail.status,
      emailMode: this.email.getMode(),
      emailAlerts,
    };
  }

  /**
   * Updates an open item report before verification/recovery handoff,
   * re-runs integrity checks and rematching, and notifies the reporter.
   */
  async updateItem(itemId, rawBody = {}, newValidatedImages = [], providedEditToken = '') {
    const existing = this.store.getItemById(itemId);
    if (!existing) {
      return { status: 404, error: 'Item not found.' };
    }

    if (existing.editToken) {
      const supplied = String(providedEditToken || '').trim();
      const expectedBuf = Buffer.from(existing.editToken, 'utf8');
      const suppliedBuf = Buffer.from(supplied, 'utf8');
      const tokenMatches =
        supplied.length > 0 &&
        expectedBuf.length === suppliedBuf.length &&
        crypto.timingSafeEqual(expectedBuf, suppliedBuf);
      if (!tokenMatches) {
        return {
          status: 403,
          error: 'Unauthorized: a valid owner edit token is required to edit this report.',
        };
      }
    }

    const existingMatches = Array.from(this.store.matches.values()).filter(
      (m) => m.lostItemId === itemId || m.foundItemId === itemId,
    );
    if (
      existing.status === 'recovered' ||
      existingMatches.some((m) => m.status === 'verified')
    ) {
      return {
        status: 409,
        error: 'Cannot edit a report after ownership verification and recovery handoff.',
      };
    }

    const raw = rawBody && typeof rawBody === 'object' ? rawBody : {};
    const hasLat = Object.prototype.hasOwnProperty.call(raw, 'latitude');
    const hasLon = Object.prototype.hasOwnProperty.call(raw, 'longitude');
    const clearCoords =
      raw.clearCoordinates === true || raw.clearCoordinates === 'true';

    let nextLat = existing.coordinates?.latitude ?? '';
    let nextLon = existing.coordinates?.longitude ?? '';
    if (clearCoords || (hasLat && String(raw.latitude ?? '').trim() === '')) {
      nextLat = '';
      nextLon = '';
    } else if (hasLat || hasLon) {
      nextLat = raw.latitude;
      nextLon = raw.longitude;
    }

    const mergedRaw = {
      type: existing.type,
      title: raw.title ?? existing.title,
      category: raw.category ?? existing.category,
      description: raw.description ?? existing.description,
      location: raw.location ?? existing.location,
      timestamp: raw.timestamp ?? existing.timestamp,
      contactEmail: raw.contactEmail ?? existing.contactEmail,
      contactPhone: Object.prototype.hasOwnProperty.call(raw, 'contactPhone')
        ? raw.contactPhone
        : existing.contactPhone || '',
      latitude: nextLat,
      longitude: nextLon,
      isUrgentEssential: Object.prototype.hasOwnProperty.call(raw, 'isUrgentEssential')
        ? raw.isUrgentEssential
        : existing.isUrgentEssential,
      verificationId: raw.verificationId || '',
    };

    const payloadCheck = validateItemPayload(mergedRaw);
    if (!payloadCheck.valid) {
      return {
        status: 400,
        error: payloadCheck.errors[0],
        errors: payloadCheck.errors,
      };
    }

    const clearVerificationId =
      raw.clearVerificationId === true || raw.clearVerificationId === 'true';
    const nextMaskedVerificationId = raw.verificationId
      ? payloadCheck.data.maskedVerificationId
      : clearVerificationId
        ? null
        : existing.maskedVerificationId || null;

    const existingImages =
      Array.isArray(existing.images) && existing.images.length > 0
        ? existing.images
        : existing.imageDataUrl
          ? [
              {
                dataUrl: existing.imageDataUrl,
                mimeType: existing.imageMimeType || 'image/jpeg',
                base64: existing.imageBase64 || null,
                fileName: 'existing_photo.jpg',
              },
            ]
          : [];

    const clearPhotos = raw.clearPhotos === true || raw.clearPhotos === 'true';
    const appendPhotos = raw.appendPhotos === true || raw.appendPhotos === 'true';
    let retainedList = null;
    if (typeof raw.retainImageDataUrls === 'string') {
      try {
        const parsed = JSON.parse(raw.retainImageDataUrls);
        if (Array.isArray(parsed)) retainedList = parsed;
      } catch {
        return { status: 400, error: 'Invalid retainImageDataUrls format.' };
      }
    } else if (Array.isArray(raw.retainImageDataUrls)) {
      retainedList = raw.retainImageDataUrls;
    }

    let finalImages = existingImages;
    if (clearPhotos) {
      finalImages = [...newValidatedImages];
    } else if (retainedList !== null) {
      const kept = retainedList
        .map((url) => existingImages.find((img) => img.dataUrl === url))
        .filter(Boolean);
      finalImages = [...kept, ...newValidatedImages];
    } else if (newValidatedImages.length > 0) {
      finalImages = appendPhotos
        ? [...existingImages, ...newValidatedImages]
        : [...newValidatedImages];
    }

    if (finalImages.length > MAX_IMAGES) {
      return {
        status: 400,
        error: `Maximum ${MAX_IMAGES} photos allowed per report.`,
      };
    }

    const primaryImage = finalImages[0] || null;
    const analysisInput = {
      ...payloadCheck.data,
      images: finalImages,
      imageBase64: primaryImage?.base64 || null,
      imageMimeType: primaryImage?.mimeType || null,
    };

    const analysis = await this.gemini.analyzeItem(analysisInput);
    const repeatReasons = detectRepeatedSubmission(this.store, payloadCheck.data, {
      excludeItemId: itemId,
    });
    const allFlagReasons = [
      ...new Set([...(analysis.flagReasons || []), ...repeatReasons]),
    ];
    const isFlagged = Boolean(analysis.flagged || allFlagReasons.length > 0);

    const updatedItem = this.store.updateItem(itemId, {
      ...payloadCheck.data,
      maskedVerificationId: nextMaskedVerificationId,
      images: finalImages.map((img) => ({
        dataUrl: img.dataUrl,
        mimeType: img.mimeType,
        base64: img.base64,
        fileName: img.fileName || '',
      })),
      imageDataUrl: primaryImage?.dataUrl || null,
      imageMimeType: primaryImage?.mimeType || null,
      imageBase64: primaryImage?.base64 || null,
      flagged: isFlagged,
      flagReasons: allFlagReasons,
      attributes: analysis.attributes,
      publicSummary: analysis.publicSummary,
    });

    this.store.removeUnverifiedMatchesForItem(itemId);
    const newMatches = await this.matchItemAgainstStore(updatedItem);

    const updateEmail = await this.email.sendItemUpdatedConfirmation(updatedItem, {
      matchesCount: newMatches.length,
    });
    const matchAlerts = newMatches.flatMap((m) => m.lastEmailAlerts || []);
    const emailAlerts = [updateEmail, ...matchAlerts];

    const publicUpdated = this.store.toPublicItem(updatedItem);
    this.store.addNotification({
      type: isFlagged ? 'fraud_warning' : 'item_updated',
      matchId: newMatches[0]?.id || null,
      recipientEmail: publicUpdated.maskedContact,
      title: isFlagged
        ? `Updated Report Flagged — "${updatedItem.title}"`
        : `Report Updated — "${updatedItem.title}"`,
      message: isFlagged
        ? `Updated report near ${publicUpdated.location} has an integrity flag: ${allFlagReasons[0]}`
        : `Report changes saved near ${publicUpdated.location}. ${newMatches.length} potential match${newMatches.length === 1 ? '' : 'es'} evaluated.`,
      recoveryCode: null,
      emailStatus: updateEmail.status,
      emailMode: updateEmail.mode,
    });

    return {
      status: 200,
      result: {
        message: `${updatedItem.type === 'lost' ? 'Lost' : 'Found'} item report updated.`,
        item: publicUpdated,
        analysisMode: analysis.aiMode,
        matchesFound: newMatches.map((m) => this.store.toPublicMatch(m)),
        emailStatus: updateEmail.status,
        emailMode: this.email.getMode(),
        emailAlerts,
      },
    };
  }

  /**
   * Compares an open item against all opposite-type open items.
   */
  async matchItemAgainstStore(item) {
    if (item.status !== 'open') {
      return [];
    }

    const candidates = this.store.getOppositeItems(item.type);
    const createdOrUpdated = [];

    for (const candidate of candidates) {
      const lostItem = item.type === 'lost' ? item : candidate;
      const foundItem = item.type === 'found' ? item : candidate;

      const comparison = await this.gemini.compareItems(lostItem, foundItem);

      if (comparison.confidenceScore >= MATCH_CONFIDENCE_THRESHOLD) {
        const matchRecord = this.store.upsertMatch({
          lostItemId: lostItem.id,
          foundItemId: foundItem.id,
          confidenceScore: comparison.confidenceScore,
          reasoning: comparison.reasoning,
          matchingAttributes: comparison.matchingAttributes,
          matchBreakdown: comparison.matchBreakdown || null,
          verificationQuestions: comparison.verificationQuestions,
          expectedClues: comparison.expectedClues,
          flagged: Boolean(comparison.flagged),
          flagReasons: comparison.flagReasons || [],
          status: 'pending_verification',
        });

        const matchEmailAlerts = await this.email.sendMatchFoundAlerts({
          lostItem,
          foundItem,
          match: matchRecord,
        });
        matchRecord.lastEmailAlerts = matchEmailAlerts;

        createdOrUpdated.push(matchRecord);

        if (comparison.confidenceScore >= 75) {
          this.store.addNotification({
            type: 'match_alert',
            matchId: matchRecord.id,
            recipientEmail: this.store.toPublicItem(lostItem).maskedContact,
            title: `Potential Match Found (${comparison.confidenceScore}%)`,
            message: `AI Detective matched "${lostItem.title}" with "${foundItem.title}". Complete the 3-question ownership check to unlock recovery.`,
            recoveryCode: null,
            emailStatus: matchEmailAlerts[0]?.status || 'skipped',
            emailMode: this.email.getMode(),
          });
        }
      }
    }

    return createdOrUpdated;
  }

  /**
   * Evaluates a claimant's 3 answers for a match and triggers automatic email + recovery notifications.
   */
  async verifyOwnership(matchId, answers, claimantMaskedId = null) {
    const match = this.store.getMatchById(matchId);
    if (!match) {
      return { status: 404, error: 'Match record not found.' };
    }

    if (match.status === 'verified') {
      return {
        status: 409,
        error: 'Ownership for this match has already been verified and recovered.',
      };
    }

    const lostItem = this.store.getItemById(match.lostItemId);
    const foundItem = this.store.getItemById(match.foundItemId);
    if (!foundItem) {
      return { status: 404, error: 'Associated found item no longer exists.' };
    }

    const evaluation = await this.gemini.evaluateOwnershipAnswers({
      match,
      lostItem,
      foundItem,
      answers,
    });

    if (!evaluation.approved) {
      match.failedAttempts = (match.failedAttempts || 0) + 1;
      match.suspiciousClaimant = match.failedAttempts >= 2;
      match.status = 'verification_failed';
      match.verificationResult = {
        approved: false,
        score: evaluation.score,
        perQuestionFeedback: evaluation.perQuestionFeedback,
        reasoning: match.suspiciousClaimant
          ? `${evaluation.reasoning} (Warning: ${match.failedAttempts} failed verification attempts detected.)`
          : evaluation.reasoning,
        aiMode: evaluation.aiMode,
        failedAttempts: match.failedAttempts,
        suspiciousClaimant: match.suspiciousClaimant,
        evaluatedAt: new Date().toISOString(),
      };

      const emailAlerts = await this.email.sendVerificationStatusAlerts({
        match,
        lostItem,
        foundItem,
        evaluation: match.verificationResult,
      });

      const failNotification = lostItem
        ? this.store.addNotification({
            type: 'verification_failed',
            matchId: match.id,
            recipientEmail: this.store.toPublicItem(lostItem).maskedContact,
            title: `Verification Update (${evaluation.score}%) — Retry Available`,
            message: `Ownership verification for "${foundItem.title}" was not approved (${evaluation.score}%). Review your answers and try again.`,
            recoveryCode: null,
            emailStatus: emailAlerts[0]?.status || 'skipped',
            emailMode: this.email.getMode(),
          })
        : null;

      return {
        status: 200,
        result: {
          approved: false,
          match: this.store.toPublicMatch(match),
          evaluation: match.verificationResult,
          notification: failNotification,
          emailStatus: emailAlerts[0]?.status || 'skipped',
          emailMode: this.email.getMode(),
          emailAlerts,
        },
      };
    }

    // Approved: mark match verified, items recovered, and emit email + recovery notifications
    const recoveryCode = `REC-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const handoverCode = `HND-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    match.status = 'verified';
    match.handover = {
      code: handoverCode,
      status: 'awaiting_handover',
      ownerConfirmed: false,
      finderConfirmed: false,
      ownerConfirmedAt: null,
      finderConfirmedAt: null,
      completedAt: null,
    };
    this.store.updateItemStatus(foundItem.id, 'recovered');
    if (lostItem) {
      this.store.updateItemStatus(lostItem.id, 'recovered');
    }

    match.verificationResult = {
      approved: true,
      score: evaluation.score,
      perQuestionFeedback: evaluation.perQuestionFeedback,
      reasoning: evaluation.reasoning,
      aiMode: evaluation.aiMode,
      recoveryCode,
      handoverCode,
      handoffContact: foundItem.contactEmail,
      handoffPhone: foundItem.contactPhone || null,
      ownerContact: lostItem?.contactEmail || null,
      ownerPhone: lostItem?.contactPhone || null,
      pickupLocation: foundItem.location,
      ownerLocation: lostItem?.location || null,
      foundCoordinates: foundItem.coordinates || null,
      lostCoordinates: lostItem?.coordinates || null,
      claimantMaskedId:
        claimantMaskedId || lostItem?.maskedVerificationId || null,
      finderMaskedId: foundItem.maskedVerificationId || null,
      evaluatedAt: new Date().toISOString(),
    };

    const emailAlerts = await this.email.sendVerificationStatusAlerts({
      match,
      lostItem,
      foundItem,
      evaluation: match.verificationResult,
    });

    const recipient = lostItem
      ? lostItem.contactEmail
      : foundItem.contactEmail;
    const phoneNote = foundItem.contactPhone
      ? ` / ${foundItem.contactPhone}`
      : '';

    const notification = this.store.addNotification({
      type: 'recovery_approved',
      matchId: match.id,
      recipientEmail: recipient,
      title: `Ownership Verified — Recovery Code ${recoveryCode}`,
      message: `Recovery alert dispatched to ${recipient}. Please coordinate pickup for "${foundItem.title}" with ${foundItem.contactEmail}${phoneNote} (${foundItem.location}) using code ${recoveryCode}.`,
      recoveryCode,
      emailStatus: emailAlerts[0]?.status || 'skipped',
      emailMode: this.email.getMode(),
    });

    return {
      status: 200,
      result: {
        approved: true,
        match: this.store.toPublicMatch(match),
        evaluation: match.verificationResult,
        notification,
        emailStatus: emailAlerts[0]?.status || 'skipped',
        emailMode: this.email.getMode(),
        emailAlerts,
      },
    };
  }

  /**
   * Saves or updates a coordinated meetup spot for a verified match and sends email alerts.
   */
  async setMeetupSpot(matchId, meetupData) {
    const match = this.store.getMatchById(matchId);
    if (!match) {
      return { status: 404, error: 'Match record not found.' };
    }

    if (match.status !== 'verified') {
      return {
        status: 409,
        error: 'Ownership must be verified before coordinating a meetup spot.',
      };
    }

    const lostItem = this.store.getItemById(match.lostItemId);
    const foundItem = this.store.getItemById(match.foundItemId);

    match.meetupSpot = {
      locationName: meetupData.locationName,
      coordinates: meetupData.coordinates || null,
      notes: meetupData.notes || '',
      scheduledTime: meetupData.scheduledTime || '',
      proposedBy: meetupData.proposedBy || 'both',
      updatedAt: new Date().toISOString(),
    };

    const emailAlerts = await this.email.sendMeetupConfirmedAlerts({
      match,
      lostItem,
      foundItem,
      meetupSpot: match.meetupSpot,
    });

    const recipient = lostItem?.contactEmail || foundItem?.contactEmail || 'claimant@campus.edu';
    const coordText = match.meetupSpot.coordinates
      ? ` (${match.meetupSpot.coordinates.latitude.toFixed(4)}, ${match.meetupSpot.coordinates.longitude.toFixed(4)})`
      : '';
    const notesText = match.meetupSpot.notes ? ` Note: ${match.meetupSpot.notes}` : '';

    const notification = this.store.addNotification({
      type: 'meetup_scheduled',
      matchId: match.id,
      recipientEmail: recipient,
      title: `Meetup Spot Confirmed — ${match.meetupSpot.locationName}`,
      message: `Handover meetup set for "${foundItem?.title || 'Verified Item'}" at ${match.meetupSpot.locationName}${coordText}.${notesText}`,
      recoveryCode: match.verificationResult?.recoveryCode || null,
      emailStatus: emailAlerts[0]?.status || 'skipped',
      emailMode: this.email.getMode(),
    });

    return {
      status: 200,
      result: {
        match: this.store.toPublicMatch(match),
        meetupSpot: match.meetupSpot,
        notification,
        emailStatus: emailAlerts[0]?.status || 'skipped',
        emailMode: this.email.getMode(),
        emailAlerts,
      },
    };
  }

  /**
   * Records two-party physical handover confirmation using the recovery or handover code.
   */
  async confirmHandover(matchId, { role, code }) {
    const match = this.store.getMatchById(matchId);
    if (!match) {
      return { status: 404, error: 'Match record not found.' };
    }
    if (match.status !== 'verified') {
      return {
        status: 409,
        error: 'Ownership must be verified before confirming physical handover.',
      };
    }

    const normalizedRole = String(role || '').trim().toLowerCase();
    if (normalizedRole !== 'owner' && normalizedRole !== 'finder') {
      return {
        status: 400,
        error: 'Handover role must be either "owner" or "finder".',
      };
    }

    const suppliedCode = String(code || '').trim().toUpperCase();
    const expectedHandover = String(match.handover?.code || '').trim().toUpperCase();
    const expectedRecovery = String(match.verificationResult?.recoveryCode || '').trim().toUpperCase();
    if (
      !suppliedCode ||
      (suppliedCode !== expectedHandover && suppliedCode !== expectedRecovery)
    ) {
      return {
        status: 400,
        error: 'Invalid handover or recovery code.',
      };
    }

    if (!match.handover) {
      match.handover = {
        code: expectedHandover || `HND-${crypto.randomBytes(2).toString('hex').toUpperCase()}`,
        status: 'awaiting_handover',
        ownerConfirmed: false,
        finderConfirmed: false,
        ownerConfirmedAt: null,
        finderConfirmedAt: null,
        completedAt: null,
      };
    }

    const nowIso = new Date().toISOString();
    if (normalizedRole === 'owner') {
      match.handover.ownerConfirmed = true;
      match.handover.ownerConfirmedAt = nowIso;
    } else {
      match.handover.finderConfirmed = true;
      match.handover.finderConfirmedAt = nowIso;
    }

    const completed = Boolean(
      match.handover.ownerConfirmed && match.handover.finderConfirmed,
    );
    match.handover.status = completed ? 'completed' : 'partial_confirmed';
    if (completed) {
      match.handover.completedAt = nowIso;
    }

    const lostItem = this.store.getItemById(match.lostItemId);
    const foundItem = this.store.getItemById(match.foundItemId);
    if (completed) {
      if (lostItem) lostItem.handoverCompleted = true;
      if (foundItem) foundItem.handoverCompleted = true;
    }

    const emailAlerts = await this.email.sendHandoverConfirmedAlerts({
      match,
      lostItem,
      foundItem,
      role: normalizedRole,
      completed,
    });

    const recipient =
      normalizedRole === 'owner'
        ? lostItem?.contactEmail || foundItem?.contactEmail || 'owner@campus.edu'
        : foundItem?.contactEmail || lostItem?.contactEmail || 'finder@campus.edu';

    const notification = this.store.addNotification({
      type: completed ? 'handover_completed' : 'handover_partial',
      matchId: match.id,
      recipientEmail: recipient,
      title: completed
        ? `Safe Handover Completed — ${match.handover.code}`
        : `Handover Confirmed by ${normalizedRole === 'owner' ? 'Owner' : 'Finder'}`,
      message: completed
        ? `Both Owner and Finder confirmed physical handover for "${foundItem?.title || 'Verified Item'}" with code ${match.handover.code}.`
        : `${normalizedRole === 'owner' ? 'Owner' : 'Finder'} confirmed handover with code ${match.handover.code}. Waiting for ${normalizedRole === 'owner' ? 'Finder' : 'Owner'} confirmation.`,
      recoveryCode: match.verificationResult?.recoveryCode || null,
      handoverCode: match.handover.code,
      emailStatus: emailAlerts[0]?.status || 'skipped',
      emailMode: this.email.getMode(),
    });

    return {
      status: 200,
      result: {
        completed,
        handover: match.handover,
        match: this.store.toPublicMatch(match),
        notification,
        emailStatus: emailAlerts[0]?.status || 'skipped',
        emailMode: this.email.getMode(),
        emailAlerts,
      },
    };
  }
}
