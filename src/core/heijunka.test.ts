import { describe, expect, it } from "vitest";
import { buildSequence, countChangeovers, type Demand, validateDemand } from "./heijunka";
import { MODEL_IDS, type ModelId } from "./model";

const SAMPLE_DEMAND: Demand = { city: 4, suv: 2, hybrid: 2 };

/** Plus grand écart, sur tous les préfixes, entre la quantité lancée et la part idéale. */
function maxDeviation(sequence: readonly ModelId[]): number {
  const counts: Record<ModelId, number> = { city: 0, suv: 0, hybrid: 0 };
  const share = (model: ModelId) => sequence.filter((item) => item === model).length;
  let worst = 0;
  for (const [index, model] of sequence.entries()) {
    counts[model] += 1;
    for (const candidate of MODEL_IDS) {
      const ideal = ((index + 1) * share(candidate)) / sequence.length;
      worst = Math.max(worst, Math.abs(counts[candidate] - ideal));
    }
  }
  return worst;
}

function tally(sequence: readonly ModelId[]): Record<ModelId, number> {
  const counts: Record<ModelId, number> = { city: 0, suv: 0, hybrid: 0 };
  for (const model of sequence) {
    counts[model] += 1;
  }
  return counts;
}

/** Toutes les demandes possibles avec au plus `max` exemplaires par modèle. */
function allDemands(max: number): Demand[] {
  const range = Array.from({ length: max + 1 }, (_, value) => value);
  return range.flatMap((city) =>
    range.flatMap((suv) => range.map((hybrid) => ({ city, suv, hybrid }))),
  );
}

describe("buildSequence — par lots", () => {
  it("lance tous les exemplaires d'un modèle avant de passer au suivant", () => {
    expect(buildSequence(SAMPLE_DEMAND, "batch")).toEqual([
      "city",
      "city",
      "city",
      "city",
      "suv",
      "suv",
      "hybrid",
      "hybrid",
    ]);
  });

  it("ignore les modèles sans demande", () => {
    expect(buildSequence({ city: 0, suv: 2, hybrid: 0 }, "batch")).toEqual(["suv", "suv"]);
  });
});

describe("buildSequence — lissée", () => {
  it("entrelace les modèles au plus près de la demande", () => {
    expect(buildSequence(SAMPLE_DEMAND, "leveled")).toEqual([
      "city",
      "suv",
      "city",
      "hybrid",
      "city",
      "suv",
      "city",
      "hybrid",
    ]);
  });

  it("répartit un modèle rare au lieu de le regrouper", () => {
    expect(buildSequence({ city: 6, suv: 1, hybrid: 1 }, "leveled")).toEqual([
      "city",
      "suv",
      "city",
      "city",
      "city",
      "hybrid",
      "city",
      "city",
    ]);
  });

  it("produit exactement les quantités demandées, quelle que soit la demande", () => {
    for (const demand of allDemands(6)) {
      expect(tally(buildSequence(demand, "leveled"))).toEqual(demand);
    }
  });

  it("garde chaque modèle à moins d'une unité de sa part idéale, quelle que soit la demande", () => {
    const worst = Math.max(
      ...allDemands(8).map((demand) => maxDeviation(buildSequence(demand, "leveled"))),
    );

    expect(worst).toBeLessThan(1);
  });

  it("renvoie une séquence vide sans demande", () => {
    expect(buildSequence({ city: 0, suv: 0, hybrid: 0 }, "leveled")).toEqual([]);
  });
});

describe("lots contre lissage", () => {
  const demand: Demand = { city: 12, suv: 6, hybrid: 6 };
  const batch = buildSequence(demand, "batch");
  const leveled = buildSequence(demand, "leveled");

  it("les lots changent moins souvent de modèle", () => {
    expect(countChangeovers(batch)).toBe(2);
    expect(countChangeovers(leveled)).toBe(23);
  });

  it("le lissage suit la demande de bien plus près", () => {
    expect(maxDeviation(batch)).toBe(6);
    expect(maxDeviation(leveled)).toBeLessThan(1);
  });
});

describe("validateDemand", () => {
  it("accepte des quantités entières positives ou nulles", () => {
    expect(validateDemand({ city: 0, suv: 3, hybrid: 10 })).toEqual([]);
  });

  it("signale chaque quantité négative ou fractionnaire", () => {
    expect(validateDemand({ city: -1, suv: 1.5, hybrid: 2 })).toEqual([
      "La demande pour le modèle « Citadine » doit être un entier positif ou nul.",
      "La demande pour le modèle « SUV urbain » doit être un entier positif ou nul.",
    ]);
  });

  it("fait échouer la construction d'une séquence invalide", () => {
    const invalid: Demand = { city: 1, suv: 1, hybrid: Number.NaN };

    expect(() => buildSequence(invalid, "leveled")).toThrow(RangeError);
    expect(() => buildSequence(invalid, "batch")).toThrow("« Hybride »");
  });
});

describe("countChangeovers", () => {
  it.each<[ModelId[], number]>([
    [[], 0],
    [["city"], 0],
    [["suv", "suv", "suv"], 0],
    [["city", "city", "suv", "suv", "city"], 2],
    [["city", "suv", "hybrid", "city"], 3],
  ])("compte les changements de %o", (sequence, expected) => {
    expect(countChangeovers(sequence)).toBe(expected);
  });
});
