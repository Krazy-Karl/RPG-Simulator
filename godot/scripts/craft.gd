class_name Craft
extends RefCounted
## Étape 5b — forge, outils, file de fabrication, équipement en fer et de classe, bijoux, enchantements, potions, cuisine (repas), planches et pierre taillée.
## Module branché sur Game : chaque méthode ci-dessous est appelée par le jeu (ne pas renommer).

var game: Node


## Nouvelle partie (après la création du monde, du camp et des villageois).
func new_game(_opts: Dictionary) -> void:
	pass


## Chaque image : dt = secondes de jeu (vitesse comprise), game_min = minutes de jeu écoulées.
func update(_dt: float, _game_min: float) -> void:
	pass


## Une fois par heure de jeu.
func hourly() -> void:
	pass


func to_data() -> Dictionary:
	return {}


func from_data(_d: Dictionary) -> void:
	pass


## Bonus d'un villageois (fractions : 0.1 = +10 %). Clés reconnues par Villager :
## wood, stone, food, build (vitesse de travail), harvest (toute récolte), hp, dmg, armor (dégâts reçus en moins),
## move, atk_speed, range, energy (fatigue en moins), regen, hunger (faim en moins), yield (chance de +1 à la récolte).
func mods(_v: Villager) -> Dictionary:
	return {}


## Raison pour laquelle on ne peut pas poser ce bâtiment ("" = autorisé).
func can_build(_type: String) -> String:
	return ""


## Travail autonome selon l'occupation : renvoie vrai si une tâche a été lancée (v.task, v._go…).
func autonomous(_v: Villager, _night: bool) -> bool:
	return false


## Action sur place pour une tâche de ce module (v.task["kind"]) : renvoie vrai si elle est prise en charge.
func act(_v: Villager, _dt: float) -> bool:
	return false


## Récolte terminée (type d'objet : tree, rock, bush, iron, gold) : objets en plus, ex. {"resin": 1}.
func on_harvest(_v: Villager, _type: String, _z: int) -> Dictionary:
	return {}


## Un bâtiment vient d'être terminé.
func on_built(_b: Dictionary) -> void:
	pass


## Le village possède-t-il cet outil (axe, pickaxe, sickle, hammer, hoe, huntbow, pan, tongs, tome, sickleGold, sword, bow, staff, relic) ?
func has_tool(_id: String) -> bool:
	return false
