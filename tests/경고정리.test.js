'use strict';
// 경고 정리(tools/lib/경고정리.js, 12-04 경량화 ②) — 올리기 전 검사의 「확인할 것」 화면 글만 세 칸으로 나누고 반복을 접는다.
// 결과 · 기록 · 끝 코드는 이 모듈이 건드리지 않는다(올리기전검사.js는 화면 찍기에만 쓴다).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const 정리 = require('../tools/lib/경고정리.js');
const 이력 = require('../tools/lib/검사이력.js');

const LOOK = '확인할 것';
const 줄 = (code, message, where = '판') => ({ level: LOOK, code, where, message });

// 임시 편 — 게시/준비.json이 있어야 검사이력이 편으로 본다
function 편() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), '경고정리-'));
  const dir = path.join(root, 'synkbrief_시험_20261204');
  fs.mkdirSync(path.join(dir, '게시'), { recursive: true });
  fs.writeFileSync(path.join(dir, '게시', '준비.json'), JSON.stringify({ 브랜드: 'synkbrief' }));
  return { dir, 지우기: () => fs.rmSync(root, { recursive: true, force: true }) };
}
// 올리기 전 검사 이력남기기와 같은 꼴로 한 줄 남긴다
function 남김(dir, 판, looks, fixes = []) {
  const 걸림 = [...fixes.map((f) => ({ 규칙: f.code, 등급: '걸림', 글: 정리.이력글(f) })), ...looks.map((f) => ({ 규칙: f.code, 등급: '확인', 글: 정리.이력글(f) }))];
  const r = 이력.남기기({ 편: dir, 눈: '올리기전검사', 단계: '올리기 전', 결과: fixes.length ? '걸림' : '확인', 끝코드: fixes.length ? 1 : 0, 판, 걸림 });
  assert.equal(r.남김, true, r.까닭);
}

const 긴경로 = path.join(os.homedir(), 'Documents', '어딘가', 'x.mp4');
const looks = [
  줄('stage-similar', '지난 편 B12와 무대가 닮았다 — 첫 장면을 눈으로 견준다'),
  줄('stage-similar', '지난 편 B11과 무대가 닮았다 — 첫 장면을 눈으로 견준다'),
  줄('tiktok-ending', `틱톡 판 끝 말이 유튜브 판과 같다 ${긴경로} ${'길게 '.repeat(60)}`),
  줄('homage-박자', '원본과 박자가 어긋난 칸 · 「다르게」: 끝 반전을 앞당김'),
  줄('music-layer-dip', '음악이 얇아지는 자리 · 「음악꺼짐판단」: 얼음 장면'),
  줄('final-cut-unmeasured', '같은판을 못 쟀다 — 눈으로 본다'),
  줄('number-mismatch', '설명란 숫자 3과 화면 숫자 4가 다르다'),
  줄('image-check', '그림 검사 기록 뒤 그림이 바뀌었다'),
  줄('aesthetic-reject', '맹검 기각 2장 — 고친 뒤 다시 맹검하지 않는다'),
  줄('aesthetic-fix', '맹검 고쳐서 냄 1장 · 「맹검조치」: 손 모양 다시 구움'),
];

test('경고분류: 꼭 볼 것(검사 누락 · 사실 · 그림 검사 · 조치 없는 맹검 기각)은 반복이어도 늘 펼친다', () => {
  const 모두 = new Set(looks.map((f) => { const x = 정리.이력항목글(f); return `${x.규칙}\0${x.글}`; }));
  const r = 정리.경고분류(looks, 모두);
  assert.deepEqual(r.꼭볼것.map((f) => f.code), ['final-cut-unmeasured', 'number-mismatch', 'image-check', 'aesthetic-reject']);
  for (const code of ['x-missing', 'x-unmeasured', 'x-failed', 'x-unreliable', 'x-unchecked', 'x-skipped']) assert.equal(정리.꼭볼인가(줄(code, '글')), true, code);
  assert.equal(정리.꼭볼인가(줄('aesthetic-reject', '기각 · 「맹검판단」: 일부러')), false, '조치 · 판단을 적은 기각은 꼭 볼 것이 아니다');
});

test('경고분류(P1-6 · P1-1): 새 렌더 첫 실행(앞 기록 없음)은 까닭이 적힌 줄까지 하나도 접지 않는다', () => {
  const r = 정리.경고분류(looks, null);
  assert.deepEqual(r.새로뜸.map((f) => f.code), ['stage-similar', 'stage-similar', 'tiktok-ending', 'homage-박자', 'music-layer-dip', 'aesthetic-fix']);
  assert.deepEqual(r.접힘, []);
  // 같은 렌더의 재실행(빈 Set이라도 앞 기록이 있음)이면 까닭 적힌 줄은 접는다
  const 재 = 정리.경고분류(looks, new Set());
  assert.deepEqual(재.접힘.map((f) => f.code), ['homage-박자', 'music-layer-dip', 'aesthetic-fix'], '「다르게」: · 「…판단」: · 「맹검조치」: 까닭이 적힌 줄');
});

test('까닭 적힘은 콜론 + 본문이 있어야 한다(P1-6 · P1-8 · P3-13) — 안내 글 속 낱말로 접거나 맹검 기각을 꼭 볼 것에서 빼지 않는다', () => {
  const 빈 = new Set();
  const 안내 = [
    줄('music-layer-drop', '음악이 꺼진다 — 둘 까닭은 준비.json 「음악꺼짐판단」'),
    줄('one-composition', '한 구성 5초 — 「한구성판단」에 까닭을 적는다'),
    줄('homage-박자', '원본과 어긋남 · 「다르게」 둘'),
    줄('x', '「음악꺼짐판단」:   '),
  ];
  assert.deepEqual(정리.경고분류(안내, 빈).새로뜸.length, 4, '콜론 없는 안내 · 콜론 뒤 빈 글은 까닭이 아니다');
  assert.equal(정리.꼭볼인가(줄('aesthetic-reject', '기각 2장 — 「맹검조치」를 적는다')), true, '미조치 안내 문구는 꼭 볼 것');
  assert.equal(정리.꼭볼인가(줄('aesthetic-fix', '「맹검판단」:')), true, '콜론 뒤 본문이 없으면 꼭 볼 것');
  assert.equal(정리.꼭볼인가(줄('aesthetic-fix', '「맹검조치」: 손 다시 구움')), false);
});

test('2차 교차 검수 — 콜론 뒤가 없음 · 미조치 · 미정이면 조치 · 까닭으로 치지 않는다', () => {
  for (const 값 of ['없음', '미조치', '미정', '없음.', '미조치 · 다음 편', '미정, 나중에', '  없음  ']) {
    assert.equal(정리.꼭볼인가(줄('aesthetic-reject', `기각 2장 · 「맹검조치」: ${값}`)), true, `맹검조치 ${값}`);
    assert.equal(정리.꼭볼인가(줄('aesthetic-fix', `「맹검판단」: ${값}`)), true, `맹검판단 ${값}`);
    const r = 정리.경고분류([줄('music-layer-drop', `음악이 꺼진다 · 「음악꺼짐판단」: ${값}`)], new Set());
    assert.equal(r.접힘.length, 0, `음악꺼짐판단 ${값}은 접지 않는다`);
  }
  // 낱말이 그 셋으로 시작해도 실제 글이면 적힌 것이다
  assert.equal(정리.꼭볼인가(줄('aesthetic-fix', '「맹검조치」: 없음표시 지우고 다시 구움')), false);
  assert.equal(정리.꼭볼인가(줄('aesthetic-fix', '「맹검조치」: 손 다시 구움 · 없음')), false);
  assert.equal(정리.경고분류([줄('music-layer-dip', '얇다 · 「음악꺼짐판단」: 얼음 장면이라 일부러')], new Set()).접힘.length, 1);
});

test('200자 잘림(P1-7 · P2-8): 이력 글이 잘렸거나 경계에 닿은 줄은 앞 실행과 같아 보여도 반복으로 접지 않는다', () => {
  const 앞부분 = '가'.repeat(198);
  const a = 줄('stage-similar', `${앞부분} 끝이 A`);
  const b = 줄('stage-similar', `${앞부분} 끝이 B`);
  assert.equal(정리.이력항목글(a).글, 정리.이력항목글(b).글, '잘려서 이력 글이 같다');
  const prev = new Set([a].map((f) => { const x = 정리.이력항목글(f); return `${x.규칙}\0${x.글}`; }));
  assert.equal(정리.잘린글인가(b), true);
  assert.deepEqual(정리.경고분류([b], prev).새로뜸, [b], '뒤가 바뀐 줄을 접지 않는다');
  const 경계 = 줄('stage-similar', 'x'.repeat(195 - '판 · '.length));
  assert.equal(정리.이력항목글(경계).글.length, 195);
  assert.equal(정리.잘린글인가(경계), true, '195자 이상이면 펼침');
  const 짧은 = 줄('stage-similar', '짧은 글');
  assert.equal(정리.잘린글인가(짧은), false);
  assert.deepEqual(정리.경고분류([짧은], new Set([`stage-similar\0판 · 짧은 글`])).접힘, [짧은]);
});

test('확인할것찍기(P3-16): 접기 정리가 던져도 예전 꼴로 찍는다', () => {
  const 검사 = require('../tools/올리기전검사.js');
  const record = { 확인할것: ['판 · 하나', '판 · 둘'] };
  const findings = [줄('a', '하나'), 줄('b', '둘'), { level: '고칠 것', code: 'c', where: '판', message: '셋' }];
  const 찍힘 = [];
  검사.확인할것찍기(record, findings, null, {}, { 찍기: (x) => 찍힘.push(x), 정리: { 경고출력줄: () => { throw new Error('터짐'); } } });
  assert.deepEqual(찍힘, ['확인할 것 2', '  ? 판 · 하나', '  ? 판 · 둘']);
  const 정상 = [];
  검사.확인할것찍기(record, findings, null, {}, { 찍기: (x) => 정상.push(x) });
  assert.deepEqual(정상, ['확인할 것 — 새로 뜸 2', '  ? 판 · 하나', '  ? 판 · 둘']);
});

test('이전경고읽기: 같은 영상 지문의 앞 실행에서 규칙 · 글까지 같으면 접고, 지문이 바뀌면(다시 렌더) 다시 펼친다', () => {
  const p = 편();
  try {
    assert.equal(정리.이전경고읽기(p.dir, 'aaaaaaaaaaaa'), null, '이력이 없으면 null');
    남김(p.dir, 'aaaaaaaaaaaa', looks, [{ level: '고칠 것', code: 'loudness', where: '판', message: '음량' }]);
    const prev = 정리.이전경고읽기(p.dir, 'aaaaaaaaaaaa');
    assert.ok(prev instanceof Set);
    assert.equal(prev.size, looks.length, '확인 등급만(걸림은 넣지 않는다)');
    const r = 정리.경고분류(looks, prev);
    assert.deepEqual(r.새로뜸.map((f) => f.code), ['tiktok-ending'], '200자에서 잘린 줄은 반복이어도 펼침');
    assert.deepEqual(r.접힘.map((f) => f.code), ['stage-similar', 'stage-similar', 'homage-박자', 'music-layer-dip', 'aesthetic-fix']);
    assert.equal(r.꼭볼것.length, 4, '꼭 볼 것은 반복이어도 펼침');
    // 글이 바뀐 줄은 새로 뜸 — 200자 자름 · 경로 걷기까지 검사이력과 같은 셈이라 긴 글도 정확히 견준다
    const 바뀜 = [...looks.slice(0, 1), 줄('stage-similar', '지난 편 B13과 무대가 닮았다 — 첫 장면을 눈으로 견준다')];
    assert.deepEqual(정리.경고분류(바뀜, prev).새로뜸.map((f) => f.message), ['지난 편 B13과 무대가 닮았다 — 첫 장면을 눈으로 견준다']);
    // 다른 지문(다시 렌더) — 앞 기록이 없어 다시 펼친다
    남김(p.dir, 'bbbbbbbbbbbb', looks.slice(0, 2));
    assert.equal(정리.이전경고읽기(p.dir, 'cccccccccccc'), null);
    assert.equal(정리.이전경고읽기(p.dir, 'bbbbbbbbbbbb').size, 2);
    // A→B→A(P1-6): 바로 앞 올리기 전 검사가 B면 옛 A 기록을 건너뛰어 찾지 않는다 — 접지 않는다
    assert.equal(정리.이전경고읽기(p.dir, 'aaaaaaaaaaaa'), null);
    // 바로 앞 줄이 같은 지문이면 그 줄을 쓴다
    남김(p.dir, 'aaaaaaaaaaaa', looks.slice(2, 3));
    assert.equal(정리.이전경고읽기(p.dir, 'aaaaaaaaaaaa').size, 1);
    // 다른 눈 · 깨진 줄은 건너뛴다
    fs.appendFileSync(path.join(p.dir, '게시', '검사이력.jsonl'), '{깨짐\n' + JSON.stringify({ 눈: '최종본검사', 판: 'dddddddddddd', 걸림: [] }) + '\n');
    assert.equal(정리.이전경고읽기(p.dir, 'dddddddddddd'), null);
    assert.equal(정리.이전경고읽기(p.dir, 'aaaaaaaaaaaa').size, 1);
    assert.equal(정리.이전경고읽기(p.dir, ''), null);
    assert.equal(정리.이전경고읽기(path.join(p.dir, '없음'), 'aaaaaaaaaaaa'), null);
  } finally { p.지우기(); }
});

test('경고출력줄: 세 칸 머리와 접힌 규칙별 개수, --경고모두 · SYNK_경고접기=끔이면 예전 꼴 그대로', () => {
  const 모두 = new Set(looks.map((f) => { const x = 정리.이력항목글(f); return `${x.규칙}\0${x.글}`; }));
  const out = 정리.경고출력줄(looks, 모두);
  assert.equal(out[0], '확인할 것 — 꼭 볼 것(검사 누락 · 사실 · 미조치) 4');
  assert.equal(out[1], '  ? 판 · 같은판을 못 쟀다 — 눈으로 본다');
  assert.ok(out.includes('확인할 것 — 새로 뜸 1'), '200자에서 잘린 tiktok-ending만 새로 뜸');
  assert.equal(out[out.length - 2], '확인할 것 — 반복 · 까닭 적힘 5건 (접힘 · 전체 보기: --경고모두)');
  assert.equal(out[out.length - 1], '  · stage-similar ×2 · homage-박자 ×1 · music-layer-dip ×1 · aesthetic-fix ×1');
  assert.ok(!정리.경고출력줄(looks.filter((f) => f.code !== 'tiktok-ending'), 모두).some((x) => /^확인할 것 — 새로 뜸/.test(x)), '새로 뜬 것이 없으면 그 머리도 없다');
  const 첫 = 정리.경고출력줄(looks, null);
  assert.ok(첫.includes('확인할 것 — 새로 뜸 6'));
  assert.ok(!첫.some((x) => /접힘/.test(x)), '첫 실행은 접힘 머리가 없다');
  const 예전 = [`확인할 것 ${looks.length}`, ...looks.map((f) => `  ? ${f.where} · ${f.message}`)];
  assert.deepEqual(정리.경고출력줄(looks, 모두, { showAll: true }), 예전);
  const 옛 = process.env.SYNK_경고접기;
  process.env.SYNK_경고접기 = '끔';
  try { assert.deepEqual(정리.경고출력줄(looks, 모두), 예전); } finally { if (옛 === undefined) delete process.env.SYNK_경고접기; else process.env.SYNK_경고접기 = 옛; }
  assert.deepEqual(정리.경고출력줄([], 모두), []);
  // 접어도 줄 수는 하나도 잃지 않는다 — 펼친 줄 + 접힌 개수 = 전체
  const r = 정리.경고분류(looks, 모두);
  assert.equal(r.꼭볼것.length + r.새로뜸.length + r.접힘.length, looks.length);
});

test('이력글: 올리기 전 검사 이력남기기와 같은 꼴(까닭 「…판단」: 을 글 앞으로)', () => {
  assert.equal(정리.이력글(줄('x', '음악이 꺼진다 · 「음악꺼짐판단」: 얼음', '배경음 층')), '「음악꺼짐판단」: 얼음 · 배경음 층 · 음악이 꺼진다');
  assert.equal(정리.이력글(줄('x', '그냥 글', '판')), '판 · 그냥 글');
  const 원본 = fs.readFileSync(path.join(__dirname, '..', 'tools', '올리기전검사.js'), 'utf8');
  assert.match(원본, /const 글 = 경고정리\.이력글\(f\);/, '이력남기기가 같은 함수를 쓴다(두 셈이 갈라지지 않게)');
  assert.match(원본, /정리\.경고출력줄\(findings\.filter\(\(f\) => f && f\.level === LOOK\), prevLooks, \{ showAll: opts\.showAllWarnings \}\)/);
  assert.match(원본, /try \{ 줄들 = 정리\.경고출력줄/, '화면 정리는 try 안에서 부른다');
});
