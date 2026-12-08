// International Space Station orbit, as one "two-line element set" (TLE) from CelesTrak (https://celestrak.org),
// NORAD catalogue number 25544. Daylit works out the station's position from these numbers on this computer;
// nothing is fetched while it runs unless you ask (see below).
//
// How accurate it stays: a few km for the first day or two, tens of km after a week. After a month or two the
// station's place ALONG its orbit is only a guess, because air drag slows it and engine boosts speed it up again.
// The shape of the ground track (the band between 51.6° N and S, and its spacing) stays right for years.
//
// When these numbers are more than 30 days old, Daylit offers to fetch new ones from CelesTrak when the ISS layer is
// on (only if you click "Fetch new orbit"). A fetched orbit is kept in the browser and used instead of this file.
//
// To refresh this file, replace the two lines below with the latest ones from
//   https://celestrak.org/NORAD/elements/gp.php?CATNR=25544&FORMAT=TLE
// and change `fetched` to today's date. Optionally move the old pair into `history` first: once the history spans
// three weeks or more, Daylit uses the station's average speed over it for dates more than 30 days ahead, which
// averages out drag and reboosts better than one snapshot does.
window.ISS_DATA = {
  name: 'ISS',
  fetched: '2026-12-07',
  tle1: '1 25544U 98067A   26341.51979167  .00009811  00000+0  18101-3 0  9993',
  tle2: '2 25544  51.6299 162.2627 0007265 104.5242 255.6553 15.49771171598622',
  // Older element sets, oldest first, as [line 1, line 2] pairs. Only their dates and speeds are used.
  history: [],
  // Nothing is drawn after this date. NASA plans to de-orbit the station around 2030–31; this leaves a margin.
  until: '2034-01-01',
};
