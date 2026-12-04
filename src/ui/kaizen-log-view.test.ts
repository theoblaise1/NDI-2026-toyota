// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import type { RunRecord } from "../core/kaizen-log";
import { computeKpis, type Kpis } from "../core/kpi";
import { DEFAULT_LINE_CONFIG } from "../core/model";
import { createSimulation } from "../core/simulation";
import { createKaizenLogView, describeLog, describeVerdict } from "./kaizen-log-view";

const BASE_KPIS: Kpis = computeKpis(createSimulation(DEFAULT_LINE_CONFIG, ["city"]));

/** Les formats français utilisent des espaces insécables : on les normalise pour comparer. */
function plain(text: string | null | undefined): string {
  return (text ?? "").replace(/\s/g, " ");
}

function run(label: string, ticks: number, kpis: Partial<Kpis>): RunRecord {
  return { label, ticks, kpis: { ...BASE_KPIS, ...kpis } };
}

const OLD_LINE = run("La ligne à l'ancienne", 129, {
  averageLeadTime: 45.5,
  firstPassYield: 0.8125,
  escapedDefects: 1,
  reworks: 2,
});

const PULL = run("Flux tiré", 129, {
  averageLeadTime: 38.2,
  firstPassYield: 0.875,
  escapedDefects: 1,
  reworks: 3,
});

describe("describeLog", () => {
  it("numérote les essais et met chaque indicateur en forme", () => {
    const [first] = describeLog([OLD_LINE]);

    expect(first?.label).toBe("1. La ligne à l'ancienne");
    expect(first?.cells.map((cell) => plain(cell.value))).toEqual([
      "129 ticks",
      "45,5 ticks",
      "81 %",
      "1",
      "2",
    ]);
  });

  it("ne donne aucune tendance au premier essai", () => {
    const [first] = describeLog([OLD_LINE, PULL]);

    expect(first?.cells.every((cell) => cell.trend === null)).toBe(true);
  });

  it("compare chaque essai suivant au précédent", () => {
    const [, second] = describeLog([OLD_LINE, PULL]);

    expect(second?.cells.map((cell) => cell.trend)).toEqual([
      "same",
      "better",
      "better",
      "same",
      "worse",
    ]);
  });
});

describe("describeVerdict", () => {
  it("explique comment remplir un bilan vide", () => {
    expect(describeVerdict([])).toMatch(/^Aucune production terminée pour l'instant\./);
  });

  it("invite à relancer après un premier essai", () => {
    expect(describeVerdict(describeLog([OLD_LINE]))).toMatch(/^Changez de réglages ou d'étape/);
  });

  it("compte les progrès, les reculs et les indicateurs stables du dernier essai", () => {
    expect(describeVerdict(describeLog([OLD_LINE, PULL]))).toBe(
      "Dernier essai face au précédent : 2 indicateurs en progrès, 1 en recul, 2 stables.",
    );
  });

  it("accorde au singulier", () => {
    const worse = run("Heijunka", 175, { ...PULL.kpis });

    expect(describeVerdict(describeLog([PULL, worse]))).toBe(
      "Dernier essai face au précédent : 0 indicateur en progrès, 1 en recul, 4 stables.",
    );
  });
});

describe("createKaizenLogView", () => {
  function mount() {
    const onClear = vi.fn<() => void>();
    const view = createKaizenLogView(onClear);
    document.body.replaceChildren(view.element);
    return { view, onClear };
  }

  it("cache le tableau et le bouton tant que le bilan est vide", () => {
    const { view } = mount();
    view.update([]);

    expect(view.element.querySelector<HTMLElement>(".kaizen-log-scroll")?.hidden).toBe(true);
    expect(view.element.querySelector<HTMLButtonElement>(".kaizen-log-clear")?.hidden).toBe(true);
    expect(view.element.querySelector(".kaizen-log-verdict")?.textContent).toMatch(/^Aucune/);
  });

  it("dessine un tableau à en-têtes, une ligne par essai", () => {
    const { view } = mount();
    view.update([OLD_LINE, PULL]);

    const headers = [...view.element.querySelectorAll("thead th")].map((th) => th.textContent);
    const rowHeaders = [...view.element.querySelectorAll("tbody th[scope='row']")];
    expect(headers).toEqual([
      "Essai",
      "Durée totale",
      "Délai moyen",
      "Rendement premier passage",
      "Défauts livrés",
      "Retouches",
    ]);
    expect(rowHeaders.map((th) => th.textContent)).toEqual([
      "1. La ligne à l'ancienne",
      "2. Flux tiré",
    ]);
    expect(view.element.querySelector<HTMLElement>(".kaizen-log-scroll")?.hidden).toBe(false);
  });

  it("dit la tendance en texte, pas seulement par un glyphe", () => {
    const { view } = mount();
    view.update([OLD_LINE, PULL]);

    const cell = view.element.querySelector('tbody tr:last-child [data-metric="lead-time"]');
    expect(cell?.getAttribute("data-trend")).toBe("better");
    expect(plain(cell?.textContent)).toBe("38,2 ticks ✔︎, en progrès");
    expect(cell?.querySelector(".icon")?.getAttribute("aria-hidden")).toBe("true");
  });

  it("annonce le verdict poliment", () => {
    const { view } = mount();
    view.update([OLD_LINE, PULL]);

    const verdict = view.element.querySelector(".kaizen-log-verdict");
    expect(verdict?.getAttribute("aria-live")).toBe("polite");
    expect(verdict?.textContent).toMatch(/^Dernier essai face au précédent/);
  });

  it("efface le bilan à la demande", () => {
    const { view, onClear } = mount();
    view.update([OLD_LINE]);
    view.element.querySelector<HTMLButtonElement>(".kaizen-log-clear")?.click();

    expect(onClear).toHaveBeenCalledTimes(1);
  });
});
