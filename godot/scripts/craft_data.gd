class_name CraftData
extends RefCounted
## Données de l'étape 5b (reprises de la version web : jobs.ts, gear.ts) : outils, enchantements, affinités, temps de travail.

## Outils (fabriqués à la Forge par un Forgeron) : débloquent les rangs 3-4 des arbres, et +10 % dans l'activité du métier.
## work : secondes de travail à la forge.
const TOOLS := {
	"axe": {"name": "Hache", "cost": {"iron": 2, "wood": 2}, "work": 5.0},
	"pickaxe": {"name": "Pioche", "cost": {"iron": 3, "wood": 2}, "work": 5.0},
	"sickle": {"name": "Faucille", "cost": {"iron": 2, "wood": 1}, "work": 4.0},
	"hammer": {"name": "Marteau", "cost": {"iron": 2, "wood": 2}, "work": 4.0},
	"hoe": {"name": "Houe", "cost": {"iron": 2, "wood": 2}, "work": 4.0},
	"huntbow": {"name": "Arc de chasse", "cost": {"wood": 5, "iron": 1}, "work": 5.0},
	"pan": {"name": "Ustensiles", "cost": {"iron": 3}, "work": 4.0},
	"tongs": {"name": "Pince de forge", "cost": {"iron": 4}, "work": 5.0},
	"tome": {"name": "Grimoire", "cost": {"wood": 3, "gold": 1}, "work": 6.0},
	"sickleGold": {"name": "Serpe d'or", "cost": {"gold": 2, "wood": 1}, "work": 6.0},
	"sword": {"name": "Épée", "cost": {"iron": 5}, "work": 7.0},
	"bow": {"name": "Arc long", "cost": {"wood": 6, "iron": 1}, "work": 6.0},
	"staff": {"name": "Bâton runique", "cost": {"wood": 4, "gold": 1}, "work": 7.0},
	"relic": {"name": "Relique", "cost": {"gold": 2, "stone": 4}, "work": 7.0},
}
const TOOL_LIST := ["axe", "pickaxe", "sickle", "hammer", "hoe", "huntbow", "pan", "tongs", "tome", "sickleGold", "sword", "bow", "staff", "relic"]

## Outil de chaque métier, et atelier + outil de chaque classe de combat.
const JOB_TOOL := {"lumberjack": "axe", "miner": "pickaxe", "gatherer": "sickle", "builder": "hammer", "farmer": "hoe",
	"hunter": "huntbow", "cook": "pan", "smith": "tongs", "scholar": "tome", "druid": "sickleGold"}
const CLASS_GEAR := {
	"warrior": {"workshop": "barracks", "tool": "sword"},
	"ranger": {"workshop": "archery", "tool": "bow"},
	"mage": {"workshop": "arcane", "tool": "staff"},
	"cleric": {"workshop": "chapel", "tool": "relic"},
}
const JOB_NAMES := {"lumberjack": "Bûcheron", "miner": "Mineur", "gatherer": "Cueilleur", "builder": "Bâtisseur", "farmer": "Fermier",
	"hunter": "Chasseur", "cook": "Cuisinier", "smith": "Forgeron", "scholar": "Érudit", "druid": "Druide"}
const CLASS_NAMES := {"warrior": "guerrier", "ranger": "rôdeur", "mage": "mage", "cleric": "clerc"}

## Activités qui profitent de l'outil du métier (+10 %).
const TOOL_KEYS := ["wood", "stone", "food", "build", "farm", "hunt", "cook", "smith", "research", "grow"]
const TOOL_BONUS := 0.1

## Enchantements (un mage, à la Tour arcanique) : flamme (+30 % de dégâts) ou lumière (×2 contre les créatures de la nuit, +10 % sinon).
const ENCHANTS := {
	"flame": {"name": "Flamme", "desc": "+30 % de dégâts", "cost": {"mana": 2, "gem": 1}},
	"light": {"name": "Lumière", "desc": "×2 contre loups-garous et feux follets, +10 % sinon", "cost": {"mana": 2, "resin": 1}},
}
const WARD := {"name": "Garde runique", "desc": "dégâts reçus −15 %", "cost": {"mana": 2}}

## Armes de prédilection selon la classe et le métier : données en priorité, +15 % de dégâts entre leurs mains.
const WEAPON_AFFINITY := {
	"warrior": ["greatsword", "blade", "waraxe", "spear"],
	"ranger": ["warbow", "shortbow"],
	"cleric": ["sceptre", "mace", "club"],
	"mage": ["grimoire", "magestaff"],
	"hunter": ["shortbow", "spear"],
	"lumberjack": ["waraxe"],
	"smith": ["club", "waraxe"],
	"miner": ["club"],
}

## Temps de travail (secondes de jeu à x1) dans les ateliers.
const COOK_TIME := 3.0  # 2 nourritures → 1 repas
const BREW_TIME := 4.0  # 2 herbes → 1 potion de soin
const SAW_TIME := 3.5  # 3 bois → 1 planche, 3 pierres → 1 pierre taillée
const MEND_TIME := 3.0
const ENCHANT_TIME := 4.0
const MEND_BELOW := 60.0  # le forgeron répare ce qui est usé sous 60 %
const MEAL_STOCK := 30  # le cuisinier s'arrête à 30 repas en réserve
const POTION_STOCK := 10
const POTION_BELOW := 0.35  # boit une potion sous 35 % de ses PV
const POTION_HEAL := 0.5
const POTION_COOLDOWN := 36.0  # minutes de jeu entre deux potions


static func affinity(cls: String, job: String, w: String) -> bool:
	return WEAPON_AFFINITY.get(cls, []).has(w) or (job != "" and WEAPON_AFFINITY.get(job, []).has(w))


static func is_tool_id(id: String) -> bool:
	return TOOLS.has(id)


static func item_name(id: String) -> String:
	return TOOLS[id]["name"] if TOOLS.has(id) else Data.gear_info(id).get("name", id)


static func item_cost(id: String) -> Dictionary:
	return TOOLS[id]["cost"] if TOOLS.has(id) else Data.gear_info(id).get("cost", {})


static func item_work(id: String) -> float:
	return float(TOOLS[id]["work"]) if TOOLS.has(id) else float(Data.gear_info(id).get("work", 5.0))


## Qui se sert de cet outil (texte).
static func tool_users(id: String) -> String:
	var out := []
	for j in JOB_TOOL:
		if JOB_TOOL[j] == id:
			out.append(JOB_NAMES[j])
	for c in CLASS_GEAR:
		if CLASS_GEAR[c]["tool"] == id:
			out.append(CLASS_NAMES[c].capitalize())
	return ", ".join(out)


## Réparer une pièce : le quart de son coût (au moins 1 de chaque).
static func mend_cost(id: String) -> Dictionary:
	var out := {}
	var cost: Dictionary = Data.gear_info(id).get("cost", {})
	for k in cost:
		out[k] = max(1, ceili(cost[k] / 4.0))
	return out
