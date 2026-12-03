/**
 * Modèle de la ligne : modèles de véhicules, postes, paramètres de flux et
 * configuration par défaut, avec sa validation.
 */

/** Identifiant d'un modèle de véhicule produit sur la ligne. */
export type ModelId = "city" | "suv" | "hybrid";

/** Modèles dans l'ordre canonique (affichage, séquence par lots, départage des égalités). */
export const MODEL_IDS: readonly ModelId[] = ["city", "suv", "hybrid"];

/** Libellés français des modèles. */
export const MODEL_LABELS: Readonly<Record<ModelId, string>> = {
  city: "Citadine",
  suv: "SUV urbain",
  hybrid: "Hybride",
};

/** Identifiant d'un poste de la ligne. */
export type StationId = "stamping" | "welding" | "painting" | "assembly" | "inspection";

/** Postes dans l'ordre de la ligne par défaut. */
export const STATION_IDS: readonly StationId[] = [
  "stamping",
  "welding",
  "painting",
  "assembly",
  "inspection",
];

/** Libellés français des postes. */
export const STATION_LABELS: Readonly<Record<StationId, string>> = {
  stamping: "Emboutissage",
  welding: "Soudure",
  painting: "Peinture",
  assembly: "Montage",
  inspection: "Contrôle",
};

/**
 * Poste de contrôle : il ne crée jamais de défaut (son `defectRate` est ignoré),
 * il intercepte les voitures défectueuses et les retouche.
 */
export const INSPECTION_STATION_ID: StationId = "inspection";

/** Paramètres d'un poste. */
export interface StationConfig {
  readonly id: StationId;
  /** Temps de cycle par modèle, en ticks entiers (≥ 1). */
  readonly cycleTime: Readonly<Record<ModelId, number>>;
  /** Probabilité, dans [0, 1], qu'une voiture sorte du poste avec un défaut. */
  readonly defectRate: number;
}

/** Mode de lancement : flux poussé (stocks illimités) ou flux tiré (kanban). */
export type FlowMode = "push" | "pull";

/** Paramètres complets d'une ligne. Toutes les durées sont exprimées en ticks entiers. */
export interface LineConfig {
  /** Postes, de l'amont vers l'aval. */
  readonly stations: readonly StationConfig[];
  readonly flow: FlowMode;
  /** Cartes kanban par stock inter-postes (flux tiré uniquement), ≥ 1. */
  readonly wipLimit: number;
  /** Jidoka : arrêt du poste (andon) dès qu'il produit un défaut. */
  readonly jidoka: boolean;
  /** Temps ajouté quand un poste change de modèle, ≥ 0. */
  readonly changeoverTime: number;
  /** Durée de l'arrêt andon sous Jidoka, ≥ 0. */
  readonly repairTime: number;
  /** Temps de retouche au contrôle d'un défaut intercepté, ≥ 0. */
  readonly reworkTime: number;
  /** Probabilité, dans [0, 1], que le contrôle intercepte une voiture défectueuse. */
  readonly inspectionCatchRate: number;
  /** Intervalle entre deux demandes client, ≥ 1. */
  readonly taktTime: number;
  /** Graine du générateur pseudo-aléatoire (entier). */
  readonly seed: number;
}

/**
 * Postes par défaut. La peinture est le goulot : c'est le poste le plus lent
 * pour chaque modèle (6 à 7 ticks contre 2 à 5 ailleurs) et le plus exposé aux défauts.
 */
const DEFAULT_STATIONS: readonly StationConfig[] = [
  { id: "stamping", cycleTime: { city: 3, suv: 4, hybrid: 3 }, defectRate: 0.02 },
  { id: "welding", cycleTime: { city: 4, suv: 5, hybrid: 5 }, defectRate: 0.03 },
  { id: "painting", cycleTime: { city: 6, suv: 7, hybrid: 6 }, defectRate: 0.05 },
  { id: "assembly", cycleTime: { city: 4, suv: 5, hybrid: 5 }, defectRate: 0.04 },
  { id: "inspection", cycleTime: { city: 2, suv: 3, hybrid: 3 }, defectRate: 0 },
];

/**
 * Configuration de départ : une ligne « à l'ancienne » (flux poussé, sans Jidoka)
 * que le joueur va améliorer.
 *
 * - takt de 8 ticks : la peinture (≈ 6,3 ticks en moyenne) le tient en lots, mais pas
 *   en production lissée tant que le changement de série coûte 3 ticks (SMED à faire) ;
 * - retouche finale (8 ticks) deux fois plus chère que l'arrêt à la source (4 ticks) ;
 * - le contrôle laisse passer 30 % des défauts.
 */
export const DEFAULT_LINE_CONFIG: LineConfig = {
  stations: DEFAULT_STATIONS,
  flow: "push",
  wipLimit: 2,
  jidoka: false,
  changeoverTime: 3,
  repairTime: 4,
  reworkTime: 8,
  inspectionCatchRate: 0.7,
  taktTime: 8,
  seed: 2026,
};

function isIntegerAtLeast(value: number, min: number): boolean {
  return Number.isInteger(value) && value >= min;
}

function isProbability(value: number): boolean {
  return value >= 0 && value <= 1;
}

function validateStation(station: StationConfig): string[] {
  const label = STATION_LABELS[station.id];
  const cycleErrors = MODEL_IDS.filter(
    (model) => !isIntegerAtLeast(station.cycleTime[model], 1),
  ).map(
    (model) =>
      `Poste « ${label} » : le temps de cycle du modèle « ${MODEL_LABELS[model]} » doit être un entier supérieur ou égal à 1.`,
  );
  const rateErrors = isProbability(station.defectRate)
    ? []
    : [`Poste « ${label} » : le taux de défaut doit être compris entre 0 et 1.`];
  return [...cycleErrors, ...rateErrors];
}

function findDuplicateStations(stations: readonly StationConfig[]): string[] {
  const duplicates = stations.filter(
    (station, index) => stations.findIndex((other) => other.id === station.id) !== index,
  );
  const labels = new Set(duplicates.map((station) => STATION_LABELS[station.id]));
  return [...labels].map((label) => `Le poste « ${label} » apparaît plusieurs fois sur la ligne.`);
}

function validateStations(stations: readonly StationConfig[]): string[] {
  if (stations.length === 0) {
    return ["La ligne doit comporter au moins un poste."];
  }
  return [
    ...findDuplicateStations(stations),
    ...stations.flatMap((station) => validateStation(station)),
  ];
}

/**
 * Vérifie une configuration de ligne.
 * @returns les messages d'erreur, en français ; tableau vide si la configuration est valide.
 */
export function validateLineConfig(config: LineConfig): string[] {
  const rules: readonly (readonly [boolean, string])[] = [
    [
      isIntegerAtLeast(config.wipLimit, 1),
      "La limite d'en-cours (cartes kanban) doit être un entier supérieur ou égal à 1.",
    ],
    [
      isIntegerAtLeast(config.changeoverTime, 0),
      "Le temps de changement de série doit être un entier positif ou nul.",
    ],
    [
      isIntegerAtLeast(config.repairTime, 0),
      "Le temps de réparation après un andon doit être un entier positif ou nul.",
    ],
    [
      isIntegerAtLeast(config.reworkTime, 0),
      "Le temps de retouche au contrôle doit être un entier positif ou nul.",
    ],
    [
      isProbability(config.inspectionCatchRate),
      "Le taux de détection au contrôle doit être compris entre 0 et 1.",
    ],
    [isIntegerAtLeast(config.taktTime, 1), "Le takt doit être un entier supérieur ou égal à 1."],
    [Number.isSafeInteger(config.seed), "La graine doit être un entier."],
  ];
  const ruleErrors = rules.filter(([valid]) => !valid).map(([, message]) => message);
  return [...validateStations(config.stations), ...ruleErrors];
}
