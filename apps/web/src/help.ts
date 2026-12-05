/**
 * The Help dialog: a short user guide, one foldable section per topic, as in RINF Atlas.
 * Controls are named by their label, not by where they sit, so the guide survives layout changes.
 * It also says what a route is based on and what a dataset needs in RINF for Routebook to work.
 */
import { MIN_SIGNALS_PER_KM } from "./datasets.js";
import { fmtNumber, rich, t, type MessageKey } from "./i18n/index.js";

let dialog: HTMLDialogElement | undefined;

type Part = string | Node;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string | undefined, ...children: Part[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  e.append(...children);
  return e;
}

function section(title: string, open: boolean, ...items: Part[][]): HTMLDetailsElement {
  const d = el("details", "help-sec", el("summary", undefined, title), el("ul", undefined, ...items.map((parts) => el("li", undefined, ...parts))));
  d.open = open;
  return d;
}

export function openHelp(opts: { onDatasets?: () => void } = {}): void {
  if (!dialog) {
    dialog = el("dialog", "help-dialog");
    dialog.setAttribute("aria-labelledby", "help-title");
    dialog.addEventListener("click", (e) => {
      if (e.target === dialog) dialog!.close();
    });
    const close = el("button", "btn icon", "×");
    close.type = "button";
    close.title = t("common.close");
    close.setAttribute("aria-label", t("common.close"));
    close.addEventListener("click", () => dialog!.close());
    const datasetsLink = el("button", "link", t("help.datasets"));
    datasetsLink.type = "button";
    datasetsLink.addEventListener("click", () => {
      dialog!.close();
      opts.onDatasets?.();
    });
    const title = el("h2", undefined, t("help.title"));
    title.id = "help-title";
    // inline markup (<b>, <code>) and the Datasets button inside the translated sentences
    const r = (key: MessageKey) => rich(key, { datasets: datasetsLink, min: fmtNumber(MIN_SIGNALS_PER_KM, 1) });
    dialog.append(
      el("header", "help-head", title, close),
      el(
        "div",
        "help-body",
        el("p", "muted", t("help.intro")),
        section(t("help.route.title"), true, r("help.route.1"), r("help.route.2"), r("help.route.3"), r("help.route.4"), r("help.route.5")),
        section(t("help.how.title"), false, r("help.how.1"), r("help.how.2"), r("help.how.3"), r("help.how.4")),
        section(t("help.rb.title"), false, r("help.rb.1"), r("help.rb.2"), r("help.rb.3"), r("help.rb.4")),
        section(t("help.views.title"), false, r("help.views.1"), r("help.views.2"), r("help.views.3"), r("help.views.4"), r("help.views.5"), r("help.views.6"), r("help.views.7")),
        section(t("help.rinf.title"), false, r("help.rinf.1"), r("help.rinf.2"), r("help.rinf.3"), r("help.rinf.4"), r("help.rinf.5"), r("help.rinf.6"), r("help.rinf.7")),
        section(t("help.data.title"), false, r("help.data.1"), r("help.data.2"), r("help.data.3")),
      ),
    );
    document.body.append(dialog);
  }
  dialog.showModal();
}
