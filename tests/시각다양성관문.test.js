'use strict';
// ㉘ 시각 다양성 관문(2026-12-07) — 고칠 것은 절대 내지 않는다
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');
const 관문 = require('../tools/lib/시각다양성관문.js');

const codes = (list) => list.map((f) => `${f.level}:${f.code}`);
const 고칠것없음 = (list) => assert.ok(list.every((f) => f.level !== '고칠 것'), JSON.stringify(list));

function 마케팅() { return fs.mkdtempSync(path.join(os.tmpdir(), '시각다양성-')); }
function 편(root, name, { prep = {}, 기획 = null, 지문 = null, 표지 = null } = {}) {
  const dir = path.join(root, name);
  fs.mkdirSync(path.join(dir, '게시'), { recursive: true });
  fs.writeFileSync(path.join(dir, '게시', '준비.json'), JSON.stringify(prep, null, 1));
  if (기획) fs.writeFileSync(path.join(dir, '기획.md'), 기획);
  if (지문) fs.writeFileSync(path.join(dir, '게시', '미디어지문.json'), JSON.stringify(지문));
  if (표지) fs.writeFileSync(path.join(dir, '게시', 표지.이름), 표지.글);
  return { dir, name, prep };
}
const 칸표 = (크기들) => ['# 기획', '', '## 칸표', '', '| # | 초 | 크기 · 샷 | 새로 일어나는 일 | 말 |', '|---|---|---|---|---|',
  ...크기들.map((s, i) => `| ${i + 1} | ${i * 2}~${i * 2 + 2}초 | ${s} | 사건 ${i + 1} | 말 ${i + 1} |`), ''].join('\n');
const 구도표 = (구도들) => ['# 기획', '', '## 칸표', '', '| # | 초 | 구도 | 일 |', '|---|---|---|---|',
  ...구도들.map((s, i) => `| ${i + 1} | ${i * 2}~${i * 2 + 2}초 | ${s} | 사건 ${i + 1} |`), ''].join('\n');
const 지문of = (컷) => ({ 판: 1, 항목: { abc: { 경로: '게시/a/video.mp4', 지문: { 시각: { 컷 } } } } });
const svg = (색) => `<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10" fill="${색}"/></svg>`;
function png(r, g, b, w = 4, h = 4) {
  const crc = (buf) => { let c = ~0; for (const x of buf) { c ^= x; for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1; } return ~c >>> 0; };
  const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t, 'latin1'), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const rows = []; for (let y = 0; y < h; y++) { rows.push(Buffer.from([y % 2 ? 2 : 0])); for (let x = 0; x < w; x++) rows.push(y % 2 ? Buffer.from([0, 0, 0]) : Buffer.from([r, g, b])); }
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(Buffer.concat(rows))), chunk('IEND', Buffer.alloc(0))]);
}

test('㉘ ① 칸표에서 같은 크기가 4칸 잇달으면 확인할 것 visual-diversity-monotony, 3칸까지는 통과', () => {
  const root = 마케팅();
  try {
    const 나쁨 = 편(root, 'LAB_단조_20261208', { prep: { 브랜드: 'LAB' }, 기획: 칸표(['넓게', '가깝게', '가깝게', '가깝게', '가깝게', '넓게']) });
    const r = 관문.visualDiversityFindings(나쁨);
    assert.deepEqual(codes(r), ['확인할 것:visual-diversity-monotony']);
    assert.match(r[0].message, /4칸/); assert.match(r[0].message, /2 · 3 · 4 · 5번/);
    const 괜찮음 = 편(root, 'LAB_괜찮_20261209', { prep: { 브랜드: 'LAB' }, 기획: 칸표(['넓게', '가깝게', '가깝게', '가깝게', '넓게', '아주 가깝게']) });
    assert.deepEqual(관문.visualDiversityFindings(괜찮음), []);
    // 「구도」 열만 있는 칸표도 본다
    const 구도 = 편(root, 'LAB_구도_20261210', { prep: { 브랜드: 'LAB' }, 기획: 구도표(['정면 반신', '정면 반신', '정면 반신', '정면 반신', '측면']) });
    assert.deepEqual(codes(관문.visualDiversityFindings(구도)), ['확인할 것:visual-diversity-monotony']);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('㉘ ① 미디어지문 컷 간격이 기계적으로 같은 박자면 단조, 들쭉날쭉하거나 컷이 적으면 통과', () => {
  const root = 마케팅();
  try {
    const 같음 = 편(root, 'LAB_박자_20261208', { prep: { 브랜드: 'LAB' }, 지문: 지문of([0, 2, 4, 6, 8, 10]) });
    const r = 관문.visualDiversityFindings(같음);
    assert.deepEqual(codes(r), ['확인할 것:visual-diversity-monotony']);
    assert.match(r[0].where, /미디어지문\.json/);
    assert.deepEqual(관문.visualDiversityFindings(편(root, 'LAB_다름_20261209', { prep: { 브랜드: 'LAB' }, 지문: 지문of([0, 1.2, 4.5, 5.1, 8.8, 9.4]) })), []);
    assert.deepEqual(관문.visualDiversityFindings(편(root, 'LAB_적음_20261210', { prep: { 브랜드: 'LAB' }, 지문: 지문of([0, 2, 4, 6]) })), []);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('㉘ ② 오팔린실사 편이 직전 오팔린 편과 같은 멤버 · 같은 포맷이면 확인할 것, 다르면 통과', () => {
  const root = 마케팅();
  try {
    편(root, 'LAB_오팔린인사_mn_20261207', { prep: { 브랜드: 'LAB', 형식: '오팔린실사', 슬롯: '2026-12-08', 출연멤버: '윤슬', 오팔린포맷: '현지어인사' } });
    편(root, 'LAB_오팔린옛날_mn_20261201', { prep: { 브랜드: 'LAB', 형식: '오팔린실사', 슬롯: '2026-12-02', 출연멤버: '세린', 오팔린포맷: '귀테스트' } });
    const 같음 = 편(root, 'LAB_오팔린억양_mn_20261208', { prep: { 브랜드: 'LAB', 형식: '오팔린실사', 슬롯: '2026-12-09', 출연멤버: '윤슬', 오팔린포맷: '현지어인사' } });
    assert.deepEqual(codes(관문.visualDiversityFindings(같음, { 마케팅폴더: root })).sort(), ['확인할 것:opalin-format-repeat', '확인할 것:opalin-member-repeat']);
    const 다름 = 편(root, 'LAB_오팔린귀_mn_20261209', { prep: { 브랜드: 'LAB', 형식: '오팔린실사', 슬롯: '2026-12-10', 출연멤버: '세린', 오팔린포맷: '귀테스트' } });
    // 직전 편은 날짜로 바로 앞(12-09 억양 편) — 12-02 세린 · 귀테스트 편과 같아도 걸리지 않는다
    assert.deepEqual(관문.visualDiversityFindings(다름, { 마케팅폴더: root }), []);
    // 오팔린이 아닌 편은 보지 않는다
    const 이야기 = 편(root, 'LAB_이야기_20261209', { prep: { 브랜드: 'LAB', 출연멤버: '세린', 오팔린포맷: '귀테스트' } });
    assert.deepEqual(관문.visualDiversityFindings(이야기, { 마케팅폴더: root }), []);
    // 첫 오팔린 편(앞 편 없음)도 통과
    const r2 = 마케팅();
    try { assert.deepEqual(관문.visualDiversityFindings(편(r2, 'LAB_오팔린첫_mn_20261207', { prep: { 형식: '오팔린실사', 출연멤버: '윤슬' } }), { 마케팅폴더: r2 }), []); } finally { fs.rmSync(r2, { recursive: true, force: true }); }
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('㉘ ②-2 PULSE실사(12-15 2팀 8명+솔로 2인 개편) — 퇴역 6인(세린·미아·소이·재윤·유찬·보니)은 추천 목록에서 제외되고 리벳·녹틴·솔로 편이 이어져 연속을 잡는다', () => {
  for (const 퇴역 of ['세린', '미아', '소이', '재윤', '유찬', '보니']) {
    assert.equal(관문.현역실사멤버.includes(퇴역), false, `퇴역 모델 ${퇴역} 제외`);
  }
  assert.equal(관문.현역실사멤버.length, 10);
  const root = 마케팅();
  try {
    편(root, 'LAB_리벳인사_mn_20261209', { prep: { 브랜드: 'LAB', 형식: 'PULSE실사', 슬롯: '2026-12-11', 출연멤버: '카린', 실사포맷: '현지어인사' } });
    const 같음 = 편(root, 'LAB_리벳대박_mn_20261210', { prep: { 브랜드: 'LAB', 형식: 'PULSE실사', 슬롯: '2026-12-12', 출연멤버: '카린', 실사포맷: '현지어인사' } });
    const r = 관문.visualDiversityFindings(같음, { 마케팅폴더: root });
    assert.deepEqual(codes(r).sort(), ['확인할 것:opalin-format-repeat', '확인할 것:opalin-member-repeat']);
    const memMsg = r.find((f) => f.code === 'opalin-member-repeat').message;
    assert.ok(!/세린|미아|소이|재윤|유찬|보니/.test(memMsg), `퇴역자 추천 금지: ${memMsg}`);
    assert.ok(memMsg.includes('태혁') && memMsg.includes('윤슬'), `현역 추천 포함: ${memMsg}`);
    // GA5: 포맷: PULSE실사도 공통 편형식판정으로 실사 인식
    const fmtOnly = 편(root, 'LAB_인사이어가기_mn_20261211', { prep: { 브랜드: 'LAB', 포맷: 'PULSE실사', 슬롯: '2026-12-13', 출연멤버: '카린', 실사포맷: '현지어인사' } });
    assert.deepEqual(codes(관문.visualDiversityFindings(fmtOnly, { 마케팅폴더: root })).sort(), ['확인할 것:opalin-format-repeat', '확인할 것:opalin-member-repeat']);
    // GA3: 출연멤버 미기재 팀 편(LAB_녹틴인사 → LAB_녹틴진짜)도 팀 연속 감지
    편(root, 'LAB_녹틴인사_mn_20261208', { prep: { 브랜드: 'LAB', 형식: '오팔린실사', 슬롯: '2026-12-09' } });
    const noctin2 = 편(root, 'LAB_녹틴진짜_mn_20261208', { prep: { 브랜드: 'LAB', 형식: '오팔린실사', 슬롯: '2026-12-10' } });
    assert.ok(codes(관문.visualDiversityFindings(noctin2, { 마케팅폴더: root })).includes('확인할 것:opalin-member-repeat'), '출연멤버 미기재 팀 연속 감지');
    // r2 A1·GA2: 명시적 비실사(형식: '이야기')인 LAB_OPALIN_한글이야기 편은 실사로 뒤집지 않는다
    편(root, 'LAB_OPALIN_한글이야기_mn_20261208', { prep: { 브랜드: 'LAB', 형식: '이야기', 슬롯: '2026-12-14', 출연멤버: '윤슬' } });
    const afterStory = 편(root, 'LAB_리벳후속_mn_20261214', { prep: { 브랜드: 'LAB', 형식: 'PULSE실사', 슬롯: '2026-12-15', 출연멤버: '카린', 실사포맷: '현지어인사' } });
    assert.deepEqual(codes(관문.visualDiversityFindings(afterStory, { 마케팅폴더: root })).sort(), ['확인할 것:opalin-format-repeat', '확인할 것:opalin-member-repeat']);
    // r2 A2: 팀명 한글('리벳')과 폴더명 추론('RIVET')이 같은 팀으로 정규화된다
    const r3 = 마케팅();
    try {
      편(r3, 'LAB_리벳인사_mn_20261209', { prep: { 브랜드: 'LAB', 형식: 'PULSE실사', 슬롯: '2026-12-11' } });
      const teamKo = 편(r3, 'LAB_인사2_mn_20261212', { prep: { 브랜드: 'LAB', 형식: 'PULSE실사', 슬롯: '2026-12-12', 팀: '리벳' } });
      assert.ok(codes(관문.visualDiversityFindings(teamKo, { 마케팅폴더: r3 })).includes('확인할 것:opalin-member-repeat'));
    } finally { fs.rmSync(r3, { recursive: true, force: true }); }
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('㉘ ③ 표지 대표색이 같은 브랜드 직전 3편과 모두 가까우면 기록 visual-diversity-palette(SVG · PNG · 주입)', () => {
  const root = 마케팅();
  try {
    for (const [i, d] of ['20261201', '20261202', '20261203'].entries()) 편(root, `LAB_앞${i}_${d}`, { prep: { 브랜드: 'LAB' }, 표지: { 이름: 'cover.svg', 글: svg('#203040') } });
    편(root, 'synkbrief_다른브랜드_20261204', { prep: { 브랜드: 'synkbrief' }, 표지: { 이름: 'cover.svg', 글: svg('#ff0000') } });
    const 나 = 편(root, 'LAB_나_20261205', { prep: { 브랜드: 'LAB' }, 표지: { 이름: 'cover.png', 글: png(0x22, 0x32, 0x42) } });
    const r = 관문.visualDiversityFindings(나, { 마케팅폴더: root });
    assert.deepEqual(codes(r), ['기록:visual-diversity-palette']);
    assert.ok(!r[0].message.includes('synkbrief'));
    // 색이 확 다르면 통과
    const 다름 = 편(root, 'LAB_다름_20261206', { prep: { 브랜드: 'LAB' }, 표지: { 이름: 'cover.svg', 글: svg('#f5e6c8') } });
    assert.deepEqual(관문.visualDiversityFindings(다름, { 마케팅폴더: root }), []);
    // paletteImpl 주입 · 측정 실패(던짐)는 비차단으로 건너뛴다
    assert.deepEqual(관문.visualDiversityFindings(나, { 마케팅폴더: root, paletteImpl: () => { throw new Error('측정 실패'); } }), []);
    assert.deepEqual(codes(관문.visualDiversityFindings(나, { 마케팅폴더: root, paletteImpl: () => ({ r: 1, g: 2, b: 3 }) })), ['기록:visual-diversity-palette']);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('㉘ PNG 대표색 — 필터(None · Up)를 풀어 평균을 낸다 · 깨진 PNG는 null', () => {
  const c = 관문.PNG대표색(png(200, 100, 50));
  // 홀수 줄은 Up 필터 + 0 — 풀면 윗줄과 같은 색이다(필터를 안 풀면 평균이 절반으로 떨어진다)
  assert.deepEqual(c, { r: 200, g: 100, b: 50 });
  assert.equal(관문.PNG대표색(Buffer.from('not png')), null);
  assert.deepEqual(관문.SVG대표색('<svg fill="#fff"/>'), { r: 255, g: 255, b: 255 });
  assert.equal(관문.SVG대표색('<svg/>'), null);
});

test('㉘ 「시각다양성판단」 존중(code 또는 전체, 5자 이상) · 끄기 두 길 · 고칠 것은 어떤 경우에도 없음', () => {
  const root = 마케팅();
  const 옛 = process.env.SYNK_시각다양성;
  try {
    const 기획 = 칸표(['가깝게', '가깝게', '가깝게', '가깝게', '가깝게']);
    const 의도 = 편(root, 'LAB_연작_20261208', { prep: { 브랜드: 'LAB', 시각다양성판단: { 'visual-diversity-monotony': '일부러 같은 클로즈업 연작' } }, 기획 });
    assert.deepEqual(관문.visualDiversityFindings(의도), []);
    const 전체 = 편(root, 'LAB_전체_20261209', { prep: { 브랜드: 'LAB', 시각다양성판단: { 전체: '의도한 고정 구도 연작' } }, 기획 });
    assert.deepEqual(관문.visualDiversityFindings(전체), []);
    const 짧음 = 편(root, 'LAB_짧음_20261210', { prep: { 브랜드: 'LAB', 시각다양성판단: { 전체: '연작' } }, 기획 });
    const r = 관문.visualDiversityFindings(짧음);
    assert.deepEqual(codes(r), ['확인할 것:visual-diversity-monotony']);
    고칠것없음(r);
    assert.deepEqual(관문.visualDiversityFindings(짧음, { skipVisualDiversity: true }), []);
    process.env.SYNK_시각다양성 = '끔';
    assert.deepEqual(관문.visualDiversityFindings(짧음), []);
  } finally {
    if (옛 === undefined) delete process.env.SYNK_시각다양성; else process.env.SYNK_시각다양성 = 옛;
    fs.rmSync(root, { recursive: true, force: true });
  }
  // 망가진 입력도 던지지 않는다
  assert.deepEqual(관문.visualDiversityFindings(null), []);
  assert.deepEqual(관문.visualDiversityFindings({ dir: path.join(os.tmpdir(), '없는-편-xyz') }), []);
});

test('㉘ 실제 저장소 편 전체를 돌려도 고칠 것이 하나도 없고 던지지 않는다', () => {
  const root = path.resolve(__dirname, '..', 'docs', '마케팅');
  for (const name of fs.readdirSync(root)) {
    const dir = path.join(root, name);
    if (!fs.existsSync(path.join(dir, '게시', '준비.json'))) continue;
    let prep = {};
    try { prep = JSON.parse(fs.readFileSync(path.join(dir, '게시', '준비.json'), 'utf8')); } catch { /* 깨진 준비.json도 비차단 */ }
    // syntax-check CI 희소 체크아웃은 docs/마케팅 미디어(.png/.jpg/.svg)를 받지 않으므로 실제 저장소 전수에서는 표지 색 비교를 건너뛴다(표지 비교는 임시 폴더 시험에서 검증)
    고칠것없음(관문.visualDiversityFindings({ dir, name, prep }, { skipPalette: true }));
  }
});

// ── 12-07 1차 교차 검수 보완 ──
test('㉘ 템플릿 폴더(…틀 · …은행)는 직전 오팔린 편 · 표지 비교 편으로 고르지 않는다', () => {
  const root = 마케팅();
  try {
    편(root, 'LAB_오팔린틀', { prep: { 브랜드: 'LAB', 형식: '오팔린실사', 슬롯: '2026-12-08', 출연멤버: '윤슬', 오팔린포맷: '현지어인사' } });
    편(root, 'LAB_오팔린장면은행', { prep: { 브랜드: 'LAB', 형식: '오팔린실사', 슬롯: '2026-12-08', 출연멤버: '윤슬', 오팔린포맷: '현지어인사' } });
    const 나 = 편(root, 'LAB_오팔린억양_mn_20261209', { prep: { 브랜드: 'LAB', 형식: '오팔린실사', 슬롯: '2026-12-09', 출연멤버: '윤슬', 오팔린포맷: '현지어인사' } });
    assert.deepEqual(관문.visualDiversityFindings(나, { 마케팅폴더: root }), []);
    assert.deepEqual(관문.편목록(root, 'LAB_오팔린').map((x) => x.name), ['LAB_오팔린억양_mn_20261209']);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('㉘ GC20 — 박자 단조는 확정 영상(최종확인 해시)의 지문 1개만 본다(옛 초안 해시는 보지 않는다)', () => {
  const root = 마케팅();
  try {
    const 옛 = 'a'.repeat(64), 새 = 'b'.repeat(64);
    const 지문 = { 판: 1, 항목: {
      [옛]: { 경로: '게시/a/video.mp4', 지문: { 시각: { 컷: [0, 2, 4, 6, 8, 10] } } },
      [새]: { 경로: '게시/a/video.mp4', 지문: { 시각: { 컷: [0, 1.2, 4.5, 5.1, 8.8, 9.4] } } },
    } };
    const 확정 = (dir, h) => fs.writeFileSync(path.join(dir, '게시', '최종확인.json'), JSON.stringify({ 결과: '통과', 파일: [{ 경로: '게시/a/video.mp4', sha256: h }] }));
    const 지금새 = 편(root, 'LAB_새것_20261208', { prep: { 브랜드: 'LAB' }, 지문 });
    확정(지금새.dir, 새);
    assert.deepEqual(관문.visualDiversityFindings(지금새), []);
    const 지금옛 = 편(root, 'LAB_옛것_20261209', { prep: { 브랜드: 'LAB' }, 지문 });
    확정(지금옛.dir, 옛);
    assert.deepEqual(codes(관문.visualDiversityFindings(지금옛)), ['확인할 것:visual-diversity-monotony']);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('㉘ GC21 — SVG 안 data-URI PNG는 그 그림 색을 재고, PNG 아닌 임베드 그림이면 null(CSS 색 오탐 없음)', () => {
  const b64 = png(10, 200, 30).toString('base64');
  const 임베드 = `<svg xmlns="http://www.w3.org/2000/svg"><style>.t{fill:#ffffff}</style><image href="data:image/png;base64,${b64}" width="10" height="10"/></svg>`;
  assert.deepEqual(관문.SVG대표색(임베드), { r: 10, g: 200, b: 30 });
  const 제이펙 = '<svg><rect fill="#ffffff"/><image xlink:href="data:image/jpeg;base64,/9j/AAAA" width="10" height="10"/></svg>';
  assert.equal(관문.SVG대표색(제이펙), null);
});

test('㉘ GC22 — 직전 3편 중 1편이라도 못 재면 더 옛 편을 끌어오지 않고 기록하지 않는다', () => {
  const root = 마케팅();
  try {
    편(root, 'LAB_아주옛_20261130', { prep: { 브랜드: 'LAB' }, 표지: { 이름: 'cover.svg', 글: svg('#203040') } });
    편(root, 'LAB_앞0_20261201', { prep: { 브랜드: 'LAB' }, 표지: { 이름: 'cover.svg', 글: svg('#203040') } });
    편(root, 'LAB_앞1_20261202', { prep: { 브랜드: 'LAB' } }); // 표지 없음 — 못 잼
    편(root, 'LAB_앞2_20261203', { prep: { 브랜드: 'LAB' }, 표지: { 이름: 'cover.svg', 글: svg('#203040') } });
    const 나 = 편(root, 'LAB_나_20261205', { prep: { 브랜드: 'LAB' }, 표지: { 이름: 'cover.svg', 글: svg('#213141') } });
    assert.deepEqual(관문.visualDiversityFindings(나, { 마케팅폴더: root }), []);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('㉘ GC23 — 푼 크기가 64MiB를 넘는 압축 폭탄 PNG는 null(던지지 않는다)', () => {
  const crc = (buf) => { let c = ~0; for (const x of buf) { c ^= x; for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1; } return ~c >>> 0; };
  const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t, 'latin1'), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const w = 4000, h = 4000; // 16e6 화소 · RGB → 48MB + 필터 바이트 … 실제 압축 내용은 상한(64MiB)보다 크게
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  const 폭탄 = zlib.deflateSync(Buffer.alloc(70 * 1024 * 1024));
  const buf = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', 폭탄), chunk('IEND', Buffer.alloc(0))]);
  assert.equal(관문.PNG대표색(buf), null);
});

test('㉘ GC9 — 준비.json 「기획」이 편 폴더 밖(../ · 링크)을 가리키면 읽지 않고, 편 안 파일은 읽는다', () => {
  const root = 마케팅();
  try {
    const 단조 = 칸표(['가깝게', '가깝게', '가깝게', '가깝게', '넓게']);
    const 밖 = path.join(root, '밖.md');
    fs.writeFileSync(밖, 단조);
    const 탈출 = 편(root, 'LAB_탈출_20261208', { prep: { 브랜드: 'LAB', 기획: '../밖.md' } });
    assert.equal(관문.기획경로(탈출.dir, 탈출.prep), null);
    assert.deepEqual(관문.visualDiversityFindings(탈출), []);
    // 편 안 파일은 읽는다
    const 안 = 편(root, 'LAB_안_20261209', { prep: { 브랜드: 'LAB', 기획: '기획_별도.md' } });
    fs.writeFileSync(path.join(안.dir, '기획_별도.md'), 단조);
    assert.deepEqual(codes(관문.visualDiversityFindings(안)), ['확인할 것:visual-diversity-monotony']);
    // 편 안 심볼릭 링크가 밖을 가리키면 막는다
    const 링크 = 편(root, 'LAB_링크_20261210', { prep: { 브랜드: 'LAB', 기획: '링크.md' } });
    let 링크됨 = true;
    try { fs.symlinkSync(밖, path.join(링크.dir, '링크.md'), 'file'); } catch { 링크됨 = false; }
    if (링크됨) {
      assert.equal(관문.기획경로(링크.dir, 링크.prep), null);
      assert.deepEqual(관문.visualDiversityFindings(링크), []);
    }
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('㉘ GC12 — 표지찾기: 빈 「표지」 · 폴더 「표지」는 건너뛰고, 폴더 탐색은 .png · .svg를 .jpg보다 먼저 고른다', () => {
  const root = 마케팅();
  try {
    const p = 편(root, 'LAB_표지_20261208', { prep: { 브랜드: 'LAB' } });
    fs.writeFileSync(path.join(p.dir, '게시', 'cover.jpg'), 'x');
    fs.writeFileSync(path.join(p.dir, '게시', 'cover.svg'), svg('#112233'));
    fs.mkdirSync(path.join(p.dir, '게시', '폴더표지'));
    const prep = { 판: [{ 표지: '' }, { 표지: '게시/폴더표지' }] };
    assert.equal(path.basename(관문.표지찾기(p.dir, prep)), 'cover.svg');
    // 이름이 cover.png인 폴더는 표지가 아니다
    fs.rmSync(path.join(p.dir, '게시', 'cover.svg'));
    fs.mkdirSync(path.join(p.dir, '게시', 'cover.png'));
    assert.equal(path.basename(관문.표지찾기(p.dir, {})), 'cover.jpg');
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('㉘ GC13 — RGBA PNG 대표색은 투명 픽셀의 숨은 RGB를 빼고 불투명 픽셀만 본다(전부 투명이면 null)', () => {
  const crc = (buf) => { let c = ~0; for (const x of buf) { c ^= x; for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1; } return ~c >>> 0; };
  const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t, 'latin1'), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const rgba = (픽셀, w, h, 꼴 = 6) => {
    const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 꼴;
    const rows = []; for (let y = 0; y < h; y++) { rows.push(Buffer.from([0])); for (let x = 0; x < w; x++) rows.push(Buffer.from(픽셀(x, y))); }
    return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(Buffer.concat(rows))), chunk('IEND', Buffer.alloc(0))]);
  };
  // 왼쪽 절반 불투명 빨강, 오른쪽 절반 투명(숨은 RGB는 흰색)
  const c = 관문.PNG대표색(rgba((x) => (x < 2 ? [255, 0, 0, 255] : [255, 255, 255, 0]), 4, 4));
  assert.deepEqual({ r: Math.round(c.r), g: Math.round(c.g), b: Math.round(c.b) }, { r: 255, g: 0, b: 0 });
  // GrayA: 불투명 검정 + 투명 흰색 → 검정
  const g = 관문.PNG대표색(rgba((x) => (x < 2 ? [0, 255] : [255, 0]), 4, 4, 4));
  assert.deepEqual({ r: Math.round(g.r), g: Math.round(g.g), b: Math.round(g.b) }, { r: 0, g: 0, b: 0 });
  assert.equal(관문.PNG대표색(rgba(() => [10, 20, 30, 0], 4, 4)), null);
});
