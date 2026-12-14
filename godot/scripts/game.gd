extends Node2D
## Partie en cours : monde, village (stock, bâtiments, chantiers), villageois, temps, sauvegarde, entrées.

const SAVE_PATH := "user://save.json"
const SAVE_VERSION := 1
const NIGHT_TINT := Color(0.3, 0.34, 0.52)

var world: World
var under: World  # sous-sol
var fog: Fog
var clock := GameClock.new()
var villagers: Array = []
var buildings := {}  # id -> {id, type, x, y, w, h, built, delivered, progress, starter, sleepers}
var bnodes := {}  # id -> {sprite, bar, light}
var stock := {}
var claimed := {}  # matériaux réservés par des porteurs en route
var reserved := {}  # ressources visées par un villageois
var graves: Array = []
var beasts: Array = []
var dens: Array = []  # {id, x, y, level, defended}
var den_nodes := {}
var armory := {}  # équipement rangé : id -> nombre
var wolf_timer := 0.0
var deer_timer := 0.0
var den_quiet_until := 0
var log_lines: Array = []
var next_id := 1
var speed := 1.0
var seed_value := 0
var spawn := Vector2i()
var dug: Array = []  # cases de roche creusées : [x, y, hauteur, couche]
var spider_timer := 20.0
var fog_left := 0.0
var view_z := 0  # couche regardée : 0 surface, 1 sous-sol
# Société
var npcs: Array = []  # inconnus : voyageurs, habitants des hameaux, pillards
var hamlets: Array = []  # {id, name, x, y, pop, wealth, built, tier, rel, memory, people, city, market, trade}
var coins := 50
var next_stranger_day := 1
var next_raid_day := 5
var raid_hour := 12
var raid_size := 0
var last_day := -1
var visitor_day := -1
var tower_cd := 0.0
# Étape 5 : un module par grand chantier (voir progress.gd, craft.gd, night.gd)
var progress := Progress.new()  # rangs, recherches, métiers, classes, talents
var crafting := Craft.new()  # forge, outils, équipement, bijoux, potions, cuisine
var night := Night.new()  # lune, créatures de la nuit, sites, étages et meubles

var ground: TileMapLayer
var things: Node2D  # objets, bâtiments et personnages de la surface (triés en profondeur)
var obj_sprites := {}  # surface
var roots: Array = []  # une racine par couche (sol, relief, choses)
var grounds: Array = []
var reliefs: Array = []
var things_layers: Array = []
var layer_sprites: Array = []
var entrance_nodes: Array = []
var fog_sprite: Sprite2D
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

func modules() -> Array:
	for m in [progress, crafting, night]:
		m.game = self
	return [progress, crafting, night]


## Somme des bonus des modules pour un villageois (voir Progress.mods).
func mods_of(v: Villager) -> Dictionary:
	var out := {}
	for m in modules():
		var d: Dictionary = m.mods(v)
		for k in d:
			out[k] = out.get(k, 0.0) + float(d[k])
	return out


func new_game(opts: Dictionary) -> void:
	seed_value = int(opts.get("seed", randi() % 1000000))
	var size: Vector2i = opts.get("size", Vector2i(80, 60))
	_make_worlds(size)
	spawn = world.spawn
	_build_scene()
	fog.reveal(spawn, 10, false)  # on ne connaît que les environs du camp
	stock = {"food": 6, "wood": 10}
	_add_building("campfire", spawn, true)
	_add_building("stock", spawn + Vector2i(2, 0), true, true)
	var hero := _add_villager({"name": opts.get("name", "Aldric"), "gender": opts.get("gender", "m"), "skin": opts.get("skin", Data.SKINS[0]), "hero": true, "occupation": "wait"}, world.nearest_free(spawn + Vector2i(0, 2)))
	hero.skills = {"combat": 60.0}
	hero.people = opts.get("people", "human")
	hero.health = hero.max_health()
	for i in (2 if world.W * world.H > 6000 else 1):
		_found_hamlet(true)
	armory["club"] = 1
	distribute_gear()
	var used := [hero.vname]
	for i in 2:
		var g := "f" if randf() < 0.5 else "m"
		var n := _free_name(g, used)
		used.append(n)
		_add_villager({"name": n, "gender": g, "skin": Data.SKINS[(i + 3) % Data.SKINS.size()], "occupation": "free"}, world.nearest_free(spawn + Vector2i(i * 2 - 1, 3)))
	cam.position = Villager.px(spawn)
	log_msg("Votre groupe s'installe ici. Bonne chance, %s !" % hero.vname)
	select_only(hero)
	for m in modules():
		m.new_game(opts)
	save_game()


func load_game() -> bool:
	if not FileAccess.file_exists(SAVE_PATH):
		return false
	var d = JSON.parse_string(FileAccess.get_file_as_string(SAVE_PATH))
	if typeof(d) != TYPE_DICTIONARY or int(d.get("version", 0)) != SAVE_VERSION:
		return false
	seed_value = int(d["seed"])
	_make_worlds(Vector2i(int(d["w"]), int(d["h"])))
	spawn = Vector2i(int(d["spawn"][0]), int(d["spawn"][1]))
	dug = d.get("dug", [])
	for e in dug:
		layer(int(e[3])).dig(Vector2i(int(e[0]), int(e[1])), int(e[2]))
	if d.has("explored"):
		fog.load(d["explored"])
	else:
		fog.reveal(spawn, 30, false)  # anciennes parties : presque tout est connu
	for b in d["buildings"]:
		if b["type"] == "mine" and b["built"]:
			under.carve(Vector2i(int(b["x"]), int(b["y"])), 1)
		if b["type"] == "stairs" and b["built"]:
			world.set_ramp(Vector2i(int(b["x"]), int(b["y"])))
	if d.has("under_objects"):
		under.load_objects(d["under_objects"])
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
		_add_grave(Vector2i(int(g["x"]), int(g["y"])), g["name"], false, int(g.get("z", 0)))
		graves.append(g)
	for vd in d["villagers"]:
		var v := Villager.new()
		v.from_data(vd)
		_attach_villager(v)
	for nd in d.get("npcs", []):
		var n := Villager.new()
		n.from_data(nd)
		_attach_npc(n)
	for hd in d.get("hamlets", []):
		hamlets.append(_hamlet_load(hd))
	coins = int(d.get("coins", 50))
	for m in modules():
		m.from_data(d.get(m.get_script().get_global_name().to_lower(), {}))
	next_stranger_day = int(d.get("next_stranger", 1))
	next_raid_day = int(d.get("next_raid", 5))
	raid_hour = int(d.get("raid_hour", 12))
	raid_size = int(d.get("raid_size", 0))
	last_day = int(d.get("last_day", -1))
	visitor_day = int(d.get("visitor_day", -1))
	speed = float(d.get("speed", 1.0))
	armory = {}
	for k in d.get("armory", {}):
		armory[k] = int(d["armory"][k])
	den_quiet_until = int(d.get("den_quiet", 0))
	for dd in d.get("dens", []):
		_add_den(Vector2i(int(dd["x"]), int(dd["y"])), int(dd["level"]), int(dd["id"]))
	cam.position = Vector2(float(d["cam"][0]), float(d["cam"][1]))
	var z := float(d["cam"][2])
	cam.zoom = Vector2(z, z)
	set_view(int(d.get("view", 0)))
	_update_fog()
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
		"graves": graves, "armory": armory, "den_quiet": den_quiet_until,
		"under_objects": under.objects_data(), "dug": dug, "explored": fog.serialize(), "view": view_z,
		"npcs": npcs.map(func(n): return n.to_data()), "hamlets": hamlets.map(func(h): return _hamlet_save(h)), "coins": coins,
		"progress": progress.to_data(), "craft": crafting.to_data(), "night": night.to_data(),
		"next_stranger": next_stranger_day, "next_raid": next_raid_day, "raid_hour": raid_hour, "raid_size": raid_size, "last_day": last_day, "visitor_day": visitor_day,
		"dens": dens.map(func(x): return {"id": x["id"], "x": x["x"], "y": x["y"], "level": x["level"]}), "log": log_lines.slice(-80), "cam": [cam.position.x, cam.position.y, cam.zoom.x],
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

## Surface et sous-sol : même taille, même graine. Les grottes ouvrent une salle sous terre.
func _make_worlds(size: Vector2i) -> void:
	world = World.new(seed_value, size.x, size.y)
	under = World.new(seed_value, size.x, size.y, true)
	fog = Fog.new(size.x, size.y)
	world.fog = fog
	for c in world.caves:
		under.carve(c, 2)


func layer(z: int) -> World:
	return under if z == 1 else world


func things_of(z: int) -> Node2D:
	return things_layers[z]


func _build_scene() -> void:
	var ts := TileSet.new()
	ts.tile_size = Vector2i(Data.TILE, Data.TILE)
	var src := TileSetAtlasSource.new()
	src.texture = preload("res://assets/sprites/tiles.png")
	src.texture_region_size = Vector2i(Data.TILE, Data.TILE)
	for i in 13:
		src.create_tile(Vector2i(i, 0))
	ts.add_source(src, 0)
	for z in 2:
		var w := layer(z)
		var root := Node2D.new()
		root.name = "Surface" if z == 0 else "SousSol"
		add_child(root)
		roots.append(root)
		var g := TileMapLayer.new()
		g.tile_set = ts
		root.add_child(g)
		grounds.append(g)
		for y in w.H:
			for x in w.W:
				g.set_cell(Vector2i(x, y), 0, Vector2i(w.tile_index(x, y), 0))
		var rel := Node2D.new()
		rel.set_script(preload("res://scripts/relief.gd"))
		rel.world = w
		root.add_child(rel)
		reliefs.append(rel)
		var th := Node2D.new()
		th.y_sort_enabled = true
		root.add_child(th)
		things_layers.append(th)
		layer_sprites.append({})
		entrance_nodes.append({})
	ground = grounds[0]
	things = things_layers[0]
	obj_sprites = layer_sprites[0]
	roots[1].visible = false
	for z in 2:
		for p in layer(z).objects:
			_make_object_sprite(p, z)
	_refresh_entrances()
	fog_sprite = Sprite2D.new()
	fog_sprite.centered = false
	fog_sprite.scale = Vector2(Data.TILE, Data.TILE)
	fog_sprite.texture_filter = CanvasItem.TEXTURE_FILTER_LINEAR
	fog_sprite.texture = fog.make_texture()
	fog_sprite.z_index = 30
	add_child(fog_sprite)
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


func _make_object_sprite(p: Vector2i, z := 0) -> void:
	var o: Dictionary = layer(z).objects[p]
	var s := Sprite2D.new()
	var tex := "rock"
	if o["type"] == "tree":
		tex = _tree_texture(p)
	elif o["type"] == "bush":
		tex = "bush" if o["berries"] else "bush-empty"
	elif o["type"] == "iron" or o["type"] == "gold":
		tex = "ore-" + o["type"]
	s.texture = load("res://assets/sprites/%s.png" % tex)
	s.centered = false
	s.position = Vector2(p.x * Data.TILE, (p.y + 1) * Data.TILE)
	s.offset = Vector2(0, -s.texture.get_height())
	s.set_meta("obj", true)
	things_of(z).add_child(s)
	layer_sprites[z][p] = s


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
	things_of(v.z).add_child(v)
	villagers.append(v)


## Un villageois franchit une entrée (mine ou grotte) : il change de couche.
func change_layer(v: Villager, z: int) -> void:
	v.z = z
	v.get_parent().remove_child(v)
	things_of(z).add_child(v)
	if follow == v or (selection.size() == 1 and selection[0] == v):
		set_view(z)


## Montrer la surface ou le sous-sol.
func set_view(z: int) -> void:
	view_z = z
	roots[0].visible = z == 0
	roots[1].visible = z == 1
	fog_sprite.visible = z == 0
	ghost.visible = false
	_update_light()
	ui.refresh_view()


## Passages entre surface et sous-sol : grottes naturelles et entrées de mine terminées.
func entrances() -> Array:
	var out: Array = world.caves.duplicate()
	for b in buildings.values():
		if b["type"] == "mine" and b["built"]:
			out.append(Vector2i(b["x"], b["y"]))
	return out


## Grottes (surface) et échelles (sous-sol) aux entrées.
func _refresh_entrances() -> void:
	for z in 2:
		for k in entrance_nodes[z]:
			entrance_nodes[z][k].queue_free()
		entrance_nodes[z].clear()
	for c in world.caves:
		entrance_nodes[0][c] = _deco("cave", c, 0)
	for e in entrances():
		entrance_nodes[1][e] = _deco("ladder", e, 1)


func _deco(tex: String, at: Vector2i, z: int) -> Sprite2D:
	var s := Sprite2D.new()
	s.texture = load("res://assets/sprites/%s.png" % tex)
	s.centered = false
	s.position = Vector2(at.x * Data.TILE, (at.y + 1) * Data.TILE)
	s.offset = Vector2(0, -s.texture.get_height())
	s.z_index = -1  # au sol : les personnages passent devant
	things_of(z).add_child(s)
	return s


## Une case de terrain a changé (creusée, salle de mine) : on redessine.
func refresh_terrain(z: int, cells := []) -> void:
	var w := layer(z)
	if cells.is_empty():
		for y in w.H:
			for x in w.W:
				grounds[z].set_cell(Vector2i(x, y), 0, Vector2i(w.tile_index(x, y), 0))
	else:
		for c in cells:
			grounds[z].set_cell(c, 0, Vector2i(w.tile_index(c.x, c.y), 0))
	for p in layer_sprites[z].keys():
		if not w.objects.has(p):
			layer_sprites[z][p].queue_free()
			layer_sprites[z].erase(p)
	reliefs[z].queue_redraw()


## Creuser une case de roche (montagne en surface, paroi au sous-sol).
func dig(p: Vector2i, h: int, z: int) -> bool:
	if not layer(z).dig(p, h):
		return false
	dug.append([p.x, p.y, h, z])
	refresh_terrain(z, [p])
	return true


# ================================================================ Bâtiments

func _add_building(type: String, at: Vector2i, built: bool, starter := false, owner := 0) -> Dictionary:
	var bp: Dictionary = Data.BUILDINGS[type]
	var b := {"id": next_id, "type": type, "x": at.x, "y": at.y, "w": bp["w"], "h": bp["h"], "built": built,
		"delivered": {}, "progress": 0.0, "starter": starter, "sleepers": [], "owner": owner}
	if built and bp.has("hp"):
		b["hp"] = float(bp["hp"])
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
	s.texture = load("res://assets/sprites/%s.png" % NightData.building_tex(b))
	s.centered = false
	s.position = Vector2(b["x"] * Data.TILE, (b["y"] + b["h"]) * Data.TILE)
	s.offset = Vector2(0, -s.texture.get_height())
	things.add_child(s)
	var n := {"sprite": s}
	var floor_site: bool = b.get("upgrading", false)  # étage en construction (night.gd)
	if not b["built"] or floor_site:
		if not floor_site:
			s.modulate = Color(1, 1, 1, 0.45)
		var bar := ProgressBar.new()
		bar.show_percentage = false
		bar.size = Vector2(b["w"] * Data.TILE, 5)
		bar.position = Vector2(b["x"] * Data.TILE, (b["y"] + b["h"]) * Data.TILE + 2)
		bar.max_value = NightData.floor_work(b) if floor_site else bp["work"]
		bar.value = b.get("floor_progress", 0.0) if floor_site else b["progress"]
		bar.z_index = 5
		roots[0].add_child(bar)
		n["bar"] = bar
	if b["built"] and bp.has("light"):
		var l := PointLight2D.new()
		l.texture = preload("res://assets/sprites/light.png")
		l.texture_scale = bp["light"] * Data.TILE * 2.0 / 256.0
		l.color = Color(1.0, 0.7, 0.35)
		l.energy = 0.0
		l.position = Vector2((b["x"] + 0.5) * Data.TILE, (b["y"] + 0.5) * Data.TILE)
		roots[0].add_child(l)
		n["light"] = l
	bnodes[b["id"]] = n


func _refresh_building(b: Dictionary) -> void:
	var n: Dictionary = bnodes.get(b["id"], {})
	for k in n:
		n[k].queue_free()
	_make_building_nodes(b)


func site_missing(b: Dictionary) -> Dictionary:
	var out := {}
	var cost: Dictionary = NightData.floor_cost(b) if b.get("upgrading", false) else Data.BUILDINGS[b["type"]]["cost"]
	for it in cost:
		var m: int = cost[it] - b["delivered"].get(it, 0)
		if m > 0:
			out[it] = m
	return out


func sites() -> Array:
	return buildings.values().filter(func(b): return (not b["built"] or b.get("upgrading", false)) and own(b))


## Chantier terminé (un étage en construction compte comme un chantier, voir night.gd).
func site_done(b: Dictionary) -> bool:
	return b["built"] and not b.get("upgrading", false)


## Bâtiment du village (et non d'un hameau).
static func own(b: Dictionary) -> bool:
	return int(b.get("owner", 0)) == 0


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
	if b.get("upgrading", false):
		return night.floor_work(b, work, v)
	var bp: Dictionary = Data.BUILDINGS[b["type"]]
	b["progress"] += work
	v.gain_xp("build", 30.0 * work / bp["work"])
	var n: Dictionary = bnodes.get(b["id"], {})
	if n.has("bar"):
		n["bar"].value = b["progress"]
	if b["progress"] < bp["work"]:
		return false
	b["built"] = true
	if bp.has("hp"):
		b["hp"] = float(bp["hp"])
	_refresh_building(b)
	play_sfx("confirm", Villager.px(Vector2i(b["x"], b["y"])))
	log_msg("%s terminé%s." % [bp["name"], "e" if bp["name"].ends_with("e") and bp["name"] != "Entrepôt" else ""])
	if b["type"] == "mine":
		under.carve(Vector2i(b["x"], b["y"]), 1)
		refresh_terrain(1)
		_refresh_entrances()
		log_msg("La mine est ouverte : le sous-sol (fer, or… et araignées) est accessible.")
		ui.refresh_view()
	if b["type"] == "stairs":
		world.set_ramp(Vector2i(b["x"], b["y"]))
		reliefs[0].queue_redraw()
	for m in modules():
		m.on_built(b)
	ui.refresh_top()
	return true


## Conditions des modules (technologie, rang, atelier…) : "" si on peut poser ce plan.
func can_build(type: String) -> String:
	for m in modules():
		var why: String = m.can_build(type)
		if why != "":
			return why
	return ""


func can_place(type: String, at: Vector2i) -> String:
	var bp: Dictionary = Data.BUILDINGS[type]
	if view_z != 0:
		return "On ne construit qu'à la surface."
	var cond := can_build(type)
	if cond != "":
		return cond
	for dy in bp["h"]:
		for dx in bp["w"]:
			var c := at + Vector2i(dx, dy)
			if not world.inside(c):
				return "Hors de la carte."
			if not fog.is_explored(c):
				return "Endroit inexploré."
			var t := world.at(c.x, c.y)
			if t != World.T.GRASS and t != World.T.SAND and not (t == World.T.ROCKY and type in ["mine", "stairs", "campfire", "stock"]):
				return "Il faut un sol d'herbe ou de sable."
			if world.height_at(c) != world.height_at(at):
				return "Le sol doit être plat (pas à cheval sur une falaise)."
			if world.is_cave(c) or (world.is_ramp(c) and type != "stairs"):
				return "Ne bouche pas une rampe ou une grotte."
			if world.objects.has(c):
				return "Il y a une ressource ici."
			if world.buildings.has(c):
				return "Il y a déjà un bâtiment."
			if not night.site_at(c).is_empty():
				return "Il y a un lieu ancien ici."
			for v in villagers:
				if v.z == 0 and v.tile == c and not Data.BUILDINGS[type].get("walkable", false):
					return "Un villageois se tient ici."
	if type == "stairs":
		var edge := false
		for d in World.DIRS4:
			var n: Vector2i = at + d
			if world.walkable(n) and world.height_at(n) != world.height_at(at):
				edge = true
		if not edge:
			return "L'escalier se pose au bord d'une falaise (plaine contre plateau)."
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
		if not b["built"] or not own(b):
			continue
		var bp: Dictionary = Data.BUILDINGS[b["type"]]
		var s: int = NightData.storage_of(b, 100 if b["starter"] else bp.get("storage", 0))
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
		if not b["built"] or not own(b):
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
	var w := layer(v.z)
	var o: Dictionary = w.objects[at]
	var info: Dictionary = Data.HARVEST[o["type"]]
	play_sfx(info["sfx"], v.position)
	float_text("+%d" % n, Villager.px(at) + Vector2(0, -20), info["item"])
	reserved.erase(at)
	if o["type"] == "bush":
		o["berries"] = false
		o["regrow_at"] = clock.minutes + 2.0 * 1440.0
		obj_sprites[at].texture = preload("res://assets/sprites/bush-empty.png")
		return
	w.objects.erase(at)
	w.set_blocked(at, false)
	var s: Sprite2D = layer_sprites[v.z].get(at)
	layer_sprites[v.z].erase(at)
	if s:
		var tw := create_tween()
		tw.tween_property(s, "modulate:a", 0.0, 0.4)
		tw.tween_callback(s.queue_free)


# ================================================================ Lits, feux, lumière

func beds() -> Array:
	return buildings.values().filter(func(b): return b["built"] and own(b) and Data.BUILDINGS[b["type"]].get("beds", 0) > 0)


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
		if b["sleepers"].size() < NightData.sleep_slots(b):
			b["sleepers"].append(v.id)
			return b
	return {}


func release_bed(v: Villager) -> void:
	for b in beds():
		b["sleepers"].erase(v.id)


func fires() -> Array:
	return buildings.values().filter(func(b): return b["built"] and own(b) and b["type"] == "campfire")


func camp_center() -> Vector2i:
	var f := fires()
	return Vector2i(f[0]["x"], f[0]["y"]) if not f.is_empty() else spawn


func lit(t: Vector2i) -> bool:
	for f in buildings.values():
		if f["built"] and Data.BUILDINGS[f["type"]].has("light") and Vector2(t).distance_to(Vector2(f["x"], f["y"])) <= Data.BUILDINGS[f["type"]]["light"]:
			return true
	return false


const FIRE_SPOTS := [Vector2i(-1, 1), Vector2i(1, 1), Vector2i(-2, 0), Vector2i(0, 2), Vector2i(-1, -1), Vector2i(1, -1), Vector2i(-2, 2), Vector2i(2, 2), Vector2i(0, -2), Vector2i(-3, 1), Vector2i(3, 1), Vector2i(-2, -2)]


func fire_spot(v: Villager) -> Vector2i:
	var i := villagers.find(v)
	var c := camp_center()
	return world.nearest_free(c + FIRE_SPOTS[i % FIRE_SPOTS.size()] * (1 + i / FIRE_SPOTS.size()))


# ================================================================ Mort

func kill(v: Villager, why: String) -> void:
	log_msg("%s est mort%s." % [v.vname, why] if v.gender == "m" else "%s est morte%s." % [v.vname, why], "hurt")
	release_bed(v)
	for it in v.inv.contents():
		var half: int = v.inv.count(it) / 2
		if half > 0:
			stock[it] = stock.get(it, 0) + half
	for g in [v.weapon, v.armor, v.bag_gear]:
		if g != "":
			armory[g] = armory.get(g, 0) + 1
	for k in reserved.keys():
		if reserved[k] == v:
			reserved.erase(k)
	v.dead = true
	_add_grave(v.tile, v.vname, true, v.z)
	selection.erase(v)
	villagers.erase(v)
	v.queue_free()
	ui.refresh_team()
	distribute_gear()
	if villagers.is_empty():
		game_over = true
		delete_save()
		ui.show_game_over()


func _add_grave(at: Vector2i, n: String, record: bool, z := 0) -> void:
	var s := Sprite2D.new()
	s.texture = preload("res://assets/sprites/tomb.png")
	s.centered = false
	s.position = Vector2(at.x * Data.TILE, (at.y + 1) * Data.TILE)
	s.offset = Vector2(0, -32)
	s.set_meta("grave", n)
	things_of(z).add_child(s)
	if record:
		graves.append({"x": at.x, "y": at.y, "name": n, "day": clock.day() + 1, "z": z})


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
	for n in npcs.duplicate():
		if is_instance_valid(n) and not n.dead:
			n.step(dt, game_min)
	_update_society(dt)
	for m in modules():
		m.update(dt, game_min)
	_update_beasts(dt)
	fog_left -= delta
	if fog_left <= 0.0:
		fog_left = 0.5
		_update_fog()
	if night_before != clock.is_night():
		log_msg("La nuit tombe : attention aux loups loin du feu." if clock.is_night() else "Le jour se lève.")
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
		ui.refresh_view()
		ui.refresh_top()
		ui.refresh_card()


func _hourly() -> void:
	for m in modules():
		m.hourly()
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
			if b["built"] and own(b) and b["type"] == "field" and space_for("food") > 0:
				stock["food"] = stock.get("food", 0) + 1
	_evolve()
	if int(clock.hour()) == 6:
		_daily_flags.clear()
		_daily_dens()


func _new_season() -> void:
	log_msg("Une nouvelle saison commence : %s." % Data.SEASONS[clock.season()])
	for p in obj_sprites:
		if world.objects.has(p) and world.objects[p]["type"] == "tree":
			obj_sprites[p].texture = load("res://assets/sprites/%s.png" % _tree_texture(p))
	if clock.winter():
		log_msg("L'hiver : les baies et les champs ne donnent plus rien.")


func _update_light() -> void:
	if view_z == 1:
		shade.color = Color(0.8, 0.76, 0.86)  # sous terre : pénombre constante
		return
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
	if v.z != view_z:
		set_view(v.z)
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
		v.order({"kind": "harvest", "at": t, "z": view_z}, append_orders or i >= selection.size())
		i += 1
	play_sfx("click")


func order_move(t: Vector2i) -> void:
	var offsets := [Vector2i(0, 0), Vector2i(1, 0), Vector2i(-1, 0), Vector2i(0, 1), Vector2i(1, 1), Vector2i(-1, 1), Vector2i(0, -1), Vector2i(2, 0), Vector2i(-2, 0)]
	for i in selection.size():
		selection[i].order({"kind": "move", "at": t + offsets[i % offsets.size()], "z": view_z}, append_orders)
	play_sfx("click")


func order_build(b: Dictionary) -> void:
	for v in selection:
		v.order({"kind": "build", "at": Vector2i(b["x"], b["y"]), "id": b["id"]}, append_orders)
	play_sfx("click")
	toast("Ordre : construire %s." % Data.BUILDINGS[b["type"]]["name"].to_lower())


# ================================================================ Construction (mode plan)

func start_build(type: String) -> void:
	if view_z != 0:
		set_view(0)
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
		if v.z != view_z:
			continue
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
	var npc := npc_at(wp)
	if v and npc and npc.position.distance_to(wp) < v.position.distance_to(wp):
		v = null  # on touche l'inconnu, pas le villageois d'à côté
	if v:
		select_only(v)
		play_sfx("click")
		return
	if npc:
		play_sfx("open")
		ui.open_npc(npc)
		return
	var hm := hamlet_at(t)
	if not hm.is_empty() and fog.is_explored(t):
		ui.open_hamlet(hm)
		return
	if view_z == 0 and fog.is_explored(t) and night.tap(t):
		return  # lieu ancien ou bâtiment du village : sa fenêtre
	if selection.is_empty():
		return
	var L := layer(view_z)
	if view_z == 0 and not fog.is_explored(t):
		# Terre inconnue : on ne peut que s'y rendre.
		if world.inside(t):
			order_move(t)
			toast("Ordre : explorer par là.")
		return
	var bst := beast_at(wp)
	if bst:
		for x in selection:
			x.order({"kind": "attack", "at": bst.tile, "beast": bst}, append_orders)
		play_sfx("click")
		toast("Ordre : attaquer le %s." % Beast.STATS[bst.kind]["name"].to_lower())
		return
	var den := den_at(t) if view_z == 0 else {}
	if not den.is_empty():
		for x in selection:
			x.order({"kind": "raid", "at": t, "id": den["id"]}, append_orders)
		play_sfx("click")
		toast("Ordre : détruire la tanière (ses gardiens vont sortir).")
		return
	var o = L.objects.get(t)
	if World.harvestable(o):
		order_harvest([t])
		toast("Ordre : %s." % Data.HARVEST[o["type"]]["verb"].to_lower())
		return
	var bid: int = L.buildings.get(t, 0)
	if bid and not buildings[bid]["built"]:
		order_build(buildings[bid])
		return
	if L.inside(t) and L.at(t.x, t.y) == World.T.MOUNTAIN and t.x > 0 and t.y > 0 and t.x < L.W - 1 and t.y < L.H - 1:
		for i in selection.size():
			selection[i].order({"kind": "dig", "at": t, "z": view_z}, append_orders)
		play_sfx("click")
		toast("Ordre : creuser la roche (+3 pierre).")
		return
	if L.walkable(t):
		order_move(t)
		return
	select_only(null)


func _long_press(sp: Vector2) -> void:
	var wp := screen_to_world(sp)
	var t := _tile_of(wp)
	var L := layer(view_z)
	var o = L.objects.get(t) if view_z == 1 or fog.is_explored(t) else null
	# Avec une sélection : ramassage par zone (toutes les ressources du même type autour).
	if not selection.is_empty() and World.harvestable(o):
		var targets := []
		for dy in range(-3, 4):
			for dx in range(-3, 4):
				var c := t + Vector2i(dx, dy)
				var oc = L.objects.get(c)
				if World.harvestable(oc) and oc["type"] == o["type"] and not reserved.has(c):
					targets.append(c)
		order_harvest(targets)
		toast("Ramassage de zone : %d %s." % [targets.size(), Data.HARVEST[o["type"]]["name"].to_lower() + ("s" if targets.size() > 1 else "")])
		return
	ui.info_at(t, villager_at(wp))


# ================================================================ Bêtes

func _update_beasts(dt: float) -> void:
	var night := clock.is_night()
	for b in beasts.duplicate():
		if not is_instance_valid(b) or b.dead:
			continue
		if not night and b.kind == "wolf" and b.guard_den == 0:
			_remove_beast(b)  # au lever du jour, les loups repartent
			continue
		b.step(dt)
	# Cerfs : jusqu'à 5, jour et nuit
	deer_timer -= dt
	if deer_timer <= 0.0:
		deer_timer = randf_range(20.0, 40.0)
		if beasts.filter(func(x): return x.kind == "deer").size() < 5:
			_spawn_far("deer", 12, 40)
	_update_spiders(dt)
	if not night:
		wolf_timer = 0.0
		return
	wolf_timer -= dt
	var wolves := beasts.filter(func(x): return x.kind == "wolf" and x.guard_den == 0).size()
	if wolf_timer <= 0.0 and wolves < max_wolves():
		wolf_timer = randf_range(25.0, 45.0)
		_spawn_pack()


func max_wolves() -> int:
	var lv := 0
	for d in dens:
		lv += d["level"]
	var n: int = min(12, 1 + clock.day() / 2 + lv * (2 if clock.day() >= 5 else 1))
	return ceili(n / 2.0) if clock.new_moon() else n  # la nouvelle lune est plus calme


func _spawn_pack() -> void:
	for tries in 80:
		var den = dens[randi() % dens.size()] if not dens.is_empty() and randf() < 0.7 else null
		var p := Vector2i(den["x"] + randi_range(-3, 3), den["y"] + randi_range(-3, 3)) if den else Vector2i(randi() % world.W, randi() % world.H)
		if not world.walkable(p) or lit(p):
			continue
		if villagers.any(func(v): return v.z == 0 and absi(v.tile.x - p.x) + absi(v.tile.y - p.y) < 14):
			continue
		if not den and villagers.all(func(v): return v.z == 1 or absi(v.tile.x - p.x) + absi(v.tile.y - p.y) > 30):
			continue
		var wolves := beasts.filter(func(x): return x.kind == "wolf" and x.guard_den == 0).size()
		var pack: int = max(1, min(4, 1 + clock.day() / 4, max_wolves() - wolves))
		# Une meute sur deux part chasser vers le village (dès la 2e nuit)
		var prowl := Vector2i(-1, -1)
		if clock.day() >= 1 and randf() < 0.5:
			var outside := villagers.filter(func(v): return v.z == 0 and not v.sheltered() and not lit(v.tile))
			prowl = outside[0].tile if not outside.is_empty() else camp_center()
		for i in pack:
			var q := p if i == 0 else world.nearest_free(p + Vector2i(1 if i % 2 else -1, 1 if i > 1 else 0))
			var w := _add_beast("wolf", q)
			w.prowl = prowl
		play_sfx("wolf", Villager.px(p))
		return


func _spawn_far(kind: String, dmin: int, dmax: int) -> Beast:
	for tries in 60:
		var p := Vector2i(randi() % world.W, randi() % world.H)
		if not world.walkable(p) or world.at(p.x, p.y) != World.T.GRASS:
			continue
		var d := Vector2(p).distance_to(Vector2(camp_center()))
		if d < dmin or d > dmax:
			continue
		return _add_beast(kind, p)
	return null


func _add_beast(kind: String, at: Vector2i, z := 0) -> Beast:
	var b := Beast.new()
	b.game = self
	b.kind = kind
	b.tile = at
	b.z = z
	things_of(z).add_child(b)
	beasts.append(b)
	return b


func _remove_beast(b: Beast) -> void:
	beasts.erase(b)
	b.queue_free()


func beast_near(t: Vector2i, rng: int, prefer = null, z := 0) -> Beast:
	if prefer != null and is_instance_valid(prefer) and not prefer.dead and prefer.z == z:
		if max(absi(prefer.tile.x - t.x), absi(prefer.tile.y - t.y)) <= rng:
			return prefer
	var best: Beast = null
	var bd := 999
	for b in beasts:
		if b.dead or b.kind == "deer" or b.z != z:
			continue
		var d: int = max(absi(b.tile.x - t.x), absi(b.tile.y - t.y))
		if d <= rng and d < bd:
			bd = d
			best = b
	return best


func beast_at(wp: Vector2) -> Beast:
	for b in beasts:
		if not b.dead and b.z == view_z and b.visible and b.position.distance_to(wp + Vector2(0, 4)) < 20.0:
			return b
	return null


## Proie d'un chasseur (cerf) ou d'un garde (loup près du camp).
func prey_for(v: Villager, hunt: bool) -> Beast:
	var best: Beast = null
	var bd := INF
	for b in beasts:
		if b.dead or (b.kind == "deer") != hunt or b.z != v.z:
			continue
		var d := Vector2(b.tile).distance_to(Vector2(v.tile))
		if not hunt and b.z == 0 and Vector2(b.tile).distance_to(Vector2(camp_center())) > 14:
			continue
		if hunt and d > 30:
			continue
		if beasts_targeted_by_others(b, v) or v.cant_reach.get(b.get_instance_id(), -1.0) > clock.minutes:
			continue
		if d < bd:
			bd = d
			best = b
	return best


func beasts_targeted_by_others(b: Beast, me: Villager) -> bool:
	if b.kind != "deer":
		return false
	return villagers.any(func(x): return x != me and x.task.get("beast") == b)


func beast_killed(b: Beast, by: Villager) -> void:
	var st: Dictionary = b.stats()
	var loot := {}
	if st["meat"] > 0:
		loot["food"] = st["meat"]
	if Data.can_skin(by) and b.kind != "spider":
		loot["hide"] = 1
	if b.kind == "spider":
		loot["fang"] = 1
	loot = night.beast_loot(b, by, loot)
	if by:
		by.gain_xp("combat", float(st.get("xp", 10.0 if b.kind == "deer" else 20.0)), st["rank"])
		for it in loot:
			var left: int = by.inv.add(it, loot[it])
			if left > 0 and space_for(it) > 0:
				stock[it] = stock.get(it, 0) + left
	if not loot.is_empty():
		float_text("+" + Data.bag_text(loot), b.position + Vector2(-10, -24), "food")
	if b.kind == "wolf" and by:
		toast("%s a tué un loup." % by.vname)
	elif b.kind == "spider" and by:
		toast("%s a abattu une araignée géante." % by.vname)
	var tw := create_tween()
	tw.tween_property(b, "modulate:a", 0.0, 0.5)
	tw.tween_callback(func(): _remove_beast(b))


func shoot_fx(from: Vector2, to: Vector2) -> void:
	var l := Line2D.new()
	l.points = PackedVector2Array([from + Vector2(0, -6), from + Vector2(0, -6) + (to - from).normalized() * 10.0])
	l.width = 2.0
	l.default_color = Color(0.95, 0.9, 0.7)
	l.z_index = 15
	add_child(l)
	var tw := create_tween()
	tw.tween_property(l, "position", to - from, 0.18)
	tw.tween_callback(l.queue_free)


## Sous-sol : les araignées rôdent jour et nuit, dès qu'une entrée est ouverte.
func _update_spiders(dt: float) -> void:
	var ent := entrances()
	if ent.is_empty():
		return
	spider_timer -= dt
	var n := beasts.filter(func(x): return x.kind == "spider").size()
	if spider_timer > 0.0 or n >= min(6, 2 + clock.day() / 3):
		return
	spider_timer = randf_range(30.0, 55.0)
	for tries in 80:
		var p := Vector2i(randi() % under.W, randi() % under.H)
		if not under.walkable(p):
			continue
		if ent.any(func(e): return absi(e.x - p.x) + absi(e.y - p.y) < 8):
			continue
		if villagers.any(func(v): return v.z == 1 and absi(v.tile.x - p.x) + absi(v.tile.y - p.y) < 12):
			continue
		_add_beast("spider", p, 1)
		return


# ================================================================ Brouillard et découvertes

## Portée de vue : 4 cases, +1 pour un éclaireur, +3 sur un plateau.
func sight(v: Villager) -> int:
	return 4 + (1 if v.occupation == "explore" else 0) + int(Data.PEOPLES[v.people].get("sight", 0)) + 3 * world.height_at(v.tile)


func _update_fog() -> void:
	fog.clear_visible()
	var found: Array[Vector2i] = []
	for v in villagers:
		if v.z == 0:
			found.append_array(fog.reveal(v.tile, sight(v)))
	for b in buildings.values():
		if b["built"] and own(b):
			found.append_array(fog.reveal(Vector2i(b["x"], b["y"]), 10 if b["type"] == "tower" else 8 if b["type"] == "campfire" else 5))
	if not found.is_empty():
		_discover(found)
	if fog.dirty:
		fog.make_texture()
	# Bêtes hors de vue : cachées. Tanières : visibles une fois découvertes.
	for b in beasts:
		if is_instance_valid(b):
			b.visible = b.z == 1 or fog.is_visible(b.tile)
	for d in dens:
		if den_nodes.has(d["id"]):
			den_nodes[d["id"]].visible = fog.is_explored(Vector2i(d["x"], d["y"]))
	for n in npcs:
		n.visible = fog.is_visible(n.tile) or n.visit_until > 0.0


func _discover(cells: Array[Vector2i]) -> void:
	var set := {}
	for c in cells:
		set[c] = true
	for cv in world.caves:
		if set.has(cv):
			log_msg("%s a découvert une grotte : elle mène au sous-sol." % _closest_name(cv), "confirm")
	for d in dens:
		var p := Vector2i(d["x"], d["y"])
		if set.has(p):
			log_msg("%s a repéré une tanière de loups !" % _closest_name(p), "error")
	for h in hamlets:
		if set.has(Vector2i(h["x"], h["y"])):
			log_msg("%s a découvert %s %s%s : on peut y commercer." % [_closest_name(Vector2i(h["x"], h["y"])), "la ville" if h.get("city", false) else "le hameau", h["name"],
				"" if h["people"] == "human" else " (%s)" % Data.PEOPLES[h["people"]]["name"].to_lower()], "confirm")


func _closest_name(p: Vector2i) -> String:
	var best := "Quelqu'un"
	var bd := INF
	for v in villagers:
		if v.z != 0:
			continue
		var d := Vector2(v.tile).distance_squared_to(Vector2(p))
		if d < bd:
			bd = d
			best = v.vname
	return best


# ================================================================ Tanières

## Une nouvelle tanière tous les 4 jours (5 au plus), loin du camp.
func _daily_dens() -> void:
	var day := clock.day()
	if day < den_quiet_until:
		return
	for d in dens:
		d["level"] = min(3, 1 + (day - int(d.get("born", 0))) / 6)
	var want: int = min(5, 1 + day / 4)
	if dens.size() >= want:
		return
	for tries in 100:
		var p := Vector2i(randi() % world.W, randi() % world.H)
		if world.at(p.x, p.y) != World.T.GRASS or not world.walkable(p) or world.buildings.has(p):
			continue
		if Vector2(p).distance_to(Vector2(camp_center())) < 20:
			continue
		if dens.any(func(d): return Vector2(p).distance_to(Vector2(d["x"], d["y"])) < 12):
			continue
		_add_den(p, 1, next_id)
		next_id += 1
		return


func _add_den(p: Vector2i, level: int, id: int) -> void:
	var d := {"id": id, "x": p.x, "y": p.y, "level": level, "defended": false, "born": clock.day()}
	dens.append(d)
	world.set_blocked(p, true)
	var s := Sprite2D.new()
	s.texture = preload("res://assets/sprites/den.png")
	s.centered = false
	s.position = Vector2(p.x * Data.TILE, (p.y + 1) * Data.TILE)
	s.offset = Vector2(0, -32)
	things.add_child(s)
	den_nodes[id] = s


func den_by_id(id: int) -> Dictionary:
	for d in dens:
		if d["id"] == id:
			return d
	return {}


func den_at(t: Vector2i) -> Dictionary:
	for d in dens:
		if d["x"] == t.x and d["y"] == t.y:
			return d
	return {}


## Attaquer une tanière fait sortir ses gardiens (1 + niveau loups), même le jour.
func den_attacked(d: Dictionary, by: Villager = null) -> void:
	if d["defended"]:
		return
	d["defended"] = true
	var dp := Vector2i(d["x"], d["y"])
	for i in 1 + int(d["level"]):
		# Les gardiens sortent du bon côté de la falaise : là d'où l'on atteint la tanière.
		var spot := world.stand_for(dp, by.tile if by else dp)
		for tries in 16:
			var c := world.nearest_free(dp + Vector2i(randi_range(-2, 2), randi_range(-2, 2)))
			if by == null or world.path(c, by.tile).size() > 0:
				spot = c
				break
		var w := _add_beast("wolf", spot)
		w.guard_den = d["id"]
	play_sfx("wolf", Villager.px(Vector2i(d["x"], d["y"])))
	log_msg("Les gardiens de la tanière sortent !")


func den_guardian(d: Dictionary, v: Villager) -> Beast:
	var best: Beast = null
	var bd := INF
	for b in beasts:
		if b.dead or b.guard_den != d["id"] or v.cant_reach.get(b.get_instance_id(), -1.0) > clock.minutes:
			continue
		var dist := Vector2(b.tile).distance_squared_to(Vector2(v.tile))
		if dist < bd:
			bd = dist
			best = b
	return best


func den_guarded(d: Dictionary) -> bool:
	return beasts.any(func(b): return not b.dead and b.guard_den == d["id"])


func destroy_den(d: Dictionary, by: Villager) -> void:
	dens.erase(d)
	world.set_blocked(Vector2i(d["x"], d["y"]), false)
	if den_nodes.has(d["id"]):
		den_nodes[d["id"]].queue_free()
		den_nodes.erase(d["id"])
	den_quiet_until = clock.day() + 3
	for h in hamlets:
		if absi(h["x"] - d["x"]) + absi(h["y"] - d["y"]) <= 12:
			faction_event(h["id"], Data.FACTION_EVENTS["den"], "Tu as détruit une tanière près de chez eux")
	log_msg("%s a détruit une tanière de loups !" % by.vname, "confirm")


# ================================================================ Équipement

func craft(id: String) -> bool:
	var cost: Dictionary = Data.gear_info(id)["cost"]
	if not can_afford(cost):
		play_sfx("error")
		toast("Pas assez de ressources.")
		return false
	for k in cost:
		stock[k] -= cost[k]
	armory[id] = armory.get(id, 0) + 1
	play_sfx("build")
	toast("%s fabriqué." % Data.gear_info(id)["name"])
	distribute_gear()
	ui.refresh_top()
	return true


func can_afford(cost: Dictionary) -> bool:
	for k in cost:
		if stock.get(k, 0) < cost[k]:
			return false
	return true


## Répartition automatique : gardes, chasseurs et chef d'abord ; les chasseurs préfèrent l'arc.
func distribute_gear() -> void:
	var order := villagers.filter(func(v): return not v.gear_lock)
	order.sort_custom(func(a, b): return _gear_priority(a) > _gear_priority(b))
	for v in order:
		if v.weapon == "":
			var best := ""
			var bd := -1.0
			for w in Data.WEAPONS:
				if armory.get(w, 0) <= 0:
					continue
				var score: float = Data.WEAPONS[w]["dmg"] / Data.WEAPONS[w]["cd"] + (20.0 if v.occupation == "hunt" and int(Data.WEAPONS[w]["range"]) > 1 else 0.0)
				if score > bd:
					bd = score
					best = w
			if best != "":
				armory[best] -= 1
				v.weapon = best
				v.weapon_wear = 100.0
		if v.armor == "":
			for a in Data.ARMORS:
				if armory.get(a, 0) > 0:
					armory[a] -= 1
					v.armor = a
					v.armor_wear = 100.0
					break
		if v.bag_gear == "":
			var best_bag := ""
			for bg in Data.BAGS:
				if armory.get(bg, 0) > 0 and (best_bag == "" or Data.BAGS[bg]["slots"] > Data.BAGS[best_bag]["slots"]):
					best_bag = bg
			if best_bag != "":
				armory[best_bag] -= 1
				v.set_bag(best_bag)


func _gear_priority(v: Villager) -> float:
	return (10.0 if v.occupation == "guard" else 0.0) + (8.0 if v.occupation == "hunt" else 0.0) + (3.0 if v.hero else 0.0) + v.level("combat")


## Équiper à la main (fiche du personnage) : la répartition automatique ne le touche plus.
func equip(v: Villager, part: String, id: String) -> void:
	var cur: String = {"weapon": v.weapon, "armor": v.armor, "bag": v.bag_gear}[part]
	if cur != "":
		armory[cur] = armory.get(cur, 0) + 1
	if id != "":
		armory[id] -= 1
	match part:
		"weapon":
			v.weapon = id
			v.weapon_wear = 100.0
		"armor":
			v.armor = id
			v.armor_wear = 100.0
		"bag":
			v.set_bag(id)
	v.gear_lock = true



# ================================================================ Société : inconnus, confiance, recrutement

## Maisons du village (conditions de rang) : chaque maison compte « houses » fois par étage.
func houses() -> int:
	var n := 0
	for b in buildings.values():
		if b["built"] and own(b):
			n += int(Data.BUILDINGS[b["type"]].get("houses", 0)) * int(b.get("floors", 1))
	return n


func team_size() -> int:
	return villagers.size()


## Équipe maximale : 4, +2 par maison (lit) du village.
func team_cap() -> int:
	var n := 0
	for b in beds():
		n += NightData.beds_of(b)
	return 4 + 2 * n


func _attach_npc(n: Villager) -> void:
	n.game = self
	n.recruited = false
	things_of(n.z).add_child(n)
	npcs.append(n)


func _new_npc(vname: String, at: Vector2i, people := "human") -> Villager:
	var n := Villager.new()
	n.id = next_id
	next_id += 1
	n.vname = vname
	n.gender = "f" if randf() < 0.5 else "m"
	var used := villagers.map(func(x): return x.skin) + npcs.map(func(x): return x.skin)
	var skins := Data.SKINS.slice(1).filter(func(k): return not used.has(k))
	n.skin = skins[randi() % skins.size()] if not skins.is_empty() else Data.SKINS[1 + randi() % (Data.SKINS.size() - 1)]
	n.people = people
	n.traits = Data.roll_traits()
	n.tile = at
	n.arrived_day = clock.day()
	n.timer = randf() * 3.0
	# Quelques compétences : les inconnus ont vécu avant de nous rencontrer
	for sk in Data.SKILL_LIST:
		if randf() < 0.5:
			n.skills[sk] = randf_range(10.0, 160.0)
	_attach_npc(n)
	n.health = n.max_health()
	return n


func _free_npc_name() -> String:
	var used := villagers.map(func(x): return x.vname) + npcs.map(func(x): return x.vname)
	var free := Data.STRANGER_NAMES.filter(func(x): return not used.has(x))
	return free[randi() % free.size()] if not free.is_empty() else ""


## Un voyageur apparaît à 10-20 cases du camp.
func spawn_stranger() -> Villager:
	var nm := _free_npc_name()
	if nm == "":
		return null
	var c := camp_center()
	for tries in 200:
		var a := randf() * TAU
		var r := randf_range(10.0, 20.0)
		var p := c + Vector2i(roundi(cos(a) * r), roundi(sin(a) * r))
		if not world.walkable(p) or world.path(world.nearest_free(c + Vector2i(0, 1)), p).is_empty():
			continue
		var n := _new_npc(nm, p, ["human", "human", "human", "dwarf", "elf", "beastkin"][randi() % 6])
		n.trust = randf_range(10.0, 25.0)
		n.home = p
		return n
	return null


func npc_by_id(id: int) -> Villager:
	for n in npcs:
		if n.id == id and not n.dead:
			return n
	return null


func npc_at(wp: Vector2) -> Villager:
	var best: Villager = null
	var bd := 22.0
	for n in npcs:
		if n.z != view_z or not n.visible or n.dead:
			continue
		var d: float = n.position.distance_to(wp + Vector2(0, 4))
		if d < bd:
			bd = d
			best = n
	return best


func npc_title(n: Villager) -> String:
	if n.raider:
		return "un gobelin" if n.vname == "Gobelin" else "un pillard" if n.vname == "Pillard" else n.vname
	return n.vname


## Besoins d'un inconnu : plus le village y répond, plus il est enclin à nous rejoindre.
func needs_of(n: Villager) -> Array:
	var team := team_size()
	var owned := func(t: String) -> bool: return buildings.values().any(func(b): return b["built"] and own(b) and b["type"] == t)
	var out := [
		{"label": "Un lit pour lui", "ok": team_cap() - 4 > team},
		{"label": "Des réserves de nourriture", "ok": stock.get("food", 0) + stock.get("meal", 0) >= 5 * (team + 1)},
		{"label": "Un feu de camp", "ok": owned.call("campfire")},
	]
	if team >= 5:
		out.append({"label": "Des défenses (tour, palissade ou gardes)", "ok": owned.call("tower") or owned.call("palisade") or owned.call("stonewall") or villagers.any(func(v): return v.occupation == "guard")})
	if n.traits.has("glutton"):
		out.append({"label": "De bons repas (Glouton)", "ok": stock.get("meal", 0) >= 5})
	if n.traits.has("coward"):
		out.append({"label": "Des gardes armés (Peureux)", "ok": villagers.any(func(v): return v.occupation == "guard" and v.weapon != "")})
	return out


func satisfaction(n: Villager) -> float:
	var ne := needs_of(n)
	return float(ne.filter(func(x): return x["ok"]).size()) / float(ne.size())


## Confiance requise : 70 % si rien ne lui convient, 40 % si tout lui convient.
func recruit_threshold(n: Villager) -> int:
	return roundi(70.0 - 30.0 * satisfaction(n))


func interact(by: Villager, n: Villager, what: String) -> void:
	var charm := float(Data.PEOPLES[by.people].get("charm", 1.0)) * (1.15 if by.people == n.people and by.people != "human" else 1.0)
	var need := (0.75 + 0.75 * satisfaction(n)) * charm
	var day := clock.day()
	match what:
		"chat":
			if n.last_chat_day == day:
				toast("%s a déjà discuté avec vous aujourd'hui." % n.vname)
				return
			n.last_chat_day = day
			var gain := roundi(8.0 * need)
			n.trust = min(100.0, n.trust + gain)
			var t: String = n.traits[randi() % n.traits.size()] if not n.traits.is_empty() else ""
			var unmet = needs_of(n).filter(func(x): return not x["ok"])
			toast("%s : « %s » (+%d confiance)%s" % [n.vname, Data.TRAITS[t]["line"] if t != "" else "Bonjour.", gain, ("\nAimerait : " + unmet[0]["label"].to_lower()) if not unmet.is_empty() else ""])
			by.gain_xp("build", 2.0)
		"gift":
			var have: int = by.inv.count("food") + stock.get("food", 0)
			if have < 3:
				toast("Il faut 3 nourriture pour faire un cadeau.")
				return
			var from_bag: int = min(3, by.inv.count("food"))
			by.inv.remove("food", from_bag)
			take_from_stock("food", 3 - from_bag)
			if int(n.gifts[0]) != day:
				n.gifts = [day, 0]
			n.gifts[1] = int(n.gifts[1]) + 1
			var gain: int = max(1, roundi(10.0 * n.mul("gift") * need / float(n.gifts[1])))
			n.trust = min(100.0, n.trust + gain)
			faction_event(n.hamlet_id, Data.FACTION_EVENTS["gift"], "Vous avez offert un cadeau à %s" % n.vname)
			toast("%s accepte votre cadeau (+%d confiance)%s" % [n.vname, gain, " ; les cadeaux du jour comptent de moins en moins" if int(n.gifts[1]) > 1 else ""])
		"recruit":
			recruit(n)


func recruit(n: Villager) -> bool:
	if is_hostile(n):
		toast("%s refuse : sa faction vous est hostile." % n.vname)
		return false
	var need := recruit_threshold(n)
	if n.trust < need:
		toast("%s ne vous fait pas encore assez confiance (%d %% requis : répondez à ses besoins pour l'abaisser)." % [n.vname, need])
		return false
	if team_size() >= team_cap():
		toast("Équipe complète (%d/%d) : construisez des maisons pour accueillir %s." % [team_size(), team_cap(), n.vname])
		return false
	npcs.erase(n)
	n.recruited = true
	n.occupation = "free"
	var h := hamlet_by_id(n.hamlet_id)
	if not h.is_empty():
		h["pop"] = max(0, int(h["pop"]) - 1)
		if h["rel"] < Data.REL_ALLY:
			faction_event(h["id"], Data.FACTION_EVENTS["recruit"], "Vous avez recruté %s" % n.vname)
	n.hamlet_id = 0
	n.home = Vector2i(-1, -1)
	n.visit_until = 0.0
	n.hunger = 70.0
	n.energy = 80.0
	n.health = n.max_health()
	n.clear_orders()
	n.visible = true
	n.label.add_theme_color_override("font_color", Color.WHITE)
	for g in [n.weapon, n.armor, n.bag_gear]:
		if g != "":
			armory[g] = armory.get(g, 0) + 1
	n.weapon = ""
	n.armor = ""
	n.set_bag("")
	villagers.append(n)
	distribute_gear()
	ui.refresh_team()
	log_msg("%s rejoint le village !" % n.vname, "confirm")
	return true


# ================================================================ Factions, hostilité, raids

func hamlet_by_id(id: int) -> Dictionary:
	for h in hamlets:
		if h["id"] == id:
			return h
	return {}


func hamlet_at(t: Vector2i) -> Dictionary:
	for h in hamlets:
		if absi(h["x"] - t.x) <= 1 and absi(h["y"] - t.y) <= 1:
			return h
	var bid: int = world.buildings.get(t, 0)
	if bid and buildings.has(bid) and not own(buildings[bid]):
		return hamlet_by_id(int(buildings[bid]["owner"]))
	return {}


func faction_event(hid: int, delta: int, text: String) -> void:
	var h := hamlet_by_id(hid)
	if h.is_empty():
		return
	var before := Data.relation_label(h["rel"])
	h["rel"] = clamp(float(h["rel"]) + delta, -100.0, 100.0)
	h["memory"] = ([{"day": clock.day() + 1, "text": text, "delta": delta}] + h["memory"]).slice(0, 6)
	var after := Data.relation_label(h["rel"])
	if after != before:
		log_msg("%s : relation %s." % [h["name"], after.to_lower()], "error" if h["rel"] < 0 else "confirm")


func is_hostile(n: Villager) -> bool:
	if n.recruited or n.dead:
		return false
	return n.raider or n.aggro or (n.hamlet_id != 0 and float(hamlet_by_id(n.hamlet_id).get("rel", 0.0)) <= Data.REL_HOSTILE)


## Le village frappe un inconnu paisible : il riposte, et sa faction s'en souvient.
func npc_attacked(n: Villager) -> void:
	n.aggro = true
	faction_event(n.hamlet_id, Data.FACTION_EVENTS["attack"], "Vous avez attaqué %s" % n.vname)


func kill_npc(n: Villager, by: Villager) -> void:
	if n.dead:
		return
	n.dead = true
	npcs.erase(n)
	if n.hamlet_id != 0 and not n.raider:
		var h := hamlet_by_id(n.hamlet_id)
		if not h.is_empty():
			h["pop"] = max(0, int(h["pop"]) - 1)
		faction_event(n.hamlet_id, Data.FACTION_EVENTS["kill"], "Vous avez tué %s" % n.vname)
	if n.loot > 0:
		coins += n.loot
		float_text("+%d pièces" % n.loot, n.position + Vector2(-14, -24), "gold")
	if by:
		by.gain_xp("combat", 25.0, 2)
	var title := npc_title(n)
	toast(("%s est tombé." % (title.substr(0, 1).to_upper() + title.substr(1))) if n.raider else "%s est mort%s." % [n.vname, "" if n.gender == "m" else "e"])
	var tw := create_tween()
	tw.tween_property(n, "modulate:a", 0.0, 0.5)
	tw.tween_callback(n.queue_free)
	if n.raider and not npcs.any(func(x): return x.raider):
		log_msg("Le raid est repoussé !", "confirm")


## Cible d'un ennemi : le villageois le plus proche (dehors, sur sa couche).
func npc_target(n: Villager, sight_r: int) -> Villager:
	var best: Villager = null
	var bd := sight_r + 1
	for v in villagers:
		if v.z != n.z or v.sheltered() or v.grace > 0.0:
			continue
		var d: int = absi(v.tile.x - n.tile.x) + absi(v.tile.y - n.tile.y) + (6 if v.down else 0)
		if d < bd:
			bd = d
			best = v
	return best


## Ennemi à portée d'un villageois : bête ou inconnu hostile.
func foe_near(v: Villager, rng: int, prefer = null):
	if prefer != null and is_instance_valid(prefer) and not prefer.dead and prefer.z == v.z:
		if max(absi(prefer.tile.x - v.tile.x), absi(prefer.tile.y - v.tile.y)) <= rng:
			return prefer
	var best = beast_near(v.tile, rng, null, v.z)
	var bd: int = 999 if best == null else max(absi(best.tile.x - v.tile.x), absi(best.tile.y - v.tile.y))
	for n in npcs:
		if n.z != v.z or n.dead or not is_hostile(n):
			continue
		var d: int = max(absi(n.tile.x - v.tile.x), absi(n.tile.y - v.tile.y))
		if d <= rng and d < bd:
			bd = d
			best = n
	return best


func hostile_npc_near(v: Villager, rng: int) -> Villager:
	var best: Villager = null
	var bd := rng + 1
	for n in npcs:
		if n.z != v.z or n.dead or not is_hostile(n) or not n.visible and n.z == 0 and not fog.is_visible(n.tile):
			continue
		var d: int = max(absi(n.tile.x - v.tile.x), absi(n.tile.y - v.tile.y))
		if d < bd and v.cant_reach.get(n.get_instance_id(), -1.0) <= clock.minutes:
			bd = d
			best = n
	return best


func wall_at(p: Vector2i) -> Dictionary:
	var bid: int = world.buildings.get(p, 0)
	if bid and buildings.has(bid):
		var b: Dictionary = buildings[bid]
		if b["built"] and own(b) and Data.BUILDINGS[b["type"]].has("hp"):
			return b
	return {}


func gate_at(p: Vector2i) -> bool:
	var b := wall_at(p)
	return not b.is_empty() and Data.BUILDINGS[b["type"]].get("gate", false)


## Rempart à abattre pour un pillard bloqué : le plus proche qu'il peut atteindre.
func wall_for(n: Villager) -> Dictionary:
	var walls := buildings.values().filter(func(b): return b["built"] and own(b) and Data.BUILDINGS[b["type"]].has("hp"))
	walls.sort_custom(func(a, b): return Vector2(a["x"], a["y"]).distance_squared_to(Vector2(n.tile)) < Vector2(b["x"], b["y"]).distance_squared_to(Vector2(n.tile)))
	for b in walls.slice(0, 6):
		if not world.path_next_to(n.tile, Vector2i(b["x"], b["y"])).is_empty():
			return b
	return {}


## Un rempart encaisse un coup ; renvoie vrai s'il tombe.
func damage_building(b: Dictionary, n: float) -> bool:
	if not b.has("hp"):
		return false
	b["hp"] = float(b["hp"]) - n
	var node: Dictionary = bnodes.get(b["id"], {})
	if node.has("sprite"):
		node["sprite"].modulate = Color(1, 0.6, 0.6)
		create_tween().tween_property(node["sprite"], "modulate", Color.WHITE, 0.2)
	if b["hp"] > 0.0:
		return false
	b["delivered"] = {}
	remove_building(b)
	log_msg("Rempart détruit : %s." % Data.BUILDINGS[b["type"]]["name"], "error")
	return true


## Direction depuis le camp, en toutes lettres.
func direction(p: Vector2i) -> String:
	var names := ["à l'est", "au sud-est", "au sud", "au sud-ouest", "à l'ouest", "au nord-ouest", "au nord", "au nord-est"]
	var c := camp_center()
	var i := roundi(atan2(p.y - c.y, p.x - c.x) / (PI / 4.0))
	return names[(i + 8) % 8]


func _update_society(dt: float) -> void:
	var day := clock.day()
	var hour := clock.hour()
	if day != last_day:
		last_day = day
		for h in hamlets:
			if h["rel"] != 0.0:
				h["rel"] += -1.0 if h["rel"] > 0.0 else 1.0
		raid_hour = randi_range(9, 20)
		# Un voyageur ignoré trop longtemps repart
		for n in npcs.duplicate():
			if n.hamlet_id == 0 and not n.raider and day - n.arrived_day >= 7:
				npcs.erase(n)
				n.queue_free()
				log_msg("%s est reparti%s, faute d'avoir trouvé sa place ici." % [n.vname, "" if n.gender == "m" else "e"])
	# Un nouveau voyageur tous les 3 jours, en journée
	if day >= next_stranger_day and hour >= 7.0 and hour < 17.0:
		next_stranger_day = day + 3
		if npcs.filter(func(x): return x.hamlet_id == 0 and not x.raider).size() < 3 and spawn_stranger():
			log_msg("Quelqu'un a été aperçu près du camp…")
	# Raids
	if day >= next_raid_day and hour >= raid_hour:
		next_raid_day = day + 4
		spawn_raid()
	# Les pillards repartent au matin du surlendemain
	if hour >= 6.0 and hour < 7.0:
		for n in npcs.duplicate():
			if n.raider and day - n.arrived_day >= 2:
				npcs.erase(n)
				n.queue_free()
	_update_visitors()
	_update_towers(dt)


## Visiteurs curieux : un habitant d'un hameau ami vient parfois voir le village.
func _update_visitors() -> void:
	for n in npcs:
		if n.visit_until > 0.0 and clock.minutes > n.visit_until:
			n.visit_until = 0.0
			if n.home_before.x >= 0:
				n.home = n.home_before
			n.home_before = Vector2i(-1, -1)
	var day := clock.day()
	if visitor_day == day or clock.hour() < 9.0 or clock.hour() > 15.0:
		return
	visitor_day = day
	if randf() > 0.6:
		return
	var curious := npcs.filter(func(n): return n.hamlet_id != 0 and not n.raider and not is_hostile(n) and n.visit_until == 0.0)
	if curious.is_empty():
		return
	var n: Villager = curious[randi() % curious.size()]
	n.home_before = n.home
	n.home = world.nearest_free(camp_center() + Vector2i(4, 3))
	n.path = world.path(n.tile, n.home)
	n.task = {"kind": "move", "stand": n.home}
	n.visit_until = clock.minutes + 8.0 * 60.0
	var h := hamlet_by_id(n.hamlet_id)
	log_msg("%s%s, curieux, vient voir le village." % [n.vname, " de " + h["name"] if not h.is_empty() else ""])


## Tours de guet : tirent sur les loups et les ennemis à 5 cases.
func _update_towers(dt: float) -> void:
	tower_cd -= dt
	if tower_cd > 0.0:
		return
	tower_cd = 1.5
	for b in buildings.values():
		if not (b["built"] and own(b) and b["type"] == "tower"):
			continue
		var t := Vector2i(b["x"], b["y"])
		var target = null
		for bst in beasts:
			if not bst.dead and bst.z == 0 and bst.kind != "deer" and Vector2(bst.tile).distance_to(Vector2(t)) <= 5.0:
				target = bst
				break
		if target == null:
			for n in npcs:
				if not n.dead and is_hostile(n) and Vector2(n.tile).distance_to(Vector2(t)) <= 5.0:
					target = n
					break
		if target == null:
			continue
		shoot_fx(Villager.px(t) + Vector2(0, -20), target.position)
		if target is Beast:
			target.hurt(8.0, null)
		else:
			target.hurt(8.0, "la tour", null)


## Pillards (ou guerriers d'un village ennemi) qui arrivent par un bord de la carte.
func spawn_raid(from: Dictionary = {}) -> void:
	var enemy := from
	if enemy.is_empty():
		var foes := hamlets.filter(func(h): return h["rel"] <= Data.REL_ENEMY)
		if not foes.is_empty() and randf() < 0.5:
			enemy = foes[randi() % foes.size()]
	var goblins := enemy.is_empty() and randf() < 0.5
	var n: int = min(6, 2 + clock.day() / 6) + (2 if goblins else 0)
	# Bords de carte atteignables depuis le camp (en abattant les remparts au besoin)
	var start := Vector2i(-1, -1)
	var c := world.nearest_free(camp_center() + Vector2i(0, 1))
	var seen := {c: true}
	var queue: Array[Vector2i] = [c]
	var edges: Array[Vector2i] = []
	var head := 0
	while head < queue.size():
		var q: Vector2i = queue[head]
		head += 1
		if q.x <= 1 or q.y <= 1 or q.x >= world.W - 2 or q.y >= world.H - 2:
			edges.append(q)
		for d in World.DIRS4:
			var nb: Vector2i = q + d
			if seen.has(nb) or not world.inside(nb) or not world.can_step(q, nb):
				continue
			if not world.walkable(nb) and wall_at(nb).is_empty():
				continue
			seen[nb] = true
			queue.append(nb)
	if edges.is_empty():
		return
	start = edges[randi() % edges.size()]
	raid_size = n
	for v in villagers:
		if v.sleeping and v.weapon != "":
			v._wake()
	var late := clock.day() >= 15
	for i in n:
		var p := world.nearest_free(start + Vector2i(i % 3 - 1, i / 3))
		var nm: String = enemy["name"] + " (guerrier)" if not enemy.is_empty() else "Gobelin" if goblins else "Pillard"
		var r := _new_npc(nm, p)
		r.raider = true
		r.hamlet_id = int(enemy.get("id", 0))
		r.traits = []
		r.skills = {"combat": randf_range(60.0, 200.0 + clock.day() * 15.0)}
		r.weapon = ["club", "spear", "shortbow"][randi() % 3]
		r.armor = "hidearmor" if not goblins and randf() < 0.5 else ""
		r.health = r.max_health() * (0.45 if goblins else 0.8)
		r.loot = randi_range(3, 10) if not goblins else randi_range(1, 5)
		if goblins:
			r.sprite.modulate = Color(0.6, 0.9, 0.45)
	log_msg(("%s attaque votre village %s !" % [enemy["name"], direction(start)]) if not enemy.is_empty() else ("Une bande de gobelins approche %s !" % direction(start)) if goblins else ("Des pillards approchent %s !" % direction(start)), "error")


# ================================================================ Hameaux et villes

func _hamlet_save(h: Dictionary) -> Dictionary:
	var out := h.duplicate(true)
	return out


func _hamlet_load(d: Dictionary) -> Dictionary:
	var h := d.duplicate(true)
	for k in ["id", "x", "y", "pop", "built", "tier"]:
		h[k] = int(h.get(k, 0))
	h["rel"] = float(h.get("rel", 0.0))
	h["wealth"] = float(h.get("wealth", 0.0))
	return h


## Toutes les heures de jeu : les hameaux se fondent, coupent du bois et grandissent sans le joueur.
func _evolve() -> void:
	var big := world.W * world.H > 6000
	var maxh: int = min(7 if big else 4, 1 + clock.day() / (3 if big else 5))
	if hamlets.filter(func(h): return not h.get("city", false)).size() < maxh and randf() < 0.12:
		_found_hamlet(false)
	for h in hamlets:
		_grow_hamlet(h, false)


func _found_hamlet(city: bool) -> Dictionary:
	var used := hamlets.map(func(h): return h["name"])
	var names: Array = (Data.CITY_NAMES if city else Data.HAMLET_NAMES).filter(func(n): return not used.has(n))
	if names.is_empty():
		return {}
	var min_dist: int = max(28, world.W / 3) if city else 22
	var start := world.nearest_free(spawn + Vector2i(0, 1))
	# Cases atteignables depuis le camp (on ne fonde jamais derrière une falaise sans accès)
	var reach: Array[Vector2i] = []
	var seen := {start: true}
	var q: Array[Vector2i] = [start]
	while not q.is_empty():
		var c: Vector2i = q.pop_back()
		reach.append(c)
		for d in World.DIRS4:
			var n: Vector2i = c + d
			if not seen.has(n) and world.walkable(n) and world.can_step(c, n):
				seen[n] = true
				q.append(n)
	reach.shuffle()
	var p := Vector2i(-1, -1)
	for dist in [min_dist, min_dist * 2 / 3, 14, 10]:
		for c in reach:
			if c.x < 3 or c.y < 3 or c.x > world.W - 4 or c.y > world.H - 4:
				continue
			if world.at(c.x, c.y) != World.T.GRASS or world.buildings.has(c) or world.height_at(c) != 0 and dist > 14:
				continue
			if absi(c.x - spawn.x) + absi(c.y - spawn.y) < dist:
				continue
			if hamlets.any(func(h): return absi(h["x"] - c.x) + absi(h["y"] - c.y) < 18) or dens.any(func(dd): return absi(dd["x"] - c.x) + absi(dd["y"] - c.y) < 8):
				continue
			var water := 0
			for j in range(-3, 4):
				for i in range(-3, 4):
					if world.at(c.x + i, c.y + j) == World.T.WATER:
						water += 1
			if water > 6:
				continue
			p = c
			break
		if p.x >= 0:
			break
	if p.x >= 0:
		var h := {"id": next_id, "name": names[0], "x": p.x, "y": p.y, "pop": 1, "wealth": 0.0, "built": 0, "tier": 0,
			"rel": float(randi_range(-10, 10)), "memory": [], "people": ["human", "human", "dwarf", "elf", "beastkin"][randi() % 5], "city": city, "trade": 0}
		next_id += 1
		hamlets.append(h)
		_add_building("campfire", p, true, false, h["id"])
		_spawn_resident(h)
		if city:
			h["tier"] = 2
			for k in 9:
				h["wealth"] = 999.0
				_grow_hamlet(h, true)
			h["pop"] = max(int(h["pop"]), 8)
			for k in 3:
				_spawn_resident(h)
		elif fog.is_explored(p):
			log_msg("Un hameau, %s, s'est installé %s." % [h["name"], direction(p)])
		return h
	return {}


func _spawn_resident(h: Dictionary) -> void:
	var nm := _free_npc_name()
	if nm == "":
		nm = "Habitant de %s" % h["name"]
	var p := world.nearest_free(Vector2i(h["x"] + 1, h["y"] + 1))
	var n := _new_npc(nm, p, h["people"] if randf() < 0.8 else "human")
	n.hamlet_id = h["id"]
	n.trust = randf_range(0.0, 12.0)
	n.home = world.nearest_free(Vector2i(h["x"], h["y"] + 2))


func _grow_hamlet(h: Dictionary, quiet: bool) -> void:
	if int(h["pop"]) <= 0 and not npcs.any(func(n): return n.hamlet_id == h["id"]):
		return
	# Les habitants coupent un arbre ou cassent un rocher près du hameau (jamais près du camp)
	var target := Vector2i(-1, -1)
	var bd := 999
	for o in world.objects:
		var ob: Dictionary = world.objects[o]
		if ob["type"] == "bush":
			continue
		var d: int = absi(o.x - h["x"]) + absi(o.y - h["y"])
		if d > 10 or d >= bd or absi(o.x - spawn.x) + absi(o.y - spawn.y) < 14 or reserved.has(o):
			continue
		bd = d
		target = o
	if target.x >= 0:
		remove_object(target, 0)
		h["wealth"] += 1.0
	else:
		h["wealth"] += 0.5
	if h["wealth"] < 3 + int(h["built"]) * 2:
		return
	var type: String = Data.HAMLET_PLAN[int(h["built"]) % Data.HAMLET_PLAN.size()]
	for tries in 60:
		var p := Vector2i(h["x"] + randi_range(-5, 5), h["y"] + randi_range(-5, 5))
		if absi(p.x - h["x"]) + absi(p.y - h["y"]) < 2 or not _free_spot(type, p):
			continue
		_add_building(type, p, true, false, h["id"])
		h["wealth"] = 0.0
		h["built"] = int(h["built"]) + 1
		if type == "hut":
			h["pop"] = int(h["pop"]) + 1
			if npcs.filter(func(n): return n.hamlet_id == h["id"]).size() < 4:
				_spawn_resident(h)
			var tier := 2 if h["pop"] >= 9 else 1 if h["pop"] >= 5 else 0
			if tier > int(h["tier"]):
				h["tier"] = tier
				if not quiet and fog.is_explored(Vector2i(h["x"], h["y"])):
					log_msg("%s devient un %s (%d habitants)." % [h["name"], Data.HAMLET_TIERS[tier].to_lower(), h["pop"]])
		return


## Emplacement libre pour un bâtiment de hameau (sans brouillard ni règles du joueur).
func _free_spot(type: String, at: Vector2i) -> bool:
	var bp: Dictionary = Data.BUILDINGS[type]
	for dy in bp["h"]:
		for dx in bp["w"]:
			var c := at + Vector2i(dx, dy)
			if not world.walkable(c) or world.at(c.x, c.y) != World.T.GRASS or world.buildings.has(c) or world.is_ramp(c) or world.height_at(c) != world.height_at(at):
				return false
			if villagers.any(func(v): return v.tile == c) or npcs.any(func(v): return v.tile == c):
				return false
	return true


## Une ressource disparaît (coupée par un hameau).
func remove_object(p: Vector2i, z: int) -> void:
	var w := layer(z)
	w.objects.erase(p)
	w.set_blocked(p, false)
	var s: Sprite2D = layer_sprites[z].get(p)
	layer_sprites[z].erase(p)
	if s:
		s.queue_free()


# ================================================================ Argent et commerce

func market(h: Dictionary) -> Dictionary:
	if not h.has("market") or int(h["market"].get("day", -1)) != clock.day():
		h["market"] = Data.fresh_market((1 if h.get("city", false) else 0) + int(h["tier"]), clock.day())
	return h["market"]


## Quelqu'un du village est-il sur place (à moins de 10 cases) pour commercer ?
func trader_at(h: Dictionary) -> Villager:
	for v in villagers:
		if v.z == 0 and not v.down and absi(v.tile.x - h["x"]) + absi(v.tile.y - h["y"]) <= 10:
			return v
	return null


## Acheter (n > 0) ou vendre (n < 0) une ressource ou une pièce d'équipement.
func trade(h: Dictionary, what: String, n: int) -> String:
	if h["rel"] <= Data.REL_HOSTILE:
		return "%s refuse de commercer avec vous." % h["name"]
	if trader_at(h) == null:
		return "Personne du village n'est à %s pour commercer." % h["name"]
	var m := market(h)
	var gear := Data.GEAR_VALUE.has(what)
	var base: int = Data.GEAR_VALUE[what] if gear else Data.VALUE[what]
	var rel: float = h["rel"]
	if n > 0:
		var pool: Dictionary = m["gear"] if gear else m["items"]
		n = min(n, int(pool.get(what, 0)))
		if n <= 0:
			return "Plus rien à vendre de ce côté."
		var price := Data.buy_price(base, rel) * n
		if coins < price:
			return "Il vous manque %d pièces." % (price - coins)
		if not gear and space_for(what) < n:
			return "Pas de place au stock."
		coins -= price
		m["coins"] = int(m["coins"]) + price
		pool[what] = int(pool[what]) - n
		if gear:
			armory[what] = armory.get(what, 0) + n
			distribute_gear()
		else:
			stock[what] = stock.get(what, 0) + n
		_trade_goodwill(h, price)
		play_sfx("coins")
		ui.refresh_top()
		return "Acheté : %d %s pour %d pièces." % [n, Data.gear_info(what)["name"] if gear else Data.item_name(what), price]
	n = -n
	if gear:
		return "Le hameau n'achète pas d'équipement."
	var price := Data.sell_price(base, rel) * n
	if int(m["coins"]) < price:
		return "%s n'a plus que %d pièces." % [h["name"], m["coins"]]
	if stock.get(what, 0) < n:
		return "Il vous manque %d %s." % [n - stock.get(what, 0), Data.item_name(what)]
	stock[what] -= n
	coins += price
	m["coins"] = int(m["coins"]) - price
	m["items"][what] = int(m["items"].get(what, 0)) + n
	_trade_goodwill(h, price)
	play_sfx("coins")
	ui.refresh_top()
	return "Vendu : %d %s pour %d pièces." % [n, Data.item_name(what), price]


## Le commerce rapproche : +1 de relation par tranche de 40 pièces échangées (jusqu'à « Amical »).
func _trade_goodwill(h: Dictionary, price: int) -> void:
	h["trade"] = int(h.get("trade", 0)) + price
	while h["trade"] >= 40:
		h["trade"] -= 40
		if h["rel"] < 40.0:
			h["rel"] += 1.0
