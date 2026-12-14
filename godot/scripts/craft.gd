class_name Craft
extends RefCounted
## Étape 5b — forge, outils, file de fabrication, équipement en fer et de classe, bijoux, enchantements, potions, cuisine (repas), planches et pierre taillée.
## Module branché sur Game : chaque méthode ci-dessous est appelée par le jeu (ne pas renommer).

var game: Node

## Commandes à la forge (outils et pièces en fer), dans l'ordre : le forgeron prend la première.
var queue: Array = []
## Outils fabriqués : id -> nombre.
var tools := {}
## Pièces rangées après usage : id -> {wear, enchant, ward} (elles le gardent quand on les reprend).
var spare := {}
## Enchantements demandés (payés) : {who: id du villageois, e: flame | light | ward} ; un mage les fait à la Tour arcanique.
var enchants: Array = []
## Tests : ignorer la technologie Forge (fournie par le module Progress).
var ignore_tech := false

var _potion_at := {}  # id du villageois -> minute de jeu de la dernière potion

const WORK_KINDS := ["forge", "mend", "cook", "saw", "cut", "brew", "enchant"]


## Nouvelle partie (après la création du monde, du camp et des villageois).
func new_game(_opts: Dictionary) -> void:
	queue = []
	tools = {}
	spare = {}
	enchants = []


## Chaque image : potions pour les blessés, enchantements perdus avec une pièce cassée.
func update(_dt: float, _game_min: float) -> void:
	for v in game.villagers:
		if v.dead:
			continue
		if v.weapon == "" and v.enchant != "":
			v.enchant = ""
		if v.armor == "" and v.ward:
			v.ward = false
		_maybe_potion(v)


## Gravement blessé (pas affamé) : une potion de soin du stock, au plus une toutes les 36 minutes de jeu.
func _maybe_potion(v: Villager) -> void:
	if v.health >= v.max_health() * CraftData.POTION_BELOW or v.hunger <= 0.0 or game.stock.get("potion", 0) <= 0:
		return
	var now: float = game.clock.minutes
	if now - float(_potion_at.get(v.id, -1e9)) < CraftData.POTION_COOLDOWN:
		return
	_potion_at[v.id] = now
	game.stock["potion"] -= 1
	v.health = max(v.health, 0.0) + v.max_health() * CraftData.POTION_HEAL
	v.thought = "Boit une potion de soin"
	game.toast("%s boit une potion de soin." % v.vname)
	game.float_text("+PV", v.position + Vector2(0, -30), "potion")
	game.play_sfx("pickup", v.position)
	game.ui.refresh_top()


## Une fois par heure de jeu.
func hourly() -> void:
	pass


func to_data() -> Dictionary:
	return {"queue": queue, "tools": tools, "spare": spare, "enchants": enchants}


func from_data(d: Dictionary) -> void:
	queue = Array(d.get("queue", [])).map(func(x): return String(x))
	tools = {}
	var t: Dictionary = d.get("tools", {})
	for k in t:
		tools[k] = int(t[k])
	spare = {}
	var s: Dictionary = d.get("spare", {})
	for k in s:
		spare[k] = {"wear": float(s[k].get("wear", 100.0)), "enchant": String(s[k].get("enchant", "")), "ward": bool(s[k].get("ward", false))}
	enchants = Array(d.get("enchants", [])).map(func(e): return {"who": int(e["who"]), "e": String(e["e"])})


## Bonus d'un villageois (fractions : 0.1 = +10 %) : bijou, garde runique, enchantement, affinité d'arme, besace, outil du métier.
func mods(v: Villager) -> Dictionary:
	var out := {}
	if v.trinket != "" and Data.TRINKETS.has(v.trinket):
		_add(out, Data.TRINKETS[v.trinket]["mods"])
	if v.ward and v.armor != "":
		_add(out, {"armor": 0.15})
	if v.weapon != "":
		if v.enchant == "flame":
			_add(out, {"dmg": 0.3})
		elif v.enchant == "light":
			_add(out, {"dmg": 0.1})
		if CraftData.affinity(v.cls, v.job, v.weapon):
			_add(out, {"dmg": 0.15})
		var w: Dictionary = Data.WEAPONS.get(v.weapon, {})
		if w.has("power"):
			_add(out, {"power": w["power"]})  # capacité de classe renforcée (lue par le module Progress)
	if v.bag_gear == "provisions":
		_add(out, {"hunger": 0.3})
	var tool_on := false
	for j in [v.job, v.job2]:
		if j != "" and has_tool(CraftData.JOB_TOOL.get(j, "")):
			tool_on = true
	if tool_on:
		for k in CraftData.TOOL_KEYS:
			_add(out, {k: CraftData.TOOL_BONUS})
	return out


static func _add(out: Dictionary, m: Dictionary) -> void:
	for k in m:
		out[k] = out.get(k, 0.0) + float(m[k])


## Multiplicateur de dégâts contre les créatures de la nuit (utilisé par le module Night) :
## arme magique ×1,5 ; enchantement lumière ×2 (au lieu de +10 %, déjà compté dans mods).
func night_bonus(v: Villager) -> float:
	var m := 1.0
	if v.weapon == "":
		return m
	if Data.WEAPONS.get(v.weapon, {}).get("magic", false):
		m *= 1.5
	if v.enchant == "light":
		m *= 2.0 / 1.1
	return m


## Raison pour laquelle on ne peut pas poser ce bâtiment ("" = autorisé) : les conditions sont dans le module Progress.
func can_build(_type: String) -> String:
	return ""


# ================================================================ Outils et commandes

## Le village possède-t-il cet outil (axe, pickaxe, sickle, hammer, hoe, huntbow, pan, tongs, tome, sickleGold, sword, bow, staff, relic) ?
func has_tool(id: String) -> bool:
	return int(tools.get(id, 0)) > 0


func has_tech() -> bool:
	return ignore_tech or game.progress.has_tech("forge")


## Atelier du village de ce type (bâti), le plus proche de « from ».
func workshop(type: String, from := Vector2i(-1, -1)) -> Dictionary:
	var best := {}
	var bd := INF
	for b in game.buildings.values():
		if b["type"] != type or not b["built"] or not game.own(b):
			continue
		var d := 0.0 if from.x < 0 else Vector2(b["x"], b["y"]).distance_squared_to(Vector2(from))
		if d < bd:
			bd = d
			best = b
	return best


func has_mage() -> bool:
	return game.villagers.any(func(x): return not x.dead and x.cls == "mage")


func can_enchant() -> bool:
	return has_mage() and not workshop("arcane").is_empty()


## Commander un outil ou une pièce d'équipement. Les pièces simples (bois, peaux, mana…) sont faites tout de suite,
## les outils et les pièces en fer vont dans la file de la forge. Renvoie le message à afficher.
func order(id: String) -> String:
	if not CraftData.is_tool_id(id) and Data.gear_info(id).is_empty():
		return "Objet inconnu"
	if not CraftData.is_tool_id(id) and not Data.gear_info(id).get("forge", false):
		return craft_now(id)
	if not CraftData.is_tool_id(id) and not has_tech():
		return "Technologie : Forge (armes et armures en fer)"
	if workshop("forge").is_empty():
		return "Il faut une Forge (atelier du Forgeron)"
	queue.append(id)
	return "Commande : %s (%d en attente)" % [CraftData.item_name(id), queue.size()]


## Retirer une commande de la file.
func cancel(index: int) -> void:
	if index >= 0 and index < queue.size():
		queue.remove_at(index)


## Ce qui empêche de fabriquer cette pièce simple ("" = rien).
func craft_block(id: String) -> String:
	var g: Dictionary = Data.gear_info(id)
	var where: String = g.get("where", "")
	if where != "" and workshop(where).is_empty():
		return "%s : il faut %s" % [g["name"], "une Tour arcanique" if where == "arcane" else "une Chapelle"]
	if id == "voidbag" and not can_enchant():
		return "Sac sans fond : il faut un mage et une Tour arcanique pour l'enchanter"
	return ""


## Équipement simple : fabriqué tout de suite avec le stock.
func craft_now(id: String) -> String:
	var why := craft_block(id)
	if why != "":
		return why
	var g: Dictionary = Data.gear_info(id)
	if not spend(g["cost"]):
		return "Il manque %s" % missing_text(g["cost"])
	add_gear(id)
	return "Fabriqué : %s" % g["name"]


func spend(cost: Dictionary) -> bool:
	if not game.can_afford(cost):
		return false
	for k in cost:
		game.stock[k] -= int(cost[k])
	game.ui.refresh_top()
	return true


func refund(cost: Dictionary) -> void:
	for k in cost:
		game.stock[k] = game.stock.get(k, 0) + int(cost[k])


func missing_text(cost: Dictionary) -> String:
	var parts := []
	for k in cost:
		var miss: int = int(cost[k]) - int(game.stock.get(k, 0))
		if miss > 0:
			parts.append("%d %s" % [miss, Data.item_name(k)])
	return ", ".join(parts)


## Ajoute une pièce à la réserve et redistribue.
func add_gear(id: String) -> void:
	game.armory[id] = game.armory.get(id, 0) + 1
	game.distribute_gear()


# ================================================================ Porter, ranger, répartir

func worn(v: Villager, part: String) -> String:
	match part:
		"weapon":
			return v.weapon
		"armor":
			return v.armor
		"bag":
			return v.bag_gear
		"trinket":
			return v.trinket
	return ""


## Range la pièce portée (avec son usure et son enchantement).
func stow(v: Villager, part: String) -> void:
	var id := worn(v, part)
	if id == "":
		return
	game.armory[id] = game.armory.get(id, 0) + 1
	match part:
		"weapon":
			if v.weapon_wear < 100.0 or v.enchant != "":
				spare[id] = {"wear": v.weapon_wear, "enchant": v.enchant, "ward": false}
			v.weapon = ""
			v.weapon_wear = 100.0
			v.enchant = ""
		"armor":
			if v.armor_wear < 100.0 or v.ward:
				spare[id] = {"wear": v.armor_wear, "enchant": "", "ward": v.ward}
			v.armor = ""
			v.armor_wear = 100.0
			v.ward = false
		"bag":
			v.set_bag("")
		"trinket":
			v.trinket = ""


## Donne une pièce de la réserve (si une pièce usée de ce type y attend, c'est elle).
func put_on(v: Villager, part: String, id: String) -> void:
	if int(game.armory.get(id, 0)) <= 0:
		return
	game.armory[id] -= 1
	var st: Dictionary = spare.get(id, {})
	match part:
		"weapon":
			v.weapon = id
			v.weapon_wear = float(st.get("wear", 100.0))
			v.enchant = st.get("enchant", "")
		"armor":
			v.armor = id
			v.armor_wear = float(st.get("wear", 100.0))
			v.ward = st.get("ward", false)
		"bag":
			v.set_bag(id)
		"trinket":
			v.trinket = id
	spare.erase(id)
	v._mods_at = -1.0


func _fighter(v: Villager) -> bool:
	return v.cls == "warrior" or v.cls == "ranger"


func _prio(v: Villager) -> float:
	return 0.0 if v.occupation == "guard" else 1.0 if _fighter(v) else 2.0 if v.occupation == "hunt" else 2.5 if v.hero else 3.0


## Score d'une arme pour quelqu'un : affinité de classe ou de métier, puissance, l'arc court aux tireurs.
func weapon_score(v: Villager, x: String) -> float:
	var w: Dictionary = Data.WEAPONS[x]
	if w.has("only") and not w["only"].has(v.cls):
		return -1000.0
	var aff := CraftData.affinity(v.cls, v.job, x)
	var wants_bow: bool = v.cls == "ranger" or v.job == "hunter" or v.occupation == "hunt"
	var s: float = float(w["dmg"]) * (1.15 if aff else 1.0) + (6.0 if aff else 0.0) + float(w.get("power", 0.0)) * 30.0
	if x == "shortbow":
		s += 100.0 if wants_bow else -100.0
	return s


## Répartit l'équipement de la réserve sans rien retirer à personne (sauf pour une arme ou une armure nettement meilleure) :
## gardes et combattants d'abord ; chacun préfère les armes de sa classe ou de son métier ; sacs et bijoux à ceux qui n'en ont pas.
func distribute() -> void:
	var order: Array = game.villagers.filter(func(v): return not v.dead and not v.gear_lock)
	order.sort_custom(func(a, b):
		var pa := _prio(a)
		var pb := _prio(b)
		return pa < pb if pa != pb else a.level("combat") > b.level("combat"))
	for v in order:
		var best := ""
		for w in Data.WEAPONS:
			if int(game.armory.get(w, 0)) > 0 and (best == "" or weapon_score(v, w) > weapon_score(v, best)):
				best = w
		if best != "" and weapon_score(v, best) > -500.0 and (v.weapon == "" or not Data.WEAPONS.has(v.weapon) or weapon_score(v, best) > weapon_score(v, v.weapon) + 2.0):
			stow(v, "weapon")
			put_on(v, "weapon", best)
		var a := ""
		for x in Data.ARMORS:
			if int(game.armory.get(x, 0)) > 0 and (a == "" or Data.ARMORS[x]["armor"] > Data.ARMORS[a]["armor"]):
				a = x
		if a != "" and (v.armor == "" or not Data.ARMORS.has(v.armor) or Data.ARMORS[a]["armor"] > Data.ARMORS[v.armor]["armor"]):
			stow(v, "armor")
			put_on(v, "armor", a)
	# Sacs : récolteurs d'abord ; besace de mineur aux mineurs, provisions aux éclaireurs, chasseurs et gardes
	var carriers: Array = order.duplicate()
	carriers.sort_custom(func(a, b): return _carrier(a) < _carrier(b))
	for v in carriers:
		if v.bag_gear != "":
			continue
		var best := ""
		for bg in Data.BAGS:
			if int(game.armory.get(bg, 0)) > 0 and (best == "" or _bag_fit(v, bg) > _bag_fit(v, best)):
				best = bg
		if best != "":
			put_on(v, "bag", best)
	# Bijoux : amulette aux combattants, anneau aux gardes, charme aux travailleurs
	for v in order:
		if v.trinket != "":
			continue
		var best := ""
		for t in Data.TRINKETS:
			if int(game.armory.get(t, 0)) > 0 and _want(v, t) > 0 and (best == "" or _want(v, t) > _want(v, best)):
				best = t
		if best != "":
			put_on(v, "trinket", best)


func _carrier(v: Villager) -> int:
	return 0 if ["wood", "stone", "food", "hunt", "explore", "free"].has(v.occupation) else 1


func _bag_fit(v: Villager, b: String) -> int:
	var f := 0
	if b == "minerbag":
		f = 3 if v.occupation == "stone" else -1
	elif b == "provisions":
		f = 2 if ["explore", "hunt", "guard"].has(v.occupation) else 0
	return f + int(Data.BAGS[b]["slots"])


func _want(v: Villager, t: String) -> int:
	if t == "fangamulet":
		return 3 if _fighter(v) or v.occupation == "guard" else 0
	if t == "gemring":
		return 3 if v.occupation == "guard" else 1
	return 2 if not _fighter(v) else 0


## Équiper à la main (fiche) : la pièce portée est rangée, la nouvelle sortie de la réserve ; la répartition ne le touche plus.
func equip(v: Villager, part: String, id: String) -> void:
	stow(v, part)
	if id != "":
		put_on(v, part, id)
	v.gear_lock = true


# ================================================================ Enchantements

## Demande d'enchantement (payée tout de suite) : un mage la fera à la Tour arcanique. e = flame, light ou ward.
func request_enchant(v: Villager, e: String) -> String:
	if not can_enchant():
		return "Il faut un mage et une Tour arcanique"
	var is_ward := e == "ward"
	if is_ward and v.armor == "":
		return "Pas d'armure à enchanter"
	if not is_ward and v.weapon == "":
		return "Pas d'arme à enchanter"
	var info: Dictionary = CraftData.WARD if is_ward else CraftData.ENCHANTS[e]
	if not spend(info["cost"]):
		return "Il manque %s" % missing_text(info["cost"])
	enchants.append({"who": v.id, "e": e})
	return "%s pour %s : un mage s'en charge à la Tour arcanique" % [info["name"], v.vname]


func pending_enchant(v: Villager) -> String:
	for o in enchants:
		if o["who"] == v.id:
			return o["e"]
	return ""


func _apply_enchant(o: Dictionary, mage: Villager) -> void:
	var e: String = o["e"]
	var info: Dictionary = CraftData.WARD if e == "ward" else CraftData.ENCHANTS[e]
	var target: Villager = _villager(int(o["who"]))
	if target == null or (e == "ward" and target.armor == "") or (e != "ward" and target.weapon == ""):
		refund(info["cost"])
		return
	if e == "ward":
		target.ward = true
		game.log_msg("%s pose une %s sur l'armure de %s (%s)." % [mage.vname, info["name"].to_lower(), target.vname, info["desc"]], "levelup")
	else:
		target.enchant = e
		game.log_msg("%s enchante l'arme de %s : %s (%s)." % [mage.vname, target.vname, info["name"], info["desc"]], "levelup")
	target._mods_at = -1.0


func _villager(vid: int) -> Villager:
	for x in game.villagers:
		if x.id == vid and not x.dead:
			return x
	return null


# ================================================================ Travail aux ateliers

func mend_cost(v: Villager, part: String) -> Dictionary:
	var id := worn(v, part)
	return {} if id == "" else CraftData.mend_cost(id)


func _needs_mend(x: Villager) -> bool:
	if x.dead:
		return false
	return (x.weapon != "" and x.weapon_wear < CraftData.MEND_BELOW and game.can_afford(mend_cost(x, "weapon"))) \
		or (x.armor != "" and x.armor_wear < CraftData.MEND_BELOW and game.can_afford(mend_cost(x, "armor")))


func _go_work(v: Villager, b: Dictionary, kind: String, thought: String, more := {}) -> bool:
	var t := {"kind": kind, "id": b["id"]}
	t.merge(more)
	if v._go(t, game.stand_near(b, v.tile)):
		v.thought = thought
		return true
	return false


## Travail autonome selon l'occupation : renvoie vrai si une tâche a été lancée.
func autonomous(v: Villager, night: bool) -> bool:
	if v.z != 0:
		return false
	# Un mage passe d'abord à la Tour arcanique s'il y a des enchantements à faire
	if v.cls == "mage" and not enchants.is_empty():
		var a := workshop("arcane", v.tile)
		if not a.is_empty() and _go_work(v, a, "enchant", "Va enchanter à la Tour arcanique"):
			return true
	match v.occupation:
		"smith":
			var f := workshop("forge", v.tile)
			if f.is_empty():
				v.thought = "Il faut une Forge"
				return false
			if not queue.is_empty() and game.can_afford(CraftData.item_cost(queue[0])):
				return _go_work(v, f, "forge", "Va forger : %s" % CraftData.item_name(queue[0]))
			for x in game.villagers:
				if _needs_mend(x):
					return _go_work(v, f, "mend", "Va réparer l'équipement de %s" % x.vname, {"who": x.id})
			v.thought = "Rien à forger" if queue.is_empty() else "Il manque %s pour forger" % missing_text(CraftData.item_cost(queue[0]))
			return false
		"cook":
			var k := workshop("kitchen", v.tile)
			if k.is_empty():
				v.thought = "Il faut une Cuisine"
				return false
			if game.stock.get("food", 0) >= 2 and game.stock.get("meal", 0) < CraftData.MEAL_STOCK:
				return _go_work(v, k, "cook", "Va cuisiner")
			return false
		"wood", "stone":
			# Bûcheron à la scierie, mineur à la taillerie : 3 bruts → 1 planche ou pierre taillée
			if night:
				return false
			var raw: String = v.occupation
			var out := "plank" if raw == "wood" else "block"
			var ws := workshop("sawmill" if raw == "wood" else "quarry", v.tile)
			if not ws.is_empty() and game.stock.get(raw, 0) >= 30 and game.stock.get(out, 0) < 20:
				return _go_work(v, ws, "saw" if raw == "wood" else "cut", "Va scier des planches" if raw == "wood" else "Va tailler la pierre")
		"food":
			# Cueilleur à l'herboristerie : 2 herbes → 1 potion de soin
			if night:
				return false
			var h := workshop("herbalist", v.tile)
			if not h.is_empty() and game.stock.get("herb", 0) >= 2 and game.stock.get("potion", 0) < CraftData.POTION_STOCK:
				return _go_work(v, h, "brew", "Va préparer des potions")
	return false


func _work_time(v: Villager, kind: String) -> float:
	var lvl := 0
	var base := CraftData.MEND_TIME
	var key := "smith"
	match kind:
		"forge":
			base = CraftData.item_work(v.task.get("what", "")) if v.task.has("what") else 5.0
		"cook":
			base = CraftData.COOK_TIME
			key = "cook"
		"saw", "cut":
			base = CraftData.SAW_TIME
			key = "wood" if kind == "saw" else "stone"
		"brew":
			base = CraftData.BREW_TIME
			key = "food"
		"enchant":
			base = CraftData.ENCHANT_TIME
			key = ""
	if key == "smith" or key == "cook":
		lvl = max(0, game.progress.job_level(v, key))
		return base / ((1.0 + v.mod(key) + Data.BONUS_PER_LEVEL * lvl) * v.mul("work"))
	if key == "":
		return base
	return base / v.work_speed(key)


## Action sur place pour une tâche de ce module (v.task["kind"]) : renvoie vrai si elle est prise en charge.
func act(v: Villager, dt: float) -> bool:
	var kind: String = v.task.get("kind", "")
	if not WORK_KINDS.has(kind):
		return false
	var b: Dictionary = game.buildings.get(v.task.get("id", 0), {})
	if b.is_empty() or not b["built"]:
		v._fail("L'atelier a disparu")
		return true
	if not v.task.has("left"):
		if kind == "forge":
			if queue.is_empty():
				v._fail("Plus rien à forger")
				return true
			v.task["what"] = queue[0]
		v.task["left"] = _work_time(v, kind)
		v.thought = {"forge": "Forge : %s" % CraftData.item_name(v.task.get("what", "")), "mend": "Répare l'équipement", "cook": "Cuisine",
			"saw": "Scie des planches", "cut": "Taille la pierre", "brew": "Prépare des potions", "enchant": "Enchante à la Tour arcanique"}[kind]
	v.sprite.flip_h = b["x"] < v.tile.x
	v.bob += dt
	v.sprite.rotation = sin(v.bob * 14.0) * 0.12
	v.task["left"] -= dt
	if v.task["left"] > 0.0:
		return true
	v.sprite.rotation = 0.0
	_finish(v, kind)
	v._drop_task()
	v.timer = 0.3
	return true


func _bonus(v: Villager) -> int:
	return 1 if randf() < v.mod("yield") else 0


func _finish(v: Villager, kind: String) -> void:
	match kind:
		"forge":
			var what: String = v.task.get("what", "")
			if queue.is_empty() or queue[0] != what:
				return
			var cost := CraftData.item_cost(what)
			if not spend(cost):
				return
			if cost.has("iron") and _bonus(v) > 0:
				game.stock["iron"] = game.stock.get("iron", 0) + 1  # talent : économise du fer
			queue.pop_front()
			if CraftData.is_tool_id(what):
				tools[what] = int(tools.get(what, 0)) + 1
			else:
				add_gear(what)
			game.log_msg("%s a forgé : %s." % [v.vname, CraftData.item_name(what)], "build")
			game.play_sfx("build", v.position)
			game.progress.gain_job_xp(v, "smith", 20.0)
		"mend":
			var x := _villager(int(v.task.get("who", -1)))
			if x == null:
				return
			for part in ["weapon", "armor"]:
				var wear: float = x.weapon_wear if part == "weapon" else x.armor_wear
				if worn(x, part) == "" or wear >= CraftData.MEND_BELOW or not spend(mend_cost(x, part)):
					continue
				if part == "weapon":
					x.weapon_wear = 100.0
				else:
					x.armor_wear = 100.0
			game.toast("%s a réparé l'équipement de %s." % [v.vname, x.vname])
			game.play_sfx("build", v.position)
			game.progress.gain_job_xp(v, "smith", 8.0)
		"cook":
			if not spend({"food": 2}):
				return
			var n := 1 + _bonus(v)
			game.stock["meal"] = game.stock.get("meal", 0) + n
			game.float_text("+%d repas" % n, v.position + Vector2(0, -30), "meal")
			game.progress.gain_job_xp(v, "cook", 8.0)
		"saw", "cut":
			var raw := "wood" if kind == "saw" else "stone"
			var out := "plank" if kind == "saw" else "block"
			if not spend({raw: 3}):
				return
			var n := 1 + _bonus(v)
			game.stock[out] = game.stock.get(out, 0) + n
			game.float_text("+%d %s" % [n, Data.item_name(out)], v.position + Vector2(0, -30), out)
			v.gain_xp(raw, 6.0)
		"brew":
			if not spend({"herb": 2}):
				return
			var n := 1 + _bonus(v)
			game.stock["potion"] = game.stock.get("potion", 0) + n
			game.float_text("+%d potion" % n, v.position + Vector2(0, -30), "potion")
			game.progress.gain_job_xp(v, "gatherer", 8.0)
		"enchant":
			if enchants.is_empty():
				return
			_apply_enchant(enchants.pop_front(), v)
	game.ui.refresh_top()


## Récolte terminée : pas de sous-produit propre à ce module.
func on_harvest(_v: Villager, _type: String, _z: int) -> Dictionary:
	return {}


## Un bâtiment vient d'être terminé.
func on_built(b: Dictionary) -> void:
	if b["type"] == "forge":
		game.log_msg("La forge est prête : commandez outils et pièces en fer (Village > Forge), un Forgeron les fabriquera.")
	elif b["type"] == "kitchen":
		game.log_msg("La cuisine est prête : un Cuisinier y prépare des repas (+45 de faim au lieu de +20).")
