class_name Villager
extends Node2D
## Un villageois : besoins (faim, énergie, santé), sac, compétences, file d'ordres et travail autonome.

const SPEED := 64.0  # pixels par seconde à x1
const EAT_BELOW := 35.0
const SLEEP_BELOW := 25.0

var game: Node
# Données sauvegardées
var id := 0
var vname := ""
var gender := "m"
var skin := "char-85"
var hero := false
var occupation := "free"
var skills := {}
var hunger := 100.0
var energy := 100.0
var health := 100.0
var inv := Inventory.new()
var queue: Array = []  # ordres du joueur : {kind, at, id?}
var tile := Vector2i()
var z := 0  # 0 surface, 1 sous-sol
var weapon := ""
var armor := ""
var bag_gear := ""
var weapon_wear := 100.0
var armor_wear := 100.0
var gear_lock := false
var down := false
var down_left := 0.0  # minutes de jeu avant de se relever
var grace := 0.0  # minutes de jeu de répit après s'être relevé

# État courant (non sauvegardé)
var task := {}
var path: Array[Vector2i] = []
var timer := 0.0
var sleeping := false
var fight_cd := 0.0
var flee_cd := 0.0
var thought := "Se repose"
var cant_reach := {}  # bêtes hors d'atteinte (falaise, eau) : id -> minute de jeu jusqu'à laquelle on l'ignore
var selected := false

var sprite: Sprite2D
var label: Label
var ring: Sprite2D
var zz: Label
var bars: Node2D
var bob := 0.0


func _ready() -> void:
	ring = Sprite2D.new()
	ring.texture = preload("res://assets/sprites/ui-inset.png")
	ring.scale = Vector2(0.28, 0.12)
	ring.position = Vector2(0, 12)
	ring.modulate = Color(1, 0.85, 0.3, 0.9)
	ring.visible = false
	add_child(ring)
	sprite = Sprite2D.new()
	sprite.texture = load("res://assets/sprites/%s.png" % skin)
	sprite.offset = Vector2(0, -4)
	add_child(sprite)
	label = _small_label(vname, Vector2(-40, -30))
	if hero:
		label.add_theme_color_override("font_color", Color(1, 0.85, 0.4))
	zz = _small_label("z", Vector2(10, -20))
	zz.size = Vector2(20, 12)
	zz.visible = false
	bars = Node2D.new()
	bars.position = Vector2(-11, 13)
	bars.visible = false
	add_child(bars)
	for i in 3:
		var bg := ColorRect.new()
		bg.color = Color(0, 0, 0, 0.6)
		bg.size = Vector2(22, 3)
		bg.position = Vector2(0, i * 3.5)
		bars.add_child(bg)
		var fill := ColorRect.new()
		fill.color = [Color(0.9, 0.25, 0.2), Color(0.95, 0.65, 0.2), Color(0.35, 0.6, 1.0)][i]
		fill.size = Vector2(22, 3)
		fill.position = Vector2(0, i * 3.5)
		fill.name = "f%d" % i
		bars.add_child(fill)
	position = px(tile)


func _small_label(t: String, at: Vector2) -> Label:
	var l := Label.new()
	l.text = t
	l.add_theme_font_size_override("font_size", 9)
	l.add_theme_color_override("font_outline_color", Color(0, 0, 0, 0.85))
	l.add_theme_constant_override("outline_size", 3)
	l.position = at
	l.size = Vector2(80, 12)
	l.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	l.texture_filter = CanvasItem.TEXTURE_FILTER_LINEAR
	add_child(l)
	return l


func _w() -> World:
	return game.layer(z)


static func px(p: Vector2i) -> Vector2:
	return Vector2(p.x * Data.TILE + Data.TILE / 2, p.y * Data.TILE + Data.TILE / 2)


# ---------------------------------------------------------------- Sauvegarde

func to_data() -> Dictionary:
	return {"id": id, "name": vname, "gender": gender, "skin": skin, "hero": hero, "occupation": occupation, "skills": skills,
		"hunger": hunger, "energy": energy, "health": health, "inv": inv.to_data(),
		"queue": queue.filter(func(o): return o["kind"] != "attack").map(func(o): return {"kind": o["kind"], "x": o["at"].x, "y": o["at"].y, "id": o.get("id", 0), "z": o.get("z", 0)}),
		"x": tile.x, "y": tile.y, "z": z, "sleeping": sleeping, "weapon": weapon, "armor": armor, "bag": bag_gear,
		"ww": weapon_wear, "aw": armor_wear, "lock": gear_lock, "down": down, "down_left": down_left}


func from_data(d: Dictionary) -> void:
	id = int(d["id"])
	vname = d["name"]
	gender = d.get("gender", "m")
	skin = d["skin"]
	hero = d.get("hero", false)
	occupation = d.get("occupation", "free")
	skills = d.get("skills", {})
	hunger = d["hunger"]
	energy = d["energy"]
	health = d["health"]
	inv.from_data(d["inv"])
	queue = d.get("queue", []).map(func(o): return {"kind": o["kind"], "at": Vector2i(int(o["x"]), int(o["y"])), "id": int(o.get("id", 0)), "z": int(o.get("z", 0))})
	tile = Vector2i(int(d["x"]), int(d["y"]))
	z = int(d.get("z", 0))
	sleeping = d.get("sleeping", false)
	weapon = d.get("weapon", "")
	armor = d.get("armor", "")
	bag_gear = d.get("bag", "")
	weapon_wear = d.get("ww", 100.0)
	armor_wear = d.get("aw", 100.0)
	gear_lock = d.get("lock", false)
	down = d.get("down", false)
	down_left = d.get("down_left", 0.0)
	_resize_bag()


# ---------------------------------------------------------------- Compétences

func level(skill: String) -> int:
	return Data.level_of(skills.get(skill, 0.0))


func gain_xp(skill: String, amount: float, rank := 1) -> void:
	var before := level(skill)
	skills[skill] = skills.get(skill, 0.0) + amount * Data.xp_factor(before, rank)
	var after := level(skill)
	if after > before:
		game.log_msg("%s passe niveau %d en %s." % [vname, after, Data.SKILLS[skill]], "levelup")


## Vitesse de travail (compétence, fatigue et faim).
func work_speed(skill: String) -> float:
	var s := 1.0 + Data.BONUS_PER_LEVEL * level(skill)
	return s * (0.7 if weak() else 1.0)


func weak() -> bool:
	return hunger <= 0.0 or energy < 10.0


func set_selected(on: bool) -> void:
	selected = on
	if ring:
		ring.visible = on


# ---------------------------------------------------------------- Combat et blessures

func sheltered() -> bool:
	return sleeping and not game.bed_of(self).is_empty()


func weapon_stats() -> Dictionary:
	return Data.WEAPONS[weapon] if weapon != "" else Data.UNARMED


func _resize_bag() -> void:
	var size := 8 + (int(Data.BAGS[bag_gear]["slots"]) if bag_gear != "" else 0)
	if inv.slots.size() == size:
		return
	var overflow := []
	while inv.slots.size() > size:
		var sl = inv.slots.pop_back()
		if sl != null:
			overflow.append(sl)
	while inv.slots.size() < size:
		inv.slots.append(null)
	for sl in overflow:
		var left := inv.add(sl["item"], sl["n"])
		if left > 0 and game:
			game.stock[sl["item"]] = game.stock.get(sl["item"], 0) + left


func set_bag(id: String) -> void:
	bag_gear = id
	_resize_bag()


## Combat automatique : se défendre (ou fuir vers le feu sans arme). Renvoie vrai s'il frappe.
func _combat(dt: float) -> bool:
	var w := weapon_stats()
	var target = task.get("beast") if task.get("kind", "") == "attack" else null
	var foe: Beast = game.beast_near(tile, int(w["range"]), target, z)
	if foe == null:
		return false
	var hurt_bad := health < 30.0
	if foe.kind != "deer" and foe != target and (weapon == "" or hurt_bad):
		if flee_cd <= 0.0 and task.get("kind", "") != "flee" and task.get("kind", "") != "layer":
			flee_cd = 4.0
			_drop_task()
			if z == 1:
				if _go_layer(0):
					task["flee"] = true
					thought = "Fuit vers la sortie !"
				return false
			var spot: Vector2i = game.fire_spot(self)
			if _go({"kind": "flee"}, spot):
				thought = "Fuit vers le feu !"
				if randf() < 0.3:
					game.toast("%s fuit : il lui faut une arme !" % vname if weapon == "" else "%s, blessé, se replie vers le feu." % vname)
		return false
	fight_cd -= dt * (0.7 if weak() else 1.0)
	sprite.flip_h = foe.tile.x < tile.x
	thought = "Se bat contre un %s" % Beast.STATS[foe.kind]["name"].to_lower()
	if fight_cd > 0.0:
		return true
	fight_cd = w["cd"]
	var dmg: float = w["dmg"] * (1.0 + Data.BONUS_PER_LEVEL * level("combat"))
	if int(w["range"]) > 1:
		game.shoot_fx(position, foe.position)
		game.play_sfx("swing2", position)
	else:
		game.play_sfx("swing", position)
		var tw := create_tween()
		tw.tween_property(sprite, "position:x", 4.0 * (-1.0 if sprite.flip_h else 1.0), 0.08)
		tw.tween_property(sprite, "position:x", 0.0, 0.1)
	foe.hurt(dmg, self)
	gain_xp("combat", 2.0, 2)
	if weapon != "":
		weapon_wear -= 0.5
		if weapon_wear <= 0.0:
			game.log_msg("%s : %s cassé !" % [vname, Data.WEAPONS[weapon]["name"]], "error")
			weapon = ""
			weapon_wear = 100.0
			game.distribute_gear()
	return true


func hurt(n: float, by: String) -> void:
	var mult := 1.0
	if armor != "":
		mult -= Data.ARMORS[armor]["armor"]
		armor_wear -= 0.8
		if armor_wear <= 0.0:
			game.log_msg("%s : %s hors d'usage !" % [vname, Data.ARMORS[armor]["name"]], "error")
			armor = ""
			armor_wear = 100.0
			game.distribute_gear()
	health = max(-50.0 if down else 0.0, health - n * mult)
	if sleeping and game.bed_of(self).is_empty():
		_wake()
		energy = max(energy, 10.0)  # sursaut : de quoi se défendre
	if sprite:
		sprite.modulate = Color(1, 0.45, 0.45)
		create_tween().tween_property(sprite, "modulate", Color.WHITE, 0.15)
	game.play_sfx("hurt", position)
	if down and health <= -50.0:
		game.kill(self, ", tué par %s" % by if gender == "m" else ", tuée par %s" % by)
	elif not down and health <= 0.0:
		_fall("est à terre, mordu par %s" % by)


## Tomber inconscient (comme dans Kenshi) : les compagnons ont un peu de temps pour le sauver.
func _fall(how: String) -> void:
	down = true
	down_left = 60.0
	_drop_task()
	if sleeping:
		_wake()
	game.release_bed(self)
	sprite.rotation = PI / 2.0
	thought = "Inconscient"
	game.log_msg("%s %s ! Éloignez les ennemis, sinon %s mourra." % [vname, how, "il" if gender == "m" else "elle"], "hurt")


func _get_up() -> void:
	down = false
	health = max(health, 10.0)
	grace = 30.0
	sprite.rotation = 0.0
	thought = "Reprend connaissance"
	game.log_msg("%s reprend connaissance." % vname)


func _chase(dt: float) -> void:
	var b = task.get("beast")
	if b == null or not is_instance_valid(b) or b.dead:
		if task.get("from_queue", false) and not queue.is_empty():
			queue.pop_front()
		_drop_task()
		timer = 0.3
		return
	fight_cd = max(fight_cd - dt, 0.0)
	timer -= dt
	if timer <= 0.0 or path.is_empty():
		timer = 0.5
		if b.z != z:
			_fail("La bête est hors d'atteinte")
			return
		path = _w().path_next_to(tile, b.tile)
		if path.is_empty() and max(absi(b.tile.x - tile.x), absi(b.tile.y - tile.y)) > int(weapon_stats()["range"]):
			task["miss"] = task.get("miss", 0) + 1
			if task["miss"] >= 4:
				# Hors d'atteinte (falaise, eau) : on laisse tomber un moment.
				cant_reach[b.get_instance_id()] = game.clock.minutes + 120.0
				_fail("Hors d'atteinte")
				return
		else:
			task["miss"] = 0
		if path.size() > 0 and path[0] == tile:
			path.pop_front()
	if not path.is_empty():
		_walk(dt)


# ---------------------------------------------------------------- Ordres

func order(o: Dictionary, append := false) -> void:
	if not append:
		queue.clear()
		_drop_task()
	queue.append(o)
	if sleeping:
		_wake()


func clear_orders() -> void:
	queue.clear()
	_drop_task()


func _drop_task() -> void:
	if task.has("reserve"):
		game.reserved.erase(task["reserve"])
	task = {}
	path.clear()
	timer = 0.0
	sprite.rotation = 0.0 if sprite else 0.0


func _wake() -> void:
	sleeping = false
	sprite.rotation = 0.0
	sprite.position.y = 0.0
	game.release_bed(self)
	zz.visible = false


# ---------------------------------------------------------------- Boucle

func step(dt: float, game_min: float) -> void:
	# Besoins (en minutes de jeu)
	hunger = max(0.0, hunger - game_min * 100.0 / 2160.0)
	if sleeping:
		var rate := 100.0 / (8.0 * 60.0) if game.bed_of(self) else 100.0 / (12.0 * 60.0)
		energy = min(100.0, energy + game_min * rate)
	else:
		energy = max(0.0, energy - game_min * 100.0 / (18.0 * 60.0))
	if hunger <= 0.0:
		health -= game_min * 100.0 / (12.0 * 60.0)
		if down and health <= -50.0:
			game.kill(self, " de faim")
			return
		if not down and health <= 0.0:
			_fall("s'effondre, affamé" if gender == "m" else "s'effondre, affamée")
	elif health < 100.0:
		health = min(100.0, health + game_min * 100.0 / (24.0 * 60.0))
	if grace > 0.0:
		grace -= game_min
	flee_cd -= dt

	bob += dt
	zz.visible = sleeping
	if down:
		down_left -= game_min
		if health >= 15.0 or (down_left <= 0.0 and health >= 0.0):
			_get_up()
		return
	if sleeping:
		zz.visible = true
		zz.position.y = -20 - fmod(bob * 6.0, 6.0)
		sprite.rotation = -PI / 2.0
		sprite.position.y = 6.0
		if energy >= 100.0 or (not game.clock.is_night() and energy >= 70.0) or (hunger < 15.0 and game.food_available()):
			_wake()
		return

	if _combat(dt):
		return
	if task.get("kind", "") == "attack":
		_chase(dt)
		return
	if task.is_empty():
		timer -= dt
		if timer <= 0.0:
			_decide()
		return
	if not path.is_empty():
		_walk(dt)
		return
	_act(dt)


func _walk(dt: float) -> void:
	if path[0] == tile:
		path.pop_front()
		if path.is_empty():
			return
	var next: Vector2i = path[0]
	if (not _w().walkable(next) and next != task.get("stand", Vector2i(-99, -99))) or not _w().can_step(tile, next):
		# Le chemin est coupé (bâtiment posé entre-temps) : on recalcule.
		path = _w().path(tile, task.get("stand", tile))
		if path.is_empty():
			_fail("Chemin bloqué")
		return
	var goal := px(next)
	var step_len := SPEED * dt * (0.7 if weak() else 1.0)
	var d := goal - position
	if d.x != 0.0:
		sprite.flip_h = d.x < 0.0
	sprite.position.y = -abs(sin(bob * 10.0)) * 2.0
	if d.length() <= step_len:
		position = goal
		tile = next
		path.pop_front()
		if path.is_empty():
			sprite.position.y = 0.0
	else:
		position += d.normalized() * step_len


func _fail(why: String) -> void:
	thought = why
	if not task.is_empty() and task.get("from_queue", false) and not queue.is_empty():
		queue.pop_front()
	_drop_task()
	timer = 1.0


func _go(t: Dictionary, stand: Vector2i) -> bool:
	t["stand"] = stand
	task = t
	if stand == tile:
		path.clear()
		return true
	path = _w().path(tile, stand)
	if path.is_empty():
		task = {}
		return false
	return true


## Aller à côté d'une cible (ressource, roche, tanière) : la case voisine atteignable la plus proche.
func _go_next_to(t: Dictionary, target: Vector2i) -> bool:
	var p := _w().path_next_to(tile, target)
	if p.is_empty():
		return false
	t["stand"] = p.back()
	task = t
	path = p
	return true


## Rejoindre l'autre couche par une entrée (mine ou grotte) d'où la cible est atteignable.
func _go_layer(tz: int, goal := Vector2i(-1, -1), from_queue := false) -> bool:
	var ent: Array = game.entrances()
	if ent.is_empty():
		thought = "Il faut une entrée de mine ou de grotte"
		if from_queue:
			game.toast("Il faut une entrée de mine ou une grotte pour descendre.")
		return false
	if goal.x >= 0:
		var dest: World = game.layer(tz)
		ent = ent.filter(func(e): return dest.walkable(e) and (not dest.path(e, goal).is_empty() or not dest.path_next_to(e, goal).is_empty()))
		if ent.is_empty():
			if from_queue:
				game.toast("Inaccessible depuis les entrées : creusez une galerie.")
			return false
	ent.sort_custom(func(a, b): return Vector2(a).distance_squared_to(Vector2(tile)) < Vector2(b).distance_squared_to(Vector2(tile)))
	for e in ent:
		if _go({"kind": "layer", "to": tz, "from_queue": from_queue}, e):
			thought = "Descend à la mine" if tz == 1 else "Remonte à la surface"
			return true
	if from_queue:
		game.toast("Chemin bloqué jusqu'à l'entrée.")
	return false


# ---------------------------------------------------------------- Décision

func _decide() -> void:
	var night: bool = game.clock.is_night()
	if z == 1:
		_decide_under(night)
		return
	# 1. Manger
	if hunger < EAT_BELOW:
		if _eat_from_bag():
			return
		var store: Dictionary = game.nearest_store(tile, "food")
		if not store.is_empty() and game.food_available():
			if _go({"kind": "eat", "id": store["id"]}, game.stand_near(store, tile)):
				thought = "Va manger"
				return
	# 2. Dormir
	if energy < 10.0 or (night and energy < SLEEP_BELOW):
		_go_sleep()
		return
	# 3. Ordres du joueur
	while not queue.is_empty():
		if _start_order(queue[0]):
			return
		queue.pop_front()
	# 4. Sac plein, ou rentrer le soir avec sa récolte
	if inv.is_full() or (night and not inv.is_empty() and game.has_room_for_bag(inv)):
		if _go_deposit():
			return
	# 5. Travail selon l'occupation
	if _autonomous(night):
		return
	# 6. Rien à faire : on attend près du feu
	_idle(night)


## Sous terre : on y reste pour un ordre ou pour miner, sinon on remonte (manger, dormir, déposer).
func _decide_under(night: bool) -> void:
	if hunger < EAT_BELOW:
		_eat_from_bag()
	var must_up := hunger < EAT_BELOW or energy < 10.0 or (night and energy < SLEEP_BELOW) or inv.is_full()
	if not must_up:
		while not queue.is_empty():
			if _start_order(queue[0]):
				return
			queue.pop_front()
		if not night and _autonomous_under():
			return
	if not _go_layer(0):
		thought = "Coincé sous terre"
		timer = 3.0


func _autonomous_under() -> bool:
	if occupation != "stone" and not (occupation == "free" and game.needed_resources().has("rock")):
		return false
	var w := _w()
	for kind in ["iron", "gold"]:
		if not game.wants_more(kind):
			continue
		var found: Dictionary = w.nearest_resource(tile, [kind], game.reserved, 2500)
		if not found.is_empty():
			game.reserved[found["target"]] = self
			if _go_next_to({"kind": "harvest", "target": found["target"], "reserve": found["target"]}, found["target"]):
				thought = Data.HARVEST[kind]["verb"]
				return true
			game.reserved.erase(found["target"])
	if game.wants_more("rock"):
		var wall: Dictionary = w.nearest_wall(tile, game.reserved, 1500)
		if not wall.is_empty():
			game.reserved[wall["target"]] = self
			if _go_next_to({"kind": "dig", "target": wall["target"], "reserve": wall["target"]}, wall["target"]):
				thought = "Creuse une galerie"
				return true
			game.reserved.erase(wall["target"])
	return false


## Plus de rochers : le mineur descend à la mine (filons, galeries), sinon il creuse la montagne.
func _stone_fallback() -> bool:
	var u: World = game.under
	for e in game.entrances():
		if not u.walkable(e):
			continue
		var ore := false
		for kind in ["iron", "gold"]:
			if game.wants_more(kind) and not u.nearest_resource(e, [kind], game.reserved, 2500).is_empty():
				ore = true
		if ore or not u.nearest_wall(e, game.reserved, 600).is_empty():
			if _go_layer(1):
				return true
	var wall: Dictionary = _w().nearest_wall(tile, game.reserved, 2500)
	if wall.is_empty() or Vector2(wall["target"]).distance_to(Vector2(game.camp_center())) > 32:
		return false
	game.reserved[wall["target"]] = self
	if _go_next_to({"kind": "dig", "target": wall["target"], "reserve": wall["target"]}, wall["target"]):
		thought = "Creuse la montagne"
		return true
	game.reserved.erase(wall["target"])
	return false


func _eat_from_bag() -> bool:
	var ate := false
	for it in ["meal", "food"]:
		while hunger < 80.0 and inv.count(it) > 0:
			inv.remove(it, 1)
			hunger = min(100.0, hunger + (45.0 if it == "meal" else 20.0))
			ate = true
	if ate:
		thought = "Mange un morceau"
		timer = 1.0
	return ate


func _go_sleep() -> void:
	var bed: Dictionary = game.claim_bed(self)
	if not bed.is_empty():
		if _go({"kind": "sleep", "id": bed["id"]}, game.stand_near(bed, tile)):
			thought = "Va se coucher"
			return
		game.release_bed(self)
	var spot: Vector2i = game.fire_spot(self)
	if _go({"kind": "sleep", "id": 0}, spot):
		thought = "Va dormir près du feu"
	else:
		sleeping = true


func _go_deposit() -> bool:
	var store: Dictionary = game.nearest_store_for_bag(tile, inv)
	if store.is_empty():
		return false
	if _go({"kind": "deposit", "id": store["id"]}, game.stand_near(store, tile)):
		thought = "Rapporte au stock"
		return true
	return false


func _start_order(o: Dictionary) -> bool:
	# L'ordre vise l'autre couche : on passe d'abord par une entrée.
	var oz: int = int(o.get("z", 0))
	if o["kind"] == "attack":
		var bst = o.get("beast")
		oz = bst.z if bst != null and is_instance_valid(bst) else z
	if oz != z:
		var goal: Vector2i = o.get("at", Vector2i(-1, -1))
		if o["kind"] == "attack":
			goal = o["beast"].tile
		return _go_layer(oz, goal if o["kind"] in ["move", "harvest", "dig", "attack"] else Vector2i(-1, -1), true)
	match o["kind"]:
		"move":
			var to: Vector2i = _w().nearest_free(o["at"])
			if _go({"kind": "move", "from_queue": true}, to):
				thought = "Se déplace"
				return true
			game.toast("%s ne peut pas aller là (eau, falaise, roche…)." % vname)
		"harvest":
			var obj = _w().objects.get(o["at"])
			if not World.harvestable(obj):
				return false
			if inv.is_full():
				return _go_deposit() if z == 0 else _go_layer(0)
			game.reserved[o["at"]] = self
			if _go_next_to({"kind": "harvest", "target": o["at"], "reserve": o["at"], "from_queue": true}, o["at"]):
				thought = "Va récolter"
				return true
			game.reserved.erase(o["at"])
			game.toast("%s : ressource inaccessible (falaise, forêt…)." % vname)
		"dig":
			var w := _w()
			if w.at(o["at"].x, o["at"].y) != World.T.MOUNTAIN:
				return false
			if inv.space("stone") < 3:
				return _go_deposit() if z == 0 else _go_layer(0)
			game.reserved[o["at"]] = self
			if _go_next_to({"kind": "dig", "target": o["at"], "reserve": o["at"], "from_queue": true}, o["at"]):
				thought = "Creuse la roche"
				return true
			game.reserved.erase(o["at"])
			game.toast("%s : roche inaccessible." % vname)
		"build":
			var b: Dictionary = game.buildings.get(o.get("id", 0), {})
			if b.is_empty() or b["built"]:
				return false
			return _start_build(b, true)
		"attack":
			var beast = o.get("beast")
			if beast == null or not is_instance_valid(beast) or beast.dead:
				return false
			task = {"kind": "attack", "beast": beast, "from_queue": true}
			timer = 0.0
			thought = "Attaque"
			return true
		"raid":
			var den: Dictionary = game.den_by_id(o.get("id", 0))
			if den.is_empty():
				return false
			if _go_next_to({"kind": "raid", "id": den["id"], "from_queue": true}, Vector2i(den["x"], den["y"])):
				thought = "Va détruire la tanière"
				return true
	return false


func _autonomous(night: bool) -> bool:
	if occupation == "wait":
		return false
	if occupation == "guard" or occupation == "hunt":
		if weapon == "":
			thought = "Il lui faut une arme"
			return false
		var prey: Beast = game.prey_for(self, occupation == "hunt")
		if prey:
			task = {"kind": "attack", "beast": prey}
			timer = 0.0
			thought = "Chasse un cerf" if prey.kind == "deer" else "Traque un loup"
			return true
		return false
	if occupation == "explore":
		if night:
			return false  # la nuit, l'éclaireur rentre au feu
		var to: Vector2i = _w().nearest_frontier(tile)
		if to.x < 0:
			thought = "Plus rien à explorer à portée"
			return false
		if _go({"kind": "move"}, to):
			thought = "Explore"
			return true
		return false
	var light_only: bool = night
	if occupation == "build" or occupation == "free":
		var site: Dictionary = game.site_for(self)
		if not site.is_empty() and (not light_only or game.lit(Vector2i(site["x"], site["y"]))):
			if _start_build(site, false):
				return true
	var want := []
	match occupation:
		"wood":
			want = ["tree"]
		"stone":
			want = ["rock"]
		"food":
			want = ["bush"]
		"build":
			want = game.needed_resources()
		"free":
			want = game.needed_resources()
	for kind in want:
		if not game.wants_more(kind):
			continue
		var found: Dictionary = _w().nearest_resource(tile, [kind], game.reserved, 900)
		var target: Vector2i = found.get("target", Vector2i(-1, -1))
		if found.is_empty() or Vector2(target).distance_to(Vector2(game.camp_center())) > 32:
			if kind == "rock" and not night and _stone_fallback():
				return true
			continue
		if light_only and not game.lit(target):
			continue
		game.reserved[target] = self
		if _go({"kind": "harvest", "target": target, "reserve": target}, found["stand"]):
			thought = Data.HARVEST[kind]["verb"]
			return true
		game.reserved.erase(target)
	return false


func _start_build(b: Dictionary, from_queue: bool) -> bool:
	var missing: Dictionary = game.site_missing(b)
	var carried := {}
	for it in missing:
		var c: int = inv.count(it)
		if c > 0:
			carried[it] = min(c, missing[it])
	if missing.is_empty() or not carried.is_empty():
		# On a de quoi livrer (ou tout est livré) : direction le chantier.
		if _go({"kind": "build", "id": b["id"], "from_queue": from_queue}, game.stand_near(b, tile)):
			thought = "Va construire" if missing.is_empty() else "Livre des matériaux"
			return true
		return false
	# Il manque des matériaux : on va les chercher au stock.
	var avail := {}
	for it in missing:
		var n: int = min(missing[it], game.stock.get(it, 0) - game.claimed.get(it, 0))
		if n > 0:
			avail[it] = n
	if avail.is_empty():
		return false
	var store: Dictionary = game.nearest_store(tile, "")
	if store.is_empty():
		return false
	if _go({"kind": "fetch", "id": store["id"], "site": b["id"], "items": avail, "from_queue": from_queue}, game.stand_near(store, tile)):
		for it in avail:
			game.claimed[it] = game.claimed.get(it, 0) + avail[it]
		task["claim"] = avail
		thought = "Va chercher des matériaux"
		return true
	return false


func _idle(night: bool) -> void:
	var spot: Vector2i = game.fire_spot(self)
	if tile.distance_to(spot) > 2.0 and _go({"kind": "move"}, spot):
		thought = "Rentre au camp" if night else "Flâne au camp"
		return
	thought = "Se repose" if not night else "Veille près du feu"
	timer = 4.0


# ---------------------------------------------------------------- Actions sur place

func _act(dt: float) -> void:
	match task["kind"]:
		"flee":
			thought = "À l'abri près du feu"
			_drop_task()
			timer = 1.0
		"raid":
			_do_raid(dt)
		"move":
			if task.get("from_queue", false) and not queue.is_empty():
				queue.pop_front()
			thought = "Attend ici" if task.get("from_queue", false) else thought
			_drop_task()
			timer = 2.0
		"harvest":
			_do_harvest(dt)
		"dig":
			_do_dig(dt)
		"layer":
			timer += dt
			thought = "Franchit l'entrée"
			if timer >= 0.6:
				var tz: int = task["to"]
				var fled: bool = task.get("flee", false)
				_drop_task()
				game.change_layer(self, tz)
				timer = 0.2
				if fled:
					flee_cd = 2.0
		"deposit":
			game.deposit(self, task["id"])
			_drop_task()
			timer = 0.3
		"eat":
			game.eat_from_stock(self)
			_drop_task()
			timer = 1.0
		"sleep":
			sleeping = true
			thought = "Dort"
			_drop_task()
		"fetch":
			_do_fetch()
		"build":
			_do_build(dt)


func _do_harvest(dt: float) -> void:
	var at: Vector2i = task["target"]
	var obj = _w().objects.get(at)
	if not World.harvestable(obj):
		_fail("La ressource a disparu")
		return
	var info: Dictionary = Data.HARVEST[obj["type"]]
	if timer <= 0.0 and not task.has("started"):
		task["started"] = true
		timer = info["time"]
	sprite.flip_h = at.x < tile.x
	sprite.rotation = sin(bob * 14.0) * 0.12
	bob += dt
	timer -= dt * work_speed(info["skill"])
	if timer > 0.0:
		return
	sprite.rotation = 0.0
	var n: int = info["n"]
	var left := inv.add(info["item"], n)
	game.harvested(self, at, n - left)
	gain_xp(info["skill"], 10.0)
	if task.get("from_queue", false) and not queue.is_empty():
		queue.pop_front()
	_drop_task()
	timer = 0.2


func _do_dig(dt: float) -> void:
	var at: Vector2i = task["target"]
	var w := _w()
	if w.at(at.x, at.y) != World.T.MOUNTAIN:
		_fail("Déjà creusé")
		return
	if timer <= 0.0 and not task.has("started"):
		task["started"] = true
		timer = Data.DIG_TIME
	sprite.flip_h = at.x < tile.x
	sprite.rotation = sin(bob * 14.0) * 0.12
	bob += dt
	timer -= dt * work_speed("stone")
	if timer > 0.0:
		return
	sprite.rotation = 0.0
	if game.dig(at, w.height_at(tile), z):
		game.play_sfx("stone", position)
		var got := {"stone": 3 - inv.add("stone", 3)}
		# Sous terre, une galerie révèle parfois du fer
		if z == 1 and randf() < 0.2:
			got["iron"] = 1 - inv.add("iron", 1)
		game.float_text("+" + Data.bag_text(got), px(at) + Vector2(0, -20), "stone")
		gain_xp("stone", 12.0)
	if task.get("from_queue", false) and not queue.is_empty():
		queue.pop_front()
	_drop_task()
	timer = 0.2


func _do_raid(dt: float) -> void:
	var den: Dictionary = game.den_by_id(task["id"])
	if den.is_empty():
		if not queue.is_empty():
			queue.pop_front()
		_drop_task()
		return
	game.den_attacked(den, self)
	if game.den_guarded(den):
		# On va chercher les gardiens (ceux qu'on peut atteindre) ; l'ordre de raid reste en file.
		var gd: Beast = game.den_guardian(den, self)
		if gd and weapon != "":
			_drop_task()
			task = {"kind": "attack", "beast": gd}
			thought = "Affronte un gardien"
			return
		thought = "Attend que les gardiens tombent"
		return
	sprite.rotation = sin(bob * 14.0) * 0.12
	bob += dt
	timer += dt
	if timer >= 6.0:
		sprite.rotation = 0.0
		game.destroy_den(den, self)
		gain_xp("combat", 40.0, 2)
		if not queue.is_empty():
			queue.pop_front()
		_drop_task()
		timer = 0.5


func _do_fetch() -> void:
	var items: Dictionary = task["items"]
	for it in items:
		game.claimed[it] = max(0, game.claimed.get(it, 0) - items[it])
		var n: int = min(items[it], game.stock.get(it, 0), inv.space(it))
		if n > 0:
			game.take_from_stock(it, n)
			inv.add(it, n)
	var site: Dictionary = game.buildings.get(task["site"], {})
	var from_queue: bool = task.get("from_queue", false)
	_drop_task()
	if site.is_empty() or site["built"]:
		timer = 0.2
		return
	if not _go({"kind": "build", "id": site["id"], "from_queue": from_queue}, game.stand_near(site, tile)):
		timer = 0.5


func _do_build(dt: float) -> void:
	var b: Dictionary = game.buildings.get(task["id"], {})
	if b.is_empty() or b["built"]:
		if task.get("from_queue", false) and not queue.is_empty():
			queue.pop_front()
		_drop_task()
		timer = 0.2
		return
	# Livrer ce qu'on porte
	var missing: Dictionary = game.site_missing(b)
	for it in missing:
		var n: int = min(missing[it], inv.count(it))
		if n > 0:
			inv.remove(it, n)
			b["delivered"][it] = b["delivered"].get(it, 0) + n
	missing = game.site_missing(b)
	if not missing.is_empty():
		_drop_task()
		timer = 0.2  # retournera chercher la suite
		return
	sprite.rotation = sin(bob * 14.0) * 0.12
	bob += dt
	var work := dt * work_speed("build")
	timer += dt
	if timer >= 1.0:
		timer = 0.0
		game.play_sfx("build", position)
	if game.build_work(b, work, self):
		sprite.rotation = 0.0
		if task.get("from_queue", false) and not queue.is_empty():
			queue.pop_front()
		_drop_task()
		timer = 0.3


func _process(_delta: float) -> void:
	# Barres de besoins quand il est sélectionné ou en difficulté
	var show := selected or hunger < EAT_BELOW or health < 60.0
	bars.visible = show
	if show:
		var vals := [health, hunger, energy]
		for i in 3:
			(bars.get_node("f%d" % i) as ColorRect).size.x = 22.0 * clamp(vals[i] / 100.0, 0.0, 1.0)
