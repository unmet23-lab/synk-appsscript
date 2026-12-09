// SYNK Filter 정적 검사 (WaveC v0.6 6.2절 synk-filter-static)
// 기기 TTS 0줄, 외부 CDN 0개, CSP 메타, MAIN_CAP 동결, 확정 문구표 규칙, 사유 전수 매핑, innerHTML 0, 단일 출구,
// 공용 PII 사본 바이트 일치와 solio-mentor-model 동등성, 타 체험 저장소 열쇠 열거 경계.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FILTER = path.join(ROOT, 'experiences/synk-filter');
const rel = (p) => path.relative(ROOT, p);

function walk(dir, filter = () => true, out = []) {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name.startsWith('.')) continue;
    const p = path.join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) walk(p, filter, out);
    else if (filter(p)) out.push(p);
  }
  return out;
}
const CODE_EXT = /\.(mjs|js|cjs|html|css|json|webmanifest)$/;
const filterFiles = walk(FILTER, (p) => CODE_EXT.test(p));
const read = (p) => readFileSync(p, 'utf8').replaceAll('\r\n', '\n'); // 윈도우에서 CRLF로 받은 파일도 같은 글로 본다

const { FILTER_COPY, BLOCKED_REASONS, UNREADABLE_REASONS, ERROR_TO_REASON, REASON_TO_ERROR, copyViolations } = await import('../experiences/synk-filter/core/copy.mjs');
const { CAP, select } = await import('../experiences/synk-filter/core/cap3-selector.mjs');

test('기기 TTS(speechSynthesis, SpeechSynthesisUtterance)가 Filter 코드에 0줄', () => {
  const bad = filterFiles.filter((p) => !p.includes(`${path.sep}qa${path.sep}`)).filter((p) => /speechSynthesis|SpeechSynthesisUtterance/.test(read(p)));
  assert.deepEqual(bad.map(rel), []);
});

test('외부 CDN 0개: script · link · @import · url()이 모두 자기 출처', () => {
  const bad = [];
  for (const p of filterFiles) {
    const s = read(p);
    for (const m of s.matchAll(/<(?:script|link)\b[^>]*(?:src|href)\s*=\s*["']?(https?:)?\/\//gi)) bad.push(`${rel(p)} ${m[0]}`);
    for (const m of s.matchAll(/@import\s+(?:url\()?["']?https?:\/\//gi)) bad.push(`${rel(p)} ${m[0]}`);
    for (const m of s.matchAll(/url\(\s*["']?https?:\/\//gi)) bad.push(`${rel(p)} ${m[0]}`);
  }
  assert.deepEqual(bad, []);
});

test('코드 속 http · https 주소는 허용 목록(synk.im, filter.synk.im, filter-meta.synk.im, youtube oEmbed, 예약 도메인)만', () => {
  // 예약 도메인은 example.com · example.test · example.org 자체나 그 하위만 허용한다(notexample.com 같은 이웃 이름은 걸린다).
  const host = /^https?:\/\/([^/:?#;"'`\s]+)/;
  const reserved = /(?:^|\.)example\.(?:com|test|org)$|\.(?:test|invalid)$/;
  const fixed = /^https:\/\/(?:synk\.im|filter\.synk\.im|filter-meta\.synk\.im|www\.youtube\.com\/oembed)(?:[/:?#;"'`]|$)/;
  const bad = [];
  for (const p of filterFiles.filter((f) => /\.(mjs|html|css)$/.test(f) && !f.includes(`${path.sep}qa${path.sep}`) && !f.includes(`${path.sep}server${path.sep}`))) {
    for (const m of read(p).matchAll(/https?:\/\/[^\s"'`)<>]+/g)) {
      const u = m[0];
      if (/^https?:\/\/(?:<|\$\{)/.test(u)) continue;
      if (fixed.test(u)) continue;
      const hm = host.exec(u);
      if (hm && reserved.test(hm[1].toLowerCase())) continue;
      bad.push(`${rel(p)} ${u}`);
    }
  }
  assert.deepEqual(bad, []);
});

test('index.html에 CSP 메타가 있고 자기 출처와 정해진 연결처만 허용(인라인 스크립트 · 스타일 없음)', () => {
  const html = read(path.join(FILTER, 'index.html'));
  const m = /<meta http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(html);
  assert.ok(m, 'CSP 메타');
  assert.equal(m[1], "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self' https://filter-meta.synk.im https://filter.synk.im https://synk.im; object-src 'none'; base-uri 'self'");
  assert.ok(!/unsafe-inline|unsafe-eval/.test(m[1]));
  // 인라인 스크립트 · 스타일 · on* 속성이 없어야 CSP 아래에서 그대로 돈다.
  for (const s of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) { assert.match(s[1], /\bsrc=/, '인라인 script'); assert.equal(s[2].trim(), ''); }
  assert.ok(!/<style\b/i.test(html), '인라인 style 요소');
  assert.ok(!/\sstyle\s*=/i.test(html), 'style 속성');
  assert.ok(!/\son[a-z]+\s*=/i.test(html), 'on* 속성');
  const app = read(path.join(FILTER, 'app.mjs'));
  assert.ok(!/setAttribute\(\s*['"]style['"]|\bstyle:\s*['"`]|\.style\.cssText|cssText\s*=/.test(app), 'app.mjs가 style 속성 문자열을 쓰지 않음');
});

test('MAIN_CAP은 고정 상수 3이고 바꿀 수 없으며 options.cap을 넣어도 3장 이하', () => {
  assert.ok(Object.isFrozen(CAP));
  assert.equal(CAP.MAIN_CAP, 3);
  assert.throws(() => { 'use strict'; CAP.MAIN_CAP = 10; });
  assert.equal(CAP.MAIN_CAP, 3);
  const mk = (i) => ({ itemId: `it_${String(i).padStart(12, '0')}`, goalId: 'g1', kind: 'opportunity', pre: 'candidate', perGoal: { g1: 0.9 },
    score: { S: 0.9 - i * 0.01, G: 0.9, G_base: 0.9, A: 0.5, U: 0.8, N: 1 }, explain: { goalTerms: [], actionTerms: [], topTerms: [], dateHit: null },
    item: { itemId: `it_${String(i).padStart(12, '0')}`, kind: 'url', sourceKey: `s${i}.example.com`, title: `서로 다른 제목 ${i}번 ${'가나다라마바사'.slice(i % 5)}`, url: `https://s${i}.example.com/a`, fetchState: 'ok', dayKey: '2026-12-09', scoreTerms: { terms: [] }, cardPreview: { kind: 'none', facts: [] } } });
  const scored = Array.from({ length: 8 }, (_, i) => mk(i));
  const r = select(scored, [], { today: '2026-12-09', now: Date.UTC(2026, 11, 9, 3), cap: 10, options: { cap: 10 } });
  assert.ok(r.main.length <= 3);
  assert.ok(r.check.ok);
  const src = read(path.join(FILTER, 'core/cap3-selector.mjs'));
  assert.ok(/Object\.freeze\(\{\s*MAIN_CAP:\s*3,/.test(src));
});

function strings(v, out = []) {
  if (typeof v === 'string') out.push(v);
  else if (Array.isArray(v)) v.forEach((x) => strings(x, out));
  else if (v && typeof v === 'object') Object.values(v).forEach((x) => strings(x, out));
  return out;
}

test('FILTER_COPY 전체가 금지 기호(가운뎃점, 줄표, 빗금, 느낌표)와 AI 상투구 0건이고 얼어 있음', () => {
  const all = strings(FILTER_COPY);
  assert.ok(all.length > 100);
  const bad = all.filter((s) => copyViolations(s).length);
  assert.deepEqual(bad, []);
  assert.ok(Object.isFrozen(FILTER_COPY) && Object.isFrozen(FILTER_COPY.errors) && Object.isFrozen(FILTER_COPY.reasons));
});

test('blocked 9종과 unreadable 5종이 이유 문구에 전수 매핑되고 errorCode ↔ reasonCode가 1:1', () => {
  assert.equal(BLOCKED_REASONS.length, 9);
  assert.equal(UNREADABLE_REASONS.length, 5);
  for (const r of [...BLOCKED_REASONS, ...UNREADABLE_REASONS]) assert.equal(typeof FILTER_COPY.reasons[r], 'string', r);
  const reasons = Object.values(ERROR_TO_REASON);
  assert.equal(new Set(reasons).size, reasons.length);
  assert.deepEqual([...reasons].sort(), [...BLOCKED_REASONS, ...UNREADABLE_REASONS].sort());
  for (const [e, r] of Object.entries(ERROR_TO_REASON)) assert.equal(REASON_TO_ERROR[r], e);
  for (const r of ['over_cap_score', 'over_cap_source', 'over_cap_diversity', 'swapped_out', 'swapped_by_rescue', 'recovered', 'off_goal', 'low_score', 'excluded_term', 'dup_url', 'dup_title', 'seen_before', 'promo_disclosure', 'promo_wire', 'promo_affiliate', 'lowq_clickbait', 'lowq_thin', 'user_discard']) {
    assert.equal(typeof FILTER_COPY.reasons[r], 'string', r);
  }
});

test('설계 5.1절 오류 코드 20개가 전수 존재', () => {
  const codes = ['NO_GOALS', 'TOO_MANY_GOALS', 'TOO_MANY_ITEMS', 'DAILY_LIMIT', 'URL_BLOCKED', 'URL_UNREADABLE', 'FETCH_RATE_LIMIT_MINUTE', 'FETCH_RATE_LIMIT_DAILY', 'BUDGET_DAILY_LIMIT', 'BUDGET_MONTHLY_LIMIT',
    'BUDGET_GLOBAL_LIMIT', 'BUDGET_AUDIO_LIMIT', 'SENSITIVE_BLOCKED', 'EGRESS_BLOCKED', 'RELAY_ROUTE', 'STORAGE_LOCKED', 'AUTH_CHANGED', 'ACCOUNT_SWITCHING', 'RELAY_EXPIRED', 'VALUE'];
  assert.equal(codes.length, 20);
  for (const c of codes) assert.equal(typeof FILTER_COPY.errors[c], 'string', c);
  assert.equal(FILTER_COPY.errors.VALUE, '입력 형식을 확인한 뒤 다시 시도해 주세요.');
});

test('화면과 코어에 innerHTML · outerHTML · insertAdjacentHTML · document.write 0줄', () => {
  const files = [path.join(FILTER, 'app.mjs'), ...walk(path.join(FILTER, 'core'), (p) => p.endsWith('.mjs'))];
  const bad = files.filter((p) => /\.innerHTML|\.outerHTML|insertAdjacentHTML|document\.write/.test(read(p)));
  assert.deepEqual(bad.map(rel), []);
});

test('외부 호출은 단일 출구(core/egress.mjs)뿐: 화면 · 다른 코어에 fetch( 직접 호출 0', () => {
  const files = [path.join(FILTER, 'app.mjs'), ...walk(path.join(FILTER, 'core'), (p) => p.endsWith('.mjs') && !p.endsWith('egress.mjs'))];
  const bad = files.filter((p) => /(?<![A-Za-z_.])fetch\s*\(|XMLHttpRequest|sendBeacon|new WebSocket|EventSource/.test(read(p)));
  assert.deepEqual(bad.map(rel), []);
});

test('vendor/synk-pii-rules.mjs는 packages/synk-pii-rules/index.mjs와 바이트 단위로 같음, 둘 다 DOM · Node 모듈 0', () => {
  const a = readFileSync(path.join(ROOT, 'packages/synk-pii-rules/index.mjs'));
  const b = readFileSync(path.join(FILTER, 'vendor/synk-pii-rules.mjs'));
  assert.ok(a.equals(b));
  const s = a.toString('utf8');
  assert.ok(!/\bimport\b[^;]*from\s+['"](?:node:|fs|path|crypto)/.test(s));
  assert.ok(!/\bdocument\.|\bwindow\./.test(s));
});

const PII_CASES = [
  '문의는 hong.gildong@example.com 으로 주세요.',
  '주민번호 900101-1234567 확인 바랍니다.',
  '주민등록번호: 9001011234567',
  '사업자번호 123-45-67890 로 등록했습니다.',
  '사업자등록번호: 1234567890',
  '국민은행 계좌 123456-01-234567 으로 입금',
  '계좌번호: 110-123-456789',
  '연락처 010-1234-5678, 사무실 02-555-1234',
  '해외 +1 415 555 0101 로 연락',
  '서울특별시 강남구 테헤란로 123, 5층',
  '주소: 분당구 판교역로 235',
  '거래처: Blue Ocean Labs 와 계약했습니다.',
  '고객사 한빛상사 가 늘었습니다.',
  '한빛(주) 사업계획서와 (주)다온 제안서',
  '회사명: Green River Systems',
  '대표자: 홍길동 / 연락처: 010-9876-5432',
  '공동대표: 김민수, 박지훈',
  '담당자 김하은이 맡습니다. 김하은은 영업 총괄입니다.',
  'Hanbit Inc. 와 Hanbit Co., Ltd. 의 협약',
  '성명: Jane Doe, 이메일 jane@test.example',
];

test('공용 PII 규칙이 solio-mentor-model.mjs anonymize와 20건 100% 같은 출력', async () => {
  const pkg = await import('../packages/synk-pii-rules/index.mjs');
  const vendor = await import('../experiences/synk-filter/vendor/synk-pii-rules.mjs');
  const orig = await import('../desktop/renderer/solio-mentor-model.mjs');
  assert.equal(PII_CASES.length, 20);
  assert.equal(new Set(PII_CASES).size, 20);
  let masked = 0;
  for (const text of PII_CASES) {
    const want = JSON.stringify(orig.anonymize({ text }));
    assert.equal(JSON.stringify(pkg.anonymize({ text })), want, text);
    assert.equal(JSON.stringify(vendor.anonymize({ text })), want, text);
    if (orig.anonymize({ text }).detections.length) masked += 1;
  }
  assert.ok(masked >= 18, `가린 사례 ${masked}`);
});

test('maskFilterText는 사람 표기로 가리고 신원 번호면 sensitive_raw, hasPlainIdNumber는 R3 차단', async () => {
  const { maskFilterText, hasPlainIdNumber } = await import('../packages/synk-pii-rules/index.mjs');
  const r = maskFilterText('연락처 010-1234-5678 주민번호 900101-1234567');
  assert.match(r.text, /\[연락처 1\]/);
  assert.ok(!r.text.includes('900101'));
  assert.equal(r.hasIdNumber, true);
  assert.equal(r.sensitivity, 'sensitive_raw');
  const plain = maskFilterText('구독 전환 소식입니다.');
  assert.equal(plain.hasIdNumber, false);
  assert.equal(plain.sensitivity, null);
  assert.equal(hasPlainIdNumber('외국인등록번호: 9001015123456'), true);
  assert.equal(hasPlainIdNumber('기사 번호 0015012345'), false);
});

test('저장소 안 다른 체험 코드는 Filter 저장 열쇠를 열거 · 접근 · 통째 삭제하지 않음', () => {
  const others = walk(path.join(ROOT, 'experiences'), (p) => /\.(mjs|js|cjs|html)$/.test(p)
    && !p.startsWith(FILTER + path.sep)
    && !/[\\/](qa|dist|build|node_modules)[\\/]/.test(p)
    && !/\.test\.|\.spec\.|\.min\./.test(path.basename(p)));
  assert.ok(others.length > 50);
  const problems = [];
  const ENUM = /Object\.(?:keys|entries|values)\(\s*(?:window\.|globalThis\.|self\.)?(?:localStorage|sessionStorage)\s*\)|(?:localStorage|sessionStorage)\.key\(|for\s*\(\s*(?:const|let|var)\s+\w+\s+in\s+(?:window\.|globalThis\.)?(?:localStorage|sessionStorage)/g;
  const ADAPTER = /key:\s*\(?\s*\w+\s*\)?\s*=>\s*(?:globalThis\.|window\.)?localStorage\.key\(\s*\w+\s*\)/;
  for (const p of others) {
    const s = read(p);
    if (s.includes('synk.filter.')) problems.push(`${rel(p)}: synk.filter. 접근`);
    if (/(?:localStorage|sessionStorage)\.clear\(\s*\)/.test(s)) problems.push(`${rel(p)}: 저장소 통째 삭제`);
    for (const m of s.matchAll(ENUM)) {
      const around = s.slice(Math.max(0, m.index - 60), m.index + 300);
      if (ADAPTER.test(around.slice(0, 120 + m[0].length))) continue;
      const sw = /startsWith\(\s*(['"`])((?:(?!\1).)*)\1/.exec(s.slice(m.index, m.index + 300));
      if (!sw) { problems.push(`${rel(p)}: 접두 없는 열쇠 열거`); continue; }
      const prefix = sw[2];
      const literal = prefix.replace(/\$\{[^}]*\}.*$/, '');
      if (!prefix.startsWith('${') && ('synk.filter.'.startsWith(literal) || literal.includes('synk.filter'))) problems.push(`${rel(p)}: Filter 열쇠를 덮는 접두 "${prefix}"`);
    }
  }
  assert.deepEqual(problems, []);
});

test('Filter 코드의 저장 열쇠는 synk.filter.v1. 접두와 personal 칸만 쓰고 열쇠 열거를 하지 않음', () => {
  const files = [path.join(FILTER, 'app.mjs'), ...walk(path.join(FILTER, 'core'), (p) => p.endsWith('.mjs'))];
  // 예외 하나: storage.mjs의 listFilterKeys(기록 모두 지우기)만 열거하고, 곧바로 synk.filter.v1. 접두(STORE.PREFIX)로 거른다.
  const ENUM_FN = /function listFilterKeys\(\) \{[\s\S]*?\n {2}\}\n/;
  for (const p of files) {
    let s = read(p);
    if (p === path.join(FILTER, 'core', 'storage.mjs')) {
      const fn = ENUM_FN.exec(s);
      assert.ok(fn && /k\.startsWith\(STORE\.PREFIX\)/.test(fn[0]) && !/\.clear\(/.test(fn[0]), 'listFilterKeys는 STORE.PREFIX로 거른다');
      s = s.replace(ENUM_FN, '');
    }
    assert.ok(!/(?:localStorage|sessionStorage)\.key\(|Object\.keys\(\s*(?:window\.|globalThis\.)?(?:localStorage|sessionStorage)\)|(?:localStorage|sessionStorage)\.clear\(\s*\)/.test(s), rel(p));
    assert.ok(!/sessionStorage/.test(s), `${rel(p)} sessionStorage`);
  }
  const storage = read(path.join(FILTER, 'core/storage.mjs'));
  assert.match(storage, /META_KEY: 'synk\.filter\.v1\.meta'/);
  assert.match(storage, /COMPARTMENT: 'personal'/);
});

test('화면은 확정 문구만: app.mjs의 한국어 글자 상수는 FILTER_COPY 밖 낱말이 닫힌 몇 개뿐', () => {
  const s = read(path.join(FILTER, 'app.mjs')).replace(/^\s*\/\/.*$/gm, '');
  const found = [...s.matchAll(/'([^'\n]*[가-힣][^'\n]*)'/g)].map((m) => m[1]);
  const extra = [...new Set(found)].filter((t) => !strings(FILTER_COPY).includes(t));
  assert.deepEqual(extra.sort(), ['건', '다른 사람의 글', '목표', '민감한 목표', '빼 달라는 낱말', '열쇠말', '포함할 열쇠말(쉼표 구분)', '뺄 낱말(쉼표 구분)',
    '취소', '이 목표 선택', '할 일 문장을 복사했습니다.', '복사하지 못했습니다. 다시 눌러 주세요.'].sort());
  // 보조 이름표도 확정 문구와 같은 금지 기호 · 상투구 규칙을 지킨다.
  for (const t of extra) assert.deepEqual(copyViolations(t), [], t);
  assert.ok(!/[·—/!]/.test(extra.join('')), '보조 이름표 금지 기호');
});

test('assets는 Think 자립 글꼴과 브랜드 로고를 그대로 담고 app.css는 자기 글꼴만 부름', () => {
  for (const f of ['fonts/SUIT-Variable.woff2', 'fonts/SYNKLatin-Bold.woff2', 'fonts/InterTight-Regular.woff2', 'fonts/DMMono-Medium.woff2', 'brand/favicon.svg']) {
    const mine = readFileSync(path.join(FILTER, 'assets', f));
    const think = readFileSync(path.join(ROOT, 'experiences/synk-think/assets', f));
    if (f.endsWith('.svg')) assert.equal(mine.toString('utf8').replace(/\r\n/g, '\n'), think.toString('utf8').replace(/\r\n/g, '\n'), f);
    else assert.ok(mine.equals(think), f);
  }
  const css = read(path.join(FILTER, 'app.css'));
  for (const m of css.matchAll(/url\(\s*['"]?([^'")]+)/g)) assert.ok(m[1].startsWith('./assets/fonts/'), m[1]);
  assert.ok(!/box-shadow|text-shadow|filter:\s*drop-shadow|glow|neon/i.test(css), '그림자 · 빛 번짐 없음');
  assert.equal((css.match(/border-radius:\s*999px/g) || []).length, 1, '알약은 주 단추 하나');
  const hover = css.indexOf(':hover');
  assert.ok(hover > css.indexOf('@media (hover: hover)'), '호버는 hover 기기에서만');
});
