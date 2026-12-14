class_name SpecData
extends RefCounted
## Étape 5a — données reprises de la version web : technologies, rangs du village, métiers, classes,
## arbres de talents, conseil, savoir-faire (src/game/tech.ts, jobs.ts, classes.ts, classtree.ts, leaders.ts, lore.ts).

# ---------------------------------------------------------------- Technologies (recherchées à l'hôtel de ville)
# tier : rang du village requis (1 Village, 2 Bourg) · hours : durée en heures de jeu · requires : technologie préalable

const TECH_LIST := ["iron_tools", "agriculture", "palisade", "medicine", "granary", "watchtower", "forge", "masonry"]
const TECHS := {
	"iron_tools": {"name": "Outils en fer", "desc": "Tout le monde récolte 20 % plus vite", "tier": 1, "cost": {"wood": 20, "stone": 15}, "hours": 4},
	"agriculture": {"name": "Agriculture", "desc": "Les champs donnent 2 nourriture par heure au lieu de 1", "tier": 1, "cost": {"wood": 25, "food": 10}, "hours": 4},
	"palisade": {"name": "Palissades", "desc": "Palissades, portes et murs neufs : +50 % de PV", "tier": 1, "cost": {"wood": 20}, "hours": 3},
	"medicine": {"name": "Médecine", "desc": "Soins +50 %, les blessés se relèvent plus vite", "tier": 1, "cost": {"food": 15, "wood": 10}, "hours": 5},
	"granary": {"name": "Grenier", "desc": "Débloque le Grand entrepôt (+400)", "tier": 2, "cost": {"wood": 40, "stone": 20}, "hours": 6},
	"watchtower": {"name": "Tour de guet", "desc": "Les tours de guet tirent deux fois plus souvent", "tier": 2, "cost": {"wood": 40, "stone": 30, "iron": 5}, "hours": 6, "requires": "palisade"},
	"forge": {"name": "Forge", "desc": "Armes et armures en fer (épée, hache de guerre, mailles, plates)", "tier": 2, "cost": {"stone": 50, "wood": 20, "iron": 10}, "hours": 6, "requires": "iron_tools"},
	"masonry": {"name": "Maçonnerie", "desc": "Débloque la Maison en pierre (compte pour 2 maisons)", "tier": 2, "cost": {"stone": 40}, "hours": 6},
}

# ---------------------------------------------------------------- Rangs du village (taille maximale de l'équipe)

const TIERS := [
	{"name": "Campement", "cap": 3},
	{"name": "Village", "cap": 6, "req": {"villagers": 3, "houses": 2, "techs": 0}, "cost": {"wood": 40, "stone": 20}},
	{"name": "Bourg", "cap": 10, "req": {"villagers": 5, "houses": 4, "techs": 3}, "cost": {"wood": 80, "stone": 50}},
	{"name": "Ville", "cap": 15, "req": {"villagers": 8, "houses": 6, "techs": 6}, "cost": {"wood": 150, "stone": 100, "food": 40, "gold": 10}},
]

# ---------------------------------------------------------------- Classes

const CLASS_LIST := ["warrior", "ranger", "mage", "cleric"]
const CLASSES := {
	"warrior": {"name": "Guerrier", "desc": "Robuste, frappe fort, attire les loups sur lui", "ability": "Rempart", "ability_desc": "125 PV, +25 % de dégâts avec une arme ; les loups le visent en priorité"},
	"ranger": {"name": "Rôdeur", "desc": "Archer agile qui attaque à distance", "ability": "Tir à l'arc", "ability_desc": "+1 portée avec un arc, se déplace 15 % plus vite, +1 viande"},
	"mage": {"name": "Mage", "desc": "Lance des boules de feu et éclaire la nuit", "ability": "Boule de feu", "ability_desc": "22 dégâts à 4 cases toutes les 5 s ; sa lueur repousse les loups"},
	"cleric": {"name": "Clerc", "desc": "Soigne ses compagnons", "ability": "Prière de soin", "ability_desc": "Soigne les alliés à 4 cases ; les blessés se relèvent 2× plus vite"},
	"commoner": {"name": "Sans classe", "desc": "Aucune formation au combat", "ability": "—", "ability_desc": "Aucune capacité de combat"},
}
## Bonus de base de chaque classe (mêmes clés que Progress.mods).
const CLASS_MODS := {
	"warrior": {"hp": 0.25, "armor": 0.15},
	"ranger": {"move": 0.15},
	"mage": {"dmg": -0.4},
	"cleric": {},
	"commoner": {},
}
## Atelier et outil des classes de combat.
const CLASS_GEAR := {
	"warrior": {"workshop": "barracks", "tool": "sword"},
	"ranger": {"workshop": "archery", "tool": "bow"},
	"mage": {"workshop": "arcane", "tool": "staff"},
	"cleric": {"workshop": "chapel", "tool": "relic"},
}

# ---------------------------------------------------------------- Métiers

const JOB_LIST := ["lumberjack", "miner", "gatherer", "builder", "farmer", "hunter", "cook", "smith", "scholar", "druid"]
## occupation : ce qu'il fait sans ordre · workshop : atelier (rang 2) · tool : outil (rangs 3-4) · affinity : classes liées
const JOBS := {
	"lumberjack": {"name": "Bûcheron", "desc": "Coupe le bois plus vite et en tire davantage", "occupation": "wood", "workshop": "sawmill", "tool": "axe", "affinity": ["warrior"]},
	"miner": {"name": "Mineur", "desc": "Pierre, fer et or ; creuse les galeries", "occupation": "stone", "workshop": "quarry", "tool": "pickaxe", "affinity": ["warrior"]},
	"gatherer": {"name": "Cueilleur", "desc": "Récolte baies et plantes", "occupation": "food", "workshop": "herbalist", "tool": "sickle", "affinity": ["cleric"]},
	"builder": {"name": "Bâtisseur", "desc": "Construit et répare plus vite", "occupation": "build", "workshop": "carpentry", "tool": "hammer", "affinity": ["warrior"]},
	"farmer": {"name": "Fermier", "desc": "Entretient les champs : plus de nourriture", "occupation": "farm", "workshop": "barn", "tool": "hoe", "affinity": ["cleric"]},
	"hunter": {"name": "Chasseur", "desc": "Chasse le gibier : viande et peaux", "occupation": "hunt", "workshop": "lodge", "tool": "huntbow", "affinity": ["ranger"]},
	"cook": {"name": "Cuisinier", "desc": "Prépare des repas plus nourrissants", "occupation": "cook", "workshop": "kitchen", "tool": "pan", "affinity": ["cleric"]},
	"smith": {"name": "Forgeron", "desc": "Fabrique les outils à la forge", "occupation": "smith", "workshop": "forge", "tool": "tongs", "affinity": ["warrior"]},
	"scholar": {"name": "Érudit", "desc": "Accélère les recherches", "occupation": "research", "workshop": "library", "tool": "tome", "affinity": ["mage"]},
	"druid": {"name": "Druide", "desc": "Fait pousser arbres et baies", "occupation": "grow", "workshop": "grove", "tool": "sickleGold", "affinity": ["mage", "cleric"]},
}
## Noms des outils (fabriqués à la forge, module 5b) : il en faut un au village pour les rangs 3-4.
const TOOL_NAMES := {
	"axe": "Hache", "pickaxe": "Pioche", "sickle": "Faucille", "hammer": "Marteau", "hoe": "Houe", "huntbow": "Arc de chasse",
	"pan": "Ustensiles", "tongs": "Pince de forge", "tome": "Grimoire", "sickleGold": "Serpe d'or",
	"sword": "Épée", "bow": "Arc long", "staff": "Bâton runique", "relic": "Relique",
}

## Vitesses de progression.
const PROGRESSION := {
	"main": 1.0,  # spécialité principale
	"sub": 0.5,  # spécialité secondaire
	"sub_affinity": 0.8,  # secondaire liée par une affinité
	"sub_max_tier": 2,  # rang maximal dans l'arbre de la spécialité secondaire
	"sub_ability": 0.7,  # puissance des capacités d'une classe secondaire
}
## Synergie d'une paire liée : petit bonus cumulé.
const SYNERGY := {"dmg": 0.1, "harvest": 0.1, "build": 0.1, "hp": 0.05}
## Métiers qui vont bien ensemble.
const JOB_PAIRS := [
	["farmer", "cook"], ["hunter", "cook"], ["miner", "smith"], ["lumberjack", "builder"], ["gatherer", "druid"],
	["gatherer", "cook"], ["scholar", "druid"], ["builder", "smith"], ["lumberjack", "druid"], ["hunter", "gatherer"],
]
## Compétence générale qui fait aussi progresser le métier.
const JOB_SKILL := {"lumberjack": "wood", "miner": "stone", "gatherer": "food", "builder": "build", "druid": "food"}

# ---------------------------------------------------------------- Arbres de talents
# Chaque branche : 4 rangs (chacun exige le précédent) ; les rangs 3 et 4 coûtent 2 points.
# Ids : « warrior:<branche>:<rang-1> » pour une classe, « job:<métier>:<branche>:<rang-1> » pour un métier.

const JOB_TREES := {
	"lumberjack": [
		["Abattage", [["Coup sec", "Coupe 15 % plus vite", {"wood": 0.15}], ["Rythme", "Coupe 20 % plus vite", {"wood": 0.2}], ["Bûcheron aguerri", "Coupe 25 % plus vite", {"wood": 0.25}], ["Tempête de copeaux", "Coupe 35 % plus vite", {"wood": 0.35}]]],
		["Débitage", [["Bonne découpe", "20 % de chances de +1 bois", {"yield": 0.2}], ["Sans perte", "30 % de chances de +1 bois", {"yield": 0.3}], ["Grumes", "40 % de chances de +1 bois", {"yield": 0.4}], ["Maître scieur", "+1 bois à chaque arbre", {"yield": 1}]]],
		["Forêt", [["Endurance", "Se fatigue 10 % moins vite", {"energy": 0.1}], ["Gros bras", "+10 % de PV", {"hp": 0.1}], ["Sylviculteur", "Se fatigue 15 % moins vite", {"energy": 0.15}], ["Cœur de chêne", "+15 % PV, +10 % dégâts", {"hp": 0.15, "dmg": 0.1}]]],
	],
	"miner": [
		["Extraction", [["Coup de pioche", "Extrait 15 % plus vite", {"stone": 0.15}], ["Cadence", "Extrait 20 % plus vite", {"stone": 0.2}], ["Galeries", "Creuse et extrait 25 % plus vite", {"stone": 0.25}], ["Foreur", "Extrait 35 % plus vite", {"stone": 0.35}]]],
		["Filons", [["Œil du mineur", "20 % de chances de +1", {"yield": 0.2}], ["Veine", "30 % de chances de +1", {"yield": 0.3}], ["Pépites", "40 % de chances de +1", {"yield": 0.4}], ["Roi des filons", "+1 à chaque extraction", {"yield": 1}]]],
		["Profondeurs", [["Lanterne", "+10 % de PV", {"hp": 0.1}], ["Peau de roche", "−10 % de dégâts reçus", {"armor": 0.1}], ["Souffle long", "Se fatigue 15 % moins vite", {"energy": 0.15}], ["Nain d'honneur", "+20 % PV, +10 % dégâts", {"hp": 0.2, "dmg": 0.1}]]],
	],
	"gatherer": [
		["Cueillette", [["Mains agiles", "Cueille 15 % plus vite", {"food": 0.15}], ["Panier", "Cueille 20 % plus vite", {"food": 0.2}], ["Glaneur", "Cueille 25 % plus vite", {"food": 0.25}], ["Moissonneur sauvage", "Cueille 35 % plus vite", {"food": 0.35}]]],
		["Abondance", [["Baies mûres", "20 % de chances de +1", {"yield": 0.2}], ["Récolte riche", "30 % de chances de +1", {"yield": 0.3}], ["Corne d'abondance", "40 % de chances de +1", {"yield": 0.4}], ["Généreux", "+1 à chaque récolte", {"yield": 1}]]],
		["Vagabond", [["Pas léger", "+10 % de vitesse", {"move": 0.1}], ["Plantes médicinales", "Récupère 30 % plus vite", {"regen": 0.3}], ["Sentiers", "+15 % de vitesse", {"move": 0.15}], ["Herboriste", "Récupère 50 % plus vite", {"regen": 0.5}]]],
	],
	"builder": [
		["Chantier", [["Équerre", "Construit 15 % plus vite", {"build": 0.15}], ["Échafaudage", "Construit 20 % plus vite", {"build": 0.2}], ["Contremaître", "Construit 25 % plus vite", {"build": 0.25}], ["Grand architecte", "Construit 35 % plus vite", {"build": 0.35}]]],
		["Entretien", [["Rafistolage", "Répare 25 % plus vite", {"build": 0.1}], ["Mortier", "Construit 10 % plus vite", {"build": 0.1}], ["Bâtisseur de remparts", "Construit 15 % plus vite", {"build": 0.15}], ["Murailles", "Construit 20 % plus vite", {"build": 0.2}]]],
		["Robustesse", [["Dos solide", "Se fatigue 10 % moins vite", {"energy": 0.1}], ["Gros bras", "+10 % de PV", {"hp": 0.1}], ["Endurant", "Se fatigue 15 % moins vite", {"energy": 0.15}], ["Colosse", "+20 % de PV", {"hp": 0.2}]]],
	],
	"farmer": [
		["Cultures", [["Semis", "Champs +20 %", {"farm": 0.2}], ["Engrais", "Champs +25 %", {"farm": 0.25}], ["Rotation", "Champs +30 %", {"farm": 0.3}], ["Grenier plein", "Champs +40 %", {"farm": 0.4}]]],
		["Soin des champs", [["Binage", "Entretient 15 % plus vite", {"farm": 0.1}], ["Irrigation", "Entretient 20 % plus vite", {"farm": 0.15}], ["Fermier chevronné", "+10 % champs et cueillette", {"farm": 0.1, "food": 0.1}], ["Terre nourricière", "+20 % champs", {"farm": 0.2}]]],
		["Vie rurale", [["Lève-tôt", "Se fatigue 10 % moins vite", {"energy": 0.1}], ["Robuste", "+10 % de PV", {"hp": 0.1}], ["Paysan", "Se fatigue 15 % moins vite", {"energy": 0.15}], ["Sage des saisons", "+15 % PV et récupération", {"hp": 0.15, "regen": 0.15}]]],
	],
	"hunter": [
		["Traque", [["Pisteur", "+10 % de vitesse", {"move": 0.1}], ["Affût", "Chasse +20 %", {"hunt": 0.2}], ["Silencieux", "+15 % de vitesse", {"move": 0.15}], ["Grand veneur", "Chasse +35 %", {"hunt": 0.35}]]],
		["Dépeçage", [["Couteau", "20 % de chances de +1 viande", {"yield": 0.2}], ["Peaux", "30 % de chances de +1", {"yield": 0.3}], ["Boucher", "40 % de chances de +1", {"yield": 0.4}], ["Trappeur", "+1 à chaque gibier", {"yield": 1}]]],
		["Archerie", [["Tir", "+10 % de dégâts", {"dmg": 0.1}], ["Portée", "+1 de portée", {"range": 1}], ["Flèche barbelée", "+20 % de dégâts", {"dmg": 0.2}], ["Œil de lynx", "+15 % dégâts, +10 % vitesse d'attaque", {"dmg": 0.15, "atk_speed": 0.1}]]],
	],
	"cook": [
		["Fourneaux", [["Mise en place", "Cuisine 20 % plus vite", {"cook": 0.2}], ["Coup de feu", "Cuisine 25 % plus vite", {"cook": 0.25}], ["Brigade", "Cuisine 30 % plus vite", {"cook": 0.3}], ["Chef", "Cuisine 40 % plus vite", {"cook": 0.4}]]],
		["Recettes", [["Ragoût", "20 % de chances de +1 repas", {"yield": 0.2}], ["Épices", "30 % de chances de +1", {"yield": 0.3}], ["Festin", "40 % de chances de +1", {"yield": 0.4}], ["Gastronome", "+1 repas à chaque fournée", {"yield": 1}]]],
		["Bon vivant", [["Goûteur", "Récupère 20 % plus vite", {"regen": 0.2}], ["Bien nourri", "+10 % de PV", {"hp": 0.1}], ["Sieste", "Se fatigue 15 % moins vite", {"energy": 0.15}], ["Bonne table", "+15 % PV et récupération", {"hp": 0.15, "regen": 0.15}]]],
	],
	"smith": [
		["Forge", [["Soufflet", "Forge 20 % plus vite", {"smith": 0.2}], ["Enclume", "Forge 25 % plus vite", {"smith": 0.25}], ["Trempe", "Forge 30 % plus vite", {"smith": 0.3}], ["Maître forgeron", "Forge 40 % plus vite", {"smith": 0.4}]]],
		["Économie", [["Récupération", "20 % de chances d'économiser le fer", {"yield": 0.2}], ["Alliages", "30 % de chances", {"yield": 0.3}], ["Précision", "40 % de chances", {"yield": 0.4}], ["Sans chute", "Économise toujours 1 fer", {"yield": 1}]]],
		["Bras de fer", [["Marteleur", "+10 % de PV", {"hp": 0.1}], ["Coup de marteau", "+15 % de dégâts", {"dmg": 0.15}], ["Cuir de forge", "−10 % de dégâts reçus", {"armor": 0.1}], ["Champion de la forge", "+15 % PV et dégâts", {"hp": 0.15, "dmg": 0.15}]]],
	],
	"scholar": [
		["Étude", [["Lecture", "Recherche +20 %", {"research": 0.2}], ["Notes", "Recherche +25 %", {"research": 0.25}], ["Méthode", "Recherche +30 %", {"research": 0.3}], ["Savant", "Recherche +40 %", {"research": 0.4}]]],
		["Enseignement", [["Pédagogie", "+10 % de récolte et construction", {"harvest": 0.1, "build": 0.1}], ["Conseils", "+10 % de récolte", {"harvest": 0.1}], ["Mentor", "+10 % de construction", {"build": 0.1}], ["Maître d'école", "+15 % de récolte et construction", {"harvest": 0.15, "build": 0.15}]]],
		["Esprit", [["Calme", "Se fatigue 10 % moins vite", {"energy": 0.1}], ["Méditation", "Récupère 25 % plus vite", {"regen": 0.25}], ["Clairvoyance", "Se fatigue 15 % moins vite", {"energy": 0.15}], ["Sagesse", "Récupère 40 % plus vite", {"regen": 0.4}]]],
	],
	"druid": [
		["Croissance", [["Main verte", "Fait pousser 15 % plus souvent", {"grow": 0.15}], ["Printemps", "Fait pousser 20 % plus souvent", {"grow": 0.2}], ["Forêt vivante", "Fait pousser 25 % plus souvent", {"grow": 0.25}], ["Cœur de la forêt", "Fait pousser 35 % plus souvent", {"grow": 0.35}]]],
		["Récoltes", [["Cueillette", "Cueille 15 % plus vite", {"food": 0.15}], ["Baies dorées", "20 % de chances de +1", {"yield": 0.2}], ["Bois sacré", "Coupe 15 % plus vite", {"wood": 0.15}], ["Don de la nature", "30 % de chances de +1", {"yield": 0.3}]]],
		["Nature", [["Écorce", "−10 % de dégâts reçus", {"armor": 0.1}], ["Sève", "Récupère 30 % plus vite", {"regen": 0.3}], ["Chêne", "+20 % de PV", {"hp": 0.2}], ["Gardien", "+15 % PV, −10 % dégâts reçus", {"hp": 0.15, "armor": 0.1}]]],
	],
}

const CLASS_TREES := {
	"warrior": [
		["Épée", [["Taille", "+10 % de dégâts", {"dmg": 0.1}], ["Enchaînement", "Frappe 15 % plus vite", {"atk_speed": 0.15}], ["Coup puissant", "+20 % de dégâts", {"dmg": 0.2}], ["Maître d'armes", "+15 % dégâts et vitesse", {"dmg": 0.15, "atk_speed": 0.15}]]],
		["Bouclier", [["Garde", "−10 % de dégâts reçus", {"armor": 0.1}], ["Robuste", "+15 % de PV", {"hp": 0.15}], ["Rempart vivant", "−15 % de dégâts reçus", {"armor": 0.15}], ["Inébranlable", "+25 % de PV", {"hp": 0.25}]]],
		["Berserker", [["Rage", "+15 % de vitesse d'attaque", {"atk_speed": 0.15}], ["Sang chaud", "+10 % dégâts, +10 % vitesse", {"dmg": 0.1, "move": 0.1}], ["Furie", "+25 % de vitesse d'attaque", {"atk_speed": 0.25}], ["Massacre", "+30 % de dégâts", {"dmg": 0.3}]]],
		["Commandement", [["Endurci", "Récupère 25 % plus vite", {"regen": 0.25}], ["Meneur", "+10 % de PV et de dégâts", {"hp": 0.1, "dmg": 0.1}], ["Second souffle", "Récupère 50 % plus vite", {"regen": 0.5}], ["Héros", "+15 % PV, dégâts et armure", {"hp": 0.15, "dmg": 0.15, "armor": 0.1}]]],
	],
	"ranger": [
		["Arc long", [["Visée", "+10 % de dégâts", {"dmg": 0.1}], ["Portée", "+1 case de portée", {"range": 1}], ["Tir perçant", "+20 % de dégâts", {"dmg": 0.2}], ["Œil de faucon", "+1 portée, +15 % dégâts", {"range": 1, "dmg": 0.15}]]],
		["Tir rapide", [["Doigts agiles", "Tire 15 % plus vite", {"atk_speed": 0.15}], ["Rafale", "Tire 20 % plus vite", {"atk_speed": 0.2}], ["Carquois sans fond", "+10 % vitesse et dégâts", {"atk_speed": 0.1, "dmg": 0.1}], ["Pluie de flèches", "Tire 30 % plus vite", {"atk_speed": 0.3}]]],
		["Pistage", [["Pas léger", "+10 % de vitesse", {"move": 0.1}], ["Chasseur-cueilleur", "Récolte 15 % plus vite", {"harvest": 0.15}], ["Course", "+15 % de vitesse", {"move": 0.15}], ["Maître de la traque", "+10 % vitesse et récolte", {"move": 0.1, "harvest": 0.1}]]],
		["Survie", [["Cuir épais", "−10 % de dégâts reçus", {"armor": 0.1}], ["Résistant", "+15 % de PV", {"hp": 0.15}], ["Soins de fortune", "Récupère 40 % plus vite", {"regen": 0.4}], ["Increvable", "+20 % PV, −10 % dégâts reçus", {"hp": 0.2, "armor": 0.1}]]],
	],
	"mage": [
		["Feu", [["Étincelle", "Boule de feu +15 %", {"ability_power": 0.15}], ["Brasier", "Boule de feu +20 %", {"ability_power": 0.2}], ["Embrasement", "Boule de feu +25 %", {"ability_power": 0.25}], ["Météore", "Boule de feu +40 %", {"ability_power": 0.4}]]],
		["Arcanes", [["Concentration", "Capacité 10 % plus fréquente", {"ability_cd": 0.1}], ["Flux", "Capacité 15 % plus fréquente", {"ability_cd": 0.15}], ["Canalisation", "+10 % fréquence et puissance", {"ability_cd": 0.1, "ability_power": 0.1}], ["Archimage", "Capacité 20 % plus fréquente", {"ability_cd": 0.2}]]],
		["Bouclier de mana", [["Aura", "−10 % de dégâts reçus", {"armor": 0.1}], ["Égide", "+15 % de PV", {"hp": 0.15}], ["Barrière", "−15 % de dégâts reçus", {"armor": 0.15}], ["Invulnérable", "+20 % PV, −10 % dégâts reçus", {"hp": 0.2, "armor": 0.1}]]],
		["Bâton", [["Coup de bâton", "+20 % de dégâts au corps à corps", {"dmg": 0.2}], ["Lévitation", "+10 % de vitesse", {"move": 0.1}], ["Bâton runique", "+25 % dégâts, +10 % vitesse d'attaque", {"dmg": 0.25, "atk_speed": 0.1}], ["Sage", "Récupère 50 % plus vite", {"regen": 0.5}]]],
	],
	"cleric": [
		["Soins", [["Imposition", "Soins +20 %", {"ability_power": 0.2}], ["Grâce", "Soins +25 %", {"ability_power": 0.25}], ["Miracle", "Soins +30 %", {"ability_power": 0.3}], ["Saint", "Soins +40 %", {"ability_power": 0.4}]]],
		["Prière", [["Recueillement", "Soigne 10 % plus souvent", {"ability_cd": 0.1}], ["Ferveur", "Soigne 15 % plus souvent", {"ability_cd": 0.15}], ["Litanie", "+10 % fréquence et soins", {"ability_cd": 0.1, "ability_power": 0.1}], ["Béatitude", "Soigne 20 % plus souvent", {"ability_cd": 0.2}]]],
		["Protection", [["Bénédiction", "−10 % de dégâts reçus", {"armor": 0.1}], ["Foi", "+15 % de PV", {"hp": 0.15}], ["Sanctuaire", "−15 % de dégâts reçus", {"armor": 0.15}], ["Paladin", "+20 % dégâts et PV", {"dmg": 0.2, "hp": 0.2}]]],
	],
	"commoner": [],
}

# ---------------------------------------------------------------- Conseil du village (nommé à l'hôtel de ville)

const LEADER_ROLES := ["steward", "sage", "captain", "artisan"]
const LEADERS := {
	"steward": {"name": "Intendant", "desc": "Pose seul les plans utiles : maisons, champs, entrepôts, feux, ateliers"},
	"sage": {"name": "Savant", "desc": "Lance seul les recherches ; recherches plus rapides (+10 %, +3 %/niveau)"},
	"captain": {"name": "Capitaine", "desc": "Arme le village (gourdins, lances, peaux) et nomme des gardes"},
	"artisan": {"name": "Maître artisan", "desc": "Commande outils et équipement à la forge"},
}

# ---------------------------------------------------------------- Savoir-faire
# Ce qu'on tire d'une ressource dépend de l'expérience du récolteur.
# Test : métier à un niveau (job, job_lvl) ou compétence à un niveau (skill, skill_lvl).

const LORE_LIST := ["woodlore", "stonelore", "plantlore", "beastlore", "skinning", "fangs", "sap", "gems", "mana", "herbs"]
const LORE := {
	"woodlore": {"name": "Connaissance du bois", "desc": "Fiche détaillée des arbres", "how": "Bûcheronnage niv. 2 ou Bûcheron", "skill": "wood", "skill_lvl": 2, "jobs": {"lumberjack": 1}},
	"stonelore": {"name": "Connaissance de la roche", "desc": "Fiche détaillée des rochers et filons", "how": "Minage niv. 2 ou Mineur", "skill": "stone", "skill_lvl": 2, "jobs": {"miner": 1}},
	"plantlore": {"name": "Connaissance des plantes", "desc": "Fiche détaillée des buissons", "how": "Cueillette niv. 2, Cueilleur ou Druide", "skill": "food", "skill_lvl": 2, "jobs": {"gatherer": 1, "druid": 1}},
	"beastlore": {"name": "Connaissance des bêtes", "desc": "Fiche détaillée des loups, cerfs, araignées…", "how": "Combat niv. 2 ou Chasseur", "skill": "combat", "skill_lvl": 2, "jobs": {"hunter": 1}},
	"skinning": {"name": "Dépeçage", "desc": "Les loups et les cerfs donnent aussi leur peau", "how": "Chasseur niv. 3 (ou Combat niv. 6)", "skill": "combat", "skill_lvl": 6, "jobs": {"hunter": 3}},
	"fangs": {"name": "Trophées", "desc": "Les loups donnent aussi des crocs (amulettes)", "how": "Chasseur niv. 6", "jobs": {"hunter": 6}},
	"sap": {"name": "Saignée", "desc": "Les arbres donnent parfois de la résine (1 fois sur 3)", "how": "Bûcheron niv. 4 (ou Bûcheronnage niv. 7)", "skill": "wood", "skill_lvl": 7, "jobs": {"lumberjack": 4}},
	"gems": {"name": "Œil du mineur", "desc": "Rochers et filons donnent parfois des gemmes (1 fois sur 8)", "how": "Mineur niv. 4 (ou Minage niv. 7)", "skill": "stone", "skill_lvl": 7, "jobs": {"miner": 4}},
	"mana": {"name": "Veines de mana", "desc": "Les filons du sous-sol donnent parfois des cristaux de mana (1 fois sur 5)", "how": "Mineur niv. 6", "jobs": {"miner": 6}},
	"herbs": {"name": "Herboristerie", "desc": "Les buissons donnent aussi des herbes médicinales (1 fois sur 3)", "how": "Cueilleur ou Druide niv. 3 (ou Cueillette niv. 6)", "skill": "food", "skill_lvl": 6, "jobs": {"gatherer": 3, "druid": 3}},
}


## Les nœuds d'un arbre (classe ou métier) : [{id, name, desc, branch, b, tier, cost, mods}].
static func tree(kind_id: String) -> Array:
	var is_job := JOB_TREES.has(kind_id)
	var src: Array = JOB_TREES[kind_id] if is_job else CLASS_TREES.get(kind_id, [])
	var out := []
	for b in src.size():
		var nodes: Array = src[b][1]
		for t in nodes.size():
			var nid := ("job:%s:%d:%d" if is_job else "%s:%d:%d") % [kind_id, b, t]
			out.append({"id": nid, "name": nodes[t][0], "desc": nodes[t][1], "branch": src[b][0], "b": b, "tier": t + 1, "cost": 2 if t >= 2 else 1, "mods": nodes[t][2]})
	return out


## Un nœud par son id ({} s'il n'existe pas).
static func node(nid: String) -> Dictionary:
	var parts := nid.split(":")
	var key := parts[1] if parts[0] == "job" and parts.size() == 4 else parts[0]
	if parts.size() < 3:
		return {}
	var b := int(parts[parts.size() - 2])
	var t := int(parts[parts.size() - 1])
	var src: Array = JOB_TREES.get(key, []) if parts[0] == "job" else CLASS_TREES.get(key, [])
	if b < 0 or b >= src.size() or t < 0 or t >= src[b][1].size():
		return {}
	var n: Array = src[b][1][t]
	return {"id": nid, "name": n[0], "desc": n[1], "branch": src[b][0], "b": b, "tier": t + 1, "cost": 2 if t >= 2 else 1, "mods": n[2]}


static func job_pair(a: String, b: String) -> bool:
	if a == "" or b == "":
		return false
	for p in JOB_PAIRS:
		if (p[0] == a and p[1] == b) or (p[0] == b and p[1] == a):
			return true
	return false


static func class_name_of(c: String) -> String:
	return CLASSES.get(c, CLASSES["commoner"])["name"]


static func job_name(j: String) -> String:
	return JOBS[j]["name"] if JOBS.has(j) else ""
