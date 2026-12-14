class_name Beast
extends Node2D
## Bête sauvage : loup (chasse la nuit, craint le feu), cerf (fuit, se chasse pour la viande et la peau),
## loup-garou (pleine lune), feu follet (aspire l'énergie), troll des cavernes (sous-sol).

const STATS := {
	"wolf": {"name": "Loup", "speed": 86.0, "sight": 9, "bite": 12.0, "bite_s": 1.1, "hp": 45.0, "meat": 2, "tex": "wolf", "fears_light": true, "rank": 2, "who": "un loup"},
	"spider": {"name": "Araignée géante", "speed": 72.0, "sight": 7, "bite": 10.0, "bite_s": 1.1, "hp": 32.0, "meat": 0, "tex": "spider", "fears_light": false, "rank": 2, "who": "une araignée"},
	"deer": {"name": "Cerf", "speed": 70.0, "sight": 6, "bite": 0.0, "bite_s": 99.0, "hp": 18.0, "meat": 3, "tex": "deer", "fears_light": false, "rank": 1},
	# Créatures de la nuit (étape 5c, voir night.gd) : nocturnal = une arme de lumière les frappe plus fort
	"werewolf": {"name": "Loup-garou", "speed": 92.0, "sight": 10, "bite": 18.0, "bite_s": 1.0, "hp": 110.0, "meat": 0, "tex": "werewolf", "fears_light": false, "rank": 3, "xp": 40.0, "nocturnal": true, "who": "un loup-garou",
		"desc": "Rôde les nuits de pleine lune ; le feu ne l'arrête pas. Laisse crocs, or (et peaux à qui sait dépecer)."},
	"wisp": {"name": "Feu follet", "speed": 100.0, "sight": 6, "bite": 0.0, "drain": 10.0, "bite_s": 0.9, "hp": 12.0, "meat": 0, "tex": "wisp", "fears_light": false, "rank": 2, "xp": 20.0, "nocturnal": true, "who": "un feu follet",
		"desc": "Flotte la nuit près des forêts. Ne mord pas mais aspire l'énergie. Laisse un cristal de mana."},
	"troll": {"name": "Troll des cavernes", "speed": 55.0, "sight": 7, "bite": 28.0, "bite_s": 1.6, "hp": 320.0, "meat": 4, "tex": "troll", "fears_light": false, "rank": 3, "xp": 60.0, "who": "le troll des cavernes",
		"desc": "Garde le fond du sous-sol. Très résistant. Garde de l'or et des gemmes."},
}

var game: Node
var kind := "wolf"
var hp := 45.0
var tile := Vector2i()
var z := 0  # couche : les araignées vivent au sous-sol
var path: Array[Vector2i] = []
var prowl := Vector2i(-1, -1)  # meute en chasse vers le village
var guard_den := 0  # gardien d'une tanière (veille aussi le jour)
var dead := false
var _repath := 0.0
var _bite := 0.0
var _wander := 0.0
var sprite: Sprite2D
var bar_bg: ColorRect
var bar: ColorRect


func stats() -> Dictionary:
	return STATS[kind]


func _ready() -> void:
	hp = stats()["hp"]
	sprite = Sprite2D.new()
	sprite.texture = load("res://assets/sprites/%s.png" % stats()["tex"])
	sprite.offset = Vector2(0, -4)
	add_child(sprite)
	bar_bg = ColorRect.new()
	bar_bg.color = Color(0, 0, 0, 0.6)
	bar_bg.size = Vector2(24, 4)
	bar_bg.position = Vector2(-12, -22)
	add_child(bar_bg)
	bar = ColorRect.new()
	bar.color = Color(0.88, 0.38, 0.3)
	bar.size = Vector2(24, 4)
	bar.position = Vector2(-12, -22)
	add_child(bar)
	bar_bg.visible = false
	bar.visible = false
	position = Villager.px(tile)


func _w() -> World:
	return game.layer(z)


func _walkable(p: Vector2i) -> bool:
	if not _w().walkable(p):
		return false
	if z == 0 and game.gate_at(p):
		return false
	return not (stats()["fears_light"] and z == 0 and game.lit(p))


func step(dt: float) -> void:
	if dead:
		return
	if kind == "deer":
		_flee(dt)
	else:
		_hunt(dt)
	_walk(dt)
	var show: bool = hp < stats()["hp"]
	bar_bg.visible = show
	bar.visible = show
	bar.size.x = 24.0 * max(0.0, hp / stats()["hp"])


func _target() -> Villager:
	var best: Villager = null
	var bd: float = stats()["sight"] + 1
	for v in game.villagers:
		if v.z != z or v.sheltered() or v.grace > 0.0:
			continue
		if stats()["fears_light"] and game.lit(v.tile):
			continue
		var d := absf(v.tile.x - tile.x) + absf(v.tile.y - tile.y) + (6.0 if v.down else 0.0) - (3.0 if v.cls == "warrior" else 0.0)
		if d < bd:
			bd = d
			best = v
	return best


func _hunt(dt: float) -> void:
	var t := _target()
	if t and absi(t.tile.x - tile.x) <= 1 and absi(t.tile.y - tile.y) <= 1:
		path.clear()
		_bite -= dt
		if _bite <= 0.0:
			_bite = stats()["bite_s"]
			game.play_sfx("bite", position)
			sprite.flip_h = t.tile.x < tile.x
			if stats().has("drain"):
				t.energy = max(0.0, t.energy - stats()["drain"])  # feu follet : épuise
			else:
				t.hurt(stats()["bite"], stats().get("who", "une bête"))
		return
	if t:
		_repath -= dt
		if _repath <= 0.0 or path.is_empty():
			_repath = 0.5
			path = _w().path_next_to(tile, t.tile)
			if path.size() > 0 and path[0] == tile:
				path.pop_front()
		return
	if prowl.x >= 0:
		if Vector2(prowl).distance_to(Vector2(tile)) <= 4.0:
			prowl = Vector2i(-1, -1)
		elif path.is_empty():
			path = _path_to(prowl)
			path = path.slice(0, 10)
			if path.is_empty():
				prowl = Vector2i(-1, -1)
		return
	_wander_about(dt, 8)


func _flee(dt: float) -> void:
	var near: Villager = null
	for v in game.villagers:
		if v.z == z and absi(v.tile.x - tile.x) + absi(v.tile.y - tile.y) <= 4:
			near = v
			break
	if near and path.is_empty():
		var dx := signi(tile.x - near.tile.x) if tile.x != near.tile.x else 1
		var dy := signi(tile.y - near.tile.y) if tile.y != near.tile.y else 1
		path = _path_to(_w().nearest_free(tile + Vector2i(dx * 4, dy * 4))).slice(0, 6)
	elif not near:
		_wander_about(dt, 6)


func _wander_about(dt: float, r: int) -> void:
	_wander -= dt
	if _wander > 0.0 or not path.is_empty():
		return
	_wander = randf_range(2.5, 6.0)
	var goal := tile + Vector2i(randi_range(-r / 2, r / 2), randi_range(-r / 2, r / 2))
	if guard_den:
		var d: Dictionary = game.den_by_id(guard_den)
		if not d.is_empty():
			goal = Vector2i(d["x"], d["y"]) + Vector2i(randi_range(-3, 3), randi_range(-3, 3))
	if _walkable(goal):
		path = _path_to(goal).slice(0, r)


func _path_to(goal: Vector2i) -> Array[Vector2i]:
	if goal.x < 0:
		return []
	var p: Array[Vector2i] = _w().path(tile, goal)
	if p.size() > 0 and p[0] == tile:
		p.pop_front()
	return p


func _walk(dt: float) -> void:
	if path.is_empty():
		return
	var next: Vector2i = path[0]
	if not _walkable(next) or not _w().can_step(tile, next):
		path.clear()
		return
	var goal := Villager.px(next)
	var d := goal - position
	var s: float = stats()["speed"] * dt
	if d.x != 0.0:
		sprite.flip_h = d.x < 0.0
	if d.length() <= s:
		position = goal
		tile = next
		path.pop_front()
	else:
		position += d.normalized() * s


func hurt(n: float, by: Villager) -> void:
	if dead:
		return
	if by and stats().get("nocturnal", false) and game.crafting.has_method("night_bonus"):
		n *= float(game.crafting.night_bonus(by))
	hp -= n
	sprite.modulate = Color(1, 0.5, 0.5)
	create_tween().tween_property(sprite, "modulate", Color.WHITE, 0.15)
	if kind == "deer" and path.is_empty() and by:
		var away := tile + (tile - by.tile).clampi(-1, 1) * 4
		path = _path_to(_w().nearest_free(away)).slice(0, 6)
	if hp <= 0.0:
		dead = true
		game.beast_killed(self, by)
