/**
 * Parcours Kaizen : cinq étapes qui transforment pas à pas la ligne « à l'ancienne » en
 * ligne TPS. Chaque étape n'ajoute qu'un principe à la précédente, pour que l'effet
 * observé lui soit attribuable ; la demande et la graine des aléas restent celles du joueur.
 */
import type { SequencingStrategy } from "./heijunka";
import type { FlowMode } from "./model";

/** Réglages qu'une étape fixe ; les autres (demande, graine) sont laissés au joueur. */
export interface StepSettings {
  readonly flow: FlowMode;
  readonly wipLimit: number;
  readonly jidoka: boolean;
  readonly sequencing: SequencingStrategy;
  readonly changeoverTime: number;
}

/** Une étape du parcours. */
export interface KaizenStep {
  readonly id: string;
  readonly title: string;
  /** Le principe TPS introduit à cette étape. */
  readonly principle: string;
  /** Ce qu'il faut observer dans la ligne et les indicateurs. */
  readonly lesson: string;
  readonly settings: StepSettings;
}

/** Les étapes, dans l'ordre où le joueur les parcourt. */
export const KAIZEN_PATH: readonly KaizenStep[] = [
  {
    id: "depart",
    title: "La ligne à l'ancienne",
    principle: "Point de départ",
    lesson:
      "Chaque poste produit dès qu'il le peut : les voitures s'entassent devant la soudure " +
      "et la peinture, et des défauts peuvent filer jusqu'au client.",
    settings: { flow: "push", wipLimit: 2, jidoka: false, sequencing: "batch", changeoverTime: 3 },
  },
  {
    id: "flux-tire",
    title: "Flux tiré",
    principle: "Kanban",
    lesson:
      "Un poste ne produit que si l'aval a libéré son unique carte kanban : chaque stock " +
      "se limite à une voiture et le délai moyen chute, pour le même temps total.",
    settings: { flow: "pull", wipLimit: 1, jidoka: false, sequencing: "batch", changeoverTime: 3 },
  },
  {
    id: "jidoka",
    title: "Jidoka",
    principle: "Arrêt au premier défaut",
    lesson:
      "Chaque défaut tire un andon et se corrige au poste où il naît : plus aucun défaut " +
      "livré au client, plus aucune retouche au contrôle.",
    settings: { flow: "pull", wipLimit: 1, jidoka: true, sequencing: "batch", changeoverTime: 3 },
  },
  {
    id: "heijunka",
    title: "Heijunka",
    principle: "Production lissée",
    lesson:
      "Les modèles alternent au rythme de la demande, mais chaque changement de série coûte " +
      "3 ticks : le Yamazumi montre la peinture au-dessus du takt.",
    settings: {
      flow: "pull",
      wipLimit: 1,
      jidoka: true,
      sequencing: "leveled",
      changeoverTime: 3,
    },
  },
  {
    id: "smed",
    title: "SMED",
    principle: "Changement de série éclair",
    lesson:
      "Le changement de série ne coûte plus rien : la ligne lissée tient le takt à chaque " +
      "poste. Voici la ligne TPS.",
    settings: {
      flow: "pull",
      wipLimit: 1,
      jidoka: true,
      sequencing: "leveled",
      changeoverTime: 0,
    },
  },
];

/** Applique une étape à des réglages : seuls ceux que l'étape fixe sont remplacés. */
export function applyStep<T extends StepSettings>(step: KaizenStep, current: T): T {
  return { ...current, ...step.settings };
}

function sameSettings(step: StepSettings, current: StepSettings): boolean {
  // En flux poussé, la limite d'en-cours n'a aucun effet : elle n'entre pas dans la comparaison.
  const sameWip = current.flow === "push" || current.wipLimit === step.wipLimit;
  return (
    current.flow === step.flow &&
    sameWip &&
    current.jidoka === step.jidoka &&
    current.sequencing === step.sequencing &&
    current.changeoverTime === step.changeoverTime
  );
}

/** Étape du parcours qui correspond exactement aux réglages fournis, ou null. */
export function findStep(current: StepSettings): KaizenStep | null {
  return KAIZEN_PATH.find((step) => sameSettings(step.settings, current)) ?? null;
}

/** Étape qui suit celle fournie dans le parcours, ou null après la dernière. */
export function nextStep(step: KaizenStep): KaizenStep | null {
  const index = KAIZEN_PATH.indexOf(step);
  return index === -1 ? null : (KAIZEN_PATH[index + 1] ?? null);
}
