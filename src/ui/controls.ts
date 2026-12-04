/**
 * Panneau de réglages de la ligne : un formulaire accessible (groupes, légendes,
 * libellés, erreurs reliées par aria-describedby) et la traduction pure de ses
 * valeurs en configuration et en ordres de fabrication.
 */
import {
  buildSequence,
  type Demand,
  type SequencingStrategy,
  validateDemand,
} from "../core/heijunka";
import {
  DEFAULT_LINE_CONFIG,
  type FlowMode,
  type LineConfig,
  MODEL_IDS,
  MODEL_LABELS,
  type ModelId,
  validateLineConfig,
} from "../core/model";
import { type Child, h, setText } from "./dom";
import { formatCount } from "./format";

/** Valeurs saisies dans le panneau de réglages. */
export interface ControlsValue {
  readonly flow: FlowMode;
  readonly wipLimit: number;
  readonly jidoka: boolean;
  readonly sequencing: SequencingStrategy;
  readonly changeoverTime: number;
  readonly demand: Demand;
  readonly seed: number;
}

/** Réglages de départ : la ligne « à l'ancienne » de la configuration par défaut, par lots. */
export const DEFAULT_CONTROLS: ControlsValue = {
  flow: DEFAULT_LINE_CONFIG.flow,
  wipLimit: DEFAULT_LINE_CONFIG.wipLimit,
  jidoka: DEFAULT_LINE_CONFIG.jidoka,
  sequencing: "batch",
  changeoverTime: DEFAULT_LINE_CONFIG.changeoverTime,
  demand: { city: 8, suv: 4, hybrid: 4 },
  seed: DEFAULT_LINE_CONFIG.seed,
};

type LineField = "wipLimit" | "changeoverTime" | "seed";
type DemandField = `demand-${ModelId}`;

/** Champ numérique du formulaire, auquel une erreur peut être rattachée. */
export type NumericField = LineField | DemandField;

/** Message d'erreur rattaché à un champ. */
export interface FieldError {
  readonly field: NumericField;
  readonly message: string;
}

/** Plage d'un réglage entier, bornes incluses. */
export interface IntegerRange {
  readonly min: number;
  readonly max: number;
}

/**
 * Plages proposées par le formulaire. Elles bornent aussi les réglages lus dans un lien
 * partagé, qui ne peut ainsi ni dépasser un curseur ni lancer une simulation démesurée.
 */
export const CONTROL_RANGES = {
  wipLimit: { min: 1, max: 10 },
  changeoverTime: { min: 0, max: 6 },
  demand: { min: 0, max: 20 },
} as const satisfies Readonly<Record<string, IntegerRange>>;

const LINE_FIELDS: readonly LineField[] = ["wipLimit", "changeoverTime", "seed"];
const NO_DEMAND: Demand = { city: 0, suv: 0, hybrid: 0 };

function demandField(model: ModelId): DemandField {
  return `demand-${model}`;
}

function mapModels<T>(map: (model: ModelId) => T): Record<ModelId, T> {
  return { city: map("city"), suv: map("suv"), hybrid: map("hybrid") };
}

/**
 * Configuration de ligne correspondant aux réglages. En flux poussé, la limite
 * d'en-cours n'a aucun effet : on garde celle par défaut, pour qu'une saisie laissée
 * dans le champ désactivé ne bloque pas la simulation.
 */
export function toLineConfig(value: ControlsValue): LineConfig {
  return {
    ...DEFAULT_LINE_CONFIG,
    flow: value.flow,
    wipLimit: value.flow === "pull" ? value.wipLimit : DEFAULT_LINE_CONFIG.wipLimit,
    jidoka: value.jidoka,
    changeoverTime: value.changeoverTime,
    seed: value.seed,
  };
}

/** Séquence de lancement correspondant à la demande et au séquencement choisis. */
export function toOrders(value: ControlsValue): ModelId[] {
  return buildSequence(value.demand, value.sequencing);
}

function tagErrors(field: NumericField, messages: readonly string[]): FieldError[] {
  return messages.map((message) => ({ field, message }));
}

/**
 * Valide les réglages avec les règles du cœur (`validateLineConfig`, `validateDemand`).
 * Chaque valeur est vérifiée seule, sur une base valide, pour rattacher chaque
 * message au champ fautif.
 * @returns les erreurs par champ ; tableau vide si les réglages sont valides.
 */
export function validateControls(value: ControlsValue): FieldError[] {
  const config = toLineConfig(value);
  const lineErrors = LINE_FIELDS.flatMap((field) =>
    tagErrors(field, validateLineConfig({ ...DEFAULT_LINE_CONFIG, [field]: config[field] })),
  );
  const demandErrors = MODEL_IDS.flatMap((model) =>
    tagErrors(demandField(model), validateDemand({ ...NO_DEMAND, [model]: value.demand[model] })),
  );
  return [...lineErrors, ...demandErrors];
}

interface ChoiceOption<T extends string> {
  readonly value: T;
  readonly label: string;
  readonly hint: string;
}

const FLOW_OPTIONS: readonly ChoiceOption<FlowMode>[] = [
  { value: "push", label: "Poussé", hint: "chaque poste produit dès qu'il le peut" },
  {
    value: "pull",
    label: "Tiré (kanban)",
    hint: "un poste ne produit que si une carte kanban est libre en aval",
  },
];

const SEQUENCING_OPTIONS: readonly ChoiceOption<SequencingStrategy>[] = [
  { value: "batch", label: "Par lots", hint: "tous les exemplaires d'un modèle, puis le suivant" },
  {
    value: "leveled",
    label: "Lissé (Heijunka)",
    hint: "les modèles alternent au rythme de la demande",
  },
];

interface NumericSpec {
  readonly field: NumericField;
  readonly label: string;
  readonly value: number;
  readonly min?: number;
  readonly max?: number;
  readonly hint?: string;
  readonly type?: "number" | "range";
  readonly extra?: readonly Child[];
}

interface NumericView {
  readonly element: HTMLElement;
  readonly input: HTMLInputElement;
  readonly error: HTMLElement;
}

interface RadioGroup<T extends string> {
  readonly choices: readonly HTMLLabelElement[];
  read(): T;
  write(value: T): void;
}

function fieldId(field: NumericField): string {
  return `takt-${field}`;
}

function group(legend: string, ...children: readonly Child[]): HTMLFieldSetElement {
  return h("fieldset", { class: "control-group" }, h("legend", {}, legend), ...children);
}

function choice(input: HTMLInputElement, label: string, hint: string): HTMLLabelElement {
  return h(
    "label",
    { class: "choice" },
    input,
    h("span", { class: "choice-label" }, label),
    h("span", { class: "choice-hint" }, hint),
  );
}

function radioGroup<T extends string>(
  name: string,
  options: readonly ChoiceOption<T>[],
  selected: T,
): RadioGroup<T> {
  const radios = options.map((option) => ({
    option,
    input: h("input", {
      type: "radio",
      name,
      value: option.value,
      checked: option.value === selected,
    }),
  }));
  return {
    choices: radios.map(({ option, input }) => choice(input, option.label, option.hint)),
    read: () => radios.find(({ input }) => input.checked)?.option.value ?? selected,
    write(value) {
      for (const { option, input } of radios) {
        input.checked = option.value === value;
      }
    },
  };
}

function numericField(spec: NumericSpec): NumericView {
  const id = fieldId(spec.field);
  const hint =
    spec.hint === undefined ? [] : [h("p", { class: "field-hint", id: `${id}-hint` }, spec.hint)];
  const error = h("p", { class: "field-error", id: `${id}-error`, "aria-live": "polite" });
  const input = h("input", {
    id,
    type: spec.type ?? "number",
    min: spec.min ?? false,
    max: spec.max ?? false,
    step: 1,
    value: spec.value,
    "aria-describedby": [...hint, error].map((element) => element.id).join(" "),
  });
  const element = h(
    "div",
    { class: "field" },
    h("label", { for: id }, spec.label),
    input,
    ...(spec.extra ?? []),
    ...hint,
    error,
  );
  return { element, input, error };
}

function demandInput(initial: ControlsValue, model: ModelId): NumericView {
  return numericField({
    field: demandField(model),
    label: MODEL_LABELS[model],
    value: initial.demand[model],
    ...CONTROL_RANGES.demand,
  });
}

function numericFields(
  initial: ControlsValue,
  changeoverOutput: HTMLOutputElement,
): Record<NumericField, NumericView> {
  return {
    wipLimit: numericField({
      field: "wipLimit",
      label: "Limite d'en-cours (cartes kanban par stock)",
      value: initial.wipLimit,
      ...CONTROL_RANGES.wipLimit,
      hint: "Utilisée en flux tiré uniquement.",
    }),
    changeoverTime: numericField({
      field: "changeoverTime",
      label: "Changement de série (SMED)",
      value: initial.changeoverTime,
      ...CONTROL_RANGES.changeoverTime,
      hint: "Temps perdu par un poste qui change de modèle.",
      type: "range",
      extra: [changeoverOutput],
    }),
    seed: numericField({
      field: "seed",
      label: "Graine des aléas",
      value: initial.seed,
      hint: "Même graine, mêmes défauts : comparez deux réglages à armes égales.",
    }),
    "demand-city": demandInput(initial, "city"),
    "demand-suv": demandInput(initial, "suv"),
    "demand-hybrid": demandInput(initial, "hybrid"),
  };
}

/** Lit un champ numérique ; un champ vide donne NaN, que la validation refuse. */
function readNumber(input: HTMLInputElement): number {
  const raw = input.value.trim();
  return raw === "" ? Number.NaN : Number(raw);
}

function showErrors(
  fields: Readonly<Record<NumericField, NumericView>>,
  errors: readonly FieldError[],
): void {
  for (const [field, view] of Object.entries(fields)) {
    const messages = errors.filter((error) => error.field === field).map(({ message }) => message);
    setText(view.error, messages.join(" "));
    view.input.setAttribute("aria-invalid", String(messages.length > 0));
  }
}

/** Panneau de réglages monté. */
export interface Controls {
  readonly element: HTMLFormElement;
  /** Réglages actuellement saisis, valides ou non. */
  value(): ControlsValue;
  /**
   * Remplace tous les réglages saisis, comme si le joueur les avait tapés : les erreurs
   * sont recalculées et des réglages valides sont transmis à `onChange`.
   */
  set(value: ControlsValue): void;
}

/**
 * Crée le panneau de réglages. `onChange` reçoit les nouvelles valeurs à chaque saisie
 * valide ; une saisie invalide affiche ses erreurs et n'est pas transmise.
 */
export function createControls(
  initial: ControlsValue,
  onChange: (value: ControlsValue) => void,
): Controls {
  const flow = radioGroup("flow", FLOW_OPTIONS, initial.flow);
  const sequencing = radioGroup("sequencing", SEQUENCING_OPTIONS, initial.sequencing);
  const jidoka = h("input", { type: "checkbox", checked: initial.jidoka });
  const changeoverOutput = h("output", { for: fieldId("changeoverTime"), class: "field-output" });
  const fields = numericFields(initial, changeoverOutput);
  const form = h(
    "form",
    { class: "controls", novalidate: true },
    group("Mode de flux", ...flow.choices, fields.wipLimit.element),
    group(
      "Qualité",
      choice(jidoka, "Jidoka", "arrêter le poste au premier défaut (andon)"),
      fields.seed.element,
    ),
    group("Séquencement", ...sequencing.choices, fields.changeoverTime.element),
    group(
      "Demande client (voitures par modèle)",
      ...MODEL_IDS.map((model) => fields[demandField(model)].element),
    ),
  );
  const read = (): ControlsValue => ({
    flow: flow.read(),
    wipLimit: readNumber(fields.wipLimit.input),
    jidoka: jidoka.checked,
    sequencing: sequencing.read(),
    changeoverTime: readNumber(fields.changeoverTime.input),
    demand: mapModels((model) => readNumber(fields[demandField(model)].input)),
    seed: readNumber(fields.seed.input),
  });
  const refresh = (value: ControlsValue): FieldError[] => {
    fields.wipLimit.input.disabled = value.flow !== "pull";
    setText(changeoverOutput, formatCount(value.changeoverTime, "tick", "ticks"));
    const errors = validateControls(value);
    showErrors(fields, errors);
    return errors;
  };
  const submit = (value: ControlsValue): void => {
    if (refresh(value).length === 0) {
      onChange(value);
    }
  };
  const write = (value: ControlsValue): void => {
    flow.write(value.flow);
    sequencing.write(value.sequencing);
    jidoka.checked = value.jidoka;
    fields.wipLimit.input.value = String(value.wipLimit);
    fields.changeoverTime.input.value = String(value.changeoverTime);
    fields.seed.input.value = String(value.seed);
    for (const model of MODEL_IDS) {
      fields[demandField(model)].input.value = String(value.demand[model]);
    }
  };
  form.addEventListener("input", () => submit(read()));
  form.addEventListener("submit", (event) => event.preventDefault());
  refresh(initial);
  return {
    element: form,
    value: read,
    set(value) {
      write(value);
      submit(read());
    },
  };
}
