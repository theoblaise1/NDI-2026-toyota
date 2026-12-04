# Takt — la ligne TPS jouable

> Projet de la Nuit de l'Info 2026 pour le défi **« Développez façon TPS »** de Toyota Motor Manufacturing France.

**Takt** est un simulateur jouable d'une ligne d'assemblage inspirée du Toyota Production System.
Le joueur pilote une ligne de cinq postes (emboutissage, soudure, peinture, montage, contrôle) et découvre
par l'expérience pourquoi le flux tiré, le Jidoka, le Heijunka et le Kaizen changent tout.

**Jouer en ligne : <https://theoblaise1.github.io/NDI-2026-toyota/>**

## Comment jouer

1. **Suivez le parcours Kaizen** : cinq étapes, un principe à la fois. Chaque étape règle la ligne pour vous et
   dit ce qu'il faut observer ; chaque leçon est vérifiée par la simulation (tests de `core/kaizen-path`).

   | Étape                 | Principe                   | Ce que vous observez                                                        |
   | --------------------- | -------------------------- | --------------------------------------------------------------------------- |
   | La ligne à l'ancienne | Point de départ            | Les voitures s'entassent devant la soudure et la peinture.                  |
   | Flux tiré             | Kanban (une carte)         | Chaque stock se limite à une voiture ; le délai moyen chute d'environ 15 %. |
   | Jidoka                | Arrêt au premier défaut    | Plus aucun défaut livré au client, plus aucune retouche au contrôle.        |
   | Heijunka              | Production lissée          | Les changements de série font déborder la peinture au-dessus du takt.       |
   | SMED                  | Changement de série éclair | Chaque poste tient le takt : c'est la ligne TPS.                            |

2. **Ou changez un réglage à la fois** et relancez :
   - **Flux** : _Poussé_ ou _Tiré (kanban)_, avec la limite d'en-cours (cartes kanban par stock) ;
   - **Jidoka** : chaque défaut déclenche un andon et se corrige au poste où il naît ;
   - **Séquencement** : _Par lots_ ou _Lissé (Heijunka)_, avec le temps de changement de série (SMED) ;
   - **Demande** par modèle (citadine, SUV urbain, hybride) et **graine des aléas** pour rejouer exactement le même scénario.
3. **Comparez les indicateurs** : débit, délai moyen, en-cours, rendement premier passage, défauts livrés,
   andons tirés et retouches. Le journal des événements raconte chaque arrêt de ligne.
4. **Lisez le Yamazumi** : chaque poste y empile son temps de cycle moyen et son changement de série
   amorti, face au trait du takt. Un poste au-delà du takt ne peut pas suivre la demande : c'est là
   qu'il faut faire Kaizen.
5. **Mesurez vos progrès dans le bilan Kaizen** : chaque production menée jusqu'à la dernière livraison s'y
   inscrit, sous le nom de son étape. Chaque indicateur y est comparé à l'essai précédent : ✔ en progrès,
   ✖ en recul, = stable. Le Kaizen se juge sur la trajectoire, pas sur un résultat isolé.
6. **Partagez la ligne** : les réglages vivent dans l'adresse de la page ; le panneau _Partager cette ligne_
   donne le lien et son QR code.

Raccourcis : <kbd>Espace</kbd> lecture ou pause, <kbd>→</kbd> ou <kbd>N</kbd> pas suivant, <kbd>R</kbd> réinitialiser.

## Le modèle de simulation

Takt avance par **ticks** : à chaque tick, chaque poste travaille, s'arrête ou attend. Tout est déterministe à
graine égale : un même lien rejoue exactement la même production.

| Paramètre                           | Valeur par défaut | Effet                                                                    |
| ----------------------------------- | ----------------- | ------------------------------------------------------------------------ |
| Takt (une demande client tous les…) | 8 ticks           | Le rythme à tenir ; le Yamazumi le trace en jaune.                       |
| Temps de cycle par poste et modèle  | 2 à 7 ticks       | La peinture (6 à 7 ticks) est le goulot.                                 |
| Taux de défaut par poste            | 2 % à 5 %         | La peinture est aussi la plus exposée ; le contrôle n'en crée jamais.    |
| Détection au contrôle final         | 70 %              | Sans Jidoka, 30 % des défauts arrivés au contrôle filent chez le client. |
| Arrêt andon (Jidoka) / retouche     | 4 / 8 ticks       | Corriger à la source coûte deux fois moins cher que retoucher à la fin.  |
| Changement de série (SMED)          | 3 ticks           | Réglable de 0 à 6 ticks : c'est le levier qui rend le lissage rentable.  |

## L'usine logicielle derrière le produit

Le produit est fabriqué comme une voiture sur la ligne d'Onnaing : la qualité est construite à chaque poste,
pas contrôlée en bout de chaîne.

| Principe TPS                                     | Dans ce dépôt                                                                                                        |
| ------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------- |
| **Jidoka** — la ligne s'arrête au premier défaut | Le workflow Toyota et la CI bloquent tout merge si un test, le typage, le lint ou le Quality Gate SonarCloud échoue. |
| **Poka-yoke** — empêcher l'erreur d'entrer       | Hook `pre-commit` local, TypeScript strict, Biome (lint + format), fins de ligne LF imposées.                        |
| **Kaizen** — amélioration continue               | Petits incréments livrés par pull request, chacun mesuré par SonarCloud.                                             |
| **Heijunka** — lissage                           | Un rythme de livraison régulier toute la nuit, sans rush final.                                                      |

## Architecture

```text
src/
├── core/    Le domaine, pur et sans DOM : modèle, simulation, indicateurs, Heijunka,
│            Yamazumi, parcours et bilan Kaizen. Testé seul, déterministe.
├── ui/      Les vues : leur logique de présentation est faite de fonctions pures testées à
│            part ; le rendu, accessible, est construit nœud par nœud, sans innerHTML.
├── share/   Le lien de partage (réglages dans le fragment de l'URL) et son QR code SVG.
├── build/   La politique de sécurité du contenu posée à la construction.
└── guard/   Les Poka-yoke : fichier d'appel Toyota intact, page d'entrée complète.
```

## Sécurité

- **Politique de sécurité du contenu stricte** sur la page publiée : scripts et styles servis par le site
  uniquement, rien en ligne, aucun objet, ni base ni cible de formulaire (`src/build/csp.ts`).
- **Aucun HTML interprété** : le texte passe par `textContent`, les éléments sont créés un à un.
- **Chaîne d'approvisionnement** : dépendances épinglées à la version exacte, `npm ci --ignore-scripts`,
  actions GitHub épinglées par empreinte, `npm audit` en CI et audit Trivy par l'usine Toyota.

## Démarrer

```bash
npm ci
npm run dev        # serveur de développement
npm run verify     # lint + typage + tests avec couverture (le même contrôle que la CI)
```

## Licence

MIT — voir [LICENSE](LICENSE).
