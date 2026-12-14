extends SceneTree
## Vérifie l'écran d'accueil : affichage, nouvelle partie, démarrage.
func _initialize():
	var m = load("res://scenes/main.tscn").instantiate()
	root.add_child(m)
	for i in 10: await process_frame
	var dir := OS.get_user_data_dir() + "/shots/"
	root.get_texture().get_image().save_png(dir + "10_accueil.png")
	m.current._setup()
	for i in 5: await process_frame
	root.get_texture().get_image().save_png(dir + "11_nouvelle.png")
	m.start_new(m.current.game_options())
	for i in 30: await process_frame
	print("partie lancée : ", m.current.villagers.size(), " villageois, chef ", m.current.villagers[0].vname)
	m.current.delete_save()
	quit()
