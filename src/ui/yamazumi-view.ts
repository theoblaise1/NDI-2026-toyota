/**
 * Vue Yamazumi : un tableau accessible (en-têtes de lignes et de colonnes) dont chaque
 * ligne porte la pile d'un poste, dessinée à l'échelle et traversée par le trait du takt.
 * Le dessin est décoratif : chaque valeur est aussi écrite, et un dépassement du takt est
 * signalé par un glyphe et un texte, jamais par la seule couleur.
 */
import { type LineConfig, type ModelId, STATION_LABELS, type StationId } from "../core/model";
import type { SimState } from "../core/simulation";
import { computeYamazumi, type Yamazumi, type YamazumiBar } from "../core/yamazumi";
import { h, icon, setText, type View, visuallyHidden } from "./dom";
import { formatCount, formatDecimal, formatPercent, formatTicks } from "./format";

/** Marge au-dessus de la pile la plus haute (ou du takt), pour que rien ne touche le bord. */
const SCALE_HEADROOM = 1.1;

/** Ce qu'affiche la ligne d'un poste. */
export interface YamazumiRowView {
  readonly id: StationId;
  readonly label: string;
  /** Décomposition écrite de la pile : temps de cycle et changement de série. */
  readonly detail: string;
  readonly total: string;
  readonly load: string;
  readonly overTakt: boolean;
  /** Largeur du segment « temps de cycle », en pourcentage de l'échelle. */
  readonly cycleWidth: number;
  /** Largeur du segment « changement de série », en pourcentage de l'échelle. */
  readonly changeoverWidth: number;
}

/** Ce qu'affiche le Yamazumi complet. */
export interface YamazumiView {
  readonly rows: readonly YamazumiRowView[];
  /** Position du trait du takt, en pourcentage de l'échelle. */
  readonly taktPosition: number;
  /** Verdict en une phrase : les postes qui dépassent le takt, le goulot, l'équilibrage. */
  readonly summary: string;
}

function percentOf(value: number, scale: number): number {
  return Math.round((value / scale) * 1000) / 10;
}

function describeBar(bar: YamazumiBar, scale: number): YamazumiRowView {
  return {
    id: bar.id,
    label: STATION_LABELS[bar.id],
    detail: `cycle ${formatDecimal(bar.cycleTime)} + série ${formatDecimal(bar.changeover)}`,
    total: formatTicks(bar.total),
    load: formatPercent(bar.load),
    overTakt: bar.overTakt,
    cycleWidth: percentOf(bar.cycleTime, scale),
    changeoverWidth: percentOf(bar.changeover, scale),
  };
}

function describeVerdict(yamazumi: Yamazumi): string {
  const takt = `le takt de ${formatTicks(yamazumi.taktTime)}`;
  const over = yamazumi.bars.filter((bar) => bar.overTakt).map((bar) => STATION_LABELS[bar.id]);
  if (over.length === 0) {
    return `Tous les postes tiennent ${takt}.`;
  }
  return `${formatCount(over.length, "poste dépasse", "postes dépassent")} ${takt} : ${over.join(", ")}.`;
}

function describeSummary(yamazumi: Yamazumi): string {
  const bottleneck = yamazumi.bars.find((bar) => bar.id === yamazumi.bottleneck);
  if (bottleneck === undefined) {
    return "Aucun ordre de fabrication : rien à équilibrer.";
  }
  return [
    describeVerdict(yamazumi),
    `Goulot : ${STATION_LABELS[bottleneck.id]} (${formatTicks(bottleneck.total)}).`,
    `Équilibrage de la ligne : ${formatPercent(yamazumi.balance)}.`,
  ].join(" ");
}

/** Description du Yamazumi, indépendante du DOM. */
export function describeYamazumi(yamazumi: Yamazumi): YamazumiView {
  const highest = Math.max(yamazumi.taktTime, ...yamazumi.bars.map((bar) => bar.total));
  const scale = highest * SCALE_HEADROOM;
  return {
    rows: yamazumi.bars.map((bar) => describeBar(bar, scale)),
    taktPosition: percentOf(yamazumi.taktTime, scale),
    summary: describeSummary(yamazumi),
  };
}

// Les dimensions passent par le CSSOM, que la politique de sécurité du contenu autorise,
// et non par des attributs style en ligne, qu'elle bloque.
function segment(kind: "cycle" | "changeover", width: number): HTMLSpanElement {
  const element = h("span", { class: `yamazumi-${kind}` });
  element.style.width = `${width}%`;
  return element;
}

function track(taktPosition: number, ...segments: readonly HTMLSpanElement[]): HTMLSpanElement {
  const element = h("span", { class: "yamazumi-track", "aria-hidden": "true" }, ...segments);
  element.style.setProperty("--takt", `${taktPosition}%`);
  return element;
}

function renderRow(row: YamazumiRowView, taktPosition: number): HTMLTableRowElement {
  const load = row.overTakt
    ? [icon("⚠"), row.load, visuallyHidden(" : au-delà du takt")]
    : [row.load];
  return h(
    "tr",
    { class: "yamazumi-row", "data-station": row.id, "data-over-takt": row.overTakt },
    h("th", { scope: "row" }, row.label),
    h(
      "td",
      { class: "yamazumi-pile" },
      track(
        taktPosition,
        segment("cycle", row.cycleWidth),
        segment("changeover", row.changeoverWidth),
      ),
      h("span", { class: "yamazumi-detail" }, row.detail),
    ),
    h("td", { class: "yamazumi-total" }, row.total),
    h("td", { class: "yamazumi-load" }, ...load),
  );
}

function renderHead(): HTMLTableSectionElement {
  return h(
    "thead",
    {},
    h(
      "tr",
      {},
      h("th", { scope: "col" }, "Poste"),
      h("th", { scope: "col" }, "Pile (ticks par voiture)"),
      h("th", { scope: "col" }, "Total"),
      h("th", { scope: "col" }, "Charge / takt"),
    ),
  );
}

function renderLegend(): HTMLParagraphElement {
  return h(
    "p",
    { class: "yamazumi-legend" },
    "Segment plein : temps de cycle moyen selon le mix des ordres. ",
    "Segment hachuré : changement de série amorti sur chaque voiture. ",
    "Trait vertical : le takt, le rythme de la demande client.",
  );
}

/**
 * Crée la vue Yamazumi. Elle ne dépend que de la configuration et des ordres : `update`
 * ne redessine que lorsqu'ils changent, pas à chaque tick de la simulation.
 */
export function createYamazumiView(): View<SimState> {
  const body = h("tbody", {});
  const summary = h("p", { class: "yamazumi-summary" });
  let shown: { config: LineConfig; orders: readonly ModelId[] } | null = null;
  return {
    element: h(
      "div",
      { class: "yamazumi" },
      h("table", { class: "data-table yamazumi-table" }, renderHead(), body),
      summary,
      renderLegend(),
    ),
    update(state) {
      if (shown?.config === state.config && shown.orders === state.orders) {
        return;
      }
      shown = { config: state.config, orders: state.orders };
      const view = describeYamazumi(computeYamazumi(state.config, state.orders));
      body.replaceChildren(...view.rows.map((row) => renderRow(row, view.taktPosition)));
      setText(summary, view.summary);
    },
  };
}
