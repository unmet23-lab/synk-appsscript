extends Node
## Front Desk client: connects GameState logic, the 3D lobby stage and the mobile UI.

const GameState := preload("res://scripts/game_state.gd")
const Stage := preload("res://scripts/lobby_stage_25d.gd")
const Sfx := preload("res://scripts/sfx_synth.gd")
const UiIcon := preload("res://scripts/ui_icon.gd")

const ART_PROP := "res://assets/art/props/"
const ART_AVATAR := "res://assets/art/avatars/"
const ART_LOBBY := "res://assets/art/lobbies/"

const F_REG := preload("res://assets/fonts/SUIT-Regular.otf")
const F_MED := preload("res://assets/fonts/SUIT-Medium.otf")
const F_BOLD := preload("res://assets/fonts/SUIT-ExtraBold.otf")
const F_HEAVY := preload("res://assets/fonts/SUIT-Heavy.otf")
const F_MONO := preload("res://assets/fonts/DMMono-Medium.ttf")
const F_LATIN := preload("res://assets/fonts/InterTight-Bold.ttf")

const W := 1080.0
const H := 1920.0
const INK := Color(0.11, 0.13, 0.19)
const CREAM := Color(1.0, 0.973, 0.918)
const PAPER := Color(0.995, 0.985, 0.955)
const GOLD := Color(0.93, 0.7, 0.29)
const NAVY := Color(0.14, 0.2, 0.3)
const RED := Color(0.9, 0.29, 0.31)
## small text on white needs WCAG AA 4.5:1, so it uses darker siblings of GOLD and RED
const SMALL_GOLD := Color(0.52, 0.33, 0.02)
const PAT_RED := Color(0.73, 0.11, 0.11)
const GREEN := Color(0.24, 0.72, 0.47)
const GLASS := Color(0.11, 0.085, 0.075, 0.80)
const GLASS_BORDER := Color(0.93, 0.72, 0.34, 0.30)
const MUTED := Color(0.42, 0.44, 0.5)
const STAT_COLORS := {"satisfaction": Color(1.0, 0.52, 0.5), "trust": Color(0.42, 0.64, 1.0), "mental": Color(0.36, 0.84, 0.62)}
## Badge colours carry white text, so each one keeps at least 4.5:1 contrast against white.
const STATUS_COLORS := {
	"VC": Color("#146c43"), "VD": Color("#9a5b04"), "OC": Color("#1d4ed8"),
	"OD": Color("#6b3fa0"), "OOO": Color("#b91c1c"),
}
const CHIP_BLUE := Color("#1d4ed8")
const TAP_SLOP := 16.0
const DOCK := [
	["passport", "여권 보기"], ["pms", "객실 모니터"], ["encoder", "키 굽기"], ["pay", "단말기와 금고"], ["radio", "무전기"],
]
const DOCK_UI_KEYS := {"passport": "dockPassport", "pms": "dockPms", "encoder": "dockEncoder", "pay": "dockPay", "radio": "dockRadio"}
const UPGRADE_ICONS := {"fast_encoder": "encoder", "espresso_bar": "coffee", "rookie_jihoon": "person", "luxury_remodel": "chandelier"}
## Jobs in the order the title tabs show them (1. hotel front, 2. overseas sales and trade).
const JOBS := {
	"hotel": {"campaign": "res://data/hotel_front_campaign.json", "upgrades": "res://data/upgrades.json", "save": "user://save_hotel.json", "tab": "1. 호텔 프런트", "jobId": "hotel-front"},
	"trade": {"campaign": "res://data/trade_office_campaign.json", "upgrades": "res://data/trade_upgrades.json", "save": "user://save_trade.json", "tab": "2. 해외영업과 무역", "jobId": "trade-office"},
}
const JOB_ORDER := ["hotel", "trade"]

var gs
var stage
var sfx
var save_path := "user://save_hotel.json"
## one save slot per job; tests point these at their own files
var save_paths := {"hotel": "user://save_hotel.json", "trade": "user://save_trade.json"}
var job := "hotel"
## the single save from before the job split; tests point it elsewhere
var legacy_save_path := "user://save.json"
var instant := false
const VIP_TABLET_NOTE := "VIP 태블릿 요청 메모"
## true while the title job tab fade runs; start and continue wait for it
var _switching_job := false
var mode := "title"
var lang := "en"
var token := 0

# ui
var ui_root: Control
var hud: Control
var day_lbl: Label
var rank_lbl: Label
var clock_lbl: Label
var rp_lbl: Label
var mute_icon
var gauges: Dictionary = {}
var pat_box: PanelContainer
var pat_name: Label
var pat_role: Label
var pat_fill: ColorRect
var pat_track: Control
var pat_line: Label
## Source line (dict or string) behind pat_line, so a language switch can redraw it.
var pat_line_src = null
var step_lbl: Label
var streak := 0
var streak_pill: PanelContainer
var streak_lbl: Label
var bubble: PanelContainer
var bubble_name: Label
var bubble_text: Label
var bubble_tail: Polygon2D
var lang_row: HBoxContainer
var lang_btns: Dictionary = {}
var note: PanelContainer
var note_avatar_box: PanelContainer
var note_avatar_tex: TextureRect
var note_name: Label
var note_text: Label
var note_left := 0.0
var note_age := 0.0
var note_queue: Array = []
var act_row: Control
var act_hint: Control
var act_talk: Control
var act_talk_lbl: Label
var mute_btn: Control
var modal_seq := 0
var act_next: Control
var act_next_lbl: Label
var dock: Control
var dock_btns: Dictionary = {}
var dock_thumbs: Dictionary = {}
var dock_labels: Dictionary = {}
var gauge_names: Dictionary = {}
var act_hint_lbl: Label
var _art_cache: Dictionary = {}
var modal_dim: ColorRect
var modal: PanelContainer
var modal_title: Label
var modal_body: VBoxContainer
var modal_scroll: ScrollContainer
var modal_foot: VBoxContainer
var flash: Panel
var floaters: Control
var toast: PanelContainer
var toast_lbl: Label
var toast_left := 0.0
var screen: Control
var fade: ColorRect

# typing
var typing := false
var typed := 0.0
var type_total := 0
var last_blip := 0
var blip_pitch := 1.0
var bubble_src = ""
var bubble_speaker := ""
signal say_done

# guest
var cur_char: Node
## the guest walking out after proceed(), until a new guest replaces it
var leaving_char: Node
var queue_char: Node
var at_counter := false
var busy := false
var resolved_ready := false
var clock_min := 480
var clock_acc := 0.0
var highlight_now: Array = []
var talk_pulse := false
var last_summary: Dictionary = {}

# encoder
var enc_holding := false
var enc_progress := 0.0
var enc_bar: ColorRect
var enc_bar_w := 0.0
var enc_led
var enc_hold_lbl: Label
var enc_give: Control
var enc_hold_btn: Control
var enc_card: PanelContainer
var enc_card_lbl: Label
var enc_swipe_from := Vector2.ZERO
var pms_selected := ""
var pms_tiles: Dictionary = {}
var pms_confirm: Control
var t := 0.0


func _ready() -> void:
	randomize()
	# guarantee Hangul glyphs next to numbers and Latin titles on every platform
	var mono: FontFile = F_MONO
	mono.fallbacks = [F_MED]
	var latin: FontFile = F_LATIN
	latin.fallbacks = [F_BOLD]
	_migrate_legacy_save()
	gs = GameState.new()
	gs.load_data(JOBS.hotel.campaign, JOBS.hotel.upgrades)
	stage = Stage.new()
	add_child(stage)
	sfx = Sfx.new()
	add_child(sfx)
	_build_ui()
	set_job("hotel", false)
	show_title()


## Runs from before the job split kept one save.json; it becomes the hotel slot.
## Never renames onto the hotel slot and never moves save.json away before the slot holds
## verified bytes. An atomic lock directory serializes two windows starting together, and if
## a hotel slot already exists at any point, the legacy file is kept intact instead of deleted.
func _migrate_legacy_save() -> void:
	if not save_paths.has("hotel"):
		return
	_migrate_legacy_to(legacy_save_path, str(save_paths.hotel))


static func _migrate_legacy_to(legacy: String, hotel_slot: String, test_hook := Callable()) -> bool:
	if not FileAccess.file_exists(legacy) or FileAccess.file_exists(hotel_slot):
		return false
	var lock_abs := ProjectSettings.globalize_path(hotel_slot + ".miglock")
	var locked := false
	for _i in 20:
		if DirAccess.make_dir_absolute(lock_abs) == OK:
			locked = true
			break
		if FileAccess.file_exists(hotel_slot) or not FileAccess.file_exists(legacy):
			return false
		OS.delay_msec(10)
	if not locked:
		return false
	var ok := false
	if FileAccess.file_exists(legacy) and not FileAccess.file_exists(hotel_slot):
		var txt := FileAccess.get_file_as_string(legacy)
		if txt.strip_edges() != "" and typeof(JSON.parse_string(txt)) == TYPE_DICTIONARY:
			if test_hook.is_valid():
				test_hook.call()
			# If another window created a hotel slot while we were preparing, keep legacy intact
			# instead of deleting old progress or overwriting the slot.
			if not FileAccess.file_exists(hotel_slot):
				var f := FileAccess.open(hotel_slot, FileAccess.WRITE)
				var wrote := false
				var ferr := ERR_CANT_OPEN
				if f != null:
					wrote = f.store_string(txt)
					ferr = f.get_error()
					f.close()
				if wrote and ferr == OK and FileAccess.file_exists(hotel_slot) and FileAccess.get_file_as_string(hotel_slot) == txt:
					DirAccess.remove_absolute(ProjectSettings.globalize_path(legacy))
					ok = true
				elif FileAccess.file_exists(hotel_slot):
					var cur := FileAccess.get_file_as_string(hotel_slot)
					if cur.strip_edges() == "" or typeof(JSON.parse_string(cur)) != TYPE_DICTIONARY:
						DirAccess.remove_absolute(ProjectSettings.globalize_path(hotel_slot))
	DirAccess.remove_absolute(lock_abs)
	return ok


## Switches the whole client to a job: its campaign, save slot, desk props, dock and labels.
func set_job(j: String, refresh_title := true) -> void:
	if not JOBS.has(j):
		j = "hotel"
	var changed: bool = j != job or not gs.loaded or gs.job_id() != str(JOBS[j].jobId)
	job = j
	save_path = str(save_paths.get(j, JOBS[j].save))
	if changed:
		gs = GameState.new()
		gs.load_data(JOBS[j].campaign, JOBS[j].upgrades)
	stage.set_job_theme(j)
	_apply_job_labels()
	if refresh_title and mode == "title":
		show_title()


func _u(key: String, fallback: String) -> String:
	return gs.ui(key, fallback)


func _side_key() -> String:
	return str(gs.campaign.get("sidekick", "minji"))


func _cast_name(key: String, fallback := "") -> String:
	var c: Dictionary = gs.campaign.cast.get(key, {})
	return str(c.get("noteName", c.get("name", fallback)))


func _side_name() -> String:
	return _cast_name(_side_key(), "민지")


func _manager_name() -> String:
	return _cast_name("manager", "박 지배인")


func _rookie_name() -> String:
	return _cast_name("jihoon", "지훈")


func _apply_job_labels() -> void:
	for d in DOCK:
		var key: String = d[0]
		var text := _u(DOCK_UI_KEYS[key], str(d[1]))
		if dock_labels.has(key):
			(dock_labels[key] as Label).text = text
		if dock_btns.has(key):
			_name_control(dock_btns[key], text)
		if dock_thumbs.has(key):
			var e: Array = Stage.LAYOUTS[stage.job_theme][key]
			(dock_thumbs[key] as TextureRect).texture = _art(ART_PROP + str(e[0]))
	if is_instance_valid(act_hint_lbl):
		act_hint_lbl.text = _u("hintLabel", "민지 쪽지")
		_name_control(act_hint, act_hint_lbl.text)
		act_hint.reset_size()
		act_talk.position.x = act_hint.position.x + act_hint.size.x + 24.0
	for k in gauge_names.keys():
		(gauge_names[k] as Label).text = gs.stat_label(k)


# =================================================================== ui helpers

func _sb(bg: Color, radius := 28, border := 0, border_col := Color(0, 0, 0, 0), shadow := 0) -> StyleBoxFlat:
	var s := StyleBoxFlat.new()
	s.bg_color = bg
	s.set_corner_radius_all(radius)
	s.set_border_width_all(border)
	s.border_color = border_col
	if shadow > 0:
		s.shadow_size = shadow
		s.shadow_color = Color(0, 0, 0, 0.25)
		s.shadow_offset = Vector2(0, shadow * 0.4)
	s.anti_aliasing = true
	return s


func _pad(s: StyleBoxFlat, l: float, tp: float, r := -1.0, b := -1.0) -> StyleBoxFlat:
	s.content_margin_left = l
	s.content_margin_top = tp
	s.content_margin_right = l if r < 0 else r
	s.content_margin_bottom = tp if b < 0 else b
	return s


func _label(text: String, size: int, col: Color, font: Font = F_REG, align := HORIZONTAL_ALIGNMENT_LEFT, wrap := false) -> Label:
	var l := Label.new()
	l.text = text
	l.add_theme_font_override("font", font)
	l.add_theme_font_size_override("font_size", size)
	l.add_theme_color_override("font_color", col)
	l.horizontal_alignment = align
	l.mouse_filter = Control.MOUSE_FILTER_IGNORE
	if wrap:
		l.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	return l


func _ctl(pos: Vector2, sz: Vector2, parent: Node) -> Control:
	var c := Control.new()
	c.position = pos
	c.size = sz
	c.mouse_filter = Control.MOUSE_FILTER_IGNORE
	parent.add_child(c)
	return c


func _clear(n: Node) -> void:
	for c in n.get_children():
		n.remove_child(c)
		c.queue_free()


## A panel that behaves like a button: press feedback, keyboard focus with a visible ring,
## Enter or Space to activate, a tooltip and an accessible name. Inside a ScrollContainer it
## lets the drag through so a finger can scroll over it, and only a short tap counts as a click.
func _tap(style: StyleBox, cb: Callable, parent: Node = null, label := "") -> PanelContainer:
	var p := PanelContainer.new()
	p.add_theme_stylebox_override("panel", style)
	p.mouse_filter = Control.MOUSE_FILTER_STOP
	p.focus_mode = Control.FOCUS_ALL
	p.set_meta("press_at", Vector2.ZERO)
	p.set_meta("by_mouse", false)
	if label != "":
		_name_control(p, label)
	p.gui_input.connect(func(ev: InputEvent) -> void:
		if ev is InputEventMouseButton and ev.button_index == MOUSE_BUTTON_LEFT:
			if ev.pressed:
				p.set_meta("by_mouse", true)
				p.set_meta("press_at", ev.global_position)
				p.pivot_offset = p.size / 2
				p.scale = Vector2(0.96, 0.96)
			else:
				p.scale = Vector2.ONE
				var moved: float = (ev.global_position - (p.get_meta("press_at") as Vector2)).length()
				if moved < TAP_SLOP and Rect2(Vector2.ZERO, p.size).has_point(ev.position):
					sfx.play("tap")
					cb.call()
		elif ev is InputEventKey and ev.is_action_pressed("ui_accept") and not ev.is_echo():
			p.accept_event()
			p.set_meta("by_mouse", false)
			sfx.play("tap")
			cb.call()
	)
	p.focus_entered.connect(p.queue_redraw)
	p.focus_exited.connect(func() -> void:
		p.set_meta("by_mouse", false)
		p.queue_redraw())
	p.draw.connect(func() -> void:
		if p.has_focus() and not bool(p.get_meta("by_mouse", false)):
			p.draw_style_box(_focus_ring(), Rect2(Vector2(-7, -7), p.size + Vector2(14, 14)))
	)
	p.tree_entered.connect(func() -> void:
		var a := p.get_parent()
		while a:
			if a is ScrollContainer:
				p.mouse_filter = Control.MOUSE_FILTER_PASS
				return
			a = a.get_parent()
	)
	if parent:
		parent.add_child(p)
	return p


var _ring: StyleBoxFlat


func _focus_ring() -> StyleBoxFlat:
	if _ring == null:
		_ring = _sb(Color(0, 0, 0, 0), 36, 6, Color(0.2, 0.55, 1.0))
		_ring.draw_center = false
	return _ring


func _name_control(c: Control, label: String) -> void:
	c.tooltip_text = label
	if "accessibility_name" in c:
		c.set("accessibility_name", label)


func _button(text: String, cb: Callable, kind := "primary", font_size := 40, min_w := 0.0) -> PanelContainer:
	var bg := GOLD
	var fg := INK
	match kind:
		"dark":
			bg = NAVY
			fg = Color.WHITE
		"ghost":
			bg = Color(1, 1, 1, 0.92)
			fg = INK
		"red":
			bg = RED
			fg = Color.WHITE
		"disabled":
			bg = Color(0.8, 0.8, 0.8)
			fg = Color(0.45, 0.45, 0.48)
	var st := _pad(_sb(bg, 999, 0, Color(0, 0, 0, 0), 6), 44, 24)
	var p := _tap(st, cb if kind != "disabled" else func() -> void: pass, null, text)
	if kind == "disabled":
		p.focus_mode = Control.FOCUS_NONE
	var l := _label(text, font_size, fg, F_BOLD, HORIZONTAL_ALIGNMENT_CENTER)
	l.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	p.add_child(l)
	if min_w > 0:
		p.custom_minimum_size.x = min_w
	return p


func _icon(kind: String, sz: float, col := INK, acc := GOLD) -> Control:
	var i = UiIcon.new(kind, col, acc)
	i.custom_minimum_size = Vector2(sz, sz)
	i.size = Vector2(sz, sz)
	return i


func _art(path_: String) -> Texture2D:
	if _art_cache.has(path_):
		return _art_cache[path_]
	if ResourceLoader.exists(path_):
		var res = load(path_)
		if res is Texture2D:
			_art_cache[path_] = res
			return res
	return null


func _avatar_badge(key: String, sz := 92.0, border_col := GOLD) -> PanelContainer:
	var box := PanelContainer.new()
	box.custom_minimum_size = Vector2(sz, sz)
	box.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	box.mouse_filter = Control.MOUSE_FILTER_IGNORE
	box.add_theme_stylebox_override("panel", _pad(_sb(Color(0.99, 0.96, 0.90), int(sz * 0.5), 4, border_col), 4, 4))
	var tr := TextureRect.new()
	tr.texture = _art(ART_AVATAR + key + ".webp")
	tr.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	tr.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	tr.mouse_filter = Control.MOUSE_FILTER_IGNORE
	box.add_child(tr)
	return box


func _speaker_avatar_key(speaker: String) -> String:
	if speaker == "manager":
		return "manager"
	for k in gs.campaign.cast.keys():
		var c: Dictionary = gs.campaign.cast[k]
		if not c.has("avatar"):
			continue
		for nm in [str(c.get("noteName", "")), str(c.get("name", ""))]:
			if nm != "" and speaker.begins_with(nm):
				return str(c.avatar)
	return ""


func _speaker_name(sp: String) -> String:
	if sp == "player":
		return "나"
	if gs.campaign.cast.has(sp):
		return str(gs.campaign.cast[sp].name)
	return sp


func _tool_label(tool: String) -> String:
	return str(gs.campaign.tools.get(tool, "말로 대응"))


func tx(v) -> String:
	return GameState.line(v, lang)


# =================================================================== build ui

func _build_ui() -> void:
	var layer := CanvasLayer.new()
	layer.layer = 10
	add_child(layer)
	ui_root = Control.new()
	ui_root.size = Vector2(W, H)
	ui_root.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var th := Theme.new()
	th.default_font = F_REG
	th.default_font_size = 34
	ui_root.theme = th
	layer.add_child(ui_root)

	_build_bubble()
	_build_actions()
	_build_dock()
	_build_hud()
	# penalty flash
	flash = Panel.new()
	flash.size = Vector2(W, H)
	var fs := _sb(Color(0.9, 0.1, 0.12, 0.16), 0, 34, Color(0.95, 0.15, 0.18, 0.95))
	flash.add_theme_stylebox_override("panel", fs)
	flash.mouse_filter = Control.MOUSE_FILTER_IGNORE
	flash.modulate.a = 0.0
	ui_root.add_child(flash)
	floaters = _ctl(Vector2.ZERO, Vector2(W, H), ui_root)
	screen = Control.new()
	screen.size = Vector2(W, H)
	screen.mouse_filter = Control.MOUSE_FILTER_IGNORE
	ui_root.add_child(screen)
	# modal sits above full screens (e.g. title career roadmap) as well as play UI
	modal_dim = ColorRect.new()
	modal_dim.color = Color(0.03, 0.04, 0.07, 0.62)
	modal_dim.size = Vector2(W, H)
	modal_dim.mouse_filter = Control.MOUSE_FILTER_STOP
	modal_dim.visible = false
	ui_root.add_child(modal_dim)
	modal = PanelContainer.new()
	modal.position = Vector2(34, 372)
	modal.size = Vector2(W - 68, 1120)
	modal.add_theme_stylebox_override("panel", _pad(_sb(CREAM, 40, 0, Color(0, 0, 0, 0), 18), 40, 34))
	modal.visible = false
	ui_root.add_child(modal)
	var mv := VBoxContainer.new()
	mv.add_theme_constant_override("separation", 22)
	modal.add_child(mv)
	var top := HBoxContainer.new()
	mv.add_child(top)
	modal_title = _label("", 50, INK, F_HEAVY)
	modal_title.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	top.add_child(modal_title)
	top.add_child(_button("닫기", close_modal, "dark", 34))
	modal_scroll = ScrollContainer.new()
	modal_scroll.size_flags_vertical = Control.SIZE_EXPAND_FILL
	modal_scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	mv.add_child(modal_scroll)
	modal_body = VBoxContainer.new()
	modal_body.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	modal_body.add_theme_constant_override("separation", 20)
	modal_scroll.add_child(modal_body)
	modal_foot = VBoxContainer.new()
	modal_foot.add_theme_constant_override("separation", 12)
	mv.add_child(modal_foot)
	# the note sits above full screens so the shop can still show a bright, tappable note
	_build_note()
	toast = PanelContainer.new()
	toast.add_theme_stylebox_override("panel", _pad(_sb(Color(0.08, 0.1, 0.15, 0.92), 999), 40, 22))
	toast.mouse_filter = Control.MOUSE_FILTER_IGNORE
	toast.visible = false
	toast_lbl = _label("", 34, Color.WHITE, F_BOLD, HORIZONTAL_ALIGNMENT_CENTER)
	toast.add_child(toast_lbl)
	ui_root.add_child(toast)
	fade = ColorRect.new()
	fade.color = Color(0.02, 0.02, 0.04, 1)
	fade.size = Vector2(W, H)
	fade.mouse_filter = Control.MOUSE_FILTER_IGNORE
	fade.modulate.a = 0.0
	ui_root.add_child(fade)


func _build_hud() -> void:
	hud = _ctl(Vector2.ZERO, Vector2(W, 380), ui_root)
	var pill := PanelContainer.new()
	pill.position = Vector2(24, 18)
	pill.size = Vector2(W - 48, 96)
	pill.add_theme_stylebox_override("panel", _pad(_sb(GLASS, 999, 2, GLASS_BORDER, 6), 30, 8, 12))
	pill.mouse_filter = Control.MOUSE_FILTER_IGNORE
	hud.add_child(pill)
	var row := HBoxContainer.new()
	row.add_theme_constant_override("separation", 18)
	row.alignment = BoxContainer.ALIGNMENT_CENTER
	pill.add_child(row)
	day_lbl = _label("DAY 1", 42, GOLD, F_LATIN)
	row.add_child(day_lbl)
	rank_lbl = _label("수습 프런트", 34, Color.WHITE, F_BOLD)
	row.add_child(rank_lbl)
	streak_pill = PanelContainer.new()
	streak_pill.add_theme_stylebox_override("panel", _pad(_sb(Color(0.95, 0.72, 0.24, 0.96), 999), 16, 4))
	streak_pill.visible = false
	streak_pill.mouse_filter = Control.MOUSE_FILTER_IGNORE
	streak_lbl = _label("", 24, INK, F_HEAVY, HORIZONTAL_ALIGNMENT_CENTER)
	streak_pill.add_child(streak_lbl)
	row.add_child(streak_pill)
	var sp := Control.new()
	sp.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	sp.mouse_filter = Control.MOUSE_FILTER_IGNORE
	row.add_child(sp)
	rp_lbl = _label("0 RP", 32, Color(1.0, 0.86, 0.5), F_MONO)
	row.add_child(rp_lbl)
	clock_lbl = _label("08:05", 40, Color.WHITE, F_MONO)
	row.add_child(clock_lbl)
	var mute := _tap(_sb(Color(1, 1, 1, 0.14), 999), _toggle_mute, null, "소리 끄기")
	mute.custom_minimum_size = Vector2(76, 76)
	mute_btn = mute
	mute_icon = _icon("sound", 76, Color.WHITE)
	mute.add_child(mute_icon)
	row.add_child(mute)
	# gauges
	var gx := 24.0
	var gw := (W - 48 - 2 * 16) / 3.0
	for k in ["satisfaction", "trust", "mental"]:
		var box := PanelContainer.new()
		box.position = Vector2(gx, 124)
		box.size = Vector2(gw, 86)
		box.add_theme_stylebox_override("panel", _pad(_sb(GLASS, 26, 2, GLASS_BORDER), 22, 10))
		box.mouse_filter = Control.MOUSE_FILTER_IGNORE
		hud.add_child(box)
		var v := VBoxContainer.new()
		v.add_theme_constant_override("separation", 6)
		box.add_child(v)
		var hr := HBoxContainer.new()
		v.add_child(hr)
		var nl := _label(gs.stat_label(k), 28, Color(1, 1, 1, 0.94), F_BOLD)
		nl.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		nl.clip_text = true
		hr.add_child(nl)
		gauge_names[k] = nl
		var vl := _label("50", 28, STAT_COLORS[k], F_MONO)
		hr.add_child(vl)
		var track := Control.new()
		track.custom_minimum_size = Vector2(gw - 44, 16)
		track.mouse_filter = Control.MOUSE_FILTER_IGNORE
		v.add_child(track)
		var bg := ColorRect.new()
		bg.color = Color(1, 1, 1, 0.16)
		bg.size = Vector2(gw - 44, 16)
		bg.mouse_filter = Control.MOUSE_FILTER_IGNORE
		track.add_child(bg)
		var fillr := ColorRect.new()
		fillr.color = STAT_COLORS[k]
		fillr.size = Vector2((gw - 44) * 0.5, 16)
		fillr.mouse_filter = Control.MOUSE_FILTER_IGNORE
		track.add_child(fillr)
		gauges[k] = {"box": box, "fill": fillr, "val": vl, "w": gw - 44, "shown": -1}
		gx += gw + 16
	# guest patience + check-in step breadcrumb
	pat_box = PanelContainer.new()
	pat_box.position = Vector2(90, 220)
	pat_box.size = Vector2(W - 180, 68)
	pat_box.add_theme_stylebox_override("panel", _pad(_sb(Color(1, 0.99, 0.96, 0.95), 34, 2, Color(0.88, 0.78, 0.60, 0.65), 6), 28, 10))
	pat_box.mouse_filter = Control.MOUSE_FILTER_IGNORE
	hud.add_child(pat_box)
	var pv := VBoxContainer.new()
	pv.add_theme_constant_override("separation", 4)
	pat_box.add_child(pv)
	var ph := HBoxContainer.new()
	ph.add_theme_constant_override("separation", 14)
	pv.add_child(ph)
	pat_name = _label("", 32, INK, F_HEAVY)
	ph.add_child(pat_name)
	pat_role = _label("", 25, MUTED, F_MED)
	pat_role.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	pat_role.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	ph.add_child(pat_role)
	var wait_l := _label("기다림", 23, MUTED, F_BOLD)
	wait_l.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	ph.add_child(wait_l)
	pat_track = Control.new()
	pat_track.custom_minimum_size = Vector2(200, 22)
	pat_track.mouse_filter = Control.MOUSE_FILTER_IGNORE
	ph.add_child(pat_track)
	var ptb := ColorRect.new()
	ptb.color = Color(0, 0, 0, 0.1)
	ptb.size = Vector2(200, 14)
	ptb.position.y = 8
	pat_track.add_child(ptb)
	pat_fill = ColorRect.new()
	pat_fill.color = GREEN
	pat_fill.size = Vector2(0, 14)
	pat_fill.position.y = 8
	pat_track.add_child(pat_fill)
	step_lbl = _label("", 23, SMALL_GOLD, F_BOLD)
	step_lbl.visible = false
	pv.add_child(step_lbl)
	pat_line = _label("", 25, PAT_RED, F_BOLD)
	pat_line.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	pat_line.custom_minimum_size.x = W - 260
	pat_line.visible = false
	pat_line_src = null
	pv.add_child(pat_line)


func _build_bubble() -> void:
	bubble = PanelContainer.new()
	bubble.position = Vector2(54, 338)
	bubble.size = Vector2(W - 108, 10)
	bubble.add_theme_stylebox_override("panel", _pad(_sb(Color(1, 0.992, 0.97, 0.97), 38, 3, Color(0.88, 0.78, 0.60, 0.7), 10), 36, 22))
	bubble.mouse_filter = Control.MOUSE_FILTER_STOP
	bubble.gui_input.connect(func(ev: InputEvent) -> void:
		if ev is InputEventMouseButton and ev.pressed and typing:
			typed = type_total
	)
	ui_root.add_child(bubble)
	var v := VBoxContainer.new()
	v.add_theme_constant_override("separation", 8)
	bubble.add_child(v)
	var hr := HBoxContainer.new()
	hr.add_theme_constant_override("separation", 10)
	v.add_child(hr)
	bubble_name = _label("", 29, SMALL_GOLD, F_HEAVY)
	bubble_name.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	hr.add_child(bubble_name)
	lang_row = HBoxContainer.new()
	lang_row.add_theme_constant_override("separation", 8)
	hr.add_child(lang_row)
	for pair in [["en", "EN"], ["ko", "한"], ["hint", "핵심"]]:
		var code: String = pair[0]
		var lang_names := {"en": "영어 원문 보기", "ko": "한국어로 보기", "hint": "핵심만 보기"}
		var b := _tap(_pad(_sb(Color(0.92, 0.9, 0.86), 999), 22, 6), func() -> void: _set_lang(code), null, lang_names[code])
		var l := _label(pair[1], 28, INK, F_BOLD, HORIZONTAL_ALIGNMENT_CENTER)
		b.add_child(l)
		lang_row.add_child(b)
		lang_btns[code] = b
	lang_row.visible = false
	bubble_text = _label("", 38, INK, F_MED, HORIZONTAL_ALIGNMENT_LEFT, true)
	bubble_text.custom_minimum_size.x = W - 188
	v.add_child(bubble_text)
	bubble_tail = Polygon2D.new()
	bubble_tail.polygon = PackedVector2Array([Vector2(-24, -4), Vector2(24, -4), Vector2(0, 26)])
	bubble_tail.color = Color(1, 0.992, 0.97, 0.97)
	bubble.add_child(bubble_tail)
	bubble.resized.connect(func() -> void: bubble_tail.position = Vector2(bubble.size.x / 2, bubble.size.y))
	bubble.visible = false


func _build_note() -> void:
	note = PanelContainer.new()
	note.position = Vector2(36, 1262)
	note.size = Vector2(W - 72, 10)
	note.add_theme_stylebox_override("panel", _pad(_sb(Color(1.0, 0.955, 0.835, 0.98), 28, 3, GOLD, 12), 26, 20))
	note.mouse_filter = Control.MOUSE_FILTER_STOP
	note.gui_input.connect(func(ev: InputEvent) -> void:
		if ev is InputEventMouseButton and ev.pressed:
			note_left = 0.0
	)
	note.rotation = deg_to_rad(-0.35)
	ui_root.add_child(note)
	var h := HBoxContainer.new()
	h.add_theme_constant_override("separation", 18)
	note.add_child(h)
	note_avatar_box = PanelContainer.new()
	note_avatar_box.custom_minimum_size = Vector2(94, 94)
	note_avatar_box.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	note_avatar_box.mouse_filter = Control.MOUSE_FILTER_IGNORE
	note_avatar_box.add_theme_stylebox_override("panel", _pad(_sb(Color(0.99, 0.97, 0.92), 47, 4, GOLD), 3, 3))
	note_avatar_tex = TextureRect.new()
	note_avatar_tex.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	note_avatar_tex.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	note_avatar_tex.mouse_filter = Control.MOUSE_FILTER_IGNORE
	note_avatar_box.add_child(note_avatar_tex)
	h.add_child(note_avatar_box)
	var nv := VBoxContainer.new()
	nv.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	nv.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	h.add_child(nv)
	note_name = _label("민지", 29, Color(0.50, 0.31, 0.06), F_HEAVY)
	nv.add_child(note_name)
	note_text = _label("", 33, Color(0.20, 0.14, 0.07), F_MED, HORIZONTAL_ALIGNMENT_LEFT, true)
	note_text.custom_minimum_size.x = W - 260
	note_text.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	nv.add_child(note_text)
	note.visible = false


func _build_actions() -> void:
	act_row = _ctl(Vector2(30, 1512), Vector2(W - 60, 116), ui_root)
	act_hint = _tap(_pad(_sb(Color(1.0, 0.9, 0.52), 999, 0, Color(0, 0, 0, 0), 6), 30, 16), _show_hint, act_row, "민지 쪽지")
	var hh := HBoxContainer.new()
	hh.add_theme_constant_override("separation", 10)
	act_hint.add_child(hh)
	hh.add_child(_icon("note", 54))
	var hl := _label("민지 쪽지", 34, Color(0.35, 0.24, 0.06), F_BOLD)
	hl.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	hh.add_child(hl)
	act_hint_lbl = hl
	act_hint.position = Vector2(0, 14)
	act_talk = _tap(_pad(_sb(NAVY, 999, 0, Color(0, 0, 0, 0), 6), 34, 16), open_talk, act_row, "말로 대응")
	var th := HBoxContainer.new()
	th.add_theme_constant_override("separation", 10)
	act_talk.add_child(th)
	th.add_child(_icon("talk", 54, Color.WHITE))
	act_talk_lbl = _label("말로 대응", 36, Color.WHITE, F_BOLD)
	act_talk_lbl.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	th.add_child(act_talk_lbl)
	act_talk.position = Vector2(300, 14)
	act_next = _tap(_pad(_sb(GOLD, 999, 0, Color(0, 0, 0, 0), 6), 38, 16), proceed, act_row, "다음 손님")
	var nh := HBoxContainer.new()
	nh.add_theme_constant_override("separation", 10)
	act_next.add_child(nh)
	act_next_lbl = _label("다음 손님", 38, INK, F_HEAVY)
	act_next_lbl.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	nh.add_child(act_next_lbl)
	nh.add_child(_icon("next", 46))
	act_next.position = Vector2(640, 14)
	act_row.visible = false


func _build_dock() -> void:
	dock = PanelContainer.new()
	dock.position = Vector2(0, 1638)
	dock.size = Vector2(W, 282)
	var ds := _pad(_sb(Color(0.10, 0.08, 0.07, 0.93), 0), 16, 18, 16, 32)
	ds.border_width_top = 3
	ds.border_color = Color(0.93, 0.72, 0.34, 0.45)
	dock.add_theme_stylebox_override("panel", ds)
	dock.mouse_filter = Control.MOUSE_FILTER_STOP
	ui_root.add_child(dock)
	var row := HBoxContainer.new()
	row.add_theme_constant_override("separation", 12)
	row.alignment = BoxContainer.ALIGNMENT_CENTER
	dock.add_child(row)
	for d in DOCK:
		var key: String = d[0]
		var b := _tap(_pad(_sb(Color(1, 0.96, 0.9, 0.08), 30, 3, Color(1, 0.9, 0.7, 0.12)), 6, 12), func() -> void: on_prop(key, true), row, str(d[1]))
		b.custom_minimum_size = Vector2(194, 214)
		var v := VBoxContainer.new()
		v.alignment = BoxContainer.ALIGNMENT_CENTER
		v.add_theme_constant_override("separation", 8)
		b.add_child(v)
		var thumb := TextureRect.new()
		thumb.texture = _art(ART_PROP + "prop_" + key + ".webp")
		thumb.custom_minimum_size = Vector2(118, 118)
		thumb.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
		thumb.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
		thumb.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
		thumb.mouse_filter = Control.MOUSE_FILTER_IGNORE
		v.add_child(thumb)
		dock_thumbs[key] = thumb
		var l := _label(d[1], 28, Color(1, 0.97, 0.92, 0.95), F_BOLD, HORIZONTAL_ALIGNMENT_CENTER)
		v.add_child(l)
		dock_labels[key] = l
		dock_btns[key] = b


# =================================================================== hud updates

func _update_hud(animate := true) -> void:
	day_lbl.text = "DAY %d" % gs.day_number()
	rank_lbl.text = "%d층 %s" % [gs.floor_no, gs.rank_title]
	rp_lbl.text = "%d RP" % gs.rp
	for k in gauges.keys():
		var gg: Dictionary = gauges[k]
		var v := int(gs.stats[k])
		gg.val.text = str(v)
		var w: float = gg.w * v / 100.0
		if animate and not instant and int(gg.shown) != v and int(gg.shown) >= 0:
			var tw := create_tween()
			tw.tween_property(gg.fill, "size:x", w, 0.9).set_trans(Tween.TRANS_ELASTIC).set_ease(Tween.EASE_OUT)
			var box: Control = gg.box
			box.pivot_offset = box.size / 2
			var tw2 := create_tween()
			tw2.tween_property(box, "scale", Vector2(1.06, 1.06), 0.08)
			tw2.tween_property(box, "scale", Vector2.ONE, 0.5).set_trans(Tween.TRANS_ELASTIC).set_ease(Tween.EASE_OUT)
		else:
			gg.fill.size.x = w
		gg.fill.color = STAT_COLORS[k] if v > 25 else RED
		gg.shown = v


func _set_clock(hhmm: String) -> void:
	var p := hhmm.split(":")
	if p.size() == 2:
		clock_min = int(p[0]) * 60 + int(p[1])
	clock_acc = 0.0
	_draw_clock()


func _draw_clock() -> void:
	clock_lbl.text = "%02d:%02d" % [int(clock_min / 60) % 24, clock_min % 60]
	# the trade world clock board shows the same Seoul minute as the HUD
	if is_instance_valid(stage):
		stage.set_clock_time(clock_lbl.text)


func _toggle_mute() -> void:
	sfx.muted = not sfx.muted
	mute_icon.on = not sfx.muted
	mute_icon.queue_redraw()
	_name_control(mute_btn, "소리 켜기" if sfx.muted else "소리 끄기")


func float_deltas(deltas: Dictionary) -> void:
	if deltas.is_empty():
		_update_hud()
		return
	var i := 0
	for k in deltas.keys():
		var d := int(deltas[k])
		var pos := Vector2.ZERO
		var col := GREEN if d > 0 else RED
		var txt := ("+%d" % d) if d > 0 else str(d)
		if gauges.has(k):
			var box: Control = gauges[k].box
			pos = box.position + Vector2(box.size.x - 120, 70)
			col = Color(0.5, 1.0, 0.7) if d > 0 else Color(1.0, 0.45, 0.45)
		elif k == "rp":
			pos = rp_lbl.global_position + Vector2(0, 60)
			col = Color(1.0, 0.86, 0.45)
			txt += " RP"
		else:
			continue
		var l := _label(txt, 58, col, F_HEAVY)
		l.add_theme_color_override("font_outline_color", Color(0.05, 0.05, 0.08))
		l.add_theme_constant_override("outline_size", 14)
		l.position = pos
		floaters.add_child(l)
		l.pivot_offset = Vector2(40, 30)
		l.scale = Vector2(0.4, 0.4)
		var tw := create_tween()
		tw.tween_interval(i * 0.08)
		tw.tween_property(l, "scale", Vector2(1.15, 1.15), 0.18).set_trans(Tween.TRANS_BACK).set_ease(Tween.EASE_OUT)
		tw.parallel().tween_property(l, "position:y", pos.y + 70, 0.9).set_ease(Tween.EASE_OUT)
		tw.tween_property(l, "modulate:a", 0.0, 0.5)
		tw.tween_callback(l.queue_free)
		i += 1
	_update_hud()


func penalty_fx() -> void:
	streak = 0
	if is_instance_valid(streak_pill):
		streak_pill.visible = false
	sfx.play("penalty")
	stage.shake(0.2, 0.045)
	flash.modulate.a = 1.0
	var tw := create_tween()
	tw.tween_property(flash, "modulate:a", 0.0, 0.7).set_delay(0.12)


func _bump_streak() -> void:
	streak += 1
	if is_instance_valid(streak_pill):
		streak_pill.visible = streak >= 2
		if streak >= 2:
			streak_lbl.text = "완벽 응대 x%d" % streak
			streak_pill.pivot_offset = streak_pill.size / 2
			streak_pill.scale = Vector2(0.7, 0.7)
			var tw := create_tween()
			tw.tween_property(streak_pill, "scale", Vector2.ONE, 0.35).set_trans(Tween.TRANS_ELASTIC).set_ease(Tween.EASE_OUT)
			sfx.play("combo", 0.95 + minf(streak, 6) * 0.07)
			_spawn_pop_text("완벽 응대 x%d!" % streak, Vector2(W * 0.5 - 140.0, 480.0), Color(1.0, 0.88, 0.38))


func _spawn_pop_text(txt: String, pos: Vector2, col := GOLD) -> void:
	var l := _label(txt, 48, col, F_HEAVY)
	l.add_theme_color_override("font_outline_color", Color(0.12, 0.08, 0.04))
	l.add_theme_constant_override("outline_size", 12)
	l.position = pos
	floaters.add_child(l)
	l.pivot_offset = Vector2(60, 26)
	l.scale = Vector2(0.5, 0.5)
	var tw := create_tween()
	tw.tween_property(l, "scale", Vector2(1.12, 1.12), 0.16).set_trans(Tween.TRANS_BACK).set_ease(Tween.EASE_OUT)
	tw.parallel().tween_property(l, "position:y", pos.y - 70.0, 0.85).set_ease(Tween.EASE_OUT)
	tw.tween_property(l, "modulate:a", 0.0, 0.38)
	tw.tween_callback(l.queue_free)


func show_toast(text: String, sec := 2.4) -> void:
	# set the timer first so a frame that ends typing cannot hide the toast before it is placed
	toast_left = sec
	toast_lbl.text = text
	toast.visible = true
	toast.reset_size()
	_place_toast()
	await get_tree().process_frame
	_place_toast()


## Keeps the toast clear of the action row, the open tool window and the sticky note.
func _place_toast() -> void:
	var y := 1410.0 - toast.size.y
	if modal.visible:
		y = 324.0
	elif note.visible:
		y = minf(y, note.position.y - toast.size.y - 14.0)
	toast.position = Vector2((W - toast.size.x) / 2.0, y)


const NOTE_MIN_SEC := 2.5


## Notes queue up: a new one waits until the current one has been readable for a moment.
func show_note(speaker: String, text: String, sec := -1.0) -> void:
	if text == "":
		return
	var dur := sec if sec > 0 else clampf(3.5 + text.length() / 9.0, 4.0, 9.0)
	if note.visible and note_left > 0.0 and note_name.text == speaker and note_text.text == text:
		return
	if not note_queue.is_empty() and note_queue[-1][0] == speaker and note_queue[-1][1] == text:
		return
	if note.visible and note_left > 0.0:
		note_queue.append([speaker, text, dur])
		note_left = minf(note_left, maxf(0.0, NOTE_MIN_SEC - note_age))
		return
	_present_note(speaker, text, dur)


func _clear_notes() -> void:
	note_queue.clear()
	note.visible = false
	note_left = 0.0


func _present_note(speaker: String, text: String, dur: float) -> void:
	note_name.text = speaker
	note_text.text = text
	var av_key := _speaker_avatar_key(speaker)
	if av_key == "minji" and (text.contains("깔끔") or text.contains("나이스") or text.contains("딱 그렇게") or text.contains("그거야") or text.contains("새 인코더") or text.contains("분위기부터 다르다")):
		av_key = "minji_happy"
	if av_key != "":
		var av_tex := _art(ART_AVATAR + av_key + ".webp")
		if av_tex == null and av_key == "minji_happy":
			av_tex = _art(ART_AVATAR + "minji.webp")
		if av_tex != null:
			note_avatar_tex.texture = av_tex
			note_avatar_box.visible = true
			note_text.custom_minimum_size.x = W - 260
		else:
			note_avatar_box.visible = false
			note_text.custom_minimum_size.x = W - 150
	else:
		note_avatar_box.visible = false
		note_text.custom_minimum_size.x = W - 150
	note.visible = true
	note.reset_size()
	note_left = dur
	note_age = 0.0
	note.pivot_offset = Vector2(60, 60)
	note.scale = Vector2(0.9, 0.9)
	var tw := create_tween()
	tw.tween_property(note, "scale", Vector2.ONE, 0.3).set_trans(Tween.TRANS_BACK).set_ease(Tween.EASE_OUT)
	sfx.play("blip", 1.12)


# =================================================================== bubble and typing

func _set_lang(code: String) -> void:
	lang = code
	_paint_lang()
	_render_bubble(true)
	if is_instance_valid(pat_line) and pat_line.visible and pat_line_src != null:
		pat_line.text = tx(pat_line_src)


func _paint_lang() -> void:
	for k in lang_btns.keys():
		var on: bool = k == lang
		lang_btns[k].add_theme_stylebox_override("panel", _pad(_sb(NAVY if on else Color(0.92, 0.9, 0.86), 999), 22, 6))
		(lang_btns[k].get_child(0) as Label).add_theme_color_override("font_color", Color.WHITE if on else INK)


func say(speaker: String, src, pitch := 1.0, is_player := false) -> void:
	bubble_src = src
	bubble_speaker = speaker
	blip_pitch = pitch
	bubble.visible = true
	bubble_name.text = speaker
	var st := _pad(_sb(NAVY if is_player else Color(1, 1, 1, 0.97), 44, 0, Color(0, 0, 0, 0), 10), 40, 26)
	bubble.add_theme_stylebox_override("panel", st)
	bubble_tail.color = NAVY if is_player else Color(1, 1, 1, 0.97)
	bubble_tail.visible = not is_player
	bubble_text.add_theme_color_override("font_color", Color.WHITE if is_player else INK)
	bubble_name.add_theme_color_override("font_color", GOLD if is_player else SMALL_GOLD)
	lang_row.visible = typeof(src) == TYPE_DICTIONARY
	if lang_row.visible:
		_paint_lang()
	_render_bubble(false)
	bubble.pivot_offset = Vector2(bubble.size.x / 2, bubble.size.y)
	bubble.scale = Vector2(0.94, 0.94)
	var tw := create_tween()
	tw.tween_property(bubble, "scale", Vector2.ONE, 0.25).set_trans(Tween.TRANS_BACK).set_ease(Tween.EASE_OUT)
	if is_instance_valid(cur_char) and not is_player:
		cur_char.talking = true


func _render_bubble(full: bool) -> void:
	var text := tx(bubble_src)
	if typeof(bubble_src) == TYPE_DICTIONARY and lang == "hint" and not bubble_src.has("hint"):
		text = GameState.line(bubble_src, "ko")
	bubble_text.text = text
	bubble.reset_size()
	bubble.size.x = W - 120
	type_total = text.length()
	if full or instant:
		typed = type_total
		bubble_text.visible_characters = -1
		if typing:
			typing = false
			_typing_done()
		elif instant:
			_typing_done()
	else:
		typed = 0.0
		last_blip = 0
		bubble_text.visible_characters = 0
		typing = true


func _typing_done() -> void:
	if is_instance_valid(cur_char):
		cur_char.talking = false
	say_done.emit()


func wait_say() -> void:
	if typing:
		await say_done
	else:
		await get_tree().process_frame


func _wait(sec: float) -> void:
	if instant:
		await get_tree().process_frame
	else:
		await get_tree().create_timer(sec).timeout


func guest_say(src, face := "") -> void:
	var gd: Dictionary = gs.guest()
	if face != "" and is_instance_valid(cur_char):
		cur_char.set_face(face)
	say(str(gd.get("name", "")), src, float(gd.get("appearance", {}).get("voicePitch", 1.0)))
	await wait_say()


func player_say(text: String) -> void:
	say("나", text, 0.9, true)
	await wait_say()
	await _wait(0.7)


# =================================================================== screens

func _screen_bg(alpha := 0.62) -> ColorRect:
	_clear(screen)
	screen.mouse_filter = Control.MOUSE_FILTER_STOP
	var bg := ColorRect.new()
	bg.color = Color(0.04, 0.05, 0.09, alpha)
	bg.size = Vector2(W, H)
	screen.add_child(bg)
	return bg


func _hide_play_ui() -> void:
	toast.visible = false
	hud.visible = false
	bubble.visible = false
	_clear_notes()
	act_row.visible = false
	dock.visible = false
	close_modal()
	stage.set_highlights([])


func show_title() -> void:
	token += 1
	mode = "title"
	_clear_characters()
	_hide_play_ui()
	stage.set_job_theme(job)
	stage.apply_upgrades([])
	stage.set_lighting("trade_morning" if job == "trade" else "morning")
	stage.set_staff(true, false, gs.campaign.cast, _side_key())
	var bg := _screen_bg(0.0)
	if is_instance_valid(stage.minji):
		stage.minji.set_face("happy")
	var grad := TextureRect.new()
	var gt := GradientTexture2D.new()
	var gr := Gradient.new()
	gr.set_color(0, Color(0.07, 0.05, 0.04, 0.12))
	gr.set_color(1, Color(0.07, 0.05, 0.04, 0.88))
	gr.add_point(0.62, Color(0.07, 0.05, 0.04, 0.08))
	gt.gradient = gr
	gt.fill_from = Vector2(0, 0)
	gt.fill_to = Vector2(0, 1)
	grad.texture = gt
	grad.size = Vector2(W, H)
	grad.stretch_mode = TextureRect.STRETCH_SCALE
	grad.mouse_filter = Control.MOUSE_FILTER_IGNORE
	bg.add_child(grad)
	# job tabs: 1. hotel front, 2. overseas sales and trade
	var tabs := HBoxContainer.new()
	tabs.name = "JobTabs"
	tabs.alignment = BoxContainer.ALIGNMENT_CENTER
	tabs.add_theme_constant_override("separation", 16)
	tabs.position = Vector2(60, 46)
	tabs.size = Vector2(W - 120, 96)
	screen.add_child(tabs)
	for jk in JOB_ORDER:
		var on: bool = jk == job
		var st := _pad(_sb(GOLD if on else Color(0.11, 0.085, 0.07, 0.78), 999, 3, GOLD if on else Color(0.93, 0.72, 0.34, 0.5), 8), 34, 18)
		var tb := _tap(st, func() -> void: _pick_job(jk), tabs, str(JOBS[jk].tab))
		tb.name = "JobTab_" + jk
		tb.custom_minimum_size = Vector2(440, 0)
		var tl := _label(str(JOBS[jk].tab), 36, INK if on else Color(1, 0.95, 0.86), F_HEAVY, HORIZONTAL_ALIGNMENT_CENTER)
		tl.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
		tb.add_child(tl)
	var top := PanelContainer.new()
	top.add_theme_stylebox_override("panel", _pad(_sb(Color(0.11, 0.085, 0.07, 0.82), 44, 3, Color(0.93, 0.72, 0.34, 0.55), 14), 48, 36))
	top.position = Vector2(90, 176)
	top.size = Vector2(W - 180, 10)
	screen.add_child(top)
	var tv := VBoxContainer.new()
	tv.add_theme_constant_override("separation", 6)
	top.add_child(tv)
	tv.add_child(_label(_u("titleLatin", "HOTEL FRONT"), 34, GOLD, F_LATIN, HORIZONTAL_ALIGNMENT_CENTER))
	tv.add_child(_label(_u("titleKo", "프런트 데스크"), 108, Color.WHITE, F_HEAVY, HORIZONTAL_ALIGNMENT_CENTER))
	tv.add_child(_label(_u("subtitle", "카운터 뒤에서 보내는 닷새 근무"), 36, Color(1, 0.96, 0.88, 0.86), F_MED, HORIZONTAL_ALIGNMENT_CENTER))
	var box := VBoxContainer.new()
	box.add_theme_constant_override("separation", 18)
	box.position = Vector2(180, 1455)
	box.size = Vector2(W - 360, 10)
	screen.add_child(box)
	var has_save := FileAccess.file_exists(save_path)
	if has_save:
		var sd = GameState._read_json(save_path)
		var info := ""
		if typeof(sd) == TYPE_DICTIONARY:
			info = "DAY %d 출근 전" % (int(sd.get("day_index", 0)) + 1)
			if sd.get("phase", "") == "shop":
				info = "DAY %d 마감 뒤 상점" % int(sd.get("days_completed", 0))
			if sd.get("phase", "") == "promotion":
				info = "DAY %d 마감, 승급 결과" % int(sd.get("days_completed", 0))
			if sd.get("campaign_done", false):
				info = _u("doneLabel", "닷새 근무 마침")
				if int(sd.get("days_completed", 0)) < gs.day_count():
					info = "DAY %d부터 새 근무가 열렸어요" % (int(sd.get("days_completed", 0)) + 1)
		box.add_child(_button("이어하기", continue_game, "primary", 48))
		box.add_child(_label(info, 28, Color(1, 0.96, 0.88, 0.82), F_MED, HORIZONTAL_ALIGNMENT_CENTER))
		var sub_row := HBoxContainer.new()
		sub_row.alignment = BoxContainer.ALIGNMENT_CENTER
		sub_row.add_theme_constant_override("separation", 16)
		box.add_child(sub_row)
		sub_row.add_child(_button("처음부터 다시", _ask_restart, "ghost", 36, 340))
		sub_row.add_child(_button("올라갈 길 보기", _show_roadmap_preview, "dark", 36, 340))
	else:
		box.add_child(_button("출근하기", new_game, "primary", 52))
		box.add_child(_label(_u("startHint", "손님 열다섯 명, 닷새 근무"), 30, Color(1, 0.96, 0.88, 0.85), F_MED, HORIZONTAL_ALIGNMENT_CENTER))
		box.add_child(_button("이 건물에서 올라갈 길 보기", _show_roadmap_preview, "ghost", 34))
	var rel := _label("체험 시안  |  2027년 2월 정식 출시 예정", 28, GOLD, F_BOLD, HORIZONTAL_ALIGNMENT_CENTER)
	rel.position = Vector2(0, 1808)
	rel.size = Vector2(W, 42)
	screen.add_child(rel)
	var foot := _label(_u("titleFoot", "카운터 위 황동 벨도 눌러 볼 수 있어요 (단축키 B)  |  소리 켜기 권장"), 23, Color(1, 0.95, 0.86, 0.65), F_REG, HORIZONTAL_ALIGNMENT_CENTER)
	foot.position = Vector2(0, 1854)
	foot.size = Vector2(W, 40)
	screen.add_child(foot)
	var bell_rect: Rect2 = stage.prop_rects["bell"]
	var bell_a11y := _tap(_sb(Color(0, 0, 0, 0), 28), _ring_bell, screen, _u("bellLabel", "황동 벨 울리기"))
	bell_a11y.position = bell_rect.position
	bell_a11y.size = bell_rect.size


## Title tab: switch job, then fade the stage over so the change reads as a scene cut.
## While the fade runs, the fade layer swallows clicks and start or continue waits, so a tap
## in the first 0.12 seconds cannot open the job the player just left.
func _pick_job(j: String) -> void:
	if mode != "title" or j == job or _switching_job:
		return
	if not instant:
		_switching_job = true
		fade.mouse_filter = Control.MOUSE_FILTER_STOP
		fade.modulate.a = 0.0
		var tw := create_tween()
		tw.tween_property(fade, "modulate:a", 0.85, 0.12)
		tw.tween_callback(func() -> void:
			if mode == "title":
				set_job(j)
		)
		tw.tween_property(fade, "modulate:a", 0.0, 0.28)
		tw.tween_callback(_end_job_switch)
	else:
		set_job(j)


func _end_job_switch() -> void:
	_switching_job = false
	fade.mouse_filter = Control.MOUSE_FILTER_IGNORE


## Floors of the career ladder for this job, top floor first, marked against the reached floor.
func _roadmap_rows(reached_floor: int) -> Array:
	var rows: Array = []
	for r in gs.campaign.get("careerRoadmap", []):
		var e: Dictionary = r.duplicate()
		e.done = int(r.floor) <= reached_floor
		e.now = int(r.floor) == reached_floor
		rows.append(e)
	rows.reverse()
	return rows


func _show_roadmap_preview() -> void:
	var cur_floor: int = gs.floor_no
	if mode == "title":
		cur_floor = 1
		if FileAccess.file_exists(save_path):
			var sd = GameState._read_json(save_path)
			if typeof(sd) == TYPE_DICTIONARY:
				cur_floor = int(sd.get("floor_no", 1))
	var body := open_modal(_u("roadmapTitle", "이 건물에서 올라갈 길"))
	body.add_child(_label(str(gs.campaign.get("roadmapIntro", "")), 30, Color(0.28, 0.30, 0.35), F_MED, HORIZONTAL_ALIGNMENT_LEFT, true))
	for f in _roadmap_rows(cur_floor):
		var hi: bool = f.now
		var rank := str(f.rankTitle)
		if hi:
			rank += " (지금 자리)"
		elif not f.done and int(f.floor) == cur_floor + 1:
			rank += " (다음 목표)"
		var fc := _card(NAVY if hi else Color(0.95, 0.92, 0.86), 26, 26)
		body.add_child(fc)
		var fh := HBoxContainer.new()
		fh.add_theme_constant_override("separation", 20)
		fc.add_child(fh)
		fh.add_child(_label("%d층" % int(f.floor), 48, GOLD if hi else SMALL_GOLD, F_HEAVY))
		var fv := VBoxContainer.new()
		fv.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		fv.add_theme_constant_override("separation", 4)
		fh.add_child(fv)
		fv.add_child(_label(rank, 34, Color.WHITE if hi else INK, F_HEAVY, HORIZONTAL_ALIGNMENT_LEFT, true))
		var dl := _label(str(f.unlocks), 28, Color(1, 1, 1, 0.88) if hi else Color(0.26, 0.28, 0.33), F_MED, HORIZONTAL_ALIGNMENT_LEFT, true)
		dl.custom_minimum_size.x = 660
		fv.add_child(dl)


func new_game() -> void:
	if _switching_job:
		return
	streak = 0
	if is_instance_valid(streak_pill):
		streak_pill.visible = false
	gs.new_game()
	_save("brief")
	show_brief()


func continue_game() -> void:
	if _switching_job:
		return
	streak = 0
	if is_instance_valid(streak_pill):
		streak_pill.visible = false
	var d: Dictionary = gs.load_from(save_path)
	if d.is_empty():
		show_toast("저장 파일을 읽지 못했어요. 처음부터 다시 시작해 주세요.", 2.6)
		return
	var phase := str(d.get("phase", "brief"))
	if phase == "promotion":
		show_promotion()
	elif gs.campaign_done:
		show_shop(true)
	elif phase == "shop" or (phase == "done" and gs.extended):
		# a finished three-day hotel run resumes in the shop before the new Day 4
		show_shop(false)
	else:
		show_brief()


## Saves only at safe boundaries (before the morning brief, in the shop, on the promotion card).
## A save in the middle of a shift would replay the day from its first guest on load.
func _save(phase: String) -> void:
	if mode == "play":
		push_warning("save skipped during a shift")
		return
	gs.save_to(save_path, phase)


## One confirmation before a stored run is thrown away.
func _ask_restart() -> void:
	# during the job switch fade the save slot is about to change under the player
	if _switching_job:
		return
	if not FileAccess.file_exists(save_path):
		_restart()
		return
	if screen.has_node("ConfirmRestart"):
		return
	# while the question is up, the buttons behind it must not take Tab/Enter
	var locked: Array = []
	for n in screen.find_children("*", "Control", true, false):
		var c := n as Control
		if c.focus_mode != Control.FOCUS_NONE:
			locked.append([c, c.focus_mode])
			c.focus_mode = Control.FOCUS_NONE
	var layer := Control.new()
	layer.name = "ConfirmRestart"
	layer.size = Vector2(W, H)
	layer.mouse_filter = Control.MOUSE_FILTER_STOP
	screen.add_child(layer)
	var dim := ColorRect.new()
	dim.color = Color(0.02, 0.03, 0.06, 0.72)
	dim.size = Vector2(W, H)
	dim.mouse_filter = Control.MOUSE_FILTER_IGNORE
	layer.add_child(dim)
	var card := PanelContainer.new()
	card.add_theme_stylebox_override("panel", _pad(_sb(CREAM, 44, 0, Color(0, 0, 0, 0), 16), 50, 44))
	card.position = Vector2(90, 700)
	card.size = Vector2(W - 180, 10)
	layer.add_child(card)
	var v := VBoxContainer.new()
	v.add_theme_constant_override("separation", 30)
	card.add_child(v)
	var q := _label("저장된 진행을 지우고 DAY 1부터 다시 시작할까요?", 40, INK, F_HEAVY, HORIZONTAL_ALIGNMENT_CENTER, true)
	q.custom_minimum_size.x = W - 280
	v.add_child(q)
	var row := HBoxContainer.new()
	row.alignment = BoxContainer.ALIGNMENT_CENTER
	row.add_theme_constant_override("separation", 24)
	v.add_child(row)
	var close := func() -> void:
		for e in locked:
			if is_instance_valid(e[0]):
				e[0].focus_mode = e[1]
		layer.queue_free()
	var cancel := _button("취소", close, "ghost", 40, 300)
	row.add_child(cancel)
	row.add_child(_button("처음부터 다시", _restart, "red", 40, 300))
	cancel.grab_focus.call_deferred()


func _apply_day_scene() -> void:
	var d: Dictionary = gs.day()
	stage.set_job_theme(job)
	stage.apply_upgrades(gs.owned)
	stage.set_lighting(str(d.lighting))
	stage.set_room_tiles(gs.rooms)
	_refresh_staff(gs.jihoon_on_shift())
	stage.show_gift(false)
	stage.show_cash(false)
	stage.show_receipt_paper(false)
	stage.set_encoder_state("idle")
	if job == "hotel" and dock_thumbs.has("encoder") and is_instance_valid(dock_thumbs["encoder"]):
		(dock_thumbs["encoder"] as TextureRect).texture = _art(ART_PROP + ("prop_encoder_gold.webp" if gs.has_upgrade("fast_encoder") else "prop_encoder.webp"))


## The sidekick stands at the left corner on the days the campaign says so, except while
## the sidekick is the one standing at the desk (team lead Kang's own incidents, Minji on Day 5).
func _refresh_staff(rookie: bool) -> void:
	var d: Dictionary = gs.day()
	var side := _side_key()
	var show_side: bool = bool(d.get("sidekickOnFloor", gs.day_number() < 3))
	var gd: Dictionary = gs.guest()
	var side_art := str(gs.campaign.cast.get(side, {}).get("avatar", side))
	if show_side and not gd.is_empty():
		if Stage.char_key_for(str(gd.get("id", ""))) == side_art:
			show_side = false
	# the sidekick just finished their own incident and is still walking out: clear that copy
	# before the desk-corner sidekick appears, so the same person is never on screen twice
	if show_side and is_instance_valid(leaving_char) and leaving_char != stage.minji and str(leaving_char.char_key) == side_art:
		stage.remove_character(leaving_char)
		leaving_char = null
	stage.set_staff(show_side, rookie, gs.campaign.cast, side)


func show_brief() -> void:
	token += 1
	mode = "brief"
	_clear_characters()
	_hide_play_ui()
	_apply_day_scene()
	var d: Dictionary = gs.day()
	_screen_bg(0.5)
	var card := PanelContainer.new()
	card.add_theme_stylebox_override("panel", _pad(_sb(CREAM, 48, 0, Color(0, 0, 0, 0), 16), 54, 46))
	card.position = Vector2(60, 175 if gs.day_number() == 1 else 230)
	card.size = Vector2(W - 120, 10)
	screen.add_child(card)
	var v := VBoxContainer.new()
	v.add_theme_constant_override("separation", 18)
	card.add_child(v)
	var hr := HBoxContainer.new()
	hr.add_theme_constant_override("separation", 20)
	v.add_child(hr)
	hr.add_child(_label("DAY %d" % gs.day_number(), 96, GOLD.darkened(0.15), F_LATIN))
	var rv := VBoxContainer.new()
	rv.alignment = BoxContainer.ALIGNMENT_CENTER
	hr.add_child(rv)
	rv.add_child(_label("%d층 %s" % [gs.floor_no, gs.rank_title], 42, INK, F_HEAVY))
	rv.add_child(_label(str(d.shiftLabel), 30, MUTED, F_MED))
	v.add_child(_label(str(d.hotelTier), 30, MUTED, F_REG))
	var sep := ColorRect.new()
	sep.color = Color(0, 0, 0, 0.08)
	sep.custom_minimum_size = Vector2(0, 3)
	v.add_child(sep)
	var lines: Array = d.morningBrief.duplicate()
	if gs.jihoon_on_shift() and gs.upgrade(gs.assist_upgrade_id()).has("jihoonLine"):
		lines.append({"speaker": "jihoon", "line": gs.upgrade(gs.assist_upgrade_id()).jihoonLine})
	for ln in lines:
		var row := HBoxContainer.new()
		row.add_theme_constant_override("separation", 18)
		v.add_child(row)
		var sp_k := str(ln.speaker)
		var sp_c: Dictionary = gs.campaign.cast.get(sp_k, {})
		var is_side: bool = sp_k == _side_key()
		if sp_c.has("avatar"):
			var bc := GOLD if is_side else (NAVY if sp_k == "manager" else CHIP_BLUE)
			row.add_child(_avatar_badge(str(sp_c.avatar), 88.0, bc))
		var bv := VBoxContainer.new()
		bv.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		bv.add_theme_constant_override("separation", 6)
		row.add_child(bv)
		var cc := GOLD if is_side else (NAVY if sp_k == "manager" else CHIP_BLUE)
		var chip := PanelContainer.new()
		chip.add_theme_stylebox_override("panel", _pad(_sb(cc, 999), 20, 4))
		chip.size_flags_horizontal = Control.SIZE_SHRINK_BEGIN
		chip.add_child(_label(_speaker_name(sp_k), 26, INK if is_side else Color.WHITE, F_HEAVY, HORIZONTAL_ALIGNMENT_CENTER))
		bv.add_child(chip)
		var lt := _label(str(ln.line), 34, INK, F_MED, HORIZONTAL_ALIGNMENT_LEFT, true)
		lt.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		lt.custom_minimum_size.x = 700
		bv.add_child(lt)
	var info := HBoxContainer.new()
	info.add_theme_constant_override("separation", 14)
	v.add_child(info)
	var n = gs.guest_count()
	info.add_child(_label(_u("briefGuests", "오늘 손님 %d명") % n, 32, NAVY, F_BOLD))
	if gs.cash_carry != 0:
		info.add_child(_label("어제 시재 %s 이월" % GameState.won(gs.cash_carry), 32, RED, F_BOLD))
	var owned_names := []
	for id in gs.owned:
		owned_names.append(str(gs.upgrade(id).name))
	if owned_names.size() > 0:
		v.add_child(_label("들여놓은 것: " + ", ".join(owned_names), 28, MUTED, F_MED, HORIZONTAL_ALIGNMENT_LEFT, true))
	if gs.day_number() == 1:
		var guide := _card(Color(0.96, 0.92, 0.84), 24, 24)
		v.add_child(guide)
		var gv := VBoxContainer.new()
		gv.add_theme_constant_override("separation", 6)
		guide.add_child(gv)
		gv.add_child(_label("선배가 알려 주는 첫 출근 순서", 28, SMALL_GOLD, F_HEAVY))
		var g1 := _label("1. 아래 [여권 보기]로 예약 확인  >  2. [객실 모니터]에서 초록 빈방(VC) 배정  >  3. [키 굽기]로 객실 키 전달", 26, INK, F_BOLD, HORIZONTAL_ALIGNMENT_LEFT, true)
		g1.custom_minimum_size.x = 780
		gv.add_child(g1)
		var g2 := _label("중간에 헷갈리면 왼쪽 아래 [민지 쪽지]를 눌러 언제든 힌트를 볼 수 있어요.", 24, Color(0.32, 0.30, 0.28), F_MED, HORIZONTAL_ALIGNMENT_LEFT, true)
		g2.custom_minimum_size.x = 780
		gv.add_child(g2)
	var b := _button("출근하기", start_shift, "primary", 52)
	b.position = Vector2(240, 1600)
	b.custom_minimum_size = Vector2(W - 480, 0)
	screen.add_child(b)
	var brief_rel := _label("체험 시안  |  2027년 2월 정식 출시 예정", 26, Color(1, 0.92, 0.72, 0.82), F_MED, HORIZONTAL_ALIGNMENT_CENTER)
	brief_rel.position = Vector2(0, 1745)
	brief_rel.size = Vector2(W, 42)
	screen.add_child(brief_rel)
	_update_hud(false)


func start_shift() -> void:
	token += 1
	mode = "play"
	_clear(screen)
	screen.mouse_filter = Control.MOUSE_FILTER_IGNORE
	toast.visible = false
	_clear_characters()
	_apply_day_scene()
	hud.visible = true
	dock.visible = true
	act_row.visible = true
	_update_hud(false)
	_set_clock(str(gs.guest().get("arrivalTime", "08:00")))
	_start_guest(false)


# =================================================================== guest flow

func _clear_characters() -> void:
	for c in [cur_char, queue_char]:
		if is_instance_valid(c):
			stage.remove_character(c)
	cur_char = null
	queue_char = null
	at_counter = false
	for c in stage.characters.duplicate():
		if c != stage.jihoon and c != stage.minji:
			stage.remove_character(c)


func _start_guest(from_queue: bool) -> void:
	var my := token
	var gd: Dictionary = gs.guest()
	at_counter = false
	busy = true
	resolved_ready = false
	_reset_guest_ui(gd)
	var ch: Node
	if from_queue and is_instance_valid(queue_char):
		ch = queue_char
		queue_char = null
		if not instant:
			ch.walk_path(stage.queue_to_counter_path(), 1.9)
	else:
		ch = stage.make_character(gd.appearance, 0.022, str(gd.id))
		ch.place_at(stage.DOOR_OUT, 0.0)
		if not instant:
			sfx.play("chime")
			ch.walk_path(stage.enter_path(), 2.3)
	cur_char = ch
	_refresh_staff(gs.jihoon_in_scene())
	if instant:
		ch.place_at(stage.COUNTER_SPOT, 0.0)
	else:
		await ch.arrived
		if my != token:
			return
	ch.turn_to(0.0)
	_spawn_queue()
	at_counter = true
	_set_clock(str(gd.arrivalTime))
	_update_hud()
	if not gs.g.arrival_deltas.is_empty():
		float_deltas(gs.g.arrival_deltas)
	await _guest_opening(gd, my)
	if my != token:
		return
	busy = false
	_refresh_highlights()


func _spawn_queue() -> void:
	var ng: Dictionary = gs.next_guest()
	if ng.is_empty() or is_instance_valid(queue_char):
		return
	# the sidekick already stands at the corner, so the same person never waits in line too
	if is_instance_valid(stage.minji) and stage.side_key == Stage.char_key_for(str(ng.get("id", ""))):
		return
	queue_char = stage.make_character(ng.appearance, 0.022, str(ng.id))
	if gs.has_upgrade("espresso_bar") and ng.appearance.get("prop", "") != "coffee":
		queue_char.give_cup()
	if instant:
		queue_char.place_at(stage.QUEUE_SPOT, 0.0)
	else:
		queue_char.place_at(stage.DOOR_OUT, 0.0)
		queue_char.walk_path(stage.queue_path(), 1.6)
		queue_char.arrived.connect(func() -> void:
			if is_instance_valid(queue_char):
				queue_char.turn_to(0.0), CONNECT_ONE_SHOT)


func _reset_guest_ui(gd: Dictionary) -> void:
	close_modal()
	_clear_notes()
	bubble.visible = false
	pat_name.text = str(gd.get("name", ""))
	pat_role.text = str(gd.get("roleTag", ""))
	pat_line.visible = false
	pat_line_src = null
	pat_box.visible = true
	act_next.visible = false
	act_talk.visible = false
	act_hint.visible = true
	enc_progress = 0.0
	enc_holding = false
	pms_selected = ""
	lang = "en"
	stage.set_encoder_state("idle")
	stage.show_receipt_paper(false)
	stage.show_cash(false)
	stage.set_radio_blink(false)
	stage.set_vip_alert(false)
	stage.set_highlights([])
	_update_dock_highlight([])


func _opening_face(kind: String) -> String:
	if gs.guest().has("openingFace"):
		return str(gs.guest().openingFace)
	match kind:
		"pos_conflict", "pms_dispute", "protect_rookie", "overbooking_climax": return "angry"
	return "neutral"


func _guest_opening(gd: Dictionary, my: int) -> void:
	var kind: String = gd.kind
	if kind == "protect_rookie":
		cur_char.turn_to(0.75)
	await guest_say(gs.opening_line(), _opening_face(kind))
	if my != token:
		return
	match kind:
		"revisit_echo":
			await _wait(0.9)
			var b: Dictionary = gs.revisit_branch()
			if b.key == "true":
				stage.show_gift(true)
				sfx.play("good")
			await guest_say(b.openingLine, str(b.guestFace))
			if b.has("minjiLine"):
				show_note(_side_name(), str(b.minjiLine))
			elif b.key == "true":
				show_note(_side_name(), "어? 어제 그 손님이다. 손에 든 거 커피 아니야?")
		"protect_rookie":
			if is_instance_valid(stage.jihoon):
				stage.jihoon.set_face("shocked")
			show_note(_rookie_name(), gs.rookie_line(), 6.0)
		"vip_english":
			var memo: String = gs.vip_memo()
			if memo != "":
				stage.set_vip_alert(true, memo)
				show_note(VIP_TABLET_NOTE, memo, 6.0)
			if gd.has("openingNote"):
				show_note(str(gd.openingNote.speaker), str(gd.openingNote.line), 6.0)
			else:
				show_note("민지", "예약증이랑 모니터 자동 배정, 둘 다 봐. 말풍선 오른쪽 위에 EN, 한, 핵심 버튼 있어.", 6.0)
		"overbooking_climax":
			if gd.has("openingNote"):
				show_note(str(gd.openingNote.speaker), str(gd.openingNote.line), 6.0)


func _refresh_highlights() -> void:
	var names := _wanted_props()
	highlight_now = names
	stage.set_highlights(names)
	stage.set_radio_blink(names.has("radio"))
	_update_dock_highlight(names)
	_update_step_hint()
	var talk_opts: Array = gs.choices_for_tools(["talk_only"])
	var reply_open: bool = mode == "play" and at_counter and not busy and gs.g.awaiting_reply
	if reply_open:
		# the closing line window can be closed by mistake, so the action row keeps a way back
		act_talk.visible = true
		act_talk_lbl.text = "마무리 한마디"
		act_talk.reset_size()
		_name_control(act_talk, "마무리 한마디")
		talk_pulse = true
		return
	act_talk_lbl.text = "말로 대응"
	act_talk.reset_size()
	_name_control(act_talk, "말로 대응")
	act_talk.visible = mode == "play" and at_counter and not gs.g.resolved and gs.g.choice_id == "" and talk_opts.size() > 0
	talk_pulse = act_talk.visible and names.is_empty()


func _wanted_props() -> Array:
	if not at_counter or busy or gs.g.resolved:
		return []
	var gd: Dictionary = gs.guest()
	var g: Dictionary = gs.g
	match gd.kind:
		"checkin", "vip_english":
			if g.awaiting_reply:
				return []
			if not g.passport_seen:
				return ["passport"]
			if g.selected_room == "":
				return ["pms"]
			return ["encoder"]
		"pos_conflict":
			if not g.passport_seen:
				return ["passport"]
			return ["pay"] if g.choice_id == "" else []
		"radio_checkin":
			if g.followup_ready:
				return ["pms"] if g.selected_room == "" else ["encoder"]
			if g.choice_id != "":
				return []
			if not g.passport_seen:
				return ["passport"]
			return ["radio"]
		"revisit_echo":
			if g.choice_id != "":
				return []
			var rb: Dictionary = gs.revisit_branch()
			return ["pms"] if rb.key == "false" or rb.has("pmsForm") else []
		"pms_dispute":
			return ["pms"] if g.choice_id == "" else []
		"cash_audit":
			return ["pay"] if g.choice_id == "" else []
		"overbooking_climax":
			if g.choice_id != "":
				return []
			if not g.board_seen:
				return ["pms"]
			if not g.radio_done:
				return ["radio"]
			return ["radio"]
	return []


func _update_step_hint() -> void:
	if not is_instance_valid(step_lbl):
		return
	var gd: Dictionary = gs.guest()
	if gd.is_empty() or gs.g.resolved:
		step_lbl.visible = false
		return
	var k: String = gd.kind
	var g: Dictionary = gs.g
	if k == "checkin" or k == "vip_english":
		if g.awaiting_reply:
			step_lbl.text = _u("stepReply", "[완료] 1~3 키 전달  >  [지금] 4 마무리 한마디")
			step_lbl.visible = true
			return
		var p1 := _u("stepPassportDone", "1 여권")
		var p2 := _u("stepPick", "2 방 선택")
		var p3 := _u("stepKey", "3 키 굽기")
		var s1 := ("[완료] " + p1) if g.passport_seen else ("[지금] " + _u("stepPassport", "1 여권 확인"))
		var s2 := ("[완료] " + p2) if g.selected_room != "" else (("[지금] " + p2) if g.passport_seen else p2)
		var s3 := ("[완료] " + _u("stepGive", "3 키 전달")) if g.key_ready else (("[지금] " + p3) if g.selected_room != "" else p3)
		step_lbl.text = "%s  >  %s  >  %s" % [s1, s2, s3]
		step_lbl.visible = true
	elif k == "radio_checkin":
		if g.followup_ready:
			var q3 := _u("stepPick3", "3 방 선택")
			var q4 := _u("stepKey4", "4 키 굽기")
			var r3 := ("[완료] " + q3) if g.selected_room != "" else ("[지금] " + q3)
			var r4 := ("[완료] " + _u("stepGive4", "4 키 전달")) if g.key_ready else (("[지금] " + q4) if g.selected_room != "" else q4)
			step_lbl.text = "%s  >  %s  >  %s" % [_u("stepRadioDone", "[완료] 1~2 무전"), r3, r4]
		else:
			var r1 := ("[완료] " + _u("stepPassportDone", "1 여권")) if g.passport_seen else ("[지금] " + _u("stepPassport", "1 여권 확인"))
			var rr := _u("stepRadio", "2 하우스키핑 무전")
			var r2 := ("[지금] " + rr) if g.passport_seen else rr
			step_lbl.text = "%s  >  %s" % [r1, r2]
		step_lbl.visible = true
	else:
		step_lbl.visible = false


func _update_dock_highlight(names: Array) -> void:
	for k in dock_btns.keys():
		var on := names.has(k)
		var b: PanelContainer = dock_btns[k]
		b.add_theme_stylebox_override("panel", _pad(_sb(Color(0.93, 0.7, 0.29, 0.34) if on else Color(1, 0.96, 0.9, 0.08), 30, 5 if on else 2, GOLD if on else Color(1, 0.9, 0.7, 0.12)), 6, 12))


func on_prop(name_: String, from_dock := false) -> void:
	if mode != "play" or not at_counter or busy or modal.visible:
		return
	stage.pulse_prop(name_)
	if not from_dock:
		sfx.play("tap")
	match name_:
		"passport": open_passport()
		"pms": open_pms()
		"encoder": open_encoder()
		"pay": open_pay()
		"radio": open_radio()


func _ring_bell() -> void:
	stage.pulse_prop("bell")
	sfx.play("bell")
	_spawn_pop_text(_u("bellPop", "딩~!"), stage.prop_screen_pos("bell") + Vector2(-46.0, -96.0), Color(1.0, 0.9, 0.45))


func _unhandled_input(ev: InputEvent) -> void:
	if ev is InputEventMouseButton and ev.pressed and ev.button_index == MOUSE_BUTTON_LEFT:
		if not modal.visible and (mode == "play" or mode == "title"):
			var p: String = stage.pick_prop(ev.position)
			if p == "bell":
				_ring_bell()
				return
			if mode == "play" and p != "":
				on_prop(p)
				return
	if ev is InputEventKey and ev.pressed and not ev.echo and not modal.visible:
		if (mode == "play" or mode == "title") and (ev.keycode == KEY_B or ev.keycode == KEY_6):
			_ring_bell()
			return
	if mode != "play":
		return
	if ev is InputEventKey and ev.pressed and not ev.echo:
		var keys := {KEY_1: "passport", KEY_2: "pms", KEY_3: "encoder", KEY_4: "pay", KEY_5: "radio"}
		if keys.has(ev.keycode):
			on_prop(keys[ev.keycode], true)


func _show_hint() -> void:
	if mode != "play" or gs.guest().is_empty():
		return
	var by := str(gs.guest().get("hintBy", ""))
	var who := (_cast_name(by) + " 쪽지") if by != "" and gs.campaign.cast.has(by) else _u("hintLabel", "민지 쪽지")
	show_note(who, gs.hint_text(), 7.0)


# =================================================================== modals

func open_modal(title: String) -> VBoxContainer:
	modal_seq += 1
	_clear(modal_body)
	_clear(modal_foot)
	modal_title.text = title
	modal_dim.visible = true
	modal.visible = true
	modal_scroll.scroll_vertical = 0
	modal.pivot_offset = modal.size / 2
	modal.scale = Vector2(0.94, 0.94)
	modal.modulate.a = 0.0
	var tw := create_tween()
	tw.tween_property(modal, "scale", Vector2.ONE, 0.22).set_trans(Tween.TRANS_BACK).set_ease(Tween.EASE_OUT)
	tw.parallel().tween_property(modal, "modulate:a", 1.0, 0.15)
	return modal_body


func close_modal() -> void:
	if modal == null:
		return
	modal_seq += 1
	modal.visible = false
	modal_dim.visible = false
	enc_holding = false
	if mode == "play" and at_counter:
		_refresh_highlights()


func _card(bg: Color, radius := 30, pad := 30) -> PanelContainer:
	var p := PanelContainer.new()
	p.add_theme_stylebox_override("panel", _pad(_sb(bg, radius), pad, pad * 0.8))
	p.mouse_filter = Control.MOUSE_FILTER_IGNORE
	return p


func _kv(parent: Node, k: String, v: String, vcol := INK, vfont: Font = F_BOLD) -> void:
	var r := HBoxContainer.new()
	r.add_theme_constant_override("separation", 16)
	parent.add_child(r)
	var kl := _label(k, 30, MUTED, F_MED)
	kl.custom_minimum_size.x = 210
	r.add_child(kl)
	var vl := _label(v, 32, vcol, vfont, HORIZONTAL_ALIGNMENT_LEFT, true)
	vl.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	vl.custom_minimum_size.x = 600
	r.add_child(vl)


func _choice_btn(c: Dictionary, parent: Node, extra := "") -> void:
	var p := _tap(_pad(_sb(Color.WHITE, 30, 4, Color(0.85, 0.82, 0.76), 4), 32, 24), func() -> void: do_choice(str(c.id)), parent, str(c.say))
	var v := VBoxContainer.new()
	v.add_theme_constant_override("separation", 6)
	p.add_child(v)
	var tag := _label(_tool_label(str(c.get("tool", "talk_only"))) if extra == "" else extra, 26, SMALL_GOLD, F_BOLD)
	v.add_child(tag)
	var s := _label(str(c.say), 36, INK, F_BOLD, HORIZONTAL_ALIGNMENT_LEFT, true)
	s.custom_minimum_size.x = 820
	v.add_child(s)
	if c.has("followLine"):
		var f := _label(str(c.followLine), 30, MUTED, F_MED, HORIZONTAL_ALIGNMENT_LEFT, true)
		f.custom_minimum_size.x = 820
		v.add_child(f)


func _choices_section(body: Node, tools: Array, title := "이렇게 할래요") -> int:
	if gs.g.choice_id != "":
		return 0
	var cs: Array = gs.choices_for_tools(tools)
	if cs.is_empty():
		return 0
	body.add_child(_label(title, 32, NAVY, F_HEAVY))
	for c in cs:
		_choice_btn(c, body)
	return cs.size()


# ---------------------------------------------------------------- passport

func open_passport() -> void:
	var gd: Dictionary = gs.guest()
	if not gd.has("passport"):
		show_toast(_u("passportNone", "이 손님은 따로 받을 서류가 없어요"))
		return
	var pp: Dictionary = gd.passport
	var body := open_modal(_u("modalPassport", "여권과 예약증"))
	if pp.has("fields"):
		_passport_docs(body, gd, pp)
		return
	var book := _card(Color(0.16, 0.2, 0.36), 26, 34)
	body.add_child(book)
	var bv := VBoxContainer.new()
	bv.add_theme_constant_override("separation", 8)
	book.add_child(bv)
	var bh := HBoxContainer.new()
	bv.add_child(bh)
	var pl := _label("PASSPORT", 30, GOLD, F_LATIN)
	pl.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	bh.add_child(pl)
	bh.add_child(_icon("passport", 70, Color(0.25, 0.3, 0.5), GOLD))
	bv.add_child(_label(str(pp.guestName), 56, Color.WHITE, F_HEAVY))
	bv.add_child(_label(str(pp.nationality), 32, Color(1, 1, 1, 0.75), F_MED))
	var slip := _card(PAPER, 20, 34)
	body.add_child(slip)
	var sv := VBoxContainer.new()
	sv.add_theme_constant_override("separation", 12)
	slip.add_child(sv)
	sv.add_child(_label("예약증", 34, INK, F_HEAVY))
	_kv(sv, "예약 번호", str(pp.bookingNo), INK, F_MONO)
	_kv(sv, "객실 타입", str(pp.roomType), Color(0.75, 0.3, 0.1))
	_kv(sv, "숙박", "%d박" % int(pp.nights))
	_kv(sv, "결제", str(pp.paymentStatus))
	_kv(sv, "요청 메모", str(pp.specialNote))
	if gd.has("pmsAssignment"):
		var a: Dictionary = gd.pmsAssignment
		var warn := _card(Color(1.0, 0.92, 0.78), 20, 28)
		body.add_child(warn)
		warn.add_child(_label("모니터 자동 배정: %s호 %s (%s)" % [a.room, a.type, a.note], 30, Color(0.55, 0.3, 0.05), F_BOLD, HORIZONTAL_ALIGNMENT_LEFT, true))
	if gd.has("paymentAlert"):
		var al: Dictionary = gd.paymentAlert
		var sms := _card(Color(0.2, 0.22, 0.27), 34, 30)
		body.add_child(sms)
		var smv := VBoxContainer.new()
		sms.add_child(smv)
		smv.add_child(_label(str(al.source), 26, Color(1, 1, 1, 0.6), F_MED))
		smv.add_child(_label(str(al.text), 34, Color.WHITE, F_BOLD, HORIZONTAL_ALIGNMENT_LEFT, true))
	body.add_child(_button("확인했어요", _passport_ok, "primary", 42))


## Trade paperwork: a header card (order, quote or plan) and the lines to compare, risky ones marked.
func _passport_docs(body: Node, gd: Dictionary, pp: Dictionary) -> void:
	var head := _card(Color(0.16, 0.2, 0.36), 26, 34)
	body.add_child(head)
	var hv := VBoxContainer.new()
	hv.add_theme_constant_override("separation", 8)
	head.add_child(hv)
	var hh := HBoxContainer.new()
	hv.add_child(hh)
	var pl := _label(str(pp.get("headerLabel", "DOCUMENTS")), 30, GOLD, F_LATIN)
	pl.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	hh.add_child(pl)
	hh.add_child(_icon("note", 64, Color(0.95, 0.92, 0.84), GOLD))
	var nm := _label(str(pp.guestName), 46, Color.WHITE, F_HEAVY, HORIZONTAL_ALIGNMENT_LEFT, true)
	nm.custom_minimum_size.x = 820
	hv.add_child(nm)
	hv.add_child(_label(str(pp.get("nationality", "")), 32, Color(1, 1, 1, 0.75), F_MED))
	var slip := _card(PAPER, 20, 34)
	body.add_child(slip)
	var sv := VBoxContainer.new()
	sv.add_theme_constant_override("separation", 12)
	slip.add_child(sv)
	sv.add_child(_label(str(pp.get("docTitle", "서류")), 34, INK, F_HEAVY))
	for row in pp.fields:
		var hi: bool = row.size() > 2 and str(row[2]) == "hi"
		_kv(sv, str(row[0]), str(row[1]), Color(0.75, 0.3, 0.1) if hi else INK)
	if gd.has("pmsAssignment"):
		var a: Dictionary = gd.pmsAssignment
		var warn := _card(Color(1.0, 0.92, 0.78), 20, 28)
		body.add_child(warn)
		warn.add_child(_label("%s: %s %s (%s)" % [_u("pmsAutoBadge", "자동 배정"), a.room, a.type, a.note], 30, Color(0.55, 0.3, 0.05), F_BOLD, HORIZONTAL_ALIGNMENT_LEFT, true))
	if gd.has("paymentAlert"):
		var al: Dictionary = gd.paymentAlert
		var sms := _card(Color(0.2, 0.22, 0.27), 34, 30)
		body.add_child(sms)
		var smv := VBoxContainer.new()
		sms.add_child(smv)
		smv.add_child(_label(str(al.source), 26, Color(1, 1, 1, 0.6), F_MED))
		smv.add_child(_label(str(al.text), 34, Color.WHITE, F_BOLD, HORIZONTAL_ALIGNMENT_LEFT, true))
	body.add_child(_button(_u("passportOk", "확인했어요"), _passport_ok, "primary", 42))


func _passport_ok() -> void:
	var first: bool = not gs.g.passport_seen
	gs.g.passport_seen = true
	close_modal()
	var gd: Dictionary = gs.guest()
	if first and gd.has("minjiAside"):
		show_note(_side_name(), str(gd.minjiAside), 7.0)
	_refresh_highlights()


# ---------------------------------------------------------------- PMS

func open_pms(tab := "") -> void:
	var gd: Dictionary = gs.guest()
	var kind: String = gd.kind
	var tabs := [["rooms", _u("pmsBoardRoomsTab", "개별 객실 보기") if kind == "overbooking_climax" else _u("pmsRoomsTab", "객실 현황")]]
	if kind == "pms_dispute":
		tabs.push_front(["records", str(gd.get("inspectionReport", {}).get("recordsTab", "점검 기록"))])
	if kind == "revisit_echo":
		var rb: Dictionary = gs.revisit_branch()
		if rb.has("pmsForm"):
			tabs.push_front(["form", str(rb.pmsForm.get("tab", "서류 점검"))])
		elif rb.key == "false":
			tabs.push_front(["refund", "현금 반환 전표" if gs.flags.get("thuy_cash_unlogged", false) else "환불 요청"])
	if kind == "overbooking_climax":
		tabs.push_front(["board", str(gd.get("statusBoard", {}).get("title", "오늘 밤 요약"))])
	if tab == "":
		tab = tabs[0][0]
	var body := open_modal(_u("modalPms", "객실 모니터"))
	if tabs.size() > 1:
		var tr := HBoxContainer.new()
		tr.add_theme_constant_override("separation", 12)
		body.add_child(tr)
		for tb in tabs:
			var code: String = tb[0]
			var on: bool = code == tab
			var b := _tap(_pad(_sb(NAVY if on else Color(0.9, 0.88, 0.83), 999), 30, 14), func() -> void: open_pms(code), tr, str(tb[1]))
			b.add_child(_label(tb[1], 32, Color.WHITE if on else INK, F_BOLD))
	match tab:
		"rooms": _pms_rooms(body, gd)
		"records": _pms_records(body, gd)
		"refund": _pms_refund(body, gd)
		"form": _pms_form(body, gs.revisit_branch().pmsForm)
		"board": _pms_board(body, gd)


func _pms_rooms(body: Node, gd: Dictionary) -> void:
	var need: bool = gs.needs_key()
	var want := ""
	if gd.has("passport"):
		want = str(gd.passport.roomType)
	if need and want != "":
		var w := _card(Color(1.0, 0.93, 0.8), 20, 24)
		body.add_child(w)
		w.add_child(_label(_u("pmsNeedLine", "예약증: %s, 청소 끝난 빈방(VC)만 줄 수 있어요") % want, 30, Color(0.5, 0.3, 0.05), F_BOLD, HORIZONTAL_ALIGNMENT_LEFT, true))
	var grid := GridContainer.new()
	grid.columns = 2
	grid.add_theme_constant_override("h_separation", 18)
	grid.add_theme_constant_override("v_separation", 18)
	body.add_child(grid)
	pms_tiles = {}
	var auto_room := str(gd.get("pmsAssignment", {}).get("room", ""))
	var badges: Dictionary = gs.campaign.get("statusBadges", {})
	var suffix := _u("roomSuffix", "호")
	for r in gs.rooms:
		var num: String = r.number
		var st: String = r.status
		var col: Color = STATUS_COLORS.get(st, MUTED)
		var tile := _tap(_tile_style(col, false), func() -> void: _pms_pick(num), grid, "%s%s %s %s" % [num, suffix, str(r.type), str(r.statusKo)])
		tile.custom_minimum_size = Vector2(445, 214)
		var v := VBoxContainer.new()
		v.add_theme_constant_override("separation", 4)
		tile.add_child(v)
		var hr := HBoxContainer.new()
		v.add_child(hr)
		var nl := _label(num, 54 if num.length() <= 5 else 42, INK, F_MONO)
		nl.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		hr.add_child(nl)
		var badge := PanelContainer.new()
		badge.add_theme_stylebox_override("panel", _pad(_sb(col, 999), 18, 4))
		badge.size_flags_vertical = Control.SIZE_SHRINK_CENTER
		badge.mouse_filter = Control.MOUSE_FILTER_IGNORE
		badge.add_child(_label(str(badges.get(st, st)), 32 if not badges.has(st) else 28, Color.WHITE, F_LATIN if not badges.has(st) else F_HEAVY, HORIZONTAL_ALIGNMENT_CENTER))
		hr.add_child(badge)
		var tl := _label(str(r.type), 30 if str(r.type).length() <= 12 else 27, INK, F_BOLD, HORIZONTAL_ALIGNMENT_LEFT, true)
		tl.custom_minimum_size.x = 380
		v.add_child(tl)
		v.add_child(_label(str(r.statusKo), 27, col.darkened(0.25), F_BOLD))
		var note_l := _label(str(r.note), 25, MUTED, F_REG, HORIZONTAL_ALIGNMENT_LEFT, true)
		note_l.custom_minimum_size.x = 380
		v.add_child(note_l)
		if num == auto_room:
			var ab := PanelContainer.new()
			ab.add_theme_stylebox_override("panel", _pad(_sb(GOLD, 999), 16, 2))
			ab.add_child(_label(_u("pmsAutoBadge", "자동 배정"), 24, INK, F_HEAVY))
			ab.size_flags_horizontal = Control.SIZE_SHRINK_BEGIN
			ab.mouse_filter = Control.MOUSE_FILTER_IGNORE
			v.add_child(ab)
		pms_tiles[num] = {"tile": tile, "col": col}
	var legend := _label(_u("pmsLegend", "VC 빈방 청소 끝   VD 청소 전   OC 투숙 청소 끝   OD 투숙 청소 전   OOO 판매 중지"), 24, MUTED, F_MED, HORIZONTAL_ALIGNMENT_LEFT, true)
	legend.custom_minimum_size.x = 900
	body.add_child(legend)
	if need:
		pms_confirm = _button(_u("pmsFirst", "방을 먼저 골라요"), _pms_confirm, "disabled", 40)
		modal_foot.add_child(pms_confirm)
		if gs.g.selected_room != "":
			_pms_pick(gs.g.selected_room)
	elif gd.kind != "overbooking_climax" or gs.g.choice_id != "":
		body.add_child(_label(_u("pmsViewOnly", "지금은 방을 내줄 차례가 아니에요. 현황만 볼 수 있어요."), 28, MUTED, F_MED, HORIZONTAL_ALIGNMENT_LEFT, true))
	if gd.kind == "overbooking_climax":
		_choices_section(body, ["pms"], _u("boardChoiceTitle", "남는 방으로 밀어 넣을까요"))


func _tile_style(col: Color, selected: bool) -> StyleBoxFlat:
	var s := _pad(_sb(Color.WHITE if not selected else Color(1.0, 0.97, 0.86), 26, 8 if selected else 3, GOLD if selected else col.lerp(Color.WHITE, 0.45)), 24, 12)
	return s


func _pms_pick(num: String) -> void:
	if not gs.needs_key():
		return
	pms_selected = num
	for k in pms_tiles.keys():
		var e: Dictionary = pms_tiles[k]
		e.tile.add_theme_stylebox_override("panel", _tile_style(e.col, k == num))
	if pms_confirm and is_instance_valid(pms_confirm):
		var parent := pms_confirm.get_parent()
		var idx := pms_confirm.get_index()
		pms_confirm.queue_free()
		pms_confirm = _button(_u("pmsPickButton", "%s호로 키 굽기") % num, _pms_confirm, "primary", 40)
		parent.add_child(pms_confirm)
		parent.move_child(pms_confirm, idx)


func _pms_confirm() -> void:
	if pms_selected == "":
		return
	gs.select_room(pms_selected)
	close_modal()
	show_toast(_u("pmsPickToast", "%s호 선택. 이제 아래 키 굽기를 눌러요") % pms_selected)
	_refresh_highlights()


func _pms_records(body: Node, gd: Dictionary) -> void:
	gs.g.records_seen = true
	var rep: Dictionary = gd.inspectionReport
	var c1 := _card(Color(0.13, 0.16, 0.24), 24, 30)
	body.add_child(c1)
	var v1 := VBoxContainer.new()
	v1.add_theme_constant_override("separation", 8)
	c1.add_child(v1)
	v1.add_child(_label(str(rep.get("logTitle", "%s호 연기 감지기 기록" % rep.room)), 32, GOLD, F_HEAVY, HORIZONTAL_ALIGNMENT_LEFT, true))
	for ln in rep.detectorLog:
		var dl := _label(str(ln), 32, Color(1.0, 0.6, 0.55), F_BOLD, HORIZONTAL_ALIGNMENT_LEFT, true)
		dl.custom_minimum_size.x = 860
		v1.add_child(dl)
	var c2 := _card(Color(0.93, 0.96, 0.9), 24, 30)
	body.add_child(c2)
	var v2 := VBoxContainer.new()
	c2.add_child(v2)
	v2.add_child(_label(str(rep.get("memoTitle", "하우스키핑 메모")), 30, Color(0.2, 0.4, 0.2), F_HEAVY))
	var m := _label(str(rep.housekeepingMemo), 30, INK, F_MED, HORIZONTAL_ALIGNMENT_LEFT, true)
	m.custom_minimum_size.x = 860
	v2.add_child(m)
	v2.add_child(_label("사진 %d장 첨부" % int(rep.photos), 28, MUTED, F_BOLD))
	var c3 := _card(PAPER, 24, 30)
	body.add_child(c3)
	var v3 := VBoxContainer.new()
	c3.add_child(v3)
	v3.add_child(_label(str(rep.get("termsTitle", "체크인 서명 약관")), 30, NAVY, F_HEAVY))
	var s := _label(str(rep.signedTerms), 30, INK, F_MED, HORIZONTAL_ALIGNMENT_LEFT, true)
	s.custom_minimum_size.x = 860
	v3.add_child(s)
	_choices_section(body, ["pms"], _u("recordsChoiceTitle", "모니터를 손님 쪽으로 돌릴까요"))


func _pms_refund(body: Node, gd: Dictionary) -> void:
	var c := _card(PAPER, 24, 30)
	body.add_child(c)
	var v := VBoxContainer.new()
	v.add_theme_constant_override("separation", 10)
	c.add_child(v)
	var cash: bool = gs.flags.get("thuy_cash_unlogged", false)
	v.add_child(_label("현금 반환 전표" if cash else "환불 요청서", 36, INK, F_HEAVY))
	_kv(v, "손님", str(gd.name))
	_kv(v, "건", "어제 06:42 현장 결제 180,000원 이중 승인")
	if cash:
		_kv(v, "어제 한 일", "금고 현금 180,000원으로 손님께 돌려 드림, 전표 없음", RED)
		_kv(v, "처리", "카드 승인은 그대로 두고 현금 반환 전표와 지배인 결재, 손님 확인서로 마무리")
	else:
		_kv(v, "처리", "당일 취소 기한 지남, 지배인 결재 뒤 카드 환불")
	_choices_section(body, ["pms"], "전표를 쓸까요" if cash else "요청서를 올릴까요")


## A paper form on the monitor (the trade C/O draft): rows to compare, risky ones in red.
func _pms_form(body: Node, form: Dictionary) -> void:
	var c := _card(PAPER, 24, 30)
	body.add_child(c)
	var v := VBoxContainer.new()
	v.add_theme_constant_override("separation", 10)
	c.add_child(v)
	v.add_child(_label(str(form.get("title", "")), 36, INK, F_HEAVY, HORIZONTAL_ALIGNMENT_LEFT, true))
	for row in form.get("rows", []):
		var hi: bool = row.size() > 2 and str(row[2]) == "hi"
		_kv(v, str(row[0]), str(row[1]), RED if hi else INK)
	_choices_section(body, ["pms"], str(form.get("choiceTitle", "서류를 고칠까요")))


func _pms_board(body: Node, gd: Dictionary) -> void:
	gs.g.board_seen = true
	var sb: Dictionary = gd.statusBoard
	var c := _card(Color(0.1, 0.13, 0.2), 26, 34)
	body.add_child(c)
	var v := VBoxContainer.new()
	v.add_theme_constant_override("separation", 12)
	c.add_child(v)
	v.add_child(_label(str(sb.get("title", "오늘 밤 요약")), 34, GOLD, F_HEAVY))
	var row := HBoxContainer.new()
	row.add_theme_constant_override("separation", 14)
	v.add_child(row)
	var lb: Dictionary = sb.get("labels", {})
	var unit := str(sb.get("unit", "실"))
	var big: bool = int(sb.totalRooms) >= 10000
	for item in [[lb.get("total", "전체"), sb.totalRooms, Color.WHITE], [lb.get("inHouse", "투숙"), sb.inHouse, Color(0.6, 0.75, 1.0)], [lb.get("outOfOrder", "고장"), sb.outOfOrder, Color(1.0, 0.5, 0.5)], [lb.get("available", "가용"), sb.available, Color(0.5, 1.0, 0.7)], [lb.get("arrivals", "도착 확정"), sb.arrivalsConfirmed, Color(1.0, 0.85, 0.5)]]:
		var cell := VBoxContainer.new()
		cell.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		row.add_child(cell)
		cell.add_child(_label(_num(int(item[1])), 38 if big else 52, item[2], F_MONO, HORIZONTAL_ALIGNMENT_CENTER))
		cell.add_child(_label(str(item[0]), 26, Color(1, 1, 1, 0.7), F_MED, HORIZONTAL_ALIGNMENT_CENTER))
	# the same numbers as the cells, so the board can never show a sum that does not add up
	var f := _label("%s - %s - %s = %s%s, 확정 %s%s" % [_num(int(sb.totalRooms)), _num(int(sb.inHouse)), _num(int(sb.outOfOrder)), _num(int(sb.available)), unit, _num(int(sb.arrivalsConfirmed)), unit], 30 if big else 34, Color.WHITE, F_MONO, HORIZONTAL_ALIGNMENT_CENTER, true)
	f.custom_minimum_size.x = 860
	v.add_child(f)
	var short := _card(RED, 999, 22)
	short.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
	v.add_child(short)
	short.add_child(_label("%s%s 부족" % [_num(int(sb.shortage)), unit], 44, Color.WHITE, F_HEAVY, HORIZONTAL_ALIGNMENT_CENTER))
	var o := _label(str(sb.otherShortGuest), 30, Color(1, 1, 1, 0.85), F_MED, HORIZONTAL_ALIGNMENT_CENTER, true)
	o.custom_minimum_size.x = 860
	v.add_child(o)
	var ph: Dictionary = gd.partnerHotel
	var pc := _card(Color(0.95, 0.92, 0.84), 24, 28)
	body.add_child(pc)
	var pv := VBoxContainer.new()
	pc.add_child(pv)
	var pl := _label("%s: %s" % [str(ph.get("title", "이관 가능한 곳")), ph.label], 30, INK, F_BOLD, HORIZONTAL_ALIGNMENT_LEFT, true)
	pl.custom_minimum_size.x = 860
	pv.add_child(pl)
	var cl := _label(str(ph.get("costLine", "방값 회사 부담, 택시비 %s" % GameState.won(int(ph.get("taxiFare", 0))))), 28, MUTED, F_MED, HORIZONTAL_ALIGNMENT_LEFT, true)
	cl.custom_minimum_size.x = 860
	pv.add_child(cl)
	if not gs.g.radio_done:
		body.add_child(_label(_u("boardRadioHint", "보내기 전에 무전기로 박 지배인 승인부터 받아요."), 30, RED, F_BOLD, HORIZONTAL_ALIGNMENT_LEFT, true))
	_choices_section(body, ["pms"], _u("boardChoiceTitle", "남는 방으로 밀어 넣을까요"))


## 12000 -> "12,000"
static func _num(n: int) -> String:
	var w := GameState.won(n)
	return w.substr(0, w.length() - 1)


# ---------------------------------------------------------------- encoder

func open_encoder() -> void:
	if not gs.needs_key():
		show_toast(_u("encNotNow", "지금은 키를 구울 손님이 아니에요"))
		return
	if gs.g.selected_room == "":
		show_toast(_u("encPickFirst", "먼저 객실 모니터에서 방을 골라요"))
		return
	var r: Dictionary = gs.room(gs.g.selected_room)
	var body := open_modal(_u("modalEncoder", "키 굽기"))
	var trade := job == "trade"
	var sub := _label("%s%s  %s" % [r.number, _u("roomSuffix", "호"), r.type], 36, NAVY, F_BOLD, HORIZONTAL_ALIGNMENT_LEFT, true)
	body.add_child(sub)
	var center := CenterContainer.new()
	center.custom_minimum_size = Vector2(0, 430)
	body.add_child(center)
	enc_card = PanelContainer.new()
	var gold: bool = gs.has_upgrade("fast_encoder")
	var card_bg := Color(0.16, 0.2, 0.32) if not gold else Color(0.55, 0.4, 0.14)
	if trade:
		card_bg = Color(0.97, 0.95, 0.9)
	enc_card.add_theme_stylebox_override("panel", _pad(_sb(card_bg, 34 if not trade else 14, 0 if not trade else 3, Color(0.8, 0.76, 0.68), 12), 44, 40))
	enc_card.custom_minimum_size = Vector2(560, 360)
	enc_card.mouse_filter = Control.MOUSE_FILTER_STOP
	enc_card.gui_input.connect(_on_card_input)
	center.add_child(enc_card)
	var cv := VBoxContainer.new()
	cv.add_theme_constant_override("separation", 10)
	enc_card.add_child(cv)
	var chh := HBoxContainer.new()
	cv.add_child(chh)
	var kl := _label(_u("encCardLabel", "ROOM KEY"), 30, GOLD if not trade else Color(0.72, 0.12, 0.12), F_LATIN)
	kl.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	chh.add_child(kl)
	enc_led = _icon("led", 46, Color(0.9, 0.55, 0.2))
	enc_led.visible = not trade
	chh.add_child(enc_led)
	enc_card_lbl = _label(str(r.number), 120 if str(r.number).length() <= 5 else 84, Color(1, 1, 1, 0.35) if not trade else Color(0.72, 0.12, 0.12, 0.25), F_MONO, HORIZONTAL_ALIGNMENT_CENTER)
	cv.add_child(enc_card_lbl)
	var track := Control.new()
	track.custom_minimum_size = Vector2(470, 22)
	track.mouse_filter = Control.MOUSE_FILTER_IGNORE
	cv.add_child(track)
	var tb := ColorRect.new()
	tb.color = Color(1, 1, 1, 0.18)
	tb.size = Vector2(470, 22)
	track.add_child(tb)
	enc_bar = ColorRect.new()
	enc_bar.color = Color(0.4, 1.0, 0.55)
	enc_bar.size = Vector2(0, 22)
	track.add_child(enc_bar)
	enc_bar_w = 470.0
	enc_hold_lbl = _label(_u("encHoldHint", "아래 버튼을 꾹 누르고 있어요 (%.1f초)") % gs.encode_time(), 30, MUTED, F_MED, HORIZONTAL_ALIGNMENT_CENTER)
	body.add_child(enc_hold_lbl)
	var hold := PanelContainer.new()
	hold.add_theme_stylebox_override("panel", _pad(_sb(NAVY, 999, 0, Color(0, 0, 0, 0), 8), 40, 34))
	hold.mouse_filter = Control.MOUSE_FILTER_STOP
	hold.focus_mode = Control.FOCUS_ALL
	hold.set_meta("by_mouse", false)
	_name_control(hold, _u("encHoldButton", "꾹 눌러 키 굽기"))
	hold.gui_input.connect(func(ev: InputEvent) -> void:
		if ev is InputEventMouseButton and ev.button_index == MOUSE_BUTTON_LEFT:
			hold.set_meta("by_mouse", true)
			if ev.pressed:
				_encode_start()
			else:
				_encode_release()
		elif ev is InputEventKey and ev.is_action("ui_accept"):
			# Enter/Space: hold the key down to bake, let go to stop (same rules as the mouse)
			hold.accept_event()
			hold.set_meta("by_mouse", false)
			if ev.pressed and not ev.echo:
				_encode_start()
			elif not ev.pressed:
				_encode_release()
	)
	hold.focus_entered.connect(hold.queue_redraw)
	hold.focus_exited.connect(func() -> void:
		hold.set_meta("by_mouse", false)
		_encode_release()
		hold.queue_redraw())
	hold.draw.connect(func() -> void:
		if hold.has_focus() and not bool(hold.get_meta("by_mouse", false)):
			hold.draw_style_box(_focus_ring(), Rect2(Vector2(-7, -7), hold.size + Vector2(14, 14)))
	)
	hold.add_child(_label(_u("encHoldButton", "꾹 눌러 키 굽기"), 46, Color.WHITE, F_HEAVY, HORIZONTAL_ALIGNMENT_CENTER))
	body.add_child(hold)
	enc_hold_btn = hold
	enc_give = _button(str(gs.guest().get("giveLabel", _u("encGive", "손님께 건네기"))), _give_key, "primary", 46)
	enc_give.visible = false
	body.add_child(enc_give)
	if gs.g.key_ready:
		_encode_show_done(false)


func _encode_start() -> void:
	if gs.g.key_ready:
		return
	enc_holding = true
	enc_progress = 0.0
	stage.set_encoder_state("busy")
	sfx.play("encode_hum")


func _encode_release() -> void:
	if not enc_holding:
		return
	enc_holding = false
	if not gs.g.key_ready:
		enc_progress = 0.0
		enc_bar.size.x = 0
		stage.set_encoder_state("idle")
		enc_hold_lbl.text = _u("encRetry", "끝까지 눌러야 구워져요. 다시 꾹!")


func _encode_complete() -> void:
	enc_holding = false
	enc_progress = 1.0
	gs.encode_key()
	_encode_show_done(true)


func _encode_show_done(with_sound: bool) -> void:
	if with_sound:
		sfx.play("encode_ok")
	stage.set_encoder_state("done")
	if is_instance_valid(enc_bar):
		enc_bar.size.x = enc_bar_w
		enc_led.color = Color(0.3, 1.0, 0.45)
		enc_led.queue_redraw()
		enc_card_lbl.add_theme_color_override("font_color", Color.WHITE if job != "trade" else Color(0.78, 0.1, 0.1))
		if job == "trade":
			enc_card_lbl.rotation = deg_to_rad(-6)
		enc_hold_lbl.text = _u("encDone", "구워졌어요! 카드를 위로 밀거나 버튼을 눌러 건네요")
		enc_hold_lbl.add_theme_color_override("font_color", GREEN.darkened(0.2))
		enc_give.visible = true
		if is_instance_valid(enc_hold_btn):
			enc_hold_btn.visible = false
		enc_card.pivot_offset = enc_card.size / 2
		var tw := create_tween()
		tw.tween_property(enc_card, "scale", Vector2(1.06, 1.06), 0.1)
		tw.tween_property(enc_card, "scale", Vector2.ONE, 0.4).set_trans(Tween.TRANS_ELASTIC).set_ease(Tween.EASE_OUT)


func _on_card_input(ev: InputEvent) -> void:
	if not gs.g.key_ready:
		return
	if ev is InputEventMouseButton and ev.button_index == MOUSE_BUTTON_LEFT:
		if ev.pressed:
			enc_swipe_from = ev.global_position
		elif ev.global_position.y - enc_swipe_from.y < -110:
			_give_key()
		else:
			# not far enough: the card slides back into the slot
			var rest: float = (enc_card.get_parent().size.y - enc_card.size.y) / 2
			var tw := create_tween()
			tw.tween_property(enc_card, "position:y", rest, 0.2).set_trans(Tween.TRANS_BACK).set_ease(Tween.EASE_OUT)
	elif ev is InputEventMouseMotion and (ev.button_mask & MOUSE_BUTTON_MASK_LEFT):
		enc_card.position.y = clampf(ev.global_position.y - enc_swipe_from.y, -160, 0) + (enc_card.get_parent().size.y - enc_card.size.y) / 2


func _give_key() -> void:
	if not gs.g.key_ready or busy:
		return
	var my := token
	busy = true
	close_modal()
	sfx.play("whoosh")
	stage.set_encoder_state("idle")
	var res: Dictionary = gs.give_key()
	var fb: Dictionary = res.feedback
	if not res.ok:
		await _wait(0.5)
		if my != token:
			return
		penalty_fx()
		float_deltas(res.deltas)
		await guest_say(fb.guestLine, str(fb.get("guestFace", "angry")))
		show_note(_side_name(), str(fb.minjiLine), 8.0)
		show_toast(_u("wrongToast", "별 하나짜리 후기가 쌓였어요. 맞는 방으로 다시 드려요"), 3.2)
		await _wait(1.2)
		if my != token:
			return
		busy = false
		_refresh_highlights()
		return
	sfx.play("good")
	stage.set_room_tiles(gs.rooms)
	float_deltas(res.deltas)
	await guest_say(fb.guestLine, str(fb.get("guestFace", "happy")))
	if fb.has("minjiLine"):
		show_note(_side_name(), str(fb.minjiLine))
	if res.get("recovered", false):
		show_toast(_u("recoveredToast", "수습은 했지만 아까 후기는 남아요"), 2.6)
	if my != token:
		return
	if gs.g.awaiting_reply:
		await _wait(1.0)
		busy = false
		open_reply()
		return
	busy = false
	_on_resolved()


func open_reply() -> void:
	var gd: Dictionary = gs.guest()
	var body := open_modal("마무리 한마디")
	body.add_child(_label(_u("replyPrompt", "키를 건넨 뒤 %s 님께 뭐라고 할까요?") % str(gd.name).split(" ")[0], 32, MUTED, F_MED, HORIZONTAL_ALIGNMENT_LEFT, true))
	for c in gd.replyChoices:
		var cid: String = c.id
		var p := _tap(_pad(_sb(Color.WHITE, 30, 4, Color(0.85, 0.82, 0.76)), 32, 24), func() -> void: _do_reply(cid), body, str(c.say))
		var v := VBoxContainer.new()
		p.add_child(v)
		var s := _label(str(c.say), 36, INK, F_BOLD, HORIZONTAL_ALIGNMENT_LEFT, true)
		s.custom_minimum_size.x = 820
		v.add_child(s)
		if str(c.sayKo) != str(c.say):
			v.add_child(_label(str(c.sayKo), 28, MUTED, F_MED, HORIZONTAL_ALIGNMENT_LEFT, true))


func _do_reply(id: String) -> void:
	var my := token
	close_modal()
	busy = true
	var r: Dictionary = gs.reply(id)
	if not r.ok:
		busy = false
		return
	await player_say(str(r.choice.say))
	float_deltas(r.deltas)
	var face := "happy" if int(r.choice.effect.get("satisfaction", 0)) > 0 else ("neutral" if int(r.choice.effect.get("satisfaction", 0)) == 0 else "shocked")
	await guest_say(r.choice.guestLine, face)
	if my != token:
		return
	busy = false
	_on_resolved()


# ---------------------------------------------------------------- pay: terminal and cash box

func open_pay() -> void:
	var gd: Dictionary = gs.guest()
	var body := open_modal(_u("modalPay", "단말기와 금고"))
	var cl: Dictionary = gs.day().cashLedger
	if gd.kind != "cash_audit" and gd.has("quoteSheet"):
		_pay_quote(body, gd)
		return
	if gd.kind != "cash_audit" and job == "trade":
		body.add_child(_label(_u("payNone", "이 손님 일에는 단말기도 금고도 필요 없어요."), 30, MUTED, F_MED, HORIZONTAL_ALIGNMENT_LEFT, true))
		return
	if gd.kind == "cash_audit":
		var av: Dictionary = gd.auditView
		var c := _card(PAPER, 24, 30)
		body.add_child(c)
		var v := VBoxContainer.new()
		v.add_theme_constant_override("separation", 8)
		c.add_child(v)
		v.add_child(_label(str(av.get("title", "오후조 현금 내역")), 32, INK, F_HEAVY))
		for e in cl.entries:
			var r := HBoxContainer.new()
			v.add_child(r)
			r.add_child(_label(str(e.time), 28, MUTED, F_MONO))
			var il := _label("  " + str(e.item), 28, INK, F_MED)
			il.size_flags_horizontal = Control.SIZE_EXPAND_FILL
			r.add_child(il)
			r.add_child(_label(GameState.won(int(e.amount)), 28, INK if int(e.amount) >= 0 else RED, F_MONO))
		var cmp := HBoxContainer.new()
		cmp.add_theme_constant_override("separation", 16)
		body.add_child(cmp)
		for item in [[av.ledgerLabel, int(av.ledgerAmount), NAVY], [av.countLabel, int(av.countAmount), Color(0.35, 0.38, 0.42)]]:
			var cc := _card(item[2], 26, 26)
			cc.size_flags_horizontal = Control.SIZE_EXPAND_FILL
			cmp.add_child(cc)
			var cv := VBoxContainer.new()
			cc.add_child(cv)
			cv.add_child(_label(item[0], 28, Color(1, 1, 1, 0.8), F_BOLD, HORIZONTAL_ALIGNMENT_CENTER))
			cv.add_child(_label(GameState.won(item[1]), 46 if int(item[1]) < 1000000 else 40, Color.WHITE, F_MONO, HORIZONTAL_ALIGNMENT_CENTER))
		var gap := _card(RED, 999, 20)
		gap.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
		body.add_child(gap)
		gap.add_child(_label("%s %s" % [GameState.won(int(av.gapAmount)), av.gapLabel], 40, Color.WHITE, F_HEAVY, HORIZONTAL_ALIGNMENT_CENTER))
		_choices_section(body, ["cash_box"], _u("auditChoiceTitle", "사인하기 전에"))
		return
	# terminal
	var pc := _card(Color(0.13, 0.15, 0.2), 26, 30)
	body.add_child(pc)
	var pv := VBoxContainer.new()
	pv.add_theme_constant_override("separation", 8)
	pc.add_child(pv)
	var ph := HBoxContainer.new()
	ph.add_theme_constant_override("separation", 16)
	pv.add_child(ph)
	ph.add_child(_icon("pay", 80, Color(0.9, 0.9, 0.95), GOLD))
	var pt := _label("카드 단말기", 36, Color.WHITE, F_HEAVY)
	pt.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	ph.add_child(pt)
	if gd.has("paymentAlert"):
		pv.add_child(_label("오늘 승인 내역", 28, Color(1, 1, 1, 0.6), F_MED))
		pv.add_child(_label("06:42  180,000원  일시불  현장 결제", 32, Color(0.5, 0.95, 0.95), F_MONO))
		pv.add_child(_label("예약 앱 선결제 180,000원 별도", 28, Color(1, 1, 1, 0.7), F_MED))
	else:
		pv.add_child(_label("지금 이 손님에게 걸린 결제는 없어요", 30, Color(1, 1, 1, 0.75), F_MED))
	var cc2 := _card(Color(0.86, 0.87, 0.89), 26, 30)
	body.add_child(cc2)
	var cv2 := VBoxContainer.new()
	cc2.add_child(cv2)
	cv2.add_child(_label("현금 금고", 34, INK, F_HEAVY))
	cv2.add_child(_label("오늘 시작 시재 %s" % GameState.won(int(cl.openingFloat)), 30, INK, F_MED))
	var diff: int = gs.cash_diff_today()
	cv2.add_child(_label("장부와 차이 %s" % GameState.won(diff), 30, RED if diff != 0 else GREEN.darkened(0.2), F_BOLD))
	var n := _choices_section(body, ["pos_cancel", "cash_box"], _u("payChoiceTitle", "어떤 걸로 돌려 드릴까요"))
	if n == 0 and gs.g.choice_id == "":
		body.add_child(_label(_u("payNone", "이 손님 일에는 단말기도 금고도 필요 없어요."), 30, MUTED, F_MED, HORIZONTAL_ALIGNMENT_LEFT, true))


## Trade quote screen: the draft that would go out, the notice it should be checked against, then the choices.
func _pay_quote(body: Node, gd: Dictionary) -> void:
	var q: Dictionary = gd.quoteSheet
	var c := _card(PAPER, 24, 30)
	body.add_child(c)
	var v := VBoxContainer.new()
	v.add_theme_constant_override("separation", 10)
	c.add_child(v)
	v.add_child(_label(str(q.get("title", "견적서")), 34, INK, F_HEAVY))
	for row in q.get("rows", []):
		_kv(v, str(row[0]), str(row[1]))
	if gd.has("paymentAlert"):
		var al: Dictionary = gd.paymentAlert
		var sms := _card(Color(0.2, 0.22, 0.27), 30, 28)
		body.add_child(sms)
		var smv := VBoxContainer.new()
		sms.add_child(smv)
		smv.add_child(_label(str(al.source), 26, Color(1, 1, 1, 0.6), F_MED))
		smv.add_child(_label(str(al.text), 32, Color(1.0, 0.86, 0.5), F_BOLD, HORIZONTAL_ALIGNMENT_LEFT, true))
	var n := _choices_section(body, ["pos_cancel", "cash_box"], _u("payChoiceTitle", "어떤 걸로 돌려 드릴까요"))
	if n == 0 and gs.g.choice_id == "":
		body.add_child(_label(_u("payNone", "이 손님 일에는 단말기도 금고도 필요 없어요."), 30, MUTED, F_MED, HORIZONTAL_ALIGNMENT_LEFT, true))


# ---------------------------------------------------------------- radio and phone

func open_radio() -> void:
	var gd: Dictionary = gs.guest()
	if not gd.has("radioDialog"):
		var body0 := open_modal(_u("modalRadio", "무전기"))
		body0.add_child(_label(_u("radioIdle", "치지직... 지금은 조용해요. 급할 때 누르면 하우스키핑이나 지배인님이 받아요."), 32, INK, F_MED, HORIZONTAL_ALIGNMENT_LEFT, true))
		sfx.play("radio")
		return
	var is_phone: bool = gd.kind == "overbooking_climax"
	var body := open_modal(_u("modalPhone", "내선 전화와 무전") if is_phone else _u("modalRadio", "무전기"))
	var log_box := VBoxContainer.new()
	log_box.add_theme_constant_override("separation", 12)
	body.add_child(log_box)
	var choice_box := VBoxContainer.new()
	choice_box.add_theme_constant_override("separation", 16)
	body.add_child(choice_box)
	var already: bool = gs.g.radio_done
	stage.set_radio_blink(false)
	_radio_dialog(gd, log_box, choice_box, already)


func _radio_line(log_box: Node, ln: Dictionary) -> void:
	var me: bool = ln.speaker == "player"
	var row := HBoxContainer.new()
	row.alignment = BoxContainer.ALIGNMENT_END if me else BoxContainer.ALIGNMENT_BEGIN
	log_box.add_child(row)
	var c := _card(NAVY if me else Color(0.2, 0.42, 0.32), 26, 26)
	row.add_child(c)
	var v := VBoxContainer.new()
	c.add_child(v)
	v.add_child(_label(_speaker_name(str(ln.speaker)), 26, GOLD if me else Color(0.75, 1.0, 0.85), F_HEAVY))
	var l := _label(str(ln.line), 32, Color.WHITE, F_MED, HORIZONTAL_ALIGNMENT_LEFT, true)
	l.custom_minimum_size.x = 700
	v.add_child(l)


func _radio_dialog(gd: Dictionary, log_box: Node, choice_box: Node, already: bool) -> void:
	var my := token
	var my_seq := modal_seq
	for ln in gd.radioDialog:
		if not already:
			sfx.play("radio")
			await _wait(0.75)
			# a closed or replaced window frees these boxes; stop instead of writing into them
			if my != token or my_seq != modal_seq or not is_instance_valid(log_box) or not is_instance_valid(choice_box):
				return
		_radio_line(log_box, ln)
	gs.g.radio_done = true
	var tools := ["radio", "phone"]
	if gs.g.choice_id == "":
		_choices_section(choice_box, tools, _u("radioChoiceTitle", "손님께 이렇게 말할래요"))
		if gd.kind == "overbooking_climax":
			choice_box.add_child(_label(_u("boardOtherHint", "다른 선택은 말로 대응이나 객실 모니터에 있어요."), 26, MUTED, F_MED))


# ---------------------------------------------------------------- talk

func open_talk() -> void:
	if mode != "play" or busy or not at_counter:
		return
	if gs.g.awaiting_reply:
		open_reply()
		return
	var body := open_modal("말로 대응")
	var gd: Dictionary = gs.guest()
	body.add_child(_label("%s 님께 바로 말로 답해요" % gd.name, 30, MUTED, F_MED))
	var n := _choices_section(body, ["talk_only"], "어떻게 말할까요")
	if gd.kind == "protect_rookie":
		body.add_child(_label(str(gd.get("rookieAside", "지훈이 옆에서 굳어 있어요.")), 28, RED, F_BOLD))
	if n == 0:
		body.add_child(_label(_u("talkNone", "지금은 말보다 도구가 먼저예요."), 30, MUTED, F_MED))


# =================================================================== choice results

func do_choice(id: String) -> void:
	if busy:
		return
	var my := token
	var res: Dictionary = gs.choose(id)
	if not res.ok:
		if res.get("error", "") == "need_radio":
			show_toast(_u("needRadioToast", "먼저 무전기로 박 지배인 승인부터 받아요"))
		return
	close_modal()
	busy = true
	var c: Dictionary = res.choice
	var tool: String = c.get("tool", "talk_only")
	match tool:
		"pos_cancel":
			sfx.play("receipt")
			stage.show_receipt_paper(true)
		"cash_box":
			sfx.play("cash")
			stage.show_cash(true)
		"radio", "phone":
			sfx.play("radio")
	if is_instance_valid(stage.jihoon) and gs.guest().kind == "protect_rookie":
		cur_char.turn_to(0.0)
	var line := str(c.say)
	if c.has("followLine"):
		line += "\n" + str(c.followLine)
	await player_say(line)
	if my != token:
		return
	var d: Dictionary = res.deltas
	var hurt := int(d.get("trust", 0)) <= -10 or int(d.get("satisfaction", 0)) <= -10
	if hurt:
		penalty_fx()
	elif int(d.get("trust", 0)) > 0 or int(d.get("satisfaction", 0)) > 0:
		sfx.play("good")
	float_deltas(d)
	if tool == "cash_box" and int(c.get("effect", {}).get("cashDelta", 0)) != 0 and gs.guest().kind != "cash_audit":
		show_toast("금고 시재 %s" % GameState.won(int(c.effect.cashDelta)), 2.6)
	await guest_say(c.get("guestLine", ""), str(c.get("guestFace", "neutral")))
	if my != token:
		return
	if c.has("kidLine"):
		await _wait(0.6)
		show_note("아이", str(c.kidLine), 3.5)
		await _wait(1.6)
	if c.has("minjiLine"):
		show_note(_side_name(), str(c.minjiLine))
	if c.has("managerLine"):
		show_note(_manager_name(), str(c.managerLine), 8.0)
	if c.has("jihoonAfter") and is_instance_valid(stage.jihoon):
		await _wait(1.6)
		if my != token:
			return
		if is_instance_valid(stage.jihoon):
			stage.jihoon.set_face(str(c.get("jihoonFace", "relieved" if c.id == "step_in" else "neutral")))
		show_note(_rookie_name(), str(c.jihoonAfter), 7.0)
	if res.has("clue"):
		await _wait(1.4)
		if my != token:
			return
		show_note("숨은 단서", _clue_note(str(res.clue)), 8.0)
	if res.get("carry_resolved", false):
		show_toast("어제 빠진 180,000원을 오늘 장부에 적었어요", 3.0)
	if c.has("afterFace"):
		await _wait(1.4)
		if is_instance_valid(cur_char):
			cur_char.set_face(str(c.afterFace))
	if c.has("followUp"):
		await _followup(c, my)
		return
	busy = false
	_on_resolved()


## "18:40 1308호 조식 취소 현금 환불 30,000원, 전표 없이 ..." reads as one sentence on the note.
func _clue_note(clue: String) -> String:
	var t := clue.strip_edges()
	if not t.ends_with(".") and not t.ends_with("요"):
		t += "."
	return t


func _followup(c: Dictionary, my: int) -> void:
	var fu: Dictionary = c.followUp
	await _wait(1.2)
	if my != token:
		return
	# time skip
	var lbl := _label("%d분 뒤" % int(fu.waitMin), 90, Color.WHITE, F_HEAVY, HORIZONTAL_ALIGNMENT_CENTER)
	lbl.position = Vector2(0, 760)
	lbl.size = Vector2(W, 140)
	var shade := ColorRect.new()
	shade.color = Color(0.03, 0.04, 0.08, 0.0)
	shade.size = Vector2(W, H)
	shade.mouse_filter = Control.MOUSE_FILTER_IGNORE
	floaters.add_child(shade)
	floaters.add_child(lbl)
	var tw := create_tween()
	tw.tween_property(shade, "color:a", 0.6, 0.3)
	var start := clock_min
	for i in 10:
		clock_min = start + int(fu.waitMin) * (i + 1) / 10
		_draw_clock()
		await _wait(0.12)
	if my != token:
		return
	sfx.play("radio")
	show_note(str(fu.get("radioTitle", _u("followUpTitle", "오 반장 무전"))), str(fu.radioLine), 6.0)
	gs.complete_followup()
	stage.set_room_tiles(gs.rooms)
	var tw2 := create_tween()
	tw2.tween_property(shade, "color:a", 0.0, 0.4)
	tw2.parallel().tween_property(lbl, "modulate:a", 0.0, 0.4)
	tw2.tween_callback(shade.queue_free)
	tw2.tween_callback(lbl.queue_free)
	var ch: Dictionary = fu.get("roomStatusChange", {})
	if not ch.is_empty():
		var badges: Dictionary = gs.campaign.get("statusBadges", {})
		show_toast(_u("followUpToast", "%s호가 %s에서 %s로 바뀌었어요. 키를 구워 드려요") % [ch.room, badges.get(ch.from, ch.from), badges.get(ch.to, ch.to)], 3.4)
	if is_instance_valid(cur_char):
		cur_char.set_face("neutral")
	busy = false
	if gs.g.resolved:
		_on_resolved()
	else:
		_refresh_highlights()


func _on_resolved() -> void:
	resolved_ready = true
	at_counter = true
	stage.set_highlights([])
	stage.set_radio_blink(false)
	_update_dock_highlight([])
	_update_step_hint()
	var guest_clean: bool = not bool(gs.g.get("bad", false)) and (gs.g.get("wrong_codes", []) as Array).is_empty()
	if guest_clean and is_instance_valid(cur_char) and (cur_char.face == "happy" or cur_char.face == "relieved"):
		_bump_streak()
	act_talk.visible = false
	pat_line.visible = false
	pat_line_src = null
	var last: bool = gs.guest_index >= gs.guest_count() - 1
	act_next_lbl.text = _u("lastGuest", "마감 정산") if last else _u("nextGuest", "다음 손님")
	_name_control(act_next, act_next_lbl.text)
	act_next.visible = true
	act_next.pivot_offset = act_next.size / 2
	act_next.scale = Vector2(0.8, 0.8)
	var tw := create_tween()
	tw.tween_property(act_next, "scale", Vector2.ONE, 0.35).set_trans(Tween.TRANS_BACK).set_ease(Tween.EASE_OUT)


func proceed() -> void:
	if not resolved_ready or mode != "play":
		return
	var my := token
	resolved_ready = false
	act_next.visible = false
	bubble.visible = false
	_clear_notes()
	toast.visible = false
	var leaving := cur_char
	leaving_char = leaving
	cur_char = null
	at_counter = false
	stage.show_gift(false)
	stage.show_cash(false)
	stage.show_receipt_paper(false)
	if is_instance_valid(leaving):
		leaving.talking = false
		if instant:
			stage.remove_character(leaving)
		else:
			leaving.turn_to(PI, 0.3)
			await _wait(0.3)
			leaving.walk_path(stage.leave_path(), 2.2 if leaving.face != "angry" else 2.8)
			leaving.arrived.connect(func() -> void: stage.remove_character(leaving), CONNECT_ONE_SHOT)
	var more: bool = gs.finish_guest()
	if my != token:
		return
	if more:
		await _wait(0.8)
		if my != token:
			return
		_start_guest(true)
	else:
		await _wait(1.8)
		if my != token:
			return
		end_day()


# =================================================================== day end

func end_day() -> void:
	token += 1
	mode = "receipt"
	last_summary = gs.end_day()
	# a climax day closes onto the promotion card, so a resume must not land in the shop
	_save("promotion" if _climax_guest().size() > 0 else "shop")
	_clear_characters()
	_hide_play_ui()
	show_receipt(last_summary)


func show_receipt(s: Dictionary) -> void:
	mode = "receipt"
	_screen_bg(0.55)
	sfx.play("receipt")
	var paper := PanelContainer.new()
	var ps := _pad(_sb(PAPER, 10, 0, Color(0, 0, 0, 0), 20), 54, 44)
	paper.add_theme_stylebox_override("panel", ps)
	paper.position = Vector2(90, 50)
	paper.size = Vector2(W - 180, 1480)
	paper.custom_minimum_size = Vector2(W - 180, 1480)
	screen.add_child(paper)
	var scroll := ScrollContainer.new()
	scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	paper.add_child(scroll)
	var v := VBoxContainer.new()
	v.add_theme_constant_override("separation", 6)
	v.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	scroll.add_child(v)
	v.add_child(_label(_u("receiptTitle", "마감 정산"), 52, INK, F_HEAVY, HORIZONTAL_ALIGNMENT_CENTER))
	v.add_child(_label("DAY %d   %s" % [int(s.day), s.rank], 30, MUTED, F_MONO, HORIZONTAL_ALIGNMENT_CENTER))
	_dash(v)
	_row(v, _u("receiptServed", "처리한 손님"), _u("receiptServedUnit", "%d명") % int(s.served))
	_row(v, "실수", "%d건" % int(s.mistakes), RED if int(s.mistakes) > 0 else INK)
	_row(v, _u("receiptCash", "시재 차이"), GameState.won(int(s.cash_diff)), RED if int(s.cash_diff) != 0 else GREEN.darkened(0.25))
	if int(s.cash_logged) != 0:
		_row(v, _u("receiptCashLogged", "회사 처리 택시비"), GameState.won(int(s.cash_logged)), MUTED)
	_row(v, "오늘 얻은 RP", "+%d" % int(s.rp_earned), GOLD.darkened(0.3))
	_dash(v)
	for k in ["satisfaction", "trust", "mental"]:
		_row(v, gs.stat_label(k), str(int(s.stats[k])), STAT_COLORS[k].darkened(0.3))
	_dash(v)
	var sh := HBoxContainer.new()
	sh.add_theme_constant_override("separation", 18)
	v.add_child(sh)
	sh.add_child(_label(_u("receiptStars", "오늘 별점"), 32, INK, F_BOLD))
	var stars := _icon("stars", 46)
	stars.custom_minimum_size = Vector2(260, 46)
	stars.set_value(float(s.stars))
	sh.add_child(stars)
	sh.add_child(_label("%.1f" % float(s.stars), 34, INK, F_MONO))
	for r in s.reviews:
		var rc := _card(Color(0.96, 0.94, 0.89), 18, 20)
		v.add_child(rc)
		var rv := VBoxContainer.new()
		rv.add_theme_constant_override("separation", 2)
		rc.add_child(rv)
		var rh := HBoxContainer.new()
		rh.add_theme_constant_override("separation", 12)
		rv.add_child(rh)
		var st := _icon("stars", 30)
		st.custom_minimum_size = Vector2(170, 30)
		st.set_value(float(r.stars))
		rh.add_child(st)
		rh.add_child(_label(str(r.author), 26, MUTED, F_BOLD))
		var rt := _label(str(r.get("textKo", r.text)), 26, INK, F_MED, HORIZONTAL_ALIGNMENT_LEFT, true)
		rt.custom_minimum_size.x = 720
		rv.add_child(rt)
	for lg in s.shift_logs:
		var lc := _card(Color(0.9, 0.93, 0.97), 18, 24)
		v.add_child(lc)
		var lv := VBoxContainer.new()
		lc.add_child(lv)
		lv.add_child(_label(_u("receiptLog", "인계 일지"), 26, NAVY, F_HEAVY))
		var ll := _label(str(lg), 26, INK, F_MED, HORIZONTAL_ALIGNMENT_LEFT, true)
		ll.custom_minimum_size.x = 720
		lv.add_child(ll)
	_dash(v)
	v.add_child(_label("오늘의 한 줄", 28, GOLD.darkened(0.3), F_HEAVY, HORIZONTAL_ALIGNMENT_CENTER))
	var les := _label(str(s.lesson), 31, INK, F_BOLD, HORIZONTAL_ALIGNMENT_CENTER, true)
	les.custom_minimum_size.x = 720
	v.add_child(les)
	_dash(v)
	v.add_child(_label(_u("receiptFoot", "THANK YOU  FRONT DESK"), 26, MUTED, F_MONO, HORIZONTAL_ALIGNMENT_CENTER))
	var climax_day: bool = _climax_guest().size() > 0
	var b := _button("승급 결과 보기" if climax_day else _u("receiptShopButton", "로비 꾸미러 가기"), receipt_next, "primary", 46)
	b.position = Vector2(200, 1600)
	b.custom_minimum_size = Vector2(W - 400, 0)
	screen.add_child(b)
	if not instant:
		paper.position.y = H
		var tw := create_tween()
		tw.tween_property(paper, "position:y", 50.0, 0.9).set_trans(Tween.TRANS_CUBIC).set_ease(Tween.EASE_OUT)


func _dash(v: Node) -> void:
	v.add_child(_label("- - - - - - - - - - - - - - - - - - - - - - - - -", 20, Color(0.7, 0.68, 0.64), F_MONO, HORIZONTAL_ALIGNMENT_CENTER))


func _row(v: Node, k: String, val: String, col := INK) -> void:
	var r := HBoxContainer.new()
	v.add_child(r)
	var kl := _label(k, 31, INK, F_MED)
	kl.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	r.add_child(kl)
	r.add_child(_label(val, 32, col, F_MONO))


func receipt_next() -> void:
	if _climax_guest().size() > 0:
		show_promotion()
	else:
		show_shop(false)


## The overbooking climax guest of the current day, or {} on days without a promotion test.
func _climax_guest() -> Dictionary:
	for g in gs.day().guests:
		if g.get("kind", "") == "overbooking_climax":
			return g
	return {}


func _is_final_day() -> bool:
	return gs.day_index >= gs.day_count() - 1


func show_promotion() -> void:
	mode = "promo"
	var final: bool = _is_final_day()
	if final and not gs.campaign_done:
		gs.advance_day()
	_save("promotion")
	var gd: Dictionary = _climax_guest()
	var p: Dictionary = gd.get("promotion", {})
	var won_today: bool = gs.promoted_on(gs.day_number())
	_screen_bg(0.7)
	if won_today:
		sfx.play("promote")
	var card := PanelContainer.new()
	card.add_theme_stylebox_override("panel", _pad(_sb(CREAM, 48, 0, Color(0, 0, 0, 0), 16), 50, 44))
	card.position = Vector2(60, 110)
	card.size = Vector2(W - 120, 10)
	screen.add_child(card)
	var v := VBoxContainer.new()
	v.add_theme_constant_override("separation", 16)
	card.add_child(v)
	var who := str(p.get("speakerName", _manager_name()))
	var av := str(p.get("speakerAvatar", "manager"))
	if won_today:
		v.add_child(_label("승급", 40, GOLD.darkened(0.2), F_HEAVY, HORIZONTAL_ALIGNMENT_CENTER))
		v.add_child(_label("%d층 %s" % [int(p.toFloor), p.newRankTitle], 72 if str(p.newRankTitle).length() <= 6 else 60, INK, F_HEAVY, HORIZONTAL_ALIGNMENT_CENTER))
	else:
		v.add_child(_label(_u("promoMiss", "오늘은 승급 없이 마감"), 54, INK, F_HEAVY, HORIZONTAL_ALIGNMENT_CENTER))
	var mrow := HBoxContainer.new()
	mrow.add_theme_constant_override("separation", 20)
	mrow.alignment = BoxContainer.ALIGNMENT_CENTER
	v.add_child(mrow)
	mrow.add_child(_avatar_badge(av, 108.0, GOLD if won_today else MUTED))
	var ml := _label("%s: %s" % [who, str(p.managerLine if won_today else p.missLine)], 33, INK, F_MED, HORIZONTAL_ALIGNMENT_LEFT, true)
	ml.custom_minimum_size.x = 710
	mrow.add_child(ml)
	v.add_child(_label(_u("roadmapTitle", "이 건물에서 올라갈 길"), 32, NAVY, F_HEAVY))
	var rows := _roadmap_rows(gs.floor_no)
	var compact: bool = rows.size() > 3
	for f in rows:
		var done: bool = f.done
		var fc := _card(Color(0.16, 0.2, 0.3) if done else Color(0.9, 0.88, 0.84), 26, 22 if compact else 28)
		v.add_child(fc)
		var fh := HBoxContainer.new()
		fh.add_theme_constant_override("separation", 22)
		fc.add_child(fh)
		fh.add_child(_label("%dF" % int(f.floor), 54 if compact else 64, GOLD if done else MUTED, F_LATIN))
		var fv := VBoxContainer.new()
		fv.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		fh.add_child(fv)
		var title := str(f.rankTitle) + ("  지금 자리" if f.now else "")
		fv.add_child(_label(title, 34 if compact else 38, Color.WHITE if done else INK, F_HEAVY, HORIZONTAL_ALIGNMENT_LEFT, true))
		var ul := _label(str(f.unlocks), 26 if compact else 28, Color(1, 1, 1, 0.8) if done else MUTED, F_MED, HORIZONTAL_ALIGNMENT_LEFT, true)
		ul.custom_minimum_size.x = 640
		fv.add_child(ul)
		if not done:
			fh.add_child(_icon("lock", 52, MUTED))
	var row := HBoxContainer.new()
	row.name = "PromoButtons"
	row.add_theme_constant_override("separation", 24)
	row.position = Vector2(80, 1690)
	row.size = Vector2(W - 160, 120)
	row.alignment = BoxContainer.ALIGNMENT_CENTER
	screen.add_child(row)
	if gs.campaign_done:
		row.add_child(_button("처음부터 다시", _ask_restart, "ghost", 40, 400))
		row.add_child(_button(_u("promoShopButton", "로비 꾸미고 둘러보기"), func() -> void: show_shop(true), "primary", 36, 440))
	else:
		row.add_child(_button("다음 날 준비하기", func() -> void: show_shop(false), "primary", 44, 600))


func _restart() -> void:
	# a keyboard confirm during the job switch fade must not delete a save new_game() then refuses to replace
	if _switching_job:
		return
	if FileAccess.file_exists(save_path):
		DirAccess.remove_absolute(ProjectSettings.globalize_path(save_path))
	new_game()


# =================================================================== shop

func show_shop(final := false) -> void:
	token += 1
	mode = "shop"
	_clear_characters()
	_hide_play_ui()
	stage.set_job_theme(job)
	stage.apply_upgrades(gs.owned)
	stage.set_lighting(str(gs.day().lighting))
	stage.set_staff(false, gs.assist_upgrade_id() != "" and gs.days_completed >= 2, gs.campaign.cast, _side_key())
	_screen_bg(0.35)
	var head := PanelContainer.new()
	head.add_theme_stylebox_override("panel", _pad(_sb(Color(0.07, 0.09, 0.14, 0.88), 40), 44, 30))
	head.position = Vector2(40, 60)
	head.size = Vector2(W - 80, 10)
	screen.add_child(head)
	var hv := VBoxContainer.new()
	head.add_child(hv)
	var hh := HBoxContainer.new()
	hv.add_child(hh)
	var tl := _label(_u("shopTitle", "로비와 카운터 꾸미기"), 50, Color.WHITE, F_HEAVY)
	tl.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	hh.add_child(tl)
	hh.add_child(_label("%d RP" % gs.rp, 46, Color(1.0, 0.86, 0.45), F_MONO))
	var bw := _label(str(gs.upgrades_data.buyWindow), 28, Color(1, 1, 1, 0.75), F_MED, HORIZONTAL_ALIGNMENT_LEFT, true)
	bw.custom_minimum_size.x = 900
	hv.add_child(bw)
	# six hotel upgrades no longer fit one screen, so the list scrolls between the header and the buttons
	var lscroll := ScrollContainer.new()
	lscroll.name = "ShopScroll"
	lscroll.position = Vector2(40, 330)
	lscroll.size = Vector2(W - 80, 1280)
	lscroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	screen.add_child(lscroll)
	var list := VBoxContainer.new()
	list.add_theme_constant_override("separation", 18)
	list.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	list.custom_minimum_size.x = W - 80
	lscroll.add_child(list)
	for u in gs.upgrades_data.upgrades:
		var id: String = u.id
		var cb: Dictionary = gs.can_buy(id)
		var owned: bool = gs.has_upgrade(id)
		var c := _card(Color(1, 1, 1, 0.96) if not owned else Color(0.93, 0.98, 0.93), 30, 28)
		list.add_child(c)
		var h := HBoxContainer.new()
		h.add_theme_constant_override("separation", 22)
		c.add_child(h)
		var ib := _card(Color(0.97, 0.94, 0.88), 24, 8)
		ib.custom_minimum_size = Vector2(150, 150)
		ib.size_flags_vertical = Control.SIZE_SHRINK_CENTER
		h.add_child(ib)
		var up_tex_path := "res://assets/art/" + str(u.get("art", ""))
		var is_scene: bool = str(u.get("art", "")).begins_with("lobbies/")
		var up_tex := _art(up_tex_path) if u.has("art") else null
		if up_tex != null:
			var utr := TextureRect.new()
			utr.texture = up_tex
			utr.custom_minimum_size = Vector2(134, 134)
			utr.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
			utr.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_COVERED if is_scene else TextureRect.STRETCH_KEEP_ASPECT_CENTERED
			utr.mouse_filter = Control.MOUSE_FILTER_IGNORE
			ib.add_child(utr)
		else:
			ib.add_child(_icon(UPGRADE_ICONS.get(id, "note"), 130, NAVY, GOLD))
		var v := VBoxContainer.new()
		v.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		v.add_theme_constant_override("separation", 6)
		h.add_child(v)
		v.add_child(_label(str(u.name), 36, INK, F_HEAVY))
		var pl := _label(str(u.pitch), 27, MUTED, F_MED, HORIZONTAL_ALIGNMENT_LEFT, true)
		pl.custom_minimum_size.x = 430
		v.add_child(pl)
		var foot := HBoxContainer.new()
		foot.add_theme_constant_override("separation", 18)
		v.add_child(foot)
		foot.add_child(_label("%d RP" % int(u.costRp), 32, GOLD.darkened(0.3), F_MONO))
		if cb.reason == "locked":
			foot.add_child(_label("DAY %d 마감부터 열려요" % int(u.unlockDay), 26, RED, F_BOLD))
		var btn: Control
		var person: bool = u.get("effect", {}).has("assistCheckinFromDay")
		if owned:
			btn = _button("합류 완료" if person else "들여놨어요", func() -> void: pass, "disabled", 28)
		elif cb.ok:
			btn = _button("함께 일하기" if person else "들여놓기", func() -> void: _buy(id, final), "primary", 32)
		elif cb.reason == "rp":
			btn = _button("RP 모자람", func() -> void: pass, "disabled", 28)
		else:
			btn = _button("잠김", func() -> void: pass, "disabled", 28)
		btn.size_flags_vertical = Control.SIZE_SHRINK_CENTER
		h.add_child(btn)
	if final or gs.campaign_done:
		var row := HBoxContainer.new()
		row.add_theme_constant_override("separation", 24)
		row.alignment = BoxContainer.ALIGNMENT_CENTER
		row.position = Vector2(60, 1640)
		row.size = Vector2(W - 120, 120)
		screen.add_child(row)
		row.add_child(_button("처음부터 다시", _ask_restart, "ghost", 38, 440))
		row.add_child(_button("첫 화면으로", show_title, "dark", 40, 400))
	else:
		var nb := _button("다음 날 출근", next_day, "primary", 50)
		nb.position = Vector2(220, 1640)
		nb.custom_minimum_size = Vector2(W - 440, 0)
		screen.add_child(nb)


func _buy(id: String, final: bool) -> void:
	if not gs.buy(id):
		return
	sfx.play("cash")
	sfx.play("good")
	_save("done" if gs.campaign_done else "shop")
	var keep_scroll := 0
	var old_scroll := screen.get_node_or_null("ShopScroll")
	if old_scroll != null:
		keep_scroll = (old_scroll as ScrollContainer).scroll_vertical
	show_shop(final)
	var new_scroll := screen.get_node_or_null("ShopScroll")
	if new_scroll != null:
		(new_scroll as ScrollContainer).set_deferred("scroll_vertical", keep_scroll)
	var u: Dictionary = gs.upgrade(id)
	show_note(_side_name(), str(u.minjiLine), 6.0)
	if u.has("joinToast"):
		var joined_now: bool = gs.campaign_done or gs.days_completed >= int(u.effect.get("assistCheckinFromDay", 3))
		show_toast(str(u.get("joinedToast", u.joinToast)) if joined_now else str(u.joinToast), 2.6)
	else:
		show_toast(str(u.get("placedToast", "%s 들여놨어요. 로비에 바로 놓였어요")) % u.name, 2.6)


func next_day() -> void:
	if gs.advance_day():
		_save("brief")
		show_brief()
	else:
		_save("done")
		show_title()


# =================================================================== frame

func _process(delta: float) -> void:
	t += delta
	if typing:
		var speed := 42.0
		typed = minf(typed + delta * speed, float(type_total))
		var n := int(typed)
		bubble_text.visible_characters = n
		if n - last_blip >= 2:
			last_blip = n
			var ch := bubble_text.text.substr(max(0, n - 1), 1)
			if ch != " ":
				sfx.play("blip", snappedf(blip_pitch, 0.02))
		if n >= type_total:
			typing = false
			bubble_text.visible_characters = -1
			_typing_done()
	if pat_box.visible and bubble.visible:
		bubble.position.y = maxf(318.0, pat_box.position.y + pat_box.size.y + 10.0)
	if note.visible:
		note.position.y = (H - 24.0 - note.size.y) if modal.visible else (1500.0 - note.size.y)
		note_age += delta
		note_left -= delta
		if note_left <= 0.0:
			if note_queue.is_empty():
				note.visible = false
			else:
				var nx: Array = note_queue.pop_front()
				_present_note(nx[0], nx[1], nx[2])
	if toast.visible:
		_place_toast()
		toast_left -= delta
		if toast_left <= 0.0:
			toast.visible = false
	if enc_holding:
		enc_progress += delta / gs.encode_time()
		if is_instance_valid(enc_bar):
			enc_bar.size.x = enc_bar_w * clampf(enc_progress, 0, 1)
		if enc_progress >= 1.0:
			_encode_complete()
	if talk_pulse and act_talk.visible:
		act_talk.pivot_offset = act_talk.size / 2
		var k := 1.0 + absf(sin(t * 4.0)) * 0.06
		act_talk.scale = Vector2(k, k)
	elif act_talk.visible:
		act_talk.scale = Vector2.ONE
	for k2 in highlight_now:
		if dock_btns.has(k2):
			var b: Control = dock_btns[k2]
			b.pivot_offset = b.size / 2
			var s := 1.0 + absf(sin(t * 4.2)) * 0.05
			b.scale = Vector2(s, s)
	for k3 in dock_btns.keys():
		if not highlight_now.has(k3):
			dock_btns[k3].scale = Vector2.ONE
	if mode != "play" or not at_counter or gs.guest().is_empty():
		return
	# game clock
	clock_acc += delta
	if clock_acc >= 4.0:
		clock_acc = 0.0
		clock_min += 1
		_draw_clock()
	# patience
	if not busy:
		var slow: bool = modal.visible or typing
		var ev: Array = gs.tick_patience(delta, slow)
		for e in ev:
			_on_patience(e)
	var f: float = gs.patience_frac()
	pat_fill.size.x = 200.0 * (1.0 - f)
	pat_fill.color = GREEN if f < 0.5 else (Color(0.95, 0.66, 0.2) if f < 0.8 else RED)
	if is_instance_valid(cur_char) and not gs.g.resolved:
		cur_char.set_impatience(clampf((f - 0.35) * 1.6, 0.0, 1.0))
	elif is_instance_valid(cur_char):
		cur_char.set_impatience(0.0)
	if is_instance_valid(queue_char):
		queue_char.set_impatience(clampf(f * 0.9, 0.0, 1.0) * gs.upgrade_effect_mult("queuePressureMultiplier"))


func _on_patience(e: String) -> void:
	var gd: Dictionary = gs.guest()
	match e:
		"at50", "at80":
			var ln = gs.patience_line(e)
			if tx(ln) == "":
				return
			var warm: bool = gs.patience_warm()
			pat_line_src = ln
			pat_line.text = tx(ln)
			pat_line.visible = true
			if not modal.visible:
				guest_say(ln, "angry" if e == "at80" and not warm else "")
			elif e == "at80" and not warm and is_instance_valid(cur_char):
				cur_char.set_face("angry")
		"timeout":
			float_deltas(gs.g.get("timeout_deltas", {}))
			show_toast(_u("timeoutToast", "손님 기다림이 한계까지 갔어요"), 2.6)
			if is_instance_valid(cur_char):
				cur_char.set_face("angry")


# =================================================================== capture helpers

func dbg_frames_hint() -> String:
	return "%s %d %s" % [mode, gs.guest_index, str(highlight_now)]
