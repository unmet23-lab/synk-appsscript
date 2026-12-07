extends SceneTree
## Renders the real client and saves QA screenshots of both jobs into .tmp/path-godot-qa-v2/.
## godot --path experiences/path-counter-game --script res://tests/capture_screens.gd

var main: Node
var out_dir := ""
var bad := 0


func _initialize() -> void:
	out_dir = ProjectSettings.globalize_path("res://").path_join("../../.tmp/path-godot-qa-v2").simplify_path()
	DirAccess.make_dir_recursive_absolute(out_dir)
	create_timer(240.0).timeout.connect(func() -> void:
		print("capture watchdog: timed out")
		quit(2))
	main = load("res://scenes/main.tscn").instantiate()
	main.save_paths = {"hotel": "user://capture_save_hotel.json", "trade": "user://capture_save_trade.json"}
	main.save_path = main.save_paths.hotel
	main.legacy_save_path = "user://capture_no_legacy.json"
	_wipe()
	root.add_child(main)
	_run()


func _wipe() -> void:
	for p in ["user://capture_save_hotel.json", "user://capture_save_trade.json"]:
		if FileAccess.file_exists(p):
			DirAccess.remove_absolute(ProjectSettings.globalize_path(p))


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


## Every desk prop must be hit at its own centre, hit boxes stay disjoint, and the corner prop answers.
func pick_sanity(theme: String) -> void:
	var st = main.stage
	var ok_pick := 0
	for p in st.PROP_NAMES:
		if st.pick_prop(st.prop_screen_pos(p)) == p:
			ok_pick += 1
	var bell_ok: bool = st.pick_prop(st.prop_screen_pos("bell")) == "bell"
	var overlaps := 0
	var ks: Array = st.prop_rects.keys()
	for i in ks.size():
		for j in range(i + 1, ks.size()):
			if (st.prop_rects[ks[i]] as Rect2).intersects(st.prop_rects[ks[j]] as Rect2):
				overlaps += 1
				print("rect overlap ", theme, " ", ks[i], " ", ks[j])
	print("pick %s: %d/5, corner %s, overlaps %d" % [theme, ok_pick, str(bell_ok), overlaps])
	if ok_pick != 5 or not bell_ok or overlaps != 0:
		bad += 1


## Jumps the current job to a guest on a day, with the guest already standing at the desk.
func goto_guest(day_index: int, guest_index: int, owned: Array = [], flags: Dictionary = {}) -> void:
	var gs = main.gs
	gs.new_game()
	gs.owned = owned.duplicate()
	gs.flags = flags.duplicate()
	gs.days_completed = day_index
	gs.day_index = day_index
	gs.start_day()
	for i in guest_index:
		gs.finish_guest()
	main.instant = true
	main.start_shift()
	await frames(8)
	main.instant = false


func _run() -> void:
	await secs(0.6)
	# ------------------------------------------------------------ hotel
	main.show_title()
	await secs(0.6)
	pick_sanity("hotel")
	await shot("01_hotel_title_tabs")

	# Day 4, inspector Han in the GM lounge
	await goto_guest(3, 0, ["fast_encoder", "espresso_bar", "luxury_remodel"])
	await secs(1.4)
	await shot("02_hotel_day4_gm_lounge")
	main.open_pms()
	await secs(0.5)
	await shot("02b_hotel_day4_inspection_records")
	main.close_modal()

	# Day 4, Sarah with the language toggle and the PMS trap
	await goto_guest(3, 1, ["fast_encoder"])
	await secs(1.2)
	await shot("03_hotel_day4_sarah_en")
	main.gs.g.passport_seen = true
	main.open_pms()
	await secs(0.4)
	main._pms_pick("2003")
	await secs(0.3)
	await shot("03b_hotel_day4_pms_suite")
	main.close_modal()
	# Day 4 Sarah with the VIP tablet: gold frame, request memo tag and the memo note
	await goto_guest(3, 1, ["fast_encoder", "vip_concierge_tablet"])
	await secs(1.2)
	await shot("03c_hotel_day4_vip_tablet")

	# Day 5, chairman Yoon: status board and phone
	await goto_guest(4, 2, ["fast_encoder", "rookie_jihoon"], {"han_honest_report": true})
	await secs(1.4)
	await shot("04_hotel_day5_chairman")
	main.open_pms()
	await secs(0.5)
	await shot("04b_hotel_day5_status_board")
	main.close_modal()
	main.open_radio()
	await secs(2.4)
	await shot("04c_hotel_day5_phone")
	main.close_modal()
	# Day 5 with the executive lounge bought: lounge backdrop and gold accents
	await goto_guest(4, 0, ["fast_encoder", "luxury_remodel", "executive_lounge_kit"])
	await secs(1.2)
	await shot("04e_hotel_day5_exec_lounge")
	# Day 5 audit modal
	await goto_guest(4, 1)
	await secs(0.8)
	main.open_pay()
	await secs(0.5)
	await shot("04d_hotel_day5_audit")
	main.close_modal()

	# Day 5 promotion to the 4th floor
	var gs = main.gs
	gs.promoted = true
	gs.promo_days = [3]
	gs.floor_no = 3
	gs.day_index = 4
	gs.start_day()
	gs.choose("rotate_shift")
	gs.finish_guest()
	gs.choose("trace_memo")
	gs.finish_guest()
	gs.g.radio_done = true
	gs.choose("plan_and_report")
	gs.finish_guest()
	main.instant = true
	main.end_day()
	await frames(4)
	main.instant = false
	await secs(0.4)
	await shot("05a_hotel_day5_receipt")
	main.receipt_next()
	await secs(0.7)
	await shot("05_hotel_day5_promotion_gm")
	main.show_shop(true)
	await secs(0.5)
	await shot("05b_hotel_shop_six")

	# ------------------------------------------------------------ trade
	main.show_title()
	await secs(0.3)
	main._pick_job("trade")
	await secs(1.0)
	pick_sanity("trade")
	await shot("06_trade_title")
	main._show_roadmap_preview()
	await secs(0.4)
	await shot("06b_trade_roadmap")
	main.close_modal()

	# Day 1 morning office, buyer Minh and the ERP
	await goto_guest(0, 0)
	await secs(1.4)
	await shot("07_trade_day1_office")
	main.open_passport()
	await secs(0.4)
	await shot("07b_trade_day1_docs")
	main._passport_ok()
	main.open_pms()
	await secs(0.4)
	main._pms_pick("EX-1205")
	await secs(0.3)
	await shot("08_trade_day1_erp")
	main._pms_confirm()
	await frames(2)
	main.open_encoder()
	await secs(0.3)
	main._encode_start()
	await secs(1.0)
	await shot("08b_trade_day1_stamp")
	main.close_modal()
	# Day 1 with the three trade upgrades: ERP auto match badge, world clock board, sample showroom
	await goto_guest(0, 0, ["erp_macro_sheet", "world_clock_dashboard", "vip_sample_showroom"])
	await secs(1.4)
	await shot("07c_trade_day1_upgrades")
	# Day 1 quote screen for the verbal discount
	await goto_guest(0, 1)
	await secs(0.8)
	main.gs.g.passport_seen = true
	main.open_pay()
	await secs(0.4)
	await shot("08c_trade_day1_quote")
	main.close_modal()

	# Day 2 Lukas, incoterms in English
	await goto_guest(1, 0, ["erp_macro_sheet", "world_clock_dashboard"])
	await secs(1.4)
	await shot("09_trade_day2_lukas_en")
	main._set_lang("ko")
	await secs(0.3)
	await shot("09b_trade_day2_lukas_ko")
	# Day 2 Minh revisit, C/O form
	await goto_guest(1, 1, ["erp_macro_sheet"], {"kang_email_habit": true})
	await secs(1.6)
	main.open_pms()
	await secs(0.4)
	await shot("09c_trade_day2_co_form")
	main.close_modal()

	# Day 3 evening, intern beside, demurrage audit
	await goto_guest(2, 0, ["erp_macro_sheet", "world_clock_dashboard", "junior_intern_support", "vip_sample_showroom"])
	await secs(1.4)
	await shot("10_trade_day3_evening")
	main.open_pay()
	await secs(0.4)
	await shot("10b_trade_day3_demurrage_audit")
	main.close_modal()
	await goto_guest(2, 2, ["junior_intern_support"], {"rachel_claim_pro": true})
	await secs(1.2)
	main.open_pms()
	await secs(0.4)
	await shot("10c_trade_day3_capacity_board")
	main.close_modal()

	# Day 3 promotion to team lead
	gs = main.gs
	gs.day_index = 2
	gs.start_day()
	gs.choose("match_invoice")
	gs.finish_guest()
	gs.choose("head_first_report")
	gs.finish_guest()
	gs.g.radio_done = true
	gs.choose("staged_supply")
	gs.finish_guest()
	main.instant = true
	main.end_day()
	await frames(4)
	main.instant = false
	await secs(0.4)
	await shot("11a_trade_day3_receipt")
	main.receipt_next()
	await secs(0.7)
	await shot("11_trade_day3_promotion")
	main.show_shop(true)
	await secs(0.5)
	await shot("12_trade_shop")
	main.show_title()
	await secs(0.5)
	await shot("13_trade_title_continue")
	_wipe()
	print("capture ", "done" if bad == 0 else "FAIL %d" % bad)
	quit(0 if bad == 0 else 1)
