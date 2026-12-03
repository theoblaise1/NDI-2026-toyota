// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { APP_TAGLINE, APP_TITLE, mountApp } from "./app";

describe("mountApp", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
  });

  it("affiche le titre et l'accroche dans la racine", () => {
    const root = document.createElement("main");
    mountApp(root);

    expect(root.querySelector("h1")?.textContent).toBe(APP_TITLE);
    expect(root.querySelector(".app-tagline")?.textContent).toBe(APP_TAGLINE);
  });

  it("remplace le contenu existant au lieu de l'empiler", () => {
    const root = document.createElement("main");
    root.textContent = "ancien contenu";
    mountApp(root);
    mountApp(root);

    expect(root.querySelectorAll("header")).toHaveLength(1);
    expect(root.textContent).not.toContain("ancien contenu");
  });
});

describe("main", () => {
  it("monte l'application quand #app est présent", async () => {
    vi.resetModules();
    document.body.innerHTML = '<main id="app"></main>';
    await import("./main");

    expect(document.querySelector("#app h1")?.textContent).toBe(APP_TITLE);
  });

  it("ne fait rien sans élément #app", async () => {
    vi.resetModules();
    document.body.innerHTML = "";
    await import("./main");

    expect(document.querySelector("h1")).toBeNull();
  });
});
