import { describe, expect, it } from "vitest";
import {
  DEFAULT_LINE_CONFIG,
  type LineConfig,
  MODEL_IDS,
  MODEL_LABELS,
  STATION_IDS,
  STATION_LABELS,
  type StationConfig,
  validateLineConfig,
} from "./model";

function withStation(overrides: Partial<StationConfig>): LineConfig {
  return {
    ...DEFAULT_LINE_CONFIG,
    stations: [
      { id: "stamping", cycleTime: { city: 1, suv: 1, hybrid: 1 }, defectRate: 0, ...overrides },
    ],
  };
}

describe("libellés", () => {
  it("nomme chaque modèle et chaque poste en français", () => {
    expect(MODEL_IDS.map((model) => MODEL_LABELS[model])).toEqual([
      "Citadine",
      "SUV urbain",
      "Hybride",
    ]);
    expect(STATION_IDS.map((station) => STATION_LABELS[station])).toEqual([
      "Emboutissage",
      "Soudure",
      "Peinture",
      "Montage",
      "Contrôle",
    ]);
  });
});

describe("DEFAULT_LINE_CONFIG", () => {
  it("est valide", () => {
    expect(validateLineConfig(DEFAULT_LINE_CONFIG)).toEqual([]);
  });

  it("démarre en flux poussé sans Jidoka", () => {
    expect(DEFAULT_LINE_CONFIG.flow).toBe("push");
    expect(DEFAULT_LINE_CONFIG.jidoka).toBe(false);
  });

  it("aligne les cinq postes dans l'ordre de la ligne", () => {
    expect(DEFAULT_LINE_CONFIG.stations.map((station) => station.id)).toEqual(STATION_IDS);
  });

  it("fait de la peinture le poste le plus lent pour chaque modèle", () => {
    const painting = DEFAULT_LINE_CONFIG.stations.find((station) => station.id === "painting");

    for (const model of MODEL_IDS) {
      const slowest = Math.max(...DEFAULT_LINE_CONFIG.stations.map((s) => s.cycleTime[model]));
      expect(painting?.cycleTime[model]).toBe(slowest);
    }
  });
});

describe("validateLineConfig", () => {
  it("exige au moins un poste", () => {
    expect(validateLineConfig({ ...DEFAULT_LINE_CONFIG, stations: [] })).toEqual([
      "La ligne doit comporter au moins un poste.",
    ]);
  });

  it("signale une seule fois un poste présent plusieurs fois", () => {
    const stations = DEFAULT_LINE_CONFIG.stations;
    const errors = validateLineConfig({
      ...DEFAULT_LINE_CONFIG,
      stations: [...stations, ...stations.slice(0, 1), ...stations.slice(0, 1)],
    });

    expect(errors).toEqual(["Le poste « Emboutissage » apparaît plusieurs fois sur la ligne."]);
  });

  it.each([
    ["nul", 0],
    ["fractionnaire", 2.5],
    ["non numérique", Number.NaN],
  ])("refuse un temps de cycle %s", (_case, value) => {
    const errors = validateLineConfig(
      withStation({ cycleTime: { city: 1, suv: value, hybrid: 1 } }),
    );

    expect(errors).toEqual([
      "Poste « Emboutissage » : le temps de cycle du modèle « SUV urbain » doit être un entier supérieur ou égal à 1.",
    ]);
  });

  it.each([-0.1, 1.5, Number.NaN])("refuse un taux de défaut de %s", (defectRate) => {
    expect(validateLineConfig(withStation({ defectRate }))).toEqual([
      "Poste « Emboutissage » : le taux de défaut doit être compris entre 0 et 1.",
    ]);
  });

  it("accepte les taux de défaut extrêmes 0 et 1", () => {
    expect(validateLineConfig(withStation({ defectRate: 0 }))).toEqual([]);
    expect(validateLineConfig(withStation({ defectRate: 1 }))).toEqual([]);
  });

  it.each<[Partial<LineConfig>, string]>([
    [
      { wipLimit: 0 },
      "La limite d'en-cours (cartes kanban) doit être un entier supérieur ou égal à 1.",
    ],
    [{ changeoverTime: -1 }, "Le temps de changement de série doit être un entier positif ou nul."],
    [
      { repairTime: 1.5 },
      "Le temps de réparation après un andon doit être un entier positif ou nul.",
    ],
    [{ reworkTime: -2 }, "Le temps de retouche au contrôle doit être un entier positif ou nul."],
    [
      { inspectionCatchRate: 2 },
      "Le taux de détection au contrôle doit être compris entre 0 et 1.",
    ],
    [{ taktTime: 0 }, "Le takt doit être un entier supérieur ou égal à 1."],
    [{ seed: 0.5 }, "La graine doit être un entier."],
  ])("refuse le paramètre de ligne %o", (overrides, message) => {
    expect(validateLineConfig({ ...DEFAULT_LINE_CONFIG, ...overrides })).toEqual([message]);
  });

  it("cumule toutes les erreurs, celles des postes en premier", () => {
    const errors = validateLineConfig({
      ...withStation({ defectRate: 3 }),
      wipLimit: 0,
      taktTime: -1,
    });

    expect(errors).toHaveLength(3);
    expect(errors[0]).toContain("Emboutissage");
  });

  it("accepte des durées nulles pour les temps optionnels", () => {
    const config = { ...DEFAULT_LINE_CONFIG, changeoverTime: 0, repairTime: 0, reworkTime: 0 };

    expect(validateLineConfig(config)).toEqual([]);
  });
});
