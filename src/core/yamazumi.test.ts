import { describe, expect, it } from "vitest";
import {
  DEFAULT_LINE_CONFIG,
  type LineConfig,
  type ModelId,
  STATION_IDS,
  type StationId,
} from "./model";
import { computeYamazumi, type YamazumiBar } from "./yamazumi";

function barOf(bars: readonly YamazumiBar[], id: YamazumiBar["id"]): YamazumiBar {
  const bar = bars.find((candidate) => candidate.id === id);
  if (bar === undefined) {
    throw new Error(`Pile introuvable : ${id}`);
  }
  return bar;
}

/** Ligne de deux postes au temps de cycle identique pour tous les modèles. */
function twoStations(first: number, second: number): LineConfig {
  const station = (id: StationId, cycle: number) => ({
    id,
    cycleTime: { city: cycle, suv: cycle, hybrid: cycle },
    defectRate: 0,
  });
  return {
    ...DEFAULT_LINE_CONFIG,
    stations: [station("stamping", first), station("welding", second)],
  };
}

const BATCH: readonly ModelId[] = ["city", "city", "suv", "hybrid"];
const LEVELED: readonly ModelId[] = ["city", "suv", "city", "hybrid"];

describe("computeYamazumi", () => {
  it("empile un poste par pile, dans l'ordre de la ligne, sous le takt de la configuration", () => {
    const yamazumi = computeYamazumi(DEFAULT_LINE_CONFIG, BATCH);

    expect(yamazumi.taktTime).toBe(DEFAULT_LINE_CONFIG.taktTime);
    expect(yamazumi.bars.map((bar) => bar.id)).toEqual(STATION_IDS);
  });

  it("pondère le temps de cycle par le mix des ordres", () => {
    const painting = barOf(computeYamazumi(DEFAULT_LINE_CONFIG, BATCH).bars, "painting");

    // Peinture : citadine 6, SUV 7, hybride 6 → (6 + 6 + 7 + 6) / 4.
    expect(painting.cycleTime).toBe(6.25);
  });

  it("n'ajoute aucun changement de série quand un seul modèle est produit", () => {
    const yamazumi = computeYamazumi(DEFAULT_LINE_CONFIG, ["suv", "suv", "suv"]);

    for (const bar of yamazumi.bars) {
      expect(bar.changeover).toBe(0);
      expect(bar.total).toBe(bar.cycleTime);
    }
  });

  it("amortit les changements de série de la séquence sur chaque voiture", () => {
    // Par lots : 2 changements × 3 ticks / 4 voitures ; lissé : 3 changements × 3 ticks / 4 voitures.
    expect(barOf(computeYamazumi(DEFAULT_LINE_CONFIG, BATCH).bars, "welding").changeover).toBe(1.5);
    expect(barOf(computeYamazumi(DEFAULT_LINE_CONFIG, LEVELED).bars, "welding").changeover).toBe(
      2.25,
    );
  });

  it("montre que la peinture tient le takt en lots mais pas en lissé sans SMED", () => {
    const batch = barOf(computeYamazumi(DEFAULT_LINE_CONFIG, BATCH).bars, "painting");
    const leveled = barOf(computeYamazumi(DEFAULT_LINE_CONFIG, LEVELED).bars, "painting");

    expect(batch.total).toBe(7.75);
    expect(batch.overTakt).toBe(false);
    expect(leveled.total).toBe(8.5);
    expect(leveled.overTakt).toBe(true);
    expect(leveled.load).toBeCloseTo(8.5 / 8);
  });

  it("ramène la peinture sous le takt en lissé une fois le changement de série supprimé (SMED)", () => {
    const smed: LineConfig = { ...DEFAULT_LINE_CONFIG, changeoverTime: 0 };
    const painting = barOf(computeYamazumi(smed, LEVELED).bars, "painting");

    expect(painting.total).toBe(6.25);
    expect(painting.overTakt).toBe(false);
  });

  it("désigne la pile la plus haute comme goulot", () => {
    expect(computeYamazumi(DEFAULT_LINE_CONFIG, LEVELED).bottleneck).toBe("painting");
  });

  it("départage deux piles égales en faveur du poste le plus en amont", () => {
    expect(computeYamazumi(twoStations(5, 5), ["city"]).bottleneck).toBe("stamping");
  });

  it("calcule le taux d'équilibrage de la ligne", () => {
    // Citadines seules : piles 3, 4, 6, 4, 2 → 19 / (5 × 6).
    const yamazumi = computeYamazumi(DEFAULT_LINE_CONFIG, ["city", "city"]);

    expect(yamazumi.balance).toBeCloseTo(19 / 30);
  });

  it("vaut 1 pour une ligne parfaitement équilibrée", () => {
    expect(computeYamazumi(twoStations(4, 4), LEVELED).balance).toBe(1);
  });

  it("reste défini sans aucun ordre : piles vides, pas de goulot, équilibrage conventionnel", () => {
    const yamazumi = computeYamazumi(DEFAULT_LINE_CONFIG, []);

    expect(yamazumi.bottleneck).toBeNull();
    expect(yamazumi.balance).toBe(1);
    for (const bar of yamazumi.bars) {
      expect(bar).toMatchObject({
        cycleTime: 0,
        changeover: 0,
        total: 0,
        load: 0,
        overTakt: false,
      });
    }
  });
});
