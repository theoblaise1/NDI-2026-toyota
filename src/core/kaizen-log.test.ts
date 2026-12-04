import { describe, expect, it } from "vitest";
import {
  appendRun,
  KAIZEN_LOG_LIMIT,
  RUN_METRICS,
  type RunMetric,
  type RunRecord,
  trendOf,
} from "./kaizen-log";
import { computeKpis, type Kpis } from "./kpi";
import { DEFAULT_LINE_CONFIG } from "./model";
import { createSimulation } from "./simulation";

const BASE_KPIS: Kpis = computeKpis(createSimulation(DEFAULT_LINE_CONFIG, ["city"]));

function run(label: string, ticks: number, kpis: Partial<Kpis> = {}): RunRecord {
  return { label, ticks, kpis: { ...BASE_KPIS, ...kpis } };
}

function metric(id: string): RunMetric {
  const found = RUN_METRICS.find((candidate) => candidate.id === id);
  if (found === undefined) {
    throw new Error(`Indicateur introuvable : ${id}`);
  }
  return found;
}

describe("RUN_METRICS", () => {
  it("suit la durée, le délai, le rendement, les défauts livrés et les retouches", () => {
    expect(RUN_METRICS.map((item) => item.label)).toEqual([
      "Durée totale",
      "Délai moyen",
      "Rendement premier passage",
      "Défauts livrés",
      "Retouches",
    ]);
  });

  it("lit chaque indicateur dans l'essai", () => {
    const record = run("Jidoka", 121, {
      averageLeadTime: 43.6,
      firstPassYield: 0.9,
      escapedDefects: 2,
      reworks: 3,
    });

    expect(RUN_METRICS.map((item) => item.read(record))).toEqual([121, 43.6, 0.9, 2, 3]);
  });
});

describe("trendOf", () => {
  it("voit un progrès quand un indicateur « plus bas, mieux » baisse", () => {
    expect(
      trendOf(
        metric("lead-time"),
        run("a", 129, { averageLeadTime: 45.5 }),
        run("b", 129, { averageLeadTime: 38.2 }),
      ),
    ).toBe("better");
  });

  it("voit un recul quand il monte", () => {
    expect(trendOf(metric("ticks"), run("a", 121), run("b", 175))).toBe("worse");
  });

  it("voit un progrès quand un indicateur « plus haut, mieux » monte, un recul quand il baisse", () => {
    const low = run("a", 1, { firstPassYield: 0.8 });
    const high = run("b", 1, { firstPassYield: 1 });

    expect(trendOf(metric("first-pass-yield"), low, high)).toBe("better");
    expect(trendOf(metric("first-pass-yield"), high, low)).toBe("worse");
  });

  it("tient pour stables deux valeurs égales aux arrondis près", () => {
    const before = run("a", 1, { averageLeadTime: 0.1 + 0.2 });
    const after = run("b", 1, { averageLeadTime: 0.3 });

    expect(trendOf(metric("lead-time"), before, after)).toBe("same");
  });
});

describe("appendRun", () => {
  it("ajoute l'essai à la fin du bilan sans modifier l'original", () => {
    const log = [run("a", 1)];
    const next = appendRun(log, run("b", 2));

    expect(next.map((item) => item.label)).toEqual(["a", "b"]);
    expect(log).toHaveLength(1);
  });

  it("ne garde que les essais les plus récents", () => {
    let log: RunRecord[] = [];
    for (let index = 1; index <= KAIZEN_LOG_LIMIT + 2; index += 1) {
      log = appendRun(log, run(`essai ${index}`, index));
    }

    expect(log).toHaveLength(KAIZEN_LOG_LIMIT);
    expect(log[0]?.label).toBe("essai 3");
    expect(log.at(-1)?.label).toBe(`essai ${KAIZEN_LOG_LIMIT + 2}`);
  });

  it("accepte une limite explicite", () => {
    expect(appendRun([run("a", 1), run("b", 2)], run("c", 3), 2).map((item) => item.label)).toEqual(
      ["b", "c"],
    );
  });
});
