'use strict';

// ⑱ 미학 맹검 관문(tools/lib/미학관문.js) — 11-10 「LAB 하루 두 편」 설계 18: 「맹검못함」 · 「맹검판단」 글만으로는 답 없는 맹검을 넘기지 않는다.
// 막힌 증거(보낸 시각 · 거절 첫 줄) + 대체 눈(GPT → Opus) 결과 파일이 있어야 확인할 것, 셋 다 막히면 예비편(고칠 것). Fable은 시각 대체에서 뺀다.
// 11-12부터 기본은 권고(막지 않음) — 위 옛 막음 시험은 SYNK_미학관문=막음을 켜고 돌고, 권고 시험은 맨 아래에 있다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const 관문 = require('../tools/lib/미학관문.js');

const { aestheticFindings, aestheticBlock } = 관문;
const 레벨 = (list) => list.map((f) => `${f.level}:${f.code}`);
// 스위치 SYNK_미학관문 — 시험 앞에서 바꾸고 끝나면 원래 값으로(관문은 부를 때마다 읽는다)
const 스위치 = (t, 값) => {
  const 앞 = process.env.SYNK_미학관문;
  if (값 === undefined) delete process.env.SYNK_미학관문; else process.env.SYNK_미학관문 = 값;
  t.after(() => { if (앞 === undefined) delete process.env.SYNK_미학관문; else process.env.SYNK_미학관문 = 앞; });
};
const 막음 = (t) => 스위치(t, '막음');
const 권고 = (t) => 스위치(t, undefined);
const 지금 = Date.now();
const 때 = (ms) => new Date(지금 + ms).toISOString();

function 판(t) {
  const 뿌리 = fs.mkdtempSync(path.join(os.tmpdir(), '미학관문-'));
  t.after(() => fs.rmSync(뿌리, { recursive: true, force: true }));
  return (name, prep = {}) => { const dir = path.join(뿌리, name); fs.mkdirSync(path.join(dir, '게시'), { recursive: true }); return { name, dir, prep }; };
}
const 쓰기 = (b, 파일, body) => fs.writeFileSync(path.join(b.dir, '게시', 파일), JSON.stringify(body));
const 영상 = (b, 이름, 늦게 = 0) => { const f = path.join(b.dir, 이름); fs.writeFileSync(f, 'x'); const t = new Date(지금 + 늦게); fs.utimesSync(f, t, t); return f; };

const 화면셋 = [{ 번호: '01', 컷: '순간@1.20' }, { 번호: '02', 컷: '순간@4.29' }, { 번호: '03', 컷: '순간@22.76' }];
const 막힌P = (막힘 = [{ 묶음: 1, 화면: ['01', '02', '03'], 꼴: '거절', 보낸때: '2026-11-09 17:36:24', 첫줄: '저는 그런 것을 하도록 프로그램되지 않았습니다.' }]) =>
  ({ 판: 2, 만든때: 때(-60_000), 눈: '아르곤', 화면: 화면셋, 낱장: [], 쌍: [], 빠짐: ['01', '02', '03'], 막힘 });
const GPT적중 = { 기각: '6/8', 채택: '1/4', 쌍: '3/4', 아르곤: '7/8', 잰날: '2026-11-10' };
const 대체S = (낱장, 더 = {}) => ({ 판: 2, 만든때: 때(-30_000), 눈: 'gpt', 화면: 화면셋, 낱장, 쌍: [], 빠짐: [], 적중: GPT적중, 시도: [{ 눈: 'gpt', 결과: '받음', 때: 때(-30_000) }], ...더 });
const 다냄 = 화면셋.map(({ 번호 }) => ({ 번호, 판정: '그대로 냄', 점수: 8 }));

test('기록 없음: 맹검없음 · 「맹검못함」 글만 · 대체만 — 모두 고칠 것(글만으로는 못 넘는다)', (t) => {
  막음(t);
  const 편 = 판(t);
  assert.deepEqual(레벨(aestheticFindings(편('없음'), [])), ['고칠 것:aesthetic-missing']);
  const 못함 = aestheticFindings(편('못함', { 맹검못함: '아르곤 줄 막힘' }), []);
  assert.deepEqual(레벨(못함), ['고칠 것:aesthetic-unverified'], '11-09 구멍 — 결과 없이 「맹검못함」만으로 넘어갔다');
  assert.match(못함[0].message, /막힌 증거.*--눈 gpt → --눈 opus.*예비편/);
  assert.deepEqual(레벨(aestheticFindings(편('판단만', { 맹검판단: '빈 날 없음' }), [])), ['고칠 것:aesthetic-missing'], '「맹검판단」은 아르곤이 본 기각에 쓰는 칸 — 결과가 없으면 그냥 맹검 없음');
  const 대체만 = 편('대체만'); 쓰기(대체만, 관문.대체이름, 대체S(다냄));
  assert.deepEqual(레벨(aestheticFindings(대체만, [])), ['고칠 것:aesthetic-order'], '아르곤부터 — 막힘 기록이 없으면 대체 눈을 안 받는다');
  assert.equal(aestheticBlock(편('못함2', { 맹검못함: '막힘' }), []), '맹검 막힘 · 대체 맹검 없음');
});

test('아르곤이 다 본 판은 예전 그대로 — 그대로 냄은 조용, 기각은 고칠 것 · 「맹검판단」이면 확인할 것', (t) => {
  막음(t);
  const 편 = 판(t);
  const 좋음 = 편('좋음'); 쓰기(좋음, 관문.기록이름, { 만든때: 때(60_000), 낱장: [{ 번호: '01', 판정: '그대로 냄', 점수: 8 }], 빠짐: [] });
  assert.deepEqual(레벨(aestheticFindings(좋음, [])), []);
  const 기각 = 편('기각'); 쓰기(기각, 관문.기록이름, { 만든때: 때(60_000), 낱장: [{ 번호: '01', 판정: '기각', 점수: 3, 약점: ['[K35] 손 없이 움직이는 연필'] }, { 번호: '02', 판정: '고쳐서 냄', 점수: 5 }], 빠짐: [] });
  assert.deepEqual(레벨(aestheticFindings(기각, [])), ['고칠 것:aesthetic-reject', '확인할 것:aesthetic-fix']);
  기각.prep.맹검판단 = '빈 날 없음 — 두 번 고쳐도 기각, 가장 나은 판';
  assert.deepEqual(레벨(aestheticFindings(기각, [])), ['확인할 것:aesthetic-reject', '확인할 것:aesthetic-fix'], '기각 + 판단은 막힘이 아니다 — 아르곤이 실제로 봤다');
});

test('답 빠짐: 막힌 증거가 없으면(옛 기록) 「맹검판단」 · 「맹검못함」이 있어도 고칠 것', (t) => {
  막음(t);
  const 편 = 판(t);
  const b = 편('옛빠짐', { 맹검판단: '아르곤 줄 막힘', 맹검못함: '아르곤 줄 막힘' });
  쓰기(b, 관문.기록이름, { 만든때: 때(-60_000), 낱장: [], 빠짐: ['01', '02', '03'] });
  const f = aestheticFindings(b, []);
  assert.deepEqual(레벨(f), ['고칠 것:aesthetic-incomplete']);
  assert.match(f[0].message, /막힌 증거.*없다.*글만으로는 못 넘는다/);
  const 증거빈 = 편('증거빈'); 쓰기(증거빈, 관문.기록이름, 막힌P([{ 묶음: 1, 화면: ['01', '02', '03'], 꼴: '거절' }]));
  assert.deepEqual(레벨(aestheticFindings(증거빈, [])), ['고칠 것:aesthetic-incomplete'], '꼴만 있고 보낸 시각 · 첫 줄이 없는 줄은 증거가 아니다');
  const 반만 = 편('반만'); 쓰기(반만, 관문.기록이름, 막힌P([{ 묶음: 1, 화면: ['01'], 꼴: '답 없음', 보낸때: '2026-11-09 15:47:00' }]));
  assert.match(aestheticFindings(반만, [])[0].message, /화면 02, 03/, '못 본 화면이 든 묶음마다 증거가 있어야 한다');
});

test('막힌 증거 + 대체 눈: 없음 → 고칠 것, GPT가 다 덮으면 확인할 것(적중과 함께), 대체 기각은 고칠 것', (t) => {
  막음(t);
  const 편 = 판(t);
  const 대체없음 = 편('대체없음', { 맹검못함: '11-09 아르곤 거절' }); 쓰기(대체없음, 관문.기록이름, 막힌P());
  const f0 = aestheticFindings(대체없음, []);
  assert.deepEqual(레벨(f0), ['고칠 것:aesthetic-unverified']);
  assert.match(f0[0].message, /거절 11-09 17:36 「저는 그런 것을/);
  assert.match(f0[0].message, /--눈 gpt/);

  const 대체됨 = 편('대체됨', { 맹검못함: '11-09 아르곤 거절' }); 쓰기(대체됨, 관문.기록이름, 막힌P()); 쓰기(대체됨, 관문.대체이름, 대체S(다냄));
  const f1 = aestheticFindings(대체됨, []);
  assert.deepEqual(레벨(f1), ['확인할 것:aesthetic-substitute']);
  assert.match(f1[0].message, /대체 눈 GPT의 판정을 쓴다\(11-08 눈가림 기각 6\/8\(아르곤 7\/8\)\).*약한 눈/);
  assert.equal(aestheticBlock(대체됨, []), null, '예약 큐 · 14시 게시도 같은 판정');

  const 대체기각 = 편('대체기각'); 쓰기(대체기각, 관문.기록이름, 막힌P());
  쓰기(대체기각, 관문.대체이름, 대체S([{ 번호: '01', 판정: '기각', 점수: 3, 약점: ['떠 있는 은행잎'] }, { 번호: '02', 판정: '그대로 냄' }, { 번호: '03', 판정: '고쳐서 냄', 점수: 6 }]));
  assert.deepEqual(레벨(aestheticFindings(대체기각, [])), ['확인할 것:aesthetic-substitute', '고칠 것:aesthetic-reject', '확인할 것:aesthetic-fix']);
  assert.match(aestheticFindings(대체기각, []).find((x) => x.code === 'aesthetic-reject').message, /GPT 대체 맹검 「기각」/);
  대체기각.prep.맹검판단 = '고쳐도 기각 — 빈 날 없음';
  assert.deepEqual(레벨(aestheticFindings(대체기각, [])), ['확인할 것:aesthetic-substitute', '확인할 것:aesthetic-reject', '확인할 것:aesthetic-fix']);
});

test('대체 눈 자격: Fable · 그록은 안 받고, GPT는 적중 기록이 있어야, Opus는 적중 없이 받는다', (t) => {
  막음(t);
  const 편 = 판(t);
  for (const [눈, 글] of [['fable', /언어 교정 몫/], ['그록', /무르다/], ['', /GPT → Claude Opus만/]]) {
    const b = 편(`눈-${눈 || '빈'}`); 쓰기(b, 관문.기록이름, 막힌P()); 쓰기(b, 관문.대체이름, { ...대체S(다냄), 눈 });
    const f = aestheticFindings(b, []);
    assert.deepEqual(레벨(f), ['고칠 것:aesthetic-eye'], 눈);
    assert.match(f[0].message, 글);
  }
  const 적중없음 = 편('적중없음'); 쓰기(적중없음, 관문.기록이름, 막힌P()); 쓰기(적중없음, 관문.대체이름, { ...대체S(다냄), 적중: null });
  assert.match(aestheticFindings(적중없음, [])[0].message, /적중.*먼저 잰다/);
  const opus = 편('opus'); 쓰기(opus, 관문.기록이름, 막힌P()); 쓰기(opus, 관문.대체이름, { ...대체S(다냄), 눈: 'opus', 적중: null, 시도: [{ 눈: 'gpt', 결과: '막힘', 꼴: '계정 없음', 첫줄: '쓸 수 있는 굽기 계정이 없다' }, { 눈: 'opus', 결과: '받음' }] });
  const f = aestheticFindings(opus, []);
  assert.deepEqual(레벨(f), ['확인할 것:aesthetic-substitute']);
  assert.match(f[0].message, /대체 눈 Claude Opus의 판정을 쓴다\(적중 모름/);
});

test('셋 다 막힘은 예비편(고칠 것) — GPT만 막혔으면 다음 눈 Opus를 가리킨다', (t) => {
  막음(t);
  const 편 = 판(t);
  const gpt막힘 = { 눈: 'gpt', 결과: '막힘', 꼴: '계정 없음', 첫줄: '[codex계정] 쓸 수 있는 굽기 계정이 없다', 때: 때(-20_000) };
  const 하나 = 편('GPT막힘', { 맹검못함: '아르곤 · GPT 막힘' }); 쓰기(하나, 관문.기록이름, 막힌P()); 쓰기(하나, 관문.대체이름, 대체S([], { 시도: [gpt막힘] }));
  const f1 = aestheticFindings(하나, []);
  assert.deepEqual(레벨(f1), ['고칠 것:aesthetic-unverified']);
  assert.match(f1[0].message, /다음 눈 Claude Opus.*--눈 opus/);
  const 셋 = 편('셋다', { 맹검못함: '셋 다 막힘' }); 쓰기(셋, 관문.기록이름, 막힌P());
  쓰기(셋, 관문.대체이름, 대체S([], { 눈: 'opus', 시도: [gpt막힘, { 눈: 'opus', 결과: '막힘', 꼴: '부르기 실패', 첫줄: '하위 에이전트 한도', 때: 때(-10_000) }] }));
  const f2 = aestheticFindings(셋, []);
  assert.deepEqual(레벨(f2), ['고칠 것:aesthetic-swap']);
  assert.match(f2[0].message, /셋 다 막혔다: 예비편으로 바꿔 건다\(「맹검못함」으로 통과하지 않는다/);
  assert.equal(aestheticBlock(셋, []), '맹검 눈 셋 다 막힘 — 예비편');
});

test('일부만 막힘: 대체 눈은 아르곤이 못 본 컷만 덮으면 된다(컷 이름으로), 다른 컷을 보면 모자람', (t) => {
  막음(t);
  const 편 = 판(t);
  const P = { ...막힌P([{ 묶음: 2, 화면: ['03'], 꼴: '답 없음', 보낸때: '2026-11-09 15:47:00', 첫줄: '보낸 글이 사라짐(대화 없음)' }]),
    낱장: [{ 번호: '01', 판정: '그대로 냄', 점수: 8 }, { 번호: '02', 판정: '고쳐서 냄', 점수: 6, 약점: ['끝 글자 작음'] }], 빠짐: ['03'] };
  const 덮음 = 편('덮음'); 쓰기(덮음, 관문.기록이름, P);
  쓰기(덮음, 관문.대체이름, 대체S([{ 번호: '01', 판정: '그대로 냄', 점수: 7 }], { 화면: [{ 번호: '01', 컷: '순간@22.76' }] }));
  assert.deepEqual(레벨(aestheticFindings(덮음, [])), ['확인할 것:aesthetic-substitute', '확인할 것:aesthetic-fix']);
  const 엇컷 = 편('엇컷'); 쓰기(엇컷, 관문.기록이름, P);
  쓰기(엇컷, 관문.대체이름, 대체S([{ 번호: '01', 판정: '그대로 냄', 점수: 7 }], { 화면: [{ 번호: '01', 컷: '순간@1.20' }] }));
  const f = aestheticFindings(엇컷, []);
  assert.deepEqual(레벨(f), ['고칠 것:aesthetic-incomplete', '확인할 것:aesthetic-fix']);
  assert.match(f[0].message, /화면 03을 못 덮었다/);
});

test('낡은 대체: 영상이 바뀌었거나 지금 아르곤 기록보다 먼저 만든 대체는 다시 본다', (t) => {
  막음(t);
  const 편 = 판(t);
  const 바뀜 = 편('바뀜'); 쓰기(바뀜, 관문.기록이름, { ...막힌P(), 만든때: 때(-3_600_000) }); 쓰기(바뀜, 관문.대체이름, { ...대체S(다냄), 만든때: 때(-3_000_000) });
  const 새판 = 영상(바뀜, '최종.mp4', -1_000_000);
  assert.deepEqual(레벨(aestheticFindings(바뀜, [새판])), ['고칠 것:aesthetic-stale'], '아르곤 기록부터 낡았다 — 다시 렌더한 판은 다시 맹검(막혀도 증거가 남는다)');
  const 먼저 = 편('먼저'); 쓰기(먼저, 관문.기록이름, 막힌P()); 쓰기(먼저, 관문.대체이름, { ...대체S(다냄), 만든때: 때(-600_000) });
  const f = aestheticFindings(먼저, []);
  assert.deepEqual(레벨(f), ['고칠 것:aesthetic-stale']);
  assert.match(f[0].message, /대체 맹검이 지금 아르곤 기록보다 먼저/);
});

test('맹검한 영상(「영상」 칸)만 바뀜을 본다 — 언어판 렌더는 원본 맹검을 따르고, 다른 영상을 맹검했으면 고칠 것', (t) => {
  막음(t);
  const 편 = 판(t);
  const b = 편('언어판');
  const 원본 = 영상(b, 'e32_en.mp4', -7_200_000), 중국어 = 영상(b, 'e32_cn.mp4', -60_000);
  쓰기(b, 관문.기록이름, { 만든때: 때(-3_600_000), 영상: [{ 파일: `${path.basename(b.dir)}/e32_en.mp4`, 이름: 'e32_en.mp4', 크기: 1 }], 낱장: [{ 번호: '01', 판정: '그대로 냄', 점수: 8 }], 빠짐: [] });
  assert.deepEqual(레벨(aestheticFindings(b, [원본, 중국어])), [], '원본은 맹검 뒤 그대로 · 중국어판은 동결 뒤 렌더(글자 검사가 본다)');
  const 다시 = 영상(b, 'e32_en.mp4', -60_000);
  assert.deepEqual(레벨(aestheticFindings(b, [다시, 중국어])), ['고칠 것:aesthetic-stale'], '원본이 다시 렌더되면 바뀜');
  const 다른 = 편('다른');
  쓰기(다른, 관문.기록이름, { 만든때: 때(60_000), 영상: [{ 파일: 'out/scene.mp4', 이름: 'scene.mp4' }], 낱장: [{ 번호: '01', 판정: '그대로 냄' }], 빠짐: [] });
  const f = aestheticFindings(다른, [영상(다른, '최종.mp4', -60_000)]);
  assert.deepEqual(레벨(f), ['고칠 것:aesthetic-stale']);
  assert.match(f[0].message, /scene\.mp4.*판 영상이 아니다/);
  assert.deepEqual(레벨(aestheticFindings(다른, [])), [], '판 영상이 없는 편(카드)은 넘긴다');
  // 「영상」 칸이 없는 옛 기록은 예전처럼 모든 영상
  const 옛 = 편('옛'); 쓰기(옛, 관문.기록이름, { 만든때: 때(-3_600_000), 낱장: [{ 번호: '01', 판정: '그대로 냄' }], 빠짐: [] });
  assert.deepEqual(레벨(aestheticFindings(옛, [영상(옛, 'cn.mp4', -60_000)])), ['고칠 것:aesthetic-stale']);
});

test('11-11 P1-4 ⓐ 「이번에 안 봄」으로 남은 옛 판정도 그대로 판정한다 — 뺀 컷 · 같은 그림을 다시 물어 바뀐 기각은 확인할 것(내력), 옛 기록은 조용', (t) => {
  막음(t);
  const 편 = 판(t);
  const 남은기각 = 편('남은기각');
  쓰기(남은기각, 관문.기록이름, { 만든때: 때(60_000), 화면: [{ 번호: '01', 컷: '첫' }, { 번호: '02', 컷: '가운데', 안봄: { 이름: 'c1' } }],
    낱장: [{ 번호: '01', 판정: '그대로 냄', 점수: 8, 눈: '아르곤' }, { 번호: '02', 판정: '기각', 점수: 3, 눈: '아르곤', 안봄: { 이름: 'c1' }, 약점: ['떠 있는 잎'] }], 빠짐: [] });
  const f = aestheticFindings(남은기각, []);
  assert.deepEqual(레벨(f), ['고칠 것:aesthetic-reject']);
  assert.match(f[0].message, /02\(3점 · 이번에 안 봄\) 떠 있는 잎/);
  const 뺌 = 편('뺌'); 쓰기(뺌, 관문.기록이름, { 만든때: 때(60_000), 화면: [{ 번호: '01', 컷: '첫' }], 낱장: [{ 번호: '01', 판정: '그대로 냄' }], 빠짐: [],
    뺌: [{ 컷: '가운데', 번호: '02', 판정: '기각', 까닭: '가운데 장면을 렌더에서 뺐다' }, { 컷: '덤', 번호: '03', 판정: '그대로 냄', 까닭: '안 씀' }] });
  const f2 = aestheticFindings(뺌, []);
  assert.deepEqual(레벨(f2), ['확인할 것:aesthetic-history']);
  assert.match(f2[0].message, /카본 맹검 내력: 뺀 컷 1 — 가운데\(옛 기각\) 「가운데 장면을 렌더에서 뺐다」/, '그대로 냄을 뺀 것은 내력에 안 올린다');
  assert.equal(aestheticBlock(뺌, []), null, '확인할 것이라 예약 큐 · 14시 게시는 막지 않는다');
  const 다시굴림 = 편('다시굴림'); 쓰기(다시굴림, 관문.기록이름, { 만든때: 때(60_000), 화면: [{ 번호: '01', 컷: '끝' }, { 번호: '02', 컷: '첫' }],
    낱장: [{ 번호: '01', 판정: '그대로 냄', 앞판정: { 판정: '기각', 눈: '아르곤', 같은그림: true } }, { 번호: '02', 판정: '그대로 냄', 앞판정: { 판정: '기각', 눈: '아르곤', 같은그림: false } }], 빠짐: [] });
  const f3 = aestheticFindings(다시굴림, []);
  assert.deepEqual(레벨(f3), ['확인할 것:aesthetic-history']);
  assert.match(f3[0].message, /같은 그림을 다시 물어 「기각」이 바뀐 컷 1 — 끝\(카본 기각 → 그대로 냄\)/, '고친 그림(같은그림 false)은 내력에 안 올린다');
  // 대체 기록의 내력도 대체를 받을 때 본다
  const 대체내력 = 편('대체내력'); 쓰기(대체내력, 관문.기록이름, 막힌P());
  쓰기(대체내력, 관문.대체이름, 대체S(다냄.map((x) => (x.번호 === '01' ? { ...x, 앞판정: { 판정: '기각', 눈: 'opus', 같은그림: true } } : x))));
  assert.deepEqual(레벨(aestheticFindings(대체내력, [])), ['확인할 것:aesthetic-substitute', '확인할 것:aesthetic-history']);
  assert.match(aestheticFindings(대체내력, [])[1].message, /GPT 대체 맹검 내력: .*순간@1\.20\(Claude Opus 기각 → 그대로 냄\)/);
});

test('막힘됨 · 막힘증거: 꼴이 알려진 것이고 보낸 시각 · 첫 줄 · 끈 때 가운데 하나가 있어야 증거다', () => {
  assert.equal(관문.막힘됨({ 꼴: '거절', 첫줄: '저는 언어 모델일 뿐이라' }), true);
  assert.equal(관문.막힘됨({ 꼴: '줄 꺼짐', 끈때: '2026-11-08 08:23' }), true);
  assert.equal(관문.막힘됨({ 꼴: '거절' }), false);
  assert.equal(관문.막힘됨({ 꼴: '기분', 첫줄: 'x' }), false);
  assert.equal(관문.막힘됨(null), false);
  assert.deepEqual(관문.막힘증거({ 막힘: [{ 꼴: '답 없음', 보낸때: '2026-11-09 15:47:00' }] }, ['01', '02']).ok, true, '화면을 안 적은 줄은 기록 전체를 덮는다');
  assert.deepEqual(관문.막힘증거({ 막힘: [] }, ['01']), { ok: false, 글: '' });
  assert.deepEqual(관문.대체눈, ['gpt', 'opus']);
});

test('대체 눈이 본 것 = 카본이 못 본 바로 그것 — 컷 이름이 같아도 다른 영상 · 다른 그림을 본 대체 기록은 받지 않는다(11-11 밤 P1-미2)', (t) => {
  막음(t);
  const 편 = 판(t);
  const 영상칸 = (파일, 크기, 해시) => [{ 파일, 이름: path.basename(파일), 크기, ...(해시 ? { 해시 } : {}) }];
  const 판본영상 = 'docs/마케팅/LAB_시험/게시/판본/MN/video.mp4', 다른판 = 'docs/마케팅/LAB_시험/게시/01-ig-fb-mn/video.mp4';
  const 낸 = (name, P영상, S영상, 더P = {}, 더S = {}) => {
    const b = 편(name);
    쓰기(b, 관문.기록이름, { ...막힌P(), 영상: P영상, ...더P });
    쓰기(b, 관문.대체이름, 대체S(다냄, { 영상: S영상, ...더S }));
    return aestheticFindings(b, []);
  };
  // 해시가 있는 기록(판 3): 같은 영상이면 받고, 해시가 다르면 이름 · 컷 이름이 같아도 받지 않는다
  assert.deepEqual(레벨(낸('같은해시', 영상칸(판본영상, 100, 'a'.repeat(64)), 영상칸(판본영상, 100, 'a'.repeat(64)))), ['확인할 것:aesthetic-substitute']);
  const 다름 = 낸('다른해시', 영상칸(판본영상, 100, 'a'.repeat(64)), 영상칸(다른판, 100, 'b'.repeat(64)));
  assert.deepEqual(레벨(다름), ['고칠 것:aesthetic-stale'], '고치기 전: 컷 이름만 견줘 확인할 것(aesthetic-substitute)으로 받았다');
  assert.match(다름[0].message, /대체 맹검이 카본 기록과 다른 영상을 봤다\(docs\/마케팅\/LAB_시험\/게시\/01-ig-fb-mn\/video\.mp4\)/);
  assert.equal(aestheticBlock(편('다른해시'), []), '맹검 뒤 영상 바뀜', '예약 큐 · 14시 게시도 막는다');
  assert.deepEqual(레벨(낸('같은자리다른해시', 영상칸(판본영상, 100, 'a'.repeat(64)), 영상칸(판본영상, 100, 'c'.repeat(64)))), ['고칠 것:aesthetic-stale'], '같은 자리라도 해시가 다르면 다른 영상(다시 렌더)');
  // 해시가 없는 옛 기록(11-11 전 — 지금 걸려 있는 두 원본의 기록 꼴): 저장소 경로 · 크기로 견준다
  assert.deepEqual(레벨(낸('옛같음', 영상칸(판본영상, 100), 영상칸(판본영상, 100))), ['확인할 것:aesthetic-substitute']);
  assert.deepEqual(레벨(낸('옛다른판', 영상칸(판본영상, 100), 영상칸(다른판, 100))), ['고칠 것:aesthetic-stale']);
  assert.deepEqual(레벨(낸('옛크기다름', 영상칸(판본영상, 100), 영상칸(판본영상, 101))), ['고칠 것:aesthetic-stale']);
  // 한쪽에 「영상」이 없으면(그림 방식) 영상으로는 견주지 않는다
  assert.deepEqual(레벨(낸('영상없음', undefined, undefined)), ['확인할 것:aesthetic-substitute']);
  // 그림 방식: 덮은 컷의 그림 파일 해시가 카본 기록의 그 컷과 같아야 한다 — 띠 · 마스코트 대조(종류가 적힌 화면)는 파일 해시로 견주지 않는다
  const 그림화면 = (지문들, 종류) => 화면셋.map((h, i) => ({ ...h, 지문: 지문들[i], ...(종류 ? { 종류 } : {}) }));
  const 그림 = (name, P지문, S지문, 종류) => {
    const b = 편(name);
    쓰기(b, 관문.기록이름, { ...막힌P(), 화면: 그림화면(P지문, 종류) });
    쓰기(b, 관문.대체이름, 대체S(다냄, { 화면: 그림화면(S지문, 종류) }));
    return aestheticFindings(b, []);
  };
  assert.deepEqual(레벨(그림('그림같음', ['x1', 'x2', 'x3'], ['x1', 'x2', 'x3'])), ['확인할 것:aesthetic-substitute']);
  const 엇 = 그림('그림다름', ['x1', 'x2', 'x3'], ['x1', 'y2', 'x3']);
  assert.deepEqual(레벨(엇), ['고칠 것:aesthetic-stale']);
  assert.match(엇[0].message, /대체 맹검이 카본 기록과 다른 그림을 봤다\(순간@4\.29 — 컷 이름은 같고 파일이 다르다\)/);
  assert.deepEqual(레벨(그림('띠는해시안봄', ['x1', 'x2', 'x3'], ['x1', 'y2', 'x3'], '띠')), ['확인할 것:aesthetic-substitute'], '띠 그림의 바이트는 영상 해시가 지킨다');
});

// ── 11-12 권고(기본) — 9일 맹검 1,133컷 가운데 통과 17컷 · 기각이 있어도 22편이 글로 나감 · 편마다 평균 다섯 번 다시 돌림. 막지 않고 한 번 본
// 고칠 목록만 확인할 것으로 보인다. 다시 맹검 · 대체 눈 · 「맹검판단」 · 「맹검못함」 글을 요구하는 지적은 내지 않는다. ──
const 고칠것수 = (list) => list.filter((f) => f.level === '고칠 것').length;
const 다시맹검지적 = ['aesthetic-stale', 'aesthetic-incomplete', 'aesthetic-unverified', 'aesthetic-swap', 'aesthetic-eye', 'aesthetic-order', 'aesthetic-substitute', 'aesthetic-history'];

test('11-12 권고: 기록 없음은 확인할 것 한 줄(「맹검못함」 · 「맹검판단」 글과 상관없이) — aestheticBlock은 null', (t) => {
  권고(t);
  const 편 = 판(t);
  for (const [name, prep] of [['없음', {}], ['못함', { 맹검못함: '아르곤 줄 막힘' }], ['판단만', { 맹검판단: '빈 날 없음' }]]) {
    const b = 편(name, prep);
    const f = aestheticFindings(b, []);
    assert.deepEqual(레벨(f), ['확인할 것:aesthetic-missing'], name);
    assert.match(f[0].message, /미학 맹검 기록 없음 — 한 번 돌리면 고칠 목록이 나온다\(막지 않음\)/);
    assert.equal(aestheticBlock(b, []), null, `${name} — 예약 큐 · 14시 게시는 막지 않는다`);
  }
});

test('11-12 권고: 기각이 있는 기록은 고칠 것 0 — 기각 수와 고칠 목록만 확인할 것으로, 다시 맹검 · 「맹검판단」 글을 요구하지 않는다', (t) => {
  권고(t);
  const 편 = 판(t);
  const b = 편('기각');
  쓰기(b, 관문.기록이름, { 만든때: 때(60_000), 빠짐: [], 낱장: [{ 번호: '01', 판정: '기각', 점수: 3, 약점: ['[K35] 손 없이 움직이는 연필'] },
    { 번호: '02', 판정: '고쳐서 냄', 점수: 5, 약점: ['끝 글자 작음'] }, { 번호: '03', 판정: '그대로 냄', 점수: 8 }] });
  const f = aestheticFindings(b, []);
  assert.deepEqual(레벨(f), ['확인할 것:aesthetic-reject', '확인할 것:aesthetic-fix']);
  assert.match(f[0].message, /카본 맹검 「기각」 1장 — 01\(3점\) \[K35\] 손 없이 움직이는 연필 — 지적대로 고친다\(고친 뒤 다시 맹검하지 않는다 · 막지 않음\)/);
  assert.match(f[1].message, /카본 맹검 「고쳐서 냄」 1장 — 02\(5점\) 끝 글자 작음/);
  assert.doesNotMatch(f.map((x) => x.message).join('\n'), /다시 맹검하거나|「맹검판단」에 적는다|--눈 gpt|예비편/);
  assert.equal(aestheticBlock(b, []), null);
  b.prep.맹검판단 = '빈 날 없음';
  assert.deepEqual(레벨(aestheticFindings(b, [])), ['확인할 것:aesthetic-reject', '확인할 것:aesthetic-fix'], '「맹검판단」 글이 있든 없든 같다');
  // 기각이 많으면 셋만 보이고 전체 자리를 가리킨다
  const 많음 = 편('많음');
  쓰기(많음, 관문.기록이름, { 만든때: 때(60_000), 빠짐: [], 낱장: ['01', '02', '03', '04', '05'].map((번호) => ({ 번호, 판정: '기각', 점수: 4, 약점: [`${번호} 약점`] })) });
  const m = aestheticFindings(많음, []);
  assert.deepEqual(레벨(m), ['확인할 것:aesthetic-reject']);
  assert.match(m[0].message, /「기각」 5장 — 01\(4점\) 01 약점 · 02\(4점\) 02 약점 · 03\(4점\) 03 약점 · 전체는 게시\/미학맹검\.json/);
  // 그대로 냄뿐이면 조용
  const 좋음 = 편('좋음'); 쓰기(좋음, 관문.기록이름, { 만든때: 때(60_000), 낱장: [{ 번호: '01', 판정: '그대로 냄', 점수: 8 }], 빠짐: [] });
  assert.deepEqual(레벨(aestheticFindings(좋음, [])), []);
  // 대체 눈 기록의 기각도 같은 목록으로 — 카본 기록보다 먼저 만든 옛 대체 기록의 지적은 다시 꺼내지 않는다
  const 대체 = 편('대체기각'); 쓰기(대체, 관문.기록이름, 막힌P());
  쓰기(대체, 관문.대체이름, 대체S([{ 번호: '01', 판정: '기각', 점수: 3, 약점: ['떠 있는 은행잎'] }, { 번호: '02', 판정: '그대로 냄' }, { 번호: '03', 판정: '그대로 냄' }]));
  const g = aestheticFindings(대체, []);
  assert.deepEqual(레벨(g), ['확인할 것:aesthetic-reject']);
  assert.match(g[0].message, /GPT 대체 맹검 「기각」 1장 — 01\(3점\) 떠 있는 은행잎/);
  const 옛대체 = 편('옛대체'); 쓰기(옛대체, 관문.기록이름, 막힌P());
  쓰기(옛대체, 관문.대체이름, { ...대체S([{ 번호: '01', 판정: '기각', 점수: 3 }]), 만든때: 때(-600_000) });
  assert.deepEqual(레벨(aestheticFindings(옛대체, [])), []);
});

test('11-12 권고: 영상 바뀜 · 답 빠짐 · 막힘(대체 없음 · 셋 다 막힘) · 대체만 · 눈 아님 · 내력 — 고칠 것 0, 다시 맹검 지적 없음, aestheticBlock null', (t) => {
  권고(t);
  const 편 = 판(t);
  const 경우 = [];
  const 바뀜 = 편('바뀜'); 쓰기(바뀜, 관문.기록이름, { 만든때: 때(-3_600_000), 낱장: [{ 번호: '01', 판정: '그대로 냄', 점수: 8 }], 빠짐: [] });
  경우.push(['바뀜', 바뀜, [영상(바뀜, '최종.mp4', -60_000)]]);
  const 다른 = 편('다른영상'); 쓰기(다른, 관문.기록이름, { 만든때: 때(60_000), 영상: [{ 파일: 'out/scene.mp4', 이름: 'scene.mp4' }], 낱장: [{ 번호: '01', 판정: '그대로 냄' }], 빠짐: [] });
  경우.push(['다른영상', 다른, [영상(다른, '최종.mp4', -60_000)]]);
  const 빠짐 = 편('빠짐', { 맹검판단: '아르곤 줄 막힘' }); 쓰기(빠짐, 관문.기록이름, { 만든때: 때(-60_000), 낱장: [], 빠짐: ['01', '02', '03'] });
  경우.push(['답 빠짐', 빠짐, []]);
  const 막힘 = 편('막힘', { 맹검못함: '11-09 아르곤 거절' }); 쓰기(막힘, 관문.기록이름, 막힌P());
  경우.push(['막힘 · 대체 없음', 막힘, []]);
  const 셋 = 편('셋다'); 쓰기(셋, 관문.기록이름, 막힌P());
  쓰기(셋, 관문.대체이름, 대체S([], { 눈: 'opus', 시도: [{ 눈: 'gpt', 결과: '막힘', 꼴: '계정 없음', 첫줄: '쓸 수 있는 굽기 계정이 없다' }, { 눈: 'opus', 결과: '막힘', 꼴: '부르기 실패', 첫줄: '하위 에이전트 한도' }] }));
  경우.push(['셋 다 막힘', 셋, []]);
  const 대체만 = 편('대체만'); 쓰기(대체만, 관문.대체이름, 대체S(다냄));
  경우.push(['대체만', 대체만, []]);
  const fable = 편('fable'); 쓰기(fable, 관문.기록이름, 막힌P()); 쓰기(fable, 관문.대체이름, { ...대체S(다냄), 눈: 'fable' });
  경우.push(['눈 아님', fable, []]);
  const 뺌 = 편('뺌'); 쓰기(뺌, 관문.기록이름, { 만든때: 때(60_000), 화면: [{ 번호: '01', 컷: '첫' }], 낱장: [{ 번호: '01', 판정: '그대로 냄' }], 빠짐: [],
    뺌: [{ 컷: '가운데', 번호: '02', 판정: '기각', 까닭: '가운데 장면을 렌더에서 뺐다' }] });
  경우.push(['내력', 뺌, []]);
  for (const [이름, b, 영상들] of 경우) {
    const f = aestheticFindings(b, 영상들);
    assert.equal(고칠것수(f), 0, `${이름}: ${레벨(f).join(', ')}`);
    assert.deepEqual(f.filter((x) => 다시맹검지적.includes(x.code)).map((x) => x.code), [], 이름);
    assert.deepEqual(레벨(f), [], 이름);
    assert.equal(aestheticBlock(b, 영상들), null, 이름);
  }
});

test('11-12 스위치는 부를 때마다 읽는다 — 같은 편이 SYNK_미학관문=막음이면 옛 고칠 것, 끄거나 다른 값이면 권고', (t) => {
  권고(t);
  const b = 판(t)('토글');
  assert.equal(관문.막음모드(), false);
  assert.deepEqual(레벨(aestheticFindings(b, [])), ['확인할 것:aesthetic-missing']);
  process.env.SYNK_미학관문 = '막음';
  assert.equal(관문.막음모드(), true);
  assert.deepEqual(레벨(aestheticFindings(b, [])), ['고칠 것:aesthetic-missing']);
  assert.equal(aestheticBlock(b, []), '미학 맹검 없음');
  delete process.env.SYNK_미학관문;
  assert.equal(aestheticBlock(b, []), null);
  process.env.SYNK_미학관문 = '권고';
  assert.equal(aestheticBlock(b, []), null, '「막음」 말고는 모두 권고');
});

test('12-01 제미나이 편집 주전 편: 카본 중복 맹검을 생략하고 타사 눈(GPT · Opus) 기록을 직접 인정한다', (t) => {
  const 편 = 판(t);
  // 권고 모드: 준비.json 편집주전 또는 UTF-8 BOM이 있는 컷표.json 편.편집주전이 gemini이면 기록 없음 경고를 띄우지 않는다
  권고(t);
  const 준비제미나이 = 편('준비제미나이', { 편집주전: 'gemini' });
  assert.equal(관문.제미나이편집인가(준비제미나이), true);
  assert.deepEqual(레벨(aestheticFindings(준비제미나이, [])), []);

  const 컷표제미나이 = 편('컷표제미나이');
  fs.writeFileSync(path.join(컷표제미나이.dir, '컷표.json'), `\uFEFF${JSON.stringify({ 편: { 편집주전: 'Gemini 4 Carbon' } })}`, 'utf8');
  assert.equal(관문.제미나이편집인가(컷표제미나이), true);
  assert.deepEqual(레벨(aestheticFindings(컷표제미나이, [])), []);

  // 콘티 때의 옛 카본 기록(P)이 남아 있어도 타사 눈 기록(S)만 보고 영상 바뀜 경고를 내지 않는다(GA2)
  쓰기(컷표제미나이, 관문.기록이름, { 만든때: 때(-3_600_000), 낱장: [{ 번호: '01', 판정: '기각', 점수: 2, 약점: ['옛 콘티 기각'] }], 빠짐: [] });
  쓰기(컷표제미나이, 관문.대체이름, 대체S([{ 번호: '01', 판정: '기각', 점수: 4, 약점: ['자막 겹침'] }, { 번호: '02', 판정: '그대로 냄', 점수: 8 }]));
  const 권고결과 = aestheticFindings(컷표제미나이, []);
  assert.deepEqual(레벨(권고결과), ['확인할 것:aesthetic-reject']);
  assert.match(권고결과[0].message, /자막 겹침/);

  // 막음 모드: 옛 카본 기록(P)이 있든 없든 타사 기록(S)으로 통과하며, 둘 다 없으면 aesthetic-cross-missing을 낸다
  막음(t);
  // 콘티카본남음: 최종 영상이 있을 때 영상 칸 없는 정지 그림 기록만 있으면 막고(GA4), 영상 기록이 있는 타사 기록이면 통과
  const 콘티카본남음 = 편('콘티카본남음', { 편집주전: 'gemini' });
  const 새최종 = 영상(콘티카본남음, '최종.mp4', -10_000);
  쓰기(콘티카본남음, 관문.기록이름, { 만든때: 때(-3_600_000), 낱장: [{ 번호: '01', 판정: '그대로 냄', 점수: 8 }], 빠짐: [] });
  쓰기(콘티카본남음, 관문.대체이름, { ...대체S(다냄), 만든때: 때(10_000) });
  assert.deepEqual(레벨(aestheticFindings(콘티카본남음, [새최종])), ['고칠 것:aesthetic-stale'], '최종 영상이 있는 편에 정지 그림만 본 대체 기록은 통과시키지 않는다');
  쓰기(콘티카본남음, 관문.대체이름, { ...대체S(다냄), 만든때: 때(10_000), 영상: [{ 파일: '최종.mp4', 이름: '최종.mp4' }] });
  assert.deepEqual(레벨(aestheticFindings(콘티카본남음, [새최종])), [], '콘티 때 카본 기록이 남아 있어도 최종 영상을 본 타사 기록으로 통과');

  assert.deepEqual(레벨(aestheticFindings(준비제미나이, [])), ['고칠 것:aesthetic-cross-missing']);
  assert.equal(aestheticBlock(준비제미나이, []), '타사 미학 맹검 없음');

  쓰기(준비제미나이, 관문.대체이름, 대체S(다냄));
  assert.deepEqual(레벨(aestheticFindings(준비제미나이, [])), []);
  assert.equal(aestheticBlock(준비제미나이, []), null);

  // 제미나이 + GPT 공동 편집본에서는 GPT 대체 맹검을 자기 검수로 거절하고, 답 빠짐 안내도 --눈 opus를 가리킨다(GA4 · GA6 · CA4 · GA11)
  const 공동편집 = 편('공동편집_20261201', { 편집주전: 'gemini' });
  fs.writeFileSync(path.join(공동편집.dir, '컷표.json'), JSON.stringify({ 컨셉: '비주얼', 편: { 편집주전: ['gemini', 'gpt'] } }));
  assert.deepEqual([...관문.편집참여회사들(공동편집)].sort(), ['gemini', 'gpt'], '준비.json의 단일 값이 컷표 공동 편집 기록을 가리지 않는다');
  쓰기(공동편집, 관문.대체이름, 대체S(다냄));
  assert.deepEqual(레벨(aestheticFindings(공동편집, [])), ['고칠 것:aesthetic-eye']);
  쓰기(공동편집, 관문.대체이름, { ...대체S([], { 빠짐: ['01'] }), 눈: 'opus', 적중: null });
  const 빠짐안내 = aestheticFindings(공동편집, []);
  assert.deepEqual(레벨(빠짐안내), ['고칠 것:aesthetic-incomplete']);
  assert.match(빠짐안내[0].message, /--눈 opus/, '공동 편집본의 답 빠짐 안내는 참여사 gpt 대신 opus를 가리킨다');
  쓰기(공동편집, 관문.대체이름, { ...대체S(다냄), 눈: 'opus', 적중: null });
  assert.deepEqual(레벨(aestheticFindings(공동편집, [])), []);

  // GA1 · GA7 · CA1 · CA2: 조사 연결(GPT와 제미나이)도 JS와 Python이 똑같이 읽고, 3사 전원 참여 시 맹검판단으로 확인할 것으로 내려간다
  const 세출처 = 편('세출처_20261201', { 편집주전: 'claude', 맹검판단: '3사 공동 편집본이라 사람 눈으로 확인 완료' });
  쓰기(세출처, '준비.json', { 편집주전: 'claude', 맹검판단: '3사 공동 편집본이라 사람 눈으로 확인 완료' });
  fs.writeFileSync(path.join(세출처.dir, '컷표.json'), `\uFEFF${JSON.stringify({ 컨셉: '비주얼', 편: { 편집주전: 'GPT와 제미나이' } })}`);
  assert.deepEqual([...관문.편집참여회사들(세출처)].sort(), ['claude', 'gemini', 'gpt']);
  assert.deepEqual(레벨(aestheticFindings(세출처, [])), ['확인할 것:aesthetic-cross-missing']);

  // GA7 · CA4: 여러 조합에서 JS 미학관문과 Python 최상급대조의 편집참여회사 산출이 반드시 일치한다(건너뜀 없이 단언)
  const 사전공동 = 편('사전공동_20261201');
  fs.writeFileSync(path.join(사전공동.dir, '컷표.json'), JSON.stringify({ 컨셉: '비주얼' }));
  쓰기(공동편집, '준비.json', { 편집주전: 'gemini' });
  const { spawnSync } = require('node:child_process');
  for (const 대상 of [사전공동, 공동편집, 세출처]) {
    const pyCheck = spawnSync('python', [
      '-I', '-X', 'utf8', '-c',
      'import sys, json; sys.path.insert(0, sys.argv[1]); import 최상급대조 as c; print(json.dumps(sorted(c.편집참여회사(sys.argv[2]))))',
      path.join(__dirname, '..', 'tools'), 대상.dir,
    ], { encoding: 'utf8' });
    assert.equal(pyCheck.status, 0, pyCheck.stderr);
    assert.deepEqual(JSON.parse(pyCheck.stdout.trim()), [...관문.편집참여회사들(대상)].sort());
  }

  // 제미나이 + 클로드 편집 편에서도 Opus 대체 맹검을 일반 규칙으로 거절하고 GPT만 인정한다
  const 클로드공동 = 편('클로드공동_20261201', { 편집주전: ['gemini', 'claude'] });
  쓰기(클로드공동, 관문.대체이름, { ...대체S(다냄), 눈: 'opus', 적중: null });
  assert.deepEqual(레벨(aestheticFindings(클로드공동, [])), ['고칠 것:aesthetic-eye']);
  쓰기(클로드공동, 관문.대체이름, 대체S(다냄));
  assert.deepEqual(레벨(aestheticFindings(클로드공동, [])), []);

  // GA2 · CA3: 클로드 단독 편집 편(편집주전: claude)에서도 카본 막힘 뒤 자기 회사인 Opus 대체 기록은 거절한다
  const 클로드단독 = 편('클로드단독_20261130', { 편집주전: 'claude' });
  쓰기(클로드단독, 관문.기록이름, 막힌P());
  쓰기(클로드단독, 관문.대체이름, { ...대체S(다냄), 눈: 'opus', 적중: null });
  assert.deepEqual(레벨(aestheticFindings(클로드단독, [])), ['고칠 것:aesthetic-eye']);
  쓰기(클로드단독, 관문.대체이름, 대체S(다냄));
  assert.deepEqual(레벨(aestheticFindings(클로드단독, [])), ['확인할 것:aesthetic-substitute']);
});

// ── 12-04 LAB 새 편 기각 컷 1회 조치(12-03 유호님 「전부 진행해줘」) ──
// 편 폴더 날짜 20261204 이후 LAB 편은 기각 컷마다 준비.json 「맹검조치」(고친 내용 또는 그대로 둔 까닭 5자 이상)가 있어야 한다 — 없으면 고칠 것,
// 모두 적었으면 확인할 것(다시 맹검하지 않는다). 그 앞 LAB 편 · 두 브랜드는 11-12 권고 그대로다.
test('12-04 LAB 새 편: 기각 컷 조치가 없으면 고칠 것, 「맹검조치」로 모든 기각 컷을 적으면 확인할 것 · 12-03 이하 · 두 브랜드는 권고 그대로', (t) => {
  권고(t);
  const 편 = 판(t);
  assert.equal(관문.LAB_REJECT_FIX_FROM, '20261204');
  const 기각기록 = { 만든때: 때(60_000), 빠짐: [], 화면: [{ 번호: '01', 컷: '순간@1.80' }, { 번호: '04', 컷: '순간@24.80' }, { 번호: '05', 컷: '순간@29.50' }],
    낱장: [{ 번호: '01', 판정: '기각', 점수: 4, 약점: ['[K8] 상단 검은 판에 장식이 몰림'] }, { 번호: '04', 판정: '기각', 점수: 5, 약점: ['[K46] 유리 반사가 희미'] },
      { 번호: '05', 판정: '고쳐서 냄', 점수: 6, 약점: ['끝 글자 겹침'] }] };
  const 새 = 편('LAB_새편_mn_20261204', { 브랜드: 'LAB' });
  쓰기(새, 관문.기록이름, 기각기록);
  let f = aestheticFindings(새, []);
  assert.deepEqual(레벨(f), ['고칠 것:aesthetic-lab-reject', '확인할 것:aesthetic-fix']);
  assert.match(f[0].message, /기각」 컷 01\(순간@1\.80\) · 04\(순간@24\.80\)에 조치가 없다/);
  assert.match(f[0].message, /「맹검조치」 \{"01": "고친 내용 또는 그대로 둔 까닭", "04": "고친 내용 또는 그대로 둔 까닭"\}/);
  // 12-03 교차 검수 GA1: 예약 큐 · 14시 게시(aestheticBlock)도 올리기 전 검사와 같이 막는다
  assert.equal(aestheticBlock(새, []), '맹검 기각 컷 조치 없음');
  // 하나만 적으면 남은 컷만 고칠 것 · 너무 짧은 글은 조치가 아니다
  새.prep.맹검조치 = { '1': '상단 판을 걷어 뷰파인더만 남기고 다시 렌더', '04': '그대로' };
  f = aestheticFindings(새, []);
  assert.deepEqual(레벨(f), ['고칠 것:aesthetic-lab-reject', '확인할 것:aesthetic-fix']);
  assert.match(f[0].message, /컷 04\(순간@24\.80\)에 조치가 없다/);
  assert.doesNotMatch(f[0].message, /컷 01/);
  // 컷 이름으로 적어도 받는다 — 모두 적으면 확인할 것(조치 글을 붙인다)
  새.prep.맹검조치 = { '01': '상단 판을 걷어 뷰파인더만 남기고 다시 렌더', '순간@24.80': '접사 반사는 펠트 질감이라 그대로 둔다' };
  f = aestheticFindings(새, []);
  assert.deepEqual(레벨(f), ['확인할 것:aesthetic-reject', '확인할 것:aesthetic-fix']);
  assert.match(f[0].message, /「맹검조치」: 01\(순간@1\.80\) 상단 판을 걷어/);
  // 12-04 r3: 「맹검판단」 자유서술은 컷마다 구체적 까닭을 붙였어도 조치로 세지 않는다 — 「맹검조치」 객체만 받는다
  delete 새.prep.맹검조치;
  for (const 글 of ['01 · 04', '01번은 상단 판을 걷어 다시 렌더했다. 04번 접사 반사는 펠트 질감이라 그대로 둔다(4점 지적은 24.07초 프레임)']) {
    새.prep.맹검판단 = 글;
    f = aestheticFindings(새, []);
    assert.deepEqual(레벨(f), ['고칠 것:aesthetic-lab-reject', '확인할 것:aesthetic-fix'], 글);
    assert.match(f[0].message, /「맹검판단」 글은 컷 조치로 세지 않는다/);
  }
  delete 새.prep.맹검판단;
  // 12-03 이하 LAB 편 · 두 브랜드 · 날짜 없는 폴더는 11-12 권고 그대로(조치 없어도 확인할 것)
  for (const [name, 브랜드] of [['LAB_옛편_mn_20261203', 'LAB'], ['synkbrief_새편_20261205', 'synkbrief'], ['yuhobuilds_새편_20261205', 'yuhobuilds'], ['LAB_퀴즈은행', 'LAB']]) {
    const b = 편(name, { 브랜드 });
    쓰기(b, 관문.기록이름, 기각기록);
    assert.deepEqual(레벨(aestheticFindings(b, [])), ['확인할 것:aesthetic-reject', '확인할 것:aesthetic-fix'], name);
  }
  // 기각이 없으면 조치도 묻지 않는다
  const 좋음 = 편('LAB_좋음_mn_20261206', { 브랜드: 'LAB' });
  쓰기(좋음, 관문.기록이름, { 만든때: 때(60_000), 빠짐: [], 낱장: [{ 번호: '01', 판정: '그대로 냄', 점수: 8 }] });
  assert.deepEqual(레벨(aestheticFindings(좋음, [])), []);
});

test('12-04 LAB 새 편: 제미나이 편집 편은 타사 대체 기록(미학맹검_대체.json)의 기각 컷에 같은 조치 규칙을 건다', (t) => {
  권고(t);
  const 편 = 판(t);
  const b = 편('LAB_제미나이_mn_20261205', { 브랜드: 'LAB', 편집주전: 'gemini' });
  // 콘티 때의 옛 카본 기각(01)은 타사 눈 편에서 세지 않는다
  쓰기(b, 관문.기록이름, { 만든때: 때(-3_600_000), 낱장: [{ 번호: '03', 판정: '기각', 점수: 2, 약점: ['옛 콘티 기각'] }], 빠짐: [] });
  쓰기(b, 관문.대체이름, 대체S([{ 번호: '01', 판정: '기각', 점수: 4, 약점: ['자막 겹침'] }, { 번호: '02', 판정: '그대로 냄', 점수: 8 }]));
  let f = aestheticFindings(b, []);
  assert.deepEqual(레벨(f), ['고칠 것:aesthetic-lab-reject']);
  assert.match(f[0].message, /컷 01\(순간@1\.20\)에 조치가 없다/);
  assert.doesNotMatch(f[0].message, /컷 03/);
  b.prep.맹검조치 = { '01': '자막을 말풍선 위로 올려 다시 렌더' };
  f = aestheticFindings(b, []);
  assert.deepEqual(레벨(f), ['확인할 것:aesthetic-reject']);
  assert.match(f[0].message, /GPT 타사 맹검 「기각」 1장.*「맹검조치」: 01\(순간@1\.20\) 자막을 말풍선 위로/);
});

// ── 12-03 교차 검수(lab-quality4) GA1 · GA2 · CA1 · GA3 ──
const 기각둘 = () => ({ 만든때: 때(60_000), 빠짐: [], 화면: [{ 번호: '01', 컷: '순간@1.80' }, { 번호: '03', 컷: '순간@9.00' }],
  낱장: [{ 번호: '01', 판정: '기각', 점수: 4, 약점: ['상단 판'] }, { 번호: '03', 판정: '기각', 점수: 4, 약점: ['반사'] }] });

test('GA1: 권고 모드에서도 12-04 이후 LAB 편의 조치 없는 기각 컷은 aestheticBlock이 막음 까닭을 낸다 — 조치하면 null, 12-03 이하 · 두 브랜드는 null', (t) => {
  권고(t);
  const 편 = 판(t);
  const 새 = 편('LAB_막음_mn_20261204', { 브랜드: 'LAB' });
  쓰기(새, 관문.기록이름, 기각둘());
  assert.equal(aestheticBlock(새, []), '맹검 기각 컷 조치 없음');
  assert.ok(aestheticFindings(새, []).some((f) => f.code === 'aesthetic-lab-reject' && f.level === '고칠 것'));
  새.prep.맹검조치 = { '01': '상단 판을 걷어 다시 렌더', '03': '반사는 질감이라 그대로 둔다' };
  assert.equal(aestheticBlock(새, []), null);
  for (const [name, 브랜드] of [['LAB_옛_mn_20261203', 'LAB'], ['synkbrief_새_20261205', 'synkbrief'], ['yuhobuilds_새_20261205', 'yuhobuilds']]) {
    const b = 편(name, { 브랜드 });
    쓰기(b, 관문.기록이름, 기각둘());
    assert.equal(aestheticBlock(b, []), null, name);
  }
});

test('GA2 · CA1: 「맹검판단」의 날짜 · 소수 · 시각 · 수량 · 날짜 낱말에 붙은 수는 기각 컷 번호로 치지 않는다', (t) => {
  권고(t);
  const 편 = 판(t);
  const 헛글 = [
    '12-03 회의에서 확인했다, 반사는 펠트 질감이라 그대로 둔다',
    '12/03 렌더 판을 그대로 냈다, 큰 문제는 없다고 보았다',
    '3장 모두 다시 보고 그대로 두기로 했다 정말로',
    '3개 컷 모두 다시 보고 그대로 두기로 했다 정말로',
    '3회 다시 돌렸지만 같아서 그대로 둔다 정말로',
    '3일 걸려 고쳤으니 그대로 둔다 정말로 그렇다',
    '3편 연속 같은 지적이라 그대로 둔다 정말로',
    '1.03배 확대해 보았고 그대로 둔다 정말로',
    '03:01 시각에 보고 그대로 둔다 정말로 그렇다',
    '3월 기준 그대로 둔다 정말로 그렇다 그렇다',
    '3시 회의에서 그대로 두기로 했다 정말로',
    '3분 동안 봤는데 그대로 둔다 정말로 그렇다',
  ];
  for (const 글 of 헛글) {
    const b = 편(`LAB_판단_${헛글.indexOf(글)}_mn_20261204`, { 브랜드: 'LAB', 맹검판단: 글 });
    쓰기(b, 관문.기록이름, 기각둘());
    const f = aestheticFindings(b, []);
    assert.equal(f[0].code, 'aesthetic-lab-reject', 글);
    assert.match(f[0].message, /컷 01\(순간@1\.80\) · 03\(순간@9\.00\)에 조치가 없다/, 글);
  }
  // 12-04 r3: 번호 마디가 분명한 글도 「맹검판단」이면 받지 않는다 — 같은 까닭을 「맹검조치」에 컷 키로 적어야 넘는다
  const 참 = 편('LAB_판단참_mn_20261204', { 브랜드: 'LAB', 맹검판단: '01번은 상단 판을 걷어 다시 렌더했다. 03번 반사는 펠트 질감이라 그대로 둔다(12-03 확인)' });
  쓰기(참, 관문.기록이름, 기각둘());
  assert.equal(aestheticFindings(참, [])[0].code, 'aesthetic-lab-reject');
  참.prep.맹검조치 = { '01': '상단 판을 걷어 다시 렌더했다', '03': '반사는 펠트 질감이라 그대로 둔다' };
  assert.equal(aestheticFindings(참, [])[0].code, 'aesthetic-reject');
});

test('GA3: 카본 01과 대체 01이 서로 다른 컷이면 번호 키 「01」 하나로 둘 다 넘기지 않고 구분 키를 따로 받는다 — 번호가 유일하면 「01」 그대로', (t) => {
  권고(t);
  const 편 = 판(t);
  const b = 편('LAB_겹번호_mn_20261204', { 브랜드: 'LAB' });
  쓰기(b, 관문.기록이름, { 만든때: 때(-60_000), 빠짐: [], 화면: [{ 번호: '01', 컷: '순간@10.00' }], 낱장: [{ 번호: '01', 판정: '기각', 점수: 4, 약점: ['카본 지적'] }] });
  쓰기(b, 관문.대체이름, { ...대체S([{ 번호: '01', 판정: '기각', 점수: 4, 약점: ['대체 지적'] }]), 화면: [{ 번호: '01', 컷: '순간@24.80' }] });
  b.prep.맹검조치 = { '01': '상단 판을 걷어 다시 렌더했다' };
  let f = aestheticFindings(b, []);
  assert.equal(f[0].code, 'aesthetic-lab-reject');
  assert.match(f[0].message, /카본 01\(순간@10\.00\) · 대체 01\(순간@24\.80\)에 조치가 없다/);
  assert.match(f[0].message, /구분 키/);
  assert.match(f[0].message, /"순간@10\.00": "고친 내용/);
  assert.equal(aestheticBlock(b, []), '맹검 기각 컷 조치 없음');
  // 하나만 구분 키로 적으면 남은 하나가 고칠 것
  b.prep.맹검조치 = { '01': '상단 판을 걷어 다시 렌더했다', '순간@10.00': '상단 판을 걷어 다시 렌더했다' };
  f = aestheticFindings(b, []);
  assert.match(f[0].message, /대체 01\(순간@24\.80\)에 조치가 없다/);
  assert.doesNotMatch(f[0].message, /카본 01/);
  // 둘 다 구분 키(컷 이름 · 출처 키)로 적으면 확인할 것
  b.prep.맹검조치 = { '순간@10.00': '상단 판을 걷어 다시 렌더했다', '대체:01': '반사는 펠트 질감이라 그대로 둔다' };
  f = aestheticFindings(b, []);
  assert.equal(f[0].code, 'aesthetic-reject');
  assert.equal(f[0].level, '확인할 것');
  assert.equal(aestheticBlock(b, []), null);
  // 「카본:01」 · 「대체:01」도 받는다
  b.prep.맹검조치 = { '카본:01': '상단 판을 걷어 다시 렌더했다', '대체:01': '반사는 펠트 질감이라 그대로 둔다' };
  assert.equal(aestheticFindings(b, [])[0].code, 'aesthetic-reject');
  // 맹검판단의 번호 글 하나로도 둘 다 넘기지 않는다
  b.prep.맹검조치 = {};
  b.prep.맹검판단 = '01번은 상단 판을 걷어 다시 렌더했다';
  assert.equal(aestheticFindings(b, [])[0].code, 'aesthetic-lab-reject');
});

// ── 12-04 r2 교차 검수 GA2 · CA1 · GA3 · GPT 신규 P1 · Claude 신규 P2 ──
test('r2 GA2 · CA1: 「맹검판단」은 명시적 컷 지시 꼴만 번호로 읽는다 — 서수 · 모델명 · 수량 · 날짜는 조치가 아니다', (t) => {
  권고(t);
  const 편 = 판(t);
  const 헛글 = [
    '1차 맹검 기각은 유호님 확인으로 그대로 냄',
    '제미나이 3 프로 대체 맹검도 같은 지적, 그대로 냄',
    '후보 총 3컷을 비교하고 그대로 냈다',
    '12. 03 유호님 확인을 받고 그대로 냈다',
  ];
  for (const [i, 글] of 헛글.entries()) {
    const b = 편(`LAB_r2헛_${i}_mn_20261204`, { 브랜드: 'LAB', 맹검판단: 글 });
    쓰기(b, 관문.기록이름, 기각둘());
    // 01을 따로 적어 두어도 03은 이 글로 넘지 못한다
    b.prep.맹검조치 = { '01': '상단 판을 걷어 다시 렌더했다' };
    const f = aestheticFindings(b, []);
    assert.equal(f[0].code, 'aesthetic-lab-reject', 글);
    assert.match(f[0].message, /컷 03\(순간@9\.00\)에 조치가 없다/, 글);
    // 01도 맹검조치 없이 글만으로는 넘지 못한다
    delete b.prep.맹검조치;
    assert.match(aestheticFindings(b, [])[0].message, /컷 01\(순간@1\.80\) · 03\(순간@9\.00\)에 조치가 없다/, 글);
  }
  // 12-04 r3: 명시적 컷 지시 꼴(「03 장면」 · 「컷 3:」 · 「#03」)이어도 자유서술은 조치가 아니다 — 서수 · 횟수 · 목록 줄 오탐을 원천 차단
  for (const [i, 글] of ['03 장면 전환을 자연스럽게 고쳤다', '03 시선이 어색하지만 그대로 둠', '01번은 상단 판을 걷었다 · 03 장면 전환을 자연스럽게 고쳤다', '컷 3: 반사는 펠트 질감이라 그대로 둔다', '#03 반사는 펠트 질감이라 그대로 둔다'].entries()) {
    const b = 편(`LAB_r2참_${i}_mn_20261204`, { 브랜드: 'LAB', 맹검판단: 글, 맹검조치: { '01': '상단 판을 걷어 다시 렌더했다' } });
    쓰기(b, 관문.기록이름, 기각둘());
    const f = aestheticFindings(b, []);
    assert.equal(f[0].code, 'aesthetic-lab-reject', 글);
    assert.match(f[0].message, /컷 03\(순간@9\.00\)에 조치가 없다/, 글);
  }
});

test('r3 GPT P1 #4 · #5 · #6: 「맹검판단」 자유서술만 있고 「맹검조치」가 없으면 기각 컷 모두 고칠 것', (t) => {
  권고(t);
  const 편 = 판(t);
  const 글들 = ['01번은 얼굴이 선명해 유지했다. 03번 · 01번은 표정이 읽혀 유지했다.', '1차, 3차 맹검 모두 같은 지적이라 그대로 냄', '- 01: 상단 판을 걷었다\n- 03: 반사는 질감이라 둔다', '컷 01 · 컷 03 모두 고쳐 다시 렌더했다'];
  for (const [i, 글] of 글들.entries()) {
    const b = 편(`LAB_r3판단만_${i}_mn_20261204`, { 브랜드: 'LAB', 맹검판단: 글 });
    쓰기(b, 관문.기록이름, 기각둘());
    const f = aestheticFindings(b, []);
    assert.equal(f[0].code, 'aesthetic-lab-reject', 글);
    assert.equal(f[0].level, '고칠 것', 글);
    assert.match(f[0].message, /컷 01\(순간@1\.80\) · 03\(순간@9\.00\)에 조치가 없다/, 글);
    assert.equal(aestheticBlock(b, []), '맹검 기각 컷 조치 없음', 글);
  }
});

test('r2 GA3: 숫자로 끝나는 구분 키 「대체:1」은 「대체:10」의 앞머리에 걸리지 않는다', (t) => {
  권고(t);
  const 편 = 판(t);
  const b = 편('LAB_r2경계_mn_20261204', { 브랜드: 'LAB' });
  쓰기(b, 관문.기록이름, { 만든때: 때(-60_000), 빠짐: [], 화면: [{ 번호: '1', 컷: '순간@10.00' }], 낱장: [{ 번호: '1', 판정: '기각', 점수: 4, 약점: ['카본 지적'] }] });
  쓰기(b, 관문.대체이름, { ...대체S([{ 번호: '1', 판정: '기각', 점수: 4, 약점: ['대체 지적'] }]), 화면: [{ 번호: '1', 컷: '순간@24.80' }] });
  b.prep.맹검조치 = { '순간@10.00': '상단 판을 걷어 다시 렌더했다', '대체:10': '반사는 펠트 질감이라 그대로 둔다' };
  let f = aestheticFindings(b, []);
  assert.equal(f[0].code, 'aesthetic-lab-reject');
  assert.match(f[0].message, /대체 1\(순간@24\.80\)에 조치가 없다/);
  b.prep.맹검조치 = { '순간@10.00': '상단 판을 걷어 다시 렌더했다', '대체:1': '반사는 펠트 질감이라 그대로 둔다' };
  f = aestheticFindings(b, []);
  assert.equal(f[0].code, 'aesthetic-reject');
});

test('r2 GPT 신규 P1 · Claude 신규 P2: 카본 · 대체가 같은 번호 · 같은 컷을 함께 기각하면 한 컷으로 합치고, 이름 없는 겹번호는 순번 키를 낸다', (t) => {
  권고(t);
  const 편 = 판(t);
  // 같은 물리적 컷 — 「01」 하나나 「순간@10.00」 하나로 해소된다
  const 같은 = 편('LAB_r2같은컷_mn_20261204', { 브랜드: 'LAB' });
  쓰기(같은, 관문.기록이름, { 만든때: 때(-60_000), 빠짐: [], 화면: [{ 번호: '01', 컷: '순간@10.00' }], 낱장: [{ 번호: '01', 판정: '기각', 점수: 4, 약점: ['카본 지적'] }] });
  쓰기(같은, 관문.대체이름, { ...대체S([{ 번호: '01', 판정: '기각', 점수: 4, 약점: ['대체 지적'] }]), 화면: [{ 번호: '01', 컷: '순간@10.00' }] });
  let f = aestheticFindings(같은, []);
  assert.equal(f[0].code, 'aesthetic-lab-reject');
  assert.match(f[0].message, /컷 01\(순간@10\.00\)에 조치가 없다/);
  assert.match(f[0].message, /「맹검조치」 \{"01": "고친 내용/);
  assert.doesNotMatch(f[0].message, /구분 키/);
  for (const 키 of ['01', '순간@10.00']) {
    같은.prep.맹검조치 = { [키]: '상단 판을 걷어 다시 렌더했다' };
    f = aestheticFindings(같은, []);
    assert.equal(f[0].code, 'aesthetic-reject', 키);
    assert.equal(aestheticBlock(같은, []), null, 키);
  }
  // 한 기록 안에 같은 번호가 둘인데 컷 이름도 없으면 순번 키로 따로 받는다(표지가 비지 않는다)
  const 이름없음 = 편('LAB_r2순번_mn_20261204', { 브랜드: 'LAB' });
  쓰기(이름없음, 관문.기록이름, { 만든때: 때(60_000), 빠짐: [], 낱장: [{ 번호: '01', 판정: '기각', 점수: 4, 약점: ['가'] }, { 번호: '01', 판정: '기각', 점수: 4, 약점: ['나'] }] });
  f = aestheticFindings(이름없음, []);
  assert.equal(f[0].code, 'aesthetic-lab-reject');
  assert.match(f[0].message, /"카본:01#1": "고친 내용 또는 그대로 둔 까닭", "카본:01#2": "고친 내용/);
  이름없음.prep.맹검조치 = { '01': '상단 판을 걷어 다시 렌더했다' };
  assert.equal(aestheticFindings(이름없음, [])[0].code, 'aesthetic-lab-reject', '번호 하나로 둘 다 넘기지 않는다');
  이름없음.prep.맹검조치 = { '카본:01#1': '상단 판을 걷어 다시 렌더했다', '카본:01#2': '반사는 펠트 질감이라 그대로 둔다' };
  assert.equal(aestheticFindings(이름없음, [])[0].code, 'aesthetic-reject');
});

// ── 12-04 r3 GPT P1 #7: 비어 있지 않은 컷 이름이 같으면 번호가 달라도 한 물리적 컷이다 ──
test('r3 GPT P1 #7: 카본 01(순간@10.00)과 대체 02(순간@10.00)는 한 컷 — 01 · 02 · 순간@10.00 어느 키로도 해소된다', (t) => {
  권고(t);
  const 편 = 판(t);
  const 만들기 = (name) => {
    const b = 편(name, { 브랜드: 'LAB' });
    쓰기(b, 관문.기록이름, { 만든때: 때(-60_000), 빠짐: [], 화면: [{ 번호: '01', 컷: '순간@10.00' }], 낱장: [{ 번호: '01', 판정: '기각', 점수: 4, 약점: ['카본 지적'] }] });
    쓰기(b, 관문.대체이름, { ...대체S([{ 번호: '02', 판정: '기각', 점수: 4, 약점: ['대체 지적'] }]), 화면: [{ 번호: '02', 컷: '순간@10.00' }] });
    return b;
  };
  const b = 만들기('LAB_r3같은이름_mn_20261204');
  let f = aestheticFindings(b, []);
  assert.equal(f[0].code, 'aesthetic-lab-reject');
  assert.match(f[0].message, /컷 01\/02\(순간@10\.00\)에 조치가 없다/, '두 장이 아니라 한 컷으로 센다');
  for (const 키 of ['01', '02', '1', '순간@10.00']) {
    b.prep.맹검조치 = { [키]: '상단 판을 걷어 다시 렌더했다' };
    f = aestheticFindings(b, []);
    assert.equal(f[0].code, 'aesthetic-reject', 키);
    assert.equal(aestheticBlock(b, []), null, 키);
  }
});

test('r3 GPT P1 #7: 합친 컷의 번호가 다른 물리적 컷과 겹치면 그 번호는 빼고 컷 이름 · 출처 키만 받는다', (t) => {
  권고(t);
  const 편 = 판(t);
  const b = 편('LAB_r3겹번호합침_mn_20261204', { 브랜드: 'LAB' });
  // 카본 01=순간@10.00, 카본 02=순간@20.00 · 대체 02=순간@10.00 → 순간@10.00은 01 · 02, 순간@20.00은 02 — 02가 겹친다
  쓰기(b, 관문.기록이름, { 만든때: 때(-60_000), 빠짐: [], 화면: [{ 번호: '01', 컷: '순간@10.00' }, { 번호: '02', 컷: '순간@20.00' }],
    낱장: [{ 번호: '01', 판정: '기각', 점수: 4, 약점: ['가'] }, { 번호: '02', 판정: '기각', 점수: 4, 약점: ['나'] }] });
  쓰기(b, 관문.대체이름, { ...대체S([{ 번호: '02', 판정: '기각', 점수: 4, 약점: ['다'] }]), 화면: [{ 번호: '02', 컷: '순간@10.00' }] });
  b.prep.맹검조치 = { '02': '상단 판을 걷어 다시 렌더했다' };
  let f = aestheticFindings(b, []);
  assert.equal(f[0].code, 'aesthetic-lab-reject', '겹친 번호 02 하나로는 어느 컷도 넘지 못한다');
  b.prep.맹검조치 = { '01': '상단 판을 걷어 다시 렌더했다', '카본:02': '반사는 펠트 질감이라 그대로 둔다' };
  f = aestheticFindings(b, []);
  assert.equal(f[0].code, 'aesthetic-reject', '겹치지 않은 01 · 유일한 출처 키 카본:02');
  b.prep.맹검조치 = { '순간@10.00': '상단 판을 걷어 다시 렌더했다', '순간@20.00': '반사는 펠트 질감이라 그대로 둔다' };
  assert.equal(aestheticFindings(b, [])[0].code, 'aesthetic-reject', '컷 이름으로');
});

// ── 12-04 r4 GPT P1: 겹침이 없어도 출처 키(「카본:01」)로 조치를 받는다 ──
test('r4 GPT P1: 카본 01 단독 기각은 「카본:01」 키로도 해소된다(번호 · 컷 이름과 함께)', (t) => {
  권고(t);
  const 편 = 판(t);
  const b = 편('LAB_r4출처키_mn_20261204', { 브랜드: 'LAB' });
  쓰기(b, 관문.기록이름, { 만든때: 때(-60_000), 빠짐: [], 화면: [{ 번호: '01', 컷: '순간@10.00' }], 낱장: [{ 번호: '01', 판정: '기각', 점수: 4, 약점: ['카본 지적'] }] });
  assert.equal(aestheticFindings(b, [])[0].code, 'aesthetic-lab-reject');
  for (const 키 of ['카본:01', '01', '순간@10.00']) {
    b.prep.맹검조치 = { [키]: '구도를 바꿔 다시 렌더했다' };
    assert.equal(aestheticFindings(b, [])[0].code, 'aesthetic-reject', 키);
    assert.equal(aestheticBlock(b, []), null, 키);
  }
  b.prep.맹검조치 = { '대체:01': '구도를 바꿔 다시 렌더했다' };
  assert.equal(aestheticFindings(b, [])[0].code, 'aesthetic-lab-reject', '다른 출처 키는 아니다');
});
