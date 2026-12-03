// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { DEFAULT_LINE_CONFIG, type StationConfig } from "../core/model";
import {
  type Car,
  createSimulation,
  type Job,
  type JobPhase,
  type SimState,
  type StationState,
} from "../core/simulation";
import { createLineView, describeBuffer, describeStation } from "./line-view";

function plain(text: string | null | undefined): string {
  return (text ?? "").replace(/\s/g, " ");
}

function paintingConfig(): StationConfig {
  const config = DEFAULT_LINE_CONFIG.stations.find((station) => station.id === "painting");
  if (config === undefined) {
    throw new Error("Poste Peinture absent de la configuration par défaut.");
  }
  return config;
}

function car(overrides: Partial<Car> = {}): Car {
  return { id: 7, model: "suv", releasedAt: 0, hasDefect: false, reworked: false, ...overrides };
}

function job(phase: JobPhase, duration: number, remaining: number, onBoard = car()): Job {
  return { car: onBoard, phase, duration, remaining };
}

function station(current: Job | null): StationState {
  return {
    config: paintingConfig(),
    job: current,
    lastModel: null,
    busyTicks: 0,
    blockedTicks: 0,
    andonTicks: 0,
  };
}

describe("describeStation", () => {
  it("décrit un poste libre", () => {
    expect(describeStation(station(null))).toEqual({
      label: "Peinture",
      status: "idle",
      statusLabel: "En attente",
      icon: "○",
      progress: 0,
      car: "Aucune voiture",
    });
  });

  it("décrit un poste en production avec son avancement et sa voiture", () => {
    const view = describeStation(station(job("working", 4, 1)));

    expect(view.status).toBe("working");
    expect(view.statusLabel).toBe("En production");
    expect(view.progress).toBe(75);
    expect(plain(view.car)).toBe("Voiture n° 7 · SUV urbain");
  });

  it.each([
    ["andon", "andon", "Andon : arrêt qualité", "⚠"],
    ["rework", "rework", "Retouche", "✎"],
  ] as const)("donne un libellé et un glyphe au statut %s", (phase, status, label, glyph) => {
    const view = describeStation(station(job(phase, 4, 4)));

    expect(view.status).toBe(status);
    expect(view.statusLabel).toBe(label);
    expect(view.icon).toBe(glyph);
    expect(view.progress).toBe(0);
  });

  it("décrit un poste bloqué, sa voiture terminée en main", () => {
    const view = describeStation(station(job("done", 0, 0)));

    expect(view.status).toBe("blocked");
    expect(view.statusLabel).toBe("Bloqué : pas de carte kanban libre");
    expect(view.progress).toBe(100);
  });

  it("signale un défaut caché sur la voiture en cours", () => {
    const view = describeStation(station(job("working", 6, 3, car({ hasDefect: true }))));

    expect(plain(view.car)).toBe("Voiture n° 7 · SUV urbain · défaut caché");
  });
});

describe("describeBuffer", () => {
  const push = DEFAULT_LINE_CONFIG;
  const pull = { ...DEFAULT_LINE_CONFIG, flow: "pull", wipLimit: 3 } as const;

  it("compte les voitures d'un stock illimité en flux poussé", () => {
    const view = describeBuffer([car({ model: "city" }), car()], push);

    expect(view.text).toBe("2 voitures");
    expect(view.slots).toEqual([
      { model: "city", defect: false },
      { model: "suv", defect: false },
    ]);
  });

  it("accorde un stock vide au singulier", () => {
    expect(describeBuffer([], push)).toEqual({ text: "0 voiture", slots: [] });
  });

  it("limite le nombre d'emplacements dessinés, le texte gardant le total", () => {
    const view = describeBuffer(
      Array.from({ length: 14 }, () => car()),
      push,
    );

    expect(view.text).toBe("14 voitures");
    expect(view.slots).toHaveLength(10);
  });

  it("dessine une carte kanban par emplacement en flux tiré", () => {
    const view = describeBuffer([car()], pull);

    expect(view.text).toBe("1 / 3 cartes kanban");
    expect(view.slots).toEqual([
      { model: "suv", defect: false },
      { model: null, defect: false },
      { model: null, defect: false },
    ]);
  });

  it("signale les voitures défectueuses du stock", () => {
    const defective = car({ hasDefect: true, defectOrigin: "welding" });

    expect(describeBuffer([defective, car()], push).text).toBe("2 voitures, dont 1 défectueuse");
    expect(describeBuffer([defective, defective], push).text).toBe(
      "2 voitures, dont 2 défectueuses",
    );
    expect(describeBuffer([defective], push).slots).toEqual([{ model: "suv", defect: true }]);
  });
});

function initialState(): SimState {
  return createSimulation(DEFAULT_LINE_CONFIG, ["city", "suv", "hybrid"]);
}

function render(state: SimState): HTMLElement {
  const view = createLineView();
  view.update(state);
  return view.element;
}

describe("createLineView", () => {
  it("alterne postes et stocks dans une liste ordonnée", () => {
    const element = render(initialState());
    const items = [...element.querySelectorAll("ol.line > li")].map((item) => item.className);

    expect(items).toEqual([
      "station",
      "buffer",
      "station",
      "buffer",
      "station",
      "buffer",
      "station",
      "buffer",
      "station",
    ]);
  });

  it("affiche pour chaque poste son nom, son statut en texte et son avancement", () => {
    const state = initialState();
    const element = render({
      ...state,
      stations: [station(job("andon", 4, 1)), ...state.stations.slice(1)],
    });
    const andon = element.querySelector(".station");
    const progress = andon?.querySelector("progress");

    expect(andon?.getAttribute("data-status")).toBe("andon");
    expect(andon?.querySelector("h3")?.textContent).toBe("Peinture");
    expect(andon?.querySelector(".station-status")?.textContent).toContain("Andon : arrêt qualité");
    expect(andon?.querySelector(".station-status .icon")?.getAttribute("aria-hidden")).toBe("true");
    expect(progress?.getAttribute("value")).toBe("75");
    expect(progress?.getAttribute("max")).toBe("100");
    expect(progress?.getAttribute("aria-label")).toBe("Avancement du poste Peinture");
    expect(plain(progress?.textContent)).toBe("75 %");
  });

  it("dessine les stocks en emplacements kanban décoratifs, le texte portant le sens", () => {
    const state = initialState();
    const defective = car({ model: "hybrid", hasDefect: true });
    const element = render({
      ...state,
      buffers: [[car({ model: "city" }), defective], [], [], []],
    });
    const buffer = element.querySelector(".buffer");
    const slots = [...(buffer?.querySelectorAll(".slot") ?? [])];

    expect(plain(buffer?.querySelector(".buffer-text")?.textContent)).toBe(
      "Stock après Emboutissage : 2 voitures, dont 1 défectueuse",
    );
    expect(buffer?.querySelector(".visually-hidden")?.textContent).toBe(" après Emboutissage");
    expect(buffer?.querySelector(".kanban")?.getAttribute("aria-hidden")).toBe("true");
    expect(slots.map((slot) => slot.textContent)).toEqual(["C", "H"]);
    expect(slots[1]?.hasAttribute("data-defect")).toBe(true);
  });

  it("marque les emplacements kanban libres en flux tiré", () => {
    const config = { ...DEFAULT_LINE_CONFIG, flow: "pull", wipLimit: 2 } as const;
    const element = render(createSimulation(config, ["city"]));
    const slots = [...(element.querySelector(".buffer")?.querySelectorAll(".slot") ?? [])];

    expect(slots.map((slot) => slot.getAttribute("data-model"))).toEqual(["empty", "empty"]);
  });

  it("explique les lettres des emplacements dans une légende", () => {
    const element = render(initialState());

    expect(element.querySelector(".line-legend")?.textContent).toBe(
      "Emplacements de stock : C = Citadine, S = SUV urbain, H = Hybride, case barrée = voiture défectueuse.",
    );
  });

  it("redessine la ligne à chaque mise à jour sans l'empiler", () => {
    const view = createLineView();
    view.update(initialState());
    view.update(initialState());

    expect(view.element.querySelectorAll(".station")).toHaveLength(5);
  });
});
