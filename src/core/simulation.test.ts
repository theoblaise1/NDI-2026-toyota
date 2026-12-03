import { describe, expect, it } from "vitest";
import { buildSequence } from "./heijunka";
import {
  DEFAULT_LINE_CONFIG,
  type LineConfig,
  type ModelId,
  type StationConfig,
  type StationId,
} from "./model";
import {
  createSimulation,
  EVENT_LOG_LIMIT,
  getStationStatus,
  isFinished,
  runFor,
  type SimEvent,
  type SimState,
  type StationState,
  type StationStatus,
  step,
} from "./simulation";

const MIXED_DEMAND = { city: 24, suv: 12, hybrid: 12 };

function station(id: StationId, cycleTime: number, defectRate = 0): StationConfig {
  return { id, cycleTime: { city: cycleTime, suv: cycleTime, hybrid: cycleTime }, defectRate };
}

function simulate(
  stations: readonly StationConfig[],
  orders: readonly ModelId[],
  overrides: Partial<LineConfig> = {},
): SimState {
  return createSimulation({ ...DEFAULT_LINE_CONFIG, stations, ...overrides }, orders);
}

function defaultLine(overrides: Partial<LineConfig>, orders: readonly ModelId[]): SimState {
  return createSimulation({ ...DEFAULT_LINE_CONFIG, ...overrides }, orders);
}

function repeat(model: ModelId, count: number): ModelId[] {
  return Array.from({ length: count }, () => model);
}

function runToEnd(state: SimState): SimState {
  return runFor(state, 100_000);
}

function eventsOf<T extends SimEvent["type"]>(
  state: SimState,
  type: T,
): Extract<SimEvent, { type: T }>[] {
  return state.events.filter(
    (event): event is Extract<SimEvent, { type: T }> => event.type === type,
  );
}

function stationAt(state: SimState, index: number): StationState {
  const found = state.stations[index];
  if (found === undefined) {
    throw new Error(`Poste ${index} absent de la ligne`);
  }
  return found;
}

/** Statuts successifs d'un poste, tick après tick, jusqu'à la fin de la simulation. */
function statusHistory(initial: SimState, index: number): StationStatus[] {
  const history: StationStatus[] = [];
  let state = initial;
  while (!isFinished(state)) {
    state = step(state);
    history.push(getStationStatus(stationAt(state, index)));
  }
  return history;
}

function deepFreeze<T>(value: T): T {
  if (typeof value === "object" && value !== null) {
    for (const child of Object.values(value)) {
      deepFreeze(child);
    }
    Object.freeze(value);
  }
  return value;
}

describe("createSimulation", () => {
  it("démarre à l'arrêt avec des postes libres et des stocks vides", () => {
    const state = defaultLine({}, ["city"]);

    expect(state.tick).toBe(0);
    expect(state.stations.map((current) => getStationStatus(current))).toEqual([
      "idle",
      "idle",
      "idle",
      "idle",
      "idle",
    ]);
    expect(state.buffers).toEqual([[], [], [], []]);
    expect(state.events).toEqual([]);
    expect(state.stats.released).toBe(0);
    expect(isFinished(state)).toBe(false);
  });

  it("copie la liste d'ordres pour ignorer les modifications de l'appelant", () => {
    const orders: ModelId[] = ["city", "suv"];
    const state = defaultLine({}, orders);
    orders.push("hybrid");

    expect(state.orders).toEqual(["city", "suv"]);
  });

  it("refuse une configuration invalide avec les messages de validation", () => {
    expect(() => defaultLine({ taktTime: 0 }, [])).toThrow(RangeError);
    expect(() => defaultLine({ taktTime: 0 }, [])).toThrow(
      "Le takt doit être un entier supérieur ou égal à 1.",
    );
  });

  it("considère une simulation sans ordre comme terminée", () => {
    const state = defaultLine({}, []);

    expect(isFinished(state)).toBe(true);
    expect(step(state)).toBe(state);
  });
});

describe("step", () => {
  it("fait traverser une voiture en la somme des temps de cycle", () => {
    const line = [station("stamping", 2), station("painting", 3), station("inspection", 1)];
    const done = runToEnd(simulate(line, ["suv"]));
    const [completed] = eventsOf(done, "completed");

    expect(done.tick).toBe(6);
    expect(completed).toMatchObject({ tick: 6, leadTime: 6, car: { id: 1, releasedAt: 0 } });
  });

  it("transfère une voiture dès la fin de son cycle, sans tick perdu", () => {
    const line = [station("stamping", 1), station("welding", 1)];
    const afterOne = step(simulate(line, ["city", "city"]));

    expect(afterOne.buffers).toEqual([[expect.objectContaining({ id: 1 })]]);
    expect(runToEnd(afterOne).tick).toBe(3);
  });

  it("livre au rythme du poste le plus lent", () => {
    const done = runToEnd(simulate([station("painting", 2)], repeat("city", 3)));

    expect(eventsOf(done, "completed").map((event) => event.tick)).toEqual([2, 4, 6]);
  });

  it("renvoie le même état une fois la simulation terminée", () => {
    const done = runToEnd(simulate([station("painting", 1)], ["city"]));

    expect(isFinished(done)).toBe(true);
    expect(step(done)).toBe(done);
  });

  it("ne modifie jamais l'état reçu", () => {
    const midRun = deepFreeze(runFor(defaultLine({}, buildSequence(MIXED_DEMAND, "leveled")), 60));
    const snapshot = JSON.stringify(midRun);
    const next = step(midRun);

    expect(JSON.stringify(midRun)).toBe(snapshot);
    expect(next).not.toBe(midRun);
    expect(next.tick).toBe(61);
  });
});

describe("déterminisme", () => {
  const orders = buildSequence(MIXED_DEMAND, "leveled");

  it("rejoue exactement la même partie avec la même graine", () => {
    expect(runFor(defaultLine({}, orders), 200)).toEqual(runFor(defaultLine({}, orders), 200));
  });

  it("change le déroulé quand la graine change", () => {
    const first = runFor(defaultLine({ seed: 1 }, orders), 200);
    const second = runFor(defaultLine({ seed: 2 }, orders), 200);

    expect(first.rngState).not.toBe(second.rngState);
    expect(first.events).not.toEqual(second.events);
  });
});

describe("flux poussé et flux tiré", () => {
  const orders = buildSequence(MIXED_DEMAND, "batch");
  const fastThenSlow = [station("stamping", 1), station("painting", 3)];

  it("plafonne chaque stock à la limite d'en-cours en flux tiré", () => {
    let state = defaultLine({ flow: "pull", wipLimit: 2 }, orders);
    let largest = 0;
    while (!isFinished(state)) {
      state = step(state);
      largest = Math.max(largest, ...state.buffers.map((buffer) => buffer.length));
    }

    expect(largest).toBe(2);
  });

  it("laisse l'en-cours gonfler devant le goulot en flux poussé", () => {
    const pushed = runFor(defaultLine({ flow: "push" }, orders), 150);
    const pulled = runFor(defaultLine({ flow: "pull" }, orders), 150);
    const wip = (state: SimState) => state.stats.released - state.stats.completed;

    expect(wip(pushed)).toBeGreaterThan(wip(pulled) + 5);
    expect(Math.max(...pushed.buffers.map((buffer) => buffer.length))).toBeGreaterThan(
      DEFAULT_LINE_CONFIG.wipLimit,
    );
  });

  it("bloque le poste amont tant que le stock aval est plein", () => {
    const pulled = runFor(
      simulate(fastThenSlow, repeat("city", 10), { flow: "pull", wipLimit: 1 }),
      6,
    );
    const stamping = stationAt(pulled, 0);

    expect(stamping.blockedTicks).toBe(2);
    expect(getStationStatus(stamping)).toBe("blocked");
    expect(pulled.buffers[0]).toHaveLength(1);
    expect(pulled.stats.released).toBe(4);
  });

  it("ne bloque jamais en flux poussé : le premier poste lance à chaque tick libre", () => {
    const pushed = runFor(simulate(fastThenSlow, repeat("city", 10), { flow: "push" }), 6);

    expect(stationAt(pushed, 0).blockedTicks).toBe(0);
    expect(pushed.buffers[0]).toHaveLength(4);
    expect(pushed.stats.released).toBe(6);
  });
});

describe("changements de série", () => {
  it("ajoute le temps de changement quand le modèle change", () => {
    const orders: ModelId[] = ["city", "suv", "suv", "city"];
    const done = runToEnd(simulate([station("painting", 2)], orders, { changeoverTime: 3 }));

    expect(done.tick).toBe(14);
    expect(done.stats.changeovers).toBe(2);
    expect(eventsOf(done, "changeover")).toEqual([
      { type: "changeover", tick: 3, station: "painting", from: "city", to: "suv" },
      { type: "changeover", tick: 10, station: "painting", from: "suv", to: "city" },
    ]);
  });

  it("n'en compte aucun pour une série d'un seul modèle", () => {
    const done = runToEnd(simulate([station("painting", 2)], repeat("hybrid", 3)));

    expect(done.stats.changeovers).toBe(0);
    expect(done.tick).toBe(6);
  });

  it("en subit davantage avec un lancement lissé qu'avec un lancement par lots", () => {
    const batch = runToEnd(defaultLine({}, buildSequence(MIXED_DEMAND, "batch")));
    const leveled = runToEnd(defaultLine({}, buildSequence(MIXED_DEMAND, "leveled")));

    expect(batch.stats.changeovers).toBe(10);
    expect(leveled.stats.changeovers).toBeGreaterThan(batch.stats.changeovers);
  });
});

describe("Jidoka et défauts", () => {
  const faultyStamping = station("stamping", 2, 1);
  const inspectedLine = [station("stamping", 1, 1), station("inspection", 1)];

  it("arrête le poste fautif (andon) puis laisse repartir la voiture saine", () => {
    const start = simulate([faultyStamping], ["city"], { jidoka: true, repairTime: 3 });
    const stopped = runFor(start, 2);
    const done = runToEnd(stopped);

    expect(stationAt(stopped, 0).job).toMatchObject({ phase: "andon", duration: 3, remaining: 3 });
    expect(eventsOf(stopped, "andon")).toMatchObject([{ tick: 2, station: "stamping" }]);
    expect(statusHistory(start, 0)).toEqual(["working", "andon", "andon", "andon", "idle"]);
    expect(done.tick).toBe(5);
    expect(stationAt(done, 0)).toMatchObject({ busyTicks: 2, andonTicks: 3 });
    expect(done.stats).toMatchObject({ andons: 1, escaped: 0, firstPass: 1 });
  });

  it("enchaîne sans arrêt quand le temps de réparation est nul", () => {
    const done = runToEnd(simulate([faultyStamping], ["city"], { jidoka: true, repairTime: 0 }));

    expect(done.tick).toBe(2);
    expect(done.stats.andons).toBe(1);
    expect(stationAt(done, 0).andonTicks).toBe(0);
  });

  it("sans Jidoka, livre au client les défauts que le contrôle laisse passer", () => {
    const done = runToEnd(simulate(inspectedLine, repeat("suv", 3), { inspectionCatchRate: 0 }));
    const escaped = eventsOf(done, "defect-escaped");

    expect(done.stats).toMatchObject({ escaped: 3, firstPass: 0, reworks: 0 });
    expect(escaped).toHaveLength(3);
    expect(escaped[0]?.car).toMatchObject({ hasDefect: true, defectOrigin: "stamping" });
  });

  it("retouche au contrôle les défauts interceptés", () => {
    const start = simulate(inspectedLine, repeat("city", 2), {
      inspectionCatchRate: 1,
      reworkTime: 4,
    });
    const done = runToEnd(start);

    expect(done.stats).toMatchObject({ reworks: 2, escaped: 0, firstPass: 0, completed: 2 });
    expect(eventsOf(done, "rework")[0]?.car).toMatchObject({ hasDefect: true });
    expect(eventsOf(done, "completed")[0]?.car).toMatchObject({
      hasDefect: false,
      reworked: true,
      defectOrigin: "stamping",
    });
    expect(stationAt(done, 1).busyTicks).toBe(10);
    expect(statusHistory(start, 1)).toContain("rework");
  });

  it("enchaîne sans retouche visible quand le temps de retouche est nul", () => {
    const done = runToEnd(
      simulate(inspectedLine, ["city"], { inspectionCatchRate: 1, reworkTime: 0 }),
    );

    expect(done.tick).toBe(2);
    expect(done.stats.reworks).toBe(1);
  });

  it("conserve l'origine du premier défaut quand plusieurs postes en ajoutent", () => {
    const line = [station("stamping", 1, 1), station("welding", 1, 1)];
    const done = runToEnd(simulate(line, ["city"]));

    expect(eventsOf(done, "defect-escaped")[0]?.car.defectOrigin).toBe("stamping");
  });

  it("ne crée jamais de défaut au poste de contrôle", () => {
    const done = runToEnd(simulate([station("inspection", 1, 1)], repeat("city", 5)));

    expect(done.stats).toMatchObject({ escaped: 0, firstPass: 5 });
  });

  it("supprime les défauts livrés sur la ligne par défaut", () => {
    const orders = buildSequence(MIXED_DEMAND, "leveled");
    const withoutJidoka = runToEnd(defaultLine({ jidoka: false }, orders));
    const withJidoka = runToEnd(defaultLine({ jidoka: true }, orders));

    expect(withoutJidoka.stats.escaped).toBeGreaterThan(0);
    expect(withJidoka.stats.escaped).toBe(0);
    expect(withJidoka.stats.andons).toBeGreaterThan(0);
    expect(withJidoka.stats.reworks).toBe(0);
  });
});

describe("journal d'événements", () => {
  it(`ne conserve que les ${EVENT_LOG_LIMIT} événements les plus récents`, () => {
    const done = runToEnd(simulate([station("assembly", 1)], repeat("city", 250)));
    const completed = eventsOf(done, "completed");

    expect(done.events).toHaveLength(EVENT_LOG_LIMIT);
    expect(completed[0]?.car.id).toBe(51);
    expect(completed.at(-1)?.car.id).toBe(250);
  });
});

describe("runFor", () => {
  const initial = simulate([station("painting", 2)], repeat("city", 5));

  it("avance du nombre de ticks demandé", () => {
    expect(runFor(initial, 3).tick).toBe(3);
  });

  it("s'arrête dès que la simulation est terminée", () => {
    expect(runFor(initial, 1000).tick).toBe(10);
  });

  it.each([0, -3])("ne fait rien pour une durée de %i tick", (ticks) => {
    expect(runFor(initial, ticks)).toBe(initial);
  });
});
