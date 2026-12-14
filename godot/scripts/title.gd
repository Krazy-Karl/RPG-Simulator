extends CanvasLayer
## Écran d'accueil : continuer la partie ou en créer une nouvelle (chef, apparence, carte).

var main: Node
var root: Control
var box: VBoxContainer
var opts := {"name": "", "gender": "m", "skin": 0, "size": "normal", "seed": "", "people": "human", "cls": "warrior"}
var people_desc: Label
var class_desc: Label


func _ready() -> void:
	root = Control.new()
	root.set_anchors_preset(Control.PRESET_FULL_RECT)
	root.theme = UiKit.theme()
	root.texture_filter = CanvasItem.TEXTURE_FILTER_LINEAR
	add_child(root)
	var bg := TextureRect.new()
	var grass := AtlasTexture.new()
	grass.atlas = preload("res://assets/sprites/tiles.png")
	grass.region = Rect2(0, 0, 32, 32)
	bg.texture = grass
	bg.set_anchors_preset(Control.PRESET_FULL_RECT)
	bg.stretch_mode = TextureRect.STRETCH_TILE
	bg.texture_filter = CanvasItem.TEXTURE_FILTER_NEAREST
	bg.modulate = Color(0.45, 0.5, 0.45)
	root.add_child(bg)
	var p := PanelContainer.new()
	p.set_anchors_preset(Control.PRESET_CENTER)
	p.grow_horizontal = Control.GROW_DIRECTION_BOTH
	p.grow_vertical = Control.GROW_DIRECTION_BOTH
	p.custom_minimum_size = Vector2(520, 0)
	root.add_child(p)
	box = VBoxContainer.new()
	box.add_theme_constant_override("separation", 10)
	p.add_child(box)
	opts["name"] = Data.NAMES_M[randi() % Data.NAMES_M.size()]
	_home()


func _clear(title: String) -> void:
	for c in box.get_children():
		c.free()
	var t := UiKit.label(title, 26, UiKit.GOLD)
	t.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	box.add_child(t)


func _home() -> void:
	_clear("RPG Simulator")
	var sub := UiKit.label("Simulation de village dans un monde mi-fantastique", 14, UiKit.MUTED)
	sub.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	box.add_child(sub)
	if preload("res://scripts/game.gd").has_save():
		box.add_child(UiKit.button("Continuer la partie", func(): main.continue_game(), 260))
	box.add_child(UiKit.button("Nouvelle partie", _setup, 260))


func _row(label: String, ctrl: Control) -> void:
	var h := HBoxContainer.new()
	var l := UiKit.label(label, 15, UiKit.MUTED)
	l.custom_minimum_size = Vector2(130, 0)
	h.add_child(l)
	ctrl.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	h.add_child(ctrl)
	box.add_child(h)


func _choice(values: Array, labels: Array, key: String) -> HBoxContainer:
	var h := HBoxContainer.new()
	var btns := []
	for i in values.size():
		var val = values[i]
		var b := UiKit.button(labels[i], func():
			opts[key] = val
			for x in btns:
				x.set_pressed_no_signal(x.get_meta("v") == opts[key])
			if key == "gender":
				_setup()
			if key == "people" and people_desc:
				people_desc.text = Data.PEOPLES[val]["desc"]
			if key == "cls" and class_desc:
				class_desc.text = _class_text(val), 0)
		b.toggle_mode = true
		b.set_meta("v", val)
		b.set_pressed_no_signal(opts[key] == val)
		b.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		btns.append(b)
		h.add_child(b)
	return h


func _setup() -> void:
	_clear("Nouvelle partie")
	var name_edit := LineEdit.new()
	name_edit.text = opts["name"]
	name_edit.max_length = 16
	name_edit.text_changed.connect(func(t): opts["name"] = t)
	var nh := HBoxContainer.new()
	nh.add_child(name_edit)
	name_edit.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	nh.add_child(UiKit.button("Autre nom", func():
		var pool: Array = Data.NAMES_F if opts["gender"] == "f" else Data.NAMES_M
		opts["name"] = pool[randi() % pool.size()]
		name_edit.text = opts["name"], 110))
	_row("Chef", nh)
	_row("Genre", _choice(["m", "f"], ["Homme", "Femme"], "gender"))
	var look := HBoxContainer.new()
	var face := UiKit.icon(Data.SKINS[opts["skin"]], 44)
	look.add_child(UiKit.button("<", func():
		opts["skin"] = (opts["skin"] + Data.SKINS.size() - 1) % Data.SKINS.size()
		face.texture = load("res://assets/sprites/%s.png" % Data.SKINS[opts["skin"]]), 50))
	look.add_child(face)
	look.add_child(UiKit.button(">", func():
		opts["skin"] = (opts["skin"] + 1) % Data.SKINS.size()
		face.texture = load("res://assets/sprites/%s.png" % Data.SKINS[opts["skin"]]), 50))
	_row("Apparence", look)
	_row("Peuple", _choice(Data.PEOPLE_ORDER, Data.PEOPLE_ORDER.map(func(p): return Data.PEOPLES[p]["name"].split(" ")[0]), "people"))
	var pdesc := UiKit.label(Data.PEOPLES[opts.get("people", "human")]["desc"], 13, Color(0.886, 0.796, 0.643))
	pdesc.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	pdesc.custom_minimum_size = Vector2(300, 0)
	box.add_child(pdesc)
	people_desc = pdesc
	_row("Classe", _choice(SpecData.CLASS_LIST, SpecData.CLASS_LIST.map(func(c): return SpecData.CLASSES[c]["name"]), "cls"))
	var cdesc := UiKit.label(_class_text(opts.get("cls", "warrior")), 13, Color(0.886, 0.796, 0.643))
	cdesc.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	cdesc.custom_minimum_size = Vector2(300, 0)
	box.add_child(cdesc)
	class_desc = cdesc
	_row("Carte", _choice(["normal", "large"], ["Normale (80×60)", "Grande (128×96)"], "size"))
	var seed_edit := LineEdit.new()
	seed_edit.placeholder_text = "au hasard"
	seed_edit.text = opts["seed"]
	seed_edit.text_changed.connect(func(t): opts["seed"] = t)
	_row("Graine", seed_edit)
	var go := HBoxContainer.new()
	go.add_theme_constant_override("separation", 10)
	go.add_child(UiKit.button("Retour", _home, 120))
	var start := UiKit.button("Commencer", func(): main.start_new(game_options()), 200)
	start.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	go.add_child(start)
	box.add_child(go)


func _class_text(c: String) -> String:
	return "%s : %s" % [SpecData.CLASSES[c]["ability"], SpecData.CLASSES[c]["desc"].to_lower()]


func game_options() -> Dictionary:
	var s: String = opts["seed"].strip_edges()
	return {
		"name": opts["name"].strip_edges() if opts["name"].strip_edges() != "" else "Aldric",
		"gender": opts["gender"],
		"people": opts.get("people", "human"),
		"hero_class": opts.get("cls", "warrior"),
		"skin": Data.SKINS[opts["skin"]],
		"size": Vector2i(128, 96) if opts["size"] == "large" else Vector2i(80, 60),
		"seed": int(s) if s.is_valid_int() else (s.hash() & 0xFFFFF if s != "" else randi() % 1000000),
	}
