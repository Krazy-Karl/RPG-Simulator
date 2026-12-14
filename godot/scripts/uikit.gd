class_name UiKit
extends RefCounted
## Petits outils d'interface partagés : thème (panneaux Kenney), boutons, icônes, barres, cases de sac.

const GOLD := Color(1.0, 0.82, 0.4)
const MUTED := Color(0.886, 0.796, 0.643)
const TEXT := Color(0.97, 0.94, 0.88)

static var _theme: Theme


static func _box(path: String, margin: int, content: int) -> StyleBoxTexture:
	var s := StyleBoxTexture.new()
	s.texture = load(path)
	s.texture_margin_left = margin
	s.texture_margin_top = margin
	s.texture_margin_right = margin
	s.texture_margin_bottom = margin
	s.content_margin_left = content
	s.content_margin_right = content
	s.content_margin_top = content * 0.7
	s.content_margin_bottom = content * 0.7
	return s


static func _btn_box(path: String, pressed := false) -> StyleBoxTexture:
	var s := StyleBoxTexture.new()
	s.texture = load(path)
	s.texture_margin_left = 12
	s.texture_margin_top = 10
	s.texture_margin_right = 12
	s.texture_margin_bottom = 10 if pressed else 14
	s.content_margin_left = 10
	s.content_margin_right = 10
	s.content_margin_top = 8 if pressed else 6
	s.content_margin_bottom = 7 if pressed else 9
	return s


static func theme() -> Theme:
	if _theme:
		return _theme
	var t := Theme.new()
	t.default_font_size = 15
	t.set_stylebox("panel", "PanelContainer", _box("res://assets/sprites/ui-panel-dark.png", 14, 12))
	t.set_stylebox("normal", "Button", _btn_box("res://assets/sprites/ui-btn.png"))
	t.set_stylebox("hover", "Button", _btn_box("res://assets/sprites/ui-btn.png"))
	t.set_stylebox("pressed", "Button", _btn_box("res://assets/sprites/ui-btn-on-down.png", true))
	t.set_stylebox("hover_pressed", "Button", _btn_box("res://assets/sprites/ui-btn-on-down.png", true))
	var dis := _btn_box("res://assets/sprites/ui-btn.png")
	dis.modulate_color = Color(0.55, 0.5, 0.45)
	t.set_stylebox("disabled", "Button", dis)
	t.set_stylebox("focus", "Button", StyleBoxEmpty.new())
	for c in ["font_color", "font_hover_color", "font_focus_color"]:
		t.set_color(c, "Button", Color.WHITE)
	t.set_color("font_pressed_color", "Button", GOLD)
	t.set_color("font_hover_pressed_color", "Button", GOLD)
	t.set_color("font_disabled_color", "Button", Color(0.75, 0.75, 0.75))
	t.set_color("font_outline_color", "Button", Color(0.15, 0.08, 0.03))
	t.set_constant("outline_size", "Button", 4)
	t.set_color("font_color", "Label", TEXT)
	t.set_color("font_shadow_color", "Label", Color(0, 0, 0, 0.6))
	t.set_constant("shadow_offset_x", "Label", 1)
	t.set_constant("shadow_offset_y", "Label", 1)
	var le := StyleBoxFlat.new()
	le.bg_color = Color(0.1, 0.07, 0.04)
	le.border_color = Color(0.54, 0.38, 0.22)
	le.set_border_width_all(2)
	le.set_corner_radius_all(4)
	le.set_content_margin_all(8)
	t.set_stylebox("normal", "LineEdit", le)
	t.set_stylebox("focus", "LineEdit", le)
	t.set_color("font_color", "LineEdit", TEXT)
	var grab := StyleBoxFlat.new()
	grab.bg_color = Color(0.886, 0.796, 0.643, 0.55)
	grab.set_corner_radius_all(3)
	for s in ["grabber", "grabber_highlight", "grabber_pressed"]:
		t.set_stylebox(s, "VScrollBar", grab)
	var track := StyleBoxFlat.new()
	track.bg_color = Color(0, 0, 0, 0.25)
	track.set_corner_radius_all(3)
	track.content_margin_left = 4
	track.content_margin_right = 4
	t.set_stylebox("scroll", "VScrollBar", track)
	var pbg := StyleBoxFlat.new()
	pbg.bg_color = Color(0, 0, 0, 0.45)
	pbg.set_corner_radius_all(3)
	t.set_stylebox("background", "ProgressBar", pbg)
	_theme = t
	return t


static func button(text: String, cb: Callable, min_w := 0) -> Button:
	var b := Button.new()
	b.text = text
	b.custom_minimum_size = Vector2(min_w, 40)
	b.pressed.connect(func():
		Audio.play("click")
		cb.call())
	return b


static func icon(tex: String, px := 22) -> TextureRect:
	var t := TextureRect.new()
	t.texture = load("res://assets/sprites/%s.png" % tex)
	t.custom_minimum_size = Vector2(px, px)
	t.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	t.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	t.texture_filter = CanvasItem.TEXTURE_FILTER_NEAREST
	return t


static func label(text: String, size := 15, color := TEXT) -> Label:
	var l := Label.new()
	l.text = text
	l.add_theme_font_size_override("font_size", size)
	l.add_theme_color_override("font_color", color)
	return l


static func bar(color: Color) -> ProgressBar:
	var pb := ProgressBar.new()
	pb.show_percentage = false
	pb.custom_minimum_size = Vector2(80, 9)
	pb.max_value = 100.0
	var f := StyleBoxFlat.new()
	f.bg_color = color
	f.set_corner_radius_all(3)
	pb.add_theme_stylebox_override("fill", f)
	return pb


## Case de sac : icône de l'objet et quantité, ou case vide.
static func slot(sl, px := 26) -> Control:
	var p := PanelContainer.new()
	var sb := StyleBoxFlat.new()
	sb.bg_color = Color(0, 0, 0, 0.35)
	sb.border_color = Color(0.54, 0.38, 0.22, 0.8)
	sb.set_border_width_all(1)
	sb.set_corner_radius_all(3)
	p.add_theme_stylebox_override("panel", sb)
	p.custom_minimum_size = Vector2(px, px)
	if sl != null:
		var c := Control.new()
		c.custom_minimum_size = Vector2(px, px)
		var ic := icon("icon-" + sl["item"], px - 6)
		ic.position = Vector2(2, 1)
		c.add_child(ic)
		var n := label(str(sl["n"]), 10 if px < 32 else 12)
		n.add_theme_color_override("font_outline_color", Color.BLACK)
		n.add_theme_constant_override("outline_size", 3)
		n.position = Vector2(px - 16, px - 15)
		c.add_child(n)
		p.add_child(c)
	return p
