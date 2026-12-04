// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import { KAIZEN_PATH, type KaizenStep, type StepSettings } from "../core/kaizen-path";
import { createKaizenPathPanel, describeLesson } from "./kaizen-path-panel";

function settingsOf(id: string): StepSettings {
  const step = KAIZEN_PATH.find((candidate) => candidate.id === id);
  if (step === undefined) {
    throw new Error(`Étape introuvable : ${id}`);
  }
  return step.settings;
}

function mount() {
  const onSelect = vi.fn<(step: KaizenStep) => void>();
  const panel = createKaizenPathPanel(onSelect);
  document.body.replaceChildren(panel.element);
  const buttons = [...panel.element.querySelectorAll<HTMLButtonElement>(".kaizen-step")];
  return { panel, onSelect, buttons };
}

describe("describeLesson", () => {
  it("situe l'étape reconnue dans le parcours et donne sa leçon", () => {
    expect(describeLesson(settingsOf("jidoka"))).toMatch(
      /^Étape 3 sur 5 · Jidoka : Chaque défaut tire un andon/,
    );
  });

  it("invite à reprendre le parcours quand les réglages sont libres", () => {
    expect(describeLesson({ ...settingsOf("smed"), changeoverTime: 2 })).toMatch(
      /^Réglages libres : aucune étape du parcours ne correspond\./,
    );
  });
});

describe("createKaizenPathPanel", () => {
  it("présente les cinq étapes dans une liste ordonnée de boutons", () => {
    const { panel, buttons } = mount();

    expect(panel.element.querySelectorAll("ol > li > button")).toHaveLength(5);
    expect(
      buttons.map((button) => button.querySelector(".kaizen-step-title")?.textContent),
    ).toEqual(KAIZEN_PATH.map((step) => step.title));
    expect(buttons.every((button) => button.type === "button")).toBe(true);
  });

  it("transmet l'étape choisie au clic", () => {
    const { buttons, onSelect } = mount();
    buttons[3]?.click();

    expect(onSelect).toHaveBeenCalledWith(KAIZEN_PATH[3]);
  });

  it("marque l'étape courante et affiche sa leçon", () => {
    const { panel, buttons } = mount();
    panel.update(settingsOf("flux-tire"));

    expect(buttons.map((button) => button.getAttribute("aria-current"))).toEqual([
      null,
      "step",
      null,
      null,
      null,
    ]);
    expect(panel.element.querySelector(".kaizen-lesson")?.textContent).toMatch(
      /^Étape 2 sur 5 · Flux tiré/,
    );
  });

  it("ne marque plus aucune étape quand les réglages deviennent libres", () => {
    const { panel, buttons } = mount();
    panel.update(settingsOf("smed"));
    panel.update({ ...settingsOf("smed"), wipLimit: 4 });

    expect(buttons.some((button) => button.hasAttribute("aria-current"))).toBe(false);
    expect(panel.element.querySelector(".kaizen-lesson")?.textContent).toMatch(/^Réglages libres/);
  });

  it("annonce la leçon poliment aux lecteurs d'écran", () => {
    const { panel } = mount();

    expect(panel.element.querySelector(".kaizen-lesson")?.getAttribute("aria-live")).toBe("polite");
  });
});

describe("bouton Étape suivante", () => {
  function nextButton(panel: ReturnType<typeof mount>["panel"]): HTMLButtonElement {
    const button = panel.element.querySelector<HTMLButtonElement>(".kaizen-next");
    if (button === null) {
      throw new Error("Bouton Étape suivante introuvable");
    }
    return button;
  }

  it("nomme l'étape suivante, la flèche restant décorative", () => {
    const { panel } = mount();
    panel.update(settingsOf("depart"));
    const next = nextButton(panel);

    expect(next.hidden).toBe(false);
    expect(next.textContent).toBe("Étape suivante : Flux tiré →︎");
    expect(next.querySelector(".icon")?.getAttribute("aria-hidden")).toBe("true");
  });

  it("transmet l'étape suivante au clic", () => {
    const { panel, onSelect } = mount();
    panel.update(settingsOf("jidoka"));
    nextButton(panel).click();

    expect(onSelect).toHaveBeenCalledWith(KAIZEN_PATH[3]);
  });

  it("disparaît après la dernière étape et avec des réglages libres", () => {
    const { panel } = mount();

    panel.update(settingsOf("smed"));
    expect(nextButton(panel).hidden).toBe(true);
    expect(nextButton(panel).textContent).toBe("");

    panel.update({ ...settingsOf("depart"), changeoverTime: 1 });
    expect(nextButton(panel).hidden).toBe(true);
  });

  it("rend le focus à l'étape courante quand il disparaît sous le focus", () => {
    const onSelect = vi.fn<(step: KaizenStep) => void>();
    const panel = createKaizenPathPanel((step) => {
      onSelect(step);
      panel.update(step.settings);
    });
    document.body.replaceChildren(panel.element);
    panel.update(settingsOf("heijunka"));
    const next = nextButton(panel);
    next.focus();
    next.click();

    expect(next.hidden).toBe(true);
    expect(document.activeElement?.getAttribute("data-step")).toBe("smed");
  });

  it("ne fait rien tant qu'aucune étape n'est reconnue", () => {
    const { panel, onSelect } = mount();
    nextButton(panel).click();

    expect(onSelect).not.toHaveBeenCalled();
  });
});
