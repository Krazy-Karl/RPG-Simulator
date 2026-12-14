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
	var deer: Beast = g._add_beast("deer", g.world.nearest_free(hunter.tile + Vector2i(6, 0)))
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
	print("chef : santé %d, combat niv. %d" % [hero.health, hero.level("combat")])
	g.ui.open_gear()
	await wait(0.2)
	await shot("09_equipement")
	g.ui.open_sheet(hero)
	await wait(0.2)
	await shot("10_fiche_equipement")
	g.ui.close_window()

	# --- Sauvegarde et chargement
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
	g.speed = 3.0
	await wait(3.0)
	check(g.villagers.all(func(x): return is_instance_valid(x)), "la partie chargée tourne")
	g.delete_save()

	print("RESULTAT: ", "ECHEC " + str(errors) if errors else "TOUT VA BIEN")
	get_tree().quit(1 if errors else 0)
