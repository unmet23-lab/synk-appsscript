// 프런트 데스크와 트레이드 데스크 데이터 점검: JSON 파싱, 금지 낱말, 상호와 연락처, 기호, 구조, 숫자
const fs = require('fs');
const path = require('path');

const dir = __dirname;
const banned = ['추천', '적합', '합격', '검증', '보장', '점수', '등급'];
const brands = /롯데|신라|힐튼|메리어트|하얏트|노보텔|이비스|조선|워커힐|인터컨티넨탈|포시즌|야놀자|여기어때|아고다|부킹닷컴|에어비앤비|트립닷컴|익스피디아|네이버|카카오|쿠팡|삼성|현대|LG전자|머스크|HMM|OPERA|WINGS|hilton|marriott|hyatt|agoda|booking\.com|airbnb|maersk|dhl|fedex|amazon|alibaba/i;
const contact = /[\w.+-]+@[\w-]+\.[\w.]+|\b0\d{1,2}-\d{3,4}-\d{4}\b|\b01[016789]\d{7,8}\b|\+\d{1,3}[ -]?\d{2,4}[ -]?\d{3,4}[ -]?\d{4}/;
const marks = /[·ㆍ・—–―]/;

let fail = 0;
const bad = (msg) => { fail++; console.log('걸림:', msg); };

const JOBS = [
  {
    name: '호텔 프런트',
    campaign: 'hotel_front_campaign.json',
    upgrades: 'upgrades.json',
    days: 5,
    guests: 15,
    roomsPerDay: 6,
    finalFloor: 4,
    finalRank: '총지배인',
    climaxes: 2,
    want: {
      fast_encoder: [35, 1], espresso_bar: [45, 1], rookie_jihoon: [55, 2], luxury_remodel: [65, 2],
      vip_concierge_tablet: [80, 3], executive_lounge_kit: [95, 4],
    },
    wantEffect: {
      vip_concierge_tablet: { patienceDecayMultiplier: 0.8 },
      executive_lounge_kit: { satisfactionBonusPerGuest: 3, hotelLook: '5성급' },
    },
    auditCover: true,
    flags: ['thuy_honest_refund', 'thuy_cash_unlogged', 'jihoon_protected', 'jihoon_hurt', 'suite_overpromise'],
    dayMeta: { 4: [3, '당직지배인', 'hotel_gm'], 5: [3, '총지배인 후보', 'hotel_gm'] },
    statLabels: ['손님 기분', '호텔 믿음', '내 멘탈'],
  },
  {
    name: '해외영업과 무역',
    campaign: 'trade_office_campaign.json',
    upgrades: 'trade_upgrades.json',
    days: 3,
    guests: 9,
    roomsPerDay: 6,
    finalFloor: 3,
    finalRank: '해외영업 팀장',
    climaxes: 1,
    want: { erp_macro_sheet: [35, 1], world_clock_dashboard: [45, 1], junior_intern_support: [55, 2], vip_sample_showroom: [65, 2] },
    wantEffect: {
      erp_macro_sheet: { encodeTimeMultiplier: 0.5 },
      world_clock_dashboard: { patienceDecayMultiplier: 0.75 },
      junior_intern_support: { assistCheckinFromDay: 3, queuePressureMultiplier: 0.8 },
      vip_sample_showroom: { satisfactionBonusPerGuest: 2, hotelLook: '글로벌 쇼룸' },
    },
    flags: ['kang_email_habit', 'kang_quote_delayed', 'rachel_claim_pro'],
    dayMeta: { 1: [1, '해외영업 신입', 'trade_morning'], 2: [2, '해외영업 대리', 'trade_afternoon'], 3: [2, '해외영업 과장 후보', 'trade_evening'] },
    statLabels: ['바이어 신뢰', '회사 실적', '내 멘탈'],
    order: ['t1_minh_bl_draft', 't1_verbal_discount', 't1_choi_delay', 't2_lukas_incoterms', 't2_minh_fta_co', 't2_rachel_claim', 't3_demurrage_audit', 't3_rollover_emergency', 't3_rachel_annual_contract'],
  },
];

const kinds = ['checkin', 'pos_conflict', 'radio_checkin', 'revisit_echo', 'pms_dispute', 'vip_english', 'cash_audit', 'protect_rookie', 'overbooking_climax'];
const threeChoiceKinds = ['pos_conflict', 'radio_checkin', 'pms_dispute', 'cash_audit', 'protect_rookie', 'overbooking_climax'];
const hairs = ['short', 'bob', 'beret', 'glasses', 'sunglasses', 'cap', 'bun'];
const props = ['suitcase', 'backpack', 'coffee', 'baby_bag', 'none'];
const faces = ['happy', 'angry', 'relieved', 'shocked', 'neutral'];
const artDir = path.join(dir, '..', 'assets', 'art');

function textCheck(f, t) {
  for (const w of banned) {
    const n = t.split(w).length - 1;
    if (n) bad(`${f} 금지 낱말 「${w}」 ${n}건`);
  }
  const b = t.match(brands); if (b) bad(`${f} 상호 「${b[0]}」`);
  const c = t.match(contact); if (c) bad(`${f} 연락처 「${c[0]}」`);
  const m = t.match(marks); if (m) bad(`${f} 기호 「${m[0]}」`);
}

// 지정한 값이 모두 그대로인지
const sameEffect = (a, b) => Object.entries(b).every(([k, v]) => a && a[k] === v);

let parsed = 0;
let totalGuests = 0;
let totalChoices = 0;
let totalUpgrades = 0;
textCheck('README.md', fs.readFileSync(path.join(dir, 'README.md'), 'utf8'));

for (const job of JOBS) {
  const ct = fs.readFileSync(path.join(dir, job.campaign), 'utf8');
  const ut = fs.readFileSync(path.join(dir, job.upgrades), 'utf8');
  textCheck(job.campaign, ct);
  textCheck(job.upgrades, ut);
  const camp = JSON.parse(ct);
  const up = JSON.parse(ut);
  parsed += 2;
  const tag = job.name;

  // 지표 이름과 배역
  job.statLabels.forEach((l, i) => {
    const k = ['satisfaction', 'trust', 'mental'][i];
    if (!camp.stats[k] || camp.stats[k].label !== l) bad(`${tag} 지표 ${k} 이름이 「${l}」가 아님`);
  });
  const side = camp.sidekick || 'minji';
  if (!camp.cast[side]) bad(`${tag} 옆자리 배역 ${side} 없음`);
  if (!Array.isArray(camp.careerRoadmap) || camp.careerRoadmap.length !== job.finalFloor) bad(`${tag} 커리어 로드맵 ${job.finalFloor}층이 아님`);
  else {
    const top = camp.careerRoadmap[camp.careerRoadmap.length - 1];
    if (top.floor !== job.finalFloor || top.rankTitle !== job.finalRank) bad(`${tag} 로드맵 맨 위가 ${job.finalFloor}층 ${job.finalRank}가 아님`);
  }

  // 날과 손님
  const guests = camp.days.flatMap((d) => d.guests);
  totalGuests += guests.length;
  if (camp.days.length !== job.days) bad(`${tag} 날 수 ${camp.days.length}`);
  if (guests.length !== job.guests) bad(`${tag} 손님 ${guests.length}명`);
  for (const k of kinds) if (!guests.some((g) => g.kind === k)) bad(`${tag} kind ${k} 없음`);
  const ids = guests.map((g) => g.id);
  if (new Set(ids).size !== ids.length) bad(`${tag} 손님 id가 겹침`);
  if (job.order && ids.join() !== job.order.join()) bad(`${tag} 손님 순서 ${ids.join()}`);
  camp.days.forEach((d, i) => {
    for (const k of ['day', 'floor', 'rankTitle', 'hotelTier', 'shiftLabel', 'lighting', 'morningBrief', 'rooms', 'cashLedger', 'guests']) if (d[k] === undefined) bad(`${tag} Day ${d.day} ${k} 없음`);
    if (d.day !== i + 1) bad(`${tag} ${i + 1}번째 날 번호 ${d.day}`);
    if (d.rooms.length !== job.roomsPerDay) bad(`${tag} Day ${d.day} 칸 ${d.rooms.length}개`);
    if (d.guests.length !== 3) bad(`${tag} Day ${d.day} 손님 ${d.guests.length}명`);
    const nums = d.rooms.map((r) => r.number);
    if (new Set(nums).size !== nums.length) bad(`${tag} Day ${d.day} 칸 번호 겹침`);
    for (const r of d.rooms) if (!['VC', 'VD', 'OC', 'OD', 'OOO'].includes(r.status)) bad(`${tag} ${r.number} 상태 ${r.status}`);
    const meta = job.dayMeta[d.day];
    if (meta && (d.floor !== meta[0] || d.rankTitle !== meta[1] || d.lighting !== meta[2])) bad(`${tag} Day ${d.day} 층, 직함, 조명이 ${meta.join(' ')}가 아님`);
    for (const ln of d.morningBrief) if (!camp.cast[ln.speaker]) bad(`${tag} Day ${d.day} 브리핑 화자 ${ln.speaker}`);
    // 시재와 정산표: 합계와 차액이 숫자로 맞아야 함
    const cl = d.cashLedger;
    if (cl.entries) {
      const sum = cl.entries.reduce((a, e) => a + e.amount, 0);
      if (sum !== cl.ledgerExpected) bad(`${tag} Day ${d.day} 정산 내역 합계 ${sum}, 장부 ${cl.ledgerExpected}`);
      if (cl.countedActual - cl.ledgerExpected !== cl.diff) bad(`${tag} Day ${d.day} 실물 ${cl.countedActual} 빼기 장부 ${cl.ledgerExpected}가 차이 ${cl.diff}가 아님`);
      const clue = cl.hiddenClue;
      if (!clue || clue.amount !== Math.abs(cl.diff)) bad(`${tag} Day ${d.day} 숨은 단서 금액이 차이와 다름`);
      const audit = d.guests.find((g) => g.kind === 'cash_audit');
      if (!audit) bad(`${tag} Day ${d.day} 정산 내역이 있는데 감사 손님이 없음`);
      else {
        const av = audit.auditView;
        if (av.ledgerAmount !== cl.ledgerExpected || av.countAmount !== cl.countedActual || av.gapAmount !== Math.abs(cl.diff)) bad(`${tag} ${audit.id} 감사 화면 숫자가 정산 내역과 다름`);
        const rev = audit.choices.find((c) => c.id === clue.revealedBy);
        if (!rev || !rev.ledgerResolved) bad(`${tag} ${audit.id} 단서를 여는 선택지가 정산을 맞추지 않음`);
        // 호텔은 사비로 숫자만 덮는 선택지가 있고, 무역은 맞추지 않은 선택지가 모두 차이를 남겨야 함
        // auditGap은 Godot에서 int()로 읽으므로 문자열 "0" 같은 값은 차액을 0원으로 지워 버림: 유한한 숫자만 받음
        for (const c of audit.choices) if (c.auditGap !== undefined && (typeof c.auditGap !== 'number' || !Number.isFinite(c.auditGap))) bad(`${tag} ${audit.id}.${c.id} auditGap ${JSON.stringify(c.auditGap)}이 유한한 숫자가 아님`);
        const gapAfter = (c) => (c.ledgerResolved ? 0 : c.auditGap !== undefined ? (typeof c.auditGap === 'number' && Number.isFinite(c.auditGap) ? c.auditGap : NaN) : cl.diff + (c.effect.cashDelta || 0));
        if (job.auditCover && !audit.choices.some((c) => !c.ledgerResolved && gapAfter(c) === 0)) bad(`${tag} ${audit.id} 숫자만 덮는 선택지의 cashDelta가 차이를 메우지 않음`);
        if (!job.auditCover) for (const c of audit.choices) if (!c.ledgerResolved && gapAfter(c) === 0) bad(`${tag} ${audit.id}.${c.id} 대조 없이 정산 차이가 0원으로 사라짐`);
        const resolvedGap = audit.choices.filter((c) => c.ledgerResolved).map(gapAfter);
        if (!resolvedGap.length || resolvedGap.some((v) => v !== 0)) bad(`${tag} ${audit.id} 대조 선택지의 정산 차이가 0원이 아님`);
      }
      // 단서에 적힌 금액 글자도 같은 숫자
      if (clue && !clue.text.includes(clue.amount.toLocaleString('en-US'))) bad(`${tag} Day ${d.day} 단서 글에 ${clue.amount.toLocaleString('en-US')}원이 없음`);
    } else if (cl.ledgerExpected !== cl.openingFloat) bad(`${tag} Day ${d.day} 시작 시재와 장부가 다름`);
  });

  const allChoices = [];
  for (const g of guests) {
    for (const k of ['id', 'name', 'roleTag', 'arrivalTime', 'patienceSec', 'appearance', 'kind', 'openingLine', 'minjiHint', 'patienceLines', 'valueLesson']) if (g[k] === undefined) bad(`${g.id} ${k} 없음`);
    if (g.patienceSec < 45 || g.patienceSec > 75) bad(`${g.id} patienceSec ${g.patienceSec}`);
    if (!hairs.includes(g.appearance.hairStyle)) bad(`${g.id} hairStyle`);
    if (!props.includes(g.appearance.prop)) bad(`${g.id} prop`);
    if (g.openingFace && !faces.includes(g.openingFace)) bad(`${g.id} openingFace`);
    if (g.hintBy && !camp.cast[g.hintBy]) bad(`${g.id} hintBy ${g.hintBy}`);
    for (const f of Object.keys(g.openingLineIfFlag || {})) if (!camp.days.flatMap((d) => d.guests).some((x) => JSON.stringify(x).includes(`"${f}"`) && x !== g)) bad(`${g.id} openingLineIfFlag ${f}를 세우는 곳 없음`);
    const day = camp.days.find((d) => d.guests.includes(g));
    if (g.wrongRoomFeedback) for (const k of ['VD', 'OC', 'OD', 'OOO', 'wrong_type']) {
      const w = g.wrongRoomFeedback[k];
      if (!w || !w.guestLine || !w.minjiLine || !w.penalty || !w.review || w.review.stars !== 1) bad(`${g.id} wrongRoomFeedback.${k}`);
    }
    if (g.correctRoom) {
      const r = day.rooms.find((x) => x.number === g.correctRoom);
      if (!r || r.status !== 'VC' || r.type !== g.expectedRoomType) bad(`${g.id} correctRoom이 VC ${g.expectedRoomType}가 아님`);
      const others = day.rooms.filter((x) => x.status === 'VC' && x.type === g.expectedRoomType && x.number !== g.correctRoom);
      if (others.length) bad(`${g.id} 정답 칸이 둘 이상`);
      if (g.passport && g.passport.roomType !== g.expectedRoomType) bad(`${g.id} 서류의 타입과 정답 타입이 다름`);
      if (g.pmsAssignment) {
        const a = day.rooms.find((x) => x.number === g.pmsAssignment.room);
        if (!a || a.number === g.correctRoom) bad(`${g.id} 자동 배정 함정 칸이 없거나 정답과 같음`);
      }
    }
    if (g.kind === 'radio_checkin') {
      const r = day.rooms.find((x) => x.number === g.targetRoom);
      const fu = (g.choices || []).find((c) => c.followUp);
      if (!r || r.type !== g.expectedRoomType || !fu) bad(`${g.id} 무전 뒤 열 칸 ${g.targetRoom}`);
      else {
        const ch = fu.followUp.roomStatusChange;
        if (ch.room !== g.targetRoom || ch.from !== r.status || ch.to !== 'VC' || !fu.followUp.issueKey) bad(`${g.id} followUp 상태 변화가 ${r.status}에서 VC가 아님`);
      }
    }
    const branchSets = Object.values(g.branches || {}).flatMap((b) => [b.choices || [], ...Object.values(b.choicesIfFlag || {})]);
    const guestSets = [g.choices || [], ...Object.values(g.choicesIfFlag || {})];
    const cs = [...guestSets.flat(), ...branchSets.flat()];
    for (const c of cs) if (c.followUp && c.followUp.waitSec !== undefined) bad(`${g.id}.${c.id} followUp.waitSec는 waitMin으로 써요`);
    if (threeChoiceKinds.includes(g.kind)) for (const set of guestSets) if (set.length !== 3) bad(`${g.id} 선택지 ${set.length}개`);
    if (g.kind === 'revisit_echo') for (const set of branchSets) if (set.length < 1) bad(`${g.id} 분기 선택지 없음`);
    for (const set of [...guestSets, ...branchSets]) {
      const sid = set.map((c) => c.id);
      if (new Set(sid).size !== sid.length) bad(`${g.id} 선택지 id 겹침`);
    }
    for (const c of cs) {
      allChoices.push([g.id, c]);
      if (c.guestFace && !faces.includes(c.guestFace)) bad(`${g.id}.${c.id} 표정`);
      if (c.jihoonFace && !faces.includes(c.jihoonFace)) bad(`${g.id}.${c.id} 지훈 표정`);
      if (c.tool && !camp.tools[c.tool]) bad(`${g.id}.${c.id} 도구 ${c.tool} 이름 없음`);
    }
    if (g.kind === 'pos_conflict') {
      const tools = g.choices.map((c) => c.tool).sort().join();
      if (tools !== 'cash_box,pos_cancel,talk_only') bad(`${g.id} pos_conflict 도구 3종 아님`);
    }
    if (g.kind === 'overbooking_climax') {
      const sb = g.statusBoard;
      if (sb.totalRooms - sb.inHouse - sb.outOfOrder !== sb.available || sb.arrivalsConfirmed - sb.available !== sb.shortage) bad(`${g.id} 현황판 셈`);
      const fmt = (n) => n.toLocaleString('en-US');
      for (const n of [sb.totalRooms, sb.inHouse, sb.outOfOrder, sb.available, sb.arrivalsConfirmed]) if (!sb.formula.includes(fmt(n))) bad(`${g.id} 현황판 식에 ${fmt(n)}이 없음`);
      const win = g.choices.filter((c) => c.promotion === true);
      if (win.length !== 1 || win[0].id !== g.promotion.onChoice || !win[0].requiresRadio) bad(`${g.id} 승급 선택지가 하나가 아니거나 무전 승인이 없음`);
      if (!g.promotion.speakerName || !g.promotion.speakerAvatar) bad(`${g.id} 승급 카드 화자 없음`);
      if (g.promotion.fromFloor !== day.floor) bad(`${g.id} 승급 시작 층이 그날 층과 다름`);
      if (!fs.existsSync(path.join(artDir, 'avatars', g.promotion.speakerAvatar + '.webp'))) bad(`${g.id} 승급 화자 그림 없음`);
    }
  }
  totalChoices += allChoices.length;

  // 승급: 마지막 날 클라이맥스가 최종 층과 직함으로 올림
  const climaxes = guests.filter((g) => g.kind === 'overbooking_climax');
  if (climaxes.length !== job.climaxes) bad(`${tag} 승급 사건 ${climaxes.length}개`);
  const last = camp.days[camp.days.length - 1].guests.find((g) => g.kind === 'overbooking_climax');
  if (!last || last.promotion.toFloor !== job.finalFloor || last.promotion.newRankTitle !== job.finalRank) bad(`${tag} 마지막 승급이 ${job.finalFloor}층 ${job.finalRank}가 아님`);

  // 플래그는 세우는 곳과 읽는 곳이 모두 있어야 함
  for (const f of job.flags) {
    const set = allChoices.some(([, c]) => c.setFlag && Object.prototype.hasOwnProperty.call(c.setFlag, f));
    const read = guests.some((g) => g.branchOnFlag === f || JSON.stringify(g.openingLineIfFlag || {}).includes(f) || JSON.stringify(g.minjiHintIfFlag || {}).includes(f) || JSON.stringify(g.choicesIfFlag || {}).includes(f) || JSON.stringify(g.branches || {}).includes(`"${f}"`))
      || camp.days.some((d) => JSON.stringify(d.cashLedger).includes(f));
    if (!set) bad(`${tag} 플래그 ${f}를 세우는 선택지 없음`);
    if (!read) bad(`${tag} 플래그 ${f}를 읽는 곳 없음`);
  }

  // 인물 그림: 손님 id나 배역이 실제 그림 파일로 이어지는지
  const alias = {
    d2_thuy_revisit: 'd1_nguyen_thuy', d4_group_crisis: 'd2_lee_kangmin', d5_staff_burnout: 'minji', d5_revenue_audit: 'manager',
    t1_minh_bl_draft: 'trade_buyer_minh', t2_minh_fta_co: 'trade_buyer_minh', t1_verbal_discount: 'trade_lead_kang', t3_demurrage_audit: 'trade_lead_kang',
    t1_choi_delay: 'trade_factory_choi', t3_rollover_emergency: 'trade_factory_choi', t2_lukas_incoterms: 'trade_buyer_lukas',
    t2_rachel_claim: 'trade_buyer_rachel', t3_rachel_annual_contract: 'trade_buyer_rachel',
  };
  for (const g of guests) {
    const key = alias[g.id] || g.id;
    if (!fs.existsSync(path.join(artDir, 'characters', key + '_neutral.webp'))) bad(`${g.id} 인물 그림 ${key}_neutral.webp 없음`);
  }
  for (const [k, c] of Object.entries(camp.cast)) if (c.avatar && !fs.existsSync(path.join(artDir, 'avatars', c.avatar + '.webp'))) bad(`${tag} 배역 ${k} 아바타 없음`);

  // 한국어 말풍선 길이(18~45자, 영어 응대는 제외)
  for (const [gid, c] of allChoices) {
    const s = c.say || '';
    if (/[가-힣]/.test(s) && (s.length < 18 || s.length > 45)) bad(`${gid}.${c.id} 말풍선 ${s.length}자: ${s}`);
  }

  // 업그레이드
  totalUpgrades += up.upgrades.length;
  if (up.upgrades.length !== Object.keys(job.want).length) bad(`${tag} 업그레이드 ${up.upgrades.length}종`);
  for (const [id, [cost, unlock]] of Object.entries(job.want)) {
    const u = up.upgrades.find((x) => x.id === id);
    if (!u || u.costRp !== cost || u.unlockDay !== unlock || !u.scene3d || !u.effect) bad(`${tag} 업그레이드 ${id}`);
    else {
      if (job.wantEffect[id] && !sameEffect(u.effect, job.wantEffect[id])) bad(`${tag} 업그레이드 ${id} 효과`);
      if (!u.art || !fs.existsSync(path.join(artDir, u.art))) bad(`${tag} 업그레이드 ${id} 그림 없음`);
    }
  }
  console.log(`${tag}: ${camp.days.length}일, 손님 ${guests.length}명, kind ${new Set(guests.map((g) => g.kind)).size}종, 선택지 ${allChoices.length}개, 업그레이드 ${up.upgrades.length}종`);
}

// 호텔 기존 Day 1~3 고정 사실
const hotel = JSON.parse(fs.readFileSync(path.join(dir, 'hotel_front_campaign.json'), 'utf8'));
const pos = hotel.days[0].guests.find((g) => g.kind === 'pos_conflict');
if (pos.choices.find((c) => c.tool === 'cash_box').effect.cashDelta !== -180000) bad('호텔 Day 1 금고 cashDelta');
const cl3 = hotel.days[2].cashLedger;
if (cl3.ledgerExpected - cl3.countedActual !== 30000) bad('호텔 Day 3 시재 차이 3만 원이 아님');
const d3 = hotel.days[2].guests.find((g) => g.kind === 'overbooking_climax');
if (d3.promotion.toFloor !== 3 || d3.promotion.newRankTitle !== '당직지배인') bad('호텔 Day 3 승급이 3층 당직지배인이 아님');

console.log(`JSON 파싱: ${parsed}개 통과, 손님 ${totalGuests}명, 선택지 ${totalChoices}개, 업그레이드 ${totalUpgrades}종`);
console.log(fail ? `걸림 ${fail}건` : '걸림 0건');
process.exit(fail ? 1 : 0);
