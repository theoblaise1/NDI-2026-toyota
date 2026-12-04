/**
 * Panneau du parcours Kaizen : les cinq étapes, chacune sous forme de bouton. Un clic
 * applique l'étape aux réglages ; l'étape qui correspond aux réglages en vigueur est
 * marquée (`aria-current="step"`) et sa leçon est affichée sous la liste, suivie d'un
 * bouton qui mène à l'étape suivante.
 */
import {
  findStep,
  KAIZEN_PATH,
  type KaizenStep,
  nextStep,
  type StepSettings,
} from "../core/kaizen-path";
import { h, icon, setText, type View } from "./dom";

const INTRO =
  "Cinq étapes, un principe à la fois. Choisissez une étape, lancez la production, " +
  "puis comparez les indicateurs avec ceux de l'étape précédente.";

const FREE_SETTINGS =
  "Réglages libres : aucune étape du parcours ne correspond. " +
  "Choisissez une étape pour reprendre le parcours.";

/** Leçon affichée pour des réglages donnés : celle de l'étape reconnue, s'il y en a une. */
export function describeLesson(settings: StepSettings): string {
  const current = findStep(settings);
  if (current === null) {
    return FREE_SETTINGS;
  }
  const position = KAIZEN_PATH.indexOf(current) + 1;
  return `Étape ${position} sur ${KAIZEN_PATH.length} · ${current.title} : ${current.lesson}`;
}

function stepButton(step: KaizenStep, index: number): HTMLButtonElement {
  return h(
    "button",
    { type: "button", class: "kaizen-step", "data-step": step.id },
    h("span", { class: "kaizen-step-number", "aria-hidden": "true" }, String(index + 1)),
    h("span", { class: "kaizen-step-title" }, step.title),
    h("span", { class: "kaizen-step-principle" }, step.principle),
  );
}

/**
 * Crée le panneau du parcours. `onSelect` reçoit l'étape choisie ; `update` reçoit les
 * réglages en vigueur, pour marquer l'étape courante et afficher sa leçon.
 */
export function createKaizenPathPanel(onSelect: (step: KaizenStep) => void): View<StepSettings> {
  const buttons = KAIZEN_PATH.map((step, index) => {
    const button = stepButton(step, index);
    button.addEventListener("click", () => onSelect(step));
    return button;
  });
  const lesson = h("p", { class: "kaizen-lesson", "aria-live": "polite" });
  const next = h("button", { type: "button", class: "kaizen-next", hidden: true });
  let following: KaizenStep | null = null;
  next.addEventListener("click", () => {
    if (following === null) {
      return;
    }
    onSelect(following);
    // Après la dernière étape, le bouton disparaît : le focus revient à l'étape courante.
    if (next.hidden) {
      buttons.find((button) => button.hasAttribute("aria-current"))?.focus();
    }
  });
  return {
    element: h(
      "div",
      { class: "kaizen-path" },
      h("p", { class: "kaizen-intro" }, INTRO),
      h("ol", { class: "kaizen-steps" }, ...buttons.map((button) => h("li", {}, button))),
      lesson,
      next,
    ),
    update(settings) {
      const current = findStep(settings);
      buttons.forEach((button, index) => {
        if (KAIZEN_PATH[index] === current) {
          button.setAttribute("aria-current", "step");
        } else {
          button.removeAttribute("aria-current");
        }
      });
      setText(lesson, describeLesson(settings));
      following = current === null ? null : nextStep(current);
      next.hidden = following === null;
      next.replaceChildren(
        ...(following === null ? [] : [`Étape suivante : ${following.title} `, icon("→")]),
      );
    },
  };
}
