// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { clear, h, icon, setText, visuallyHidden } from "./dom";

describe("h", () => {
  it("crée l'élément demandé avec ses attributs texte et numériques", () => {
    const input = h("input", { type: "number", min: 0, "aria-describedby": "aide" });

    expect(input).toBeInstanceOf(HTMLInputElement);
    expect(input.getAttribute("type")).toBe("number");
    expect(input.getAttribute("min")).toBe("0");
    expect(input.getAttribute("aria-describedby")).toBe("aide");
  });

  it("pose les attributs booléens vrais et omet les faux", () => {
    const input = h("input", { checked: true, disabled: false });

    expect(input.getAttribute("checked")).toBe("");
    expect(input.hasAttribute("disabled")).toBe(false);
  });

  it("ajoute les enfants dans l'ordre sans jamais interpréter le texte comme du HTML", () => {
    const strong = h("strong", {}, "gras");
    const paragraph = h("p", {}, "<img src=x onerror=alert(1)>", strong);

    expect(paragraph.childNodes).toHaveLength(2);
    expect(paragraph.querySelector("img")).toBeNull();
    expect(paragraph.textContent).toBe("<img src=x onerror=alert(1)>gras");
    expect(paragraph.lastChild).toBe(strong);
  });

  it("crée un élément nu sans attributs ni enfants", () => {
    const div = h("div");

    expect(div.attributes).toHaveLength(0);
    expect(div.childNodes).toHaveLength(0);
  });
});

describe("clear", () => {
  it("retire tous les enfants", () => {
    const list = h("ul", {}, h("li", {}, "un"), h("li", {}, "deux"));
    clear(list);

    expect(list.childNodes).toHaveLength(0);
  });
});

describe("setText", () => {
  it("remplace le texte quand il change", () => {
    const paragraph = h("p", {}, "avant");
    setText(paragraph, "après");

    expect(paragraph.textContent).toBe("après");
  });

  it("conserve le nœud texte existant quand le texte est identique", () => {
    const paragraph = h("p", {}, "identique");
    const original = paragraph.firstChild;
    setText(paragraph, "identique");

    expect(paragraph.firstChild).toBe(original);
  });
});

describe("icon", () => {
  it("crée un glyphe décoratif masqué aux technologies d'assistance, en présentation texte", () => {
    const glyph = icon("⚠");

    expect(glyph.getAttribute("aria-hidden")).toBe("true");
    expect(glyph.className).toBe("icon");
    expect(glyph.textContent).toBe("⚠\uFE0E");
  });
});

describe("visuallyHidden", () => {
  it("crée un texte réservé aux lecteurs d'écran", () => {
    const hidden = visuallyHidden("après Soudure");

    expect(hidden.className).toBe("visually-hidden");
    expect(hidden.textContent).toBe("après Soudure");
  });
});
