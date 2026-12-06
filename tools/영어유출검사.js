#!/usr/bin/env node
'use strict';
/**
 * 영어유출검사 — 이 저장소에서 일한 최근 세션(Claude · Codex · Antigravity)의 답에서 한국어 대신 영어가 샌 자리를 세어 보인다.
 * 판별은 tools/lib/영어유출.js, 기록 찾기는 tools/lib/세션기록.js(회고뽑기와 같은 목록 · 같은 소속 판정)를 쓴다.
 *
 *   node tools/영어유출검사.js [--일수 14] [--ai claude,codex,antigravity] [--파일 <jsonl경로>]… [--json] [--저장소 <경로>] [--사례 5]
 *
 * 출력: AI별 · 문맥별(곁세션_전달 · 백그라운드_알림 · 문맥_압축_직후 · 영어_질문_선택지 · 정정_직후_재발 · 일반) · 갈래별 유출 건수,
 *   정정 직후 재발 건수, 세션별 상위 사례(세션 ID, AI, 문맥, 줄 번호, 가린 발췌). 기록 경로와 비밀값은 싣지 않는다. 종료 코드는 0(보고),
 *   인자 오류 2.
 * 시험 격리: 세션기록.js가 받는 SYNK_RETRO_PROJECTS · SYNK_RETRO_CODEX_HOME · SYNK_RETRO_GEMINI_HOME과 같은 뜻의
 *   SYNK_회고_기록폴더 · SYNK_코덱스_홈 · SYNK_제미나이_홈을 그대로 받는다(Claude 뿌리만 주면 실제 Codex · Antigravity 홈은 열지 않는다).
 * 시험: node --test tests/영어유출검사.test.js
 */
const path = require('node:path');
const { 세션기록목록 } = require('./lib/세션기록.js');
const { 기록분석, 문맥갈래, 비밀가리기, 메일가리기 } = require('./lib/영어유출.js');

const AI이름 = { claude: 'Claude', codex: 'Codex', antigravity: 'Antigravity' };
const 형식AI = (형식) => (형식 === 'Codex' ? 'codex' : 형식 === 'Antigravity' ? 'antigravity' : 'claude');
const 갈래들 = ['전면영어', '혼합영어문장', '영어선택지'];

const 사용법 = `사용법
  node tools/영어유출검사.js [--일수 14] [--ai claude,codex,antigravity] [--파일 <jsonl경로>]… [--json] [--저장소 <경로>] [--사례 5]
  --파일을 주면 그 기록만 본다(형식은 첫 줄로 짐작). 시험 격리: SYNK_회고_기록폴더 · SYNK_코덱스_홈 · SYNK_제미나이_홈(또는 SYNK_RETRO_*)`;

function 인자읽기(argv) {
  const o = { 일수: 14, ai: ['claude', 'codex', 'antigravity'], 파일: [], json: false, 사례: 5 };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const 값 = () => { if (i + 1 >= argv.length) throw new Error(`${a} 뒤에 값이 없다`); return argv[++i]; };
    if (a === '--일수') { o.일수 = Number(값()); if (!(o.일수 > 0)) throw new Error('--일수는 0보다 큰 수다'); }
    else if (a === '--ai') {
      o.ai = 값().split(',').map((x) => x.trim().toLowerCase()).filter(Boolean);
      const 모름 = o.ai.filter((x) => !AI이름[x]);
      if (모름.length || !o.ai.length) throw new Error(`--ai는 claude · codex · antigravity 가운데서 고른다(${모름.join(',')})`);
    } else if (a === '--파일') o.파일.push(path.resolve(값()));
    else if (a === '--저장소') o.저장소 = path.resolve(값());
    else if (a === '--사례') { o.사례 = Number(값()); if (!(o.사례 >= 0)) throw new Error('--사례는 0 이상의 수다'); }
    else if (a === '--json') o.json = true;
    else if (a === '--help' || a === '-h') o.도움말 = true;
    else throw new Error(`모르는 인자: ${a}`);
  }
  return o;
}

/** 세션기록목록 옵션: 한국어 이름의 시험 격리 변수를 SYNK_RETRO_*와 같은 뜻으로 받는다 */
function 목록옵션(o, env = process.env) {
  const 옵션 = { 저장소: o.저장소 || path.resolve(__dirname, '..') };
  if (env.SYNK_회고_기록폴더) 옵션.기록뿌리 = path.resolve(env.SYNK_회고_기록폴더);
  if (env.SYNK_코덱스_홈) 옵션.코덱스홈 = path.resolve(env.SYNK_코덱스_홈);
  if (env.SYNK_제미나이_홈) 옵션.제미나이홈 = path.resolve(env.SYNK_제미나이_홈);
  return 옵션;
}

/**
 * 세션 ID 가리기: --파일 이름에 든 메일 · 전화 · 토큰을 가린다. 차례는 메일 → 세션 UUID 보존 → 전화 · 비밀값이다.
 * 메일을 먼저 가려 UUID를 로컬파트로 쓴 메일(550e8400-…@example.com)도 통째로 [메일]이 되게 하고(GA10 r2), 남은 세션 UUID는
 * 자리표로 치워 두어 전화 · 긴 글자 가리기가 UUID 조각(…-a01000000000)을 먹지 않게 한다(GA7 r3).
 */
const UUID꼴 = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
function 세션가리기(이름) {
  const 보관 = [];
  const 메일뒤 = 메일가리기(String(이름 || ''));
  let 머리 = '\uE000';
  while (메일뒤.includes(머리)) 머리 += '\uE000';
  const 차례글 = (n) => [...String(n)].map((d) => String.fromCharCode(0xE100 + Number(d))).join('');
  const 자리 = 메일뒤.replace(UUID꼴, (m) => { 보관.push(m); return `${머리}${차례글(보관.length - 1)}\uE001`; });
  return 비밀가리기(자리).replace(new RegExp(`${머리}([\\uE100-\\uE109]+)\\uE001`, 'g'),
    (_, 칸) => 보관[Number([...칸].map((c) => c.charCodeAt(0) - 0xE100).join(''))] || '');
}

/**
 * 검사 → { 일수, 세션수, 답수, 유출수, 정정직후재발, AI별, 문맥별, 갈래별, AI문맥, 세션: [{ 세션, AI, 답수, 유출수, 사례 }], 못오름, 깨진줄 }
 */
function 검사(o = {}) {
  const 옵션 = { 일수: 14, ai: ['claude', 'codex', 'antigravity'], 파일: [], 사례: 5, ...o };
  const 이후 = Date.now() - 옵션.일수 * 86400000;
  const 못오름 = [];
  let 기록들;
  if (옵션.파일.length) 기록들 = 옵션.파일.map((p) => ({ 경로: p, 세션: path.basename(p).replace(/\.jsonl$/i, ''), 형식: undefined }));
  else 기록들 = 세션기록목록(목록옵션(옵션, 옵션.env || process.env), 못오름, 이후);
  const 영판 = (keys) => Object.fromEntries(keys.map((k) => [k, 0]));
  const 결과 = {
    일수: 옵션.일수, 세션수: 0, 답수: 0, 유출수: 0, 정정직후재발: 0,
    AI별: 영판(옵션.ai), 문맥별: 영판(문맥갈래), 갈래별: 영판(갈래들), AI문맥: {}, 세션: [], 못오름: 못오름.length, 깨진줄: 0,
  };
  for (const ai of 옵션.ai) 결과.AI문맥[ai] = 영판(문맥갈래);
  for (const f of 기록들) {
    let r;
    try { r = 기록분석(f.경로, f.형식); } catch (e) { 결과.못오름++; continue; }
    const ai = 형식AI(r.형식);
    if (!옵션.ai.includes(ai)) continue;
    결과.세션수++;
    결과.답수 += r.답수;
    결과.깨진줄 += r.깨진줄;
    if (!r.유출.length) continue;
    결과.유출수 += r.유출.length;
    결과.AI별[ai] += r.유출.length;
    for (const x of r.유출) {
      결과.문맥별[x.문맥]++;
      결과.AI문맥[ai][x.문맥]++;
      결과.갈래별[x.갈래]++;
    }
    결과.세션.push({
      세션: 세션가리기(f.세션), AI: AI이름[ai], 답수: r.답수, 유출수: r.유출.length,
      정정직후재발: r.유출.filter((x) => x.문맥 === '정정_직후_재발').length,
      사례: r.유출.slice(0, 옵션.사례).map((x) => ({ 줄: x.줄, 문맥: x.문맥, 갈래: x.갈래, 발췌: x.발췌 })),
    });
  }
  결과.정정직후재발 = 결과.문맥별.정정_직후_재발;
  결과.세션.sort((a, b) => b.정정직후재발 - a.정정직후재발 || b.유출수 - a.유출수 || a.세션.localeCompare(b.세션));
  return 결과;
}

function 글로(r, 사례세션 = 10) {
  const 셈 = (o, 이름 = (k) => k) => Object.entries(o).filter(([, n]) => n).map(([k, n]) => `${이름(k)} ${n}`).join(', ') || '없음';
  const 줄 = [];
  줄.push(`[영어 유출] 최근 ${r.일수}일, 세션 ${r.세션수}개의 답 ${r.답수}개 가운데 유출 ${r.유출수}건 (정정 직후 재발 ${r.정정직후재발}건)`);
  줄.push(`  AI별: ${셈(r.AI별, (k) => AI이름[k])}`);
  줄.push(`  문맥별: ${셈(r.문맥별)}`);
  줄.push(`  갈래별: ${셈(r.갈래별)}`);
  if (r.못오름) 줄.push(`  읽지 못한 기록 자리 ${r.못오름}곳`);
  if (r.세션.length) 줄.push('  세션별 상위 사례:');
  for (const s of r.세션.slice(0, 사례세션)) {
    줄.push(`    ${s.AI} ${s.세션} — 유출 ${s.유출수}건 / 답 ${s.답수}개${s.정정직후재발 ? `, 정정 직후 재발 ${s.정정직후재발}건` : ''}`);
    for (const x of s.사례) 줄.push(`      줄 ${x.줄}, ${x.문맥}, ${x.갈래}: ${x.발췌}`);
  }
  return 줄.join('\n');
}

function main(argv = process.argv.slice(2)) {
  let o;
  try { o = 인자읽기(argv); } catch (e) { console.error(`${e.message}\n${사용법}`); return 2; }
  if (o.도움말) { console.log(사용법); return 0; }
  const r = 검사(o);
  console.log(o.json ? JSON.stringify(r, null, 2) : 글로(r));
  return 0;
}

if (require.main === module) process.exitCode = main();

module.exports = { 검사, 글로, 인자읽기, 목록옵션, 세션가리기, main };
