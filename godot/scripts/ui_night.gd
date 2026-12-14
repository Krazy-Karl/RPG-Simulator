class_name UiNight
extends RefCounted
## Fenêtres et lignes d'interface du module (appelées par Ui ; ui = le nœud Ui, avec ui._row, ui._col, ui._button, ui._open, ui.modal_body…).
## Étape 5c : lune (barre du haut), lieux anciens, fenêtre d'un bâtiment (étages, meubles, amélioration).

const GOLD := Color(1.0, 0.82, 0.4)
const MUTED := Color(0.886, 0.796, 0.643)
const BAD := Color(0.94, 0.54, 0.48)

static var _moon_tex := {}
static var _pick := {}  # meuble à choisir : {"b": id, "slot": n}


# ================================================================ Lune (barre du haut)

## Icône de la lune dessinée pour chaque phase (0 = nouvelle, 4 = pleine).
static func moon_texture(phase: int) -> Texture2D:
	if _moon_tex.has(phase):
		return _moon_tex[phase]
	var n := 32
	var img := Image.create(n, n, false, Image.FORMAT_RGBA8)
	img.fill(Color(0, 0, 0, 0))
	var r := 13.0
	var p := phase / 8.0
	for y in n:
		for x in n:
			var nx := (x + 0.5 - n / 2.0) / r
			var ny := (y + 0.5 - n / 2.0) / r
			if nx * nx + ny * ny > 1.0:
				continue
			var w := sqrt(1.0 - ny * ny)
			var t := w * cos(TAU * p)
			var lit := nx > t if p <= 0.5 else nx < -t
			var edge := nx * nx + ny * ny > 0.8
			var col := Color(0.99, 0.94, 0.72) if lit else Color(0.24, 0.26, 0.38)
			if edge:
				col = col.darkened(0.18)
			img.set_pixel(x, y, col)
	var tex := ImageTexture.create_from_image(img)
	_moon_tex[phase] = tex
	return tex


## Ajoute l'icône (et un petit texte les nuits remarquables) à la barre du haut.
static func make_moon(ui, h: HBoxContainer) -> void:
	var icon := TextureRect.new()
	icon.custom_minimum_size = Vector2(22, 22)
	icon.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	icon.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	icon.mouse_filter = Control.MOUSE_FILTER_PASS
	h.add_child(icon)
	var l := UiKit.label("", 14, GOLD)
	h.add_child(l)
	ui.res_labels["moon"] = icon
	ui.res_labels["moon_txt"] = l


static func refresh_moon(ui) -> void:
	if not ui.res_labels.has("moon") or ui.game.world == null:
		return
	var c: GameClock = ui.game.clock
	var ph := c.moon()
	ui.res_labels["moon"].texture = moon_texture(ph)
	ui.res_labels["moon"].tooltip_text = NightData.MOON_NAMES[ph]
	var txt := ""
	if ph == 4:
		txt = "Pleine lune"
	elif ph == 0:
		txt = "Nouvelle lune"
	ui.res_labels["moon_txt"].text = txt
	ui.res_labels["moon_txt"].visible = txt != ""


# ================================================================ Fenêtre Village et fiche

## Lignes ajoutées à la fenêtre Village.
static func village_rows(ui) -> void:
	var night: Night = ui.game.night
	var c: GameClock = ui.game.clock
	var ph := c.moon()
	var d := night.days_to_full_moon()
	var sub := "%s. " % ("Pleine lune ce soir" if d == 0 else "Pleine lune dans %d jour%s" % [d, "s" if d > 1 else ""])
	sub += NightData.MOON_HINTS[ph] if NightData.MOON_HINTS[ph] != "" else "Les loups-garous ne sortent qu'à la pleine lune."
	if night.blessed():
		sub += "\nBénédiction de l'autel : expérience ×1,5 (encore %d h)." % ceili((night.bless_until - c.minutes) / 60.0)
	var icon := TextureRect.new()
	icon.texture = moon_texture(ph)
	icon.custom_minimum_size = Vector2(34, 34)
	icon.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	icon.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	ui._row([icon, ui._col("Lune : %s" % NightData.MOON_NAMES[ph], sub)])
	var seen: Array = night.sites.filter(func(s): return s["seen"])
	if seen.is_empty():
		ui._row([UiKit.icon("site-ruin", 34), ui._col("Lieux anciens", "Aucun découvert. Des ruines, des autels et un cercle de pierres attendent loin du camp : explorez !")])
		return
	for st in seen:
		var s: Dictionary = st
		ui._row([UiKit.icon(NightData.SITE_TEX[s["kind"]], 34), ui._col(NightData.SITE_NAMES[s["kind"]], _site_state(ui.game, s))], ui._button("Ouvrir", func(): open_site(ui, s), 100))


## Lignes ajoutées à la fiche d'un villageois.
static func sheet_rows(ui, v: Villager) -> void:
	var b: Dictionary = ui.game.bed_of(v)
	if not b.is_empty():
		ui.modal_body.add_child(UiKit.label("Dort à : %s (confort +%d %%)" % [Data.BUILDINGS[b["type"]]["name"], int(100 * NightData.comfort_of(b))], 13, MUTED))
	if ui.game.night.blessed():
		ui.modal_body.add_child(UiKit.label("Béni par l'autel : expérience ×1,5", 13, GOLD))


# ================================================================ Lieux anciens

static func _site_state(game, st: Dictionary) -> String:
	var c: GameClock = game.clock
	match st["kind"]:
		"ruin":
			return "Déjà fouillées." if st["looted"] else "Pas encore fouillées : butin à prendre."
		"shrine":
			var left: int = NightData.SHRINE_DAYS - (c.day() - int(st["last_use"]))
			return "Sa magie se recharge (encore %d j)." % left if left > 0 else "Prête : soin et bénédiction."
		"stones":
			if c.full_moon_night():
				return "Les pierres vibrent : c'est la nuit de pleine lune !" if c.day() - int(st["last_use"]) > 1 else "Magie épuisée pour cette lune."
			return "Muettes jusqu'à la prochaine pleine lune."
	return ""


static func open_site(ui, st: Dictionary) -> void:
	var game = ui.game
	ui._open("site", NightData.SITE_NAMES[st["kind"]])
	ui._row([UiKit.icon(NightData.SITE_TEX[st["kind"]], 56), ui._col(_site_state(game, st), NightData.SITE_DESC[st["kind"]])])
	ui.modal_body.add_child(UiKit.label("Qui envoyer ?", 15, GOLD))
	var team: Array = game.villagers.filter(func(x): return not x.down)
	# Les villageois sélectionnés d'abord, puis les plus proches
	team.sort_custom(func(a, b):
		var sa: bool = game.selection.has(a)
		if sa != game.selection.has(b):
			return sa
		return Vector2(a.tile).distance_squared_to(Vector2(st["x"], st["y"])) < Vector2(b.tile).distance_squared_to(Vector2(st["x"], st["y"])))
	for x in team.slice(0, 6):
		var vv: Villager = x
		var dist := int(Vector2(vv.tile).distance_to(Vector2(st["x"], st["y"])))
		var btn: Button = ui._button("Envoyer", func():
			ui.close_window()
			game.night.send_to_site(vv, st), 110)
		btn.disabled = vv.z != 0
		ui._row([UiKit.icon(vv.skin, 36), ui._col(vv.vname + (" (sélectionné)" if game.selection.has(vv) else ""), "%s · à %d cases%s" % [vv.thought, dist, " · sous terre" if vv.z != 0 else ""])], btn)


# ================================================================ Fenêtre d'un bâtiment

static func open_building(ui, b: Dictionary) -> void:
	var game = ui.game
	var night: Night = game.night
	var bp: Dictionary = Data.BUILDINGS[b["type"]]
	var house := NightData.is_house(b)
	ui._open("building", "Caisse de départ" if b["starter"] else bp["name"])
	var info := [bp["desc"]]
	var mf := NightData.max_floors(b)
	if mf > 1:
		info.append("Étages : %d/%d" % [NightData.floors(b), mf])
	if house:
		info.append("Lits : %d (%d places, %d occupée%s) · confort +%d %%" % [NightData.beds_of(b), NightData.sleep_slots(b), b["sleepers"].size(), "s" if b["sleepers"].size() > 1 else "", int(100 * NightData.comfort_of(b))])
	var store := NightData.storage_of(b, 100 if b["starter"] else int(bp.get("storage", 0)))
	if store > 0:
		info.append("Stockage : %d places" % store)
	if bp.has("hp"):
		info.append("Solidité : %d/%d" % [int(b.get("hp", bp["hp"])), int(bp["hp"])])
	ui._row([UiKit.icon(NightData.building_tex(b), 64), ui._col("", " · ".join(info))])

	# Étages
	if b.get("upgrading", false):
		var miss: Dictionary = game.site_missing(b)
		var pct := int(100.0 * float(b.get("floor_progress", 0.0)) / NightData.floor_work(b))
		var txt := "Chantier : %d %%. " % pct + ("Il manque : %s." % Data.bag_text(miss) if not miss.is_empty() else "Matériaux livrés.")
		var h := HBoxContainer.new()
		if not game.selection.is_empty():
			h.add_child(ui._button("Y envoyer", func():
				ui.close_window()
				game.order_build(b), 120))
		h.add_child(ui._button("Annuler", func():
			game.toast(night.cancel_floor(b))
			open_building(ui, b), 100))
		ui._row([ui._col("Étage %d en construction" % (NightData.floors(b) + 1), txt + " Les bâtisseurs et les villageois libres s'en chargent ; la maison reste habitée.")], h)
	elif NightData.can_add_floor(b):
		var cost := NightData.floor_cost(b)
		var gain := "+1 lit, +1 maison" if house else ("+75 % de stockage" if store > 0 else "plus d'espace")
		var btn: Button = ui._button("Ajouter un étage", func():
			game.toast(night.start_floor(b))
			open_building(ui, b), 190)
		btn.disabled = not game.can_afford(cost)
		ui._row([ui._col("Étage %d" % (NightData.floors(b) + 1), "%s. Coût : %s" % [gain, ui._cost_text(cost)])], btn)
	elif mf > 1:
		ui._row([ui._col("", "Nombre d'étages au maximum.")])

	# Amélioration sur place
	var up := NightData.upgrade_info(b)
	if not up.is_empty():
		var tbp: Dictionary = Data.BUILDINGS[up["target"]]
		var why: String = game.can_build(up["target"])
		var ub: Button = ui._button("Améliorer", func():
			game.toast(night.upgrade(b))
			ui.close_window(), 140)
		ub.disabled = why != "" or not game.can_afford(up["cost"])
		ui._row([UiKit.icon(tbp["tex"], 44), ui._col("Améliorer en %s" % tbp["name"], "%s. Les matériaux de l'ancien bâtiment comptent : reste %s.%s" % [tbp["desc"], ui._cost_text(up["cost"]) if not up["cost"].is_empty() else "rien", ("  " + why) if why != "" else ""])], ub)

	# Meubles : une grille par étage (une case au sol = un emplacement)
	if not house:
		return
	var f := NightData.furniture_of(b)
	var per := NightData.slots_per_floor(b)
	ui.modal_body.add_child(UiKit.label("Meubles — touchez une case vide pour meubler, un meuble pour le retirer (matériaux rendus)", 14, GOLD))
	var floors_box := HFlowContainer.new()
	floors_box.add_theme_constant_override("h_separation", 18)
	floors_box.add_theme_constant_override("v_separation", 8)
	ui.modal_body.add_child(floors_box)
	var pick_slot: int = int(_pick.get("slot", -1)) if int(_pick.get("b", -1)) == int(b["id"]) else -1
	for fl in NightData.floors(b):
		var col := VBoxContainer.new()
		col.add_child(UiKit.label("Étage %d" % (fl + 1) if fl > 0 else "Rez-de-chaussée", 13, MUTED))
		var grid := GridContainer.new()
		grid.columns = int(b["w"])
		grid.add_theme_constant_override("h_separation", 4)
		grid.add_theme_constant_override("v_separation", 4)
		for k in per:
			var slot: int = fl * per + k
			var id: String = f[slot]
			var cell := Button.new()
			cell.custom_minimum_size = Vector2(64, 64)
			cell.texture_filter = CanvasItem.TEXTURE_FILTER_NEAREST
			cell.name = "slot%d" % slot
			if id != "":
				cell.icon = load("res://assets/sprites/%s.png" % NightData.FURNITURE[id]["tex"])
				cell.expand_icon = true
				cell.tooltip_text = NightData.FURNITURE[id]["name"]
				cell.pressed.connect(func():
					Audio.play("click")
					_pick = {}
					game.toast(night.remove_furniture(b, slot))
					open_building(ui, b))
			else:
				cell.text = "+"
				cell.add_theme_font_size_override("font_size", 24)
				cell.toggle_mode = true
				cell.set_pressed_no_signal(slot == pick_slot)
				cell.pressed.connect(func():
					Audio.play("click")
					_pick = {"b": b["id"], "slot": slot}
					open_building(ui, b))
			grid.add_child(cell)
		col.add_child(grid)
		floors_box.add_child(col)
	if pick_slot >= 0 and pick_slot < f.size() and f[pick_slot] == "":
		ui.modal_body.add_child(UiKit.label("Choisir un meuble pour cet emplacement :", 13, MUTED))
		var choose := HFlowContainer.new()
		choose.add_theme_constant_override("h_separation", 6)
		choose.add_theme_constant_override("v_separation", 6)
		for fid in NightData.FURNITURE_LIST:
			var fd: Dictionary = NightData.FURNITURE[fid]
			var fb: Button = ui._button("%s · %s" % [fd["name"], Data.bag_text(fd["cost"])], func():
				_pick = {}
				game.toast(night.place_furniture(b, pick_slot, fid))
				open_building(ui, b))
			fb.icon = load("res://assets/sprites/%s.png" % fd["tex"])
			fb.texture_filter = CanvasItem.TEXTURE_FILTER_NEAREST
			fb.disabled = not game.can_afford(fd["cost"])
			fb.name = "pick_" + fid
			choose.add_child(fb)
		ui.modal_body.add_child(choose)
	var legend := []
	for fid in NightData.FURNITURE_LIST:
		legend.append("%s : %s" % [NightData.FURNITURE[fid]["name"], NightData.FURNITURE[fid]["desc"]])
	var lg := UiKit.label(" · ".join(legend) + ". Chaque étage apporte aussi un lit.", 12, MUTED)
	lg.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	ui.modal_body.add_child(lg)
