/**
 * Bilan Kaizen : le registre des productions terminées et la tendance de chaque
 * indicateur d'un essai au suivant. Le Kaizen ne se juge pas sur un résultat isolé mais
 * sur la trajectoire : chaque essai est comparé à celui qui le précède.
 */
import type { Kpis } from "./kpi";

/** Une production menée jusqu'à la dernière livraison. */
export interface RunRecord {
  /** Nom des réglages : l'étape du parcours, ou « Réglages libres ». */
  readonly label: string;
  /** Durée totale de la production, en ticks. */
  readonly ticks: number;
  readonly kpis: Kpis;
}

/** Sens dans lequel un indicateur s'améliore. */
export type Direction = "lower" | "higher";

/** Évolution d'un indicateur entre deux essais. */
export type Trend = "better" | "worse" | "same";

/** Indicateur suivi par le bilan. */
export interface RunMetric {
  readonly id: string;
  readonly label: string;
  readonly direction: Direction;
  read(run: RunRecord): number;
}

/** Nombre d'essais conservés : les plus anciens sortent du bilan. */
export const KAIZEN_LOG_LIMIT = 6;

/** Écart en dessous duquel deux valeurs sont tenues pour égales (arrondis d'affichage). */
const EPSILON = 1e-9;

/** Indicateurs du bilan, dans l'ordre des colonnes. */
export const RUN_METRICS: readonly RunMetric[] = [
  { id: "ticks", label: "Durée totale", direction: "lower", read: (run) => run.ticks },
  {
    id: "lead-time",
    label: "Délai moyen",
    direction: "lower",
    read: (run) => run.kpis.averageLeadTime,
  },
  {
    id: "first-pass-yield",
    label: "Rendement premier passage",
    direction: "higher",
    read: (run) => run.kpis.firstPassYield,
  },
  {
    id: "escaped-defects",
    label: "Défauts livrés",
    direction: "lower",
    read: (run) => run.kpis.escapedDefects,
  },
  { id: "reworks", label: "Retouches", direction: "lower", read: (run) => run.kpis.reworks },
];

/** Tendance d'un indicateur entre un essai et le suivant. */
export function trendOf(metric: RunMetric, before: RunRecord, after: RunRecord): Trend {
  const delta = metric.read(after) - metric.read(before);
  if (Math.abs(delta) < EPSILON) {
    return "same";
  }
  const improved = metric.direction === "lower" ? delta < 0 : delta > 0;
  return improved ? "better" : "worse";
}

/** Ajoute un essai au bilan, en ne gardant que les `limit` plus récents. */
export function appendRun(
  log: readonly RunRecord[],
  run: RunRecord,
  limit: number = KAIZEN_LOG_LIMIT,
): RunRecord[] {
  return [...log, run].slice(-limit);
}
