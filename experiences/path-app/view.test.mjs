// 새 겉의 자료(view-data.mjs)와 글(view-text.mjs). 실제 요강 자료와 정해 둔 날짜로 화면이 그릴 값을 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as V from './view-data.mjs';
import * as UI from './view-ui.mjs';
import { VIEW_TEXT, viewText, fill, josa, koCount } from './view-text.mjs';
import { PROGRAMS, RULES } from './study-data.mjs';
import { createProfile, setField, toggleCompare, setTarget, toggleApplied } from './study-profile.mjs';
import { TRACKS } from './interview-shape.mjs';
import { findEvidence } from './evidence.mjs';
import { allPosts } from './channel-data.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REAL = PROGRAMS.filter((p) => !p.example);
const FIRM = RULES.map((r) => (r.kind === 'finance' ? { ...r, inCurrentGuide: true } : r));
const NOW = new Date('2026-12-15T12:00:00+09:00');
const view = (profile, extra = {}) => ({ lang: 'ko', profile, programs: REAL, rules: FIRM, now: NOW, ...extra });
const ctx = (profile, extra) => V.viewCtx(view(profile, extra));
const prog = (id) => REAL.find((p) => p.id === id);
const P0 = createProfile(), P3 = setField(P0, 'topik', 3);
const target = (id, p = P3) => setTarget(p, id).profile;
const studyView = (profile, lang = 'ko', now = NOW) => ({ ...view(profile, { lang, now }), goal: 'study' });

test('글 함수: 받침에 맞춘 조사, 하나와 여럿, 없는 열쇠는 열쇠 그대로', () => {
  assert.equal(josa('원광대학교', '을'), '원광대학교를');
  assert.equal(josa('전북대학교 한국어학당', '을'), '전북대학교 한국어학당을');
  assert.equal(josa('3', '으로'), '3으로');
  assert.equal(josa('서울', '으로'), '서울로');
  assert.equal(fill('{n} {n|day|days} left', { n: 1 }), '1 day left');
  assert.equal(fill('{n} {n|day|days} left', { n: 4 }), '4 days left');
  assert.equal(fill('{p|과} 같아요', { p: '전북대학교' }), '전북대학교와 같아요');
  assert.equal(koCount(3), '세');
  assert.equal(viewText('en')('없는.열쇠'), '없는.열쇠');
  for (const [k, [ko, en]] of Object.entries(VIEW_TEXT)) {
    // 숫자 뒤 단위(「7개」, 「3편」)는 영어에서 숫자만 쓰므로 영어가 비어 있다.
    const unit = /\.unit/.test(k);
    assert.ok(typeof ko === 'string' && ko.trim() && typeof en === 'string' && (unit || en.trim()), `${k}: 한국어와 영어가 둘 다 있어야 한다`);
    assert.doesNotMatch(en, /[가-힣]/, `${k}: 영어 글에 한글이 있다`);
    assert.doesNotMatch(ko + en, /[·—]/, `${k}: 가운뎃점과 줄표는 화면 글에 쓰지 않는다`);
  }
});

test('글 다듬기: 자료의 가운뎃점은 쉼표로, 날짜는 그 말의 꼴로, 약어는 한국어 화면에서만 풀어 쓴다', () => {
  const ko = ctx(P3), en = ctx(P3, { lang: 'en' });
  assert.equal(V.tidy('여권 · 사진 · 성적표'), '여권, 사진, 성적표');
  // 날짜 안의 띄어쓰기는 줄이 바뀌어도 갈라지지 않는 빈칸이다(「12월」과 「28일」이 두 줄로 나뉘지 않게).
  const sp = (s) => s.replace(/ /g, ' ');
  assert.ok(V.dateText('2026-12-28', false).includes(' ') && V.dateText('2026-12-28', true).includes(' '));
  assert.equal(sp(V.dateText('접수 2026-12-28~12-31, 서류 12-05까지, 1-1 아님, 13-40', false)), '접수 12월 28일~12월 31일, 서류 12월 5일까지, 1-1 아님, 13-40');
  assert.equal(sp(V.dateText('2026-12-28~12-31 and 12-05', true)), 'Dec 28~Dec 31 and Dec 5');
  assert.equal(sp(V.readable({ ko: 'TOPIK IBT · GKS · KVAC 2026-12-28', en: '' }, ko)),'TOPIK IBT(컴퓨터 시험), 정부초청장학생(GKS), 한국비자신청센터(KVAC) 12월 28일');
  assert.equal(V.readable({ ko: '', en: 'TOPIK IBT · GKS' }, en), 'TOPIK IBT, GKS');
  assert.equal(V.readable({ ko: '정부초청장학생(GKS)', en: '' }, ko), '정부초청장학생(GKS)', '이미 풀어 쓴 약어는 다시 풀지 않는다');
  assert.equal(V.firstSentence('방문이나 우편으로 접수해요. 일정이 바뀔 수 있어요.'), '방문이나 우편으로 접수해요.');
});

test('사진: 이름은 온전한 글로 적혀 있고 파일이 있으며, 실제 대학 사진은 그 대학에만 쓰고 원본과 지은이를 함께 둔다', () => {
  const src = readFileSync(path.join(HERE, 'view-data.mjs'), 'utf8');
  for (const [k, ph] of Object.entries(V.PHOTOS)) {
    for (const f of [ph.src, ph.m]) {
      assert.ok(src.includes(`'${f}'`), `${k}: ${f}는 묶음 도구가 찾도록 글 그대로 적는다`);
      assert.ok(existsSync(path.join(HERE, f)), `${k}: ${f} 파일이 없다`);
    }
    if (k.startsWith('uni-')) for (const c of ['file', 'by', 'license', 'url']) assert.ok(ph.credit?.[c], `${k}: credit.${c}`);
    else assert.equal(ph.credit, null);
  }
  assert.deepEqual(['wku-ug', 'wku-lang', 'jbnu-ug', 'jj-ug', 'example-a-ug', undefined].map(V.uniPhoto), ['uni-wku', 'uni-wku', 'uni-jbnu', 'uni-jj', 'campus', 'campus']);
  for (const s of V.practiceScenes(ctx(P3))) assert.ok(existsSync(path.join(HERE, s.img)), `연습 사진 ${s.img}`);
});

test('과정 줄: 닫는 날이 가까운 차례, 이번 접수가 끝난 과정은 맨 아래, 마감 칸은 2주 안이면 눈에 띄게', () => {
  const T = ctx(P3), rows = V.programRows(T);
  assert.deepEqual(rows.map((r) => r.id), ['jbnu-lang', 'wku-lang', 'wku-ug', 'jj-ug', 'jbnu-ug']);
  const by = Object.fromEntries(rows.map((r) => [r.id, r]));
  assert.deepEqual([by['jbnu-lang'].due.cls, by['jbnu-lang'].due.date], ['soon', '12월 25일']);
  assert.equal(by['wku-ug'].round.state, 'before');
  assert.deepEqual([by['wku-ug'].round.n, by['wku-ug'].round.many, by['wku-ug'].round.toOpen], [2, true, 13]);
  assert.deepEqual([by['jbnu-ug'].round, by['jbnu-ug'].due.cls], [null, 'end']);
  assert.ok(rows.every((r) => r.note === ''), '급수가 맞고 모자란 것이 없으면 줄에 조건을 적지 않는다');
  assert.equal(by['wku-ug'].feeText, '324만 8,000원');
  // 마감 당일과 사흘 남은 날
  const late = ctx(P3, { now: new Date('2026-12-25T09:00:00+09:00') });
  const cell = (id) => V.dueCell(V.nextRound(prog(id), late.now), late);
  assert.deepEqual(cell('jbnu-lang'), { cls: 'soon', text: late.t('due.today'), date: '12월 25일', close: late.t('due.close', { date: '12월 25일' }) });
  assert.equal(cell('wku-lang').cls, 'soon');
  assert.match(cell('wku-lang').text, /3/);
  // 급수를 안 넣었으면 그 과정에 필요한 급수를 적는다
  const unset = V.programRows(ctx(P0));
  assert.equal(unset.find((r) => r.id === 'jj-ug').note, viewText('ko')('row.need', { n: 2 }));
  assert.equal(unset.find((r) => r.id === 'wku-ug').note, viewText('ko')('row.needNo'));
});

test('급수 한 문장: 안 넣음, 없음, 몇 급에 맞는 과정 수', () => {
  const t = viewText('ko');
  assert.equal(V.levelSay(ctx(P0)), t('say.unset'));
  assert.equal(V.levelSay(ctx(P3)), t('say.all', { n: 3, all: '다섯', k: '다섯', fit: 5, total: 5 }));
  const none = V.levelSay(ctx(setField(P0, 'topik', 0)));
  assert.equal(none, t('say.noSome', { n: 0, all: '다섯', k: '세', fit: 3, total: 5 }));
  assert.equal(V.levelSay(ctx(setField(P0, 'topik', 1))), t('say.some', { n: 1, all: '다섯', k: '세', fit: 3, total: 5 }));
});

test('펼친 과정: 비용 줄을 모두 더하면 첫해 합계와 같고, 장학금은 빼는 줄이며, 성적 기준이 없으면 성적 줄을 두지 않는다', () => {
  for (const topik of [null, 0, 3, 6]) for (const lang of ['ko', 'en']) for (const p of REAL) {
    const T = ctx(topik === null ? P0 : setField(P0, 'topik', topik), { lang }), d = V.programDetail(p, T);
    const sum = d.cost.lines.reduce((s, l) => s + (l.won || 0), 0);
    assert.equal(sum, d.cost.total, `${p.id} ${topik} ${lang}: 줄의 합 ${sum}과 합계 ${d.cost.total}`);
    const sch = d.cost.lines.find((l) => l.key === 'scholarship');
    if (sch) assert.ok(sch.won < 0, '장학금은 빼는 줄');
    if (!p.requires.gradePct) assert.ok(!d.fit.some((f) => f.key === 'grade'));
    // 내 급수의 장학금 줄은 많아야 하나다. 급수를 안 넣었으면 0급으로 보아 「신입생 모두」 줄만 내 것이 된다(비용 합계와 같은 기준).
    const level = topik ?? 0, mine = d.scholar.filter((s) => s.mine).length;
    assert.equal(mine, (p.scholarship || []).some((s) => s.topik <= level) ? 1 : 0, `${p.id} ${topik}: 내 급수의 장학금 줄`);
    if (sch) assert.equal(mine, 1, `${p.id} ${topik}: 비용에서 장학금을 뺐으면 장학금 표에도 내 줄이 있다`);
  }
  // 상태와 조건 이름은 지금 대학 화면의 글 그대로다
  const fit = V.programDetail(prog('jj-ug'), ctx(P3)).fit.find((f) => f.key === 'topik');
  assert.deepEqual([fit.name, fit.state], ['한국어', '맞음']);
  const fitEn = V.programDetail(prog('jj-ug'), ctx(setField(P0, 'topik', 1), { lang: 'en' })).fit.find((f) => f.key === 'topik');
  assert.deepEqual([fitEn.name, fitEn.state], ['Korean', 'Short']);
  const d = V.programDetail(prog('wku-ug'), ctx(P3));
  assert.deepEqual(d.rounds.map((r) => [r.range, r.state]), [['11월 23~27일', 'past'], ['12월 28~31일', 'before']]);
  assert.equal(d.cost.totalText, '652만 1,000원');
  assert.ok(d.cost.missing, '생활비 안내가 없으면 합계에 빠진 것을 말한다');
  assert.equal(d.source.url, prog('wku-ug').source.url);
});

test('비교: 빠진 비용이 없으면 첫해 합계로, 생활비만 같이 빠지면 생활비를 뺐다고 밝히고 첫해 합계로, 기숙사비가 빠지면 한 학기 등록금으로 견준다', () => {
  const cmp = (ids, lang = 'ko') => V.compareData(ctx(ids.reduce((p, id) => toggleCompare(p, id), P3), { lang }));
  // 두 학부 과정은 생활비만 빠졌다. 원광대는 한 학기 등록금이 더 많아도 3급 장학금을 넣은 첫해 비용이 더 적다
  const a = cmp(['wku-ug', 'jbnu-ug']);
  assert.equal(a.basis, 'known');
  assert.equal(a.low, 'wku-ug');
  assert.equal(a.say, viewText('ko')('cmp.sayKnown', { p: '전북대학교', won: '34만 5,480원' }));
  // 두 어학 과정은 기숙사비도 빠져 학교마다 다른 금액을 모르므로 한 학기 등록금으로 견준다
  const b = cmp(['jbnu-lang', 'wku-lang']);
  assert.equal(b.basis, 'fee');
  assert.equal(b.low, 'wku-lang');
  assert.equal(b.say, viewText('ko')('cmp.sayFee', { p: '전북대학교', won: '30만 원' }));
  // 빠진 것이 서로 다르면 한 학기 등록금이다
  assert.equal(cmp(['wku-ug', 'wku-lang']).basis, 'fee');
  assert.deepEqual(cmp([]), { cols: [], basis: 'fee', low: null, say: '' });
});

test('내 길: 목표와 고른 과정, 원서 낸 표시로 지금 걸음을 정하고, 했다는 표시는 실제로 한 것에만 단다', () => {
  const states = (r) => r.steps.map((s) => s.state);
  const T = ctx(P3);
  assert.equal(V.road({ ...view(P3), goal: null }, T).now, null);
  const none = V.road(studyView(P3), T);
  assert.deepEqual([none.now, states(none)], [1, ['now', '', '', '', '']]);
  const picked = V.road(studyView(target('wku-ug')), V.viewCtx(studyView(target('wku-ug'))));
  assert.deepEqual([picked.now, states(picked), picked.steps[2].key], [2, ['done', 'now', '', '', ''], 'step.3']);
  const applied = toggleApplied(target('wku-ug'), prog('wku-ug'), '2026-12-28', NOW).profile;
  const sent = V.road(studyView(applied), V.viewCtx(studyView(applied)));
  assert.deepEqual([sent.now, sent.applied, states(sent)], [3, true, ['done', 'done', 'now', '', '']]);
  // 면접이 없는 과정의 셋째 걸음은 합격 발표다
  const lang = V.road(studyView(target('jbnu-lang')), V.viewCtx(studyView(target('jbnu-lang'))));
  assert.deepEqual([lang.steps[2].key, lang.steps[2].short], ['step.3r', 'step.3rs']);
  assert.equal(V.road({ ...view(P3), goal: 'student' }, T).now, 4);
  assert.equal(V.road({ ...view(P3), goal: 'job' }, T).now, 5);
});

test('내 길의 판: 열리기까지 남은 날, 원서와 함께 낼 서류, 낸 뒤의 날, 접수가 끝난 과정', () => {
  const v = studyView(target('wku-ug')), T = V.viewCtx(v), r = V.road(v, T), s = V.studyToday(r, T);
  assert.deepEqual([s.hero.days, s.hero.today, s.closed, s.photo], [13, false, false, 'uni-wku']);
  assert.equal(s.docs.length, s.left + s.got);
  assert.deepEqual(s.after.map((a) => [a.key, a.date]), [['interview', '1월 8일'], ['result', '1월 15일'], ['pay', '1월 25~27일']]);
  assert.equal(s.ics, 'univ-wku-ug-2026-12-28');
  assert.match(V.stepText(2, r, T).replace(/ /g, ' '), /^원서 접수는 12월 28일부터 31일까지예요\./);
  assert.match(V.stepText(3, r, T), /1월 8일에 면접을 봐요/);
  // 면접이 없는 과정은 면접 문장 없이 결과와 등록금을 말하고, 등록금 날짜까지 없으면 결과 날만 말한다
  const vl = studyView(target('jbnu-lang')), Tl = V.viewCtx(vl);
  assert.equal(V.stepText(3, V.road(vl, Tl), Tl), Tl.t('s3.result', { date: '1월 6일', pay: '1월 13일' }));
  const lang = prog('jbnu-lang'), noPay = { ...lang, afterApply: { ...lang.afterApply, rounds: lang.afterApply.rounds.map((x) => ({ ...x, pay: null })) } };
  const vn = { ...studyView(target('jbnu-lang')), programs: REAL.map((p) => (p.id === lang.id ? noPay : p)) }, Tn = V.viewCtx(vn);
  assert.equal(V.stepText(3, V.road(vn, Tn), Tn), Tn.t('s3.resultOnly', { date: '1월 6일' }));
  const vc = studyView(target('jbnu-ug')), Tc = V.viewCtx(vc), c = V.studyToday(V.road(vc, Tc), Tc);
  assert.deepEqual([c.closed, c.hero.days, c.hero.title], [true, null, Tc.t('road.closed')]);
  assert.equal(V.studyToday({ target: null }, T), null);
});

test('서류 세 묶음: 원서와 함께, 합격 뒤, 비자(계획이 비자 안내를 붙였을 때만), 꼭 내는 것과 해당하는 사람만 내는 것을 나눈다', () => {
  const v = studyView(target('wku-ug')), T = V.viewCtx(v), r = V.road(v, T), g = V.docGroups(r.target, T);
  assert.deepEqual(g.map((x) => x.key), ['apply', 'admitted']);
  const apply = g[0];
  assert.ok(apply.items.length > 0 && apply.only.length > 0);
  assert.equal(apply.total, apply.items.length);
  assert.ok(apply.items.every((d) => d.stage === 'apply' && d.check));
  assert.deepEqual(V.docGroups(null, T), []);
});

test('일자리: 공고 이름 앞 대괄호를 회사 줄로 풀고, 직무명 끝 괄호의 한국어는 한국어 화면에만 쓴다', () => {
  const ko = ctx(P3), en = ctx(P3, { lang: 'en' });
  const job = (title, company = 'Coupang') => ({ id: title, snapshot: { title, company } });
  assert.deepEqual(V.jobName(job('[쿠팡CFS] Warehouse Associate (물류센터 사원)'), ko), { co: '쿠팡풀필먼트서비스', title: '물류센터 사원' });
  assert.deepEqual(V.jobName(job('[쿠팡CFS] Warehouse Associate (물류센터 사원)'), en), { co: 'Coupang Fulfillment Services', title: 'Warehouse Associate' });
  assert.deepEqual(V.jobName(job('[CPLB][대규모채용] 상품 기획'), ko), { co: '씨피엘비(쿠팡 자체 브랜드), 대규모채용', title: '상품 기획' });
  assert.deepEqual(V.jobName(job('Software Engineer', 'Moloco'), en), { co: 'Moloco', title: 'Software Engineer' });
  assert.deepEqual(V.jobPlaces('Seoul, South Korea; Korea; Seoul', ko), ['서울']);
  assert.deepEqual(V.jobPlaces('Singapore; Seoul, South Korea', en), ['Seoul', 'Singapore']);
  const feed = { status: 'ready', jobs: [{ id: 'a', snapshot: { title: 'A', company: 'Coupang', location: 'Seoul, South Korea; Korea', url: 'https://a', observedAt: '2026-12-10T00:00:00Z' } },
    { id: 'b', snapshot: { title: 'B', company: 'Moloco', location: 'Korea', url: 'https://b', observedAt: '2026-12-12T00:00:00Z' } }], updatedAtByJob: { a: '2026-12-14T16:00:00Z' } };
  const rows = V.jobRows(feed, ko);
  assert.deepEqual(rows.rows.map((x) => [x.id, x.updated]), [['a', '12월 15일'], ['b', '']]);
  assert.equal(rows.rows[0].place, '서울', '서울과 나라 이름 한국은 같은 곳이라 「서울 외 1곳」이 아니다');
  assert.deepEqual(V.jobRows({ status: 'loading' }, ko), { status: 'loading', rows: [], total: 0 });
});

test('연습, 소식, 정착: 장면 여덟과 면접 질문 셋, 새 글부터 끈 채널은 빼고, 도착 날짜가 없으면 날짜를 묻는다', () => {
  const T = ctx(P3), scenes = V.practiceScenes(T);
  assert.deepEqual(scenes.map((s) => s.id), [...V.PRACTICE_IDS]);
  assert.equal(scenes[0].questions.length, 3);
  assert.ok(scenes.slice(1).every((s) => s.questions === null));
  const news = V.newsRows(T, 5);
  // 새로 올린 글부터다(올린 날이 앞 줄보다 늦지 않다). 줄마다 확인일 글이 있다.
  const posted = new Map(allPosts(T.programs).map((p) => [p.id, p.postedAt]));
  assert.ok(news.length >= 2);
  assert.ok(news.every((n) => /^\d{4}-\d{2}-\d{2}/.test(posted.get(n.id) || '') && n.checked));
  assert.ok(news.every((n, i) => i === 0 || posted.get(news[i - 1].id) >= posted.get(n.id)));
  const off = V.newsRows(T, 50, [news[0].channel]);
  assert.ok(off.every((n) => n.channel !== news[0].channel));
  const ask = V.stayToday(null, T);
  assert.deepEqual([ask.ask, ask.next], [true, null]);
  const stay = V.stayToday({ arrivalDate: '2027-02-20', done: [] }, T);
  assert.equal(stay.ask, false);
  assert.ok(stay.next && stay.next.date);
  assert.deepEqual(V.levelChoices(T).map((x) => [x.v, x.on]), [[null, false], [0, false], [1, false], [2, false], [3, true], [4, false], [5, false], [6, false]]);
});

/** 새 겉이 쓰는 모든 글 열쇠를 모은다(실제 과정, 세 목표, 두 말, 여러 날짜). */
function usedKeys() {
  const keys = new Set();
  const days = ['2026-11-25T12:00:00+09:00', '2026-12-15T12:00:00+09:00', '2026-12-25T09:00:00+09:00', '2027-01-20T12:00:00+09:00'].map((d) => new Date(d));
  for (const lang of ['ko', 'en']) for (const now of days) for (const topik of [null, 0, 2, 6]) {
    const base = topik === null ? P0 : setField(P0, 'topik', topik);
    const record = (T) => { const t = T.t; T.t = (k, v) => { keys.add(k); return t(k, v); }; return T; };
    const T = record(V.viewCtx(view(REAL.reduce((p, x) => toggleCompare(p, x.id), base), { lang, now })));
    V.levelSay(T); V.programRows(T); V.compareData(T); V.levelChoices(T); V.practiceScenes(T); V.newsRows(T); V.stayToday(null, T); V.stayToday({ arrivalDate: '2027-02-20' }, T);
    V.jobRows({ status: 'ready', jobs: [{ id: 'a', snapshot: { title: 'A', company: 'Coupang', location: 'Seoul; Busan' } }] }, T);
    for (const p of REAL) {
      V.programDetail(p, T);
      for (const goal of ['study', 'student', 'job']) {
        const v = { ...view(setTarget(base, p.id).profile, { lang, now }), goal }, Tg = record(V.viewCtx(v)), r = V.road(v, Tg);
        for (const n of [1, 2, 3, 4, 5]) V.stepText(n, r, Tg);
        if (r.target) { V.studyToday(r, Tg); V.docGroups(r.target, Tg); }
      }
    }
  }
  for (const s of V.STEPS) for (const k of [s.key, s.short, s.go]) keys.add(k);
  keys.add('step.3r'); keys.add('step.3rs');
  return keys;
}

test('글 열쇠: 새 겉이 쓰는 열쇠는 모두 한국어와 영어 글이 있다', () => {
  const missing = [...usedKeys()].filter((k) => !Object.hasOwn(VIEW_TEXT, k)).sort();
  assert.deepEqual(missing, [], `글이 없는 열쇠 ${missing.length}개`);
  // 실제 자료로는 지나지 않는 갈래(여러 학기 장학금, 마감일 없는 접수)도 글에 적힌 열쇠로 본다
  const src = readFileSync(path.join(HERE, 'view-data.mjs'), 'utf8');
  const literal = [...src.matchAll(/\bt\('([a-zA-Z0-9]+\.[a-zA-Z0-9.]+)'/g), ...src.matchAll(/\?\s*'([a-z0-9]+\.[a-zA-Z0-9]+)'\s*:\s*'([a-z0-9]+\.[a-zA-Z0-9]+)'/g)]
    .flatMap((m) => m.slice(1)).filter(Boolean);
  const absent = [...new Set(literal)].filter((k) => !Object.hasOwn(VIEW_TEXT, k)).sort();
  assert.deepEqual(absent, [], '글에 적힌 열쇠 가운데 글이 없는 것');
});

test('면접 갈래: 한국어 이름과 첫 질문은 면접 연습 쪽(interview-shape)의 글과 같다', () => {
  for (const x of TRACKS) {
    assert.equal(VIEW_TEXT[`iv.${x.id}`]?.[0], x.name, `${x.id} 이름`);
    assert.equal(VIEW_TEXT[`iv.${x.id}Q`]?.[0], x.main, `${x.id} 첫 질문`);
  }
});

test('영어 화면: 새 겉의 값에 한글이 남지 않는다(서류의 한국어 이름과 공고 원문 제목은 일부러 둔다)', () => {
  // match와 plan은 화면이 글로 쓰지 않는 계산 결과(규칙 원본의 두 말 제목이 함께 들어 있다)라 보지 않는다.
  const T = ctx(target('wku-ug'), { lang: 'en' }), keep = new Set(['nameKo', 'original', 'match', 'plan']);
  const strip = (x) => JSON.parse(JSON.stringify(x, (k, v) => (keep.has(k) ? undefined : v)));
  const v = studyView(target('wku-ug'), 'en'), Tv = V.viewCtx(v), r = V.road(v, Tv);
  const all = { rows: V.programRows(T), detail: REAL.map((p) => V.programDetail(p, T)), cmp: V.compareData(ctx(REAL.reduce((p, x) => toggleCompare(p, x.id), P3), { lang: 'en' })),
    say: V.levelSay(T), road: r.steps, steps: [1, 2, 3, 4, 5].map((n) => V.stepText(n, r, Tv)), today: V.studyToday(r, Tv), docs: V.docGroups(r.target, Tv),
    scenes: V.practiceScenes(T), news: V.newsRows(T, 20), stay: V.stayToday({ arrivalDate: '2027-02-20' }, T).next, levels: V.levelChoices(T) };
  const text = JSON.stringify(strip(all));
  const hits = [...new Set(text.match(/[^"]*[가-힣][^"]*/g) || [])];
  assert.deepEqual(hits, [], '영어 화면에 남은 한글');
});

test('근거 찾기(한, 영): 드문 낱말이 걸린 요강 줄을 확인일과 원문과 함께 내고, 대학 이름을 물으면 그 과정을 먼저 보며, 번호는 가린다', () => {
  const find = (q, lang = 'ko', target = null) => findEvidence(q, { lang, programs: REAL, rules: RULES, target, now: NOW });
  const ko = find('졸업증명서에 아포스티유가 필요해요?');
  assert.ok(ko.hits.length > 0 && ko.hits.length <= 4);
  for (const h of ko.hits) { assert.match(`${h.line} ${h.title}`, /아포스티유/); // 화면은 줄과 제목을 함께 보인다
    assert.ok(h.checked && h.src, '확인일과 원문'); }
  const en = find('Do I need an apostille on my diploma?', 'en');
  assert.ok(en.hits.length > 0);
  for (const h of en.hits) assert.doesNotMatch(`${h.line} ${h.title}`, /[\uac00-\ud7a3]/, '영어 줄');
  const named = find('전북대학교 한국어학당은 한국어 몇 급이 필요해요?');
  assert.equal(named.hits[0].program, 'jbnu-lang');
  assert.deepEqual(named.hits[0].go, { action: 'univOpen', id: 'jbnu-lang' });
  const masked = find('여권번호 E12345678 잔고 증명', 'ko', 'jbnu-lang');
  assert.doesNotMatch(masked.q, /E12345678/);
  assert.match(masked.q, /가린 번호/);
  assert.ok(masked.hits.some((h) => h.program === 'jbnu-lang'), '고른 과정의 서류 줄');
  assert.deepEqual(find('').hits, []);
});

test('검수 path-c-move-1216b(GPT 아스트라)에서 고친 화면 글 계산', () => {
  const ko = ctx(P3), en = ctx(P3, { lang: 'en' }), sp = (s) => s.replace(/\u00a0/g, ' ');
  // 시간이 붙은 숫자 범위는 날짜로 바꾸지 않고, 날짜 뒤 「예요」는 받침에 맞춘다
  assert.equal(V.dateText('방문 접수 09-18시', false), '방문 접수 09-18시');
  assert.equal(V.dateText('Desk open 09-18h', true), 'Desk open 09-18h');
  assert.equal(sp(V.dateText('1차 마감은 12-11, 2차 마감은 12-25예요.', false)), '1차 마감은 12월 11일, 2차 마감은 12월 25일이에요.');
  // 첫 문장은 마침표에서 자른다(「주요」의 「요」에서 자르지 않는다)
  assert.equal(V.firstSentence('주요 일정은 요강에 있어요. 바뀔 수 있어요.'), '주요 일정은 요강에 있어요.');
  // 날짜가 하나도 없는 과정은 접수 끝이 아니라 일정 확인이고, 날짜가 지난 과정은 접수 끝이다
  assert.equal(V.dueCell(null, ko, { applyOpens: null, applyCloses: null }).text, ko.t('due.check'));
  assert.equal(V.dueCell(null, ko, { applyOpens: '2020-01-01', applyCloses: '2020-01-10' }).text, ko.t('due.end'));
  // 공고: 회사 사전에 있는 대괄호만 회사이고, 고용 조건 괄호는 남기며, 도시와 나라를 따로 세지 않는다
  const job = (title, company = 'Coupang') => ({ id: title, snapshot: { title, company } });
  assert.deepEqual(V.jobName(job('[대규모채용] 물류센터 직원'), ko), { co: '쿠팡, 대규모채용', title: '물류센터 직원' });
  assert.deepEqual(V.jobName(job('[대규모채용] [쿠팡CFS] 물류센터 직원'), ko), { co: '쿠팡풀필먼트서비스, 대규모채용', title: '물류센터 직원' });
  assert.deepEqual(V.jobName(job('[constructor] 상품 기획'), ko), { co: '쿠팡, constructor', title: '상품 기획' });
  assert.deepEqual(V.jobName(job('Software Engineer (계약직)', 'Moloco'), ko), { co: '몰로코', title: 'Software Engineer (계약직)' });
  assert.deepEqual(V.jobPlaces('Seoul, South Korea; Korea', en), ['Seoul']);
  assert.deepEqual(V.jobPlaces('Korea', ko), ['한국']);
  assert.equal(V.companyName('Moloco', ko), '몰로코');
  assert.equal(V.companyName('Acme', ko), 'Acme');
  // 연습 장면 설명은 앱 말투이고 영어 화면에 한국어가 새지 않는다
  assert.ok(V.practiceScenes(ko).every((s) => s.desc && !/니다\.$/.test(s.desc)));
  assert.ok(V.practiceScenes(en).every((s) => s.desc && !/[가-힣]/.test(s.desc)));
});

test('근거 찾기: 끝 글자가 조사와 같은 두 글자 낱말(허가, 근로)을 버리지 않고, 짝 사전에 없는 영어 낱말로 멈추지 않는다', () => {
  const find = (q, lang = 'ko') => findEvidence(q, { lang, programs: REAL, rules: RULES, now: NOW });
  assert.ok(find('허가').hits.some((h) => h.line.includes('허가')), '「허가」가 「허」로 잘려 버려지지 않는다');
  assert.ok(find('허가는').hits.some((h) => h.line.includes('허가')), '조사가 붙은 두 글자 낱말은 조사만 뗀다');
  assert.doesNotThrow(() => find('constructor toString', 'en'));
  assert.doesNotThrow(() => find('constructor'));
});

test('검수 path-c-move-1216b(카본 E)에서 고친 글: 같은 대학 두 과정 비교, 영어 이름의 받침, 근무지 괄호, 과정이 없을 때', () => {
  const ko = ctx(P3);
  const cmp = (ids) => V.compareData(ctx(ids.reduce((p, id) => toggleCompare(p, id), P3)));
  const a = cmp(['wku-ug', 'wku-lang']), nx = a.cols.find((c) => c.id === 'wku-ug');
  assert.equal(a.low, 'wku-lang');
  assert.ok(a.say.includes(`${nx.uni} ${nx.name}`), a.say);
  assert.ok(!cmp(['wku-ug', 'jbnu-ug']).say.includes(' 학부'), '다른 대학끼리는 대학 이름만');
  assert.match(ko.t('cmp.same', { p: 'Coupang' }), /^Coupang과 /);
  const job = (title, company) => ({ id: title, snapshot: { title, company } });
  assert.equal(V.jobName(job('Account Manager (서울)', 'Moloco'), ko).title, 'Account Manager (서울)');
  assert.equal(V.levelSay(ctx(P3, { programs: [] })), '');
});

test('검수 path-c-move-1216b(카본 E5): 접수 전 과정의 숫자 칸은 접수가 열리기까지 남은 날이다', () => {
  const T = ctx(P3), V2 = { t: T.t, T };
  const before = V.programRow(T.programs.find((p) => p.id === 'wku-ug'), T);
  assert.equal(before.round.state, 'before');
  const html = UI.univStats(V2, before);
  assert.ok(html.includes(`${before.round.toOpen}<em>`), html);
  assert.ok(html.includes(T.t('stat.until', { what: T.t('stat.open') })), html);
  assert.ok(!html.includes(T.t('stat.until', { what: T.t('stat.close') })), html);
});

test('검수 path-c-move-1216b(카본 E5 나머지): 요강에 마감일이 없는 열린 차수는 「접수 중」 아래에 원서 마감까지를 붙이지 않는다', () => {
  for (const lang of ['ko', 'en']) {
    const T = ctx(P3, { lang }), V2 = { t: T.t, T };
    const html = UI.univStats(V2, { round: { state: 'open', toClose: null, toOpen: null, many: false }, feeText: '', korean: 0 });
    assert.ok(html.includes(T.t('due.open')), html);
    assert.ok(html.includes(T.t('stat.noClose')), html);
    assert.notEqual(T.t('stat.noClose'), 'stat.noClose', '문구가 있다');
    assert.ok(!html.includes(T.t('stat.until', { what: T.t('stat.close') })), html);
  }
});
