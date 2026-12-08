const STORAGE_KEY = 'lfd_local_store_v1';

const COLOR_WORDS = [
  'navy blue', 'matte black', 'black', 'navy', 'blue', 'red', 'green', 'yellow',
  'teal', 'white', 'silver', 'gray', 'grey', 'brown', 'pink', 'purple', 'orange', 'gold', 'clear',
];

const BRAND_WORDS = [
  'dell', 'apple', 'sony', 'samsung', 'lenovo', 'hp', 'logitech', 'anker',
  'bose', 'jbl', 'nike', 'hydro flask', 'yeti', 'campus',
];

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'near', 'from', 'that', 'this', 'there', 'have',
  'inside', 'left', 'found', 'lost', 'item', 'card', 'very', 'some', 'around',
  'between', 'after', 'before', 'into', 'onto', 'small', 'large',
]);

function tokenize(text) {
  if (!text) return [];
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !STOP_WORDS.has(w));
}

function jaccard(a, b) {
  const setA = new Set(a);
  const setB = new Set(b);
  if (!setA.size || !setB.size) return 0;
  let hits = 0;
  for (const t of setA) if (setB.has(t)) hits += 1;
  return hits / new Set([...setA, ...setB]).size;
}

function maskEmail(email) {
  if (!email || !email.includes('@')) return '***';
  const [local, domain] = email.split('@');
  return `${local.slice(0, 1)}***@${domain}`;
}

function maskPhone(phone) {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 7) return '***';
  return `${phone.trim().startsWith('+') ? '+' : ''}***-***-${digits.slice(-4)}`;
}

function maskLocation(location) {
  const clean = String(location || '').trim();
  if (!clean) return 'Campus area (protected)';
  const base = clean.split(/[-–,/]/)[0].trim()
    .replace(/\b\d+[a-zA-Z]?\b/g, '')
    .replace(/\b(room|rm|floor|fl|apt|unit|suite|desk|kiosk|bleachers|wing|counter)\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
  return `${base.length >= 3 ? base : 'Campus'} area (exact spot protected)`;
}

function maskCoords(coords) {
  if (!coords || !Number.isFinite(coords.latitude) || !Number.isFinite(coords.longitude)) return null;
  return {
    latitude: Math.round(coords.latitude * 100) / 100,
    longitude: Math.round(coords.longitude * 100) / 100,
  };
}

function maskVerificationId(rawId) {
  const clean = String(rawId || '').trim();
  if (!clean) return null;
  const digits = clean.replace(/[\s-]/g, '');
  if (/^\d{4}$/.test(digits) || /^\d{12}$/.test(digits)) {
    return `XXXX-XXXX-${digits.slice(-4)}`;
  }
  const maskedMatch = clean.match(/(\d{4})$/);
  if (/^[xX*]+[\s-]?[xX*]*[\s-]?\d{4}$/.test(clean) && maskedMatch) {
    return `XXXX-XXXX-${maskedMatch[1]}`;
  }
  const compact = clean.replace(/[^a-zA-Z0-9]/g, '');
  if (compact.length < 4) return null;
  return `Campus ID ${(compact.slice(0, 2) + '***' + compact.slice(-4)).toUpperCase()}`;
}

function createInitialLocalState() {
  const now = Date.now();
  const hoursAgo = (h) => new Date(now - h * 3600 * 1000).toISOString();
  return {
    items: [
      {
        id: 'item-lost-1',
        type: 'lost',
        title: 'Navy Blue Dell Laptop Backpack',
        category: 'Electronics',
        description:
          'Left my navy blue Dell Pro 15 laptop backpack near the second-floor study carrels. Inside the front zip pocket there is a silver Logitech wireless mouse, a USB-C charger wrapped with a green velcro strap, and a small yellow Pikachu enamel pin clipped to the top handle.',
        publicSummary: 'Navy blue Dell laptop backpack lost near Main Campus Library 2nd floor.',
        location: 'Main Campus Library - 2nd Floor',
        coordinates: { latitude: 37.4268, longitude: -122.1672 },
        timestamp: hoursAgo(4),
        contactEmail: 'maya.lin@campus.edu',
        contactPhone: '+1 (555) 234-8910',
        imageDataUrl: null,
        attributes: { primaryColor: 'Navy Blue', brand: 'Dell' },
        status: 'open',
        createdAt: hoursAgo(3.8),
      },
      {
        id: 'item-found-1',
        type: 'found',
        title: 'Blue Dell Laptop Bag Found by Study Tables',
        category: 'Electronics',
        description:
          'Found a blue Dell padded laptop backpack left unattended by the east window tables. Has a cute yellow Pikachu enamel pin attached to the top handle, a silver Logitech wireless mouse in the front pouch, and a USB-C charger bundled with a green velcro cable tie.',
        publicSummary:
          'Blue Dell laptop backpack turned in from Main Library 2nd Floor East Wing. Subtle identifying contents secured for verification.',
        location: 'Main Library 2nd Floor East Wing',
        coordinates: { latitude: 37.4271, longitude: -122.1667 },
        timestamp: hoursAgo(3.2),
        contactEmail: 'library.desk@campus.edu',
        contactPhone: '+1 (555) 890-1122',
        imageDataUrl: null,
        attributes: { primaryColor: 'Blue', brand: 'Dell' },
        status: 'open',
        createdAt: hoursAgo(3.1),
      },
      {
        id: 'item-lost-2',
        type: 'lost',
        title: 'Campus Student ID Card - Maya Chen',
        category: 'ID Card',
        description:
          'Dropped my campus student ID card somewhere between the Engineering Hall lobby and the coffee kiosk. Card is in a clear plastic sleeve attached to a teal lanyard with a brass locker key (#14) and a holographic star sticker on the back corner.',
        publicSummary: 'Campus student ID card on a lanyard lost near Engineering Hall.',
        location: 'Engineering Hall Lobby',
        coordinates: { latitude: 37.4284, longitude: -122.1731 },
        timestamp: hoursAgo(6),
        contactEmail: 'maya.chen@campus.edu',
        contactPhone: '+1 (555) 412-7734',
        imageDataUrl: null,
        attributes: { primaryColor: 'Teal', brand: 'Campus ID' },
        status: 'open',
        createdAt: hoursAgo(5.5),
      },
      {
        id: 'item-found-2',
        type: 'found',
        title: 'Student ID Card on Lanyard near Coffee Kiosk',
        category: 'ID Card',
        description:
          'Picked up a student ID card in a transparent holder near the Engineering building cafe counter. Attached to a teal fabric lanyard with a small brass key numbered 14 and a holographic star sticker on the reverse side of the card.',
        publicSummary:
          'Student ID card in transparent sleeve turned in at Engineering Hall Coffee Kiosk. Lanyard and attached details secured for verification.',
        location: 'Engineering Hall Coffee Kiosk',
        coordinates: { latitude: 37.4281, longitude: -122.1726 },
        timestamp: hoursAgo(5.1),
        contactEmail: 'eng.security@campus.edu',
        contactPhone: '+1 (555) 890-3344',
        imageDataUrl: null,
        attributes: { primaryColor: 'Teal', brand: 'Campus ID' },
        status: 'open',
        createdAt: hoursAgo(5.0),
      },
      {
        id: 'item-lost-3',
        type: 'lost',
        title: 'Matte Black Sony Wireless Earbuds Case',
        category: 'Electronics',
        description:
          'Lost my matte black Sony WF-1000XM5 wireless earbuds charging case on the bleachers after intramural practice. There is a diagonal scuff mark on the lid hinge, a tiny red dot sticker inside the lid, and the left earbud has a medium foam tip while the right has silicone.',
        publicSummary: 'Matte black Sony wireless earbuds charging case lost at Recreation Center bleachers.',
        location: 'University Recreation Center Bleachers',
        coordinates: { latitude: 37.4252, longitude: -122.1645 },
        timestamp: hoursAgo(2.5),
        contactEmail: 'jordan.patel@campus.edu',
        contactPhone: '+1 (555) 673-2091',
        imageDataUrl: null,
        attributes: { primaryColor: 'Matte Black', brand: 'Sony' },
        status: 'open',
        createdAt: hoursAgo(2.2),
      },
      {
        id: 'item-found-3',
        type: 'found',
        title: 'Black Wireless Earbuds Charging Case',
        category: 'Electronics',
        description:
          'Found a matte black Sony earbuds case under row 3 of the gym bleachers. Noticeable diagonal scratch along the lid hinge, a small red dot sticker under the cover, and mismatched ear tips (one foam, one silicone) on the earbuds.',
        publicSummary:
          'Matte black Sony wireless earbuds case recovered at Campus Rec Center bleachers. Wear marks and internal details secured for verification.',
        location: 'Campus Rec Center - Court 2 Bleachers',
        coordinates: { latitude: 37.4255, longitude: -122.164 },
        timestamp: hoursAgo(1.9),
        contactEmail: 'reccenter.front@campus.edu',
        contactPhone: '+1 (555) 890-5566',
        imageDataUrl: null,
        attributes: { primaryColor: 'Matte Black', brand: 'Sony' },
        status: 'open',
        createdAt: hoursAgo(1.8),
      },
    ],
    matches: [
      {
        id: 'match-demo-1',
        lostItemId: 'item-lost-1',
        foundItemId: 'item-found-1',
        confidenceScore: 94,
        reasoning: 'Strong match across brand (Dell), color (navy/blue), category, and Main Library location.',
        matchingAttributes: ['Color: Navy / Blue', 'Brand: Dell', 'Location: Main Library area'],
        verificationQuestions: [
          'What character or design is on the small enamel pin attached to the top handle?',
          'What brand of computer accessory is stored inside the front zippered pocket?',
          'What color cable tie or strap is wrapped around the charger?',
        ],
        expectedClues: [
          'Yellow Pikachu enamel pin clipped to top handle',
          'Silver Logitech wireless mouse in front pocket',
          'Green velcro strap / cable tie on USB-C charger',
        ],
        status: 'pending_verification',
        verificationResult: null,
        meetupSpot: null,
        createdAt: hoursAgo(3.1),
      },
      {
        id: 'match-demo-2',
        lostItemId: 'item-lost-2',
        foundItemId: 'item-found-2',
        confidenceScore: 91,
        reasoning: 'High-confidence match for a Student ID Card near Engineering Hall with matching lanyard and attachments.',
        matchingAttributes: ['Category: ID Card', 'Location: Engineering Hall area', 'Lanyard & key match'],
        verificationQuestions: [
          'What color is the fabric lanyard attached to the ID card holder?',
          'Besides the ID card, what metal item is clipped to the lanyard and what number is on it?',
          'What decorative sticker is placed on the back of the card?',
        ],
        expectedClues: ['Teal fabric lanyard', 'Small brass key numbered 14', 'Holographic star sticker'],
        status: 'pending_verification',
        verificationResult: null,
        meetupSpot: null,
        createdAt: hoursAgo(5.0),
      },
      {
        id: 'match-demo-3',
        lostItemId: 'item-lost-3',
        foundItemId: 'item-found-3',
        confidenceScore: 96,
        reasoning: 'Near-exact match on matte black Sony earbuds case near Recreation Center bleachers.',
        matchingAttributes: ['Color: Matte Black', 'Brand: Sony', 'Location: Rec Center area'],
        verificationQuestions: [
          'Where on the exterior of the charging case is there a visible scuff or scratch?',
          'What small mark or sticker is visible only when you open the case lid?',
          'What is unusual about the ear tips fitted on the left and right earbuds?',
        ],
        expectedClues: ['Diagonal scuff along lid hinge', 'Tiny red dot sticker inside lid', 'Mismatched foam and silicone ear tips'],
        status: 'pending_verification',
        verificationResult: null,
        meetupSpot: null,
        createdAt: hoursAgo(1.8),
      },
    ],
    notifications: [
      {
        id: 'notif-demo-init',
        type: 'match_alert',
        matchId: 'match-demo-3',
        recipientEmail: 'j***@campus.edu',
        title: 'High-Confidence Match Detected (96%)',
        message: 'Matched "Matte Black Sony Wireless Earbuds Case" near Campus Rec Center. Ownership verification is ready.',
        recoveryCode: null,
        createdAt: hoursAgo(1.8),
      },
    ],
  };
}

function loadLocalDb() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed?.items) && Array.isArray(parsed?.matches)) {
        return parsed;
      }
    }
  } catch {
    // Ignore storage read errors
  }
  const initial = createInitialLocalState();
  saveLocalDb(initial);
  return initial;
}

function saveLocalDb(db) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
  } catch {
    // Ignore quota errors
  }
}

function toPublicItem(item) {
  const isRecovered = item.status === 'recovered';
  const isConf = item.type === 'found' && !isRecovered;
  return {
    id: item.id,
    type: item.type,
    title: item.title,
    category: item.category,
    description: isConf ? item.publicSummary : item.description,
    isDescriptionProtected: isConf,
    location: isRecovered ? item.location : maskLocation(item.location),
    isLocationProtected: !isRecovered,
    coordinates: item.coordinates ? (isRecovered ? item.coordinates : maskCoords(item.coordinates)) : null,
    timestamp: item.timestamp,
    maskedContact: maskEmail(item.contactEmail),
    maskedPhone: maskPhone(item.contactPhone),
    maskedVerificationId: item.maskedVerificationId || null,
    isUrgentEssential: Boolean(item.isUrgentEssential || item.category === 'ID Card' || item.category === 'Wallet'),
    handoverCompleted: Boolean(item.handoverCompleted),
    imageDataUrl: item.imageDataUrl || null,
    imageDataUrls: Array.isArray(item.imageDataUrls) && item.imageDataUrls.length > 0
      ? item.imageDataUrls
      : item.imageDataUrl
        ? [item.imageDataUrl]
        : [],
    flagged: Boolean(item.flagged),
    flagReasons: Array.isArray(item.flagReasons) ? item.flagReasons : [],
    attributes: item.attributes || {},
    status: item.status,
    createdAt: item.createdAt,
  };
}

function toPublicMatch(db, match) {
  const lost = db.items.find((i) => i.id === match.lostItemId);
  const found = db.items.find((i) => i.id === match.foundItemId);
  return {
    id: match.id,
    lostItemId: match.lostItemId,
    foundItemId: match.foundItemId,
    lostItem: lost ? toPublicItem(lost) : null,
    foundItem: found ? toPublicItem(found) : null,
    confidenceScore: match.confidenceScore,
    reasoning: match.reasoning,
    matchingAttributes: match.matchingAttributes || [],
    matchBreakdown: match.matchBreakdown || null,
    verificationQuestions: match.verificationQuestions || [],
    flagged: Boolean(match.flagged || lost?.flagged || found?.flagged),
    flagReasons: match.flagReasons || [],
    failedAttempts: match.failedAttempts || 0,
    suspiciousClaimant: Boolean(match.suspiciousClaimant),
    status: match.status,
    verificationResult: match.verificationResult || null,
    meetupSpot: match.meetupSpot || null,
    handover: match.handover || null,
    createdAt: match.createdAt,
  };
}

function getStats(db) {
  return {
    totalItems: db.items.length,
    lostCount: db.items.filter((i) => i.type === 'lost').length,
    foundCount: db.items.filter((i) => i.type === 'found').length,
    recoveredCount: db.items.filter((i) => i.status === 'recovered').length,
    potentialMatchesCount: db.matches.filter((m) => m.confidenceScore >= 50).length,
    notificationsCount: db.notifications.length,
  };
}

function fileToDataUrl(file) {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(file);
  });
}

function scorePair(lost, found) {
  let score = 0;
  const attrs = [];
  if (lost.category === found.category) {
    score += 28;
    attrs.push(`Category: ${lost.category}`);
  }
  const lc = lost.attributes?.primaryColor?.toLowerCase();
  const fc = found.attributes?.primaryColor?.toLowerCase();
  if (lc && fc && lc !== 'unspecified' && (lc.includes(fc) || fc.includes(lc))) {
    score += 14;
    attrs.push(`Color: ${found.attributes.primaryColor}`);
  }
  const lb = lost.attributes?.brand?.toLowerCase();
  const fb = found.attributes?.brand?.toLowerCase();
  if (lb && fb && lb !== 'unbranded' && lb === fb) {
    score += 14;
    attrs.push(`Brand: ${found.attributes.brand}`);
  }
  const sim = jaccard(tokenize(`${lost.title} ${lost.description}`), tokenize(`${found.title} ${found.description}`));
  score += Math.round(sim * 36);
  if (sim >= 0.12) attrs.push('Shared item & feature descriptors');
  const locSim = jaccard(tokenize(lost.location), tokenize(found.location));
  if (locSim > 0) {
    score += Math.round(Math.min(1, locSim * 1.5) * 14);
    attrs.push(`Location proximity: ${maskLocation(found.location)}`);
  }
  return {
    confidenceScore: Math.min(100, Math.max(0, Math.round(score))),
    matchingAttributes: attrs,
  };
}

function checkLocalIntegrity(title, description, category, timestamp, files) {
  const reasons = [];
  const combined = `${title} ${description}`.toLowerCase();
  if (category === 'Books' && /\b(iphone|macbook|laptop|airpods|earbuds|charger)\b/.test(combined)) {
    reasons.push(`Category contradiction: description mentions Electronics while category is "${category}".`);
  }
  const t = Date.parse(timestamp);
  if (Number.isFinite(t) && t > Date.now() + 30 * 60 * 1000) {
    reasons.push('Impossible future timestamp detected.');
  }
  if (title.toLowerCase() === description.toLowerCase() || /(.)\1{5,}/.test(combined)) {
    reasons.push('Low-effort or repetitive description detected.');
  }
  for (const f of files) {
    const name = String(f?.name || '').toLowerCase();
    if (/(stock|shutterstock|istock|placeholder|fake|meme|watermark)/.test(name)) {
      reasons.push(`Suspicious image filename detected ("${name}").`);
    }
  }
  return { flagged: reasons.length > 0, flagReasons: reasons };
}

function runMatchingForItem(db, savedItem) {
  const targetType = savedItem.type === 'lost' ? 'found' : 'lost';
  const candidates = db.items.filter((i) => i.type === targetType && i.status === 'open');
  const created = [];

  for (const cand of candidates) {
    const lost = savedItem.type === 'lost' ? savedItem : cand;
    const found = savedItem.type === 'found' ? savedItem : cand;
    let { confidenceScore, matchingAttributes } = scorePair(lost, found);
    const isFlagged = Boolean(lost.flagged || found.flagged);
    const flagReasons = [
      ...(lost.flagReasons || []),
      ...(found.flagReasons || []),
    ];
    if (isFlagged) {
      confidenceScore = Math.min(64, Math.max(0, confidenceScore - 25));
    }
    if (confidenceScore < 50) continue;

    let existing = db.matches.find((m) => m.lostItemId === lost.id && m.foundItemId === found.id);
    if (!existing) {
      existing = {
        id: `match-${Math.random().toString(36).slice(2, 10)}`,
        lostItemId: lost.id,
        foundItemId: found.id,
        confidenceScore,
        reasoning: isFlagged
          ? `Caution (score capped): ${flagReasons[0] || 'Flagged report'}.`
          : `Matched across ${matchingAttributes.slice(0, 3).join(', ')}. Ready for ownership verification.`,
        matchingAttributes,
        verificationQuestions: [
          `What is the primary color or brand of this ${found.category.toLowerCase()} item?`,
          'What distinctive mark, sticker, or physical detail helps identify it?',
          'Where specifically on campus was the item last seen or found?',
        ],
        expectedClues: [
          `${found.attributes?.primaryColor || ''} ${found.attributes?.brand || ''} ${found.title}`,
          found.description,
          found.location,
        ],
        flagged: isFlagged,
        flagReasons,
        status: 'pending_verification',
        verificationResult: null,
        meetupSpot: null,
        createdAt: new Date().toISOString(),
      };
      db.matches.push(existing);
    } else if (existing.status !== 'verified') {
      existing.confidenceScore = confidenceScore;
      existing.matchingAttributes = matchingAttributes;
      existing.flagged = isFlagged;
      existing.flagReasons = flagReasons;
    }
    created.push(existing);
  }
  return created;
}

export async function handleLocalFallback(url, options = {}) {
  const parsedUrl = new URL(url, window.location.origin);
  const path = parsedUrl.pathname;
  const method = String(options.method || 'GET').toUpperCase();
  const db = loadLocalDb();

  if (path === '/api/health') {
    return {
      status: 'ok',
      service: 'lost-found-detective',
      model: 'gemini-2.5-flash',
      geminiConfigured: false,
      aiMode: 'local-browser-fallback',
      emailConfigured: false,
      emailMode: 'mock-console',
      stats: getStats(db),
    };
  }

  if (path === '/api/demo/reset' && method === 'POST') {
    const fresh = createInitialLocalState();
    saveLocalDb(fresh);
    return { message: 'Demo data restored.', stats: getStats(fresh) };
  }

  if (path === '/api/notifications') {
    return { notifications: db.notifications, emailMode: 'mock-console', emailConfigured: false };
  }

  if (path === '/api/items' && method === 'GET') {
    const type = parsedUrl.searchParams.get('type');
    const category = parsedUrl.searchParams.get('category');
    const urgent = parsedUrl.searchParams.get('urgent') === 'true';
    const search = (parsedUrl.searchParams.get('search') || '').trim().toLowerCase();
    const items = db.items
      .filter((i) => {
        if (type && type !== 'all' && i.type !== type) return false;
        if (category && category !== 'All' && i.category !== category) return false;
        if (urgent && !(i.isUrgentEssential || i.category === 'ID Card' || i.category === 'Wallet')) return false;
        if (search) {
          const hay = `${i.title} ${i.location} ${i.category}`.toLowerCase();
          if (!hay.includes(search)) return false;
        }
        return true;
      })
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
      .map(toPublicItem);
    return { ok: true, items, stats: getStats(db) };
  }

  if (path === '/api/items' && method === 'POST') {
    const fd = options.body;
    const type = String(fd.get('type') || 'lost').toLowerCase();
    const title = String(fd.get('title') || '').trim();
    const category = String(fd.get('category') || 'Other').trim();
    const description = String(fd.get('description') || '').trim();
    const location = String(fd.get('location') || '').trim();
    const timestamp = String(fd.get('timestamp') || new Date().toISOString());
    const contactEmail = String(fd.get('contactEmail') || '').trim().toLowerCase();
    const contactPhone = String(fd.get('contactPhone') || '').trim();
    const lat = Number.parseFloat(String(fd.get('latitude') || ''));
    const lon = Number.parseFloat(String(fd.get('longitude') || ''));
    const files = [
      ...fd.getAll('images'),
      ...fd.getAll('image'),
    ].filter((f) => f && typeof f === 'object' && f.size > 0).slice(0, 3);

    if (title.length < 3) throw new Error('Item title must be at least 3 characters.');
    if (description.length < 10) throw new Error('Detailed description must be at least 10 characters.');
    if (location.length < 2) throw new Error('Location must be at least 2 characters.');
    if (!contactEmail.includes('@')) throw new Error('Please provide a valid contact email address.');

    const imageDataUrls = (await Promise.all(files.map(fileToDataUrl))).filter(Boolean);
    const imageDataUrl = imageDataUrls[0] || null;
    const integrity = checkLocalIntegrity(title, description, category, timestamp, files);
    const combined = `${title} ${description}`.toLowerCase();
    const color = COLOR_WORDS.find((c) => combined.includes(c)) || 'Unspecified';
    const brand = BRAND_WORDS.find((b) => combined.includes(b)) || 'Unbranded';

    const editToken = `local-edit-${Math.random().toString(36).slice(2, 12)}`;
    const newItem = {
      id: `item-${type}-${Math.random().toString(36).slice(2, 10)}`,
      editToken,
      type,
      title,
      category,
      isUrgentEssential: fd.get('isUrgentEssential') === 'true' || category === 'ID Card' || category === 'Wallet',
      description,
      publicSummary: type === 'found'
        ? `${category} item recovered near ${maskLocation(location)}. Subtle details secured for verification.`
        : description.slice(0, 220),
      location,
      coordinates: Number.isFinite(lat) && Number.isFinite(lon) ? { latitude: lat, longitude: lon } : null,
      timestamp,
      contactEmail,
      contactPhone,
      maskedVerificationId: maskVerificationId(fd.get('verificationId')),
      imageDataUrl,
      imageDataUrls,
      flagged: integrity.flagged,
      flagReasons: integrity.flagReasons,
      attributes: {
        primaryColor: color.charAt(0).toUpperCase() + color.slice(1),
        brand: brand === 'Unbranded' ? 'Unbranded' : brand.charAt(0).toUpperCase() + brand.slice(1),
      },
      status: 'open',
      createdAt: new Date().toISOString(),
    };

    db.items.unshift(newItem);
    const createdMatches = runMatchingForItem(db, newItem);
    db.notifications.unshift({
      id: `notif-${Math.random().toString(36).slice(2, 10)}`,
      type: integrity.flagged ? 'fraud_warning' : 'report_confirmed',
      matchId: createdMatches[0]?.id || null,
      recipientEmail: maskEmail(contactEmail),
      title: integrity.flagged
        ? `Safety Flag on "${title}"`
        : `${type === 'lost' ? 'Lost' : 'Found'} Report Confirmed — "${title}"`,
      message: integrity.flagged
        ? `Report saved near ${maskLocation(location)}, flagged: ${integrity.flagReasons[0]}`
        : `Report saved near ${maskLocation(location)}. ${createdMatches.length} potential match(es) detected.`,
      emailStatus: 'mock_sent',
      emailMode: 'mock-console',
      createdAt: new Date().toISOString(),
    });
    saveLocalDb(db);

    return {
      ok: true,
      message: `${type === 'lost' ? 'Lost' : 'Found'} item reported and saved.`,
      item: toPublicItem(newItem),
      editToken,
      analysisMode: 'browser-fallback',
      matchesFound: createdMatches.map((m) => toPublicMatch(db, m)),
      emailStatus: 'mock_sent',
      emailMode: 'mock-console',
      emailAlerts: [{ status: 'mock_sent', mode: 'mock-console' }],
      stats: getStats(db),
    };
  }

  if (path.startsWith('/api/items/') && path.endsWith('/rematch') && method === 'POST') {
    const id = decodeURIComponent(path.slice('/api/items/'.length, -'/rematch'.length));
    const item = db.items.find((i) => i.id === id);
    if (!item) throw new Error('Item not found.');
    const matches = runMatchingForItem(db, item);
    saveLocalDb(db);
    return { matches: matches.map((m) => toPublicMatch(db, m)), stats: getStats(db) };
  }

  if (path.startsWith('/api/items/') && (method === 'PATCH' || method === 'PUT')) {
    const id = decodeURIComponent(path.slice('/api/items/'.length));
    const item = db.items.find((i) => i.id === id);
    if (!item) throw new Error('Item not found.');
    if (
      item.status === 'recovered' ||
      db.matches.some((m) => (m.lostItemId === id || m.foundItemId === id) && m.status === 'verified')
    ) {
      throw new Error('Cannot edit a report after ownership verification and recovery handoff.');
    }

    const isForm = options.body instanceof FormData;
    const readVal = (key) => {
      if (isForm) {
        return options.body.has(key) ? String(options.body.get(key) ?? '').trim() : undefined;
      }
      return options.bodyObj?.[key] !== undefined ? String(options.bodyObj[key]).trim() : undefined;
    };
    const bodyObj = !isForm && typeof options.body === 'string'
      ? JSON.parse(options.body || '{}')
      : options.body && typeof options.body === 'object' && !isForm
        ? options.body
        : {};
    options.bodyObj = bodyObj;

    const title = (readVal('title') ?? item.title).trim();
    const category = (readVal('category') ?? item.category).trim();
    const description = (readVal('description') ?? item.description).trim();
    const location = (readVal('location') ?? item.location).trim();
    const timestamp = readVal('timestamp') ?? item.timestamp;
    const contactEmail = (readVal('contactEmail') ?? item.contactEmail).toLowerCase();
    const contactPhone = readVal('contactPhone') !== undefined ? readVal('contactPhone') : (item.contactPhone || '');

    if (title.length < 3) throw new Error('Item title must be at least 3 characters.');
    if (description.length < 10) throw new Error('Detailed description must be at least 10 characters.');
    if (location.length < 2) throw new Error('Location must be at least 2 characters.');
    if (!contactEmail.includes('@')) throw new Error('Please provide a valid contact email address.');

    const rawLat = readVal('latitude');
    const rawLon = readVal('longitude');
    const clearCoords = readVal('clearCoordinates') === 'true' || rawLat === '';
    let coordinates = item.coordinates || null;
    if (clearCoords) {
      coordinates = null;
    } else if (rawLat !== undefined && rawLon !== undefined && rawLat !== '' && rawLon !== '') {
      const lat = Number.parseFloat(rawLat);
      const lon = Number.parseFloat(rawLon);
      if (Number.isFinite(lat) && Number.isFinite(lon)) {
        coordinates = { latitude: lat, longitude: lon };
      }
    }

    const rawVerifId = readVal('verificationId');
    const maskedVerificationId = rawVerifId
      ? maskVerificationId(rawVerifId)
      : readVal('clearVerificationId') === 'true'
        ? null
        : item.maskedVerificationId || null;

    let imageDataUrls = Array.isArray(item.imageDataUrls)
      ? [...item.imageDataUrls]
      : item.imageDataUrl
        ? [item.imageDataUrl]
        : [];
    let files = [];
    if (isForm) {
      files = [...options.body.getAll('images'), ...options.body.getAll('image')].filter(
        (f) => f && typeof f === 'object' && f.size > 0,
      );
      const clearPhotos = readVal('clearPhotos') === 'true';
      const retainRaw = readVal('retainImageDataUrls');
      const retained = retainRaw ? JSON.parse(retainRaw) : null;
      const newUrls = (await Promise.all(files.map(fileToDataUrl))).filter(Boolean);
      if (clearPhotos) {
        imageDataUrls = newUrls;
      } else if (Array.isArray(retained)) {
        imageDataUrls = [...imageDataUrls.filter((u) => retained.includes(u)), ...newUrls];
      } else if (newUrls.length > 0) {
        imageDataUrls = newUrls;
      }
    } else if (bodyObj.clearPhotos) {
      imageDataUrls = [];
    }
    if (imageDataUrls.length > 3) {
      throw new Error('Maximum 3 photos allowed per report.');
    }

    const integrity = checkLocalIntegrity(title, description, category, timestamp, files);
    const combined = `${title} ${description}`.toLowerCase();
    const color = COLOR_WORDS.find((c) => combined.includes(c)) || 'Unspecified';
    const brand = BRAND_WORDS.find((b) => combined.includes(b)) || 'Unbranded';

    Object.assign(item, {
      title,
      category,
      isUrgentEssential:
        readVal('isUrgentEssential') !== undefined
          ? readVal('isUrgentEssential') === 'true'
          : Boolean(item.isUrgentEssential),
      description,
      publicSummary: item.type === 'found'
        ? `${category} item recovered near ${maskLocation(location)}. Subtle details secured for verification.`
        : description.slice(0, 220),
      location,
      coordinates,
      timestamp,
      contactEmail,
      contactPhone,
      maskedVerificationId,
      imageDataUrls,
      imageDataUrl: imageDataUrls[0] || null,
      flagged: integrity.flagged,
      flagReasons: integrity.flagReasons,
      attributes: {
        primaryColor: color.charAt(0).toUpperCase() + color.slice(1),
        brand: brand === 'Unbranded' ? 'Unbranded' : brand.charAt(0).toUpperCase() + brand.slice(1),
      },
      updatedAt: new Date().toISOString(),
    });

    db.matches = db.matches.filter(
      (m) => (m.lostItemId !== id && m.foundItemId !== id) || m.status === 'verified',
    );
    const matchesFound = runMatchingForItem(db, item);
    db.notifications.unshift({
      id: `notif-${Math.random().toString(36).slice(2, 10)}`,
      type: integrity.flagged ? 'fraud_warning' : 'item_updated',
      matchId: matchesFound[0]?.id || null,
      recipientEmail: maskEmail(contactEmail),
      title: integrity.flagged
        ? `Updated Report Flagged — "${title}"`
        : `Report Updated — "${title}"`,
      message: `Report changes saved near ${maskLocation(location)}. ${matchesFound.length} match(es) evaluated.`,
      emailStatus: 'mock_sent',
      emailMode: 'mock-console',
      createdAt: new Date().toISOString(),
    });
    saveLocalDb(db);

    return {
      message: `${item.type === 'lost' ? 'Lost' : 'Found'} item report updated.`,
      item: toPublicItem(item),
      matchesFound: matchesFound.map((m) => toPublicMatch(db, m)),
      emailStatus: 'mock_sent',
      emailMode: 'mock-console',
      stats: getStats(db),
    };
  }

  if (path.startsWith('/api/items/') && method === 'GET') {
    const id = decodeURIComponent(path.slice('/api/items/'.length));
    const item = db.items.find((i) => i.id === id);
    if (!item) throw new Error('Item not found.');
    const matches = db.matches
      .filter((m) => (m.lostItemId === id || m.foundItemId === id) && m.confidenceScore >= 50)
      .sort((a, b) => b.confidenceScore - a.confidenceScore)
      .map((m) => toPublicMatch(db, m));
    return { item: toPublicItem(item), matches, stats: getStats(db) };
  }

  if (path === '/api/matches' && method === 'GET') {
    const minScore = Number.parseInt(parsedUrl.searchParams.get('minScore') || '50', 10);
    const matches = db.matches
      .filter((m) => m.confidenceScore >= minScore)
      .sort((a, b) => b.confidenceScore - a.confidenceScore)
      .map((m) => toPublicMatch(db, m));
    return { matches, stats: getStats(db) };
  }

  if (path.startsWith('/api/matches/') && path.endsWith('/verify') && method === 'POST') {
    const id = decodeURIComponent(path.slice('/api/matches/'.length, -'/verify'.length));
    const match = db.matches.find((m) => m.id === id);
    if (!match) throw new Error('Match record not found.');
    const body = JSON.parse(options.body || '{}');
    const answers = body.answers || [];
    const found = db.items.find((i) => i.id === match.foundItemId);
    const lost = db.items.find((i) => i.id === match.lostItemId);
    const foundTokens = new Set(tokenize(`${found?.title} ${found?.description} ${found?.location}`));
    let passed = 0;
    for (let i = 0; i < 3; i += 1) {
      const aTokens = tokenize(answers[i] || '');
      const cTokens = new Set(tokenize(match.expectedClues?.[i] || ''));
      if (aTokens.some((t) => cTokens.has(t) || foundTokens.has(t))) passed += 1;
    }
    const approved = passed >= 2;
    const score = Math.round((passed / 3) * 100);
    if (!approved) {
      match.status = 'verification_failed';
      match.verificationResult = { approved: false, score, reasoning: `Only ${passed}/3 details matched.` };
      saveLocalDb(db);
      return { approved: false, match: toPublicMatch(db, match), evaluation: match.verificationResult, stats: getStats(db) };
    }
    const code = `REC-${Math.random().toString(16).slice(2, 8).toUpperCase()}`;
    const handoverCode = `HND-${Math.random().toString(16).slice(2, 6).toUpperCase()}`;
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
    if (found) found.status = 'recovered';
    if (lost) lost.status = 'recovered';
    match.verificationResult = {
      approved: true,
      score,
      reasoning: `Ownership verified (${passed}/3 identifying details confirmed).`,
      recoveryCode: code,
      handoverCode,
      handoffContact: found?.contactEmail,
      handoffPhone: found?.contactPhone || null,
      ownerContact: lost?.contactEmail || null,
      ownerPhone: lost?.contactPhone || null,
      pickupLocation: found?.location,
      ownerLocation: lost?.location || null,
      foundCoordinates: found?.coordinates || null,
      lostCoordinates: lost?.coordinates || null,
      claimantMaskedId: maskVerificationId(body.verificationId) || lost?.maskedVerificationId || null,
    };
    db.notifications.unshift({
      id: `notif-${Math.random().toString(36).slice(2, 10)}`,
      type: 'recovery_approved',
      matchId: match.id,
      recipientEmail: lost?.contactEmail || found?.contactEmail,
      title: `Ownership Verified — Recovery Code ${code}`,
      message: `Coordinate pickup for "${found?.title}" at ${found?.location} using code ${code}.`,
      emailStatus: 'mock_sent',
      emailMode: 'mock-console',
      createdAt: new Date().toISOString(),
    });
    saveLocalDb(db);
    return {
      approved: true,
      match: toPublicMatch(db, match),
      evaluation: match.verificationResult,
      emailStatus: 'mock_sent',
      emailMode: 'mock-console',
      stats: getStats(db),
    };
  }

  if (path.startsWith('/api/matches/') && path.endsWith('/meetup') && method === 'POST') {
    const id = decodeURIComponent(path.slice('/api/matches/'.length, -'/meetup'.length));
    const match = db.matches.find((m) => m.id === id);
    if (!match || match.status !== 'verified') throw new Error('Match must be verified first.');
    const body = JSON.parse(options.body || '{}');
    match.meetupSpot = {
      locationName: body.locationName,
      coordinates: body.latitude && body.longitude
        ? { latitude: Number(body.latitude), longitude: Number(body.longitude) }
        : null,
      notes: body.notes || '',
      scheduledTime: body.scheduledTime || '',
      updatedAt: new Date().toISOString(),
    };
    saveLocalDb(db);
    return { match: toPublicMatch(db, match), meetupSpot: match.meetupSpot, emailStatus: 'mock_sent', stats: getStats(db) };
  }

  if (path.startsWith('/api/matches/') && path.endsWith('/handover') && method === 'POST') {
    const id = decodeURIComponent(path.slice('/api/matches/'.length, -'/handover'.length));
    const match = db.matches.find((m) => m.id === id);
    if (!match || match.status !== 'verified') throw new Error('Match must be verified first.');
    const body = JSON.parse(options.body || '{}');
    const role = String(body.role || '').toLowerCase();
    const code = String(body.code || '').trim().toUpperCase();
    if (role !== 'owner' && role !== 'finder') throw new Error('Role must be owner or finder.');
    const expectedHnd = String(match.handover?.code || '').toUpperCase();
    const expectedRec = String(match.verificationResult?.recoveryCode || '').toUpperCase();
    if (!code || (code !== expectedHnd && code !== expectedRec)) {
      throw new Error('Invalid handover or recovery code.');
    }
    if (!match.handover) {
      match.handover = { code: expectedHnd || expectedRec, status: 'awaiting_handover', ownerConfirmed: false, finderConfirmed: false };
    }
    if (role === 'owner') match.handover.ownerConfirmed = true;
    else match.handover.finderConfirmed = true;
    const completed = Boolean(match.handover.ownerConfirmed && match.handover.finderConfirmed);
    match.handover.status = completed ? 'completed' : 'partial_confirmed';
    saveLocalDb(db);
    return { ok: true, completed, handover: match.handover, match: toPublicMatch(db, match), emailStatus: 'mock_sent', stats: getStats(db) };
  }

  throw new Error('Request failed (404)');
}
