import crypto from 'node:crypto';
import { MATCH_CONFIDENCE_THRESHOLD } from '../config.js';

/**
 * Orchestrates the end-to-end Lost & Found Detective workflow:
 * 1. Analyze reported item (multimodal image + text)
 * 2. Cross-compare against opposite-type open items
 * 3. Create matches & autonomous 3-question verification challenges for >= 50% confidence
 * 4. Evaluate claimant answers and issue recovery notifications upon approval
 */
export class DetectiveService {
  constructor({ store, geminiService }) {
    this.store = store;
    this.gemini = geminiService;
  }

  /**
   * Registers a new Lost or Found item, analyzes it, and searches for matches.
   */
  async reportItem(validatedData, validatedImage = null) {
    const analysisInput = {
      ...validatedData,
      imageBase64: validatedImage?.base64 || null,
      imageMimeType: validatedImage?.mimeType || null,
    };

    const analysis = await this.gemini.analyzeItem(analysisInput);

    const savedItem = this.store.addItem({
      ...validatedData,
      imageDataUrl: validatedImage?.dataUrl || null,
      imageMimeType: validatedImage?.mimeType || null,
      imageBase64: validatedImage?.base64 || null,
      attributes: analysis.attributes,
      publicSummary: analysis.publicSummary,
    });

    const newMatches = await this.matchItemAgainstStore(savedItem);

    return {
      item: this.store.toPublicItem(savedItem),
      analysisMode: analysis.aiMode,
      matchesFound: newMatches.map((m) => this.store.toPublicMatch(m)),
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
          status: 'pending_verification',
        });

        createdOrUpdated.push(matchRecord);

        if (comparison.confidenceScore >= 75) {
          this.store.addNotification({
            type: 'match_alert',
            matchId: matchRecord.id,
            recipientEmail: this.store.toPublicItem(lostItem).maskedContact,
            title: `Potential Match Found (${comparison.confidenceScore}%)`,
            message: `AI Detective matched "${lostItem.title}" with "${foundItem.title}". Complete the 3-question ownership check to unlock recovery.`,
            recoveryCode: null,
          });
        }
      }
    }

    return createdOrUpdated;
  }

  /**
   * Evaluates a claimant's 3 answers for a match and triggers a simulated recovery notification if approved.
   */
  async verifyOwnership(matchId, answers) {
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
      match.status = 'verification_failed';
      match.verificationResult = {
        approved: false,
        score: evaluation.score,
        perQuestionFeedback: evaluation.perQuestionFeedback,
        reasoning: evaluation.reasoning,
        aiMode: evaluation.aiMode,
        evaluatedAt: new Date().toISOString(),
      };

      return {
        status: 200,
        result: {
          approved: false,
          match: this.store.toPublicMatch(match),
          evaluation: match.verificationResult,
          notification: null,
        },
      };
    }

    // Approved: mark match verified, items recovered, and emit simulated recovery notification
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
      pickupLocation: foundItem.location,
      evaluatedAt: new Date().toISOString(),
    };

    const recipient = lostItem
      ? lostItem.contactEmail
      : foundItem.contactEmail;

    const notification = this.store.addNotification({
      type: 'recovery_approved',
      matchId: match.id,
      recipientEmail: recipient,
      title: `Ownership Verified — Recovery Code ${recoveryCode}`,
      message: `Simulated recovery notification sent to ${recipient}. Please coordinate pickup for "${foundItem.title}" with ${foundItem.contactEmail} (${foundItem.location}) using code ${recoveryCode}.`,
      recoveryCode,
    });

    return {
      status: 200,
      result: {
        approved: true,
        match: this.store.toPublicMatch(match),
        evaluation: match.verificationResult,
        notification,
      },
    };
  }
}
