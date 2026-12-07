extends SceneTree
## Headless logic tests.
## godot --headless --path experiences/path-counter-game --script res://tests/run_tests.gd

const GameState = preload("res://scripts/game_state.gd")
const Char25D = preload("res://scripts/pixar_character_25d.gd")
const Stage = preload("res://scripts/lobby_stage_25d.gd")
const CAMPAIGN := "res://data/hotel_front_campaign.json"
const UPGRADES := "res://data/upgrades.json"
const TRADE := "res://data/trade_office_campaign.json"
const TRADE_UP := "res://data/trade_upgrades.json"

var passed := 0
var failed := 0
var section := ""
var groups_done := 0
const GROUPS := 25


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
	t_hotel_day45_good()
	t_hotel_day45_flags()
	t_hotel_day5_fail_keeps_floor()
	t_hotel_new_upgrades()
	t_legacy_three_day_save()
	t_trade_full_run()
	t_trade_wrong_docs_and_split()
	t_trade_branches()
	t_trade_upgrades_and_saves()
	t_art_and_faces()
	# the last group drives real nodes, so it waits for their _ready on the next frames
	await t_gpt_review_fixes()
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
	ok(gs.day_count() == 5, "호텔 근무일 5일")
	var n := 0
	for d in gs.campaign.days:
		n += d.guests.size()
	ok(n == 15, "호텔 손님 15명")
	ok(gs.upgrades_data.upgrades.size() == 6, "호텔 업그레이드 6종")
	var tr = GameState.new()
	ok(tr.load_data(TRADE, TRADE_UP), "무역 캠페인과 업그레이드 JSON을 읽음")
	var tn := 0
	for d in tr.campaign.days:
		tn += d.guests.size()
	ok(tr.day_count() == 3 and tn == 9 and tr.upgrades_data.upgrades.size() == 4, "무역 3일, 9건, 업그레이드 4종")
	ok(tr.stat_label("satisfaction") == "바이어 신뢰" and tr.stat_label("trust") == "회사 실적" and tr.stat_label("mental") == "내 멘탈", "무역 지표 이름은 바이어 신뢰, 회사 실적, 내 멘탈")
	ok(gs.stat_label("satisfaction") == "손님 기분" and gs.stat_label("trust") == "호텔 믿음", "호텔 지표 이름은 그대로")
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
	ok(gs.promoted_on(3) and not gs.campaign_done, "Day 3 승급은 기록되고 캠페인은 이어짐")
	ok(gs.advance_day() and gs.day_number() == 4, "Day 4 출근")
	ok(gs.floor_no == 3 and gs.rank_title == "당직지배인", "Day 4는 3층 당직지배인")
	groups_done += 1


## Plays the good path through the whole hotel campaign and stops at the start of Day 4.
func hotel_to_day4(gs) -> void:
	play_day1_good(gs)
	gs.end_day(); gs.advance_day()
	pick(gs, "take_coffee"); gs.finish_guest()
	pick(gs, "show_records"); gs.finish_guest()
	checkin(gs, "1404"); gs.reply("natural_en"); gs.finish_guest()
	gs.end_day(); gs.advance_day()
	pick(gs, "report_now"); gs.finish_guest()
	pick(gs, "step_in"); gs.finish_guest()
	gs.g.radio_done = true
	pick(gs, "walk_with_care"); gs.finish_guest()
	gs.end_day(); gs.advance_day()


func t_hotel_day45_good() -> void:
	sec("호텔 Day 4~5 정상 경로와 4층 총지배인 승급")
	var gs = fresh()
	hotel_to_day4(gs)
	ok(gs.day_number() == 4 and str(gs.day().lighting) == "hotel_gm", "Day 4 총지배인 라운지 조명")
	ok(gs.guest().id == "d4_inspector_han" and gs.guest().kind == "pms_dispute", "Day 4 첫 손님 한준호 점검관")
	var r: Dictionary = pick(gs, "open_report")
	ok(gs.flags.get("han_honest_report") == true and int(r.choice.effect.trust) > 0, "누수 기록 공개, 정직 보고 플래그")
	gs.finish_guest()
	ok(gs.guest().id == "d4_vip_sarah" and gs.guest().pmsAssignment.room == "2001", "사라 로랑, 자동 배정은 투숙 중 2001")
	var bad: Dictionary = checkin(gs, "2001")
	ok(not bad.ok and bad.code == "OC", "자동 배정 2001을 주면 투숙 중 방(OC)")
	var good: Dictionary = checkin(gs, "2003")
	ok(good.ok and good.recovered and gs.g.awaiting_reply, "저자극 침구 스위트 2003으로 수습, 영어 마무리 대기")
	ok(gs.reply("natural_en").ok and gs.g.resolved, "사라 영어 마무리")
	gs.finish_guest()
	ok(gs.guest().id == "d4_group_crisis" and gs.room("2004").status == "VD", "이강민 단체, 총무 방 2004는 VD")
	pick(gs, "staged_rooms")
	gs.complete_followup()
	ok(gs.room("2004").status == "VC" and gs.needs_key(), "하우스키핑 15분 뒤 2004 VC, 키 굽기")
	var k: Dictionary = checkin(gs, "2004")
	ok(k.ok and gs.g.resolved, "총무 방 키 전달")
	gs.finish_guest()
	var s4: Dictionary = gs.end_day()
	ok(s4.served == 3 and s4.mistakes == 1 and s4.cash_diff == 0, "Day 4 마감: 3명, 실수 1(2001), 시재 0원")
	ok(gs.advance_day() and gs.day_number() == 5 and gs.rank_title == "총지배인 후보" and gs.floor_no == 3, "Day 5는 3층 총지배인 후보")
	ok(gs.cash_diff_today() == -50000, "Day 5 감사 시작부터 시재 -50,000원")
	ok(gs.jihoon_in_scene(), "Day 5 인력 조율 사건에서 지훈이 옆자리")
	pick(gs, "rotate_shift")
	ok(gs.flags.get("jihoon_rested") == true and gs.day_log.shift_logs.size() == 1, "지훈 휴식 배치, 근무 일지 1건")
	gs.finish_guest()
	var cl: Dictionary = gs.day().cashLedger
	var sum := 0
	for e in cl.entries:
		sum += int(e.amount)
	ok(sum == int(cl.ledgerExpected) and sum == 810000, "Day 5 정산표 합계 810,000원")
	ok(int(cl.countedActual) - int(cl.ledgerExpected) == int(cl.diff) and int(cl.diff) == -50000, "금고 760,000원, 차이 -50,000원")
	var a: Dictionary = pick(gs, "trace_memo")
	ok(a.has("clue") and str(a.clue).begins_with("14:10 2002호") and str(a.clue).find("50,000원") >= 0, "숨은 단서: 14:10 2002호 50,000원")
	ok(gs.cash_diff_today() == 0, "메모 대조 뒤 시재 0원")
	gs.finish_guest()
	var ch: Dictionary = gs.guest()
	var sb: Dictionary = ch.statusBoard
	ok(int(sb.totalRooms) - int(sb.inHouse) - int(sb.outOfOrder) == int(sb.available) and int(sb.arrivalsConfirmed) - int(sb.available) == int(sb.shortage) and int(sb.shortage) == 3, "현황판 100 - 61 - 3 = 36, 확정 39, 3실 부족")
	ok(str(gs.opening_line()).begins_with("한준호 점검관 보고서 읽었어요"), "윤 회장은 점검관 보고서를 기억함")
	var no_radio: Dictionary = gs.choose("plan_and_report")
	ok(not no_radio.ok and no_radio.error == "need_radio", "박 지배인 승인 전에는 이관 안내 불가")
	gs.g.radio_done = true
	var p: Dictionary = pick(gs, "plan_and_report")
	ok(p.promoted and gs.floor_no == 4 and gs.rank_title == "총지배인", "4층 총지배인 승급")
	ok(gs.promo_days == [3, 5], "승급 기록 Day 3과 Day 5")
	gs.finish_guest()
	var s5: Dictionary = gs.end_day()
	ok(s5.cash_diff == 0 and s5.promoted and s5.shift_logs.size() == 2, "Day 5 마감 시재 0원, 근무 일지 2건")
	ok(gs.advance_day() == false and gs.campaign_done, "호텔 5일 캠페인 끝")
	ok(gs.days_completed == 5 and gs.history.size() == 5, "마감 기록 5일")
	groups_done += 1


func t_hotel_day45_flags() -> void:
	sec("호텔 Day 3 플래그가 Day 4~5에 이어짐")
	# Day 3 suite overpromise and hurt rookie
	var gs = fresh()
	play_day1_good(gs)
	gs.end_day(); gs.advance_day()
	pick(gs, "take_coffee"); gs.finish_guest()
	pick(gs, "show_records"); gs.finish_guest()
	checkin(gs, "1404"); gs.reply("natural_en"); gs.finish_guest()
	gs.end_day(); gs.advance_day()
	pick(gs, "report_now"); gs.finish_guest()
	pick(gs, "suite_promise"); gs.finish_guest()
	pick(gs, "first_come"); gs.finish_guest()
	gs.end_day()
	ok(gs.advance_day() and gs.day_number() == 4, "승급 없이도 Day 4 출근")
	ok(gs.floor_no == 3 and gs.rank_title == "당직지배인", "Day 4 직함은 그날 자리인 당직지배인")
	ok(str(gs.opening_line()).find("스위트") >= 0, "점검관이 토요일 스위트 약속을 먼저 물음")
	ok(gs.hint_text().begins_with("토요일 스위트 건까지"), "민지 쪽지도 스위트 건 변형")
	var ids := []
	for c in gs.choices():
		ids.append(c.id)
	ok(ids == ["open_report", "hide_defect", "offer_suite"] and str(gs.choices()[0].say).find("토요일") >= 0, "스위트 플래그 전용 선택지 세 개")
	pick(gs, "hide_defect")
	ok(gs.flags.get("han_honest_report") == false, "기록을 덮으면 정직 보고 플래그 꺼짐")
	# Day 5 burnout lines follow Day 3 Jihoon flags
	var gp = fresh()
	gp.flags = {"jihoon_protected": true}
	gp.day_index = 4
	gp.start_day()
	ok(str(gp.opening_line()).begins_with("지훈이가 그러더라") and gp.rookie_line().find("그때처럼") >= 0, "지훈을 막아 줬으면 고마움을 기억하는 대사")
	var gh = fresh()
	gh.flags = {"jihoon_hurt": true}
	gh.day_index = 4
	gh.start_day()
	ok(str(gh.opening_line()).begins_with("토요일 밤 이후로") and gh.rookie_line().begins_with("...네. 제가 부족해서"), "지훈을 혼냈으면 말을 아끼는 대사")
	var gn = fresh()
	gn.day_index = 4
	gn.start_day()
	ok(str(gn.opening_line()).begins_with("야, 지훈이 이번 주") and gn.guest().get("hintBy", "") == "manager", "플래그 없으면 기본 대사, 쪽지는 박 지배인")
	groups_done += 1


func t_hotel_day5_fail_keeps_floor() -> void:
	sec("호텔 Day 5 실패와 감사 꼼수")
	var gs = fresh()
	gs.promoted = true
	gs.promo_days = [3]
	gs.floor_no = 3
	gs.rank_title = "당직지배인"
	gs.day_index = 4
	gs.start_day()
	ok(gs.rank_title == "총지배인 후보", "Day 5 아침 직함 총지배인 후보")
	pick(gs, "push_through"); gs.finish_guest()
	var c: Dictionary = pick(gs, "cover_own")
	ok(gs.cash_diff_today() == 0 and int(c.choice.effect.trust) < 0, "사비로 덮으면 숫자는 0원이지만 믿음이 깎임")
	ok(gs.day_log.clue == "", "사비로 덮으면 단서는 안 나옴")
	gs.finish_guest()
	gs.g.radio_done = true
	var f: Dictionary = pick(gs, "bump_inhouse")
	ok(not f.promoted and gs.floor_no == 3 and not gs.promoted_on(5), "투숙객을 빼면 승급 없음, 3층 그대로")
	ok(gs.promoted_on(3), "Day 3 승급 기록은 남음")
	var gs2 = fresh()
	gs2.day_index = 4
	gs2.start_day()
	gs2.tick_patience(500.0, false)
	gs2.finish_guest()
	ok(gs2.cash_diff_today() == -50000, "감사 손님 차례 전에도 -50,000원")
	pick(gs2, "sign_anyway")
	ok(gs2.cash_diff_today() == -50000, "알면서 사인하면 차이가 그대로")
	groups_done += 1


func t_hotel_new_upgrades() -> void:
	sec("호텔 업그레이드 6종")
	var gs = fresh()
	gs.rp = 500
	gs.days_completed = 2
	ok(gs.can_buy("vip_concierge_tablet").reason == "locked", "VIP 태블릿은 Day 3 마감부터")
	gs.days_completed = 3
	ok(gs.buy("vip_concierge_tablet") and gs.rp == 420, "VIP 태블릿 80 RP")
	ok(is_equal_approx(gs.patience_multiplier(), 0.8), "VIP 태블릿 인내심 0.8배")
	ok(gs.can_buy("executive_lounge_kit").reason == "locked", "라운지는 Day 4 마감부터")
	gs.days_completed = 4
	ok(gs.buy("executive_lounge_kit") and gs.rp == 325, "라운지 95 RP")
	ok(str(gs.upgrade("executive_lounge_kit").effect.hotelLook) == "5성급", "라운지 분위기 5성급")
	gs.day_index = 3
	gs.start_day()
	var before := int(gs.stats.satisfaction)
	gs.begin_guest()
	ok(int(gs.stats.satisfaction) == mini(100, before + 3), "라운지 뒤 손님마다 기분 +3")
	ok(gs.buy("espresso_bar") and is_equal_approx(gs.patience_multiplier(), 0.8 * 0.75), "태블릿과 에스프레소는 곱해짐")
	groups_done += 1


func t_legacy_three_day_save() -> void:
	sec("사흘짜리 옛 저장을 불러오면 Day 4로 이어짐")
	var old := {
		"version": 1, "phase": "promotion", "day_index": 2, "stats": {"satisfaction": 70, "trust": 90, "mental": 80},
		"rp": 120, "owned": ["fast_encoder"], "flags": {"jihoon_protected": true, "thuy_honest_refund": true},
		"promoted": true, "floor_no": 3, "rank_title": "당직지배인", "days_completed": 3, "campaign_done": true, "history": [{}, {}, {}],
	}
	var gs = GameState.new()
	gs.load_data(CAMPAIGN, UPGRADES)
	ok(gs.from_dict(old), "옛 저장 읽기 (job 표시 없음)")
	ok(gs.extended and not gs.campaign_done, "늘어난 캠페인이라 끝 표시를 풂")
	ok(gs.promo_days == [3], "옛 승급은 Day 3 승급으로 기록")
	ok(gs.floor_no == 3 and gs.rank_title == "당직지배인", "3층 당직지배인 유지")
	ok(gs.advance_day() and gs.day_number() == 4 and gs.rank_title == "당직지배인", "다음 출근은 Day 4")
	var other := old.duplicate(true)
	other["job"] = "trade-office"
	var gs2 = GameState.new()
	gs2.load_data(CAMPAIGN, UPGRADES)
	ok(not gs2.from_dict(other), "무역 저장은 호텔 캠페인에 안 읽힘")
	var path := "user://test_job_tag.json"
	gs.save_to(path, "brief")
	var tagged = GameState._read_json(path)
	ok(str(tagged.get("job", "")) == "hotel-front" and tagged.has("promo_days"), "새 저장에는 직무와 승급 날 기록")
	DirAccess.remove_absolute(ProjectSettings.globalize_path(path))
	groups_done += 1


func fresh_trade() -> Object:
	var gs = GameState.new()
	gs.load_data(TRADE, TRADE_UP)
	gs.new_game()
	return gs


func trade_day1_good(gs) -> void:
	gs.g.passport_seen = true
	var r: Dictionary = checkin(gs, "EX-1205")
	ok(r.ok and r.code == "VC", "민 대표 EX-1205 서류 세 장 일치 승인")
	ok(gs.room("EX-1205").status == "OC" and gs.room("EX-1205").statusKo == "승인 끝, 방금 전달", "승인한 건은 바로 완료로 바뀜")
	gs.finish_guest()
	gs.g.passport_seen = true
	pick(gs, "confirm_by_mail")
	ok(gs.flags.get("kang_email_habit") == true, "구두 지시를 메일로 남김, kang_email_habit")
	gs.finish_guest()
	ok(gs.room("EX-1203").status == "OD", "EX-1203은 처음에 수량 불일치")
	pick(gs, "split_air")
	ok(gs.g.pending_followup, "항공 분할 안내 뒤 포워더 대기")
	gs.complete_followup()
	ok(gs.room("EX-1203").status == "VC" and str(gs.room("EX-1203").note).begins_with("분할 서류 일치"), "포워더 30분 뒤 EX-1203 분할 서류 일치")
	var k: Dictionary = checkin(gs, "EX-1203")
	ok(k.ok and gs.g.resolved, "분할 서류에 도장 찍어 전달")
	gs.finish_guest()


func t_trade_full_run() -> void:
	sec("무역 Day 1~3 정상 경로와 3층 해외영업 팀장 승급")
	var gs = fresh_trade()
	ok(gs.floor_no == 1 and gs.rank_title == "해외영업 신입" and str(gs.day().lighting) == "trade_morning", "Day 1 해외영업 신입, 아침 오피스")
	ok(gs.guest().id == "t1_minh_bl_draft", "첫 건은 민 대표 B/L Draft")
	trade_day1_good(gs)
	var s1: Dictionary = gs.end_day()
	ok(s1.served == 3 and s1.mistakes == 0 and s1.cash_diff == 0 and s1.rp_earned == 45, "Day 1 마감: 3건, 실수 0, 정산 0원, RP 45")
	ok(gs.advance_day() and gs.rank_title == "해외영업 대리" and gs.floor_no == 2 and str(gs.day().lighting) == "trade_afternoon", "Day 2 해외영업 대리, 오후 오피스")
	ok(gs.guest().pmsAssignment.room == "QT-2202", "루카스 ERP 자동 매칭은 FOB 견적")
	var w: Dictionary = checkin(gs, "QT-2202")
	ok(not w.ok and w.code == "wrong_type", "FOB 견적을 보내면 조건 불일치")
	var r: Dictionary = checkin(gs, "QT-2201")
	ok(r.ok and gs.g.awaiting_reply, "CIF 함부르크 보험 포함 견적 승인, 영문 마무리 대기")
	ok(gs.reply("natural_en").ok, "인코텀즈 영문 회신")
	gs.finish_guest()
	var b: Dictionary = gs.revisit_branch()
	ok(b.key == "true" and b.gift == "iced_coffee" and b.has("pmsForm"), "메일 습관 분기: 커피와 C/O 점검")
	pick(gs, "fix_co")
	gs.finish_guest()
	pick(gs, "first_reply_pro")
	ok(gs.flags.get("rachel_claim_pro") == true, "클레임 첫 답장 플래그")
	gs.finish_guest()
	gs.end_day()
	ok(gs.advance_day() and gs.rank_title == "해외영업 과장 후보" and str(gs.day().lighting) == "trade_evening", "Day 3 과장 후보, 야근 오피스")
	ok(gs.cash_diff_today() == 180000, "Free Time 정산 시작부터 청구 차액 180,000원")
	var cl: Dictionary = gs.day().cashLedger
	var sum := 0
	for e in cl.entries:
		sum += int(e.amount)
	ok(sum == 2490000 and int(cl.countedActual) == 2670000 and int(cl.countedActual) - sum == int(cl.diff), "정산표 2,490,000원, 청구서 2,670,000원, 차액 180,000원")
	var a: Dictionary = pick(gs, "match_invoice")
	ok(a.has("clue") and str(a.clue).begins_with("11:20 청구서 INV-3307 2쪽") and str(a.clue).find("180,000원") >= 0, "숨은 단서: THC 180,000원 중복")
	ok(gs.cash_diff_today() == 0, "대조 뒤 정산 차이 0원")
	gs.finish_guest()
	ok(gs.jihoon_in_scene() and not gs.jihoon_on_shift(), "롤오버 사건에서 인턴 지훈이 불려 옴")
	pick(gs, "head_first_report")
	ok(gs.flags.get("intern_protected") == true, "두괄식 보고로 인턴을 막아 줌")
	gs.finish_guest()
	ok(str(gs.opening_line()).begins_with("지난번 파손 건"), "레이첼은 클레임 첫 답장을 기억함")
	var sb: Dictionary = gs.guest().statusBoard
	ok(int(sb.totalRooms) - int(sb.inHouse) - int(sb.outOfOrder) == int(sb.available) and int(sb.available) == 3500 and int(sb.arrivalsConfirmed) - int(sb.available) == 500, "현황판 12,000 - 7,500 - 1,000 = 3,500병, 500병 모자람")
	ok(not gs.choose("staged_supply").ok, "본부장 결재 전에는 단계 공급 제안 불가")
	gs.g.radio_done = true
	var p: Dictionary = pick(gs, "staged_supply")
	ok(p.promoted and gs.floor_no == 3 and gs.rank_title == "해외영업 팀장", "3층 해외영업 팀장 승급")
	gs.finish_guest()
	var s3: Dictionary = gs.end_day()
	ok(s3.cash_diff == 0 and s3.shift_logs.size() == 1 and s3.promoted, "Day 3 마감 정산 0원, 업무 일지 1건")
	ok(gs.advance_day() == false and gs.campaign_done and gs.promo_days == [3], "무역 3일 캠페인 끝")
	groups_done += 1


func t_trade_wrong_docs_and_split() -> void:
	sec("무역 오답 서류 다섯 가지와 분할 선적")
	var cases := {"EX-1202": "VD", "EX-1201": "OC", "EX-1203": "OD", "EX-1206": "OOO", "EX-1204": "wrong_type"}
	for num in cases.keys():
		var gs = fresh_trade()
		var r: Dictionary = checkin(gs, num)
		var code: String = cases[num]
		ok(not r.ok and r.code == code, "%s를 승인하면 %s 판정" % [num, code])
		ok(str(r.feedback.minjiLine).begins_with(num) or code == "wrong_type", "%s 강 팀장 한마디가 그 건을 짚음" % num)
		ok(gs.day_log.mistakes == 1 and int(gs.day_log.reviews[0].stars) == 1, "%s 실수 1건과 별 하나" % code)
	var gs2 = fresh_trade()
	checkin(gs2, "EX-1205"); gs2.finish_guest()
	pick(gs2, "send_quote_now")
	ok(gs2.flags.get("kang_email_habit") == false and gs2.cash_diff_today() == 0, "말만 믿고 견적 발송: 메일 습관 없음, 정산 차이 없음")
	gs2.finish_guest()
	pick(gs2, "split_air")
	gs2.complete_followup()
	var w: Dictionary = checkin(gs2, "EX-1204")
	ok(not w.ok and w.code == "wrong_type", "분할 건 대신 CIF 건에 도장 찍으면 조건 불일치")
	var w2: Dictionary = checkin(gs2, "EX-1205")
	ok(not w2.ok and w2.code == "OC", "이미 보낸 EX-1205는 완료 건")
	ok(checkin(gs2, "EX-1203").ok, "EX-1203 분할 건으로 바로잡음")
	var gs3 = fresh_trade()
	checkin(gs3, "EX-1205"); gs3.finish_guest()
	pick(gs3, "refuse_verbal"); gs3.finish_guest()
	var bf: Dictionary = pick(gs3, "blame_factory")
	ok(gs3.g.resolved and not gs3.g.pending_followup and int(bf.choice.effect.satisfaction) < 0, "공장 탓으로 넘기면 바로 끝나고 바이어 신뢰 하락")
	groups_done += 1


func t_trade_branches() -> void:
	sec("무역 플래그 분기")
	var gs = fresh_trade()
	checkin(gs, "EX-1205"); gs.finish_guest()
	pick(gs, "send_quote_now"); gs.finish_guest()
	pick(gs, "split_air"); gs.complete_followup(); checkin(gs, "EX-1203"); gs.finish_guest()
	gs.end_day(); gs.advance_day()
	checkin(gs, "QT-2201"); gs.reply("korean_only"); gs.finish_guest()
	var b: Dictionary = gs.revisit_branch()
	ok(b.key == "false" and str(b.openingLine).find("메일마다 달라서") >= 0, "메일 습관이 없으면 단가 혼선 분기")
	ok(gs.hint_text().begins_with("C/O는 수입국 기준"), "플래그 없으면 기본 쪽지")
	ok(gs.choices_for_tools(["pms"]).size() == 1 and gs.choices_for_tools(["talk_only"]).size() == 1, "C/O 고치기는 ERP, 떠넘기기는 말로 대응")
	pick(gs, "send_as_is"); gs.finish_guest()
	pick(gs, "deny_blame")
	ok(gs.flags.get("rachel_claim_pro") == false, "책임 부인은 클레임 플래그 꺼짐")
	gs.finish_guest(); gs.end_day(); gs.advance_day()
	pick(gs, "pay_as_billed")
	ok(gs.cash_diff_today() == -180000 and gs.day_log.clue == "", "청구서대로 송금하면 중복 지급 -180,000원이 남고, 단서는 못 찾음")
	gs.finish_guest()
	pick(gs, "blame_intern")
	ok(gs.flags.get("intern_hurt") == true, "인턴 탓 플래그")
	gs.finish_guest()
	ok(str(gs.opening_line()).begins_with("LA 본사 아침 회의"), "클레임을 잘못 받으면 레이첼 기본 첫마디")
	var f: Dictionary = pick(gs, "promise_4000")
	ok(not f.promoted and gs.floor_no == 2 and not gs.promoted_on(3), "가용량보다 많이 약속하면 승급 없음")
	var gd = fresh_trade()
	gd.day_index = 2
	gd.start_day()
	pick(gd, "delay_month")
	ok(gd.cash_diff_today() == 180000, "다음 달로 미루면 차액 180,000원이 그대로")
	groups_done += 1


func t_trade_upgrades_and_saves() -> void:
	sec("무역 업그레이드와 저장 격리")
	var gs = fresh_trade()
	trade_day1_good(gs)
	gs.end_day()
	gs.rp = 300
	ok(gs.can_buy("junior_intern_support").reason == "locked", "인턴 합류는 Day 2 마감부터")
	ok(gs.buy("erp_macro_sheet") and is_equal_approx(gs.encode_time(), 0.4), "자동 대조 서식으로 도장 0.4초")
	ok(gs.buy("world_clock_dashboard") and is_equal_approx(gs.patience_multiplier(), 0.75), "시차 보드 인내심 0.75배")
	gs.advance_day()
	gs.end_day()
	ok(gs.buy("junior_intern_support") and gs.buy("vip_sample_showroom"), "인턴과 샘플 쇼룸 구매")
	gs.advance_day()
	ok(gs.assist_upgrade_id() == "junior_intern_support" and gs.jihoon_on_shift(), "Day 3 야근 시작부터 인턴 지훈")
	ok(is_equal_approx(gs.patience_multiplier(), 0.75 * 0.8), "인턴이 있으면 압박 0.8배 더")
	var before := int(gs.stats.satisfaction)
	gs.begin_guest()
	ok(int(gs.stats.satisfaction) == mini(100, before + 2), "샘플 쇼룸 뒤 바이어 신뢰 +2")
	var path := "user://test_trade_save.json"
	ok(gs.save_to(path, "brief"), "무역 저장")
	var t2 = GameState.new()
	t2.load_data(TRADE, TRADE_UP)
	ok(not t2.load_from(path).is_empty() and t2.day_number() == 3 and t2.owned == gs.owned and t2.flags == gs.flags, "무역 저장을 무역으로 불러옴")
	var h = GameState.new()
	h.load_data(CAMPAIGN, UPGRADES)
	ok(h.load_from(path).is_empty(), "무역 저장은 호텔에서 안 열림")
	DirAccess.remove_absolute(ProjectSettings.globalize_path(path))
	groups_done += 1


func t_art_and_faces() -> void:
	sec("인물 그림 연결과 표정 대체 연출")
	var missing := 0
	for camp_path in [CAMPAIGN, TRADE]:
		var c = GameState._read_json(camp_path)
		for d in c.days:
			for g in d.guests:
				var key := Char25D.resolve_alias(str(g.id))
				if not ResourceLoader.exists("res://assets/art/characters/%s_neutral.webp" % key):
					missing += 1
					print("    그림 없음 ", g.id, " -> ", key)
	ok(missing == 0, "손님 24명 모두 인물 그림으로 이어짐")
	ok(Stage.char_key_for("t3_rachel_annual_contract") == "trade_buyer_rachel" and Stage.char_key_for("d4_vip_sarah") == "d4_vip_sarah", "새 배역 키 매핑")
	var ch = Char25D.new()
	root.add_child(ch)
	ch.setup({}, 0.02, "d4_vip_sarah")
	ok(ch.char_key == "d4_vip_sarah" and ch.textures.get("neutral") != null, "사라 로랑 중립 컷아웃 로드")
	ch.set_face("happy")
	ok(ch.face_fallback and ch.sprite_front.texture == ch.textures.neutral and ch.face_tint != Color.WHITE, "기쁨 표정 그림이 없으면 중립 컷아웃에 색감 틴트")
	ok(ch.react_bounce > 0.0 and ch._particles.size() > 0, "기쁨 바운스와 별 파티클")
	ch.set_face("angry")
	ok(ch.trembling and ch.react_shake > 0.0 and ch.face_tint.r > ch.face_tint.b, "화남은 흔들림과 붉은 틴트")
	var n0: int = ch._particles.size()
	ch.set_face("shocked")
	ok(ch._particles.size() > n0, "놀람은 느낌표 파티클")
	var m: Vector4 = ch._mood_motion(0.05)
	ok(m != Vector4.ZERO, "대체 표정은 계속 움직임")
	ch.set_face("neutral")
	ok(not ch.face_fallback and ch.face_tint == Color.WHITE, "중립으로 돌아오면 틴트 해제")
	var k = Char25D.new()
	root.add_child(k)
	k.setup({}, 0.02, "d1_kim_dohyun")
	k.set_face("happy")
	ok(not k.face_fallback and k.sprite_front.texture == k.textures.happy, "그린 표정이 있으면 그 그림을 씀")
	ch.queue_free()
	k.queue_free()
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
	var files := ["res://data/hotel_front_campaign.json", "res://data/upgrades.json", TRADE, TRADE_UP, "res://project.godot"]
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
	ok(files.size() >= 10, "점검한 파일 %d개 (호텔과 무역 데이터, 스크립트, 셰이더)" % files.size())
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


func _find_label(n: Node, want: String) -> Label:
	if n is Label and (n as Label).text.find(want) >= 0:
		return n
	for c in n.get_children():
		var hit := _find_label(c, want)
		if hit != null:
			return hit
	return null


func hotel_at(day_no: int, guest_id: String) -> Object:
	var gs = fresh()
	gs.day_index = day_no - 1
	gs.start_day()
	for i in gs.guest_count():
		if str(gs.day().guests[i].id) == guest_id:
			gs.guest_index = i
	gs.begin_guest(false)
	return gs


func trade_at(day_no: int, guest_id: String) -> Object:
	var gs = fresh_trade()
	gs.day_index = day_no - 1
	gs.start_day()
	for i in gs.guest_count():
		if str(gs.day().guests[i].id) == guest_id:
			gs.guest_index = i
	gs.begin_guest(false)
	return gs


func _claim_leftovers(base: String) -> Array:
	var out: Array = []
	var d := DirAccess.open("user://")
	if d == null:
		return out
	for fn in d.get_files():
		if fn.begins_with(base.get_file() + ".claim."):
			out.append(fn)
	return out


func _write(pth: String, txt: String) -> void:
	var f := FileAccess.open(pth, FileAccess.WRITE)
	f.store_string(txt)
	f.close()


func _rm(pth: String) -> void:
	if FileAccess.file_exists(pth):
		DirAccess.remove_absolute(ProjectSettings.globalize_path(pth))


func t_gpt_review_fixes() -> void:
	sec("GPT 교차 검수 P1 12건과 P2 3건")
	# GA1: Sarah's VD line fits both unmade rooms
	for num in ["2002", "2004"]:
		var gs = hotel_at(4, "d4_vip_sarah")
		var r: Dictionary = checkin(gs, num)
		var ml := str(r.feedback.minjiLine)
		ok(r.code == "VD" and ml.find("2002") < 0 and ml.find("스위트") < 0 and str(r.review.text).find("suite") < 0, "GA1 사라에게 %s(VD)를 주면 방 번호와 타입을 틀리게 말하지 않음" % num)
	# GA2 GB4: {en, ko} waiting lines stay a dictionary until the screen picks the language
	var gp = hotel_at(4, "d4_vip_sarah")
	var at50 = gp.patience_line("at50")
	ok(typeof(at50) == TYPE_DICTIONARY and GameState.line(at50, "en") == "Is something wrong with the booking?" and GameState.line(at50, "ko") == "예약에 무슨 문제 있나요?", "GA2 영문 인내 대사는 사전 그대로 돌려줌")
	ok(typeof(hotel_at(4, "d4_inspector_han").patience_line("at80")) == TYPE_STRING, "GA2 한국어 인내 대사는 글자 그대로")
	# GB1: paying the doubled invoice leaves the overpayment on the receipt; matching it closes to 0
	var gb = fresh_trade()
	gb.day_index = 2
	gb.start_day()
	pick(gb, "pay_as_billed")
	ok(gb.cash_diff_today() == -180000, "GB1 청구서대로 송금하면 정산 차이 -180,000원")
	gb.finish_guest(); gb.finish_guest(); gb.finish_guest()
	ok(int(gb.end_day().cash_diff) == -180000, "GB1 퇴근 정산에도 -180,000원")
	var gm = fresh_trade()
	gm.day_index = 2
	gm.start_day()
	pick(gm, "match_invoice")
	ok(gm.cash_diff_today() == 0, "GB1 수정 청구서로 맞추면 0원")
	# GB2: the factory can make 1,000 by the 15th, and the split never ships more than that
	var gt = fresh_trade()
	checkin(gt, "EX-1205"); gt.finish_guest()
	pick(gt, "refuse_verbal"); gt.finish_guest()
	var choi: Dictionary = gt.guest()
	var fu: Dictionary = gt._choice("split_air").followUp
	ok(str(fu.radioLine).find("항공 200개") >= 0 and str(fu.radioLine).find("해상 800개") >= 0 and str(fu.radioLine).find("200개는 22일 2차 선적") >= 0, "GB2 분할은 항공 200 + 해상 800 = 생산 1,000개, 남은 200개는 2차 선적")
	ok(str(choi.openingLine).find("15일 배에 1,200개") < 0 and str(gt._choice("split_air").say).find("800개") >= 0, "GB2 첫마디와 선택지도 같은 숫자")
	# GB5: a wrong document at the factory incident talks about shipments, not hotel rooms
	pick(gt, "split_air")
	gt.complete_followup()
	var w: Dictionary = checkin(gt, "EX-1204")
	var wl := str(w.feedback.minjiLine) + str(w.feedback.guestLine)
	ok(w.code == "wrong_type" and wl.find("EX-1203") >= 0 and wl.find("하우스키핑") < 0 and wl.find("구워") < 0, "GB5 공장장 건 CIF 오답은 무역 선적 문맥")
	var fb_t: Dictionary = gt.generic_wrong_feedback("EX-1202", "VD")
	ok(str(fb_t.minjiLine).find("오류") >= 0 and str(fb_t.minjiLine).find("호") < 0 and str(fb_t.minjiLine).find("키") < 0, "GB5 무역 기본 폴백은 건과 도장 말")
	ok(str(fresh().generic_wrong_feedback("1201", "VD").minjiLine).find("1201호") >= 0, "GB5 호텔 기본 폴백은 그대로 객실 말")
	# GB3: refusing the verbal order is a one-day delay, not a price mix-up
	ok(gt.flags.get("kang_quote_delayed") == true and gt.flags.get("kang_email_habit") == false, "GB3 거절은 지연 플래그를 따로 세움")
	gt.finish_guest(); gt.end_day(); gt.advance_day()
	checkin(gt, "QT-2201"); gt.reply("natural_en"); gt.finish_guest()
	var b: Dictionary = gt.revisit_branch()
	ok(str(b.openingLine).find("하루 늦게") >= 0 and str(b.openingLine).find("메일마다 달라서") < 0, "GB3 Day 2 민 대표는 견적 지연을 말함")
	var fix: Dictionary = gt._choice("fix_co")
	ok(str(fix.say).find("하루 늦어") >= 0 and str(fix.say).find("단가 혼선") < 0 and str(b.minjiLine).find("단가") < 0, "GB3 사과와 강 팀장 한마디도 지연 대응")
	# GB6 GB7 GB8: every bought upgrade shows on the stage
	var st = Stage.new()
	root.add_child(st)
	await process_frame
	st.set_job_theme("trade")
	st.set_lighting("trade_morning")
	st.apply_upgrades([])
	ok(not st.erp_overlay.visible and not st.clock_board.visible and not st.showroom_fx.visible, "GB6 무역 업그레이드가 없으면 표시 없음")
	st.apply_upgrades(["erp_macro_sheet"])
	ok(st.erp_overlay.visible and _find_label(st.erp_overlay, "자동 대조") != null, "GB6 자동 대조 서식: ERP에 초록 테두리와 자동 대조 배지")
	st.apply_upgrades(["erp_macro_sheet", "world_clock_dashboard"])
	var board_r := Rect2(st.clock_board.position + st.CLOCK_BOARD_RECT.position, st.CLOCK_BOARD_RECT.size)
	ok(st.clock_board.visible and not board_r.intersects(st.prop_rects["bell"]) and _find_label(st.clock_board, "함부르크") != null, "GB6 시차 보드가 벽 위쪽에 뜨고 책상 시계 소품과 겹치지 않음")
	ok((st.clock_labels[0] as Label).text.begins_with("09") and (st.clock_labels[3] as Label).text.begins_with("16"), "GB6 아침 9시 서울, LA는 전날 16시")
	st.apply_upgrades(["erp_macro_sheet", "world_clock_dashboard", "vip_sample_showroom"])
	ok(st.showroom_fx.visible and not st.lux_sparkles.visible and st.lobby_tint.color.a > 0.0, "GB6 샘플 쇼룸: 무역 전용 따뜻한 조명, 호텔 샹들리에 반짝이는 꺼짐")
	st.set_job_theme("hotel")
	st.set_lighting("morning")
	st.apply_upgrades(["erp_macro_sheet", "world_clock_dashboard", "vip_sample_showroom"])
	ok(not st.clock_board.visible and not st.showroom_fx.visible, "GB6 호텔로 돌아오면 무역 표시가 꺼짐")
	st.apply_upgrades(["vip_concierge_tablet"])
	ok(st.vip_tablet_node.visible and not st.vip_memo_tag.visible, "GB7 VIP 태블릿이 카운터에 섬")
	st.set_vip_alert(true)
	ok(st.vip_memo_tag.visible, "GB7 VIP 손님이 오면 요청 메모 표가 켜짐")
	st.set_vip_alert(false)
	ok(not st.vip_memo_tag.visible, "GB7 손님이 바뀌면 메모 표가 꺼짐")
	var gv = hotel_at(4, "d4_vip_sarah")
	ok(gv.vip_memo() == "", "GB7 태블릿이 없으면 메모 없음")
	gv.owned.append("vip_concierge_tablet")
	ok(gv.vip_memo().find("저자극 침구") >= 0, "GB7 태블릿이 있으면 사라의 저자극 침구 메모가 뜸")
	ok(str(gv.upgrade("vip_concierge_tablet").pitch).find("요청 메모") >= 0 and str(gv.upgrade("vip_concierge_tablet").pitch).find("금색 테두리") >= 0, "GB7 상점 문구가 화면 변화와 같음")
	st.set_lighting("hotel_gm")
	st.apply_upgrades(["luxury_remodel"])
	var tex_no = st.lobby_bg.texture
	ok(st.art_key_now == "luxury" and not st.lounge_fx.visible, "GB8 라운지 없는 Day 4~5는 리모델링 로비")
	st.apply_upgrades(["luxury_remodel", "executive_lounge_kit"])
	ok(st.art_key_now == "hotel_gm" and st.lounge_fx.visible and st.lounge_rim.visible and st.lobby_bg.texture != tex_no, "GB8 라운지를 사면 이그제큐티브 라운지 배경과 골드 조명")
	st.apply_upgrades([])
	ok(st.art_key_now == "afternoon" and not st.lounge_fx.visible, "GB8 아무것도 없으면 기본 로비")
	st.set_lighting("morning")
	st.apply_upgrades(["executive_lounge_kit"])
	ok(not st.lounge_fx.visible, "GB8 라운지 조명은 Day 4~5 근무에서만")
	var tu = fresh_trade()
	ok(str(tu.upgrade("erp_macro_sheet").pitch).find("자동 대조 배지") >= 0 and str(tu.upgrade("world_clock_dashboard").pitch).find("시각 보드") >= 0 and str(tu.upgrade("vip_sample_showroom").pitch).find("샘플 선반") >= 0, "GB6 무역 상점 문구가 화면 변화와 같음")
	# r2 GA2: the board follows the HUD work clock to the minute, and falls back to the lighting hour
	st.set_job_theme("trade")
	st.set_lighting("trade_afternoon")
	st.apply_upgrades(["world_clock_dashboard"])
	st._colon_on = true
	st.set_clock_time("14:10")
	ok(st.has_clock_time and (st.clock_labels[0] as Label).text == "14:10" and (st.clock_labels[1] as Label).text == "12:10" and (st.clock_labels[2] as Label).text == "06:10" and (st.clock_labels[3] as Label).text == "21:10", "r2 GA2 시차 보드가 HUD 14:10을 분까지 따라감(호치민 12:10, 함부르크 06:10, LA 21:10)")
	st._colon_on = false
	st._update_clock_board()
	ok((st.clock_labels[0] as Label).text == "14 10", "r2 GA2 콜론 깜빡임 중에도 분은 그대로")
	st._colon_on = true
	st.set_clock_time("")
	ok(not st.has_clock_time and (st.clock_labels[0] as Label).text == "13:00", "r2 GA2 빈 시각이면 오후 조명 기본 13:00")
	st.set_clock_time("ab:cd")
	ok(not st.has_clock_time and (st.clock_labels[0] as Label).text == "13:00", "r2 GA2 잘못된 시각도 조명 기본 시각")
	st.set_clock_time("09:75")
	ok(not st.has_clock_time and (st.clock_labels[0] as Label).text == "13:00", "r2 GA2 분이 60 이상이면 받지 않음")
	st.queue_free()
	# r2 GA7: the legacy save is claimed under a unique name first and the hotel slot is never renamed onto
	var MainScript = load("res://scripts/main.gd")
	var src := "user://test_legacy_src.json"
	var dst := "user://test_legacy_dst.json"
	for pth in [src, dst]:
		_rm(pth)
	for fn in _claim_leftovers(src):
		_rm("user://" + fn)
	ok(not MainScript._migrate_legacy_to(src, dst) and not FileAccess.file_exists(dst), "r2 GA7 옛 저장이 없으면 아무것도 안 씀")
	_write(src, "")
	ok(not MainScript._migrate_legacy_to(src, dst) and not FileAccess.file_exists(dst) and FileAccess.file_exists(src) and _claim_leftovers(src).is_empty(), "r2 GA7 빈 옛 저장은 호텔 칸을 만들지 않고 제자리로 돌려 둠")
	_write(dst, "{\"day_index\": 3}")
	_write(src, "{\"day_index\": 1}")
	ok(not MainScript._migrate_legacy_to(src, dst) and FileAccess.get_file_as_string(dst) == "{\"day_index\": 3}" and FileAccess.file_exists(src), "r2 GA7 이미 있는 호텔 칸은 건드리지 않음")
	_rm(dst)
	ok(MainScript._migrate_legacy_to(src, dst) and FileAccess.get_file_as_string(dst) == "{\"day_index\": 1}" and not FileAccess.file_exists(src) and _claim_leftovers(src).is_empty(), "r2 GA7 정상 옛 저장은 선점 뒤 호텔 칸에 쓰고 선점 파일을 지움")
	ok(not MainScript._migrate_legacy_to(src, dst) and FileAccess.get_file_as_string(dst) == "{\"day_index\": 1}", "r2 GA7 두 번째 실행도 호텔 칸을 그대로 둠")
	# race: window A already claimed the old save (renamed away) and is writing; window B arrives with the old check passed
	_rm(dst)
	_write(src, "{\"day_index\": 2}")
	var claim_a := src + ".claim.1.1"
	DirAccess.rename_absolute(ProjectSettings.globalize_path(src), ProjectSettings.globalize_path(claim_a))
	ok(not MainScript._migrate_legacy_to(src, dst) and not FileAccess.file_exists(dst) and FileAccess.file_exists(claim_a), "r2 GA7 경합: 선점을 놓친 창은 호텔 칸도 A의 선점 파일도 건드리지 않음")
	_write(dst, FileAccess.get_file_as_string(claim_a))
	_rm(claim_a)
	ok(not MainScript._migrate_legacy_to(src, dst) and FileAccess.get_file_as_string(dst) == "{\"day_index\": 2}", "r2 GA7 경합: A가 옮겨 둔 호텔 칸은 뒤늦은 창이 지우지 않음")
	# race: the hotel slot appears after the old file passed the first check -> old save is claimed, slot kept
	_write(src, "{\"day_index\": 9}")
	ok(not MainScript._migrate_legacy_to(src, dst) and FileAccess.get_file_as_string(dst) == "{\"day_index\": 2}", "r2 GA7 호텔 칸이 있으면 옛 저장으로 덮지 않음")
	for pth in [src, dst]:
		_rm(pth)
	for fn in _claim_leftovers(src):
		_rm("user://" + fn)
	# GA2 GB4 GC2 GC3 GC4 through the real client
	var main = load("res://scenes/main.tscn").instantiate()
	main.save_paths = {"hotel": "user://test_rt_hotel.json", "trade": "user://test_rt_trade.json"}
	main.save_path = main.save_paths.hotel
	main.legacy_save_path = "user://test_rt_legacy.json"
	for pth in main.save_paths.values():
		if FileAccess.file_exists(pth):
			DirAccess.remove_absolute(ProjectSettings.globalize_path(pth))
	root.add_child(main)
	await process_frame
	await process_frame
	ok(_find_label(main.screen, "손님 열다섯 명, 닷새 근무") != null and _find_label(main.screen, "손님 아홉 명") == null, "GC3 호텔 타이틀은 손님 열다섯 명, 닷새 근무")
	ok(_find_label(main.screen, "황동 벨") != null, "GC3 호텔 타이틀 안내는 황동 벨")
	main.instant = false
	main._pick_job("trade")
	ok(main._switching_job and main.fade.mouse_filter == Control.MOUSE_FILTER_STOP, "GC2 탭 전환 페이드 동안 입력을 막음")
	main.new_game()
	main.continue_game()
	ok(main.mode == "title" and main.job == "hotel", "GC2 페이드 중 출근하기와 이어하기는 기다림")
	# r2 GA1: a keyboard confirm of 처음부터 다시 during the fade must not wipe the save
	_write(main.save_path, "{\"day_index\": 2, \"phase\": \"brief\"}")
	main._ask_restart()
	ok(not main.screen.has_node("ConfirmRestart"), "r2 GA1 전환 페이드 중에는 다시 시작 확인창이 열리지 않음")
	main._restart()
	ok(FileAccess.file_exists(main.save_path) and FileAccess.get_file_as_string(main.save_path) == "{\"day_index\": 2, \"phase\": \"brief\"}" and main.mode == "title", "r2 GA1 전환 잠금 중 _restart()는 저장 파일을 지우지 않고 타이틀에 남음")
	_rm(main.save_path)
	main.set_job("trade")
	main._end_job_switch()
	ok(not main._switching_job and main.fade.mouse_filter == Control.MOUSE_FILTER_IGNORE, "GC2 페이드가 끝나면 입력 원복")
	ok(_find_label(main.screen, "세계 시계") != null and _find_label(main.screen, "황동 벨") == null, "GC3 무역 타이틀 안내는 세계 시계")
	main.instant = true
	main.set_job("hotel")
	main.gs = hotel_at(4, "d4_vip_sarah")
	main.mode = "play"
	main.lang = "en"
	main._on_patience("at50")
	ok(main.pat_line.text == "Is something wrong with the booking?", "GA2 GB4 영문 모드 인내 대사가 영어 문장으로 보임")
	main.lang = "ko"
	main._on_patience("at80")
	ok(main.pat_line.text == "위층에 사진작가가 기다리고 있어요. 조금만 서둘러 주실래요?" and main.pat_line.text.find("{") < 0, "GA2 GB4 한글 모드 인내 대사도 사전 원문이 아님")
	# r2 GA5 GA6: the waiting notice follows the language buttons like the bubble does
	for who in [["사라", hotel_at(4, "d4_vip_sarah"), "hotel"], ["루카스", trade_at(2, "t2_lukas_incoterms"), "trade"]]:
		main.set_job(who[2])
		main.gs = who[1]
		main.mode = "play"
		main.close_modal()
		for ev in ["at50", "at80"]:
			var src_ln = main.gs.patience_line(ev)
			var ko_t := GameState.line(src_ln, "ko")
			var en_t := GameState.line(src_ln, "en")
			main._set_lang("ko")
			main._on_patience(ev)
			ok(main.pat_line.visible and main.pat_line.text == ko_t and main.bubble_text.text == ko_t, "r2 GA5 %s %s 경고가 한국어로 뜸" % [who[0], ev])
			main._set_lang("en")
			ok(ko_t != en_t and main.pat_line.text == en_t and main.bubble_text.text == en_t, "r2 GA5 %s %s 경고 뒤 EN을 누르면 대기 안내와 말풍선 모두 영어" % [who[0], ev])
			main._set_lang("ko")
			ok(main.pat_line.text == ko_t and main.bubble_text.text == ko_t, "r2 GA5 %s %s 다시 한을 누르면 둘 다 한국어" % [who[0], ev])
	main._reset_guest_ui(main.gs.guest())
	ok(not main.pat_line.visible and main.pat_line_src == null, "r2 GA6 손님이 바뀌면 대기 안내 원문도 비움")
	main._set_lang("en")
	ok(not main.pat_line.visible, "r2 GA6 숨긴 대기 안내는 언어를 바꿔도 다시 뜨지 않음")
	main._set_lang("ko")
	# r2 GA2: Day 2 Lukas at 14:10, the HUD clock and the Seoul cell show the same minute, also as the clock ticks
	main.set_job("trade")
	main.gs = trade_at(2, "t2_lukas_incoterms")
	main.stage.apply_upgrades(["world_clock_dashboard"])
	main._set_clock(str(main.gs.guest().arrivalTime))
	main.stage._colon_on = true
	main.stage._update_clock_board()
	ok(main.clock_lbl.text == "14:10" and (main.stage.clock_labels[0] as Label).text == main.clock_lbl.text, "r2 GA2 루카스 방문 HUD 14:10과 시차 보드 서울 14:10이 같음")
	main.clock_min += 7
	main._draw_clock()
	ok(main.clock_lbl.text == "14:17" and (main.stage.clock_labels[0] as Label).text == "14:17", "r2 GA2 근무 시계가 흘러도 서울 시각이 분 단위로 같이 감")
	main._set_clock("09:05")
	ok((main.stage.clock_labels[0] as Label).text == "09:05" and (main.stage.clock_labels[3] as Label).text == "16:05", "r2 GA2 Day 1 아침 09:05, LA 전날 16:05")
	main.set_job("trade")
	var gk = fresh_trade()
	checkin(gk, "EX-1205"); gk.finish_guest()
	pick(gk, "confirm_by_mail"); gk.finish_guest()
	main.gs = gk
	main.stage.set_staff(false, false, gk.campaign.cast, "lead")
	var leaving = main.stage.make_character(gk.campaign.days[0].guests[1].appearance, 0.022, "t1_verbal_discount")
	main.leaving_char = leaving
	main._refresh_staff(false)
	var kangs := 0
	for c in main.stage.characters:
		if is_instance_valid(c) and str(c.char_key) == "trade_lead_kang":
			kangs += 1
	ok(is_instance_valid(main.stage.minji) and main.stage.side_key == "trade_lead_kang" and kangs == 1 and not main.stage.characters.has(leaving), "GC4 퇴장 중인 강 팀장을 치우고 책상 옆 강 팀장 한 명만")
	main.mode = "title"
	main.queue_free()
	# GC5: the fallback tint tween is kept, replaces the previous one and ends fully opaque
	var ch = Char25D.new()
	root.add_child(ch)
	ch.setup({}, 0.02, "trade_lead_kang")
	ch.set_face("angry")
	var first = ch._fade_tween
	ch.sprite_front.modulate.a = 0.4
	ch.set_face("shocked")
	ok(first != null and not first.is_valid() and ch._fade_tween != first and ch._fade_tween.is_valid(), "GC5 틴트 트윈을 저장하고 다시 부르면 앞 트윈을 끔")
	ch._fade_tween.custom_step(1.0)
	ok(is_equal_approx(ch.sprite_front.modulate.a, 1.0), "GC5 틴트가 끝나면 알파는 1.0")
	ch.queue_free()
	groups_done += 1
