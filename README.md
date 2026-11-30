# RPG Simulator

Jeu de simulation de village en vue du dessus (style Stardew Valley), pensé pour le **mobile**, en **mode paysage**.

Tu incarnes un personnage que tu **contrôles indirectement** : tu lui donnes des ordres (couper du bois, construire…),
et il les exécute seul. En rencontrant d'autres personnages, tu gagneras leur confiance pour pouvoir leur donner des ordres aussi.

## Stack

- [Phaser 3](https://phaser.io/) + TypeScript + [Vite](https://vitejs.dev/)
- Installable sur téléphone (PWA), déployé automatiquement sur GitHub Pages

## Lancer le jeu en local

```bash
npm install
npm run dev
```

Ouvre l'adresse affichée (sur téléphone : même Wi-Fi, utilise l'adresse « Network »).

## Structure

```
src/
  main.ts            point d'entrée, configuration de Phaser
  config.ts          constantes (taille des tuiles, de la carte)
  game/
    world.ts         données du monde (terrain, arbres) — sans affichage
    pathfinding.ts   recherche de chemin (BFS)
    Villager.ts      personnage + exécution des ordres
  scenes/
    BootScene.ts     génère les textures provisoires
    GameScene.ts     carte, caméra, gestion des touches
    UIScene.ts       interface (ressources, aide)
public/              manifest PWA et icônes
```

## Prototype actuel

- Carte 40×40 générée, avec lac et forêt
- Toucher le sol : le personnage s'y rend (pathfinding)
- Toucher un arbre : le personnage va le couper et récolte 3 bois

## Idées pour la suite

Construction de bâtiments, besoins des personnages (faim, énergie), PNJ et système de confiance,
cycle jour/nuit, sauvegarde automatique, vrais graphismes (packs gratuits Kenney.nl).
