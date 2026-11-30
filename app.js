/* Roster Sync — UI, local cache, Google Drive import and Google Calendar sync. */
(function () {
  'use strict';
  const C = window.RosterCore;
  const CFG = Object.assign({ mode: 'hosted', clientId: '', samples: [] }, window.ROSTER_CONFIG || {});
  const PREVIEW = CFG.mode === 'preview';
  const SCOPES = 'https://www.googleapis.com/auth/drive.readonly https://www.googleapis.com/auth/calendar';
  const $ = (s, el = document) => el.querySelector(s);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const BASE_OFF = 480; // SIN home base, UTC+8 (no daylight saving)
  // "Today" on the roster is the home-base (SIN) date, because WebCIS roster days are SIN dates.
  const todayIso = (off) => C.dateAt(Date.now(), off == null ? BASE_OFF : off);
  const fmtDate = (iso, opt) => { const [y, m, d] = iso.split('-').map(Number); const w = C.DOW_NAMES[C.dowOf(iso)]; return opt === 'long' ? `${w} ${d} ${MON[m - 1]} ${y}` : `${w} ${d} ${MON[m - 1]}`; };
  const fmtExport = (s) => { const [d, t] = s.split('T'); const [y, m, dd] = d.split('-').map(Number); return `${dd} ${MON[m - 1]} ${y} ${t}`; };
  const tzShort = (() => { try { return new Intl.DateTimeFormat(undefined, { timeZoneName: 'short' }).formatToParts(new Date()).find((p) => p.type === 'timeZoneName').value; } catch (e) { return ''; } })();
  const devFmt = new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const devTime = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const devDay = new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
  const devOff = (ms) => -new Date(ms).getTimezoneOffset();
  const devZone = (ms) => { try { return new Intl.DateTimeFormat(undefined, { timeZoneName: 'short' }).formatToParts(new Date(ms)).find((x) => x.type === 'timeZoneName').value; } catch (e) { return ''; } };
  const onBase = (ms, off) => devOff(ms) === (off == null ? BASE_OFF : off);
  const hm = (ms) => devTime.format(ms);
  // One instant: device time first; port-local and SIN time added only when they differ from it.
  function when(ms, portOff, port, baseOff, base, withDay) {
    const main = `${withDay ? devDay.format(ms) + ' ' : ''}${hm(ms)}`;
    const alt = [];
    if (port && portOff !== devOff(ms)) alt.push(`${C.clockAt(ms, portOff)} ${port} local`);
    if (base && port !== base && baseOff !== devOff(ms)) alt.push(`${C.clockAt(ms, baseOff)} ${base}`);
    return `${esc(main)}${alt.length ? ` <small class="alt">${esc(alt.join(' · '))}</small>` : ''}`;
  }
  const money = (cur, n) => `${cur} ${Number(n || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const fc = C.fmtClock;

  /* ---------- settings (localStorage, best effort) ---------- */
  const DEFAULTS = { clientId: CFG.clientId || '', folder: '', months: 12, reminder: 120, calName: 'Qantas Roster', calId: '', staff: '', lastDrive: '',
    mealRate: 150, mealCurrency: 'AUD', portRates: '', fx: '', miscSGD: 50, transportSGD: 25, mealsProvided: {}, airportLinks: '',
    // v0.5 weather and calendar links
    wxOn: true, wxProfile: 'tropical', wxCustom: { coat: 14, jacket: 22, layer: 26, rain: 40, uv: 8, gust: 40 }, wxTune: 0, wxFeedback: {}, airportCoords: '', calLinks: true };
  // "SYD = https://…" lines from Settings → { SYD: 'https://…' }
  const airportOverrides = () => Object.fromEntries(String(settings.airportLinks || '').split(/\n|,(?=\s*[A-Za-z]{3}\s*=)/).map((l) => l.split(/=(.*)/s).map((x) => (x || '').trim()))
    .filter(([k, v]) => /^[A-Za-z]{3}$/.test(k) && /^https:\/\/\S+$/.test(v)).map(([k, v]) => [k.toUpperCase(), v]));
  const allowCfg = () => ({
    mealRate: Number(settings.mealRate) || 0, mealCurrency: (settings.mealCurrency || 'AUD').toUpperCase(), fx: Number(settings.fx) || null,
    miscSGD: Number(settings.miscSGD) || 0, transportSGD: Number(settings.transportSGD) || 0, mealsProvided: settings.mealsProvided || {},
    portRates: Object.fromEntries(String(settings.portRates || '').split(/[,;\n]/).map((x) => x.split('=').map((y) => y.trim())).filter(([k, v]) => /^[A-Za-z]{3}$/.test(k || '') && v !== '' && !isNaN(Number(v))).map(([k, v]) => [k.toUpperCase(), Number(v)])),
  });
  const settings = Object.assign({}, DEFAULTS, (() => { try { return JSON.parse(localStorage.getItem('rq.settings') || '{}'); } catch (e) { return {}; } })());
  const saveSettings = () => { try { localStorage.setItem('rq.settings', JSON.stringify(settings)); } catch (e) { /* storage blocked */ } };
  // v0.5.1: the meal default went from AUD 50 to 150 (company rate for Australian layovers). Move devices still on the old default, once.
  if (!settings.meal150) { if (Number(settings.mealRate) === 50) settings.mealRate = 150; settings.meal150 = true; saveSettings(); }

  /* ---------- weather (v0.5) ---------- */
  const W = window.RosterWeather || null;
  const coordOverrides = () => C.parseCoordLines(settings.airportCoords);
  const wxCfg = () => ({ profile: settings.wxProfile, custom: settings.wxCustom, tune: settings.wxTune });
  const wxOn = () => !!(W && settings.wxOn);
  const calLinks = () => (settings.calLinks ? { appUrl: PREVIEW ? '' : location.origin + location.pathname, weather: true } : null);
  // Ports needing data: stays in current and future bid periods (forecast), and those beyond the 16-day forecast (typical).
  function wxNeeds() {
    const now = Date.now(), ports = new Set(), typ = new Set();
    S.periods.forEach((p) => {
      const r = p.latest; ports.add(r.base);
      r.trips.forEach((t) => C.tripStays(t, r.base).forEach((st) => {
        if (st.toMs < now - 86400000) return;
        if (st.fromMs - now < 16 * 86400000) ports.add(st.port);
        if (st.toMs - now > 15 * 86400000) typ.add(st.port);
      }));
    });
    return { ports: [...ports], typical: [...typ] };
  }
  async function refreshWeather(force) {
    if (!wxOn()) return;
    const n = wxNeeds(); if (!n.ports.length) return;
    const changed = await W.refresh(n.ports, n.typical, coordOverrides(), force);
    if (changed || force) render();
  }
  const wxStay = (st) => C.wxSummary(st, W.forecast(st.port), W.typical(st.port), Date.now());
  const wxRef = (r) => C.wxReference(W.forecast(r.base), Date.now());
  const WX_ICON = {
    clear: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    partly: '<circle cx="8" cy="8" r="3"/><path d="M8 2v1.5M2 8h1.5M3.8 3.8l1 1M12.2 3.8l-1 1"/><path d="M9 20a3.5 3.5 0 1 1 1.2-6.8A4.5 4.5 0 0 1 18.5 15 2.5 2.5 0 0 1 18 20z"/>',
    cloudy: '<path d="M7 18a4 4 0 1 1 1-7.9A5 5 0 0 1 17.5 11 3.5 3.5 0 0 1 17 18z"/>',
    fog: '<path d="M4 9h16M3 13h18M5 17h14"/>',
    drizzle: '<path d="M7 14a4 4 0 1 1 1-7.9A5 5 0 0 1 17.5 7 3.5 3.5 0 0 1 17 14z"/><path d="M9 17v1M13 17v1M17 17v1"/>',
    rain: '<path d="M7 14a4 4 0 1 1 1-7.9A5 5 0 0 1 17.5 7 3.5 3.5 0 0 1 17 14z"/><path d="M8 17l-1 3M12 17l-1 3M16 17l-1 3"/>',
    snow: '<path d="M7 14a4 4 0 1 1 1-7.9A5 5 0 0 1 17.5 7 3.5 3.5 0 0 1 17 14z"/><path d="M8 18h.01M12 20h.01M16 18h.01"/>',
    storm: '<path d="M7 14a4 4 0 1 1 1-7.9A5 5 0 0 1 17.5 7 3.5 3.5 0 0 1 17 14z"/><path d="M12 14l-2 4h3l-2 4"/>',
    temp: '<path d="M14 14.8V5a2 2 0 0 0-4 0v9.8a4 4 0 1 0 4 0z"/>',
  };
  const wxIcon = (g, cls) => `<svg class="${cls || 'wx-ic'}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" ${g ? `role="img" aria-label="${esc(C.WX_GROUP_LABEL[g] || '')}"` : 'aria-hidden="true"'}>${WX_ICON[g] || WX_ICON.temp}</svg>`;
  const TIER_TEXT = { forecast: 'Forecast', outlook: 'Outlook', trend: 'Trend · low confidence', typical: 'Typical for these dates' };
  const aheadText = (ms) => { const d = Math.round((ms - Date.now()) / 86400000); return d <= 0 ? 'now' : d === 1 ? '1 day ahead' : `${d} days ahead`; };
  const agoText = (ms) => { const m = Math.round((Date.now() - ms) / 60000); return m < 2 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`; };
  // The stay whose weather sums up a trip day in the grid: the last one shown for that day.
  function dayWx(r, t, date) {
    if (!wxOn()) return null;
    const st = C.dayStays(t, date, r.base).pop(); if (!st) return null;
    const w = wxStay(st); return w.tier ? w : null;
  }
  const wxChip = (w) => (w ? `<span class="wx-chip" title="${esc(`${w.port}: ${TIER_TEXT[w.tier]}`)}">${wxIcon(w.group)}${w.tier === 'typical' ? '~' : ''}${w.high}°</span>` : '');

  function wxSection(r, t, date) {
    if (!W) return '';
    if (!settings.wxOn) return '<p class="note">Weather is off. Turn it on in Settings.</p>';
    const stays = C.dayStays(t, date, r.base); if (!stays.length) return '';
    const prof = C.wxProfile(wxCfg()), ref = wxRef(r), now = Date.now();
    const all = C.tripStays(t, r.base).map((st) => { const w = wxStay(st); return { st, w, hints: C.wxHints(w, prof, ref) }; });
    const pack = C.wxPackingLine(all.filter((x) => x.st.toMs >= now && x.w.tier).map((x) => ({ port: x.st.port, hints: x.hints })));
    const likely = all.some((x) => x.st.toMs >= now && x.hints.likely && x.hints.items.length);
    const xo = coordOverrides();
    const cards = stays.map((st) => {
      const x = all.find((y) => y.st.key === st.key), w = x.w, hn = x.hints, a = C.airports()[st.port];
      const span = st.kind === 'layover' ? `${C.DOW_NAMES[C.dowOf(C.dateAt(st.fromMs, st.off))]} ${C.clockAt(st.fromMs, st.off)} → ${C.DOW_NAMES[C.dowOf(C.dateAt(st.toMs, st.off))]} ${C.clockAt(st.toMs, st.off)} ${st.port} time`
        : `Turnaround · arrives ${C.clockAt(st.arrMs, st.off)} ${st.port} time`;
      const title = `${esc(st.port)} · ${st.kind === 'layover' ? (st.fromMs > now ? `arrive ${C.clockAt(st.arrMs, st.off)}` : 'layover') : 'arrival'}`;
      let body;
      if (st.toMs < now) {
        const fb = settings.wxFeedback[st.key];
        body = now - st.toMs < 14 * 86400000 ? `<div class="wx-fb"><span>How did ${esc(st.port)} feel compared with the hints?</span>${fb ? `<b>${esc({ colder: 'Felt colder', right: 'About right', warmer: 'Felt warmer' }[fb])}</b> · thanks` : ['colder', 'right', 'warmer'].map((c) => `<button class="btn small" data-wxfb="${esc(st.key)}|${c}">${{ colder: 'Felt colder', right: 'About right', warmer: 'Felt warmer' }[c]}</button>`).join('')}</div>` : '<p class="note">Past stay.</p>';
      } else if (!w.tier) {
        body = `<p class="note">${C.portCoords(st.port, xo) ? (W.error() ? `No weather yet: ${esc(W.error())}` : 'Weather not loaded yet.') : `No coordinates for ${esc(st.port)}. Add them in Settings → Weather.`}</p>`;
      } else {
        const fig = (lab, val) => `<span><span class="muted">${lab}</span><b>${val}</b></span>`;
        body = `<div class="wx-figs">${fig(w.tier === 'typical' ? 'Avg high / low' : 'High / low', `${w.high}° / ${w.low}°`)}${fig('Feels like', `${w.feelsLow}°${w.feelsHigh != null && w.feelsHigh - w.feelsLow >= 4 ? `–${w.feelsHigh}°` : ''}`)}${
          w.rain != null ? fig(w.rainKind === 'days' ? 'Rain days' : 'Rain chance', `${w.rain}%`) : fig('Rain', '—')}${w.gust != null ? fig('Gusts', `${w.gust} km/h`) : ''}${w.uv != null ? fig('UV max', String(w.uv)) : ''}${
          hn.diff != null ? fig('vs SIN', `${hn.diff > 0 ? '−' : '+'}${Math.abs(hn.diff)}°`) : ''}</div>
          <div class="wx-hints">${hn.likely && hn.items.length ? '<span class="wx-likely">Likely</span>' : ''}${hn.items.map((h) => `<span class="wx-hint">${esc(h.text)}</span>`).join('')}${hn.drop ? `<span class="wx-hint warn">${esc(hn.drop)}</span>` : ''}${!hn.items.length && !hn.drop ? '<span class="muted" style="font-size:.85rem">No extra clothing needed</span>' : ''}</div>
          ${w.partial ? '<p class="note">The forecast covers only the start of this stay.</p>' : ''}`;
      }
      const tierPill = w.tier && st.toMs >= now ? `<span class="wx-tier t-${w.tier}">${esc(TIER_TEXT[w.tier])}${w.tier === 'typical' ? ` · ${w.years}-yr avg` : ` · ${aheadText(st.fromMs)}`}</span>` : '';
      return `<div class="wx-card"><div class="wx-card-head">${wxIcon(w.tier ? w.group : null, 'wx-ic big')}<div style="min-width:0;flex:1"><b class="wx-port">${title}</b><span class="wx-span mono">${esc(span)}</span>${tierPill}</div></div>${body}
        <a class="flink" href="${esc(C.weatherSearchUrl(st.port))}" target="_blank" rel="noopener noreferrer">Forecast on Google${a ? '' : ` (${esc(st.port)})`}<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></a></div>`;
    }).join('');
    const at = Math.max(0, ...stays.map((st) => W.fetchedAt(st.port)));
    const prName = settings.wxProfile === 'custom' ? 'Custom' : (C.WX_PROFILES[settings.wxProfile] || C.WX_PROFILES.tropical).label.replace(/ \(.*/, '');
    return `<section class="wx" aria-label="Weather and packing"><div class="wx-head"><h4>Weather &amp; packing</h4><button class="btn small" data-act="wx-refresh" ${W.busy() ? 'disabled' : ''}>Refresh</button></div>
      ${pack ? `<div class="wx-pack"><span class="label">Pack for ${esc(t.pattern)}${likely ? ' · likely' : ''}</span><span>${esc(pack)}.</span></div>` : ''}${cards}
      <p class="note wx-foot">${at ? `Updated ${esc(agoText(at))}` : 'Not updated yet'}${W.error() && at ? ` · ${esc(W.error())} Showing the saved copy.` : ''} · Profile: ${esc(prName)}${prof.tune ? ` (${prof.tune > 0 ? '+' : ''}${prof.tune}° from your feedback)` : ''} · <a href="${C.WX_ATTRIBUTION.url}" target="_blank" rel="noopener noreferrer">${esc(C.WX_ATTRIBUTION.text)}</a></p></section>`;
  }
  // Next duty card: expected conditions on landing for the next flight.
  function wxArrival(r, t, s) {
    if (!wxOn()) return '';
    const i = t.sectors.indexOf(s); const st = C.tripStays(t, r.base).find((x) => x.sector === i); if (!st) return '';
    const w = wxStay(st); if (!w.tier) return '';
    const hn = C.wxHints(w, C.wxProfile(wxCfg()), wxRef(r));
    return `<p class="nd-wx">${wxIcon(w.group)}<span><b>${esc(st.port)}</b> ${esc(TIER_TEXT[w.tier].toLowerCase())}: ${w.low}–${w.high}°, feels like ${w.feelsLow}°${w.rain != null ? `, ${w.rainKind === 'days' ? 'rain days' : 'rain'} ${w.rain}%` : ''}${hn.items.length ? ` · ${hn.likely ? 'likely ' : ''}${esc(hn.items.map((h) => h.text.toLowerCase()).join(', '))}` : ''}</span></p>`;
  }

  /* ---------- appearance: System / Light / Dark (per device) ---------- */
  const THEMES = [
    ['system', 'System', '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/></svg>'],
    ['light', 'Light', '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>'],
    ['dark', 'Dark', '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>'],
  ];
  let theme = (() => { try { return localStorage.getItem('rq.theme') || 'system'; } catch (e) { return 'system'; } })();
  function applyTheme() {
    const root = document.documentElement;
    if (theme === 'light' || theme === 'dark') root.setAttribute('data-theme', theme); else root.removeAttribute('data-theme');
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', getComputedStyle(document.body).getPropertyValue('--surface').trim() || '#ffffff');
    const sw = document.getElementById('theme-switch');
    if (sw) sw.innerHTML = THEMES.map(([v, l, i]) => `<button type="button" role="radio" aria-checked="${theme === v}" data-theme-set="${v}" title="${l}">${i}<span>${l}</span></button>`).join('');
  }
  function setTheme(v) { theme = v; try { localStorage.setItem('rq.theme', v); } catch (e) { /* storage blocked */ } applyTheme(); if (S.view === 'settings') render(); }

  /* ---------- file cache (IndexedDB, falls back to memory) ---------- */
  const store = (() => {
    let dbp = null; const mem = new Map();
    const open = () => dbp || (dbp = new Promise((res) => {
      try {
        const rq = indexedDB.open('roster-sync', 1);
        rq.onupgradeneeded = () => rq.result.createObjectStore('files', { keyPath: 'key' });
        rq.onsuccess = () => res(rq.result); rq.onerror = () => res(null);
      } catch (e) { res(null); }
    }));
    const tx = async (mode, fn) => { const db = await open(); if (!db) { const r = fn(null); return r && typeof r === 'object' && 'result' in r ? r.result : r; } return new Promise((res, rej) => { const t = db.transaction('files', mode); const r = fn(t.objectStore('files')); t.oncomplete = () => res(r && r.result); t.onerror = () => rej(t.error); }); };
    return {
      all: () => tx('readonly', (s) => (s ? s.getAll() : { result: [...mem.values()] })),
      put: (rec) => tx('readwrite', (s) => (s ? s.put(rec) : (mem.set(rec.key, rec), null))),
      clear: () => tx('readwrite', (s) => (s ? s.clear() : (mem.clear(), null))),
    };
  })();

  /* ---------- state ---------- */
  const S = {
    view: 'roster', files: [], rosters: [], errors: [], periods: [], staffList: [],
    periodKey: null, exportIdx: null, date: null, openRow: null, cmp: null, sheet: false,
    token: null, tokenExp: 0, gis: null, busy: '', plan: null, progress: 0, confirmClear: false, drag: false,
  };

  function rebuild() {
    S.errors = []; const rosters = [];
    S.files.forEach((f) => { try { rosters.push(C.parseRoster(f.text, f.name)); } catch (e) { S.errors.push(`${f.name}: ${e.message}`); } });
    S.rosters = rosters;
    const staff = {}; rosters.forEach((r) => { staff[r.staffNo] = staff[r.staffNo] && staff[r.staffNo].exportedAt > r.exportedAt ? staff[r.staffNo] : r; });
    S.staffList = Object.values(staff).sort((a, b) => b.exportedAt.localeCompare(a.exportedAt)).map((r) => ({ staffNo: r.staffNo, name: r.name }));
    if (!S.staffList.some((s) => s.staffNo === settings.staff)) settings.staff = S.staffList.length ? S.staffList[0].staffNo : '';
    const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - Number(settings.months));
    const cutoff = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
    S.periods = C.buildLibrary(rosters.filter((r) => r.staffNo === settings.staff)).filter((p) => p.startDate >= cutoff);
    if (!S.periods.some((p) => key(p) === S.periodKey)) {
      const t = todayIso();
      const cur = S.periods.find((p) => p.startDate <= t && p.endDate >= t) || S.periods.filter((p) => p.startDate > t).pop() || S.periods[0];
      S.periodKey = cur ? key(cur) : null; S.exportIdx = null; S.date = null; S.cmp = null;
    }
  }
  const key = (p) => `${p.staffNo}|${p.bidPeriod}`;
  const period = () => S.periods.find((p) => key(p) === S.periodKey) || null;
  const expIdx = (p) => (S.exportIdx == null || S.exportIdx >= p.exports.length ? p.exports.length - 1 : S.exportIdx);

  async function addFiles(list, source) {
    let added = 0, dup = 0, bad = 0;
    for (const f of list) {
      const text = f.text != null ? f.text : await f.file.text();
      try { C.parseRoster(text, f.name); } catch (e) { bad++; S.errors.push(`${f.name}: ${e.message}`); continue; }
      const k = C.hashStr(text) + '-' + text.length;
      if (S.files.some((x) => x.key === k)) { dup++; continue; }
      const rec = Object.assign({ key: k, name: f.name, text, source, addedAt: new Date().toISOString() }, f.meta || {});
      S.files.push(rec); if (source !== 'sample') { try { await store.put(rec); } catch (e) { /* cache unavailable */ } }
      added++;
    }
    return { added, dup, bad };
  }

  /* ---------- Google: sign-in, Drive, Calendar ---------- */
  function loadGis() {
    if (PREVIEW) return Promise.reject(new Error('Google sign-in only works on the hosted app.'));
    if (window.google && google.accounts && google.accounts.oauth2) return Promise.resolve();
    return new Promise((res, rej) => {
      const s = document.createElement('script'); s.src = 'https://accounts.google.com/gsi/client'; s.async = true;
      s.onload = () => res(); s.onerror = () => rej(new Error('Could not load Google sign-in. Check your connection.'));
      document.head.appendChild(s);
    });
  }
  // Must be called at the start of a click handler so the sign-in popup is allowed.
  function ensureToken() {
    if (S.token && Date.now() < S.tokenExp - 60000) return Promise.resolve(S.token);
    if (!settings.clientId) return Promise.reject(new Error('Add your Google client ID in Settings first.'));
    if (!(window.google && google.accounts && google.accounts.oauth2)) return Promise.reject(new Error('Google sign-in is still loading. Try again in a moment.'));
    return new Promise((res, rej) => {
      const client = google.accounts.oauth2.initTokenClient({
        client_id: settings.clientId, scope: SCOPES,
        callback: (r) => {
          if (r.error) return rej(new Error(r.error_description || r.error));
          if (!google.accounts.oauth2.hasGrantedAllScopes(r, ...SCOPES.split(' '))) return rej(new Error('Both Drive and Calendar access are needed. Tick both boxes when Google asks.'));
          S.token = r.access_token; S.tokenExp = Date.now() + (Number(r.expires_in) || 3600) * 1000; render(); res(S.token);
        },
        error_callback: (e) => rej(new Error(e && e.type === 'popup_closed' ? 'Sign-in window was closed.' : 'Sign-in failed or the popup was blocked.')),
      });
      try { client.requestAccessToken({ prompt: settings.granted ? '' : 'consent' }); settings.granted = true; saveSettings(); } catch (e) { rej(e); }
    });
  }
  async function gapi(method, url, body, tries = 0) {
    const r = await fetch(url, { method, headers: Object.assign({ Authorization: 'Bearer ' + S.token }, body ? { 'Content-Type': 'application/json' } : {}), body: body ? JSON.stringify(body) : undefined });
    if ((r.status === 429 || r.status === 403 || r.status >= 500) && tries < 4) {
      const txt = r.status === 403 ? await r.clone().text() : '';
      if (r.status !== 403 || /rateLimit|userRateLimit/i.test(txt)) { await new Promise((ok) => setTimeout(ok, 800 * 2 ** tries)); return gapi(method, url, body, tries + 1); }
    }
    if (r.status === 401) { S.token = null; render(); throw new Error('Google session expired. Tap Connect Google again.'); }
    if (!r.ok) { const e = new Error(`Google ${method} failed (${r.status}): ${(await r.text()).slice(0, 200)}`); e.status = r.status; throw e; }
    if (r.status === 204) return null;
    const ct = r.headers.get('content-type') || '';
    return ct.includes('json') ? r.json() : r.text();
  }
  const folderId = () => { const m = /folders\/([A-Za-z0-9_-]+)/.exec(settings.folder) || /[?&]id=([A-Za-z0-9_-]+)/.exec(settings.folder); return m ? m[1] : settings.folder.trim(); };

  async function driveRefresh() {
    const fid = folderId(); if (!fid) throw new Error('Set the Google Drive folder link in Settings first.');
    S.busy = 'Checking Google Drive…'; render();
    let files = [], page = '';
    do {
      const q = encodeURIComponent(`'${fid}' in parents and trashed = false and mimeType != 'application/vnd.google-apps.folder'`);
      const res = await gapi('GET', `https://www.googleapis.com/drive/v3/files?q=${q}&pageSize=1000&fields=nextPageToken,files(id,name,md5Checksum,modifiedTime,size)${page ? '&pageToken=' + page : ''}&supportsAllDrives=true&includeItemsFromAllDrives=true`);
      files = files.concat(res.files || []); page = res.nextPageToken || '';
    } while (page);
    const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - Number(settings.months) - 2);
    const cutoff = d.toISOString().slice(0, 10);
    const wanted = files.filter((f) => /\.txt$/i.test(f.name) || /webcis/i.test(f.name)).filter((f) => {
      const m = /_(\d{2})(\d{2})(\d{4})\b/.exec(f.name); return !m || `${m[3]}-${m[2]}-${m[1]}` >= cutoff;
    });
    const known = new Set(S.files.filter((x) => x.driveId).map((x) => x.driveId + ':' + x.md5));
    const todo = wanted.filter((f) => !known.has(f.id + ':' + f.md5Checksum));
    const got = [];
    for (let i = 0; i < todo.length; i++) {
      S.busy = `Downloading ${i + 1} of ${todo.length}…`; render();
      const text = await gapi('GET', `https://www.googleapis.com/drive/v3/files/${todo[i].id}?alt=media&supportsAllDrives=true`);
      got.push({ name: todo[i].name, text: String(text), meta: { driveId: todo[i].id, md5: todo[i].md5Checksum } });
    }
    const r = await addFiles(got, 'drive');
    settings.lastDrive = new Date().toISOString(); saveSettings(); S.busy = ''; rebuild();
    return `${files.length} file${files.length === 1 ? '' : 's'} in folder · ${r.added} new roster${r.added === 1 ? '' : 's'}${r.bad ? ` · ${r.bad} not readable` : ''}`;
  }

  async function ensureCalendar() {
    if (settings.calId) {
      try { await gapi('GET', `https://www.googleapis.com/calendar/v3/users/me/calendarList/${encodeURIComponent(settings.calId)}`); return settings.calId; } catch (e) { if (e.status !== 404) throw e; }
    }
    let page = '', found = null;
    do {
      const res = await gapi('GET', `https://www.googleapis.com/calendar/v3/users/me/calendarList?maxResults=250${page ? '&pageToken=' + page : ''}`);
      found = (res.items || []).find((c) => c.summary === settings.calName && c.accessRole === 'owner'); page = res.nextPageToken || '';
    } while (!found && page);
    if (!found) found = await gapi('POST', 'https://www.googleapis.com/calendar/v3/calendars', { summary: settings.calName, description: 'Crew roster synced from WebCIS exports by Roster Sync. Events here are added, changed and removed automatically.', timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Singapore' });
    settings.calId = found.id; saveSettings(); return found.id;
  }

  async function checkPlan(p) {
    S.busy = 'Reading your roster calendar…'; S.plan = null; render();
    const cal = await ensureCalendar();
    const desired = C.eventPlan(p.latest, { reminderMin: Number(settings.reminder), links: calLinks() });
    let existing = [], page = '';
    do {
      const q = `privateExtendedProperty=${encodeURIComponent('rqBid=' + p.bidPeriod)}&privateExtendedProperty=${encodeURIComponent('rqStaff=' + p.staffNo)}`;
      const res = await gapi('GET', `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(cal)}/events?${q}&showDeleted=true&maxResults=2500&fields=nextPageToken,items(id,status,summary,start,end,extendedProperties)${page ? '&pageToken=' + page : ''}`);
      existing = existing.concat(res.items || []); page = res.nextPageToken || '';
    } while (page);
    S.plan = { key: key(p), cal, plan: C.syncPlan(desired, existing), at: Date.now(), export: p.latest.id };
    S.busy = ''; render();
  }

  async function applyPlan() {
    const { cal, plan } = S.plan; const base = `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(cal)}/events`;
    const ops = [
      ...plan.create.map((e) => async () => { try { await gapi('POST', base, e); } catch (x) { if (x.status !== 409) throw x; await gapi('PUT', `${base}/${e.id}`, Object.assign({ status: 'confirmed' }, e)); } }),
      ...plan.update.map((e) => () => gapi('PUT', `${base}/${e.id}`, Object.assign({ status: 'confirmed' }, e))),
      ...plan.remove.map((e) => async () => { try { await gapi('DELETE', `${base}/${e.id}`); } catch (x) { if (x.status !== 404 && x.status !== 410) throw x; } }),
    ];
    let done = 0; const fails = []; S.progress = 0;
    const worker = async () => { while (ops.length) { const op = ops.shift(); try { await op(); } catch (e) { fails.push(e.message); } done++; S.progress = done; S.busy = `Updating calendar ${done} of ${S.plan.total}…`; renderProgress(); } };
    S.plan.total = ops.length; S.busy = 'Updating calendar…'; render();
    await Promise.all([worker(), worker(), worker(), worker()]);
    S.busy = '';
    if (fails.length) throw new Error(`${fails.length} change${fails.length > 1 ? 's' : ''} failed. First error: ${fails[0]}`);
    return done;
  }

  /* ---------- rendering ---------- */
  const ICONS = {
    roster: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="17" rx="2"/><path d="M3 9h18M8 2v4M16 2v4"/></svg>',
    changes: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 7h13l-3-3M20 17H7l3 3"/></svg>',
    history: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
    rules: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6z"/><path d="M8.5 12l2.5 2.5 4.5-5"/></svg>',
    sync: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 12a8 8 0 0 1-14 5.3M4 12a8 8 0 0 1 14-5.3M18 3v4h-4M6 21v-4h4"/></svg>',
    pay: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="6" width="20" height="13" rx="2"/><path d="M2 10h20M16 15h2"/></svg>',
    settings: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
  };
  const TAG_TEXT = { added: 'Added', removed: 'Removed', changed: 'Changed', retimed: 'Retimed', renamed: 'Renamed' };
  const tag = (t) => `<span class="tag chg-${t}">${TAG_TEXT[t] || t}</span>`;

  function render() {
    const p = period();
    const latestDiff = p && p.history[p.history.length - 1].diff;
    $('#crew').textContent = p ? `${p.name} · ${p.staffNo}` : '';
    const pill = $('#status');
    if (PREVIEW) { pill.className = 'pill warn'; pill.innerHTML = '<span class="dot"></span>Preview · sample exports'; }
    else if (S.token) { pill.className = 'pill ok'; pill.innerHTML = '<span class="dot"></span>Google connected'; }
    else { pill.className = 'pill'; pill.innerHTML = '<span class="dot"></span>Not connected'; }
    const ruleFails = p ? p.latest.checks.filter((c) => !c.ok).length : 0;
    $('#tabs').innerHTML = [['roster', 'Roster'], ['changes', 'Changes'], ['history', 'History'], ['pay', 'Allowances'], ['rules', 'Rules'], ['sync', 'Sync'], ['settings', 'Settings']].map(([v, l]) => {
      const n = v === 'changes' && latestDiff ? latestDiff.trips.length + latestDiff.header.length : 0;
      const warn = v === 'rules' && ruleFails;
      return `<button role="tab" data-view="${v}" aria-selected="${S.view === v}" class="${warn ? 'tab-warn' : ''}" ${warn ? `aria-label="Rules, ${ruleFails} warning${ruleFails > 1 ? 's' : ''}"` : ''}>${ICONS[v]}<span>${l}</span>${n ? `<span class="count">${n}</span>` : ''}${warn ? `<span class="count warn">${ruleFails}</span>` : ''}</button>`;
    }).join('');
    const views = { roster: viewRoster, changes: viewChanges, history: viewHistory, pay: viewPay, rules: viewRules, sync: viewSync, settings: viewSettings };
    $('#view').innerHTML = views[S.view]();
  }
  function renderProgress() { const b = $('#prog i'); if (b && S.plan && S.plan.total) b.style.width = `${(100 * S.progress) / S.plan.total}%`; const t = $('#prog-label'); if (t) t.textContent = S.busy; }

  function emptyState() {
    return `<div class="empty-state"><h2>No rosters loaded yet</h2><p>${PREVIEW ? 'Add WebCIS export files to see your roster.' : 'Connect Google and pick your WebCIS folder on the Sync tab, or add export files from this device.'}</p>
      <p style="margin-top:14px"><button class="btn primary" data-view="sync">Go to Sync</button></p></div>`;
  }

  function periodPicker(p, withExport, withToday) {
    const opts = S.periods.map((x) => `<option value="${esc(key(x))}" ${key(x) === S.periodKey ? 'selected' : ''}>BP ${esc(x.bidPeriod)} · ${fmtDate(x.startDate)} – ${fmtDate(x.endDate)}</option>`).join('');
    const staff = S.staffList.length > 1 ? `<div class="field"><label class="label" for="pick-staff">Crew member</label><select id="pick-staff">${S.staffList.map((s) => `<option value="${esc(s.staffNo)}" ${s.staffNo === settings.staff ? 'selected' : ''}>${esc(s.name)} (${esc(s.staffNo)})</option>`).join('')}</select></div>` : '';
    const ex = withExport ? `<div class="field"><label class="label" for="pick-export">As of export</label><select id="pick-export">${p.exports.map((e, i) => `<option value="${i}" ${i === expIdx(p) ? 'selected' : ''}>${fmtExport(e.exportedAt)}${i === p.exports.length - 1 ? ' (latest)' : ''}</option>`).join('')}</select></div>` : '';
    const td = withToday ? `<button class="btn today-btn" data-act="today"><span class="sw today"></span>Today</button>` : '';
    return `<div class="toolbar">${staff}<div class="field"><label class="label" for="pick-period">Bid period</label><select id="pick-period">${opts}</select></div>${ex}${td}</div>`;
  }

  const KIND_SUB = { available: 'Available', off: 'Day off', reserve: 'Reserve', leave: 'Leave', fail: 'Failed obligation', other: 'Unrecognised code', blank: '' };
  function dayView(r, d) {
    const t = d.tripIndex != null ? r.trips[d.tripIndex] : null;
    const info = { kind: d.kind, code: d.code || '—', sub: '', sub2: '', pos: '', line: '' };
    if (t) {
      const di = t.dayInfo.find((x) => x.date === d.date); const first = di.n === 1, last = di.n === di.of;
      info.pos = first && last ? 'trip-start trip-end' : first ? 'trip-start' : last ? 'trip-end' : 'trip-mid';
      info.sub = first ? `Rpt ${hm(t.reportMs)}` : last ? `Off ${hm(t.signOffMs)}` : di.label;
      info.mono = first || last; info.sub2 = first || last ? di.label : '';
      const deps = t.sectors.filter((s) => s.depDate === d.date);
      info.line = deps.map((s) => `${s.flight} ${s.from}→${s.to} rpt ${hm(s.reportMs)}`).join(', ') || di.label;
    } else if (d.kind === 'standby') {
      info.sub = d.standby ? `${hm(d.standby.startMs)}–${hm(d.standby.endMs)}` : 'Standby'; info.mono = !!d.standby;
      info.line = d.info.label + (d.standby && d.info.times === 'file' ? ` ${hm(d.standby.startMs)}–${hm(d.standby.endMs)}` : '');
    } else {
      info.sub = KIND_SUB[d.kind] || '';
      info.line = d.info ? d.info.label : d.kind === 'other' ? 'Unrecognised duty code' : '';
    }
    if (d.reserve && d.code !== 'R-') info.sub2 = `Reserve ${d.reserve.n}/${d.reserve.of}`;
    if (d.code === 'R-') { info.sub = 'Reserve 1/7'; info.sub2 = `to ${fmtDate(d.reserve.end)}`; info.line = `Reserve block ${fmtDate(d.reserve.start)} – ${fmtDate(d.reserve.end)}`; }
    if (d.reserve) info.reserve = d.reserve.n === 1 ? 'res-start' : d.reserve.n === d.reserve.of ? 'res-end' : 'res-mid';
    return info;
  }

  // "⤷ SR 11:30–19:25": a call-out recorded in the export itself (stays after later exports, unlike the change marker)
  const coLine = (d) => { const c = d.calledOut; if (!c) return ''; const sb = c.standby; return `⤷ ${c.code}${sb ? ` ${hm(sb.startMs)}–${hm(sb.endMs)}` : ''}`; };
  function cellHtml(r, d, diff, today) {
    const v = dayView(r, d), ch = diff && diff.days[d.date];
    const was = ch && ch.was && ch.was !== d.code ? `<span class="was">${esc(ch.was)}</span>` : '';
    const co = coLine(d);
    const isToday = d.date === today;
    return `<button class="cell k-${v.kind} ${v.pos} ${v.reserve || ''} ${ch ? 'chg chg-' + ch.type : ''} ${isToday ? 'is-today' : ''}" data-date="${d.date}" ${isToday ? 'id="today-cell"' : ''} aria-pressed="${d.date === S.date}" aria-label="${esc(fmtDate(d.date))}${isToday ? ' (today)' : ''} ${esc(v.code)} ${esc(v.line)}">
      <span class="d"><span>${Number(d.date.slice(8))}${isToday ? ' <b class="today-tag">Today</b>' : ''}</span>${was || (d.tripIndex != null ? wxChip(dayWx(r, r.trips[d.tripIndex], d.date)) : '')}</span>
      <span class="code">${esc(v.code)}</span>${co ? `<span class="sub from">${esc(co)}</span>` : ''}<span class="sub ${v.mono ? 'mono' : ''}">${esc(v.sub)}</span>${v.sub2 && !co ? `<span class="sub">${esc(v.sub2)}</span>` : ''}
      ${ch ? tag(ch.type) : ''}</button>`;
  }

  function todayNote(p) {
    const t = todayIso();
    if (t >= p.startDate && t <= p.endDate) return '';
    const other = S.periods.find((x) => t >= x.startDate && t <= x.endDate);
    const where = t < p.startDate ? `before BP ${p.bidPeriod} (starts ${fmtDate(p.startDate)})` : `after BP ${p.bidPeriod} (ended ${fmtDate(p.endDate)})`;
    return `<p class="today-note">Today, ${esc(fmtDate(t))}, is ${esc(where)}.${other ? ` <button class="btn small" data-act="today">Go to BP ${esc(other.bidPeriod)}</button>` : ' No loaded bid period covers today.'}</p>`;
  }

  const RULE_INFO = {
    xdays: 'At least 16 days off (X or RX) per 56-day roster period, scaled for shorter periods.',
    duty: 'Each duty, report to sign-off, within the planned limit for its type: single sector 24:00, multi-sector 18:00, operate-to-deadhead 26:00, deadhead-to-operate 18:00, pure deadhead 26:00.',
    rest: 'After each pattern ending in Singapore, rest before the next pattern or standby: 12:00 after a duty up to 14:00 or a deadhead, 16:00 after 14:01–18:00, 22:00 after more than 18:00. Duty length is the last duty back into Singapore.',
  };
  function viewRules() {
    const p = period(); if (!p) return banners() + emptyState();
    const r = p.latest, bad = r.checks.filter((c) => !c.ok);
    let html = banners() + periodPicker(p, false);
    html += `<p class="note" style="margin:-4px 0 12px">Advisory checks of the latest export (${esc(fmtExport(r.exportedAt))}) against the corporate rostering document, using planned times. They never block a calendar sync.</p>`;
    html += `<div class="summary-line">${bad.length ? `<span class="tag chg-removed">${bad.length} warning${bad.length > 1 ? 's' : ''}</span>` : `<span class="tag chg-added">All ${r.checks.length} checks passed</span>`}</div><div class="cards">`;
    r.checks.forEach((c) => {
      html += `<div class="card rule ${c.ok ? 'chg-added' : 'chg-removed'}"><div class="card-head"><span class="tag">${c.ok ? 'Passed' : 'Warning'}</span><h3>${esc(c.rule)}</h3></div><p class="rule-text">${esc(c.text)}</p><p class="note">${esc(RULE_INFO[c.id] || '')}</p></div>`;
    });
    return html + '</div>';
  }

  function linksHtml(s) {
    const L = C.flightLinks(s, airportOverrides(), Date.now());
    return `<div class="flinks" aria-label="Live flight information for ${esc(s.flight)}">${L.map((l) => `<a class="flink ${l.source === 'fallback' ? 'fallback' : ''}${l.copy ? ' seat' : ''}" href="${esc(l.url)}" target="_blank" rel="noopener noreferrer" ${l.note ? `title="${esc(l.note)}"` : ''}${l.copy ? ` data-copy="${esc(l.copy)}" data-fdate="${esc(l.date || '')}"` : ''}>${esc(l.label)}<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></a>`).join('')}</div>`;
  }
  const relDays = (fromIso, toIso) => { const n = Math.round((Date.parse(toIso) - Date.parse(fromIso)) / 86400000); return n === 0 ? 'today' : n === 1 ? 'tomorrow' : `in ${n} days`; };
  function nextDutyCard() {
    const rosters = S.periods.map((p) => p.latest); if (!rosters.length) return '';
    const now = Date.now(), nd = C.nextDuty(rosters, now);
    const t = nd.today;
    let todayLine = '';
    if (t && t.day) { const info = t.day.info; todayLine = `<b>${esc(t.day.code)}</b> ${esc(info ? info.label : t.day.kind === 'trip' ? `on trip ${t.day.code}` : '')}${t.day.calledOut ? ` · called out from ${esc(t.day.calledOut.code)}` : ''}${t.day.reserve ? ` · reserve block day ${t.day.reserve.n}/${t.day.reserve.of}` : ''}`; }
    else if (t) todayLine = 'Not in a loaded bid period';
    const d = nd.current || nd.next;
    let body = '';
    if (!d) body = '<p class="muted">No further duties in the loaded exports.</p>';
    else if (d.type === 'trip') {
      const tr = d.trip, r = d.roster, startIso = C.dateAt(d.startMs, r.baseOff);
      const flights = tr.sectors.filter((s) => s.signOffMs >= now).slice(0, 1);
      const later = tr.sectors.filter((s) => s.signOffMs >= now).slice(1);
      body = `<div class="nd-head"><span class="nd-code k-trip">${esc(tr.pattern)}</span><span>${nd.current ? 'On duty now' : `Reports ${esc(relDays(t ? t.date : startIso, startIso))}`} · ${esc(fmtDate(startIso))}</span>
        <button class="btn small" data-goto="${tr.startDate}">Show on roster</button></div>
        <div class="nd-flights">${flights.map((s) => `<div class="nd-flight"><div class="nd-route"><b>${esc(s.flight)}</b> ${esc(s.from)}→${esc(s.to)}${s.positioning ? ' <span class="pflag">Positioning</span>' : ''}</div>
          <div class="nd-times"><span><span class="label">Report</span><b>${esc(devDay.format(s.reportMs))} ${esc(hm(s.reportMs))}</b></span><span><span class="label">Departs</span><b>${esc(hm(s.depMs))}</b></span><span><span class="label">Arrives</span><b>${esc(hm(s.arrMs))}</b></span><span><span class="label">Sign-off</span><b>${esc(hm(s.signOffMs))}</b></span></div>
          ${wxArrival(r, tr, s)}${linksHtml(s)}</div>`).join('')}</div>
        ${later.length ? `<p class="nd-later">Then ${later.map((s) => `<b>${esc(s.flight)}</b> ${esc(s.from)}→${esc(s.to)} ${esc(devDay.format(s.reportMs))}, report ${esc(hm(s.reportMs))}`).join(' · ')}</p>` : ''}
        <p class="note" style="margin:0">Times in your device's time zone. Airport and SIN times are in the flight details.</p>`;
    } else {
      const sb = d.standby, r = d.roster;
      body = `<div class="nd-head"><span class="nd-code k-standby">${esc(sb.code)}</span><span>${nd.current ? 'On standby now' : `Standby ${esc(relDays(t ? t.date : sb.date, sb.date))}`} · ${esc(fmtDate(sb.date))}</span><button class="btn small" data-goto="${sb.date}">Show on roster</button></div>
        <dl class="kv nd-kv"><dt>Starts</dt><dd>${when(sb.startMs, sb.off, sb.port, r.baseOff, r.base, true)}</dd><dt>Ends</dt><dd>${when(sb.endMs, sb.off, sb.port, r.baseOff, r.base, true)}</dd></dl>`;
    }
    return `<section class="next-duty" aria-label="Today and next duty"><div class="nd-today"><span class="label">Today · ${esc(t ? fmtDate(t.date) : '')}</span><span>${todayLine}</span></div>
      <div class="nd-main"><span class="label">${nd.current ? 'Current duty' : 'Next duty'}</span>${body}</div></section>`;
  }

  function viewRoster() {
    const p = period(); if (!p) return banners() + emptyState();
    const i = expIdx(p), r = p.exports[i], diff = p.history[i].diff, prev = i ? p.exports[i - 1] : null;
    const today = todayIso(r.baseOff);
    if (!S.date || !r.days.some((d) => d.date === S.date)) {
      S.date = r.days.some((d) => d.date === today) ? today : (diff && Object.keys(diff.days).sort()[0]) || r.startDate;
    }
    const credit = r.trips.reduce((a, t) => a + (C.hhmmToMin(t.credit) || 0), 0);
    const hdrChange = (k) => diff && diff.header.find((h) => h.label.toLowerCase().startsWith(k));
    const stat = (label, val, ch) => `<div class="stat"><span class="label">${label}</span><b>${esc(val)}${ch ? `<span class="was">${esc(ch.from)}</span>` : ''}</b></div>`;
    const counts = {}; r.days.forEach((d) => { counts[d.kind] = (counts[d.kind] || 0) + 1; });
    let html = banners() + nextDutyCard() + periodPicker(p, true, true);
    html += `<div class="stats">${stat('Dates', `${fmtDate(r.startDate)} – ${fmtDate(r.endDate)}`)}${stat('Planned', r.header.planned || '—', hdrChange('planned'))}${stat('Trip credit', C.minToHhmm(credit))}${stat('Trips', String(r.trips.length))}${stat('Available days', String(counts.available || 0))}${stat('Standby duties', String(counts.standby || 0))}${stat('Days off', String(counts.off || 0))}${counts.leave ? stat('Leave days', String(counts.leave)) : ''}${stat('Exported', fmtExport(r.exportedAt))}</div>`;
    html += todayNote(p);
    const z = devZone(Date.now());
    html += `<p class="note tz-note">Times are in your device's time zone${z ? ` (${esc(z)})` : ''}.${onBase(Date.now(), r.baseOff) ? '' : ` Roster days are ${esc(r.base)} dates; ${esc(r.base)} times are shown alongside in flight details.`}${diff ? ` Dashed outlines show what changed since the ${esc(fmtExport(prev.exportedAt))} export.` : ''}</p>`;
    // grid: one block per calendar month
    const months = []; r.days.forEach((d) => { const m = d.date.slice(0, 7); if (!months.length || months[months.length - 1].m !== m) months.push({ m, days: [] }); months[months.length - 1].days.push(d); });
    const dows = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((w) => `<div class="dow">${w}</div>`).join('');
    const grid = months.map(({ m, days }) => {
      const [y, mo] = m.split('-').map(Number);
      let cells = dows; const lead = (C.dowOf(days[0].date) + 6) % 7;
      for (let k = 0; k < lead; k++) cells += '<div class="cell empty" aria-hidden="true"></div>';
      days.forEach((d) => { cells += cellHtml(r, d, diff, today); });
      return `<section class="month"><h3 class="month-h">${MONTH_LONG[mo - 1]} <span>${y}</span></h3><div class="grid">${cells}</div></section>`;
    }).join('');
    // agenda (phones): month heading, then weeks
    let ag = '', wk = null, mon = null;
    r.days.forEach((d) => {
      const m = d.date.slice(0, 7);
      if (m !== mon) { if (wk) ag += '</div>'; wk = null; mon = m; const [y, mo] = m.split('-').map(Number); ag += `<h3 class="month-h">${MONTH_LONG[mo - 1]} <span>${y}</span></h3>`; }
      const monday = C.addDays(d.date, -((C.dowOf(d.date) + 6) % 7));
      if (monday !== wk) { if (wk) ag += '</div>'; wk = monday; ag += `<div class="wk"><span class="label">Week of ${fmtDate(monday)}</span>`; }
      const v = dayView(r, d), ch = diff && diff.days[d.date], isToday = d.date === today;
      ag += `<button class="row k-${v.kind} ${ch ? 'chg chg-' + ch.type : ''} ${isToday ? 'is-today' : ''}" data-row="${d.date}" ${isToday ? 'id="today-row"' : ''} aria-expanded="${S.openRow === d.date}">
        <span class="dt">${C.DOW_NAMES[C.dowOf(d.date)]}<b>${d.date.slice(8)}</b>${isToday ? '<b class="today-tag">Today</b>' : ''}</span>
        <span style="min-width:0"><span class="code">${esc(v.code)}</span> ${ch && ch.was && ch.was !== d.code ? `<span class="was muted" style="text-decoration:line-through;font-size:.8rem">${esc(ch.was)}</span>` : ''}${d.calledOut ? ` <span class="from">${esc(coLine(d))}</span>` : ''}<span class="sub" style="display:block">${esc(v.line)}${v.sub2 && d.tripIndex == null ? ` · ${esc(v.sub2)}` : ''}</span></span>
        <span class="row-end">${d.tripIndex != null ? wxChip(dayWx(r, r.trips[d.tripIndex], d.date)) : ''}${ch ? tag(ch.type) : ''}</span></button>`;
      if (S.openRow === d.date) ag += `<div class="row-detail">${detail(p, r, diff, d.date, true)}</div>`;
    });
    if (wk) ag += '</div>';
    html += `<div class="roster-wrap"><div style="min-width:0"><div class="grid-wrap">${grid}${legend()}</div><div class="agenda">${ag}${legend()}</div></div>
      <aside class="detail side">${detail(p, r, diff, S.date)}</aside></div>`;
    if (S.sheet) {
      const k = r.days.findIndex((x) => x.date === S.date);
      html += `<div class="sheet" id="sheet" role="dialog" aria-label="Details for ${esc(fmtDate(S.date, 'long'))}">
        <div class="sheet-bar" id="sheet-bar"><span class="grip" aria-hidden="true"></span>
          <button class="icon-btn" data-act="sheet-prev" ${k <= 0 ? 'disabled' : ''} aria-label="Previous day"><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
          <span class="sheet-title">${esc(fmtDate(S.date, 'long'))}</span>
          <button class="icon-btn" data-act="sheet-next" ${k >= r.days.length - 1 ? 'disabled' : ''} aria-label="Next day"><svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
          <button class="icon-btn" data-act="sheet-close" aria-label="Close details"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg></button></div>
        <div class="sheet-body">${detail(p, r, diff, S.date)}</div></div>`;
    }
    return html;
  }
  const MONTH_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const legend = () => `<div class="legend">${[['trip', 'Flying'], ['available', 'Available (A)'], ['standby', 'Standby (SR, S/, /S, SS, ES)'], ['off', 'Day off (X, RX)'], ['reserve', 'Reserve block (R-)'], ['leave', 'Leave'], ['fail', 'Failed obligation (UN)']]
    .map(([k, l]) => `<span><i class="sw k-${k}"></i>${l}</span>`).join('')}<span><i class="sw chg"></i>Changed</span><span><i class="sw today"></i>Today</span></div>`;

  function detail(p, r, diff, date, inline) {
    const d = r.days.find((x) => x.date === date); if (!d) return '';
    const v = dayView(r, d), ch = diff && diff.days[date];
    const t = d.tripIndex != null ? r.trips[d.tripIndex] : null;
    const B = r.base, BO = r.baseOff;
    let h = inline ? '' : `<div class="detail-head k-${v.kind}"><span class="code">${esc(v.code)}</span><h3>${esc(fmtDate(date, 'long'))}${date === todayIso(BO) ? ' <span class="today-tag">Today</span>' : ''}</h3></div>`;
    const resLine = d.reserve ? `<p class="note">Reserve block day ${d.reserve.n} of ${d.reserve.of} (${esc(fmtDate(d.reserve.start))} – ${esc(fmtDate(d.reserve.end))}). A days in the block may be converted to standby.</p>` : '';
    if (!t) {
      h += `<p>${esc(v.line || 'No duty')}</p>`;
      if (d.kind === 'standby' && d.standby) h += `<dl class="kv"><dt>Starts</dt><dd>${when(d.standby.startMs, d.standby.off, d.standby.port, BO, B, true)}</dd><dt>Ends</dt><dd>${when(d.standby.endMs, d.standby.off, d.standby.port, BO, B, true)}</dd></dl><p class="note">Be able to report and be ready to operate within 90 minutes of being contacted.</p>`;
      if (d.code === 'A') h += '<p class="note">Stay contactable 00:01–23:59. A duty needs at least 8 hours’ notice; Operations aims to call by 21:00 the day before.</p>';
      if (d.code === 'R-' && d.rept) h += `<p class="note">Listed ${fc(d.rept)}–${fc(d.end)} in WebCIS; shown as an all-day entry.</p>`;
      if (d.kind === 'other') h += '<p class="note">This code isn’t in the corporate roster code list. It’s synced as an all-day entry.</p>';
      h += resLine;
      if (ch && ch.was) h += `<p class="note">${tag(ch.type)} Was <b>${esc(ch.was)}</b> in the previous export.</p>`;
      return h;
    }
    const tc = diff && diff.trips.find((c) => c.new === t);
    const changed = (lab) => tc && tc.fields.find((f) => f.label === lab);
    const was = (lab) => { const c = changed(lab); return c ? `<span class="del">${esc(c.from)}</span> ` : ''; };
    const di = t.dayInfo.find((x) => x.date === date);
    // v0.5.1 layout: trip summary, a timeline of the trip's days (this day highlighted), then only this day's stay and flights.
    h += `<p class="trip-line"><b>${esc(t.pattern)}</b> · day ${di.n} of ${di.of} · ${esc(fmtDate(t.startDate))} – ${esc(fmtDate(t.endDate))} · credit ${was('Credit')}${esc(t.credit || '—')}${t.detail ? ` · ${esc(t.detail)}` : ''}</p>`;
    if (tc) h += `<p class="note" style="margin:0 0 6px">${tag(tc.type)} since the previous export${tc.type === 'renamed' ? ` (was ${esc(tc.old.pattern)})` : ''}.</p>`;
    if (d.calledOut) {
      const co = d.calledOut, sb = co.standby;
      h += `<div class="callout"><span class="from">⤷ Called out</span> from ${co.kind === 'standby' ? 'standby ' : ''}<b>${esc(co.code)}</b>${sb ? `<dl class="kv"><dt>Standby</dt><dd>${when(sb.startMs, sb.off, sb.port, BO, B, true)} – ${esc(hm(sb.endMs))}</dd>${co.credit ? `<dt>Credit</dt><dd>${esc(co.credit)}</dd>` : ''}</dl>` : ''}</div>`;
    }
    const nav = inline ? 'data-tl' : 'data-date';
    h += `<div class="tl" aria-label="Days of ${esc(t.pattern)}">${t.dayInfo.map((x) => {
      const dep = t.sectors.find((s) => s.depDate === x.date), on = x.date === date;
      return `<button class="tl-row ${on ? 'on' : ''}" ${nav}="${x.date}" ${on ? 'aria-current="date"' : ''}><span class="tl-d">Day ${x.n}<b>${esc(fmtDate(x.date))}</b></span><span class="tl-l">${esc(x.label)}</span><span class="tl-r">${dep ? `${esc(dep.flight)} rpt ${esc(hm(dep.reportMs))}` : ''}</span></button>`;
    }).join('')}</div>`;
    h += `<h4 class="this-day">This day · ${esc(fmtDate(date, 'long'))}</h4>`;
    const stays = C.tripStays(t, B), deps = t.sectors.filter((s) => s.depDate === date);
    const stayCard = (st) => {
      const nx = t.sectors[st.sector + 1], lay = st.kind === 'layover';
      return `<div class="stay"><b>${esc(st.port)} ${lay ? `layover ${esc(C.minToHhmm(Math.round((st.toMs - st.fromMs) / 60000)))}` : 'turnaround'}</b>
        <dl class="kv"><dt>${lay ? 'Signed off' : 'Arrived'}</dt><dd>${when(st.fromMs, st.off, st.port, BO, B, true)}</dd>${nx ? `<dt>Next report</dt><dd>${when(nx.reportMs, nx.depOff, nx.from, BO, B, true)}</dd>` : ''}</dl>
        <span class="note">After ${esc(st.flight)}${nx ? ` · next ${esc(nx.flight)} ${esc(nx.from)}→${esc(nx.to)}` : ''}</span></div>`;
    };
    const secCard = (s) => {
      const i = s.idx, fl = changed(`Sector ${i + 1} flight`);
      const row = (lab, ms, off, port, chLab) => `<dt>${lab}</dt><dd>${chLab ? was(chLab) : ''}${when(ms, off, port, BO, B, true)}</dd>`;
      return `<div class="sec"><span><span class="fl">${fl ? `<span class="del">${esc(fl.from)}</span> ` : ''}${esc(s.flight)}</span>${s.positioning ? '<span class="pflag" title="Positioning (paxing)">Positioning</span>' : ''}</span><span class="rt">${esc(s.from)}→${esc(s.to)}</span>
        <dl class="kv sec-kv">${row('Report', s.reportMs, s.depOff, s.from, `${s.flight} report`)}${row('Departs', s.depMs, s.depOff, s.from, `${s.flight} departs`)}${row('Arrives', s.arrMs, s.arrOff, s.to, `${s.flight} arrives`)}${row('Sign-off', s.signOffMs, s.arrOff, s.to)}
        ${s.dutyHours ? `<dt>Duty</dt><dd>${esc(s.dutyHours)}</dd>` : ''}</dl>
        ${s.layoverMin != null ? `<span class="layover">Then ${esc(s.to)} layover ${esc(C.minToHhmm(s.layoverMin))}</span>` : ''}${linksHtml(s)}</div>`;
    };
    h += '<div class="secs">';
    if (deps.length) {
      const prev = t.sectors[deps[0].idx - 1], st = prev && stays.find((x) => x.sector === prev.idx);
      if (st && prev.arrDate < date) h += `<div class="stay compact">${esc(st.port)} ${st.kind === 'layover' ? 'layover' : 'turnaround'} since ${when(st.fromMs, st.off, st.port, BO, B, true)}</div>`;
      h += deps.map(secCard).join('');
    } else {
      const here = C.dayStays(t, date, B);
      h += here.length ? here.map(stayCard).join('') : t.sectors.filter((s) => s.arrDate === date).map(secCard).join('');
    }
    h += '</div>';
    h += wxSection(r, t, date);
    h += resLine;
    return h;
  }

  function viewChanges() {
    const p = period(); if (!p) return banners() + emptyState();
    let html = banners() + periodPicker(p, false);
    if (p.exports.length < 2) return html + `<div class="empty-state"><h2>Only one export for this bid period</h2><p>Changes appear once a newer WebCIS export of BP ${esc(p.bidPeriod)} is added.</p></div>`;
    const n = p.exports.length;
    let [a, b] = S.cmp && S.cmp.key === key(p) ? [S.cmp.a, S.cmp.b] : [n - 2, n - 1];
    const opt = (sel) => p.exports.map((e, i) => `<option value="${i}" ${i === sel ? 'selected' : ''}>${fmtExport(e.exportedAt)}${i === n - 1 ? ' (latest)' : ''}</option>`).join('');
    html += `<div class="compare"><div class="field"><label class="label" for="cmp-a">From export</label><select id="cmp-a">${opt(a)}</select></div><div class="field"><label class="label" for="cmp-b">To export</label><select id="cmp-b">${opt(b)}</select></div></div>`;
    if (a === b) return html + '<p class="muted">Pick two different exports to compare.</p>';
    if (a > b) [a, b] = [b, a];
    const diff = C.compareRosters(p.exports[a], p.exports[b]);
    const by = {}; diff.trips.forEach((c) => { by[c.type] = (by[c.type] || 0) + 1; });
    if (!diff.trips.length && !diff.header.length) return html + '<div class="empty-state"><h2>No roster changes</h2><p>These two exports list the same duties.</p></div>';
    html += `<div class="summary-line">${Object.entries(by).map(([t, k]) => `<span class="tag chg-${t}">${k} ${TAG_TEXT[t]}</span>`).join('')}${diff.header.length ? `<span class="tag chg-changed">Hours changed</span>` : ''}</div><div class="cards">`;
    if (diff.header.length) html += `<div class="card chg-changed"><div class="card-head">${tag('changed')}<h3>Bid period hours</h3></div><table class="ftab"><tbody>${diff.header.map((f) => `<tr><td>${esc(f.label)}</td><td><span class="del">${esc(f.from)}</span> → <span class="ins">${esc(f.to)}</span></td></tr>`).join('')}</tbody></table></div>`;
    diff.trips.forEach((c) => {
      const t = c.new || c.old;
      const title = c.type === 'renamed' ? `${c.old.pattern} → ${c.new.pattern}` : t.pattern;
      const body = c.type === 'removed' ? `<p class="note">Trip no longer on the roster. ${esc(t.sectors.map((s) => s.flight).join('/'))} · report ${fc(t.rept)}.</p>${replacement(p.exports[b], t)}`
        : c.type === 'added' ? `<p class="note">New trip. ${esc(t.sectors.map((s) => `${s.flight} ${s.from}→${s.to} ${fc(s.depLst)}`).join(' · '))}</p>${(() => { const co = (p.exports[b].days.find((d) => d.date === t.startDate) || {}).calledOut; return co ? `<p class="note">${esc(C.calloutText(co, p.exports[b]))}.</p>` : ''; })()}`
        : `<div class="scroll-x"><table class="ftab"><tbody>${c.fields.map((f) => `<tr><td>${esc(f.label)}</td><td><span class="del">${esc(f.from)}</span> → <span class="ins">${esc(f.to)}</span></td></tr>`).join('')}</tbody></table></div>`;
      html += `<div class="card chg-${c.type}"><div class="card-head">${tag(c.type)}<h3>${esc(title)}</h3><span class="muted mono" style="font-size:.85rem">${esc(fmtDate(t.startDate))} – ${esc(fmtDate(t.endDate))}</span>
        <button class="btn small" data-goto="${t.startDate}" style="margin-left:auto" ${c.type === 'removed' && b !== n - 1 ? 'disabled' : ''}>Show on roster</button></div>${body}</div>`;
    });
    return html + '</div>';
  }
  const replacement = (r, t) => { const now = t.days.map((d) => r.days.find((x) => x.date === d)).filter(Boolean); return now.length ? `<p class="note">Those days are now: ${now.map((d) => `${esc(fmtDate(d.date))} <b>${esc(d.code)}</b>`).join(', ')}.</p>` : ''; };

  function viewHistory() {
    if (!S.periods.length) return banners() + emptyState();
    let html = banners() + '<div class="hist">';
    S.periods.forEach((p) => {
      html += `<section class="hist-period"><h3>BP ${esc(p.bidPeriod)} · ${esc(fmtDate(p.startDate))} – ${esc(fmtDate(p.endDate))}</h3>`;
      p.history.slice().reverse().forEach((h) => {
        const i = p.exports.indexOf(h.roster), d = h.diff; const by = {};
        if (d) d.trips.forEach((c) => { by[c.type] = (by[c.type] || 0) + 1; });
        const chips = d ? (Object.keys(by).length || d.header.length ? Object.entries(by).map(([t, k]) => `<span class="tag chg-${t}">${k} ${TAG_TEXT[t]}</span>`).join(' ') + (d.header.length ? ' <span class="tag chg-changed">Hours</span>' : '') : '<span class="muted" style="font-size:.82rem">No changes</span>') : '<span class="muted" style="font-size:.82rem">First export</span>';
        html += `<div class="hist-row"><div style="min-width:0"><div class="when">${esc(fmtExport(h.roster.exportedAt))}</div><div class="fname">${esc(h.roster.fileName)}</div><div class="chips">${chips}</div></div>
          <div class="actions">${d ? `<button class="btn small" data-hist="${esc(key(p))}|${i}">Changes</button>` : ''}<button class="btn small" data-asof="${esc(key(p))}|${i}">View</button></div></div>`;
      });
      html += '</section>';
    });
    return html + '</div>';
  }

  function viewPay() {
    const p = period(); if (!p) return banners() + emptyState();
    const cfg = allowCfg();
    const a = C.allowances(p.latest, cfg);
    const cur = cfg.mealCurrency;
    const sum = (type) => a.items.filter((x) => x.type === type).reduce((s, x) => s + x.amount, 0);
    let html = banners() + periodPicker(p, false);
    html += `<p class="note" style="margin:-4px 0 12px">Gross estimates from the latest export (${esc(fmtExport(p.latest.exportedAt))}), before CPF and tax. Rates come from Settings. Actual pay may differ.</p>`;
    const tile = (label, val, sub) => `<div class="stat"><span class="label">${label}</span><b>${esc(val)}</b>${sub ? `<span class="muted" style="font-size:.8rem">${esc(sub)}</span>` : ''}</div>`;
    html += `<div class="stats">${tile('Miscellaneous', money('SGD', sum('misc')))}${tile('Meal', money(cur, sum('meal')), `${a.items.filter((x) => x.type === 'meal').length} layovers`)}${tile('Transport', money('SGD', sum('transport')), `${a.items.filter((x) => x.type === 'transport').length} qualifying sign-ons/offs`)}${
      a.combinedSGD != null ? tile('Total (SGD)', money('SGD', a.combinedSGD), cur !== 'SGD' && cfg.fx ? `at 1 ${cur} = ${cfg.fx} SGD` : '') : tile('Total', `${money('SGD', a.totals.SGD || 0)} + ${money(cur, a.totals[cur] || 0)}`, `Add the ${cur}→SGD rate in Settings for one total`)}</div>`;
    const TYPE = { misc: 'Miscellaneous', meal: 'Meal', transport: 'Transport' };
    html += `<section class="panel"><h3>Itemised · BP ${esc(p.bidPeriod)}</h3><div class="scroll-x"><table class="ptab"><thead><tr><th>Date</th><th>Allowance</th><th>Detail</th><th class="num">Amount</th><th>Paid</th></tr></thead><tbody>${
      a.items.map((it) => `<tr class="${it.provided ? 'struck' : ''}"><td class="mono">${esc(fmtDate(it.date))}</td><td>${TYPE[it.type]}</td><td><span>${esc(it.desc)}</span><span class="muted basis">${esc(it.basis)}${it.type === 'meal' ? ` · rate ${esc(money(it.currency, it.rate))}/day` : ''}</span>${
        it.type === 'meal' ? `<label class="mp"><input type="checkbox" data-meal="${esc(it.key)}" ${it.provided ? 'checked' : ''}> Meals provided</label>` : ''}</td><td class="num mono">${esc(money(it.currency, it.amount))}</td><td class="mono">${esc(fmtDate(it.payDate))}</td></tr>`).join('') || '<tr><td colspan="5" class="muted">No allowances in this bid period.</td></tr>'
    }</tbody></table></div></section>`;
    // by pay date across loaded bid periods (latest export of each)
    const byPay = {};
    S.periods.forEach((x) => C.allowances(x.latest, cfg).items.forEach((it) => {
      const b = byPay[it.payDate] = byPay[it.payDate] || { SGD: 0, [cur]: 0, months: new Set() };
      b[it.currency] = (b[it.currency] || 0) + it.amount; b.months.add(it.month);
    }));
    const rows = Object.keys(byPay).sort();
    html += `<section class="panel" style="margin-top:14px"><h3>By pay date</h3><p class="muted" style="font-size:.88rem">Allowances are paid on the 23rd of the month after they're earned.</p><div class="scroll-x"><table class="ptab"><thead><tr><th>Pay date</th><th>Earned in</th><th class="num">SGD</th>${cur !== 'SGD' ? `<th class="num">${esc(cur)}</th>` : ''}${cfg.fx && cur !== 'SGD' ? '<th class="num">Total SGD</th>' : ''}</tr></thead><tbody>${
      rows.map((d) => { const b = byPay[d]; const [y, m] = [...b.months][0].split('-').map(Number); return `<tr><td class="mono">${esc(fmtDate(d, 'long'))}</td><td>${MON[m - 1]} ${y}</td><td class="num mono">${esc(money('SGD', b.SGD))}</td>${cur !== 'SGD' ? `<td class="num mono">${esc(money(cur, b[cur]))}</td>` : ''}${cfg.fx && cur !== 'SGD' ? `<td class="num mono">${esc(money('SGD', b.SGD + b[cur] * cfg.fx))}</td>` : ''}</tr>`; }).join('')
    }</tbody></table></div><p class="note">Covers the bid periods in range (Settings). X-Day allowance isn't included: it only applies when you volunteer to work a day off.</p></section>`;
    return html;
  }

  function banners() {
    let h = '';
    if (PREVIEW) h += `<div class="banner info"><p><b>Preview with the three sample exports.</b> Browse the roster, changes and calendar plan here. Google Drive import and Calendar sync run on your hosted copy of the app.</p></div>`;
    else if (!S.token && settings.clientId && settings.folder && S.view !== 'settings') h += `<div class="banner info"><p>Check your Drive folder for new WebCIS exports.${settings.lastDrive ? ` Last checked ${esc(new Date(settings.lastDrive).toLocaleString())}.` : ''}</p><button class="btn primary small" data-act="drive">Check Drive</button></div>`;
    if (S.busy && S.view !== 'sync') h += `<div class="banner"><p>${esc(S.busy)}</p></div>`;
    if (S.errors.length) h += `<div class="banner"><ul class="warnlist">${S.errors.slice(-5).map((e) => `<li>${esc(e)}</li>`).join('')}</ul></div>`;
    const p = period(); const w = p ? p.latest.warnings : [];
    if (w.length) h += `<div class="banner"><ul class="warnlist">${w.map((e) => `<li>${esc(e)}</li>`).join('')}</ul></div>`;
    return h;
  }

  function viewSync() {
    const p = period(); const t = todayIso();
    const eligible = S.periods.filter((x) => x.endDate >= t);
    let html = banners() + '<div class="panels two">';
    // sources
    html += `<section class="panel"><h3>Roster files</h3>`;
    if (!PREVIEW) {
      html += `<p class="muted">${settings.folder ? 'Drive folder set.' : 'No Drive folder set yet.'} ${S.files.filter((f) => f.source === 'drive').length} exports from Drive, ${S.files.filter((f) => f.source === 'device').length} added from this device.</p>
        <div class="actions"><button class="btn ${S.token ? '' : 'primary'}" data-act="connect" ${!settings.clientId ? 'disabled' : ''}>${S.token ? 'Reconnect Google' : 'Connect Google'}</button><button class="btn primary" data-act="drive" ${!settings.folder || !settings.clientId || S.busy ? 'disabled' : ''}>Check Drive now</button></div>
        ${!settings.clientId ? '<p class="note">Add your Google client ID and Drive folder link in Settings to turn on Drive and Calendar.</p>' : ''}
        ${settings.lastDrive ? `<p class="note">Last checked ${esc(new Date(settings.lastDrive).toLocaleString())}.</p>` : ''}`;
    } else html += `<p class="muted">${S.files.length} exports loaded (3 samples${S.files.length > 3 ? ' plus yours' : ''}).</p>`;
    html += `<label class="drop ${S.drag ? 'over' : ''}" id="drop">Drop WebCIS .txt exports here, or <span style="color:var(--accent);text-decoration:underline">choose files</span><input type="file" id="pick-files" accept=".txt,text/plain" multiple hidden></label></section>`;
    // calendar
    html += `<section class="panel"><h3>Google Calendar</h3>`;
    if (!eligible.length) html += '<p class="muted">No current or future bid periods in range. Past periods are left as they are in your calendar.</p>';
    else {
      const sp = eligible.find((x) => key(x) === S.periodKey) || eligible[eligible.length - 1];
      html += `<div class="form"><div class="field"><label class="label" for="sync-period">Bid period to sync</label><select id="sync-period">${eligible.map((x) => `<option value="${esc(key(x))}" ${x === sp ? 'selected' : ''}>BP ${esc(x.bidPeriod)} · ${fmtDate(x.startDate)} – ${fmtDate(x.endDate)}</option>`).join('')}</select>
        <p class="hint">Uses the latest export (${esc(fmtExport(sp.latest.exportedAt))}) and only touches the “${esc(settings.calName)}” calendar.</p></div></div>`;
      const plan = S.plan && S.plan.key === key(sp) && S.plan.export === sp.latest.id ? S.plan : null;
      if (PREVIEW || !S.token) {
        const ev = C.eventPlan(sp.latest, { reminderMin: Number(settings.reminder), links: calLinks() });
        const nSec = ev.filter((e) => e.colorId === C.COLOR.sector).length, nSb = ev.filter((e) => e.start.dateTime && e.colorId !== C.COLOR.sector).length;
        html += `<p>${ev.length} calendar entries for this bid period: ${nSec} flight duties (report → sign-off)${nSb ? `, ${nSb} standby duties` : ''} and ${ev.filter((e) => e.start.date).length} all-day day entries.</p>
          ${PREVIEW ? '' : `<div class="actions"><button class="btn primary" data-act="check" ${!settings.clientId ? 'disabled' : ''}>Connect and check calendar</button></div>`}${evList(ev.map((e) => ({ e })))}`;
      } else if (!plan) {
        html += `<div class="actions"><button class="btn primary" data-act="check" ${S.busy ? 'disabled' : ''}>Check what will change</button></div>${S.busy ? `<p class="note">${esc(S.busy)}</p>` : ''}`;
      } else {
        const pl = plan.plan, n = pl.create.length + pl.update.length + pl.remove.length;
        html += `<div class="plan-counts"><div><span class="label">Add</span><b>${pl.create.length}</b></div><div><span class="label">Update</span><b>${pl.update.length}</b></div><div><span class="label">Remove</span><b>${pl.remove.length}</b></div><div><span class="label">Unchanged</span><b>${pl.keep.length}</b></div></div>`;
        if (S.busy) html += `<div id="prog" class="progress"><i style="width:${plan.total ? (100 * S.progress) / plan.total : 0}%"></i></div><p class="note" id="prog-label">${esc(S.busy)}</p>`;
        else html += n ? `<div class="actions"><button class="btn primary" data-act="apply">Apply ${n} change${n > 1 ? 's' : ''} to calendar</button><button class="btn" data-act="check">Check again</button></div>` : `<p>Calendar already matches this export.</p><div class="actions"><button class="btn" data-act="check">Check again</button></div>`;
        html += evList([...pl.create.map((e) => ({ e, op: 'added' })), ...pl.update.map((e) => ({ e, op: 'changed' })), ...pl.remove.map((e) => ({ e, op: 'removed' }))]);
      }
    }
    html += '</section></div>';
    return html;
  }
  function evList(items) {
    if (!items.length) return '';
    const when = (e) => (e.start.dateTime ? devFmt.format(new Date(e.start.dateTime)) : fmtDate(e.start.date) + ' · all day');
    const byColor = Object.fromEntries(Object.entries(C.KIND_COLOR).map(([k, v]) => [v, k]));
    const kind = (e) => byColor[e.colorId] || 'other';
    const sk = (e) => (e.start.dateTime || e.start.date + 'T00:00') + (e.start.date ? '0' : '1');
    return `<div class="evlist">${items.sort((a, b) => sk(a.e).localeCompare(sk(b.e))).map(({ e, op }) => `<div class="ev ${op ? 'chg-' + op : ''}"><i class="sw k-${kind(e)}"></i><span class="when">${esc(when(e))}</span><span class="t">${esc(e.summary)}</span><span class="op">${op ? TAG_TEXT[op] : ''}</span></div>`).join('')}</div>`;
  }

  function airportTable() {
    const p = period(); if (!p) return '';
    const own = airportOverrides(), db = C.airports();
    const ports = [...new Set([].concat(...p.latest.trips.map((t) => t.sectors.map((s) => [s.from, s.to]))).flat())].sort();
    const src = (c) => (own[c] ? 'Your link' : db[c] && db[c].url ? 'Built-in' : 'Flightradar24 fallback');
    return `<p class="label" style="margin:4px 0 0">Airports in BP ${esc(p.bidPeriod)}</p><div class="scroll-x"><table class="ptab"><tbody>${ports.map((c) => `<tr><td class="mono">${esc(c)}</td><td>${esc(db[c] ? db[c].city : 'Not in built-in list')}</td><td>${esc(src(c))}</td></tr>`).join('')}</tbody></table></div>
      <p class="hint">Built-in list: ${Object.keys(db).length} Qantas destinations, links checked ${esc(window.RosterAirports ? window.RosterAirports.CHECKED : '')}.</p>`;
  }

  function viewSettings() {
    const m = Number(settings.months);
    return banners() + `<div class="panels two"><section class="panel"><h3>Appearance</h3><div class="form"><div class="field"><label class="label" for="set-theme">Theme</label><select id="set-theme">${THEMES.map(([v, l]) => `<option value="${v}" ${theme === v ? 'selected' : ''}>${l}${v === 'system' ? ' (follow this device)' : ''}</option>`).join('')}</select><p class="hint">Remembered on this device. Also in the header.</p></div></div></section>
    <section class="panel"><h3>Coverage and calendar</h3><div class="form">
      <div class="field"><label class="label" for="set-months">Bid periods to show</label><div class="range-row"><input type="range" id="set-months" min="1" max="12" value="${m}"><span class="mono" id="months-label">${m} month${m > 1 ? 's' : ''}</span></div><p class="hint">Bid periods that started within this many months back, plus all future ones.</p></div>
      <div class="field"><label class="label" for="set-reminder">Reminder before report time</label><select id="set-reminder">${[['-1', 'No reminder'], ['0', 'At report time'], ['30', '30 minutes'], ['60', '1 hour'], ['90', '1½ hours'], ['120', '2 hours'], ['180', '3 hours']].map(([v, l]) => `<option value="${v}" ${String(settings.reminder) === v ? 'selected' : ''}>${l}</option>`).join('')}</select><p class="hint">Before each flight's report time and each standby start.</p></div>
      <div class="field"><label class="label" for="set-cal">Calendar name</label><input type="text" id="set-cal" value="${esc(settings.calName)}" autocomplete="off"><p class="hint">A separate calendar the app creates and owns. Your other calendars are never touched.</p></div>
    </div></section>
    <section class="panel"><h3>Google connection</h3><div class="form">
      <div class="field"><label class="label" for="set-client">Google OAuth client ID</label><input type="text" id="set-client" value="${esc(settings.clientId)}" placeholder="1234…apps.googleusercontent.com" autocomplete="off" spellcheck="false" ${PREVIEW ? 'disabled' : ''}><p class="hint">From your free Google Cloud project. See SETUP.md.</p></div>
      <div class="field"><label class="label" for="set-folder">WebCIS folder in Google Drive</label><input type="url" id="set-folder" value="${esc(settings.folder)}" placeholder="https://drive.google.com/drive/folders/…" autocomplete="off" spellcheck="false" ${PREVIEW ? 'disabled' : ''}><p class="hint">Open the folder in Drive and paste its link.</p></div>
    </div></section>
    <section class="panel"><h3>Allowance rates</h3><div class="form">
      <div class="field"><label class="label" for="set-meal">Meal allowance per day</label><div class="range-row"><input type="number" id="set-meal" min="0" step="0.01" value="${esc(settings.mealRate)}" inputmode="decimal" style="flex:1"><input type="text" id="set-mealcur" value="${esc(settings.mealCurrency)}" maxlength="3" style="width:5.5em;text-transform:uppercase" aria-label="Meal allowance currency"></div><p class="hint">The company's daily rate. IRAS sets the upper limit; the company may pay less.</p></div>
      <div class="field"><label class="label" for="set-ports">Per-port meal rates (optional)</label><input type="text" id="set-ports" value="${esc(settings.portRates)}" placeholder="AKL=55, BNE=48" autocomplete="off" spellcheck="false"><p class="hint">Overrides the daily rate for those ports, in the same currency.</p></div>
      <div class="field"><label class="label" for="set-fx">1 ${esc(settings.mealCurrency || 'AUD')} in SGD (optional)</label><input type="number" id="set-fx" min="0" step="0.0001" value="${esc(settings.fx)}" placeholder="e.g. 0.86" inputmode="decimal"><p class="hint">Adds a combined SGD total. Leave blank to keep currencies separate.</p></div>
      <div class="field"><label class="label" for="set-misc">Miscellaneous allowance per bid period (SGD)</label><input type="number" id="set-misc" min="0" step="0.01" value="${esc(settings.miscSGD)}" inputmode="decimal"></div>
      <div class="field"><label class="label" for="set-transport">Transport allowance per qualifying sign-on/off (SGD)</label><input type="number" id="set-transport" min="0" step="0.01" value="${esc(settings.transportSGD)}" inputmode="decimal"></div>
    </div></section>
    <section class="panel"><h3>Weather and packing</h3><div class="form">
      <label class="mp" style="font-size:.95rem"><input type="checkbox" id="set-wx" ${settings.wxOn ? 'checked' : ''}> Show weather and packing hints</label>
      <div class="field"><label class="label" for="set-wxprofile">Packing profile</label><select id="set-wxprofile">${[['tropical', 'Tropical (used to Singapore) · default'], ['temperate', 'Temperate'], ['custom', 'Custom']].map(([v, l]) => `<option value="${v}" ${settings.wxProfile === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
        <p class="hint">Limits use the feels-like temperature. Tropical: warm coat at ${C.WX_PROFILES.tropical.coat}° or below, jacket at ${C.WX_PROFILES.tropical.jacket}° or below, light layer below ${C.WX_PROFILES.tropical.layer}°. Temperate: ${C.WX_PROFILES.temperate.coat}°, ${C.WX_PROFILES.temperate.jacket}°, ${C.WX_PROFILES.temperate.layer}°.</p></div>
      ${settings.wxProfile === 'custom' ? `<div class="wx-custom">${[['coat', 'Warm coat at or below (°C)'], ['jacket', 'Jacket at or below (°C)'], ['layer', 'Light layer below (°C)'], ['rain', 'Umbrella at rain chance (%)'], ['uv', 'Sun protection at UV'], ['gust', 'Windproof at gusts (km/h)']].map(([k, l]) => `<div class="field"><label class="label" for="set-wxc-${k}">${l}</label><input type="number" id="set-wxc-${k}" data-wxc="${k}" value="${esc(settings.wxCustom[k])}" inputmode="decimal"></div>`).join('')}</div>` : ''}
      <div class="field"><span class="label">Your adjustment</span><p style="margin:0">${Number(settings.wxTune) ? `${settings.wxTune > 0 ? '+' : ''}${settings.wxTune}° (limits ${settings.wxTune > 0 ? 'raised' : 'lowered'} by your feedback)` : 'None yet'} ${Number(settings.wxTune) || Object.keys(settings.wxFeedback).length ? '<button class="btn small" data-act="wx-tune-reset">Reset</button>' : ''}</p>
        <p class="hint">After a layover, tell the app whether it felt colder or warmer than the hints. Each answer moves your limits by 1° (up to ±${C.WX_TUNE_MAX}°). Stored only on this device.</p></div>
      <div class="field"><label class="label" for="set-coords">Airport coordinates (optional)</label><textarea id="set-coords" rows="2" placeholder="XYZ = -12.345, 130.123" spellcheck="false">${esc(settings.airportCoords)}</textarea>
        <p class="hint">For airports not in the built-in list, one per line as code = latitude, longitude.</p></div>
      <label class="mp" style="font-size:.95rem"><input type="checkbox" id="set-callinks" ${settings.calLinks ? 'checked' : ''}> Add Roster Sync and weather links to calendar entries</label>
      <p class="hint" style="margin-top:-8px">Each trip-day and flight entry gets a link that opens that day here, plus a Google weather link per port. Turning this on or off updates those entries once on the next sync; after that the links never change.</p>
      <p class="hint">Forecasts refresh at most every 3 hours when the app is opened. <a href="${C.WX_ATTRIBUTION.url}" target="_blank" rel="noopener noreferrer">${esc(C.WX_ATTRIBUTION.text)}</a> (CC BY 4.0).</p>
    </div></section>
    <section class="panel"><h3>Airport links</h3><div class="form">
      <div class="field"><label class="label" for="set-airports">Your airport links (optional)</label><textarea id="set-airports" rows="4" placeholder="SFO = https://…&#10;NOU = https://…" spellcheck="false">${esc(settings.airportLinks)}</textarea>
      <p class="hint">One per line, as airport code = link. These replace the built-in link for that airport. Airports without a link open their Flightradar24 board.</p></div>
      ${airportTable()}</div></section>
    <section class="panel"><h3>Data on this device</h3><p class="muted">${S.files.length} export file${S.files.length === 1 ? '' : 's'} cached in this browser. Nothing is sent anywhere except Google.</p>
      ${S.confirmClear ? `<div class="confirm"><span>Remove all cached exports from this device?</span><button class="btn danger small" data-act="clear-yes">Remove</button><button class="btn small" data-act="clear-no">Cancel</button></div>` : '<div class="actions"><button class="btn danger" data-act="clear">Clear cached exports</button></div>'}
    </section></div>`;
  }

  /* ---------- events ---------- */
  // Seat map: copy the flight number (the link itself opens aeroLOPA's search in a new tab).
  function copyText(t) {
    try { if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(t); } catch (e) { /* fall through */ }
    return new Promise((res, rej) => {
      const ta = document.createElement('textarea'); ta.value = t; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select(); const ok = document.execCommand && document.execCommand('copy'); ta.remove(); ok ? res() : rej(new Error('copy'));
    });
  }
  function copyFlight(flight, date) {
    const when = date ? ` and pick ${fmtDate(date)} (local departure date)` : '';
    const tip = ' Cabin is surest within an hour of departure, once the aircraft is assigned.';
    Promise.resolve().then(() => copyText(flight))
      .then(() => toast(`${flight} copied. Paste it on aeroLOPA${when}.${tip}`), () => toast(`Enter ${flight} on aeroLOPA${when}.${tip}`));
  }
  let toastTimer;
  function toast(msg) { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, msg.length > 90 ? 8000 : 4500); }
  const fail = (e) => { S.busy = ''; render(); toast(e.message || String(e)); };

  // Link order depends on where each flight stands now, so refresh it when the app comes back into view.
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { render(); refreshWeather(); } });
  document.addEventListener('click', (ev) => {
    const th = ev.target.closest('[data-theme-set]'); if (th) { setTheme(th.dataset.themeSet); return; }
    const cp = ev.target.closest('a[data-copy]'); if (cp) { copyFlight(cp.dataset.copy, cp.dataset.fdate); return; }
    const fb = ev.target.closest('[data-wxfb]');
    if (fb) { const v = fb.dataset.wxfb, k = v.slice(0, v.lastIndexOf('|')), c = v.slice(v.lastIndexOf('|') + 1);
      if (!settings.wxFeedback[k]) { settings.wxFeedback = Object.assign({}, settings.wxFeedback, { [k]: c }); settings.wxTune = C.wxTune(settings.wxTune, c); saveSettings(); render(); toast(c === 'right' ? 'Thanks. Limits unchanged.' : `Thanks. Your limits are now ${settings.wxTune > 0 ? '+' : ''}${settings.wxTune}°.`); }
      return; }
    const b = ev.target.closest('[data-view],[data-date],[data-tl],[data-row],[data-act],[data-goto],[data-hist],[data-asof]'); if (!b) return;
    if (b.dataset.tl) { S.date = b.dataset.tl; S.openRow = b.dataset.tl; render(); const el = document.querySelector(`.row[data-row="${S.date}"]`); if (el && el.offsetParent !== null && el.scrollIntoView) el.scrollIntoView({ block: 'start', behavior: 'smooth' }); return; }
    if (b.dataset.view) { S.view = b.dataset.view; S.sheet = false; render(); window.scrollTo(0, 0); return; }
    if (b.dataset.date) { S.date = b.dataset.date; S.sheet = true; render(); return; }
    if (b.dataset.row) { S.openRow = S.openRow === b.dataset.row ? null : b.dataset.row; render(); return; }
    if (b.dataset.goto) { S.exportIdx = null; S.date = b.dataset.goto; S.openRow = b.dataset.goto; S.view = 'roster'; render(); return; }
    if (b.dataset.hist || b.dataset.asof) {
      const v = b.dataset.hist || b.dataset.asof; const i = Number(v.slice(v.lastIndexOf('|') + 1)); S.periodKey = v.slice(0, v.lastIndexOf('|'));
      if (b.dataset.hist) { S.cmp = { key: S.periodKey, a: i - 1, b: i }; S.view = 'changes'; } else { S.exportIdx = i; S.date = null; S.view = 'roster'; }
      render(); window.scrollTo(0, 0); return;
    }
    const act = b.dataset.act;
    if (act === 'connect') ensureToken().then(() => toast('Google connected.')).catch(fail);
    if (act === 'drive') ensureToken().then(driveRefresh).then((m) => { render(); toast(m); }).catch(fail);
    if (act === 'check') { const p = syncPeriod(); ensureToken().then(() => checkPlan(p)).catch(fail); }
    if (act === 'apply') ensureToken().then(applyPlan).then(async (n) => { toast(`Calendar updated: ${n} change${n === 1 ? '' : 's'}.`); await checkPlan(syncPeriod()); }).catch(fail);
    if (act === 'today') {
      const t = todayIso(); const tp = S.periods.find((x) => t >= x.startDate && t <= x.endDate);
      if (!tp) { toast(`No loaded bid period covers today (${fmtDate(t)}).`); return; }
      S.periodKey = key(tp); S.exportIdx = null; S.date = t; S.openRow = t; S.view = 'roster'; render();
      const el = [document.getElementById('today-cell'), document.getElementById('today-row')].find((x) => x && x.offsetParent !== null);
      if (el && el.scrollIntoView) el.scrollIntoView({ block: 'center', behavior: 'smooth' });
      return;
    }
    if (act === 'wx-refresh') { refreshWeather(true); render(); return; }
    if (act === 'wx-tune-reset') { settings.wxTune = 0; settings.wxFeedback = {}; saveSettings(); render(); toast('Adjustment reset.'); return; }
    if (act === 'sheet-close') { S.sheet = false; render(); return; }
    if (act === 'sheet-prev' || act === 'sheet-next') { const p = period(); const r = p.exports[expIdx(p)]; const k = r.days.findIndex((x) => x.date === S.date) + (act === 'sheet-next' ? 1 : -1); if (r.days[k]) { S.date = r.days[k].date; render(); } return; }
    if (act === 'clear') { S.confirmClear = true; render(); }
    if (act === 'clear-no') { S.confirmClear = false; render(); }
    if (act === 'clear-yes') { store.clear().then(() => { S.files = S.files.filter((f) => f.source === 'sample'); S.confirmClear = false; rebuild(); render(); toast('Cached exports removed.'); }); }
  });
  // "#day=2026-11-12" from a calendar entry: open that day on the Roster tab.
  function openDayLink() {
    const date = C.parseDayLink(location.hash); if (!date) return false;
    try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { /* file:// */ }
    const tp = S.periods.filter((x) => date >= x.startDate && date <= x.endDate).pop();
    if (!tp) { render(); toast(`No loaded bid period covers ${fmtDate(date)}.`); return true; }
    S.periodKey = key(tp); S.exportIdx = null; S.date = date; S.openRow = date; S.sheet = true; S.view = 'roster'; render();
    const el = [document.querySelector(`.cell[data-date="${date}"]`), document.querySelector(`.row[data-row="${date}"]`)].find((x) => x && x.offsetParent !== null);
    if (el && el.scrollIntoView) el.scrollIntoView({ block: 'center' });
    return true;
  }
  const syncPeriod = () => { const el = $('#sync-period'); const k = el ? el.value : S.periodKey; return S.periods.find((p) => key(p) === k) || period(); };

  document.addEventListener('change', (ev) => {
    const el = ev.target;
    if (el.id === 'pick-period' || el.id === 'sync-period') { S.periodKey = el.value; S.exportIdx = null; S.date = null; S.cmp = null; S.plan = null; render(); }
    if (el.id === 'pick-staff') { settings.staff = el.value; saveSettings(); S.periodKey = null; rebuild(); render(); }
    if (el.id === 'pick-export') { S.exportIdx = Number(el.value); S.date = null; render(); }
    if (el.id === 'cmp-a' || el.id === 'cmp-b') { S.cmp = { key: S.periodKey, a: Number($('#cmp-a').value), b: Number($('#cmp-b').value) }; render(); }
    if (el.id === 'set-months') { settings.months = Number(el.value); saveSettings(); rebuild(); render(); }
    if (el.id === 'set-reminder') { settings.reminder = Number(el.value); saveSettings(); S.plan = null; }
    if (el.id === 'set-cal') { settings.calName = el.value.trim() || DEFAULTS.calName; settings.calId = ''; saveSettings(); S.plan = null; }
    if (el.id === 'set-client') { settings.clientId = el.value.trim(); saveSettings(); if (settings.clientId) loadGis().catch(() => {}); toast('Client ID saved.'); }
    if (el.id === 'set-folder') { settings.folder = el.value.trim(); saveSettings(); toast('Drive folder saved.'); }
    if (el.id === 'pick-files') ingest([...el.files]);
    if (el.id === 'set-theme') setTheme(el.value);
    if (el.id === 'set-wx') { settings.wxOn = el.checked; saveSettings(); render(); refreshWeather(); }
    if (el.id === 'set-wxprofile') { settings.wxProfile = el.value; saveSettings(); render(); }
    if (el.dataset && el.dataset.wxc) { const n = Number(el.value); if (el.value !== '' && !isNaN(n)) { settings.wxCustom = Object.assign({}, settings.wxCustom, { [el.dataset.wxc]: n }); saveSettings(); toast('Saved.'); } }
    if (el.id === 'set-coords') { settings.airportCoords = el.value; saveSettings(); toast(`${Object.keys(C.parseCoordLines(el.value)).length} airport coordinates saved.`); refreshWeather(); }
    if (el.id === 'set-callinks') { settings.calLinks = el.checked; saveSettings(); S.plan = null; toast(el.checked ? 'Links will be added on the next sync.' : 'Links will be removed on the next sync.'); }
    if (el.id === 'set-airports') { settings.airportLinks = el.value; saveSettings(); render(); toast('Airport links saved.'); }
    const num = { 'set-meal': 'mealRate', 'set-fx': 'fx', 'set-misc': 'miscSGD', 'set-transport': 'transportSGD' }[el.id];
    if (num) { settings[num] = el.value === '' ? (num === 'fx' ? '' : DEFAULTS[num]) : Number(el.value); saveSettings(); toast('Saved.'); }
    if (el.id === 'set-mealcur') { settings.mealCurrency = (el.value.trim() || 'AUD').toUpperCase().slice(0, 3); saveSettings(); render(); }
    if (el.id === 'set-ports') { settings.portRates = el.value.trim(); saveSettings(); toast('Saved.'); }
    if (el.dataset && el.dataset.meal) { settings.mealsProvided = Object.assign({}, settings.mealsProvided); if (el.checked) settings.mealsProvided[el.dataset.meal] = true; else delete settings.mealsProvided[el.dataset.meal]; saveSettings(); render(); }
  });
  document.addEventListener('input', (ev) => { if (ev.target.id === 'set-months') { const m = ev.target.value; $('#months-label').textContent = `${m} month${m > 1 ? 's' : ''}`; } });
  ['dragenter', 'dragover'].forEach((t) => document.addEventListener(t, (ev) => { if (ev.dataTransfer && [...ev.dataTransfer.types].includes('Files')) { ev.preventDefault(); if (!S.drag) { S.drag = true; const d = $('#drop'); if (d) d.classList.add('over'); } } }));
  document.addEventListener('dragleave', (ev) => { if (!ev.relatedTarget) { S.drag = false; const d = $('#drop'); if (d) d.classList.remove('over'); } });
  document.addEventListener('drop', (ev) => { if (!ev.dataTransfer || !ev.dataTransfer.files.length) return; ev.preventDefault(); S.drag = false; ingest([...ev.dataTransfer.files]); });
  async function ingest(files) {
    const r = await addFiles(files.map((f) => ({ name: f.name, file: f })), 'device');
    S.periodKey = null; rebuild(); render();
    toast(`${r.added} added${r.dup ? `, ${r.dup} already loaded` : ''}${r.bad ? `, ${r.bad} not WebCIS rosters` : ''}.`);
  }

  document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && S.sheet) { S.sheet = false; render(); } });
  let swipeY = null;
  document.addEventListener('touchstart', (ev) => { const bar = ev.target.closest('#sheet-bar'); swipeY = bar ? ev.touches[0].clientY : null; }, { passive: true });
  document.addEventListener('touchmove', (ev) => { if (swipeY == null) return; const dy = Math.max(0, ev.touches[0].clientY - swipeY); const sh = $('#sheet'); if (sh) sh.style.transform = `translateY(${dy}px)`; }, { passive: true });
  document.addEventListener('touchend', (ev) => { if (swipeY == null) return; const dy = ev.changedTouches[0].clientY - swipeY; swipeY = null; const sh = $('#sheet'); if (dy > 80) { S.sheet = false; render(); } else if (sh) sh.style.transform = ''; });

  /* ---------- start ---------- */
  (async function start() {
    try { S.files = (await store.all()) || []; } catch (e) { S.files = []; }
    if (CFG.samples && CFG.samples.length) await addFiles(CFG.samples, 'sample');
    if (W) await W.load();
    applyTheme(); rebuild(); openDayLink() || render();
    window.addEventListener('hashchange', () => { if (openDayLink()) window.scrollTo(0, 0); });
    refreshWeather();
    try { matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme); } catch (e) { /* old browsers */ }
    if (!PREVIEW && settings.clientId) loadGis().catch(() => {});
    if (!PREVIEW && 'serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
  })();
})();
