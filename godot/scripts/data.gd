class_name Data
extends RefCounted
## Données du jeu (reprises de la version web) : objets, bâtiments, occupations, compétences.

const TILE := 32

# ---------------------------------------------------------------- Objets

const ITEM_LIST := ["wood", "plank", "stone", "block", "food", "meal", "iron", "gold", "hide", "fang", "resin", "herb", "potion", "gem", "mana"]
const ITEMS := {
	"wood": {"name": "bois", "stack": 20},
	"stone": {"name": "pierre", "stack": 20},
	"food": {"name": "nourriture", "stack": 20},
	"iron": {"name": "fer", "stack": 20},
	"gold": {"name": "or", "stack": 20},
	"meal": {"name": "repas", "stack": 20},
	"hide": {"name": "peaux", "stack": 20},
	"plank": {"name": "planches", "stack": 20},
	"block": {"name": "pierre taillée", "stack": 20},
	"fang": {"name": "crocs", "stack": 20},
	"resin": {"name": "résine", "stack": 20},
	"gem": {"name": "gemmes", "stack": 10},
	"mana": {"name": "cristaux de mana", "stack": 10},
	"herb": {"name": "herbes médicinales", "stack": 20},
	"potion": {"name": "potions de soin", "stack": 10},
}


static func item_name(i: String) -> String:
	return ITEMS[i]["name"]


static func icon(i: String) -> Texture2D:
	return load("res://assets/sprites/icon-%s.png" % i)


## Catégorie de stockage : les entrepôts spécialisés n'acceptent que la leur.
static func store_kind(i: String) -> String:
	if i == "wood" or i == "plank":
		return "wood"
	if i == "stone" or i == "block":
		return "stone"
	if i == "food" or i == "meal":
		return "food"
	return "goods"


static func bag_text(bag: Dictionary) -> String:
	var parts := []
	for i in ITEM_LIST:
		if bag.get(i, 0) > 0:
			parts.append("%d %s" % [bag[i], ITEMS[i]["name"]])
	return ", ".join(parts)


# ---------------------------------------------------------------- Récolte

const HARVEST := {
	"tree": {"item": "wood", "n": 3, "time": 1.8, "skill": "wood", "verb": "Coupe du bois", "sfx": "chop", "name": "Arbre"},
	"rock": {"item": "stone", "n": 2, "time": 2.6, "skill": "stone", "verb": "Taille la pierre", "sfx": "stone", "name": "Rocher"},
	"bush": {"item": "food", "n": 3, "time": 0.9, "skill": "food", "verb": "Cueille des baies", "sfx": "pickup", "name": "Buisson de baies"},
	"iron": {"item": "iron", "n": 2, "time": 3.2, "skill": "stone", "verb": "Extrait du fer", "sfx": "stone", "name": "Filon de fer"},
	"gold": {"item": "gold", "n": 1, "time": 4.2, "skill": "stone", "verb": "Extrait de l'or", "sfx": "stone", "name": "Filon d'or"},
}
const DIG_TIME := 3.2  # secondes pour creuser une case de roche (+3 pierre)

# ---------------------------------------------------------------- Bâtiments
# w, h : emprise au sol (cases). work : secondes de travail à x1.

const BUILDINGS := {
	"stock": {"name": "Entrepôt", "desc": "+150 places de stockage", "w": 1, "h": 1, "cost": {"wood": 12}, "work": 5.0, "tex": "b-stock", "storage": 150, "max_floors": 2},
	"campfire": {"name": "Feu de camp", "desc": "Éclaire la nuit, tient les loups à distance", "w": 1, "h": 1, "cost": {"wood": 6, "stone": 4}, "work": 3.0, "tex": "b-campfire", "light": 5},
	"hut": {"name": "Cabane", "desc": "Une maison avec un lit", "w": 2, "h": 2, "cost": {"wood": 24, "stone": 8}, "work": 9.0, "tex": "b-hut", "houses": 1, "beds": 1, "max_floors": 3},
	"field": {"name": "Champ", "desc": "Produit 1 nourriture par heure (sauf en hiver)", "w": 1, "h": 1, "cost": {"wood": 8}, "work": 3.0, "tex": "b-field", "walkable": true},
	"woodpile": {"name": "Bûcher", "desc": "+250 places, bois et planches seulement", "w": 1, "h": 1, "cost": {"wood": 10}, "work": 4.0, "tex": "b-woodpile", "storage": 250, "kind": "wood"},
	"stoneyard": {"name": "Dépôt de pierre", "desc": "+250 places, pierre et pierre taillée seulement", "w": 1, "h": 1, "cost": {"wood": 8, "stone": 6}, "work": 4.0, "tex": "b-stoneyard", "storage": 250, "kind": "stone"},
	"granary": {"name": "Grenier", "desc": "+200 places de nourriture ; rien n'y pourrit", "w": 1, "h": 1, "cost": {"wood": 20, "stone": 8}, "work": 7.0, "tex": "b-granary", "storage": 200, "kind": "food"},
	"mine": {"name": "Entrée de mine", "desc": "Descend au sous-sol : grottes, fer, or (et araignées)", "w": 1, "h": 1, "cost": {"wood": 15, "stone": 5}, "work": 6.0, "tex": "b-mine", "walkable": true},
	"stairs": {"name": "Escalier", "desc": "Relie la plaine et un plateau (à poser au pied ou au bord d'une falaise)", "w": 1, "h": 1, "cost": {"stone": 6}, "work": 4.0, "tex": "b-stairs", "walkable": true},
	"palisade": {"name": "Palissade", "desc": "Mur de bois (60 PV) : bloque loups et pillards", "w": 1, "h": 1, "cost": {"wood": 3}, "work": 1.2, "tex": "b-palisade", "hp": 60},
	"gate": {"name": "Porte", "desc": "Tes villageois passent, les ennemis non (100 PV)", "w": 1, "h": 1, "cost": {"wood": 8, "stone": 2}, "work": 2.5, "tex": "b-gate", "walkable": true, "gate": true, "hp": 100},
	"stonewall": {"name": "Mur de pierre", "desc": "Rempart solide (160 PV). Demande de la pierre taillée (au marché)", "w": 1, "h": 1, "cost": {"block": 2}, "work": 2.5, "tex": "b-stonewall", "hp": 160},
	"tower": {"name": "Tour de guet", "desc": "Tire sur les loups et pillards à 5 cases, voit loin, éclaire un peu", "w": 1, "h": 1, "cost": {"wood": 20, "stone": 15}, "work": 9.0, "tex": "b-tower", "light": 2.5, "tower": true},
	# Étape 5 (données communes ; règles dans progress.gd et night.gd).
	# tech : technologie requise · tier : rang du village requis (1 Village, 2 Bourg) · workshop_of : "job:<id>" ou "class:<id>"
	# max_floors : étages possibles · houses : compte pour N maisons
	"hall": {"name": "Hôtel de ville", "desc": "Fait du camp un village : recherches, conseil, équipe plus grande", "w": 3, "h": 2, "cost": {"wood": 40, "stone": 20}, "work": 15.0, "tex": "b-hall", "storage": 50, "max_floors": 2},
	"bigstock": {"name": "Grand entrepôt", "desc": "+400 places de stockage", "w": 1, "h": 1, "cost": {"wood": 30, "stone": 10}, "work": 8.0, "tex": "b-bigstock", "storage": 400, "tech": "granary", "max_floors": 2},
	"stonehouse": {"name": "Maison en pierre", "desc": "Compte pour 2 maisons, avec un lit", "w": 2, "h": 2, "cost": {"wood": 20, "stone": 30}, "work": 12.0, "tex": "b-stonehouse", "houses": 2, "beds": 1, "tech": "masonry", "max_floors": 3},
	"longhouse": {"name": "Grande maison", "desc": "Maison 3×2 : 2 maisons, 6 meubles par étage", "w": 3, "h": 2, "cost": {"plank": 10, "wood": 10, "stone": 16}, "work": 14.0, "tex": "b-longhouse", "houses": 2, "beds": 1, "max_floors": 2, "tier": 1},
	"manor": {"name": "Manoir", "desc": "Maison 3×3 : 3 maisons, 9 meubles par étage", "w": 3, "h": 3, "cost": {"plank": 15, "block": 12, "wood": 15, "iron": 5}, "work": 20.0, "tex": "b-manor", "houses": 3, "beds": 1, "max_floors": 2, "tier": 2},
	"sawmill": {"name": "Scierie", "desc": "Atelier du Bûcheron", "w": 2, "h": 2, "cost": {"wood": 20, "stone": 6}, "work": 9.0, "tex": "b-ws-sawmill", "workshop_of": "job:lumberjack"},
	"quarry": {"name": "Taillerie", "desc": "Atelier du Mineur", "w": 2, "h": 2, "cost": {"wood": 12, "stone": 16}, "work": 9.0, "tex": "b-ws-quarry", "workshop_of": "job:miner"},
	"herbalist": {"name": "Herboristerie", "desc": "Atelier du Cueilleur", "w": 2, "h": 2, "cost": {"wood": 18, "stone": 4}, "work": 9.0, "tex": "b-ws-herbalist", "workshop_of": "job:gatherer"},
	"carpentry": {"name": "Charpenterie", "desc": "Atelier du Bâtisseur", "w": 2, "h": 2, "cost": {"wood": 24, "stone": 8}, "work": 9.0, "tex": "b-ws-carpentry", "workshop_of": "job:builder"},
	"barn": {"name": "Grange", "desc": "Atelier du Fermier", "w": 2, "h": 2, "cost": {"wood": 24, "stone": 4}, "work": 9.0, "tex": "b-ws-barn", "workshop_of": "job:farmer"},
	"lodge": {"name": "Pavillon de chasse", "desc": "Atelier du Chasseur", "w": 2, "h": 2, "cost": {"wood": 20, "stone": 4}, "work": 9.0, "tex": "b-ws-lodge", "workshop_of": "job:hunter"},
	"kitchen": {"name": "Cuisine", "desc": "Atelier du Cuisinier : repas", "w": 2, "h": 2, "cost": {"wood": 14, "stone": 14}, "work": 9.0, "tex": "b-ws-kitchen", "workshop_of": "job:cook"},
	"forge": {"name": "Forge", "desc": "Atelier du Forgeron : outils et équipement en fer", "w": 2, "h": 2, "cost": {"wood": 12, "stone": 20}, "work": 9.0, "tex": "b-ws-forge", "workshop_of": "job:smith"},
	"library": {"name": "Bibliothèque", "desc": "Atelier de l'Érudit", "w": 2, "h": 2, "cost": {"wood": 24, "stone": 12}, "work": 9.0, "tex": "b-ws-library", "workshop_of": "job:scholar"},
	"grove": {"name": "Cercle druidique", "desc": "Atelier du Druide", "w": 2, "h": 2, "cost": {"wood": 10, "stone": 14}, "work": 9.0, "tex": "b-ws-grove", "workshop_of": "job:druid"},
	"barracks": {"name": "Caserne", "desc": "Atelier du Guerrier", "w": 2, "h": 2, "cost": {"wood": 20, "stone": 16}, "work": 9.0, "tex": "b-ws-barracks", "workshop_of": "class:warrior"},
	"archery": {"name": "Archerie", "desc": "Atelier du Rôdeur", "w": 2, "h": 2, "cost": {"wood": 24, "stone": 6}, "work": 9.0, "tex": "b-ws-archery", "workshop_of": "class:ranger"},
	"arcane": {"name": "Tour arcanique", "desc": "Atelier du Mage : enchantements, bâtons", "w": 2, "h": 2, "cost": {"wood": 12, "stone": 24}, "work": 9.0, "tex": "b-ws-arcane", "workshop_of": "class:mage"},
	"chapel": {"name": "Chapelle", "desc": "Atelier du Clerc : sceptres", "w": 2, "h": 2, "cost": {"wood": 16, "stone": 20}, "work": 9.0, "tex": "b-ws-chapel", "workshop_of": "class:cleric"},
	"vault": {"name": "Réserve", "desc": "+150 places : fer, or, peaux", "w": 1, "h": 1, "cost": {"wood": 12, "stone": 12}, "work": 6.0, "tex": "b-vault", "storage": 150, "kind": "goods"},
}
const BUILD_ORDER := ["stock", "campfire", "hut", "hall", "stairs", "mine", "field", "palisade", "gate", "stonewall", "tower", "bigstock", "stonehouse", "longhouse", "manor", "woodpile", "stoneyard", "granary", "vault"]
const WORKSHOPS := ["sawmill", "quarry", "herbalist", "carpentry", "barn", "lodge", "kitchen", "forge", "library", "grove", "barracks", "archery", "arcane", "chapel"]

# ---------------------------------------------------------------- Occupations et compétences

const OCCUPATIONS := {
	"free": {"name": "Libre", "desc": "Fait ce dont le village a le plus besoin"},
	"wood": {"name": "Bûcheron", "desc": "Coupe des arbres près du camp"},
	"stone": {"name": "Mineur", "desc": "Extrait de la pierre ; sans rochers, creuse la montagne ou descend à la mine (fer, or)"},
	"food": {"name": "Cueilleur", "desc": "Cueille des baies près du camp"},
	"build": {"name": "Bâtisseur", "desc": "Termine les chantiers en attente"},
	"guard": {"name": "Garde", "desc": "Chasse les loups et ennemis près du camp (il lui faut une arme)"},
	"hunt": {"name": "Chasseur", "desc": "Chasse le gibier : viande, et peaux pour qui sait dépecer"},
	"smith": {"name": "Forgeron", "desc": "Forge les commandes à la Forge (outils, armes et armures en fer) ; sinon répare l'équipement usé"},
	"cook": {"name": "Cuisinier", "desc": "Cuisine des repas à la Cuisine (2 nourritures → 1 repas, bien plus nourrissant)"},
	"explore": {"name": "Éclaireur", "desc": "Explore les terres inconnues le jour (voit un peu plus loin)"},
	"wait": {"name": "Attente", "desc": "Ne fait rien sans ordre"},
	# Étape 5a (métiers : progress.gd)
	"farm": {"name": "Fermier", "desc": "Entretient les champs : chaque champ soigné donne plus de nourriture"},
	"research": {"name": "Érudit", "desc": "Étudie à la bibliothèque ou à l'hôtel de ville : accélère la recherche en cours"},
	"grow": {"name": "Druide", "desc": "Plante des arbres autour du camp le jour"},
}
const OCCUPATION_ORDER := ["free", "wood", "stone", "food", "build", "guard", "hunt", "farm", "smith", "cook", "research", "grow", "explore", "wait"]

const SKILL_LIST := ["wood", "stone", "food", "build", "combat"]
const SKILLS := {
	"wood": "Bûcheronnage", "stone": "Minage", "food": "Cueillette", "build": "Construction", "combat": "Combat",
}
const MAX_LEVEL := 10
const BONUS_PER_LEVEL := 0.06


## Courbe façon Albion : chaque niveau coûte ×1,35 du précédent (60, 81, 109…).
static func xp_for_level(l: int) -> int:
	var t := 0
	for k in l:
		t += roundi(60.0 * pow(1.35, k))
	return t


static func level_of(xp: float) -> int:
	var l := 0
	while l < MAX_LEVEL and xp >= xp_for_level(l + 1):
		l += 1
	return l


static func level_progress(xp: float) -> float:
	var l := level_of(xp)
	if l >= MAX_LEVEL:
		return 1.0
	var a := xp_for_level(l)
	return (xp - a) / float(xp_for_level(l + 1) - a)


## Une tâche trop facile pour son niveau rapporte moins (−12 % par niveau au-delà de 3 × rang).
static func xp_factor(level: int, rank := 1) -> float:
	return max(0.2, 1.0 - 0.12 * max(0, level - 3 * rank))


# ---------------------------------------------------------------- Personnages

const NAMES_M := ["Bastien", "Dorian", "Firmin", "Hugo", "Jules", "Marius", "Odilon", "Rémi", "Tanguy", "Victor", "Armand", "Gaspard", "Loïc", "Mathis", "Nestor"]
const NAMES_F := ["Aline", "Célia", "Elise", "Gaëlle", "Iris", "Léna", "Maëlle", "Nora", "Rose", "Salomé", "Agathe", "Bérénice", "Clémence", "Inès", "Margot"]
const SKINS := ["char-85", "char-97", "char-98", "char-99", "char-100", "char-109", "char-111", "char-112", "char-86", "char-88", "char-96", "char-87"]

# ---------------------------------------------------------------- Temps

const REAL_MIN_PER_DAY := 20.0
const GAME_MIN_PER_SEC := 1440.0 / (REAL_MIN_PER_DAY * 60.0)  # 1,2 minute de jeu par seconde
const DAYS_PER_SEASON := 7
const SEASONS := ["Printemps", "Été", "Automne", "Hiver"]

# ---------------------------------------------------------------- Équipement

const UNARMED := {"name": "Mains nues", "dmg": 3.0, "cd": 0.9, "range": 1}
## forge : fabriqué à la forge par un forgeron (work = secondes de travail) · where : atelier requis (arcane, chapel)
## only : classes qui peuvent la porter · magic : projectiles de lumière (×1,5 contre les créatures de la nuit) · power : renforce la capacité de classe
const WEAPONS := {
	"club": {"name": "Gourdin", "dmg": 7.0, "cd": 1.0, "range": 1, "cost": {"wood": 6}},
	"spear": {"name": "Lance", "dmg": 10.0, "cd": 1.0, "range": 1, "cost": {"wood": 5, "stone": 3}},
	"shortbow": {"name": "Arc court", "dmg": 8.0, "cd": 1.1, "range": 4, "cost": {"wood": 8, "hide": 1}},
	"blade": {"name": "Épée de fer", "dmg": 15.0, "cd": 0.9, "range": 1, "cost": {"iron": 4, "wood": 2}, "forge": true, "work": 6.0},
	"waraxe": {"name": "Hache de guerre", "dmg": 21.0, "cd": 1.3, "range": 1, "cost": {"iron": 5, "wood": 3}, "forge": true, "work": 7.0},
	"greatsword": {"name": "Espadon", "dmg": 28.0, "cd": 1.4, "range": 1, "cost": {"iron": 8, "gold": 1, "wood": 2}, "forge": true, "work": 9.0, "only": ["warrior"]},
	"warbow": {"name": "Arc de guerre", "dmg": 13.0, "cd": 1.1, "range": 5, "cost": {"wood": 10, "resin": 2, "hide": 1}, "only": ["ranger"]},
	"magestaff": {"name": "Bâton de mage", "dmg": 9.0, "cd": 1.0, "range": 4, "cost": {"wood": 5, "mana": 1}, "magic": true, "power": 0.25, "only": ["mage"], "where": "arcane"},
	"grimoire": {"name": "Grimoire des flammes", "dmg": 13.0, "cd": 1.1, "range": 5, "cost": {"mana": 3, "gem": 1, "hide": 2}, "magic": true, "power": 0.6, "only": ["mage"], "where": "arcane"},
	"mace": {"name": "Masse bénie", "dmg": 12.0, "cd": 1.0, "range": 1, "cost": {"iron": 3, "wood": 2}, "forge": true, "work": 6.0, "power": 0.25, "only": ["cleric"]},
	"sceptre": {"name": "Sceptre sacré", "dmg": 9.0, "cd": 1.0, "range": 3, "cost": {"gold": 1, "mana": 1, "wood": 2}, "magic": true, "power": 0.6, "only": ["cleric"], "where": "chapel"},
}
const ARMORS := {
	"hidearmor": {"name": "Armure de peau", "armor": 0.2, "cost": {"hide": 3}},
	"mail": {"name": "Cotte de mailles", "armor": 0.4, "cost": {"iron": 6}, "forge": true, "work": 8.0},
	"plate": {"name": "Armure de plates", "armor": 0.55, "cost": {"iron": 10, "gold": 1}, "forge": true, "work": 10.0},
}
## Sacs : niveau 1 = plus de place ; niveau 2 = sacs spéciaux.
const BAGS := {
	"hidebag": {"name": "Sac en peau", "slots": 2, "desc": "+2 places", "cost": {"hide": 3}, "tier": 1},
	"leatherbag": {"name": "Sac de cuir renforcé", "slots": 4, "desc": "+4 places", "cost": {"hide": 5, "resin": 1}, "tier": 1},
	"provisions": {"name": "Besace de provisions", "slots": 2, "desc": "+2 places, faim −30 %", "cost": {"hide": 3, "herb": 2}, "tier": 2},
	"minerbag": {"name": "Besace de mineur", "slots": 2, "desc": "+2 places, piles de pierre et minerais ×2", "cost": {"hide": 4, "iron": 2}, "tier": 2},
	"voidbag": {"name": "Sac sans fond", "slots": 6, "desc": "+6 places (enchanté : mage et Tour arcanique)", "cost": {"hide": 4, "mana": 2, "gem": 1}, "tier": 2},
}
## Bijoux (un par personne) : bonus au format des mods (fractions).
const TRINKETS := {
	"fangamulet": {"name": "Amulette de crocs", "desc": "+15 % de dégâts", "mods": {"dmg": 0.15}, "cost": {"fang": 3, "resin": 1}},
	"gemring": {"name": "Anneau de gemme", "desc": "+20 % de PV max", "mods": {"hp": 0.2}, "cost": {"gem": 1, "gold": 1}},
	"manacharm": {"name": "Charme de mana", "desc": "Fatigue −25 %", "mods": {"energy": 0.25}, "cost": {"mana": 1, "herb": 1}},
}


static func gear_info(id: String) -> Dictionary:
	if WEAPONS.has(id):
		return WEAPONS[id]
	if ARMORS.has(id):
		return ARMORS[id]
	if TRINKETS.has(id):
		return TRINKETS[id]
	return BAGS.get(id, {})


static func gear_part(id: String) -> String:
	return "weapon" if WEAPONS.has(id) else "armor" if ARMORS.has(id) else "trinket" if TRINKETS.has(id) else "bag"


## Savoir-faire : dépecer les bêtes donne des peaux (règle de l'étape 5a : Progress.knows(v, "skinning")).
static func can_skin(v) -> bool:
	return v != null and v.game != null and v.game.progress.knows(v, "skinning")


# ---------------------------------------------------------------- Société

## Traits de personnalité : chaque inconnu en a deux (jamais contradictoires), certains négatifs.
const TRAITS := {
	"hardworking": {"name": "Travailleur", "good": true, "desc": "Travaille 25 % plus vite", "work": 1.25, "line": "Donne-moi du travail, je m'ennuie."},
	"lazy": {"name": "Paresseux", "good": false, "desc": "Travaille 25 % moins vite, se fatigue vite", "work": 0.75, "energy": 1.3, "line": "On ne pourrait pas faire une sieste d'abord ?"},
	"glutton": {"name": "Glouton", "good": false, "desc": "A faim 40 % plus vite, adore les cadeaux", "hunger": 1.4, "gift": 1.6, "line": "Tu n'aurais pas quelque chose à manger ?"},
	"frugal": {"name": "Sobre", "good": true, "desc": "A faim 25 % moins vite", "hunger": 0.75, "line": "Je me contente de peu."},
	"strong": {"name": "Costaud", "good": true, "desc": "Frappe 60 % plus fort", "damage": 1.6, "line": "Les loups ? Qu'ils viennent."},
	"coward": {"name": "Peureux", "good": false, "desc": "Frappe 2 fois moins fort", "damage": 0.5, "line": "Tu as entendu ce bruit ?!"},
	"fast": {"name": "Vif", "good": true, "desc": "Se déplace 20 % plus vite", "move": 1.2, "line": "Je cours plus vite que le vent."},
	"slow": {"name": "Lent", "good": false, "desc": "Se déplace 20 % moins vite", "move": 0.8, "line": "Doucement… on a tout le temps."},
}
const TRAIT_PAIRS := [["hardworking", "lazy"], ["glutton", "frugal"], ["strong", "coward"], ["fast", "slow"]]


static func roll_traits() -> Array:
	var pairs := TRAIT_PAIRS.duplicate()
	pairs.shuffle()
	return [pairs[0][randi() % 2], pairs[1][randi() % 2]]


## Peuples (mi-fantastiques) : le chef en choisit un ; les inconnus et les hameaux aussi.
const PEOPLES := {
	"human": {"name": "Humain", "desc": "Ni forces ni faiblesses : bon en tout."},
	"dwarf": {"name": "Nain des roches", "desc": "Minage +25 %, robuste (+20 % PV), mais lent (−15 %).", "stone": 0.25, "hp": 0.2, "move": 0.85},
	"elf": {"name": "Elfe sylvestre", "desc": "Cueillette +20 %, +1 portée à l'arc, vue +2 ; fragile (−15 % PV).", "food": 0.2, "range": 1, "hp": -0.15, "sight": 2},
	"beastkin": {"name": "Homme-bête", "desc": "Dégâts +25 %, rapide (+10 %) ; les inconnus s'en méfient (confiance −20 %).", "dmg": 0.25, "move": 1.1, "charm": 0.8},
}
const PEOPLE_ORDER := ["human", "dwarf", "elf", "beastkin"]
const STRANGER_NAMES := ["Mira", "Bran", "Solen", "Yaro", "Tess", "Ilka", "Doran", "Nell", "Rook", "Avi", "Lio", "Sanna", "Oren", "Kira", "Fenn", "Lysa", "Corin", "Maelis", "Tobin", "Wren"]
const HAMLET_NAMES := ["Bellerive", "Hautval", "Mirefeuille", "Pierrebrune", "Valombre", "Combe-Grise", "Fondrille", "Ormeval"]
const CITY_NAMES := ["Hautemarche", "Port-Brume", "Lunevault", "Pierreclaire"]
const HAMLET_TIERS := ["Hameau", "Village", "Bourg"]
const HAMLET_PLAN := ["hut", "stock", "field", "hut", "campfire", "hut", "palisade", "hut", "tower", "hut"]

## Relations avec les factions (-100 à 100).
const REL_ENEMY := -50
const REL_HOSTILE := -15
const REL_FRIENDLY := 15
const REL_ALLY := 50
const FACTION_EVENTS := {"gift": 4, "recruit": -6, "attack": -25, "kill": -40, "den": 10}


static func relation_label(r: float) -> String:
	if r <= REL_ENEMY:
		return "Ennemi"
	if r <= REL_HOSTILE:
		return "Hostile"
	if r < REL_FRIENDLY:
		return "Neutre"
	if r < REL_ALLY:
		return "Amical"
	return "Allié"


static func relation_color(r: float) -> Color:
	if r <= REL_ENEMY:
		return Color("#ff5a4a")
	if r <= REL_HOSTILE:
		return Color("#f08a5a")
	if r < REL_FRIENDLY:
		return Color("#d8d2c0")
	if r < REL_ALLY:
		return Color("#a8e39a")
	return Color("#7fd6ff")


# ---------------------------------------------------------------- Argent et commerce

const VALUE := {"wood": 2, "stone": 2, "food": 3, "meal": 6, "plank": 8, "block": 8, "hide": 6, "iron": 10, "gold": 25,
	"fang": 8, "resin": 6, "herb": 5, "potion": 20, "gem": 30, "mana": 35}
const GEAR_VALUE := {"club": 15, "spear": 25, "shortbow": 30, "hidearmor": 30, "hidebag": 25, "leatherbag": 40,
	"blade": 60, "waraxe": 75, "greatsword": 120, "warbow": 70, "magestaff": 70, "grimoire": 140, "mace": 55, "sceptre": 90,
	"mail": 80, "plate": 140, "provisions": 45, "minerbag": 55, "voidbag": 120, "fangamulet": 45, "gemring": 70, "manacharm": 60}


## Le hameau vend plus cher qu'il n'achète ; un allié fait de meilleurs prix.
static func buy_price(base: int, rel: float) -> int:
	return max(1, ceili(base * 1.3 * (1.0 - clamp(rel, -50.0, 100.0) / 400.0)))


static func sell_price(base: int, rel: float) -> int:
	return max(1, floori(base * 0.7 * (1.0 + clamp(rel, -50.0, 100.0) / 400.0)))


## Marché d'un hameau, renouvelé chaque jour selon sa taille.
static func fresh_market(tier: int, day: int) -> Dictionary:
	var r := func(n: float) -> int: return roundi(n * randf_range(0.6, 1.4))
	var items := {"food": r.call(20 + 10 * tier), "wood": r.call(15 + 10 * tier), "stone": r.call(10 + 10 * tier), "hide": r.call(2 + tier), "herb": r.call(2 + tier)}
	if tier >= 1:
		items.merge({"iron": r.call(4), "potion": r.call(2), "plank": r.call(6), "meal": r.call(6)})
	if tier >= 2:
		items.merge({"gem": r.call(1) + 1, "gold": r.call(2), "block": r.call(6)})
	var gear := {"club": 1, "spear": 2 if tier >= 1 else 1, "hidearmor": 1}
	if tier >= 1:
		gear.merge({"shortbow": 1, "hidebag": 1})
	return {"coins": 80 + 70 * tier, "items": items, "gear": gear, "day": day}
