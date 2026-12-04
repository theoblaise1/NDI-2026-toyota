# Journal des versions

Le format suit [Keep a Changelog](https://keepachangelog.com/fr/1.1.0/) et le projet suit le
[versionnage sémantique](https://semver.org/lang/fr/).

## 1.0.0 — 2026-12-04

Première version complète, livrée pendant la Nuit de l'Info 2026 pour le défi Toyota
« Développez façon TPS ».

### Le simulateur

- Ligne de cinq postes (emboutissage, soudure, peinture, montage, contrôle) simulée à temps discret,
  déterministe à graine égale : flux poussé ou tiré (kanban), Jidoka, retouche au contrôle final.
- Séquencement par lots ou lissé (Heijunka), avec le temps de changement de série (SMED).
- Indicateurs : débit, délai moyen, en-cours, rendement premier passage, défauts livrés, andons,
  retouches, changements de série, respect du takt et goulot.
- **Yamazumi** : la pile de chaque poste (temps de cycle et changement de série amorti) face au takt,
  le goulot et le taux d'équilibrage de la ligne.
- **Parcours Kaizen** en cinq étapes, un principe à la fois : ligne à l'ancienne, flux tiré, Jidoka,
  Heijunka, SMED. Chaque leçon est vérifiée par la simulation sur quatre graines.
- **Bilan Kaizen** : chaque production terminée s'inscrit et chaque indicateur est comparé à l'essai
  précédent.
- Partage d'une ligne par lien et QR code : les réglages vivent dans le fragment de l'URL.
- Accessibilité : pilotage complet au clavier, tableaux à en-têtes, statuts jamais portés par la
  seule couleur, régions live polies, couleurs choisies pour un contraste AA en thème clair comme sombre.

### L'usine logicielle

- TypeScript strict, Biome, Vitest avec couverture complète, hook `pre-commit` Poka-yoke.
- Chaque incrément passe par une pull request : lint, typage, tests, construction, `npm audit` et
  Quality Gate SonarCloud avant d'entrer sur `main`, branche protégée.
- Livraison continue sur GitHub Pages, sous une politique de sécurité du contenu stricte.
- Garde-fous : fichier d'appel Toyota vérifié par empreinte, page d'entrée complète.
