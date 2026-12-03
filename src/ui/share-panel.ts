/**
 * Panneau « Partager cette ligne » : le lien du scénario courant, un bouton pour le
 * copier et son QR code, pour rouvrir la même ligne sur un autre poste ou un téléphone.
 */
import { createQrSvg } from "../share/qr";
import { h, setText, type View } from "./dom";

/** Presse-papiers en écriture, injectable pour les tests. */
export interface ClipboardWriter {
  writeText(text: string): Promise<void>;
}

export interface SharePanelOptions {
  /**
   * Presse-papiers ; `undefined` s'il est indisponible (contexte non sécurisé, par
   * exemple). Absent, c'est celui du navigateur.
   */
  readonly clipboard?: ClipboardWriter | undefined;
}

export const SHARE_INTRO =
  "Partagez ce scénario : le lien et le QR code rouvrent la ligne " +
  "avec les mêmes réglages et la même graine.";
export const COPY_DONE = "Lien copié.";
export const COPY_FALLBACK =
  "Copie automatique impossible : le lien est sélectionné dans le champ, " +
  "copiez-le avec Ctrl+C (⌘+C sur Mac).";
export const QR_LABEL = "QR code du lien de ce scénario";

const URL_FIELD_ID = "takt-share-url";

/** Écrit le texte dans le presse-papiers ; faux s'il est indisponible ou refuse. */
async function writeToClipboard(
  clipboard: ClipboardWriter | undefined,
  text: string,
): Promise<boolean> {
  if (clipboard === undefined) {
    return false;
  }
  try {
    await clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

function urlField(input: HTMLInputElement, copyButton: HTMLButtonElement): HTMLDivElement {
  return h(
    "div",
    { class: "share-field" },
    h("label", { for: input.id }, "Lien de ce scénario"),
    h("div", { class: "share-row" }, input, copyButton),
  );
}

/**
 * Crée le panneau de partage. `update(url)` affiche un nouveau lien ; le QR code n'est
 * redessiné que si le lien change réellement.
 */
export function createSharePanel(options: SharePanelOptions = {}): View<string> {
  const clipboard = "clipboard" in options ? options.clipboard : navigator.clipboard;
  const input = h("input", { id: URL_FIELD_ID, class: "share-url", type: "url", readonly: true });
  const copyButton = h("button", { type: "button", class: "share-copy" }, "Copier le lien");
  const status = h("p", { class: "share-status", role: "status" });
  const qr = h("div", { class: "share-qr" });
  const copy = async (): Promise<void> => {
    if (await writeToClipboard(clipboard, input.value)) {
      setText(status, COPY_DONE);
      return;
    }
    input.focus();
    input.select();
    setText(status, COPY_FALLBACK);
  };
  copyButton.addEventListener("click", () => {
    void copy();
  });
  return {
    element: h(
      "div",
      { class: "share" },
      h(
        "div",
        { class: "share-details" },
        h("p", { class: "share-intro" }, SHARE_INTRO),
        urlField(input, copyButton),
        status,
      ),
      qr,
    ),
    update(url) {
      if (url === input.value) {
        return;
      }
      input.value = url;
      setText(status, "");
      qr.replaceChildren(createQrSvg(url, QR_LABEL));
    },
  };
}
