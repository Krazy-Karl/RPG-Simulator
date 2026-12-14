extends Node2D
## Relief dessiné par-dessus le sol : faces de falaise sous un plateau ou une montagne,
## ombres latérales, liseré clair en haut, rampes. Redessiné quand le terrain change.

var world: World
var hidden_ramps := {}  # cases de rampe couvertes par un bâtiment (escalier)
const RAMP_TEX := preload("res://assets/sprites/ramp.png")


func _draw() -> void:
	if world == null:
		return
	var T := Data.TILE
	var dark := world.z == 1
	for y in world.H:
		for x in world.W:
			var p := Vector2i(x, y)
			var ramp := world.is_ramp(p)
			if ramp and not dark and not hidden_ramps.has(p):
				draw_texture(RAMP_TEX, Vector2(x * T, y * T))
			var lv := world.level(p)
			if lv == 0:
				continue
			var below := Vector2i(x, y + 1)
			if y + 1 < world.H and world.level(below) < lv and not (ramp or world.is_ramp(below)):
				# Face de falaise en haut de la case du dessous
				var hgt := 14 if lv - world.level(below) >= 2 else 11
				var top := (y + 1) * T
				var face := Color8(0x2c, 0x26, 0x30) if dark else Color8(0x5d, 0x64, 0x70) if lv == 2 else Color8(0x7a, 0x5f, 0x45)
				var lip := Color8(0x46, 0x3c, 0x48) if dark else Color8(0x77, 0x7f, 0x8c) if lv == 2 else Color8(0x97, 0x7a, 0x5a)
				draw_rect(Rect2(x * T, top, T, hgt), face)
				draw_rect(Rect2(x * T, top, T, 2), lip)
				draw_rect(Rect2(x * T, top + hgt - 2, T, 2), Color8(0x3e, 0x2d, 0x3c))
				for i in range(4, T, 9):
					draw_rect(Rect2(x * T + i, top + 3, 2, hgt - 5), Color8(0x3e, 0x2d, 0x3c, 90))
			for dx in [-1, 1]:
				var side := Vector2i(x + dx, y)
				if side.x < 0 or side.x >= world.W or world.level(side) >= lv or ramp or world.is_ramp(side):
					continue
				draw_rect(Rect2(x * T - 4 if dx < 0 else (x + 1) * T, y * T, 4, T), Color(0, 0, 0, 0.22))
			if y > 0 and world.level(Vector2i(x, y - 1)) < lv and not ramp:
				draw_rect(Rect2(x * T, y * T, T, 2), Color(1, 1, 1, 0.18))
