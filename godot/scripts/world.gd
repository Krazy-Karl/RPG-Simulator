class_name World
extends RefCounted
## Carte du monde : relief, ressources et recherche de chemin (AStarGrid2D).

const TILE := 32
var W := 80
var H := 60

enum T { GRASS, SAND, WATER, ROCKY, MOUNTAIN }


var seed_value := 0
var terrain := PackedByteArray()
## Ressources posées sur la carte : Vector2i -> {type, berries, regrow_at}
var objects := {}
var buildings := {}  # Vector2i -> nom du bâtiment (cases occupées)
var spawn := Vector2i()
var astar := AStarGrid2D.new()


func _init(seed_: int, w := 80, h := 60) -> void:
	W = w
	H = h
	seed_value = seed_
	var rng := RandomNumberGenerator.new()
	rng.seed = seed_
	terrain.resize(W * H)

	var elev := _noise(seed_, 1.0 / 18.0)
	var moist := _noise(seed_ + 7, 1.0 / 11.0)
	# Relief par rangs : les proportions restent les mêmes quelle que soit la graine.
	var e := _ranks(elev)
	var m := _ranks(moist)
	for i in W * H:
		var v: float = e[i]
		terrain[i] = T.WATER if v < 0.22 else T.SAND if v < 0.27 else T.GRASS if v < 0.82 else T.ROCKY if v < 0.92 else T.MOUNTAIN

	for y in H:
		for x in W:
			var t := at(x, y)
			var r := rng.randf()
			var mo: float = m[y * W + x]
			if t == T.GRASS:
				if mo > 0.55 and r < (mo - 0.48) * 1.3:
					_put("tree", Vector2i(x, y))
				elif r > 0.975:
					_put("bush", Vector2i(x, y))
				elif r < 0.006:
					_put("rock", Vector2i(x, y))
			elif t == T.ROCKY and r < 0.3:
				_put("rock", Vector2i(x, y))

	spawn = _find_spawn()
	# Camp dégagé, avec quelques ressources proches pour bien démarrer.
	for dy in range(-3, 4):
		for dx in range(-3, 4):
			objects.erase(spawn + Vector2i(dx, dy))
	for p in [Vector2i(5, -2), Vector2i(-5, 3), Vector2i(4, 4)]:
		var c: Vector2i = spawn + p
		if inside(c) and at(c.x, c.y) == T.GRASS:
			_put("bush", c)

	astar.region = Rect2i(0, 0, W, H)
	astar.cell_size = Vector2(TILE, TILE)
	astar.diagonal_mode = AStarGrid2D.DIAGONAL_MODE_ONLY_IF_NO_OBSTACLES
	astar.default_compute_heuristic = AStarGrid2D.HEURISTIC_OCTILE
	astar.default_estimate_heuristic = AStarGrid2D.HEURISTIC_OCTILE
	astar.update()
	for y in H:
		for x in W:
			var p := Vector2i(x, y)
			astar.set_point_solid(p, not _walkable_terrain(p) or objects.has(p))


func _noise(s: int, freq: float) -> FastNoiseLite:
	var n := FastNoiseLite.new()
	n.seed = s
	n.noise_type = FastNoiseLite.TYPE_SIMPLEX_SMOOTH
	n.frequency = freq
	n.fractal_type = FastNoiseLite.FRACTAL_FBM
	n.fractal_octaves = 4
	return n


func _ranks(n: FastNoiseLite) -> PackedFloat32Array:
	var vals := PackedFloat32Array()
	vals.resize(W * H)
	for y in H:
		for x in W:
			vals[y * W + x] = n.get_noise_2d(x, y)
	var sorted := vals.duplicate()
	sorted.sort()
	var out := PackedFloat32Array()
	out.resize(W * H)
	for i in W * H:
		out[i] = float(sorted.bsearch(vals[i])) / float(W * H)
	return out


func _put(type: String, p: Vector2i) -> void:
	objects[p] = {"type": type, "berries": true, "regrow_at": 0.0}


func _find_spawn() -> Vector2i:
	var center := Vector2i(W / 2, H / 2)
	var best := center
	var best_d := INF
	for y in range(4, H - 4):
		for x in range(4, W - 4):
			var ok := true
			for dy in range(-3, 4):
				for dx in range(-3, 4):
					if at(x + dx, y + dy) != T.GRASS:
						ok = false
			if not ok:
				continue
			var d := Vector2(x, y).distance_squared_to(Vector2(center))
			if d < best_d:
				best_d = d
				best = Vector2i(x, y)
	return best


func inside(p: Vector2i) -> bool:
	return p.x >= 0 and p.y >= 0 and p.x < W and p.y < H


func at(x: int, y: int) -> int:
	if x < 0 or y < 0 or x >= W or y >= H:
		return T.WATER
	return terrain[y * W + x]


func _walkable_terrain(p: Vector2i) -> bool:
	var t := at(p.x, p.y)
	return t != T.WATER and t != T.MOUNTAIN


func walkable(p: Vector2i) -> bool:
	return inside(p) and not astar.is_point_solid(p)


## Image de la case dans la bande « tiles.png » (mêmes graphismes que la version web).
func tile_index(x: int, y: int) -> int:
	var t := at(x, y)
	match t:
		T.GRASS:
			var h := ((x * 73856093) ^ (y * 19349663)) * 2654435761 & 0xFFFFFFFF
			var r := float(h % 1000) / 1000.0
			return 2 if r < 0.06 else 1 if r < 0.2 else 0
		T.SAND:
			return 3
		T.WATER:
			return 4
		T.ROCKY:
			return 5
	return 6


func set_blocked(p: Vector2i, blocked: bool) -> void:
	if inside(p):
		astar.set_point_solid(p, blocked or not _walkable_terrain(p) or objects.has(p) or buildings.has(p))


func path(from: Vector2i, to: Vector2i) -> Array[Vector2i]:
	if not inside(from) or not inside(to):
		return []
	var was := astar.is_point_solid(from)
	astar.set_point_solid(from, false)  # on peut toujours repartir de sa propre case
	var p := astar.get_id_path(from, to)
	astar.set_point_solid(from, was)
	return p


## Ressource la plus proche (en distance de marche) d'un type voulu, non réservée.
## Renvoie {target, stand} : la ressource et la case d'où la récolter.
func nearest_resource(from: Vector2i, types: Array, reserved: Dictionary, max_steps := 1600) -> Dictionary:
	var seen := {from: true}
	var queue: Array[Vector2i] = [from]
	var head := 0
	var dirs := [Vector2i(1, 0), Vector2i(-1, 0), Vector2i(0, 1), Vector2i(0, -1)]
	while head < queue.size() and head < max_steps:
		var c := queue[head]
		head += 1
		for d in dirs:
			var n: Vector2i = c + d
			if seen.has(n) or not inside(n):
				continue
			seen[n] = true
			var o = objects.get(n)
			if o != null and types.has(o["type"]) and not reserved.has(n) and harvestable(o):
				return {"target": n, "stand": c}
			if walkable(n):
				queue.append(n)
	return {}


## Case libre la plus proche d'un point (pour poser un bâtiment ou s'y rendre).
func nearest_free(p: Vector2i) -> Vector2i:
	for r in range(0, 6):
		for dy in range(-r, r + 1):
			for dx in range(-r, r + 1):
				var c := p + Vector2i(dx, dy)
				if walkable(c):
					return c
	return p


static func harvestable(o) -> bool:
	return o != null and (o["type"] != "bush" or o["berries"])


## Sauvegarde : la carte se régénère depuis la graine, on ne garde que les ressources.
func objects_data() -> Array:
	var out := []
	for p in objects:
		var o: Dictionary = objects[p]
		out.append([p.x, p.y, o["type"], o["berries"], o["regrow_at"]])
	return out


func load_objects(a: Array) -> void:
	for p in objects:
		astar.set_point_solid(p, not _walkable_terrain(p) or buildings.has(p))
	objects.clear()
	for e in a:
		var p := Vector2i(int(e[0]), int(e[1]))
		objects[p] = {"type": e[2], "berries": e[3], "regrow_at": float(e[4])}
		astar.set_point_solid(p, true)


## Case praticable voisine d'une cible (ressource, bâtiment), la plus proche de « from ».
func stand_for(t: Vector2i, from: Vector2i) -> Vector2i:
	var best := Vector2i(-1, -1)
	var bd := INF
	for dy in [-1, 0, 1]:
		for dx in [-1, 0, 1]:
			if dx == 0 and dy == 0:
				continue
			var c := t + Vector2i(dx, dy)
			if not walkable(c) and c != from:
				continue
			var d := Vector2(c).distance_squared_to(Vector2(from)) + (0.5 if dx != 0 and dy != 0 else 0.0)
			if d < bd:
				bd = d
				best = c
	return best
