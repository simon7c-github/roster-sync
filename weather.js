/* Roster Sync — weather data (v0.5). Fetches Open-Meteo forecasts and typical-for-the-date values,
   keeps them in IndexedDB "roster-weather" so the last copy shows offline. All interpretation
   (tiers, windows, packing hints) is in core.js so it can be tested in Node. */
(function (root) {
  'use strict';
  const C = root.RosterCore;
  const FRESH_MS = 3 * 3600000; // refresh a forecast at most every 3 hours
  const RETRY_MS = 10 * 60000; // after a failed request, wait before trying again
  const S = { fc: {}, fcAt: {}, typ: {}, error: '', errorAt: 0, busy: false, failedTyp: {} };

  const db = (() => {
    let p = null; const mem = new Map();
    const open = () => p || (p = new Promise((res) => {
      try {
        const rq = indexedDB.open('roster-weather', 1);
        rq.onupgradeneeded = () => rq.result.createObjectStore('wx', { keyPath: 'key' });
        rq.onsuccess = () => res(rq.result); rq.onerror = () => res(null);
      } catch (e) { res(null); }
    }));
    return {
      all: async () => { const d = await open(); if (!d) return [...mem.values()]; return new Promise((res) => { const r = d.transaction('wx').objectStore('wx').getAll(); r.onsuccess = () => res(r.result || []); r.onerror = () => res([]); }); },
      put: async (rec) => { const d = await open(); if (!d) { mem.set(rec.key, rec); return; } return new Promise((res) => { const t = d.transaction('wx', 'readwrite'); t.objectStore('wx').put(rec); t.oncomplete = () => res(); t.onerror = () => res(); }); },
      clear: async () => { const d = await open(); mem.clear(); if (!d) return; return new Promise((res) => { const t = d.transaction('wx', 'readwrite'); t.objectStore('wx').clear(); t.oncomplete = () => res(); t.onerror = () => res(); }); },
    };
  })();

  async function load() {
    try {
      (await db.all()).forEach((r) => {
        if (r.key.startsWith('f|')) { S.fc[r.port] = r.data; S.fcAt[r.port] = r.at; }
        if (r.key.startsWith('t|') && r.range === C.typicalRange(Date.now()).start) S.typ[r.port] = r.data;
      });
    } catch (e) { /* storage unavailable: start empty */ }
  }

  async function getJson(url) {
    const r = await fetch(url, { cache: 'no-store' });
    if (!r.ok) { let why = ''; try { why = (await r.json()).reason || ''; } catch (e) { /* not JSON */ } throw new Error(`Weather service returned ${r.status}${why ? ': ' + why : ''}`); }
    return r.json();
  }

  // ports: airport codes needing a forecast. typicalPorts: codes needing typical-for-the-date values.
  // extra: the user's own coordinates. Returns true when anything new arrived.
  async function refresh(ports, typicalPorts, extra, force) {
    if (S.busy) return false;
    const now = Date.now();
    if (!force && S.error && now - S.errorAt < RETRY_MS) return false;
    const pts = (list) => list.map((c) => ({ c, p: C.portCoords(c, extra) })).filter((x) => x.p);
    const stale = pts([...new Set(ports)].filter((c) => force || !S.fcAt[c] || now - S.fcAt[c] > FRESH_MS));
    const range = C.typicalRange(now).start;
    const needTyp = pts([...new Set(typicalPorts)].filter((c) => !S.typ[c] && !S.failedTyp[c]));
    if (!stale.length && !needTyp.length) return false;
    S.busy = true; let changed = false;
    try {
      if (stale.length) {
        const list = C.parseForecast(await getJson(C.forecastUrl(stale.map((x) => x.p))));
        await Promise.all(stale.map(({ c }, i) => { if (!list[i]) return null; S.fc[c] = list[i]; S.fcAt[c] = now; return db.put({ key: 'f|' + c, port: c, at: now, data: list[i] }); }));
        changed = true;
      }
      if (needTyp.length) {
        try {
          const list = C.parseTypical(await getJson(C.typicalUrl(needTyp.map((x) => x.p), now)));
          await Promise.all(needTyp.map(({ c }, i) => { if (!list[i]) return null; S.typ[c] = list[i]; return db.put({ key: `t|${c}|${range}`, port: c, range, at: now, data: list[i] }); }));
          changed = true;
        } catch (e) { needTyp.forEach(({ c }) => { S.failedTyp[c] = true; }); throw e; }
      }
      S.error = '';
    } catch (e) {
      S.error = navigator.onLine === false ? 'You are offline.' : e instanceof TypeError || !(e && e.message) ? 'Weather service unreachable.' : e.message; S.errorAt = now;
    } finally { S.busy = false; }
    return changed;
  }

  root.RosterWeather = {
    load, refresh,
    forecast: (c) => S.fc[c] || null,
    typical: (c) => S.typ[c] || null,
    fetchedAt: (c) => S.fcAt[c] || 0,
    error: () => S.error,
    busy: () => S.busy,
    clear: async () => { await db.clear(); S.fc = {}; S.fcAt = {}; S.typ = {}; S.failedTyp = {}; },
  };
})(typeof window !== 'undefined' ? window : globalThis);
