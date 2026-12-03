// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { APP_INTRO, APP_TAGLINE, APP_TITLE, mountApp } from "./app";
import { DEFAULT_DELAY } from "./ui/player";

function mount(): HTMLElement {
  const root = document.createElement("main");
  document.body.replaceChildren(root);
  mountApp(root);
  return root;
}

function text(root: HTMLElement, selector: string): string {
  return root.querySelector(selector)?.textContent ?? "";
}

function press(target: EventTarget, key: string): void {
  target.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
}

function edit(root: HTMLElement, selector: string, update: (input: HTMLInputElement) => void) {
  const input = root.querySelector<HTMLInputElement>(selector);
  if (input === null) {
    throw new Error(`Champ introuvable : ${selector}`);
  }
  update(input);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

describe("mountApp", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("affiche le titre, l'accroche et l'introduction", () => {
    const root = mount();

    expect(root.querySelectorAll("h1")).toHaveLength(1);
    expect(text(root, "h1")).toBe(APP_TITLE);
    expect(text(root, ".app-tagline")).toBe(APP_TAGLINE);
    expect(text(root, ".app-intro")).toBe(APP_INTRO);
  });

  it("compose des sections nommées par leur titre", () => {
    const root = mount();
    const titles = [...root.querySelectorAll("section")].map((section) => {
      const headingId = section.getAttribute("aria-labelledby") ?? "";
      return root.querySelector(`#${headingId}`)?.textContent;
    });

    expect(titles).toEqual([
      "La ligne de production",
      "Réglages",
      "Indicateurs",
      "Journal des événements",
    ]);
  });

  it("affiche dès le montage la ligne au repos, ses indicateurs et le lecteur", () => {
    const root = mount();

    expect(root.querySelectorAll(".station")).toHaveLength(5);
    expect(root.querySelectorAll(".kpi")).toHaveLength(10);
    expect(text(root, ".player-clock")).toBe("Tick 0 · 0 / 16 voitures livrées");
    expect(text(root, '[role="status"]')).toBe("Prêt : lancez la production.");
  });

  it("joue la production au clavier et met toutes les vues à jour", () => {
    const root = mount();
    press(root, " ");
    vi.advanceTimersByTime(DEFAULT_DELAY * 30);

    expect(text(root, ".player-clock")).toMatch(/^Tick 30 · /);
    expect(root.querySelector('[aria-pressed="true"]')).not.toBeNull();
    expect(root.querySelectorAll(".event").length).toBeGreaterThan(0);
    expect(text(root, '[data-kpi="bottleneck"] .kpi-value')).not.toBe("Aucun");
  });

  it("recrée la simulation quand les réglages changent", () => {
    const root = mount();
    press(root, "n");
    press(root, "n");
    edit(root, 'input[value="pull"]', (input) => {
      input.checked = true;
    });

    expect(text(root, ".player-clock")).toBe("Tick 0 · 0 / 16 voitures livrées");
    expect(text(root, ".buffer-text")).toContain("cartes kanban");
  });

  it("garde la simulation en cours quand une saisie est invalide", () => {
    const root = mount();
    press(root, "n");
    edit(root, "#takt-demand-city", (input) => {
      input.value = "-1";
    });

    expect(text(root, ".player-clock")).toMatch(/^Tick 1 · /);
    expect(text(root, "#takt-demand-city-error")).not.toBe("");
  });

  it("remplace le contenu existant et démonte le montage précédent", () => {
    const root = document.createElement("main");
    root.textContent = "ancien contenu";
    mountApp(root);
    press(root, " ");
    mountApp(root);
    press(root, "n");

    expect(root.querySelectorAll("header")).toHaveLength(1);
    expect(root.textContent).not.toContain("ancien contenu");
    expect(vi.getTimerCount()).toBe(0);
    expect(text(root, ".player-clock")).toMatch(/^Tick 1 · /);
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
