/**
 * Politique de sécurité du contenu (CSP) de la page publiée. GitHub Pages n'envoie pas
 * d'en-têtes HTTP choisis par le site : la politique est donc posée par une balise
 * <meta>, ajoutée à la construction seulement (le serveur de développement de Vite
 * injecte des styles en ligne, qu'elle bloquerait). Elle n'autorise que les ressources
 * servies par le site lui-même : aucun script ni style en ligne, aucun objet, aucune base
 * réécrite, aucune cible de formulaire.
 */
import type { HtmlTagDescriptor, Plugin } from "vite";

export const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join("; ");

/** Balise <meta> de la politique, placée en tête de <head>, avant toute ressource. */
export function cspTag(policy: string = CONTENT_SECURITY_POLICY): HtmlTagDescriptor {
  return {
    tag: "meta",
    attrs: { "http-equiv": "Content-Security-Policy", content: policy },
    injectTo: "head-prepend",
  };
}

/** Plugin Vite qui pose la politique dans la page construite. */
export function cspPlugin(policy: string = CONTENT_SECURITY_POLICY): Plugin {
  return {
    name: "takt-content-security-policy",
    apply: "build",
    transformIndexHtml: () => [cspTag(policy)],
  };
}
