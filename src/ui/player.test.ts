// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_LINE_CONFIG } from "../core/model";
import { createSimulation, isFinished, runFor, type SimState } from "../core/simulation";
import {
  bindShortcuts,
  createPlayer,
  createPlayerBar,
  DEFAULT_DELAY,
  describeClock,
  describeRunState,
  handleShortcut,
  type Player,
  type PlayerSnapshot,
  type Scheduler,
  SPEEDS,
} from "./player";

/** Ordonnanceur manuel : les battements ne surviennent que sur appel de `beat`. */
class FakeScheduler implements Scheduler {
  private readonly timers = new Map<number, { callback: () => void; delay: number }>();
  private nextHandle = 1;

  setInterval(callback: () => void, delay: number): number {
    const handle = this.nextHandle;
    this.nextHandle += 1;
    this.timers.set(handle, { callback, delay });
    return handle;
  }

  clearInterval(handle: number): void {
    this.timers.delete(handle);
  }

  get activeDelays(): number[] {
    return [...this.timers.values()].map((timer) => timer.delay);
  }

  beat(times = 1): void {
    for (let count = 0; count < times; count += 1) {
      for (const timer of [...this.timers.values()]) {
        timer.callback();
      }
    }
  }
}

function simulation(orders = 2): SimState {
  return createSimulation(
    DEFAULT_LINE_CONFIG,
    Array.from({ length: orders }, () => "city"),
  );
}

function setup(initial = simulation()) {
  const scheduler = new FakeScheduler();
  const onChange = vi.fn<(snapshot: PlayerSnapshot) => void>();
  const player = createPlayer(initial, { scheduler, onChange });
  return { scheduler, onChange, player, initial };
}

describe("createPlayer", () => {
  it("démarre en pause sur la simulation fournie, sans notifier", () => {
    const { player, initial, onChange } = setup();

    expect(player.snapshot()).toEqual({ state: initial, playing: false });
    expect(onChange).not.toHaveBeenCalled();
  });

  it("lance une minuterie au délai par défaut et notifie la lecture", () => {
    const { player, scheduler, onChange } = setup();
    player.play();

    expect(scheduler.activeDelays).toEqual([DEFAULT_DELAY]);
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ playing: true }));
  });

  it("avance d'un tick à chaque battement", () => {
    const { player, scheduler, onChange } = setup();
    player.play();
    scheduler.beat(3);

    expect(player.snapshot().state.tick).toBe(3);
    expect(onChange).toHaveBeenCalledTimes(4);
  });

  it("s'arrête de lui-même quand tous les ordres sont livrés", () => {
    const { player, scheduler, initial } = setup();
    const end = runFor(initial, 10_000).tick;
    player.play();
    scheduler.beat(end + 5);
    const { state, playing } = player.snapshot();

    expect(isFinished(state)).toBe(true);
    expect(state.tick).toBe(end);
    expect(playing).toBe(false);
    expect(scheduler.activeDelays).toEqual([]);
  });

  it("ne lance jamais deux minuteries à la fois", () => {
    const { player, scheduler } = setup();
    player.play();
    player.play();

    expect(scheduler.activeDelays).toHaveLength(1);
  });

  it("met en pause en arrêtant la minuterie", () => {
    const { player, scheduler } = setup();
    player.play();
    player.pause();

    expect(player.snapshot().playing).toBe(false);
    expect(scheduler.activeDelays).toEqual([]);
  });

  it("alterne lecture et pause", () => {
    const { player } = setup();
    player.toggle();
    expect(player.snapshot().playing).toBe(true);
    player.toggle();
    expect(player.snapshot().playing).toBe(false);
  });

  it("avance pas à pas en mettant la lecture en pause", () => {
    const { player, scheduler } = setup();
    player.play();
    player.stepOnce();

    expect(player.snapshot()).toEqual(expect.objectContaining({ playing: false }));
    expect(player.snapshot().state.tick).toBe(1);
    expect(scheduler.activeDelays).toEqual([]);
  });

  it("revient au début de la simulation, en pause", () => {
    const { player, scheduler, initial } = setup();
    player.play();
    scheduler.beat(5);
    player.reset();

    expect(player.snapshot()).toEqual({ state: initial, playing: false });
  });

  it("charge une nouvelle simulation, qui devient le point de départ du reset", () => {
    const { player, onChange } = setup();
    const replacement = simulation(5);
    player.play();
    player.load(replacement);
    player.stepOnce();
    player.reset();

    expect(player.snapshot()).toEqual({ state: replacement, playing: false });
    expect(onChange).toHaveBeenLastCalledWith({ state: replacement, playing: false });
  });

  it("change de vitesse en pleine lecture sans interrompre la partie", () => {
    const { player, scheduler } = setup();
    player.play();
    scheduler.beat(2);
    player.setSpeed(80);

    expect(scheduler.activeDelays).toEqual([80]);
    expect(player.snapshot()).toEqual(expect.objectContaining({ playing: true }));
    expect(player.snapshot().state.tick).toBe(2);
  });

  it("applique en pause la nouvelle vitesse à la prochaine lecture", () => {
    const { player, scheduler } = setup();
    player.setSpeed(500);
    expect(scheduler.activeDelays).toEqual([]);
    player.play();
    expect(scheduler.activeDelays).toEqual([500]);
  });

  it("relance une partie terminée depuis son début", () => {
    const { player, scheduler, initial } = setup(runFor(simulation(), 10_000));
    player.play();

    expect(player.snapshot().state).toBe(initial);
    expect(player.snapshot().playing).toBe(true);
    scheduler.beat();
    expect(player.snapshot().state.tick).toBe(initial.tick);
    expect(player.snapshot().playing).toBe(false);
  });

  describe("avec les minuteries de la fenêtre par défaut", () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    it("avance au rythme du délai choisi", () => {
      vi.useFakeTimers();
      const player = createPlayer(simulation(), { onChange: vi.fn() });
      player.play();
      vi.advanceTimersByTime(DEFAULT_DELAY * 3);
      player.pause();
      vi.advanceTimersByTime(DEFAULT_DELAY * 3);

      expect(player.snapshot().state.tick).toBe(3);
      expect(vi.getTimerCount()).toBe(0);
    });
  });
});

describe("describeClock", () => {
  it("donne le tick et les livraisons, accordés", () => {
    expect(describeClock(simulation(1))).toBe("Tick 0 · 0 / 1 voiture livrée");
    expect(describeClock(runFor(simulation(16), 40))).toMatch(
      /^Tick 40 · \d+ \/ 16 voitures livrées$/,
    );
  });
});

describe("describeRunState", () => {
  const initial = simulation();

  it.each<[string, PlayerSnapshot, string]>([
    ["prête", { state: initial, playing: false }, "Prêt : lancez la production."],
    ["en lecture", { state: initial, playing: true }, "Lecture en cours."],
    ["en pause", { state: runFor(initial, 3), playing: false }, "En pause."],
  ])("décrit une partie %s", (_, snapshot, expected) => {
    expect(describeRunState(snapshot)).toBe(expected);
  });

  it("donne la durée d'une partie terminée", () => {
    const finished = runFor(initial, 10_000);

    expect(describeRunState({ state: finished, playing: false })).toBe(
      `Production terminée en ${finished.tick} ticks.`,
    );
  });
});

function mountBar() {
  const context = setup();
  const bar = createPlayerBar(context.player);
  bar.update(context.player.snapshot());
  const find = <T extends Element>(selector: string): T => {
    const found = bar.element.querySelector<T>(selector);
    if (found === null) {
      throw new Error(`Élément introuvable : ${selector}`);
    }
    return found;
  };
  const buttons = [...bar.element.querySelectorAll("button")];
  return { ...context, bar, find, buttons };
}

describe("createPlayerBar", () => {
  it("regroupe trois boutons nommés et annonce leurs raccourcis", () => {
    const { find, buttons } = mountBar();

    expect(find('[role="group"]').getAttribute("aria-label")).toBe("Commandes de lecture");
    expect(buttons.map((button) => button.textContent?.replace(/[^\p{L} ]/gu, ""))).toEqual([
      "Lecture",
      "Pas suivant",
      "Réinitialiser",
    ]);
    expect(buttons.map((button) => button.getAttribute("aria-keyshortcuts"))).toEqual([
      "Space",
      "ArrowRight N",
      "R",
    ]);
    expect(buttons.every((button) => button.type === "button")).toBe(true);
  });

  it("reflète l'état de lecture par aria-pressed et une région de statut", () => {
    const { bar, player, buttons, find } = mountBar();
    const [play] = buttons;

    expect(play?.getAttribute("aria-pressed")).toBe("false");
    expect(find('[role="status"]').textContent).toBe("Prêt : lancez la production.");
    player.play();
    bar.update(player.snapshot());
    expect(play?.getAttribute("aria-pressed")).toBe("true");
    expect(find('[role="status"]').textContent).toBe("Lecture en cours.");
    expect(find(".player-clock").textContent).toBe("Tick 0 · 0 / 2 voitures livrées");
  });

  it("pilote le lecteur au clic", () => {
    const { player, buttons } = mountBar();
    const [play, next, reset] = buttons;

    play?.click();
    expect(player.snapshot().playing).toBe(true);
    play?.click();
    expect(player.snapshot().playing).toBe(false);
    next?.click();
    next?.click();
    expect(player.snapshot().state.tick).toBe(2);
    reset?.click();
    expect(player.snapshot().state.tick).toBe(0);
  });

  it("propose les vitesses dans une liste libellée et applique le choix", () => {
    const { find, player, scheduler } = mountBar();
    const select = find<HTMLSelectElement>("select");
    const label = find<HTMLLabelElement>("label");

    expect(label.htmlFor).toBe(select.id);
    expect([...select.options].map((option) => option.textContent)).toEqual(
      SPEEDS.map((speed) => speed.label),
    );
    expect(select.value).toBe(String(DEFAULT_DELAY));
    select.value = "20";
    select.dispatchEvent(new Event("change"));
    player.play();
    expect(scheduler.activeDelays).toEqual([20]);
  });

  it("rappelle les raccourcis clavier à l'écran", () => {
    const { find } = mountBar();

    expect(find(".player-shortcuts").textContent).toBe(
      "Raccourcis : Espace lecture ou pause, → ou N pas suivant, R réinitialiser.",
    );
  });
});

function press(target: EventTarget, key: string, init: KeyboardEventInit = {}): KeyboardEvent {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init });
  target.dispatchEvent(event);
  return event;
}

function mountShortcuts() {
  const context = setup();
  const root = document.createElement("div");
  const input = document.createElement("input");
  const button = document.createElement("button");
  root.append(input, button);
  const unbind = bindShortcuts(root, context.player);
  return { ...context, root, input, button, unbind };
}

function tickOf(player: Player): number {
  return player.snapshot().state.tick;
}

describe("raccourcis clavier", () => {
  it("Espace lance puis met en pause la lecture, sans faire défiler la page", () => {
    const { root, player } = mountShortcuts();

    expect(press(root, " ").defaultPrevented).toBe(true);
    expect(player.snapshot().playing).toBe(true);
    press(root, " ");
    expect(player.snapshot().playing).toBe(false);
  });

  it.each(["ArrowRight", "n", "N"])("%s avance d'un pas", (key) => {
    const { root, player } = mountShortcuts();
    press(root, key);

    expect(tickOf(player)).toBe(1);
  });

  it("R réinitialise la partie", () => {
    const { root, player } = mountShortcuts();
    press(root, "n");
    press(root, "r");

    expect(tickOf(player)).toBe(0);
  });

  it("laisse le clavier aux champs de saisie", () => {
    const { input, player } = mountShortcuts();
    const event = press(input, "n");

    expect(event.defaultPrevented).toBe(false);
    expect(tickOf(player)).toBe(0);
  });

  it("laisse la barre d'espace activer le bouton qui a le focus", () => {
    const { button, player } = mountShortcuts();

    expect(press(button, " ").defaultPrevented).toBe(false);
    expect(player.snapshot().playing).toBe(false);
    press(button, "n");
    expect(tickOf(player)).toBe(1);
  });

  it("ignore les combinaisons avec Ctrl, Alt ou Méta", () => {
    const { root, player } = mountShortcuts();
    press(root, "n");
    press(root, "r", { ctrlKey: true });
    press(root, "r", { altKey: true });
    press(root, "r", { metaKey: true });

    expect(tickOf(player)).toBe(1);
  });

  it("ignore les touches sans raccourci", () => {
    const { root, player, onChange } = mountShortcuts();

    expect(press(root, "x").defaultPrevented).toBe(false);
    expect(onChange).not.toHaveBeenCalled();
    expect(tickOf(player)).toBe(0);
  });

  it("ne réagit plus une fois débranché", () => {
    const { root, player, unbind } = mountShortcuts();
    unbind();
    press(root, "n");

    expect(tickOf(player)).toBe(0);
  });

  it("s'applique aussi à un événement sans cible", () => {
    const { player } = setup();
    handleShortcut(new KeyboardEvent("keydown", { key: "n" }), player);

    expect(tickOf(player)).toBe(1);
  });
});
