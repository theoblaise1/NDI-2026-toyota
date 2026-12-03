/**
 * Journal des événements : les derniers événements de la simulation en français, dans
 * une région live polie. Seuls les nouveaux événements sont ajoutés au DOM, afin que
 * les lecteurs d'écran n'annoncent que les nouveautés.
 */
import { MODEL_LABELS, STATION_LABELS } from "../core/model";
import type { Car, SimEvent, SimState } from "../core/simulation";
import { clear, h, icon, type View } from "./dom";
import { formatCount, formatInteger } from "./format";

/** Nombre d'événements affichés. */
export const EVENT_LOG_SIZE = 8;

/** Importance visuelle d'un événement. */
export type EventTone = "alert" | "warning" | "info" | "success";

interface EventStyle {
  readonly tone: EventTone;
  readonly icon: string;
}

/** Ton et glyphe par type : l'andon et le défaut livré ressortent, sans dépendre de la couleur. */
const EVENT_STYLES: Readonly<Record<SimEvent["type"], EventStyle>> = {
  andon: { tone: "warning", icon: "⚠" },
  rework: { tone: "info", icon: "✎" },
  "defect-escaped": { tone: "alert", icon: "✖" },
  completed: { tone: "success", icon: "✔" },
  changeover: { tone: "info", icon: "⇄" },
};

function describeCar(car: Car): string {
  return `voiture n°\u00a0${formatInteger(car.id)} (${MODEL_LABELS[car.model]})`;
}

function describeOrigin(car: Car): string {
  return car.defectOrigin === undefined
    ? ""
    : `, défaut venu de ${STATION_LABELS[car.defectOrigin]}`;
}

function describeOccurrence(event: SimEvent): string {
  switch (event.type) {
    case "andon":
      return `Andon tiré à ${STATION_LABELS[event.station]} : défaut corrigé à la source`;
    case "rework":
      return `Retouche au poste ${STATION_LABELS[event.station]} : ${describeCar(event.car)}${describeOrigin(event.car)}`;
    case "defect-escaped":
      return `Défaut livré au client : ${describeCar(event.car)}${describeOrigin(event.car)}`;
    case "completed":
      return `Livraison : ${describeCar(event.car)} en ${formatCount(event.leadTime, "tick", "ticks")}`;
    case "changeover":
      return `Changement de série à ${STATION_LABELS[event.station]} : de ${MODEL_LABELS[event.from]} à ${MODEL_LABELS[event.to]}`;
  }
}

/** Phrase française décrivant un événement : « Tick 42 — Andon tiré à Peinture : … ». */
export function describeEvent(event: SimEvent): string {
  return `Tick ${formatInteger(event.tick)} — ${describeOccurrence(event)}`;
}

/** Ton d'un événement : `alert` pour un défaut livré, `warning` pour un andon. */
export function eventTone(event: SimEvent): EventTone {
  return EVENT_STYLES[event.type].tone;
}

/** Événements à ajouter au journal, et s'il faut d'abord le vider. */
export interface FreshEvents {
  readonly reset: boolean;
  readonly events: readonly SimEvent[];
}

/**
 * Sépare les événements déjà affichés des nouveaux, en retrouvant le dernier événement
 * affiché dans le journal (les états immuables partagent les mêmes objets événements).
 * S'il est introuvable (nouvelle simulation, réinitialisation), tout est à réafficher.
 */
export function selectFreshEvents(
  events: readonly SimEvent[],
  lastShown: SimEvent | undefined,
): FreshEvents {
  const index = lastShown === undefined ? -1 : events.lastIndexOf(lastShown);
  return index === -1 ? { reset: true, events } : { reset: false, events: events.slice(index + 1) };
}

function renderEvent(event: SimEvent): HTMLLIElement {
  const style = EVENT_STYLES[event.type];
  return h(
    "li",
    { class: "event", "data-tone": style.tone },
    icon(style.icon),
    describeEvent(event),
  );
}

/** Crée le journal ; `update` y ajoute les nouveaux événements, du plus récent au plus ancien. */
export function createEventLog(): View<SimState> {
  const list = h("ol", { class: "event-list" });
  const empty = h(
    "p",
    { class: "event-empty" },
    "Aucun événement pour l'instant : lancez la production.",
  );
  let lastShown: SimEvent | undefined;
  return {
    element: h(
      "div",
      { class: "event-log" },
      empty,
      h("div", { role: "log", "aria-live": "polite" }, list),
    ),
    update(state) {
      const fresh = selectFreshEvents(state.events, lastShown);
      if (fresh.reset) {
        clear(list);
      }
      for (const event of fresh.events.slice(-EVENT_LOG_SIZE)) {
        list.prepend(renderEvent(event));
      }
      for (const stale of [...list.children].slice(EVENT_LOG_SIZE)) {
        stale.remove();
      }
      lastShown = state.events.at(-1);
      empty.hidden = list.children.length > 0;
    },
  };
}
