# Daylit

**A free world clock map for a TV or spare monitor.** Daylit shows where on Earth it is day and night right now, with the twilight bands, the sun and moon, time zones and the space station drifting past. Leave it running full screen and it quietly keeps time on the wall. Walk up to it, zoom in on your town and it tells you how much daylight is left.

It is one web page. It runs in any modern browser, needs no account or install, and works with no internet connection.

**▶ Try it live, no download: [daylitclock.com](https://daylitclock.com)**

[![Daylit on a 16:9 screen (click to open the live demo)](docs/screenshot.jpg)](https://daylitclock.com)

A few moments to look at in the demo:

- [Right now](https://daylitclock.com) — the live clock
- [Total solar eclipse, 2 August 2027](https://cgfgsks201.github.io/daylit/?time=2027-08-02T10:00:00Z) — switch on *Solar eclipse paths* in the Layers panel (press L)
- [June solstice](https://cgfgsks201.github.io/daylit/?time=2027-06-21T12:00:00Z) — midnight sun over the Arctic
- [December solstice](https://cgfgsks201.github.io/daylit/?time=2026-12-21T15:00:00Z) — the view in the screenshot above

## Try it

**In your browser, right now:** [daylitclock.com](https://daylitclock.com) (also at [cgfgsks201.github.io/daylit](https://cgfgsks201.github.io/daylit/)). Press **F** for full screen and **L** for the layers.

**To keep it, or to run it with no internet:**

1. On this page, click the green **Code** button, then **Download ZIP**.
2. Unzip it anywhere.
3. Open the folder and double-click **`index.html`**. It opens in your browser.
4. Press **F** for full screen.

That's it. To put it on a TV, do the same on whatever computer drives the TV (a mini PC, an old laptop or a Raspberry Pi with a browser) and leave it full screen.

Works in Chrome, Edge and Firefox on Windows, macOS and Linux. Any screen shape works: 16:9 TVs, ultrawide monitors and multi-monitor walls, where the world repeats side by side.

## What it shows

**Always on:** day and night with soft twilight, the time where you are, UTC, the day on each side of the date line, and the moon's phase.

**Switch on in the Layers panel (press L):**

- **Sun and moon:** twilight bands (civil, nautical, astronomical), the analemma, where the moon is overhead and where it is rising, solar eclipse paths to 2035
- **Space:** the International Space Station with its track, the circle where it is above the horizon, a green area where you can go outside and see it right now, and dashed green zones, with times, where it will be visible on this orbit and the next
- **Maps:** political or satellite, greyscale, time zones, countries, states, 7,000+ cities, sea names
- **The human world:** city lights at night, light pollution, population, shipping lanes, air routes, power plants, the power grid
- **Earth:** volcanoes, carbon monoxide in the air by month
- **History:** country and empire borders for 19 moments from 1000 BC to 1960
- **Radio:** the Maidenhead grid

Every layer has a strength slider, and a list in the corner shows what is switched on with a colour key.

**Zoom in** with the mouse wheel or + / − to see your area in detail with sunrise and sunset times. On a display nobody touches it returns to the whole world after 15 seconds, or you can turn zooming off completely.

### Keys

| Key | Does |
|---|---|
| F / double-click | Full screen |
| O | Quick options (map centre, map type, zoom) |
| L | All layers and settings |
| M | Switch political / satellite map |
| Scroll, drag, + / − | Zoom and pan |
| Pinch, drag (touch screens) | Zoom and pan |
| 0 | Back to the whole map |
| Home | Whole map, centred on the sun |
| ← → | Move the map centre 15° |

Settings are saved in your browser. **Reset all settings** in the menu puts everything back.

Add `?time=2027-08-02T10:00:00Z` to the address to see another moment (that one is the 2027 total eclipse).

If it feels slow on your device, add `?perf` to the address: a small box in the corner shows the frame rate and how many milliseconds each part of drawing takes. Please include those numbers if you report it.

## Does it go online?

No. Everything it needs is in the folder. The one exception is the space station: its orbit is stored in `lib/iss-orbit.js` and goes out of date within days. Daylit shows where the station is visible only while that orbit is under 3 days old. When it is more than 7 days old, Daylit asks whether to fetch a fresh one (about 200 bytes from CelesTrak). It only does so if you click yes. To get one sooner, switch the space station layer off and on.

The live version above is the same page, served by GitHub Pages: your browser downloads it from GitHub, and GitHub's usual [privacy terms](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement) apply to that visit. Its copy of the station's orbit is refreshed about once a day, and a page left open reads that file again from the same site every 6 hours, so a display that is never reloaded stays right. Daylit itself has no tracking or analytics, and your settings stay in your own browser.

## Plans

Live layers are planned as optional add-ons, all off by default: earthquakes, weather, satellites, aurora and radio conditions among them. Daylit will also leave room for people to plug in paid data feeds they already subscribe to, kept on their own machine and never in this repository. See [docs/LAYERS.md](docs/LAYERS.md) for the full list, including ideas that licensing rules out.

Ideas, bug reports and pull requests are welcome in the Issues tab.

## Project files

| Path | What |
|---|---|
| `index.html` | Page layout and styles |
| `app.js` | All of Daylit's code |
| `lib/` | Map data, images and two small libraries. Licences in [lib/LICENSES](lib/LICENSES/README.md) |
| `lib/iss-orbit.js` | The space station's orbit (instructions inside for refreshing it by hand) |
| `tools/refresh-iss-orbit.mjs` | Puts the latest orbit into that file. On GitHub, `.github/workflows/iss-orbit.yml` runs it every 6 hours |
| `tools/precompute.ps1` | Rebuilds the light-pollution and population maps (Windows PowerShell) |
| `tools/convert-downloads.ps1` | Rebuilds the other data files from their original downloads, and lists every download address |
| `docs/SOURCES.md` | Where every bundled file came from, and its licence |
| `docs/LAYERS.md` | Every layer Daylit has and could have |

## Data and credits

Daylit stands on the work of many people and organisations who share their data openly. Thank you to:

- **Maps:** [Natural Earth](https://www.naturalearthdata.com/) (public domain), via [world-atlas](https://github.com/topojson/world-atlas)
- **City lights:** NASA Earth Observatory, Black Marble
- **Carbon monoxide:** NASA MOPITT, via NASA's Global Imagery Browse Services (GIBS), part of NASA's Earth Science Data and Information System (ESDIS)
- **Eclipse predictions:** Fred Espenak, NASA GSFC
- **ISS orbit:** [CelesTrak](https://celestrak.org)
- **Volcanoes:** [Global Volcanism Program, Smithsonian Institution](https://volcano.si.edu/), *Volcanoes of the World* (CC0)
- **Air routes:** [OpenFlights](https://openflights.org/data.php) (ODbL)
- **Shipping lanes:** World Bank / IMF, Global Shipping Traffic Density (CC BY 4.0), from Cerdeiro, Komaromi, Liu and Saeed (2020)
- **Power plants:** Global Power Plant Database, World Resources Institute and partners (CC BY 4.0)
- **Power grid:** Gridfinder, Arderne, Nicolas, Zorn and Koks (2020), *Predictive mapping of the global power system using open data*, Scientific Data 7, 19 (CC BY 4.0)
- **Historical borders:** [historical-basemaps](https://github.com/aourednik/historical-basemaps) by André Ourednik (GPL-3.0)
- **Code libraries:** [D3](https://d3js.org) and [topojson-client](https://github.com/topojson/topojson-client) by Mike Bostock (ISC)

Full details, including dates and download addresses, are in [docs/SOURCES.md](docs/SOURCES.md).

## Licence

Daylit's own code is under the [MIT licence](LICENSE): use it, change it, share it, sell it, just keep the notice. The bundled data and libraries keep their own licences, listed in [lib/LICENSES](lib/LICENSES/README.md). In short: the historical borders are GPL-3.0, a few data layers need their credit shown (the About tab in the Layers panel does this), and the rest is public domain or similar.

## How it was made

Daylit was designed and directed by its owner and written with the help of **Claude**, an AI model made by Anthropic. The code, data processing and documentation were produced in conversation with Claude, then tested and reviewed in the browser. It is shared in the hope that it is useful; please report anything that looks wrong.

## Not affiliated

This is an independent project, written from scratch. It is not affiliated with or endorsed by Geochron or any other company, and no code, artwork, maps or data were taken from them. Every bundled file and its source is listed in [docs/SOURCES.md](docs/SOURCES.md). "Geochron" is a registered trademark of its owner.
