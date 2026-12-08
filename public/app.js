const state = {
  items: [],
  matches: [],
  notifications: [],
  activeMatchId: null,
  lastFocusedTrigger: null,
};

const els = {
  aiStatusPill: document.getElementById('ai-status-pill'),
  resetDemoBtn: document.getElementById('reset-demo-btn'),
  statLost: document.getElementById('stat-lost'),
  statFound: document.getElementById('stat-found'),
  statMatches: document.getElementById('stat-matches'),
  statRecovered: document.getElementById('stat-recovered'),
  reportForm: document.getElementById('report-form'),
  timestampInput: document.getElementById('item-timestamp'),
  imageInput: document.getElementById('item-image'),
  imagePreviewWrap: document.getElementById('image-preview-wrap'),
  imagePreview: document.getElementById('image-preview'),
  clearImageBtn: document.getElementById('clear-image-btn'),
  formFeedback: document.getElementById('form-feedback'),
  submitItemBtn: document.getElementById('submit-item-btn'),
  matchesList: document.getElementById('matches-list'),
  itemsList: document.getElementById('items-list'),
  notificationsList: document.getElementById('notifications-list'),
  filterType: document.getElementById('filter-type'),
  filterCategory: document.getElementById('filter-category'),
  verifyModal: document.getElementById('verify-modal'),
  verifyModalSubtitle: document.getElementById('verify-modal-subtitle'),
  verifyContext: document.getElementById('verify-match-context'),
  verifyForm: document.getElementById('verify-form'),
  verifyQuestionsContainer: document.getElementById('verify-questions-container'),
  verifyResultBanner: document.getElementById('verify-result-banner'),
  submitVerifyBtn: document.getElementById('submit-verify-btn'),
  closeModalBtn: document.getElementById('close-modal-btn'),
  cancelVerifyBtn: document.getElementById('cancel-verify-btn'),
};

function setDefaultTimestamp() {
  const now = new Date();
  const offsetMs = now.getTimezoneOffset() * 60000;
  const localIso = new Date(now.getTime() - offsetMs).toISOString().slice(0, 16);
  els.timestampInput.value = localIso;
}

function formatDateTime(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Unknown time';
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function showBanner(el, message, variant = 'info') {
  el.textContent = message;
  el.className = `feedback-banner ${variant}`;
  el.hidden = false;
}

function hideBanner(el) {
  el.hidden = true;
  el.textContent = '';
}

function createEl(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (typeof text === 'string') node.textContent = text;
  return node;
}

function updateStats(stats) {
  if (!stats) return;
  els.statLost.textContent = String(stats.lostCount ?? 0);
  els.statFound.textContent = String(stats.foundCount ?? 0);
  els.statMatches.textContent = String(stats.potentialMatchesCount ?? 0);
  els.statRecovered.textContent = String(stats.recoveredCount ?? 0);
}

async function fetchJson(url, options = {}) {
  const res = await fetch(url, options);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

async function loadHealth() {
  try {
    const health = await fetchJson('/api/health');
    if (health.geminiConfigured) {
      els.aiStatusPill.textContent = `Gemini Active (${health.model})`;
      els.aiStatusPill.className = 'status-pill live';
    } else {
      els.aiStatusPill.textContent = 'AI Fallback Mode (No API Key)';
      els.aiStatusPill.className = 'status-pill fallback';
    }
    updateStats(health.stats);
  } catch {
    els.aiStatusPill.textContent = 'Service Unavailable';
    els.aiStatusPill.className = 'status-pill';
  }
}

async function loadAllData() {
  const typeFilter = els.filterType.value;
  const catFilter = els.filterCategory.value;
  const itemQuery = new URLSearchParams();
  if (typeFilter !== 'all') itemQuery.set('type', typeFilter);
  if (catFilter !== 'All') itemQuery.set('category', catFilter);

  const [itemsRes, matchesRes, notifRes] = await Promise.all([
    fetchJson(`/api/items?${itemQuery.toString()}`),
    fetchJson('/api/matches?minScore=50'),
    fetchJson('/api/notifications'),
  ]);

  state.items = itemsRes.items || [];
  state.matches = matchesRes.matches || [];
  state.notifications = notifRes.notifications || [];

  updateStats(matchesRes.stats || itemsRes.stats);
  renderMatches();
  renderItems();
  renderNotifications();
}

function renderMatches() {
  els.matchesList.replaceChildren();

  if (state.matches.length === 0) {
    els.matchesList.appendChild(
      createEl(
        'div',
        'empty-state',
        'No potential matches >= 50% yet. Report a matching Lost or Found item to trigger AI comparison.',
      ),
    );
    return;
  }

  for (const match of state.matches) {
    const card = createEl(
      'article',
      `match-card ${match.status === 'verified' ? 'verified' : ''}`,
    );

    const top = createEl('div', 'match-top');
    const confWrap = createEl('div', 'confidence-wrap');
    confWrap.appendChild(
      createEl('span', 'confidence-score', `${match.confidenceScore}% Match`),
    );

    const bar = createEl('div', 'confidence-bar');
    bar.setAttribute('role', 'progressbar');
    bar.setAttribute('aria-label', `Match confidence ${match.confidenceScore} percent`);
    bar.setAttribute('aria-valuemin', '0');
    bar.setAttribute('aria-valuemax', '100');
    bar.setAttribute('aria-valuenow', String(match.confidenceScore));
    const fill = createEl('div', 'confidence-fill');
    fill.style.width = `${match.confidenceScore}%`;
    bar.appendChild(fill);
    confWrap.appendChild(bar);
    top.appendChild(confWrap);

    let statusBadge;
    if (match.status === 'verified') {
      statusBadge = createEl(
        'span',
        'badge badge-recovered',
        `Recovered (${match.verificationResult?.recoveryCode || 'Verified'})`,
      );
    } else if (match.status === 'verification_failed') {
      statusBadge = createEl('span', 'badge badge-warn', 'Verification Retry Available');
    } else {
      statusBadge = createEl('span', 'badge badge-info', 'Ready for Ownership Check');
    }
    top.appendChild(statusBadge);
    card.appendChild(top);

    const pairGrid = createEl('div', 'match-pair-grid');
    pairGrid.appendChild(buildPairBox('Lost Report', match.lostItem, 'badge-lost'));
    pairGrid.appendChild(buildPairBox('Found Report', match.foundItem, 'badge-found'));
    card.appendChild(pairGrid);

    card.appendChild(createEl('p', 'match-reasoning', match.reasoning));

    const chipsRow = createEl('div', 'chips-row');
    for (const attr of match.matchingAttributes || []) {
      chipsRow.appendChild(createEl('span', 'chip', attr));
    }
    card.appendChild(chipsRow);

    const footer = createEl('div', 'match-footer');
    if (match.status === 'verified') {
      const handoff = match.verificationResult?.handoffContact
        ? `Pickup contact: ${match.verificationResult.handoffContact} (${match.verificationResult.pickupLocation})`
        : 'Ownership confirmed and recovery notification dispatched.';
      footer.appendChild(createEl('span', 'pair-meta', handoff));
    } else {
      footer.appendChild(
        createEl(
          'span',
          'pair-meta',
          `${match.verificationQuestions?.length || 3} autonomous verification questions generated`,
        ),
      );
      const verifyBtn = createEl(
        'button',
        'btn btn-primary btn-small',
        'Verify Ownership',
      );
      verifyBtn.type = 'button';
      verifyBtn.setAttribute(
        'aria-label',
        `Verify ownership for ${match.foundItem?.title || 'matched item'}`,
      );
      verifyBtn.addEventListener('click', (evt) => openVerifyModal(match, evt.currentTarget));
      footer.appendChild(verifyBtn);
    }

    card.appendChild(footer);
    els.matchesList.appendChild(card);
  }
}

function buildPairBox(label, item, badgeClass) {
  const box = createEl('div', 'pair-box');
  if (!item) {
    box.appendChild(createEl('p', 'pair-meta', `${label}: Item unavailable`));
    return box;
  }
  box.appendChild(createEl('span', `badge ${badgeClass}`, label));
  box.appendChild(createEl('h3', '', item.title));
  box.appendChild(
    createEl(
      'p',
      'pair-meta',
      `${item.category} • ${item.location} • ${formatDateTime(item.timestamp)}`,
    ),
  );
  box.appendChild(createEl('p', 'pair-desc', item.description));
  return box;
}

function renderItems() {
  els.itemsList.replaceChildren();

  if (state.items.length === 0) {
    els.itemsList.appendChild(
      createEl('div', 'empty-state', 'No items match the current filter.'),
    );
    return;
  }

  for (const item of state.items) {
    const card = createEl('article', 'item-card');

    const top = createEl('div', 'item-card-top');
    top.appendChild(
      createEl(
        'span',
        `badge ${item.type === 'lost' ? 'badge-lost' : 'badge-found'}`,
        item.type === 'lost' ? 'Lost' : 'Found',
      ),
    );
    top.appendChild(
      createEl(
        'span',
        `badge ${item.status === 'recovered' ? 'badge-recovered' : 'badge-info'}`,
        item.status === 'recovered' ? 'Recovered' : item.category,
      ),
    );
    card.appendChild(top);

    if (item.imageDataUrl) {
      const img = createEl('img', 'item-thumb');
      img.src = item.imageDataUrl;
      img.alt = `Uploaded photo of ${item.title}`;
      card.appendChild(img);
    }

    card.appendChild(createEl('h3', '', item.title));
    card.appendChild(createEl('p', 'item-desc', item.description));

    const chips = createEl('div', 'chips-row');
    if (item.attributes?.primaryColor && item.attributes.primaryColor !== 'Unspecified') {
      chips.appendChild(createEl('span', 'chip', item.attributes.primaryColor));
    }
    if (item.attributes?.brand && item.attributes.brand !== 'Unbranded') {
      chips.appendChild(createEl('span', 'chip', item.attributes.brand));
    }
    if (chips.childElementCount > 0) {
      card.appendChild(chips);
    }

    card.appendChild(
      createEl(
        'p',
        'item-meta',
        `${item.location} • ${formatDateTime(item.timestamp)}`,
      ),
    );
    card.appendChild(
      createEl('p', 'item-meta', `Contact: ${item.maskedContact}`),
    );

    els.itemsList.appendChild(card);
  }
}

function renderNotifications() {
  els.notificationsList.replaceChildren();

  if (state.notifications.length === 0) {
    const empty = createEl('li', 'empty-state', 'No recovery notifications yet.');
    els.notificationsList.appendChild(empty);
    return;
  }

  for (const note of state.notifications) {
    const li = createEl(
      'li',
      `notification-item ${note.type === 'recovery_approved' ? 'approved' : ''}`,
    );
    li.appendChild(createEl('p', 'notification-title', note.title));
    li.appendChild(createEl('p', 'notification-msg', note.message));
    li.appendChild(
      createEl(
        'p',
        'item-meta',
        `Recipient: ${note.recipientEmail} • ${formatDateTime(note.createdAt)}`,
      ),
    );
    els.notificationsList.appendChild(li);
  }
}

function openVerifyModal(match, triggerEl) {
  state.activeMatchId = match.id;
  state.lastFocusedTrigger = triggerEl || null;

  els.verifyModalSubtitle.textContent = `${match.confidenceScore}% AI Match — Answer 3 verification questions to prove ownership.`;
  els.verifyContext.textContent = `Claiming Found Item: "${match.foundItem?.title || 'Found Item'}" (matched against Lost report "${match.lostItem?.title || 'Lost Item'}"). Tip for demo testing: check the matching Lost item description on the board to answer as the owner.`;

  els.verifyQuestionsContainer.replaceChildren();
  (match.verificationQuestions || []).forEach((question, index) => {
    const field = createEl('div', 'form-field');
    const inputId = `verify-q-${index}`;
    const label = createEl('label', '', `Question ${index + 1}: ${question}`);
    label.setAttribute('for', inputId);

    const input = createEl('input');
    input.id = inputId;
    input.name = `answer-${index}`;
    input.type = 'text';
    input.required = true;
    input.maxLength = 500;
    input.placeholder = 'Enter your specific answer...';

    field.appendChild(label);
    field.appendChild(input);
    els.verifyQuestionsContainer.appendChild(field);
  });

  hideBanner(els.verifyResultBanner);
  els.submitVerifyBtn.disabled = false;
  els.submitVerifyBtn.textContent = 'Submit Answers to AI Judge';
  els.verifyModal.hidden = false;

  const firstInput = document.getElementById('verify-q-0');
  if (firstInput) firstInput.focus();
}

function closeVerifyModal() {
  els.verifyModal.hidden = true;
  state.activeMatchId = null;
  if (state.lastFocusedTrigger && typeof state.lastFocusedTrigger.focus === 'function') {
    state.lastFocusedTrigger.focus();
  }
}

els.imageInput.addEventListener('change', () => {
  const file = els.imageInput.files?.[0];
  if (!file) {
    els.imagePreviewWrap.hidden = true;
    return;
  }
  const reader = new FileReader();
  reader.onload = () => {
    els.imagePreview.src = String(reader.result);
    els.imagePreviewWrap.hidden = false;
  };
  reader.readAsDataURL(file);
});

els.clearImageBtn.addEventListener('click', () => {
  els.imageInput.value = '';
  els.imagePreview.src = '';
  els.imagePreviewWrap.hidden = true;
});

els.reportForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  hideBanner(els.formFeedback);

  const formData = new FormData(els.reportForm);
  const rawTimestamp = formData.get('timestamp');
  if (typeof rawTimestamp === 'string' && rawTimestamp) {
    const iso = new Date(rawTimestamp).toISOString();
    formData.set('timestamp', iso);
  }

  els.submitItemBtn.disabled = true;
  els.submitItemBtn.textContent = 'Analyzing with AI Detective...';

  try {
    const result = await fetchJson('/api/items', {
      method: 'POST',
      body: formData,
    });

    const matchCount = result.matchesFound?.length || 0;
    showBanner(
      els.formFeedback,
      `${result.message} (${result.analysisMode}) — ${matchCount} potential match${matchCount === 1 ? '' : 'es'} detected.`,
      'success',
    );

    els.reportForm.reset();
    setDefaultTimestamp();
    els.imagePreview.src = '';
    els.imagePreviewWrap.hidden = true;

    await loadAllData();
  } catch (err) {
    showBanner(els.formFeedback, err.message, 'error');
  } finally {
    els.submitItemBtn.disabled = false;
    els.submitItemBtn.textContent = 'Submit Report & Run AI Detective';
  }
});

els.verifyForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!state.activeMatchId) return;

  hideBanner(els.verifyResultBanner);
  const answers = [0, 1, 2].map((i) => {
    const input = document.getElementById(`verify-q-${i}`);
    return input ? input.value.trim() : '';
  });

  if (answers.some((a) => !a)) {
    showBanner(els.verifyResultBanner, 'Please answer all 3 questions before submitting.', 'error');
    return;
  }

  els.submitVerifyBtn.disabled = true;
  els.submitVerifyBtn.textContent = 'Evaluating Answers...';

  try {
    const response = await fetchJson(
      `/api/matches/${encodeURIComponent(state.activeMatchId)}/verify`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ answers }),
      },
    );

    if (response.approved) {
      showBanner(
        els.verifyResultBanner,
        `APPROVED (${response.evaluation.score}%): ${response.evaluation.reasoning} Recovery Code: ${response.evaluation.recoveryCode}. Simulated notification sent!`,
        'success',
      );
    } else {
      showBanner(
        els.verifyResultBanner,
        `REJECTED (${response.evaluation.score}%): ${response.evaluation.reasoning}`,
        'error',
      );
    }

    await loadAllData();
  } catch (err) {
    showBanner(els.verifyResultBanner, err.message, 'error');
  } finally {
    els.submitVerifyBtn.disabled = false;
    els.submitVerifyBtn.textContent = 'Submit Answers to AI Judge';
  }
});

els.closeModalBtn.addEventListener('click', closeVerifyModal);
els.cancelVerifyBtn.addEventListener('click', closeVerifyModal);
els.verifyModal.addEventListener('click', (event) => {
  if (event.target === els.verifyModal) {
    closeVerifyModal();
  }
});
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !els.verifyModal.hidden) {
    closeVerifyModal();
  }
});

els.filterType.addEventListener('change', loadAllData);
els.filterCategory.addEventListener('change', loadAllData);

els.resetDemoBtn.addEventListener('click', async () => {
  els.resetDemoBtn.disabled = true;
  try {
    await fetchJson('/api/demo/reset', { method: 'POST' });
    await loadAllData();
    showBanner(
      els.formFeedback,
      'Demo dataset restored (3 Lost & 3 Found campus items).',
      'info',
    );
  } catch (err) {
    showBanner(els.formFeedback, err.message, 'error');
  } finally {
    els.resetDemoBtn.disabled = false;
  }
});

// Initialize on load
setDefaultTimestamp();
loadHealth();
loadAllData();
