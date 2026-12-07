extends SceneTree
## Plays the hotel's five days and the trade desk's three days through the real client UI
## flow with real animations (sped up), then checks job switching, save slots and resume.
## godot --path experiences/path-counter-game --script res://tests/playthrough_smoke.gd

const GameState = preload("res://scripts/game_state.gd")

## the good choice for every incident that is not a plain room or document pick
const GOOD := {
	"d1_nguyen_thuy": "void_on_pos", "d1_choi_sujeong": "honest_eta", "d2_lee_kangmin": "show_records",
	"d3_handover_audit": "report_now", "d3_drunk_oh": "step_in", "d3_jung_family": "walk_with_care",
	"d4_inspector_han": "open_report", "d4_group_crisis": "staged_rooms",
	"d5_staff_burnout": "rotate_shift", "d5_revenue_audit": "trace_memo", "d5_chairman_yoon": "plan_and_report",
	"t1_verbal_discount": "confirm_by_mail", "t1_choi_delay": "split_air", "t2_rachel_claim": "first_reply_pro",
	"t3_demurrage_audit": "match_invoice", "t3_rollover_emergency": "head_first_report", "t3_rachel_annual_contract": "staged_supply",
}
const SAVES := {"hotel": "user://smoke_save_hotel.json", "trade": "user://smoke_save_trade.json"}
const LEGACY := "user://smoke_legacy_save.json"

var main: Node
var fails := 0
var keyboard_baked := false


func _initialize() -> void:
	Engine.time_scale = 6.0
	for p in [SAVES.hotel, SAVES.trade, LEGACY]:
		if FileAccess.file_exists(p):
			DirAccess.remove_absolute(ProjectSettings.globalize_path(p))
	# a save from the one-slot days, written before the client starts, must become the hotel slot
	var legacy := FileAccess.open(LEGACY, FileAccess.WRITE)
	legacy.store_string(JSON.stringify({"version": 1, "phase": "brief", "day_index": 1, "stats": {"satisfaction": 60, "trust": 60, "mental": 70},
		"rp": 40, "owned": [], "flags": {"thuy_honest_refund": true}, "promoted": false, "floor_no": 2, "rank_title": "프런트 사원",
		"days_completed": 1, "campaign_done": false, "history": [{}]}))
	legacy.close()
	main = load("res://scenes/main.tscn").instantiate()
	main.save_paths = SAVES.duplicate()
	main.save_path = SAVES.hotel
	main.legacy_save_path = LEGACY
	root.add_child(main)
	create_timer(600.0, true, false, true).timeout.connect(func() -> void:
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
	print("  %s DAY %d  %s (%s)" % [main.job, day, g.name, g.kind])
	var good := str(GOOD.get(g.id, ""))
	match g.kind:
		"checkin", "vip_english":
			main.open_passport()
			main._passport_ok()
			await key_flow(str(g.correctRoom))
			if g.kind == "vip_english":
				await until(func() -> bool: return main.modal.visible, 20.0, "reply modal")
				check(main.modal_title.text == "마무리 한마디", "%s 키 전달 뒤 마무리 한마디 창이 열림" % g.name)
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
			main.do_choice(good)
		"radio_checkin":
			main.open_passport()
			main._passport_ok()
			main.open_radio()
			await until(func() -> bool: return main.gs.g.radio_done, 20.0, "radio dialog")
			main.do_choice(good)
			await until(func() -> bool: return main.gs.g.followup_ready and not main.busy, 30.0, "follow up")
			await key_flow(str(g.targetRoom))
		"revisit_echo":
			if main.gs.revisit_branch().has("pmsForm"):
				main.open_pms()
				check(main.modal_title.text == main._u("modalPms", "객실 모니터"), "재방문 서류 점검은 ERP 창에서")
			main.do_choice(str(main.gs.choices()[0].id))
		"pms_dispute":
			main.open_pms()
			main.do_choice(good)
		"cash_audit":
			main.open_pay()
			main.do_choice(good)
		"protect_rookie":
			main.open_talk()
			main.do_choice(good)
		"overbooking_climax":
			main.open_pms()
			main.close_modal()
			main.open_radio()
			await until(func() -> bool: return main.gs.g.radio_done, 20.0, "manager phone")
			main.do_choice(good)
	await until(func() -> bool: return main.resolved_ready, 40.0, "guest resolved")
	check(main.act_next.tooltip_text == main.act_next_lbl.text, "다음 버튼 이름이 글자와 같음 (%s)" % main.act_next_lbl.text)
	main.proceed()


func fresh_state(j: String):
	var gs = GameState.new()
	gs.load_data(main.JOBS[j].campaign, main.JOBS[j].upgrades)
	return gs


## Plays every day of the current job; returns after the final promotion card.
func play_campaign(buy_ids: Array) -> void:
	var days: int = main.gs.day_count()
	for day in range(1, days + 1):
		main.start_shift()
		for i in 3:
			await play_guest(day)
		await until(func() -> bool: return main.mode == "receipt", 40.0, "receipt")
		var s: Dictionary = main.last_summary
		print("  마감 %s DAY %d: %d건, 실수 %d, 차이 %d, RP +%d, 별 %.1f" % [main.job, s.day, s.served, s.mistakes, s.cash_diff, s.rp_earned, s.stars])
		check(s.mistakes == 0 and s.cash_diff == 0 and s.served == 3, "%s DAY %d 마감 실수 0, 차이 0원" % [main.job, day])
		var climax: bool = main._climax_guest().size() > 0
		if climax:
			var sd = GameState._read_json(main.save_path)
			check(typeof(sd) == TYPE_DICTIONARY and sd.get("phase", "") == "promotion", "%s DAY %d 마감 직후 저장 단계가 promotion" % [main.job, day])
			main.receipt_next()
			await process_frame
			check(main.mode == "promo" and main.gs.promoted_on(day), "%s DAY %d 승급 카드" % [main.job, day])
			# resume straight from the promotion card with a fresh state object
			main.show_title()
			await process_frame
			main.gs = fresh_state(main.job)
			main.continue_game()
			await process_frame
			check(main.mode == "promo" and main.gs.promoted_on(day), "%s DAY %d 승급 화면에서 이어하기" % [main.job, day])
			if day < days:
				check(not main.gs.campaign_done and main.screen.get_node_or_null("PromoButtons") != null, "중간 승급 뒤 다음 날로 이어짐")
				main.show_shop(false)
		else:
			main.receipt_next()
		if day < days:
			for id in buy_ids:
				if main.gs.can_buy(id).ok:
					main._buy(id, false)
			print("  구매: ", main.gs.owned)
			main.next_day()
			await until(func() -> bool: return main.mode == "brief", 10.0, "brief")


func _run() -> void:
	await process_frame
	# legacy single save moved into the hotel slot
	check(not FileAccess.file_exists(LEGACY) and FileAccess.file_exists(SAVES.hotel), "옛 save.json이 호텔 슬롯으로 옮겨짐")
	var moved = GameState._read_json(SAVES.hotel)
	check(typeof(moved) == TYPE_DICTIONARY and int(moved.get("day_index", -1)) == 1, "옮긴 저장 내용 그대로 (DAY 2 출근 전)")
	main.show_title()
	await process_frame
	check(main.screen.get_node_or_null("JobTabs") != null and main.screen.get_node("JobTabs").get_child_count() == 2, "타이틀에 직무 탭 두 개")
	check(main.job == "hotel" and main.dock_labels.passport.text == "여권 보기" and main.act_hint_lbl.text == "민지 쪽지", "호텔 독과 쪽지 이름")
	DirAccess.remove_absolute(ProjectSettings.globalize_path(SAVES.hotel))

	# ---------------------------------------------------------------- hotel, five days
	main.new_game()
	await play_campaign(["fast_encoder", "espresso_bar", "rookie_jihoon", "luxury_remodel", "vip_concierge_tablet", "executive_lounge_kit"])
	check(main.mode == "promo" and main.gs.campaign_done, "호텔 마지막 승급 화면")
	check(main.gs.floor_no == 4 and main.gs.rank_title == "총지배인" and main.gs.promo_days == [3, 5], "호텔 4층 총지배인, 승급 Day 3과 Day 5")
	var hotel_want := {"rp": main.gs.rp, "owned": main.gs.owned.duplicate(), "stats": main.gs.stats.duplicate(), "history": main.gs.history.size()}

	# ---------------------------------------------------------------- switch to trade
	main.show_title()
	await process_frame
	main.instant = true
	main._pick_job("trade")
	main.instant = false
	await process_frame
	check(main.job == "trade" and main.save_path == SAVES.trade and main.gs.job_id() == "trade-office", "무역 탭으로 직무와 저장 슬롯 전환")
	check(main.stage.job_theme == "trade" and main.stage.lighting_mode == "trade_morning", "무대가 무역 아침 오피스로 바뀜")
	check(main.dock_labels.passport.text == "선적 서류" and main.dock_labels.pms.text == "무역 ERP" and main.dock_labels.encoder.text == "승인 도장" and main.dock_labels.pay.text == "견적과 정산" and main.dock_labels.radio.text == "공장과 포워더", "도구 독 다섯 개 이름이 무역으로")
	check(main.act_hint_lbl.text == "강 팀장 쪽지" and main.gauge_names.satisfaction.text == "바이어 신뢰" and main.gauge_names.trust.text == "회사 실적", "쪽지와 지표 이름이 무역으로")
	check(main.stage.minji != null and main.stage.minji.char_key == "trade_lead_kang", "타이틀 옆자리는 강태훈 팀장")
	check(not FileAccess.file_exists(SAVES.trade), "무역 저장은 아직 없음 (호텔 저장과 따로)")
	main.new_game()
	await play_campaign(["erp_macro_sheet", "world_clock_dashboard", "junior_intern_support", "vip_sample_showroom"])
	check(main.mode == "promo" and main.gs.campaign_done and main.gs.floor_no == 3 and main.gs.rank_title == "해외영업 팀장", "무역 3층 해외영업 팀장 승급")
	var trade_want := {"rp": main.gs.rp, "owned": main.gs.owned.duplicate()}

	# ---------------------------------------------------------------- slots stay apart
	var hs = GameState._read_json(SAVES.hotel)
	var ts = GameState._read_json(SAVES.trade)
	check(str(hs.get("job", "")) == "hotel-front" and str(ts.get("job", "")) == "trade-office", "두 저장 파일에 각자 직무 표시")
	main.show_title()
	await process_frame
	main.instant = true
	main._pick_job("hotel")
	main.instant = false
	await process_frame
	main.gs = fresh_state("hotel")
	main.continue_game()
	await process_frame
	check(main.mode == "promo" and main.gs.rank_title == "총지배인" and main.gs.rp == hotel_want.rp and main.gs.owned == hotel_want.owned and main.gs.stats == hotel_want.stats and main.gs.history.size() == hotel_want.history, "호텔로 돌아오면 호텔 진행 그대로")
	main.show_shop(true)
	await process_frame
	check(main.screen.get_node_or_null("ShopScroll") != null, "호텔 상점 여섯 칸은 스크롤 목록")
	main.show_title()
	await process_frame
	main.instant = true
	main._pick_job("trade")
	main.instant = false
	await process_frame
	main.gs = fresh_state("trade")
	main.continue_game()
	await process_frame
	check(main.mode == "promo" and main.gs.rank_title == "해외영업 팀장" and main.gs.rp == trade_want.rp and main.gs.owned == trade_want.owned, "무역으로 돌아오면 무역 진행 그대로")

	# ---------------------------------------------------------------- restart dialog and notes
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
	main._restart()
	await process_frame
	check(main.mode == "brief" and main.gs.day_number() == 1 and FileAccess.file_exists(SAVES.hotel), "무역만 처음부터 다시, 호텔 저장은 남음")
	main._clear_notes()
	main.show_note("강 팀장", "같은 쪽지", 5.0)
	main.show_note("강 팀장", "같은 쪽지", 5.0)
	main.show_note("강 팀장", "다른 쪽지", 5.0)
	main.show_note("강 팀장", "다른 쪽지", 5.0)
	check(main.note_queue.size() == 1, "같은 쪽지는 겹쳐 쌓이지 않음")
	check(main.note_avatar_box.visible and main.note_avatar_tex.texture != null, "강 팀장 쪽지에 아바타")
	print("smoke ", "OK" if fails == 0 else "FAIL %d" % fails)
	for p in [SAVES.hotel, SAVES.trade, LEGACY]:
		if FileAccess.file_exists(p):
			DirAccess.remove_absolute(ProjectSettings.globalize_path(p))
	quit(0 if fails == 0 else 1)
