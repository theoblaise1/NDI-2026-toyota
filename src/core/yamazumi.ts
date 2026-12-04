/**
 * Yamazumi : le tableau d'équilibrage des postes. Pour chaque poste, on empile le temps
 * de cycle moyen (pondéré par le mix des ordres) et le temps de changement de série
 * amorti par voiture, puis on compare la pile au takt. Une pile qui dépasse le takt
 * désigne un poste qui ne peut pas suivre la demande : c'est là qu'il faut faire Kaizen.
 */
import { countChangeovers } from "./heijunka";
import type { LineConfig, ModelId, StationConfig, StationId } from "./model";

/** Pile d'un poste dans le Yamazumi. Toutes les durées sont en ticks par voiture. */
export interface YamazumiBar {
  readonly id: StationId;
  /** Temps de cycle moyen, pondéré par le mix des ordres. */
  readonly cycleTime: number;
  /** Temps de changement de série amorti sur chaque voiture de la séquence. */
  readonly changeover: number;
  /** Hauteur de la pile : temps de cycle et changement de série amorti. */
  readonly total: number;
  /** Charge rapportée au takt : au-delà de 1, le poste ne tient pas la cadence. */
  readonly load: number;
  /** Vrai quand la pile dépasse le takt. */
  readonly overTakt: boolean;
}

/** Yamazumi complet de la ligne. */
export interface Yamazumi {
  readonly taktTime: number;
  /** Piles des postes, de l'amont vers l'aval. */
  readonly bars: readonly YamazumiBar[];
  /** Poste à la pile la plus haute (le plus en amont en cas d'égalité), null sans ordre. */
  readonly bottleneck: StationId | null;
  /**
   * Taux d'équilibrage : somme des piles rapportée à (nombre de postes × pile la plus haute).
   * 1 pour une ligne parfaitement équilibrée ; convention : 1 sans ordre.
   */
  readonly balance: number;
}

function averageCycleTime(station: StationConfig, orders: readonly ModelId[]): number {
  if (orders.length === 0) {
    return 0;
  }
  let sum = 0;
  for (const model of orders) {
    sum += station.cycleTime[model];
  }
  return sum / orders.length;
}

function toBar(
  station: StationConfig,
  orders: readonly ModelId[],
  changeover: number,
  taktTime: number,
): YamazumiBar {
  const cycleTime = averageCycleTime(station, orders);
  const total = cycleTime + changeover;
  return {
    id: station.id,
    cycleTime,
    changeover,
    total,
    load: total / taktTime,
    overTakt: total > taktTime,
  };
}

function findBottleneck(bars: readonly YamazumiBar[]): StationId | null {
  let best: YamazumiBar | null = null;
  for (const bar of bars) {
    if (bar.total > (best?.total ?? 0)) {
      best = bar;
    }
  }
  return best?.id ?? null;
}

function balanceRate(bars: readonly YamazumiBar[]): number {
  const highest = Math.max(0, ...bars.map((bar) => bar.total));
  if (highest === 0) {
    return 1;
  }
  const sum = bars.reduce((total, bar) => total + bar.total, 0);
  return sum / (bars.length * highest);
}

/**
 * Calcule le Yamazumi d'une ligne pour une séquence d'ordres. Chaque poste voit passer la
 * même séquence : il subit donc autant de changements de série qu'elle en contient.
 */
export function computeYamazumi(config: LineConfig, orders: readonly ModelId[]): Yamazumi {
  const changeover =
    orders.length === 0 ? 0 : (config.changeoverTime * countChangeovers(orders)) / orders.length;
  const bars = config.stations.map((station) =>
    toBar(station, orders, changeover, config.taktTime),
  );
  return {
    taktTime: config.taktTime,
    bars,
    bottleneck: findBottleneck(bars),
    balance: balanceRate(bars),
  };
}
