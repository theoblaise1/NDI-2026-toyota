/**
 * Composition de l'application : en-tête, lecteur et vue de la ligne, réglages,
 * indicateurs et journal. Chaque partie vit dans son propre module de `ui/`.
 */
import { createSimulation, type SimState } from "./core/simulation";
import {
  type ControlsValue,
  createControls,
  DEFAULT_CONTROLS,
  toLineConfig,
  toOrders,
} from "./ui/controls";
import { type Child, h } from "./ui/dom";
import { createEventLog } from "./ui/event-log";
import { createKpiBoard } from "./ui/kpi-board";
import { createLineView } from "./ui/line-view";
import {
  bindShortcuts,
  createPlayer,
  createPlayerBar,
  type PlayerSnapshot,
  type Scheduler,
} from "./ui/player";

export const APP_TITLE = "Takt";
export const APP_TAGLINE = "La ligne TPS jouable : construisez la qualité à chaque poste.";
export const APP_INTRO =
  "Takt simule une ligne de cinq postes, de l'emboutissage au contrôle final. " +
  "Lancez en flux poussé, puis activez le flux tiré et le Jidoka : comparez les indicateurs.";

/** Options de montage, surtout utiles aux tests. */
export interface AppOptions {
  /** Ordonnanceur des ticks ; minuteries de la fenêtre par défaut. */
  readonly scheduler?: Scheduler;
}

/** Démontage de l'application déjà présente dans une racine (minuterie, raccourcis). */
const unmountByRoot = new WeakMap<HTMLElement, () => void>();

function simulationFrom(value: ControlsValue): SimState {
  return createSimulation(toLineConfig(value), toOrders(value));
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

/**
 * Monte l'application dans l'élément racine fourni, en remplaçant son contenu.
 * Un second montage dans la même racine démonte proprement le précédent.
 */
export function mountApp(root: HTMLElement, options: AppOptions = {}): void {
  unmountByRoot.get(root)?.();
  const line = createLineView();
  const kpis = createKpiBoard();
  const log = createEventLog();
  const render = (snapshot: PlayerSnapshot): void => {
    bar.update(snapshot);
    for (const view of [line, kpis, log]) {
      view.update(snapshot.state);
    }
  };
  const player = createPlayer(simulationFrom(DEFAULT_CONTROLS), { ...options, onChange: render });
  const bar = createPlayerBar(player);
  const controls = createControls(DEFAULT_CONTROLS, (value) => player.load(simulationFrom(value)));
  root.replaceChildren(
    header(),
    h(
      "div",
      { class: "workspace" },
      panel("line", "La ligne de production", bar.element, line.element),
      panel("controls", "Réglages", controls.element),
      panel("kpis", "Indicateurs", kpis.element),
      panel("events", "Journal des événements", log.element),
    ),
  );
  render(player.snapshot());
  const unbindShortcuts = bindShortcuts(root, player);
  unmountByRoot.set(root, () => {
    unbindShortcuts();
    player.pause();
  });
}
