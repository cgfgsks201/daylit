# Bundled data and code: sources and licences

Everything in `lib/` comes from the sources below. All of it is public domain or under a permissive licence, so it can ship inside an open-source repository. Nothing is fetched from the internet at run time, with one exception you have to click: when the ISS orbit is over 7 days old, Daylit offers to fetch a fresh one (about 200 bytes) from CelesTrak, and keeps it in the browser. (A page left open also reads its own copy of `lib/iss-orbit.js` again every 6 hours, from wherever the page itself came from.)

| File(s) in `lib/` | What it is | Source | Licence / credit |
|---|---|---|---|
| `d3.min.js` | Map projection and drawing helpers | D3 v7, https://d3js.org | ISC licence (credit Mike Bostock / Observable) |
| `topojson-client.min.js` | Unpacks the TopoJSON map files | topojson-client, https://github.com/topojson/topojson-client | ISC licence |
| `countries-50m.js`, `countries-10m.js` | Country shapes and borders (overview and zoomed-in detail) | world-atlas, https://github.com/topojson/world-atlas, built from Natural Earth | world-atlas: ISC. Natural Earth: public domain |
| `timezones.js` | Time-zone polygons (the shaded zone boundaries and letters) | Natural Earth 1:10m Cultural "Time Zones", https://www.naturalearthdata.com/downloads/10m-cultural-vectors/timezones/ | Public domain. Note: these zones are simplified and not updated as often as tzdata; see "Known limitations" below |
| `geo-lines.js` | Equator, tropics, polar circles, International Date Line | Natural Earth 1:10m Physical "Geographic Lines" | Public domain |
| `states.js`, `states-hi.js`, `state-names.js` | State / province borders and names | Natural Earth 1:10m Cultural "Admin 1 – States, Provinces" (lines) and 1:50m (label points) | Public domain |
| `cities.js` | 7,342 populated places, with rank, capital flag and population | Natural Earth 1:10m Cultural "Populated Places" | Public domain |
| `relief.jpg`, `tiles/relief/` | Shaded relief and ocean-floor shading | Natural Earth 1:50m "Gray Earth with Shaded Relief, Hypsography, and Ocean Bottom" (GRAY_50M_SR_OB) | Public domain |
| `satellite.jpg`, `tiles/satellite/` | Natural-colour land imagery for the Satellite map | Natural Earth I with Shaded Relief and Water (NE1_50M_SR_W) | Public domain |
| `night-lights.jpg`, `tiles/lights/` | City lights at night | NASA Earth Observatory "Black Marble" (VIIRS night lights, 0.1° global) | NASA imagery; free to use. Credit: "NASA Earth Observatory / Black Marble" |
| `light-pollution.png` | Estimated sky glow (light pollution layer) | Made by Daylit from `night-lights.jpg` with `tools/precompute.ps1`: the lights are spread out over 6–140 km so the glow falls off with distance roughly as sky glow does. An estimate, not a measurement | Derived from NASA imagery; same credit as the night lights |
| `population.png` | Estimated population density | Made by Daylit from the populations in `cities.js` with `tools/precompute.ps1` (each place spread over about 45 km and 160 km) | Derived from Natural Earth; public domain |
| `marine-names.js` | Sea, gulf, bay and strait names with label points | Natural Earth 1:10m Physical "Marine Areas" (ne_10m_geography_marine_polys), downloaded 7 Dec 2026 | Public domain |
| `volcanoes.js` | 1,209 volcanoes: name, place, height, last eruption, country | Smithsonian Institution Global Volcanism Program, Volcanoes of the World, Holocene list (GeoServer WFS), downloaded 7 Dec 2026 (database v. 5.4.1) | **CC0** (public domain dedication): GVP's Terms of Use (https://volcano.si.edu/gvp_termsofuse.cfm, updated 4 Dec 2026) put their website content under CC0 unless marked otherwise. No credit is required, but GVP asks for one, so Daylit gives it: "Global Volcanism Program, 2026. [Database] Volcanoes of the World (v. 5.4.1; 15 Nov 2026). Distributed by Smithsonian Institution, compiled by Venzke, E. https://doi.org/10.5479/si.GVP.VOTW5-2026.5.4" |
| `air-routes.png` | Air routes drawn as great circles | OpenFlights `routes.dat` and `airports.dat` (github.com/jpatokal/openflights). Route data last updated June 2014 | **ODbL**. The picture is a "produced work": it needs the credit "OpenFlights, ODbL", and if the processed route list itself were ever shipped it would have to stay ODbL |
| `shipping-lanes.png` | Shipping lanes: how often cargo ships and tankers were seen in each place | World Bank Data Catalog, "Global Shipping Traffic Density" (dataset 0037580), Ship Density – Commercial (`shipdensity_commercial_.zip`, 458 MB; AIS positions Jan 2015 – Feb 2021, 0.005° grid), from the IMF's World Seaborne Trade Monitoring System (Cerdeiro, Komaromi, Liu and Saeed, 2020). Added up onto a 0.075° grid and drawn on a log scale | **CC BY 4.0**. Credit: "World Bank / IMF Global Shipping Traffic Density, CC BY 4.0" |
| `power-plants.js` | 34,936 power plants of 1 MW and up: place, capacity, fuel, year opened; names for 100 MW and up | Global Power Plant Database v1.3.0 (`global_power_plant_database_v_1_3.zip`, 4.2 MB, from wri-dataportal-prod.s3.amazonaws.com), downloaded 7 Dec 2026 | **CC BY 4.0**. Citation: "Global Energy Observatory, Google, KTH Royal Institute of Technology in Stockholm, Enipedia, World Resources Institute. 2019. Global Power Plant Database." |
| `power-grid.png` | Power grid: where transmission and distribution lines run, drawn on a log scale (each line counted once per pixel) | Gridfinder, `grid.gpkg` (691 MB, Zenodo record 3628142, downloaded 7 Dec 2026): mapped high-voltage lines from OpenStreetMap plus medium-voltage lines predicted from night lights. Arderne, Zorn, Nicolas and Koks (2020), "Predictive mapping of the global power system using open data", *Scientific Data* 7, 19 | **CC BY 4.0**. Credit: "Gridfinder, Arderne et al. 2020, CC BY 4.0". The predicted lines are a model and not a survey |
| `empires/*.js` | Historical borders for 19 years, 1000 BC – 1960: region name, ruling power, how certain the border is | historical-basemaps by André Ourednik, github.com/aourednik/historical-basemaps (`geojson/world_<year>.geojson`, downloaded 7 Dec 2026). Simplified to about 3 km and stored compactly | **GPL-3.0**. These files must stay GPL-3.0 and carry the credit; see the note below |
| `co/01.png` … `co/12.png` | Carbon monoxide, one typical map per calendar month | NASA MOPITT monthly total column (Terra), via NASA GIBS (`MOPITT_CO_Monthly_Total_Column_Day`), months Nov 2023 – Oct 2024 plus Dec 2021. Colours turned back into values with the GIBS colour map, gaps filled, recoloured | NASA data; NASA promotes full and open sharing. GIBS asks for this acknowledgment: "We acknowledge the use of imagery provided by services from NASA's Global Imagery Browse Services (GIBS), part of NASA's Earth Science Data and Information System (ESDIS)." |
| `eclipses.js` | Paths (limits and central line) of 14 central solar eclipses, 2027–2035 | NASA GSFC eclipse path tables, eclipse.gsfc.nasa.gov/SEpath/ | "Eclipse Predictions by Fred Espenak, NASA's GSFC". NASA asks for this credit line |
| `iss-orbit.js` | One orbit description (TLE) for the International Space Station, NORAD 25544. Refreshed about once a day on GitHub by `.github/workflows/iss-orbit.yml`; the date is in the file | CelesTrak, https://celestrak.org/NORAD/elements/gp.php?CATNR=25544&FORMAT=TLE (orbit data from the US Space Force) | CelesTrak states no licence and says its resources are freely available to all; its usage policy only limits how often you download (once per update, updates every 2 hours). Credit CelesTrak. To refresh it by hand, run `node tools/refresh-iss-orbit.mjs` or replace the two lines |

The 10°×10° tiles in `lib/tiles/` were cut from the same images; they were not edited beyond being cut and re-encoded as JPEG.

## Code

Daylit's own code (`index.html`, `app.js`) has no other dependencies. The sun position uses the NOAA / Astronomical Almanac low-precision formulas. The moon phase is counted from the new moon of 6 Jan 2000. The moon's position uses the Astronomical Almanac low-precision series (about 0.3°). The ISS position is worked out from its TLE with the standard SGP4 start-up steps (Earth's flattening and a simple drag term), written for Daylit; checked against a live tracker at about 7 km on the day the TLE was fetched, and against seven years of past orbits (see [Known limitations](#known-limitations)).

`tools/precompute.ps1` (Windows PowerShell, no other software needed) rebuilds `light-pollution.png` and `population.png` from the files already in `lib/`. Run it again if `night-lights.jpg` or `cities.js` is ever replaced.

`tools/convert-downloads.ps1` turns the downloaded files (sea names, volcanoes, air routes, carbon monoxide, eclipse tables, shipping, historical borders, power plants, power grid) into the files above. It includes small readers for GeoTIFF and GeoPackage files, so no GIS software is needed. Its header lists every download address, so the whole set can be rebuilt or refreshed.

## Suggested on-screen credit line

> Map data: Natural Earth (public domain). Night lights: NASA Earth Observatory. ISS orbit: CelesTrak. Volcanoes: Smithsonian Institution Global Volcanism Program. Air routes: OpenFlights (ODbL). Shipping lanes: World Bank / IMF (CC BY 4.0). Carbon monoxide: NASA MOPITT via GIBS. Eclipse predictions by Fred Espenak, NASA GSFC. Historical borders: historical-basemaps by André Ourednik (GPL-3.0). Power plants: Global Power Plant Database, WRI and partners (CC BY 4.0). Power grid: Gridfinder, Arderne et al. 2020 (CC BY 4.0). Built with D3 and TopoJSON.

## Openness audit (7 Dec 2026)

Every file Daylit ships is listed in the table above: open code (ISC) or public-domain / free-to-use data, plus one open-database (ODbL) source for the air routes, which only needs its credit line, and one GPL-3.0 source for the historical borders.

**Licences.** Daylit's own code is MIT (`LICENSE`). The files in `lib/empires/` are derived from GPL-3.0 data, so they stay GPL-3.0: they keep their header lines and the GPL text ships in `lib/LICENSES/GPL-3.0.txt`. Daylit only loads them as separate data files, so the rest of the project stays MIT. The ISC notices for D3, topojson-client and world-atlas are in `lib/LICENSES/`, and `lib/LICENSES/README.md` sums up every file's terms. Nothing comes from KC2G or any other source with a non-commercial or "ask first" licence. Nothing is fetched from the internet except the ISS orbit, and only when you click to fetch it (the daily refresh of that file runs on GitHub, not in your browser). No fonts or icons are bundled (the page uses the computer's own fonts).

### Publishing checklist
- [x] Daylit's own licence: MIT, in `LICENSE`.
- [x] GPL-3.0 historical borders kept in their own folder with the GPL text.
- [x] ISC notices for D3, topojson-client and world-atlas in `lib/LICENSES/`.
- [x] On-screen credit line (Layers panel → About) matches what is bundled.
- [x] `config.local.*` and user provider folders in `.gitignore`.
- [x] Smithsonian Global Volcanism Program terms: checked on volcano.si.edu, 7 Dec 2026. CC0, with a requested (not required) credit, which Daylit gives.
- [ ] Re-check every source marked "(unverified)" in `LAYERS.md` before building that layer.

## Known limitations

- **Time zones.** The Natural Earth zones are a cartographic simplification of the real zones. For accurate boundaries (including recent changes), switch to timezone-boundary-builder (https://github.com/evansiroky/timezone-boundary-builder). It is **ODbL**, which means attribution is required and changes to the data itself must be shared under the same licence; see `LAYERS.md`.
- **Night lights.** The Black Marble image is a composite of one year, not live.
- **Light pollution and population** are estimates made from other data (see the table), good for a broad picture.
- **ISS: how far to trust it.** It depends on the age of the orbit data. Daylit's own code was run on 2,566 past orbits (about one a day, July 2019 to December 2026) and compared with where the station really was, worked out from later orbits with the full SGP4 model:

  | Age of the orbit | Typical error | 1 time in 20 it is worse than |
  |---|---|---|
  | 1 day | 1 second (9 km) | 6 seconds |
  | 3 days | 2 seconds (12 km) | 1 minute |
  | 7 days | 8 seconds (57 km) | 4 minutes |
  | 14 days | 1 minute (430 km) | 11 minutes |
  | 28 days | 6 minutes (2,500 km) | 32 minutes |

  The big misses come from engine boosts, about one every four weeks, which an older orbit can't know about. The shape of the track stays right for years. So Daylit shows where the station is visible for 3 days, calls its position approximate up to 7 days, and after that calls it estimated and offers to fetch a new orbit. "Use the estimate" keeps the offer quiet for 30 days, and the box closes itself after a minute on an unattended screen. Every orbit fetched is remembered: once they span three weeks or more, dates over 30 days ahead use the station's average speed across them instead of one snapshot. Not drawn after 2034-01-01.
- **ISS: where it is visible.** The thin circle only means the station is above the horizon. Inside it at night you can actually see the station about 1 time in 10, because most of the time it is in Earth's shadow or too low. The green area is where, now and for 2 more minutes, the station is in sunlight and at least 10° up and the sun is at least 6° below the horizon. In the same test, someone in the green area who took a minute to get outside had the station up there more than 99.9% of the time with an orbit up to a day old, 99.4% at 2 days and 98.4% just before the 3-day limit. The dashed zones are every place the green area will pass over in the next two orbits, with the time from its first moment there to the last. In a separate test, 99.8% of random places inside a zone really could see the station for a minute or more. Daylit can't know about clouds, hills or buildings.
- **Past orbits used for these tests:** IAU CPS SatChecker records from Space-Track and CelesTrak, collected by [Orbit-Keeper](https://github.com/amnafatimaa6-ops/Orbit-Keeper), and CelesTrak snapshots saved by [iss-tle](https://github.com/TukhaTukha/iss-tle). They are not bundled with Daylit.
