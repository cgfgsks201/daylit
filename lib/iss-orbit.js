// International Space Station orbit, as one "two-line element set" (TLE) from CelesTrak (https://celestrak.org),
// NORAD catalogue number 25544. Daylit works out the station's position from these numbers on this computer;
// nothing is fetched while it runs unless you ask (see below).
//
// How accurate it stays: usually within about 10 km for the first two or three days. After that, air drag and above all
// engine boosts (about one every four weeks) move the station ahead of or behind its predicted place. After a week it
// is over 4 minutes out 1 time in 20; after four weeks, 6 minutes out is typical. The shape of the ground track (the
// band between 51.6° N and S, and its spacing) stays right for years. Figures and method: docs/SOURCES.md.
//
// So Daylit shows where the station is visible only while these numbers are under 3 days old. When they are more than
// 7 days old and the ISS layer is on, it offers to fetch new ones from CelesTrak (only if you click "Fetch new orbit").
// A fetched orbit is kept in the browser and used instead of this file.
//
// On GitHub this file is refreshed about once a day by .github/workflows/iss-orbit.yml. To refresh it by hand, run
//   node tools/refresh-iss-orbit.mjs
// or replace the two lines below with the latest ones from
//   https://celestrak.org/NORAD/elements/gp.php?CATNR=25544&FORMAT=TLE
// and change `fetched` to today's date. Optionally move the old pair into `history` first: once the history spans
// three weeks or more, Daylit uses the station's average speed over it for dates more than 30 days ahead, which
// averages out drag and reboosts better than one snapshot does.
window.ISS_DATA = {
  name: 'ISS',
  fetched: '2026-12-25',
  tle1: '1 25544U 98067A   26359.18679360  .00006108  00000+0  11495-3 0  9992',
  tle2: '2 25544  51.6324  74.7365 0006737 165.0456 195.0733 15.49986500601366',
  // Older element sets, oldest first, as [line 1, line 2] pairs. Only their dates and speeds are used.
  history: [],
  // Nothing is drawn after this date. NASA plans to de-orbit the station around 2030–31; this leaves a margin.
  until: '2034-01-01',
};
