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

## Comment jouer

Au lancement : **choisis la spécialité principale de ton héros** — une classe (Guerrier, Rôdeur, Mage, Clerc) ou un métier (Bûcheron, Mineur, Cueilleur, Bâtisseur, Fermier, Chasseur, Cuisinier, Forgeron, Érudit, Druide) — et, si tu veux, une secondaire de l'autre type (★ = affinité) et **la vitesse d'évolution du monde** (Figé, Lent, Normal, Rapide). Le monde vit ensuite sans toi : des hameaux se fondent et grandissent, des tanières de loups apparaissent, les forêts repoussent.

- **Toucher un arbre, un rocher ou un buisson** : il est ajouté à la file d'ordres
- **Appui long + glisser** : tout ce qui est récoltable dans la zone
- **Glisser** : déplacer la vue (◎ pour recentrer)
- **Zoom** : pincer à deux doigts, molette de la souris, ou boutons − / + (de 0,5× à 3×, mémorisé)
- **Toucher le sol** : aller là (annule la file)
- **Toucher un bâtiment** : chantier → construire ; entrepôt → déposer ; cabane → dormir
- **Toucher un loup** : l'attaquer
- **Toucher une tanière** : la détruire (toi seul peux en donner l'ordre)
- **Toucher une montagne** (ou une paroi sous terre) : la creuser · **Escalier** : relie la plaine et un plateau
- **Toucher une entrée de grotte ou de mine** : voir le sous-sol (et la sortie pour remonter). Les personnages y descendent seuls quand on leur donne un ordre en bas
- **Toucher une maison, un entrepôt, l'hôtel de ville** : + Étage
- **Toucher un inconnu** (nom en jaune) : discuter, offrir un cadeau, recruter
- **Toucher un portrait** : sélectionner ce personnage · **appui long** sur un portrait (ou sur un personnage de la carte) : l'ajouter au groupe · **Tous** : toute l'équipe. Les ordres partent à tout le groupe
- **Toucher un PNJ** : discuter, offrir, recruter… ou l'attaquer · un PNJ hostile (nom en rouge) : l'attaquer directement
- **Village → Relations** : relation et souvenirs de chaque faction
- **Fiche du personnage** : spécialités (principale, secondaire, affinité), occupation (ce qu'il fait sans ordre), talents, compétences, inventaire
- **Talents** : arbre général, arbre de la spécialité principale et de la secondaire (rangs 1-2) — rang 2 : atelier, rangs 3-4 : outil
- **Construire → Ateliers** : un atelier par spécialité · **Village → Outils & forge** : commander des outils (un Forgeron les fabrique)
- **Construire** : choisir un plan, le **glisser** à l'endroit voulu, valider (**+ Encore** pour en poser plusieurs, **↶** pour retirer le dernier)
- **Toucher une maison → Intérieur** : poser des meubles (lit, coffre, table, chaise, cheminée)
- **Toucher un de tes bâtiments** : construire, déplacer, annuler un chantier, déposer, dormir, ouvrir le village
- **Village** : rang du village, taille de l'équipe, conditions, technologies (hôtel de ville requis)
- **Toucher la carte en bas à gauche** (ou ton personnage) : sa fiche complète · **👁** : masquer l'interface
- **❚❚ ▶ ▶▶ ▶▶▶** : pause et vitesses · **⚙** : nouvelle partie
- `?seed=1234&evo=1&class=mage` dans l'adresse : lancer directement un monde précis

## Structure

```
src/
  main.ts              point d'entrée, configuration de Phaser
  config.ts            constantes (taille des tuiles, de la carte)
  game/                logique du jeu (sans affichage, ou presque)
    colony.ts          état de la partie : monde, stock, bâtiments, personnages, loups, sauvegarde
    world.ts           génération du monde, terrain, objets récoltables
    noise.ts           bruit et aléatoire déterministes (graine)
    clock.ts           temps, saisons, jour/nuit
    items.ts           ressources, inventaire, stock
    buildings.ts       plans de construction
    Villager.ts        personnage : ordres, besoins, combat
    Wolf.ts            loup : chasse nocturne
    traits.ts          personnalités des PNJ, confiance
    factions.ts        relations avec les factions
    classtree.ts       arbres de talents par classe
    skills.ts          compétences, arbre de talents, métiers
    classes.ts         classes de combat, vitesses d'évolution du monde
    jobs.ts            métiers, arbres des métiers, outils, affinités, vitesses de progression
    evolution.ts       monde vivant : hameaux, tanières, repousse des forêts
    tech.ts            technologies et rangs du village
    appearance.ts      apparences des personnages
    pathfinding.ts     recherche de chemin
  scenes/
    BootScene.ts       graphismes : tuiles Kenney (16 px affichées en 32 px) + éléments dessinés en code
    NewGameScene.ts    écran de création de partie
    GameScene.ts       carte, caméra, touches, placement des bâtiments
    UIScene.ts         interface : stocks, heure, personnage, menus, nuit
src/assets/kenney/     planches de tuiles Kenney et licences
docs/GAME_DESIGN.md    vision, décisions, règles et feuille de route
```

## Crédits

Graphismes : packs **Tiny Town** et **Tiny Dungeon** de [Kenney](https://kenney.nl) (licence CC0, domaine public), récupérés sur [OpenGameArt](https://opengameart.org/users/kenney).
Licences dans `src/assets/kenney/`. L'eau, le feu de camp, les rochers et les baies sont dessinés en code dans le même style.
