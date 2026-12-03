/**
 * Vue de la ligne : les postes dans l'ordre, chacun avec son statut (texte, glyphe et
 * couleur), l'avancement de la phase en cours et la voiture présente ; entre deux postes,
 * le stock représenté par des emplacements kanban.
 */
import {
  type LineConfig,
  MODEL_IDS,
  MODEL_LABELS,
  type ModelId,
  STATION_LABELS,
} from "../core/model";
import {
  type Car,
  getStationStatus,
  type Job,
  type SimState,
  type StationState,
  type StationStatus,
} from "../core/simulation";
import { h, icon, type View, visuallyHidden } from "./dom";
import { formatCount, formatInteger, formatPercent } from "./format";

interface StatusStyle {
  readonly label: string;
  readonly icon: string;
}

/** Libellé et glyphe de chaque statut : la couleur n'est jamais le seul indice. */
const STATUS_STYLES: Readonly<Record<StationStatus, StatusStyle>> = {
  idle: { label: "En attente", icon: "○" },
  working: { label: "En production", icon: "▶" },
  rework: { label: "Retouche", icon: "✎" },
  andon: { label: "Andon : arrêt qualité", icon: "⚠" },
  blocked: { label: "Bloqué : pas de carte kanban libre", icon: "■" },
};

/** Nombre maximal d'emplacements dessinés par stock (le texte donne toujours le total). */
const MAX_VISIBLE_SLOTS = 10;

/** Ce qu'affiche un poste. */
export interface StationView {
  readonly label: string;
  readonly status: StationStatus;
  readonly statusLabel: string;
  readonly icon: string;
  /** Avancement de la phase en cours, en pourcentage entier de 0 à 100. */
  readonly progress: number;
  /** Voiture présente sur le poste, ou mention de son absence. */
  readonly car: string;
}

/** Emplacement kanban : vide, ou occupé par une voiture d'un modèle donné. */
export interface SlotView {
  readonly model: ModelId | null;
  readonly defect: boolean;
}

/** Ce qu'affiche un stock inter-postes. */
export interface BufferView {
  readonly text: string;
  readonly slots: readonly SlotView[];
}

const EMPTY_SLOT: SlotView = { model: null, defect: false };

function modelInitial(model: ModelId): string {
  return MODEL_LABELS[model].charAt(0);
}

function jobProgress(job: Job | null): number {
  if (job === null) {
    return 0;
  }
  return job.duration === 0 ? 100 : Math.round((1 - job.remaining / job.duration) * 100);
}

function describeJobCar({ job }: StationState): string {
  if (job === null) {
    return "Aucune voiture";
  }
  const { car } = job;
  const text = `Voiture n°\u00a0${formatInteger(car.id)} · ${MODEL_LABELS[car.model]}`;
  return car.hasDefect ? `${text} · défaut caché` : text;
}

/** Description textuelle d'un poste, indépendante du DOM. */
export function describeStation(station: StationState): StationView {
  const status = getStationStatus(station);
  const style = STATUS_STYLES[status];
  return {
    label: STATION_LABELS[station.config.id],
    status,
    statusLabel: style.label,
    icon: style.icon,
    progress: jobProgress(station.job),
    car: describeJobCar(station),
  };
}

function stockText(count: number, capacity: number | null): string {
  if (capacity === null) {
    return formatCount(count, "voiture", "voitures");
  }
  return `${formatInteger(count)} / ${formatCount(capacity, "carte kanban", "cartes kanban")}`;
}

/**
 * Description d'un stock inter-postes. En flux tiré, sa capacité est la limite
 * d'en-cours (une carte kanban par emplacement) ; en flux poussé, il est illimité.
 */
export function describeBuffer(cars: readonly Car[], config: LineConfig): BufferView {
  const capacity = config.flow === "pull" ? config.wipLimit : null;
  const defects = cars.filter((car) => car.hasDefect).length;
  const stock = stockText(cars.length, capacity);
  const slotCount = Math.min(capacity ?? cars.length, MAX_VISIBLE_SLOTS);
  return {
    text:
      defects === 0
        ? stock
        : `${stock}, dont ${formatCount(defects, "défectueuse", "défectueuses")}`,
    slots: Array.from({ length: slotCount }, (_, index) => {
      const car = cars[index];
      return car === undefined ? EMPTY_SLOT : { model: car.model, defect: car.hasDefect };
    }),
  };
}

function renderStation(view: StationView): HTMLLIElement {
  return h(
    "li",
    { class: "station", "data-status": view.status },
    h("h3", { class: "station-name" }, view.label),
    h("p", { class: "station-status" }, icon(view.icon), view.statusLabel),
    h(
      "progress",
      {
        class: "station-progress",
        max: 100,
        value: view.progress,
        "aria-label": `Avancement du poste ${view.label}`,
      },
      formatPercent(view.progress / 100),
    ),
    h("p", { class: "station-car" }, view.car),
  );
}

function renderSlot(slot: SlotView): HTMLSpanElement {
  const content = slot.model === null ? "" : modelInitial(slot.model);
  return h(
    "span",
    { class: "slot", "data-model": slot.model ?? "empty", "data-defect": slot.defect },
    content,
  );
}

function renderBuffer(view: BufferView, upstream: string): HTMLLIElement {
  return h(
    "li",
    { class: "buffer" },
    h(
      "p",
      { class: "buffer-text" },
      "Stock",
      visuallyHidden(` après ${upstream}`),
      ` : ${view.text}`,
    ),
    h("div", { class: "kanban", "aria-hidden": "true" }, ...view.slots.map(renderSlot)),
  );
}

function renderLine(state: SimState): HTMLLIElement[] {
  return state.stations.flatMap((station, index) => {
    const view = describeStation(station);
    const buffer = state.buffers[index];
    const stationItem = renderStation(view);
    return buffer === undefined
      ? [stationItem]
      : [stationItem, renderBuffer(describeBuffer(buffer, state.config), view.label)];
  });
}

function renderLegend(): HTMLParagraphElement {
  const entries = MODEL_IDS.map((model) => `${modelInitial(model)} = ${MODEL_LABELS[model]}`);
  return h(
    "p",
    { class: "line-legend" },
    `Emplacements de stock : ${entries.join(", ")}, case barrée = voiture défectueuse.`,
  );
}

/** Crée la vue de la ligne ; `update` la redessine à partir d'un état de simulation. */
export function createLineView(): View<SimState> {
  const list = h("ol", { class: "line" });
  return {
    element: h("div", { class: "line-view" }, list, renderLegend()),
    update: (state) => list.replaceChildren(...renderLine(state)),
  };
}
