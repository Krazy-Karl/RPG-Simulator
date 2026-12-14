extends Node2D
## Scène principale du prototype : carte, villageois, cycle jour/nuit, sons, entrées tactiles.

const NAMES := ["Aline", "Bastien", "Célia", "Dorian", "Elise", "Firmin", "Gaëlle", "Hugo", "Iris", "Jules", "Léna", "Marius"]
const SKINS := ["char-85", "char-97", "char-98", "char-99", "char-100", "char-109", "char-111", "char-112", "char-86", "char-88", "char-96", "char-87"]
const DAY_LEN := 240.0  # secondes réelles par journée
const BUILDS := {
	"hut": {"name": "Cabane", "cost": {"wood": 10}, "tex": "b-hut", "w": 2, "h": 3, "work": 6.0, "desc": "Abrite deux villageois. Un nouveau venu arrive quand elle est finie."},
	"field": {"name": "Champ", "cost": {"wood": 4}, "tex": "b-field", "w": 1, "h": 1, "work": 3.0, "desc": "Donne de la nourriture chaque matin."},
	"stock": {"name": "Réserve", "cost": {"wood": 4, "stone": 6}, "tex": "b-stock", "w": 1, "h": 1, "work": 5.0, "desc": "Un second point de dépôt pour les récoltes."},
}
const ITEM_NAMES := {"wood": "Bois", "stone": "Pierre", "food": "Nourriture"}

var world: World
var ground: TileMapLayer
var things: Node2D  # objets et villageois, triés par profondeur
var obj_sprites := {}
var villagers: Array[Villager] = []
var reserved := {}
var resources := {"wood": 8, "stone": 0, "food": 6}
var built := {}  # Vector2i -> type de bâtiment
var sites := {}  # Vector2i -> {kind, progress, sprite, bar}
var campfire := Vector2i()
var stock := Vector2i()
var time := 0.0
var day := 1
var speed := 1.0

var cam: Camera2D
var shade: CanvasModulate
var fire_light: PointLight2D
var ui: CanvasLayer
var selected: Villager
var follow := false
var build_mode := ""
var ghost: Sprite2D

var music: AudioStreamPlayer
var music_track := ""
var sfx_streams := {}
var sfx_last := {}
var music_on := true
var sfx_on := true

# Entrées tactiles
var touches := {}  # index -> position
var press_pos := Vector2()
var press_time := 0.0
var moved := false
var long_done := false
var pinch_dist := 0.0
var test_mode := false


func _ready() -> void:
	randomize()
	_load_settings()
	test_mode = OS.get_cmdline_user_args().has("--autotest")
	new_map(randi() % 100000 if not test_mode else 11)
	if test_mode:
		var d: Node = load("res://tests/driver.gd").new()
		add_child.call_deferred(d)
		d.ready.connect(d.run)


func new_map(seed_: int) -> void:
	for c in get_children():
		if c.get_script() == null or not str(c.get_script().resource_path).begins_with("res://tests"):
			c.queue_free()
	villagers.clear()
	reserved.clear()
	obj_sprites.clear()
	built.clear()
	sites.clear()
	selected = null
	build_mode = ""
	resources = {"wood": 8, "stone": 0, "food": 6}
	time = 0.0
	day = 1
	world = World.new(seed_)
	_build_ground()

	things = Node2D.new()
	things.y_sort_enabled = true
	add_child(things)
	for p in world.objects:
		_make_object_sprite(p)

	campfire = world.spawn
	stock = world.spawn + Vector2i(2, 0)
	_place_building("campfire", campfire, true)
	_place_building("stock", stock, true)
	_place_building("hut", world.spawn + Vector2i(-3, -1), true)

	var jobs := ["Bûcheron", "Bûcheron", "Tailleur de pierre", "Cueilleur", "Bâtisseur"]
	var names := NAMES.duplicate()
	names.shuffle()
	for i in jobs.size():
		_add_villager(names[i], jobs[i], SKINS[i % SKINS.size()], world.nearest_free(world.spawn + Vector2i(i - 2, 2)))

	shade = CanvasModulate.new()
	add_child(shade)
	fire_light = PointLight2D.new()
	fire_light.texture = preload("res://assets/sprites/light.png")
	fire_light.texture_scale = 1.6
	fire_light.color = Color(1.0, 0.7, 0.35)
	fire_light.position = Villager._px(campfire)
	add_child(fire_light)

	cam = Camera2D.new()
	cam.zoom = Vector2(1.6, 1.6)
	cam.position = Villager._px(world.spawn)
	cam.limit_left = 0
	cam.limit_top = 0
	cam.limit_right = World.W * World.TILE
	cam.limit_bottom = World.H * World.TILE
	add_child(cam)
	cam.make_current()

	ghost = Sprite2D.new()
	ghost.centered = false
	ghost.modulate = Color(0.6, 1, 0.6, 0.6)
	ghost.visible = false
	ghost.z_index = 10
	add_child(ghost)

	ui = preload("res://scripts/ui.gd").new()
	ui.main = self
	add_child(ui)

	music = AudioStreamPlayer.new()
	music.volume_db = -12.0
	music.finished.connect(_on_music_end)
	add_child(music)
	_update_light()
	toast("Bienvenue ! Glissez pour bouger la carte, pincez pour zoomer.")


func _build_ground() -> void:
	var ts := TileSet.new()
	ts.tile_size = Vector2i(World.TILE, World.TILE)
	var src := TileSetAtlasSource.new()
	src.texture = preload("res://assets/sprites/tiles.png")
	src.texture_region_size = Vector2i(World.TILE, World.TILE)
	for i in 13:
		src.create_tile(Vector2i(i, 0))
	ts.add_source(src, 0)
	ground = TileMapLayer.new()
	ground.tile_set = ts
	add_child(ground)
	for y in World.H:
		for x in World.W:
			ground.set_cell(Vector2i(x, y), 0, Vector2i(world.tile_index(x, y), 0))


func _make_object_sprite(p: Vector2i) -> void:
	var o: Dictionary = world.objects[p]
	var s := Sprite2D.new()
	var tex := "rock"
	if o["type"] == "tree":
		tex = ["tree0", "tree2", "treeA0", "treeA2"][(p.x * 7 + p.y * 13) % 4]
	elif o["type"] == "bush":
		tex = "bush" if o["empty_until"] <= time else "bush-empty"
	s.texture = load("res://assets/sprites/%s.png" % tex)
	s.centered = false
	s.position = Vector2(p.x * World.TILE, (p.y + 1) * World.TILE)
	s.offset = Vector2(0, -s.texture.get_height())
	things.add_child(s)
	obj_sprites[p] = s


func _add_villager(n: String, job: String, skin: String, at: Vector2i) -> Villager:
	var v := Villager.new()
	things.add_child(v)
	v.setup(self, n, job, skin, at)
	v.idle_left = randf() * 1.5
	villagers.append(v)
	return v


func _place_building(kind: String, p: Vector2i, done: bool) -> void:
	var tex: String = "b-campfire" if kind == "campfire" else BUILDS[kind]["tex"]
	var w := 1 if kind == "campfire" else int(BUILDS[kind]["w"])
	var s := Sprite2D.new()
	s.texture = load("res://assets/sprites/%s.png" % tex)
	s.centered = false
	s.position = Vector2(p.x * World.TILE, (p.y + 1) * World.TILE)
	s.offset = Vector2(0, -s.texture.get_height())
	things.add_child(s)
	var cells: Array[Vector2i] = []
	for dx in w:
		cells.append(p + Vector2i(dx, 0))
	if kind != "field":
		for c in cells:
			world.buildings[c] = kind
			world.set_blocked(c, true)
	if done:
		built[p] = kind
	else:
		s.modulate = Color(1, 1, 1, 0.45)
		var bar := ProgressBar.new()
		bar.show_percentage = false
		bar.size = Vector2(w * World.TILE, 5)
		bar.position = Vector2(p.x * World.TILE, (p.y + 1) * World.TILE + 2)
		bar.max_value = BUILDS[kind]["work"]
		bar.z_index = 5
		add_child(bar)
		sites[p] = {"kind": kind, "progress": 0.0, "sprite": s, "bar": bar}


# ---------------------------------------------------------------- Règles

func is_night() -> bool:
	var h := hour()
	return h >= 21.0 or h < 6.0


func hour() -> float:
	return fmod(time / DAY_LEN * 24.0 + 7.0, 24.0)


func add_resource(item: String, n: int) -> void:
	resources[item] = resources.get(item, 0) + n
	ui.refresh_top()


func can_afford(cost: Dictionary) -> bool:
	for k in cost:
		if resources.get(k, 0) < cost[k]:
			return false
	return true


func harvest_hit(p: Vector2i) -> void:
	var o = world.objects.get(p)
	if o == null:
		return
	o["left"] -= 1
	if o["left"] > 0:
		return
	if o["type"] == "bush":
		# Le buisson repousse au bout d'une journée.
		o["left"] = World.HARVEST["bush"]["left"]
		o["empty_until"] = time + DAY_LEN
		obj_sprites[p].texture = preload("res://assets/sprites/bush-empty.png")
		reserved.erase(p)
		return
	world.objects.erase(p)
	world.set_blocked(p, false)
	reserved.erase(p)
	var s: Sprite2D = obj_sprites.get(p)
	obj_sprites.erase(p)
	if s:
		var tw := create_tween()
		tw.tween_property(s, "modulate:a", 0.0, 0.4)
		tw.tween_callback(s.queue_free)


func site_for(v: Villager) -> Vector2i:
	if sites.is_empty():
		return Vector2i(-1, -1)
	# Le bâtisseur s'en occupe en priorité ; les autres aident s'il n'y a qu'un chantier proche.
	if v.job != "Bâtisseur" and sites.size() < 2 and _has_builder():
		return Vector2i(-1, -1)
	var best := Vector2i(-1, -1)
	var bd := INF
	for p in sites:
		var d := Vector2(p).distance_to(Vector2(v.tile))
		if d < bd:
			bd = d
			best = p
	return best


func _has_builder() -> bool:
	for v in villagers:
		if v.job == "Bâtisseur":
			return true
	return false


func build_progress(p: Vector2i, amount: float) -> bool:
	if not sites.has(p):
		return true
	var s: Dictionary = sites[p]
	s["progress"] += amount
	s["bar"].value = s["progress"]
	if s["progress"] < BUILDS[s["kind"]]["work"]:
		return false
	s["sprite"].modulate = Color.WHITE
	s["bar"].queue_free()
	sites.erase(p)
	built[p] = s["kind"]
	play_sfx("confirm", Villager._px(p))
	toast("%s terminée !" % BUILDS[s["kind"]]["name"] if s["kind"] != "field" else "Champ terminé !")
	if s["kind"] == "hut":
		var used := {}
		for v in villagers:
			used[v.vname] = true
		var free := NAMES.filter(func(n): return not used.has(n))
		if not free.is_empty():
			var v := _add_villager(free[0], ["Bûcheron", "Cueilleur", "Tailleur de pierre"][villagers.size() % 3], SKINS[villagers.size() % SKINS.size()], world.nearest_free(p + Vector2i(0, 1)))
			toast("%s s'installe au village (%s)." % [v.vname, v.job])
	ui.refresh_top()
	return true


func start_build(kind: String) -> void:
	build_mode = kind
	ghost.texture = load("res://assets/sprites/%s.png" % BUILDS[kind]["tex"])
	ghost.offset = Vector2(0, -ghost.texture.get_height())
	ghost.visible = false
	ui.show_build_hint(BUILDS[kind]["name"])


func cancel_build() -> void:
	build_mode = ""
	ghost.visible = false
	ui.hide_build_hint()


func _try_place(p: Vector2i) -> void:
	var b: Dictionary = BUILDS[build_mode]
	for dx in b["w"]:
		var c := p + Vector2i(dx, 0)
		if not world.walkable(c) or world.at(c.x, c.y) != World.T.GRASS and world.at(c.x, c.y) != World.T.SAND:
			play_sfx("error", Vector2.ZERO, true)
			toast("Impossible de construire ici.")
			return
	if not can_afford(b["cost"]):
		play_sfx("error", Vector2.ZERO, true)
		toast("Pas assez de ressources.")
		cancel_build()
		return
	for k in b["cost"]:
		resources[k] -= b["cost"][k]
	_place_building(build_mode, p, false)
	play_sfx("build", Villager._px(p))
	toast("Chantier posé : %s." % b["name"])
	ui.refresh_top()
	cancel_build()


# ---------------------------------------------------------------- Boucle

func _process(delta: float) -> void:
	var dt := delta * speed
	var before := is_night()
	time += dt
	var d := int(floor((time / DAY_LEN * 24.0 + 7.0) / 24.0)) + 1
	if d != day:
		day = d
		_new_day()
	if before != is_night():
		toast("La nuit tombe : les villageois rentrent au camp." if is_night() else "Le jour se lève.")
	_update_light()
	_update_music()
	# Repousse des buissons
	for p in obj_sprites:
		var o = world.objects.get(p)
		if o and o["type"] == "bush" and o["empty_until"] > 0.0 and o["empty_until"] <= time:
			o["empty_until"] = 0.0
			obj_sprites[p].texture = preload("res://assets/sprites/bush.png")
	# Appui long
	if touches.size() == 1 and not moved and not long_done and Time.get_ticks_msec() / 1000.0 - press_time > 0.55:
		long_done = true
		_long_press(press_pos)
	if follow and is_instance_valid(selected):
		cam.position = cam.position.lerp(selected.position, 0.15)
	_clamp_cam()
	if Engine.get_process_frames() % 15 == 0:
		ui.refresh_top()
		ui.refresh_card()


func _new_day() -> void:
	var fields := 0
	for p in built:
		if built[p] == "field":
			fields += 1
	var eat := villagers.size()
	resources["food"] += fields * 3
	resources["food"] -= eat
	var msg := "Jour %d. Les villageois mangent %d nourriture" % [day, eat]
	if fields > 0:
		msg += ", les champs en donnent %d" % (fields * 3)
	if resources["food"] < 0:
		resources["food"] = 0
		msg += ". Il manque de la nourriture !"
	toast(msg + ".")
	ui.refresh_top()


func _update_light() -> void:
	var h := hour()
	# Jour clair, crépuscule orangé, nuit bleutée
	var c := Color(1, 1, 1)
	if h >= 21.0 or h < 5.0:
		c = Color(0.32, 0.36, 0.55)
	elif h < 7.0:
		c = Color(0.32, 0.36, 0.55).lerp(Color(1, 0.92, 0.85), (h - 5.0) / 2.0)
	elif h >= 18.0:
		c = Color(1, 1, 1).lerp(Color(1, 0.7, 0.5), clamp((h - 18.0) / 1.5, 0.0, 1.0))
		if h >= 19.5:
			c = Color(1, 0.7, 0.5).lerp(Color(0.32, 0.36, 0.55), (h - 19.5) / 1.5)
	shade.color = c
	fire_light.energy = 0.8 if is_night() else 0.25 if h >= 18.0 or h < 7.0 else 0.0
	fire_light.texture_scale = 1.6 + sin(time * 9.0) * 0.04


# ---------------------------------------------------------------- Sons

func play_sfx(id: String, at: Vector2, ui_sound := false) -> void:
	if not sfx_on or test_mode:
		return
	var now := Time.get_ticks_msec()
	if now - int(sfx_last.get(id, 0)) < 90:
		return
	sfx_last[id] = now
	if not sfx_streams.has(id):
		sfx_streams[id] = load("res://assets/audio/sfx/%s.mp3" % id)
	if ui_sound:
		var p := AudioStreamPlayer.new()
		p.stream = sfx_streams[id]
		p.volume_db = -6.0
		p.finished.connect(p.queue_free)
		add_child(p)
		p.play()
		return
	var p2 := AudioStreamPlayer2D.new()
	p2.stream = sfx_streams[id]
	p2.position = at
	p2.max_distance = 700.0
	p2.volume_db = -4.0
	p2.finished.connect(p2.queue_free)
	add_child(p2)
	p2.play()


func _update_music() -> void:
	if not music_on or test_mode:
		if music.playing:
			music.stop()
		music_track = ""
		return
	var want := "night" if is_night() else ("day1" if music_track != "day2" else "day2")
	if want == "night" and music_track != "night" or want != "night" and music_track == "night" or music_track == "":
		_play_track(want)


func _play_track(id: String) -> void:
	music_track = id
	var s: AudioStreamMP3 = load("res://assets/audio/music/%s.mp3" % id)
	s.loop = id == "night"
	music.stream = s
	music.volume_db = -40.0
	music.play()
	create_tween().tween_property(music, "volume_db", -12.0, 2.0)


func _on_music_end() -> void:
	if music_track == "day1" or music_track == "day2":
		_play_track("day2" if music_track == "day1" else "day1")


func set_music(on: bool) -> void:
	music_on = on
	_save_settings()


func set_sfx(on: bool) -> void:
	sfx_on = on
	_save_settings()


func _load_settings() -> void:
	var cf := ConfigFile.new()
	if FileAccess.file_exists("user://settings.cfg") and cf.load("user://settings.cfg") == OK:
		music_on = cf.get_value("audio", "music", true)
		sfx_on = cf.get_value("audio", "sfx", true)


func _save_settings() -> void:
	var cf := ConfigFile.new()
	cf.set_value("audio", "music", music_on)
	cf.set_value("audio", "sfx", sfx_on)
	cf.save("user://settings.cfg")


# ---------------------------------------------------------------- Retours visuels

func toast(msg: String) -> void:
	if ui:
		ui.toast(msg)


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


# ---------------------------------------------------------------- Entrées

func screen_to_world(p: Vector2) -> Vector2:
	return get_viewport().get_canvas_transform().affine_inverse() * p


func _unhandled_input(e: InputEvent) -> void:
	if ui and ui.is_modal_open():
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
				# On reprend le glissement avec le doigt restant sans sauter.
				press_pos = touches.values()[0]
	elif e is InputEventScreenDrag:
		if not touches.has(e.index):
			return
		touches[e.index] = e.position
		if touches.size() == 1:
			if not moved and e.position.distance_to(press_pos) > 12.0:
				moved = true
				follow = false
			if moved:
				cam.position -= e.relative / cam.zoom
		elif touches.size() >= 2:
			var d := _pinch_distance()
			if pinch_dist > 0.0 and d > 0.0:
				var mid := _pinch_mid()
				_zoom_at(d / pinch_dist, mid)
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
	var after := screen_to_world(screen_pos)
	cam.position += before - after


func _clamp_cam() -> void:
	var view := get_viewport_rect().size / cam.zoom
	var w := World.W * World.TILE
	var h := World.H * World.TILE
	cam.position.x = clamp(cam.position.x, min(view.x / 2, w / 2.0), max(w - view.x / 2, w / 2.0))
	cam.position.y = clamp(cam.position.y, min(view.y / 2, h / 2.0), max(h - view.y / 2, h / 2.0))


func _villager_at(wp: Vector2) -> Villager:
	var best: Villager = null
	var bd := 22.0
	for v in villagers:
		var d := v.position.distance_to(wp + Vector2(0, 4))
		if d < bd:
			bd = d
			best = v
	return best


func _tap(sp: Vector2) -> void:
	var wp := screen_to_world(sp)
	var t := Vector2i(floor(wp.x / World.TILE), floor(wp.y / World.TILE))
	if build_mode != "":
		_try_place(t)
		return
	var v := _villager_at(wp)
	if v:
		select(v)
		return
	if is_instance_valid(selected):
		if world.walkable(t):
			selected.command_move(t)
			play_sfx("click", Vector2.ZERO, true)
			toast("%s se rend là-bas." % selected.vname)
		else:
			select(null)
		return


func select(v: Villager) -> void:
	if is_instance_valid(selected):
		selected.set_selected(false)
	selected = v
	follow = false
	if v:
		v.set_selected(true)
		play_sfx("click", Vector2.ZERO, true)
	ui.refresh_card()


func focus_on(v: Villager) -> void:
	select(v)
	cam.position = v.position
	follow = true


func _long_press(sp: Vector2) -> void:
	var wp := screen_to_world(sp)
	var t := Vector2i(floor(wp.x / World.TILE), floor(wp.y / World.TILE))
	var v := _villager_at(wp)
	if v:
		ui.info("%s" % v.vname, "%s\n%s\nSac : %d / %d" % [v.job, v.thought, v.carried(), Villager.BAG])
		return
	var o = world.objects.get(t)
	if o:
		var h: Dictionary = World.HARVEST[o["type"]]
		var nm: String = {"tree": "Arbre", "rock": "Rocher", "bush": "Buisson de baies"}[o["type"]]
		var txt := "Donne : %s\nEncore %d récolte(s)" % [ITEM_NAMES[h["item"]], o["left"]]
		if o["empty_until"] > time:
			txt = "Vide : les baies repoussent demain."
		ui.info(nm, txt)
		return
	var b = world.buildings.get(t)
	if b:
		ui.info("Feu de camp" if b == "campfire" else BUILDS[b]["name"], "Le cœur du camp." if b == "campfire" else BUILDS[b]["desc"])
		return
	var tname: String = ["Herbe", "Sable", "Eau", "Rocaille", "Montagne"][world.at(t.x, t.y)]
	ui.info(tname, "Case %d, %d" % [t.x, t.y])
