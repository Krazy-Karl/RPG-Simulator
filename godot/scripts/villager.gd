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

# État courant (non sauvegardé)
var task := {}
var path: Array[Vector2i] = []
var timer := 0.0
var sleeping := false
var thought := "Se repose"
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


static func px(p: Vector2i) -> Vector2:
	return Vector2(p.x * Data.TILE + Data.TILE / 2, p.y * Data.TILE + Data.TILE / 2)


# ---------------------------------------------------------------- Sauvegarde

func to_data() -> Dictionary:
	return {"id": id, "name": vname, "gender": gender, "skin": skin, "hero": hero, "occupation": occupation, "skills": skills,
		"hunger": hunger, "energy": energy, "health": health, "inv": inv.to_data(),
		"queue": queue.map(func(o): return {"kind": o["kind"], "x": o["at"].x, "y": o["at"].y, "id": o.get("id", 0)}),
		"x": tile.x, "y": tile.y, "sleeping": sleeping}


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
	queue = d.get("queue", []).map(func(o): return {"kind": o["kind"], "at": Vector2i(int(o["x"]), int(o["y"])), "id": int(o.get("id", 0))})
	tile = Vector2i(int(d["x"]), int(d["y"]))
	sleeping = d.get("sleeping", false)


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
		if health <= 0.0:
			game.kill(self, "de faim")
			return
	elif health < 100.0:
		health = min(100.0, health + game_min * 100.0 / (24.0 * 60.0))

	bob += dt
	if sleeping:
		zz.visible = true
		zz.position.y = -20 - fmod(bob * 6.0, 6.0)
		sprite.rotation = -PI / 2.0
		sprite.position.y = 6.0
		if energy >= 100.0 or (not game.clock.is_night() and energy >= 70.0) or (hunger < 15.0 and game.food_available()):
			_wake()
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
	if not game.world.walkable(next) and next != task.get("stand", Vector2i(-99, -99)):
		# Le chemin est coupé (bâtiment posé entre-temps) : on recalcule.
		path = game.world.path(tile, task.get("stand", tile))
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
	path = game.world.path(tile, stand)
	if path.is_empty():
		task = {}
		return false
	return true


# ---------------------------------------------------------------- Décision

func _decide() -> void:
	var night: bool = game.clock.is_night()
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
	match o["kind"]:
		"move":
			var to: Vector2i = game.world.nearest_free(o["at"])
			if _go({"kind": "move", "from_queue": true}, to):
				thought = "Se déplace"
				return true
		"harvest":
			var obj = game.world.objects.get(o["at"])
			if not World.harvestable(obj):
				return false
			if inv.is_full():
				return _go_deposit()
			var stand: Vector2i = game.world.stand_for(o["at"], tile)
			if stand.x < 0:
				return false
			game.reserved[o["at"]] = self
			if _go({"kind": "harvest", "target": o["at"], "reserve": o["at"], "from_queue": true}, stand):
				thought = "Va récolter"
				return true
			game.reserved.erase(o["at"])
		"build":
			var b: Dictionary = game.buildings.get(o.get("id", 0), {})
			if b.is_empty() or b["built"]:
				return false
			return _start_build(b, true)
	return false


func _autonomous(night: bool) -> bool:
	if occupation == "wait":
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
		var found: Dictionary = game.world.nearest_resource(tile, [kind], game.reserved, 900)
		if found.is_empty():
			continue
		var target: Vector2i = found["target"]
		if light_only and not game.lit(target):
			continue
		if Vector2(target).distance_to(Vector2(game.camp_center())) > 32:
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
		"move":
			if task.get("from_queue", false) and not queue.is_empty():
				queue.pop_front()
			thought = "Attend ici" if task.get("from_queue", false) else thought
			_drop_task()
			timer = 2.0
		"harvest":
			_do_harvest(dt)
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
	var obj = game.world.objects.get(at)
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
