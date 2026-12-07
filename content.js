// Post.at Enhanced Tracker - Content Script
(function () {

  // ── SPA Navigation Watcher ───────────────────────────────────────────────────
  // Angular uses pushState for routing — re-run inject when the SNR changes
  let lastSNR = null;

  function getSNR() {
    return new URLSearchParams(window.location.search).get('snr');
  }

  function onURLChange() {
    const snr = getSNR();
    if (!snr || snr === lastSNR) return;
    lastSNR = snr;
    // Remove any previous injected elements before re-injecting
    ['postat-estimate-panel', 'postat-map-section'].forEach(id => {
      document.getElementById(id)?.remove();
    });
    runEnhancer(snr);
  }

  // Patch pushState / replaceState to detect Angular router navigation
  ['pushState', 'replaceState'].forEach(fn => {
    const orig = history[fn];
    history[fn] = function (...args) {
      orig.apply(this, args);
      onURLChange();
    };
  });
  window.addEventListener('popstate', onURLChange);

  async function runEnhancer(snr) {

  // ── Settings ─────────────────────────────────────────────────────────────────

  const SETTING_DEFAULTS = {
    language: 'de', mapStyle: 'street',
    aiEnabled: false, aiProvider: 'gemini', aiKey: '',
    showMap: true, showEstimate: true,
  };
  const settings = await new Promise(resolve =>
    chrome.storage.sync.get(SETTING_DEFAULTS, resolve)
  );

  // ── Translations ─────────────────────────────────────────────────────────────

  const T = {
    de: {
      estimateHeading: 'Geschätzte Zustellung',
      today: 'Heute', todayDetail: 'Sendung ist aktuell unterwegs (08:00–18:00)',
      todayExpected: 'Heute erwartet', nextAttemptDetail: 'Nächster Zustellversuch heute',
      notReached: 'Nicht angetroffen', notReachedDetail: (n) => `${n}× Zustellversuch – Abholschein oder Post.at App prüfen`,
      delivered: 'Zugestellt ✓',
      returning: 'Rücksendung', returningDetail: 'Sendung wird an Absender zurückgesendet',
      problem: 'Problem mit Sendung',
      noData: 'Keine Daten', unknown: 'Status unbekannt',
      notYet: 'Noch nicht eingeliefert', notYetDetail: 'Auftragsdaten erhalten',
      businessDays: (a, b) => `${a} – ${b}`,
      inAT: 'in Österreich', intlTransit: 'internationaler Transit',
      notInAT: 'noch nicht in Österreich',
      certain: 'Sicher', likely: 'Wahrscheinlich', estimate: 'Schätzung',
      mapTitle: 'Sendungsroute',
      aiTitle: 'KI-Analyse',
      aiLoading: 'KI analysiert Sendung…',
      aiError: 'KI-Analyse nicht verfügbar',
      legendLabels: ['Auftragsdaten','Übergabe Transport','In Verteilung','In Zustellung','Nicht angetroffen','Zugestellt'],
      startLabel: 'Start', currentLabel: 'Aktuell',
    },
    en: {
      estimateHeading: 'Estimated Delivery',
      today: 'Today', todayDetail: 'Package is currently out for delivery (08:00–18:00)',
      todayExpected: 'Expected today', nextAttemptDetail: 'Next delivery attempt today',
      notReached: 'Not home', notReachedDetail: (n) => `${n}× attempt – check notification slip or Post.at app`,
      delivered: 'Delivered ✓',
      returning: 'Return to sender', returningDetail: 'Package is being returned to sender',
      problem: 'Delivery problem',
      noData: 'No data', unknown: 'Unknown status',
      notYet: 'Not yet dispatched', notYetDetail: 'Order data received',
      businessDays: (a, b) => `${a} – ${b}`,
      inAT: 'in Austria', intlTransit: 'international transit',
      notInAT: 'not yet in Austria',
      certain: 'Certain', likely: 'Likely', estimate: 'Estimate',
      mapTitle: 'Shipment Route',
      aiTitle: 'AI Analysis',
      aiLoading: 'AI is analysing your package…',
      aiError: 'AI analysis unavailable',
      legendLabels: ['Order data','Handover','In distribution','Out for delivery','Not home','Delivered'],
      startLabel: 'Start', currentLabel: 'Current',
    },
  };
  const t = T[settings.language] || T.de;

  // ── Map Tile Layers ───────────────────────────────────────────────────────────

  const MAP_TILES = {
    street: {
      url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
      attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    },
    satellite: {
      url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      attribution: '© <a href="https://www.esri.com">Esri</a>, Maxar, Earthstar Geographics',
    },
    topo: {
      url: 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png',
      attribution: '© <a href="https://opentopomap.org">OpenTopoMap</a>',
    },
  };

  // ── Constants ────────────────────────────────────────────────────────────────

  const API_URL = 'https://api.post.at/sendungen/sv/graphqlPublic';
  const NOMINATIM_URL = 'https://nominatim.openstreetmap.org/search';

  // Common Austrian postal code → [lat, lng]
  const AT_PLZ_COORDS = {
    // Vienna
    '1005': [48.2082, 16.3738], '1010': [48.2093, 16.3729], '1020': [48.2153, 16.3939],
    '1030': [48.1988, 16.3881], '1040': [48.1937, 16.3731], '1050': [48.1884, 16.3581],
    '1060': [48.1953, 16.3481], '1070': [48.2026, 16.3481], '1080': [48.2118, 16.3448],
    '1090': [48.2214, 16.3520], '1100': [48.1736, 16.3779], '1110': [48.1769, 16.4223],
    '1120': [48.1769, 16.3371], '1130': [48.1820, 16.2854], '1140': [48.1987, 16.2739],
    '1150': [48.1963, 16.3322], '1160': [48.2116, 16.3188], '1170': [48.2259, 16.3080],
    '1180': [48.2312, 16.3409], '1190': [48.2458, 16.3612], '1200': [48.2325, 16.3821],
    '1210': [48.2640, 16.4128], '1220': [48.2285, 16.4467], '1230': [48.1518, 16.3212],
    // Graz
    '8010': [47.0707, 15.4395], '8020': [47.0619, 15.4256], '8041': [47.0296, 15.4516],
    '8042': [47.0338, 15.4697], '8051': [47.0875, 15.4072], '8052': [47.0625, 15.3938],
    '8053': [47.0578, 15.4013], '8054': [47.0545, 15.3777], '8055': [47.0339, 15.3960],
    // Linz
    '4020': [48.3069, 14.2858], '4040': [48.3226, 14.3177], '4600': [48.1570, 14.0286],
    // Salzburg
    '5020': [47.8095, 13.0550], '5010': [47.8025, 13.0424],
    // Innsbruck
    '6020': [47.2682, 11.3923], '6010': [47.2578, 11.4072],
    // Klagenfurt
    '9020': [46.6228, 14.3052],
    // Villach
    '9500': [46.6121, 13.8559],
    // St. Pölten
    '3100': [48.2049, 15.6248],
    // Bregenz
    '6900': [47.5031, 9.7471],
    // Wels
    '4600': [48.1570, 14.0286],
    // Eisenstadt
    '7000': [47.8454, 16.5253],
  };

  // Country ISO2 → [lat, lng] center
  const COUNTRY_CENTERS = {
    'AT': [47.5162, 14.5501], 'DE': [51.1657, 10.4515], 'NO': [60.4720,  8.4689],
    'CH': [46.8182,  8.2275], 'IT': [41.8719, 12.5674], 'FR': [46.2276,  2.2137],
    'US': [37.0902,-95.7129], 'GB': [54.7023, -3.2765], 'CN': [35.8617,104.1954],
    'JP': [36.2048,138.2529], 'HK': [22.3193,114.1694], 'KR': [35.9078,127.7669],
    'TR': [38.9637, 35.2433], 'PL': [51.9194, 19.1451], 'CZ': [49.8175, 15.4730],
    'SK': [48.6690, 19.6990], 'HU': [47.1625, 19.5033], 'SI': [46.1512, 14.9955],
    'HR': [45.1000, 15.2000], 'SE': [60.1282, 18.6435], 'DK': [56.2639,  9.5018],
    'FI': [61.9241, 25.7482], 'NL': [52.1326,  5.2913], 'BE': [50.5039,  4.4699],
    'ES': [40.4637, -3.7492], 'PT': [39.3999, -8.2245], 'RO': [45.9432, 24.9668],
    'BG': [42.7339, 25.4858], 'GR': [39.0742, 21.8243], 'RS': [44.0165, 21.0059],
    'UA': [48.3794, 31.1656], 'RU': [61.5240, 105.318], 'AU': [-25.274,133.775],
    'CA': [56.1304,-106.347], 'BR': [-14.235,-51.925],  'IN': [20.5937, 78.9629],
    'SG': [ 1.3521,103.8198], 'TH': [15.8700, 100.992], 'MY': [ 4.2105,101.976],
    'AE': [23.4241, 53.8478], 'SA': [23.8859, 45.0792], 'IL': [31.0461, 34.8516],
    'ZA': [-30.559, 22.938],  'MX': [23.6345,-102.553],
  };

  // Approximate country bounding-box radius (km) — for the halo circle on country-level markers
  const COUNTRY_RADIUS_KM = {
    'AT': 250, 'DE': 450, 'GB': 400, 'FR': 550, 'IT': 500, 'ES': 600,
    'NO': 700, 'SE': 700, 'FI': 600, 'PL': 500, 'UA': 800, 'RU': 4000,
    'US': 3000, 'CN': 3000, 'AU': 3000, 'CA': 3500, 'BR': 2500, 'IN': 1500,
  };

  // ── Utilities ────────────────────────────────────────────────────────────────

  function waitForElement(selector, timeout = 15000) {
    return new Promise((resolve, reject) => {
      const el = document.querySelector(selector);
      if (el) return resolve(el);
      const observer = new MutationObserver(() => {
        const el = document.querySelector(selector);
        if (el) { observer.disconnect(); resolve(el); }
      });
      observer.observe(document.body, { childList: true, subtree: true });
      setTimeout(() => { observer.disconnect(); reject(new Error('Timeout: ' + selector)); }, timeout);
    });
  }

  // Find element by text content (case-insensitive, partial match)
  function findByText(text, tags = ['h1','h2','h3','h4','p','span','div']) {
    const lower = text.toLowerCase();
    for (const tag of tags) {
      for (const el of document.querySelectorAll(tag)) {
        if (el.children.length === 0 && el.textContent.toLowerCase().includes(lower)) return el;
      }
    }
    return null;
  }

  function formatDateTime(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    return d.toLocaleDateString('de-AT', { day: '2-digit', month: '2-digit', year: 'numeric' }) +
      ' ' + d.toLocaleTimeString('de-AT', { hour: '2-digit', minute: '2-digit' });
  }

  function formatDateShort(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    return d.toLocaleDateString('de-AT', { day: '2-digit', month: '2-digit', year: 'numeric' });
  }

  function daysBetween(isoA, isoB) {
    const a = new Date(isoA); a.setHours(0,0,0,0);
    const b = new Date(isoB); b.setHours(0,0,0,0);
    return Math.round((b - a) / 86400000);
  }

  // ── GraphQL API ──────────────────────────────────────────────────────────────

  async function fetchTracking(snr) {
    const query = `{
      einzelsendung(sendungsnummer: "${snr}") {
        status
        estimatedDelivery { startDate endDate startTime endTime }
        sendungsEvents {
          status text timestamp
          eventPlaceName eventcountry eventpostalcode
          trackingStateKey
        }
        weight
        dimensions { length height width }
      }
    }`;
    const res = await fetch(API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Origin': 'https://www.post.at' },
      body: JSON.stringify({ query }),
    });
    const json = await res.json();
    return json?.data?.einzelsendung ?? null;
  }

  // ── Delivery Estimation ──────────────────────────────────────────────────────

  function estimateDelivery(sendung) {
    if (!sendung) return { label: 'Unbekannt', detail: '', confidence: 'low', icon: '❓' };

    const { estimatedDelivery, sendungsEvents } = sendung;

    // Use official estimate if provided
    if (estimatedDelivery?.startTime || estimatedDelivery?.startDate) {
      const start = new Date(estimatedDelivery.startTime || estimatedDelivery.startDate);
      const end   = new Date(estimatedDelivery.endTime   || estimatedDelivery.endDate);
      const sameDay = start.toDateString() === end.toDateString();
      const datePart = start.toLocaleDateString('de-AT', { weekday: 'long', day: '2-digit', month: '2-digit' });
      const timePart = sameDay
        ? `${start.toLocaleTimeString('de-AT',{hour:'2-digit',minute:'2-digit'})} – ${end.toLocaleTimeString('de-AT',{hour:'2-digit',minute:'2-digit'})}`
        : `${formatDateShort(estimatedDelivery.startTime||estimatedDelivery.startDate)} – ${formatDateShort(estimatedDelivery.endTime||estimatedDelivery.endDate)}`;
      return { label: datePart, detail: timePart, confidence: 'high', icon: '🗓️' };
    }

    if (!sendungsEvents?.length) return { label: 'Keine Daten', detail: '', confidence: 'low', icon: '❓' };

    const events = [...sendungsEvents].sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
    const latest = events[0];
    const now = new Date();
    const latestDate = new Date(latest.timestamp);
    const todayStart = new Date(); todayStart.setHours(0,0,0,0);
    const latestDayStart = new Date(latestDate); latestDayStart.setHours(0,0,0,0);
    const daysAgo = Math.round((todayStart - latestDayStart) / 86400000);
    const key = latest.trackingStateKey;

    // Helper: next business day
    function nextBusinessDay(n = 1) {
      const d = new Date();
      let added = 0;
      while (added < n) {
        d.setDate(d.getDate() + 1);
        if (d.getDay() !== 0 && d.getDay() !== 6) added++;
      }
      return d.toLocaleDateString('de-AT', { weekday: 'long', day: '2-digit', month: '2-digit' });
    }

    if (key === 'inDelivery') {
      if (daysAgo === 0) return { label: t.today, detail: t.todayDetail, confidence: 'high', icon: '🚚' };
      if (daysAgo === 1) return { label: t.todayExpected, detail: t.nextAttemptDetail, confidence: 'medium', icon: '🚚' };
      const attempts = events.filter(e => e.trackingStateKey === 'inDelivery').length;
      return { label: `${attempts}× Zustellversuch`, detail: t.notReachedDetail(attempts), confidence: 'medium', icon: '⚠️' };
    }

    if (key === 'inDistribution') {
      if (latest.eventcountry === 'AT') {
        return { label: t.businessDays(nextBusinessDay(1), nextBusinessDay(2)), detail: `1–2 (${t.inAT})`, confidence: 'medium', icon: '📦' };
      }
      return { label: t.businessDays(nextBusinessDay(3), nextBusinessDay(7)), detail: `3–7 (${t.intlTransit})`, confidence: 'low', icon: '✈️' };
    }

    if (key === 'deliveryHandOver') {
      if (latest.eventcountry === 'AT') {
        return { label: t.businessDays(nextBusinessDay(1), nextBusinessDay(3)), detail: `1–3 (${t.inAT})`, confidence: 'medium', icon: '📦' };
      }
      return { label: t.businessDays(nextBusinessDay(7), nextBusinessDay(14)), detail: `7–14 (${t.notInAT})`, confidence: 'low', icon: '✈️' };
    }

    if (key === 'aviso') {
      return { label: t.notYet, detail: t.notYetDetail, confidence: 'low', icon: '📋' };
    }

    if (key === 'notReachable') {
      const failCount = events.filter(e => e.trackingStateKey === 'notReachable').length;
      return { label: t.notReached, detail: t.notReachedDetail(failCount), confidence: 'medium', icon: '🏠' };
    }

    if (key === 'delivered') {
      return { label: t.delivered, detail: formatDateTime(latest.timestamp), confidence: 'high', icon: '✅' };
    }

    if (key === 'returnToSender' || key === 'return') {
      return { label: t.returning, detail: t.returningDetail, confidence: 'high', icon: '↩️' };
    }

    if (key === 'exception' || key === 'failed') {
      return { label: t.problem, detail: latest.text || '', confidence: 'low', icon: '⚠️' };
    }

    return { label: t.unknown, detail: latest.text || `Key: ${key || latest.status}`, confidence: 'low', icon: '❓' };
  }

  // ── Geocoding ────────────────────────────────────────────────────────────────

  const geocodeCache = {};
  let lastGeoRequest = 0;

  async function geocode(plz, country) {
    if (!plz || plz.length < 2) return null;
    const cacheKey = `${country}-${plz}`;
    if (geocodeCache[cacheKey] !== undefined) return geocodeCache[cacheKey];

    // Use hardcoded Austrian coords when available
    if (country === 'AT' && AT_PLZ_COORDS[plz]) {
      geocodeCache[cacheKey] = AT_PLZ_COORDS[plz];
      return AT_PLZ_COORDS[plz];
    }

    // Rate-limit Nominatim to 1 req/sec
    const now = Date.now();
    const wait = 1100 - (now - lastGeoRequest);
    if (wait > 0) await new Promise(r => setTimeout(r, wait));
    lastGeoRequest = Date.now();

    try {
      const url = `${NOMINATIM_URL}?postalcode=${encodeURIComponent(plz)}&country=${encodeURIComponent(country)}&format=json&limit=1`;
      const res = await fetch(url, { headers: { 'User-Agent': 'PostAT-Enhanced-Extension/1.0' } });
      const data = await res.json();
      if (data?.[0]) {
        const coords = [parseFloat(data[0].lat), parseFloat(data[0].lon)];
        geocodeCache[cacheKey] = coords;
        return coords;
      }
    } catch (_) {}

    // Fall back to country center
    const center = COUNTRY_CENTERS[country] || null;
    geocodeCache[cacheKey] = center;
    return center;
  }

  // ── UI Building ──────────────────────────────────────────────────────────────

  function buildEstimatePanel(estimate) {
    const confColor = { high: '#2e7d32', medium: '#e65100', low: '#757575' }[estimate.confidence];
    const div = document.createElement('div');
    div.id = 'postat-estimate-panel';
    div.innerHTML = `
      <div class="postat-estimate-inner">
        <div class="postat-estimate-icon">${estimate.icon}</div>
        <div class="postat-estimate-body">
          <div class="postat-estimate-heading">${t.estimateHeading}</div>
          <div class="postat-estimate-label" style="color:${confColor}">${estimate.label}</div>
          ${estimate.detail ? `<div class="postat-estimate-detail">${estimate.detail}</div>` : ''}
        </div>
        <div class="postat-conf-badge postat-conf-${estimate.confidence}">
          ${{ high: t.certain, medium: t.likely, low: t.estimate }[estimate.confidence]}
        </div>
      </div>
    `;
    return div;
  }

  function buildMapSection(events) {
    const div = document.createElement('div');
    div.id = 'postat-map-section';
    div.innerHTML = `
      <h2 class="postat-section-title">${t.mapTitle}</h2>
      <div id="postat-map-container">
        <div id="postat-map"></div>
        <div id="postat-map-legend"></div>
      </div>
    `;
    return div;
  }

  async function initMap(events) {
    // Fix Leaflet icon URLs for Chrome extension
    if (window.L) {
      try {
        delete L.Icon.Default.prototype._getIconUrl;
        L.Icon.Default.mergeOptions({
          iconRetinaUrl: chrome.runtime.getURL('leaflet/images/marker-icon-2x.png'),
          iconUrl:       chrome.runtime.getURL('leaflet/images/marker-icon.png'),
          shadowUrl:     chrome.runtime.getURL('leaflet/images/marker-shadow.png'),
        });
      } catch (_) {}
    }

    const mapEl = document.getElementById('postat-map');
    if (!mapEl) return;

    const map = L.map('postat-map', { scrollWheelZoom: false });
    const tile = MAP_TILES[settings.mapStyle] || MAP_TILES.street;
    L.tileLayer(tile.url, { attribution: tile.attribution, maxZoom: 18 }).addTo(map);

    // Enable scroll zoom on click (click map to focus, then scroll)
    map.on('click', () => map.scrollWheelZoom.enable());
    map.on('blur', () => map.scrollWheelZoom.disable());

    // ── Smart location resolver ──────────────────────────────────────────────
    // post.at sometimes puts the country code in eventpostalcode ("GB","AT")
    // and leaves eventcountry null. Handle all cases.
    async function resolveLocation(rawPlz, rawCountry) {
      const plz     = (rawPlz     || '').trim().toUpperCase();
      const country = (rawCountry || '').trim().toUpperCase();

      if (!plz) return null;

      // Case A: PLZ is itself a 2-letter country code → country-level pin
      if (/^[A-Z]{2}$/.test(plz) && COUNTRY_CENTERS[plz]) {
        return { coords: COUNTRY_CENTERS[plz], level: 'country', code: plz };
      }

      // Case B: resolve the country to use for geocoding
      const resolvedCountry = country || (/^\d{3,5}$/.test(plz) ? 'AT' : null);
      if (!resolvedCountry) return null;

      // Country-only fallback if PLZ is "AT", "DE" etc (no digits)
      if (/^[A-Z]{2}$/.test(plz)) {
        const c = COUNTRY_CENTERS[plz];
        return c ? { coords: c, level: 'country', code: plz } : null;
      }

      const coords = await geocode(plz, resolvedCountry);
      if (!coords) return null;
      return { coords, level: 'postal', code: resolvedCountry };
    }

    // Sort events chronologically
    const sorted = [...events].sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));

    // Collect resolved locations (skip nulls, skip text-less events)
    const withCoords = [];
    for (const ev of sorted) {
      if (!ev.eventpostalcode && !ev.eventcountry) continue;
      const loc = await resolveLocation(ev.eventpostalcode, ev.eventcountry);
      if (!loc) continue;
      withCoords.push({ ev, coords: loc.coords, level: loc.level, code: loc.code });
    }

    if (!withCoords.length) {
      mapEl.innerHTML = '<div class="postat-map-empty">Keine Standortdaten verfügbar</div>';
      return;
    }

    // Draw polyline route (only between postal-level points for accuracy)
    const latLngs = withCoords.map(p => p.coords);
    L.polyline(latLngs, { color: '#c8102e', weight: 3, opacity: 0.7, dashArray: '6,4' }).addTo(map);

    // Country-level halo circles
    withCoords.filter(p => p.level === 'country').forEach(p => {
      const radiusKm = (COUNTRY_RADIUS_KM[p.code] || 300) * 1000;
      L.circle(p.coords, {
        radius: radiusKm,
        color: '#1976d2', weight: 1.5, opacity: 0.4,
        fillColor: '#1976d2', fillOpacity: 0.05,
        dashArray: '6,4',
      }).addTo(map);
    });

    // Draw markers
    const markerColors = {
      aviso: '#9e9e9e',
      deliveryHandOver: '#1976d2',
      inDistribution: '#f57c00',
      inDelivery: '#c8102e',
      notReachable: '#7b1fa2',
      delivered: '#2e7d32',
      returnToSender: '#795548',
      return: '#795548',
      exception: '#b71c1c',
      failed: '#b71c1c',
    };

    withCoords.forEach(({ ev, coords, level, code }, idx) => {
      const isLatest = idx === withCoords.length - 1;
      const isCountry = level === 'country';
      const color = markerColors[ev.trackingStateKey] || '#1976d2';
      const size = isLatest ? 16 : (isCountry ? 12 : 10);

      // Country-level: hollow dashed circle; postal-level: solid circle
      const iconHtml = isCountry
        ? `<div style="
            width:${size}px; height:${size}px; border-radius:50%;
            background:transparent; border:2.5px dashed ${color};
            box-shadow:0 1px 4px rgba(0,0,0,.3);
          "></div>`
        : `<div style="
            width:${size}px; height:${size}px; border-radius:50%;
            background:${color}; border:2px solid white;
            box-shadow:0 1px 4px rgba(0,0,0,.4);
            ${isLatest ? 'outline:3px solid ' + color + '; outline-offset:2px;' : ''}
          "></div>`;

      const icon = L.divIcon({
        className: '',
        html: iconHtml,
        iconSize: [size, size],
        iconAnchor: [size/2, size/2],
      });

      const locationLine = isCountry
        ? `<span class="postat-popup-place">🌍 ${code} (ungefährer Standort)</span>`
        : (ev.eventPlaceName ? `<span class="postat-popup-place">📍 ${ev.eventPlaceName}</span>` : '');
      const popup = `
        <div class="postat-popup">
          <strong>${ev.text || ev.status}</strong><br>
          <span class="postat-popup-time">🕐 ${formatDateTime(ev.timestamp)}</span><br>
          ${locationLine}
        </div>
      `;
      L.marker(coords, { icon }).addTo(map).bindPopup(popup);
    });

    // Add start/end labels
    if (withCoords.length >= 2) {
      const first = withCoords[0];
      const last  = withCoords[withCoords.length - 1];
      L.marker(first.coords, {
        icon: L.divIcon({ className: '', html: `<div class="postat-map-label postat-label-start">${t.startLabel}</div>`, iconAnchor: [20, -4] })
      }).addTo(map);
      L.marker(last.coords, {
        icon: L.divIcon({ className: '', html: `<div class="postat-map-label postat-label-end">${t.currentLabel}</div>`, iconAnchor: [28, -4] })
      }).addTo(map);
    }

    // Fit map to bounds
    const bounds = L.latLngBounds(latLngs);
    map.fitBounds(bounds, { padding: [30, 30] });
    if (withCoords.length === 1) map.setZoom(10);

    // Build legend
    const legendEl = document.getElementById('postat-map-legend');
    if (legendEl) {
      const legendColors = ['#9e9e9e','#1976d2','#f57c00','#c8102e','#7b1fa2','#2e7d32'];
      const legendItems = legendColors.map((color, i) => ({ color, label: t.legendLabels[i] }));
      legendEl.innerHTML = legendItems.map(i =>
        `<div class="postat-legend-item">
          <span class="postat-legend-dot" style="background:${i.color}"></span>
          ${i.label}
        </div>`
      ).join('');
    }
  }

  // ── Injection ────────────────────────────────────────────────────────────────

  async function inject(snr) {
    let sendung;
    try {
      sendung = await fetchTracking(snr);
    } catch (e) {
      console.warn('[Post Enhancer] API error:', e);
      return;
    }
    if (!sendung) return;

    const events = sendung.sendungsEvents || [];
    const estimate = estimateDelivery(sendung);

    // -- Insert estimate panel --
    if (settings.showEstimate) {
      const zustellEl = findByText('Zustellzeitraum', ['li','p','span','div']);
      if (zustellEl) {
        const container = zustellEl.closest('li, .tracking-info-item, [class*="info"], [class*="time"]') || zustellEl.parentElement;
        container.insertAdjacentElement('afterend', buildEstimatePanel(estimate));
      }
    }

    // -- Insert AI panel (placeholder first, then fill async) --
    if (settings.aiEnabled && settings.aiKey) {
      const zustellEl2 = findByText('Zustellzeitraum', ['li','p','span','div']);
      const refEl = document.getElementById('postat-estimate-panel') ||
                    (zustellEl2 && (zustellEl2.closest('li,.tracking-info-item,[class*="info"],[class*="time"]') || zustellEl2.parentElement));
      if (refEl) {
        const aiPanel = buildAIPanel();
        refEl.insertAdjacentElement('afterend', aiPanel);
        fetchAIAnalysis(sendung, events, estimate).then(text => {
          const body = document.getElementById('postat-ai-body');
          if (body) body.textContent = text;
        }).catch(() => {
          const body = document.getElementById('postat-ai-body');
          if (body) body.textContent = t.aiError;
        });
      }
    }

    // -- Insert map section --
    if (settings.showMap) {
      const verlaufEl = findByText('Sendungsverlauf', ['h1','h2','h3','h4']);
      if (verlaufEl) {
        const section = verlaufEl.closest('section, article, [class*="col"], [class*="section"]') || verlaufEl.parentElement;
        if (section) {
          const mapSection = buildMapSection(events);
          const row = section.closest('[class*="row"], [class*="grid"], [class*="container"]') || section.parentElement;
          row.insertAdjacentElement('afterend', mapSection);
          await initMap(events);
        }
      }
    }
  }

  // ── AI Panel Builder ─────────────────────────────────────────────────────────

  function buildAIPanel() {
    const div = document.createElement('div');
    div.id = 'postat-ai-panel';
    div.innerHTML = `
      <div class="postat-estimate-inner">
        <div class="postat-estimate-icon">🤖</div>
        <div class="postat-estimate-body">
          <div class="postat-estimate-heading">${t.aiTitle}</div>
          <div class="postat-estimate-detail" id="postat-ai-body">${t.aiLoading}</div>
        </div>
      </div>
    `;
    return div;
  }

  // ── AI Analysis Fetch ────────────────────────────────────────────────────────

  async function fetchAIAnalysis(sendung, events, estimate) {
    const sorted = [...events].sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
    const eventList = sorted.slice(0, 8).map(e =>
      `- ${formatDateTime(e.timestamp)} | ${e.text} | ${e.eventPlaceName || e.eventcountry || ''}`
    ).join('\n');

    const prompt = settings.language === 'en'
      ? `You are an Austrian Post delivery expert. Based on these tracking events, give a brief, practical assessment in 2-3 sentences: current situation, what to expect, and any concerns. Be concise and helpful.\n\nTracking events (newest first):\n${eventList}\n\nCurrent estimate: ${estimate.label} (${estimate.detail})`
      : `Du bist ein Experte für österreichische Paketzustellung. Gib basierend auf diesen Sendungsereignissen eine kurze, praktische Einschätzung in 2-3 Sätzen: aktuelle Situation, was zu erwarten ist und etwaige Hinweise. Sei präzise und hilfreich.\n\nSendungsereignisse (neueste zuerst):\n${eventList}\n\nAktuelle Schätzung: ${estimate.label} (${estimate.detail})`;

    if (settings.aiProvider === 'claude') {
      const res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': settings.aiKey,
          'anthropic-version': '2023-06-01',
          'anthropic-dangerous-direct-browser-access': 'true',
        },
        body: JSON.stringify({
          model: 'claude-haiku-4-5',
          max_tokens: 200,
          messages: [{ role: 'user', content: prompt }],
        }),
      });
      const data = await res.json();
      if (data.error) throw new Error(data.error.message);
      return data.content?.[0]?.text || t.aiError;

    } else if (settings.aiProvider === 'gemini') {
      // Google Gemini 2.5 Flash — free, no credit card required
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${settings.aiKey}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { maxOutputTokens: 200, temperature: 0.7 },
          }),
        }
      );
      const data = await res.json();
      if (data.error) throw new Error(data.error.message);
      return data.candidates?.[0]?.content?.parts?.[0]?.text || t.aiError;

    } else if (settings.aiProvider === 'groq') {
      // Groq — free tier, 14 400 req/day, Llama 3.1 8B
      const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${settings.aiKey}`,
        },
        body: JSON.stringify({
          model: 'llama-3.1-8b-instant',
          max_tokens: 200,
          messages: [{ role: 'user', content: prompt }],
        }),
      });
      const data = await res.json();
      if (data.error) throw new Error(data.error.message);
      return data.choices?.[0]?.message?.content || t.aiError;

    } else if (settings.aiProvider === 'openrouter') {
      // OpenRouter — free models (Llama 4 Scout, Mistral, Gemma)
      const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${settings.aiKey}`,
          'HTTP-Referer': 'https://www.post.at',
          'X-Title': 'Post.at Enhanced Tracker',
        },
        body: JSON.stringify({
          model: 'meta-llama/llama-4-scout:free',
          max_tokens: 200,
          messages: [{ role: 'user', content: prompt }],
        }),
      });
      const data = await res.json();
      if (data.error) throw new Error(data.error.message);
      return data.choices?.[0]?.message?.content || t.aiError;

    } else {
      // OpenAI GPT-4o mini (paid)
      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${settings.aiKey}`,
        },
        body: JSON.stringify({
          model: 'gpt-4o-mini',
          max_tokens: 200,
          messages: [{ role: 'user', content: prompt }],
        }),
      });
      const data = await res.json();
      if (data.error) throw new Error(data.error.message);
      return data.choices?.[0]?.message?.content || t.aiError;
    }
  }

  // ── Entry Point ──────────────────────────────────────────────────────────────

    // Wait for Angular to render tracking content, then inject
    try {
      await Promise.race([
        waitForElement('[class*="sendung"]', 15000),
        waitForElement('[class*="tracking"]', 15000),
        new Promise(resolve => setTimeout(resolve, 5000)),
      ]);
      await new Promise(r => setTimeout(r, 800));
    } catch (_) {}

    inject(snr);
  } // end runEnhancer

  // ── Kick off ─────────────────────────────────────────────────────────────────
  const initialSNR = getSNR();
  if (initialSNR) {
    lastSNR = initialSNR;
    runEnhancer(initialSNR);
  }

})();
