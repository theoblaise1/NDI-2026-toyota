/**
 * Heijunka : construction de la séquence de lancement à partir de la demande,
 * soit par lots, soit lissée pour mélanger les modèles au plus près de la demande.
 */
import { MODEL_IDS, MODEL_LABELS, type ModelId } from "./model";

/** Quantité demandée par modèle (entiers ≥ 0). */
export type Demand = Readonly<Record<ModelId, number>>;

/** `batch` : tous les exemplaires d'un modèle, puis le suivant ; `leveled` : production lissée. */
export type SequencingStrategy = "batch" | "leveled";

/** Avancement du lissage : demande, quantité totale T et exemplaires déjà lancés. */
interface Leveling {
  readonly demand: Demand;
  readonly total: number;
  readonly produced: Record<ModelId, number>;
}

function batchSequence(demand: Demand): ModelId[] {
  return MODEL_IDS.flatMap((model) => Array.from({ length: demand[model] }, () => model));
}

/**
 * Le n-ième exemplaire (à partir de 0) d'un modèle demandé d fois sur T a une fenêtre
 * idéale [n·T/d, (n+1)·T/d]. Il est disponible dès que le créneau courant atteint le
 * début de sa fenêtre (calcul en entiers, sans arrondi).
 */
function isAvailable(model: ModelId, slot: number, leveling: Leveling): boolean {
  const { demand, produced, total } = leveling;
  return produced[model] < demand[model] && produced[model] * total <= slot * demand[model];
}

/** Compare les échéances (n+1)·T/d de deux modèles par produit en croix. */
function hasEarlierDeadline(model: ModelId, other: ModelId, leveling: Leveling): boolean {
  const { demand, produced } = leveling;
  return (produced[model] + 1) * demand[other] < (produced[other] + 1) * demand[model];
}

/** Garde le modèle à l'échéance la plus proche parmi les modèles disponibles au créneau. */
function earlier(
  best: ModelId | null,
  model: ModelId,
  slot: number,
  leveling: Leveling,
): ModelId | null {
  if (!isAvailable(model, slot, leveling)) {
    return best;
  }
  if (best === null || hasEarlierDeadline(model, best, leveling)) {
    return model;
  }
  return best;
}

/** Modèle à lancer au créneau donné, ou `null` une fois toute la demande lancée. */
function nextModel(slot: number, leveling: Leveling): ModelId | null {
  if (slot >= leveling.total) {
    return null;
  }
  return MODEL_IDS.reduce<ModelId | null>(
    (best, model) => earlier(best, model, slot, leveling),
    null,
  );
}

/**
 * Lissage par échéance au plus tôt : à chaque créneau, parmi les modèles disponibles,
 * on lance celui dont l'échéance idéale est la plus proche (ordre canonique en cas
 * d'égalité). Un modèle est toujours disponible, et chaque modèle reste réparti au
 * plus près de sa part de la demande tout au long de la séquence.
 */
function leveledSequence(demand: Demand): ModelId[] {
  const total = MODEL_IDS.reduce((sum, model) => sum + demand[model], 0);
  const leveling: Leveling = { demand, total, produced: { city: 0, suv: 0, hybrid: 0 } };
  const sequence: ModelId[] = [];
  let next = nextModel(0, leveling);
  while (next !== null) {
    leveling.produced[next] += 1;
    sequence.push(next);
    next = nextModel(sequence.length, leveling);
  }
  return sequence;
}

const BUILDERS: Readonly<Record<SequencingStrategy, (demand: Demand) => ModelId[]>> = {
  batch: batchSequence,
  leveled: leveledSequence,
};

/**
 * Vérifie une demande.
 * @returns les messages d'erreur, en français ; tableau vide si la demande est valide.
 */
export function validateDemand(demand: Demand): string[] {
  return MODEL_IDS.filter((model) => !Number.isSafeInteger(demand[model]) || demand[model] < 0).map(
    (model) =>
      `La demande pour le modèle « ${MODEL_LABELS[model]} » doit être un entier positif ou nul.`,
  );
}

/**
 * Construit la séquence de lancement.
 * Exemple : { city: 4, suv: 2, hybrid: 2 } lissé donne
 * city, suv, city, hybrid, city, suv, city, hybrid.
 * @throws {RangeError} si la demande est invalide (messages de `validateDemand`).
 */
export function buildSequence(demand: Demand, strategy: SequencingStrategy): ModelId[] {
  const errors = validateDemand(demand);
  if (errors.length > 0) {
    throw new RangeError(errors.join(" "));
  }
  return BUILDERS[strategy](demand);
}

/** Nombre de changements de modèle entre deux voitures consécutives de la séquence. */
export function countChangeovers(sequence: readonly ModelId[]): number {
  return sequence.filter((model, index) => index > 0 && model !== sequence[index - 1]).length;
}
