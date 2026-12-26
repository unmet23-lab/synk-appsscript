#!/usr/bin/env node
'use strict';
/* 미학 맹검. 하는 일은 둘이다.
 *
 * 하나, 견줌. 화면, 발표물, 표지, 영상 한 컷, 매일 올리는 편은 점수를 매기거나 기각하지 않는다. 새 시안을 유호님이 고르신 판 곁에 세우고
 * 어디가 모자란지만 말한다. 하는 법과 까닭은 tools/lib/견줌.js에 있다.
 *   node tools/미학맹검.js --견줌만 <시안 그림 또는 영상>… [--갈래 화면|발표물|표지|컷|편] [--제품 home|pulse|solio|workspace|world|path|calm|print] [--무엇 "<무엇을 만든 것인가>"]
 *   node tools/미학맹검.js --견줌되돌려 [--갈래 화면]        유호님이 이미 고르신 쌍으로 그 눈이 맞힌 비율을 다시 잰다
 *
 * 둘, 광고와 공모전 영상의 맹검(2026-11-08). 내부 검수를 지난 결과물이 유호님께 거듭 돌아와, 만든 사람을 모르는 눈에게 싸 보이는 곳을 짚게 한다.
 * 유호님 「내 피드백도 … 검수, 검토작업에 적용해줬으면 해」(11-08)에 따라 지적과 통과를 모은 표(docs/마케팅/제작양식/광고영상_슬롭점검표.md)를 함께 붙인다.
 * 카본은 엄하게 보니 짚은 곳을 그림과 대조해 사실인 것만 고친다.
 *   node tools/미학맹검.js --영상 <최종.mp4> --순간 <초>[::<설명>] --순간 … --편 <편 폴더> [--의도 "<대본이 일부러 노린 것>"] [--마스코트 몽글|없음]
 *   node tools/미학맹검.js <그림>[::<설명>]… [--무엇 "<모든 그림의 공통 설명>"] [--쌍 <그림>,<그림>]… [--이름 <작업 이름>] [--편 <편 폴더>] [--준비만]
 *   · 순간은 셋 이상이고 앞 3초와 끝 4초 안에서 하나씩 넣는다. 순간마다 앞뒤 1초를 0.25초 간격 여덟 칸 띠로 만든다. 못 채우면 --순간예외 "<까닭>"을 적는다.
 *   · 설명은 「가상 러닝화 광고의 끝 화면」처럼 쓰고 「새 판」이나 「고친」처럼 판정을 흘리지 않는다. 그림은 화면01부터 번호로 바꿔 한 대화에 넉 장까지 보낸다.
 *   · --편을 주면 게시/미학맹검.json에 남는다. 다시 부르면 같은 그림은 지난 판정을 이어받고(--다시모두로 끈다), 이번에 안 본 컷도 옛 판정 그대로 남는다.
 *     컷을 정말 빼려면 --뺌 "<컷 또는 옛 번호>=<까닭>"을 쓴다. 답을 기다리는 사이 영상이 다시 렌더되면 기록하지 않고 멈춘다.
 *   · 눈은 카본(Gemini 웹), GPT, Opus 차례로 쓴다. 카본이 막히면 같은 명령에 --눈 gpt를 붙인다. GPT도 막히면 --눈 opus로 재료를 만들어 하위 에이전트에게
 *     답을 쓰게 하고 --눈 opus --받기 <작업 폴더> --편 <편>으로 받는다. 하위 에이전트도 못 돌면 --눈 opus --막힘 "<첫 줄>" --편 <편>으로 적는다.
 *     대체 눈에게도 카본에게 보인 것과 같은 영상과 순간, 그림을 준다. 편집에 참여한 회사의 눈은 제 결과물을 보지 못한다(tools/lib/자기검수차단.js).
 *   · --매체 영상,SNS,그림을 주면 그 매체에서 나온 지적과 통과만 붙인다.
 *   · --적중시험 <눈가림 폴더> --눈 gpt [--기준 붙임]은 지난 기각 사례로 그 눈의 적중을 재어 tools/lib/맹검눈_적중.json에 적는다.
 *
 * 끝 코드는 0 기각 없음, 1 기각 있음, 2 답을 못 받음, 4 재료만 만듦(--눈 opus). 결과는 <공용 작업본>/.tmp/미학맹검/<이름>/에 남는다(git 밖). */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn, spawnSync } = require('node:child_process');
const { 공용작업본 } = require('./lib/공용작업본.js');
const { 마지막JSON } = require('./lib/그록호출.js');
const 관문 = require('./lib/자기검수차단.js');
const { sha256Hex } = require('./lib/cortex-common.cjs');
const { capturePrivateDecision } = require('./lib/고유학습포집.js');
const 그림눈 = require('./lib/그림눈.js');
const 아스트라영상눈 = require('./lib/아스트라영상눈.js');
const { GPT검수 } = require('./lib/GPT검수모델.js');

const 뿌리 = path.resolve(__dirname, '..');
const 점검표 = path.join(뿌리, 'docs', '마케팅', '제작양식', '광고영상_슬롭점검표.md');
// 11-08 세션 224개에서 모은 지적 C · 통과 P(매체 · 자리 · 범위 주의). 점검표행이 있는 지적은 점검표 표가 정본이라 빼고 붙인다.
const 모음파일 = path.join(뿌리, 'docs', '마케팅', '제작양식', '슬롭점검_모음.json');
const 적중파일 = path.join(뿌리, 'tools', 'lib', '맹검눈_적중.json');
// 그림만 보는 맹검이라 소리는 기본에서 뺀다
const 기본매체 = ['영상', 'SNS', '화면', '그림'];
const 한대화 = 4;
const 판정들 = ['그대로 냄', '고쳐서 냄', '기각'];
const 카본기록키 = '아르곤';
const 눈들 = [카본기록키, 'gpt', 'opus'];
const 지시문한도 = 4250; // 아르곤웹 4,300자 − 작업 표식
// 띠 — 핵심 순간 앞뒤 1초를 0.25초 간격 8칸(0이 그 순간, 빨간 테). 카본은 1초 간격에서 짧은 것을 못 본다(점검표 · 11-08 지시 0.125~0.14초)
const 띠간격 = [-1, -0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75];

/** 마크다운 꾸밈(링크 · 굵게 · 코드)을 걷고 한 줄로. */
const 맨글 = s => String(s || '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/[*`]/g, '').replace(/\s+/g, ' ').trim();
const 자르기 = (s, n) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const KST시각 = (ms = Date.now()) => new Date(ms + 9 * 3600e3).toISOString().slice(0, 19).replace('T', ' ');

const 매체들 = ['영상', 'SNS', '화면', '발표물', '그림', '소리'];
// 화면과 발표물의 점수 심사는 2026-12-24에 견줌으로 바뀌었다. 옛 명령을 그대로 친 세션에게 새 명령을 알려 준다
const 견줌안내 = '화면과 발표물은 점수를 매기지 않고 유호님이 고르신 판과 견준다. node tools/미학맹검.js --견줌만 <그림> --갈래 화면';
const 견줌으로간것 = new Set(['--참고', '--화면영상', '--옛판', '--옛판없음', '--본보기', '--본보기창고', '--본보기없음', '--본보기컨셉', '--시안확인']);
/** 자리 칸 앞의 매체(「SNS · 카드 글자」)를 떼어 낸다. 없으면 영상 — 11-08 전 줄은 모두 광고 영상에서 나온 지적이다. */
function 매체가르기(자리) {
  const m = /^(영상|SNS|화면|발표물|그림|소리)\s*·\s*(.+)$/.exec(자리);
  return m ? { 매체: m[1], 자리: m[2] } : { 매체: '영상', 자리 };
}

/** 점검표의 지적 줄(| 번호 | 자리 | 유호님 말씀 | 이렇게 본다 | 대신 |)을 읽는다. */
function 기준읽기(글) {
  const 줄들 = [];
  for (const 줄 of String(글).split(/\r?\n/)) {
    const m = /^\|\s*(\d+)\s*\|(.*)\|\s*$/.exec(줄);
    if (!m) continue;
    const 칸 = m[2].split('|').map(맨글);
    if (칸.length < 3) continue;
    줄들.push({ 번호: Number(m[1]), ...매체가르기(칸[0]), 말씀: 칸[1], 본다: 칸[2], 대신: 칸[3] || '' });
  }
  return 줄들;
}

/** 점검표 「통과한 판」 줄(| G번호 | 자리 | 유호님 말씀 | 무엇이 좋았나 |)을 읽는다 — 유호님이 고르거나 만족하신 판. */
function 통과읽기(글) {
  const 줄들 = [];
  for (const 줄 of String(글).split(/\r?\n/)) {
    const m = /^\|\s*G(\d+)\s*\|(.*)\|\s*$/.exec(줄);
    if (!m) continue;
    const 칸 = m[2].split('|').map(맨글);
    if (칸.length < 3) continue;
    줄들.push({ 번호: Number(m[1]), ...매체가르기(칸[0]), 말씀: 칸[1], 좋았나: 칸[2] });
  }
  return 줄들;
}

/** 모음 JSON(지적 · 통과)을 읽어 매체로 고른다. 점검표행이 있는 지적 · 통과는 점검표 표 줄로 이미 붙으니 뺀다. */
function 모음읽기(글, 매체들 = 기본매체) {
  let j = null; try { j = JSON.parse(글); } catch { return { 지적: [], 통과: [] }; }
  const 고르기 = xs => (Array.isArray(xs) ? xs : []).filter(x => x && 매체들.includes(x.매체) && x.점검표행 == null && x.질문)
    .map(x => ({ id: String(x.id), 매체: x.매체, 자리: 맨글(x.자리), 질문: 맨글(x.질문), 말씀: 맨글(x.말씀), 범위: 맨글(x['범위 주의'] || '') }));
  return { 지적: 고르기(j?.지적), 통과: 고르기(j?.통과) };
}

/** 카본에게 붙일 기준 글(글 파일). 지적은 K<n> · C<번호>, 통과한 판은 G<n> · P<번호>로 답에 붙이게 한다. */
function 기준글(줄들, 통과 = [], 모음 = { 지적: [], 통과: [] }) {
  return [
    '# 이 회사 대표가 실제 결과물에 한 말 — 지적과 통과한 판',
    '',
    '읽는 법: 대괄호 안은 [매체 · 자리]다. 그 말은 그 매체 · 그 자리에서 나온 것이니, 지금 보는 화면이 같은 매체 · 같은 자리일 때만 근거로 쓴다. 재료나 기법(예: 펠트 · 3D · 명조) 자체를 금지한 말로 넓혀 읽지 않는다 — 같은 재료로 대표가 고른 판이 아래 「통과한 판」에 있다.',
    '',
    '## 지적 — 걸리면 약점 앞에 [K번호] · [C번호]',
    ...줄들.map(r => `K${r.번호} [${r.매체} · ${r.자리}] ${자르기(r.본다, 240)} / 말씀: ${자르기(r.말씀, 110)}`),
    ...모음.지적.map(r => `${r.id} [${r.매체} · ${자르기(r.자리, 60)}] ${자르기(r.질문, 220)} / 말씀: ${자르기(r.말씀, 90)}${r.범위 ? ` (범위 주의: ${자르기(r.범위, 120)})` : ''}`),
    '',
    '## 통과한 판 — 대표가 고르거나 만족한 것. 같은 쪽이면 강점에 [G번호]',
    ...(통과.length || 모음.통과.length ? [
      ...통과.map(r => `G${r.번호} [${r.매체} · ${r.자리}] ${자르기(r.좋았나, 200)} / 말씀: ${자르기(r.말씀, 90)}`),
      ...모음.통과.map(r => `${r.id} [${r.매체} · ${자르기(r.자리, 60)}] ${자르기(r.질문, 200)} / 말씀: ${자르기(r.말씀, 80)}${r.범위 ? ` (범위 주의: ${자르기(r.범위, 100)})` : ''}`),
    ] : ['(아직 없음)']),
    '',
  ].join('\n');
}

function 눈풀기(v) {
  // 11-11부터 Gemini 눈의 보이는 이름은 「카본」(웹 「카본 높음」) — 기록 키는 옛 이름 「아르곤」 그대로라 여기서 바꿔 받는다.
  const 눈 = String(v || '').trim().toLowerCase().replace(/^(?:argon|carbon|카본)$/, 카본기록키);
  if (관문.뺀눈[눈]) throw new Error(`--눈 ${v}: ${관문.뺀눈[눈]} — 시각 대체는 GPT → Opus`);
  if (!눈들.includes(눈)) throw new Error(`--눈은 카본 · gpt · opus 가운데 하나(대체 순서 카본 → gpt → opus)`);
  return 눈;
}

function 인자(argv) {
  const o = { 그림: [], 쌍: [], 무엇: '', 이름: null, 준비만: false, 편: null, 매체: [...기본매체], 영상: null, 순간: [], 의도: '', 마스코트: null, 눈: 카본기록키, 다시모두: false, 받기: null, 막힘: null, 적중시험: null, 기준: null, 뺌: [], 순간예외: null, 정지만: false };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (견줌으로간것.has(a)) throw new Error(견줌안내);
    else if (a === '--무엇') o.무엇 = argv[++i] || '';
    else if (a === '--쌍') o.쌍.push(String(argv[++i] || '').split(',').map(s => s.trim()).filter(Boolean));
    else if (a === '--이름') o.이름 = argv[++i];
    else if (a === '--준비만') o.준비만 = true;
    else if (a === '--편') o.편 = argv[++i] || null;
    else if (a === '--매체') {
      o.매체 = String(argv[++i] || '').split(',').map(s => s.trim()).filter(Boolean);
      if (!o.매체.length || o.매체.some(m => !매체들.includes(m))) throw new Error(`--매체는 ${매체들.join('·')} 가운데(쉼표로 여럿)`);
      if (o.매체.includes('화면') || o.매체.includes('발표물')) throw new Error(견줌안내);
    }
    else if (a === '--영상') o.영상 = argv[++i] || null;
    else if (a === '--순간') {
      const [초글, ...설명] = String(argv[++i] || '').split('::');
      const 초 = Number(초글);
      if (!초글 || !Number.isFinite(초) || 초 < 0) throw new Error(`--순간은 0 이상 초(소수 가능)[::설명]: ${초글}`);
      o.순간.push({ 초, 설명: 설명.join('::') });
    }
    else if (a === '--의도') o.의도 = 맨글(argv[++i] || '');
    else if (a === '--마스코트') { o.마스코트 = String(argv[++i] || ''); if (!['몽글', '없음'].includes(o.마스코트)) throw new Error('--마스코트는 몽글 · 없음'); }
    else if (a === '--눈') o.눈 = 눈풀기(argv[++i]);
    else if (a === '--정지만') o.정지만 = true;
    else if (a === '--다시모두') o.다시모두 = true;
    else if (a === '--받기') o.받기 = argv[++i] || null;
    else if (a === '--막힘') o.막힘 = 맨글(argv[++i] || '');
    else if (a === '--적중시험') o.적중시험 = argv[++i] || null;
    else if (a === '--기준') { const v = argv[++i]; if (!['붙임', '없음'].includes(v)) throw new Error('--기준은 붙임 · 없음'); o.기준 = v === '붙임'; }
    else if (a === '--뺌') {
      const 글 = String(argv[++i] || ''), 자리 = 글.indexOf('=');
      const 대상 = 자리 > 0 ? 글.slice(0, 자리).trim() : '', 까닭 = 자리 > 0 ? 맨글(글.slice(자리 + 1)) : '';
      if (!대상 || !까닭) throw new Error(`--뺌은 "<옛 번호 또는 컷>=<까닭>"(지난 기록의 화면을 이번 기록에서 빼는 까닭): ${글}`);
      o.뺌.push({ 대상, 까닭: 자르기(까닭, 200) });
    }
    else if (a === '--순간예외') { o.순간예외 = 맨글(argv[++i] || ''); if (!o.순간예외) throw new Error('--순간예외는 까닭 글과 함께(순간 셋 · 첫 장면 · 끝 장면을 못 채우는 까닭)'); o.순간예외 = 자르기(o.순간예외, 200); }
    else if (a.startsWith('--')) throw new Error(`모르는 인자: ${a}`);
    else { const [파일, ...설명] = a.split('::'); o.그림.push({ 파일, 설명: 설명.join('::') }); }
  }
  if (o.순간.length && !o.영상) throw new Error('--순간은 --영상과 함께 준다(띠를 그 영상에서 뽑는다)');
  if (o.순간예외 && !o.영상) throw new Error('--순간예외는 --영상과 함께');
  const 순간열쇠 = o.순간.map(m => m.초.toFixed(2));
  const 겹 = 순간열쇠.filter((k, i) => 순간열쇠.indexOf(k) !== i);
  if (겹.length) throw new Error(`--순간이 겹친다(같은 컷): ${[...new Set(겹)].join(', ')}초`);
  if (o.뺌.length && !o.편) throw new Error('--뺌은 --편 <편 폴더>와 함께(그 편의 지난 기록에서 뺀다)');
  if ((o.받기 || o.막힘) && o.눈 !== 'opus') throw new Error('--받기 · --막힘은 --눈 opus와 함께(하위 에이전트 결과를 받는다)');
  if (o.받기 && o.막힘) throw new Error('--받기와 --막힘은 따로');
  if ((o.받기 || o.막힘) && !o.편) throw new Error('--받기 · --막힘은 --편 <편 폴더>와 함께(대체 결과를 그 편에 남긴다)');
  if (o.적중시험) { if (o.눈 === 카본기록키) o.눈 = 'gpt'; if (o.눈 !== 'gpt') throw new Error('--적중시험은 도구가 직접 부르는 눈(--눈 gpt)만 — Opus는 세션이 재료로 잰다'); return o; }
  if (!o.그림.length && !o.순간.length && !o.받기 && !o.막힘) throw new Error('그림이 없다 — node tools/미학맹검.js <그림>[::<설명>] … 또는 --영상 <최종.mp4> --순간 <초> …');
  for (const p of o.쌍) if (p.length !== 2) throw new Error(`--쌍은 그림 둘(쉼표): ${p.join(',')}`);
  if (o.의도.length > 200) o.의도 = 자르기(o.의도, 200);
  return o;
}

/** 공개 저장소에 남길 경로 —이 작업본 · 공용 작업본 안이면 그 안의 상대 경로, 밖(스크래치 · 임시 폴더)이면 파일 이름만. 이 PC 사용자 폴더 경로를 올리지 않는다(11-08). */
function 저장소경로(p, 바탕들 = [뿌리, 공용작업본(뿌리)]) {
  const 글 = String(p || '');
  // 윈도 드라이브 경로는 어느 OS에서든 절대 경로다 — 리눅스 CI의 path.resolve는 상대로 풀어 저장소 안으로 본다(11-08 master syntax-check 빨강)
  if (path.sep === '/' && /^[A-Za-z]:[\\/]/.test(글)) return 글.split(/[\\/]/).pop();
  const 절대 = path.resolve(글);
  for (const 바탕 of 바탕들) {
    const r = path.relative(path.resolve(바탕), 절대);
    if (r && !r.startsWith('..') && !path.isAbsolute(r)) return r.split(path.sep).join('/');
  }
  return path.basename(절대);
}

/**
 * 쌍으로 이어진 번호를 한 덩이로 묶는다(GPT 6.2 2차 GA4) — A–B · B–C처럼 이어진 쌍은 [A, B, C] 한 덩이(연결 요소)라 한 대화에 든다.
 * 덩이는 쌍에 처음 나온 차례, 그다음 쌍 없는 번호 차례. 한 대화보다 큰 덩이만 크기마다 자르고, 그때 갈라진 쌍은 「빠진쌍」에 적는다(숨기지 않는다).
 * → { 덩이들: [[번호…]], 빠진쌍: [[a, b]] }
 */
function 쌍덩이(번호들, 쌍들, 크기 = 한대화) {
  const 안 = new Set(번호들), 부모 = new Map(번호들.map(x => [x, x]));
  const 찾기 = (x) => { while (부모.get(x) !== x) { 부모.set(x, 부모.get(부모.get(x))); x = 부모.get(x); } return x; };
  const 쓴쌍 = 쌍들.filter(([a, b]) => a !== b && 안.has(a) && 안.has(b));
  for (const [a, b] of 쓴쌍) { const ra = 찾기(a), rb = 찾기(b); if (ra !== rb) 부모.set(rb, ra); }
  const 모임 = new Map();
  for (const x of new Set([...쓴쌍.flat(), ...번호들])) { const r = 찾기(x); if (!모임.has(r)) 모임.set(r, []); 모임.get(r).push(x); }
  const 덩이들 = [];
  for (const d of 모임.values()) {
    if (d.length <= 크기) { 덩이들.push(d); continue; }
    for (let i = 0; i < d.length; i += 크기) 덩이들.push(d.slice(i, i + 크기));
  }
  const 빠진쌍 = 쓴쌍.filter(([a, b]) => !덩이들.some(d => d.includes(a) && d.includes(b)));
  return { 덩이들, 빠진쌍 };
}

/** 안내 명령에 붙일 값 — 빈칸 · 따옴표 · 셸 특수 문자가 있으면 큰따옴표로 감싸 그대로 붙여 넣어도 돌게 한다(GA9) */
function 인용(값) {
  const s = String(값 ?? '');
  if (s && !/[\s"'`$&|;<>()^%!*?[\]{}#~,]/.test(s)) return s;
  // 윈도 경로의 역빗금은 그대로 둔다(PowerShell · cmd의 큰따옴표 안에서 역빗금은 글자다). 큰따옴표 안에서도 풀리는 글자($ · ` · ")가 있으면 작은따옴표로
  if (!/["`$]/.test(s)) return `"${s}"`;
  return `'${s.replace(/'/g, "'\\''")}'`;
}

/** 그림을 한 대화 4장 안으로 나눈다. 쌍으로 이어진 그림(연결 요소)은 같은 대화에 둔다(GA4). */
function 묶음나누기(번호들, 쌍들, 크기 = 한대화) {
  const 묶음 = [];
  const 넣기 = 덩이 => {
    let 자리 = 묶음.find(b => b.length + 덩이.length <= 크기);
    if (!자리) { 자리 = []; 묶음.push(자리); }
    자리.push(...덩이);
  };
  for (const d of 쌍덩이(번호들, 쌍들, 크기).덩이들) 넣기(d);
  return 쌍묶음더하기(묶음, 번호들, 쌍들);
}
/**
 * 한 대화보다 큰 이어진 쌍 덩이를 자르다 갈라진 쌍은 그 두 장만 담은 쌍 전용 대화를 더해 실제로 묻는다(GPT 6.2 3차 GA4) —
 * 두 장은 언제나 한 대화(4장)에 들어 요청한 쌍이 질문에서 빠지지 않는다. 두 장은 앞 대화에도 들어 낱장 판정은 앞 대화의 것을 쓴다(답모으기).
 */
function 쌍묶음더하기(묶음, 번호들, 쌍들) {
  for (const [a, b] of 빠진쌍찾기(묶음, 번호들, 쌍들)) if (!묶음.some(m => m.includes(a) && m.includes(b))) 묶음.push([a, b]);
  return 묶음;
}
const 빠진쌍찾기 = (묶음, 번호들, 쌍들) => 쌍들.filter(([a, b]) => 번호들.includes(a) && 번호들.includes(b) && !묶음.some(m => m.includes(a) && m.includes(b)));

/** 카본(또는 대체 눈)에게 줄 지시문. 선택: 기준(유호님_기준 글 파일을 붙였나 — 11-08 적중시험은 맨 지시문), 의도(대본 의도 한 줄). */
function 지시문(화면들, 쌍들, { 기준 = true, 의도 = '' } = {}) {
  const 쌍글 = 쌍들.length ? `\n그다음 아래 쌍은 같은 자리에 쓸 두 판이다. 쌍마다 더 나은 쪽 하나를 고르고 한 줄 까닭을 적어라.\n쌍: ${쌍들.map(([a, b]) => `(${a}, ${b})`).join(' · ')}\n` : '\n이번에는 쌍이 없다 — "쌍"은 빈 배열로.\n';
  const 띠 = 화면들.some(h => h.종류 === '띠'), 마스코트 = 화면들.some(h => h.종류 === '마스코트');
  return [
    '너는 세계 최고 수준 광고 에이전시의 크리에이티브 디렉터다. 이 회사 대표의 기준은 이렇다: 「모든 화면이 곧 포트폴리오다. 한 부분이라도 AI 슬롭(흔한 AI 생성물 티) · 촌스러움 · 초보 디자이너 티가 나면 기각하고 다시 만든다.」 비교 기준은 지금 가장 트렌디한 최상위 브랜드 · 에이전시 작업이다.',
    ...(기준 ? ['', '붙인 글 파일 「유호님_기준」은 이 대표가 실제 결과물에 한 지적(K)과 고른 판(G)이다. 지적은 [매체 · 자리]가 지금 화면과 같을 때만 근거로 쓰고 재료 · 기법 자체의 금지로 넓혀 읽지 마라. 걸리는 줄이 있으면 약점 앞에 [K번호] · [C번호], 고른 판과 같은 쪽이면 강점에 [G번호] · [P번호]를 붙여라. 목록에 없어도 싸 보이는 곳은 적는다.'] : []),
    ...(의도 ? ['', `이 편이 일부러 노린 것(대본 의도 — 결함이 아니다): ${의도.replace(/[.!?。]\s*$/, '')}. 의도한 엉뚱함 · 웃음 자리는 짚지 말고, 의도와 상관없이 싸 보이는 곳과 물리가 틀린 곳(떠 있는 물건 · 손 없이 움직이는 물건 · 실사 섞임 · 뭉개진 물건)만 짚어라.`] : []),
    ...(띠 ? ['', '「띠」 화면은 한 핵심 순간의 앞뒤 1초를 0.25초 간격으로 찍은 8칸이다(칸 위 숫자는 그 순간과의 초 차이, 빨간 테가 그 순간). 한 칸이 아니라 흐름으로 보고, 움직이는 동안만 보이는 문제(잠깐 뜨는 물건 · 손 없이 움직이는 물건 · 깜박임 · 늦게 뜨는 글자)도 짚어라. 앞뒤 칸에 이미 나온 것을 「없다」고 하지 마라.'] : []),
    ...(마스코트 ? ['', '「마스코트 대조」 화면의 REF 줄은 정본(생김새 기준)일 뿐 판정하지 않는다 — 장면 칸의 펠트 마스코트가 정본 · 서로와 다른 곳(색 · 털결 · 눈 · 비율 · 크기)만 약점으로 적어라.'] : []),
    '',
    `아래 화면 ${화면들.length}장을 하나씩 따로 판정해라(서로 비교하지 말고 한 장씩). 화면마다:`,
    '- 판정: 「그대로 냄」 · 「고쳐서 냄」 · 「기각」 중 하나',
    '- 점수: 1~10(10 = 최상위 에이전시 포트폴리오에 바로 넣음)',
    '- 약점: 싸 보이거나 AI 슬롭 · 촌스러움 · 초보 티가 나는 곳 셋 이하 — 화면의 어디가, 왜',
    '- 강점: 가장 강한 점 하나',
    쌍글,
    '화면 목록(붙인 파일 이름이 화면 번호다)',
    ...화면들.map(h => `- ${h.번호}: ${h.설명 || '(설명 없음)'}`),
    '',
    '답은 JSON 한 덩이만, 앞뒤 설명 없이:',
    '{"낱장":[{"번호":"01","판정":"그대로 냄|고쳐서 냄|기각","점수":0,"약점":["[K번호] …"],"강점":"…"}],"쌍":[{"쌍":"01-02","고름":"01|02","까닭":"…"}]}',
  ].join('\n');
}

/**
 * 묶음 답들을 합치고 판정 꼴을 거른다. 묶음번호들(답들과 같은 차례 — 묶음마다 그 대화에 보낸 화면 번호)을 주면 답마다 그 묶음의 번호만 받는다
 * (11-11 P1-4 ⓖ — 묶음 1의 답이 묶음 2 번호를 적거나, 묶음 2의 눈이 번호를 01부터 다시 매겨 묶음 1 판정을 덮던 것). 버린 줄은 「묶음밖」에.
 */
/** 쌍 답의 「쌍」 글을 서로 다른 화면 번호 정확히 둘로 푼다 — 아니면 null(GPT 6.2 3차 GA7 · GA8: 01-02-03은 쌍이 아니다) */
function 쌍번호풀기(쌍) {
  const 찾은번호 = String(쌍 ?? '').split('-').map(n => n.trim()).filter(Boolean);
  if (찾은번호.length !== 2 || !찾은번호.every(n => /^\d{1,3}$/.test(n))) return null;
  const [a, b] = 찾은번호.map(n => n.padStart(2, '0'));
  return a !== b ? [a, b] : null;
}

function 답모으기(답들, 번호들, 묶음번호들 = null) {
  const 낱장 = new Map(), 낱장출처 = new Map(), 쌍 = [], 묶음밖 = [];
  답들.forEach((j, i) => {
    if (!j) return;
    const 그묶음 = Array.isArray(묶음번호들?.[i]) ? new Set(묶음번호들[i].map(String)) : null;
    for (const x of Array.isArray(j.낱장) ? j.낱장 : []) {
      const 번호 = String(x?.번호 ?? '').padStart(2, '0');
      if (그묶음 && !그묶음.has(번호)) { 묶음밖.push({ 묶음: i + 1, 번호 }); continue; }
      if (!번호들.includes(번호) || !판정들.includes(x?.판정)) continue;
      // 쌍 전용 대화(GA4 r3)에 다시 든 화면 — 앞 대화에서 이미 받은 낱장 판정을 덮지 않는다
      if (그묶음 && 낱장.has(번호) && 낱장출처.get(번호) !== i) continue;
      낱장출처.set(번호, i);
      const 약점 = (Array.isArray(x.약점) ? x.약점 : []).map(맨글).filter(Boolean).slice(0, 5);
      낱장.set(번호, { 번호, 판정: x.판정, 점수: Number.isFinite(x.점수) ? x.점수 : null, 약점, 강점: 맨글(x.강점) });
    }
    for (const p of Array.isArray(j.쌍) ? j.쌍 : []) {
      if (!p?.쌍 || !p?.고름) continue;
      // 쌍은 서로 다른 화면 번호 정확히 둘이다 — 01-02-03처럼 셋 이상이거나 같은 번호 둘이면 버린다(GPT 6.2 3차 GA7 · GA8)
      if (!쌍번호풀기(p.쌍)) continue;
      if (그묶음 && !String(p.쌍).split('-').every(n => 그묶음.has(n.trim().padStart(2, '0')))) { 묶음밖.push({ 묶음: i + 1, 쌍: String(p.쌍) }); continue; }
      쌍.push({ 쌍: String(p.쌍), 고름: String(p.고름), 까닭: 맨글(p.까닭) });
    }
  });
  const 빠짐 = 번호들.filter(n => !낱장.has(n));
  return { 낱장: 번호들.filter(n => 낱장.has(n)).map(n => 낱장.get(n)), 쌍, 빠짐, ...(묶음밖.length ? { 묶음밖 } : {}) };
}

const 끝코드 = 모음 => (모음.빠짐.length ? 2 : 모음.낱장.some(x => x.판정 === '기각') ? 1 : 0);

const 눈머리 = { 아르곤: '카본(Gemini 웹 「카본 높음」)', gpt: 'GPT(구독 Codex)', opus: 'Claude Opus(하위 에이전트)' };
function 결과글(이름, 화면들, 모음, { 눈 = 카본기록키, 막힘 = [], 뺌 = [], 반복약점 = [], 빠진쌍 = [] } = {}) {
  const 원래 = new Map(화면들.map(h => [h.번호, h]));
  const 표시 = (x) => `${x.이어받음 ? ' (지난 판정)' : ''}${x.안봄 ? ' (이번에 안 봄)' : ''}${x.눈 && x.눈 !== 눈 ? ` (${눈머리[x.눈] || x.눈})` : ''}`;
  const 줄 = [`# 미학 맹검 · ${이름}`, '', `${눈머리[눈] || 눈} · 유호님 기준 표 붙임 · ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC`, '',
    ...(반복약점.length ? [`**⚠ 같은 약점이 판을 넘어 이어 나왔다 ${반복약점.length}건** — 고친 판이나 짜임이 다른 판을 견준 뒤에 보인다`, ...반복약점.map(r => `- ${r.꼴 === '점검표' ? `[${r.열쇠}]` : `「${(r.겹친말 || []).join(' · ')}」`} ${r.판수}판 이어짐 — 지난 ${(r.지난 || []).join(', ')}: ${r.지난글 || ''} / 이번 ${(r.이번 || []).join(', ')}: ${r.글 || ''}`), ''] : []),
    ...(빠진쌍.length ? [`**⚠ 답을 못 받은 쌍 ${빠진쌍.join(', ')}** — 요청한 쌍의 유효한 답이 없다(쌍 답이 비었거나 고름이 두 번호 밖이었다). 그 쌍을 다시 묻는다`, ''] : []),
    '| 화면 | 원래 파일 | 판정 | 점수 | 약점 | 강점 |', '|---|---|---|---|---|---|'];
  for (const x of 모음.낱장) 줄.push(`| ${x.번호}${표시(x)} | ${path.basename(원래.get(x.번호)?.파일 || '')} | ${x.판정} | ${x.점수 ?? '—'} | ${(x.약점 || []).join('<br>').replace(/\|/g, '/')} | ${String(x.강점 || '').replace(/\|/g, '/')} |`);
  if (모음.쌍.length) { 줄.push('', '쌍', ...모음.쌍.map(p => `- ${p.쌍} → ${p.고름}: ${p.까닭}`)); }
  const 안본빠짐 = 모음.빠짐.filter(n => 원래.get(n)?.안봄);
  if (모음.빠짐.length) 줄.push('', `**답을 못 받은 화면: ${모음.빠짐.join(', ')}**${안본빠짐.length ? `(${안본빠짐.join(', ')}은 지난 기록에서 답 없던 화면 — 이번에 안 봄)` : ''} — 통과로 치지 않는다. \`node tools/아르곤웹.js 읽기 <작업 파일>\`로 받거나 다시 맹검한다. 막혔으면 대체 눈(--눈 gpt → --눈 opus).`);
  const 안본 = [...원래.values()].filter(h => h.안봄);
  if (안본.length) 줄.push('', `이번에 안 본 화면(지난 기록에 있고 이번 목록에 같은 컷이 없다 — 옛 판정 그대로 남김, 빼려면 --뺌 "<컷>=<까닭>"): ${안본.map(h => `${h.번호} ${h.컷 || ''}`.trim()).join(' · ')}`);
  if (뺌.length) 줄.push('', '뺀 컷', ...뺌.map(x => `- ${x.컷 || x.번호}(옛 ${x.판정 || '답 없음'}${x.점수 != null ? ` ${x.점수}점` : ''}): ${x.까닭}`));
  if (막힘.length) 줄.push('', '막힘', ...막힘.map(m => `- 묶음 ${m.묶음}(${(m.화면 || []).join(', ')}): ${m.꼴}${m.보낸때 ? ` · 보낸 때 ${m.보낸때}` : ''}${m.끈때 ? ` · 끈 때 ${m.끈때}` : ''}${m.첫줄 ? ` · 「${m.첫줄}」` : ''}${m.안봄 ? ' (지난 기록)' : ''}`));
  return 줄.join('\n') + '\n';
}

/* ── 띠 · 마스코트 대조 ───────────────────────────────────────────────── */

/** 핵심 순간 하나의 8칸 프레임 번호(0부터) — 영상 밖은 처음 · 끝 프레임으로 붙인다. */
function 띠프레임(초, fps, 길이) {
  const 끝 = Math.max(0, Math.ceil(길이 * fps) - 1);
  return 띠간격.map(d => Math.min(끝, Math.max(0, Math.round((초 + d) * fps + 1e-6))));
}
/** 칸 이름 — 그 순간은 「3.20s」, 나머지는 실제 뽑힌 프레임과 그 순간의 초 차이(+0.25 · -1.00). */
function 띠이름(초, 프레임들, fps) {
  return 프레임들.map((n, i) => (띠간격[i] === 0 ? `${초.toFixed(2)}s` : (() => { const d = n / fps - 초; return `${d >= 0 ? '+' : '-'}${Math.abs(d).toFixed(2)}`; })()));
}

/** 마스코트 대조 필터 — 위 줄 정본 시트(REF), 아래 줄 장면들. */
function 대조필터(장면수, 이름들, 글꼴파일 = 그림눈.글꼴()) {
  const 글 = (t) => (글꼴파일 ? `,drawtext=fontfile='${String(글꼴파일).replace(/\\/g, '/').replace(/:/g, '\\:')}':text='${String(t).replace(/[':\\]/g, '')}':x=12:y=12:fontsize=40:fontcolor=white:box=1:boxcolor=black@0.65:boxborderw=10` : '');
  const 줄 = [`[0:v]format=rgb24${글('REF')},pad=iw+16:ih+16:8:8:color=0x2F6BFF[r]`];
  for (let i = 0; i < 장면수; i += 1) 줄.push(`[${i + 1}:v]format=rgb24${글(이름들[i] || `S${i + 1}`)},pad=iw+16:ih+16:8:8:color=white[s${i}]`);
  const 자리 = ['0_0', ...Array.from({ length: 장면수 }, (_, i) => `${i ? Array.from({ length: i }, (__, k) => `w${k + 1}`).join('+') : '0'}_h0`)];
  줄.push(`[r]${Array.from({ length: 장면수 }, (_, i) => `[s${i}]`).join('')}xstack=inputs=${장면수 + 1}:layout=${자리.join('|')}:fill=white[out]`);
  return 줄.join(';');
}

/** --영상 · --순간에서 띠 · 마스코트 대조 그림을 만든다 → 화면 후보(파일 · 컷 · 설명 · 종류). */
function 띠화면만들기(o, 폴더, 손 = {}) {
  const 실행 = 손.ffmpeg || 그림눈.ffmpeg돌리기;
  const 정보 = (손.영상정보 || 그림눈.영상정보)(o.영상);
  const 띠들 = o.순간.map((m, k) => ({ ...m, k: k + 1, 프레임: 띠프레임(m.초, 정보.fps, 정보.길이) }));
  const 뽑은 = 그림눈.프레임뽑기(o.영상, 띠들.flatMap(d => d.프레임), path.join(폴더, '프레임'), { 폭: 432, 실행 });
  const 후보 = 띠들.map(d => {
    const 파일 = path.join(폴더, `띠_${d.k}.jpg`);
    그림눈.띠만들기(d.프레임.map(n => 뽑은.get(n)), 파일, { 열: 4, 이름들: 띠이름(d.초, d.프레임, 정보.fps), 강조: 띠간격.indexOf(0), 실행 });
    const 앞 = o.무엇 ? `${o.무엇} — ` : '';
    return { 파일, 컷: `순간@${d.초.toFixed(2)}`, 종류: '띠', 순간초: d.초, 설명: `${앞}핵심 순간 ${d.k}(${d.초.toFixed(2)}초) 띠${d.설명 ? ` — ${d.설명}` : ''}` };
  });
  const 마스코트 = o.마스코트 || (/LAB_/.test(`${o.편 || ''} ${o.영상 || ''}`) ? '몽글' : '없음');
  if (마스코트 === '몽글' && 띠들.length) {
    const 큰 = 그림눈.프레임뽑기(o.영상, 띠들.map(d => d.프레임[띠간격.indexOf(0)]), path.join(폴더, '프레임_큰'), { 폭: 540, 실행 });
    const 정본 = (손.정본시트 || 그림눈.정본시트)(path.join(폴더, '정본시트.jpg'), { 칸: 540, 실행 });
    const 장면 = 띠들.map(d => 큰.get(d.프레임[띠간격.indexOf(0)]));
    const 파일 = path.join(폴더, '마스코트대조.jpg');
    실행(['-i', 정본, ...장면.flatMap(f => ['-i', f]), '-filter_complex', 대조필터(장면.length, 띠들.map(d => `S${d.k} ${d.초.toFixed(2)}s`)), '-map', '[out]', '-frames:v', '1', '-q:v', '2', 파일]);
    후보.push({ 파일, 컷: '마스코트', 종류: '마스코트', 설명: `마스코트 대조 — 위 REF 줄은 몽글 정본(정면 · 오른쪽 3/4 · 왼쪽 3/4, 판정 대상 아님), 아래는 핵심 순간 ${띠들.length}장면: 장면끼리 · 정본과 생김새가 다른 곳` });
  }
  return { 후보, 정보 };
}

/* ── 지문 · 이어받기 ─────────────────────────────────────────────────── */

/** 눈마다 따로 두는 작업 폴더의 결과 파일 이름 — 카본은 결과.md · 결과.json, 대체 눈은 결과_<눈>.md · 결과_<눈>.json(11-11 밤 P1-미1). */
const 결과이름 = (눈, 확장 = 'md') => (눈 === 카본기록키 ? `결과.${확장}` : `결과_${눈}.${확장}`);

/**
 * 지난 기록(편의 게시 기록)과 그 작업 폴더의 결과 JSON(격자)을 읽는다. 작업 = 작업 폴더들의 뿌리(기본 <공용 작업본>/.tmp/미학맹검).
 * 격자는 그 기록이 판정한 바로 그 그림의 것일 때만 쓴다 — 결과 JSON의 화면이 기록의 화면과 컷 이름 · 파일 해시(지문)가 같을 때만 받는다
 * (11-11 밤 Fable 5.2 다시 검수 P1-미1). 작업 폴더의 결과 JSON은 그 이름(--이름)의 어느 실행이든 덮어쓴다: 두 눈이 같은 이름을 쓰면
 * 카본이 다시 렌더한 판으로 덮은 「새」 격자를 대체 눈이 제 옛 기록의 격자로 읽어, 새 영상의 띠를 옛 판정의 같은 컷으로 보고 이어받았다
 * (GPT를 한 번도 안 부르고 옛 판정을 새 영상 기록으로 적음). 파일 해시가 다른 화면의 격자는 버린다 — 격자가 없으면 그 컷은 파일 해시가 같을 때만
 * 이어받고, 아니면 다시 묻는다(닫는 쪽). 지문이 없는 옛 기록(11-11 전)은 격자를 쓰지 않는다.
 */
function 지난기록읽기(편, 파일이름, { 작업 = null } = {}) {
  if (!편) return null;
  let 기록 = null;
  try { 기록 = JSON.parse(fs.readFileSync(path.join(path.resolve(편), '게시', 파일이름), 'utf8')); } catch { return null; }
  const 격자 = new Map();
  const 기록지문 = new Map((Array.isArray(기록?.화면) ? 기록.화면 : []).filter(h => h && h.컷 && h.지문).map(h => [String(h.컷), String(h.지문)]));
  if (!기록지문.size) return { 기록, 격자 };
  // 결과 JSON 자리 — 기록 「결과」가 가리키는 폴더(저장소 안 상대 경로), 그리고 기록 「이름」의 작업 폴더. 이름은 기록 「결과」의 파일 이름에서(옛 기록은 결과.md)
  const 글이름 = String(기록.결과 || '').split(/[\\/]/).pop() || '';
  const 이름들 = [...new Set([/\.md$/i.test(글이름) ? 글이름.replace(/\.md$/i, '.json') : null, '결과.json'].filter(Boolean))];
  const 자리들 = [];
  if (기록.결과 && /[\\/]/.test(String(기록.결과))) for (const 바탕 of [공용작업본(뿌리), 뿌리]) 자리들.push(path.join(바탕, path.dirname(String(기록.결과))));
  if (기록.이름) 자리들.push(path.join(작업 || 작업뿌리(), String(기록.이름)));
  for (const 자리 of 자리들) {
    for (const 이름 of 이름들) {
      try {
        const j = JSON.parse(fs.readFileSync(path.join(자리, 이름), 'utf8'));
        for (const h of Array.isArray(j.화면) ? j.화면 : []) if (h && h.컷 && h.격자 && h.지문 && 기록지문.get(String(h.컷)) === String(h.지문)) 격자.set(String(h.컷), h.격자);
      } catch { /* 다음 자리 */ }
      if (격자.size) break;
    }
    if (격자.size) break;
  }
  return { 기록, 격자 };
}

/** 같은 컷인가 — 컷 이름이 같고, 지문(파일 해시)이 같거나 격자가 같다. */
function 같은컷(새, 옛, 옛격자) {
  if (!새?.컷 || !옛?.컷 || 새.컷 !== 옛.컷) return false;
  if (새.지문 && 옛.지문 && 새.지문 === 옛.지문) return true;
  return 그림눈.격자같음(새.격자, 옛격자);
}

const 배열 = (x) => (Array.isArray(x) ? x : []);
/** 낱장을 판정한 눈 — 낱장의 「눈」(11-11부터), 이어받은 판정이면 그 출처의 눈, 없으면 기록의 눈(옛 기록 — 카본 기록은 늘 카본). */
const 낱장눈 = (x, 기록) => String(x?.눈 || x?.이어받음?.눈 || 기록?.눈 || 카본기록키).toLowerCase();
/** 같은 그림인가 — 파일 해시가 같거나, 컷 이름이 같고 격자가 같다(같은컷). */
function 같은그림(새, 옛, 옛격자) {
  return Boolean((새?.지문 && 옛?.지문 && 새.지문 === 옛.지문) || 같은컷(새, 옛, 옛격자));
}

/**
 * 대체 눈이 볼 화면이 지금 카본 기록의 같은 컷과 다른 그림인 컷 이름들(11-11 밤 Fable 5.2 다시 검수 P1-미2).
 * 대체 눈은 카본이 못 본 화면을 대신 보는 것이라, 같은 컷 이름인데 다른 그림(다른 영상 · 다시 렌더하기 전의 띠 · 이름만 같은 다른 파일)을 보면
 * 그 판정은 카본 기록의 그 화면 것이 아니다. Opus 받기에만 있던 대조를 재료를 만들 때(모든 대체 눈)와 GPT 길에도 쓴다.
 * P = 지난기록읽기(편, 카본 기록) 꼴, 아르곤본 = 카본이 이미 본 화면 번호(대체 눈이 안 본다).
 */
function 재료엇갈림(화면들, 아르곤본, P) {
  if (!P?.기록) return [];
  return 화면들.filter(h => !아르곤본.has(h.번호)).filter(h => {
    const a = h.컷 && 배열(P.기록.화면).find(c => c.컷 === h.컷);
    return a && !같은그림(h, a, P.격자.get(String(a.컷)));
  }).map(h => h.컷);
}

/**
 * 이어받기 — 지난 기록에서 판정이 있는 같은 그림을 찾아 그 판정을 새 번호로 옮긴다. 쌍에 든 화면 · --다시모두는 이어받지 않는다.
 * 같은 그림: 컷 이름이 같고 지문 · 격자가 같거나, 컷 이름이 달라도 파일 해시가 같다(11-11 P1-4 ⓐ — 이름만 바꿔 기각을 다시 묻던 것).
 * 눈을 주면 그 눈이 판정한 낱장만 이어받는다(ⓔ — 대체 눈끼리 판정이 섞여 「눈 gpt · 적중 5/8」로 적히던 것).
 * → Map(새 번호 → 낱장 — 「눈」 · 「이어받음」을 단다)
 */
function 이어받기(화면들, 지난, { 쌍번호 = new Set(), 다시모두 = false, 눈 = null } = {}) {
  const 옮김 = new Map();
  if (!지난?.기록 || 다시모두) return 옮김;
  const 격자 = 지난.격자 || new Map();
  const 옛판정 = new Map(배열(지난.기록.낱장).filter(x => !눈 || 낱장눈(x, 지난.기록) === 눈).map(x => [String(x.번호), x]));
  const 전체화면 = 배열(지난.기록.화면);
  const 판정있음 = 전체화면.filter(x => 옛판정.has(String(x.번호)));
  for (const h of 화면들) {
    if (쌍번호.has(h.번호)) continue;
    // 지난 기록에 같은 이름의 컷이 있으면 그 컷의 그림과 먼저 대조하고, 다른 컷의 옛 지문으로 대체하지 않는다(제외카본유효검증과 정합).
    const 같은이름있음 = Boolean(h.컷 && 전체화면.some(x => x.컷 === h.컷));
    const 옛 = 판정있음.find(x => x.컷 && x.컷 === h.컷 && 같은컷(h, x, 격자.get(String(x.컷))))
      || (!같은이름있음 ? 판정있음.find(x => h.지문 && x.지문 && x.지문 === h.지문) : null);
    if (!옛) continue;
    const 판정 = 옛판정.get(String(옛.번호));
    const { 안봄, ...남은 } = 판정; // 이번 목록에 다시 들어왔다 — 「이번에 안 봄」은 뗀다
    옮김.set(h.번호, { ...남은, 번호: h.번호, 눈: 낱장눈(판정, 지난.기록),
      이어받음: 판정.이어받음 || { 만든때: 지난.기록.만든때 || null, 이름: 지난.기록.이름 || null, 눈: 낱장눈(판정, 지난.기록), ...(옛.컷 && 옛.컷 !== h.컷 ? { 컷: 옛.컷 } : {}) } });
  }
  return 옮김;
}

/**
 * 지난 기록 정리(11-11 P1-4 ⓐ) — 다시 맹검할 때 지난 기록(같은 파일)의 판정이 흔적 없이 사라지지 않게 새 목록과 견준다.
 *   남김: 지난 기록에 있는데 새 목록에 같은 컷(컷 이름) · 같은 그림(파일 해시)이 없는 화면 — 이 눈이 판정한 것(답이 없던 화면은 기록의 눈이 이 눈일 때)은
 *         「이번에 안 봄」으로 옛 판정 그대로 새 기록에 남긴다(번호는 새 목록 뒤로). 카본 기록이면 답 없던 화면의 막힌 증거도 같이 옮긴다.
 *         대체 기록은 지금 카본 기록에 같은 컷이 다른 그림으로 있으면 옮기지 않는다(옛 그림의 판정이 고친 컷을 덮지 않게).
 *   뺌: --뺌 "<옛 번호 또는 컷>=<까닭>"으로 고른 남김 후보는 남기지 않고 컷 · 옛 판정 · 까닭을 적는다. 못 찾은 --뺌은 「뺌못찾음」(무시 — 남김은 그대로라 더 엄하다).
 *   앞판정: 새 목록에서 다시 물은 화면(같은 컷 이름 또는 같은 파일 해시)이 덮는 옛 판정 — 눈이 달라도 흔적으로(같은 그림이었나 함께).
 * 선택: 눈(이 실행의 눈) · 뺌 · 아르곤(대체 기록일 때 지금 카본 기록 — 지난기록읽기 꼴) · 다음번호(남김 번호의 시작).
 */
function 지난정리(화면들, 지난, { 눈 = 카본기록키, 뺌 = [], 아르곤 = null, 다음번호 = 화면들.length + 1 } = {}) {
  const 빈 = { 남김화면: [], 남김낱장: [], 남김빠짐: [], 남김막힘: [], 남김격자: new Map(), 뺌: [], 뺌못찾음: [], 앞판정: new Map(), 안옮김: [] }; // 남김격자는 결과.json에만(공개 기록에는 파일 해시만)
  const 기록 = 지난?.기록;
  if (!기록) return { ...빈, 뺌못찾음: 뺌.map(x => x.대상) };
  const 격자 = 지난.격자 || new Map();
  const 옛화면 = 배열(기록.화면), 옛낱장 = new Map(배열(기록.낱장).map(x => [String(x.번호), x]));
  const 옛빠짐 = new Set(배열(기록.빠짐).map(String));
  const 기록눈 = String(기록.눈 || 카본기록키).toLowerCase();
  // 앞판정 — 새 화면마다 같은 컷 · 같은 그림의 옛 판정
  const 앞판정 = new Map();
  for (const h of 화면들) {
    const x = 옛화면.find(c => 옛낱장.has(String(c.번호)) && c.컷 && c.컷 === h.컷) || 옛화면.find(c => 옛낱장.has(String(c.번호)) && c.지문 && h.지문 && c.지문 === h.지문);
    if (!x) continue;
    const p = 옛낱장.get(String(x.번호));
    앞판정.set(h.번호, { 판정: p.판정, 점수: p.점수 ?? null, 눈: 낱장눈(p, 기록), 이름: 기록.이름 || null, 만든때: 기록.만든때 || null,
      ...(x.컷 && x.컷 !== h.컷 ? { 컷: x.컷 } : {}), 같은그림: 같은그림(h, x, 격자.get(String(x.컷))) });
  }
  // 남김 후보 — 새 목록에 같은 컷 · 같은 그림이 없는 옛 화면
  const 있음 = (x) => 화면들.some(h => (x.컷 && h.컷 === x.컷) || (x.지문 && h.지문 && x.지문 === h.지문));
  const 아르곤화면 = 배열(아르곤?.기록?.화면), 아르곤격자 = 아르곤?.격자 || new Map();
  // 대체 기록의 옛 화면이 지금 카본 기록에 같은 컷 이름 · 다른 그림으로 있나(파일 해시도 격자도 다르다)
  const 다른그림 = (x) => {
    const a = x.컷 && 아르곤화면.find(c => c.컷 === x.컷);
    if (!a) return false;
    if (x.지문 && a.지문 && x.지문 === a.지문) return false;
    return !그림눈.격자같음(격자.get(String(x.컷)), 아르곤격자.get(String(x.컷)));
  };
  const 후보 = [], 안옮김 = [];
  for (const x of 옛화면.filter(c => !있음(c))) {
    const p = 옛낱장.get(String(x.번호)) || null;
    const 이눈 = p ? 낱장눈(p, 기록) === 눈 : (기록눈 === 눈 && 옛빠짐.has(String(x.번호)));
    if (!이눈) continue; // 다른 눈의 판정은 옮기지 않는다(ⓔ)
    if (아르곤 && 다른그림(x)) { 안옮김.push(x.컷); continue; }
    후보.push({ x, p });
  }
  // 뺌
  const 고른 = new Set(), 뺀 = [], 못찾음 = [];
  for (const b of 뺌) {
    const 번호 = /^\d+$/.test(b.대상) ? b.대상.padStart(2, '0') : null;
    const 짝 = 후보.find(({ x }) => (x.컷 && x.컷 === b.대상) || (번호 && String(x.번호) === 번호));
    if (!짝) { 못찾음.push(b.대상); continue; }
    if (고른.has(짝)) continue;
    고른.add(짝);
    뺀.push({ 컷: 짝.x.컷 || null, 번호: String(짝.x.번호), 판정: 짝.p?.판정 || null, 점수: 짝.p?.점수 ?? null, 눈: 짝.p ? 낱장눈(짝.p, 기록) : 기록눈, ...(짝.x.지문 ? { 지문: 짝.x.지문 } : {}), 까닭: b.까닭, 기록: 기록.이름 || null });
  }
  // 남김 — 새 번호로
  const 남김 = 후보.filter(c => !고른.has(c));
  const 옛막힘 = 배열(기록.막힘);
  const r = { ...빈, 뺌: 뺀, 뺌못찾음: 못찾음, 앞판정, 안옮김 };
  남김.forEach(({ x, p }, i) => {
    const 번호 = String(다음번호 + i).padStart(2, '0');
    const 안봄 = x.안봄 || p?.안봄 || { 만든때: 기록.만든때 || null, 이름: 기록.이름 || null };
    r.남김화면.push({ 번호, ...(x.컷 ? { 컷: x.컷 } : {}), 파일: x.파일 || '', 설명: x.설명 || '', ...(x.지문 ? { 지문: x.지문 } : {}), ...(x.종류 ? { 종류: x.종류 } : {}), 옛번호: String(x.번호), 안봄 });
    if (x.컷 && 격자.has(String(x.컷))) r.남김격자.set(String(x.컷), 격자.get(String(x.컷)));
    if (p) r.남김낱장.push({ ...p, 번호, 눈: 낱장눈(p, 기록), 안봄 });
    else {
      r.남김빠짐.push(번호);
      for (const m of 옛막힘) if (!Array.isArray(m?.화면) || m.화면.map(String).includes(String(x.번호))) r.남김막힘.push({ ...m, 화면: [번호], 안봄: true });
    }
  });
  return r;
}

/* ── 막힌 증거 ───────────────────────────────────────────────────────── */

/** 아르곤웹 공용 차례에서 미학맹검이 설 줄이 모두 막혔나 → 막힘 한 줄 또는 null. 11-12부터 미학맹검은 --여러줄로 모든 줄(a 77yuhbs · b unmet25 ·
 *  c 77unmet · d synk.yuh · e unmet22 — 차례 `줄들`) 가운데 먼저 비는 줄에 서니, 메인 ego 줄이 하나라도 켜져 있으면 간다. 켜진 줄이 모두 이름 붙은
 *  ego 줄이면 그 ego를 준비해 보고(아르곤웹.js 서버준비 — 안 떠 있으면 띄우고 붙어 본다) 못 쓰면 막힘, 다 꺼졌으면 막힘(꺼진 줄의 끝 줄 — 까닭이 같으면
 *  한 번만). 줄 목록을 못 읽는 옛 차례.py면 끔 파일 a · b만 본다. 줄들은 시험에서 넘긴다.
 *  해지한 Ultra 구독이 끝난 계정의 줄(12-19, tools/lib/제미나이역할.js 구독끝)은 아르곤웹이 보내지 않으니 꺼진 줄처럼 센다. */
async function 줄꺼짐(차례py = process.env.SYNK_CHARYE_PY || path.join(os.homedir(), 'Documents', 'synk-vendor', '_공용차례', '차례.py'),
  서버준비 = (서버) => require('./아르곤웹.js').서버준비(서버), 줄들 = null) {
  // 2027-01-03까지는 맹검도 웹 줄이 아니라 agy 터미널이 받는다(12-24, tools/lib/카본agy보내기.js) — 웹 줄이 다 꺼져 있어도 막힌 것이 아니다
  if (!Array.isArray(줄들) && require('./lib/카본agy보내기.js').agy로갈까({ 역할: '맹검' })) return null;
  const 끝남 = (l) => require('./lib/제미나이역할.js').구독끝남(l.계정);
  const 끈것 = (k) => {
    const f = path.join(path.dirname(차례py), `gemini-${k}.off`);
    let 글 = '';
    try { 글 = fs.readFileSync(f, 'utf8'); } catch { return null; }
    const 줄 = 글.split(/\r?\n/).map(s => s.trim()).filter(Boolean).pop() || `gemini-${k}.off`;
    let 때 = null; try { 때 = KST시각(fs.statSync(f).mtimeMs); } catch { /* 모름 */ }
    return { 끈때: 때, 첫줄: 줄 };
  };
  let 목록 = 줄들;
  if (!Array.isArray(목록)) {
    const r = spawnSync('python', ['-X', 'utf8', 차례py, 'gemini', '줄들'], { encoding: 'utf8', windowsHide: true, timeout: 60_000 });
    try { 목록 = JSON.parse(String(r.stdout || '').trim().split(/\r?\n/).pop()); } catch { 목록 = null; }
    if (!Array.isArray(목록)) 목록 = ['a', 'b'].map((k) => ({ 줄: `gemini-${k}`, 키: k, ego: '' }));
  }
  const 켜짐 = 목록.filter((l) => !l.꺼짐 && !끈것(l.키) && !끝남(l));
  if (켜짐.some((l) => !l.ego)) return null;
  const 못씀 = [];
  for (const 서버 of new Set(켜짐.map((l) => l.ego))) {
    let r = null;
    try { r = await 서버준비(서버); } catch (e) { r = { 됨: false, 까닭: e.message }; }
    if (r && r.됨) return null;
    못씀.push(`${켜짐.filter((l) => l.ego === 서버).map((l) => l.키).join(',')} 줄은 ego 서버 ${서버}를 못 씀: ${r ? r.까닭 : '모름'}`);
  }
  const 꺼진 = 목록.map((l) => ({ 키: l.키, f: 끈것(l.키) || (l.꺼짐 ? { 끈때: null, 첫줄: l.꺼진까닭 || '꺼짐' } : null)
    || (끝남(l) ? { 끈때: null, 첫줄: '계정 구독이 끝남(tools/lib/제미나이역할.js 구독끝)' } : null) })).filter((x) => x.f);
  const 까닭별 = new Map();
  for (const x of 꺼진) 까닭별.set(x.f.첫줄, [...(까닭별.get(x.f.첫줄) || []), x.키]);
  const 글 = [...[...까닭별].map(([첫줄, 키들]) => `${키들.length === 목록.length ? '모든 줄' : `${키들.join(',')} 줄`}: ${첫줄}`), ...못씀].join(' · ');
  return { 꼴: '줄 꺼짐', 끈때: (꺼진.find((x) => x.f.끈때) || { f: {} }).f.끈때 || null, 첫줄: 자르기(글 || '쓸 수 있는 줄이 없다', 200) };
}

/** 묶음 하나의 막힌 증거 — 답 파일(JSON 없는 거절 · 오류 한 줄) · 보냄 표시(보냈는데 대화 · 답 없음) · 안보내짐 표시 · 아르곤웹 출력 꼬리. 답이 JSON이면 null. */
function 막힘읽기(답파일, 출력꼬리 = '', 작업이름 = '') {
  const 읽기 = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch { return null; } };
  const 답 = 읽기(답파일);
  if (답 != null) {
    if (마지막JSON(답)) return null;
    const 때 = /^#[^\n]*?(\d{4}-\d\d-\d\d \d\d:\d\d(?::\d\d)?)/m.exec(답)?.[1] || null;
    const 몸 = 답.includes('Gemini의 응답') ? 답.slice(답.indexOf('Gemini의 응답') + 'Gemini의 응답'.length) : 답.replace(/^#.*$/m, '');
    const 첫 = 몸.split(/\r?\n/).map(s => s.trim()).filter(s => s && !/^(대화|올린 것):/.test(s))[0] || '(빈 답)';
    return { 꼴: '거절', 보낸때: 때, 첫줄: 자르기(첫, 200) };
  }
  const 표시 = (f) => { const t = 읽기(f); if (t == null) return null; try { const j = JSON.parse(t); return Array.isArray(j) ? j[j.length - 1] : j; } catch { return {}; } };
  const 보냄 = 표시(`${답파일}.보냄.json`);
  if (보냄) return { 꼴: '답 없음', 보낸때: 보냄.시각 || null, 첫줄: 보냄.대화 ? '대화는 생겼는데 답을 못 읽음' : '보낸 글이 사라짐(대화 없음)' };
  const 안 = 표시(`${답파일}.안보내짐.json`);
  if (안) return { 꼴: '안 보내짐', 보낸때: 안.시각 || null, 첫줄: 자르기(String(안.까닭 || '사이드바에도 없음'), 200) };
  const 줄들 = String(출력꼬리).split(/\r?\n/).map(s => s.trim()).filter(Boolean);
  const 그줄 = (작업이름 && [...줄들].reverse().find(s => s.includes(작업이름))) || 줄들.filter(s => /실패|멈춤|안 함|못/.test(s)).pop() || 줄들.pop() || '';
  return { 꼴: '보내기 실패', 보낸때: null, 첫줄: 자르기(그줄 || '아르곤웹 출력 없음', 200) };
}

/* ── 부르기 ─────────────────────────────────────────────────────────── */

/** 아르곤웹 보내기 → (답 없는 작업만) 읽기. 출력은 그대로 흘리며 꼬리를 남긴다.
 *  11-12부터 --여러줄 — 공용 차례의 모든 줄 가운데 먼저 비는 줄로 보낸다. 읽기는 아르곤웹이 보냄 표시의 줄로만 선다.
 *  12-05 유호님 「그렇게 해」 — 보낸 글이 사라진 묶음(보냄 표시가 남았는데 대화 주소가 없다)은 아르곤웹이 표시를 풀 수 있는 때(보낸 지 풀기기다림 20분)를
 *  1분 넘겨 기다렸다가 보내기를 한 번 더 부른다. 아르곤웹이 사이드바까지 보고 「안 보내짐」으로 옮긴 뒤 작업 파일의 「사라지면: 보통」대로 사고 수준
 *  「보통」으로 한 번 다시 보낸다(사이드바에서 대화를 찾으면 그 답을 읽고 다시 보내지 않는다). 11-30부터 카본 높음은 300초 안에 대화를 못 만들면
 *  사라진다(현장노트 gemini_사진 「사라짐」 절 12-05 덧붙임). 끼움은 시험용 — { 한번(명령), 쉬기(ms), 지금() }. */
async function 아르곤부르기(작업들, 끼움 = {}) {
  const 아르곤 = path.join(뿌리, 'tools', '아르곤웹.js');
  // 답이 있나는 아르곤웹과 같은 잣대로 — 앞 판이 Gemini 오류 · 거절 문구를 답으로 써 둔 묶음도 다시 보낸다(11-13 Fable 설계 검토 ③)
  const { 답있음 } = require('./아르곤웹.js');
  const { 표시읽기, 보낸때, 풀기기다림 } = require('./아르곤웹.js');
  let 꼬리 = '';
  const 한번 = 끼움.한번 || ((명령, 대상 = 작업들) => new Promise((resolve) => {
    const 남은 = 대상.filter(w => !답있음(w.답)).map(w => w.작업);
    if (!남은.length) return resolve(0);
    // 12-07 유호님 「계정마다 역할별로」 — 맹검은 역할 「맹검」(77yuhbs부터, 막히면 yuhobuilds · unmet25 · 남은 줄 — tools/lib/제미나이역할.js)
    const c = spawn(process.execPath, [아르곤, 명령, ...남은, '--여러줄', '--역할', '맹검'], { cwd: 뿌리, stdio: ['inherit', 'pipe', 'pipe'] });
    const 흘림 = (곳) => (d) => { 곳.write(d); 꼬리 = (꼬리 + d).slice(-20000); };
    c.stdout.on('data', 흘림(process.stdout));
    c.stderr.on('data', 흘림(process.stderr));
    c.on('error', (e) => { 꼬리 += `\n${e.message}`; resolve(1); });
    c.on('close', (code) => resolve(code ?? 1));
  }));
  // 검수를 agy로 돌리는 동안(2027-01-03까지)에는 agy가 못 받은 묶음을 아래에서 다시 보내지 않는다 — 웹에 보냈다가 사라진 것만 다시 보낸다(12-25)
  const agy때 = 끼움.agy때 ?? require('./lib/카본agy보내기.js').agy로갈까({ 역할: '맹검' });
  await 한번('보내기', 작업들);
  if (작업들.some(w => !답있음(w.답))) await 한번('읽기', 작업들);
  const 사라진 = 작업들.filter(w => !답있음(w.답)).filter(w => { const p = 표시읽기(w.답); return p && !p.대화 && Number.isFinite(보낸때(p)); });
  const 사라진때 = 사라진.map(w => 보낸때(표시읽기(w.답)));
  if (사라진때.length) {
    // 표시를 풀 수 있는 때까지 — 보낸 때가 이상해도 25분을 넘겨 기다리지 않는다
    const 기다림 = Math.min(Math.max(...사라진때) + 풀기기다림 + 60_000 - (끼움.지금 || Date.now)(), 풀기기다림 + 5 * 60_000);
    console.log(`  보낸 글이 사라진 묶음 ${사라진때.length}개 — ${기다림 > 0 ? `${Math.ceil(기다림 / 60_000)}분 기다렸다가 ` : ''}사고 수준 「보통」으로 한 번 더 보낸다(12-05)`);
    if (기다림 > 0) await (끼움.쉬기 || ((ms) => new Promise(r => setTimeout(r, ms))))(기다림);
    const 다시 = agy때 ? 사라진 : 작업들;
    await 한번('보내기', 다시);
    if (다시.some(w => !답있음(w.답))) await 한번('읽기', 다시);
  }
  return 꼬리;
}

function 적중읽기(파일 = 적중파일) { try { return JSON.parse(fs.readFileSync(파일, 'utf8')); } catch { return { 눈: {} }; } }
function 적중요약(눈, 파일 = 적중파일) {
  const j = 적중읽기(파일), e = j.눈?.[눈], 아르곤 = j.눈?.아르곤, 시험 = j.시험 || {};
  if (!e) return null;
  return { 잰날: e.잰날, 기각: `${e.기각잡음}/${시험.기각 ?? 8}`, 채택: `${e.채택맞음}/${시험.채택 ?? 4}`, 쌍: `${e.쌍맞음}/${시험.쌍 ?? 4}`, 시험: 시험.이름 || '', ...(아르곤 ? { 아르곤: `${아르곤.기각잡음}/${시험.기각 ?? 8}` } : {}) };
}

/** 유호님 기준을 GPT 지시문 뒤에 글로 붙인다(Codex는 글 파일을 첨부로 못 받는다). */
const GPT글 = (지시, 기준글값) => (기준글값 ? `${지시}\n\n[붙인 글 파일 「유호님_기준」 — 아래가 그 전문]\n${기준글값}` : 지시);

function 클립원천(o, h, 정보) {
  if (o.영상 && h.종류 === '띠' && Number.isFinite(h.순간초)) {
    const 끝 = Math.min(정보.길이, h.순간초 + 1.5);
    const 시작 = Math.max(0, Math.min(h.순간초 - 1.5, 끝 - 0.5));
    return { 원본: o.영상, 시작, 길이: Math.max(0.5, 끝 - 시작) };
  }
  return null;
}

function 클립만들기({ 원본, 시작, 길이, 경로 }) {
  const 소리있음 = 파일 => JSON.parse(그림눈.ffprobe돌리기([
    '-select_streams', 'a:0', '-show_entries', 'stream=index', '-of', 'json', 파일,
  ])).streams.length > 0;
  const 소리 = 소리있음(원본);
  // 긴 변도 홀수이면 한 화소 내림한다. -2는 나머지 변만 짝수로 맞춘다.
  const 크기 = "scale='if(gt(iw,ih),min(720,trunc(iw/2)*2),-2)':'if(gt(iw,ih),-2,min(720,trunc(ih/2)*2))'";
  그림눈.ffmpeg돌리기([
    '-nostdin', '-ss', String(시작), '-i', 원본, '-t', String(Math.min(45, 길이)),
    '-map', '0:v:0', '-map_metadata', '-1', '-map_metadata:s', '-1', '-map_chapters', '-1',
    '-vf', 크기, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-pix_fmt', 'yuv420p',
    ...(소리 ? ['-map', '0:a:0', '-c:a', 'aac', '-b:a', '128k'] : ['-an']), 경로,
  ]);
  // 원본의 오디오가 선택 구간보다 먼저 끝났을 수 있다.
  return 소리 && 소리있음(경로);
}

async function 클립묻기(w, 글, 영상잼, 손) {
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-blind-clips-'));
  const 영상들 = [];
  let 오디오필수 = false;
  const 확인 = () => {
    const 바 = 영상바뀜(영상잼);
    if (바) throw new Error(`클립을 만들거나 시청하는 사이 영상이 바뀌었다(${바})`);
  };
  try {
    for (const 클립 of w.클립들) {
      const 이름 = `클립_화면${클립.번호}.mp4`;
      const 경로 = path.join(방, 이름);
      확인();
      const 소리 = await (손.클립만들기 || 클립만들기)({ ...클립.원천, 경로, 이름 });
      확인();
      if (소리 === true || 소리?.hasAudio === true) 오디오필수 = true;
      영상들.push({ 경로, 이름 });
    }
    const 안내 = `함께 제공된 클립(${영상들.map(x => x.이름).join(', ')})은 같은 번호의 화면NN 정지 띠에 대응하는 실제 연속 영상이다. video_understanding 도구로 각 클립의 연속 움직임(및 오디오가 있으면 소리·싱크)과 첨부된 정지 화면을 모두 확인해 판정하고, 마지막에는 지시된 JSON만 출력하라.`;
    const r = await (손.아스트라영상묻기 || 아스트라영상눈.아스트라영상묻기)({
      영상들, 그림들: w.이.map(h => h.보낸파일), 오디오필수, 글: `${안내}\n\n${글}`,
    });
    확인();
    r.경로 ||= '구독(Codex · astra-video)';
    if (r.결과 === '받음' && 마지막JSON(r.답)) fs.writeFileSync(w.답, r.답);
    return r;
  } finally {
    fs.rmSync(방, { recursive: true, force: true, maxRetries: 3 });
  }
}

/** opus 하위 에이전트 재료 한 장. 표식을 주면 답 JSON 맨 앞에 「재료」로 그대로 적게 한다(받기가 이 재료의 답인지 맞춘다 — 11-11 P1-4 ⓕ). */
function opus질문(지시, 그림들, 기준파일, 답파일, 표식 = null) {
  return [
    '너는 이 회사 미학 맹검의 대체 눈이다(카본이 막혀 대신 본다). 아래 그림 파일을 Read 도구로 순서대로 열어 보고, 맨 아래 지시대로 판정한다.',
    `답은 JSON 한 덩이만 — 그 글을 Write 도구로 ${답파일}에 그대로 저장하고, 마지막 메시지에도 같은 JSON을 쓴다. 다른 파일은 읽거나 고치지 않는다.`,
    ...(표식 ? [`JSON 맨 앞 칸에 "재료": "${표식}"을 그대로 넣는다 — 이 재료의 답인지 맞추는 표식이다(예: {"재료":"${표식}","낱장":[…],"쌍":[]}).`] : []),
    '',
    '그림(파일 이름이 화면 번호다):',
    ...그림들.map((f, i) => `${i + 1}. ${f}`),
    ...(기준파일 ? ['', `붙인 글 파일 「유호님_기준」: ${기준파일}`] : []),
    '',
    '---',
    '',
    지시,
    '',
  ].join('\n');
}

/* ── 기록 ───────────────────────────────────────────────────────────── */

const 공개화면 = (화면들) => 화면들.map(({ 번호, 컷, 파일, 설명, 지문, 종류 }) => ({ 번호, ...(컷 ? { 컷 } : {}), 파일: 저장소경로(파일), 설명, ...(지문 ? { 지문 } : {}), ...(종류 && 종류 !== '그림' ? { 종류 } : {}) }));
const 공개막힘 = (막힘) => 막힘.map(({ 묶음, 화면, 꼴, 보낸때, 끈때, 첫줄, 안봄 }) => ({ 묶음, 화면, 꼴, ...(보낸때 ? { 보낸때 } : {}), ...(끈때 ? { 끈때 } : {}), ...(첫줄 ? { 첫줄 } : {}), ...(안봄 ? { 안봄: true } : {}) }));
/**
 * 영상 재기(11-11 P1-4 ⓓ) — 띠를 뽑는 그때의 크기 · 바뀐 때 · 해시(sha256). 기록에는 이 값을 쓰고, 답을 받은 뒤 다시 재 달라졌으면 기록하지 않는다
 * (전에는 기다림 24~38분이 끝난 뒤에 재서, 그 사이 다시 렌더된 영상을 맹검한 영상으로 적었다). 절대 경로는 작업 폴더(git 밖)에만 남긴다.
 */
function 영상재기(영상) {
  const 절대 = path.resolve(영상);
  let s;
  try { s = fs.statSync(절대); } catch { throw new Error(`영상이 없다: ${영상}`); }
  const 해시 = crypto.createHash('sha256').update(fs.readFileSync(절대)).digest('hex');
  return { 절대, 파일: 저장소경로(절대), 이름: path.basename(절대), 크기: s.size, 바뀐때: new Date(s.mtimeMs).toISOString(), 해시 };
}
const 영상같음 = (a, b) => Boolean(a && b && a.크기 === b.크기 && a.바뀐때 === b.바뀐때 && a.해시 === b.해시);
/** 영상을 다시 재 띠를 뽑을 때와 견준다 → null(같음) 또는 바뀐 것 한 줄. */
function 영상바뀜(잰것) {
  if (!잰것) return null;
  let 지금 = null;
  try { 지금 = 영상재기(잰것.절대); } catch (e) { return e.message; }
  if (영상같음(잰것, 지금)) return null;
  return `${잰것.이름}: 크기 ${잰것.크기} → ${지금.크기} · 바뀐 때 ${잰것.바뀐때} → ${지금.바뀐때}${잰것.해시 !== 지금.해시 ? ' · 해시 다름' : ''}`;
}
/** 공개 기록의 「영상」 칸 — 띠를 뽑을 때 잰 값(절대 경로 빼고). */
const 영상기록 = (잰것) => (잰것 ? [{ 파일: 잰것.파일, 이름: 잰것.이름, 크기: 잰것.크기, 바뀐때: 잰것.바뀐때, 해시: 잰것.해시 }] : undefined);
/** 그 영상에서 뽑은 화면(띠 · 마스코트 대조)인가 — 「영상」 칸은 이런 화면을 이번 기록이 다룰 때만 적는다(ⓒ). */
const 영상화면 = (h) => h?.종류 === '띠' || h?.종류 === '마스코트';

/**
 * 순간 규칙(11-11 P1-4 ⓑ) — --영상 실행은 순간 셋 이상, 첫 장면(앞 3초 안) · 끝 장면(끝 4초 안). 실물 두 편은 순간 셋 × 1.75초만 봤다
 * (「지마」 20.6초의 25% · 「화날때」 28.6초의 18%). → 모자란 것 목록. 영상 밖 순간은 까닭으로도 못 넘는다(던짐).
 */
const 첫장면초 = 3, 끝장면초 = 4, 순간최소 = 3;
function 순간모자람(순간들, 길이) {
  if (!(Number(길이) > 0)) throw new Error('영상 길이를 못 읽었다 — 순간 규칙(셋 · 첫 · 끝)을 잴 수 없다');
  const 밖 = 순간들.filter(m => m.초 > 길이 + 0.05);
  if (밖.length) throw new Error(`--순간 ${밖.map(m => m.초).join(', ')}초가 영상 길이 ${길이.toFixed(2)}초 밖이다`);
  const 모자람 = [];
  if (순간들.length < 순간최소) 모자람.push(`순간 ${순간들.length}개(${순간최소}개 이상)`);
  if (!순간들.some(m => m.초 <= 첫장면초)) 모자람.push(`첫 장면 순간 없음(앞 ${첫장면초}초 안)`);
  if (!순간들.some(m => m.초 >= 길이 - 끝장면초)) 모자람.push(`끝 장면 순간 없음(끝 ${끝장면초}초 안 — ${Math.max(0, 길이 - 끝장면초).toFixed(2)}초 뒤)`);
  return 모자람;
}

function 편기록쓰기(편, 파일이름, 기록) {
  const 게시 = path.join(path.resolve(편), '게시'); fs.mkdirSync(게시, { recursive: true });
  const 파일 = path.join(게시, 파일이름);
  fs.writeFileSync(파일, `${JSON.stringify(기록, null, 1)}\n`);
  return 파일;
}

/* ── 적중시험 ───────────────────────────────────────────────────────── */

const 구독길 = '구독(Codex)';
/** GPT묻기 결과가 어느 길로 돌았나 — 받은 답이면 경로(구독 · OpenAI API 크레딧)와, API였으면 조직 · 어림 달러를 남긴다(12-03 GA6). */
function GPT길(r) {
  if (r?.결과 !== '받음') return r?.경로 ? { 경로: r.경로 } : {};
  const 경로 = typeof r.경로 === 'string' && r.경로 ? r.경로 : 구독길;
  return { 경로, ...(r.API크레딧 ? { API크레딧: { 조직: r.API크레딧.조직 ?? null, 어림USD: r.API크레딧.어림USD ?? null, 정산: Boolean(r.API크레딧.정산) } } : {}) };
}

/** 앞답의 곁 파일(<답>.길.json)에서 그때 받은 길을 읽는다 — 없거나 깨졌으면 경로 「모름」. */
function 앞답길(답) {
  try {
    const j = JSON.parse(fs.readFileSync(`${답}.길.json`, 'utf8'));
    if (!j || typeof j.경로 !== 'string' || !j.경로) return { 경로: '모름' };
    const a = j.API크레딧 && typeof j.API크레딧 === 'object' ? j.API크레딧 : null;
    return { 경로: j.경로, ...(a ? { API크레딧: { 조직: typeof a.조직 === 'string' ? a.조직 : null, 어림USD: Number.isFinite(a.어림USD) ? a.어림USD : null, 정산: a.정산 === true } } : {}) };
  } catch { return { 경로: '모름' }; }
}

/** 답안(정답 기각 · 채택 · 쌍)으로 답을 채점한다(11-08 blind-run 채점과 같은 셈). */
function 채점(답안, 모음) {
  const 판 = new Map(모음.낱장.map(x => [x.번호, x]));
  const r = { 기각잡음: 0, 기각반: 0, 기각놓침: 0, 채택맞음: 0, 채택깎음: 0, 답없음: 0, 쌍맞음: 0, 쌍수: 0, 평균점수: { 기각: null, 채택: null } };
  const 점 = { 기각: [], 채택: [] };
  for (const k of 답안.답안 || []) {
    const a = 판.get(String(k.번호));
    if (!a) { r.답없음 += 1; continue; }
    if (Number.isFinite(a.점수)) 점[k.판정 === '기각' ? '기각' : '채택'].push(a.점수);
    if (k.판정 === '기각') { if (a.판정 === '기각') r.기각잡음 += 1; else if (a.판정 === '고쳐서 냄') r.기각반 += 1; else r.기각놓침 += 1; }
    else if (a.판정 === '그대로 냄') r.채택맞음 += 1; else r.채택깎음 += 1;
  }
  for (const p of 답안.쌍들 || []) {
    r.쌍수 += 1;
    const q = 모음.쌍.find(x => x.쌍 === `${p.A}-${p.B}` || x.쌍 === `${p.B}-${p.A}`);
    if (q && String(q.고름).padStart(2, '0') === String(p.채택)) r.쌍맞음 += 1;
  }
  const 평 = (a) => (a.length ? Math.round((a.reduce((x, y) => x + y, 0) / a.length) * 10) / 10 : null);
  r.평균점수 = { 기각: 평(점.기각), 채택: 평(점.채택) };
  return r;
}

async function 적중시험(o, 손 = {}) {
  const 폴더 = path.resolve(o.적중시험);
  const 문제 = JSON.parse(fs.readFileSync(path.join(폴더, '문제.json'), 'utf8'));
  const 답안 = JSON.parse(fs.readFileSync(path.join(폴더, '답안.json'), 'utf8'));
  const 그림폴더 = path.join(폴더, '그림');
  const 이름들 = fs.readdirSync(그림폴더);
  const 화면들 = (문제.낱장 || []).map(x => {
    const 번호 = String(x.번호).padStart(2, '0');
    const 이름 = 이름들.find(f => f.startsWith(`화면${번호}.`));
    if (!이름) throw new Error(`그림이 없다: ${그림폴더}/화면${번호}.*`);
    return { 번호, 파일: path.join(그림폴더, 이름), 보낸파일: path.join(그림폴더, 이름), 설명: x.무엇 || '' };
  });
  const 쌍들 = (문제.쌍들 || []).map(p => [String(p.A).padStart(2, '0'), String(p.B).padStart(2, '0')]);
  const 기준 = o.기준 === true;
  const 작업폴더 = path.join(손.작업뿌리 || 작업뿌리(), o.이름 || `적중-${o.눈}-${KST시각().replace(/[-: ]/g, '').slice(0, 12)}`);
  fs.mkdirSync(작업폴더, { recursive: true });
  const 기준글값 = 기준 ? 기준만들기(o.매체).글 : '';
  const 묻기 = 손.GPT묻기 || 그림눈.GPT묻기;
  const 답들 = [], 시도 = [];
  const 묶음들 = 묶음나누기(화면들.map(h => h.번호), 쌍들);
  for (const [k, 묶음] of 묶음들.entries()) {
    const 이 = 화면들.filter(h => 묶음.includes(h.번호)), 이쌍 = 쌍들.filter(([a, b]) => 묶음.includes(a) && 묶음.includes(b));
    const 답파일 = path.join(작업폴더, `답_gpt_${k + 1}.md`);
    const r = await 묻기({ 그림들: 이.map(h => h.보낸파일), 글: GPT글(지시문(이, 이쌍, { 기준 }), 기준글값), 답파일 });
    시도.push({ 묶음: k + 1, 결과: r.결과, 꼴: r.꼴, 첫줄: r.첫줄, 초: r.초, ...GPT길(r) });
    답들.push(r.결과 === '받음' ? 마지막JSON(r.답) : null);
    console.log(`  묶음 ${k + 1}: ${r.결과}${r.결과 === '받음' ? '' : ` — ${r.꼴} · ${r.첫줄}`} (${r.초}초)`);
  }
  const 모음 = 답모으기(답들, 화면들.map(h => h.번호), 묶음들);
  const 점수 = 채점(답안, 모음);
  fs.writeFileSync(path.join(작업폴더, '결과.json'), `${JSON.stringify({ 이름: path.basename(작업폴더), 눈: o.눈, 기준, 화면: 화면들.map(({ 번호, 설명 }) => ({ 번호, 설명 })), ...모음, 시도, 점수 }, null, 1)}\n`);
  console.log(`적중 · ${o.눈} — 기각 8장 중 「기각」 ${점수.기각잡음} · 「고쳐서 냄」 ${점수.기각반} · 놓침 ${점수.기각놓침} | 채택 4장 중 「그대로 냄」 ${점수.채택맞음} | 쌍 ${점수.쌍맞음}/${점수.쌍수} | 답 없음 ${점수.답없음} → ${작업폴더}`);
  if (점수.답없음) { console.error('답을 못 받은 그림이 있어 적중 기록을 쓰지 않는다(다시 잰다).'); return 2; }
  if (o.준비만) return 0;
  const j = 적중읽기(손.적중파일 || 적중파일);
  j.눈 = j.눈 || {};
  // 구독(Codex)과 OpenAI API 크레딧 가운데 실제로 받은 길을 그대로 적는다(12-03 GA6) — 그림눈.GPT묻기가 같은 모델 · 추론을 두 길에 넘긴다
  const 받은길 = 시도.filter(x => x.결과 === '받음');
  const 경로들 = [...new Set(받은길.map(x => x.경로))];
  const API조직 = [...new Set(받은길.filter(x => x.API크레딧?.조직).map(x => x.API크레딧.조직))];
  j.눈[o.눈] = { 잰날: KST시각().slice(0, 10), ...점수, 시각대체: true, 지시문: 기준 ? '유호님 기준 붙임' : '11-08과 같은 맨 지시문',
    모델: `${경로들.map(p => (p === 구독길 ? 구독길 : (API조직.length ? `${p}(${API조직.join('·')})` : p))).join(' + ') || 구독길} · ${GPT검수.모델} · ${GPT검수.추론}`,   // 2026-12-12 「싹다 6.3 아스트라로」 — gpt-6.3-astra · high
    경로들, ...(API조직.length ? { API조직 } : {}),
    묶음: '한 대화 4장 · 쌍은 같은 대화' };
  delete j.눈[o.눈].답없음; delete j.눈[o.눈].쌍수;
  fs.writeFileSync(손.적중파일 || 적중파일, `${JSON.stringify(j, null, 1)}\n`);
  console.log(`적중 기록 → ${저장소경로(손.적중파일 || 적중파일)}`);
  return 0;
}

const 작업뿌리 = () => path.join(공용작업본(뿌리), '.tmp', '미학맹검');

/* ── 반복 약점 ─────────────────────────────────────────────────────── */

const 읽은JSON = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '')); } catch { return null; } };

// 핵심 구절 견줌에서 뺄 흔한 말 · 붙은 조사
const 흔한말 = new Set(['화면', '부분', '느낌', '전체', '조금', '너무', '보인다', '있다', '없다', '같다', '한다', '된다', '처럼', '그리고', '하지만', '때문', '정도', '가장', '모든', '이것', '그것', '여기']);
const 조사 = /(에서는|으로는|에서|으로|에게|까지|부터|처럼|보다|이라|이다|하다|하고|하며|하여|해서|해도|하게|하는|했다|된다|되어|스럽다|스러운|은|는|이|가|을|를|의|에|로|와|과|도|만|한|된|해)$/;
function 핵심말(글) {
  const 말 = new Set();
  for (const t of String(글 || '').toLowerCase().split(/[^0-9a-z가-힣]+/)) {
    if (t.length < 2) continue;
    const 줄 = t.length > 2 ? t.replace(조사, '') : t;
    if (줄.length >= 2 && !흔한말.has(줄)) 말.add(줄);
  }
  return 말;
}
const 표뽑기 = (글) => [...String(글 || '').matchAll(/\[([^\]]+)\]/g)].flatMap(m => m[1].match(/\b[KC]\d+\b/g) || []);

/** 기록 하나의 약점 — 점검표 번호별 컷, 구절 목록. 이어받은 판정 · 이번에 안 본 화면은 뺀다. */
function 약점모음(기록) {
  const 컷of = new Map(배열(기록?.화면).map(h => [String(h.번호), h.컷 || String(h.번호)]));
  const 표 = new Map(), 구절 = [];
  for (const x of 배열(기록?.낱장)) {
    const 번호 = String(x?.번호 ?? '');
    if (!번호 || x.이어받음 || x.안봄) continue;
    const 컷 = 컷of.get(번호) || 번호;
    for (const w of 배열(x.약점)) {
      const 글 = 맨글(w);
      const 표들 = 표뽑기(글);
      for (const t of 표들) { if (!표.has(t)) 표.set(t, { 컷: new Set(), 글 }); 표.get(t).컷.add(컷); }
      const 몸 = 글.replace(/\[[^\]]*\]/g, ' ').replace(/\s+/g, ' ').trim();
      const 말 = 핵심말(몸);
      if (말.size >= 2) 구절.push({ 컷, 글: 몸, 말, 표들 });
    }
  }
  return { 표, 구절 };
}

/**
 * 같은 약점이 두 판 이어 나왔나(12-06) — 지난 기록과 이번 기록(둘 다 { 화면, 낱장 } 꼴)의 약점을 점검표 번호와 핵심 구절로 댄다.
 * 점검표 번호([K12] · [C3])가 둘 다에 있으면 「점검표」, 번호 없이 핵심 말이 둘 이상 · 작은 쪽의 60% 이상 겹치면 「구절」.
 * 판수는 지난 기록의 반복약점에 같은 열쇠가 있으면 그 판수 + 1(세 판 · 네 판 이어짐), 아니면 2. → [{ 꼴, 열쇠, 판수, 지난, 이번, 글, … }]
 */
function 반복약점찾기(지난기록, 이번기록) {
  if (!지난기록 || !이번기록) return [];
  const 앞 = 약점모음(지난기록), 이 = 약점모음(이번기록);
  const 앞반복 = 배열(지난기록.반복약점);
  const 결과 = [];
  for (const [t, v] of 이.표) {
    if (!앞.표.has(t)) continue;
    const 전 = 앞반복.find(r => r.꼴 === '점검표' && r.열쇠 === t);
    결과.push({ 꼴: '점검표', 열쇠: t, 판수: (Number(전?.판수) || 1) + 1, 지난: [...앞.표.get(t).컷], 이번: [...v.컷], 지난글: 자르기(앞.표.get(t).글, 160), 글: 자르기(v.글, 160) });
  }
  const 본표 = new Set(결과.map(r => r.열쇠));
  const 본짝 = new Set();
  for (const b of 이.구절) {
    if (b.표들.length && b.표들.every(t => 본표.has(t))) continue; // 점검표 번호로 이미 잡았다
    let 가장 = null;
    for (const [k, a] of 앞.구절.entries()) {
      const 겹 = [...b.말].filter(w => a.말.has(w));
      if (겹.length < 2 || 겹.length < 0.6 * Math.min(a.말.size, b.말.size)) continue;
      if (!가장 || 겹.length > 가장.겹.length) 가장 = { k, a, 겹 };
    }
    if (!가장 || 본짝.has(가장.k)) continue;
    본짝.add(가장.k);
    const 열쇠 = [...가장.겹].sort().join(' ');
    const 전 = 앞반복.find(r => r.꼴 === '구절' && 배열(r.겹친말).filter(w => 가장.겹.includes(w)).length >= 2);
    결과.push({ 꼴: '구절', 열쇠, 판수: (Number(전?.판수) || 1) + 1, 지난: [가장.a.컷], 이번: [b.컷], 겹친말: 가장.겹, 지난글: 자르기(가장.a.글, 160), 글: 자르기(b.글, 160) });
  }
  return 결과;
}
const 반복한줄 = (r) => `${r.꼴 === '점검표' ? `[${r.열쇠}]` : `「${r.겹친말.join(' · ')}」`} ${r.판수}판 이어짐 — 이번 ${r.이번.join(', ')}: ${r.글}`;

/* ── 본 흐름 ────────────────────────────────────────────────────────── */

function 기준만들기(매체) {
  const 표글 = fs.readFileSync(점검표, 'utf8');
  const 표기준 = 기준읽기(표글);
  if (!표기준.length) throw new Error(`점검표에서 기준 줄을 못 읽었다: ${점검표}`);
  const 기준 = 표기준.filter(r => 매체.includes(r.매체)), 통과 = 통과읽기(표글).filter(r => 매체.includes(r.매체));
  const 기준모음 = fs.existsSync(모음파일) ? 모음읽기(fs.readFileSync(모음파일, 'utf8'), 매체) : { 지적: [], 통과: [] };
  return { 글: 기준글(기준, 통과, 기준모음), 지적수: 기준.length + 기준모음.지적.length, 통과수: 통과.length + 기준모음.통과.length };
}

/** 묶음 답 파일 이름 — 묶음 안 그림 · 지시문이 같을 때만 같은 이름(다시 부를 때 이어 받고, 묶음이 바뀌면 새로 보낸다). */
function 묶음이름(k, 지시, 그림들) {
  const h = crypto.createHash('sha1').update(지시);
  for (const f of 그림들) { try { h.update(fs.readFileSync(f)); } catch { h.update(String(f)); } }
  return `${k}_${h.digest('hex').slice(0, 6)}`;
}

function 편타사맹검점검(편, 눈) {
  if (!편) return;
  const 묶음 = { dir: path.resolve(편) };
  const 정보 = 관문.편집참여확인(묶음);
  const 참여모델 = 정보.참여;
  if (관문.미확인컷차단인가(정보)) {
    throw new Error('이 편은 일부 컷의 편집 주전이 비어 있어 제작 참여 모델을 확정할 수 없다 — 컷표에 전 컷 편집 주전 또는 컨셉을 먼저 적는다');
  }
  if (!참여모델.size) return;
  if (관문.눈차단됨(눈, 참여모델)) {
    const 후보들 = (눈 === 카본기록키 ? 관문.대체눈 : [카본기록키, ...관문.대체눈]).filter((x) => !관문.눈차단됨(x, 참여모델));
    const 안내 = 후보들.length ? ` — 참여하지 않은 타사 눈(${후보들[0] === 카본기록키 ? '기본 카본' : `--눈 ${후보들[0]}`})을 쓴다` : '';
    const 소속 = 관문.눈회사(눈) || 눈;
    throw new Error(`이 편은 ${소속}가 후반 편집에 참여해 자기 결과물을 독립 맹검할 수 없다(${눈 === 카본기록키 ? '기본 눈 카본' : `--눈 ${눈}`})${안내}`);
  }
}

function 기록영상일치(기록, 영상기준) {
  if (!영상기준) return true;
  const 목록 = 배열(기록?.영상).filter(v => v && (v.해시 || v.파일 || v.이름));
  if (!목록.length) return false;
  let 기준해시 = typeof 영상기준 === 'object' && typeof 영상기준.해시 === 'string' && 영상기준.해시 ? 영상기준.해시 : null;
  if (!기준해시 && typeof 영상기준 === 'string' && fs.existsSync(영상기준)) {
    try { 기준해시 = 영상재기(영상기준).해시; } catch { 기준해시 = null; }
  }
  // GF1: 영상 해시를 확인할 수 없으면(경로 부재 · 불리언 true 등) 동일 영상 검증 불가이므로 컷 제외에 쓰지 않는다.
  if (!기준해시) return false;
  return 목록.some(v => Boolean(v.해시 && v.해시 === 기준해시));
}

function 카본비교기록(편, 눈, 작업) {
  if (!편 || 눈 === 카본기록키) return null;
  if (관문.카본편집인가({ dir: path.resolve(편) })) return null;
  return 지난기록읽기(편, 관문.기록이름, { 작업 });
}
function 카본제외기록(아르곤기록, 영상기준 = null) {
  if (!아르곤기록?.기록) return null;
  // 최종 영상(--영상)을 타사 대체 눈으로 볼 때, 영상 칸이 없거나 해시가 다른 카본 기록은 컷 제외에 쓰지 않는다(GC5 · Q16).
  if (영상기준 && !기록영상일치(아르곤기록.기록, 영상기준)) return null;
  return 아르곤기록;
}

function 제외카본유효검증(새화면들, 아르곤본, 현재아르곤) {
  if (!아르곤본 || !아르곤본.size) return [];
  if (!현재아르곤?.기록) return [...아르곤본.keys()];
  const 격자 = 현재아르곤.격자 || new Map();
  const 판정맵 = new Map(배열(현재아르곤.기록.낱장).filter(x => 낱장눈(x, 현재아르곤.기록) === 카본기록키).map(x => [String(x.번호), x]));
  const 전체화면 = 배열(현재아르곤.기록.화면);
  const 판정화면 = 전체화면.filter(x => 판정맵.has(String(x.번호)));
  const 사라짐 = [];
  for (const n of 아르곤본.keys()) {
    const h = 새화면들.find(x => x.번호 === n);
    if (!h) { 사라짐.push(n); continue; }
    // 현재 카본 기록에 같은 이름의 컷이 있으면 그 컷의 그림과 판정을 먼저 대조하고, 다른 컷의 옛 지문으로 대체하지 않는다(GC7).
    const 같은이름들 = h.컷 ? 전체화면.filter(x => x.컷 === h.컷) : [];
    if (같은이름들.length) {
      const 일치 = 같은이름들.some(x => 판정맵.has(String(x.번호)) && 같은컷(h, x, 격자.get(String(x.컷))));
      if (!일치) 사라짐.push(n);
      continue;
    }
    const 지문일치 = 판정화면.some(x => h.지문 && x.지문 && x.지문 === h.지문);
    if (!지문일치) 사라짐.push(n);
  }
  return 사라짐;
}

function 지난맹검기록(편, 기록파일, { 작업, 영상 }) {
  const 읽은 = 지난기록읽기(편, 기록파일, { 작업 });
  // 최종 영상(--영상)을 볼 때, 영상 칸이 없는 옛 콘티 정지 그림 기록은 카본·타사 눈 모두 이어붙이지 않는다(GC6 · GA10).
  // 재렌더(V1 → V2)에서 안 바뀐 컷의 격자 이어받기(P1-미1)는 유지한다.
  if (편 && 영상 && 읽은?.기록 && !배열(읽은.기록.영상).length) {
    return { 기록: null, 격자: new Map() };
  }
  return 읽은;
}

async function main(argv, 손 = {}) {
  if (argv.includes('--견줌만') || argv.includes('--견줌되돌려')) return require('./lib/견줌.js').명령(argv, 손);
  const o = 인자(argv);
  if (o.적중시험) return 적중시험(o, 손);
  const 기록파일 = o.눈 === 카본기록키 ? 관문.기록이름 : 관문.대체이름;
  편타사맹검점검(o.편, o.눈);
  if (o.받기 || o.막힘) return opus받기(o, 손);
  if (o.눈 === 'gpt' && !적중요약('gpt', 손.적중파일)) throw new Error('GPT 적중을 아직 안 쟀다 — node tools/미학맹검.js --적중시험 .tmp/맹검눈가림_20261108 --눈 gpt (11-10 설계 18: 지난 기각 사례로 적중을 먼저 잰다)');

  // 영상 — 띠를 뽑기 전에 재고(ⓓ), 순간 규칙(셋 · 첫 장면 · 끝 장면 — ⓑ)을 본다
  let 영상잼 = null, 순간예외 = null, 정보 = null;
  if (o.영상) {
    영상잼 = 영상재기(o.영상);
    정보 = (손.영상정보 || 그림눈.영상정보)(o.영상);
    const 모자람 = 순간모자람(o.순간, 정보.길이);
    if (모자람.length && !o.순간예외) {
      throw new Error(`--영상 맹검은 순간 ${순간최소}개 이상 · 첫 장면(앞 ${첫장면초}초 안) · 끝 장면(끝 ${끝장면초}초 안)을 넣는다(11-11) — ${모자람.join(' · ')}. `
        + `영상 ${정보.길이.toFixed(2)}초 예: --순간 1::첫 장면 --순간 <가운데>::… --순간 ${Math.max(0, 정보.길이 - 1.5).toFixed(2)}::끝 장면. 정말 못 채우면 --순간예외 "<까닭>"(기록에 남는다)`);
    }
    if (모자람.length) 순간예외 = { 까닭: o.순간예외, 모자람 };
    else if (o.순간예외) console.log('  (--순간예외: 순간 규칙을 다 채웠다 — 까닭은 쓰지 않는다)');
  }

  // 기본 이름에 프로세스 번호를 붙인다(11-16) — 분까지만 쓰던 이름은 같은 분에 시작한 두 세션이 공용 작업본의 같은 폴더를 써서
  // 한쪽의 결과.md · 마스코트대조.jpg를 다른 쪽이 덮었다(LAB M51 맹검-202611161153이 다른 편의 그림과 답으로 바뀜).
  const 이름 = o.이름 || `맹검-${new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 16).replace(/[-:T]/g, '')}${o.눈 === 카본기록키 ? '' : `-${o.눈}`}-p${process.pid}`;
  const 폴더 = path.join(손.작업뿌리 || 작업뿌리(), 이름);
  fs.mkdirSync(폴더, { recursive: true });
  const 기준 = 기준만들기(o.매체);
  const 기준파일 = path.join(폴더, '유호님_기준.md');
  fs.writeFileSync(기준파일, 기준.글);

  // 화면 — 띠(--영상 --순간) · 마스코트 대조 · 그림
  const 후보 = o.순간.length ? 띠화면만들기(o, 폴더, { ...손, 영상정보: () => 정보 }).후보 : [];
  if (o.영상) { const 바 = 영상바뀜(영상잼); if (바) throw new Error(`띠를 뽑는 사이 영상이 바뀌었다(${바}) — 렌더가 끝난 뒤 다시 부른다`); }
  const 쓴컷 = new Map();
  for (const g of o.그림) {
    const 원 = path.resolve(g.파일); if (!fs.existsSync(원)) throw new Error(`그림이 없다: ${g.파일}`);
    const 기본 = path.basename(원).replace(/\.[^.]+$/, '');
    const n = (쓴컷.get(기본) || 0) + 1; 쓴컷.set(기본, n);
    후보.push({ 파일: 원, 컷: n > 1 ? `${기본}#${n}` : 기본, 종류: '그림', 설명: g.설명 || o.무엇 });
  }
  const 지문셈 = 손.격자 || ((f) => 그림눈.격자(f, 손.ffmpeg || 그림눈.ffmpeg돌리기));
  const 화면들 = 후보.map((h, i) => {
    const 번호 = String(i + 1).padStart(2, '0'); const 새 = path.join(폴더, `화면${번호}${path.extname(h.파일).toLowerCase()}`);
    if (path.resolve(h.파일) !== path.resolve(새)) fs.copyFileSync(h.파일, 새);
    let 격자 = null;
    try { 격자 = 지문셈(새); } catch (e) { console.error(`  (지문 못 냄 — 이어받기 없이 보낸다: ${path.basename(h.파일)} · ${e.message})`); }
    return { ...h, 번호, 보낸파일: 새, 설명: 자르기(맨글(h.설명), 220), 지문: 그림눈.파일해시(새), 격자 };
  });
  const 번호of = 파일 => 화면들.find(h => h.파일 === path.resolve(파일))?.번호;
  const 쌍들 = o.쌍.map(([a, b]) => { const x = 번호of(a), y = 번호of(b); if (!x || !y) throw new Error(`--쌍의 그림이 목록에 없다: ${a}, ${b}`); return [x, y]; });
  const 쌍번호 = new Set(쌍들.flat());

  // 지난 판정 이어받기 — 같은 눈의 지난 기록(같은 그림이면 이름이 달라도), 그리고 대체 눈이면 카본이 이미 본 컷은 뺀다
  const 작업 = path.dirname(폴더);
  const 영상기준 = 영상잼 || o.영상 || null;
  const 지난 = 지난맹검기록(o.편, 기록파일, { 작업, 영상: 영상기준 });
  const 옮김 = 이어받기(화면들, 지난, { 쌍번호, 다시모두: o.다시모두, 눈: o.눈 });
  const 직시청 = o.눈 === 'gpt' && !o.정지만 && (손.아스트라영상묻기 || !손.GPT묻기);
  // 같은 정지 띠라도 사이 프레임과 소리가 다를 수 있다. 정지 지문만으로 직시청을 대신하지 않는다.
  if (직시청) for (const h of 화면들) if (클립원천(o, h, 정보)) 옮김.delete(h.번호);
  const 아르곤지난 = 카본비교기록(o.편, o.눈, 작업);
  const 아르곤제외 = 카본제외기록(아르곤지난, 영상기준);
  const 아르곤본 = 아르곤제외 ? 이어받기(화면들, 아르곤제외, { 쌍번호, 눈: 카본기록키 }) : new Map();
  // 대체 눈이 볼 화면은 카본 기록의 같은 컷과 같은 그림이어야 한다(P1-미2) — 다른 영상(--영상을 다른 판 영상으로) · 다시 렌더한 판을 카본보다 먼저 대체 눈에게 보이면 멈춘다
  if (o.눈 !== 카본기록키) {
    const 엇 = 재료엇갈림(화면들, 아르곤본, 아르곤지난);
    if (엇.length) throw new Error(`대체 눈에게 보일 화면이 지금 카본 기록의 같은 컷과 다른 그림이다(${엇.join(', ')}) — 카본이 본 것과 같은 --영상 · --순간 · 그림으로 부른다(다시 렌더했으면 카본 맹검부터 다시). 부르지 않고 기록하지 않는다`);
  }
  const 대상 = 화면들.filter(h => !아르곤본.has(h.번호));
  const 보낼 = 대상.filter(h => !옮김.has(h.번호)).map(h => h.번호);
  // 지난 기록에서 이번에 안 볼 화면 · --뺌을 미리 알린다(기다리기 전에)
  const 미리 = 지난정리(화면들, 지난, { 눈: o.눈, 뺌: o.뺌, 아르곤: 아르곤지난, 다음번호: 화면들.length + 1 });
  if (미리.뺌못찾음.length) console.log(`  --뺌 ${미리.뺌못찾음.join(', ')}: 지난 기록에서 이번에 안 볼 화면 가운데 없다 — 무시한다(이번 목록에 있거나 다른 눈의 기록)`);
  if (미리.남김화면.length) console.log(`  이번 목록에 없는 지난 화면 ${미리.남김화면.length}장 — 옛 판정 그대로 「이번에 안 봄」으로 남긴다: ${미리.남김화면.map(h => `${h.컷 || `옛 ${h.옛번호}번`}(${미리.남김낱장.find(x => x.번호 === h.번호)?.판정 || '답 없음'})`).join(' · ')}. 정말 빼려면 --뺌 "<컷 또는 옛 번호>=<까닭>"(컷 이름이 없는 11-10 전 기록은 옛 번호로)`);
  if (미리.뺌.length) console.log(`  뺀다: ${미리.뺌.map(x => `${x.컷 || x.번호}(옛 ${x.판정 || '답 없음'}) 「${x.까닭}」`).join(' · ')}`);
  // 마감 때 유효한 쌍 답과 대어, 답을 못 받은 쌍을 「빠진쌍」에 적는다
  const 물을쌍 = 쌍들.filter(([a, b]) => 보낼.includes(a) && 보낼.includes(b));
  o.요청쌍 = 물을쌍.map(([a, b]) => `${a}-${b}`);
  const 묶음들 = 묶음나누기(보낼, 물을쌍);
  const 작업들 = 묶음들.map((묶음, k) => {
    const 이 = 화면들.filter(h => 묶음.includes(h.번호)); const 이쌍 = 쌍들.filter(([a, b]) => 묶음.includes(a) && 묶음.includes(b));
    let 지시 = 지시문(이, 이쌍, { 의도: o.의도 });
    if (지시.length > 지시문한도) { for (const h of 이) h.설명 = 자르기(h.설명, 120); 지시 = 지시문(이, 이쌍, { 의도: o.의도 }); }
    if (지시.length > 지시문한도) throw new Error(`지시문 ${지시.length}자 — ${지시문한도}자 안으로(설명 · --의도를 줄인다)`);
    const 클립들 = 직시청 ? 이.flatMap(h => {
      const 원천 = 클립원천(o, h, 정보);
      return 원천 ? [{ 원천, 번호: h.번호 }] : [];
    }) : [];
    // 옛 정지 답이나 재렌더 전 답이 같은 이름으로 남아 있어도 읽지 않는다.
    const 시청키 = 클립들.length ? JSON.stringify(['astra-video', ...클립들.map(({ 원천, 번호 }) =>
      [번호, 영상잼.해시, 원천.시작, 원천.길이])]) : '';
    const 꼬리 = 묶음이름(k + 1, 지시 + 시청키, 이.map(h => h.보낸파일));
    const 지시파일 = path.join(폴더, `지시_${꼬리}.md`); fs.writeFileSync(지시파일, 지시);
    const 답 = path.join(폴더, o.눈 === 카본기록키 ? `답_${꼬리}.md` : `${o.눈}_답_${꼬리}.md`);
    const 작업 = path.join(폴더, `작업_${꼬리}.json`);
    // 사라지면: 보통 — 보낸 글이 사라진 뒤 한 번 다시 보낼 때만 사고 수준 「보통」(12-05 유호님 「그렇게 해」, 아르곤웹 작업 파일)
    fs.writeFileSync(작업, JSON.stringify({ files: [...이.map(h => h.보낸파일), 기준파일], promptFile: path.basename(지시파일), out: path.basename(답), 사라지면: '보통' }, null, 1));
    return { k: k + 1, 번호들: 묶음, 이, 지시, 작업, 답, 꼬리, 클립들 };
  });
  fs.writeFileSync(path.join(폴더, '화면.json'), JSON.stringify(화면들.map(({ 번호, 컷, 파일, 설명, 종류, 지문, 격자 }) => ({ 번호, 컷, 파일, 설명, 종류, 지문, 격자 })), null, 1));
  fs.writeFileSync(path.join(폴더, '묶음.json'), JSON.stringify({ 판: 3, 눈: o.눈, 이름, 편: o.편 ? path.resolve(o.편) : null, 영상: o.영상 ? path.resolve(o.영상) : null, 영상잼, 순간예외, 의도: o.의도,
    ...(o.뺌.length ? { 뺌: o.뺌 } : {}), ...(o.요청쌍.length ? { 요청쌍: o.요청쌍 } : {}), 표식: o.눈 === 'opus',
    묶음: 작업들.map(w => ({ k: w.k, 번호들: w.번호들, 답: path.basename(w.답), 꼬리: w.꼬리 })), 옮김: [...옮김.values()], 아르곤본: [...아르곤본.keys()] }, null, 1));
  console.log(`미학 맹검 ${이름} · ${눈머리[o.눈]}: 화면 ${화면들.length}장(띠 ${화면들.filter(h => h.종류 === '띠').length} · 마스코트 ${화면들.filter(h => h.종류 === '마스코트').length}) · 지난 판정 이어받음 ${옮김.size}${o.눈 === 카본기록키 ? '' : ` · 카본이 본 컷 ${아르곤본.size}장 뺌`} · 보낼 ${보낼.length}장 · 대화 ${작업들.length}개 · 지적 ${기준.지적수}줄 · 통과 ${기준.통과수}줄 → ${폴더}`);
  if (o.준비만) { console.log(작업들.map(w => w.작업).join('\n')); return 0; }

  // 부르기
  const 막힘 = [];
  const 시도 = [];
  if (o.눈 === 'opus') {
    for (const w of 작업들) fs.writeFileSync(path.join(폴더, `opus_질문_${w.꼬리}.md`), opus질문(w.지시, w.이.map(h => h.보낸파일), 기준파일, w.답, w.꼬리));
    const 받기줄 = `  node tools/미학맹검.js --눈 opus --받기 ${인용(폴더)} --편 ${o.편 ? 인용(o.편) : '<편 폴더>'}\n  하위 에이전트도 못 돌면: node tools/미학맹검.js --눈 opus --막힘 "<첫 줄>" --편 ${o.편 ? 인용(o.편) : '<편 폴더>'}`;
    console.log(`재료만 만들었다(세션 차례) — 묶음마다 Agent(model: opus)에게 ${path.join(폴더, 'opus_질문_<묶음>.md')}를 그대로 주고 답을 opus_답_<묶음>.md에 쓰게 한 뒤:\n${받기줄}\n${작업들.map(w => `  ${path.join(폴더, `opus_질문_${w.꼬리}.md`)}`).join('\n')}`);
    return 4;
  }
  if (o.눈 === 카본기록키 && 작업들.length) {
    const 꺼짐 = await (손.줄꺼짐 || 줄꺼짐)();
    if (꺼짐) {
      console.log(`  카본(Gemini) 줄을 쓸 수 없다(${꺼짐.첫줄}) — 보내지 않고 막힘으로 적는다. 대체 눈: --눈 gpt`);
      for (const w of 작업들) 막힘.push({ 묶음: w.k, 화면: w.번호들, ...꺼짐 });
    } else {
      const 꼬리 = await (손.아르곤부르기 || 아르곤부르기)(작업들);
      for (const w of 작업들) { const m = 막힘읽기(w.답, 꼬리, path.basename(w.작업, '.json')); if (m) 막힘.push({ 묶음: w.k, 화면: w.번호들, ...m }); }
    }
  }
  if (o.눈 === 'gpt') {
    const 묻기 = 손.GPT묻기 || 그림눈.GPT묻기;
    for (const w of 작업들) {
      // 같은 묶음(같은 그림 · 같은 지시문)의 GPT 답 파일이 이미 있다 — 그때 부른 답을 쓴다(지금 부른 것처럼 적지 않는다)
      // 그때 받은 길은 곁 파일(<답>.길.json)에서 읽는다 — 곁 파일이 없는 옛 앞답은 「모름」으로 적어 지금 부른 답(경로 없음 = 구독)과 섞지 않는다
      if (fs.existsSync(w.답) && 마지막JSON(fs.readFileSync(w.답, 'utf8'))) { 시도.push({ 눈: 'gpt', 결과: '받음', ...앞답길(w.답), 때: new Date(fs.statSync(w.답).mtimeMs).toISOString(), 묶음: w.k, 앞답: true }); continue; }
      const 글 = GPT글(w.지시, 기준.글);
      const r = w.클립들.length ? await 클립묻기(w, 글, 영상잼, 손)
        : await 묻기({ 그림들: w.이.map(h => h.보낸파일), 글, 답파일: w.답 });
      console.log(`  GPT 묶음 ${w.k}: ${r.결과}${r.결과 === '받음' ? '' : ` — ${r.꼴} · ${r.첫줄}`} (${r.초}초)`);
      const 길 = GPT길(r);   // 막힘(거절)으로 바꾸기 전에 뽑는다 — API 크레딧을 쓰고 JSON 없는 거절이 와도 길이 남는다
      if (r.결과 === '받음' && !마지막JSON(r.답)) { r.결과 = '막힘'; r.꼴 = '거절'; r.첫줄 = 자르기(맨글(r.답), 200); }
      if (r.결과 === '받음') fs.writeFileSync(`${w.답}.길.json`, `${JSON.stringify(길)}\n`);
      시도.push({ 눈: 'gpt', 결과: r.결과, ...(r.결과 === '막힘' ? { 꼴: r.꼴, 첫줄: r.첫줄 } : {}), ...길, 때: new Date().toISOString(), 묶음: w.k });
      if (r.결과 === '막힘') { 막힘.push({ 묶음: w.k, 화면: w.번호들, 꼴: r.꼴, 보낸때: KST시각(), 첫줄: r.첫줄 }); if (r.꼴 === '계정 없음') break; }
    }
  }
  return 마무리(o, { 이름, 폴더, 화면들, 작업들, 옮김, 아르곤본, 막힘, 시도, 영상잼, 순간예외, 적중파일: 손.적중파일 });
}

function 포집미학맹검판정(o, { 이름, 화면들 = [], 모음, 반복약점, spoolDir }, opts = {}) {
  return capturePrivateDecision(() => {
    if (o.적중시험 || !Array.isArray(모음?.낱장) || !모음.낱장.length) return null;
    const eye = o.눈 === 'gpt' || o.눈 === 'opus' ? o.눈 : 'carbon';
    const count = verdict => Math.min(999, 모음.낱장.filter(x => x.판정 === verdict).length);
    const shipAsIsCount = count('그대로 냄'), fixThenShipCount = count('고쳐서 냄'), rejectCount = count('기각');
    if (!shipAsIsCount && !fixThenShipCount && !rejectCount) return null;
    const media = 화면들.map(h => h.지문 || '').join(':');
    return {
      source: 'blind_aesthetic', businessUnit: 'CONTENTS', taskSignature: 'taste.blind_aesthetic.verdict',
      executionLayer: 'L2_SYSTEM2_LLM', provider: `${eye}-blind-eye`,
      stateSnapshot: {
        targetDigest: sha256Hex(String(o.편 || 이름 || '')), eye, itemCount: Math.min(999, 모음.낱장.length),
        pairCount: Math.min(999, Array.isArray(모음.쌍) ? 모음.쌍.length : 0),
        repeatedWeaknessCount: Math.min(999, Array.isArray(반복약점) ? 반복약점.length : 0),
      },
      candidateActions: ['ship_as_is', 'fix_then_ship', 'reject'],
      chosenAction: {
        verdict: rejectCount ? 'reject' : fixThenShipCount ? 'fix_then_ship' : 'ship_as_is',
        shipAsIsCount, fixThenShipCount, rejectCount,
      },
      seed: `blind_aesthetic:${o.눈}:${o.편 || 이름}:${media}`,
    };
  }, opts.spoolDir ?? spoolDir);
}

/** 답 모으기 → 결과 파일 · 편 기록. */
function 마무리(o, { 이름, 폴더, 화면들, 작업들, 옮김, 아르곤본, 막힘, 시도, 영상잼 = null, 순간예외 = null, 적중파일: 적중쪽 = 적중파일 }) {
  // ⓓ — 띠를 뽑은 뒤(기다리는 사이) 영상이 바뀌었으면 이 답은 지금 영상의 것이 아니다: 기록하지 않는다
  const 바 = 영상바뀜(영상잼);
  if (바) {
    console.error(`맹검하는 사이 영상이 바뀌었다(${바}) — 이 답은 지금 영상을 본 것이 아니라 결과 · 편 기록을 쓰지 않는다. 바뀐 판으로 다시 맹검한다(안 바뀐 컷은 지난 판정을 이어받는다).`);
    return 2;
  }
  try {
    편타사맹검점검(o.편, o.눈);
  } catch (e) {
    console.error(`${e.message} — 결과 · 편 기록을 쓰지 않는다.`);
    return 2;
  }
  if (o.편 && 관문.카본편집인가({ dir: path.resolve(o.편) }) && 아르곤본.size) {
    console.error(`맹검하는 사이 카본 편집 편으로 바뀌어 카본이 본 컷(${[...아르곤본.keys()].join(', ')})이 빠진 부분 결과는 기록하지 않는다 — 전체 화면으로 다시 맹검한다.`);
    return 2;
  }
  const 기록파일 = o.눈 === 카본기록키 ? 관문.기록이름 : 관문.대체이름;
  const 답들 = 작업들.map(w => (fs.existsSync(w.답) ? 마지막JSON(fs.readFileSync(w.답, 'utf8')) : null));
  const 대상 = 화면들.filter(h => !아르곤본.has(h.번호));
  const 새 = 답모으기(답들, 작업들.flatMap(w => w.번호들), 작업들.map(w => w.번호들));
  if (새.묶음밖?.length) console.log(`  묶음 밖 번호를 적은 답 줄은 버렸다(한 대화에 보낸 화면만 받는다 — 답 못 받은 화면으로 남는다): ${새.묶음밖.map(x => `묶음 ${x.묶음} ${x.번호 || `쌍 ${x.쌍}`}`).join(' · ')}`);
  const 낱장 = new Map([...옮김.entries(), ...새.낱장.map(x => [x.번호, { ...x, 눈: o.눈 }])]);

  // ⓐ 지난 기록 정리 — 이번에 안 본 화면은 옛 판정 그대로 남기고, --뺌은 까닭과 함께 적고, 다시 물은 화면에는 덮은 옛 판정을 단다
  const 작업 = path.dirname(폴더);
  const 영상기준 = 영상잼 || o.영상 || (화면들.some(영상화면) ? true : null);
  const 지난 = 지난맹검기록(o.편, 기록파일, { 작업, 영상: 영상기준 });
  const 아르곤지금 = 카본비교기록(o.편, o.눈, 작업);
  // 대체 눈의 답을 받는 사이 카본 기록이 다른 그림·다른 영상·정지 콘티로 바뀌었거나 사라졌으면(다시 렌더 · 다시 맹검) 이 답은 지금 카본 기록과 맞지 않는다(P1-미2 · Q20)
  if (o.눈 !== 카본기록키) {
    const 사라진카본 = 제외카본유효검증(화면들, 아르곤본, 카본제외기록(아르곤지금, 영상기준));
    if (사라진카본.length) { console.error(`대체 눈에서 카본 판정으로 제외한 화면(${사라진카본.join(', ')})의 현재 유효한 카본 기록이 사라졌거나 정지 콘티 기록으로 바뀌었다 — 결과 · 편 기록을 쓰지 않는다. 전체 화면으로 대체 눈을 다시 부른다.`); return 2; }
    const 엇 = 재료엇갈림(화면들, 아르곤본, 아르곤지금);
    if (엇.length) { console.error(`대체 눈이 본 화면이 지금 카본 기록의 같은 컷과 다른 그림이다(${엇.join(', ')}) — 결과 · 편 기록을 쓰지 않는다. 카본이 본 것과 같은 --영상 · --순간 · 그림으로 대체 눈을 다시 부른다.`); return 2; }
  }
  const 정리 = 지난정리(화면들, 지난, { 눈: o.눈, 뺌: o.뺌 || [], 아르곤: 아르곤지금, 다음번호: 화면들.length + 1 });
  const 앞판정빠짐 = new Map();
  for (const [n, 앞] of 정리.앞판정) {
    if (옮김.has(n) || !대상.some(h => h.번호 === n)) continue;
    if (낱장.has(n)) 낱장.set(n, { ...낱장.get(n), 앞판정: 앞 }); else 앞판정빠짐.set(n, 앞);
  }
  if (정리.안옮김.length) console.log(`  지난 대체 판정 가운데 지금 카본 기록에서 다른 그림이 된 컷은 옮기지 않았다: ${정리.안옮김.join(', ')}`);
  const 모음 = {
    낱장: [...대상.map(h => 낱장.get(h.번호)).filter(Boolean), ...정리.남김낱장],
    쌍: 새.쌍,
    빠짐: [...대상.map(h => h.번호).filter(n => !낱장.has(n)), ...정리.남김빠짐],
  };
  const 막힘모두 = [...막힘, ...(o.눈 === 카본기록키 ? 정리.남김막힘 : [])];
  // 요청했는데 유효한 쌍 답(고름이 두 번호 가운데 하나)이 오지 않은 쌍
  const 쌍키 = (k) => (쌍번호풀기(k) || [String(k)]).sort().join('-');
  const 답받은쌍 = new Set(새.쌍.filter(p => 쌍번호풀기(p.쌍)?.includes(String(p.고름 ?? '').trim().padStart(2, '0'))).map(p => 쌍키(p.쌍)));
  const 빠진쌍 = 배열(o.요청쌍).filter(k => !답받은쌍.has(쌍키(k)));
  if (빠진쌍.length) console.log(`  ⚠ 답을 못 받은 쌍 ${빠진쌍.join(', ')} — 요청한 쌍의 유효한 답이 없다. 결과 「빠진쌍」에 적는다 — 그 쌍을 다시 묻는다`);
  // 반복 약점(12-06) — 결과를 덮어쓰기 전에 직전 기록(같은 편의 이 눈 기록, 편이 없으면 같은 작업 폴더의 결과 JSON)과 댄다
  const 직전 = 지난?.기록 || (!o.편 ? 읽은JSON(path.join(폴더, 결과이름(o.눈, 'json'))) : null);
  const 반복약점 = 반복약점찾기(직전, { 화면: 공개화면(대상), 낱장: 모음.낱장 });
  const 시작 = new Date().toISOString();
  const 남김결과 = 정리.남김화면.map(h => ({ ...h, 격자: (h.컷 && 정리.남김격자.get(String(h.컷))) || null }));
  // 결과 파일은 눈마다 따로(P1-미1) — 같은 --이름을 두 눈이 써도 서로의 격자 · 결과 글을 덮지 않는다
  const 결과글파일 = path.join(폴더, 결과이름(o.눈, 'md'));
  fs.writeFileSync(path.join(폴더, 결과이름(o.눈, 'json')), JSON.stringify({ 이름, 눈: o.눈, 의도: o.의도, 화면: [...화면들.map(({ 번호, 컷, 파일, 설명, 종류, 지문, 격자 }) => ({ 번호, 컷, 파일, 설명, 종류, 지문, 격자 })), ...남김결과],
    ...모음, 막힘: 막힘모두, 시도, 아르곤본: [...아르곤본.keys()], ...(정리.뺌.length ? { 뺌: 정리.뺌 } : {}), ...(순간예외 ? { 순간예외 } : {}), ...(빠진쌍.length ? { 빠진쌍 } : {}), 반복약점 }, null, 1));
  fs.writeFileSync(결과글파일, 결과글(이름, [...화면들, ...정리.남김화면], 모음, { 눈: o.눈, 막힘: 막힘모두, 뺌: 정리.뺌, 반복약점, 빠진쌍 }));
  if (o.편) {
    if (o.눈 !== 카본기록키 && !대상.length) {
      console.log(`  대체 눈이 볼 화면이 없다(카본이 다 봤다) — 게시/${관문.대체이름}를 쓰지 않는다`);
    } else {
      const 답파일 = 작업들.filter(w => fs.existsSync(w.답)).map(w => ({ 묶음: w.k, 파일: path.basename(w.답), 지문: 그림눈.파일해시(w.답) }));
      // 「영상」은 그 영상에서 뽑은 띠 · 마스코트 대조를 이 기록이 다룰 때만(ⓒ), 값은 띠를 뽑을 때 잰 것(ⓓ)
      const 영상본 = Boolean(영상잼) && 대상.some(영상화면);
      const 공통 = { 판: 3, 만든때: 시작, 이름, 눈: o.눈, 결과: 저장소경로(결과글파일), ...(o.의도 ? { 의도: o.의도 } : {}), ...(영상본 ? { 영상: 영상기록(영상잼) } : {}), ...(순간예외 ? { 순간예외 } : {}),
        ...(반복약점.length ? { 반복약점 } : {}), ...(빠진쌍.length ? { 빠진쌍 } : {}) };
      const 화면칸 = [...공개화면(대상).map(h => (앞판정빠짐.has(h.번호) ? { ...h, 앞판정: 앞판정빠짐.get(h.번호) } : h)), ...정리.남김화면];
      const 덧 = { ...(정리.뺌.length ? { 뺌: 정리.뺌 } : {}), ...(답파일.length ? { 답파일 } : {}) };
      if (o.눈 === 카본기록키) {
        편기록쓰기(o.편, 관문.기록이름, { ...공통, 화면: 화면칸, ...모음, ...(막힘모두.length ? { 막힘: 공개막힘(막힘모두) } : {}), ...덧 });
      } else {
        const P = 아르곤지금?.기록 || null;
        const 앞S = 지난?.기록 || null;
        const P만든 = Date.parse(P?.만든때 || '') || 0;
        const 이어시도 = 앞S && (Date.parse(앞S.만든때 || '') || 0) + 1000 >= P만든 ? 배열(앞S.시도) : [];
        // 시도는 실제로 부른 것만(ⓔ — 부르지 않은 실행에 「받음」을 지어 적지 않는다)
        편기록쓰기(o.편, 관문.대체이름, { ...공통, 화면: 화면칸, ...모음, 덮음: 대상.map(h => h.컷).filter(Boolean),
          적중: 적중요약(o.눈, 적중쪽), 시도: [...이어시도, ...시도.map(({ 묶음, ...t }) => t)],
          ...(P ? { 앞눈: { 눈: P.눈 || 카본기록키, 만든때: P.만든때 || null, ...(Array.isArray(P.막힘) ? { 막힘: P.막힘 } : {}) } } : {}), ...덧 });
      }
    }
  }
  포집미학맹검판정(o, { 이름, 화면들, 모음, 반복약점 });
  const 셈 = 판정들.map(p => `${p} ${모음.낱장.filter(x => x.판정 === p).length}`).join(' · ');
  console.log(`결과(${눈머리[o.눈]}): ${셈}${옮김.size ? ` · 지난 판정 이어받음 ${옮김.size}` : ''}${정리.남김화면.length ? ` · 이번에 안 봄 ${정리.남김화면.length}(옛 판정 그대로)` : ''}${정리.뺌.length ? ` · 뺌 ${정리.뺌.length}` : ''}${모음.빠짐.length ? ` · 답 없음 ${모음.빠짐.length}` : ''}${막힘.length ? ` · 막힘 ${막힘.map(m => m.꼴).join('/')}` : ''} → ${결과글파일}`);
  if (반복약점.length) console.log(`  ⚠ 같은 약점이 판을 넘어 이어 나왔다 ${반복약점.length}건 — 고친 판이나 짜임이 다른 판을 견준 뒤에 보인다(DESIGN 원칙 1):\n${반복약점.map(r => `    · ${반복한줄(r)}`).join('\n')}`);
  if (막힘.length && o.눈 === 카본기록키) console.log('  카본이 막혔다 — 같은 그림 · 같은 --영상 --순간에 --눈 gpt를 붙여 다시 부른다(GPT도 막히면 --눈 opus). 셋 다 막히면 예비편으로 바꾼다.');
  if (o.편 && o.눈 !== 카본기록키 && !대상.length) return 0;
  return 끝코드(모음);
}

/** --눈 opus --받기 <작업 폴더> | --막힘 "<첫 줄>" — 하위 에이전트 결과를 대체 기록으로 받는다. */
function opus받기(o, 손 = {}) {
  편타사맹검점검(o.편, 'opus');
  if (o.막힘) {
    const P = 카본비교기록(o.편, 'opus', null)?.기록 || null;
    const 앞S = 지난기록읽기(o.편, 관문.대체이름)?.기록 || null;
    const P만든 = Date.parse(P?.만든때 || '') || 0;
    const 이어 = Boolean(앞S) && (Date.parse(앞S.만든때 || '') || 0) + 1000 >= P만든;
    const 이어시도 = 이어 ? 배열(앞S.시도) : [];
    const 지금 = new Date().toISOString();
    const 막힌줄 = { 눈: 'opus', 결과: '막힘', 꼴: '부르기 실패', 첫줄: 자르기(o.막힘, 200), 때: 지금 };
    let 기록;
    if (이어 && 배열(앞S.낱장).length) {
      // 판정이 든 대체 기록 — 판정 · 그 판정의 눈 · 만든때는 그대로 두고 시도만 덧붙인다(막힘 한 줄로 옛 판정이 새 기록처럼 보이지 않게 — 11-11 P1-4 탐침 X2)
      기록 = { ...앞S, 시도: [...이어시도, 막힌줄] };
    } else {
      const 바탕 = 이어 && 이어시도.length ? 앞S : { 판: 3, 화면: [], 낱장: [], 쌍: [], 빠짐: [] };
      const { 적중, ...남은 } = 바탕; // Opus는 적중을 안 쟀다 — 앞 눈(GPT)의 적중을 Opus 기록에 남기지 않는다(ⓔ)
      기록 = { ...남은, 만든때: 지금, 눈: 'opus', 시도: [...이어시도, 막힌줄],
        ...(P ? { 앞눈: { 눈: P.눈 || 카본기록키, 만든때: P.만든때 || null, ...(Array.isArray(P.막힘) ? { 막힘: P.막힘 } : {}) } } : {}) };
    }
    const 파일 = 편기록쓰기(o.편, 관문.대체이름, 기록);
    console.log(`Opus 막힘을 적었다 → ${파일}`);
    return 2;
  }
  const 폴더 = fs.existsSync(path.resolve(o.받기)) ? path.resolve(o.받기) : path.join(손.작업뿌리 || 작업뿌리(), o.받기);
  const 묶음 = JSON.parse(fs.readFileSync(path.join(폴더, '묶음.json'), 'utf8'));
  const 화면들 = JSON.parse(fs.readFileSync(path.join(폴더, '화면.json'), 'utf8')).map(h => ({ ...h, 보낸파일: path.join(폴더, `화면${h.번호}${path.extname(h.파일).toLowerCase()}`) }));
  if (묶음.눈 !== 'opus') throw new Error(`이 작업 폴더는 ${묶음.눈} 눈 재료다: ${폴더}`);
  // ⓕ 받은 답이 지금 재료(편 · 화면 지문)의 것인가 — 어긋나면 기록하지 않는다
  if (o.이름 && o.이름 !== path.basename(폴더) && o.이름 !== 묶음.이름) throw new Error(`이 재료는 다른 이름(${묶음.이름 || path.basename(폴더)})의 것이다 — --이름 ${o.이름}으로 받지 않는다`);
  if (!묶음.편) throw new Error(`이 재료에는 편이 없다(--편 없이 만든 재료) — --편 <편 폴더>를 주고 --눈 opus 재료를 다시 만든다: ${폴더}`);
  if (path.resolve(o.편) !== path.resolve(묶음.편)) throw new Error(`이 재료는 다른 편(${path.basename(묶음.편)})의 것이다 — ${path.basename(path.resolve(o.편))}에 기록하지 않는다`);
  const 바뀐재료 = 화면들.filter(h => !fs.existsSync(h.보낸파일) || (h.지문 && 그림눈.파일해시(h.보낸파일) !== h.지문));
  if (바뀐재료.length) throw new Error(`재료 그림이 만든 뒤 바뀌었거나 없다(화면 ${바뀐재료.map(h => h.번호).join(', ')}) — 기록하지 않는다: --눈 opus 재료를 다시 만든다`);
  const 아르곤본 = new Map((묶음.아르곤본 || []).map(n => [n, true]));
  if (관문.카본편집인가({ dir: path.resolve(o.편) }) && 아르곤본.size) {
    throw new Error(`카본 편집 편은 카본이 본 컷(${[...아르곤본.keys()].join(', ')})을 빼지 않고 전체 화면을 타사 눈으로 본다 — --눈 opus 재료를 다시 만든다`);
  }
  const 받기영상기준 = 묶음.영상잼 || 묶음.영상 || o.영상 || (화면들.some(영상화면) ? true : null);
  const 현재아르곤 = 카본비교기록(o.편, 'opus', path.dirname(폴더));
  const 사라진카본 = 제외카본유효검증(화면들, 아르곤본, 카본제외기록(현재아르곤, 받기영상기준));
  if (사라진카본.length) throw new Error(`재료에서 카본 판정으로 제외한 화면(${사라진카본.join(', ')})의 현재 유효한 카본 기록이 사라졌거나 정지 콘티 기록으로 바뀌었다 — 전체 화면으로 --눈 opus 재료를 다시 만든다. 기록하지 않는다`);
  const 엇 = 재료엇갈림(화면들, 아르곤본, 현재아르곤);
  if (엇.length) throw new Error(`재료 화면이 지금 카본 기록의 같은 컷과 다른 그림이다(${엇.join(', ')}) — 다시 렌더 · 다시 맹검하기 전의 재료다: 같은 --영상 --순간으로 --눈 opus 재료를 다시 만든다. 기록하지 않는다`);
  const 작업들 = 묶음.묶음.map(w => ({ k: w.k, 번호들: w.번호들, 답: path.join(폴더, w.답), 꼬리: w.꼬리 }));
  const 막힘 = [], 시도 = [], 엇답 = [];
  for (const w of 작업들) {
    const 답 = fs.existsSync(w.답) ? fs.readFileSync(w.답, 'utf8') : '';
    const j = 답 ? 마지막JSON(답) : null;
    if (j && 묶음.표식 && j.재료 !== w.꼬리) { 엇답.push(`묶음 ${w.k} 「재료」 ${j.재료 ? `${j.재료} — 이 재료는 ${w.꼬리}` : '없음'}`); continue; }
    시도.push({ 눈: 'opus', 결과: j ? '받음' : '막힘', ...(j ? {} : { 꼴: 답 ? '거절' : '답 없음', 첫줄: 답 ? 자르기(맨글(답), 200) : `답 파일이 없다: ${path.basename(w.답)}` }), 때: new Date().toISOString(), 묶음: w.k });
    if (!j) 막힘.push({ 묶음: w.k, 화면: w.번호들, 꼴: 답 ? '거절' : '답 없음', 보낸때: KST시각(), 첫줄: 시도[시도.length - 1].첫줄 });
  }
  if (엇답.length) throw new Error(`Opus 답이 이 재료의 것인지 맞지 않는다(${엇답.join(' · ')}) — 기록하지 않는다: 그 묶음의 opus_질문_<묶음>.md를 하위 에이전트에게 다시 준다`);
  const 옮김 = new Map((묶음.옮김 || []).map(x => [x.번호, x]));
  return 마무리({ ...o, 영상: 묶음.영상 || o.영상, 의도: 묶음.의도 || o.의도, 요청쌍: 배열(묶음.요청쌍), 뺌: [...배열(묶음.뺌), ...배열(o.뺌)] },
    { 이름: path.basename(폴더), 폴더, 화면들, 작업들, 옮김, 아르곤본, 막힘, 시도, 영상잼: 묶음.영상잼 || null, 순간예외: 묶음.순간예외 || null, 적중파일: 손.적중파일 });
}

if (require.main === module) { main(process.argv.slice(2)).then((c) => { process.exitCode = c; }, (e) => { console.error(e.message); process.exitCode = 2; }); }

module.exports = { 포집미학맹검판정, 인용, 쌍덩이, 쌍번호풀기, 쌍묶음더하기, 매체들, 기준읽기, 통과읽기, 모음읽기, 매체가르기, 기준글, 인자, 묶음나누기, 지시문, 답모으기, 끝코드, 결과글, 한대화, 저장소경로,
  띠간격, 띠프레임, 띠이름, 대조필터, 띠화면만들기, 이어받기, 같은컷, 지난기록읽기, 줄꺼짐, 막힘읽기, 채점, 적중요약, 적중시험, GPT글, opus질문, 묶음이름, main, 지시문한도,
  지난정리, 영상재기, 영상바뀜, 순간모자람, 아르곤부르기, 반복약점찾기 };
