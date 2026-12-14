extends RefCounted
## Tests de l'étape 5c : t = le pilote (t.g = Game, t.check(cond, texte), t.wait(s), t.wait_until(f, s), t.tap(p), t.look(p), t.shot(nom), t.on_screen(p)).
## Lune et créatures de la nuit, lieux anciens, étages, meubles, amélioration sur place, sauvegarde des données.


static func run(t, hero: Villager) -> void:
	var g = t.g
	g.speed = 0.0
	g.set_view(0)
	g.ui.close_window()
	var raid_day: int = g.next_raid_day
	g.next_raid_day = 99999  # pas de pillards pendant ces essais
	_rest(g)
	await _moon(t, g, hero)
	if not is_instance_valid(hero) or hero.dead:
		return
	await _sites(t, g, hero)
	await _floors(t, g, hero)
	_save(t, g)
	g.next_raid_day = max(raid_day, g.clock.day() + 2)
	g.speed = 0.0
	g.ui.close_window()


static func _rest(g) -> void:
	for x in g.villagers:
		x.health = x.max_health()
		x.hunger = 100.0
		x.energy = 100.0
		x.clear_orders()
		if x.sleeping:
			x._wake()


## Aller à un jour donné (toujours vers l'avant), à une heure donnée.
static func _goto(g, day: int, hour: float) -> void:
	g.clock.minutes = day * 1440.0 + hour * 60.0


static func _logged(g, part: String) -> bool:
	return g.log_lines.slice(-30).any(func(l): return part in l["m"])


# ================================================================ Lune et créatures

static func _moon(t, g, hero: Villager) -> void:
	var night: Night = g.night
	var m0: int = g.clock.moon()
	_goto(g, g.clock.day() + 1, 9.0)
	t.check(g.clock.moon() == (m0 + 1) % 8, "la lune change de phase chaque jour (%s → %s)" % [NightData.MOON_NAMES[m0], night.moon_name()])
	# Nouvelle lune : moins de loups
	var d: int = g.clock.day() + 1
	while d % 8 != 0:
		d += 1
	_goto(g, d, 9.0)
	var calm: int = g.max_wolves()
	_goto(g, d + 1, 9.0)
	t.check(g.clock.new_moon() == false and calm < g.max_wolves(), "nouvelle lune : moins de loups (%d contre %d)" % [calm, g.max_wolves()])

	# Pleine lune : annonce à 18 h, loups-garous à 22 h
	d = g.clock.day() + 1
	while d % 8 != 4 or d < 3:
		d += 1
	_goto(g, d, 17.9)
	_rest(g)
	g.speed = 3.0
	await t.wait_until(func(): return g.clock.hour() >= 18.05, 10.0)
	t.check(g.clock.full_moon() and _logged(g, "pleine lune se lève"), "la pleine lune est annoncée au journal à 18 h")
	await t.wait(0.3)
	t.check(g.ui.res_labels["moon_txt"].text == "Pleine lune" and g.ui.res_labels["moon"].texture != null, "la barre du haut montre la pleine lune")
	g.speed = 0.0
	_goto(g, d, 22.1)
	_rest(g)
	g.speed = 1.0
	await t.wait_until(func(): return g.beasts.any(func(b): return is_instance_valid(b) and b.kind == "werewolf"), 5.0)
	var ww: Beast = null
	for b in g.beasts:
		if is_instance_valid(b) and b.kind == "werewolf" and not b.dead:
			ww = b
	t.check(ww != null and g.clock.full_moon_night(), "nuit de pleine lune : un loup-garou apparaît")
	g.speed = 0.0
	if ww == null:
		ww = g._add_beast("werewolf", g.world.nearest_free(hero.tile + Vector2i(4, 0)))
	t.check(ww.stats()["hp"] == 110.0 and ww.stats()["bite"] == 18.0 and not ww.stats()["fears_light"], "le loup-garou : 110 PV, morsure 18, le feu ne l'arrête pas (cible %s)" % ww.prowl)
	var lit_cell: Vector2i = g.world.nearest_free(g.camp_center())
	t.check(ww._walkable(lit_cell) and g.lit(lit_cell), "le loup-garou entre dans la lumière du feu (contrairement au loup)")
	# Combat : il attaque, le chef armé le terrasse
	ww.tile = g.world.nearest_free(hero.tile + Vector2i(3, 0))
	ww.position = Villager.px(ww.tile)
	ww.path.clear()
	ww.prowl = Vector2i(-1, -1)
	ww.hp = 70.0  # déjà blessé par les gardes : le test reste court
	var fang0: int = t.total("fang")
	var gold0: int = t.total("gold")
	hero.health = hero.max_health()
	hero.order({"kind": "attack", "at": ww.tile, "beast": ww})
	g.speed = 1.0
	await t.wait(1.2)
	await t.look(hero.position)
	await t.shot("5c_pleine_lune")
	g.speed = 3.0
	await t.wait_until(func(): return ww.dead or not is_instance_valid(ww), 40.0)
	t.check(not is_instance_valid(ww) or ww.dead, "le loup-garou attaque et le chef armé le terrasse")
	t.check(t.total("fang") > fang0 and t.total("gold") > gold0, "butin du loup-garou : crocs et or (%d crocs, %d or)" % [t.total("fang") - fang0, t.total("gold") - gold0])
	g.speed = 0.0
	if not is_instance_valid(hero) or hero.dead:
		return

	# Le cercle de pierres ne s'éveille qu'une nuit de pleine lune
	var stones: Dictionary = {}
	for st in night.sites:
		if st["kind"] == "stones":
			stones = st
	if not stones.is_empty():
		var mana0: int = g.stock.get("mana", 0)
		hero.energy = 40.0
		night.use_site(stones, hero)
		t.check(g.stock.get("mana", 0) == mana0 + 3 and hero.energy == 100.0, "cercle de pierres à la pleine lune : +3 mana, énergie rendue")

	# Feu follet : aspire l'énergie, laisse un cristal de mana
	var wisp: Beast = night.spawn_far("wisp", 12, false, true)
	t.check(wisp != null and wisp.stats()["hp"] == 12.0 and wisp.stats()["drain"] == 10.0, "un feu follet apparaît près d'une forêt (12 PV, aspire 10 d'énergie)")
	if wisp == null:
		wisp = g._add_beast("wisp", g.world.nearest_free(hero.tile + Vector2i(2, 0)))
	wisp.tile = g.world.nearest_free(hero.tile + Vector2i(1, 0))
	wisp.position = Villager.px(wisp.tile)
	wisp.path.clear()
	hero.energy = 80.0
	for x in g.villagers:
		x.energy = 80.0
	var prey: Villager = wisp._target()
	var hp1: float = prey.health if prey else 0.0
	wisp.step(0.1)
	t.check(prey != null and prey.energy == 70.0 and prey.health == hp1, "le feu follet aspire l'énergie sans blesser (%s : énergie %d)" % [prey.vname if prey else "personne", prey.energy if prey else 0])
	var mana1: int = t.total("mana")
	wisp.hurt(50.0, hero)
	await t.wait(0.1)
	t.check(t.total("mana") == mana1 + 1, "le feu follet dissipé laisse un cristal de mana")

	# Troll des cavernes : au fond du sous-sol
	var troll: Beast = night.spawn_troll()
	if troll == null:
		troll = g._add_beast("troll", g.under.nearest_free(g.entrances()[0] + Vector2i(2, 0)), 1)
	t.check(troll != null and troll.z == 1 and troll.hp == 320.0 and troll.stats()["bite"] == 28.0, "le troll des cavernes garde le sous-sol (320 PV, morsure 28)")
	var gem0: int = t.total("gem")
	var g0: int = t.total("gold")
	troll.hurt(400.0, hero)
	await t.wait(0.1)
	t.check(t.total("gem") >= gem0 + 2 and t.total("gold") >= g0 + 4, "le troll vaincu laisse or et gemmes")

	# Au lever du jour, les créatures de la nuit repartent
	night.spawn_far("wisp", 12, false, true)
	_goto(g, d + 1, 9.0)
	g.speed = 1.0
	await t.wait(0.3)
	t.check(not g.beasts.any(func(b): return is_instance_valid(b) and not b.dead and b.z == 0 and (b.kind == "werewolf" or b.kind == "wisp")), "au jour, loups-garous et feux follets disparaissent")
	g.speed = 0.0


# ================================================================ Lieux anciens

static func _sites(t, g, hero: Villager) -> void:
	var night: Night = g.night
	_rest(g)
	var kinds := {}
	var ok := true
	for st in night.sites:
		var p := Vector2i(st["x"], st["y"])
		kinds[st["kind"]] = true
		ok = ok and not g.world.walkable(p) and absi(p.x - g.spawn.x) + absi(p.y - g.spawn.y) >= 15
	t.check(night.sites.size() >= 6 and kinds.size() == 3 and ok, "les lieux anciens sont placés loin du camp (%d : ruines, autels, cercle de pierres)" % night.sites.size())
	var shrine: Dictionary = {}
	var ruin: Dictionary = {}
	for st in night.sites:
		if st["kind"] == "shrine" and shrine.is_empty():
			shrine = st
		if st["kind"] == "ruin" and not st["looted"] and ruin.is_empty():
			ruin = st
	if shrine.is_empty() or ruin.is_empty():
		return
	var sp := Vector2i(shrine["x"], shrine["y"])
	# Découverte par le brouillard
	shrine["seen"] = false
	g.fog.reveal(sp, 3, false)
	g.speed = 1.0
	await t.wait(0.8)
	g.speed = 0.0
	t.check(shrine["seen"] and _logged(g, "a découvert : Autel oublié"), "l'autel est découvert quand le brouillard se lève")
	t.check(g.can_place("campfire", sp).contains("lieu ancien"), "on ne construit pas sur un lieu ancien")
	# Toucher le lieu : sa fenêtre
	g.select_only(hero)
	await t.look(Villager.px(sp))
	await t.tap(t.on_screen(Villager.px(sp) + Vector2(0, -4)))
	t.check(g.ui.current_window == "site", "toucher le lieu ouvre sa fenêtre (qui envoyer)")
	await t.wait(0.2)
	await t.shot("5c_site")
	g.ui.close_window()
	# Envoyer le chef prier : soin et bénédiction (XP ×1,5)
	var a0: float = hero.skills.get("food", 0.0)
	hero.gain_xp("food", 1.0)
	var plain: float = hero.skills["food"] - a0
	hero.tile = g.world.nearest_free(sp + Vector2i(2, 1))
	hero.position = Villager.px(hero.tile)
	hero.health = 40.0
	t.check(night.send_to_site(hero, shrine), "le chef part vers l'autel")
	g.speed = 2.0
	await t.wait_until(func(): return night.blessed(), 30.0)
	g.speed = 0.0
	t.check(night.blessed() and hero.health == hero.max_health(), "prier à l'autel soigne et bénit le village")
	var a1: float = hero.skills["food"]
	hero.gain_xp("food", 1.0)
	var blessed_xp: float = hero.skills["food"] - a1
	t.check(absf(blessed_xp - plain * 1.5) < 0.01 and g.night.xp_mult() == 1.5, "bénédiction : l'expérience vient 1,5 fois plus vite (%.2f contre %.2f)" % [blessed_xp, plain])
	t.check(night.use_site(shrine, hero).contains("recharge"), "l'autel se recharge ensuite (3 jours)")
	# Ruines : fouillées une fois
	var gold0: int = g.stock.get("gold", 0)
	night.use_site(ruin, hero)
	t.check(ruin["looted"] and g.stock.get("gold", 0) >= gold0 + 2, "fouiller des ruines rapporte de l'or (+%d)" % (g.stock.get("gold", 0) - gold0))
	t.check(night.use_site(ruin, hero).contains("déjà fouillées"), "des ruines ne se fouillent qu'une fois")
	g.ui.open_village()
	await t.wait(0.2)
	await t.shot("5c_village_lune")
	g.ui.close_window()
	hero.clear_orders()
	hero.tile = g.world.nearest_free(g.camp_center() + Vector2i(1, 2))
	hero.position = Villager.px(hero.tile)


# ================================================================ Étages, meubles, amélioration

static func _floors(t, g, hero: Villager) -> void:
	var night: Night = g.night
	_rest(g)
	_goto(g, g.clock.day() + 1, 8.5)
	# Un grand entrepôt de plus : de la place pour reprendre les meubles
	var store := _spot(g, "bigstock")
	if store.x >= 0:
		g._add_building("bigstock", store, true)
	g.stock["wood"] = max(g.stock.get("wood", 0), 70)
	g.stock["stone"] = max(g.stock.get("stone", 0), 60)
	var spot := _spot(g, "hut")
	t.check(spot.x >= 0, "on trouve où poser une cabane")
	if spot.x < 0:
		return
	var h: Dictionary = g._add_building("hut", spot, true)
	var houses0: int = g.houses()
	var beds0 := NightData.beds_of(h)
	var cap0: int = g.team_cap()
	# Toucher la cabane : sa fenêtre
	g.select_only(null)
	var center: Vector2 = Vector2((spot.x + 1) * Data.TILE, (spot.y + 1) * Data.TILE)
	await t.look(center)
	await t.tap(t.on_screen(center))
	t.check(g.ui.current_window == "building", "toucher une cabane terminée ouvre sa fenêtre (étages, meubles)")
	g.ui.close_window()
	# Ajouter un étage : un chantier, les villageois apportent les matériaux
	var cost := NightData.floor_cost(h)
	t.check(cost.get("wood", 0) == 15 and cost.get("stone", 0) == 9, "coût du 2e étage : 60 %% de la cabane + 4 pierres (%s)" % Data.bag_text(cost))
	var msg: String = night.start_floor(h)
	t.check(h.get("upgrading", false) and g.sites().has(h) and h["built"], "l'étage est lancé comme un chantier, la cabane reste habitable (%s)" % msg)
	t.check(not g.site_missing(h).is_empty(), "le chantier de l'étage attend ses matériaux")
	g.select_all()
	g.order_build(h)
	g.speed = 3.0
	await t.wait_until(func(): return NightData.floors(h) == 2, 90.0)
	g.speed = 0.0
	t.check(NightData.floors(h) == 2 and not h.get("upgrading", false), "les villageois livrent et construisent l'étage")
	t.check(g.houses() == houses0 + 1 and NightData.beds_of(h) == beds0 + 1 and g.team_cap() > cap0, "un étage = +1 maison et +1 lit (%d maisons, %d lits)" % [g.houses(), NightData.beds_of(h)])
	var spr: Sprite2D = g.bnodes[h["id"]]["sprite"]
	t.check(spr.texture.resource_path.ends_with("b-hut-f2.png"), "la cabane prend sa texture à deux étages")
	t.check(NightData.furniture_of(h).size() == 8, "deux étages : 8 emplacements de meubles")
	# Meubles : lit, coffre, cheminée
	var wood0: int = g.stock["wood"]
	var gen0: int = g.capacity()["general"]
	var beds1 := NightData.beds_of(h)
	t.check(night.place_furniture(h, 0, "bed").begins_with("Meuble installé") and NightData.beds_of(h) == beds1 + 1 and g.stock["wood"] == wood0 - 8, "poser un lit : un dormeur de plus (8 bois)")
	night.place_furniture(h, 1, "chest")
	t.check(g.capacity()["general"] == gen0 + 40, "un coffre : +40 places de stockage")
	night.place_furniture(h, 4, "fireplace")
	t.check(is_equal_approx(NightData.comfort_of(h), 0.15), "une cheminée : confort +15 %")
	t.check(night.place_furniture(h, 0, "chair").contains("occupé"), "on ne pose pas deux meubles au même endroit")
	# Par la fenêtre : toucher une case vide puis choisir une table
	g.ui.close_window()
	await t.look(center)
	await t.tap(t.on_screen(center))
	await t.wait(0.1)
	var cell: Button = g.ui.modal_body.find_child("slot2", true, false)
	t.check(cell != null, "la fenêtre montre la grille des meubles par étage")
	if cell:
		cell.pressed.emit()
		await t.wait(0.1)
		var pick: Button = g.ui.modal_body.find_child("pick_table", true, false)
		t.check(pick != null and not pick.disabled, "toucher une case vide propose les meubles")
		if pick:
			pick.pressed.emit()
			await t.wait(0.1)
	t.check(NightData.furniture_of(h)[2] == "table" and is_equal_approx(NightData.comfort_of(h), 0.25), "une table posée depuis la fenêtre : confort +25 %")
	await t.shot("5c_batiment")
	g.ui.close_window()
	# Le confort repose plus vite
	var v: Villager = hero
	v.energy = 40.0
	v.sleeping = true
	h["sleepers"].append(v.id)
	var e0: float = v.energy
	night._comfort(60.0)
	t.check(v.energy > e0 + 3.0, "dormir dans une maison confortable repose plus vite (+%.1f d'énergie en plus par heure)" % (v.energy - e0))
	v._wake()
	# Retirer un meuble rend les matériaux
	var wood1: int = g.stock["wood"]
	night.remove_furniture(h, 0)
	t.check(NightData.furniture_of(h)[0] == "" and g.stock["wood"] == wood1 + 8, "retirer le lit rend ses 8 bois")

	# Amélioration sur place : cabane → maison en pierre (étages et meubles gardés)
	var up := NightData.upgrade_info(h)
	t.check(up.get("target", "") == "stonehouse" and up["credit"].get("wood", 0) == 20 and up["cost"].get("stone", 0) == 22, "amélioration de la cabane : le bois et la pierre déjà là comptent (reste %s)" % Data.bag_text(up.get("cost", {})))
	g.stock["stone"] = maxi(g.stock.get("stone", 0), 40)
	var wood2: int = g.stock["wood"]
	msg = night.upgrade(h, true)
	t.check(h["type"] == "stonehouse" and not h["built"] and g.sites().has(h) and g.stock["wood"] == wood2 + 4, "amélioration lancée sur place : %s" % msg)
	g.select_all()
	g.order_build(h)
	g.speed = 3.0
	await t.wait_until(func(): return h["built"], 90.0)
	g.speed = 0.0
	t.check(h["built"] and not h.has("upgrade_from") and NightData.floors(h) == 2 and NightData.furniture_of(h)[2] == "table", "maison en pierre terminée, avec ses 2 étages et ses meubles")
	t.check(g.bnodes[h["id"]]["sprite"].texture.resource_path.ends_with("b-stonehouse-f2.png") and g.houses() >= houses0 + 3, "texture de maison en pierre à 2 étages, compte pour 4 maisons")
	g.ui.close_window()
	g.select_only(hero)


static func _spot(g, type: String) -> Vector2i:
	var home: Vector2i = g.world.nearest_free(g.camp_center())
	for r in range(3, 14):
		for dy in range(-r, r + 1):
			for dx in [-r, r]:
				var c: Vector2i = g.camp_center() + Vector2i(dx, dy)
				if g.can_place(type, c) == "" and not g.world.path(home, g.world.nearest_free(c + Vector2i(0, Data.BUILDINGS[type]["h"]))).is_empty():
					return c
	return Vector2i(-1, -1)


# ================================================================ Sauvegarde

static func _save(t, g) -> void:
	var night: Night = g.night
	var d = JSON.parse_string(JSON.stringify(night.to_data()))
	var n2 := Night.new()
	n2.game = g
	n2.from_data(d)
	var same: bool = n2.sites.size() == night.sites.size()
	for i in min(n2.sites.size(), night.sites.size()):
		var a: Dictionary = n2.sites[i]
		var b: Dictionary = night.sites[i]
		same = same and a["x"] == b["x"] and a["y"] == b["y"] and a["kind"] == b["kind"] and a["looted"] == b["looted"] and a["seen"] == b["seen"] and a["last_use"] == b["last_use"]
	t.check(same and is_equal_approx(n2.bless_until, night.bless_until) and n2.werewolf_night == night.werewolf_night, "sauvegarde : lieux (fouillés, découverts), bénédiction et lune conservés")
	var house: Dictionary = {}
	for b in g.buildings.values():
		if NightData.floors(b) > 1 and NightData.count_furniture(b, "table") > 0:
			house = b
	if house.is_empty():
		return
	var back: Dictionary = g._norm_building(JSON.parse_string(JSON.stringify(house)))
	t.check(NightData.floors(back) == NightData.floors(house) and back["furniture"] == house["furniture"] and NightData.beds_of(back) == NightData.beds_of(house) and NightData.building_tex(back) == NightData.building_tex(house),
		"sauvegarde : étages et meubles conservés (%d étages, %d lits)" % [NightData.floors(back), NightData.beds_of(back)])
