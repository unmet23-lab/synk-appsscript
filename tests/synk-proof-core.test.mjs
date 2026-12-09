// SYNK Proof 1단계 순수 코어 시험 (정본 계약 v3.1 0절, 2절)
// 실행: node --test tests/synk-proof-core.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

import * as core from '../experiences/synk-proof/core/index.mjs';

const {
  splitSegments, joinSegments, wireSegments,
  mask, maskSegments, unmaskStrict, detectPii, chooseSentinelPrefix, PII_ERROR, PII_KINDS,
  extractFacts, verifySegment, verifySegments, stripJosa, isSinoNumeral, FACT_ERROR,
  detectSlop, SLOP_RULES,
  findReaderStops, PERSONAS, PERSONA_IDS, MAX_READER_STOPS,
  extractClaims, buildSearchQuery, isSafeHttpUrl, classifySource, compareSnippet, SOURCE_STATUS,
  runLocalCheck, runExternalPass, composeFinal, PIPELINE_STEPS, ENGINE_ERROR,
  createProofStorage, createDraftMemory, STORAGE_KEY,
  COPY, SAMPLE_DRAFT,
} = core;

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(HERE, '..');
const APP_DIR = path.join(ROOT, 'experiences', 'synk-proof');
const CONTRACT = path.join(ROOT, 'docs', 'SHIFT', '신규5종_20261209', 'WaveA_정밀계약_20261209.md');

class MemoryStorage {
  constructor() { this.data = new Map(); this.writes = []; }
  getItem(k) { return this.data.has(k) ? this.data.get(k) : null; }
  setItem(k, v) { this.writes.push([k, String(v)]); this.data.set(k, String(v)); }
  removeItem(k) { this.data.delete(k); }
  key(i) { return [...this.data.keys()][i] ?? null; }
  get length() { return this.data.size; }
}

// 어댑터가 받은 가린 본문을 그대로 돌려주는 짝(가로채기 기록)
const echoAdapter = (log = []) => async (req) => { log.push(structuredClone(req)); return { segments: req.segments.map((s) => ({ ...s })) }; };

/**
 * JS 원문에서 문자열 글자만 뽑는다: '...', "...", 여러 줄 `...`(${} 안의 식도 다시 훑는다). 주석은 건너뛴다.
 * 정규식 리터럴은 화면 문구가 아니므로 이 시험 대상 파일(app.mjs, copy.mjs, sample.mjs)에서는 다루지 않는다.
 */
function jsStrings(src) {
  const out = [];
  let i = 0;
  const scan = (stopAtBrace) => {
    let depth = 0;
    while (i < src.length) {
      const c = src[i];
      if (c === '/' && src[i + 1] === '/') { const e = src.indexOf('\n', i); i = e === -1 ? src.length : e; continue; }
      if (c === '/' && src[i + 1] === '*') { const e = src.indexOf('*/', i + 2); i = e === -1 ? src.length : e + 2; continue; }
      if (c === '"' || c === "'") {
        let s = '';
        i++;
        while (i < src.length && src[i] !== c && src[i] !== '\n') { if (src[i] === '\\') { s += src[i + 1] ?? ''; i += 2; } else s += src[i++]; }
        i++;
        out.push(s);
        continue;
      }
      if (c === '`') {
        let s = '';
        i++;
        while (i < src.length && src[i] !== '`') {
          if (src[i] === '\\') { s += src[i + 1] ?? ''; i += 2; continue; }
          if (src[i] === '$' && src[i + 1] === '{') { i += 2; out.push(s); s = ''; scan(true); continue; }
          s += src[i++];
        }
        i++;
        out.push(s);
        continue;
      }
      if (stopAtBrace) {
        if (c === '{') depth++;
        if (c === '}') { if (depth === 0) { i++; return; } depth--; }
      }
      i++;
    }
  };
  scan(false);
  return out.join('\n');
}

// ───────────────────────── 세그먼트 ─────────────────────────
test('세그먼트: 문장과 줄 단위로 sid를 매기고 원문을 그대로 복원한다', () => {
  const text = '첫 문장입니다. 둘째 문장이죠?\n셋째 줄 3.5% 상승!\n\n넷째.';
  const segs = splitSegments(text);
  assert.deepEqual(segs.map((s) => s.sid), ['s1', 's2', 's3', 's4']);
  assert.equal(segs[2].text, '셋째 줄 3.5% 상승!');
  assert.equal(joinSegments(segs), text);
});

test('세그먼트: 소수점과 날짜 마침표는 문장 끝이 아니다', () => {
  const segs = splitSegments('2026.12.09 기준 3.14배 늘었습니다. 다음 문장.');
  assert.equal(segs.length, 2);
  assert.equal(segs[0].text, '2026.12.09 기준 3.14배 늘었습니다.');
});

test('세그먼트: 교체 맵으로 해당 sid만 바꿔 잇고, 전송 꼴은 sid와 text만 남긴다', () => {
  const segs = splitSegments('가. 나. 다.');
  assert.equal(joinSegments(segs, { s2: '바뀐 나.' }), '가. 바뀐 나. 다.');
  assert.deepEqual(Object.keys(wireSegments(segs)[0]).sort(), ['sid', 'text']);
});

// ───────────────────────── PII 가림 ─────────────────────────
const PII9 = {
  company: '(주)한빛솔루션과 협력합니다.',
  person: '대표 김민수입니다.',
  client: '고객사 라온에 납품합니다.',
  email: '메일은 minsu@hanbit.co.kr 입니다.',
  phone: '전화 010-1234-5678로 주세요.',
  rrn: '주민번호 900101-1234567 확인.',
  bizno: '사업자번호 214-86-12345 입니다.',
  account: '국민은행 123456-01-234567 로 입금.',
  address: '주소 서울특별시 강남구 테헤란로 123, 4층',
};
const PII9_VALUES = {
  company: '한빛솔루션', person: '김민수', client: '라온', email: 'minsu@hanbit.co.kr', phone: '010-1234-5678',
  rrn: '900101-1234567', bizno: '214-86-12345', account: '123456-01-234567', address: '테헤란로 123',
};

for (const [kind, text] of Object.entries(PII9)) {
  test(`PII 9종: ${kind} 패턴을 가린다`, () => {
    const r = mask(text);
    assert.ok(!r.masked.includes(PII9_VALUES[kind]), r.masked);
    assert.ok(r.entities.some((e) => e.kind === kind), JSON.stringify(r.entities));
    assert.ok(r.entities.every((e) => PII_KINDS.includes(e.kind)), JSON.stringify(r.entities));
    assert.match(r.masked, /⟪PII:[가-힣]+:1⟫/);
  });
}

test('PII: 사람 이름 + 직함(박지훈 과장님)과 다시 나온 이름도 가린다', () => {
  const r = mask('박지훈 과장님께 전달했습니다. 박지훈 과장이 답했습니다.');
  assert.ok(!r.masked.includes('박지훈'), r.masked);
  assert.equal(new Set(r.order).size, 1);
});

test('PII: 결정적이다(같은 원문은 같은 토큰, 같은 표기는 같은 번호)', () => {
  const t = '대표 김민수입니다. 김민수 대표가 발표합니다. 다온상사, 다온상사.';
  assert.deepEqual(mask(t), mask(t));
  const r = mask(t);
  assert.equal(r.order.filter((x) => r.map[x] === '김민수').length, 2);
  assert.equal(new Set(r.order.filter((x) => r.map[x] === '김민수')).size, 1);
});

test('PII: 일반 문장(더 이상, 고객님, 대표적인)은 가리지 않는다', () => {
  const t = '이 일을 더 이상 미룰 수 없다. 고객님께 감사드립니다. 대표적인 사례입니다.';
  assert.equal(mask(t).masked, t);
});

test('PII 센티넬: 원문에 ⟪PII가 있으면 넌스 접두를 붙이고 원문과 충돌하지 않는다', () => {
  const t = '원문에 ⟪PII:회사:1⟫ 표기가 이미 있고 (주)한빛솔루션이 있습니다.';
  assert.equal(chooseSentinelPrefix('평범한 글'), '⟪PII');
  const r = mask(t);
  assert.match(r.prefix, /^⟪PII_[0-9a-f]{4}$/);
  assert.ok(!t.includes(r.prefix));
  assert.ok(r.masked.includes('⟪PII:회사:1⟫'), '원문 표기는 그대로 둔다');
  const u = unmaskStrict(r.masked, r.map, r.order, { prefix: r.prefix });
  assert.equal(u.ok, true);
  assert.equal(u.text, t);
});

test('unmaskStrict: 그대로 돌아온 응답은 원문으로 정확히 복원된다', () => {
  const t = '대표 김민수, 전화 010-1234-5678, 고객사 라온.';
  const r = mask(t);
  assert.deepEqual(unmaskStrict(r.masked, r.map, r.order), { ok: true, text: t });
});

test('unmaskStrict: 토큰 누락이면 롤백 신호(brokenTokens)', () => {
  const r = mask('대표 김민수, 전화 010-1234-5678.');
  const broken = r.masked.replace(r.order[1], '');
  const u = unmaskStrict(broken, r.map, r.order);
  assert.equal(u.ok, false);
  assert.equal(u.code, PII_ERROR.SENTINEL_BROKEN);
  assert.deepEqual(u.brokenTokens, [r.order[1]]);
});

test('unmaskStrict: 토큰 훼손(꺾쇠가 대괄호로 바뀜, 번호 변조)이면 롤백', () => {
  const r = mask('대표 김민수입니다.');
  const tok = r.order[0];
  assert.equal(tok, '⟪PII:사람:1⟫');
  assert.equal(unmaskStrict(r.masked.replace(tok, '[PII:사람:1]'), r.map, r.order).ok, false);
  assert.equal(unmaskStrict(r.masked.replace(tok, '⟪PII:사람:2⟫'), r.map, r.order).ok, false);
  assert.equal(unmaskStrict(r.masked.replace(tok, '⟪PII:사람:1'), r.map, r.order).ok, false);
});

test('unmaskStrict: 센티넬 등장 순서가 원문과 바뀌면(스왑) 롤백', () => {
  const r = mask('고객사 라온, 고객사 다온 순서입니다.');
  assert.equal(r.order.length, 2);
  const [a, b] = r.order;
  const swapped = r.masked.replace(a, '\u0000').replace(b, a).replace('\u0000', b);
  const u = unmaskStrict(swapped, r.map, r.order);
  assert.equal(u.ok, false);
  assert.equal(u.reason, 'ORDER');
});

test('unmaskStrict: 토큰이 중복되거나 없는 토큰이 끼어들면 롤백', () => {
  const r = mask('대표 김민수입니다.');
  assert.equal(unmaskStrict(r.masked + r.order[0], r.map, r.order).ok, false);
  assert.equal(unmaskStrict(r.masked + '⟪PII:회사:9⟫', r.map, r.order).ok, false);
});

test('maskSegments: 세그먼트를 건너 같은 이름은 같은 토큰, 세그먼트별 순서를 기록한다', () => {
  const segs = splitSegments('대표 김민수입니다. 김민수 대표에게 010-1234-5678로 연락 주세요.');
  const m = maskSegments(segs);
  assert.equal(m.orders.s1[0], m.orders.s2[0]);
  assert.equal(m.orders.s2.length, 2);
  for (const s of m.segments) assert.ok(!s.text.includes('김민수') && !s.text.includes('010-1234-5678'));
});

test('PII 정규식: 긴 악성 입력에도 선형 시간(ReDoS 방지)', () => {
  // 2만 자 한도 안에 이메일꼴, 숫자, 영문, 구두점 악성 패턴이 모두 실제로 들어가게 짠다
  const parts = [`${'가'.repeat(3000)}@${'a'.repeat(2500)}`, `${'1-'.repeat(2000)}`, `${'1,'.repeat(1500)}`, `${'A '.repeat(2000)}`, `${'.'.repeat(1500)}`, `https://${'a('.repeat(500)}`];
  const evil = parts.join(' ');
  assert.ok(evil.length <= 20000, String(evil.length));
  for (const p of parts) assert.ok(evil.includes(p));
  const t0 = Date.now();
  detectPii(evil);
  extractFacts(evil);
  buildSearchQuery(evil);
  splitSegments(evil);
  runLocalCheck(evil);
  assert.ok(Date.now() - t0 < 2500, `${Date.now() - t0}ms`);
});

// ───────────────────────── Fact-Lock ─────────────────────────
test('Fact-Lock: 항목 스왑(계약금 20%, 잔금 80% ↔ 잔금 20%, 계약금 80%)을 막는다', () => {
  const v = verifySegment('계약금 20%, 잔금 80%로 지급합니다.', '잔금 20%, 계약금 80%로 지급합니다.');
  assert.equal(v.ok, false);
  assert.equal(v.code, FACT_ERROR.FACT_CHANGED);
});

test('Fact-Lock: 2어절 항목 스왑(국내 매출 20% / 해외 매출 80%)을 막는다', () => {
  const f = extractFacts('국내 매출 20% / 해외 매출 80%');
  assert.deepEqual(f.nums.map((n) => [n.anchor, n.value]), [['국내 매출', '20%'], ['해외 매출', '80%']]);
  assert.equal(verifySegment('국내 매출 20% / 해외 매출 80%', '해외 매출 20% / 국내 매출 80%').ok, false);
  assert.equal(verifySegment('국내 매출은 20%, 해외 매출은 80%입니다.', '국내 매출은 20%이고, 해외 매출은 80%입니다.').ok, true);
});

test('Fact-Lock: 절 단위 방향 반전(20% 이상 꾸준히 증가 → 감소)을 막는다', () => {
  const orig = '올해 국내 매출은 전년 대비 20% 이상 꾸준히 증가했다.';
  const f = extractFacts(orig);
  assert.deepEqual(f.nums.map((n) => [n.anchor, n.value, n.direction]), [['국내 매출', '20% 이상', '+']]);
  assert.equal(verifySegment(orig, '올해 국내 매출은 전년 대비 20% 이상 꾸준히 감소했다.').ok, false);
  assert.equal(verifySegment(orig, '올해 국내 매출은 전년보다 20% 이상 꾸준히 늘었다.').ok, true);
});

test('Fact-Lock: 범위 수식어 변경(20% 이상 → 20% 이하, 약 → 정확히)을 막는다', () => {
  assert.equal(verifySegment('비용은 20% 이상 절감했다.', '비용은 20% 이하 절감했다.').ok, false);
  assert.equal(verifySegment('약 30명이 참석했다.', '정확히 30명이 참석했다.').ok, false);
});

test('Fact-Lock: 일반 문체 「더 이상 미룰 수 없다」는 사실이 아니다(오탐 롤백 0건)', () => {
  const f = extractFacts('이 일을 더 이상 미룰 수 없다.');
  assert.equal(f.nums.length, 0);
  assert.equal(verifySegment('이 일을 더 이상 미룰 수 없다.', '이 일은 더는 미룰 수 없습니다.').ok, true);
  assert.equal(verifySegment('매출이 증가하는 흐름은 더 이상 놀랍지 않다.', '매출 증가 흐름은 이제 놀랍지 않다.').ok, true);
});

test('Fact-Lock: 「비용을 무려 20%」 → 「비용을 20%」는 불용어 건너뛰기로 통과한다', () => {
  assert.equal(verifySegment('비용을 무려 20% 줄였습니다.', '비용을 20% 줄였습니다.').ok, true);
  assert.equal(verifySegment('총 매출이 각각 20% 늘었다.', '매출이 20% 늘었다.').ok, true);
});

test('Fact-Lock: 숫자 값, 부호, 단위가 바뀌면 막는다', () => {
  assert.equal(verifySegment('매출이 40% 늘었다.', '매출이 4% 늘었다.').ok, false);
  assert.equal(verifySegment('영업이익률 +3.5%p', '영업이익률 -3.5%p').ok, false);
  assert.equal(verifySegment('예산은 1,200만 원입니다.', '예산은 1,200억 원입니다.').ok, false);
  assert.equal(verifySegment('예산은 1,200만 원입니다.', '예산은 1200만원입니다.').ok, true);
});

test('Fact-Lock: 한글 수사 결합(삼십 명, 백만 원, 세 배)을 뽑고 변경을 막는다', () => {
  const f = extractFacts('참석자는 삼십 명, 상금은 백만 원, 속도는 세 배입니다.');
  assert.deepEqual(f.nums.map((n) => n.value), ['삼십명', '백만원', '세배']);
  assert.equal(verifySegment('속도가 세 배 빨라졌다.', '속도가 두 배 빨라졌다.').ok, false);
  assert.equal(isSinoNumeral('조사'), false);
  assert.equal(isSinoNumeral('이사'), false);
  assert.equal(isSinoNumeral('삼십오'), true);
});

test('Fact-Lock: 날짜, 연도, 시각 변경을 막는다', () => {
  assert.equal(verifySegment('2026년 1월 15일 오후 3시에 엽니다.', '2026년 1월 16일 오후 3시에 엽니다.').ok, false);
  assert.equal(verifySegment('2026년 1월 15일 오후 3시에 엽니다.', '2026년 1월 15일 오후 4시에 엽니다.').ok, false);
  assert.equal(verifySegment('마감은 2026.03.31입니다.', '마감은 2026.03.30입니다.').ok, false);
});

test('Fact-Lock: 법령 제N조, 제N항, 제N호를 보호한다', () => {
  const f = extractFacts('같은 법 제3조 제2항 제4호에 따른다.');
  assert.deepEqual(f.laws, ['제3조', '제2항', '제4호']);
  assert.equal(verifySegment('같은 법 제3조 제2항 제4호에 따른다.', '같은 법 제3조 제2항 제5호에 따른다.').ok, false);
  assert.equal(verifySegment('제7호 서식을 씁니다.', '제7호 서식을 사용합니다.').ok, true);
});

test('Fact-Lock: 납품처는 다온 → 라온 변경을 막는다(기관 라벨 직후 명사구)', () => {
  assert.deepEqual(extractFacts('납품처는 다온입니다.').propers, ['납품처=다온']);
  assert.equal(verifySegment('납품처는 다온입니다.', '납품처는 라온입니다.').ok, false);
  assert.equal(verifySegment('주관은 한국산업진흥원이다.', '주관은 한국산업진흥원입니다.').ok, true);
  assert.equal(verifySegment('발주처는 미래시입니다.', '발주처는 미래도입니다.').ok, false);
});

test('Fact-Lock: 따옴표, (주), 접미사, 직함, 영문 고유명사 변경을 막는다', () => {
  assert.equal(verifySegment('「봄빛 프로젝트」를 시작합니다.', '「여름빛 프로젝트」를 시작합니다.').ok, false);
  assert.equal(verifySegment('(주)한빛과 계약했다.', '(주)한별과 계약했다.').ok, false);
  assert.equal(verifySegment('다온상사와 협력한다.', '라온상사와 협력한다.').ok, false);
  assert.equal(verifySegment('김민수 대표가 승인했다.', '김민수 부장이 승인했다.').ok, false);
  assert.equal(verifySegment('SYNK Proof로 점검합니다.', 'SYNC Proof로 점검합니다.').ok, false);
  assert.equal(verifySegment('국민은행과 협약했다.', '신한은행과 협약했다.').ok, false);
});

test('Fact-Lock: URL과 이메일 변경을 막는다', () => {
  assert.equal(verifySegment('자세한 내용은 https://synk.example/a 참고.', '자세한 내용은 https://synk.example/b 참고.').ok, false);
  assert.equal(verifySegment('문의는 a@synk.example 로.', '문의는 b@synk.example 로.').ok, false);
});

test('Fact-Lock: 조사 떼기는 남는 글자가 2자 이상일 때만', () => {
  assert.equal(stripJosa('매출은'), '매출');
  assert.equal(stripJosa('회의'), '회의');
  assert.equal(stripJosa('다온입니다'), '다온');
});

test('Fact-Lock sid 1:1: 누락, 중복, 병합, 분할, 낯선 sid가 하나라도 있으면 응답 전체를 원문 롤백', () => {
  const orig = splitSegments('하나는 10%다. 둘은 20%다. 셋은 30%다. 넷은 40%다.');
  const v = verifySegments(orig, [
    { sid: 's1', text: '하나는 10%입니다.' },
    { sid: 's2', text: '둘은 20%다.' }, { sid: 's2', text: '둘은 20%다.' },
    { sid: 's3', text: '' },
    { sid: 's9', text: '끼어든 문장.' },
  ]);
  const by = Object.fromEntries(v.results.map((r) => [r.sid, r]));
  assert.equal(by.s1.status, 'rolledback', '구조가 깨진 응답의 멀쩡해 보이는 문장도 되돌린다');
  assert.equal(by.s1.code, FACT_ERROR.SEGMENT_UNKNOWN);
  assert.equal(by.s2.code, FACT_ERROR.SEGMENT_DUPLICATED);
  assert.equal(by.s3.code, FACT_ERROR.SEGMENT_MERGED);
  assert.equal(by.s4.code, FACT_ERROR.SEGMENT_MISSING);
  assert.deepEqual(v.unknownSids, ['s9']);
  assert.equal(v.allLocked, false);
  for (const r of v.results) assert.equal(r.revised, r.original);
  const split = verifySegments(splitSegments('하나는 10%다.'), [{ sid: 's1', text: '하나는. 10%다.' }]);
  assert.equal(split.results[0].code, FACT_ERROR.SEGMENT_SPLIT);
});

// ───────────────────────── 슬롭 규칙, 독자 렌즈 ─────────────────────────
test('슬롭: 18개 규칙이 있고, 대표 AI 말투를 탐지해 사실을 지키는 제안을 만든다', () => {
  assert.equal(SLOP_RULES.length, 18);
  assert.equal(new Set(SLOP_RULES.map((r) => r.id)).size, 18);
  const r = detectSlop('결론적으로, 저희는 다양한 고객사와 혁신적인 여정을 걸어 왔습니다.');
  assert.deepEqual(r.ruleIds, ['opener', 'diverse', 'innovative', 'journey']);
  assert.equal(r.suggestion, '저희는 여러 고객사와 새로운 과정을 거쳐 왔습니다.');
});

test('슬롭: 규칙마다 탐지 예문이 걸린다', () => {
  const samples = ['결론적으로 좋다.', '기록하는 것이 중요합니다.', '다양한 방법', '혁신적인 방법', '시너지를 낸다', '줄일 수 있을 것으로 보입니다',
    '제품뿐만 아니라', '개발에 있어서 중요', '좋은 질문입니다.', '성장 여정', '게임 체인저', '도구라고 할 수 있습니다', '빠르다 — 정말', '이를 통해 높인다',
    '도입함으로써', '장점을 살펴보도록 하겠습니다', '필수적인 요소', '확인되어집니다'];
  const hit = new Set();
  for (const s of samples) for (const id of detectSlop(s).ruleIds) hit.add(id);
  assert.equal(hit.size, 18);
});

test('독자 렌즈: 5개 독자, 최대 3곳, 결정적 순서', () => {
  assert.deepEqual(PERSONAS.map((p) => p.label), COPY.personas);
  const segs = splitSegments(SAMPLE_DRAFT);
  for (const id of PERSONA_IDS) {
    const a = findReaderStops(segs, id);
    assert.ok(a.length <= MAX_READER_STOPS);
    assert.deepEqual(a, findReaderStops(segs, id));
  }
});

// ───────────────────────── 주장, 검색어, 출처 ─────────────────────────
test('검색어: 9종 PII(사업자번호, 회사명, 고객사명 포함)를 옵션 없이 항상 지운다', () => {
  const text = Object.values(PII9).join(' ') + ' 2025년 매출 40% 증가';
  const q = buildSearchQuery(text, { includeOrg: true, keepPii: true, unmask: true });
  assert.equal(q, buildSearchQuery(text), '옵션을 넘겨도 결과가 같다');
  for (const v of Object.values(PII9_VALUES)) assert.ok(!q.includes(v), `${v} 남음: ${q}`);
  assert.ok(!/⟪|⟫|PII/.test(q));
  assert.ok(q.includes('40%') && q.includes('2025년'));
  assert.equal(buildSearchQuery.length, 1, '조직명 포함 같은 옵션 인자가 없다');
});

test('검색어: 하이픈 없는 사업자번호, 주민번호, 계좌도 지운다', () => {
  const q = buildSearchQuery('사업자등록번호: 2148612345 주민등록번호 9001011234567 계좌번호 110123456789 매출 40%');
  assert.ok(!/2148612345|9001011234567|110123456789/.test(q), q);
});

test('검색어: 주소 가림 뒤 서울특별시, 강남구, 테헤란로, 123, 4층 어느 조각도 남지 않는다', () => {
  const r = mask(PII9.address);
  const q = buildSearchQuery(PII9.address);
  for (const frag of ['서울특별시', '강남구', '테헤란로', '123', '4층']) {
    assert.ok(!r.masked.includes(frag), `가림 결과에 ${frag}: ${r.masked}`);
    assert.ok(!q.includes(frag), `검색어에 ${frag}: ${q}`);
  }
});

test('주장 추출: 수치, 연도, 최상급 문장만 뽑고 기본 상태는 출처 확인 필요', () => {
  const claims = extractClaims(splitSegments('2025년 매출이 40% 늘었다. 그냥 인사입니다. 업계 최초입니다.'));
  assert.equal(claims.length, 2);
  assert.deepEqual(claims[0].keys, ['40%']);
  assert.deepEqual(claims[0].years, ['2025']);
  assert.ok(claims.every((c) => c.status === 'unverified' && c.label === '출처 확인 필요'));
});

test('URL 화이트리스트: http, https만 통과(javascript:, data:, file: 전면 차단)', () => {
  assert.equal(isSafeHttpUrl('https://example.com/report'), true);
  assert.equal(isSafeHttpUrl('http://example.com'), true);
  for (const bad of ['javascript:alert(1)', 'JAVASCRIPT:alert(1)', ' javascript:alert(1)', 'data:text/html,<b>x</b>', 'file:///etc/passwd',
    'vbscript:msgbox', 'blob:https://a/b', '//example.com', 'https://user:pw@example.com', 'https://exa mple.com', 'https://a.com/\njavascript:', '', null, 42]) {
    assert.equal(isSafeHttpUrl(bad), false, String(bad));
  }
});

const claim40 = { text: '2025년 국내 매출은 40% 증가했다.' };

test('출처 3상태: supported + 안전 URL + 발췌 수치, 연도, 방향 일치일 때만 verified', () => {
  const r = classifySource(claim40, { verdict: 'supported', sourceUrl: 'https://stats.example/2025', evidenceSnippet: '2025년 국내 매출은 전년보다 40% 증가했다.' });
  assert.equal(r.status, SOURCE_STATUS.VERIFIED);
  assert.equal(r.label, '출처 확인됨');
  assert.equal(r.sourceUrl, 'https://stats.example/2025');
});

test('출처 3상태: 발췌 40% vs 4%는 contradicted', () => {
  const r = classifySource(claim40, { verdict: 'supported', sourceUrl: 'https://stats.example/2025', evidenceSnippet: '2025년 국내 매출은 4% 증가했다.' });
  assert.equal(r.status, SOURCE_STATUS.CONTRADICTED);
  assert.equal(r.label, '출처와 불일치');
});

test('출처 3상태: 발췌 40% 증가 vs 40% 감소(방향 모순)는 contradicted', () => {
  const r = classifySource(claim40, { verdict: 'supported', sourceUrl: 'https://stats.example/2025', evidenceSnippet: '2025년 국내 매출은 40% 감소했다.' });
  assert.equal(r.status, SOURCE_STATUS.CONTRADICTED);
  assert.equal(compareSnippet(claim40.text, '2025년 국내 매출은 40% 감소했다.').reason, 'DIRECTION');
});

test('출처 3상태: verdict contradicted + 안전 URL은 contradicted, 안전하지 않으면 링크 없이 unverified', () => {
  assert.equal(classifySource(claim40, { verdict: 'contradicted', sourceUrl: 'https://news.example/a' }).status, 'contradicted');
  const bad = classifySource(claim40, { verdict: 'contradicted', sourceUrl: 'javascript:alert(1)' });
  assert.equal(bad.status, 'unverified');
  assert.equal(bad.sourceUrl, null);
});

test('출처 3상태: supported라도 javascript: URL이면 verified가 아니고 링크를 내보내지 않는다', () => {
  const r = classifySource(claim40, { verdict: 'supported', sourceUrl: 'javascript:alert(document.cookie)', evidenceSnippet: '2025년 국내 매출은 40% 증가했다.' });
  assert.equal(r.status, 'unverified');
  assert.equal(r.sourceUrl, null);
});

test('출처 3상태: 발췌가 없거나 연도가 다르거나 오프라인이면 unverified', () => {
  assert.equal(classifySource(claim40, { verdict: 'supported', sourceUrl: 'https://a.example' }).status, 'unverified');
  assert.equal(classifySource(claim40, { verdict: 'supported', sourceUrl: 'https://a.example', evidenceSnippet: '2024년 국내 매출은 40% 증가했다.' }).status, 'unverified');
  assert.equal(classifySource(claim40, null).status, 'unverified');
});

// ───────────────────────── 마감 엔진 ─────────────────────────
test('1차 로컬 점검: 샘플 제안서로 슬롭 제안, 주장, 독자 멈춤(3곳 이하), 가림 개수를 낸다', () => {
  const r = runLocalCheck(SAMPLE_DRAFT, { persona: 'partner' });
  assert.equal(r.ok, true);
  assert.ok(r.findings.length >= 3);
  assert.ok(r.findings.every((f) => f.status !== 'proposed' || verifySegment(f.original, f.suggestion).ok));
  assert.ok(r.claims.length >= 3);
  assert.ok(r.readerStops.length >= 1 && r.readerStops.length <= 3);
  assert.ok(r.pii.count >= 7);
  assert.equal(r.factLocked, true);
  assert.equal(runLocalCheck('   ').code, ENGINE_ERROR.EMPTY_DRAFT);
});

test('2차 파이프라인: 순서가 ① 분할 → ② 가림 → ③ 어댑터 → ④ unmaskStrict → ⑤ fact-lock으로 고정', async () => {
  const seen = [];
  const segs = splitSegments('대표 김민수입니다. 매출은 40% 늘었습니다.');
  const r = await runExternalPass(segs, async (req) => { seen.push('adapter-called'); return { segments: req.segments }; }, { onStep: (s) => seen.push(s) });
  assert.deepEqual(r.trace, [...PIPELINE_STEPS]);
  assert.deepEqual(seen, ['segment', 'mask', 'adapter-called', 'adapter', 'unmaskStrict', 'factLock']);
  assert.equal(r.ok, true);
});

test('2차 파이프라인: 어댑터는 가린 본문만 받는다(원문 PII 0바이트 전송)', async () => {
  const log = [];
  const segs = splitSegments(SAMPLE_DRAFT);
  const before = JSON.stringify(segs);
  // 호출 시점의 요청을 깊은 복사로 떠 두고, 어댑터가 받은 객체를 망가뜨려도 엔진 원문은 그대로인지 본다
  const r = await runExternalPass(segs, async (req) => {
    log.push(structuredClone(req));
    const reply = { segments: req.segments.map((x) => ({ ...x })) };
    for (const x of req.segments) x.text = '어댑터가 망가뜨림';
    return reply;
  });
  assert.ok(log.length >= 1, '어댑터가 한 번 이상 불린다');
  assert.equal(JSON.stringify(segs), before, '원문 세그먼트는 바뀌지 않는다');
  assert.equal(log[0].segments.length, segs.length);
  assert.ok(log[0].segments.every((x) => x.text !== '어댑터가 망가뜨림'), '스냅샷은 호출 시점의 값이다');
  assert.equal(r.results.length, segs.length);
  const sent = JSON.stringify(log);
  for (const v of ['한빛솔루션', '김민수', '박지훈', '010-2345-6789', 'jihoon.park@hanbit-sol.example', '214-86-12345', '테헤란로', '다온']) {
    assert.ok(!sent.includes(v), `${v} 전송됨`);
  }
});

test('2차 파이프라인: 센티넬 순서 스왑 응답은 해당 세그먼트만 원문 롤백', async () => {
  const segs = splitSegments('고객사 라온과 고객사 다온을 비교합니다. 매출은 40% 늘었습니다.');
  const r = await runExternalPass(segs, async (req) => ({
    segments: req.segments.map((s) => {
      const toks = s.text.match(/⟪PII[^⟫]*⟫/g) || [];
      if (toks.length < 2) return { sid: s.sid, text: s.text.replace('늘었습니다', '증가했습니다') };
      return { sid: s.sid, text: s.text.replace(toks[0], '\u0001').replace(toks[1], toks[0]).replace('\u0001', toks[1]) };
    }),
  }));
  assert.equal(r.results[0].status, 'rolledback');
  assert.equal(r.results[0].code, PII_ERROR.SENTINEL_BROKEN);
  assert.equal(r.results[0].revised, segs[0].text);
  assert.equal(r.results[1].status, 'changed');
  assert.equal(r.results[1].revised, '매출은 40% 증가했습니다.');
});

test('2차 파이프라인: 센티넬을 지운 응답(라온 → 임의 이름)은 원문 롤백', async () => {
  const segs = splitSegments('납품처는 다온입니다.');
  const r = await runExternalPass(segs, async (req) => ({ segments: req.segments.map((s) => ({ sid: s.sid, text: '납품처는 라온입니다.' })) }));
  assert.equal(r.results[0].status, 'rolledback');
  assert.equal(r.results[0].revised, '납품처는 다온입니다.');
  // fact-lock이 아니라 ④ unmaskStrict에서 막혔다
  assert.equal(r.results[0].reason, 'PII_UNMASK_FAILED');
  assert.equal(r.results[0].code, PII_ERROR.SENTINEL_BROKEN);
});

test('2차 파이프라인: 복원 뒤 사실이 바뀌면(항목 스왑, 방향 반전) fact-lock 롤백', async () => {
  const segs = splitSegments('계약금 20%, 잔금 80%입니다. 매출은 20% 이상 꾸준히 증가했다.');
  const r = await runExternalPass(segs, async () => ({
    segments: [{ sid: 's1', text: '잔금 20%, 계약금 80%입니다.' }, { sid: 's2', text: '매출은 20% 이상 꾸준히 감소했다.' }],
  }));
  assert.deepEqual(r.results.map((x) => [x.status, x.code]), [['rolledback', 'FACT_CHANGED'], ['rolledback', 'FACT_CHANGED']]);
  assert.equal(composeFinal(segs, Object.fromEntries(r.results.map((x) => [x.sid, x.revised]))), '계약금 20%, 잔금 80%입니다. 매출은 20% 이상 꾸준히 증가했다.');
});

test('2차 파이프라인: 어댑터 오류나 잘못된 응답이면 전 세그먼트 원문 유지', async () => {
  const segs = splitSegments('하나. 둘.');
  const e = await runExternalPass(segs, async () => { throw new Error('network'); });
  assert.equal(e.results.length, segs.length);
  assert.equal(e.code, ENGINE_ERROR.ADAPTER_FAILED);
  assert.ok(e.results.every((x) => x.status === 'rolledback' && x.revised === x.original));
  const bad = await runExternalPass(segs, async () => ({ nope: true }));
  assert.equal(bad.results.length, segs.length);
  assert.equal(bad.code, ENGINE_ERROR.ADAPTER_INVALID);
  assert.ok(bad.results.every((x) => x.status === 'rolledback' && x.revised === x.original));
});

// ───────────────────────── 저장 ─────────────────────────
test('storage: localStorage에는 페르소나 1개 키만 저장되고 본문, 결과, 가림 해제 상태는 저장되지 않는다', () => {
  const ls = new MemoryStorage();
  const store = createProofStorage(ls);
  const draft = createDraftMemory();
  draft.set(SAMPLE_DRAFT);
  runLocalCheck(draft.get(), { persona: 'judge' });
  assert.equal(store.savePersona('judge'), true);
  assert.equal(store.savePersona(SAMPLE_DRAFT), false);
  assert.equal(store.savePersona({ unmask: true }), false);
  assert.equal(store.savePersona('unmask'), false);
  assert.deepEqual([...ls.data.keys()], [STORAGE_KEY]);
  assert.equal(ls.getItem(STORAGE_KEY), 'judge');
  assert.ok(ls.writes.every(([k, v]) => k === STORAGE_KEY && PERSONA_IDS.includes(v)));
  assert.ok(!JSON.stringify([...ls.data]).includes('김민수'));
  assert.equal(store.loadPersona(), 'judge');
  ls.setItem(STORAGE_KEY, '<script>');
  assert.equal(store.loadPersona(), 'partner');
});

test('storage: 저장 API는 페르소나 말고 받을 자리가 없다(가림 해제 영구 토글 없음)', () => {
  const store = createProofStorage(new MemoryStorage());
  assert.deepEqual(Object.keys(store).sort(), ['clearPersona', 'loadPersona', 'savePersona']);
});

test('draft memory: 「초안 비우기」는 즉시 메모리를 비운다', () => {
  const d = createDraftMemory();
  d.set('초안 본문');
  assert.equal(d.length, 5);
  d.clear();
  assert.equal(d.get(), '');
});

test('storage: 저장소 접근은 storage.mjs 한 곳뿐이다(본문 저장 경로 없음)', () => {
  const files = [...readdirSync(path.join(APP_DIR, 'core')).map((f) => path.join(APP_DIR, 'core', f)), path.join(APP_DIR, 'app.mjs')];
  for (const file of files) {
    if (!file.endsWith('.mjs') || file.endsWith('storage.mjs')) continue;
    const src = readFileSync(file, 'utf8');
    assert.ok(!/localStorage|sessionStorage|indexedDB|document\.cookie|caches\.open/.test(src), `${path.basename(file)}에 저장소 접근`);
  }
});

// ───────────────────────── 화면 계약 ─────────────────────────
test('문구표: 계약서 2.2절 확정 문구가 한 글자도 다르지 않다', () => {
  const doc = readFileSync(CONTRACT, 'utf8');
  const sec = doc.slice(doc.indexOf('### 2.2 SYNK Proof 확정 문구표'), doc.indexOf('## 3. 제품 C'));
  const all = [COPY.title, COPY.subtitle, ...COPY.personas, ...Object.values(COPY.buttons), ...Object.values(COPY.maskToggle), ...Object.values(COPY.badges), COPY.empty, COPY.privacy, COPY.adapterNotice];
  for (const s of all) assert.ok(sec.includes(`\`${s}\``), `계약서에 없는 문구: ${s}`);
  const quoted = [...sec.matchAll(/`([^`]+)`/g)].map((m) => m[1]);
  for (const q of quoted) assert.ok(all.includes(q), `빠진 문구: ${q}`);
  // 위치(키)별 대조: 줄 이름마다 계약서의 순서 그대로 같은 키에 들어 있어야 한다(empty와 privacy를 서로 바꾸면 실패)
  const lines = Object.fromEntries(sec.split('\n').filter((l) => l.startsWith('- ')).map((l) => {
    const i = l.indexOf(':');
    return [l.slice(2, i).trim(), [...l.slice(i + 1).matchAll(/`([^`]+)`/g)].map((m) => m[1])];
  }));
  const B = COPY.buttons;
  const G = COPY.badges;
  const expected = {
    '첫 화면 제목': [COPY.title],
    '보조 설명': [COPY.subtitle],
    '독자 선택 칩': [...COPY.personas],
    '주요 버튼': [B.start, B.keep, B.apply, B.applyAll, B.checkSource, B.copyFinal, B.clear, B.sample],
    '가림 확인 토글': [COPY.maskToggle.preview, COPY.maskToggle.original],
    '상태 배지': [G.factLocked, G.factRestored, G.slop, G.verified, G.unverified, G.contradicted, G.readerStop, G.piiActive],
    '빈 상태 안내': [COPY.empty],
    '프라이버시 고지': [COPY.privacy],
    '외부 어댑터 연결 시 추가 고지': [COPY.adapterNotice],
  };
  assert.deepEqual(lines, expected);
});

test('화면: innerHTML 주입 0건, 외부 CDN 0개, 자립 폰트 5종, CSP 선두', () => {
  const app = readFileSync(path.join(APP_DIR, 'app.mjs'), 'utf8');
  assert.ok(!/innerHTML|outerHTML|insertAdjacentHTML|document\.write/.test(app));
  const html = readFileSync(path.join(APP_DIR, 'index.html'), 'utf8');
  const css = readFileSync(path.join(APP_DIR, 'app.css'), 'utf8');
  // 링크 미리 보기(OG, 트위터 카드)와 구조화 데이터(JSON-LD)는 브라우저가 불러오는 자원이 아니다.
  // 이 둘의 절대 주소는 synk.im과 schema.org만 허용하고, 그 밖의 html 어디에도 http(s) 주소가 없다
  const SOCIAL = /<meta (?:property="og:[a-z:_]+"|name="twitter:[a-z:_]+") content="[^"]*"\s*\/?>|<script type="application\/ld\+json">[\s\S]*?<\/script>/g;
  const socialUrls = [...html.matchAll(SOCIAL)].flatMap((m) => [...m[0].matchAll(/https?:\/\/[^\s"<]+/g)].map((x) => x[0]));
  assert.ok(socialUrls.length >= 4, '링크 미리 보기 주소');
  for (const u of socialUrls) assert.match(u, /^https:\/\/(?:synk\.im\/\S*|schema\.org)$/, `링크 미리 보기 주소 ${u}`);
  assert.ok(!/https?:\/\//.test(html.replace(/<meta[^>]*Content-Security-Policy[^>]*>/, '').replace(SOCIAL, '')) && !/https?:\/\//.test(css));
  assert.ok(/<head>\s*<meta charset="utf-8"\s*\/?>\s*<meta http-equiv="Content-Security-Policy"/.test(html));
  // CSP 실제 값: 모든 지시어가 'self', 'none', data:만 허용하고 외부 출처(호스트, http(s):, 별표, 프로토콜 상대)는 없다
  const csp = /<meta http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(html)[1];
  const directives = Object.fromEntries(csp.split(';').map((d) => d.trim()).filter(Boolean).map((d) => { const [k, ...v] = d.split(/\s+/); return [k, v]; }));
  assert.deepEqual(directives['default-src'], ["'none'"]);
  for (const k of ['script-src', 'style-src', 'font-src', 'connect-src']) assert.deepEqual(directives[k], ["'self'"], k);
  for (const [k, v] of Object.entries(directives)) {
    for (const src of v) assert.ok(["'self'", "'none'", 'data:'].includes(src), `${k}에 외부 허용 ${src}`);
  }
  // 프로토콜 상대 URL(//host)로 불러오는 자원이 없다
  assert.ok(!/(?:src|href)\s*=\s*["']\/\//i.test(html), 'index.html 프로토콜 상대 URL');
  assert.ok(!/url\(\s*["']?\/\//i.test(css), 'app.css 프로토콜 상대 URL');
  // app.mjs 안 외부 URL은 사용자가 누를 때 새 창으로 여는 검색 주소 하나뿐이다(자원 적재 없음)
  const appUrls = [...app.matchAll(/(?:https?:)?\/\/[A-Za-z0-9.-]+\.[A-Za-z]{2,}[^\s'"`]*/g)].map((m) => m[0]);
  assert.deepEqual([...new Set(appUrls.map((u) => new URL(u, 'https://x.invalid').host))], ['search.naver.com']);
  assert.ok(!/fetch\(|XMLHttpRequest|new\s+WebSocket|EventSource|import\(\s*['"`]https?:/.test(app), 'app.mjs 네트워크 호출 없음');
  for (const f of ['SUIT-Variable.woff2', 'InterTight-Regular.woff2', 'InterTight-Medium.woff2', 'InterTight-SemiBold.woff2', 'DMMono-Medium.woff2']) {
    assert.ok(existsSync(path.join(APP_DIR, 'assets', 'fonts', f)), f);
    assert.ok(css.includes(`./assets/fonts/${f}`), `${f} @font-face`);
  }
  assert.ok(!css.includes('../../docs/'));
});

test('화면 문구: 가운뎃점, 줄표, Claude Code 표기가 없다', () => {
  const app = readFileSync(path.join(APP_DIR, 'app.mjs'), 'utf8');
  const html = readFileSync(path.join(APP_DIR, 'index.html'), 'utf8');
  const copySrc = readFileSync(path.join(APP_DIR, 'core', 'copy.mjs'), 'utf8');
  const reasons = Object.values(core.STOP_REASONS).join('');
  const sampleSrc = readFileSync(path.join(APP_DIR, 'core', 'sample.mjs'), 'utf8');
  const all = [jsStrings(app), html.replace(/<!--[\s\S]*?-->/g, ''), jsStrings(copySrc), jsStrings(sampleSrc), reasons, SAMPLE_DRAFT,
    Object.values(core.MICROCOPY).filter((v) => typeof v === 'string').join('\n'), core.MICROCOPY.sentenceNo(1)];
  for (const s of all) {
    assert.ok(!/[·—]/.test(s), `가운뎃점 또는 줄표: ${s.slice(0, 80)}`);
    assert.ok(!/Claude Code/.test(s));
  }
});

test('화면 문구 추출기: 큰따옴표, 작은따옴표, 여러 줄 백틱 문자열을 모두 뽑고 주석은 뺀다', () => {
  const src = "const a = \"큰 · 따옴표\"; // 주석 — 무시\nconst b = '작은 \\' 따옴표';\n/* 블록 · 주석 */ const c = `첫 줄\n둘째 — 줄 ${x ? 'Claude Code' : \"y\"} 끝`;";
  const out = jsStrings(src);
  assert.ok(out.includes('큰 · 따옴표'));
  assert.ok(out.includes("작은 ' 따옴표"));
  assert.ok(out.includes('둘째 — 줄'));
  assert.ok(out.includes('Claude Code'), '템플릿 안 식의 문자열도 뽑는다');
  assert.ok(!out.includes('주석'));
});

// ───────────────────────── 1단계 통합 수정 회귀 시험(카본 29건 + Sol 54건) ─────────────────────────
const masked = (t) => mask(t).masked;

test('[B1 GB1] PII: 성명 뒤 조사를 본체에 삼키지 않고 뒤 문장 재등장까지 가린다', () => {
  const a = mask('담당자 김하늘은 오전에 회신합니다. 김하늘에게 서류를 보냅니다.');
  assert.deepEqual(a.entities.map((e) => [e.kind, e.original]), [['person', '김하늘']]);
  assert.ok(!a.masked.includes('김하늘') && a.masked.includes('은 오전에') && a.masked.includes('에게 서류'), a.masked);
  const b = mask('주식회사 다온과의 협약을 맺었습니다. 다온은 내일 서명합니다.');
  assert.deepEqual(b.entities.map((e) => e.original), ['다온']);
  assert.ok(!b.masked.includes('다온'), b.masked);
});

test('[B1] PII: 복합 조사(께서, 께서는, 으로부터)와 직함 뒤 님, 씨', () => {
  for (const t of ['김민수 대표님께서 승인했습니다.', '박지훈 과장께서는 답했습니다.', '이서연 팀장님으로부터 받았습니다.', '최유진 실장님께는 보냈습니다.']) {
    const r = mask(t);
    assert.equal(r.order.length, 1, `${t} → ${r.masked}`);
    assert.equal(r.entities[0].kind, 'person');
  }
});

test('[B2] PII: 칸 이름 뒤 줄바꿈 너머 다음 줄 낱말(매출)을 이름, 거래처로 잡지 않는다', () => {
  for (const t of ['담당자\n매출은 늘었습니다.', '대표\n매출 보고', '거래처\n매출 현황', '회사명\n매출']) assert.equal(masked(t), t, t);
});

test('[GB2] PII: 다어절 거래처와 인용부호로 감싼 거래처 전체를 가린다', () => {
  const cases = [['거래처: 서울 새봄스튜디오', '서울 새봄스튜디오'], ['거래처: ‘새봄기획’과 계약했습니다.', '새봄기획'], ['납품처: "다온 테크"', '다온 테크'], ['발주처: 서울 새봄스튜디오입니다.', '서울 새봄스튜디오']];
  for (const [t, v] of cases) {
    const r = mask(t);
    assert.ok(r.entities.some((e) => e.kind === 'client' && e.original === v), `${t} → ${JSON.stringify(r.entities)}`);
    for (const w of v.split(' ')) assert.ok(!r.masked.includes(w), r.masked);
  }
});

test('[GB3] PII: 사업자 등록번호 띄어쓰기와 연락처 구분자 앞뒤 빈칸', () => {
  const a = mask('사업자 등록번호: 2148612345');
  assert.equal(a.entities[0].kind, 'bizno');
  assert.ok(!a.masked.includes('2148612345'));
  const b = mask('연락처 010 - 2345 - 6789 로 주세요.');
  assert.equal(b.entities[0].kind, 'phone');
  assert.equal(b.entities[0].original, '010 - 2345 - 6789');
});

test('[GB4] PII: 주소 칸 뒤 시, 군, 구 없는 도로명과 동, 층, 호 상세 주소', () => {
  for (const [t, v] of [['주소: 새봄로 123, 101동 201호', '새봄로 123, 101동 201호'], ['주소: 새봄로 12 3층', '새봄로 12 3층'], ['소재지 새봄로 123 B102호', '새봄로 123 B102호']]) {
    const r = mask(t);
    assert.equal(r.entities[0].kind, 'address');
    assert.equal(r.entities[0].original, v);
  }
});

test('[GB5] PII 센티넬: 원문에 「PII:」가 있으면 넌스를 붙여 가린 토큰 0개 문장이 훼손 오탐되지 않는다', () => {
  const t = 'PII: 개인정보 분류 설명입니다.';
  assert.match(chooseSentinelPrefix(t), /^⟪PII_[0-9a-f]{4}$/);
  const r = mask(t);
  assert.equal(r.order.length, 0);
  assert.deepEqual(unmaskStrict(t, r.map, r.order, { prefix: r.prefix }), { ok: true, text: t });
});

test('[GB5] 2차 파이프라인: 「PII:」 문장과 가린 이름 문장이 함께 있어도 토큰 없는 문장은 롤백되지 않는다', async () => {
  const segs = splitSegments('PII: 개인정보 분류 설명입니다. 대표 김민수입니다.');
  const r = await runExternalPass(segs, echoAdapter());
  assert.deepEqual(r.results.map((x) => x.status), ['unchanged', 'unchanged']);
});

test('[B8] PII: 모든 kind가 PII_KINDS 9종 안이고 김민수 대표, 대표 김민수 모두 person이다', () => {
  const r = mask('김민수 대표가 왔다. 대표 이영희입니다. 성명: 박서준');
  assert.ok(r.entities.length === 3 && r.entities.every((e) => e.kind === 'person'), JSON.stringify(r.entities));
  const all = mask(Object.values(PII9).join(' ') + ' 담당자 김하늘, 박지훈 과장, 거래처: ‘새봄기획’');
  assert.ok(all.entities.every((e) => PII_KINDS.includes(e.kind)));
  assert.ok(!Object.keys(core.PII_LABEL).includes('name'));
});

test('[B9] 1차 로컬 점검: 빈 입력도 pii가 { count, kinds, masked } 같은 꼴이다', () => {
  const empty = runLocalCheck('   ');
  const full = runLocalCheck(SAMPLE_DRAFT);
  assert.deepEqual(empty.pii, { count: 0, kinds: [], masked: '' });
  assert.deepEqual(Object.keys(empty.pii).sort(), Object.keys(full.pii).sort());
  assert.ok(full.pii.kinds.every((k) => PII_KINDS.includes(k)));
  assert.equal(runLocalCheck('가'.repeat(20001)).code, ENGINE_ERROR.TOO_LONG);
});

test('[B3 GB6] 2차 파이프라인: 낯선 sid, 병합(sid 누락) 응답은 멀쩡해 보이는 문장까지 전체 원문 롤백', async () => {
  const segs = splitSegments('매출은 10% 늘었다. 비용은 5% 줄었다.');
  const extra = await runExternalPass(segs, async (req) => ({ segments: [...req.segments.map((s) => ({ ...s, text: s.text.replace('늘었다', '증가했다') })), { sid: 's7', text: '끼어듦.' }] }));
  assert.equal(extra.allLocked, false);
  assert.ok(extra.results.every((x) => x.status === 'rolledback' && x.revised === x.original), JSON.stringify(extra.results));
  const merged = await runExternalPass(segs, async () => ({ segments: [{ sid: 's1', text: '매출은 10% 늘고 비용은 5% 줄었다.' }] }));
  assert.equal(merged.allLocked, false);
  assert.ok(merged.results.every((x) => x.status === 'rolledback' && x.revised === x.original));
  const dup = verifySegments(segs, [{ sid: 's1', text: '매출은 10% 증가했다.' }, { sid: 's2', text: '비용은 5% 줄었다.' }, { sid: 's2', text: '비용은 5% 줄었다.' }]);
  assert.equal(dup.results[0].status, 'rolledback');
});

test('[GB7] Fact-Lock: 빈칸 없는 쉼표 수치 목록(10%,20%,70%)의 수치를 모두 대조한다', () => {
  assert.deepEqual(extractFacts('비율은 10%,20%,70%입니다.').nums.map((n) => n.value), ['10%', '20%', '70%']);
  assert.equal(verifySegment('비율은 10%,20%,70%입니다.', '비율은 10%,25%,70%입니다.').ok, false);
  assert.deepEqual(extractFacts('예산 1,200,000원').nums.map((n) => n.value), ['1200000원']);
});

test('[GB8] Fact-Lock: 유니코드 빼기(U+2212)와 앞 통화 기호를 지킨다', () => {
  assert.equal(extractFacts('손익은 −5%입니다.').nums[0].value, '-5%');
  assert.equal(verifySegment('손익은 −5%입니다.', '손익은 5%입니다.').ok, false);
  assert.equal(verifySegment('손익은 −5%입니다.', '손익은 -5%입니다.').ok, true);
  assert.equal(verifySegment('가격은 $500입니다.', '가격은 ₩500입니다.').ok, false);
  assert.equal(verifySegment('가격은 €1,200입니다.', '가격은 €1200입니다.').ok, true);
});

test('[B7 GB9] Fact-Lock: 영문 복합 단위는 긴 것 우선, 뒤 영문자 경계로 변조를 막는다', () => {
  for (const [a, b] of [['500mg', '500ml'], ['500mg', '500m'], ['10Gbps', '10Mbps'], ['3GHz', '3MHz'], ['20cm', '20mm'], ['5KB', '5MB']]) {
    assert.equal(verifySegment(`용량은 ${a}입니다.`, `용량은 ${b}입니다.`).ok, false, `${a} ↔ ${b}`);
  }
  assert.equal(extractFacts('용량은 500mg입니다.').nums[0].unit, 'mg');
});

test('[B7 GB9] Fact-Lock: 한글 단위(자, 줄, 쪽, 페이지, 건)와 복합어 경계(버전 2 배포)', () => {
  assert.deepEqual(extractFacts('20자, 10줄, 3쪽, 12페이지, 5건').nums.map((n) => n.value), ['20자', '10줄', '3쪽', '12페이지', '5건']);
  assert.deepEqual(extractFacts('버전 2 배포 일정입니다.').nums.map((n) => n.value), ['2']);
  assert.deepEqual(extractFacts('2 자료를 봅니다.').nums.map((n) => n.value), ['2']);
  assert.equal(verifySegment('버전 2 배포 일정입니다.', '버전 2 배포 계획입니다.').ok, true);
  assert.equal(verifySegment('3명이 왔다.', '3개가 왔다.').ok, false);
});

test('[B6 GB10] Fact-Lock: 단일 한자어 수사(육 개월, 오 만 원)와 고유어 수사(열 건, 세 배 이상)', () => {
  assert.deepEqual(extractFacts('기간은 육 개월이고 상금은 오 만 원입니다.').nums.map((n) => n.value), ['육개월', '오만원']);
  assert.equal(verifySegment('기간은 육 개월입니다.', '기간은 삼 개월입니다.').ok, false);
  assert.equal(verifySegment('열 건을 처리했다.', '아홉 건을 처리했다.').ok, false);
  assert.equal(verifySegment('세 배 이상 빨라졌다.', '세 배 미만 빨라졌다.').ok, false);
  assert.equal(verifySegment('약 열 명이 왔다.', '정확히 열 명이 왔다.').ok, false);
  assert.equal(extractFacts('이 건은 중요합니다.').nums.length, 0, '지시어 「이 건」은 수가 아니다');
});

test('[B4 GB11] Fact-Lock: 숫자 뒤 「이고, 이며, 였고, 및, 반면」도 절을 나눈다', () => {
  assert.deepEqual(extractFacts('매출은 20%이고 비용은 10% 감소했다.').nums.map((n) => [n.anchor, n.direction]), [['매출', ''], ['비용', '-']]);
  assert.deepEqual(extractFacts('매출 20% 및 비용 10% 감소').nums.map((n) => n.direction), ['', '-']);
  assert.deepEqual(extractFacts('국내는 30%였고 해외는 5% 증가').nums.map((n) => n.direction), ['', '+']);
});

test('[B5 GB11] Fact-Lock: 가장 가까운 방향 어휘(앞쪽 명사 복합어 포함), 확장 어휘, 부정 서술', () => {
  assert.equal(extractFacts('매출 증가율 20%, 비용은 10% 줄었다.').nums[0].direction, '+');
  for (const [a, b] of [['가격을 10% 인상했다.', '가격을 10% 인하했다.'], ['예산을 5억 원 증액했다.', '예산을 5억 원 감액했다.'], ['인력을 10명 확충했다.', '인력을 10명 삭감했다.'],
    ['목표를 5% 상향했다.', '목표를 5% 하향했다.'], ['투자를 20% 늘렸다.', '투자를 20% 내린 셈이다.']]) {
    assert.equal(verifySegment(a, b).ok, false, `${a} ↔ ${b}`);
  }
  assert.equal(extractFacts('매출은 20% 증가하지 않았다.').nums[0].direction, 'neg+');
  assert.equal(verifySegment('매출은 20% 증가하지 않았다.', '매출은 20% 증가했다.').ok, false);
  assert.equal(verifySegment('비용은 10% 줄지 못했다.', '비용은 10% 줄었다.').ok, false);
  assert.equal(extractFacts('인상적인 성과로 20%를 달성했다.').nums[0].direction, '', '인상적은 방향이 아니다');
});

test('[GB12] Fact-Lock: 계약서, 제안서 같은 「~서」 문서 명사는 앵커로 남는다', () => {
  assert.equal(extractFacts('계약서 3부를 보냅니다.').nums[0].anchor, '계약서');
  assert.equal(verifySegment('계약서 3부, 제안서 2부를 보냅니다.', '제안서 3부, 계약서 2부를 보냅니다.').ok, false);
});

test('[B11 GB13] Fact-Lock: 날짜와 사건 앵커를 짝지어 일정 스왑을 막고, 14시와 3시 반을 정밀하게 뽑는다', () => {
  assert.equal(verifySegment('신청은 12월 1일, 발표는 12월 8일입니다.', '신청은 12월 8일, 발표는 12월 1일입니다.').ok, false);
  assert.equal(verifySegment('신청은 12월 1일, 발표는 12월 8일입니다.', '신청은 12월 1일이고, 발표는 12월 8일입니다.').ok, true);
  assert.deepEqual(extractFacts('회의는 14시입니다.').dates, ['14시']);
  assert.equal(verifySegment('회의는 14시입니다.', '회의는 14시에 합니다.').ok, true);
  assert.deepEqual(extractFacts('3시 반에 만납니다.').dates, ['3시반']);
  assert.equal(verifySegment('3시 반에 만납니다.', '3시에 만납니다.').ok, false);
});

test('[GB14] Fact-Lock: 법령명과 조, 항, 호를 함께 묶는다', () => {
  assert.equal(verifySegment('민법 제10조에 따른다.', '상법 제10조에 따른다.').ok, false);
  assert.deepEqual(extractFacts('개인정보 보호법 제15조와 근로기준법 시행령 제3조').laws, ['개인정보보호법제15조', '근로기준법시행령제3조']);
  assert.deepEqual(extractFacts('같은 법 제3조').laws, ['제3조']);
});

test('[GB15] Fact-Lock: 라벨 뒤 다어절 기관명 전체와 법인명 끝 실제 조사만 뗀다', () => {
  assert.equal(verifySegment('주최: 서울 디자인 협회', '주최: 서울 공예 협회').ok, false);
  assert.deepEqual(extractFacts('주최는 서울 디자인 협회입니다.').propers, ['주최=서울 디자인 협회']);
  assert.equal(verifySegment('주식회사 새봄페이와 계약했다.', '주식회사 새봄페와 계약했다.').ok, false);
  assert.equal(verifySegment('주식회사 새봄페이와 계약했다.', '주식회사 새봄페이는 계약했다.').ok, true);
});

test('[B10 GB16] Fact-Lock: URL 한글 조사는 떼고 경로 안 균형 괄호는 남긴다', () => {
  assert.deepEqual(extractFacts('자세한 건 https://synk.im에서 보세요.').urls, ['https://synk.im']);
  assert.equal(verifySegment('자세한 건 https://synk.im에서 보세요.', '자세한 건 https://synk.im을 보세요.').ok, true);
  assert.deepEqual(extractFacts('참고 https://example.com/wiki/proof_(logic) 입니다.').urls, ['https://example.com/wiki/proof_(logic)']);
  assert.deepEqual(extractFacts('(https://example.com/a) 참고').urls, ['https://example.com/a']);
});

test('[A1 GA11] 검색어: 날짜와 퍼센트는 지키고 식별 번호꼴만 지운다', () => {
  assert.ok(buildSearchQuery('행사는 2024. 12. 31.까지 15% 할인').includes('2024. 12. 31.'));
  const q = buildSearchQuery('기간 2024.01.01 - 2024.12.31 동안 20% 할인, 마감 2025-12-31');
  for (const v of ['2024.01.01', '2024.12.31', '20%', '2025-12-31']) assert.ok(q.includes(v), `${v} 지워짐: ${q}`);
  const r = buildSearchQuery('번호 110123456789 와 010 2345 6789, 900101-1234567 매출 15%');
  assert.ok(!/110123456789|2345|1234567/.test(r) && r.includes('15%'), r);
});

test('[A2 GA5] 출처: 주장의 다른 수치와 맞은 발췌, 다른 지표의 수치는 모순이 아니라 확인 필요', () => {
  const a = compareSnippet('매출이 20%에서 40%로 늘었다.', '매출이 40%를 기록했다.');
  assert.equal(a.contradiction, false);
  assert.equal(a.match, false);
  assert.equal(classifySource({ text: '매출이 20%에서 40%로 늘었다.' }, { verdict: 'supported', sourceUrl: 'https://a.example', evidenceSnippet: '매출이 40%를 기록했다.' }).status, 'unverified');
  assert.equal(compareSnippet('매출이 40% 늘었다.', '비용이 4% 늘었다.').contradiction, false);
  assert.equal(compareSnippet('매출이 40% 늘었다.', '매출이 4% 늘었다.').contradiction, true);
});

test('[A3 GA6] 주장 추출: 1위 앞 숫자 경계와 직책, 부사, 측정명 복합어 제외', () => {
  const claims = extractClaims(splitSegments('최고경영자가 왔다. 최대한 빨리 하겠습니다. 유일하게 남았다. 오늘 최고기온입니다. 업계 1위입니다. 국내 최초입니다.'));
  assert.deepEqual(claims.map((c) => c.text), ['업계 1위입니다.', '국내 최초입니다.']);
  assert.equal(core.SUPERLATIVE.test('11위'), false);
  assert.equal(core.SUPERLATIVE.test('21위'), false);
});

test('[GA12] 출처: 최상급 낱말 포함만으로 verified가 되지 않고, 정면 부정은 불일치', () => {
  const c = { text: '업계 최초입니다.' };
  assert.equal(classifySource(c, { verdict: 'supported', sourceUrl: 'https://a.example', evidenceSnippet: '업계 최초입니다.' }).status, 'unverified');
  assert.equal(classifySource(c, { verdict: 'supported', sourceUrl: 'https://a.example', evidenceSnippet: '업계 최초가 아닙니다.' }).status, 'contradicted');
  assert.equal(classifySource(claim40, { verdict: 'supported', sourceUrl: 'https://a.example', evidenceSnippet: '2025년 국내 매출은 40% 증가했다는 것은 사실이 아닙니다.' }).status, 'unverified');
});

test('[GA7] 출처: 안전한 http(s) URL이 없으면 발췌가 모순이어도 무조건 unverified', () => {
  for (const sourceUrl of [undefined, '', 'javascript:alert(1)', 'ftp://a.example/x']) {
    const r = classifySource(claim40, { verdict: 'supported', sourceUrl, evidenceSnippet: '2025년 국내 매출은 4% 증가했다.' });
    assert.equal(r.status, 'unverified', String(sourceUrl));
    assert.equal(r.sourceUrl, null);
  }
});

test('[C6 GC1] 세그먼트: 빈칸 둔 날짜, 줄 머리 번호, 영문 약어 뒤에서 끊지 않는다', () => {
  assert.deepEqual(splitSegments('마감은 2026. 1. 15. 오후입니다. 다음 문장.').map((s) => s.text), ['마감은 2026. 1. 15. 오후입니다.', '다음 문장.']);
  assert.deepEqual(splitSegments('2026. 12. 9. 발표합니다.').map((s) => s.text), ['2026. 12. 9. 발표합니다.']);
  assert.deepEqual(splitSegments('1. 개요\n2. 내용입니다. 끝.').map((s) => s.text), ['1. 개요', '2. 내용입니다.', '끝.']);
  assert.equal(splitSegments('도구 e.g. 망치, i.e. 공구 etc. 그리고 A vs. B, Mr. Kim, Dr. Lee 입니다. 끝.').length, 2);
  const t = '마감은 2026. 1. 15. 오후입니다.\n1. 개요';
  assert.equal(joinSegments(splitSegments(t)), t);
});

test('[GC12] 세그먼트: 연속 구두점, 긴 입력에도 선형 시간', () => {
  const t0 = Date.now();
  splitSegments('.'.repeat(20000));
  splitSegments('!?'.repeat(10000));
  splitSegments('가. '.repeat(6600));
  assert.ok(Date.now() - t0 < 500, `${Date.now() - t0}ms`);
});

test('[C1~C5 GC2~GC10] 슬롭: 오치환, 비문 없는 제안', () => {
  const S = (t) => detectSlop(t).suggestion;
  // opener 뒤 경계
  for (const t of ['결국에는 해냈다.', '결국은 같다.', '결론적으로는 좋다.']) assert.equal(S(t), null, t);
  // important 종결형만
  assert.equal(S('기록하는 것이 중요하다고 말했다.'), null);
  assert.equal(S('기록하는 것이 중요합니다.'), '기록해야 합니다.');
  // regarding 번역투만
  assert.equal(S('판교에 있어 가깝습니다.'), null);
  assert.equal(S('사무실에 있어서 편합니다.'), null);
  assert.equal(S('개발에 있어서 중요한 점입니다.'), '개발에서 중요한 점입니다.');
  assert.equal(S('개발에 있어서의 원칙입니다.'), '개발에서의 원칙입니다.');
  // hedge 가능성 보존
  assert.equal(S('비용을 줄일 수 있을 것으로 보입니다.'), '비용을 줄일 수 있습니다.');
  // sycophant 단독, 문두만
  assert.equal(S('환불이 가능한 것은 물론입니다.'), null);
  const solo = detectSlop('좋은 질문입니다!');
  assert.equal(solo.suggestion, '');
  assert.equal(solo.removal, true);
  // journey 실제 여행, 서류명 보존
  assert.equal(S('여정표를 보냅니다.'), null);
  assert.equal(S('3박 4일 여정입니다.'), null);
  assert.equal(S('마감 자동화 여정을 걸어 왔습니다.'), '마감 자동화 과정을 거쳐 왔습니다.');
  // horizon 조사 호응
  assert.equal(S('패러다임의 전환을 이끕니다.'), '큰 변화를 이끕니다.');
  assert.equal(S('패러다임의 전환이 왔습니다.'), '큰 변화가 왔습니다.');
  assert.equal(S('새로운 지평으로 갑니다.'), '새 길로 갑니다.');
  // can-say 인용 발화 보존
  assert.equal(S('그것은 아니라고 할 수 있습니다.'), null);
  assert.equal(S('핵심 도구라고 할 수 있습니다.'), '핵심 도구입니다.');
  // em-dash 시각 범위
  assert.equal(S('근무는 09:00―18:00입니다.'), '근무는 09:00~18:00입니다.');
  // lets-see 약속 뜻 보존
  assert.equal(S('오늘은 장점을 살펴보겠습니다.'), null);
  assert.equal(S('장점을 살펴보도록 하겠습니다.'), '장점을 살펴보겠습니다.');
  assert.equal(S('지금부터 장점을 살펴보겠습니다.'), '장점을 살펴보겠습니다.');
  // synergy 붙여쓰기
  assert.equal(S('시너지효과를 냅니다.'), '협업 효과를 냅니다.');
  assert.equal(S('시너지 효과를 냅니다.'), '협업 효과를 냅니다.');
});

test('[GC2] 슬롭: 겹친 규칙은 앞 규칙이 고친 결과를 이어서 검사하고, 단독 감탄 문장은 삭제 제안으로 마감본에서 빠진다', () => {
  const r = detectSlop('결론적으로, 다양한 시너지효과를 이를 통해 냅니다.');
  assert.deepEqual(r.ruleIds, ['opener', 'diverse', 'synergy', 'through-this']);
  assert.equal(r.suggestion, '여러 협업 효과를 이렇게 냅니다.');
  const check = runLocalCheck('좋은 질문입니다! 매출은 40% 늘었습니다.');
  const f = check.findings.find((x) => x.sid === 's1');
  assert.equal(f.status, 'proposed');
  assert.equal(f.suggestion, '');
  assert.equal(composeFinal(check.segments, { s1: '' }), '매출은 40% 늘었습니다.');
});

test('[C7 GC11] 독자 렌즈: 확장 약어, 영어, 최상급 복합어 제외, 연도 숫자, 날짜 덩어리', () => {
  const F = core.sentenceFeatures;
  assert.equal(F('SaaS PoC 도입').jargon, 2);
  assert.equal(F('DevOps B2B 전환').jargon, 2);
  assert.equal(F('Platform Dashboard 연동').jargon, 2);
  assert.equal(F('KUBERNETES 도입').jargon, 1);
  assert.equal(F('오늘 최고기온은 높다.').superlative, 0);
  assert.equal(F('최고경영자가 왔다.').superlative, 0);
  assert.equal(F('최고치를 찍었다.').superlative, 0);
  assert.equal(F('2026년 업계 최고 수준입니다.').superlative, 1);
  assert.equal(F('세부 일정은 2026년 1월 15일 오후 3시 설명회에서 공유드리겠습니다.').numbers, 0);
  assert.equal(F('매출 12억, 이익 3억, 인원 40명, 고객 900곳입니다.').numbers, 1);
});

test('[A4 A5 A6 A7 A8 GA1~GA13] 화면 원문: 재점검 전 복사 차단, 초안 보호, 경합 폐기, 가림 해제, aria-pressed 제거, 문장 순번, 무채색 경고 테두리', () => {
  const app = readFileSync(path.join(APP_DIR, 'app.mjs'), 'utf8');
  const css = readFileSync(path.join(APP_DIR, 'app.css'), 'utf8');
  assert.match(app, /el\.copyBtn\.disabled = !r \|\| state\.stale/);
  assert.match(app, /if \(!state\.result \|\| state\.stale\) return;\r?\n  const text = composeFinal/);
  assert.match(app, /el\.final\.hidden = !r \|\| state\.stale/);
  assert.match(app, /myRunId !== state\.runId \|\| state\.result !== r \|\| state\.stale/);
  assert.match(app, /previousDraft/);
  assert.match(app, /x\.status === 'rolledback'/);
  assert.ok(!/maskToggle[^\n]*aria-pressed/.test(app) && !/maskToggle\.setAttribute\('aria-pressed'/.test(app), '#maskToggle aria-pressed 제거');
  assert.ok(!/toUpperCase\(\)/.test(app), '카드 머리에 내부 sid를 보이지 않는다');
  assert.equal(core.MICROCOPY.sentenceNo(2), '문장 2');
  assert.equal(core.MICROCOPY.sampleSwapped, '샘플 초안으로 바꿨습니다.');
  assert.equal(core.MICROCOPY.restoreDraft, '내 초안 되돌리기');
  assert.equal(core.MICROCOPY.emptyDraft, '먼저 점검할 초안을 붙여 넣어 주세요.');
  assert.equal(core.MICROCOPY.tooLong, '초안은 2만 자까지 점검합니다.');
  assert.match(css, /\.card\.is-settled \{ animation: none; \}/);
  assert.match(css, /\.badge\[data-tone="warn"\] \{[^}]*border-color: var\(--hair-2\)/);
  assert.ok(!/border[^;{}]*rgba\(242, 196, 109/.test(css), '금색 테두리 없음');
});

// ───────────────────────── Fable 5.2 최종 검수 F1~F7 ─────────────────────────
test('[F1] Fact-Lock: 슬롭 규칙이 지운 접속, 지시, 수식어만 다른 문장은 오탐 롤백하지 않는다', () => {
  for (const s of [
    '이를 통해 매출이 20% 늘었습니다.',
    '결국 매출은 20% 늘었습니다.',
    '결론적으로 2025년 매출은 40% 증가했습니다.',
    '저희는 다양한 고객사 30곳과 일했습니다.',
    '혁신적인 제품 3종을 냈습니다.',
  ]) {
    const r = runLocalCheck(s);
    assert.equal(r.ok, true, s);
    assert.ok(r.findings.length >= 1, s);
    assert.ok(r.findings.every((f) => f.status === 'proposed'), `${s} ${JSON.stringify(r.findings)}`);
    assert.equal(r.factLocked, true, s);
  }
  // 핵심 명사가 같고 한쪽이 다른 쪽을 품거나 둘째 어절이 수식어뿐이면 같은 지표
  assert.equal(core.sameAnchor('국내 매출', '매출'), true);
  assert.equal(core.sameAnchor('다양한 고객사', '여러 고객사'), true);
  assert.equal(core.sameAnchor('국내 매출', '해외 매출'), false);
  assert.equal(core.sameAnchor('신청', ''), false);
  // 2어절 항목 스왑, 일정 스왑은 계속 막는다
  assert.equal(verifySegment('국내 매출 20%, 해외 매출 80%입니다.', '해외 매출 20%, 국내 매출 80%입니다.').ok, false);
  assert.equal(verifySegment('계약금 20%, 잔금 80%입니다.', '잔금 20%, 계약금 80%입니다.').ok, false);
  assert.equal(verifySegment('신청은 12월 1일, 발표는 12월 8일입니다.', '발표는 12월 1일, 신청은 12월 8일입니다.').ok, false);
  assert.equal(verifySegment('신청은 12월 1일, 발표는 12월 8일입니다.', '12월 1일 발표, 12월 8일 신청입니다.').ok, false);
});

test('[F2] 가림: 사장, 회장, 대리 같은 정본 직함 앞 이름도 mask와 검색어에서 완전히 가린다', () => {
  for (const [s, name] of [
    ['김민수 사장은 2025년 매출이 40% 늘었다고 밝혔습니다.', '김민수'],
    ['이영희 회장님께서 참석하셨습니다.', '이영희'],
    ['박지훈 대리에게 전달했습니다.', '박지훈'],
  ]) {
    const m = mask(s);
    assert.ok(!m.masked.includes(name), m.masked);
    assert.ok(m.entities.some((e) => e.kind === 'person' && e.original === name), JSON.stringify(m.entities));
    const q = buildSearchQuery(s);
    for (const ch of [name, name.slice(1)]) assert.ok(!q.includes(ch), q);
  }
  for (const t of ['부회장', '전무', '상무', '수석', '매니저', '파트장', '지점장', '점장', '소장', '국장', '위원', '변호사', '회계사', '노무사', '세무사', '연구원', '선생님']) {
    assert.ok(!mask(`최지우 ${t}에게 보냈습니다.`).masked.includes('최지우'), t);
  }
  assert.equal(mask('정하늘 부회장이 왔습니다.').entities[0].original, '정하늘');
});

test('[F3] 가림: 일반 명사, 쌍점 없는 칸의 일반 낱말, 은행 이름 뒤 날짜를 가리지 않는다', () => {
  for (const s of ['국내 대표 기업입니다.', '한국 대표 브랜드입니다.', '신입 사원 교육을 합니다.', '담당자 확인 후 연락드립니다.', '대표 기능은 요약입니다.', '대표 이미지는 파랑입니다.', '대구 2026-01-15 설명회']) {
    assert.equal(mask(s).masked, s, s);
  }
  // 쌍점 칸과 성씨 이름, 은행 낱말이 있는 계좌는 그대로 가린다
  assert.ok(!mask('대표 김민수입니다.').masked.includes('김민수'));
  assert.ok(!mask('담당자: 하늘이').masked.includes('하늘이'));
  assert.ok(!mask('대구은행 1234-56-78901234').masked.includes('1234-56-78901234'));
  assert.ok(!mask('대구 504-10-123456-7').masked.includes('504-10-123456-7'));
});

test('[F4] Fact-Lock: 흑자/적자, 상회/하회, 고유어 단위, 요일, 모델명과 버전 변조를 막는다', () => {
  const blocked = [
    ['영업이익 30억 원을 냈습니다.', '영업손실 30억 원을 냈습니다.'],
    ['3분기는 10억 원 흑자였습니다.', '3분기는 10억 원 적자였습니다.'],
    ['목표를 5% 상회했습니다.', '목표를 5% 하회했습니다.'],
    ['예상을 5% 웃돌았습니다.', '예상을 5% 밑돌았습니다.'],
    ['회의는 두 시간 걸립니다.', '회의는 세 시간 걸립니다.'],
    ['두 주 뒤에 뵙겠습니다.', '세 주 뒤에 뵙겠습니다.'],
    ['아이는 다섯 살입니다.', '아이는 여섯 살입니다.'],
    ['차량 두 대가 있습니다.', '차량 세 대가 있습니다.'],
    ['세 사람이 옵니다.', '네 사람이 옵니다.'],
    ['네 시에 만납니다.', '다섯 시에 만납니다.'],
    ['회의는 월요일입니다.', '회의는 화요일입니다.'],
    ['iPhone15에서 시험했습니다.', 'iPhone16에서 시험했습니다.'],
    ['버전 3.10.2를 씁니다.', '버전 3.10.3을 씁니다.'],
  ];
  for (const [a, b] of blocked) assert.equal(verifySegment(a, b).ok, false, `${a} → ${b}`);
  for (const [a, b] of [
    ['영업이익은 30억 원입니다.', '영업이익이 30억 원입니다.'],
    ['회의는 월요일입니다.', '회의는 월요일에 합니다.'],
    ['iPhone15에서 시험했습니다.', 'iPhone15로 시험했습니다.'],
  ]) assert.equal(verifySegment(a, b).ok, true, `${a} → ${b}`);
  assert.equal(extractFacts('영업이익 30억 원').nums[0].anchor, '영업이익');
});

test('[F5] 화면: 2만 자 초과 입력은 강제 maxlength로 침묵하지 않고 상태 줄에 잘림을 알린다', () => {
  const app = readFileSync(path.join(APP_DIR, 'app.mjs'), 'utf8');
  assert.ok(!/maxlength:/.test(app), 'textarea 강제 maxlength 없음');
  assert.match(app, /el\.draft\.value\.length > MAX_DRAFT_CHARS/);
  assert.match(app, /state\.notice = over \? MICROCOPY\.tooLong : ''/);
  // 길이 안내는 재점검 안내에 가려지지 않는다
  const st = app.slice(app.indexOf('function statusText'));
  assert.ok(st.indexOf('state.notice') < st.indexOf('state.stale'));
});

test('[F6] 슬롭: 여정은 「과정을 거쳐」로, 샘플 전체 제안 적용 결과가 자연스러운 한국어로 고정된다', () => {
  assert.equal(detectSlop('혼자 창업의 길에서 여정을 걸어 왔습니다.').suggestion, '혼자 창업의 길에서 과정을 거쳐 왔습니다.');
  assert.ok(!/함께[^.]*함께해/.test(detectSlop('고객사와 함께 여정을 걸어 왔습니다.').suggestion));
  const r = runLocalCheck(SAMPLE_DRAFT);
  assert.equal(r.factLocked, true);
  const applied = Object.fromEntries(r.findings.filter((f) => f.status === 'proposed').map((f) => [f.sid, f.suggestion]));
  assert.equal(composeFinal(r.segments, applied), [
    '안녕하세요, (주)한빛솔루션 대표 김민수입니다.',
    '저희는 여러 고객사와 함께 새로운 마감 자동화 과정을 거쳐 왔습니다.',
    '2025년 국내 매출은 전년 대비 40% 증가했고, 해외 매출은 12% 감소했습니다.',
    '이번 제안의 계약금은 20%, 잔금은 80%이며, 납품처는 다온입니다.',
    '이렇게 귀사의 보고서 작성 시간을 약 30% 줄일 수 있습니다.',
    '업계 최고 수준의 정확도를 지키려면 KPI 대시보드와 ERP 데이터를 매일 대조해야 합니다.',
    '세부 일정은 2026년 1월 15일 오후 3시 설명회에서 공유드리겠습니다.',
    '담당자: 박지훈 과장, 010-2345-6789, jihoon.park@hanbit-sol.example',
    '사업자번호 214-86-12345, 주소 서울특별시 강남구 테헤란로 123, 4층',
  ].join('\n'));
});

test('[F7] 글꼴: 실은 글꼴마다 OFL 라이선스 고지가 함께 있다', () => {
  const dir = path.join(APP_DIR, 'assets', 'fonts');
  for (const f of ['InterTight-OFL.txt', 'DMMono-OFL.txt', 'SUIT-LICENSE_OFL.txt']) {
    assert.ok(existsSync(path.join(dir, f)), f);
    assert.match(readFileSync(path.join(dir, f), 'utf8'), /SIL Open Font License/);
  }
});

test('[FA6] 사실 잠금: 슬롭 규칙이 바꾸는 수식, 접속 어휘만으로는 앵커가 바뀌지 않아 정상 제안이 된다', () => {
  for (const s of [
    '이 제품은 획기적인 기능 5가지를 제공합니다.',
    '품질뿐만 아니라 가격도 20% 낮췄습니다.',
    '업무를 자동화함으로써 비용을 20% 줄였습니다.',
    '신청에는 필수적인 서류 3종이 필요합니다.',
    '저희는 다양한 고객사 30곳과 일했습니다.',
  ]) {
    const r = runLocalCheck(s);
    assert.ok(r.findings.length >= 1, s);
    assert.ok(r.findings.every((f) => f.status === 'proposed'), `${s} ${JSON.stringify(r.findings)}`);
    assert.equal(r.factLocked, true, s);
  }
  // 같은 끝 명사가 거듭 나오는 문장의 수식어 차이는 슬롭 치환끼리면 통과한다
  assert.equal(verifySegment('혁신적인 기능 3개, 기존 기능 5개입니다.', '새로운 기능 3개, 기존 기능 5개입니다.').ok, true);
  assert.equal(verifySegment('다양한 기능 3개, 기존 기능 5개입니다.', '여러 기능 3개, 기존 기능 5개입니다.').ok, true);
});

test('[FA6, FA4] 사실 잠금: 같은 끝 명사가 거듭 나오면 전체 앵커로 엄격히 비교해 항목, 당사자 스왑을 막는다', () => {
  for (const [a, b] of [
    ['국내 매출 20%, 매출 80%입니다.', '매출 20%, 국내 매출 80%입니다.'],
    ['새로운 고객은 30명, 기존 고객은 70명입니다.', '기존 고객은 30명, 새로운 고객은 70명입니다.'],
    ['신규 고객은 30명, 기존 고객은 70명입니다.', '기존 고객은 30명, 신규 고객은 70명입니다.'],
    ['귀사 부담은 30%, 당사 부담은 70%입니다.', '당사 부담은 30%, 귀사 부담은 70%입니다.'],
    ['저희 몫은 40%, 귀사 몫은 60%입니다.', '귀사 몫은 40%, 저희 몫은 60%입니다.'],
    ['국내 단독 매출 20%, 매출 80%입니다.', '매출 20%, 국내 단독 매출 80%입니다.'],
  ]) {
    assert.equal(verifySegment(a, b).ok, false, `${a} -> ${b}`);
  }
  assert.equal(core.sameAnchor('귀사 부담', '당사 부담'), false);
});

test('[FA3] 사실 잠금: 지표 명사 부호와 서술어 방향을 따로 대조한다', () => {
  assert.equal(verifySegment('순이익 12억 원으로 감소했습니다.', '순이익 12억 원으로 증가했습니다.').ok, false);
  assert.equal(verifySegment('영업손실 5억 원으로 축소했습니다.', '영업손실 5억 원으로 확대했습니다.').ok, false);
  assert.equal(verifySegment('영업이익은 100억 원 흑자입니다.', '영업이익은 100억 원 적자입니다.').ok, false);
  assert.equal(verifySegment('순이익 12억 원으로 감소했습니다.', '순손실 12억 원으로 감소했습니다.').ok, false);
  assert.equal(extractFacts('순이익 12억 원으로 감소했습니다.').nums[0].direction, '+:-');
  assert.equal(extractFacts('영업손실 5억 원으로 축소했습니다.').nums[0].direction, '-:-');
  // 같은 글은 그대로 통과한다
  assert.equal(verifySegment('순이익 12억 원으로 감소했습니다.', '순이익이 12억 원으로 감소했습니다.').ok, true);
});

test('[FA1] 가림: 쌍점 없는 대표, 담당자 칸의 모든 성씨, 복성, 외국어 한글 이름을 가린다', () => {
  for (const [s, name] of [
    ['대표 나민수는 2019년 창업했습니다.', '나민수'],
    ['대표 나민수입니다.', '나민수'],
    ['담당자 라미란 과장', '라미란'],
    ['대표 다니엘은 미국에서 왔습니다.', '다니엘'],
    ['대표 남궁민수는 참석합니다.', '남궁민수'],
    ['대표 제갈공명입니다.', '제갈공명'],
    ['담당자 목진영 대리에게 연락하세요.', '목진영'],
    ['대표 태민호는 말했습니다.', '태민호'],
  ]) {
    const hits = detectPii(s).filter((e) => e.kind === 'person').map((e) => e.original);
    assert.deepEqual(hits, [name], s);
    assert.ok(!mask(s).masked.includes(name), s);
  }
  for (const s of ['담당자 확인 후 연락드립니다.', '대표 기능은 자동화입니다.', '대표 이미지는 아래와 같습니다.', '담당자 배정 후 안내합니다.']) {
    assert.deepEqual(detectPii(s).filter((e) => e.kind === 'person'), [], s);
  }
});

test('[FA2] 가림: 직함 앞 일반 명사는 사람 이름으로 가리지 않는다', () => {
  for (const s of ['심사위원이 평가합니다.', '공인회계사가 검토했습니다.', '마케팅 매니저가 왔습니다.', '편의점 사장님께 드립니다.',
    '전문위원 회의가 열립니다.', '현장 소장이 확인했습니다.', '명예회장은 참석했습니다.', '경제연구원 발표가 있습니다.']) {
    assert.deepEqual(detectPii(s).filter((e) => e.kind === 'person'), [], s);
  }
  // 진짜 이름 + 직함은 계속 가린다
  assert.deepEqual(detectPii('김민수 대표와 박지훈 과장님께 드립니다.').filter((e) => e.kind === 'person').map((e) => e.original), ['김민수', '박지훈']);
});

test('[FA5] 화면: 2만 자 한도 입력은 커서 앞 새 글에서 덜어 내고 커서 위치를 지킨다', () => {
  const src = readFileSync(path.join(APP_DIR, 'app.mjs'), 'utf8');
  const body = src.slice(src.indexOf('function onDraftInput'), src.indexOf('function selectPersona'));
  assert.match(body, /selectionEnd/);
  assert.match(body, /setSelectionRange\(/);
  assert.match(body, /MICROCOPY\.tooLong/);
});

// ───────────────────────── r4 구조 재설계: 2겹 사실 잠금, 칸 이름 3자 원칙, 방향 정책 ─────────────────────────
/* 규칙마다 사실 문구(F)를 감싸는 슬롭 문장 틀. 새 규칙을 더하면 여기 틀이 없어 아래 시험이 실패한다 */
const SLOP_CARRIERS = Object.freeze({
  opener: (f) => `결론적으로 ${f} 성과를 냈습니다.`,
  important: (f) => `${f} 성과를 기록하는 것이 중요합니다.`,
  diverse: (f) => `다양한 채널에서 ${f} 성과를 냈습니다.`,
  innovative: (f) => `혁신적인 방식으로 ${f} 성과를 냈습니다.`,
  synergy: (f) => `두 팀의 시너지로 ${f} 성과를 냈습니다.`,
  hedge: (f) => `${f} 성과를 낼 수 있을 것으로 보입니다.`,
  'not-only': (f) => `품질뿐만 아니라 ${f} 성과도 냈습니다.`,
  regarding: (f) => `마케팅에 있어서의 ${f} 성과를 정리했습니다.`,
  sycophant: (f) => `물론입니다 ${f} 성과를 냈습니다.`,
  journey: (f) => `성장 여정에서 ${f} 성과를 냈습니다.`,
  horizon: (f) => `게임 체인저로 ${f} 성과를 냈습니다.`,
  'can-say': (f) => `${f} 성과라고 할 수 있습니다.`,
  'em-dash': (f) => `올해는 — ${f} 성과를 냈습니다.`,
  'through-this': (f) => `이를 통해 ${f} 성과를 냈습니다.`,
  'by-doing': (f) => `업무를 자동화함으로써 ${f} 성과를 냈습니다.`,
  'lets-see': (f) => `지금부터 ${f} 성과를 알아보겠습니다.`,
  essential: (f) => `핵심적인 전략으로 ${f} 성과를 냈습니다.`,
  'double-passive': (f) => `${f} 성과가 접수되어진 상태입니다.`,
});

/* 사실 문구와 그 변조(값, 방향, 항목 스왑, 따옴표 제품명) */
const FACT_CASES = Object.freeze([
  { fact: '매출 20% 증가', bad: ['매출 25% 증가', '매출 20% 감소'] },
  { fact: '비용 1,000만 원 절감', bad: ['비용 1,500만 원 절감', '비용 1,000만 원 증가'] },
  { fact: '2025년 3월 매출 20% 증가', bad: ['2025년 4월 매출 20% 증가', '2025년 3월 매출 20% 감소'] },
  { fact: '서비스 3가지 추가', bad: ['서비스 4가지 추가'] },
  { fact: '매출 두 배 성장', bad: ['매출 세 배 성장', '매출 두 배 감소'] },
  { fact: '서울 지점 매출 20억 원, 부산 지점 매출 30억 원', bad: ['부산 지점 매출 20억 원, 서울 지점 매출 30억 원', '서울 지점 매출 25억 원, 부산 지점 매출 30억 원'] },
  { fact: '핵심 기능 3개, 새로운 기능 5개', bad: ['새로운 기능 3개, 핵심 기능 5개'] },
  { fact: '국내 새로운 고객 20명, 해외 새로운 고객 30명', bad: ['해외 새로운 고객 20명, 국내 새로운 고객 30명'] },
  { fact: '"혁신적인 하루" 매출 20% 증가', bad: ['"새로운 하루" 매출 20% 증가'] },
]);

test('[r4 Q2] 슬롭 18개 규칙 양면 전수: 로컬 제안은 오탐 롤백 0건, 값, 방향, 항목, 따옴표 제품명 변조는 100% 롤백', () => {
  assert.equal(SLOP_RULES.length, 18);
  for (const rule of SLOP_RULES) assert.equal(typeof SLOP_CARRIERS[rule.id], 'function', `새 규칙 ${rule.id}의 양면 시험 틀이 없다`);
  assert.deepEqual(Object.keys(SLOP_CARRIERS).sort(), SLOP_RULES.map((r) => r.id).sort());
  let forward = 0;
  let reverse = 0;
  for (const rule of SLOP_RULES) {
    const wrap = SLOP_CARRIERS[rule.id];
    for (const { fact, bad } of FACT_CASES) {
      const s = wrap(fact);
      // 정방향: 이 규칙이 걸리고, 제안이 사실 잠금을 통과한다
      const r = runLocalCheck(s);
      assert.equal(r.ok, true, s);
      assert.equal(r.findings.length, 1, s);
      assert.ok(r.findings[0].ruleIds.includes(rule.id), `${rule.id}: ${s} ${JSON.stringify(r.findings[0].ruleIds)}`);
      assert.equal(r.findings[0].status, 'proposed', `${s} ${JSON.stringify(r.findings[0])}`);
      assert.equal(r.factLocked, true, s);
      assert.equal(verifySegment(s, r.findings[0].suggestion).ok, true, s);
      forward++;
      // 역방향: 같은 문장 틀의 변조는 원문 꼴이든 슬롭 정리 꼴이든 모두 롤백
      for (const b of bad) {
        const changed = wrap(b);
        const tidied = detectSlop(changed).suggestion ?? changed;
        for (const out of [changed, tidied]) {
          const v = verifySegment(s, out);
          assert.equal(v.ok, false, `${s} -> ${out}`);
          assert.equal(v.code, FACT_ERROR.FACT_CHANGED);
          reverse++;
        }
      }
    }
  }
  assert.equal(forward, 18 * FACT_CASES.length);
  assert.ok(reverse >= 18 * 2 * 13, String(reverse));
});

test('[r4 Q2] 슬롭 정규화: 고정점 단일 정본이고 따옴표 안 고유명사는 탐지, 치환하지 않는다', () => {
  assert.equal(typeof core.normalizeSlopText, 'function');
  const s = '결론적으로 "혁신적인 하루" 캠페인은 혁신적인 기능 3개를 냈습니다.';
  const n = core.normalizeSlopText(s);
  assert.equal(n, '"혁신적인 하루" 캠페인은 새로운 기능 3개를 냈습니다.');
  assert.equal(core.normalizeSlopText(n), n, '고정점');
  assert.equal(detectSlop(s).suggestion, n);
  for (const q of ['「혁신적인 하루」를 출시했습니다.', '‘다양한 맛’ 세트를 냅니다.', '『게임 체인저』를 읽었습니다.', '“시너지 랩”과 계약했습니다.']) {
    assert.equal(detectSlop(q).suggestion, null, q);
  }
  // 따옴표 제품명 변조는 1겹(원문끼리)에서 막힌다
  for (const [a, b] of [
    ['"혁신적인 하루" 매출이 20% 늘었습니다.', '"새로운 하루" 매출이 20% 늘었습니다.'],
    ['「혁신적인 하루」를 출시했습니다.', '「새로운 하루」를 출시했습니다.'],
    ['『게임 체인저』를 읽었습니다.', '『판을 바꾸는 사례』를 읽었습니다.'],
  ]) assert.equal(verifySegment(a, b).ok, false, `${a} -> ${b}`);
});

test('[r4 Q2] Fable 지적 예문: 로컬 슬롭 제안은 모두 정상 제안이 된다', () => {
  for (const s of [
    '업무를 자동화함으로써 20%의 비용을 줄였습니다.',
    '손실을 최소화함으로써 비용을 15% 줄였습니다.',
    '이익을 재투자함으로써 매출이 20% 늘었습니다.',
    '올해 매출은 — 전년 대비 — 20% 늘었습니다.',
    '매출은 2배라고 할 수 있습니다.',
    '업계 1위라고 할 수 있습니다.',
    '지금부터 3가지 방법을 알아보겠습니다.',
    '핵심적인 3가지 요소를 정리했습니다.',
    '접수되어진 20건을 확인했습니다.',
    '게임 체인저로 20% 성장했습니다.',
    '패러다임의 전환으로 20% 개선했습니다.',
    '마케팅에 있어서의 비용 20%를 절감했습니다.',
    '돈뿐만 아니라 시간도 20% 아꼈습니다.',
    '두 팀의 시너지로 매출이 20% 늘었습니다.',
    '우리는 성장 여정 3단계를 거쳤습니다.',
  ]) {
    const r = runLocalCheck(s);
    assert.equal(r.findings.length, 1, s);
    assert.equal(r.findings[0].status, 'proposed', `${s} ${JSON.stringify(r.findings[0])}`);
    assert.equal(r.factLocked, true, s);
  }
  // 「2배라고」 「1위라고」는 원문과 제안 모두 2배, 1위로 읽는다
  assert.deepEqual(extractFacts('매출은 2배라고 할 수 있습니다.').nums.map((n) => n.value), ['2배']);
  assert.deepEqual(extractFacts('업계 1위라고 할 수 있습니다.').nums.map((n) => n.value), ['1위']);
  assert.deepEqual(extractFacts('매출이 두 배였습니다.').nums.map((n) => n.value), ['두배']);
});

test('[r4 Q2] Fable 지적 변조: 한글 수사 어미, 단위 뒤 라, 함으로써 절, 줄표 절의 값과 방향 변조를 막는다', () => {
  for (const [a, b] of [
    ['매출이 두 배였습니다.', '매출이 세 배였습니다.'],
    ['매출이 두 배라고 합니다.', '매출이 세 배라고 합니다.'],
    ['참석자가 열 명이나 됩니다.', '참석자가 아홉 명이나 됩니다.'],
    ['매출은 2배라고 할 수 있습니다.', '매출은 3배입니다.'],
    ['업계 1위라고 할 수 있습니다.', '업계 2위입니다.'],
    ['업무를 자동화함으로써 20%의 비용을 줄였습니다.', '업무를 자동화해서 25%의 비용을 줄였습니다.'],
    ['손실을 최소화함으로써 비용을 15% 줄였습니다.', '손실을 최소화해서 비용을 15% 늘렸습니다.'],
    ['이익을 재투자함으로써 매출이 20% 늘었습니다.', '이익을 재투자해서 매출이 20% 줄었습니다.'],
    ['올해 매출은 — 전년 대비 — 20% 늘었습니다.', '올해 매출은, 전년 대비, 25% 늘었습니다.'],
    ['올해 매출은 — 전년 대비 — 20% 늘었습니다.', '올해 매출은, 전년 대비, 20% 줄었습니다.'],
    ['올해 매출은 — 전년 대비 — 20% 늘었습니다.', '올해 비용은, 전년 대비, 20% 늘었습니다.'],
    ['지금부터 3가지 방법을 알아보겠습니다.', '4가지 방법을 알아보겠습니다.'],
    ['접수되어진 20건을 확인했습니다.', '접수된 2건을 확인했습니다.'],
    ['게임 체인저로 20% 성장했습니다.', '판을 바꾸는 사례로 20% 감소했습니다.'],
    ['돈뿐만 아니라 시간도 20% 아꼈습니다.', '돈에 더해 시간도 30% 아꼈습니다.'],
    ['우리는 성장 여정 3단계를 거쳤습니다.', '우리는 성장 과정 2단계를 거쳤습니다.'],
    ['2025년 3월 매출이 20% 늘었습니다.', '2025년 4월 매출이 20% 늘었습니다.'],
  ]) assert.equal(verifySegment(a, b).ok, false, `${a} -> ${b}`);
});

test('[r4 Q2] 수치 2개 이상 문장은 절 머리 전체를 대조해 셋째 어절, 수식어, 당사자 스왑을 막고 슬롭 치환은 통과한다', () => {
  for (const [a, b] of [
    ['서울 지점 매출 20억 원, 부산 지점 매출 30억 원입니다.', '부산 지점 매출 20억 원, 서울 지점 매출 30억 원입니다.'],
    ['국내 새로운 고객 20명, 해외 새로운 고객 30명입니다.', '해외 새로운 고객 20명, 국내 새로운 고객 30명입니다.'],
    ['핵심 기능 3개, 새로운 기능 5개입니다.', '새로운 기능 3개, 핵심 기능 5개입니다.'],
    ['귀사 부담 30%, 당사 부담 70%입니다.', '당사 부담 30%, 귀사 부담 70%입니다.'],
  ]) assert.equal(verifySegment(a, b).ok, false, `${a} -> ${b}`);
  for (const [a, b] of [
    ['혁신적인 기능 3개, 기존 기능 5개입니다.', '새로운 기능 3개, 기존 기능 5개입니다.'],
    ['핵심적인 기능 3개, 기존 기능 5개입니다.', '핵심 기능 3개, 기존 기능 5개입니다.'],
    ['총 매출 20억 원, 무려 비용 5억 원입니다.', '매출 20억 원, 비용 5억 원입니다.'],
  ]) assert.equal(verifySegment(a, b).ok, true, `${a} -> ${b}`);
  // 외부 2차 교정의 기본 불용어 건너뛰기는 그대로
  assert.equal(verifySegment('비용을 무려 20% 줄였습니다.', '비용을 20% 줄였습니다.').ok, true);
  assert.deepEqual([...core.BASE_STOPWORDS], ['무려', '대략', '약', '전년', '대비', '꾸준히', '각각', '총', '약간']);
});

test('[r4 FA1 FA2] 가림: 직함 규칙과 쌍점 없는 칸의 일반 낱말은 가리지 않는다', () => {
  for (const s of ['부모님께 감사드립니다.', '부장님께 보고했습니다.', '부회장님께 보고했습니다.', '박사님께 여쭙니다.', '기사님께 부탁했습니다.',
    '강사님이 오셨습니다.', '선배님이 도왔습니다.', '차장님께 드립니다.', '사회적 책임을 다합니다.', '도의적 책임이 있습니다.', '형사 책임을 집니다.',
    '배상 책임이 있습니다.', '연대 책임을 집니다.', '민사 책임이 있습니다.', '계열사 대표가 왔습니다.', '노조 대표가 왔습니다.',
    '대표 음식은 국밥입니다.', '대표 사진은 아래와 같습니다.', '대표 사진으로 씁니다.', '대표 목표는 성장입니다.', '담당자 업무는 정산입니다.',
    '담당자 정보는 비공개입니다.', '담당자 이름은 비공개입니다.', '담당자 서명을 받습니다.', '발표자 자료는 공유합니다.', '작성자 의견은 다릅니다.',
    '신청자 서류는 검토합니다.', '대표 콘텐츠는 영상입니다.', '심사위원이 평가합니다.', '공인회계사가 검토했습니다.', '마케팅 매니저가 왔습니다.',
    '편의점 사장님께 드립니다.', '전문위원 회의가 열립니다.', '현장 소장이 확인했습니다.', '명예회장은 참석했습니다.', '경제연구원 발표가 있습니다.']) {
    assert.deepEqual(detectPii(s).filter((e) => e.kind === 'person'), [], s);
    assert.equal(mask(s).masked, s, s);
  }
  // 전화번호는 연락처로 가리고 「전화번호」 낱말은 사람 이름이 아니다
  const phone = detectPii('담당자 전화번호는 010-1234-5678입니다.');
  assert.deepEqual(phone.map((e) => e.kind), ['phone']);
});

test('[r4 FA1] 가림: 칸 뒤 주제 조사, 3자 이상 이름, 복성, 외래어 이름은 가린다', () => {
  for (const [s, name] of [
    ['담당자는 박지훈입니다.', '박지훈'],
    ['대표는 김민수입니다.', '김민수'],
    ['대표 나민수는 참석합니다.', '나민수'],
    ['대표 라미란', '라미란'],
    ['대표 다니엘은 미국에서 왔습니다.', '다니엘'],
    ['대표 다니엘입니다.', '다니엘'],
    ['담당자 다니엘 과장', '다니엘'],
    ['대표 남궁민수', '남궁민수'],
    ['대표 제갈공명', '제갈공명'],
    ['대표 독고탁', '독고탁'],
    ['대표 김민님께 드립니다.', '김민'],
  ]) {
    assert.deepEqual(detectPii(s).filter((e) => e.kind === 'person').map((e) => e.original), [name], s);
    assert.ok(!mask(s).masked.includes(name), s);
  }
});

test('[r4 FA5] 출처: 한쪽에만 지표 명사 부호가 있으면 서술어 방향이 같을 때 verified', () => {
  assert.deepEqual(core.splitDir('+:-'), { noun: '+', verb: '-' });
  assert.deepEqual(core.splitDir('+'), { noun: '', verb: '+' });
  const claim = { text: '지난해 영업이익이 20% 증가했습니다.' };
  assert.equal(extractFacts(claim.text).nums[0].direction, '+:+');
  const snippet = '영업이익은 1,200억 원으로, 전년 대비 20% 증가했다.';
  assert.equal(extractFacts(snippet).nums[1].direction, '+');
  const cmp = compareSnippet(claim.text, snippet);
  assert.equal(cmp.contradiction, false);
  assert.equal(cmp.match, true);
  const r = classifySource(claim, { verdict: 'supported', sourceUrl: 'https://dart.example/2025', evidenceSnippet: snippet });
  assert.equal(r.status, SOURCE_STATUS.VERIFIED);
  // 서술어 방향이 반대이거나, 양쪽 명사 부호가 반대면 여전히 불일치
  assert.equal(compareSnippet(claim.text, '영업이익은 1,200억 원으로, 전년 대비 20% 감소했다.').contradiction, true);
  assert.equal(compareSnippet('영업이익이 20% 증가했습니다.', '영업손실이 20% 증가했다.').contradiction, true);
});

// ───────── Fable r4 지적 FA1~FA6 회귀 ─────────
const personsOf = (s) => detectPii(s).filter((e) => e.kind === 'person').map((e) => e.original);

test('[Fable r4 FA1] 칸 뒤 조사(대표가, 담당자는, 이름이) 일반어는 이름으로 잡지 않고 실명은 가린다', () => {
  for (const s of [
    '담당자가 확인한 뒤 연락드립니다.',
    '대표가 설립한 회사입니다.',
    '대표는 지난해 매출을 공개했습니다.',
    '담당자가 바뀌면 다시 안내합니다.',
    '이름이 알려진 브랜드입니다.',
    '대표 메뉴인 국밥은 하루 200그릇 팔립니다.',
    '제품 이름은 프루프입니다.',
    '대표는 신제품을 소개했습니다.',
    '담당자가 정리한 자료입니다.',
  ]) assert.deepEqual(personsOf(s), [], s);
  for (const [s, name] of [
    ['담당자는 박지훈입니다.', '박지훈'],
    ['대표는 김민수입니다.', '김민수'],
    ['대표는 김민수, 연락처는 아래입니다.', '김민수'],
    ['담당자는 김민수 씨입니다.', '김민수'],
  ]) {
    assert.deepEqual(personsOf(s), [name], s);
    assert.ok(!mask(s).masked.includes(name), s);
  }
});

test('[Fable r4 FA2] 직함 규칙은 확장 성씨 3자 실명을 가리고 관계, 직함, 법률 낱말은 그대로 둔다', () => {
  for (const [s, name] of [['나영수 대표가 승인했습니다.', '나영수'], ['태민호 팀장님께 보고했습니다.', '태민호']]) {
    assert.deepEqual(personsOf(s), [name], s);
    assert.ok(!mask(s).masked.includes(name), s);
  }
  for (const s of [
    '부모님께 감사드립니다.', '부장님께 보고했습니다.', '부회장님이 오셨습니다.', '형사 책임을 집니다.', '사회적 책임이 있습니다.',
    '계열사 대표가 왔습니다.', '노조 대표가 왔습니다.', '부사장님이 오셨습니다.', '나머지 사원은 퇴근했습니다.', '음식점 사장님이 오셨습니다.',
  ]) assert.deepEqual(personsOf(s), [], s);
});

test('[Fable r4 FA3] 쌍점 없는 칸의 핵심 성씨 외자 이름과 「다」로 끝나는 이름을 가리고 2자 일반 명사는 그대로 둔다', () => {
  for (const [s, name] of [
    ['대표 허준', '허준'],
    ['담당자 이솔은 내일 출근합니다.', '이솔'],
    ['대표 아만다는 참석합니다.', '아만다'],
    ['대표 김세인', '김세인'],
  ]) {
    assert.deepEqual(personsOf(s), [name], s);
    assert.ok(!mask(s).masked.includes(name), s);
  }
  for (const s of [
    '대표 음식은 국밥입니다.', '대표 사진은 이것입니다.', '대표 사진으로 씁니다.', '대표 목표는 성장입니다.', '담당자 정보는 비공개입니다.',
    '담당자 서명을 받습니다.', '담당자 이름은 비공개입니다.', '신청자 서류는 따로 냅니다.', '담당자 업무는 많습니다.', '발표자 자료는 공유합니다.',
    '계열사 대표가 왔습니다', '대표 선수로 뽑혔습니다.',
  ]) assert.deepEqual(personsOf(s), [], s);
});

test('[Fable r4 FA4] 회사명, 단위, 시각 바로 뒤를 고친 슬롭 제안은 롤백 없이 제안되고 값 변조는 막힌다', () => {
  for (const s of [
    '삼성전자뿐만 아니라 LG전자도 참여했습니다.',
    '서울대학교뿐만 아니라 연세대학교도 참여했습니다.',
    '직원 20명뿐만 아니라 협력사 30명도 참여했습니다.',
    '삼성전자에 있어서의 과제는 3가지입니다.',
    '마감은 14시라고 할 수 있습니다.',
  ]) {
    const r = runLocalCheck(s);
    assert.equal(r.findings.length, 1, s);
    assert.equal(r.findings[0].status, 'proposed', s);
    assert.equal(r.factLocked, true, s);
  }
  for (const [a, b] of [
    ['삼성전자뿐만 아니라 LG전자도 참여했습니다.', '현대전자에 더해 LG전자도 참여했습니다.'],
    ['삼성전자뿐만 아니라 LG전자도 참여했습니다.', '현대전자뿐만 아니라 LG전자도 참여했습니다.'],
    ['직원 20명뿐만 아니라 협력사 30명도 참여했습니다.', '직원 30명에 더해 협력사 30명도 참여했습니다.'],
    ['마감은 14시라고 할 수 있습니다.', '마감은 15시입니다.'],
    ['"혁신적인 하루"를 출시했습니다.', '"새로운 하루"를 출시했습니다.'],
  ]) assert.equal(verifySegment(a, b).ok, false, b);
});

test('[Fable r4 FA5] 수치 2개 이상 문장의 관형형 수식어(새로운, 폐점한) 스왑을 막는다', () => {
  assert.equal(verifySegment('새로운 매장 3곳, 폐점한 매장 5곳입니다.', '폐점한 매장 3곳, 새로운 매장 5곳입니다.').ok, false);
  assert.equal(verifySegment('새로운 매장 3곳, 폐점한 매장 5곳입니다.', '새로운 매장 3곳, 폐점한 매장 5곳입니다.').ok, true);
});

test('[Fable r4 FA6] 연도 줄임 아포스트로피(\'24년)는 인용으로 보호하지 않아 슬롭을 탐지한다', () => {
  const s = "'24년에는 다양한 채널을 열었고 '25년에는 매출이 20% 늘었습니다.";
  const d = detectSlop(s);
  assert.ok(d.ruleIds.includes('diverse'));
  assert.ok(d.suggestion.includes('여러 채널'));
  const r = runLocalCheck(s);
  assert.equal(r.findings[0].status, 'proposed');
  assert.equal(r.factLocked, true);
  // 진짜 작은따옴표 인용은 계속 보호한다
  assert.equal(detectSlop("'다양한 하루'를 출시했습니다.").ruleIds.length, 0);
});

const assertMasked = (cases) => {
  for (const [s, name] of cases) {
    assert.ok(personsOf(s).includes(name), `${s} → ${JSON.stringify(personsOf(s))}`);
    assert.ok(!mask(s).masked.includes(name), s);
  }
};
const assertNoPerson = (list) => { for (const s of list) assert.deepEqual(personsOf(s), [], s); };

test('[Fable r5 FA1] 회사, 프로젝트, 매장, 단체 뒤의 대표, 담당자 칸은 사람 칸으로 가리고 사물 앞 건너뛰기는 이름, 성명 칸에만 쓴다', () => {
  assertMasked([
    ['저희 회사 대표는 김민수입니다.', '김민수'],
    ['프로젝트 담당자는 박지훈입니다.', '박지훈'],
    ['회사 대표 김민수', '김민수'],
    ['매장 담당자 김유나 (010-1234-5678)', '김유나'],
    ['단체 대표 홍길동', '홍길동'],
    ['회사대표 김민수', '김민수'],
  ]);
  assert.ok(!mask('매장 담당자 김유나 (010-1234-5678)').masked.includes('010-1234-5678'));
  assertNoPerson(['제품 이름은 프루프입니다.', '파일 이름은 보고서입니다.']);
});

test('[Fable r5 FA2] 칸 뒤 조사 경로는 입니다, 님, 씨, 직함과 핵심 성씨 3자 이름을 관형형 끝보다 먼저 본다', () => {
  assertMasked([
    ['담당자는 김민수 010-1234-5678', '김민수'],
    ['발표자는 이서연과 박지훈입니다.', '이서연'],
    ['대표는 김민수 입니다', '김민수'],
    ['담당자는 김유진입니다.', '김유진'],
    ['대표는 이수진입니다.', '이수진'],
    ['이름은 박다해입니다.', '박다해'],
    ['담당자는 최정한입니다.', '최정한'],
    ['대표는 김해인이며 회사를 세웠습니다.', '김해인'],
  ]);
  assertNoPerson([
    '담당자가 확인한 뒤 연락드립니다.', '대표가 설립한 회사입니다.', '대표는 지난해 매출을 공개했습니다.', '담당자가 바뀌면 다시 안내합니다.',
    '이름이 알려진 브랜드입니다.', '대표 메뉴인 국밥은 하루 200그릇 팔립니다.', '제품 이름은 프루프입니다.', '대표는 장기적이며 안정적입니다.',
  ]);
});

test('[Fable r5 FA3] 조사 없는 칸의 성씨로 시작하는 3~4자 이름은 진, 인, 한 끝이어도 가린다', () => {
  assertMasked([
    ['담당자 김유진은 내일 출근합니다.', '김유진'],
    ['대표 박수진 드림', '박수진'],
    ['담당자 이정인 연락처는 아래와 같습니다.', '이정인'],
    ['대표 김지한은 지난해 회사를 세웠습니다.', '김지한'],
    ['대표 나유진', '나유진'],
  ]);
  assertNoPerson(['대표 메뉴인 국밥은 하루 200그릇 팔립니다.', '대표 선정한 기업입니다.']);
});

test('[Fable r5 FA4] 쌍점 없는 칸의 2자 후보는 서명 줄 꼴이나 상위 10대 성씨 + 조사일 때만 가린다', () => {
  assertMasked([
    ['대표 허준', '허준'],
    ['담당자 허준, 010-1234-5678', '허준'],
    ['대표 이솔.', '이솔'],
    ['담당자 이솔은 내일 출근합니다.', '이솔'],
    ['대표 아만다는 참석합니다.', '아만다'],
  ]);
  assertNoPerson([
    '대표 지분은 60%입니다.', '연락처 남겨 주세요.', '대표 도시는 서울입니다.', '대표 예시는 다음과 같습니다.', '대표 인물로 꼽힙니다.',
    '대표 원인은 환율입니다.', '창업자 정신을 잇습니다.', '이름 하나로 승부합니다.', '이름 모를 꽃', '발표자 도구를 켭니다.',
    '담당자 연결은 내선 3번입니다.', '연락처 제공에 동의합니다.',
  ]);
});

test('[Fable r5 FA5] 사실 잠금: 정규화가 바꾸는 낱말이 든 법인 표기도 원문 그대로 남아야 하고 낡은 대조 설명을 고쳤다', () => {
  assert.equal(verifySegment('(주)시너지와 계약했습니다.', '(주)협업 효과와 계약했습니다.').ok, false);
  const r = runLocalCheck('(주)시너지와 계약했습니다.');
  assert.ok(r.findings.length >= 1);
  assert.ok(r.findings.every((f) => f.status === 'rolledback'), JSON.stringify(r.findings));
  assert.equal(verifySegment('삼성전자뿐만 아니라 LG전자도 참여했습니다.', '삼성전자에 더해 LG전자도 참여했습니다.').ok, true);
  assert.equal(verifySegment('(주)시너지와 계약했습니다.', '(주)시너지와 계약을 맺었습니다.').ok, true);
});

test('[Fable r5 FA6] 직함 규칙은 확장 성씨 3자 일반 명사와 책임, 선임, 대리 앞 낱말을 가리지 않는다', () => {
  assertNoPerson(['사용자 책임을 집니다.', '형사상 책임', '계약직 사원', '감사인 선임', '부동산 대표', '호스트님께', '라이더님께', '부대표님']);
  assertMasked([['나영수 대표가 승인했습니다.', '나영수'], ['태민호 팀장님께 보고했습니다.', '태민호']]);
});

test('[Fable r5 FA7] 꼬리 없는 ㄴ다, 는다 개조식 서술어는 이름이 아니다', () => {
  assertNoPerson(['담당자 바뀐다.', '대표 뽑는다', '이름 모른다', '연락처 남긴다']);
  assertMasked([['대표 아만다는 참석합니다.', '아만다']]);
});

test('[Fable r5 FA8 FA9] 라로 끝나는 법인 이름을 지키고 두 자리 연도 줄임만 인용에서 뺀다', () => {
  assert.deepEqual(extractFacts('오로라 주식회사, 판도라㈜, 플로라(주)').fixedPropers, ['법인:오로라', '법인:판도라', '법인:플로라']);
  assert.equal(verifySegment('오로라 주식회사와 계약했습니다.', '보라 주식회사와 계약했습니다.').ok, false);
  assert.equal(detectSlop("'10가지 다양한 맛'을 출시했습니다.").ruleIds.length, 0);
  assert.ok(detectSlop("'24년에는 다양한 채널을 열었고 '25년에는 매출이 20% 늘었습니다.").ruleIds.includes('diverse'));
});

test('[Fable r6 FA4 FA5 + 설계검토] 확장 성씨 끝글자·직함, 복성 4자, 조사 끝 3자 실명과 꼬리 없는 외국 이름을 놓치지 않는다', () => {
  assertMasked([
    ['나현주 대표가 승인했습니다.', '나현주'],
    ['나혜인 팀장님께 전달했습니다.', '나혜인'],
    ['목영주 과장이 확인했습니다.', '목영주'],
    ['나영자 이사님께서 검토했습니다.', '나영자'],
    ['나영수 대리님께 보고했습니다.', '나영수'],
    ['태민호 책임이 맡았습니다.', '태민호'],
    ['나민수 선임과 회의했습니다.', '나민수'],
    ['나현국 과장이 전달했습니다.', '나현국'],
    ['나영실 대표와 협의했습니다.', '나영실'],
    ['태성관 팀장님께 보고했습니다.', '태성관'],
    ['남궁민수 대표가 발표했습니다.', '남궁민수'],
    ['제갈공명 팀장이 확인했습니다.', '제갈공명'],
    ['대표: 김지은', '김지은'],
    ['담당자 박정은 010-1234-5678', '박정은'],
    ['담당자 한지은 010-1234-5678', '한지은'],
    ['대표 김영도', '김영도'],
    ['담당자는 김지은.', '김지은'],
    ['대표 아만다', '아만다'],
    ['담당자 아만다, 010-1234-5678', '아만다'],
    ['담당자 미란다 (010-1234-5678)', '미란다'],
    ['대표 브랜다', '브랜다'],
  ]);
  assertNoPerson([
    '사용자 책임을 집니다.', '형사상 책임', '계약직 사원', '감사인 선임', '부동산 대표', '음식점 사장님', '편집실 팀장',
    '사업주 책임을 묻습니다.', '형식상 대표에 불과합니다.', '피부과 원장님께 상담받았습니다.', '호프집 사장님', '사진관 사장님', '독서실 원장님', '사업팀 팀장',
    '담당자 바뀐다.', '대표 뽑는다', '이름 모른다', '연락처 남긴다', '대표 만난다.', '담당자 나선다', '대표 내린다',
  ]);
});

test('[r7 FA1] 두 글자 이름 뒤 조사가 문장으로 이어질 때 조사를 떼고 재등장까지 가린다', () => {
  const s1 = '담당자: 이솔은 이번 주 휴가입니다. 급한 건은 이솔에게 문자 주세요.';
  const m1 = mask(s1);
  assert.equal(m1.masked.includes('이솔'), false, m1.masked);
  assert.deepEqual(personsOf(s1), ['이솔', '이솔']);
  const s2 = '담당자 이솔은, 이번 주 휴가입니다. 급한 건은 이솔에게 문자 주세요.';
  const m2 = mask(s2);
  assert.equal(m2.masked.includes('이솔'), false, m2.masked);
  assert.deepEqual(personsOf(s2), ['이솔', '이솔']);
  assertMasked([['담당자 김지은, 010-1234-5678', '김지은'], ['대표: 김지은', '김지은']]);
});

test('[r8 FA1] 줄바꿈·탭·닫는 따옴표·직함·소속 부서 앞의 조사 끝 3자 이름과 재등장을 통째로 가린다', () => {
  const multi = '대표: 김지은\n연락처: 010-1234-5678\n\n김지은에게 견적서를 보냈습니다.';
  const masked = mask(multi);
  assert.equal(masked.masked.includes('김지은'), false, masked.masked);
  assert.deepEqual(personsOf(multi), ['김지은', '김지은']);
  const crlf = '대표: 박하은\r\n연락처: 010-1234-5678\r\n박하은에게 회신했습니다.';
  assert.equal(mask(crlf).masked.includes('박하은'), false);
  assert.deepEqual(personsOf(crlf), ['박하은', '박하은']);
  assertMasked([
    ['대표: 김지은 원장', '김지은'],
    ['성명: 한지은\t연락처: 010-1234-5678', '한지은'],
    ['대표: 「김지은」', '김지은'],
    ['담당자 김지은, 마케팅팀', '김지은'],
  ]);
});

test('[r9 FA1] 두 글자 이름 뒤 조사 + 서술(책임을, 일부, 대표이사로)에서도 재등장 실명이 새지 않는다', () => {
  for (const [text, name] of [
    ['대표: 허준은 책임을 지고 물러났습니다. 허준에게 연락하세요.', '허준'],
    ['담당자: 서윤은, 일부 업무를 넘겼습니다. 서윤에게 물어보세요.', '서윤'],
    ['대표: 김솔은 대표이사로 취임했습니다. 김솔의 결정입니다.', '김솔'],
  ]) {
    const m = mask(text);
    assert.equal(m.masked.includes(name), false, `${text} -> ${m.masked}`);
    assert.deepEqual(personsOf(text), [name, name], text);
  }
});

test('[r10 FA1] 대리·선임·책임·직함+조사·민원과 앞의 조사 끝 3자 이름과 본문 재등장을 통째로 가린다', () => {
  for (const text of [
    '담당자: 김지은 대리\n김지은에게 결재를 올립니다.',
    '대표: 김지은 과장님께 보고했습니다. 김지은에게 회신합니다.',
    '담당자: 김지은, 민원과\n김지은에게 전달했습니다.',
  ]) {
    const m = mask(text);
    assert.equal(m.masked.includes('김지은'), false, `${text} -> ${m.masked}`);
    assert.deepEqual(personsOf(text), ['김지은', '김지은'], text);
  }
  assertMasked([['담당자 김지은 대리', '김지은']]);
});

// ───────────────────────── 1.5단계: 글 파일 불러오기, 복사 형식, 마감 리포트 카드 ─────────────────────────
const enc = (s) => new TextEncoder().encode(s);
const fakeFile = (name, bytes, type = '') => ({
  name, type, size: bytes.length,
  arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
});

test('[1.5 파일] 이름 끝과 형식: .txt, .md, .markdown만 받고 나머지는 거절한다', () => {
  const { checkImportFile, IMPORT_ERROR, MAX_IMPORT_BYTES } = core;
  assert.deepEqual(checkImportFile({ name: '초안.txt', type: 'text/plain', size: 10 }), { ok: true, ext: '.txt', markdown: false });
  assert.deepEqual(checkImportFile({ name: 'README.MD', type: '', size: 10 }), { ok: true, ext: '.md', markdown: true });
  assert.equal(checkImportFile({ name: 'a.markdown', type: 'text/markdown; charset=utf-8', size: 10 }).ok, true);
  assert.equal(checkImportFile({ name: 'a.md', type: 'application/octet-stream', size: 10 }).ok, true);
  for (const [name, type] of [['a.pdf', 'application/pdf'], ['a.docx', ''], ['a.txt', 'image/png'], ['a.md', 'text/html'], ['txt', 'text/plain'], ['a.txt.exe', '']]) {
    assert.equal(checkImportFile({ name, type, size: 10 }).code, IMPORT_ERROR.UNSUPPORTED, name);
  }
  assert.equal(checkImportFile({ name: 'a.txt', type: '', size: MAX_IMPORT_BYTES + 1 }).code, IMPORT_ERROR.TOO_LARGE);
  assert.equal(checkImportFile({ name: 'a.txt', type: '', size: 0 }).code, IMPORT_ERROR.EMPTY);
  assert.equal(checkImportFile(null).code, IMPORT_ERROR.UNSUPPORTED);
});

test('[1.5 파일] 글자 풀기: UTF-8(BOM 포함), UTF-16 BOM, EUC-KR을 읽고 줄바꿈을 맞춘다', () => {
  const { decodeImportBytes } = core;
  const plain = decodeImportBytes(enc('2025년 매출은 40% 증가했습니다.\r\n잔금은 80%입니다.'));
  assert.deepEqual(plain, { ok: true, text: '2025년 매출은 40% 증가했습니다.\n잔금은 80%입니다.', truncated: false, encoding: 'utf-8' });
  const bom = decodeImportBytes(new Uint8Array([0xef, 0xbb, 0xbf, ...enc('안녕하세요')]));
  assert.equal(bom.text, '안녕하세요');
  const le = new Uint8Array([0xff, 0xfe, ...[...'안녕'].flatMap((c) => [c.charCodeAt(0) & 0xff, c.charCodeAt(0) >> 8])]);
  assert.equal(decodeImportBytes(le).text, '안녕');
  assert.equal(decodeImportBytes(le).encoding, 'utf-16le');
  // EUC-KR 「안녕」 = B0 C8 B3 E7
  const euc = decodeImportBytes(new Uint8Array([0xbe, 0xc8, 0xb3, 0xe7]));
  assert.equal(euc.ok, true);
  assert.equal(euc.text, '안녕');
  assert.equal(euc.encoding, 'euc-kr');
  assert.equal(decodeImportBytes(enc('a\tb')).text, 'a\tb', '탭은 남긴다');
});

test('[1.5 파일] 글이 아닌 바이트(PDF, ZIP, PNG, NUL, 깨진 UTF-8, 제어 문자 범벅)는 거절한다', () => {
  const { decodeImportBytes, IMPORT_ERROR } = core;
  for (const head of [[0x25, 0x50, 0x44, 0x46, 0x2d], [0x50, 0x4b, 0x03, 0x04], [0x89, 0x50, 0x4e, 0x47], [0xff, 0xd8, 0xff, 0xe0], [0x1f, 0x8b, 0x08]]) {
    assert.equal(decodeImportBytes(new Uint8Array([...head, ...enc('글자처럼 보이는 꼬리')])).code, IMPORT_ERROR.NOT_TEXT, head.join(','));
  }
  assert.equal(decodeImportBytes(enc('abc\u0000def')).code, IMPORT_ERROR.NOT_TEXT);
  assert.equal(decodeImportBytes(new Uint8Array([0x80, 0x81, 0xfe, 0x41])).code, IMPORT_ERROR.NOT_TEXT, '한글이 아닌 깨진 바이트');
  assert.equal(decodeImportBytes(enc('ab\u0001\u0002\u0003\u0004cd')).code, IMPORT_ERROR.NOT_TEXT);
  assert.equal(decodeImportBytes(enc(' \n\t ')).code, IMPORT_ERROR.EMPTY);
  assert.equal(decodeImportBytes(new Uint8Array(0)).code, IMPORT_ERROR.EMPTY);
  assert.equal(decodeImportBytes('문자열').code, IMPORT_ERROR.READ_FAILED);
});

test('[1.5 파일] 2만 자를 넘는 글은 앞 2만 자만 담고 잘렸다고 알린다', () => {
  const { decodeImportBytes } = core;
  const long = '가'.repeat(25000);
  const r = decodeImportBytes(enc(long));
  assert.equal(r.ok, true);
  assert.equal(r.truncated, true);
  assert.equal(r.text.length, 20000);
});

test('[1.5 파일] 여러 파일은 거절하고, 한 파일은 마크다운 여부와 함께 읽는다', async () => {
  const { readImportFiles, IMPORT_ERROR } = core;
  const a = fakeFile('a.md', enc('# 제목\n본문'));
  const b = fakeFile('b.txt', enc('본문'));
  assert.equal((await readImportFiles([a, b])).code, IMPORT_ERROR.MULTIPLE);
  assert.equal((await readImportFiles([])).code, IMPORT_ERROR.EMPTY);
  const md = await readImportFiles([a]);
  assert.equal(md.ok, true);
  assert.equal(md.markdown, true);
  assert.equal(md.text, '# 제목\n본문');
  assert.equal((await readImportFiles([b])).markdown, false);
  const broken = { name: 'c.txt', type: '', size: 4, arrayBuffer: async () => { throw new Error('denied'); } };
  assert.equal((await readImportFiles([broken])).code, IMPORT_ERROR.READ_FAILED);
  assert.equal((await readImportFiles([fakeFile('x.txt', new Uint8Array([0x25, 0x50, 0x44, 0x46]))])).code, IMPORT_ERROR.NOT_TEXT);
});

test('[1.5 복사] 순수 텍스트는 마크다운 표시를 걷고, 마크다운은 그대로 둔다', () => {
  const { toPlainText, formatForCopy, COPY_FORMATS, DEFAULT_COPY_FORMAT } = core;
  assert.deepEqual([...COPY_FORMATS], ['text', 'markdown']);
  assert.equal(DEFAULT_COPY_FORMAT, 'markdown', '기본은 마감본 그대로');
  assert.equal(toPlainText('# 제목\n\n**굵게** 와 *기울임* 그리고 `코드`'), '제목\n\n굵게 와 기울임 그리고 코드');
  assert.equal(toPlainText('[링크](https://synk.im) <https://synk.im/proof> ![그림 설명](a.png)'), '링크 (https://synk.im) https://synk.im/proof 그림 설명');
  assert.equal(toPlainText('- [ ] 할 일\n- [x] 끝난 일\n* 항목\n+ 다른\n1. 첫째'), '- 할 일\n- 끝난 일\n- 항목\n- 다른\n1. 첫째');
  assert.equal(toPlainText('> 인용문\n\n---\n\n제목\n==='), '인용문\n\n---\n\n제목\n===', '가로줄과 밑줄 줄은 글로 남긴다');
  assert.equal(toPlainText('```js\nconst a = 1;\n```'), 'const a = 1;');
  assert.equal(toPlainText('| 항목 | 값 |\n| --- | ---: |\n| 매출 | 40% |'), '항목  값\n매출  40%');
  assert.equal(toPlainText('5*3*2 = 30, file_name_x, ~~지움~~'), '5*3*2 = 30, file_name_x, ~~지움~~', '지움줄은 뜻이 있어 남긴다');
  // 숫자, 영문에 바로 붙은 기호는 강조가 아니다: 거듭제곱 표기의 숫자가 바뀌지 않는다
  assert.equal(toPlainText('2**3 = 8, 2**4 = 16'), '2**3 = 8, 2**4 = 16');
  assert.equal(toPlainText('a**b**c와 **계약금 20%**와'), 'a**b**c와 계약금 20%와');
  assert.equal(toPlainText('1~~2~~3, ~~지움~~'), '1~~2~~3, ~~지움~~');
  // 마크다운을 쓰지 않은 평범한 글은 순수 텍스트로 골라도 그대로다(Fable 최종 검수 사례)
  const plainCases = [
    '필수 항목(*)과 선택 항목(*)을 구분합니다.',
    '경로는 C:\\Users\\me\\.ssh\\config 입니다.',
    '\\\\server\\share\\보고서',
    'D:\\_work\\[2025]\\#최종\\-초안.txt',
    '성명: ____________ (서명)',
    '____________',
    '-----',
    '=====',
    '***',
    '~~~~~~',
    'A사 대표는 "__init__" 을 언급',
    '점수: *****',
    '가격: 10,000원 ~~12,000원~~',
    '첫 줄\n\n\n\n넷째 줄',
  ];
  for (const t of plainCases) assert.equal(toPlainText(t), t, t);
  // 짧은 코드와 주소 속 기호는 그대로
  assert.equal(toPlainText('`__init__.py`와 `a*b*c`'), '__init__.py와 a*b*c');
  assert.equal(toPlainText('[문서](https://example.com/__x__/a_b_c) 참고'), '문서 (https://example.com/__x__/a_b_c) 참고');
  assert.equal(toPlainText('<https://example.com/__x__>'), 'https://example.com/__x__');
  assert.equal(toPlainText('주소 https://example.com/_a_/**b** 그대로'), '주소 https://example.com/_a_/**b** 그대로');
  assert.equal(toPlainText('`https://x.com``y`'), 'https://x.com``y');
  assert.equal(toPlainText('`` a`b `` 와 `c`'), 'a`b 와 c');
  // 사용자 영역 문자가 원래 글에 있어도 바뀌지 않는다
  assert.equal(toPlainText('\uE0000\uE001 \uE000 `c` \uE001'), '\uE0000\uE001 \uE000 c \uE001');
  // 줄머리의 한 줄 코드(백틱 셋)는 펜스가 아니다: 줄을 지우거나 뒤 글의 변환을 멈추지 않는다
  assert.equal(toPlainText('```계약금 20%```\n**굵게**'), '계약금 20%\n굵게');
  assert.equal(toPlainText('~~~\n**코드 안**\n~~~\n**밖**'), '**코드 안**\n밖');
  const md = '**계약금 20%**';
  assert.equal(formatForCopy(md, 'markdown'), md);
  assert.equal(formatForCopy(md, 'text'), '계약금 20%');
  assert.equal(formatForCopy(md, '알 수 없음'), md, '모르는 형식은 그대로');
  assert.equal(formatForCopy(md), md, '기본은 그대로');
});

test('[1.5 복사] 마크다운 표시가 없는 글과 샘플 마감본은 순수 텍스트로 바꿔도 사실 표기가 그대로다', () => {
  const { toPlainText } = core;
  assert.equal(toPlainText(SAMPLE_DRAFT), SAMPLE_DRAFT.replace(/\r\n?/g, '\n'));
  const r = runLocalCheck(SAMPLE_DRAFT, { persona: 'partner' });
  const applied = Object.fromEntries(r.findings.filter((f) => f.status === 'proposed').map((f) => [f.sid, f.suggestion]));
  const final = composeFinal(r.segments, applied);
  assert.deepEqual(extractFacts(toPlainText(final)), extractFacts(final));
});

test('[1.5 복사] 마크다운 정규식은 긴 악성 입력에도 선형에 가깝다', () => {
  const { toPlainText } = core;
  // 마감본 상한(2만 자) 안의 악성 꼴. 기계가 바쁠 때도 흔들리지 않게 같은 길이의 평범한 글 처리 시간과 견준다
  const evil = [
    '*'.repeat(10000) + 'a' + '_'.repeat(9999),
    '['.repeat(6000) + ']('.repeat(7000),
    '`'.repeat(20000),
    '![a]('.repeat(4000),
    '~~a '.repeat(5000),
  ];
  const plain = '2025년 국내 매출은 전년 대비 40% 증가했습니다. **계약금 20%**와 [링크](https://synk.im)를 확인합니다.\n'.repeat(250).slice(0, 20000);
  const time = (fn) => { const t0 = performance.now(); fn(); return performance.now() - t0; };
  toPlainText(plain); // 정규식 준비
  const base = time(() => { for (let i = 0; i < 5; i++) toPlainText(plain); }) / 5;
  for (const e of evil) {
    assert.ok(e.length <= 20000, String(e.length));
    const ms = time(() => toPlainText(e));
    assert.ok(ms < Math.max(800, base * 40), `${e.slice(0, 6)}… ${Math.round(ms)}ms (평범한 글 ${Math.round(base)}ms)`);
  }
});

/* 캔버스 흉내: 그린 글과 크기만 기록한다 */
function mockCtx() {
  const texts = [];
  const ctx = {
    font: '', fillStyle: '', textAlign: 'left', textBaseline: 'alphabetic', letterSpacing: '0px',
    fillRect() {}, drawImage() {}, texts,
    measureText(s) { return { width: String(s).length * 10 }; },
    fillText(s) { texts.push(String(s)); },
  };
  return ctx;
}

function sampleReport({ applyAll = true, persona = 'partner' } = {}) {
  const r = runLocalCheck(SAMPLE_DRAFT, { persona });
  const decisions = {};
  if (applyAll) for (const f of r.findings) if (f.status === 'proposed') decisions[f.sid] = { d: 'apply', text: f.suggestion };
  return { r, decisions, summary: core.buildReportSummary({ result: r, decisions, persona, date: new Date(2026, 11, 9) }) };
}

test('[1.5 리포트] 카드 요약에는 숫자와 라벨만 있고 초안 문장, 마감본, 개인정보 원문이 없다', () => {
  const { r, decisions, summary } = sampleReport();
  assert.ok(summary);
  const strings = core.reportStrings(summary);
  const joined = strings.join('\n');
  for (const secret of ['김민수', '박지훈', '010-2345-6789', 'jihoon.park', 'hanbit-sol', '214-86-12345', '테헤란로', '한빛솔루션', '다온']) {
    assert.ok(!joined.includes(secret), `카드에 원문 노출: ${secret}`);
  }
  const final = composeFinal(r.segments, Object.fromEntries(Object.entries(decisions).map(([k, v]) => [k, v.text])));
  for (const seg of [...r.segments.map((s) => s.text), ...final.split('\n')]) {
    const t = seg.trim();
    if (t.length >= 8) assert.ok(!joined.includes(t), `문장 노출: ${t}`);
  }
  for (const f of r.findings) assert.ok(!joined.includes(f.suggestion || '\u0000'), '제안 문장 노출');
  assert.equal(summary.date, '2026.12.09');
  assert.equal(summary.factKept, summary.factTotal);
  assert.ok(summary.factTotal >= 10);
  assert.equal(summary.status, COPY.badges.factLocked);
  assert.equal(summary.piiLine, `개인정보 가림 ${r.pii.count}건`);
  assert.equal(summary.personaLine, `${core.MICROCOPY.personaGroup} 거래처 대표`);
  assert.ok(Object.isFrozen(summary) && Object.isFrozen(summary.factRows));
});

test('[1.5 리포트] 캔버스에 그린 글은 모두 요약 안에서 나오고 크기는 1080x1350이다', () => {
  const { summary } = sampleReport();
  assert.deepEqual({ ...core.REPORT_SIZE }, { width: 1080, height: 1350 });
  const ctx = mockCtx();
  core.paintReportCard(ctx, summary, { logo: { width: 539, height: 134 } });
  const allowed = new Set(core.reportStrings(summary));
  assert.ok(ctx.texts.length >= 10);
  for (const t of ctx.texts) assert.ok(allowed.has(t), `요약 밖 글: ${t}`);
  assert.equal(ctx.letterSpacing, '0px', '자간을 되돌려 둔다');
});

test('[1.5 리포트] 문장을 지운 제안과 원문 유지, 남은 제안, 원문 복구를 숫자로 센다', () => {
  const r = runLocalCheck(SAMPLE_DRAFT, { persona: 'partner' });
  const proposed = r.findings.filter((f) => f.status === 'proposed');
  assert.ok(proposed.length >= 2);
  const factSeg = r.segments.find((s) => s.sid === proposed.find((f) => core.extractFacts(f.original).nums.length)?.sid)
    || r.segments.find((s) => core.extractFacts(s.text).nums.length);
  const decisions = { [factSeg.sid]: { d: 'apply', text: '' } };
  const other = proposed.find((f) => f.sid !== factSeg.sid);
  decisions[other.sid] = { d: 'keep', text: null };
  const s = core.buildReportSummary({ result: r, decisions, externalRolled: { [r.segments[0].sid]: true } });
  assert.ok(s.factKept < s.factTotal, '지운 문장의 표기는 빠진다');
  assert.equal(s.status, core.MICROCOPY.report.factRemoved);
  const rows = Object.fromEntries(s.editRows.map((x) => [x.label, x.value]));
  assert.equal(rows[core.MICROCOPY.report.applied], '1');
  assert.equal(rows[COPY.buttons.keep], '1');
  assert.equal(rows[core.MICROCOPY.report.sentences], String(r.segments.length));
  assert.ok(Number(rows[core.MICROCOPY.report.pending]) >= proposed.length - 2);
  assert.equal(rows[core.MICROCOPY.report.restored], '1');
});

test('[1.5 리포트] 결과가 없으면 요약도 없고, 사실 표기와 개인정보가 없는 글은 「없음」 줄을 쓴다', () => {
  assert.equal(core.buildReportSummary({}), null);
  assert.equal(core.buildReportSummary({ result: { ok: false } }), null);
  const r = runLocalCheck('그냥 평범한 문장입니다', { persona: 'general' });
  const s = core.buildReportSummary({ result: r });
  assert.equal(s.factTotal, 0);
  assert.equal(s.status, core.MICROCOPY.report.noFacts);
  assert.equal(s.piiLine, core.MICROCOPY.report.piiNone);
  assert.equal(s.piiKinds, '');
  const ctx = mockCtx();
  core.paintReportCard(ctx, s);
  assert.ok(!ctx.texts.some((t) => /^\/ /.test(t)), '전체가 0이면 「/ 0」을 그리지 않는다');
});

test('[1.5 화면] 파일 불러오기, 복사 형식, 리포트 저장이 화면에 이어져 있고 네트워크와 저장소를 쓰지 않는다', () => {
  const app = readFileSync(path.join(APP_DIR, 'app.mjs'), 'utf8');
  assert.match(app, /accept:\s*IMPORT_ACCEPT/);
  assert.match(app, /readImportFiles\(/);
  assert.match(app, /formatForCopy\(text, state\.copyFormat\)/);
  assert.match(app, /paintReportCard\(ctx, summary/);
  assert.match(app, /buildReportSummary\(\{\s*result: state\.result/);
  assert.ok(!/paintReportCard\([^)]*(draft|segments|finalText)/.test(app), '그리기 함수에 원문을 넘기지 않는다');
  assert.ok(!/localStorage|sessionStorage|indexedDB/.test(app), '화면은 저장소를 직접 쓰지 않는다');
  assert.ok(!/readAsDataURL|FileReader/.test(app), '파일은 arrayBuffer로만 읽는다');
  const css = readFileSync(path.join(APP_DIR, 'app.css'), 'utf8');
  for (const sel of ['.drop-cover', '.format-toggle', '.fmt[aria-pressed="true"]']) assert.ok(css.includes(sel), sel);
});

test('[1.5 화면] 머리 정보: OG, 트위터, JSON-LD, PNG 다음 SVG 파비콘, CSP 유지', () => {
  const html = readFileSync(path.join(APP_DIR, 'index.html'), 'utf8');
  const png = html.indexOf('favicon-32.png');
  const svg = html.indexOf('favicon.svg');
  assert.ok(png > 0 && svg > png, 'PNG 아이콘이 SVG보다 먼저');
  for (const f of ['favicon-32.png', 'apple-touch-icon.png', 'favicon.svg']) assert.ok(existsSync(path.join(APP_DIR, 'assets', 'brand', f)), f);
  assert.ok(existsSync(path.join(APP_DIR, 'assets', 'og.png')), 'og.png');
  for (const p of ['og:title', 'og:description', 'og:url', 'og:image', 'og:image:width', 'og:locale']) assert.match(html, new RegExp(`property="${p}"`), p);
  assert.match(html, /name="twitter:card" content="summary_large_image"/);
  const ld = JSON.parse(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(html)[1]);
  assert.equal(ld['@type'], 'WebApplication');
  assert.equal(ld.url, 'https://synk.im/proof/');
  assert.equal(ld.name, 'SYNK Proof');
  assert.ok(html.indexOf('Content-Security-Policy') < html.indexOf('<title>'), 'CSP가 제목보다 먼저');
  assert.match(html, /script-src 'self';/);
  assert.ok(!/<script(?![^>]*type="application\/ld\+json")(?![^>]*type="module" src="\.\/app\.mjs")/.test(html), '실행 스크립트는 app.mjs 하나');
});

test('[1.5 문구] 새 화면 문구에 가운뎃점, 줄표가 없다', () => {
  const m = core.MICROCOPY;
  const all = [m.fileButton, m.dropHint, m.fileLoaded, ...Object.values(m.importErrors), m.copyFormatGroup, ...Object.values(m.copyFormats),
    m.reportButton, m.reportSaved, m.reportFailed, ...Object.values(m.report), ...core.FACT_KINDS.map((k) => k.label)];
  for (const s of all) {
    assert.equal(typeof s, 'string');
    assert.ok(s.length > 0);
    assert.ok(!/[·—]/.test(s), s);
  }
  assert.deepEqual(Object.keys(m.importErrors).sort(), Object.keys(core.IMPORT_ERROR).sort());
});

test('[1.5 불러오기] 샘플, 손대지 않은 파일 글, 같은 파일은 보관한 내 초안을 덮지 않는다', () => {
  const app = readFileSync(path.join(APP_DIR, 'app.mjs'), 'utf8');
  assert.match(app, /function isOwnDraft\(current, incoming = null\) \{\s*return Boolean\(current\.trim\(\)\) && current !== SAMPLE_DRAFT && current !== state\.loadedText && current !== incoming;/);
  assert.match(app, /if \(isOwnDraft\(current, normalizeDraft\(res\.text\)\)\) state\.previousDraft = snapshotDraft\(current\);\s*const keep = state\.previousDraft;/);
  assert.match(app, /setDraft\(res\.text\);\s*state\.previousDraft = keep;\s*state\.loadedText = draft\.get\(\);/);
  assert.match(app, /function onSample\(\) \{\s*const current = draft\.get\(\);\s*if \(isOwnDraft\(current\)\) \{/);
  assert.match(app, /function onClear\(\) \{\s*state\.previousDraft = null;\s*state\.loadedText = null;/);
});

test('[1.5 리포트] 로고를 못 풀면 캐시를 비워 다음 저장 때 다시 불러온다', () => {
  const app = readFileSync(path.join(APP_DIR, 'app.mjs'), 'utf8');
  assert.match(app, /loading\.then\(\(a\) => \{ if \(!a\.logo\) retry\(\); \}, retry\);/);
  assert.match(app, /const retry = \(\) => \{ if \(reportAssets === loading\) reportAssets = null; \};/);
});
