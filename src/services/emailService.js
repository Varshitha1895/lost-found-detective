import crypto from 'node:crypto';
import nodemailer from 'nodemailer';
import { maskEmail, maskLocation } from '../utils/validation.js';

/**
 * Automatic email notification service using Nodemailer with a safe
 * mock/console fallback when SMTP credentials are not configured.
 */
export class EmailService {
  /**
   * @param {{
   *   host?: string,
   *   port?: number,
   *   secure?: boolean,
   *   user?: string,
   *   pass?: string,
   *   fromEmail?: string,
   *   transporter?: object | null,
   *   logger?: { info: Function, warn: Function }
   * }} options
   */
  constructor(options = {}) {
    this.host = (options.host || '').trim();
    this.port = Number.isFinite(options.port) ? options.port : 587;
    this.secure = Boolean(options.secure) || this.port === 465;
    this.user = (options.user || '').trim();
    this.pass = options.pass || '';
    this.fromEmail =
      (options.fromEmail || '').trim() ||
      this.user ||
      'Lost & Found Detective <no-reply@campus-lostfound.local>';
    this.logger = options.logger || console;
    this.sentLog = [];

    if (options.transporter) {
      this.transporter = options.transporter;
    } else if (this.host) {
      const transportConfig = {
        host: this.host,
        port: this.port,
        secure: this.secure,
      };
      if (this.user && this.pass) {
        transportConfig.auth = {
          user: this.user,
          pass: this.pass,
        };
      }
      this.transporter = nodemailer.createTransport(transportConfig);
    } else {
      this.transporter = null;
    }
  }

  isLiveEnabled() {
    return Boolean(this.transporter);
  }

  getMode() {
    return this.isLiveEnabled() ? 'smtp-live' : 'mock-console';
  }

  /**
   * Sends a single email (via SMTP if configured, or mock/console fallback).
   * Never throws so missing/broken SMTP credentials never crash the app.
   */
  async sendEmail({ to, subject, text, html, event = 'notification' }) {
    const timestamp = new Date().toISOString();
    const recipient = typeof to === 'string' ? to.trim() : '';

    if (!recipient) {
      return {
        event,
        status: 'skipped',
        mode: this.getMode(),
        recipient: null,
        subject,
        messageId: null,
        timestamp,
        reason: 'No recipient email address provided.',
      };
    }

    const maskedRecipient = maskEmail(recipient);

    if (!this.transporter) {
      const mockId = `mock-${crypto.randomUUID().slice(0, 8)}@campus-lostfound.local`;
      this.logger.info(
        `[Email Mock Fallback] event=${event} to=${maskedRecipient} subject="${subject}"`,
      );
      const record = {
        event,
        status: 'mock_sent',
        mode: 'mock-console',
        recipient: maskedRecipient,
        subject,
        messageId: mockId,
        timestamp,
      };
      this.sentLog.unshift(record);
      return record;
    }

    try {
      const info = await this.transporter.sendMail({
        from: this.fromEmail,
        to: recipient,
        subject,
        text,
        html,
      });

      const record = {
        event,
        status: 'sent',
        mode: 'smtp-live',
        recipient: maskedRecipient,
        subject,
        messageId: info?.messageId || null,
        timestamp,
      };
      this.sentLog.unshift(record);
      return record;
    } catch (err) {
      this.logger.warn(
        `[Email Delivery Error] event=${event} to=${maskedRecipient}: ${err?.message || err}`,
      );
      const record = {
        event,
        status: 'failed',
        mode: 'smtp-live',
        recipient: maskedRecipient,
        subject,
        messageId: null,
        error: err?.message || 'SMTP send failed.',
        timestamp,
      };
      this.sentLog.unshift(record);
      return record;
    }
  }

  async sendItemUpdatedConfirmation(item, { matchesCount = 0 } = {}) {
    const typeLabel = item.type === 'lost' ? 'Lost Item' : 'Found Item';
    const subject = `[Lost & Found Detective] ${typeLabel} Report Updated: ${item.title}`;
    const text = [
      `Your ${typeLabel} report has been updated in The Lost & Found Detective.`,
      '',
      `Title: ${item.title}`,
      `Category: ${item.category}`,
      `Location: ${item.location}`,
      `Re-evaluated Matches: ${matchesCount}`,
    ].join('\n');

    return this.sendEmail({
      to: item.contactEmail,
      subject,
      text,
      event: 'item_updated',
    });
  }

  async sendItemReportConfirmation(item, { analysisMode, matchesCount = 0 } = {}) {
    const typeLabel = item.type === 'lost' ? 'Lost Item' : 'Found Item';
    const subject = `[Lost & Found Detective] ${typeLabel} Report Confirmed: ${item.title}`;
    const coordNote = item.coordinates
      ? `Map Pin: ${item.coordinates.latitude}, ${item.coordinates.longitude}`
      : 'Map Pin: Not specified';
    const protectionNote =
      item.type === 'found'
        ? 'Note: Your subtle item details remain protected from public view until ownership is verified.'
        : 'We will alert you as soon as an AI match is detected.';

    const text = [
      `Your ${typeLabel} report has been registered with The Lost & Found Detective.`,
      '',
      `Title: ${item.title}`,
      `Category: ${item.category}`,
      `Location: ${item.location}`,
      coordNote,
      `Reported Time: ${item.timestamp}`,
      `Summary: ${item.type === 'found' ? item.publicSummary : item.description}`,
      `AI Analysis Mode: ${analysisMode || 'standard'}`,
      `Initial Potential Matches Found: ${matchesCount}`,
      '',
      protectionNote,
    ].join('\n');

    return this.sendEmail({
      to: item.contactEmail,
      subject,
      text,
      event: 'item_reported',
    });
  }

  async sendMatchFoundAlerts({ lostItem, foundItem, match }) {
    const foundPublicSummary = foundItem.publicSummary || foundItem.title;
    const results = [];
    const cautionNote = match?.flagged || lostItem?.flagged || foundItem?.flagged
      ? '\nCaution: One or both reports triggered safety/integrity flags, so match confidence was capped and strict ownership verification is required.'
      : '';

    if (lostItem?.contactEmail) {
      const subject = `[Lost & Found Detective] ${match.confidenceScore}% Match Found for "${lostItem.title}"`;
      const text = [
        `Good news! Our AI Detective found a ${match.confidenceScore}% potential match for your Lost item "${lostItem.title}".`,
        '',
        `Matched Found Item: ${foundItem.title}`,
        `Category: ${foundItem.category}`,
        `Found Area: ${maskLocation(foundItem.location)}`,
        `Public Summary: ${foundPublicSummary}`,
        `AI Reasoning: ${match.reasoning}`,
        cautionNote,
        '',
        'Open the Lost & Found Detective dashboard or Lost Items page to review the match side-by-side and complete the 3-question ownership verification.',
      ].join('\n');

      results.push(
        await this.sendEmail({
          to: lostItem.contactEmail,
          subject,
          text,
          event: 'match_found',
        }),
      );
    }

    if (foundItem?.contactEmail) {
      const subject = `[Lost & Found Detective] Potential Owner Match (${match.confidenceScore}%) for "${foundItem.title}"`;
      const text = [
        `Our AI Detective matched your Found item report "${foundItem.title}" with a Lost item report (${match.confidenceScore}% confidence).`,
        '',
        `Matching Lost Report: ${lostItem?.title || 'Lost Item'}`,
        `Lost Area: ${lostItem?.location ? maskLocation(lostItem.location) : 'Campus area (protected)'}`,
        `AI Reasoning: ${match.reasoning}`,
        '',
        'The claimant must pass the 3-question ownership check before your contact details are unlocked.',
      ].join('\n');

      results.push(
        await this.sendEmail({
          to: foundItem.contactEmail,
          subject,
          text,
          event: 'match_found',
        }),
      );
    }

    return results;
  }

  async sendVerificationStatusAlerts({ match, lostItem, foundItem, evaluation }) {
    const results = [];

    if (!evaluation.approved) {
      if (lostItem?.contactEmail) {
        const subject = `[Lost & Found Detective] Ownership Verification Update (${evaluation.score}%) — "${foundItem.title}"`;
        const text = [
          `Your ownership verification attempt for "${foundItem.title}" was not approved (${evaluation.score}% score).`,
          '',
          `AI Judge Reasoning: ${evaluation.reasoning}`,
          'You may review the item details and retry ownership verification on the dashboard.',
        ].join('\n');

        results.push(
          await this.sendEmail({
            to: lostItem.contactEmail,
            subject,
            text,
            event: 'verification_failed',
          }),
        );
      }
      return results;
    }

    const recoveryCode = evaluation.recoveryCode;
    const finderPhone = foundItem.contactPhone ? ` | Phone: ${foundItem.contactPhone}` : '';
    const ownerPhone = lostItem?.contactPhone ? ` | Phone: ${lostItem.contactPhone}` : '';

    if (lostItem?.contactEmail) {
      const subject = `[Lost & Found Detective] Ownership Verified! Recovery Code ${recoveryCode}`;
      const text = [
        `Congratulations! Your ownership of "${foundItem.title}" has been verified (${evaluation.score}%).`,
        '',
        `Recovery Code: ${recoveryCode}`,
        `Pickup Location: ${foundItem.location}`,
        `Finder Contact: ${foundItem.contactEmail}${finderPhone}`,
        '',
        'Use the interactive Meetup Spot Coordinator in the app to view both location pins and confirm a handover spot.',
      ].join('\n');

      results.push(
        await this.sendEmail({
          to: lostItem.contactEmail,
          subject,
          text,
          event: 'verification_approved',
        }),
      );
    }

    if (foundItem?.contactEmail) {
      const subject = `[Lost & Found Detective] Owner Verified (${recoveryCode}) for "${foundItem.title}"`;
      const text = [
        `An owner has passed verification (${evaluation.score}%) for "${foundItem.title}".`,
        '',
        `Recovery Code: ${recoveryCode}`,
        `Verified Owner Contact: ${lostItem?.contactEmail || 'See dashboard'}${ownerPhone}`,
        '',
        'Please confirm the recovery code during handover and coordinate your meetup spot on the map.',
      ].join('\n');

      results.push(
        await this.sendEmail({
          to: foundItem.contactEmail,
          subject,
          text,
          event: 'verification_approved',
        }),
      );
    }

    return results;
  }

  async sendMeetupConfirmedAlerts({ match, lostItem, foundItem, meetupSpot }) {
    const results = [];
    const coordStr = meetupSpot.coordinates
      ? `${meetupSpot.coordinates.latitude}, ${meetupSpot.coordinates.longitude}`
      : 'Not pinned';
    const timeStr = meetupSpot.scheduledTime || 'Flexible / coordinate directly';
    const notesStr = meetupSpot.notes || 'None';
    const recoveryCode = match.verificationResult?.recoveryCode || 'Verified';

    const recipients = [lostItem?.contactEmail, foundItem?.contactEmail].filter(Boolean);
    const uniqueRecipients = Array.from(new Set(recipients));

    for (const recipient of uniqueRecipients) {
      const subject = `[Lost & Found Detective] Meetup Spot Confirmed: ${meetupSpot.locationName} (${recoveryCode})`;
      const text = [
        `A handover meetup spot has been confirmed for "${foundItem?.title || 'Verified Item'}" (Recovery Code: ${recoveryCode}).`,
        '',
        `Meetup Location: ${meetupSpot.locationName}`,
        `Coordinates: ${coordStr}`,
        `Preferred Time: ${timeStr}`,
        `Notes: ${notesStr}`,
      ].join('\n');

      results.push(
        await this.sendEmail({
          to: recipient,
          subject,
          text,
          event: 'meetup_scheduled',
        }),
      );
    }

    return results;
  }

  async sendHandoverConfirmedAlerts({ match, lostItem, foundItem, role, completed }) {
    const results = [];
    const code = match.handover?.code || match.verificationResult?.recoveryCode || 'Verified';
    const recipients = Array.from(
      new Set([lostItem?.contactEmail, foundItem?.contactEmail].filter(Boolean)),
    );
    const subject = completed
      ? `[Lost & Found Detective] Two-Party Handover Completed (${code})`
      : `[Lost & Found Detective] Handover Confirmation Recorded (${role})`;
    const text = completed
      ? `Both Owner and Finder confirmed physical handover for "${foundItem?.title || 'Verified Item'}" using code ${code}. Recovery is complete!`
      : `${role === 'owner' ? 'Owner' : 'Finder'} confirmed handover for "${foundItem?.title || 'Verified Item'}" (Code: ${code}). Awaiting the second party confirmation to finalize.`;

    for (const recipient of recipients) {
      results.push(
        await this.sendEmail({
          to: recipient,
          subject,
          text,
          event: completed ? 'handover_completed' : 'handover_partial',
        }),
      );
    }

    return results;
  }
}
