# Takt — la ligne TPS jouable

> Projet de la Nuit de l'Info 2026 pour le défi **« Développez façon TPS »** de Toyota Motor Manufacturing France.

**Takt** est un simulateur jouable d'une ligne d'assemblage inspirée du Toyota Production System.
Le joueur pilote une ligne de cinq postes (emboutissage, soudure, peinture, montage, contrôle) et découvre
par l'expérience pourquoi le flux tiré, le Jidoka, le Heijunka et le Kaizen changent tout.

## L'usine logicielle derrière le produit

Le produit est fabriqué comme une voiture sur la ligne d'Onnaing : la qualité est construite à chaque poste,
pas contrôlée en bout de chaîne.

| Principe TPS                                     | Dans ce dépôt                                                                                                        |
| ------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------- |
| **Jidoka** — la ligne s'arrête au premier défaut | Le workflow Toyota et la CI bloquent tout merge si un test, le typage, le lint ou le Quality Gate SonarCloud échoue. |
| **Poka-yoke** — empêcher l'erreur d'entrer       | Hook `pre-commit` local, TypeScript strict, Biome (lint + format), fins de ligne LF imposées.                        |
| **Kaizen** — amélioration continue               | Petits incréments livrés par pull request, chacun mesuré par SonarCloud.                                             |
| **Heijunka** — lissage                           | Un rythme de livraison régulier toute la nuit, sans rush final.                                                      |

## Démarrer

```bash
npm ci
npm run dev        # serveur de développement
npm run verify     # lint + typage + tests avec couverture (le même contrôle que la CI)
```

## Licence

MIT — voir [LICENSE](LICENSE).
