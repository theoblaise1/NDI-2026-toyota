import { describe, expect, it } from "vitest";
import { createRng, type Rng } from "./rng";

function draw(rng: Rng, count: number): number[] {
  return Array.from({ length: count }, () => rng.next());
}

describe("createRng", () => {
  it("reproduit les valeurs de référence de mulberry32", () => {
    expect(draw(createRng(42), 3)).toEqual([
      0.6011037519201636, 0.44829055899754167, 0.8524657934904099,
    ]);
    expect(draw(createRng(0), 2)).toEqual([0.26642920868471265, 0.0003297457005828619]);
  });

  it("produit la même séquence pour la même graine", () => {
    expect(draw(createRng(7), 50)).toEqual(draw(createRng(7), 50));
  });

  it("produit des séquences différentes pour des graines différentes", () => {
    expect(draw(createRng(1), 10)).not.toEqual(draw(createRng(2), 10));
  });

  it("ramène la graine sur 32 bits non signés", () => {
    expect(draw(createRng(-1), 5)).toEqual(draw(createRng(2 ** 32 - 1), 5));
    expect(createRng(-1).state()).toBe(2 ** 32 - 1);
  });

  it("tire uniformément des nombres dans [0, 1)", () => {
    const values = draw(createRng(2026), 5000);
    const mean = values.reduce((sum, value) => sum + value, 0) / values.length;

    expect(values.every((value) => value >= 0 && value < 1)).toBe(true);
    expect(mean).toBeGreaterThan(0.48);
    expect(mean).toBeLessThan(0.52);
  });

  it("reprend la séquence à l'identique depuis son état", () => {
    const original = createRng(99);
    draw(original, 10);
    const resumed = createRng(original.state());

    expect(draw(resumed, 20)).toEqual(draw(original, 20));
  });
});

describe("Rng.int", () => {
  it("tire des entiers dans les bornes incluses et les atteint toutes", () => {
    const rng = createRng(3);
    const values = Array.from({ length: 600 }, () => rng.int(1, 6));

    expect(values.every((value) => Number.isInteger(value) && value >= 1 && value <= 6)).toBe(true);
    expect(new Set(values)).toEqual(new Set([1, 2, 3, 4, 5, 6]));
  });

  it("renvoie la borne quand l'intervalle est réduit à un entier", () => {
    expect(createRng(5).int(-4, -4)).toBe(-4);
  });

  it.each([
    [6, 1],
    [0.5, 2],
    [1, Number.NaN],
  ])("refuse les bornes invalides [%s, %s]", (min, max) => {
    expect(() => createRng(1).int(min, max)).toThrow(RangeError);
    expect(() => createRng(1).int(min, max)).toThrow("Bornes invalides");
  });
});

describe("Rng.chance", () => {
  it("ne réussit jamais avec p = 0 et toujours avec p = 1", () => {
    const rng = createRng(11);
    const outcomes = Array.from({ length: 200 }, () => [rng.chance(0), rng.chance(1)]);

    expect(outcomes.every(([never, always]) => never === false && always === true)).toBe(true);
  });

  it("consomme exactement un tirage quelle que soit la probabilité", () => {
    const reference = createRng(8);
    reference.next();

    for (const p of [0, 0.5, 1]) {
      const rng = createRng(8);
      rng.chance(p);
      expect(rng.state()).toBe(reference.state());
    }
  });

  it("réussit avec une fréquence proche de la probabilité demandée", () => {
    const rng = createRng(17);
    const successes = Array.from({ length: 4000 }, () => rng.chance(0.25)).filter(Boolean).length;

    expect(successes / 4000).toBeGreaterThan(0.22);
    expect(successes / 4000).toBeLessThan(0.28);
  });
});
