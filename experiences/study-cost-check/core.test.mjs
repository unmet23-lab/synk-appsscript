// node --test experiences/study-cost-check/core.test.mjs
// 먼저 sync-data.mjs로 정본을 복사한 뒤(바이트 일치 확인) 화면 규칙을 읽는다. 정본의 확인일이 매일 올라가도 시험이 스스로 깨지지 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { syncStudyData, verifyStudyData, sha256, FILES, SOURCE_DIR, OUT_DIR } from './sync-data.mjs';
import { SAY, WHY } from '../play-common/me/ask.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const readText = (rel) => fs.readFileSync(path.join(HERE, rel), 'utf8').replace(/\r\n/g, '\n');
const synced = syncStudyData();
const core = await import('./core.mjs');
const i18n = await import('./i18n.mjs');
const data = await import('./generated/study-data.mjs');
const { evaluate, fundChips, livePrograms, usableRules, costBreakdown, buildSummary, createStore, detectLang,
  normalizeState, parseAmount, toLocal, localText, livingLine, windowText, programNotes, missingNames, STORAGE_KEY,
  conditionTexts, currencyPatch, proofText, hiddenText, scholarshipPendingText, abbrText, dataNoteText, conditionsLine, glossaryText } = core;
const { t, STRINGS, LANGS } = i18n;

const NOW = new Date('2026-12-04T03:00:00Z');
const NOTICE_KO = '대학이 공개한 모집 요강 기준 참고용이며 입학이나 비자 발급을 보장하지 않습니다.';
const ready = (patch = {}) => ({ track: 'undergraduate', topik: 3, fundsManwon: 1600, ...patch });
const addDays = (day, n) => new Date(Date.parse(day + 'T00:00:00Z') + n * 86400000);

const MN_D2 = 'Монголоос мэдүүлэх бол виз мэдүүлэхээс өмнөх 14 хоногийн дотор авсан банкны дансны хуулга шаардлагатай бөгөөд хуулга авсан өдрийн байдлаар доод дүнг 30 хоног ба түүнээс дээш хадгалж, визийн шалгалт дуустал таталгүй хадгалсан байх ёстой.';
const MN_D4 = 'Монголоос мэдүүлэх бол виз мэдүүлэхээс өмнөх 14 хоногийн дотор авсан банкны дансны хуулга (KVAC солонгос жагсаалтад үлдэгдлийн баримт гэж бичсэн бөгөөд сүүлийн 3 сарын гүйлгээний хуулгыг тусад нь шалгах) шаардлагатай бөгөөд хуулга авсан өдрийн байдлаар доод дүнг 30 хоног ба түүнээс дээш хадгалж, визийн шалгалт дуустал таталгүй хадгалсан байх ёстой.';
const MN_ONLY = ['enQuoteLabel', 'glossary', 'glossJJ', 'glossKIIP', 'glossEquiv'];

test('sync-data.mjs가 만든 비커밋 사본은 PATH 정본과 바이트가 같다', () => {
  assert.deepEqual(synced.map((x) => x.name), FILES);
  for (const name of FILES) {
    const a = fs.readFileSync(path.join(SOURCE_DIR, name));
    const b = fs.readFileSync(path.join(OUT_DIR, name));
    assert.equal(sha256(a), sha256(b), name);
    assert.ok(a.equals(b), name);
  }
  assert.equal(verifyStudyData(), true);
  const ignore = fs.readFileSync(path.resolve(HERE, '../../.gitignore'), 'utf8');
  assert.match(ignore, /^experiences\/study-cost-check\/generated\/$/m);
});

test('사본이 정본과 다르면 검증이 던진다', (t) => {
  const tmpParent = path.resolve(HERE, '../../.tmp');
  // 깨끗한 체크아웃에는 .tmp가 없으니 먼저 만든다.
  fs.mkdirSync(tmpParent, { recursive: true });
  const tmp = fs.mkdtempSync(path.join(tmpParent, 'study-sync-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  syncStudyData({ outDir: tmp });
  fs.appendFileSync(path.join(tmp, 'study-data.mjs'), '\n// 바뀜');
  assert.throws(() => verifyStudyData({ outDir: tmp }), /다릅니다/);
  fs.rmSync(path.join(tmp, 'study-shape.mjs'));
  assert.throws(() => verifyStudyData({ outDir: tmp }), /없습니다|다릅니다/);
});

test('실제 공개 과정(example: false) 5개만 쓰고 예시 과정은 나오지 않는다', () => {
  const live = livePrograms();
  assert.equal(live.length, 5);
  assert.ok(live.every((p) => p.example === false && p.partner === false));
  const both = [...evaluate(ready(), { now: NOW }).programs, ...evaluate(ready({ track: 'language' }), { now: NOW }).programs];
  assert.deepEqual(both.map((x) => x.id).sort(), live.map((p) => p.id).sort());
  assert.ok(both.every((x) => !x.program.example));
});

test('in-force 규칙만 계산에 쓰고 announced(TOPIK 4급 면제)는 안내 한 줄로만 남긴다', () => {
  const usable = usableRules(data.RULES, NOW);
  assert.ok(usable.every((r) => r.status === 'in-force'));
  assert.ok(!usable.some((r) => r.id === 'finance-topik4-waiver'));
  const withTopik4 = evaluate(ready({ topik: 4, fundsManwon: 0 }), { now: NOW });
  // 면제 계획이 계산에 들어가면 재정 기준이 사라져야 하지만, 그대로 1,600만 원 부족이다.
  assert.equal(withTopik4.hero.gap, -16000000);
  assert.ok(withTopik4.programs.every((x) => x.financeOk === false));
  assert.deepEqual(withTopik4.waivers.map((r) => r.id), ['finance-topik4-waiver']);
  assert.match(buildSummary(withTopik4, 'ko'), /계획 발표: 한국어능력시험\(TOPIK\) 4급/);
  // 가짜 규칙: announced 재정 기준이 더 낮아도 쓰지 않는다.
  const fake = [...data.RULES, { ...data.RULES[0], id: 'fake-announced', status: 'announced', won: 1 }];
  assert.equal(evaluate(ready(), { rules: fake, now: NOW }).hero.rule.won, 16000000);
});

test('확인일이 90일을 넘은 규칙과 과정은 자동 판정하지 않고 「확인이 필요해요」로 내린다', () => {
  const checked = data.RULES[0].checkedAt;
  const later = addDays(checked, 91);
  const r = evaluate(ready({ topik: 6, fundsManwon: 5000 }), { now: later });
  assert.equal(r.hero.rule, null);
  assert.ok(r.hero.staleRule);
  assert.equal(r.hero.gap, null);
  assert.equal(r.groups.fit.length, 0);
  assert.ok(r.programs.every((x) => x.stale && !x.fit && x.financeOk === null));
  const text = buildSummary(r, 'ko');
  assert.match(text, /확인이 필요합니다/);
  assert.doesNotMatch(text, /재정 기준 맞음/);
  // 90일 안이면 판정한다.
  const inside = evaluate(ready({ topik: 6, fundsManwon: 5000 }), { now: addDays(checked, 89) });
  assert.ok(inside.groups.fit.length > 0);
  // 규칙 하나만 오래돼도 그 규칙을 쓰는 판정만 내려간다.
  const oldRule = data.RULES.map((x) => (x.id === 'finance-d2-local' ? { ...x, checkedAt: '2026-01-01' } : x));
  const one = evaluate(ready({ topik: 6, fundsManwon: 5000 }), { rules: oldRule, now: NOW });
  assert.equal(one.hero.rule, null);
  assert.equal(one.groups.fit.length, 0);
  assert.equal(evaluate(ready({ topik: 6, fundsManwon: 5000, region: 'metro' }), { rules: oldRule, now: NOW }).hero.rule.won, 20000000);
});

test('공개 과정은 모두 생활비(costs.living)를 비워 두어 합계에서 조용히 빠지는 숫자가 없다', () => {
  // costBreakdown은 생활비 숫자를 합계 줄로 넣지 않는다. 숫자가 들어오면 이 시험이 먼저 깨져 화면 처리부터 정하게 한다.
  const pub = data.PROGRAMS.filter((p) => !p.example);
  assert.ok(pub.length >= 5, String(pub.length));
  for (const p of pub) assert.strictEqual(p.costs.living, null, p.id + ': costs.living에 숫자가 들어오면 합계 · 빠진 항목 처리를 먼저 정한다');
});

test('대학이 공개하지 않은 비용(null)은 합계에 넣지 않고 빠진 항목 이름으로 알린다', () => {
  for (const p of livePrograms()) {
    const c = costBreakdown(p, 0);
    const sum = c.lines.reduce((s, l) => s + l.won, 0);
    assert.equal(c.total, sum);
    if (p.costs.dorm === null) {
      assert.ok(!c.lines.some((l) => l.key === 'dorm'), p.id);
      assert.ok(c.missing.includes('dorm'), p.id);
    } else assert.ok(c.lines.some((l) => l.key === 'dorm' && l.won === p.costs.dorm), p.id);
    assert.equal(p.costs.living, null);
    assert.ok(c.missing.includes('living') || c.missing.includes('livingWeekend'), p.id);
    assert.ok(!c.lines.some((l) => l.key === 'living'));
  }
  const lang = livePrograms().find((p) => p.id === 'jbnu-lang');
  assert.equal(costBreakdown(lang, 0).total, 5600000 + 70000);
  assert.deepEqual(missingNames(costBreakdown(lang, 0).missing, 'ko'), ['기숙사비', '생활비와 식비', '보험료']);
  const wku = livePrograms().find((p) => p.id === 'wku-lang');
  assert.ok(!costBreakdown(wku, 0).missing.includes('insurance'));
});

test('첫 해 비용은 등록금 + 공개 기숙사비 + 1회 비용 − 해당 TOPIK 장학금이다', () => {
  const r = evaluate(ready({ topik: 5 }), { now: NOW });
  const jj = r.programs.find((x) => x.id === 'jj-ug');
  assert.deepEqual(jj.costs.lines.map((l) => [l.key, l.won]), [
    ['tuition', 7330000], ['dorm', 1738000], ['application', 120000], ['scholarship', -3665000]
  ]);
  assert.equal(jj.costs.total, 7330000 + 1738000 + 120000 - 3665000);
  // 급수가 장학 단계에 못 미치면 빼지 않는다(전북대 학부는 5급부터).
  const jb = evaluate(ready({ topik: 3 }), { now: NOW }).programs.find((x) => x.id === 'jbnu-ug');
  assert.ok(!jb.costs.lines.some((l) => l.key === 'scholarship'));
});

test('과정 카드마다 requiresNote · costsNote와 빠진 항목을 그대로 보이고 몽골어 화면은 공식 영어 원문을 쓴다', () => {
  for (const p of livePrograms()) {
    const ko = programNotes(p, 'ko');
    const keys = ko.map((n) => n.key);
    assert.ok(keys.includes('requiresNote') && keys.includes('costsNote'), p.id);
    assert.equal(ko.find((n) => n.key === 'costsNote').text, p.costsNote.ko);
    const mn = programNotes(p, 'mn');
    assert.equal(mn.find((n) => n.key === 'requiresNote').text, p.requiresNote.en);
    assert.equal(mn.find((n) => n.key === 'requiresNote').label, 'Элсэх нөхцөл');
  }
  const mnText = buildSummary(evaluate(ready(), { now: NOW }), 'mn');
  assert.match(mnText, /Их сургуулиудын нийтэлсэн мэдээллийг англиар хураангуйлан үзүүлэв\./);
  assert.match(mnText, /Jeonbuk National University/);
  assert.match(mnText, /Нийт дүнд ороогүй: амьжиргаа ба хоолны зардал/);
});

test('빠른 자금 칩은 RULES의 in-force 금액에서 뽑고 고른 과정의 비자 기준 둘이 맨 앞이다', () => {
  assert.deepEqual(fundChips(data.RULES, 'undergraduate').map((c) => [c.visa, c.region, c.manwon]),
    [['D-2', 'local', 1600], ['D-2', 'metro', 2000], ['D-4', 'local', 800], ['D-4', 'metro', 1000]]);
  assert.deepEqual(fundChips(data.RULES, 'language').map((c) => c.manwon), [800, 1000, 1600, 2000]);
  // 정본 금액이 바뀌면 칩도 따라간다(하드코딩 없음).
  const moved = data.RULES.map((r) => (r.id === 'finance-d4-local' ? { ...r, won: 9000000 } : r));
  assert.equal(fundChips(moved, 'language')[0].manwon, 900);
  assert.ok(!fundChips(data.RULES, 'language').some((c) => c.ruleId === 'finance-topik4-waiver'));
});

test('상단 판의 차이는 내 준비금 − 공식 기준(지방 기본, 수도권 전환)으로 정확하다', () => {
  assert.equal(evaluate(ready({ fundsManwon: 1500 }), { now: NOW }).hero.gap, -1000000);
  assert.equal(evaluate(ready({ fundsManwon: 2150 }), { now: NOW }).hero.gap, 5500000);
  assert.equal(evaluate(ready({ fundsManwon: 2150, region: 'metro' }), { now: NOW }).hero.gap, 1500000);
  assert.equal(evaluate(ready({ track: 'language', fundsManwon: 800 }), { now: NOW }).hero.gap, 0);
  assert.equal(evaluate(ready({ track: 'language', fundsManwon: 700, region: 'metro' }), { now: NOW }).hero.gap, -3000000);
  const r = evaluate(ready({ fundsManwon: 1500 }), { now: NOW });
  assert.equal(r.hero.rule.id, 'finance-d2-local');
  assert.equal(r.proof.issuedWithinDays, 14);
  assert.equal(r.proof.heldDays, 30);
  assert.match(buildSummary(r, 'ko'), /차이: −100만 원 \(기준까지 100만 원 더 필요합니다\)/);
  assert.match(buildSummary(r, 'en'), /Difference: −₩1,000,000/);
});

test('한국어 급수와 재정 기준이 모두 맞을 때만 「맞는 과정」이고 나머지는 「보완·확인」이다', () => {
  const r = evaluate(ready({ topik: 1, fundsManwon: 1600 }), { now: NOW });
  assert.deepEqual(r.groups.fit.map((x) => x.id), ['wku-ug']);
  assert.deepEqual(r.groups.review.map((x) => x.id).sort(), ['jbnu-ug', 'jj-ug']);
  const poor = evaluate(ready({ topik: 6, fundsManwon: 1599 }), { now: NOW });
  assert.equal(poor.groups.fit.length, 0);
  assert.ok(poor.programs.every((x) => x.financeShort === 10000));
});

test('접수가 모두 끝난 과정은 원래 묶음에 두고 「이번 원서 접수 마감(다음 학기 요강 대기)」 표지를 단다', () => {
  const r = evaluate(ready({ topik: 3 }), { now: NOW });
  const jb = r.programs.find((x) => x.id === 'jbnu-ug');
  assert.equal(jb.closed, true);
  assert.ok(r.groups.fit.includes(jb));
  assert.equal(windowText(jb, 'ko'), '이번 원서 접수 마감(다음 학기 요강 대기)');
  assert.equal(r.closedCount, 1);
  assert.match(buildSummary(r, 'ko'), /전북대학교 \(전북 전주\) \/ 이번 원서 접수 마감\(다음 학기 요강 대기\)/);
  const jj = r.programs.find((x) => x.id === 'jj-ug');
  assert.equal(jj.closed, false);
  assert.equal(windowText(jj, 'ko'), '2차 원서 접수 중, 2026-12-11까지');
});

test('생활비는 적었을 때만 따로 줄을 보이고, 환산은 1,000원당 현지 통화로 내가 넣은 값만 쓴다', () => {
  const none = evaluate(ready(), { now: NOW });
  assert.ok(none.programs.every((x) => x.myTotal === null && livingLine(x, 'ko') === null));
  assert.doesNotMatch(buildSummary(none, 'ko'), /내 예상 합계/);
  const r = evaluate(ready({ livingManwon: 80 }), { now: NOW });
  const jj = r.programs.find((x) => x.id === 'jj-ug');
  assert.equal(jj.livingYear, 9600000);
  assert.equal(jj.myTotal, jj.costs.total + 9600000);
  assert.equal(livingLine(jj, 'ko'), `대학 공개 비용 ${jj.costs.total.toLocaleString('en-US')}원 + 내가 입력한 12개월 생활비 9,600,000원 = 내 예상 합계 ${jj.myTotal.toLocaleString('en-US')}원`);
  assert.equal(none.fx, null);
  assert.equal(toLocal(1000000, null), null);
  assert.equal(toLocal(1000000, { currency: 'MNT', rate: 2.4 }), 2400);
  assert.equal(toLocal(1234567, { currency: 'USD', rate: 0.68 }), 839.51);
  assert.equal(localText(1000000, { currency: 'MNT', rate: 2.4 }, 'ko'), '≈ 2,400 ₮ (내가 입력한 환율 기준 참고값)');
  const fx = evaluate(ready({ fxCurrency: 'VND', fxRate: 17.5 }), { now: NOW });
  assert.deepEqual(fx.fx, { currency: 'VND', rate: 17.5 });
  assert.match(buildSummary(fx, 'en'), /17\.5 VND per ₩1,000 \(my own entry\)/);
  // 고정 환율이 화면 원천에 없다.
  for (const f of ['core.mjs', 'app.js', 'i18n.mjs']) {
    assert.doesNotMatch(fs.readFileSync(path.join(HERE, f), 'utf8'), /rate\s*[:=]\s*\d/, f);
  }
});

test('저장을 거부하는 브라우저에서는 메모리에 두고, 저장소는 synk.studyCostCheck.v1 하나만 쓴다', () => {
  const refused = createStore(() => { throw new DOMException('denied', 'SecurityError'); });
  assert.equal(refused.persistent, false);
  assert.equal(refused.load(), null);
  refused.save(ready({ lang: 'mn' }));
  assert.equal(refused.load().lang, 'mn');
  const quota = createStore(() => ({ setItem() { throw new Error('quota'); }, getItem() { return null; }, removeItem() {} }));
  assert.equal(quota.persistent, false);
  quota.save(ready());
  assert.equal(quota.load().fundsManwon, 1600);
  const map = new Map();
  const ok = createStore(() => ({ setItem: (k, v) => map.set(k, v), getItem: (k) => map.get(k) ?? null, removeItem: (k) => map.delete(k) }));
  ok.save(ready({ screen: 'result' }));
  assert.deepEqual([...map.keys()], [STORAGE_KEY]);
  assert.equal(STORAGE_KEY, 'synk.studyCostCheck.v1');
  assert.equal(ok.load().screen, 'result');
  map.set(STORAGE_KEY, '{broken');
  assert.equal(ok.load().screen, 'result');
});

test('저장된 값은 믿지 않고 꼴을 다시 짓는다', () => {
  const s = normalizeState({ lang: 'fr', track: 'phd', topik: 9, fundsManwon: -1, region: 'x', fxRate: 0, openOnly: 'yes', screen: 'result', extra: 1 });
  assert.deepEqual(s, core.DEFAULT_STATE);
  assert.equal(normalizeState({ ...ready(), screen: 'result' }).screen, 'result');
  assert.equal(normalizeState({ track: 'language', screen: 'result' }).screen, 'input');
  // 다른 앱에서 온 값으로 골라만 둔 칸은, 값이 있는 과정과 급수에만 표시가 남는다
  assert.deepEqual(['track', ['track', 'topik', 'x'], null].map((given) => normalizeState({ track: 'language', given }).given), [[], ['track'], []]);
  assert.equal(parseAmount('1,600', { max: 20000 }), 1600);
  assert.equal(parseAmount('20001', { max: 20000 }), null);
  assert.equal(parseAmount('12.5', { max: 20000 }), null);
  assert.equal(parseAmount('2.45', { max: 1e7, decimal: true }), 2.45);
  assert.equal(parseAmount('0', { max: 1e7, decimal: true }), null);
  assert.equal(parseAmount('<b>', { max: 1e7 }), null);
});

test('첫 화면 언어는 브라우저 언어로 정한다(mn → 몽골어, ko → 한국어, 그 밖은 영어)', () => {
  assert.equal(detectLang({ languages: ['mn-MN', 'en'], language: 'mn-MN' }), 'mn');
  assert.equal(detectLang({ languages: ['ru-RU', 'mn'] }), 'mn');
  assert.equal(detectLang({ languages: ['ko-KR'] }), 'ko');
  assert.equal(detectLang({ language: 'ko' }), 'ko');
  assert.equal(detectLang({ languages: ['vi-VN'], language: 'vi-VN' }), 'en');
  assert.equal(detectLang({ languages: ['en-US', 'mn'] }), 'en');
  assert.equal(detectLang({}), 'en');
  assert.equal(detectLang(null), 'en');
});

test('한국어 · 영어 · 몽골어 문구가 빠짐없고 단일 고지 문구를 쓴다', () => {
  const keys = Object.keys(STRINGS.ko);
  for (const lang of LANGS) {
    assert.deepEqual(Object.keys(STRINGS[lang]).sort(), [...keys].sort(), lang);
    for (const k of keys) {
      if (k === 'dataNote' && lang !== 'mn') continue;
      if (k === 'abbrNote' && lang === 'ko') continue;
      if (MN_ONLY.includes(k) && lang !== 'mn') continue;
      assert.ok(STRINGS[lang][k].trim(), lang + ' ' + k);
    }
  }
  assert.equal(t('ko', 'notice'), NOTICE_KO);
  assert.equal(t('mn', 'dataNote'), 'Их сургуулиудын нийтэлсэн мэдээллийг англиар хураангуйлан үзүүлэв.');
  for (const lang of LANGS) assert.ok(buildSummary(evaluate(ready(), { now: NOW }), lang).includes(t(lang, 'notice')), lang);
  // 화면 두 개가 모두 고지 문구를 그린다.
  const app = readText('app.js');
  for (const fn of ['inputScreen', 'resultScreen']) {
    const body = app.slice(app.indexOf('function ' + fn), app.indexOf('\n}\n', app.indexOf('function ' + fn)));
    assert.match(body, /notice\(\)/, fn);
  }
});

test('협약 · 수수료 무료 · 합격 약속 · 매일 대조 같은 말을 화면에 쓰지 않는다', () => {
  const all = JSON.stringify(STRINGS);
  for (const bad of ['협력', '협약 대학', '수수료 무료', '합격', '매일 대조', 'partner', 'free of charge', 'guaranteed admission', 'хамтрагч', 'үнэгүй']) {
    assert.ok(!all.toLowerCase().includes(bad.toLowerCase()), bad);
  }
  assert.match(t('ko', 'listPreface'), /한국어 급수와 비자 재정 기준만 비교한 참고 결과/);
  assert.equal(t('ko', 'copy'), '내 유학 조건표 복사하기');
  assert.equal(t('ko', 'openApp'), 'PATH 앱에서 대학 비교·서류 준비 열기');
  assert.equal(core.APP_URL, 'https://synk.im/path/app/');
});

test('화면 원천은 innerHTML 없이 글을 넣고 복사 성공 분기는 공개 사본이 찾는 꼴이다', async () => {
  const app = readText('app.js');
  assert.doesNotMatch(app, /innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(|new Function/);
  assert.match(app, /async function doCopy\(\) \{[\s\S]*?const ok = await copyText\(summaryText, isStillCurrent\);\n {2}if \(ok\) \{[\s\S]*?\} else \{/);
  const { 화면앱 } = await import('../../tools/사이트방문/공개사본.mjs');
  const 사본 = 화면앱('/study-abroad/check/', app).replace(/\r\n/g, '\n');
  assert.match(사본, /const ok = await copyText\(summaryText, isStillCurrent\);\n {2}if \(ok\) \{\n {4}import\('\.\/core-action\.mjs'\)/);
  assert.equal(사본.split('core-action.mjs').length, 2);
  // Windows 작업본처럼 CRLF 원본을 그대로 넘겨도 core-action.mjs를 정확히 한 번 넣는다.
  const rawCrlfApp = app.replace(/\n/g, '\r\n');
  assert.ok(rawCrlfApp.includes('\r\n'));
  const crlf사본 = 화면앱('/study-abroad/check/', rawCrlfApp);
  assert.equal(crlf사본.split('core-action.mjs').length, 2);
  assert.match(crlf사본.replace(/\r\n/g, '\n'), /const ok = await copyText\(summaryText, isStillCurrent\);\n {2}if \(ok\) \{\n {4}import\('\.\/core-action\.mjs'\)/);
});

// WOFF2의 cmap만 읽는다(브로틀리 풀기 + 표 목록). 실제 글꼴에 글자가 있는지 재려고 쓴다.
function woff2Cmap(file) {
  const buf = fs.readFileSync(file);
  assert.equal(buf.toString('latin1', 0, 4), 'wOF2');
  const numTables = buf.readUInt16BE(12);
  const compressed = buf.readUInt32BE(20);
  let o = 48;
  const base128 = () => { let v = 0; for (let i = 0; i < 5; i++) { const b = buf[o++]; v = v * 128 + (b & 127); if (!(b & 128)) return v; } throw Error('base128'); };
  const tables = [];
  for (let i = 0; i < numTables; i++) {
    const flags = buf[o++];
    const idx = flags & 63;
    const ver = flags >> 6;
    let tag = idx;
    if (idx === 63) { tag = buf.toString('latin1', o, o + 4); o += 4; }
    const orig = base128();
    const transformed = (idx === 10 || idx === 11) ? ver === 0 : ver !== 0;
    const len = transformed ? base128() : orig;
    tables.push({ tag, len });
  }
  const raw = zlib.brotliDecompressSync(buf.subarray(o, o + compressed));
  let at = 0;
  let cmap = null;
  for (const tb of tables) { if (tb.tag === 0 || tb.tag === 'cmap') cmap = raw.subarray(at, at + tb.len); at += tb.len; }
  assert.ok(cmap, 'cmap');
  const out = new Set();
  const n = cmap.readUInt16BE(2);
  for (let i = 0; i < n; i++) {
    const off = cmap.readUInt32BE(4 + i * 8 + 4);
    const fmt = cmap.readUInt16BE(off);
    if (fmt === 12) {
      const groups = cmap.readUInt32BE(off + 12);
      for (let g = 0; g < groups; g++) {
        const s = cmap.readUInt32BE(off + 16 + g * 12), e = cmap.readUInt32BE(off + 20 + g * 12);
        for (let c = s; c <= e; c++) out.add(c);
      }
    } else if (fmt === 4) {
      const seg = cmap.readUInt16BE(off + 6) / 2;
      for (let s = 0; s < seg; s++) {
        const end = cmap.readUInt16BE(off + 14 + s * 2), start = cmap.readUInt16BE(off + 16 + seg * 2 + s * 2);
        for (let c = start; c <= end && c !== 0xFFFF; c++) out.add(c);
      }
    }
  }
  return out;
}

test('글꼴 세 벌이 화면 글자를 모두 담고 DM Mono에는 한글 · 키릴 · ₮가 없다', () => {
  const suit = woff2Cmap(path.join(HERE, 'assets/suit-study-check.woff2'));
  const inter = woff2Cmap(path.join(HERE, 'assets/inter-tight-study-check.woff2'));
  const mono = woff2Cmap(path.join(HERE, 'assets/dm-mono-study-check.woff2'));
  const pairs = (v) => (v && typeof v === 'object' ? Object.values(v).flatMap(pairs) : typeof v === 'string' ? [v] : []);
  const dataText = pairs(data.PROGRAMS.filter((p) => !p.example)).join('') + pairs(data.RULES).join('');
  const screenText = JSON.stringify(STRINGS) + JSON.stringify([SAY, WHY]) + dataText;
  const hangul = new Set([...screenText].map((c) => c.codePointAt(0)).filter((c) => c >= 0xAC00 && c <= 0xD7A3));
  const lackSuit = [...hangul].filter((c) => !suit.has(c));
  assert.deepEqual(lackSuit.map((c) => String.fromCodePoint(c)), [], 'SUIT에 없는 한글(python experiences/study-cost-check/qa/build-font.py로 다시 굽기)');
  const other = new Set([...(JSON.stringify(STRINGS.en) + JSON.stringify(STRINGS.mn) + JSON.stringify([SAY.mn, WHY.mn, SAY.en, WHY.en]) + dataText + '₮₩₫≈−↗')].map((c) => c.codePointAt(0))
    .filter((c) => c > 0x7E && !(c >= 0x1100 && c <= 0x11FF) && !(c >= 0x3000 && c <= 0x303F) && !(c >= 0x3130 && c <= 0x318F) && !(c >= 0xAC00 && c <= 0xD7A3)));
  const lackInter = [...other].filter((c) => !inter.has(c));
  assert.deepEqual(lackInter.map((c) => 'U+' + c.toString(16).toUpperCase()), [], 'Inter Tight에 없는 글자');
  for (const c of ['Ө', 'ө', 'Ү', 'ү', '₮']) assert.ok(inter.has(c.codePointAt(0)), c);
  for (const c of ['가', 'Ө', '₮', '№']) assert.ok(!mono.has(c.codePointAt(0)), 'DM Mono ' + c);
  for (const c of '0123456789-D') assert.ok(mono.has(c.codePointAt(0)), c);
  const css = fs.readFileSync(path.join(HERE, 'style.css'), 'utf8');
  assert.match(css, /'Study DM Mono'[^}]*unicode-range:U\+0020-007E/);
  const ofl = fs.readFileSync(path.join(HERE, 'assets/OFL.txt'), 'utf8');
  for (const name of ['SUIT', 'Inter Tight', 'DM Mono']) assert.ok(ofl.includes('===== ' + name + ' ====='), name);
});

// ── GPT 6.2 1차 검수 지적 회귀 시험 ──

test('[1] 잔고 증명 안내는 비자별로 서류명 · 발급 기한 · 30일 유지 기준을 정확히 적는다', () => {
  const d2 = evaluate(ready(), { now: NOW });
  const d4 = evaluate(ready({ track: 'language' }), { now: NOW });
  assert.equal(d2.proof.visa, 'D-2');
  assert.equal(d4.proof.visa, 'D-4');
  assert.equal(proofText(d2.proof, 'mn'), MN_D2);
  assert.equal(proofText(d4.proof, 'mn'), MN_D4);
  assert.doesNotMatch(JSON.stringify(STRINGS.mn), /үлдэгдлийн тодорхойлолт/);
  assert.match(proofText(d2.proof, 'ko'), /14일 안에 발급한 은행 거래내역서[\s\S]*발급일 기준 최소 30일 이상[\s\S]*비자 심사가 끝날 때까지/);
  assert.match(proofText(d4.proof, 'ko'), /14일 안에 발급한 은행잔고증명서[\s\S]*발급일 기준 최소 30일 이상[\s\S]*비자 심사가 끝날 때까지/);
  assert.match(proofText(d2.proof, 'en'), /bank statement[\s\S]*at least 30 days by the issue date and kept without withdrawal until visa review ends/);
  assert.match(proofText(d4.proof, 'en'), /bank balance certificate[\s\S]*kept without withdrawal until visa review ends/);
  assert.ok(buildSummary(d2, 'mn').includes(proofText(d2.proof, 'mn')));
  assert.ok(buildSummary(d4, 'ko').includes(proofText(d4.proof, 'ko')));
});

test('[2][3][16] 몽골어 비용 용어 · 면제 예고 · 고지 · 영어 자료 안내 · 짧은 placeholder', () => {
  assert.equal(t('mn', 'dorm'), 'Дотуур байрны төлбөр');
  assert.equal(t('mn', 'application'), 'Элсэлтийн бүртгэлийн хураамж');
  assert.equal(t('mn', 'insurance'), 'Даатгалын хураамж');
  assert.match(t('mn', 'waiver', { level: 4, date: '2026-10-07' }), /санхүүгийн чадвараа нотлох шаардлагаас чөлөөлөх/);
  assert.match(t('mn', 'notice'), /сургуульд элсэх, виз авах баталгаа болохгүй\.$/);
  assert.equal(t('mn', 'dataNote'), 'Их сургуулиудын нийтэлсэн мэдээллийг англиар хураангуйлан үзүүлэв.');
  assert.equal(t('en', 'fundsPlaceholder'), 'e.g. 1800');
  assert.equal(t('mn', 'fundsPlaceholder'), 'Жишээ: 1800');
  assert.equal(t('ko', 'fundsPlaceholder'), '예: 1800');
});

test('[4] inCurrentGuide가 true가 아닌 재정 규칙은 상단 판과 과정 카드 판정에 쓰지 않는다', () => {
  const rules = data.RULES.map((r) => (r.id === 'finance-d2-local' ? { ...r, inCurrentGuide: false } : r));
  const r = evaluate(ready({ topik: 6, fundsManwon: 5000 }), { rules, now: NOW });
  assert.equal(r.hero.rule, null);
  assert.equal(r.hero.gap, null);
  assert.equal(r.hero.staleRule.id, 'finance-d2-local');
  assert.equal(r.hero.reason, 'notInGuideReason');
  assert.ok(r.programs.length > 0);
  for (const x of r.programs) {
    assert.notEqual(x.financeStatus, 'met', x.id);
    assert.equal(x.financeStatus, 'need-check', x.id);
    assert.equal(x.fit, false, x.id);
  }
  const text = buildSummary(r, 'ko');
  assert.match(text, /확인이 필요합니다: 공식 안내에서 동일한 금액을 확인하지 못해/);
  assert.doesNotMatch(text, /차이:|재정 기준 맞음/);
  // 값이 없는(undefined) 규칙도 true가 아니므로 쓰지 않는다.
  const missing = data.RULES.map((r) => { if (r.id !== 'finance-d2-local') return r; const { inCurrentGuide, ...rest } = r; return rest; });
  assert.equal(evaluate(ready(), { rules: missing, now: NOW }).hero.rule, null);
  // 수도권 규칙은 그대로 판정한다.
  assert.equal(evaluate(ready({ region: 'metro', fundsManwon: 2000 }), { rules, now: NOW }).hero.gap, 0);
});

test('[5] 확인일이 90일을 넘은 과정은 카드와 복사표의 TOPIK · 재정 판정이 「맞음」이 아니라 「확인 필요(90일 경과)」다', () => {
  const programs = data.PROGRAMS.map((p) => (p.example ? p : { ...p, checkedAt: '2026-08-01' }));
  const r = evaluate(ready({ topik: 3, fundsManwon: 1600 }), { programs, now: NOW });
  assert.ok(r.hero.rule, '규칙은 새것이라 상단 판은 판정한다');
  assert.equal(r.groups.fit.length, 0);
  for (const x of r.programs) {
    assert.equal(x.stale, true);
    assert.equal(x.topikStatus, 'need-check');
    assert.equal(x.financeStatus, 'need-check');
    for (const lang of LANGS) {
      const conds = conditionTexts(x, lang);
      assert.ok(conds.every((c) => c.ok === null), x.id + lang);
      assert.deepEqual(conds.map((c) => c.text), [t(lang, 'topikStale'), t(lang, 'financeStale')]);
    }
  }
  const text = buildSummary(r, 'ko');
  assert.doesNotMatch(text, /조건 맞음|재정 기준 맞음|한국어 조건 없음/);
  assert.match(text, /한국어 조건 확인 필요\(90일 경과\), 재정 기준 확인 필요\(90일 경과\)/);
  assert.doesNotMatch(buildSummary(r, 'en'), /Meets/);
});

test('[6] 과정별 빠진 항목은 요강의 기숙사 식사 · 기타경비 설명과 모순이 없다', () => {
  const byId = Object.fromEntries(livePrograms().map((p) => [p.id, p]));
  const miss = (id) => costBreakdown(byId[id], 0).missing;
  // 전북대 학부: 합계의 기숙사비가 평일 세 끼 포함이라 「식비」를 통째로 빼지 않는다.
  assert.match(byId['jbnu-ug'].dormLabel.ko, /평일 세 끼 포함/);
  assert.deepEqual(miss('jbnu-ug'), ['livingWeekend', 'insurance']);
  assert.deepEqual(missingNames(miss('jbnu-ug'), 'ko'), ['생활비(방학 중 숙식·주말 식비·개인 경비)', '보험료']);
  assert.ok(!missingNames(miss('jbnu-ug'), 'ko').includes('생활비와 식비'));
  // 원광대 학부: 식비 따로.
  assert.match(byId['wku-ug'].costsNote.ko, /식비는 따로/);
  assert.deepEqual(miss('wku-ug'), ['living', 'insurance']);
  // 원광대 어학당: 보험료는 1회 비용으로 합계에 있다.
  assert.deepEqual(miss('wku-lang'), ['dorm', 'living']);
  // 전북대 어학당: 기숙사비가 합계에 없으니 식비도 빠진다.
  assert.deepEqual(miss('jbnu-lang'), ['dorm', 'living', 'insurance']);
  // 전주대 학부: 요강이 보험료와 기타경비를 들어 있지 않다고 적는다.
  assert.match(byId['jj-ug'].costsNote.ko, /보험료와 기타경비는 들어 있지 않아요/);
  assert.deepEqual(miss('jj-ug'), ['living', 'insurance', 'other']);
  assert.deepEqual(missingNames(miss('jj-ug'), 'ko'), ['생활비와 식비', '보험료', '기타경비']);
  for (const lang of LANGS) assert.ok(missingNames(miss('jj-ug'), lang).every((x) => x && x.trim()), lang);
});

test('[7] 복사표에 과정별 비용 전제(costsNote)와 지원 조건(requiresNote)을 싣는다', () => {
  const r = evaluate(ready({ topik: 2 }), { now: NOW });
  const jb = data.PROGRAMS.find((p) => p.id === 'jbnu-ug');
  const ko = buildSummary(r, 'ko');
  assert.ok(ko.includes('비용 안내: ' + jb.costsNote.ko));
  assert.ok(ko.includes('지원 조건: ' + jb.requiresNote.ko));
  assert.match(ko, /인문 · 사회과학 · 경상대학 기준/);
  assert.match(ko, /한국어연수과정 2개 학기를 꼭 들어야 해요/);
  const mn = buildSummary(r, 'mn');
  assert.ok(mn.includes('Зардлын тайлбар: ' + jb.costsNote.en));
  assert.ok(mn.includes('Элсэх нөхцөл: ' + jb.requiresNote.en));
  for (const x of r.programs) assert.ok(ko.includes(x.program.costsNote.ko) && ko.includes(x.program.requiresNote.ko), x.id);
});

test('[8] 「접수 중인 과정만 보기」는 화면 목록과 복사표 모두 접수 중(open)인 과정만 남긴다', () => {
  const on = evaluate(ready({ topik: 3, openOnly: true }), { now: NOW });
  const shown = [...on.groups.fit, ...on.groups.review].map((x) => x.id);
  assert.deepEqual(shown, ['jj-ug']);
  assert.equal(on.programs.find((x) => x.id === 'wku-ug').window.state, 'before');
  assert.equal(on.programs.find((x) => x.id === 'jbnu-ug').window.state, 'closed');
  assert.deepEqual(on.hidden, { total: 2, closed: 1, before: 1, unknown: 0 });
  assert.equal(hiddenText(on, 'ko'), '접수 중이 아닌 과정 2개를 숨겼습니다(마감 1개, 접수 전 1개).');
  const text = buildSummary(on, 'ko');
  assert.match(text, /전주대학교/);
  assert.doesNotMatch(text, /원광대학교|전북대학교/);
  assert.ok(text.includes(hiddenText(on, 'ko')));
  // 끄면 마감 · 접수 전 · 접수 중 모두 보이고 복사된다.
  const off = evaluate(ready({ topik: 3 }), { now: NOW });
  assert.deepEqual([...off.groups.fit, ...off.groups.review].map((x) => x.id).sort(), ['jbnu-ug', 'jj-ug', 'wku-ug']);
  assert.equal(hiddenText(off, 'ko'), null);
  const all = buildSummary(off, 'ko');
  for (const name of ['전주대학교', '원광대학교', '전북대학교']) assert.match(all, new RegExp(name));
  // 화면도 evaluate의 묶음을 그대로 그린다(따로 거르지 않는다).
  const app = readText('app.js');
  assert.doesNotMatch(app, /filter\(\(x\) => !x\.closed\)/);
  assert.match(app, /r\.groups\.fit\], \['groupReview', 'is-review', r\.groups\.review\]/);
});

test('[9] 통화를 바꾸면 환율을 비우고, 천 단위가 아닌 쉼표(0,68)는 거절한다', () => {
  let s = normalizeState({ ...ready(), fxCurrency: 'MNT', fxRate: 2.4 });
  assert.ok(evaluate(s, { now: NOW }).fx);
  s = normalizeState({ ...s, ...currencyPatch(s, 'USD') });
  assert.equal(s.fxCurrency, 'USD');
  assert.equal(s.fxRate, null);
  const after = evaluate(s, { now: NOW });
  assert.equal(after.fx, null);
  assert.equal(localText(1000000, after.fx, 'ko'), null);
  assert.doesNotMatch(buildSummary(after, 'ko'), /참고 환율|≈/);
  // 같은 통화를 다시 누르면 환율을 지우지 않는다.
  const same = normalizeState({ ...ready(), fxCurrency: 'MNT', fxRate: 2.4 });
  assert.equal(normalizeState({ ...same, ...currencyPatch(same, 'MNT') }).fxRate, 2.4);
  assert.equal(parseAmount('0,68', { max: 1e7, decimal: true }), null);
  assert.equal(parseAmount('1,400.5', { max: 1e7, decimal: true }), 1400.5);
  assert.equal(parseAmount('1,400', { max: 1e7, decimal: true }), 1400);
  assert.equal(parseAmount('12,34', { max: 20000 }), null);
  assert.equal(parseAmount('1,6000', { max: 20000 }), null);
  assert.equal(parseAmount('1,600', { max: 20000 }), 1600);
  assert.equal(parseAmount('0.68', { max: 1e7, decimal: true }), 0.68);
  const app = readText('app.js');
  assert.match(app, /setState\(currencyPatch\(state, c\.id\)\)/);
});

test('[12] 결과 화면의 단일 고지는 상단 판과 복사 영역 바로 아래 한 번만 그린다', () => {
  const app = readText('app.js');
  const body = app.slice(app.indexOf('function resultScreen'), app.indexOf('\n}\n', app.indexOf('function resultScreen')));
  assert.equal(body.split('notice()').length, 2);
  assert.match(body, /el\('div', \{ class: 'side' \}, heroBox, actsBox, notesBox, notice\(\)\),/);
});

// ── GPT 6.2 2차 검수 지적 회귀 시험 ──

test('[3차 P1-1] KVAC 한국어 · 몽골어 안내대로: D-2는 은행 거래내역서, D-4는 한국어 은행잔고증명서 · 몽골어 거래내역서, 둘 다 발급일 기준 30일 이상 + 심사 끝까지', () => {
  const d2 = evaluate(ready(), { now: NOW }).proof;
  const d4 = evaluate(ready({ track: 'language' }), { now: NOW }).proof;
  assert.equal(proofText(d2, 'ko'), '몽골 신청 시 비자 신청 전 14일 안에 발급한 은행 거래내역서가 필요하며, 발급일 기준 최소 30일 이상 예치하고 비자 심사가 끝날 때까지 출금하지 않고 유지해야 합니다.');
  assert.match(proofText(d4, 'ko'), /^몽골 신청 시 비자 신청 전 14일 안에 발급한 은행잔고증명서\(KVAC 몽골어 안내는 은행 거래내역서로 표기하며 최근 3개월 거래내역이 별도 항목으로 안내됨\)가 필요하며, 발급일 기준 최소 30일 이상 예치하고 비자 심사가 끝날 때까지 출금하지 않고 유지해야 합니다\.$/);
  assert.equal(proofText(d2, 'en'), 'Applying from Mongolia requires a bank statement issued within 14 days before applying, showing the minimum balance held for at least 30 days by the issue date and kept without withdrawal until visa review ends.');
  assert.match(proofText(d4, 'en'), /^Applying from Mongolia requires a bank balance certificate issued within 14 days before applying \(KVAC’s Mongolian checklist lists a bank account statement and separately lists a 3-month transaction history; check the KVAC guide\), showing the minimum balance held for at least 30 days by the issue date and kept without withdrawal until visa review ends\.$/);
  assert.equal(proofText(d2, 'mn'), MN_D2);
  assert.equal(proofText(d4, 'mn'), MN_D4);
  // [4차 P1-1] KVAC 원문대로 D-2 · D-4 모두 심사가 끝날 때까지 출금하지 않고 유지한다(세 언어 모두).
  for (const p of [d2, d4]) {
    assert.match(proofText(p, 'mn'), /банкны дансны хуулга[\s\S]*визийн шалгалт дуустал таталгүй хадгалсан/);
    assert.match(proofText(p, 'ko'), /비자 심사가 끝날 때까지 출금하지 않고 유지해야 합니다\.$/);
    assert.match(proofText(p, 'en'), /kept without withdrawal until visa review ends\.$/);
  }
  // 복사표에도 같은 문구와 KVAC 주소가 실린다.
  for (const lang of LANGS) {
    assert.ok(buildSummary(evaluate(ready(), { now: NOW }), lang).includes(proofText(d2, lang) + ' (' + t(lang, 'kvacName') + ': '), lang);
    assert.ok(buildSummary(evaluate(ready({ track: 'language' }), { now: NOW }), lang).includes(proofText(d4, lang) + ' (' + t(lang, 'kvacName') + ': '), lang);
  }
});

test('[3차 P2-2] 몽골어 문구는 표준 표기 「визийн」만 쓴다(「визний」 0건)', () => {
  const all = JSON.stringify(STRINGS.mn);
  assert.doesNotMatch(all, /визний/);
  assert.match(all, /визийн/);
  assert.doesNotMatch(fs.readFileSync(path.join(HERE, 'i18n.mjs'), 'utf8'), /визний/);
  assert.match(t('mn', 'heroKicker', { visa: 'D-2' }), /^D-2 визийн санхүүгийн шаардлага/);
});

test('[3차 C-4] 몽골어 카드의 영어 요강 인용 상자 아래 용어 풀이는 그 카드에 나오는 용어만 적는다', () => {
  const ug = (id) => data.PROGRAMS.find((p) => p.id === id);
  assert.equal(glossaryText(ug('jj-ug'), 'mn'), 'Тайлбар: JJ-TOPIK = Жонжү их сургуулийн дотоод солонгос хэлний шалгалт · KIIP = Солонгосын нийгэмд дасан зохицох хөтөлбөр');
  assert.equal(glossaryText(ug('jbnu-ug'), 'mn'), 'Тайлбар: Equivalency exam = Бүрэн дунд боловсролын дүйцүүлэх шалгалт');
  assert.equal(glossaryText(ug('jj-ug'), 'en'), null);
  assert.equal(glossaryText(ug('jj-ug'), 'ko'), null);
  assert.equal(t('mn', 'enQuoteLabel'), 'Албан ёсны англи тайлбар · Official English guide');
  assert.equal(t('ko', 'chipOther'), '다른 과정 금액으로 보기');
  assert.equal(t('en', 'chipOther'), 'Or pick another program’s amount');
  assert.equal(t('mn', 'chipOther'), 'Өөр хөтөлбөрийн дүнгээр үзэх');
});

test('[3차 P1-2 · P1-3 · C-2] 화면 원천: 늦은 복사는 번호로 막고, 1화면 직접 입력은 바로 자금 값이 되며, 결과 위 뒤로가기 단추가 없다', () => {
  const app = readText('app.js');
  assert.match(app, /const seq = \+\+copySeq;/);
  assert.match(app, /if \(seq !== copySeq\) return;/);
  assert.match(app, /state = normalizeState\(\{ \.\.\.state, fundsManwon: v \}\);/);
  assert.doesNotMatch(app, /'data-key': 'back'|class: 'back'/);
  assert.equal(Object.hasOwn(STRINGS.ko, 'back'), false);
});

test('[2차 P1-2] 천 단위 쉼표는 맨 앞 숫자가 1~9일 때만 받는다(0,680 → 680 같은 1,000배 오차 없음)', () => {
  const fx = (v) => parseAmount(v, { max: 1e7, decimal: true });
  assert.equal(fx('1,400.5'), 1400.5);
  assert.equal(fx('2,450'), 2450);
  assert.equal(fx('12,345,678'), null, '최대값 넘음');
  assert.equal(fx('1,234,567'), 1234567);
  for (const bad of ['0,68', '0,680', '00,100', '1,23', '0,000', '01,000', ',680', '1,,000', '1,000,', '1.000,5']) assert.equal(fx(bad), null, bad);
  assert.equal(parseAmount('0,680', { max: 20000 }), null);
  assert.equal(parseAmount('1,800', { max: 20000 }), 1800);
});

test('[2차 P1-3 · P1-4 · P2-1 · P2-2] 화면 원천: 틀린 환율은 앞 환율을 비우고, 수동 복사 칸은 최신 조건표로 다시 채우고, 칩은 직접 입력과 맞추고, null을 그리지 않는다', () => {
  const app = readText('app.js');
  const fxBody = app.slice(app.indexOf("rate.addEventListener('input'"), app.indexOf('const details', app.indexOf("rate.addEventListener('input'")));
  // 맞을 때만 저장하던 조건(raw === '' || v !== null)이 없어 틀린 값이면 fxRate: null로 바로 비운다.
  assert.doesNotMatch(fxBody, /if \(raw === '' \|\| v !== null\)/);
  assert.match(fxBody, /setState\(\{ fxRate: v \}, \{ full: false \}\)/);
  // 수동 복사 칸은 그릴 때마다 지금 결과로 조건표를 다시 짓는다.
  const acts = app.slice(app.indexOf('function actsContent(r)'), app.indexOf('\n}\n', app.indexOf('function actsContent(r)')));
  assert.match(acts, /copyStatus\.text = buildSummary\(r, state\.lang\)/);
  assert.match(app, /onclick: \(\) => \{ resetCopy\(\); setState\(\{ openOnly: !state\.openOnly \}\); \}/);
  // 직접 입력하면 칩 눌림을 맞춘다.
  assert.match(app, /syncChips\(v\);/);
  // replaceChildren에는 빈 자리를 걸러서만 넘긴다.
  // 여는 괄호 뒤 글을 통째로 보므로 replaceChildren(node) 같은 단순 인자도 빠짐없이 걸린다.
  const RC = /replaceChildren\([^\n]*/g;
  const RC_OK = /^replaceChildren\((?:\)|\.\.\.clean\(|state\.screen)/;
  assert.equal([...'a.replaceChildren(node);'.matchAll(RC)].filter((m) => !RC_OK.test(m[0])).length, 1, '단순 인자도 잡는다');
  const calls = [...app.matchAll(RC)];
  assert.ok(calls.length >= 5, String(calls.length));
  for (const m of calls) assert.match(m[0], RC_OK, m[0]);
  // 결과 화면을 처음 연 표지(복사 단추)에 id가 있다(90일 경과로 차액이 없어도 늘 있다).
  assert.match(app, /id: 'btn-copy'/);
});

test('[2차 P1-5] 확인일이 90일을 넘은 과정은 장학금을 합계에서 자동으로 빼지 않는다(원광대 TOPIK 3급 −1,624,000)', () => {
  const fresh = evaluate(ready({ topik: 3 }), { now: NOW }).programs.find((x) => x.id === 'wku-ug');
  assert.ok(fresh.costs.lines.some((l) => l.key === 'scholarship' && l.won === -1624000));
  const programs = data.PROGRAMS.map((p) => (p.example ? p : { ...p, checkedAt: '2026-08-01' }));
  const r = evaluate(ready({ topik: 3 }), { programs, now: NOW });
  const wku = r.programs.find((x) => x.id === 'wku-ug');
  assert.equal(wku.stale, true);
  assert.ok(!wku.costs.lines.some((l) => l.key === 'scholarship'));
  assert.equal(wku.costs.total, 6379000 + 1666000 + 100000);
  assert.equal(wku.costs.total, fresh.costs.total + 1624000);
  assert.deepEqual(wku.costs.scholarshipPending, { level: 3, won: 1624000 });
  assert.equal(scholarshipPendingText(wku.costs, 'ko'), 'TOPIK 3급 장학금 1,624,000원: 확인 필요(90일 경과), 합계에서 빼지 않았습니다');
  const text = buildSummary(r, 'ko');
  assert.doesNotMatch(text, /−1,624,000원/);
  assert.ok(text.includes('대학이 공개한 첫 해 비용: ' + (6379000 + 1666000 + 100000).toLocaleString('en-US') + '원'));
  assert.ok(text.includes(scholarshipPendingText(wku.costs, 'ko')));
  for (const lang of ['en', 'mn']) assert.ok(buildSummary(r, lang).includes(scholarshipPendingText(wku.costs, lang)), lang);
  // 90일 안이면 그대로 뺀다.
  assert.equal(fresh.costs.scholarshipPending, null);
});

test('[2차 P1-6] 전북대 학부의 합계에 빠진 항목은 방학 중 숙식까지 적는다(참빛관은 두 학기 기준)', () => {
  const jb = livePrograms().find((p) => p.id === 'jbnu-ug');
  const miss = costBreakdown(jb, 0).missing;
  assert.equal(missingNames(miss, 'ko').join(', '), '생활비(방학 중 숙식·주말 식비·개인 경비), 보험료');
  assert.equal(missingNames(miss, 'en').join(', '), 'living costs (vacation housing & meals, weekend meals, personal expenses), insurance');
  assert.equal(missingNames(miss, 'mn').join(', '), 'амьжиргааны зардал (амралтын үеийн байр ба хоол, амралтын өдрийн хоол, хувийн зардал), даатгалын хураамж');
  assert.match(buildSummary(evaluate(ready(), { now: NOW }), 'ko'), /합계에 빠진 항목: 생활비\(방학 중 숙식·주말 식비·개인 경비\), 보험료/);
});

test('[2차 P2-3] 「접수 중만 보기」 숨김 안내는 일정 미확인도 세고, 적은 수의 합이 숨긴 수와 같다', () => {
  // 원광대 학부의 접수 날짜를 지운 시험 자료: 일정 미확인(unknown).
  const programs = data.PROGRAMS.map((p) => (p.id === 'wku-ug' ? { ...p, applyRounds: null, applyOpens: null, applyCloses: null } : p));
  const on = evaluate(ready({ openOnly: true }), { programs, now: NOW });
  assert.equal(on.programs.find((x) => x.id === 'wku-ug').window.state, 'unknown');
  assert.deepEqual(on.hidden, { total: 2, closed: 1, before: 0, unknown: 1 });
  assert.equal(hiddenText(on, 'ko'), '접수 중이 아닌 과정 2개를 숨겼습니다(마감 1개, 일정 미확인 1개).');
  assert.equal(hiddenText(on, 'en'), 'Programs not taking applications hidden: 2 (1 closed, 1 with unconfirmed dates).');
  assert.equal(hiddenText(on, 'mn'), 'Бүртгэл авахгүй байгаа 2 хөтөлбөрийг нуулаа (хаагдсан 1, хуваарь тодорхойгүй 1).');
  assert.ok(buildSummary(on, 'ko').includes(hiddenText(on, 'ko')));
  const h = on.hidden;
  assert.equal(h.closed + h.before + h.unknown, h.total);
});

test('[2차 P2-4] 월 생활비 0은 0원 생활비로 반영하고 다시 들어와도 0이 남는다', () => {
  const s = normalizeState({ ...ready(), livingManwon: 0 });
  assert.equal(s.livingManwon, 0);
  const r = evaluate(s, { now: NOW });
  assert.ok(r.programs.every((x) => x.livingYear === 0 && x.myTotal === x.costs.total));
  assert.ok(livingLine(r.programs[0], 'ko').includes('내가 입력한 12개월 생활비 0원'));
  assert.match(buildSummary(r, 'ko'), /예상 월 생활비: 0원/);
  const map = new Map();
  const store = createStore(() => ({ setItem: (k, v) => map.set(k, v), getItem: (k) => map.get(k) ?? null, removeItem: (k) => map.delete(k) }));
  store.save(s);
  assert.equal(store.load().livingManwon, 0);
  const app = readText('app.js');
  assert.match(app, /value: state\.livingManwon !== null \? String\(state\.livingManwon\) : ''/);
});

test('[2차 P2-5 · P2-6 · P2-7] 몽골어 표준 철자와 표현(нөхцөл, Байхгүй, нягтлах)', () => {
  const mn = JSON.stringify(STRINGS.mn);
  assert.doesNotMatch(mn, /нөхцл|Нөхцл/);
  assert.equal(t('mn', 'title'), 'Солонгост суралцах нөхцөл ба эхний жилийн зардал');
  assert.equal(t('mn', 'copy'), 'Суралцах нөхцөлөө хуулах');
  assert.match(t('mn', 'listPreface'), /шалгалтын нөхцөлийг/);
  assert.equal(t('mn', 'topikNone'), 'Байхгүй');
  assert.match(buildSummary(evaluate(ready({ topik: 0 }), { now: NOW }), 'mn'), /Солонгос хэлний түвшин: Байхгүй/);
  assert.doesNotMatch(mn, /Үгүй/);
  assert.equal(t('mn', 'groupReview'), 'Нэмэлт бэлтгэл эсвэл нягтлах хэрэгтэй хөтөлбөр');
  assert.doesNotMatch(mn, /шалгалт хэрэгтэй/);
});

test('[2차 P2-8] 재정 기준을 자동으로 견주지 않을 때도 복사표에 공식 출처 · 주소 · 확인일을 남긴다', () => {
  const rules = data.RULES.map((r) => (r.id === 'finance-d2-local' ? { ...r, inCurrentGuide: false } : r));
  const r = evaluate(ready(), { rules, now: NOW });
  const src = r.hero.staleRule;
  for (const lang of LANGS) {
    const text = buildSummary(r, lang);
    assert.ok(text.includes(t(lang, 'source') + ': ' + (lang === 'ko' ? src.source.title.ko : src.source.title.en) + ' ' + src.source.url + ' (' + t(lang, 'checked') + ' ' + src.checkedAt + ')'), lang);
  }
  // 90일 경과도 같다.
  const old = evaluate(ready(), { now: addDays(data.RULES[0].checkedAt, 91) });
  assert.equal(old.hero.reason, 'staleReason');
  assert.ok(buildSummary(old, 'ko').includes(old.hero.staleRule.source.url + ' (확인한 날 ' + old.hero.staleRule.checkedAt + ')'));
  // 잔고 증명 안내 옆에 주몽골 비자신청센터(KVAC) 주소도 싣는다.
  assert.ok(buildSummary(r, 'ko').includes('주몽골 비자신청센터(KVAC): ' + r.proof.source.url));
});

test('[미학 C1] 약어는 처음 보는 사람도 알게 풀어 적는다(TOPIK · KVAC · KIIP)', () => {
  assert.equal(t('ko', 'q2Hint'), '한국어능력시험(TOPIK) 기준');
  assert.equal(t('en', 'q2Hint'), 'Korean proficiency test (TOPIK)');
  assert.equal(t('mn', 'q2Hint'), 'Солонгос хэлний түвшин тогтоох шалгалт (TOPIK)');
  assert.equal(t('ko', 'kvacName'), '주몽골 비자신청센터(KVAC)');
  assert.equal(t('en', 'kvacName'), 'Korea Visa Application Center (KVAC)');
  assert.equal(t('mn', 'kvacName'), 'Солонгосын визийн мэдүүлгийн төв (KVAC)');
  const ug = evaluate(ready(), { now: NOW });
  const lang = evaluate(ready({ track: 'language' }), { now: NOW });
  // 전주대 영어 요강에 KIIP가 나오는 학부 목록에서만 풀이를 붙인다(정본 자료는 그대로).
  assert.ok(data.PROGRAMS.find((p) => p.id === 'jj-ug').requiresNote.en.includes('KIIP'));
  assert.equal(abbrText(ug, 'ko'), null);
  assert.equal(abbrText(ug, 'en'), 'TOPIK = Korean proficiency test · KIIP = Korea Immigration & Integration Program');
  assert.equal(abbrText(lang, 'en'), null);
  assert.equal(dataNoteText(ug, 'mn'), 'Их сургуулиудын нийтэлсэн мэдээллийг англиар хураангуйлан үзүүлэв. (TOPIK: Солонгос хэлний шалгалт · KIIP: Солонгосын нийгэмд дасан зохицох хөтөлбөр)');
  assert.equal(dataNoteText(lang, 'mn'), 'Их сургуулиудын нийтэлсэн мэдээллийг англиар хураангуйлан үзүүлэв.');
  assert.equal(dataNoteText(ug, 'ko'), null);
  assert.ok(buildSummary(ug, 'en').includes('KIIP = Korea Immigration & Integration Program'));
  assert.ok(buildSummary(ug, 'mn').includes(dataNoteText(ug, 'mn')));
});

test('[미학 C4 · C5] 접힌 조건 한 줄 요약과, 복사표에는 요강 안내 넷(지원 조건 · 비용 · 장학금 · 접수)을 모두 싣는다', () => {
  assert.equal(conditionsLine(ready(), 'ko'), '학부 신입 D-2, TOPIK 3급, 1,600만 원');
  assert.equal(conditionsLine(ready({ topik: 0 }), 'en'), 'Bachelor’s, first year D-2, None, ₩16,000,000');
  assert.equal(conditionsLine(ready({ track: 'language', fundsManwon: 800 }), 'mn'), 'Солонгос хэлний сургалт D-4, TOPIK 3, ₩8,000,000');
  const r = evaluate(ready(), { now: NOW });
  const ko = buildSummary(r, 'ko');
  for (const x of r.programs) {
    for (const key of ['requiresNote', 'costsNote', 'scholarshipNote', 'applyNote']) {
      if (x.program[key]) assert.ok(ko.includes(t('ko', key) + ': ' + x.program[key].ko), x.id + key);
    }
  }
  // 접수 상태는 모든 과정의 머리줄에 같은 자리로 붙는다.
  for (const x of r.programs) assert.ok(ko.includes('(' + x.program.place.ko + ') / ' + windowText(x, 'ko')), x.id);
  for (const lang of LANGS) {
    for (const k of ['cardMore', 'mineEdit', 'statusLabel', 'fundsUnit']) assert.ok(t(lang, k).trim(), lang + k);
  }
});

// ── GPT 6.2 4차 검수 지적 회귀 시험 ──

test('[4차 P1-2] 늦게 거절된 새 방식 복사 뒤 대체 복사(execCommand) 전에 최신인지 먼저 묻는다', () => {
  const app = readText('app.js');
  const body = app.slice(app.indexOf('async function copyText'), app.indexOf('\n}\n', app.indexOf('async function copyText')));
  assert.match(body, /async function copyText\(text, isStillCurrent = \(\) => true\)/);
  const guard = body.indexOf('if (!isStillCurrent()) return false;');
  assert.ok(guard > body.indexOf('writeText') && guard < body.indexOf("execCommand('copy')"), '대체 복사 직전 최신 확인');
  assert.match(app, /const isStillCurrent = \(\) => seq === copySeq && rev === stateRev;/);
});

test('[4차 P1-3] 결과 화면에서 자금을 비우면 결과 화면에 남아 금액 입력 필요로 내리고 이전 금액으로 판정 · 복사하지 않는다', () => {
  // 과정 · 급수가 있으면 자금이 비어도 결과 화면에 남는다(세 가지가 다 있어야 여는 것은 chooseFunds가 지킨다).
  assert.equal(normalizeState({ ...ready({ fundsManwon: null }), screen: 'result' }).screen, 'result');
  assert.equal(normalizeState({ track: 'undergraduate', fundsManwon: null, screen: 'result' }).screen, 'input');
  const r = evaluate(ready({ fundsManwon: null }), { now: NOW });
  assert.equal(r.fundsWon, null);
  assert.equal(r.hero.gap, null);
  assert.ok(r.programs.length > 0);
  for (const x of r.programs) {
    assert.equal(x.financeOk, null, x.id);
    assert.equal(x.fit, false, x.id);
    assert.equal(conditionTexts(x, 'ko')[1].text, t('ko', 'financeCheck'));
  }
  for (const lang of LANGS) for (const k of ['fundsNeeded', 'fundsNeededNote', 'copyNeedsFunds']) assert.ok(t(lang, k).length > 0, lang + ' ' + k);
  const app = readText('app.js');
  assert.match(app, /async function doCopy\(\) \{\n[^\n]*\n {2}if \(state\.fundsManwon === null\) return;/);
  assert.match(app, /disabled: noFunds/);
  assert.match(app, /if \(v !== state\.fundsManwon \|\| v === null\) setState\(\{ fundsManwon: v \}, \{ full: false \}\);/);
});

test('[4차 B6] 몽골어 2번 질문은 짧은 제목과 시험 이름 부제로 나눈다(1화면 · 내 조건 모두)', () => {
  assert.equal(t('mn', 'q2'), 'Одоо солонгос хэлний түвшин хэд вэ?');
  assert.equal(t('mn', 'q2Hint'), 'Солонгос хэлний түвшин тогтоох шалгалт (TOPIK)');
  const app = readText('app.js');
  assert.doesNotMatch(app, /L\('q2'\) \+ ' \(' \+ L\('q2Hint'\) \+ '\)' \}\)/);
  assert.match(app, /L\('q2'\), el\('small', \{ class: 'label-sub', text: L\('q2Hint'\) \}\)/);
});

test('[마감 P1] 화면과 복사표 자정 갱신·일치, popstate 앞으로 가기 복원, 과정·급수 선택 시 needFirst 해제, 1,000원 기준 환율·생활비·KVAC 요약 안내', () => {
  const app = readText('app.js');
  assert.match(app, /if \(lastResult && fresh\.today !== lastResult\.today\) refresh\(\);/);
  assert.match(app, /const summaryText = buildSummary\(lastResult \|\| fresh, state\.lang\);/);
  assert.match(app, /ev\.state && ev\.state\.studyCheck === 'result' && state\.track && state\.topik !== null/);
  assert.match(app, /if \(history\.state\?\.studyCheck !== 'result'\) history\.pushState/);
  assert.match(app, /if \(next\.track && next\.topik !== null\) needFirst = false;/);
  assert.match(t('ko', 'fxPlaceholder'), /2720.*1,000원/);
  assert.match(t('en', 'fxPlaceholder'), /2720.*₩1,000/);
  assert.match(t('mn', 'fxPlaceholder'), /2720.*₩1,000/);
  assert.match(t('ko', 'foldProof', { issued: 14, held: 30 }), /발급일 기준.*심사 끝까지/);
  assert.match(t('mn', 'foldProof', { issued: 14, held: 30 }), /виз мэдүүлэхээс өмнөх.*авсан өдрийн байдлаар.*доод дүнг.*визийн шалгалт дуустал/);
  assert.match(t('ko', 'livingInput'), /기숙사비·포함 식비 제외/);
});

test('[ui2 P1] 탭 복귀 자정 갱신, 조건부 장학금·TOPIK 대체 조건·다음 학기 공개 일정 표기, 몽골 D-4·영문 기본 기준·식비 중복 방지 안내', () => {
  const { hasConditionalScholarship, hasTopikAlternative, hasNextPublishedSchedule } = core;
  const app = readText('app.js');
  assert.match(app, /document\.addEventListener\('visibilitychange'/);
  assert.match(app, /window\.addEventListener\('focus',\s*refreshIfDateChanged\)/);
  const jbnu = data.PROGRAMS.find((p) => p.id === 'jbnu-ug');
  const jj = data.PROGRAMS.find((p) => p.id === 'jj-ug');
  const wkuLang = data.PROGRAMS.find((p) => p.id === 'wku-lang');
  const wkuUg = data.PROGRAMS.find((p) => p.id === 'wku-ug');
  assert.equal(hasConditionalScholarship(jbnu), true);
  assert.equal(hasConditionalScholarship(wkuUg), false);
  assert.equal(hasTopikAlternative(jj), true);
  assert.equal(hasNextPublishedSchedule(wkuLang), true);
  assert.equal(hasNextPublishedSchedule(jbnu), false);
  for (const p of data.PROGRAMS.filter((x) => !x.example)) {
    assert.equal(hasNextPublishedSchedule(p), ['wku-lang', 'jbnu-lang'].includes(p.id), p.id);
  }
  const jbnuLangClosed = evaluate({ track: 'language', topik: 0, fundsManwon: 800, region: 'local' }, { now: new Date('2026-12-26T00:00:00Z') }).programs.find((x) => x.id === 'jbnu-lang');
  assert.match(windowText(jbnuLangClosed, 'ko'), /접수 상세 참고/, '학교가 여름학기 접수일을 이미 올렸다');
  const jbnuUgClosed = evaluate({ track: 'undergraduate', topik: 0, fundsManwon: 1600, region: 'local' }, { now: new Date('2026-12-26T00:00:00Z') }).programs.find((x) => x.id === 'jbnu-ug');
  assert.match(windowText(jbnuUgClosed, 'ko'), /다음 학기 요강 대기/);
  const rUg = evaluate({ track: 'undergraduate', topik: 0, fundsManwon: 1600, region: 'local' }, { now: new Date('2026-12-07T00:00:00Z') });
  const jjItem = rUg.programs.find((x) => x.id === 'jj-ug');
  assert.match(conditionTexts(jjItem, 'ko')[0].text, /대체 조건/);
  assert.match(conditionTexts(jjItem, 'en')[0].text, /alternative/i);
  const rLang = evaluate({ track: 'language', topik: 0, fundsManwon: 800, region: 'local' }, { now: new Date('2026-12-29T00:00:00Z') });
  const wkuItem = rLang.programs.find((x) => x.id === 'wku-lang');
  assert.match(windowText(wkuItem, 'ko'), /접수 상세 참고/);
  assert.doesNotMatch(windowText(wkuItem, 'ko'), /요강 대기/);
  assert.match(t('en', 'heroEqual'), /base amount/i);
  assert.match(t('mn', 'proofD4', { issued: 14, held: 30 }), /банкны дансны хуулга[\s\S]*3 сарын гүйлгээний хуулгыг/);
});

// ── Slice 2: 세부 생활비 · 초기 정착비 · 결과 카드 ──

const CARD_FORBIDDEN = /[·—–]/;
const NEW_KEYS = ['extras', 'livingDetailNote', 'livingPresetLocal', 'livingPresetMetro', 'livingClear', 'housingInput', 'foodInput', 'transitInput',
  'healthInsInput', 'settlementInput', 'settlementPlaceholder', 'settlementError', 'totalLineFull', 'totalLineSettlementOnly', 'summarySettlement',
  'summaryEstimatedTotal', 'saveCard', 'cardSaved', 'cardShared', 'cardFailed', 'cardLabel', 'cardFactTrack', 'cardFactTopik', 'cardFactMatch',
  'cardMatchCount', 'cardTotalLabel', 'cardOfficialOnlyLabel', 'cardFootnote'];
const parts = (h, f, tr, hi) => ({ housingManwon: h, foodManwon: f, transitManwon: tr, healthInsManwon: hi });
const fakeMeasureAt = (font, s) => {
  const size = Number(/(\d+)px/.exec(font)[1]);
  return Array.from(String(s)).reduce((w, ch) => w + (ch.codePointAt(0) > 0x2E7F ? size : size * 0.62), 0);
};

test('[S2] 새 문구는 세 언어 모두 있고 가운뎃점 · 줄표가 없으며 확정 문구 그대로다', () => {
  for (const lang of LANGS) {
    for (const k of NEW_KEYS) {
      assert.ok(Object.hasOwn(STRINGS[lang], k) && STRINGS[lang][k].trim(), lang + ' ' + k);
      assert.doesNotMatch(STRINGS[lang][k], CARD_FORBIDDEN, lang + ' ' + k);
    }
  }
  assert.equal(t('ko', 'extras'), '내 예상 생활비, 초기 정착비와 은행 환율 계산');
  assert.equal(t('ko', 'livingDetailNote'), '아래 금액은 대학 공식 비용이 아니라 본인이 넣는 예상치예요. 기숙사나 식사가 이미 포함된 과정이면 주거비나 식비를 0으로 비워 두세요.');
  assert.equal(t('en', 'settlementError', { max: '1,000' }), 'Please enter a whole number from 0 to 1,000.');
  assert.equal(t('mn', 'cardTotalLabel'), 'Эхний жилийн нийт зардлын баримжаа');
  for (const lang of LANGS) assert.ok(t(lang, 'livingSumError').includes('{max}'), lang + ' livingSumError');
  assert.equal(t('ko', 'cardSaved'), '유학 비용 확인 카드(PNG)를 저장했습니다.');
  assert.equal(t('en', 'cardLabel'), 'SYNK PATH 60s Study Check');
  assert.equal(t('mn', 'cardMatchCount', { n: 2 }), '2 хөтөлбөр');
});

test('[F6] 세부 네 칸: 합계 초과 뒤 다른 칸을 낮추면 네 칸을 모두 다시 읽어 화면과 상태가 같아진다(1500, 400, 200, 다시 300)', () => {
  const raws = { housing: '', food: '', transit: '', healthIns: '' };
  let s = normalizeState(ready());
  const type = (k, text) => {
    raws[k] = text;
    const r = core.livingPartsPatch(raws, k);
    s = normalizeState({ ...s, ...r.patch });
    return r;
  };
  assert.equal(type('housing', '1500').over, false);
  assert.equal(s.livingManwon, 1500);
  assert.equal(type('food', '400').over, false);
  assert.equal(s.livingManwon, 1900);
  // 교통 200은 합 2,100이라 받지 않고 합계 오류를 띄운다(상태는 1,900 그대로)
  const over = type('transit', '200');
  assert.equal(over.over, true);
  assert.equal(s.transitManwon, null);
  assert.equal(s.livingManwon, 1900);
  // 식비를 300으로 낮추면 화면에 남은 교통 200까지 함께 받아 2,000이 된다
  const back = type('food', '300');
  assert.equal(back.over, false);
  assert.deepEqual([s.housingManwon, s.foodManwon, s.transitManwon, s.healthInsManwon], [1500, 300, 200, null]);
  assert.equal(s.livingManwon, core.MAX_LIVING_MANWON);
  // 틀린 글은 그 칸만 비우고 알린다, 네 칸을 모두 지우면 합도 비운다
  const bad = type('healthIns', '1,0');
  assert.equal(bad.invalid.healthIns, true);
  assert.equal(s.livingManwon, 2000);
  for (const k of Object.keys(raws)) type(k, '');
  assert.equal(s.livingManwon, null);
});

test('[S2] 세부 네 칸의 합이 월 생활비가 되고 상한에서 자르며, 틀린 세부 값은 버린다', () => {
  const s = normalizeState({ ...ready(), ...parts(20, 25, 10, 10), livingManwon: 999 });
  assert.equal(s.livingManwon, 65);
  assert.equal(core.sumLivingParts(s), 65);
  // 한 칸만 적어도 그 값이 합이다(나머지 빈칸은 0으로 셈하되 null로 남긴다)
  const one = normalizeState({ ...ready(), foodManwon: 30 });
  assert.equal(one.livingManwon, 30);
  assert.equal(one.housingManwon, null);
  // 합이 상한을 넘으면 말없이 자르지 않는다: 넘침을 알리고, 저장값이면 세부 칸과 월 생활비를 함께 비운다
  assert.equal(core.isLivingSumOver(parts(1500, 600, 0, 0)), true);
  assert.equal(core.sumLivingParts(parts(1500, 600, 0, 0)), null);
  const over = normalizeState({ ...ready(), ...parts(1500, 600, 0, 0) });
  assert.equal(over.livingManwon, null);
  assert.deepEqual(core.LIVING_PARTS.map((k) => over[k + 'Manwon']), [null, null, null, null]);
  assert.equal(core.isLivingSumOver(parts(1500, 500, 0, 0)), false);
  assert.equal(normalizeState({ ...ready(), ...parts(1500, 500, 0, 0) }).livingManwon, core.MAX_LIVING_MANWON);
  for (const bad of [-1, 2.5, '20', NaN, core.MAX_LIVING_MANWON + 1]) {
    assert.equal(normalizeState({ ...ready(), housingManwon: bad }).housingManwon, null, String(bad));
  }
  const r = evaluate(s, { now: NOW });
  const jj = r.programs.find((x) => x.id === 'jj-ug');
  assert.equal(jj.livingYear, 65 * 10000 * 12);
  assert.equal(jj.myTotal, jj.costs.total + 7800000);
  // 대학 공개 비용 합계는 내 예상치로 바뀌지 않는다
  assert.equal(jj.costs.total, evaluate(ready(), { now: NOW }).programs.find((x) => x.id === 'jj-ug').costs.total);
});

test('[S2] 초기 정착비는 한 번만 더하고 생활비와 함께면 전체 줄, 정착비만이면 정착비 줄을 쓴다', () => {
  const both = evaluate({ ...ready(), livingManwon: 65, settlementManwon: 150 }, { now: NOW });
  const jj = both.programs.find((x) => x.id === 'jj-ug');
  assert.equal(jj.settlementWon, 1500000);
  assert.equal(both.settlementWon, 1500000);
  assert.equal(jj.myTotal, jj.costs.total + 7800000 + 1500000);
  const w = (n) => n.toLocaleString('en-US');
  assert.equal(livingLine(jj, 'ko'), `대학 공개 비용 ${w(jj.costs.total)}원 + 내 예상 12개월 생활비 7,800,000원 + 초기 정착비 1,500,000원 = 내 첫 해 예상 총비용 ${w(jj.myTotal)}원`);
  assert.match(livingLine(jj, 'en'), /^Published university costs ₩[\d,]+ \+ your 12-month living ₩7,800,000 \+ initial setup ₩1,500,000 = your estimated first-year total ₩[\d,]+$/);
  assert.match(livingLine(jj, 'mn'), /12 сарын амьжиргаа ₩7,800,000 \+ эхний суурьших зардал ₩1,500,000/);
  const summary = buildSummary(both, 'ko');
  assert.match(summary, /예상 월 생활비: 650,000원/);
  assert.match(summary, /예상 초기 정착비: 1,500,000원/);
  assert.ok(summary.includes(livingLine(jj, 'ko')));
  const only = evaluate({ ...ready(), settlementManwon: 150 }, { now: NOW });
  const o = only.programs.find((x) => x.id === 'jj-ug');
  assert.equal(o.livingYear, null);
  assert.equal(o.myTotal, o.costs.total + 1500000);
  assert.equal(livingLine(o, 'ko'), `대학 공개 비용 ${w(o.costs.total)}원 + 내 예상 초기 정착비 1,500,000원 = 내 첫 해 예상 총비용 ${w(o.myTotal)}원`);
  assert.doesNotMatch(buildSummary(only, 'ko'), /예상 월 생활비/);
  assert.equal(normalizeState({ ...ready(), settlementManwon: core.MAX_SETTLEMENT_MANWON }).settlementManwon, 5000);
  assert.equal(normalizeState({ ...ready(), settlementManwon: 5001 }).settlementManwon, null);
  assert.equal(core.MAX_SETTLEMENT_MANWON, 5000);
});

test('[S2] 월 생활비 총액만 적은 예전 상태는 그대로 보존된다(세부 칸 null, 정착비 null, 예전 줄)', () => {
  const s = normalizeState({ ...ready(), livingManwon: 80 });
  assert.equal(s.livingManwon, 80);
  for (const k of ['housingManwon', 'foodManwon', 'transitManwon', 'healthInsManwon', 'settlementManwon']) assert.equal(s[k], null, k);
  const r = evaluate(s, { now: NOW });
  for (const x of r.programs) {
    assert.equal(x.settlementWon, null);
    assert.equal(x.myTotal, x.costs.total + 9600000);
    assert.match(livingLine(x, 'ko'), /^대학 공개 비용 .+ \+ 내가 입력한 12개월 생활비 9,600,000원 = 내 예상 합계 /);
  }
  assert.doesNotMatch(buildSummary(r, 'ko'), /초기 정착비/);
  // 예전 세션에 저장된 값(새 칸이 아예 없음)도 그대로 읽는다
  const map = new Map([[STORAGE_KEY, JSON.stringify({ ...ready(), livingManwon: 80, lang: 'ko' })]]);
  const store = createStore(() => ({ setItem: (k, v) => map.set(k, v), getItem: (k) => map.get(k) ?? null, removeItem: (k) => map.delete(k) }));
  assert.equal(store.load().livingManwon, 80);
  assert.equal(store.load().settlementManwon, null);
});

test('[S2] 0만 원 입력과 빈칸(null)을 나눈다', () => {
  const zero = evaluate({ ...ready(), settlementManwon: 0 }, { now: NOW });
  assert.ok(zero.programs.every((x) => x.settlementWon === 0 && x.myTotal === x.costs.total));
  assert.match(livingLine(zero.programs[0], 'ko'), /내 예상 초기 정착비 0원/);
  assert.match(buildSummary(zero, 'ko'), /예상 초기 정착비: 0원/);
  const none = evaluate(ready(), { now: NOW });
  assert.ok(none.programs.every((x) => x.settlementWon === null && x.myTotal === null && livingLine(x, 'ko') === null));
  const zeroPart = normalizeState({ ...ready(), housingManwon: 0 });
  assert.equal(zeroPart.livingManwon, 0);
  assert.equal(zeroPart.housingManwon, 0);
  assert.equal(normalizeState({ ...ready(), ...parts(null, null, null, null) }).livingManwon, null);
});

test('[S2] 참고 프리셋은 손님이 고치는 값이고 지방 월 65 · 초기 150, 수도권 월 90 · 초기 250이며 비우기는 모두 null', () => {
  assert.deepEqual(JSON.parse(JSON.stringify(core.LIVING_PRESETS)), {
    local: { housing: 20, food: 25, transit: 10, healthIns: 10, settlement: 150 },
    metro: { housing: 40, food: 30, transit: 10, healthIns: 10, settlement: 250 }
  });
  const local = normalizeState({ ...ready(), ...core.presetPatch('local') });
  assert.equal(local.livingManwon, 65);
  assert.equal(local.settlementManwon, 150);
  const metro = normalizeState({ ...ready(), ...core.presetPatch('metro') });
  assert.equal(metro.livingManwon, 90);
  assert.equal(metro.settlementManwon, 250);
  // 프리셋 뒤에 한 칸을 고치면 합이 따라간다
  assert.equal(normalizeState({ ...metro, housingManwon: 55 }).livingManwon, 105);
  assert.deepEqual(core.presetPatch('nope'), {});
  const cleared = normalizeState({ ...metro, ...core.clearEstimatesPatch() });
  for (const k of ['livingManwon', 'housingManwon', 'foodManwon', 'transitManwon', 'healthInsManwon', 'settlementManwon']) assert.equal(cleared[k], null, k);
  // 프리셋 금액은 화면 원천에서 대학 자료(generated)가 아니라 core.mjs의 참고값 한 곳에만 있다
  assert.match(t('ko', 'livingPresetLocal'), /월 65만, 초기 150만/);
  assert.match(t('ko', 'livingPresetMetro'), /월 90만, 초기 250만/);
});

test('[S2] 결과 카드: ko · en · mn 모델이 유효하고 금지 문자 · 개인정보가 없으며 내 예상치와 대학 공개 비용 범위를 나눈다', async () => {
  const card = await import('./share-card.mjs');
  const cases = [
    ready(), ready({ track: 'language', topik: 0, fundsManwon: 800 }), ready({ fundsManwon: 500, region: 'metro' }),
    { ...ready(), livingManwon: 65, settlementManwon: 150 }, { ...ready(), settlementManwon: 0 }, { ...ready(), ...parts(40, 30, 10, 10) },
    { ...ready(), openOnly: true, livingManwon: 90 }
  ];
  for (const st of cases) {
    const r = evaluate(st, { now: NOW });
    const mine = r.programs.some((x) => x.myTotal !== null);
    for (const lang of LANGS) {
      const m = card.buildShareCardModel(r, lang);
      assert.ok(m, lang + JSON.stringify(st));
      assert.equal(m.width, 1080);
      assert.equal(m.height, 1350);
      assert.equal(m.fileName, 'synk-study-check-result.png');
      assert.equal(m.url, 'synk.im/study-abroad/check/');
      assert.equal(m.label, t(lang, 'cardLabel'));
      assert.equal(m.note, t(lang, 'cardFootnote').replace(/\s*[·—–]\s*/g, ', '));
      assert.deepEqual(m.facts.map(([k]) => k), [t(lang, 'cardFactTrack'), t(lang, 'cardFactTopik'), t(lang, 'cardFactMatch')]);
      assert.equal(m.facts[2][1], t(lang, card.matchCountKey(r.groups.fit.length, lang), { n: r.groups.fit.length }));
      assert.equal(m.footLabel, t(lang, !mine ? 'cardOfficialOnlyLabel' : r.settlementWon !== null ? 'cardTotalLabel' : 'cardLivingTotalLabel'));
      assert.equal(m.estimated, mine);
      const text = JSON.stringify(m);
      assert.doesNotMatch(text, CARD_FORBIDDEN, lang);
      for (const k of ['email', 'memo', 'phone', 'name', 'fxRate', 'state']) assert.ok(!Object.hasOwn(m, k), k);
      const { ops, bottom } = card.planShareCard(m, fakeMeasureAt);
      assert.ok(bottom <= card.CONTENT_BOTTOM, `${lang} 본문 넘침 ${bottom}`);
      for (const op of ops.filter((o) => o.kind === 'text')) {
        assert.doesNotMatch(op.text, CARD_FORBIDDEN);
        assert.ok(fakeMeasureAt(op.font, op.text) <= op.box.width + 0.5, `${lang} 칸 넘침: ${op.text}`);
      }
    }
  }
  // 범위: 대학 공개 비용만이면 costs.total의 최소 ~ 최대, 내 예상치가 있으면 myTotal의 최소 ~ 최대
  const off = evaluate(ready(), { now: NOW });
  const totals = [...off.groups.fit, ...off.groups.review].map((x) => x.costs.total);
  const rangeOff = card.cardCostRange(off);
  assert.deepEqual([rangeOff.mine, rangeOff.min, rangeOff.max], [false, Math.min(...totals), Math.max(...totals)]);
  const on = evaluate({ ...ready(), livingManwon: 65, settlementManwon: 150 }, { now: NOW });
  const rangeOn = card.cardCostRange(on);
  assert.equal(rangeOn.mine, true);
  assert.equal(rangeOn.min, Math.min(...totals) + 7800000 + 1500000);
  // 영어 과정 수는 1개면 단수
  assert.equal(t('en', card.matchCountKey(1, 'en'), { n: 1 }), '1 program');
  assert.equal(t('en', card.matchCountKey(2, 'en'), { n: 2 }), '2 programs');
  assert.equal(t('ko', card.matchCountKey(1, 'ko'), { n: 1 }), '1개 과정');
  const oneFit = { ...off, groups: { ...off.groups, fit: off.groups.fit.slice(0, 1) } };
  assert.equal(card.buildShareCardModel(oneFit, 'en').facts[2][1], '1 program');
  // 범위 이름은 화면 줄과 같은 말: 생활비만이면 livingLine의 「내 예상 합계」, 정착비까지면 「내 첫 해 예상 총비용」
  const livingOnly = evaluate({ ...ready(), livingManwon: 65 }, { now: NOW });
  assert.equal(card.buildShareCardModel(livingOnly, 'ko').footLabel, '내 예상 합계 범위');
  assert.ok(core.livingLine(livingOnly.programs.find((x) => x.myTotal !== null), 'ko').includes('내 예상 합계'));
  assert.equal(card.buildShareCardModel(on, 'ko').footLabel, '내 첫 해 예상 총비용 범위');
  assert.ok(core.livingLine(on.programs.find((x) => x.myTotal !== null), 'ko').includes('내 첫 해 예상 총비용'));
  // myTotal이 null인 과정이 섞여도 0원이나 NaN을 내지 않는다
  const mixed = { programs: [{ myTotal: null, costs: { total: 5000000 } }, { myTotal: 9000000, costs: { total: 7000000 } }, { myTotal: null, costs: null }] };
  assert.deepEqual(card.cardCostRange(mixed), { mine: true, min: 5000000, max: 9000000 });
  assert.equal(card.cardCostRange({ programs: [{ myTotal: null, costs: null }] }), null);
  // 자금이 비면 카드를 만들지 않는다
  assert.equal(card.buildShareCardModel(evaluate(ready({ fundsManwon: null }), { now: NOW }), 'ko'), null);
  assert.equal(card.buildShareCardModel(off, 'fr'), null);
  // 몽골어 카드는 키릴 글자를 담고 글꼴 목록은 이 화면 글꼴 뒤에 SUIT, Inter Tight, 시스템 산세리프로 내려간다
  assert.match(JSON.stringify(card.buildShareCardModel(off, 'mn')), /[Ѐ-ӿ]/);
  assert.equal(card.CARD_FONT_FAMILY, '"Study SUIT", "Study Inter Tight", SUIT, "Inter Tight", sans-serif');
  assert.deepEqual(card.CARD_COLORS, { bg: '#0B0B0B', ink: '#FFFFFF', gold: '#FED027', muted: '#A8A8A8', hair: 'rgba(255,255,255,0.18)' });
});

test('[S2] 화면 원천: ?v=12 통일, canonical · JSON-LD, 카드 단추는 자금이 비면 막히고 서버로 보내지 않으며, 예상치 위에 공식 금액 아님 안내', () => {
  const app = readText('app.js');
  const html = readText('index.html');
  const card = readText('share-card.mjs');
  const coreSrc = readText('core.mjs');
  assert.match(html, /<link rel="stylesheet" href="\.\/style\.css\?v=12">/);
  assert.match(html, /<script type="module" src="\.\/app\.js\?v=12"><\/script>/);
  for (const [f, src] of [['app.js', app], ['core.mjs', coreSrc], ['share-card.mjs', card]]) {
    for (const m of src.matchAll(/from '(\.\/[^']+)'/g)) {
      if (m[1].startsWith('./generated/')) assert.doesNotMatch(m[1], /\?v=/, f + ' ' + m[1]);
      else assert.match(m[1], /\?v=12$/, f + ' ' + m[1]);
    }
  }
  assert.match(app, /^import \{ buildShareCardModel, saveShareCard \} from '\.\/share-card\.mjs\?v=12';$/m);
  assert.match(html, /<link rel="canonical" href="https:\/\/synk\.im\/study-abroad\/check\/">/);
  const ld = JSON.parse(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(html)[1]);
  const byType = Object.fromEntries(ld['@graph'].map((x) => [x['@type'], x]));
  assert.deepEqual(byType.WebApplication.inLanguage, ['ko', 'en', 'mn']);
  assert.equal(byType.WebApplication.isAccessibleForFree, true);
  assert.equal(byType.WebApplication.url, 'https://synk.im/study-abroad/check/');
  assert.ok(byType.Organization);
  assert.match(app, /id: 'btn-card', class: 'cta-card', 'data-key': 'card', disabled: noFunds,/);
  assert.match(app, /id: 'card-note', class: [^\n]*role: 'status', 'aria-live': 'polite'/);
  // 세부 생활비는 한 칸을 고칠 때마다 네 칸을 모두 다시 읽고(livingPartsPatch), 합계가 상한을 넘을 때만 #living-err에 합계 오류를 띄운다
  assert.match(app, /id: 'living-err', class: 'err'/);
  assert.match(app, /L\(over \? 'livingSumError' : 'livingError', livingMax\)/);
  assert.match(app, /const raws = Object\.fromEntries\(LIVING_PARTS\.map\(\(p\) => \[p, partInputs\[p\]\.value\]\)\);/);
  assert.match(app, /const \{ patch, over, invalid \} = livingPartsPatch\(raws, k\);/);
  assert.match(app, /livingErr\.hidden = !over;/);
  assert.match(app, /async function doSaveCard\(\) \{\n {2}if \(state\.fundsManwon === null \|\| cardBusy\) return;/);
  assert.doesNotMatch(card, /fetch\(|XMLHttpRequest|sendBeacon|WebSocket|localStorage|sessionStorage/);
  // 내 예상치 묶음은 「대학 공식 금액 아님」 안내가 맨 위에 온다
  const est = app.slice(app.indexOf("el('div', { class: 'estimates'"));
  assert.ok(est.indexOf("L('livingDetailNote')") < est.indexOf('presets') && est.indexOf('presets') < est.indexOf('partBlocks'));
  // 총액 칸을 직접 고치면 세부 칸을 비운다
  assert.match(app, /patch\[k \+ 'Manwon'\] = null;\n {6}partInputs\[k\]\.value = '';/);
  const css = readText('style.css');
  assert.match(css, /\.cta-card\{[^}]*border:1px solid #0b0b0b;border-radius:var\(--r-md\)/);
  assert.match(css, /\.cta-card\{[^}]*background:#ffffff;color:#0b0b0b;/);
  assert.match(css, /\.cta-card:hover,\.cta-card:focus-visible\{background:#FED027;border-color:#0b0b0b;color:#0b0b0b\}/);
  // 월 세부 4칸은 2×2 대칭 격자(좁은 휴대폰 1열)
  assert.match(css, /\.parts\{display:grid;grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
  assert.match(css, /@media \(max-width:359px\)\{\.parts\{grid-template-columns:minmax\(0,1fr\)\}\}/);
});

// ── 몽골어 유학 쪽에서 들어오기(장 261214-MARKETING-path-mn-search-pages) ──

test('주소 끝의 #mn이 저장된 언어와 기기 언어보다 먼저다', () => {
  const { hashLang } = i18n;
  assert.equal(hashLang('#mn'), 'mn');
  assert.equal(hashLang('#MN'), 'mn');
  assert.equal(hashLang('#en'), 'en');
  for (const h of ['', '#', '#vi', '#mn-x', '#result', 'mn', null, undefined]) assert.equal(hashLang(h), null, String(h));
  // 저장된 언어가 영어인 기기: 앱의 시작 순서(load → #언어 → 저장)를 그대로 돌린다
  const box = new Map();
  const storage = { getItem: (k) => box.get(k) ?? null, setItem: (k, v) => box.set(k, String(v)), removeItem: (k) => box.delete(k) };
  const store = createStore(() => storage);
  store.save({ ...core.DEFAULT_STATE, lang: 'en' });
  let state = store.load();
  assert.equal(state.lang, 'en');
  const urlLang = hashLang('#mn');
  if (urlLang) state = store.save({ ...state, lang: urlLang });
  assert.equal(state.lang, 'mn');
  assert.equal(store.load().lang, 'mn', '새로 고쳐도 몽골어');
  // app.js가 같은 순서로 쓰는지: #언어를 detectLang보다 먼저 읽고, 읽으면 저장하고 주소에서 지운다
  const app = readText('app.js');
  const head = app.slice(0, app.indexOf('let fundsError'));
  assert.match(head, /const urlLang = hashLang\(location\.hash\);/);
  assert.match(head, /\nif \(urlLang\) \{\n  state = store\.save\(\{ \.\.\.state, lang: urlLang \}\);\n/);
  assert.match(head, /if \(!saidLang \|\| saidLang === urlLang\) dropHash\(\);/);
  assert.match(head, /const dropHash = \(\) => \{ try \{ history\.replaceState\(history\.state, '', location\.pathname \+ location\.search\); \}/);
  // 주소에 말이 없으면 어느 SYNK 앱에서든 나중에 고르신 말, 이 앱에 남은 말, 기기 언어의 차례로 연다
  assert.match(head, /\} else state = \{ \.\.\.state, lang: saidLang \?\? state\.lang \?\? detectLang\(navigator\) \};/);
  assert.ok(head.indexOf('hashLang(location.hash)') < head.indexOf('detectLang(navigator)'));
});

test('몽골어 화면 결과 아래에만 대학별 몽골어 쪽으로 가는 글 링크 하나가 있다', () => {
  assert.equal(t('mn', 'mnPagesLink'), 'Их сургууль бүрийн зардлыг монголоор унших');
  const app = readText('app.js');
  const body = app.slice(app.indexOf('function listContent'), app.indexOf('\n}\n', app.indexOf('function listContent')));
  assert.match(body, /if \(state\.lang === 'mn'\) kids\.push\(el\('p', \{ class: 'mn-pages' \}, el\('a', \{ href: '\/study-abroad\/mn\/', hreflang: 'mn'/);
  assert.equal(app.split('/study-abroad/mn/').length - 1, 2, '주석 한 번과 링크 한 번');
  assert.match(readText('style.css'), /\.mn-pages a\{/);
});
