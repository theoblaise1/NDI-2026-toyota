import { describe, expect, it } from "vitest";
import {
  formatCount,
  formatDecimal,
  formatInteger,
  formatPercent,
  formatTicks,
  pluralize,
} from "./format";

/** Les formats français utilisent des espaces insécables : on les normalise pour comparer. */
function plain(text: string): string {
  return text.replace(/\s/g, " ");
}

describe("formatInteger", () => {
  it("sépare les milliers à la française", () => {
    expect(plain(formatInteger(1250))).toBe("1 250");
  });

  it("arrondit à l'entier", () => {
    expect(formatInteger(2.6)).toBe("3");
  });
});

describe("formatDecimal", () => {
  it("affiche toujours une décimale, avec une virgule", () => {
    expect(formatDecimal(12.46)).toBe("12,5");
    expect(formatDecimal(3)).toBe("3,0");
  });
});

describe("formatPercent", () => {
  it("exprime un ratio en pourcentage entier", () => {
    expect(plain(formatPercent(0.954))).toBe("95 %");
    expect(plain(formatPercent(1))).toBe("100 %");
  });
});

describe("pluralize", () => {
  it.each([
    [0, "tick"],
    [1, "tick"],
    [1.5, "tick"],
    [2, "ticks"],
    [12, "ticks"],
  ])("accorde la quantité %d en « %s »", (count, expected) => {
    expect(pluralize(count, "tick", "ticks")).toBe(expected);
  });
});

describe("formatCount", () => {
  it("associe la quantité formatée et le mot accordé", () => {
    expect(formatCount(1, "voiture", "voitures")).toBe("1 voiture");
    expect(plain(formatCount(1500, "voiture", "voitures"))).toBe("1 500 voitures");
  });
});

describe("formatTicks", () => {
  it("donne une durée à une décimale, en ticks accordés", () => {
    expect(formatTicks(1.5)).toBe("1,5 tick");
    expect(formatTicks(8)).toBe("8,0 ticks");
    expect(formatTicks(6.25)).toBe("6,3 ticks");
  });
});
