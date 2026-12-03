/**
 * Réglages ⇄ fragment d'URL : un format court, versionné et sûr dans une URL, par
 * exemple `v=1&f=pull&w=2&j=1&s=leveled&c=3&d=8.4.4&g=2026`.
 * Le décodage ne lève jamais d'exception : un champ absent, inconnu ou invalide reprend
 * sa valeur de repli, et le résultat passe toujours `validateControls`.
 */
import type { Demand, SequencingStrategy } from "../core/heijunka";
import { type FlowMode, MODEL_IDS, type ModelId } from "../core/model";
import {
  CONTROL_RANGES,
  type ControlsValue,
  type IntegerRange,
  type NumericField,
  validateControls,
} from "../ui/controls";

/** Version du format : un fragment d'une autre version rouvre les réglages de repli. */
const FORMAT_VERSION = "1";

/** Clés courtes du fragment, une par réglage. */
const KEYS = {
  version: "v",
  flow: "f",
  wipLimit: "w",
  jidoka: "j",
  sequencing: "s",
  changeoverTime: "c",
  demand: "d",
  seed: "g",
} as const;

type Key = keyof typeof KEYS;

const FLOWS: readonly FlowMode[] = ["push", "pull"];
const STRATEGIES: readonly SequencingStrategy[] = ["batch", "leveled"];
const JIDOKA_ON = "1";
const JIDOKA_OFF = "0";
const JIDOKA_FLAGS: ReadonlyMap<string | undefined, boolean> = new Map([
  [JIDOKA_ON, true],
  [JIDOKA_OFF, false],
]);
/** Séparateur des quantités demandées, dans l'ordre de `MODEL_IDS` : `8.4.4`. */
const DEMAND_SEPARATOR = ".";
const INTEGER_PATTERN = /^-?\d+$/;

function byModel(count: (model: ModelId) => number): Demand {
  return { city: count("city"), suv: count("suv"), hybrid: count("hybrid") };
}

/**
 * Encode les réglages en fragment d'URL (sans le `#`).
 * Exemple : `v=1&f=push&w=2&j=0&s=batch&c=3&d=8.4.4&g=2026`.
 */
export function encodeControls(value: ControlsValue): string {
  return new URLSearchParams([
    [KEYS.version, FORMAT_VERSION],
    [KEYS.flow, value.flow],
    [KEYS.wipLimit, String(value.wipLimit)],
    [KEYS.jidoka, value.jidoka ? JIDOKA_ON : JIDOKA_OFF],
    [KEYS.sequencing, value.sequencing],
    [KEYS.changeoverTime, String(value.changeoverTime)],
    [KEYS.demand, MODEL_IDS.map((model) => value.demand[model]).join(DEMAND_SEPARATOR)],
    [KEYS.seed, String(value.seed)],
  ]).toString();
}

function readChoice<T extends string>(
  raw: string | undefined,
  choices: readonly T[],
): T | undefined {
  return choices.find((choice) => choice === raw);
}

function readInteger(raw: string | undefined): number | undefined {
  return raw !== undefined && INTEGER_PATTERN.test(raw) ? Number(raw) : undefined;
}

function readInRange(raw: string | undefined, range: IntegerRange): number | undefined {
  const value = readInteger(raw);
  return value !== undefined && value >= range.min && value <= range.max ? value : undefined;
}

function readDemand(raw: string | undefined, fallback: Demand): Demand {
  const counts = raw?.split(DEMAND_SEPARATOR) ?? [];
  return byModel(
    (model) =>
      readInRange(counts[MODEL_IDS.indexOf(model)], CONTROL_RANGES.demand) ?? fallback[model],
  );
}

/** Lit chaque réglage indépendamment ; un réglage illisible reprend sa valeur de repli. */
function readFields(params: URLSearchParams, fallback: ControlsValue): ControlsValue {
  const param = (key: Key): string | undefined => params.get(KEYS[key]) ?? undefined;
  return {
    flow: readChoice(param("flow"), FLOWS) ?? fallback.flow,
    wipLimit: readInRange(param("wipLimit"), CONTROL_RANGES.wipLimit) ?? fallback.wipLimit,
    jidoka: JIDOKA_FLAGS.get(param("jidoka")) ?? fallback.jidoka,
    sequencing: readChoice(param("sequencing"), STRATEGIES) ?? fallback.sequencing,
    changeoverTime:
      readInRange(param("changeoverTime"), CONTROL_RANGES.changeoverTime) ??
      fallback.changeoverTime,
    demand: readDemand(param("demand"), fallback.demand),
    seed: readInteger(param("seed")) ?? fallback.seed,
  };
}

/** Remplace par leur valeur de repli les réglages que `validateControls` refuse. */
function keepValidFields(value: ControlsValue, fallback: ControlsValue): ControlsValue {
  const invalid = new Set(validateControls(value).map(({ field }) => field));
  const pick = <T>(field: NumericField, decoded: T, replacement: T): T =>
    invalid.has(field) ? replacement : decoded;
  return {
    ...value,
    wipLimit: pick("wipLimit", value.wipLimit, fallback.wipLimit),
    changeoverTime: pick("changeoverTime", value.changeoverTime, fallback.changeoverTime),
    seed: pick("seed", value.seed, fallback.seed),
    demand: byModel((model) =>
      pick(`demand-${model}`, value.demand[model], fallback.demand[model]),
    ),
  };
}

/**
 * Décode un fragment d'URL, avec ou sans `#`. Ne lève jamais d'exception : un fragment
 * vide ou d'une version inconnue donne `fallback`, et chaque réglage absent ou invalide
 * reprend sa valeur dans `fallback` (supposé valide).
 */
export function decodeControls(fragment: string, fallback: ControlsValue): ControlsValue {
  const params = new URLSearchParams(fragment.replace(/^#/, ""));
  if (params.get(KEYS.version) !== FORMAT_VERSION) {
    return fallback;
  }
  return keepValidFields(readFields(params, fallback), fallback);
}
