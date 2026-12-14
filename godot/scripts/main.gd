extends Node
## Aiguillage : écran d'accueil ou partie en cours.

var current: Node
var test_mode := false


func _ready() -> void:
	randomize()
	test_mode = OS.get_cmdline_user_args().has("--autotest")
	if test_mode:
		# Hasard reproductible pour les tests (RPG_SEED pour en essayer un autre)
		var rs := OS.get_environment("RPG_SEED")
		seed(int(rs) if rs.is_valid_int() else 1)
		print("graine des tests : %d" % (int(rs) if rs.is_valid_int() else 1))
		Audio.muted = true
		start_new({"seed": 11, "name": "Aldric", "size": Vector2i(80, 60)})
		var d: Node = load("res://tests/driver.gd").new()
		add_child(d)
		d.run()
	else:
		show_title()


func _swap(n: Node) -> void:
	if current:
		current.queue_free()
	current = n
	add_child(n)


func show_title() -> void:
	Audio.stop_music()
	var t: CanvasLayer = preload("res://scripts/title.gd").new()
	t.main = self
	_swap(t)


func start_new(opts: Dictionary) -> void:
	var g: Node2D = preload("res://scripts/game.gd").new()
	g.test_mode = test_mode
	_swap(g)
	g.new_game(opts)


func continue_game() -> void:
	var g: Node2D = preload("res://scripts/game.gd").new()
	_swap(g)
	if not g.load_game():
		show_title()


func game() -> Node:
	return current
