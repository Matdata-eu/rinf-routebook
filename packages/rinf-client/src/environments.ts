/**
 * ERA publishes RINF in two environments, as RINF Atlas calls them:
 *
 * - PROD, the published register (https://rinf.data.era.europa.eu);
 * - UAT, ERA's acceptance environment, where infrastructure managers test their uploads and ERA
 *   tries a new version of the ontology before it goes live (https://rinf.uat.data.test-era.europa.eu).
 *
 * Each has its own SPARQL repository and dataset explorer. A Routebook deployment can keep both:
 * every environment has its own data folder (PROD `<data>/`, any other `<data>/<key>/`) and the
 * server serves it under its own path (PROD at the root, any other under `<key>/`), so the data of
 * the two never mixes. Browser-safe: no Node.js imports.
 */
import { DEFAULT_ENDPOINT } from "./sparql.js";

export interface RinfEnvironment {
  /** Key in the URL (`?env=uat`), the data folder and the CLI (`--env uat`). */
  key: string;
  /** Short name in the app (PROD, UAT). */
  label: string;
  /** SPARQL endpoint (the rinf-plus repository). */
  endpoint: string;
  /** Dataset explorer API (publication dates and dataset ids). */
  datasetsApi: string;
  /** ERA's RINF portal of this environment. */
  portal: string;
}

export const ENVIRONMENTS: Readonly<Record<string, RinfEnvironment>> = {
  prod: {
    key: "prod",
    label: "PROD",
    endpoint: DEFAULT_ENDPOINT,
    datasetsApi: "https://rinf.data.era.europa.eu/api/v1",
    portal: "https://rinf.data.era.europa.eu",
  },
  uat: {
    key: "uat",
    label: "UAT",
    endpoint: "https://graph.uat.data.test-era.europa.eu/repositories/rinf-plus",
    datasetsApi: "https://rinf.uat.data.test-era.europa.eu/api/v1",
    portal: "https://rinf.uat.data.test-era.europa.eu",
  },
};

export const DEFAULT_ENVIRONMENT = "prod";

/** The environment of a key (any case); throws for an unknown one. */
export function environmentOf(key: string | undefined): RinfEnvironment {
  const k = (key ?? DEFAULT_ENVIRONMENT).trim().toLowerCase() || DEFAULT_ENVIRONMENT;
  const env = ENVIRONMENTS[k];
  if (!env) throw new Error(`Unknown RINF environment "${key}": use ${Object.keys(ENVIRONMENTS).join(" or ")}`);
  return env;
}

/** A list of environment keys ("prod,uat"), checked, without duplicates; empty gives PROD. */
export function parseEnvironments(list: string | undefined): RinfEnvironment[] {
  const keys = (list ?? "").split(/[,\s]+/).map((s) => s.trim()).filter(Boolean);
  const out: RinfEnvironment[] = [];
  for (const k of keys.length ? keys : [DEFAULT_ENVIRONMENT]) {
    const env = environmentOf(k);
    if (!out.includes(env)) out.push(env);
  }
  return out;
}

/** The folder of an environment's data below the data folder: "" for PROD, the key for any other. */
export function environmentFolder(key: string): string {
  return key === DEFAULT_ENVIRONMENT ? "" : key;
}

/**
 * The environment-specific setting from environment variables: `ROUTEBOOK_<NAME>` for PROD and
 * `ROUTEBOOK_<KEY>_<NAME>` for any other (ROUTEBOOK_UAT_SPARQL_ENDPOINT). With `inherit`, another
 * environment falls back to the PROD variable (ROUTEBOOK_UAT_DATASETS, else ROUTEBOOK_DATASETS);
 * endpoints never do, so UAT is not fetched from the PROD endpoint by accident.
 */
export function environmentSetting(vars: Record<string, string | undefined>, key: string, name: string, inherit = false): string | undefined {
  const plain = vars[`ROUTEBOOK_${name}`];
  if (key === DEFAULT_ENVIRONMENT) return plain;
  const own = vars[`ROUTEBOOK_${key.toUpperCase()}_${name}`];
  return own !== undefined && own !== "" ? own : inherit ? plain : undefined;
}
