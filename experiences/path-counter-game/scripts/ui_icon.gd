extends Control
## Vector icons drawn with primitives so nothing depends on symbol glyphs in the font.

var kind := "passport"
var color := Color(0.12, 0.14, 0.2)
var accent := Color(0.91, 0.69, 0.29)
var value := 0.0
var on := true


func _init(k := "passport", c := Color(0.12, 0.14, 0.2), a := Color(0.91, 0.69, 0.29)) -> void:
	kind = k
	color = c
	accent = a
	mouse_filter = Control.MOUSE_FILTER_IGNORE


func set_value(v: float) -> void:
	value = v
	queue_redraw()


func _rr(r: Rect2, c: Color, radius := 8.0, filled := true, width := 4.0) -> void:
	var sb := StyleBoxFlat.new()
	sb.set_corner_radius_all(int(radius))
	if filled:
		sb.bg_color = c
	else:
		sb.bg_color = Color(0, 0, 0, 0)
		sb.set_border_width_all(int(width))
		sb.border_color = c
	draw_style_box(sb, r)


func _star(c: Vector2, r: float, col: Color, filled := true) -> void:
	var pts := PackedVector2Array()
	for i in 10:
		var a := -PI / 2 + i * PI / 5
		var rr := r if i % 2 == 0 else r * 0.45
		pts.append(c + Vector2(cos(a), sin(a)) * rr)
	if filled:
		draw_colored_polygon(pts, col)
	else:
		pts.append(pts[0])
		draw_polyline(pts, col, maxf(2.0, r * 0.12), true)


func _draw() -> void:
	var s := size
	var u := minf(s.x, s.y) / 100.0
	var cx := s.x / 2.0
	var cy := s.y / 2.0
	var o := Vector2(cx - 50 * u, cy - 50 * u)
	var P := func(x: float, y: float) -> Vector2: return o + Vector2(x, y) * u
	match kind:
		"passport":
			_rr(Rect2(P.call(22, 10), Vector2(56, 80) * u), color, 8 * u)
			draw_arc(P.call(50, 44), 15 * u, 0, TAU, 32, accent, 3.5 * u, true)
			draw_line(P.call(35, 44), P.call(65, 44), accent, 2.5 * u)
			draw_line(P.call(50, 29), P.call(50, 59), accent, 2.5 * u)
			_rr(Rect2(P.call(34, 70), Vector2(32, 5) * u), accent, 2 * u)
		"pms":
			_rr(Rect2(P.call(10, 14), Vector2(80, 54) * u), color, 7 * u)
			var cols := [Color(0.3, 0.82, 0.5), Color(0.98, 0.72, 0.25), Color(0.38, 0.6, 0.98), Color(0.92, 0.3, 0.3), Color(0.3, 0.82, 0.5), Color(0.66, 0.48, 0.9)]
			for i in 6:
				_rr(Rect2(P.call(17 + (i % 3) * 23, 21 + (i / 3) * 21), Vector2(19, 16) * u), cols[i], 3 * u)
			_rr(Rect2(P.call(44, 68), Vector2(12, 12) * u), color, 2 * u)
			_rr(Rect2(P.call(30, 80), Vector2(40, 7) * u), color, 3 * u)
		"encoder":
			_rr(Rect2(P.call(14, 40), Vector2(72, 44) * u), color, 9 * u)
			_rr(Rect2(P.call(28, 12), Vector2(44, 40) * u), Color(0.97, 0.95, 0.9), 5 * u)
			_rr(Rect2(P.call(34, 20), Vector2(20, 5) * u), accent, 2 * u)
			draw_circle(P.call(72, 62), 6 * u, Color(0.3, 0.95, 0.5))
			_rr(Rect2(P.call(24, 56), Vector2(30, 8) * u), Color(0.25, 0.5, 0.42), 2 * u)
		"pay":
			_rr(Rect2(P.call(10, 18), Vector2(34, 64) * u), color, 7 * u)
			_rr(Rect2(P.call(15, 24), Vector2(24, 16) * u), Color(0.4, 0.8, 0.85), 3 * u)
			for i in 6:
				draw_circle(P.call(20 + (i % 3) * 7, 50 + (i / 3) * 9), 2.6 * u, Color(0.8, 0.8, 0.85))
			_rr(Rect2(P.call(50, 44), Vector2(42, 38) * u), Color(0.55, 0.58, 0.64), 6 * u)
			_rr(Rect2(P.call(50, 40), Vector2(42, 8) * u), Color(0.42, 0.45, 0.5), 3 * u)
			_rr(Rect2(P.call(66, 58), Vector2(10, 5) * u), accent, 2 * u)
		"radio":
			_rr(Rect2(P.call(30, 28), Vector2(40, 64) * u), color, 8 * u)
			draw_line(P.call(38, 30), P.call(38, 6), color, 5 * u, true)
			_rr(Rect2(P.call(37, 48), Vector2(26, 26) * u), Color(0.35, 0.35, 0.4), 4 * u)
			draw_circle(P.call(60, 36), 4.5 * u, accent)
			for i in 3:
				draw_arc(P.call(60, 36), (12 + i * 8) * u, -PI * 0.42, PI * 0.12, 12, accent, 2.6 * u, true)
		"note":
			_rr(Rect2(P.call(16, 12), Vector2(68, 76) * u), Color(1.0, 0.88, 0.45), 6 * u)
			for i in 4:
				_rr(Rect2(P.call(26, 28 + i * 13), Vector2(48 - (i % 2) * 14, 4) * u), Color(0.55, 0.42, 0.2), 2 * u)
		"talk":
			_rr(Rect2(P.call(10, 16), Vector2(80, 54) * u), color, 18 * u)
			draw_colored_polygon(PackedVector2Array([P.call(26, 66), P.call(44, 66), P.call(22, 86)]), color)
			for i in 3:
				draw_circle(P.call(32 + i * 18, 43), 5 * u, accent)
		"next":
			draw_colored_polygon(PackedVector2Array([P.call(24, 18), P.call(78, 50), P.call(24, 82)]), color)
		"sound":
			draw_colored_polygon(PackedVector2Array([P.call(14, 38), P.call(32, 38), P.call(54, 18), P.call(54, 82), P.call(32, 62), P.call(14, 62)]), color)
			if on:
				draw_arc(P.call(56, 50), 16 * u, -PI / 3, PI / 3, 12, color, 5 * u, true)
				draw_arc(P.call(56, 50), 30 * u, -PI / 3, PI / 3, 12, color, 5 * u, true)
			else:
				draw_line(P.call(64, 36), P.call(88, 64), Color(0.95, 0.35, 0.35), 6 * u, true)
				draw_line(P.call(88, 36), P.call(64, 64), Color(0.95, 0.35, 0.35), 6 * u, true)
		"stars":
			var r := s.y * 0.45
			for i in 5:
				var c := Vector2(r + i * r * 2.3, s.y / 2.0)
				_star(c, r, Color(0.86, 0.84, 0.8), true)
				var fillv := clampf(value - i, 0.0, 1.0)
				if fillv > 0.0:
					if fillv >= 0.99:
						_star(c, r, accent, true)
					else:
						_star(c, r * fillv, accent, true)
		"coffee":
			_rr(Rect2(P.call(24, 30), Vector2(44, 52) * u), Color(0.97, 0.95, 0.92), 6 * u)
			_rr(Rect2(P.call(24, 46), Vector2(44, 16) * u), Color(0.55, 0.36, 0.22), 2 * u)
			draw_arc(P.call(72, 52), 10 * u, -PI / 2, PI / 2, 12, Color(0.97, 0.95, 0.92), 5 * u, true)
			for i in 3:
				draw_line(P.call(34 + i * 12, 22), P.call(38 + i * 12, 10), Color(0.8, 0.8, 0.85), 3 * u, true)
		"person":
			draw_circle(P.call(50, 32), 18 * u, Color(0.95, 0.78, 0.62))
			_rr(Rect2(P.call(24, 54), Vector2(52, 38) * u), color, 20 * u)
			_rr(Rect2(P.call(30, 14), Vector2(40, 12) * u), Color(0.2, 0.14, 0.11), 6 * u)
		"chandelier":
			draw_line(P.call(50, 4), P.call(50, 30), accent, 3 * u)
			draw_arc(P.call(50, 46), 34 * u, 0.15, PI - 0.15, 24, accent, 5 * u, true)
			for i in 5:
				var x := 22 + i * 14
				draw_circle(P.call(x, 30 + absf(2 - i) * 6), 5 * u, Color(1.0, 0.9, 0.55))
			draw_circle(P.call(50, 62), 7 * u, accent)
		"lock":
			_rr(Rect2(P.call(24, 44), Vector2(52, 42) * u), color, 8 * u)
			draw_arc(P.call(50, 44), 17 * u, PI, TAU, 16, color, 7 * u, true)
		"led":
			draw_circle(Vector2(cx, cy), minf(cx, cy) * 0.9, color)
			draw_circle(Vector2(cx - cx * 0.25, cy - cy * 0.25), minf(cx, cy) * 0.25, Color(1, 1, 1, 0.6))
		"keycard":
			_rr(Rect2(P.call(8, 22), Vector2(84, 56) * u), color, 8 * u)
			_rr(Rect2(P.call(16, 32), Vector2(22, 14) * u), accent, 3 * u)
			_rr(Rect2(P.call(16, 60), Vector2(50, 5) * u), Color(1, 1, 1, 0.5), 2 * u)
