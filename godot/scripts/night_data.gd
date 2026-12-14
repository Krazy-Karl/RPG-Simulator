class_name NightData
extends RefCounted
## Données et règles pures de l'étape 5c : phases de lune, lieux anciens, étages, meubles, améliorations sur place.
## (Fonctions statiques : utilisables sans le module Night, ex. par game.gd pour la texture d'un bâtiment.)

# ---------------------------------------------------------------- Lune (cycle de 8 jours, voir GameClock.moon)

const MOON_NAMES := ["Nouvelle lune", "Premier croissant", "Premier quartier", "Lune gibbeuse", "Pleine lune", "Lune gibbeuse", "Dernier quartier", "Dernier croissant"]
const MOON_HINTS := [
	"Nuit calme : deux fois moins de loups.",
	"", "", "La pleine lune approche…",
	"Cette nuit, des loups-garous rôdent : le feu ne les arrête pas. Le cercle de pierres s'éveille.",
	"", "", "",
]

# ---------------------------------------------------------------- Lieux anciens

const SITE_NAMES := {"ruin": "Ruines anciennes", "shrine": "Autel oublié", "stones": "Cercle de pierres"}
const SITE_DESC := {
	"ruin": "Des murs effondrés : on peut les fouiller une fois (or, gemmes, mana, résine, une arme ancienne ou un vieux grimoire).",
	"shrine": "Prier ici soigne tout le village et le bénit : expérience ×1,5 pendant un jour. Se recharge en 3 jours.",
	"stones": "Les pierres restent muettes… sauf une nuit de pleine lune : cristaux de mana et énergie pour tout le village.",
}
const SITE_TEX := {"ruin": "site-ruin", "shrine": "site-shrine", "stones": "site-stones"}
const SITE_PLAN := ["ruin", "ruin", "ruin", "shrine", "shrine", "stones"]
const SITE_PLAN_BIG := ["ruin", "ruin", "stones", "shrine"]  # en plus sur les grandes cartes
const BLESS_MIN := 24.0 * 60.0  # bénédiction : 1 jour de jeu
const BLESS_XP := 1.5
const SHRINE_DAYS := 3

# ---------------------------------------------------------------- Étages et meubles

const FLOOR_WORK := 0.6  # temps de travail d'un étage (fraction du bâtiment)
const FLOOR_STORAGE := 0.75  # +75 % de stockage par étage
const CHEST_STORAGE := 40
const MAX_COMFORT := 0.5

const FURNITURE := {
	"bed": {"name": "Lit", "desc": "Un dormeur de plus", "cost": {"wood": 8}, "tex": "f-bed"},
	"chest": {"name": "Coffre", "desc": "+40 places de stockage", "cost": {"wood": 6}, "tex": "f-chest"},
	"table": {"name": "Table", "desc": "Confort +10 %", "cost": {"wood": 6}, "tex": "f-table", "comfort": 0.1},
	"chair": {"name": "Chaise", "desc": "Confort +5 %", "cost": {"wood": 3}, "tex": "f-chair", "comfort": 0.05},
	"fireplace": {"name": "Cheminée", "desc": "Confort +15 %", "cost": {"stone": 10}, "tex": "f-fireplace", "comfort": 0.15},
}
const FURNITURE_LIST := ["bed", "chest", "table", "chair", "fireplace"]

## Améliorations sur place : l'ancien bâtiment n'est pas perdu, ses matériaux comptent pour le nouveau.
const UPGRADES := {"palisade": "stonewall", "hut": "stonehouse", "stock": "bigstock"}


static func floors(b: Dictionary) -> int:
	return int(b.get("floors", 1))


static func max_floors(b: Dictionary) -> int:
	return int(Data.BUILDINGS[b["type"]].get("max_floors", 1))


static func is_house(b: Dictionary) -> bool:
	return int(Data.BUILDINGS[b["type"]].get("houses", 0)) > 0


## Coût d'un étage : 60 % du bâtiment, +20 % par étage déjà construit, plus 4 pierres.
static func floor_cost(b: Dictionary) -> Dictionary:
	var base: Dictionary = Data.BUILDINGS[b["type"]]["cost"]
	var f := 0.6 + 0.2 * (floors(b) - 1)
	var out := {}
	for it in base:
		out[it] = int(ceil(base[it] * f))
	out["stone"] = int(out.get("stone", 0)) + 4
	return out


static func floor_work(b: Dictionary) -> float:
	return float(Data.BUILDINGS[b["type"]]["work"]) * FLOOR_WORK


static func can_add_floor(b: Dictionary) -> bool:
	return b["built"] and not b.get("upgrading", false) and int(b.get("owner", 0)) == 0 and floors(b) < max_floors(b)


## Texture selon le nombre d'étages (b-hut-f2…) ; à défaut, la plus haute qui existe.
static func building_tex(b: Dictionary) -> String:
	var tex: String = Data.BUILDINGS[b["type"]]["tex"]
	for f in range(floors(b), 1, -1):
		var t := "%s-f%d" % [tex, f]
		if ResourceLoader.exists("res://assets/sprites/%s.png" % t):
			return t
	return tex


## Emplacements de meubles : une case au sol = un emplacement, par étage.
static func slots_per_floor(b: Dictionary) -> int:
	return int(b["w"]) * int(b["h"])


static func furniture_of(b: Dictionary) -> Array:
	var f: Array = b.get("furniture", [])
	var n := slots_per_floor(b) * floors(b)
	while f.size() < n:
		f.append("")
	b["furniture"] = f
	return f


static func count_furniture(b: Dictionary, id: String) -> int:
	return b.get("furniture", []).count(id)


## Lits : un par étage, plus les lits posés.
static func beds_of(b: Dictionary) -> int:
	var base := int(Data.BUILDINGS[b["type"]].get("beds", 0))
	return base * floors(b) + count_furniture(b, "bed")


## Places pour dormir (deux par lit, comme avant l'étape 5).
static func sleep_slots(b: Dictionary) -> int:
	return 2 * beds_of(b)


## Confort (sommeil plus réparateur), plafonné à +50 %.
static func comfort_of(b: Dictionary) -> float:
	var c := 0.0
	for x in b.get("furniture", []):
		if x != "":
			c += float(FURNITURE[x].get("comfort", 0.0))
	return min(MAX_COMFORT, c)


## Stockage d'un bâtiment : +75 % par étage, +40 par coffre.
static func storage_of(b: Dictionary, base: int) -> int:
	var s := base
	if s > 0 and floors(b) > 1:
		s = int(round(s * (1.0 + FLOOR_STORAGE * (floors(b) - 1))))
	return s + CHEST_STORAGE * count_furniture(b, "chest")


## Amélioration sur place : {target, credit, cost} ou {} si aucune.
static func upgrade_info(b: Dictionary) -> Dictionary:
	var target: String = UPGRADES.get(b["type"], "")
	if target == "" or not b["built"] or b.get("upgrading", false) or int(b.get("owner", 0)) != 0:
		return {}
	var from: Dictionary = Data.BUILDINGS[b["type"]]["cost"]
	var to: Dictionary = Data.BUILDINGS[target]["cost"]
	var credit := {}
	var cost := {}
	for it in to:
		var c: int = min(int(from.get(it, 0)), int(to[it]))
		if c > 0:
			credit[it] = c
		if int(to[it]) - c > 0:
			cost[it] = int(to[it]) - c
	return {"target": target, "credit": credit, "cost": cost}
