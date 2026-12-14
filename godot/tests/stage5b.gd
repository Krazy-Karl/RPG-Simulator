extends RefCounted
## Tests de l'étape 5b : t = le pilote (t.g = Game, t.check(cond, texte), t.wait(s), t.wait_until(f, s), t.tap(p), t.look(p), t.shot(nom), t.on_screen(p)).


## Case libre pour un bâtiment (sans passer par les conditions des modules) : sol plat, rien autour, atteignable depuis le camp.
static func _spot(g, type: String) -> Vector2i:
	var bp: Dictionary = Data.BUILDINGS[type]
	var c0: Vector2i = g.camp_center()
	# 1er passage : terrain déjà libre ; 2e passage : on dégage arbres et rochers et on éclaire le brouillard.
	for lenient in [false, true]:
		for r in range(3, 30):
			for dy in range(-r, r + 1):
				for dx in range(-r, r + 1):
					if maxi(absi(dx), absi(dy)) != r:
						continue
					var at := c0 + Vector2i(dx, dy)
					if _free(g, at, bp["w"], bp["h"], lenient) and not g.world.path_next_to(c0, at).is_empty():
						if lenient:
							for yy in bp["h"]:
								for xx in bp["w"]:
									var q := at + Vector2i(xx, yy)
									g.fog.reveal(q, 0)
									if g.world.objects.has(q):
										g.remove_object(q, 0)
						return at
	return Vector2i(-1, -1)


static func _free(g, at: Vector2i, w: int, h: int, lenient := false) -> bool:
	var w0: World = g.world
	var h0 := w0.height_at(at)
	for dy in range(-1, h + 1):
		for dx in range(-1, w + 1):
			var c := at + Vector2i(dx, dy)
			var inner := dx >= 0 and dy >= 0 and dx < w and dy < h
			if not w0.inside(c) or w0.buildings.has(c) or w0.is_cave(c) or w0.is_ramp(c) or not g.night.site_at(c).is_empty():
				return false
			if not inner:
				continue  # autour : un arbre peut rester, pas un bâtiment
			if not lenient and (not g.fog.is_explored(c) or w0.objects.has(c)):
				return false
			if w0.height_at(c) != h0:
				return false
			var t := w0.at(c.x, c.y)
			if t != World.T.GRASS and t != World.T.SAND:
				return false
			for v in g.villagers:
				if v.z == 0 and v.tile == c:
					return false
	return true


static func _place(t, type: String) -> Dictionary:
	var at := _spot(t.g, type)
	t.check(at.x >= 0, "place libre pour : %s" % Data.BUILDINGS[type]["name"])
	if at.x < 0:
		return {}
	return t.g._add_building(type, at, true)


static func _worker(g, name: String, occ: String, job: String, cls := "commoner") -> Villager:
	var v: Villager = g._add_villager({"name": name, "occupation": occ, "skin": Data.SKINS[(name.length()) % Data.SKINS.size()]}, g.world.nearest_free(g.camp_center() + Vector2i(1, 1)))
	v.job = job
	v.cls = cls
	v.hunger = 100.0
	v.energy = 100.0
	v.health = v.max_health()
	return v


## Journée de travail : de jour (sinon le lendemain à 9 h), tout le monde reposé et nourri.
static func _day(g) -> void:
	if g.clock.is_night() or g.clock.hour() > 15.0 or g.clock.hour() < 8.0:
		g.clock.minutes = floor(g.clock.minutes / 1440.0) * 1440.0 + 1440.0 + 9.0 * 60.0
	for x in g.villagers:
		x.hunger = 100.0
		x.energy = 100.0
		if x.sleeping:
			x._wake()


## Bouton de la fenêtre ouverte dont le texte commence par « text » (le premier trouvé).
static func _find_button(node: Node, text: String) -> Button:
	for ch in node.get_children():
		if ch is Button and ch.text.begins_with(text) and ch.is_visible_in_tree():
			return ch
		var b := _find_button(ch, text)
		if b:
			return b
	return null


static func run(t, _hero: Villager) -> void:
	var g = t.g
	var c: Craft = g.crafting
	g.speed = 0.0
	g.clock.minutes = floor(g.clock.minutes / 1440.0) * 1440.0 + 1440.0 + 9.0 * 60.0  # le lendemain, 9 h
	var before_occ := {}
	for x in g.villagers:
		before_occ[x] = x.occupation
		x.occupation = "wait"
		x.clear_orders()
		x.hunger = 100.0
		x.energy = 100.0
		x.health = x.max_health()
		x.sleeping = false
	for it in ["iron", "gold", "wood", "stone", "mana", "gem", "resin", "fang", "herb", "hide", "food"]:
		g.stock[it] = 0
	g.stock["potion"] = 0
	g.stock["meal"] = 0
	g.stock["plank"] = 0
	g.stock["block"] = 0

	# --- Commande d'un outil : il faut une forge, puis un forgeron le fabrique
	var no_forge: bool = c.workshop("forge").is_empty()
	if no_forge:
		t.check(c.order("tongs").begins_with("Il faut une Forge"), "sans forge, on ne peut rien commander")
	var forge := _place(t, "forge")
	for ty in ["kitchen", "arcane", "sawmill", "quarry", "herbalist"]:
		_place(t, ty)
	t.check(not c.has_tool("tongs"), "pas encore de pince de forge au village")
	t.check(c.order("tongs").begins_with("Commande"), "commande d'une pince de forge à la forge")
	t.check(c.queue.size() == 1 and c.queue[0] == "tongs", "la commande attend dans la file")
	g.stock["iron"] = 60
	g.stock["wood"] = 20
	g.stock["gold"] = 6
	var smith := _worker(g, "Ferrand", "smith", "smith")
	var seen := {}
	g.speed = 3.0
	var ok: bool = await t.wait_until(func():
		if smith.task.get("kind", "") == "forge" and smith.path.is_empty() and not forge.is_empty():
			seen["at_forge"] = max(absi(smith.tile.x - forge["x"] - 1), absi(smith.tile.y - forge["y"] - 1)) <= 2
		return c.has_tool("tongs"), 40.0)
	if not ok:
		print("debug forge : pensée « %s », tâche %s, case %s, heure %.1f, énergie %d, faim %d" % [smith.thought, smith.task, smith.tile, g.clock.hour(), smith.energy, smith.hunger])
	t.check(ok and c.queue.is_empty(), "le forgeron fabrique la pince de forge (has_tool vrai, file vide)")
	t.check(seen.get("at_forge", false), "il travaille à côté de la forge")
	t.check(g.stock["iron"] <= 57, "la pince a coûté du fer (%d restant)" % g.stock["iron"])
	smith._mods_at = -1.0
	t.check(g.mods_of(smith).get("smith", 0.0) >= 0.1, "l'outil de son métier donne +10 %% au forgeron (%.2f)" % g.mods_of(smith).get("smith", 0.0))

	_day(g)
	# --- Arme en fer : technologie Forge, puis forgée et donnée par affinité
	g.speed = 0.0
	var warrior := _worker(g, "Gauvain", "guard", "lumberjack", "warrior")
	if not g.progress.has_tech("forge"):
		c.ignore_tech = false
		t.check(c.order("greatsword").begins_with("Technologie"), "sans la technologie Forge, pas d'arme en fer")
	c.ignore_tech = true
	t.check(c.order("greatsword").begins_with("Commande") and c.order("mail").begins_with("Commande"), "commande d'un espadon et d'une cotte de mailles")
	t.check(c.weapon_score(smith, "greatsword") < -500.0, "l'espadon est réservé aux guerriers")
	g.speed = 3.0
	ok = await t.wait_until(func(): return warrior.weapon == "greatsword" and warrior.armor == "mail", 60.0)
	t.check(ok, "l'espadon et la cotte vont au guerrier (arme %s, armure %s)" % [warrior.weapon, warrior.armor])
	t.check(CraftData.affinity(warrior.cls, warrior.job, "greatsword") and c.mods(warrior).get("dmg", 0.0) >= 0.15, "affinité guerrier-espadon : +15 %% de dégâts (%.2f)" % c.mods(warrior).get("dmg", 0.0))

	# --- Bijoux : l'amulette au combattant, l'anneau donne des PV
	g.speed = 0.0
	g.stock["fang"] = 3
	g.stock["resin"] = 1
	var dmg0: float = warrior.damage_mult()
	t.check(g.craft("fangamulet"), "fabrication d'une amulette de crocs")
	warrior._mods_at = -1.0
	t.check(warrior.trinket == "fangamulet" and warrior.damage_mult() > dmg0 + 0.1, "le guerrier la porte : dégâts ×%.2f → ×%.2f" % [dmg0, warrior.damage_mult()])
	var hp0 := {}
	for x in g.villagers:
		x._mods_at = -1.0
		hp0[x] = x.max_health()
	g.stock["gem"] = 1
	t.check(g.craft("gemring"), "fabrication d'un anneau de gemme")
	var ring: Array = g.villagers.filter(func(x): return x.trinket == "gemring")
	t.check(ring.size() == 1, "l'anneau est donné à quelqu'un sans bijou")
	if ring.size() == 1:
		var r: Villager = ring[0]
		r._mods_at = -1.0
		t.check(absf(r.max_health() - hp0[r] * 1.2) < 1.0 or r.max_health() > hp0[r] + 15.0, "anneau de gemme : PV max %d → %d" % [hp0[r], r.max_health()])

	# --- Enchantement par un mage à la Tour arcanique
	var mage := _worker(g, "Ysolde", "free", "scholar", "mage")
	g.stock["mana"] = 10
	g.stock["resin"] = 2
	g.stock["wood"] = 20
	var made: bool = g.craft("magestaff")
	# Il peut y avoir plusieurs mages au village : le bâton va à l'un d'eux.
	var holders: Array = g.villagers.filter(func(x): return x.weapon == "magestaff")
	t.check(made and holders.size() >= 1 and holders.all(func(x): return x.cls == "mage"), "bâton de mage fabriqué (Tour arcanique) et donné à un mage")
	var staff_mage: Villager = holders[0] if holders.size() >= 1 else mage
	t.check(absf(c.night_bonus(staff_mage) - 1.5) < 0.01, "arme magique : ×1,5 contre les créatures de la nuit")
	var msg := c.request_enchant(warrior, "light")
	t.check(c.pending_enchant(warrior) == "light", "enchantement lumière demandé : %s" % msg)
	c.request_enchant(warrior, "ward")
	g.speed = 3.0
	ok = await t.wait_until(func(): return warrior.enchant == "light" and warrior.ward, 40.0)
	t.check(ok, "le mage enchante l'arme (lumière) et l'armure (garde runique) du guerrier")
	t.check(c.night_bonus(warrior) > 1.8, "lumière : ×2 contre les créatures de la nuit (%.2f)" % c.night_bonus(warrior))
	t.check(c.mods(warrior).get("armor", 0.0) >= 0.15, "garde runique : dégâts reçus −15 %")
	warrior.enchant = "flame"
	t.check(c.mods(warrior).get("dmg", 0.0) >= 0.15 + 0.15 + 0.3 - 0.01, "flamme : +30 % de dégâts")
	warrior.enchant = "light"

	_day(g)
	# --- Potion bue quand on est blessé, et préparée à l'herboristerie
	for x in g.villagers:
		x.health = x.max_health()  # seul le blessé du test boit
	g.stock["potion"] = 2
	var hurt: Villager = smith
	hurt.health = hurt.max_health() * 0.2
	ok = await t.wait_until(func(): return hurt.health >= hurt.max_health() * 0.6, 5.0)
	t.check(ok and g.stock["potion"] == 1, "un blessé boit une potion de soin (santé %d, %d potion restante)" % [hurt.health, g.stock["potion"]])
	for x in g.villagers:
		x.health = x.max_health()
	g.stock["herb"] = 4
	var gath := _worker(g, "Églantine", "food", "gatherer")
	ok = await t.wait_until(func(): return g.stock["potion"] >= 2, 40.0)
	if not ok:
		print("debug herboristerie : herbes %d, potions %d, pensée « %s », tâche %s" % [g.stock["herb"], g.stock["potion"], gath.thought, gath.task])
	t.check(ok and g.stock["herb"] <= 2, "à l'herboristerie, 2 herbes donnent une potion (%d potions)" % g.stock["potion"])
	gath.occupation = "wait"

	_day(g)
	# --- Repas cuisiné puis mangé
	g.stock["food"] = 12
	var cook := _worker(g, "Mirabelle", "cook", "cook")
	ok = await t.wait_until(func(): return g.stock.get("meal", 0) >= 2, 40.0)
	t.check(ok, "le cuisinier prépare des repas à la cuisine (%d repas, %d nourriture)" % [g.stock.get("meal", 0), g.stock.get("food", 0)])
	cook.occupation = "wait"
	cook.clear_orders()
	g.speed = 0.0
	await t.wait(0.3)
	var meals: int = g.stock.get("meal", 0)
	var eater: Villager = gath
	eater.inv.remove("food", 999)  # rien dans le sac : il mange au stock
	eater.inv.remove("meal", 999)
	eater.hunger = 10.0
	eater.clear_orders()
	eater.timer = 0.0
	g.speed = 3.0
	ok = await t.wait_until(func(): return eater.hunger >= 50.0, 20.0)
	t.check(ok and g.stock.get("meal", 0) < meals, "un affamé mange d'abord un repas (faim %d, repas %d → %d)" % [eater.hunger, meals, g.stock.get("meal", 0)])

	_day(g)
	# --- Planches à la scierie, pierre taillée à la taillerie
	g.stock["wood"] = 36
	g.stock["stone"] = 36
	var lumber := _worker(g, "Sylvain", "wood", "lumberjack")
	var miner := _worker(g, "Pierrick", "stone", "miner")
	ok = await t.wait_until(func(): return g.stock.get("plank", 0) >= 1 and g.stock.get("block", 0) >= 1, 40.0)
	t.check(ok, "3 bois → 1 planche (%d) et 3 pierres → 1 pierre taillée (%d)" % [g.stock.get("plank", 0), g.stock.get("block", 0)])
	lumber.occupation = "wait"
	miner.occupation = "wait"

	_day(g)
	# --- Réparation par le forgeron
	g.stock["iron"] = 20
	g.stock["gold"] = 3
	g.stock["wood"] = 10
	warrior.weapon_wear = 30.0
	warrior.armor_wear = 40.0
	var mend := CraftData.mend_cost("greatsword")
	t.check(mend.get("iron", 0) == 2 and mend.get("gold", 0) == 1, "réparer coûte le quart de la pièce (%s)" % Data.bag_text(mend))
	ok = await t.wait_until(func(): return warrior.weapon_wear >= 99.0 and warrior.armor_wear >= 99.0, 40.0)
	t.check(ok, "le forgeron répare l'arme et l'armure usées du guerrier")
	t.check(g.stock["iron"] < 20, "la réparation a coûté du fer")

	# --- Ranger une pièce garde son usure et son enchantement
	g.speed = 0.0
	warrior.weapon_wear = 70.0
	g.equip(warrior, "weapon", "")
	t.check(warrior.weapon == "" and warrior.enchant == "" and c.spare.has("greatsword"), "rangée, l'arme garde son état en réserve")
	g.equip(warrior, "weapon", "greatsword")
	t.check(warrior.weapon == "greatsword" and warrior.enchant == "light" and absf(warrior.weapon_wear - 70.0) < 0.1, "reprise, elle a toujours son usure et son enchantement")

	# --- Interface : Village, Forge (toucher « Commander » puis « Retirer »), fiche, équipement
	g.ui.open_village()
	await t.wait(0.3)
	await t.shot("5b_village")
	UiCraft.open_forge(g.ui)
	await t.wait(0.3)
	await t.shot("5b_forge")
	var q0 := c.queue.size()
	var bt := _find_button(g.ui.modal_body, "Commander")
	t.check(bt != null, "la fenêtre Forge propose de commander")
	if bt:
		await t.tap(bt.get_global_rect().get_center())
		await t.wait(0.3)
		t.check(c.queue.size() == q0 + 1, "toucher « Commander » ajoute une commande (%d)" % c.queue.size())
		var rb := _find_button(g.ui.modal_body, "Retirer")
		if rb:
			await t.tap(rb.get_global_rect().get_center())
			await t.wait(0.3)
		t.check(c.queue.size() == q0, "toucher « Retirer » l'enlève de la file")
	g.ui.open_sheet(warrior)
	await t.wait(0.3)
	await t.shot("5b_fiche")
	g.ui.open_gear()
	await t.wait(0.3)
	await t.shot("5b_equipement")
	g.ui.close_window()

	# --- Sauvegarde et chargement des données du module
	c.queue.append("axe")
	var d = JSON.parse_string(JSON.stringify(c.to_data()))
	var c2 := Craft.new()
	c2.game = g
	c2.from_data(d)
	t.check(c2.has_tool("tongs") and c2.queue == ["axe"] and c2.tools.get("tongs", 0) == c.tools.get("tongs", 0), "sauvegarde : outils et file de la forge conservés")
	c.queue.clear()
	var vd = JSON.parse_string(JSON.stringify(warrior.to_data()))
	var w2 := Villager.new()
	w2.from_data(vd)
	t.check(w2.trinket == "fangamulet" and w2.enchant == "light" and w2.ward and w2.weapon == "greatsword", "sauvegarde : bijou, enchantement et garde runique conservés")
	w2.free()

	# On rend la main : occupations d'avant, pas de potion d'avance pour la suite
	for x in before_occ:
		if is_instance_valid(x) and not x.dead:
			x.occupation = before_occ[x]
	for x in [smith, warrior, mage, gath, cook, lumber, miner]:
		if is_instance_valid(x) and not x.dead:
			x.occupation = "wait"
			x.clear_orders()
	g.stock["potion"] = 0
	c.ignore_tech = false
	g.speed = 0.0
