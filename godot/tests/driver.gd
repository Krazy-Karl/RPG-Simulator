extends Node
## Pilote de test automatique : lancé avec « -- --autotest ». Joue la partie, touche l'écran, prend des captures.

var g: Node
var errors := []


func shot(name: String) -> void:
	if DisplayServer.get_name() == "headless":
		return
	await RenderingServer.frame_post_draw
	DirAccess.make_dir_recursive_absolute(OS.get_user_data_dir() + "/shots")
	get_viewport().get_texture().get_image().save_png(OS.get_user_data_dir() + "/shots/%s.png" % name)
	print("capture ", name)


func win(p: Vector2) -> Vector2:
	return get_tree().root.get_final_transform() * p


func touch(pos: Vector2, pressed: bool, index := 0) -> void:
	var e := InputEventScreenTouch.new()
	e.index = index
	e.position = win(pos)
	e.pressed = pressed
	Input.parse_input_event(e)


func drag(pos: Vector2, rel: Vector2, index := 0) -> void:
	var e := InputEventScreenDrag.new()
	e.index = index
	e.position = win(pos)
	e.relative = win(rel) - win(Vector2.ZERO)
	Input.parse_input_event(e)


func tap(pos: Vector2) -> void:
	touch(pos, true)
	await get_tree().process_frame
	touch(pos, false)
	await get_tree().process_frame


func on_screen(wp: Vector2) -> Vector2:
	return get_viewport().get_canvas_transform() * wp


func look(wp: Vector2) -> void:
	g.follow = null
	g.cam.position = wp
	await get_tree().process_frame
	await get_tree().process_frame


func check(cond: bool, msg: String) -> void:
	print(("OK   " if cond else "FAIL ") + msg)
	if not cond:
		errors.append(msg)


func wait(sec: float) -> void:
	await get_tree().create_timer(sec, true, false, true).timeout


func total(item: String) -> int:
	return g.stock.get(item, 0) + g.carried(item)


func run() -> void:
	g = get_parent().current
	await wait(0.5)
	check(g.villagers.size() == 3, "3 villageois au départ")
	await shot("01_debut")

	# --- Travail autonome
	var before: int = total("wood") + total("stone") + total("food")
	g.speed = 3.0
	await wait(15.0)
	var after: int = total("wood") + total("stone") + total("food")
	check(after > before, "les villageois libres récoltent seuls (%d -> %d)" % [before, after])
	print("stock ", g.stock, " porté bois ", g.carried("wood"), " heure ", g.clock.label())
	g.speed = 1.0

	# --- Sélection et ordre de récolte au toucher
	var v: Villager = g.villagers[1]
	g.speed = 0.0
	await look(v.position)
	await tap(on_screen(v.position))
	check(g.selection == [v], "toucher un villageois le sélectionne")
	var tree := Vector2i(-1, -1)
	var bd := INF
	for p in g.world.objects:
		if g.world.objects[p]["type"] == "tree" and not g.reserved.has(p):
			var d := Vector2(p).distance_to(Vector2(v.tile))
			if d < bd:
				bd = d
				tree = p
	await look(Villager.px(tree))
	await tap(on_screen(Villager.px(tree)))
	check(not v.queue.is_empty() and v.queue[0]["kind"] == "harvest", "toucher un arbre donne l'ordre de le couper")
	await shot("02_ordre")
	g.speed = 3.0
	await wait(10.0)
	check(not g.world.objects.has(tree), "l'arbre visé est coupé")

	# --- Construction : plan, livraison, chantier
	g.stock["wood"] = g.stock.get("wood", 0) + 30
	var spot: Vector2i = g.spawn + Vector2i(-3, 2)
	while g.can_place("stock", spot) != "":
		spot += Vector2i(-1, 0)
	g.select_only(null)
	g.start_build("stock")
	g.speed = 0.0
	await look(Villager.px(spot))
	await tap(on_screen(Villager.px(spot)))
	var site_id: int = g.world.buildings.get(spot, 0)
	check(site_id != 0 and not g.buildings[site_id]["built"], "plan d'entrepôt posé")
	g.speed = 3.0
	await wait(16.0)
	check(site_id != 0 and g.buildings.has(site_id) and g.buildings[site_id]["built"], "l'entrepôt est construit (matériaux livrés)")
	print("capacité ", g.total_capacity())

	# --- Faim : un villageois affamé va manger
	g.stock["food"] = 20
	var hv: Villager = g.villagers[2]
	hv.inv = Inventory.new()
	hv.hunger = 20.0
	hv.clear_orders()
	hv.timer = 0.0
	await wait(8.0)
	check(hv.hunger > 40.0, "un villageois affamé va manger au stock (faim %d)" % hv.hunger)

	# --- Glisser et pincer
	g.speed = 1.0
	g.select_only(null)
	await look(Villager.px(g.spawn))
	var cam0: Vector2 = g.cam.position
	touch(Vector2(480, 300), true)
	for i in 10:
		drag(Vector2(480 - i * 10, 300), Vector2(-10, 0))
		await get_tree().process_frame
	touch(Vector2(380, 300), false)
	await get_tree().process_frame
	check(g.cam.position.x > cam0.x + 20, "glisser un doigt déplace la carte")
	var z0: float = g.cam.zoom.x
	touch(Vector2(400, 270), true, 0)
	touch(Vector2(560, 270), true, 1)
	for i in 8:
		drag(Vector2(560 + (i + 1) * 10, 270), Vector2(10, 0), 1)
		await get_tree().process_frame
	touch(Vector2(400, 270), false, 0)
	touch(Vector2(640, 270), false, 1)
	await get_tree().process_frame
	check(g.cam.zoom.x > z0 * 1.2, "pincer zoome")
	check(g.selection.is_empty(), "glisser et pincer ne sélectionnent rien")

	# --- Fenêtres
	g.ui.open_build()
	await wait(0.2)
	await shot("03_construire")
	g.ui.open_village()
	await wait(0.2)
	await shot("04_village")
	g.ui.open_sheet(g.villagers[0])
	await wait(0.2)
	await shot("05_fiche")
	g.ui.open_log()
	await wait(0.2)
	await shot("06_journal")
	var c0: Vector2 = g.cam.position
	touch(Vector2(480, 300), true)
	for i in 6:
		drag(Vector2(480 - i * 12, 300), Vector2(-12, 0))
	touch(Vector2(408, 300), false)
	await get_tree().process_frame
	check(g.cam.position == c0, "la carte ne bouge pas sous une fenêtre")
	g.ui.close_window()

	# --- Nuit
	g.clock.minutes = floor(g.clock.minutes / 1440.0) * 1440.0 + 22.5 * 60.0
	for x in g.villagers:
		x.energy = 20.0
	g.speed = 3.0
	await wait(8.0)
	var sleeping: int = g.villagers.filter(func(x): return x.sleeping).size()
	check(g.clock.is_night() and sleeping >= 2, "la nuit, les villageois fatigués dorment (%d)" % sleeping)
	g.speed = 0.0
	await look(Villager.px(g.spawn))
	g.select_only(g.villagers[0])
	await wait(0.3)
	await shot("07_nuit")

	# --- Étape 2 : équipement, chasse, loups, blessures, tanière
	for x in g.villagers:
		x.sleeping = false
		x.energy = 100.0
		x.hunger = 100.0
	g.clock.minutes = floor(g.clock.minutes / 1440.0) * 1440.0 + 1440.0 + 9.0 * 60.0  # le lendemain, 9 h
	g.stock["wood"] = 60
	g.stock["stone"] = 20
	var hunter: Villager = g.villagers[1]
	hunter.occupation = "hunt"
	check(g.craft("spear") and g.craft("shortbow") == false, "fabriquer une lance (l'arc demande une peau)")
	check(hunter.weapon != "", "le chasseur reçoit une arme (%s)" % hunter.weapon)
	var deer_at := Vector2i(-1, -1)
	for r in range(5, 12):
		for d in [Vector2i(r, 0), Vector2i(-r, 0), Vector2i(0, r), Vector2i(0, -r), Vector2i(r, r), Vector2i(-r, r)]:
			var c: Vector2i = g.world.nearest_free(hunter.tile + d)
			if deer_at.x < 0 and g.world.walkable(c) and g.world.path(hunter.tile, c).size() > 0:
				deer_at = c
	var deer: Beast = g._add_beast("deer", deer_at)
	var food0: int = total("food")
	hunter.clear_orders()
	hunter.timer = 0.0
	g.speed = 3.0
	for i in 40:
		await wait(0.5)
		if deer.dead:
			break
	check(deer.dead, "le chasseur abat un cerf")
	await wait(1.0)
	check(total("food") > food0, "le cerf rapporte de la viande (%d -> %d)" % [food0, total("food")])
	# Loup de nuit : un garde armé le tue, un villageois sans arme fuit
	g.clock.minutes = floor(g.clock.minutes / 1440.0) * 1440.0 + 23.0 * 60.0
	var guard: Villager = g.villagers[0]
	guard.occupation = "guard"
	guard.weapon = "spear"
	guard.skills["combat"] = 400.0
	guard.health = 100.0
	guard.energy = 100.0
	for x in g.villagers:
		x.energy = 100.0
		x.clear_orders()
	var wolf: Beast = g._add_beast("wolf", g.world.nearest_free(g.camp_center() + Vector2i(7, 0)))
	for i in 60:
		await wait(0.5)
		if wolf.dead:
			break
	check(wolf.dead, "un garde armé tue le loup qui approche")
	var poor: Villager = g.villagers[2]
	poor.weapon = ""
	poor.gear_lock = true
	poor.clear_orders()
	poor.tile = g.world.nearest_free(g.camp_center() + Vector2i(10, 6))
	poor.position = Villager.px(poor.tile)
	guard.occupation = "wait"
	guard.weapon = ""
	guard.gear_lock = true
	var w2: Beast = g._add_beast("wolf", g.world.nearest_free(poor.tile + Vector2i(2, 0)))
	w2.prowl = Vector2i(-1, -1)
	var d0: float = Vector2(poor.tile).distance_to(Vector2(g.camp_center()))
	await wait(2.5)
	check(Vector2(poor.tile).distance_to(Vector2(g.camp_center())) < d0 or poor.task.get("kind", "") == "flee", "sans arme, on fuit vers le feu")
	g._remove_beast(w2)
	# Blessure : à terre puis relevé
	poor.hurt(500.0, "un loup")
	check(poor.down and g.villagers.has(poor), "à 0 PV on tombe inconscient (pas mort tout de suite)")
	poor.health = 20.0
	await wait(0.5)
	check(not poor.down, "soigné, il se relève")
	poor.hurt(500.0, "un loup")
	poor.hurt(500.0, "un loup")
	check(not g.villagers.has(poor), "frappé encore à terre, il meurt (mort définitive)")
	check(not g.graves.is_empty(), "une tombe marque l'endroit")
	# Tanière : ses gardiens sortent, puis elle tombe
	g.clock.minutes = floor(g.clock.minutes / 1440.0) * 1440.0 + 1440.0 + 10.0 * 60.0
	var hero: Villager = g.villagers[0]
	hero.weapon = "spear"
	hero.armor = "hidearmor"
	hero.skills["combat"] = 3000.0
	for x in g.villagers:
		x.health = 100.0
		x.hunger = 100.0
		if x.weapon == "":
			x.weapon = "club"
	var dp: Vector2i = g.world.nearest_free(g.camp_center() + Vector2i(0, 8))
	g._add_den(dp, 1, g.next_id)
	g.next_id += 1
	var den: Dictionary = g.dens.back()
	g.select_all()
	await look(Villager.px(dp))
	await tap(on_screen(Villager.px(dp)))
	check(not hero.queue.is_empty() and hero.queue[0]["kind"] == "raid", "toucher une tanière donne l'ordre de la détruire")
	await shot("08_taniere")
	for i in 80:
		await wait(0.5)
		if not g.dens.has(den):
			break
	check(not g.dens.has(den), "la tanière est détruite après ses gardiens")
	if g.dens.has(den):
		print("  tanière ", dp, " h", g.world.height_at(dp), " gardiens ", g.beasts.filter(func(b): return b.guard_den == den["id"]).map(func(b): return [b.tile, g.world.height_at(b.tile), b.hp, b.path.size(), b._target() != null, g.world.path_next_to(b.tile, hero.tile).size(), g.world.path_next_to(b.tile, dp).size()]))
		for x in g.villagers:
			print("  ", x.vname, " ", x.tile, " h", g.world.height_at(x.tile), " ", x.thought, " ", x.task.get("kind", ""), " q", x.queue.size())
	print("chef : santé %d, combat niv. %d" % [hero.health, hero.level("combat")])
	g.ui.open_gear()
	await wait(0.2)
	await shot("09_equipement")
	g.ui.open_sheet(hero)
	await wait(0.2)
	await shot("10_fiche_equipement")
	g.ui.close_window()

	await stage3(hero)
	await stage4(hero)
	for st in [preload("res://tests/stage5a.gd"), preload("res://tests/stage5b.gd"), preload("res://tests/stage5c.gd")]:
		if is_instance_valid(hero) and not hero.dead:
			await st.run(self, hero)
	if not is_instance_valid(hero) or hero.dead:
		check(false, "le chef a survécu à l'étape 4")
		hero = g.villagers[0] if not g.villagers.is_empty() else g._add_villager({"name": "Aldric", "hero": true}, g.world.nearest_free(g.camp_center()))

	# --- Sauvegarde et chargement
	var n_explored: int = g.fog.explored.count(1)
	var n_npcs: int = g.npcs.size()
	var n_hamlets: int = g.hamlets.size()
	var n_coins: int = g.coins
	var n_dug: int = g.dug.size()
	var hero_name: String = hero.vname
	g.test_mode = false
	g.save_game()
	g.test_mode = true
	var n_v: int = g.villagers.size()
	var n_b: int = g.buildings.size()
	var wood: int = g.stock.get("wood", 0)
	var n_obj: int = g.world.objects.size()
	get_parent().continue_game()
	await wait(0.5)
	g = get_parent().current
	g.test_mode = true
	check(g.villagers.size() == n_v and g.buildings.size() == n_b and g.stock.get("wood", 0) == wood and g.world.objects.size() == n_obj,
		"sauvegarde puis chargement : tout est conservé (%d/%d villageois, %d/%d bâtiments, %d/%d objets)" % [g.villagers.size(), n_v, g.buildings.size(), n_b, g.world.objects.size(), n_obj])
	check(g.fog.explored.count(1) >= n_explored and g.dug.size() == n_dug and g.under.walkable(mine_spot) and g.entrances().has(mine_spot),
		"chargement : brouillard (%d/%d cases), roche creusée (%d/%d) et mine conservés" % [g.fog.explored.count(1), n_explored, g.dug.size(), n_dug])
	var h2 = g.villagers.filter(func(x): return x.vname == hero_name)
	check(not h2.is_empty() and h2[0].z == hero_z, "chargement : chacun reste sur sa couche")
	check(g.npcs.size() == n_npcs and g.hamlets.size() == n_hamlets and g.coins == n_coins, "chargement : inconnus (%d/%d), hameaux (%d/%d) et pièces conservés" % [g.npcs.size(), n_npcs, g.hamlets.size(), n_hamlets])
	g.speed = 3.0
	await wait(3.0)
	check(g.villagers.all(func(x): return is_instance_valid(x)), "la partie chargée tourne")
	g.delete_save()

	print("RESULTAT: ", "ECHEC " + str(errors) if errors else "TOUT VA BIEN")
	get_tree().quit(1 if errors else 0)


var mine_spot := Vector2i()
var hero_z := 0


func wait_until(cond: Callable, sec: float) -> bool:
	var t := 0.0
	while t < sec:
		if cond.call():
			return true
		await wait(0.25)
		t += 0.25
	return cond.call()


## Étape 3 : brouillard, relief, creusage, mine, sous-sol, araignées, éclaireur.
func stage3(hero: Villager) -> void:
	var w: World = g.world
	var fog: Fog = g.fog
	g.clock.minutes = floor(g.clock.minutes / 1440.0) * 1440.0 + 1440.0 + 9.0 * 60.0
	for x in g.villagers:
		x.health = 100.0
		x.hunger = 100.0
		x.energy = 100.0
	var total_cells: int = w.W * w.H
	check(fog.is_explored(g.spawn) and fog.explored.count(1) < total_cells * 0.6, "brouillard : on ne connaît que les environs (%d/%d cases)" % [fog.explored.count(1), total_cells])

	# Relief : une falaise bloque, une rampe relie plaine et plateau.
	var cliff := false
	var ramp_ok := false
	for y in w.H:
		for x in w.W:
			var p := Vector2i(x, y)
			if not w.walkable(p):
				continue
			for d in World.DIRS4:
				var n: Vector2i = p + d
				if w.walkable(n) and w.height_at(n) != w.height_at(p):
					if w.is_ramp(p) or w.is_ramp(n):
						ramp_ok = ramp_ok or w.graph.are_points_connected(w._id(p), w._id(n))
					elif not w.graph.are_points_connected(w._id(p), w._id(n)):
						cliff = true
	check(cliff and ramp_ok, "relief : les falaises bloquent, les rampes relient plaine et plateau")
	var high := Vector2i(-1, -1)
	var bd := INF
	for y in w.H:
		for x in w.W:
			var p := Vector2i(x, y)
			if w.walkable(p) and w.height_at(p) == 1 and not w.is_ramp(p) and Vector2(p).distance_to(Vector2(g.spawn)) < bd and not w.path(g.spawn, p).is_empty():
				bd = Vector2(p).distance_to(Vector2(g.spawn))
				high = p
	var pth: Array = w.path(g.spawn, high) if high.x >= 0 else []
	check(high.x >= 0 and pth.any(func(c): return w.is_ramp(c)), "le chemin vers le plateau passe par une rampe")

	# Creuser la montagne
	g.speed = 0.0
	w.fog = null
	var wall: Dictionary = w.nearest_wall(hero.tile, {}, 8000)
	w.fog = fog
	check(not wall.is_empty(), "il y a une montagne à creuser")
	if not wall.is_empty():
		var t: Vector2i = wall["target"]
		fog.reveal(t, 2, false)
		var stone0: int = hero.inv.count("stone")
		hero.order({"kind": "dig", "at": t, "z": 0})
		g.speed = 3.0
		await wait_until(func(): return w.at(t.x, t.y) != World.T.MOUNTAIN, 60.0)
		check(w.at(t.x, t.y) == World.T.ROCKY and hero.inv.count("stone") > stone0, "creuser la montagne la change en rocaille (+pierre)")

	# Entrée de mine : posée et construite
	g.speed = 0.0
	g.set_view(0)
	mine_spot = Vector2i(-1, -1)
	for r in range(3, 9):
		for dy in range(-r, r + 1):
			for dx in range(-r, r + 1):
				var c: Vector2i = g.camp_center() + Vector2i(dx, dy)
				if mine_spot.x < 0 and g.can_place("mine", c) == "" and w.walkable(c) and not w.path(g.camp_center() + Vector2i(0, 1), c).is_empty():
					mine_spot = c
	check(mine_spot.x >= 0, "on trouve où poser l'entrée de mine")
	var mb: Dictionary = g._add_building("mine", mine_spot, false)
	mb["delivered"] = {"wood": 15, "stone": 5}
	g.build_work(mb, 100.0, hero)
	check(mb["built"] and g.under.walkable(mine_spot) and g.entrances().has(mine_spot), "l'entrée de mine ouvre une salle au sous-sol")
	await wait(0.2)
	check(g.ui.view_btn.visible, "le bouton Sous-sol apparaît")

	# Descendre : on regarde le sous-sol et on touche une case de la salle.
	g.select_only(hero)
	await tap(g.ui.view_btn.get_global_rect().get_center())
	check(g.view_z == 1, "le bouton montre le sous-sol")
	var room := mine_spot + Vector2i(1, 0)
	await look(Villager.px(room))
	await tap(on_screen(Villager.px(room)))
	check(not hero.queue.is_empty() and hero.queue[0]["kind"] == "move" and int(hero.queue[0]["z"]) == 1, "toucher le sous-sol donne un ordre sur cette couche")
	g.set_view(0)
	g.speed = 3.0
	await wait_until(func(): return hero.z == 1, 40.0)
	check(hero.z == 1 and g.view_z == 1, "le villageois descend par la mine (la vue le suit)")
	await wait(1.0)
	await look(hero.position)
	await shot("11_sous_sol")

	# Filon de fer : extraction
	var u: World = g.under
	var ore := Vector2i(-1, -1)
	for d in World.DIRS8:
		var c: Vector2i = mine_spot + d
		if ore.x < 0 and u.walkable(c) and c != hero.tile and c != mine_spot:
			ore = c
	u.objects[ore] = {"type": "iron", "berries": true, "regrow_at": 0.0}
	u.set_blocked(ore, true)
	g._make_object_sprite(ore, 1)
	var iron0: int = hero.inv.count("iron")
	hero.order({"kind": "harvest", "at": ore, "z": 1})
	await wait_until(func(): return not u.objects.has(ore), 30.0)
	check(not u.objects.has(ore) and hero.inv.count("iron") >= iron0 + 2, "extraire un filon de fer (+2 fer)")

	# Creuser une galerie
	var gal := Vector2i(-1, -1)
	for d in [Vector2i(2, 0), Vector2i(-2, 0), Vector2i(0, 2), Vector2i(0, -2)]:
		var c: Vector2i = mine_spot + d
		if gal.x < 0 and u.at(c.x, c.y) == World.T.MOUNTAIN:
			gal = c
	if gal.x >= 0:
		hero.order({"kind": "dig", "at": gal, "z": 1})
		await wait_until(func(): return u.at(gal.x, gal.y) != World.T.MOUNTAIN, 30.0)
		check(u.walkable(gal), "creuser une galerie au sous-sol")

	# Araignée géante
	var sp_at: Vector2i = u.nearest_free(mine_spot + Vector2i(-1, -1))
	var spider: Beast = g._add_beast("spider", sp_at, 1)
	await wait_until(func(): return spider.dead or not is_instance_valid(spider), 40.0)
	check(not is_instance_valid(spider) or spider.dead, "une araignée attaque sous terre, le chef armé l'abat")
	check(hero.inv.count("fang") >= 1 or g.stock.get("fang", 0) >= 1, "l'araignée laisse un croc")
	check(g.beasts.all(func(b): return b.kind != "spider" or b.z == 1), "les araignées restent au sous-sol")

	# Remonter
	hero.order({"kind": "move", "at": g.camp_center() + Vector2i(0, 2), "z": 0})
	await wait_until(func(): return hero.z == 0, 40.0)
	check(hero.z == 0 and g.view_z == 0, "le villageois remonte à la surface")
	hero_z = hero.z

	# Éclaireur
	var scout: Villager = g.villagers[1] if g.villagers.size() > 1 else hero
	scout.clear_orders()
	scout.occupation = "explore"
	var e0: int = fog.explored.count(1)
	await wait(20.0)
	check(fog.explored.count(1) > e0 + 30, "l'éclaireur découvre de nouvelles terres (%d -> %d cases)" % [e0, fog.explored.count(1)])
	g.speed = 0.0
	g.cam.zoom = Vector2(0.7, 0.7)
	await look(scout.position)
	await shot("12_brouillard")
	g.cam.zoom = Vector2(1.6, 1.6)
	g.ui.info_at(Vector2i(0, 0) if not fog.is_explored(Vector2i(0, 0)) else Vector2i(w.W - 1, w.H - 1), null)
	scout.occupation = "free"



## Étape 4 : inconnus, confiance, recrutement, hameaux, factions, commerce, raids, remparts.
func stage4(hero: Villager) -> void:
	g.speed = 0.0
	g.set_view(0)
	g.clock.minutes = floor(g.clock.minutes / 1440.0) * 1440.0 + 1440.0 + 9.0 * 60.0
	for x in g.villagers:
		x.health = x.max_health()
		x.hunger = 100.0
		x.energy = 100.0
		x.clear_orders()
	check(g.hamlets.any(func(h): return h.get("city", false)), "une ville existe dès le départ")
	check(g.npcs.any(func(n): return n.hamlet_id != 0), "la ville a des habitants")

	# Un voyageur : on lui parle, on lui offre un cadeau, on le recrute.
	var st: Villager = g.spawn_stranger()
	check(st != null and not g.villagers.has(st) and g.npcs.has(st), "un voyageur apparaît près du camp (hors de l'équipe)")
	if st == null:
		return
	st.traits = ["hardworking", "frugal"]
	st.tile = g.world.nearest_free(hero.tile + Vector2i(3, 1))
	st.position = Villager.px(st.tile)
	st.path.clear()
	g._update_fog()
	g.select_only(hero)
	await look(st.position)
	await tap(on_screen(st.position))
	check(g.ui.current_window == "npc", "toucher le voyageur ouvre sa fiche (confiance, besoins)")
	await shot("13_inconnu")
	g.ui.close_window()
	var t0: float = st.trust
	hero.order({"kind": "talk", "at": st.tile, "id": st.id, "what": "chat"})
	g.speed = 3.0
	await wait_until(func(): return st.trust > t0, 30.0)
	check(st.trust > t0, "discuter augmente la confiance (%d -> %d)" % [t0, st.trust])
	var t1: float = st.trust
	g.stock["food"] = max(10, g.stock.get("food", 0))
	hero.order({"kind": "talk", "at": st.tile, "id": st.id, "what": "gift"})
	await wait_until(func(): return st.trust > t1, 30.0)
	check(st.trust > t1, "un cadeau augmente la confiance (%d -> %d)" % [t1, st.trust])
	st.trust = 30.0
	g.recruit(st)
	check(not st.recruited, "pas assez de confiance : il refuse")
	st.trust = 100.0
	var team0: int = g.villagers.size()
	hero.order({"kind": "talk", "at": st.tile, "id": st.id, "what": "recruit"})
	await wait_until(func(): return st.recruited, 30.0)
	check(st.recruited and g.villagers.size() == team0 + 1 and not g.npcs.has(st), "recruté, il rejoint l'équipe")
	check(st.traits_text() != "", "il garde ses traits (%s)" % st.traits_text())

	# Un hameau se fonde et grandit
	g.speed = 0.0
	var h: Dictionary = g._found_hamlet(false)
	check(not h.is_empty(), "un hameau se fonde")
	if not h.is_empty():
		for i in 6:
			h["wealth"] = 99.0
			g._grow_hamlet(h, true)
		var hb: Array = g.buildings.values().filter(func(b): return int(b.get("owner", 0)) == h["id"])
		check(hb.size() >= 4, "le hameau construit ses maisons (%d bâtiments)" % hb.size())
		check(g.capacity()["general"] < 2000 and not g.sites().any(func(b): return int(b.get("owner", 0)) != 0), "les bâtiments du hameau ne comptent pas pour le village")
		# Attaquer un habitant : il riposte et le hameau s'en souvient
		var res = g.npcs.filter(func(n): return n.hamlet_id == h["id"])
		if not res.is_empty():
			var r0: float = h["rel"]
			res[0].hurt(1.0, hero.vname, hero)
			check(res[0].aggro and h["rel"] < r0 and not h["memory"].is_empty(), "frapper un habitant : il devient hostile, la relation baisse (%d -> %d)" % [r0, h["rel"]])
		# Commerce : un villageois sur place
		h["rel"] = 20.0
		hero.tile = g.world.nearest_free(Vector2i(h["x"], h["y"] + 3))
		hero.position = Villager.px(hero.tile)
		hero.clear_orders()
		g.coins = 200
		var m: Dictionary = g.market(h)
		m["items"]["food"] = 20
		var food0: int = g.stock.get("food", 0)
		var msg: String = g.trade(h, "food", 5)
		check(g.coins < 200 and g.stock.get("food", 0) == food0 + 5, "acheter 5 nourriture au hameau (%s)" % msg)
		var c1: int = g.coins
		msg = g.trade(h, "food", -5)
		check(g.coins > c1, "vendre 5 nourriture (%s)" % msg)
		g.fog.reveal(Vector2i(h["x"], h["y"]), 6)
		g.ui.open_hamlet(h)
		await wait(0.2)
		await shot("14_hameau")
		g.ui.close_window()
		hero.tile = g.world.nearest_free(g.camp_center() + Vector2i(1, 2))
		hero.position = Villager.px(hero.tile)

	# Remparts : une palissade encaisse les coups et tombe
	var pal_at := Vector2i(-1, -1)
	for r in range(3, 8):
		for d in [Vector2i(r, r), Vector2i(-r, r), Vector2i(r, -r)]:
			var c: Vector2i = g.camp_center() + d
			if pal_at.x < 0 and g.can_place("palisade", c) == "":
				pal_at = c
	var pal: Dictionary = g._add_building("palisade", pal_at, true)
	check(pal.get("hp", 0.0) == 60.0 and not g.world.walkable(pal_at), "une palissade bloque le passage (60 PV)")
	g.damage_building(pal, 30.0)
	check(g.buildings.has(pal["id"]), "elle encaisse les coups")
	g.damage_building(pal, 40.0)
	check(not g.buildings.has(pal["id"]) and g.world.walkable(pal_at), "puis elle tombe")

	# Tour de guet : tire sur un loup proche
	var tw_at := Vector2i(-1, -1)
	for r in range(3, 9):
		for d in [Vector2i(-r, -r), Vector2i(r, 0), Vector2i(0, r), Vector2i(-r, 0)]:
			var c: Vector2i = g.camp_center() + d
			if tw_at.x < 0 and g.can_place("tower", c) == "":
				tw_at = c
	g._add_building("tower", tw_at, true)
	var wolf: Beast = g._add_beast("wolf", g.world.nearest_free(tw_at + Vector2i(3, 0)))
	wolf.guard_den = 999  # reste le jour
	var hp0: float = wolf.hp
	g.tower_cd = 0.0
	g._update_towers(0.1)
	check(wolf.dead or wolf.hp < hp0, "la tour de guet tire sur le loup")
	if is_instance_valid(wolf) and not wolf.dead:
		g._remove_beast(wolf)

	# Raid de pillards : les villageois armés le repoussent
	for x in g.villagers:
		x.weapon = "spear" if x.weapon == "" else x.weapon
		x.armor = "hidearmor"
		x.skills["combat"] = 3000.0
		x.health = x.max_health()
		x.clear_orders()
	g.spawn_raid()
	var raiders: Array = g.npcs.filter(func(n): return n.raider)
	if raiders.size() < 2:
		print("debug raid : camp %s, case de départ %s" % [g.camp_center(), g.world.nearest_free(g.camp_center() + Vector2i(0, 1))])
	check(raiders.size() >= 2, "un raid arrive par un bord de la carte (%d pillards)" % raiders.size())
	for r in raiders:
		r.tile = g.world.nearest_free(g.camp_center() + Vector2i(4, 4))
		r.position = Villager.px(r.tile)
	g.speed = 3.0
	await wait(1.0)
	await look(Villager.px(g.camp_center() + Vector2i(3, 3)))
	await shot("15_raid")
	await wait_until(func(): return not g.npcs.any(func(n): return n.raider), 60.0)
	check(not g.npcs.any(func(n): return n.raider), "le raid est repoussé")
	check(g.villagers.size() >= 2, "l'équipe a tenu (%d villageois)" % g.villagers.size())
	g.speed = 0.0
