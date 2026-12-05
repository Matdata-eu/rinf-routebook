# Contributing

Thanks for your interest in Routebook! Bug reports, data findings for a country, ideas and pull requests are all welcome. For questions, use [GitHub Discussions](https://github.com/Matdata-eu/rinf-routebook/discussions); for bugs and feature requests, [issues](https://github.com/Matdata-eu/rinf-routebook/issues). For a larger change, open an issue first so we can agree on the approach.

## Setup

```bash
pnpm install
pnpm build
pnpm fetch:nor      # Norway snapshot from the public ERA endpoint (or: pnpm routebook fetch --dataset <country>)
pnpm test
pnpm typecheck
```

Requirements: Node.js ≥ 22 and pnpm 10.

## Ground rules

The [code of conduct](CODE_OF_CONDUCT.md) applies to everything in this project.

- **Public data only.** The core uses public RINF data from the ERA knowledge graph. Don't add internal or non-public infrastructure-manager data to this repository.
- **No guessing.** If RINF doesn't have something, mark it as a gap (`RINF_GAPS`) or a `missing` item instead of inventing a value. Positions or values that are estimated must have the quality `approximate`.
- **Keep the core open.** Proprietary or data-specific features belong in a separate package that plugs into `@routebook/core-extensions`. Item kinds from a plugin are namespaced as `<pluginId>:<kind>`.
- **No keys in the repository.** Map layer keys and other deployment settings go in `config/config.json`, `config.json` or `.env`, which are git-ignored. Use `${NAME}` placeholders in examples.
- **Not only Norway.** Code must not assume one country or infrastructure manager; put country-specific knowledge in a dataset or a plugin, and say which data it was checked against.
- **Queries are code.** Add or change SPARQL in `packages/rinf-client/queries/*.rq`, using the `{{graph}}` parameter. Document new data findings in `docs/`.

## Translations

Routebook speaks the 24 official EU languages. English is the source (`apps/web/src/i18n/en.ts`); every other language is one file, `apps/web/src/i18n/locales/<code>.json`:

```json
{
  "meta": { "status": "machine", "reviewed": ["help.title"] },
  "messages": { "help.title": "So verwenden Sie RouteBook", "=Not published": "Nicht veröffentlicht" }
}
```

- `status` is `machine` while the file is machine-translated and nobody has checked it, `reviewed` once a native speaker has. In a machine file, `reviewed` lists the keys a reviewer has already checked. The language picker tells users when a language is still machine-translated.
- The disclaimer's legal texts (`LEGAL_KEYS` in `apps/web/src/disclaimer.ts`) are not translated: the app shows them in English in every language. A locale file must not contain them.
- Keys are those of `en.ts`. Texts from the shared packages (parameter names, D2 elements, RINF gaps, servicing kinds) are translated under `"=<English text>"`; `apps/web/src/i18n/sources.ts` lists them.
- Keep every `{placeholder}`, and keep `<b>…</b>` and `<code>…</code>` in the help texts: move them where your grammar needs them, but don't drop them. Plural messages have one key per plural form of your language (`.zero`, `.one`, `.two`, `.few`, `.many`, `.other`, as your language has them; see the CLDR plural rules).
- Leave out what you can't translate: a missing key falls back to English.
- Railway terms: use the words of your country's rulebook where they exist (the TSI OPE and RINF are published in every EU language on EUR-Lex). RINF and ERA identifiers (`era:…`), codes and units stay as they are.
- `pnpm vitest run apps/web/test/locales.test.ts` checks your file (unknown keys, lost placeholders or tags). `I18N_REPORT=<code>` added to that command prints what the file still lacks, with the English.
- Try it with `?lang=<code>` in the address bar.

## Pull requests

- Keep changes focused, and add or update tests (Vitest, `packages/*/test` and `apps/*/test`).
- `pnpm build`, `pnpm typecheck`, `pnpm test` and `pnpm smoke` (needs Chrome) must pass.
- For UI changes, attach screenshots (`pnpm screenshots` produces them headlessly).
- Add a line to `CHANGELOG.md` under *Unreleased*.

By contributing, you agree that your contribution is licensed under the MIT license.
