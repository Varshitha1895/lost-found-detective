import crypto from 'node:crypto';
import {
  maskCoordinates,
  maskEmail,
  maskLocation,
  maskPhone,
} from '../utils/validation.js';
import { createSeedData } from './seedData.js';

/**
 * In-memory data store with clean DTO projection to ensure sensitive
 * verification clues and private contact emails are never leaked publicly.
 */
export class DataStore {
  constructor({ seed = true } = {}) {
    this.items = new Map();
    this.matches = new Map();
    this.notifications = [];
    if (seed) {
      this.resetToDemo();
    }
  }

  resetToDemo() {
    this.items.clear();
    this.matches.clear();
    this.notifications = [];

    const seed = createSeedData();
    for (const item of seed.items) {
      this.items.set(item.id, item);
    }
    for (const match of seed.matches) {
      this.matches.set(match.id, match);
    }
    this.notifications.push(...seed.notifications);
  }

  exportState() {
    return {
      items: Array.from(this.items.values()),
      matches: Array.from(this.matches.values()),
      notifications: [...this.notifications],
    };
  }

  importState(snapshot) {
    if (!snapshot || typeof snapshot !== 'object') {
      return false;
    }
    if (!Array.isArray(snapshot.items) || !Array.isArray(snapshot.matches)) {
      return false;
    }
    this.items.clear();
    this.matches.clear();
    this.notifications = [];

    for (const item of snapshot.items) {
      if (item?.id) this.items.set(item.id, item);
    }
    for (const match of snapshot.matches) {
      if (match?.id) this.matches.set(match.id, match);
    }
    if (Array.isArray(snapshot.notifications)) {
      this.notifications.push(...snapshot.notifications);
    }
    return true;
  }

  generateId(prefix) {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
  }

  addItem(itemData) {
    const id = itemData.id || this.generateId(`item-${itemData.type}`);
    const record = {
      ...itemData,
      id,
      status: itemData.status || 'open',
      createdAt: itemData.createdAt || new Date().toISOString(),
    };
    this.items.set(id, record);
    return record;
  }

  getItemById(id) {
    return this.items.get(id) || null;
  }

  listItems({ type, category, status, urgent, search } = {}) {
    const searchTerm = typeof search === 'string' ? search.trim().toLowerCase() : '';
    const urgentOnly = urgent === true || urgent === 'true';

    const all = Array.from(this.items.values()).filter((item) => {
      if (type && item.type !== type) return false;
      if (category && item.category !== category) return false;
      if (status && item.status !== status) return false;
      if (urgentOnly && !item.isUrgentEssential) return false;
      if (searchTerm) {
        const publicView = this.toPublicItem(item);
        const hay = `${publicView.title} ${publicView.description} ${publicView.location} ${publicView.category}`.toLowerCase();
        if (!hay.includes(searchTerm)) return false;
      }
      return true;
    });

    all.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    return all.map((item) => this.toPublicItem(item));
  }

  getOppositeItems(type) {
    const targetType = type === 'lost' ? 'found' : 'lost';
    return Array.from(this.items.values()).filter(
      (item) => item.type === targetType && item.status === 'open',
    );
  }

  updateItemStatus(id, status) {
    const item = this.items.get(id);
    if (!item) return null;
    item.status = status;
    return item;
  }

  updateItem(id, updates) {
    const item = this.items.get(id);
    if (!item) return null;
    Object.assign(item, updates, {
      id: item.id,
      type: item.type,
      updatedAt: new Date().toISOString(),
    });
    return item;
  }

  removeUnverifiedMatchesForItem(itemId) {
    for (const [matchId, match] of this.matches.entries()) {
      if (
        (match.lostItemId === itemId || match.foundItemId === itemId) &&
        match.status !== 'verified'
      ) {
        this.matches.delete(matchId);
      }
    }
  }

  upsertMatch(matchData) {
    const existing = Array.from(this.matches.values()).find(
      (m) =>
        m.lostItemId === matchData.lostItemId &&
        m.foundItemId === matchData.foundItemId,
    );

    if (existing) {
      if (existing.status === 'verified') {
        return existing;
      }
      Object.assign(existing, {
        confidenceScore: matchData.confidenceScore,
        reasoning: matchData.reasoning,
        matchingAttributes: matchData.matchingAttributes,
        matchBreakdown: matchData.matchBreakdown || existing.matchBreakdown || null,
        verificationQuestions: matchData.verificationQuestions,
        expectedClues: matchData.expectedClues,
        flagged: Boolean(matchData.flagged),
        flagReasons: Array.isArray(matchData.flagReasons) ? matchData.flagReasons : [],
        status: matchData.status || existing.status,
      });
      return existing;
    }

    const id = matchData.id || this.generateId('match');
    const record = {
      ...matchData,
      id,
      status: matchData.status || 'pending_verification',
      verificationResult: matchData.verificationResult || null,
      meetupSpot: matchData.meetupSpot || null,
      createdAt: matchData.createdAt || new Date().toISOString(),
    };
    this.matches.set(id, record);
    return record;
  }

  getMatchById(id) {
    return this.matches.get(id) || null;
  }

  listMatches({ minScore = 0, itemId, urgent, search } = {}) {
    const searchTerm = typeof search === 'string' ? search.trim().toLowerCase() : '';
    const urgentOnly = urgent === true || urgent === 'true';

    const all = Array.from(this.matches.values()).filter((m) => {
      if (m.confidenceScore < minScore) return false;
      if (itemId && m.lostItemId !== itemId && m.foundItemId !== itemId) {
        return false;
      }
      if (urgentOnly || searchTerm) {
        const lost = this.getItemById(m.lostItemId);
        const found = this.getItemById(m.foundItemId);
        if (urgentOnly && !lost?.isUrgentEssential && !found?.isUrgentEssential) {
          return false;
        }
        if (searchTerm) {
          const hay = `${lost?.title || ''} ${found?.title || ''} ${m.reasoning || ''}`.toLowerCase();
          if (!hay.includes(searchTerm)) return false;
        }
      }
      return true;
    });
    all.sort((a, b) => b.confidenceScore - a.confidenceScore);
    return all.map((m) => this.toPublicMatch(m));
  }

  getMatchesForItem(itemId, { minScore = 0 } = {}) {
    return this.listMatches({ minScore, itemId });
  }

  addNotification(notification) {
    const record = {
      id: notification.id || this.generateId('notif'),
      createdAt: notification.createdAt || new Date().toISOString(),
      ...notification,
    };
    this.notifications.unshift(record);
    return record;
  }

  listNotifications() {
    return [...this.notifications];
  }

  /**
   * Projects an item safely for public API responses.
   * For Found items that are not yet recovered, confidential subtle details
   * are replaced by `publicSummary` so claimants cannot read verification answers.
   */
  toPublicItem(item) {
    const isRecovered = item.status === 'recovered';
    const isConfidentialFound = item.type === 'found' && !isRecovered;
    const isLocationProtected = !isRecovered;
    const reasons = Array.isArray(item.flagReasons) ? item.flagReasons : [];
    const hasImageFlag = Boolean(
      item.flagged && reasons.some((r) => /image|photo|stock|1x1|small|uploaded/i.test(r)),
    );

    return {
      id: item.id,
      type: item.type,
      title: item.title,
      category: item.category,
      description: isConfidentialFound ? item.publicSummary : item.description,
      isDescriptionProtected: isConfidentialFound,
      location: isLocationProtected ? maskLocation(item.location) : item.location,
      isLocationProtected,
      coordinates: item.coordinates
        ? isLocationProtected
          ? maskCoordinates(item.coordinates)
          : item.coordinates
        : null,
      timestamp: item.timestamp,
      maskedContact: maskEmail(item.contactEmail),
      maskedPhone: item.contactPhone ? maskPhone(item.contactPhone) : null,
      maskedVerificationId: item.maskedVerificationId || null,
      isUrgentEssential: Boolean(item.isUrgentEssential),
      handoverCompleted: Boolean(item.handoverCompleted),
      imageDataUrl: item.imageDataUrl,
      imageDataUrls: Array.isArray(item.images) && item.images.length > 0
        ? item.images.map((img) => img.dataUrl).filter(Boolean)
        : item.imageDataUrl
          ? [item.imageDataUrl]
          : [],
      flagged: Boolean(item.flagged),
      flagReasons: reasons,
      imageFlagged: hasImageFlag,
      imageFlagReason: hasImageFlag ? reasons[0] : null,
      imageAlignmentStatus: hasImageFlag ? 'flagged' : 'aligned',
      attributes: item.attributes,
      status: item.status,
      createdAt: item.createdAt,
      updatedAt: item.updatedAt || null,
    };
  }

  /**
   * Projects a match safely for public API responses.
   * Explicitly strips `expectedClues` so verification answers never leak.
   */
  toPublicMatch(match) {
    const lostItem = this.getItemById(match.lostItemId);
    const foundItem = this.getItemById(match.foundItemId);

    const matchFlagReasons = Array.isArray(match.flagReasons)
      ? [...match.flagReasons]
      : [];
    if (lostItem?.flagged && Array.isArray(lostItem.flagReasons)) {
      for (const r of lostItem.flagReasons) {
        if (!matchFlagReasons.some((existing) => existing.includes(r))) {
          matchFlagReasons.push(`Lost report: ${r}`);
        }
      }
    }
    if (foundItem?.flagged && Array.isArray(foundItem.flagReasons)) {
      for (const r of foundItem.flagReasons) {
        if (!matchFlagReasons.some((existing) => existing.includes(r))) {
          matchFlagReasons.push(`Found report: ${r}`);
        }
      }
    }

    return {
      id: match.id,
      lostItemId: match.lostItemId,
      foundItemId: match.foundItemId,
      lostItem: lostItem ? this.toPublicItem(lostItem) : null,
      foundItem: foundItem ? this.toPublicItem(foundItem) : null,
      confidenceScore: match.confidenceScore,
      reasoning: match.reasoning,
      matchingAttributes: match.matchingAttributes,
      matchBreakdown: match.matchBreakdown || null,
      verificationQuestions: match.verificationQuestions || [],
      flagged: Boolean(match.flagged || lostItem?.flagged || foundItem?.flagged),
      flagReasons: matchFlagReasons,
      hasFlaggedImage: Boolean(lostItem?.flagged || foundItem?.flagged),
      failedAttempts: match.failedAttempts || 0,
      suspiciousClaimant: Boolean(match.suspiciousClaimant),
      status: match.status,
      verificationResult: match.verificationResult,
      meetupSpot: match.meetupSpot || null,
      handover: match.handover || null,
      createdAt: match.createdAt,
    };
  }

  getStats() {
    const items = Array.from(this.items.values());
    const matches = Array.from(this.matches.values());
    return {
      totalItems: items.length,
      lostCount: items.filter((i) => i.type === 'lost').length,
      foundCount: items.filter((i) => i.type === 'found').length,
      recoveredCount: items.filter((i) => i.status === 'recovered').length,
      potentialMatchesCount: matches.filter((m) => m.confidenceScore >= 50)
        .length,
      notificationsCount: this.notifications.length,
    };
  }
}
