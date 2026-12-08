import { MATCH_CONFIDENCE_THRESHOLD } from '../config.js';

const EXCLUSIVE_CATEGORY_TERMS = {
  Electronics: [
    'iphone',
    'macbook',
    'laptop',
    'ipad',
    'tablet',
    'airpods',
    'earbuds',
    'headphones',
    'charger',
    'calculator',
    'smartwatch',
  ],
  'ID Card': ['student id', 'id card', 'driver license', 'aadhar', 'passport'],
  Wallet: ['wallet', 'bifold', 'purse', 'money clip'],
  Books: ['textbook', 'novel', 'dictionary', 'workbook'],
  Accessories: [
    'hydro flask',
    'water bottle',
    'sunglasses',
    'eyeglasses',
    'umbrella',
    'keychain',
  ],
};

const GENERAL_CATEGORY_KEYWORDS = {
  Electronics: [
    'iphone', 'macbook', 'laptop', 'ipad', 'tablet', 'airpods', 'earbuds',
    'headphones', 'charger', 'mouse', 'calculator', 'camera', 'watch',
    'smartwatch', 'sony', 'dell', 'apple', 'lenovo', 'hp', 'electronic', 'sleeve', 'backpack', 'bag',
  ],
  'ID Card': ['id', 'card', 'badge', 'lanyard', 'student', 'pass', 'license', 'aadhar', 'passport'],
  Wallet: ['wallet', 'purse', 'cardholder', 'bifold', 'clutch', 'money'],
  Books: ['book', 'textbook', 'notebook', 'binder', 'journal', 'novel', 'dictionary', 'workbook'],
  Accessories: [
    'bag', 'backpack', 'kanken', 'bottle', 'flask', 'hydro', 'keys',
    'keychain', 'glasses', 'sunglasses', 'eyeglasses', 'umbrella', 'jacket', 'hat', 'scarf', 'watch',
  ],
};

const ALL_CATEGORY_KEYWORDS = new Set(
  Object.values(GENERAL_CATEGORY_KEYWORDS).flat(),
);

const SUSPICIOUS_FILENAME_TERMS = [
  'stock',
  'shutterstock',
  'istock',
  'getty',
  'dreamstime',
  'depositphotos',
  'freepik',
  'unsplash',
  'pexels',
  'watermark',
  'placeholder',
  'dummy',
  'fake',
  'meme',
  'avatar',
  'sample',
  'random',
  'blank',
  'test-fake',
];

const UNRELATED_SUBJECT_TERMS = [
  'cat',
  'kitten',
  'dog',
  'puppy',
  'bird',
  'animal',
  'pizza',
  'burger',
  'food',
  'banana',
  'coffee',
  'selfie',
  'portrait',
  'car',
  'truck',
  'bicycle',
  'sunset',
  'mountain',
  'beach',
  'ocean',
  'flower',
  'tree',
  'cartoon',
  'anime',
  'shoe',
  'sneaker',
  'sofa',
  'chair',
  'guitar',
  'qrcode',
  'receipt',
];

const SPAM_PHRASES = [
  'http://',
  'https://',
  'free money',
  'click here',
  'whatsapp me',
  'telegram',
  'lorem ipsum',
  'asdfgh',
  'qwertyui',
];

function extractFileSubject(fileName) {
  const base = String(fileName || '')
    .toLowerCase()
    .replace(/\.[a-z0-9]+$/, '');
  const tokens = base
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  return { base, tokens };
}

/**
 * Multi-angle anti-fake and anti-fraud integrity check for a reported item.
 */
export function assessItemIntegrity(item, { checkImageStub = false } = {}) {
  const flagReasons = [];
  const title = String(item.title || '').trim();
  const description = String(item.description || '').trim();
  const combined = `${title} ${description}`.toLowerCase();

  // 1. Category vs. title/description contradiction
  if (item.category && item.category !== 'Other') {
    const selectedKeywords = GENERAL_CATEGORY_KEYWORDS[item.category] || [];
    const hasSelectedCue = selectedKeywords.some((kw) => combined.includes(kw));

    if (!hasSelectedCue) {
      for (const [otherCat, terms] of Object.entries(EXCLUSIVE_CATEGORY_TERMS)) {
        if (otherCat === item.category) continue;
        const matchedTerm = terms.find((t) => combined.includes(t));
        if (matchedTerm) {
          flagReasons.push(
            `Category contradiction: description mentions "${matchedTerm}" (${otherCat}), but category is set to "${item.category}".`,
          );
          break;
        }
      }
    }
  }

  // 2. Impossible / future timestamps
  const parsedTime = Date.parse(item.timestamp);
  const now = Date.now();
  if (Number.isFinite(parsedTime)) {
    if (parsedTime > now + 30 * 60 * 1000) {
      flagReasons.push(
        'Impossible future timestamp: reported date/time is in the future.',
      );
    } else if (parsedTime < now - 2 * 365 * 24 * 60 * 60 * 1000) {
      flagReasons.push(
        'Suspicious timestamp: reported date is more than 2 years old.',
      );
    }
  }

  // 3. Low-effort / spam / copy-paste / gibberish descriptions
  if (/(.)\1{5,}/.test(combined)) {
    flagReasons.push('Low-effort or gibberish character repetition detected.');
  }
  const spamHit = SPAM_PHRASES.find((phrase) => combined.includes(phrase));
  if (spamHit) {
    flagReasons.push(`Suspicious spam/link pattern detected ("${spamHit}").`);
  }
  if (
    title.length >= 6 &&
    description.length >= 6 &&
    title.toLowerCase() === description.toLowerCase()
  ) {
    flagReasons.push(
      'Low-effort copy-paste description: description simply duplicates the title.',
    );
  }
  const descWords = description
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
  if (descWords.length >= 5 && new Set(descWords).size / descWords.length < 0.35) {
    flagReasons.push(
      'Low-effort repetitive text detected in description.',
    );
  }

  // 4. Image alignment & multi-photo consistency checks
  const images = Array.isArray(item.images)
    ? item.images
    : item.imageBase64
      ? [
          {
            base64: item.imageBase64,
            fileName: item.imageFileName,
            sizeBytes: item.imageSizeBytes,
            dimensions: item.imageDimensions,
          },
        ]
      : [];

  const detectedImageCategories = new Set();
  const detectedImageSubjects = new Set();

  for (const img of images) {
    const { base, tokens } = extractFileSubject(img.fileName);

    const suspiciousHit = SUSPICIOUS_FILENAME_TERMS.find((term) =>
      base.includes(term),
    );
    if (suspiciousHit) {
      flagReasons.push(
        `Suspicious or stock/placeholder image filename detected ("${suspiciousHit}").`,
      );
    }

    if (checkImageStub) {
      if (
        img.dimensions &&
        (img.dimensions.width < 16 || img.dimensions.height < 16)
      ) {
        flagReasons.push(
          `Uploaded image resolution (${img.dimensions.width}x${img.dimensions.height}) is too small to be a real item photo.`,
        );
      } else if (
        Number.isFinite(img.sizeBytes) &&
        img.sizeBytes > 0 &&
        img.sizeBytes < 120
      ) {
        flagReasons.push(
          'Uploaded image file is suspiciously small and appears to be a blank or synthetic stub.',
        );
      }
    }

    const unrelatedHit = tokens.find(
      (tok) => UNRELATED_SUBJECT_TERMS.includes(tok) && !combined.includes(tok),
    );
    if (unrelatedHit) {
      flagReasons.push(
        `Uploaded image subject ("${unrelatedHit}") does not match "${item.title}".`,
      );
      detectedImageSubjects.add(unrelatedHit);
    }

    if (item.category && item.category !== 'Other') {
      const allowedWords = new Set(GENERAL_CATEGORY_KEYWORDS[item.category] || []);
      const conflictingWord = tokens.find(
        (tok) =>
          ALL_CATEGORY_KEYWORDS.has(tok) &&
          !allowedWords.has(tok) &&
          !combined.includes(tok),
      );
      if (conflictingWord) {
        flagReasons.push(
          `Uploaded image ("${conflictingWord}") contradicts category "${item.category}".`,
        );
      }
    }

    for (const [cat, kws] of Object.entries(EXCLUSIVE_CATEGORY_TERMS)) {
      const hit = tokens.find((tok) => kws.includes(tok));
      if (hit) {
        detectedImageCategories.add(cat);
        detectedImageSubjects.add(hit);
      }
    }
  }

  if (
    images.length >= 2 &&
    (detectedImageCategories.size >= 2 || detectedImageSubjects.size >= 2)
  ) {
    flagReasons.push(
      'Conflicting multiple photos uploaded (images appear to depict different item types/subjects).',
    );
  }

  const uniqueReasons = [...new Set(flagReasons)];
  return {
    flagged: uniqueReasons.length > 0,
    flagReasons: uniqueReasons,
  };
}

/**
 * Checks whether the same contact email is submitting duplicate or rapid-fire spam reports.
 */
export function detectRepeatedSubmission(store, itemData, { excludeItemId = null } = {}) {
  if (!store || !itemData?.contactEmail) return [];
  const email = itemData.contactEmail.toLowerCase();
  const titleNorm = String(itemData.title || '').trim().toLowerCase();
  const descNorm = String(itemData.description || '').trim().toLowerCase();
  const tenMinAgo = Date.now() - 10 * 60 * 1000;

  const sameUserOpen = Array.from(store.items.values()).filter(
    (existing) =>
      existing.id !== excludeItemId &&
      existing.status === 'open' &&
      existing.contactEmail?.toLowerCase() === email,
  );

  const reasons = [];
  const hasDuplicate = sameUserOpen.some(
    (existing) =>
      existing.title?.trim().toLowerCase() === titleNorm &&
      existing.description?.trim().toLowerCase() === descNorm,
  );
  if (hasDuplicate) {
    reasons.push(
      'Duplicate report detected: an identical open report already exists for this contact.',
    );
  }

  const recentCount = sameUserOpen.filter(
    (existing) => Date.parse(existing.createdAt) >= tenMinAgo,
  ).length;
  if (recentCount >= 4) {
    reasons.push(
      'Rapid repeated submissions detected from the same contact in a short window.',
    );
  }

  return reasons;
}

/**
 * Penalizes and caps match confidence when either side is flagged or timestamps contradict.
 */
export function applyMatchFraudGuard(comparison, lostItem, foundItem) {
  const reasons = [];
  if (lostItem?.flagged) {
    reasons.push(
      `Lost report flagged: ${(lostItem.flagReasons || []).join('; ') || 'suspicious submission'}`,
    );
  }
  if (foundItem?.flagged) {
    reasons.push(
      `Found report flagged: ${(foundItem.flagReasons || []).join('; ') || 'suspicious submission'}`,
    );
  }

  const lostTime = Date.parse(lostItem?.timestamp);
  const foundTime = Date.parse(foundItem?.timestamp);
  if (Number.isFinite(lostTime) && Number.isFinite(foundTime)) {
    const diffDays = Math.abs(foundTime - lostTime) / (24 * 60 * 60 * 1000);
    if (diffDays > 30) {
      reasons.push(
        `Extreme date mismatch: reports are ${Math.round(diffDays)} days apart.`,
      );
    } else if (lostTime - foundTime > 7 * 24 * 60 * 60 * 1000) {
      reasons.push(
        'Timeline contradiction: item was reported found more than 7 days before it was reported lost.',
      );
    }
  }

  if (reasons.length === 0) {
    return {
      ...comparison,
      flagged: false,
      flagReasons: [],
    };
  }

  const bothFlagged = Boolean(lostItem?.flagged && foundItem?.flagged);
  const penalty = bothFlagged ? 35 : 25;
  const cap = bothFlagged ? 55 : 64;
  const guardedScore = Math.min(
    cap,
    Math.max(0, comparison.confidenceScore - penalty),
  );
  const keepQuestions = guardedScore >= MATCH_CONFIDENCE_THRESHOLD;

  const nextBreakdown = comparison.matchBreakdown
    ? {
        ...comparison.matchBreakdown,
        integrityPenalty: -penalty,
      }
    : undefined;

  return {
    ...comparison,
    confidenceScore: guardedScore,
    matchBreakdown: nextBreakdown,
    reasoning: `Caution (score penalized & capped at ${cap}%): ${reasons.join(' | ')}. ${comparison.reasoning}`.slice(
      0,
      600,
    ),
    matchingAttributes: [
      'Caution: Flagged / Risk Check',
      ...(comparison.matchingAttributes || []).slice(0, 4),
    ],
    verificationQuestions: keepQuestions
      ? comparison.verificationQuestions
      : [],
    expectedClues: keepQuestions ? comparison.expectedClues : [],
    flagged: true,
    flagReasons: reasons,
  };
}
