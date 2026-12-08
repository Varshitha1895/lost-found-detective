export const DEFAULT_CAMPUS_CENTER = {
  latitude: 37.4268,
  longitude: -122.1688,
};

export const CAMPUS_LANDMARKS = [
  {
    id: 'library',
    name: 'Main Campus Library',
    short: 'Library',
    latitude: 37.4269,
    longitude: -122.167,
  },
  {
    id: 'engineering',
    name: 'Engineering Hall',
    short: 'Engineering',
    latitude: 37.4283,
    longitude: -122.1729,
  },
  {
    id: 'student-center',
    name: 'Student Center Patio',
    short: 'Student Ctr',
    latitude: 37.4246,
    longitude: -122.1705,
  },
  {
    id: 'science',
    name: 'Science Building Atrium',
    short: 'Science Bldg',
    latitude: 37.4292,
    longitude: -122.1695,
  },
  {
    id: 'rec-center',
    name: 'University Recreation Center',
    short: 'Rec Center',
    latitude: 37.4253,
    longitude: -122.1642,
  },
  {
    id: 'security-desk',
    name: 'Campus Security & Lost/Found Desk',
    short: 'Security Desk',
    latitude: 37.4262,
    longitude: -122.1698,
  },
];

const TILE_SIZE = 256;

function clampLat(lat) {
  return Math.max(-85.0511, Math.min(85.0511, lat));
}

function wrapLon(lon) {
  return ((((lon + 180) % 360) + 360) % 360) - 180;
}

function latLngToWorldPixel(lat, lon, zoom) {
  const scale = TILE_SIZE * Math.pow(2, zoom);
  const siny = Math.sin((clampLat(lat) * Math.PI) / 180);
  const clampedSiny = Math.min(Math.max(siny, -0.9999), 0.9999);
  const x = ((wrapLon(lon) + 180) / 360) * scale;
  const y =
    (0.5 - Math.log((1 + clampedSiny) / (1 - clampedSiny)) / (4 * Math.PI)) *
    scale;
  return { x, y };
}

function worldPixelToLatLng(worldX, worldY, zoom) {
  const scale = TILE_SIZE * Math.pow(2, zoom);
  const lon = (worldX / scale) * 360 - 180;
  const n = Math.PI - (2 * Math.PI * worldY) / scale;
  const lat = (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
  return {
    latitude: Math.round(lat * 1000000) / 1000000,
    longitude: Math.round(lon * 1000000) / 1000000,
  };
}

export function formatCoords(coords) {
  if (!coords || !Number.isFinite(coords.latitude) || !Number.isFinite(coords.longitude)) {
    return '';
  }
  return `${coords.latitude.toFixed(5)}, ${coords.longitude.toFixed(5)}`;
}

export function buildOsmLink(coords) {
  if (!coords || !Number.isFinite(coords.latitude) || !Number.isFinite(coords.longitude)) {
    return 'https://www.openstreetmap.org/';
  }
  const lat = coords.latitude.toFixed(6);
  const lon = coords.longitude.toFixed(6);
  return `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}#map=17/${lat}/${lon}`;
}

export function findNearestLandmark(lat, lon) {
  let best = null;
  let bestDist = Infinity;
  for (const lm of CAMPUS_LANDMARKS) {
    const dLat = lm.latitude - lat;
    const dLon = lm.longitude - lon;
    const dist = dLat * dLat + dLon * dLon;
    if (dist < bestDist) {
      bestDist = dist;
      best = lm;
    }
  }
  return best;
}

/**
 * Interactive hybrid OpenStreetMap + offline campus vector map canvas.
 * Supports online OSM tiles when reachable and degrades cleanly offline.
 */
export function createInteractiveMapCanvas(container, options = {}) {
  const state = {
    center: options.center || { ...DEFAULT_CAMPUS_CENTER },
    zoom: options.zoom || 16,
    pins: Array.isArray(options.pins) ? options.pins : [],
    connectLine: Boolean(options.connectLine),
    interactive: options.interactive !== false,
    tilesFailed: 0,
    tilesLoaded: 0,
  };

  container.replaceChildren();
  const root = document.createElement('div');
  root.className = 'osm-map-viewport';
  if (options.compact) {
    root.classList.add('is-compact');
  }
  root.setAttribute('role', 'region');
  root.setAttribute(
    'aria-label',
    options.ariaLabel || 'Interactive campus map location picker',
  );

  // Offline / vector campus base layer (always visible beneath tiles or if offline)
  const vectorLayer = document.createElement('div');
  vectorLayer.className = 'map-vector-layer';
  root.appendChild(vectorLayer);

  // OpenStreetMap tile layer
  const tileLayer = document.createElement('div');
  tileLayer.className = 'map-tile-layer';
  root.appendChild(tileLayer);

  // SVG overlay for connecting lines
  const svgOverlay = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svgOverlay.setAttribute('class', 'map-lines-overlay');
  root.appendChild(svgOverlay);

  // Pins overlay
  const pinsLayer = document.createElement('div');
  pinsLayer.className = 'map-pins-layer';
  root.appendChild(pinsLayer);

  // Controls
  const controls = document.createElement('div');
  controls.className = 'map-controls';

  const zoomInBtn = document.createElement('button');
  zoomInBtn.type = 'button';
  zoomInBtn.className = 'map-ctrl-btn';
  zoomInBtn.textContent = '+';
  zoomInBtn.title = 'Zoom in';
  zoomInBtn.setAttribute('aria-label', 'Zoom in map');

  const zoomOutBtn = document.createElement('button');
  zoomOutBtn.type = 'button';
  zoomOutBtn.className = 'map-ctrl-btn';
  zoomOutBtn.textContent = '−';
  zoomOutBtn.title = 'Zoom out';
  zoomOutBtn.setAttribute('aria-label', 'Zoom out map');

  const recenterBtn = document.createElement('button');
  recenterBtn.type = 'button';
  recenterBtn.className = 'map-ctrl-btn map-ctrl-wide';
  recenterBtn.textContent = 'Reset';
  recenterBtn.title = 'Reset map center';
  recenterBtn.setAttribute('aria-label', 'Reset map center');

  controls.appendChild(zoomInBtn);
  controls.appendChild(zoomOutBtn);
  controls.appendChild(recenterBtn);
  root.appendChild(controls);

  const modeBadge = document.createElement('span');
  modeBadge.className = 'map-mode-badge';
  modeBadge.textContent = 'Interactive Map • Click to pin';
  root.appendChild(modeBadge);

  const attribution = document.createElement('span');
  attribution.className = 'map-attribution';
  attribution.textContent = '© OpenStreetMap / Campus Grid';
  root.appendChild(attribution);

  container.appendChild(root);

  function getViewportSize() {
    const width = root.clientWidth || 520;
    const height = root.clientHeight || 220;
    return { width, height };
  }

  function renderVectorLandmarks(width, height) {
    vectorLayer.replaceChildren();
    const centerPx = latLngToWorldPixel(
      state.center.latitude,
      state.center.longitude,
      state.zoom,
    );

    // Subtle campus road & quad guide lines
    const grid = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    grid.setAttribute('class', 'map-vector-svg');
    grid.setAttribute('viewBox', `0 0 ${width} ${height}`);

    const step = 48;
    for (let x = step; x < width; x += step) {
      const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
      line.setAttribute('x1', String(x));
      line.setAttribute('y1', '0');
      line.setAttribute('x2', String(x));
      line.setAttribute('y2', String(height));
      grid.appendChild(line);
    }
    for (let y = step; y < height; y += step) {
      const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
      line.setAttribute('x1', '0');
      line.setAttribute('y1', String(y));
      line.setAttribute('x2', String(width));
      line.setAttribute('y2', String(y));
      grid.appendChild(line);
    }
    vectorLayer.appendChild(grid);

    for (const lm of CAMPUS_LANDMARKS) {
      const lmPx = latLngToWorldPixel(lm.latitude, lm.longitude, state.zoom);
      const sx = width / 2 + (lmPx.x - centerPx.x);
      const sy = height / 2 + (lmPx.y - centerPx.y);
      if (sx < -40 || sx > width + 40 || sy < -20 || sy > height + 20) continue;

      const tag = document.createElement('span');
      tag.className = 'map-landmark-chip';
      tag.style.left = `${sx}px`;
      tag.style.top = `${sy}px`;
      tag.textContent = lm.short;
      vectorLayer.appendChild(tag);
    }
  }

  function renderTiles(width, height) {
    tileLayer.replaceChildren();
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      modeBadge.textContent = 'Offline Campus Grid • Click to pin';
      return;
    }

    const centerPx = latLngToWorldPixel(
      state.center.latitude,
      state.center.longitude,
      state.zoom,
    );
    const topLeftWorldX = centerPx.x - width / 2;
    const topLeftWorldY = centerPx.y - height / 2;

    const startTileX = Math.floor(topLeftWorldX / TILE_SIZE);
    const endTileX = Math.floor((topLeftWorldX + width) / TILE_SIZE);
    const startTileY = Math.floor(topLeftWorldY / TILE_SIZE);
    const endTileY = Math.floor((topLeftWorldY + height) / TILE_SIZE);
    const maxTile = Math.pow(2, state.zoom);

    for (let tx = startTileX; tx <= endTileX; tx += 1) {
      for (let ty = startTileY; ty <= endTileY; ty += 1) {
        if (ty < 0 || ty >= maxTile) continue;
        const wrappedX = ((tx % maxTile) + maxTile) % maxTile;
        const img = document.createElement('img');
        img.className = 'map-tile-img';
        img.alt = '';
        img.draggable = false;
        img.loading = 'lazy';
        img.style.left = `${tx * TILE_SIZE - topLeftWorldX}px`;
        img.style.top = `${ty * TILE_SIZE - topLeftWorldY}px`;
        img.src = `https://tile.openstreetmap.org/${state.zoom}/${wrappedX}/${ty}.png`;

        img.addEventListener('load', () => {
          state.tilesLoaded += 1;
          img.classList.add('is-loaded');
          modeBadge.textContent = options.interactive === false
            ? 'OpenStreetMap View'
            : 'OpenStreetMap • Click to pin';
        });
        img.addEventListener('error', () => {
          state.tilesFailed += 1;
          img.remove();
          if (state.tilesLoaded === 0) {
            modeBadge.textContent = options.interactive === false
              ? 'Offline Campus Map'
              : 'Offline Campus Map • Click to pin';
          }
        });

        tileLayer.appendChild(img);
      }
    }
  }

  function renderPins(width, height) {
    pinsLayer.replaceChildren();
    svgOverlay.replaceChildren();
    svgOverlay.setAttribute('viewBox', `0 0 ${width} ${height}`);

    const centerPx = latLngToWorldPixel(
      state.center.latitude,
      state.center.longitude,
      state.zoom,
    );

    const screenPoints = [];
    for (const pin of state.pins) {
      if (
        !pin ||
        !Number.isFinite(pin.latitude) ||
        !Number.isFinite(pin.longitude)
      ) {
        continue;
      }

      const px = latLngToWorldPixel(pin.latitude, pin.longitude, state.zoom);
      const sx = width / 2 + (px.x - centerPx.x);
      const sy = height / 2 + (px.y - centerPx.y);
      screenPoints.push({ sx, sy, pin });

      const marker = document.createElement('div');
      marker.className = `map-pin map-pin-${pin.variant || 'default'}`;
      marker.style.left = `${sx}px`;
      marker.style.top = `${sy}px`;
      marker.title = pin.label || `${pin.latitude}, ${pin.longitude}`;

      const badge = document.createElement('span');
      badge.className = 'map-pin-dot';
      badge.textContent = pin.code || '•';
      marker.appendChild(badge);

      if (pin.label) {
        const label = document.createElement('span');
        label.className = 'map-pin-label';
        label.textContent = pin.label;
        marker.appendChild(label);
      }

      pinsLayer.appendChild(marker);
    }

    if (state.connectLine && screenPoints.length >= 2) {
      for (let i = 0; i < screenPoints.length - 1; i += 1) {
        const a = screenPoints[i];
        const b = screenPoints[i + 1];
        const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
        line.setAttribute('x1', String(a.sx));
        line.setAttribute('y1', String(a.sy));
        line.setAttribute('x2', String(b.sx));
        line.setAttribute('y2', String(b.sy));
        line.setAttribute('class', 'map-connect-line');
        svgOverlay.appendChild(line);
      }
    }
  }

  function render() {
    const { width, height } = getViewportSize();
    renderVectorLandmarks(width, height);
    renderTiles(width, height);
    renderPins(width, height);
  }

  root.addEventListener('click', (event) => {
    if (!state.interactive) return;
    if (event.target.closest('.map-controls')) return;

    const rect = root.getBoundingClientRect();
    const clickX = event.clientX - rect.left;
    const clickY = event.clientY - rect.top;
    const centerPx = latLngToWorldPixel(
      state.center.latitude,
      state.center.longitude,
      state.zoom,
    );
    const worldX = centerPx.x + (clickX - rect.width / 2);
    const worldY = centerPx.y + (clickY - rect.height / 2);
    const coords = worldPixelToLatLng(worldX, worldY, state.zoom);

    if (typeof options.onMapClick === 'function') {
      options.onMapClick(coords);
    }
  });

  zoomInBtn.addEventListener('click', (event) => {
    event.stopPropagation();
    state.zoom = Math.min(18, state.zoom + 1);
    render();
  });

  zoomOutBtn.addEventListener('click', (event) => {
    event.stopPropagation();
    state.zoom = Math.max(14, state.zoom - 1);
    render();
  });

  recenterBtn.addEventListener('click', (event) => {
    event.stopPropagation();
    state.center = options.defaultCenter
      ? { ...options.defaultCenter }
      : { ...DEFAULT_CAMPUS_CENTER };
    state.zoom = options.zoom || 16;
    render();
  });

  // Render on next animation frame once container has layout dimensions
  requestAnimationFrame(render);

  return {
    setPins(pins, { recenter = false } = {}) {
      state.pins = Array.isArray(pins) ? pins : [];
      if (recenter && state.pins.length > 0) {
        const valid = state.pins.filter(
          (p) => Number.isFinite(p?.latitude) && Number.isFinite(p?.longitude),
        );
        if (valid.length > 0) {
          const avgLat =
            valid.reduce((sum, p) => sum + p.latitude, 0) / valid.length;
          const avgLon =
            valid.reduce((sum, p) => sum + p.longitude, 0) / valid.length;
          state.center = { latitude: avgLat, longitude: avgLon };
        }
      }
      render();
    },
    setCenter(coords) {
      if (coords && Number.isFinite(coords.latitude) && Number.isFinite(coords.longitude)) {
        state.center = { latitude: coords.latitude, longitude: coords.longitude };
        render();
      }
    },
    render,
  };
}
