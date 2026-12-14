class_name Night
extends RefCounted
## Étape 5c — lune et créatures de la nuit (loup-garou, feu follet, troll), sites (ruines, autel, menhirs), étages et meubles des maisons.
## Module branché sur Game : chaque méthode ci-dessous est appelée par le jeu (ne pas renommer).
## Les règles pures (coûts, lits, confort, textures d'étage) sont dans NightData ; les fenêtres dans UiNight.

const TROLL_RESPAWN := 5.0 * 24.0 * 50.0  # 5 jours de jeu (1 h de jeu = 50 s)
const TROLL_FIRST := 2.0 * 24.0 * 50.0  # le troll s'installe au fond du sous-sol après deux jours

var game: Node
var sites: Array = []  # lieux anciens : {id, x, y, kind, looted, last_use, seen}
var bless_until := 0.0  # bénédiction de l'autel : minutes de jeu
var werewolf_night := -1  # jour des derniers loups-garous
var wisp_timer := 30.0
var troll_timer := TROLL_FIRST
var _site_nodes := {}  # id -> Sprite2D
var _scan := 0.0


## Nouvelle partie (après la création du monde, du camp et des villageois).
func new_game(_opts: Dictionary) -> void:
	place_sites()


## Chaque image : dt = secondes de jeu (vitesse comprise), game_min = minutes de jeu écoulées.
func update(dt: float, game_min: float) -> void:
	_ensure_nodes()
	_comfort(game_min)
	_scan -= dt
	if _scan <= 0.0:
		_scan = 0.5
		_discover()
	_update_creatures(dt)


## Une fois par heure de jeu : annonces de la lune, fin de la bénédiction.
func hourly() -> void:
	var c: GameClock = game.clock
	var h := int(c.hour())
	if h == 18:
		match c.moon():
			3:
				game.log_msg("La lune grossit : demain soir, ce sera la pleine lune.")
			4:
				game.log_msg("La pleine lune se lève ! Des loups-garous rôderont cette nuit, et le feu ne les arrête pas.", "wolf")
			0:
				game.log_msg("Nouvelle lune : la nuit sera plus calme (moins de loups).")
	if h == 6 and c.moon() == 5:
		game.log_msg("Le village a survécu à la nuit de pleine lune.")
	if bless_until > 0.0 and c.minutes >= bless_until:
		bless_until = 0.0
		game.log_msg("La bénédiction de l'autel s'estompe.")


func to_data() -> Dictionary:
	return {"sites": sites, "bless_until": bless_until, "werewolf_night": werewolf_night, "wisp_timer": wisp_timer, "troll_timer": troll_timer}


func from_data(d: Dictionary) -> void:
	sites = []
	if d.has("sites"):
		for s in d["sites"]:
			sites.append({"id": int(s["id"]), "x": int(s["x"]), "y": int(s["y"]), "kind": s["kind"], "looted": bool(s.get("looted", false)),
				"last_use": int(s.get("last_use", -99)), "seen": bool(s.get("seen", false))})
		for st in sites:
			game.world.set_blocked(Vector2i(st["x"], st["y"]), true)
	else:
		place_sites()  # ancienne sauvegarde : on place les lieux maintenant
	bless_until = float(d.get("bless_until", 0.0))
	werewolf_night = int(d.get("werewolf_night", -1))
	wisp_timer = float(d.get("wisp_timer", 30.0))
	troll_timer = float(d.get("troll_timer", TROLL_FIRST))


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
func act(v: Villager, dt: float) -> bool:
	if v.task.get("kind", "") != "site":
		return false
	var st := site_by_id(int(v.task.get("id", 0)))
	if st.is_empty():
		v._drop_task()
		return true
	v.task["t"] = float(v.task.get("t", 0.0)) + dt
	v.thought = "Explore : %s" % NightData.SITE_NAMES[st["kind"]]
	v.sprite.rotation = sin(v.task["t"] * 14.0) * 0.1
	if v.task["t"] >= 2.0:
		v.sprite.rotation = 0.0
		use_site(st, v)
		v._drop_task()
		v.timer = 1.0
	return true


## Récolte terminée (type d'objet : tree, rock, bush, iron, gold) : objets en plus, ex. {"resin": 1}.
func on_harvest(_v: Villager, _type: String, _z: int) -> Dictionary:
	return {}


## Un bâtiment vient d'être terminé (amélioration sur place comprise).
func on_built(b: Dictionary) -> void:
	if b.has("upgrade_from"):
		game.log_msg("Amélioration terminée : %s → %s." % [Data.BUILDINGS[b["upgrade_from"]]["name"], Data.BUILDINGS[b["type"]]["name"]])
		b.erase("upgrade_from")
		_refresh(b)


## Multiplicateur d'expérience global (bénédiction d'un autel…).
func xp_mult() -> float:
	if game == null:
		return 1.0
	return NightData.BLESS_XP if blessed() else 1.0


func blessed() -> bool:
	return game.clock.minutes < bless_until


# ================================================================ Lune et créatures de la nuit

func moon_name() -> String:
	return NightData.MOON_NAMES[game.clock.moon()]


## Jours avant la prochaine pleine lune (0 = c'est aujourd'hui).
func days_to_full_moon() -> int:
	return (4 - game.clock.moon() + 8) % 8


func _update_creatures(dt: float) -> void:
	var c: GameClock = game.clock
	_update_troll(dt)
	if not c.is_night():
		# Au lever du jour, loups-garous et feux follets disparaissent
		for b in game.beasts.duplicate():
			if is_instance_valid(b) and not b.dead and b.z == 0 and b.guard_den == 0 and (b.kind == "werewolf" or b.kind == "wisp"):
				game._remove_beast(b)
		return
	var day: int = c.day()
	if c.full_moon() and day >= 3 and werewolf_night != day and c.hour() >= 22.0:
		werewolf_night = day
		var n: int = min(3, 1 + day / 12)
		var got := 0
		for i in n:
			if spawn_far("werewolf", 25, true) != null:
				got += 1
		if got > 0:
			game.log_msg("Pleine lune : %s ! Le feu ne les arrête pas." % ("%d loups-garous rôdent" % got if got > 1 else "un loup-garou rôde"), "wolf")
	wisp_timer -= dt
	if wisp_timer <= 0.0:
		wisp_timer = randf_range(40.0, 80.0)
		if game.beasts.filter(func(x): return is_instance_valid(x) and x.kind == "wisp").size() < 3:
			spawn_far("wisp", 12, false, true)


## Une créature loin des villageois (près d'une forêt pour les feux follets), éventuellement en chasse vers le camp.
func spawn_far(kind: String, dmin: int, prowl: bool, forest := false) -> Beast:
	var w: World = game.world
	var home: Vector2i = w.nearest_free(game.camp_center())
	for tries in 240:
		var p := Vector2i(randi() % w.W, randi() % w.H)
		if not w.walkable(p) or game.lit(p):
			continue
		if game.villagers.any(func(v): return v.z == 0 and absi(v.tile.x - p.x) + absi(v.tile.y - p.y) < dmin):
			continue
		if forest and not _near_tree(w, p):
			continue
		if tries < 200 and not _reachable(w, home, p):
			continue  # en dernier recours (carte cloisonnée), au-delà des falaises
		var b: Beast = game._add_beast(kind, p)
		if prowl:
			b.prowl = home  # case libre près du feu (le feu lui-même bloque le chemin)
		return b
	return null


## Atteignable à pied depuis le camp.
func _reachable(w: World, from: Vector2i, p: Vector2i) -> bool:
	return not w.path(from, p).is_empty()


func _near_tree(w: World, p: Vector2i) -> bool:
	for d in World.DIRS4:
		var o = w.objects.get(p + d)
		if o != null and o["type"] == "tree":
			return true
	return false


## Un troll garde le fond du sous-sol (dès qu'une entrée existe) ; il revient 5 jours après sa mort.
func _update_troll(dt: float) -> void:
	if game.entrances().is_empty() or game.beasts.any(func(b): return is_instance_valid(b) and b.kind == "troll" and not b.dead):
		return
	troll_timer -= dt
	if troll_timer > 0.0:
		return
	troll_timer = TROLL_RESPAWN
	spawn_troll()


func spawn_troll() -> Beast:
	var u: World = game.under
	var ent: Array = game.entrances()
	var best := Vector2i(-1, -1)
	var bd := 0
	for tries in 300:
		var p := Vector2i(randi() % u.W, randi() % u.H)
		if not u.walkable(p):
			continue
		var d := 9999
		for e in ent:
			d = min(d, absi(e.x - p.x) + absi(e.y - p.y))
		if d > bd:
			bd = d
			best = p
	if best.x < 0 or bd < 15:
		return null
	return game._add_beast("troll", best, 1)


## Butin des créatures de la nuit (appelé par Game.beast_killed) : renvoie le butin corrigé.
func beast_loot(b: Beast, by: Villager, loot: Dictionary) -> Dictionary:
	var skilled := Data.can_skin(by)
	var msg := ""
	match b.kind:
		"werewolf":
			loot.erase("hide")
			if skilled:
				loot["hide"] = 2
			loot["fang"] = 3 if skilled else 1
			loot["gold"] = 1
			msg = "Loup-garou terrassé"
		"wisp":
			loot = {"mana": 1}
			msg = "Feu follet dissipé"
		"troll":
			loot.erase("hide")
			loot["gold"] = 4
			loot["gem"] = 2
			msg = "Troll des cavernes vaincu"
		_:
			return loot
	game.log_msg("%s%s ! (+%s)" % [msg, " par %s" % by.vname if by else "", Data.bag_text(loot)])
	return loot


# ================================================================ Lieux anciens

## Place les lieux à explorer (loin du camp, sur l'herbe). D'abord des endroits accessibles à pied ;
## sur une carte très cloisonnée, les autres au-delà des falaises (rampes, escaliers ou galeries pour y aller).
func place_sites() -> void:
	var w: World = game.world
	var plan: Array = NightData.SITE_PLAN.duplicate()
	if w.W * w.H > 6000:
		plan.append_array(NightData.SITE_PLAN_BIG)
	var home: Vector2i = w.nearest_free(game.spawn)
	# Tirage à part (graine de la partie) : ne décale pas le hasard du reste du jeu.
	var rng := RandomNumberGenerator.new()
	rng.seed = game.seed_value * 31 + 7
	for kind in plan:
		var placed := false
		for strict in [true, false]:
			for tries in 300:
				var p := Vector2i(rng.randi_range(2, w.W - 3), rng.randi_range(2, w.H - 3))
				if not _open_ground(w, p):
					continue  # en terrain dégagé : un lieu ancien ne bouche jamais un passage
				if absi(p.x - game.spawn.x) + absi(p.y - game.spawn.y) < 15:
					continue
				var gap := 10 if strict else 7
				if sites.any(func(s): return absi(s["x"] - p.x) + absi(s["y"] - p.y) < gap):
					continue
				if game.hamlets.any(func(h): return absi(int(h["x"]) - p.x) + absi(int(h["y"]) - p.y) < 8):
					continue
				if strict and not _reachable(w, home, p):
					continue
				add_site(kind, p)
				placed = true
				break
			if placed:
				break


## La case et ses 8 voisines : herbe libre, plate, sans rien dessus.
func _open_ground(w: World, p: Vector2i) -> bool:
	var h0 := w.height_at(p)
	for dy in range(-1, 2):
		for dx in range(-1, 2):
			var c := p + Vector2i(dx, dy)
			if not w.inside(c) or w.at(c.x, c.y) != World.T.GRASS or not w.walkable(c) or w.objects.has(c) or w.buildings.has(c) or w.is_ramp(c) or w.is_cave(c) or w.height_at(c) != h0:
				return false
	return true


func add_site(kind: String, p: Vector2i) -> Dictionary:
	var st := {"id": game.next_id, "x": p.x, "y": p.y, "kind": kind, "looted": false, "last_use": -99, "seen": game.fog.is_explored(p)}
	game.next_id += 1
	sites.append(st)
	game.world.set_blocked(p, true)
	return st


func site_at(t: Vector2i) -> Dictionary:
	for st in sites:
		if st["x"] == t.x and st["y"] == t.y:
			return st
	return {}


func site_by_id(id: int) -> Dictionary:
	for st in sites:
		if st["id"] == id:
			return st
	return {}


func _ensure_nodes() -> void:
	for st in sites:
		if _site_nodes.has(st["id"]) and is_instance_valid(_site_nodes[st["id"]]):
			continue
		var s := Sprite2D.new()
		s.texture = load("res://assets/sprites/%s.png" % NightData.SITE_TEX[st["kind"]])
		s.centered = false
		s.position = Vector2(st["x"] * Data.TILE, (st["y"] + 1) * Data.TILE)
		s.offset = Vector2(0, -s.texture.get_height())
		game.things_of(0).add_child(s)
		_site_nodes[st["id"]] = s
		_style_site(st)


func _style_site(st: Dictionary) -> void:
	var s: Sprite2D = _site_nodes.get(st["id"])
	if s == null:
		return
	s.visible = st["seen"]
	s.modulate = Color(0.7, 0.66, 0.62) if st["looted"] else Color.WHITE


## Le brouillard se lève sur un lieu : découverte.
func _discover() -> void:
	for st in sites:
		if st["seen"]:
			continue
		var p := Vector2i(st["x"], st["y"])
		if game.fog.is_explored(p):
			st["seen"] = true
			_style_site(st)
			game.log_msg("%s a découvert : %s." % [game._closest_name(p), NightData.SITE_NAMES[st["kind"]]], "confirm")


## Envoyer un villageois visiter un lieu (il y passe deux secondes).
func send_to_site(v: Villager, st: Dictionary) -> bool:
	var sname: String = NightData.SITE_NAMES[st["kind"]]
	if v.z != 0 or v.down:
		game.toast("%s ne peut pas s'y rendre maintenant." % v.vname)
		return false
	v.clear_orders()
	if v.sleeping:
		v._wake()
	if v._go_next_to({"kind": "site", "id": st["id"]}, Vector2i(st["x"], st["y"])):
		v.thought = "Va visiter : %s" % sname
		game.toast("%s part visiter : %s." % [v.vname, sname])
		return true
	game.toast("%s ne trouve pas de chemin jusqu'à : %s." % [v.vname, sname])
	return false


## Un villageois utilise un lieu : renvoie le message affiché.
func use_site(st: Dictionary, v: Villager) -> String:
	var sname: String = NightData.SITE_NAMES[st["kind"]]
	var c: GameClock = game.clock
	match st["kind"]:
		"ruin":
			if st["looted"]:
				return _say("%s : déjà fouillées." % sname)
			var loot := {"gold": randi_range(2, 4)}
			var pick := randi() % 5
			if pick == 0:
				loot["gem"] = 2
			elif pick == 1:
				loot["mana"] = 2
			elif pick == 2:
				loot["resin"] = 3
			for it in loot:
				if game.space_for(it) < loot[it]:
					return _say("%s : pas assez de place au stock pour emporter le butin." % sname)
			st["looted"] = true
			_style_site(st)
			for it in loot:
				game.stock[it] = game.stock.get(it, 0) + loot[it]
			var extra := ""
			if pick == 3:
				var g: String = ["spear", "shortbow"][randi() % 2]
				game.armory[g] = int(game.armory.get(g, 0)) + 1
				game.distribute_gear()
				extra = " et une arme ancienne (%s)" % Data.gear_info(g)["name"].to_lower()
			elif pick == 4:
				var sk: String = Data.SKILL_LIST[randi() % Data.SKILL_LIST.size()]
				v.gain_xp(sk, 150.0)
				extra = " et un vieux grimoire (%s progresse en %s)" % [v.vname, Data.SKILLS[sk].to_lower()]
			return _say("%s fouille les ruines : %s%s." % [v.vname, Data.bag_text(loot), extra], "confirm")
		"shrine":
			var since: int = c.day() - int(st["last_use"])
			if since < NightData.SHRINE_DAYS:
				return _say("%s : sa magie se recharge (encore %d j)." % [sname, NightData.SHRINE_DAYS - since])
			st["last_use"] = c.day()
			for x in game.villagers:
				if not x.down:
					x.health = x.max_health()
			bless_until = c.minutes + NightData.BLESS_MIN
			return _say("%s prie à l'autel : le village est soigné et béni (expérience ×1,5 pendant un jour)." % v.vname, "levelup")
		"stones":
			if not c.full_moon_night():
				return _say("%s : les pierres restent muettes… (une nuit de pleine lune, peut-être)." % sname)
			if c.day() - int(st["last_use"]) <= 1:
				return _say("%s : sa magie est épuisée pour cette lune." % sname)
			if game.space_for("mana") < 3:
				return _say("%s : pas de place au stock pour les cristaux." % sname)
			st["last_use"] = c.day()
			game.stock["mana"] = game.stock.get("mana", 0) + 3
			for x in game.villagers:
				x.energy = 100.0
			return _say("Le cercle de pierres s'illumine : +3 cristaux de mana, le village est revigoré.", "levelup")
	return ""


func _say(msg: String, sfx := "") -> String:
	game.log_msg(msg, sfx)
	return msg


## Toucher la carte : un lieu ou un bâtiment terminé du village ouvre sa fenêtre.
func tap(t: Vector2i) -> bool:
	var st := site_at(t)
	if not st.is_empty():
		game.play_sfx("open")
		UiNight.open_site(game.ui, st)
		return true
	var bid: int = game.world.buildings.get(t, 0)
	var b: Dictionary = game.buildings.get(bid, {})
	if b.is_empty() or not b["built"] or not game.own(b) or Data.BUILDINGS[b["type"]].get("walkable", false):
		return false
	UiNight.open_building(game.ui, b)
	return true


# ================================================================ Étages, meubles, améliorations

## Lancer un étage : il se construit comme un chantier (les villageois apportent les matériaux).
func start_floor(b: Dictionary) -> String:
	var bname: String = Data.BUILDINGS[b["type"]]["name"]
	if not NightData.can_add_floor(b):
		return "%s : pas d'étage possible." % bname
	var cost := NightData.floor_cost(b)
	if not game.can_afford(cost):
		return "Il manque %s pour l'étage." % Data.bag_text(_missing(cost))
	b["upgrading"] = true
	b["delivered"] = {}
	b["floor_progress"] = 0.0
	_refresh(b)
	return "Étage lancé : %s (%s). Les bâtisseurs apportent les matériaux." % [bname, Data.bag_text(cost)]


## Annuler l'étage en cours : les matériaux livrés reviennent au stock.
func cancel_floor(b: Dictionary) -> String:
	if not b.get("upgrading", false):
		return ""
	for it in b["delivered"]:
		game.stock[it] = game.stock.get(it, 0) + int(b["delivered"][it])
	b["delivered"] = {}
	b.erase("upgrading")
	b.erase("floor_progress")
	_refresh(b)
	return "Étage annulé : matériaux rendus."


## Travail sur un étage (appelé par Game.build_work) : vrai quand il est terminé.
func floor_work(b: Dictionary, work: float, v: Villager) -> bool:
	var need := NightData.floor_work(b)
	b["floor_progress"] = float(b.get("floor_progress", 0.0)) + work
	if v:
		v.gain_xp("build", 30.0 * work / need)
	var n: Dictionary = game.bnodes.get(b["id"], {})
	if n.has("bar"):
		n["bar"].value = b["floor_progress"]
	if b["floor_progress"] < need:
		return false
	b.erase("upgrading")
	b.erase("floor_progress")
	b["floors"] = NightData.floors(b) + 1
	b["delivered"] = {}
	if NightData.is_house(b):
		NightData.furniture_of(b)
	_refresh(b)
	game.play_sfx("confirm", Villager.px(Vector2i(b["x"], b["y"])))
	game.log_msg("Étage terminé : %s (%d étages)." % [Data.BUILDINGS[b["type"]]["name"], b["floors"]])
	game.ui.refresh_top()
	return true


## Améliorer sur place (palissade → mur de pierre, cabane → maison en pierre, entrepôt → grand entrepôt).
## force : ignore les conditions de construction (technologie, rang ; utilisé par les tests).
func upgrade(b: Dictionary, force := false) -> String:
	var info := NightData.upgrade_info(b)
	if info.is_empty() or b.has("upgrade_from"):
		return "Pas d'amélioration possible."
	var target: String = info["target"]
	var tname: String = Data.BUILDINGS[target]["name"]
	var why: String = "" if force else game.can_build(target)
	if why != "":
		return "%s : %s" % [tname, why]
	if not game.can_afford(info["cost"]):
		return "Il manque %s." % Data.bag_text(_missing(info["cost"]))
	# Pendant les travaux il ne stocke plus rien : le reste doit tenir ailleurs.
	var bp: Dictionary = Data.BUILDINGS[b["type"]]
	var own_cap := NightData.storage_of(b, 100 if b["starter"] else int(bp.get("storage", 0)))
	if own_cap > 0 and _stock_used() > game.total_capacity() - own_cap:
		return "Vide d'abord un peu le stock : ce bâtiment contient des réserves."
	# Ce que l'ancien bâtiment avait en plus est récupéré (ex. le bois de la palissade).
	for it in bp["cost"]:
		var back: int = int(bp["cost"][it]) - int(info["credit"].get(it, 0))
		if back > 0:
			game.stock[it] = game.stock.get(it, 0) + back
	var from: String = b["type"]
	b["upgrade_from"] = from
	b["type"] = target
	b["built"] = false
	b["delivered"] = info["credit"].duplicate()
	b["progress"] = 0.0
	b["starter"] = false
	b["sleepers"] = []
	b.erase("hp")
	_refresh(b)
	return "Amélioration lancée : %s → %s (reste %s)." % [Data.BUILDINGS[from]["name"], tname, Data.bag_text(info["cost"])]


func place_furniture(b: Dictionary, slot: int, id: String) -> String:
	if not b["built"] or not NightData.is_house(b) or not game.own(b):
		return "Seules les maisons terminées se meublent."
	if not NightData.FURNITURE.has(id):
		return "Meuble inconnu."
	var f := NightData.furniture_of(b)
	if slot < 0 or slot >= f.size():
		return "Emplacement invalide."
	if f[slot] != "":
		return "Emplacement déjà occupé."
	var cost: Dictionary = NightData.FURNITURE[id]["cost"]
	if not game.can_afford(cost):
		return "Il manque %s." % Data.bag_text(_missing(cost))
	for it in cost:
		game.stock[it] -= cost[it]
	f[slot] = id
	game.ui.refresh_top()
	return "Meuble installé : %s." % NightData.FURNITURE[id]["name"]


func remove_furniture(b: Dictionary, slot: int) -> String:
	var f := NightData.furniture_of(b)
	if slot < 0 or slot >= f.size() or f[slot] == "":
		return ""
	var id: String = f[slot]
	var cost: Dictionary = NightData.FURNITURE[id]["cost"]
	if id == "chest" and _stock_used() > game.total_capacity() - NightData.CHEST_STORAGE:
		return "Vide d'abord un peu le stock : ce coffre est plein."
	f[slot] = ""
	for it in cost:
		if game.space_for(it) < cost[it]:
			f[slot] = id
			return "Entrepôts pleins : impossible de reprendre le meuble."
	for it in cost:
		game.stock[it] = game.stock.get(it, 0) + cost[it]
	if id == "bed":
		b["sleepers"] = b["sleepers"].slice(0, NightData.sleep_slots(b))
	game.ui.refresh_top()
	return "Meuble retiré : %s." % NightData.FURNITURE[id]["name"]


func _refresh(b: Dictionary) -> void:
	game._refresh_building(b)


func _missing(cost: Dictionary) -> Dictionary:
	var out := {}
	for it in cost:
		var m: int = int(cost[it]) - int(game.stock.get(it, 0))
		if m > 0:
			out[it] = m
	return out


func _stock_used() -> int:
	var n := 0
	for it in game.stock:
		n += int(game.stock[it])
	return n


## Confort : un lit dans une maison meublée repose plus vite (jusqu'à +50 %).
func _comfort(game_min: float) -> void:
	for v in game.villagers:
		if not v.sleeping:
			continue
		var b: Dictionary = game.bed_of(v)
		if b.is_empty():
			continue
		var c := NightData.comfort_of(b)
		if c > 0.0:
			v.energy = min(100.0, v.energy + game_min * 100.0 / (8.0 * 60.0) * c)
