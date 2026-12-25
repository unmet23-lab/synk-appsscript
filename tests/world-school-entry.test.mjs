// 새솔대학교 학교 화면 다리(world-school-entry.mjs) — 순수 함수 표와, 가짜 브라우저 전역 위에서 도는 다리 전체 수명주기.
// 화면 쪽 동작(실제 틀 · WORLD 시트 겹침)은 experiences/synk-world-app/qa/world-school-browser.test.mjs가 본다.
import test, {mock} from 'node:test';
import assert from 'node:assert/strict';
import {SCHOOL_AUTO,SCHOOL_PREFS_KEY,SCHOOL_TOPIK4_KEY,SCHOOL_SAID_KEY,schoolMode,schoolEligible,mapAtlasPlanToSchool,mapPositionToSchool,buildDueExpressions,buildSchoolStudent,
 buildSchoolDay,buildSchoolWeek,computeSchoolProgress,sanitizeSchoolPrefs,sanitizeTopik4Store,sanitizeTopik4Row,createSchoolEntry,readKeep4Mark,KEEP4_PENDING_MS} from '../experiences/synk-world-app/world-school-entry.mjs';
import {normalizeKeep4Room,fitKeep4Room} from '../experiences/synk-world-app/keep4/keep4-core.mjs';
import {seoulMode} from '../experiences/synk-world-app/seoul-entry.mjs';
import {frontMode} from '../experiences/synk-world-app/world-front-entry.mjs';
import {LESSONS} from '../experiences/synk-world-app/life-content.mjs';
import {CAFE_LESSON_IDS} from '../experiences/synk-world-app/cafe-activity.mjs';
import {LIFE_EXPRESSION_TEXT} from '../experiences/synk-world-app/life-content-lang.mjs';
import {REASON_KIND} from '../experiences/school-front/school-people-lines.mjs';
import {setLang,currentLang} from '../experiences/brand-opening/world-lang.mjs';
import {setPref,getPref} from '../experiences/brand-opening/world-sound.mjs';
import {STATUS_TEXT,askSeoha,selectSchoolSpeech} from '../experiences/school-front/school-people-lines.mjs';
import {normalizeState} from '../experiences/school-front/school-host.mjs';
import {readArrival} from '../experiences/synk-world-app/seoul-record.mjs';
import {createWorldReminders} from '../experiences/synk-world-app/world-reminder-device.mjs';
import {readReminderState,updateReminderSettings} from '../experiences/synk-world-app/world-reminders.mjs';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {parse} from 'acorn';

const DAY=86400000;
const left={version:1,stage:'left',dream:'idol',name:'볼로르',nameEn:'Bolor',nameCy:'Болор',call:'언니',look:'mn_f',scenes:[{id:'s1e01.wrap',at:Date.parse('2026-12-01T10:00:00Z')}],updatedAt:Date.parse('2026-12-01T10:05:00Z')};

/* ── 순수 함수 ── */
test('스위치는 켜져 있고 열쇠 이름이 약속과 같다', () => {
  assert.equal(SCHOOL_AUTO, true);
  assert.equal(SCHOOL_PREFS_KEY, 'synk.world.school.prefs.v1:');
  assert.equal(SCHOOL_TOPIK4_KEY, 'synk.world.school.topik4.v1:');
  assert.equal(SCHOOL_SAID_KEY, 'synk.world.said.v1:');
});

test('주소: ?school=1은 연다, ?school=0과 다른 바로가기는 그 길로 간다', () => {
  assert.equal(schoolMode('?school=1'), 'force');
  assert.equal(schoolMode('?school=1&lang=mn'), 'force');
  for (const q of ['?school=0', '?seoul=1', '?drama=1', '?me2=1', '?cafe=1', '?wardrobe=1', '?exam=topik1', '?tutor=choose', '?opening=off']) assert.equal(schoolMode(q), 'bypass', q);
  assert.equal(schoolMode(''), null);
  assert.equal(schoolMode('?lang=en'), null);
});

test('?school=1이면 서울행 · 맞춤 앞면은 물러난다', () => {
  assert.equal(seoulMode({search: '?school=1', feature: true}), 'bypass');
  assert.equal(seoulMode({search: '?seoul=1&school=1', feature: true}), 'force', '서울행 바로가기는 그대로 앞선다');
  assert.equal(frontMode('?school=1'), 'bypass');
});

test('자격: 막힘 · 바로가기 · 강제 · 스위치 · 서울행 단계 — Atlas 신판이어도 꺼지지 않는다', () => {
  assert.equal(schoolEligible({auto: true, arrival: left}), true);
  assert.equal(schoolEligible({auto: false, arrival: left}), false);
  assert.equal(schoolEligible({auto: true, arrival: {...left, stage: 'card'}}), false);
  assert.equal(schoolEligible({auto: true, arrival: null}), false);
  assert.equal(schoolEligible({auto: true, arrival: left, blocked: true}), false);
  // 내 4급(장 만들 것 8): ?keep4=1은 ?school=1처럼 학교를 열고, 탭 표시(keep4)도 서울행 전 학생에게 학교를 연다. 막힌 계정은 둘 다 막는다.
  assert.equal(schoolMode('?keep4=1'), 'force');assert.equal(schoolMode('?keep4=0'), null);
  assert.equal(schoolEligible({auto: false, search: '?keep4=1', arrival: null}), true);
  assert.equal(schoolEligible({auto: true, search: '?keep4=1', arrival: null, blocked: true}), false);
  assert.equal(schoolEligible({auto: false, arrival: null, keep4: true}), true, '주소에서 지운 뒤에도 탭 표시로 연다');
  assert.equal(schoolEligible({auto: true, arrival: {...left, stage: 'card'}, keep4: true}), true, '서울행 도중의 내 길 줄');
  assert.equal(schoolEligible({auto: true, arrival: left, keep4: true, blocked: true}), false, '막힌 계정');
  assert.equal(schoolEligible({auto: true, arrival: left, search: '?drama=1'}), false);
  assert.equal(schoolEligible({auto: false, arrival: null, search: '?school=1'}), true, '강제는 스위치 · 기록과 상관없다');
  assert.equal(schoolEligible({auto: true, arrival: null, search: '?school=1', blocked: true}), false, '저장 충돌로 막히면 강제도 물러난다');
  assert.equal(schoolEligible({auto: true, arrival: left, newEngine: true}), true, '신판 주인도 학교가 홈');
});

const WHY_TABLE = [
  ['host.resume', 'lesson', 'progress.resume'], ['host.prerequisite', 'game', 'progress.prerequisite'], ['host.homework', 'practice', 'plan.homework'], ['goal.homework', 'practice', 'plan.homework'],
  ['host.recheck', 'position', 'plan.recheck'], ['host.start', 'position', 'plan.recheck'], ['host.form', 'mock', 'exam.form'], ['goal.interest', 'practice', 'interest.declared'],
  ['unit.shaky', 'practice', 'activity.retry'], ['fact.missed', 'review', 'activity.retry'], ['unit.due', 'review', 'review.due'], ['unit.due', 'practice', 'practice.review'],
  ['fact.bridge', 'review', 'review.due'], ['fact.bridge', 'game', 'practice.review'], ['unit.new', 'lesson', 'progress.next'], ['host.next', 'lesson', 'progress.next'],
  ['host.writing', 'writing', 'progress.next'], ['host.writing.start', 'writing', 'progress.next'], ['host.speaking', 'speaking', 'progress.next'], ['host.speaking.again', 'speaking', 'progress.next'],
];
test('신판 계획: why.code가 학교 말의 이유 코드로 바뀌고, 그 코드는 모두 REASON_KIND 표에 있다', () => {
  const known = new Set(REASON_KIND.map(([code]) => code));
  for (const [code, route, want] of WHY_TABLE) {
    const raw = {selected: {id: 'a1', route, label: '첫 인사 세 마디 · 5분', minutes: 5}, reason: '', today: {items: [{activityId: 'a1', open: {id: 'a1'}, why: {code, slots: {}}}]}};
    const plan = mapAtlasPlanToSchool(raw);
    assert.deepEqual(plan.reasons, [want], `${code}/${route}`);
    assert.ok(known.has(want), want);
  }
  const unknown = mapAtlasPlanToSchool({selected: {id: 'a1', route: 'lesson'}, today: {items: [{open: {id: 'a1'}, why: {code: 'day.capped'}}]}});
  assert.deepEqual(unknown.reasons, [], '표에 없는 코드는 넣지 않는다');
  const other = mapAtlasPlanToSchool({selected: {id: 'a1', route: 'lesson'}, today: {items: [{open: {id: 'b2'}, why: {code: 'unit.new'}}]}});
  assert.deepEqual(other.reasons, [], '다른 줄의 이유는 쓰지 않는다');
});

test('계획: 선택 없음 · 구판 · 신판의 칸을 안전하게 옮긴다', () => {
  assert.deepEqual(mapAtlasPlanToSchool(null), {selected: null, reason: '', reasons: []});
  assert.deepEqual(mapAtlasPlanToSchool({selected: null, reason: '오늘은 다 했어요.'}), {selected: null, reason: '오늘은 다 했어요.', reasons: []});
  const old = mapAtlasPlanToSchool({selected: {id: 'practice:ko2.reading', route: 'practice', skillId: 'ko2.reading.grammar', label: 'TOPIK 읽기 · 8분', minutes: 8, reviewIds: ['r1', 3]},
    reasons: ['practice.practice'], reason: '짧은 연습이에요.', state: 'practice', resume: {route: 'lesson'}}, {lang: 'en', label: e => e.unit ? 'Grammar' : 'TOPIK reading · 8 min'});
  assert.equal(old.selected.token, 'practice:ko2.reading');
  assert.equal(old.selected.title, 'TOPIK 읽기');
  assert.deepEqual(old.selected.titleUi, {en: 'TOPIK reading'});
  assert.deepEqual(old.selected.reviewIds, ['r1']);
  assert.equal(old.selected.minutes, 8);
  assert.deepEqual(old.reasons, ['practice.practice']);
  assert.equal(old.focusSkillId, 'ko2.reading.grammar');
  assert.deepEqual(old.labels, {'ko2.reading.grammar': 'Grammar'});
  assert.equal(old.reason, '짧은 연습이에요.');
  assert.equal(old.reasonUi, undefined, '한국어 원문을 영어 칸에 베끼지 않는다(Fable 12-04 P2)');
  assert.equal(old.state, 'practice');
  assert.deepEqual(old.resume, {route: 'lesson'});
  const ko = mapAtlasPlanToSchool({selected: {id: 'x', route: 'lesson', title: '카페'}, reason: '이유'}, {lang: 'ko', label: () => '카페'});
  assert.equal(ko.selected.titleUi, undefined, '같은 이름이면 titleUi를 넣지 않는다');
  assert.equal(ko.reasonUi, undefined);
  const unit = mapAtlasPlanToSchool({selected: {id: 'g', route: 'game'}, today: {items: [{open: {id: 'g'}, why: {code: 'unit.shaky', slots: {unit: 'ko.grammar.where'}}}]}});
  assert.equal(unit.focusSkillId, 'ko.grammar.where', 'why.slots.unit에서 초점을 꺼낸다');
  assert.doesNotThrow(() => mapAtlasPlanToSchool({selected: {id: 'x'}}, {label: () => { throw Error('x'); }}));
});

test('내 위치: 흔들림은 연습, 또렷함은 최근 혼자, 내가 안다고 한 말은 직접 표시 — 빈 이름 · 겹침 빼고 상한', () => {
  assert.deepEqual(mapPositionToSchool(null), []);
  assert.deepEqual(mapPositionToSchool({shaky: [{label: '-는지'}, {label: ''}], clear: [{label: '안녕하세요.'}, {label: '-는지'}], said: ['감사합니다.']}),
    [{name: '-는지', status: 'practice'}, {name: '안녕하세요.', status: 'recent-independent'}, {name: '감사합니다.', status: 'claimed'}]);
  assert.equal(mapPositionToSchool({clear: Array.from({length: 40}, (_, i) => ({label: `말${i}`}))}).length, 24);
  assert.equal(mapPositionToSchool({clear: Array.from({length: 40}, (_, i) => ({label: `말${i}`}))}, {max: 5}).length, 5);
});

test('다시 볼 말: 복습 기록을 레슨 표현과 세 언어 설명으로 바꾸고 같은 말은 한 번', () => {
  const lesson = LESSONS.find(l => l.id === 'greetings-expressions');
  const q = lesson.questions.find(row => row.expressionId === 'greet-hello');
  const due = buildDueExpressions([{id: 'r1', lessonId: lesson.id, questionId: q.id}, {id: 'r2', lessonId: lesson.id, questionId: q.id}, {id: 'r3', lessonId: 'nope', questionId: 'x'}, null]);
  assert.equal(due.length, 1);
  assert.equal(due[0].ko, '안녕하세요.');
  assert.equal(due[0].en, LIFE_EXPRESSION_TEXT['greet-hello'].en);
  assert.equal(due[0].mn, LIFE_EXPRESSION_TEXT['greet-hello'].mn);
  assert.equal(due[0].reviewId, 'r1');
  assert.equal(due[0].lessonId, lesson.id);
  assert.deepEqual(buildDueExpressions(null), []);
  const plain = buildDueExpressions([{id: 'r', lessonId: 'L', questionId: 'Q'}], [{id: 'L', questions: [{id: 'Q', expressionId: 'E'}], expressions: [{id: 'E', korean: '말', meaning: '뜻'}]}], e => e.meaning);
  assert.deepEqual(plain, [{ko: '말', en: '', mn: '', reviewId: 'r', lessonId: 'L'}], '번역이 없으면 비운다');
});

test('학생증: 이름 · 화면 언어 이름 · 부름 · 얼굴', () => {
  const url = p => `https://synk.im/world/${p}`;
  assert.deepEqual(buildSchoolStudent(left, {lang: 'en', worldUrl: url}), {name: '볼로르', nameUi: 'Bolor', call: '언니', face: 'https://synk.im/world/seoul-arrival/assets/img/look-mn-f.webp'});
  assert.equal(buildSchoolStudent(left, {lang: 'mn'}).nameUi, 'Болор');
  assert.equal(buildSchoolStudent({...left, nameCy: ''}, {lang: 'mn'}).nameUi, 'Bolor');
  assert.equal(buildSchoolStudent({...left, call: '형'}).call, '선배');
  assert.equal(buildSchoolStudent({...left, look: 'zz'}).face, null);
  assert.equal(buildSchoolStudent({...left, photo: 'me'}, {photo: 'https://cdn/x.jpg'}).face, 'https://cdn/x.jpg');
  assert.equal(buildSchoolStudent({...left, photo: 'me'}, {photo: 'http://cdn/x.jpg'}).face, null);
  assert.deepEqual(buildSchoolStudent(null), {name: '', nameUi: '', call: '선배', face: null});
});

test('오늘의 하루: 학기 날 · 이번 주 · 한 줄 · 엄마 쪽지', () => {
  const now = Date.parse('2026-12-04T03:00:00Z'), tz = 540;   // 서울 12월 4일(금) 12시
  const day = buildSchoolDay({arrival: left, now, tzOffset: tz, due: [{ko: '안녕하세요.', en: 'hello', mn: 'сайн'}]});
  assert.equal(day.term, 4, '12월 1일이 첫날');
  assert.equal(day.week.length, 7);
  assert.deepEqual(day.week.map(d => d.day), [1, 2, 3, 4, 5, 6, 0], '월요일부터');
  assert.deepEqual(day.week.map(d => d.date), [30, 1, 2, 3, 4, 5, 6]);
  assert.deepEqual(day.week.filter(d => d.today).map(d => d.date), [4]);
  assert.deepEqual(day.line, {before: '', mark: '안녕하세요.', after: '', en: 'hello', mn: 'сайн'});
  assert.equal(day.mom, true);
  const fresh = buildSchoolDay({arrival: {stage: 'card', scenes: []}, now, tzOffset: tz});
  assert.equal(fresh.term, null);
  assert.equal(fresh.line, null, '지어내지 않는다');
  assert.equal(fresh.mom, false);
  const lesson = LESSONS.find(l => l.id === 'greetings-expressions'), q = lesson.questions[0];
  const fromDays = buildSchoolDay({arrival: {stage: 'card', scenes: ['s1e01.wrap']}, now, tzOffset: tz, days: {today: {items: []}, previous: {items: [{id: q.id, lessonId: lesson.id, expressionId: q.expressionId, title: 'x'}]}}});
  assert.equal(fromDays.line.mark, '안녕하세요.');
  assert.equal(fromDays.mom, true, '문자열 장면 id도 센다');
  assert.equal(fromDays.term, 1, '첫날 기록이 없으면 1일째');
});

test('이번 주: 시험 계획 영역 → 경로, 없으면 오늘 줄, 둘 다 없으면 빈 목록', () => {
  const week = buildSchoolWeek({examPlan: {areas: ['recheck', 'reading', 'listening', 'writing', 'speaking', 'life', 'mock', 'unknown'].map(area => ({area, remaining: 1})), next: {area: 'reading'}}}, {dueCount: 2, examType: 'topik2', targetGrade: 4});
  assert.equal(week.length, 7);
  assert.deepEqual(week.map(w => w.route.kind), ['diagnostic', 'topik4', 'topik4', 'writing', 'speaking', 'lesson', 'mock']);
  assert.deepEqual(week.map(w => w.panel ?? null), ['position', 'topik4', 'topik4', null, null, null, 'mock']);
  assert.deepEqual(week.filter(w => w.today).map(w => w.name.ko), ['읽기', '생활 한국어']);
  for (const w of week) for (const lang of ['ko', 'en', 'mn']) assert.ok(w.name[lang], `${w.name.ko} ${lang}`);
  const today = buildSchoolWeek({today: {items: [{open: {id: 't1', label: '카페 · 5분'}, title: '카페'}, {open: {id: 't2'}}]}});
  assert.deepEqual(today, [{name: {ko: '카페'}, route: {kind: 'plan', token: 't1'}, today: true}], '번역이 없으면 한국어 원문을 en · mn에 베끼지 않는다');
  assert.deepEqual(buildSchoolWeek(null), []);
});

test('불 켜기 진도: 있는 기록만 센다', () => {
  const snapshot = {lessons: {'greetings-expressions': {completedAt: 1}, [CAFE_LESSON_IDS[0]]: {completedAt: 2}, 'cafe-compose': {answers: {a: {}, b: {}}}, open: {}}};
  const p = computeSchoolProgress({snapshot, writingTimes: [1, 2], topik4Answers: [{}, {}, {}], me: {shaky: [{unit: 'ko2.reading.grammar'}], clear: [{unit: 'ko2.listening.x'}], said: []}});
  assert.equal(p.lessons, 2);
  assert.equal(p.cafeVisits, 1);
  assert.equal(p.orders, 2);
  assert.equal(p.writing, 2);
  assert.equal(p.topik4, 3);
  assert.equal(p.reading, 1);
  assert.equal(p.listening, 1);
  assert.equal(p.blank, 0);
  assert.equal(p.boardDecode, 0);
  assert.deepEqual(computeSchoolProgress(), {lessons: 0, cafeVisits: 0, orders: 0, reading: 0, listening: 0, writing: 0, blank: 0, boardDecode: 0, topik4: 0});
});

test('저장 값 정제: 상한과 꼴', () => {
  const p = sanitizeSchoolPrefs({level: 'normal', dream: 'actor', peopleEnabled: false, sound: true, mutedMoments: Array.from({length: 40}, (_, i) => `W${i}`), seenPlaces: [...Array.from({length: 35}, (_, i) => `r${i}`), 'BAD ROOM'],
    visited: Array.from({length: 90}, (_, i) => `item-${i}`), goal: {goal: 'exam', examDate: '2027-02-30'}, reminder: {hour: 20}, junk: 1});
  assert.equal(p.mutedMoments.length, 30);
  assert.equal(p.seenPlaces.length, 30);
  assert.ok(!p.seenPlaces.includes('BAD ROOM'));
  assert.equal(p.visited.length, 80);
  assert.deepEqual(p.goal, {goal: 'exam'}, '없는 날짜는 뺀다');
  assert.deepEqual(p.reminder, {hour: 20});
  for (const hour of [21, 19, 7, '18']) assert.equal(sanitizeSchoolPrefs({reminder: {hour}}).reminder, undefined, `정책 밖 시각 ${hour}`);
  assert.deepEqual(sanitizeSchoolPrefs({reminder: {hour: null}}).reminder, {hour: 'auto'});
  assert.equal(p.junk, undefined);
  assert.deepEqual(sanitizeSchoolPrefs(null), {mutedMoments: [], seenPlaces: [], visited: []});
  assert.equal(sanitizeTopik4Row({itemId: 'tii-g4-b-01', choice: 2, at: 5, aided: 'yes'}).aided, false);
  assert.equal(sanitizeTopik4Row({itemId: 'tii', choice: 1.5, at: 5}), null);
  assert.equal(sanitizeTopik4Row({itemId: '<script>', choice: 1, at: 5}), null);
  const store = sanitizeTopik4Store({answers: Array.from({length: 650}, (_, i) => ({itemId: 'tii-1', choice: 0, at: i + 1, day: '2026-12-04'})), announced: '2026-13-01'});
  assert.equal(store.answers.length, 600);
  assert.equal(store.answers[0].at, 51, '새것 600줄');
  assert.equal(store.announced, '');
  assert.equal(sanitizeTopik4Store({announced: '2026-11-20'}).announced, '2026-11-20');
});

/* ── 다리 ── 가짜 브라우저 전역 */
let topLayer = [];
function fakeElement(tag) {
  const listeners = {}, classes = new Set();
  const el = {tag, id: '', className: '', title: '', open: false, isConnected: true, children: [], attrs: {}, srcLog: [],
    classList: {contains: n => classes.has(n), add: n => classes.add(n), remove: n => classes.delete(n)},
    setAttribute(k, v) { this.attrs[k] = v; }, append(...c) { this.children.push(...c); },
    addEventListener(type, fn) { (listeners[type] ??= new Set()).add(fn); }, removeEventListener(type, fn) { listeners[type]?.delete(fn); },
    count: type => listeners[type]?.size || 0, dispatch(type, event = {}) { for (const fn of [...(listeners[type] || [])]) fn(event); },
    showModal() { if (this.open) throw Error('InvalidStateError'); this.open = true; topLayer.push(this); }, show() { this.open = true; },
    close() { if (!this.open) return; this.open = false; topLayer = topLayer.filter(x => x !== this); this.dispatch('close'); }, remove() { this.isConnected = false; }};
  let src = '';
  Object.defineProperty(el, 'src', {get: () => src, set(v) { src = v; el.srcLog.push({src: v, host: globalThis.window?.SYNKSchoolHost}); }});
  return el;
}
function memoryStorage() {
  const map = new Map();
  return {map, getItem: k => map.has(k) ? map.get(k) : null, setItem: (k, v) => map.set(k, String(v)), removeItem: k => map.delete(k), get length() { return map.size; }, key: i => [...map.keys()][i] ?? null};
}
let panel, storage, entries = [];
function installGlobals(search = '') {
  topLayer = [];
  panel = fakeElement('dialog');panel.id = 'world-panel';
  storage = memoryStorage();
  globalThis.localStorage = storage;
  globalThis.window = {addEventListener() {}, removeEventListener() {}, dispatchEvent() {}};
  globalThis.document = {createElement: tag => fakeElement(tag), body: {append() {}}, querySelector: sel => sel === '#world-panel' ? panel : null};
  globalThis.location = {hostname: 'synk.im', search, href: 'https://synk.im/world/'};
}
const flush = async (n = 4) => { for (let i = 0; i < n; i++) await new Promise(r => setImmediate(r)); };
const wait = ms => new Promise(r => setTimeout(r, ms));

function world({account = 'A', arrival = left, plan = null, guestArr = null, pc = false, profile = null, values = {}, status = 'synced', lifeDue = null, speaking = true, me2 = async () => null, reminders = null, openSettings = undefined, learnSoon = undefined, keep4Room = null, openFullMock = undefined, fullMock = undefined} = {}) {
  const calls = [];
  const note = (name, ...args) => calls.push([name, ...args]);
  const client = {snapshot: account ? {accountId: account} : null};
  const opens = name => (...args) => { note(name, ...args); if (!panel.open) panel.showModal(); };
  let arr = arrival, prof = profile, vals = values, k4 = keep4Room;
  const reviews = [];
  const progress = {
    arrival: () => arr, setArrival: patch => { note('setArrival', patch); arr = {...arr, ...patch}; return {arrival: arr}; },
    exportSnapshot: () => ({lessons: {}, reviews: {}, daily: {days: {}}}), dueReviews: () => reviews, status: () => ({phase: status, scoped: true}),
    learningProfile: () => ({profile: prof}), learningProfileValues: () => vals,
    // 내 4급 칸(장 261214-LIFE-keep4-home): 진도 기록의 keep4Room/setKeep4Room과 같은 꼴. 불러오는 중이나 충돌이면 쓰기를 막는다.
    keep4Room: () => normalizeKeep4Room(k4),
    setKeep4Room: patch => { if (status !== 'synced') throw Object.assign(Error('not ready'), {code: 'LIFE_PROGRESS_LOADING'}); note('setKeep4Room', patch); k4 = fitKeep4Room({...(k4 || {}), ...patch}); return {keep4Room: k4}; },
    flush: () => { note('flush'); return Promise.resolve(); },
    updateLearningProfile: options => { note('updateLearningProfile', options); if (options.expectedRevision !== prof?.revision) throw Object.assign(Error('conflict'), {code: 'REVISION_CONFLICT'}); prof = {...prof, values: options.values, revision: prof.revision + 1}; return {profile: prof}; },
  };
  const education = {refresh: () => note('refresh'), metrics: () => ({plan: typeof plan === 'function' ? plan() : plan}), me: () => ({shaky: [{label: '-는지', unit: 'ko2.reading.x'}], clear: [], said: []}),
    practice: opens('practice'), position: opens('position'), mock: opens('mock'), plan: opens('educationPlan'), open: opens('goalWindow')};
  const life = {progress, education, reminders: reminders || {schedule: () => note('schedule')}, ...(lifeDue ? {lifeDue} : {})};
  const entry = createSchoolEntry({client: () => client, life, home: {state: {reduced: false}, planLabel: e => e?.label || ''}, worldUrl: p => `https://synk.im/world/${p}`,
    launchGame: opens('launchGame'), openLife: opens('openLife'), signIn: opens('signIn'), profile: opens('profile'), openStory: async (...a) => { note('openStory', ...a); }, ...(openSettings === undefined ? {} : {openSettings}), ...(learnSoon === undefined ? {} : {learnSoon}),
    openWriting: opens('openWriting'), openSpeaking: speaking ? opens('openSpeaking') : () => ({unavailable: true}), openTown: opens('openTown'), selectLanguage: async lang => note('selectLanguage', lang),
    native: () => pc, guestArrival: () => guestArr, saveGuestArrival: patch => { note('saveGuestArrival', patch); return true; }, blocked: () => false, me2Photo: me2,
    classroom: () => true, close: () => { note('close'); }, studyTimes: () => [1, 'x', 2], storage,
    ...(openFullMock === undefined ? {} : {openFullMock: (...a) => { note('openFullMock', ...a); return openFullMock(...a); }}), ...(fullMock === undefined ? {} : {fullMock})});
  entries.push(entry);
  const api = {calls: [], setLang(v) { this.calls.push(['setLang', v]); }, setSound(v) { this.calls.push(['setSound', v]); }, returned() { this.calls.push(['returned']); }, show() { this.calls.push(['show']); },
    openTopik4(section) { this.calls.push(['openTopik4', section]); return Promise.resolve(); }};
  return {entry, client, calls, api, progress, education, life, reviews, setProfile: p => { prof = p; }, setValues: v => { vals = v; }, setArrival: a => { arr = a; }};
}
async function opened(w) { const p = w.entry.enter(); await flush(1); window.SYNKSchoolHost.ready(w.api); assert.equal(await p, true); return window.SYNKSchoolHost; }

test.beforeEach(() => { installGlobals(); setLang('ko', {save: false}); });
test.afterEach(() => { for (const e of entries.splice(0)) e.drop(); });

test('수명주기: 틀을 올리고, 다리를 주소보다 먼저 두고, 내리면 모두 치운다', async () => {
  const w = world();
  assert.equal(w.entry.free(), true);
  const p = w.entry.enter();
  const dialog = topLayer[0];
  assert.equal(dialog.id, 'school-layer');
  assert.equal(dialog.className, 'seoul-layer school-layer');
  const frame = dialog.children[0];
  assert.equal(frame.title, '새솔대학교');
  assert.equal(frame.attrs.allow, 'autoplay');
  assert.equal(frame.src, 'https://synk.im/world/school/');
  assert.equal(frame.srcLog[0].host?.kind, 'school', '주소를 넣을 때 이미 다리가 있다');
  const host = window.SYNKSchoolHost;
  assert.equal(host.audioBase, 'https://synk.im/world/topik-items/audio/');
  host.ready(w.api);
  assert.equal(await p, true);
  assert.equal(w.entry.active(), true);
  let prevented = false;dialog.dispatch('cancel', {preventDefault: () => { prevented = true; }});
  assert.equal(prevented, true, '뒤로 가기(취소)로 닫히지 않는다');
  dialog.close();
  assert.equal(dialog.open, true, '닫혀도 다시 올린다');
  assert.equal(panel.count('close'), 1);
  w.entry.drop();
  assert.equal(window.SYNKSchoolHost, undefined);
  assert.equal(dialog.isConnected, false);
  assert.equal(dialog.open, false);
  assert.equal(panel.count('close'), 0, '시트 듣기를 뗐다');
  setLang('en', {save: false});
  assert.deepEqual(w.api.calls, [], '언어 듣기도 뗐다');
});

test('학교 파일 하나를 놓치면 틀을 한 번만 다시 받고, 또 놓치면 기다리지 않고 물러난다', async () => {
  const w = world();
  const miss = async frame => { frame.contentWindow = {location: {href: 'https://synk.im/world/school/'}}; frame.dispatch('load'); await wait(560); };
  const p = w.entry.enter(), frame = topLayer[0].children[0];
  frame.contentWindow = {location: {href: 'about:blank'}};frame.dispatch('load');await wait(560);
  assert.equal(frame.srcLog.length, 1, '빈 틀의 load는 놓친 것이 아니다');
  await miss(frame);
  assert.equal(frame.srcLog.length, 2);
  assert.equal(w.entry.active(), true, '다시 받는 동안 학교 자리를 지킨다');
  await window.SYNKSchoolHost.state();
  window.SYNKSchoolHost.ready(w.api);
  assert.equal(await p, true, '두 번째에 받으면 학교가 열린다');
  w.entry.drop();
  const p2 = w.entry.enter(), frame2 = topLayer[0].children[0];
  await miss(frame2);await miss(frame2);
  assert.equal(await p2, false);
  assert.equal(frame2.srcLog.length, 2);
  assert.equal(w.entry.active(), false);
});

test('학교가 이미 기록을 읽기 시작했으면 늦게 서도 틀을 다시 받지 않는다', async () => {
  const w = world(), p = w.entry.enter(), frame = topLayer[0].children[0];
  await window.SYNKSchoolHost.state();
  frame.contentWindow = {location: {href: 'https://synk.im/world/school/'}};frame.dispatch('load');await wait(560);
  assert.equal(frame.srcLog.length, 1);
  window.SYNKSchoolHost.ready(w.api);
  assert.equal(await p, true);
});

const schoolLoad = frame => { frame.contentWindow = {location: {href: 'https://synk.im/world/school/'}}; frame.dispatch('load'); };
test('다 받았는데 15초 안에 서지 않으면 물러난다', async () => {
  mock.timers.enable({apis: ['setTimeout']});
  try {
    const w = world(), p = w.entry.enter(), frame = topLayer[0].children[0];
    void window.SYNKSchoolHost.state();
    schoolLoad(frame);
    mock.timers.tick(14999);await flush();
    assert.equal(w.entry.active(), true);
    mock.timers.tick(1);
    assert.equal(await p, false);
    assert.equal(frame.srcLog.length, 1);
  } finally { mock.timers.reset(); }
});

test('15초 직전에 다 받았으면 학교가 설 10초를 준다', async () => {
  mock.timers.enable({apis: ['setTimeout']});
  try {
    const w = world(), p = w.entry.enter(), frame = topLayer[0].children[0];
    void window.SYNKSchoolHost.state();
    mock.timers.tick(14900);schoolLoad(frame);
    mock.timers.tick(9999);await flush();
    assert.equal(w.entry.active(), true);
    mock.timers.tick(1);
    assert.equal(await p, false);
  } finally { mock.timers.reset(); }
});

test('느려서 아직 받는 중이면 더 기다리고, 늦게 다 받아도 학교가 열린다', async () => {
  mock.timers.enable({apis: ['setTimeout']});
  try {
    const w = world(), p = w.entry.enter(), frame = topLayer[0].children[0];
    mock.timers.tick(20000);
    void w.entry.enter();
    mock.timers.tick(15000);
    void window.SYNKSchoolHost.state();
    schoolLoad(frame);
    mock.timers.tick(9000);await flush();
    assert.equal(w.entry.active(), true);
    window.SYNKSchoolHost.ready(w.api);
    assert.equal(await p, true);
    assert.equal(frame.srcLog.length, 1);
    mock.timers.tick(60000);await flush();
    assert.equal(w.entry.active(), true, '열린 뒤에는 한도가 닫지 않는다');
  } finally { mock.timers.reset(); }
});

test('늦게 다 받거나 다시 받거나 다시 불러도 모두 합쳐 45초를 넘기지 않는다', async () => {
  mock.timers.enable({apis: ['setTimeout']});
  try {
    const w = world(), p = w.entry.enter(), frame = topLayer[0].children[0];
    mock.timers.tick(40000);
    schoolLoad(frame);mock.timers.tick(500);
    assert.equal(frame.srcLog.length, 2);
    void window.SYNKSchoolHost.state();
    void w.entry.enter();
    mock.timers.tick(3500);schoolLoad(frame);
    mock.timers.tick(999);await flush();
    assert.equal(w.entry.active(), true);
    mock.timers.tick(1);
    assert.equal(await p, false);
  } finally { mock.timers.reset(); }
});

test('기다린 지 3초가 지나면 화면 언어로 안내를 보이고, 학교가 서면 치운다', async () => {
  mock.timers.enable({apis: ['setTimeout']});
  try {
    const w = world(), p = w.entry.enter(), note = topLayer[0].children[1];
    assert.equal(note.attrs.role, 'status');
    mock.timers.tick(2999);setLang('en', {save: false});
    assert.ok(!note.textContent && !note.attrs.style, '3초 전에는 글도 바탕도 없다');
    mock.timers.tick(1);
    assert.equal(note.textContent, 'Loading your school…');
    assert.match(note.attrs.style, /background:#05060c/);
    setLang('mn', {save: false});
    assert.equal(note.textContent, 'Сургуулийг ачаалж байна…');assert.equal(note.lang, 'mn');
    setLang('ko', {save: false});
    assert.equal(note.textContent, '학교를 불러오고 있어요');
    window.SYNKSchoolHost.ready(w.api);
    assert.equal(await p, true);
    assert.equal(note.isConnected, false);
  } finally { mock.timers.reset(); }
});

test('3초 안에 학교가 서면 안내가 뜨지 않는다', async () => {
  mock.timers.enable({apis: ['setTimeout']});
  try {
    const w = world(), p = w.entry.enter(), note = topLayer[0].children[1];
    mock.timers.tick(2900);window.SYNKSchoolHost.ready(w.api);
    assert.equal(await p, true);
    mock.timers.tick(60000);setLang('en', {save: false});
    assert.ok(!note.textContent && !note.isConnected);
  } finally { mock.timers.reset(); }
});

test('학교가 시작하다 깨졌다고 알리면 기다리지 않고 물러나고, 선 뒤에는 듣지 않는다', async () => {
  mock.timers.enable({apis: ['setTimeout']});
  try {
    const w = world(), p = w.entry.enter(), note = topLayer[0].children[1], host = window.SYNKSchoolHost;
    void host.state();mock.timers.tick(1000);
    host.fail();
    assert.equal(await p, false);
    assert.equal(w.entry.active(), false);
    mock.timers.tick(60000);
    assert.ok(!note.textContent && !note.attrs.style, '안내가 뒤늦게 뜨지 않는다');
    host.fail();
    const p2 = w.entry.enter();
    window.SYNKSchoolHost.ready(w.api);window.SYNKSchoolHost.fail();
    assert.equal(await p2, true);
    assert.equal(w.entry.active(), true);
  } finally { mock.timers.reset(); }
});

test('계속 받는 중이어도 45초면 물러나고, 남의 다리는 지우지 않는다', async () => {
  mock.timers.enable({apis: ['setTimeout']});
  try {
    const w = world(), p = w.entry.enter();
    mock.timers.tick(15000);mock.timers.tick(29999);await flush();
    assert.equal(w.entry.active(), true);
    mock.timers.tick(1);
    assert.equal(await p, false);
    assert.equal(w.entry.active(), false);
    const other = {kind: 'other'};window.SYNKSchoolHost = other;
    w.entry.drop();
    assert.equal(window.SYNKSchoolHost, other);
  } finally { mock.timers.reset(); }
});

test('state: 약속 3절의 꼴로 실제 기록만 넣는다', async () => {
  const plan = {selected: {id: 'les:cafe', route: 'lesson', lessonId: 'cafe-order-visit', packId: 'cafe', label: '카페 · 5분', minutes: 5}, reason: '마친 레슨 바로 다음이에요.', reasons: ['progress.next'],
    examPlan: {areas: [{area: 'reading', remaining: 1}], next: {area: 'reading'}}};
  const w = world({plan, values: {examDate: '2027-04-12'}, lifeDue: {judge: () => ({state: 'engine', ids: ['a', 'b']})}});
  const host = await opened(w);
  storage.setItem(SCHOOL_TOPIK4_KEY + 'A', JSON.stringify({answers: [{itemId: 'tii-1', choice: 0, at: 9}], announced: '2026-11-20'}));
  const s = await host.state();
  assert.equal(s.owner, 'A');
  assert.equal(s.lang, 'ko');
  assert.equal(s.level, 'easy');
  assert.equal(s.dream, 'idol');
  assert.equal(s.native, false);
  assert.equal(s.student.name, '볼로르');
  assert.equal(s.arrival.stage, 'left');
  assert.equal(s.plan.selected.token, 'les:cafe');
  assert.equal(s.plan.reason, '마친 레슨 바로 다음이에요.');
  assert.equal(s.facts.readState, 'ready');
  assert.equal(s.facts.dueCount, 2, '신판 판정이면 판정 수');
  assert.deepEqual(s.facts.studyTimes, [1, 2]);
  assert.deepEqual(s.facts.followups, []);
  assert.equal(s.facts.examDate, '2027-04-12');
  assert.equal(s.facts.dDay, false);
  assert.ok(s.facts.days.today && 'previous' in s.facts.days, 'homeTutorDays');
  assert.deepEqual(s.position, [{name: '-는지', status: 'practice'}]);
  assert.equal(s.progress.topik4, 1);
  assert.equal(s.classroom, true);
  assert.deepEqual(s.week[0].route, {kind: 'week', from: 'week'}, '4급 목표가 아니고 계획에 읽기 활동이 없으면 WORLD 이번 주 계획으로');
  assert.deepEqual(s.topik4, {answers: [{itemId: 'tii-1', choice: 0, at: 9, aided: false, day: '1970-01-01'}], announced: '2026-11-20'});
  assert.equal(s.day.term >= 1, true);
  assert.deepEqual(s.settings, {peopleEnabled: true, mutedMoments: [], sound: false});
});

test('state: 기록 상태 · 복습 수(확인 중이면 넣지 않음 · 지금 판이면 진도 수) · 손님 학교', async () => {
  const c = world({status: 'conflict', lifeDue: {judge: () => ({state: 'checking'})}});
  let s = await (await opened(c)).state();
  assert.equal(s.facts.readState, 'conflict');
  assert.equal('dueCount' in s.facts, false);
  c.entry.drop();
  const u = world({status: 'unreadable'});u.reviews.push({id: 'r'});
  s = await (await opened(u)).state();
  assert.equal(s.facts.readState, 'unreadable');
  assert.equal(s.facts.dueCount, 1);
  u.entry.drop();
  installGlobals('?school=1');
  const g = world({account: null, arrival: null, guestArr: null});
  assert.equal(g.entry.free(), true, '?school=1은 서울행 기록이 없어도 연다');
  s = await (await opened(g)).state();
  assert.equal(s.owner, 'guest');
  assert.equal(s.arrival.stage, 'left');
  assert.equal(s.classroom, false, '손님은 우리 반이 없다');
  assert.equal(s.day.line, null);
});

test('state: 내 사진은 받으면 쓰고, 2.5초를 넘기면 얼굴 없이 그린다', async () => {
  const ok = world({arrival: {...left, photo: 'me'}, me2: async () => 'https://cdn.example/me.jpg'});
  assert.equal((await (await opened(ok)).state()).student.face, 'https://cdn.example/me.jpg');
  ok.entry.drop();
  const bad = world({arrival: {...left, photo: 'me'}, me2: async () => { throw Error('x'); }});
  assert.equal((await (await opened(bad)).state()).student.face, null);
  bad.entry.drop();
  const slow = world({arrival: {...left, photo: 'me'}, me2: () => new Promise(() => {})});
  const host = await opened(slow);
  mock.timers.enable({apis: ['setTimeout']});
  try {
    const p = host.state();await flush();
    mock.timers.tick(2500);
    assert.equal((await p).student.face, null);
    assert.equal((await host.state()).student.face, null, '이미 늦은 요청은 다시 기다리지 않는다');
  } finally { mock.timers.reset(); }
});

test('WORLD 시트가 닫히면 학교가 다시 읽는다 — 주인이 바뀌었거나 시트가 다시 열렸으면 아니다', async () => {
  const w = world();await opened(w);
  panel.showModal();panel.close();
  await wait(5);
  assert.deepEqual(w.api.calls, [['returned']]);
  w.api.calls.length = 0;
  panel.showModal();panel.close();panel.showModal();
  await wait(5);
  assert.deepEqual(w.api.calls, [], '닫히자마자 다시 열렸다');
  panel.close();await wait(5);w.api.calls.length = 0;
  w.client.snapshot = {accountId: 'B'};
  panel.showModal();panel.close();
  await wait(5);
  assert.deepEqual(w.api.calls, []);
  assert.equal(w.entry.onIdentity(), true, '주인이 바뀌면 틀을 내린다');
  assert.equal(w.entry.active(), false);
});

test('언어 · 소리: 앱 언어가 바뀌면 학교도, 앱 소리를 끄면 학교 배경음도 끈다', async () => {
  const w = world();const host = await opened(w);
  setLang('mn', {save: false});
  assert.deepEqual(w.api.calls, [['setLang', 'mn']]);
  w.api.calls.length = 0;
  host.setSound(true);
  assert.equal(getPref('sound'), true);
  setPref('sound', false);
  assert.deepEqual(w.api.calls, [['setSound', false]]);
  assert.equal(JSON.parse(storage.getItem(SCHOOL_PREFS_KEY + 'A')).sound, false);
});

test('학교에서 켜고 끄신 소리를 SYNK 앱들이 함께 쓰는 상자에 그때마다 알리고, 상자가 없으면 지금처럼 저장만 한다', async () => {
  const w = world(), told = [];const host = await opened(w);
  window.__synkWorldMe = {me: {pick: (...v) => told.push(v), seat: () => null}};
  assert.equal(host.setSound(true).ok, true);
  assert.equal(host.setSound(false).ok, true);
  assert.deepEqual(told, [['sound', true], ['sound', false]]);
  delete window.__synkWorldMe;
  assert.equal(host.setSound(true).ok, true);
  assert.equal(told.length, 2);
});

test('종이에서 시험을 고르시면 날이 비어 있을 때만 다른 SYNK 앱의 날을 쓸지 여쭙고, 답하시면 종이를 다시 그린다', async () => {
  const cards = [], day = {value: '2027-04-11', why: () => 'LEVEL에서 정하신 시험 날이에요', undo() {}}, me = {pick() {}, seat: () => day, invite: card => cards.push(card)};
  const w = world({account: null, guestArr: left});const host = await opened(w);window.__synkWorldMe = {me};
  try {
    assert.deepEqual(host.saveGoal({goal: 'travel'}), {ok: true});assert.equal(cards.length, 0);
    assert.deepEqual(host.saveGoal({goal: 'exam'}), {ok: true});assert.deepEqual([cards.length, cards[0].foot, cards[0].slots['시험일']()], [1, 'set', true]);
    w.api.calls.length = 0;cards[0].done(true);assert.deepEqual(w.api.calls, [['returned']]);assert.equal((await host.state()).goal.known.day, day.value);
    host.saveGoal({examDate: '2027-05-16'});assert.equal(cards[0].slots['시험일'](), false);assert.equal((await host.state()).goal.known, undefined);
    const month = await opened(world({profile: {consent: true, revision: 1, values: {}}, values: {examDate: '2027-05'}}));
    assert.deepEqual([(await month.state()).goal.known, (await month.state()).goal.examDate], [undefined, undefined], '달만 정하셨어도 답하신 것이다');
  } finally { delete window.__synkWorldMe; }
});

test('학습 목표에 시험을 적어 두신 손님의 날은 그 한 곳에서만 읽고 고친다', async () => {
  const values = {reasons: ['exam'], primaryReason: 'exam', examType: 'topik2', examDate: '2027-04-11'}, w = world({account: null, guestArr: left, profile: {consent: true, revision: 1, values}, values});const host = await opened(w);
  assert.deepEqual(host.saveGoal({examDate: '2027-05-16'}), {ok: true});const kept = w.calls.filter(([n]) => n === 'updateLearningProfile').at(-1)[1].values;assert.deepEqual(kept, {...values, examDate: '2027-05-16'});
  w.setValues(kept);assert.equal((await host.state()).goal.examDate, '2027-05-16');w.setValues({...values, examDate: undefined});assert.equal((await host.state()).goal.examDate, undefined, '목표 창에서 비우신 날이 되살아나지 않는다');
});

// 2화부터는 장면 이름이 scenes에 남지 않는다. 학교는 서울행 기록에 든 epDone(화를 마친 때)으로 2화를 본 것을 안다.
const EP2 = Date.parse('2026-12-03T10:00:00Z');
test('2화 마침: 학교로 넘기는 arrival에 epDone을 싣되, 회차 이름이고 값이 시각인 칸만 싣는다', async () => {
  const epDoneOf = async arrival => (await (await opened(world({arrival}))).state()).arrival.epDone;
  assert.deepEqual(await epDoneOf({...left, epDone: {s1e02: EP2, s1e03: 0}}), {s1e02: EP2, s1e03: 0});
  assert.deepEqual(await epDoneOf({...left, epDone: {s1e02: EP2, after8: EP2, s1e2: EP2, s1e99: EP2, s1e04: '1', s1e05: null, s1e06: -1, s1e07: 1.5}}), {s1e02: EP2}, '8화 뒤 표시와 꼴이 틀린 칸은 뺀다');
  for (const epDone of [undefined, null, [], 's1e02', 7, {}]) assert.deepEqual(await epDoneOf({...left, epDone}), {}, JSON.stringify(epDone));
  // 다른 칸의 모양은 그대로다.
  const {epDone, ...rest} = (await (await opened(world({arrival: {...left, epDone: {s1e02: EP2}}}))).state()).arrival;
  assert.deepEqual(rest, (({epDone: _, ...same}) => same)((await (await opened(world())).state()).arrival));
  assert.deepEqual(Object.keys(rest), ['stage', 'scenes', 'dream', 'dreamLocked']);
  // 기록이 없는 손님(?school=1)도 빈 묶음이다.
  installGlobals('?school=1');
  assert.deepEqual((await (await opened(world({account: null}))).state()).arrival.epDone, {});
});

test('2화 마침: 학교를 연 채 2화를 마치면(다른 기기) 한 번만 다시 읽히고, 열기만 했거나 때만 달라지면 그대로다', async () => {
  const w = world(), host = await opened(w);
  await host.state();
  const again = async () => { w.entry.refresh(); await wait(160); return w.api.calls.length; };
  assert.equal(await again(), 0, '같은 기록이면 다시 그리지 않는다');
  w.setArrival({...left, epOpen: {s1e02: EP2}});
  assert.equal(await again(), 0, '2화를 열기만 했으면 그대로다');
  w.setArrival({...left, epDone: {s1e02: 0}});
  assert.equal(await again(), 1, '마친 때가 생기면 다시 읽힌다');
  assert.deepEqual(w.api.calls, [['returned']]);
  assert.equal(await again(), 1, '바뀐 표지를 기억한다');
  w.setArrival({...left, epDone: {s1e02: EP2}});
  assert.equal(await again(), 1, '때만 달라졌으면 그대로다');
});

test('2화 마침: 생활 기록의 epDone이 학교에서 하린의 한 줄까지 이어진다', async () => {
  const harin = async arrival => {
    const raw = await (await opened(world({arrival: readArrival(arrival)}))).state(), s = normalizeState(raw);
    return selectSchoolSpeech({now: EP2, arrival: s.arrival, surface: 'room', npcId: 'harin', facts: {...s.facts, room: 'stage', seenPlaces: ['stage']}});
  };
  assert.equal((await harin({...left, epDone: {s1e02: EP2}})).line.ko, '웬일로 내가 먼저 왔네.');
  assert.equal((await harin(left)).status, 'unmet');
});

test('refresh: 120ms로 모으고, 표지가 바뀐 때만 한 번 다시 읽힌다', async () => {
  let plan = {selected: {id: 'one', route: 'lesson'}, reason: 'a'};
  const w = world({plan: () => plan});const host = await opened(w);
  await host.state();
  const refreshBefore = w.calls.filter(([n]) => n === 'refresh').length;
  w.entry.refresh();w.entry.refresh();
  await wait(160);
  assert.deepEqual(w.api.calls, [], '같은 표지면 다시 그리지 않는다');
  assert.equal(w.calls.filter(([n]) => n === 'refresh').length, refreshBefore, '표지 확인은 education.refresh를 다시 부르지 않는다');
  plan = {selected: {id: 'two', route: 'lesson'}, reason: 'b'};
  w.entry.refresh();w.entry.refresh();w.entry.refresh();
  await wait(160);
  assert.deepEqual(w.api.calls, [['returned']]);
  w.entry.refresh();await wait(160);
  assert.equal(w.api.calls.length, 1, '바뀐 표지를 기억한다 — 끝없이 돌지 않는다');
  plan = {selected: {id: 'three', route: 'lesson'}};
  panel.showModal();w.entry.refresh();await wait(160);
  assert.equal(w.api.calls.length, 1, '활동 시트가 열려 있으면 닫힐 때(returned) 맡긴다');
});

test('host 설정 메서드: 검증하고 주인 칸에 남긴다', async () => {
  const w = world({profile: {consent: true, revision: 3, values: {reasons: ['travel'], primaryReason: 'travel', examType: 'topik1', examDate: '2027-04-12'}}});
  const host = await opened(w);
  const prefs = () => JSON.parse(storage.getItem(SCHOOL_PREFS_KEY + 'A'));
  assert.deepEqual(host.setLang('en'), {ok: true});
  assert.equal(currentLang(), 'en');
  await flush();
  assert.ok(w.calls.some(([n, v]) => n === 'selectLanguage' && v === 'en'));
  assert.equal(host.setLang('fr').error, true);
  assert.deepEqual(host.setLevel('word'), {ok: true});assert.equal(prefs().level, 'word');
  assert.equal(host.setLevel('hard').error, true);
  assert.deepEqual(host.setDream('actor'), {ok: true});assert.equal(prefs().dream, 'actor');
  const dreamCall = w.calls.find(([n]) => n === 'setArrival')[1];
  assert.equal(dreamCall.dream, 'actor');
  assert.ok(!('issuedAt' in dreamCall) || Number.isFinite(dreamCall.issuedAt), '첫날 기준은 있던 값만 옮긴다');
  assert.equal(host.setDream('singer').error, true);
  assert.deepEqual(host.setPeopleEnabled(false), {ok: true});assert.equal(prefs().peopleEnabled, false);
  assert.equal(host.setPeopleEnabled('no').error, true);
  assert.deepEqual(host.setMuted(['W2', 'W2', 'bad moment']), {ok: true});assert.deepEqual(prefs().mutedMoments, ['W2']);
  assert.equal(host.setMuted('W2').error, true);
  assert.deepEqual(host.setSound(false), {ok: true});assert.equal(prefs().sound, false);
  assert.deepEqual(host.markSeen('office'), {ok: true});host.markSeen('office');assert.deepEqual(prefs().seenPlaces, ['office']);
  assert.equal(host.markSeen('../x').error, true);
  assert.deepEqual(host.markVisited('library-3'), {ok: true});host.markVisited('library-3');assert.deepEqual(prefs().visited, ['library-3']);
  assert.deepEqual(host.saveGoal({goal: 'exam', examDate: '2027-05-01'}), {ok: true});
  assert.deepEqual(prefs().goal, {goal: 'exam', examDate: '2027-05-01'});
  const update = w.calls.find(([n]) => n === 'updateLearningProfile')[1];
  assert.equal(update.expectedRevision, 3);
  assert.equal(update.values.examDate, '2027-05-01');
  assert.deepEqual(update.values.reasons, ['exam']);
  assert.ok(w.calls.some(([n]) => n === 'flush'), '목표를 계정에 쓰면 곧바로 보낸다');
  assert.deepEqual(host.saveGoal({goal: 'exam', examDate: ''}), {ok: true});
  assert.equal(w.calls.filter(([n]) => n === 'updateLearningProfile').at(-1)[1].values.examDate, null, '시험 날짜를 비우면 계정 날짜도 비운다');
  assert.deepEqual(host.saveGoal({goal: 'travel'}), {ok: true, opened: true}, '시험 정보가 있으면 시험 밖 목표는 WORLD 학습 목표 창이 맡는다');
  assert.equal(w.calls.filter(([n]) => n === 'updateLearningProfile').length, 2);
  assert.equal(last(w)[0], 'goalWindow', '학습 목표 창을 학교 위에 연다');
  assert.equal(prefs().goal.goal, 'exam', '계정에 못 쓴 목표를 이 기기에 몰래 적지 않는다');
  if (panel.open) panel.close();
  w.setProfile({consent: true, revision: 9, values: {examType: 'topik1', examDate: '2027-04-12', reasons: ['exam'], primaryReason: 'exam'}});
  w.progress.updateLearningProfile = () => { throw Error('REVISION_CONFLICT'); };
  assert.deepEqual(host.saveGoal({goal: 'exam', examDate: '2027-06-01'}), {ok: false, error: true}, '계정 저장이 실패해도 죽지 않는다');
  assert.notEqual(prefs().goal.examDate, '2027-06-01', '계정에 못 쓴 날짜는 이 기기에도 적지 않는다(실패와 같은 결과)');
  assert.deepEqual(host.saveGoal({examDate: '2027-02-31'}), {ok: false, error: true});
  w.setProfile({consent: false});
  assert.deepEqual(host.saveGoal({goal: 'work'}), {ok: true}, '동의 전이면 계정에 쓰지 않는다');
});

test('알림(알림 기기 없는 셸) · 4급 기록 · 답 · 지우기', async () => {
  const w = world();const host = await opened(w);
  const reminders = () => JSON.parse(storage.getItem('synk.world.reminders.v1.A'));
  assert.deepEqual(await host.saveReminder({hour: 'auto'}), {ok: true});
  assert.equal(reminders().enabled, true);assert.equal(reminders().hour, null);
  assert.equal((await host.state()).reminder.hour, 'auto', '알아서(최근 공부 시간대 · 없으면 저녁 7시)');
  assert.deepEqual(await host.saveReminder({hour: 18}), {ok: true});
  assert.equal(reminders().hour, 18);
  assert.equal((await host.state()).reminder.hour, 18);
  assert.deepEqual(await host.saveReminder({hour: null}), {ok: true}, 'null은 알아서');
  assert.equal(reminders().hour, null);
  assert.deepEqual(await host.saveReminder({hour: 0}), {ok: true});
  assert.equal(reminders().enabled, false);
  assert.equal((await host.state()).reminder.hour, 0);
  assert.ok(w.calls.filter(([n]) => n === 'schedule').length >= 4);
  for (const hour of [21, 19, 7, '20', undefined]) assert.deepEqual(await host.saveReminder({hour}), {ok: false, error: true}, `정책 밖 ${hour}`);
  assert.equal(reminders().enabled, false, '거절한 값은 저장소를 건드리지 않는다');
  // 발표일은 계정의 keep4Room에 적는다(내 4급 장 만들 것 2). 첫 날짜는 새 주기, 지우기는 빈 날짜와 지운 시각을 남긴다.
  assert.deepEqual(host.saveAnnounced('2026-11-20'), {ok: true, newCycle: true});
  assert.equal(w.progress.keep4Room().announced, '2026-11-20');
  assert.deepEqual(host.saveAnnounced(''), {ok: true, newCycle: false});
  assert.equal(w.progress.keep4Room().announced, '');assert.equal(typeof w.progress.keep4Room().announcedUpdatedAt, 'number', '지운 시각이 남아 「한 번도 적지 않음」과 갈린다');
  assert.deepEqual(host.saveAnnounced('2026-99-01'), {ok: false, error: true});
  assert.deepEqual(host.recordTopik4({itemId: 'tii-g4-b-01', choice: 1, at: 100, aided: false, day: '2026-12-04'}), {ok: true});
  assert.deepEqual(host.recordTopik4({itemId: 'tii', choice: 'a', at: 1}), {ok: false, error: true});
  storage.setItem(SCHOOL_TOPIK4_KEY + 'A', JSON.stringify({answers: Array.from({length: 600}, (_, i) => ({itemId: 'tii-1', choice: 0, at: i + 1}))}));
  host.recordTopik4({itemId: 'tii-2', choice: 0, at: 9999});
  const saved = JSON.parse(storage.getItem(SCHOOL_TOPIK4_KEY + 'A')).answers;
  assert.equal(saved.length, 600);assert.equal(saved.at(-1).itemId, 'tii-2');
  assert.deepEqual(host.answerExam(1), {ok: true});
  assert.deepEqual(host.reviewDone('안녕하세요.'), {unavailable: true}, '앱은 학교 종이에서 복습을 적지 않는다 — 적었다고 하지 않는다');
  storage.setItem(SCHOOL_SAID_KEY + 'A', '[]');storage.setItem(SCHOOL_PREFS_KEY + 'A', '{}');
  w.entry.clearLocal('A');
  assert.equal(storage.getItem(SCHOOL_SAID_KEY + 'A'), null);
  assert.deepEqual(JSON.parse(storage.getItem(SCHOOL_TOPIK4_KEY + 'A')), {answers: [], announced: ''}, '답만 비우고 열쇠는 남긴다(아직 옮기지 않은 기기 사본 날짜가 사라지지 않게)');
  assert.equal(storage.getItem(SCHOOL_PREFS_KEY + 'A'), '{}', '화면 설정은 학습 기록이 아니다');
  assert.deepEqual(host.exit(), {ok: true});
  assert.equal(w.entry.active(), false);
});

test('꿈: 서울행 기록이 없으면 기록을 새로 만들지 않고, 손님은 손님 사본을 고친다', async () => {
  const none = world({arrival: null});installGlobals('?school=1');
  const n2 = world({arrival: null});const h = await opened(n2);
  assert.deepEqual(h.setDream('actor'), {ok: true});
  assert.equal(n2.calls.some(([n]) => n === 'setArrival'), false);
  n2.entry.drop();none.entry.drop();
  const g = world({account: null, guestArr: left});const gh = await opened(g);
  gh.setDream('actor');
  assert.deepEqual(g.calls.find(([n]) => n === 'saveGuestArrival'), ['saveGuestArrival', {dream: 'actor'}]);
  g.entry.drop();
  const deny = world();const dh = await opened(deny);
  deny.progress.setArrival = () => false;
  assert.deepEqual(dh.setDream('actor'), {ok: false, error: true}, '계정 저장 거절을 그대로 알린다');
});

test('꿈: 5화 최종 심사에 붙은 뒤에는 서울행과 똑같이 잠기고 아무것도 저장하지 않는다(계정, 손님)', async () => {
  const joined = {...left, dream: 'idol', call: '언니', team: 'rivet', addr: '언니', door: 'idol'};
  for (const over of [{arrival: joined}, {account: null, guestArr: joined}]) {
    const w = world(over);const h = await opened(w);
    const key = SCHOOL_PREFS_KEY + (over.account === null ? 'guest' : 'A'), before = storage.getItem(key);
    assert.equal((await h.state()).arrival.dreamLocked, true, '설정 화면이 잠긴 글을 보인다');
    assert.deepEqual(h.setDream('actor'), {ok: false, locked: true});
    assert.equal(w.calls.some(([n]) => n === 'setArrival' || n === 'saveGuestArrival'), false);
    assert.equal(storage.getItem(key), before);
    w.entry.drop();
  }
});

const PLAN = {selected: {id: 'sel', route: 'lesson', lessonId: 'greetings-expressions', label: '첫 인사'}, alternatives: [{id: 'alt', route: 'game', gameId: 'rhythm'}],
  today: {items: [{open: {id: 'prac', route: 'practice', skillId: 'ko2.reading.grammar'}}, {open: {id: 'rev', route: 'review', lessonId: 'L', reviewIds: ['r1']}}, {open: {id: 'mock', route: 'mock'}},
    {open: {id: 'pos', route: 'position'}}, {open: {id: 'wri', route: 'writing', routeId: 'writing:54'}}, {open: {id: 'spk', route: 'speaking'}}, {open: {id: 'drm', route: 'game', gameId: 'drama'}}]}, examPlan: {areas: []}};
const last = w => w.calls.filter(([n]) => !['refresh', 'close'].includes(n)).at(-1);
test('open: 경로 18가지가 실제 WORLD 함수로 간다', async () => {
  const w = world({plan: PLAN});const host = await opened(w);
  const go = async (route, want, result = {ok: true}) => {
    if (panel.open) panel.close();
    w.calls.length = 0;
    assert.deepEqual(await host.open(route), result, JSON.stringify(route));
    if (want) assert.deepEqual(last(w), want, JSON.stringify(route));
  };
  await go({kind: 'plan', token: 'sel'}, ['openLife', 'start', 'greetings-expressions']);
  await go({kind: 'plan', token: 'alt'}, ['launchGame', 'rhythm']);
  await go({kind: 'plan', token: 'prac'}, ['practice', 'ko2.reading.grammar']);
  await go({kind: 'plan', token: 'rev'}, ['openLife', 'reviewStart', 'L', ['r1']]);
  await go({kind: 'plan', token: 'mock'}, ['mock']);
  await go({kind: 'plan', token: 'pos'}, ['position', {start: true}]);
  await go({kind: 'plan', token: 'wri'}, ['openWriting', {dataset: {writingRoute: 'writing:54'}}]);
  await go({kind: 'plan', token: 'spk'}, ['openSpeaking', {dataset: {speakingRoute: 'speaking'}}]);
  w.api.calls.length = 0;
  await go({kind: 'plan', token: 'gone', selected: {id: 'gone'}}, null, {unavailable: true, stale: true});
  assert.equal(w.calls.some(([n]) => ['openLife', 'launchGame', 'practice', 'mock', 'position', 'openWriting', 'openSpeaking'].includes(n)), false, '사라진 줄 대신 다른 추천을 열지 않는다');
  assert.deepEqual(w.api.calls, [['returned']], '학교를 지금 계획으로 다시 읽힌다');
  await go({kind: 'plan'}, ['openLife', 'start', 'greetings-expressions'], {ok: true});
  await go({kind: 'lesson', mode: 'learn'}, ['openLife', 'next']);
  await go({kind: 'lesson', mode: 'packs'}, ['openLife', 'packs']);
  await go({kind: 'cafe'}, ['openLife', 'cafe']);
  await go({kind: 'review'}, ['openLife', 'review']);
  await go({kind: 'game', gameId: 'order'}, ['launchGame', 'order']);
  await go({kind: 'game', gameId: 'evil'}, null, {unavailable: true});
  await go({kind: 'hangul', gameId: 'hangul'}, ['launchGame', 'hangul']);
  await go({kind: 'drama', gameId: 'drama'}, ['launchGame', 'drama', {seoul: true}]);
  await go({kind: 'speaking'}, ['openSpeaking', {dataset: {speakingRoute: 'speaking'}}]);
  await go({kind: 'writing'}, ['openWriting', {dataset: {writingRoute: 'writing'}}]);
  await go({kind: 'road', part: 'road'}, ['openStory']);
  assert.deepEqual(w.api.calls.at(-1), ['returned'], '내 길을 닫고 오면 다시 읽힌다');
  await go({kind: 'town'}, ['openTown', undefined]);
  await go({kind: 'position'}, ['position']);
  await go({kind: 'diagnostic'}, ['position', {start: true}]);
  await go({kind: 'week'}, ['educationPlan']);
  await go({kind: 'goal'}, ['goalWindow']);
  await go({kind: 'settings'}, ['profile']);
  await go({kind: 'classroom', part: 'lessons'}, ['profile']);
  await go({kind: 'reminder'}, null, {unavailable: true});
  await go({kind: 'mock'}, ['mock']);
  await go({kind: 'id'}, null, {unavailable: true});
  await go({kind: 'topik4'}, null, {unavailable: true});
  await go({kind: 'nope'}, null, {unavailable: true});
  await go(null, null, {unavailable: true});
});

test('open: 손님 · 계획 없음 · 모듈 없음 · 이번 주 계획 없음은 학교 안 종이로', async () => {
  const w = world({account: null, guestArr: null, arrival: null, plan: {selected: null}, speaking: false});
  installGlobals('?school=1');
  const g = world({account: null, guestArr: null, arrival: null, plan: {selected: null}, speaking: false});
  const host = await opened(g);
  assert.deepEqual(await host.open({kind: 'plan', token: 'x'}), {unavailable: true, stale: true});
  assert.deepEqual(await host.open({kind: 'speaking'}), {unavailable: true});
  assert.deepEqual(await host.open({kind: 'week'}), {unavailable: true});
  assert.deepEqual(await host.open({kind: 'road', part: 'mom'}), {unavailable: true}, '서울행 기록이 없으면 내 길이 없다');
  assert.deepEqual(await host.open({kind: 'settings'}), {ok: true});
  assert.equal(last(g)[0], 'signIn');
  if (panel.open) panel.close();
  assert.deepEqual(await host.open({kind: 'classroom'}), {ok: true});
  assert.equal(last(g)[0], 'signIn');
  w.entry.drop();
});

test('앱 안 실전 모의: 계정 학생만 월드 틀 시트로 열고, 누른 줄과 8주 구간을 넘기며, 상태에 fullMock을 싣는다(HOST.md 8절)', async () => {
  const view = {device: {run: 'mq0abc-abcd1234', order: ['listening', 'writing', 'reading'], closed: ['listening'], remainingMs: 600000}, rows: [], pending: 1, phase: 'waiting', accepts: true};
  const w = world({plan: PLAN, openFullMock: () => ({ok: true}), fullMock: () => view});
  const host = await opened(w);
  assert.deepEqual(await host.open({kind: 'fullMock', from: 'resume', canNew: true}), {ok: true});
  assert.deepEqual(last(w), ['openFullMock', {from: 'resume', canNew: true}]);
  assert.deepEqual(await host.open({kind: 'fullMock', from: 'weird', canNew: 'yes'}), {ok: true});
  assert.deepEqual(last(w), ['openFullMock', {from: 'mock', canNew: false}], '모르는 줄은 실전 모의 줄, 참이 아닌 구간은 거짓');
  assert.deepEqual((await host.state()).fullMock, view);
  // 결과의 다음 단추: 읽기 · 듣기는 학교의 4급 문제를 그 영역으로, 쓰기는 쓰기 연습 길로
  assert.deepEqual(await w.entry.openArea('reading'), {ok: true});
  assert.deepEqual(w.api.calls.at(-1), ['openTopik4', 'reading']);
  assert.deepEqual(await w.entry.openArea('writing'), {ok: true});
  assert.equal(last(w)[0], 'openWriting');
  assert.deepEqual(await w.entry.openArea('speaking'), {unavailable: true});
  w.entry.returned();
  assert.deepEqual(w.api.calls.at(-1), ['returned']);
  w.entry.drop();
  // 손님과 여는 곳이 없는 셸은 학교 안 길(웹 줄)로
  installGlobals('?school=1');
  const g = world({account: null, guestArr: null, arrival: null, plan: PLAN, openFullMock: () => ({ok: true}), fullMock: () => view});
  const gh = await opened(g);
  assert.deepEqual(await gh.open({kind: 'fullMock', from: 'mock'}), {unavailable: true});
  assert.equal((await gh.state()).fullMock, null, '손님에게는 싣지 않는다');
  g.entry.drop();
  const o = world({plan: PLAN});
  const oh = await opened(o);
  assert.deepEqual(await oh.open({kind: 'fullMock', from: 'mock'}), {unavailable: true});
  assert.equal((await oh.state()).fullMock, null);
});

test('PC 창: 말하기 · 드라마 · 내 길은 폰에서만', async () => {
  const w = world({plan: PLAN, pc: true});const host = await opened(w);
  for (const route of [{kind: 'speaking'}, {kind: 'drama', gameId: 'drama'}, {kind: 'game', gameId: 'drama'}, {kind: 'road', part: 'road'}, {kind: 'plan', token: 'spk'}, {kind: 'plan', token: 'drm'}])
    assert.deepEqual(await host.open(route), {phoneOnly: true}, JSON.stringify(route));
  assert.equal((await host.state()).native, true);
  assert.deepEqual(await host.open({kind: 'writing'}), {ok: true}, '쓰기는 PC에서도 연다');
});

test('겹침: 이미 열린(또는 닫히는) WORLD 시트는 먼저 내려, 새 시트가 학교 틀 위에 선다', async () => {
  const w = world({plan: PLAN});
  panel.showModal();   // 학교보다 먼저 열린 시트
  const host = await opened(w);
  assert.deepEqual(topLayer.map(x => x.id), ['world-panel', 'school-layer']);
  await host.open({kind: 'writing'});
  assert.deepEqual(topLayer.map(x => x.id), ['school-layer', 'world-panel'], '시트가 맨 위');
  assert.ok(w.calls.some(([n]) => n === 'close'), '셸 close로 정리한다');
  panel.close();
  panel.classList.add('is-closing');
  w.calls.length = 0;
  await host.open({kind: 'review'});
  assert.ok(w.calls.some(([n]) => n === 'close'), '닫히는 중이어도 정리한다');
  assert.equal(topLayer.at(-1).id, 'world-panel');
});

test('주인이 바뀌면 틀의 요청을 받지 않는다', async () => {
  const w = world({plan: PLAN});const host = await opened(w);
  w.client.snapshot = {accountId: 'B'};
  assert.deepEqual(await host.open({kind: 'review'}), {error: true});
  assert.equal(host.setLevel('word').error, true);
  assert.equal(host.setLang('en').error, true);
  assert.deepEqual(host.recordTopik4({itemId: 'tii-1', choice: 0, at: 1}), {ok: false, error: true});
  assert.deepEqual(await host.saveReminder({hour: 18}), {error: true});
  assert.equal(storage.getItem(SCHOOL_PREFS_KEY + 'B'), null);
  assert.equal(w.calls.some(([n]) => n === 'openLife'), false);
});

test('바로가기 · 스위치: bypass면 soon/free가 거짓, 서울행 도중이면 soon만 참', () => {
  const w = world({arrival: {...left, stage: 'card'}});
  assert.equal(w.entry.soon(), true);
  assert.equal(w.entry.free(), false);
  installGlobals('?drama=1');
  const d = world();
  assert.equal(d.entry.soon(), false);
  assert.equal(d.entry.free(), false);
});

// 셸(app-shell.mjs)의 맨 위 대입문 하나를 원문 그대로 꺼낸다 — 다시 짜지 않고 실제 배선을 돌린다.
const SHELL = readFileSync(new URL('../experiences/synk-world-app/app-shell.mjs', import.meta.url), 'utf8');
function shellAssignment(name) {
  const node = parse(SHELL, {ecmaVersion: 'latest', sourceType: 'module'}).body.filter(n => n.type === 'ExpressionStatement' && n.expression.type === 'AssignmentExpression' && n.expression.left.name === name);
  assert.equal(node.length, 1, name);
  return SHELL.slice(node[0].start, node[0].end);
}

/* ── 교차 검수 2차 지적(GA1~GA12 · CA1~CA6 · CB1) ── */
const reminderState = (patch, at = Date.parse('2026-12-04T03:00:00Z')) => updateReminderSettings(readReminderState(null), patch, at);

test('GA1: 내 기록 지우기는 4급 답만 비우고 성적 발표일은 남긴다', async () => {
  const w = world();const host = await opened(w);
  host.recordTopik4({itemId: 'tii-1', choice: 0, at: 100});
  host.saveAnnounced('2026-12-10');
  storage.setItem(SCHOOL_SAID_KEY + 'A', '[{"x":1}]');
  w.entry.clearLocal('A');
  assert.equal(storage.getItem(SCHOOL_SAID_KEY + 'A'), null);
  // 날짜는 계정의 keep4Room에 있고, 기기 열쇠에는 답만(비워진 채) 남는다. 「내 기록 지우기」는 점검 기록만 지운다.
  assert.deepEqual(JSON.parse(storage.getItem(SCHOOL_TOPIK4_KEY + 'A')).answers, []);
  assert.equal(w.progress.keep4Room().announced, '2026-12-10');assert.deepEqual(w.progress.keep4Room().monthlyChecks, []);
  assert.deepEqual((await host.state()).topik4, {answers: [], announced: '2026-12-10'});
});

test('GA2: 동의한 계정의 시험일은 계정에서만 읽고, 목표만 누르면 옛 날짜를 계정에 다시 쓰지 않는다', async () => {
  const w = world({profile: {consent: true, revision: 1, values: {examType: 'topik1', reasons: ['exam'], primaryReason: 'exam'}}, values: {examType: 'topik1'}});
  const host = await opened(w);
  const prefs = () => JSON.parse(storage.getItem(SCHOOL_PREFS_KEY + 'A'));
  storage.setItem(SCHOOL_PREFS_KEY + 'A', JSON.stringify({goal: {goal: 'exam', examDate: '2027-01-10'}}));
  let s = await host.state();
  assert.equal(s.facts.examDate, null, '다른 기기에서 지운 날짜를 이 기기 사본으로 되살리지 않는다');
  assert.equal(s.goal.examDate, undefined);
  assert.deepEqual(host.saveGoal({goal: 'exam'}), {ok: true});
  for (const [, options] of w.calls.filter(([n]) => n === 'updateLearningProfile')) assert.equal(options.values.examDate, undefined, '목표만 고르면 계정 날짜를 건드리지 않는다');
  assert.deepEqual(prefs().goal, {goal: 'exam'}, '계정 날짜가 비었으면 이 기기 옛 날짜도 비운다');
  // 날짜만 바꾸면 날짜만 보낸다.
  assert.deepEqual(host.saveGoal({examDate: '2027-03-03'}), {ok: true});
  assert.equal(w.calls.filter(([n]) => n === 'updateLearningProfile').at(-1)[1].values.examDate, '2027-03-03');
  assert.deepEqual(prefs().goal, {goal: 'exam', examDate: '2027-03-03'}, '로컬 목표는 덮지 않고 합친다');
  w.setValues({examType: 'topik1', examDate: '2027-03-03'});
  assert.equal((await host.state()).facts.examDate, '2027-03-03');
  // 동의 전(또는 손님)은 이 기기 값을 읽는다.
  w.setProfile({consent: false});w.setValues({});
  storage.setItem(SCHOOL_PREFS_KEY + 'A', JSON.stringify({goal: {goal: 'exam', examDate: '2027-01-10'}}));
  assert.equal((await host.state()).facts.examDate, '2027-01-10');
  assert.deepEqual(host.saveGoal({examDate: null}), {ok: true});
  assert.deepEqual(prefs().goal, {goal: 'exam'}, '지우기(null)는 날짜 칸을 뺀다');
  assert.deepEqual(host.saveGoal({goal: 'nope'}), {ok: false, error: true});
});

test('GA3: 시험 목표지만 시험 종류를 아직 안 고른 계정도 날짜를 계정에 쓰고 지운다', async () => {
  const w = world({profile: {consent: true, revision: 1, values: {reasons: ['exam'], primaryReason: 'exam'}}});
  const host = await opened(w);
  const updates = () => w.calls.filter(([n]) => n === 'updateLearningProfile').map(([, o]) => o);
  assert.deepEqual(host.saveGoal({examDate: '2027-05-01'}), {ok: true});
  assert.equal(updates().at(-1).values.examDate, '2027-05-01');
  assert.equal(updates().at(-1).values.examType, undefined);
  assert.deepEqual(host.saveGoal({examDate: ''}), {ok: true});
  assert.equal(updates().at(-1).values.examDate, null);
  const n = updates().length;
  w.setProfile({consent: true, revision: 5, values: {reasons: ['travel'], primaryReason: 'travel'}});
  storage.setItem(SCHOOL_PREFS_KEY + 'A', JSON.stringify({goal: {goal: 'travel'}}));
  assert.deepEqual(host.saveGoal({examDate: '2027-05-01'}), {ok: false, error: true}, '계정에 못 쓰는 날짜를 「적어 뒀어요」로 보이지 않는다');
  assert.equal(updates().length, n, '시험 목표가 아닌 계정에는 날짜를 쓰지 않는다');
  assert.equal(JSON.parse(storage.getItem(SCHOOL_PREFS_KEY + 'A')).goal.examDate, undefined, '이 기기에도 헛되이 적지 않는다');
});

test('GA4 · CA1: 알림 값은 WORLD 알림 기기의 실제 상태다 — 권한이 없으면 0, 2단 구독이면 그 시각, 시각이 없으면 알아서', async () => {
  let metrics = null;
  const w = world({reminders: {metrics: () => metrics, schedule() {}}});
  const host = await opened(w);
  const hour = async () => (await host.state()).reminder.hour;
  metrics = {owner: 'A', state: reminderState({enabled: true, hour: 20}), support: {supported: true, permission: 'denied'}, push: null};
  assert.equal(await hour(), 0, '켜져 있어도 이 기기 권한이 막혔으면 울리지 않는다');
  metrics = {...metrics, support: {supported: true, permission: 'granted'}};
  assert.equal(await hour(), 20);
  metrics = {owner: 'A', state: reminderState({enabled: true, hour: null}), support: {supported: false, permission: 'unsupported'}, push: {device: {subscribed: true}}};
  assert.equal(await hour(), 'auto', '휴대폰 2단 구독 · 알아서');
  metrics = {...metrics, push: {device: {subscribed: false}}};
  assert.equal(await hour(), 0, '1단도 2단도 못 울리면 0');
  metrics = {owner: 'A', state: reminderState({enabled: false, hour: 18}), support: {supported: true, permission: 'granted'}, push: null};
  assert.equal(await hour(), 0);
  storage.setItem(SCHOOL_PREFS_KEY + 'A', JSON.stringify({reminder: {hour: 21}}));
  metrics = {owner: 'A', state: reminderState({enabled: true, hour: 18}), support: {supported: true, permission: 'granted'}, push: null};
  assert.equal(await hour(), 18, '학교 설정에 남은 옛 값(21)을 겹치지 않는다');
  for (const bad of [19, 21]) assert.deepEqual(await host.saveReminder({hour: bad}), {ok: false, error: true}, `${bad}시는 WORLD 정책 밖`);
});

test('GA5: 학교 알림 저장은 알림 기기 applyChoice의 실제 결과(권한 · 2단 끄기)를 그대로 돌려준다', async () => {
  const choices = [];let answer = {ok: true};
  const w = world({reminders: {applyChoice: async choice => { choices.push(choice); if (answer instanceof Error) throw answer; return answer; }, schedule() {}}});
  const host = await opened(w);
  assert.deepEqual(await host.saveReminder({hour: 'auto'}), {ok: true});
  assert.deepEqual(await host.saveReminder({hour: 18}), {ok: true});
  assert.deepEqual(await host.saveReminder({hour: 0}), {ok: true});
  assert.deepEqual(choices, [{enabled: true, hour: null}, {enabled: true, hour: 18}, {enabled: false}]);
  answer = {ok: false, error: true};
  assert.deepEqual(await host.saveReminder({hour: 20}), {ok: false, error: true}, '권한 거절은 실패');
  answer = Error('boom');
  assert.deepEqual(await host.saveReminder({hour: 20}), {ok: false, error: true});
  assert.equal(storage.getItem('synk.world.reminders.v1.A'), null, '알림 기기가 있으면 저장소를 따로 고치지 않는다');
});

test('GA5: 학교의 알림 물건은 WORLD 설정 시트(학습 알림 묶음)를 연다 — 없으면 학교 안 종이', async () => {
  const seen = [];let give = true;
  const w = world({openSettings: () => { seen.push('settings'); if (give && !panel.open) panel.showModal(); return give; }});
  const host = await opened(w);
  assert.deepEqual(await host.open({kind: 'reminder'}), {ok: true});
  assert.deepEqual(seen, ['settings']);
  assert.equal(topLayer.at(-1).id, 'world-panel', '설정 시트가 학교 위');
  panel.close();give = false;
  assert.deepEqual(await host.open({kind: 'reminder'}), {unavailable: true});
});

function reminderDevice({permission = 'default', ask = 'granted', mobile = false, push = null} = {}) {
  const asked = [];
  function N() {}
  N.permission = permission;N.requestPermission = async () => { asked.push(ask); N.permission = ask; return ask; };
  const target = {Notification: N, isSecureContext: true, navigator: {userAgent: mobile ? 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile' : 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)'},
    addEventListener() {}, removeEventListener() {}, focus() {}};
  const store = memoryStorage();
  const device = createWorldReminders({owner: 'A', storage: store, target, push, now: () => Date.parse('2026-12-04T03:00:00Z')});
  entries.push({drop: () => device.dispose()});
  return {device, asked, state: () => readReminderState(JSON.parse(store.getItem('synk.world.reminders.v1.A') || 'null'))};
}
function fakePush({device = false, active = false} = {}) {
  const calls = [];
  const p = {calls, value: {enabled: true, publicReady: true, support: {supported: true, permission: 'default'}, device: {subscribed: device}, account: {active}, plan: {}},
    snapshot() { return p.value; }, sync(x) { calls.push(['sync', x]); return Promise.resolve(); }, fresh: () => Promise.resolve(p.value), bindSettings: () => null,
    disable() { calls.push(['disable']); p.value = {...p.value, device: {subscribed: false}, account: {active: false}}; return Promise.resolve({ok: true}); }};
  return p;
}
test('GA5: applyChoice — 처음이면 권한을 청하고, 허락을 받아야만 켠다', async () => {
  const yes = reminderDevice({permission: 'default', ask: 'granted'});
  assert.deepEqual(await yes.device.applyChoice({enabled: true, hour: 18}), {ok: true});
  assert.deepEqual(yes.asked, ['granted']);
  assert.equal(yes.state().enabled, true);assert.equal(yes.state().hour, 18);assert.equal(yes.state().consent?.answer, 'yes');
  const no = reminderDevice({permission: 'default', ask: 'denied'});
  assert.deepEqual(await no.device.applyChoice({enabled: true, hour: null}), {ok: false, error: true});
  assert.equal(no.state().enabled, false, '거절하면 켜지 않는다');
  const blocked = reminderDevice({permission: 'denied'});
  assert.deepEqual(await blocked.device.applyChoice({enabled: true, hour: null}), {ok: false, error: true});
  assert.deepEqual(blocked.asked, [], '막힌 권한은 다시 묻지 않는다');
  const granted = reminderDevice({permission: 'granted'});
  assert.deepEqual(await granted.device.applyChoice({enabled: true, hour: 20}), {ok: true});
  assert.deepEqual(granted.asked, []);
  assert.deepEqual(await granted.device.applyChoice({enabled: true, hour: 21}), {ok: false, error: true}, '정책 밖 시각');
  const phone = reminderDevice({mobile: true});
  assert.deepEqual(await phone.device.applyChoice({enabled: true, hour: null}), {ok: false, error: true}, '1단을 못 띄우는 휴대폰은 2단 동의 없이 켤 수 없다');
  assert.equal(phone.state().enabled, false);
});

test('GA5: applyChoice — 2단이 켜진 계정은 서버 설정을 맞추고, 끄기는 이 기기 2단 구독까지 지운다', async () => {
  const push = fakePush({device: true, active: true});
  const phone = reminderDevice({mobile: true, push});
  assert.deepEqual(await phone.device.applyChoice({enabled: true, hour: 18}), {ok: true});
  await flush();
  assert.ok(push.calls.some(([n, x]) => n === 'sync' && x?.settings?.hour === 18), '서버에 시각을 보낸다');
  assert.deepEqual(await phone.device.applyChoice({enabled: false}), {ok: true});
  assert.ok(push.calls.some(([n]) => n === 'disable'), '서버 구독을 끈다');
  assert.equal(phone.state().enabled, false);
  const failing = fakePush({device: true, active: true});failing.disable = async () => null;
  const other = reminderDevice({mobile: true, push: failing});
  assert.deepEqual(await other.device.applyChoice({enabled: false}), {ok: false, error: true}, '2단 끄기가 안 되면 실패');
});

test('GA6: 학교가 열린 뒤에도 기다리던 알림 자리(openReminderLink)를 연다', async () => {
  for (const ok of [true, false]) {
    const links = [];
    const context = {queueMicrotask, Promise, URLSearchParams, location: {search: ''}, createWorldEntryGate: args => args, seoul: {syncDoor() {}}, entryDestinationHandled: false,
      client: {snapshot: {accountId: 'A'}, generation: 1}, dramaInvite: {language: null}, school: {free: () => true, enter: async () => ok}, front: null, openReminderLink: () => links.push('link'),
      initialRestoreReady: Promise.resolve(), sessionTask: null, sessionConfirmed: true, restoreSession: async () => {}, prepareWorldTutor() {}, showEntryRecovery() {}, home: {}};
    vm.createContext(context);
    vm.runInContext(shellAssignment('entryGate'), context);
    context.entryGate.state = () => ({phase: 'ready'});
    context.entryGate.onEnter({owner: 'A', generation: 1});
    await flush();
    assert.deepEqual(links, ['link'], `학교 enter → ${ok}`);
  }
});

test('GA7: 이번 주 읽기 · 듣기는 TOPIK II 4급 목표만 학교 4급 종이로, 다른 학생은 WORLD 계획 활동이나 이번 주 계획으로', async () => {
  const examPlan = {areas: [{area: 'reading', remaining: 1}, {area: 'listening', remaining: 1}, {area: 'mock', remaining: 1}], next: {area: 'reading'}};
  const raw = {examPlan, selected: {id: 'sel', route: 'lesson'}, today: {items: [{open: {id: 'r1', route: 'practice', skillId: 'ko1.reading.signs'}}]}};
  const g2 = buildSchoolWeek(raw, {examType: 'topik1', targetGrade: 2});
  assert.deepEqual(g2.map(w => [w.route, w.panel ?? null]), [[{kind: 'plan', token: 'r1'}, null], [{kind: 'week', from: 'week'}, null], [{kind: 'mock'}, 'mock']]);
  for (const [examType, targetGrade] of [['topik2', 3], ['topik2', 5], ['topik2', 6], [null, null]])
    assert.equal(buildSchoolWeek(raw, {examType, targetGrade}).some(w => w.route.kind === 'topik4'), false, `${examType} ${targetGrade}`);
  const modal = buildSchoolWeek({examPlan, alternatives: [{id: 'l9', route: 'game', modality: 'listening'}]}, {examType: 'topik1', targetGrade: 1});
  assert.deepEqual(modal[1].route, {kind: 'plan', token: 'l9'});
  const g4 = buildSchoolWeek(raw, {examType: 'topik2', targetGrade: 4});
  assert.deepEqual(g4.slice(0, 2).map(w => [w.route, w.panel]), [[{kind: 'topik4', section: 'reading'}, 'topik4'], [{kind: 'topik4', section: 'listening'}, 'topik4']]);
  // state가 계정의 시험 종류 · 목표 급을 넘긴다.
  const w = world({plan: raw, values: {examType: 'topik1', targetGrade: 2}});const host = await opened(w);
  assert.deepEqual((await host.state()).week[0].route, {kind: 'plan', token: 'r1'});
  w.calls.length = 0;
  assert.deepEqual(await host.open({kind: 'mock'}), {ok: true});
  assert.deepEqual(last(w), ['mock'], '이번 주 mock은 WORLD의 자기 급수 모의고사');
  delete w.education.mock;
  assert.deepEqual(await host.open({kind: 'mock'}), {unavailable: true}, '없으면 학교 안 모의고사 종이');
});

test('GA8: 엄마 쪽지는 서울행에서 실제로 뜰 때만 내 길로, 이미 답했으면 학교 안 쪽지 안내', async () => {
  for (const [momAnswer, scenes, want] of [['fix', left.scenes, false], ['ok', left.scenes, false], ['later', left.scenes, true], [null, left.scenes, true], [null, [], false]]) {
    const w = world({arrival: {...left, scenes, momAnswer}});const host = await opened(w);
    const r = await host.open({kind: 'road', part: 'mom'});
    const story = w.calls.find(([n]) => n === 'openStory');
    if (want) { assert.deepEqual(r, {ok: true}, String(momAnswer));assert.deepEqual(story, ['openStory', {part: 'mom'}]); }
    else { assert.deepEqual(r, {unavailable: true}, String(momAnswer));assert.equal(story, undefined); }
    w.entry.drop();
  }
});

test('GA9: 직접 표시한 말은 「직접 표시함」 — 서하의 「잘하고 있어요?」는 혼자 해낸 기록만 센다', () => {
  assert.deepEqual(STATUS_TEXT.claimed, {ko: '직접 표시함', en: 'Marked as known', mn: 'Мэддэг гэж тэмдэглэсэн'});
  const position = mapPositionToSchool({shaky: [{label: '-는지'}], said: ['감사합니다.', '안녕하세요.']});
  assert.equal(askSeoha('how', {position}).kind, 'say', '풀지 않은 말을 혼자 해낸 기록으로 말하지 않는다');
  assert.equal(askSeoha('how', {position: mapPositionToSchool({shaky: [{label: '-는지'}], clear: ['감사합니다.', '안녕하세요.']})}).kind, 'facts');
});

test('GA11 · CA5: 오늘 줄의 화면 언어 이름은 번역이 있을 때만', () => {
  const raw = {today: {items: [{title: '카페', open: {id: 't1', label: '카페 · 5분'}}, {title: '인사', open: {id: 't2', label: '인사 · 3분'}}]}};
  const en = buildSchoolWeek(raw, {lang: 'en', label: o => o.id === 't1' ? 'Cafe · 5 min' : '인사 · 3분'});
  assert.deepEqual(en.map(w => w.name), [{ko: '카페', en: 'Cafe'}, {ko: '인사'}]);
  assert.deepEqual(buildSchoolWeek(raw, {lang: 'ko', label: () => 'X'}).map(w => w.name), [{ko: '카페'}, {ko: '인사'}]);
  assert.deepEqual(buildSchoolWeek(raw, {lang: 'mn', label: () => { throw Error('x'); }})[0].name, {ko: '카페'});
});

test('GA12: 학교 틀(dialog)에 화면 언어의 이름이 붙고 언어를 바꾸면 따라 바뀐다', async () => {
  const w = world();await opened(w);
  const dialog = topLayer.find(x => x.id === 'school-layer');
  assert.equal(dialog.attrs['aria-label'], '새솔대학교');
  setLang('en', {save: false});assert.equal(dialog.attrs['aria-label'], 'Saesol University');
  setLang('mn', {save: false});assert.equal(dialog.attrs['aria-label'], 'Сэсол их сургууль');
});

test('GA10: token 없이 오면 오늘 추천, token이 사라졌으면 대신 열지 않는다', async () => {
  const w = world({plan: {selected: {id: 'now', route: 'lesson', lessonId: 'greetings-expressions'}}});const host = await opened(w);
  assert.deepEqual(await host.open({kind: 'plan', token: 'old'}), {unavailable: true, stale: true}, '사라진 줄은 stale — 학교가 옛 자리 물건을 열지 않는다(Fable 12-04 P1)');
  assert.equal(w.calls.some(([n]) => n === 'openLife'), false);
  assert.deepEqual(w.api.calls, [['returned']]);
});

test('CA2: 학기 첫날은 1화 끝 → 학생증 받은 때 → 마지막 고친 때 순, 꿈을 바꿔도 날수가 되돌아가지 않는다', () => {
  const now = Date.parse('2026-12-04T03:00:00Z'), tz = 540, dec1 = Date.parse('2026-12-01T01:00:00Z');
  assert.equal(buildSchoolDay({arrival: {stage: 'left', scenes: [], issuedAt: dec1, updatedAt: now}, now, tzOffset: tz}).term, 4, 'issuedAt이 updatedAt보다 앞선다');
  assert.equal(buildSchoolDay({arrival: {stage: 'left', scenes: [], updatedAt: dec1}, now, tzOffset: tz}).term, 4, '둘 다 없을 때만 updatedAt');
  assert.equal(buildSchoolDay({arrival: {stage: 'left', scenes: [], issuedAt: 9e15, updatedAt: dec1}, now, tzOffset: tz}).term, 4, '범위 밖 값은 건너뛴다');
  // 셸의 손님 사본 저장: issuedAt이 없던 옛 사본은 지금까지의 updatedAt을 첫날로 남긴다.
  const store = memoryStorage(), roads = [], shown = [];
  const inserted = [], bound = [];
  const content = {querySelector: sel => sel === '.panel-actions' ? {insertAdjacentHTML: (where, html) => inserted.push([where, html])} : sel === '[data-reminder-settings]' && inserted.length ? {scrollIntoView() {}} : null};
  const life = {reminders: {settingsMarkup: () => '<section data-reminder-settings></section>', bindSettings: root => bound.push(root)}};
  const context = {createSchoolEntry: args => args, client: {}, life, home: {showSettings: () => shown.push('settings')}, worldUrl: p => p, launchGame() {}, signIn() {}, profile() {}, selectLanguage() {}, close() {},
    seoul: {openRoad: opts => roads.push(opts)}, localStorage: store, GUEST_ARRIVAL_KEY: 'synk.world.arrival.v1:guest', JSON, Date, Number, Array, document: {querySelector: sel => sel === '#world-panel #panel-content' ? content : null}};
  vm.createContext(context);
  vm.runInContext(shellAssignment('school'), context);
  store.setItem('synk.world.arrival.v1:guest', JSON.stringify({version: 1, stage: 'left', dream: 'idol', scenes: [], updatedAt: dec1}));
  assert.equal(context.school.saveGuestArrival({dream: 'actor'}), true);
  const saved = JSON.parse(store.getItem('synk.world.arrival.v1:guest'));
  assert.equal(saved.issuedAt, dec1);assert.equal(saved.dream, 'actor');assert.ok(saved.updatedAt > dec1);
  context.school.saveGuestArrival({dream: 'idol'});
  assert.equal(JSON.parse(store.getItem('synk.world.arrival.v1:guest')).issuedAt, dec1, '한 번 정한 첫날은 그대로');
  assert.equal(buildSchoolDay({arrival: JSON.parse(store.getItem('synk.world.arrival.v1:guest')), now, tzOffset: tz}).term, 4);
  // 같은 자리: 엄마 쪽지 인자를 서울행에 넘기고, 알림은 WORLD 설정 시트를 연다.
  context.school.openStory({part: 'mom'});assert.deepEqual(roads, [{part: 'mom'}]);
  assert.equal(context.school.openSettings(), true);assert.deepEqual(shown, ['settings']);
  assert.deepEqual(inserted, [['beforebegin', '<section data-reminder-settings></section>']], '학습 알림 묶음(1단 · 2단)을 설정 시트에 붙인다');
  assert.deepEqual(bound, [content]);
  context.school.openSettings();
  assert.equal(inserted.length, 1, '이미 있으면 다시 붙이지 않는다');
  life.reminders = null;shown.length = 0;
  assert.equal(context.school.openSettings(), false, '알림 기기가 없으면 시트를 열지 않고 학교 안 종이로');
  assert.deepEqual(shown, []);
});

test('CA3: 날짜 범위 밖 4급 답은 버리고 학교 화면은 읽기 실패로 떨어지지 않는다', async () => {
  assert.equal(sanitizeTopik4Row({itemId: 'tii-1', choice: 0, at: 9e15}), null);
  assert.equal(sanitizeTopik4Row({itemId: 'tii-1', choice: 0, at: 8.64e15}).at, 8.64e15);
  assert.doesNotThrow(() => buildSchoolDay({arrival: {stage: 'left', scenes: [{id: 's1e01.wrap', at: 8.64e15}]}, now: Date.now(), tzOffset: 600}));
  const w = world();const host = await opened(w);
  storage.setItem(SCHOOL_TOPIK4_KEY + 'A', JSON.stringify({answers: [{itemId: 'tii-1', choice: 0, at: 9e15}, {itemId: 'tii-2', choice: 1, at: 5}]}));
  const s = await host.state();
  assert.equal(s.facts.readState, 'ready');
  assert.deepEqual(s.topik4.answers.map(a => a.itemId), ['tii-2']);
  assert.deepEqual(host.recordTopik4({itemId: 'tii-3', choice: 0, at: 1e16}), {ok: false, error: true});
});

test('CA4: reviewDone은 적지 않은 것을 적었다고 하지 않는다', async () => {
  const w = world();const host = await opened(w);
  assert.deepEqual(host.reviewDone('안녕하세요.'), {unavailable: true});
  w.client.snapshot = {accountId: 'B'};
  assert.deepEqual(host.reviewDone('안녕하세요.'), {ok: false, error: true});
});

test('CA6 · CB1: 로컬 서버의 /school/ 차단 규칙이 공개 빌드 제외 규칙과 같다', () => {
  const server = readFileSync(new URL('../experiences/synk-world-app/server.mjs', import.meta.url), 'utf8');
  const build = readFileSync(new URL('../tools/build-world-app-public.mjs', import.meta.url), 'utf8');
  const serverRe = new Function(`return ${/if\((\/\^\\\/school\\\/.*?\/i?)\.test\(pathname\)\)/.exec(server)[1]}`)();
  const buildRe = new Function(`return ${/!(\/\^school\\\/.*?\/)\.test\(relative\)/.exec(build)[1]}`)();
  for (const file of ['HOST.md', 'school.test.mjs', 'school.browser.test.mjs', 'qa/shot.png', 'data/notes.md', 'school-app.mjs', 'index.html', 'assets/v2/mom-note.webp', 'data/topik4.json']) {
    assert.equal(serverRe.test(`/school/${file}`), buildRe.test(`school/${file}`), file);
  }
  for (const file of ['HOST.md', 'school.test.mjs', 'qa/x.json']) assert.equal(serverRe.test(`/school/${file}`), true, `${file} 차단`);
  assert.equal(serverRe.test('/school/school-app.mjs'), false);
});

/* ── Fable 5.2 최종 검수(12-04) 9건 ── */
test('Fable P1①: 학교가 홈이 되는 주인에게는 동아리장 알림(SYNKFrontClub.needed)과 앞면 자격이 거짓이다', async () => {
  const {createFrontEntry, FRONT_AUTO} = await import('../experiences/synk-world-app/world-front-entry.mjs');
  let school = false;
  const front = createFrontEntry({client: () => ({snapshot: {accountId: 'A'}}), life: {progress: {arrival: () => left}}, home: {}, worldUrl: p => p, launchGame() {}, openLife() {}, signIn() {}, openStory() {}, profile() {}, storage,
    schoolOn: () => school});
  assert.equal(window.SYNKFrontClub.needed(), FRONT_AUTO, '학교가 아니면 지금처럼 묻는다');
  school = true;
  assert.equal(window.SYNKFrontClub.needed(), false, '학교가 홈이면 서울행 내 길에 「답하기」를 남기지 않는다');
  assert.equal(front.soon(), false);
  assert.equal(front.free(), false);
  const throwing = createFrontEntry({client: () => ({snapshot: {accountId: 'A'}}), life: {progress: {arrival: () => left}}, home: {}, worldUrl: p => p, launchGame() {}, openLife() {}, signIn() {}, openStory() {}, profile() {}, storage,
    schoolOn: () => { throw Error('x'); }});
  assert.equal(window.SYNKFrontClub.needed(), FRONT_AUTO, '판별이 던져도 앞면 길은 그대로');
  assert.equal(typeof throwing.free, 'function');
  const shell = readFileSync('experiences/synk-world-app/app-shell.mjs', 'utf8');
  const frontArgs = shell.slice(shell.indexOf('front=createFrontEntry({'), shell.indexOf('school=createSchoolEntry({'));
  assert.match(frontArgs, /schoolOn:\(\)=>!!school\?\.soon\(\)/, '셸이 앞면에 학교 판별을 넘긴다');
});

const SOON_PLAN = {selected: {id: 'sel', route: 'lesson', lessonId: 'greetings-expressions'}, alternatives: [{id: 'alt', route: 'game', gameId: 'order'}],
  today: {items: [{open: {id: 'prac', route: 'practice', skillId: 'ko2.reading.grammar'}}, {open: {id: 'rev', route: 'review', lessonId: 'L'}}, {open: {id: 'mock', route: 'mock'}},
    {open: {id: 'pos', route: 'position'}}, {open: {id: 'wri', route: 'writing'}}, {open: {id: 'spk', route: 'speaking'}}, {open: {id: 'drm', route: 'game', gameId: 'drama'}}]}, examPlan: {areas: []}};
const WORLD_OPENS = ['openLife', 'launchGame', 'practice', 'mock', 'position', 'openWriting', 'openSpeaking', 'openTown', 'educationPlan'];
test('실전 모의 결과의 다음 단추: 공개본에서 쓰기 연습이 준비 중이면 열 수 있는 영역에서 쓰기를 뺀다', () => {
  assert.deepEqual(world({learnSoon: () => () => {}}).entry.nextAreas(), ['listening', 'reading']);
  assert.deepEqual(world({learnSoon: () => null}).entry.nextAreas(), ['listening', 'reading', 'writing']);
  assert.deepEqual(world({learnSoon: () => { throw Error('x'); }}).entry.nextAreas(), ['listening', 'reading', 'writing']);
});

test('Fable P1②: 공개본 준비 중(learnSoon)이면 옛 레슨 · 게임은 안내를, 학교 본체 · 1화 · 내 길 · 설정은 그대로 연다', async () => {
  let shown = 0;
  const w = world({plan: SOON_PLAN, learnSoon: () => () => { shown++; }});const host = await opened(w);
  const soon = async (route, why) => {
    if (panel.open) panel.close();
    w.calls.length = 0;const before = shown;
    assert.deepEqual(await host.open(route), {ok: true}, why || JSON.stringify(route));
    assert.equal(shown, before + 1, `안내를 띄운다: ${JSON.stringify(route)}`);
    assert.equal(w.calls.some(([n]) => WORLD_OPENS.includes(n)), false, `옛 활동을 열지 않는다: ${JSON.stringify(route)}`);
  };
  await soon({kind: 'lesson', mode: 'learn'});
  await soon({kind: 'lesson', mode: 'packs'}, '생활 다섯 묶음도 배우기 판을 열지 않고 바로 안내');
  for (const kind of ['cafe', 'review', 'hangul', 'writing', 'speaking', 'town', 'diagnostic'])await soon({kind});
  for (const gameId of ['runner', 'rhythm', 'hangul', 'order', 'entry', 'blank', 'snap', 'racing', 'rally', 'subway', 'board'])await soon({kind: 'game', gameId});
  for (const token of ['sel', 'alt', 'rev', 'wri', 'spk'])await soon({kind: 'plan', token});
  // 4급 목표가 아닌 학생은 문형 연습 · 모의고사도 준비 중 안내(TOPIK I 학생이 4급 종이로 가지 않게).
  for (const route of [{kind: 'mock'}, {kind: 'plan', token: 'prac'}, {kind: 'plan', token: 'mock'}])await soon(route);
  // 오늘 추천이 내 위치인 날도(F4) 학교 안 내 위치 종이로 — 급수와 상관없이.
  for (const route of [{kind: 'position'}, {kind: 'plan', token: 'pos'}, {kind: 'week'}, {kind: 'week', room: 'board'}]) {
    if (panel.open) panel.close();
    w.calls.length = 0;const before = shown;
    assert.deepEqual(await host.open(route), {unavailable: true}, JSON.stringify(route));
    assert.equal(shown, before);assert.equal(w.calls.some(([n]) => WORLD_OPENS.includes(n)), false);
  }
  // 이번 주 종이의 읽기 · 듣기 줄(from:'week')은 같은 종이로 돌려보내지 않고 준비 중 안내(F2).
  await soon({kind: 'week', from: 'week'}, '이번 주 종이의 읽기 · 듣기 줄은 준비 중 안내');
  // 내 위치 · 이번 주 계획은 늘 학교 안 종이로, 4급 목표 학생의 문형 연습 · 모의고사도 학교 4급 종이로 넘긴다.
  w.setValues({examType: 'topik2', targetGrade: 4});
  for (const route of [{kind: 'position'}, {kind: 'week'}, {kind: 'mock'}, {kind: 'plan', token: 'prac'}, {kind: 'plan', token: 'mock'}]) {
    w.calls.length = 0;const before = shown;
    assert.deepEqual(await host.open(route), {unavailable: true}, JSON.stringify(route));
    assert.equal(shown, before);assert.equal(w.calls.some(([n]) => WORLD_OPENS.includes(n)), false);
  }
  w.setValues({});
  // 그대로 여는 것.
  const opens = async (route, want) => {
    if (panel.open) panel.close();
    w.calls.length = 0;const before = shown;
    const r = await host.open(route);
    assert.equal(shown, before, `안내 없이 연다: ${JSON.stringify(route)}`);
    if (want) assert.deepEqual(last(w), want, JSON.stringify(route));
    return r;
  };
  assert.deepEqual(await opens({kind: 'drama'}, ['launchGame', 'drama', {seoul: true}]), {ok: true});
  assert.deepEqual(await opens({kind: 'game', gameId: 'drama'}, ['launchGame', 'drama']), {ok: true});
  assert.deepEqual(await opens({kind: 'plan', token: 'drm'}, ['launchGame', 'drama']), {ok: true});
  assert.deepEqual(await opens({kind: 'settings'}, ['profile']), {ok: true});
  assert.deepEqual(await opens({kind: 'classroom'}, ['profile']), {ok: true});
  assert.deepEqual(await opens({kind: 'goal'}, ['goalWindow']), {ok: true});
  assert.deepEqual(await opens({kind: 'road', part: 'road'}, ['openStory']), {ok: true});
  assert.deepEqual(await opens({kind: 'reminder'}), {unavailable: true}, '알림은 지금처럼(설정 시트가 없으면 학교 안 종이)');
  assert.deepEqual(await opens({kind: 'game', gameId: 'nope'}), {unavailable: true});
  assert.deepEqual(await opens({kind: 'plan', token: 'gone'}), {unavailable: true, stale: true}, '사라진 줄은 안내도 띄우지 않는다');
});

test('Fable P1②: PC 창은 준비 중이어도 폰 전용 안내가 먼저, 안내가 꺼져 있으면(로컬) 예전 그대로', async () => {
  let shown = 0;
  const pc = world({plan: SOON_PLAN, pc: true, learnSoon: () => () => { shown++; }});const ph = await opened(pc);
  assert.deepEqual(await ph.open({kind: 'speaking'}), {phoneOnly: true});
  assert.deepEqual(await ph.open({kind: 'plan', token: 'spk'}), {phoneOnly: true});
  assert.deepEqual(await ph.open({kind: 'plan', token: 'drm'}), {phoneOnly: true});
  assert.deepEqual(await ph.open({kind: 'drama'}), {phoneOnly: true});
  assert.deepEqual(await ph.open({kind: 'road'}), {phoneOnly: true});
  assert.equal(shown, 0);
  pc.entry.drop();
  const off = world({plan: SOON_PLAN, learnSoon: () => null});const oh = await opened(off);
  off.calls.length = 0;
  assert.deepEqual(await oh.open({kind: 'lesson', mode: 'packs'}), {ok: true});
  assert.deepEqual(last(off), ['openLife', 'packs']);
  if (panel.open) panel.close();
  assert.deepEqual(await oh.open({kind: 'game', gameId: 'order'}), {ok: true});
  assert.deepEqual(last(off), ['launchGame', 'order']);
  const broken = world({plan: SOON_PLAN, learnSoon: () => { throw Error('x'); }});
  off.entry.drop();const bh = await opened(broken);
  if (panel.open) panel.close();
  assert.deepEqual(await bh.open({kind: 'cafe'}), {ok: true}, '판별이 던지면 막지 않는다');
  assert.deepEqual(last(broken), ['openLife', 'cafe']);
});

test('Fable P1② · 셸: LEARN_SOON과 data-learn-soon으로 학교에 안내를 넘기고, 로컬 서버는 SYNK_WORLD_LEARN_SOON=1일 때만 켠다', () => {
  const shell = readFileSync('experiences/synk-world-app/app-shell.mjs', 'utf8');
  assert.match(shell, /import \{LEARN_SOON,installLearnSoon\} from '\.\/world-learn-soon\.mjs';/);
  assert.match(shell, /const learnSoon=installLearnSoon\(/);
  assert.match(shell, /learnSoon:\(\)=>LEARN_SOON&&document\.documentElement\?\.dataset\?\.learnSoon!=='off'\?\(\)=>learnSoon\.open\(\):null/);
  const server = readFileSync('experiences/synk-world-app/server.mjs', 'utf8');
  assert.match(server, /process\.env\.SYNK_WORLD_LEARN_SOON==='1'\?'<html':'<html data-learn-soon="off"'/);
});

test('Fable P1③: 계획 선택에 topik4(TOPIK II 4급 목표인가)를 싣는다', async () => {
  const sel = {selected: {id: 'prac', route: 'practice', skillId: 'ko1.reading'}};
  const one = world({plan: sel, values: {examType: 'topik1', targetGrade: 2}});const h1 = await opened(one);
  assert.equal((await h1.state()).plan.selected.topik4, false);
  one.entry.drop();
  const four = world({plan: sel, values: {examType: 'topik2', targetGrade: '4'}});const h4 = await opened(four);
  assert.equal((await h4.state()).plan.selected.topik4, true);
  four.entry.drop();
  const none = world({plan: {selected: null}});const hn = await opened(none);
  assert.equal((await hn.state()).plan.selected, null, '선택이 없으면 덧붙이지 않는다');
});

test('Fable P1④: 사라진 계획 토큰은 stale을 돌려주고 학교를 다시 읽힌다', async () => {
  const w = world({plan: SOON_PLAN});const host = await opened(w);
  w.api.calls.length = 0;
  assert.deepEqual(await host.open({kind: 'plan', token: 'old', selected: {id: 'old', route: 'practice'}}), {unavailable: true, stale: true});
  assert.deepEqual(w.api.calls, [['returned']]);
  assert.equal(w.calls.some(([n]) => WORLD_OPENS.includes(n)), false);
  const host2 = readFileSync('experiences/school-front/HOST.md', 'utf8');
  assert.match(host2, /\{ unavailable:true, stale:true \}/, 'HOST.md에 약속을 적는다');
});

test('Fable P2①: 동의 계정에서 계정에 못 쓰는 목표 · 날짜는 「적어 뒀어요」로 보이지 않는다', async () => {
  const w = world({profile: {consent: true, revision: 2, values: {reasons: ['exam'], primaryReason: 'exam', examType: 'topik2', targetGrade: 4, examDate: '2027-04-12'}}});
  const host = await opened(w);
  const prefs = () => JSON.parse(storage.getItem(SCHOOL_PREFS_KEY + 'A') || '{}');
  const updates = () => w.calls.filter(([n]) => n === 'updateLearningProfile');
  w.calls.length = 0;
  assert.deepEqual(host.saveGoal({goal: 'people'}), {ok: true, opened: true}, '시험 정보가 있는 계정의 시험 밖 목표 → 학습 목표 창');
  assert.equal(last(w)[0], 'goalWindow');
  assert.equal(updates().length, 0);
  assert.equal(prefs().goal?.goal, undefined, '이 기기 목표도 몰래 바꾸지 않는다');
  if (panel.open) panel.close();
  // 열 창이 없으면 실패.
  const noWin = world({profile: {consent: true, revision: 2, values: {reasons: ['exam'], primaryReason: 'exam', examType: 'topik2', examDate: '2027-04-12'}}});
  w.entry.drop();const nh = await opened(noWin);
  delete noWin.education.open;
  assert.deepEqual(nh.saveGoal({goal: 'people'}), {ok: false, error: true});
  assert.equal(prefs().goal?.goal, undefined);
  // 시험 목표가 아닌 계정의 날짜.
  noWin.setProfile({consent: true, revision: 4, values: {reasons: ['travel'], primaryReason: 'travel'}});
  assert.deepEqual(nh.saveGoal({examDate: '2027-07-01'}), {ok: false, error: true});
  assert.equal(prefs().goal?.examDate, undefined);
  // 정상 경로: 계정에 쓴 뒤 이 기기에도 적는다.
  noWin.setProfile({consent: true, revision: 4, values: {reasons: ['exam'], primaryReason: 'exam'}});
  assert.deepEqual(nh.saveGoal({examDate: '2027-07-01'}), {ok: true});
  assert.equal(prefs().goal.examDate, '2027-07-01');
  // 동의 안 한 계정 · 손님은 이 기기에만 둔다(예전 그대로).
  noWin.setProfile({consent: false});
  assert.deepEqual(nh.saveGoal({goal: 'travel'}), {ok: true});
  assert.equal(prefs().goal.goal, 'travel');
});

test('Fable P2②: 이유 줄 — 코드가 있으면 세 언어 사전, 한국어 원문은 reason만, 화면 언어 원문은 그 칸 하나', () => {
  const coded = mapAtlasPlanToSchool({selected: {id: 'a', route: 'practice'}, reason: '어제 헷갈린 ‘-는지’예요.', today: {items: [{open: {id: 'a'}, why: {code: 'unit.shaky'}}]}}, {lang: 'en'});
  assert.equal(coded.reason, '지난번에 헷갈린 것을 다시 해 봐요.');
  assert.deepEqual(coded.reasonUi, {en: 'Another go at what tripped you up last time.', mn: 'Өмнө нь андуурснаа дахин хийж үзье.'});
  assert.ok(!/[가-힣]/.test(coded.reasonUi.en) && !/[가-힣]/.test(coded.reasonUi.mn));
  const ko = mapAtlasPlanToSchool({selected: {id: 'a', route: 'practice'}, reason: '짧은 연습이에요.'}, {lang: 'mn'});
  assert.equal(ko.reason, '짧은 연습이에요.');assert.equal(ko.reasonUi, undefined);
  const en = mapAtlasPlanToSchool({selected: {id: 'a', route: 'practice'}, reason: 'A short practice.'}, {lang: 'en'});
  assert.equal(en.reason, 'A short practice.');assert.deepEqual(en.reasonUi, {en: 'A short practice.'});
  const enKo = mapAtlasPlanToSchool({selected: {id: 'a', route: 'practice'}, reason: 'A short practice.'}, {lang: 'ko'});
  assert.equal(enKo.reasonUi, undefined);
  const noReason = mapAtlasPlanToSchool({selected: {id: 'a', route: 'practice'}, today: {items: [{open: {id: 'a'}, why: {code: 'nope'}}]}});
  assert.equal(noReason.reason, '');
  // 학교 화면은 같은 글을 두 번 그리지 않는다(school-app renderHero).
  const app = readFileSync('experiences/school-front/school-app.mjs', 'utf8');
  assert.match(app, /const sameUi=S\.lang!=='ko'&&!!sp\.reason&&reason\[S\.lang\]===sp\.reason;/);
});

test('Fable P2③: 서울행 1화 끝 내 길의 끝 단추는 학교로 갈 때 「학교로 가기」', () => {
  const seoulEntry = readFileSync('experiences/synk-world-app/seoul-entry.mjs', 'utf8');
  assert.match(seoulEntry, /frontOn=\(\)=>false,schoolOn=\(\)=>false,/);
  assert.match(seoulEntry, /school:\(\)=>\{try\{return !!schoolOn\(\);\}catch\{return false;\}\},/);
  const shell = readFileSync('experiences/synk-world-app/app-shell.mjs', 'utf8');
  const seoulArgs = shell.slice(shell.indexOf('seoul=createSeoulEntry({'), shell.indexOf('front=createFrontEntry({'));
  assert.match(seoulArgs, /schoolOn:\(\)=>!!school\?\.soon\(\)/);
  const app = readFileSync('experiences/seoul-arrival/app.mjs', 'utf8');
  assert.match(app, /L\(HOST\?\.school\?\.\(\)\?'학교로 가기':HOST\?\.front\?\.\(\)\?'오늘 마무리하기':'우리 동네로'\)/);
  const strings = readFileSync('experiences/seoul-arrival/strings.mjs', 'utf8');
  assert.match(strings, /'학교로 가기':'Go to school'/);
  assert.match(strings, /'학교로 가기':'Сургууль руу явах'/);
});

test('Fable P2④: 계정 쪽 꿈 바꾸기도 issuedAt 없는 옛 기록의 첫날 기준을 남긴다', async () => {
  const old = world({arrival: {...left, issuedAt: undefined, updatedAt: Date.parse('2026-11-28T10:00:00Z')}});const h = await opened(old);
  assert.deepEqual(h.setDream('actor'), {ok: true});
  assert.deepEqual(old.calls.find(([n]) => n === 'setArrival'), ['setArrival', {issuedAt: Date.parse('2026-11-28T10:00:00Z'), dream: 'actor'}]);
  old.entry.drop();
  const fresh = world({arrival: {...left, issuedAt: Date.parse('2026-11-20T10:00:00Z')}});const fh = await opened(fresh);
  fh.setDream('actor');
  assert.deepEqual(fresh.calls.find(([n]) => n === 'setArrival'), ['setArrival', {dream: 'actor'}], '첫날 기준이 있으면 건드리지 않는다');
  fresh.entry.drop();
  const bare = world({arrival: {stage: 'left', dream: 'idol'}});const bh = await opened(bare);
  bh.setDream('actor');
  assert.deepEqual(bare.calls.find(([n]) => n === 'setArrival'), ['setArrival', {dream: 'actor'}], '시각이 하나도 없으면 지어내지 않는다');
});

/* ── Fable 5.2 최종 검수 잔여(F1~F5) ── */
test('F1: 오늘의 하루 엄마 쪽지 표시는 1화를 마치고 아직 답하지 않았거나 「나중에」일 때만', () => {
  const now = Date.parse('2026-12-04T03:00:00Z'), tz = 540;
  for (const [arrival, want, why] of [
    [{...left}, true, '1화 끝 · 답 없음'],
    [{...left, momAnswer: 'later', momAt: now - DAY}, true, '「나중에」'],
    [{...left, momAnswer: 'fix', momAt: now - DAY}, false, '이미 답함(fix)'],
    [{...left, momAnswer: 'ok', momAt: now - DAY}, false, '이미 답함(ok)'],
    [{...left, scenes: []}, false, '1화 미완료(학생증까지 받았어도)'],
    [{stage: 'card', scenes: ['s1e01.wrap'], momAnswer: 'later'}, true, '문자열 장면 id'],
    [null, false, '서울행 기록 없음'],
  ]) assert.equal(buildSchoolDay({arrival, now, tzOffset: tz}).mom, want, why);
});

test('F1: seoul-entry openRoad({part:\'mom\'})는 틀의 start에 part를 넘기고, 인자가 없으면 넘기지 않는다', async () => {
  const src = readFileSync('experiences/synk-world-app/seoul-entry.mjs', 'utf8');
  const fn = parse(src, {ecmaVersion: 'latest', sourceType: 'module'}).body.find(n => n.type === 'ExportNamedDeclaration' && n.declaration?.id?.name === 'createSeoulEntry').declaration.body.body
    .find(n => n.type === 'FunctionDeclaration' && n.id.name === 'openRoad');
  const run = async (arrival, opts) => {
    const starts = [];
    const ctx = {session: null, finish: () => {}, FRAME_WAIT_MS: 1000, setTimeout, Promise, home: {}, t: k => k,
      owner: () => 'A', mine: () => arrival, raise() {}, flushPending() {}, dropFrame() {}, syncDoor() {},
      mountFrame() { ctx.session = {ready: Promise.resolve({start: a => { starts.push(a); queueMicrotask(() => ctx.finish()); }})}; }};
    vm.createContext(ctx);
    vm.runInContext(`${src.slice(fn.start, fn.end)};this.openRoad=openRoad;`, ctx);
    await (opts === undefined ? ctx.openRoad() : ctx.openRoad(opts));
    return starts;
  };
  assert.deepEqual(await run({...left, momAnswer: 'later'}, {part: 'mom'}).then(s => s.map(a => [a.at, a.part])), [['road', 'mom']]);
  assert.equal((await run(left))[0].part, undefined, '내 길 문(인자 없음)은 part를 넘기지 않는다');
  assert.equal(Object.hasOwn((await run(left, {}))[0], 'part'), false);
});

test('F1: 서울행 틀은 part:\'mom\'이면 「나중에」로 본 쪽지도 다시 연다(momNote force)', () => {
  const app = readFileSync('experiences/seoul-arrival/app.mjs', 'utf8');
  assert.match(app, /async function momNote\(\{force=false\}=\{\}\)\{\r?\n  if\(\(!force&&state\.momSeen\)\|\|/);
  assert.match(app, /start\(\{at='title',handoff=false,arrival=null,held:kept=null,replay=false,part=null\}=\{\}\)/);
  // 교차 검수 P3(12-04 r2): 다리 sceneId처럼 서울행 episodeDone도 문자열 장면 id를 1화 끝으로 센다.
  assert.match(app, /const episodeDone=\(\)=>state\.scenes\.some\(s=>\(typeof s==='string'\?s:s\?\.id\)===EP\+'\.wrap'\);/);
  assert.match(app, /if\(part==='mom'&&episodeDone\(\)\)setTimeout\(\(\)=>momNote\(\{force:true\}\),reduce\?50:250\);else momMaybe\(\);return;\}/);
});

test('F2: 이번 주 종이의 읽기 · 듣기 줄은 from:\'week\' — 공개본 준비 중이면 안내, 꺼져 있으면 WORLD 이번 주 계획', async () => {
  const examPlan = {areas: [{area: 'reading', remaining: 1}, {area: 'listening', remaining: 1}], next: {area: 'reading'}};
  const week = buildSchoolWeek({examPlan}, {examType: 'topik1', targetGrade: 2});
  assert.deepEqual(week.map(x => x.route), [{kind: 'week', from: 'week'}, {kind: 'week', from: 'week'}]);
  let shown = 0;
  const w = world({plan: {examPlan}, learnSoon: () => () => { shown++; }});const host = await opened(w);
  assert.deepEqual(await host.open({kind: 'week', from: 'week'}), {ok: true});
  assert.equal(shown, 1, '「준비 중 · 2027년 2월」 안내');
  assert.deepEqual(await host.open({kind: 'week', room: 'board'}), {unavailable: true}, '게시판 물건은 학교 안 이번 주 종이');
  assert.equal(shown, 1);
  w.entry.drop();
  const off = world({plan: {examPlan}, learnSoon: () => null});const oh = await opened(off);
  off.calls.length = 0;
  assert.deepEqual(await oh.open({kind: 'week', from: 'week'}), {ok: true}, '준비 중이 꺼져 있으면 WORLD 이번 주 계획');
  assert.deepEqual(last(off), ['educationPlan']);
});

test('F4: 공개본 준비 중에 오늘 추천이 내 위치여도 학교 안 내 위치 종이', async () => {
  let shown = 0;
  const w = world({plan: {selected: {id: 'pos', route: 'position'}}, learnSoon: () => () => { shown++; }});const host = await opened(w);
  w.calls.length = 0;
  assert.deepEqual(await host.open({kind: 'plan', token: 'pos'}), {unavailable: true});
  assert.deepEqual(await host.open({kind: 'plan'}), {unavailable: true}, 'token 없는 오늘 추천도');
  assert.equal(shown, 0);assert.equal(w.calls.some(([n]) => WORLD_OPENS.includes(n)), false);
});

test('F5: 학습 목표 창으로 넘긴 목표 저장은 opened — 거짓 「적어 뒀어요」를 막는다', async () => {
  const w = world({profile: {consent: true, revision: 2, values: {reasons: ['exam'], primaryReason: 'exam', examType: 'topik2', targetGrade: 4, examDate: '2027-04-12'}}});
  const host = await opened(w);
  assert.deepEqual(host.saveGoal({goal: 'travel'}), {ok: true, opened: true});
  if (panel.open) panel.close();
  assert.deepEqual(host.saveGoal({goal: 'exam'}), {ok: true}, '계정에 바로 쓰는 목표는 opened 없이 ok');
});

test('내 4급 표시: 바로가기는 30분 표시를 적고 주소에서 keep4를 지우며, 30분이 지나면 지운다', () => {
  const now = Date.parse('2026-12-14T03:00:00Z');
  assert.deepEqual(readKeep4Mark({search: '?keep4=1', now}), {pending: true, strip: true, mark: now, drop: false});
  assert.deepEqual(readKeep4Mark({search: '?lang=mn&keep4=1', storedAt: String(now - 1), now}), {pending: true, strip: true, mark: now, drop: false});
  assert.deepEqual(readKeep4Mark({search: '?keep4=0', now}), {pending: false, strip: true, mark: null, drop: false}, '다른 값도 주소에서는 지운다');
  assert.deepEqual(readKeep4Mark({search: '', storedAt: String(now - KEEP4_PENDING_MS + 1), now}), {pending: true, strip: false, mark: null, drop: false}, '로그인을 거쳐 돌아온 주소(쿼리 없음)');
  assert.deepEqual(readKeep4Mark({search: '', storedAt: String(now - KEEP4_PENDING_MS), now}), {pending: false, strip: false, mark: null, drop: true}, '30분이 지나면 지운다');
  for (const bad of ['', 'abc', '-5', String(now + 60000), '😀'.repeat(400)]) assert.equal(readKeep4Mark({search: '', storedAt: bad, now}).pending, false, bad.slice(0, 20));
  assert.deepEqual(readKeep4Mark({search: '', storedAt: null, now}), {pending: false, strip: false, mark: null, drop: false});
});

test('내 4급: 표시가 있으면 state.keep4.open을 싣고, 계정 학생이 받으면 표시를 지운다. 막힌 계정은 표시를 지운다', async () => {
  const marks = [];
  const make = ({account = 'A', blocked = false, status = 'synced'} = {}) => {
    let pending = true;
    const w = world({account, status});
    const entry = createSchoolEntry({client: () => ({snapshot: account ? {accountId: account} : null}), life: w.life, home: {state: {}}, worldUrl: p => p, launchGame() {}, openLife() {}, signIn() {}, profile() {}, openStory() {},
      storage, blocked: () => blocked, keep4Pending: () => pending, clearKeep4Pending: () => { pending = false; marks.push(account || 'guest'); }});
    return {entry, pending: () => pending};
  };
  const a = make();assert.equal(a.entry.free(), true);
  const k = (await a.entry.host.state()).keep4;
  assert.equal(k.open, true);assert.equal(k.readState, 'ready');assert.equal(a.pending(), false, '계정 학생은 받은 뒤 지운다');
  assert.equal((await a.entry.host.state()).keep4.open, undefined, '두 번 열지 않는다');
  const g = make({account: null});await g.entry.host.state();assert.equal(g.pending(), true, '손님은 로그인을 거쳐 돌아올 때를 위해 남긴다');
  const b = make({blocked: true});assert.equal(b.entry.free(), false);assert.equal(b.pending(), false, '막힌 계정은 표시를 지우고 보통 흐름');
  const l = make({status: 'loading'});const lk = (await l.entry.host.state()).keep4;
  assert.equal(lk.readState, 'loading');assert.equal(lk.room, null);assert.equal(lk.ask, null, '불러오는 중에는 칸과 물음을 싣지 않는다');
});

test('내 4급: 창으로 돌아와 계정 진도를 다시 읽는 동안 학교를 다시 그리지 않고 칸도 그대로이며, 다 읽은 뒤에 한 번 읽힌다', async () => {
  const w = world({keep4Room: {announced: '2025-12-01', announcedUpdatedAt: 1, cycleId: 'cy-a'}});const host = await opened(w);
  const before = (await host.state()).keep4;assert.equal(before.readState, 'ready');
  w.entry.refresh();await wait(160);const shown = w.api.calls.length;
  const progress = w.life.progress;w.life.progress = null;w.life.loading = true;
  w.entry.refresh();await wait(160);assert.equal(w.api.calls.length, shown, '빈 기록으로 학교를 다시 그리지 않는다');
  const during = (await host.state()).keep4;assert.equal(during.readState, 'ready');assert.equal(during.room.announced, '2025-12-01', '학교가 스스로 읽어도 직전 칸');
  assert.equal((await host.keep4Save('2025-11-01')).readState, 'loading');
  assert.equal((await host.keep4Weekly({planned: {round: 113, exam: '2027-07-04', announce: '2027-08-12'}, skip: true})).readState, 'loading', '빈 학습 설정으로 「계획이 없다」고 말하지 않는다');
  w.life.progress = progress;w.life.loading = false;progress.setKeep4Room({announced: '2025-12-03', announcedUpdatedAt: 2});
  w.entry.refresh();await wait(160);assert.deepEqual(w.api.calls.slice(shown), [['returned']]);assert.equal((await host.state()).keep4.room.announced, '2025-12-03');
  // 세우기가 실패로 끝나면 셸의 onError가 학교를 부르고, 학교는 읽지 못한 상태를 읽는다.
  w.life.progress = null;w.entry.refresh();await wait(160);assert.equal(w.api.calls.length, shown + 2);assert.equal((await host.state()).keep4.readState, 'unreadable');
});
test('내 4급: 자정을 넘겨 창으로 돌아오면 기록이 그대로여도 새 날짜로 한 번 다시 읽힌다', async () => {
  let at = Date.parse('2027-07-03T14:50:00Z');   // 한국 시각 7월 3일 23시 50분, 시험 전날
  const w = world({keep4Room: {announced: '2025-12-01', announcedUpdatedAt: 1, cycleId: 'cy-a', plannedRound: {cycleId: 'cy-a', round: 113, exam: '2027-07-04', announce: '2027-08-12', at: 1}}});
  const entry = createSchoolEntry({client: () => w.client, life: w.life, home: {state: {}}, worldUrl: p => p, launchGame() {}, openLife() {}, signIn() {}, profile() {}, openStory() {}, storage, blocked: () => false, now: () => at});
  entries.push(entry);const p = entry.enter(); await flush(1); window.SYNKSchoolHost.ready(w.api); assert.equal(await p, true);
  const host = window.SYNKSchoolHost;assert.equal((await host.state()).keep4.today, '2027-07-03');
  entry.refresh();await wait(160);const shown = w.api.calls.length;
  entry.refresh();await wait(160);assert.equal(w.api.calls.length, shown, '같은 날에는 다시 그리지 않는다');
  at += 20 * 60000;entry.refresh();await wait(160);
  assert.deepEqual(w.api.calls.slice(shown), [['returned']]);assert.equal((await host.state()).keep4.today, '2027-07-04');
  entry.refresh();await wait(160);assert.equal(w.api.calls.length, shown + 1);
});
test('내 4급: 두 기기의 기록이 갈렸을 때 「이어 갈 기록 고르기」는 앱의 저장 확인 창을 학교 위에 연다', async () => {
  let opens = 0;const w = world({status: 'conflict'});
  const entry = createSchoolEntry({client: () => w.client, life: w.life, home: {state: {}}, worldUrl: p => p, launchGame() {}, openLife() {}, signIn() {}, profile() {}, openStory() {}, storage, blocked: () => false, openRecovery: () => { opens++; panel.showModal(); }});
  entries.push(entry);const p = entry.enter(); await flush(1); window.SYNKSchoolHost.ready(w.api); assert.equal(await p, true);
  const host = window.SYNKSchoolHost;assert.equal((await host.state()).keep4.readState, 'conflict');
  assert.deepEqual(await host.keep4Recover(), {ok: true});assert.equal(opens, 1);assert.equal(topLayer.at(-1), panel, '학교 틀 위에 선다');
  panel.close();await wait(10);assert.deepEqual(w.api.calls.at(-1), ['returned'], '닫으면 학교가 기록을 다시 읽는다');
  const bare = world();const bh = await opened(bare);assert.equal((await bh.keep4Recover()).ok, false, '여는 곳이 없으면 못 열었다고 돌려준다');
  // 앱 셸: 그 창은 생활 세션의 저장 확인 창이고, 기록 세우기가 실패하면 학교에도 알린다.
  const shell = readFileSync('experiences/synk-world-app/app-shell.mjs', 'utf8');
  assert.match(shell, /createSchoolEntry\(\{openRecovery:\(\)=>\{life\.recoveryShown=false;showLifeRecovery\(\);\},/);
  assert.match(shell, /phase:'unreadable'\}\)\);school\?\.refresh\?\.\(\);\},/);
});

// 주간 계획(내 4급 장 만들 것 3): 실제 진도 기록과 학습 설정 모듈 위에서 값이 바뀌고 저장되는지 본다.
test('내 4급 주간 계획: 이유 셋, 6급 목표, 주간 시간 다섯 갈래, 같은 시험일과 다른 시험일, 건너뛰기', async () => {
  const {createLifeProgress} = await import('../experiences/synk-world-app/life-progress.mjs');
  const planned = {round: 113, exam: '2027-07-04', announce: '2027-08-12'};
  const at = Date.parse('2027-03-01T03:00:00Z');
  const make = async values => {
    const box = new Map(), store = {getItem: k => box.get(k) ?? null, setItem: (k, v) => void box.set(k, String(v)), removeItem: k => void box.delete(k)};
    const progress = createLifeProgress({storage: store, owner: 'A', scoped: true, mode: 'account', getSaveStatus: () => ({phase: 'synced'}), now: () => at});
    progress.setArrival(left);
    if (values) progress.updateLearningProfile({consent: true, expectedRevision: progress.learningProfile().profile?.revision ?? 0, values});
    const w = world(); w.life.progress = progress;
    return {host: await opened(w), values: () => progress.learningProfileValues()};
  };
  const exam = {reasons: ['exam'], examType: 'topik2', examMode: 'pbt', examDate: planned.exam, targetGrade: 4};
  for (const [before, after, ask] of [[undefined, 60, false], [30, 60, true], [60, 60, false], [120, 60, true], [180, 60, true]]) {
    const m = await make({reasons: ['life'], ...(before ? {reasons: ['life', 'exam'], weeklyMinutes: before} : {})});
    const seen = await m.host.keep4Weekly({planned});
    assert.equal(seen.preview.weeklyAsk, ask, `주 ${before}분`);
    assert.equal(m.values().examDate, undefined, '보기만 할 때는 쓰지 않는다');
    assert.equal((await m.host.keep4Weekly({planned, apply: true})).ok, true);
    assert.deepEqual([m.values().weeklyMinutes, m.values().examDate, m.values().examType, m.values().examMode, m.values().targetGrade, m.values().reasons.includes('exam')], [after, planned.exam, 'topik2', 'pbt', 4, true]);
  }
  const keep = await make({reasons: ['exam'], weeklyMinutes: 120});
  assert.equal((await keep.host.keep4Weekly({planned, apply: true, keepWeekly: true})).ok, true);assert.equal(keep.values().weeklyMinutes, 120, '지금 시간을 그대로 둔다');
  // 이유가 이미 셋이고 바꿀 이유가 으뜸 이유다.
  const full = await make({reasons: ['travel', 'life', 'work'], primaryReason: 'travel'});
  assert.equal((await full.host.keep4Weekly({planned})).preview.reasonsFull, true);
  assert.equal((await full.host.keep4Weekly({planned, apply: true})).ok, false, '하나를 바꾸기 전에는 세우지 않는다');
  assert.equal((await full.host.keep4Weekly({planned, apply: true, swapReason: 'travel'})).ok, true);
  assert.deepEqual([...full.values().reasons].sort(), ['exam', 'life', 'work']);
  const six = await make({...exam, targetGrade: 6, examDate: '2027-05-16', weeklyMinutes: 60});
  assert.deepEqual((await six.host.keep4Weekly({planned, skip: true})).skip, {kind: 'otherDate', examDate: '2027-05-16'});
  assert.equal((await six.host.keep4Weekly({planned, apply: true})).ok, true);assert.equal(six.values().targetGrade, 6, '6급 목표는 그대로');
  const same = await make({...exam, weeklyMinutes: 60});
  assert.equal((await same.host.keep4Weekly({planned})).preview.aligned, true);assert.equal((await same.host.keep4Weekly({planned, skip: true})).skip.kind, 'aligned');
  const none = await make({reasons: ['life']});assert.equal((await none.host.keep4Weekly({planned, skip: true})).skip.kind, 'none');
  const off = await make(null);assert.equal((await off.host.keep4Weekly({planned})).unavailable, true, '학습 설정을 저장하지 않은 학생');
});
test('내 4급: 학교가 이미 열려 있으면 내 길 줄이 자세히를 열고, 손님 표시가 남아도 다시 읽을 때마다 열지 않는다', async () => {
  let pending = false, opens = 0;
  const w = world({account: null, guestArr: left});
  const entry = createSchoolEntry({client: () => w.client, life: w.life, home: {state: {}}, worldUrl: p => p, launchGame() {}, openLife() {}, signIn() {}, profile() {}, openStory() {},
    storage, guestArrival: () => left, blocked: () => false, keep4Pending: () => pending, clearKeep4Pending: () => { pending = false; }});
  entries.push(entry);
  const first = entry.enter(); await flush(1); window.SYNKSchoolHost.ready({...w.api, openKeep4: () => { opens++; }}); assert.equal(await first, true);
  assert.equal(opens, 0);
  pending = true;assert.equal(await entry.enter(), true);assert.equal(opens, 1);
  await window.SYNKSchoolHost.state();assert.equal(opens, 1);
});

// 다시 검수(검수 묶음 origin-261214-LIFE-keep4-home-a의 B2 · D1 · D2): 표시를 언제 쓰고 언제 지우는가.
test('내 4급 표시: 다른 바로가기나 알림 자리 주소로 새로 들어오면 남은 표시를 지우고, 그 길이 이긴다', () => {
  const now = Date.parse('2026-12-14T03:00:00Z'), at = String(now - 60000);
  for (const search of ['?school=0', '?school=1', '?seoul=1', '?drama=1', '?me2=1', '?cafe=1', '?wardrobe=1', '?exam=topik2', '?tutor=marin', '?opening=off', '?reminder=review'])
    assert.deepEqual(readKeep4Mark({search, storedAt: at, now}), {pending: false, strip: false, mark: null, drop: true}, search);
  assert.deepEqual(readKeep4Mark({search: '?school=0', storedAt: null, now}), {pending: false, strip: false, mark: null, drop: false}, '지울 표시가 없으면 그대로');
  assert.deepEqual(readKeep4Mark({search: '?lang=mn', storedAt: at, now}), {pending: true, strip: false, mark: null, drop: false}, '언어 같은 다른 쿼리는 바로가기가 아니다');
  assert.deepEqual(readKeep4Mark({search: '?keep4=1&drama=1', storedAt: at, now}), {pending: true, strip: true, mark: now, drop: false}, '같은 주소의 keep4=1은 새 표시');
});

// 셸의 첫 줄들(내 4급 표시 · 드라마 · 제2의 나 바로가기 표시)을 원문 그대로 꺼내 가짜 탭 위에서 돌린다.
function shellMarks(search, stored = {}) {
  const body = parse(SHELL, {ecmaVersion: 'latest', sourceType: 'module'}).body;
  const pick = name => { const n = body.find(x => x.type === 'VariableDeclaration' && x.declarations.some(d => d.id.name === name)); assert.ok(n, name); return SHELL.slice(n.start, n.end); };
  const block = body.find(n => n.type === 'BlockStatement' && SHELL.slice(n.start, n.end).includes('readKeep4Mark('));
  assert.ok(block, '내 4급 첫 블록');
  const code = [pick('DRAMA_PENDING'), pick('keep4Mark'), pick('keep4Asked'), SHELL.slice(block.start, block.end), pick('dramaRequested'), pick('ME2_PENDING'), pick('me2Requested'),
    'return {dramaRequested, me2Requested, keep4: keep4Mark.pending()};'].join('\n');
  const session = memoryStorage();for (const [k, v] of Object.entries(stored)) session.setItem(k, v);
  const replaced = [], loc = {href: `https://synk.im/world/${search}`, search, hostname: 'synk.im'};
  const out = new Function('sessionStorage', 'location', 'history', 'readKeep4Mark', 'KEEP4_PENDING', 'dramaInvite', code)(
    session, loc, {state: null, replaceState: (_s, _t, url) => { replaced.push(url); loc.href = url; loc.search = new URL(url).search; }}, readKeep4Mark, 'synk.world.keep4.pending', {language: null});
  return {...out, session, replaced};
}
test('셸: ?keep4=1은 남은 드라마 · 제2의 나 표시를 지우고, 다른 바로가기는 남은 내 4급 표시를 지운다', () => {
  const now = String(Date.now() - 60000);
  const a = shellMarks('?keep4=1', {'synk.world.drama.pending': now, 'synk.world.me2.pending': now});
  assert.deepEqual([a.dramaRequested, a.me2Requested, a.keep4], [false, false, true], '내 4급 바로가기가 이긴다');
  assert.equal(a.session.getItem('synk.world.drama.pending'), null);assert.equal(a.session.getItem('synk.world.me2.pending'), null);
  assert.deepEqual(a.replaced, ['https://synk.im/world/'], '주소에서 keep4를 지운다');
  for (const search of ['?drama=1', '?wardrobe=1', '?exam=topik2', '?school=0', '?cafe=1']) {
    const b = shellMarks(search, {'synk.world.keep4.pending': now});
    assert.equal(b.keep4, false, search);assert.equal(b.session.getItem('synk.world.keep4.pending'), null, `${search}는 남은 내 4급 표시를 지운다`);
  }
  const back = shellMarks('', {'synk.world.keep4.pending': now});
  assert.equal(back.keep4, true, '쿼리 없이 돌아온 주소(로그인 복귀)는 표시를 지킨다');
  const old = shellMarks('', {'synk.world.keep4.pending': String(Date.now() - KEEP4_PENDING_MS - 1)});
  assert.equal(old.keep4, false);assert.equal(old.session.getItem('synk.world.keep4.pending'), null, '30분이 지난 표시는 첫 줄에서 지운다');
});

test('내 4급: 학교가 열린 채 계정 학생이 내 길 줄을 누르면 자세히를 한 번 열고 표시를 지운다. 그 전에 다시 읽기가 와도 표시를 쓰지 않는다', async () => {
  let pending = false, opens = 0, clears = 0;
  const w = world();
  const entry = createSchoolEntry({client: () => w.client, life: w.life, home: {state: {}}, worldUrl: p => p, launchGame() {}, openLife() {}, signIn() {}, profile() {}, openStory() {},
    storage, blocked: () => false, keep4Pending: () => pending, clearKeep4Pending: () => { pending = false; clears++; }});
  entries.push(entry);
  const first = entry.enter(); await flush(1); window.SYNKSchoolHost.ready({...w.api, openKeep4: () => { opens++; }}); assert.equal(await first, true);
  // 서울행에서 꿈을 바꾸고 줄을 누른 판: 셸의 다시 읽기(refresh → returned → state)가 enter()보다 먼저 온다.
  pending = true;
  const snap = await window.SYNKSchoolHost.state();
  assert.equal(snap.keep4.open, undefined, '부팅 뒤의 다시 읽기에는 싣지 않는다');assert.equal(pending, true, '다시 읽기는 표시를 쓰지 않는다');
  assert.equal(await entry.enter(), true);assert.equal(opens, 1);assert.equal(pending, false, '연 뒤 계정 학생의 표시를 지운다');assert.equal(clears, 1);
  // 자세히를 닫은 뒤 다른 일로 enter()가 다시 돌아도 다시 열지 않는다(서울행도 표시 때문에 건너뛰지 않는다).
  assert.equal(await entry.enter(), true);assert.equal(opens, 1);
});

// 검수 묶음 origin-261214-LIFE-keep4-home-b의 E1 · E2
test('내 4급: 서울행을 마치지 않은 계정 학생도 학교가 열려 있는 동안은 학교 학생이고(표시를 쓴 뒤에도), 내리면 서울행이 이어진다', async () => {
  let pending = true, blocked = false;
  const w = world({arrival: {stage: 'campus'}});
  const entry = createSchoolEntry({client: () => w.client, life: w.life, home: {state: {}}, worldUrl: p => p, launchGame() {}, openLife() {}, signIn() {}, profile() {}, openStory() {},
    storage, blocked: () => blocked, keep4Pending: () => pending, clearKeep4Pending: () => { pending = false; }});
  entries.push(entry);
  assert.equal(entry.free(), true);
  const first = entry.enter(); await flush(1);
  assert.equal((await window.SYNKSchoolHost.state()).keep4.open, true);assert.equal(pending, false, '연 뒤 표시는 지운다');
  window.SYNKSchoolHost.ready(w.api); assert.equal(await first, true);
  assert.equal(entry.free(), true, '학교 안에서 놀이를 열 때 튜터 고르기로 돌아가지 않는다');
  blocked = true;assert.equal(entry.free(), false, '막힌 계정은 열려 있어도 아니다');blocked = false;
  w.client.snapshot = {accountId: 'B'};assert.equal(entry.free(), false, '다른 주인의 학교가 아니다');w.client.snapshot = {accountId: 'A'};
  entry.drop();assert.equal(entry.free(), false, '내린 뒤에는 서울행이 이어진다');
});
test('내 4급: 다른 탭에서 주간 계획만 바뀌어도(추천 활동은 그대로) 학교가 한 번 다시 읽는다', async () => {
  const values = {examType: 'topik2', examDate: '2027-01-10', targetGrade: 4, weeklyMinutes: 60};
  const w = world({values}), host = await opened(w), again = () => w.api.calls.filter(c => c[0] === 'returned').length;
  await host.state();const at = again();
  w.entry.refresh();await wait(160);assert.equal(again(), at, '그대로면 다시 읽지 않는다');
  w.setValues({...values, examDate: '2027-04-11'});w.entry.refresh();await wait(160);assert.equal(again(), at + 1);
});
test('내 4급: 손님은 표시가 남아도 같은 표시로 두 번 열지 않고, 줄을 다시 누르면(새 시각) 다시 연다', async () => {
  let stamp = null, opens = 0;
  const w = world({account: null, guestArr: left});
  const entry = createSchoolEntry({client: () => w.client, life: w.life, home: {state: {}}, worldUrl: p => p, launchGame() {}, openLife() {}, signIn() {}, profile() {}, openStory() {},
    storage, guestArrival: () => left, blocked: () => false, keep4Pending: () => stamp != null, clearKeep4Pending: () => { stamp = null; }, keep4Stamp: () => stamp});
  entries.push(entry);
  stamp = '1000';
  const first = entry.enter(); await flush(1);
  assert.equal((await window.SYNKSchoolHost.state()).keep4.open, true, '부팅 스냅숏에 싣는다');
  window.SYNKSchoolHost.ready({...w.api, openKeep4: () => { opens++; }}); assert.equal(await first, true);
  assert.equal(stamp, '1000', '손님은 로그인 복귀를 위해 표시를 남긴다');
  assert.equal(await entry.enter(), true);assert.equal(opens, 0, '부팅 때 쓴 표시로 다시 열지 않는다');
  stamp = '2000';assert.equal(await entry.enter(), true);assert.equal(opens, 1, '줄을 다시 누르면 연다');
  assert.equal(await entry.enter(), true);assert.equal(opens, 1);
});
