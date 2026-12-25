// 앱들이 저마다 남겨 둔 옛 칸을 상자의 「한 일」 줄로 읽는다. 칸 하나하나가 어디로 가는지의 전체는 docs/디자인/회원이해_시안_20261225/기록.mjs에 있고,
// 읽는 코드는 여기 한 벌만 있다. 아직 상자를 쓰지 않는 앱의 칸은 넣지 않는다. 한 번 읽은 칸은 다시 읽지 않으니, 그 칸을 채울 축이 표에 다 있을 때 더한다.
//
// 언제 고르셨는지 없는 것은 at을 비운다. 엔진의 seed가 칸끼리 맞을 때만 쓴다.
// 주인을 적는 칸은 지금 쓰시는 분의 것일 때만 읽는다. 여럿이 쓰는 기기에서 앞사람의 점수와 돈이 섞이지 않게 한다.

export const json = (raw) => { const v = JSON.parse(raw); return v && typeof v === 'object' ? v : {}; };
export const pick = (what, v, more = {}) => (v === undefined || v === null || v === '' ? [] : [{ act: 'pick', what, pick: v, by: 'said', ...more }]);
const LANGS = ['ko', 'en', 'mn', 'vi', 'zh', 'uz'];
const lang = (v) => (LANGS.includes(v) ? pick('lang', v) : []);
// 끄신 것만 읽는다. 켜져 있는 것은 처음 값과 구별되지 않아 고르신 것으로 치지 않는다. 손님이 누르실 때만 적는 학교의 칸은 켜신 것도 읽는다
const muted = (off) => (off ? pick('sound', false) : []);
// 주인 표시가 없거나 깨졌으면 그 앱도 버리는 칸이다
const mine = (raw, { owner = 'guest' } = {}) => { const v = json(raw); return v.owner === owner ? v : {}; };
const HANGUL = /^[가-힣][가-힣 ]*$/;
const dayOf = (at) => new Date(at + 9 * 36e5).toISOString().slice(0, 10); // 한국 날짜
const last = (list) => list?.[list.length - 1];

// 토픽 점수를 급으로. 합격선은 synk-level/lib/score.mjs와 같다. 합격선에 못 미치면 0(급수 없음)이고, 빈 영역이 있으면 급을 말하지 않는다
const PASS = { 1: [[2, 140], [1, 80]], 2: [[6, 230], [5, 190], [4, 150], [3, 120]] };
export function gradeOf(scores) {
  const parts = scores?.exam === 1 ? ['listening', 'reading'] : scores?.exam === 2 ? ['listening', 'writing', 'reading'] : [];
  if (!parts.length || parts.some((k) => !Number.isInteger(scores[k]))) return undefined;
  const sum = parts.reduce((s, k) => s + scores[k], 0);
  return PASS[scores.exam].find(([, cut]) => sum >= cut)?.[0] ?? 0;
}
// 4급까지 가장 모자란 영역. LEVEL이 점수 화면에서 짚어 드리는 것과 같다. 모자란 곳이 없으면 비운다
export function weakOf(scores) {
  if (scores?.exam !== 2 || gradeOf(scores) === undefined) return undefined;
  const low = ['writing', 'reading', 'listening'].reduce((a, b) => (scores[b] < scores[a] ? b : a));
  return scores[low] < 50 ? low : undefined;
}

const cell = (key, app, to, read) => ({ key, app, to, read });
export const olds = [
  cell('synk.level.lang', 'level', ['lang'], lang),
  cell('synk.topikMock.v1.lang', 'mock', ['lang'], lang),
  cell('synk.world.lang', 'world', ['lang'], lang),
  cell('synk.account.lang', 'me', ['lang'], lang),
  ...['airport', 'medical', 'kbeauty', 'cafe', 'startup'].map((desk) => cell(`synk-path-${desk}-hint-lang`, 'desk6', ['lang'], lang)),
  cell('synk.campusCafe.ui', 'cafe', ['lang', 'sound'], (raw) => { const v = json(raw); return [...lang(v.lang), ...muted(v.sound === false)]; }),
  cell('synk.world.sound', 'world', ['sound'], (raw) => (raw === 'true' ? pick('sound', true) : muted(raw === 'false'))),
  cell('synk.world.seoul.sound', 'arrival', ['sound'], (raw) => muted(raw === 'off')),
  ...[['order-rush', 'order'], ['talk-rally', 'rally'], ['blank-slice', 'slice']].map(([dir, app]) => cell(`synk.${dir}.sound`, app, ['sound'], (raw) => muted(raw === 'off'))),
  cell('synk.world.maru.reduced', 'world', ['motion'], (raw) => (raw === 'true' ? pick('motion', 'reduced') : [])),
  // 틀린 물음은 공통 말 번호(id)를 아는 LEVEL이 열릴 때만 읽힌다. 다른 앱이 먼저 열려 이 칸을 읽었으면 LEVEL이 열릴 때 제 기록에서 한 번 보탠다
  cell('synk.level.v1', 'level', ['grade', 'weak', 'exam', 'course', 'script', 'words'], (raw, { id, round } = {}) => {
    const v = json(raw), unit = /^u\d{2}/.exec(v.now?.id ?? last(v.done) ?? '')?.[0], missed = Object.values(v.missed ?? {}).flat().map((q) => /^(u\d{2})-([wg]\d{2})/.exec(q)).filter(Boolean).map((m) => id?.(`${m[1]}.${m[2]}`));
    return [
      ...pick('grade', gradeOf(v.scores)), ...pick('weak', weakOf(v.scores)),
      ...(unit || v.plan ? pick('course', { grade: 4, ...(unit && { deck: `level-${unit}` }) }) : []), // LEVEL에 열린 과정은 4급뿐이다
      ...pick('exam', v.plan?.round && round?.(v.plan.round), v.plan?.at ? { at: v.plan.at } : {}),
      ...(v.done?.length || v.seat?.at > 0 ? pick('script', true, v.seat?.at > 0 ? { at: v.seat.when } : {}) : v.seat?.at === 0 ? pick('script', false, { at: v.seat.when }) : []),
      ...[...new Set(missed)].filter(Boolean).map((thing) => ({ act: 'answer', thing, result: 'wrong' })),
    ];
  }),
  cell('synk.world.tutor.v1:guest', 'world', ['friend'], (raw) => { const v = json(raw); return v.version === 1 && v.completed === true ? pick('friend', v.tutor) : []; }),
  cell('synk.miri-week.v1', 'h365', ['lang', 'friend', 'name', 'script', 'motion'], (raw) => {
    const v = json(raw), p = v.prefs ?? {};
    return [...lang(p.language), ...(p.tutor && p.tutor !== 'both' ? pick('friend', p.tutor) : []), ...(v.name?.ko ? pick('name', { ko: v.name.ko, ...(v.name.own && { raw: v.name.own }) }) : []), ...(v.from > 0 ? pick('script', true) : []), ...(p.reduceMotion === 'on' ? pick('motion', 'on') : [])];
  }),
  cell('synk.hangul-stage.v1', 'stage', ['script'], (raw) => { const v = json(raw); return v.skipped || v.graduated ? pick('script', true, { at: Date.parse(v.graduated?.at) || undefined }) : []; }),
  cell('synk.idiomDaily.v1', 'idiom', ['words'], (raw) => (json(raw).review ?? []).filter((r) => r?.id).map((r) => ({ act: 'answer', thing: `ko.idiom.${r.id}`, result: 'wrong', at: Date.parse(`${r.from}T12:00:00`) || undefined }))),
  cell('synk.world.arrival.v1:guest', 'arrival', ['name'], (raw) => {
    const v = json(raw), ko = HANGUL.test(v.name ?? '') && v.name, own = v.nameEn || (!ko && v.name); // 한글 이름을 미루신 분은 그 칸에 로마자가 그대로 들어 있다
    return ko || own ? pick('name', { ...(ko && { ko }), ...(own && { raw: own }) }) : [];
  }),
  cell('synk.life-korean.progress.v1:guest', 'world', ['lang', 'script', 'aim', 'exam', 'course', 'help', 'dive', 'text', 'motion'], (raw, o) => {
    const v = mine(raw, o), p = v.learningProfile?.profile, on = p?.status === 'active' && p.consent === true ? p.values ?? {} : {}, when = (k) => ({ at: Date.parse(p?.provenance?.[k]?.at) || undefined });
    return [
      ...lang(v.display?.language), ...(v.hangul?.answer ? pick('script', v.hangul.answer === 'reads', { at: v.hangul.at }) : []),
      ...pick('aim', on.primaryReason ?? (on.reasons?.length === 1 ? on.reasons[0] : undefined), when(on.primaryReason ? 'primaryReason' : 'reasons')),
      ...(on.targetGrade ? pick('course', { grade: on.targetGrade }, when('targetGrade')) : []), // 목표로 고르신 급이지 가진 급수가 아니다
      ...(on.examDate?.length === 10 ? pick('exam', on.examDate, when('examDate')) : []), // 달만 정하신 것은 날이 아니라 옮기지 않는다
      ...pick('support', on.support, when('support')), ...pick('explanation', on.explanation, when('explanation')), ...pick('text', on.textSize, when('textSize')), ...pick('motion', on.motion, when('motion')),
    ];
  }),
  cell('synk-path-travel-planner-v4', 'travel', ['trip', 'taste', 'food', 'topics', 'spots'], (raw, { now } = {}) => {
    const v = json(raw); if (!v.consent) return [];
    const at = Date.parse(v.updatedAt) || undefined, today = dayOf(now ?? at ?? 0), spots = (v.plan?.stops ?? []).flatMap((s) => s.place?.area?.split('·') ?? []);
    // 처음 값이 오늘 날짜라 오늘보다 뒤인 날만 고르신 날로 본다. 「삼청·북촌」처럼 묶어 적은 동네는 나눠 담고, 확인하신 취향은 음식과 분위기와 관심 가운데 제 칸으로 간다
    return [...(v.query?.date > today ? pick('trip', v.query.date, { at }) : []), ...spots.map((spot) => ({ act: 'save', spot, at })), ...(v.confirmedPreferences ?? []).filter((x) => x?.status === 'confirmed' && x.value !== false).flatMap((x) => ['taste', 'food', 'topics'].flatMap((what) => pick(what, x.key, { at: Date.parse(x.confirmedAt) || at })))];
  }),
  cell('synk.calm.v1', 'calm', ['span', 'hour', 'gone', 'mood'], (raw) => (json(raw).history ?? []).filter((x) => x?.completedSec > 0 && x.endedAt).flatMap((x) => { const at = Date.parse(x.endedAt); return [{ act: 'open', at: at - x.completedSec * 1000 }, { act: 'close', at, ms: x.completedSec * 1000 }]; })),
  // 아래 넷은 창을 닫으면 사라지는 칸이다. 같은 창에서 옮겨 가실 때만 읽힌다
  cell('synk-path-guest-document-v1', 'path', ['aim', 'place'], (raw) => { const s = json(raw).state ?? {}; return [...pick('aim', s.primaryGoal), ...pick('place', s.location)]; }),
  cell('synk-path-study-v1', 'path', ['grade', 'fund'], (raw, o) => { const v = mine(raw, o); return [...pick('grade', v.topik), ...pick('fund', v.fundsWon)]; }),
  cell('synk-path-arrival-v1', 'path', ['trip'], (raw, o) => { const v = mine(raw, o); return v.arrivalDate >= dayOf(o?.now ?? 0) ? pick('trip', v.arrivalDate) : []; }),
  cell('synk.studyCostCheck.v1', 'cost', ['lang', 'grade', 'aim', 'fund'], (raw) => { const v = json(raw); return [...lang(v.lang), ...pick('grade', v.topik), ...pick('aim', v.track), ...pick('fund', v.fundsManwon && v.fundsManwon * 10000)]; }),
];
