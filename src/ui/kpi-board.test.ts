// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { computeKpis, type Kpis } from "../core/kpi";
import { DEFAULT_LINE_CONFIG } from "../core/model";
import { createSimulation, runFor, type SimState } from "../core/simulation";
import { createKpiBoard, formatKpis, type KpiRow } from "./kpi-board";

function plain(text: string | null | undefined): string {
  return (text ?? "").replace(/\s/g, " ");
}

function initialState(): SimState {
  return createSimulation(DEFAULT_LINE_CONFIG, ["city", "suv", "hybrid", "city"]);
}

function valuesById(rows: readonly KpiRow[]): Record<string, string> {
  return Object.fromEntries(rows.map((row) => [row.id, plain(row.value)]));
}

describe("formatKpis", () => {
  it("présente les dix indicateurs dans l'ordre, chacun avec une explication", () => {
    const rows = formatKpis(computeKpis(initialState()));

    expect(rows.map((row) => row.label)).toEqual([
      "Débit",
      "Délai moyen",
      "En-cours (WIP)",
      "Rendement premier passage",
      "Défauts livrés au client",
      "Andons tirés",
      "Retouches",
      "Changements de série",
      "Respect du takt",
      "Goulot",
    ]);
    for (const row of rows) {
      expect(row.hint.length).toBeGreaterThan(0);
    }
  });

  it("donne des valeurs de départ neutres, sans alerte ni goulot", () => {
    const rows = formatKpis(computeKpis(initialState()));

    expect(valuesById(rows)).toEqual({
      throughput: "0,0 / 100 ticks",
      "lead-time": "0,0 tick",
      wip: "0 voiture",
      "first-pass-yield": "100 %",
      "escaped-defects": "0",
      andons: "0",
      reworks: "0",
      changeovers: "0",
      "takt-adherence": "100 %",
      bottleneck: "Aucun",
    });
    expect(rows.some((row) => row.alert)).toBe(false);
  });

  it("met en forme les valeurs à la française et alerte sur les défauts livrés", () => {
    const kpis: Kpis = {
      ...computeKpis(initialState()),
      throughputPer100Ticks: 12.46,
      averageLeadTime: 34.25,
      wip: 3,
      firstPassYield: 0.954,
      escapedDefects: 2,
      andonPulls: 1,
      reworks: 4,
      changeovers: 1250,
      taktAdherence: 0.873,
      bottleneck: "painting",
    };
    const rows = formatKpis(kpis);

    expect(valuesById(rows)).toEqual({
      throughput: "12,5 / 100 ticks",
      "lead-time": "34,3 ticks",
      wip: "3 voitures",
      "first-pass-yield": "95 %",
      "escaped-defects": "2",
      andons: "1",
      reworks: "4",
      changeovers: "1 250",
      "takt-adherence": "87 %",
      bottleneck: "Peinture",
    });
    expect(rows.filter((row) => row.alert).map((row) => row.id)).toEqual(["escaped-defects"]);
  });
});

describe("createKpiBoard", () => {
  it("affiche une tuile terme / valeur / explication par indicateur", () => {
    const board = createKpiBoard();
    board.update(runFor(initialState(), 30));
    const tiles = [...board.element.querySelectorAll(".kpi")];

    expect(board.element.tagName).toBe("DL");
    expect(tiles).toHaveLength(10);
    for (const tile of tiles) {
      expect(tile.querySelector("dt")).not.toBeNull();
      expect(tile.querySelectorAll("dd")).toHaveLength(2);
    }
  });

  it("met en évidence une tuile en alerte par un glyphe en plus de la couleur", () => {
    const board = createKpiBoard();
    const state = initialState();
    board.update({ ...state, stats: { ...state.stats, completed: 1, escaped: 1 } });
    const alert = board.element.querySelector('[data-kpi="escaped-defects"]');

    expect(alert?.hasAttribute("data-alert")).toBe(true);
    expect(alert?.querySelector(".kpi-value .icon")?.textContent).toContain("⚠");
    expect(board.element.querySelectorAll("[data-alert]")).toHaveLength(1);
  });

  it("recalcule les tuiles à chaque mise à jour sans les empiler", () => {
    const board = createKpiBoard();
    board.update(initialState());
    board.update(runFor(initialState(), 50));

    expect(board.element.querySelectorAll(".kpi")).toHaveLength(10);
    expect(board.element.querySelector('[data-kpi="bottleneck"] .kpi-value')?.textContent).not.toBe(
      "Aucun",
    );
  });
});
