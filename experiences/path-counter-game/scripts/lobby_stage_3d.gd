extends Node3D
## Hotel lobby and front counter seen from behind the desk. One fixed first person camera.

const Jelly := preload("res://scripts/jelly_character_3d.gd")
const GLOW := preload("res://shaders/prop_glow.gdshader")
const WOOD := preload("res://shaders/wood_floor.gdshader")
const JELLY_SHADER := preload("res://shaders/jelly_body.gdshader")

const PROP_NAMES := ["passport", "pms", "encoder", "pay", "radio"]
const COUNTER_SPOT := Vector3(0.0, 0.0, -0.9)
const QUEUE_POSTS_X := [0.72, 1.65]
const QUEUE_POSTS_Z := -3.25
const QUEUE_SPOT := Vector3(1.05, 0.0, -4.5)
const DOOR_OUT := Vector3(0.0, 0.0, -10.2)
const DOOR_IN := Vector3(0.0, 0.0, -8.3)
const JIHOON_SPOT := Vector3(1.72, 0.0, -2.15)
const MINJI_SPOT := Vector3(-1.72, 0.0, -2.15)
const MARBLE_BASE := Color(0.95, 0.92, 0.86)
const MARBLE_LUX := Color(0.99, 0.97, 0.94)
## Mobile and compatibility renderers shade at most 8 omni lights per mesh. The lobby keeps 6:
## two shared ceiling lights, the desk lamp, the task light, the espresso bar and the chandelier.
## Pendant bulbs and floor lamp shades only glow through emission.
const MAX_OMNI := 6
const STATUS_COLORS := {
	"VC": Color(0.3, 0.82, 0.5), "VD": Color(0.98, 0.72, 0.25), "OC": Color(0.38, 0.6, 0.98),
	"OD": Color(0.66, 0.48, 0.9), "OOO": Color(0.92, 0.3, 0.3),
}

var camera: Camera3D
var cam_base: Transform3D
var env: Environment
var sun: DirectionalLight3D
var fill: DirectionalLight3D
var pendant_lights: Array = []
var lamp_lights: Array = []
var lamp_bulbs: Array = []
var task_light: OmniLight3D
var sky_mat: StandardMaterial3D
var city_windows: Array = []
var window_glass_mat: StandardMaterial3D

var door_l: Node3D
var door_r: Node3D
var door_open := 0.0

var props: Dictionary = {}
var prop_aabbs: Dictionary = {}
var highlighted: Array = []
var glow_mat: ShaderMaterial
var t := 0.0
var shake_left := 0.0
var shake_strength := 0.0

var mats: Dictionary = {}
var marble_mat: StandardMaterial3D
var encoder_body_mat: StandardMaterial3D
var encoder_led_mat: StandardMaterial3D
var encoder_state := "idle"
var radio_led_mat: StandardMaterial3D
var radio_blink := false
var screen_tiles: Array = []
var receipt_paper: MeshInstance3D
var cash_stack: Node3D
var gift_cup: Node3D

var espresso_bar: Node3D
var lux_set: Node3D
var gold_trims: Node3D
var chandelier_light: OmniLight3D
var lighting_mode := "morning"
var luxury := false
var center_pendant: Node3D

var characters: Array = []
var jihoon: Node3D
var minji: Node3D


func _ready() -> void:
	_build()


# ------------------------------------------------------------------ helpers

func _mat(c: Color, rough := 0.6, metal := 0.0) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = c
	m.roughness = rough
	m.metallic = metal
	# a colour with alpha means real see-through glass, ice or crystal
	if c.a < 0.99:
		m.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	return m


func _emit(c: Color, energy := 1.0) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = c
	m.emission_enabled = true
	m.emission = c
	m.emission_energy_multiplier = energy
	return m


func _box(size: Vector3, pos: Vector3, mat: Material, parent: Node3D = self, rot := Vector3.ZERO) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var b := BoxMesh.new()
	b.size = size
	mi.mesh = b
	mi.position = pos
	mi.rotation = rot
	mi.material_override = mat
	parent.add_child(mi)
	return mi


func _cyl(top: float, bottom: float, h: float, pos: Vector3, mat: Material, parent: Node3D = self, rot := Vector3.ZERO, segs := 24) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var c := CylinderMesh.new()
	c.top_radius = top
	c.bottom_radius = bottom
	c.height = h
	c.radial_segments = segs
	mi.mesh = c
	mi.position = pos
	mi.rotation = rot
	mi.material_override = mat
	parent.add_child(mi)
	return mi


func _sph(r: float, pos: Vector3, mat: Material, parent: Node3D = self, scl := Vector3.ONE) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var s := SphereMesh.new()
	s.radius = r
	s.height = r * 2
	s.radial_segments = 20
	s.rings = 12
	mi.mesh = s
	mi.position = pos
	mi.scale = scl
	mi.material_override = mat
	parent.add_child(mi)
	return mi


func _caps(r: float, h: float, pos: Vector3, mat: Material, parent: Node3D = self, rot := Vector3.ZERO, scl := Vector3.ONE) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var c := CapsuleMesh.new()
	c.radius = r
	c.height = h
	mi.mesh = c
	mi.position = pos
	mi.rotation = rot
	mi.scale = scl
	mi.material_override = mat
	parent.add_child(mi)
	return mi


func _node(pos: Vector3, parent: Node3D = self, rot := Vector3.ZERO) -> Node3D:
	var n := Node3D.new()
	n.position = pos
	n.rotation = rot
	parent.add_child(n)
	return n


func _label3d(text: String, pos: Vector3, size: int, color: Color, parent: Node3D = self, font_path := "res://assets/fonts/SUIT-ExtraBold.otf") -> Label3D:
	var l := Label3D.new()
	l.text = text
	l.position = pos
	l.font_size = size
	l.pixel_size = 0.002
	l.modulate = color
	l.outline_size = 0
	l.font = load(font_path)
	l.shaded = false
	l.double_sided = false
	parent.add_child(l)
	return l


# ------------------------------------------------------------------ build

func _build() -> void:
	mats.cream = _mat(Color(0.96, 0.91, 0.82), 0.85)
	mats.cream_dark = _mat(Color(0.88, 0.8, 0.68), 0.8)
	mats.molding = _mat(Color(0.99, 0.96, 0.9), 0.7)
	mats.walnut = _mat(Color(0.36, 0.22, 0.14), 0.45)
	mats.walnut_dark = _mat(Color(0.24, 0.15, 0.1), 0.5)
	mats.brass = _mat(Color(0.86, 0.66, 0.32), 0.28, 0.85)
	mats.gold = _mat(Color(1.0, 0.78, 0.36), 0.2, 1.0)
	mats.black = _mat(Color(0.08, 0.08, 0.1), 0.35)
	mats.steel = _mat(Color(0.62, 0.64, 0.68), 0.3, 0.7)
	mats.white = _mat(Color(0.97, 0.96, 0.94), 0.6)
	mats.plant = _mat(Color(0.28, 0.55, 0.32), 0.7)
	mats.plant2 = _mat(Color(0.35, 0.64, 0.36), 0.7)
	mats.pot = _mat(Color(0.82, 0.52, 0.36), 0.75)
	marble_mat = _mat(MARBLE_BASE, 0.34)

	glow_mat = ShaderMaterial.new()
	glow_mat.shader = GLOW

	_build_env()
	_build_room()
	_build_lobby()
	_build_counter()
	_build_props()
	_build_upgrade_sets()
	_build_camera()
	set_lighting("morning")


func _build_env() -> void:
	var we := WorldEnvironment.new()
	env = Environment.new()
	env.background_mode = Environment.BG_COLOR
	env.background_color = Color(0.1, 0.1, 0.12)
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color = Color(1.0, 0.92, 0.82)
	env.ambient_light_energy = 0.55
	env.tonemap_mode = Environment.TONE_MAPPER_FILMIC
	env.tonemap_exposure = 1.05
	env.glow_enabled = true
	env.glow_intensity = 0.45
	env.glow_bloom = 0.04
	env.glow_hdr_threshold = 1.1
	we.environment = env
	add_child(we)

	sun = DirectionalLight3D.new()
	sun.shadow_enabled = true
	sun.directional_shadow_mode = DirectionalLight3D.SHADOW_ORTHOGONAL
	sun.directional_shadow_max_distance = 16.0
	sun.shadow_blur = 1.5
	add_child(sun)
	fill = DirectionalLight3D.new()
	fill.shadow_enabled = false
	fill.rotation_degrees = Vector3(-28, 12, 0)
	add_child(fill)
	task_light = OmniLight3D.new()
	task_light.position = Vector3(0.0, 2.2, 0.3)
	task_light.omni_range = 3.2
	task_light.light_color = Color(1.0, 0.9, 0.78)
	add_child(task_light)
	for z in [-6.0, -2.9]:
		var cl := OmniLight3D.new()
		cl.position = Vector3(0.0, 3.1, z)
		cl.omni_range = 6.5
		cl.omni_attenuation = 0.8
		cl.light_color = Color(1.0, 0.82, 0.6)
		cl.set_meta("scale", 1.0 if z < -4.0 else 0.85)
		add_child(cl)
		pendant_lights.append(cl)


func _build_room() -> void:
	# floor
	var floor_mi := MeshInstance3D.new()
	var pm := PlaneMesh.new()
	pm.size = Vector2(9.0, 13.0)
	floor_mi.mesh = pm
	floor_mi.position = Vector3(0, 0, -3.2)
	var fm := ShaderMaterial.new()
	fm.shader = WOOD
	floor_mi.material_override = fm
	add_child(floor_mi)
	# rug
	_box(Vector3(3.0, 0.012, 3.6), Vector3(0, 0.006, -5.6), _mat(Color(0.62, 0.24, 0.22), 0.95))
	_box(Vector3(2.7, 0.014, 3.3), Vector3(0, 0.007, -5.6), _mat(Color(0.78, 0.36, 0.28), 0.95))
	_box(Vector3(1.8, 0.012, 0.9), Vector3(0, 0.006, -8.6), _mat(Color(0.25, 0.22, 0.2), 0.95))
	# ceiling with coffers
	_box(Vector3(9.0, 0.1, 13.0), Vector3(0, 3.65, -3.2), mats.molding)
	for z in [-7.5, -5.0, -2.5]:
		_box(Vector3(8.8, 0.12, 0.18), Vector3(0, 3.55, z), mats.molding)
	_box(Vector3(0.18, 0.12, 12.0), Vector3(-1.5, 3.55, -3.5), mats.molding)
	_box(Vector3(0.18, 0.12, 12.0), Vector3(1.5, 3.55, -3.5), mats.molding)
	# side walls with wainscot and moldings
	for sx in [-1.0, 1.0]:
		var x: float = 4.45 * sx
		_box(Vector3(0.1, 3.6, 13.0), Vector3(x, 1.8, -3.2), mats.cream)
		_box(Vector3(0.04, 1.0, 12.6), Vector3(x - 0.06 * sx, 0.5, -3.2), mats.cream_dark)
		_box(Vector3(0.07, 0.06, 12.6), Vector3(x - 0.08 * sx, 1.02, -3.2), mats.molding)
		_box(Vector3(0.07, 0.14, 12.6), Vector3(x - 0.08 * sx, 0.07, -3.2), mats.walnut_dark)
		_box(Vector3(0.12, 0.16, 12.6), Vector3(x - 0.1 * sx, 3.5, -3.2), mats.molding)
		for i in 5:
			var z := -8.2 + i * 1.9
			_box(Vector3(0.03, 0.62, 1.3), Vector3(x - 0.085 * sx, 0.52, z), mats.molding)
			_box(Vector3(0.03, 0.56, 1.24), Vector3(x - 0.09 * sx, 0.52, z), mats.cream_dark)
		# wall art frames
		_box(Vector3(0.05, 0.9, 1.3), Vector3(x - 0.08 * sx, 2.1, -2.4), mats.gold)
		_box(Vector3(0.05, 0.78, 1.18), Vector3(x - 0.1 * sx, 2.1, -2.4), _mat(Color(0.42, 0.56, 0.62) if sx < 0 else Color(0.82, 0.58, 0.4), 0.9))
	# back wall with door and windows
	var bz := -9.2
	for seg in [[-4.4, -4.0], [-1.7, -1.15], [1.15, 1.7], [4.0, 4.4]]:
		var w: float = seg[1] - seg[0]
		_box(Vector3(w, 3.6, 0.12), Vector3((seg[0] + seg[1]) / 2.0, 1.8, bz), mats.cream)
	for sx in [-1.0, 1.0]:
		var cx: float = 2.85 * sx
		_box(Vector3(2.3, 0.6, 0.12), Vector3(cx, 0.3, bz), mats.cream)
		_box(Vector3(2.3, 0.7, 0.12), Vector3(cx, 3.25, bz), mats.cream)
		# frame and mullions
		_box(Vector3(2.36, 0.08, 0.2), Vector3(cx, 0.62, bz + 0.02), mats.walnut)
		_box(Vector3(2.36, 0.08, 0.2), Vector3(cx, 2.9, bz + 0.02), mats.walnut)
		for mx in [-1.15, -0.38, 0.38, 1.15]:
			_box(Vector3(0.06, 2.3, 0.16), Vector3(cx + mx, 1.76, bz + 0.02), mats.walnut)
		_box(Vector3(2.3, 0.04, 0.14), Vector3(cx, 1.95, bz + 0.02), mats.walnut)
	_box(Vector3(2.3, 1.0, 0.12), Vector3(0, 3.1, bz), mats.cream)
	_box(Vector3(2.5, 0.12, 0.22), Vector3(0, 2.62, bz + 0.04), mats.walnut_dark)
	for sx in [-1.0, 1.0]:
		_box(Vector3(0.1, 2.62, 0.22), Vector3(1.2 * sx, 1.31, bz + 0.04), mats.walnut_dark)
	_label3d("WELCOME", Vector3(0, 3.16, bz + 0.08), 96, Color(0.86, 0.66, 0.32), self, "res://assets/fonts/InterTight-Bold.ttf")
	# glass
	window_glass_mat = _mat(Color(0.75, 0.88, 0.95, 0.18), 0.05)
	window_glass_mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	window_glass_mat.metallic_specular = 0.9
	for sx in [-1.0, 1.0]:
		_box(Vector3(2.3, 2.3, 0.02), Vector3(2.85 * sx, 1.76, bz), window_glass_mat)
	# outside: sky backdrop, street and buildings
	sky_mat = _emit(Color(0.95, 0.85, 0.7), 1.0)
	_box(Vector3(16, 8, 0.1), Vector3(0, 2.5, -13.5), sky_mat)
	_box(Vector3(16, 0.05, 4.5), Vector3(0, -0.02, -11.4), _mat(Color(0.55, 0.55, 0.56), 0.9))
	var bmat := _mat(Color(0.55, 0.5, 0.52), 0.9)
	var bx := -6.5
	var rng := RandomNumberGenerator.new()
	rng.seed = 42
	while bx < 6.5:
		var w := rng.randf_range(1.4, 2.4)
		var h := rng.randf_range(3.0, 6.0)
		_box(Vector3(w, h, 1.0), Vector3(bx + w / 2, h / 2, -12.6), bmat)
		for wy in range(1, int(h / 0.7)):
			for wx in range(int(w / 0.5)):
				if rng.randf() < 0.45:
					var wm := _emit(Color(1.0, 0.82, 0.5), 0.0)
					var win := _box(Vector3(0.22, 0.3, 0.02), Vector3(bx + 0.3 + wx * 0.5, wy * 0.7, -12.08), wm)
					city_windows.append(win)
		bx += w + 0.25
	# door
	door_l = _node(Vector3(-0.56, 0, bz + 0.12))
	door_r = _node(Vector3(0.56, 0, bz + 0.12))
	var dglass := _mat(Color(0.8, 0.92, 0.96, 0.22), 0.05)
	dglass.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	for d in [door_l, door_r]:
		_box(Vector3(1.1, 2.52, 0.03), Vector3(0, 1.28, 0), dglass, d)
		_box(Vector3(1.12, 0.06, 0.05), Vector3(0, 2.52, 0), mats.brass, d)
		_box(Vector3(1.12, 0.1, 0.05), Vector3(0, 0.05, 0), mats.brass, d)
		_box(Vector3(0.04, 2.5, 0.05), Vector3(0.54, 1.27, 0), mats.brass, d)
		_box(Vector3(0.04, 2.5, 0.05), Vector3(-0.54, 1.27, 0), mats.brass, d)
		_box(Vector3(0.6, 0.04, 0.035), Vector3(0, 1.05, 0.0), mats.brass, d)
	_box(Vector3(0.36, 0.08, 0.1), Vector3(0, 2.75, bz + 0.12), mats.black)


func _plant(pos: Vector3, big := false, parent: Node3D = self) -> Node3D:
	var n := _node(pos, parent)
	var s := 1.5 if big else 1.0
	_cyl(0.24 * s, 0.18 * s, 0.5 * s, Vector3(0, 0.25 * s, 0), mats.pot if not big else mats.white, n)
	_cyl(0.25 * s, 0.25 * s, 0.04 * s, Vector3(0, 0.5 * s, 0), mats.walnut_dark, n)
	var rng := RandomNumberGenerator.new()
	rng.seed = int(pos.x * 100 + pos.z * 10)
	for i in 7:
		var a := i * TAU / 7.0
		var r := rng.randf_range(0.08, 0.2) * s
		_sph(rng.randf_range(0.18, 0.26) * s, Vector3(cos(a) * r, (0.75 + rng.randf_range(0, 0.55)) * s, sin(a) * r), mats.plant if i % 2 == 0 else mats.plant2, n, Vector3(1, 1.25, 1))
	return n


func _sofa(pos: Vector3, yaw: float, col: Color) -> void:
	var n := _node(pos, self, Vector3(0, yaw, 0))
	var m := _mat(col, 0.85)
	var md := _mat(col.darkened(0.18), 0.85)
	_box(Vector3(0.9, 0.34, 2.0), Vector3(0, 0.2, 0), md, n)
	_caps(0.2, 1.9, Vector3(0.05, 0.42, 0), m, n, Vector3(PI / 2, 0, 0), Vector3(1.8, 0.7, 1.0))
	_caps(0.18, 1.9, Vector3(-0.34, 0.72, 0), m, n, Vector3(PI / 2, 0, 0), Vector3(1.0, 1.0, 1.6))
	for sz in [-1.0, 1.0]:
		_caps(0.14, 0.8, Vector3(0, 0.5, 0.95 * sz), md, n, Vector3(0, 0, PI / 2))
	for sz in [-0.5, 0.5]:
		_sph(0.16, Vector3(-0.2, 0.7, sz), _mat(Color(0.98, 0.93, 0.8), 0.9), n, Vector3(0.6, 1.0, 1.0))


func _pendant(pos: Vector3) -> Node3D:
	var n := _node(pos)
	_cyl(0.008, 0.008, 3.6 - pos.y, Vector3(0, (3.6 - pos.y) / 2.0, 0), mats.black, n)
	_cyl(0.06, 0.24, 0.24, Vector3(0, 0.0, 0), mats.brass, n)
	var bulb := _sph(0.08, Vector3(0, -0.1, 0), _emit(Color(1.0, 0.85, 0.6), 2.5), n)
	lamp_bulbs.append(bulb)
	return n


func _floor_lamp(pos: Vector3) -> void:
	var n := _node(pos)
	_cyl(0.16, 0.18, 0.04, Vector3(0, 0.02, 0), mats.brass, n)
	_cyl(0.015, 0.015, 1.5, Vector3(0, 0.77, 0), mats.brass, n)
	var shade := _cyl(0.14, 0.24, 0.3, Vector3(0, 1.6, 0), _emit(Color(1.0, 0.9, 0.72), 0.2), n)
	lamp_bulbs.append(shade)


func _build_lobby() -> void:
	_sofa(Vector3(-3.75, 0, -3.9), 0.0, Color(0.27, 0.5, 0.52))
	_sofa(Vector3(3.75, 0, -3.9), PI, Color(0.88, 0.66, 0.32))
	for sx in [-1.0, 1.0]:
		var tbl := _node(Vector3(2.95 * sx, 0, -3.9))
		_cyl(0.32, 0.32, 0.04, Vector3(0, 0.45, 0), marble_mat, tbl)
		_cyl(0.04, 0.04, 0.44, Vector3(0, 0.22, 0), mats.brass, tbl)
		_cyl(0.2, 0.2, 0.02, Vector3(0, 0.01, 0), mats.brass, tbl)
		_sph(0.07, Vector3(0.05, 0.53, 0), _mat(Color(0.95, 0.4, 0.45), 0.6), tbl)
		_plant(Vector3(3.95 * sx, 0, -8.6))
		_plant(Vector3(3.95 * sx, 0, -0.6))
		# the left lamp stands clear of the espresso bar (bar ends at z -5.65, lamp base edge at -5.33)
		_floor_lamp(Vector3(3.95 * sx, 0, -5.15 if sx < 0 else -5.6))
	# the middle pendant hangs higher so the WELCOME sign on the back wall stays readable above it
	# with the luxury remodel the chandelier takes its place, so it hides then
	for x in [-1.7, 0.0, 1.7]:
		var pd := _pendant(Vector3(x, 2.98 if x == 0.0 else 2.65, -5.2))
		if x == 0.0:
			center_pendant = pd
	for x in [-1.0, 1.0]:
		_pendant(Vector3(x, 2.75, -2.9))
	# queue stanchions sit in the waiting area on the right, so the centre aisle to the counter stays clear
	for x in QUEUE_POSTS_X:
		var p := _node(Vector3(x, 0, QUEUE_POSTS_Z))
		_cyl(0.13, 0.15, 0.04, Vector3(0, 0.02, 0), mats.brass, p)
		_cyl(0.025, 0.025, 0.92, Vector3(0, 0.48, 0), mats.brass, p)
		_sph(0.04, Vector3(0, 0.96, 0), mats.brass, p)
	var rope_len: float = QUEUE_POSTS_X[1] - QUEUE_POSTS_X[0]
	_caps(0.022, rope_len + 0.04, Vector3((QUEUE_POSTS_X[0] + QUEUE_POSTS_X[1]) / 2.0, 0.86, QUEUE_POSTS_Z), _mat(Color(0.62, 0.12, 0.16), 0.7), self, Vector3(0, 0, PI / 2), Vector3(1, 1, 1))
	var sign_n := _node(Vector3(2.15, 0, -3.5))
	_cyl(0.12, 0.14, 0.03, Vector3(0, 0.015, 0), mats.brass, sign_n)
	_cyl(0.015, 0.015, 1.1, Vector3(0, 0.56, 0), mats.brass, sign_n)
	_box(Vector3(0.44, 0.3, 0.02), Vector3(0, 1.2, 0), mats.walnut_dark, sign_n)
	var lb := _label3d("여기서\n기다려 주세요", Vector3(0, 1.2, 0.012), 44, Color(1.0, 0.92, 0.75), sign_n)
	lb.pixel_size = 0.0016


func _build_counter() -> void:
	var c := _node(Vector3.ZERO)
	c.name = "Counter"
	# main desk body and work top (deep, so the bottom of the view is all marble)
	_box(Vector3(3.5, 0.9, 1.75), Vector3(0, 0.45, 0.42), mats.walnut, c)
	_box(Vector3(3.6, 0.04, 1.8), Vector3(0, 0.92, 0.42), marble_mat, c)
	# guest side ledge
	_box(Vector3(3.6, 0.12, 0.26), Vector3(0, 1.0, -0.37), mats.walnut_dark, c)
	_box(Vector3(3.66, 0.04, 0.34), Vector3(0, 1.07, -0.39), marble_mat, c)
	_box(Vector3(3.6, 1.08, 0.06), Vector3(0, 0.54, -0.5), mats.walnut, c)
	# side returns
	for sx in [-1.0, 1.0]:
		var x: float = 1.12 * sx
		_box(Vector3(0.46, 1.04, 1.95), Vector3(x, 0.52, -1.45), mats.walnut, c)
		_box(Vector3(0.52, 0.04, 2.0), Vector3(x, 1.06, -1.45), marble_mat, c)
		for i in 4:
			_box(Vector3(0.02, 0.76, 0.36), Vector3(x - 0.24 * sx, 0.5, -0.75 - i * 0.46), mats.walnut_dark, c)
	# leather desk pad, keyboard and memo pad on the work top
	_box(Vector3(1.9, 0.008, 0.95), Vector3(0.0, 0.944, 0.62), _mat(Color(0.16, 0.27, 0.24), 0.7), c)
	_box(Vector3(1.92, 0.01, 0.012), Vector3(0.0, 0.946, 0.145), mats.brass, c)
	# keyboard sits back from the passport tray so the two never overlap
	_box(Vector3(0.44, 0.018, 0.15), Vector3(-0.48, 0.957, 0.48), _mat(Color(0.2, 0.2, 0.23), 0.5), c, Vector3(0, 0.18, 0))
	for i in 3:
		_box(Vector3(0.4, 0.006, 0.032), Vector3(-0.48, 0.968, 0.43 + i * 0.045), _mat(Color(0.32, 0.32, 0.36), 0.6), c, Vector3(0, 0.18, 0))
	_box(Vector3(0.16, 0.012, 0.21), Vector3(0.36, 0.952, 0.56), _mat(Color(1.0, 0.93, 0.6), 0.85), c, Vector3(0, -0.25, 0))
	_cyl(0.007, 0.007, 0.15, Vector3(0.45, 0.958, 0.58), _mat(Color(0.15, 0.25, 0.55)), c, Vector3(PI / 2, 0.4, 0))
	_box(Vector3(0.11, 0.004, 0.07), Vector3(-0.05, 0.95, 0.62), mats.white, c, Vector3(0, 0.3, 0))
	_box(Vector3(0.11, 0.004, 0.07), Vector3(-0.04, 0.954, 0.63), _mat(Color(0.95, 0.9, 0.75)), c, Vector3(0, 0.1, 0))
	# brass bell on ledge
	var bell := _node(Vector3(0.6, 1.09, -0.4), c)
	_cyl(0.05, 0.05, 0.015, Vector3.ZERO, mats.walnut_dark, bell)
	_sph(0.045, Vector3(0, 0.03, 0), mats.brass, bell, Vector3(1, 0.85, 1))
	_cyl(0.008, 0.008, 0.02, Vector3(0, 0.075, 0), mats.brass, bell)
	# little plant and pen cup
	_plant(Vector3(-1.3, 0.94, 0.62), false, c).scale = Vector3.ONE * 0.38
	var pen := _node(Vector3(-1.0, 0.94, 0.7), c)
	_cyl(0.035, 0.035, 0.1, Vector3(0, 0.05, 0), mats.black, pen)
	_cyl(0.004, 0.004, 0.14, Vector3(0.01, 0.1, 0), _mat(Color(0.2, 0.4, 0.8)), pen, Vector3(0, 0, 0.2))
	# desk lamp (bright at night)
	var dl := _node(Vector3(1.22, 0.94, 0.62), c)
	_cyl(0.07, 0.08, 0.02, Vector3(0, 0.01, 0), mats.brass, dl)
	_cyl(0.008, 0.008, 0.34, Vector3(0, 0.18, 0), mats.brass, dl)
	var dshade := _cyl(0.05, 0.11, 0.1, Vector3(0, 0.38, 0), _emit(Color(0.2, 0.42, 0.32), 0.0), dl)
	dshade.material_override = _mat(Color(0.18, 0.4, 0.3), 0.3)
	var dlight := OmniLight3D.new()
	dlight.position = Vector3(0, 0.3, 0)
	dlight.omni_range = 1.4
	dlight.light_color = Color(1.0, 0.8, 0.55)
	dl.add_child(dlight)
	lamp_lights.append(dlight)


func _prop_root(name_: String, pos: Vector3, rot := Vector3.ZERO) -> Node3D:
	var n := _node(pos, self, rot)
	n.name = "Prop_" + name_
	n.set_meta("base_y", pos.y)
	props[name_] = n
	return n


func _build_props() -> void:
	var top := 0.94
	# PMS monitor
	var pms := _prop_root("pms", Vector3(-0.64, top, -0.06), Vector3(0, 0.34, 0))
	_box(Vector3(0.2, 0.015, 0.14), Vector3(0, 0.008, 0), mats.black, pms)
	_box(Vector3(0.035, 0.2, 0.03), Vector3(0, 0.11, -0.02), mats.black, pms)
	_box(Vector3(0.46, 0.3, 0.03), Vector3(0, 0.33, 0), mats.black, pms, Vector3(-0.1, 0, 0))
	var scr := _node(Vector3(0, 0.33, 0.017), pms, Vector3(-0.1, 0, 0))
	_box(Vector3(0.43, 0.27, 0.004), Vector3.ZERO, _emit(Color(0.1, 0.16, 0.26), 1.0), scr)
	_box(Vector3(0.41, 0.035, 0.005), Vector3(0, 0.105, 0.001), _emit(Color(0.3, 0.5, 0.85), 1.2), scr)
	for i in 6:
		var col := i % 3
		var row := i / 3
		var tile := _box(Vector3(0.12, 0.08, 0.005), Vector3(-0.135 + col * 0.135, 0.035 - row * 0.1, 0.002), _emit(Color(0.3, 0.8, 0.5), 1.4), scr)
		screen_tiles.append(tile)
	# passport tray
	var pp := _prop_root("passport", Vector3(-0.27, top, 0.22), Vector3(0, -0.15, 0))
	_box(Vector3(0.3, 0.02, 0.22), Vector3(0, 0.01, 0), mats.walnut_dark, pp)
	for sx in [-1.0, 1.0]:
		_box(Vector3(0.012, 0.03, 0.22), Vector3(0.15 * sx, 0.02, 0), mats.walnut, pp)
	_box(Vector3(0.13, 0.012, 0.18), Vector3(-0.05, 0.026, 0), _mat(Color(0.16, 0.2, 0.42), 0.5), pp, Vector3(0, 0.18, 0))
	_cyl(0.025, 0.025, 0.002, Vector3(-0.05, 0.033, -0.01), mats.gold, pp)
	_box(Vector3(0.12, 0.006, 0.17), Vector3(0.07, 0.024, 0.01), mats.white, pp, Vector3(0, -0.12, 0))
	_box(Vector3(0.08, 0.002, 0.01), Vector3(0.07, 0.028, -0.04), _mat(Color(0.4, 0.4, 0.45)), pp, Vector3(0, -0.12, 0))
	# radio in charger
	var rd := _prop_root("radio", Vector3(0.02, top, 0.3), Vector3(0, -0.1, 0))
	_box(Vector3(0.13, 0.035, 0.09), Vector3(0, 0.018, 0), mats.black, rd)
	_box(Vector3(0.085, 0.2, 0.045), Vector3(0, 0.13, 0), _mat(Color(0.12, 0.12, 0.14), 0.4), rd)
	_box(Vector3(0.06, 0.07, 0.004), Vector3(0, 0.1, 0.024), _mat(Color(0.25, 0.25, 0.28), 0.7), rd)
	_cyl(0.009, 0.009, 0.13, Vector3(-0.025, 0.29, 0), mats.black, rd)
	_cyl(0.014, 0.014, 0.025, Vector3(0.022, 0.24, 0), mats.black, rd)
	radio_led_mat = _emit(Color(1.0, 0.45, 0.15), 0.4)
	_sph(0.011, Vector3(0.022, 0.215, 0.022), radio_led_mat, rd)
	# encoder with blank cards
	var en := _prop_root("encoder", Vector3(0.33, top, 0.16), Vector3(0, -0.25, 0))
	encoder_body_mat = _mat(Color(0.2, 0.21, 0.24), 0.4, 0.2)
	_box(Vector3(0.17, 0.07, 0.21), Vector3(0, 0.035, 0), encoder_body_mat, en)
	_box(Vector3(0.12, 0.012, 0.012), Vector3(0, 0.072, -0.04), mats.black, en)
	_box(Vector3(0.09, 0.004, 0.13), Vector3(0, 0.09, -0.03), _mat(Color(0.95, 0.95, 0.97)), en, Vector3(0.0, 0, 0))
	encoder_led_mat = _emit(Color(0.9, 0.55, 0.2), 1.0)
	_sph(0.013, Vector3(0.055, 0.05, 0.106), encoder_led_mat, en)
	_box(Vector3(0.08, 0.025, 0.004), Vector3(-0.02, 0.045, 0.106), _emit(Color(0.25, 0.5, 0.4), 0.8), en)
	for i in 4:
		_box(Vector3(0.085, 0.004, 0.054), Vector3(-0.16, 0.003 + i * 0.005, -0.05), _mat(Color(0.96, 0.92, 0.8) if i % 2 == 0 else Color(0.9, 0.82, 0.6)), en, Vector3(0, 0.1 * i, 0))
	# card terminal and cash box
	var pay := _prop_root("pay", Vector3(0.64, top, 0.04), Vector3(0, -0.4, 0))
	var pos_n := _node(Vector3(-0.05, 0, 0.06), pay, Vector3(0.0, 0.2, 0))
	_box(Vector3(0.1, 0.04, 0.19), Vector3(0, 0.02, 0), mats.black, pos_n)
	_box(Vector3(0.08, 0.002, 0.06), Vector3(0, 0.041, -0.05), _emit(Color(0.3, 0.75, 0.8), 1.2), pos_n)
	for i in 9:
		_box(Vector3(0.018, 0.006, 0.014), Vector3(-0.024 + (i % 3) * 0.024, 0.042, 0.015 + (i / 3) * 0.022), _mat(Color(0.35, 0.35, 0.38)), pos_n)
	receipt_paper = _box(Vector3(0.05, 0.002, 0.12), Vector3(0, 0.045, -0.15), mats.white, pos_n)
	receipt_paper.visible = false
	var cb := _node(Vector3(0.14, 0, -0.02), pay)
	_box(Vector3(0.24, 0.1, 0.18), Vector3(0, 0.05, 0), mats.steel, cb)
	_box(Vector3(0.245, 0.012, 0.185), Vector3(0, 0.1, 0), _mat(Color(0.5, 0.52, 0.56), 0.3, 0.7), cb)
	_box(Vector3(0.05, 0.02, 0.01), Vector3(0, 0.07, 0.092), mats.brass, cb)
	cash_stack = _node(Vector3(0.14, 0.11, 0.18), pay)
	for i in 4:
		_box(Vector3(0.13, 0.008, 0.06), Vector3(randf_range(-0.01, 0.01), i * 0.009, 0), _mat(Color(0.55, 0.75, 0.55), 0.8), cash_stack, Vector3(0, randf_range(-0.2, 0.2), 0))
	cash_stack.visible = false
	# gift coffee spot on ledge
	gift_cup = _node(Vector3(-0.2, 1.09, -0.42))
	_cyl(0.045, 0.035, 0.14, Vector3(0, 0.07, 0), _mat(Color(0.9, 0.95, 1.0, 0.5), 0.1), gift_cup)
	_cyl(0.04, 0.032, 0.1, Vector3(0, 0.055, 0), _mat(Color(0.32, 0.18, 0.1), 0.2), gift_cup)
	_cyl(0.006, 0.006, 0.12, Vector3(0.01, 0.17, 0), _mat(Color(0.2, 0.6, 0.3)), gift_cup, Vector3(0, 0, 0.15))
	gift_cup.visible = false
	for k in props.keys():
		prop_aabbs[k] = _calc_aabb(props[k])


func _build_upgrade_sets() -> void:
	# espresso bar, left side of lobby
	espresso_bar = _node(Vector3(-3.85, 0, -6.6))
	_box(Vector3(0.7, 1.0, 1.8), Vector3(0, 0.5, 0), mats.walnut, espresso_bar)
	_box(Vector3(0.78, 0.05, 1.9), Vector3(0, 1.02, 0), marble_mat, espresso_bar)
	var mach := _node(Vector3(-0.05, 1.04, -0.35), espresso_bar)
	_box(Vector3(0.4, 0.36, 0.5), Vector3(0, 0.18, 0), mats.steel, mach)
	_box(Vector3(0.41, 0.06, 0.51), Vector3(0, 0.36, 0), _mat(Color(0.78, 0.2, 0.2), 0.4), mach)
	for z in [-0.12, 0.12]:
		_cyl(0.035, 0.035, 0.06, Vector3(0.21, 0.14, z), mats.black, mach, Vector3(0, 0, PI / 2))
	_sph(0.015, Vector3(0.205, 0.28, 0.0), _emit(Color(0.3, 1.0, 0.5), 2.0), mach)
	for i in 4:
		_cyl(0.035, 0.028, 0.08, Vector3(0.1, 1.08, 0.15 + i * 0.12), mats.white, espresso_bar)
	_box(Vector3(0.05, 0.5, 0.9), Vector3(-0.32, 1.85, 0), mats.walnut_dark, espresso_bar)
	var cl := _label3d("COFFEE", Vector3(-0.29, 1.85, 0), 90, Color(1.0, 0.85, 0.55), espresso_bar, "res://assets/fonts/InterTight-Bold.ttf")
	cl.rotation = Vector3(0, PI / 2, 0)
	var bl := OmniLight3D.new()
	bl.position = Vector3(0.3, 1.8, 0)
	bl.omni_range = 2.2
	bl.light_energy = 0.8
	bl.light_color = Color(1.0, 0.8, 0.55)
	espresso_bar.add_child(bl)
	espresso_bar.visible = false
	# luxury: chandelier, large entrance plants
	lux_set = _node(Vector3.ZERO)
	var ch := _node(Vector3(0, 2.85, -4.6), lux_set)
	_cyl(0.01, 0.01, 0.8, Vector3(0, 0.4, 0), mats.gold, ch)
	_sph(0.13, Vector3.ZERO, mats.gold, ch)
	for ring_i in 2:
		var tor := MeshInstance3D.new()
		var tm := TorusMesh.new()
		tm.inner_radius = 0.5 - ring_i * 0.18
		tm.outer_radius = 0.54 - ring_i * 0.18
		tor.mesh = tm
		tor.position = Vector3(0, -0.1 + ring_i * 0.2, 0)
		tor.material_override = mats.gold
		ch.add_child(tor)
		var n := 10 - ring_i * 4
		for i in n:
			var a := i * TAU / n
			var r := 0.52 - ring_i * 0.18
			var cpos := Vector3(cos(a) * r, -0.06 + ring_i * 0.2, sin(a) * r)
			_cyl(0.012, 0.012, 0.08, cpos, mats.white, ch)
			_sph(0.03, cpos + Vector3(0, 0.07, 0), _emit(Color(1.0, 0.86, 0.55), 4.0), ch, Vector3(1, 1.5, 1))
	for i in 12:
		var a := i * TAU / 12.0
		_sph(0.025, Vector3(cos(a) * 0.3, -0.3, sin(a) * 0.3), _mat(Color(0.95, 0.97, 1.0, 0.7), 0.05, 0.3), ch)
	chandelier_light = OmniLight3D.new()
	chandelier_light.position = Vector3(0, -0.2, 0)
	chandelier_light.omni_range = 7.5
	chandelier_light.light_energy = 1.3
	chandelier_light.light_color = Color(1.0, 0.84, 0.58)
	ch.add_child(chandelier_light)
	for sx in [-1.0, 1.0]:
		_plant(Vector3(1.75 * sx, 0, -8.55), true, lux_set)
	lux_set.visible = false
	gold_trims = _node(Vector3.ZERO)
	_box(Vector3(3.68, 0.022, 0.025), Vector3(0, 1.095, -0.565), mats.gold, gold_trims)
	_box(Vector3(3.68, 0.022, 0.025), Vector3(0, 1.095, -0.215), mats.gold, gold_trims)
	_box(Vector3(3.62, 0.03, 0.02), Vector3(0, 0.8, -0.535), mats.gold, gold_trims)
	for sx in [-1.0, 1.0]:
		_box(Vector3(0.022, 0.022, 2.0), Vector3(1.12 * sx - 0.27 * sx, 1.085, -1.45), mats.gold, gold_trims)
	gold_trims.visible = false


func _build_camera() -> void:
	camera = Camera3D.new()
	camera.keep_aspect = Camera3D.KEEP_WIDTH
	camera.fov = 62.0
	camera.near = 0.05
	camera.far = 40.0
	camera.position = Vector3(0, 1.62, 1.6)
	camera.rotation_degrees = Vector3(-10.0, 0, 0)
	add_child(camera)
	camera.current = true
	cam_base = camera.transform


# ------------------------------------------------------------------ lighting and upgrades

func set_lighting(mode: String) -> void:
	lighting_mode = mode
	var night := mode == "night"
	match mode:
		"morning":
			sun.rotation_degrees = Vector3(-24, 205, 0)
			sun.light_color = Color(1.0, 0.86, 0.68)
			sun.light_energy = 1.25
			env.ambient_light_color = Color(1.0, 0.9, 0.78)
			env.ambient_light_energy = 0.62
			sky_mat.emission = Color(1.0, 0.86, 0.66)
			sky_mat.albedo_color = sky_mat.emission
			sky_mat.emission_energy_multiplier = 1.25
			fill.light_energy = 0.55
			fill.light_color = Color(1.0, 0.93, 0.85)
		"afternoon":
			sun.rotation_degrees = Vector3(-52, 160, 0)
			sun.light_color = Color(1.0, 0.98, 0.93)
			sun.light_energy = 1.45
			env.ambient_light_color = Color(0.95, 0.95, 0.96)
			env.ambient_light_energy = 0.66
			sky_mat.emission = Color(0.6, 0.8, 1.0)
			sky_mat.albedo_color = sky_mat.emission
			sky_mat.emission_energy_multiplier = 1.3
			fill.light_energy = 0.6
			fill.light_color = Color(1.0, 0.98, 0.95)
		"night":
			sun.rotation_degrees = Vector3(-40, 180, 0)
			sun.light_color = Color(0.55, 0.62, 0.95)
			sun.light_energy = 0.18
			env.ambient_light_color = Color(0.62, 0.5, 0.46)
			env.ambient_light_energy = 0.2
			sky_mat.emission = Color(0.05, 0.07, 0.16)
			sky_mat.albedo_color = sky_mat.emission
			sky_mat.emission_energy_multiplier = 1.0
			fill.light_energy = 0.3
			fill.light_color = Color(1.0, 0.76, 0.52)
	for l in pendant_lights:
		l.light_energy = (2.0 if night else 0.6) * float(l.get_meta("scale", 1.0))
	for l in lamp_lights:
		l.light_energy = 1.3 if night else 0.0
		l.visible = night
	for b in lamp_bulbs:
		var m := b.material_override as StandardMaterial3D
		if m:
			m.emission_energy_multiplier = (3.0 if night else 1.2)
	for w in city_windows:
		(w.material_override as StandardMaterial3D).emission_energy_multiplier = 1.6 if night else 0.0
		(w.material_override as StandardMaterial3D).albedo_color = Color(1.0, 0.82, 0.5) if night else Color(0.55, 0.6, 0.7)
	task_light.light_energy = 0.7 if night else 0.3
	_apply_luxury_light()


func _apply_luxury_light() -> void:
	if luxury:
		env.ambient_light_energy += 0.03 if lighting_mode == "night" else 0.06
		env.ambient_light_color = env.ambient_light_color.lerp(Color(1.0, 0.85, 0.65), 0.35)
		chandelier_light.light_energy = 1.4 if lighting_mode == "night" else 1.0


func apply_upgrades(owned: Array) -> void:
	var want_encoder := owned.has("fast_encoder")
	encoder_body_mat.albedo_color = Color(0.95, 0.74, 0.34) if want_encoder else Color(0.2, 0.21, 0.24)
	encoder_body_mat.metallic = 0.9 if want_encoder else 0.2
	encoder_body_mat.roughness = 0.25 if want_encoder else 0.4
	espresso_bar.visible = owned.has("espresso_bar")
	luxury = owned.has("luxury_remodel")
	lux_set.visible = luxury
	if is_instance_valid(center_pendant):
		center_pendant.visible = not luxury
	gold_trims.visible = luxury
	marble_mat.albedo_color = Color(0.99, 0.97, 0.94) if luxury else Color(0.95, 0.92, 0.86)
	set_encoder_state(encoder_state)
	set_lighting(lighting_mode)


# ------------------------------------------------------------------ props

func _calc_aabb(n: Node3D) -> AABB:
	var out := AABB()
	var first := true
	for mi in _meshes(n):
		var a: AABB = mi.global_transform * mi.mesh.get_aabb()
		if first:
			out = a
			first = false
		else:
			out = out.merge(a)
	return out.grow(0.015)


func _meshes(n: Node) -> Array:
	var out := []
	for ch in n.get_children():
		if ch is MeshInstance3D:
			out.append(ch)
		out.append_array(_meshes(ch))
	return out


func refresh_prop_bounds() -> void:
	for k in props.keys():
		prop_aabbs[k] = _calc_aabb(props[k])


func set_highlights(names: Array) -> void:
	highlighted = names.duplicate()
	for k in props.keys():
		var on := highlighted.has(k)
		for mi in _meshes(props[k]):
			mi.material_overlay = glow_mat if on else null


func pick_prop(screen_pos: Vector2) -> String:
	var o := camera.project_ray_origin(screen_pos)
	var d := camera.project_ray_normal(screen_pos)
	var best := ""
	var best_t := INF
	for k in prop_aabbs.keys():
		var hit = _ray_aabb(o, d, prop_aabbs[k])
		if hit != null and hit < best_t:
			best_t = hit
			best = k
	return best


func prop_screen_pos(name_: String) -> Vector2:
	var a: AABB = prop_aabbs[name_]
	return camera.unproject_position(a.get_center())


static func _ray_aabb(o: Vector3, d: Vector3, box: AABB):
	var tmin := -INF
	var tmax := INF
	for i in 3:
		if absf(d[i]) < 0.00001:
			if o[i] < box.position[i] or o[i] > box.end[i]:
				return null
		else:
			var t1 := (box.position[i] - o[i]) / d[i]
			var t2 := (box.end[i] - o[i]) / d[i]
			tmin = maxf(tmin, minf(t1, t2))
			tmax = minf(tmax, maxf(t1, t2))
	if tmax >= maxf(tmin, 0.0):
		return maxf(tmin, 0.0)
	return null


func set_room_tiles(rooms: Array) -> void:
	for i in screen_tiles.size():
		if i < rooms.size():
			var c: Color = STATUS_COLORS.get(rooms[i].status, Color.GRAY)
			var m := screen_tiles[i].material_override as StandardMaterial3D
			m.albedo_color = c
			m.emission = c


func set_encoder_state(s: String) -> void:
	encoder_state = s
	var gold := encoder_body_mat.metallic > 0.5
	match s:
		"busy":
			encoder_led_mat.emission = Color(1.0, 0.75, 0.2)
			encoder_led_mat.emission_energy_multiplier = 2.0
		"done":
			encoder_led_mat.emission = Color(0.25, 1.0, 0.4) if gold else Color(0.3, 0.9, 0.45)
			encoder_led_mat.emission_energy_multiplier = 4.0 if gold else 2.5
		_:
			encoder_led_mat.emission = Color(0.3, 1.0, 0.45) if gold else Color(0.9, 0.5, 0.2)
			encoder_led_mat.emission_energy_multiplier = 1.4 if gold else 0.8
	encoder_led_mat.albedo_color = encoder_led_mat.emission


func set_radio_blink(on: bool) -> void:
	radio_blink = on


func show_receipt_paper(on: bool) -> void:
	receipt_paper.visible = on
	if on:
		receipt_paper.scale = Vector3(1, 1, 0.05)
		var tw := create_tween()
		tw.tween_property(receipt_paper, "scale", Vector3.ONE, 0.6)


func show_cash(on: bool) -> void:
	cash_stack.visible = on


func show_gift(on: bool) -> void:
	gift_cup.visible = on


func shake(dur := 0.2, strength := 0.035) -> void:
	shake_left = dur
	shake_strength = strength


# ------------------------------------------------------------------ characters

func make_character(app: Dictionary, wobble := 0.022) -> Node3D:
	var ch: Node3D = Jelly.new()
	add_child(ch)
	ch.setup(app, wobble)
	characters.append(ch)
	return ch


func remove_character(ch: Node3D) -> void:
	characters.erase(ch)
	if ch == jihoon:
		jihoon = null
	if ch == minji:
		minji = null
	ch.queue_free()


func set_staff(show_minji: bool, show_jihoon: bool, cast: Dictionary) -> void:
	if show_minji and minji == null:
		minji = make_character(cast.minji.appearance, 0.016)
		minji.place_at(MINJI_SPOT, deg_to_rad(40))
	elif not show_minji and minji != null:
		remove_character(minji)
	if show_jihoon and jihoon == null:
		jihoon = make_character(cast.jihoon.appearance, 0.016)
		jihoon.place_at(JIHOON_SPOT, deg_to_rad(-40))
		jihoon.nod_enabled = true
	elif not show_jihoon and jihoon != null:
		remove_character(jihoon)


func enter_path() -> Array:
	return [DOOR_IN, Vector3(0, 0, -5.2), Vector3(0, 0, -2.6), COUNTER_SPOT]


func queue_path() -> Array:
	return [DOOR_IN, Vector3(0.35, 0, -5.6), QUEUE_SPOT]


## From the waiting spot back along the rope, round its left post, then down the clear centre aisle.
func queue_to_counter_path() -> Array:
	return [Vector3(1.15, 0, -4.4), Vector3(0.2, 0, -4.4), Vector3(0.0, 0, -2.55), COUNTER_SPOT]


func leave_path() -> Array:
	return [Vector3(-0.35, 0, -2.4), Vector3(-0.5, 0, -5.6), DOOR_IN, DOOR_OUT]


# ------------------------------------------------------------------ frame

func _process(delta: float) -> void:
	t += delta
	# automatic glass doors
	var want_open := false
	for ch in characters:
		if is_instance_valid(ch) and ch.position.z < -7.2:
			want_open = true
	door_open = move_toward(door_open, 1.0 if want_open else 0.0, delta * 1.8)
	var e := door_open * door_open * (3.0 - 2.0 * door_open)
	door_l.position.x = -0.56 - e * 1.08
	door_r.position.x = 0.56 + e * 1.08
	# bounce the props that want a tap
	for k in props.keys():
		var n: Node3D = props[k]
		var base: float = n.get_meta("base_y")
		var target := base
		if highlighted.has(k):
			target = base + 0.018 + absf(sin(t * 4.2)) * 0.03
		n.position.y = lerpf(n.position.y, target, clampf(delta * 14.0, 0, 1))
	# radio LED
	if radio_blink:
		radio_led_mat.emission_energy_multiplier = 4.0 if fmod(t, 0.5) < 0.25 else 0.3
	else:
		radio_led_mat.emission_energy_multiplier = 0.4
	if encoder_state == "busy":
		encoder_led_mat.emission_energy_multiplier = 3.0 if fmod(t, 0.16) < 0.08 else 0.6
	# camera shake
	if shake_left > 0.0:
		shake_left -= delta
		var k2 := clampf(shake_left / 0.2, 0.0, 1.0)
		camera.h_offset = randf_range(-1, 1) * shake_strength * k2
		camera.v_offset = randf_range(-1, 1) * shake_strength * k2
	else:
		camera.h_offset = 0.0
		camera.v_offset = 0.0
