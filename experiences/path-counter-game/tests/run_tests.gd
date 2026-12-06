extends SceneTree
## Headless logic tests.
## godot --headless --path experiences/path-counter-game --script res://tests/run_tests.gd

const GameState = preload("res://scripts/game_state.gd")
const CAMPAIGN := "res://data/hotel_front_campaign.json"
const UPGRADES := "res://data/upgrades.json"

var passed := 0
var failed := 0
var section := ""
var groups_done := 0
const GROUPS := 14


func _initialize() -> void:
	print("== 프런트 데스크 헤드리스 시험 ==")
	# every group bumps groups_done as its very last line, so a group that stops on a script error is caught
	t_load()
	t_happy_path()
	t_wrong_rooms()
	t_room_turns_occupied()
	t_cash_trick()
	t_cash_receipt_branch()
	t_alt_branches()
	t_audit_gap_timeout()
	t_upgrades()
	t_patience()
	t_save_roundtrip()
	t_load_no_double_bonus()
	t_exposed_text()
	t_second_review_fixes()
	print("")
	if groups_done != GROUPS:
		failed += 1
		print("  실패  시험 묶음 %d개 중 %d개만 끝까지 돌았어요" % [GROUPS, groups_done])
	print("통과 %d, 실패 %d, 묶음 %d/%d" % [passed, failed, groups_done, GROUPS])
	quit(1 if failed > 0 else 0)


func sec(name: String) -> void:
	section = name
	print("\n[%s]" % name)


func ok(cond: bool, what: String) -> void:
	if cond:
		passed += 1
		print("  통과  ", what)
	else:
		failed += 1
		print("  실패  ", what)


func fresh() -> Object:
	var gs = GameState.new()
	gs.load_data(CAMPAIGN, UPGRADES)
	gs.new_game()
	return gs


## Same values after a JSON round trip (JSON turns every number into a float).
func same(a, b) -> bool:
	return JSON.stringify(JSON.parse_string(JSON.stringify(a))) == JSON.stringify(JSON.parse_string(JSON.stringify(b)))


## Every choose() in these tests must really go through.
func pick(gs, id: String) -> Dictionary:
	var r: Dictionary = gs.choose(id)
	ok(r.get("ok", false), "선택 %s 처리됨" % id)
	return r


func checkin(gs, room: String) -> Dictionary:
	gs.g.passport_seen = true
	gs.select_room(room)
	gs.encode_key()
	return gs.give_key()


# ------------------------------------------------------------------ tests

func t_load() -> void:
	sec("JSON 로드")
	var gs = GameState.new()
	ok(gs.load_data(CAMPAIGN, UPGRADES), "캠페인과 업그레이드 JSON을 읽음")
	ok(gs.day_count() == 3, "근무일 3일")
	var n := 0
	for d in gs.campaign.days:
		n += d.guests.size()
	ok(n == 9, "손님 9명")
	ok(gs.upgrades_data.upgrades.size() == 4, "업그레이드 4종")
	groups_done += 1


func play_day1_good(gs) -> void:
	var r: Dictionary = checkin(gs, "1205")
	ok(r.ok and r.code == "VC", "Day 1 김도현 1205 정답")
	gs.finish_guest()
	gs.g.passport_seen = true
	pick(gs, "void_on_pos")
	ok(gs.flags.get("thuy_honest_refund") == true, "Day 1 투이 단말기 취소, 정직 환불 플래그")
	gs.finish_guest()
	ok(gs.room("1202").status == "VD", "Day 1 1202는 처음에 VD")
	pick(gs, "honest_eta")
	ok(gs.g.pending_followup, "최수정 20분 안내 뒤 하우스키핑 대기")
	gs.complete_followup()
	ok(gs.room("1202").status == "VC", "무전 뒤 1202가 VC로 바뀜")
	ok(gs.needs_key(), "최수정에게 키를 구워야 함")
	var r3: Dictionary = checkin(gs, "1202")
	ok(r3.ok and gs.g.resolved, "1202 키 건네기 완료")
	ok(gs.finish_guest() == false, "Day 1 손님 셋 끝")


func t_happy_path() -> void:
	sec("Day 1~3 정상 경로와 3층 승급")
	var gs = fresh()
	play_day1_good(gs)
	var s1: Dictionary = gs.end_day()
	ok(s1.served == 3 and s1.mistakes == 0 and s1.cash_diff == 0, "Day 1 마감: 3명, 실수 0, 시재 0원")
	ok(s1.rp_earned == 45, "Day 1 RP 45 (실제 %d)" % s1.rp_earned)
	ok(s1.reviews.size() == 3 and s1.stars >= 4.9, "Day 1 후기 3건, 별 5개")
	ok(gs.buy("fast_encoder"), "고속 인코더 구매")
	ok(gs.advance_day() and gs.day_number() == 2, "Day 2 출근")
	# day 2
	var b: Dictionary = gs.revisit_branch()
	ok(b.key == "true" and b.gift == "iced_coffee", "투이 재방문 커피 선물 분기")
	pick(gs, "take_coffee")
	gs.finish_guest()
	gs.g.records_seen = true
	pick(gs, "show_records")
	gs.finish_guest()
	var r: Dictionary = checkin(gs, "1404")
	ok(r.ok and gs.g.awaiting_reply, "엠마 1404 트윈 정답, 마무리 응대 대기")
	ok(gs.reply("natural_en").ok and gs.g.resolved, "엠마 마무리 영어 응대")
	gs.finish_guest()
	var s2: Dictionary = gs.end_day()
	ok(s2.mistakes == 0 and s2.cash_diff == 0, "Day 2 마감 실수 0, 시재 0원")
	ok(gs.buy("rookie_jihoon"), "지훈 합류 구매 (Day 2 마감 뒤 열림)")
	gs.advance_day()
	ok(gs.day_number() == 3 and gs.jihoon_on_shift(), "Day 3 지훈이 근무 시작부터 옆자리")
	var a: Dictionary = pick(gs, "report_now")
	ok(a.has("clue") and a.clue.find("1308") >= 0, "시재 지금 보고, 1308 조식 환불 단서 공개")
	gs.finish_guest()
	pick(gs, "step_in")
	ok(gs.flags.get("jihoon_protected") == true, "신입 지훈 막아 주기")
	gs.finish_guest()
	var fam: Dictionary = gs.guest()
	ok(int(fam.passport.nights) == 2 and fam.passport.roomType == "디럭스 트윈", "정해진 가족 예약은 디럭스 트윈 2박")
	ok(str(fam.partnerHotel.label).begins_with("차로 7분 거리"), "제휴 호텔은 차로 7분 거리")
	var bad: Dictionary = gs.choose("walk_with_care")
	ok(not bad.ok and bad.error == "need_radio", "무전 승인 전에는 제휴 호텔 안내 불가")
	gs.g.radio_done = true
	var p: Dictionary = pick(gs, "walk_with_care")
	ok(p.promoted and str(p.choice.followLine).begins_with("내일 둘째 날은 주니어 스위트로 올려서 준비해 둘게요."), "제휴 호텔 안내 성공, 내일은 주니어 스위트")
	ok(gs.promoted and gs.floor_no == 3 and gs.rank_title == "당직지배인", "3층 당직지배인 승급")
	gs.finish_guest()
	var s3: Dictionary = gs.end_day()
	ok(s3.cash_diff == 0 and s3.cash_logged == -15000, "Day 3 시재 차이 0원, 택시비는 회사 처리로 따로 적음")
	ok(s3.reviews.size() == 2 and s3.shift_logs.size() == 1, "Day 3 후기 2건과 인계 기록")
	ok(gs.advance_day() == false and gs.campaign_done, "캠페인 끝")
	groups_done += 1


func t_wrong_rooms() -> void:
	sec("Day 1 잘못된 방 페널티")
	var cases := {"1202": "VD", "1201": "OC", "1203": "OD", "1206": "OOO", "1204": "wrong_type"}
	for room in cases.keys():
		var gs = fresh()
		var before: Dictionary = gs.stats.duplicate()
		var r: Dictionary = checkin(gs, room)
		var code: String = cases[room]
		var pen: Dictionary = gs.guest().wrongRoomFeedback[code].penalty
		ok(not r.ok and r.code == code, "%s호를 주면 %s 판정" % [room, code])
		var match_all := true
		for k in ["satisfaction", "trust", "mental"]:
			if int(gs.stats[k]) != clampi(int(before[k]) + int(pen[k]), 0, 100):
				match_all = false
		ok(match_all, "%s 페널티 수치 차감" % code)
		ok(gs.day_log.mistakes == 1 and gs.day_log.reviews.size() == 1 and int(gs.day_log.reviews[0].stars) == 1, "%s 실수 1건과 별 하나 후기" % code)
		ok(not gs.g.resolved and gs.g.selected_room == "", "%s 뒤 손님은 남고 방을 다시 고름" % code)
		ok(gs.room(room).status == ("VC" if code == "wrong_type" else code), "%s 잘못 준 방의 상태는 그대로" % code)
		var r2: Dictionary = checkin(gs, "1205")
		ok(r2.ok and r2.recovered and gs.g.resolved, "%s 뒤 1205로 재발급해 수습" % code)
		ok(gs.day_log.reviews.size() == 1, "%s 수습해도 별 하나 후기는 남음" % code)
	groups_done += 1


func vc_rooms_of(gs, type: String) -> Array:
	var out := []
	for r in gs.rooms:
		if r.status == "VC" and r.type == type:
			out.append(r.number)
	return out


func t_room_turns_occupied() -> void:
	sec("키를 건넨 방은 바로 투숙 중")
	var gs = fresh()
	ok(gs.room("1205").status == "VC", "체크인 전 1205는 VC")
	checkin(gs, "1205")
	ok(gs.room("1205").status == "OC" and gs.room("1205").statusKo == "투숙 중, 방금 입실", "김도현 체크인 직후 1205는 OC, 방금 입실")
	ok(gs.room_code_for("1205", gs.campaign.days[0].guests[2]) == "OC", "다음 손님 기준으로도 1205는 OC 판정")
	gs.finish_guest()
	pick(gs, "void_on_pos")
	gs.finish_guest()
	ok(vc_rooms_of(gs, "스탠다드 더블").is_empty(), "최수정 차례 시작에는 VC 스탠다드 더블이 없음 (1202는 청소 전)")
	pick(gs, "honest_eta")
	gs.complete_followup()
	ok(vc_rooms_of(gs, "스탠다드 더블") == ["1202"], "하우스키핑 뒤 VC 스탠다드 더블은 1202 하나뿐")
	var bad: Dictionary = checkin(gs, "1205")
	ok(not bad.ok and bad.code == "OC", "최수정에게 1205를 주면 투숙 중 방(OC)으로 걸림")
	var good: Dictionary = checkin(gs, "1202")
	ok(good.ok and gs.room("1202").status == "OC", "1202를 건네면 1202도 OC")
	groups_done += 1


func t_cash_trick() -> void:
	sec("Day 1 금고 현금 꼼수와 Day 2 분기")
	var gs = fresh()
	checkin(gs, "1205")
	gs.finish_guest()
	var c: Dictionary = pick(gs, "cash_from_box")
	ok(gs.flags.get("thuy_cash_unlogged") == true and gs.flags.get("thuy_honest_refund") == false, "현금 꼼수 플래그")
	ok(str(c.choice.minjiLine).find("전표도 없이 금고에서 18만 원") >= 0, "민지는 전표 없이 금고에서 빠진 18만 원을 짚음")
	ok(gs.cash_diff_today() == -180000, "Day 1 시재 -180,000원")
	gs.finish_guest()
	pick(gs, "honest_eta")
	gs.complete_followup()
	checkin(gs, "1202")
	gs.finish_guest()
	var s: Dictionary = gs.end_day()
	ok(s.cash_diff == -180000, "Day 1 마감 영수증 시재 -180,000원")
	gs.advance_day()
	ok(gs.cash_diff_today() == -180000, "Day 2 시작 시재 -180,000원 이월")
	var b: Dictionary = gs.revisit_branch()
	ok(b.key == "false", "투이 재방문이 미처리 분기로 감")
	ok(b.openingLine.begins_with("어제 현금으로 18만 원 받긴 했는데"), "현금 꼼수 전용 첫마디")
	ok(b.minjiLine.begins_with("어제 전표 없이 현금 빼 줬구나"), "민지가 현금 반환 전표를 쓰라고 함")
	var ids := []
	for ch in gs.choices():
		ids.append(ch.id)
	ok(ids == ["log_cash_receipt", "pass_to_card"], "현금 꼼수 분기 전용 선택지 두 개 (%s)" % str(ids))
	ok(gs.choices_for_tools(["pms"]).size() == 1 and gs.choices_for_tools(["talk_only"]).size() == 1, "전표는 모니터, 카드사 떠넘기기는 말로 대응")
	ok(not gs.choose("own_it").ok, "카드 환불 요청 선택지는 이 분기에 없음 (이중 환불 방지)")
	groups_done += 1


func t_cash_receipt_branch() -> void:
	sec("Day 2 현금 반환 전표로 금고 정리")
	var gs = cash_day2()
	var trust := int(gs.stats.trust)
	var rp0: int = gs.rp
	var o: Dictionary = pick(gs, "log_cash_receipt")
	ok(o.get("carry_resolved", false) and gs.carry_resolved, "전표를 쓰면 어제 이월분 해소")
	ok(gs.cash_diff_today() == 0, "전표 정리 뒤 시재 0원")
	ok(int(gs.stats.trust) == trust + 4 and gs.rp == rp0 + 5, "믿음 +4, RP +5")
	ok(o.choice.has("followLine") and str(o.choice.followLine).find("영수증 확인서") >= 0, "손님께 영수증 확인서를 드림")
	# pass the buck: the gap stays and the guest is angry
	var gs2 = cash_day2()
	var p: Dictionary = pick(gs2, "pass_to_card")
	ok(p.choice.guestFace == "angry" and not gs2.carry_resolved, "카드사로 떠넘기면 손님 분노, 이월 미해소")
	ok(gs2.cash_diff_today() == -180000, "카드사로 넘기면 시재 구멍이 그대로")
	# day 1 talk_later still goes to the card refund request
	var gs3 = fresh()
	checkin(gs3, "1205"); gs3.finish_guest()
	pick(gs3, "talk_later"); gs3.finish_guest()
	pick(gs3, "cold_refusal"); gs3.finish_guest()
	gs3.end_day(); gs3.advance_day()
	var own: Dictionary = pick(gs3, "own_it")
	ok(str(own.choice.say) == "어제 처리는 제가 잘못했어요. 환불 요청 지금 바로 올릴게요.", "안 돌려준 경우는 카드 환불 요청")
	ok(gs3.cash_diff_today() == 0, "안 돌려준 경우 금고는 처음부터 맞음")
	groups_done += 1


func cash_day2():
	var gs = fresh()
	checkin(gs, "1205"); gs.finish_guest()
	pick(gs, "cash_from_box"); gs.finish_guest()
	pick(gs, "cold_refusal"); gs.finish_guest()
	gs.end_day(); gs.advance_day()
	return gs


func t_alt_branches() -> void:
	sec("다른 선택 분기")
	var gs = fresh()
	checkin(gs, "1205"); gs.finish_guest()
	pick(gs, "talk_later"); gs.finish_guest()
	pick(gs, "rushed_promise")
	ok(gs.g.resolved and not gs.g.pending_followup, "10분 약속은 바로 끝나고 키 굽기 없음")
	gs.finish_guest(); gs.end_day(); gs.advance_day()
	var b: Dictionary = gs.revisit_branch()
	ok(b.key == "false" and b.openingLine.find("두 번") >= 0, "나중에 연락 분기는 명세서 대사")
	ok(b.minjiLine.find("환불 요청서") >= 0, "현금 꼼수가 아니면 환불 요청서 대사")
	pick(gs, "own_it"); gs.finish_guest()
	pick(gs, "waive_fee"); gs.finish_guest()
	var r: Dictionary = checkin(gs, "1401")
	ok(not r.ok and r.code == "wrong_type", "엠마에게 자동 배정 1401 더블을 주면 타입 불일치")
	checkin(gs, "1404")
	gs.reply("korean_only"); gs.finish_guest(); gs.end_day(); gs.advance_day()
	pick(gs, "pass_down")
	ok(gs.cash_diff_today() == -30000, "아침조로 넘기면 시재 -30,000원")
	gs.finish_guest()
	ok(gs.jihoon_in_scene(), "오성택 사건에서 지훈이 합류")
	pick(gs, "suite_promise")
	ok(gs.flags.get("suite_overpromise") == true, "스위트 약속 플래그")
	gs.finish_guest()
	ok(not gs.jihoon_on_shift() and gs.jihoon_in_scene(), "한 번 합류한 지훈은 남은 야간 근무 내내 옆자리")
	var f: Dictionary = pick(gs, "first_come")
	ok(not f.promoted and not gs.promoted and gs.floor_no == 2, "선착순 거절은 승급 없음")
	groups_done += 1


func t_audit_gap_timeout() -> void:
	sec("Day 3 시재 감사 시간 초과")
	var gs = fresh()
	gs.day_index = 2
	gs.start_day()
	ok(gs.cash_diff_today() == -30000, "Day 3 인계 시작부터 시재 -30,000원")
	var ev: Array = gs.tick_patience(500.0, false)
	ok(ev.has("timeout"), "송한결 인내심이 다 닳음")
	ok(gs.cash_diff_today() == -30000, "시간이 넘어가도 -30,000원은 사라지지 않음")
	gs.finish_guest()
	gs.finish_guest()
	gs.finish_guest()
	ok(int(gs.end_day().cash_diff) == -30000, "아무도 맞추지 않으면 마감 영수증도 -30,000원")
	var gs2 = fresh()
	gs2.day_index = 2
	gs2.start_day()
	gs2.tick_patience(500.0, false)
	pick(gs2, "report_now")
	ok(gs2.cash_diff_today() == 0, "늦게라도 전표 누락을 찾아 보완하면 0원")
	groups_done += 1


func t_upgrades() -> void:
	sec("업그레이드 구매와 효과")
	var gs = fresh()
	ok(not gs.can_buy("fast_encoder").ok and gs.can_buy("fast_encoder").reason == "locked", "Day 1 마감 전에는 잠김")
	play_day1_good(gs)
	gs.end_day()
	ok(gs.can_buy("luxury_remodel").reason == "locked", "리모델링은 Day 2 마감부터")
	gs.rp = 30
	ok(not gs.buy("fast_encoder") and gs.can_buy("fast_encoder").reason == "rp", "RP 모자라면 못 삼")
	gs.rp = 200
	ok(is_equal_approx(gs.encode_time(), 0.8), "기본 키 굽기 0.8초")
	ok(gs.buy("fast_encoder") and is_equal_approx(gs.encode_time(), 0.4), "고속 인코더 0.4초")
	ok(gs.rp == 165, "RP 35 차감")
	ok(not gs.buy("fast_encoder"), "같은 업그레이드 두 번은 안 삼")
	ok(gs.buy("espresso_bar") and is_equal_approx(gs.patience_multiplier(), 0.75), "에스프레소 바 인내심 0.75배")
	gs.advance_day()
	gs.end_day()
	ok(gs.buy("luxury_remodel"), "리모델링 구매")
	ok(gs.buy("rookie_jihoon"), "지훈 구매")
	gs.advance_day()
	ok(gs.guest().kind == "cash_audit", "Day 3 첫 손님")
	ok(is_equal_approx(gs.patience_multiplier(), 0.75 * 0.8), "지훈이 있으면 대기 압박 0.8배 더")
	var before := int(gs.stats.satisfaction)
	gs.begin_guest()
	ok(int(gs.stats.satisfaction) == min(100, before + 2), "리모델링 뒤 손님마다 기분 +2")
	groups_done += 1


func t_patience() -> void:
	sec("인내심 게이지")
	var gs = fresh()
	var ev: Array = gs.tick_patience(30.0, false)
	ok(ev.has("at50") and not ev.has("at80"), "55초 손님 30초에 50% 대사")
	ev = gs.tick_patience(15.0, true)
	ok(ev.is_empty(), "도구 창이 열려 있으면 느리게 흐름")
	ev = gs.tick_patience(15.0, false)
	ok(ev.has("at80"), "80% 대사")
	var s := int(gs.stats.satisfaction)
	ev = gs.tick_patience(20.0, false)
	ok(ev.has("timeout") and int(gs.stats.satisfaction) == s - 6, "다 닳으면 기분 -6 한 번")
	ok(gs.tick_patience(20.0, false).is_empty(), "한 번만 깎임")
	groups_done += 1


func t_save_roundtrip() -> void:
	sec("저장과 불러오기")
	var gs = fresh()
	checkin(gs, "1206")
	checkin(gs, "1205"); gs.finish_guest()
	pick(gs, "cash_from_box"); gs.finish_guest()
	pick(gs, "honest_eta"); gs.complete_followup(); checkin(gs, "1202"); gs.finish_guest()
	gs.end_day()
	gs.rp += 100
	gs.buy("espresso_bar")
	gs.advance_day()
	var path := "user://test_save.json"
	ok(gs.save_to(path, "brief"), "저장 파일 쓰기")
	var gs2 = GameState.new()
	gs2.load_data(CAMPAIGN, UPGRADES)
	var d: Dictionary = gs2.load_from(path)
	ok(not d.is_empty() and d.phase == "brief", "저장 파일 읽기")
	ok(gs2.day_number() == 2 and gs2.rp == gs.rp and gs2.owned == gs.owned, "날짜, RP, 업그레이드 같음")
	ok(gs2.stats == gs.stats, "지표 같음")
	ok(gs2.flags.get("thuy_cash_unlogged") == true and gs2.cash_diff_today() == -180000, "플래그와 시재 이월까지 같음")
	ok(gs2.history.size() == 1 and int(gs2.history[0].cash_diff) == -180000, "지난 마감 기록 같음")
	DirAccess.remove_absolute(ProjectSettings.globalize_path(path))
	groups_done += 1


func t_load_no_double_bonus() -> void:
	sec("리모델링 뒤 불러오기에서 보너스 두 번 안 줌")
	var gs = fresh()
	play_day1_good(gs)
	gs.end_day()
	gs.advance_day()
	pick(gs, "take_coffee"); gs.finish_guest()
	pick(gs, "show_records"); gs.finish_guest()
	checkin(gs, "1404"); gs.reply("natural_en"); gs.finish_guest()
	gs.end_day()
	gs.rp = 300
	ok(gs.buy("luxury_remodel"), "리모델링 구매")
	var path := "user://test_save_bonus.json"
	# a shop save, then reload: stats must not pick up another +2
	gs.stats.satisfaction = 60
	ok(gs.save_to(path, "shop"), "상점에서 저장")
	var a = GameState.new()
	a.load_data(CAMPAIGN, UPGRADES)
	a.load_from(path)
	ok(int(a.stats.satisfaction) == 60, "상점 저장을 불러와도 기분 60 그대로 (실제 %d)" % int(a.stats.satisfaction))
	ok(a.rp == gs.rp and a.flags == gs.flags and a.owned == gs.owned and a.history.size() == 2 and same(a.history, gs.history), "RP, 플래그, 업그레이드, 지난 기록 그대로")
	# next morning: the bonus is applied exactly once
	ok(gs.advance_day(), "Day 3 출근")
	ok(int(gs.stats.satisfaction) == 62, "Day 3 첫 손님 도착 보너스 한 번 (+2)")
	ok(gs.save_to(path, "brief"), "아침 브리핑 전 저장")
	var b = GameState.new()
	b.load_data(CAMPAIGN, UPGRADES)
	b.load_from(path)
	ok(b.stats == gs.stats and int(b.stats.satisfaction) == 62, "브리핑 저장을 불러와도 62 그대로 (실제 %d)" % int(b.stats.satisfaction))
	ok(b.rp == gs.rp and b.flags == gs.flags and b.owned == gs.owned and b.history.size() == 2 and same(b.history, gs.history), "불러온 뒤 RP, 플래그, 업그레이드, 지난 기록 같음")
	ok(b.day_log.audit_gap == -30000 and b.guest().kind == "cash_audit", "불러온 Day 3도 첫 손님과 시재 차이부터")
	b.begin_guest()
	ok(int(b.stats.satisfaction) == 64, "불러온 뒤 다음 손님부터는 보너스 정상")
	DirAccess.remove_absolute(ProjectSettings.globalize_path(path))
	groups_done += 1


func t_exposed_text() -> void:
	sec("노출 문구 점검")
	var banned := ["추천", "적합", "합격", "검증", "보장", "점수", "등급"]
	var brands := RegEx.create_from_string("(?i)롯데|신라|힐튼|메리어트|하얏트|노보텔|이비스|조선|워커힐|인터컨티넨탈|포시즌|야놀자|여기어때|아고다|부킹닷컴|에어비앤비|트립닷컴|익스피디아|네이버|카카오|OPERA|WINGS|hilton|marriott|hyatt|agoda|booking\\.com|airbnb")
	var contact := RegEx.create_from_string("[\\w.+-]+@[\\w-]+\\.[\\w.]+|\\b0\\d{1,2}-\\d{3,4}-\\d{4}\\b|\\b01[016789]\\d{7,8}\\b")
	var marks := RegEx.create_from_string("[\\x{00B7}\\x{3186}\\x{30FB}\\x{2014}\\x{2013}\\x{2015}]")
	var files := ["res://data/hotel_front_campaign.json", "res://data/upgrades.json", "res://project.godot"]
	for dir in ["res://scripts", "res://shaders"]:
		for f in DirAccess.get_files_at(dir):
			if f.ends_with(".gd") or f.ends_with(".gdshader"):
				files.append(dir + "/" + f)
	var hits := 0
	for path in files:
		var t := FileAccess.get_file_as_string(path)
		for w in banned:
			if t.find(w) >= 0:
				hits += 1
				print("    걸림 ", path, " 금지 낱말 ", w)
		var m := brands.search(t)
		if m:
			hits += 1
			print("    걸림 ", path, " 상호 ", m.get_string())
		m = contact.search(t)
		if m:
			hits += 1
			print("    걸림 ", path, " 연락처 ", m.get_string())
		m = marks.search(t)
		if m:
			hits += 1
			print("    걸림 ", path, " 가운뎃점이나 줄표 ", m.get_string())
	ok(files.size() >= 8, "점검한 파일 %d개 (데이터, 스크립트, 셰이더)" % files.size())
	ok(hits == 0, "금지 낱말, 상호, 연락처, 가운뎃점, 줄표 0건")
	groups_done += 1


func t_second_review_fixes() -> void:
	sec("2차 재검수 마감: 힌트 분기, 인내심 대사, 후기 1건, 객실 메모")
	# Day 2 Thuy: hint and patience lines follow yesterday's choice
	var gs = fresh()
	play_day1_good(gs)
	gs.end_day(); gs.advance_day()
	ok(gs.hint_text().begins_with("어제 잘 처리해서 커피 사 온 거야"), "정직 환불 다음 날 투이 힌트는 커피 받기")
	ok(gs.patience_line("at50") == "아이스라 얼음 녹기 전에 드셔야 하는데요." and gs.patience_line("at80") == "바쁘시면 여기 카운터에 두고 갈게요!", "커피 분기 인내심 대사는 따뜻한 말")
	ok(gs.patience_warm(), "커피 분기는 기다려도 화난 얼굴로 바뀌지 않음")
	var gc = cash_day2()
	ok(gc.hint_text().begins_with("어제 전표 없이 현금을 먼저 내줬잖아"), "현금 꼼수 다음 날 투이 힌트는 전표와 확인서")
	ok(gc.patience_line("at80") == "됐어요, 그냥 본사에 전화할게요." and not gc.patience_warm(), "미처리 분기는 원래 불만 대사")
	var gt = fresh()
	checkin(gt, "1205"); gt.finish_guest()
	pick(gt, "talk_later"); gt.finish_guest()
	pick(gt, "cold_refusal"); gt.finish_guest()
	gt.end_day(); gt.advance_day()
	ok(gt.hint_text().begins_with("어제 일이 꼬였으면"), "플래그가 없으면 기본 힌트")
	# Emma: patience stops once the key is in her hand and she is replying
	pick(gs, "take_coffee"); gs.finish_guest()
	pick(gs, "waive_fee"); gs.finish_guest()
	checkin(gs, "1404")
	ok(gs.g.awaiting_reply, "엠마에게 키를 건네면 대답을 기다림")
	ok(gs.tick_patience(500.0, false).is_empty() and not gs.g.timed_out, "대답 기다리는 동안 인내심이 줄지 않음")
	ok(str(gs.room("1404").note) == "방금 체크인 완료", "키를 건넨 방 메모가 방금 체크인 완료로 바뀜")
	# Choi Sujeong: radio review, then two wrong rooms still leave one 1-star review
	var gr = fresh()
	checkin(gr, "1205"); gr.finish_guest()
	pick(gr, "void_on_pos"); gr.finish_guest()
	var before: int = gr.day_log.reviews.size()
	pick(gr, "honest_eta")
	gr.complete_followup()
	ok(str(gr.room("1202").note) == "하우스키핑 방금 정비 완료", "정비 끝난 1202 메모가 함께 바뀜")
	checkin(gr, "1205")
	checkin(gr, "1203")
	var mine := 0
	var stars := -1
	for rv in gr.day_log.reviews:
		if str(rv.get("guest_id", "")) == "d1_choi_sujeong":
			mine += 1
			stars = int(rv.stars)
	ok(gr.day_log.reviews.size() == before + 1 and mine == 1, "최수정 후기는 오답을 두 번 받아도 1건")
	ok(stars == 1, "실수한 손님의 후기는 별 하나가 남음")
	checkin(gr, "1202")
	ok(gr.g.resolved and gr.day_log.reviews.size() == before + 1, "맞는 방으로 수습해도 후기는 그대로 1건")
	var s1: Dictionary = gr.end_day()
	ok(s1.reviews.size() == 3, "Day 1 영수증 후기 3건 (손님당 1건)")
	# campaign data is not mutated by the guest_id tag
	ok(not gr.campaign.days[0].guests[0].correctFeedback.review.has("guest_id"), "원본 후기 데이터는 그대로")
	groups_done += 1
