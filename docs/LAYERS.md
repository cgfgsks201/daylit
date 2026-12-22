# Layers: what Daylit has and what it could have

Every layer and display option Daylit has now, plus every one that could be added, with where the data would come from and what its licence allows. The last sections list ideas that can't be done, and why.

Last reviewed: 7 Dec 2026. Entries marked **(unverified)** could not be confirmed on the provider's own site; check them again before building.

## How layers are sorted

| Group | Meaning |
|---|---|
| **Offline** | Worked out in the browser, or data bundled in `lib/` and refreshed now and then. No internet needed |
| **Free live** | A public feed with no account. Fetched by whoever hosts Daylit, cached, and shown |
| **Your key** | Free, but whoever hosts Daylit must register for their own key or account. Keys go in a local config file, never in the repo |

Status: **Built** = in Daylit now · **Planned** = possible, not built yet · **Partly** = a simpler version exists.

## Ground rules

1. **Self-hosted.** Nothing relies on a central Daylit server. Each install fetches its own data, and nobody resells data.
2. **Offline first.** Live layers are optional and switched off by default.
3. **Optional local helper.** Some feeds forbid polling from every browser, need a custom header, or need a key that must not sit in page code. A small optional script, run beside the page, caches those feeds and keeps keys out of the browser.
4. **Credits on screen** for every layer that is switched on, as each licence requires.
5. **Swappable providers.** Community feeds come and go, so flights, ships and air quality each sit behind a provider that can be replaced.

---

## 1. Clock, sun and moon (all Offline)

| Feature | Status | Notes |
|---|---|---|
| Day/night terminator | **Built** | |
| Night edge: soft (twilight blur) or sharp | **Built** | "Night edge" picker |
| Twilight shading: standard, civil, nautical, astronomical, or all three | **Built** | "All" shades each band a step darker |
| Night darkness | **Built** | Slider |
| Analemma | **Built** | Switchable |
| Moon phase | **Built** | Switchable |
| Moon position and moonrise/moonset line | **Built** | Moon disc (with its phase) where the moon is overhead, plus an optional dotted line. Low-precision formulas, about 0.3° |
| Solar eclipse paths | **Built** | The 14 total, annular and hybrid eclipses from 2027 to 2035, from NASA's published path tables (Fred Espenak), in `lib/eclipses.js`. Shows the next four. Add later ones with `tools/convert-downloads.ps1` |
| Local time, UTC, 12/24 hour clock | **Built** | UTC line is switchable |
| Hour ruler along the top | **Built** | |
| Day names at the date lines | **Built** | |
| Sunrise/sunset and "light left" for your location | **Built** | |
| Centre on the sun, fixed, or your location | **Built** | |
| Zoom and pan anywhere, auto-return to the whole map | **Built** | |
| Run the clock from another moment | **Built** | `?time=` in the address |
| Grey line (dawn/dusk band) as its own highlight | **Partly** | It is the twilight band today |
| Dim the screen at night | Planned | Dim the page after local sunset |
| Fast-forward through a day or a year | Planned | Watch the seasons change |
| Location pins with their local time | Planned | Only "You" today |
| Saved setups, rotation between them, settings export/import | Planned | |
| Cycle through layers on a timer | Planned | |
| Blank the screen on a schedule | Planned | The computer itself still needs its own sleep settings |
| Imperial/metric, logo brightness, slimmer ruler | Planned | Small settings |
| Planets around the sun | Planned | Computed locally with astronomy-engine (MIT) |
| Live picture of the sun | Planned, Free live | NASA SDO latest images, public domain |

## 2. Base maps (all Offline)

| Map | Status | Notes |
|---|---|---|
| Political (relief shading) | **Built** | Natural Earth, public domain |
| Satellite (natural colour) | **Built** | Natural Earth, public domain |
| Greyscale | **Built** | Greys the base map only; coloured layers keep their colour |
| Large text for 1080p screens | **Built** | Text scales to the screen |
| Sea, gulf, bay and strait names | **Built** | Natural Earth marine areas, public domain |
| Undersea features (trenches, ridges) | Planned | Natural Earth undersea-feature points |
| Places of interest (spaceports, observatories, wrecks …) | Planned | Would need hand-made lists |
| Change map every 30 minutes | Planned | |
| Historical borders and empires | **Built** | historical-basemaps by André Ourednik (github.com/aourednik/historical-basemaps), **GPL-3.0**. 19 years from 1000 BC to 1960, simplified to `lib/empires/*.js` (2.6 MB), loaded only when shown. Year picker in the panel; each ruling power keeps one colour; roughly known borders dashed. More years (the source has 59) can be added with `tools/convert-downloads.ps1` |

## 3. Bundled data layers (all Offline)

| Layer | Status | Source and terms |
|---|---|---|
| City lights at night | **Built** | NASA Black Marble |
| Time zones with zone letters | **Built** | Natural Earth. For exact zones: timezone-boundary-builder (**ODbL**: credit it, share changes to the data) |
| Shipping lanes | **Built** | `lib/shipping-lanes.png`: World Bank / IMF "Global Shipping Traffic Density", commercial ships (cargo and tankers), AIS positions Jan 2015 – Feb 2021, CC BY 4.0. Boiled down from a 9.4 GB grid by `tools/convert-downloads.ps1 -Only ships` |
| Air routes | **Built** | `lib/air-routes.png`: 18,858 airport pairs from OpenFlights (ODbL; route data last updated 2014), drawn as great circles. Fades when zoomed in |
| Carbon monoxide (by month) | **Built** | `lib/co/01–12.png`: NASA MOPITT monthly carbon monoxide via NASA GIBS. One image per calendar month (Nov 2023 – Oct 2024, December from 2021), so the map follows the seasons. MOPITT data ends Oct 2024 |
| Population | **Built (estimate)** | `lib/population.png`, worked out from the 7,340 Natural Earth places already bundled (public domain). A broad picture only. Sharper later: GHSL or WorldPop, CC BY 4.0 (unverified) |
| Light pollution | **Built (estimate)** | `lib/light-pollution.png`, worked out from the bundled Black Marble image: the lights spread out the way sky glow falls off with distance. A measured map later: VIIRS composites from the Earth Observation Group (free account, CC BY 4.0, unverified) |
| Volcanoes | **Built** | Smithsonian Global Volcanism Program, 1,209 Holocene volcanoes coloured by last eruption (`lib/volcanoes.js`). CC0; credit requested and given. Weekly activity report could be added as a live layer |
| Power plants | **Built** | `lib/power-plants.js`: 34,936 plants from the WRI Global Power Plant Database v1.3 (CC BY 4.0, data to about 2021), sized by capacity and coloured by fuel |
| Power grid | **Built** | `lib/power-grid.png`: Gridfinder `grid.gpkg`, 3.7 million lines (mapped high-voltage lines plus predicted medium-voltage lines), CC BY 4.0 |
| Pipelines and LNG terminals | Planned | Global Energy Monitor trackers, CC BY 4.0, download behind a form (unverified) |
| Maidenhead grid | **Built** | Fields (FN); squares (FN05) appear when zoomed in |
| CQ / ITU zones | Planned | Need zone outlines; no open source found yet (unverified) |
| Typical radio conditions (MUF/foF2 model) | Planned | Generate from the IRI model (irimodel.org). Shows typical conditions, not today's. Check the licence file inside the IRI download first (unverified) |
| Your own amateur radio log (ADIF) and callsign | Planned | You load your own file |

## 4. Space

| Layer | Group | Status | Source and terms |
|---|---|---|---|
| ISS position, track and where it is visible | Offline | **Built** | One CelesTrak orbit (TLE) in `lib/iss-orbit.js`, worked out locally and drawn until 2034. The thin circle is where the station is above the horizon. The green area is where you can go outside and see it now; dashed green zones show where it will be visible on this orbit and the next, with the times (can be switched off). Both are shown only while the orbit is under 3 days old. After 7 days it offers to fetch a fresh orbit from CelesTrak (only on a click), and past fetches are averaged for long-range guesses. On GitHub the file is refreshed about once a day. Accuracy figures are in `SOURCES.md` |
| Other satellites (by group, with trails) | Free live | Planned | CelesTrak orbit data, positions computed locally with satellite.js (MIT). **Fetch at most every 2 h, through the helper**: CelesTrak blocks addresses that over-poll. Useful groups: recent launches, Starlink, GPS, weather satellites, space stations, amateur satellites |
| Satellite overhead alert | Free live | Planned | Same data |
| ISS live Earth view | Free live | Planned | NASA's official live stream, embedded. Often offline |

## 5. Weather (all Free live)

| Layer | Status | Source and terms |
|---|---|---|
| Rain, wind, pressure, temperature, cloud cover (model, every 3 h) | Planned | NOAA GFS model from NOMADS (public domain, needs processing by the helper), or Open-Meteo (free tier **non-commercial**, CC BY 4.0). Clouds also from NASA GIBS imagery |
| Radar | Planned | RainViewer: free, **personal / educational use only**, must show "Weather data by RainViewer". Radar exists only where countries share it |
| Hurricanes and typhoons | Planned | NHC (Atlantic, E. Pacific), JTWC (W. Pacific), GDACS worldwide. Public domain except GDACS (terms unverified) |
| Satellite imagery: true colour, infrared, water vapour | Planned | NASA GIBS tiles (no key; credit "NASA EOSDIS GIBS"), including GOES and Himawari layers |
| Sea surface temperature | Planned | NASA GIBS or NOAA OISST, daily |
| Wind animation, jet stream | Planned | GFS winds (surface and 250 hPa), animated in the browser |
| "Feels like" temperature | Planned | Worked out from GFS temperature, humidity and wind |
| Visibility | Planned | NOAA HRRR / RTMA (US), GFS elsewhere |
| Waves and tides | Planned | NOAA WAVEWATCH III from NOMADS (public domain). Open-Meteo marine API is easier but non-commercial |
| Ocean currents | Planned | NOAA RTOFS or OSCAR (public domain); large files, so helper processing |
| Fires | Planned | NASA FIRMS key-free 24 h / 48 h / 7-day files (file paths unverified); GIBS fire tiles as a fallback |
| Fire weather outlook (US) | Planned | NOAA Storm Prediction Center, public domain |
| Drought outlook (US) | Planned | NOAA CPC shapefiles, monthly, public domain |
| Smoke and air quality (model) | Planned | CAMS forecast via Open-Meteo air-quality API (non-commercial), or NOAA HRRR smoke (US only, public domain) |
| Fronts, highs and lows (North America) | Planned | NOAA WPC surface analysis, public domain |
| US weather alerts, with sound | Planned | `api.weather.gov/alerts/active`: free, but every request **needs a User-Agent header**, so it goes through the helper |
| Weather presets | Planned | Saved groups of the layers above |

## 6. Earth and people

| Layer | Group | Status | Source and terms |
|---|---|---|---|
| Earthquakes (fading over 5 days), recent list, alerts near you | Free live | Planned | USGS GeoJSON feeds, every minute, public domain |
| Volcano activity this week | Free live | Planned | Smithsonian / USGS weekly report |
| Air quality: city readings | Your key | Planned | OpenAQ v3 (free key) or AirNow (US, free key). WAQI/aqicn forbids caching: avoid |
| Air quality: global model maps | Free live | Planned | CAMS via Open-Meteo air-quality API (non-commercial) |
| Live flights | Free live | Planned | Community ADS-B: adsb.lol (ODbL), adsb.fi, airplanes.live (non-commercial, 1 request/s). OpenSky anonymous is very limited; more with a free account (**Your key**) |
| Ships, regional | Free live | Planned | Open regional feeds such as Norway's Kystverket and Finland's Digitraffic |

## 7. Space weather and radio (Free live unless marked)

| Layer | Status | Source and terms |
|---|---|---|
| Solar flux, K-index, flares, band conditions | Planned | NOAA SWPC JSON feeds, public domain (exact paths unverified after their site move). Draw our own panel from NOAA data rather than embedding a third-party one |
| Aurora oval | Planned | NOAA SWPC OVATION, every 5 min |
| Radio absorption (D-RAP), total electron content (GloTEC) | Planned | NOAA SWPC, public domain |
| GPS / radio blackout index (ROTI) | Planned | Source not confirmed (unverified) |
| FT8 spots | Planned | PSKReporter, at most one request per 5 min |
| WSPR spots | Planned | wspr.live |
| POTA / SOTA activations | Planned | `api.pota.app`, `api2.sota.org.uk` (terms unverified) |
| DX cluster, Reverse Beacon Network | Planned, **Your key** | Free, but the login needs **your amateur callsign**. Helper only |
| QRZ logbook sync | Planned, **Your key** | QRZ logbook API key (free with a QRZ account; some lookups need a paid plan, unverified) |
| Live MUF / foF2 map | **Ask first** | See "Needs permission" below |

## 8. Your own layers

| Feature | Group | Status |
|---|---|---|
| Layers from your own files (GeoJSON, CSV, KML, TLE) | Offline | Planned: drop files in a folder and they appear in the Layers panel |
| Layers from a web address you choose | Free live | Planned, through the helper |

## 9. Gaps for paid data you bring yourself

Daylit stays fully open source, but it should leave sockets where someone can plug in a paid feed they already subscribe to (for example a commercial radar, flight or lightning service). The plan:

- **Provider files.** Each live layer reads from a "provider": a small script that fetches a feed and returns points, lines or image tiles in a fixed shape. Daylit ships open providers only.
- **Your providers stay local.** Anyone can add their own provider file and key in a local folder (git-ignored). Nothing paid, and no key, is ever in the public repo.
- **Same panel.** A user-added provider shows up in the Layers panel next to the built-in ones, with its own credit line.

This keeps the public project clean while letting people use data they pay for. Each person is responsible for their own provider's terms.

## 10. Interface

Built: a Layers panel with tabs and search, a strength slider for each shading and coloured layer, an "Active layers" list at the right edge with a colour key for each coloured layer, a quick-options menu, and a reset button.

Possible later:
- A phone remote on the local network (open the page on your phone; no outside server).
- A short explanation and settings button on each layer row.
- "Clear all layers".
- Status lines for live layers (for example "showing 116 of 13,762 flights") and small messages while data loads.

---

## Needs permission first

| Layer | Why |
|---|---|
| Live MUF / foF2 map from KC2G | KC2G (prop.kc2g.com, Andrew Rodland) serves a live map and JSON but states no terms, and its code (github.com/arodland/prop) has no licence file, so it is legally "all rights reserved". Ask before showing or proxying it, and credit KC2G, GIRO/INGV and WWROF. **Do not pull GIRO data directly**: its terms are CC BY-NC-SA 4.0, non-commercial, account holders only |

## Not possible

| Layer | Why |
|---|---|
| Lightning strikes | Blitzortung forbids redistribution and has no public API. NOAA GOES GLM satellite data is the only open option (Americas only, heavy processing); a regional version might be possible later |
| Undersea cables | TeleGeography's map needs a paid licence. Only patchy OpenStreetMap data is open |
| Worldwide live ship positions | No free worldwide source. AISStream.io closes on 31 Dec 2026. Regional feeds only (see section 6) |
| Aircraft carrier positions | Only published in copyrighted weekly news articles; no data feed |
| A map of other Daylit users | Needs a central server that collects every install's location; against the ground rules |

---

## Summary

| Group | Count (approx.) | Examples |
|---|---|---|
| Built | 33 | Terminator (soft/sharp), twilight bands, night darkness, analemma, moon phase, moon position and moonrise line, ISS, eclipse paths to 2035, UTC, 24 h, centre on you, zoom, both base maps, greyscale, city lights, time zones, sea names, Maidenhead, light pollution and population (estimates), shipping lanes, air routes, carbon monoxide (seasonal), volcanoes, historical borders, power plants, power grid, strength sliders, active-layers list |
| Offline, planned | ~10 | Grey line highlight, pins, pipelines & LNG terminals, undersea feature names, CQ/ITU zones, MUF model, your own files |
| Free live, planned | ~25 | Earthquakes, satellites, weather (GFS), radar, storms, GIBS imagery, sea temperature, fires, aurora, solar weather, FT8, WSPR, POTA/SOTA, flights, US alerts |
| Your key | 4 | City air quality, DX cluster/RBN (callsign), QRZ sync, more flights (OpenSky) |
| Needs permission | 1 | KC2G live MUF map |
| Not possible | 5 | Lightning, undersea cables, worldwide ships, carrier positions, map of users |

## Things to keep in mind when publishing

- **Non-commercial terms.** Open-Meteo's free tier, RainViewer, airplanes.live and (probably) OpenSky allow personal use only. Self-hosting at home is fine. Anyone who sells hosted Daylit or adds ads must switch those layers off or buy a licence. Say so in the README.
- **Attribution.** ODbL sources (time zones, adsb.lol, OpenFlights, OpenStreetMap) and CC BY sources (World Bank/IMF, WRI, Gridfinder, Open-Meteo, Global Energy Monitor, GHSL) must be credited where the data is shown.
- **GPL data.** The historical borders (historical-basemaps, GPL-3.0) must keep their licence when bundled; keep them in their own folder with the licence file.
- **No keys in the repo.** Ship a `config.example` file only.
