/**
 * Preloaded realistic campus Lost & Found demo dataset.
 * Includes 3 Lost items, 3 matching Found items, and 3 pre-computed AI matches
 * so judges can immediately test matching and ownership verification on load.
 */

export function createSeedData(now = Date.now()) {
  const hoursAgo = (h) => new Date(now - h * 60 * 60 * 1000).toISOString();

  const items = [
    {
      id: 'item-lost-1',
      type: 'lost',
      title: 'Navy Blue Dell Laptop Backpack',
      category: 'Electronics',
      description:
        'Left my navy blue Dell Pro 15 laptop backpack near the second-floor study carrels. Inside the front zip pocket there is a silver Logitech wireless mouse, a USB-C charger wrapped with a green velcro strap, and a small yellow Pikachu enamel pin clipped to the top handle.',
      publicSummary:
        'Navy blue Dell laptop backpack lost near Main Campus Library 2nd floor.',
      location: 'Main Campus Library - 2nd Floor',
      coordinates: { latitude: 37.4268, longitude: -122.1672 },
      timestamp: hoursAgo(4),
      contactEmail: 'maya.lin@campus.edu',
      contactPhone: '+1 (555) 234-8910',
      editToken: 'seed-edit-token-lost-1',
      isUrgentEssential: false,
      imageDataUrl: null,
      imageMimeType: null,
      attributes: {
        primaryColor: 'Navy Blue',
        brand: 'Dell',
        itemType: 'Laptop Backpack',
        distinctiveFeatures: ['Enamel pin on handle', 'Front zip accessories'],
        keywords: ['dell', 'backpack', 'laptop', 'navy', 'blue', 'library'],
        aiSummary:
          'Navy blue Dell padded laptop backpack with distinctive handle pin and front-pocket accessories.',
      },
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
      editToken: 'seed-edit-token-found-1',
      isUrgentEssential: false,
      imageDataUrl: null,
      imageMimeType: null,
      attributes: {
        primaryColor: 'Blue',
        brand: 'Dell',
        itemType: 'Laptop Backpack',
        distinctiveFeatures: ['Pin on top handle', 'Mouse and charger in pouch'],
        keywords: ['dell', 'laptop', 'bag', 'backpack', 'blue', 'library'],
        aiSummary:
          'Blue Dell laptop backpack recovered from library study tables with distinct personal accessories.',
      },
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
      publicSummary:
        'Campus student ID card on a lanyard lost near Engineering Hall.',
      location: 'Engineering Hall Lobby',
      coordinates: { latitude: 37.4284, longitude: -122.1731 },
      timestamp: hoursAgo(6),
      contactEmail: 'maya.chen@campus.edu',
      contactPhone: '+1 (555) 412-7734',
      editToken: 'seed-edit-token-lost-2',
      isUrgentEssential: true,
      imageDataUrl: null,
      imageMimeType: null,
      attributes: {
        primaryColor: 'Teal',
        brand: 'Campus ID',
        itemType: 'Student ID Card',
        distinctiveFeatures: ['Clear sleeve', 'Lanyard with key', 'Back sticker'],
        keywords: ['student', 'id', 'card', 'lanyard', 'engineering', 'teal'],
        aiSummary:
          'Campus student ID card inside a clear sleeve on a colored lanyard with attached key and sticker.',
      },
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
      editToken: 'seed-edit-token-found-2',
      isUrgentEssential: true,
      imageDataUrl: null,
      imageMimeType: null,
      attributes: {
        primaryColor: 'Teal',
        brand: 'Campus ID',
        itemType: 'Student ID Card',
        distinctiveFeatures: ['Transparent sleeve', 'Attached key', 'Reverse sticker'],
        keywords: ['student', 'id', 'card', 'lanyard', 'engineering', 'kiosk'],
        aiSummary:
          'Student ID card with lanyard, numbered key, and decorative sticker found at Engineering Hall.',
      },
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
      publicSummary:
        'Matte black Sony wireless earbuds charging case lost at Recreation Center bleachers.',
      location: 'University Recreation Center Bleachers',
      coordinates: { latitude: 37.4252, longitude: -122.1645 },
      timestamp: hoursAgo(2.5),
      contactEmail: 'jordan.patel@campus.edu',
      contactPhone: '+1 (555) 673-2091',
      editToken: 'seed-edit-token-lost-3',
      isUrgentEssential: false,
      imageDataUrl: null,
      imageMimeType: null,
      attributes: {
        primaryColor: 'Matte Black',
        brand: 'Sony',
        itemType: 'Wireless Earbuds',
        distinctiveFeatures: ['Hinge scuff', 'Interior lid mark', 'Mismatched tips'],
        keywords: ['sony', 'earbuds', 'wireless', 'black', 'bleachers', 'case'],
        aiSummary:
          'Matte black Sony wireless earbuds case with distinct wear mark and customized ear tips.',
      },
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
      editToken: 'seed-edit-token-found-3',
      isUrgentEssential: false,
      imageDataUrl: null,
      imageMimeType: null,
      attributes: {
        primaryColor: 'Matte Black',
        brand: 'Sony',
        itemType: 'Wireless Earbuds',
        distinctiveFeatures: ['Lid hinge scratch', 'Inner sticker', 'Mismatched tips'],
        keywords: ['sony', 'earbuds', 'wireless', 'black', 'rec', 'bleachers'],
        aiSummary:
          'Black Sony wireless earbuds charging case with hinge wear and mismatched ear tips.',
      },
      status: 'open',
      createdAt: hoursAgo(1.8),
    },
  ];

  const matches = [
    {
      id: 'match-demo-1',
      lostItemId: 'item-lost-1',
      foundItemId: 'item-found-1',
      confidenceScore: 94,
      reasoning:
        'Strong match across item brand (Dell), color (navy/blue), category (Electronics), and location proximity (Main Library 2nd Floor within ~48 minutes). Multiple internal accessories align.',
      matchingAttributes: [
        'Color: Navy / Blue',
        'Brand: Dell Laptop Bag',
        'Location: Main Library 2nd Floor',
        'Timeline: 48 min apart',
        'Subtle accessories match',
      ],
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
      matchBreakdown: {
        categoryMatch: { matched: true, score: 28, label: 'Exact category match (Electronics)' },
        locationCloseness: { score: 14, distanceKm: 0.06, label: '< 0.1 km apart' },
        timeProximity: { score: 10, hoursApart: 0.8, label: 'Under 1 hour apart' },
        keywordOverlap: { score: 30, matchedKeywords: ['dell', 'laptop', 'backpack', 'pikachu', 'logitech'], label: '5 shared cue(s): dell, laptop, backpack, pikachu' },
        attributeMatch: { colorMatched: true, brandMatched: true, score: 28, label: 'Color (Blue) & Brand (Dell)' },
        integrityPenalty: 0,
      },
      handover: null,
      status: 'pending_verification',
      verificationResult: null,
      createdAt: hoursAgo(3.1),
    },
    {
      id: 'match-demo-2',
      lostItemId: 'item-lost-2',
      foundItemId: 'item-found-2',
      confidenceScore: 91,
      reasoning:
        'High-confidence match for a Student ID Card in Engineering Hall (lobby vs. coffee kiosk, ~54 minutes apart) with matching sleeve, lanyard attachment, and rear markings.',
      matchingAttributes: [
        'Category: ID Card',
        'Location: Engineering Hall',
        'Timeline: 54 min apart',
        'Sleeve & lanyard match',
        'Attached hardware match',
      ],
      verificationQuestions: [
        'What color is the fabric lanyard attached to the ID card holder?',
        'Besides the ID card, what metal item is clipped to the lanyard and what number is on it?',
        'What decorative sticker is placed on the back of the card?',
      ],
      expectedClues: [
        'Teal fabric lanyard',
        'Small brass key numbered 14',
        'Holographic star sticker on the back corner',
      ],
      matchBreakdown: {
        categoryMatch: { matched: true, score: 28, label: 'Exact category match (ID Card)' },
        locationCloseness: { score: 14, distanceKm: 0.05, label: '< 0.1 km apart' },
        timeProximity: { score: 10, hoursApart: 0.9, label: 'Under 1 hour apart' },
        keywordOverlap: { score: 26, matchedKeywords: ['student', 'lanyard', 'teal', 'brass'], label: '4 shared cue(s): student, lanyard, teal, brass' },
        attributeMatch: { colorMatched: true, brandMatched: true, score: 28, label: 'Color (Teal) & Brand (Campus ID)' },
        integrityPenalty: 0,
      },
      handover: null,
      status: 'pending_verification',
      verificationResult: null,
      createdAt: hoursAgo(5.0),
    },
    {
      id: 'match-demo-3',
      lostItemId: 'item-lost-3',
      foundItemId: 'item-found-3',
      confidenceScore: 96,
      reasoning:
        'Near-exact match on matte black Sony wireless earbuds case lost and found at the Campus Rec Center bleachers within 36 minutes, sharing unique physical wear and configuration cues.',
      matchingAttributes: [
        'Color: Matte Black',
        'Brand: Sony Earbuds',
        'Location: Rec Center Bleachers',
        'Timeline: 36 min apart',
        'Wear & hardware cues match',
      ],
      verificationQuestions: [
        'Where on the exterior of the charging case is there a visible scuff or scratch?',
        'What small mark or sticker is visible only when you open the case lid?',
        'What is unusual about the ear tips fitted on the left and right earbuds?',
      ],
      expectedClues: [
        'Diagonal scuff/scratch along the lid hinge',
        'Tiny red dot sticker inside the lid',
        'Mismatched ear tips: one medium foam tip (left) and one silicone tip (right)',
      ],
      matchBreakdown: {
        categoryMatch: { matched: true, score: 28, label: 'Exact category match (Electronics)' },
        locationCloseness: { score: 14, distanceKm: 0.06, label: '< 0.1 km apart' },
        timeProximity: { score: 10, hoursApart: 0.6, label: 'Under 1 hour apart' },
        keywordOverlap: { score: 32, matchedKeywords: ['matte', 'black', 'sony', 'earbuds', 'bleachers'], label: '5 shared cue(s): matte, black, sony, earbuds' },
        attributeMatch: { colorMatched: true, brandMatched: true, score: 28, label: 'Color (Matte Black) & Brand (Sony)' },
        integrityPenalty: 0,
      },
      handover: null,
      status: 'pending_verification',
      verificationResult: null,
      createdAt: hoursAgo(1.8),
    },
  ];

  const notifications = [
    {
      id: 'notif-demo-init',
      type: 'match_alert',
      matchId: 'match-demo-3',
      recipientEmail: 'j***@campus.edu',
      title: 'High-Confidence Match Detected (96%)',
      message:
        'AI Detective found a 96% match for "Matte Black Sony Wireless Earbuds Case" at Campus Rec Center. Ownership verification is ready.',
      recoveryCode: null,
      createdAt: hoursAgo(1.8),
    },
  ];

  return { items, matches, notifications };
}
