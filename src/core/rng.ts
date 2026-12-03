/**
 * Générateur pseudo-aléatoire déterministe (algorithme mulberry32).
 *
 * Toute la simulation tire ses aléas de ce générateur : à graine identique,
 * résultats identiques. `Math.random` n'est jamais utilisé, ce qui rend chaque
 * partie rejouable et chaque test reproductible.
 */

/** Générateur pseudo-aléatoire reproductible. */
export interface Rng {
  /** Tire un nombre dans l'intervalle [0, 1). */
  next(): number;
  /** Tire un entier dans l'intervalle [min, max], bornes incluses. */
  int(min: number, max: number): number;
  /**
   * Renvoie vrai avec la probabilité `p`. Consomme toujours exactement un tirage,
   * y compris pour p = 0 ou p = 1, afin que la séquence ne dépende pas de la valeur de p.
   */
  chance(p: number): boolean;
  /** État interne courant : `createRng(rng.state())` reprend la séquence à l'identique. */
  state(): number;
}

/** Incrément de Weyl de mulberry32. */
const WEYL_INCREMENT = 0x6d2b79f5;
/** Nombre de valeurs représentables sur 32 bits non signés. */
const UINT32_RANGE = 2 ** 32;

/** Mélange l'état courant pour produire une valeur dans [0, 1). */
function mix(value: number): number {
  let mixed = Math.imul(value ^ (value >>> 15), value | 1);
  mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
  return ((mixed ^ (mixed >>> 14)) >>> 0) / UINT32_RANGE;
}

/** Crée un générateur mulberry32 ; la graine est ramenée sur 32 bits non signés. */
export function createRng(seed: number): Rng {
  let current = seed >>> 0;

  const next = (): number => {
    current = (current + WEYL_INCREMENT) >>> 0;
    return mix(current);
  };

  return {
    next,
    int(min: number, max: number): number {
      if (!Number.isInteger(min) || !Number.isInteger(max) || min > max) {
        throw new RangeError(
          `Bornes invalides : [${min}, ${max}] doit être un intervalle d'entiers non vide.`,
        );
      }
      return min + Math.floor(next() * (max - min + 1));
    },
    chance: (p: number): boolean => next() < p,
    state: (): number => current,
  };
}
