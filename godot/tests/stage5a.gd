extends RefCounted
## Tests de l'étape 5a : t = le pilote (t.g = Game, t.check(cond, texte), t.wait(s), t.wait_until(f, s), t.tap(p), t.look(p), t.shot(nom), t.on_screen(p)).
## Rangs, hôtel de ville, recherches, ateliers, talents, capacités de classe, savoir-faire, occupations des métiers, conseil, sauvegarde.


## Emplacement constructible près du camp, accessible.
static func _spot(g, type: String) -> Vector2i:
	var c: Vector2i = g.camp_center()
	for r in range(3, 16):
		for dy in range(-r, r + 1):
			for dx in range(-r, r + 1):
				if maxi(absi(dx), absi(dy)) != r:
					continue
				var p: Vector2i = c + Vector2i(dx, dy)
				if g.can_place(type, p) != "":
					continue
				var b: Dictionary = Data.BUILDINGS[type]
				# Un passage d'une case tout autour, pour ne pas emmurer le camp
				var crowded := false
				for yy in range(p.y - 1, p.y + int(b["h"]) + 1):
					for xx in range(p.x - 1, p.x + int(b["w"]) + 1):
						if g.world.buildings.has(Vector2i(xx, yy)):
							crowded = true
				if crowded:
					continue
				var stand: Vector2i = p + Vector2i(0, int(b["h"]))
				if not g.world.walkable(stand) or g.world.path(g.world.nearest_free(c + Vector2i(0, 1)), stand).is_empty():
					continue
				return p
	return Vector2i(-1, -1)


## Case libre loin du camp (hors de la lumière du feu), à la surface.
static func _far(g, d: int) -> Vector2i:
	var c: Vector2i = g.camp_center()
	for dir in [Vector2i(1, 0), Vector2i(-1, 0), Vector2i(0, 1), Vector2i(0, -1), Vector2i(1, 1), Vector2i(-1, 1)]:
		var p: Vector2i = g.world.nearest_free(c + dir * d)
		if g.world.walkable(p) and not g.lit(p) and g.world.walkable(g.world.nearest_free(p + Vector2i(3, 0))):
			return p
	return g.world.nearest_free(c + Vector2i(d, 0))


static func _find(n: Node, key: String, val = null) -> Control:
	if n is Control and n.has_meta(key) and (val == null or n.get_meta(key) == val):
		return n
	for ch in n.get_children():
		var f := _find(ch, key, val)
		if f:
			return f
	return null


static func _place(g, v: Villager, at: Vector2i) -> void:
	v.clear_orders()
	v.tile = at
	v.position = Villager.px(at)
	v.path.clear()


static func _trees_near(g, c: Vector2i) -> int:
	var n := 0
	for p in g.world.objects:
		if g.world.objects[p]["type"] == "tree" and absi(p.x - c.x) + absi(p.y - c.y) <= 14:
			n += 1
	return n


static func run(t, hero: Villager) -> void:
	var g = t.g
	var p: Progress = g.progress
	g.speed = 0.0
	g.set_view(0)
	g.clock.minutes = floor(g.clock.minutes / 1440.0) * 1440.0 + 1440.0 + 8.0 * 60.0
	for x in g.villagers:
		x.health = x.max_health()
		x.hunger = 100.0
		x.energy = 100.0
		x.sleeping = false
		x.clear_orders()

	# --- Spécialités
	t.check(hero.cls == "warrior" and hero.main_kind == "class", "le chef a la classe choisie à la création (Guerrier)")
	t.check(g.villagers.all(func(x): return x.cls != "commoner" or x.job != ""), "chaque villageois a une spécialité (%s)" % ", ".join(g.villagers.map(func(x): return p.spec_summary(x))))
	var others: Array = g.npcs.filter(func(n): return not n.raider)
	t.check(not others.is_empty() and others.all(func(n): return n.cls != "commoner" or n.job != ""), "les inconnus et habitants ont une spécialité")
	t.check(hero.max_health() >= 124.0, "Guerrier : 125 PV (%d)" % hero.max_health())
	while g.villagers.size() < 3:
		var nv: Villager = g._add_villager({"name": "Renfort %d" % g.villagers.size(), "occupation": "free"}, g.world.nearest_free(g.camp_center() + Vector2i(1, 2)))
		p.roll_spec(nv)
	var a: Villager = g.villagers[1]
	var b: Villager = g.villagers[2]
	var a_spec := [a.cls, a.main_kind, a.job, a.job2]
	var b_spec := [b.cls, b.main_kind, b.job, b.job2]

	# --- Campement : 3 places ; l'hôtel de ville demande 3 villageois et 2 maisons
	t.check(p.tier == 0 and g.team_cap() == 3, "rang Campement : équipe max 3 (%d)" % g.team_cap())
	if g.houses() < 2:
		t.check(g.can_build("hall").contains("maisons"), "hôtel de ville bloqué sans 2 maisons (%s)" % g.can_build("hall"))
	while g.houses() < 2:
		var hs := _spot(g, "hut")
		if hs.x < 0:
			break
		g._add_building("hut", hs, true)
	t.check(g.can_build("hall") == "", "3 villageois et 2 maisons : l'hôtel de ville peut être posé")
	t.check(g.can_build("stonehouse").begins_with("Technologie"), "maison en pierre bloquée par la technologie (%s)" % g.can_build("stonehouse"))
	t.check(g.can_build("longhouse").begins_with("Rang"), "grande maison bloquée par le rang (%s)" % g.can_build("longhouse"))

	# --- Atelier : il faut le spécialiste (niveau 2), un seul de chaque
	b.job = "lumberjack"
	b.main_kind = "job"
	b.job2 = ""
	b.job_xp = 0.0
	var saw_why: String = g.can_build("sawmill")
	t.check(saw_why.begins_with("Il faut un Bûcheron niveau 2") or g.villagers.any(func(x): return x != b and p.job_level(x, "lumberjack") >= 2),
		"scierie bloquée sans bûcheron de niveau 2 (%s)" % saw_why)
	b.job_xp = Data.xp_for_level(2)
	t.check(g.can_build("sawmill") == "", "un bûcheron niveau 2 : la scierie est possible")
	g.ui.open_build()
	await t.wait(0.2)
	var sbtn := _find(g.ui.modal_body, "build", "kitchen")
	t.check(_find(g.ui.modal_body, "build", "sawmill") != null and sbtn != null, "les ateliers sont au menu Construire")
	await t.shot("5a_construire")
	g.ui.close_window()
	var saw_at := _spot(g, "sawmill")
	if saw_at.x >= 0:
		g._add_building("sawmill", saw_at, true)
	t.check(g.can_build("sawmill") == "Déjà construit", "un seul atelier de chaque")

	# --- Hôtel de ville : le campement devient un village
	var hall_at := _spot(g, "hall")
	t.check(hall_at.x >= 0, "on trouve où poser l'hôtel de ville")
	if hall_at.x < 0:
		return
	var hb: Dictionary = g._add_building("hall", hall_at, false)
	hb["delivered"] = Data.BUILDINGS["hall"]["cost"].duplicate()
	t.check(p.start_research("iron_tools").begins_with("Il faut un hôtel"), "pas de recherche sans hôtel de ville terminé")
	g.build_work(hb, 100.0, hero)
	t.check(hb["built"] and p.tier == 1 and g.team_cap() == 6, "hôtel de ville terminé : rang Village, équipe max 6 (%d)" % g.team_cap())
	hb["floors"] = 2
	t.check(g.team_cap() == 8, "un étage à l'hôtel de ville : +2 places (%d)" % g.team_cap())
	hb["floors"] = 1
	t.check(g.can_build("hall") == "Déjà construit", "un seul hôtel de ville")
	t.check(p.upgrade_tier().begins_with("Conditions non remplies"), "passer Bourg demande 5 villageois, 4 maisons, 3 technologies")
	t.check(g.can_build("longhouse") == "", "au rang Village, la grande maison est débloquée")

	# --- Recherches
	for k in ["wood", "stone", "food"]:
		g.stock[k] = max(g.stock.get(k, 0), 150)
	t.check(p.start_research("masonry").contains("Bourg"), "maçonnerie : il faut le rang Bourg")
	t.check(p.start_research("watchtower").contains("Palissades") or p.start_research("watchtower").contains("Bourg"), "tour de guet : prérequis")
	var w0: int = g.stock["wood"]
	var msg := p.start_research("iron_tools")
	t.check(msg.begins_with("Recherche lancée") and g.stock["wood"] == w0 - 20 and p.tech_state("iron_tools") == "running", "lancer une recherche la paie (%s)" % msg)
	t.check(p.start_research("medicine").begins_with("Recherche déjà en cours"), "une seule recherche à la fois")
	g.ui.open_village()
	await t.wait(0.2)
	var hbtn := _find(g.ui.modal_body, "hall")
	t.check(hbtn != null, "la fenêtre Village a un bouton Hôtel de ville")
	if hbtn:
		await t.tap(hbtn.get_global_rect().get_center())
	await t.wait(0.2)
	t.check(g.ui.current_window == "hall", "toucher le bouton ouvre l'hôtel de ville")
	await t.shot("5a_hotel")
	g.ui.close_window()
	# Un érudit à l'hôtel de ville accélère la recherche
	a.job = "scholar"
	a.main_kind = "job"
	a.occupation = "research"
	a.clear_orders()
	a.timer = 0.0
	_place(g, a, g.stand_near(hb, a.tile))
	var left0: float = p.research["left"]
	var m0: float = g.clock.minutes
	var jx0: float = a.job_xp
	g.speed = 3.0
	await t.wait_until(func(): return a.job_xp > jx0, 15.0)
	var used: float = left0 - float(p.research.get("left", 0.0))
	var elapsed: float = g.clock.minutes - m0
	t.check(a.job_xp > jx0 and used > elapsed + 3.0, "l'érudit étudie et accélère la recherche (%.1f min de recherche en %.1f min)" % [used, elapsed])
	if not p.research.is_empty():
		p.research["left"] = 1.0
	await t.wait_until(func(): return p.has_tech("iron_tools"), 10.0)
	t.check(p.has_tech("iron_tools") and p.research.is_empty(), "la recherche se termine : Outils en fer connus")
	hero._mods_at = -1.0
	t.check(hero.mod("harvest") >= 0.2, "Outils en fer : récolte +20 %")
	g.speed = 0.0
	a.occupation = "free"

	# --- Talents de classe
	var pts0 := p.spec_points(hero, "class")
	t.check(pts0 == hero.level("combat") + 1 - hero.class_perks.reduce(func(s, id): return s + int(SpecData.node(id)["cost"]), 0), "points de classe : 1 par niveau, +1 au départ (%d)" % pts0)
	t.check(p.lock_reason(hero, "warrior:0:1") == "Il faut le talent précédent de la branche", "un talent exige le précédent de sa branche")
	hero._mods_at = -1.0
	var dm0: float = hero.damage_mult()
	g.ui.open_sheet(hero)
	await t.wait(0.2)
	var tb := _find(g.ui.modal_body, "talents")
	t.check(tb != null, "la fiche a un bouton Talents")
	if tb:
		await t.tap(tb.get_global_rect().get_center())
	await t.wait(0.2)
	t.check(g.ui.current_window == "talents", "le bouton Talents ouvre l'arbre")
	var pb := _find(g.ui.modal_body, "perk", "warrior:0:0")
	if pb and not hero.class_perks.has("warrior:0:0"):
		await t.tap(pb.get_global_rect().get_center())
	await t.wait(0.2)
	t.check(hero.class_perks.has("warrior:0:0") and hero.damage_mult() > dm0 + 0.05, "acheter Taille : +10 % de dégâts (%.2f -> %.2f)" % [dm0, hero.damage_mult()])
	await t.shot("5a_talents")
	g.ui.close_window()
	if not hero.class_perks.has("warrior:1:0"):
		p.buy_perk(hero, "warrior:1:0")
	t.check(p.lock_reason(hero, "warrior:1:1").begins_with("Atelier requis : Caserne"), "rang 2 : il faut l'atelier (%s)" % p.lock_reason(hero, "warrior:1:1"))
	var bar_at := _spot(g, "barracks")
	t.check(g.can_build("barracks") == "" and bar_at.x >= 0, "un guerrier de niveau 2 : la caserne est possible")
	if bar_at.x >= 0:
		g._add_building("barracks", bar_at, true)
	var hp0: float = hero.max_health()
	var bmsg := p.buy_perk(hero, "warrior:1:1")
	t.check(hero.max_health() > hp0 + 10.0, "caserne construite : Robuste (+15 % PV) %s (%d -> %d)" % [bmsg, hp0, hero.max_health()])
	if not g.crafting.has_tool("sword"):
		t.check(p.lock_reason(hero, "warrior:1:2").begins_with("Outil requis"), "rangs 3-4 : il faut l'outil au village (%s)" % p.lock_reason(hero, "warrior:1:2"))

	# --- Métier : talents, XP de compétence liée, spécialité secondaire
	t.check(p.spec_points(b, "job") == 3, "bûcheron niveau 2 : 3 points de métier (%d)" % p.spec_points(b, "job"))
	b._mods_at = -1.0
	var ws0: float = b.work_speed("wood")
	p.buy_perk(b, "job:lumberjack:0:0")
	t.check(b.work_speed("wood") > ws0 + 0.1, "talent Coup sec : coupe 15 % plus vite (%.2f -> %.2f)" % [ws0, b.work_speed("wood")])
	var jx: float = b.job_xp
	b.gain_xp("wood", 20.0)
	t.check(b.job_xp > jx, "l'XP de bûcheronnage fait aussi monter le métier de bûcheron")
	b.job2 = "builder"
	b.job2_xp = Data.xp_for_level(8)
	b.job_perks.append_array(["job:builder:0:0", "job:builder:0:1"])
	t.check(p.lock_reason(b, "job:builder:0:2").begins_with("Spécialité secondaire"), "second métier : rangs 1-2 seulement")
	b.job_perks.erase("job:builder:0:0")
	b.job_perks.erase("job:builder:0:1")
	b.job2 = ""
	b.job2_xp = 0.0

	# --- Capacités de classe : mage (boule de feu, lueur), guerrier (attire les loups), clerc (soins)
	var far := _far(g, 14)
	a.cls = "mage"
	a.main_kind = "class"
	a.occupation = "wait"
	_place(g, a, far)
	t.check(g.lit(far + Vector2i(1, 0)), "la lueur du mage éclaire autour de lui")
	var wolf: Beast = g._add_beast("wolf", g.world.nearest_free(far + Vector2i(3, 0)))
	wolf.guard_den = 999  # reste le jour
	t.check(wolf._target() != a, "les loups ne s'approchent pas d'un mage (lueur)")
	var whp: float = wolf.hp
	p._ability_cd[a.id] = 0.0
	g.speed = 1.0
	await t.wait_until(func(): return wolf.dead or wolf.hp < whp, 3.0)
	t.check(wolf.dead or wolf.hp <= whp - 20.0, "le mage lance une boule de feu (%d -> %d PV)" % [whp, wolf.hp])
	g.speed = 0.0
	if is_instance_valid(wolf) and not wolf.dead:
		g._remove_beast(wolf)
	a.cls = "commoner"
	var b_cls: String = b.cls
	b.cls = "commoner"
	_place(g, a, g.world.nearest_free(g.camp_center() + Vector2i(0, 2)))  # sa lueur fausserait le test
	_place(g, b, g.world.nearest_free(far + Vector2i(3, 0)))
	# Le chef un peu plus loin que l'autre (2 cases de plus) : le guerrier doit quand même être visé
	var db: int = absi(b.tile.x - far.x) + absi(b.tile.y - far.y)
	var hero_at := Vector2i(-1, -1)
	for dy in range(-8, 9):
		for dx in range(-8, 9):
			var q: Vector2i = far + Vector2i(dx, dy)
			if hero_at.x < 0 and absi(dx) + absi(dy) == db + 2 and g.world.walkable(q) and q != b.tile and not g.lit(q):
				hero_at = q
	_place(g, hero, hero_at if hero_at.x >= 0 else g.world.nearest_free(far + Vector2i(5, 0)))
	for x in g.villagers:
		if x != hero and x != b and absi(x.tile.x - far.x) + absi(x.tile.y - far.y) < 12:
			_place(g, x, g.world.nearest_free(g.camp_center() + Vector2i(0, 2)))
	var w2: Beast = g._add_beast("wolf", far)
	w2.guard_den = 999
	var tg: Villager = w2._target()
	t.check(tg == hero, "le guerrier attire les loups, même un peu plus loin (cible %s ; chef à %s, %s à %s, loup à %s, lumière %s)" % [tg.vname if tg else "aucune", hero.tile, b.vname, b.tile, w2.tile, g.lit(hero.tile)])
	g._remove_beast(w2)
	a.cls = "cleric"
	var camp: Vector2i = g.camp_center()
	_place(g, a, g.world.nearest_free(camp + Vector2i(1, 1)))
	_place(g, b, g.world.nearest_free(camp + Vector2i(2, 1)))
	_place(g, hero, g.world.nearest_free(camp + Vector2i(0, 2)))
	b.health = 50.0
	p._ability_cd[a.id] = 0.0
	g.speed = 1.0
	await t.wait(0.5)
	g.speed = 0.0
	t.check(b.health >= 55.0, "le clerc soigne un allié proche (%d PV)" % b.health)
	a.cls = a_spec[0]
	b.cls = b_cls

	# --- Savoir-faire : peaux, crocs, résine
	b.job = "gatherer"
	b.job_xp = 0.0
	b.skills["combat"] = 0.0
	var deer_at: Vector2i = g.world.nearest_free(far)
	var d1: Beast = g._add_beast("deer", deer_at)
	var hides := func() -> int: return b.inv.count("hide") + g.stock.get("hide", 0)
	var fangs := func() -> int: return b.inv.count("fang") + g.stock.get("fang", 0)
	var h0: int = hides.call()
	t.check(not p.knows(b, "skinning"), "sans savoir-faire, on ne sait pas dépecer")
	d1.dead = true
	d1.guard_den = 999
	g.beast_killed(d1, b)
	t.check(hides.call() == h0, "un cerf tué sans savoir dépecer : pas de peau")
	b.job = "hunter"
	b.job_xp = Data.xp_for_level(3)
	var d2: Beast = g._add_beast("deer", deer_at)
	d2.dead = true
	d2.guard_den = 999
	g.beast_killed(d2, b)
	t.check(p.knows(b, "skinning") and hides.call() == h0 + 1, "chasseur niveau 3 : le cerf donne sa peau")
	var f0: int = fangs.call()
	var w3: Beast = g._add_beast("wolf", deer_at)
	w3.dead = true
	w3.guard_den = 999
	g.beast_killed(w3, b)
	t.check(fangs.call() == f0, "chasseur niveau 3 : pas encore de crocs")
	b.job_xp = Data.xp_for_level(6)
	var w4: Beast = g._add_beast("wolf", deer_at)
	w4.dead = true
	w4.guard_den = 999
	g.beast_killed(w4, b)
	t.check(p.knows(b, "fangs") and fangs.call() == f0 + 1, "chasseur niveau 6 : les loups donnent des crocs")
	b.job = "lumberjack"
	b.job_xp = Data.xp_for_level(2)
	b.skills["wood"] = 0.0
	var resin := 0
	for i in 60:
		resin += int(p.on_harvest(b, "tree", 0).get("resin", 0))
	t.check(resin == 0, "bûcheron niveau 2 : pas de résine")
	b.job_xp = Data.xp_for_level(4)
	for i in 60:
		resin += int(p.on_harvest(b, "tree", 0).get("resin", 0))
	t.check(resin > 5, "bûcheron niveau 4 : les arbres donnent de la résine (%d fois sur 60)" % resin)
	var herb := 0
	b.job = "gatherer"
	b.job_xp = Data.xp_for_level(3)
	for i in 60:
		herb += int(p.on_harvest(b, "bush", 0).get("herb", 0))
	t.check(herb > 5, "cueilleur niveau 3 : les buissons donnent des herbes (%d fois sur 60)" % herb)

	# --- Fermier : entretient les champs
	g.clock.minutes = floor(g.clock.minutes / 1440.0) * 1440.0 + 1440.0 + 9.0 * 60.0  # en plein jour
	if not g.clock.winter():
		var fs := _spot(g, "field")
		var fb: Dictionary = g._add_building("field", fs, true) if fs.x >= 0 else {}
		a.job = "farmer"
		a.main_kind = "job"
		a.occupation = "farm"
		a.clear_orders()
		a.timer = 0.0
		for k in g.stock:
			g.stock[k] = min(g.stock[k], 40)  # de la place au grenier
		var food0: int = g.stock.get("food", 0)
		g.speed = 3.0
		await t.wait_until(func(): return fb.has("tended_at"), 25.0)
		g.speed = 0.0
		if not fb.has("tended_at"):
			var far_p: Vector2i = _far(g, 20)
			print("5a debug fermier : champ %s, camp ouvert %s, chemin vers le champ %d, autonome %s" % [fs, not g.world.path(g.world.nearest_free(g.spawn), far_p).is_empty(), g.world.path(a.tile, g.stand_near(fb, a.tile)).size() if not fb.is_empty() else -1, p.autonomous(a, false)])
			print("5a debug fermier : place %d, tâche %s, pensée %s, faim %d, énergie %d, nuit %s" % [g.space_for("food"), a.task.get("kind", ""), a.thought, a.hunger, a.energy, g.clock.is_night()])
		t.check(fb.has("tended_at") and g.stock.get("food", 0) > food0 and a.job_xp > 0.0, "le fermier entretient un champ (+nourriture, XP de fermier)")
		a.occupation = "free"

	# --- Druide : fait pousser des arbres
	b.job = "druid"
	b.occupation = "grow"
	b.clear_orders()
	b.timer = 0.0
	var tr0 := _trees_near(g, camp)
	if tr0 < 28:
		g.speed = 3.0
		await t.wait_until(func(): return _trees_near(g, camp) > tr0, 30.0)
		g.speed = 0.0
		t.check(_trees_near(g, camp) > tr0, "le druide plante des arbres près du camp (%d -> %d)" % [tr0, _trees_near(g, camp)])
	else:
		t.check(p.druid_growth(far + Vector2i(0, 0)), "le druide fait pousser la nature")
	b.occupation = "free"

	# --- Conseil
	p.appoint("captain", hero)
	p.appoint("steward", hero)
	t.check(p.leader("steward") == hero and p.leader("captain") == null, "un villageois n'occupe qu'un rôle au conseil")
	p.appoint("sage", a)
	t.check(p.research_bonus() >= 0.1, "le Savant accélère la recherche (+%d %%)" % int(100 * p.research_bonus()))
	p.research = {}
	g.stock["wood"] = max(g.stock.get("wood", 0), 150)
	g.stock["stone"] = max(g.stock.get("stone", 0), 150)
	g.stock["food"] = max(g.stock.get("food", 0), 60)
	var sites0: int = g.sites().size()
	for ty in ["campfire", "hut", "field", "stock", "mine"]:
		print("5a debug intendant %s : %s / %s / %s" % [ty, p.can_build(ty), g.can_afford(Data.BUILDINGS[ty]["cost"]), p._find_spot(ty)])
	p._council(true)
	t.check(not p.research.is_empty(), "le Savant lance seul une recherche (%s)" % SpecData.TECHS.get(p.research.get("id", ""), {}).get("name", "aucune"))
	var plan: Array = g.buildings.values().filter(func(x): return x.get("planner", "") == "steward" and not x["built"])
	t.check(not plan.is_empty() and g.sites().size() > sites0, "l'Intendant pose seul un plan (%s)" % (Data.BUILDINGS[plan[0]["type"]]["name"] if not plan.is_empty() else "aucun"))
	UiProgress.open_hall(g.ui)
	await t.wait(0.2)
	g.ui.modal_scroll.scroll_vertical = 10000
	await t.wait(0.2)
	await t.shot("5a_conseil")
	g.ui.close_window()

	# --- Sauvegarde du module
	var d = JSON.parse_string(JSON.stringify(p.to_data()))
	var p2 := Progress.new()
	p2.game = g
	p2.from_data(d)
	t.check(p2.tier == p.tier and p2.techs == p.techs and p2.leaders == p.leaders and p2.research.get("id", "") == p.research.get("id", ""), "sauvegarde : rang, technologies, recherche et conseil conservés")
	var hd = JSON.parse_string(JSON.stringify(hero.to_data()))
	t.check(Array(hd["class_perks"]).has("warrior:1:1") and hd["cls"] == "warrior", "sauvegarde : classe et talents du villageois conservés")

	# --- Fiche d'un inconnu : classe et métier
	if not others.is_empty() and is_instance_valid(others[0]):
		g.ui.open_npc(others[0])
		await t.wait(0.2)
		t.check(p.spec_summary(others[0]) != "Sans spécialité", "la fiche d'un inconnu montre sa spécialité (%s)" % p.spec_summary(others[0]))
		await t.shot("5a_inconnu")
		g.ui.close_window()

	# --- Remise en ordre pour la suite des tests
	for pl in plan:
		g.remove_building(pl)
	for r in SpecData.LEADER_ROLES:
		p.appoint(r, null)
	p.research = {}
	a.cls = a_spec[0]
	a.main_kind = a_spec[1]
	a.job = a_spec[2]
	b.cls = b_spec[0]
	b.main_kind = b_spec[1]
	b.job = b_spec[2]
	for x in g.villagers:
		x.occupation = "wait" if x.hero else "free"
		x.health = x.max_health()
		x.hunger = 100.0
		x.energy = 100.0
		x.clear_orders()
	_place(g, hero, g.world.nearest_free(camp + Vector2i(0, 2)))
	g.speed = 0.0
