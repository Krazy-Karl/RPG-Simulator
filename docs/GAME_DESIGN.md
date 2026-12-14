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
| Difficulté | Exigeante mais **pas brutale, façon Terraria** : on progresse, on se prépare, on peut échouer sans tout perdre |
| Monde | **Généré à chaque partie** (graine/seed, sauvegardée avec la partie) |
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

## Inspiration : Kenshi (en 2D, version mobile et plus accessible)

Retenu de Kenshi : pas d'objectifs imposés, systèmes qui interagissent, escouade avec ordres en file (même en pause),
économie de base (récolte, transport, stocks spécialisés), factions avec réputation, monde qui vit sans le joueur.
Écarté : la brutalité (perte totale), l'interface lourde. Priorité : menus tactiles, ordres par zone, groupes.

Décisions :
- **Blessures par membre** : gardées pour **plus tard** (après inventaire et besoins).
- **Difficulté** : type Terraria. À préciser : conséquences de la mort (voir questions ouvertes).
- **Monde généré** à chaque partie : lacs, forêts, relief, ressources et points d'intérêt placés par graine.
- Pistes pour plus tard : factions et réputation, PNJ qui voyagent, caravanes, raids nocturnes, stockage par catégorie.

## Spécialisations : métier ou classe

- Chaque personnage a **une spécialité principale** : soit une **classe** (combat : Guerrier, Rôdeur, Mage, Clerc), soit un **métier** (Bûcheron, Mineur, Cueilleur, Bâtisseur, Fermier, Chasseur, Cuisinier, Forgeron, Érudit, Druide).
- Il peut avoir **une spécialité secondaire de l'autre type** (ex. métier Bûcheron + sous-classe Guerrier, ou classe Mage + sous-métier Druide).
- La principale progresse à vitesse normale ; la secondaire **plus lentement** (×0,5) et son arbre est **limité aux rangs 1-2**.
- **Affinités** (paires liées) : la secondaire progresse plus vite (×0,8) et une **synergie** donne un bonus.
  Bûcheron/Mineur/Forgeron/Bâtisseur ↔ Guerrier · Chasseur ↔ Rôdeur · Druide/Érudit ↔ Mage · Cueilleur/Fermier/Cuisinier ↔ Clerc · Druide ↔ Clerc.
- Vitesses de progression réglables (constantes `PROGRESSION`).
- Chaque spécialité a son **arbre** (3-4 branches × 4 rangs). Points : principale = 1 par niveau ; secondaire = 1 tous les 2 niveaux.
- **Ateliers et outils** : rang 1 libre ; **rang 2 : l'atelier de la spécialité** (constructible dès qu'un personnage atteint le niveau 2 ; Forge et Cuisine dès qu'un Forgeron ou un Cuisinier est dans l'équipe, car ils ne progressent qu'à leur atelier) ; **rangs 3-4 : l'outil** de la spécialité, fabriqué à la Forge par un Forgeron (fer, bois).
- Nouveaux métiers : Fermier (entretient les champs), Chasseur (gibier : viande, peaux), Cuisinier (repas plus nourrissants à la cuisine), Forgeron (outils à la forge), Érudit (accélère la recherche), Druide (fait pousser la nature).
- Migration : Druide (classe) → métier Druide ; Artisan nain → métier Bâtisseur.
- Ateliers (14) : Scierie, Taillerie, Herboristerie, Charpenterie, Grange, Pavillon de chasse, Cuisine, Forge, Bibliothèque, Cercle druidique (métiers) ; Caserne, Archerie, Tour arcanique, Chapelle (classes). Un seul de chaque.
- Outils (14) : Hache, Pioche, Faucille, Marteau, Houe, Arc de chasse, Ustensiles, Pince de forge, Grimoire, Serpe d'or (métiers) ; Épée, Arc long, Bâton runique, Relique (classes). Commandés dans Village → Outils & forge, fabriqués par un personnage au métier/occupation Forgeron. Un outil au village : rangs 3-4 + 10 % dans l'activité du métier.
- Activités : Fermier (entretient un champ : +2 nourriture, 1 fois/heure/champ), Chasseur (cerfs : 3 viande + 1 peau), Cuisinier (2 nourriture → 1 repas = +45 de satiété, mangé en priorité), Forgeron (outils), Érudit (recherche ×1,5 pendant qu'il étudie), Druide (plante des arbres près du camp, croissance périodique).
- Gibier : jusqu'à 5 cerfs, le jour comme la nuit ; ils fuient à 4 cases.

## Feuille de route

1. ✅ **Fondations** : pause/vitesses, cycle jour/nuit saisonnier, file d'ordres, ramassage rapide par zone
2. ✅ **Inventaire** : 8 emplacements (piles de 20), stock du village visible, dépôt automatique, entrepôts pleins
3. ✅ **Construction** : entrepôt (+150), feu de camp (lumière), cabane 2×2 (lit). Le personnage va chercher les matériaux au stock, les livre, puis construit
4. ✅ **Besoins** : faim, énergie, santé ; malus (−30 % vitesse et travail) ; repas et sommeil automatiques ; mort et réapparition
5. ✅ **Nuit dangereuse (première version)** : loups la nuit, combat automatique, le feu les tient à distance, la cabane protège, ils partent à l'aube
6. ✅ **PNJ (première version)** : un inconnu au départ puis un tous les 3 jours (max 3), 2 traits chacun dont certains négatifs, confiance (discuter +8 une fois par jour, cadeau de 3 nourriture +15), recrutement à 60 %, plusieurs personnages contrôlables (onglets)
6b. ✅ **Vie autonome et progression** : métiers (Libre, Bûcheron, Mineur, Cueilleur, Bâtisseur, Garde, Attente), compétences qui progressent en pratiquant, arbre de talents (4 branches × 3), inconnus qui dorment la nuit et repartent s'ils sont ignorés
6c. ✅ **Monde vivant et classes** : écran de création (classe du héros, vitesse d'évolution), hameaux indépendants, tanières de loups, repousse des forêts, 6 classes fantastiques
6d. ✅ **Village et technologies** : rangs (Campement → Village → Bourg → Ville) avec conditions et taille d'équipe maximale, hôtel de ville, 8 technologies, nouveaux bâtiments (champ, palissade, grand entrepôt, tour de guet, maison en pierre), plans glissés-déposés, chantiers et bâtiments déplaçables, villages voisins qui progressent (rangs, habitants qui gagnent de l'expérience)
6e. ✅ **Interface** : zoom borné (0,5× à 3×, jamais plus loin que la carte entière) au pincement, à la molette et aux boutons, HUD compact masquable (👁), portraits de l'équipe, fiche de personnage complète, panneau du village, panneau contextuel des bâtiments
6f. ✅ **Niveaux** : relief (plaine, plateaux, falaises, rampes, escaliers, montagnes à creuser), sous-sol (grottes, mines, fer, or, araignées ; on passe d'une carte à l'autre par les entrées), étages des bâtiments
6g. ✅ **Contrôle et société** : sélection multiple (Kenshi), plans en série et annulation, factions avec relation et mémoire, PNJ attaquables, raids, remparts avec durabilité, arbres de talents par classe, intérieurs meublés et tailles de maisons
7. ✅ **Sauvegarde automatique** (toutes les 20 s et à la fermeture) · ✅ graphismes Kenney (Tiny Town + Tiny Dungeon, CC0), arbres d'automne · ⏳ sons
8. Plus tard : blessures par membre, tower defense, biomes, factions, cuisine, agriculture

## Règles actuelles (chiffres)

| Élément | Valeur |
|---|---|
| Monde | 80×60 tuiles, généré par graine (eau, sable, herbe, rocaille), camp loin de l'eau |
| Récolte | Arbre : 3 bois (1,8 s) · Rocher : 2 pierres (2,6 s) · Buisson : 3 nourriture (0,9 s), repousse en 2 jours, pas en hiver |
| Stock | Caisse de départ : 100 places, 6 nourriture au départ |
| Faim | 100 → 0 en 36 h de jeu ; à 0, la santé baisse (mort en 12 h) ; 1 nourriture = +20 |
| Énergie | 100 → 0 en 18 h d'éveil ; dodo : 8 h en cabane, 12 h dehors ; à 0, il s'effondre |
| Besoins auto | Mange sous 35 de faim ; dort sous 25 d'énergie la nuit (ou sous 10) |
| Mort | Perte de l'inventaire, retour au camp 2 h plus tard (50 faim, 60 santé) |
| Loups | La nuit, 1 au début puis +1 tous les 2 jours, +1 par tanière (+2 après le jour 5), max 12, en meutes de 1 à 4. 45 PV, morsure 12, lâchent viande et peau |
| Combat | Automatique au contact (10 dégâts / 0,9 s). Toucher un loup = ordre d'attaque |
| Traits | Travailleur / Paresseux · Sobre / Glouton · Costaud / Peureux · Vif / Lent (2 par PNJ, jamais opposés) |
| Métiers | Sans ordre, chaque recrue travaille seule selon son métier (Libre = nourriture < 10, puis bois < 30, puis pierre < 15, et les chantiers). La nuit, seulement à la lumière d'un feu, sinon elle reste près du feu. Le héros est en « Attente » par défaut |
| Paresseux | 35 % de chances de faire une pause de 15 s après un travail autonome |
| Compétences | Bûcheronnage, Minage, Cueillette, Construction, Combat. +10 XP par récolte, +30 par chantier, +2 par coup, +20 par loup. 60 XP par niveau (max 10), +6 % d'efficacité par niveau |
| Talents | 1 point au départ + 1 tous les 2 niveaux de compétence. Récolte : Gestes sûrs → Abondance → Sac à dos · Survie : Estomac solide → Bon dormeur → Increvable · Combat : Bagarreur → Peau dure → Chasseur · Construction : Habile → Porteur → Économe |
| Évolution du monde | Choisie à la création : Figé (×0), Lent (×0,5), Normal (×1), Rapide (×2). Une étape par heure de jeu × vitesse |
| Forêts | 2 jeunes arbres possibles par étape près des forêts (pas en hiver, pas près des bâtiments), plafond : arbres de départ +15 % |
| Hameaux | Max 1 + 1 tous les 5 jours (4 max), à 22+ cases du camp. Coupent bois et pierre autour d'eux (jamais à moins de 14 cases du camp), construisent cabane / entrepôt / feu, gagnent des habitants (rencontrables et recrutables, ils ne repartent pas) |
| Tanières | Max 1 + 1 tous les 4 jours (5 max), à 20+ cases du camp, niveau 1 à 3. Chaque niveau ajoute un loup possible la nuit ; 70 % des loups sortent des tanières. **Seul un ordre du joueur peut en détruire une** (6 s de travail, +40 XP de combat) |
| Rangs du village | Campement : équipe max 3 · **Village** (= construire l'hôtel de ville : 3 villageois, 2 maisons, 40 bois + 20 pierre) : 6 · **Bourg** (5 villageois, 4 maisons, 3 technos, 80 bois + 50 pierre) : 10 · **Ville** (8 villageois, 6 maisons, 6 technos, 150 bois + 100 pierre + 40 nourriture) : 15. Cabane = 1 maison, maison en pierre = 2 |
| Technologies | Rang Village : Outils en fer (récolte +20 %), Agriculture (Champ), Palissades, Médecine (soins +50 %, retour plus rapide). Rang Bourg : Grenier (Grand entrepôt +400), Tour de guet (après Palissades), Forge (après Outils en fer : dégâts +30 %, dégâts reçus −15 %), Maçonnerie (Maison en pierre). Une recherche à la fois, 3 à 6 h de jeu |
| Bâtiments | Champ : +1 nourriture/heure (pas en hiver) · Palissade : bloque le passage · Tour de guet : 8 dégâts à 5 cases toutes les 1,5 s · Déplaçables : feu, entrepôts, champ, palissade, tour (redeviennent un chantier, matériaux conservés) |
| Villages voisins | Deviennent village à 5 habitants, bourg à 9 ; leurs habitants gagnent de l'expérience avec le temps (on les recrute avec leurs niveaux) |
| Relief | 2 hauteurs ; on ne change de hauteur que par une rampe (générées : ~1 pour 22 cases de bord de plateau) ou un Escalier (6 pierre, au bord d'une falaise). Montagne : creuser = 3 pierre, la case devient praticable à la hauteur du mineur. Tireurs et tours : +1 de portée sur un plateau |
| Sous-sol | Carte souterraine 80×60 (grottes, parois à creuser, filons : fer 2, or 1, l'or plus fréquent loin du centre). Entrées : 2-3 grottes naturelles (accessibles depuis le camp) + Entrée de mine (15 bois, 5 pierre). Creuser une galerie : 3 pierre, 20 % de chances de fer. Araignées géantes (20 PV, morsure 6) jour et nuit. Les personnages remontent seuls pour manger, dormir, déposer. Toucher une entrée affiche l'autre carte |
| Étages | Cabane et maison en pierre : 3 max ; entrepôts et hôtel de ville : 2 max. Coût : 60 % du bâtiment (+20 % par étage déjà bâti) + 4 pierre. Maison : +1 maison et +1 lit par étage · Entrepôt : +75 % de place · Hôtel de ville : +2 places d'équipe |
| Groupes | Toucher un portrait : seul ; appui long : ajouter / retirer ; « Tous ». Déplacement en formation, zone répartie (chacun prend la cible la plus proche de sa dernière), cible unique au plus proche, chantier / combat / tanière pour tous |
| Construction | « + Encore » pose le plan et prépare le suivant à côté ; « ↶ » retire le dernier plan ; alerte si le stock ne couvre pas tous les chantiers ; plan refusé s'il est inaccessible |
| Factions | Relation -100 à 100 : Ennemi ≤ -50, Hostile ≤ -15, Neutre, Amical ≥ 15, Allié ≥ 50. Cadeau +4, recrutement -6 (sauf allié), attaque -25, meurtre -40, loup tué près d'eux +3, tanière détruite près d'eux +10. La rancune s'estompe d'1 point par jour. Hostile : attaque à vue, refuse le recrutement. Mémoire : 6 derniers actes |
| Raids | Dès le jour 5 (si le monde évolue), tous les 4 jours ÷ vitesse : 2 + 1 par 6 jours (max 6) pillards ; parfois un village ennemi. Le raid entier vole au plus ~25 % du stock (partagé entre les pillards, max 30 chacun) puis fuit ; abattus, ils lâchent le butin |
| Remparts | Palissade 60 PV, Mur de pierre 160 PV (Maçonnerie), Porte 100 PV (Palissades, franchissable par tes villageois seulement). Pillards bloqués : abattent le premier rempart (8 par coup). Réparation : ¼ du coût, les bâtisseurs réparent seuls |
| Talents de classe | 4 branches × 4 rangs (combattants) ou 3 × 4. Rangs 3-4 : 2 points. Effets : dégâts, vitesse d'attaque, PV, armure (max 60 %), portée, fréquence et puissance de la capacité, vitesse, construction, récolte, récupération. Points partagés : 1 + ⅔ de la somme des niveaux de compétence |
| Maisons | Cabane, Maison en pierre (2×2, 4 meubles/étage), Grande maison (3×2, 6 meubles, rang Village), Manoir (3×3, 9 meubles, rang Bourg) |
| Meubles | Lit (+1 dormeur, 8 bois) · Coffre (+40 stockage, 6 bois) · Table (+10 % confort) · Chaise (+5 %) · Cheminée (+15 %, 10 pierre). Confort max +50 % : sommeil plus réparateur |
| Réservé au joueur | Détruire une tanière, recruter, poser un plan de construction, dépenser des talents |
| Classes | Guerrier (150 PV, +30 % dégâts, −15 % dégâts reçus, attire les loups) · Rôdeur (attaque à 3 cases, +15 % vitesse, +1 viande) · Mage (boule de feu 22 dégâts à 4 cases toutes les 5 s, éclaire à 3 cases) · Druide (mûrit les baies et plante des arbres toutes les 30 s, +1 nourriture) · Clerc (+6 PV aux alliés à 4 cases toutes les 4 s, retour des morts 2× plus rapide) · Artisan nain (construit +50 %, mine +30 %, +1 pierre) |
| Inconnus | Dorment la nuit à leur campement, repartent après 7 jours sans recrutement |
| Confiance | Départ 10-25 %. Discuter +8 (1×/jour), cadeau +15 (Glouton +24), divisé par le nombre de cadeaux reçus le même jour (15, 8, 5…), recrutement à 60 % |

## Questions ouvertes

- Types d'ennemis de la nuit.
- Taille du monde généré et biomes (forêt, plaine, désert, montagne, neige selon la saison ?).
- Mort : pour l'instant, perte de l'inventaire et retour au camp (style Terraria). Mort définitive pour les PNJ recrutés ?
- Choix de difficulté au lancement (réglages de faim, de dangers nocturnes) ?

## Autonomie et garde-fous (retours des agents testeurs)

- Récolte autonome dans un rayon de 18 cases autour de l'entrepôt le plus proche, puis jusqu'à 32 cases le jour s'il n'y a plus rien.
- Bûcherons et mineurs s'arrêtent quand leur ressource occupe 40 % des entrepôts ; fermiers et cueilleurs quand nourriture + repas dépassent 40 % : il reste toujours de la place pour le reste.
- La nuit, chacun rejoint le feu du village le plus proche (jamais celui d'un hameau).
- On ne peut pas construire sur une rampe, une grotte, ni sur un bâtiment praticable (entrée de mine, porte, escalier, champ).
- Un hameau vidé de ses habitants est abandonné et ne grandit plus.
- Réveillé par une attaque, un dormeur épuisé retrouve un peu d'énergie (sursaut) au lieu de se rendormir aussitôt.
- Les identifiants des personnages sont conservés dans la sauvegarde.

## Progression (façon Albion)

- XP du niveau n+1 = 60 × 1,35ⁿ (60, 81, 109… 893) : niveau 10 ≈ 3 270 XP.
- Rang des tâches : 1 (bois, pierre, baies, cerf), 2 (fer, loup, araignée, tanière), 3 (or, pillards).
  Au-delà de 3 × rang en niveau, −12 % d'XP par niveau (minimum 20 %).
- Apprentissage : +25 % d'XP près (≤ 6 cases) d'un villageois qui a 2 niveaux de plus.

## Équipement et combat

| Arme | Dégâts | Cadence | Portée | Coût |
|---|---|---|---|---|
| Mains nues | 3 | 0,9 s | 1 | — (on fuit les bêtes) |
| Gourdin | 7 | 1 s | 1 | 6 bois |
| Lance | 10 | 1 s | 1 | 5 bois, 3 pierre |
| Arc court | 8 | 1,1 s | 4 (+1 rôdeur) | 8 bois, 1 peau |
| Épée de fer ⚒ | 15 | 0,9 s | 1 | 4 fer, 2 bois |
| Hache de guerre ⚒ | 21 | 1,3 s | 1 | 5 fer, 3 bois |

Armures : peau −20 % (3 peaux), mailles −40 % ⚒ (6 fer), plates −55 % ⚒ (10 fer, 1 or).
⚒ = forgé à la Forge, avec la technologie Forge. Le reste se fabrique tout de suite.
L'équipement est réparti automatiquement : gardes et combattants d'abord, les rôdeurs préfèrent l'arc.
Sans arme : pas de chasse, pas de garde, pas de tanière, et on fuit loups et araignées vers le feu.
Le héros commence avec un gourdin. Les pillards viennent armés (mieux après le jour 15).

## Stocks

- Entrepôt, grand entrepôt, coffres : tout. Bûcher (bois, planches), Dépôt de pierre (pierre, pierre taillée),
  Grenier (nourriture, repas ; rien n'y pourrit), Réserve (fer, or, peaux). Chaque catégorie remplit d'abord
  ses entrepôts spécialisés, puis déborde dans les ordinaires.
- Planches (Scierie) et pierre taillée (Taillerie) : 3 bruts → 1, fabriqués par le Bûcheron/Mineur quand le stock
  brut déborde. Exigés par la Grande maison, le Manoir et le Mur de pierre.
- Hors du grenier, la nourriture pourrit : 5 %/jour (repas 2 %).

## Conseil (hôtel de ville)

Intendant (plans : feu, maisons, entrepôts, champs), Savant (recherches, +10 % +3 %/niveau),
Capitaine (fabrique armes/peaux, nomme des gardes : 1 pour 4), Maître artisan (outils des métiers, équipement en fer).
Chacun agit environ une fois par heure, avec 45 % + 5 %/niveau de chances (× vitesse d'évolution du monde).

## Exploration

- Carte Normale (80×60) ou Grande (128×96, plus de grottes et jusqu'à 7 hameaux), choisie à la création.
- Brouillard de guerre découpé en chunks de 16×16 (seuls les chunks modifiés sont redessinés) :
  noir = inconnu ; exploré = affiché normalement, dans sa dernière version connue (un hameau qui grandit hors de vue n'apparaît qu'une fois revu). Vue : 4 cases (+2 éclaireur, +2 rôdeur, +1 sur un plateau),
  feux 5, tours 9. Bêtes et étrangers ne se voient qu'en vue.
- Occupation Éclaireur : va vers la frontière de l'inconnu le jour, rentre la nuit.
- Alertes de découverte : hameaux, grottes, tanières.

## Nuits, tanières, raids (retours des agents, v2)

- Dès la 2e nuit, une meute sur deux part chasser vers le village : vers un villageois dehors (hors de la lumière), sinon vers le camp. Les feux restent un refuge.
- Attaquer une tanière fait sortir ses gardiens (1 + niveau loups), même le jour ; elle ne tombe qu'une fois ses gardiens tués. Pas de nouvelle tanière pendant 3 jours après une destruction.
- Un raid réveille les villageois armés qui dorment.
- Messages une fois par jour : entrepôts pleins, plus de ressources à portée du camp.

## Inventaire et ressources

- Les villageois gardent leurs récoltes sur eux : dépôt seulement sac plein, ou le soir au camp (si le stock a de la place).
- Le bandeau affiche stock + ce qui est porté (ex. « 12+30 ») ; poser un plan compte aussi les sacs, et un porteur livre directement au chantier.
- Appui long sur une ressource : sa fiche (ce qu'elle donne, compétence, rang, XP pleine jusqu'à quel niveau, temps de récolte du personnage choisi).

## Savoir-faire et fiches progressives

- Un débutant ne tire d'une ressource que l'essentiel. En progressant, il débloque les sous-produits :
  Dépeçage (Chasseur niv. 3 ou Combat 6) → peaux ; Trophées (Chasseur 6) → crocs ; Saignée (Bûcheron 4 ou Bûcheronnage 7) → résine 1/3 ;
  Œil du mineur (Mineur 4 ou Minage 7) → gemmes 1/8 ; Veines de mana (Mineur 6) → cristaux de mana 1/5 au sous-sol ;
  Herboristerie (Cueilleur ou Druide niv. 3, ou Cueillette 6) → herbes 1/3. Creuser la roche donne aussi gemmes (et mana sous terre) au mineur expérimenté.
- Appui long : sans la connaissance (Bûcheronnage/Minage/Cueillette niv. 2, Combat 2 pour les bêtes), la fiche reste vague ;
  avec, elle donne les chiffres et indique les savoir-faire encore inconnus et comment les acquérir.

## Recrutement selon les besoins

Chaque inconnu a ses besoins : un lit, des réserves de nourriture, un feu de camp, (village fondé) des défenses, l'atelier de sa spécialité,
l'outil de son métier, et selon ses traits (Glouton : repas ; Paresseux : meubles ; Peureux : gardes armés).
Satisfaction s (0 à 1) : confiance gagnée × (0,75 + 0,75 s) ; seuil = 70 − 30 s (de 70 % à 40 %). Cadeau de base +10. L’outil n’est demandé qu’une fois la forge bâtie ; l’atelier d’un inconnu peut être bâti dès qu’il nous fait 25 % de confiance.

## Sacs, bijoux, usure, enchantements

- Sacs : peau (+2, 3 peaux), cuir renforcé (+4, 5 peaux + 1 résine) ; spéciaux : provisions (+2, faim −30 %), mineur (+2, piles de pierre/minerais ×2),
  sans fond (+6, enchanté : 4 peaux, 2 mana, 1 gemme).
- Bijoux : amulette de crocs (+15 % dégâts), anneau de gemme (+20 % PV), charme de mana (fatigue −25 %).
- Usure : l'arme s'use à chaque coup, l'armure à chaque coup reçu ; cassées, elles disparaissent. Le Forgeron répare à la forge
  (un quart du coût) quand l'usure passe sous 60 %.
- Enchantements (un Mage au village + Tour arcanique) : Flamme (+30 % dégâts), Lumière (×2 contre les créatures de la nuit), Garde runique (armure, −15 %).
- Équipement choisi à la main (fiche du personnage → « Équipement & savoirs ») : la répartition automatique ne le touche plus.
- Potions de soin : la Cueilleuse les prépare à l'Herboristerie (2 herbes) ; un villageois sous 35 % de vie en boit une automatiquement.

## Monde mi-fantastique

- Lune (cycle de 8 jours, affichée près de l'heure) : nouvelle lune = moitié moins de loups ; pleine lune = loups-garous (110 PV, le feu ne les arrête pas).
- Feux follets la nuit près des forêts : aspirent l'énergie, donnent un cristal de mana.
- Troll des cavernes au fond du sous-sol (320 PV) : or et gemmes ; revient 5 jours après sa mort.
- Gobelins : une fois sur deux, les pillards sont une bande de gobelins (plus nombreux, plus frêles).
- Lieux : ruines (butin unique : or, gemmes, mana, équipement ancien ou grimoire), autels (soin de tous + XP ×1,5 un jour, tous les 3 jours),
  cercles de pierres (la nuit de pleine lune : +3 mana et énergie au maximum).

## Améliorations sur place

Palissade → Mur de pierre, Cabane → Maison en pierre, Entrepôt → Grand entrepôt : le nouveau coût moins les matériaux de l'ancien
(ils sont repris). Annuler rend l'ancien bâtiment.

## Village, brouillard et interface (v5)

- Centre du village : l'hôtel de ville, sinon le feu de camp, sinon la caisse de départ (réapparition, meutes qui chassent, plans de l'Intendant).
- Zone du village : une bulle autour de chaque bâtiment (hôtel de ville 12 cases, tour 10, feu 8, autres 5), toujours en vue : on y voit loups, ennemis et visiteurs.
- Vue : 4 cases (+1 éclaireur, +2 rôdeur) et +3 par niveau de hauteur (plateau, colline).
- Couches séparées : la lueur d'un mage sous terre ne se voit plus à la surface.
- Inconnus rencontrés : ils restent marqués « ❔ Nom » à leur dernière position connue, et listés dans le volet (☰ → Inconnus rencontrés) : centrer la vue 🎯, aller discuter 💬, fiche ℹ.
- Visiteurs curieux : chaque jour (60 %), un habitant d'un hameau non hostile vient passer quelques heures au bord du village.
- Interface : boutons en icônes (🔨 construire, 🏛 village, ☰ volet latéral avec tous les menus) ; fiche du personnage 🍖 💤 ✖ ★ 🎒 ;
  les fenêtres trop hautes défilent au doigt, et un toucher ne s'active qu'au relâché sans glisser.
- Talents : « Aptitudes » (pour tous, points gagnés avec les compétences) et onglets Classe / Métier (arbres de spécialité).

## Mort définitive (façon Kenshi) et gestion des villageois

- À 0 PV, un villageois tombe **à terre** (inconscient) : il ne fait plus rien, les bêtes s'en prennent d'abord aux autres.
  Il se relève au bout d'1 h (10 % de PV), ou plus tôt s'il est soigné (clerc, potion automatique). Achevé jusqu'à −50 % de ses PV,
  ou mort de faim pendant qu'il est à terre, il **meurt pour de bon** : une tombe reste, la moitié de son sac est récupérée,
  son équipement retourne à la réserve. Si tous meurent, la partie est perdue.
- Menu 👥 Villageois (bouton en bas à droite ou volet ☰) : la liste de l'équipe avec santé, faim, énergie, occupation et état ;
  un toucher ouvre la fiche du personnage. Les morts sont rappelés en bas.
- Tant qu'une fenêtre ou le volet est ouvert, la carte ne réagit plus au doigt (ni glisser, ni pincer, ni molette).

## Armes de prédilection et journal

- Affinités d'armes : Guerrier (épée, hache de guerre, lance), Rôdeur et Chasseur (arc ; lance pour le chasseur), Clerc (gourdin),
  Mage (lance), Bûcheron (hache de guerre), Forgeron (gourdin, hache de guerre), Mineur (gourdin). Le village leur donne ces armes
  en priorité, et elles frappent +15 % entre leurs mains (indiqué « affinité ✓ » dans l'équipement du personnage).
- 📜 Journal (volet ☰, ou toucher le message en bas de l'écran) : les 150 derniers messages, avec l'heure du jeu.

## Armes de classe

| Classe | Arme | Dégâts / portée | Coût | Où |
|---|---|---|---|---|
| Guerrier | Espadon | 28, lent | 8 fer, 1 or, 2 bois | Forge |
| Rôdeur | Arc de guerre | 13, portée 5 | 10 bois, 2 résine, 1 peau | tout de suite |
| Mage | Bâton de mage | 9, portée 4, magique, boule de feu +25 % | 5 bois, 1 mana | Tour arcanique |
| Mage | Grimoire des flammes | 13, portée 5, magique, boule de feu +60 % | 3 mana, 1 gemme, 2 peaux | Tour arcanique |
| Clerc | Masse bénie | 12, soins +25 % | 3 fer, 2 bois | Forge |
| Clerc | Sceptre sacré | 9, portée 3, magique, soins +60 % | 1 or, 1 mana, 2 bois | Chapelle |

Réservées à leur classe. Les armes magiques lancent des projectiles de lumière : ×1,5 contre les créatures de la nuit.

## Argent, commerce, peuples, villes et création de partie

- Pièces d'or 🪙 (hors stock) : vendre son surplus aux hameaux et aux villes, y acheter ressources et équipement simple.
  Il faut un villageois sur place (≤ 10 cases). Le hameau vend à ×1,3 la valeur et achète à ×0,7, mieux entre amis ;
  son marché et sa bourse se renouvellent chaque jour. 40 pièces échangées = +1 de relation (jusqu'à Amical).
  Les pillards volent aussi des pièces, rendues si on les abat. Toucher un hameau (ou ☰ → Commerce) ouvre son marché.
- Peuples : Humain (polyvalent), Nain des roches (mine et forge +25 %, PV +20 %, lent), Elfe sylvestre (cueillette, plantes, arc, vue +2, fragile),
  Homme-bête (dégâts +25 %, chasse, rapide, inspire moins confiance), Sang-lune (pouvoirs +20 %, fatigue −20 % ; débloqué en survivant à une nuit de pleine lune).
  On gagne plus vite la confiance de ceux de son peuple.
- Villes : une (carte normale) ou deux (grande carte) existent dès le départ, loin du camp, déjà bâties, d'un peuple donné, avec un marché mieux fourni.
  Chaque hameau a aussi son peuple.
- Création en 3 étapes : le monde (graine, taille, évolution) · le chef (nom modifiable, homme/femme, apparence, peuple, spécialités) ·
  le départ : Colons ★, Pionniers ★★, Marchand ambulant ★★, Ermite ★★★, Rescapés ★★★, avec le peuple de chaque compagnon.

## Spécialités des PNJ (v6)

La plupart des inconnus et habitants sont des civils : ≈ 55 % n'ont qu'un métier, sans rien de guerrier ;
≈ 20 % sont des artisans qui savent aussi se battre (métier + classe secondaire) ; ≈ 25 % sont des combattants
de métier (classe principale, la moitié avec un métier secondaire).
- Deux métiers (civils) : un PNJ civil peut avoir un second métier à la place d'une classe (≈ 28 % des PNJ). Paires complémentaires
  (affinité : progression plus rapide et synergie) : fermier-cuisinier, chasseur-cuisinier, mineur-forgeron, bûcheron-bâtisseur,
  cueilleur-druide, cueilleur-cuisinier, érudit-druide, bâtisseur-forgeron, bûcheron-druide, chasseur-cueilleur.
  Le second métier a son propre arbre (rangs 1-2) ; le chef peut aussi le choisir à la création.

## Son

Effets (récolte, construction, combat, magie, créatures, pièces, interface) joués selon la distance à la caméra ;
musique de jour (« Le Grand Village » — Komiku, « The Bard's Tale » — RandomMind) et de nuit (« A small fire will do » — trex0n),
en fondu. Réglages ⚙ : Musique oui/non, Sons oui/non. Tous les sons sont CC0 (voir src/assets/audio/CREDITS.md).
