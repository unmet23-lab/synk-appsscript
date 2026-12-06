extends SceneTree
## Plays all three days through the real client UI flow with real animations (sped up).
## godot --headless --path experiences/path-counter-game --script res://tests/playthrough_smoke.gd

var main: Node
var fails := 0
var keyboard_baked := false


func _initialize() -> void:
	Engine.time_scale = 6.0
	main = load("res://scenes/main.tscn").instantiate()
	main.save_path = "user://smoke_save.json"
	root.add_child(main)
	create_timer(240.0, true, false, true).timeout.connect(func() -> void:
		print("smoke watchdog: timed out at ", main.dbg_frames_hint())
		quit(2))
	_run()


func check(cond: bool, what: String) -> void:
	if cond:
		print("  확인  ", what)
	else:
		fails += 1
		print("  실패  ", what)


func until(cond: Callable, limit := 40.0, what := "") -> bool:
	var t0 := Time.get_ticks_msec()
	while not cond.call():
		await process_frame
		if (Time.get_ticks_msec() - t0) / 1000.0 > limit:
			print("  stuck waiting for ", what, " state=", main.dbg_frames_hint())
			fails += 1
			return false
	return true


func ready_at_counter() -> bool:
	return main.mode == "play" and main.at_counter and not main.busy


func key_flow(room: String) -> void:
	main.open_pms()
	main._pms_pick(room)
	main._pms_confirm()
	main.open_encoder()
	if not keyboard_baked:
		# first key of the run is baked with Enter held down, like a keyboard player would
		keyboard_baked = true
		var hold: Control = main.enc_hold_btn
		check(hold.focus_mode == Control.FOCUS_ALL and hold.tooltip_text == "꾹 눌러 키 굽기", "키 굽기 버튼에 포커스와 이름이 있음")
		hold.grab_focus()
		await process_frame
		var down := InputEventKey.new()
		down.keycode = KEY_ENTER
		down.physical_keycode = KEY_ENTER
		down.pressed = true
		Input.parse_input_event(down)
		await until(func() -> bool: return main.gs.g.key_ready, 10.0, "key encode by Enter")
		var up := down.duplicate()
		up.pressed = false
		Input.parse_input_event(up)
		await process_frame
		check(main.gs.g.key_ready, "Enter를 누르고 있으면 키가 구워짐")
	else:
		main._encode_start()
		await until(func() -> bool: return main.gs.g.key_ready, 10.0, "key encode")
	main._give_key()


func play_guest(day: int) -> void:
	await until(ready_at_counter, 40.0, "guest at counter")
	var g: Dictionary = main.gs.guest()
	print("  DAY %d  %s (%s)" % [day, g.name, g.kind])
	match g.kind:
		"checkin", "vip_english":
			main.open_passport()
			main._passport_ok()
			await key_flow(str(g.correctRoom))
			if g.kind == "vip_english":
				await until(func() -> bool: return main.modal.visible, 20.0, "reply modal")
				check(main.modal_title.text == "마무리 한마디", "엠마 키 전달 뒤 마무리 한마디 창이 열림")
				# closing it by mistake must not lock the guest at the counter
				main.close_modal()
				await process_frame
				check(not main.modal.visible and main.act_talk.visible and main.act_talk_lbl.text == "마무리 한마디", "창을 닫아도 아래 버튼이 마무리 한마디로 남음")
				main.open_talk()
				await process_frame
				check(main.modal.visible and main.modal_title.text == "마무리 한마디", "마무리 한마디 버튼으로 창을 다시 엶")
				main._do_reply("natural_en")
		"pos_conflict":
			main.open_passport()
			main._passport_ok()
			main.open_pay()
			main.do_choice("void_on_pos")
		"radio_checkin":
			main.open_passport()
			main._passport_ok()
			main.open_radio()
			await until(func() -> bool: return main.gs.g.radio_done, 20.0, "radio dialog")
			main.do_choice("honest_eta")
			await until(func() -> bool: return main.gs.g.followup_ready and not main.busy, 30.0, "housekeeping follow up")
			await key_flow("1202")
		"revisit_echo":
			main.do_choice(str(main.gs.choices()[0].id))
		"pms_dispute":
			main.open_pms()
			main.do_choice("show_records")
		"cash_audit":
			main.open_pay()
			main.do_choice("report_now")
		"protect_rookie":
			main.open_talk()
			main.do_choice("step_in")
		"overbooking_climax":
			main.open_pms()
			main.close_modal()
			main.open_radio()
			await until(func() -> bool: return main.gs.g.radio_done, 20.0, "manager phone")
			main.do_choice("walk_with_care")
	await until(func() -> bool: return main.resolved_ready, 40.0, "guest resolved")
	check(main.act_next.tooltip_text == main.act_next_lbl.text, "다음 버튼 이름이 글자와 같음 (%s)" % main.act_next_lbl.text)
	main.proceed()


func _run() -> void:
	await process_frame
	if FileAccess.file_exists(main.save_path):
		DirAccess.remove_absolute(ProjectSettings.globalize_path(main.save_path))
	main.new_game()
	for day in [1, 2, 3]:
		main.start_shift()
		for i in 3:
			await play_guest(day)
		await until(func() -> bool: return main.mode == "receipt", 40.0, "receipt")
		var s: Dictionary = main.last_summary
		print("  마감 DAY %d: 손님 %d, 실수 %d, 시재 %d, RP +%d, 별 %.1f" % [s.day, s.served, s.mistakes, s.cash_diff, s.rp_earned, s.stars])
		if s.mistakes != 0 or s.cash_diff != 0 or s.served != 3:
			fails += 1
		if day == 3:
			# closing day 3 saves onto the promotion card, so a resume skips the shop
			var sd = load("res://scripts/game_state.gd")._read_json(main.save_path)
			check(typeof(sd) == TYPE_DICTIONARY and sd.get("phase", "") == "promotion", "DAY 3 마감 직후 저장 단계가 promotion")
			main.show_title()
			await process_frame
			main.gs = load("res://scripts/game_state.gd").new()
			main.gs.load_data("res://data/hotel_front_campaign.json", "res://data/upgrades.json")
			main.continue_game()
			await process_frame
			check(main.mode == "promo" and main.gs.campaign_done and main.gs.promoted, "DAY 3 마감 직후 재개하면 승급 화면으로 복원")
		else:
			main.receipt_next()
		if day < 3:
			for id in ["fast_encoder", "espresso_bar", "rookie_jihoon", "luxury_remodel"]:
				if main.gs.can_buy(id).ok:
					main._buy(id, false)
			print("  구매: ", main.gs.owned)
			main.next_day()
			await until(func() -> bool: return main.mode == "brief", 10.0, "brief")
	if main.mode != "promo" or not main.gs.promoted:
		print("  승급 화면이 아님: ", main.mode)
		fails += 1
	var want := {"day": main.gs.day_number(), "rp": main.gs.rp, "promoted": main.gs.promoted, "floor": main.gs.floor_no,
		"rank": main.gs.rank_title, "owned": main.gs.owned.duplicate(), "stats": main.gs.stats.duplicate(), "history": main.gs.history.size()}
	main.show_shop(true)
	await process_frame
	main.show_title()
	await process_frame
	# continue from save: a fresh state object proves the values come from the file
	main.gs = load("res://scripts/game_state.gd").new()
	main.gs.load_data("res://data/hotel_front_campaign.json", "res://data/upgrades.json")
	main.continue_game()
	await process_frame
	print("  이어하기 뒤 화면: ", main.mode)
	check(main.mode != "title", "이어하기 뒤 첫 화면에 머물지 않음")
	check(main.mode == "promo", "승급 결과 화면으로 이어짐")
	check(main.gs.day_number() == want.day and main.gs.rp == want.rp, "날짜 DAY %d, RP %d 유지" % [want.day, want.rp])
	check(main.gs.promoted == want.promoted and main.gs.floor_no == want.floor and main.gs.rank_title == want.rank, "승급 상태 %d층 %s 유지" % [want.floor, want.rank])
	check(main.gs.owned == want.owned and main.gs.stats == want.stats and main.gs.history.size() == want.history, "업그레이드, 지표, 마감 기록 유지")
	# a fresh start asks once before wiping the save
	main.show_title()
	await process_frame
	main._ask_restart()
	main._ask_restart()
	await process_frame
	var dlg: Node = main.screen.get_node_or_null("ConfirmRestart")
	check(dlg != null and FileAccess.file_exists(main.save_path), "처음부터 다시 전에 확인 창이 뜨고 저장은 그대로")
	var n_dlg := 0
	for ch in main.screen.get_children():
		if str(ch.name).begins_with("ConfirmRestart"):
			n_dlg += 1
	check(n_dlg == 1, "두 번 눌러도 확인 창은 하나")
	var fo: Control = main.get_viewport().gui_get_focus_owner()
	check(fo != null and dlg != null and dlg.is_ancestor_of(fo) and fo.tooltip_text == "취소", "확인 창이 열리면 취소에 포커스")
	var behind_ok := true
	for c in main.screen.find_children("*", "Control", true, false):
		if not dlg.is_ancestor_of(c) and c != dlg and (c as Control).focus_mode != Control.FOCUS_NONE:
			behind_ok = false
	check(behind_ok, "확인 창 뒤쪽 버튼은 포커스를 받지 않음")
	# note dedupe: the same note twice in a row is shown once
	main._clear_notes()
	main.show_note("민지", "같은 쪽지", 5.0)
	main.show_note("민지", "같은 쪽지", 5.0)
	main.show_note("민지", "다른 쪽지", 5.0)
	main.show_note("민지", "다른 쪽지", 5.0)
	check(main.note_queue.size() == 1, "같은 쪽지는 겹쳐 쌓이지 않음")
	print("smoke ", "OK" if fails == 0 else "FAIL %d" % fails)
	DirAccess.remove_absolute(ProjectSettings.globalize_path(main.save_path))
	quit(0 if fails == 0 else 1)
