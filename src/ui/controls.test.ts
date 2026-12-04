// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import { countChangeovers, validateDemand } from "../core/heijunka";
import { DEFAULT_LINE_CONFIG } from "../core/model";
import {
  CONTROL_RANGES,
  type ControlsValue,
  createControls,
  DEFAULT_CONTROLS,
  type IntegerRange,
  type NumericField,
  toLineConfig,
  toOrders,
  validateControls,
} from "./controls";

describe("toLineConfig", () => {
  it("reporte les réglages sur la configuration par défaut", () => {
    const config = toLineConfig({
      ...DEFAULT_CONTROLS,
      flow: "pull",
      wipLimit: 4,
      jidoka: true,
      changeoverTime: 1,
      seed: 7,
    });

    expect(config).toEqual({
      ...DEFAULT_LINE_CONFIG,
      flow: "pull",
      wipLimit: 4,
      jidoka: true,
      changeoverTime: 1,
      seed: 7,
    });
  });

  it("ignore la limite d'en-cours en flux poussé, où elle n'a pas d'effet", () => {
    const config = toLineConfig({ ...DEFAULT_CONTROLS, flow: "push", wipLimit: 0 });

    expect(config.wipLimit).toBe(DEFAULT_LINE_CONFIG.wipLimit);
  });
});

describe("toOrders", () => {
  it("lance la demande par lots, modèle après modèle", () => {
    const orders = toOrders(DEFAULT_CONTROLS);

    expect(orders).toHaveLength(16);
    expect(orders.slice(0, 8)).toEqual(Array.from({ length: 8 }, () => "city"));
    expect(countChangeovers(orders)).toBe(2);
  });

  it("mélange les modèles en production lissée", () => {
    const orders = toOrders({ ...DEFAULT_CONTROLS, sequencing: "leveled" });

    expect(orders.slice(0, 4)).toEqual(["city", "suv", "city", "hybrid"]);
    expect(countChangeovers(orders)).toBeGreaterThan(2);
  });
});

describe("validateControls", () => {
  it("accepte les réglages par défaut", () => {
    expect(validateControls(DEFAULT_CONTROLS)).toEqual([]);
  });

  it.each<[string, Partial<ControlsValue>, NumericField]>([
    ["une limite d'en-cours nulle en flux tiré", { flow: "pull", wipLimit: 0 }, "wipLimit"],
    ["un temps de changement de série fractionnaire", { changeoverTime: 1.5 }, "changeoverTime"],
    ["une graine absente", { seed: Number.NaN }, "seed"],
    ["une demande négative", { demand: { city: 8, suv: -2, hybrid: 4 } }, "demand-suv"],
  ])("rattache à son champ l'erreur pour %s", (_, overrides, field) => {
    const errors = validateControls({ ...DEFAULT_CONTROLS, ...overrides });

    expect(errors).toHaveLength(1);
    expect(errors[0]?.field).toBe(field);
  });

  it("reprend les messages du cœur", () => {
    const demand = { city: 8, suv: 4, hybrid: -1 };
    const errors = validateControls({ ...DEFAULT_CONTROLS, demand });

    expect(errors.map(({ message }) => message)).toEqual(validateDemand(demand));
  });

  it("ne valide pas la limite d'en-cours en flux poussé", () => {
    expect(validateControls({ ...DEFAULT_CONTROLS, flow: "push", wipLimit: 0 })).toEqual([]);
  });
});

function mount(initial: ControlsValue = DEFAULT_CONTROLS) {
  const onChange = vi.fn<(value: ControlsValue) => void>();
  const controls = createControls(initial, onChange);
  const { element } = controls;
  document.body.replaceChildren(element);
  const find = <T extends Element>(selector: string): T => {
    const found = element.querySelector<T>(selector);
    if (found === null) {
      throw new Error(`Élément introuvable : ${selector}`);
    }
    return found;
  };
  return { form: element, controls, onChange, find };
}

function edit(input: HTMLInputElement, value: string): void {
  input.value = value;
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

function check(input: HTMLInputElement, checked = true): void {
  input.checked = checked;
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

function lastValue(onChange: ReturnType<typeof mount>["onChange"]): ControlsValue | undefined {
  return onChange.mock.lastCall?.[0];
}

describe("createControls", () => {
  it("regroupe les réglages dans des groupes légendés", () => {
    const { form } = mount();
    const legends = [...form.querySelectorAll("fieldset > legend")].map(
      (legend) => legend.textContent,
    );

    expect(legends).toEqual([
      "Mode de flux",
      "Qualité",
      "Séquencement",
      "Demande client (voitures par modèle)",
    ]);
  });

  it("donne un libellé à chaque champ", () => {
    const { form } = mount();
    const inputs = [...form.querySelectorAll("input")];

    expect(inputs).toHaveLength(11);
    for (const input of inputs) {
      expect(input.labels?.length ?? 0).toBeGreaterThan(0);
    }
  });

  it("présente les valeurs initiales", () => {
    const { find } = mount();

    expect(find<HTMLInputElement>('input[value="push"]').checked).toBe(true);
    expect(find<HTMLInputElement>('input[value="batch"]').checked).toBe(true);
    expect(find<HTMLInputElement>('input[type="checkbox"]').checked).toBe(false);
    expect(find<HTMLInputElement>("#takt-demand-city").value).toBe("8");
    expect(find<HTMLInputElement>("#takt-seed").value).toBe(String(DEFAULT_LINE_CONFIG.seed));
  });

  it.each<[string, IntegerRange]>([
    ["#takt-wipLimit", CONTROL_RANGES.wipLimit],
    ["#takt-changeoverTime", CONTROL_RANGES.changeoverTime],
    ["#takt-demand-suv", CONTROL_RANGES.demand],
  ])("borne %s avec les plages imposées aussi aux liens partagés", (selector, range) => {
    const input = mount().find<HTMLInputElement>(selector);

    expect([input.min, input.max]).toEqual([String(range.min), String(range.max)]);
  });

  it("n'active la limite d'en-cours qu'en flux tiré", () => {
    const { find, onChange } = mount();
    const wipLimit = find<HTMLInputElement>("#takt-wipLimit");

    expect(wipLimit.disabled).toBe(true);
    check(find('input[value="pull"]'));
    expect(wipLimit.disabled).toBe(false);
    expect(lastValue(onChange)?.flow).toBe("pull");
  });

  it("transmet les réglages valides à chaque saisie", () => {
    const { find, onChange } = mount();
    check(find('input[type="checkbox"]'));
    check(find('input[value="leveled"]'));
    edit(find("#takt-demand-hybrid"), "6");

    expect(onChange).toHaveBeenCalledTimes(3);
    expect(lastValue(onChange)).toEqual({
      ...DEFAULT_CONTROLS,
      jidoka: true,
      sequencing: "leveled",
      demand: { city: 8, suv: 4, hybrid: 6 },
    });
  });

  it("affiche le temps de changement de série dans la sortie liée au curseur", () => {
    const { find } = mount();
    const range = find<HTMLInputElement>("#takt-changeoverTime");
    const output = find<HTMLOutputElement>("output");

    expect(range.type).toBe("range");
    expect(output.getAttribute("for")).toBe(range.id);
    expect(output.textContent).toBe("3 ticks");
    edit(range, "1");
    expect(output.textContent).toBe("1 tick");
  });

  it("relie l'aide et l'erreur d'un champ par aria-describedby", () => {
    const { find } = mount();
    const describedBy = find("#takt-wipLimit").getAttribute("aria-describedby");

    expect(describedBy).toBe("takt-wipLimit-hint takt-wipLimit-error");
    expect(find("#takt-wipLimit-hint").textContent).toBe("Utilisée en flux tiré uniquement.");
    expect(find("#takt-demand-city").getAttribute("aria-describedby")).toBe(
      "takt-demand-city-error",
    );
  });

  it("signale une saisie invalide sans la transmettre, puis l'efface une fois corrigée", () => {
    const { find, onChange } = mount();
    const suv = find<HTMLInputElement>("#takt-demand-suv");
    const error = find("#takt-demand-suv-error");

    edit(suv, "-2");
    expect(suv.getAttribute("aria-invalid")).toBe("true");
    expect(error.textContent).toBe(validateDemand({ city: 0, suv: -2, hybrid: 0 }).join(" "));
    expect(error.getAttribute("aria-live")).toBe("polite");
    expect(onChange).not.toHaveBeenCalled();

    edit(suv, "2");
    expect(suv.getAttribute("aria-invalid")).toBe("false");
    expect(error.textContent).toBe("");
    expect(lastValue(onChange)?.demand.suv).toBe(2);
  });

  it("refuse un champ laissé vide", () => {
    const { find, onChange } = mount();
    edit(find("#takt-seed"), "  ");

    expect(find("#takt-seed-error").textContent).toBe("La graine doit être un entier.");
    expect(onChange).not.toHaveBeenCalled();
  });

  it("efface l'erreur d'en-cours en repassant en flux poussé", () => {
    const { find, onChange } = mount({ ...DEFAULT_CONTROLS, flow: "pull" });
    const wipLimit = find<HTMLInputElement>("#takt-wipLimit");

    edit(wipLimit, "0");
    expect(wipLimit.getAttribute("aria-invalid")).toBe("true");
    check(find('input[value="push"]'));
    expect(wipLimit.getAttribute("aria-invalid")).toBe("false");
    expect(lastValue(onChange)?.flow).toBe("push");
  });

  it("affiche dès le montage les erreurs de réglages initiaux invalides", () => {
    const { find } = mount({ ...DEFAULT_CONTROLS, demand: { city: -1, suv: 4, hybrid: 4 } });

    expect(find("#takt-demand-city").getAttribute("aria-invalid")).toBe("true");
  });

  it("garde le choix initial si aucun bouton radio n'est coché", () => {
    const { find, onChange } = mount();
    check(find('input[value="push"]'), false);

    expect(lastValue(onChange)?.flow).toBe("push");
  });

  it("empêche l'envoi du formulaire", () => {
    const { form } = mount();
    const submit = new Event("submit", { cancelable: true });
    form.dispatchEvent(submit);

    expect(submit.defaultPrevented).toBe(true);
  });
});

describe("Controls.set et Controls.value", () => {
  const target: ControlsValue = {
    flow: "pull",
    wipLimit: 3,
    jidoka: true,
    sequencing: "leveled",
    changeoverTime: 0,
    demand: { city: 5, suv: 3, hybrid: 2 },
    seed: 42,
  };

  it("lit les réglages saisis", () => {
    const { controls } = mount();

    expect(controls.value()).toEqual(DEFAULT_CONTROLS);
  });

  it("réécrit chaque champ du formulaire et transmet les nouveaux réglages", () => {
    const { controls, find, onChange } = mount();
    controls.set(target);

    expect(controls.value()).toEqual(target);
    expect(find<HTMLInputElement>('input[value="pull"]').checked).toBe(true);
    expect(find<HTMLInputElement>('input[value="push"]').checked).toBe(false);
    expect(find<HTMLInputElement>("#takt-wipLimit").disabled).toBe(false);
    expect(find("output").textContent).toBe("0 tick");
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(lastValue(onChange)).toEqual(target);
  });

  it("affiche les erreurs de réglages invalides sans les transmettre", () => {
    const { controls, find, onChange } = mount();
    controls.set({ ...target, demand: { city: -1, suv: 3, hybrid: 2 } });

    expect(find("#takt-demand-city").getAttribute("aria-invalid")).toBe("true");
    expect(onChange).not.toHaveBeenCalled();
  });
});
