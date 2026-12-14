class_name Villager
extends Node2D
## Un villageois : récolte selon son métier, rapporte au stock, dort la nuit, obéit aux ordres.

enum S { IDLE, TO_WORK, WORK, TO_STOCK, TO_SITE, BUILD, MOVE, SLEEP }

const JOBS := {
	"Bûcheron": ["tree"],
	"Tailleur de pierre": ["rock"],
	"Cueilleur": ["bush"],
	"Bâtisseur": ["tree", "rock", "bush"],
}
const SPEED := 64.0
const BAG := 5

var main: Node  # scène principale (monde, stock, sons)
var vname := ""
var job := "Cueilleur"
var skin := "char-85"
var state := S.IDLE
var tile := Vector2i()
var path: Array[Vector2i] = []
var target := Vector2i(-1, -1)
var bag := {}  # objet -> quantité
var work_left := 0.0
var idle_left := 0.0
var order := Vector2i(-1, -1)
var selected := false
var thought := "Se repose"

var sprite: Sprite2D
var label: Label
var ring: Sprite2D
var bob := 0.0


func setup(main_: Node, name_: String, job_: String, skin_: String, at: Vector2i) -> void:
	main = main_
	vname = name_
	job = job_
	skin = skin_
	tile = at
	position = _px(at)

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

	label = Label.new()
	label.text = vname
	label.add_theme_font_size_override("font_size", 9)
	label.add_theme_color_override("font_outline_color", Color(0, 0, 0, 0.85))
	label.add_theme_constant_override("outline_size", 3)
	label.position = Vector2(-40, -30)
	label.size = Vector2(80, 12)
	label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	label.texture_filter = CanvasItem.TEXTURE_FILTER_LINEAR
	add_child(label)


static func _px(p: Vector2i) -> Vector2:
	return Vector2(p.x * World.TILE + World.TILE / 2, p.y * World.TILE + World.TILE / 2)


func set_selected(on: bool) -> void:
	selected = on
	ring.visible = on


func carried() -> int:
	var n := 0
	for k in bag:
		n += bag[k]
	return n


func command_move(p: Vector2i) -> void:
	_release()
	order = main.world.nearest_free(p)
	path = main.world.path(tile, order)
	state = S.MOVE
	thought = "Se déplace"


func _release() -> void:
	if target.x >= 0:
		main.reserved.erase(target)
	target = Vector2i(-1, -1)


func _process(delta: float) -> void:
	delta *= main.speed
	if delta <= 0.0:
		return
	bob += delta
	var night: bool = main.is_night()
	match state:
		S.IDLE:
			idle_left -= delta
			if idle_left <= 0.0:
				_choose(night)
		S.MOVE:
			if _walk(delta):
				state = S.IDLE
				idle_left = 20.0
				thought = "Attend ici"
		S.SLEEP:
			sprite.rotation = 0.0
			if not night:
				state = S.IDLE
		S.TO_WORK, S.TO_STOCK, S.TO_SITE:
			if _walk(delta):
				_arrive()
		S.WORK:
			_work(delta)
		S.BUILD:
			_build(delta)
	# Petit balancement de marche
	var moving := not path.is_empty()
	sprite.position.y = -abs(sin(bob * 10.0)) * 2.0 if moving else 0.0
	z_index = 0


func _choose(night: bool) -> void:
	if night:
		# La nuit, on rentre au camp près du feu.
		if carried() > 0:
			_go_stock()
			return
		# Chacun sa place autour du feu, pour ne pas dormir les uns sur les autres.
		var spots := [Vector2i(-1, 1), Vector2i(1, 1), Vector2i(-2, 0), Vector2i(0, 2), Vector2i(-1, -1), Vector2i(1, -1), Vector2i(-2, 2), Vector2i(2, 2), Vector2i(0, -2), Vector2i(-3, 1), Vector2i(3, 1), Vector2i(-2, -2)]
		var i: int = main.villagers.find(self)
		var fire: Vector2i = main.world.nearest_free(main.campfire + spots[i % spots.size()] * (1 + i / spots.size()))
		if tile == fire:
			state = S.SLEEP
			thought = "Dort près du feu"
			return
		path = main.world.path(tile, fire)
		order = fire
		state = S.MOVE
		thought = "Rentre au camp"
		return
	# Chantier en attente ?
	var site: Vector2i = main.site_for(self)
	if site.x >= 0:
		target = site
		var stand: Vector2i = main.world.nearest_free(site + Vector2i(0, 1))
		path = main.world.path(tile, stand)
		state = S.TO_SITE
		thought = "Va construire"
		return
	if carried() >= BAG:
		_go_stock()
		return
	var found: Dictionary = main.world.nearest_resource(tile, JOBS[job], main.reserved, main.time)
	if found.is_empty():
		if carried() > 0:
			_go_stock()
		else:
			idle_left = 3.0
			thought = "Ne trouve rien à récolter"
		return
	target = found["target"]
	main.reserved[target] = self
	path = main.world.path(tile, found["stand"])
	state = S.TO_WORK
	thought = "Va travailler"


func _go_stock() -> void:
	_release()
	var spot: Vector2i = main.world.nearest_free(main.stock + Vector2i(0, 1))
	path = main.world.path(tile, spot)
	state = S.TO_STOCK
	thought = "Rapporte au stock"


## Avance le long du chemin. Renvoie vrai à l'arrivée.
func _walk(delta: float) -> bool:
	if path.is_empty():
		return true
	if path[0] == tile:
		path.pop_front()
		if path.is_empty():
			return true
	var next: Vector2i = path[0]
	var goal := _px(next)
	var step := SPEED * delta
	var d := goal - position
	if d.x != 0.0:
		sprite.flip_h = d.x < 0.0
	if d.length() <= step:
		position = goal
		tile = next
		path.pop_front()
		return path.is_empty()
	position += d.normalized() * step
	return false


func _arrive() -> void:
	match state:
		S.TO_WORK:
			var o = main.world.objects.get(target)
			if o == null:
				_release()
				state = S.IDLE
				return
			state = S.WORK
			work_left = World.HARVEST[o["type"]]["time"]
			var verb: String = World.HARVEST[o["type"]]["verb"]
			thought = verb.left(1).to_upper() + verb.substr(1)
		S.TO_STOCK:
			for k in bag:
				main.add_resource(k, bag[k])
			if not bag.is_empty():
				main.play_sfx("pickup", position)
			bag.clear()
			state = S.IDLE
			idle_left = 0.5
			thought = "A tout déposé"
		S.TO_SITE:
			state = S.BUILD
			work_left = 1.0
			thought = "Construit"


func _work(delta: float) -> void:
	var o = main.world.objects.get(target)
	if o == null:
		_release()
		state = S.IDLE
		return
	sprite.flip_h = target.x < tile.x
	sprite.rotation = sin(bob * 14.0) * 0.12
	work_left -= delta
	if work_left > 0.0:
		return
	sprite.rotation = 0.0
	var info: Dictionary = World.HARVEST[o["type"]]
	main.play_sfx(info["sfx"], position)
	bag[info["item"]] = bag.get(info["item"], 0) + 1
	main.float_text("+1", position + Vector2(0, -20), info["item"])
	main.harvest_hit(target)
	if carried() >= BAG or not main.world.objects.has(target) or main.world.objects[target]["empty_until"] > main.time:
		if carried() >= BAG:
			_go_stock()
		else:
			_release()
			state = S.IDLE
		return
	work_left = info["time"]


func _build(delta: float) -> void:
	if not main.sites.has(target):
		_release()
		state = S.IDLE
		return
	sprite.rotation = sin(bob * 14.0) * 0.12
	work_left -= delta
	if work_left > 0.0:
		return
	sprite.rotation = 0.0
	work_left = 1.0
	main.play_sfx("build", position)
	if main.build_progress(target, 1.0):
		target = Vector2i(-1, -1)
		state = S.IDLE
		thought = "A fini le chantier"
