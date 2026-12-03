// @vitest-environment happy-dom
import qrcode from "qrcode-generator";
import { describe, expect, it } from "vitest";
import { createQrSvg } from "./qr";

const URL_TEXT = "https://exemple.test/takt/#v=1&f=push&w=2&j=0&s=batch&c=3&d=8.4.4&g=2026";
const LABEL = "QR code du lien de ce scénario";
const QUIET_ZONE = 4;
/** Un rectangle par suite de modules sombres : `M x y h n v1 h-n z`. */
const RUN = /M(\d+) (\d+)h(\d+)v1h-\3z/g;

/** Symbole de référence, calculé directement par la bibliothèque (texte ASCII). */
function referenceSymbol(text: string) {
  const qr = qrcode(0, "M");
  qr.addData(text);
  qr.make();
  return qr;
}

/** Modules sombres attendus, en coordonnées du SVG (zone de silence comprise). */
function expectedCells(text: string): string[] {
  const qr = referenceSymbol(text);
  const size = qr.getModuleCount();
  const cells = Array.from({ length: size * size }, (_, index) => ({
    x: index % size,
    y: Math.floor(index / size),
  }));
  return cells
    .filter(({ x, y }) => qr.isDark(y, x))
    .map(({ x, y }) => `${x + QUIET_ZONE},${y + QUIET_ZONE}`)
    .sort();
}

/** Modules couverts par les rectangles du chemin. */
function drawnCells(d: string): string[] {
  return [...d.matchAll(RUN)]
    .flatMap(([, x, y, length]) =>
      Array.from({ length: Number(length) }, (_, offset) => `${Number(x) + offset},${y}`),
    )
    .sort();
}

function pathOf(svg: SVGSVGElement): string {
  return svg.querySelector("path")?.getAttribute("d") ?? "";
}

describe("createQrSvg", () => {
  it("construit un SVG accessible : rôle image, titre relié, rendu net", () => {
    const svg = createQrSvg(URL_TEXT, LABEL);
    const title = svg.firstElementChild;

    expect(svg.namespaceURI).toBe("http://www.w3.org/2000/svg");
    expect(svg.getAttribute("role")).toBe("img");
    expect(svg.getAttribute("shape-rendering")).toBe("crispEdges");
    expect(title?.tagName.toLowerCase()).toBe("title");
    expect(title?.textContent).toBe(LABEL);
    expect(svg.getAttribute("aria-labelledby")).toBe(title?.id);
  });

  it("regroupe tous les modules sombres dans un seul chemin couleur du texte", () => {
    const svg = createQrSvg(URL_TEXT, LABEL);
    const paths = svg.querySelectorAll("path");

    expect(svg.children).toHaveLength(2);
    expect(paths).toHaveLength(1);
    expect(paths[0]?.getAttribute("fill")).toBe("currentColor");
  });

  it("dessine exactement les modules du symbole, entourés de la zone de silence", () => {
    const svg = createQrSvg(URL_TEXT, LABEL);
    const size = referenceSymbol(URL_TEXT).getModuleCount() + 2 * QUIET_ZONE;
    const d = pathOf(svg);

    expect(svg.getAttribute("viewBox")).toBe(`0 0 ${size} ${size}`);
    expect(d.replaceAll(RUN, "")).toBe("");
    expect(drawnCells(d)).toEqual(expectedCells(URL_TEXT));
  });

  it("donne le même dessin pour le même texte, et un autre pour un autre texte", () => {
    const first = createQrSvg(URL_TEXT, LABEL);
    const again = createQrSvg(URL_TEXT, LABEL);
    const other = createQrSvg(`${URL_TEXT}0`, LABEL);

    expect(pathOf(again)).toBe(pathOf(first));
    expect(again.getAttribute("viewBox")).toBe(first.getAttribute("viewBox"));
    expect(pathOf(other)).not.toBe(pathOf(first));
  });

  it("donne à chaque QR code un titre d'identifiant unique dans la page", () => {
    const ids = [createQrSvg(URL_TEXT, LABEL), createQrSvg(URL_TEXT, LABEL)].map((svg) =>
      svg.getAttribute("aria-labelledby"),
    );

    expect(new Set(ids).size).toBe(2);
  });

  it("encode le texte en UTF-8 sans confondre les caractères hors Latin-1", () => {
    expect(pathOf(createQrSvg("€", LABEL))).not.toBe(pathOf(createQrSvg("¬", LABEL)));
  });
});
