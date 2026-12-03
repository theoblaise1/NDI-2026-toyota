/**
 * Indicateurs de performance calculés à partir d'un état de simulation.
 * Toutes les divisions sont protégées : un dénominateur nul donne une valeur
 * conventionnelle documentée plutôt que NaN ou Infinity.
 */
import type { StationId } from "./model";
import type { SimState, StationState } from "./simulation";

/** Indicateurs d'un poste. */
export interface StationKpi {
  readonly id: StationId;
  /** Taux d'occupation productive : ticks de production / ticks écoulés (0 au départ). */
  readonly utilization: number;
  readonly busyTicks: number;
  readonly blockedTicks: number;
  readonly andonTicks: number;
  /** Ticks passés sans voiture (poste en attente d'approvisionnement). */
  readonly idleTicks: number;
}

/** Indicateurs de la ligne. */
export interface Kpis {
  readonly elapsedTicks: number;
  readonly completed: number;
  /** Voitures livrées par tranche de 100 ticks (0 au départ). */
  readonly throughputPer100Ticks: number;
  /** Temps de traversée moyen des voitures livrées (0 si aucune livraison). */
  readonly averageLeadTime: number;
  /** En-cours : voitures lancées et pas encore livrées. */
  readonly wip: number;
  /**
   * Rendement du premier coup : part des voitures livrées sans défaut et sans retouche.
   * Une voiture corrigée à la source par le Jidoka compte comme bonne du premier coup,
   * puisque le défaut n'a jamais quitté le poste qui l'a produit.
   * Convention : 1 tant qu'aucune voiture n'est livrée (aucun défaut constaté).
   */
  readonly firstPassYield: number;
  readonly escapedDefects: number;
  readonly andonPulls: number;
  readonly reworks: number;
  readonly changeovers: number;
  readonly stations: readonly StationKpi[];
  /** Poste au plus fort taux d'occupation (le plus en amont en cas d'égalité), null au départ. */
  readonly bottleneck: StationId | null;
  /** Demande client cumulée : une voiture par takt, plafonnée au nombre d'ordres. */
  readonly demand: number;
  /**
   * Livraisons / demande. Inférieur à 1 : la ligne est en retard sur le takt ;
   * supérieur à 1 : elle surproduit. Convention : 1 tant que la demande est nulle.
   */
  readonly taktAdherence: number;
}

function safeRatio(numerator: number, denominator: number, fallback: number): number {
  return denominator > 0 ? numerator / denominator : fallback;
}

function toStationKpi(station: StationState, elapsed: number): StationKpi {
  const { busyTicks, blockedTicks, andonTicks } = station;
  return {
    id: station.config.id,
    utilization: safeRatio(busyTicks, elapsed, 0),
    busyTicks,
    blockedTicks,
    andonTicks,
    idleTicks: elapsed - busyTicks - blockedTicks - andonTicks,
  };
}

function findBottleneck(stations: readonly StationKpi[]): StationId | null {
  const busiest = stations.reduce<StationKpi | null>(
    (best, station) => (station.utilization > (best?.utilization ?? 0) ? station : best),
    null,
  );
  return busiest?.id ?? null;
}

/** Calcule les indicateurs de la ligne à l'instant de l'état fourni. */
export function computeKpis(state: SimState): Kpis {
  const { stats } = state;
  const elapsed = state.tick;
  const stations = state.stations.map((station) => toStationKpi(station, elapsed));
  const demand = Math.min(
    state.orders.length,
    Math.floor(safeRatio(elapsed, state.config.taktTime, 0)),
  );
  return {
    elapsedTicks: elapsed,
    completed: stats.completed,
    throughputPer100Ticks: safeRatio(stats.completed * 100, elapsed, 0),
    averageLeadTime: safeRatio(stats.totalLeadTime, stats.completed, 0),
    wip: stats.released - stats.completed,
    firstPassYield: safeRatio(stats.firstPass, stats.completed, 1),
    escapedDefects: stats.escaped,
    andonPulls: stats.andons,
    reworks: stats.reworks,
    changeovers: stats.changeovers,
    stations,
    bottleneck: findBottleneck(stations),
    demand,
    taktAdherence: safeRatio(stats.completed, demand, 1),
  };
}
