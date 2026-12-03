/**
 * The RINF environment the app shows: PROD, the register ERA publishes, or UAT, ERA's acceptance
 * environment, where infrastructure managers test their uploads and ERA tries the next version of
 * the ontology. The server lists the environments it has data for in config.json (`environments`);
 * with more than one, a switch next to the brand picks one, as in RINF Atlas, and `?env=` keeps it
 * in the URL. Each environment's data comes from its own path: PROD from the root, any other from
 * `<key>/` (uat/datasets.json, uat/index/ops.json, uat/nor/meta.json), so the two never mix, in the
 * browser cache or the offline cache.
 */
export interface EnvironmentInfo {
  key: string;
  /** PROD, UAT. */
  label: string;
}

const LABELS: Record<string, string> = { prod: "PROD", uat: "UAT" };
/** What each environment is, for the switch's tooltip and the Datasets dialog. */
const DESCRIPTIONS: Record<string, string> = {
  prod: "RINF as ERA publishes it (production)",
  uat: "ERA's acceptance environment (UAT): test uploads and the next ontology version, not the published register",
};

/** The environments of a configuration, PROD alone when it names none. */
export function environmentsOf(config: { environments?: Array<{ key?: unknown; label?: unknown }> | undefined }): EnvironmentInfo[] {
  const out: EnvironmentInfo[] = [];
  for (const e of Array.isArray(config.environments) ? config.environments : []) {
    const key = typeof e?.key === "string" ? e.key.trim().toLowerCase() : "";
    if (!/^[a-z]+$/.test(key) || out.some((o) => o.key === key)) continue;
    out.push({ key, label: typeof e.label === "string" && e.label.trim() ? e.label.trim() : (LABELS[key] ?? key.toUpperCase()) });
  }
  return out.length ? out : [{ key: "prod", label: "PROD" }];
}

/** The environment of `?env=` when the server has it, else the default (the first). */
export function pickEnvironment(list: EnvironmentInfo[], requested: string | null | undefined): EnvironmentInfo {
  const want = requested?.trim().toLowerCase();
  return list.find((e) => e.key === want) ?? list[0]!;
}

/** Where an environment's data is, below the app's base URL: the base for PROD, `<base><key>/` for any other. */
export function dataBase(base: string, env: Pick<EnvironmentInfo, "key">): string {
  return env.key === "prod" ? base : `${base}${env.key}/`;
}

export function describeEnvironment(env: EnvironmentInfo): string {
  return DESCRIPTIONS[env.key] ?? `RINF ${env.label}`;
}
