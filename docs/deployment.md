# Deploying Routebook

Routebook is one small Node.js server. It serves the web app, the RINF data bundles, a runtime configuration and, optionally, a tile proxy for map layers that need a key. The easiest way to run it is the Docker image.

- [Docker Compose](#docker-compose)
- [Docker without Compose](#docker-without-compose)
- [Choosing the RINF data](#choosing-the-rinf-data)
- [Map layers](#map-layers) (your own satellite imagery, orthophotos, WMS overlays)
- [Privacy statement](#privacy-statement)
- [All settings](#all-settings)
- [Without Docker](#without-docker)
- [Behind a reverse proxy](#behind-a-reverse-proxy)
- [Static hosting](#static-hosting)
- [The public instance](#the-public-instance)

## Docker Compose

```bash
git clone https://github.com/Matdata-eu/rinf-routebook.git
cd rinf-routebook
cp .env.example .env                      # optional: datasets, port, keys
mkdir -p config && cp config.example.json config/config.json   # optional: your own map layers
docker compose up -d
```

Open <http://localhost:8080>. The container fetches the datasets in `ROUTEBOOK_DATASETS` (Norway by default) from the public ERA SPARQL endpoint into the `routebook-data` volume while the server starts: the app lists them as *Fetching* until they are there, a minute or two per country (`docker compose logs -f` shows the progress). Later starts reuse the data.

The image is published as `ghcr.io/matdata-eu/rinf-routebook` (tags: `latest` and `x.y.z` for releases, `edge` for the main branch). `docker compose build` builds it from the source instead.

The data keeps itself current: every `ROUTEBOOK_SYNC_MINUTES` (60) the server's sync compares what ERA publishes with what it has and fetches only the datasets that changed, are new or failed last time; see [datasets.md](datasets.md). The Datasets dialog in the app and `GET /healthz` show the state. `ROUTEBOOK_SYNC_MINUTES=0` switches the sync off; the container then fetches the missing datasets once before the server starts, and you update by hand:

```bash
docker compose run --rm routebook routebook fetch --dataset NOR     # or: routebook sync --once
```

or set `ROUTEBOOK_REFRESH=1` for one restart. The server picks up new data without a restart; browsers load it on their next visit.

## Docker without Compose

```bash
docker run -d --name routebook -p 8080:8080 \
  -e ROUTEBOOK_DATASETS=NOR \
  -v routebook-data:/data \
  -v "$PWD/config:/config:ro" \
  ghcr.io/matdata-eu/rinf-routebook:latest
```

The container runs as the unprivileged `node` user (uid 1000): a host folder mounted on `/data` instead of a volume must be writable for it (`chown 1000 <folder>`). `/data` holds the RINF data, `/config/config.json` the optional configuration. `GET /healthz` answers `{"ok":true, ...}` for health checks, with the state of the datasets and of the sync (see [datasets.md](datasets.md#serving-the-bundles)).

## Choosing the RINF data

The ERA knowledge graph holds one named graph per infrastructure manager (IM). A *dataset* in Routebook is one or more of those graphs, shown as one network. The app opens on every dataset at once (map and search), and the **Network** picker (or `?dataset=nor`, `?dataset=all`) narrows the map and the search to one; a dataset's data is only downloaded when a route needs it, so a deployment with all of RINF costs the browser no more than one with a single country until it routes. Routes run across datasets over the border links the catalogue writer derives (`routebook link`, see [datasets.md](datasets.md#border-links-datawebindexbordersjson)); the Datasets dialog shows how many links each dataset has and the border points without one.

| `ROUTEBOOK_DATASETS` / `--dataset` | Fetches |
|---|---|
| `NOR` (any ISO 3166-1 alpha-3 code) | the graphs whose operational points are mainly in that country, looked up on the endpoint |
| `0076` (an IM code) | that one graph |
| `http://data.europa.eu/949/graph/0076` | that one graph |
| `all` | every dataset on the endpoint, one per country (`routebook fetch-all`) |

List what the endpoint has:

```bash
docker compose run --rm routebook routebook datasets
```

Combine graphs into one dataset with your own id, name and data credit:

```bash
docker compose run --rm routebook routebook fetch --dataset benelux --graph 0088 --graph 0084 --name Benelux --im "Infrabel, ProRail"
```

### PROD and UAT

ERA publishes RINF in two environments, as [RINF Atlas](https://rinf-atlas.matdata.eu) calls them: **PROD**, the published register, and **UAT**, ERA's acceptance environment, where infrastructure managers test their uploads and ERA tries the next version of the ontology (in December 2026: v4.0.0 on UAT, v3.3.4 on PROD). Each has its own SPARQL repository and dataset explorer. A deployment serves PROD alone unless told otherwise:

```bash
ROUTEBOOK_ENVIRONMENTS=prod,uat     # in .env; the first one is what the app opens on
```

The app then has a **PROD / UAT** switch next to its name, as in RINF Atlas, and `?env=uat` in the URL. The two never mix: UAT is fetched from its own endpoint into its own folder (`<data>/uat/web`, next to PROD's `<data>/web`), served under `uat/` (`uat/datasets.json`, `uat/<id>/…`), cached apart by the browser and the offline app, and shown with an amber switch, `(UAT)` in the page title and in the footer of every printed routebook. The Datasets dialog names the environment and its Atlas links open Atlas in the same one. Operational points keep their codes in both, so switching keeps the route.

One `routebook sync` keeps both current, one environment after the other, so two large fetches never run at the same time. UAT takes the same `ROUTEBOOK_DATASETS` as PROD unless `ROUTEBOOK_UAT_DATASETS` says otherwise; `ROUTEBOOK_UAT_SPARQL_ENDPOINT` and `ROUTEBOOK_UAT_DATASETS_API` point it elsewhere (UAT never falls back to PROD's endpoint). With the CLI: `routebook fetch --env uat --dataset NOR`, `routebook sync --env prod,uat`. Until the first UAT fetch is done the app says that there is no UAT data yet. `GET /healthz` reports UAT's catalogue under `environments.uat`. A static build (see below) holds PROD only.

### Which dataset the app is working on

Every fetch records what ERA published for each named graph of the dataset: the infrastructure manager, the ERA dataset id and file name, the publication date and the triple count, read from the [RINF dataset explorer](https://rinf.data.era.europa.eu) API and the repository (the same calls [RINF Atlas](https://github.com/Matdata-eu/rinf-atlas) makes). The app shows it:

- the **Datasets** button at the top right names the network shown and its ERA publication date (or the latest publication over all networks), with a `loaded/listed` count when there are several datasets; it opens a dialog with every dataset, its infrastructure manager, publication date, dataset id, fetch time, status (up to date, update failed with the error, removed from ERA), a link into RINF Atlas and a **Show** button that narrows the map and the search to that dataset;
- the footer, printed with every routebook, says which dataset and publication the routebook is based on.

The list is `datasets.json` in the data folder, written by `routebook fetch`, `fetch-all` and `index`. A dataset whose fetch failed keeps its previous bundle on offer and is marked failed until a fetch succeeds; a dataset no longer on the endpoint is marked removed. `ROUTEBOOK_DATASETS_API` (or `--datasets-api`) points at another dataset explorer, `none` skips it; `atlasUrl` in the configuration points the links at your own RINF Atlas, `false` removes them.

Data quality differs a lot per country: Routebook needs the micro topology (`era:LinearElement` and `era:NetRelation`) to route. Norway has been checked in detail, see [data-coverage-norway.md](data-coverage-norway.md); for other countries, run the queries in [`docs/queries`](queries) and tell us what you find in an issue.

## Map layers

The map has the same layers as [RINF Atlas](https://github.com/Matdata-eu/rinf-atlas), under a **Map layers** button next to the zoom buttons. Out of the box that is the **Streets** background (OpenStreetMap, fine for testing, but see the [OSM tile usage policy](https://operations.osmfoundation.org/policies/tiles/) for production) and the **OpenRailwayMap** overlay (railway infrastructure from OpenStreetMap, CC-BY-SA, off until ticked; shown in the Map and the Drive view). Neither needs a key. A coarse **Satellite** background (Sentinel-2 cloudless 2016 by EOX, 10 m pixels, CC BY 4.0) is built in too, but only offered when `builtinBasemaps` names it.

Many organisations have sharper imagery of their own, usually behind an API key. Add it in `config/config.json` (see [`config.example.json`](../config.example.json)):

```json
{
  "defaultBasemap": "ortho",
  "basemaps": [
    {
      "id": "ortho",
      "label": "Orthophoto",
      "tiles": ["https://tiles.example.org/ortho/{z}/{x}/{y}.jpg?apikey=${ORTHO_API_KEY}"],
      "maxzoom": 20,
      "attribution": "© Example orthophoto provider",
      "proxy": true
    }
  ],
  "overlays": [
    {
      "id": "catenary",
      "label": "Catenary",
      "tiles": ["https://wms.example.org/wms?SERVICE=WMS&REQUEST=GetMap&VERSION=1.3.0&LAYERS=catenary&STYLES=&CRS=EPSG:3857&BBOX={bbox-epsg-3857}&WIDTH=256&HEIGHT=256&FORMAT=image/png&TRANSPARENT=true",
      "opacity": 0.8
    }
  ]
}
```

and put the key in `.env`:

```bash
ORTHO_API_KEY=your-key
```

**Keys stay on the server.** `${NAME}` (or `${NAME:-default}`) in any string of the configuration is replaced by the environment variable `NAME` when the server starts, so the configuration file can be shared without the key. With `"proxy": true` the browser asks the Routebook server for `tiles/<id>/{z}/{x}/{y}` and the server fetches the tile from the provider with the key and the headers; the key never reaches the browser. Without `proxy`, the URL and headers are sent to the browser as they are: use that only for services without a key, or with a key that is restricted to your domain.

The proxy only fetches the layers in the configuration, and with `bounds` only the tiles inside them, but anyone who can open your Routebook can use it to view those tiles. Put Routebook behind your organisation's sign-in if the provider's terms require that, and check that the terms allow a server to fetch tiles on behalf of your users.

**Esri World Imagery** has a shortcut: set `ESRI_API_KEY` (an [ArcGIS Location Platform](https://location.arcgis.com) API key with the Basemaps privilege) and an **Aerial** background appears, proxied.

### A self-hosted street map

The built-in **Streets** background loads its tiles from OpenStreetMap's servers, which is fine for a test but not for production use, and which does not work offline. Instead, serve the street map yourself from one file: a [Protomaps](https://protomaps.com) basemap in the [PMTiles](https://docs.protomaps.com/pmtiles/) format, vector tiles of OpenStreetMap (ODbL) for the area you need. The app draws it with the Protomaps style, light or dark with the theme, and the browser asks your server, nobody else, for the map.

1. Get the `pmtiles` command line tool from [go-pmtiles](https://github.com/protomaps/go-pmtiles/releases) and cut your area out of a daily planet build (see [maps.protomaps.com/builds](https://maps.protomaps.com/builds/) for the dates):

   ```bash
   # Norway and Sweden; the planet build goes to zoom 15, a lower --maxzoom makes the file much smaller
   pmtiles extract https://build.protomaps.com/20261020.pmtiles nordics.pmtiles --bbox=4.5,55.0,24.5,71.5 --maxzoom=14
   ```

2. Put the file in the `basemap` folder of the data folder: `/data/basemap/` in the container (with Docker Compose, put it in `./basemap/` and uncomment the `./basemap:/data/basemap:ro` line in `docker-compose.yml`), `./data/basemap/` without Docker; `ROUTEBOOK_BASEMAP_DIR` names another folder. The server serves that folder at `basemap/`, with the range requests PMTiles needs.

3. Point the app at it: `ROUTEBOOK_BASEMAP_PMTILES=nordics.pmtiles` in `.env` replaces the OpenStreetMap tiles as **Streets**. Or in `config/config.json`, with your own id, label and language of the place names:

   ```json
   { "basemaps": [{ "id": "map", "label": "Streets", "type": "pmtiles", "url": "basemap/nordics.pmtiles", "lang": "nb" }] }
   ```

The place names need fonts. By default they come from the Protomaps font server (`protomaps.github.io`); to serve them yourself too, copy the `fonts` folder of [basemaps-assets](https://github.com/protomaps/basemaps-assets) into the basemap folder and set `"glyphs": "basemap/fonts/{fontstack}/{range}.pbf"`. The station labels then use the same fonts (Noto Sans).

A new extract should get a new file name: the server lets browsers keep basemap files for a day.

### Layer fields

`basemaps` appear in the Map layers menu under **Background**, after the built-in street map; one is shown at a time. `overlays` are listed after OpenRailwayMap and toggled on and off on top of the background, under the railway lines; `description` adds a line under the label.

| Field | Meaning |
|---|---|
| `id` | Letters, digits, `-` and `_`. Used in the URL (`?base=ortho`, `?layers=catenary`). A basemap with the id `map` or `satellite` replaces that built-in. |
| `type` | Basemaps only: `"pmtiles"` for a self-hosted vector basemap (see [above](#a-self-hosted-street-map)); raster tiles otherwise. |
| `url` | With `type` `"pmtiles"`: the file, e.g. `"basemap/nordics.pmtiles"` (relative to the app). |
| `lang` | With `type` `"pmtiles"`: language of the place names (default `en`; the local name where there is none). |
| `label` | Name in the Map layers menu (default: the id). |
| `description` | One line under the label in the menu. |
| `tiles` | One or more URL templates (several are used in turn). Placeholders: `{z}`, `{x}`, `{y}`, `{quadkey}` (Bing style) and `{bbox-epsg-3857}` (WMS `GetMap` in Web Mercator). WMTS works through its REST/KVP template, e.g. `.../{z}/{y}/{x}.png`. |
| `tileSize` | `256` (default) or `512`. |
| `minzoom`, `maxzoom` | Zoom range of the service (default maxzoom 19); the map zooms further by scaling the last level. |
| `scheme` | `xyz` (default) or `tms` (y counted from the bottom). |
| `bounds` | `[west, south, east, north]` in degrees: no tile requests outside it. |
| `attribution` | Credit shown on the map (HTML allowed). Most providers require one. |
| `imagery` | `true` draws the railway lines light, for dark aerial imagery. Default `true` for basemaps, `false` for overlays. |
| `opacity` | 0–1. |
| `paint` | Extra [MapLibre raster paint](https://maplibre.org/maplibre-style-spec/layers/#raster) properties, e.g. `{"raster-saturation": -0.5}`. |
| `headers` | HTTP headers for the tile requests, e.g. `{"Authorization": "Bearer ${TOKEN}"}`. Sent by the server with `proxy`, by the browser without. |
| `proxy` | `true`: the server fetches the tiles (see above). |
| `visible` | Overlays only: switched on when the app opens. |

Other top-level fields:

| Field | Meaning |
|---|---|
| `title` | App title in the header and the browser tab. A one-word camel-case name is drawn as a MatData wordmark with its last part in blue (`RouteBook`). |
| `defaultDataset` | Dataset the map and the search are narrowed to when the URL has none, e.g. `"nor"`; without it the app opens on every dataset. |
| `defaultBasemap` | Background opened when the URL has none, e.g. `"ortho"`. |
| `builtinBasemaps` | `true` (default) for Streets, `false` for none, or a list such as `["map", "satellite"]` to add the coarse Sentinel-2 background. |
| `builtinOverlays` | `true` (default) for OpenRailwayMap, `false` for none, or a list such as `["orm"]`. |
| `glyphs` | Font URL template for the station labels (MapLibre `glyphs`); the default is the MapLibre demo server, or the Protomaps font server with a PMTiles basemap. Self-host it for production or offline use. |
| `labelFont` | Font of the station labels; it must be in `glyphs` (default `Open Sans Semibold`, or `Noto Sans Medium` with a PMTiles basemap). |
| `offline` | `false` switches the offline app off (no service worker, nothing kept in the browser); see [Offline use](#offline-use). |
| `privacy` | Privacy statement, see [Privacy statement](#privacy-statement). |
| `examples` | Example routes on the start panel per dataset: `{"bel": [{"from": "BEBRU", "to": "BEANT", "label": "Brussels → Antwerp"}]}`. |
| `disclaimer` | Demo disclaimer, see [Disclaimer](#disclaimer): `{ "publisher": "..." }`, custom wording, or `false`. |
| `atlasUrl` | RINF Atlas instance the Datasets dialog links to (default `https://rinf-atlas.matdata.eu`); `false` for no links. |

## Offline use

RouteBook is an installable web app (PWA): browsers offer to install it, and a service worker keeps the app and what the user has opened, so it works without a network, on a tablet in a cab for example.

- The app itself is kept when it is first opened (and replaced when you deploy a new version).
- The RINF data (the network index and the dataset bundles) is fetched from the server whenever there is a network, so it is always current, and the last copy is used offline. Routes in a network the user has opened at least once work offline.
- Map tiles are kept as they are viewed, up to a few thousand: those of a self-hosted PMTiles basemap and of proxied layers. Tiles of other providers (OpenStreetMap, OpenRailwayMap, a WMS without `proxy`) are left to the browser and the provider's terms, so with them the background is blank offline. A [self-hosted street map](#a-self-hosted-street-map) is the way to have a map offline.

The status line says when the app is offline. `"offline": false` in the configuration switches all of this off.

## Disclaimer

The app ships with a demo disclaimer: a hazard-striped banner at the top ("Demo environment: not for operational use ..."), a notice the user acknowledges once per wording, and a stamp on every printed routebook. It says that the RINF data is shown as ERA publishes it, without warranty, and that the publisher of the site is not responsible for it. Name yourself as the publisher, or change the wording, in `config/config.json`:

```json
{ "disclaimer": { "publisher": "Matdata" } }
{ "disclaimer": { "banner": "Test instance of Example Rail", "title": "Internal test", "text": ["First paragraph.", "Second paragraph."], "print": "TEST INSTANCE" } }
{ "disclaimer": false }
```

The default wording is legal text and is shown in English in every language of the app, until someone has checked a translation of it (`LEGAL_KEYS` in `apps/web/src/disclaimer.ts`); wording you configure is shown as you write it. Switching it off makes the disclaimer yours to give. Changing the wording asks every user to acknowledge the notice again.

## Privacy statement

When you run Routebook for others, you are responsible for its privacy statement. Set one and a **Privacy** link appears in the footer of the app. In `config/config.json`, one of:

```json
{ "privacy": { "url": "https://example.org/privacy" } }
{ "privacy": { "file": "privacy.html" } }
{ "privacy": { "text": "Routebook does not use cookies. ...", "label": "Privacy notice" } }
{ "privacy": { "html": "<h1>Privacy</h1><p>...</p>" } }
```

- `url` links to a page you host elsewhere.
- `file` (relative to the configuration file, so `config/privacy.html` next to `config/config.json`), `text` and `html` are served by Routebook as `privacy.html`. An `.html` file and `html` are used as they are (a fragment gets a simple page around it, a full document is served unchanged); `text` and other files are plain text, escaped and turned into paragraphs.
- `label` changes the link text (default `Privacy`).

The shortcuts `ROUTEBOOK_PRIVACY_URL` and `ROUTEBOOK_PRIVACY_FILE` do the same from the environment.

What the software itself does, as input for your statement (check it against your own deployment, proxy and hosting):

- No accounts, no cookies, no analytics or tracking. The routebook filter choices are kept in the browser's local storage, and the offline app keeps the app, the RINF data and map tiles the user has viewed in the browser's cache storage (see [Offline use](#offline-use)).
- The Routebook server keeps no logs of its own beyond start-up messages and tile proxy errors; your reverse proxy or hosting may log requests.
- The browser loads map tiles and label fonts directly from their providers (by default OpenStreetMap, EOX and the MapLibre demo font server), which see the user's IP address and the map area viewed. Layers with `"proxy": true` are fetched by your server instead, so the provider sees the server, not the user; a self-hosted PMTiles basemap and fonts involve no provider at all.
- The RINF data is fetched by the server from the ERA endpoint; the browser does not contact ERA.

## All settings

Environment variables of the server and the container:

| Variable | Default | Meaning |
|---|---|---|
| `ROUTEBOOK_DATASETS` | `NOR` in Compose, none in the image | Datasets to fetch and keep current (comma or space separated ids, or `all`). Without it, the sync keeps the datasets that are already there. |
| `ROUTEBOOK_ENVIRONMENTS` | `prod` | RINF environments to serve and keep current: `prod`, `uat` or both (`prod,uat`), the first the app's default; see [PROD and UAT](#prod-and-uat). Same as `environments` in the configuration. |
| `ROUTEBOOK_UAT_DATASETS` | `ROUTEBOOK_DATASETS` | The datasets to keep for UAT, when they differ from PROD's. |
| `ROUTEBOOK_UAT_SPARQL_ENDPOINT`, `ROUTEBOOK_UAT_DATASETS_API` | ERA's UAT repository and explorer | Like `ROUTEBOOK_SPARQL_ENDPOINT` and `ROUTEBOOK_DATASETS_API`, for UAT. |
| `ROUTEBOOK_SYNC_MINUTES` | `60` in the image, `0` otherwise | How often `routebook sync` compares the data with ERA and fetches what changed; `0` switches it off (the container then fetches the missing datasets once on start). |
| `ROUTEBOOK_REFRESH` | `0` | `1` fetches every dataset again on start. |
| `ROUTEBOOK_DEFAULT_DATASET` | first dataset | Same as `defaultDataset`. |
| `ROUTEBOOK_TITLE` | `RouteBook` | Same as `title`. |
| `ROUTEBOOK_DEFAULT_BASEMAP` | first background | Same as `defaultBasemap`. |
| `ESRI_API_KEY` | none | Adds the proxied Esri World Imagery background. |
| `ROUTEBOOK_BASEMAP_PMTILES` | none | A PMTiles file in the basemap folder that replaces the OpenStreetMap tiles as **Streets**, see [A self-hosted street map](#a-self-hosted-street-map). |
| `ROUTEBOOK_BASEMAP_DIR` | `<data folder>/basemap` | Folder served at `basemap/`: PMTiles files and fonts. |
| `ROUTEBOOK_PLUGINS_DIR` | `<data folder>/plugins` | Folder served at `plugins/`: plugin modules for `plugins` in the configuration, see [plugins.md](plugins.md). |
| `ROUTEBOOK_TILE_RATE` | `1200` | Proxied tiles per minute per client (a refilling bucket; past it the proxy answers 429); `0` for no limit. Protects the quota of your layer keys. |
| `ROUTEBOOK_TILE_CACHE_MB` | `64` | Memory for proxied tiles shared by all users (tiles the provider marks cacheable, for as long as it says); `0` for none. |
| `ROUTEBOOK_TRUST_PROXY` | none | `1` behind a reverse proxy: the client of a request is read from `X-Forwarded-For` (for the tile rate limit). Leave it unset when the server is reachable directly, or clients could pick their own address. |
| `ROUTEBOOK_KEEP_SNAPSHOTS` | none | `1`: the sync also writes the full snapshot of each dataset (`snapshots/<id>`, as large again as the bundles), for the CLI's `route`, `stats` and `bundle`. |
| `ROUTEBOOK_PRIVACY_URL`, `ROUTEBOOK_PRIVACY_FILE` | none | Privacy statement link or file, see [above](#privacy-statement). |
| `ROUTEBOOK_CONFIG_FILE` | `/config/config.json` in the image, `./config.json` otherwise | The configuration file. |
| `ROUTEBOOK_CONFIG` | none | The configuration as JSON in one variable; its keys replace those of the file. |
| `ROUTEBOOK_DATA_DIR` | `/data` in the image, `./data` otherwise | Web bundles (`web/<id>`) and, from `routebook fetch` or with `ROUTEBOOK_KEEP_SNAPSHOTS`, RINF snapshots (`snapshots/<id>`); UAT's in `uat/web` and `uat/snapshots`. |
| `ROUTEBOOK_SPARQL_ENDPOINT` | `https://graph.data.era.europa.eu/repositories/rinf-plus` | SPARQL endpoint for `fetch` and `datasets`. |
| `ROUTEBOOK_DATASETS_API` | the explorer of the endpoint (`https://rinf.data.era.europa.eu/api/v1`) | ERA dataset explorer API, for the publication date and id of each dataset; `none` skips it. |
| `PORT`, `HOST` | `8080`, `0.0.0.0` in the image | Where the server listens. |
| `HTTPS_PROXY`, `NO_PROXY` | none | Outgoing proxy for the SPARQL endpoint and the tile proxy (the image sets `NODE_USE_ENV_PROXY=1`). |
| `ROUTEBOOK_PORT`, `ROUTEBOOK_VERSION` | `8080`, `latest` | Compose only: host port and image tag. |

## Without Docker

Requirements: Node.js 22 or later and pnpm 10.

```bash
pnpm install
pnpm build
pnpm routebook fetch --dataset NOR      # once; writes data/snapshots/nor and data/web/nor
PORT=8080 node scripts/serve.mjs apps/web/dist
```

Add `ROUTEBOOK_SYNC_MINUTES=60` (and `ROUTEBOOK_DATASETS`) to have the server keep the data current the way the container does, or run `pnpm routebook sync --once` from a cron job.

The server reads `config.json` from the working directory (or `ROUTEBOOK_CONFIG_FILE`). `pnpm dev:web` uses the same `config.json` at the repository root, so you can try map layers while developing.

The built app (`apps/web/dist`) can also be put on any static host: see [Static hosting](#static-hosting).

## Behind a reverse proxy

All URLs in the app are relative, so it can be served under a sub-path (`https://example.org/routebook/`). Forward the whole path; for example with nginx:

```nginx
location /routebook/ {
    proxy_pass http://127.0.0.1:8080/;
}
```

Responses for hashed assets carry long cache headers, the rest `no-cache` with an `ETag`, so browsers revalidate and only download a bundle again after a new fetch. The data bundles are a few MB per country and are served precompressed (brotli or gzip, whichever the browser accepts), so the proxy need not compress them again; pass the `Accept-Encoding` header through.

Set `ROUTEBOOK_TRUST_PROXY=1` so that the tile rate limit counts each user rather than the proxy, and have the proxy set `X-Forwarded-For` (nginx: `proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;`).

### Content-Security-Policy

HTML pages are served with a Content-Security-Policy: scripts only from the app's own origin (plus the hashes of the build's inline scripts, and WebAssembly for the schematic solver), no framing, no plugins. Map tiles and styles may come from any `https:` or `http:` host, so your own layers work without changes. If your reverse proxy sets its own policy, or you need a different one, set `contentSecurityPolicy` in `config.json` to the policy text, or to `false` to send none.

## Static hosting

The built app can run without the server, on any static host, with the data fetched beforehand:

1. fetch the datasets (`routebook fetch --dataset NOR`, or `routebook sync --once --datasets all`),
2. build the web app, which copies the data bundles into `apps/web/dist`,
3. write the static `config.json`, `privacy.html` and `datasets.json` with `node scripts/build-static.mjs apps/web/dist`, from your `config.json`,
4. upload `apps/web/dist`.

A static site has no server, so there is no tile proxy (layers with `"proxy": true` are left out, and everything in `config.json` is public: do not put keys in it), no sync (the data is as old as the last build) and no `/healthz`. Check that publishing the RINF data fits ERA's reuse conditions for your use.

## The public instance

The public demo, <https://routebook.matdata.eu>, is published and hosted by [Matdata](https://matdata.eu) with the configuration in [`deploy/matdata/`](../deploy/matdata/README.md): the Docker image with every RINF dataset kept current by the sync, Esri World Imagery as the aerial background, the disclaimer and a [privacy statement](../deploy/matdata/privacy.html) naming Matdata as publisher and host. It is a complete, working example of a deployment.
