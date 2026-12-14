class_name UiProgress
extends RefCounted
## Fenêtres et lignes d'interface du module (appelées par Ui ; ui = le nœud Ui, avec ui._row, ui._col, ui._button, ui._open, ui.modal_body…).

const OK_COLOR := Color(0.65, 0.9, 0.55)
const NO_COLOR := Color(1, 0.6, 0.5)


static func _p(ui) -> Progress:
	return ui.game.progress


## Lignes ajoutées à la fenêtre Village.
static func village_rows(ui) -> void:
	var p := _p(ui)
	var sub := "Équipe max %d. " % p.team_cap()
	if not p.hall_built():
		sub += "Construis un hôtel de ville pour devenir un village : recherches, conseil."
	elif not p.research.is_empty():
		sub += "Recherche : %s (%d %%)." % [SpecData.TECHS[p.research["id"]]["name"], int(100.0 * p.research_progress())]
	else:
		sub += "%d technologie%s connue%s. Aucune recherche en cours." % [p.techs.size(), "s" if p.techs.size() > 1 else "", "s" if p.techs.size() > 1 else ""]
	var btn = ui._button("Hôtel de ville", func(): open_hall(ui), 160)
	btn.set_meta("hall", true)
	ui._row([UiKit.icon("b-hall", 40), ui._col("Rang : " + p.tier_name(), sub)], btn)


## Fenêtre de l'hôtel de ville : rang et conditions, recherches, conseil.
static func open_hall(ui) -> void:
	var p := _p(ui)
	ui._open("hall", "Hôtel de ville")
	var body: VBoxContainer = ui.modal_body
	# --- Rang
	body.add_child(UiKit.label("Rang du village : %s (équipe max %d)" % [p.tier_name(), p.team_cap()], 16, UiKit.GOLD))
	if not p.hall_built():
		var st := p.tier_status(1)
		var exists := not p.hall().is_empty()
		ui._row([ui._col("Pas encore d'hôtel de ville", "En chantier : les villageois le terminent." if exists else "À poser depuis le menu Construire (40 bois, 20 pierre). Une fois terminé, le campement devient un village.")])
		_conditions(ui, st["items"])
	elif p.tier + 1 < SpecData.TIERS.size():
		var st := p.tier_status(p.tier + 1)
		var nxt: Dictionary = st["tier"]
		var up = ui._button("Passer au rang", func():
			ui.game.toast(p.upgrade_tier())
			open_hall(ui), 160)
		up.disabled = not st["ok"] or not ui.game.can_afford(st["cost"])
		up.set_meta("upgrade", true)
		ui._row([ui._col("Rang suivant : %s (équipe max %d)" % [nxt["name"], nxt["cap"]], "Coût : %s" % ui._cost_text(st["cost"]))], up)
		_conditions(ui, st["items"])
	else:
		ui._row([ui._col("Rang maximal atteint", "Le village est une ville.")])
	var h := p.hall()
	if not h.is_empty() and h["built"]:
		body.add_child(UiKit.label("Chaque étage de plus à l'hôtel de ville : +2 places dans l'équipe (%d étage%s)." % [int(h.get("floors", 1)), "s" if int(h.get("floors", 1)) > 1 else ""], 13, UiKit.MUTED))
	# --- Recherches
	body.add_child(UiKit.label("Recherches", 16, UiKit.GOLD))
	if not p.research.is_empty():
		var row := HBoxContainer.new()
		var l := UiKit.label("En cours : %s" % SpecData.TECHS[p.research["id"]]["name"], 14)
		l.custom_minimum_size = Vector2(260, 0)
		row.add_child(l)
		var pb := UiKit.bar(UiKit.GOLD)
		pb.value = 100.0 * p.research_progress()
		pb.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		row.add_child(pb)
		row.add_child(UiKit.label("reste %.1f h" % (float(p.research["left"]) / 60.0), 13, UiKit.MUTED))
		body.add_child(row)
	body.add_child(UiKit.label("Un Érudit (occupation Érudit) et le Savant du conseil accélèrent la recherche.", 13, UiKit.MUTED))
	for id in SpecData.TECH_LIST:
		var t: Dictionary = SpecData.TECHS[id]
		var state := p.tech_state(id)
		var tid: String = id
		var txt: String = {"done": "Connue", "running": "En cours", "available": "Rechercher", "locked": "Verrouillée"}[state]
		var b = ui._button(txt, func():
			ui.game.toast(p.start_research(tid))
			open_hall(ui), 130)
		b.disabled = state != "available" or not p.research.is_empty() or not p.hall_built() or not ui.game.can_afford(t["cost"])
		b.set_meta("tech", id)
		var need := ""
		if state == "locked":
			need = "\nIl faut : rang %s" % SpecData.TIERS[t["tier"]]["name"] + ((" et %s" % SpecData.TECHS[t["requires"]]["name"]) if t.has("requires") else "")
		var r = ui._row([ui._col(t["name"] + ("  ✓" if state == "done" else ""), "%s\nCoût : %s · %d h%s" % [t["desc"], ui._cost_text(t["cost"]), t["hours"], need])], b)
		if state == "locked":
			r.modulate = Color(1, 1, 1, 0.6)
	# --- Conseil
	body.add_child(UiKit.label("Conseil du village", 16, UiKit.GOLD))
	body.add_child(UiKit.label("Les leaders agissent seuls environ une fois par heure (plus souvent s'ils sont expérimentés)." if p.hall_built() else "Le conseil se réunit une fois l'hôtel de ville terminé.", 13, UiKit.MUTED))
	for role in SpecData.LEADER_ROLES:
		var v := p.leader(role)
		var rr: String = role
		var b = ui._button("Nommer", func(): open_pick(ui, rr), 110)
		b.set_meta("role", role)
		var who := ("%s (niv. %d)" % [v.vname, p.leader_level(v, role)]) if v else "personne"
		ui._row([ui._col("%s : %s" % [SpecData.LEADERS[role]["name"], who], SpecData.LEADERS[role]["desc"])], b)


static func _conditions(ui, items: Array) -> void:
	var line := HFlowContainer.new()
	line.add_theme_constant_override("h_separation", 18)
	for i in items:
		var ok: bool = i["have"] >= i["need"]
		line.add_child(UiKit.label("%s %s %d/%d" % ["✓" if ok else "✗", i["label"], i["have"], i["need"]], 14, OK_COLOR if ok else NO_COLOR))
	ui.modal_body.add_child(line)


## Choisir le leader d'un rôle.
static func open_pick(ui, role: String) -> void:
	var p := _p(ui)
	ui._open("pick", "Nommer : " + SpecData.LEADERS[role]["name"])
	ui.modal_body.add_child(UiKit.label(SpecData.LEADERS[role]["desc"] + ". Un villageois n'occupe qu'un rôle.", 13, UiKit.MUTED))
	for v in ui.game.villagers:
		var vv: Villager = v
		var cur := ""
		for r in p.leaders:
			if p.leaders[r] == vv.id:
				cur = " — actuellement %s" % SpecData.LEADERS[r]["name"]
		var b = ui._button("Choisir", func():
			ui.game.toast(p.appoint(role, vv))
			open_hall(ui), 110)
		ui._row([UiKit.icon(vv.skin, 36), ui._col("%s (niv. %d pour ce rôle)%s" % [vv.vname, p.leader_level(vv, role), cur], p.spec_summary(vv))], b)
	ui._row([ui._col("Laisser le poste libre", "")], ui._button("Retirer", func():
		ui.game.toast(p.appoint(role, null))
		open_hall(ui), 110))
	ui._row([ui._col("", "")], ui._button("Retour", func(): open_hall(ui), 110))


## Lignes ajoutées à la fiche d'un villageois.
static func sheet_rows(ui, v: Villager) -> void:
	var p := _p(ui)
	ui.modal_body.add_child(UiKit.label("Spécialités", 15, UiKit.GOLD))
	var kinds := _kinds(p, v)
	if kinds.is_empty():
		ui._row([ui._col("Sans spécialité", "Ni classe ni métier.")])
		return
	var lines := []
	for k in kinds:
		var main: bool = k == v.main_kind
		var pts := p.spec_points(v, k)
		lines.append("%s%s%s" % [p.spec_label(v, k), "  (principale)" if main else "  (secondaire)", "  · %d point%s" % [pts, "s" if pts > 1 else ""] if pts > 0 else ""])
	var info := ""
	if p.has_class(v):
		info = "%s : %s" % [SpecData.CLASSES[v.cls]["ability"], SpecData.CLASSES[v.cls]["ability_desc"]]
	if p.affinity(v):
		info += ("\n" if info != "" else "") + "Affinité : progression secondaire plus rapide et synergie"
	var col = ui._col("\n".join(lines), info)
	var b = ui._button("Talents", func(): open_talents(ui, v, kinds[0]), 110)
	b.set_meta("talents", true)
	ui._row([col], b)


static func _kinds(p: Progress, v: Villager) -> Array:
	var out := []
	for k in [v.main_kind, "class", "job", "job2"]:
		if out.has(k):
			continue
		if (k == "class" and p.has_class(v)) or (k == "job" and v.job != "") or (k == "job2" and v.job2 != ""):
			out.append(k)
	return out


## Arbre de talents d'une spécialité (classe, métier ou second métier).
static func open_talents(ui, v: Villager, kind: String) -> void:
	var p := _p(ui)
	ui._open("talents", "Talents de " + v.vname)
	var body: VBoxContainer = ui.modal_body
	var tabs := HBoxContainer.new()
	tabs.add_theme_constant_override("separation", 6)
	for k in _kinds(p, v):
		var kk: String = k
		var tb = ui._button(p.spec_label(v, k), func(): open_talents(ui, v, kk), 0)
		tb.toggle_mode = true
		tb.set_pressed_no_signal(k == kind)
		tabs.add_child(tb)
	tabs.add_child(ui._button("Fiche", func(): ui.open_sheet(v), 90))
	body.add_child(tabs)
	var id: String = v.cls if kind == "class" else (v.job if kind == "job" else v.job2)
	var g := p.gear_of(v, kind)
	var pts := p.spec_points(v, kind)
	var sub_txt := "Spécialité principale : 1 point par niveau." if kind == v.main_kind else "Spécialité secondaire : 1 point tous les 2 niveaux, rangs 1-2 seulement."
	body.add_child(UiKit.label("%d point%s à dépenser · %s" % [pts, "s" if pts > 1 else "", sub_txt], 14, UiKit.GOLD))
	if not g.is_empty():
		body.add_child(UiKit.label("Rang 2 : atelier %s · rangs 3-4 : outil %s au village (2 points chacun)." % [Data.BUILDINGS[g["workshop"]]["name"], SpecData.TOOL_NAMES.get(g["tool"], g["tool"])], 13, UiKit.MUTED))
	var nodes := SpecData.tree(id)
	var branch := -1
	var grid: GridContainer
	for n in nodes:
		if n["b"] != branch:
			branch = n["b"]
			body.add_child(UiKit.label(n["branch"], 15, UiKit.GOLD))
			grid = GridContainer.new()
			grid.columns = 4
			grid.add_theme_constant_override("h_separation", 6)
			grid.add_theme_constant_override("v_separation", 6)
			body.add_child(grid)
		var nid: String = n["id"]
		var state := p.node_state(v, nid)
		var why := p.lock_reason(v, nid) if state == "locked" else ""
		var cell := VBoxContainer.new()
		cell.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		cell.add_theme_constant_override("separation", 0)
		var head := UiKit.label("%d. %s" % [n["tier"], n["name"]], 14, OK_COLOR if state == "owned" else (UiKit.GOLD if state == "available" else UiKit.MUTED))
		cell.add_child(head)
		var d := UiKit.label(n["desc"] + (("\n" + why) if why != "" else ""), 12, UiKit.MUTED if why == "" else NO_COLOR)
		d.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
		d.custom_minimum_size = Vector2(150, 0)
		cell.add_child(d)
		var b = ui._button("Acquis" if state == "owned" else "Apprendre (%d)" % n["cost"], func():
			ui.game.toast(p.buy_perk(v, nid))
			open_talents(ui, v, kind), 0)
		b.disabled = state != "available"
		b.set_meta("perk", nid)
		cell.add_child(b)
		var pc := PanelContainer.new()
		pc.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		pc.add_child(cell)
		grid.add_child(pc)
