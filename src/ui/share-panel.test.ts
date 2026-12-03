// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import {
  type ClipboardWriter,
  COPY_DONE,
  COPY_FALLBACK,
  createSharePanel,
  QR_LABEL,
  SHARE_INTRO,
  type SharePanelOptions,
} from "./share-panel";

const FIRST_URL = "https://exemple.test/takt/#v=1&f=push&w=2&j=0&s=batch&c=3&d=8.4.4&g=2026";
const OTHER_URL = "https://exemple.test/takt/#v=1&f=pull&w=2&j=1&s=leveled&c=3&d=8.4.4&g=2026";

function mount(options?: SharePanelOptions) {
  const panel = createSharePanel(options);
  document.body.replaceChildren(panel.element);
  panel.update(FIRST_URL);
  const find = <T extends Element>(selector: string): T => {
    const found = panel.element.querySelector<T>(selector);
    if (found === null) {
      throw new Error(`Élément introuvable : ${selector}`);
    }
    return found;
  };
  const input = find<HTMLInputElement>("input");
  const status = find('[role="status"]');
  const qrCode = (): SVGSVGElement => find<SVGSVGElement>(".share-qr svg");
  /** Clique sur « Copier le lien » et attend l'annonce du résultat. */
  const copy = async (): Promise<string | null> => {
    find<HTMLButtonElement>("button").click();
    await vi.waitFor(() => expect(status.textContent).not.toBe(""));
    return status.textContent;
  };
  return { panel, input, status, qrCode, copy };
}

function clipboardWith(writeText: ClipboardWriter["writeText"]): SharePanelOptions {
  return { clipboard: { writeText } };
}

describe("createSharePanel", () => {
  it("explique le partage et présente le lien dans un champ étiqueté en lecture seule", () => {
    const { panel, input } = mount();

    expect(panel.element.querySelector(".share-intro")?.textContent).toBe(SHARE_INTRO);
    expect(input.readOnly).toBe(true);
    expect(input.value).toBe(FIRST_URL);
    expect(input.labels?.[0]?.textContent).toBe("Lien de ce scénario");
  });

  it("affiche le QR code du lien, nommé pour les technologies d'assistance", () => {
    const { qrCode } = mount();

    expect(qrCode().querySelector("title")?.textContent).toBe(QR_LABEL);
  });

  it("ne redessine le QR code que si le lien change", () => {
    const { panel, input, qrCode } = mount();
    const first = qrCode();
    panel.update(FIRST_URL);

    expect(qrCode()).toBe(first);
    panel.update(OTHER_URL);
    expect(qrCode()).not.toBe(first);
    expect(input.value).toBe(OTHER_URL);
  });

  it("copie le lien dans le presse-papiers fourni et l'annonce", async () => {
    const writeText = vi.fn<ClipboardWriter["writeText"]>().mockResolvedValue(undefined);
    const { copy } = mount(clipboardWith(writeText));

    expect(await copy()).toBe(COPY_DONE);
    expect(writeText).toHaveBeenCalledWith(FIRST_URL);
  });

  it("utilise par défaut le presse-papiers du navigateur", async () => {
    const { copy } = mount();

    expect(await copy()).toBe(COPY_DONE);
    expect(await navigator.clipboard.readText()).toBe(FIRST_URL);
  });

  it.each<[string, SharePanelOptions]>([
    ["refuse l'écriture", clipboardWith(() => Promise.reject(new Error("Permission refusée")))],
    ["est indisponible", { clipboard: undefined }],
  ])("sélectionne le lien et invite à le copier si le presse-papiers %s", async (_, options) => {
    const { input, copy } = mount(options);

    expect(await copy()).toBe(COPY_FALLBACK);
    expect(document.activeElement).toBe(input);
    expect([input.selectionStart, input.selectionEnd]).toEqual([0, FIRST_URL.length]);
  });

  it("efface l'annonce de copie quand le lien change", async () => {
    const { panel, status, copy } = mount();
    await copy();
    panel.update(OTHER_URL);

    expect(status.textContent).toBe("");
  });
});
