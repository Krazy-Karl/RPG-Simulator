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
	"stock": {"name": "Entrepôt", "desc": "+150 places de stockage", "w": 1, "h": 1, "cost": {"wood": 12}, "work": 5.0, "tex": "b-stock", "storage": 150},
	"campfire": {"name": "Feu de camp", "desc": "Éclaire la nuit, tient les loups à distance", "w": 1, "h": 1, "cost": {"wood": 6, "stone": 4}, "work": 3.0, "tex": "b-campfire", "light": 5},
	"hut": {"name": "Cabane", "desc": "Une maison avec un lit", "w": 2, "h": 2, "cost": {"wood": 24, "stone": 8}, "work": 9.0, "tex": "b-hut", "houses": 1, "beds": 1},
	"field": {"name": "Champ", "desc": "Produit 1 nourriture par heure (sauf en hiver)", "w": 1, "h": 1, "cost": {"wood": 8}, "work": 3.0, "tex": "b-field", "walkable": true},
	"woodpile": {"name": "Bûcher", "desc": "+250 places, bois et planches seulement", "w": 1, "h": 1, "cost": {"wood": 10}, "work": 4.0, "tex": "b-woodpile", "storage": 250, "kind": "wood"},
	"stoneyard": {"name": "Dépôt de pierre", "desc": "+250 places, pierre et pierre taillée seulement", "w": 1, "h": 1, "cost": {"wood": 8, "stone": 6}, "work": 4.0, "tex": "b-stoneyard", "storage": 250, "kind": "stone"},
	"granary": {"name": "Grenier", "desc": "+200 places de nourriture ; rien n'y pourrit", "w": 1, "h": 1, "cost": {"wood": 20, "stone": 8}, "work": 7.0, "tex": "b-granary", "storage": 200, "kind": "food"},
	"mine": {"name": "Entrée de mine", "desc": "Descend au sous-sol : grottes, fer, or (et araignées)", "w": 1, "h": 1, "cost": {"wood": 15, "stone": 5}, "work": 6.0, "tex": "b-mine", "walkable": true},
	"stairs": {"name": "Escalier", "desc": "Relie la plaine et un plateau (à poser au pied ou au bord d'une falaise)", "w": 1, "h": 1, "cost": {"stone": 6}, "work": 4.0, "tex": "b-stairs", "walkable": true},
	"vault": {"name": "Réserve", "desc": "+150 places : fer, or, peaux", "w": 1, "h": 1, "cost": {"wood": 12, "stone": 12}, "work": 6.0, "tex": "b-vault", "storage": 150, "kind": "goods"},
}
const BUILD_ORDER := ["stock", "campfire", "hut", "stairs", "mine", "field", "woodpile", "stoneyard", "granary", "vault"]

# ---------------------------------------------------------------- Occupations et compétences

const OCCUPATIONS := {
	"free": {"name": "Libre", "desc": "Fait ce dont le village a le plus besoin"},
	"wood": {"name": "Bûcheron", "desc": "Coupe des arbres près du camp"},
	"stone": {"name": "Mineur", "desc": "Extrait de la pierre ; sans rochers, creuse la montagne ou descend à la mine (fer, or)"},
	"food": {"name": "Cueilleur", "desc": "Cueille des baies près du camp"},
	"build": {"name": "Bâtisseur", "desc": "Termine les chantiers en attente"},
	"guard": {"name": "Garde", "desc": "Chasse les loups et ennemis près du camp (il lui faut une arme)"},
	"hunt": {"name": "Chasseur", "desc": "Chasse le gibier : viande, et peaux pour qui sait dépecer"},
	"explore": {"name": "Éclaireur", "desc": "Explore les terres inconnues le jour (voit un peu plus loin)"},
	"wait": {"name": "Attente", "desc": "Ne fait rien sans ordre"},
}
const OCCUPATION_ORDER := ["free", "wood", "stone", "food", "build", "guard", "hunt", "explore", "wait"]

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
const WEAPONS := {
	"club": {"name": "Gourdin", "dmg": 7.0, "cd": 1.0, "range": 1, "cost": {"wood": 6}},
	"spear": {"name": "Lance", "dmg": 10.0, "cd": 1.0, "range": 1, "cost": {"wood": 5, "stone": 3}},
	"shortbow": {"name": "Arc court", "dmg": 8.0, "cd": 1.1, "range": 4, "cost": {"wood": 8, "hide": 1}},
}
const ARMORS := {
	"hidearmor": {"name": "Armure de peau", "armor": 0.2, "cost": {"hide": 3}},
}
const BAGS := {
	"hidebag": {"name": "Sac en peau", "slots": 2, "cost": {"hide": 3}},
	"leatherbag": {"name": "Sac de cuir renforcé", "slots": 4, "cost": {"hide": 5, "resin": 1}},
}


static func gear_info(id: String) -> Dictionary:
	if WEAPONS.has(id):
		return WEAPONS[id]
	if ARMORS.has(id):
		return ARMORS[id]
	return BAGS.get(id, {})


static func gear_part(id: String) -> String:
	return "weapon" if WEAPONS.has(id) else "armor" if ARMORS.has(id) else "bag"


## Savoir-faire : dépecer les bêtes donne des peaux.
static func can_skin(v) -> bool:
	return v != null and v.level("combat") >= 3
