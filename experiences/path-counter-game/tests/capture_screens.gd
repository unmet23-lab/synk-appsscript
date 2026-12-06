extends SceneTree
## Renders the real 3D client and saves QA screenshots.
## godot --path experiences/path-counter-game --script res://tests/capture_screens.gd

var main: Node
var out_dir := ""
var log_lines: Array = []


func _initialize() -> void:
	out_dir = ProjectSettings.globalize_path("res://").path_join("../../.tmp/path-godot-qa").simplify_path()
	DirAccess.make_dir_recursive_absolute(out_dir)
	create_timer(150.0).timeout.connect(func() -> void:
		print("capture watchdog: timed out")
		quit(2))
	main = load("res://scenes/main.tscn").instantiate()
	main.save_path = "user://capture_save.json"
	root.add_child(main)
	_run()


func frames(n: int) -> void:
	for i in n:
		await process_frame


func secs(s: float) -> void:
	await create_timer(s).timeout


func shot(name_: String) -> void:
	await RenderingServer.frame_post_draw
	var img := root.get_texture().get_image()
	var path := out_dir.path_join(name_ + ".png")
	img.save_png(path)
	print("saved ", path, " ", img.get_size(), "  state=", main.dbg_frames_hint())


func _run() -> void:
	if FileAccess.file_exists("user://capture_save.json"):
		DirAccess.remove_absolute(ProjectSettings.globalize_path("user://capture_save.json"))
	await secs(0.6)
	main.show_title()
	await secs(0.5)
	await shot("01_title")

	main.new_game()
	await secs(0.6)
	await shot("02_day1_brief")

	main.instant = true
	main.start_shift()
	await frames(6)
	main.instant = false
	await secs(0.9)
	# picking sanity: every prop must be hit by its own screen centre and keep disjoint 2D hitboxes
	var ok_pick := 0
	for p in main.stage.PROP_NAMES:
		var sp: Vector2 = main.stage.prop_screen_pos(p)
		var hit: String = main.stage.pick_prop(sp)
		print("pick ", p, " at ", sp, " -> ", hit)
		if hit == p:
			ok_pick += 1
	print("pick ok ", ok_pick, "/5")
	var st = main.stage
	var enc_r: Rect2 = st.prop_rects["encoder"]
	var pay_r: Rect2 = st.prop_rects["pay"]
	var extra := {
		"encoder": enc_r.position + Vector2(8.0, enc_r.size.y * 0.5),
		"pay": pay_r.position + Vector2(8.0, pay_r.size.y * 0.5),
	}
	var ok_extra := 0
	for k in extra.keys():
		var hit2: String = st.pick_prop(extra[k])
		print("pick edge ", k, " -> ", hit2)
		if hit2 == k:
			ok_extra += 1
	var bell_ok: bool = st.pick_prop(st.prop_screen_pos("bell")) == "bell"
	print("pick bell -> ", bell_ok)
	var overlaps := 0
	var ks: Array = st.prop_rects.keys()
	for i in ks.size():
		for j in range(i + 1, ks.size()):
			if (st.prop_rects[ks[i]] as Rect2).intersects(st.prop_rects[ks[j]] as Rect2):
				overlaps += 1
				print("rect overlap ", ks[i], " ", ks[j])
	if ok_pick != 5 or ok_extra != 2 or not bell_ok or overlaps != 0:
		print("capture FAIL: pick %d/5, edge %d/2, bell %s, overlaps %d" % [ok_pick, ok_extra, str(bell_ok), overlaps])
		quit(1)
		return
	await shot("03_day1_guest1_counter")

	main.instant = true
	main.open_passport()
	await frames(2)
	main._passport_ok()
	main.instant = false
	main.open_pms()
	await secs(0.4)
	main._pms_pick("1205")
	await secs(0.3)
	await shot("04_day1_pms_modal")

	main._pms_confirm()
	await frames(2)
	main.open_encoder()
	await secs(0.3)
	main._encode_start()
	await secs(0.95)
	await secs(0.2)
	await shot("05_day1_keycard_encode")

	main.instant = true
	main._give_key()
	await frames(12)
	main.proceed()
	await frames(20)
	main.open_passport()
	await frames(2)
	main._passport_ok()
	await frames(4)
	main.instant = false
	main.open_pay()
	await secs(0.5)
	await shot("06_day1_thuy_conflict")

	main.instant = true
	main.do_choice("void_on_pos")
	await frames(20)
	main.proceed()
	await frames(20)
	main.gs.g.passport_seen = true
	main.gs.g.radio_done = true
	main.do_choice("honest_eta")
	await frames(40)
	main.gs.select_room("1202")
	main.gs.encode_key()
	main._give_key()
	await frames(12)
	main.proceed()
	await frames(20)
	main.instant = false
	await secs(1.2)
	await shot("07_day1_receipt_shop")
	main.receipt_next()
	await secs(0.5)
	main._buy("fast_encoder", false)
	await secs(0.6)
	await shot("07b_day1_shop")
	# day 2 shop: the rookie joins as a person, not as an item
	main.gs.days_completed = 2
	main.gs.rp = 200
	main.show_shop(false)
	await secs(0.3)
	main._buy("rookie_jihoon", false)
	await secs(0.6)
	await shot("07c_day2_shop_jihoon")

	# day 3, every upgrade bought, night shift with the rookie
	var gs = main.gs
	gs.owned = ["fast_encoder", "espresso_bar", "rookie_jihoon", "luxury_remodel"]
	gs.days_completed = 2
	gs.day_index = 2
	gs.start_day()
	gs.finish_guest()
	main.instant = true
	main.start_shift()
	await frames(10)
	main.instant = false
	await secs(1.4)
	await shot("08_day3_upgraded_night")

	# extra: penalty flash on a wrong room
	gs.owned = []
	gs.new_game()
	main.instant = true
	main.start_shift()
	await frames(8)
	gs.g.passport_seen = true
	gs.select_room("1201")
	gs.encode_key()
	main.instant = false
	main._give_key()
	await secs(0.62)
	await shot("09_extra_wrong_room_penalty")
	await secs(3.0)
	# extra: radio and overbooking board
	gs.day_index = 2
	gs.start_day()
	gs.finish_guest()
	gs.finish_guest()
	main.instant = true
	main.start_shift()
	await frames(8)
	main.instant = false
	main.open_pms()
	await secs(0.5)
	await shot("10_extra_overbooking_board")
	main.close_modal()
	main.open_radio()
	await secs(2.6)
	await shot("11_extra_radio_manager")
	main.close_modal()
	# extra: day 3 receipt, promotion roadmap, title with a save
	gs.day_index = 2
	gs.start_day()
	gs.choose("report_now")
	gs.finish_guest()
	gs.choose("step_in")
	gs.finish_guest()
	gs.g.radio_done = true
	gs.choose("walk_with_care")
	gs.finish_guest()
	main.instant = true
	main.end_day()
	await frames(4)
	main.instant = false
	await secs(0.4)
	await shot("12_extra_day3_receipt")
	main.receipt_next()
	await secs(0.6)
	await shot("13_extra_promotion")
	main.show_title()
	await secs(0.5)
	await shot("14_extra_title_continue")
	# extra: a guest walking in through the sliding doors
	gs.new_game()
	main.start_shift()
	await secs(1.15)
	await shot("15_extra_door_walkin")
	# extra: day 2 afternoon, espresso bar, Emma with the language toggle
	gs.owned = ["espresso_bar"]
	gs.days_completed = 1
	gs.day_index = 1
	gs.start_day()
	gs.finish_guest()
	gs.finish_guest()
	main.instant = true
	main.start_shift()
	await frames(8)
	main.instant = false
	main._set_lang("ko")
	await secs(0.8)
	await shot("16_extra_day2_afternoon_emma")
	print("capture done")
	quit(0)
