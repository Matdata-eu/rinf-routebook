#!/usr/bin/env node
import { parseArgs } from "node:util";
import { appendFile } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { join, resolve } from "node:path";
import {
  DEFAULT_ENDPOINT,
  SparqlClient,
  allDatasets,
  discoverGraphs,
  fetchSnapshot,
  graphsOf,
  knownDataset,
  loadSnapshot,
  resolveDataset,
  saveSnapshot,
  saveWebBundle,
  writeDatasetIndex,
  writeNetworkIndex,
  readCatalogue,
  datasetFolder,
  runSync,
  environmentFolder,
  environmentSetting,
  parseEnvironments,
  type CountryGraph,
  type RinfEnvironment,
  type Snapshot,
  type SyncItem,
} from "@routebook/rinf-client";
import { RoutingGraph, lengthCostModel, opEndpoint, resolveOp, trackPreferenceCostModel } from "@routebook/routing";
import { RoutebookIndex, buildRoutebook, formatRoutebook } from "@routebook/routebook";
import { PluginRegistry, extendRoutebook, pluginsOf } from "@routebook/core-extensions";
import { classifySwitches, compactSwitches } from "@routebook/schematic";

const HELP = `routebook <command> [options]

Commands:
  datasets                  List the RINF named graphs on the endpoint, with their countries
  fetch                     Fetch a RINF snapshot from the ERA SPARQL endpoint (also writes the web bundle)
  fetch-all                 Fetch every RINF dataset on the endpoint, one per country, one after the other;
                            a dataset that fails is reported and skipped
  bundle                    Rebuild the compact web bundle (<data>/web/<dataset>) from the snapshot,
                            including the switch classification for the schematic view
  index                     Rewrite <data>/web/datasets.json (the datasets the web app offers, with
                            what ERA published for each of them and the outcome of the last fetch)
                            and the network index <data>/web/index/ (all OPs and lines, for the map
                            and the search across datasets)
  link                      Rebuild the border links between the datasets (<data>/web/index/borders.json)
                            and print them: --threshold <m> links border points of two datasets within
                            that distance (default 300)
  sync                      Keep the data current: compare what ERA publishes with the catalogue and
                            fetch only the datasets that are new, changed or failed last time, then
                            sleep and check again (--once for a single pass). The server runs this
                            next to itself when ROUTEBOOK_SYNC_MINUTES is set
  route <from> <to>         Route between two OPs (name, uopid or IRI) and print the routebook
  stats                     Topology statistics of the snapshot

Options:
  --dataset <id>            Dataset to fetch or use (default NOR; alias --country). For fetch:
                            an ISO 3166-1 alpha-3 country code (its graphs are looked up on the
                            endpoint), an IM code such as 0076, or a named graph IRI
  --graph <code|IRI>        Fetch exactly these named graphs (repeatable); --dataset is then the id
  --name <text>             Display name of the dataset (fetch)
  --im <text>               Infrastructure manager(s), shown in the data attribution (fetch)
  --only <a,b>              Only these dataset ids (fetch-all, sync)
  --skip <a,b>              Leave these dataset ids out (fetch-all, sync)
  --datasets <list|all>     Datasets to keep current (sync): dataset ids separated by commas, or "all"
                            for every dataset on the endpoint (default ROUTEBOOK_DATASETS, else the
                            datasets already in the catalogue)
  --minutes <n>             Minutes between two checks (sync; default ROUTEBOOK_SYNC_MINUTES or 60)
  --once                    One check and the fetches it calls for, then exit (sync)
  --force                   Fetch every dataset, changed or not (sync)
  --keep-snapshots          Also write the full snapshot of each dataset (sync; default
                            ROUTEBOOK_KEEP_SNAPSHOTS). Only the CLI's route, stats and bundle use them
  --env <prod|uat>          RINF environment (default prod, or ROUTEBOOK_ENV): ERA's published register
                            (prod) or its acceptance environment (uat). Each has its own endpoint and its
                            own data: prod in <data>, uat in <data>/uat. sync takes several (--env prod,uat)
                            and checks them one after the other. The settings below that name a
                            ROUTEBOOK_ variable read ROUTEBOOK_UAT_<NAME> for uat (ROUTEBOOK_UAT_DATASETS
                            falls back to ROUTEBOOK_DATASETS; the endpoints do not fall back)
  --data <dir>              Data folder (default ./data, or ROUTEBOOK_DATA_DIR)
  --snapshot <dir>          Snapshot directory (default <data>/snapshots/<dataset>)
  --endpoint <url>          SPARQL endpoint (default: the environment's, ${DEFAULT_ENDPOINT} for prod,
                            or ROUTEBOOK_SPARQL_ENDPOINT)
  --datasets-api <url>      ERA dataset explorer API, for the publication date and id of each graph
                            (default: the one of the endpoint, or ROUTEBOOK_DATASETS_API; "none" skips it)
  --limit <n>               Max items to print (route, default all)
  --kinds <a,b>             Only print these item kinds (route)
  --area                    Use OP areas instead of OP centre points as endpoints
  --cost <model>            prefer-running (default) | length | the id of a plugin's cost model
  --plugin <module>         Load a RoutebookPlugin module (path or package name; repeatable, route).
                            Its item providers extend the routebook (see docs/plugins.md)
  --json                    Print JSON instead of a table (route)
`;

/** Derived bundle parts, computed on the full-resolution geometry before it is simplified. */
function webExtras(snapshot: Snapshot): Record<string, unknown> {
  return { switches: compactSwitches(classifySwitches(snapshot)) };
}

/** Where one RINF environment's data lives and where it is fetched from. */
interface Context {
  env: RinfEnvironment;
  /** <data> for PROD, <data>/<key> for any other environment. */
  dataRoot: string;
  webRoot: string;
  endpoint: string;
  provenance: boolean | { datasetsApi: string };
}

const ROOT = fileURLToPath(new URL("../../../", import.meta.url));

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      dataset: { type: "string" },
      country: { type: "string" },
      graph: { type: "string", multiple: true },
      name: { type: "string" },
      im: { type: "string" },
      only: { type: "string" },
      skip: { type: "string" },
      datasets: { type: "string" },
      minutes: { type: "string" },
      threshold: { type: "string" },
      once: { type: "boolean", default: false },
      "keep-snapshots": { type: "boolean", default: false },
      force: { type: "boolean", default: false },
      data: { type: "string" },
      env: { type: "string" },
      snapshot: { type: "string" },
      endpoint: { type: "string" },
      "datasets-api": { type: "string" },
      limit: { type: "string" },
      kinds: { type: "string" },
      area: { type: "boolean", default: false },
      cost: { type: "string", default: "prefer-running" },
      json: { type: "boolean", default: false },
      plugin: { type: "string", multiple: true },
      help: { type: "boolean", short: "h", default: false },
    },
  });
  const [cmd, ...args] = positionals;
  if (values.help || !cmd) {
    console.log(HELP);
    return;
  }
  const id = (values.dataset ?? values.country ?? process.env.ROUTEBOOK_DATASET ?? "NOR").trim();
  const dataBase = resolve(values.data ?? process.env.ROUTEBOOK_DATA_DIR ?? join(ROOT, "data"));
  const envs = parseEnvironments(values.env ?? process.env.ROUTEBOOK_ENV);
  if (envs.length > 1 && cmd !== "sync") throw new Error(`--env takes one environment for ${cmd} (several only for sync)`);
  /** Where an environment's data lives and where it comes from (--endpoint and --datasets-api apply to a single environment). */
  const contextOf = (env: RinfEnvironment): Context => {
    const single = envs.length === 1;
    const dataRoot = join(dataBase, environmentFolder(env.key));
    const endpoint = (single ? values.endpoint : undefined) ?? environmentSetting(process.env, env.key, "SPARQL_ENDPOINT") ?? env.endpoint;
    const datasetsApi = ((single ? values["datasets-api"] : undefined) ?? environmentSetting(process.env, env.key, "DATASETS_API"))?.trim();
    const provenance = datasetsApi?.toLowerCase() === "none" ? false : datasetsApi ? { datasetsApi } : true;
    return { env, dataRoot, webRoot: join(dataRoot, "web"), endpoint, provenance };
  };
  const ctx = contextOf(envs[0]!);
  const { dataRoot, webRoot, endpoint } = ctx;
  const folder = datasetFolder;
  let dir = values.snapshot ? resolve(values.snapshot) : join(dataRoot, "snapshots", folder(id));
  let webDir = join(webRoot, folder(id));

  if (cmd === "datasets") {
    const client = new SparqlClient({ graph: "", endpoint });
    console.error(`Named graphs with operational points on ${client.endpoint}:`);
    for (const g of await discoverGraphs(client)) {
      console.log(`${g.graph.padEnd(40)} ${String(g.ops).padStart(6)} OPs  ${g.countries.join(", ")}`);
    }
    console.error(`\nFetch one with: routebook fetch --dataset <ISO3 country | IM code | graph IRI>`);
    return;
  }

  if (cmd === "index") {
    const list = await writeDatasetIndex(webRoot);
    console.error(`${join(webRoot, "datasets.json")}: ${list.map((d) => `${d.id}${d.status === "loaded" ? "" : ` (${d.status})`}`).join(", ") || "no datasets"}`);
    return;
  }

  if (cmd === "link") {
    const threshold = values.threshold ? Number(values.threshold) : undefined;
    const list = await writeDatasetIndex(webRoot, { networkIndex: false });
    const { borders } = await writeNetworkIndex(webRoot, list, { ...(threshold !== undefined && Number.isFinite(threshold) ? { borderThreshold: threshold } : {}) });
    const name = (id: string) => list.find((d) => d.id === id)?.name ?? id;
    for (const l of borders.links) console.log(`${name(l.a.dataset)} ${l.a.name} (${l.a.uopid}) <-> ${name(l.b.dataset)} ${l.b.name} (${l.b.uopid})  ${l.method}${l.distance ? `, ${l.distance} m` : ""}`);
    for (const u of borders.unmatched) console.log(`unmatched: ${name(u.dataset)} ${u.name} (${u.uopid}) ${u.reason}`);
    console.error(`${join(webRoot, "index", "borders.json")}: ${borders.links.length} border links, ${borders.unmatched.length} border points without a partner`);
    return;
  }

  /**
   * Fetch one dataset and write its web bundle, the dataset index and (unless `snapshotDir` is
   * false) its snapshot. `networkIndex: false` leaves the merged network index to the caller,
   * which rebuilds it once for a batch of datasets.
   */
  const fetchDataset = async (dataset: CountryGraph, snapshotDirOpt?: string | false, opts: { networkIndex?: boolean; ctx?: Context } = {}) => {
    const { webRoot, endpoint, provenance, dataRoot, env } = opts.ctx ?? ctx;
    const snapshotDir = snapshotDirOpt ?? join(dataRoot, "snapshots", folder(dataset.code));
    const out = join(webRoot, folder(dataset.code));
    const graphs = graphsOf(dataset);
    const client = new SparqlClient({ graph: graphs[0]!, graphs, endpoint });
    console.error(`Fetching ${dataset.name} (${graphs.join(", ")}) from ${client.endpoint}${env.key === "prod" ? "" : ` (${env.label})`}`);
    const t0 = Date.now();
    try {
      const snapshot = await fetchSnapshot({
        client,
        country: dataset.code,
        name: dataset.name,
        ...(dataset.imName ? { imName: dataset.imName } : {}),
        onProgress: (step, rows) => console.error(`  ${step.padEnd(16)} ${rows} rows`),
        provenance,
        onWarning: (message) => console.error(`  warning: ${message}`),
      });
      if (snapshotDir) await saveSnapshot(snapshotDir, snapshot);
      await saveWebBundle(out, snapshot, webExtras(snapshot));
      await writeDatasetIndex(webRoot, { checkedAt: new Date().toISOString(), endpoint: client.endpoint, ...(opts.networkIndex === false ? { networkIndex: false } : {}) });
      const seconds = (Date.now() - t0) / 1000;
      const published = snapshot.meta.provenance?.map((g) => g.publishedAt?.slice(0, 10)).filter(Boolean);
      console.error(`Saved to ${snapshotDir ? `${snapshotDir} and ` : ""}${out} in ${seconds.toFixed(0)} s${published?.length ? ` (ERA publication ${[...new Set(published)].join(", ")})` : ""}`);
      return { snapshot, seconds };
    } catch (e) {
      // the previous bundle, if any, stays; the catalogue records the failure
      const error = e instanceof Error ? e.message : String(e);
      await writeDatasetIndex(webRoot, {
        failures: [{ id: folder(dataset.code), name: dataset.name, ...(dataset.imName ? { imName: dataset.imName } : {}), error, graphs }],
        checkedAt: new Date().toISOString(),
        endpoint: client.endpoint,
        networkIndex: false,
      }).catch(() => undefined);
      throw e;
    }
  };

  if (cmd === "fetch") {
    const lookup = new SparqlClient({ graph: "", endpoint });
    const dataset = await resolveDataset(id, lookup, {
      ...(values.graph?.length ? { graphs: values.graph } : {}),
      ...(values.name ? { name: values.name } : {}),
      ...(values.im ? { imName: values.im } : {}),
    });
    const { snapshot } = await fetchDataset(dataset, values.snapshot ? dir : undefined);
    console.log(JSON.stringify(snapshot.meta.counts));
    return;
  }

  if (cmd === "fetch-all") {
    const lookup = new SparqlClient({ graph: "", endpoint });
    const ids = (list?: string) => new Set((list ?? "").split(",").map((s) => s.trim().toUpperCase()).filter(Boolean));
    const only = ids(values.only);
    const skip = ids(values.skip);
    const all = allDatasets(await discoverGraphs(lookup));
    const datasets = all.filter((d) => (!only.size || only.has(d.code)) && !skip.has(d.code));
    if (!datasets.length) throw new Error(`No RINF datasets to fetch on ${lookup.endpoint}${only.size ? ` (--only ${[...only].join(",")})` : ""}`);
    console.error(`${datasets.length} datasets: ${datasets.map((d) => d.code).join(", ")}`);
    const results: Array<{ dataset: CountryGraph; ops?: number; seconds?: number; error?: string }> = [];
    for (const dataset of datasets) {
      // one retry: the endpoint occasionally times out or drops a long query
      for (let attempt = 1; ; attempt++) {
        try {
          // the network index is rebuilt once, after the last dataset
          const { snapshot, seconds } = await fetchDataset(dataset, undefined, { networkIndex: false });
          results.push({ dataset, ops: snapshot.meta.counts.ops, seconds });
          break;
        } catch (e) {
          const error = e instanceof Error ? e.message : String(e);
          console.error(`  ${dataset.code} failed (attempt ${attempt}): ${error}`);
          if (attempt >= 2) {
            results.push({ dataset, error });
            break;
          }
        }
      }
    }
    const ok = results.filter((r) => !r.error);
    // datasets that were fetched earlier but are no longer on the endpoint
    const onEndpoint = new Set(all.map((d) => folder(d.code)));
    const removed = only.size || skip.size ? [] : (await readCatalogue(webRoot)).datasets.map((d) => d.id).filter((i) => !onEndpoint.has(i));
    await writeDatasetIndex(webRoot, { checkedAt: new Date().toISOString(), endpoint: lookup.endpoint, removed });
    const lines = [
      `| Dataset | Graphs | Operational points | Time |`,
      `| --- | --- | ---: | ---: |`,
      ...results.map((r) =>
        `| ${r.dataset.name} (${r.dataset.code}) | ${graphsOf(r.dataset).map((g) => g.slice(g.lastIndexOf("/") + 1)).join(", ")} | ${r.error ? `failed: ${r.error.replace(/[|\n]/g, " ").slice(0, 200)}` : r.ops} | ${r.seconds !== undefined ? `${r.seconds.toFixed(0)} s` : ""} |`,
      ),
    ];
    console.log(`Fetched ${ok.length} of ${results.length} RINF datasets\n\n${lines.join("\n")}`);
    if (process.env.GITHUB_STEP_SUMMARY) {
      await appendFile(process.env.GITHUB_STEP_SUMMARY, `### RINF data: ${ok.length} of ${results.length} datasets\n\n${lines.join("\n")}\n`);
    }
    if (!ok.length) process.exit(1);
    return;
  }

  if (cmd === "sync") {
    const minutes = Number(values.minutes ?? process.env.ROUTEBOOK_SYNC_MINUTES ?? 60);
    if (!Number.isFinite(minutes) || minutes < 0) throw new Error(`--minutes must be a number of minutes, not "${values.minutes ?? process.env.ROUTEBOOK_SYNC_MINUTES}"`);
    const ids = (list?: string) => new Set((list ?? "").split(/[,\s]+/).map((s) => s.trim().toUpperCase()).filter(Boolean));
    const only = ids(values.only);
    const skip = ids(values.skip);
    const several = envs.length > 1;
    const logFor = (c: Context) => (m: string) => console.error(`[sync${several || c.env.key !== "prod" ? ` ${c.env.key}` : ""}] ${m}`);
    const log = (m: string) => console.error(`[sync] ${m}`);
    let stopping = false;
    const stop = (signal: string) => {
      if (stopping) process.exit(130);
      stopping = true;
      log(`${signal}: stopping after the current fetch, if one is running (again to stop now)`);
    };
    process.on("SIGTERM", () => stop("SIGTERM"));
    process.on("SIGINT", () => stop("SIGINT"));

    // the server only needs the web bundles; the full snapshots (as large again) only on request
    const keepSnapshots = values["keep-snapshots"] || ["1", "true", "yes"].includes((process.env.ROUTEBOOK_KEEP_SNAPSHOTS ?? "").toLowerCase());
    /** One environment: its own endpoint, data folder and datasets (ROUTEBOOK_UAT_DATASETS, else ROUTEBOOK_DATASETS). */
    const jobs = envs.map((env) => {
      const c = contextOf(env);
      const lookup = new SparqlClient({ graph: "", endpoint: c.endpoint });
      const wanted = (values.datasets ?? environmentSetting(process.env, env.key, "DATASETS", true) ?? "").trim();
      /** The datasets to keep current, resolved on the endpoint on every pass (ERA adds and removes graphs). */
      const selection = async (): Promise<{ datasets: CountryGraph[]; all: boolean }> => {
        if (wanted.toLowerCase() === "all") {
          const all = allDatasets(await discoverGraphs(lookup));
          return { datasets: all.filter((d) => (!only.size || only.has(d.code)) && !skip.has(d.code)), all: !only.size && !skip.size };
        }
        const codes = wanted ? [...ids(wanted)] : (await readCatalogue(c.webRoot)).datasets.filter((d) => d.status !== "removed").map((d) => d.id.toUpperCase());
        const datasets: CountryGraph[] = [];
        for (const code of codes) {
          if ((only.size && !only.has(code)) || skip.has(code)) continue;
          datasets.push(await resolveDataset(code, lookup));
        }
        return { datasets, all: false };
      };
      const fetchOne = async (item: SyncItem) => {
        const { snapshot } = await fetchDataset(item.dataset, keepSnapshots ? undefined : false, { networkIndex: false, ctx: c });
        return { ops: snapshot.meta.counts.ops };
      };
      return { c, lookup, wanted, selection, fetchOne, log: logFor(c) };
    });
    for (const j of jobs) j.log(`Keeping ${j.wanted || "the datasets in the catalogue"} current from ${j.lookup.endpoint} in ${j.c.webRoot}${values.once ? " (one pass)" : `, checking every ${minutes} min`}`);
    for (;;) {
      let exit = 0;
      // one environment after the other, so that two large fetches never run at the same time
      for (const j of jobs) {
        if (stopping) break;
        try {
          const { datasets, all } = await j.selection();
          if (!datasets.length) j.log(j.wanted ? `No RINF datasets match "${j.wanted}" on ${j.lookup.endpoint}` : `Nothing to keep current yet: set ROUTEBOOK_DATASETS or run "routebook fetch"`);
          const result = await runSync({
            endpoint: j.lookup.endpoint,
            ...(typeof j.c.provenance === "object" ? j.c.provenance : {}),
            datasets,
            all,
            force: values.force,
            webRoot: j.c.webRoot,
            fetchDataset: j.fetchOne,
            stopped: () => stopping,
            log: j.log,
          });
          if (result.failed.length) exit = Math.max(exit, 1);
        } catch (e) {
          // the endpoint could not be reached at all: the catalogue keeps its last state
          j.log(`Check failed: ${e instanceof Error ? e.message : String(e)}`);
          exit = 2;
        }
      }
      if (values.once || minutes === 0) process.exit(exit);
      if (stopping) process.exit(0);
      log(`Next check in ${minutes} min`);
      await new Promise<void>((ok) => {
        const timer = setTimeout(ok, minutes * 60_000);
        const poll = setInterval(() => {
          if (stopping) {
            clearTimeout(timer);
            clearInterval(poll);
            ok();
          }
        }, 1000);
        timer.unref?.();
      });
      if (stopping) process.exit(0);
    }
  }

  const snapshot = await loadSnapshot(dir).catch((e: unknown) => {
    throw new Error(`Cannot load snapshot from ${dir} (run "routebook fetch" first): ${String(e)}`);
  });
  if (cmd === "bundle") {
    // bundles fetched before datasets had names get them from the table of known datasets
    const known = knownDataset(snapshot.meta.country);
    if (known && !snapshot.meta.name) snapshot.meta.name = known.name;
    if (known?.imName && !snapshot.meta.imName) snapshot.meta.imName = known.imName;
    await saveWebBundle(webDir, snapshot, webExtras(snapshot));
    await writeDatasetIndex(webRoot);
    console.error(`Web bundle written to ${webDir}`);
    return;
  }

  const graph = new RoutingGraph(snapshot.topology);

  if (cmd === "stats") {
    const comps = graph.components();
    console.log(`snapshot fetched ${snapshot.meta.fetchedAt}: ${JSON.stringify(snapshot.meta.counts)}`);
    console.log(`components: ${comps.length}, largest: ${comps.slice(0, 5).map((c) => c.length).join(", ")}`);
    return;
  }

  if (cmd === "route") {
    const [a, b] = args;
    if (!a || !b) throw new Error("route needs <from> <to>");
    const from = resolveOp(snapshot.ops, a);
    const to = resolveOp(snapshot.ops, b);
    const mode = values.area ? "area" : "point";
    const src = opEndpoint(from, mode);
    const dst = opEndpoint(to, mode);
    const plugins = new PluginRegistry();
    for (const spec of values.plugin ?? []) {
      // a path (./x.js, /abs/x.js) relative to the working directory, or a package name
      const url = /^[./]|^[A-Za-z]:[\\/]/.test(spec) ? pathToFileURL(resolve(spec)).href : spec;
      for (const p of await pluginsOf(await import(url), spec)) plugins.register(p);
    }
    const costModel =
      values.cost === "length" ? lengthCostModel
      : values.cost === "prefer-running" ? trackPreferenceCostModel(snapshot.tracks)
      : plugins.costModel(values.cost, snapshot) ?? fail(`Unknown cost model "${values.cost}" (prefer-running, length, or one of a --plugin)`);
    const route = graph.route(src.intervals, dst.intervals, { costModel });
    if (!route) throw new Error(`No route between ${from.name} and ${to.name}`);
    const core = buildRoutebook({
      index: new RoutebookIndex(snapshot),
      route,
      from,
      to,
      endpointModes: { from: src.mode, to: dst.mode },
    });
    const rb = plugins.list().length ? await extendRoutebook(plugins, snapshot, core, { datasets: [id] }) : core;
    if (values.json) {
      console.log(JSON.stringify({ ...rb, route: { ...rb.route, steps: rb.route.steps.length } }, null, 2));
    } else {
      console.log(
        formatRoutebook(rb, {
          ...(values.limit ? { limit: Number(values.limit) } : {}),
          ...(values.kinds ? { kinds: values.kinds.split(",") } : {}),
        }),
      );
    }
    return;
  }
  throw new Error(`Unknown command "${cmd}"\n\n${HELP}`);
}

function fail(message: string): never {
  throw new Error(message);
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
