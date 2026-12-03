/**
 * QR code en SVG, construit nœud par nœud avec `createElementNS` : aucun balisage n'est
 * interprété. Tous les modules sombres tiennent dans un seul chemin, peint avec
 * `currentColor` pour que la feuille de style garantisse le contraste, et le symbole
 * garde sa zone de silence réglementaire.
 */
import qrcode from "qrcode-generator";

const SVG_NS = "http://www.w3.org/2000/svg";
/** Version du symbole (sa taille) choisie automatiquement selon la longueur du texte. */
const AUTO_TYPE_NUMBER = 0;
/** Correction d'erreur « M » : le symbole reste lisible avec environ 15 % de dégâts. */
const ERROR_CORRECTION = "M";
/** Marge claire exigée autour du symbole, en modules. */
const QUIET_ZONE = 4;

type QrCode = ReturnType<typeof qrcode>;

/** Compteur des titres, pour des identifiants uniques dans la page. */
let titleCount = 0;

function svgElement<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attributes: Readonly<Record<string, string>>,
): SVGElementTagNameMap[K] {
  const element = document.createElementNS(SVG_NS, tag);
  for (const [name, value] of Object.entries(attributes)) {
    element.setAttribute(name, value);
  }
  return element;
}

/**
 * Octets UTF-8 du texte, un caractère par octet : la bibliothèque encode chaque
 * caractère sur un seul octet et tronquerait sinon tout ce qui dépasse le Latin-1.
 */
function toByteString(text: string): string {
  return Array.from(new TextEncoder().encode(text), (byte) => String.fromCodePoint(byte)).join("");
}

/** Rectangle d'une suite de `length` modules sombres, décalé de la zone de silence. */
function runPath(row: number, start: number, length: number): string {
  return `M${start + QUIET_ZONE} ${row + QUIET_ZONE}h${length}v1h-${length}z`;
}

/** Chemin d'une rangée : un rectangle par suite de modules sombres consécutifs. */
function rowPath(qr: QrCode, row: number): string {
  const size = qr.getModuleCount();
  const runs: string[] = [];
  let col = 0;
  while (col < size) {
    const start = col;
    while (col < size && qr.isDark(row, col)) {
      col += 1;
    }
    if (col > start) {
      runs.push(runPath(row, start, col - start));
    }
    col += 1;
  }
  return runs.join("");
}

/**
 * Crée le QR code SVG d'un texte (une URL, en pratique). `label` en est le nom
 * accessible, porté par un `<title>` relié par `aria-labelledby`.
 */
export function createQrSvg(text: string, label: string): SVGSVGElement {
  const qr = qrcode(AUTO_TYPE_NUMBER, ERROR_CORRECTION);
  qr.addData(toByteString(text));
  qr.make();
  const modules = qr.getModuleCount();
  const size = modules + 2 * QUIET_ZONE;
  titleCount += 1;
  const titleId = `takt-qr-title-${titleCount}`;
  const title = svgElement("title", { id: titleId });
  title.textContent = label;
  const rows = Array.from({ length: modules }, (_, row) => rowPath(qr, row));
  const svg = svgElement("svg", {
    class: "qr-code",
    viewBox: `0 0 ${size} ${size}`,
    role: "img",
    "aria-labelledby": titleId,
    "shape-rendering": "crispEdges",
  });
  svg.append(title, svgElement("path", { d: rows.join(""), fill: "currentColor" }));
  return svg;
}
