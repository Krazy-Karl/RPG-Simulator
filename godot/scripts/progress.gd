class_name Progress
extends RefCounted
## Étape 5a — rangs du village, hôtel de ville, recherches, conseil, métiers (job, job2), classes et capacités, arbres de talents, savoir-faire et sous-produits.
## Module branché sur Game : chaque méthode ci-dessous est appelée par le jeu (ne pas renommer).
## Données : SpecData (spec_data.gd). Interface : UiProgress (ui_progress.gd).


var game: Node

var tier := 0  # rang du village (0 Campement, 1 Village, 2 Bourg, 3 Ville)
var techs: Array = []  # technologies connues
var research := {}  # recherche en cours : {id, left (minutes de jeu)}
var leaders := {}  # conseil : rôle -> id du villageois

# État non sauvegardé : recharges des capacités (par villageois)
var _ability_cd := {}
var _grow_cd := {}


# ================================================================ Partie

## Nouvelle partie (après la création du monde, du camp et des villageois).
func new_game(opts: Dictionary) -> void:
	tier = 0
	techs = []
	research = {}
	leaders = {}
	for v in game.villagers:
		if v.hero:
			v.cls = String(opts.get("hero_class", "warrior"))
			if not SpecData.CLASSES.has(v.cls) or v.cls == "commoner":
				v.cls = "warrior"
			v.main_kind = "class"
			v.job = String(opts.get("hero_job", ""))
			v.job2 = ""
		else:
			roll_spec(v)
			# En test automatique, pas de mage au départ : sa lueur et ses boules de feu fausseraient les tests des étapes 1 à 4.
			while game.test_mode and v.cls == "mage":
				roll_spec(v)
		v.health = v.max_health()
	# Les habitants déjà créés (villes du départ) reçoivent aussi une spécialité
	for n in game.npcs:
		if not n.raider and n.job == "" and n.cls == "commoner":
			roll_spec(n)
			n.health = n.max_health()


## Chaque image : dt = secondes de jeu (vitesse comprise), game_min = minutes de jeu écoulées.
func update(dt: float, game_min: float) -> void:
	if not research.is_empty():
		research["left"] = float(research["left"]) - game_min * (1.0 + research_bonus())
		if float(research["left"]) <= 0.0:
			var id: String = research["id"]
			if not techs.has(id):
				techs.append(id)
			research = {}
			game.log_msg("Recherche terminée : %s." % SpecData.TECHS[id]["name"], "levelup")
			game.toast("Recherche terminée : %s" % SpecData.TECHS[id]["name"])
	_abilities(dt, game_min)


## Une fois par heure de jeu.
func hourly() -> void:
	# Agriculture : les champs donnent 1 nourriture de plus
	if has_tech("agriculture") and not game.clock.winter():
		for b in game.buildings.values():
			if b["built"] and game.own(b) and b["type"] == "field" and game.space_for("food") > 0:
				game.stock["food"] = game.stock.get("food", 0) + 1
	_council()


func to_data() -> Dictionary:
	return {"tier": tier, "techs": techs, "research": research, "leaders": leaders}


func from_data(d: Dictionary) -> void:
	tier = int(d.get("tier", 0))
	techs = Array(d.get("techs", [])).map(func(x): return String(x))
	var r: Dictionary = d.get("research", {})
	research = {} if r.is_empty() else {"id": String(r["id"]), "left": float(r["left"])}
	leaders = {}
	var l: Dictionary = d.get("leaders", {})
	for k in l:
		leaders[String(k)] = int(l[k])


# ================================================================ Spécialités

## Spécialités d'un PNJ : la plupart sont des civils (un métier) ; quelques artisans savent aussi se battre ;
## une minorité sont des combattants de métier. ≈ 55 % civils · 20 % métier + classe secondaire · 25 % combattants.
func roll_spec(v: Villager) -> void:
	var r := randf()
	v.job2 = ""
	if r < 0.25:
		v.main_kind = "class"
		v.cls = SpecData.CLASS_LIST[randi() % SpecData.CLASS_LIST.size()]
		v.job = ""
		if randf() < 0.5:
			var linked := SpecData.JOB_LIST.filter(func(j): return SpecData.JOBS[j]["affinity"].has(v.cls))
			v.job = linked[randi() % linked.size()] if not linked.is_empty() and randf() < 0.6 else SpecData.JOB_LIST[randi() % SpecData.JOB_LIST.size()]
	else:
		v.main_kind = "job"
		v.job = SpecData.JOB_LIST[randi() % SpecData.JOB_LIST.size()]
		v.cls = "commoner"
		if r < 0.45:
			var aff: Array = SpecData.JOBS[v.job]["affinity"]
			v.cls = aff[randi() % aff.size()] if randf() < 0.6 else SpecData.CLASS_LIST[randi() % SpecData.CLASS_LIST.size()]
		elif randf() < 0.45:
			# Civil à deux métiers, souvent complémentaires (fermier-cuisinier, mineur-forgeron…)
			var pairs := []
			for p in SpecData.JOB_PAIRS:
				if p[0] == v.job:
					pairs.append(p[1])
				elif p[1] == v.job:
					pairs.append(p[0])
			var others := SpecData.JOB_LIST.filter(func(j): return j != v.job)
			v.job2 = pairs[randi() % pairs.size()] if not pairs.is_empty() and randf() < 0.6 else others[randi() % others.size()]


## Occupation d'une recrue selon sa spécialité (si l'occupation existe dans le jeu).
func default_occupation(v: Villager) -> String:
	if v.main_kind == "job" and v.job != "":
		var occ: String = SpecData.JOBS[v.job]["occupation"]
		return occ if Data.OCCUPATIONS.has(occ) else "free"
	if v.cls == "warrior" or v.cls == "ranger":
		return "guard"
	return "free"


func has_class(v: Villager) -> bool:
	return v.cls != "" and v.cls != "commoner"


func is_sub(v: Villager, kind: String) -> bool:
	return v.main_kind != kind


func affinity(v: Villager) -> bool:
	return (has_class(v) and v.job != "" and SpecData.JOBS[v.job]["affinity"].has(v.cls)) or SpecData.job_pair(v.job, v.job2)


func rate(v: Villager, kind: String) -> float:
	if not is_sub(v, kind):
		return SpecData.PROGRESSION["main"]
	return SpecData.PROGRESSION["sub_affinity"] if affinity(v) else SpecData.PROGRESSION["sub"]


func class_level(v: Villager) -> int:
	return v.level("combat")


## Niveau d'un villageois dans un métier (-1 s'il ne l'a pas).
func job_level(v: Villager, job: String) -> int:
	if job == "":
		return -1
	if v.job == job:
		return Data.level_of(v.job_xp)
	if v.job2 == job:
		return Data.level_of(v.job2_xp)
	return -1


## Donne de l'expérience dans un métier (s'il est le métier principal ou le second du villageois).
func gain_job_xp(v: Villager, job: String, amount: float, rank := 1) -> void:
	if not v.recruited or job == "" or (v.job != job and v.job2 != job):
		return
	var before := job_level(v, job)
	var mult: float = game.night.xp_mult() if game.night.has_method("xp_mult") else 1.0
	if v.job == job:
		v.job_xp += amount * rate(v, "job") * Data.xp_factor(before, rank) * _mentor(v, "job") * mult
	else:
		v.job2_xp += amount * (SpecData.PROGRESSION["sub_affinity"] if affinity(v) else SpecData.PROGRESSION["sub"]) * Data.xp_factor(before, rank) * mult
	var after := job_level(v, job)
	if after > before:
		game.log_msg("%s : %s niveau %d." % [v.vname, SpecData.JOBS[job]["name"], after], "levelup")


## Appelé par Villager.gain_xp : l'XP de compétence fait aussi monter le métier lié ; renvoie l'XP corrigée
## (spécialité secondaire pour le combat, apprentissage auprès d'un plus expérimenté).
func skill_xp(v: Villager, skill: String, amount: float, rank := 1) -> float:
	if not v.recruited:
		return amount
	if v.job != "" and SpecData.JOB_SKILL.get(v.job, "") == skill:
		gain_job_xp(v, v.job, amount, rank)
	if v.job2 != "" and SpecData.JOB_SKILL.get(v.job2, "") == skill:
		gain_job_xp(v, v.job2, amount, rank)
	if skill == "combat" and has_class(v):
		amount *= rate(v, "class")
	return amount * _mentor(v, skill)


## Apprentissage : +25 % d'XP si un villageois plus expérimenté (2 niveaux de plus) pratique la même chose à moins de 6 cases.
func _mentor(v: Villager, what: String) -> float:
	var mine: int = job_level(v, v.job) if what == "job" else v.level(what)
	for o in game.villagers:
		if o == v or o.dead or o.z != v.z or absi(o.tile.x - v.tile.x) + absi(o.tile.y - v.tile.y) > 6:
			continue
		if what == "job":
			if v.job != "" and o.job == v.job and job_level(o, o.job) >= mine + 2:
				return 1.25
		elif o.level(what) >= mine + 2:
			return 1.25
	return 1.0


## Libellé d'une spécialité : « Guerrier niv. 3 », « Bûcheron niv. 1 »… ("" si aucune).
func spec_label(v: Villager, kind: String) -> String:
	match kind:
		"class":
			return "%s niv. %d" % [SpecData.CLASSES[v.cls]["name"], class_level(v)] if has_class(v) else ""
		"job":
			return "%s niv. %d" % [SpecData.JOBS[v.job]["name"], job_level(v, v.job)] if v.job != "" else ""
		"job2":
			return "%s niv. %d" % [SpecData.JOBS[v.job2]["name"], job_level(v, v.job2)] if v.job2 != "" else ""
	return ""


## Résumé : principale, puis secondaire(s).
func spec_summary(v: Villager) -> String:
	var parts := []
	var main := spec_label(v, v.main_kind)
	if main != "":
		parts.append(main)
	for k in ["class", "job", "job2"]:
		if k != v.main_kind:
			var l := spec_label(v, k)
			if l != "":
				parts.append(l)
	return " · ".join(parts) if not parts.is_empty() else "Sans spécialité"


# ================================================================ Talents

## Spécialité d'un talent : "class", "job" ou "job2".
func kind_of(v: Villager, nid: String) -> String:
	if not nid.begins_with("job:"):
		return "class"
	return "job2" if v.job2 != "" and nid.begins_with("job:%s:" % v.job2) else "job"


## Points de l'arbre d'une spécialité : principale 1 par niveau (+1 au départ), secondaire 1 tous les 2 niveaux.
func spec_points(v: Villager, kind: String) -> int:
	if kind == "job2":
		if v.job2 == "":
			return 0
		var spent2 := 0
		for nid in v.job_perks:
			if String(nid).begins_with("job:%s:" % v.job2):
				spent2 += int(SpecData.node(nid).get("cost", 0))
		return job_level(v, v.job2) / 2 - spent2
	if kind == "class" and not has_class(v):
		return 0
	if kind == "job" and v.job == "":
		return 0
	var lvl: int = class_level(v) if kind == "class" else job_level(v, v.job)
	var earned: int = lvl / 2 if is_sub(v, kind) else lvl + 1
	var spent := 0
	for nid in (v.class_perks if kind == "class" else v.job_perks):
		if kind == "job" and v.job2 != "" and String(nid).begins_with("job:%s:" % v.job2):
			continue
		spent += int(SpecData.node(nid).get("cost", 0))
	return earned - spent


## Atelier et outil requis pour une spécialité ({} si aucune).
func gear_of(v: Villager, kind: String) -> Dictionary:
	if kind == "job2":
		return {"workshop": SpecData.JOBS[v.job2]["workshop"], "tool": SpecData.JOBS[v.job2]["tool"]} if v.job2 != "" else {}
	if kind == "job":
		return {"workshop": SpecData.JOBS[v.job]["workshop"], "tool": SpecData.JOBS[v.job]["tool"]} if v.job != "" else {}
	return SpecData.CLASS_GEAR.get(v.cls, {})


func owns_building(type: String) -> bool:
	for b in game.buildings.values():
		if b["type"] == type and b["built"] and game.own(b):
			return true
	return false


## Pourquoi un talent est verrouillé ("" s'il est accessible).
func lock_reason(v: Villager, nid: String) -> String:
	var n := SpecData.node(nid)
	if n.is_empty():
		return "Talent inconnu"
	var kind := kind_of(v, nid)
	var own := kind == "job2" or (nid.begins_with("job:%s:" % v.job) if kind == "job" else (has_class(v) and nid.begins_with(v.cls + ":")))
	if kind == "job" and v.job == "":
		own = false
	if not own:
		return "Autre spécialité"
	var parts := nid.split(":")
	var t := int(parts[parts.size() - 1])
	if t > 0:
		parts[parts.size() - 1] = str(t - 1)
		var prev := ":".join(parts)
		if not (v.class_perks if kind == "class" else v.job_perks).has(prev):
			return "Il faut le talent précédent de la branche"
	if (kind == "job2" or is_sub(v, kind)) and int(n["tier"]) > int(SpecData.PROGRESSION["sub_max_tier"]):
		return "Spécialité secondaire : rangs 1-%d seulement" % SpecData.PROGRESSION["sub_max_tier"]
	var g := gear_of(v, kind)
	if not g.is_empty() and int(n["tier"]) >= 2 and not owns_building(g["workshop"]):
		return "Atelier requis : %s" % Data.BUILDINGS[g["workshop"]]["name"]
	if not g.is_empty() and int(n["tier"]) >= 3 and not game.crafting.has_tool(g["tool"]):
		return "Outil requis : %s (forge)" % SpecData.TOOL_NAMES.get(g["tool"], g["tool"])
	if spec_points(v, kind) < int(n["cost"]):
		return "Pas assez de points (%d requis)" % n["cost"]
	return ""


func node_state(v: Villager, nid: String) -> String:
	if v.class_perks.has(nid) or v.job_perks.has(nid):
		return "owned"
	return "locked" if lock_reason(v, nid) != "" else "available"


## Acheter un talent : message pour le joueur.
func buy_perk(v: Villager, nid: String) -> String:
	var n := SpecData.node(nid)
	if n.is_empty():
		return "Talent inconnu"
	if v.class_perks.has(nid) or v.job_perks.has(nid):
		return "%s a déjà %s" % [v.vname, n["name"]]
	var why := lock_reason(v, nid)
	if why != "":
		return why
	if nid.begins_with("job:"):
		v.job_perks.append(nid)
	else:
		v.class_perks.append(nid)
	v._mods_at = -1.0  # bonus recalculés tout de suite
	if v.health > v.max_health():
		v.health = v.max_health()
	return "%s apprend %s !" % [v.vname, n["name"]]


## Bonus d'un villageois (fractions : 0.1 = +10 %). Clés reconnues par Villager :
## wood, stone, food, build (vitesse de travail), harvest (toute récolte), hp, dmg, armor (dégâts reçus en moins),
## move, atk_speed, range, energy (fatigue en moins), regen, hunger (faim en moins), yield (chance de +1 à la récolte).
## Clés propres au module : farm, hunt, cook, smith, research, grow, ability_cd, ability_power.
func mods(v: Villager) -> Dictionary:
	var out := {}
	var add := func(m: Dictionary) -> void:
		for k in m:
			out[k] = float(out.get(k, 0.0)) + float(m[k])
	add.call(SpecData.CLASS_MODS.get(v.cls, {}))
	if v.cls == "warrior" and v.weapon != "":
		add.call({"dmg": 0.25})
	if v.cls == "ranger":
		add.call({"range": 1})  # ne compte qu'avec un arc (portée > 1)
	for nid in v.class_perks:
		add.call(SpecData.node(nid).get("mods", {}))
	for nid in v.job_perks:
		add.call(SpecData.node(nid).get("mods", {}))
	if affinity(v):
		add.call(SpecData.SYNERGY)
	# Outil de son métier au village : +10 % dans son activité
	for j in [v.job, v.job2]:
		if j != "" and game.crafting.has_tool(SpecData.JOBS[j]["tool"]):
			add.call({"wood": 0.1, "stone": 0.1, "food": 0.1, "build": 0.1, "farm": 0.1, "hunt": 0.1, "cook": 0.1, "smith": 0.1, "research": 0.1, "grow": 0.1})
			break
	if v.recruited:
		if has_tech("iron_tools"):
			add.call({"harvest": 0.2})
		if has_tech("medicine"):
			add.call({"regen": 0.5})
	return out


# ================================================================ Savoir-faire

## Le villageois maîtrise-t-il ce savoir-faire ?
func knows(v: Villager, lore: String) -> bool:
	if v == null or not SpecData.LORE.has(lore):
		return false
	var l: Dictionary = SpecData.LORE[lore]
	if l.has("skill") and v.level(l["skill"]) >= int(l["skill_lvl"]):
		return true
	for j in l.get("jobs", {}):
		if job_level(v, j) >= int(l["jobs"][j]):
			return true
	return false


## Quelqu'un au village le maîtrise-t-il ?
func village_knows(lore: String) -> bool:
	return game.villagers.any(func(v): return knows(v, lore))


## Récolte terminée (type d'objet : tree, rock, bush, iron, gold) : sous-produits selon le savoir-faire.
func on_harvest(v: Villager, type: String, z: int) -> Dictionary:
	var out := {}
	if type == "tree" and knows(v, "sap") and randf() < 1.0 / 3.0:
		out["resin"] = 1
	if type in ["rock", "iron", "gold"] and knows(v, "gems") and randf() < 1.0 / 8.0:
		out["gem"] = 1
	if type in ["iron", "gold"] and z == 1 and knows(v, "mana") and randf() < 1.0 / 5.0:
		out["mana"] = 1
	if type == "bush" and knows(v, "herbs") and randf() < 1.0 / 3.0:
		out["herb"] = 1
	return out


## Butin en plus d'une bête abattue (peaux, crocs, viande du rôdeur), et XP de chasseur.
func beast_loot(by: Villager, kind: String) -> Dictionary:
	var out := {}
	if by == null:
		return out
	if (kind == "wolf" or kind == "deer") and knows(by, "skinning"):
		out["hide"] = 1
	if kind == "wolf" and knows(by, "fangs"):
		out["fang"] = 1
	if by.cls == "ranger" and kind != "spider":
		out["food"] = 1
	gain_job_xp(by, "hunter", 20.0)
	return out


# ================================================================ Rangs, hôtel de ville, recherches

func tier_name(t := -1) -> String:
	return SpecData.TIERS[tier if t < 0 else t]["name"]


func hall() -> Dictionary:
	for b in game.buildings.values():
		if b["type"] == "hall" and game.own(b):
			return b
	return {}


func hall_built() -> bool:
	var h := hall()
	return not h.is_empty() and h["built"]


## Taille maximale de l'équipe : selon le rang, +2 par étage supplémentaire de l'hôtel de ville.
func team_cap() -> int:
	var h := hall()
	var floors: int = int(h.get("floors", 1)) if not h.is_empty() and h["built"] else 1
	return int(SpecData.TIERS[tier]["cap"]) + 2 * max(0, floors - 1)


## Conditions du rang t : ce qu'on a et ce qu'il faut.
func tier_status(t: int) -> Dictionary:
	var tr: Dictionary = SpecData.TIERS[t]
	var req: Dictionary = tr.get("req", {"villagers": 0, "houses": 0, "techs": 0})
	var items := [
		{"label": "Villageois", "have": game.team_size(), "need": req["villagers"]},
		{"label": "Maisons", "have": game.houses(), "need": req["houses"]},
		{"label": "Technologies", "have": techs.size(), "need": req["techs"]},
	]
	return {"tier": tr, "items": items, "ok": items.all(func(i): return i["have"] >= i["need"]), "cost": tr.get("cost", {})}


## Passer au rang suivant (Bourg, Ville) depuis l'hôtel de ville.
func upgrade_tier() -> String:
	var nxt := tier + 1
	if not hall_built():
		return "Il faut d'abord un hôtel de ville terminé"
	if nxt >= SpecData.TIERS.size():
		return "Le village est déjà au rang maximal"
	var st := tier_status(nxt)
	if not st["ok"]:
		return "Conditions non remplies pour devenir %s" % st["tier"]["name"]
	if not game.can_afford(st["cost"]):
		return "Il manque des ressources : %s" % Data.bag_text(st["cost"])
	_spend(st["cost"])
	tier = nxt
	game.log_msg("Le village devient un %s ! Équipe max : %d." % [st["tier"]["name"], team_cap()], "levelup")
	return "Le village devient un %s ! Équipe max : %d" % [st["tier"]["name"], team_cap()]


func _spend(cost: Dictionary) -> void:
	for k in cost:
		game.stock[k] = game.stock.get(k, 0) - int(cost[k])
	game.ui.refresh_top()


## Le village connaît-il cette technologie ?
func has_tech(id: String) -> bool:
	return techs.has(id)


func tech_state(id: String) -> String:
	if has_tech(id):
		return "done"
	if research.get("id", "") == id:
		return "running"
	var t: Dictionary = SpecData.TECHS[id]
	if tier < int(t["tier"]) or (t.has("requires") and not has_tech(t["requires"])):
		return "locked"
	return "available"


func start_research(id: String) -> String:
	if not SpecData.TECHS.has(id):
		return "Technologie inconnue : %s" % id
	var t: Dictionary = SpecData.TECHS[id]
	if not hall_built():
		return "Il faut un hôtel de ville terminé"
	if not research.is_empty():
		return "Recherche déjà en cours : %s" % SpecData.TECHS[research["id"]]["name"]
	match tech_state(id):
		"done":
			return "%s : déjà connu" % t["name"]
		"locked":
			return ("Il faut d'abord %s" % SpecData.TECHS[t["requires"]]["name"]) if t.has("requires") and not has_tech(t["requires"]) else "Il faut un village de rang %s" % SpecData.TIERS[t["tier"]]["name"]
	if not game.can_afford(t["cost"]):
		return "Il manque des ressources : %s" % Data.bag_text(t["cost"])
	_spend(t["cost"])
	research = {"id": id, "left": float(t["hours"]) * 60.0}
	return "Recherche lancée : %s (%d h)" % [t["name"], t["hours"]]


## Part de la recherche en cours déjà faite (0 à 1).
func research_progress() -> float:
	if research.is_empty():
		return 0.0
	return 1.0 - float(research["left"]) / (float(SpecData.TECHS[research["id"]]["hours"]) * 60.0)


## Raison pour laquelle on ne peut pas poser ce bâtiment ("" = autorisé).
func can_build(type: String) -> String:
	var bp: Dictionary = Data.BUILDINGS[type]
	if bp.has("tech") and not has_tech(bp["tech"]):
		return "Technologie : %s" % SpecData.TECHS[bp["tech"]]["name"]
	if bp.has("tier") and tier < int(bp["tier"]):
		return "Rang %s requis" % SpecData.TIERS[bp["tier"]]["name"]
	if bp.has("workshop_of"):
		var parts: PackedStringArray = String(bp["workshop_of"]).split(":")
		var kind := parts[0]
		var id := parts[1]
		# Cuisinier et Forgeron ne progressent qu'à leur atelier : il leur suffit d'être là.
		var need := 0 if kind == "job" and (id == "cook" or id == "smith") else 2
		var ok := false
		for v in game.villagers + game.npcs:
			if v.dead or v.raider or not (v.recruited or v.trust >= 25.0):
				continue
			var lvl: int = job_level(v, id) if kind == "job" else (class_level(v) if v.cls == id else -1)
			if lvl >= 0 and (lvl >= need or not v.recruited):
				ok = true
				break
		var label: String = SpecData.JOBS[id]["name"] if kind == "job" else SpecData.CLASSES[id]["name"]
		if not ok:
			return ("Il faut un %s niveau %d (ou un %s inconnu à 25 %% de confiance)" % [label, need, label]) if need > 0 else "Il faut un %s dans l'équipe" % label
		if _exists(type):
			return "Déjà construit"
	if type == "hall":
		if _exists("hall"):
			return "Déjà construit"
		var st := tier_status(1)
		var miss := []
		for i in st["items"]:
			if i["have"] < i["need"]:
				miss.append("%d %s" % [i["need"], String(i["label"]).to_lower()])
		if not miss.is_empty():
			return "Il faut %s" % " et ".join(miss)
	return ""


func _exists(type: String) -> bool:
	for b in game.buildings.values():
		if b["type"] == type and game.own(b):
			return true
	return false


## Un bâtiment vient d'être terminé.
func on_built(b: Dictionary) -> void:
	if not game.own(b):
		return
	if b["type"] == "hall" and tier < 1:
		tier = 1
		game.log_msg("Ton campement devient un village ! Recherches et conseil à l'hôtel de ville.", "levelup")
		game.toast("Ton campement devient un village ! Équipe max : %d" % team_cap())
	if has_tech("palisade") and b.has("hp") and Data.BUILDINGS[b["type"]].has("hp"):
		b["hp"] = float(b["hp"]) * 1.5


# ================================================================ Conseil

func leader(role: String) -> Villager:
	if not leaders.has(role):
		return null
	for v in game.villagers:
		if v.id == leaders[role] and not v.dead:
			return v
	leaders.erase(role)  # parti ou mort
	return null


## Nommer (ou retirer avec null) un leader. Un villageois n'occupe qu'un rôle.
func appoint(role: String, v: Villager) -> String:
	for r in leaders.keys():
		if v != null and leaders[r] == v.id:
			leaders.erase(r)
	if v == null:
		leaders.erase(role)
		return "Poste de %s libre" % SpecData.LEADERS[role]["name"]
	leaders[role] = v.id
	return "%s devient %s" % [v.vname, SpecData.LEADERS[role]["name"]]


## Niveau qui compte pour chaque rôle.
func leader_level(v: Villager, role: String) -> int:
	match role:
		"steward":
			return v.level("build")
		"sage":
			return job_level(v, "scholar") if v.job == "scholar" else v.level("build") / 2
		"captain":
			return v.level("combat")
	return job_level(v, "smith") if v.job == "smith" else v.level("build") / 2


## Bonus de vitesse de recherche du Savant.
func research_bonus() -> float:
	var s := leader("sage")
	return 0.1 + 0.03 * leader_level(s, "sage") if s else 0.0


## Environ une fois par heure : chaque leader agit (plus souvent s'il est expérimenté).
func _council(force := false) -> void:
	if not hall_built():
		return
	for role in SpecData.LEADER_ROLES:
		var v := leader(role)
		if v == null:
			continue
		if not force and randf() > 0.45 + 0.05 * leader_level(v, role):
			continue
		call("_" + role, v)


func _steward(v: Villager) -> void:
	# Un seul plan à la fois : on attend que le précédent soit construit
	for b in game.buildings.values():
		if game.own(b) and not b["built"] and b.get("planner", "") == "steward":
			return
	var team: int = game.team_size()
	var want := []
	if not _exists("campfire"):
		want.append("campfire")
	if game.houses() < team + 1 and not game.sites().any(func(b): return Data.BUILDINGS[b["type"]].has("houses")):
		want.append("stonehouse" if has_tech("masonry") else "hut")
	var fields: int = game.buildings.values().filter(func(b): return b["type"] == "field" and game.own(b)).size()
	if fields < ceili(team / 3.0):
		want.append("field")
	if game.total_capacity() - _used() < game.total_capacity() * 0.15:
		want.append("stock")
	if team_cap() > team and game.houses() < min(team_cap(), team + 2):
		want.append("stonehouse" if has_tech("masonry") else "hut")
	if not _exists("mine"):
		want.append("mine")
	for ws in Data.WORKSHOPS:
		if not _exists(ws):
			want.append(ws)  # can_build filtre : il faut le spécialiste
	if has_tech("granary") and not _exists("bigstock"):
		want.append("bigstock")
	for type in want:
		if can_build(type) != "" or not game.can_afford(Data.BUILDINGS[type]["cost"]):
			continue
		var spot := _find_spot(type)
		if spot.x < 0 or not game.place_site(type, spot):
			continue
		var bid: int = game.world.buildings.get(spot, 0)
		if game.buildings.has(bid):
			game.buildings[bid]["planner"] = "steward"
		game.toast("%s (Intendant) a posé un plan : %s" % [v.vname, Data.BUILDINGS[type]["name"]])
		return


func _used() -> int:
	var n := 0
	for k in game.stock:
		n += int(game.stock[k])
	return n


## Emplacement libre en anneaux autour du camp, avec un passage d'une case autour.
func _find_spot(type: String) -> Vector2i:
	var bp: Dictionary = Data.BUILDINGS[type]
	var c: Vector2i = game.camp_center()
	for r in range(3, 14):
		for tries in 20:
			var a := randf() * TAU
			var p := c + Vector2i(roundi(cos(a) * r), roundi(sin(a) * r))
			if game.can_place(type, p) != "":
				continue
			var crowded := false
			for y in range(p.y - 1, p.y + int(bp["h"]) + 1):
				for x in range(p.x - 1, p.x + int(bp["w"]) + 1):
					if game.world.buildings.has(Vector2i(x, y)):
						crowded = true
			if not crowded:
				return p
	return Vector2i(-1, -1)


func _sage(v: Villager) -> void:
	if not research.is_empty():
		return
	var best := ""
	var best_cost := 1 << 30
	for id in SpecData.TECH_LIST:
		if tech_state(id) != "available" or not game.can_afford(SpecData.TECHS[id]["cost"]):
			continue
		var c := 0
		for k in SpecData.TECHS[id]["cost"]:
			c += int(SpecData.TECHS[id]["cost"][k])
		if c < best_cost:
			best_cost = c
			best = id
	if best == "":
		return
	var msg := start_research(best)
	if msg.begins_with("Recherche lancée"):
		game.toast("%s (Savant) : %s" % [v.vname, msg])


func _captain(v: Villager) -> void:
	var team: Array = game.villagers.filter(func(x): return not x.dead and not x.gear_lock)
	var unarmed := team.filter(func(x): return x.weapon == "").size()
	if unarmed > 0 and Data.WEAPONS.keys().any(func(w): return game.armory.get(w, 0) > 0):
		game.distribute_gear()
		return
	if unarmed > 0:
		for g in ["spear", "club"]:
			if game.can_afford(Data.WEAPONS[g]["cost"]) and game.armory.get(g, 0) == 0:
				game.craft(g)
				game.toast("%s (Capitaine) a fait fabriquer : %s" % [v.vname, Data.WEAPONS[g]["name"]])
				return
	# Armures de peau pour gardes et combattants, en gardant 3 peaux pour le reste
	var no_armor := team.filter(func(x): return x.armor == "" and (x.occupation == "guard" or (has_class(x) and x.cls != "mage" and x.cls != "cleric"))).size()
	var hcost: Dictionary = Data.ARMORS["hidearmor"]["cost"]
	if no_armor > 0 and game.stock.get("hide", 0) >= int(hcost["hide"]) + 3 and game.armory.get("hidearmor", 0) == 0:
		game.craft("hidearmor")
		game.toast("%s (Capitaine) a fait fabriquer : Armure de peau" % v.vname)
		return
	# Au moins un garde pour 4 villageois, choisi parmi les « Libres » armés
	var guards := team.filter(func(x): return x.occupation == "guard").size()
	if guards < team.size() / 4:
		var pick: Villager = null
		for x in team:
			if x.weapon != "" and x.occupation == "free" and not x.hero and (pick == null or x.level("combat") > pick.level("combat")):
				pick = x
		if pick:
			pick.occupation = "guard"
			game.toast("%s (Capitaine) nomme %s garde" % [v.vname, pick.vname])


## Maître artisan : passe commande à la forge (module 5b) des outils qui manquent aux métiers présents.
func _artisan(v: Villager) -> void:
	var cr = game.crafting
	if not cr.has_method("order"):
		return
	# Un forgeron libre est mis au travail
	if Data.OCCUPATIONS.has("smith") and not game.villagers.any(func(x): return x.occupation == "smith"):
		for x in game.villagers:
			if x.job == "smith" and (x.occupation == "free" or x.occupation == "wait") and not x.hero:
				x.occupation = "smith"
				game.toast("%s (Maître artisan) met %s à la forge" % [v.vname, x.vname])
				break
	for x in game.villagers:
		for j in [x.job, x.job2]:
			if j == "":
				continue
			var tool: String = SpecData.JOBS[j]["tool"]
			if cr.has_tool(tool):
				continue
			var msg = cr.order(tool)
			if typeof(msg) == TYPE_STRING and String(msg).begins_with("Commande"):
				game.toast("%s (Maître artisan) : %s" % [v.vname, msg])
				return
			if typeof(msg) == TYPE_BOOL and msg:
				game.toast("%s (Maître artisan) commande : %s" % [v.vname, SpecData.TOOL_NAMES.get(tool, tool)])
				return


# ================================================================ Capacités de classe et du druide

func _abilities(dt: float, game_min: float) -> void:
	var clerics := false
	for v in game.villagers:
		if v.dead or v.down or v.sleeping:
			continue
		if v.cls == "cleric":
			clerics = true
		var key: int = v.id
		if v.job == "druid" or v.job2 == "druid":
			_grow_cd[key] = float(_grow_cd.get(key, 20.0)) - dt
			if _grow_cd[key] <= 0.0:
				_grow_cd[key] = 30.0 * (1.0 - min(0.6, v.mod("grow"))) / (SpecData.PROGRESSION["sub_ability"] if is_sub(v, "job") else 1.0)
				if druid_growth(v.tile) and v.z == 0:
					game.float_text("pousse", v.position + Vector2(0, -26), "food")
				gain_job_xp(v, "druid", 15.0)
		if v.cls != "mage" and v.cls != "cleric":
			continue
		_ability_cd[key] = float(_ability_cd.get(key, 3.0)) - dt
		if _ability_cd[key] > 0.0:
			continue
		var power: float = (1.0 + v.mod("ability_power")) * (SpecData.PROGRESSION["sub_ability"] if is_sub(v, "class") else 1.0)
		var faster: float = 1.0 - min(0.6, v.mod("ability_cd"))
		if v.cls == "mage":
			var foe = game.foe_near(v, 4)
			if foe == null:
				_ability_cd[key] = 0.5
				continue
			_ability_cd[key] = 5.0 * faster
			var dmg: float = roundf(22.0 * (1.0 + Data.BONUS_PER_LEVEL * v.level("combat")) * power)
			_bolt(v.position, foe.position, Color(1.0, 0.55, 0.15), v.z)
			game.play_sfx("swing2", v.position)
			if foe is Beast:
				foe.hurt(dmg, v)
			else:
				foe.hurt(dmg, v.vname, v)
			v.gain_xp("combat", 4.0, 2)
		else:
			_ability_cd[key] = 4.0 * faster
			for o in game.villagers:
				if o.dead or o.z != v.z or o.health >= o.max_health() or absi(o.tile.x - v.tile.x) + absi(o.tile.y - v.tile.y) > 4:
					continue
				o.health = min(o.max_health(), o.health + 6.0 * power)
				if o.sprite:
					o.sprite.modulate = Color(0.6, 1.0, 0.6)
					o.create_tween().tween_property(o.sprite, "modulate", Color.WHITE, 0.4)
	# Clerc au village (ou médecine) : les blessés à terre se relèvent plus vite
	if clerics or has_tech("medicine"):
		var f := (1.0 if clerics else 0.0) + (0.5 if has_tech("medicine") else 0.0)
		for v in game.villagers:
			if v.down:
				v.down_left -= game_min * f


func _bolt(from: Vector2, to: Vector2, color: Color, z: int) -> void:
	var dot := Line2D.new()
	dot.points = PackedVector2Array([Vector2(-3, 0), Vector2(3, 0)])
	dot.width = 6.0
	dot.default_color = color
	dot.position = from + Vector2(0, -8)
	dot.z_index = 15
	game.things_of(z).add_child(dot)
	var tw := dot.create_tween()
	tw.tween_property(dot, "position", to + Vector2(0, -6), 0.25)
	tw.tween_callback(dot.queue_free)


## Le druide fait mûrir des baies et pousser un arbre près de lui.
func druid_growth(at: Vector2i) -> bool:
	var w: World = game.world
	var did := false
	var ripe := 0
	var trees := 0
	for p in w.objects:
		var o: Dictionary = w.objects[p]
		var d := absi(p.x - at.x) + absi(p.y - at.y)
		if o["type"] == "tree" and d <= 10:
			trees += 1
		if o["type"] == "bush" and not o["berries"] and d <= 6 and ripe < 2:
			o["berries"] = true
			if game.obj_sprites.has(p):
				game.obj_sprites[p].texture = preload("res://assets/sprites/bush.png")
			ripe += 1
			did = true
	if trees < 20:
		for i in 20:
			var p := at + Vector2i(roundi((randf() - 0.5) * 12.0), roundi((randf() - 0.5) * 12.0))
			if absi(p.x - at.x) + absi(p.y - at.y) < 3:
				continue
			if plant_tree(p):
				did = true
				break
	return did


## Planter un arbre (case d'herbe libre, loin des bâtiments).
func plant_tree(p: Vector2i) -> bool:
	var w: World = game.world
	if not w.inside(p) or not w.walkable(p) or w.at(p.x, p.y) != World.T.GRASS or w.objects.has(p) or w.is_ramp(p):
		return false
	for b in game.buildings.values():
		if absi(int(b["x"]) - p.x) + absi(int(b["y"]) - p.y) < 4:
			return false
	for v in game.villagers + game.npcs:
		if v.z == 0 and v.tile == p:
			return false
	w.objects[p] = {"type": "tree", "berries": true, "regrow_at": 0.0}
	w.set_blocked(p, true)
	game._make_object_sprite(p, 0)
	return true


# ================================================================ Occupations des métiers : farm, research, grow

## Travail autonome selon l'occupation : renvoie vrai si une tâche a été lancée.
func autonomous(v: Villager, night: bool) -> bool:
	match v.occupation:
		"farm":
			if game.clock.winter() or game.space_for("food") <= 0:
				return false
			var best := {}
			var bd := INF
			for b in game.buildings.values():
				if b["type"] != "field" or not b["built"] or not game.own(b) or game.clock.minutes - float(b.get("tended_at", -1e9)) <= 60.0:
					continue
				var d := Vector2(v.tile).distance_to(Vector2(b["x"], b["y"]))
				if d < bd and (not night or game.lit(Vector2i(b["x"], b["y"]))):
					bd = d
					best = b
			if best.is_empty():
				return false
			if v._go({"kind": "p_tend", "site": best["id"]}, game.stand_near(best, v.tile)):
				v.thought = "Va entretenir un champ"
				return true
		"research":
			if research.is_empty():
				return false
			var place := {}
			for t in ["library", "hall"]:
				for b in game.buildings.values():
					if place.is_empty() and b["type"] == t and b["built"] and game.own(b):
						place = b
			if place.is_empty():
				return false
			if v._go({"kind": "p_study", "site": place["id"]}, game.stand_near(place, v.tile)):
				v.thought = "Va étudier"
				return true
		"grow":
			if night:
				return false
			var camp: Vector2i = game.camp_center()
			var trees := 0
			for p in game.world.objects:
				if game.world.objects[p]["type"] == "tree" and absi(p.x - camp.x) + absi(p.y - camp.y) <= 14:
					trees += 1
			if trees >= 30:
				return false
			for i in 20:
				var p := camp + Vector2i(roundi((randf() - 0.5) * 24.0), roundi((randf() - 0.5) * 24.0))
				if not game.world.walkable(p) or game.world.at(p.x, p.y) != World.T.GRASS or game.world.objects.has(p):
					continue
				if game.buildings.values().any(func(b): return absi(int(b["x"]) - p.x) + absi(int(b["y"]) - p.y) < 5):
					continue
				if v._go_next_to({"kind": "p_plant", "at": p}, p):
					v.thought = "Va planter un arbre"
					return true
	return false


## Action sur place pour une tâche de ce module (v.task["kind"]) : renvoie vrai si elle est prise en charge.
func act(v: Villager, dt: float) -> bool:
	var kind: String = v.task.get("kind", "")
	if not kind in ["p_tend", "p_study", "p_plant"]:
		return false
	if not v.task.has("left"):
		match kind:
			"p_tend":
				v.task["left"] = 2.5 / (1.0 + v.mod("farm"))
			"p_study":
				v.task["left"] = 3.0
			"p_plant":
				v.task["left"] = 4.0 / (1.0 + v.mod("grow"))
	v.bob += dt
	v.sprite.rotation = sin(v.bob * 14.0) * 0.12
	v.thought = {"p_tend": "Entretient un champ", "p_study": "Étudie", "p_plant": "Plante un arbre"}[kind]
	v.task["left"] = float(v.task["left"]) - dt * v.mul("work") * (0.7 if v.weak() else 1.0)
	if float(v.task["left"]) > 0.0:
		return true
	v.sprite.rotation = 0.0
	var bonus := 1 if randf() < v.mod("yield") else 0
	match kind:
		"p_tend":
			var b: Dictionary = game.buildings.get(v.task["site"], {})
			if not b.is_empty() and b["built"]:
				var n: int = roundi(2.0 * (1.0 + v.mod("farm"))) + bonus
				n = min(n, game.space_for("food"))
				if n > 0:
					game.stock["food"] = game.stock.get("food", 0) + n
					game.float_text("+%d" % n, Villager.px(Vector2i(b["x"], b["y"])) + Vector2(0, -20), "food")
				b["tended_at"] = game.clock.minutes
				_job_work(v, "farmer", 12.0)
		"p_study":
			if not research.is_empty():
				# 3 s d'étude : 4,5 s de recherche (en minutes de jeu), plus avec le talent
				research["left"] = float(research["left"]) - 4.5 * Data.GAME_MIN_PER_SEC * (1.0 + v.mod("research"))
			_job_work(v, "scholar", 6.0)
		"p_plant":
			if plant_tree(v.task["at"]):
				_job_work(v, "druid", 10.0)
	v._drop_task()
	v.timer = 0.3
	return true


## XP du métier lié au travail, ou un peu de construction pour qui n'a pas ce métier.
func _job_work(v: Villager, job: String, n: float) -> void:
	if v.job == job or v.job2 == job:
		gain_job_xp(v, job, n)
	else:
		v.gain_xp("build", roundf(n / 3.0))
