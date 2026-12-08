import {
  CAMPUS_LANDMARKS,
  DEFAULT_CAMPUS_CENTER,
  buildOsmLink,
  createInteractiveMapCanvas,
  findNearestLandmark,
  formatCoords,
} from './mapPicker.js';
import { handleLocalFallback } from './localFallback.js';

const state = {
  allItems: [],
  items: [],
  matches: [],
  notifications: [],
  activeMatchId: null,
  activeMeetupMatchId: null,
  lastFocusedTrigger: null,
  currentRoute: 'overview',
  selectedLostId: null,
  selectedFoundId: null,
  rematchingItemId: null,
  reportMap: null,
  meetupMap: null,
  selectedPhotos: [],
  activeEditItemId: null,
  editPhotos: [],
  lastFailedRetryAction: null,
  cameraStream: null,
  itemFilterState: {
    lost: { search: '', category: 'All', status: 'all', urgentOnly: false },
    found: { search: '', category: 'All', status: 'all', urgentOnly: false },
  },
};

const EDIT_TOKENS_STORAGE_KEY = 'lfd_edit_tokens_v1';

function getConfiguredApiBase() {
  const winBase = typeof window.API_BASE_URL === 'string' ? window.API_BASE_URL.trim() : '';
  const metaBase = document.querySelector('meta[name="api-base-url"]')?.getAttribute('content')?.trim() || '';
  return (winBase || metaBase).replace(/\/+$/, '');
}

function buildApiUrl(path) {
  if (!path.startsWith('/')) return path;
  const base = getConfiguredApiBase();
  return base ? `${base}${path}` : path;
}

function loadEditTokensMap() {
  try {
    const raw = localStorage.getItem(EDIT_TOKENS_STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function saveEditTokenForItem(itemId, token) {
  if (!itemId || !token) return;
  try {
    const map = loadEditTokensMap();
    map[itemId] = token;
    localStorage.setItem(EDIT_TOKENS_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

function getEditTokenForItem(itemId) {
  if (!itemId) return '';
  const map = loadEditTokensMap();
  return typeof map[itemId] === 'string' ? map[itemId] : '';
}

const els = {
  emailStatusPill: document.getElementById('email-status-pill'),
  resetDemoBtn: document.getElementById('reset-demo-btn'),
  statLost: document.getElementById('stat-lost'),
  statFound: document.getElementById('stat-found'),
  statMatches: document.getElementById('stat-matches'),
  statRecovered: document.getElementById('stat-recovered'),
  navLostCount: document.getElementById('nav-lost-count'),
  navFoundCount: document.getElementById('nav-found-count'),
  navNotifCount: document.getElementById('nav-notif-count'),
  navLinks: Array.from(document.querySelectorAll('.main-nav .nav-link[data-nav-route]')),
  viewOverview: document.getElementById('view-overview'),
  viewLost: document.getElementById('view-lost'),
  viewFound: document.getElementById('view-found'),
  lostSearch: document.getElementById('lost-search'),
  lostFilterCategory: document.getElementById('lost-filter-category'),
  lostFilterStatus: document.getElementById('lost-filter-status'),
  lostFilterUrgent: document.getElementById('lost-filter-urgent'),
  lostListCount: document.getElementById('lost-list-count'),
  lostSelectorList: document.getElementById('lost-selector-list'),
  lostComparisonStage: document.getElementById('lost-comparison-stage'),
  foundSearch: document.getElementById('found-search'),
  foundFilterCategory: document.getElementById('found-filter-category'),
  foundFilterStatus: document.getElementById('found-filter-status'),
  foundFilterUrgent: document.getElementById('found-filter-urgent'),
  foundListCount: document.getElementById('found-list-count'),
  foundSelectorList: document.getElementById('found-selector-list'),
  foundComparisonStage: document.getElementById('found-comparison-stage'),
  btnReportLost: document.getElementById('btn-report-lost'),
  btnReportFound: document.getElementById('btn-report-found'),
  reportSection: document.getElementById('report-section'),
  matchesSection: document.getElementById('matches-section'),
  notificationsSection: document.getElementById('notifications-section'),
  reportForm: document.getElementById('report-form'),
  typeLostRadio: document.getElementById('type-lost'),
  typeFoundRadio: document.getElementById('type-found'),
  itemTitleInput: document.getElementById('item-title'),
  itemPhoneInput: document.getElementById('item-phone'),
  itemLocationInput: document.getElementById('item-location'),
  itemLatitudeInput: document.getElementById('item-latitude'),
  itemLongitudeInput: document.getElementById('item-longitude'),
  reportLandmarkChips: document.getElementById('report-landmark-chips'),
  reportMapContainer: document.getElementById('report-map-container'),
  reportMapStatus: document.getElementById('report-map-status'),
  useGpsBtn: document.getElementById('use-gps-btn'),
  clearPinBtn: document.getElementById('clear-pin-btn'),
  timestampInput: document.getElementById('item-timestamp'),
  imageInput: document.getElementById('item-image'),
  photoCountLabel: document.getElementById('photo-count-label'),
  openCameraBtn: document.getElementById('open-camera-btn'),
  cameraPanel: document.getElementById('camera-panel'),
  cameraVideo: document.getElementById('camera-video'),
  snapPhotoBtn: document.getElementById('snap-photo-btn'),
  retakePhotoBtn: document.getElementById('camera-retake-btn'),
  stopCameraBtn: document.getElementById('stop-camera-btn'),
  cameraStatus: document.getElementById('camera-status'),
  imagePreviewWrap: document.getElementById('image-preview-wrap'),
  photoPreviewGrid: document.getElementById('photo-preview-grid'),
  clearImageBtn: document.getElementById('clear-image-btn'),
  verifyIdInput: document.getElementById('verify-id-input'),
  itemUrgentInput: document.getElementById('item-urgent'),
  toastContainer: document.getElementById('toast-container'),
  formFeedback: document.getElementById('form-feedback'),
  submitItemBtn: document.getElementById('submit-item-btn'),
  matchesList: document.getElementById('matches-list'),
  itemsList: document.getElementById('items-list'),
  notificationsList: document.getElementById('notifications-list'),
  overviewSearch: document.getElementById('overview-search'),
  filterType: document.getElementById('filter-type'),
  filterCategory: document.getElementById('filter-category'),
  filterUrgent: document.getElementById('filter-urgent'),
  verifyModal: document.getElementById('verify-modal'),
  verifyModalSubtitle: document.getElementById('verify-modal-subtitle'),
  verifyContext: document.getElementById('verify-match-context'),
  verifyForm: document.getElementById('verify-form'),
  verifyQuestionsContainer: document.getElementById('verify-questions-container'),
  verifyResultBanner: document.getElementById('verify-result-banner'),
  verifyHandoffPanel: document.getElementById('verify-handoff-panel'),
  submitVerifyBtn: document.getElementById('submit-verify-btn'),
  closeModalBtn: document.getElementById('close-modal-btn'),
  cancelVerifyBtn: document.getElementById('cancel-verify-btn'),
  meetupModal: document.getElementById('meetup-modal'),
  meetupModalSubtitle: document.getElementById('meetup-modal-subtitle'),
  meetupContactsBox: document.getElementById('meetup-contacts-box'),
  meetupOsmLink: document.getElementById('meetup-osm-link'),
  meetupPresetsRow: document.getElementById('meetup-presets-row'),
  meetupMapContainer: document.getElementById('meetup-map-container'),
  meetupForm: document.getElementById('meetup-form'),
  meetupLocationName: document.getElementById('meetup-location-name'),
  meetupTime: document.getElementById('meetup-time'),
  meetupLatitude: document.getElementById('meetup-latitude'),
  meetupLongitude: document.getElementById('meetup-longitude'),
  meetupNotes: document.getElementById('meetup-notes'),
  meetupFeedback: document.getElementById('meetup-feedback'),
  saveMeetupBtn: document.getElementById('save-meetup-btn'),
  closeMeetupBtn: document.getElementById('close-meetup-btn'),
  cancelMeetupBtn: document.getElementById('cancel-meetup-btn'),
  apiRetryBanner: document.getElementById('api-retry-banner'),
  apiRetryMessage: document.getElementById('api-retry-message'),
  apiRetryBtn: document.getElementById('api-retry-btn'),
  apiRetryDismissBtn: document.getElementById('api-retry-dismiss-btn'),
  editItemModal: document.getElementById('edit-item-modal'),
  editModalSubtitle: document.getElementById('edit-modal-subtitle'),
  editItemForm: document.getElementById('edit-item-form'),
  editItemTitle: document.getElementById('edit-item-title'),
  editItemCategory: document.getElementById('edit-item-category'),
  editItemLocation: document.getElementById('edit-item-location'),
  editItemTimestamp: document.getElementById('edit-item-timestamp'),
  editItemLatitude: document.getElementById('edit-item-latitude'),
  editItemLongitude: document.getElementById('edit-item-longitude'),
  editItemDescription: document.getElementById('edit-item-description'),
  editItemEmail: document.getElementById('edit-item-email'),
  editItemPhone: document.getElementById('edit-item-phone'),
  editItemVerificationId: document.getElementById('edit-item-verification-id'),
  editItemUrgent: document.getElementById('edit-item-urgent'),
  editItemImages: document.getElementById('edit-item-images'),
  editPhotoCountLabel: document.getElementById('edit-photo-count-label'),
  editPhotoPreviewGrid: document.getElementById('edit-photo-preview-grid'),
  editItemFeedback: document.getElementById('edit-item-feedback'),
  saveEditBtn: document.getElementById('save-edit-btn'),
  closeEditBtn: document.getElementById('close-edit-btn'),
  cancelEditBtn: document.getElementById('cancel-edit-btn'),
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

function showToast(title, message, variant = 'info') {
  if (!els.toastContainer) return;
  const toast = createEl('div', `toast-item toast-${variant}`);
  const header = createEl('div', 'toast-header');
  header.appendChild(createEl('strong', 'toast-title', title));
  const closeBtn = createEl('button', 'toast-close', '×');
  closeBtn.type = 'button';
  closeBtn.setAttribute('aria-label', 'Dismiss notification');
  closeBtn.addEventListener('click', () => toast.remove());
  header.appendChild(closeBtn);
  toast.appendChild(header);
  if (message) {
    toast.appendChild(createEl('p', 'toast-msg', message));
  }
  els.toastContainer.appendChild(toast);
  while (els.toastContainer.children.length > 4) {
    els.toastContainer.firstElementChild?.remove();
  }
  setTimeout(() => {
    toast.remove();
  }, 6500);
}

function getItemImages(item) {
  if (!item) return [];
  if (Array.isArray(item.imageDataUrls) && item.imageDataUrls.length > 0) {
    return item.imageDataUrls.slice(0, 3);
  }
  if (item.imageDataUrl) {
    return [item.imageDataUrl];
  }
  return [];
}

function buildFlagWarningBanner(entity, label = 'Integrity Warning') {
  if (!entity?.flagged && !entity?.suspiciousClaimant) return null;
  const reasons = Array.isArray(entity.flagReasons) ? entity.flagReasons.filter(Boolean) : [];
  const box = createEl('div', 'fraud-warning-banner');
  const titleText = entity.suspiciousClaimant && !entity.flagged
    ? 'Suspicious Verification Activity'
    : label;
  box.appendChild(createEl('strong', '', `⚠ ${titleText}: `));
  const body = reasons.length > 0
    ? reasons.join(' • ')
    : 'Suspicious pattern detected. Extra ownership verification is required before sharing contact details.';
  box.appendChild(document.createTextNode(body));
  return box;
}

function updateStats(stats) {
  if (!stats) return;
  const lostCount = stats.lostCount ?? 0;
  const foundCount = stats.foundCount ?? 0;
  els.statLost.textContent = String(lostCount);
  els.statFound.textContent = String(foundCount);
  els.statMatches.textContent = String(stats.potentialMatchesCount ?? 0);
  els.statRecovered.textContent = String(stats.recoveredCount ?? 0);
  if (els.navLostCount) els.navLostCount.textContent = String(lostCount);
  if (els.navFoundCount) els.navFoundCount.textContent = String(foundCount);
}

function showRetryBanner(message, retryFn = null) {
  if (!els.apiRetryBanner || !els.apiRetryMessage) return;
  els.apiRetryMessage.textContent = message;
  state.lastFailedRetryAction = typeof retryFn === 'function' ? retryFn : null;
  if (els.apiRetryBtn) {
    els.apiRetryBtn.hidden = !state.lastFailedRetryAction;
  }
  els.apiRetryBanner.hidden = false;
}

function hideRetryBanner() {
  if (!els.apiRetryBanner) return;
  els.apiRetryBanner.hidden = true;
  state.lastFailedRetryAction = null;
}

async function fetchJson(url, options = {}) {
  const method = String(options.method || 'GET').toUpperCase();
  const maxAttempts = method === 'GET' ? 2 : 1;
  const TIMEOUT_MS = 20000;
  const resolvedUrl = buildApiUrl(url);

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const controller = new AbortController();
    const timerId = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      const res = await fetch(resolvedUrl, { ...options, signal: controller.signal });
      clearTimeout(timerId);
      const contentType = res.headers.get('content-type') || '';
      const data = contentType.includes('application/json')
        ? await res.json().catch(() => ({}))
        : {};

      if (res.status === 404 && url.startsWith('/api/')) {
        hideRetryBanner();
        return handleLocalFallback(url, options);
      }

      if (res.status === 502 || res.status === 503 || res.status === 504) {
        if (attempt < maxAttempts) {
          showRetryBanner(
            `Backend server is waking up (${res.status}). Retrying automatically...`,
            null,
          );
          await new Promise((r) => setTimeout(r, 900));
          continue;
        }
        const retryMsg = `Backend service is waking up or temporarily unreachable (${res.status}). Your form data is safe — please click Retry in a moment.`;
        showRetryBanner(retryMsg, () => fetchJson(url, options));
        throw new Error(retryMsg);
      }

      if (!res.ok) {
        throw new Error(data.error || `Request failed (${res.status})`);
      }

      hideRetryBanner();
      return data;
    } catch (err) {
      clearTimeout(timerId);
      const isTimeout = err?.name === 'AbortError';
      const isNetworkError = err?.name === 'TypeError' || isTimeout;
      if (isNetworkError && attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, 700));
        continue;
      }
      if (isNetworkError) {
        const msg = isTimeout
          ? 'Server wake-up timed out. Please check your connection and click Retry.'
          : 'Network error — could not reach the server. Please check your connection and click Retry.';
        showRetryBanner(msg, () => fetchJson(url, options));
        throw new Error(msg);
      }
      throw err;
    }
  }
}

function parseLocationRoute(pathname = window.location.pathname) {
  const clean = pathname.replace(/\/+$/, '') || '/';
  if (clean === '/lost') return { route: 'lost', itemId: null };
  if (clean.startsWith('/lost/')) {
    return { route: 'lost', itemId: decodeURIComponent(clean.slice('/lost/'.length)) };
  }
  if (clean === '/found') return { route: 'found', itemId: null };
  if (clean.startsWith('/found/')) {
    return { route: 'found', itemId: decodeURIComponent(clean.slice('/found/'.length)) };
  }
  if (clean === '/report') return { route: 'report', itemId: null };
  if (clean === '/matches') return { route: 'matches', itemId: null };
  if (clean === '/notifications') return { route: 'notifications', itemId: null };
  return { route: 'overview', itemId: null };
}

function buildRoutePath(route, itemId = null) {
  if (route === 'lost') return itemId ? `/lost/${encodeURIComponent(itemId)}` : '/lost';
  if (route === 'found') return itemId ? `/found/${encodeURIComponent(itemId)}` : '/found';
  if (route === 'report') return '/report';
  if (route === 'matches') return '/matches';
  if (route === 'notifications') return '/notifications';
  return '/';
}

function navigateTo(route, { itemId = null, replace = false, reportType = null } = {}) {
  state.currentRoute = route;

  if (route === 'lost' && itemId) {
    state.selectedLostId = itemId;
  } else if (route === 'found' && itemId) {
    state.selectedFoundId = itemId;
  }

  const targetPath = buildRoutePath(route, itemId);
  if (window.location.pathname !== targetPath) {
    if (replace) {
      history.replaceState({ route, itemId }, '', targetPath);
    } else {
      history.pushState({ route, itemId }, '', targetPath);
    }
  }

  if (reportType === 'lost') {
    els.typeLostRadio.checked = true;
  } else if (reportType === 'found') {
    els.typeFoundRadio.checked = true;
  }

  applyRouteView();

  if (route === 'report' && els.reportSection) {
    els.reportSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
    els.itemTitleInput?.focus();
  } else if (route === 'matches' && els.matchesSection) {
    els.matchesSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
  } else if (route === 'notifications' && els.notificationsSection) {
    els.notificationsSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
  } else if (route === 'lost' || route === 'found') {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
}

function applyRouteView() {
  const isLost = state.currentRoute === 'lost';
  const isFound = state.currentRoute === 'found';
  const isOverview = !isLost && !isFound;

  els.viewLost.hidden = !isLost;
  els.viewFound.hidden = !isFound;
  els.viewOverview.hidden = !isOverview;

  for (const link of els.navLinks) {
    const navRoute = link.dataset.navRoute;
    const isActive =
      navRoute === state.currentRoute ||
      (isOverview && navRoute === 'overview' && state.currentRoute === 'overview');
    link.classList.toggle('is-active', isActive);
    if (isActive) {
      link.setAttribute('aria-current', 'page');
    } else {
      link.removeAttribute('aria-current');
    }
  }

  if (isLost) {
    renderDedicatedView('lost');
  } else if (isFound) {
    renderDedicatedView('found');
  } else if (state.reportMap) {
    requestAnimationFrame(() => state.reportMap.render());
  }
}

function getMatchesForItem(itemId) {
  return state.matches
    .filter((m) => m.lostItemId === itemId || m.foundItemId === itemId)
    .sort((a, b) => b.confidenceScore - a.confidenceScore);
}

function resolveSelectedItemId(itemType, filteredItems) {
  const currentId = itemType === 'lost' ? state.selectedLostId : state.selectedFoundId;
  if (currentId && filteredItems.some((item) => item.id === currentId)) {
    return currentId;
  }
  const fallbackItem = filteredItems[0] || null;
  const nextId = fallbackItem ? fallbackItem.id : null;
  if (itemType === 'lost') {
    state.selectedLostId = nextId;
  } else {
    state.selectedFoundId = nextId;
  }
  return nextId;
}

async function selectDedicatedItem(itemType, itemId) {
  if (itemType === 'lost') {
    state.selectedLostId = itemId;
  } else {
    state.selectedFoundId = itemId;
  }

  const targetPath = buildRoutePath(itemType, itemId);
  if (window.location.pathname !== targetPath) {
    history.pushState({ route: itemType, itemId }, '', targetPath);
  }

  renderDedicatedView(itemType);

  try {
    const detail = await fetchJson(`/api/items/${encodeURIComponent(itemId)}?minScore=50`);
    if (detail.item) {
      const idx = state.allItems.findIndex((i) => i.id === detail.item.id);
      if (idx >= 0) {
        state.allItems[idx] = detail.item;
      }
    }
    if (Array.isArray(detail.matches)) {
      for (const m of detail.matches) {
        const idx = state.matches.findIndex((existing) => existing.id === m.id);
        if (idx >= 0) {
          state.matches[idx] = m;
        } else {
          state.matches.push(m);
        }
      }
      state.matches.sort((a, b) => b.confidenceScore - a.confidenceScore);
    }
    renderDedicatedView(itemType);
  } catch {
    // Keep already-loaded state rendered if detail refresh fails transiently
  }
}

async function rematchItem(itemId, itemType, triggerBtn) {
  state.rematchingItemId = itemId;
  const originalLabel = triggerBtn ? triggerBtn.textContent : '';
  if (triggerBtn) {
    triggerBtn.disabled = true;
    triggerBtn.textContent = 'Scanning AI Matches...';
  }
  try {
    await fetchJson(`/api/items/${encodeURIComponent(itemId)}/rematch`, {
      method: 'POST',
    });
    await loadAllData();
    if (state.currentRoute === itemType) {
      renderDedicatedView(itemType);
    }
  } catch (err) {
    showBanner(els.formFeedback, err.message, 'error');
    showToast('Scan Failed', err.message, 'error');
  } finally {
    state.rematchingItemId = null;
    if (triggerBtn) {
      triggerBtn.disabled = false;
      triggerBtn.textContent = originalLabel || 'Re-scan AI Matches';
    }
  }
}

async function loadHealth() {
  try {
    const health = await fetchJson('/api/health');
    if (els.emailStatusPill) {
      if (health.emailConfigured) {
        els.emailStatusPill.textContent = 'SMTP Email Active';
        els.emailStatusPill.className = 'status-pill live';
      } else {
        els.emailStatusPill.textContent = 'Email Mock Mode (Console)';
        els.emailStatusPill.className = 'status-pill fallback';
      }
    }
    updateStats(health.stats);
  } catch {
    if (els.emailStatusPill) {
      els.emailStatusPill.textContent = 'Offline Local Mode';
      els.emailStatusPill.className = 'status-pill fallback';
    }
  }
}

async function loadAllData() {
  const typeFilter = els.filterType.value;
  const catFilter = els.filterCategory.value;
  const urgentFilter = Boolean(els.filterUrgent?.checked);
  const searchFilter = (els.overviewSearch?.value || '').trim();
  const itemQuery = new URLSearchParams();
  if (typeFilter !== 'all') itemQuery.set('type', typeFilter);
  if (catFilter !== 'All') itemQuery.set('category', catFilter);
  if (urgentFilter) itemQuery.set('urgent', 'true');
  if (searchFilter) itemQuery.set('search', searchFilter);

  try {
    const [allItemsRes, filteredItemsRes, matchesRes, notifRes] = await Promise.all([
      fetchJson('/api/items'),
      itemQuery.toString()
        ? fetchJson(`/api/items?${itemQuery.toString()}`)
        : Promise.resolve(null),
      fetchJson('/api/matches?minScore=50'),
      fetchJson('/api/notifications'),
    ]);

    state.allItems = allItemsRes.items || [];
    state.items = filteredItemsRes ? filteredItemsRes.items || [] : state.allItems;
    state.matches = matchesRes.matches || [];
    state.notifications = notifRes.notifications || [];

    updateStats(matchesRes.stats || allItemsRes.stats);
    renderMatches();
    renderItems();
    renderNotifications();

    if (state.currentRoute === 'lost') {
      renderDedicatedView('lost');
    } else if (state.currentRoute === 'found') {
      renderDedicatedView('found');
    }
    return true;
  } catch (err) {
    showRetryBanner(
      err?.message || 'Unable to load latest reports right now. Please click Retry.',
      loadAllData,
    );
    return false;
  }
}

function buildMetaGrid(item) {
  const dl = createEl('dl', 'pakka-meta-grid');
  const contactSummary = item.maskedPhone
    ? `${item.maskedContact} • ${item.maskedPhone}`
    : item.maskedContact;
  const coordsSummary = formatCoords(item.coordinates);
  const entries = [
    ['Category', item.category],
    ['Location', coordsSummary ? `${item.location} (${coordsSummary})` : item.location],
    ['Date / Time', formatDateTime(item.timestamp)],
    ['Contact (Protected)', contactSummary],
  ];
  if (item.maskedVerificationId) {
    entries.push(['Verification ID', item.maskedVerificationId]);
  }

  for (const [label, value] of entries) {
    const row = createEl('div', 'pakka-meta-row');
    row.appendChild(createEl('dt', '', label));
    row.appendChild(createEl('dd', '', value || 'Unspecified'));
    dl.appendChild(row);
  }
  return dl;
}

function buildAttributeChips(item) {
  const chips = createEl('div', 'chips-row');
  if (item.attributes?.primaryColor && item.attributes.primaryColor !== 'Unspecified') {
    chips.appendChild(createEl('span', 'chip', `Color: ${item.attributes.primaryColor}`));
  }
  if (item.attributes?.brand && item.attributes.brand !== 'Unbranded') {
    chips.appendChild(createEl('span', 'chip', `Brand: ${item.attributes.brand}`));
  }
  return chips;
}

function buildProtectedNotice(item) {
  if (!item.isDescriptionProtected) return null;
  return createEl(
    'div',
    'protected-notice',
    'Subtle Details Protected: Only the public summary is visible until ownership is verified.',
  );
}

function buildItemMedia(item) {
  const images = getItemImages(item);
  if (images.length === 0) {
    return createEl(
      'div',
      'pakka-photo-placeholder',
      `No photo attached • ${item.category} (matched via text & location)`,
    );
  }

  const gallery = createEl('div', 'pakka-gallery');
  const primaryImg = createEl('img', 'pakka-photo');
  primaryImg.src = images[0];
  primaryImg.alt = `Uploaded photo 1 of ${item.title}`;
  gallery.appendChild(primaryImg);

  if (images.length > 1) {
    const strip = createEl('div', 'pakka-thumb-strip');
    images.forEach((src, index) => {
      const thumbBtn = createEl(
        'button',
        `pakka-thumb-btn ${index === 0 ? 'is-active' : ''}`,
      );
      thumbBtn.type = 'button';
      thumbBtn.setAttribute('aria-label', `View photo ${index + 1} of ${images.length}`);
      const thumbImg = createEl('img', 'pakka-thumb-img');
      thumbImg.src = src;
      thumbImg.alt = `${item.title} thumbnail ${index + 1}`;
      thumbBtn.appendChild(thumbImg);
      thumbBtn.addEventListener('click', () => {
        primaryImg.src = src;
        primaryImg.alt = `Uploaded photo ${index + 1} of ${item.title}`;
        for (const child of strip.children) {
          child.classList.remove('is-active');
        }
        thumbBtn.classList.add('is-active');
      });
      strip.appendChild(thumbBtn);
    });
    gallery.appendChild(strip);
  }

  return gallery;
}

function buildMatchBreakdownBox(match) {
  const b = match?.matchBreakdown;
  if (!b) return null;

  const box = createEl('div', 'match-breakdown-box');
  box.appendChild(createEl('div', 'pakka-section-label', 'Why It Matched — Transparent Signals'));

  const list = createEl('ul', 'breakdown-list');
  const rows = [
    ['Category', b.categoryMatch?.label],
    ['Location', b.locationCloseness?.label],
    ['Time', b.timeProximity?.label],
    ['Keywords', b.keywordOverlap?.label],
    ['Attributes', b.attributeMatch?.label],
  ];
  if (b.integrityPenalty && b.integrityPenalty < 0) {
    rows.push(['Safety Flag Penalty', `${b.integrityPenalty} pts (score capped for review)`]);
  }

  for (const [label, value] of rows) {
    if (!value) continue;
    const li = createEl('li', 'breakdown-row');
    li.appendChild(createEl('span', 'breakdown-key', label));
    li.appendChild(createEl('span', 'breakdown-val', value));
    list.appendChild(li);
  }
  box.appendChild(list);
  return box;
}

function buildConfidenceBlock(match, rankIndex) {
  const wrap = createEl('div', 'pakka-match-top');

  const left = createEl('div', 'confidence-wrap');
  if (rankIndex === 0) {
    left.appendChild(createEl('span', 'badge badge-best', '#1 Best Match'));
  } else {
    left.appendChild(createEl('span', 'badge badge-info', `Match #${rankIndex + 1}`));
  }
  if (match.flagged) {
    left.appendChild(createEl('span', 'badge badge-flagged', 'Flagged Caution'));
  }
  left.appendChild(createEl('span', 'confidence-score', `${match.confidenceScore}% Match`));

  const bar = createEl('div', 'confidence-bar');
  bar.setAttribute('role', 'progressbar');
  bar.setAttribute('aria-label', `Match confidence ${match.confidenceScore} percent`);
  bar.setAttribute('aria-valuemin', '0');
  bar.setAttribute('aria-valuemax', '100');
  bar.setAttribute('aria-valuenow', String(match.confidenceScore));
  const fill = createEl('div', 'confidence-fill');
  fill.style.width = `${match.confidenceScore}%`;
  bar.appendChild(fill);
  left.appendChild(bar);
  wrap.appendChild(left);

  wrap.appendChild(buildMatchStatusBadge(match));
  return wrap;
}

function buildMatchStatusBadge(match) {
  if (match.status === 'verified') {
    return createEl(
      'span',
      'badge badge-recovered',
      `Recovered (${match.verificationResult?.recoveryCode || 'Verified'})`,
    );
  }
  if (match.status === 'verification_failed') {
    return createEl('span', 'badge badge-warn', 'Verification Retry Available');
  }
  return createEl('span', 'badge badge-info', 'Ready for Ownership Check');
}

function renderDedicatedView(itemType) {
  const isLost = itemType === 'lost';
  const selectorListEl = isLost ? els.lostSelectorList : els.foundSelectorList;
  const stageEl = isLost ? els.lostComparisonStage : els.foundComparisonStage;
  const countEl = isLost ? els.lostListCount : els.foundListCount;
  const filters = state.itemFilterState[itemType];
  const searchTerm = filters.search.trim().toLowerCase();

  const itemsOfType = state.allItems.filter((item) => item.type === itemType);
  const filtered = itemsOfType.filter((item) => {
    if (filters.category !== 'All' && item.category !== filters.category) return false;
    if (filters.status !== 'all' && item.status !== filters.status) return false;
    if (filters.urgentOnly && !item.isUrgentEssential) return false;
    if (searchTerm) {
      const haystack = `${item.title} ${item.location} ${item.description} ${item.category}`.toLowerCase();
      if (!haystack.includes(searchTerm)) return false;
    }
    return true;
  });

  countEl.textContent = String(filtered.length);
  selectorListEl.replaceChildren();

  if (filtered.length === 0) {
    const emptyList = createEl(
      'div',
      'empty-state',
      itemsOfType.length === 0
        ? `No ${itemType} items reported yet.`
        : `No ${itemType} items match your current filters.`,
    );
    selectorListEl.appendChild(emptyList);

    stageEl.replaceChildren();
    const emptyStage = createEl('div', 'panel empty-state');
    emptyStage.textContent = `Select or report a ${isLost ? 'Lost' : 'Found'} item to see side-by-side matches.`;
    stageEl.appendChild(emptyStage);
    return;
  }

  const selectedId = resolveSelectedItemId(itemType, filtered);
  const selectedItem = filtered.find((i) => i.id === selectedId) || filtered[0];

  for (const item of filtered) {
    const itemMatches = getMatchesForItem(item.id);
    const bestScore = itemMatches[0]?.confidenceScore ?? null;
    const isSelected = item.id === selectedItem.id;

    const cardBtn = createEl(
      'button',
      `selector-card ${isSelected ? 'is-selected' : ''}`,
    );
    cardBtn.type = 'button';
    cardBtn.setAttribute('aria-pressed', isSelected ? 'true' : 'false');

    const top = createEl('div', 'selector-card-top');
    top.appendChild(
      createEl(
        'span',
        `badge ${item.status === 'recovered' ? 'badge-recovered' : isLost ? 'badge-lost' : 'badge-found'}`,
        item.status === 'recovered' ? 'Recovered' : item.category,
      ),
    );
    if (bestScore !== null) {
      top.appendChild(
        createEl(
          'span',
          'badge badge-info',
          `${itemMatches.length} Match${itemMatches.length === 1 ? '' : 'es'} • ${bestScore}%`,
        ),
      );
    } else {
      top.appendChild(createEl('span', 'badge', 'No Matches'));
    }
    if (item.isUrgentEssential) {
      top.appendChild(createEl('span', 'badge badge-urgent', 'Urgent Essential'));
    }
    if (item.flagged) {
      top.appendChild(createEl('span', 'badge badge-flagged', 'Flagged'));
    }
    cardBtn.appendChild(top);

    const bodyRow = createEl('div', 'selector-card-body');
    const images = getItemImages(item);
    if (images.length > 0) {
      const thumb = createEl('img', 'selector-thumb');
      thumb.src = images[0];
      thumb.alt = item.title;
      bodyRow.appendChild(thumb);
    }

    const textWrap = createEl('div', 'selector-card-text');
    textWrap.appendChild(createEl('strong', 'selector-card-title', item.title));
    textWrap.appendChild(
      createEl(
        'span',
        'selector-card-meta',
        `${item.location} • ${formatDateTime(item.timestamp)}`,
      ),
    );
    bodyRow.appendChild(textWrap);
    cardBtn.appendChild(bodyRow);

    cardBtn.addEventListener('click', () => selectDedicatedItem(itemType, item.id));
    selectorListEl.appendChild(cardBtn);
  }

  renderPakkaPakkanaStage(stageEl, selectedItem);
}

function renderPakkaPakkanaStage(stageEl, selectedItem) {
  stageEl.replaceChildren();
  const isLost = selectedItem.type === 'lost';
  const itemMatches = getMatchesForItem(selectedItem.id);

  const shell = createEl('div', 'pakka-pakkana-grid');

  // Left Column: Selected Item being inspected
  const primaryCol = createEl('div', 'panel pakka-primary-col');
  const primaryHeader = createEl('div', 'pakka-col-header');
  primaryHeader.appendChild(
    createEl(
      'span',
      `badge ${isLost ? 'badge-lost' : 'badge-found'}`,
      isLost ? 'Selected Lost Item' : 'Selected Found Item',
    ),
  );
  primaryHeader.appendChild(
    createEl(
      'span',
      `badge ${selectedItem.status === 'recovered' ? 'badge-recovered' : 'badge-info'}`,
      selectedItem.status === 'recovered' ? 'Recovered' : 'Open Report',
    ),
  );
  if (selectedItem.isUrgentEssential) {
    primaryHeader.appendChild(createEl('span', 'badge badge-urgent', 'Urgent Essential'));
  }
  if (selectedItem.flagged) {
    primaryHeader.appendChild(createEl('span', 'badge badge-flagged', 'Flagged Report'));
  }
  primaryCol.appendChild(primaryHeader);

  const primaryFlagBanner = buildFlagWarningBanner(selectedItem, 'Report Integrity Alert');
  if (primaryFlagBanner) {
    primaryCol.appendChild(primaryFlagBanner);
  }

  primaryCol.appendChild(createEl('h3', 'pakka-item-title', selectedItem.title));
  primaryCol.appendChild(buildItemMedia(selectedItem));
  primaryCol.appendChild(buildMetaGrid(selectedItem));

  const primaryChips = buildAttributeChips(selectedItem);
  if (primaryChips.childElementCount > 0) {
    primaryCol.appendChild(primaryChips);
  }

  const protectedNotice = buildProtectedNotice(selectedItem);
  if (protectedNotice) {
    primaryCol.appendChild(protectedNotice);
  }

  const descWrap = createEl('div', 'pakka-desc-block');
  descWrap.appendChild(
    createEl(
      'span',
      'pakka-section-label',
      selectedItem.isDescriptionProtected ? 'Public Summary' : 'Item Description',
    ),
  );
  descWrap.appendChild(createEl('p', 'pakka-desc-text', selectedItem.description));
  primaryCol.appendChild(descWrap);

  const primaryActions = createEl('div', 'pakka-primary-actions');
  if (selectedItem.status !== 'recovered') {
    const editBtn = createEl('button', 'btn btn-secondary btn-small', 'Edit Report');
    editBtn.type = 'button';
    editBtn.addEventListener('click', (evt) => openEditModal(selectedItem, evt.currentTarget));
    primaryActions.appendChild(editBtn);
  }
  const rematchBtn = createEl('button', 'btn btn-secondary btn-small', 'Re-scan AI Matches');
  rematchBtn.type = 'button';
  rematchBtn.disabled = state.rematchingItemId === selectedItem.id;
  rematchBtn.addEventListener('click', (evt) =>
    rematchItem(selectedItem.id, selectedItem.type, evt.currentTarget),
  );
  primaryActions.appendChild(rematchBtn);
  primaryCol.appendChild(primaryActions);

  // Right Column: Best Matching Opposite-Type Items (Side-by-Side)
  const matchesCol = createEl('div', 'pakka-matches-col');
  const matchesHeader = createEl('div', 'panel pakka-matches-header');
  const oppositeLabel = isLost ? 'Found' : 'Lost';
  matchesHeader.appendChild(
    createEl(
      'h3',
      '',
      `Best Matching ${oppositeLabel} Items (${itemMatches.length}) — Pakka Pakkana`,
    ),
  );
  matchesHeader.appendChild(
    createEl(
      'p',
      'panel-desc',
      isLost
        ? 'Compare matching Found items side-by-side with your Lost report. Found subtle details remain protected until you pass verification.'
        : 'Compare matching Lost items side-by-side with this Found item without exposing protected Found-item subtle clues.',
    ),
  );
  matchesCol.appendChild(matchesHeader);

  if (itemMatches.length === 0) {
    const emptyMatches = createEl('div', 'panel empty-state');
    emptyMatches.appendChild(
      createEl(
        'p',
        '',
        `No matching ${oppositeLabel} items with >= 50% AI confidence yet for "${selectedItem.title}".`,
      ),
    );
    const actions = createEl('div', 'empty-actions-row');
    const scanBtn = createEl('button', 'btn btn-primary btn-small', 'Run AI Match Scan');
    scanBtn.type = 'button';
    scanBtn.addEventListener('click', (evt) =>
      rematchItem(selectedItem.id, selectedItem.type, evt.currentTarget),
    );
    const browseLink = createEl(
      'a',
      'btn btn-secondary btn-small',
      `Browse ${oppositeLabel} Items`,
    );
    browseLink.href = isLost ? '/found' : '/lost';
    browseLink.dataset.navRoute = isLost ? 'found' : 'lost';
    actions.appendChild(scanBtn);
    actions.appendChild(browseLink);
    emptyMatches.appendChild(actions);
    matchesCol.appendChild(emptyMatches);
  } else {
    itemMatches.forEach((match, index) => {
      const counterpart = isLost ? match.foundItem : match.lostItem;
      const card = createEl(
        'article',
        `panel pakka-match-card ${match.status === 'verified' ? 'verified' : ''} ${index === 0 ? 'is-best-match' : ''}`,
      );

      card.appendChild(buildConfidenceBlock(match, index));

      if (counterpart) {
        const typeRow = createEl('div', 'pakka-counterpart-badges');
        typeRow.appendChild(
          createEl(
            'span',
            `badge ${counterpart.type === 'lost' ? 'badge-lost' : 'badge-found'}`,
            counterpart.type === 'lost' ? 'Matching Lost Item' : 'Matching Found Item',
          ),
        );
        typeRow.appendChild(
          createEl(
            'span',
            `badge ${counterpart.status === 'recovered' ? 'badge-recovered' : 'badge-info'}`,
            counterpart.status === 'recovered' ? 'Recovered' : counterpart.category,
          ),
        );
        if (counterpart.flagged) {
          typeRow.appendChild(createEl('span', 'badge badge-flagged', 'Flagged Report'));
        }
        card.appendChild(typeRow);

        const cpFlagBanner = buildFlagWarningBanner(counterpart, 'Matched Report Alert');
        if (cpFlagBanner) {
          card.appendChild(cpFlagBanner);
        }

        card.appendChild(createEl('h4', 'pakka-match-title', counterpart.title));

        if (getItemImages(counterpart).length > 0) {
          const contentSplit = createEl('div', 'pakka-card-content-split');
          contentSplit.appendChild(buildItemMedia(counterpart));
          contentSplit.appendChild(buildMetaGrid(counterpart));
          card.appendChild(contentSplit);
        } else {
          const compactMedia = buildItemMedia(counterpart);
          compactMedia.classList.add('is-compact');
          card.appendChild(compactMedia);
          card.appendChild(buildMetaGrid(counterpart));
        }

        const cpProtected = buildProtectedNotice(counterpart);
        if (cpProtected) {
          card.appendChild(cpProtected);
        }

        const cpDesc = createEl('div', 'pakka-desc-block');
        cpDesc.appendChild(
          createEl(
            'span',
            'pakka-section-label',
            counterpart.isDescriptionProtected ? 'Protected Public Summary' : 'Lost Report Details',
          ),
        );
        cpDesc.appendChild(createEl('p', 'pakka-desc-text', counterpart.description));
        card.appendChild(cpDesc);
      }

      const reasonBox = createEl('div', 'pakka-reason-box');
      reasonBox.appendChild(createEl('strong', '', 'AI Match Reason: '));
      reasonBox.appendChild(document.createTextNode(match.reasoning));
      card.appendChild(reasonBox);

      const breakdownBox = buildMatchBreakdownBox(match);
      if (breakdownBox) {
        card.appendChild(breakdownBox);
      }

      const matchFlagBanner = buildFlagWarningBanner(match, 'Match Safety Caution');
      if (matchFlagBanner) {
        card.appendChild(matchFlagBanner);
      }

      const chipsRow = createEl('div', 'chips-row');
      for (const attr of match.matchingAttributes || []) {
        chipsRow.appendChild(createEl('span', 'chip', attr));
      }
      if (chipsRow.childElementCount > 0) {
        card.appendChild(chipsRow);
      }

      if (match.status === 'verified') {
        card.appendChild(buildVerifiedCoordinationBox(match));
      }

      const footer = createEl('div', 'match-footer');
      if (match.status === 'verified') {
        footer.appendChild(
          createEl(
            'span',
            'pair-meta',
            `Verified • Recovery Code ${match.verificationResult?.recoveryCode || 'Approved'}`,
          ),
        );
      } else {
        footer.appendChild(
          createEl(
            'span',
            'pair-meta',
            `${match.verificationQuestions?.length || 3} non-leaking verification questions ready`,
          ),
        );
        const btnLabel =
          match.status === 'verification_failed'
            ? 'Retry Ownership Verification'
            : 'Start Ownership Verification';
        const verifyBtn = createEl('button', 'btn btn-primary btn-small', btnLabel);
        verifyBtn.type = 'button';
        verifyBtn.setAttribute(
          'aria-label',
          `${btnLabel} for ${match.foundItem?.title || 'matched item'}`,
        );
        verifyBtn.addEventListener('click', (evt) => openVerifyModal(match, evt.currentTarget));
        footer.appendChild(verifyBtn);
      }

      if (counterpart) {
        const inspectOther = createEl(
          'a',
          'btn btn-secondary btn-small',
          `Inspect ${counterpart.type === 'lost' ? 'Lost' : 'Found'} Item`,
        );
        inspectOther.href = buildRoutePath(counterpart.type, counterpart.id);
        inspectOther.dataset.navRoute = counterpart.type;
        inspectOther.dataset.navItemId = counterpart.id;
        footer.appendChild(inspectOther);
      }

      card.appendChild(footer);
      matchesCol.appendChild(card);
    });
  }

  shell.appendChild(primaryCol);
  shell.appendChild(matchesCol);
  stageEl.appendChild(shell);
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
    if (match.flagged) {
      confWrap.appendChild(createEl('span', 'badge badge-flagged', 'Flagged Caution'));
    }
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

    top.appendChild(buildMatchStatusBadge(match));
    card.appendChild(top);

    const pairGrid = createEl('div', 'match-pair-grid');
    pairGrid.appendChild(buildPairBox('Lost Report', match.lostItem, 'badge-lost'));
    pairGrid.appendChild(buildPairBox('Found Report', match.foundItem, 'badge-found'));
    card.appendChild(pairGrid);

    card.appendChild(createEl('p', 'match-reasoning', match.reasoning));

    const breakdownBox = buildMatchBreakdownBox(match);
    if (breakdownBox) {
      card.appendChild(breakdownBox);
    }

    const matchFlagBanner = buildFlagWarningBanner(match, 'Integrity & Fraud Caution');
    if (matchFlagBanner) {
      card.appendChild(matchFlagBanner);
    }

    const chipsRow = createEl('div', 'chips-row');
    for (const attr of match.matchingAttributes || []) {
      chipsRow.appendChild(createEl('span', 'chip', attr));
    }
    card.appendChild(chipsRow);

    if (match.status === 'verified') {
      card.appendChild(buildVerifiedCoordinationBox(match));
    }

    const footer = createEl('div', 'match-footer');
    if (match.status === 'verified') {
      footer.appendChild(
        createEl(
          'span',
          'pair-meta',
          `Verified • Recovery Code ${match.verificationResult?.recoveryCode || 'Approved'}`,
        ),
      );
    } else {
      footer.appendChild(
        createEl(
          'span',
          'pair-meta',
          `${match.verificationQuestions?.length || 3} autonomous verification questions generated`,
        ),
      );
      const actionsWrap = createEl('div', 'footer-actions-inline');
      if (match.lostItem?.id) {
        const compareLink = createEl('a', 'btn btn-secondary btn-small', 'Compare Side-by-Side');
        compareLink.href = buildRoutePath('lost', match.lostItem.id);
        compareLink.dataset.navRoute = 'lost';
        compareLink.dataset.navItemId = match.lostItem.id;
        actionsWrap.appendChild(compareLink);
      }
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
      actionsWrap.appendChild(verifyBtn);
      footer.appendChild(actionsWrap);
    }

    card.appendChild(footer);
    els.matchesList.appendChild(card);
  }
}

function buildVerifiedCoordinationBox(match) {
  const box = createEl('div', 'verified-coordination-box');
  const vr = match.verificationResult || {};

  const contactsRow = createEl('div', 'handoff-contacts-grid');

  const finderCard = createEl('div', 'handoff-contact-card');
  finderCard.appendChild(createEl('span', 'pakka-section-label', 'Finder Contact (Unlocked)'));
  finderCard.appendChild(createEl('strong', '', vr.handoffContact || 'Verified Finder'));
  if (vr.handoffPhone) {
    finderCard.appendChild(createEl('span', 'pair-meta', `Phone: ${vr.handoffPhone}`));
  }
  contactsRow.appendChild(finderCard);

  const ownerCard = createEl('div', 'handoff-contact-card');
  ownerCard.appendChild(createEl('span', 'pakka-section-label', 'Owner Contact (Unlocked)'));
  ownerCard.appendChild(createEl('strong', '', vr.ownerContact || 'Verified Owner'));
  if (vr.ownerPhone) {
    ownerCard.appendChild(createEl('span', 'pair-meta', `Phone: ${vr.ownerPhone}`));
  }
  contactsRow.appendChild(ownerCard);
  box.appendChild(contactsRow);

  const meetup = match.meetupSpot;
  const meetupInfo = createEl('div', 'meetup-summary-row');
  if (meetup) {
    const coordStr = formatCoords(meetup.coordinates);
    const timeStr = meetup.scheduledTime ? ` • ${formatDateTime(meetup.scheduledTime)}` : '';
    const notesStr = meetup.notes ? ` — "${meetup.notes}"` : '';
    meetupInfo.appendChild(
      createEl(
        'p',
        'meetup-summary-text',
        `Meetup Spot: ${meetup.locationName}${coordStr ? ` (${coordStr})` : ''}${timeStr}${notesStr}`,
      ),
    );
  } else {
    meetupInfo.appendChild(
      createEl(
        'p',
        'meetup-summary-text',
        'Both location pins are unlocked. Choose a convenient campus meetup spot on the map for handover.',
      ),
    );
  }

  const actions = createEl('div', 'footer-actions-inline');
  const meetupBtn = createEl(
    'button',
    'btn btn-primary btn-small',
    meetup ? 'View Pins / Update Meetup Spot' : 'Pick Meetup Spot on Map',
  );
  meetupBtn.type = 'button';
  meetupBtn.addEventListener('click', (evt) => openMeetupModal(match, evt.currentTarget));
  actions.appendChild(meetupBtn);

  const linkCoords = meetup?.coordinates || vr.foundCoordinates || vr.lostCoordinates;
  if (linkCoords) {
    const osmAnchor = createEl('a', 'btn btn-secondary btn-small', 'Open in OpenStreetMap');
    osmAnchor.href = buildOsmLink(linkCoords);
    osmAnchor.target = '_blank';
    osmAnchor.rel = 'noopener noreferrer';
    actions.appendChild(osmAnchor);
  }
  meetupInfo.appendChild(actions);
  box.appendChild(meetupInfo);

  const handover = match.handover || {
    code: vr.handoverCode || vr.recoveryCode || 'Verified',
    status: 'awaiting_handover',
    ownerConfirmed: false,
    finderConfirmed: false,
  };
  const handoverBox = createEl('div', 'handover-panel');
  const handoverHeader = createEl('div', 'handover-header');
  handoverHeader.appendChild(
    createEl('strong', '', `Safe Handover Code: ${handover.code || vr.recoveryCode || 'Verified'}`),
  );
  if (handover.status === 'completed') {
    handoverHeader.appendChild(
      createEl('span', 'badge badge-recovered', 'Handover Completed (Both Confirmed)'),
    );
  } else {
    handoverHeader.appendChild(
      createEl(
        'span',
        'badge badge-info',
        `Owner: ${handover.ownerConfirmed ? 'Confirmed' : 'Pending'} • Finder: ${handover.finderConfirmed ? 'Confirmed' : 'Pending'}`,
      ),
    );
  }
  handoverBox.appendChild(handoverHeader);

  if (handover.status !== 'completed') {
    const controls = createEl('div', 'handover-controls');
    const codeInput = createEl('input');
    codeInput.type = 'text';
    codeInput.maxLength = 16;
    codeInput.value = handover.code || vr.recoveryCode || '';
    codeInput.placeholder = 'Enter handover code';
    codeInput.setAttribute('aria-label', 'Handover confirmation code');
    controls.appendChild(codeInput);

    const submitHandover = async (role, btnEl) => {
      const code = codeInput.value.trim();
      if (!code) {
        showToast('Handover Code Required', 'Enter the handover or recovery code.', 'warning');
        return;
      }
      const origLabel = btnEl.textContent;
      btnEl.disabled = true;
      btnEl.textContent = 'Confirming...';
      try {
        const res = await fetchJson(`/api/matches/${encodeURIComponent(match.id)}/handover`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ role, code }),
        });
        showToast(
          res.completed ? 'Handover Completed' : 'Confirmation Recorded',
          res.completed
            ? 'Both parties confirmed physical handover cleanly!'
            : `${role === 'owner' ? 'Owner' : 'Finder'} confirmation saved. Awaiting second party.`,
          'success',
        );
        await loadAllData();
      } catch (err) {
        showToast('Handover Error', err.message, 'error');
      } finally {
        btnEl.disabled = false;
        btnEl.textContent = origLabel;
      }
    };

    if (!handover.ownerConfirmed) {
      const ownerBtn = createEl('button', 'btn btn-secondary btn-small', 'Confirm as Owner');
      ownerBtn.type = 'button';
      ownerBtn.addEventListener('click', (evt) => submitHandover('owner', evt.currentTarget));
      controls.appendChild(ownerBtn);
    }
    if (!handover.finderConfirmed) {
      const finderBtn = createEl('button', 'btn btn-secondary btn-small', 'Confirm as Finder');
      finderBtn.type = 'button';
      finderBtn.addEventListener('click', (evt) => submitHandover('finder', evt.currentTarget));
      controls.appendChild(finderBtn);
    }
    handoverBox.appendChild(controls);
  }
  box.appendChild(handoverBox);

  return box;
}

function buildPairBox(label, item, badgeClass) {
  const box = createEl('div', 'pair-box');
  if (!item) {
    box.appendChild(createEl('p', 'pair-meta', `${label}: Item unavailable`));
    return box;
  }
  const top = createEl('div', 'pair-box-top');
  top.appendChild(createEl('span', `badge ${badgeClass}`, label));
  if (item.isUrgentEssential) {
    top.appendChild(createEl('span', 'badge badge-urgent', 'Urgent Essential'));
  }
  if (item.flagged) {
    top.appendChild(createEl('span', 'badge badge-flagged', 'Flagged'));
  }
  const images = getItemImages(item);
  if (images.length > 0) {
    top.appendChild(createEl('span', 'badge', `${images.length} photo${images.length === 1 ? '' : 's'}`));
  }
  box.appendChild(top);
  box.appendChild(createEl('h3', '', item.title));
  if (images.length > 0) {
    const thumb = createEl('img', 'pair-thumb');
    thumb.src = images[0];
    thumb.alt = `Photo of ${item.title}`;
    box.appendChild(thumb);
  }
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
    if (item.isUrgentEssential) {
      top.appendChild(createEl('span', 'badge badge-urgent', 'Urgent Essential'));
    }
    if (item.flagged) {
      top.appendChild(createEl('span', 'badge badge-flagged', 'Flagged'));
    }
    card.appendChild(top);

    const images = getItemImages(item);
    if (images.length > 0) {
      const thumbWrap = createEl('div', 'item-thumb-wrap');
      const img = createEl('img', 'item-thumb');
      img.src = images[0];
      img.alt = `Uploaded photo of ${item.title}`;
      thumbWrap.appendChild(img);
      if (images.length > 1) {
        const countBadge = createEl('span', 'photo-stack-badge', `${images.length} photos`);
        thumbWrap.appendChild(countBadge);
      }
      card.appendChild(thumbWrap);
    }

    const itemFlagBanner = buildFlagWarningBanner(item, 'Flagged Report');
    if (itemFlagBanner) {
      card.appendChild(itemFlagBanner);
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
    const coordsText = formatCoords(item.coordinates);
    if (coordsText) {
      card.appendChild(
        createEl('p', 'item-meta', `Map Pin: ${coordsText}`),
      );
    }
    const contactText = item.maskedPhone
      ? `Contact: ${item.maskedContact} • ${item.maskedPhone}`
      : `Contact: ${item.maskedContact}`;
    card.appendChild(createEl('p', 'item-meta', contactText));

    const itemActions = createEl('div', 'footer-actions-inline item-card-actions');
    if (item.status !== 'recovered') {
      const editCardBtn = createEl('button', 'btn btn-secondary btn-small', 'Edit Report');
      editCardBtn.type = 'button';
      editCardBtn.addEventListener('click', (evt) => openEditModal(item, evt.currentTarget));
      itemActions.appendChild(editCardBtn);
    }
    const itemMatches = getMatchesForItem(item.id);
    const compareBtn = createEl(
      'a',
      'btn btn-secondary btn-small item-compare-link',
      itemMatches.length > 0
        ? `Compare ${itemMatches.length} Match${itemMatches.length === 1 ? '' : 'es'} Side-by-Side →`
        : `Inspect in ${item.type === 'lost' ? 'Lost' : 'Found'} Page →`,
    );
    compareBtn.href = buildRoutePath(item.type, item.id);
    compareBtn.dataset.navRoute = item.type;
    compareBtn.dataset.navItemId = item.id;
    itemActions.appendChild(compareBtn);
    card.appendChild(itemActions);

    els.itemsList.appendChild(card);
  }
}

function renderNotifications() {
  els.notificationsList.replaceChildren();
  if (els.navNotifCount) {
    els.navNotifCount.textContent = String(state.notifications.length);
  }

  if (state.notifications.length === 0) {
    const empty = createEl('li', 'empty-state', 'No recovery notifications yet.');
    els.notificationsList.appendChild(empty);
    return;
  }

  for (const note of state.notifications) {
    const typeClass =
      note.type === 'recovery_approved'
        ? 'approved'
        : note.type === 'fraud_warning' || note.type === 'verification_failed'
          ? 'warning'
          : '';
    const li = createEl('li', `notification-item ${typeClass}`);
    li.appendChild(createEl('p', 'notification-title', note.title));
    li.appendChild(createEl('p', 'notification-msg', note.message));
    const deliveryMode =
      note.emailMode === 'smtp-live' || note.emailMode === 'smtp'
        ? 'SMTP live email'
        : 'Outbox / Console fallback (no SMTP configured)';
    const emailTag = note.emailStatus ? ` • Email: ${note.emailStatus} (${deliveryMode})` : '';
    li.appendChild(
      createEl(
        'p',
        'item-meta',
        `Recipient: ${note.recipientEmail} • ${formatDateTime(note.createdAt)}${emailTag}`,
      ),
    );
    els.notificationsList.appendChild(li);
  }
}

function setReportCoordinates(coords, { suggestLandmark = false } = {}) {
  if (!coords || !Number.isFinite(coords.latitude) || !Number.isFinite(coords.longitude)) {
    els.itemLatitudeInput.value = '';
    els.itemLongitudeInput.value = '';
    state.reportMap?.setPins([]);
    els.reportMapStatus.textContent =
      'Click anywhere on the map or pick a campus landmark preset to drop a pin.';
    return;
  }

  const lat = Math.round(coords.latitude * 1000000) / 1000000;
  const lon = Math.round(coords.longitude * 1000000) / 1000000;
  els.itemLatitudeInput.value = String(lat);
  els.itemLongitudeInput.value = String(lon);

  const nearest = findNearestLandmark(lat, lon);
  if (suggestLandmark && nearest && !els.itemLocationInput.value.trim()) {
    els.itemLocationInput.value = nearest.name;
  }

  state.reportMap?.setCenter({ latitude: lat, longitude: lon });
  state.reportMap?.setPins([
    {
      latitude: lat,
      longitude: lon,
      code: 'P',
      label: els.itemLocationInput.value.trim() || nearest?.short || 'Pinned Spot',
      variant: 'meetup',
    },
  ]);

  els.reportMapStatus.textContent = `Pinned location: ${lat.toFixed(5)}, ${lon.toFixed(5)}${nearest ? ` (near ${nearest.name})` : ''}`;
}

function initReportMap() {
  if (!els.reportMapContainer) return;

  els.reportLandmarkChips.replaceChildren();
  for (const lm of CAMPUS_LANDMARKS) {
    const chip = createEl('button', 'chip chip-btn', lm.short);
    chip.type = 'button';
    chip.addEventListener('click', () => {
      els.itemLocationInput.value = lm.name;
      setReportCoordinates({ latitude: lm.latitude, longitude: lm.longitude });
    });
    els.reportLandmarkChips.appendChild(chip);
  }

  state.reportMap = createInteractiveMapCanvas(els.reportMapContainer, {
    center: DEFAULT_CAMPUS_CENTER,
    defaultCenter: DEFAULT_CAMPUS_CENTER,
    zoom: 16,
    onMapClick: (coords) => {
      setReportCoordinates(coords, { suggestLandmark: true });
    },
  });

  const syncFromInputs = () => {
    const lat = Number.parseFloat(els.itemLatitudeInput.value);
    const lon = Number.parseFloat(els.itemLongitudeInput.value);
    if (
      Number.isFinite(lat) &&
      Number.isFinite(lon) &&
      lat >= -90 &&
      lat <= 90 &&
      lon >= -180 &&
      lon <= 180
    ) {
      setReportCoordinates({ latitude: lat, longitude: lon });
    }
  };

  els.itemLatitudeInput.addEventListener('change', syncFromInputs);
  els.itemLongitudeInput.addEventListener('change', syncFromInputs);

  els.clearPinBtn.addEventListener('click', () => {
    setReportCoordinates(null);
  });

  els.useGpsBtn.addEventListener('click', () => {
    if (!navigator.geolocation) {
      els.reportMapStatus.textContent =
        'Browser geolocation is unavailable. Click the map or enter coordinates manually.';
      return;
    }
    els.useGpsBtn.disabled = true;
    els.useGpsBtn.textContent = 'Locating...';
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setReportCoordinates(
          {
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude,
          },
          { suggestLandmark: true },
        );
        els.useGpsBtn.disabled = false;
        els.useGpsBtn.textContent = 'Use My GPS';
      },
      () => {
        els.reportMapStatus.textContent =
          'Could not access GPS permission. Click the map or pick a campus landmark preset.';
        els.useGpsBtn.disabled = false;
        els.useGpsBtn.textContent = 'Use My GPS';
      },
      { enableHighAccuracy: true, timeout: 6000 },
    );
  });
}

function renderHandoffContacts(container, vr) {
  container.replaceChildren();
  const finderCard = createEl('div', 'handoff-contact-card');
  finderCard.appendChild(createEl('span', 'pakka-section-label', 'Finder Contact (Unlocked)'));
  finderCard.appendChild(createEl('strong', '', vr.handoffContact || 'Verified Finder'));
  if (vr.handoffPhone) {
    finderCard.appendChild(createEl('span', 'pair-meta', `Phone: ${vr.handoffPhone}`));
  }
  if (vr.pickupLocation) {
    finderCard.appendChild(createEl('span', 'pair-meta', `Exact Found Spot: ${vr.pickupLocation}`));
  }
  if (vr.finderMaskedId) {
    finderCard.appendChild(createEl('span', 'pair-meta', `ID: ${vr.finderMaskedId}`));
  }
  container.appendChild(finderCard);

  const ownerCard = createEl('div', 'handoff-contact-card');
  ownerCard.appendChild(createEl('span', 'pakka-section-label', 'Owner Contact (Unlocked)'));
  ownerCard.appendChild(createEl('strong', '', vr.ownerContact || 'Verified Owner'));
  if (vr.ownerPhone) {
    ownerCard.appendChild(createEl('span', 'pair-meta', `Phone: ${vr.ownerPhone}`));
  }
  if (vr.ownerLocation) {
    ownerCard.appendChild(createEl('span', 'pair-meta', `Exact Lost Spot: ${vr.ownerLocation}`));
  }
  if (vr.claimantMaskedId) {
    ownerCard.appendChild(createEl('span', 'pair-meta', `Verified ID: ${vr.claimantMaskedId}`));
  }
  if (vr.recoveryCode) {
    ownerCard.appendChild(createEl('span', 'pair-meta', `Recovery Code: ${vr.recoveryCode}`));
  }
  container.appendChild(ownerCard);
}

function openVerifyModal(match, triggerEl) {
  state.activeMatchId = match.id;
  state.lastFocusedTrigger = triggerEl || null;

  els.verifyModalSubtitle.textContent = `${match.confidenceScore}% Match — Answer 3 verification questions to prove ownership.`;
  const flagSuffix = match.flagged || match.suspiciousClaimant
    ? ` Caution: ${(match.flagReasons || ['Flagged activity detected']).join('; ')}. Failed attempts: ${match.failedAttempts || 0}.`
    : '';
  els.verifyContext.textContent = `Claiming Found Item: "${match.foundItem?.title || 'Found Item'}" (matched against Lost report "${match.lostItem?.title || 'Lost Item'}").${flagSuffix} Contact details stay hidden until verified.`;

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
  if (els.verifyIdInput) els.verifyIdInput.value = '';
  els.verifyHandoffPanel.hidden = true;
  els.verifyHandoffPanel.replaceChildren();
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

function getMeetupPinsForMatch(match, meetupCoords) {
  const pins = [];
  const lostCoords = match.lostItem?.coordinates || match.verificationResult?.lostCoordinates;
  const foundCoords = match.foundItem?.coordinates || match.verificationResult?.foundCoordinates;

  if (lostCoords) {
    pins.push({
      latitude: lostCoords.latitude,
      longitude: lostCoords.longitude,
      code: 'L',
      label: `Lost: ${match.lostItem?.location || 'Lost Spot'}`,
      variant: 'lost',
    });
  }
  if (foundCoords) {
    pins.push({
      latitude: foundCoords.latitude,
      longitude: foundCoords.longitude,
      code: 'F',
      label: `Found: ${match.foundItem?.location || 'Found Spot'}`,
      variant: 'found',
    });
  }
  if (meetupCoords && Number.isFinite(meetupCoords.latitude) && Number.isFinite(meetupCoords.longitude)) {
    pins.push({
      latitude: meetupCoords.latitude,
      longitude: meetupCoords.longitude,
      code: 'M',
      label: els.meetupLocationName.value.trim() || 'Meetup Spot',
      variant: 'meetup',
    });
  }
  return pins;
}

function updateMeetupPinOnMap(match, coords) {
  const validCoords =
    coords && Number.isFinite(coords.latitude) && Number.isFinite(coords.longitude)
      ? {
          latitude: Math.round(coords.latitude * 1000000) / 1000000,
          longitude: Math.round(coords.longitude * 1000000) / 1000000,
        }
      : null;

  if (validCoords) {
    els.meetupLatitude.value = String(validCoords.latitude);
    els.meetupLongitude.value = String(validCoords.longitude);
    els.meetupOsmLink.href = buildOsmLink(validCoords);
  } else {
    els.meetupOsmLink.href = buildOsmLink(
      match.foundItem?.coordinates || match.lostItem?.coordinates || DEFAULT_CAMPUS_CENTER,
    );
  }

  const pins = getMeetupPinsForMatch(match, validCoords);
  state.meetupMap?.setPins(pins, { recenter: false });
}

function openMeetupModal(match, triggerEl) {
  state.activeMeetupMatchId = match.id;
  state.lastFocusedTrigger = triggerEl || null;
  hideBanner(els.meetupFeedback);

  const vr = match.verificationResult || {};
  els.meetupModalSubtitle.textContent = `${match.foundItem?.title || 'Verified Item'} • Recovery Code ${vr.recoveryCode || 'Verified'}`;
  renderHandoffContacts(els.meetupContactsBox, vr);

  const lostCoords = match.lostItem?.coordinates || vr.lostCoordinates || null;
  const foundCoords = match.foundItem?.coordinates || vr.foundCoordinates || null;
  const existingMeetup = match.meetupSpot || null;

  const initialCoords =
    existingMeetup?.coordinates ||
    (lostCoords && foundCoords
      ? {
          latitude: (lostCoords.latitude + foundCoords.latitude) / 2,
          longitude: (lostCoords.longitude + foundCoords.longitude) / 2,
        }
      : foundCoords || lostCoords || CAMPUS_LANDMARKS[5]);

  els.meetupLocationName.value =
    existingMeetup?.locationName ||
    match.foundItem?.location ||
    CAMPUS_LANDMARKS[5].name;
  els.meetupNotes.value = existingMeetup?.notes || '';

  if (existingMeetup?.scheduledTime) {
    const dt = new Date(existingMeetup.scheduledTime);
    if (!Number.isNaN(dt.getTime())) {
      const offsetMs = dt.getTimezoneOffset() * 60000;
      els.meetupTime.value = new Date(dt.getTime() - offsetMs).toISOString().slice(0, 16);
    }
  } else {
    els.meetupTime.value = '';
  }

  els.meetupPresetsRow.replaceChildren();
  if (lostCoords && foundCoords) {
    const midBtn = createEl('button', 'chip chip-btn', 'Midpoint Between Pins');
    midBtn.type = 'button';
    midBtn.addEventListener('click', () => {
      const mid = {
        latitude: (lostCoords.latitude + foundCoords.latitude) / 2,
        longitude: (lostCoords.longitude + foundCoords.longitude) / 2,
      };
      const nearest = findNearestLandmark(mid.latitude, mid.longitude);
      els.meetupLocationName.value = nearest
        ? `Near ${nearest.name} (Midpoint)`
        : 'Campus Midpoint Meetup';
      updateMeetupPinOnMap(match, mid);
    });
    els.meetupPresetsRow.appendChild(midBtn);
  }

  for (const lm of CAMPUS_LANDMARKS) {
    const btn = createEl('button', 'chip chip-btn', lm.short);
    btn.type = 'button';
    btn.addEventListener('click', () => {
      els.meetupLocationName.value = lm.name;
      updateMeetupPinOnMap(match, { latitude: lm.latitude, longitude: lm.longitude });
    });
    els.meetupPresetsRow.appendChild(btn);
  }

  els.meetupModal.hidden = false;

  const initialPins = getMeetupPinsForMatch(match, initialCoords);
  state.meetupMap = createInteractiveMapCanvas(els.meetupMapContainer, {
    center: initialCoords,
    defaultCenter: initialCoords,
    zoom: 16,
    pins: initialPins,
    connectLine: true,
    ariaLabel: 'Verified match pins and meetup spot map',
    onMapClick: (coords) => {
      const nearest = findNearestLandmark(coords.latitude, coords.longitude);
      if (nearest) {
        els.meetupLocationName.value = `Near ${nearest.name}`;
      }
      updateMeetupPinOnMap(match, coords);
    },
  });

  updateMeetupPinOnMap(match, initialCoords);
  requestAnimationFrame(() => state.meetupMap?.render());
  els.meetupLocationName.focus();
}

function closeMeetupModal() {
  els.meetupModal.hidden = true;
  state.activeMeetupMatchId = null;
  if (state.lastFocusedTrigger && typeof state.lastFocusedTrigger.focus === 'function') {
    state.lastFocusedTrigger.focus();
  }
}

// Client-side SPA route delegation for links and stat buttons
document.addEventListener('click', (event) => {
  const trigger = event.target.closest('[data-nav-route]');
  if (!trigger) return;

  if (
    trigger.tagName === 'A' &&
    (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0)
  ) {
    return;
  }

  event.preventDefault();
  const route = trigger.dataset.navRoute;
  const itemId = trigger.dataset.navItemId || null;
  navigateTo(route, { itemId });
});

window.addEventListener('popstate', () => {
  const parsed = parseLocationRoute();
  state.currentRoute = parsed.route;
  if (parsed.route === 'lost' && parsed.itemId) {
    state.selectedLostId = parsed.itemId;
  } else if (parsed.route === 'found' && parsed.itemId) {
    state.selectedFoundId = parsed.itemId;
  }
  applyRouteView();
});

els.btnReportLost.addEventListener('click', () => {
  navigateTo('report', { reportType: 'lost' });
});

els.btnReportFound.addEventListener('click', () => {
  navigateTo('report', { reportType: 'found' });
});

function bindDedicatedFilters(itemType, searchEl, categoryEl, statusEl, urgentEl) {
  searchEl.addEventListener('input', () => {
    state.itemFilterState[itemType].search = searchEl.value;
    renderDedicatedView(itemType);
  });
  categoryEl.addEventListener('change', () => {
    state.itemFilterState[itemType].category = categoryEl.value;
    renderDedicatedView(itemType);
  });
  statusEl.addEventListener('change', () => {
    state.itemFilterState[itemType].status = statusEl.value;
    renderDedicatedView(itemType);
  });
  urgentEl?.addEventListener('change', () => {
    state.itemFilterState[itemType].urgentOnly = Boolean(urgentEl.checked);
    renderDedicatedView(itemType);
  });
}

bindDedicatedFilters(
  'lost',
  els.lostSearch,
  els.lostFilterCategory,
  els.lostFilterStatus,
  els.lostFilterUrgent,
);
bindDedicatedFilters(
  'found',
  els.foundSearch,
  els.foundFilterCategory,
  els.foundFilterStatus,
  els.foundFilterUrgent,
);

const MAX_SELECTED_PHOTOS = 3;

function stopCameraStream() {
  if (state.cameraStream) {
    for (const track of state.cameraStream.getTracks()) {
      track.stop();
    }
    state.cameraStream = null;
  }
  if (els.cameraVideo) {
    els.cameraVideo.srcObject = null;
  }
  if (els.cameraPanel) {
    els.cameraPanel.hidden = true;
  }
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read photo preview'));
    reader.readAsDataURL(file);
  });
}

function renderPhotoPreviews() {
  const count = state.selectedPhotos.length;
  if (els.photoCountLabel) {
    els.photoCountLabel.textContent = `${count} / ${MAX_SELECTED_PHOTOS} photos`;
  }
  if (els.retakePhotoBtn) {
    els.retakePhotoBtn.hidden = !state.selectedPhotos.some((p) => p.source === 'camera');
  }
  if (!els.imagePreviewWrap || !els.photoPreviewGrid) return;

  els.photoPreviewGrid.replaceChildren();
  if (count === 0) {
    els.imagePreviewWrap.hidden = true;
    return;
  }

  els.imagePreviewWrap.hidden = false;
  state.selectedPhotos.forEach((entry, index) => {
    const card = createEl('div', 'photo-thumb-card');
    const img = createEl('img', 'photo-thumb-img');
    img.src = entry.dataUrl;
    img.alt = `Selected photo ${index + 1}`;
    card.appendChild(img);

    const meta = createEl('div', 'photo-thumb-meta');
    meta.appendChild(
      createEl(
        'span',
        'photo-thumb-label',
        index === 0 ? 'Primary Photo' : `Photo ${index + 1}`,
      ),
    );
    card.appendChild(meta);

    const actions = createEl('div', 'photo-thumb-actions');
    if (index > 0) {
      const promoteBtn = createEl('button', 'btn btn-secondary btn-xs', 'Make Primary');
      promoteBtn.type = 'button';
      promoteBtn.addEventListener('click', () => {
        const [moved] = state.selectedPhotos.splice(index, 1);
        state.selectedPhotos.unshift(moved);
        renderPhotoPreviews();
      });
      actions.appendChild(promoteBtn);
    }

    const removeBtn = createEl('button', 'btn btn-secondary btn-xs', 'Remove');
    removeBtn.type = 'button';
    removeBtn.setAttribute('aria-label', `Remove photo ${index + 1}`);
    removeBtn.addEventListener('click', () => {
      state.selectedPhotos.splice(index, 1);
      renderPhotoPreviews();
    });
    actions.appendChild(removeBtn);
    card.appendChild(actions);

    els.photoPreviewGrid.appendChild(card);
  });
}

async function addPhotoEntry(file, source, previewDataUrl = null) {
  if (!file) return false;
  if (state.selectedPhotos.length >= MAX_SELECTED_PHOTOS) {
    showToast(
      'Photo limit reached',
      `Up to ${MAX_SELECTED_PHOTOS} photos can be attached per report.`,
      'warning',
    );
    return false;
  }
  const dataUrl = previewDataUrl || (await readFileAsDataUrl(file));
  state.selectedPhotos.push({ file, dataUrl, source });
  renderPhotoPreviews();
  return true;
}

els.imageInput.addEventListener('change', async () => {
  const files = Array.from(els.imageInput.files || []);
  if (files.length === 0) return;

  stopCameraStream();
  let added = 0;
  for (const file of files) {
    if (state.selectedPhotos.length >= MAX_SELECTED_PHOTOS) {
      showToast(
        'Photo limit (3)',
        `Only the first ${MAX_SELECTED_PHOTOS} photos were kept.`,
        'warning',
      );
      break;
    }
    try {
      await addPhotoEntry(file, 'upload');
      added += 1;
    } catch {
      // ignore unreadable image preview
    }
  }
  els.imageInput.value = '';
  if (added > 0) {
    showToast(
      'Photo Attached',
      `${state.selectedPhotos.length} / ${MAX_SELECTED_PHOTOS} optional photo(s) ready.`,
      'info',
    );
  }
});

els.openCameraBtn?.addEventListener('click', async () => {
  if (state.selectedPhotos.length >= MAX_SELECTED_PHOTOS) {
    showToast(
      'Maximum Photos Attached',
      `Remove a photo before snapping another (limit ${MAX_SELECTED_PHOTOS}).`,
      'warning',
    );
    return;
  }
  if (!navigator.mediaDevices?.getUserMedia) {
    els.cameraPanel.hidden = false;
    els.cameraStatus.textContent =
      'Live camera is unavailable in this browser/context. Please upload JPEG or PNG files instead (or submit without photos).';
    return;
  }

  els.cameraPanel.hidden = false;
  els.cameraStatus.textContent = 'Starting camera...';
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'environment' },
      audio: false,
    });
    state.cameraStream = stream;
    els.cameraVideo.srcObject = stream;
    els.cameraStatus.textContent = `Camera ready (${state.selectedPhotos.length}/${MAX_SELECTED_PHOTOS} photos). Click "Snap Photo" to capture.`;
  } catch {
    els.cameraStatus.textContent =
      'Camera permission denied or no camera detected. You can upload JPEG/PNG files instead or submit with 0 photos.';
  }
});

async function optimizeImageForUpload(file) {
  const MAX_DIRECT_BYTES = 900 * 1024;
  const isAllowedMime =
    file?.type === 'image/jpeg' || file?.type === 'image/png';
  if (!file || (isAllowedMime && file.size <= MAX_DIRECT_BYTES)) {
    return file;
  }

  return new Promise((resolve) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      const maxDim = 1280;
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      canvas.toBlob(
        (blob) => {
          if (!blob) {
            resolve(file);
            return;
          }
          const baseName = (file.name || 'photo').replace(/\.[a-z0-9]+$/i, '');
          resolve(new File([blob], `${baseName}.jpg`, { type: 'image/jpeg' }));
        },
        'image/jpeg',
        0.84,
      );
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(file);
    };
    img.src = objectUrl;
  });
}

els.snapPhotoBtn?.addEventListener('click', () => {
  if (!state.cameraStream || !els.cameraVideo.videoWidth) {
    els.cameraStatus.textContent = 'Camera feed not ready yet. Please wait or upload an image file.';
    return;
  }
  if (state.selectedPhotos.length >= MAX_SELECTED_PHOTOS) {
    els.cameraStatus.textContent = `Maximum ${MAX_SELECTED_PHOTOS} photos attached. Close camera or remove one to retake.`;
    return;
  }

  const maxDim = 1280;
  const scale = Math.min(
    1,
    maxDim / Math.max(els.cameraVideo.videoWidth, els.cameraVideo.videoHeight),
  );
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(els.cameraVideo.videoWidth * scale));
  canvas.height = Math.max(1, Math.round(els.cameraVideo.videoHeight * scale));
  const ctx = canvas.getContext('2d');
  ctx.drawImage(els.cameraVideo, 0, 0, canvas.width, canvas.height);

  canvas.toBlob(
    async (blob) => {
      if (!blob) {
        els.cameraStatus.textContent = 'Could not capture photo. Please try again or upload a file.';
        return;
      }
      const nextIndex = state.selectedPhotos.length + 1;
      const capturedFile = new File([blob], `camera_capture_item_${nextIndex}.jpg`, {
        type: 'image/jpeg',
      });
      await addPhotoEntry(capturedFile, 'camera', canvas.toDataURL('image/jpeg', 0.85));
      els.imageInput.value = '';
      if (state.selectedPhotos.length >= MAX_SELECTED_PHOTOS) {
        els.cameraStatus.textContent = `Captured ${MAX_SELECTED_PHOTOS}/${MAX_SELECTED_PHOTOS} photos.`;
        stopCameraStream();
      } else {
        els.cameraStatus.textContent = `Captured photo ${state.selectedPhotos.length}/${MAX_SELECTED_PHOTOS}. Snap another angle or click "Close Camera".`;
      }
    },
    'image/jpeg',
    0.85,
  );
});

els.retakePhotoBtn?.addEventListener('click', () => {
  for (let i = state.selectedPhotos.length - 1; i >= 0; i -= 1) {
    if (state.selectedPhotos[i].source === 'camera') {
      state.selectedPhotos.splice(i, 1);
      renderPhotoPreviews();
      if (els.cameraStatus) {
        els.cameraStatus.textContent = `Removed last shot (${state.selectedPhotos.length}/${MAX_SELECTED_PHOTOS}). Click "Snap Photo" to retake.`;
      }
      return;
    }
  }
});

els.stopCameraBtn?.addEventListener('click', stopCameraStream);

els.clearImageBtn.addEventListener('click', () => {
  els.imageInput.value = '';
  state.selectedPhotos = [];
  renderPhotoPreviews();
  stopCameraStream();
});

els.reportForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  hideBanner(els.formFeedback);

  const phoneValue = els.itemPhoneInput.value.trim();
  const phoneDigits = phoneValue.replace(/\D/g, '');
  if (!phoneValue || !/^\+?[0-9\s\-()]+$/.test(phoneValue) || phoneDigits.length < 7 || phoneDigits.length > 15) {
    showBanner(
      els.formFeedback,
      'Please enter a valid phone number (7 to 15 digits). It stays masked until verification.',
      'error',
    );
    els.itemPhoneInput.focus();
    return;
  }

  const formData = new FormData(els.reportForm);
  formData.delete('image');
  formData.delete('images');
  for (const entry of state.selectedPhotos.slice(0, MAX_SELECTED_PHOTOS)) {
    const optimized = await optimizeImageForUpload(entry.file);
    formData.append('images', optimized);
  }
  const rawTimestamp = formData.get('timestamp');
  if (typeof rawTimestamp === 'string' && rawTimestamp) {
    const iso = new Date(rawTimestamp).toISOString();
    formData.set('timestamp', iso);
  }

  els.submitItemBtn.disabled = true;
  els.submitItemBtn.textContent = 'Submitting & Checking Matches...';

  try {
    const result = await fetchJson('/api/items', {
      method: 'POST',
      body: formData,
    });

    const matchCount = result.matchesFound?.length || 0;
    const newItem = result.item;
    if (newItem?.id && result.editToken) {
      saveEditTokenForItem(newItem.id, result.editToken);
    }
    if (newItem?.type === 'lost') {
      state.selectedLostId = newItem.id;
    } else if (newItem?.type === 'found') {
      state.selectedFoundId = newItem.id;
    }

    els.formFeedback.replaceChildren();
    els.formFeedback.className = newItem?.flagged ? 'feedback-banner error' : 'feedback-banner success';
    const emailCount = result.emailAlerts?.length || 1;
    const flagSummary = newItem?.flagged
      ? ` ⚠ Flagged notice: ${(newItem.flagReasons || []).join(' • ')}`
      : '';
    els.formFeedback.appendChild(
      document.createTextNode(
        `${result.message} — ${matchCount} potential match${matchCount === 1 ? '' : 'es'} detected. Email alerts (${result.emailMode || 'mock-console'}): ${emailCount} ${result.emailStatus || 'sent'}.${flagSummary} `,
      ),
    );
    if (newItem?.id && (newItem.type === 'lost' || newItem.type === 'found')) {
      const viewLink = createEl(
        'a',
        'feedback-inline-link',
        `Inspect in ${newItem.type === 'lost' ? 'Lost' : 'Found'} Side-by-Side View →`,
      );
      viewLink.href = buildRoutePath(newItem.type, newItem.id);
      viewLink.dataset.navRoute = newItem.type;
      viewLink.dataset.navItemId = newItem.id;
      els.formFeedback.appendChild(viewLink);
    }
    els.formFeedback.hidden = false;

    if (newItem?.flagged) {
      showToast(
        'Integrity Warning',
        (newItem.flagReasons || ['Suspicious report pattern flagged.'])[0],
        'warning',
      );
    } else {
      showToast(
        'Report Submitted',
        `${matchCount} potential match${matchCount === 1 ? '' : 'es'} found • Email alert: ${result.emailStatus || 'sent'}.`,
        'success',
      );
    }
    if (matchCount > 0) {
      showToast(
        'Match Found',
        `${matchCount} side-by-side match${matchCount === 1 ? '' : 'es'} ready for ownership verification.`,
        'info',
      );
    }

    els.reportForm.reset();
    setDefaultTimestamp();
    setReportCoordinates(null);
    state.selectedPhotos = [];
    renderPhotoPreviews();
    stopCameraStream();

    await loadAllData();
  } catch (err) {
    showBanner(els.formFeedback, err.message, 'error');
    showToast('Submission Error', err.message, 'error');
  } finally {
    els.submitItemBtn.disabled = false;
    els.submitItemBtn.textContent = 'Submit Lost / Found Report';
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
    const verificationId = els.verifyIdInput?.value.trim() || '';
    const verifyPayload = verificationId
      ? { answers, verificationId }
      : { answers };
    const response = await fetchJson(
      `/api/matches/${encodeURIComponent(state.activeMatchId)}/verify`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(verifyPayload),
      },
    );

    if (response.approved) {
      showBanner(
        els.verifyResultBanner,
        `APPROVED (${response.evaluation.score}%): ${response.evaluation.reasoning} Recovery Code: ${response.evaluation.recoveryCode}. Email alerts (${response.emailMode || 'mock-console'}): ${response.emailStatus || 'dispatched'}.`,
        'success',
      );
      els.verifyHandoffPanel.replaceChildren();
      const grid = createEl('div', 'handoff-contacts-grid');
      renderHandoffContacts(grid, response.evaluation);
      els.verifyHandoffPanel.appendChild(grid);

      const meetupCta = createEl(
        'button',
        'btn btn-primary btn-small',
        'View Pins & Choose Meetup Spot on Map →',
      );
      meetupCta.type = 'button';
      meetupCta.addEventListener('click', () => {
        const verifiedMatch = response.match;
        closeVerifyModal();
        if (verifiedMatch) {
          openMeetupModal(verifiedMatch, null);
        }
      });
      els.verifyHandoffPanel.appendChild(meetupCta);
      els.verifyHandoffPanel.hidden = false;
      showToast(
        'Ownership Verified',
        `Recovery Code: ${response.evaluation.recoveryCode}. Contacts & meetup map unlocked!`,
        'success',
      );
    } else {
      showBanner(
        els.verifyResultBanner,
        `REJECTED (${response.evaluation.score}%): ${response.evaluation.reasoning}`,
        'error',
      );
      showToast(
        'Verification Not Approved',
        `Score ${response.evaluation.score}% — please review your details carefully.`,
        'warning',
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

els.meetupForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!state.activeMeetupMatchId) return;

  hideBanner(els.meetupFeedback);
  const locationName = els.meetupLocationName.value.trim();
  if (locationName.length < 2) {
    showBanner(els.meetupFeedback, 'Please enter a meetup spot or landmark name.', 'error');
    els.meetupLocationName.focus();
    return;
  }

  const latVal = els.meetupLatitude.value.trim();
  const lonVal = els.meetupLongitude.value.trim();
  const rawTime = els.meetupTime.value;
  const scheduledTime = rawTime ? new Date(rawTime).toISOString() : '';

  els.saveMeetupBtn.disabled = true;
  els.saveMeetupBtn.textContent = 'Saving Meetup Spot...';

  try {
    const res = await fetchJson(
      `/api/matches/${encodeURIComponent(state.activeMeetupMatchId)}/meetup`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          locationName,
          latitude: latVal || undefined,
          longitude: lonVal || undefined,
          scheduledTime: scheduledTime || undefined,
          notes: els.meetupNotes.value.trim(),
        }),
      },
    );

    showBanner(
      els.meetupFeedback,
      `Meetup spot confirmed at "${res.meetupSpot.locationName}". Both parties notified!`,
      'success',
    );
    showToast(
      'Meetup Confirmed',
      `Safe meetup at "${res.meetupSpot.locationName}" (${res.emailStatus || 'sent'}).`,
      'success',
    );
    await loadAllData();
  } catch (err) {
    showBanner(els.meetupFeedback, err.message, 'error');
  } finally {
    els.saveMeetupBtn.disabled = false;
    els.saveMeetupBtn.textContent = 'Confirm Meetup Spot';
  }
});

const syncMeetupCoordsFromInputs = () => {
  if (!state.activeMeetupMatchId) return;
  const match = state.matches.find((m) => m.id === state.activeMeetupMatchId);
  if (!match) return;
  const lat = Number.parseFloat(els.meetupLatitude.value);
  const lon = Number.parseFloat(els.meetupLongitude.value);
  if (
    Number.isFinite(lat) &&
    Number.isFinite(lon) &&
    lat >= -90 &&
    lat <= 90 &&
    lon >= -180 &&
    lon <= 180
  ) {
    updateMeetupPinOnMap(match, { latitude: lat, longitude: lon });
  }
};

els.meetupLatitude.addEventListener('change', syncMeetupCoordsFromInputs);
els.meetupLongitude.addEventListener('change', syncMeetupCoordsFromInputs);

els.closeModalBtn.addEventListener('click', closeVerifyModal);
els.cancelVerifyBtn.addEventListener('click', closeVerifyModal);
els.verifyModal.addEventListener('click', (event) => {
  if (event.target === els.verifyModal) {
    closeVerifyModal();
  }
});

els.closeMeetupBtn.addEventListener('click', closeMeetupModal);
els.cancelMeetupBtn.addEventListener('click', closeMeetupModal);
els.meetupModal.addEventListener('click', (event) => {
  if (event.target === els.meetupModal) {
    closeMeetupModal();
  }
});

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    if (els.editItemModal && !els.editItemModal.hidden) {
      closeEditModal();
    } else if (!els.meetupModal.hidden) {
      closeMeetupModal();
    } else if (!els.verifyModal.hidden) {
      closeVerifyModal();
    }
  }
});

function toLocalDateTimeValue(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const offsetMs = date.getTimezoneOffset() * 60000;
  return new Date(date.getTime() - offsetMs).toISOString().slice(0, 16);
}

function renderEditPhotoGrid() {
  if (!els.editPhotoPreviewGrid) return;
  if (els.editPhotoCountLabel) {
    els.editPhotoCountLabel.textContent = `${state.editPhotos.length} / ${MAX_SELECTED_PHOTOS} photos`;
  }
  els.editPhotoPreviewGrid.replaceChildren();

  state.editPhotos.forEach((entry, index) => {
    const card = createEl('div', 'photo-thumb-card');
    const img = createEl('img', 'photo-thumb-img');
    img.src = entry.dataUrl;
    img.alt = `Report photo ${index + 1}`;
    card.appendChild(img);

    const meta = createEl('div', 'photo-thumb-meta');
    meta.appendChild(
      createEl(
        'span',
        'photo-thumb-label',
        entry.type === 'existing' ? `Saved #${index + 1}` : `New #${index + 1}`,
      ),
    );
    card.appendChild(meta);

    const actions = createEl('div', 'photo-thumb-actions');
    const removeBtn = createEl('button', 'btn btn-secondary btn-xs', 'Remove');
    removeBtn.type = 'button';
    removeBtn.addEventListener('click', () => {
      state.editPhotos.splice(index, 1);
      renderEditPhotoGrid();
    });
    actions.appendChild(removeBtn);
    card.appendChild(actions);
    els.editPhotoPreviewGrid.appendChild(card);
  });
}

function openEditModal(item, triggerEl) {
  if (!item || !els.editItemModal) return;
  state.activeEditItemId = item.id;
  state.lastFocusedTrigger = triggerEl || null;
  state.editPhotos = getItemImages(item).map((url) => ({
    type: 'existing',
    dataUrl: url,
  }));

  if (els.editModalSubtitle) {
    els.editModalSubtitle.textContent = `Editing ${item.type.toUpperCase()} report "${item.title}" before recovery handoff.`;
  }
  els.editItemTitle.value = item.title || '';
  els.editItemCategory.value = item.category || 'Other';
  els.editItemLocation.value = item.location || '';
  els.editItemTimestamp.value = toLocalDateTimeValue(item.timestamp);
  els.editItemLatitude.value = item.coordinates?.latitude ?? '';
  els.editItemLongitude.value = item.coordinates?.longitude ?? '';
  els.editItemDescription.value = item.description || '';
  els.editItemEmail.value = '';
  els.editItemEmail.placeholder = `Leave blank to keep ${item.maskedContact || 'existing email'}`;
  els.editItemPhone.value = '';
  els.editItemPhone.placeholder = item.maskedPhone
    ? `Leave blank to keep ${item.maskedPhone}`
    : 'Optional phone number';
  els.editItemVerificationId.value = '';
  els.editItemVerificationId.placeholder = item.maskedVerificationId
    ? `Leave blank to keep ${item.maskedVerificationId}`
    : 'Optional masked Aadhar / Campus ID';
  if (els.editItemUrgent) {
    els.editItemUrgent.checked = Boolean(item.isUrgentEssential);
  }
  if (els.editItemImages) els.editItemImages.value = '';

  hideBanner(els.editItemFeedback);
  renderEditPhotoGrid();
  els.editItemModal.hidden = false;
  els.editItemTitle?.focus();
}

function closeEditModal() {
  if (!els.editItemModal) return;
  els.editItemModal.hidden = true;
  state.activeEditItemId = null;
  state.editPhotos = [];
  if (state.lastFocusedTrigger && typeof state.lastFocusedTrigger.focus === 'function') {
    state.lastFocusedTrigger.focus();
  }
}

els.editItemImages?.addEventListener('change', async () => {
  const files = Array.from(els.editItemImages.files || []);
  for (const file of files) {
    if (state.editPhotos.length >= MAX_SELECTED_PHOTOS) {
      showToast(
        'Photo limit (3)',
        `Maximum ${MAX_SELECTED_PHOTOS} photos can be kept on a report.`,
        'warning',
      );
      break;
    }
    try {
      const dataUrl = await readFileAsDataUrl(file);
      state.editPhotos.push({ type: 'new', file, dataUrl });
    } catch {
      // ignore unreadable file preview
    }
  }
  els.editItemImages.value = '';
  renderEditPhotoGrid();
});

els.editItemForm?.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!state.activeEditItemId) return;
  hideBanner(els.editItemFeedback);

  const phoneVal = els.editItemPhone.value.trim();
  if (phoneVal) {
    const digits = phoneVal.replace(/\D/g, '');
    if (!/^\+?[0-9\s\-()]+$/.test(phoneVal) || digits.length < 7 || digits.length > 15) {
      showBanner(els.editItemFeedback, 'Please enter a valid phone number (7 to 15 digits).', 'error');
      return;
    }
  }

  const formData = new FormData();
  formData.set('title', els.editItemTitle.value.trim());
  formData.set('category', els.editItemCategory.value);
  formData.set('location', els.editItemLocation.value.trim());
  formData.set('description', els.editItemDescription.value.trim());
  const rawTs = els.editItemTimestamp.value;
  if (rawTs) {
    formData.set('timestamp', new Date(rawTs).toISOString());
  }

  const latVal = els.editItemLatitude.value.trim();
  const lonVal = els.editItemLongitude.value.trim();
  if (latVal === '' && lonVal === '') {
    formData.set('clearCoordinates', 'true');
  } else {
    formData.set('latitude', latVal);
    formData.set('longitude', lonVal);
  }

  const emailVal = els.editItemEmail.value.trim();
  if (emailVal) formData.set('contactEmail', emailVal);
  if (phoneVal) formData.set('contactPhone', phoneVal);
  const verifVal = els.editItemVerificationId.value.trim();
  if (verifVal) formData.set('verificationId', verifVal);
  if (els.editItemUrgent) {
    formData.set('isUrgentEssential', els.editItemUrgent.checked ? 'true' : 'false');
  }

  const retainedUrls = state.editPhotos
    .filter((p) => p.type === 'existing')
    .map((p) => p.dataUrl);
  formData.set('retainImageDataUrls', JSON.stringify(retainedUrls));
  for (const entry of state.editPhotos.filter((p) => p.type === 'new')) {
    const optimized = await optimizeImageForUpload(entry.file);
    formData.append('images', optimized);
  }

  els.saveEditBtn.disabled = true;
  els.saveEditBtn.textContent = 'Saving Changes...';

  try {
    const editToken = getEditTokenForItem(state.activeEditItemId);
    const headers = editToken ? { 'x-edit-token': editToken } : {};
    const res = await fetchJson(`/api/items/${encodeURIComponent(state.activeEditItemId)}`, {
      method: 'PATCH',
      headers,
      body: formData,
    });
    showToast(
      'Report Updated',
      `${res.item?.title || 'Report'} saved • ${res.matchesFound?.length || 0} active match(es).`,
      res.item?.flagged ? 'warning' : 'success',
    );
    closeEditModal();
    await loadAllData();
  } catch (err) {
    showBanner(els.editItemFeedback, err.message, 'error');
    showToast('Update Failed', err.message, 'error');
  } finally {
    els.saveEditBtn.disabled = false;
    els.saveEditBtn.textContent = 'Save Report Changes';
  }
});

els.closeEditBtn?.addEventListener('click', closeEditModal);
els.cancelEditBtn?.addEventListener('click', closeEditModal);
els.editItemModal?.addEventListener('click', (event) => {
  if (event.target === els.editItemModal) {
    closeEditModal();
  }
});

els.apiRetryBtn?.addEventListener('click', async () => {
  const retryFn = state.lastFailedRetryAction || loadAllData;
  els.apiRetryBtn.disabled = true;
  els.apiRetryBtn.textContent = 'Retrying...';
  try {
    await retryFn();
    hideRetryBanner();
    showToast('Connected', 'Latest recovery data refreshed.', 'success');
  } catch (err) {
    showRetryBanner(err?.message || 'Retry failed. Please try again.', retryFn);
  } finally {
    els.apiRetryBtn.disabled = false;
    els.apiRetryBtn.textContent = 'Retry';
  }
});

els.apiRetryDismissBtn?.addEventListener('click', hideRetryBanner);

els.filterType.addEventListener('change', loadAllData);
els.filterCategory.addEventListener('change', loadAllData);
els.filterUrgent?.addEventListener('change', loadAllData);
let overviewSearchTimer = null;
els.overviewSearch?.addEventListener('input', () => {
  clearTimeout(overviewSearchTimer);
  overviewSearchTimer = setTimeout(loadAllData, 180);
});

els.resetDemoBtn.addEventListener('click', async () => {
  els.resetDemoBtn.disabled = true;
  try {
    await fetchJson('/api/demo/reset', { method: 'POST' });
    state.selectedLostId = null;
    state.selectedFoundId = null;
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
const initialLocation = parseLocationRoute();
state.currentRoute = initialLocation.route;
if (initialLocation.route === 'lost' && initialLocation.itemId) {
  state.selectedLostId = initialLocation.itemId;
} else if (initialLocation.route === 'found' && initialLocation.itemId) {
  state.selectedFoundId = initialLocation.itemId;
}

setDefaultTimestamp();
renderPhotoPreviews();
initReportMap();
applyRouteView();
loadHealth();
loadAllData();
