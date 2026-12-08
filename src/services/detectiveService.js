import crypto from 'node:crypto';
import { MATCH_CONFIDENCE_THRESHOLD } from '../config.js';
import { detectRepeatedSubmission } from '../utils/fraudChecks.js';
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

    const savedItem = this.store.addItem({
      ...validatedData,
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
      analysisMode: analysis.aiMode,
      matchesFound: newMatches.map((m) => this.store.toPublicMatch(m)),
      emailStatus: reportEmail.status,
      emailMode: this.email.getMode(),
      emailAlerts,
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
    match.status = 'verified';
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
}
