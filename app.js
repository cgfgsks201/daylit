// Daylit — world day & night clock map. Loaded by index.html after the data files in lib/.
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const D2R = Math.PI / 180, R2D = 180 / Math.PI, TAU = Math.PI * 2;
  const mod = (a, n) => ((a % n) + n) % n;
  const wrap180 = a => mod(a + 180, 360) - 180;
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const smooth = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
  const pad = n => String(n).padStart(2, '0');

  if (!(window.d3 && window.topojson && window.WORLD_DATA && window.TZ_DATA && window.LINES_DATA)) {
    $('msg').textContent = 'Map files missing from lib/ folder';
    return;
  }

  // ---------------- settings (saved in this browser's localStorage) ----------------
  const LAT_TOP = 84, LAT_BOT = -66;
  const ZMAX = 48;
  const IDLE_HOME_MS = 15000;
  const STORE = 'daylit.opts';
  const DEFAULTS = {
    centerMode: 'sun', fixedCenter: -40, loc: null,
    map: 'political', depth: true, states: true, names: true, cities: true, lights: true, twilight: true,
    oceanNames: true, zoneLines: true, zoneLetters: true, dateLine: true, parallels: true,
    analemma: true, sun: true, moon: true, hour24: false, utcLine: false,
    // strengths (0–100) for the shaded layers
    depthStr: 100, lightsStr: 100, nightStr: 100, lightPolStr: 75, popStr: 75,
    lightPol: false, pop: false, grey: false, maidenhead: false,
    seaNames: false, volcanoes: false, eclipses: false, airRoutes: false, airRoutesStr: 70, co: false, coStr: 65, ships: false, shipsStr: 75,
    empires: false, empiresStr: 55, empireYear: '1815', power: false, grid: false, gridStr: 70,
    iss: true, issNext: true, moonPos: true, moonLine: false, activeList: true,
    terminator: 'soft', twilightMode: 'standard',
    zoom: true, autoHome: true, view: null,      // view = { z, lon, lat } when zoomed in
  };
  let opts;
  function loadOpts() {
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem(STORE) || '{}'); } catch (e) {}
    opts = Object.assign({}, DEFAULTS, saved);
  }
  const saveOpts = () => { try { localStorage.setItem(STORE, JSON.stringify(opts)); } catch (e) {} };
  loadOpts();
  // settings saved under the app's earlier working name carry over once
  for (const k of ['terrachron.center', 'terrachron.opts']) {
    if (k === 'terrachron.opts' && localStorage.getItem(k) && !localStorage.getItem(STORE)) {
      localStorage.setItem(STORE, localStorage.getItem(k)); loadOpts();
    }
    localStorage.removeItem(k);
  }
  const params = new URLSearchParams(location.search);
  const urlCenter = params.has('center') ? wrap180(+params.get('center') || 0) : null;
  // ?time=2026-12-06T22:00:00Z runs the clock from that moment (handy for checking a sunset)
  const timeOffset = params.has('time') && !isNaN(Date.parse(params.get('time'))) ? Date.parse(params.get('time')) - Date.now() : 0;
  const nowMs = () => Date.now() + timeOffset;

  // ---------------- projection + view ----------------
  // base map (zoom 1): Miller cylindrical, S px per radian, P px per 360°, map area W × HM below the ruler
  const millerY = phi => 1.25 * Math.log(Math.tan(Math.PI / 4 + 0.4 * phi));
  const Y0 = millerY(LAT_TOP * D2R);
  let W, H, SH, HM, S, P, dpr;
  const baseY = lat => (Y0 - millerY(lat * D2R)) * S;
  const baseLat = y => (Math.atan(Math.exp((Y0 - y / S) / 1.25)) - Math.PI / 4) / 0.4 * R2D;
  const wx = lon => (wrap180(lon) + 180) / 360 * P;                 // x in the 360° world strip

  // view: zoom Z, centre longitude VC, centre latitude VLAT (MY = its base-map y)
  let Z = 1, VC = 0, VLAT = 0, MY = 0;
  function updateMY() {
    if (Z === 1) { MY = HM / 2; return; }
    MY = clamp(baseY(VLAT), HM / (2 * Z), HM - HM / (2 * Z));
    VLAT = baseLat(MY);
  }
  const sx = lon => W / 2 + S * Z * wrap180(lon - VC) * D2R;
  const xsIn = (lon, x0, x1) => {
    const out = [], c = sx(lon), PZ = P * Z;
    for (let k = -3; k <= 3; k++) { const x = c + k * PZ; if (x > x0 && x < x1) out.push(x); }
    return out;
  };
  const sxs = (lon, pad = 40) => xsIn(lon, -pad, W + pad);
  const sy = lat => HM / 2 + (baseY(lat) - MY) * Z;
  const lonAt = x => VC + (x - W / 2) / (S * Z) * R2D;               // unwrapped
  const latAt = y => baseLat(MY + (y - HM / 2) / Z);

  // ---------------- sun ----------------
  function sunPos(ms) {
    const n = ms / 86400000 + 2440587.5 - 2451545.0;
    const L = mod(280.460 + 0.9856474 * n, 360);
    const g = mod(357.528 + 0.9856003 * n, 360) * D2R;
    const lam = (L + 1.915 * Math.sin(g) + 0.020 * Math.sin(2 * g)) * D2R;
    const eps = (23.439 - 0.0000004 * n) * D2R;
    const ra = Math.atan2(Math.cos(eps) * Math.sin(lam), Math.cos(lam)) * R2D;
    const dec = Math.asin(Math.sin(eps) * Math.sin(lam)) * R2D;
    const gmst = mod(280.46061837 + 360.98564736629 * n, 360);
    return { dec, subLon: wrap180(ra - gmst) };
  }
  const gmstDeg = ms => mod(280.46061837 + 360.98564736629 * (ms / 86400000 + 2440587.5 - 2451545.0), 360);

  // ---------------- moon (low-precision formulas from the Astronomical Almanac; about 0.3° accurate) ----------------
  function moonPos(ms) {
    const T = (ms / 86400000 + 2440587.5 - 2451545.0) / 36525, s = d => Math.sin(d * D2R);
    const lam = 218.32 + 481267.881 * T + 6.29 * s(135.0 + 477198.87 * T) - 1.27 * s(259.3 - 413335.36 * T)
      + 0.66 * s(235.7 + 890534.22 * T) + 0.21 * s(269.9 + 954397.74 * T) - 0.19 * s(357.5 + 35999.05 * T) - 0.11 * s(186.5 + 966404.03 * T);
    const bet = 5.13 * s(93.3 + 483202.02 * T) + 0.28 * s(228.2 + 960400.89 * T) - 0.28 * s(318.3 + 6003.15 * T) - 0.17 * s(217.6 - 407332.21 * T);
    const l = lam * D2R, b = bet * D2R, eps = 23.439 * D2R;
    const x = Math.cos(b) * Math.cos(l), y = Math.cos(eps) * Math.cos(b) * Math.sin(l) - Math.sin(eps) * Math.sin(b);
    const z = Math.sin(eps) * Math.cos(b) * Math.sin(l) + Math.cos(eps) * Math.sin(b);
    return { dec: Math.asin(z) * R2D, subLon: wrap180(Math.atan2(y, x) * R2D - gmstDeg(ms)) };
  }

  // ---------------- ISS: position worked out from one element set (TLE) ----------------
  // The TLE comes from lib/iss-orbit.js, or from a newer one fetched from CelesTrak when you ask for it (kept in
  // this browser). The steady drift caused by Earth's bulge follows the start-up step of the standard SGP4 model; the
  // small wobbles within each orbit are left out (a few km). Air drag is applied for the first 30 days. After that
  // the station's speed is taken from its average over the element sets this browser has seen (every fetch is
  // remembered), or held steady if there is only one, since the station is boosted back up every few weeks.
  const ISS_STORE = 'daylit.iss';
  const tleOk = l => /^[12] /.test(l) && l.length >= 69 &&
    [...l.slice(0, 68)].reduce((s, ch) => s + (ch === '-' ? 1 : +ch || 0), 0) % 10 === +l[68];
  const tleEpoch = l1 => { const yy = +l1.slice(18, 20), doy = +l1.slice(20, 32);
    return Date.UTC(yy < 57 ? 2000 + yy : 1900 + yy, 0, 1) + (doy - 1) * 864e5; };
  function issStored() { try { return JSON.parse(localStorage.getItem(ISS_STORE) || 'null'); } catch (e) { return null; } }
  // past element sets: [epoch ms, revolutions per day], from the bundled file and every fetch
  function issHistory() {
    const h = new Map(), add = (l1, l2) => { if (l1 && l2) h.set(tleEpoch(l1), +l2.slice(52, 63)); };
    const d = window.ISS_DATA; if (d) { add(d.tle1, d.tle2); for (const [a, b] of d.history || []) add(a, b); }
    const s = issStored(); if (s) for (const [e, n] of s.hist || []) h.set(e, n);
    return [...h].sort((a, b) => a[0] - b[0]);
  }
  function issSource() {
    const d = window.ISS_DATA, s = issStored();
    const ok = x => x && x.tle1 && x.tle2 && tleOk(x.tle1) && tleOk(x.tle2) && x.tle1.slice(2, 7) === '25544';
    if (ok(s) && (!ok(d) || tleEpoch(s.tle1) > tleEpoch(d.tle1))) return { ...s, name: (d && d.name) || 'ISS', until: d && d.until, from: 'fetched' };
    return d && d.tle1 ? { ...d, from: 'file' } : null;
  }
  let ISS = makeISS(issSource());
  function makeISS(d) {
    if (!d || !d.tle1) return null;
    const l1 = d.tle1, l2 = d.tle2;
    const epoch = tleEpoch(l1);
    const ndot2 = +l1.slice(33, 43);
    const inc = +l2.slice(8, 16) * D2R, raan = +l2.slice(17, 25) * D2R, ecc = +('0.' + l2.slice(26, 33).trim());
    const argp = +l2.slice(34, 42) * D2R, M0 = +l2.slice(43, 51) * D2R, nRev = +l2.slice(52, 63);
    const XKE = 0.0743669161, J2 = 1.082616e-3, J4 = -1.65597e-6, RE = 6378.135;
    const ci = Math.cos(inc), c2 = ci * ci, c4 = c2 * c2, si = Math.sin(inc), om = 1 - ecc * ecc, be = Math.sqrt(om);
    const nK = nRev * TAU / 1440;
    const ak = (XKE / nK) ** (2 / 3), d1 = 0.75 * J2 * (3 * c2 - 1) / (be * om);
    let del = d1 / (ak * ak);
    const adel = ak * (1 - del * del - del * (1 / 3 + 134 * del * del / 81));
    del = d1 / (adel * adel);
    const no = nK / (1 + del), ao = (XKE / no) ** (2 / 3);
    const pinv = 1 / (ao * om) ** 2;
    const t1 = 1.5 * J2 * pinv * no, t2 = 0.5 * t1 * J2 * pinv, t3 = -0.46875 * J4 * pinv * pinv * no;
    const mdot = no + 0.5 * t1 * be * (3 * c2 - 1) + 0.0625 * t2 * be * (13 - 78 * c2 + 137 * c4);
    const wdot = -0.5 * t1 * (1 - 5 * c2) + 0.0625 * t2 * (7 - 114 * c2 + 395 * c4) + t3 * (3 - 36 * c2 + 49 * c4);
    const Odot = -t1 * ci + (0.5 * t2 * (4 - 19 * c2) + 2 * t3 * (3 - 7 * c2)) * ci;
    const until = Date.parse(d.until || '2034-01-01');
    // beyond 30 days: extra revolutions per day relative to this TLE. With a year of past element sets spanning
    // at least 3 weeks, use their time-weighted average speed (it averages over drag and reboosts); otherwise keep
    // the speed the drag term reaches at day 30.
    const hist = issHistory().filter(([e]) => e <= epoch && e > epoch - 365 * 864e5);
    let late = 60 * ndot2, histN = 0;
    if (hist.length > 1 && epoch - hist[0][0] >= 21 * 864e5) {
      let s = 0;
      for (let i = 1; i < hist.length; i++) s += (hist[i][1] + hist[i - 1][1]) / 2 * (hist[i][0] - hist[i - 1][0]);
      late = s / (hist[hist.length - 1][0] - hist[0][0]) - nRev;
      histN = hist.length;
    }
    function at(ms) {
      const tm = (ms - epoch) / 60000, td = tm / 1440, ad = Math.abs(td);
      // phase change from drag, in revolutions (ndot2 is half the rate of change of revolutions per day)
      const dp = ad < 30 ? ndot2 * td * td : ndot2 * 900 + (td > 0 && histN ? late : 60 * ndot2) * (ad - 30);
      const M = M0 + mdot * tm + TAU * dp, w = argp + wdot * tm, O = raan + Odot * tm;
      let E = M;
      for (let i = 0; i < 6; i++) E -= (E - ecc * Math.sin(E) - M) / (1 - ecc * Math.cos(E));
      const nu = 2 * Math.atan2(Math.sqrt(1 + ecc) * Math.sin(E / 2), Math.sqrt(1 - ecc) * Math.cos(E / 2));
      const r = ao * (1 - ecc * Math.cos(E)), u = w + nu, cu = Math.cos(u), su = Math.sin(u);
      const x = Math.cos(O) * cu - Math.sin(O) * su * ci, y = Math.sin(O) * cu + Math.cos(O) * su * ci, z = su * si;
      const latC = Math.atan2(z, Math.hypot(x, y));
      const lat = Math.atan(Math.tan(latC) / (1 - 1 / 298.26) ** 2) * R2D;   // geocentric → map latitude
      return { lat, lon: wrap180(Math.atan2(y, x) * R2D - gmstDeg(ms)), alt: (r - 1) * RE };
    }
    return { at, epoch, until, fetched: d.fetched, name: d.name || 'ISS', from: d.from, histN };
  }
  const issAgeDays = now => ISS ? (now - ISS.epoch) / 864e5 : Infinity;
  // How long one orbit can be trusted, from running this code on about 2,500 past ones and comparing it with where the
  // station really went (docs/SOURCES.md). Up to 3 days old, it is good enough to say where the station can be seen.
  // After a week it is often minutes out: engine boosts come about every four weeks, and the orbit can't know of them.
  const ISS_SURE = 3, ISS_ASK = 7;   // days
  const issQuality = now => { const a = Math.abs(issAgeDays(now)); return a < ISS_SURE ? 'live' : a < ISS_ASK ? 'approx' : 'guess'; };

  // When the orbit is over 7 days old, offer to fetch a new one from CelesTrak (over 3 days if you switch the layer on
  // by hand). Nothing is fetched unless you click; "Use the estimate" is remembered for 30 days, and the box goes away
  // by itself after a minute so a display nobody touches isn't left with it on screen. A display left running is asked
  // once a day at most. With ?time= far from today it isn't offered: a new orbit would be just as far off.
  const ISS_URL = 'https://celestrak.org/NORAD/elements/gp.php?CATNR=25544&FORMAT=TLE';
  const ISS_SNOOZE = 'daylit.issSnooze';
  const issAsk = $('issAsk'), issQ = issAsk.querySelector('.q');
  let issAskT, issAskedAt = 0;
  function issMaybeAsk(explicit) {
    const now = nowMs(), q = issQuality(now);
    if (!opts.iss || !ISS || now >= ISS.until || (explicit ? q === 'live' : q !== 'guess') || Math.abs(timeOffset) > ISS_ASK * 864e5) return;
    if (!explicit && Date.now() < Math.max(+localStorage.getItem(ISS_SNOOZE) || 0, issAskedAt + 864e5)) return;
    issAskedAt = Date.now();
    const days = Math.floor(Math.abs(issAgeDays(now)));
    issQ.innerHTML = `<b>The space station's orbit data is ${days} days old</b>` +
      `<span>Its track is still the right shape, but the station could be minutes ahead or behind, so Daylit can't show where it is visible. ` +
      `Fetch the latest orbit from CelesTrak, or keep showing the estimate?</span>`;
    issAsk.classList.remove('hidden', 'done', 'busy');
    clearTimeout(issAskT); issAskT = setTimeout(hideIssAsk, 60000);
  }
  function hideIssAsk() { clearTimeout(issAskT); issAsk.classList.add('hidden'); }
  function issNote(html) {
    issQ.innerHTML = html; issAsk.classList.remove('busy'); issAsk.classList.add('done');
    clearTimeout(issAskT); issAskT = setTimeout(hideIssAsk, 8000);
  }
  async function issFetch() {
    issAsk.classList.add('busy'); issQ.innerHTML = '<b>Fetching the latest orbit…</b>';
    try {
      const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), 15000);
      const r = await fetch(ISS_URL, { cache: 'no-store', signal: ctl.signal }); clearTimeout(to);
      const txt = await r.text();
      // CelesTrak answers repeat downloads within ~2 hours with a note instead of the data
      if (/not updated/i.test(txt)) { localStorage.setItem(ISS_SNOOZE, Date.now() + 864e5);
        return issNote('<b>CelesTrak has nothing newer yet</b><span>Try again in a few hours. Showing the estimate for now.</span>'); }
      const lines = txt.split(/\r?\n/).map(s => s.trimEnd());
      const l1 = lines.find(l => l.startsWith('1 25544')), l2 = lines.find(l => l.startsWith('2 25544'));
      if (!r.ok || !l1 || !l2 || !tleOk(l1) || !tleOk(l2)) throw new Error('unexpected reply');
      const h = new Map(issHistory()); h.set(tleEpoch(l1), +l2.slice(52, 63));
      localStorage.setItem(ISS_STORE, JSON.stringify({ tle1: l1, tle2: l2, fetched: new Date().toISOString().slice(0, 10),
        hist: [...h].sort((a, b) => a[0] - b[0]).slice(-60) }));
      localStorage.removeItem(ISS_SNOOZE);
      issReload();
      const q = issQuality(nowMs());
      issNote(`<b>Orbit updated</b><span>Orbit data from ${fmtDate(ISS.epoch)}. ` + (q === 'live' ? 'The station is back where it should be, and Daylit can show where it is visible again.'
        : q === 'approx' ? 'The station\'s position is roughly right.' : `This is the newest orbit CelesTrak has, but it is still over ${ISS_ASK} days from the time shown, so the position is still a guess.`) + '</span>');
    } catch (e) {
      localStorage.setItem(ISS_SNOOZE, Date.now() + 864e5);
      issNote('<b>Couldn\'t reach CelesTrak</b><span>This computer may be offline. Showing the estimate for now; Daylit will offer again tomorrow.</span>');
    }
  }
  issAsk.addEventListener('click', e => {
    e.stopPropagation();
    const b = e.target.closest('[data-iss]'); if (!b) return;
    if (b.dataset.iss === 'fetch') issFetch();
    else { localStorage.setItem(ISS_SNOOZE, Date.now() + 30 * 864e5); hideIssAsk(); }
  });
  issAsk.addEventListener('dblclick', e => e.stopPropagation());
  function issReload() {      // new orbit data has arrived: use the newest there is
    ISS = makeISS(issSource()); seenAt = NaN;
    requestFrame(); updateActiveList(); if (!panel.classList.contains('hidden')) renderPanel();
  }
  // A display can stay open for weeks, so every 6 hours read lib/iss-orbit.js again from wherever this page came from.
  // On the live site that file is refreshed about once a day; in a downloaded copy it only changes if you change it.
  function issReread() {
    const s = document.createElement('script');
    s.src = 'lib/iss-orbit.js?t=' + Date.now();
    s.onload = () => { s.remove(); issReload(); issMaybeAsk(false); };
    s.onerror = () => { s.remove(); issMaybeAsk(false); };
    document.body.appendChild(s);
  }

  // a point a given angular distance and bearing from another (for the ISS circles and the moon's horizon)
  function destPt(lat, lon, dist, brg) {
    const p = lat * D2R, d = dist * D2R, b = brg * D2R;
    const p2 = Math.asin(Math.sin(p) * Math.cos(d) + Math.cos(p) * Math.sin(d) * Math.cos(b));
    return [lon + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(p), Math.cos(d) - Math.sin(p) * Math.sin(p2)) * R2D, p2 * R2D];
  }

  const sunAlt = (lat, lon, sp) => Math.asin(clamp(Math.sin(lat * D2R) * Math.sin(sp.dec * D2R) +
    Math.cos(lat * D2R) * Math.cos(sp.dec * D2R) * Math.cos((lon - sp.subLon) * D2R), -1, 1)) * R2D;

  // ---------------- where the space station can be seen ----------------
  // The circle where it is above the horizon promises too much. The station has no lights of its own: it shows only
  // while sunlight still reaches it and the sky below is dark, so for most of the night it passes over unseen, in
  // Earth's shadow. And near the rim of that circle it is too low, behind trees and hills. So the green area is where
  // all of this is true now and for 2 more minutes, which leaves time to get outside: the station is in sunlight and
  // at least 10° up, and the sun is at least 6° below the horizon.
  const ISS_UP = 10, ISS_STAY = 120000;
  // how far (in degrees) from the point below it the station still stands `up` degrees above the horizon
  const issReach = (p, up = 0) => Math.acos(Math.cos(up * D2R) / (1 + p.alt / 6378.135)) * R2D - up;
  const issSunlit = (p, sp) => sunAlt(p.lat, p.lon, sp) > -issReach(p);      // the sun is above the station's own horizon
  const bearing = (lat, lon, lat2, lon2) => { const d = (lon2 - lon) * D2R, a = lat * D2R, b = lat2 * D2R;
    return Math.atan2(Math.sin(d) * Math.cos(b), Math.cos(a) * Math.sin(b) - Math.sin(a) * Math.cos(b) * Math.cos(d)) * R2D; };
  // three circles, as [lat, lon, radius]: high enough now, still high enough later, and the dark side of civil twilight.
  // The station can be seen from the places inside all three. Gives { C } or { why } when there can't be any.
  function issCircles(now) {
    if (issQuality(now) !== 'live') return { why: 'old' };
    const a = ISS.at(now), b = ISS.at(now + ISS_STAY), sp = sunPos(now);
    if (!issSunlit(a, sp) || !issSunlit(b, sunPos(now + ISS_STAY))) return { why: 'shadow' };
    const r = issReach(a, ISS_UP);
    if (sunAlt(a.lat, a.lon, sp) > r - 6) return { why: 'day' };          // no dark ground within reach
    return { C: [[a.lat, a.lon, r], [b.lat, b.lon, issReach(b, ISS_UP)], [-sp.dec, sp.subLon + 180, 84]] };
  }
  // gives { area: outline as [lon, lat] points }, or { why } when there is nowhere to see it from
  function issArea(now) {
    const { C, why } = issCircles(now); if (why) return { why };
    const inside = ([lon, lat], [cLat, cLon, r]) => sunAlt(lat, lon, { dec: cLat, subLon: cLon }) >= 90 - r;
    // the edge of the area is made of the stretches of each circle that lie inside the other two
    const edges = [circlePts(...C[0], 180), circlePts(...C[1], 180), []], to = bearing(C[2][0], C[2][1], C[0][0], C[0][1]);
    for (let k = -60; k <= 60; k++) edges[2].push(destPt(...C[2], to + k / 4));       // just the part near the station
    const pts = edges.flatMap((e, i) => e.filter(q => C.every((c, j) => j === i || inside(q, c))));
    if (pts.length < 3) return { why: 'day' };
    // put the points in order by going round their middle
    let x = 0, y = 0, z = 0;
    for (const [lon, lat] of pts) { const c = Math.cos(lat * D2R); x += c * Math.cos(lon * D2R); y += c * Math.sin(lon * D2R); z += Math.sin(lat * D2R); }
    const mLat = Math.atan2(z, Math.hypot(x, y)) * R2D, mLon = Math.atan2(y, x) * R2D;
    const area = pts.map(q => [bearing(mLat, mLon, q[1], q[0]), q]).sort((p, q) => p[0] - q[0]).map(q => q[1]);
    area.push(area[0]);
    return { area };
  }
  // worked out once every 2 seconds at most, since panning and zooming redraw the map many times a second
  let seenAt = NaN, seen;
  function issSeen(now) {
    const k = Math.floor(now / 2000);
    if (k !== seenAt) { seenAt = k; seen = issArea(now); }
    return seen;
  }

  // Where it will be visible later: every place the green area is going to pass over, from now to two orbits ahead.
  // Each pass over dark ground is one zone: { from, to, line: outline, marks: [[lon, lat, from, to], ...] } for the times.
  const ISS_AHEAD = 2, STEP = 20000;                       // orbits; ms between the moments looked at
  const issOrbit = 5574000;                                // one orbit, ms (near enough for the next few hours)
  const xyz = (lat, lon) => { const c = Math.cos(lat * D2R); return [c * Math.cos(lon * D2R), c * Math.sin(lon * D2R), Math.sin(lat * D2R)]; };
  function issZone(from, to) {
    // the circles at each moment of the pass, as [direction, cosine of radius], so that a place is quick to test
    const when = [];
    for (let t = from; t <= to; t += STEP) { const { C } = issCircles(t); if (C) when.push([t, C.map(([la, lo, r]) => [...xyz(la, lo), Math.cos(r * D2R)])]); }
    // walk along the track; at each point look sideways, left and right, for the farthest places that get to see it
    const left = [], right = [], reach = 240000;           // the area runs up to 4 minutes ahead of and behind the station
    for (let t = from - reach; t <= to + reach + ISS_STAY; t += 15000) {
      const p = ISS.at(t), n = ISS.at(t + 5000), dir = bearing(p.lat, p.lon, n.lat, n.lon) + 90;
      const near = when.filter(w => Math.abs(w[0] - t) <= reach + ISS_STAY);
      const place = d => destPt(p.lat, p.lon, d, dir);
      const sees = d => { const [lo, la] = place(d), [x, y, z] = xyz(la, lo); return near.some(w => w[1].every(c => c[0] * x + c[1] * y + c[2] * z >= c[3])); };
      let a = null, b = null;
      for (let d = -13; d <= 13; d += 0.5) if (sees(d)) { if (a === null) a = d; b = d; }
      if (a === null) continue;
      for (let i = 0, h = 0.25; i < 4; i++, h /= 2) { a += sees(a - h) ? -h : 0; b += sees(b + h) ? h : 0; }
      left.push(place(a)); right.push(place(b));
    }
    if (left.length < 3) return null;
    // one time for a usual pass; for a long one (summer nights in the far north or south) one every 6 minutes along it
    const marks = [], n = Math.max(1, Math.round((to - from) / 360000));
    for (let i = 0; i < n; i++) {
      const k = Math.round((i + 0.5) / n * (left.length - 1)), [x1, y1, z1] = xyz(left[k][1], left[k][0]), [x2, y2, z2] = xyz(right[k][1], right[k][0]);
      const x = x1 + x2, y = y1 + y2, z = z1 + z2;
      marks.push([Math.atan2(y, x) * R2D, Math.atan2(z, Math.hypot(x, y)) * R2D, from + (to - from) * i / n, from + (to - from) * (i + 1) / n + ISS_STAY]);
    }
    return { from, to, line: [...left, ...right.reverse(), left[0]], marks };
  }
  // the passes only change when one ends or a new one comes within range, so they are worked out once and kept
  let passes = [], passesTo = 0, passesFor = null, zoneNow = null, zoneNowAt = NaN;
  function issZones(now) {
    if (passesFor !== ISS || now > passesTo + 60000 || now < passesTo - 120000) {
      if (passesFor !== ISS || Math.abs(now - passesTo) > 6e5) { passes = []; passesTo = now; passesFor = ISS; }
      // quick check whether there is a green area at a given moment, without drawing its outline
      const open = t => { const { C } = issCircles(t); return !!C && [[C[0][1], C[0][0]], ...circlePts(...C[0], 24), ...circlePts(...C[1], 24)]
        .some(([lo, la]) => C.every(([cLa, cLo, r]) => sunAlt(la, lo, { dec: cLa, subLon: cLo }) >= 89.999 - r)); };
      const end = now + ISS_AHEAD * issOrbit, known = passes.length ? passes[passes.length - 1].to + 60000 : now;
      passes = passes.filter(z => z.to > now);
      for (let t = known; t < end; t += 60000) {
        if (!open(t)) continue;
        let a = t, b = t;
        while (a > t - 60000 && a > now && open(a - 10000)) a -= 10000;
        while (b < t + issOrbit && open(b + 10000)) b += 10000;
        const z = b - a >= 60000 && issZone(a, b); if (z) passes.push(z);
        t = b;
      }
      passesTo = now;
    }
    // for the pass going on right now, leave out the places it has already gone by
    const k = Math.floor(now / 10000);
    if (k !== zoneNowAt) { zoneNowAt = k; const z = passes.find(z => z.from <= now && z.to > now + 30000); zoneNow = z ? issZone(now, z.to) : null; }
    return [...(zoneNow ? [zoneNow] : []), ...passes.filter(z => z.from > now)];
  }
  const fmtSpan = (a, b) => { const x = fmtClock(a), y = fmtClock(b); return x === y ? x : (x.slice(-3) === y.slice(-3) && !opts.hour24 ? x.slice(0, -3) : x) + '–' + y; };

  // sunset / twilight events for a place over the next ~day, found minute by minute
  const LEVELS = [[-0.833, 'Sunset', 'Sunrise'], [-6, 'Civil twilight ends', 'Civil dawn'],
                  [-12, 'Nautical twilight ends', 'Nautical dawn'], [-18, 'Full dark', 'First light']];
  function sunEvents(lat, lon, t0, max = 4) {
    const out = []; let prev = sunAlt(lat, lon, sunPos(t0));
    const alt0 = prev;
    for (let m = 1; m <= 26 * 60 && out.length < max; m++) {
      const t = t0 + m * 60000, a = sunAlt(lat, lon, sunPos(t));
      for (const [lv, down, up] of LEVELS) {
        if (prev >= lv && a < lv) out.push({ t, name: down });
        else if (prev < lv && a >= lv) out.push({ t, name: up });
      }
      prev = a;
    }
    return { alt: alt0, events: out };
  }
  const phaseOf = a => a > -0.833 ? 'daylight' : a > -6 ? 'civil twilight' : a > -12 ? 'nautical twilight' : a > -18 ? 'astronomical twilight' : 'night';
  const fmtClock = t => opts.hour24
    ? new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
    : new Date(t).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).replace(/\s?(AM|PM)/, s => ' ' + s.trim().toLowerCase());
  const fmtIn = ms => { const m = Math.round(ms / 60000); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${pad(m % 60)} min`; };

  // ---------------- map centre (whole-world view) ----------------
  function stdOffsetHours() {
    const y = new Date().getFullYear();
    return Math.min(-new Date(y, 0, 1).getTimezoneOffset(), -new Date(y, 6, 1).getTimezoneOffset()) / 60;
  }
  function centerFor(utcH) {
    if (urlCenter !== null) return urlCenter;
    if (opts.centerMode === 'fixed') return wrap180(opts.fixedCenter);
    if (opts.centerMode === 'location') return opts.loc ? opts.loc.lon : stdOffsetHours() * 15;
    return wrap180((12 - utcH) * 15);
  }
  const utcHours = now => { const d = new Date(now); return d.getUTCHours() + d.getUTCMinutes() / 60 + d.getUTCSeconds() / 3600; };

  // ---------------- time-zone letters ----------------
  const EAST = 'ABCDEFGHIKLM', WEST = 'NOPQRSTUVWXY';
  const letter = i => i === 0 ? 'Z' : i > 0 ? EAST[i - 1] : WEST[-i - 1];
  function zoneLabel(z) {
    if (z > 12) return 'M+' + Math.round((z - 12) * 60);
    const b = Math.floor(z), m = Math.round((z - b) * 60);
    return letter(b) + (m ? '+' + m : '');
  }

  // ---------------- static data ----------------
  const zones = window.TZ_DATA.features;
  const idl = window.LINES_DATA.features.filter(f => f.properties.name === 'International Date Line');
  const parallels = window.LINES_DATA.features.filter(f => f.properties.name !== 'International Date Line');
  const stateNames = window.STATE_NAMES || [];
  // [name, lon, lat, scalerank, isCapital, population], most prominent first
  const allCities = (window.CITIES_DATA || []).slice().sort((a, b) => a[3] - b[3] || b[4] - a[4] || b[5] - a[5]);
  const overviewCity = c => c[3] <= 1 || c[5] >= 5e6 || (c[4] && c[3] <= 2);
  const maxRank = z => z < 2.5 ? 4 : z < 4 ? 5 : z < 7 ? 7 : z < 12 ? 8 : 10;
  const OCEANS = [['NORTH|PACIFIC|OCEAN', -150, 30], ['SOUTH|PACIFIC|OCEAN', -125, -30],
    ['NORTH|ATLANTIC|OCEAN', -40, 33], ['SOUTH|ATLANTIC|OCEAN', -15, -28], ['INDIAN|OCEAN', 78, -24], ['ARCTIC OCEAN', 0, 81]];

  function makeSet(world, statesFC) {
    return {
      land: topojson.feature(world, world.objects.land),
      countries: topojson.feature(world, world.objects.countries).features,
      borders: topojson.mesh(world, world.objects.countries, (a, b) => a !== b),
      states: statesFC || { type: 'FeatureCollection', features: [] },
    };
  }
  const LO = makeSet(window.WORLD_DATA, window.STATES_DATA);
  let HI = null, hiState = 'none';

  // political colours by country id (greedy, so neighbours never match); shared by both detail levels
  const PALETTE = ['#f2d24b', '#f2994a', '#86c75a', '#ef8fb3', '#b48ad8', '#e8654f', '#d9c27a'];
  const colorById = {};
  {
    const geoms = window.WORLD_DATA.objects.countries.geometries, nb = topojson.neighbors(geoms);
    const col = [];
    const order = geoms.map((_, i) => i).sort((a, b) => nb[b].length - nb[a].length);
    for (const i of order) {
      const used = new Set(nb[i].map(j => col[j]));
      col[i] = PALETTE.find(c => !used.has(c)) || PALETTE[i % PALETTE.length];
    }
    LO.countries.forEach((f, i) => { if (f.id) colorById[f.id] = col[i]; });
    LO.colors = col;
  }
  const hash = s => { let h = 0; for (const ch of String(s)) h = (h * 31 + ch.charCodeAt(0)) | 0; return Math.abs(h); };
  const colorFor = (f, i, set) => f.id === '010' ? '#eef3f6'
    : (f.id && colorById[f.id]) || (set === LO ? LO.colors[i] : PALETTE[hash(f.properties.name) % PALETTE.length]);

  const SHORT = { 'United States of America': 'United States', 'Dem. Rep. Congo': 'DR Congo', 'Central African Rep.': 'C.A.R.',
    'Bosnia and Herz.': 'Bosnia', 'S. Sudan': 'South Sudan' };
  const countryLabels = LO.countries.map(f => {
    const g = f.geometry; if (!g || f.id === '010') return null;
    let poly = g.coordinates;
    if (g.type === 'MultiPolygon') poly = g.coordinates.reduce((best, p) =>
      d3.geoArea({ type: 'Polygon', coordinates: p }) > d3.geoArea({ type: 'Polygon', coordinates: best }) ? p : best);
    return { name: (SHORT[f.properties.name] || f.properties.name).toUpperCase(), shape: { type: 'Polygon', coordinates: poly } };
  });

  // detailed outlines + borders are loaded the first time you zoom in
  function needHi() {
    if (hiState !== 'none') return;
    hiState = 'loading';
    const load = src => new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
    load('lib/countries-10m.js').then(() => load('lib/states-hi.js')).then(() => {
      HI = makeSet(window.WORLD_HI, window.STATES_HI);
      hiState = 'ready';
      if (FAST) { FAST.hi = fastSet(HI); for (const t of tileCache.values()) if (t.L >= 2) t.dirty = true; }
      requestFrame();
    }).catch(() => { hiState = 'failed'; });
  }

  // ---------------- images + 10° tiles ----------------
  const loadImg = src => new Promise(res => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src; });
  const imgs = {};
  const ready = Promise.all([
    loadImg('lib/night-lights.jpg').then(i => imgs.lights = i),
    loadImg('lib/relief.jpg').then(i => imgs.relief = i),
    loadImg('lib/satellite.jpg').then(i => imgs.satellite = i),
  ]);
  // lib/tiles/<layer>/<row>_<col>.jpg, row 0 = 90–80°N … 15 = 60–70°S, col 0 = 180–170°W
  const TILED = { satellite: true, relief: true, lights: true };
  const imgTiles = {};
  let imgTileT;
  function getImgTile(name, r, c) {
    const key = name + r + '_' + c;
    let t = imgTiles[key];
    if (!t) {
      t = imgTiles[key] = new Image();
      t.onload = () => {      // map tiles drawn with a stand-in get redrawn once the sharp image arrives
        clearTimeout(imgTileT);
        imgTileT = setTimeout(() => { for (const mt of tileCache.values()) if (mt.missing) mt.dirty = true; requestFrame(); }, 80);
      };
      t.src = `lib/tiles/${name}/${r}_${c}.jpg`;
    }
    return t.complete && t.naturalWidth ? t : null;
  }

  // ---------------- canvases ----------------
  const stripC = $('strip'), mapC = $('map');
  const stripX = stripC.getContext('2d'), mapX = mapC.getContext('2d');
  const mk = () => document.createElement('canvas');
  const ctx2 = c => c.getContext('2d');
  const dayC = mk(), nightC = mk(), labC = mk();                  // whole-world strips (zoom 1, and stand-in when zoomed)
  const nsC = mk(), tmpC = mk();
  const nsX = ctx2(nsC), tmpX = ctx2(tmpC);
  let analemma = [], PD = 1;

  // whole equirectangular image re-projected to Miller for the world strip (cached per screen size)
  const warpCache = {};
  function warped(name) {
    const img = imgs[name]; if (!img) return null;
    const key = `${PD}x${dayC.height}`;
    if (warpCache[name] && warpCache[name].key === key) return warpCache[name].c;
    const c = mk(); c.width = PD; c.height = dayC.height;
    const x = ctx2(c), iw = img.naturalWidth, ih = img.naturalHeight;
    for (let ry = 0; ry < c.height; ry++) {
      const syy = clamp((90 - baseLat((ry + 0.5) / dpr)) / 180 * ih, 0, ih - 1);
      x.drawImage(img, 0, syy, iw, 1, 0, ry, PD, 1);
    }
    warpCache[name] = { key, c };
    return c;
  }

  // ---------------- label placement (no overlaps; grid of buckets so it stays fast) ----------------
  const GAP = 6, GC = 96;
  let grid = new Map(), gb = [0, 0, 0, 0];
  function resetBoxes(x0, y0, x1, y1) { grid = new Map(); gb = [x0, y0, x1, y1]; }
  function addBox(b) {
    for (let r = Math.floor(b[1] / GC); r <= Math.floor((b[1] + b[3]) / GC); r++)
      for (let c = Math.floor(b[0] / GC); c <= Math.floor((b[0] + b[2]) / GC); c++) {
        const k = r * 100003 + c; let cell = grid.get(k); if (!cell) grid.set(k, cell = []); cell.push(b);
      }
  }
  function fits(x, y, w, h) {
    if (x < gb[0] + 2 || y < gb[1] + 2 || x + w > gb[2] - 2 || y + h > gb[3] - 2) return false;
    for (let r = Math.floor((y - GAP) / GC); r <= Math.floor((y + h + GAP) / GC); r++)
      for (let c = Math.floor((x - GAP) / GC); c <= Math.floor((x + w + GAP) / GC); c++) {
        const cell = grid.get(r * 100003 + c); if (!cell) continue;
        for (const b of cell) if (x < b[0] + b[2] + GAP && x + w + GAP > b[0] && y < b[1] + b[3] + GAP && y + h + GAP > b[1]) return false;
      }
    addBox([x, y, w, h]); return true;
  }
  function haloText(c, t, x, y, fill, halo, lw) {
    c.lineWidth = lw; c.strokeStyle = halo; c.strokeText(t, x, y);
    c.fillStyle = fill; c.fillText(t, x, y);
  }
  const fontSize = () => clamp(HM / 85, 9, 24);

  // ---------------- whole-world strip (on load, resize, option change) ----------------
  let countryAnch = [], zoneAnch = [];
  function renderStrip(proj) {
    const sat = opts.map === 'satellite', data = LO, F = fontSize();
    const d = ctx2(dayC), path = d3.geoPath(proj, d), measure = d3.geoPath(proj);
    resetBoxes(0, 0, P, HM);
    d.setTransform(dpr, 0, 0, dpr, 0, 0); d.clearRect(0, 0, P, HM);
    d.lineJoin = 'round'; d.lineCap = 'round';
    const raster = (ctx, name, op = 'source-over', alpha = 1, filter = 'none') => {
      const wc = warped(name); if (!wc) return;
      ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalCompositeOperation = op; ctx.globalAlpha = alpha; ctx.filter = filter;
      ctx.drawImage(wc, 0, 0); ctx.restore();
    };

    const ocean = d.createLinearGradient(0, 0, 0, HM);
    ocean.addColorStop(0, '#1c4fae'); ocean.addColorStop(0.5, '#2a6ad0'); ocean.addColorStop(1, '#1c4fae');
    d.fillStyle = ocean; d.fillRect(0, 0, P, HM);
    const dS = opts.depthStr / 100, lS = opts.lightsStr / 100;
    if (opts.depth) raster(d, 'relief', 'overlay', dS, 'contrast(2.6) brightness(1.25)');
    else {
      d.beginPath(); path(data.land);
      d.strokeStyle = 'rgba(90,160,240,.45)'; d.lineWidth = 9; d.stroke();
      d.strokeStyle = 'rgba(130,195,255,.5)'; d.lineWidth = 4; d.stroke();
    }
    d.save(); d.beginPath(); path(data.land); d.clip();
    if (sat && imgs.satellite) raster(d, 'satellite', 'source-over', 1, 'saturate(1.45) contrast(1.2) brightness(0.88)');
    else {
      data.countries.forEach((f, i) => { d.beginPath(); path(f); d.fillStyle = colorFor(f, i, data); d.fill(); });
      if (opts.depth) raster(d, 'relief', 'overlay', 0.75 * dS, 'contrast(1.8)');
    }
    d.restore();

    if (opts.states) {
      d.beginPath(); path(data.states);
      d.strokeStyle = sat ? 'rgba(255,255,255,.45)' : 'rgba(50,35,35,.6)'; d.lineWidth = 0.6; d.stroke();
    }
    d.beginPath(); path(data.borders);
    d.strokeStyle = sat ? 'rgba(255,255,255,.65)' : 'rgba(60,40,40,.65)'; d.lineWidth = sat ? 0.7 : 0.55; d.stroke();
    d.beginPath(); path(data.land); d.strokeStyle = 'rgba(10,20,50,.6)'; d.lineWidth = 0.6; d.stroke();
    if (opts.parallels) {
      d.setLineDash([6, 5]); d.beginPath(); parallels.forEach(f => path(f));
      d.strokeStyle = 'rgba(255,255,255,.35)'; d.lineWidth = 0.8; d.stroke(); d.setLineDash([]);
    }
    if (opts.zoneLines) { d.beginPath(); zones.forEach(f => path(f)); d.strokeStyle = 'rgba(8,14,40,.7)'; d.lineWidth = 0.8; d.stroke(); }
    if (opts.dateLine) {
      d.beginPath(); idl.forEach(f => path(f));
      d.strokeStyle = 'rgba(5,8,25,.95)'; d.lineWidth = 3.4; d.stroke();
      d.setLineDash([4, 4]); d.strokeStyle = 'rgba(255,255,255,.9)'; d.lineWidth = 1.5; d.stroke(); d.setLineDash([]);
    }

    // label anchors (also used by the zoomed view)
    zoneAnch = zones.map(f => {
      const [x, y] = measure.centroid(f);
      return isFinite(x) ? { t: zoneLabel(+f.properties.zone), lon: x / P * 360 - 180, by: y, area: measure.area(f) } : null;
    }).filter(Boolean);
    countryAnch = countryLabels.map(cl => {
      if (!cl) return null;
      const [x, y] = measure.centroid(cl.shape);
      return isFinite(x) ? { t: cl.name, lon: x / P * 360 - 180, by: y, area: measure.area(cl.shape) } : null;
    }).filter(Boolean);

    // time-zone letters
    d.font = `bold ${Math.round(F * 0.95)}px Arial, sans-serif`;
    d.textAlign = 'center'; d.textBaseline = 'middle';
    for (const a of opts.zoneLetters ? zoneAnch : []) {
      if (a.area < 1800) continue;
      const x = wx(a.lon), w = d.measureText(a.t).width + 4;
      if (!fits(x - w / 2, a.by - F / 2, w, F)) continue;
      d.fillStyle = 'rgba(6,12,40,.55)'; d.fillText(a.t, x, a.by);
    }
    // ocean names
    d.font = `italic ${Math.round(F * 1.3)}px Georgia, serif`;
    d.fillStyle = 'rgba(225,238,255,.55)';
    for (const [txt, lon, lat] of opts.oceanNames ? OCEANS : []) {
      const x = wx(lon), y = baseY(lat), lines = txt.split('|'), lh = F * 1.55;
      const w = Math.max(...lines.map(t => d.measureText(t).width)) * 1.4;
      addBox([x - w / 2, y - lh * lines.length / 2, w, lh * lines.length]);
      lines.forEach((t, i) => d.fillText(t.split('').join(' '), x, y + (i - (lines.length - 1) / 2) * lh));
    }

    // night: same map darkened + tinted blue, plus city lights
    const n = ctx2(nightC);
    n.setTransform(1, 0, 0, 1, 0, 0);
    n.clearRect(0, 0, nightC.width, nightC.height);
    n.filter = 'brightness(0.34) saturate(0.55)';
    n.drawImage(dayC, 0, 0);
    n.filter = 'none';
    n.fillStyle = 'rgba(4,14,55,.35)'; n.fillRect(0, 0, nightC.width, nightC.height);
    if (opts.lights) raster(n, 'lights', 'lighter', lS);

    // labels (above the shading)
    const lb = ctx2(labC);
    lb.setTransform(dpr, 0, 0, dpr, 0, 0);
    lb.clearRect(0, 0, P, HM);
    lb.lineJoin = 'round'; lb.textBaseline = 'middle';
    placeLabels(lb, {
      place: (lon, lat) => [[wx(lon), baseY(lat)]],
      placeBy: (lon, by) => [[wx(lon), by]],
      zscale: 1, cityOK: overviewCity, emit: null,
    });
    if (opts.seaNames) {
      lb.textBaseline = 'middle';
      for (const it of placeSeas(lb, (lon, lat) => [[wx(lon), baseY(lat)]], 1)) drawLabel(lb, 'sea', it.t, it.x, it.y);
    }
  }

  // shared by the strip (draws straight away) and the zoomed view (records label positions to redraw every frame)
  function placeLabels(c, L) {
    const F = fontSize(), spacing = v => { if ('letterSpacing' in c) c.letterSpacing = v; };
    const out = [];
    const put = (k, t, x, y, extra) => {
      if (L.emit) out.push(Object.assign({ k, t, x, y }, extra));
      else drawLabel(c, k, t, x, y, extra);
    };
    if (opts.names) {
      c.font = `600 ${Math.round(F * 0.95)}px "Segoe UI", Arial, sans-serif`;
      spacing(`${(F * 0.18).toFixed(1)}px`);
      for (const a of countryAnch) {
        const area = a.area * L.zscale * L.zscale; if (area < 900) continue;
        const w = c.measureText(a.t).width, h = F * 1.1;
        if (w > Math.sqrt(area) * 2.2) continue;
        for (const [x, y] of L.placeBy(a.lon, a.by)) if (fits(x - w / 2 - 2, y - h / 2, w + 4, h)) put('country', a.t, x, y);
      }
      spacing('0px');
    }
    if (opts.cities) {
      c.font = `${Math.round(F * 0.9)}px "Segoe UI", Arial, sans-serif`;
      const h = F * 1.05;
      for (const ct of allCities) {
        if (!L.cityOK(ct)) continue;
        const [name, lon, lat, , cap] = ct;
        if (lat > LAT_TOP || lat < LAT_BOT) continue;
        for (const [x, y] of L.place(lon, lat)) {
          const w = c.measureText(name).width, r = cap ? 2.8 : 2.2;
          let tx;
          if (fits(x - r - 1, y - h / 2, w + r * 2 + 6, h)) tx = r + 4;
          else if (fits(x - w - r - 6, y - h / 2, w + r * 2 + 6, h)) tx = -w - r - 4;
          else continue;
          put('city', name, x, y, { tx, cap });
        }
      }
    }
    if (opts.names) {
      c.font = `italic ${Math.round(F * 0.8)}px "Segoe UI", Arial, sans-serif`;
      const h = F * 0.9;
      for (const [name, lon, lat, postal] of stateNames) {
        for (const [x, y] of L.place(lon, lat)) {
          for (const t of [name, postal]) {
            if (!t) continue;
            const w = c.measureText(t).width;
            if (fits(x - w / 2 - 1, y - h / 2, w + 2, h)) { put('state', t, x, y); break; }
          }
        }
      }
    }
    return out;
  }
  let curFont = '';
  function labelFont(c, k) {
    const F = fontSize();
    const f = k === 'country' ? `600 ${Math.round(F * 0.95)}px "Segoe UI", Arial, sans-serif`
      : k === 'city' ? `${Math.round(F * 0.9)}px "Segoe UI", Arial, sans-serif`
      : k === 'state' ? `italic ${Math.round(F * 0.8)}px "Segoe UI", Arial, sans-serif`
      : k === 'zone' ? `bold ${Math.round(F * 0.95)}px Arial, sans-serif`
      : k === 'sea' ? `italic ${Math.round(F * 0.82)}px Georgia, serif`
      : `italic ${Math.round(F * 1.3)}px Georgia, serif`;
    if (f !== curFont) {
      c.font = curFont = f;
      if ('letterSpacing' in c) c.letterSpacing = k === 'country' ? `${(F * 0.18).toFixed(1)}px` : '0px';
    }
  }
  function drawLabel(c, k, t, x, y, e) {
    if (k === 'country') { c.textAlign = 'center'; haloText(c, t, x, y, 'rgba(255,255,255,.85)', 'rgba(0,0,0,.45)', 3); }
    else if (k === 'city') {
      const r = e.cap ? 2.8 : 2.2;
      c.fillStyle = '#fff'; c.strokeStyle = 'rgba(0,0,0,.8)'; c.lineWidth = 1.2;
      c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); c.stroke();
      if (e.cap) { c.fillStyle = '#e0262a'; c.beginPath(); c.arc(x, y, r * 0.5, 0, TAU); c.fill(); }
      c.textAlign = 'left'; haloText(c, t, x + e.tx, y, '#fff', 'rgba(0,0,0,.6)', 2.6);
    }
    else if (k === 'state') { c.textAlign = 'center'; haloText(c, t, x, y, 'rgba(255,255,255,.7)', 'rgba(0,0,0,.4)', 2.2); }
    else if (k === 'zone') { c.textAlign = 'center'; c.fillStyle = 'rgba(6,12,40,.55)'; c.fillText(t, x, y); }
    else if (k === 'sea') { c.textAlign = 'center'; haloText(c, t, x, y, 'rgba(220,235,255,.8)', 'rgba(5,20,60,.35)', 2.4); }
    else { c.textAlign = 'center'; c.fillStyle = 'rgba(225,238,255,.55)'; c.fillText(t, x, y); }
  }

  // sea, gulf, bay and strait names (Natural Earth): more appear as you zoom in; never on top of another label
  const MARINE = (window.MARINE_DATA || []).slice().sort((a, b) => a[3] - b[3] || b[5] - a[5]);
  const seaLevel = z => z < 1.5 ? 2 : z < 3 ? 3 : z < 6 ? 4.5 : z < 12 ? 5.7 : 9;
  function placeSeas(c, place, z) {
    const out = [], F = fontSize(), lim = seaLevel(z);
    c.font = `italic ${Math.round(F * 0.82)}px Georgia, serif`;
    if ('letterSpacing' in c) c.letterSpacing = '0px';
    for (const s of MARINE) {
      if (s[3] > lim) continue;
      const w = c.measureText(s[0]).width;
      for (const [x, y] of place(s[1], s[2])) if (fits(x - w / 2, y - F / 2, w, F)) out.push({ k: 'sea', t: s[0], x, y });
    }
    return out;
  }

  function build() {
    // Drawing at more than twice the page's pixel size costs a lot on high-density phone screens and looks the same
    W = innerWidth; H = innerHeight; dpr = Math.min(devicePixelRatio || 1, 2);
    SH = Math.round(clamp(H * 0.085, 56, 150));
    HM = H - SH;
    S = HM / (Y0 - millerY(LAT_BOT * D2R));
    P = TAU * S;
    PD = Math.round(P * dpr);
    updateMY();

    stripC.width = Math.round(W * dpr); stripC.height = Math.round(SH * dpr);
    stripC.style.width = W + 'px'; stripC.style.height = SH + 'px';
    mapC.width = Math.round(W * dpr); mapC.height = Math.round(HM * dpr);
    mapC.style.width = W + 'px'; mapC.style.height = HM + 'px'; mapC.style.top = SH + 'px';
    for (const c of [nsC, tmpC]) { c.width = mapC.width; c.height = mapC.height; }
    for (const c of [dayC, nightC, labC]) { c.width = PD; c.height = mapC.height; }

    const proj = d3.geoProjection((l, p) => [l, millerY(p)]).scale(S).translate([P / 2, Y0 * S]).precision(0.3);
    renderStrip(proj);

    const yr = new Date(nowMs()).getUTCFullYear();
    analemma = [];
    for (let i = 0; i <= 366; i++) { const sp = sunPos(Date.UTC(yr, 0, 1 + i, 12)); analemma.push([sp.subLon, sp.dec]); }

    clearTiles(); ov = null;
    positionChrome();
  }

  // ---------------- zoomed view: map tiles ----------------
  // The zoomed map is cut into 512 px tiles at zoom levels 2, 4, 8 … 64. Each tile is drawn once and kept, a few per
  // frame, so moving around only draws the new edges. Until a tile is ready, the whole-world map stands in for it.
  const TS = 512;
  const tileCache = new Map(), pool = [], tileTmp = mk();
  let FAST = null;
  const vOf = lat => Y0 - millerY(clamp(lat, -89, 89) * D2R);      // base y in radians; px = v * S * zoom

  // outlines pre-projected once into flat arrays (u = 0…1 across the world, v as above), split into pieces with bounds
  // (shapes that jump across the 180° line are kept continuous, so no edge runs the width of the world)
  function pack(coords, i0 = 0, i1 = coords.length) {
    const a = new Float32Array((i1 - i0) * 2); let u0 = 2, u1 = -1, v0 = 1e9, v1 = -1e9, wrap = 0, prev = coords[i0][0];
    for (let i = i0, j = 0; i < i1; i++, j += 2) {
      const lon = coords[i][0];
      if (lon - prev > 180) wrap -= 360; else if (lon - prev < -180) wrap += 360;
      prev = lon;
      const u = (lon + wrap + 180) / 360, v = vOf(coords[i][1]);
      a[j] = u; a[j + 1] = v;
      if (u < u0) u0 = u; if (u > u1) u1 = u; if (v < v0) v0 = v; if (v > v1) v1 = v;
    }
    return { a, b: [u0, v0, u1, v1] };
  }
  function partsOf(g, out = []) {
    if (!g) return out;
    const addRings = rings => {
      const rs = rings.map(r => pack(r)), b = [2, 1e9, -1, -1e9];
      for (const r of rs) { b[0] = Math.min(b[0], r.b[0]); b[1] = Math.min(b[1], r.b[1]); b[2] = Math.max(b[2], r.b[2]); b[3] = Math.max(b[3], r.b[3]); }
      out.push({ b, r: rs.map(r => r.a) });
    };
    const addLine = l => { for (let i = 0; i < l.length - 1; i += 199) { const p = pack(l, i, Math.min(l.length, i + 200)); out.push({ b: p.b, r: [p.a] }); } };
    switch (g.type) {
      case 'Polygon': addRings(g.coordinates); break;
      case 'MultiPolygon': g.coordinates.forEach(addRings); break;
      case 'LineString': addLine(g.coordinates); break;
      case 'MultiLineString': g.coordinates.forEach(addLine); break;
      case 'GeometryCollection': g.geometries.forEach(x => partsOf(x, out)); break;
      case 'Feature': partsOf(g.geometry, out); break;
      case 'FeatureCollection': g.features.forEach(f => partsOf(f.geometry, out)); break;
    }
    return out;
  }
  const fastSet = set => ({
    land: partsOf(set.land), borders: partsOf(set.borders), states: partsOf(set.states),
    countries: set.countries.map((f, i) => ({ color: colorFor(f, i, set), parts: partsOf(f.geometry) })),
  });
  function ensureFast() {
    if (FAST) return;
    FAST = {
      lo: fastSet(LO), hi: HI ? fastSet(HI) : null,
      zones: partsOf({ type: 'FeatureCollection', features: zones }),
      parallels: partsOf({ type: 'FeatureCollection', features: parallels }),
      idl: partsOf({ type: 'FeatureCollection', features: idl }),
    };
  }

  // Trace a ring/line, skipping runs of points that lie off the tile on the same side (exact for fills and strokes)
  function traceRing(c, a, ox, kx, ky, R, close) {
    const n = a.length;
    let x = a[0] * kx + ox, y = a[1] * ky;
    c.moveTo(x, y);
    let run = (x < R[0] ? 1 : 0) | (x > R[2] ? 2 : 0) | (y < R[1] ? 4 : 0) | (y > R[3] ? 8 : 0), hold = false, hx = 0, hy = 0;
    for (let i = 2; i < n; i += 2) {
      x = a[i] * kx + ox; y = a[i + 1] * ky;
      const code = (x < R[0] ? 1 : 0) | (x > R[2] ? 2 : 0) | (y < R[1] ? 4 : 0) | (y > R[3] ? 8 : 0);
      if (code & run) { run &= code; hold = true; hx = x; hy = y; continue; }
      if (hold) { c.lineTo(hx, hy); hold = false; }
      c.lineTo(x, y); run = code;
    }
    if (hold) c.lineTo(hx, hy);
    if (close) c.closePath();
  }
  function drawParts(c, parts, G, close) {
    const R = G.R;
    for (const p of parts) {
      const b = p.b;
      if (b[3] * G.ky < R[1] || b[1] * G.ky > R[3]) continue;
      for (const ox of G.offs) {
        if (b[2] * G.kx + ox < R[0] || b[0] * G.kx + ox > R[2]) continue;
        for (const a of p.r) traceRing(c, a, ox, G.kx, G.ky, R, close);
      }
    }
  }

  // re-project an equirectangular image into the Miller tile, in bands only as thin as the curvature needs
  function warpInto(c, name, x0, y0, x1, y1, Zl) {
    const whole = imgs[name]; if (!whole) return false;
    const PWL = P * Zl, iw = whole.naturalWidth, ih = whole.naturalHeight;
    const useTiles = TILED[name] && PWL / 360 * dpr > iw / 360 * 1.15;
    const lonA = x0 / PWL * 360 - 180, lonB = x1 / PWL * 360 - 180;
    const latOf = y => clamp(baseLat(y / Zl), -89.99, 89.99);
    const X = lon => (lon + 180) / 360 * PWL;
    const minH = 1 / dpr;
    let missing = false;
    const drawWhole = (a, b, la, lb, off, dy, dh) =>
      c.drawImage(whole, (a + 180) / 360 * iw, (90 - la) / 180 * ih, Math.max((b - a) / 360 * iw, 0.01), Math.max((la - lb) / 180 * ih, 0.01),
        X(a + off), dy, X(b + off) - X(a + off), dh);
    const band = (ya, yb, la, lb) => {
      const ym = (ya + yb) / 2, lm = latOf(ym);
      if (yb - ya > minH * 1.5 && la !== lb && Math.abs(lm - (la + lb) / 2) / Math.abs(la - lb) * (yb - ya) * dpr > 0.3) {
        band(ya, ym, la, lm); band(ym, yb, lm, lb); return;
      }
      if (la <= lb) return;
      for (let k = Math.floor((lonA + 180) / 360); k <= Math.floor((lonB + 180) / 360); k++) {
        const off = 360 * k, ca = Math.max(lonA, -180 + off) - off, cb = Math.min(lonB, 180 + off) - off;
        if (cb <= ca) continue;
        if (!useTiles) { drawWhole(ca, cb, la, lb, off, ya, yb - ya); continue; }
        const c0 = Math.floor((ca + 180) / 10), c1 = Math.min(35, Math.floor((cb + 180 - 1e-9) / 10));
        const r0 = Math.floor((90 - la) / 10), r1 = Math.floor((90 - lb - 1e-9) / 10);
        for (let r = r0; r <= r1; r++) {
          const tt = 90 - r * 10, lt = Math.min(la, tt), lbb = Math.max(lb, tt - 10);
          if (lt <= lbb) continue;
          const dy = ya + (la - lt) / (la - lb) * (yb - ya), dh = (lt - lbb) / (la - lb) * (yb - ya);
          for (let col = c0; col <= c1; col++) {
            const tl = -180 + col * 10, ia = Math.max(ca, tl), ib = Math.min(cb, tl + 10);
            if (ib <= ia) continue;
            const t = r >= 0 && r <= 15 ? getImgTile(name, r, col) : null;
            if (t) {
              const tw = t.naturalWidth, th = t.naturalHeight;
              c.drawImage(t, (ia - tl) / 10 * tw, (tt - lt) / 10 * th, (ib - ia) / 10 * tw, Math.max((lt - lbb) / 10 * th, 0.01),
                X(ia + off), dy, X(ib + off) - X(ia + off), dh);
            } else { if (r <= 15) missing = true; drawWhole(ia, ib, lt, lbb, off, dy, dh); }
          }
        }
      }
    };
    band(y0, y1, latOf(y0), latOf(y1));
    return missing;
  }

  function renderTile(t) {
    const Zl = 2 ** t.L, PWL = P * Zl, X0 = t.tx * TS, Yt = t.ty * TS;
    const dev = Math.round(TS * dpr), sc = dev / TS;
    for (const k of ['day', 'night']) {
      if (!t[k]) t[k] = pool.pop() || mk();
      if (t[k].width !== dev || t[k].height !== dev) { t[k].width = dev; t[k].height = dev; }
    }
    if (tileTmp.width !== dev || tileTmp.height !== dev) { tileTmp.width = dev; tileTmp.height = dev; }
    const sat = opts.map === 'satellite', data = (Zl >= 4 && FAST.hi) || FAST.lo;
    const G = { kx: PWL, ky: S * Zl, R: [X0 - 6, Yt - 6, X0 + TS + 6, Yt + TS + 6], offs: [-PWL, 0, PWL] };
    const toLevel = c => c.setTransform(sc, 0, 0, sc, -X0 * sc, -Yt * sc);
    t.missing = false;
    const ras = (ctx, name, op, alpha, filter) => {
      if (!imgs[name]) return;
      const tc = ctx2(tileTmp);
      tc.setTransform(1, 0, 0, 1, 0, 0); tc.clearRect(0, 0, dev, dev);
      toLevel(tc); tc.imageSmoothingEnabled = true; tc.imageSmoothingQuality = 'high';
      if (warpInto(tc, name, X0, Yt, X0 + TS, Yt + TS, Zl)) t.missing = true;
      ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalCompositeOperation = op; ctx.globalAlpha = alpha; ctx.filter = filter;
      ctx.drawImage(tileTmp, 0, 0); ctx.restore();
    };

    const d = ctx2(t.day);
    d.setTransform(1, 0, 0, 1, 0, 0); d.clearRect(0, 0, dev, dev);
    toLevel(d); d.lineJoin = 'round'; d.lineCap = 'round';
    const ocean = d.createLinearGradient(0, 0, 0, HM * Zl);
    ocean.addColorStop(0, '#1c4fae'); ocean.addColorStop(0.5, '#2a6ad0'); ocean.addColorStop(1, '#1c4fae');
    d.fillStyle = ocean; d.fillRect(X0, Yt, TS, TS);
    const dS = opts.depthStr / 100, lS = opts.lightsStr / 100;
    if (opts.depth) ras(d, 'relief', 'overlay', dS, 'contrast(2.6) brightness(1.25)');
    else {
      d.beginPath(); drawParts(d, data.land, G, true);
      d.strokeStyle = 'rgba(90,160,240,.45)'; d.lineWidth = 9; d.stroke();
      d.strokeStyle = 'rgba(130,195,255,.5)'; d.lineWidth = 4; d.stroke();
    }
    d.save(); d.beginPath(); drawParts(d, data.land, G, true); d.clip('evenodd');
    if (sat && imgs.satellite) ras(d, 'satellite', 'source-over', 1, 'saturate(1.45) contrast(1.2) brightness(0.88)');
    else {
      for (const ct of data.countries) { d.beginPath(); drawParts(d, ct.parts, G, true); d.fillStyle = ct.color; d.fill('evenodd'); }
      if (opts.depth) ras(d, 'relief', 'overlay', 0.75 * dS, 'contrast(1.8)');
    }
    d.restore();

    if (opts.states) {
      d.beginPath(); drawParts(d, data.states, G, false);
      d.strokeStyle = sat ? 'rgba(255,255,255,.45)' : 'rgba(50,35,35,.6)'; d.lineWidth = 0.75; d.stroke();
    }
    d.beginPath(); drawParts(d, data.borders, G, false);
    d.strokeStyle = sat ? 'rgba(255,255,255,.65)' : 'rgba(60,40,40,.65)'; d.lineWidth = sat ? 1.1 : 0.9; d.stroke();
    d.beginPath(); drawParts(d, data.land, G, true); d.strokeStyle = 'rgba(10,20,50,.6)'; d.lineWidth = 0.75; d.stroke();
    if (opts.parallels) {
      d.setLineDash([6, 5]); d.beginPath(); drawParts(d, FAST.parallels, G, false);
      d.strokeStyle = 'rgba(255,255,255,.35)'; d.lineWidth = 0.8; d.stroke(); d.setLineDash([]);
    }
    if (opts.zoneLines) { d.beginPath(); drawParts(d, FAST.zones, G, true); d.strokeStyle = 'rgba(8,14,40,.7)'; d.lineWidth = 1; d.stroke(); }
    if (opts.dateLine) {
      d.beginPath(); drawParts(d, FAST.idl, G, false);
      d.strokeStyle = 'rgba(5,8,25,.95)'; d.lineWidth = 3.4; d.stroke();
      d.setLineDash([4, 4]); d.strokeStyle = 'rgba(255,255,255,.9)'; d.lineWidth = 1.5; d.stroke(); d.setLineDash([]);
    }

    const n = ctx2(t.night);
    n.setTransform(1, 0, 0, 1, 0, 0); n.clearRect(0, 0, dev, dev);
    n.filter = 'brightness(0.34) saturate(0.55)'; n.drawImage(t.day, 0, 0); n.filter = 'none';
    n.fillStyle = 'rgba(4,14,55,.35)'; n.fillRect(0, 0, dev, dev);
    if (opts.lights) ras(n, 'lights', 'lighter', lS, 'none');
  }

  const levelFor = z => clamp(Math.ceil(Math.log2(z) - 0.2), 1, 6);
  // the tiles of level L covering the screen, with where each lands
  function tileList(L) {
    const Zl = 2 ** L, PWL = P * Zl, s = Z / Zl, n = Math.ceil(PWL / TS), ny = Math.ceil(HM * Zl / TS);
    const lxC = (VC + 180) / 360 * PWL, lyC = MY * Zl;
    const lx0 = lxC - W / 2 / s, lx1 = lxC + W / 2 / s, ly0 = lyC - HM / 2 / s, ly1 = lyC + HM / 2 / s;
    const ty0 = Math.max(0, Math.floor(ly0 / TS)), ty1 = Math.min(ny - 1, Math.floor(ly1 / TS));
    const out = [];
    for (let k = Math.floor(lx0 / PWL) - 1; k <= Math.floor(lx1 / PWL); k++) {
      const a = Math.max(0, Math.floor((lx0 - k * PWL) / TS) - 1), b = Math.min(n - 1, Math.floor((lx1 - k * PWL) / TS));
      for (let tx = a; tx <= b; tx++) {
        const left = tx * TS + k * PWL; if (left + TS < lx0 || left > lx1) continue;
        for (let ty = ty0; ty <= ty1; ty++) {
          const top = ty * TS;
          const x0 = Math.round((W / 2 + (left - lxC) * s) * dpr), x1 = Math.round((W / 2 + (left + TS - lxC) * s) * dpr);
          const y0 = Math.round((HM / 2 + (top - lyC) * s) * dpr), y1 = Math.round((HM / 2 + (top + TS - lyC) * s) * dpr);
          const dist = Math.hypot((x0 + x1) / 2 - W * dpr / 2, (y0 + y1) / 2 - HM * dpr / 2);
          out.push({ key: `${L}/${tx}/${ty}`, L, tx, ty, x0, x1, y0, y1, dist });
        }
      }
    }
    return out;
  }
  const maxTiles = () => Math.max(24, Math.round(72 / (dpr * dpr)));
  function clearTiles() {
    for (const t of tileCache.values()) { if (pool.length < 16) pool.push(t.day, t.night); }
    tileCache.clear();
  }
  // render missing tiles nearest the centre first, for about 12 ms per frame
  function tilePass(allowRender) {
    const L = levelFor(Z), list = tileList(L), stamp = performance.now();
    const todo = [], seen = new Set();
    for (const v of list) {
      const t = tileCache.get(v.key); v.t = t;
      if (t) t.used = stamp;
      if ((!t || !t.ready || t.dirty) && !seen.has(v.key)) { seen.add(v.key); todo.push(v); }
    }
    let pending = todo.length;
    if (allowRender && todo.length) {
      if (2 ** L >= 4) needHi();
      ensureFast();
      todo.sort((a, b) => ((a.t && a.t.ready) ? 1 : 0) - ((b.t && b.t.ready) ? 1 : 0) || a.dist - b.dist);
      const t0 = performance.now();
      for (const v of todo) {
        if (performance.now() - t0 > 12) break;
        let t = tileCache.get(v.key);
        if (!t) { t = { key: v.key, L: v.L, tx: v.tx, ty: v.ty, used: stamp }; tileCache.set(v.key, t); }
        const r0 = performance.now();
        renderTile(t); t.ready = true; t.dirty = false; pending--;
        perfAdd('tiles', r0); if (PERF) perfAcc.tileN = (perfAcc.tileN || 0) + 1;
      }
      for (const v of list) v.t = tileCache.get(v.key);
      if (tileCache.size > maxTiles()) {
        const old = [...tileCache.values()].filter(t => t.used !== stamp).sort((a, b) => a.used - b.used);
        for (const t of old.slice(0, tileCache.size - maxTiles())) {
          tileCache.delete(t.key); if (pool.length < 16) pool.push(t.day, t.night);
        }
      }
    }
    return { L, list, pending };
  }
  // the whole-world strip stretched to the current view (instant stand-in for tiles not drawn yet)
  function drawStripScaled(ctx, strip) {
    const a = Z * P * dpr / PD, ox = dpr * W / 2 - a * (VC + 180) / 360 * PD, oy = dpr * (HM / 2 - MY * Z);
    for (let k = -2; k <= 2; k++) {
      const x = ox + k * a * PD;
      if (x > ctx.canvas.width || x + a * PD < 0) continue;
      const s0 = clamp(-x / a, 0, PD), s1 = clamp((ctx.canvas.width - x) / a, 0, PD);
      if (s1 <= s0) continue;
      const t0 = clamp(-oy / Z, 0, strip.height), t1 = clamp((ctx.canvas.height - oy) / Z, 0, strip.height);
      ctx.drawImage(strip, s0, t0, s1 - s0, t1 - t0, x + s0 * a, oy + t0 * Z, (s1 - s0) * a, (t1 - t0) * Z);
    }
  }
  function drawTiles(ctx, which, plan) {
    if (plan.pending) {
      drawStripScaled(ctx, which === 'day' ? dayC : nightC);
      for (const L2 of [plan.L - 1, plan.L + 1]) {
        if (L2 < 1 || L2 > 6) continue;
        for (const v of tileList(L2)) { const t = tileCache.get(v.key); if (t && t.ready) ctx.drawImage(t[which], v.x0, v.y0, v.x1 - v.x0, v.y1 - v.y0); }
      }
    }
    for (const v of plan.list) if (v.t && v.t.ready) ctx.drawImage(v.t[which], v.x0, v.y0, v.x1 - v.x0, v.y1 - v.y0);
  }

  // ---------------- day / night shading ----------------
  function makeShadeBuf(w, h) {
    const mc = mk(), gc = mk(); mc.width = gc.width = w; mc.height = gc.height = h;
    const B = { w, h, mc, gc, mi: ctx2(mc).createImageData(w, h), gi: ctx2(gc).createImageData(w, h) };
    const g = B.gi.data;                     // the glow is one colour; only its alpha changes from frame to frame
    for (let i = 0; i < g.length; i += 4) { g[i] = 150; g[i + 1] = 222; g[i + 2] = 255; }
    return B;
  }
  let SB = null, OB = null;                  // screen-sized (whole map) and padded (zoomed) buffers
  // how dark (0–255) for each sun altitude, in 0.1° steps from −90° to +90°: depends on the edge style and twilight mode
  let maskKey = '', maskLUT = null;
  function getMaskLUT() {
    const key = opts.terminator + '|' + opts.twilightMode;
    if (key === maskKey) return maskLUT;
    const soft = opts.terminator !== 'sharp', lut = new Uint8Array(1801);
    const edge = (alt, lv, w) => smooth((lv - alt) / w + 0.5);           // 0 above the level, 1 below it
    for (let i = 0; i <= 1800; i++) {
      const alt = i / 10 - 90;
      let v;
      switch (opts.twilightMode) {
        case 'civil': v = edge(alt, -6, soft ? 5 : 1); break;
        case 'nautical': v = edge(alt, -12, soft ? 5 : 1); break;
        case 'astro': v = edge(alt, -18, soft ? 5 : 1); break;
        case 'all': {                                                     // each twilight band a step darker
          const w = soft ? 2.5 : 0.6;
          v = 0.32 * edge(alt, -0.833, w) + 0.24 * edge(alt, -6, w) + 0.2 * edge(alt, -12, w) + 0.24 * edge(alt, -18, w);
          break;
        }
        default: v = soft ? smooth((1 - alt) / 8) : edge(alt, -0.833, 1.2);
      }
      lut[i] = Math.round(255 * v);
    }
    maskKey = key; return (maskLUT = lut);
  }
  // The same two curves looked up by sin(altitude), which is what the shading works out per pixel, so no trig per pixel.
  // 4096 steps: about 0.03° of altitude near the horizon, where the edges are.
  const SN = 4096;
  let shadeKey = '', shadeM = null, shadeG = null;
  function getShadeLUT() {
    const lut = getMaskLUT();
    if (shadeKey === maskKey) return;
    shadeM = new Uint8Array(SN + 1); shadeG = new Uint8Array(SN + 1);
    for (let k = 0; k <= SN; k++) {
      const alt = Math.asin(k / SN * 2 - 1) * R2D;
      shadeM[k] = lut[Math.round((alt + 90) * 10)];
      shadeG[k] = 255 * (0.10 * smooth((alt + 1) / 25) + 0.16 * Math.exp(-((alt - 2) ** 2) / 20));
    }
    shadeKey = maskKey;
  }
  function shadeInto(sp, B, x0, y0, x1, y1) {
    getShadeLUT();
    const LM = shadeM, LG = shadeG, half = SN / 2;
    const sd = Math.sin(sp.dec * D2R), cd = Math.cos(sp.dec * D2R), sl = sp.subLon * D2R;
    const m = B.mi.data, g = B.gi.data, w = B.w, h = B.h;
    const cosD = new Float32Array(w);
    for (let x = 0; x < w; x++) cosD[x] = Math.cos(lonAt(x0 + (x + 0.5) / w * (x1 - x0)) * D2R - sl);
    for (let y = 0, i = 3; y < h; y++) {
      const lat = clamp(latAt(y0 + (y + 0.5) / h * (y1 - y0)), -90, 90) * D2R, a = Math.sin(lat) * sd, b = Math.cos(lat) * cd;
      for (let x = 0; x < w; x++, i += 4) {
        let s = a + b * cosD[x]; s = s < -1 ? -1 : s > 1 ? 1 : s;
        const k = (s + 1) * half + 0.5 | 0;
        m[i] = LM[k]; g[i] = LG[k];
      }
    }
    ctx2(B.mc).putImageData(B.mi, 0, 0);
    ctx2(B.gc).putImageData(B.gi, 0, 0);
  }

  // ---------------- zoomed overlay: shading, twilight lines, labels ----------------
  // Worked out for an area bigger than the screen, then just moved/scaled while you drag or zoom;
  // redone when you stop, every 10 s, or when you move past its edge.
  let ov = null;
  function computeOverlay(now) {
    const sp = sunPos(now), px = W * 0.5, py = HM * 0.5;
    const x0 = -px, x1 = W + px, y0 = -py, y1 = HM + py;
    const ow = 960, oh = Math.round(ow * (y1 - y0) / (x1 - x0));
    if (!OB || OB.w !== ow || OB.h !== oh) OB = makeShadeBuf(ow, oh);
    shadeInto(sp, OB, x0, y0, x1, y1);
    const dxOf = x => (x - W / 2) / (S * Z) * R2D, byOf = y => MY + (y - HM / 2) / Z;
    const store = p => { p.dx = dxOf(p.x); p.by = byOf(p.y); return p; };
    ov = {
      slot: Math.floor(now / 10000), Z, VC, MY, dx0: dxOf(x0), dx1: dxOf(x1), by0: byOf(y0), by1: byOf(y1),
      lines: Z >= 2 && opts.twilight ? computeTwilight(now, sp, x0, y0, x1, y1, dxOf, byOf) : [],
      labels: computeLabels(x0, y0, x1, y1).map(store),
    };
  }
  const ovX = dx => W / 2 + (dx - wrap180(VC - ov.VC)) * D2R * S * Z;
  const ovY = by => HM / 2 + (by - MY) * Z;
  const ovFresh = now => ov && ov.slot === Math.floor(now / 10000) && Z / ov.Z < 1.5 && ov.Z / Z < 1.5 &&
    ovX(ov.dx0) <= 0 && ovX(ov.dx1) >= W && ovY(ov.by0) <= 0 && ovY(ov.by1) >= HM;
  function ensureOverlay(now) {
    if (ovFresh(now)) return;
    const t = performance.now(); computeOverlay(now); perfAdd('overlay', t);
  }

  function computeLabels(x0, y0, x1, y1) {
    const c = mapX, F = fontSize();
    resetBoxes(x0, y0, x1, y1);
    c.save(); c.setTransform(1, 0, 0, 1, 0, 0);
    const out = [];
    // time-zone letters
    c.font = `bold ${Math.round(F * 0.95)}px Arial, sans-serif`;
    for (const a of opts.zoneLetters ? zoneAnch : []) {
      if (a.area * Z * Z < 1800) continue;
      const w = c.measureText(a.t).width + 4;
      for (const x of xsIn(a.lon, x0, x1)) {
        const y = HM / 2 + (a.by - MY) * Z;
        if (fits(x - w / 2, y - F / 2, w, F)) out.push({ k: 'zone', t: a.t, x, y });
      }
    }
    // ocean names
    c.font = `italic ${Math.round(F * 1.3)}px Georgia, serif`;
    for (const [txt, lon, lat] of opts.oceanNames ? OCEANS : []) {
      const lines = txt.split('|'), lh = F * 1.55, w = Math.max(...lines.map(t => c.measureText(t).width)) * 1.4;
      for (const x of xsIn(lon, x0, x1)) {
        const y = sy(lat);
        addBox([x - w / 2, y - lh * lines.length / 2, w, lh * lines.length]);
        lines.forEach((t, i) => out.push({ k: 'ocean', t: t.split('').join(' '), x, y: y + (i - (lines.length - 1) / 2) * lh }));
      }
    }
    out.push(...placeLabels(c, {
      place: (lon, lat) => xsIn(lon, x0, x1).map(x => [x, sy(lat)]),
      placeBy: (lon, by) => xsIn(lon, x0, x1).map(x => [x, HM / 2 + (by - MY) * Z]),
      zscale: Z, cityOK: ct => ct[3] <= maxRank(Z), emit: true,
    }));
    if (opts.seaNames) out.push(...placeSeas(c, (lon, lat) => xsIn(lon, x0, x1).map(x => [x, sy(lat)]), Z));
    c.restore(); curFont = '';
    return out;
  }
  function drawLabels(m) {
    m.lineJoin = 'round'; m.textBaseline = 'middle'; curFont = '';
    for (const it of ov.labels) {
      const x = ovX(it.dx), y = ovY(it.by);
      if (x < -400 || x > W + 400 || y < -30 || y > HM + 30) continue;
      labelFont(m, it.k);
      drawLabel(m, it.k, it.t, x, y, it);
    }
    if ('letterSpacing' in m) m.letterSpacing = '0px';
    curFont = '';
  }

  // sunset / twilight contour lines (marching squares over a 10 px grid)
  function computeTwilight(now, sp0, X0, Y0b, X1, Y1, dxOf, byOf) {
    const G = 10, cols = Math.ceil((X1 - X0) / G) + 1, rows = Math.ceil((Y1 - Y0b) / G) + 1;
    const lonC = new Float64Array(cols), sinR = new Float64Array(rows), cosR = new Float64Array(rows);
    for (let c = 0; c < cols; c++) lonC[c] = lonAt(X0 + c * G);
    for (let r = 0; r < rows; r++) { const l = clamp(latAt(Y0b + r * G), -90, 90) * D2R; sinR[r] = Math.sin(l); cosR[r] = Math.cos(l); }
    const grid = sp => {
      const out = new Float32Array(rows * cols), sd = Math.sin(sp.dec * D2R), cd = Math.cos(sp.dec * D2R);
      const cosH = lonC.map(l => Math.cos((l - sp.subLon) * D2R));
      for (let r = 0, i = 0; r < rows; r++) for (let c = 0; c < cols; c++, i++)
        out[i] = Math.asin(clamp(sinR[r] * sd + cosR[r] * cd * cosH[c], -1, 1)) * R2D;
      return out;
    };
    const march = (g, lv) => {
      const segs = [];
      for (let r = 0; r < rows - 1; r++) for (let c = 0; c < cols - 1; c++) {
        const i = r * cols + c, v0 = g[i] - lv, v1 = g[i + 1] - lv, v2 = g[i + cols + 1] - lv, v3 = g[i + cols] - lv;
        if ((v0 < 0) === (v1 < 0) && (v1 < 0) === (v2 < 0) && (v2 < 0) === (v3 < 0)) continue;
        const x0 = X0 + c * G, y0 = Y0b + r * G, p = [];
        if ((v0 < 0) !== (v1 < 0)) p.push(x0 + v0 / (v0 - v1) * G, y0);
        if ((v1 < 0) !== (v2 < 0)) p.push(x0 + G, y0 + v1 / (v1 - v2) * G);
        if ((v2 < 0) !== (v3 < 0)) p.push(x0 + G - v2 / (v2 - v3) * G, y0 + G);
        if ((v3 < 0) !== (v0 < 0)) p.push(x0, y0 + G - v3 / (v3 - v0) * G);
        if (p.length >= 4) segs.push(p[0], p[1], p[2], p[3]);
        if (p.length === 8) segs.push(p[4], p[5], p[6], p[7]);
      }
      return segs;
    };
    // label each line a little above your pin (if on screen) or the screen centre, so the place itself stays readable
    let fx = W / 2, fy = HM / 2;
    if (opts.loc && opts.loc.src === 'gps') {
      const xs = sxs(opts.loc.lon, 0), y = sy(opts.loc.lat);
      if (xs.length && y > 0 && y < HM) { fx = xs[0]; fy = y; }
    }
    fy = Math.max(30, fy - HM * 0.2);
    const lines = [];
    const add = (segs, color, width, label, dash) => {
      if (!segs.length) return;
      let best = null, bd = Infinity;
      for (let i = 0; i < segs.length; i += 4) {
        const x = (segs[i] + segs[i + 2]) / 2, y = (segs[i + 1] + segs[i + 3]) / 2;
        if (x < 40 || x > W - 200 || y < 20 || y > HM - 20) continue;
        const dd = (x - fx) ** 2 + (y - fy) ** 2;
        if (dd < bd) { bd = dd; best = [x, y]; }
      }
      const st = new Float32Array(segs.length);
      for (let i = 0; i < segs.length; i += 2) { st[i] = dxOf(segs[i]); st[i + 1] = byOf(segs[i + 1]); }
      lines.push({ color, width, dash, segs: st,
        label: best ? { text: label(wrap180(lonAt(best[0]) - sp0.subLon) > 0), dx: dxOf(best[0] + 6), by: byOf(best[1] - 8) } : null });
    };
    const g0 = grid(sp0);
    for (const [mins, alpha] of [[60, .75], [30, .85], [15, .95]]) {
      add(march(grid(sunPos(now + mins * 60000)), -0.833), `rgba(255,214,120,${alpha})`, 1.4,
        dusk => `${dusk ? 'Sunset' : 'Sunrise'} in ${mins} min`, [7, 5]);
    }
    add(march(g0, -18), 'rgba(140,150,255,.85)', 1.3, dusk => dusk ? 'Full dark' : 'First light');
    add(march(g0, -12), 'rgba(175,140,255,.85)', 1.3, dusk => dusk ? 'Nautical twilight ends' : 'Nautical dawn');
    add(march(g0, -6), 'rgba(255,140,170,.9)', 1.5, dusk => dusk ? 'Civil twilight ends' : 'Civil dawn');
    add(march(g0, -0.833), 'rgba(255,190,80,1)', 2.2, dusk => dusk ? 'Sunset now' : 'Sunrise now');
    return lines;
  }
  function drawTwilight(m) {
    const F = fontSize();
    m.lineCap = 'round';
    for (const L of ov.lines) {
      const s = L.segs;
      m.beginPath();
      for (let i = 0; i < s.length; i += 4) { m.moveTo(ovX(s[i]), ovY(s[i + 1])); m.lineTo(ovX(s[i + 2]), ovY(s[i + 3])); }
      m.strokeStyle = 'rgba(0,0,0,.5)'; m.lineWidth = L.width + 2.2; m.stroke();
      if (L.dash) m.setLineDash(L.dash);
      m.strokeStyle = L.color; m.lineWidth = L.width; m.stroke();
      m.setLineDash([]);
    }
    m.font = `600 ${Math.round(F * 0.85)}px "Segoe UI", Arial, sans-serif`; m.textBaseline = 'middle'; m.textAlign = 'left';
    for (const L of ov.lines) if (L.label) haloText(m, L.label.text, ovX(L.label.dx), ovY(L.label.by), L.color, 'rgba(0,0,0,.75)', 3);
  }

  // ---------------- heat maps, grid, moon, ISS ----------------
  // light pollution and population are pre-computed images (see docs/SOURCES.md), loaded the first time they are shown
  // [option, image name]; carbon monoxide has one image per calendar month (a typical month, see docs/SOURCES.md)
  const coMonth = () => String(new Date(nowMs()).getUTCMonth() + 1).padStart(2, '0');
  const HEAT = [['co', () => 'co' + coMonth()], ['lightPol', () => 'lightpol'], ['pop', () => 'pop'], ['ships', () => 'ships'], ['grid', () => 'grid'], ['airRoutes', () => 'air']];
  const HEAT_SRC = { lightpol: 'lib/light-pollution.png', pop: 'lib/population.png', air: 'lib/air-routes.png', ships: 'lib/shipping-lanes.png', grid: 'lib/power-grid.png' };
  const heatSrc = name => name.startsWith('co') ? `lib/co/${name.slice(2)}.png` : HEAT_SRC[name];
  const heatLoading = {};
  function heatStrip(name) {
    if (!imgs[name]) {
      if (!heatLoading[name]) heatLoading[name] = loadImg(heatSrc(name)).then(i => { imgs[name] = i; requestFrame(); });
      return null;
    }
    return warped(name);
  }

  // draw a continuous line of [lon, lat] points (longitudes may run past ±180), once for every copy of the world on screen
  function geoPath(m, pts) {
    if (pts.length < 2) return;
    const PZ = P * Z, k = S * Z * D2R;
    let lon = pts[0][0];
    const xs = new Float32Array(pts.length), ys = new Float32Array(pts.length);
    let x0 = Infinity, x1 = -Infinity;
    const base = sx(lon);
    for (let i = 0; i < pts.length; i++) {
      let L = pts[i][0];
      if (i) { while (L - lon > 180) L -= 360; while (L - lon < -180) L += 360; }
      lon = L;
      xs[i] = base + (L - pts[0][0]) * k; ys[i] = sy(clamp(pts[i][1], -89, 89));
      if (xs[i] < x0) x0 = xs[i]; if (xs[i] > x1) x1 = xs[i];
    }
    for (let c = -4; c <= 4; c++) {
      const off = c * PZ;
      if (x1 + off < -50 || x0 + off > W + 50) continue;
      m.moveTo(xs[0] + off, ys[0]);
      for (let i = 1; i < xs.length; i++) m.lineTo(xs[i] + off, ys[i]);
    }
  }
  const circlePts = (lat, lon, r, n = 120) => { const out = []; for (let i = 0; i <= n; i++) out.push(destPt(lat, lon, r, i / n * 360)); return out; };

  function drawISS(m, now) {
    const q = issQuality(now), F = fontSize();
    const p = ISS.at(now);
    // ground track: the last ~half orbit faint, the next orbit and a half dashed
    const past = [], next = [];
    for (let t = -45; t <= 0; t += 0.5) past.push(ISS.at(now + t * 60000));
    for (let t = 0; t <= (opts.issNext ? ISS_AHEAD * issOrbit / 60000 : 140); t += 0.5) next.push(ISS.at(now + t * 60000));
    const ll = a => a.map(o => [o.lon, o.lat]);
    const sure = q === 'live' ? 1 : q === 'approx' ? 0.8 : 0.55;
    m.lineCap = 'round';
    m.beginPath(); geoPath(m, ll(past)); m.strokeStyle = `rgba(255,240,170,${0.55 * sure})`; m.lineWidth = 1.6; m.stroke();
    m.beginPath(); geoPath(m, ll(next)); m.setLineDash([5, 5]); m.strokeStyle = `rgba(255,240,170,${0.5 * sure})`; m.lineWidth = 1.2; m.stroke(); m.setLineDash([]);
    // thin circle: where the station is above the horizon, seen or not
    m.beginPath(); geoPath(m, circlePts(p.lat, p.lon, issReach(p)));
    m.fillStyle = `rgba(255,240,170,${0.05 * sure})`; m.fill();
    m.strokeStyle = `rgba(255,240,170,${0.45 * sure})`; m.lineWidth = 1; m.stroke();
    // green area: go outside here and you can see it
    const { area } = issSeen(now), y = sy(p.lat), u = clamp(HM / 150, 4, 9);
    if (area) {
      m.beginPath(); geoPath(m, area);
      m.fillStyle = 'rgba(90,255,160,.2)'; m.fill();
      m.strokeStyle = 'rgba(125,255,176,.95)'; m.lineWidth = 2; m.stroke();
      const low = area.reduce((a, b) => b[1] < a[1] ? b : a);      // label under its southern edge
      m.font = `600 ${Math.round(F * 0.8)}px "Segoe UI", Arial, sans-serif`; m.textAlign = 'center'; m.textBaseline = 'top';
      for (const x of sxs(low[0], 60)) haloText(m, 'visible now', x, sy(low[1]) + 4, '#a5ffc8', 'rgba(0,0,0,.75)', 3);
    }
    // dashed green: where it will be visible later on this orbit, and fainter on the next one, with the times
    if (opts.issNext) {
      m.font = `700 ${Math.round(F * 1.15)}px "Segoe UI", Arial, sans-serif`; m.textAlign = 'center'; m.textBaseline = 'middle';
      for (const z of issZones(now)) {
        const k = z.from - now < issOrbit ? 1 : 0.6;
        m.beginPath(); geoPath(m, z.line);
        m.fillStyle = `rgba(90,255,160,${0.12 * k})`; m.fill();
        m.setLineDash([6, 4]); m.strokeStyle = `rgba(125,255,176,${0.95 * k})`; m.lineWidth = 1.8; m.stroke(); m.setLineDash([]);
        if (z.from <= now) continue;
        const say = (a, b, x, y) => haloText(m, fmtSpan(a, b), x, y, `rgba(165,255,200,${0.4 + 0.6 * k})`, 'rgba(0,0,0,.85)', 4);
        let shown = false;
        for (const [lon, lat, a, b] of z.marks) for (const x of sxs(lon, 80)) { const y = sy(lat); if (x > 60 && x < W - 60 && y > 20 && y < HM - 20) shown = true; say(a, b, x, y); }
        // zoomed in with the time out of view: write it in the middle of the screen, if that is inside the zone
        if (!shown && Z > 1 && z.marks.length === 1 && m.isPointInPath(W / 2 * dpr, HM / 2 * dpr)) say(z.marks[0][2], z.marks[0][3], W / 2, HM / 2 - F * 2.5 * (1 + (k < 1)));
      }
    }
    // the station: a small body with solar wings
    const label = ISS.name + (q === 'live' ? '' : q === 'approx' ? ' (approx.)' : ' (estimated)');
    for (const x of sxs(p.lon, 40)) {
      m.fillStyle = 'rgba(0,0,0,.55)'; m.fillRect(x - u * 2.2 - 1, y - u * 0.9 - 1, u * 4.4 + 2, u * 1.8 + 2);
      m.fillStyle = '#5b8fd9'; m.fillRect(x - u * 2.2, y - u * 0.9, u * 1.4, u * 1.8); m.fillRect(x + u * 0.8, y - u * 0.9, u * 1.4, u * 1.8);
      m.fillStyle = '#f4f1e6'; m.fillRect(x - u * 0.8, y - u * 0.35, u * 1.6, u * 0.7);
      m.font = `600 ${Math.round(F * 0.9)}px "Segoe UI", Arial, sans-serif`; m.textAlign = 'left'; m.textBaseline = 'middle';
      haloText(m, label, x + u * 2.8, y - u * 1.6, '#fff4c8', 'rgba(0,0,0,.75)', 3);
    }
  }

  // historical borders (historical-basemaps by André Ourednik, GPL-3.0): one file per year in lib/empires/, loaded when first shown
  const EMPIRE_YEARS = ['bc1000', 'bc323', 'bc1', '400', '800', '1000', '1200', '1279', '1400', '1500', '1600', '1700', '1783', '1815', '1880', '1914', '1938', '1945', '1960'];
  const yearLabel = y => y.startsWith('bc') ? y.slice(2) + ' BC' : +y < 1000 ? 'AD ' + y : y;
  const empLoading = {}, empCache = {};
  function empireData(y) {
    const raw = window.EMPIRES && window.EMPIRES[y];
    if (!raw) {
      if (!empLoading[y]) {
        empLoading[y] = true;
        const s = document.createElement('script'); s.src = `lib/empires/${y}.js`; s.onload = () => requestFrame();
        document.body.appendChild(s);
      }
      return null;
    }
    if (!empCache[y]) {
      const fs = raw.map(([name, subj, prec, lx, ly, area, rings]) => ({    // a few regions have no name in the source
        name: name || '', prec, lx, ly, area, col: empColor(subj || name || '?'),
        rings: rings.map(a => { const pts = []; let x = 0, yy = 0; for (let i = 0; i < a.length; i += 2) { x += a[i]; yy += a[i + 1]; pts.push([x / 50, yy / 50]); } return pts; }),
      }));
      // one label per name, on its biggest piece, sized by the whole territory
      const total = new Map(), best = new Map();
      for (const f of fs) { total.set(f.name, (total.get(f.name) || 0) + f.area); const b = best.get(f.name); if (!b || f.area > b.area) best.set(f.name, f); }
      for (const f of fs) f.label = f.name && best.get(f.name) === f ? total.get(f.name) : 0;
      empCache[y] = fs.sort((a, b) => b.label - a.label);
    }
    return empCache[y];
  }
  // a steady colour per ruling power, so an empire's lands (and colonies) share one colour
  function empColor(s) {
    let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    h >>>= 0;
    return `hsl(${h % 360}, ${48 + (h >> 9) % 25}%, ${48 + (h >> 17) % 16}%)`;
  }
  function drawEmpires(m) {
    const fs = empireData(opts.empireYear); if (!fs) return;
    m.globalAlpha = opts.empiresStr / 100;
    for (const f of fs) { m.beginPath(); for (const r of f.rings) geoPath(m, r); m.fillStyle = f.col; m.fill('evenodd'); }
    m.globalAlpha = 1;
    m.lineJoin = 'round'; m.strokeStyle = 'rgba(35,20,10,.75)'; m.lineWidth = 0.9;
    for (const approx of [false, true]) {     // borders known only roughly are dashed
      m.beginPath(); for (const f of fs) if ((f.prec <= 1) === approx) for (const r of f.rings) geoPath(m, r);
      m.setLineDash(approx ? [4, 3] : []); m.stroke();
    }
    m.setLineDash([]);
    // names, biggest first, never on top of each other
    const F = fontSize(), pxDeg = S * Z * D2R, boxes = [];
    m.font = `600 ${Math.round(F * 0.85)}px "Segoe UI", Arial, sans-serif`; m.textAlign = 'center'; m.textBaseline = 'middle';
    if ('letterSpacing' in m) m.letterSpacing = '0px';
    for (const f of fs) {
      if (!f.label) continue;
      const w = m.measureText(f.name).width;
      if (Math.sqrt(f.label) * pxDeg < w * 0.55) continue;      // too small at this zoom for its name
      const y = sy(f.ly); if (y < 0 || y > HM) continue;
      for (const x of sxs(f.lx, w)) {
        const b = [x - w / 2 - 4, y - F * 0.6, w + 8, F * 1.2];
        if (boxes.some(o => b[0] < o[0] + o[2] && b[0] + b[2] > o[0] && b[1] < o[1] + o[3] && b[1] + b[3] > o[1])) continue;
        boxes.push(b); haloText(m, f.name, x, y, 'rgba(255,248,235,.95)', 'rgba(30,15,5,.7)', 3);
      }
    }
  }

  // load a data script from lib/ the first time a layer needs it (works from file:// too)
  const scriptLoading = {};
  function needScript(src) {
    if (!scriptLoading[src]) {
      scriptLoading[src] = true;
      const s = document.createElement('script'); s.src = src; s.onload = () => { requestFrame(); updateActiveList(); };
      document.body.appendChild(s);
    }
  }

  // power plants (WRI Global Power Plant Database): circles sized by capacity, coloured by fuel
  const FUELS = { C: ['Coal', '#857a70'], G: ['Gas', '#f08c2a'], O: ['Oil', '#8a5a2b'], N: ['Nuclear', '#c45cf0'], H: ['Hydro', '#2f7fe0'],
    W: ['Wind', '#7fe3f0'], S: ['Solar', '#ffd23a'], T: ['Geothermal', '#e8453c'], B: ['Biomass & waste', '#5fbf4a'], X: ['Other & storage', '#b8b8b8'] };
  const FUEL_ORDER = 'CGONHTBXWS';
  function drawPower(m) {
    const P2 = window.POWER_DATA; if (!P2) { needScript('lib/power-plants.js'); return; }
    // fewer, bigger plants on the whole map; everything from 4x zoom
    const minMW = Z < 1.6 ? 300 : Z < 2.5 ? 100 : Z < 4 ? 30 : 1;
    const k = clamp(HM / 1400, 0.5, 1.4) * Math.pow(Z, 0.45), F = fontSize(), names = Z >= 6 ? [] : null;
    for (const fl of FUEL_ORDER) {
      m.beginPath();
      for (const p of P2) {
        if (p[2] < minMW) break;              // the list is biggest first
        if (p[4] !== fl) continue;
        const y = sy(p[1]); if (y < -20 || y > HM + 20) continue;
        const r = Math.max(1.4, Math.sqrt(p[2]) * 0.16 * k);
        for (const x of sxs(p[0], r + 2)) {
          m.moveTo(x + r, y); m.arc(x, y, r, 0, TAU);
          if (names && p[3] && p[2] >= (Z >= 12 ? 100 : 500)) names.push([p[3], x + r + 3, y]);
        }
      }
      m.fillStyle = FUELS[fl][1]; m.globalAlpha = 0.85; m.fill(); m.globalAlpha = 1;
      m.strokeStyle = 'rgba(0,0,0,.55)'; m.lineWidth = 0.7; m.stroke();
    }
    if (!names) return;
    m.font = `${Math.round(F * 0.75)}px "Segoe UI", Arial, sans-serif`; m.textAlign = 'left'; m.textBaseline = 'middle';
    for (const [t, x, y] of names) haloText(m, t, x, y, 'rgba(255,245,225,.95)', 'rgba(0,0,0,.7)', 2.6);
  }
  const fuelKey = fs => fs.split('').map(f => `<span style="color:${FUELS[f][1]}">●</span> ${FUELS[f][0]}`).join(' &nbsp;');
  const POWER_KEY = `<div class="sub">${fuelKey('CGONH')}</div><div class="sub">${fuelKey('WSTBX')}</div>`;

  // volcanoes (Smithsonian GVP): red = erupted since 1900, amber = 1500–1899, brown = older or unknown
  const VOLC_CLASS = v => v[4] != null && v[4] >= 1900 ? 2 : v[4] != null && v[4] >= 1500 ? 1 : 0;
  const VOLC = (window.VOLCANO_DATA || []).slice().sort((a, b) => VOLC_CLASS(a) - VOLC_CLASS(b));
  const VOLC_COL = ['rgba(200,150,110,.85)', '#f0a040', '#ff4a1c'];
  function drawVolcanoes(m) {
    const F = fontSize(), u = clamp(HM / 300, 2.4, 4.5) * Math.min(2, Math.pow(Z, 0.35));
    const labels = Z >= 5 ? [] : null;
    for (let cls = 0; cls < 3; cls++) {
      m.beginPath();
      for (const v of VOLC) {
        if (VOLC_CLASS(v) !== cls) continue;
        const y = sy(v[2]); if (y < -10 || y > HM + 10) continue;
        for (const x of sxs(v[1], 10)) {
          m.moveTo(x, y - u * 1.15); m.lineTo(x + u, y + u * 0.7); m.lineTo(x - u, y + u * 0.7); m.closePath();
          if (labels && (cls === 2 || Z >= 10)) labels.push([v[0], x + u + 3, y]);
        }
      }
      m.fillStyle = VOLC_COL[cls]; m.fill(); m.strokeStyle = 'rgba(0,0,0,.7)'; m.lineWidth = 0.9; m.stroke();
    }
    if (!labels) return;
    m.font = `${Math.round(F * 0.78)}px "Segoe UI", Arial, sans-serif`; m.textAlign = 'left'; m.textBaseline = 'middle';
    for (const [t, x, y] of labels) haloText(m, t, x, y, 'rgba(255,215,190,.95)', 'rgba(0,0,0,.7)', 2.6);
  }

  // solar eclipse paths (NASA): the next four, the soonest brightest
  const ECL = (window.ECLIPSE_DATA || []).map(e => Object.assign({ t: Date.parse(e.date + 'T00:00:00Z') }, e));
  const upcomingEclipses = now => ECL.filter(e => e.t + 2 * 864e5 > now);
  const ECL_COL = { total: '255,95,80', annular: '255,200,70', hybrid: '255,150,110' };
  const fmtDur = s => `${Math.floor(s / 60)}m ${String(Math.round(s % 60)).padStart(2, '0')}s`;
  function drawEclipses(m, now) {
    const F = fontSize();
    upcomingEclipses(now).slice(0, 4).forEach((e, i) => {
      const a = i === 0 ? 1 : 0.5, col = ECL_COL[e.type] || ECL_COL.total;
      if (e.n.length > 1 && e.s.length > 1) {
        m.beginPath(); geoPath(m, e.n.concat(e.s.slice().reverse()));
        m.fillStyle = `rgba(${col},${0.3 * a})`; m.fill();
        m.strokeStyle = `rgba(${col},${0.75 * a})`; m.lineWidth = 1; m.stroke();
      }
      m.beginPath(); geoPath(m, e.c); m.strokeStyle = `rgba(${col},${0.95 * a})`; m.lineWidth = 1.4; m.stroke();
      m.font = `600 ${Math.round(F * (i === 0 ? 0.9 : 0.78))}px "Segoe UI", Arial, sans-serif`; m.textAlign = 'left'; m.textBaseline = 'middle';
      const label = `${e.type[0].toUpperCase() + e.type.slice(1)} eclipse ${fmtDate(e.t)} · ${fmtDur(e.maxDur)}`;
      const y = sy(e.at[1]) - F * 1.1;
      for (const x of sxs(e.at[0], 200)) haloText(m, label, x + 6, y, `rgba(255,235,220,${a})`, `rgba(0,0,0,${0.75 * a})`, 3);
    });
  }
  function eclipseDesc(now) {
    const up = upcomingEclipses(now);
    if (!up.length) return 'No eclipse paths after 2035 are bundled; add newer ones with tools/convert-downloads.ps1.';
    const e = up[0];
    return `Total, annular and hybrid solar eclipses to 2035 (NASA predictions by Fred Espenak). Shows the next four. Next: ${e.type}, ${fmtDate(e.t)}, up to ${fmtDur(e.maxDur)}.`;
  }

  function drawMoonPos(m, now) {
    const mp = moonPos(now), F = fontSize();
    if (opts.moonLine) {     // where the moon is on the horizon (rising on one side, setting on the other)
      m.beginPath(); geoPath(m, circlePts(mp.dec, mp.subLon, 90, 180));
      m.setLineDash([2, 6]); m.strokeStyle = 'rgba(220,225,240,.75)'; m.lineWidth = 1.4; m.stroke(); m.setLineDash([]);
    }
    if (!opts.moonPos) return;
    const y = sy(mp.dec), r = clamp(HM / 120, 4, 10);
    const SYN = 29.530588853, ph = mod((now - Date.UTC(2000, 0, 6, 18, 14)) / 864e5, SYN) / SYN;
    for (const x of sxs(mp.subLon, 30)) {
      m.fillStyle = 'rgba(40,42,55,.95)'; m.beginPath(); m.arc(x, y, r, 0, TAU); m.fill();
      // lit part, as in the corner picture
      m.save(); m.translate(x, y); if (ph >= 0.5) m.scale(-1, 1);
      const kk = Math.cos(TAU * ph);
      m.fillStyle = '#f1efe4'; m.beginPath(); m.arc(0, 0, r, -Math.PI / 2, Math.PI / 2, false);
      m.ellipse(0, 0, Math.abs(kk) * r, r, 0, Math.PI / 2, -Math.PI / 2, kk > 0); m.fill(); m.restore();
      m.strokeStyle = 'rgba(255,255,255,.7)'; m.lineWidth = 1; m.beginPath(); m.arc(x, y, r, 0, TAU); m.stroke();
      m.font = `${Math.round(F * 0.85)}px "Segoe UI", Arial, sans-serif`; m.textAlign = 'left'; m.textBaseline = 'middle';
      haloText(m, 'Moon', x + r + 5, y, 'rgba(235,238,250,.9)', 'rgba(0,0,0,.7)', 3);
    }
  }

  // Maidenhead locator grid (radio amateurs): 20°×10° fields AA–RR; 2°×1° squares once zoomed in
  function drawMaidenhead(m) {
    const F = fontSize(), lonL = lonAt(0), lonR = lonAt(W), latT = Math.min(89, latAt(0)), latB = Math.max(-89, latAt(HM));
    const sq = Z >= 4;
    const line = (step, lw, col) => {
      m.beginPath();
      for (let L = Math.ceil(lonL / step) * step; L <= lonR; L += step) { const x = W / 2 + S * Z * (L - VC) * D2R; m.moveTo(x, 0); m.lineTo(x, HM); }
      const ls = step / 2;
      for (let A = Math.ceil(latB / ls) * ls; A <= latT; A += ls) { const y = sy(A); m.moveTo(0, y); m.lineTo(W, y); }
      m.strokeStyle = col; m.lineWidth = lw; m.stroke();
    };
    if (sq) line(2, 0.7, 'rgba(255,170,220,.35)');
    line(20, 1.2, 'rgba(255,150,210,.7)');
    m.textAlign = 'center'; m.textBaseline = 'middle';
    const A = n => String.fromCharCode(65 + n);
    if (Z < 10) {          // field names until the squares are big enough to label
      m.font = `600 ${Math.round(F * 1.05)}px "Segoe UI", Arial, sans-serif`;
      for (let L = Math.floor(lonL / 20) * 20; L <= lonR; L += 20) for (let B = Math.floor(latB / 10) * 10; B <= latT; B += 10) {
        const gl = mod(L + 180, 360), x = W / 2 + S * Z * (L + 10 - VC) * D2R, y = sy(B + 5);
        haloText(m, A(Math.floor(gl / 20)) + A(Math.floor((B + 90) / 10)), x, y, 'rgba(255,190,230,.85)', 'rgba(0,0,0,.5)', 2.5);
      }
    } else {
      m.font = `${Math.round(F * 0.8)}px "Segoe UI", Arial, sans-serif`;
      for (let L = Math.floor(lonL / 2) * 2; L <= lonR; L += 2) for (let B = Math.floor(latB); B <= latT; B += 1) {
        const gl = mod(L + 180, 360), x = W / 2 + S * Z * (L + 1 - VC) * D2R, y = sy(B + 0.5);
        const t = A(Math.floor(gl / 20)) + A(Math.floor((B + 90) / 10)) + Math.floor((gl % 20) / 2) + Math.floor(mod(B + 90, 10));
        haloText(m, t, x, y, 'rgba(255,190,230,.8)', 'rgba(0,0,0,.5)', 2.5);
      }
    }
  }

  // ---------------- compose a frame ----------------
  function blit(ctx, strip) {
    const x0 = Math.round((W / 2 - (VC + 180) / 360 * P) * dpr);
    for (let x = mod(x0, PD) - PD; x < ctx.canvas.width; x += PD) ctx.drawImage(strip, x, 0);
  }
  let lastPlan = null;
  function compose(sp, utcH) {
    const m = mapX, w = mapC.width, h = mapC.height, zoomed = Z > 1;
    m.setTransform(1, 0, 0, 1, 0, 0);
    m.imageSmoothingEnabled = true; m.imageSmoothingQuality = 'high';
    m.fillStyle = '#000'; m.fillRect(0, 0, w, h);
    nsX.setTransform(1, 0, 0, 1, 0, 0); nsX.clearRect(0, 0, w, h);
    // no new tiles while two fingers are pinching (the zoom level keeps changing; nearby levels stand in)
    const plan = zoomed ? tilePass(!anim && !pinching()) : null;
    lastPlan = plan;
    let t = performance.now();
    if (zoomed) { drawTiles(m, 'day', plan); drawTiles(nsX, 'night', plan); }
    else { blit(m, dayC); blit(nsX, nightC); }
    perfAdd('base', t); t = performance.now();

    // night = night map where the mask says so
    tmpX.globalCompositeOperation = 'copy';
    tmpX.imageSmoothingEnabled = true; tmpX.imageSmoothingQuality = 'high';
    const useOv = zoomed && ov && !anim && !quick;
    const B = useOv ? OB : SB;
    const r = useOv ? [ovX(ov.dx0) * dpr, ovY(ov.by0) * dpr, (ovX(ov.dx1) - ovX(ov.dx0)) * dpr, (ovY(ov.by1) - ovY(ov.by0)) * dpr] : [0, 0, w, h];
    tmpX.drawImage(B.mc, r[0], r[1], r[2], r[3]);
    tmpX.globalCompositeOperation = 'source-in';
    tmpX.drawImage(nsC, 0, 0);
    tmpX.globalCompositeOperation = 'source-over';
    m.globalAlpha = opts.nightStr / 100; m.drawImage(tmpC, 0, 0); m.globalAlpha = 1;
    m.drawImage(B.gc, r[0], r[1], r[2], r[3]);
    perfAdd('night', t); t = performance.now();

    // greyscale: take the colour out of the base map only, so the layers drawn after it keep theirs
    if (opts.grey) {
      m.globalCompositeOperation = 'saturation'; m.fillStyle = '#808080'; m.fillRect(0, 0, w, h);
      m.globalCompositeOperation = 'source-over';
    }

    if (opts.empires) { m.save(); m.setTransform(dpr, 0, 0, dpr, 0, 0); drawEmpires(m); m.restore(); }

    // heat-map layers (pre-computed images in lib/), under the labels
    for (const [key, nameOf] of HEAT) {
      if (!opts[key]) continue;
      const wc = heatStrip(nameOf()); if (!wc) continue;
      // air routes are one whole-world picture: thin lines turn into blurry bands when stretched, so fade them as you zoom in
      m.globalAlpha = opts[key + 'Str'] / 100 * (key === 'airRoutes' ? clamp(2.5 / Z, 0.3, 1) : key === 'ships' || key === 'grid' ? clamp(5 / Z, 0.4, 1) : 1);
      if (zoomed) drawStripScaled(m, wc); else blit(m, wc);
      m.globalAlpha = 1;
    }

    if (!zoomed) blit(m, labC);
    perfAdd('layers', t); t = performance.now();
    m.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (opts.maidenhead) drawMaidenhead(m);
    if (useOv) { drawLabels(m); drawTwilight(m); }
    const now = nowMs();
    if (opts.eclipses) drawEclipses(m, now);
    if (opts.power) drawPower(m);
    if (opts.volcanoes) drawVolcanoes(m);
    if (opts.moonPos || opts.moonLine) drawMoonPos(m, now);
    if (opts.iss && ISS && now < ISS.until) drawISS(m, now);
    if (opts.analemma && Z < 4) {
      const noon = (12 - utcH) * 15;
      for (const x0 of sxs(noon, 80 * Z)) {
        m.beginPath();
        analemma.forEach(([off, dec], i) => { const x = x0 + off * D2R * S * Z, y = sy(dec); i ? m.lineTo(x, y) : m.moveTo(x, y); });
        m.strokeStyle = 'rgba(10,15,35,.8)'; m.lineWidth = 1.4; m.stroke();
      }
    }
    const syy = sy(sp.dec), rr = clamp(HM / 160, 3.5, 9);
    for (const sxx of opts.sun ? sxs(sp.subLon, 60) : []) {
      const g = m.createRadialGradient(sxx, syy, 0, sxx, syy, rr * 5);
      g.addColorStop(0, 'rgba(255,250,220,.95)'); g.addColorStop(0.3, 'rgba(255,240,170,.45)'); g.addColorStop(1, 'rgba(255,240,170,0)');
      m.fillStyle = g; m.beginPath(); m.arc(sxx, syy, rr * 5, 0, TAU); m.fill();
      m.strokeStyle = 'rgba(255,255,230,.9)'; m.lineWidth = 1;
      m.beginPath(); m.moveTo(sxx - rr * 3, syy); m.lineTo(sxx + rr * 3, syy); m.moveTo(sxx, syy - rr * 3); m.lineTo(sxx, syy + rr * 3); m.stroke();
      m.fillStyle = '#fffdf0'; m.beginPath(); m.arc(sxx, syy, rr, 0, TAU); m.fill();
    }
    // "You" pin (when the browser has shared a location)
    if (opts.loc && opts.loc.src === 'gps') {
      const py = sy(opts.loc.lat), F = fontSize();
      for (const px of sxs(opts.loc.lon, 20)) {
        m.fillStyle = '#ff3b30'; m.strokeStyle = '#fff'; m.lineWidth = 2;
        m.beginPath(); m.arc(px, py, 5, 0, TAU); m.fill(); m.stroke();
        m.font = `600 ${Math.round(F * 0.9)}px "Segoe UI", Arial, sans-serif`; m.textAlign = 'left'; m.textBaseline = 'middle';
        haloText(m, 'You', px + 9, py, '#fff', 'rgba(0,0,0,.7)', 3);
      }
    }
    perfAdd('marks', t);
    $('busy').style.opacity = plan && plan.pending ? 1 : 0;
    if (plan && plan.pending) requestFrame();
  }

  // ---------------- hour ruler + zone tabs ----------------
  function drawStrip(utcH) {
    const c = stripX, u = SH / 92, band = 64 * u;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.fillStyle = '#060606'; c.fillRect(0, 0, W, SH);
    const myZone = stdOffsetHours();
    c.textAlign = 'center'; c.textBaseline = 'middle';
    for (let i = -12; i <= 12; i++) {
      const lo = i === -12 ? -180 : i * 15 - 7.5, hi = i === 12 ? 180 : i * 15 + 7.5, mid = (lo + hi) / 2;
      for (const xc of sxs(mid, 80 * Z)) {
        const x0 = xc - (mid - lo) * D2R * S * Z, x1 = xc + (hi - mid) * D2R * S * Z, pk = 7 * u;
        if (x1 < 0 || x0 > W) continue;
        c.fillStyle = i % 2 ? '#2a83d6' : '#4fb6f2';
        c.beginPath();
        c.moveTo(x0, SH); c.lineTo(x0, band + 8 * u); c.lineTo(xc - pk, band + 8 * u); c.lineTo(xc, band - 6 * u);
        c.lineTo(xc + pk, band + 8 * u); c.lineTo(x1, band + 8 * u); c.lineTo(x1, SH); c.closePath(); c.fill();
        c.fillStyle = i === myZone ? '#ffe45c' : '#fff';
        c.font = `bold ${13 * u}px Arial, sans-serif`;
        const lx = Math.min(x1, W) - Math.max(x0, 0) > 30 * u ? clamp(xc, Math.max(x0, 0) + 12 * u, Math.min(x1, W) - 12 * u) : xc;
        c.fillText(letter(i), lx, band + 17 * u);
      }
    }
    // ticks: finer as you zoom in (1-minute ticks once they're 4 px apart)
    const minPx = 0.25 * S * Z * D2R, step = minPx >= 4 ? 1 : minPx * 5 >= 4 ? 5 : 10;
    c.strokeStyle = 'rgba(255,255,255,.75)'; c.lineWidth = Math.max(1, u * 0.9);
    c.beginPath();
    for (let q = 0; q < 1440; q += step) {
      const len = (q % 60 === 0 ? 10 : q % 30 === 0 ? 7 : q % 10 === 0 ? 5 : 3) * u;
      for (const x of sxs((q / 60 - utcH) * 15, 2)) { c.moveTo(x, band - 2 * u - len); c.lineTo(x, band - 2 * u); }
    }
    c.stroke();
    if (minPx * 10 >= 45) {
      c.fillStyle = '#bbb'; c.font = `${7 * u}px Arial, sans-serif`;
      for (let q = 0; q < 1440; q += 10) {
        if (q % 60 === 0) continue;
        for (const x of sxs((q / 60 - utcH) * 15, 10)) c.fillText(':' + pad(q % 60), x, band - 17 * u);
      }
    }
    for (let k = 0; k < 24; k++) {
      for (const x of sxs((k - utcH) * 15)) {
        c.fillStyle = '#e6e6e6'; c.font = `bold ${10.5 * u}px Arial, sans-serif`;
        c.fillText(String((k + 1) % 12 || 12), x, 9 * u);
        c.fillStyle = '#fff'; c.beginPath(); c.arc(x, 27 * u, 10.5 * u, 0, TAU); c.fill();
        c.fillStyle = '#000'; c.font = `bold ${13 * u}px Arial, sans-serif`;
        c.fillText(String(k % 12 || 12), x, 27.8 * u);
        if (k % 12 === 0) {
          c.fillStyle = '#d8d8d8'; c.font = `bold ${6.5 * u}px Arial, sans-serif`;
          c.fillText(k ? 'NOON' : 'MIDNIGHT', x, 42.5 * u);
        }
      }
    }
  }

  // ---------------- corner text ----------------
  const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const MONS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const timeFmt12 = new Intl.DateTimeFormat('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true, timeZoneName: 'short' });
  const timeFmt24 = new Intl.DateTimeFormat('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23', timeZoneName: 'short' });

  const setText = (el, t) => { if (el.textContent !== t) el.textContent = t; };
  const dayEls = [];
  function updateText(now) {
    const d = new Date(now), parts = {};
    for (const p of (opts.hour24 ? timeFmt24 : timeFmt12).formatToParts(d)) parts[p.type] = p.value;
    setText($('clockT'), `${parts.hour}:${parts.minute}:${parts.second}`);
    setText($('clockS'), `${opts.hour24 ? '' : (parts.dayPeriod || '').toLowerCase()} ${parts.timeZoneName || ''}`.trim());
    const u = new Date(now);
    setText($('utc'), opts.utcLine ? `${pad(u.getUTCHours())}:${pad(u.getUTCMinutes())} UTC · ${DAYS[u.getUTCDay()].slice(0, 3)} ${MONS[u.getUTCMonth()]} ${pad(u.getUTCDate())}` : '');
    setText($('date'), `${MONS[d.getMonth()]} ${pad(d.getDate())} ${d.getFullYear()}`);
    // day names either side of every date line on screen (twice or more on ultrawide screens)
    const dl = '◄ ' + DAYS[new Date(now + 12 * 3600e3).getUTCDay()], dr = DAYS[new Date(now - 12 * 3600e3).getUTCDay()] + ' ►';
    const xs = sxs(180, 0);
    while (dayEls.length < xs.length) {
      const el = document.createElement('div'); el.className = 'ov days';
      el.innerHTML = '<span class="dL"></span><span class="dR"></span>';
      $('daysWrap').appendChild(el); dayEls.push(el);
    }
    dayEls.forEach((el, i) => {
      el.style.display = i < xs.length ? '' : 'none';
      if (i >= xs.length) return;
      el.style.left = xs[i] + 'px';
      setText(el.firstChild, dl); setText(el.lastChild, dr);
    });
    // zoom level, plus a heads-up during the last 5 s before the automatic return to the whole map
    const left = Math.ceil((IDLE_HOME_MS - (Date.now() - lastInput)) / 1000);
    const back = opts.autoHome && opts.zoom && Z > 1 && !anim && !drag && left <= 5 && left > 0;
    const zl = Z > 1 ? `${Z < 10 ? Z.toFixed(1) : Math.round(Z)}×` : '';
    const html = back ? `<span class="back">Returning to full map in ${left}…</span>&nbsp; ${zl}` : zl;
    if ($('zoomLvl').innerHTML !== html) $('zoomLvl').innerHTML = html;
  }
  // "Your location" line: each event in its own fixed-width cells so the line doesn't shuffle as the minutes count down
  function updateYou(now) {
    const el = $('youInfo');
    if (!(opts.loc && opts.loc.src === 'gps')) { el.textContent = ''; return; }
    const ev = sunEvents(opts.loc.lat, opts.loc.lon, now, 2).events;
    const render = list => list.length ? 'Your location: ' + list.map(e =>
      `<span class="ev">${e.name} <span class="num at">${fmtClock(e.t)}</span> <span class="num in">(in ${fmtIn(e.t - now)})</span></span>`).join('') : '';
    let html = render(ev);
    if (el.innerHTML !== html) el.innerHTML = html;
    // on narrower screens keep only the next event, so the line never runs into the logo
    if (ev.length > 1 && el.getBoundingClientRect().right > $('logo').getBoundingClientRect().left - 16) {
      html = render(ev.slice(0, 1));
      if (el.innerHTML !== html) el.innerHTML = html;
    }
  }

  // ---------------- moon phase, control positions ----------------
  function positionChrome() {
    const top = SH + H * 0.02;
    $('moon').style.top = top + 'px';
    $('menuBtn').style.top = top + 'px';
    $('menu').style.top = (top + H * 0.05) + 'px';
    $('busy').style.top = (top + H * 0.007) + 'px';
    $('zoomCtl').style.top = (top + H * 0.055) + 'px';
    $('zoomLvl').style.top = (top + H * 0.067) + 'px';
    $('activeList').style.top = (top + H * 0.19) + 'px';
    const mc = $('moonC'), s = Math.round(H * 0.06);
    mc.width = mc.height = s * dpr; mc.style.width = mc.style.height = s + 'px';
    drawMoon(nowMs());
  }
  function drawMoon(now) {
    const SYN = 29.530588853;
    const age = mod((now - Date.UTC(2000, 0, 6, 18, 14)) / 864e5, SYN), ph = age / SYN;
    const names = ['New Moon', 'Waxing Crescent', 'First Quarter', 'Waxing Gibbous', 'Full Moon', 'Waning Gibbous', 'Last Quarter', 'Waning Crescent'];
    $('moonName').textContent = names[Math.floor(ph * 8 + 0.5) % 8];
    const mc = $('moonC'), c = mc.getContext('2d'), s = mc.width / dpr, r = s / 2 - 1;
    c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, s, s);
    c.translate(s / 2, s / 2);
    c.fillStyle = 'rgba(60,60,70,.85)'; c.beginPath(); c.arc(0, 0, r, 0, TAU); c.fill();
    if (ph >= 0.5) c.scale(-1, 1);
    const k = Math.cos(TAU * ph);
    c.fillStyle = '#f1efe4';
    c.beginPath(); c.arc(0, 0, r, -Math.PI / 2, Math.PI / 2, false);
    c.ellipse(0, 0, Math.abs(k) * r, r, 0, Math.PI / 2, -Math.PI / 2, k > 0);
    c.fill();
  }

  // ---------------- frame loop ----------------
  let built = false, last = -1, frameReq = 0, anim = null;
  // While a finger or the mouse is moving the map, the detailed overlay (labels, twilight lines, fine shading) is not
  // redone: frames use the quick shading instead, and the detail comes back once the map settles.
  let moveT = 0, quick = false;
  const moving = () => performance.now() - moveT < 150;
  function frame() {
    frameReq = 0;
    if (!built) return;
    const f0 = performance.now();
    const now = nowMs(), utcH = utcHours(now);
    if (anim) stepAnim(utcH);
    if (Z === 1) VC = centerFor(utcH);
    updateMY();
    const sp = sunPos(now);
    let t = performance.now();
    drawStrip(utcH);
    perfAdd('strip', t);
    // shading buffer: about a third of screen resolution (more columns on ultrawide screens, so the edge stays smooth)
    const MWs = Math.min(1600, Math.round(W / 3)), MHs = Math.round(MWs * HM / W);
    quick = Z > 1 && !anim && moving() && !ovFresh(now);
    t = performance.now();
    if (Z === 1 || anim || quick) {
      if (!SB || SB.w !== MWs || SB.h !== MHs) SB = makeShadeBuf(MWs, MHs);
      shadeInto(sp, SB, 0, 0, W, HM);
      perfAdd('shade', t);
    } else ensureOverlay(now);
    compose(sp, utcH);
    updateText(now);
    perfAdd('frame', f0); perfShow();
  }

  // ?perf in the address shows how long each part of a frame takes (milliseconds, averaged over half a second)
  const PERF = /[?&]perf\b/.test(location.search), perfAcc = {};
  let perfN = 0, perfT0 = performance.now(), perfEl = null;
  function perfAdd(k, t0) { if (PERF) perfAcc[k] = (perfAcc[k] || 0) + performance.now() - t0; }
  function perfShow() {
    if (!PERF) return;
    perfN++;
    const el = performance.now() - perfT0;
    if (el < 500) return;
    if (!perfEl) { perfEl = document.createElement('div'); perfEl.id = 'perf'; document.body.appendChild(perfEl); }
    const ms = k => ((perfAcc[k] || 0) / perfN).toFixed(1).padStart(6);
    perfEl.textContent = `${(perfN * 1000 / el).toFixed(0)} fps  ${W}x${H} @${dpr}x  zoom ${Z.toFixed(1)}\n` +
      `frame ${ms('frame')} ms\n strip${ms('strip')}  shade${ms('shade')}\n overlay${ms('overlay')}  tiles${ms('tiles')} (${perfAcc.tileN || 0})\n` +
      ` base ${ms('base')}  night${ms('night')}\n layers${ms('layers')}  marks${ms('marks')}`;
    for (const k in perfAcc) delete perfAcc[k];
    perfN = 0; perfT0 = performance.now();
  }
  const requestFrame = () => { if (!frameReq) frameReq = requestAnimationFrame(frame); };
  function tick() {
    if (!built) return;
    const now = nowMs(), slot = Math.floor(now / 10000);
    if (opts.autoHome && opts.zoom && Z > 1 && !anim && !drag && Date.now() - lastInput > IDLE_HOME_MS) homeView();
    if (slot !== last) {
      last = slot; frame(); updateYou(now); updateActiveList();
      if (new Date(now).getUTCMinutes() === 0) drawMoon(now);
      if (!menu.classList.contains('hidden')) syncMenu();
    } else updateText(now);
    if (tipAt) updateTip();
  }
  function loop() { tick(); setTimeout(loop, 1000 - (Date.now() % 1000) + 5); }

  let pending = false;
  function rebuild() {
    if (pending) return; pending = true;
    $('busy').style.opacity = 1;
    requestAnimationFrame(() => setTimeout(() => {
      build(); frame(); updateYou(nowMs()); pending = false;
    }, 30));
  }
  ready.then(() => {
    if (opts.zoom && opts.view && opts.view.z > 1) { Z = Math.min(opts.view.z, ZMAX); VC = wrap180(opts.view.lon); VLAT = opts.view.lat; }
    build(); built = true; syncZoomUI(); syncMenu(); frame(); updateYou(nowMs()); loop();
    setTimeout(() => issMaybeAsk(false), 2500);
    setInterval(issReread, 6 * 36e5);
    // get the zoom-in data ready while idle, so the first zoom doesn't stall
    const idle = window.requestIdleCallback || (f => setTimeout(f, 1500));
    idle(() => ensureFast());
  });

  let rt;
  addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(rebuild, 250); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) frame(); });

  // ---------------- zoom + pan ----------------
  let saveViewT, settleT, lastInput = Date.now();
  const touched = () => { lastInput = Date.now(); anim = null; };
  function viewChanged() {
    moveT = performance.now();
    requestFrame(); syncZoomUI();
    clearTimeout(settleT);       // once you stop moving, redo labels / lines / shading for exactly this view
    settleT = setTimeout(() => { if (Z > 1 && !anim && ov && (ov.Z !== Z || ov.VC !== VC || ov.MY !== MY)) { computeOverlay(nowMs()); requestFrame(); } }, 160);
    clearTimeout(saveViewT);
    saveViewT = setTimeout(() => { opts.view = Z > 1 ? { z: +Z.toFixed(3), lon: +VC.toFixed(4), lat: +VLAT.toFixed(4) } : null; saveOpts(); }, 600);
  }
  function setView(z, vc, my) {
    Z = z <= 1.001 ? 1 : Math.min(z, ZMAX);
    VC = wrap180(vc);
    if (Z > 1) { MY = clamp(my, HM / (2 * Z), HM - HM / (2 * Z)); VLAT = baseLat(MY); } else MY = HM / 2;
    viewChanged();
  }
  function zoomAt(px, py, f) {
    if (!opts.zoom || !built) return;
    touched();
    const lon0 = lonAt(px), by0 = MY + (py - HM / 2) / Z;
    const z = clamp(Z * f, 1, ZMAX);
    if (z === Z) return;
    setView(z, lon0 - (px - W / 2) / (S * z) * R2D, by0 - (py - HM / 2) / z);
  }
  function panBy(dx, dy) { if (Z > 1) setView(Z, VC - dx / (S * Z) * R2D, MY - dy / Z); }
  // glide back out to the whole map (and the sun/fixed/location centre)
  function homeView(instant) {
    if (Z <= 1) return;
    if (instant) { anim = null; setView(1, VC, HM / 2); return; }
    anim = { t0: performance.now(), z0: Z, vc0: VC, my0: MY };
    requestFrame();
  }
  function stepAnim(utcH) {
    const p = clamp((performance.now() - anim.t0) / 1400, 0, 1), e = p < 0.5 ? 2 * p * p : 1 - (-2 * p + 2) ** 2 / 2;
    const target = centerFor(utcH);
    if (p >= 1) { anim = null; setView(1, target, HM / 2); return; }
    Z = Math.exp(Math.log(anim.z0) * (1 - e));
    VC = wrap180(anim.vc0 + wrap180(target - anim.vc0) * e);
    MY = anim.my0 + (HM / 2 - anim.my0) * e; VLAT = baseLat(MY);
    requestFrame();
  }
  function syncZoomUI() {
    $('zoomCtl').classList.toggle('off', !opts.zoom);
    document.body.classList.toggle('pannable', opts.zoom && Z > 1);
  }

  const isUI = t => t.closest && t.closest('#menu, #menuBtn, #zoomCtl, #panel');
  addEventListener('wheel', e => {
    lastInput = Date.now();
    if (isUI(e.target)) return;
    e.preventDefault();
    if (!opts.zoom || e.clientY < SH) return;
    zoomAt(e.clientX, e.clientY - SH, Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0015)));
  }, { passive: false });

  // Drag to pan; on touch screens, two fingers pinch to zoom and pan together.
  // The page sets touch-action: none, so the browser leaves these gestures to us.
  let drag = null, pinch = null;
  const pts = new Map();                       // active pointers on the map: id -> {x, y}
  const twoPts = () => { const [a, b] = [...pts.values()]; return { d: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; };
  const pinching = () => pinch !== null;
  const endDrag = () => { drag = null; document.body.classList.remove('dragging'); };
  addEventListener('pointerdown', e => {
    lastInput = Date.now();
    if (isUI(e.target) || e.button !== 0 || !opts.zoom || e.clientY < SH) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    touched(); hideTip();
    if (pts.size === 2) { endDrag(); pinch = twoPts(); }
    else if (pts.size === 1 && Z > 1) { drag = { x: e.clientX, y: e.clientY }; document.body.classList.add('dragging'); }
  });
  addEventListener('pointermove', e => {
    lastInput = Date.now();
    if (pts.has(e.pointerId)) {
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinch && pts.size >= 2) {
        const p = twoPts();
        if (p.d > 0 && pinch.d > 0) zoomAt(p.x, p.y - SH, p.d / pinch.d);
        panBy(p.x - pinch.x, p.y - pinch.y);
        pinch = p;
        return;
      }
    }
    if (drag) {
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (dx || dy) { panBy(dx, dy); drag.x = e.clientX; drag.y = e.clientY; }
      return;
    }
    if (isUI(e.target) || e.clientY < SH || e.pointerType === 'touch') { hideTip(); return; }
    tipAt = { x: e.clientX, y: e.clientY }; requestTip();
  });
  const pointerEnd = e => {
    pts.delete(e.pointerId);
    if (pts.size < 2) pinch = null;
    endDrag();
    // lifting one finger of a pinch carries on as a one-finger drag
    if (pts.size === 1 && Z > 1) { const [p] = pts.values(); drag = { x: p.x, y: p.y }; document.body.classList.add('dragging'); }
  };
  addEventListener('pointerup', pointerEnd);
  addEventListener('pointercancel', pointerEnd);
  document.addEventListener('mouseleave', hideTip);

  $('zoomCtl').addEventListener('click', e => {
    e.stopPropagation();
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.zoom === 'in') zoomAt(W / 2, HM / 2, 2);
    else if (b.dataset.zoom === 'out') zoomAt(W / 2, HM / 2, 0.5);
    else homeView();
  });
  $('zoomCtl').addEventListener('dblclick', e => e.stopPropagation());

  // ---------------- hover readout ----------------
  let tipAt = null, tipReq = 0;
  const tip = $('tip');
  function hideTip() { tipAt = null; tip.style.display = 'none'; }
  function requestTip() { if (!tipReq) tipReq = requestAnimationFrame(() => { tipReq = 0; updateTip(); }); }
  function updateTip() {
    if (!tipAt || !built) return;
    const x = tipAt.x, y = tipAt.y - SH;
    const lat = latAt(y), lon = wrap180(lonAt(x));
    if (lat > LAT_TOP + 1 || lat < LAT_BOT - 1) { tip.style.display = 'none'; return; }
    // nearest city within 18 px (respecting what's visible at this zoom)
    let best = null, bd = 18 * 18;
    const lim = Z === 1 ? 2 : maxRank(Z) + 1, by = baseY(lat);
    for (const c of allCities) {
      if (c[3] > lim) continue;
      const dx = wrap180(c[1] - lon) * D2R * S * Z; if (dx > 18 || dx < -18) continue;
      const dy = (baseY(c[2]) - by) * Z, dd = dx * dx + dy * dy;
      if (dd < bd) { bd = dd; best = c; }
    }
    const pLat = best ? best[2] : lat, pLon = best ? best[1] : lon;
    const now = nowMs(), { alt, events } = sunEvents(pLat, pLon, now, 3);
    const ll = `${Math.abs(pLat).toFixed(2)}°${pLat >= 0 ? 'N' : 'S'}, ${Math.abs(pLon).toFixed(2)}°${pLon >= 0 ? 'E' : 'W'}`;
    tip.innerHTML = `<b>${best ? best[0].replace(/</g, '&lt;') : ll}</b>${best ? ` <span class="dim">${ll}</span>` : ''}<br>` +
      `<span class="dim">Sun ${Math.abs(alt).toFixed(1)}° ${alt >= 0 ? 'above' : 'below'} horizon · ${phaseOf(alt)}</span>` +
      events.map(e => `<div class="ev"><span>${e.name} ${fmtClock(e.t)}</span><span>in ${fmtIn(e.t - now)}</span></div>`).join('');
    tip.style.display = 'block';
    const tw = tip.offsetWidth, th = tip.offsetHeight;
    tip.style.left = (tipAt.x + 18 + tw > W ? tipAt.x - 18 - tw : tipAt.x + 18) + 'px';
    tip.style.top = clamp(tipAt.y + 18, SH, H - th - 4) + 'px';
  }

  // ---------------- "My location" ----------------
  let locating = false;
  function requestLocation() {
    if (opts.loc && opts.loc.src === 'gps') return;
    const fallback = () => {
      locating = false;
      if (!opts.loc) { opts.loc = { lat: null, lon: stdOffsetHours() * 15, src: 'tz' }; saveOpts(); }
      frame(); syncMenu();
    };
    if (!navigator.geolocation) return fallback();
    locating = true; syncMenu();
    navigator.geolocation.getCurrentPosition(p => {
      locating = false;
      opts.loc = { lat: +p.coords.latitude.toFixed(3), lon: +p.coords.longitude.toFixed(3), src: 'gps' };
      saveOpts(); ov = null; frame(); updateYou(nowMs()); syncMenu();
    }, fallback, { timeout: 10000, maximumAge: 864e5 });
  }

  // ---------------- Layers & settings panel ----------------
  // Every layer is one entry here; the panel and its search are built from this list.
  //   opt: the setting it switches · redo: what has to be redrawn ('map' = rebuild the map images, 'shade' = the zoomed
  //   overlay, 'text' = corner text only, 'frame' = next frame) · str: its 0–100 strength setting
  //   listed: shown in the on-map "active layers" list · planned: not built yet (see docs/LAYERS.md)
  const LAYER_TABS = [
    { id: 'map', name: 'Map', groups: [
      { name: 'Base map', seg: 'map', items: [
        { opt: 'grey', name: 'Greyscale', desc: 'The map in shades of grey, so coloured layers stand out.', redo: 'grey', listed: true },
      ] },
      { name: 'Shading', items: [
        { str: 'nightStr', name: 'Night darkness', redo: 'frame' },
        { opt: 'depth', str: 'depthStr', name: 'Ocean depth & relief', desc: 'Shaded mountains and sea-floor depth (Natural Earth).', redo: 'map' },
        { opt: 'lights', str: 'lightsStr', name: 'City lights at night', desc: 'NASA Black Marble night lights on the dark side.', redo: 'map', listed: true },
      ] },
      { name: 'Human impact', items: [
        { opt: 'lightPol', str: 'lightPolStr', name: 'Light pollution', listed: true, redo: 'frame', legend: 'lightpol',
          desc: 'How much city light brightens the night sky. Estimated on this computer from NASA\'s night-lights image; dark-sky sites stay dark.' },
        { opt: 'pop', str: 'popStr', name: 'Population', listed: true, redo: 'frame', legend: 'pop',
          desc: 'Where people live, estimated from the populations of 7,300 cities and towns (Natural Earth). Broad picture only.' },
        { opt: 'ships', str: 'shipsStr', name: 'Shipping lanes', listed: true, redo: 'frame', legend: 'ships',
          desc: 'Where cargo ships and tankers sailed, 2015 – early 2021, from their position broadcasts (World Bank / IMF, CC BY 4.0). Brighter = busier.' },
        { opt: 'airRoutes', str: 'airRoutesStr', name: 'Air routes', listed: true, redo: 'frame', legend: 'air',
          desc: 'About 19,000 airport-to-airport routes flown by airlines (OpenFlights, 2014 data). Brighter = more airlines on that route.' },
        { opt: 'co', str: 'coStr', name: 'Carbon monoxide', listed: true, redo: 'frame', legend: 'co', desc: () => coDesc() },
      ] },
      { name: 'History', seg: 'empireYear', items: [
        { opt: 'empires', str: 'empiresStr', name: 'Historical borders & empires', listed: true, redo: 'frame',
          desc: 'Who ruled where in the year picked above, from 1000 BC to 1960; dashed borders are only roughly known (historical-basemaps by André Ourednik, GPL-3.0). Tip: turn off country names for a cleaner look.' },
      ] },
      { name: 'Energy', items: [
        { opt: 'grid', str: 'gridStr', name: 'Power grid', listed: true, redo: 'frame', legend: 'grid',
          desc: 'Power lines: mapped high-voltage lines plus medium-voltage lines predicted from night lights and roads (Gridfinder, Arderne et al. 2020, CC BY 4.0). Shows where the grid probably is, not every line exactly.' },
        { opt: 'power', name: 'Power plants', listed: true, redo: 'frame',
          desc: 'About 35,000 power stations, sized by capacity and coloured by fuel (Global Power Plant Database, WRI, CC BY 4.0; data to about 2021). The biggest show on the whole map, all of them from 4× zoom.' },
      ] },
      { name: 'Earth', items: [
        { opt: 'volcanoes', name: 'Volcanoes', listed: true, redo: 'frame',
          desc: 'About 1,200 volcanoes active in the last 12,000 years (Smithsonian). Red: erupted since 1900; amber: 1500–1899. Names when zoomed in.' },
      ] },
      { name: 'Borders & names', items: [
        { opt: 'states', name: 'State / province borders', redo: 'map' },
        { opt: 'names', name: 'Country & state names', redo: 'map' },
        { opt: 'cities', name: 'Cities', desc: 'Capitals and large cities; smaller places appear as you zoom in.', redo: 'map' },
        { opt: 'oceanNames', name: 'Ocean names', redo: 'map' },
        { opt: 'seaNames', name: 'Sea, gulf & strait names', desc: 'About 300 names (Natural Earth); more appear as you zoom in.', redo: 'map' },
      ] },
    ] },
    { id: 'lines', name: 'Lines & sky', groups: [
      { name: 'Night edge', seg: 'terminator' },
      { name: 'Twilight shading', seg: 'twilightMode', note: 'Where night starts: at sunset (standard), at the end of civil, nautical or astronomical twilight, or each band a step darker (all).' },
      { name: 'Time', items: [
        { opt: 'zoneLines', name: 'Time-zone boundaries', redo: 'map' },
        { opt: 'zoneLetters', name: 'Time-zone letters', desc: 'Military letters (Z = UTC, R = Eastern …).', redo: 'map' },
        { opt: 'dateLine', name: 'International Date Line', redo: 'map' },
        { opt: 'twilight', name: 'Sunset & twilight lines', desc: 'Civil, nautical and astronomical twilight edges when zoomed in.', redo: 'shade' },
      ] },
      { name: 'Sun & moon', items: [
        { opt: 'sun', name: 'Sun position', desc: 'Where the sun is directly overhead right now.', redo: 'frame' },
        { opt: 'analemma', name: 'Analemma', desc: 'The figure-8 the noon sun traces over a year.', redo: 'frame' },
        { opt: 'moon', name: 'Moon phase', desc: 'Corner picture and name of tonight\'s moon.', redo: 'text' },
        { opt: 'moonPos', name: 'Moon position', desc: 'Where the moon is directly overhead, drawn with its current phase.', redo: 'frame', listed: true },
        { opt: 'moonLine', name: 'Moonrise / moonset line', desc: 'Everywhere the moon is on the horizon right now.', redo: 'frame', listed: true },
        { opt: 'eclipses', name: 'Solar eclipse paths', redo: 'frame', listed: true, desc: () => eclipseDesc(nowMs()) },
      ] },
      { name: 'Space', items: [
        { opt: 'iss', name: 'International Space Station', redo: 'frame', listed: true, desc: () => issDesc(nowMs()) },
        { opt: 'issNext', name: 'Where the station will be visible next', desc: 'Dashed green zones along its track for this orbit and the next, with the time in your time zone. Be outside with a clear sky at that time.', redo: 'frame' },
      ] },
      { name: 'Grid', items: [
        { opt: 'parallels', name: 'Equator, tropics & polar circles', redo: 'map' },
        { opt: 'maidenhead', name: 'Maidenhead locator grid', desc: 'Radio amateurs\' grid: 20°×10° fields, 2°×1° squares when zoomed in.', redo: 'frame', listed: true },
      ] },
    ] },
    { id: 'live', name: 'Coming later', intro: 'Not built yet. These are the layers planned next, sorted by what each needs. Nothing is fetched from the internet until a live layer is built and you switch it on. Full list in docs/LAYERS.md.', groups: [
      { name: 'Offline (no internet needed)', items: [
        { planned: 'local', name: 'Location pins', desc: 'Your own places, each with its local time.' },
        { planned: 'local', name: 'Pipelines & LNG terminals', desc: 'Global Energy Monitor (download behind a form).' },
        { planned: 'local', name: 'Your own layers', desc: 'Drop GeoJSON, CSV or KML files in a folder.' },
      ] },
      { name: 'Free, no account', items: [
        { planned: 'free', name: 'Earthquakes', desc: 'USGS feed, every minute.' },
        { planned: 'free', name: 'Other satellites, live ISS updates', desc: 'CelesTrak orbits, positions worked out locally.' },
        { planned: 'free', name: 'Aurora & space weather', desc: 'NOAA SWPC aurora oval, Kp index, radio blackouts.' },
        { planned: 'free', name: 'Clouds, sea temperature, fires', desc: 'NASA GIBS satellite imagery tiles.' },
        { planned: 'free', name: 'Hurricanes', desc: 'NHC cones and tracks; GDACS worldwide.' },
        { planned: 'free', name: 'Volcano activity', desc: 'Smithsonian weekly activity report.' },
        { planned: 'free', name: 'Wind, temperature, jet stream', desc: 'NOAA GFS model or Open-Meteo (non-commercial).' },
        { planned: 'free', name: 'Weather radar', desc: 'RainViewer (personal use only).' },
        { planned: 'free', name: 'Flights', desc: 'Community ADS-B feeds (adsb.lol, airplanes.live).' },
        { planned: 'free', name: 'US weather alerts', desc: 'National Weather Service.' },
        { planned: 'free', name: 'Ham radio: solar weather, FT8, WSPR, POTA / SOTA', desc: 'NOAA, PSKReporter, wspr.live.' },
      ] },
      { name: 'Needs your own free key', items: [
        { planned: 'key', name: 'Air quality', desc: 'OpenAQ or AirNow.' },
        { planned: 'key', name: 'DX cluster & Reverse Beacon Network', desc: 'Log in with your callsign.' },
        { planned: 'key', name: 'Detailed fire data', desc: 'NASA FIRMS map key.' },
        { planned: 'key', name: 'More flights', desc: 'OpenSky Network account.' },
      ] },
      { name: 'Not possible for now', items: [
        { planned: 'no', name: 'Lightning', desc: 'No open worldwide feed.' },
        { planned: 'no', name: 'Global ship positions', desc: 'No free worldwide source.' },
        { planned: 'no', name: 'Undersea cables', desc: 'Data needs a paid licence.' },
        { planned: 'no', name: 'Aircraft carrier positions', desc: 'Only in copyrighted news articles.' },
      ] },
    ] },
    { id: 'display', name: 'Display', groups: [
      { name: 'Clock', items: [
        { opt: 'hour24', name: '24-hour clock', redo: 'text' },
        { opt: 'utcLine', name: 'UTC time above the clock', redo: 'text' },
      ] },
      { name: 'On the map', items: [
        { opt: 'activeList', name: 'List of active layers', desc: 'At the right edge, with a colour key for heat maps.', redo: 'text' },
      ] },
      { name: 'Interaction', items: [
        { opt: 'zoom', name: 'Zoom & pan', desc: 'Wheel, drag, pinch and + / −. Turn off for a display nobody should touch.' },
        { opt: 'autoHome', name: 'Return to whole map after 15 s untouched' },
      ] },
      { name: 'Map centre', seg: 'center' },
      { reset: true },
    ] },
    { id: 'about', name: 'About' },
  ];
  const TAG = { local: ['local', 'Offline'], free: ['free', 'Free live'], key: ['key', 'Your key'], no: ['no', 'Not possible'] };
  const esc = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const SEGS = {
    map: '<div class="seg"><button data-map="political">Political</button><button data-map="satellite">Satellite</button></div>',
    center: '<div class="seg"><button data-center="sun">Sun</button><button data-center="fixed">Fixed</button><button data-center="location">My location</button></div>',
    terminator: '<div class="seg"><button data-set="terminator:soft">Soft</button><button data-set="terminator:sharp">Sharp</button></div>',
    twilightMode: '<div class="seg small">' + [['standard', 'Standard'], ['civil', 'Civil'], ['nautical', 'Nautical'], ['astro', 'Astronomical'], ['all', 'All']]
      .map(([v, t]) => `<button data-set="twilightMode:${v}">${t}</button>`).join('') + '</div>',
    empireYear: '<div class="seg small wrap">' + EMPIRE_YEARS.map(y => `<button data-set="empireYear:${y}">${yearLabel(y)}</button>`).join('') + '</div>',
  };
  const TWI_NAMES = { civil: 'civil', nautical: 'nautical', astro: 'astronomical', all: 'all bands' };
  const fmtDate = ms => { const d = new Date(ms); return `${d.getUTCDate()} ${MONS[d.getUTCMonth()]} ${d.getUTCFullYear()}`; };
  function issDesc(now) {
    if (!ISS) return 'Orbit data file (lib/iss-orbit.js) is missing.';
    const days = Math.floor(Math.abs(issAgeDays(now))), q = issQuality(now);
    const age = `Orbit data from ${fmtDate(ISS.epoch)} (${days === 0 ? 'today' : days === 1 ? '1 day old' : days + ' days old'}` +
      `${ISS.from === 'fetched' ? ', fetched from CelesTrak' : ''}).`;
    if (now >= ISS.until) return 'Not shown after ' + fmtDate(ISS.until - 1) + ' (planned end of the station).';
    return age + (q === 'live' ? ` Green area: go outside there and you can see it now, if the sky is clear. It is in sunlight, the sky below is dark, and it stays at least ${ISS_UP}° up for 2 more minutes. Thin circle: above the horizon, seen or not.`
      : q === 'approx' ? ' Position roughly right, but not sure enough to show where it is visible. Switch this off and on to fetch a newer orbit.'
      : ' The track\'s shape is right, but where the station is along it is only a guess' +
        (ISS.histN > 1 ? ` (using its average speed over ${ISS.histN} past orbit sets)` : '') +
        '. Switch this off and on to fetch a new orbit, or refresh lib/iss-orbit.js.');
  }
  // the station's lines in the corner list: what the two outlines mean, or why there is no green area
  function issKey(now) {
    const q = issQuality(now), { area, why } = issSeen(now), sub = s => `<div class="sub">${s}</div>`;
    return sub('<span style="color:#fff0aa">○</span> above the horizon') +
      sub(area ? '<span style="color:#7dffb0">●</span> visible now, if the sky is clear' : why === 'shadow' ? 'in Earth\'s shadow: can\'t be seen now'
        : why === 'day' ? 'over daylight: can\'t be seen now' : q === 'approx' ? 'position approximate' : 'position estimated') +
      (opts.issNext && q === 'live' ? sub('<span style="display:inline-block;width:1.3vh;height:.9vh;border:.15vh dashed #7dffb0;border-radius:.3vh"></span> visible later, at the time shown') : '');
  }
  // colour keys for the heat maps (same stops as the pre-computed images)
  const LEGENDS = {
    lightpol: { bar: 'linear-gradient(90deg, rgba(40,70,170,.8), rgb(40,160,120), rgb(230,220,60), rgb(245,140,40), rgb(230,40,40), rgb(255,235,255))', lo: 'slight', hi: 'city sky' },
    pop: { bar: 'linear-gradient(90deg, rgba(110,40,170,.8), rgb(200,50,140), rgb(245,120,50), rgb(255,235,120))', lo: 'sparse', hi: 'dense' },
    grid: { bar: 'linear-gradient(90deg, rgba(255,190,70,.6), rgb(255,215,110), rgb(255,245,200))', lo: 'one line', hi: 'dense grid' },
    ships: { bar: 'linear-gradient(90deg, rgba(40,190,160,.45), rgb(70,225,180), rgb(170,250,210), #fffff0)', lo: 'occasional', hi: 'main lanes' },
    air: { bar: 'linear-gradient(90deg, rgba(90,200,255,.45), rgb(110,215,255), rgb(170,235,255), #fff)', lo: 'one airline', hi: 'busiest' },
    co: { bar: 'linear-gradient(90deg, rgba(200,160,90,.55), rgb(235,130,40), rgb(200,50,40), rgb(110,20,80))', lo: 'raised', hi: 'heavy smoke' },
  };
  const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  function coDesc() {
    const m = +coMonth(), yr = m === 12 ? 2021 : m === 11 ? 2023 : 2024;
    return `Smoke and pollution in the air, from NASA's MOPITT satellite. Shows a typical ${MONTH_NAMES[m - 1]} (measured ${MONTH_NAMES[m - 1]} ${yr}) and changes with the month, so fire seasons come and go.`;
  }
  const VOLC_KEY = '<div class="sub"><span style="color:#ff4a1c">▲</span> since 1900 &nbsp;<span style="color:#f0a040">▲</span> 1500–1899 &nbsp;<span style="color:#c8966e">▲</span> older</div>';
  // the on-map list of layers that are switched on
  function updateActiveList() {
    const el = $('activeList');
    if (!opts.activeList) { if (el.innerHTML) el.innerHTML = ''; return; }
    const rows = [];
    if (opts.twilightMode !== 'standard') rows.push(`<div class="it">Twilight shading: ${TWI_NAMES[opts.twilightMode]}</div>`);
    for (const it of ALL.values()) {
      if (!it.listed || !opts[it.opt]) continue;
      if (it.opt === 'iss' && ISS && nowMs() >= ISS.until) continue;
      let extra = '';
      if (it.opt === 'iss' && ISS) extra = issKey(nowMs());
      if (it.opt === 'volcanoes') extra = VOLC_KEY;
      if (it.opt === 'power') extra = POWER_KEY;
      if (it.opt === 'empires') extra = `<div class="sub">as in ${yearLabel(opts.empireYear)}</div>`;
      if (it.opt === 'co') extra = `<div class="sub">typical ${MONTH_NAMES[+coMonth() - 1]}</div>`;
      if (it.opt === 'eclipses') { const e = upcomingEclipses(nowMs())[0]; extra = `<div class="sub">${e ? `next: ${e.type}, ${fmtDate(e.t)}` : 'none bundled after 2035'}</div>`; }
      const lg = it.legend && LEGENDS[it.legend];
      rows.push(`<div class="it">${esc(it.name)}${lg ? `<span class="bar" style="background:${lg.bar}"></span>` : ''}</div>` +
        (lg ? `<div class="scale"><span>${lg.lo}</span><span>${lg.hi}</span></div>` : '') + extra);
    }
    const html = rows.length ? '<div class="h">Active layers</div>' + rows.join('') : '';
    if (el.innerHTML !== html) el.innerHTML = html;
  }
  const ABOUT = `<div class="about">
    <p><b>Daylit</b> is a free, self-hosted world day &amp; night clock. It runs entirely in this browser from its own files and your computer's clock.</p>
    <div class="gh">Keys</div>
    <table>
      <tr><td>F / double-click</td><td>Full screen</td></tr><tr><td>O</td><td>Quick options</td></tr>
      <tr><td>L</td><td>This panel</td></tr><tr><td>M</td><td>Political / satellite map</td></tr>
      <tr><td>Scroll, drag, + / −</td><td>Zoom and pan</td></tr><tr><td>0</td><td>Whole map</td></tr>
      <tr><td>Home</td><td>Whole map, centred on the sun</td></tr><tr><td>← →</td><td>Move the map centre 15°</td></tr>
    </table>
    <div class="gh">Credits</div>
    <p>Map data: Natural Earth (public domain). Night lights: NASA Earth Observatory / Black Marble. ISS orbit: CelesTrak.
      Volcanoes: Smithsonian Institution Global Volcanism Program. Air routes: OpenFlights (ODbL). Shipping lanes: World Bank / IMF Global Shipping Traffic Density (CC BY 4.0). Carbon monoxide: NASA MOPITT via NASA GIBS.
      Eclipse predictions by Fred Espenak, NASA GSFC. Historical borders: historical-basemaps by André Ourednik (GPL-3.0). Power plants: Global Power Plant Database, WRI (CC BY 4.0). Power grid: Gridfinder, Arderne et al. 2020 (CC BY 4.0). Built with D3 and TopoJSON.</p>
  </div>`;
  let panelTab = 'map';
  const descOf = it => typeof it.desc === 'function' ? it.desc() : it.desc || '';
  function rowHTML(it) {
    const d = descOf(it), body = `<div class="t"><b>${esc(it.name)}</b>${d ? `<small>${esc(d)}</small>` : ''}</div>`;
    if (it.planned) {
      const [cls, label] = TAG[it.planned];
      return `<div class="row planned">${body}<span class="tag ${cls}">${label}</span></div>`;
    }
    const slider = it.str ? `<div class="str${it.opt ? '' : ' solo'}" data-strrow="${it.str}"><span>${it.opt ? 'Strength' : esc(it.name)}</span>` +
      `<input type="range" min="0" max="100" step="5" data-str="${it.str}"><span class="v"></span></div>` : '';
    if (!it.opt) return slider;
    return `<label class="row" data-row="${it.opt}">${body}<input type="checkbox" class="sw" data-opt="${it.opt}"></label>` + slider;
  }
  function renderPanel() {
    const q = $('panelFind').value.trim().toLowerCase();
    $('panelTabs').innerHTML = LAYER_TABS.map(t => `<button data-tab="${t.id}" class="${!q && t.id === panelTab ? 'on' : ''}">${t.name}</button>`).join('');
    let html = '';
    if (q) {           // searching: matching rows from every tab
      for (const t of LAYER_TABS) for (const g of t.groups || []) {
        const hits = (g.items || []).filter(it => (it.name + ' ' + descOf(it)).toLowerCase().includes(q));
        if (hits.length) html += `<div class="gh">${t.name} · ${g.name}</div>` + hits.map(rowHTML).join('');
      }
      if (!html) html = '<div class="empty">No layer matches that.</div>';
    } else {
      const t = LAYER_TABS.find(x => x.id === panelTab);
      if (t.id === 'about') html = ABOUT;
      if (t.intro) html += `<p class="intro">${esc(t.intro)}</p>`;
      for (const g of t.groups || []) {
        if (g.reset) { html += '<button class="reset" data-reset>Reset all settings to default</button>'; continue; }
        html += `<div class="gh">${g.name}</div>` + (g.seg ? SEGS[g.seg] : '') + (g.note ? `<p class="intro" style="margin:.2vh 0 .8vh">${esc(g.note)}</p>` : '') +
          (g.items || []).map(rowHTML).join('');
      }
    }
    $('panelBody').innerHTML = html;
    syncMenu();
  }
  const panel = $('panel');
  const ITEMS = LAYER_TABS.flatMap(t => (t.groups || []).flatMap(g => g.items || []));
  const ALL = new Map(ITEMS.filter(it => it.opt).map(it => [it.opt, it]));
  const STRS = new Map(ITEMS.filter(it => it.str).map(it => [it.str, it]));
  function setPanel(open) {
    panel.classList.toggle('hidden', !open);
    if (open) {
      setMenu(false);
      panel.style.top = (SH + H * 0.02) + 'px';
      panel.style.maxHeight = (H - SH - H * 0.06) + 'px';
      renderPanel();
    } else $('panelFind').blur();
  }
  $('panelTabs').addEventListener('click', e => {
    const b = e.target.closest('[data-tab]'); if (!b) return;
    panelTab = b.dataset.tab; $('panelFind').value = ''; renderPanel();
  });
  $('panelFind').addEventListener('input', renderPanel);
  $('panelClose').addEventListener('click', () => setPanel(false));
  for (const ev of ['click', 'dblclick', 'wheel', 'mousedown', 'pointerdown']) panel.addEventListener(ev, e => e.stopPropagation());

  // ---------------- quick options menu (and the shared controls) ----------------
  const menu = $('menu'), btn = $('menuBtn');
  const both = sel => document.querySelectorAll(`#menu ${sel}, #panel ${sel}`);
  const fmtLon = l => `${Math.abs(l).toFixed(1)}°${l < 0 ? 'W' : 'E'}`;
  function syncMenu() {
    both('[data-center]').forEach(b => b.classList.toggle('on', b.dataset.center === opts.centerMode));
    both('[data-map]').forEach(b => b.classList.toggle('on', b.dataset.map === opts.map));
    both('[data-opt]').forEach(i => { i.checked = !!opts[i.dataset.opt]; });
    both('[data-set]').forEach(b => { const [k, v] = b.dataset.set.split(':'); b.classList.toggle('on', opts[k] === v); });
    both('[data-str]').forEach(r => {
      const k = r.dataset.str, it = STRS.get(k);
      r.value = opts[k]; r.nextElementSibling.textContent = opts[k] + '%';
      r.parentNode.classList.toggle('off', !!(it && it.opt && !opts[it.opt]));
    });
    updateActiveList();
    both('[data-opt=autoHome]').forEach(ah => { ah.disabled = !opts.zoom; ah.closest('label').classList.toggle('off', !opts.zoom); ah.closest('label').style.opacity = opts.zoom ? '' : '.45'; });
    $('moon').style.display = opts.moon ? '' : 'none';
    let note;
    if (urlCenter !== null) note = `Centred on ${fmtLon(urlCenter)} by the page address (?center=).`;
    else if (opts.centerMode === 'sun') note = 'Follows the sun: the analemma stays in the middle and the world turns beneath it, like a classic analogue world clock.';
    else if (opts.centerMode === 'fixed') note = `Centred on ${fmtLon(opts.fixedCenter)}. Use ← → to move it 15°.`;
    else if (locating) note = 'Finding your location…';
    else if (opts.loc && opts.loc.src === 'gps') note = `Centred on your location (${fmtLon(opts.loc.lon)}).`;
    else note = `Centred on ${fmtLon(opts.loc ? opts.loc.lon : stdOffsetHours() * 15)}, estimated from your time zone (location not available).`;
    if (Z > 1) note += ' (Applies when zoomed all the way out.)';
    $('centerNote').textContent = note;
  }
  const setMenu = open => { menu.classList.toggle('hidden', !open); btn.classList.toggle('open', open); if (open) { setPanel(false); syncMenu(); } };
  btn.addEventListener('click', e => { e.stopPropagation(); setMenu(menu.classList.contains('hidden')); });
  menu.addEventListener('click', e => e.stopPropagation());
  menu.addEventListener('dblclick', e => e.stopPropagation());
  btn.addEventListener('dblclick', e => e.stopPropagation());
  addEventListener('click', () => { setMenu(false); setPanel(false); });
  $('more').addEventListener('click', () => setPanel(true));

  function setCenterMode(mode) {
    opts.centerMode = mode; saveOpts();
    if (mode === 'location') requestLocation();
    frame(); syncMenu();
  }
  function setOpt(k, v) {
    opts[k] = v; saveOpts();
    const redo = (ALL.get(k) || {}).redo;
    if (k === 'zoom') { if (!opts.zoom) homeView(true); syncZoomUI(); syncMenu(); }
    else if (k === 'autoHome') lastInput = Date.now();
    else if (k === 'iss') { if (v) issMaybeAsk(true); else hideIssAsk(); frame(); }
    else if (redo === 'shade') { ov = null; frame(); }
    else if (redo === 'frame' || redo === 'grey') frame();
    else if (redo === 'text') { updateText(nowMs()); updateYou(nowMs()); }
    else rebuild();
    syncMenu();
  }
  // strength sliders: shading and heat maps follow the slider live; the map images are redrawn when you let go
  function setStr(k, v, final) {
    opts[k] = v;
    const it = STRS.get(k), redo = it && it.redo;
    both(`[data-str=${k}]`).forEach(r => { if (+r.value !== v) r.value = v; r.nextElementSibling.textContent = v + '%'; });
    if (redo === 'map') { if (final) { saveOpts(); rebuild(); } }
    else { requestFrame(); if (final) saveOpts(); }
  }
  let armT;
  function resetClick(b) {
    if (!b.classList.contains('confirm')) {
      b.classList.add('confirm'); b.textContent = 'Click again to confirm reset';
      clearTimeout(armT);
      armT = setTimeout(() => both('[data-reset]').forEach(x => { x.classList.remove('confirm'); x.textContent = 'Reset all settings to default'; }), 4000);
      return;
    }
    clearTimeout(armT);
    b.classList.remove('confirm'); b.textContent = 'Reset all settings to default';
    for (const k of Object.keys(localStorage)) if (k.startsWith('daylit.') || k.startsWith('terrachron.')) localStorage.removeItem(k);
    loadOpts(); anim = null; Z = 1; MY = HM / 2;
    syncMenu(); syncZoomUI(); updateYou(nowMs()); rebuild();
    if (!panel.classList.contains('hidden')) renderPanel();
  }
  // one set of handlers for the quick menu and the panel (the panel's contents are rebuilt as you switch tabs)
  for (const root of [menu, panel]) {
    root.addEventListener('click', e => {
      const t = e.target.closest('[data-center], [data-map], [data-reset], [data-set]'); if (!t) return;
      if (t.dataset.set) { const [k, v] = t.dataset.set.split(':'); opts[k] = v; saveOpts(); ov = null; frame(); syncMenu(); }
      else if (t.dataset.center) setCenterMode(t.dataset.center);
      else if (t.dataset.map) { if (opts.map !== t.dataset.map) { opts.map = t.dataset.map; saveOpts(); syncMenu(); rebuild(); } }
      else resetClick(t);
    });
    root.addEventListener('change', e => {
      const i = e.target; if (!i.dataset) return;
      if (i.dataset.opt) setOpt(i.dataset.opt, i.checked);
      else if (i.dataset.str) setStr(i.dataset.str, +i.value, true);
    });
    root.addEventListener('input', e => { const i = e.target; if (i.dataset && i.dataset.str) setStr(i.dataset.str, +i.value, false); });
  }

  // ---------------- keyboard / mouse ----------------
  const toggleFs = () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen().catch(() => {});
  addEventListener('dblclick', e => { if (!isUI(e.target)) toggleFs(); });
  addEventListener('keydown', e => {
    lastInput = Date.now();
    const k = e.key.toLowerCase();
    if (e.target === $('panelFind')) { if (k === 'escape') { if (e.target.value) { e.target.value = ''; renderPanel(); } else setPanel(false); } return; }
    if (e.target.type === 'range' && k !== 'escape') return;          // arrow keys move a focused slider, not the map
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (k === 'f') toggleFs();
    else if (k === 'o') setMenu(menu.classList.contains('hidden'));
    else if (k === 'l') setPanel(panel.classList.contains('hidden'));
    else if (k === 'escape') { setMenu(false); setPanel(false); }
    else if (k === 'm') { opts.map = opts.map === 'satellite' ? 'political' : 'satellite'; saveOpts(); syncMenu(); rebuild(); }
    else if (opts.zoom && (k === '+' || k === '=')) zoomAt(W / 2, HM / 2, 1.5);
    else if (opts.zoom && (k === '-' || k === '_')) zoomAt(W / 2, HM / 2, 1 / 1.5);
    else if (k === '0') homeView();
    else if (e.key === 'Home') { homeView(); setCenterMode('sun'); }
    else if (e.key.startsWith('Arrow')) {
      if (Z > 1) {
        touched();
        const d = { ArrowLeft: [1, 0], ArrowRight: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
        panBy(d[0] * W / 5, d[1] * HM / 5);
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        const base = opts.centerMode === 'fixed' ? opts.fixedCenter : Math.round(VC / 15) * 15;
        opts.fixedCenter = wrap180(base + (e.key === 'ArrowRight' ? 15 : -15));
        setCenterMode('fixed');
      }
    }
  });
  let idleT;
  addEventListener('mousemove', () => { document.body.classList.remove('idle'); clearTimeout(idleT); idleT = setTimeout(() => document.body.classList.add('idle'), 3000); });
})();
