extends Node2D
## Partie en cours : monde, village (stock, bâtiments, chantiers), villageois, temps, sauvegarde, entrées.

const SAVE_PATH := "user://save.json"
const SAVE_VERSION := 1
const NIGHT_TINT := Color(0.3, 0.34, 0.52)

var world: World
var clock := GameClock.new()
var villagers: Array = []
var buildings := {}  # id -> {id, type, x, y, w, h, built, delivered, progress, starter, sleepers}
var bnodes := {}  # id -> {sprite, bar, light}
var stock := {}
var claimed := {}  # matériaux réservés par des porteurs en route
var reserved := {}  # ressources visées par un villageois
var graves: Array = []
var log_lines: Array = []
var next_id := 1
var speed := 1.0
var seed_value := 0
var spawn := Vector2i()

var ground: TileMapLayer
var things: Node2D
var obj_sprites := {}
var shade: CanvasModulate
var cam: Camera2D
var ui: CanvasLayer
var ghost: Sprite2D

var selection: Array = []
var follow: Villager
var build_mode := ""
var append_orders := false
var autosave_left := 20.0
var last_hour := -1
var test_mode := false
var game_over := false

# Toucher
var touches := {}
var press_pos := Vector2()
var press_time := 0.0
var moved := false
var long_done := false
var pinch_dist := 0.0


# ================================================================ Création et chargement

func new_game(opts: Dictionary) -> void:
	seed_value = int(opts.get("seed", randi() % 1000000))
	var size: Vector2i = opts.get("size", Vector2i(80, 60))
	world = World.new(seed_value, size.x, size.y)
	spawn = world.spawn
	_build_scene()
	stock = {"food": 6, "wood": 10}
	_add_building("campfire", spawn, true)
	_add_building("stock", spawn + Vector2i(2, 0), true, true)
	var hero := _add_villager({"name": opts.get("name", "Aldric"), "gender": opts.get("gender", "m"), "skin": opts.get("skin", Data.SKINS[0]), "hero": true, "occupation": "wait"}, world.nearest_free(spawn + Vector2i(0, 2)))
	hero.skills = {"combat": 60.0}
	var used := [hero.vname]
	for i in 2:
		var g := "f" if randf() < 0.5 else "m"
		var n := _free_name(g, used)
		used.append(n)
		_add_villager({"name": n, "gender": g, "skin": Data.SKINS[(i + 3) % Data.SKINS.size()], "occupation": "free"}, world.nearest_free(spawn + Vector2i(i * 2 - 1, 3)))
	cam.position = Villager.px(spawn)
	log_msg("Votre groupe s'installe ici. Bonne chance, %s !" % hero.vname)
	select_only(hero)
	save_game()


func load_game() -> bool:
	if not FileAccess.file_exists(SAVE_PATH):
		return false
	var d = JSON.parse_string(FileAccess.get_file_as_string(SAVE_PATH))
	if typeof(d) != TYPE_DICTIONARY or int(d.get("version", 0)) != SAVE_VERSION:
		return false
	seed_value = int(d["seed"])
	world = World.new(seed_value, int(d["w"]), int(d["h"]))
	spawn = Vector2i(int(d["spawn"][0]), int(d["spawn"][1]))
	_build_scene()
	clock.minutes = float(d["minutes"])
	stock = {}
	for k in d["stock"]:
		stock[k] = int(d["stock"][k])
	next_id = int(d["next_id"])
	log_lines = d.get("log", [])
	for b in d["buildings"]:
		var bd := _norm_building(b)
		buildings[bd["id"]] = bd
		_occupy(bd)
		_make_building_nodes(bd)
	world.load_objects(d["objects"])
	for c in things.get_children():
		if c is Sprite2D and c.has_meta("obj"):
			c.queue_free()
	obj_sprites.clear()
	for p in world.objects:
		_make_object_sprite(p)
	for g in d.get("graves", []):
		_add_grave(Vector2i(int(g["x"]), int(g["y"])), g["name"], false)
	for vd in d["villagers"]:
		var v := Villager.new()
		v.from_data(vd)
		_attach_villager(v)
	speed = float(d.get("speed", 1.0))
	cam.position = Vector2(float(d["cam"][0]), float(d["cam"][1]))
	var z := float(d["cam"][2])
	cam.zoom = Vector2(z, z)
	for v in villagers:
		if v.sleeping:
			claim_bed(v)
	log_msg("Partie reprise.")
	return true


func _norm_building(b: Dictionary) -> Dictionary:
	var out := b.duplicate(true)
	for k in ["id", "x", "y", "w", "h"]:
		out[k] = int(b[k])
	var dl := {}
	for k in b.get("delivered", {}):
		dl[k] = int(b["delivered"][k])
	out["delivered"] = dl
	out["sleepers"] = []
	return out


func save_game() -> void:
	if test_mode or game_over or world == null:
		return
	var bl := []
	for id in buildings:
		var b: Dictionary = buildings[id].duplicate(true)
		b["sleepers"] = []
		bl.append(b)
	var d := {
		"version": SAVE_VERSION, "seed": seed_value, "w": world.W, "h": world.H, "spawn": [spawn.x, spawn.y],
		"minutes": clock.minutes, "stock": stock, "next_id": next_id, "speed": speed,
		"buildings": bl, "objects": world.objects_data(), "villagers": villagers.map(func(v): return v.to_data()),
		"graves": graves, "log": log_lines.slice(-80), "cam": [cam.position.x, cam.position.y, cam.zoom.x],
	}
	var f := FileAccess.open(SAVE_PATH, FileAccess.WRITE)
	if f:
		f.store_string(JSON.stringify(d))


static func has_save() -> bool:
	return FileAccess.file_exists(SAVE_PATH)


static func delete_save() -> void:
	if FileAccess.file_exists(SAVE_PATH):
		DirAccess.remove_absolute(ProjectSettings.globalize_path(SAVE_PATH))


func _notification(what: int) -> void:
	if what == NOTIFICATION_APPLICATION_PAUSED or what == NOTIFICATION_WM_CLOSE_REQUEST or what == NOTIFICATION_APPLICATION_FOCUS_OUT:
		save_game()


func _free_name(g: String, used: Array) -> String:
	var pool: Array = (Data.NAMES_F if g == "f" else Data.NAMES_M).filter(func(n): return not used.has(n))
	if pool.is_empty():
		return "Voyageur"
	return pool[randi() % pool.size()]


# ================================================================ Scène

func _build_scene() -> void:
	var ts := TileSet.new()
	ts.tile_size = Vector2i(Data.TILE, Data.TILE)
	var src := TileSetAtlasSource.new()
	src.texture = preload("res://assets/sprites/tiles.png")
	src.texture_region_size = Vector2i(Data.TILE, Data.TILE)
	for i in 13:
		src.create_tile(Vector2i(i, 0))
	ts.add_source(src, 0)
	ground = TileMapLayer.new()
	ground.tile_set = ts
	add_child(ground)
	for y in world.H:
		for x in world.W:
			ground.set_cell(Vector2i(x, y), 0, Vector2i(world.tile_index(x, y), 0))
	things = Node2D.new()
	things.y_sort_enabled = true
	add_child(things)
	for p in world.objects:
		_make_object_sprite(p)
	shade = CanvasModulate.new()
	add_child(shade)
	cam = Camera2D.new()
	cam.zoom = Vector2(1.6, 1.6)
	cam.limit_right = world.W * Data.TILE
	cam.limit_bottom = world.H * Data.TILE
	cam.limit_left = 0
	cam.limit_top = 0
	add_child(cam)
	cam.make_current()
	ghost = Sprite2D.new()
	ghost.centered = false
	ghost.modulate = Color(0.6, 1, 0.6, 0.6)
	ghost.visible = false
	ghost.z_index = 10
	add_child(ghost)
	ui = preload("res://scripts/ui.gd").new()
	ui.game = self
	add_child(ui)


func _tree_texture(p: Vector2i) -> String:
	var autumn := clock.season() == 2
	return ("treeA" if autumn else "tree") + ["0", "2", "0", "2", "1"][(p.x * 7 + p.y * 13) % 5]


func _make_object_sprite(p: Vector2i) -> void:
	var o: Dictionary = world.objects[p]
	var s := Sprite2D.new()
	var tex := "rock"
	if o["type"] == "tree":
		tex = _tree_texture(p)
	elif o["type"] == "bush":
		tex = "bush" if o["berries"] else "bush-empty"
	s.texture = load("res://assets/sprites/%s.png" % tex)
	s.centered = false
	s.position = Vector2(p.x * Data.TILE, (p.y + 1) * Data.TILE)
	s.offset = Vector2(0, -s.texture.get_height())
	s.set_meta("obj", true)
	things.add_child(s)
	obj_sprites[p] = s


func _add_villager(d: Dictionary, at: Vector2i) -> Villager:
	var v := Villager.new()
	v.id = next_id
	next_id += 1
	v.vname = d["name"]
	v.gender = d.get("gender", "m")
	v.skin = d.get("skin", Data.SKINS[0])
	v.hero = d.get("hero", false)
	v.occupation = d.get("occupation", "free")
	v.tile = at
	v.timer = randf()
	_attach_villager(v)
	return v


func _attach_villager(v: Villager) -> void:
	v.game = self
	things.add_child(v)
	villagers.append(v)


# ================================================================ Bâtiments

func _add_building(type: String, at: Vector2i, built: bool, starter := false) -> Dictionary:
	var bp: Dictionary = Data.BUILDINGS[type]
	var b := {"id": next_id, "type": type, "x": at.x, "y": at.y, "w": bp["w"], "h": bp["h"], "built": built,
		"delivered": {}, "progress": 0.0, "starter": starter, "sleepers": []}
	next_id += 1
	buildings[b["id"]] = b
	_occupy(b)
	_make_building_nodes(b)
	return b


func cells_of(b: Dictionary) -> Array:
	var out := []
	for dy in b["h"]:
		for dx in b["w"]:
			out.append(Vector2i(b["x"] + dx, b["y"] + dy))
	return out


func _occupy(b: Dictionary) -> void:
	var walk: bool = Data.BUILDINGS[b["type"]].get("walkable", false)
	for c in cells_of(b):
		world.buildings[c] = b["id"]
		if not walk:
			world.set_blocked(c, true)


func _make_building_nodes(b: Dictionary) -> void:
	var bp: Dictionary = Data.BUILDINGS[b["type"]]
	var s := Sprite2D.new()
	s.texture = load("res://assets/sprites/%s.png" % bp["tex"])
	s.centered = false
	s.position = Vector2(b["x"] * Data.TILE, (b["y"] + b["h"]) * Data.TILE)
	s.offset = Vector2(0, -s.texture.get_height())
	things.add_child(s)
	var n := {"sprite": s}
	if not b["built"]:
		s.modulate = Color(1, 1, 1, 0.45)
		var bar := ProgressBar.new()
		bar.show_percentage = false
		bar.size = Vector2(b["w"] * Data.TILE, 5)
		bar.position = Vector2(b["x"] * Data.TILE, (b["y"] + b["h"]) * Data.TILE + 2)
		bar.max_value = bp["work"]
		bar.value = b["progress"]
		bar.z_index = 5
		add_child(bar)
		n["bar"] = bar
	if b["built"] and bp.has("light"):
		var l := PointLight2D.new()
		l.texture = preload("res://assets/sprites/light.png")
		l.texture_scale = bp["light"] * Data.TILE * 2.0 / 256.0
		l.color = Color(1.0, 0.7, 0.35)
		l.energy = 0.0
		l.position = Vector2((b["x"] + 0.5) * Data.TILE, (b["y"] + 0.5) * Data.TILE)
		add_child(l)
		n["light"] = l
	bnodes[b["id"]] = n


func _refresh_building(b: Dictionary) -> void:
	var n: Dictionary = bnodes.get(b["id"], {})
	for k in n:
		n[k].queue_free()
	_make_building_nodes(b)


func site_missing(b: Dictionary) -> Dictionary:
	var out := {}
	var cost: Dictionary = Data.BUILDINGS[b["type"]]["cost"]
	for it in cost:
		var m: int = cost[it] - b["delivered"].get(it, 0)
		if m > 0:
			out[it] = m
	return out


func sites() -> Array:
	return buildings.values().filter(func(b): return not b["built"])


func site_for(v: Villager) -> Dictionary:
	var best := {}
	var bd := INF
	for b in sites():
		# Un chantier n'est utile que si ses matériaux sont livrés ou disponibles.
		var missing := site_missing(b)
		var ok := missing.is_empty()
		for it in missing:
			if stock.get(it, 0) - claimed.get(it, 0) > 0 or v.inv.count(it) > 0:
				ok = true
		if not ok:
			continue
		var d := Vector2(b["x"], b["y"]).distance_to(Vector2(v.tile))
		if d < bd:
			bd = d
			best = b
	return best


func build_work(b: Dictionary, work: float, v: Villager) -> bool:
	var bp: Dictionary = Data.BUILDINGS[b["type"]]
	b["progress"] += work
	v.gain_xp("build", 30.0 * work / bp["work"])
	var n: Dictionary = bnodes.get(b["id"], {})
	if n.has("bar"):
		n["bar"].value = b["progress"]
	if b["progress"] < bp["work"]:
		return false
	b["built"] = true
	_refresh_building(b)
	play_sfx("confirm", Villager.px(Vector2i(b["x"], b["y"])))
	log_msg("%s terminé%s." % [bp["name"], "e" if bp["name"].ends_with("e") and bp["name"] != "Entrepôt" else ""])
	if bp.get("beds", 0) > 0:
		_maybe_newcomer(b)
	ui.refresh_top()
	return true


## En attendant les inconnus à recruter : une maison libre attire un voyageur.
func _maybe_newcomer(b: Dictionary) -> void:
	var beds := 0
	for x in buildings.values():
		if x["built"]:
			beds += Data.BUILDINGS[x["type"]].get("beds", 0)
	if villagers.size() >= beds + 3:
		return
	var used := villagers.map(func(v): return v.vname)
	var g := "f" if randf() < 0.5 else "m"
	var v := _add_villager({"name": _free_name(g, used), "gender": g, "skin": Data.SKINS[randi() % Data.SKINS.size()], "occupation": "free"}, world.nearest_free(Vector2i(b["x"], b["y"] + b["h"])))
	log_msg("%s, une voyageuse, s'installe au village." % v.vname if g == "f" else "%s, un voyageur, s'installe au village." % v.vname, "confirm")


func can_place(type: String, at: Vector2i) -> String:
	var bp: Dictionary = Data.BUILDINGS[type]
	for dy in bp["h"]:
		for dx in bp["w"]:
			var c := at + Vector2i(dx, dy)
			if not world.inside(c):
				return "Hors de la carte."
			var t := world.at(c.x, c.y)
			if t != World.T.GRASS and t != World.T.SAND:
				return "Il faut un sol d'herbe ou de sable."
			if world.objects.has(c):
				return "Il y a une ressource ici."
			if world.buildings.has(c):
				return "Il y a déjà un bâtiment."
			for v in villagers:
				if v.tile == c and not Data.BUILDINGS[type].get("walkable", false):
					return "Un villageois se tient ici."
	return ""


func place_site(type: String, at: Vector2i) -> bool:
	var why := can_place(type, at)
	if why != "":
		play_sfx("error")
		toast(why)
		return false
	var b := _add_building(type, at, false)
	# Plan refusé s'il est inaccessible
	var stand := stand_near(b, spawn)
	if world.path(world.nearest_free(spawn), stand).is_empty() and stand != world.nearest_free(spawn):
		remove_building(b)
		play_sfx("error")
		toast("Endroit inaccessible depuis le camp.")
		return false
	play_sfx("build", Villager.px(at))
	var short := []
	var need := {}
	for s in sites():
		for it in site_missing(s):
			need[it] = need.get(it, 0) + site_missing(s)[it]
	for it in need:
		if stock.get(it, 0) + carried(it) < need[it]:
			short.append(Data.item_name(it))
	toast("Chantier posé : %s." % Data.BUILDINGS[type]["name"] + ("  Il manque : %s." % ", ".join(short) if short else ""))
	return true


func remove_building(b: Dictionary) -> void:
	for c in cells_of(b):
		world.buildings.erase(c)
		world.set_blocked(c, false)
	for it in b["delivered"]:
		stock[it] = stock.get(it, 0) + b["delivered"][it]
	var n: Dictionary = bnodes.get(b["id"], {})
	for k in n:
		n[k].queue_free()
	bnodes.erase(b["id"])
	buildings.erase(b["id"])


## Case d'où l'on travaille sur un bâtiment (la plus proche de « from »).
func stand_near(b: Dictionary, from: Vector2i) -> Vector2i:
	var best := Vector2i(-1, -1)
	var bd := INF
	if Data.BUILDINGS[b["type"]].get("walkable", false):
		return Vector2i(b["x"], b["y"])
	for dy in range(-1, b["h"] + 1):
		for dx in range(-1, b["w"] + 1):
			var c := Vector2i(b["x"] + dx, b["y"] + dy)
			if not world.walkable(c) and c != from:
				continue
			var d := Vector2(c).distance_squared_to(Vector2(from))
			if d < bd:
				bd = d
				best = c
	return best if best.x >= 0 else world.nearest_free(Vector2i(b["x"], b["y"] + b["h"]))


# ================================================================ Stock

func capacity() -> Dictionary:
	var caps := {"general": 0, "wood": 0, "stone": 0, "food": 0, "goods": 0}
	for b in buildings.values():
		if not b["built"]:
			continue
		var bp: Dictionary = Data.BUILDINGS[b["type"]]
		var s: int = 100 if b["starter"] else bp.get("storage", 0)
		caps[bp.get("kind", "general")] += s
	return caps


func used_by_kind() -> Dictionary:
	var u := {"wood": 0, "stone": 0, "food": 0, "goods": 0}
	for it in stock:
		u[Data.store_kind(it)] += stock[it]
	return u


func space_for(item: String) -> int:
	var caps := capacity()
	var used := used_by_kind()
	var general_used := 0
	for k in used:
		general_used += max(0, used[k] - caps[k])
	var k := Data.store_kind(item)
	return max(0, caps[k] - used[k]) + max(0, caps["general"] - general_used)


func total_capacity() -> int:
	var t := 0
	var caps := capacity()
	for k in caps:
		t += caps[k]
	return t


func carried(item: String) -> int:
	var n := 0
	for v in villagers:
		n += v.inv.count(item)
	return n


func take_from_stock(item: String, n: int) -> void:
	stock[item] = max(0, stock.get(item, 0) - n)
	ui.refresh_top()


func food_available() -> bool:
	return stock.get("food", 0) + stock.get("meal", 0) > 0


## Le village veut-il encore de cette ressource ? (On s'arrête à 40 % de la place.)
func wants_more(kind: String) -> bool:
	var item: String = Data.HARVEST[kind]["item"]
	var caps := capacity()
	var k := Data.store_kind(item)
	var room: int = caps[k] + caps["general"]
	var have: int = stock.get(item, 0) + carried(item) + (stock.get("meal", 0) if item == "food" else 0)
	return have < room * 0.4 and space_for(item) > carried(item)


## Ressources à récolter en priorité pour un villageois « Libre ».
func needed_resources() -> Array:
	var out := []
	var need := {}
	for s in sites():
		var m := site_missing(s)
		for it in m:
			need[it] = need.get(it, 0) + m[it]
	if stock.get("food", 0) + stock.get("meal", 0) + carried("food") < 10 + villagers.size() * 3:
		out.append("bush")
	if stock.get("wood", 0) + carried("wood") < max(30, need.get("wood", 0)):
		out.append("tree")
	if stock.get("stone", 0) + carried("stone") < max(15, need.get("stone", 0)):
		out.append("rock")
	return out


func nearest_store(from: Vector2i, _kind: String) -> Dictionary:
	var best := {}
	var bd := INF
	for b in buildings.values():
		if not b["built"]:
			continue
		var bp: Dictionary = Data.BUILDINGS[b["type"]]
		if not (b["starter"] or bp.has("storage")):
			continue
		var d := Vector2(b["x"], b["y"]).distance_squared_to(Vector2(from))
		if d < bd:
			bd = d
			best = b
	return best


func nearest_store_for_bag(from: Vector2i, inv: Inventory) -> Dictionary:
	for it in inv.contents():
		if space_for(it) > 0:
			return nearest_store(from, Data.store_kind(it))
	return {}


func has_room_for_bag(inv: Inventory) -> bool:
	return not nearest_store_for_bag(Vector2i(), inv).is_empty()


func deposit(v: Villager, _store_id: int) -> void:
	var full := false
	for it in v.inv.contents():
		var n: int = min(v.inv.count(it), space_for(it))
		if n > 0:
			v.inv.remove(it, n)
			stock[it] = stock.get(it, 0) + n
		if v.inv.count(it) > 0:
			full = true
	play_sfx("pickup", v.position)
	v.thought = "A déposé sa récolte"
	if full:
		_daily_once("full", "Les entrepôts sont pleins : construisez-en d'autres.")
	ui.refresh_top()


func eat_from_stock(v: Villager) -> void:
	for it in ["meal", "food"]:
		while v.hunger < 85.0 and stock.get(it, 0) > 0:
			stock[it] -= 1
			v.hunger = min(100.0, v.hunger + (45.0 if it == "meal" else 20.0))
	v.thought = "A mangé"
	ui.refresh_top()


func harvested(v: Villager, at: Vector2i, n: int) -> void:
	var o: Dictionary = world.objects[at]
	var info: Dictionary = Data.HARVEST[o["type"]]
	play_sfx(info["sfx"], v.position)
	float_text("+%d" % n, Villager.px(at) + Vector2(0, -20), info["item"])
	reserved.erase(at)
	if o["type"] == "bush":
		o["berries"] = false
		o["regrow_at"] = clock.minutes + 2.0 * 1440.0
		obj_sprites[at].texture = preload("res://assets/sprites/bush-empty.png")
		return
	world.objects.erase(at)
	world.set_blocked(at, false)
	var s: Sprite2D = obj_sprites.get(at)
	obj_sprites.erase(at)
	if s:
		var tw := create_tween()
		tw.tween_property(s, "modulate:a", 0.0, 0.4)
		tw.tween_callback(s.queue_free)


# ================================================================ Lits, feux, lumière

func beds() -> Array:
	return buildings.values().filter(func(b): return b["built"] and Data.BUILDINGS[b["type"]].get("beds", 0) > 0)


func bed_of(v: Villager) -> Dictionary:
	for b in beds():
		if b["sleepers"].has(v.id):
			return b
	return {}


func claim_bed(v: Villager) -> Dictionary:
	var mine := bed_of(v)
	if not mine.is_empty():
		return mine
	for b in beds():
		if b["sleepers"].size() < Data.BUILDINGS[b["type"]]["beds"] * 2:
			b["sleepers"].append(v.id)
			return b
	return {}


func release_bed(v: Villager) -> void:
	for b in beds():
		b["sleepers"].erase(v.id)


func fires() -> Array:
	return buildings.values().filter(func(b): return b["built"] and b["type"] == "campfire")


func camp_center() -> Vector2i:
	var f := fires()
	return Vector2i(f[0]["x"], f[0]["y"]) if not f.is_empty() else spawn


func lit(t: Vector2i) -> bool:
	for f in fires():
		if Vector2(t).distance_to(Vector2(f["x"], f["y"])) <= Data.BUILDINGS["campfire"]["light"]:
			return true
	return false


const FIRE_SPOTS := [Vector2i(-1, 1), Vector2i(1, 1), Vector2i(-2, 0), Vector2i(0, 2), Vector2i(-1, -1), Vector2i(1, -1), Vector2i(-2, 2), Vector2i(2, 2), Vector2i(0, -2), Vector2i(-3, 1), Vector2i(3, 1), Vector2i(-2, -2)]


func fire_spot(v: Villager) -> Vector2i:
	var i := villagers.find(v)
	var c := camp_center()
	return world.nearest_free(c + FIRE_SPOTS[i % FIRE_SPOTS.size()] * (1 + i / FIRE_SPOTS.size()))


# ================================================================ Mort

func kill(v: Villager, why: String) -> void:
	log_msg("%s est mort %s." % [v.vname, why] if v.gender == "m" else "%s est morte %s." % [v.vname, why], "hurt")
	release_bed(v)
	for k in reserved.keys():
		if reserved[k] == v:
			reserved.erase(k)
	_add_grave(v.tile, v.vname, true)
	selection.erase(v)
	villagers.erase(v)
	v.queue_free()
	ui.refresh_team()
	if villagers.is_empty():
		game_over = true
		delete_save()
		ui.show_game_over()


func _add_grave(at: Vector2i, n: String, record: bool) -> void:
	var s := Sprite2D.new()
	s.texture = preload("res://assets/sprites/tomb.png")
	s.centered = false
	s.position = Vector2(at.x * Data.TILE, (at.y + 1) * Data.TILE)
	s.offset = Vector2(0, -32)
	s.set_meta("grave", n)
	things.add_child(s)
	if record:
		graves.append({"x": at.x, "y": at.y, "name": n, "day": clock.day() + 1})


# ================================================================ Boucle

func _process(delta: float) -> void:
	if world == null or game_over:
		return
	var dt := delta * speed
	var game_min := dt * Data.GAME_MIN_PER_SEC
	var night_before := clock.is_night()
	var season_before := clock.season()
	clock.advance(dt)
	for v in villagers.duplicate():
		if is_instance_valid(v):
			v.step(dt, game_min)
	if night_before != clock.is_night():
		log_msg("La nuit tombe." if clock.is_night() else "Le jour se lève.")
	if season_before != clock.season():
		_new_season()
	var h := int(clock.minutes / 60.0)
	if h != last_hour:
		if last_hour >= 0:
			_hourly()
		last_hour = h
	_update_light()
	Audio.update_music(clock.is_night())
	_update_long_press()
	if is_instance_valid(follow):
		cam.position = cam.position.lerp(follow.position, 0.15)
	_clamp_cam()
	autosave_left -= delta
	if autosave_left <= 0.0:
		autosave_left = 20.0
		save_game()
	if Engine.get_process_frames() % 10 == 0:
		ui.refresh_top()
		ui.refresh_card()


func _hourly() -> void:
	# Baies qui repoussent (pas en hiver)
	if not clock.winter():
		for p in world.objects:
			var o: Dictionary = world.objects[p]
			if o["type"] == "bush" and not o["berries"] and o["regrow_at"] <= clock.minutes:
				o["berries"] = true
				if obj_sprites.has(p):
					obj_sprites[p].texture = preload("res://assets/sprites/bush.png")
	# Champs : +1 nourriture par heure
	if not clock.winter():
		for b in buildings.values():
			if b["built"] and b["type"] == "field" and space_for("food") > 0:
				stock["food"] = stock.get("food", 0) + 1
	if int(clock.hour()) == 6:
		_daily_flags.clear()


func _new_season() -> void:
	log_msg("Une nouvelle saison commence : %s." % Data.SEASONS[clock.season()])
	for p in obj_sprites:
		if world.objects.has(p) and world.objects[p]["type"] == "tree":
			obj_sprites[p].texture = load("res://assets/sprites/%s.png" % _tree_texture(p))
	if clock.winter():
		log_msg("L'hiver : les baies et les champs ne donnent plus rien.")


func _update_light() -> void:
	var dk := clock.darkness()
	shade.color = Color.WHITE.lerp(NIGHT_TINT, dk)
	if dk > 0.0 and dk < 1.0:
		shade.color = shade.color.lerp(Color(1, 0.75, 0.55), 0.35 * (1.0 - abs(dk - 0.5) * 2.0))
	for id in bnodes:
		var n: Dictionary = bnodes[id]
		if n.has("light"):
			n["light"].energy = dk * 0.9 + 0.04 * sin(clock.minutes * 3.0)


# ================================================================ Messages

var _daily_flags := {}


func _daily_once(key: String, msg: String) -> void:
	if _daily_flags.has(key):
		return
	_daily_flags[key] = true
	log_msg(msg, "error")


func log_msg(msg: String, sfx := "") -> void:
	log_lines.append({"t": "J%d %s" % [clock.day() + 1, clock.label().split("  ")[1]], "m": msg})
	if log_lines.size() > 200:
		log_lines = log_lines.slice(-150)
	toast(msg)
	if sfx != "":
		play_sfx(sfx)


func toast(msg: String) -> void:
	if ui:
		ui.toast(msg)


func play_sfx(id: String, at = null) -> void:
	if test_mode:
		return
	Audio.play(id, at, self)


func float_text(t: String, at: Vector2, item: String) -> void:
	var l := Label.new()
	l.text = t
	l.add_theme_font_size_override("font_size", 10)
	l.add_theme_color_override("font_color", {"wood": Color(0.95, 0.8, 0.5), "stone": Color(0.85, 0.85, 0.9), "food": Color(0.6, 1, 0.5)}.get(item, Color.WHITE))
	l.add_theme_color_override("font_outline_color", Color.BLACK)
	l.add_theme_constant_override("outline_size", 3)
	l.position = at - Vector2(8, 0)
	l.z_index = 20
	l.texture_filter = CanvasItem.TEXTURE_FILTER_LINEAR
	add_child(l)
	var tw := create_tween()
	tw.set_parallel()
	tw.tween_property(l, "position:y", at.y - 18, 0.8)
	tw.tween_property(l, "modulate:a", 0.0, 0.8)
	tw.chain().tween_callback(l.queue_free)


# ================================================================ Sélection et ordres

func select_only(v: Villager) -> void:
	for x in selection:
		if is_instance_valid(x):
			x.set_selected(false)
	selection = [v] if v else []
	if v:
		v.set_selected(true)
	follow = null
	ui.refresh_team()
	ui.refresh_card()


func toggle_select(v: Villager) -> void:
	if selection.has(v):
		selection.erase(v)
		v.set_selected(false)
	else:
		selection.append(v)
		v.set_selected(true)
	ui.refresh_team()
	ui.refresh_card()


func select_all() -> void:
	selection = villagers.duplicate()
	for v in villagers:
		v.set_selected(true)
	ui.refresh_team()
	ui.refresh_card()


func focus_on(v: Villager) -> void:
	cam.position = v.position
	follow = v


## Ordre de récolte de groupe : chacun prend la ressource du même type la plus proche de la précédente.
func order_harvest(targets: Array) -> void:
	if selection.is_empty() or targets.is_empty():
		return
	var pool := targets.duplicate()
	var i := 0
	while not pool.is_empty():
		var v: Villager = selection[i % selection.size()]
		var ref: Vector2i = v.queue.back()["at"] if not v.queue.is_empty() and append_orders else v.tile
		pool.sort_custom(func(a, b): return Vector2(a).distance_squared_to(Vector2(ref)) < Vector2(b).distance_squared_to(Vector2(ref)))
		var t: Vector2i = pool.pop_front()
		v.order({"kind": "harvest", "at": t}, append_orders or i >= selection.size())
		i += 1
	play_sfx("click")


func order_move(t: Vector2i) -> void:
	var offsets := [Vector2i(0, 0), Vector2i(1, 0), Vector2i(-1, 0), Vector2i(0, 1), Vector2i(1, 1), Vector2i(-1, 1), Vector2i(0, -1), Vector2i(2, 0), Vector2i(-2, 0)]
	for i in selection.size():
		selection[i].order({"kind": "move", "at": t + offsets[i % offsets.size()]}, append_orders)
	play_sfx("click")


func order_build(b: Dictionary) -> void:
	for v in selection:
		v.order({"kind": "build", "at": Vector2i(b["x"], b["y"]), "id": b["id"]}, append_orders)
	play_sfx("click")
	toast("Ordre : construire %s." % Data.BUILDINGS[b["type"]]["name"].to_lower())


# ================================================================ Construction (mode plan)

func start_build(type: String) -> void:
	build_mode = type
	ghost.texture = load("res://assets/sprites/%s.png" % Data.BUILDINGS[type]["tex"])
	ghost.offset = Vector2(0, -ghost.texture.get_height())
	ghost.visible = false
	ui.show_build_hint(Data.BUILDINGS[type]["name"])


func cancel_build() -> void:
	build_mode = ""
	ghost.visible = false
	ui.hide_build_hint()


# ================================================================ Entrées tactiles

func screen_to_world(p: Vector2) -> Vector2:
	return get_viewport().get_canvas_transform().affine_inverse() * p


func _unhandled_input(e: InputEvent) -> void:
	if ui == null or ui.is_modal_open() or game_over:
		return
	if e is InputEventScreenTouch:
		if e.pressed:
			touches[e.index] = e.position
			if touches.size() == 1:
				press_pos = e.position
				press_time = Time.get_ticks_msec() / 1000.0
				moved = false
				long_done = false
			elif touches.size() == 2:
				pinch_dist = _pinch_distance()
				moved = true
		else:
			var was_single := touches.size() == 1
			touches.erase(e.index)
			if was_single and not moved and not long_done:
				_tap(e.position)
			if touches.size() == 1:
				press_pos = touches.values()[0]
	elif e is InputEventScreenDrag:
		if not touches.has(e.index):
			return
		touches[e.index] = e.position
		if touches.size() == 1:
			if not moved and e.position.distance_to(press_pos) > 12.0:
				moved = true
				follow = null
			if moved:
				cam.position -= e.relative / cam.zoom
		elif touches.size() >= 2:
			var d := _pinch_distance()
			if pinch_dist > 0.0 and d > 0.0:
				_zoom_at(d / pinch_dist, _pinch_mid())
			pinch_dist = d
	elif e is InputEventMouseButton and e.pressed:
		if e.button_index == MOUSE_BUTTON_WHEEL_UP:
			_zoom_at(1.1, e.position)
		elif e.button_index == MOUSE_BUTTON_WHEEL_DOWN:
			_zoom_at(1.0 / 1.1, e.position)
	elif e is InputEventMagnifyGesture:
		_zoom_at(e.factor, e.position)


func _pinch_distance() -> float:
	var v := touches.values()
	return v[0].distance_to(v[1]) if v.size() >= 2 else 0.0


func _pinch_mid() -> Vector2:
	var v := touches.values()
	return (v[0] + v[1]) / 2.0


func _zoom_at(f: float, screen_pos: Vector2) -> void:
	var before := screen_to_world(screen_pos)
	var z: float = clamp(cam.zoom.x * f, 0.6, 4.0)
	cam.zoom = Vector2(z, z)
	_clamp_cam()
	cam.force_update_scroll()
	cam.position += before - screen_to_world(screen_pos)


func _clamp_cam() -> void:
	var view := get_viewport_rect().size / cam.zoom
	var w := world.W * Data.TILE
	var h := world.H * Data.TILE
	cam.position.x = clamp(cam.position.x, min(view.x / 2, w / 2.0), max(w - view.x / 2, w / 2.0))
	cam.position.y = clamp(cam.position.y, min(view.y / 2, h / 2.0), max(h - view.y / 2, h / 2.0))


func _update_long_press() -> void:
	if touches.size() == 1 and not moved and not long_done and Time.get_ticks_msec() / 1000.0 - press_time > 0.55:
		long_done = true
		_long_press(press_pos)


func villager_at(wp: Vector2) -> Villager:
	var best: Villager = null
	var bd := 22.0
	for v in villagers:
		var d: float = v.position.distance_to(wp + Vector2(0, 4))
		if d < bd:
			bd = d
			best = v
	return best


func _tile_of(wp: Vector2) -> Vector2i:
	return Vector2i(floor(wp.x / Data.TILE), floor(wp.y / Data.TILE))


func _tap(sp: Vector2) -> void:
	var wp := screen_to_world(sp)
	var t := _tile_of(wp)
	if build_mode != "":
		var type := build_mode
		if place_site(type, t):
			if not ui.build_repeat:
				cancel_build()
		return
	var v := villager_at(wp)
	if v:
		select_only(v)
		play_sfx("click")
		return
	if selection.is_empty():
		return
	var o = world.objects.get(t)
	if World.harvestable(o):
		order_harvest([t])
		toast("Ordre : %s." % Data.HARVEST[o["type"]]["verb"].to_lower())
		return
	var bid: int = world.buildings.get(t, 0)
	if bid and not buildings[bid]["built"]:
		order_build(buildings[bid])
		return
	if world.walkable(t):
		order_move(t)
		return
	select_only(null)


func _long_press(sp: Vector2) -> void:
	var wp := screen_to_world(sp)
	var t := _tile_of(wp)
	var o = world.objects.get(t)
	# Avec une sélection : ramassage par zone (toutes les ressources du même type autour).
	if not selection.is_empty() and World.harvestable(o):
		var targets := []
		for dy in range(-3, 4):
			for dx in range(-3, 4):
				var c := t + Vector2i(dx, dy)
				var oc = world.objects.get(c)
				if World.harvestable(oc) and oc["type"] == o["type"] and not reserved.has(c):
					targets.append(c)
		order_harvest(targets)
		toast("Ramassage de zone : %d %s." % [targets.size(), Data.HARVEST[o["type"]]["name"].to_lower() + ("s" if targets.size() > 1 else "")])
		return
	ui.info_at(t, villager_at(wp))
