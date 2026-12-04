/**
 * Composition de l'application : en-tête, lecteur et vue de la ligne, parcours Kaizen,
 * réglages, indicateurs, Yamazumi, journal, bilan Kaizen et partage. Chaque partie vit dans
 * son propre module de `ui/`.
 * Les réglages vivent aussi dans le fragment de l'URL : un lien rouvre le même scénario.
 */
import { appendRun, type RunRecord } from "./core/kaizen-log";
import { applyStep, findStep } from "./core/kaizen-path";
import { computeKpis } from "./core/kpi";
import { createSimulation, isFinished, type SimState } from "./core/simulation";
import { decodeControls, encodeControls } from "./share/state-codec";
import {
  type ControlsValue,
  createControls,
  DEFAULT_CONTROLS,
  toLineConfig,
  toOrders,
} from "./ui/controls";
import { type Child, h, type View } from "./ui/dom";
import { createEventLog } from "./ui/event-log";
import { createKaizenLogView } from "./ui/kaizen-log-view";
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
  "Suivez le parcours Kaizen, un principe TPS à la fois, et mesurez vos progrès dans le bilan : " +
  "chaque production terminée y est comparée à la précédente.";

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

/** Nom d'un essai dont les réglages ne correspondent à aucune étape du parcours. */
export const FREE_SETTINGS_LABEL = "Réglages libres";

/**
 * Nom d'un essai dans le bilan : l'étape du parcours que ses réglages reproduisent, ou
 * « Réglages libres », complété de la graine et de la demande si elles diffèrent des valeurs
 * par défaut, pour ne pas comparer sans le voir deux essais menés dans des conditions différentes.
 */
export function describeRun(settings: ControlsValue): string {
  const parts = [findStep(settings)?.title ?? FREE_SETTINGS_LABEL];
  if (settings.seed !== DEFAULT_CONTROLS.seed) {
    parts.push(`graine ${settings.seed}`);
  }
  const { city, suv, hybrid } = settings.demand;
  const usual = DEFAULT_CONTROLS.demand;
  if (city !== usual.city || suv !== usual.suv || hybrid !== usual.hybrid) {
    parts.push(`demande ${city}/${suv}/${hybrid}`);
  }
  return parts.join(" · ");
}

/** Registre du bilan Kaizen, relié à sa vue. */
interface KaizenLogRecorder {
  /** Inscrit la production si elle vient de se terminer ; sans effet sinon. */
  record(state: SimState, settings: ControlsValue): void;
  clear(): void;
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

/**
 * Inscrit au bilan chaque production menée à son terme, une seule fois, sous le nom de
 * ses réglages (voir `describeRun`).
 */
function kaizenLogRecorder(view: View<readonly RunRecord[]>): KaizenLogRecorder {
  let runs: readonly RunRecord[] = [];
  let recorded: SimState | null = null;
  const show = (next: readonly RunRecord[]): void => {
    runs = next;
    view.update(runs);
  };
  return {
    record(state, settings) {
      if (!isFinished(state) || state === recorded) {
        return;
      }
      recorded = state;
      show(
        appendRun(runs, {
          label: describeRun(settings),
          ticks: state.tick,
          kpis: computeKpis(state),
        }),
      );
    },
    clear: () => show([]),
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
  const bilan = createKaizenLogView(() => recorder.clear());
  const recorder = kaizenLogRecorder(bilan);
  let settings = link.initial;
  const render = (snapshot: PlayerSnapshot): void => {
    bar.update(snapshot);
    for (const view of [line, kpis, yamazumi, log]) {
      view.update(snapshot.state);
    }
    recorder.record(snapshot.state, settings);
  };
  const player = createPlayer(simulationFrom(link.initial), { ...playerOptions, onChange: render });
  const bar = createPlayerBar(player);
  const kaizen = createKaizenPathPanel((step) => controls.set(applyStep(step, controls.value())));
  const controls = createControls(link.initial, (value) => {
    settings = value;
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
      panel("bilan", "Bilan Kaizen", bilan.element),
      panel("share", "Partager cette ligne", share.element),
    ),
  );
  render(player.snapshot());
  recorder.clear();
  kaizen.update(link.initial);
  share.update(link.save(link.initial));
  // Raccourcis écoutés sur toute la page : ils répondent dès le chargement, focus sur <body>.
  const unbindShortcuts = bindShortcuts(root.ownerDocument.documentElement, player);
  unmountByRoot.set(root, () => {
    unbindShortcuts();
    player.pause();
  });
}
