export const APP_TITLE = "Takt";
export const APP_TAGLINE = "La ligne TPS jouable : construisez la qualité à chaque poste.";

/** Monte l'application dans l'élément racine fourni. */
export function mountApp(root: HTMLElement): void {
  const header = document.createElement("header");
  header.className = "app-header";

  const title = document.createElement("h1");
  title.textContent = APP_TITLE;

  const tagline = document.createElement("p");
  tagline.className = "app-tagline";
  tagline.textContent = APP_TAGLINE;

  header.append(title, tagline);
  root.replaceChildren(header);
}
