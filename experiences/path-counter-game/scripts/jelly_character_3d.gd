extends Node3D
## Soft jelly 3D person built from spheres, capsules and cylinders.
## Built from the campaign appearance block: skinHex, outfitHex, accentHex, hairStyle, prop, heightScale.

signal arrived

const JELLY := preload("res://shaders/jelly_body.gdshader")
const FACES := ["neutral", "happy", "angry", "relieved", "shocked"]
const SIZE := 1.12

var appearance: Dictionary = {}
var face := "neutral"
var voice_pitch := 1.0

var body: Node3D
var head: Node3D
var eyes: Array = []
var eye_base_scale := Vector3(1.0, 1.25, 0.6)
var brows: Array = []
var mouths: Dictionary = {}
var mouth_base: Dictionary = {}
var blush: Array = []
var legs: Array = []
var mats: Array = []
var steam: CPUParticles3D
var stars: CPUParticles3D
var hold_cup: Node3D

var path: Array = []
var speed := 1.7
var walking := false
var walk_t := 0.0
var impatience := 0.0
var trembling := false
var talking := false
var nod_enabled := false
var nod_timer := 3.0
var nod_t := -1.0
var blink_timer := 2.0
var blink_left := 0.0
var t := 0.0
var phase := 0.0
var hide_eyes := false


func setup(app: Dictionary, wobble := 0.022) -> void:
	appearance = app
	phase = randf() * TAU
	voice_pitch = float(app.get("voicePitch", 1.0))
	_build(wobble)
	set_face("neutral")


# ------------------------------------------------------------------ build

func _col(key: String, fallback: Color) -> Color:
	var v = appearance.get(key, "")
	if typeof(v) == TYPE_STRING and v.begins_with("#"):
		return Color.html(v)
	return fallback


func _jelly_mat(color: Color, offset: Vector3, wobble: float, rim := 0.42) -> ShaderMaterial:
	var m := ShaderMaterial.new()
	m.shader = JELLY
	m.set_shader_parameter("albedo", color)
	m.set_shader_parameter("rim_color", Color(1.0, 0.86, 0.7).lerp(color.lightened(0.5), 0.35))
	m.set_shader_parameter("rim_strength", rim)
	m.set_shader_parameter("wobble_amp", wobble)
	m.set_shader_parameter("wobble_phase", phase)
	m.set_shader_parameter("part_offset", offset)
	var dark := color.darkened(0.45)
	m.set_shader_parameter("shadow_tint", Color(dark.r + 0.25, dark.g + 0.12, dark.b + 0.18).clamp())
	mats.append(m)
	return m


var _wobble := 0.02


func _part(parent: Node3D, mesh: Mesh, color: Color, pos: Vector3, base: Vector3, scl := Vector3.ONE, rot := Vector3.ZERO, rim := 0.42) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	mi.mesh = mesh
	mi.position = pos
	mi.scale = scl
	mi.rotation = rot
	mi.material_override = _jelly_mat(color, base + pos, _wobble, rim)
	parent.add_child(mi)
	return mi


func _sphere(r: float) -> SphereMesh:
	var s := SphereMesh.new()
	s.radius = r
	s.height = r * 2.0
	s.radial_segments = 24
	s.rings = 14
	return s


func _hemi(r: float) -> SphereMesh:
	var s := _sphere(r)
	s.is_hemisphere = true
	s.height = r
	return s


func _capsule(r: float, h: float) -> CapsuleMesh:
	var c := CapsuleMesh.new()
	c.radius = r
	c.height = h
	c.radial_segments = 20
	c.rings = 6
	return c


func _cyl(top: float, bottom: float, h: float) -> CylinderMesh:
	var c := CylinderMesh.new()
	c.top_radius = top
	c.bottom_radius = bottom
	c.height = h
	c.radial_segments = 20
	return c


func _box(s: Vector3) -> BoxMesh:
	var b := BoxMesh.new()
	b.size = s
	return b


func _hair_color(skin: Color) -> Color:
	var style: String = appearance.get("hairStyle", "short")
	if skin.get_luminance() > 0.86 and style == "glasses":
		return Color(0.72, 0.54, 0.34)
	if style == "bob":
		return Color(0.16, 0.11, 0.1)
	return Color(0.2, 0.14, 0.11)


func _build(wobble: float) -> void:
	_wobble = wobble
	var skin := _col("skinHex", Color(0.95, 0.8, 0.65))
	var outfit := _col("outfitHex", Color(0.2, 0.25, 0.35))
	var accent := _col("accentHex", Color(0.9, 0.7, 0.3))
	var hair := _hair_color(skin)
	var hs := float(appearance.get("heightScale", 1.0)) * SIZE

	body = Node3D.new()
	body.name = "Body"
	body.scale = Vector3(hs, hs, hs)
	add_child(body)
	var zero := Vector3.ZERO

	# legs and shoes
	var pants := outfit.darkened(0.35)
	for sx in [-1.0, 1.0]:
		var leg := _part(body, _capsule(0.09, 0.34), pants, Vector3(0.12 * sx, 0.17, 0.0), zero)
		legs.append(leg)
		_part(leg, _sphere(0.085), Color(0.16, 0.14, 0.14), Vector3(0, -0.14, 0.05), leg.position, Vector3(1.0, 0.6, 1.4))
	# torso
	_part(body, _capsule(0.31, 0.88), outfit, Vector3(0, 0.66, 0), zero, Vector3(1.0, 1.0, 0.9))
	# collar accent ring
	var ring := TorusMesh.new()
	ring.inner_radius = 0.1
	ring.outer_radius = 0.17
	_part(body, ring, accent, Vector3(0, 1.04, 0), zero, Vector3(1, 0.8, 1))
	# arms and hands
	for sx in [-1.0, 1.0]:
		var arm := _part(body, _capsule(0.075, 0.46), outfit.lightened(0.05), Vector3(0.34 * sx, 0.68, 0.02), zero, Vector3.ONE, Vector3(0, 0, 0.2 * sx))
		_part(arm, _sphere(0.07), skin, Vector3(0, -0.24, 0), arm.position)

	# head
	head = Node3D.new()
	head.position = Vector3(0, 1.3, 0.02)
	body.add_child(head)
	var hb := head.position
	_part(head, _sphere(0.28), skin, Vector3.ZERO, hb, Vector3(1.0, 0.96, 0.98), Vector3.ZERO, 0.5)
	# ears
	for sx in [-1.0, 1.0]:
		_part(head, _sphere(0.055), skin.darkened(0.04), Vector3(0.27 * sx, 0.0, 0.0), hb, Vector3(0.6, 1, 1))
	# eyes with a tiny shine
	for sx in [-1.0, 1.0]:
		var e := _part(head, _sphere(0.042), Color(0.09, 0.07, 0.09), Vector3(0.1 * sx, 0.025, 0.245), hb, eye_base_scale)
		var shine := _part(e, _sphere(0.013), Color(1, 1, 1), Vector3(0.014, 0.016, 0.03), e.position)
		(shine.material_override as ShaderMaterial).set_shader_parameter("emission_color", Color(0.9, 0.9, 0.9))
		eyes.append(e)
	# brows
	for sx in [-1.0, 1.0]:
		var b := _part(head, _capsule(0.014, 0.1), hair.darkened(0.2), Vector3(0.1 * sx, 0.115, 0.248), hb, Vector3.ONE, Vector3(0, 0, PI / 2))
		brows.append(b)
	# cheeks
	for sx in [-1.0, 1.0]:
		var c := _part(head, _sphere(0.05), Color(1.0, 0.55, 0.58), Vector3(0.165 * sx, -0.05, 0.21), hb, Vector3(1, 0.55, 0.35))
		blush.append(c)
	# mouths
	var mouth_col := Color(0.42, 0.12, 0.14)
	var mz := 0.255
	mouths.neutral = _part(head, _capsule(0.016, 0.085), mouth_col, Vector3(0, -0.09, mz), hb, Vector3.ONE, Vector3(0, 0, PI / 2))
	mouths.happy = _part(head, _hemi(0.062), mouth_col, Vector3(0, -0.07, mz - 0.01), hb, Vector3(1, 0.9, 0.45), Vector3(0, 0, PI))
	mouths.relieved = _part(head, _hemi(0.06), mouth_col, Vector3(0, -0.08, mz - 0.005), hb, Vector3(1.15, 0.45, 0.4), Vector3(0, 0, PI))
	mouths.angry = _part(head, _hemi(0.05), mouth_col, Vector3(0, -0.11, mz - 0.01), hb, Vector3(1.1, 0.6, 0.42))
	mouths.shocked = _part(head, _sphere(0.04), mouth_col, Vector3(0, -0.1, mz - 0.01), hb, Vector3(0.85, 1.2, 0.45))

	for k in mouths.keys():
		mouth_base[k] = mouths[k].scale
	_build_hair(hair, accent, hb)
	_build_prop(accent, outfit)
	_build_fx()


func _build_hair(hair: Color, accent: Color, hb: Vector3) -> void:
	var style: String = appearance.get("hairStyle", "short")
	var cap_tilt := Vector3(-0.5, 0, 0)
	var cap_up := Vector3(0, 0.045, -0.01)
	match style:
		"bob":
			_part(head, _hemi(0.3), hair, Vector3(0, 0.0, -0.01), hb, Vector3(1.05, 1.0, 1.02), Vector3(-0.22, 0, 0))
			_part(head, _sphere(0.27), hair, Vector3(0, -0.04, -0.09), hb, Vector3(1.08, 0.95, 0.85))
			for sx in [-1.0, 1.0]:
				_part(head, _capsule(0.09, 0.36), hair, Vector3(0.235 * sx, -0.07, 0.03), hb, Vector3(0.75, 1, 0.9))
			_part(head, _sphere(0.2), hair, Vector3(0, 0.17, 0.15), hb, Vector3(1.35, 0.42, 0.62))
		"beret":
			_part(head, _hemi(0.29), hair, cap_up, hb, Vector3(1, 0.85, 1), cap_tilt)
			_part(head, _sphere(0.22), accent, Vector3(0.05, 0.25, -0.03), hb, Vector3(1.25, 0.38, 1.2), Vector3(0, 0, -0.22))
			_part(head, _sphere(0.025), accent.darkened(0.2), Vector3(0.06, 0.34, -0.03), hb)
		"cap":
			_part(head, _hemi(0.29), hair, cap_up, hb, Vector3(1, 0.85, 1), cap_tilt)
			_part(head, _hemi(0.3), accent, Vector3(0, 0.04, -0.01), hb, Vector3(1.02, 0.92, 1.02), Vector3(-0.12, 0, 0))
			_part(head, _cyl(0.19, 0.19, 0.022), accent.darkened(0.12), Vector3(0, 0.08, 0.24), hb, Vector3(1.0, 1.0, 1.25), Vector3(0.18, 0, 0))
		"bun":
			_part(head, _hemi(0.295), hair, cap_up, hb, Vector3(1.02, 0.95, 1.02), Vector3(-0.45, 0, 0))
			_part(head, _sphere(0.12), hair, Vector3(0, 0.27, -0.1), hb)
			_part(head, _cyl(0.07, 0.07, 0.03), accent, Vector3(0, 0.2, -0.1), hb, Vector3.ONE, Vector3(0.6, 0, 0))
		"glasses":
			_part(head, _hemi(0.29), hair, cap_up, hb, Vector3(1, 0.85, 1), cap_tilt)
			var frame := Color(0.3, 0.22, 0.16) if accent.get_luminance() > 0.5 else Color(0.14, 0.14, 0.17)
			for sx in [-1.0, 1.0]:
				var tor := TorusMesh.new()
				tor.inner_radius = 0.047
				tor.outer_radius = 0.066
				_part(head, tor, frame, Vector3(0.1 * sx, 0.025, 0.268), hb, Vector3.ONE, Vector3(PI / 2, 0, 0))
			_part(head, _box(Vector3(0.07, 0.012, 0.012)), frame, Vector3(0, 0.035, 0.275), hb)
		"sunglasses":
			_part(head, _hemi(0.29), hair, cap_up, hb, Vector3(1, 0.85, 1), cap_tilt)
			for sx in [-1.0, 1.0]:
				var lens := _part(head, _sphere(0.068), Color(0.05, 0.05, 0.07), Vector3(0.1 * sx, 0.03, 0.262), hb, Vector3(1.25, 0.85, 0.35))
				(lens.material_override as ShaderMaterial).set_shader_parameter("gloss", 1.4)
			_part(head, _box(Vector3(0.08, 0.016, 0.014)), Color(0.05, 0.05, 0.07), Vector3(0, 0.045, 0.275), hb)
			hide_eyes = true
		_:
			_part(head, _hemi(0.29), hair, cap_up, hb, Vector3(1, 0.85, 1), cap_tilt)
			_part(head, _sphere(0.12), hair, Vector3(0.08, 0.2, 0.17), hb, Vector3(1.4, 0.45, 0.6), Vector3(0, 0, -0.3))


func _build_prop(accent: Color, outfit: Color) -> void:
	var prop: String = appearance.get("prop", "none")
	var z := Vector3.ZERO
	match prop:
		"suitcase":
			var s := Node3D.new()
			s.position = Vector3(0.48, 0, 0.08)
			body.add_child(s)
			var col := accent if accent.get_luminance() < 0.85 else Color(0.36, 0.52, 0.7)
			_part(s, _box(Vector3(0.32, 0.46, 0.2)), col, Vector3(0, 0.29, 0), s.position)
			_part(s, _box(Vector3(0.3, 0.02, 0.21)), col.darkened(0.2), Vector3(0, 0.36, 0), s.position)
			for sx in [-1.0, 1.0]:
				_part(s, _cyl(0.012, 0.012, 0.26), Color(0.3, 0.3, 0.32), Vector3(0.09 * sx, 0.64, -0.06), s.position)
				_part(s, _cyl(0.03, 0.03, 0.03), Color(0.1, 0.1, 0.1), Vector3(0.11 * sx, 0.04, -0.07), s.position, Vector3.ONE, Vector3(0, 0, PI / 2))
			_part(s, _capsule(0.016, 0.22), Color(0.2, 0.2, 0.22), Vector3(0, 0.77, -0.06), s.position, Vector3.ONE, Vector3(0, 0, PI / 2))
		"backpack":
			_part(body, _box(Vector3(0.38, 0.44, 0.2)), accent.darkened(0.1) if accent.get_luminance() > 0.7 else accent, Vector3(0, 0.74, -0.34), z)
			_part(body, _box(Vector3(0.3, 0.16, 0.06)), accent.darkened(0.3), Vector3(0, 0.62, -0.46), z)
			for sx in [-1.0, 1.0]:
				_part(body, _box(Vector3(0.05, 0.42, 0.03)), Color(0.15, 0.15, 0.16), Vector3(0.15 * sx, 0.8, 0.27), z, Vector3.ONE, Vector3(-0.1, 0, 0))
		"coffee":
			hold_cup = _make_cup(body, Vector3(0.36, 0.5, 0.14))
		"baby_bag":
			var bag := _part(body, _box(Vector3(0.32, 0.26, 0.15)), Color(0.98, 0.83, 0.55).lerp(accent, 0.4), Vector3(-0.42, 0.5, 0.06), z)
			_part(bag, _box(Vector3(0.04, 0.5, 0.02)), accent.darkened(0.25), Vector3(0.1, 0.32, 0), bag.position, Vector3.ONE, Vector3(0, 0, -0.5))
			_part(bag, _sphere(0.05), Color(0.6, 0.85, 0.95), Vector3(0, 0.02, 0.08), bag.position, Vector3(1, 1, 0.4))


func _make_cup(parent: Node3D, pos: Vector3) -> Node3D:
	var cup := Node3D.new()
	cup.position = pos
	parent.add_child(cup)
	_part(cup, _cyl(0.05, 0.042, 0.14), Color(0.97, 0.95, 0.92), Vector3.ZERO, pos)
	_part(cup, _cyl(0.052, 0.048, 0.05), Color(0.55, 0.36, 0.22), Vector3(0, -0.01, 0), pos)
	_part(cup, _cyl(0.054, 0.054, 0.018), Color(0.25, 0.2, 0.18), Vector3(0, 0.075, 0), pos)
	return cup


func give_cup() -> void:
	if hold_cup == null:
		hold_cup = _make_cup(body, Vector3(-0.36, 0.5, 0.14))


func _build_fx() -> void:
	# angry steam puffs
	steam = CPUParticles3D.new()
	steam.emitting = false
	steam.amount = 16
	steam.lifetime = 0.9
	steam.position = Vector3(0, 1.62, 0)
	steam.emission_shape = CPUParticles3D.EMISSION_SHAPE_SPHERE
	steam.emission_sphere_radius = 0.18
	steam.direction = Vector3(0, 1, 0)
	steam.spread = 35.0
	steam.gravity = Vector3(0, 0.6, 0)
	steam.initial_velocity_min = 0.5
	steam.initial_velocity_max = 0.9
	steam.scale_amount_min = 0.6
	steam.scale_amount_max = 1.3
	var sm := _sphere(0.06)
	var smat := StandardMaterial3D.new()
	smat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	smat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	smat.vertex_color_use_as_albedo = true
	smat.albedo_color = Color(1, 1, 1, 1)
	sm.material = smat
	steam.mesh = sm
	var grad := Gradient.new()
	grad.set_color(0, Color(1.0, 0.35, 0.3, 0.85))
	grad.set_color(1, Color(1.0, 0.6, 0.55, 0.0))
	steam.color_ramp = grad
	body.add_child(steam)
	# happy stars
	stars = CPUParticles3D.new()
	stars.emitting = false
	stars.one_shot = true
	stars.explosiveness = 0.9
	stars.amount = 14
	stars.lifetime = 1.1
	stars.position = Vector3(0, 1.45, 0.1)
	stars.direction = Vector3(0, 1, 0.3)
	stars.spread = 70.0
	stars.gravity = Vector3(0, -1.2, 0)
	stars.initial_velocity_min = 1.0
	stars.initial_velocity_max = 1.8
	stars.angular_velocity_min = -180
	stars.angular_velocity_max = 180
	stars.scale_amount_min = 0.7
	stars.scale_amount_max = 1.3
	var star := _star_mesh(0.07)
	var stmat := StandardMaterial3D.new()
	stmat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	stmat.cull_mode = BaseMaterial3D.CULL_DISABLED
	stmat.billboard_mode = BaseMaterial3D.BILLBOARD_PARTICLES
	stmat.vertex_color_use_as_albedo = true
	stmat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	star.surface_set_material(0, stmat)
	stars.mesh = star
	var sg := Gradient.new()
	sg.set_color(0, Color(1.0, 0.9, 0.4, 1))
	sg.set_color(1, Color(1.0, 0.75, 0.3, 0))
	stars.color_ramp = sg
	body.add_child(stars)


static func _star_mesh(r: float) -> ArrayMesh:
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	var pts := []
	for i in 10:
		var a := PI / 2 + i * PI / 5
		var rr := r if i % 2 == 0 else r * 0.45
		pts.append(Vector3(cos(a) * rr, sin(a) * rr, 0))
	for i in 10:
		st.set_normal(Vector3(0, 0, 1))
		st.add_vertex(Vector3.ZERO)
		st.add_vertex(pts[i])
		st.add_vertex(pts[(i + 1) % 10])
	return st.commit()


# ------------------------------------------------------------------ expression

func set_face(f: String) -> void:
	if not FACES.has(f):
		f = "neutral"
	face = f
	for k in mouths.keys():
		mouths[k].visible = (k == f)
	var b_rot := 0.0
	var b_y := 0.115
	var eye_s := eye_base_scale
	var cheeks := false
	match f:
		"happy":
			b_rot = 0.12
			b_y = 0.13
			eye_s = Vector3(1.0, 0.75, 0.6)
			cheeks = true
		"relieved":
			b_rot = 0.2
			b_y = 0.12
			eye_s = Vector3(1.1, 0.28, 0.6)
			cheeks = true
		"angry":
			b_rot = -0.45
			b_y = 0.095
			eye_s = Vector3(1.0, 0.9, 0.6)
		"shocked":
			b_rot = 0.0
			b_y = 0.15
			eye_s = Vector3(1.25, 1.55, 0.6)
	for i in brows.size():
		var sx := -1.0 if i == 0 else 1.0
		brows[i].rotation = Vector3(0, 0, PI / 2 + b_rot * sx)
		brows[i].position.y = b_y
	for e in eyes:
		e.scale = eye_s
		e.visible = not hide_eyes
	for c in blush:
		c.visible = cheeks or f == "angry"
		(c.material_override as ShaderMaterial).set_shader_parameter("albedo", Color(0.95, 0.3, 0.3) if f == "angry" else Color(1.0, 0.58, 0.6))
	trembling = (f == "angry")
	steam.emitting = (f == "angry")
	if f == "happy":
		stars.restart()
		stars.emitting = true


func set_impatience(v: float) -> void:
	impatience = clampf(v, 0.0, 1.0)


# ------------------------------------------------------------------ movement

func walk_path(points: Array, spd := 1.7) -> void:
	path = points.duplicate()
	speed = spd
	walking = not path.is_empty()


func place_at(p: Vector3, yaw := 0.0) -> void:
	path = []
	walking = false
	position = p
	rotation.y = yaw


func turn_to(yaw: float, dur := 0.35) -> void:
	var tw := create_tween()
	tw.tween_property(self, "rotation:y", yaw, dur).set_trans(Tween.TRANS_BACK).set_ease(Tween.EASE_OUT)


func _process(delta: float) -> void:
	t += delta
	if walking and not path.is_empty():
		var target: Vector3 = path[0]
		var to := target - position
		to.y = 0
		var dist := to.length()
		var step := speed * delta
		if dist <= step:
			position = Vector3(target.x, position.y, target.z)
			path.pop_front()
			if path.is_empty():
				walking = false
				body.position.y = 0
				arrived.emit()
		else:
			var dir := to / dist
			position += dir * step
			var want := atan2(dir.x, dir.z)
			rotation.y = lerp_angle(rotation.y, want, clampf(delta * 10.0, 0, 1))
		walk_t += delta
		var hop := absf(sin(walk_t * 9.0))
		body.position.y = hop * 0.07
		body.scale = Vector3.ONE * float(appearance.get("heightScale", 1.0)) * SIZE * Vector3(1.0 + (1.0 - hop) * 0.05, 1.0 - (1.0 - hop) * 0.07, 1.0)
		for i in legs.size():
			legs[i].position.y = 0.17 + maxf(0.0, sin(walk_t * 9.0 + i * PI)) * 0.05
	else:
		var hs := float(appearance.get("heightScale", 1.0)) * SIZE
		body.scale = body.scale.lerp(Vector3.ONE * hs, clampf(delta * 8.0, 0, 1))
		# impatience: rocking and foot tapping
		body.rotation.z = sin(t * 5.5) * 0.045 * impatience
		for i in legs.size():
			var tap := maxf(0.0, sin(t * 9.0 + i * PI)) * 0.04 * impatience if i == 1 else 0.0
			legs[i].position.y = 0.17 + tap
		body.position.y = 0.0
	# tremble when angry
	if trembling:
		body.position.x = randf_range(-1.0, 1.0) * 0.012
	else:
		body.position.x = 0.0
	# blink
	blink_timer -= delta
	if blink_timer <= 0.0 and blink_left <= 0.0:
		blink_left = 0.12
		blink_timer = randf_range(2.0, 4.2)
	if blink_left > 0.0:
		blink_left -= delta
		for e in eyes:
			e.scale.y = 0.12 if blink_left > 0.0 else _eye_y()
	# talking mouth
	var m: Node3D = mouths.get(face)
	if m and mouth_base.has(face):
		var base: Vector3 = mouth_base[face]
		var k := (0.55 + absf(sin(t * 15.0)) * 0.8) if talking else 1.0
		m.scale = Vector3(base.x, base.y * k, base.z)
	# nod
	if nod_enabled:
		nod_timer -= delta
		if nod_timer <= 0.0:
			nod_timer = randf_range(3.5, 6.0)
			nod_t = 0.0
		if nod_t >= 0.0:
			nod_t += delta
			head.rotation.x = sin(nod_t * 9.0) * 0.22 if nod_t < 0.7 else 0.0
			if nod_t >= 0.7:
				nod_t = -1.0
	else:
		head.rotation.x = sin(t * 1.3 + phase) * 0.03


func _eye_y() -> float:
	match face:
		"happy": return 0.75
		"relieved": return 0.28
		"angry": return 0.9
		"shocked": return 1.55
	return eye_base_scale.y
