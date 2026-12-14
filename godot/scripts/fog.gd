class_name Fog
extends RefCounted
## Brouillard de guerre (surface) : l'inexploré est noir ; ce qui a été vu reste affiché tel quel.
## « visible » sert à cacher les bêtes hors de vue. Le dessin est une petite image (1 pixel par case)
## agrandie et lissée, mise à jour seulement quand elle change.

var W := 0
var H := 0
var explored := PackedByteArray()
var visible := PackedByteArray()
var dirty := true
var image: Image
var texture: ImageTexture


func _init(w: int, h: int) -> void:
	W = w
	H = h
	explored.resize(W * H)
	visible.resize(W * H)


func is_explored(p: Vector2i) -> bool:
	return p.x >= 0 and p.y >= 0 and p.x < W and p.y < H and explored[p.y * W + p.x] == 1


func is_visible(p: Vector2i) -> bool:
	return p.x >= 0 and p.y >= 0 and p.x < W and p.y < H and visible[p.y * W + p.x] == 1


## Une case inconnue à moins de r cases ?
func near_unknown(p: Vector2i, r: int) -> bool:
	for dy in range(-r, r + 1):
		for dx in range(-r, r + 1):
			var x := p.x + dx
			var y := p.y + dy
			if x >= 0 and y >= 0 and x < W and y < H and explored[y * W + x] == 0:
				return true
	return false


## Révèle un disque. Renvoie les cases découvertes pour la première fois.
func reveal(c: Vector2i, r: int, see := true) -> Array[Vector2i]:
	var found: Array[Vector2i] = []
	for y in range(max(0, c.y - r), min(H - 1, c.y + r) + 1):
		for x in range(max(0, c.x - r), min(W - 1, c.x + r) + 1):
			if (x - c.x) * (x - c.x) + (y - c.y) * (y - c.y) > r * r + r:
				continue
			var i := y * W + x
			if see:
				visible[i] = 1
			if explored[i] == 0:
				explored[i] = 1
				dirty = true
				found.append(Vector2i(x, y))
	return found


func clear_visible() -> void:
	visible.fill(0)


func make_texture() -> ImageTexture:
	var data := PackedByteArray()
	data.resize(W * H * 2)
	for i in W * H:
		data[i * 2 + 1] = 0 if explored[i] else 255
	image = Image.create_from_data(W, H, false, Image.FORMAT_LA8, data)
	if texture == null:
		texture = ImageTexture.create_from_image(image)
	else:
		texture.update(image)
	dirty = false
	return texture


## Sauvegarde compacte : plages de 0/1 (« 120a35b… »).
func serialize() -> String:
	var out := ""
	var cur := explored[0]
	var n := 0
	for i in explored.size():
		if explored[i] == cur:
			n += 1
		else:
			out += "%d%s" % [n, "b" if cur else "a"]
			cur = explored[i]
			n = 1
	return out + "%d%s" % [n, "b" if cur else "a"]


func load(s: String) -> void:
	var i := 0
	var num := ""
	for ch in s:
		if ch == "a" or ch == "b":
			var n := int(num)
			for k in n:
				if i + k < explored.size():
					explored[i + k] = 1 if ch == "b" else 0
			i += n
			num = ""
		else:
			num += ch
	dirty = true
