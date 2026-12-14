extends Node
## Pilote de test automatique : lancé avec « -- --test ». Simule le jeu, touche l'écran, prend des captures.

var main: Node
var shots := "user://shots"
var step := 0
var t := 0.0
var errors := []

func _ready() -> void:
	main = get_parent()
	DirAccess.make_dir_recursive_absolute(OS.get_user_data_dir() + "/shots")

func shot(name: String) -> void:
	if DisplayServer.get_name() == "headless":
		return
	await RenderingServer.frame_post_draw
	get_viewport().get_texture().get_image().save_png(OS.get_user_data_dir() + "/shots/%s.png" % name)
	print("capture ", name)

## Les positions du test sont en coordonnées de jeu ; l'écran réel peut être plus grand (ex. 2x sur téléphone).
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

func world_to_screen(p: Vector2) -> Vector2:
	return get_viewport().get_canvas_transform() * p

func check(cond: bool, msg: String) -> void:
	print(("OK   " if cond else "FAIL ") + msg)
	if not cond:
		errors.append(msg)

func wait(sec: float) -> void:
	await get_tree().create_timer(sec, true, false, true).timeout

func run() -> void:
	await wait(0.5)
	await shot("01_debut")
	var res0: int = main.resources["wood"] + main.resources["stone"] + main.resources["food"]
	main.speed = 6.0
	await wait(12.0)
	var res1: int = main.resources["wood"] + main.resources["stone"] + main.resources["food"]
	print("ressources ", main.resources, " heure ", main.hour())
	check(res1 > res0, "les villageois récoltent et déposent (%d -> %d)" % [res0, res1])
	main.speed = 1.0
	await shot("02_recolte")
	# Glisser la carte avec un doigt
	var cam0: Vector2 = main.cam.position
	touch(Vector2(480, 300), true)
	for i in 10:
		drag(Vector2(480 - i * 10, 300), Vector2(-10, 0))
		await get_tree().process_frame
	touch(Vector2(380, 300), false)
	await get_tree().process_frame
	check(main.cam.position.x > cam0.x + 20, "glisser un doigt déplace la carte (%.0f -> %.0f)" % [cam0.x, main.cam.position.x])
	check(main.selected == null, "un glissement ne sélectionne rien")
	# Pincer pour zoomer
	var z0: float = main.cam.zoom.x
	touch(Vector2(400, 270), true, 0)
	touch(Vector2(560, 270), true, 1)
	for i in 8:
		drag(Vector2(560 + (i + 1) * 10, 270), Vector2(10, 0), 1)
		await get_tree().process_frame
	touch(Vector2(400, 270), false, 0)
	touch(Vector2(640, 270), false, 1)
	await get_tree().process_frame
	check(main.cam.zoom.x > z0 * 1.2, "pincer zoome (%.2f -> %.2f)" % [z0, main.cam.zoom.x])
	check(main.selected == null, "pincer ne sélectionne rien")
	# Toucher un villageois le sélectionne
	var v: Villager = main.villagers[0]
	main.speed = 0.0
	await get_tree().process_frame
	var sp := world_to_screen(v.position)
	touch(sp, true)
	await get_tree().process_frame
	touch(sp, false)
	await get_tree().process_frame
	check(main.selected == v, "toucher un villageois le sélectionne")
	await shot("03_fiche")
	# Ordre de déplacement
	var dest: Vector2i = main.world.nearest_free(main.world.spawn + Vector2i(0, 4))
	var dp := world_to_screen(Villager._px(dest))
	touch(dp, true)
	await get_tree().process_frame
	touch(dp, false)
	await get_tree().process_frame
	check(v.state == Villager.S.MOVE, "toucher la carte envoie le villageois")
	main.speed = 4.0
	await wait(3.0)
	check(v.tile.distance_to(dest) <= 1.5, "le villageois arrive à destination (%s / %s)" % [v.tile, dest])
	main.speed = 1.0
	# Appui long sur une ressource
	var tree_p := Vector2i(-1, -1)
	for p in main.world.objects:
		if main.world.objects[p]["type"] == "tree":
			tree_p = p
			break
	main.cam.position = Villager._px(tree_p)
	main.select(null)
	await get_tree().process_frame
	var tp := world_to_screen(Villager._px(tree_p))
	touch(tp, true)
	await wait(0.8)
	touch(tp, false)
	await get_tree().process_frame
	check(main.ui.info_panel.visible and main.ui.info_title.text == "Arbre", "appui long : infos de l'arbre (%s)" % main.ui.info_title.text)
	check(main.selected == null, "l'appui long n'est pas un toucher")
	await shot("04_appui_long")
	main.ui.info_panel.visible = false
	main.cam.position = Villager._px(main.world.spawn)
	# Fenêtres : une seule à la fois, la carte gelée dessous
	main.ui.open_team()
	await wait(0.2)
	await shot("05_equipe")
	var c0: Vector2 = main.cam.position
	touch(Vector2(480, 300), true)
	for i in 6:
		drag(Vector2(480 - i * 12, 300), Vector2(-12, 0))
	touch(Vector2(408, 300), false)
	await get_tree().process_frame
	check(main.cam.position == c0, "la carte ne bouge pas sous une fenêtre")
	main.ui.open_build()
	await wait(0.2)
	check(main.ui.current_window == "build", "une seule fenêtre ouverte (Construire)")
	await shot("06_construire")
	main.ui.open_menu()
	await wait(0.2)
	await shot("07_menu")
	main.ui.close_window()
	# Construction d'un champ
	main.resources["wood"] += 20
	main.start_build("field")
	var fp: Vector2i = main.world.nearest_free(main.world.spawn + Vector2i(3, 3))
	main.cam.position = Villager._px(fp)
	await get_tree().process_frame
	await get_tree().process_frame
	var fsp := world_to_screen(Villager._px(fp))
	touch(fsp, true)
	await get_tree().process_frame
	touch(fsp, false)
	await get_tree().process_frame
	check(main.sites.has(fp), "chantier posé")
	main.speed = 6.0
	await wait(8.0)
	check(not main.sites.has(fp) and main.built.get(fp) == "field", "le chantier est terminé par les villageois")
	# Nuit
	main.time = main.DAY_LEN * (22.0 - 7.0) / 24.0
	await wait(6.0)
	print("nuit: ", main.is_night(), " états ", main.villagers.map(func(x): return x.state))
	var sleeping: int = main.villagers.filter(func(x): return x.state == Villager.S.SLEEP).size()
	check(main.is_night() and sleeping >= 1, "la nuit, les villageois dorment près du feu (%d)" % sleeping)
	main.speed = 0.0
	main.cam.position = Villager._px(main.world.spawn)
	main.cam.zoom = Vector2(2, 2)
	await wait(0.3)
	await shot("08_nuit")
	print("RESULTAT: ", "ECHEC " + str(errors) if errors else "TOUT VA BIEN")
	get_tree().quit(1 if errors else 0)
