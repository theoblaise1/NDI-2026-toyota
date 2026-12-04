/**
 * Composition de l'application : en-tête, lecteur et vue de la ligne, parcours Kaizen,
 * réglages, indicateurs, Yamazumi, journal et partage. Chaque partie vit dans son propre
 * module de `ui/`.
 * Les réglages vivent aussi dans le fragment de l'URL : un lien rouvre le même scénario.
 */
import { applyStep } from "./core/kaizen-path";
import { createSimulation, type SimState } from "./core/simulation";
import { decodeControls, encodeControls } from "./share/state-codec";
import {
  type ControlsValue,
  createControls,
  DEFAULT_CONTROLS,
  toLineConfig,
  toOrders,
} from "./ui/controls";
import { type Child, h } from "./ui/dom";
import { createEventLog } from "./ui/event-log";
import { createKaizenPathPanel } from "./ui/kaizen-path-panel";
import { createKpiBoard } from "./ui/kpi-board";
import { createLineView } from "./ui/line-view";
import {
  bindShortcuts,
  createPlayer,
  createPlayerBar,
  type PlayerSnapshot,
  type Scheduler,
} from "./ui/player";
import { createSharePanel } from "./ui/share-panel";
import { createYamazumiView } from "./ui/yamazumi-view";

export const APP_TITLE = "Takt";
export const APP_TAGLINE = "La ligne TPS jouable : construisez la qualité à chaque poste.";
export const APP_INTRO =
  "Takt simule une ligne de cinq postes, de l'emboutissage au contrôle final. " +
  "Lancez en flux poussé, puis activez le flux tiré et le Jidoka : comparez les indicateurs.";

/** Adresse de la page, d'où l'on lit les réglages partagés (sous-ensemble de `Location`). */
export interface PageLocation {
  readonly hash: string;
  readonly href: string;
}

/** Historique de navigation (sous-ensemble de `History`). */
export interface PageHistory {
  replaceState(data: unknown, unused: string, url?: string): void;
}

/** Options de montage, surtout utiles aux tests. */
export interface AppOptions {
  /** Ordonnanceur des ticks ; minuteries de la fenêtre par défaut. */
  readonly scheduler?: Scheduler;
  /** Adresse de la page ; `window.location` par défaut. */
  readonly location?: PageLocation;
  /** Historique de navigation ; `window.history` par défaut. */
  readonly history?: PageHistory;
}

/** Lien du scénario : les réglages sont lus puis réécrits dans le fragment de l'URL. */
interface ScenarioLink {
  /** Réglages lus dans l'URL au montage ; les réglages par défaut pour tout champ illisible. */
  readonly initial: ControlsValue;
  /** Inscrit les réglages dans l'URL (sans entrée d'historique) et rend le lien absolu. */
  save(value: ControlsValue): string;
}

/** Démontage de l'application déjà présente dans une racine (minuterie, raccourcis). */
const unmountByRoot = new WeakMap<HTMLElement, () => void>();

function simulationFrom(value: ControlsValue): SimState {
  return createSimulation(toLineConfig(value), toOrders(value));
}

function scenarioLink(pageLocation: PageLocation, pageHistory: PageHistory): ScenarioLink {
  return {
    initial: decodeControls(pageLocation.hash, DEFAULT_CONTROLS),
    save(value) {
      const fragment = `#${encodeControls(value)}`;
      pageHistory.replaceState(null, "", fragment);
      return new URL(fragment, pageLocation.href).href;
    },
  };
}

function header(): HTMLElement {
  return h(
    "header",
    { class: "app-header" },
    h("h1", {}, APP_TITLE),
    h("p", { class: "app-tagline" }, APP_TAGLINE),
    h("p", { class: "app-intro" }, APP_INTRO),
  );
}

function panel(id: string, title: string, ...content: readonly Child[]): HTMLElement {
  const headingId = `takt-${id}-title`;
  return h(
    "section",
    { class: `panel panel-${id}`, "aria-labelledby": headingId },
    h("h2", { id: headingId }, title),
    ...content,
  );
}

/** Démonte l'application d'une racine : arrête la lecture et débranche les raccourcis. */
export function unmountApp(root: HTMLElement): void {
  unmountByRoot.get(root)?.();
  unmountByRoot.delete(root);
}

/**
 * Monte l'application dans l'élément racine fourni, en remplaçant son contenu.
 * Un second montage dans la même racine démonte proprement le précédent.
 */
export function mountApp(root: HTMLElement, options: AppOptions = {}): void {
  unmountApp(root);
  const { location: pageLocation, history: pageHistory, ...playerOptions } = options;
  const link = scenarioLink(pageLocation ?? window.location, pageHistory ?? window.history);
  const line = createLineView();
  const kpis = createKpiBoard();
  const yamazumi = createYamazumiView();
  const log = createEventLog();
  const share = createSharePanel();
  const render = (snapshot: PlayerSnapshot): void => {
    bar.update(snapshot);
    for (const view of [line, kpis, yamazumi, log]) {
      view.update(snapshot.state);
    }
  };
  const player = createPlayer(simulationFrom(link.initial), { ...playerOptions, onChange: render });
  const bar = createPlayerBar(player);
  const kaizen = createKaizenPathPanel((step) => controls.set(applyStep(step, controls.value())));
  const controls = createControls(link.initial, (value) => {
    player.load(simulationFrom(value));
    kaizen.update(value);
    share.update(link.save(value));
  });
  root.replaceChildren(
    header(),
    h(
      "div",
      { class: "workspace" },
      panel("line", "La ligne de production", bar.element, line.element),
      panel("kaizen", "Parcours Kaizen", kaizen.element),
      panel("controls", "Réglages", controls.element),
      panel("kpis", "Indicateurs", kpis.element),
      panel("yamazumi", "Équilibrage des postes (Yamazumi)", yamazumi.element),
      panel("events", "Journal des événements", log.element),
      panel("share", "Partager cette ligne", share.element),
    ),
  );
  render(player.snapshot());
  kaizen.update(link.initial);
  share.update(link.save(link.initial));
  // Raccourcis écoutés sur toute la page : ils répondent dès le chargement, focus sur <body>.
  const unbindShortcuts = bindShortcuts(root.ownerDocument.documentElement, player);
  unmountByRoot.set(root, () => {
    unbindShortcuts();
    player.pause();
  });
}
