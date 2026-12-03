/**
 * Tableau des indicateurs : une tuile par KPI de `computeKpis`, avec sa valeur mise en
 * forme à la française et une phrase d'explication.
 */
import { computeKpis, type Kpis } from "../core/kpi";
import { STATION_LABELS } from "../core/model";
import type { SimState } from "../core/simulation";
import { h, icon, type View } from "./dom";
import { formatCount, formatDecimal, formatInteger, formatPercent, pluralize } from "./format";

/** Ligne du tableau : identifiant stable, libellé, valeur formatée et explication. */
export interface KpiRow {
  readonly id: string;
  readonly label: string;
  readonly value: string;
  readonly hint: string;
  /** Vrai quand la valeur signale un problème à traiter en priorité. */
  readonly alert: boolean;
}

function row(id: string, label: string, value: string, hint: string, alert = false): KpiRow {
  return { id, label, value, hint, alert };
}

function formatTicks(value: number): string {
  return `${formatDecimal(value)} ${pluralize(value, "tick", "ticks")}`;
}

/** Met en forme les indicateurs, dans l'ordre d'affichage. */
export function formatKpis(kpis: Kpis): KpiRow[] {
  const bottleneck = kpis.bottleneck === null ? "Aucun" : STATION_LABELS[kpis.bottleneck];
  return [
    row(
      "throughput",
      "Débit",
      `${formatDecimal(kpis.throughputPer100Ticks)} / 100 ticks`,
      "Voitures livrées par tranche de 100 ticks.",
    ),
    row(
      "lead-time",
      "Délai moyen",
      formatTicks(kpis.averageLeadTime),
      "Temps moyen de traversée, du lancement à la livraison.",
    ),
    row(
      "wip",
      "En-cours (WIP)",
      formatCount(kpis.wip, "voiture", "voitures"),
      "Voitures lancées et pas encore livrées.",
    ),
    row(
      "first-pass-yield",
      "Rendement premier passage",
      formatPercent(kpis.firstPassYield),
      "Part des voitures livrées bonnes du premier coup, sans retouche.",
    ),
    row(
      "escaped-defects",
      "Défauts livrés au client",
      formatInteger(kpis.escapedDefects),
      "Défauts passés au travers du contrôle final.",
      kpis.escapedDefects > 0,
    ),
    row(
      "andons",
      "Andons tirés",
      formatInteger(kpis.andonPulls),
      "Arrêts Jidoka : chaque défaut est corrigé là où il naît.",
    ),
    row(
      "reworks",
      "Retouches",
      formatInteger(kpis.reworks),
      "Défauts interceptés puis corrigés au contrôle final.",
    ),
    row(
      "changeovers",
      "Changements de série",
      formatInteger(kpis.changeovers),
      "Changements de modèle sur un poste : chacun coûte le temps SMED.",
    ),
    row(
      "takt-adherence",
      "Respect du takt",
      formatPercent(kpis.taktAdherence),
      "Livraisons rapportées à la demande client cumulée.",
    ),
    row(
      "bottleneck",
      "Goulot",
      bottleneck,
      "Poste le plus chargé : il impose son rythme à la ligne.",
    ),
  ];
}

function renderKpi(kpi: KpiRow): HTMLDivElement {
  const value = kpi.alert ? [icon("⚠"), kpi.value] : [kpi.value];
  return h(
    "div",
    { class: "kpi", "data-kpi": kpi.id, "data-alert": kpi.alert },
    h("dt", { class: "kpi-label" }, kpi.label),
    h("dd", { class: "kpi-value" }, ...value),
    h("dd", { class: "kpi-hint" }, kpi.hint),
  );
}

/** Crée le tableau des indicateurs ; `update` le recalcule à partir d'un état. */
export function createKpiBoard(): View<SimState> {
  const list = h("dl", { class: "kpi-board" });
  return {
    element: list,
    update: (state) => list.replaceChildren(...formatKpis(computeKpis(state)).map(renderKpi)),
  };
}
