// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  APP_INTRO,
  APP_TAGLINE,
  APP_TITLE,
  type AppOptions,
  describeRun,
  mountApp,
  type PageHistory,
  unmountApp,
} from "./app";
import { encodeControls } from "./share/state-codec";
import { type ControlsValue, DEFAULT_CONTROLS } from "./ui/controls";
import { DEFAULT_DELAY } from "./ui/player";

const PAGE_URL = "https://exemple.test/takt/";
const PULL_CONTROLS: ControlsValue = { ...DEFAULT_CONTROLS, flow: "pull" };

/** Page factice : son adresse (avec un éventuel fragment) et un historique espion. */
function fakePage(controls?: ControlsValue) {
  const hash = controls === undefined ? "" : `#${encodeControls(controls)}`;
  return {
    location: { hash, href: `${PAGE_URL}${hash}` },
    history: { replaceState: vi.fn<PageHistory["replaceState"]>() },
  };
}

/** Racines montées par le test en cours, démontées après chaque test. */
const mounted: HTMLElement[] = [];

/** Crée une racine attachée à la page, comme `<main id="app">`. */
function attachedRoot(): HTMLElement {
  const root = document.createElement("main");
  document.body.replaceChildren(root);
  mounted.push(root);
  return root;
}

function mount(options: AppOptions = fakePage()): HTMLElement {
  const root = attachedRoot();
  mountApp(root, options);
  return root;
}

function text(root: HTMLElement, selector: string): string {
  return root.querySelector(selector)?.textContent ?? "";
}

function sharedLink(root: HTMLElement): string {
  return root.querySelector<HTMLInputElement>("#takt-share-url")?.value ?? "";
}

function rowHeaders(root: HTMLElement): (string | null)[] {
  return [...root.querySelectorAll(".kaizen-log tbody th")].map((th) => th.textContent);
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

describe("describeRun", () => {
  it("nomme l'étape du parcours reproduite par les réglages", () => {
    expect(describeRun(DEFAULT_CONTROLS)).toBe("La ligne à l'ancienne");
  });

  it("signale une graine ou une demande différente des valeurs par défaut", () => {
    expect(
      describeRun({ ...PULL_CONTROLS, seed: 42, demand: { city: 5, suv: 3, hybrid: 2 } }),
    ).toBe("Réglages libres · graine 42 · demande 5/3/2");
    expect(describeRun({ ...DEFAULT_CONTROLS, demand: { city: 8, suv: 4, hybrid: 5 } })).toBe(
      "La ligne à l'ancienne · demande 8/4/5",
    );
  });
});

describe("mountApp", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
    window.history.replaceState(null, "", "/");
    vi.useFakeTimers();
  });

  afterEach(() => {
    for (const root of mounted.splice(0)) {
      unmountApp(root);
    }
    vi.useRealTimers();
  });

  it("affiche le titre, l'accroche et l'introduction", () => {
    const root = mount();

    expect(root.querySelectorAll("h1")).toHaveLength(1);
    expect(text(root, "h1")).toBe(APP_TITLE);
    expect(text(root, ".app-tagline")).toBe(APP_TAGLINE);
    expect(text(root, ".app-intro")).toBe(APP_INTRO);
    expect(APP_INTRO).toContain("parcours Kaizen");
    expect(APP_INTRO).toContain("bilan");
  });

  it("compose des sections nommées par leur titre", () => {
    const root = mount();
    const titles = [...root.querySelectorAll("section")].map((section) => {
      const headingId = section.getAttribute("aria-labelledby") ?? "";
      return root.querySelector(`#${headingId}`)?.textContent;
    });

    expect(titles).toEqual([
      "La ligne de production",
      "Parcours Kaizen",
      "Réglages",
      "Indicateurs",
      "Équilibrage des postes (Yamazumi)",
      "Journal des événements",
      "Bilan Kaizen",
      "Partager cette ligne",
    ]);
  });

  it("affiche dès le montage la ligne au repos, ses indicateurs et le lecteur", () => {
    const root = mount();

    expect(root.querySelectorAll(".station")).toHaveLength(5);
    expect(root.querySelectorAll(".kpi")).toHaveLength(10);
    expect(root.querySelectorAll(".yamazumi-row")).toHaveLength(5);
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

  it("répond aux raccourcis dès le chargement, focus sur la page", () => {
    const root = mount();
    press(document.body, " ");
    vi.advanceTimersByTime(DEFAULT_DELAY * 3);

    expect(text(root, ".player-clock")).toMatch(/^Tick 3 · /);
  });

  it("démonte la lecture et les raccourcis", () => {
    const root = mount();
    press(document.body, " ");
    unmountApp(root);
    press(document.body, "n");

    expect(vi.getTimerCount()).toBe(0);
    expect(text(root, ".player-clock")).toBe("Tick 0 · 0 / 16 voitures livrées");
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

  it("recalcule le Yamazumi : le lissage surcharge la peinture tant que le SMED n'est pas fait", () => {
    const root = mount();
    expect(text(root, ".yamazumi-summary")).toMatch(/^Tous les postes tiennent le takt/);

    edit(root, 'input[value="leveled"]', (input) => {
      input.checked = true;
    });
    expect(text(root, ".yamazumi-summary")).toMatch(
      /^1 poste dépasse le takt de 8,0 ticks : Peinture./,
    );

    edit(root, "#takt-changeoverTime", (input) => {
      input.value = "0";
    });
    expect(text(root, ".yamazumi-summary")).toMatch(/^Tous les postes tiennent le takt/);
  });

  it("applique une étape du parcours Kaizen aux réglages, à la ligne et au lien", () => {
    const page = fakePage();
    const root = mount(page);
    press(root, "n");
    root.querySelector<HTMLButtonElement>('[data-step="smed"]')?.click();

    expect(text(root, ".player-clock")).toBe("Tick 0 · 0 / 16 voitures livrées");
    expect(root.querySelector<HTMLInputElement>('input[value="leveled"]')?.checked).toBe(true);
    expect(root.querySelector<HTMLInputElement>("#takt-changeoverTime")?.value).toBe("0");
    expect(root.querySelector('[data-step="smed"]')?.getAttribute("aria-current")).toBe("step");
    expect(text(root, ".kaizen-lesson")).toMatch(/^Étape 5 sur 5 · SMED/);
    expect(text(root, ".yamazumi-summary")).toMatch(/^Tous les postes tiennent le takt/);
    expect(sharedLink(root)).toContain("s=leveled");
  });

  it("avance d'une étape avec le bouton Étape suivante", () => {
    const root = mount();
    root.querySelector<HTMLButtonElement>(".kaizen-next")?.click();

    expect(root.querySelector<HTMLInputElement>('input[value="pull"]')?.checked).toBe(true);
    expect(text(root, ".kaizen-lesson")).toMatch(/^Étape 2 sur 5 · Flux tiré/);
    expect(text(root, ".kaizen-next")).toMatch(/^Étape suivante : Jidoka/);
  });

  it("reconnaît dès le montage l'étape de départ du parcours", () => {
    const root = mount();

    expect(root.querySelector('[data-step="depart"]')?.getAttribute("aria-current")).toBe("step");
  });

  it("inscrit chaque production terminée au bilan Kaizen et mesure le progrès", () => {
    const root = mount();
    expect(text(root, ".kaizen-log-verdict")).toMatch(/^Aucune production terminée/);

    press(root, " ");
    vi.advanceTimersByTime(DEFAULT_DELAY * 400);
    press(root, "n");
    expect(rowHeaders(root)).toEqual(["1. La ligne à l'ancienne"]);

    root.querySelector<HTMLButtonElement>('[data-step="flux-tire"]')?.click();
    press(root, " ");
    vi.advanceTimersByTime(DEFAULT_DELAY * 400);
    expect(rowHeaders(root)).toEqual(["1. La ligne à l'ancienne", "2. Flux tiré"]);
    expect(
      root
        .querySelector('.kaizen-log tbody tr:last-child [data-metric="lead-time"]')
        ?.getAttribute("data-trend"),
    ).toBe("better");

    root.querySelector<HTMLButtonElement>(".kaizen-log-clear")?.click();
    expect(rowHeaders(root)).toEqual([]);
  });

  it("nomme « Réglages libres » un essai hors du parcours", () => {
    const root = mount(fakePage({ ...DEFAULT_CONTROLS, seed: 7, changeoverTime: 1 }));
    press(root, " ");
    vi.advanceTimersByTime(DEFAULT_DELAY * 400);

    expect(rowHeaders(root)).toEqual(["1. Réglages libres · graine 7"]);
  });

  it("garde la simulation en cours et l'URL quand une saisie est invalide", () => {
    const page = fakePage();
    const root = mount(page);
    press(root, "n");
    edit(root, "#takt-demand-city", (input) => {
      input.value = "-1";
    });

    expect(text(root, ".player-clock")).toMatch(/^Tick 1 · /);
    expect(text(root, "#takt-demand-city-error")).not.toBe("");
    expect(page.history.replaceState).toHaveBeenCalledTimes(1);
  });

  it("rouvre la ligne avec les réglages du lien", () => {
    const root = mount(fakePage(PULL_CONTROLS));

    expect(root.querySelector<HTMLInputElement>('input[value="pull"]')?.checked).toBe(true);
    expect(text(root, ".buffer-text")).toContain("cartes kanban");
    expect(sharedLink(root)).toBe(`${PAGE_URL}#${encodeControls(PULL_CONTROLS)}`);
  });

  it("inscrit chaque réglage valide dans l'URL et dans le lien à partager", () => {
    const page = fakePage();
    const root = mount(page);
    edit(root, 'input[value="pull"]', (input) => {
      input.checked = true;
    });
    const fragment = `#${encodeControls(PULL_CONTROLS)}`;

    expect(page.history.replaceState).toHaveBeenLastCalledWith(null, "", fragment);
    expect(sharedLink(root)).toBe(`${PAGE_URL}${fragment}`);
    expect(root.querySelector(".panel-share svg[role='img']")).not.toBeNull();
  });

  it("lit et réécrit par défaut l'URL de la fenêtre", () => {
    window.history.replaceState(null, "", `#${encodeControls(PULL_CONTROLS)}`);
    const root = attachedRoot();
    mountApp(root);
    edit(root, "#takt-seed", (input) => {
      input.value = "7";
    });

    expect(window.location.hash).toBe(`#${encodeControls({ ...PULL_CONTROLS, seed: 7 })}`);
    expect(sharedLink(root)).toBe(window.location.href);
  });

  it("remplace le contenu existant et démonte le montage précédent", () => {
    const root = attachedRoot();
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
