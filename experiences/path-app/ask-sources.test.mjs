import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildAskSources, allAskSources, askSourceText, askSourceIndex, programDates, scholarshipLine, ASK_KINDS } from './ask-sources.mjs';
import { ASK_HELP, HELP_CONTACT } from './ask-help.mjs';
import { RULES, PROGRAMS, programsFor } from './study-data.mjs';
import { PROGRAM_DOCS, VISA_DOCS } from './docs-data.mjs';
import { POSTS } from './channel-data.mjs';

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

test('확인한 지 90일이 지나면 빼서 stale에 둔다. 도움말은 늘 싣는다', () => {
  assert.deepEqual(built.stale, []);
  assert.equal(items.length, allAskSources().length);
  // 확인일은 하루 두 번 오른다(2026-11-27 PATH 자료갱신). 경계는 고정 날짜가 아니라 지금 자료의 확인일에서 센다(study-data staleItems와 같은 셈).
  const dated = allAskSources().filter((i) => i.checked);
  const at = (d, days, ms = 0) => new Date(Date.parse(d + 'T00:00:00Z') + days * 86400000 + ms);
  const checks = dated.map((i) => i.checked).sort();
  const oldest = checks[0], newest = checks[checks.length - 1];
  assert.deepEqual(buildAskSources(at(oldest, 90)).stale, [], '꼭 90일째는 아직 남는다');
  const later = buildAskSources(at(oldest, 90, 60000));
  assert.deepEqual([...later.stale].sort(), dated.filter((i) => i.checked === oldest).map((i) => i.id).sort(), '가장 이른 확인일의 항목만 빠진다');
  assert.ok(dated.filter((i) => i.checked > oldest).every((i) => !later.stale.includes(i.id)), '하루라도 늦게 확인한 항목은 남는다');
  const far = buildAskSources(at(newest, 91));
  assert.deepEqual(far.items.map((i) => i.kind), ASK_HELP.map(() => 'help'));
  assert.equal(far.stale.length + far.items.length, allAskSources().length);
  assert.notEqual(far.version, built.version);
  // days를 바꿀 수 있다.
  const rule = dated.find((i) => i.id === 'rule-finance-d2-local');
  assert.ok(buildAskSources(at(rule.checked, 4), { days: 3 }).stale.includes('rule-finance-d2-local'));
  assert.ok(!buildAskSources(at(rule.checked, 3), { days: 3 }).stale.includes('rule-finance-d2-local'));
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
  assert.ok(allText(byId.get('prog-wku-lang-apply'), 'ko').includes('\n원서를 낸 뒤: 면접 2026-12-28부터 2026-12-31까지, 합격 발표 2027-01-04'), '차수가 하나면 차수를 말하지 않는다');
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

test('상담 자료: 실제 과정 개요에 교육국제화역량 인증 한 줄이 들어간다', () => {
  for (const id of ['jbnu-ug', 'wku-lang']) assert.match(allText(byId.get('prog-' + id), 'ko'), /교육부와 법무부가 인증한 대학이에요\(2025년 평가, (학위|어학연수)과정\)/, id);
});
