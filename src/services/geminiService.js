import { GoogleGenAI, Type } from '@google/genai';
import { GEMINI_MODEL, MATCH_CONFIDENCE_THRESHOLD } from '../config.js';
import { applyMatchFraudGuard, assessItemIntegrity } from '../utils/fraudChecks.js';
import { maskLocation } from '../utils/validation.js';

const COLOR_WORDS = [
  'black',
  'matte black',
  'navy blue',
  'navy',
  'blue',
  'red',
  'green',
  'yellow',
  'teal',
  'white',
  'silver',
  'gray',
  'grey',
  'brown',
  'pink',
  'purple',
  'orange',
  'gold',
  'clear',
];

const BRAND_WORDS = [
  'dell',
  'apple',
  'sony',
  'samsung',
  'lenovo',
  'hp',
  'logitech',
  'anker',
  'bose',
  'jbl',
  'nike',
  'hydro flask',
  'yeti',
  'campus',
];

const STOP_WORDS = new Set([
  'the',
  'and',
  'for',
  'with',
  'near',
  'from',
  'that',
  'this',
  'there',
  'have',
  'inside',
  'left',
  'found',
  'lost',
  'item',
  'card',
  'very',
  'some',
  'around',
  'between',
  'after',
  'before',
  'into',
  'onto',
  'small',
  'large',
]);

function tokenize(text) {
  if (!text) return [];
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !STOP_WORDS.has(w));
}

function jaccardSimilarity(tokensA, tokensB) {
  const setA = new Set(tokensA);
  const setB = new Set(tokensB);
  if (setA.size === 0 || setB.size === 0) return 0;
  let intersection = 0;
  for (const token of setA) {
    if (setB.has(token)) intersection += 1;
  }
  const union = new Set([...setA, ...setB]).size;
  return union === 0 ? 0 : intersection / union;
}

function computeHaversineKm(c1, c2) {
  if (!c1 || !c2 || !Number.isFinite(c1.latitude) || !Number.isFinite(c2.latitude)) {
    return null;
  }
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(c2.latitude - c1.latitude);
  const dLon = toRad(c2.longitude - c1.longitude);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(c1.latitude)) *
      Math.cos(toRad(c2.latitude)) *
      Math.sin(dLon / 2) ** 2;
  const d = 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(d * 100) / 100;
}

function buildMatchBreakdown(lostItem, foundItem) {
  const categoryMatched = lostItem.category === foundItem.category;

  const lostTokens = tokenize(`${lostItem.title} ${lostItem.description}`);
  const foundTokens = tokenize(`${foundItem.title} ${foundItem.description}`);
  const foundTokenSet = new Set(foundTokens);
  const matchedKeywords = [...new Set(lostTokens.filter((t) => foundTokenSet.has(t)))].slice(0, 6);
  const textSim = jaccardSimilarity(lostTokens, foundTokens);

  const locSim = jaccardSimilarity(
    tokenize(lostItem.location),
    tokenize(foundItem.location),
  );
  const distanceKm = computeHaversineKm(lostItem.coordinates, foundItem.coordinates);
  let locationScore = Math.round(Math.min(1, locSim * 1.5) * 14);
  if (distanceKm !== null && distanceKm <= 0.6 && locationScore < 10) {
    locationScore = Math.max(locationScore, 10);
  }

  const rawHoursApart =
    Math.abs(new Date(lostItem.timestamp) - new Date(foundItem.timestamp)) /
    (1000 * 60 * 60);
  const hoursApart = Number.isFinite(rawHoursApart)
    ? Math.round(rawHoursApart * 10) / 10
    : null;
  const timeScore =
    hoursApart !== null && hoursApart <= 48 ? (hoursApart <= 4 ? 10 : 5) : 0;

  const lostColor = lostItem.attributes?.primaryColor?.toLowerCase();
  const foundColor = foundItem.attributes?.primaryColor?.toLowerCase();
  const colorMatched = Boolean(
    lostColor &&
      foundColor &&
      lostColor !== 'unspecified' &&
      (lostColor.includes(foundColor) || foundColor.includes(lostColor)),
  );
  const lostBrand = lostItem.attributes?.brand?.toLowerCase();
  const foundBrand = foundItem.attributes?.brand?.toLowerCase();
  const brandMatched = Boolean(
    lostBrand &&
      foundBrand &&
      lostBrand !== 'unbranded' &&
      lostBrand === foundBrand,
  );

  return {
    categoryMatch: {
      matched: categoryMatched,
      score: categoryMatched ? 28 : 0,
      label: categoryMatched
        ? `Exact category match (${lostItem.category})`
        : `Cross-category (${lostItem.category} vs ${foundItem.category})`,
    },
    locationCloseness: {
      score: locationScore,
      distanceKm,
      label:
        distanceKm !== null
          ? `${distanceKm <= 0.1 ? '< 0.1' : distanceKm} km apart`
          : locSim > 0
            ? 'Campus area wording overlaps'
            : 'Different campus areas',
    },
    timeProximity: {
      score: timeScore,
      hoursApart,
      label:
        hoursApart === null
          ? 'Time unavailable'
          : hoursApart < 1
            ? 'Under 1 hour apart'
            : hoursApart <= 48
              ? `${hoursApart}h apart`
              : `${Math.round(hoursApart / 24)} days apart`,
    },
    keywordOverlap: {
      score: Math.round(textSim * 36),
      matchedKeywords,
      label:
        matchedKeywords.length > 0
          ? `${matchedKeywords.length} shared cue(s): ${matchedKeywords.slice(0, 4).join(', ')}`
          : 'Low descriptor overlap',
    },
    attributeMatch: {
      colorMatched,
      brandMatched,
      score: (colorMatched ? 14 : 0) + (brandMatched ? 14 : 0),
      label:
        [
          colorMatched ? `Color (${foundItem.attributes?.primaryColor})` : null,
          brandMatched ? `Brand (${foundItem.attributes?.brand})` : null,
        ]
          .filter(Boolean)
          .join(' & ') || 'No brand/color lock',
    },
    integrityPenalty: 0,
  };
}

function safeParseJson(text) {
  if (!text || typeof text !== 'string') return null;
  const cleaned = text
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```$/i, '')
    .trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    return null;
  }
}

function clampScore(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(100, Math.round(n)));
}

/**
 * Multimodal Google Gemini 2.5 Flash service with deterministic offline fallback.
 */
export class GeminiService {
  /**
   * @param {{ apiKey?: string, model?: string, client?: object }} options
   */
  constructor({ apiKey = '', model = GEMINI_MODEL, client = null } = {}) {
    this.apiKey = apiKey.trim();
    this.model = model;
    this.client =
      client || (this.apiKey ? new GoogleGenAI({ apiKey: this.apiKey }) : null);
  }

  isLiveEnabled() {
    return Boolean(this.client);
  }

  /**
   * Extracts structured visual and identifying attributes from item text + optional image.
   */
  async analyzeItem(item) {
    if (this.client) {
      try {
        const parts = [
          {
            text: [
              'You are the Lost & Found Detective AI.',
              'Analyze this reported campus item (text and optional photo) and extract structured visual/identifying attributes.',
              `Report Type: ${item.type}`,
              `Title: ${item.title}`,
              `Category: ${item.category}`,
              `Location: ${item.location}`,
              `Timestamp: ${item.timestamp}`,
              `Description: ${item.description}`,
              '',
              'Important for publicSummary: If type is "found", write a concise 1-2 sentence public summary that states general item type, color/brand, and location WITHOUT revealing subtle secret details (like pin designs, hidden stickers, exact contents, lockscreen images, key numbers, or specific scratches).',
              'Important for flagged/flagReasons: Check whether the report or any attached photos appear contradictory, stock/fake, spammy, or mismatched with the title/category/description.',
            ].join('\n'),
          },
        ];

        const itemImages = Array.isArray(item.images) && item.images.length > 0
          ? item.images
          : item.imageBase64 && item.imageMimeType
            ? [{ base64: item.imageBase64, mimeType: item.imageMimeType }]
            : [];

        for (const img of itemImages.slice(0, 3)) {
          if (img.base64 && img.mimeType) {
            parts.push({
              inlineData: {
                mimeType: img.mimeType,
                data: img.base64,
              },
            });
          }
        }

        const response = await this.client.models.generateContent({
          model: this.model,
          contents: parts,
          config: {
            temperature: 0.2,
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                primaryColor: { type: Type.STRING },
                brand: { type: Type.STRING },
                itemType: { type: Type.STRING },
                distinctiveFeatures: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                keywords: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                aiSummary: { type: Type.STRING },
                publicSummary: { type: Type.STRING },
                flagged: { type: Type.BOOLEAN },
                flagReasons: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
              },
              required: [
                'primaryColor',
                'brand',
                'itemType',
                'distinctiveFeatures',
                'keywords',
                'aiSummary',
                'publicSummary',
              ],
            },
          },
        });

        const parsed = safeParseJson(response.text);
        if (parsed && parsed.primaryColor && parsed.publicSummary) {
          const heuristicCheck = assessItemIntegrity(item, { checkImageStub: false });
          const aiFlagReasons =
            parsed.flagged === true && Array.isArray(parsed.flagReasons)
              ? parsed.flagReasons.map(String).slice(0, 4)
              : parsed.flagged === true
                ? ['AI flagged potential mismatch or suspicious details in this report.']
                : [];
          const combinedFlags = [...new Set([...heuristicCheck.flagReasons, ...aiFlagReasons])];

          return {
            attributes: {
              primaryColor: String(parsed.primaryColor).slice(0, 60),
              brand: String(parsed.brand || 'Unbranded').slice(0, 60),
              itemType: String(parsed.itemType || item.category).slice(0, 80),
              distinctiveFeatures: Array.isArray(parsed.distinctiveFeatures)
                ? parsed.distinctiveFeatures.slice(0, 4).map(String)
                : [],
              keywords: Array.isArray(parsed.keywords)
                ? parsed.keywords.slice(0, 10).map((k) => String(k).toLowerCase())
                : [],
              aiSummary: String(parsed.aiSummary || item.title).slice(0, 240),
            },
            publicSummary: String(parsed.publicSummary).slice(0, 300),
            flagged: combinedFlags.length > 0,
            flagReasons: combinedFlags,
            aiMode: 'gemini-2.5-flash',
          };
        }
      } catch (err) {
        console.warn('[GeminiService] analyzeItem fallback triggered:', err.message);
      }
    }

    return this.fallbackAnalyzeItem(item);
  }

  /**
   * Compares a Lost item against a Found item, returning match score (0-100),
   * reasoning, matching attributes, and 3 non-leaking verification questions if score >= 50.
   */
  async compareItems(lostItem, foundItem) {
    if (this.client) {
      try {
        const parts = [
          {
            text: [
              'You are the AI Multimodal Lost & Found Detective.',
              'Compare the LOST item report and FOUND item report below (including any attached images).',
              'Compute a Match Confidence Score (0 to 100) considering visual/text attributes, color, brand, category, location proximity, and timestamp proximity.',
              '',
              '--- LOST ITEM ---',
              `Title: ${lostItem.title}`,
              `Category: ${lostItem.category}`,
              `Location: ${lostItem.location}`,
              `Timestamp: ${lostItem.timestamp}`,
              `Description: ${lostItem.description}`,
              `Extracted Attributes: ${JSON.stringify(lostItem.attributes)}`,
              '',
              '--- FOUND ITEM ---',
              `Title: ${foundItem.title}`,
              `Category: ${foundItem.category}`,
              `Location: ${foundItem.location}`,
              `Timestamp: ${foundItem.timestamp}`,
              `Description: ${foundItem.description}`,
              `Extracted Attributes: ${JSON.stringify(foundItem.attributes)}`,
              '',
              'RULES FOR OUTPUT:',
              '1. "reasoning": Explain why they do or do not match WITHOUT leaking hidden/subtle Found item verification secrets.',
              '2. "matchingAttributes": List 3-5 concise shared traits (e.g., "Color: Blue", "Brand: Dell", "Location: Main Library").',
              `3. If confidenceScore >= ${MATCH_CONFIDENCE_THRESHOLD}, generate EXACTLY 3 specific ownership verification questions ("verificationQuestions") based on subtle or hidden details of the item (scratches, stickers, contents, pin design, lanyard color, key number, lockscreen, ear tips, etc.).`,
              '4. CRITICAL: Questions must NEVER leak or hint at the expected answer (e.g., ask "What color is the lanyard?" NOT "Is the lanyard teal?").',
              '5. Also provide "expectedClues" as an array of 3 concise ground-truth answers corresponding 1-to-1 to the 3 questions (kept server-side only). If confidenceScore < 50, return empty arrays for verificationQuestions and expectedClues.',
            ].join('\n'),
          },
        ];

        const lostImgs = Array.isArray(lostItem.images) && lostItem.images.length > 0
          ? lostItem.images
          : lostItem.imageBase64 && lostItem.imageMimeType
            ? [{ base64: lostItem.imageBase64, mimeType: lostItem.imageMimeType }]
            : [];
        const foundImgs = Array.isArray(foundItem.images) && foundItem.images.length > 0
          ? foundItem.images
          : foundItem.imageBase64 && foundItem.imageMimeType
            ? [{ base64: foundItem.imageBase64, mimeType: foundItem.imageMimeType }]
            : [];

        for (const img of [...lostImgs.slice(0, 3), ...foundImgs.slice(0, 3)]) {
          if (img.base64 && img.mimeType) {
            parts.push({
              inlineData: {
                mimeType: img.mimeType,
                data: img.base64,
              },
            });
          }
        }

        const response = await this.client.models.generateContent({
          model: this.model,
          contents: parts,
          config: {
            temperature: 0.2,
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                confidenceScore: { type: Type.INTEGER },
                reasoning: { type: Type.STRING },
                matchingAttributes: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                verificationQuestions: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                expectedClues: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
              },
              required: [
                'confidenceScore',
                'reasoning',
                'matchingAttributes',
                'verificationQuestions',
                'expectedClues',
              ],
            },
          },
        });

        const parsed = safeParseJson(response.text);
        if (parsed && typeof parsed.confidenceScore !== 'undefined') {
          const score = clampScore(parsed.confidenceScore);
          const questions =
            score >= MATCH_CONFIDENCE_THRESHOLD &&
            Array.isArray(parsed.verificationQuestions)
              ? parsed.verificationQuestions.slice(0, 3).map(String)
              : [];
          const clues =
            score >= MATCH_CONFIDENCE_THRESHOLD &&
            Array.isArray(parsed.expectedClues)
              ? parsed.expectedClues.slice(0, 3).map(String)
              : [];

          if (
            score < MATCH_CONFIDENCE_THRESHOLD ||
            (questions.length === 3 && clues.length === 3)
          ) {
            return applyMatchFraudGuard(
              {
                confidenceScore: score,
                reasoning: String(parsed.reasoning || '').slice(0, 500),
                matchingAttributes: Array.isArray(parsed.matchingAttributes)
                  ? parsed.matchingAttributes.slice(0, 6).map(String)
                  : [],
                matchBreakdown: buildMatchBreakdown(lostItem, foundItem),
                verificationQuestions: questions,
                expectedClues: clues,
                aiMode: 'gemini-2.5-flash',
              },
              lostItem,
              foundItem,
            );
          }
        }
      } catch (err) {
        console.warn('[GeminiService] compareItems fallback triggered:', err.message);
      }
    }

    return this.fallbackCompareItems(lostItem, foundItem);
  }

  /**
   * Evaluates a claimant's 3 answers against the ground-truth details of the Found & Lost items.
   */
  async evaluateOwnershipAnswers({ match, lostItem, foundItem, answers }) {
    if (this.client) {
      try {
        const prompt = [
          'You are the Lost & Found Detective Ownership Judge.',
          'Evaluate whether the claimant truly owns the found item based on their 3 answers.',
          '',
          `Found Item Title: ${foundItem.title}`,
          `Found Item Full Description: ${foundItem.description}`,
          `Lost Item Full Description: ${lostItem ? lostItem.description : 'N/A'}`,
          '',
          'Questions, Ground-Truth Clues, and Claimant Answers:',
          ...match.verificationQuestions.map((q, idx) => {
            const clue = match.expectedClues?.[idx] || 'See found item description';
            const ans = answers[idx] || '';
            return `Q${idx + 1}: ${q}\nExpected Clue: ${clue}\nClaimant Answer: ${ans}`;
          }),
          '',
          'Scoring Rules:',
          '- Approve (approved: true) if the claimant demonstrates accurate knowledge of at least 2 of 3 specific details (minor wording differences, synonyms, or partial specifics are fine if clearly right).',
          '- Reject (approved: false) if answers are vague, guessed, contradicted by the item, or fewer than 2 answers match.',
        ].join('\n');

        const response = await this.client.models.generateContent({
          model: this.model,
          contents: [{ text: prompt }],
          config: {
            temperature: 0.1,
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                approved: { type: Type.BOOLEAN },
                score: { type: Type.INTEGER },
                perQuestionFeedback: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                reasoning: { type: Type.STRING },
              },
              required: [
                'approved',
                'score',
                'perQuestionFeedback',
                'reasoning',
              ],
            },
          },
        });

        const parsed = safeParseJson(response.text);
        if (parsed && typeof parsed.approved === 'boolean') {
          return {
            approved: parsed.approved,
            score: clampScore(parsed.score),
            perQuestionFeedback: Array.isArray(parsed.perQuestionFeedback)
              ? parsed.perQuestionFeedback.slice(0, 3).map(String)
              : [],
            reasoning: String(parsed.reasoning || '').slice(0, 400),
            aiMode: 'gemini-2.5-flash',
          };
        }
      } catch (err) {
        console.warn(
          '[GeminiService] evaluateOwnershipAnswers fallback triggered:',
          err.message,
        );
      }
    }

    return this.fallbackEvaluateAnswers({ match, foundItem, answers });
  }

  /* -------------------------------------------------------------------------- */
  /*                     Deterministic Heuristic Fallback                       */
  /* -------------------------------------------------------------------------- */

  fallbackAnalyzeItem(item) {
    const combined = `${item.title} ${item.description}`.toLowerCase();
    const detectedColor =
      COLOR_WORDS.find((c) => combined.includes(c)) || 'Unspecified';
    const detectedBrand =
      BRAND_WORDS.find((b) => combined.includes(b)) || 'Unbranded';
    const keywords = [...new Set(tokenize(`${item.title} ${item.description}`))].slice(
      0,
      10,
    );

    const formattedColor =
      detectedColor.charAt(0).toUpperCase() + detectedColor.slice(1);
    const formattedBrand =
      detectedBrand === 'Unbranded'
        ? 'Unbranded'
        : detectedBrand.charAt(0).toUpperCase() + detectedBrand.slice(1);

    const safeArea = maskLocation(item.location);
    const publicSummary =
      item.type === 'found'
        ? `${formattedColor !== 'Unspecified' ? `${formattedColor} ` : ''}${item.category} item recovered near ${safeArea}. Subtle identifying details are secured for ownership verification.`
        : item.description.slice(0, 220);

    const integrity = assessItemIntegrity(item, { checkImageStub: true });

    return {
      attributes: {
        primaryColor: formattedColor,
        brand: formattedBrand,
        itemType: item.category,
        distinctiveFeatures: keywords.slice(0, 3),
        keywords,
        aiSummary: `${formattedColor} ${item.title} reported near ${safeArea}.`,
      },
      publicSummary,
      flagged: integrity.flagged,
      flagReasons: integrity.flagReasons,
      aiMode: 'heuristic-fallback',
    };
  }

  fallbackCompareItems(lostItem, foundItem) {
    let score = 0;
    const matchingAttributes = [];

    if (lostItem.category === foundItem.category) {
      score += 28;
      matchingAttributes.push(`Category: ${lostItem.category}`);
    }

    const lostColor = lostItem.attributes?.primaryColor?.toLowerCase();
    const foundColor = foundItem.attributes?.primaryColor?.toLowerCase();
    if (
      lostColor &&
      foundColor &&
      lostColor !== 'unspecified' &&
      (lostColor.includes(foundColor) || foundColor.includes(lostColor))
    ) {
      score += 14;
      matchingAttributes.push(`Color: ${foundItem.attributes.primaryColor}`);
    }

    const lostBrand = lostItem.attributes?.brand?.toLowerCase();
    const foundBrand = foundItem.attributes?.brand?.toLowerCase();
    if (
      lostBrand &&
      foundBrand &&
      lostBrand !== 'unbranded' &&
      lostBrand === foundBrand
    ) {
      score += 14;
      matchingAttributes.push(`Brand: ${foundItem.attributes.brand}`);
    }

    const lostTokens = tokenize(`${lostItem.title} ${lostItem.description}`);
    const foundTokens = tokenize(`${foundItem.title} ${foundItem.description}`);
    const textSim = jaccardSimilarity(lostTokens, foundTokens);
    score += Math.round(textSim * 36);
    if (textSim >= 0.12) {
      matchingAttributes.push('Shared item & feature descriptors');
    }

    const locSim = jaccardSimilarity(
      tokenize(lostItem.location),
      tokenize(foundItem.location),
    );
    if (locSim > 0) {
      score += Math.round(Math.min(1, locSim * 1.5) * 14);
      matchingAttributes.push(`Location proximity: ${maskLocation(foundItem.location)}`);
    }

    const timeDiffHours =
      Math.abs(new Date(lostItem.timestamp) - new Date(foundItem.timestamp)) /
      (1000 * 60 * 60);
    if (Number.isFinite(timeDiffHours) && timeDiffHours <= 48) {
      const timeBonus = timeDiffHours <= 4 ? 10 : 5;
      score += timeBonus;
      matchingAttributes.push(
        `Timeline: ${timeDiffHours < 1 ? '< 1h' : `${Math.round(timeDiffHours)}h`} apart`,
      );
    }

    const confidenceScore = clampScore(score);
    let verificationQuestions = [];
    let expectedClues = [];

    if (confidenceScore >= MATCH_CONFIDENCE_THRESHOLD) {
      const generated = this.buildFallbackQuestions(foundItem);
      verificationQuestions = generated.questions;
      expectedClues = generated.clues;
    }

    return applyMatchFraudGuard(
      {
        confidenceScore,
        reasoning:
          confidenceScore >= MATCH_CONFIDENCE_THRESHOLD
            ? `Detected strong similarity across ${matchingAttributes.slice(0, 3).join(', ')}. Ready for ownership verification.`
            : `Low overlap between "${lostItem.title}" and "${foundItem.title}" across category, attributes, and campus location.`,
        matchingAttributes,
        matchBreakdown: buildMatchBreakdown(lostItem, foundItem),
        verificationQuestions,
        expectedClues,
        aiMode: 'heuristic-fallback',
      },
      lostItem,
      foundItem,
    );
  }

  buildFallbackQuestions(foundItem) {
    const desc = foundItem.description || '';
    const clauses = desc
      .split(/[.;,]+/)
      .map((s) => s.trim())
      .filter((s) => s.length >= 8);

    const questions = [];
    const clues = [];

    if (foundItem.attributes?.primaryColor && foundItem.attributes.primaryColor !== 'Unspecified') {
      questions.push(
        `What is the primary color or finish of the ${foundItem.category.toLowerCase()} item?`,
      );
      clues.push(`${foundItem.attributes.primaryColor} ${foundItem.title}`);
    } else {
      questions.push(
        `Where specifically on campus did you last have or misplace this item?`,
      );
      clues.push(foundItem.location);
    }

    if (clauses.length >= 2) {
      questions.push(
        'What distinctive mark, sticker, accessory, or physical wear helps identify this item?',
      );
      clues.push(clauses[1]);
    } else {
      questions.push(
        'What brand, model, or distinctive label appears on the item?',
      );
      clues.push(`${foundItem.attributes?.brand || ''} ${foundItem.title}`.trim());
    }

    if (clauses.length >= 3) {
      questions.push(
        'What additional detail, personal content, or attachment is included with the item?',
      );
      clues.push(clauses.slice(2).join(' '));
    } else {
      questions.push(
        'Roughly what campus building or area was the item located in?',
      );
      clues.push(foundItem.location);
    }

    return {
      questions: questions.slice(0, 3),
      clues: clues.slice(0, 3),
    };
  }

  fallbackEvaluateAnswers({ match, foundItem, answers }) {
    const foundAllTokens = new Set(
      tokenize(`${foundItem.title} ${foundItem.description} ${foundItem.location}`),
    );
    const perQuestionFeedback = [];
    let passedCount = 0;

    for (let i = 0; i < 3; i += 1) {
      const answerTokens = tokenize(answers[i] || '');
      const clueText = match.expectedClues?.[i] || '';
      const clueTokens = new Set(tokenize(clueText));

      if (answerTokens.length === 0) {
        perQuestionFeedback.push('No meaningful answer provided.');
        continue;
      }

      let clueHits = 0;
      let itemHits = 0;
      for (const t of answerTokens) {
        if (clueTokens.has(t)) clueHits += 1;
        if (foundAllTokens.has(t)) itemHits += 1;
      }

      const matchesClue =
        clueHits >= 1 &&
        (clueHits / Math.max(1, Math.min(clueTokens.size, 4)) >= 0.25 ||
          itemHits >= 2);

      if (matchesClue) {
        passedCount += 1;
        perQuestionFeedback.push('Matches recorded item details.');
      } else {
        perQuestionFeedback.push(
          'Does not match the recorded identifying details.',
        );
      }
    }

    const approved = passedCount >= 2;
    const score = Math.round((passedCount / 3) * 100);
    const reasoning = approved
      ? `Ownership verified (${passedCount}/3 identifying details confirmed). Recovery handoff approved.`
      : `Verification declined (${passedCount}/3 details matched). Answers did not sufficiently match the item's recorded characteristics.`;

    return {
      approved,
      score,
      perQuestionFeedback,
      reasoning,
      aiMode: 'heuristic-fallback',
    };
  }
}
