// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { DEFAULT_LINE_CONFIG, type LineConfig, type ModelId } from "../core/model";
import { createSimulation, step } from "../core/simulation";
import { computeYamazumi } from "../core/yamazumi";
import { createYamazumiView, describeYamazumi } from "./yamazumi-view";

/** Les formats français utilisent des espaces insécables : on les normalise pour comparer. */
function plain(text: string | null | undefined): string {
  return (text ?? "").replace(/\s/g, " ");
}

const LEVELED: readonly ModelId[] = ["city", "suv", "city", "hybrid"];
const BATCH: readonly ModelId[] = ["city", "city", "suv", "hybrid"];
const SMED: LineConfig = { ...DEFAULT_LINE_CONFIG, changeoverTime: 0 };

describe("describeYamazumi", () => {
  it("décrit chaque poste avec sa décomposition, son total et sa charge", () => {
    const view = describeYamazumi(computeYamazumi(DEFAULT_LINE_CONFIG, LEVELED));
    const painting = view.rows.find((row) => row.id === "painting");

    expect(view.rows.map((row) => row.label)).toEqual([
      "Emboutissage",
      "Soudure",
      "Peinture",
      "Montage",
      "Contrôle",
    ]);
    expect(painting).toMatchObject({
      detail: "cycle 6,3 + série 2,3",
      total: "8,5 ticks",
      overTakt: true,
    });
    expect(plain(painting?.load)).toBe("106 %");
  });

  it("met la pile la plus haute à l'échelle, avec une marge, et place le takt dessous", () => {
    const view = describeYamazumi(computeYamazumi(DEFAULT_LINE_CONFIG, LEVELED));
    const painting = view.rows.find((row) => row.id === "painting");

    // Échelle : 8,5 × 1,1 = 9,35 ticks.
    expect(painting?.cycleWidth).toBe(66.8);
    expect(painting?.changeoverWidth).toBe(24.1);
    expect(view.taktPosition).toBe(85.6);
  });

  it("garde le takt pour échelle quand toutes les piles sont plus basses", () => {
    const view = describeYamazumi(computeYamazumi(SMED, ["city"]));

    // Échelle : 8 × 1,1 = 8,8 ticks ; le takt est à 1 / 1,1 de la largeur.
    expect(view.taktPosition).toBe(90.9);
  });

  it("nomme les postes qui dépassent le takt, le goulot et l'équilibrage", () => {
    const view = describeYamazumi(computeYamazumi(DEFAULT_LINE_CONFIG, LEVELED));

    expect(plain(view.summary)).toBe(
      "1 poste dépasse le takt de 8,0 ticks : Peinture. Goulot : Peinture (8,5 ticks). Équilibrage de la ligne : 76 %.",
    );
  });

  it("accorde le verdict quand plusieurs postes dépassent le takt", () => {
    const slow: LineConfig = { ...DEFAULT_LINE_CONFIG, taktTime: 5 };
    const view = describeYamazumi(computeYamazumi(slow, BATCH));

    expect(view.summary).toMatch(
      /^3 postes dépassent le takt de 5,0 ticks : Soudure, Peinture, Montage\./,
    );
  });

  it("confirme une ligne qui tient le takt partout", () => {
    const view = describeYamazumi(computeYamazumi(SMED, LEVELED));

    expect(view.summary).toMatch(
      /^Tous les postes tiennent le takt de 8,0 ticks\. Goulot : Peinture/,
    );
    expect(view.rows.every((row) => !row.overTakt)).toBe(true);
  });

  it("le dit quand il n'y a rien à équilibrer", () => {
    const view = describeYamazumi(computeYamazumi(DEFAULT_LINE_CONFIG, []));

    expect(view.summary).toBe("Aucun ordre de fabrication : rien à équilibrer.");
  });
});

describe("createYamazumiView", () => {
  it("dessine un tableau à en-têtes avec une ligne par poste", () => {
    const view = createYamazumiView();
    view.update(createSimulation(DEFAULT_LINE_CONFIG, LEVELED));

    const headers = [...view.element.querySelectorAll("thead th")].map((th) => th.textContent);
    const rows = view.element.querySelectorAll("tbody tr");
    expect(headers).toEqual(["Poste", "Pile (ticks par voiture)", "Total", "Charge / takt"]);
    expect(rows).toHaveLength(5);
    expect(rows[0]?.querySelector("th")?.getAttribute("scope")).toBe("row");
  });

  it("signale un dépassement du takt par un glyphe et un texte, pas seulement la couleur", () => {
    const view = createYamazumiView();
    view.update(createSimulation(DEFAULT_LINE_CONFIG, LEVELED));

    const painting = view.element.querySelector('[data-station="painting"]');
    const welding = view.element.querySelector('[data-station="welding"]');
    expect(painting?.hasAttribute("data-over-takt")).toBe(true);
    expect(plain(painting?.querySelector(".yamazumi-load")?.textContent)).toContain(
      "au-delà du takt",
    );
    expect(welding?.hasAttribute("data-over-takt")).toBe(false);
  });

  it("cache le dessin aux technologies d'assistance et le règle à l'échelle", () => {
    const view = createYamazumiView();
    view.update(createSimulation(DEFAULT_LINE_CONFIG, LEVELED));

    const track = view.element.querySelector<HTMLElement>(
      '[data-station="painting"] .yamazumi-track',
    );
    expect(track?.getAttribute("aria-hidden")).toBe("true");
    expect(track?.style.getPropertyValue("--takt")).toBe("85.6%");
    expect(track?.querySelector<HTMLElement>(".yamazumi-cycle")?.style.width).toBe("66.8%");
  });

  it("affiche le verdict et la légende du dessin", () => {
    const view = createYamazumiView();
    view.update(createSimulation(DEFAULT_LINE_CONFIG, LEVELED));

    expect(view.element.querySelector(".yamazumi-summary")?.textContent).toContain(
      "Goulot : Peinture",
    );
    expect(view.element.querySelector(".yamazumi-legend")?.textContent).toContain("takt");
  });

  it("ne redessine pas à chaque tick, seulement quand la ligne ou les ordres changent", () => {
    const view = createYamazumiView();
    const state = createSimulation(DEFAULT_LINE_CONFIG, LEVELED);
    view.update(state);
    const firstRow = view.element.querySelector("tbody tr");

    view.update(step(state));
    expect(view.element.querySelector("tbody tr")).toBe(firstRow);

    view.update(createSimulation(SMED, LEVELED));
    expect(view.element.querySelector("tbody tr")).not.toBe(firstRow);
    expect(view.element.querySelector(".yamazumi-summary")?.textContent).toMatch(
      /^Tous les postes/,
    );
  });
});
