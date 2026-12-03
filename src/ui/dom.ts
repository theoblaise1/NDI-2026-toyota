/**
 * Petits utilitaires DOM typés. Le texte n'est jamais interprété comme du HTML :
 * les enfants de type chaîne deviennent des nœuds texte et les mises à jour passent
 * par `textContent`, ce qui ferme la porte aux injections.
 */

/** Valeur d'attribut : `true` pose un attribut booléen, `false` l'omet. */
export type AttributeValue = string | number | boolean;

/** Attributs HTML à poser sur un élément (`class`, `aria-*`, `data-*`…). */
export type Attributes = Readonly<Record<string, AttributeValue>>;

/** Enfant d'un élément : un nœud, ou du texte brut. */
export type Child = Node | string;

/** Vue montée : son élément racine et sa mise à jour à partir des données affichées. */
export interface View<T> {
  readonly element: HTMLElement;
  update(data: T): void;
}

/** Variante « texte » d'un glyphe Unicode, pour éviter un rendu en emoji. */
const TEXT_PRESENTATION = "\uFE0E";

function applyAttribute(element: Element, name: string, value: AttributeValue): void {
  if (value === false) {
    return;
  }
  element.setAttribute(name, value === true ? "" : String(value));
}

/** Crée un élément avec ses attributs et ses enfants (le texte reste du texte). */
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attributes: Attributes = {},
  ...children: readonly Child[]
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) {
    applyAttribute(element, name, value);
  }
  element.append(...children);
  return element;
}

/** Retire tous les enfants d'un nœud. */
export function clear(node: ParentNode): void {
  node.replaceChildren();
}

/**
 * Remplace le texte d'un nœud seulement s'il change : une région live n'est ainsi
 * pas réannoncée à l'identique par les lecteurs d'écran.
 */
export function setText(node: Node, text: string): void {
  if (node.textContent !== text) {
    node.textContent = text;
  }
}

/** Glyphe décoratif, masqué aux technologies d'assistance (le sens est porté par le texte). */
export function icon(glyph: string): HTMLSpanElement {
  return h("span", { class: "icon", "aria-hidden": "true" }, glyph + TEXT_PRESENTATION);
}

/** Texte réservé aux technologies d'assistance, invisible à l'écran. */
export function visuallyHidden(text: string): HTMLSpanElement {
  return h("span", { class: "visually-hidden" }, text);
}
