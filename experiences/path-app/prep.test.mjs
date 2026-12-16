// 준비 탭의 여정 줄(prep-ui.mjs), 「원서를 냈어요」 표시, 원서를 낸 뒤의 일정 자료.
// 날짜는 요강 자료에서 뽑아 쓴다: 하루 두 번 자료가 새로 들어와도 이 시험을 고칠 일이 없게.
import test from 'node:test';
import assert from 'node:assert/strict';
import { renderPrep, renderPrepStart, nextStop } from './prep-ui.mjs';
import { ctx, pathTarget, renderPath, renderPathCard } from './path-ui.mjs';
import { PROGRAMS, RULES, programsFor, validateStudyData } from './study-data.mjs';
import { INTERVIEW_PROGRAMS } from './interview-shape.mjs';
import { allPosts } from './channel-data.mjs';
import { PROGRAM_DOCS, VISA_DOCS, visaFor } from './docs-data.mjs';
import { createProfile, normalizeProfile, toggleDoc, appliedRound, toggleApplied, isAppliedMark, MAX_DOCS } from './study-profile.mjs';
import { askProfile } from './ask-flow.mjs';
import { buildAdmissionPlan } from './admission-plan.mjs';

const REAL = programsFor(PROGRAMS, true), POSTS = allPosts(REAL);
const MN = { nationality: 'MN', visaApplicationCountry: 'MN' };
const at = (day) => new Date(day + 'T12:00:00+09:00');
const addDays = (day, n) => new Date(Date.parse(day + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);
const view = (program, day, extra = {}) => ({ lang: 'ko', profile: normalizeProfile({ ...createProfile(), target: program.id }), programs: REAL, posts: POSTS, now: at(day), admission: MN, ...extra });
const applied = (program, start) => toggleApplied({ ...createProfile(), target: program.id }, program, start, at(start)).profile;
const textOf = (html) => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
const STEPS = ['apply', 'result', 'enroll', 'visa', 'start'];
const nowStep = (html) => html.match(/aria-current="step">.*?id="pv-([a-z]+)"/s)?.[1];

test('원서를 낸 뒤의 일정: 접수 차수와 하나씩 맞고 날짜가 차례대로여야 한다', () => {
  const p = REAL.find((x) => x.afterApply?.rounds.some((r) => r.pay));
  const clone = () => JSON.parse(JSON.stringify(p));
  assert.equal(validateStudyData(RULES, [clone()]), true);
  const bad = (mutate, why) => { const q = clone(); mutate(q.afterApply); assert.throws(() => validateStudyData(RULES, [q]), /schedule after applying/, why); };
  bad((a) => { a.rounds[0].round = addDays(a.rounds[0].round, 1); }, '접수 시작 날과 다른 차수');
  bad((a) => { a.rounds.pop(); }, '빠진 차수');
  bad((a) => { a.rounds[0].result = addDays(a.rounds[0].round, -1); }, '접수보다 앞선 합격 발표');
  bad((a) => { a.rounds.find((r) => r.pay).pay.reverse(); a.rounds.find((r) => r.pay).pay[1] = '2020-01-01'; }, '끝이 앞선 등록 기간');
  bad((a) => { a.starts = a.rounds[0].round; }, '합격 발표보다 앞선 수업 시작');
  bad((a) => { a.notes.memo = { ko: '가', en: 'a' }; }, '모르는 단계의 글');
  bad((a) => { a.payAbout = addDays(a.starts, -1); }, '등록금 날짜가 있는데 적은 어림 날');
});

test('「원서를 냈어요」: 한 과정에 한 차수만 남고, 요강에 없는 차수는 쓰지 않으며, 서류로 세거나 보내지 않는다', () => {
  const p = REAL.find((x) => x.applyRounds.length > 1), [[first], [second]] = p.applyRounds, other = REAL.find((x) => x !== p);
  let r = toggleApplied(createProfile(), p, first, at(first));
  assert.deepEqual([r.on, r.full, appliedRound(r.profile, p), appliedRound(r.profile, other)], [true, false, first, null]);
  r = toggleApplied(r.profile, p, second, at(second));
  assert.equal(appliedRound(r.profile, p), second);
  assert.equal(r.profile.docs.length, 1, '앞 차수 표시는 빠진다');
  r = toggleApplied(toggleApplied(r.profile, other, other.applyRounds[0][0]).profile, p, second);
  assert.deepEqual([r.on, appliedRound(r.profile, p), appliedRound(r.profile, other)], [false, null, other.applyRounds[0][0]], '다시 누르면 그 과정만 뺀다');
  assert.throws(() => toggleApplied(createProfile(), p, '2020-01-01'), /round/);
  const old = normalizeProfile({ ...createProfile(), docs: [{ id: `${p.id}-applied-2020-01-01`, doneAt: at(first).toISOString() }] });
  assert.equal(appliedRound(old, p), null, '지난 입학의 표시는 저절로 쓰이지 않는다');
  assert.ok(isAppliedMark(old.docs[0].id) && !isAppliedMark(`${p.id}-passport`));
  const mixed = toggleApplied(toggleDoc(createProfile(), `${p.id}-passport`, at(first)).profile, p, first, at(first)).profile;
  assert.deepEqual(askProfile(mixed).docs, [`${p.id}-passport`], '물어보기에는 서류 표시만 보낸다');
  let full = createProfile();
  for (let i = 0; i < MAX_DOCS; i++) full = toggleDoc(full, `doc-${i}`, at(first)).profile;
  assert.equal(toggleApplied(full, p, first, at(first)).full, true);
});

test('접수 전부터 수업 시작까지 날마다: 남은 날이 지난 날을 가리키지 않고 지금 단계가 뒤로 가지 않는다', () => {
  for (const program of REAL) for (const [start, end] of program.applyRounds) {
    const profile = applied(program, start), starts = program.afterApply.starts;
    let last = -1;
    for (let day = end; day <= addDays(starts, 1); day = addDays(day, 1)) {
      const v = view(program, day, { profile }), T = ctx(v), stop = nextStop(pathTarget(v, T), T), where = `${program.id} ${start} ${day}`;
      if (stop.kind === 'over') assert.ok(day > starts, where);
      else assert.ok(stop.span[1] >= day && (stop.phase === 'before') === (stop.span[0] > day), where);
      const i = STEPS.indexOf(nowStep(renderPrep(v)));
      assert.ok(i >= Math.max(last, stop.kind === 'docs' ? 0 : 1), `${where}: ${STEPS[last]} → ${STEPS[i]}`); // 서류 마감이 남았으면 아직 원서 단계다.
      last = i;
    }
    assert.equal(STEPS[last], 'start');
  }
});

test('원서를 내지 않았으면 접수 날을 세고, 접수가 끝나면 낸 차수를 묻는다', () => {
  for (const program of REAL) {
    const [opens] = program.applyRounds[0], closes = program.applyRounds.at(-1)[1];
    const before = renderPrep(view(program, addDays(opens, -3)));
    assert.match(before, /<b aria-hidden="true">3<\/b>/);
    assert.doesNotMatch(before, /data-action="prepApplied"/, '열리지 않은 차수는 낼 수 없다');
    const today = renderPrep(view(program, closes));
    assert.match(textOf(today), /원서 접수가 오늘 끝나요/);
    assert.equal([...today.matchAll(/data-action="prepApplied"/g)].length, program.applyRounds.length);
    const after = renderPrep(view(program, addDays(closes, 1)));
    assert.equal(nowStep(after), 'apply');
    assert.match(textOf(after), /원서 접수가 끝났어요 원서를 냈다면 아래에 표시해 주세요/);
    assert.match(after, /data-page="univ"/);
  }
});

test('어느 차수에 냈든 같은 서류 기한은 모든 차수의 등록 단계에 있고, 합격 발표 뒤에 세는 날이 된다', () => {
  const list = REAL.filter((p) => PROGRAM_DOCS[p.id].deadlines.some((x) => x.anyRound));
  assert.ok(list.length);
  for (const p of list) for (const { round, result } of p.afterApply.rounds) {
    const due = PROGRAM_DOCS[p.id].deadlines.find((x) => x.anyRound), v = (day, step) => view(p, day, { profile: applied(p, round), step });
    assert.ok(textOf(renderPrep(v(addDays(result, 1), 'enroll'))).includes(due.say.ko), `${p.id} ${round}`);
    const late = addDays(p.afterApply.payAbout ?? result, 1), T = ctx(v(late)), stop = nextStop(pathTarget(v(late), T), T);
    assert.deepEqual([stop.kind, stop.span[0]], ['originals', due.start], `${p.id} ${round}`);
    assert.equal(nowStep(renderPrep(v(late))), 'visa', '등록금 낼 때가 지나면 비자 신청이 지금 단계다');
    assert.ok(textOf(renderPrep(v(late))).includes(due.say.ko), '남은 서류 기한은 비자 단계에서도 보인다');
  }
});

test('꼭 내는 서류를 모두 준비해도 해당하는 사람만 내는 서류를 살펴보라고 한다', () => {
  const only = (p) => PROGRAM_DOCS[p.id].docs.some((d) => d.stage === 'apply' && d.only);
  assert.ok(REAL.some(only));
  for (const p of REAL) {
    const v = (docs) => view(p, p.applyRounds.at(-1)[1], { profile: normalizeProfile({ ...createProfile(), target: p.id, docs: docs.map((d) => ({ id: d.id, doneAt: at(p.applyRounds[0][0]).toISOString() })) }) });
    const list = PROGRAM_DOCS[p.id].docs.filter((d) => d.stage === 'apply'), must = list.filter((d) => !d.only), say = /꼭 내는 서류를 모두 준비했어요\. 해당하는 사람만 내는 서류도 살펴보세요\./;
    assert.equal(say.test(textOf(renderPrep(v(must)))), only(p), p.id);
    assert.doesNotMatch(textOf(renderPrep(v(must.slice(1)))), /모두 준비했어요/, p.id);
    assert.match(textOf(renderPrep(v(list))), /꼭 내는 서류를 모두 준비했어요\./, p.id);
    assert.doesNotMatch(textOf(renderPrep(v(list))), say, p.id);
  }
});

test('「냈어요」로 표시한 학생에게 내 길과 오늘 카드는 다음 요강을 기다리라고 하지 않고 준비 탭으로 보낸다', () => {
  for (const p of REAL) for (const { round, result } of p.afterApply.rounds) for (const lang of ['ko', 'en']) {
    const v = view(p, result, { lang, profile: applied(p, round) }), path = renderPath(v), card = renderPathCard(v), where = `${p.id} ${round} ${lang}`;
    for (const html of [path, card]) assert.doesNotMatch(textOf(html), /접수 끝남|접수는 끝났어요|Wait for the next|round closed|Applications closed/, where);
    assert.match(path, /<button type="button" class="jb-more" data-action="nav" data-page="prepare">/, where);
    assert.match(card, /class="sx-pathcard" data-action="nav" data-page="prepare"/, where);
    assert.match(textOf(path), lang === 'ko' ? /원서를 냈어요\. 다음 날짜는 준비 일정에서 봐요\./ : /You applied\. See your next date in the schedule\./, where);
  }
});

test('내 길에서 고르기만 한 지난 차수는 준비 탭이 따르지 않는다: 아직 낼 수 있는 차수를 보인다', () => {
  for (const p of REAL.filter((x) => x.applyRounds.length > 1)) {
    const [[first], [second]] = p.applyRounds, at2 = (roundStart) => renderPrep(view(p, second, { admission: { ...MN, roundStart } }));
    assert.equal(at2(first), at2(undefined), p.id);
    assert.equal(nowStep(at2(first)), 'apply');
    assert.match(at2(first), new RegExp(`data-action="prepApplied" data-id="${first}"`), '지난 차수에 냈다고 표시할 수 있다');
    const last = p.applyRounds.at(-1);
    assert.equal(pathTarget(view(p, first, { admission: { ...MN, roundStart: last[0] } }), undefined, true).roundStart, last[0], '아직 열리지 않은 차수는 고른 대로다');
  }
});

test('준비 탭은 「냈어요」로 표시한 차수를 따른다: 내 길에서 다른 차수를 골라도 그대로다', () => {
  const p = REAL.find((x) => x.applyRounds.length > 1), [[first], [second]] = p.applyRounds, profile = applied(p, first);
  const at2 = (roundStart) => view(p, second, { profile, admission: { ...MN, roundStart } });
  for (const picked of [second, '']) assert.equal(renderPrep(at2(picked)), renderPrep(at2(undefined)), `내 길에서 고른 값: ${picked || '현재 또는 다음 차수'}`);
  assert.deepEqual([pathTarget(at2(second)).roundStart, pathTarget(at2(undefined)).roundStart], [second, first], '고르는 칸이 있는 내 길은 고른 차수를 보인다');
});

test('원서 내는 길: 우편으로 내는 과정에는 주소가 있고, 온라인 접수 사이트는 원서를 받는 동안 냈다고 표시하기 전에만 보인다', () => {
  for (const p of REAL) assert.equal(!!PROGRAM_DOCS[p.id].mail, /우편|보내요/.test(PROGRAM_DOCS[p.id].howShort.ko), `${p.id}: 보낼 곳`);
  const list = REAL.filter((p) => PROGRAM_DOCS[p.id].site);
  assert.ok(list.length);
  for (const p of list) {
    const [start, end] = p.applyRounds.at(-1), has = (day, extra) => renderPrep(view(p, day, extra)).includes(`href="${PROGRAM_DOCS[p.id].site}"`);
    assert.deepEqual([has(addDays(p.applyRounds[0][0], -1)), has(start), has(end), has(start, { profile: applied(p, start) }), has(addDays(end, 1))], [false, true, true, false, false], p.id);
  }
});

test('다섯 단계를 한국어와 영어로 그린다: 제목 하나, 편 단계 하나, 빈 값과 섞인 말 없음', () => {
  for (const program of REAL) {
    const [start, end] = program.applyRounds.at(-1), days = [start, addDays(end, 2), program.afterApply.starts];
    for (const lang of ['ko', 'en']) for (const day of days) for (const profile of [undefined, applied(program, start)]) for (const step of [undefined, ...STEPS, '']) {
      const html = renderPrep(view(program, day, { lang, step, ...(profile ? { profile } : {}) })), where = `${program.id} ${lang} ${day} ${step}`;
      assert.equal([...html.matchAll(/<h1 /g)].length, 1, where);
      assert.deepEqual([...html.matchAll(/data-action="prepStep" data-id="([a-z]+)"/g)].map((m) => m[1]), STEPS, where);
      assert.equal([...html.matchAll(/aria-expanded="true"/g)].length, step === '' ? 0 : 1, where);
      if (step) assert.match(html, new RegExp(`id="pv-${step}" aria-expanded="true"`), where);
      assert.doesNotMatch(textOf(html), /undefined|null|NaN|\[object/, where);
      assert.doesNotMatch(html, /style="/, where);
      const ids = [...html.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
      assert.equal(new Set(ids).size, ids.length, where);
      // 영어 화면의 한국어는 서류의 한국어 이름과 원문을 그대로 옮긴 「 」 안의 말뿐이다.
      if (lang === 'en') assert.doesNotMatch(textOf(html.replace(/<small class="sx-doc-ko" lang="ko">.*?<\/small>|「[^」]*」/g, '')), /[가-힣]/, where);
    }
  }
});

test('면접 연습은 면접이 남은 과정의 합격 발표 단계에만 있다', () => {
  for (const program of REAL) {
    const r = program.afterApply.rounds.at(-1), open = (day) => /data-action="interviewOpen"/.test(renderPrep(view(program, day, { profile: applied(program, r.round), step: 'result' })));
    assert.equal(open(r.round), Object.hasOwn(INTERVIEW_PROGRAMS, program.id), program.id);
    assert.equal(open(addDays(r.result, 1)), false, program.id);
  }
});

// 인증만 낡은 날을 실제 자료의 날짜 순서(요강 확인일 > 인증 확인일)에 기대지 않고 만든다: 과정 요강 확인일을 원서 · 서류 · 비자 요강 가운데
// 가장 이른 날로 두고, 인증 확인일을 그 하루 앞으로 둔 복제 과정(예: 요강 2026-12-05, 인증 2026-12-04). 자료를 같은 날로 갱신해도 깨지지 않는다.
function accEarlier(program) {
  const guideDay = [program.checkedAt, PROGRAM_DOCS[program.id].checkedAt, VISA_DOCS[visaFor(program)].checkedAt].sort()[0];
  const accDay = addDays(guideDay, -1);
  return { program: { ...program, checkedAt: guideDay, accreditation: { ...program.accreditation, checkedAt: accDay } }, guideDay, accDay };
}

test('비자: 인증 결과로 푼 서류의 근거(교육부 · 법무부 발표)를 출처에 두고, 인증 확인일이 90일을 넘으면 따로 알린다', () => {
  const real = REAL.find((x) => x.id === 'jbnu-ug');
  const { program, guideDay, accDay } = accEarlier(real);
  assert.ok(accDay < guideDay && program.accreditation.checkedAt === accDay && program.checkedAt === guideDay, '복제 과정의 날짜');
  const v = (day, extra = {}) => view(program, day, { programs: [program], ...extra });
  const html = renderPrep(v(program.applyRounds[0][0]));
  assert.ok(html.includes(`href="${program.accreditation.source.url}"`), '인증 발표가 출처 목록에 있다');
  assert.doesNotMatch(textOf(html), /대학 인증 결과도 그사이/);
  // 인증 확인일 + 90일째까지는 조용하고, 그다음 날 인증 말이 붙는다.
  assert.doesNotMatch(textOf(renderPrep(v(addDays(accDay, 90)))), /대학 인증 결과/);
  const ACC_ONLY = /대학 인증 결과를 확인한 지 90일이 지났어요\. 그사이 새 결과가 나왔을 수 있어서, 인증 결과로 낸 비자 서류의 결론은 KVAC에 다시 물어보세요\./;
  const GUIDE = /확인한 지 90일이 지난 안내가 있어요|날짜와 서류는 아래 원문에서 다시 확인하세요/;
  const accDay91 = addDays(accDay, 91);
  const accOnly = textOf(renderPrep(v(accDay91)));
  assert.match(accOnly, ACC_ONLY, '인증만 낡으면 인증 말만 띄운다');
  assert.doesNotMatch(accOnly, GUIDE, '요강이 새것이면 날짜 · 서류를 다시 확인하라고 하지 않는다');
  // 요강도 낡으면 두 말을 함께 띄운다.
  const both = textOf(renderPrep(v(addDays(guideDay, 91))));
  assert.match(both, /확인한 지 90일이 지난 안내가 있어요\. 날짜와 서류는 아래 원문에서 다시 확인하세요\. 대학 인증 결과도 그사이 새로 나왔을 수 있어서, 인증 결과로 낸 비자 서류의 결론은 KVAC에 다시 물어보세요\./);
  // 비자를 몽골에서 신청하지 않으면(그 밖의 나라: visaGuide가 null) 인증으로 푼 비자 서류가 없으니 인증 말도, 요강 만료 경고도 없다.
  for (const admission of [{ nationality: 'other', visaApplicationCountry: 'other' }, { nationality: 'KZ', visaApplicationCountry: 'KZ' }, { nationality: 'MN', visaApplicationCountry: 'other' }]) {
    const other = renderPrep(v(accDay91, { admission }));
    assert.doesNotMatch(textOf(other), /대학 인증 결과/, JSON.stringify(admission));
    assert.doesNotMatch(textOf(other), GUIDE, '인증만 낡았을 때 원서 날짜 · 서류 만료 경고가 뜨지 않는다: ' + JSON.stringify(admission));
    assert.doesNotMatch(other, /class="sx-note is-box"/, JSON.stringify(admission));
  }
  // 인증 확인일과 요강 확인일이 같은 날이면(자료를 함께 갱신) 인증만 낡는 날은 없고, 91일째에는 두 말이 함께 뜬다.
  const same = { ...program, accreditation: { ...program.accreditation, checkedAt: guideDay } };
  const sameText = textOf(renderPrep(view(same, addDays(guideDay, 91), { programs: [same] })));
  assert.match(sameText, GUIDE);
  assert.match(sameText, /대학 인증 결과도 그사이 새로 나왔을 수 있어서/);
  assert.doesNotMatch(textOf(renderPrep(view(same, addDays(guideDay, 90), { programs: [same] }))), /90일이 지난|대학 인증 결과/);
});

test('계획: 인증 만료는 원서 · 서류 요강의 stale을 바꾸지 않고, 비자 안내에만 accreditationStale로 따로 둔다', () => {
  const { program, accDay } = accEarlier(REAL.find((x) => x.id === 'jbnu-ug'));
  const base = { programId: program.id, targetTerm: program.intake, asOf: addDays(accDay, 91), programs: [program] };
  const mn = buildAdmissionPlan({ ...base, visaApplicationCountry: 'MN', nationality: 'MN' });
  for (const g of [mn.applicationGuide, mn.documentGuide]) assert.deepEqual([g.stale, g.accreditationStale], [false, false]);
  assert.deepEqual([mn.visaGuide.stale, mn.visaGuide.accreditationStale], [false, true]);
  const other = buildAdmissionPlan({ ...base, visaApplicationCountry: 'other', nationality: 'other' });
  assert.equal(other.visaGuide, null);
  for (const g of [other.applicationGuide, other.documentGuide]) assert.deepEqual([g.stale, g.accreditationStale], [false, false], '그 밖의 나라: 인증 만료가 요강을 낡게 하지 않는다');
  const fresh = buildAdmissionPlan({ ...base, asOf: addDays(accDay, 90), visaApplicationCountry: 'MN', nationality: 'MN' });
  assert.equal(fresh.visaGuide.accreditationStale, false, '90일째는 아직 새것');
  // programs를 주지 않으면 공개 자료(PROGRAMS)를 읽는다: 실제 과정의 인증 확인일 + 91일째에 비자 안내의 인증 만료가 선다.
  const real = REAL.find((x) => x.id === 'jbnu-ug');
  const pub = buildAdmissionPlan({ programId: real.id, targetTerm: real.intake, asOf: addDays(real.accreditation.checkedAt, 91), visaApplicationCountry: 'MN', nationality: 'MN' });
  assert.equal(pub.visaGuide.accreditationStale, true);
});

test('비자: 몽골 학생 안내는 지금 단계가 아니면 접어 두고, 다른 나라를 고르면 확인할 곳을 알린다', () => {
  const program = REAL.find((x) => x.level !== 'language'), day = program.applyRounds[0][0];
  const html = renderPrep(view(program, day, { step: 'visa' }));
  assert.match(textOf(html), /몽골에서 신청하는 몽골 학생에게 맞는 안내예요/);
  assert.match(html, /data-fold="prep-visa"><summary class="jb-more">비자 서류 \d+개/);
  const last = program.afterApply, now = renderPrep(view(program, addDays(last.starts, -1), { profile: applied(program, last.rounds.find((r) => r.pay)?.round ?? last.rounds[0].round), step: 'visa' }));
  assert.match(now, /class="pv-doc"/);
  const away = renderPrep(view(program, day, { step: 'visa', admission: { nationality: 'KZ', visaApplicationCountry: 'KZ' } }));
  assert.match(textOf(away), /신청하는 나라의 한국 대사관이나 비자신청센터에서 확인해 주세요/);
  assert.doesNotMatch(away, /몽골에서 신청하는/);
});

test('요강이 없는 학기, 아직 고르지 않은 학생', () => {
  const program = REAL[0], next = `${Number(program.intake.slice(0, 4)) + 1}${program.intake.slice(4)}`;
  const none = renderPrep(view(program, program.applyRounds[0][0], { admission: { ...MN, targetTerm: next } }));
  assert.match(textOf(none), /이 학기 모집요강은 아직 확인하지 못했어요/);
  assert.match(none, /data-page="path"/);
  assert.doesNotMatch(none, /prepStep/);
  assert.equal(renderPrep({ ...view(program, program.applyRounds[0][0]), profile: createProfile() }), '');
  for (const lang of ['ko', 'en']) assert.match(renderPrepStart({ lang }), /data-action="nav" data-page="univ"/);
});
