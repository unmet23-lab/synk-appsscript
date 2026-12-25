// 이미 쌓인 기록 하나하나가 갈 곳. 표.mjs의 「아는 것」 가운데 무엇이 되는지, 아니면 어디에 남는지 적는다.
//
//   way   first 처음 여는 날 이 기기에서 한 번 읽는다      sign 로그인하면 계정에서 읽는다
//         tab   창을 닫으면 사라진다. 같은 창에서 옮겨 가실 때만 읽고, 그 뒤로는 고르시는 순간 상자에 적는다
//         own   원본이라 그 앱에 둔다                      stay 건너가지 않는다      none 쓰지 않는다
//   read  옛 칸의 글을 「한 일」 줄로 바꾼다. 언제 고르셨는지 없는 것은 at을 비운다(엔진의 seed가 칸끼리 맞을 때만 쓴다)
//
// 주인 표시(owner)가 있는 칸은 지금 쓰는 사람의 것일 때만 읽는다. 학원 태블릿처럼 여럿이 쓰는 기기에서 앞사람의 점수와 돈이 섞이지 않게 한다.
// at은 표.mjs의 COMMIT에서 확인한 줄이다. 계정 쪽은 다른 저장소라 자리를 적지 않는다.

export const WAYS = { first: '첫날 이 기기에서 읽는다', tab: '같은 창에서만 읽는다', sign: '로그인하면 계정에서 읽는다', own: '그 앱에 그대로 둔다', stay: '건너가지 않는다', none: '쓰지 않는다' };

const json = (raw) => { const v = JSON.parse(raw); return v && typeof v === 'object' ? v : {}; };
const pick = (what, v, more = {}) => (v === undefined || v === null || v === '' ? [] : [{ act: 'pick', what, pick: v, by: 'said', ...more }]);
const LANGS = ['ko', 'en', 'mn', 'vi', 'zh', 'uz'];
const lang = (v) => (LANGS.includes(v) ? pick('lang', v) : []);
// 끄신 것만 읽는다. 켜져 있는 것은 처음 값과 구별되지 않아 고르신 것으로 치지 않는다
const muted = (off) => (off ? pick('sound', false) : []);
// 주인을 적는 칸은 주인이 지금 쓰시는 분일 때만 읽는다. 주인 표시가 없거나 깨졌으면 그 앱도 버리는 칸이다
const mine = (raw, { owner = 'guest' } = {}) => { const v = json(raw); return v.owner === owner ? v : {}; };
const HANGUL = /^[가-힣][가-힣 ]*$/;
// 7일 숙제는 고른 일을 이름으로 남긴다(ai-homework/core.mjs의 TASK_TITLES)
const TITLES = { '보고서 첫 초안': 'report', '회의 메모를 회의록으로': 'minutes', '보낼 메일 다듬기': 'email', '흩어진 메모를 표로': 'table', '자주 오는 문의 답장': 'reply', '가게 홍보 글': 'promo', '받은 광고 영상의 업로드 문구': 'adCopy', '가정통신문': 'notice', '내 메모로 발표 대본': 'script' };
const dayOf = (at) => new Date(at + 9 * 36e5).toISOString().slice(0, 10); // 한국 날짜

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

const device = (key, app, holds, way, to, at, read) => ({ where: '기기', key, app, holds, way, to, at, ...(read ? { read } : {}) });
const account = (key, app, holds, way, to) => ({ where: '계정', key, app, holds, way, to });

export const stores = [
  /* ── 같은 주소를 쓰는 앱들이 브라우저에 남긴 칸 ── */
  device('synk.level.lang', 'level', '고른 말', 'first', ['lang'], 'synk-level/copy.mjs:8', lang),
  device('synk.topikMock.v1.lang', 'mock', '고른 말', 'first', ['lang'], 'topik-mock/src/app.mjs:28', lang),
  device('synk.world.lang', 'world', '고른 말', 'first', ['lang'], 'brand-opening/world-lang.mjs:14', lang),
  device('synk.account.lang', 'me', '고른 말', 'first', ['lang'], 'synk-account/src/english-overlay.mjs:5', lang),
  ...['airport', 'medical', 'kbeauty', 'cafe', 'startup'].map((desk) => device(`synk-path-${desk}-hint-lang`, 'desk6', '도움말로 고른 말', 'first', ['lang'], 'path-vr-shared/workplace_app.mjs:16', lang)),
  device('synk.campusCafe.ui', 'cafe', '고른 말과 소리', 'first', ['lang', 'sound'], 'campus-cafe/ui/cafe-app.mjs:14', (raw) => { const v = json(raw); return [...lang(v.lang), ...muted(v.sound === false)]; }),
  device('synk.world.sound', 'world', '소리 끔', 'first', ['sound'], 'brand-opening/world-sound.mjs:11', (raw) => muted(raw === 'false')),
  device('synk.world.seoul.sound', 'arrival', '소리 끔', 'first', ['sound'], 'seoul-arrival/app.mjs:45', (raw) => muted(raw === 'off')),
  ...[['order-rush', 'order', 6], ['talk-rally', 'rally', 11], ['blank-slice', 'slice', 12]].map(([dir, app, line]) => device(`synk.${dir}.sound`, app, '소리 끔', 'first', ['sound'], `${dir}/audio.mjs:${line}`, (raw) => muted(raw === 'off'))),
  device('synk.world.maru.reduced', 'world', '움직임 줄임', 'first', ['motion'], 'brand-opening/home.mjs:64', (raw) => (raw === 'true' ? pick('motion', 'reduced') : [])),
  device('synk.level.v1', 'level', '토픽 점수, 시작한 자리, 고른 시험, 하던 단원, 틀린 물음', 'first', ['grade', 'weak', 'exam', 'course', 'script', 'words'], 'synk-level/lib/store.mjs:13', (raw, { id, round } = {}) => {
    const v = json(raw), unit = /^u\d{2}/.exec(v.now?.id ?? v.done?.at(-1) ?? '')?.[0], missed = Object.values(v.missed ?? {}).flat().map((q) => /^(u\d{2})-([wg]\d{2})/.exec(q)).filter(Boolean).map((m) => id?.(`${m[1]}.${m[2]}`));
    return [
      ...pick('grade', gradeOf(v.scores)), ...pick('weak', weakOf(v.scores)),
      ...(unit || v.plan ? pick('course', { grade: 4, ...(unit && { deck: `level-${unit}` }) }) : []), // LEVEL에 열린 과정은 4급뿐이다
      ...pick('exam', v.plan?.round && round?.(v.plan.round), v.plan?.at ? { at: v.plan.at } : {}),
      ...(v.done?.length || v.seat?.at > 0 ? pick('script', true, v.seat?.at > 0 ? { at: v.seat.when } : {}) : v.seat?.at === 0 ? pick('script', false, { at: v.seat.when }) : []),
      ...[...new Set(missed)].filter(Boolean).map((thing) => ({ act: 'answer', thing, result: 'wrong' })),
    ];
  }),
  device('synk.world.tutor.v1:guest', 'world', '고른 튜터', 'first', ['friend'], 'brand-opening/tutor-choice.mjs:6', (raw) => { const v = json(raw); return v.version === 1 && v.completed === true ? pick('friend', v.tutor) : []; }),
  device('synk.topikMock.v1.topik-ii', 'mock', '고른 보기, 영역마다 쓴 시간, 쓴 글', 'first', ['weak'], 'topik-mock/src/exam.mjs:6'),
  device('synk.miri-week.v1', 'h365', '고른 말, 튜터, 이름, 읽을 줄 아는지, 움직임', 'first', ['lang', 'friend', 'name', 'script', 'motion'], 'mongle-app/lib/course.mjs:10', (raw) => {
    const v = json(raw), p = v.prefs ?? {};
    return [...lang(p.language), ...(p.tutor && p.tutor !== 'both' ? pick('friend', p.tutor) : []), ...(v.name?.ko ? pick('name', { ko: v.name.ko, ...(v.name.own && { raw: v.name.own }) }) : []), ...(v.from > 0 ? pick('script', true) : []), ...(p.reduceMotion === 'on' ? pick('motion', 'reduced') : [])];
  }),
  device('synk.hangul-stage.v1', 'stage', '한글을 건너뛰었거나 마쳤는지', 'first', ['script'], 'hangul-stage/learning.mjs:37', (raw) => { const v = json(raw); return v.skipped || v.graduated ? pick('script', true, { at: Date.parse(v.graduated?.at) || undefined }) : []; }),
  device('synk.idiomDaily.v1', 'idiom', '틀린 관용구와 날', 'first', ['words'], 'idiom-daily/core.mjs:5', (raw) => (json(raw).review ?? []).filter((r) => r?.id).map((r) => ({ act: 'answer', thing: `ko.idiom.${r.id}`, result: 'wrong', at: Date.parse(`${r.from}T12:00:00`) || undefined }))),
  device('synk.drama.lines.v1:', 'drama', '대사마다 말해 본 결과', 'first', ['words', 'snag'], 'synk-world-app/drama-lines.mjs:119'),
  device('synk.world.arrival.v1:guest', 'arrival', '이름, 어디서 왔는지, 만난 장면', 'first', ['name'], 'synk-world-app/seoul-entry.mjs:15', (raw) => {
    const v = json(raw), ko = HANGUL.test(v.name ?? '') && v.name, own = v.nameEn || (!ko && v.name); // 한글 이름을 미루신 분은 그 칸에 로마자가 그대로 들어 있다
    return ko || own ? pick('name', { ...(ko && { ko }), ...(own && { raw: own }) }) : [];
  }),
  device('synk.life-korean.progress.v1:guest', 'world', '고른 말, 읽을 줄 아는지, 배우는 까닭, 시험과 목표 급, 도움 방식, 설명 길이, 글자 크기, 움직임', 'first', ['lang', 'script', 'aim', 'exam', 'course', 'help', 'dive', 'text', 'motion'], 'synk-world-app/device-records.mjs:13', (raw, o) => {
    const v = mine(raw, o), p = v.learningProfile?.profile, on = p?.status === 'active' && p.consent === true ? p.values ?? {} : {}, when = (k) => ({ at: Date.parse(p?.provenance?.[k]?.at) || undefined });
    return [
      ...lang(v.display?.language), ...(v.hangul?.answer ? pick('script', v.hangul.answer === 'reads', { at: v.hangul.at }) : []),
      ...pick('aim', on.primaryReason ?? (on.reasons?.length === 1 ? on.reasons[0] : undefined), when(on.primaryReason ? 'primaryReason' : 'reasons')),
      ...(on.targetGrade ? pick('course', { grade: on.targetGrade }, when('targetGrade')) : []), // 목표로 고르신 급이지 가진 급수가 아니다
      ...(on.examDate?.length === 10 ? pick('exam', on.examDate, when('examDate')) : []), // 달만 정하신 것은 날이 아니라 옮기지 않는다
      ...pick('support', on.support, when('support')), ...pick('explanation', on.explanation, when('explanation')), ...pick('text', on.textSize, when('textSize')), ...pick('motion', on.motion, when('motion')),
    ];
  }),
  device('synk-path-travel-planner-v4', 'travel', '여행 날짜, 짜 둔 하루, 확인한 여행 취향, 다녀온 곳', 'first', ['trip', 'taste', 'food', 'topics', 'spots'], 'path-travel/planner-storage.mjs:7', (raw, { now } = {}) => {
    const v = json(raw); if (!v.consent) return [];
    const at = Date.parse(v.updatedAt) || undefined, today = dayOf(now ?? at ?? 0), spots = (v.plan?.stops ?? []).flatMap((s) => s.place?.area?.split('·') ?? []);
    // 처음 값이 오늘 날짜라 오늘보다 뒤인 날만 고르신 날로 본다. 「삼청·북촌」처럼 묶어 적은 동네는 나눠 담고, 확인하신 취향은 음식과 분위기와 관심 가운데 제 칸으로 간다
    return [...(v.query?.date > today ? pick('trip', v.query.date, { at }) : []), ...spots.map((spot) => ({ act: 'save', spot, at })), ...(v.confirmedPreferences ?? []).filter((x) => x?.status === 'confirmed' && x.value !== false).flatMap((x) => ['taste', 'food', 'topics'].flatMap((what) => pick(what, x.key, { at: Date.parse(x.confirmedAt) || at })))];
  }),
  device('synk.calm.v1', 'calm', '한 번에 쉰 시간과 때, 고른 장면, 마친 뒤의 느낌', 'first', ['span', 'hour', 'gone', 'mood'], 'synk-calm/core/storage.mjs:5', (raw) => (json(raw).history ?? []).filter((x) => x?.completedSec > 0 && x.endedAt).flatMap((x) => { const at = Date.parse(x.endedAt); return [{ act: 'open', at: at - x.completedSec * 1000 }, { act: 'close', at, ms: x.completedSec * 1000 }]; })),
  device('synk-path-guest-document-v1', 'path', '첫 목표, 지금 있는 곳', 'tab', ['aim', 'place'], 'path-app/account.mjs:60', (raw) => { const s = json(raw).state ?? {}; return [...pick('aim', s.primaryGoal), ...pick('place', s.location)]; }),
  device('synk-path-study-v1', 'path', '급수, 준비한 돈, 학력', 'tab', ['grade', 'fund'], 'path-app/study-profile.mjs:5', (raw, o) => { const v = mine(raw, o); return [...pick('grade', v.topik), ...pick('fund', v.fundsWon)]; }),
  device('synk-path-arrival-v1', 'path', '한국에 들어가는 날', 'tab', ['trip'], 'path-app/settle-90d.mjs:5', (raw, o) => { const v = mine(raw, o); return v.arrivalDate >= dayOf(o?.now ?? 0) ? pick('trip', v.arrivalDate) : []; }),
  device('synk.studyCostCheck.v1', 'cost', '고른 말, 과정, 급수, 준비한 돈', 'tab', ['lang', 'grade', 'aim', 'fund'], 'study-cost-check/core.mjs:10', (raw) => { const v = json(raw); return [...lang(v.lang), ...pick('grade', v.topik), ...pick('aim', v.track), ...pick('fund', v.fundsManwon && v.fundsManwon * 10000)]; }),
  device('synk.bossDiagnosis.v1', 'check', '하는 일, 힘든 일, 예산', 'first', ['job', 'chore', 'budget'], 'boss-diagnosis/data.mjs:4', (raw) => { const p = json(raw).pick ?? {}; return [...pick('job', p.role), ...pick('chore', p.bottleneck), ...(p.budget === 'undecided' ? [] : pick('budget', p.budget))]; }),
  device('synk.studioFit.v1', 'quote', '하는 일, 영상의 결, 예산', 'tab', ['job', 'look', 'budget'], 'studio-fit/data.mjs:3', (raw) => { const p = json(raw).pick ?? {}; return [...pick('job', p.cat), ...pick('look', p.feel), ...pick('budget', p.budget)]; }), // 「아직」과 「추천」은 모두의 값에 짝이 없어 읽히지 않는다
  device('synk.aiOneTask.v1', 'task', '하는 일, 가게와 사실, 말투', 'first', ['job', 'chore'], 'ai-one-task/core.mjs:6', (raw) => { const v = json(raw); return [...pick('job', v.last?.role), ...(v.runs ?? []).filter((r) => r?.task).map((r) => ({ act: 'save', topic: r.task, at: Date.parse(`${r.date}T12:00:00`) || undefined }))]; }),
  device('synk_owners_desk_v1', 'office', '가게, 업종, 시간, 파는 것과 값, 말투, 지역', 'first', ['shop', 'clients'], 'synk-home-v2/public/ai/owners/desk/app.js:6', (raw) => { const p = json(raw).profile ?? {}; return p.shop ? pick('shop', p) : []; }),
  device('synk-ai-homework-v1', 'homework', '줄이고 싶은 일, 걸린 시간', 'first', ['chore'], 'synk-home-v2/public/shift/ai-homework/core.mjs:7', (raw) => { const id = TITLES[json(raw).task]; return id ? [{ act: 'save', topic: id }] : []; }), // 손수 적으신 일은 그대로 두고, 골라 오신 일만 읽는다

  device('synk.atlas.learning.v1', 'hub', '옛 게임에서 푼 문항', 'own', ['skill'], '../atlas/game-learning.js:16'),
  device('synk.order-rush.flow-mode', 'order', '빠르기를 맞출지 고정할지', 'own', [], 'order-rush/app.mjs:77'),
  device('synk.korean-rhythm.timing-mode', 'rhythm', '박자를 맞출지 고정할지', 'own', [], 'korean-rhythm/app.mjs:106'),
  device('synk.subway.level', 'subway', '고른 난도', 'own', [], 'subway-rush/app.mjs:665'),
  device('synk.windrun.best', 'runner', '최고 기록', 'own', [], 'play-common/play-data.mjs:10'),
  device('synk.talk-rally.v1', 'rally', '판 기록과 라켓', 'own', [], 'play-common/play-data.mjs:11'),
  device('synk.blank-slice.v1', 'slice', '판 기록', 'own', [], 'play-common/play-data.mjs:11'),
  device('synk.word-magic.progress.v1', 'magic', '모은 장면', 'own', [], 'play-common/play-data.mjs:8'),
  device('synk.snap-words.v1', 'snap', '사진 앨범과 도장', 'own', [], 'play-common/play-data.mjs:12'),
  device('synk.campusCafe.v1', 'cafe', '가게 살림과 만난 손님', 'own', [], 'play-common/play-data.mjs:14'),
  device('synk.racing.bike', 'racing', '고른 자전거', 'own', [], 'korean-racing/ride/ride-play.mjs:6'),
  device('synk-path-vr-stamps', 'desk6', '일터 체험 도장', 'own', [], 'path-vr-shared/workplace_app.mjs:13'),
  device('synk-path-vr-daily', 'desk6', '날마다 한 체험과 이은 날', 'own', [], 'path-vr-hub/daily_mission.mjs:10'),
  device('synk-path-travel-local-v1', 'travel', '옛 여행 화면의 하루', 'own', [], 'path-travel/storage.mjs:4'),
  device('synk.platform.device-library.v1', 'me', '즐겨찾기와 메모', 'own', [], 'synk-account/src/library.mjs:3'),

  device('synk.care.local.v1', 'care', '챙기는 사람과 기념일', 'stay', ['people'], 'relationship-care/app.mjs:21'),
  device('synk-path-ask-v1', 'path', '상담에 적은 글', 'stay', ['papers'], 'path-app/ask-flow.mjs:18'),
  device('synk-path-interview', 'interview', '면접에 가져간 과정과 급수', 'stay', ['papers'], 'path-app/app.mjs:1316'),
  device('synk-path-settle-v1', 'path', '체류가 끝나는 날', 'stay', ['papers'], 'path-app/settle-shape.mjs:5'),
  device('synk.platform.launcher.personalization.v1', 'solio', '맞춤 설정의 빈 그릇', 'none', [], '../desktop/renderer/personalization.mjs:3'),
  device('synk.world.guest-trial.v1', 'world', '체험을 했다는 표시', 'none', [], 'synk-world-app/guest-trial.mjs:7'),

  /* ── SYNK ID 계정에 쌓이는 것 ── */
  account('계정 이름', 'me', '부를 이름', 'sign', ['name']),
  account('계정 언어', 'me', '가입할 때의 말. 지금은 읽는 앱이 없다', 'sign', ['lang']),
  account('화면 방식', 'me', '도움 방식, 설명 길이, 글자 크기, 움직임', 'sign', ['help', 'dive', 'text', 'motion']),
  account('배우는 이유', 'me', '한국어를 배우는 까닭', 'sign', ['aim']),
  account('내 성향의 답', 'me', '관심 주제, 맞아요와 아니에요', 'sign', ['topics']),
  account('앱을 연 때', 'me', '앱 넷을 연 시각, 90일', 'sign', ['hour', 'gone']),
  account('알림 계획', 'world', '시험 날, 공부하는 때', 'sign', ['exam', 'hour']),
  account('유학 준비 문서', 'path', '목표, 있는 곳, 급수, 준비한 돈', 'sign', ['aim', 'place', 'grade', 'fund']),
  account('여행 문서', 'travel', '가는 날, 확인한 여행 취향', 'sign', ['trip', 'taste', 'food']),
  account('HANGUL 365 문서', 'h365', '튜터, 읽을 줄 아는지, 움직임. 한글 이름은 기기에만 둔다', 'sign', ['friend', 'script', 'motion']),
  account('단위마다 접은 연습 기록', 'world', '낱말과 문형마다 맞힘과 놓침', 'sign', ['words', 'skill']),
  account('PULSE 의뢰', 'pulse', '가게, 결, 과감함, 목소리, 피할 말, 예산', 'sign', ['shop', 'look', 'budget']),
  account('가게 이야기', 'solio', '가게 이름, 파는 것, 시간, 말투', 'sign', ['shop']),

  account('답마다 한 줄', 'world', '연습한 원본', 'own', []),
  account('놀이 지갑과 진도', 'hub', '코인, 산 것, 게임마다 진도', 'own', []),
  account('옷장', 'world', '차림과 모은 옷', 'own', []),
  account('싱크타운의 마을', 'town', '마을 기록과 이웃', 'own', []),
  account('즐겨찾기와 메모', 'me', '앱 즐겨찾기, 메모 60개', 'own', []),
  account('이용권', 'me', '산 것과 기한', 'own', []),
  account('커뮤니티 글', 'solio', '글과 댓글', 'own', []),

  account('가입할 때 적은 것', 'me', '나라, 나이, 성별', 'stay', ['signup']),
  account('나이대와 성별', 'me', '평가를 도울 때만 적은 것', 'stay', ['signup']),
  account('반과 과제와 출석', 'world', '선생님이 적은 급수, 체류, 안부까지', 'stay', ['papers']),
  account('상담', 'path', '상담 글과 서류', 'stay', ['papers']),
  account('책 주문', 'me', '주소와 결제', 'stay', ['papers']),
  account('플레저 수첩', 'care', '챙기는 사람과 기념일', 'stay', ['people']),
  account('닮은 아바타의 사진', 'world', '얼굴 사진', 'stay', ['papers']),
  account('튜터와 나눈 이야기', 'world', '대화 원본', 'stay', ['papers']),
  account('솔리오의 기억', 'solio', '일과 사람과 돈', 'stay', ['clients']),
  account('PULSE를 본 자취', 'pulse', '본 영상과 멈춘 자리', 'stay', ['watch']),

  account('이름 없는 방문 세기', 'me', '쪽마다 온 수', 'none', []),
  account('운세', 'me', '10월 30일에 내린 앱', 'none', []),
  account('고른 까닭을 담으려던 표', 'world', '손님 앱이 쓰지 않는 빈 그릇', 'none', []),
];
