import { describe, expect, it } from "vitest";
import { buildSequence } from "./heijunka";
import { computeKpis } from "./kpi";
import {
  DEFAULT_LINE_CONFIG,
  type LineConfig,
  type ModelId,
  type StationConfig,
  type StationId,
} from "./model";
import { createSimulation, runFor, type SimState } from "./simulation";

function station(id: StationId, cycleTime: number, defectRate = 0): StationConfig {
  return { id, cycleTime: { city: cycleTime, suv: cycleTime, hybrid: cycleTime }, defectRate };
}

function cities(count: number): ModelId[] {
  return Array.from({ length: count }, () => "city");
}

function run(
  stations: readonly StationConfig[],
  orders: readonly ModelId[],
  ticks: number,
  overrides: Partial<LineConfig> = {},
): SimState {
  return runFor(
    createSimulation({ ...DEFAULT_LINE_CONFIG, stations, ...overrides }, orders),
    ticks,
  );
}

describe("computeKpis — valeurs neutres", () => {
  it("évite toute division par zéro avant le premier tick", () => {
    const kpis = computeKpis(createSimulation(DEFAULT_LINE_CONFIG, cities(3)));

    expect(kpis).toMatchObject({
      elapsedTicks: 0,
      completed: 0,
      throughputPer100Ticks: 0,
      averageLeadTime: 0,
      wip: 0,
      firstPassYield: 1,
      demand: 0,
      taktAdherence: 1,
      bottleneck: null,
    });
    expect(kpis.stations.every((current) => current.utilization === 0)).toBe(true);
    expect(kpis.stations.every((current) => current.idleTicks === 0)).toBe(true);
  });

  it("garde un rendement de 1 et un temps de traversée nul tant que rien n'est livré", () => {
    const kpis = computeKpis(run([station("painting", 5)], cities(1), 3));

    expect(kpis).toMatchObject({ completed: 0, firstPassYield: 1, averageLeadTime: 0, wip: 1 });
  });

  it("protège le calcul de la demande contre un takt nul", () => {
    const state = run([station("painting", 1)], cities(2), 2);
    const kpis = computeKpis({ ...state, config: { ...state.config, taktTime: 0 } });

    expect(kpis).toMatchObject({ demand: 0, taktAdherence: 1 });
  });
});

describe("computeKpis — production", () => {
  it("calcule débit, temps de traversée, occupation et respect du takt", () => {
    const kpis = computeKpis(run([station("painting", 2)], cities(3), 100, { taktTime: 2 }));

    expect(kpis).toMatchObject({
      elapsedTicks: 6,
      completed: 3,
      throughputPer100Ticks: 50,
      averageLeadTime: 2,
      wip: 0,
      firstPassYield: 1,
      bottleneck: "painting",
      demand: 3,
      taktAdherence: 1,
    });
    expect(kpis.stations).toEqual([
      {
        id: "painting",
        utilization: 1,
        busyTicks: 6,
        blockedTicks: 0,
        andonTicks: 0,
        idleTicks: 0,
      },
    ]);
  });

  it("mesure l'en-cours et l'attente d'un poste affamé", () => {
    const kpis = computeKpis(run([station("stamping", 1), station("painting", 3)], cities(10), 6));

    expect(kpis.wip).toBe(5);
    expect(kpis.stations[1]).toMatchObject({ busyTicks: 5, idleTicks: 1 });
  });

  it("reporte les ticks bloqués et les arrêts andon de chaque poste", () => {
    const line = [station("stamping", 1, 1), station("painting", 3)];
    const kpis = computeKpis(
      run(line, cities(10), 1000, { flow: "pull", wipLimit: 1, jidoka: true, repairTime: 1 }),
    );

    expect(kpis.stations[0]?.blockedTicks).toBeGreaterThan(0);
    expect(kpis.stations[0]?.andonTicks).toBe(10);
    expect(kpis).toMatchObject({ andonPulls: 10, escapedDefects: 0 });
  });

  it("signale le retard sur le takt", () => {
    const kpis = computeKpis(run([station("painting", 4)], cities(5), 8, { taktTime: 2 }));

    expect(kpis).toMatchObject({ completed: 2, demand: 4, taktAdherence: 0.5 });
  });

  it("plafonne la demande au nombre d'ordres et révèle la surproduction", () => {
    const capped = computeKpis(run([station("painting", 5)], cities(2), 100, { taktTime: 1 }));
    const ahead = computeKpis(run([station("painting", 1)], cities(4), 100, { taktTime: 3 }));

    expect(capped).toMatchObject({ demand: 2, taktAdherence: 1 });
    expect(ahead).toMatchObject({ demand: 1, taktAdherence: 4 });
  });
});

describe("computeKpis — qualité", () => {
  const faultyLine = [station("stamping", 1, 1), station("inspection", 1)];

  it("compte les défauts livrés au client", () => {
    const kpis = computeKpis(run(faultyLine, cities(4), 100, { inspectionCatchRate: 0 }));

    expect(kpis).toMatchObject({ escapedDefects: 4, firstPassYield: 0, reworks: 0 });
  });

  it("exclut les voitures retouchées du rendement du premier coup", () => {
    const kpis = computeKpis(run(faultyLine, cities(4), 100, { inspectionCatchRate: 1 }));

    expect(kpis).toMatchObject({ escapedDefects: 0, firstPassYield: 0, reworks: 4 });
  });

  it("compte comme bonnes du premier coup les voitures corrigées à la source", () => {
    const kpis = computeKpis(run(faultyLine, cities(4), 100, { jidoka: true }));

    expect(kpis).toMatchObject({ escapedDefects: 0, firstPassYield: 1, andonPulls: 4 });
  });

  it("donne un rendement intermédiaire sur la ligne par défaut", () => {
    const orders = buildSequence({ city: 24, suv: 12, hybrid: 12 }, "batch");
    const kpis = computeKpis(runFor(createSimulation(DEFAULT_LINE_CONFIG, orders), 100_000));

    expect(kpis.firstPassYield).toBeGreaterThan(0);
    expect(kpis.firstPassYield).toBeLessThan(1);
  });
});

describe("computeKpis — goulot", () => {
  it("désigne la peinture sur la ligne par défaut", () => {
    const orders = buildSequence({ city: 24, suv: 12, hybrid: 12 }, "batch");
    const kpis = computeKpis(runFor(createSimulation(DEFAULT_LINE_CONFIG, orders), 100_000));
    const busiest = Math.max(...kpis.stations.map((current) => current.utilization));

    expect(kpis.bottleneck).toBe("painting");
    expect(kpis.stations.find((current) => current.id === "painting")?.utilization).toBe(busiest);
  });

  it("retient le poste le plus en amont en cas d'égalité", () => {
    const kpis = computeKpis(run([station("stamping", 2), station("painting", 2)], cities(3), 100));

    expect(kpis.stations.map((current) => current.utilization)).toEqual([0.75, 0.75]);
    expect(kpis.bottleneck).toBe("stamping");
  });
});
