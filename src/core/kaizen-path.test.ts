import { describe, expect, it } from "vitest";
import { buildSequence, type Demand } from "./heijunka";
import {
  applyStep,
  findStep,
  KAIZEN_PATH,
  type KaizenStep,
  nextStep,
  type StepSettings,
} from "./kaizen-path";
import { computeKpis, type Kpis } from "./kpi";
import { DEFAULT_LINE_CONFIG } from "./model";
import { createSimulation, isFinished, type SimState, step } from "./simulation";
import { computeYamazumi, type Yamazumi } from "./yamazumi";

const DEMAND: Demand = { city: 8, suv: 4, hybrid: 4 };
const SEEDS = [2026, 1, 7, 42];

function stepById(id: string): KaizenStep {
  const found = KAIZEN_PATH.find((candidate) => candidate.id === id);
  if (found === undefined) {
    throw new Error(`Étape introuvable : ${id}`);
  }
  return found;
}

interface Outcome {
  readonly ticks: number;
  readonly kpis: Kpis;
  readonly yamazumi: Yamazumi;
  /** Plus grand nombre de voitures vu dans chaque stock inter-postes. */
  readonly bufferPeaks: readonly number[];
}

/** Joue une étape jusqu'à la dernière livraison, avec la demande par défaut. */
function play(id: string, seed: number): Outcome {
  const { flow, wipLimit, jidoka, changeoverTime, sequencing } = stepById(id).settings;
  const config = { ...DEFAULT_LINE_CONFIG, flow, wipLimit, jidoka, changeoverTime, seed };
  const orders = buildSequence(DEMAND, sequencing);
  let state: SimState = createSimulation(config, orders);
  const bufferPeaks = state.buffers.map(() => 0);
  while (!isFinished(state)) {
    state = step(state);
    state.buffers.forEach((buffer, index) => {
      bufferPeaks[index] = Math.max(bufferPeaks[index] ?? 0, buffer.length);
    });
  }
  return {
    ticks: state.tick,
    kpis: computeKpis(state),
    yamazumi: computeYamazumi(config, orders),
    bufferPeaks,
  };
}

describe("KAIZEN_PATH", () => {
  it("enchaîne cinq étapes, de la ligne à l'ancienne à la ligne TPS", () => {
    expect(KAIZEN_PATH.map((item) => item.title)).toEqual([
      "La ligne à l'ancienne",
      "Flux tiré",
      "Jidoka",
      "Heijunka",
      "SMED",
    ]);
    expect(new Set(KAIZEN_PATH.map((item) => item.id)).size).toBe(KAIZEN_PATH.length);
  });

  it("part de la ligne par défaut, fabriquée par lots", () => {
    expect(stepById("depart").settings).toMatchObject({
      flow: DEFAULT_LINE_CONFIG.flow,
      jidoka: DEFAULT_LINE_CONFIG.jidoka,
      changeoverTime: DEFAULT_LINE_CONFIG.changeoverTime,
      sequencing: "batch",
    });
  });

  it("n'introduit qu'un principe à la fois", () => {
    const changed = KAIZEN_PATH.slice(1).map((item, index) => {
      const previous = KAIZEN_PATH[index]?.settings ?? item.settings;
      return Object.keys(item.settings).filter(
        (key) => item.settings[key as keyof StepSettings] !== previous[key as keyof StepSettings],
      );
    });

    expect(changed).toEqual([["flow", "wipLimit"], ["jidoka"], ["sequencing"], ["changeoverTime"]]);
  });
});

describe("les leçons du parcours, vérifiées par la simulation", () => {
  it.each(SEEDS)(
    "ligne à l'ancienne (graine %d) : les voitures s'entassent avant la peinture",
    (seed) => {
      const [, beforePainting] = play("depart", seed).bufferPeaks;

      expect(beforePainting).toBeGreaterThanOrEqual(3);
    },
  );

  it("ligne à l'ancienne, graine par défaut : un défaut file jusqu'au client", () => {
    expect(play("depart", DEFAULT_LINE_CONFIG.seed).kpis.escapedDefects).toBeGreaterThan(0);
  });

  it.each(SEEDS)(
    "flux tiré (graine %d) : stocks d'une voiture, délai plus court, même durée",
    (seed) => {
      const before = play("depart", seed);
      const after = play("flux-tire", seed);

      expect(Math.max(...after.bufferPeaks)).toBe(1);
      expect(after.kpis.averageLeadTime).toBeLessThan(before.kpis.averageLeadTime);
      expect(after.ticks).toBe(before.ticks);
    },
  );

  it.each(SEEDS)("Jidoka (graine %d) : aucun défaut livré, aucune retouche", (seed) => {
    const { kpis } = play("jidoka", seed);

    expect(kpis.andonPulls).toBeGreaterThan(0);
    expect(kpis.escapedDefects).toBe(0);
    expect(kpis.reworks).toBe(0);
  });

  it("Heijunka sans SMED : le Yamazumi montre la peinture au-dessus du takt", () => {
    const { yamazumi } = play("heijunka", DEFAULT_LINE_CONFIG.seed);

    expect(yamazumi.bars.filter((bar) => bar.overTakt).map((bar) => bar.id)).toEqual(["painting"]);
  });

  it.each(SEEDS)(
    "SMED (graine %d) : chaque poste tient le takt et la ligne lissée accélère",
    (seed) => {
      const leveled = play("heijunka", seed);
      const smed = play("smed", seed);

      expect(smed.yamazumi.bars.every((bar) => !bar.overTakt)).toBe(true);
      expect(smed.ticks).toBeLessThan(leveled.ticks);
      expect(smed.kpis.escapedDefects).toBe(0);
    },
  );
});

describe("applyStep", () => {
  it("remplace les réglages de l'étape et garde ceux du joueur", () => {
    const current = {
      flow: "push" as const,
      wipLimit: 4,
      jidoka: false,
      sequencing: "batch" as const,
      changeoverTime: 5,
      demand: { city: 2, suv: 1, hybrid: 1 },
      seed: 99,
    };

    expect(applyStep(stepById("smed"), current)).toEqual({
      ...stepById("smed").settings,
      demand: current.demand,
      seed: 99,
    });
  });
});

describe("findStep", () => {
  it.each(KAIZEN_PATH.map((item) => [item.id, item] as const))(
    "reconnaît l'étape « %s » à ses réglages",
    (_id, item) => {
      expect(findStep(item.settings)).toBe(item);
    },
  );

  it("ignore la limite d'en-cours en flux poussé, où elle n'a aucun effet", () => {
    expect(findStep({ ...stepById("depart").settings, wipLimit: 6 })?.id).toBe("depart");
  });

  it("en tient compte en flux tiré", () => {
    expect(findStep({ ...stepById("flux-tire").settings, wipLimit: 3 })).toBeNull();
  });

  it("ne reconnaît aucune étape pour des réglages libres", () => {
    expect(findStep({ ...stepById("smed").settings, changeoverTime: 1 })).toBeNull();
  });
});

describe("nextStep", () => {
  it("donne l'étape suivante du parcours", () => {
    expect(nextStep(stepById("depart"))?.id).toBe("flux-tire");
    expect(nextStep(stepById("heijunka"))?.id).toBe("smed");
  });

  it("s'arrête après la dernière étape", () => {
    expect(nextStep(stepById("smed"))).toBeNull();
  });

  it("ne connaît pas d'étape hors du parcours", () => {
    expect(nextStep({ ...stepById("depart") })).toBeNull();
  });
});
