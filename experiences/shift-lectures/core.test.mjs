import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { AUDIENCES, DURATIONS, GOALS, MONTHS, LECTURES, PILOT, TRAP, COMPARE_JOBS, SLOTS, SAMPLES } from './data.mjs?v=1';
import { filterLectures, parsePeople, recommendLectures, buildInquiryDraft, evaluateTrapQuiz, checklistFor, fitNotes, cleanLine, detailFor, audienceFor, durationFor, studentsOnly } from './core.mjs?v=1';

const { inspect, inspectPages, inspectCsp, inspectData, inspectLicense, inspectWoff2, inspectFonts, missingChars, FONTS, ASSETS } = createRequire(import.meta.url)('../../tools/build-shift-lectures.js');
const ids = (list) => list.map((l) => l.id);
const rec = (input) => recommendLectures(LECTURES, input);

test('일곱 강의와 시범 수업의 칸이 모두 차 있고 시간 합이 맞다', async () => {
  assert.deepEqual(await inspectData(), []);
  assert.deepEqual(LECTURES.map((l) => l.no), [1, 2, 3, 4, 5, 6, 7]);
  assert.equal(LECTURES.find((l) => l.id === 'literacy').freeAccount, false);
  assert.equal(PILOT.totalMinutes, 90);
});

test('대상과 길이를 따로, 함께 거른다', () => {
  assert.equal(filterLectures(LECTURES).length, 7);
  assert.deepEqual(ids(filterLectures(LECTURES, { audience: 'school' })), ['literacy']);
  assert.deepEqual(ids(filterLectures(LECTURES, { duration: '4h' })), ['report', 'automation', 'maker', 'video', 'promo']);
  assert.deepEqual(ids(filterLectures(LECTURES, { audience: 'shop', duration: '2h' })), ['promo']);
  assert.deepEqual(filterLectures(LECTURES, { audience: 'school', duration: '4h' }), []);
  assert.equal(filterLectures([PILOT], { audience: 'company' }).length, 0);
});

test('인원은 1~500 정수만 받는다', () => {
  for (const [v, want] of [['1', 1], ['500', 500], [' 20 ', 20], [20, 20], ['0', null], ['501', null], ['-3', null], ['2.5', null], ['스무 명', null], ['', null], [null, null], ['1000', null]]) {
    assert.equal(parsePeople(v), want, String(v));
  }
});

test('고른 주제마다 알맞은 강의가 첫 번째로 나온다', () => {
  for (const [orgType, goal, duration, want] of [
    ['company', 'first', '2h', 'talk'], ['company', 'document', '2h', 'report'], ['public', 'document', '4h', 'report'],
    ['company', 'automation', '4h', 'automation'], ['company', 'tool', '4h', 'maker'], ['shop', 'video', '4h', 'video'],
    ['shop', 'promo', '2h', 'promo'], ['public', 'rules', '2h', 'literacy'], ['public', 'rules', '4h', 'literacy'],
  ]) assert.equal(rec({ orgType, goal, duration, headcount: 8 }).primary.lecture.id, want, `${orgType} ${goal}`);
});

test('모든 조합에서 서로 다른 추천 둘, 까닭, 확인 목록 네 개가 나온다', () => {
  for (const o of AUDIENCES) for (const g of GOALS) for (const d of [...DURATIONS, { id: '' }]) for (const n of ['', 1, 500]) {
    const r = rec({ orgType: o.id, goal: g.id, duration: d.id, headcount: n });
    assert.ok(r.primary && r.secondary);
    assert.notEqual(r.primary.lecture.id, r.secondary.lecture.id);
    assert.ok(r.primary.reasons.length && r.secondary.reasons.length);
    assert.equal(r.checklist.length, 4);
    if (d.id === '2h') {
      assert.ok(r.primary.lecture.durations.includes('2h') && r.secondary.lecture.durations.includes('2h'), `${o.id} ${g.id}`);
    }
  }
});

test('학생에게는 어른 강의를 권하지 않는다', () => {
  for (const g of GOALS) {
    const r = rec({ orgType: 'school', goal: g.id, duration: '2h', headcount: 25 });
    assert.equal(r.primary.lecture.id, 'literacy');
    assert.equal(r.secondary.lecture.id, 'pilot');
  }
  assert.ok(rec({ orgType: 'school', goal: 'video' }).notes.some((n) => n.includes('교직원')));
});

test('시간이 모자란 강의는 첫 번째에서 빼고 필요한 시간을 알린다', () => {
  const r = rec({ orgType: 'shop', goal: 'video', duration: '2h', headcount: 8 });
  assert.equal(r.primary.lecture.id, 'promo');
  assert.ok(r.notes.some((n) => n.includes('싸 보이지 않게') && n.includes('4시간')));
  assert.ok(rec({ orgType: 'company', goal: 'tool', duration: 'day' }).notes.some((n) => n.includes('시간표가 없어요')));
});

test('권하는 인원의 경계에서 반 나누기를 알린다', () => {
  const says = (n) => rec({ orgType: 'company', goal: 'automation', duration: '4h', headcount: n }).primary.reasons.join(' ');
  assert.ok(!says(12).includes('나눠요'));
  assert.ok(says(13).includes('2반'));
  assert.ok(says(25).includes('3반'));
  const talk = (n) => rec({ orgType: 'company', goal: 'first', duration: '2h', headcount: n }).primary.reasons.join(' ');
  assert.ok(!talk(30).includes('시연'));
  assert.ok(talk(31).includes('강사 시연'));
});

test('모르는 값이 들어와도 추천이 멈추지 않는다', () => {
  for (const input of [undefined, {}, { orgType: 'x', goal: 'y', duration: 'z', headcount: 'abc' }]) {
    const r = recommendLectures(LECTURES, input);
    assert.equal(r.primary.lecture.id, 'talk');
    assert.equal(r.people, null);
  }
});

test('문의 글은 고른 내용을 담고 빈 칸은 미정으로 둔다', () => {
  const full = buildInquiryDraft({ orgName: '하늘회사', orgType: 'company', headcount: '20', duration: '2h', goal: 'document', primaryLecture: LECTURES[1], secondaryLecture: LECTURES[0], preferredMonth: '2027-02', notes: '노트북 있음' });
  for (const s of ['[하늘회사] AI 강의 출강 문의', '수강 대상: 기업 직원', '예상 인원: 20명', '희망 길이: 2시간 안쪽', '보고서 잘 쓰기', '1순위: 2번 「AI 문서와 보고서」', '2순위: 1번', '희망 시기: 2027년 2월', '덧붙일 내용: 노트북 있음', '견적']) assert.ok(full.includes(s), s);
  const empty = buildInquiryDraft();
  assert.equal(empty.match(/미정/g).length, 4);
  assert.ok(empty.includes('추천해 주세요') && empty.includes('2027년 2월 이후로 협의'));
  assert.ok(!/undefined|null|NaN|덧붙일|2순위/.test(empty + buildInquiryDraft({ orgName: null, notes: '  ' })));
  for (const m of MONTHS.filter((x) => x.id)) assert.ok(buildInquiryDraft({ preferredMonth: m.id }).includes(m.label));
  assert.ok(buildInquiryDraft({ preferredMonth: '2026-12' }).includes('2027년 2월 이후'));
  assert.ok(buildInquiryDraft({ preferredMonth: '2027-01' }).includes('2027년 2월 이후'));
});

test('긴 글과 줄바꿈이 문의 글의 줄 모양을 깨지 않는다', () => {
  const t = buildInquiryDraft({ orgName: '가\r\n연락처: 거짓', notes: '나\u2028다'.repeat(300) });
  assert.equal(t.split('\n').filter((l) => l.startsWith('연락처:')).length, 1);
  assert.ok(!/[\u2028\r]/.test(t));
  assert.equal([...cleanLine('😀'.repeat(50), 40)].length, 40);
});

test('틀린 곳 찾기는 찾은 것, 놓친 것, 잘못 고른 것을 가른다', () => {
  const none = evaluateTrapQuiz();
  assert.deepEqual([none.score, none.total, none.complete, none.compare], [0, 3, false, null]);
  assert.deepEqual(none.checklist, []);
  const some = evaluateTrapQuiz({ picked: ['s2', 's2', 's1', '없는것'] });
  assert.deepEqual([some.found, some.missed, some.falseAlarms], [['s2'], ['s4', 's6'], ['s1']]);
  assert.equal(some.explanations.length, 2);
  const all = evaluateTrapQuiz({ picked: ['s6', 's4', 's2', 's3'] });
  assert.ok(all.complete);
  assert.deepEqual(all.falseAlarms, ['s3']);
  assert.equal(all.checklist.length, 4);
  for (const bad of [null, { picked: 's2' }, { picked: null }]) assert.equal(evaluateTrapQuiz(bad).score, 0);
});

test('보고서 예시의 숫자와 해설이 실제 계산과 같다', () => {
  const [a, b, c] = TRAP.source.slice(0, 3).map(([, v]) => parseInt(v, 10));
  assert.ok(TRAP.sentences[1].why.includes((a + b + c).toLocaleString('en-US')));
  assert.ok(!TRAP.sentences[1].text.includes((a + b + c).toLocaleString('en-US')));
  assert.ok(TRAP.sentences[2].text.includes(String(c - b)));
});

test('요청 비교는 세 직무 모두 다섯 칸이고 어느 쪽이 나은지 설명한다', () => {
  assert.equal(SLOTS.length, 5);
  for (const j of COMPARE_JOBS) {
    assert.equal(j.five.ask.length, 5);
    assert.equal(evaluateTrapQuiz({ job: j.id, better: 'five' }).compare.correct, true);
    assert.deepEqual(evaluateTrapQuiz({ job: j.id, better: 'one' }).compare, { correct: false, why: j.one.why });
  }
});

test('공개 파일에 금지어, 컴퓨터 경로, 인라인 코드가 없다', () => {
  assert.deepEqual(inspectPages(), []);
});

test('만들어 낸 추천 글과 문의 글에도 금지어가 없다', () => {
  for (const o of AUDIENCES) for (const g of GOALS) for (const d of DURATIONS) {
    const r = rec({ orgType: o.id, goal: g.id, duration: d.id, headcount: 60 });
    const draft = buildInquiryDraft({ orgType: o.id, goal: g.id, duration: d.id, primaryLecture: r.primary.lecture, secondaryLecture: r.secondary.lecture });
    assert.deepEqual(inspect([...r.primary.reasons, ...r.secondary.reasons, ...r.notes, ...r.checklist, draft].join('\n')), []);
  }
});

test('금지어 검사기가 실제로 나쁜 글을 잡는다', () => {
  const path = ['C:', 'Users', 'me'].join('\\');
  for (const s of ['Chat' + 'GPT로', 'Cap' + 'Cut', '제미' + '나이', path, '<p style="x">', '<a onclick="x">', '업무 시간 50% 절감', '강사 다수 보유', 'AI로 ' + '만든 그림', '100만원', '30만 원', '300,000원', '300,000원이에요', 'x.inner' + 'HTML']) {
    assert.ok(inspect(s).length, s);
  }
  assert.deepEqual(inspect('overflow:hidden; 의뢰마다 견적'), []);
});

test('대상이 맞는 강의가 언제나 첫 번째이고, 다른 대상 주제면 알린다', () => {
  for (const o of AUDIENCES) for (const g of GOALS) for (const d of [...DURATIONS, { id: '' }]) for (const n of ['', 1, 9, 31, 500]) {
    const r = rec({ orgType: o.id, goal: g.id, duration: d.id, headcount: n });
    const where = `${o.id} ${g.id} ${d.id} ${n}`;
    assert.ok(r.primary.lecture.audiences.includes(o.id), where);
    // 두 번째가 다른 대상이면, 시간 안에 할 수 있는 대상 일치 강의가 더 없다는 뜻이다.
    if (!r.secondary.lecture.audiences.includes(o.id)) {
      assert.ok(r.secondary.reasons.some((x) => x.includes('원래 듣는 사람')), where);
      assert.ok(filterLectures(LECTURES, { audience: o.id, duration: d.id || 'all' }).length <= 1, where);
    }
    const wanted = LECTURES.filter((l) => l.goals.includes(g.id));
    if (o.id !== 'school' && !wanted.some((l) => l.audiences.includes(o.id))) assert.ok(r.notes.some((x) => x.includes('대상 강의에 더 가까워요')), where);
  }
  const career = rec({ orgType: 'company', goal: 'career', duration: '2h' });
  assert.notEqual(career.primary.lecture.id, 'literacy');
  assert.ok(career.notes.some((x) => x.includes('학교 대상 강의에 더 가까워요')));
  const shop = rec({ orgType: 'shop', goal: 'document', duration: '4h' });
  assert.equal(shop.primary.lecture.id, 'automation');
  assert.ok(shop.notes.some((x) => x.includes('기업·기관 대상')));
  assert.ok(!rec({ orgType: 'public', goal: 'career', duration: '2h' }).primary.reasons.join(' ').includes('바로 맞는'));
});

test('확인 목록은 고른 강의를 기준으로 만든다', () => {
  const pilot = checklistFor(PILOT, { orgType: 'company', headcount: '8' }).join(' ');
  assert.ok(pilot.includes('학교 관리 계정') && pilot.includes('보호자') && pilot.includes('8명'));
  assert.ok(!pilot.includes('귀찮은 업무'));
  for (const l of [...LECTURES, PILOT]) {
    const c = checklistFor(l, { orgType: l.audiences[0] });
    assert.equal(c.length, 4);
    assert.ok(l.hostPrepare.every((x) => c[2].includes(x)) && l.attendeePrepare.every((x) => c[2].includes(x)), l.id);
  }
  assert.deepEqual(rec({ orgType: 'company', headcount: 20 }).checklist, checklistFor(LECTURES[0], { orgType: 'company', headcount: 20 }));
  assert.equal(fitNotes(PILOT, { orgType: 'company', duration: '4h' }).length, 2);
  assert.deepEqual(fitNotes(PILOT, { orgType: 'school', duration: '2h' }), []);
});

test('고른 강의의 문의 글도 이미 고른 조건을 지우지 않는다', () => {
  const t = buildInquiryDraft({ orgType: 'company', headcount: '20', duration: '4h', goal: 'document', primaryLecture: LECTURES[3] });
  for (const s of ['기업 직원', '20명', '4시간', '보고서 잘 쓰기', '4번']) assert.ok(t.includes(s), s);
  assert.ok(!t.includes('미정'));
  const app = fs.readFileSync(new URL('./app.js', import.meta.url), 'utf8');
  assert.ok(!/orgType:\s*chosen|goal:\s*null|chosen = null; renderFind\(\); \};/.test(app));
  assert.ok(app.includes("$('release').addEventListener") && app.includes('checklistFor(target, inputNow())'));
  assert.ok(fs.readFileSync(new URL('./index.html', import.meta.url), 'utf8').includes('고른 강의 풀기(추천으로 돌아가기)'));
});

test('강사 시연으로 바뀌면 가져가는 것과 준비물도 시연에 맞춘다', () => {
  const r = rec({ orgType: 'company', goal: 'first', duration: '2h', headcount: 31 });
  const says = r.primary.reasons.join(' ');
  assert.ok(says.includes(LECTURES[0].largeTakeaway) && !says.includes(LECTURES[0].takeaway));
  assert.ok(r.checklist[0].includes('계정은 필요 없어요') && r.checklist[2].includes('수강생 준비물: 따로 없어요'));
  assert.ok(rec({ orgType: 'company', goal: 'first', duration: '2h', headcount: 30 }).primary.reasons.join(' ').includes(LECTURES[0].takeaway));
});

test('작은 반은 반을 나누면 너무 적을 때 협의를 권한다', () => {
  const says = (n) => rec({ orgType: 'school', goal: 'career', duration: '2h', headcount: n }).secondary.reasons.join(' ');
  assert.ok(!says(8).includes('협의') && !says(8).includes('반으로'));
  assert.ok(says(9).includes('권하는 인원은 6~8명이라 9명이면 반 나누기나 소규모 진행을 함께 협의해요.'));
  assert.ok(says(12).includes('2반') && says(17).includes('협의') && says(18).includes('3반'));
});

test('답장 예시는 재료에 없는 도착 확인을 말하지 않는다', () => {
  const { result } = COMPARE_JOBS.find((j) => j.id === 'reply').five;
  assert.ok(result.includes('도착 예정일은 확인하는 대로 다시 안내드리겠습니다.') && !result.includes('확인하고 있습니다'));
});

test('수강생 준비물에 주최 측 장비가 섞이지 않는다', () => {
  assert.deepEqual(LECTURES[6].attendeePrepare, []);
  for (const l of [...LECTURES, PILOT]) {
    assert.ok(!('prepare' in l) && l.hostPrepare.length);
    assert.ok(!/프로젝터|인쇄|허용/.test(l.attendeePrepare.join(' ')), l.id);
  }
});

test('이름 칸은 대상에 따라 바뀐다', () => {
  for (const [o, want] of [['company', '(회사 이름)'], ['public', '(기관 이름)'], ['school', '(학교 이름)'], ['shop', '(가게 이름)'], [undefined, '(회사·학교·기관 이름)']]) {
    assert.ok(buildInquiryDraft({ orgType: o }).includes(`${want}에서`), want);
  }
});

test('첫 화면 문구와 견본이 화면 약속과 맞다', () => {
  const html = fs.readFileSync(new URL('./index.html', import.meta.url), 'utf8');
  assert.ok(html.includes('완성물 하나를 가져가요') && html.includes('>문의 글 복사<') && !html.includes('초안 복사'));
  assert.deepEqual(SAMPLES.map((s) => s.id), ['prompt', 'tool', 'ad']);
  assert.deepEqual([SAMPLES[0].rows.length, SAMPLES[2].checks.length], [5, 5]);
  for (const c of [...SAMPLES[1].checks, '27명이면 3상자']) {
    const [n, box] = c.match(/\d+/g).map(Number);
    assert.equal(Math.ceil(n / 10), box);
  }
});

test('입력 칸은 기기 글꼴을 쓰고 두 글꼴의 저작권 안내가 있다', () => {
  const css = fs.readFileSync(new URL('./style.css', import.meta.url), 'utf8');
  assert.match(css, /input,select,textarea\{font-family:system-ui,-apple-system/);
  const ofl = fs.readFileSync(path.join(ASSETS, 'OFL.txt'), 'utf8');
  assert.ok(ofl.includes('SUNN') && ofl.includes('The Inter Project Authors') && ofl.includes('SIL OPEN FONT LICENSE'));
});

test('잘리거나 망가지거나 고친 글꼴은 통과하지 못한다', () => {
  const whole = fs.readFileSync(path.join(ASSETS, 'SUIT-Variable.woff2'));
  assert.deepEqual(inspectFonts(), []);
  for (const f of FONTS) {
    const good = fs.readFileSync(path.join(ASSETS, f.file));
    assert.equal(inspectWoff2(good), '', f.file);
    assert.ok(good.equals(fs.readFileSync(f.source)), f.file);
    for (const n of [0, 4, 47, 48, 60, good.length >> 1, good.length - 1]) assert.ok(inspectWoff2(good.subarray(0, n)), `${f.file} ${n}`);
    // 길이는 맞지만 뒤 절반이 0인 파일도 Node만으로 잡는다.
    const rotten = Buffer.from(good);
    rotten.fill(0, good.length >> 1);
    assert.match(inspectWoff2(rotten), /압축|푼 크기/, f.file);
    // 머리말만 남긴 파일, 전체 크기를 속인 파일.
    const hollow = Buffer.from(good);
    hollow.fill(0, 48);
    assert.ok(inspectWoff2(hollow), f.file);
    const lied = Buffer.from(good);
    lied.writeUInt32BE(good.readUInt32BE(16) + 4, 16);
    assert.ok(inspectWoff2(lied).includes('전체 크기'), f.file);
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shift-font-'));
  try {
    const put = (buf) => {
      for (const f of FONTS) fs.copyFileSync(path.join(ASSETS, f.file), path.join(dir, f.file));
      fs.writeFileSync(path.join(dir, 'SUIT-Variable.woff2'), buf);
      return inspectFonts(dir);
    };
    assert.deepEqual(put(whole), []);
    const rotten = Buffer.from(whole);
    rotten.fill(0, whole.length >> 1);
    assert.ok(put(rotten)[0].includes('글꼴 깨짐'));
    // 구조는 멀쩡한 다른 글꼴을 같은 이름으로 넣어도 정본이 아니면 걸린다.
    assert.ok(put(fs.readFileSync(path.join(ASSETS, 'InterTight-Regular.woff2')))[0].includes('정본과 다름'));
    fs.rmSync(path.join(dir, 'SUIT-Variable.woff2'));
    assert.ok(inspectFonts(dir)[0].includes('글꼴 없음'));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('글꼴에 없는 글자를 Node만으로 찾는다', () => {
  const suit = fs.readFileSync(path.join(ASSETS, 'SUIT-Variable.woff2'));
  assert.deepEqual(missingChars(suit, ['가', '힣', 'A', '눤']), ['눤']);
  assert.deepEqual(missingChars(fs.readFileSync(path.join(ASSETS, 'InterTight-SemiBold.woff2')), ['A', '가']), ['가']);
});

test('글꼴은 정본 이름으로 부르고 줄인 판을 쓰지 않는다', () => {
  const css = fs.readFileSync(new URL('./style.css', import.meta.url), 'utf8');
  assert.deepEqual([...new Set([...css.matchAll(/@font-face\{font-family:'([^']+)'/g)].map((m) => m[1]))], ['SUIT Variable', 'Inter Tight']);
  assert.deepEqual(fs.readdirSync(ASSETS).sort(), [...FONTS.map((f) => f.file), 'OFL.txt'].sort());
});

test('고른 강의에 맞춰 문의 대상을 정한다', () => {
  assert.equal(audienceFor(PILOT, 'company', 'school'), 'school');
  assert.equal(audienceFor(PILOT, 'company', 'all'), 'school');
  assert.equal(audienceFor(PILOT, 'shop', 'company'), 'school');
  const by = (id) => LECTURES.find((l) => l.id === id);
  assert.equal(audienceFor(by('literacy'), 'company', 'public'), 'public');
  assert.equal(audienceFor(by('literacy'), 'company', 'shop'), 'school');
  assert.equal(audienceFor(by('literacy'), 'public', 'school'), 'public');
  assert.equal(audienceFor(by('automation'), 'school'), 'company');
  for (const l of [...LECTURES, PILOT]) for (const o of AUDIENCES) for (const f of ['all', ...AUDIENCES.map((a) => a.id)]) {
    const org = audienceFor(l, o.id, f);
    assert.ok(l.audiences.includes(org));
    if (l.audiences.includes(o.id)) assert.equal(org, o.id);
  }
  assert.deepEqual(ids([...LECTURES, PILOT].filter(studentsOnly)), ['pilot']);
  const draft = buildInquiryDraft({ orgType: audienceFor(PILOT, 'company', 'school'), primaryLecture: PILOT });
  assert.ok(draft.includes('수강 대상: 중·고등학생') && !draft.includes('기업 직원'));
  const app = fs.readFileSync(new URL('./app.js', import.meta.url), 'utf8');
  assert.match(app, /state\.org = org;[\s\S]{0,60}syncOrg\(\);\s+renderFind\(\);/);
});

test('기관이 여는 가게 강의는 주최와 참석 대상을 나눠 적는다', () => {
  for (const duration of ['2h', '4h', 'day', '']) {
    const r = rec({ orgType: 'public', goal: 'promo', duration });
    assert.equal(r.primary.lecture.id, 'promo');
    assert.ok(r.primary.reasons.includes('지자체·지원기관이 지역 소상공인 대상으로 여는 실습 강의예요.'));
    const draft = buildInquiryDraft({ orgType: 'public', goal: 'promo', duration, primaryLecture: r.primary.lecture, secondaryLecture: r.secondary.lecture });
    const lines = draft.split('\n');
    assert.ok(lines.includes('수강 대상: 공공기관 직원과 교직원'));
    assert.ok(lines.includes('희망 강의 1순위: 6번 「AI로 가게 홍보물 한 벌」 (2시간 또는 4시간 · 기관 주최, 지역 소상공인·상인 참석 기준)'));
    assert.equal(draft.match(/참석/g).length, 1);
    const second = buildInquiryDraft({ orgType: 'public', primaryLecture: LECTURES[0], secondaryLecture: LECTURES[5] });
    assert.ok(second.includes('1순위: 1번 「비개발자가 AI 셋과 일하는 법」 (2시간)\n'));
    assert.match(second, /2순위: 6번 .*지역 소상공인·상인 참석 기준\)/);
  }
  for (const g of GOALS) for (const d of DURATIONS) for (const c of Object.values(rec({ orgType: 'public', goal: g.id, duration: d.id }))) {
    if (c?.lecture?.id === 'promo') assert.ok(!c.reasons.join(' ').includes('공공기관 직원과 교직원'), `${g.id} ${d.id}`);
  }
  const shop = rec({ orgType: 'shop', goal: 'promo', duration: '2h' });
  assert.ok(!shop.primary.reasons.join(' ').includes('지자체'));
  assert.ok(buildInquiryDraft({ orgType: 'shop', primaryLecture: shop.primary.lecture }).includes('수강 대상: 소상공인과 1인 사업자'));
  assert.ok(!buildInquiryDraft({ orgType: 'shop', primaryLecture: LECTURES[5] }).includes('기관 주최'));
});

test('상세 화면도 인원에 따라 실습과 강사 시연을 추천 카드와 같게 보여 준다', () => {
  const talk = LECTURES[0];
  const big = detailFor(talk, { headcount: '31' });
  assert.ok(big.isDemo && big.modeNote.includes('31명') && big.modeNote.includes('계정과 기기는 필요 없어요'));
  assert.deepEqual([big.takeaways, big.attendeePrepare], [['강사 시연 기준으로 다시 쓸 요청문 한 장'], []]);
  assert.ok(!/무료 AI 계정|로그인/.test(JSON.stringify([big.accountText, big.steps, big.boundaries, big.selfCheck])));
  assert.equal(big.steps.reduce((a, s) => a + s.minutes, 0), talk.totalMinutes);
  assert.ok(rec({ orgType: 'company', goal: 'first', duration: '2h', headcount: 31 }).primary.reasons.includes(`가져가는 것: ${big.takeaways[0]}`));
  for (const n of ['', '30', '501', 'x', undefined]) {
    const d = detailFor(talk, { headcount: n });
    assert.ok(!d.isDemo && d.capacityNote.includes('31명 이상이면 강사 시연'));
    assert.deepEqual([d.takeaways, d.attendeePrepare], [talk.takeaways, talk.attendeePrepare]);
  }
  for (const l of [...LECTURES.slice(1), PILOT]) assert.equal(detailFor(l, { headcount: 500 }).isDemo, false, l.id);
});

test('처음이면 AI를 써 본 사람 기준의 강의를 뒤로 보낸다', () => {
  for (const duration of ['4h', 'day']) for (const headcount of ['', 8, 12, 31]) {
    const r = rec({ orgType: 'shop', goal: 'first', duration, headcount });
    assert.equal(r.primary.lecture.id, 'promo');
    assert.notEqual(r.secondary.lecture.id, 'automation');
  }
  for (const orgType of ['company', 'public', 'shop']) for (const d of [...DURATIONS, { id: '' }]) for (const headcount of ['', 8, 31, 500]) {
    const r = rec({ orgType, goal: 'first', duration: d.id, headcount });
    assert.ok(['talk', 'report', 'promo'].includes(r.primary.lecture.id));
    assert.notEqual(r.secondary.lecture.id, 'automation');
  }
});

test('화면과 문의 글이 「고른 주제」로 말을 맞춘다', () => {
  assert.ok(buildInquiryDraft({ goal: 'document' }).includes('배우려는 주제: 보고서 잘 쓰기'));
  for (const f of ['core.mjs', 'data.mjs', 'app.js', 'index.html']) assert.ok(!/고른 목표|선택한 주제|배우려는 것/.test(fs.readFileSync(new URL(f, import.meta.url), 'utf8')), f);
});

test('고른 강의에 맞춰 희망 길이를 정한다', () => {
  const by = (id) => LECTURES.find((l) => l.id === id);
  assert.equal(durationFor(by('automation'), '2h', '4h'), '4h');
  assert.equal(durationFor(by('automation'), '2h', 'all'), '4h');
  assert.equal(durationFor(by('talk'), '4h', 'all'), '2h');
  assert.equal(durationFor(by('report'), '2h', '4h'), '4h');
  // 이미 맞는 길이는 지우지 않는다.
  assert.equal(durationFor(by('report'), '4h', 'all'), '4h');
  assert.equal(durationFor(by('maker'), 'day', 'all'), 'day');
});

/** app.js를 실제로 돌려 보는 작은 화면. 쓰는 기능만 흉내 낸다. */
async function openApp(tag) {
  class Node {
    constructor() { this.kids = []; this.on = {}; this.attrs = {}; this.value = ''; this.own = ''; this.hidden = false; this.classList = { add() {}, remove() {} }; }
    append(...k) { this.kids.push(...k); }
    replaceChildren(...k) { this.kids = k; this.own = ''; }
    setAttribute(k, v) { this.attrs[k] = v; }
    addEventListener(k, f) { (this.on[k] ??= []).push(f); }
    fire(k) { return Promise.all((this.on[k] ?? []).map((f) => f({ target: this }))); }
    get textContent() { return this.own + this.kids.map((k) => (typeof k === 'string' ? k : k.textContent)).join(''); }
    set textContent(v) { this.own = v; this.kids = []; }
    get firstChild() { return this.kids[0]; }
    all() { return [this, ...this.kids.flatMap((k) => (typeof k === 'string' ? [] : k.all()))]; }
    find(text) { return this.all().find((n) => n.on.click && n.textContent.includes(text)); }
    pressed() { return this.kids.find((k) => k.attrs['aria-pressed'] === 'true')?.textContent; }
    focus() {} select() {} scrollIntoView() {} showModal() {}
    close() { this.fire('close'); }
  }
  const nodes = new Map();
  const $ = (id) => { if (!nodes.has(id)) nodes.set(id, new Node()); return nodes.get(id); };
  globalThis.document = { getElementById: $, createElement: () => new Node(), body: new Node(), activeElement: null, execCommand: () => false };
  await import(`./app.js?test=${tag}`);
  return { $, pick: (id, text) => $(id).find(text).fire('click') };
}

test('목록에서 고른 강의의 길이가 추천 폼과 문의 글에 들어간다', async () => {
  const { $, pick } = await openApp('duration');
  await pick('f-duration', '4시간');
  await pick('lecture-list', 'AI 업무 자동화 입문');
  await pick('drawer-body', '이 강의로 문의 글 쓰기');
  assert.equal($('a-duration').pressed(), '4시간');
  assert.ok($('d-text').value.includes('희망 길이: 4시간') && $('d-text').value.includes('1순위: 3번'));
  assert.ok($('chosen-note').textContent.includes('「4시간」에 맞췄어요') && !$('chosen-note').textContent.includes('희망 길이와 달라'));
});

test('대상을 바꿔 고른 강의와 맞지 않으면 풀고 추천으로 돌아간다', async () => {
  const { $, pick } = await openApp('audience');
  await pick('lecture-list', '비개발자가 AI 셋과 일하는 법');
  await pick('drawer-body', '이 강의로 문의 글 쓰기');
  await pick('a-org', '기관');
  assert.equal($('release').hidden, false);
  assert.ok($('d-text').value.includes('1순위: 1번'));
  await pick('a-org', '학교');
  assert.equal($('release').hidden, true);
  assert.ok($('chosen-note').textContent.includes('「학교」 대상이 아니라서 추천 강의로 바꿨어요'));
  assert.ok($('d-text').value.includes('수강 대상: 중·고등학생') && $('d-text').value.includes('1순위: 7번'));
});

test('복사한 뒤 문의 글이 바뀌면 단추 문구를 바로 되돌린다', async () => {
  const { $, pick } = await openApp('copy');
  const real = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  let writeText = async () => {};
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { clipboard: { writeText: () => writeText() } } });
  try {
    const changes = [
      ...['d-name', 'd-month', 'd-notes', 'a-people'].map((id) => () => $(id).fire('input')),
      () => pick('a-org', '가게'), () => pick('a-goal', '보고서'), () => pick('a-duration', '하루'),
    ];
    for (const change of changes) {
      await $('copy').fire('click');
      assert.equal($('copy').textContent, '복사했어요');
      await change();
      assert.equal($('copy').textContent, '문의 글 복사');
    }
    // 복사가 끝나기 전에 글이 바뀌면 옛 글을 복사했다고 말하지 않는다.
    let done;
    writeText = () => new Promise((r) => { done = r; });
    const click = $('copy').fire('click');
    await $('d-name').fire('input');
    done();
    await click;
    assert.equal($('copy').textContent, '문의 글 복사');
  } finally { Object.defineProperty(globalThis, 'navigator', real); }
});

test('대상이나 길이가 빈 강의는 점검에 걸린다', async () => {
  for (const hole of [{ audiences: [] }, { durations: [] }, { audiences: undefined }, { durations: undefined }]) {
    const bad = await inspectData({ LECTURES: LECTURES.map((l, i) => (i ? l : { ...l, ...hole })) });
    assert.deepEqual(bad, ['talk: 대상이나 길이가 비었음']);
  }
});

test('보안 정책이 비거나 느슨하면 점검에 걸린다', () => {
  const html = fs.readFileSync(new URL('./index.html', import.meta.url), 'utf8');
  const csp = /http-equiv="Content-Security-Policy" content="([^"]*)"/.exec(html)[1];
  assert.deepEqual(inspectCsp(html), []);
  for (const v of ['', ' ', csp.replace("default-src 'none'; ", ''), csp.replace("script-src 'self'", "script-src 'self' https:"), csp.replace("style-src 'self'", "style-src 'self' 'unsafe-inline'"), csp.replace("font-src 'self'; ", ''), csp.replace("base-uri 'none'; ", ''), csp.replace("; form-action 'none'", ''), `${csp}; img-src 'unsafe-x'`]) {
    assert.ok(inspectCsp(html.replace(csp, v)).length, v);
  }
  assert.ok(inspectCsp(html.replace(/<meta http-equiv[^>]*>/, (m) => `<!-- ${m} -->`)).length);
});

test('글꼴 저작권 안내는 전문이 같아야 통과한다', () => {
  assert.deepEqual(inspectLicense(), []);
  const whole = fs.readFileSync(path.join(ASSETS, 'OFL.txt'), 'utf8').replace(/\r\n/g, '\n');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shift-ofl-'));
  const file = path.join(dir, 'OFL.txt');
  try {
    assert.equal(inspectLicense(file).length, 1);
    fs.writeFileSync(file, whole.replace(/\n/g, '\r\n'));
    assert.deepEqual(inspectLicense(file), []);
    for (const cut of [whole.slice(0, whole.length >> 1), whole.slice(0, -20), '']) {
      fs.writeFileSync(file, cut);
      assert.equal(inspectLicense(file).length, 1);
    }
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('회의록 예시는 빠진 날짜를 「확인할 것」으로 적는 규칙을 지킨다', () => {
  assert.ok(COMPARE_JOBS[0].five.result.split('\n').includes('할 일: 박 대리가 설치 안내를 한다(일정 확인할 것).'));
});

test('화면 문구와 진행 방식 이름, 파일 버전이 서로 맞다', () => {
  const read = (f) => fs.readFileSync(new URL(f, import.meta.url), 'utf8');
  for (const f of ['core.mjs', 'data.mjs', 'app.js', 'index.html']) assert.ok(!read(f).includes('강당 시연'), f);
  assert.ok(read('index.html').includes('2027년 2월부터 직접 출강 접수 중'));
  const want = /app\.js(\?v=\d+)/.exec(read('index.html'))[1];
  for (const [f, n] of [['app.js', 2], ['core.mjs', 1]]) {
    const found = [...read(f).matchAll(/from '\.\/\w+\.mjs([^']*)'/g)].map((m) => m[1]);
    assert.deepEqual(found, Array(n).fill(want), f);
  }
});
