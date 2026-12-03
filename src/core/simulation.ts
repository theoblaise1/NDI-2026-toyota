/**
 * Simulation à temps discret de la ligne, pure et immuable : `step` renvoie un nouvel
 * état et ne modifie jamais celui qu'il reçoit. L'état du générateur pseudo-aléatoire
 * fait partie de l'état, si bien qu'une configuration et une liste d'ordres donnent
 * toujours exactement le même déroulé.
 *
 * Horloge : `SimState.tick` compte les ticks écoulés. Un événement porte le numéro du
 * tick au cours duquel il survient (à partir de 1), c'est-à-dire l'horloge après le pas.
 * Une voiture lancée pendant ce même tick a pour `releasedAt` l'horloge avant le pas,
 * de sorte que le temps de traversée vaut `tick de sortie - releasedAt`.
 */
import {
  INSPECTION_STATION_ID,
  type LineConfig,
  type ModelId,
  type StationConfig,
  type StationId,
  validateLineConfig,
} from "./model";
import { createRng, type Rng } from "./rng";

/** Nombre maximal d'événements conservés dans le journal (les plus récents). */
export const EVENT_LOG_LIMIT = 200;

/** Voiture en cours de fabrication. */
export interface Car {
  /** Numéro de lancement, à partir de 1. */
  readonly id: number;
  readonly model: ModelId;
  /** Horloge au moment du lancement sur le premier poste. */
  readonly releasedAt: number;
  /** Vrai si la voiture porte actuellement un défaut non corrigé. */
  readonly hasDefect: boolean;
  /** Poste ayant introduit le premier défaut transmis en aval (conservé après retouche). */
  readonly defectOrigin?: StationId;
  /** Vrai si la voiture a été retouchée au contrôle. */
  readonly reworked: boolean;
}

/**
 * Phase du travail en cours sur un poste :
 * - `working` : usinage, changement de série compris ;
 * - `andon` : poste arrêté par le Jidoka le temps de corriger le défaut ;
 * - `rework` : retouche au contrôle d'un défaut intercepté ;
 * - `done` : voiture terminée que le stock aval ne peut pas accueillir (poste bloqué).
 */
export type JobPhase = "working" | "andon" | "rework" | "done";

/** Voiture présente sur un poste et avancement de la phase en cours. */
export interface Job {
  readonly car: Car;
  readonly phase: JobPhase;
  /** Durée totale de la phase en ticks (0 pour `done`). */
  readonly duration: number;
  /** Ticks restants dans la phase (0 pour `done`). */
  readonly remaining: number;
}

/** État d'un poste et compteurs cumulés depuis le début de la simulation. */
export interface StationState {
  readonly config: StationConfig;
  readonly job: Job | null;
  /** Dernier modèle lancé sur le poste, pour détecter les changements de série. */
  readonly lastModel: ModelId | null;
  /** Ticks passés à produire (usinage, changement de série, retouche). */
  readonly busyTicks: number;
  /** Ticks entiers passés bloqué, une voiture terminée en main faute de carte kanban. */
  readonly blockedTicks: number;
  /** Ticks passés à l'arrêt andon. */
  readonly andonTicks: number;
}

/** Statut affichable d'un poste. */
export type StationStatus = "idle" | "working" | "rework" | "andon" | "blocked";

/** Compteurs globaux de la simulation. */
export interface SimStats {
  readonly released: number;
  readonly completed: number;
  /** Somme des temps de traversée des voitures livrées. */
  readonly totalLeadTime: number;
  /** Voitures livrées sans défaut et sans retouche. */
  readonly firstPass: number;
  /** Voitures livrées au client avec un défaut. */
  readonly escaped: number;
  readonly reworks: number;
  readonly andons: number;
  readonly changeovers: number;
}

interface TimedEvent {
  /** Numéro du tick (à partir de 1) au cours duquel l'événement est survenu. */
  readonly tick: number;
}

/** Jidoka : un poste a produit un défaut et s'arrête pour le corriger. */
export interface AndonEvent extends TimedEvent {
  readonly type: "andon";
  readonly station: StationId;
  readonly car: Car;
}

/** Le contrôle a intercepté une voiture défectueuse et la retouche. */
export interface ReworkEvent extends TimedEvent {
  readonly type: "rework";
  readonly station: StationId;
  /** Voiture telle qu'interceptée, défaut et origine compris. */
  readonly car: Car;
}

/** Une voiture défectueuse a été livrée au client. */
export interface DefectEscapedEvent extends TimedEvent {
  readonly type: "defect-escaped";
  readonly car: Car;
}

/** Une voiture est sortie de la ligne. */
export interface CompletedEvent extends TimedEvent {
  readonly type: "completed";
  readonly car: Car;
  readonly leadTime: number;
}

/** Un poste change de modèle et subit le temps de changement de série. */
export interface ChangeoverEvent extends TimedEvent {
  readonly type: "changeover";
  readonly station: StationId;
  readonly from: ModelId;
  readonly to: ModelId;
}

export type SimEvent =
  | AndonEvent
  | ReworkEvent
  | DefectEscapedEvent
  | CompletedEvent
  | ChangeoverEvent;

/** État complet et immuable de la simulation. */
export interface SimState {
  readonly config: LineConfig;
  /** Ordres de fabrication, dans l'ordre de lancement. */
  readonly orders: readonly ModelId[];
  /** Ticks écoulés. */
  readonly tick: number;
  /** Postes, dans l'ordre de `config.stations`. */
  readonly stations: readonly StationState[];
  /** Stocks inter-postes : `buffers[i]` sépare le poste i du poste i + 1 (FIFO). */
  readonly buffers: readonly (readonly Car[])[];
  /** État du générateur pseudo-aléatoire. */
  readonly rngState: number;
  readonly stats: SimStats;
  /** Journal des derniers événements, du plus ancien au plus récent. */
  readonly events: readonly SimEvent[];
}

type Mutable<T> = { -readonly [K in keyof T]: T[K] };

/** Copie de travail d'un tick : elle seule est modifiée, jamais l'état reçu. */
interface TickDraft {
  readonly config: LineConfig;
  readonly orders: readonly ModelId[];
  /** Horloge au début du tick (date de lancement). */
  readonly startClock: number;
  /** Horloge à la fin du tick (horodatage des événements et des sorties). */
  readonly endClock: number;
  readonly rng: Rng;
  readonly buffers: Car[][];
  readonly events: SimEvent[];
  readonly stats: Mutable<SimStats>;
}

const EMPTY_STATS: SimStats = {
  released: 0,
  completed: 0,
  totalLeadTime: 0,
  firstPass: 0,
  escaped: 0,
  reworks: 0,
  andons: 0,
  changeovers: 0,
};

const STATUS_BY_PHASE: Readonly<Record<JobPhase, StationStatus>> = {
  working: "working",
  andon: "andon",
  rework: "rework",
  done: "blocked",
};

/**
 * Crée une simulation à l'arrêt.
 * @throws {RangeError} si la configuration est invalide (messages de `validateLineConfig`).
 */
export function createSimulation(config: LineConfig, orders: readonly ModelId[]): SimState {
  const errors = validateLineConfig(config);
  if (errors.length > 0) {
    throw new RangeError(errors.join(" "));
  }
  return {
    config,
    orders: [...orders],
    tick: 0,
    stations: config.stations.map((station) => ({
      config: station,
      job: null,
      lastModel: null,
      busyTicks: 0,
      blockedTicks: 0,
      andonTicks: 0,
    })),
    buffers: config.stations.slice(1).map(() => []),
    rngState: createRng(config.seed).state(),
    stats: EMPTY_STATS,
    events: [],
  };
}

/** Vrai quand tous les ordres ont été livrés. */
export function isFinished(state: SimState): boolean {
  return state.stats.completed >= state.orders.length;
}

/** Statut d'un poste : libre, en production, en retouche, à l'arrêt andon ou bloqué. */
export function getStationStatus(station: StationState): StationStatus {
  return station.job === null ? "idle" : STATUS_BY_PHASE[station.job.phase];
}

/**
 * Avance la simulation d'un tick et renvoie le nouvel état.
 * Une simulation terminée est renvoyée telle quelle : l'horloge s'arrête.
 */
export function step(state: SimState): SimState {
  if (isFinished(state)) {
    return state;
  }
  const draft: TickDraft = {
    config: state.config,
    orders: state.orders,
    startClock: state.tick,
    endClock: state.tick + 1,
    rng: createRng(state.rngState),
    buffers: state.buffers.map((buffer) => [...buffer]),
    events: [],
    stats: { ...state.stats },
  };
  // De l'aval vers l'amont : une place libérée en aval profite à l'amont dans le même tick.
  const stations = [...state.stations];
  for (const [index, station] of [...state.stations.entries()].toReversed()) {
    stations[index] = tickStation(station, index, draft);
  }
  return {
    ...state,
    tick: draft.endClock,
    stations,
    buffers: draft.buffers,
    rngState: draft.rng.state(),
    stats: draft.stats,
    events: appendEvents(state.events, draft.events),
  };
}

/** Avance la simulation de `ticks` ticks au plus ; s'arrête plus tôt si elle est terminée. */
export function runFor(state: SimState, ticks: number): SimState {
  let current = state;
  for (let elapsed = 0; elapsed < ticks && !isFinished(current); elapsed += 1) {
    current = step(current);
  }
  return current;
}

function appendEvents(log: readonly SimEvent[], fresh: readonly SimEvent[]): readonly SimEvent[] {
  if (fresh.length === 0) {
    return log;
  }
  return [...log, ...fresh].slice(-EVENT_LOG_LIMIT);
}

/**
 * Un tick sur un poste : remettre en aval la voiture terminée, sinon rester bloqué ;
 * charger une voiture si le poste est libre ; travailler ; transférer dès la fin.
 */
function tickStation(station: StationState, index: number, draft: TickDraft): StationState {
  const freed = releaseFinishedCar(station, index, draft);
  if (freed.job?.phase === "done") {
    return { ...freed, blockedTicks: freed.blockedTicks + 1 };
  }
  const loaded = freed.job === null ? loadNextCar(freed, index, draft) : freed;
  if (loaded.job === null) {
    return loaded;
  }
  return releaseFinishedCar(work(loaded, loaded.job, draft), index, draft);
}

function releaseFinishedCar(station: StationState, index: number, draft: TickDraft): StationState {
  const { job } = station;
  if (job?.phase === "done" && handOff(job.car, index, draft)) {
    return { ...station, job: null };
  }
  return station;
}

/**
 * Transfère une voiture terminée vers le stock aval, ou la livre au client depuis le
 * dernier poste (qui n'a pas de stock aval). En flux tiré, le transfert exige une carte
 * kanban libre : le stock aval doit compter moins de `wipLimit` voitures.
 */
function handOff(car: Car, index: number, draft: TickDraft): boolean {
  const downstream = draft.buffers[index];
  if (downstream === undefined) {
    deliver(car, draft);
    return true;
  }
  if (draft.config.flow === "pull" && downstream.length >= draft.config.wipLimit) {
    return false;
  }
  downstream.push(car);
  return true;
}

function deliver(car: Car, draft: TickDraft): void {
  const { stats } = draft;
  const leadTime = draft.endClock - car.releasedAt;
  stats.completed += 1;
  stats.totalLeadTime += leadTime;
  draft.events.push({ type: "completed", tick: draft.endClock, car, leadTime });
  if (car.hasDefect) {
    stats.escaped += 1;
    draft.events.push({ type: "defect-escaped", tick: draft.endClock, car });
  } else if (!car.reworked) {
    stats.firstPass += 1;
  }
}

/** Le premier poste n'a pas de stock amont (`buffers[-1]`) : il lance l'ordre suivant. */
function loadNextCar(station: StationState, index: number, draft: TickDraft): StationState {
  const upstream = draft.buffers[index - 1];
  const car = upstream === undefined ? releaseOrder(draft) : upstream.shift();
  return car === undefined ? station : startJob(station, car, draft);
}

function releaseOrder(draft: TickDraft): Car | undefined {
  const model = draft.orders[draft.stats.released];
  if (model === undefined) {
    return undefined;
  }
  draft.stats.released += 1;
  return {
    id: draft.stats.released,
    model,
    releasedAt: draft.startClock,
    hasDefect: false,
    reworked: false,
  };
}

function startJob(station: StationState, car: Car, draft: TickDraft): StationState {
  const duration = station.config.cycleTime[car.model] + changeoverDelay(station, car, draft);
  return {
    ...station,
    lastModel: car.model,
    job: { car, phase: "working", duration, remaining: duration },
  };
}

function changeoverDelay(station: StationState, car: Car, draft: TickDraft): number {
  const from = station.lastModel;
  if (from === null || from === car.model) {
    return 0;
  }
  draft.stats.changeovers += 1;
  draft.events.push({
    type: "changeover",
    tick: draft.endClock,
    station: station.config.id,
    from,
    to: car.model,
  });
  return draft.config.changeoverTime;
}

function work(station: StationState, job: Job, draft: TickDraft): StationState {
  const counted =
    job.phase === "andon"
      ? { ...station, andonTicks: station.andonTicks + 1 }
      : { ...station, busyTicks: station.busyTicks + 1 };
  const remaining = job.remaining - 1;
  const next = remaining > 0 ? { ...job, remaining } : endPhase(station.config, job, draft);
  return { ...counted, job: next };
}

/** Fin d'une phase : l'usinage passe par le contrôle qualité, l'andon et la retouche s'achèvent. */
function endPhase(config: StationConfig, job: Job, draft: TickDraft): Job {
  if (job.phase !== "working") {
    return doneJob(job.car);
  }
  return config.id === INSPECTION_STATION_ID
    ? inspect(config, job.car, draft)
    : checkQuality(config, job.car, draft);
}

/**
 * Tirage du défaut en sortie de poste. Avec Jidoka, le défaut est détecté à la source :
 * andon, arrêt de `repairTime` ticks, puis la voiture repart saine. Sans Jidoka, elle
 * part en aval avec son défaut.
 */
function checkQuality(config: StationConfig, car: Car, draft: TickDraft): Job {
  if (!draft.rng.chance(config.defectRate)) {
    return doneJob(car);
  }
  if (draft.config.jidoka) {
    draft.stats.andons += 1;
    draft.events.push({ type: "andon", tick: draft.endClock, station: config.id, car });
    return timedJob(car, "andon", draft.config.repairTime);
  }
  return doneJob({ ...car, hasDefect: true, defectOrigin: car.defectOrigin ?? config.id });
}

/** Contrôle final : un défaut intercepté est retouché, sinon il part chez le client. */
function inspect(config: StationConfig, car: Car, draft: TickDraft): Job {
  if (!car.hasDefect || !draft.rng.chance(draft.config.inspectionCatchRate)) {
    return doneJob(car);
  }
  draft.stats.reworks += 1;
  draft.events.push({ type: "rework", tick: draft.endClock, station: config.id, car });
  return timedJob({ ...car, hasDefect: false, reworked: true }, "rework", draft.config.reworkTime);
}

function timedJob(car: Car, phase: "andon" | "rework", duration: number): Job {
  return duration > 0 ? { car, phase, duration, remaining: duration } : doneJob(car);
}

function doneJob(car: Car): Job {
  return { car, phase: "done", duration: 0, remaining: 0 };
}
