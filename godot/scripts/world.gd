class_name World
extends RefCounted
## Une couche de carte (surface ou sous-sol) : terrain, relief (plateaux, rampes), ressources,
## et recherche de chemin. Le graphe AStar2D ne relie deux cases que si l'on peut passer de
## l'une à l'autre : même hauteur, ou une rampe d'un côté (les falaises bloquent).

const TILE := 32
var W := 80
var H := 60

enum T { GRASS, SAND, WATER, ROCKY, MOUNTAIN }

const DIRS4 := [Vector2i(1, 0), Vector2i(-1, 0), Vector2i(0, 1), Vector2i(0, -1)]
const DIRS8 := [Vector2i(1, 0), Vector2i(-1, 0), Vector2i(0, 1), Vector2i(0, -1), Vector2i(1, 1), Vector2i(-1, 1), Vector2i(1, -1), Vector2i(-1, -1)]

var seed_value := 0
var z := 0  # 0 surface, 1 sous-sol
var terrain := PackedByteArray()
var height := PackedByteArray()  # 0 plaine, 1 plateau
var ramps := PackedByteArray()  # rampes naturelles et escaliers
var blocked := PackedByteArray()  # ressources, bâtiments, tanières
## Ressources posées sur la carte : Vector2i -> {type, berries, regrow_at}
var objects := {}
var buildings := {}  # Vector2i -> id du bâtiment (cases occupées)
var spawn := Vector2i()
var caves: Array[Vector2i] = []  # entrées de grotte (surface) : même case au sous-sol
var graph := AStar2D.new()
var fog: Fog  # brouillard (surface seulement) : on ne vise pas ce qu'on n'a pas vu


func _init(seed_: int, w := 80, h := 60, under := false) -> void:
	W = w
	H = h
	seed_value = seed_
	z = 1 if under else 0
	terrain.resize(W * H)
	height.resize(W * H)
	ramps.resize(W * H)
	blocked.resize(W * H)
	if under:
		_generate_under()
	else:
		_generate_surface()
	_build_graph()


func _generate_surface() -> void:
	var rng := RandomNumberGenerator.new()
	rng.seed = seed_value
	var elev := _noise(seed_value, 1.0 / 18.0)
	var moist := _noise(seed_value + 7, 1.0 / 11.0)
	# Relief par rangs : les proportions restent les mêmes quelle que soit la graine.
	var e := _ranks(elev)
	var m := _ranks(moist)
	for i in W * H:
		var v: float = e[i]
		terrain[i] = T.WATER if v < 0.22 else T.SAND if v < 0.27 else T.GRASS if v < 0.82 else T.ROCKY if v < 0.92 else T.MOUNTAIN
		# Plateaux : le haut des collines (herbe haute, rocaille) ; on n'y monte que par une rampe.
		height[i] = 1 if v >= 0.72 else 0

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
		if inside(c) and at(c.x, c.y) == T.GRASS and height_at(c) == height_at(spawn):
			_put("bush", c)
	_add_ramps(rng)
	_add_caves(rng)


## Sous-sol : roche pleine (à creuser) percée de grottes, avec des filons de fer et d'or le long
## des parois. L'or est plus fréquent loin du centre.
func _generate_under() -> void:
	var rng := RandomNumberGenerator.new()
	rng.seed = seed_value + 99
	var a := _ranks(_noise(seed_value + 31, 1.0 / 7.0))
	var b := _ranks(_noise(seed_value + 57, 1.0 / 15.0))
	for i in W * H:
		terrain[i] = T.ROCKY if a[i] > 0.72 or b[i] > 0.8 else T.MOUNTAIN
	for y in range(1, H - 1):
		for x in range(1, W - 1):
			if at(x, y) != T.ROCKY:
				continue
			var wall := false
			for d in DIRS4:
				if at(x + d.x, y + d.y) == T.MOUNTAIN:
					wall = true
			if not wall:
				continue
			var far := Vector2(x - W / 2.0, y - H / 2.0).length() > 22.0
			var r := rng.randf()
			if r < (0.03 if far else 0.012):
				_put("gold", Vector2i(x, y))
			elif r < 0.09:
				_put("iron", Vector2i(x, y))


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
	blocked[p.y * W + p.x] = 1


func _find_spawn() -> Vector2i:
	var center := Vector2i(W / 2, H / 2)
	var best := center
	var best_d := INF
	for y in range(4, H - 4):
		for x in range(4, W - 4):
			var ok := true
			for dy in range(-3, 4):
				for dx in range(-3, 4):
					if at(x + dx, y + dy) != T.GRASS or height[(y + dy) * W + x + dx] != 0:
						ok = false
			if not ok:
				continue
			var d := Vector2(x, y).distance_squared_to(Vector2(center))
			if d < best_d:
				best_d = d
				best = Vector2i(x, y)
	return best


## Rampes naturelles : chaque plateau est relié à la plaine par quelques passages (un pour 22 cases de bord).
func _add_ramps(rng: RandomNumberGenerator) -> void:
	var seen := PackedByteArray()
	seen.resize(W * H)
	for y in H:
		for x in W:
			var i := y * W + x
			if seen[i] or height[i] != 1 or not _walk_terrain(Vector2i(x, y)):
				continue
			var edges: Array[Vector2i] = []
			var stack: Array[Vector2i] = [Vector2i(x, y)]
			seen[i] = 1
			while not stack.is_empty():
				var c: Vector2i = stack.pop_back()
				var edge := false
				for d in DIRS4:
					var n: Vector2i = c + d
					if not _walk_terrain(n):
						continue
					var ni := n.y * W + n.x
					if height[ni] == 0:
						edge = true
					elif not seen[ni]:
						seen[ni] = 1
						stack.append(n)
				if edge:
					edges.append(c)
			var count: int = max(1, edges.size() / 22)
			for k in count:
				if edges.is_empty():
					break
				var e: Vector2i = edges.pop_at(rng.randi() % edges.size())
				ramps[e.y * W + e.x] = 1
				if objects.has(e):
					objects.erase(e)
					blocked[e.y * W + e.x] = 0


## Quelques entrées de grotte au pied des montagnes, atteignables depuis le camp.
func _add_caves(rng: RandomNumberGenerator) -> void:
	var reach := PackedByteArray()
	reach.resize(W * H)
	var stack: Array[Vector2i] = [spawn]
	reach[spawn.y * W + spawn.x] = 1
	while not stack.is_empty():
		var c: Vector2i = stack.pop_back()
		for d in DIRS4:
			var n: Vector2i = c + d
			if not inside(n) or reach[n.y * W + n.x] or not _walk_terrain(n) or not can_step(c, n):
				continue
			reach[n.y * W + n.x] = 1
			stack.append(n)
	var spots: Array[Vector2i] = []
	for y in range(2, H - 2):
		for x in range(2, W - 2):
			if not reach[y * W + x] or absi(x - spawn.x) + absi(y - spawn.y) < 10:
				continue
			if at(x, y - 1) == T.MOUNTAIN and ramps[y * W + x] == 0:
				spots.append(Vector2i(x, y))
	var want := roundi(3.0 * max(1.0, float(W * H) / 4800.0))
	while caves.size() < want and not spots.is_empty():
		var p: Vector2i = spots.pop_at(rng.randi() % spots.size())
		if caves.any(func(c): return absi(c.x - p.x) + absi(c.y - p.y) < 15):
			continue
		caves.append(p)
		objects.erase(p)
		blocked[p.y * W + p.x] = 0


# ---------------------------------------------------------------- Lecture

func inside(p: Vector2i) -> bool:
	return p.x >= 0 and p.y >= 0 and p.x < W and p.y < H


func at(x: int, y: int) -> int:
	if x < 0 or y < 0 or x >= W or y >= H:
		return T.MOUNTAIN if z == 1 else T.WATER
	return terrain[y * W + x]


func height_at(p: Vector2i) -> int:
	return height[p.y * W + p.x] if inside(p) else 0


func is_ramp(p: Vector2i) -> bool:
	return inside(p) and ramps[p.y * W + p.x] == 1


## Peut-on passer de a à b (cases voisines) ? Même hauteur, ou une rampe d'un côté.
func can_step(a: Vector2i, b: Vector2i) -> bool:
	return height_at(a) == height_at(b) or is_ramp(a) or is_ramp(b)


## Hauteur affichée (falaises) : la montagne compte pour 2.
func level(p: Vector2i) -> int:
	if not inside(p):
		return 0
	return 2 if at(p.x, p.y) == T.MOUNTAIN else height_at(p)


func _walk_terrain(p: Vector2i) -> bool:
	if not inside(p):
		return false
	var t := at(p.x, p.y)
	return t != T.WATER and t != T.MOUNTAIN


func walkable(p: Vector2i) -> bool:
	return _walk_terrain(p) and blocked[p.y * W + p.x] == 0


func is_cave(p: Vector2i) -> bool:
	return caves.has(p)


## Image de la case dans la bande « tiles.png » (plateau = version plus claire).
func tile_index(x: int, y: int) -> int:
	var t := at(x, y)
	if z == 1:
		return 12 if t == T.MOUNTAIN else 11
	var high := height[y * W + x] == 1
	match t:
		T.GRASS:
			var h := ((x * 73856093) ^ (y * 19349663)) * 2654435761 & 0xFFFFFFFF
			var r := float(h % 1000) / 1000.0
			var v := 2 if r < 0.06 else 1 if r < 0.2 else 0
			return 7 + v if high else v
		T.SAND:
			return 3
		T.WATER:
			return 4
		T.ROCKY:
			return 10 if high else 5
	return 6


# ---------------------------------------------------------------- Graphe de chemins

func _id(p: Vector2i) -> int:
	return p.y * W + p.x


func _build_graph() -> void:
	graph.clear()
	if graph.get_point_capacity() < W * H:
		graph.reserve_space(W * H)
	for y in H:
		for x in W:
			graph.add_point(y * W + x, Vector2(x, y))
	for y in H:
		for x in W:
			var p := Vector2i(x, y)
			for d in [Vector2i(1, 0), Vector2i(0, 1), Vector2i(1, 1), Vector2i(-1, 1)]:
				var n: Vector2i = p + d
				if inside(n) and _can_link(p, n):
					graph.connect_points(_id(p), _id(n))
			if blocked[y * W + x]:
				graph.set_point_disabled(y * W + x, true)


func _can_link(a: Vector2i, b: Vector2i) -> bool:
	if not _walk_terrain(a) or not _walk_terrain(b) or not can_step(a, b):
		return false
	if a.x != b.x and a.y != b.y:
		# En diagonale : pas de coin coupé (obstacle, eau, falaise).
		var c1 := Vector2i(b.x, a.y)
		var c2 := Vector2i(a.x, b.y)
		for c in [c1, c2]:
			if not walkable(c) or not can_step(a, c) or not can_step(c, b):
				return false
	return true


func _relink(a: Vector2i, b: Vector2i) -> void:
	if not inside(a) or not inside(b):
		return
	var want := _can_link(a, b)
	var has := graph.are_points_connected(_id(a), _id(b))
	if want and not has:
		graph.connect_points(_id(a), _id(b))
	elif has and not want:
		graph.disconnect_points(_id(a), _id(b))


## Une case a changé (obstacle, terrain, rampe) : on recalcule ses liens et les diagonales qui la frôlent.
func _relink_around(p: Vector2i) -> void:
	for dy in [-1, 0, 1]:
		for dx in [-1, 0, 1]:
			var q: Vector2i = p + Vector2i(dx, dy)
			if not inside(q):
				continue
			for d in DIRS8:
				_relink(q, q + d)


func set_blocked(p: Vector2i, b: bool) -> void:
	if not inside(p):
		return
	var v := 1 if (b or objects.has(p) or buildings.has(p)) else 0
	blocked[_id(p)] = v
	graph.set_point_disabled(_id(p), v == 1)
	_relink_around(p)


func set_ramp(p: Vector2i, on := true) -> void:
	if inside(p):
		ramps[_id(p)] = 1 if on else 0
		_relink_around(p)


## Creuse la roche : la case devient un sol de rocaille, à la hauteur de celui qui creuse.
func dig(p: Vector2i, h: int) -> bool:
	if not inside(p) or at(p.x, p.y) != T.MOUNTAIN:
		return false
	terrain[_id(p)] = T.ROCKY
	height[_id(p)] = h
	_relink_around(p)
	return true


## Ouvre une salle autour d'un puits de mine ou d'une grotte (sous-sol).
func carve(c: Vector2i, radius := 1) -> void:
	for y in range(c.y - radius, c.y + radius + 1):
		for x in range(c.x - radius, c.x + radius + 1):
			var p := Vector2i(x, y)
			if not inside(p):
				continue
			terrain[_id(p)] = T.ROCKY
			objects.erase(p)
			blocked[_id(p)] = 1 if buildings.has(p) else 0
			graph.set_point_disabled(_id(p), blocked[_id(p)] == 1)
	for y in range(c.y - radius - 1, c.y + radius + 2):
		for x in range(c.x - radius - 1, c.x + radius + 2):
			var p := Vector2i(x, y)
			if inside(p):
				for d in DIRS8:
					_relink(p, p + d)


func path(from: Vector2i, to: Vector2i) -> Array[Vector2i]:
	var out: Array[Vector2i] = []
	if not inside(from) or not inside(to):
		return out
	if from == to:
		out.append(from)
		return out
	var was := graph.is_point_disabled(_id(from))
	graph.set_point_disabled(_id(from), false)  # on peut toujours repartir de sa propre case
	var ids := graph.get_id_path(_id(from), _id(to))
	graph.set_point_disabled(_id(from), was)
	for i in ids:
		out.append(Vector2i(i % W, i / W))
	return out


## Chemin jusqu'à une case voisine de t (ressource, bête, bâtiment), la plus proche d'abord.
func path_next_to(from: Vector2i, t: Vector2i) -> Array[Vector2i]:
	var cands: Array[Vector2i] = []
	for d in DIRS8:
		var c: Vector2i = t + d
		if c == from or walkable(c):
			cands.append(c)
	cands.sort_custom(func(a, b): return _near_score(a, from) < _near_score(b, from))
	for c in cands:
		var p := path(from, c)
		if not p.is_empty():
			return p
	return [] as Array[Vector2i]


func _near_score(c: Vector2i, from: Vector2i) -> float:
	return Vector2(c).distance_squared_to(Vector2(from))


## Ressource la plus proche (en distance de marche) d'un type voulu, non réservée, déjà explorée.
## Renvoie {target, stand} : la ressource et la case d'où la récolter.
func nearest_resource(from: Vector2i, types: Array, reserved: Dictionary, max_steps := 1600) -> Dictionary:
	var seen := {from: true}
	var queue: Array[Vector2i] = [from]
	var head := 0
	while head < queue.size() and head < max_steps:
		var c := queue[head]
		head += 1
		for d in DIRS4:
			var n: Vector2i = c + d
			if seen.has(n) or not inside(n):
				continue
			seen[n] = true
			var o = objects.get(n)
			if o != null and types.has(o["type"]) and not reserved.has(n) and harvestable(o) and (fog == null or fog.is_explored(n)):
				return {"target": n, "stand": c}
			if walkable(n) and can_step(c, n):
				queue.append(n)
	return {}


## Paroi de roche la plus proche à creuser (montagne en surface, paroi au sous-sol).
func nearest_wall(from: Vector2i, reserved: Dictionary, max_steps := 1600) -> Dictionary:
	var seen := {from: true}
	var queue: Array[Vector2i] = [from]
	var head := 0
	while head < queue.size() and head < max_steps:
		var c := queue[head]
		head += 1
		for d in DIRS4:
			var n: Vector2i = c + d
			if seen.has(n) or not inside(n):
				continue
			seen[n] = true
			if at(n.x, n.y) == T.MOUNTAIN and not reserved.has(n) and n.x > 0 and n.y > 0 and n.x < W - 1 and n.y < H - 1 and (fog == null or fog.is_explored(n)):
				return {"target": n, "stand": c}
			if walkable(n) and can_step(c, n):
				queue.append(n)
	return {}


## Case praticable la plus proche qui borde l'inconnu (pour l'éclaireur).
func nearest_frontier(from: Vector2i, max_steps := 6000) -> Vector2i:
	if fog == null:
		return Vector2i(-1, -1)
	var seen := {from: true}
	var queue: Array[Vector2i] = [from]
	var head := 0
	while head < queue.size() and head < max_steps:
		var c := queue[head]
		head += 1
		if c != from and fog.near_unknown(c, 2):
			return c
		for d in DIRS4:
			var n: Vector2i = c + d
			if seen.has(n) or not walkable(n) or not can_step(c, n):
				continue
			seen[n] = true
			queue.append(n)
	return Vector2i(-1, -1)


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
		blocked[_id(p)] = 0
	objects.clear()
	for e in a:
		var p := Vector2i(int(e[0]), int(e[1]))
		objects[p] = {"type": e[2], "berries": e[3], "regrow_at": float(e[4])}
		blocked[_id(p)] = 1
	_build_graph()


## Case praticable voisine d'une cible (ressource, bâtiment), la plus proche de « from ».
func stand_for(t: Vector2i, from: Vector2i) -> Vector2i:
	var best := Vector2i(-1, -1)
	var bd := INF
	for d in DIRS8:
		var c: Vector2i = t + d
		if not walkable(c) and c != from:
			continue
		var s := Vector2(c).distance_squared_to(Vector2(from)) + (0.5 if d.x != 0 and d.y != 0 else 0.0)
		if s < bd:
			bd = s
			best = c
	return best
