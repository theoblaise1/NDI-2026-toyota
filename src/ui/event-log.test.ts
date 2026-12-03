// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { DEFAULT_LINE_CONFIG } from "../core/model";
import { type Car, createSimulation, type SimEvent, type SimState } from "../core/simulation";
import {
  createEventLog,
  describeEvent,
  EVENT_LOG_SIZE,
  eventTone,
  selectFreshEvents,
} from "./event-log";

function plain(text: string | null | undefined): string {
  return (text ?? "").replace(/\s/g, " ");
}

function car(overrides: Partial<Car> = {}): Car {
  return { id: 3, model: "city", releasedAt: 0, hasDefect: false, reworked: false, ...overrides };
}

const defective = car({ id: 9, model: "suv", hasDefect: true, defectOrigin: "painting" });

function completed(tick: number): SimEvent {
  return { type: "completed", tick, car: car({ id: tick }), leadTime: 20 };
}

describe("describeEvent", () => {
  it.each<[SimEvent, string]>([
    [
      { type: "andon", tick: 42, station: "painting", car: car() },
      "Tick 42 — Andon tiré à Peinture : défaut corrigé à la source",
    ],
    [
      { type: "rework", tick: 57, station: "inspection", car: defective },
      "Tick 57 — Retouche au poste Contrôle : voiture n° 9 (SUV urbain), défaut venu de Peinture",
    ],
    [
      { type: "rework", tick: 58, station: "inspection", car: car() },
      "Tick 58 — Retouche au poste Contrôle : voiture n° 3 (Citadine)",
    ],
    [
      { type: "defect-escaped", tick: 60, car: defective },
      "Tick 60 — Défaut livré au client : voiture n° 9 (SUV urbain), défaut venu de Peinture",
    ],
    [
      { type: "completed", tick: 61, car: car(), leadTime: 34 },
      "Tick 61 — Livraison : voiture n° 3 (Citadine) en 34 ticks",
    ],
    [
      { type: "changeover", tick: 1250, station: "welding", from: "city", to: "hybrid" },
      "Tick 1 250 — Changement de série à Soudure : de Citadine à Hybride",
    ],
  ])("raconte l'événement en français (%#)", (event, expected) => {
    expect(plain(describeEvent(event))).toBe(expected);
  });
});

describe("eventTone", () => {
  it("fait ressortir le défaut livré et l'andon", () => {
    expect(eventTone({ type: "defect-escaped", tick: 1, car: defective })).toBe("alert");
    expect(eventTone({ type: "andon", tick: 1, station: "painting", car: car() })).toBe("warning");
    expect(eventTone(completed(1))).toBe("success");
  });
});

describe("selectFreshEvents", () => {
  const events = [completed(1), completed(2), completed(3)];

  it("réaffiche tout quand rien n'est encore affiché", () => {
    expect(selectFreshEvents(events, undefined)).toEqual({ reset: true, events });
  });

  it("ne garde que les événements postérieurs au dernier affiché", () => {
    expect(selectFreshEvents(events, events[0])).toEqual({
      reset: false,
      events: events.slice(1),
    });
  });

  it("réaffiche tout quand le dernier affiché a disparu (nouvelle simulation)", () => {
    expect(selectFreshEvents([], completed(9))).toEqual({ reset: true, events: [] });
  });
});

function withEvents(events: readonly SimEvent[]): SimState {
  return { ...createSimulation(DEFAULT_LINE_CONFIG, ["city"]), events };
}

/** Textes des événements affichés, sans leur glyphe décoratif. */
function texts(element: HTMLElement): string[] {
  return [...element.querySelectorAll(".event")].map((item) => plain(item.lastChild?.textContent));
}

describe("createEventLog", () => {
  it("annonce les nouveautés dans une région live polie", () => {
    const log = createEventLog();
    const region = log.element.querySelector('[role="log"]');

    expect(region?.getAttribute("aria-live")).toBe("polite");
    expect(region?.querySelector("ol")).not.toBeNull();
  });

  it("invite à lancer la production tant qu'aucun événement n'est survenu", () => {
    const log = createEventLog();
    log.update(withEvents([]));
    const empty = log.element.querySelector<HTMLElement>(".event-empty");

    expect(empty?.hidden).toBe(false);
    log.update(withEvents([completed(1)]));
    expect(empty?.hidden).toBe(true);
  });

  it("affiche les derniers événements, du plus récent au plus ancien", () => {
    const log = createEventLog();
    log.update(withEvents(Array.from({ length: 12 }, (_, index) => completed(index + 1))));
    const shown = texts(log.element);

    expect(shown).toHaveLength(EVENT_LOG_SIZE);
    expect(shown[0]).toBe("Tick 12 — Livraison : voiture n° 12 (Citadine) en 20 ticks");
    expect(shown.at(-1)).toBe("Tick 5 — Livraison : voiture n° 5 (Citadine) en 20 ticks");
  });

  it("ajoute seulement les nouveaux événements, sans recréer les anciens", () => {
    const log = createEventLog();
    const [one, two, three] = [completed(1), completed(2), completed(3)];
    log.update(withEvents([one, two]));
    const oldest = log.element.querySelector(".event:last-child");
    log.update(withEvents([one, two, three]));

    expect(texts(log.element)).toEqual(
      [three, two, one].map((event) => plain(describeEvent(event))),
    );
    expect(log.element.querySelector(".event:last-child")).toBe(oldest);
  });

  it("retire les événements les plus anciens au-delà de la taille du journal", () => {
    const log = createEventLog();
    const events = Array.from({ length: EVENT_LOG_SIZE }, (_, index) => completed(index + 1));
    log.update(withEvents(events));
    log.update(withEvents([...events, completed(9), completed(10)]));
    const shown = texts(log.element);

    expect(shown).toHaveLength(EVENT_LOG_SIZE);
    expect(shown[0]).toMatch(/^Tick 10 —/);
    expect(shown.at(-1)).toMatch(/^Tick 3 —/);
  });

  it("se vide quand la simulation repart de zéro", () => {
    const log = createEventLog();
    log.update(withEvents([completed(1)]));
    log.update(withEvents([]));

    expect(texts(log.element)).toEqual([]);
  });

  it("met en évidence andon et défaut livré par le ton et un glyphe", () => {
    const log = createEventLog();
    log.update(
      withEvents([
        { type: "andon", tick: 1, station: "painting", car: car() },
        { type: "defect-escaped", tick: 2, car: defective },
      ]),
    );
    const [escaped, andon] = [...log.element.querySelectorAll(".event")];

    expect(escaped?.getAttribute("data-tone")).toBe("alert");
    expect(escaped?.querySelector(".icon")?.textContent).toContain("✖");
    expect(andon?.getAttribute("data-tone")).toBe("warning");
    expect(andon?.querySelector(".icon")?.textContent).toContain("⚠");
  });
});
