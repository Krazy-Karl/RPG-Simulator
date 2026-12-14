class_name Inventory
extends RefCounted
## Sac d'un personnage : emplacements limités, piles plafonnées par type d'objet.

var slots: Array = []  # chaque case : null ou {item, n}
var item_mul := {}  # piles plus hautes pour certains objets (besace de mineur : ×2)


func _init(size := 8) -> void:
	slots.resize(size)


func stack(item: String) -> int:
	return int(Data.ITEMS[item]["stack"]) * int(item_mul.get(item, 1))


func space(item: String) -> int:
	var s := 0
	for sl in slots:
		if sl == null:
			s += stack(item)
		elif sl["item"] == item:
			s += stack(item) - sl["n"]
	return s


func add(item: String, n: int) -> int:
	var mx := stack(item)
	for sl in slots:
		if n <= 0:
			break
		if sl != null and sl["item"] == item and sl["n"] < mx:
			var k: int = min(n, mx - sl["n"])
			sl["n"] += k
			n -= k
	for i in slots.size():
		if n <= 0:
			break
		if slots[i] == null:
			var k: int = min(n, mx)
			slots[i] = {"item": item, "n": k}
			n -= k
	return n  # ce qui n'a pas pu rentrer


func count(item: String) -> int:
	var s := 0
	for sl in slots:
		if sl != null and sl["item"] == item:
			s += sl["n"]
	return s


func remove(item: String, n: int) -> int:
	var removed := 0
	for i in range(slots.size() - 1, -1, -1):
		var sl = slots[i]
		if removed >= n:
			break
		if sl != null and sl["item"] == item:
			var k: int = min(sl["n"], n - removed)
			sl["n"] -= k
			removed += k
			if sl["n"] <= 0:
				slots[i] = null
	return removed


func total() -> int:
	var s := 0
	for sl in slots:
		if sl != null:
			s += sl["n"]
	return s


func is_empty() -> bool:
	return total() == 0


func is_full() -> bool:
	for sl in slots:
		if sl == null or sl["n"] < stack(sl["item"]):
			return false
	return true


func contents() -> Dictionary:
	var out := {}
	for sl in slots:
		if sl != null:
			out[sl["item"]] = out.get(sl["item"], 0) + sl["n"]
	return out


func to_data() -> Array:
	return slots.duplicate(true)


func from_data(a: Array) -> void:
	slots = a.duplicate(true)
