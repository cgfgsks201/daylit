// Puts the latest space station orbit from CelesTrak into lib/iss-orbit.js.
// Run on GitHub every 6 hours by .github/workflows/iss-orbit.yml, or by hand with Node 18 or newer:
//   node tools/refresh-iss-orbit.mjs           (add --force to download even if the file is fresh)
//
// While the orbit in the file is under a day old it does nothing and downloads nothing, so CelesTrak is asked about
// once a day. If a download fails, the next run tries again; it only counts as an error once the orbit is over
// 3 days old, which is when Daylit stops showing where the station is visible.
import { readFile, writeFile } from 'node:fs/promises';

const FILE = new URL('../lib/iss-orbit.js', import.meta.url);
const SOURCE = process.env.ISS_URL || 'https://celestrak.org/NORAD/elements/gp.php?CATNR=25544&FORMAT=TLE';
const DAY = 864e5, REFRESH_AFTER = 1, ERROR_AFTER = 3;    // days

const epochOf = l1 => Date.UTC(2000 + +l1.slice(18, 20), 0, 1) + (+l1.slice(20, 32) - 1) * DAY;
const age = l1 => (Date.now() - epochOf(l1)) / DAY;
const sumOk = l => [...l.slice(0, 68)].reduce((s, c) => s + (c === '-' ? 1 : +c || 0), 0) % 10 === +l[68];

// These two lines end up inside a script on a public site, so take nothing but a real ISS orbit: exact shape, only the
// characters an orbit can contain, both checksums right, and numbers the station could have.
function check(l1, l2, oldL1) {
  if (!/^1 25544U 98067A   \d{5}\.\d{8} [ +-]\.\d{8} [ +-]\d{5}[-+]\d [ +-]\d{5}[-+]\d 0 [ \d]{4}\d$/.test(l1 || '')) return 'line 1 is not an ISS orbit';
  if (!/^2 25544 [ \d]{3}\.\d{4} [ \d]{3}\.\d{4} \d{7} [ \d]{3}\.\d{4} [ \d]{3}\.\d{4} \d\d\.\d{8}[ \d]{5}\d$/.test(l2 || '')) return 'line 2 is not an ISS orbit';
  if (!sumOk(l1) || !sumOk(l2)) return 'a checksum is wrong';
  const tilt = +l2.slice(8, 16), perDay = +l2.slice(52, 63);
  if (Math.abs(tilt - 51.63) > 0.5 || perDay < 15.2 || perDay > 16.2) return `not the station's orbit (tilt ${tilt}°, ${perDay} orbits a day)`;
  if (age(l1) < -2) return 'its date is in the future';
  if (epochOf(l1) <= epochOf(oldL1)) return 'nothing newer yet';
  return '';
}

const text = await readFile(FILE, 'utf8');
const line = n => { const m = [...text.matchAll(new RegExp(`^  ${n}: '([^']*)',$`, 'gm'))]; if (m.length !== 1) throw new Error(`lib/iss-orbit.js should have exactly one ${n} line`); return m[0][1]; };
const old1 = line('tle1'); line('tle2'); line('fetched');
console.log(`Orbit in lib/iss-orbit.js: ${new Date(epochOf(old1)).toISOString()} (${age(old1).toFixed(1)} days old)`);
if (age(old1) < REFRESH_AFTER && !process.argv.includes('--force')) { console.log('Fresh enough. Nothing downloaded.'); process.exit(0); }

let problem, l1, l2;
try {
  const r = await fetch(SOURCE, { headers: { 'User-Agent': 'Daylit orbit refresh (https://github.com/cgfgsks201/daylit)' }, signal: AbortSignal.timeout(30000) });
  const lines = (await r.text()).split(/\r?\n/).map(s => s.trimEnd());
  l1 = lines.find(l => l.startsWith('1 ')); l2 = lines.find(l => l.startsWith('2 '));
  problem = r.ok ? check(l1, l2, old1) : `CelesTrak answered ${r.status}: ${lines[0].slice(0, 120)}`;
} catch (e) { problem = `could not reach CelesTrak (${e.message})`; }

if (problem) {
  console.log(`Not updated: ${problem.replace(/\.$/, '')}. The next run will try again.`);
  if (age(old1) > ERROR_AFTER) { console.log('::error::The ISS orbit is over 3 days old and could not be refreshed, so Daylit no longer shows where the station is visible.'); process.exitCode = 1; }
} else {
  const set = (t, n, v) => t.replace(new RegExp(`^(  ${n}: ')[^']*(',)$`, 'm'), (_, a, b) => a + v + b);
  await writeFile(FILE, set(set(set(text, 'fetched', new Date().toISOString().slice(0, 10)), 'tle1', l1), 'tle2', l2));
  console.log(`Updated to ${new Date(epochOf(l1)).toISOString()} (${age(l1).toFixed(1)} days old).`);
}
