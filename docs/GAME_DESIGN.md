# Game design — RPG Simulator

Document vivant : on le met à jour au fil des décisions.

## Vision

Bac à sable de **survie en 2D**, vue du dessus, en **paysage sur mobile**, solo.
Inspiration : *Kenshi* (pas de but imposé, on se fabrique ses propres histoires) dans un style *Stardew Valley*.
Le joueur **ne contrôle pas directement** ses personnages : il leur donne des ordres, ils les exécutent seuls.
À long terme : une dimension *tower defense* (défendre le village la nuit avec des ressources et des défenses).

## Principes décidés

| Sujet | Décision |
|---|---|
| Temps | Continu, boutons **pause / x1 / x2 / x3**. **20 min réelles = 24 h de jeu** (1 s = 1,2 min de jeu) |
| Saisons | 4 saisons de 7 jours. Jour de ~16 h en plein été, ~8 h en plein hiver, 12 h aux équinoxes |
| Mort | Possible (faim, ennemis) |
| Ambiance | Survie, **dangers la nuit** |
| But | Aucun : bac à sable libre |
| Contrôle | Indirect : ordres, file d'ordres |
| Plateforme | Mobile, paysage, tactile |

## Systèmes

### 1. Ordres et file d'ordres
- Toucher un élément du monde (arbre, rocher, buisson, sol, bâtiment) ouvre les actions possibles.
- Les ordres s'empilent dans une **file**, exécutée dans l'ordre par le personnage.
- **Ramassage rapide (sélection par zone)** : appui long, glisser pour dessiner un rectangle, relâcher.
  Tout ce qui est récoltable dans la zone est ajouté à la file du personnage.
  La même mécanique servira plus tard pour construire, abattre, labourer, etc.
- Les ordres restent donnés pendant la **pause**.

### 2. Inventaire et stocks
- Chaque personnage a un **nombre limité d'emplacements** (slots) ; une pile a une taille maximale par type de ressource.
- Inventaire plein : le personnage doit aller déposer au **stock** avant de continuer.
- Les **stocks du village** (bois, pierre, nourriture…) sont **visibles à l'écran** en permanence.
- Les bâtiments de stockage ont eux aussi une capacité.

### 3. Besoins et malus
- Besoins : faim, énergie (puis soif, température, moral).
- Besoin non satisfait : **malus** progressifs (vitesse, efficacité, humeur), puis dégâts, puis mort.
- Le personnage mange et dort seul s'il le peut ; le joueur peut forcer un ordre.

### 4. Construction
- Plans de bâtiments posés au sol, construits par un personnage, qui consomment des ressources.
- Premiers bâtiments : feu de camp, cabane (repos), stockage, puis défenses.

### 5. Jour / nuit et dangers
- Le jour : récolte, construction. La nuit : **dangers** (créatures, froid).
- Plus tard : défenses (palissades, tours) alimentées par les ressources.

### 6. PNJ, personnalité et confiance
- Les PNJ rencontrés ont chacun une **personnalité**, y compris des traits **négatifs** (paresseux, glouton, peureux…).
- Une **jauge de confiance** monte quand on les aide ; à un seuil, on peut leur **proposer de rejoindre** le village.
- Le joueur **choisit qui recruter ou non** : un mauvais recrutement a un coût.
- Une fois recruté, le PNJ reçoit des ordres comme les autres personnages.

## Feuille de route proposée

1. ✅ **Fondations** : pause/vitesses, cycle jour/nuit saisonnier, file d'ordres, ramassage rapide par zone
2. **Inventaire** : slots par personnage, stock visible à l'écran, dépôt au stock
3. **Construction** : menu de plans, première cabane, stockage
4. **Besoins** : faim, énergie, malus, mort ; nourriture (baies, chasse)
5. **Nuit dangereuse** : premiers ennemis, feu de camp, défense simple
6. **PNJ** : apparition, personnalités, confiance, recrutement
7. **Sauvegarde**, puis **vrais graphismes** (Kenney, CC0) et sons
8. Plus tard : tower defense, génération de carte plus riche, factions

## Questions ouvertes

- Nombre de slots par personnage et taille des piles (proposition : 8 slots, piles de 20).
- Types d'ennemis de la nuit.
- Taille et forme du monde (carte fixe, ou générée à chaque partie).
