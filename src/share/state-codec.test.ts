import { describe, expect, it } from "vitest";
import { MODEL_IDS } from "../core/model";
import { createRng, type Rng } from "../core/rng";
import {
  CONTROL_RANGES,
  type ControlsValue,
  DEFAULT_CONTROLS,
  type IntegerRange,
  validateControls,
} from "../ui/controls";
import { decodeControls, encodeControls } from "./state-codec";

/** Nombre de tirages par propriété : assez pour balayer les plages, assez peu pour rester vif. */
const RUNS = 300;

const DEFAULT_FRAGMENT = "v=1&f=push&w=2&j=0&s=batch&c=3&d=8.4.4&g=2026";

/** Scénario dont chaque réglage diffère des réglages par défaut. */
const SCENARIO: ControlsValue = {
  flow: "pull",
  wipLimit: 4,
  jidoka: true,
  sequencing: "leveled",
  changeoverTime: 1,
  demand: { city: 5, suv: 6, hybrid: 7 },
  seed: -42,
};

function pickOne<T>(rng: Rng, choices: readonly [T, ...T[]]): T {
  return choices[rng.int(0, choices.length - 1)] ?? choices[0];
}

function randomInRange(rng: Rng, range: IntegerRange): number {
  return rng.int(range.min, range.max);
}

/** Réglages valides tirés au hasard, de façon reproductible. */
function randomControls(rng: Rng): ControlsValue {
  const demand = (): number => randomInRange(rng, CONTROL_RANGES.demand);
  return {
    flow: pickOne(rng, ["push", "pull"]),
    wipLimit: randomInRange(rng, CONTROL_RANGES.wipLimit),
    jidoka: rng.chance(0.5),
    sequencing: pickOne(rng, ["batch", "leveled"]),
    changeoverTime: randomInRange(rng, CONTROL_RANGES.changeoverTime),
    demand: { city: demand(), suv: demand(), hybrid: demand() },
    seed: pickOne(rng, [
      rng.int(-1_000_000, 1_000_000),
      Number.MAX_SAFE_INTEGER,
      Number.MIN_SAFE_INTEGER,
    ]),
  };
}

const GARBAGE_ALPHABET = "#&=.-+%_ 019vfwjscdg€pushlbatchd";

function randomText(rng: Rng): string {
  const length = rng.int(0, 8);
  return Array.from({ length }, () =>
    GARBAGE_ALPHABET.charAt(rng.int(0, GARBAGE_ALPHABET.length - 1)),
  ).join("");
}

/** Clés des réglages (la version mise à part). */
const SETTING_KEYS = ["f", "w", "j", "s", "c", "d", "g"] as const;

/** Fragment valide dont un réglage est remplacé par du bruit. */
function mutatedFragment(rng: Rng): string {
  const params = new URLSearchParams(encodeControls(randomControls(rng)));
  params.set(pickOne(rng, SETTING_KEYS), randomText(rng));
  return params.toString();
}

/** Fragment de `SCENARIO` dont un paramètre est remplacé, ou retiré si `raw` est `null`. */
function scenarioWith(key: string, raw: string | null): string {
  const params = new URLSearchParams(encodeControls(SCENARIO));
  if (raw === null) {
    params.delete(key);
  } else {
    params.set(key, raw);
  }
  return params.toString();
}

function isWithin(value: number, range: IntegerRange): boolean {
  return value >= range.min && value <= range.max;
}

describe("encodeControls", () => {
  it("produit un fragment court, versionné, aux clés d'une lettre", () => {
    expect(encodeControls(DEFAULT_CONTROLS)).toBe(DEFAULT_FRAGMENT);
  });

  it("encode Jidoka, flux tiré, lissage et graine négative", () => {
    expect(encodeControls(SCENARIO)).toBe("v=1&f=pull&w=4&j=1&s=leveled&c=1&d=5.6.7&g=-42");
  });

  it("n'emploie que des caractères sûrs dans une URL, sans échappement", () => {
    const rng = createRng(1);
    for (let run = 0; run < RUNS; run += 1) {
      expect(encodeControls(randomControls(rng))).toMatch(/^[\w.=&-]+$/);
    }
  });
});

describe("decodeControls", () => {
  it.each([
    ["sans #", DEFAULT_FRAGMENT],
    ["avec #", `#${DEFAULT_FRAGMENT}`],
  ])("décode un fragment %s", (_, fragment) => {
    expect(decodeControls(fragment, SCENARIO)).toEqual(DEFAULT_CONTROLS);
  });

  it.each([
    ["vide", ""],
    ["réduit au #", "#"],
    ["sans version", "f=pull&w=4"],
    ["d'une version inconnue", "v=2&f=pull&w=4"],
    ["qui n'est pas un jeu de paramètres", "#scenario-du-jour"],
  ])("rend les réglages de repli pour un fragment %s", (_, fragment) => {
    expect(decodeControls(fragment, SCENARIO)).toBe(SCENARIO);
  });

  it.each<[string, string, string | null, Partial<ControlsValue>]>([
    ["un mode de flux inconnu", "f", "juste-a-temps", { flow: "push" }],
    ["un mode de flux absent", "f", null, { flow: "push" }],
    ["une limite d'en-cours nulle", "w", "0", { wipLimit: 2 }],
    ["une limite d'en-cours au-delà du formulaire", "w", "11", { wipLimit: 2 }],
    ["un Jidoka ni 0 ni 1", "j", "oui", { jidoka: false }],
    ["un séquencement inconnu", "s", "aleatoire", { sequencing: "batch" }],
    ["un changement de série décimal", "c", "1.5", { changeoverTime: 3 }],
    ["un changement de série au-delà du curseur", "c", "7", { changeoverTime: 3 }],
    ["une demande négative", "d", "5.-1.7", { demand: { city: 5, suv: 4, hybrid: 7 } }],
    ["une demande incomplète", "d", "5.6", { demand: { city: 5, suv: 6, hybrid: 4 } }],
    ["une demande démesurée", "d", "5.6.1000", { demand: { city: 5, suv: 6, hybrid: 4 } }],
    ["une demande absente", "d", null, { demand: DEFAULT_CONTROLS.demand }],
    ["une graine décimale", "g", "4.2", { seed: 2026 }],
    ["une graine hors des entiers sûrs", "g", "9007199254740993", { seed: 2026 }],
  ])("reprend la valeur de repli pour %s, et seulement elle", (_, key, raw, expected) => {
    expect(decodeControls(scenarioWith(key, raw), DEFAULT_CONTROLS)).toEqual({
      ...SCENARIO,
      ...expected,
    });
  });

  it("ignore les paramètres inconnus", () => {
    expect(decodeControls(`${DEFAULT_FRAGMENT}&utm_source=affiche`, SCENARIO)).toEqual(
      DEFAULT_CONTROLS,
    );
  });

  it("retrouve exactement les réglages encodés (propriété aller-retour)", () => {
    const rng = createRng(2);
    for (let run = 0; run < RUNS; run += 1) {
      const value = randomControls(rng);

      expect(decodeControls(encodeControls(value), SCENARIO)).toEqual(value);
    }
  });

  it("rend toujours des réglages valides et bornés, quel que soit le fragment (propriété)", () => {
    const rng = createRng(3);
    for (let run = 0; run < RUNS; run += 1) {
      const fragment = run % 2 === 0 ? mutatedFragment(rng) : `v=1&${randomText(rng)}`;
      const value = decodeControls(fragment, DEFAULT_CONTROLS);

      expect(validateControls(value)).toEqual([]);
      expect(isWithin(value.wipLimit, CONTROL_RANGES.wipLimit)).toBe(true);
      expect(isWithin(value.changeoverTime, CONTROL_RANGES.changeoverTime)).toBe(true);
      expect(MODEL_IDS.every((model) => isWithin(value.demand[model], CONTROL_RANGES.demand))).toBe(
        true,
      );
    }
  });
});
