// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import indexHtml from "../../index.html?raw";
import favicon from "../../public/favicon.svg?raw";

/**
 * Poka-yoke : la page d'entrée porte ce qui ne se voit pas à l'écran mais compte pour
 * les visiteurs (langue, description, aperçu de partage, icône). Un oubli arrête la ligne.
 */
const page = new DOMParser().parseFromString(indexHtml, "text/html");

function attribute(selector: string, name: string): string | null {
  return page.querySelector(selector)?.getAttribute(name) ?? null;
}

describe("index.html", () => {
  it("déclare le français, pour la synthèse vocale et la traduction", () => {
    expect(page.documentElement.lang).toBe("fr");
  });

  it("s'adapte à la largeur des mobiles", () => {
    expect(attribute('meta[name="viewport"]', "content")).toContain("width=device-width");
  });

  it("porte un titre et une description", () => {
    expect(page.title).toBe("Takt — la ligne TPS jouable");
    expect(attribute('meta[name="description"]', "content")?.length).toBeGreaterThan(50);
  });

  it("donne un aperçu de partage complet et pointe vers la démo publique", () => {
    for (const property of ["og:type", "og:title", "og:description", "og:url"]) {
      expect(attribute(`meta[property="${property}"]`, "content")).toBeTruthy();
    }
    expect(attribute('meta[property="og:url"]', "content")).toBe(
      "https://theoblaise1.github.io/NDI-2026-toyota/",
    );
  });

  it("sert une icône SVG relative, qui existe et porte un titre", () => {
    expect(attribute('link[rel="icon"]', "href")).toBe("./favicon.svg");
    expect(favicon).toContain("<title>Takt</title>");
  });

  it("reste utilisable sans JavaScript : un message l'explique", () => {
    expect(page.querySelector("#app noscript")?.textContent).toContain("activez JavaScript");
  });

  it("ne charge que le module de l'application, sans script en ligne", () => {
    const scripts = [...page.querySelectorAll("script")];

    expect(scripts).toHaveLength(1);
    expect(scripts[0]?.getAttribute("type")).toBe("module");
    expect(scripts[0]?.getAttribute("src")).toBe("/src/main.ts");
    expect(scripts[0]?.textContent).toBe("");
  });
});
