// 프런트 데스크 데이터 점검: JSON 파싱, 금지 낱말, 상호와 연락처, 기호, 구조
const fs = require('fs');
const path = require('path');

const dir = __dirname;
const files = ['hotel_front_campaign.json', 'upgrades.json', 'README.md'];
const banned = ['추천', '적합', '합격', '검증', '보장', '점수', '등급'];
const brands = /롯데|신라|힐튼|메리어트|하얏트|노보텔|이비스|조선|워커힐|인터컨티넨탈|포시즌|야놀자|여기어때|아고다|부킹닷컴|에어비앤비|트립닷컴|익스피디아|네이버|카카오|OPERA|WINGS|hilton|marriott|hyatt|agoda|booking\.com|airbnb/i;
const contact = /[\w.+-]+@[\w-]+\.[\w.]+|\b0\d{1,2}-\d{3,4}-\d{4}\b|\b01[016789]\d{7,8}\b/;
const marks = /[·ㆍ・—–―]/;

let fail = 0;
const bad = (msg) => { fail++; console.log('걸림:', msg); };

const texts = {};
for (const f of files) texts[f] = fs.readFileSync(path.join(dir, f), 'utf8');

const camp = JSON.parse(texts['hotel_front_campaign.json']);
const up = JSON.parse(texts['upgrades.json']);
console.log('JSON 파싱: 2개 통과');

for (const f of files) {
  const t = texts[f];
  for (const w of banned) {
    const n = t.split(w).length - 1;
    if (n) bad(`${f} 금지 낱말 「${w}」 ${n}건`);
  }
  const b = t.match(brands); if (b) bad(`${f} 상호 「${b[0]}」`);
  const c = t.match(contact); if (c) bad(`${f} 연락처 「${c[0]}」`);
  const m = t.match(marks); if (m) bad(`${f} 기호 「${m[0]}」`);
}

// 구조
const guests = camp.days.flatMap((d) => d.guests);
if (camp.days.length !== 3) bad('날 수가 3이 아님');
if (guests.length !== 9) bad(`손님 ${guests.length}명`);
const kinds = ['checkin', 'pos_conflict', 'radio_checkin', 'revisit_echo', 'pms_dispute', 'vip_english', 'cash_audit', 'protect_rookie', 'overbooking_climax'];
for (const k of kinds) if (!guests.some((g) => g.kind === k)) bad(`kind ${k} 없음`);
const hairs = ['short', 'bob', 'beret', 'glasses', 'sunglasses', 'cap', 'bun'];
const props = ['suitcase', 'backpack', 'coffee', 'baby_bag', 'none'];
const faces = ['happy', 'angry', 'relieved', 'shocked'];
for (const d of camp.days) {
  for (const k of ['day', 'floor', 'rankTitle', 'hotelTier', 'shiftLabel', 'lighting', 'morningBrief', 'rooms', 'cashLedger', 'guests']) if (d[k] === undefined) bad(`Day ${d.day} ${k} 없음`);
  if (d.rooms.length !== 6) bad(`Day ${d.day} 객실 ${d.rooms.length}개`);
  if (d.guests.length !== 3) bad(`Day ${d.day} 손님 ${d.guests.length}명`);
}
const allChoices = [];
for (const g of guests) {
  for (const k of ['id', 'name', 'roleTag', 'arrivalTime', 'patienceSec', 'appearance', 'kind', 'openingLine', 'minjiHint', 'patienceLines', 'valueLesson']) if (g[k] === undefined) bad(`${g.id} ${k} 없음`);
  if (g.patienceSec < 45 || g.patienceSec > 75) bad(`${g.id} patienceSec ${g.patienceSec}`);
  if (!hairs.includes(g.appearance.hairStyle)) bad(`${g.id} hairStyle`);
  if (!props.includes(g.appearance.prop)) bad(`${g.id} prop`);
  if (g.wrongRoomFeedback) for (const k of ['VD', 'OC', 'OD', 'OOO', 'wrong_type']) {
    const w = g.wrongRoomFeedback[k];
    if (!w || !w.guestLine || !w.minjiLine || !w.penalty || !w.review || w.review.stars !== 1) bad(`${g.id} wrongRoomFeedback.${k}`);
  }
  if (g.correctRoom) {
    const day = camp.days.find((d) => d.guests.includes(g));
    const r = day.rooms.find((x) => x.number === g.correctRoom);
    if (!r || r.status !== 'VC' || r.type !== g.expectedRoomType) bad(`${g.id} correctRoom이 VC ${g.expectedRoomType}가 아님`);
    const others = day.rooms.filter((x) => x.status === 'VC' && x.type === g.expectedRoomType && x.number !== g.correctRoom);
    if (others.length) bad(`${g.id} 정답 방이 둘 이상`);
  }
  const branchSets = Object.values(g.branches || {}).flatMap((b) => [b.choices || [], ...Object.values(b.choicesIfFlag || {})]);
  const cs = [...(g.choices || []), ...branchSets.flat()];
  for (const c of cs) if (c.followUp && c.followUp.waitSec !== undefined) bad(`${g.id}.${c.id} followUp.waitSec는 waitMin으로 써요`);
  if (['pos_conflict', 'radio_checkin', 'pms_dispute', 'cash_audit', 'protect_rookie', 'overbooking_climax'].includes(g.kind) && cs.length !== 3) bad(`${g.id} 선택지 ${cs.length}개`);
  for (const c of cs) { allChoices.push([g.id, c]); if (c.guestFace && !faces.includes(c.guestFace)) bad(`${g.id}.${c.id} 표정`); }
}
const pos = guests.find((g) => g.kind === 'pos_conflict');
const tools = pos.choices.map((c) => c.tool).sort().join();
if (tools !== 'cash_box,pos_cancel,talk_only') bad('pos_conflict 도구 3종 아님');
if (pos.choices.find((c) => c.tool === 'cash_box').effect.cashDelta !== -180000) bad('금고 cashDelta');
const cl = camp.days[2].cashLedger;
const sum = cl.entries.reduce((a, e) => a + e.amount, 0);
if (sum !== cl.ledgerExpected || cl.ledgerExpected - cl.countedActual !== 30000) bad(`Day 3 시재 합계 ${sum}`);
const sb = guests.find((g) => g.kind === 'overbooking_climax').statusBoard;
if (sb.totalRooms - sb.inHouse - sb.outOfOrder !== sb.available || sb.arrivalsConfirmed - sb.available !== sb.shortage) bad('현황판 셈');

// 한국어 말풍선 길이(20~42자 안팎, 영어 응대는 제외)
for (const [gid, c] of allChoices) {
  const s = c.say || '';
  if (/[가-힣]/.test(s) && (s.length < 18 || s.length > 45)) bad(`${gid}.${c.id} 말풍선 ${s.length}자: ${s}`);
}

if (up.upgrades.length !== 4) bad('업그레이드 4종 아님');
const want = { fast_encoder: [35, 1], espresso_bar: [45, 1], rookie_jihoon: [55, 2], luxury_remodel: [65, 2] };
for (const [id, [cost, day]] of Object.entries(want)) {
  const u = up.upgrades.find((x) => x.id === id);
  if (!u || u.costRp !== cost || u.unlockDay !== day || !u.scene3d || !u.effect) bad(`업그레이드 ${id}`);
}

console.log(`손님 ${guests.length}명, kind ${new Set(guests.map((g) => g.kind)).size}종, 선택지 ${allChoices.length}개, 업그레이드 ${up.upgrades.length}종`);
console.log(fail ? `걸림 ${fail}건` : '걸림 0건');
process.exit(fail ? 1 : 0);
