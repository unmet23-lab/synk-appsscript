extends Node2D
## High-craft Pixar-3D 2.5D boutique hotel lobby and front counter stage.
## Uses 3 pixel-locked depth layers (lobby backdrop -> characters -> marble desk foreground)
## plus 5 independent tactile desk props, live PMS room tiles, clickable brass service bell,
## ambient lighting modes (morning/afternoon/night/luxury), and mouse/camera 2.5D parallax.

const Char25D := preload("res://scripts/pixar_character_25d.gd")

const W := 1080.0
const H := 1920.0
const BG_SCALE := 1.48
const PROP_NAMES := ["passport", "pms", "encoder", "pay", "radio"]

const COUNTER_SPOT := Vector3(0.0, 0.0, -0.9)
const QUEUE_SPOT := Vector3(1.05, 0.0, -4.5)
const DOOR_OUT := Vector3(0.0, 0.0, -10.2)
const DOOR_IN := Vector3(0.0, 0.0, -8.3)
const JIHOON_SPOT := Vector3(1.72, 0.0, -2.15)
const MINJI_SPOT := Vector3(-1.72, 0.0, -2.15)

const STATUS_COLORS := {
	"VC": Color("#22c55e"),
	"VD": Color("#f59e0b"),
	"OC": Color("#3b82f6"),
	"OD": Color("#a855f7"),
	"OOO": Color("#ef4444"),
}

const ART_LOBBY := "res://assets/art/lobbies/"
const ART_PROP := "res://assets/art/props/"

## Desk layouts per job: texture, centre, sprite scale, hit box. Hit boxes stay disjoint left to right.
const LAYOUTS := {
	"hotel": {
		"pms": ["prop_pms.webp", Vector2(118.0, 1372.0), 0.48, Vector2(202.0, 168.0)],
		"passport": ["prop_passport.webp", Vector2(322.0, 1418.0), 0.42, Vector2(176.0, 129.0)],
		"radio": ["prop_radio.webp", Vector2(494.0, 1384.0), 0.38, Vector2(100.0, 186.0)],
		"encoder": ["prop_encoder.webp", Vector2(664.0, 1412.0), 0.42, Vector2(176.0, 150.0)],
		"pay": ["prop_pay.webp", Vector2(852.0, 1410.0), 0.42, Vector2(176.0, 160.0)],
		"bell": ["prop_bell.webp", Vector2(1008.0, 1365.0), 0.25, Vector2(106.0, 100.0)],
	},
	"trade": {
		"pms": ["prop_trade_erp.webp", Vector2(112.0, 1356.0), 0.45, Vector2(190.0, 184.0)],
		"passport": ["prop_trade_docs.webp", Vector2(312.0, 1420.0), 0.40, Vector2(170.0, 124.0)],
		"radio": ["prop_trade_phone.webp", Vector2(494.0, 1418.0), 0.34, Vector2(150.0, 104.0)],
		"encoder": ["prop_trade_stamp.webp", Vector2(668.0, 1414.0), 0.40, Vector2(160.0, 140.0)],
		"pay": ["prop_trade_sample.webp", Vector2(852.0, 1396.0), 0.38, Vector2(160.0, 164.0)],
		"bell": ["prop_trade_clock.webp", Vector2(1008.0, 1362.0), 0.24, Vector2(106.0, 104.0)],
	},
}
const TRADE_LIGHTS := ["trade_morning", "trade_afternoon", "trade_evening"]

var stage_layer: CanvasLayer
var room_bg_group: Node2D
var char_layer: Node2D
var room_fg_group: Node2D

var lobby_bg: Sprite2D
var lobby_tint: ColorRect
var sun_motes: Node2D
var lux_sparkles: Node2D
var espresso_sprite: Sprite2D
var espresso_steam: Node2D
var desk_shadow: Polygon2D
var desk_fg: Sprite2D

var props: Dictionary = {}
var prop_rects: Dictionary = {}
var prop_base_pos: Dictionary = {}
var prop_base_scale: Dictionary = {}
var prop_halos: Dictionary = {}
var prop_bounce: Dictionary = {}
var highlighted: Array = []

var pms_tiles: Array = []
var encoder_sprite: Sprite2D
var encoder_led: Polygon2D
var encoder_card_glow: Polygon2D
var encoder_state := "idle"
var radio_led: Polygon2D
var radio_ring: Node2D
var radio_blink := false
var receipt_paper: Polygon2D
var cash_stack: Node2D
var gift_cup: Node2D

var lighting_mode := "morning"
var job_theme := "hotel"
var prop_root: Node2D
var side_key := ""
var luxury := false
var fast_encoder := false
var has_espresso := false
## upgrade looks: trade ERP auto match, trade world clock board, trade sample showroom,
## hotel VIP tablet (gold frame when a VIP is at the desk), hotel executive lounge (Day 4~5)
var erp_auto := false
var world_clock := false
var showroom := false
var vip_tablet := false
var vip_alert := false
var lounge := false
var art_key_now := "morning"

var erp_overlay: Node2D
var erp_frame: Line2D
var vip_tablet_node: Node2D
var vip_frame: Line2D
var vip_memo_tag: Node2D
var clock_board: Node2D
var clock_labels: Array = []
var showroom_fx: Node2D
var lounge_fx: Node2D
var lounge_rim: Node2D
var _show_data: Array = []
var _lounge_data: Array = []
var _colon_on := true
## Seoul time on the world clock board, kept in step with the HUD work clock (main.gd _draw_clock).
var clock_hour := 9
var clock_min := 0
var has_clock_time := false

var characters: Array = []
var jihoon: Node = null
var minji: Node = null

var t := 0.0
var shake_left := 0.0
var shake_strength := 0.0
var px := 0.0
var py := 0.0
var tx := 0.0
var ty := 0.0
var _motes_data: Array = []
var _steam_data: Array = []
var _lux_data: Array = []
var _tex_cache: Dictionary = {}


func _ready() -> void:
	_build()


func _tex(path_: String) -> Texture2D:
	if _tex_cache.has(path_):
		return _tex_cache[path_]
	if ResourceLoader.exists(path_):
		var res = load(path_)
		if res is Texture2D:
			_tex_cache[path_] = res
			return res
	return null


func _ellipse_poly(rx: float, ry: float, col: Color, segs := 24) -> Polygon2D:
	var p := Polygon2D.new()
	var pts := PackedVector2Array()
	for i in segs:
		var a := float(i) * TAU / float(segs)
		pts.append(Vector2(cos(a) * rx, sin(a) * ry))
	p.polygon = pts
	p.color = col
	return p


func _build() -> void:
	stage_layer = CanvasLayer.new()
	stage_layer.layer = 0
	add_child(stage_layer)

	# 1. Background group (lobby + sunlit motes + espresso upgrade)
	room_bg_group = Node2D.new()
	room_bg_group.z_index = -50
	stage_layer.add_child(room_bg_group)

	lobby_bg = Sprite2D.new()
	lobby_bg.position = Vector2(W * 0.5, H * 0.5)
	lobby_bg.scale = Vector2(BG_SCALE, BG_SCALE)
	lobby_bg.texture = _tex(ART_LOBBY + "lobby_morning.webp")
	room_bg_group.add_child(lobby_bg)

	lobby_tint = ColorRect.new()
	lobby_tint.position = Vector2(-40, -40)
	lobby_tint.size = Vector2(W + 80, H + 80)
	lobby_tint.color = Color(0, 0, 0, 0)
	lobby_tint.mouse_filter = Control.MOUSE_FILTER_IGNORE
	room_bg_group.add_child(lobby_tint)

	sun_motes = Node2D.new()
	room_bg_group.add_child(sun_motes)
	for i in 16:
		var dot := _ellipse_poly(randf_range(3.0, 7.0), randf_range(3.0, 7.0), Color(1.0, 0.94, 0.76, 0.45), 10)
		var base := Vector2(randf_range(120.0, 960.0), randf_range(320.0, 1180.0))
		dot.position = base
		sun_motes.add_child(dot)
		_motes_data.append({"node": dot, "base": base, "spd": randf_range(0.35, 0.85), "ph": randf() * TAU, "amp": randf_range(14.0, 32.0)})

	lux_sparkles = Node2D.new()
	lux_sparkles.visible = false
	room_bg_group.add_child(lux_sparkles)
	for i in 12:
		var sp := Polygon2D.new()
		var pts := PackedVector2Array()
		for k in 8:
			var ang := k * PI / 4.0
			var rad := 10.0 if k % 2 == 0 else 3.0
			pts.append(Vector2(cos(ang) * rad, sin(ang) * rad))
		sp.polygon = pts
		sp.color = Color(1.0, 0.93, 0.68, 0.85)
		sp.position = Vector2(randf_range(380.0, 700.0), randf_range(260.0, 560.0))
		lux_sparkles.add_child(sp)
		_lux_data.append({"node": sp, "ph": randf() * TAU, "spd": randf_range(2.2, 4.4)})

	# Espresso bar upgrade on far-left lobby lounge
	espresso_sprite = Sprite2D.new()
	espresso_sprite.texture = _tex(ART_PROP + "prop_espresso.webp")
	espresso_sprite.position = Vector2(142.0, 1175.0)
	espresso_sprite.scale = Vector2(0.56, 0.56)
	espresso_sprite.visible = false
	room_bg_group.add_child(espresso_sprite)

	espresso_steam = Node2D.new()
	espresso_steam.position = Vector2(182.0, 1082.0)
	espresso_steam.visible = false
	room_bg_group.add_child(espresso_steam)
	for i in 5:
		var puff := _ellipse_poly(10.0, 10.0, Color(1.0, 0.98, 0.94, 0.35), 10)
		espresso_steam.add_child(puff)
		_steam_data.append({"node": puff, "phase": float(i) * 0.2, "x": randf_range(-12.0, 14.0)})

	_build_upgrade_backdrops()

	# 2. Middle character layer (sandwiched behind desk_fg for genuine 2.5D depth)
	char_layer = Node2D.new()
	char_layer.z_index = 0
	stage_layer.add_child(char_layer)

	# 3. Foreground group (pixel-locked to room_bg_group so marble counter edge NEVER splits!)
	room_fg_group = Node2D.new()
	room_fg_group.z_index = 200
	stage_layer.add_child(room_fg_group)

	desk_shadow = _ellipse_poly(255.0, 26.0, Color(0.18, 0.11, 0.06, 0.26), 28)
	desk_shadow.position = Vector2(540.0, 1326.0)
	desk_shadow.modulate.a = 0.0
	room_fg_group.add_child(desk_shadow)

	desk_fg = Sprite2D.new()
	desk_fg.position = Vector2(W * 0.5, H * 0.5)
	desk_fg.scale = Vector2(BG_SCALE, BG_SCALE)
	desk_fg.texture = _tex(ART_LOBBY + "desk_fg_morning.webp")
	room_fg_group.add_child(desk_fg)

	# executive lounge gold rim along the counter edge (drawn over the desk, under the props)
	lounge_rim = Node2D.new()
	lounge_rim.visible = false
	room_fg_group.add_child(lounge_rim)
	lounge_rim.add_child(_rect_poly(Rect2(0, 1274, W, 18), Color(1.0, 0.8, 0.36, 0.28)))
	lounge_rim.add_child(_rect_poly(Rect2(0, 1280, W, 5), Color(1.0, 0.88, 0.5, 0.95)))

	_build_props()


func _add_prop(key: String, tex_name: String, pos: Vector2, sc: float, hit_size: Vector2) -> Node2D:
	var root := Node2D.new()
	root.position = pos
	prop_root.add_child(root)

	# Soft contact shadow on the desk top
	var sh := _ellipse_poly(hit_size.x * 0.44, 18.0, Color(0.18, 0.11, 0.05, 0.28), 22)
	sh.position = Vector2(0, hit_size.y * 0.36)
	root.add_child(sh)

	# Warm golden active-step glow ring
	var halo := _ellipse_poly(hit_size.x * 0.54, hit_size.y * 0.28, Color(1.0, 0.82, 0.32, 0.0), 26)
	halo.position = Vector2(0, hit_size.y * 0.24)
	root.add_child(halo)
	prop_halos[key] = halo

	var sp := Sprite2D.new()
	sp.texture = _tex(ART_PROP + tex_name)
	sp.scale = Vector2(sc, sc)
	root.add_child(sp)
	root.set_meta("sprite", sp)

	props[key] = root
	prop_base_pos[key] = pos
	prop_base_scale[key] = Vector2.ONE
	prop_bounce[key] = 0.0
	prop_rects[key] = Rect2(pos - hit_size * 0.5, hit_size)
	return root


func _layout_prop(key: String) -> Node2D:
	var e: Array = LAYOUTS[job_theme][key]
	return _add_prop(key, str(e[0]), e[1], float(e[2]), e[3])


## Rebuilds every desk prop for the current job. Called once at start and on each job switch.
func _build_props() -> void:
	if is_instance_valid(prop_root):
		room_fg_group.remove_child(prop_root)
		prop_root.queue_free()
	prop_root = Node2D.new()
	room_fg_group.add_child(prop_root)
	props.clear()
	prop_rects.clear()
	prop_base_pos.clear()
	prop_base_scale.clear()
	prop_halos.clear()
	prop_bounce.clear()
	pms_tiles.clear()
	var trade := job_theme == "trade"

	var pms := _layout_prop("pms")
	# Live glowing room status mini tiles inside the hotel PMS monitor bezel (the trade ERP art already shows its own screen)
	if not trade:
		var screen_box := Node2D.new()
		screen_box.position = Vector2(0, -18.0)
		pms.add_child(screen_box)
		for i in 6:
			var col_i := i % 3
			var row_i := int(i / 3)
			var tile := ColorRect.new()
			tile.size = Vector2(44.0, 34.0)
			tile.position = Vector2(-74.0 + col_i * 52.0, -38.0 + row_i * 42.0)
			tile.color = STATUS_COLORS["VC"]
			tile.mouse_filter = Control.MOUSE_FILTER_IGNORE
			screen_box.add_child(tile)
			pms_tiles.append(tile)

	_layout_prop("passport")

	var radio := _layout_prop("radio")
	if not trade:
		# Cover the upper antenna and blinking ring while staying disjoint from neighbours
		prop_rects["radio"] = Rect2(Vector2(444.0, 1278.0), Vector2(100.0, 186.0))
	radio_led = _ellipse_poly(6.0, 6.0, Color(1.0, 0.72, 0.22, 0.9), 12)
	radio_led.position = Vector2(13.0, 20.0) if not trade else Vector2(-52.0, -6.0)
	radio.add_child(radio_led)
	radio_ring = _build_radio_ring()
	radio_ring.position = Vector2(-8.0, -68.0) if not trade else Vector2(-30.0, -34.0)
	radio_ring.visible = false
	radio.add_child(radio_ring)

	var enc := _layout_prop("encoder")
	encoder_sprite = enc.get_meta("sprite")
	encoder_led = _ellipse_poly(7.5, 7.5, Color(1.0, 0.65, 0.2, 0.9), 12)
	encoder_led.position = Vector2(-24.0, 44.0)
	encoder_led.visible = not trade
	enc.add_child(encoder_led)
	encoder_card_glow = Polygon2D.new()
	if trade:
		# glow sits on the red ink pad of the stamp set
		encoder_card_glow.polygon = PackedVector2Array([Vector2(-6, -30), Vector2(64, -26), Vector2(60, 8), Vector2(-10, 4)])
	else:
		encoder_card_glow.polygon = PackedVector2Array([Vector2(-32, -26), Vector2(34, -18), Vector2(22, 26), Vector2(-42, 16)])
	encoder_card_glow.color = Color(0.45, 1.0, 0.62, 0.0)
	enc.add_child(encoder_card_glow)

	var pay := _layout_prop("pay")
	# Printed slip above the terminal (hotel) or a quote sheet tucked on the sample box (trade)
	receipt_paper = Polygon2D.new()
	receipt_paper.polygon = PackedVector2Array([Vector2(-18, -96), Vector2(30, -88), Vector2(22, -46), Vector2(-26, -54)])
	receipt_paper.color = Color(0.99, 0.97, 0.93, 0.98)
	receipt_paper.visible = false
	pay.add_child(receipt_paper)

	# Cash bundle overlay on desk when cash_box is used
	cash_stack = Node2D.new()
	cash_stack.position = Vector2(780.0, 1475.0)
	cash_stack.visible = false
	for k in 3:
		var bill := Polygon2D.new()
		bill.polygon = PackedVector2Array([Vector2(-44, -14), Vector2(44, -14), Vector2(44, 14), Vector2(-44, 14)])
		bill.color = Color(0.86, 0.78, 0.48) if k % 2 == 0 else Color(0.93, 0.85, 0.56)
		if trade:
			bill.color = Color(0.97, 0.97, 0.95) if k % 2 == 0 else Color(0.9, 0.93, 0.98)
		bill.position = Vector2(k * 4.0, -k * 6.0)
		cash_stack.add_child(bill)
	prop_root.add_child(cash_stack)

	# Clickable corner prop: brass bell in the hotel, world clock in the trade office
	_layout_prop("bell")

	# Thank-you coffee cup from a returning guest
	gift_cup = Node2D.new()
	gift_cup.position = Vector2(420.0, 1435.0)
	gift_cup.visible = false
	var gsh := _ellipse_poly(30.0, 10.0, Color(0.18, 0.11, 0.05, 0.28), 16)
	gsh.position = Vector2(0, 26)
	gift_cup.add_child(gsh)
	var gbody := Polygon2D.new()
	gbody.polygon = PackedVector2Array([Vector2(-24, -36), Vector2(24, -36), Vector2(18, 24), Vector2(-18, 24)])
	gbody.color = Color(0.99, 0.95, 0.88)
	gift_cup.add_child(gbody)
	var gsleeve := Polygon2D.new()
	gsleeve.polygon = PackedVector2Array([Vector2(-22, -12), Vector2(22, -12), Vector2(20, 10), Vector2(-20, 10)])
	gsleeve.color = Color(0.84, 0.56, 0.26)
	gift_cup.add_child(gsleeve)
	var glid := Polygon2D.new()
	glid.polygon = PackedVector2Array([Vector2(-27, -44), Vector2(27, -44), Vector2(25, -35), Vector2(-25, -35)])
	glid.color = Color(0.24, 0.17, 0.12)
	gift_cup.add_child(glid)
	prop_root.add_child(gift_cup)
	_build_upgrade_props(pms)
	set_encoder_state(encoder_state)
	_refresh_upgrade_fx()


## Switches desk props, backdrop family and staff to "hotel" or "trade".
func set_job_theme(job: String) -> void:
	var j := "trade" if job == "trade" else "hotel"
	if j == job_theme and is_instance_valid(prop_root):
		return
	job_theme = j
	highlighted = []
	_build_props()
	if job_theme == "trade" and not TRADE_LIGHTS.has(lighting_mode):
		lighting_mode = "trade_morning"
	elif job_theme == "hotel" and TRADE_LIGHTS.has(lighting_mode):
		lighting_mode = "morning"
	if is_instance_valid(espresso_sprite):
		espresso_sprite.texture = _tex(ART_PROP + "prop_espresso.webp")
		espresso_sprite.scale = Vector2(0.56, 0.56)
		espresso_sprite.position = Vector2(142.0, 1175.0)
	_refresh_lobby_art()


static func char_key_for(id: String) -> String:
	return Char25D.resolve_alias(id)


func _build_radio_ring() -> Node2D:
	var n := Node2D.new()
	var outer := _ellipse_poly(26.0, 26.0, Color(1.0, 0.78, 0.28, 0.42), 20)
	var inner := _ellipse_poly(14.0, 14.0, Color(1.0, 0.92, 0.55, 0.65), 16)
	n.add_child(outer)
	n.add_child(inner)
	return n


# ------------------------------------------------------------------ lighting & upgrades

func set_lighting(mode: String) -> void:
	lighting_mode = mode
	_refresh_lobby_art()


func apply_upgrades(owned: Array) -> void:
	var trade := job_theme == "trade"
	fast_encoder = owned.has("fast_encoder") or owned.has("erp_macro_sheet")
	has_espresso = owned.has("espresso_bar") and not trade
	# the chandelier remodel is a hotel look; the trade office gets its own showroom light instead
	luxury = owned.has("luxury_remodel") and not trade
	erp_auto = trade and owned.has("erp_macro_sheet")
	world_clock = trade and owned.has("world_clock_dashboard")
	showroom = trade and owned.has("vip_sample_showroom")
	vip_tablet = not trade and owned.has("vip_concierge_tablet")
	lounge = not trade and owned.has("executive_lounge_kit")
	if not vip_tablet:
		vip_alert = false
	_refresh_upgrade_fx()
	if is_instance_valid(encoder_sprite) and not trade:
		encoder_sprite.texture = _tex(ART_PROP + ("prop_encoder_gold.webp" if fast_encoder else "prop_encoder.webp"))
	if is_instance_valid(espresso_sprite):
		espresso_sprite.visible = has_espresso and not trade
		espresso_steam.visible = has_espresso and not trade
	_refresh_lobby_art()
	set_encoder_state(encoder_state)


func _refresh_lobby_art() -> void:
	var art_key := lighting_mode
	if job_theme == "trade":
		if not TRADE_LIGHTS.has(art_key):
			art_key = "trade_morning"
	elif lighting_mode == "hotel_gm":
		# Day 4~5: the executive lounge backdrop only once the lounge is bought; before that the
		# shift runs in the ordinary lobby (the remodelled one if the chandeliers are in)
		if lounge:
			art_key = "hotel_gm"
		else:
			art_key = "luxury" if luxury else "afternoon"
	else:
		if luxury:
			art_key = "luxury_night" if lighting_mode == "night" else "luxury"
		if art_key != "morning" and art_key != "afternoon" and art_key != "night" and art_key != "luxury" and art_key != "luxury_night":
			art_key = "morning"
	art_key_now = art_key
	var bg_tex := _tex(ART_LOBBY + "lobby_" + art_key + ".webp")
	var fg_tex := _tex(ART_LOBBY + "desk_fg_" + art_key + ".webp")
	if bg_tex == null:
		bg_tex = _tex(ART_LOBBY + "lobby_luxury.webp" if luxury else ART_LOBBY + "lobby_morning.webp")
	if fg_tex == null:
		fg_tex = _tex(ART_LOBBY + "desk_fg_luxury.webp" if luxury else ART_LOBBY + "desk_fg_morning.webp")
	if bg_tex != null:
		lobby_bg.texture = bg_tex
	if fg_tex != null:
		desk_fg.texture = fg_tex

	# Ambient color grading for night / afternoon
	var char_tint := _char_tint()
	var tint_overlay := Color(0, 0, 0, 0)
	if _tint_light() == "afternoon" and luxury:
		tint_overlay = Color(0.95, 0.56, 0.16, 0.14)
	if showroom:
		tint_overlay = Color(1.0, 0.66, 0.30, 0.07)
	lobby_tint.color = tint_overlay
	lux_sparkles.visible = art_key == "luxury" or art_key == "luxury_night"
	_refresh_upgrade_fx()
	for ch in characters:
		if is_instance_valid(ch) and ch.has_method("set_ambient_tint"):
			ch.set_ambient_tint(char_tint)


## Day 4~5 without the lounge reads as an ordinary afternoon lobby.
func _tint_light() -> String:
	if lighting_mode == "hotel_gm" and not lounge:
		return "afternoon"
	return lighting_mode


func _char_tint() -> Color:
	match _tint_light():
		"afternoon", "trade_afternoon":
			return Color(1.0, 0.94, 0.85)
		"night", "trade_evening":
			return Color(0.92, 0.90, 0.96)
		"hotel_gm":
			return Color(1.0, 0.96, 0.9)
	return Color.WHITE


# ------------------------------------------------------------------ upgrade looks

func _label2d(text: String, pos: Vector2, size_: Vector2, fs: int, col: Color, align := HORIZONTAL_ALIGNMENT_CENTER) -> Label:
	var l := Label.new()
	l.text = text
	l.position = pos
	l.size = size_
	l.horizontal_alignment = align
	l.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	l.add_theme_font_size_override("font_size", fs)
	l.add_theme_color_override("font_color", col)
	l.mouse_filter = Control.MOUSE_FILTER_IGNORE
	return l


func _rect_poly(r: Rect2, col: Color) -> Polygon2D:
	var p := Polygon2D.new()
	p.polygon = PackedVector2Array([r.position, Vector2(r.end.x, r.position.y), r.end, Vector2(r.position.x, r.end.y)])
	p.color = col
	return p


func _frame_line(r: Rect2, col: Color, w: float) -> Line2D:
	var ln := Line2D.new()
	ln.points = PackedVector2Array([r.position, Vector2(r.end.x, r.position.y), r.end, Vector2(r.position.x, r.end.y)])
	ln.closed = true
	ln.width = w
	ln.default_color = col
	ln.joint_mode = Line2D.LINE_JOINT_ROUND
	return ln


func _star(rad: float, col: Color) -> Polygon2D:
	var sp := Polygon2D.new()
	var pts := PackedVector2Array()
	for k in 8:
		var ang := k * PI / 4.0
		var r := rad if k % 2 == 0 else rad * 0.3
		pts.append(Vector2(cos(ang) * r, sin(ang) * r))
	sp.polygon = pts
	sp.color = col
	return sp


## Wall and room effects that live behind the characters: trade world clock board, trade sample
## showroom light and shelves, hotel executive lounge gold accents.
func _build_upgrade_backdrops() -> void:
	# world clock board: on the left office wall below the speech bubble, clear of the clock prop on the desk corner
	clock_board = Node2D.new()
	clock_board.position = Vector2(180.0, 700.0)
	clock_board.visible = false
	room_bg_group.add_child(clock_board)
	clock_board.add_child(_rect_poly(CLOCK_BOARD_RECT, Color(0.05, 0.08, 0.14, 0.94)))
	clock_board.add_child(_frame_line(CLOCK_BOARD_RECT, Color(0.55, 0.85, 1.0, 0.9), 4.0))
	clock_board.add_child(_label2d("글로벌 시차 보드", Vector2(-150, -112), Vector2(300, 34), 22, Color(0.62, 0.86, 1.0)))
	clock_labels.clear()
	var cities := ["서울", "호치민", "함부르크", "LA"]
	clock_board.add_child(_rect_poly(Rect2(-1, -74, 2, 180), Color(0.55, 0.85, 1.0, 0.3)))
	clock_board.add_child(_rect_poly(Rect2(-140, 15, 280, 2), Color(0.55, 0.85, 1.0, 0.3)))
	for i in 4:
		var cx := -150.0 + 150.0 * (i % 2)
		var cy := -76.0 + 90.0 * int(i / 2)
		clock_board.add_child(_label2d(cities[i], Vector2(cx, cy), Vector2(150, 30), 21, Color(1, 1, 1, 0.85)))
		var tl := _label2d("00:00", Vector2(cx, cy + 28), Vector2(150, 54), 40, Color(0.98, 0.86, 0.42))
		clock_board.add_child(tl)
		clock_labels.append(tl)

	# sample showroom: warm spot light and lit shelves by the office window (trade only)
	showroom_fx = Node2D.new()
	showroom_fx.visible = false
	room_bg_group.add_child(showroom_fx)
	var cone := Polygon2D.new()
	cone.polygon = PackedVector2Array([Vector2(860, 640), Vector2(950, 640), Vector2(1070, 1190), Vector2(740, 1190)])
	cone.color = Color(1.0, 0.78, 0.42, 0.16)
	showroom_fx.add_child(cone)
	var lamp := _ellipse_poly(70.0, 16.0, Color(1.0, 0.86, 0.55, 0.9), 20)
	lamp.position = Vector2(905, 642)
	showroom_fx.add_child(lamp)
	for row in 2:
		var y := 1010.0 + row * 110.0
		showroom_fx.add_child(_rect_poly(Rect2(768, y, 284, 14), Color(0.55, 0.36, 0.2, 0.96)))
		showroom_fx.add_child(_rect_poly(Rect2(768, y - 3, 284, 4), Color(1.0, 0.84, 0.5, 0.95)))
		for k in 4:
			var x := 800.0 + k * 68.0
			if row == 0:
				# stainless tumblers
				showroom_fx.add_child(_rect_poly(Rect2(x - 16, y - 70, 32, 70), Color(0.78, 0.84, 0.88)))
				showroom_fx.add_child(_rect_poly(Rect2(x - 16, y - 70, 9, 70), Color(1, 1, 1, 0.7)))
				showroom_fx.add_child(_rect_poly(Rect2(x - 18, y - 80, 36, 11), Color(0.22, 0.42, 0.5)))
			else:
				# amber ampoule bottles
				showroom_fx.add_child(_rect_poly(Rect2(x - 12, y - 52, 24, 52), Color(0.86, 0.5, 0.16, 0.92)))
				showroom_fx.add_child(_rect_poly(Rect2(x - 5, y - 68, 10, 17), Color(0.92, 0.88, 0.8)))
	var tag := Rect2(778, 862, 264, 40)
	showroom_fx.add_child(_rect_poly(tag, Color(0.2, 0.12, 0.05, 0.85)))
	showroom_fx.add_child(_frame_line(tag, Color(1.0, 0.8, 0.45, 0.9), 2.0))
	showroom_fx.add_child(_label2d("SAMPLE SHOWROOM", tag.position, tag.size, 21, Color(1.0, 0.86, 0.5)))
	_show_data.clear()
	for i in 10:
		var sp := _star(9.0, Color(1.0, 0.8, 0.45, 0.9))
		sp.position = Vector2(randf_range(780.0, 1040.0), randf_range(900.0, 1110.0))
		showroom_fx.add_child(sp)
		_show_data.append({"node": sp, "ph": randf() * TAU, "spd": randf_range(1.6, 3.2)})

	# executive lounge: gold light strips along the upper gallery and a lit sign (hotel Day 4~5)
	lounge_fx = Node2D.new()
	lounge_fx.visible = false
	room_bg_group.add_child(lounge_fx)
	lounge_fx.add_child(_rect_poly(Rect2(40, 763, 1000, 14), Color(1.0, 0.8, 0.36, 0.30)))
	lounge_fx.add_child(_rect_poly(Rect2(40, 768, 1000, 4), Color(1.0, 0.9, 0.55, 0.95)))
	var sign_r := Rect2(36, 600, 330, 60)
	lounge_fx.add_child(_rect_poly(sign_r, Color(0.12, 0.08, 0.04, 0.9)))
	lounge_fx.add_child(_frame_line(sign_r, Color(1.0, 0.8, 0.36, 0.95), 3.0))
	lounge_fx.add_child(_label2d("EXECUTIVE LOUNGE  4F", sign_r.position, sign_r.size, 26, Color(1.0, 0.86, 0.48)))
	_lounge_data.clear()
	for i in 16:
		var sp := _star(11.0, Color(1.0, 0.84, 0.4, 0.9))
		var x := randf_range(40.0, 300.0) if i % 2 == 0 else randf_range(800.0, 1040.0)
		sp.position = Vector2(x, randf_range(680.0, 1150.0))
		lounge_fx.add_child(sp)
		_lounge_data.append({"node": sp, "ph": randf() * TAU, "spd": randf_range(1.8, 3.8)})


## Desk props that belong to one job: ERP auto match badge (trade) or the VIP tablet (hotel).
func _build_upgrade_props(pms: Node2D) -> void:
	erp_overlay = null
	erp_frame = null
	vip_tablet_node = null
	vip_frame = null
	vip_memo_tag = null
	if job_theme == "trade":
		erp_overlay = Node2D.new()
		pms.add_child(erp_overlay)
		var box := Rect2(-92, -90, 184, 172)
		erp_frame = _frame_line(box, Color(0.3, 1.0, 0.55, 0.9), 6.0)
		erp_overlay.add_child(erp_frame)
		var badge := Rect2(-70, -170, 220, 70)
		erp_overlay.add_child(_rect_poly(badge, Color(0.05, 0.3, 0.16, 0.95)))
		erp_overlay.add_child(_frame_line(badge, Color(0.4, 1.0, 0.6, 1.0), 3.0))
		erp_overlay.add_child(_label2d("자동 대조 ON", Vector2(-70, -170), Vector2(220, 36), 22, Color.WHITE))
		var docs := ["C/I", "P/L", "B/L"]
		for i in 3:
			var x := -62.0 + i * 70.0
			var dot := _ellipse_poly(6.0, 6.0, Color(0.35, 1.0, 0.5), 10)
			dot.position = Vector2(x + 8, -117)
			erp_overlay.add_child(dot)
			erp_overlay.add_child(_label2d(docs[i], Vector2(x + 16, -132), Vector2(46, 30), 17, Color(0.85, 1.0, 0.9), HORIZONTAL_ALIGNMENT_LEFT))
	else:
		vip_tablet_node = Node2D.new()
		vip_tablet_node.position = Vector2(228.0, 1286.0)
		vip_tablet_node.rotation = deg_to_rad(-6)
		prop_root.add_child(vip_tablet_node)
		var stand := _rect_poly(Rect2(-8, 40, 16, 22), Color(0.2, 0.18, 0.16))
		vip_tablet_node.add_child(stand)
		var body := Rect2(-38, -48, 76, 92)
		vip_tablet_node.add_child(_rect_poly(body, Color(0.1, 0.1, 0.13)))
		vip_tablet_node.add_child(_rect_poly(Rect2(-32, -42, 64, 80), Color(0.12, 0.2, 0.34)))
		vip_tablet_node.add_child(_label2d("VIP", Vector2(-32, -40), Vector2(64, 30), 22, Color(1.0, 0.84, 0.4)))
		for k in 3:
			vip_tablet_node.add_child(_rect_poly(Rect2(-24, -4 + k * 12, 48 - k * 10, 5), Color(0.8, 0.88, 1.0, 0.7)))
		vip_frame = _frame_line(body, Color(1.0, 0.8, 0.32, 0.55), 4.0)
		vip_tablet_node.add_child(vip_frame)
		vip_memo_tag = Node2D.new()
		vip_memo_tag.position = Vector2(0, -86)
		vip_memo_tag.visible = false
		vip_tablet_node.add_child(vip_memo_tag)
		vip_memo_tag.add_child(_rect_poly(Rect2(-74, -24, 148, 46), Color(1.0, 0.82, 0.36, 0.97)))
		vip_memo_tag.add_child(_label2d("요청 메모", Vector2(-74, -24), Vector2(148, 46), 22, Color(0.2, 0.13, 0.04)))


func _refresh_upgrade_fx() -> void:
	var trade := job_theme == "trade"
	if is_instance_valid(erp_overlay):
		erp_overlay.visible = erp_auto and trade
	if is_instance_valid(vip_tablet_node):
		vip_tablet_node.visible = vip_tablet and not trade
		vip_memo_tag.visible = vip_tablet and vip_alert
	if is_instance_valid(clock_board):
		clock_board.visible = world_clock and trade
		_update_clock_board()
	if is_instance_valid(showroom_fx):
		showroom_fx.visible = showroom and trade
	if is_instance_valid(lounge_fx):
		lounge_fx.visible = lounge and not trade and lighting_mode == "hotel_gm"
		lounge_rim.visible = lounge_fx.visible


## VIP tablet gold frame and request memo tag while a VIP guest is at the desk.
func set_vip_alert(on: bool, _memo := "") -> void:
	vip_alert = on and vip_tablet
	_refresh_upgrade_fx()


const CLOCK_OFFSETS := [0, -2, -8, -17]
const CLOCK_BOARD_RECT := Rect2(-150, -114, 300, 228)


func _update_clock_board() -> void:
	if clock_labels.is_empty():
		return
	var base := 9
	var mins := 0
	if has_clock_time:
		base = clock_hour
		mins = clock_min
	else:
		match lighting_mode:
			"trade_afternoon":
				base = 13
			"trade_evening":
				base = 18
	for i in clock_labels.size():
		var h := posmod(base + int(CLOCK_OFFSETS[i]), 24)
		(clock_labels[i] as Label).text = "%02d%s%02d" % [h, ":" if _colon_on else " ", mins]


## Follows the HUD work clock ("14:10"). An empty or malformed time falls back to the
## lighting mode's fixed hour, so the board never shows a made up time.
func set_clock_time(t: String) -> void:
	var p := t.strip_edges().split(":")
	var ok := p.size() == 2 and p[0].is_valid_int() and p[1].is_valid_int()
	if ok:
		var hh := int(p[0])
		var mm := int(p[1])
		ok = hh >= 0 and mm >= 0 and mm < 60
		if ok:
			clock_hour = posmod(hh, 24)
			clock_min = mm
	has_clock_time = ok
	if not ok:
		clock_hour = 9
		clock_min = 0
	_update_clock_board()


# ------------------------------------------------------------------ props API

func set_highlights(names: Array) -> void:
	highlighted = names.duplicate()


func pulse_prop(name_: String) -> void:
	if prop_bounce.has(name_):
		prop_bounce[name_] = 1.0


func pick_prop(screen_pos: Vector2) -> String:
	for k in prop_rects.keys():
		var r: Rect2 = prop_rects[k]
		if props.has(k) and prop_base_pos.has(k):
			var delta_pos: Vector2 = (props[k] as Node2D).position - (prop_base_pos[k] as Vector2) + room_fg_group.position
			var live_r := Rect2(r.position + delta_pos, r.size)
			if live_r.has_point(screen_pos) or r.has_point(screen_pos):
				return k
		elif r.has_point(screen_pos):
			return k
	return ""


func prop_screen_pos(name_: String) -> Vector2:
	var r: Rect2 = prop_rects[name_]
	return r.get_center()


func set_room_tiles(rooms: Array) -> void:
	for i in pms_tiles.size():
		if i < rooms.size():
			var c: Color = STATUS_COLORS.get(str(rooms[i].status), Color.GRAY)
			(pms_tiles[i] as ColorRect).color = c


func set_encoder_state(s: String) -> void:
	encoder_state = s
	if not is_instance_valid(encoder_led):
		return
	match s:
		"busy":
			encoder_led.color = Color(1.0, 0.78, 0.22, 1.0)
			encoder_card_glow.color = Color(1.0, 0.85, 0.35, 0.28)
		"done":
			encoder_led.color = Color(0.25, 1.0, 0.45, 1.0)
			encoder_card_glow.color = Color(0.35, 1.0, 0.55, 0.45)
		_:
			encoder_led.color = Color(0.3, 1.0, 0.45, 0.9) if fast_encoder else Color(1.0, 0.62, 0.2, 0.85)
			encoder_card_glow.color = Color(0.35, 1.0, 0.55, 0.0)


func set_radio_blink(on: bool) -> void:
	radio_blink = on
	if is_instance_valid(radio_ring):
		radio_ring.visible = on


func show_receipt_paper(on: bool) -> void:
	if not is_instance_valid(receipt_paper):
		return
	receipt_paper.visible = on
	if on:
		receipt_paper.scale = Vector2(1.0, 0.1)
		var tw := create_tween()
		tw.tween_property(receipt_paper, "scale", Vector2.ONE, 0.45).set_trans(Tween.TRANS_BACK).set_ease(Tween.EASE_OUT)


func show_cash(on: bool) -> void:
	if is_instance_valid(cash_stack):
		cash_stack.visible = on
		if on:
			cash_stack.scale = Vector2(0.7, 0.7)
			var tw := create_tween()
			tw.tween_property(cash_stack, "scale", Vector2.ONE, 0.3).set_trans(Tween.TRANS_BACK).set_ease(Tween.EASE_OUT)


func show_gift(on: bool) -> void:
	if is_instance_valid(gift_cup):
		gift_cup.visible = on
		if on:
			gift_cup.scale = Vector2(0.6, 0.6)
			var tw := create_tween()
			tw.tween_property(gift_cup, "scale", Vector2.ONE, 0.35).set_trans(Tween.TRANS_BACK).set_ease(Tween.EASE_OUT)


func shake(dur := 0.2, strength := 0.035) -> void:
	shake_left = dur
	shake_strength = strength


# ------------------------------------------------------------------ characters API

func make_character(app: Dictionary, wobble := 0.022, char_key := "") -> Node:
	var ch = Char25D.new()
	char_layer.add_child(ch)
	ch.setup(app, wobble, char_key)
	ch.set_ambient_tint(_char_tint())
	characters.append(ch)
	return ch


func remove_character(ch: Node) -> void:
	characters.erase(ch)
	if ch == jihoon:
		jihoon = null
	if ch == minji:
		minji = null
	if is_instance_valid(ch):
		ch.queue_free()


## The left desk spot holds the job's sidekick (Minji at the hotel, team lead Kang at the trade desk),
## the right spot the rookie (Jihoon in both jobs).
func set_staff(show_minji: bool, show_jihoon: bool, cast: Dictionary, side := "minji") -> void:
	if not cast.has(side):
		side = "minji"
	var want_key := str(cast.get(side, {}).get("avatar", side))
	if minji != null and side_key != want_key:
		remove_character(minji)
	if show_minji and minji == null and cast.has(side):
		minji = make_character(cast[side].appearance, 0.016, want_key)
		side_key = want_key
		minji.place_at(MINJI_SPOT, deg_to_rad(25))
		minji.nod_enabled = true
	elif not show_minji and minji != null:
		remove_character(minji)
	if show_jihoon and jihoon == null and cast.has("jihoon"):
		jihoon = make_character(cast.jihoon.appearance, 0.016, "jihoon")
		jihoon.place_at(JIHOON_SPOT, deg_to_rad(-25))
		jihoon.nod_enabled = true
	elif not show_jihoon and jihoon != null:
		remove_character(jihoon)


func enter_path() -> Array:
	return [DOOR_IN, Vector3(0, 0, -5.2), Vector3(0, 0, -2.6), COUNTER_SPOT]


func queue_path() -> Array:
	return [DOOR_IN, Vector3(0.35, 0, -5.6), QUEUE_SPOT]


func queue_to_counter_path() -> Array:
	return [Vector3(1.15, 0, -4.4), Vector3(0.2, 0, -4.4), Vector3(0.0, 0, -2.55), COUNTER_SPOT]


func leave_path() -> Array:
	return [Vector3(-0.35, 0, -2.4), Vector3(-0.5, 0, -5.6), DOOR_IN, DOOR_OUT]


# ------------------------------------------------------------------ input & frame loop

func _input(ev: InputEvent) -> void:
	if ev is InputEventMouseMotion:
		tx = clampf((ev.position.x / W) * 2.0 - 1.0, -1.0, 1.0)
		ty = clampf((ev.position.y / H) * 2.0 - 1.0, -1.0, 1.0)


func _process(delta: float) -> void:
	t += delta

	# Smooth 2.5D pointer parallax + organic breathing sway
	px = lerpf(px, tx, clampf(delta * 5.0, 0.0, 1.0))
	py = lerpf(py, ty, clampf(delta * 5.0, 0.0, 1.0))
	var sway := Vector2(sin(t * 0.65) * 2.4, cos(t * 0.5) * 1.6)
	var shake_off := Vector2.ZERO
	if shake_left > 0.0:
		shake_left = maxf(0.0, shake_left - delta)
		var k := clampf(shake_left / 0.2, 0.0, 1.0)
		var px_amp := shake_strength * 380.0 * k
		shake_off = Vector2(randf_range(-px_amp, px_amp), randf_range(-px_amp, px_amp))

	# Keep room_bg_group and room_fg_group 100% pixel-locked AND clamped within BG_SCALE=1.48 margin
	var raw_off := Vector2(-px * 8.0, -py * 5.0) + sway * 0.5 + shake_off
	var room_off := Vector2(clampf(raw_off.x, -24.0, 24.0), clampf(raw_off.y, -34.0, 34.0))
	room_bg_group.position = room_off
	room_fg_group.position = room_off
	# Characters glide slightly opposite for crisp 2.5D depth between lobby and marble counter
	char_layer.position = Vector2(px * 6.0, py * 3.5) + sway * 0.25 + shake_off * 0.85

	# Contact shadow fades in when an active guest stands near COUNTER_SPOT
	var guest_close := false
	for ch in characters:
		if is_instance_valid(ch) and ch != minji and ch != jihoon:
			if ch.world_pos.z > -2.4:
				guest_close = true
				break
	desk_shadow.modulate.a = move_toward(desk_shadow.modulate.a, 1.0 if guest_close else 0.0, delta * 2.5)

	# Floating sunlight dust motes
	for m in _motes_data:
		var nd: Polygon2D = m.node
		var base: Vector2 = m.base
		var ang := t * float(m.spd) + float(m.ph)
		nd.position = base + Vector2(sin(ang) * float(m.amp), cos(ang * 0.8) * float(m.amp) * 0.7)
		nd.modulate.a = (0.35 + 0.45 * absf(sin(ang * 0.9))) * (0.55 if lighting_mode == "night" or lighting_mode == "trade_evening" else 1.0)

	# Luxury chandelier sparkles
	if lux_sparkles.visible:
		for s in _lux_data:
			var sn: Polygon2D = s.node
			var pulse := 0.35 + 0.65 * absf(sin(t * float(s.spd) + float(s.ph)))
			sn.scale = Vector2(pulse, pulse)
			sn.modulate.a = pulse * 0.85

	# Espresso steam wisps
	if has_espresso and job_theme == "hotel":
		for st in _steam_data:
			var sn: Polygon2D = st.node
			var u := fmod(t * 0.45 + float(st.phase), 1.0)
			sn.position = Vector2(float(st.x) + sin(u * TAU) * 8.0, -u * 78.0)
			var sc := 0.6 + u * 1.1
			sn.scale = Vector2(sc, sc)
			sn.modulate.a = sin(u * PI) * 0.48

	# Tactile prop hover/highlight levitation & tap bounce
	for k in props.keys():
		var nd: Node2D = props[k]
		var base_p: Vector2 = prop_base_pos[k]
		var is_hi := highlighted.has(k)
		var lift := 0.0
		var hi_sc := 1.0
		if is_hi:
			var pulse := absf(sin(t * 4.2))
			lift = -8.0 - pulse * 10.0
			hi_sc = 1.03 + pulse * 0.045
			(prop_halos[k] as Polygon2D).color = Color(1.0, 0.84, 0.32, 0.25 + pulse * 0.30)
		else:
			(prop_halos[k] as Polygon2D).color = Color(1.0, 0.84, 0.32, 0.0)
		var b_sc := Vector2(hi_sc, hi_sc)
		if float(prop_bounce[k]) > 0.0:
			prop_bounce[k] = maxf(0.0, float(prop_bounce[k]) - delta * 3.8)
			var u := float(prop_bounce[k])
			var sq := sin(u * PI * 2.0) * 0.14 * u
			b_sc = Vector2(hi_sc + sq, hi_sc - sq)
			lift -= sin(u * PI) * 14.0
		nd.position = nd.position.lerp(base_p + Vector2(0, lift), clampf(delta * 16.0, 0.0, 1.0))
		nd.scale = nd.scale.lerp(b_sc, clampf(delta * 18.0, 0.0, 1.0))

	# Radio blink & sound wave pulse
	if radio_blink:
		var blink_on := fmod(t, 0.5) < 0.25
		radio_led.color = Color(1.0, 0.35, 0.25, 1.0) if blink_on else Color(1.0, 0.78, 0.25, 0.35)
		var rp := fmod(t * 1.8, 1.0)
		radio_ring.scale = Vector2(0.5 + rp * 1.1, 0.5 + rp * 1.1)
		radio_ring.modulate.a = 1.0 - rp
	else:
		radio_led.color = Color(1.0, 0.72, 0.22, 0.6)

	# Upgrade looks: ERP auto match glow, VIP tablet frame, world clock colon, showroom and lounge sparkles
	if is_instance_valid(erp_frame) and erp_overlay.visible:
		erp_frame.default_color = Color(0.3, 1.0, 0.55, 0.55 + 0.4 * absf(sin(t * 2.4)))
	if is_instance_valid(vip_frame) and vip_tablet_node.visible:
		if vip_alert:
			var vp := absf(sin(t * 4.0))
			vip_frame.default_color = Color(1.0, 0.82, 0.3, 0.6 + 0.4 * vp)
			vip_frame.width = 5.0 + vp * 4.0
		else:
			vip_frame.default_color = Color(1.0, 0.8, 0.32, 0.45)
			vip_frame.width = 4.0
	if is_instance_valid(clock_board) and clock_board.visible:
		var colon := fmod(t, 1.0) < 0.5
		if colon != _colon_on:
			_colon_on = colon
			_update_clock_board()
	if showroom_fx.visible:
		for s in _show_data:
			var sn: Polygon2D = s.node
			var sp := 0.3 + 0.7 * absf(sin(t * float(s.spd) + float(s.ph)))
			sn.scale = Vector2(sp, sp)
			sn.modulate.a = sp
	if lounge_fx.visible:
		for s in _lounge_data:
			var sn: Polygon2D = s.node
			var lp := 0.3 + 0.7 * absf(sin(t * float(s.spd) + float(s.ph)))
			sn.scale = Vector2(lp, lp)
			sn.modulate.a = lp * 0.9

	if encoder_state == "busy":
		encoder_led.color = Color(1.0, 0.85, 0.25, 1.0) if fmod(t, 0.16) < 0.08 else Color(1.0, 0.55, 0.15, 0.35)
