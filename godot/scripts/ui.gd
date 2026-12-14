extends CanvasLayer
## Interface de la partie : bandeau, équipe, fiche, fenêtre unique, messages, infos.

const GOLD := Color(1.0, 0.82, 0.4)
const MUTED := Color(0.886, 0.796, 0.643)
const TEXT := Color(0.97, 0.94, 0.88)

var game: Node
var root: Control
var res_labels := {}
var clock_label: Label
var speed_btns := []
var team_box: VBoxContainer
var card: PanelContainer
var card_body: VBoxContainer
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
var build_repeat := false
var view_btn: Button
var _card_sig := ""


func _ready() -> void:
	layer = 10
	root = Control.new()
	root.set_anchors_preset(Control.PRESET_FULL_RECT)
	root.mouse_filter = Control.MOUSE_FILTER_IGNORE
	root.theme = UiKit.theme()
	root.texture_filter = CanvasItem.TEXTURE_FILTER_LINEAR
	add_child(root)
	_make_top()
	_make_team()
	_make_bottom()
	_make_card()
	_make_toasts()
	_make_hint()
	_make_info()
	_make_modal()
	refresh_top()
	refresh_team()
	refresh_card()


func _button(text: String, cb: Callable, min_w := 0) -> Button:
	return UiKit.button(text, cb, min_w)


# ================================================================ Bandeau

func _make_top() -> void:
	var p := PanelContainer.new()
	p.position = Vector2(8, 8)
	root.add_child(p)
	var h := HBoxContainer.new()
	h.add_theme_constant_override("separation", 5)
	p.add_child(h)
	for item in ["wood", "stone", "food"]:
		h.add_child(UiKit.icon("icon-" + item))
		var l := UiKit.label("0", 15)
		l.custom_minimum_size = Vector2(34, 0)
		h.add_child(l)
		res_labels[item] = l
	h.add_child(UiKit.icon("icon-gold", 20))
	res_labels["coins"] = UiKit.label("0", 15, GOLD)
	res_labels["coins"].custom_minimum_size = Vector2(30, 0)
	h.add_child(res_labels["coins"])
	h.add_child(VSeparator.new())
	h.add_child(UiKit.icon("b-stock", 20))
	res_labels["cap"] = UiKit.label("", 13, MUTED)
	h.add_child(res_labels["cap"])
	h.add_child(VSeparator.new())
	clock_label = UiKit.label("", 14, GOLD)
	clock_label.custom_minimum_size = Vector2(150, 0)
	h.add_child(clock_label)
	UiNight.make_moon(self, h)  # phase de lune

	var sp := PanelContainer.new()
	sp.set_anchors_preset(Control.PRESET_TOP_RIGHT)
	sp.grow_horizontal = Control.GROW_DIRECTION_BEGIN
	sp.offset_right = -8
	sp.offset_top = 8
	root.add_child(sp)
	var sh := HBoxContainer.new()
	sp.add_child(sh)
	for s in [[0.0, "II"], [1.0, "x1"], [2.0, "x2"], [3.0, "x3"]]:
		var b := _button(s[1], func(): set_speed(s[0]), 42)
		b.toggle_mode = true
		b.set_meta("speed", s[0])
		sh.add_child(b)
		speed_btns.append(b)
	set_speed(game.speed)
	# Surface / sous-sol (dès qu'une entrée existe)
	view_btn = _button("Sous-sol", func(): game.set_view(1 - game.view_z), 110)
	view_btn.set_anchors_preset(Control.PRESET_TOP_RIGHT)
	view_btn.grow_horizontal = Control.GROW_DIRECTION_BEGIN
	view_btn.offset_right = -8
	view_btn.offset_top = 62
	root.add_child(view_btn)
	refresh_view()


func refresh_view() -> void:
	if view_btn == null or game.world == null or game.roots.is_empty():
		return
	view_btn.text = "Surface" if game.view_z == 1 else "Sous-sol"
	view_btn.visible = game.view_z == 1 or game.buildings.values().any(func(b): return b["type"] == "mine" and b["built"]) or game.villagers.any(func(v): return v.z == 1) or game.world.caves.any(func(c): return game.fog.is_explored(c))


func set_speed(s: float) -> void:
	game.speed = s
	for b in speed_btns:
		b.set_pressed_no_signal(b.get_meta("speed") == s)


func refresh_top() -> void:
	if not res_labels.has("wood") or game.world == null:
		return
	for item in ["wood", "stone", "food"]:
		var have: int = game.stock.get(item, 0) + (game.stock.get("meal", 0) if item == "food" else 0)
		var c: int = game.carried(item)
		res_labels[item].text = str(have) + ("+%d" % c if c > 0 else "")
	var used := 0
	for it in game.stock:
		used += game.stock[it]
	res_labels["cap"].text = "%d/%d" % [used, game.total_capacity()]
	res_labels["coins"].text = str(game.coins)
	clock_label.text = game.clock.label() + ("  Nuit" if game.clock.is_night() else "")
	UiNight.refresh_moon(self)


# ================================================================ Équipe (portraits à gauche)

func _make_team() -> void:
	var sc := ScrollContainer.new()
	sc.position = Vector2(8, 62)
	sc.size = Vector2(56, 330)
	sc.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	sc.vertical_scroll_mode = ScrollContainer.SCROLL_MODE_SHOW_NEVER
	sc.mouse_filter = Control.MOUSE_FILTER_PASS
	root.add_child(sc)
	team_box = VBoxContainer.new()
	team_box.add_theme_constant_override("separation", 4)
	sc.add_child(team_box)


func refresh_team() -> void:
	if team_box == null:
		return
	for c in team_box.get_children():
		c.queue_free()
	var all := _button("Tous", func(): game.select_all(), 52)
	all.custom_minimum_size = Vector2(52, 32)
	all.add_theme_font_size_override("font_size", 12)
	team_box.add_child(all)
	for v in game.villagers:
		var b := Button.new()
		b.custom_minimum_size = Vector2(52, 52)
		b.icon = load("res://assets/sprites/%s.png" % v.skin)
		b.expand_icon = true
		b.icon_alignment = HORIZONTAL_ALIGNMENT_CENTER
		b.add_theme_constant_override("icon_max_width", 34)
		b.texture_filter = CanvasItem.TEXTURE_FILTER_NEAREST
		b.toggle_mode = true
		b.set_pressed_no_signal(game.selection.has(v))
		var vv: Villager = v
		# Toucher : seul ; appui long : ajouter / retirer de la sélection.
		b.button_down.connect(func(): b.set_meta("t", Time.get_ticks_msec()))
		b.button_up.connect(func():
			var held: int = Time.get_ticks_msec() - int(b.get_meta("t", 0))
			Audio.play("click")
			if held > 450:
				game.toggle_select(vv)
			else:
				if game.selection == [vv]:
					game.focus_on(vv)
				game.select_only(vv))
		team_box.add_child(b)


# ================================================================ Barre du bas

func _make_bottom() -> void:
	var bar := HBoxContainer.new()
	bar.set_anchors_preset(Control.PRESET_CENTER_BOTTOM)
	bar.grow_horizontal = Control.GROW_DIRECTION_BOTH
	bar.grow_vertical = Control.GROW_DIRECTION_BEGIN
	bar.offset_top = -54
	bar.offset_bottom = -6
	bar.add_theme_constant_override("separation", 6)
	root.add_child(bar)
	bar.add_child(_button("Construire", open_build, 112))
	bar.add_child(_button("Village", open_village, 96))
	bar.add_child(_button("Équipe", open_team, 96))
	bar.add_child(_button("Journal", open_log, 96))
	bar.add_child(_button("Menu", open_menu, 84))


# ================================================================ Fiche rapide (sélection)

func _make_card() -> void:
	card = PanelContainer.new()
	card.set_anchors_preset(Control.PRESET_BOTTOM_LEFT)
	card.grow_vertical = Control.GROW_DIRECTION_BEGIN
	card.offset_left = 70
	card.offset_bottom = -60
	card.custom_minimum_size = Vector2(250, 0)
	root.add_child(card)
	card_body = VBoxContainer.new()
	card_body.add_theme_constant_override("separation", 3)
	card.add_child(card_body)


func refresh_card() -> void:
	var sel: Array = game.selection.filter(func(x): return is_instance_valid(x))
	card.visible = not sel.is_empty() and not is_modal_open()
	if not card.visible:
		_card_sig = ""
		return
	var sig := "%s|%s" % [sel.map(func(x): return x.id), append_label()]
	if sig != _card_sig:
		_card_sig = sig
		_build_card(sel)
	_update_card(sel)


func append_label() -> String:
	return "File : oui" if game.append_orders else "File : non"


func _build_card(sel: Array) -> void:
	for c in card_body.get_children():
		c.free()
	if sel.size() == 1:
		var v: Villager = sel[0]
		var top := HBoxContainer.new()
		card_body.add_child(top)
		top.add_child(UiKit.icon(v.skin, 40))
		var names := VBoxContainer.new()
		names.add_theme_constant_override("separation", 0)
		top.add_child(names)
		var n := UiKit.label(v.vname + (" (chef)" if v.hero else ""), 17, GOLD)
		names.add_child(n)
		var occ := UiKit.label("", 13, MUTED)
		occ.name = "occ"
		names.add_child(occ)
		var st := UiKit.label("", 14)
		st.name = "state"
		card_body.add_child(st)
		for b in [["Santé", Color(0.85, 0.25, 0.2)], ["Faim", Color(0.95, 0.65, 0.2)], ["Énergie", Color(0.35, 0.6, 1.0)]]:
			var row := HBoxContainer.new()
			var l := UiKit.label(b[0], 12, MUTED)
			l.custom_minimum_size = Vector2(58, 0)
			row.add_child(l)
			var pb := UiKit.bar(b[1])
			pb.name = "bar_" + b[0]
			pb.size_flags_horizontal = Control.SIZE_EXPAND_FILL
			row.add_child(pb)
			card_body.add_child(row)
		var bag := HBoxContainer.new()
		bag.name = "bag"
		bag.add_theme_constant_override("separation", 2)
		card_body.add_child(bag)
	else:
		card_body.add_child(UiKit.label("%d villageois sélectionnés" % sel.size(), 16, GOLD))
		var faces := HBoxContainer.new()
		for v in sel.slice(0, 8):
			faces.add_child(UiKit.icon(v.skin, 26))
		card_body.add_child(faces)
		card_body.add_child(UiKit.label("Toucher : récolter, construire, aller.\nAppui long sur une ressource : toute la zone.", 11, MUTED))
	var btns := HBoxContainer.new()
	btns.add_theme_constant_override("separation", 4)
	card_body.add_child(btns)
	if sel.size() == 1:
		btns.add_child(_small(_button("Fiche", func(): open_sheet(sel[0]))))
		btns.add_child(_small(_button("Suivre", func(): game.focus_on(sel[0]))))
	btns.add_child(_small(_button("Stop", func():
		for v in game.selection:
			v.clear_orders()
		toast("Ordres annulés."))))
	var fb := _small(_button(append_label(), func():
		game.append_orders = not game.append_orders
		refresh_card()))
	btns.add_child(fb)


func _small(b: Button) -> Button:
	b.custom_minimum_size = Vector2(0, 34)
	b.add_theme_font_size_override("font_size", 13)
	return b


func _update_card(sel: Array) -> void:
	if sel.size() != 1:
		return
	var v: Villager = sel[0]
	var occ: Label = card_body.find_child("occ", true, false)
	if occ == null:
		return
	occ.text = Data.OCCUPATIONS[v.occupation]["name"] + ("  ·  %d ordre(s)" % v.queue.size() if not v.queue.is_empty() else "")
	(card_body.find_child("state", true, false) as Label).text = v.thought
	(card_body.find_child("bar_Santé", true, false) as ProgressBar).value = v.health
	(card_body.find_child("bar_Faim", true, false) as ProgressBar).value = v.hunger
	(card_body.find_child("bar_Énergie", true, false) as ProgressBar).value = v.energy
	var bag: HBoxContainer = card_body.find_child("bag", true, false)
	var sig := str(v.inv.slots)
	if bag.get_meta("sig", "") != sig:
		bag.set_meta("sig", sig)
		for c in bag.get_children():
			c.free()
		for sl in v.inv.slots:
			bag.add_child(UiKit.slot(sl))


# ================================================================ Messages

func _make_toasts() -> void:
	toast_box = VBoxContainer.new()
	toast_box.set_anchors_preset(Control.PRESET_CENTER_TOP)
	toast_box.grow_horizontal = Control.GROW_DIRECTION_BOTH
	toast_box.offset_top = 60
	toast_box.mouse_filter = Control.MOUSE_FILTER_IGNORE
	root.add_child(toast_box)


func toast(msg: String) -> void:
	if toast_box == null:
		return
	var p := PanelContainer.new()
	p.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var l := UiKit.label(msg, 14)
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
	hint.offset_top = 58
	hint.visible = false
	root.add_child(hint)
	var h := HBoxContainer.new()
	hint.add_child(h)
	hint_label = UiKit.label("", 15, GOLD)
	h.add_child(hint_label)
	var rep := _button("En série : non", func(): pass, 130)
	rep.pressed.connect(func():
		build_repeat = not build_repeat
		rep.text = "En série : " + ("oui" if build_repeat else "non"))
	h.add_child(rep)
	h.add_child(_button("Terminer", func(): game.cancel_build(), 100))


func show_build_hint(n: String) -> void:
	hint_label.text = "Touchez la carte pour placer : %s" % n
	hint.visible = true


func hide_build_hint() -> void:
	hint.visible = false


func _make_info() -> void:
	info_panel = PanelContainer.new()
	info_panel.set_anchors_preset(Control.PRESET_CENTER_RIGHT)
	info_panel.grow_horizontal = Control.GROW_DIRECTION_BEGIN
	info_panel.grow_vertical = Control.GROW_DIRECTION_BOTH
	info_panel.offset_right = -8
	info_panel.custom_minimum_size = Vector2(230, 0)
	info_panel.visible = false
	root.add_child(info_panel)
	var v := VBoxContainer.new()
	info_panel.add_child(v)
	info_title = UiKit.label("", 17, GOLD)
	v.add_child(info_title)
	info_text = UiKit.label("", 14)
	info_text.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	info_text.custom_minimum_size = Vector2(210, 0)
	v.add_child(info_text)
	v.add_child(_button("OK", func(): info_panel.visible = false, 80))


func info(title: String, text: String) -> void:
	info_title.text = title
	info_text.text = text
	info_panel.visible = true
	Audio.play("open")


## Appui long sans sélection : fiche de ce qui est sous le doigt.
func info_at(t: Vector2i, v: Villager) -> void:
	var L: World = game.layer(game.view_z)
	if game.view_z == 0 and not game.fog.is_explored(t):
		info("Terre inconnue", "Personne n'est encore allé par là. Envoyez quelqu'un (touchez la zone avec un villageois sélectionné), ou nommez un éclaireur.")
		return
	if v:
		info(v.vname, "%s\n%s\nSanté %d · Faim %d · Énergie %d\nSac : %s" % [Data.OCCUPATIONS[v.occupation]["name"], v.thought, v.health, v.hunger, v.energy, Data.bag_text(v.inv.contents()) if not v.inv.is_empty() else "vide"])
		return
	var bst: Beast = game.beast_at(Vector2(t) * Data.TILE + Vector2(16, 16))
	if bst:
		var st: Dictionary = bst.stats()
		var d := "PV %d/%d." % [bst.hp, st["hp"]]
		if bst.kind == "wolf":
			d += " Morsure %d. Craint la lumière des feux. Donne de la viande, et une peau à qui sait dépecer (Combat 3)." % st["bite"]
		elif bst.kind == "spider":
			d += " Morsure %d. Rôde au sous-sol jour et nuit, le feu ne l'effraie pas. Laisse un croc." % st["bite"]
		elif st.has("desc"):
			d += " " + st["desc"]
		else:
			d += " Fuit à l'approche. Un chasseur armé le rapporte : %d viande, et une peau à qui sait dépecer." % st["meat"]
		info(st["name"], d)
		return
	var den: Dictionary = game.den_at(t) if game.view_z == 0 else {}
	if not den.is_empty():
		info("Tanière de loups (niveau %d)" % den["level"], "Des loups en sortent la nuit. Sélectionnez des villageois armés puis touchez-la : ses %d gardiens sortiront, et elle tombe une fois ceux-ci tués." % (1 + den["level"]))
		return
	var o = L.objects.get(t)
	if o:
		var h: Dictionary = Data.HARVEST[o["type"]]
		var txt := "Donne %d %s (%s)." % [h["n"], Data.item_name(h["item"]), Data.SKILLS[h["skill"]]]
		if o["type"] == "bush" and not o["berries"]:
			txt = "Plus de baies : elles repoussent en deux jours (pas en hiver)."
		info(h["name"], txt)
		return
	var bid: int = L.buildings.get(t, 0)
	if bid:
		var b: Dictionary = game.buildings[bid]
		var bp: Dictionary = Data.BUILDINGS[b["type"]]
		var txt: String = bp["desc"]
		if not b["built"]:
			var m: Dictionary = game.site_missing(b)
			txt = "Chantier : %d %%.\n" % int(100.0 * b["progress"] / bp["work"]) + ("Il manque : %s." % Data.bag_text(m) if not m.is_empty() else "Matériaux livrés.")
		info("Caisse de départ" if b["starter"] else bp["name"], txt)
		return
	if game.entrances().has(t):
		if game.view_z == 1:
			info("Sortie", "Une échelle remonte à la surface.")
			return
		if L.is_cave(t):
			info("Grotte", "Une entrée naturelle vers le sous-sol : grottes, filons de fer et d'or… et araignées géantes. Touchez « Sous-sol » en haut à droite pour y regarder.")
			return
	for g in game.graves:
		if Vector2i(int(g["x"]), int(g["y"])) == t and int(g.get("z", 0)) == game.view_z:
			info("Tombe", "Ici repose %s (jour %d)." % [g["name"], int(g["day"])])
			return
	if not L.inside(t):
		return
	var tt: int = L.at(t.x, t.y)
	var tname: String = ["Herbe", "Sable", "Eau", "Rocaille", "Montagne"][tt]
	var txt := ""
	if game.view_z == 1:
		tname = "Roche" if tt == World.T.MOUNTAIN else "Galerie"
		txt = "Roche pleine : touchez-la avec des villageois sélectionnés pour creuser une galerie (+3 pierre, parfois du fer)." if tt == World.T.MOUNTAIN else "Sol de grotte."
	elif tt == World.T.MOUNTAIN:
		txt = "Roche pleine : on peut la creuser (+3 pierre). Les mineurs s'y mettent quand il n'y a plus de rochers."
	elif L.is_ramp(t):
		tname = "Rampe"
		txt = "Un passage entre la plaine et le plateau."
	elif L.height_at(t) == 1:
		txt = "Plateau : on y voit plus loin. On n'y monte que par une rampe ou un escalier."
	info(tname, txt if txt != "" else "Case %d, %d" % [t.x, t.y])


# ================================================================ Fenêtre unique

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
	p.anchor_left = 0.1
	p.anchor_right = 0.9
	p.anchor_top = 0.05
	p.anchor_bottom = 0.95
	modal.add_child(p)
	var v := VBoxContainer.new()
	p.add_child(v)
	var head := HBoxContainer.new()
	v.add_child(head)
	modal_title = UiKit.label("", 20, GOLD)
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
	game.touches.clear()
	Audio.play("open")
	refresh_card()


func close_window() -> void:
	if not modal.visible:
		return
	modal.visible = false
	current_window = ""
	Audio.play("close")
	refresh_card()


func _row(parts: Array, button: Control = null) -> PanelContainer:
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


func _col(title: String, sub: String) -> VBoxContainer:
	var v := VBoxContainer.new()
	v.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	v.add_theme_constant_override("separation", 0)
	if title != "":
		v.add_child(UiKit.label(title, 16, GOLD))
	if sub != "":
		var s := UiKit.label(sub, 13, MUTED)
		s.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
		v.add_child(s)
	return v


func _cost_text(cost: Dictionary) -> String:
	var parts := []
	for k in cost:
		var have: int = game.stock.get(k, 0)
		parts.append("%d %s%s" % [cost[k], Data.item_name(k), "" if have >= cost[k] else " (%d)" % have])
	return ", ".join(parts)


func open_build() -> void:
	_open("build", "Construire")
	for id in Data.BUILD_ORDER + ["@"] + Data.WORKSHOPS:
		if id == "@":
			modal_body.add_child(UiKit.label("Ateliers (un seul de chaque, il faut le spécialiste)", 15, GOLD))
			continue
		var bp: Dictionary = Data.BUILDINGS[id]
		var why: String = game.can_build(id)  # technologie, rang, atelier (étape 5a)
		var btn := _button("Placer", func():
			close_window()
			game.start_build(id), 100)
		btn.disabled = why != ""
		btn.set_meta("build", id)
		var sub: String = "%s\nCoût : %s" % [bp["desc"], _cost_text(bp["cost"])] + ("\nBloqué : " + why if why != "" else "")
		var r := _row([UiKit.icon(bp["tex"], 44), _col(bp["name"] + "  (%d×%d)" % [bp["w"], bp["h"]], sub)], btn)
		if why != "":
			r.modulate = Color(1, 1, 1, 0.6)
	_row([_col("", "Les villageois vont chercher les matériaux au stock et les livrent au chantier. Un plan peut être posé même si le stock ne suffit pas encore.")])


func open_village() -> void:
	_open("village", "Village")
	var caps: Dictionary = game.capacity()
	var used: Dictionary = game.used_by_kind()
	var cap_txt := "Entrepôts : %d places" % caps["general"]
	for k in [["wood", "bois"], ["stone", "pierre"], ["food", "nourriture"], ["goods", "marchandises"]]:
		if caps[k[0]] > 0:
			cap_txt += " · %s %d/%d" % [k[1], min(used[k[0]], caps[k[0]]), caps[k[0]]]
	_row([_col("Jour %d · %d/%d villageois · %d pièces" % [game.clock.day() + 1, game.villagers.size(), game.team_cap(), game.coins], cap_txt)], _button("Équipement", open_gear, 140))
	var known: Array = game.hamlets.filter(func(h): return game.fog.is_explored(Vector2i(h["x"], h["y"])))
	UiProgress.village_rows(self)
	UiCraft.village_rows(self)
	UiNight.village_rows(self)
	_row([_col("Voisins", "%d hameau%s ou ville%s découvert%s. Relations, commerce." % [known.size(), "x" if known.size() > 1 else "", "s" if known.size() > 1 else "", "s" if known.size() > 1 else ""])], _button("Factions", open_factions, 140))
	var grid := GridContainer.new()
	grid.columns = 4
	grid.add_theme_constant_override("h_separation", 18)
	for it in Data.ITEM_LIST:
		var n: int = game.stock.get(it, 0)
		if n <= 0 and not ["wood", "stone", "food"].has(it):
			continue
		var h := HBoxContainer.new()
		h.add_child(UiKit.icon("icon-" + it, 22))
		h.add_child(UiKit.label("%d %s" % [n, Data.item_name(it)], 14))
		grid.add_child(h)
	var gp := PanelContainer.new()
	gp.add_child(grid)
	modal_body.add_child(gp)
	var counts := {}
	for b in game.buildings.values():
		if not game.own(b):
			continue
		var key: String = b["type"] + ("" if b["built"] else "?")
		counts[key] = counts.get(key, 0) + 1
	for k in counts:
		var t: String = k.trim_suffix("?")
		var bp: Dictionary = Data.BUILDINGS[t]
		_row([UiKit.icon(bp["tex"], 34), _col(bp["name"] + (" (chantier)" if k.ends_with("?") else ""), "× %d" % counts[k])])
	_row([_col("Nourriture", "Un villageois mange quand sa faim passe sous 35 (1 nourriture = +20, 1 repas = +45). Sans manger, la santé baisse puis il meurt.")])


func open_team() -> void:
	_open("team", "Équipe")
	for v in game.villagers:
		var vv: Villager = v
		var btn := _button("Fiche", func(): open_sheet(vv), 80)
		_row([UiKit.icon(vv.skin, 40), _col(vv.vname + (" (chef)" if vv.hero else ""), "%s · %s\nSanté %d · Faim %d · Énergie %d" % [Data.OCCUPATIONS[vv.occupation]["name"], vv.thought, vv.health, vv.hunger, vv.energy])], btn)


func open_sheet(v: Villager) -> void:
	_open("sheet", v.vname + (" (chef)" if v.hero else ""))
	_row([UiKit.icon(v.skin, 48), _col(Data.OCCUPATIONS[v.occupation]["name"], "%s\nSanté %d · Faim %d · Énergie %d" % [v.thought, v.health, v.hunger, v.energy])], _button("Voir", func():
		close_window()
		game.select_only(v)
		game.focus_on(v), 80))
	modal_body.add_child(UiKit.label("%s%s" % [Data.PEOPLES[v.people]["name"], ("  ·  " + v.traits_text()) if not v.traits.is_empty() else ""], 14, MUTED))
	UiProgress.sheet_rows(self, v)
	UiCraft.sheet_rows(self, v)
	UiNight.sheet_rows(self, v)
	modal_body.add_child(UiKit.label("Occupation (ce qu'il fait sans ordre)", 15, GOLD))
	var occ := HFlowContainer.new()
	occ.add_theme_constant_override("h_separation", 6)
	occ.add_theme_constant_override("v_separation", 6)
	for id in Data.OCCUPATION_ORDER:
		var b := _button(Data.OCCUPATIONS[id]["name"], func():
			v.occupation = id
			v.clear_orders()
			v.timer = 0.0
			open_sheet(v), 0)
		b.toggle_mode = true
		b.set_pressed_no_signal(v.occupation == id)
		b.tooltip_text = Data.OCCUPATIONS[id]["desc"]
		occ.add_child(b)
	modal_body.add_child(occ)
	modal_body.add_child(UiKit.label(Data.OCCUPATIONS[v.occupation]["desc"], 13, MUTED))
	modal_body.add_child(UiKit.label("Compétences", 15, GOLD))
	for s in Data.SKILL_LIST:
		var xp: float = v.skills.get(s, 0.0)
		var row := HBoxContainer.new()
		var l := UiKit.label("%s  niv. %d" % [Data.SKILLS[s], Data.level_of(xp)], 14)
		l.custom_minimum_size = Vector2(190, 0)
		row.add_child(l)
		var pb := UiKit.bar(GOLD)
		pb.value = 100.0 * Data.level_progress(xp)
		pb.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		row.add_child(pb)
		row.add_child(UiKit.label("+%d %%" % int(100 * Data.BONUS_PER_LEVEL * Data.level_of(xp)), 13, MUTED))
		modal_body.add_child(row)
	modal_body.add_child(UiKit.label("Équipement" + (" (choisi à la main)" if v.gear_lock else " (réparti par le village)"), 15, GOLD))
	for part in [["weapon", "Arme", Data.WEAPONS], ["armor", "Armure", Data.ARMORS], ["bag", "Sac", Data.BAGS], ["trinket", "Bijou", Data.TRINKETS]]:
		var cur: String = game.crafting.worn(v, part[0])
		var txt: String = part[2][cur]["name"] if cur != "" else ("Mains nues" if part[0] == "weapon" else "Aucun" if part[0] in ["bag", "trinket"] else "Aucune")
		if part[0] == "weapon" and cur != "":
			txt += "  (usure %d %%%s%s)" % [int(v.weapon_wear), ", affinité +15 %" if CraftData.affinity(v.cls, v.job, cur) else "", ", " + CraftData.ENCHANTS[v.enchant]["name"].to_lower() if v.enchant != "" else ""]
		elif part[0] == "armor" and cur != "":
			txt += "  (usure %d %%%s)" % [int(v.armor_wear), ", garde runique" if v.ward else ""]
		elif cur != "" and part[2][cur].has("desc"):
			txt += "  (%s)" % part[2][cur]["desc"]
		var options := [""]
		for id in part[2]:
			if game.armory.get(id, 0) > 0 and id != cur and (not part[2][id].has("only") or part[2][id]["only"].has(v.cls)):
				options.append(id)
		var pp: String = part[0]
		var change := _button("Changer", func():
			var nxt: String = options[1] if options.size() > 1 else ""
			game.equip(v, pp, nxt)
			open_sheet(v), 100)
		change.disabled = options.size() <= 1 and cur == ""
		_row([_col(part[1], txt)], change)
	if v.gear_lock:
		_row([_col("", "Rendre l'équipement à la répartition automatique du village.")], _button("Auto", func():
			v.gear_lock = false
			game.distribute_gear()
			open_sheet(v), 90))
	modal_body.add_child(UiKit.label("Sac", 15, GOLD))
	var bag := HBoxContainer.new()
	for sl in v.inv.slots:
		bag.add_child(UiKit.slot(sl, 36))
	modal_body.add_child(bag)


func open_gear() -> void:
	_open("gear", "Équipement")
	var stored := []
	for id in game.armory:
		if game.armory[id] > 0:
			stored.append("%d %s" % [game.armory[id], Data.gear_info(id)["name"].to_lower()])
	_row([_col("Réserve d'équipement", ", ".join(stored) if stored else "Vide : tout est porté.")])
	_row([_col("", "L'équipement est donné d'abord aux gardes et aux combattants, chacun selon sa classe et son métier (+15 % avec son arme de prédilection). Les pièces en fer se commandent à la forge (un Forgeron les fabrique).")], _button("Forge", func(): UiCraft.open_forge(self), 120))
	for group in [["Armes", Data.WEAPONS], ["Armures", Data.ARMORS], ["Sacs", Data.BAGS], ["Bijoux", Data.TRINKETS]]:
		modal_body.add_child(UiKit.label(group[0], 15, GOLD))
		for id in group[1]:
			var g: Dictionary = group[1][id]
			var stats := ""
			if g.has("dmg"):
				stats = "Dégâts %d · cadence %.1f s · portée %d" % [g["dmg"], g["cd"], g["range"]]
				if g.get("magic", false):
					stats += " · magique"
				if g.has("only"):
					stats += " · " + ", ".join(g["only"].map(func(k): return CraftData.CLASS_NAMES[k]))
				if g.has("where"):
					stats += " · " + ("Tour arcanique" if g["where"] == "arcane" else "Chapelle")
			elif g.has("armor"):
				stats = "Dégâts reçus −%d %%" % int(g["armor"] * 100)
			else:
				stats = g.get("desc", "+%d places dans le sac" % g.get("slots", 0))
			var gid: String = id
			var forge: bool = g.get("forge", false)
			var btn := _button("Commander" if forge else "Fabriquer", func():
				game.craft(gid)
				open_gear(), 120)
			btn.disabled = not forge and not game.can_afford(g["cost"])
			_row([_col(g["name"] + ("  · %d en réserve" % game.armory[id] if game.armory.get(id, 0) > 0 else ""), "%s%s\nCoût : %s" % ["À la forge · " if forge else "", stats, _cost_text(g["cost"])])], btn)


func open_log() -> void:
	_open("log", "Journal")
	var lines: Array = game.log_lines.duplicate()
	lines.reverse()
	for e in lines.slice(0, 120):
		var h := HBoxContainer.new()
		var t := UiKit.label(e["t"], 12, MUTED)
		t.custom_minimum_size = Vector2(90, 0)
		h.add_child(t)
		var m := UiKit.label(e["m"], 14)
		m.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
		m.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		h.add_child(m)
		modal_body.add_child(h)


func open_menu() -> void:
	_open("menu", "Menu")
	var mb := _button("Musique : " + ("oui" if Audio.music_on else "non"), func(): pass, 200)
	mb.pressed.connect(func():
		Audio.set_music(not Audio.music_on)
		mb.text = "Musique : " + ("oui" if Audio.music_on else "non"))
	var sb := _button("Sons : " + ("oui" if Audio.sfx_on else "non"), func(): pass, 200)
	sb.pressed.connect(func():
		Audio.set_sfx(not Audio.sfx_on)
		sb.text = "Sons : " + ("oui" if Audio.sfx_on else "non"))
	_row([_col("Musique", "")], mb)
	_row([_col("Effets sonores", "")], sb)
	_row([_col("Sauvegarder et quitter", "La partie est aussi sauvegardée toute seule toutes les 20 secondes.")], _button("Accueil", func():
		game.save_game()
		get_tree().root.get_node("Main").show_title(), 130))
	_row([_col("Crédits", "Graphismes : Kenney (Tiny Town, Tiny Dungeon, UI Pack RPG), CC0.\nMusique : Komiku, RandomMind, trex0n (CC0). Sons : Kenney (CC0).")])


func show_game_over() -> void:
	_open("over", "Le village est perdu")
	_row([_col("Tous les villageois sont morts.", "Il ne reste que les tombes. Une nouvelle histoire peut commencer.")], _button("Accueil", func():
		get_tree().root.get_node("Main").show_title(), 130))



# ================================================================ Inconnus, hameaux, commerce

## Fiche d'un inconnu : confiance, besoins, et ce qu'on peut faire (par les villageois sélectionnés, ou le chef).
func open_npc(n: Villager) -> void:
	_open("npc", n.vname)
	var h: Dictionary = game.hamlet_by_id(n.hamlet_id)
	var origin := "Pillard" if n.raider else ("Habitant de %s" % h["name"]) if not h.is_empty() else (("Voyageur, arrivé aujourd'hui") if game.clock.day() == n.arrived_day else "Voyageur, arrivé il y a %d jour%s" % [game.clock.day() - n.arrived_day, "s" if game.clock.day() - n.arrived_day > 1 else ""])
	var hostile: bool = game.is_hostile(n)
	_row([UiKit.icon(n.skin, 48), _col(origin, "%s  ·  %s\n%s" % [Data.PEOPLES[n.people]["name"], n.traits_text() if not n.traits.is_empty() else "", "HOSTILE" if hostile else n.thought])])
	if not n.raider:
		modal_body.add_child(UiKit.label("Spécialité : " + game.progress.spec_summary(n), 14, GOLD))
	if n.raider:
		modal_body.add_child(UiKit.label("Il vient piller le village. Vos villageois armés le combattent d'eux-mêmes.", 14, MUTED))
		return
	for t in n.traits:
		modal_body.add_child(UiKit.label("%s %s : %s" % ["+" if Data.TRAITS[t]["good"] else "−", Data.TRAITS[t]["name"], Data.TRAITS[t]["desc"]], 13, Color(0.65, 0.9, 0.55) if Data.TRAITS[t]["good"] else Color(1, 0.6, 0.5)))
	var need: int = game.recruit_threshold(n)
	var row := HBoxContainer.new()
	var l := UiKit.label("Confiance %d %%  (il en faut %d %%)" % [n.trust, need], 14)
	l.custom_minimum_size = Vector2(260, 0)
	row.add_child(l)
	var pb := UiKit.bar(Color(0.55, 0.8, 1.0))
	pb.value = n.trust
	pb.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	row.add_child(pb)
	modal_body.add_child(row)
	modal_body.add_child(UiKit.label("Ce qu'il attend du village (plus c'est rempli, moins il faut de confiance)", 15, GOLD))
	for x in game.needs_of(n):
		modal_body.add_child(UiKit.label(("✓ " if x["ok"] else "✗ ") + x["label"], 14, Color(0.65, 0.9, 0.55) if x["ok"] else Color(1, 0.6, 0.5)))
	var who: Array = game.selection.duplicate() if not game.selection.is_empty() else game.villagers.slice(0, 1)
	var names := ", ".join(who.map(func(v): return v.vname))
	modal_body.add_child(UiKit.label("Envoyer %s :" % names, 14, MUTED))
	var acts := HFlowContainer.new()
	acts.add_theme_constant_override("h_separation", 6)
	var order := func(what: String):
		if who.is_empty():
			return
		who[0].order({"kind": "talk", "at": n.tile, "id": n.id, "what": what}, game.append_orders)
		game.toast("%s va %s %s." % [who[0].vname, {"chat": "discuter avec", "gift": "offrir 3 nourriture à", "recruit": "proposer de rejoindre le village à"}[what], n.vname])
		close_window()
	acts.add_child(_button("Discuter", func(): order.call("chat"), 120))
	acts.add_child(_button("Cadeau (3 nourriture)", func(): order.call("gift"), 200))
	var rec := _button("Recruter", func(): order.call("recruit"), 120)
	rec.disabled = hostile or n.trust < need or game.team_size() >= game.team_cap()
	acts.add_child(rec)
	acts.add_child(_button("Attaquer", func():
		for v in who:
			v.order({"kind": "attack", "at": n.tile, "beast": n}, game.append_orders)
		game.toast("Ordre : attaquer %s (sa faction s'en souviendra)." % n.vname)
		close_window(), 120))
	modal_body.add_child(acts)
	if game.team_size() >= game.team_cap():
		modal_body.add_child(UiKit.label("Équipe complète (%d/%d) : construisez des maisons pour accueillir du monde." % [game.team_size(), game.team_cap()], 13, MUTED))


func open_factions() -> void:
	_open("factions", "Factions")
	var known: Array = game.hamlets.filter(func(h): return game.fog.is_explored(Vector2i(h["x"], h["y"])))
	if known.is_empty():
		modal_body.add_child(UiKit.label("Aucun voisin découvert. Explorez la carte (occupation Éclaireur) : hameaux et villes s'y trouvent.", 14, MUTED))
	for h in known:
		var hh: Dictionary = h
		var c := _col("%s — %s" % [hh["name"], "Ville" if hh.get("city", false) else Data.HAMLET_TIERS[hh["tier"]]],
			"%s · %d habitants · %s · %s" % [Data.PEOPLES[hh["people"]]["name"], hh["pop"], Data.relation_label(hh["rel"]), game.direction(Vector2i(hh["x"], hh["y"]))])
		_row([c], _button("Voir", func(): open_hamlet(hh), 90))


func open_hamlet(h: Dictionary) -> void:
	_open("hamlet", h["name"])
	var rel: float = h["rel"]
	var lab := UiKit.label("Relation : %s (%d)" % [Data.relation_label(rel), rel], 16, Data.relation_color(rel))
	modal_body.add_child(lab)
	modal_body.add_child(UiKit.label("%s de %s · %d habitants · %s" % ["Ville" if h.get("city", false) else Data.HAMLET_TIERS[h["tier"]], Data.PEOPLES[h["people"]]["name"].to_lower() + "s", h["pop"], game.direction(Vector2i(h["x"], h["y"]))], 14, MUTED))
	if not h["memory"].is_empty():
		modal_body.add_child(UiKit.label("Ce dont ils se souviennent", 15, GOLD))
		for m in h["memory"]:
			modal_body.add_child(UiKit.label("Jour %d : %s (%+d)" % [m["day"], m["text"], m["delta"]], 13, MUTED))
	modal_body.add_child(UiKit.label("Commerce · vous avez %d pièces" % game.coins, 15, GOLD))
	var trader = game.trader_at(h)
	if rel <= Data.REL_HOSTILE:
		modal_body.add_child(UiKit.label("Ils refusent de commercer avec vous.", 14, Color(1, 0.6, 0.5)))
		return
	if trader == null:
		modal_body.add_child(UiKit.label("Envoyez quelqu'un sur place (à moins de 10 cases) pour acheter et vendre.", 14, MUTED))
		var who: Array = game.selection.duplicate() if not game.selection.is_empty() else game.villagers.slice(0, 1)
		if not who.is_empty():
			_row([_col("", "Envoyer %s à %s." % [who[0].vname, h["name"]])], _button("Y aller", func():
				who[0].order({"kind": "move", "at": Vector2i(h["x"], h["y"] + 2), "z": 0})
				close_window(), 110))
		return
	var m: Dictionary = game.market(h)
	modal_body.add_child(UiKit.label("%s est sur place. Le marché a %d pièces (renouvelé chaque jour)." % [trader.vname, m["coins"]], 13, MUTED))
	for it in Data.ITEM_LIST:
		var have: int = game.stock.get(it, 0)
		var sell_n: int = int(m["items"].get(it, 0))
		if have <= 0 and sell_n <= 0:
			continue
		var buy := Data.buy_price(Data.VALUE[it], rel)
		var sell := Data.sell_price(Data.VALUE[it], rel)
		var item: String = it
		var r := HBoxContainer.new()
		r.add_child(UiKit.icon("icon-" + it, 24))
		var l := UiKit.label("%s  (vous : %d · eux : %d)" % [Data.item_name(it), have, sell_n], 14)
		l.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		r.add_child(l)
		var bb := _button("Acheter 5 · %d" % (buy * 5), func(): _do_trade(h, item, 5), 150)
		bb.disabled = sell_n <= 0
		r.add_child(bb)
		var sb := _button("Vendre 5 · %d" % (sell * 5), func(): _do_trade(h, item, -5), 150)
		sb.disabled = have <= 0
		r.add_child(sb)
		var p := PanelContainer.new()
		p.add_child(r)
		modal_body.add_child(p)
	for g in m["gear"]:
		if int(m["gear"][g]) <= 0:
			continue
		var gid: String = g
		var price := Data.buy_price(Data.GEAR_VALUE[g], rel)
		_row([_col(Data.gear_info(g)["name"], "Équipement · %d en vente" % m["gear"][g])], _button("Acheter · %d" % price, func(): _do_trade(h, gid, 1), 150))


func _do_trade(h: Dictionary, what: String, n: int) -> void:
	# On achète ou vend ce qu'on peut (par 5, ou moins s'il reste moins)
	var m: Dictionary = game.market(h)
	if n > 0 and not Data.GEAR_VALUE.has(what):
		n = min(n, int(m["items"].get(what, 0)))
	if n < 0:
		n = -min(-n, game.stock.get(what, 0))
	toast(game.trade(h, what, n))
	open_hamlet(h)
