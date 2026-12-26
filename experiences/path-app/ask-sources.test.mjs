import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildAskSources, allAskSources, askSourceText, askSourceIndex, askSourceStale, programDates, scholarshipLine, visaDocItems, ASK_KINDS } from './ask-sources.mjs';
import { ASK_HELP, HELP_CONTACT } from './ask-help.mjs';
import { RULES, PROGRAMS, programsFor, staleItems, rulesAt, proofRule, accreditationStale } from './study-data.mjs';
import { PROGRAM_DOCS, VISA_DOCS, visaFor, visaDocsFor } from './docs-data.mjs';
import { POSTS, isStalePost } from './channel-data.mjs';

const addDay = (day, n) => new Date(Date.parse(day + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);

const NOW = new Date('2026-11-27T12:00:00+09:00');
const built = buildAskSources(NOW);
const items = built.items;
const byId = askSourceIndex(items);
const isDate = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v + 'T00:00:00Z'));
const isPair = (v) => v && typeof v === 'object' && typeof v.ko === 'string' && v.ko.trim() && typeof v.en === 'string' && v.en.trim();
const KEYS = ['id', 'kind', 'title', 'lines', 'source', 'checked', 'program', 'dates', 'screen', 'ask', 'unclear'];
const SCREEN_RE = /^(univDetail|post|path)\/[a-z0-9][a-z0-9-]*$|^(path|profile|help)$/;
const allText = (it, lang) => it.lines[lang].join('\n');

test('항목 id는 겹치지 않고 원 자료의 id를 살린다', () => {
  const all = allAskSources();
  assert.equal(new Set(all.map((i) => i.id)).size, all.length);
  for (const r of RULES) assert.ok(byId.has('rule-' + r.id), r.id);
  for (const p of programsFor(PROGRAMS, true)) for (const s of ['', '-costs', '-scholarship', '-apply']) assert.ok(byId.has('prog-' + p.id + s), p.id + s);
  for (const pd of Object.values(PROGRAM_DOCS)) { assert.ok(byId.has(pd.id)); for (const d of pd.docs) assert.ok(byId.has('doc-' + d.id), d.id); }
  for (const vd of Object.values(VISA_DOCS)) { assert.ok(byId.has(vd.id)); for (const d of vd.docs) assert.ok(byId.has('doc-' + d.id), d.id); }
  for (const p of POSTS) assert.ok(byId.has('post-' + p.id), p.id);
  for (const h of ASK_HELP) assert.ok(byId.has(h.id), h.id);
});

test('모든 항목이 정한 꼴을 지킨다', () => {
  const programIds = new Set(programsFor(PROGRAMS, true).map((p) => p.id));
  for (const it of allAskSources()) {
    assert.deepEqual(Object.keys(it), KEYS, it.id);
    assert.ok(typeof it.id === 'string' && /^[a-z0-9][a-z0-9-]*$/.test(it.id), it.id);
    assert.ok(ASK_KINDS.includes(it.kind), it.id);
    assert.ok(isPair(it.title), it.id);
    assert.ok(Array.isArray(it.lines.ko) && it.lines.ko.length > 0 && it.lines.ko.every((l) => typeof l === 'string' && l.trim()), it.id);
    assert.ok(Array.isArray(it.lines.en) && it.lines.en.length === it.lines.ko.length && it.lines.en.every((l) => typeof l === 'string' && l.trim()), it.id);
    assert.ok(it.source === null || new URL(it.source).protocol === 'https:', it.id);
    assert.ok(it.checked === null || isDate(it.checked), it.id);
    assert.ok(it.program === null || programIds.has(it.program), it.id);
    assert.ok(Array.isArray(it.dates) && it.dates.every((d) => isDate(d.date) && isPair(d.label)), it.id);
    assert.ok(it.screen === null || SCREEN_RE.test(it.screen), it.id + ' ' + it.screen);
    assert.ok(it.ask === null || isPair(it.ask), it.id);
    assert.equal(typeof it.unclear, 'boolean', it.id);
    // 도움말 말고는 공식 출처와 확인한 날이 있다.
    if (it.kind !== 'help') { assert.ok(it.source, it.id); assert.ok(it.checked, it.id); } else assert.equal(it.source, null);
  }
});

test('화면 자리는 실제로 있는 과정 · 글을 가리킨다', () => {
  const postIds = new Set(POSTS.map((p) => p.id)), programIds = new Set(programsFor(PROGRAMS, true).map((p) => p.id));
  for (const it of items) {
    const [page, id] = (it.screen || '').split('/');
    if (page === 'post') assert.ok(postIds.has(id), it.id);
    if (page === 'univDetail' || (page === 'path' && id)) assert.ok(programIds.has(id), it.id);
  }
  assert.equal(byId.get('rule-finance-d2-local').screen, 'post/visa-funds-proof');
  assert.equal(byId.get('help-delete-study-data').screen, 'profile');
});

test('예시 과정은 싣지 않는다', () => {
  const examples = PROGRAMS.filter((p) => p.example).map((p) => p.id);
  assert.ok(examples.length > 0);
  for (const it of allAskSources()) {
    assert.ok(!examples.includes(it.program), it.id);
    for (const ex of examples) assert.ok(!it.id.includes(ex), it.id);
  }
  assert.ok(!askSourceText(items, 'ko').includes('예시대학'));
});

// 시각 짓기: 한국 날짜 d의 00:00 KST에서 n일 + ms 뒤.
const H = 3600000;
const kstAt = (d, n, ms = 0) => new Date(Date.parse(d + 'T00:00:00+09:00') + n * 86400000 + ms);
/** 경계 시각들: 확인일 + 90일째 00:00 · 09:00(UTC 셈의 정확히 90일) · 09:00:00.001 · 09:01 KST, 23:59:59 KST, 91일째 00:00 KST. */
const edges = (d) => [kstAt(d, 90), kstAt(d, 90, 9 * H), kstAt(d, 90, 9 * H + 1), kstAt(d, 90, 9 * H + 60000), kstAt(d, 91, -1000), kstAt(d, 91)];

/**
 * 비자 서류 줄의 기대값(근거 묶음 코드를 쓰지 않고 화면 셈으로 따로 낸다).
 *  비자 서류 확인일은 isStalePost(한국 날짜, path-ui와 같다)로 낡는다.
 *  우수 인증 물음이 걸린 줄(d.top)이 그 줄을 만든 묶음의 인증 결과로 풀렸을 때만 그 과정(들)의 accreditationStale로도 낡는다.
 *  인증 결과가 섞이면 공통 줄은 인증 값 없이(accreditation: null) 지어지므로 인증 만료에 묶이지 않고, 과정마다 푼 줄만 묶인다.
 */
function expectedVisaStale(id, programId, programs, now) {
  const key = Object.keys(VISA_DOCS).find((k) => VISA_DOCS[k].id === id || VISA_DOCS[k].docs.some((d) => id === 'doc-' + d.id || id.startsWith('doc-' + d.id + '-')));
  if (!key) return null;
  const vd = VISA_DOCS[key];
  if (isStalePost(vd, now, 90)) return true;
  const d = vd.docs.find((x) => id === 'doc-' + x.id || (programId && id === 'doc-' + x.id + '-' + programId));
  if (!d || !d.top) return false;
  const own = programs.filter((p) => visaFor(p) === key);
  const mixed = new Set(own.map((p) => JSON.stringify([p.accreditation?.status ?? null, p.accreditation?.round ?? null]))).size > 1;
  const makers = programId ? own.filter((p) => p.id === programId) : mixed ? [] : own;
  const byAcc = makers.length > 0 && !!visaDocsFor(makers[0]).accreditation;
  return byAcc && makers.some((p) => accreditationStale(p.accreditation, now, 90));
}

/**
 * 화면 · 데이터 모듈의 셈으로 따로 낸 기대값(근거 묶음 코드를 쓰지 않는다).
 * 규칙(staleItems · rulesAt) · 과정 · 인증(accreditationStale) · 서류 · 채널 글(isStalePost) 모두 한국 날짜 셈으로 통일됐다.
 */
function expectedStale(now) {
  const real = programsFor(PROGRAMS, true);
  const si = staleItems(RULES, real, now, 90);
  const has = (type, id) => si.some((x) => x.type === type && x.id === id);
  const progDocsOf = (id) => Object.values(PROGRAM_DOCS).find((pd) => pd.id === id || pd.docs.some((d) => id === 'doc-' + d.id));
  const out = new Set();
  for (const it of allAskSources()) {
    let old;
    const accP = real.find((p) => it.id === 'prog-' + p.id + '-accreditation');
    const prog = it.id.startsWith('prog-') ? real.find((p) => it.id === 'prog-' + p.id || it.id.startsWith('prog-' + p.id + '-')) : null;
    const visa = expectedVisaStale(it.id, it.program, real, now);
    const pd = progDocsOf(it.id);
    if (it.kind === 'rule') old = has('rule', it.id.slice(5));
    else if (accP) old = accreditationStale(accP.accreditation, now, 90);
    else if (prog) old = isStalePost(prog, now, 90);
    else if (it.id === 'help-programs') old = real.some((p) => isStalePost(p, now, 90));
    else if (it.id.startsWith('post-')) old = isStalePost(POSTS.find((p) => 'post-' + p.id === it.id), now, 90);
    else if (visa !== null) old = visa;
    else if (pd) old = isStalePost(pd, now, 90);
    else { assert.equal(it.kind, 'help', '기대값을 정하지 못한 항목 ' + it.id); old = it.checked !== null && accreditationStale({ checkedAt: it.checked }, now, 90); }
    if (old) out.add(it.id);
  }
  return [...out].sort();
}

test('확인한 지 90일이 지나면 빼서 stale에 둔다. 도움말은 늘 싣는다', () => {
  assert.deepEqual(built.stale, []);
  assert.equal(items.length, allAskSources().length);
  // 확인일은 하루 두 번 오른다(2026-11-27 PATH 자료갱신). 경계는 고정 날짜가 아니라 지금 자료의 확인일에서 센다.
  const dated = allAskSources().filter((i) => i.checked);
  const checks = [...new Set(dated.map((i) => i.checked))].sort();
  // 모든 확인일의 경계 시각에서 study-data · channel-data 셈(staleItems · accreditationStale · isStalePost)과 한 항목도, 1ms도 어긋나지 않는다.
  for (const d of checks) for (const when of edges(d)) {
    assert.deepEqual([...buildAskSources(when).stale].sort(), expectedStale(when), when.toISOString());
  }
  // 한국 날짜 셈(통일): 확인일 + 90일째 23:59:59 KST까지 남고, 91일째 00:00 KST부터 빠진다.
  const rule = dated.find((i) => i.id === 'rule-finance-d2-local');
  assert.ok(!buildAskSources(kstAt(rule.checked, 90, 23 * H + 59 * 60000 + 59000)).stale.includes(rule.id));
  assert.ok(buildAskSources(kstAt(rule.checked, 91)).stale.includes(rule.id));
  const far = buildAskSources(kstAt(checks.at(-1), 91));
  assert.deepEqual(far.items.map((i) => i.kind), ASK_HELP.map(() => 'help'));
  assert.equal(far.stale.length + far.items.length, allAskSources().length);
  assert.notEqual(far.version, built.version);
  // days를 바꿀 수 있다.
  assert.ok(buildAskSources(kstAt(rule.checked, 4), { days: 3 }).stale.includes('rule-finance-d2-local'));
  assert.ok(!buildAskSources(kstAt(rule.checked, 3), { days: 3 }).stale.includes('rule-finance-d2-local'));
});

test('회귀: 과정 요강 항목은 준비 탭 · 대학 소식 글(isStalePost, 한국 날짜)과 같은 때 빠진다', () => {
  const p = programsFor(PROGRAMS, true).find((x) => x.id === 'jbnu-ug');
  const progIds = ['prog-jbnu-ug', 'prog-jbnu-ug-costs', 'prog-jbnu-ug-scholarship', 'prog-jbnu-ug-apply'];
  const at12 = kstAt(p.checkedAt, 90, 12 * H);
  const at91 = kstAt(p.checkedAt, 91);
  assert.equal(isStalePost(p, at12, 90), false);
  const s12 = buildAskSources(at12).stale;
  for (const id of progIds) assert.equal(s12.includes(id), false, '90일째 12:00 KST에는 남는다: ' + id);
  assert.equal(isStalePost(p, at91, 90), true);
  const s91 = buildAskSources(at91).stale;
  for (const id of progIds) assert.equal(s91.includes(id), true, '91일째 00:00 KST에는 빠진다: ' + id);
  // 만료 메타가 없는 복제 객체는 조용히 UTC로 떨어지지 않고 오류를 낸다
  const cloned = JSON.parse(JSON.stringify(allAskSources().find((x) => x.id === 'prog-jbnu-ug')));
  assert.throws(() => askSourceStale(cloned, at12), /missing expiry metadata/);
});

test('회귀: 비자 규칙과 같은 출처의 채널 글은 모두 한국 날짜 셈(rulesAt · proofRule · isStalePost · buildAskSources)으로 같은 때 빠진다', () => {
  const r = RULES.find((x) => x.id === 'finance-proof-mn-d2');
  const w = RULES.find((x) => x.id === 'finance-topik4-waiver');
  const p = POSTS.find((x) => x.id === 'visa-funds-proof');
  const check = (when) => [
    proofRule(rulesAt(RULES, when), 'D-2')?.id ?? null,
    !buildAskSources(when).stale.includes('rule-' + r.id)
  ];
  assert.deepEqual(check(kstAt(r.checkedAt, 90, 9 * H + 60000)), [r.id, true], '90일째 09:01 KST: 양쪽 모두 남는다');
  assert.deepEqual(check(kstAt(r.checkedAt, 91, -1000)), [r.id, true], '90일째 23:59:59 KST: 양쪽 모두 남는다');
  assert.deepEqual(check(kstAt(r.checkedAt, 91)), [null, false], '91일째 00:00 KST: 양쪽 모두 빠진다');
  if (w && p && w.checkedAt === p.checkedAt) {
    const at0901 = kstAt(w.checkedAt, 90, 9 * H + 60000);
    const at91 = kstAt(w.checkedAt, 91);
    const s0901 = buildAskSources(at0901).stale;
    const s91 = buildAskSources(at91).stale;
    assert.deepEqual([s0901.includes('rule-' + w.id), s0901.includes('post-' + p.id), isStalePost(p, at0901, 90)], [false, false, false], '90일째 09:01 KST: 규칙과 채널 글이 함께 남는다');
    assert.deepEqual([s91.includes('rule-' + w.id), s91.includes('post-' + p.id), isStalePost(p, at91, 90)], [true, true, true], '91일째 00:00 KST: 규칙과 채널 글이 함께 빠진다');
  }
});

test('askSourceText와 version은 같은 입력에 같은 값이다', () => {
  const again = buildAskSources(NOW);
  assert.equal(again.version, built.version);
  assert.match(built.version, /^[0-9a-f]{8}$/);
  assert.equal(askSourceText(items, 'ko'), askSourceText(again.items, 'ko'));
  assert.equal(askSourceText(items, 'en'), askSourceText(again.items, 'en'));
  const one = [byId.get('rule-finance-d2-local')];
  const ko = askSourceText(one, 'mn'), en = askSourceText(one, 'en');
  assert.ok(ko.startsWith('[rule-finance-d2-local]\n'));
  // 한 언어만 싣는다: 한국어 · 몽골어 질문은 한국어 줄, 영어 질문은 영어 줄.
  assert.ok(/[가-힣]/.test(ko) && !/[A-Za-z]{6,} [A-Za-z]{4,} [A-Za-z]{4,}/.test(ko.replace(/https?:\S+/g, '')));
  assert.ok(!/[가-힣]/.test(en));
  // ask가 있으면 물을 곳을 싣는다.
  assert.ok(askSourceText([byId.get('docs-wku-ug')], 'ko').includes('ask: 원광대 국제교류과'));
  assert.throws(() => { items[0].lines.ko.push('x'); });
});

test('programDates: 그 과정의 오늘 이후 날, 오름차순, 중복 없음', () => {
  assert.deepEqual(programDates(items, 'jj-ug', NOW), ['2026-12-01', '2026-12-11', '2026-12-18', '2027-01-04', '2027-01-13', '2027-01-15']);
  // 전북대 학부: 원서는 끝났고, 오늘(11-27) 마감인 2차 서류와 원본 제출이 남는다.
  assert.deepEqual(programDates(items, 'jbnu-ug', NOW), ['2026-11-27', '2027-02-19']);
  assert.deepEqual(programDates(items, 'jbnu-ug', new Date('2026-11-28T00:00:00+09:00')), ['2027-02-19']);
  assert.deepEqual(programDates(items, 'example-a-ug', NOW), []);
  for (const p of programsFor(PROGRAMS, true)) {
    const d = programDates(items, p.id, new Date('2026-01-01T00:00:00Z'));
    assert.deepEqual(d, [...new Set(d)].sort(), p.id);
  }
});

test('원 자료의 숫자가 lines에 그대로 있다', () => {
  // 재정 금액
  assert.ok(allText(byId.get('rule-finance-d2-local'), 'ko').includes('16,000,000원'));
  assert.ok(allText(byId.get('rule-finance-d2-local'), 'en').includes('₩16,000,000'));
  assert.ok(allText(byId.get('rule-finance-d4-metro'), 'ko').includes('10,000,000원(1,000만 원)'));
  const proof = byId.get('rule-finance-proof-mn-d2');
  assert.ok(allText(proof, 'ko').includes('14일') && allText(proof, 'ko').includes('30일'));
  // TOPIK 조건
  assert.ok(allText(byId.get('prog-jbnu-ug'), 'ko').includes('TOPIK 2급 이상'));
  assert.ok(allText(byId.get('prog-jbnu-ug'), 'en').includes('TOPIK level 2 or higher'));
  assert.ok(allText(byId.get('prog-wku-ug'), 'ko').includes('한국어 성적이 없어도 지원할 수 있어요'));
  assert.ok(allText(byId.get('rule-finance-topik4-waiver'), 'ko').includes('TOPIK 4급'));
  // 장학금 · 비용
  assert.ok(allText(byId.get('prog-jbnu-ug-scholarship'), 'ko').includes('820,500원'));
  assert.ok(allText(byId.get('prog-jj-ug-costs'), 'ko').includes('7,330,000원'));
  // 원서 날짜와 서류 기한
  const jbnu = PROGRAMS.find((p) => p.id === 'jbnu-ug');
  for (const [a, b] of jbnu.applyRounds) { assert.ok(allText(byId.get('prog-jbnu-ug-apply'), 'ko').includes(`${a}부터 ${b}까지`)); assert.ok(allText(byId.get('prog-jbnu-ug-apply'), 'en').includes(`${a} to ${b}`)); }
  assert.ok(allText(byId.get('docs-jbnu-ug'), 'ko').includes('2026-11-27'));
  // 채널 글의 점은 원문 그대로 실린다.
  for (const p of POSTS) for (const pt of p.points) { assert.ok(byId.get('post-' + p.id).lines.ko.includes(pt.ko)); assert.ok(byId.get('post-' + p.id).lines.en.includes(pt.en)); }
  // 서류 원문(note)도 그대로 실린다(비자 서류는 뒤에 인증 결과로 푼 문장이 이어질 수 있다).
  for (const set of [...Object.values(PROGRAM_DOCS), ...Object.values(VISA_DOCS)]) for (const d of set.docs) if (d.note) assert.ok(byId.get('doc-' + d.id).lines.ko.some((l) => l.startsWith(d.note.ko)), d.id);
  // 원서를 낸 뒤의 일정도 차수마다 그대로 실린다.
  const wku = allText(byId.get('prog-wku-ug-apply'), 'ko');
  assert.ok(wku.includes('2차에 원서를 낸 뒤: 면접 2027-01-08, 합격 발표 2027-01-15, 등록금 2027-01-25부터 2027-01-27까지, 표준입학허가서 2027-01-29.'));
  assert.ok(wku.includes('수업 시작: 2027-03-02.') && wku.includes('등록금: 이 기간에 내지 않으면 합격이 취소돼요.'));
  assert.ok(allText(byId.get('prog-wku-lang-apply'), 'ko').includes('\n원서를 낸 뒤: 면접 2026-12-30부터 2026-12-31까지, 합격 발표 2027-01-05'), '차수가 하나면 차수를 말하지 않는다');
  assert.ok(allText(byId.get('prog-jbnu-ug-apply'), 'en').includes('After applying in round 2: interview 2026-12-17 to 2026-12-18, results 2027-01-06.'), '요강에 날짜가 없는 등록금은 빼고 글로만 알린다');
});

test('학생이 물어봐야 하는 항목은 unclear다', () => {
  assert.equal(byId.get('doc-jbnu-ug-grad').unclear, true);
  assert.equal(byId.get('doc-jbnu-ug-passport').unclear, false);
  assert.equal(byId.get('docs-jbnu-ug').unclear, true);
  assert.equal(byId.get('doc-visa-d2-sponsor').unclear, true);
  assert.ok(allText(byId.get('doc-visa-d2-sponsor'), 'ko').includes('KVAC에 물어볼 것: KVAC 누리집에는 재정능력 총액이 97만 원'));
  for (const it of items) if (it.unclear) assert.ok(/대학에 물어볼 것: |KVAC에 물어볼 것: /.test(allText(it, 'ko')), it.id);
});

test('비자 서류: PATH에 있는 대학의 인증 결과로 「우수 인증 대학은 해당되지 않음」 물음을 풀어 준다', () => {
  for (const [id, course] of [['doc-visa-d2-deposit', '학위과정'], ['doc-visa-d4-deposit', '어학연수과정']]) {
    const text = allText(byId.get(id), 'ko');
    assert.equal(byId.get(id).unclear, false, id);
    assert.match(text, new RegExp(`PATH에서 이 비자로 가는 대학은 모두 2025년 평가에서 ${course} 인증 대학이지만 우수 인증 대학은 아니라서 이 서류를 내야 해요`), id);
    assert.doesNotMatch(text, /이 대학은|해당되지 않음|우수인증대학 제외/, id);
    assert.match(allText(byId.get(id), 'en'), /Every university in PATH for this visa is certified for its/, id);
  }
});

test('공식 근거는 실제 대학의 첫 학기 장학금과 그 적용 기간을 두 언어로 전한다', () => {
  for (const [id, level, expected] of [
    ['jbnu-ug', 5, '820,500'], ['wku-ug', 5, '3,248,000'], ['jj-ug', 0, '1,466,000']
  ]) {
    const item = byId.get('prog-' + id + '-scholarship');
    const ko = item.lines.ko.find(line => line.startsWith(level ? 'TOPIK ' + level + '급 이상' : '모든 신입생'));
    const en = item.lines.en.find(line => line.startsWith(level ? 'For students with TOPIK level ' + level : 'For all freshmen'));
    assert.ok(ko.includes('첫해 장학금은 ' + expected + '원') && ko.includes('첫 학기 금액만'), id);
    assert.ok(en.includes('first-year scholarship is ₩' + expected) && en.includes('first semester'), id);
  }
});

const twoSemesters = { ...PROGRAMS.find(p => p.id === 'wku-ug'), scholarshipTerms: 2 };
for (const [label, step, expected, koBasis, enBasis] of [
  ['학기당 정액', { won: 500000 }, '1,000,000', '학기당 500,000원', '₩500,000 per semester for the first 2 semesters'],
  ['연간 정액', { won: 500000, period: 'perYear' }, '500,000', '연간 금액', 'annual amount'],
  ['한 번 지급', { won: 500000, period: 'oneTime' }, '500,000', '한 번 지급', 'one-time award'],
  ['학기마다 다른 등록금과 소수점 비율', { tuitionRate: 0.125 }, '797,375', '학기별 등록금의 12.5%', '12.5% of each semester’s tuition'],
  ['연간 등록금에 적용하는 비율', { tuitionRate: 0.125, period: 'perYear' }, '797,375', '연간 등록금의 12.5%', '12.5% of annual tuition']
]) {
  test('상담 장학금의 기간과 첫해 합계가 일치한다 (' + label + ')', () => {
    const line = scholarshipLine(twoSemesters, { topik: 4, ...step });
    assert.ok(line.ko.includes('첫해 장학금은 ' + expected + '원') && line.ko.includes(koBasis), line.ko);
    assert.ok(line.en.includes('first-year scholarship is ₩' + expected) && line.en.includes(enBasis), line.en);
  });
}

test('상담 금액도 학기별 원 단위 반올림과 등록금 상한을 적용한다', () => {
  const program = { ...twoSemesters, tuitionBySemester: [101, 101], costs: { ...twoSemesters.costs, tuition: 202 } };
  assert.match(scholarshipLine(program, { topik: 3, tuitionRate: 0.5 }).ko, /첫해 장학금은 102원/);
  assert.match(scholarshipLine(program, { topik: 3, tuitionRate: 0.5, period: 'perYear' }).ko, /첫해 장학금은 101원/);
  // 원광대 요강의 첫 학기는 3,248,000원, 다음 학기는 3,131,000원이다.
  assert.throws(() => scholarshipLine(twoSemesters, { topik: 4, won: 3131001 }), /exceeds semester tuition/);
  assert.match(scholarshipLine(twoSemesters, { topik: 4, won: 3131000 }).ko, /첫해 장학금은 6,262,000원/);
});

test('도움말이 가리키는 단추 이름과 문의처가 화면 글에 있다', () => {
  const src = ['app.mjs', 'consent-ui.mjs', 'account-ui.mjs', 'study-ui.mjs', 'path-ui.mjs'].map((f) => readFileSync(new URL('./' + f, import.meta.url), 'utf8')).join('\n');
  for (const label of ['계정의 유학 준비 자료 지우기', 'Delete study data from account', '이 탭의 PATH 데이터 지우기', 'Clear PATH data in this tab', '이 탭에만 두기', '조건 모두 지우기', '이 과정으로 준비하기', '서류 점검', '몽골어 서류의 번역 초안 만들기', '다시 로그인해야 합니다', 'SYNK ID 중앙 로그인 화면', '이 화면에서는 계정을 삭제할 수 없습니다', HELP_CONTACT]) assert.ok(src.includes(label), label);
  const help = askSourceText(items.filter((i) => i.kind === 'help'), 'ko');
  assert.ok(help.includes(HELP_CONTACT));
  assert.ok(help.includes('AI의 안내예요. 대학이나 KVAC의 확인이 아니에요.'));
  assert.ok(help.includes('입학이나 비자'));
});

test('근거 묶음은 node: 내장 모듈을 가져오지 않는다', () => {
  for (const f of ['ask-sources.mjs', 'ask-help.mjs']) {
    const s = readFileSync(new URL('./' + f, import.meta.url), 'utf8');
    assert.ok(!/from\s+['"]node:|require\(/.test(s), f);
  }
});

test('날 종류: 접수 시작 · 마감 · 서류 기한을 가르고, 넘김 요약 기한은 마감과 서류 기한만', async () => {
  const { DEADLINE_KINDS, DATE_KINDS } = await import('./ask-sources.mjs');
  for (const it of items) for (const d of it.dates) assert.ok(DATE_KINDS.includes(d.kind), it.id + ' ' + d.date);
  const withOpen = items.find((it) => it.dates.some((d) => d.kind === 'open'));
  assert.ok(withOpen, '접수 시작 날이 있는 항목');
  const pid = withOpen.program;
  const all = programDates(items, pid, NOW), deadlines = programDates(items, pid, NOW, DEADLINE_KINDS);
  const opens = new Set(items.filter((it) => it.program === pid).flatMap((it) => it.dates.filter((d) => d.kind === 'open').map((d) => d.date)));
  assert.ok(deadlines.every((d) => all.includes(d)));
  assert.ok(deadlines.every((d) => !opens.has(d) || items.some((it) => it.program === pid && it.dates.some((x) => x.date === d && DEADLINE_KINDS.includes(x.kind)))));
});

test('비자 서류의 물을 곳은 KVAC 몽골이다', () => {
  const visa = items.filter((it) => it.kind === 'doc' && it.program === null);
  assert.ok(visa.length > 0);
  for (const it of visa) assert.match(it.ask.ko, /KVAC/, it.id);
});

test('과정 목록 도움말: 근거 묶음의 실제 과정 이름이 모두 들어 있다', () => {
  const it = byId.get('help-programs');
  assert.equal(it.kind, 'help');
  const progs = items.filter((x) => x.kind === 'program' && x.id.endsWith('-apply'));
  assert.ok(progs.length > 0);
  for (const pr of progs) assert.ok(it.lines.ko[0].includes(pr.title.ko.split(' · ')[0]), pr.id);
});

test('답에 그대로 보이는 한국어 줄은 앞말의 받침에 맞춰 「이에요」와 「예요」를 쓴다', () => {
  const wrong = [];
  for (const it of byId.values()) for (const line of it.lines.ko) for (const [word, last, end] of line.matchAll(/([가-힣])(이에요|예요)/g)) {
    if (((last.charCodeAt(0) - 0xac00) % 28 !== 0) !== (end === '이에요')) wrong.push(`${it.id}: ${word}`);
  }
  assert.deepEqual(wrong, []);
});

test('상담 자료: 실제 과정마다 교육국제화역량 인증 항목이 제 출처와 확인일로 따로 있다', () => {
  for (const p of programsFor(PROGRAMS, true)) {
    const it = byId.get('prog-' + p.id + '-accreditation');
    assert.ok(it, p.id);
    assert.match(allText(it, 'ko'), /교육부와 법무부가 인증한 대학이에요\(2025년 평가, (학위|어학연수)과정\)/, p.id);
    assert.equal(it.source, p.accreditation.source.url);
    assert.equal(it.checked, p.accreditation.checkedAt, '요강 확인일이 아니라 인증 결과를 확인한 날로 낡는다');
    assert.doesNotMatch(allText(byId.get('prog-' + p.id), 'ko'), /교육부와 법무부/, '과정 개요는 요강 확인일로 낡으니 인증 줄을 싣지 않는다');
  }
});

test('인증 결과를 확인한 지 90일이 넘으면 인증 항목과 인증으로 푼 비자 서류 줄만 근거에서 빠진다', () => {
  const real = programsFor(PROGRAMS, true);
  const old = (p, day) => ({ ...p, accreditation: { ...p.accreditation, checkedAt: day } });
  const rows = visaDocItems(real.map((p) => old(p, '2026-08-01')));
  const at = (d) => rows.find((r) => r.id === 'doc-' + d);
  for (const id of ['visa-d2-deposit', 'visa-d2-sponsor', 'visa-d2-essay', 'visa-d4-deposit', 'visa-d4-essay']) assert.equal(at(id).checked, '2026-08-01', id);
  for (const id of ['visa-d2-photo', 'visa-d4-tb']) assert.equal(at(id).checked, VISA_DOCS[id.startsWith('visa-d2') ? 'D-2' : 'D-4-1'].checkedAt, '인증과 상관없는 줄은 비자 서류 확인일 그대로');

  // 지금 자료: 인증 항목은 인증 확인일(한국 날짜 셈)로만 낡는다. 화면의 accreditationStale과 경계 시각마다 같다.
  for (const p of real) {
    const id = 'prog-' + p.id + '-accreditation';
    for (const when of [...edges(p.accreditation.checkedAt), ...edges(p.checkedAt)]) {
      assert.equal(buildAskSources(when).stale.includes(id), accreditationStale(p.accreditation, when, 90), id + ' ' + when.toISOString());
    }
    // 예: 확인일 + 90일째 09:01 KST(UTC 자정 셈이면 이미 빠지던 때)와 23:59:59 KST에는 남고, 91일째 00:00 KST에 빠진다.
    const d = p.accreditation.checkedAt;
    assert.ok(!buildAskSources(kstAt(d, 90, 9 * H + 60000)).stale.includes(id) && !buildAskSources(kstAt(d, 91, -1000)).stale.includes(id), id);
    assert.ok(buildAskSources(kstAt(d, 91)).stale.includes(id), id);
  }

  // 인증으로 푼 비자 서류 줄(doc-visa-d2-essay): 비자 서류 확인일(isStalePost)과 인증 확인일(accreditationStale) 가운데 하나라도 낡으면 빠진다. 둘 다 한국 날짜 셈이다.
  const d2 = real.filter((p) => visaFor(p) === 'D-2'), vdDay = VISA_DOCS['D-2'].checkedAt;
  const expectEssay = (when, progs) => isStalePost(VISA_DOCS['D-2'], when, 90) || progs.some((p) => accreditationStale(p.accreditation, when, 90));
  for (const when of [...edges(vdDay), ...d2.flatMap((p) => edges(p.accreditation.checkedAt))]) {
    assert.equal(buildAskSources(when).stale.includes('doc-visa-d2-essay'), expectEssay(when, d2), '지금 자료 ' + when.toISOString());
  }
  // 두 차례를 자료 날짜에 기대지 않고 합성 복제본으로 따로 본다.
  const essay = (progs) => visaDocItems(progs).find((r) => r.id === 'doc-visa-d2-essay');
  //  · 인증 확인일이 더 이르면(비자 서류 하루 앞): 인증 확인일 + 91일째 00:00 KST에 빠진다(그 전 09:01 · 23:59:59 KST에는 남는다).
  const accFirst = addDay(vdDay, -1), early = d2.map((p) => old(p, accFirst)), rowA = essay(early);
  assert.equal(rowA.checked, accFirst);
  for (const when of [...edges(accFirst), ...edges(vdDay)]) assert.equal(askSourceStale(rowA, when), expectEssay(when, early), '인증 먼저 ' + when.toISOString());
  assert.equal(askSourceStale(rowA, kstAt(accFirst, 90, 9 * H + 60000)), false);
  assert.equal(askSourceStale(rowA, kstAt(accFirst, 91)), true);
  //  · 인증 확인일이 더 늦으면: 비자 서류 확인일 + 91일째 00:00 KST에 빠진다(화면 isStalePost와 같은 때, 90일째 23:59:59 KST까지 남는다).
  const accLater = addDay(vdDay, 5), late = d2.map((p) => old(p, accLater)), rowB = essay(late);
  assert.equal(rowB.checked, vdDay);
  for (const when of [...edges(vdDay), ...edges(accLater)]) assert.equal(askSourceStale(rowB, when), expectEssay(when, late), '인증 나중 ' + when.toISOString());
  assert.equal(askSourceStale(rowB, kstAt(vdDay, 90, 9 * H + 60000)), false);
  assert.equal(askSourceStale(rowB, kstAt(vdDay, 91, -1000)), false);
  assert.equal(askSourceStale(rowB, kstAt(vdDay, 91)), true);
  //  · 인증과 상관없는 사진 줄은 인증 확인일과 상관없이 비자 서류 확인일(isStalePost)로만 낡는다.
  const photo = visaDocItems(early).find((r) => r.id === 'doc-visa-d2-photo');
  assert.equal(askSourceStale(photo, kstAt(accFirst, 91)), false);
  assert.equal(askSourceStale(photo, kstAt(vdDay, 90, 9 * H + 60000)), false);
  assert.equal(askSourceStale(photo, kstAt(vdDay, 91)), isStalePost(VISA_DOCS['D-2'], kstAt(vdDay, 91), 90));
  assert.equal(askSourceStale(photo, kstAt(vdDay, 91)), true);
});

test('회귀: 채널 글과 대학 서류는 화면 isStalePost와 같은 때(한국 날짜 셈)에 빠진다', () => {
  const post = POSTS.find((p) => p.id === 'topik-mn-2026-results'), docs = PROGRAM_DOCS['jbnu-ug'];
  for (const [src, id] of [[post, 'post-topik-mn-2026-results'], [docs, 'docs-jbnu-ug']]) {
    const d = src.checkedAt;
    if (d === '2026-12-05') {
      assert.equal(kstAt(d, 90, 9 * H + 60000).toISOString(), new Date('2027-03-05T09:01:00+09:00').toISOString());
      assert.equal(kstAt(d, 91).toISOString(), new Date('2027-03-06T00:00:00+09:00').toISOString());
    }
    const both = (when) => [isStalePost(src, when, 90), buildAskSources(when).stale.includes(id)];
    assert.deepEqual(both(kstAt(d, 90, 9 * H + 60000)), [false, false], id + ': 90일째 09:01 KST에는 양쪽 모두 남는다');
    assert.deepEqual(both(kstAt(d, 91, -1000)), [false, false], id + ': 90일째 23:59:59 KST에도 양쪽 모두 남는다');
    assert.deepEqual(both(kstAt(d, 91)), [true, true], id + ': 91일째 00:00 KST에 양쪽 모두 빠진다');
  }
});

test('회귀: 인증 결과가 섞이면 공통 비자 서류 줄은 인증 만료에 묶이지 않고, 과정마다 푼 줄만 묶인다', () => {
  const real = programsFor(PROGRAMS, true), vdDay = VISA_DOCS['D-2'].checkedAt;
  const accDay = addDay(vdDay, -30);
  // 전북대 학부만 우수 인증(top), 다른 D-2 과정은 인증(certified)으로 바꾸고, 인증 확인일을 비자 서류보다 30일 앞으로 둔다.
  const progs = real.map((p) => ({ ...p, accreditation: { ...p.accreditation, status: p.id === 'jbnu-ug' ? 'top' : 'certified', checkedAt: accDay } }));
  const rows = askSourceIndex(visaDocItems(progs));
  const common = rows.get('doc-visa-d2-essay'), mine = rows.get('doc-visa-d2-essay-jbnu-ug');
  assert.ok(common && mine);
  const when = kstAt(accDay, 91);
  assert.equal(accreditationStale({ checkedAt: accDay }, when, 90), true, '인증은 낡았다');
  assert.equal(isStalePost(VISA_DOCS['D-2'], when, 90), false, '비자 서류는 아직 새것이다');
  assert.equal(askSourceStale(common, when), false, '공통 줄(인증 값 없이 지음)은 남는다');
  assert.equal(askSourceStale(mine, when), true, '전북대 학부 줄은 인증 만료로 빠진다');
  assert.equal(common.checked, vdDay);
  assert.equal(askSourceStale(mine, kstAt(accDay, 91, -1000)), false);
  for (const [id, row] of rows) for (const w of [...edges(accDay), ...edges(vdDay)]) {
    const exp = expectedVisaStale(id, row.program, progs, w);
    if (exp !== null) assert.equal(askSourceStale(row, w), exp, id + ' ' + w.toISOString());
  }
});

test('비자 서류: 과정이 하나면 그 대학 이름으로, 인증 결과가 섞이면 공통 줄은 KVAC 물음을 두고 과정마다 푼 줄을 더한다', () => {
  const real = programsFor(PROGRAMS, true);
  const jbnu = real.find((p) => p.id === 'jbnu-ug'), wku = real.find((p) => p.id === 'wku-ug'), lang = real.find((p) => p.id === 'wku-lang');
  // 하나: 「PATH에서 … 모두」가 아니라 그 대학이 주어다(받침에 따라 은 · 는).
  const one = askSourceIndex(visaDocItems([jbnu]));
  assert.match(allText(one.get('doc-visa-d2-deposit'), 'ko'), /전북대학교는 2025년 평가에서 학위과정 인증 대학이지만 우수 인증 대학은 아니라서 이 서류를 내야 해요/);
  assert.match(allText(one.get('doc-visa-d2-deposit'), 'en'), /Jeonbuk National University is certified for its degree program/);
  assert.match(allText(askSourceIndex(visaDocItems([lang])).get('doc-visa-d4-essay'), 'ko'), /원광대학교 한국문화교육센터는 2025년 평가에서 어학연수과정 인증 대학이지만 우수 인증 대학은 아니라서, 전액 장학생이 아니면 이 서류를 내야 해요\.$/);
  // 섞임: 원광대만 우수 인증이라고 바꿔 본다.
  const top = { ...wku, accreditation: { ...wku.accreditation, status: 'top' } };
  const mixed = visaDocItems([jbnu, top]);
  const m = askSourceIndex(mixed);
  assert.equal(new Set(mixed.map((i) => i.id)).size, mixed.length, 'id가 겹치지 않는다');
  assert.equal(m.get('doc-visa-d2-deposit').unclear, true, '공통 줄은 KVAC 원문의 물음을 그대로 둔다');
  assert.match(allText(m.get('doc-visa-d2-deposit'), 'ko'), /KVAC에 물어볼 것: KVAC 누리집에 「우수 인증 대학은 해당되지 않음」/);
  const j = m.get('doc-visa-d2-deposit-jbnu-ug'), w = m.get('doc-visa-d2-deposit-wku-ug');
  assert.ok(j && w, '인증으로 갈리는 서류는 과정마다 푼 줄이 있다');
  assert.match(allText(j, 'ko'), /전북대학교는 2025년 평가에서 학위과정 인증 대학이지만 우수 인증 대학은 아니라서 이 서류를 내야 해요/);
  assert.match(allText(w, 'ko'), /원광대학교는 2025년 평가의 우수 인증 대학이라 KVAC 안내대로면 이 서류를 내지 않아요/);
  assert.deepEqual([j.program, j.screen, w.program, w.screen], ['jbnu-ug', 'path/jbnu-ug', 'wku-ug', 'path/wku-ug']);
  assert.match(allText(m.get('doc-visa-d2-essay-jbnu-ug'), 'ko'), /전액 장학생이 아니면 이 서류를 내야 해요\.$/);
  assert.ok(!m.has('doc-visa-d2-photo-jbnu-ug'), '인증과 상관없는 서류는 과정마다 되풀이하지 않는다');
  // 인증 값을 모르는 과정이 섞이면 그 과정은 푼 줄 없이 공통 줄(KVAC 물음)만 본다.
  const unknown = askSourceIndex(visaDocItems([jbnu, { ...wku, accreditation: null }]));
  assert.ok(unknown.has('doc-visa-d2-deposit-jbnu-ug') && !unknown.has('doc-visa-d2-deposit-wku-ug'));
});
