# Changelog

All notable changes are listed here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added

- **Automatic deploys of each release** on routebook.matdata.eu: `deploy/matdata/install.sh` sets up a systemd timer that runs `update.sh` every 15 minutes. It follows the `latest` image (moved only by a release tag), starts a new release with that tag's deploy files, and goes back to the release before when `/healthz` does not answer within 10 minutes. The compose file of `deploy/matdata` now takes the data volume or folder, host address, container name and memory limit from `.env`, and runs on Docker's default bridge. Closes #64.

## [1.1.0] - 2026-12-15

### Upgrading

- The bundle format changed several times (`FETCH_VERSION` 5 to 8 since 1.0.0), so the first sync after the upgrade fetches every dataset again. Expect the first pass to take as long as a fresh install; the previous data stays on offer until each dataset is replaced.

### Added

- **A dev environment that follows `main`**, routebook-dev.matdata.eu, like RINF Atlas, TripleTrail and ViaFerra have: `deploy/dev/` is a Compose project of its own (`routebook-dev`, its own data volume, a few countries of PROD and UAT, memory and CPU caps) reached only through a Cloudflare Tunnel behind Cloudflare Access. A systemd timer on the server runs `update.sh` every 5 minutes: it pulls `edge`, starts a new build with that commit's deploy files and goes back to the build before when the new one is not healthy. Nothing pushes to the server. Each build of `main` is now also tagged `sha-<commit>`. Closes #60.
- **Routes through given points** (`?via=` with operational point codes, in order): a route opened from RINF Routing follows that plan's path instead of the routebook's own shortest one. Each leg leaves in the direction the one before it arrived; where the micro topology does not join two of the points, or a point is not in the data, the routebook says so rather than taking another path. Part of #55.
- **The app in German, French and Dutch** (machine-translated, marked for review): every text of the app now comes from a message catalogue (`apps/web/src/i18n/en.ts`), with plural forms per language, numbers and dates in the chosen language, and the help with its inline markup. Translations are `apps/web/src/i18n/locales/<code>.json`, loaded only for the chosen language; the language picker says when one is machine-translated. The search finds an operational point under each of its names. `CONTRIBUTING.md` explains how to add or review a language. Part of #19.
- **Spanish, Italian and Portuguese** (machine-translated, marked for review). Part of #19.
- **Polish, Czech, Slovak and Slovenian** (machine-translated, marked for review), with their plural forms. Part of #19.
- **Danish, Swedish, Finnish, Estonian, Latvian, Lithuanian and Hungarian** (machine-translated, marked for review), with their plural forms. Part of #19.
- **Bulgarian, Greek, Croatian, Romanian, Maltese and Irish** (machine-translated, marked for review), with their plural forms: the app now has a translation for all 24 official EU languages, and a test keeps it that way. Closes #19.
- **Language picker** in the header with the 24 official EU languages (from `?lang=`, then the last choice, then the browser language). Operational point names and the values of RINF code lists (energy system, train protection, gauge and the other section parameters) show in the chosen language where RINF has them, else in English, else as published (today ERA labels these code lists in English only, so the values read the same in every language until ERA translates them); names the IM publishes in one language only stay as published, marked with their language. The sync reads the language tags and the code list labels in every language (`labels.json`), so `FETCH_VERSION` 8 fetches every dataset again. Part of #19.
- **Line elements of TSI OPE D2** from RINF: the documents the IM links (conditions for regenerative, eddy current and magnetic braking, switch-over between ETCS and class B and between radio systems, power consumption and traction unit position restrictions) as links in the section card, lineside distance indications, the radio block centre (id and phone) whose area a track is in, radio network ids, optional GSM-R functions, switch-over between protection or radio systems, industrial risks, and the tunnels' walkways, evacuation and rescue points, emergency plan, fire category and documents. Non-stopping areas are listed as not in RINF, since no dataset publishes special areas. `FETCH_VERSION` 7. Part of #16.
- **Operational point facilities** (TSI OPE D2 2.3): the routebook list shows, at each operational point, the platforms the route passes (name, usable length, height, curvature) and the servicing installations of its sidings (toilet discharge, external cleaning, water, refuelling, sand, shore supply). Signals show their distance to the danger point, and the infrastructure manager code is a section parameter. Loops are listed as not in RINF. `FETCH_VERSION` 6. Part of #16.
- **More TSI OPE D2 section parameters** from RINF, in the section card, the coverage box and the route book contents: maximum current at standstill per pantograph, permission for regenerative braking, train integrity confirmed on board, big metal masses, ETCS level for degraded situations, ATO grade, version and communication system, eddy current and magnetic brakes, the normal running direction, and the section of line's operational regime and operating language, each with the IM's *not applicable* and *not yet available* statements. `FETCH_VERSION` 5 makes the sync fetch every dataset again. `docs/tsi-ope-d2.md` lists the RINF properties per D2 row. The raised pantographs parameter now names its RINF index 1.1.1.2.3.3. Part of #16.
- **Route book contents (TSI OPE D2)** in the routebook panel: every element of Appendix D2 of the TSI OPE (what the infrastructure manager provides for the route book) with its state on this route: shown, partly published, not applicable, not yet available or not published (as the IM declares in RINF), none on this route, not in Routebook yet, or not in RINF. The catalogue is `D2_ELEMENTS` and `d2Contents(routebook)` in `@routebook/routebook`. Part of #16.
- **RINF UAT next to PROD**, as in RINF Atlas: `ROUTEBOOK_ENVIRONMENTS=prod,uat` serves ERA's acceptance environment next to the published register, with a PROD / UAT switch next to the app's name and `?env=uat` in the URL. UAT is fetched from its own endpoint into `<data>/uat/web`, served under `uat/`, cached apart offline, and marked amber, in the page title and in the printed footer. One sync keeps both current, one environment after the other (`routebook sync --env prod,uat`; `ROUTEBOOK_UAT_DATASETS`, `ROUTEBOOK_UAT_SPARQL_ENDPOINT`, `ROUTEBOOK_UAT_DATASETS_API`); the CLI takes `--env uat` for every command. The Datasets dialog names the environment and `/healthz` reports UAT under `environments`.

### Changed

- **The disclaimer stays in English in every language.** Its banner, notice and print stamp are legal text, so the app shows the English wording until someone has checked a translation; in other languages the notice says so in the user's language. Buttons stay translated.

### Fixed

- **Operational point names carry the language they are in.** An IM's English tag on a national name is no longer trusted: "Oslo S" (tagged Norwegian and English by Bane NOR) is marked Norwegian, and names tagged English only (all of Infrabel's) get no language mark. A name without a language tag is kept when the same point also has a tagged name.
- **Code list values are never lost or reshuffled by the language.** A parameter with a value outside the code list keeps its published text, English keeps the text as the sync wrote it, and the line strip's energy band reads its short form ("15 kV ~") from the English label whatever the language. The page says it is in the picked language (`<html lang>`) only when that translation loaded.
- **Fetching Norway** failed with "Cannot create a string longer than 0x1fffffe8 characters": the platform query joined every platform edge without a height to every label in ERA's code lists (1.16 million rows instead of 1,508). The height label is now looked up only where the edge has a height. Part of #16.

## [1.0.0] - 2026-11-21

### Added

- **Plugins run**: config.json `plugins` names ES modules (served by the deployment from `<data>/plugins/`, `ROUTEBOOK_PLUGINS_DIR`) that the web app loads at start-up; their item providers extend every routebook, their overlays are drawn on the map and `costModel` picks one of their cost models. A plugin that fails is skipped with a note, and the core routebook is still shown. The CLI takes `route --plugin <module>` and `--cost <plugin model>`. New guide `docs/plugins.md` and an example, `examples/plugins/km-markers.js`.
- Server: a Content-Security-Policy on HTML pages (`contentSecurityPolicy` replaces it or switches it off); the tile proxy refuses cross-site requests, limits each client (`ROUTEBOOK_TILE_RATE`, default 1200 tiles a minute) and keeps a shared tile cache (`ROUTEBOOK_TILE_CACHE_MB`, default 64); `ROUTEBOOK_TRUST_PROXY` behind a reverse proxy. The privacy statement takes `html`.
- Routing follows net relations that are navigable in one direction only (RINF navigability AB and BA), which were dropped before. `FETCH_VERSION` 4 makes the sync fetch every dataset again to pick them up.
- Keyboard and screen readers: the view tabs follow the tabs pattern (arrow keys, Home, End) and the From/To suggestions announce the highlighted option. Error messages can be dismissed.
- **Schematic track layout**, after a review of the layouter:
  - Stations are drawn longer than the route is there where their tracks need the room (`Schematic.scale`, `schematicX`, `schematicDistance`; `stretch: false` turns it off), so yard ladders no longer end in near-vertical tracks. Elements keep a drawn length near their real one where they can.
  - The solver's time per station follows the size of its model (2 to 10 s), so the layout no longer depends on how fast the machine is. The app redraws station by station, keeps solved stations in a cache, and says in a status next to the legend when a station kept the simple layout (`Schematic.windows`).
  - The track straight on from both ends of the route lies on the route's lane as far as the station goes, at most 800 m (`SchematicTrack.baseline`), and the tracks beside it are laid out in full: a route that ends at Trondheim S shows the whole station, as in Bane NOR's track plan.
  - A track that crosses the route without a switch (a flyover or a flat crossing, found in the track geometry) changes side where it does and is marked on the route (`Schematic.bridges`; `bridges: false` turns it off). At Lillestrøm the Gardermobanen tracks now lie on the correct side of the Hovedbanen.
  - Compared with Bane NOR's published station track plans (Hamar, Kongsvinger, Trondheim, Lillestrøm, Drammen, Oslo S). Fixed: the side of a track where the route takes the curve of a slip switch (Hamar).
  - The two halves of a wye or a loop are joined by a dotted arc (`Schematic.connections`). A node with more than four ends is drawn as a crossing by its straightest pairs; the catalogue counts them (`junctions`, `crossingNodes`, `bigNodes`) and the Datasets dialog names them.
  - The view opens with the route line in the middle; station areas have a faint background; switches beside the route are numbered from zoom 1.5; `?debug=schematic` outlines the solver's windows.
  - A quality gate in CI: six station areas cut from real RINF data (`packages/schematic/test/fixtures`) with limits on crossings, bends, height and squeezed or steep tracks (`layoutQuality`). `scripts/schematic-lab.mjs` measures routes, dumps a layout and writes fixtures.
- **Section parameters** per track from RINF: contact line and energy supply system, maximum train current, raised pantographs, TSI pantograph head, class B and other train protection, ETCS level and baseline, GSM-R and other radio, gauge, gauging profile and line category, with the infrastructure manager's *not applicable* and *not yet available* declarations (`era:notApplicable`, `era:notYetAvailable`). The routebook gets an item where energy, class B, ETCS, GSM-R or the gauge changes (quality derived) and the phase and system separations with their length and what the driver must do. The bundle format changes, so `FETCH_VERSION` 3 makes the sync fetch every dataset again.
- **Strip** view: the route as vertical bands like a paper route book (km, gradient, speed, energy, class B, ETCS, GSM-R, tunnels and separations, the operational points, signals and changes, times), at 2, 5, 10, 30 or 60 km per screen, ahead up or down, with a **Run** button for a train the strip follows. A click opens the **section card**: every parameter in force there with its RINF state. Hatched is not published, dotted not yet available, grey not applicable.
- **Section parameters on this route** in the routebook panel: per parameter, the share of the route with a value, declared not applicable or not yet available, or not published.
- **Timetable**: passing and stop times at every operational point, in the Strip view and the routebook, from the Drive train at the RINF maximum speeds with a minute per stop. A departure time gives clock times; a click on a time stops the train there or not. `dep`, `stops`, `km` and `ahead` are kept in the URL.
- **Offline app**: a web app manifest and a service worker. The app is kept on the first visit, the RINF data is fetched from the network when there is one and from the cache when not, and tiles of a self-hosted basemap and of proxied layers are kept as they are viewed. `"offline": false` switches it off.
- **Self-hosted street map**: a Protomaps PMTiles file in `<data>/basemap/` (`ROUTEBOOK_BASEMAP_PMTILES`, or a basemap with `"type": "pmtiles"`), drawn with the Protomaps style in the light and the dark theme. The server serves the basemap folder at `basemap/` with range requests (`ROUTEBOOK_BASEMAP_DIR`); `labelFont` sets the station label font.
- Pick a route with clicks: the first click on an operational point sets the origin, the second the destination; with a route on the map, the next click starts a new route from there. A card on hover says what a click will do; the From/To popup is gone.
- Operational points without a position on the track network (no net reference to a linear element) are drawn grey and faint, rank last in the search and cannot be an end of a route.
- Whether Routebook can work on a dataset: the catalogue counts `routableOps`, `signals` and `trackKm`, and the Datasets dialog has a **Routing** column (Ready, Few signals, or a warning with the reason no route is possible). A dataset is only green with operational points on the tracks and at least 0.5 signals per km of track. The Datasets button, the Network picker and the start panel warn about datasets that cannot route.
- A **Help** dialog (the **?** button) with a short manual, as in RINF Atlas: choosing a route, how the route is found, the routebook, the views, and what RINF must contain for Routebook to work.
- Map layers as in RINF Atlas: a **Map layers** menu by the zoom buttons with the backgrounds and overlays, including **OpenRailwayMap** in the Map and the Drive view (`builtinOverlays`). Layer `description`s show in the menu.

- Routes across networks: the catalogue writer derives **border links** between datasets (`index/borders.json`, `routebook link`): the same border point declared by both infrastructure managers (same UOPID), else border points within 300 m, each with the element end that faces out of its network. A route between two datasets loads every dataset on the chain of links between them (up to six), joins their topologies at the links and gets an **Infrastructure manager change** item (quality derived) at each; the footer and the print list every dataset used. The Datasets dialog shows the links per dataset and the border points without a partner.
- The app works across networks: a **network index** (`data/web/index/ops.json` and `sols.json`, tens of KB per country, written with the catalogue and carried as `index.json` in every bundle) lets the map and the search cover every fetched dataset at once, and a dataset's bundle is only loaded when a route needs it (up to six engines stay in memory). The **Network** picker and `?dataset=` narrow the view instead of reloading; `?dataset=all` shows everything; the Datasets dialog has a **Show** button per dataset; URL codes carry the dataset (`NOOSL@nor`) when a UOPID exists in several. Routes between two networks are announced for the next release.
- The data keeps itself current: `routebook sync` compares what ERA publishes (dataset explorer and triple counts, as fingerprints) with the catalogue and fetches only the datasets that are new, changed or failed last time, one at a time, writing each bundle next to the old one and swapping it in when complete. The server runs it as a child process when `ROUTEBOOK_SYNC_MINUTES` is set (60 in the image; the container no longer blocks its start on the first fetch), the catalogue gains the statuses `stale` (newer data published, with what ERA publishes now) and `pending` (not fetched yet), which the Datasets dialog and button show, `GET /healthz` reports the datasets' state and the sync, and `sync --once` / `--force` serve cron jobs and `ROUTEBOOK_REFRESH`. Bundles are written with precompressed `.gz` and `.br` parts, which the server sends as they are, and every file carries an `ETag`. New guide: `docs/datasets.md`.
- Dataset provenance, modelled on RINF Atlas: `routebook fetch` records what ERA published for each named graph (infrastructure manager, dataset id, file name, publication date, triple count, fingerprint) from the dataset explorer API and the repository (`meta.provenance`, `ROUTEBOOK_DATASETS_API` / `--datasets-api`). `datasets.json` becomes a catalogue with a status per dataset (loaded, failed with the error while the previous data stays on offer, removed from ERA) and when the endpoint was last checked; `routebook index` rebuilds it. The web app shows a **Datasets** button (network, ERA publication date, loaded/listed count) that opens a dialog listing every dataset with its publication, fetch time, status and a link into RINF Atlas (`atlasUrl`), and prints the publication behind every routebook in the footer.
- Demo disclaimer in the app: a hazard-striped banner, a notice to acknowledge on the first visit (again when the wording changes) and a stamp on printed routebooks, saying that this is a demo, not for operational use, and that the RINF data is shown as ERA publishes it without warranty. `disclaimer` in the configuration names the publisher, changes the wording or switches it off. A code of conduct for the project.

- Any RINF country or infrastructure manager, not only Norway:
  - `routebook datasets` lists the named graphs on the endpoint with their countries.
  - `routebook fetch --dataset <id>` takes an ISO 3166-1 alpha-3 country code (its graphs are looked up on the endpoint), an IM code such as `0076` or a graph IRI; `--graph` (repeatable), `--name` and `--im` combine graphs into one dataset. `--country` still works.
  - Datasets of several graphs are queried together (`SparqlClientOptions.graphs`).
  - `datasets.json` lists the fetched datasets; the web app has a **Network** picker (`?dataset=`) and opens on the whole network. The data credit names the infrastructure manager of the dataset.
  - `ROUTEBOOK_DATA_DIR` and `ROUTEBOOK_SPARQL_ENDPOINT` for the CLI.
- Runtime configuration (`config.json`, `ROUTEBOOK_CONFIG`, environment variables) read by the server instead of build-time variables, so one build serves any deployment: title, default dataset, extra background maps and overlays (XYZ, TMS, quadkey, WMS `{bbox-epsg-3857}`), request headers, example routes. `${NAME}` placeholders are filled from the environment.
- Privacy statement set by the deployer (`privacy` in the configuration: a URL, a text or an HTML file served as `privacy.html`; `ROUTEBOOK_PRIVACY_URL` / `ROUTEBOOK_PRIVACY_FILE`), linked in the footer.
- Tile proxy: layers with `"proxy": true` are fetched by the server with their keys and headers, which never reach the browser. `ESRI_API_KEY` adds Esri World Imagery this way.
- Docker image (`ghcr.io/matdata-eu/rinf-routebook`), Docker Compose file, `.env.example` and `config.example.json`; the container fetches the datasets in `ROUTEBOOK_DATASETS` on its first start.
- All of RINF: `routebook fetch-all` (`pnpm fetch:all`) fetches every dataset on the endpoint, one per country, with a retry and a summary; a country that fails is skipped. `ROUTEBOOK_DATASETS=all` does the same in Docker. Country datasets get English names.
- The public demo moves to https://routebook.matdata.eu, run by Matdata from the Docker image with every RINF dataset kept current by the sync and Esri World Imagery as the background; its configuration and privacy statement are in `deploy/matdata/`. The GitHub Pages workflow and `deploy/github-pages/` are gone (a static site cannot keep itself current); `scripts/build-static.mjs` stays for static hosts.
- GitHub workflows: CI (build, typecheck, test) and a multi-platform Docker image published on pushes to `main` and version tags.
- Deployment guide (`docs/deployment.md`), credits, support and security policy, issue and pull request templates.

### Changed

- **Privacy statement:** `text` is now always plain text (escaped). HTML that was given as `text` must move to `html` or an `.html` file.
- The sync no longer writes full snapshots (`<data>/snapshots/`, as large again as the bundles) unless `--keep-snapshots` or `ROUTEBOOK_KEEP_SNAPSHOTS` asks for them; only the CLI's `route`, `stats` and `bundle` read them. Existing snapshot folders are left alone and can be deleted.
- The sync and `fetch-all` rebuild the network index once at the end of a pass (and every 10 minutes during a long one) instead of after every dataset.
- The offline app keeps the bundles of the eight datasets used most recently and drops the others.
- The Docker image runs on Node.js 24 (LTS) instead of 25; Dependabot leaves the Node.js major to us.

- The street map is the default background, styled as in RINF Atlas (also in the dark theme), and the public instance opens on it; its Esri aerial view is one click away. The coarse Sentinel-2 background is no longer offered unless `builtinBasemaps` names it.
- The From/To fields stay on one row: the status line sits under them, so a message no longer pushes **Clear** to a line of its own.
- The sync fetches every dataset once more after this release (`outdated`), to pick up the geometry and the counts below.
- The web app follows the MatData design system: Barlow (bundled, no font requests to third parties), MatData colours, spacing, radii and shadows, the junction mark beside the name and as favicon, sentence-case labels, segmented view and background switches, a MatData-blue route with signal amber for the selected item, and SignalStatus lamps for dataset states in the Datasets dialog. A dark theme follows the system setting, with a switch in the header that is remembered; the street map turns dark with it, printed routebooks stay light. The name is written as the MatData wordmark RouteBook ("Book" in blue); a one-word camel-case `title` is drawn the same way.
- The optional aerial background is configured at runtime (`config.json` or `ESRI_API_KEY`) instead of `VITE_*` variables in `apps/web/.env.local`.
- The server (`scripts/serve.mjs`) also serves `config.json`, `datasets.json`, the data bundles from the data folder and `/healthz`, sends cache and security headers, and listens on `HOST` / `PORT`.

### Added (schematic, drive view, background maps)

- `@routebook/schematic`:
  - Switch classification from the micro topology: common leg, continuous and deviating branch (Bane NOR rule: same track name, then same track type, then closest curvature) and the side of the deviating branch from the geometry of the first metres of each branch.
  - Lane layout of the tracks around a route: the route straight on lane 0, deviating branches one lane to their side.
  - Lanes are x intervals per side, assigned greedily nearest the route first and reused where a station's tracks end: no tracks drawn on top of each other, with no lane limit by default (`maxLanes` can set one; tracks beyond it are left out with a stub, `Schematic.omitted`).
  - Off-route tracks are placed by their distance along the track from the route, in the direction the topology gives, with at least 40 m per lane changed (`minRun`): no more near-vertical lines.
  - Kinks: tracks next to the route change lane where the topology changes, so they stay close to the route and step out only where another track appears between them (`addKinks`, `SchematicTrack.runs`, on by default, `kinks: false` turns it off). Level model after railplot (MIT).
  - A track that leaves the view is labelled with the next operational point along it (`towards`); an element of a wye is drawn as a stub at each end.
  - Crossings and slip switches (4-end nodes) keep their straight pair through and are listed in `Schematic.crossings`.
  - Solved layout (`layoutRouteSchematicSolved`): railplot's model (MIT) as a mixed-integer program solved by HiGHS (WebAssembly) per window of the route, with the heuristic layout as fallback; far fewer crossings and bends. `layoutMetrics` counts crossings, overlaps and bends of a drawn layout.
- Web app: background map switch on the map (`?base=`): **Streets** (OSM) and **Satellite** (Sentinel-2 cloudless 2016 by EOX, CC BY 4.0, no key), plus an optional high-resolution **Aerial** background (Esri World Imagery with an API key, or any XYZ tile template such as Norge i bilder) configured in `apps/web/.env.local`.
- Web app: **Drive** tab (`?view=drive`, `&at=<metres>` for a position, `&play=1` to start running): a satnav-style, heading-up camera follows a little 3D train along the route.
  - The routebook is read out as cues ahead, like turn instructions: next signal, speed change, tunnel, level crossing and operational point with the distance to go; speed signs, signals and OP names stand along the line.
  - Speed cluster with the simulated speed, the speed in force, gradient and line; "In tunnel" banner; next stop with a rough time at line speed.
  - Simulated run: accelerates to the RINF maximum speed, brakes ahead of lower speeds and at the destination (no train length, gradient or stops); play/pause (space), 1×–60×, scrub bar, Chase / Cab / Top cameras, mouse wheel zoom. The routebook strip follows the train, and clicking a row moves the train there.
- Web app: **Schematic** tab next to the map (`?view=schematic`), with compressed open line, zoom, switch tooltips and selection linked to the routebook strip.
  - Ctrl / Cmd + mouse wheel zooms at the cursor; **Fit** zooms the whole route into the view.
  - Lane changes drawn horizontal, 45° diagonal, horizontal (crossovers and kinks too); labels that would overlap are left out, OP names use up to three rows.
  - Crossings marked with an X; signals drawn on the right of the track for the direction of travel, with their names from zoom 2.
  - The schematic is drawn with the heuristic layout first and replaced by the solved layout, computed in a Web Worker.
  - The OP names stay at the top and a bottom band with the line, speed (km/h), gradient (‰) and the km ruler stays at the bottom while scrolling vertically; tunnels are drawn as a band along the route, level crossings as two bars across it, and signals are coloured by type; main signals (home, intermediate, exit, block) are named at every zoom, the others from zoom 2.
- CLI: `routebook bundle` / `fetch` write `switches.json` (classified on full-resolution geometry); `pnpm bundle:nor`.

### Fixed

- The Datasets dialog's **Atlas** links now open RINF Atlas filtered on the dataset (Atlas reads its state from the URL hash: `#env=…&ds=…`), in the same environment.
- Routes keep to the through track of a station instead of a slow passing loop or platform track that is a few metres shorter: running tracks below 80 km/h cost `80/speed` per metre in the default cost model (`slowSpeed`). The routebook no longer reports the loop's electrification as a change (Blaker, or the start on the non-electrified track 3 at Sørumsand towards Mysen). `RoutingGraph.breaks()` checks that a route is one continuous movement, and the web app refuses one that is not.
- A request with malformed percent-encoding (`GET /%`) crashed the whole server; it now gets 400 or 404, and errors while reading a file no longer stop the process.
- Safari stopped updating the URL (and threw) while the Strip view's train was running: the URL is now written at most twice a second.
- Search finds names with ø, æ, ß, ł and similar letters typed without them (Bodo finds Bodø).
- The infrastructure manager's name in the map attribution is escaped.

- Belgium's operational points and sections of line were missing from the map: Infrabel publishes their geometry on the net reference, which Routebook did not read. Both places are read now, as in RINF Atlas, and WKT is normalised (CRS IRI, lat/lon order, plus signs, exponents, Z values).

## [0.1.0] - 2026-10-13

First preview, Norway (Bane NOR) only.

### Added

- RINF data coverage check for Norway, with reusable SPARQL queries (`docs/`).
- `@routebook/rinf-client`:
  - SPARQL client for the ERA `rinf-plus` endpoint, with the country named graph as a parameter.
  - Offline JSON snapshot, and a compact web bundle with IRI prefix compaction and simplified geometry.
- `@routebook/routing`:
  - Dijkstra on the micro topology (`LinearElement`/`NetRelation`); only `Both` relations are followed, so routes never reverse through a switch.
  - OP endpoints from `NetPointReference`/`NetAreaReference`.
  - Pluggable cost models (the default prefers running tracks).
- `@routebook/routebook`:
  - Ordered routebook items: OPs, line, speed, gradient, tunnels, signals, switches, km posts, level crossings.
  - Quality flags on each item, and a list of RINF gaps.
- `@routebook/core-extensions`: plugin interface for item providers, map overlays and cost models.
- CLI: `routebook fetch | bundle | route | stats`.
- Web app:
  - MapLibre map of OPs and SoLs.
  - Origin and destination from search (with autocomplete) or by clicking the map; swap, clear, and URL state.
  - Routing in the browser and a routebook strip with speed and gradient bands; clicking an item pans the map.
  - Tablet layout and a print/PDF stylesheet.
- `pnpm demo` (offline-capable local demo), `docs/demo.md`, headless screenshots.

[Unreleased]: https://github.com/Matdata-eu/rinf-routebook/compare/v1.1.0...HEAD
[1.1.0]: https://github.com/Matdata-eu/rinf-routebook/compare/v1.0.0...v1.1.0
[1.0.0]: https://github.com/Matdata-eu/rinf-routebook/releases/tag/v1.0.0
