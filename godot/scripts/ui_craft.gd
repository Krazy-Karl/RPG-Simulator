class_name UiCraft
extends RefCounted
## Fenêtres et lignes d'interface du module (appelées par Ui ; ui = le nœud Ui, avec ui._row, ui._col, ui._button, ui._open, ui.modal_body…).

const GOLD := Color(1.0, 0.82, 0.4)
const MUTED := Color(0.886, 0.796, 0.643)


static func _count(ui, occ: String) -> int:
	return ui.game.villagers.filter(func(x): return x.occupation == occ).size()


## Lignes ajoutées à la fenêtre Village.
static func village_rows(ui) -> void:
	var c: Craft = ui.game.crafting
	var forge := not c.workshop("forge").is_empty()
	var owned := 0
	for t in c.tools:
		owned += int(c.tools[t])
	var ftxt := ("Forge ✓ · %d forgeron(s)" % _count(ui, "smith")) if forge else "Forge à construire (atelier du Forgeron)"
	ftxt += " · %d commande(s) · %d outil(s) au village" % [c.queue.size(), owned]
	ui._row([UiKit.icon("icon-iron", 34), ui._col("Forge", ftxt)], ui._button("Forge", func(): open_forge(ui), 140))
	var kitchen := not c.workshop("kitchen").is_empty()
	var ktxt := ("Cuisine ✓ · %d cuisinier(s)" % _count(ui, "cook")) if kitchen else "Cuisine à construire : un Cuisinier y fait des repas"
	ktxt += " · %d repas, %d potions de soin en réserve" % [ui.game.stock.get("meal", 0), ui.game.stock.get("potion", 0)]
	ui._row([UiKit.icon("icon-meal", 34), ui._col("Cuisine et potions", ktxt + "\n2 nourritures → 1 repas (+45 de faim). 2 herbes → 1 potion à l'herboristerie ; bue sous 35 % de santé.")])
	var etxt := "Un mage et une Tour arcanique : prêts" if c.can_enchant() else "Il faut un mage dans l'équipe et une Tour arcanique"
	if not c.enchants.is_empty():
		etxt += " · %d enchantement(s) en attente" % c.enchants.size()
	ui._row([UiKit.icon("icon-mana", 34), ui._col("Atelier d'enchantement", etxt + "\nDepuis la fiche d'un villageois : flamme, lumière, garde runique.")])


## Fenêtre Forge : état, file de commandes, pièces en fer et outils.
static func open_forge(ui) -> void:
	var g = ui.game
	var c: Craft = g.crafting
	ui._open("forge", "Forge et outils")
	var forge := not c.workshop("forge").is_empty()
	var st := "Forge ✓" if forge else "Forge : à construire (atelier du Forgeron)"
	st += " · forgerons au travail : %d" % _count(ui, "smith")
	if not c.has_tech():
		st += "\nTechnologie Forge à découvrir pour les armes et armures en fer (les outils n'en ont pas besoin)."
	ui._row([UiKit.icon("icon-iron", 34), ui._col("Forge", st + "\nUn villageois en occupation Forgeron fabrique les commandes une à une ; sans commande, il répare l'équipement usé (sous 60 %).")])
	ui.modal_body.add_child(UiKit.label("Commandes (%d)" % c.queue.size(), 15, GOLD))
	if c.queue.is_empty():
		ui._row([ui._col("", "Aucune commande en attente.")])
	for i in c.queue.size():
		var id: String = c.queue[i]
		var idx := i
		ui._row([ui._col("%d. %s" % [i + 1, CraftData.item_name(id)], "Coût : %s · %.0f s de travail" % [ui._cost_text(CraftData.item_cost(id)), CraftData.item_work(id)])], ui._button("Retirer", func():
			c.cancel(idx)
			open_forge(ui), 110))
	ui.modal_body.add_child(UiKit.label("Armes et armures en fer", 15, GOLD))
	for id in Data.WEAPONS.keys() + Data.ARMORS.keys():
		var info: Dictionary = Data.gear_info(id)
		if not info.get("forge", false):
			continue
		var gid: String = id
		var stat := ("Dégâts %d · portée %d" % [info["dmg"], info["range"]]) if info.has("dmg") else "Dégâts reçus −%d %%" % int(info["armor"] * 100)
		if info.has("only"):
			stat += " · " + ", ".join(info["only"].map(func(k): return CraftData.CLASS_NAMES[k]))
		ui._row([ui._col(info["name"], "%s · %d en réserve\nCoût : %s" % [stat, g.armory.get(id, 0), ui._cost_text(info["cost"])])], ui._button("Commander", func():
			g.toast(c.order(gid))
			open_forge(ui), 130))
	ui.modal_body.add_child(UiKit.label("Outils : débloquent les rangs 3-4 des talents, +10 % dans l'activité du métier", 15, GOLD))
	for id in CraftData.TOOL_LIST:
		var tid: String = id
		var t: Dictionary = CraftData.TOOLS[id]
		ui._row([ui._col("%s ×%d" % [t["name"], int(c.tools.get(id, 0))], "%s\nCoût : %s" % [CraftData.tool_users(id), ui._cost_text(t["cost"])])], ui._button("Commander", func():
			g.toast(c.order(tid))
			open_forge(ui), 130))


## Lignes ajoutées à la fiche d'un villageois : bijou, enchantements, potions.
static func sheet_rows(ui, v: Villager) -> void:
	var c: Craft = ui.game.crafting
	if not v.recruited:
		return
	var parts := []
	if v.trinket != "":
		parts.append("Bijou : %s (%s)" % [Data.TRINKETS[v.trinket]["name"], Data.TRINKETS[v.trinket]["desc"]])
	if v.weapon != "" and CraftData.affinity(v.cls, v.job, v.weapon):
		parts.append("Arme de prédilection (+15 %)")
	if v.enchant != "":
		parts.append("Arme : %s (%s)" % [CraftData.ENCHANTS[v.enchant]["name"], CraftData.ENCHANTS[v.enchant]["desc"]])
	if v.ward:
		parts.append("Armure : %s (%s)" % [CraftData.WARD["name"], CraftData.WARD["desc"]])
	var pend := c.pending_enchant(v)
	if pend != "":
		parts.append("En attente d'un mage : %s" % (CraftData.WARD["name"] if pend == "ward" else CraftData.ENCHANTS[pend]["name"]))
	parts.append("%d potions de soin au village (bue sous 35 %% de santé)" % ui.game.stock.get("potion", 0))
	ui._row([UiKit.icon("icon-gem", 34), ui._col("Bijou, enchantements, potions", "\n".join(parts))])
	var ok := c.can_enchant()
	var flow := HFlowContainer.new()
	flow.add_theme_constant_override("h_separation", 6)
	flow.add_theme_constant_override("v_separation", 6)
	for e in ["flame", "light", "ward"]:
		var info: Dictionary = CraftData.WARD if e == "ward" else CraftData.ENCHANTS[e]
		var ee: String = e
		var b: Button = ui._button("%s (%s)" % [info["name"], Data.bag_text(info["cost"])], func():
			ui.game.toast(c.request_enchant(v, ee))
			ui.open_sheet(v), 0)
		b.disabled = not ok or (v.armor == "" if e == "ward" else v.weapon == "")
		b.tooltip_text = info["desc"]
		flow.add_child(b)
	ui.modal_body.add_child(UiKit.label("Enchanter (un mage, à la Tour arcanique)" if ok else "Enchantement : il faut un mage et une Tour arcanique", 13, MUTED))
	ui.modal_body.add_child(flow)
