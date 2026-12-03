/**
 * Lecteur de simulation : il possède l'état courant et le fait avancer au rythme d'un
 * ordonnanceur injectable (minuteries de la fenêtre par défaut, fausses minuteries en
 * test). Il s'arrête de lui-même quand tous les ordres sont livrés.
 * Le module fournit aussi la barre de commandes et les raccourcis clavier.
 */
import { isFinished, type SimState, step } from "../core/simulation";
import { h, icon, setText, type View } from "./dom";
import { formatCount, formatInteger } from "./format";

/** Ordonnanceur de minuteries répétées, injectable pour les tests. */
export interface Scheduler {
  setInterval(callback: () => void, delay: number): number;
  clearInterval(handle: number): void;
}

/** Ordonnanceur par défaut : les minuteries de la fenêtre. */
export const windowScheduler: Scheduler = {
  setInterval: (callback, delay) => window.setInterval(callback, delay),
  clearInterval: (handle) => window.clearInterval(handle),
};

/** Vitesse de lecture : un tick toutes les `delay` millisecondes. */
export interface Speed {
  readonly label: string;
  readonly delay: number;
}

/** Délai par défaut entre deux ticks, en millisecondes (vitesse « Normale »). */
export const DEFAULT_DELAY = 200;

export const SPEEDS: readonly Speed[] = [
  { label: "Lente", delay: 500 },
  { label: "Normale", delay: DEFAULT_DELAY },
  { label: "Rapide", delay: 80 },
  { label: "Très rapide", delay: 20 },
];

/** Photographie du lecteur transmise aux vues. */
export interface PlayerSnapshot {
  readonly state: SimState;
  readonly playing: boolean;
}

export interface PlayerOptions {
  /** Ordonnanceur des ticks ; minuteries de la fenêtre par défaut. */
  readonly scheduler?: Scheduler;
  /** Appelé après chaque changement d'état ou de lecture. */
  readonly onChange: (snapshot: PlayerSnapshot) => void;
}

/** Contrôleur de lecture d'une simulation. */
export interface Player {
  snapshot(): PlayerSnapshot;
  /** Remplace la simulation (nouveaux réglages) et met la lecture en pause. */
  load(initial: SimState): void;
  /** Lance la lecture ; une simulation terminée repart de son début. */
  play(): void;
  pause(): void;
  toggle(): void;
  /** Avance d'un seul tick, en mettant la lecture en pause. */
  stepOnce(): void;
  /** Revient au début de la simulation courante, en pause. */
  reset(): void;
  /** Change le délai entre deux ticks, y compris pendant la lecture. */
  setSpeed(delay: number): void;
}

/** Crée un lecteur, en pause, sur la simulation fournie. */
export function createPlayer(initial: SimState, options: PlayerOptions): Player {
  const scheduler = options.scheduler ?? windowScheduler;
  let origin = initial;
  let state = initial;
  let delay = DEFAULT_DELAY;
  let timer: number | null = null;

  const snapshot = (): PlayerSnapshot => ({ state, playing: timer !== null });
  const notify = (): void => options.onChange(snapshot());
  const stop = (): void => {
    if (timer !== null) {
      scheduler.clearInterval(timer);
      timer = null;
    }
  };
  const advance = (): void => {
    state = step(state);
    if (isFinished(state)) {
      stop();
    }
    notify();
  };
  const start = (): void => {
    timer = scheduler.setInterval(advance, delay);
  };
  const play = (): void => {
    if (timer !== null) {
      return;
    }
    if (isFinished(state)) {
      state = origin;
    }
    start();
    notify();
  };
  const pause = (): void => {
    stop();
    notify();
  };
  const jumpTo = (next: SimState): void => {
    stop();
    state = next;
    notify();
  };

  return {
    snapshot,
    load(next) {
      origin = next;
      jumpTo(next);
    },
    play,
    pause,
    toggle() {
      if (timer === null) {
        play();
      } else {
        pause();
      }
    },
    stepOnce: () => jumpTo(step(state)),
    reset: () => jumpTo(origin),
    setSpeed(next) {
      delay = next;
      if (timer !== null) {
        stop();
        start();
      }
    },
  };
}

/** Horloge et avancement : « Tick 42 · 6 / 16 voitures livrées ». */
export function describeClock(state: SimState): string {
  const delivered = formatCount(state.orders.length, "voiture livrée", "voitures livrées");
  return `Tick ${formatInteger(state.tick)} · ${formatInteger(state.stats.completed)} / ${delivered}`;
}

/** État de la lecture, annoncé aux lecteurs d'écran quand il change. */
export function describeRunState(snapshot: PlayerSnapshot): string {
  const { state, playing } = snapshot;
  if (isFinished(state)) {
    return `Production terminée en ${formatCount(state.tick, "tick", "ticks")}.`;
  }
  if (playing) {
    return "Lecture en cours.";
  }
  return state.tick === 0 ? "Prêt : lancez la production." : "En pause.";
}

function button(label: string, shortcuts: string, ...glyphs: readonly string[]): HTMLButtonElement {
  return h(
    "button",
    { type: "button", class: "player-button", "aria-keyshortcuts": shortcuts },
    ...glyphs.map(icon),
    label,
  );
}

function speedSelect(player: Player): HTMLDivElement {
  const id = "takt-speed";
  const select = h(
    "select",
    { id },
    ...SPEEDS.map((speed) =>
      h("option", { value: speed.delay, selected: speed.delay === DEFAULT_DELAY }, speed.label),
    ),
  );
  select.addEventListener("change", () => player.setSpeed(Number(select.value)));
  return h("div", { class: "player-speed" }, h("label", { for: id }, "Vitesse"), select);
}

function shortcutsHint(): HTMLParagraphElement {
  return h(
    "p",
    { class: "player-shortcuts" },
    "Raccourcis : ",
    h("kbd", {}, "Espace"),
    " lecture ou pause, ",
    h("kbd", {}, "→"),
    " ou ",
    h("kbd", {}, "N"),
    " pas suivant, ",
    h("kbd", {}, "R"),
    " réinitialiser.",
  );
}

/**
 * Crée la barre de commandes. Le bouton « Lecture » est un bouton bascule
 * (`aria-pressed`) : enfoncé pendant la lecture, il met en pause au clic suivant.
 */
export function createPlayerBar(player: Player): View<PlayerSnapshot> {
  const playButton = button("Lecture", "Space", "▶", "❚❚");
  const stepButton = button("Pas suivant", "ArrowRight N", "⇥");
  const resetButton = button("Réinitialiser", "R", "↺");
  const clock = h("p", { class: "player-clock" });
  const status = h("p", { class: "player-status", role: "status" });
  playButton.addEventListener("click", () => player.toggle());
  stepButton.addEventListener("click", () => player.stepOnce());
  resetButton.addEventListener("click", () => player.reset());
  return {
    element: h(
      "div",
      { class: "player" },
      h(
        "div",
        { class: "player-buttons", role: "group", "aria-label": "Commandes de lecture" },
        playButton,
        stepButton,
        resetButton,
      ),
      speedSelect(player),
      clock,
      status,
      shortcutsHint(),
    ),
    update(snapshot) {
      playButton.setAttribute("aria-pressed", String(snapshot.playing));
      setText(clock, describeClock(snapshot.state));
      setText(status, describeRunState(snapshot));
    },
  };
}

type ShortcutAction = (player: Player) => void;

/** Raccourcis clavier, indexés par `KeyboardEvent.key` en minuscules. */
const SHORTCUTS: ReadonlyMap<string, ShortcutAction> = new Map<string, ShortcutAction>([
  [" ", (player) => player.toggle()],
  ["arrowright", (player) => player.stepOnce()],
  ["n", (player) => player.stepOnce()],
  ["r", (player) => player.reset()],
]);

/** Champs où le clavier sert à la saisie : les raccourcis y sont ignorés. */
const TEXT_ENTRY_SELECTOR = "input, select, textarea, [contenteditable]";
/** Éléments que la barre d'espace active nativement. */
const ACTIVATABLE_SELECTOR = "button, a[href], summary";

function isIgnored(event: KeyboardEvent): boolean {
  if (event.ctrlKey || event.metaKey || event.altKey) {
    return true;
  }
  const { target } = event;
  if (!(target instanceof Element)) {
    return false;
  }
  if (target.closest(TEXT_ENTRY_SELECTOR) !== null) {
    return true;
  }
  return event.key === " " && target.closest(ACTIVATABLE_SELECTOR) !== null;
}

/** Applique le raccourci correspondant à une touche, s'il y en a un et qu'il s'applique. */
export function handleShortcut(event: KeyboardEvent, player: Player): void {
  const action = SHORTCUTS.get(event.key.toLowerCase());
  if (action === undefined || isIgnored(event)) {
    return;
  }
  event.preventDefault();
  action(player);
}

/**
 * Branche les raccourcis clavier sur un élément et tout ce qu'il contient
 * (la page entière, `<html>`, dans l'application).
 * @returns une fonction qui les débranche.
 */
export function bindShortcuts(root: HTMLElement, player: Player): () => void {
  const controller = new AbortController();
  root.addEventListener("keydown", (event) => handleShortcut(event, player), {
    signal: controller.signal,
  });
  return () => controller.abort();
}
