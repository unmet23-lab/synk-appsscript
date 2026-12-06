extends Node2D
## Stylized Pixar-3D 2.5D character driven by pixel-aligned expression WebPs.
## Projects logical 3D lobby coordinates (Vector3) onto the 1080x1920 2.5D stage
## with depth scaling, footsteps bounce, breathing, expression crossfades and mood FX.

signal arrived

const FACES := ["neutral", "happy", "angry", "relieved", "shocked"]
const CHAR_DIR := "res://assets/art/characters/"
const KEY_ALIASES := {
	"d2_thuy_revisit": "d1_nguyen_thuy",
	"d4_group_crisis": "d2_lee_kangmin",
	"d5_staff_burnout": "minji",
	"d5_revenue_audit": "manager",
	"t1_minh_bl_draft": "trade_buyer_minh",
	"t2_minh_fta_co": "trade_buyer_minh",
	"t1_verbal_discount": "trade_lead_kang",
	"t3_demurrage_audit": "trade_lead_kang",
	"t1_choi_delay": "trade_factory_choi",
	"t3_rollover_emergency": "trade_factory_choi",
	"t2_lukas_incoterms": "trade_buyer_lukas",
	"t2_rachel_claim": "trade_buyer_rachel",
	"t3_rachel_annual_contract": "trade_buyer_rachel",
	"lead": "trade_lead_kang",
	"factory": "trade_factory_choi",
	"intern": "jihoon",
}
## Colour grade laid over a single neutral cutout so a missing expression still reads at a glance.
const FACE_TINTS := {
	"neutral": Color(1, 1, 1),
	"happy": Color(1.07, 1.03, 0.9),
	"relieved": Color(0.97, 1.06, 1.0),
	"angry": Color(1.12, 0.84, 0.82),
	"shocked": Color(0.9, 0.95, 1.12),
}

var appearance: Dictionary = {}
var char_key := ""
var face := "neutral"
var voice_pitch := 1.0
var world_pos := Vector3.ZERO

var rig: Node2D
var sprite_back: Sprite2D
var sprite_front: Sprite2D
var fx_layer: Node2D
var cup_badge: Node2D
var textures: Dictionary = {}

var path: Array = []
var speed := 2.0
var walking := false
var walk_t := 0.0
var impatience := 0.0
var trembling := false
var talking := false
var nod_enabled := false
var nod_timer := 3.2
var nod_t := -1.0
var react_bounce := 0.0
var react_shake := 0.0
var fx_accum := 0.0
var t := 0.0
var phase := 0.0
var facing_x := 1.0
var ambient_tint := Color.WHITE
var _wobble := 0.022
## true while the current face is drawn with the neutral cutout plus tint and motion
var face_fallback := false
var face_tint := Color.WHITE
var mood_t := 0.0
var mood_timer := 0.0
var _fade_tween: Tween
var _particles: Array = []


func setup(app: Dictionary, wobble := 0.022, key := "") -> void:
	appearance = app.duplicate(true)
	_wobble = wobble
	phase = randf() * TAU
	voice_pitch = float(app.get("voicePitch", 1.0))
	char_key = _resolve_key(key, app)
	_build()
	_load_textures()
	set_face("neutral")


## Guest ids and cast keys that share another character's art.
static func resolve_alias(key: String) -> String:
	var k := key.strip_edges()
	return str(KEY_ALIASES.get(k, k))


func _resolve_key(key: String, app: Dictionary) -> String:
	var k := key.strip_edges()
	if KEY_ALIASES.has(k):
		return KEY_ALIASES[k]
	if k != "":
		return k
	# Fallback inference from appearance if caller omitted char_key
	var hair := str(app.get("hairStyle", ""))
	var prop := str(app.get("prop", ""))
	var outfit := str(app.get("outfitHex", "")).to_upper()
	if outfit == "#24324A" and hair == "bun":
		return "minji"
	if outfit == "#24324A" and str(app.get("accentHex", "")).to_upper() == "#7FB7E8":
		return "jihoon"
	if outfit == "#1B1F2A" and hair == "glasses":
		return "manager"
	if prop == "coffee":
		return "d1_nguyen_thuy"
	if hair == "sunglasses":
		return "d2_lee_kangmin"
	if hair == "glasses":
		return "d2_emma_clarke"
	if prop == "baby_bag":
		return "d3_jung_family"
	if hair == "cap":
		return "d3_handover_audit"
	if outfit == "#C98FA6":
		return "d1_choi_sujeong"
	if outfit == "#6B4A3A":
		return "d3_drunk_oh"
	return "d1_kim_dohyun"


func _build() -> void:
	rig = Node2D.new()
	add_child(rig)

	sprite_back = Sprite2D.new()
	sprite_back.centered = true
	sprite_back.offset = Vector2(0, -428)
	sprite_back.visible = false
	rig.add_child(sprite_back)

	sprite_front = Sprite2D.new()
	sprite_front.centered = true
	sprite_front.offset = Vector2(0, -428)
	rig.add_child(sprite_front)

	fx_layer = Node2D.new()
	fx_layer.z_index = 6
	add_child(fx_layer)

	cup_badge = _build_cup_badge()
	cup_badge.position = Vector2(142, -255)
	cup_badge.visible = false
	rig.add_child(cup_badge)


func _build_cup_badge() -> Node2D:
	var n := Node2D.new()
	var body := Polygon2D.new()
	body.polygon = PackedVector2Array([Vector2(-24, -30), Vector2(24, -30), Vector2(18, 28), Vector2(-18, 28)])
	body.color = Color(0.98, 0.94, 0.88)
	n.add_child(body)
	var sleeve := Polygon2D.new()
	sleeve.polygon = PackedVector2Array([Vector2(-22, -8), Vector2(22, -8), Vector2(20, 12), Vector2(-20, 12)])
	sleeve.color = Color(0.76, 0.52, 0.28)
	n.add_child(sleeve)
	var lid := Polygon2D.new()
	lid.polygon = PackedVector2Array([Vector2(-28, -38), Vector2(28, -38), Vector2(26, -28), Vector2(-26, -28)])
	lid.color = Color(0.24, 0.18, 0.14)
	n.add_child(lid)
	return n


func _try_load(path_: String) -> Texture2D:
	if ResourceLoader.exists(path_):
		var res = load(path_)
		if res is Texture2D:
			return res
	return null


func _load_textures() -> void:
	textures.clear()
	var neutral := _try_load(CHAR_DIR + char_key + "_neutral.webp")
	if neutral == null:
		neutral = _try_load(CHAR_DIR + "d1_kim_dohyun_neutral.webp")
	textures["neutral"] = neutral
	for f in ["happy", "relieved", "angry", "shocked"]:
		var tex := _try_load(CHAR_DIR + char_key + "_" + f + ".webp")
		if tex != null:
			textures[f] = tex


func _texture_for(f: String) -> Texture2D:
	if textures.has(f) and textures[f] != null:
		return textures[f]
	match f:
		"relieved":
			if textures.has("happy"):
				return textures["happy"]
		"happy":
			if textures.has("relieved"):
				return textures["relieved"]
		"shocked":
			if textures.has("angry"):
				return textures["angry"]
		"angry":
			if textures.has("shocked"):
				return textures["shocked"]
	return textures.get("neutral", null)


# ------------------------------------------------------------------ projection & movement

static func project_world(p: Vector3, height_scale := 1.0) -> Dictionary:
	# Maps logical 3D coordinates (z from -10.2 door to -0.9 counter, x from -1.8 to +1.8)
	# onto the 1080x1920 Pixar lobby canvas so guests stand naturally behind desk_fg (y=1324).
	var depth := clampf((p.z + 10.2) / 9.3, 0.0, 1.0)
	var ease_d := depth * depth * (3.0 - 2.0 * depth)
	var x_spread := lerpf(150.0, 215.0, ease_d)
	var sx := 540.0 + p.x * x_spread
	var sy := lerpf(1215.0, 1524.0, ease_d)
	var sc := lerpf(0.44, 1.18, ease_d) * clampf(height_scale, 0.92, 1.08)
	# Smoothly tuck the queue spot into the right lobby lounge with C1 continuity (no 1-frame jump)
	var q_dx := (p.x - 1.05) / 0.65
	var q_dz := (p.z + 4.5) / 1.4
	var q_w := 1.0 - smoothstep(0.0, 1.0, sqrt(q_dx * q_dx + q_dz * q_dz))
	sx = lerpf(sx, 735.0, q_w)
	sy = lerpf(sy, 1355.0, q_w)
	sc = lerpf(sc, 0.64 * clampf(height_scale, 0.92, 1.08), q_w)
	# Flanking staff at MINJI_SPOT / JIHOON_SPOT stand comfortably behind outer counter corners
	if absf(p.x) > 1.35 and p.z > -3.0:
		sx = 165.0 if p.x < 0.0 else 926.0
		sy = 1475.0
		sc = 0.80 * clampf(height_scale, 0.92, 1.08)
	# Fast fade-in near glass entrance doors so characters are 100% solid long before counter
	var alpha := clampf((p.z + 10.1) / 1.4, 0.0, 1.0)
	var zi := int(round(depth * 100.0))
	if absf(p.x) > 1.35 and p.z > -3.0:
		zi = 68
	return {"pos": Vector2(sx, sy), "scale": sc, "alpha": alpha, "z": zi, "depth": depth}


func _sync_projection() -> void:
	var hs := float(appearance.get("heightScale", 1.0))
	var pr := project_world(world_pos, hs)
	position = pr.pos
	scale = Vector2(pr.scale, pr.scale)
	z_index = pr.z
	modulate.a = pr.alpha


func place_at(p: Vector3, yaw := 0.0) -> void:
	world_pos = p
	path.clear()
	walking = false
	facing_x = -1.0 if sin(yaw) < -0.35 else 1.0
	_sync_projection()


func walk_path(points: Array, spd := 2.0) -> void:
	path = points.duplicate()
	speed = spd
	walking = path.size() > 0


func turn_to(yaw: float, _dur := 0.25) -> void:
	# Subtle polite lean / turn hint for 2.5D portrait without flipping asymmetric props awkwardly
	if absf(yaw) > 2.2:
		# Turning to walk away
		var tw := create_tween()
		tw.tween_property(rig, "scale:x", 0.92, 0.14)
		tw.tween_property(rig, "scale:x", 1.0, 0.14)
	elif absf(yaw) > 0.3:
		var tilt := 0.045 if yaw > 0.0 else -0.045
		var tw := create_tween()
		tw.tween_property(rig, "rotation", tilt, 0.18).set_trans(Tween.TRANS_SINE)
	else:
		var tw := create_tween()
		tw.tween_property(rig, "rotation", 0.0, 0.18).set_trans(Tween.TRANS_SINE)


# ------------------------------------------------------------------ expressions & FX

func set_face(f: String) -> void:
	if not FACES.has(f):
		f = "neutral"
	var prev := face
	face = f
	trembling = (f == "angry" or f == "shocked")
	# no drawn expression: keep the neutral cutout, then let tint, motion and particles carry the mood
	face_fallback = f != "neutral" and _texture_for(f) == textures.get("neutral", null)
	face_tint = FACE_TINTS.get(f, Color.WHITE) if face_fallback else Color.WHITE
	mood_t = 0.0
	mood_timer = 0.0
	var next_tex := _texture_for(f)
	if next_tex != null and sprite_front.texture != next_tex:
		if sprite_front.texture != null:
			sprite_back.texture = sprite_front.texture
			sprite_back.visible = true
			sprite_back.modulate = sprite_front.modulate
			sprite_front.texture = next_tex
			var c0 := _tinted()
			sprite_front.modulate = Color(c0.r, c0.g, c0.b, 0.0)
			if _fade_tween and _fade_tween.is_valid():
				_fade_tween.kill()
			_fade_tween = create_tween()
			_fade_tween.tween_property(sprite_front, "modulate:a", 1.0, 0.16).set_ease(Tween.EASE_OUT)
			_fade_tween.tween_callback(func() -> void:
				if is_instance_valid(sprite_back):
					sprite_back.visible = false)
		else:
			sprite_front.texture = next_tex
			sprite_front.modulate = _tinted()
	elif next_tex != null:
		# same cutout (fallback): only the colour grade changes, eased so it does not pop.
		# The tween replaces any running cross fade or tint, and always ends fully opaque.
		var c1 := _tinted()
		if _fade_tween and _fade_tween.is_valid():
			_fade_tween.kill()
			if is_instance_valid(sprite_back):
				sprite_back.visible = false
		_fade_tween = create_tween()
		_fade_tween.tween_property(sprite_front, "modulate", Color(c1.r, c1.g, c1.b, 1.0), 0.22)
	if prev != f:
		if f == "happy" or f == "relieved":
			react_bounce = 1.0
			_spawn_stars(6 if f == "happy" else 4, f == "relieved")
		elif f == "angry" or f == "shocked":
			react_shake = 1.0
			_spawn_steam(4)
			if f == "shocked":
				_spawn_marks(3)


func _tinted() -> Color:
	return Color(ambient_tint.r * face_tint.r, ambient_tint.g * face_tint.g, ambient_tint.b * face_tint.b, 1.0)


func set_ambient_tint(col: Color) -> void:
	ambient_tint = col
	if is_instance_valid(sprite_front):
		var c := _tinted()
		sprite_front.modulate = Color(c.r, c.g, c.b, sprite_front.modulate.a)
	if is_instance_valid(sprite_back) and sprite_back.visible:
		sprite_back.modulate = col


func set_impatience(v: float) -> void:
	impatience = clampf(v, 0.0, 1.0)


func give_cup() -> void:
	if is_instance_valid(cup_badge):
		cup_badge.visible = true


func _spawn_stars(count: int, soft := false) -> void:
	for i in count:
		var p := Node2D.new()
		var poly := Polygon2D.new()
		var pts := PackedVector2Array()
		for k in 8:
			var ang := k * PI / 4.0
			var rad := 14.0 if k % 2 == 0 else 6.0
			pts.append(Vector2(cos(ang) * rad, sin(ang) * rad))
		poly.polygon = pts
		poly.color = Color(0.62, 0.95, 0.82, 0.92) if soft else Color(1.0, 0.87, 0.36, 0.95)
		p.add_child(poly)
		p.position = Vector2(randf_range(-190.0, 190.0), randf_range(-720.0, -480.0))
		fx_layer.add_child(p)
		_particles.append({
			"node": p,
			"vel": Vector2(randf_range(-28.0, 28.0), randf_range(-115.0, -65.0)),
			"life": 0.0,
			"max_life": randf_range(0.75, 1.15),
			"spin": randf_range(-3.0, 3.0),
			"grow": false,
		})


func _spawn_steam(count: int) -> void:
	for i in count:
		var p := Node2D.new()
		var poly := Polygon2D.new()
		var pts := PackedVector2Array()
		for k in 10:
			var ang := k * TAU / 10.0
			pts.append(Vector2(cos(ang) * 14.0, sin(ang) * 14.0))
		poly.polygon = pts
		poly.color = Color(1.0, 0.48, 0.42, 0.72) if face == "angry" else Color(0.72, 0.88, 1.0, 0.72)
		p.add_child(poly)
		var side := -1.0 if i % 2 == 0 else 1.0
		p.position = Vector2(side * randf_range(110.0, 175.0), randf_range(-740.0, -610.0))
		fx_layer.add_child(p)
		_particles.append({
			"node": p,
			"vel": Vector2(side * randf_range(18.0, 48.0), randf_range(-90.0, -55.0)),
			"life": 0.0,
			"max_life": randf_range(0.55, 0.9),
			"spin": 0.0,
			"grow": true,
		})


## Little exclamation strokes that pop out beside the head on a shocked face.
func _spawn_marks(count: int) -> void:
	for i in count:
		var p := Node2D.new()
		var bar := Polygon2D.new()
		bar.polygon = PackedVector2Array([Vector2(-5, -26), Vector2(5, -26), Vector2(3, 6), Vector2(-3, 6)])
		bar.color = Color(1.0, 0.95, 0.4, 0.95)
		p.add_child(bar)
		var dot := Polygon2D.new()
		var pts := PackedVector2Array()
		for k in 8:
			var a := k * TAU / 8.0
			pts.append(Vector2(cos(a) * 5.0, 16.0 + sin(a) * 5.0))
		dot.polygon = pts
		dot.color = bar.color
		p.add_child(dot)
		var side := -1.0 if i % 2 == 0 else 1.0
		p.position = Vector2(side * randf_range(120.0, 190.0), randf_range(-760.0, -660.0))
		p.rotation = side * randf_range(0.15, 0.45)
		fx_layer.add_child(p)
		_particles.append({
			"node": p,
			"vel": Vector2(side * randf_range(30.0, 60.0), randf_range(-70.0, -40.0)),
			"life": 0.0,
			"max_life": randf_range(0.6, 0.85),
			"spin": 0.0,
			"grow": false,
		})


## While a face is shown with the neutral cutout, keep the mood moving: hops and stars when
## happy, a slow exhale when relieved, a hot shiver when angry, a startled lift when shocked.
func _mood_motion(delta: float) -> Vector4:
	if not face_fallback:
		return Vector4.ZERO
	mood_t += delta
	mood_timer -= delta
	var dy := 0.0
	var dx := 0.0
	var dsx := 0.0
	var dsy := 0.0
	match face:
		"happy":
			var hop := absf(sin(mood_t * 5.2)) * exp(-fmod(mood_t, 1.6) * 1.2)
			dy -= hop * 12.0
			dsy += hop * 0.012
			if mood_timer <= 0.0:
				mood_timer = 1.6
				_spawn_stars(2)
		"relieved":
			var ex := sin(mood_t * 1.6)
			dy += ex * 4.0
			dsy -= ex * 0.01
			dsx += ex * 0.006
			if mood_timer <= 0.0:
				mood_timer = 2.2
				_spawn_stars(1, true)
		"angry":
			dx += sin(mood_t * 47.0) * 3.2
			dsy += absf(sin(mood_t * 3.0)) * 0.01
		"shocked":
			var lift := exp(-mood_t * 3.0)
			dy -= lift * 18.0
			dsy += lift * 0.04
			dsx -= lift * 0.02
			if mood_timer <= 0.0:
				mood_timer = 2.4
				_spawn_marks(2)
	return Vector4(dx, dy, dsx, dsy)


# ------------------------------------------------------------------ frame loop

func _process(delta: float) -> void:
	t += delta

	# Walk path
	if walking and path.size() > 0:
		var target: Vector3 = path[0]
		var diff := target - world_pos
		var dist := diff.length()
		var step := speed * delta
		if dist <= step + 0.02:
			world_pos = target
			path.pop_front()
			if path.is_empty():
				walking = false
				nod_t = 0.0
				arrived.emit()
		else:
			world_pos += diff.normalized() * step
		walk_t += delta * 10.5
		_sync_projection()

	# Living Pixar squash-stretch, breathing, footsteps, talking & reactions
	var ry := 0.0
	var rx := 0.0
	var sx := 1.0
	var sy := 1.0
	var rot := 0.0

	if walking:
		var bob := absf(sin(walk_t))
		ry -= bob * 22.0
		rot += sin(walk_t) * 0.024
		sy = 1.0 + bob * 0.018
		sx = 1.0 - bob * 0.01
	else:
		# Gentle alive breathing
		var breath := sin(t * 2.15 + phase)
		sy = 1.0 + breath * 0.008
		sx = 1.0 - breath * 0.004
		ry -= breath * 2.5
		rot += sin(t * 1.1 + phase) * 0.006

	# Polite greeting nod upon arrival or staff idle nod
	if nod_enabled and not walking:
		nod_timer -= delta
		if nod_timer <= 0.0:
			nod_timer = randf_range(3.6, 5.8)
			nod_t = 0.0
	if nod_t >= 0.0:
		nod_t += delta * 2.6
		if nod_t >= PI:
			nod_t = -1.0
		else:
			var n := sin(nod_t)
			ry += n * 14.0
			rot += n * 0.022
			sy -= n * 0.014
			sx += n * 0.012

	# Talking bounce
	if talking:
		var tk := absf(sin(t * 14.0 + phase))
		ry -= tk * 6.5
		sy += tk * 0.012

	# Happy reaction hop
	if react_bounce > 0.0:
		react_bounce = maxf(0.0, react_bounce - delta * 2.4)
		var b := sin(react_bounce * PI)
		ry -= b * 26.0
		sy += b * 0.032
		sx -= b * 0.02

	# Angry / shocked recoil shake
	if react_shake > 0.0:
		react_shake = maxf(0.0, react_shake - delta * 2.5)
		rx += sin(t * 58.0) * 14.0 * react_shake

	# Impatience tense tremble + periodic steam puff
	if impatience > 0.35 or trembling:
		var amt := maxf(impatience, 0.55 if trembling else 0.0)
		rx += sin(t * 36.0 + phase) * 4.5 * amt
		fx_accum += delta
		if fx_accum >= lerpf(1.3, 0.55, amt):
			fx_accum = 0.0
			_spawn_steam(1)
	else:
		fx_accum = 0.0

	var mood := _mood_motion(delta)
	rx += mood.x
	ry += mood.y
	sx += mood.z
	sy += mood.w

	rig.position = Vector2(rx, ry)
	rig.scale = Vector2(sx, sy)
	if not walking:
		rig.rotation = lerpf(rig.rotation, rot, clampf(delta * 10.0, 0.0, 1.0))
	else:
		rig.rotation = rot

	# Update 2D mood particles
	var i := _particles.size() - 1
	while i >= 0:
		var p: Dictionary = _particles[i]
		p.life += delta
		var nd: Node2D = p.node
		if p.life >= p.max_life or not is_instance_valid(nd):
			if is_instance_valid(nd):
				nd.queue_free()
			_particles.remove_at(i)
		else:
			var u := float(p.life) / float(p.max_life)
			nd.position += (p.vel as Vector2) * delta
			nd.rotation += float(p.spin) * delta
			if p.grow:
				var gs := 0.7 + u * 0.9
				nd.scale = Vector2(gs, gs)
			else:
				var ss := 1.0 - u * 0.35
				nd.scale = Vector2(ss, ss)
			nd.modulate.a = clampf((1.0 - u) * 1.4, 0.0, 1.0)
		i -= 1
