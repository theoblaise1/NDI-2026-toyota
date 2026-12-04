/**
 * Vue du bilan Kaizen : un tableau des productions terminées, une ligne par essai et une
 * colonne par indicateur. Chaque valeur porte sa tendance face à l'essai précédent, par
 * un glyphe et un texte réservé aux lecteurs d'écran : jamais par la seule couleur.
 */
import { RUN_METRICS, type RunRecord, type Trend, trendOf } from "../core/kaizen-log";
import { h, icon, setText, type View, visuallyHidden } from "./dom";
import { formatCount, formatInteger, formatPercent, formatTicks, pluralize } from "./format";

/** Une valeur du bilan et sa tendance face à l'essai précédent (null pour le premier). */
export interface LogCellView {
  readonly metric: string;
  readonly value: string;
  readonly trend: Trend | null;
}

/** Une ligne du bilan : un essai. */
export interface LogRowView {
  readonly label: string;
  readonly cells: readonly LogCellView[];
}

const EMPTY_LOG =
  "Aucune production terminée pour l'instant. Menez une production jusqu'à la dernière " +
  "livraison : elle s'inscrira ici, et chaque essai suivant sera comparé au précédent.";

const SINGLE_RUN =
  "Changez de réglages ou d'étape, puis relancez : le progrès se mesure d'un essai à l'autre.";

const FORMATS: Readonly<Record<string, (value: number) => string>> = {
  ticks: (value) => formatCount(value, "tick", "ticks"),
  "lead-time": formatTicks,
  "first-pass-yield": formatPercent,
};

const TRENDS: Readonly<Record<Trend, { readonly glyph: string; readonly text: string }>> = {
  better: { glyph: "✔", text: "en progrès" },
  worse: { glyph: "✖", text: "en recul" },
  same: { glyph: "=", text: "stable" },
};

function formatMetric(id: string, value: number): string {
  return (FORMATS[id] ?? formatInteger)(value);
}

/** Description du bilan, indépendante du DOM. */
export function describeLog(log: readonly RunRecord[]): LogRowView[] {
  return log.map((run, index) => {
    const previous = index > 0 ? log[index - 1] : undefined;
    return {
      label: `${index + 1}. ${run.label}`,
      cells: RUN_METRICS.map((metric) => ({
        metric: metric.id,
        value: formatMetric(metric.id, metric.read(run)),
        trend: previous === undefined ? null : trendOf(metric, previous, run),
      })),
    };
  });
}

function countTrend(cells: readonly LogCellView[], trend: Trend): number {
  return cells.filter((cell) => cell.trend === trend).length;
}

/** Verdict du dernier essai face au précédent, en une phrase. */
export function describeVerdict(rows: readonly LogRowView[]): string {
  const last = rows.at(-1);
  if (last === undefined) {
    return EMPTY_LOG;
  }
  if (rows.length === 1) {
    return SINGLE_RUN;
  }
  const better = countTrend(last.cells, "better");
  const worse = countTrend(last.cells, "worse");
  const same = countTrend(last.cells, "same");
  return (
    `Dernier essai face au précédent : ${formatCount(better, "indicateur", "indicateurs")} ` +
    `en progrès, ${formatInteger(worse)} en recul, ${formatInteger(same)} ${pluralize(same, "stable", "stables")}.`
  );
}

function renderCell(cell: LogCellView): HTMLTableCellElement {
  if (cell.trend === null) {
    return h("td", { "data-metric": cell.metric }, cell.value);
  }
  const trend = TRENDS[cell.trend];
  return h(
    "td",
    { "data-metric": cell.metric, "data-trend": cell.trend },
    cell.value,
    " ",
    icon(trend.glyph),
    visuallyHidden(`, ${trend.text}`),
  );
}

function renderRow(row: LogRowView): HTMLTableRowElement {
  return h("tr", {}, h("th", { scope: "row" }, row.label), ...row.cells.map(renderCell));
}

function renderHead(): HTMLTableSectionElement {
  return h(
    "thead",
    {},
    h(
      "tr",
      {},
      h("th", { scope: "col" }, "Essai"),
      ...RUN_METRICS.map((metric) => h("th", { scope: "col" }, metric.label)),
    ),
  );
}

/**
 * Crée la vue du bilan. `update` reçoit les essais, du plus ancien au plus récent ;
 * le bouton « Effacer le bilan » appelle `onClear`.
 */
export function createKaizenLogView(onClear: () => void): View<readonly RunRecord[]> {
  const body = h("tbody", {});
  const table = h("table", { class: "data-table kaizen-log-table" }, renderHead(), body);
  // Zone défilante sur petit écran : focalisable et nommée pour défiler au clavier.
  const wrapper = h(
    "div",
    { class: "kaizen-log-scroll", tabindex: 0, role: "region", "aria-label": "Essais du bilan" },
    table,
  );
  const verdict = h("p", { class: "kaizen-log-verdict", "aria-live": "polite" });
  const clear = h("button", { type: "button", class: "kaizen-log-clear" }, "Effacer le bilan");
  clear.addEventListener("click", onClear);
  return {
    element: h("div", { class: "kaizen-log" }, wrapper, verdict, clear),
    update(log) {
      const rows = describeLog(log);
      body.replaceChildren(...rows.map(renderRow));
      wrapper.hidden = rows.length === 0;
      clear.hidden = rows.length === 0;
      setText(verdict, describeVerdict(rows));
    },
  };
}
