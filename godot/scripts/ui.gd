extends CanvasLayer
## Interface : bandeau des ressources, barre du bas, fiche du villageois, fenêtre unique, messages.

const GOLD := Color(1.0, 0.82, 0.4)
const MUTED := Color(0.886, 0.796, 0.643)

var main: Node
var theme_ui: Theme
var root: Control
var res_labels := {}
var clock_label: Label
var speed_btns := []
var card: PanelContainer
var card_name: Label
var card_job: Label
var card_state: Label
var card_bag: Label
var card_face: TextureRect
var modal: Control
var modal_title: Label
var modal_body: VBoxContainer
var modal_scroll: ScrollContainer
var toast_box: VBoxContainer
var hint: PanelContainer
var hint_label: Label
var info_panel: PanelContainer
var info_title: Label
var info_text: Label
var current_window := ""


func _ready() -> void:
	layer = 10
	_make_theme()
	root = Control.new()
	root.set_anchors_preset(Control.PRESET_FULL_RECT)
	root.mouse_filter = Control.MOUSE_FILTER_IGNORE
	root.theme = theme_ui
	root.texture_filter = CanvasItem.TEXTURE_FILTER_LINEAR
	add_child(root)
	_make_top()
	_make_bottom()
	_make_card()
	_make_toasts()
	_make_hint()
	_make_info()
	_make_modal()
	refresh_top()
	refresh_card()


# ---------------------------------------------------------------- Thème

func _box(path: String, margin: int, content: int) -> StyleBoxTexture:
	var s := StyleBoxTexture.new()
	s.texture = load(path)
	s.texture_margin_left = margin
	s.texture_margin_top = margin
	s.texture_margin_right = margin
	s.texture_margin_bottom = margin
	s.content_margin_left = content
	s.content_margin_right = content
	s.content_margin_top = content * 0.7
	s.content_margin_bottom = content * 0.7
	return s


func _btn_box(path: String, pressed := false) -> StyleBoxTexture:
	var s := StyleBoxTexture.new()
	s.texture = load(path)
	s.texture_margin_left = 12
	s.texture_margin_top = 10
	s.texture_margin_right = 12
	s.texture_margin_bottom = 14 if not pressed else 10
	s.content_margin_left = 12
	s.content_margin_right = 12
	s.content_margin_top = 6 if not pressed else 8
	s.content_margin_bottom = 9 if not pressed else 7
	return s


func _make_theme() -> void:
	theme_ui = Theme.new()
	theme_ui.default_font_size = 15
	theme_ui.set_stylebox("panel", "PanelContainer", _box("res://assets/sprites/ui-panel-dark.png", 14, 12))
	theme_ui.set_stylebox("normal", "Button", _btn_box("res://assets/sprites/ui-btn.png"))
	theme_ui.set_stylebox("hover", "Button", _btn_box("res://assets/sprites/ui-btn.png"))
	theme_ui.set_stylebox("pressed", "Button", _btn_box("res://assets/sprites/ui-btn-down.png", true))
	theme_ui.set_stylebox("hover_pressed", "Button", _btn_box("res://assets/sprites/ui-btn-on-down.png", true))
	theme_ui.set_stylebox("disabled", "Button", _btn_box("res://assets/sprites/ui-btn-grey.png"))
	theme_ui.set_stylebox("focus", "Button", StyleBoxEmpty.new())
	for c in ["font_color", "font_hover_color", "font_focus_color"]:
		theme_ui.set_color(c, "Button", Color.WHITE)
	theme_ui.set_color("font_pressed_color", "Button", GOLD)
	theme_ui.set_color("font_hover_pressed_color", "Button", GOLD)
	theme_ui.set_color("font_disabled_color", "Button", Color(0.75, 0.75, 0.75))
	theme_ui.set_color("font_outline_color", "Button", Color(0.15, 0.08, 0.03))
	theme_ui.set_constant("outline_size", "Button", 4)
	theme_ui.set_color("font_color", "Label", Color(0.97, 0.94, 0.88))
	theme_ui.set_color("font_shadow_color", "Label", Color(0, 0, 0, 0.6))
	theme_ui.set_constant("shadow_offset_x", "Label", 1)
	theme_ui.set_constant("shadow_offset_y", "Label", 1)
	var sb := StyleBoxFlat.new()
	sb.bg_color = Color(0.886, 0.796, 0.643, 0.55)
	sb.set_corner_radius_all(3)
	theme_ui.set_stylebox("grabber", "VScrollBar", sb)
	theme_ui.set_stylebox("grabber_highlight", "VScrollBar", sb)
	theme_ui.set_stylebox("grabber_pressed", "VScrollBar", sb)
	var track := StyleBoxFlat.new()
	track.bg_color = Color(0, 0, 0, 0.25)
	track.set_corner_radius_all(3)
	track.content_margin_left = 4
	track.content_margin_right = 4
	theme_ui.set_stylebox("scroll", "VScrollBar", track)


func _button(text: String, cb: Callable, min_w := 0) -> Button:
	var b := Button.new()
	b.text = text
	b.custom_minimum_size = Vector2(min_w, 40)
	b.pressed.connect(func():
		main.play_sfx("click", Vector2.ZERO, true)
		cb.call())
	return b


func _icon(name: String, px := 22) -> TextureRect:
	var t := TextureRect.new()
	t.texture = load("res://assets/sprites/%s.png" % name)
	t.custom_minimum_size = Vector2(px, px)
	t.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	t.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	t.texture_filter = CanvasItem.TEXTURE_FILTER_NEAREST
	return t


func _label(text: String, size := 15, color := Color(0.97, 0.94, 0.88)) -> Label:
	var l := Label.new()
	l.text = text
	l.add_theme_font_size_override("font_size", size)
	l.add_theme_color_override("font_color", color)
	return l


# ---------------------------------------------------------------- Bandeau du haut

func _make_top() -> void:
	var p := PanelContainer.new()
	p.position = Vector2(8, 8)
	root.add_child(p)
	var h := HBoxContainer.new()
	h.add_theme_constant_override("separation", 6)
	p.add_child(h)
	for item in ["wood", "stone", "food"]:
		h.add_child(_icon("icon-" + item))
		var l := _label("0", 16)
		l.custom_minimum_size = Vector2(30, 0)
		h.add_child(l)
		res_labels[item] = l
	h.add_child(VSeparator.new())
	h.add_child(_icon("char-85", 20))
	res_labels["pop"] = _label("0", 16)
	h.add_child(res_labels["pop"])
	h.add_child(VSeparator.new())
	clock_label = _label("", 15, GOLD)
	clock_label.custom_minimum_size = Vector2(120, 0)
	h.add_child(clock_label)

	# Vitesse du temps (en haut à droite)
	var sp := PanelContainer.new()
	sp.set_anchors_preset(Control.PRESET_TOP_RIGHT)
	sp.grow_horizontal = Control.GROW_DIRECTION_BEGIN
	sp.position = Vector2(-8, 8)
	root.add_child(sp)
	var sh := HBoxContainer.new()
	sp.add_child(sh)
	for s in [[0.0, "II"], [1.0, "x1"], [3.0, "x3"]]:
		var b := _button(s[1], func(): _set_speed(s[0]), 46)
		b.toggle_mode = true
		b.set_meta("speed", s[0])
		sh.add_child(b)
		speed_btns.append(b)
	_set_speed(1.0)


func _set_speed(s: float) -> void:
	main.speed = s
	for b in speed_btns:
		b.set_pressed_no_signal(b.get_meta("speed") == s)


func refresh_top() -> void:
	if not res_labels.has("wood"):
		return
	for item in ["wood", "stone", "food"]:
		res_labels[item].text = str(main.resources.get(item, 0))
	res_labels["pop"].text = str(main.villagers.size())
	var h: float = main.hour()
	var moon := "Nuit" if main.is_night() else "Jour"
	clock_label.text = "%s %d  %02d:%02d" % [moon, main.day, int(h), int(fmod(h, 1.0) * 60.0) / 10 * 10]


# ---------------------------------------------------------------- Barre du bas

func _make_bottom() -> void:
	var bar := HBoxContainer.new()
	bar.set_anchors_preset(Control.PRESET_CENTER_BOTTOM)
	bar.grow_horizontal = Control.GROW_DIRECTION_BOTH
	bar.grow_vertical = Control.GROW_DIRECTION_BEGIN
	bar.position.y = -8
	bar.add_theme_constant_override("separation", 8)
	bar.alignment = BoxContainer.ALIGNMENT_CENTER
	root.add_child(bar)
	bar.add_child(_button("Construire", open_build, 120))
	bar.add_child(_button("Village", open_village, 110))
	bar.add_child(_button("Équipe", open_team, 110))
	bar.add_child(_button("Menu", open_menu, 100))
	bar.offset_top = -56
	bar.offset_bottom = -8


# ---------------------------------------------------------------- Fiche du villageois

func _make_card() -> void:
	card = PanelContainer.new()
	card.set_anchors_preset(Control.PRESET_BOTTOM_LEFT)
	card.grow_vertical = Control.GROW_DIRECTION_BEGIN
	card.offset_left = 8
	card.offset_bottom = -64
	card.custom_minimum_size = Vector2(230, 0)
	root.add_child(card)
	var v := VBoxContainer.new()
	v.add_theme_constant_override("separation", 2)
	card.add_child(v)
	var top := HBoxContainer.new()
	v.add_child(top)
	card_face = TextureRect.new()
	card_face.custom_minimum_size = Vector2(40, 40)
	card_face.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	card_face.texture_filter = CanvasItem.TEXTURE_FILTER_NEAREST
	top.add_child(card_face)
	var names := VBoxContainer.new()
	names.add_theme_constant_override("separation", 0)
	top.add_child(names)
	card_name = _label("", 17, GOLD)
	names.add_child(card_name)
	card_job = _label("", 13, MUTED)
	names.add_child(card_job)
	card_state = _label("", 14)
	v.add_child(card_state)
	card_bag = _label("", 13, MUTED)
	v.add_child(card_bag)
	var btns := HBoxContainer.new()
	v.add_child(btns)
	btns.add_child(_button("Suivre", func(): main.focus_on(main.selected), 90))
	btns.add_child(_button("Métier", func():
		_cycle_job(main.selected)
		refresh_card(), 90))
	var hint_l := _label("Touchez la carte pour l'y envoyer.", 11, MUTED)
	v.add_child(hint_l)


func _cycle_job(v: Villager) -> void:
	if v == null:
		return
	var jobs := Villager.JOBS.keys()
	v.job = jobs[(jobs.find(v.job) + 1) % jobs.size()]
	v._release()
	v.path.clear()
	v.state = Villager.S.IDLE
	v.idle_left = 0.2
	toast("%s devient %s." % [v.vname, v.job])


func refresh_card() -> void:
	var v: Villager = main.selected if is_instance_valid(main.selected) else null
	card.visible = v != null and not is_modal_open()
	if v == null:
		return
	card_face.texture = v.sprite.texture
	card_name.text = v.vname
	card_job.text = v.job
	card_state.text = v.thought
	var parts := []
	for k in v.bag:
		parts.append("%d %s" % [v.bag[k], main.ITEM_NAMES[k].to_lower()])
	card_bag.text = "Sac %d/%d : %s" % [v.carried(), Villager.BAG, ", ".join(parts) if parts else "vide"]


# ---------------------------------------------------------------- Messages

func _make_toasts() -> void:
	toast_box = VBoxContainer.new()
	toast_box.set_anchors_preset(Control.PRESET_CENTER_TOP)
	toast_box.grow_horizontal = Control.GROW_DIRECTION_BOTH
	toast_box.offset_top = 64
	toast_box.mouse_filter = Control.MOUSE_FILTER_IGNORE
	toast_box.alignment = BoxContainer.ALIGNMENT_CENTER
	root.add_child(toast_box)


func toast(msg: String) -> void:
	var p := PanelContainer.new()
	p.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var l := _label(msg, 14)
	l.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	p.add_child(l)
	toast_box.add_child(p)
	while toast_box.get_child_count() > 3:
		toast_box.get_child(0).free()
	var tw := create_tween()
	tw.tween_interval(3.2)
	tw.tween_property(p, "modulate:a", 0.0, 0.6)
	tw.tween_callback(p.queue_free)


func _make_hint() -> void:
	hint = PanelContainer.new()
	hint.set_anchors_preset(Control.PRESET_CENTER_TOP)
	hint.grow_horizontal = Control.GROW_DIRECTION_BOTH
	hint.offset_top = 60
	hint.visible = false
	root.add_child(hint)
	var h := HBoxContainer.new()
	hint.add_child(h)
	hint_label = _label("", 15, GOLD)
	h.add_child(hint_label)
	h.add_child(_button("Annuler", func(): main.cancel_build(), 100))


func show_build_hint(name: String) -> void:
	hint_label.text = "Touchez la carte pour placer : %s" % name
	hint.visible = true


func hide_build_hint() -> void:
	hint.visible = false


func _make_info() -> void:
	info_panel = PanelContainer.new()
	info_panel.set_anchors_preset(Control.PRESET_CENTER_RIGHT)
	info_panel.grow_horizontal = Control.GROW_DIRECTION_BEGIN
	info_panel.grow_vertical = Control.GROW_DIRECTION_BOTH
	info_panel.offset_right = -8
	info_panel.custom_minimum_size = Vector2(220, 0)
	info_panel.visible = false
	root.add_child(info_panel)
	var v := VBoxContainer.new()
	info_panel.add_child(v)
	info_title = _label("", 17, GOLD)
	v.add_child(info_title)
	info_text = _label("", 14)
	info_text.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	info_text.custom_minimum_size = Vector2(200, 0)
	v.add_child(info_text)
	v.add_child(_button("OK", func(): info_panel.visible = false, 80))


func info(title: String, text: String) -> void:
	info_title.text = title
	info_text.text = text
	info_panel.visible = true
	main.play_sfx("open", Vector2.ZERO, true)


# ---------------------------------------------------------------- Fenêtre unique

func _make_modal() -> void:
	modal = Control.new()
	modal.set_anchors_preset(Control.PRESET_FULL_RECT)
	modal.visible = false
	root.add_child(modal)
	var dim := ColorRect.new()
	dim.color = Color(0, 0, 0, 0.45)
	dim.set_anchors_preset(Control.PRESET_FULL_RECT)
	dim.mouse_filter = Control.MOUSE_FILTER_STOP  # la carte ne bouge pas sous la fenêtre
	dim.gui_input.connect(func(e):
		if e is InputEventMouseButton and e.pressed:
			close_window())
	modal.add_child(dim)
	var p := PanelContainer.new()
	p.set_anchors_preset(Control.PRESET_FULL_RECT)
	p.anchor_left = 0.12
	p.anchor_right = 0.88
	p.anchor_top = 0.06
	p.anchor_bottom = 0.94
	p.offset_left = 0
	p.offset_right = 0
	p.offset_top = 0
	p.offset_bottom = 0
	modal.add_child(p)
	var v := VBoxContainer.new()
	p.add_child(v)
	var head := HBoxContainer.new()
	v.add_child(head)
	modal_title = _label("", 20, GOLD)
	modal_title.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	head.add_child(modal_title)
	head.add_child(_button("Fermer", close_window, 90))
	v.add_child(HSeparator.new())
	modal_scroll = ScrollContainer.new()
	modal_scroll.size_flags_vertical = Control.SIZE_EXPAND_FILL
	modal_scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	v.add_child(modal_scroll)
	modal_body = VBoxContainer.new()
	modal_body.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	modal_body.add_theme_constant_override("separation", 8)
	modal_scroll.add_child(modal_body)


func is_modal_open() -> bool:
	return modal != null and modal.visible


func _open(id: String, title: String) -> void:
	current_window = id
	for c in modal_body.get_children():
		c.queue_free()
	modal_title.text = title
	modal.visible = true
	info_panel.visible = false
	modal_scroll.scroll_vertical = 0
	main.touches.clear()
	main.play_sfx("open", Vector2.ZERO, true)
	refresh_card()


func close_window() -> void:
	if not modal.visible:
		return
	modal.visible = false
	current_window = ""
	main.play_sfx("close", Vector2.ZERO, true)
	refresh_card()


func _row(parts: Array, button: Button = null) -> PanelContainer:
	var p := PanelContainer.new()
	var h := HBoxContainer.new()
	h.add_theme_constant_override("separation", 10)
	p.add_child(h)
	for c in parts:
		h.add_child(c)
	if button:
		h.add_child(button)
	modal_body.add_child(p)
	return p


func _text_col(title: String, sub: String) -> VBoxContainer:
	var v := VBoxContainer.new()
	v.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	v.add_theme_constant_override("separation", 0)
	v.add_child(_label(title, 16, GOLD))
	var s := _label(sub, 13, MUTED)
	s.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	v.add_child(s)
	return v


func open_build() -> void:
	_open("build", "Construire")
	for id in main.BUILDS:
		var b: Dictionary = main.BUILDS[id]
		var cost := []
		for k in b["cost"]:
			cost.append("%d %s" % [b["cost"][k], main.ITEM_NAMES[k].to_lower()])
		var btn := _button("Placer", func():
			close_window()
			main.start_build(id), 100)
		btn.disabled = not main.can_afford(b["cost"])
		var icon := _icon(b["tex"], 44)
		_row([icon, _text_col(b["name"], "%s\nCoût : %s" % [b["desc"], ", ".join(cost)])], btn)


func open_village() -> void:
	_open("village", "Village")
	var counts := {}
	for p in main.built:
		counts[main.built[p]] = counts.get(main.built[p], 0) + 1
	var lines := ["Jour %d — %d villageois" % [main.day, main.villagers.size()]]
	lines.append("Bois %d · Pierre %d · Nourriture %d" % [main.resources["wood"], main.resources["stone"], main.resources["food"]])
	lines.append("Chantiers en cours : %d" % main.sites.size())
	_row([_text_col("Le camp", "\n".join(lines))])
	for k in counts:
		var nm: String = "Feu de camp" if k == "campfire" else main.BUILDS[k]["name"]
		_row([_icon("b-campfire" if k == "campfire" else main.BUILDS[k]["tex"], 36), _text_col(nm, "× %d" % counts[k])])
	_row([_text_col("Nourriture", "Chaque villageois mange 1 par jour. Un champ en donne 3 chaque matin.")])


func open_team() -> void:
	_open("team", "Équipe")
	for v in main.villagers:
		var vv: Villager = v
		var btn := _button("Voir", func():
			close_window()
			main.focus_on(vv), 80)
		var job_btn := _button(vv.job, func(): pass, 150)
		job_btn.pressed.connect(func():
			_cycle_job(vv)
			job_btn.text = vv.job)
		_row([_icon(vv.skin, 40), _text_col(vv.vname, "%s · sac %d/%d" % [vv.thought, vv.carried(), Villager.BAG]), job_btn], btn)


func open_menu() -> void:
	_open("menu", "Menu")
	var mb := _button("Musique : " + ("oui" if main.music_on else "non"), func(): pass, 200)
	mb.pressed.connect(func():
		main.set_music(not main.music_on)
		mb.text = "Musique : " + ("oui" if main.music_on else "non"))
	var sb := _button("Sons : " + ("oui" if main.sfx_on else "non"), func(): pass, 200)
	sb.pressed.connect(func():
		main.set_sfx(not main.sfx_on)
		sb.text = "Sons : " + ("oui" if main.sfx_on else "non"))
	_row([_text_col("Audio", "Musique et effets sonores")], mb)
	_row([_text_col("", "")], sb)
	_row([_text_col("Nouvelle carte", "Recommence sur une autre carte générée au hasard.")], _button("Recommencer", func():
		close_window()
		main.call_deferred("new_map", randi() % 100000), 150))
	_row([_text_col("Prototype Godot", "Version d'essai : carte, villageois qui récoltent, constructions, jour et nuit.\nGraphismes et sons : Kenney et autres auteurs CC0.")])
