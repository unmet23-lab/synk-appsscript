extends RefCounted
## Pure game logic for Front Desk. No nodes, no rendering, so the headless tests drive it directly.

const STAT_KEYS := ["satisfaction", "trust", "mental"]
const BASE_ENCODE_SEC := 0.8
const SAVE_VERSION := 1
const TIMEOUT_PENALTY := {"satisfaction": -6, "mental": -4}
const GENERIC_WRONG_PENALTY := {"satisfaction": -8, "trust": -6, "mental": -4}

var campaign: Dictionary = {}
var upgrades_data: Dictionary = {}
var loaded := false

# campaign progress
var day_index := 0
var guest_index := 0
var stats: Dictionary = {}
var rp := 0
var owned: Array = []
var flags: Dictionary = {}
var promoted := false
## day numbers whose climax ended in a promotion (a campaign can promote more than once)
var promo_days: Array = []
var floor_no := 1
var rank_title := ""
var days_completed := 0
var campaign_done := false
var history: Array = []
## set by from_dict when a finished save meets a longer campaign (hotel Day 3 save, Day 4~5 added)
var extended := false

# current day
var rooms: Array = []
var day_log: Dictionary = {}
var cash_carry := 0
var carry_resolved := false
var day_over := false

# current guest
var g: Dictionary = {}


# ---------------------------------------------------------------- loading

func load_data(campaign_path: String, upgrades_path: String) -> bool:
	var c = _read_json(campaign_path)
	var u = _read_json(upgrades_path)
	if typeof(c) != TYPE_DICTIONARY or typeof(u) != TYPE_DICTIONARY:
		loaded = false
		return false
	campaign = c
	upgrades_data = u
	loaded = campaign.has("days") and upgrades_data.has("upgrades")
	return loaded


static func _read_json(path: String):
	if not FileAccess.file_exists(path):
		return null
	var text := FileAccess.get_file_as_string(path)
	return JSON.parse_string(text)


# ---------------------------------------------------------------- campaign

func new_game() -> void:
	stats = {}
	for k in STAT_KEYS:
		stats[k] = int(campaign.stats[k].start)
	rp = 0
	owned = []
	flags = {}
	promoted = false
	promo_days = []
	day_index = 0
	days_completed = 0
	campaign_done = false
	history = []
	floor_no = int(campaign.days[0].floor)
	rank_title = str(campaign.days[0].rankTitle)
	start_day()


func day_count() -> int:
	return campaign.days.size()


func day() -> Dictionary:
	return campaign.days[day_index]


func day_number() -> int:
	return int(day().day)


func guest() -> Dictionary:
	var gs: Array = day().guests
	if guest_index < 0 or guest_index >= gs.size():
		return {}
	return gs[guest_index]


func next_guest() -> Dictionary:
	var gs: Array = day().guests
	if guest_index + 1 < gs.size():
		return gs[guest_index + 1]
	return {}


func guest_count() -> int:
	return day().guests.size()


## from_load: restoring a save. The saved stats already hold the first guest's arrival bonus.
func start_day(from_load := false) -> void:
	var d := day()
	rooms = d.rooms.duplicate(true)
	guest_index = 0
	day_over = false
	# a day's own title applies while the player has not already climbed past that floor
	if int(d.floor) >= floor_no:
		floor_no = int(d.floor)
		rank_title = str(d.rankTitle)
	cash_carry = 0
	carry_resolved = false
	var cl: Dictionary = d.cashLedger
	if cl.has("carryOverIfFlag"):
		for flag in cl.carryOverIfFlag.keys():
			if flags.get(flag, false):
				cash_carry = int(cl.carryOverIfFlag[flag].ledgerExpected) - int(cl.ledgerExpected)
	day_log = {
		"served": 0,
		"mistakes": 0,
		"rp_start": rp,
		"reviews": [],
		"shift_logs": [],
		"lessons_bad": [],
		"lessons": [],
		"cash_unlogged": 0,
		"cash_logged": 0,
		"audit_gap": 0,
		"clue": "",
		"stats_start": stats.duplicate(),
	}
	# an unexplained gap that is already in the safe at the start of the shift stays on the books until someone owns it
	if cl.has("diff"):
		day_log.audit_gap = int(cl.diff)
	begin_guest(not from_load)


func begin_guest(apply_arrival_bonus := true) -> Dictionary:
	g = {
		"passport_seen": false,
		"selected_room": "",
		"key_ready": false,
		"key_given": false,
		"wrong_codes": [],
		"radio_done": false,
		"records_seen": false,
		"board_seen": false,
		"choice_id": "",
		"awaiting_reply": false,
		"pending_followup": false,
		"followup_ready": false,
		"resolved": false,
		"patience_elapsed": 0.0,
		"at50": false,
		"at80": false,
		"timed_out": false,
		"bad": false,
		"arrival_deltas": {},
	}
	if guest().is_empty() or not apply_arrival_bonus:
		return {}
	var bonus := int(upgrade_effect_sum("satisfactionBonusPerGuest"))
	if bonus != 0:
		g.arrival_deltas = apply_effect({"satisfaction": bonus})
	return g.arrival_deltas


# ---------------------------------------------------------------- upgrades

func upgrade(id: String) -> Dictionary:
	for u in upgrades_data.upgrades:
		if u.id == id:
			return u
	return {}


func has_upgrade(id: String) -> bool:
	return owned.has(id)


func upgrade_effect_mult(key: String) -> float:
	var m := 1.0
	for id in owned:
		var e: Dictionary = upgrade(id).get("effect", {})
		if e.has(key) and typeof(e[key]) in [TYPE_INT, TYPE_FLOAT]:
			m *= float(e[key])
	return m


func upgrade_effect_sum(key: String) -> float:
	var s := 0.0
	for id in owned:
		var e: Dictionary = upgrade(id).get("effect", {})
		if e.has(key) and typeof(e[key]) in [TYPE_INT, TYPE_FLOAT]:
			s += float(e[key])
	return s


func encode_time() -> float:
	return BASE_ENCODE_SEC * upgrade_effect_mult("encodeTimeMultiplier")


## The owned upgrade that puts a rookie beside the player (rookie_jihoon, junior_intern_support).
func assist_upgrade_id() -> String:
	for id in owned:
		if upgrade(id).get("effect", {}).has("assistCheckinFromDay"):
			return str(id)
	return ""


func jihoon_on_shift() -> bool:
	var id := assist_upgrade_id()
	if id == "":
		return false
	var from_day := int(upgrade(id).effect.get("assistCheckinFromDay", 3))
	return day_number() >= from_day


## The rookie joins at the protect_rookie incident and then stays beside you for the rest of that shift.
func jihoon_in_scene() -> bool:
	if jihoon_on_shift():
		return true
	var gs_: Array = day().guests
	for i in range(0, mini(guest_index, gs_.size() - 1) + 1):
		if gs_[i].get("kind", "") == "protect_rookie":
			return true
	return false


## The VIP tablet's request memo for the guest at the desk: shown only when the tablet is owned
## and the guest is a VIP booking with a special request on file. Empty otherwise.
func vip_memo() -> String:
	if not has_upgrade("vip_concierge_tablet"):
		return ""
	var gd := guest()
	if gd.get("kind", "") != "vip_english":
		return ""
	return str(gd.get("passport", {}).get("specialNote", ""))


func patience_multiplier() -> float:
	var m := upgrade_effect_mult("patienceDecayMultiplier")
	if jihoon_on_shift():
		m *= float(upgrade(assist_upgrade_id()).effect.get("queuePressureMultiplier", 1.0))
	return m


func can_buy(id: String) -> Dictionary:
	var u := upgrade(id)
	if u.is_empty():
		return {"ok": false, "reason": "none"}
	if owned.has(id):
		return {"ok": false, "reason": "owned"}
	if days_completed < int(u.unlockDay):
		return {"ok": false, "reason": "locked"}
	if rp < int(u.costRp):
		return {"ok": false, "reason": "rp"}
	return {"ok": true, "reason": ""}


func buy(id: String) -> bool:
	if not can_buy(id).ok:
		return false
	rp -= int(upgrade(id).costRp)
	owned.append(id)
	return true


# ---------------------------------------------------------------- stats

func apply_effect(eff: Dictionary) -> Dictionary:
	var deltas := {}
	for k in STAT_KEYS:
		if eff.has(k):
			var before := int(stats[k])
			var lo := int(campaign.stats[k].min)
			var hi := int(campaign.stats[k].max)
			stats[k] = clampi(before + int(eff[k]), lo, hi)
			var d := int(stats[k]) - before
			if d != 0:
				deltas[k] = d
	if eff.has("rp") and int(eff.rp) != 0:
		rp = max(0, rp + int(eff.rp))
		deltas["rp"] = int(eff.rp)
	return deltas


func stat_label(k: String) -> String:
	return str(campaign.stats[k].label)


## Job specific wording lives in the campaign file; the hotel words are the fallback.
func ui(key: String, fallback: String = "") -> String:
	var u: Dictionary = campaign.get("ui", {})
	return str(u.get(key, fallback))


func job_id() -> String:
	return str(campaign.get("jobId", "hotel-front"))


## True when this day's climax ended in a promotion.
func promoted_on(day_no: int) -> bool:
	return promo_days.has(day_no)


# ---------------------------------------------------------------- rooms

func room(number: String) -> Dictionary:
	for r in rooms:
		if r.number == number:
			return r
	return {}


func room_code_for(number: String, gd: Dictionary = {}) -> String:
	if gd.is_empty():
		gd = guest()
	var r := room(number)
	if r.is_empty():
		return "wrong_type"
	if r.status != "VC":
		return str(r.status)
	if gd.has("expectedRoomType") and r.type != gd.expectedRoomType:
		return "wrong_type"
	return "VC"


func needs_key() -> bool:
	var k: String = guest().get("kind", "")
	if k == "checkin" or k == "vip_english":
		return not g.key_given
	if k == "radio_checkin":
		return g.followup_ready and not g.key_given
	return false


func select_room(number: String) -> void:
	g.selected_room = number
	g.key_ready = false


func encode_key() -> bool:
	if g.selected_room == "":
		return false
	g.key_ready = true
	return true


func target_room() -> String:
	var gd := guest()
	if gd.has("correctRoom"):
		return str(gd.correctRoom)
	if gd.has("targetRoom"):
		return str(gd.targetRoom)
	return ""


## Hand the encoded key to the guest. Returns {ok, code, feedback, deltas, review}.
func give_key() -> Dictionary:
	if not g.key_ready or g.selected_room == "":
		return {"ok": false, "error": "no_key"}
	var gd := guest()
	var num: String = g.selected_room
	var code := room_code_for(num, gd)
	if code == "VC" and num != target_room():
		code = "wrong_type"
	g.key_ready = false
	var res := {"room": num, "code": code}
	if code != "VC":
		var fb: Dictionary = {}
		if gd.has("wrongRoomFeedback") and gd.wrongRoomFeedback.has(code):
			fb = gd.wrongRoomFeedback[code]
		else:
			fb = generic_wrong_feedback(num, code, gd)
		res.ok = false
		res.feedback = fb
		res.deltas = apply_effect(fb.penalty)
		res.review = fb.review
		day_log.mistakes += 1
		_add_review(fb.review, true)
		g.wrong_codes.append(code)
		g.bad = true
		g.selected_room = ""
		return res
	# correct room: the guest is in, so the monitor must stop offering it as an empty room
	res.ok = true
	g.key_given = true
	for r in rooms:
		if r.number == num:
			r.status = "OC"
			r.statusKo = ui("afterGiveStatusKo", "투숙 중, 방금 입실")
			r.note = ui("afterGiveNote", "방금 체크인 완료")
	if gd.kind == "radio_checkin":
		var fu: Dictionary = _choice(g.choice_id).get("followUp", {})
		res.feedback = {"guestLine": fu.get("guestLine", ""), "guestFace": fu.get("guestFace", "happy")}
		res.deltas = {}
		g.resolved = true
		return res
	var cf: Dictionary = gd.correctFeedback
	var eff: Dictionary = cf.effect.duplicate()
	var recovered: bool = g.wrong_codes.size() > 0
	if recovered:
		eff.rp = int(int(eff.get("rp", 0)) / 2)
	else:
		_add_review(cf.review)
	res.feedback = cf
	res.deltas = apply_effect(eff)
	res.recovered = recovered
	res.review = {} if recovered else cf.review
	if gd.kind == "vip_english" and gd.has("replyChoices"):
		g.awaiting_reply = true
	else:
		g.resolved = true
	return res


## Fallback when a guest has no wrongRoomFeedback entry for this code: shipment words at the trade desk, room words at the hotel.
func generic_wrong_feedback(num: String, code: String, gd: Dictionary = {}) -> Dictionary:
	if gd.is_empty():
		gd = guest()
	var initial := "%s**" % str(gd.get("name", "")).substr(0, 1)
	if job_id() == "trade-office":
		var badge := str(campaign.get("statusBadges", {}).get(code, code))
		return {"guestLine": "이 건 맞아요? 우리 주문 조건이랑 서류가 안 맞는데요.", "guestFace": "angry",
			"minjiLine": ("그 건 말고 %s 건에 도장 찍어야지. 주문 조건과 수량부터 다시 봐." % target_room()) if code == "wrong_type" else ("%s 건은 지금 %s 상태야. 일치 뜬 건에만 도장 찍어." % [num, badge]),
			"penalty": GENERIC_WRONG_PENALTY,
			"review": {"stars": 1, "author": initial, "text": "다른 건 서류에 승인이 나서 선적 서류를 다시 받았어요."}}
	return {"guestLine": "여기 제 방 맞아요? 들어가 보니 뭔가 이상한데요.", "guestFace": "angry",
		"minjiLine": ("그 방 말고 하우스키핑이 막 정비해 준 %s호로 구워야지." % target_room()) if code == "wrong_type" else ("%s호는 %s 방이야. VC 뜬 방에만 키 구워." % [num, code]),
		"penalty": GENERIC_WRONG_PENALTY,
		"review": {"stars": 1, "author": initial, "text": "엉뚱한 방 키를 받아서 다시 내려왔어요."}}


func reply(choice_id: String) -> Dictionary:
	var gd := guest()
	for c in gd.get("replyChoices", []):
		if c.id == choice_id:
			g.awaiting_reply = false
			g.resolved = true
			return {"ok": true, "choice": c, "deltas": apply_effect(c.effect)}
	return {"ok": false}


# ---------------------------------------------------------------- choices

func revisit_branch() -> Dictionary:
	var gd := guest()
	if gd.get("kind", "") != "revisit_echo":
		return {}
	var key := "true" if flags.get(gd.branchOnFlag, false) else "false"
	var b: Dictionary = gd.branches[key].duplicate(true)
	b.key = key
	if b.has("openingLineIfFlag"):
		for f in b.openingLineIfFlag.keys():
			if flags.get(f, false):
				b.openingLine = b.openingLineIfFlag[f]
	if b.has("minjiLineIfFlag"):
		for f in b.minjiLineIfFlag.keys():
			if flags.get(f, false):
				b.minjiLine = b.minjiLineIfFlag[f]
	if b.has("choicesIfFlag"):
		for f in b.choicesIfFlag.keys():
			if flags.get(f, false):
				b.choices = b.choicesIfFlag[f]
	return b


func choices() -> Array:
	var gd := guest()
	if gd.get("kind", "") == "revisit_echo":
		return revisit_branch().get("choices", [])
	var by_flag: Dictionary = gd.get("choicesIfFlag", {})
	for f in by_flag.keys():
		if flags.get(f, false):
			return by_flag[f]
	return gd.get("choices", [])


## A guest's first line, or the variant for a memory carried over from an earlier day.
func opening_line():
	return _flag_variant(guest(), "openingLine")


## The rookie's frozen line in a protect_rookie incident, with the same flag variants.
func rookie_line() -> String:
	return str(_flag_variant(guest(), "jihoonLine"))


func _flag_variant(gd: Dictionary, key: String):
	var by_flag: Dictionary = gd.get(key + "IfFlag", {})
	for f in by_flag.keys():
		if flags.get(f, false):
			return by_flag[f]
	return gd.get(key, "")


func choices_for_tools(tools: Array) -> Array:
	var out := []
	for c in choices():
		if tools.has(c.get("tool", "talk_only")):
			out.append(c)
	return out


func _choice(id: String) -> Dictionary:
	for c in choices():
		if c.id == id:
			return c
	return {}


func choose(choice_id: String) -> Dictionary:
	var gd := guest()
	var c := _choice(choice_id)
	if c.is_empty():
		return {"ok": false, "error": "no_choice"}
	if c.get("requiresRadio", false) and not g.radio_done:
		return {"ok": false, "error": "need_radio"}
	if g.choice_id != "":
		return {"ok": false, "error": "already"}
	g.choice_id = choice_id
	var eff: Dictionary = c.get("effect", {})
	var res := {"ok": true, "choice": c, "deltas": apply_effect(eff)}
	if int(eff.get("trust", 0)) < 0:
		g.bad = true
	if c.has("setFlag"):
		for f in c.setFlag.keys():
			flags[f] = c.setFlag[f]
	if c.has("review"):
		_add_review(c.review, int(c.review.get("stars", 5)) <= 1)
	if c.has("shiftLog"):
		day_log.shift_logs.append(c.shiftLog)
	# cash
	var cd := int(eff.get("cashDelta", 0))
	if gd.kind == "cash_audit":
		var cl: Dictionary = day().cashLedger
		var gap := int(cl.countedActual) - int(cl.ledgerExpected) + cd
		# paying a doubled invoice: the gap is the overpayment that left the company, not a closed ledger
		if c.has("auditGap"):
			gap = int(c.auditGap)
		if c.get("ledgerResolved", false):
			gap = 0
			var clue: Dictionary = cl.get("hiddenClue", {})
			if clue.get("revealedBy", "") == choice_id:
				var ref := str(clue.get("ref", "%s호" % str(clue.get("room", ""))))
				day_log.clue = "%s %s %s" % [clue.time, ref, clue.text]
				res.clue = day_log.clue
		day_log.audit_gap = gap
	elif c.has("setFlag") and c.setFlag.get("thuy_cash_unlogged", false):
		day_log.cash_unlogged += cd
	elif cd != 0:
		day_log.cash_logged += cd
	# day 2 owning yesterday's cash
	if gd.kind == "revisit_echo" and cash_carry != 0 and c.get("tool", "") == "pms":
		carry_resolved = true
		res.carry_resolved = true
	# follow up (radio early check-in)
	if c.has("followUp"):
		g.pending_followup = true
	else:
		g.resolved = true
	# promotion
	if gd.kind == "overbooking_climax":
		if c.get("promotion", false):
			promoted = true
			if not promo_days.has(day_number()):
				promo_days.append(day_number())
			var p: Dictionary = gd.promotion
			floor_no = int(p.toFloor)
			rank_title = str(p.newRankTitle)
			res.promoted = true
		else:
			res.promoted = false
	return res


## Housekeeping finished: flip the room code and ask for a key.
func complete_followup() -> Dictionary:
	if not g.pending_followup:
		return {}
	var fu: Dictionary = _choice(g.choice_id).followUp
	var ch: Dictionary = fu.get("roomStatusChange", {})
	if not ch.is_empty():
		for r in rooms:
			if r.number == ch.room:
				r.status = ch.to
				r.statusKo = campaign.roomStatusCodes.get(ch.to, r.statusKo).split(".")[0]
				if ch.to == "VC":
					r.note = str(fu.get("roomNote", ui("followUpNote", "하우스키핑 방금 정비 완료")))
	g.pending_followup = false
	g.followup_ready = fu.get("issueKey", false)
	g.selected_room = ""
	if not g.followup_ready:
		g.resolved = true
	return fu


# ---------------------------------------------------------------- reviews

## One review per guest: a later review replaces the earlier one, but a 1-star
## mistake review is never softened by a later, kinder one from the same guest.
func _add_review(review: Dictionary, mistake := false) -> void:
	var gid := str(guest().get("id", ""))
	var rv := review.duplicate(true)
	rv.guest_id = gid
	rv.mistake = mistake or bool(review.get("mistake", false))
	var revs: Array = day_log.reviews
	for i in revs.size():
		if gid != "" and str(revs[i].get("guest_id", "")) == gid:
			if bool(revs[i].get("mistake", false)) and not rv.mistake:
				return
			revs[i] = rv
			return
	revs.append(rv)


# ---------------------------------------------------------------- hints & lines

## Minji's hint, preferring a flag-specific variant when that flag is set.
func hint_text() -> String:
	var gd := guest()
	if gd.is_empty():
		return ""
	var by_flag: Dictionary = gd.get("minjiHintIfFlag", {})
	for f in by_flag.keys():
		if flags.get(f, false):
			return str(by_flag[f])
	return str(gd.get("minjiHint", ""))


## Patience line for at50/at80, preferring the current revisit branch's own lines.
## Returns the raw value: a String, or an {en, ko} Dictionary the caller reads in the current language.
func patience_line(ev: String) -> Variant:
	var gd := guest()
	if gd.is_empty():
		return ""
	var lines: Dictionary = gd.get("patienceLines", {})
	if gd.get("kind", "") == "revisit_echo":
		var b := revisit_branch()
		if b.has("patienceLines"):
			lines = b.patienceLines
	var v = lines.get(ev, "")
	return v if typeof(v) == TYPE_DICTIONARY else str(v)


## True when the guest's waiting lines are warm (no angry face on at80).
func patience_warm() -> bool:
	var gd := guest()
	return gd.get("kind", "") == "revisit_echo" and revisit_branch().has("patienceLines")


# ---------------------------------------------------------------- patience

func patience_frac() -> float:
	var sec := float(guest().get("patienceSec", 60))
	return clampf(g.patience_elapsed / sec, 0.0, 1.0)


func tick_patience(dt: float, slow: bool) -> Array:
	var ev := []
	if guest().is_empty() or g.resolved or g.pending_followup or g.awaiting_reply:
		return ev
	var rate := patience_multiplier() * (0.35 if slow else 1.0)
	g.patience_elapsed += dt * rate
	var f := patience_frac()
	if f >= 0.5 and not g.at50:
		g.at50 = true
		ev.append("at50")
	if f >= 0.8 and not g.at80:
		g.at80 = true
		ev.append("at80")
	if f >= 1.0 and not g.timed_out:
		g.timed_out = true
		g.timeout_deltas = apply_effect(TIMEOUT_PENALTY)
		ev.append("timeout")
	return ev


# ---------------------------------------------------------------- flow

func finish_guest() -> bool:
	var gd := guest()
	if gd.is_empty():
		return false
	day_log.served += 1
	day_log.lessons.append(gd.valueLesson)
	if g.bad:
		day_log.lessons_bad.append(gd.valueLesson)
	guest_index += 1
	if guest_index >= guest_count():
		day_over = true
		return false
	begin_guest()
	return true


func cash_diff_today() -> int:
	var carry := 0 if carry_resolved else cash_carry
	return carry + int(day_log.cash_unlogged) + int(day_log.audit_gap)


func end_day() -> Dictionary:
	var revs: Array = day_log.reviews
	var stars_sum := 0
	for r in revs:
		stars_sum += int(r.stars)
	var avg := float(stars_sum) / revs.size() if revs.size() > 0 else 0.0
	var lesson := ""
	if day_log.lessons_bad.size() > 0:
		lesson = day_log.lessons_bad[0]
	elif day_log.lessons.size() > 0:
		lesson = day_log.lessons[day_log.lessons.size() - 1]
	var shown := revs.slice(max(0, revs.size() - 3))
	var summary := {
		"day": day_number(),
		"rank": rank_title,
		"served": int(day_log.served),
		"mistakes": int(day_log.mistakes),
		"cash_diff": cash_diff_today(),
		"cash_logged": int(day_log.cash_logged),
		"rp_earned": rp - int(day_log.rp_start),
		"rp_total": rp,
		"stars": avg,
		"reviews": shown,
		"shift_logs": day_log.shift_logs.duplicate(),
		"clue": day_log.clue,
		"lesson": lesson,
		"stats": stats.duplicate(),
		"promoted": promoted,
	}
	days_completed = max(days_completed, day_number())
	history.append(summary)
	day_over = true
	return summary


func advance_day() -> bool:
	if day_index < day_count() - 1:
		day_index += 1
		start_day()
		return true
	campaign_done = true
	return false


# ---------------------------------------------------------------- save

func to_dict(phase: String = "brief") -> Dictionary:
	return {
		"version": SAVE_VERSION,
		"job": job_id(),
		"phase": phase,
		"day_index": day_index,
		"stats": stats.duplicate(),
		"rp": rp,
		"owned": owned.duplicate(),
		"flags": flags.duplicate(),
		"promoted": promoted,
		"promo_days": promo_days.duplicate(),
		"floor_no": floor_no,
		"rank_title": rank_title,
		"days_completed": days_completed,
		"campaign_done": campaign_done,
		"history": history.duplicate(true),
	}


func from_dict(d: Dictionary) -> bool:
	if int(d.get("version", 0)) != SAVE_VERSION:
		return false
	# a save from the other job's slot never loads into this campaign (saves from before the split carry no job)
	if d.has("job") and str(d.job) != job_id():
		return false
	day_index = clampi(int(d.day_index), 0, day_count() - 1)
	stats = {}
	for k in STAT_KEYS:
		stats[k] = int(d.stats.get(k, campaign.stats[k].start))
	rp = int(d.rp)
	owned = Array(d.owned)
	flags = Dictionary(d.flags)
	promoted = bool(d.promoted)
	promo_days = []
	for x in d.get("promo_days", []):
		promo_days.append(int(x))
	# saves from before promo_days only knew one climax: the first climax day
	if promoted and promo_days.is_empty():
		for dd in campaign.days:
			for gg in dd.guests:
				if gg.get("kind", "") == "overbooking_climax" and promo_days.is_empty():
					promo_days.append(int(dd.day))
	floor_no = int(d.floor_no)
	rank_title = str(d.rank_title)
	days_completed = int(d.days_completed)
	campaign_done = bool(d.get("campaign_done", false))
	history = Array(d.get("history", []))
	# a run that finished the shorter campaign carries on into the days added since
	extended = campaign_done and days_completed < day_count()
	if extended:
		campaign_done = false
	start_day(true)
	return true


func save_to(path: String, phase: String = "brief") -> bool:
	var f := FileAccess.open(path, FileAccess.WRITE)
	if f == null:
		return false
	f.store_string(JSON.stringify(to_dict(phase), "\t"))
	f.close()
	return true


func load_from(path: String) -> Dictionary:
	var d = _read_json(path)
	if typeof(d) != TYPE_DICTIONARY:
		return {}
	if not from_dict(d):
		return {}
	return d


# ---------------------------------------------------------------- text helpers

static func line(v, lang: String = "ko") -> String:
	if typeof(v) == TYPE_DICTIONARY:
		if v.has(lang):
			return str(v[lang])
		if v.has("ko"):
			return str(v.ko)
		return str(v.values()[0])
	return str(v)


static func won(n: int) -> String:
	var neg := n < 0
	var s := str(abs(n))
	var out := ""
	var cnt := 0
	for i in range(s.length() - 1, -1, -1):
		out = s[i] + out
		cnt += 1
		if cnt % 3 == 0 and i > 0:
			out = "," + out
	return ("-" if neg else "") + out + "원"
