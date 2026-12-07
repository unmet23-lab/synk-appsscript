'use strict';
// 성과 · 지문 연결(12-07 Track D) — 편 지문 읽기와 과적합 방어 원칙(같은 묶음 · 개편 이후 · 최소 표본 · null 제외 · 채널별 지표)
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const 연결 = require('../tools/lib/성과지문연결.js');

const 지문 = (o = {}) => ({
  판: 1, 파일: { 길이초: o.길이 ?? 20, 오디오있음: true },
  시각: { 컷간격중앙초: o.컷 ?? 2, 첫0_1초차이: o.첫 ?? 0.4 },
  음향: { 무음비율: 0.05, 최장단조구간초: o.단조 ?? 2 },
  효과음: { 분당밀도: o.밀도 ?? 10, 첫3초소리사건있음: o.첫소리 ?? true, BGM의존의심: false },
});

test('편지문읽기: 최종확인에 봉인된 영상의 지문을 고르고 작은 요약만 낸다', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), '성과지문-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  assert.equal(연결.편지문읽기(dir), null);
  fs.mkdirSync(path.join(dir, '게시'));
  const A = 'a'.repeat(64), B = 'b'.repeat(64);
  fs.writeFileSync(path.join(dir, '게시', '미디어지문.json'), JSON.stringify({ 판: 1, 항목: {
    [A]: { 경로: '게시/옛.mp4', 시각: '2026-12-07T01:00:00Z', 지문: 지문({ 길이: 30 }) },
    [B]: { 경로: '게시/final.mp4', 시각: '2026-12-06T01:00:00Z', 지문: 지문({ 길이: 24 }) },
  } }));
  // 최종확인이 없으면 가장 최근에 잰 영상
  assert.equal(연결.편지문읽기(dir).sha256, A);
  fs.writeFileSync(path.join(dir, '게시', '최종확인.json'), JSON.stringify({ 결과: '통과', 파일: [{ 경로: 'x/게시/final.mp4', sha256: B }] }));
  const r = 연결.편지문읽기(dir);
  assert.equal(r.sha256, B);
  assert.deepEqual(r.지문, { 길이초: 24, 컷간격중앙초: 2, 첫0_1초차이: 0.4, 분당밀도: 10, 무음비율: 0.05, 최장단조구간초: 2, 첫3초소리사건있음: true, BGM의존의심: false });
  // 빠진 칸은 null(0으로 바꾸지 않는다)
  assert.equal(연결.지문요약({ 파일: {} }).분당밀도, null);
});

function 줄(i, { brand = 'synkbrief', format = 'instagram-reels', point = '72h', at = '2026-12-10', r3 = null, multiple = null, fp = 지문() } = {}) {
  return { kind: '판정', post: `p:${brand}:${i}`, point, brand, format, folder: `${brand}_${i}`, publishedAt: `${at}T00:00:00Z`,
    metrics: { ...(r3 === null ? {} : { earlyRetention3sPct: r3 }), views: 1000, saves: i, shares: i }, multiple, ...(fp ? { fingerprint: 연결.지문요약(fp) } : {}) };
}

test('표본이 모자라면 「가설보류(표본 부족)」이고 확정 신호를 내지 않는다', () => {
  const rows = Array.from({ length: 40 }, (_, i) => 줄(i, { r3: i, fp: 지문({ 밀도: i < 20 ? 4 : 14 }) }));
  const r = 연결.지문성과비교(rows);
  assert.equal(r.묶음.length, 1);
  const g = r.묶음[0];
  assert.equal(g.상위수, 10);
  assert.equal(g.하위수, 10);
  assert.equal(g.상태, '가설보류(표본 부족)');
  assert.equal(g.확정신호, false);
  assert.equal(g.차이.find((d) => d.칸 === '분당밀도').차이, 10);
  assert.ok(g.가설목록.length && g.가설목록.every((h) => h.상태 === '가설보류(표본 부족)'));
  assert.match(r.마크다운, /가설보류\(표본 부족\)/);
});

test('표본이 충분하면 비교가능 · 최소표본은 바꿀 수 있다', () => {
  const rows = Array.from({ length: 120 }, (_, i) => 줄(i, { r3: i, fp: 지문({ 단조: i < 60 ? 5 : 1 }) }));
  const r = 연결.지문성과비교(rows);
  assert.equal(r.묶음[0].상위수, 30);
  assert.equal(r.묶음[0].상태, '비교가능');
  assert.equal(r.묶음[0].확정신호, true);
  assert.equal(r.묶음[0].차이.find((d) => d.칸 === '최장단조구간초').차이, -4);
  assert.equal(연결.지문성과비교(rows.slice(0, 40), { 최소표본: 10 }).묶음[0].상태, '비교가능');
});

test('브랜드 · 형식 · 시점을 섞지 않고 개편 전 게시는 뺀다', () => {
  const rows = [
    ...Array.from({ length: 8 }, (_, i) => 줄(i, { r3: i })),
    ...Array.from({ length: 8 }, (_, i) => 줄(100 + i, { r3: i, format: 'youtube-shorts' })),
    ...Array.from({ length: 8 }, (_, i) => 줄(200 + i, { r3: i, point: '24h' })),
    ...Array.from({ length: 5 }, (_, i) => 줄(300 + i, { r3: i, at: '2026-12-03' })),
  ];
  const r = 연결.지문성과비교(rows);
  assert.deepEqual(r.묶음.map((g) => `${g.브랜드}|${g.형식}|${g.시점}|${g.판정수}`), ['synkbrief|instagram-reels|72h|8', 'synkbrief|youtube-shorts|72h|8']);
  assert.equal(r.개편전제외, 5);
  assert.equal(연결.지문성과비교(rows, { 개편이후만: null }).묶음[0].판정수, 13);
});

test('주 지표가 빠진 편 · 지문 없는 편은 0으로 치지 않고 순위에서 뺀다', () => {
  const rows = [
    ...Array.from({ length: 8 }, (_, i) => 줄(i, { r3: 50 + i })),
    ...Array.from({ length: 4 }, (_, i) => 줄(50 + i, { r3: null })),
    ...Array.from({ length: 4 }, (_, i) => 줄(60 + i, { r3: 10, fp: null })),
  ];
  const g = 연결.지문성과비교(rows).묶음[0];
  assert.equal(g.판정수, 16);
  assert.equal(g.지문있음, 12);
  assert.equal(g.순위표본, 8);
  assert.equal(g.상위수, 2);
});

test('채널 목적별 핵심 지표 — LAB은 평소 대비 배수, yuhobuilds는 3초 유지율 + 도구 방문', () => {
  assert.equal(연결.핵심지표표.LAB.주, '평소 대비 배수');
  assert.equal(연결.핵심지표표.yuhobuilds.보조, '(도구 방문+저장)÷조회');
  const rows = Array.from({ length: 8 }, (_, i) => 줄(i, { brand: 'LAB', format: 'youtube-shorts', multiple: { value: i }, fp: 지문({ 컷: i }) }));
  const g = 연결.지문성과비교(rows).묶음[0];
  assert.equal(g.브랜드, 'LAB');
  assert.deepEqual(g.상위편, ['LAB_7', 'LAB_6']);
  assert.deepEqual(g.하위편, ['LAB_1', 'LAB_0']);
  // 지문은 opts.지문읽기로도 잇는다
  const 읽은 = 연결.지문성과비교(rows.map((r) => ({ ...r, fingerprint: undefined })), { 지문읽기: () => ({ 지문: 연결.지문요약(지문()) }) });
  assert.equal(읽은.묶음[0].지문있음, 8);
});

// ── 12-07 교차 검수(GPT 6.2 + Claude) 회귀 ──
function 다판본편(t, { 준비 = null } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), '성과지문다판본-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const 이름 = 'LAB_다판본_kr_20261206';
  const dir = path.join(root, 'docs', '마케팅', 이름);
  fs.mkdirSync(path.join(dir, '게시'), { recursive: true });
  const KR = 'a'.repeat(64), JP = 'b'.repeat(64);
  fs.writeFileSync(path.join(dir, '게시', '미디어지문.json'), JSON.stringify({ 판: 1, 항목: {
    [KR]: { 경로: '게시/01-kr/video.mp4', 시각: '2026-12-07T02:00:00Z', 지문: 지문({ 길이: 30, 밀도: 20 }) },
    [JP]: { 경로: '게시/판본/JP/video.mp4', 시각: '2026-12-07T01:00:00Z', 지문: 지문({ 길이: 31, 밀도: 3 }) },
  } }));
  fs.writeFileSync(path.join(dir, '게시', '최종확인.json'), JSON.stringify({ 결과: '통과', 파일: [{ 경로: `docs/마케팅/${이름}/게시/01-kr/video.mp4`, sha256: KR }] }));
  if (준비) fs.writeFileSync(path.join(dir, '게시', '준비.json'), JSON.stringify(typeof 준비 === 'function' ? 준비(이름) : 준비));
  return { dir, KR, JP };
}

test('교차 검수 P1: 한국판 + 일본판 편에서 일본 계정은 준비.json의 판본 영상 지문만 받는다', (t) => {
  const { dir, KR, JP } = 다판본편(t, { 준비: (이름) => ({
    판: [{ 계정: 'lab-instagram', 파일: `docs/마케팅/${이름}/게시/01-kr/video.mp4` }],
    돌림: { 판본: { JP: { 언어: 'ja', 파일: '게시/판본/JP/video.mp4' } } },
  }) });
  assert.equal(연결.편지문읽기(dir, { 계정: 'lab-instagram' }).sha256, KR);
  const jp = 연결.편지문읽기(dir, { 계정: 'lab-jp-youtube' });
  assert.equal(jp.sha256, JP);
  assert.equal(jp.지문.분당밀도, 3);
  assert.notEqual(jp.sha256, KR, '최종확인에 봉인된 한국판 해시를 일본 계정에 붙이지 않는다');
});

test('교차 검수 P1: 준비.json이 알려 준 계정 영상을 아직 안 쟀으면 다른 판의 지문을 대신 붙이지 않는다', (t) => {
  const { dir } = 다판본편(t, { 준비: { 판: [{ 계정: 'lab-vn-youtube', 파일: '게시/판본/VN/video.mp4' }] } });
  assert.equal(연결.편지문읽기(dir, { 계정: 'lab-vn-youtube' }), null);
});

test('교차 검수 P1: 준비.json이 없어도 영상이 여럿이면 경로의 계정 · 나라 코드로만 고르고, 없으면 null', (t) => {
  const { dir, KR, JP } = 다판본편(t);
  assert.equal(연결.편지문읽기(dir, { 계정: 'lab-jp-youtube' }).sha256, JP);
  assert.equal(연결.편지문읽기(dir, { 계정: 'lab-vn-youtube' }), null, '맞는 판이 없으면 첫 줄(한국판)을 대신 붙이지 않는다');
  assert.equal(연결.편지문읽기(dir).sha256, KR, '계정이 없으면 예전처럼 봉인된 영상');
});

test('교차 검수: 영상이 하나뿐인 편(synkbrief)은 계정을 줘도 그 영상을 돌려준다', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), '성과지문단일-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.mkdirSync(path.join(dir, '게시'));
  const A = 'e'.repeat(64);
  fs.writeFileSync(path.join(dir, '게시', '미디어지문.json'), JSON.stringify({ 판: 1, 항목: { [A]: { 경로: '게시/final.mp4', 시각: '2026-12-07T00:00:00Z', 지문: 지문() } } }));
  assert.equal(연결.편지문읽기(dir, { 계정: 'synkbrief-instagram' }).sha256, A);
  assert.equal(연결.편지문읽기(dir, { 계정: 'yuhobuilds-youtube' }).sha256, A);
});

test('교차 검수 P1: 백분위는 동점에 평균 순위를 주고, 동점 120편은 확정 신호를 내지 않는다', () => {
  assert.deepEqual(연결.백분위([5, 5, 5, 5]), [0.5, 0.5, 0.5, 0.5]);
  assert.deepEqual(연결.백분위([1, 2, 2, 3]), [0, 0.5, 0.5, 1]);
  assert.deepEqual(연결.백분위([null, 4]), [null, 0.5]);
  const 같은값 = 연결.백분위(Array(120).fill(7));
  assert.ok(같은값.every((x) => x === 0.5));
  const rows = Array.from({ length: 120 }, (_, i) => ({ ...줄(i, { r3: 50, fp: 지문({ 단조: i < 60 ? 5 : 1 }) }), metrics: { earlyRetention3sPct: 50, views: 1000, saves: 5, shares: 5 } }));
  const g = 연결.지문성과비교(rows).묶음[0];
  assert.equal(g.상위수, 0, '동점 구간은 배열 순서로 자르지 않고 비교군을 비운다');
  assert.equal(g.하위수, 0);
  assert.equal(g.확정신호, false);
  assert.equal(g.상태, '가설보류(동점 구간)');
  assert.ok(g.가설목록.every((h) => h.상태 !== '검토할 가설'));
});

test('교차 검수 P1: 보조 지표의 빠진 칸(null)은 0과 다르게 센다', () => {
  const m = (saves, shares) => ({ earlyRetention3sPct: 40, views: 100, saves, ...(shares === undefined ? {} : { shares }) });
  const rows = [
    { ...줄(0), metrics: m(10, null) },
    { ...줄(1), metrics: m(10, 0) },
    { ...줄(2), metrics: m(10, 5) },
    { ...줄(3), metrics: m(10, 10) },
  ];
  const 보 = 연결.보조백분위(rows, ['saves', 'shares']);
  assert.equal(보[0], 0.5, 'shares가 null이면 saves 백분위만');
  assert.equal(보[1], 0.25, 'shares 0은 최하위로 센다');
  assert.notEqual(보[0], 보[1]);
  assert.equal(연결.보조백분위([{ metrics: { views: 100 } }], ['saves', 'shares'])[0], null);
  const g = 연결.지문성과비교(rows).묶음[0];
  assert.deepEqual(g.하위편, ['synkbrief_1'], 'shares 0인 편이 하위 — null인 편과 섞이지 않는다');
  assert.deepEqual(g.상위편, ['synkbrief_3']);
});

// ── 12-07 R2 교차 검수(GPT 6.2) 회귀 ──
function 단일편(t, 항목, 확인 = null) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), '성과지문R2-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.mkdirSync(path.join(dir, '게시'));
  fs.writeFileSync(path.join(dir, '게시', '미디어지문.json'), JSON.stringify({ 판: 1, 항목 }));
  if (확인) fs.writeFileSync(path.join(dir, '게시', '최종확인.json'), JSON.stringify(확인));
  return dir;
}

test('R2 P1: 나라 판본 계정은 매핑 · 경로 나라 코드가 없으면 영상이 하나뿐이어도 null', (t) => {
  const A = 'a'.repeat(64);
  const dir = 단일편(t, { [A]: { 경로: '게시/final.mp4', 시각: '2026-12-07T00:00:00Z', 지문: 지문() } });
  assert.equal(연결.편지문읽기(dir, { 계정: 'lab-jp-youtube' }), null);
  assert.equal(연결.편지문읽기(dir, { 계정: 'lab-instagram' }).sha256, A, '원본 계정은 예전처럼 하나뿐인 영상');
  const dir2 = 단일편(t, { [A]: { 경로: '게시/JP/final.mp4', 시각: '2026-12-07T00:00:00Z', 지문: 지문() } });
  assert.equal(연결.편지문읽기(dir2, { 계정: 'lab-jp-youtube' }).sha256, A, '경로에 나라 코드가 맞으면 붙인다');
  assert.equal(연결.편지문읽기(dir2, { 계정: 'lab-mn-youtube' }), null);
});

test('R2 P1: 편 밖 영상 둘이 모두 최종.mp4여도 sha256으로 둘로 센다', (t) => {
  const A = 'a'.repeat(64), B = 'b'.repeat(64);
  const dir = 단일편(t, {
    [A]: { 경로: '../다른편1/게시/최종.mp4', 시각: '2026-12-07T02:00:00Z', 지문: 지문({ 길이: 30 }) },
    [B]: { 경로: '../다른편2/게시/최종.mp4', 시각: '2026-12-07T01:00:00Z', 지문: 지문({ 길이: 31 }) },
  });
  // 영상이 둘이므로 경로에 계정 이름이 없으면 고르지 않는다
  assert.equal(연결.편지문읽기(dir, { 계정: 'synkbrief-instagram' }), null);
});

test('R2 P1: fileHash가 있으면 그 해시만, 없고 게시시각보다 뒤에 봉인된 영상이면 null', (t) => {
  const 옛 = 'a'.repeat(64), 새 = 'b'.repeat(64);
  const dir = 단일편(t, {
    [옛]: { 경로: '게시/final_v1.mp4', 시각: '2026-12-06T00:00:00Z', 지문: 지문({ 밀도: 3 }) },
    [새]: { 경로: '게시/final.mp4', 시각: '2026-12-09T00:00:00Z', 지문: 지문({ 밀도: 20 }) },
  }, { 결과: '통과', 시각: '2026-12-09T00:00:00Z', 파일: [{ 경로: '게시/final.mp4', sha256: 새 }] });
  assert.equal(연결.편지문읽기(dir, { fileHash: 옛 }).sha256, 옛);
  assert.equal(연결.편지문읽기(dir, { fileHash: 'c'.repeat(64) }), null);
  assert.equal(연결.편지문읽기(dir, { 게시시각: '2026-12-07T00:00:00Z' }), null, '게시 뒤 재봉인된 영상은 과거 성과에 붙이지 않는다');
  assert.equal(연결.편지문읽기(dir, { 게시시각: '2026-12-10T00:00:00Z' }).sha256, 새);
  assert.equal(연결.편지문읽기(dir, { fileHash: 옛, 게시시각: '2026-12-05T00:00:00Z' }).sha256, 옛, 'fileHash가 있으면 시각으로 거르지 않는다');
});

test('R2 P1: 상 40 · 중 40 · 하 40 동점은 입력 순서와 상관없이 늘 상 40 대 하 40', () => {
  const 만들기 = (i) => {
    const 층 = i < 40 ? 90 : i < 80 ? 50 : 10;
    return { ...줄(i, { r3: 층, fp: 지문({ 단조: 층 === 90 ? 1 : 층 === 10 ? 5 : 3 }) }), metrics: { earlyRetention3sPct: 층, views: 1000, saves: 5, shares: 5 } };
  };
  const rows = Array.from({ length: 120 }, (_, i) => 만들기(i));
  const 섞기 = (xs, seed) => { const a = [...xs]; let x = seed; for (let i = a.length - 1; i > 0; i -= 1) { x = (x * 1103515245 + 12345) % 2147483648; const j = x % (i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const 기준 = 연결.지문성과비교(rows).묶음[0];
  assert.equal(기준.상위수, 40);
  assert.equal(기준.하위수, 40);
  assert.equal(기준.상태, '비교가능');
  for (const seed of [1, 7, 42, 999]) {
    const g = 연결.지문성과비교(섞기(rows, seed)).묶음[0];
    assert.equal(g.상위수, 40);
    assert.equal(g.하위수, 40);
    assert.deepEqual([...g.상위편].sort(), [...기준.상위편].sort());
    assert.deepEqual([...g.하위편].sort(), [...기준.하위편].sort());
    assert.deepEqual(g.차이, 기준.차이);
  }
});

test('R2 P1: 동점 팽창으로 한쪽이 절반을 넘으면 「가설보류(동점 구간)」', () => {
  // 70편이 같은 최고점, 50편이 서로 다른 낮은 점수 → 상위가 절반을 넘는다
  const rows = Array.from({ length: 120 }, (_, i) => ({ ...줄(i, { r3: i < 70 ? 99 : i - 70 }), metrics: { earlyRetention3sPct: i < 70 ? 99 : i - 70, views: 1000, saves: 5, shares: 5 } }));
  const g = 연결.지문성과비교(rows).묶음[0];
  assert.equal(g.상태, '가설보류(동점 구간)');
  assert.equal(g.상위수, 0);
  assert.equal(g.확정신호, false);
});

// ─────────────── 12-07 3차 다듬기 회귀
test('3차 P1: 계정이 편 안 최종.mp4에 매핑됐는데 같은 이름의 편 밖 최종.mp4가 확인.파일에 함께 있으면 정확한 경로의 해시만 고른다', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), '성과지문3차-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const 이름 = 'synkbrief_충돌_20261207';
  const dir = path.join(root, 'docs', '마케팅', 이름);
  fs.mkdirSync(path.join(dir, '게시'), { recursive: true });
  const 안 = 'a'.repeat(64), 밖 = 'b'.repeat(64);
  // 편 밖 영상(밖)이 더 최근에 쟀고, 캐시에는 파일 이름만 남았다
  const 캐시 = (편밖표시) => ({ 판: 1, 항목: {
    [밖]: { 경로: '최종.mp4', ...(편밖표시 ? { 편밖: true } : {}), 시각: '2026-12-07T05:00:00Z', 지문: 지문({ 밀도: 30 }) },
    [안]: { 경로: '최종.mp4', 시각: '2026-12-07T01:00:00Z', 지문: 지문({ 밀도: 5 }) },
  } });
  fs.writeFileSync(path.join(dir, '게시', '준비.json'), JSON.stringify({ 판: [{ 계정: 'synkbrief-instagram', 파일: `docs/마케팅/${이름}/최종.mp4` }] }));
  // 확인.파일의 첫 줄이 편 밖 영상이다 — 예전에는 캐시 경로 「최종.mp4」가 계정 영상과 같아 보여 편 밖 해시를 골랐다
  fs.writeFileSync(path.join(dir, '게시', '최종확인.json'), JSON.stringify({ 결과: '통과', 시각: '2026-12-07T06:00:00Z', 파일: [
    { 경로: 'docs/마케팅/다른편/최종.mp4', sha256: 밖 },
    { 경로: `docs/마케팅/${이름}/최종.mp4`, sha256: 안 },
  ] }));
  for (const 표시 of [false, true]) {
    fs.writeFileSync(path.join(dir, '게시', '미디어지문.json'), JSON.stringify(캐시(표시)));
    const r = 연결.편지문읽기(dir, { 계정: 'synkbrief-instagram' });
    assert.equal(r.sha256, 안, `편밖 표시 ${표시}: 편 안 영상 해시만`);
    assert.equal(r.지문.분당밀도, 5);
  }
  // 확인.파일에 편 밖 영상만 있으면 이름이 같아도 붙이지 않는다
  fs.writeFileSync(path.join(dir, '게시', '최종확인.json'), JSON.stringify({ 결과: '통과', 파일: [{ 경로: 'docs/마케팅/다른편/최종.mp4', sha256: 밖 }] }));
  fs.writeFileSync(path.join(dir, '게시', '미디어지문.json'), JSON.stringify({ 판: 1, 항목: { [밖]: 캐시(true).항목[밖], [안]: 캐시(false).항목[안] } }));
  assert.equal(연결.편지문읽기(dir, { 계정: 'synkbrief-instagram' }), null, '파일 이름뿐인 캐시 경로로는 정할 수 없으면 null');
});

test('3차 P1: 최소 표본은 고유 편 수로 센다 — 같은 편 15개가 두 계정에 올라 게시물 30건이어도 가설보류(표본 부족)', () => {
  // 120 게시물 = 60편 × 두 계정. 상위 · 하위 25%는 게시물 30건씩이지만 고유 편은 15편씩
  const rows = [];
  for (let i = 0; i < 60; i += 1) {
    for (const 계정 of ['ig', 'yt']) {
      const r = 줄(i, { r3: i, fp: 지문({ 단조: i < 30 ? 5 : 1 }) });
      r.post = `${계정}:${i}`;
      r.folder = `synkbrief_${i}`;
      rows.push(r);
    }
  }
  const g = 연결.지문성과비교(rows).묶음[0];
  assert.equal(g.상위수, 30);
  assert.equal(g.하위수, 30);
  assert.equal(g.상위편수, 15);
  assert.equal(g.하위편수, 15);
  assert.equal(g.상태, '가설보류(표본 부족)');
  assert.equal(g.확정신호, false);
  // folder가 없으면 post로 센다 — 서로 다른 게시물 120건은 그대로 비교가능
  const 낱개 = Array.from({ length: 120 }, (_, i) => { const r = 줄(i, { r3: i }); delete r.folder; return r; });
  const h = 연결.지문성과비교(낱개).묶음[0];
  assert.equal(h.상위편수, 30);
  assert.equal(h.확정신호, true);
});
