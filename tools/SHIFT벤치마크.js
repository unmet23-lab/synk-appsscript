#!/usr/bin/env node
'use strict';
/**
 * SHIFT 3축 고정 벤치마크 하네스(Golden Task Suite) CLI(2026-12-08).
 * 정본 장: docs/오리진/판/261208-SHIFT-golden-task-benchmark.md · 규격: docs/오리진/SHIFT_벤치마크_규격.md · 코어: tools/lib/SHIFT벤치마크.cjs
 *
 * 쓰는 법:
 *   node tools/SHIFT벤치마크.js 목록 [--json]
 *   node tools/SHIFT벤치마크.js 초기화 --축 <shortform|chief|motif0> --출력 <폴더> [--기회 <op_...>] [--키출력 <…/이름.blind-key.json>] [--참가자수 9] [--과업수 10] [--카테고리배분 work_chief:3,routine_coach:4,warm_companion:3] [--시드 <문자열>] [--덮어쓰기] [--json]
 *   node tools/SHIFT벤치마크.js 채점 --종류 <재현|실험|모티프0> --입력 <폴더|json> [--키 <blind-key.json>] [--출력 <json>] [--덮어쓰기] [--json]
 *   node tools/SHIFT벤치마크.js 전이내보내기 --결과 <채점json> --기회 <op_...> --본질잣대 <json> --엔터부서 <ARTIST|CONTENTS|ACADEMY|LIFE|MARKETING> --바깥근거 <json> --키 <blind-key.json> --매니페스트 <manifest.json> [--출력 <json>] [--덮어쓰기] [--json]
 *
 * 종료(SHIFT만기추적.js와 같은 계약): 0 정상 통과 · 2 무효 입력/스키마/보안/PII/심볼릭 링크/덮어쓰기/락/키 불일치/git 추적 경로/동결어 · 3 유효 채점이지만 관문 미달(통과: false).
 * 이 도구는 SHIFT 원장(shift_state/)을 읽거나 쓰지 않는다. 전이는 내보낸 근거 파일로 SHIFT만기추적.js 전이를 사람이 따로 돌린다.
 * 개인정보: 경로 인자(--출력 · --키출력 · --입력 · --키 · --결과 · --매니페스트 · --바깥근거 · --본질잣대)와 최종 stdout(글 · JSON)도 개인정보 · 비밀값 검사를 거친다(걸리면 종료 2).
 *   --출력 파일은 최종 출력 검사를 모두 통과한 뒤에만 쓰고, 출력 경로 칸은 경로 전용 검사(res-<64자 hex>.json 허용)로 본다. --출력이 입력 파일과 같거나 겹치면 쓰기 전에 종료 2.
 * 시험 전용 훅: NODE_ENV=test일 때만 SHIFT_BENCH_TEST_HOOK=잠금후대기:<ms> | 신호파일대기:<경로> | 교체실패:<순번 1..4> | 쓰기실패:<순번 1..4>를 읽는다.
 */

const fs = require('node:fs');
const path = require('node:path');
const 벤치 = require('./lib/SHIFT벤치마크.cjs');

const { 벤치오류, 가림 } = 벤치;

const 사용법 = `쓰는 법:
  node tools/SHIFT벤치마크.js 목록 [--json]
  node tools/SHIFT벤치마크.js 초기화 --축 <shortform|chief|motif0> --출력 <폴더> [--기회 <op_...>] [--키출력 <…/이름.blind-key.json>] [--참가자수 9] [--과업수 10] [--카테고리배분 work_chief:3,routine_coach:4,warm_companion:3] [--시드 <문자열>] [--덮어쓰기] [--json]
  node tools/SHIFT벤치마크.js 채점 --종류 <재현|실험|모티프0> --입력 <폴더|json> [--키 <blind-key.json>] [--출력 <json>] [--덮어쓰기] [--json]
  node tools/SHIFT벤치마크.js 전이내보내기 --결과 <채점json> --기회 <op_...> --본질잣대 <json> --엔터부서 <ARTIST|CONTENTS|ACADEMY|LIFE|MARKETING> --바깥근거 <json> --키 <blind-key.json> --매니페스트 <manifest.json> [--출력 <json>] [--덮어쓰기] [--json]
종료: 0 통과 · 2 무효(스키마 · 보안 · PII · 키 불일치 · 동결어 등) · 3 관문 미달`;

const 쓰임 = (글) => { throw new 벤치오류('USAGE', `사용법 오류(USAGE): ${글}\n${사용법}`, 2); };

function 깃발풀기(argv, 값깃발, 참깃발) {
  const o = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (값깃발.includes(a)) {
      // 값 자리에 등록된 깃발이 오면 값 누락이다(예: --시드 --json 이 --json 을 시드로 먹지 않게).
      if (argv[i + 1] == null || 값깃발.includes(argv[i + 1]) || 참깃발.includes(argv[i + 1])) 쓰임(`${a}에 값이 없다`);
      // 빈 문자열 값(--키 "" 등)은 미지정으로 조용히 넘어가지 않게 거절한다.
      if (argv[i + 1] === '') 쓰임(`${a}에 빈 값을 줬다`);
      const k = a.slice(2);
      if (o[k] !== undefined) 쓰임(`${a}를 두 번 줬다`);
      o[k] = argv[++i];
    } else if (참깃발.includes(a)) o[a.slice(2)] = true;
    else if (a.startsWith('--')) 쓰임(`모르는 깃발: ${a}`);
    else o._.push(a);
  }
  if (o._.length) 쓰임(`모르는 인자: ${o._.join(' ')}`);
  return o;
}

/** 시험 전용 실패 주입 · 대기 훅(NODE_ENV=test에서만). */
function 시험훅() {
  if (process.env.NODE_ENV !== 'test' || !process.env.SHIFT_BENCH_TEST_HOOK) return null;
  const 신호 = /^신호파일대기:(.+)$/.exec(process.env.SHIFT_BENCH_TEST_HOOK);
  if (신호) {
    // 락을 쥔 뒤 신호 파일이 생길 때까지 기다린다(시험이 순서를 결정론으로 정한다 · 안전 상한 15초).
    return (단계) => { if (단계 !== '락획득') return; for (let t = 0; t < 600 && !fs.existsSync(신호[1]); t++) 벤치.잠깐(25); };
  }
  const m = /^(잠금후대기|교체실패|쓰기실패):(\d+)$/.exec(process.env.SHIFT_BENCH_TEST_HOOK);
  if (!m) return null;
  const [, 종류, 수] = m; const n = Number(수);
  return (단계, i) => {
    if (종류 === '잠금후대기' && 단계 === '락획득') 벤치.잠깐(n);
    if (종류 === '교체실패' && 단계 === '교체전' && i === n - 1) throw new Error(`시험 주입: ${n}번째 교체 실패`);
    if (종류 === '쓰기실패' && 단계 === '쓰기전' && i === n - 1) throw new Error(`시험 주입: ${n}번째 쓰기 실패`);
  };
}

/** 경로로 쓰이는 깃발 인자 이름(개인정보 · 비밀값 검사 대상). */
const 경로깃발 = Object.freeze(['출력', '키출력', '입력', '키', '매니페스트', '결과', '바깥근거', '본질잣대']);
/** '{' · '[' 로 시작하면 경로가 아니라 JSON 글이다(JSON 값은 따로 개인정보검사를 거친다). */
const json글인가 = (v) => /^\s*[[{]/.test(String(v));
function 경로인자검사(o) {
  for (const k of 경로깃발) {
    if (o[k] == null || ((k === '바깥근거' || k === '본질잣대') && json글인가(o[k]))) continue;
    벤치.경로검사(o[k], `--${k}`);
  }
}

/**
 * 안내 명령 인수 하나를 셸에 그대로 붙여 넣어도 한 인수로 전달되게 인용한다(공백 · 셸 메타문자 · 역슬래시가 있으면 인용).
 *   POSIX(sh · bash): 작은따옴표로 감싸고 안의 ' 는 '\'' 로 바꾼다(역슬래시 · $ 도 글자 그대로).
 *   Windows(PowerShell 5.1 이상 기준 · cmd.exe 아님): 작은따옴표로 감싸고 안의 작은따옴표는 두 번 겹친다 — 큰따옴표와 달리 $PID · $draft 같은 변수 확장이 없다.
 *     PowerShell은 ' 뿐 아니라 유니코드 작은따옴표 ‘ ’ ‚ ‛(U+2018 · U+2019 · U+201A · U+201B)도 작은따옴표로 읽으므로 이 넷도 메타문자로 보고 같은 글자로 겹친다.
 */
const 메타식 = /[\s&|<>^()%!;"'`$*?[\]{}~#,=\\\u2018\u2019\u201A\u201B]/;
const PS작은따옴표 = /['\u2018\u2019\u201A\u201B]/g;
function 셸인용(x, 플랫폼 = process.platform) {
  const s = String(x);
  if (s !== '' && !메타식.test(s)) return s;
  return 플랫폼 === 'win32' ? `'${s.replace(PS작은따옴표, (m) => m + m)}'` : `'${s.replace(/'/g, "'\\''")}'`;
}
const 안내명령글 = (명령줄, 플랫폼 = process.platform) => 명령줄.map((x) => 셸인용(x, 플랫폼)).join(' ');

const 정수글 = (v, 이름) => {
  if (v == null) return null;
  if (!/^\d{1,3}$/.test(v)) 쓰임(`${이름}은 정수다: ${v}`);
  return Number(v);
};

/** JSON 인자: (앞뒤 공백을 뺀 글이) '{' · '[' 로 시작하면 그 글, 아니면 파일 — 파일 경로는 공백을 자르지 않은 원본 그대로 읽는다(다른 파일로 새지 않게). */
function json인자(v, 이름) {
  if (v == null) 쓰임(`${이름}이 필요하다`);
  const raw = String(v); const trimmed = raw.trim();
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try { return JSON.parse(trimmed); } catch { throw new 벤치오류('INVALID_BENCHMARK', `무효(INVALID_BENCHMARK): ${이름} JSON 글을 풀 수 없다`, 2); }
  }
  return 벤치.안전읽기JSON(raw, 이름);
}

/** lstat 기반 존재 확인: 대상이 없는 깨진 심볼릭 링크도 「있다」로 보아 안전읽기JSON · 심링크검사로 거절되게 한다. */
function 존재하나(p) {
  try { fs.lstatSync(p); return true; } catch (e) {
    if (e && (e.code === 'ENOENT' || e.code === 'ENOTDIR')) return false;
    throw new 벤치오류('INVALID_BENCHMARK', `무효(INVALID_BENCHMARK): 입력 경로를 볼 수 없다(${e && e.code})`, 2);
  }
}

const 객체인가 = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
/** manifest.json 읽기: 파일이 있으면 내용이 일반 객체여야 한다(null · 배열 · 글을 「생략」으로 보고 봉인 대조를 건너뛰지 않는다). */
function 매니페스트읽기(p, 이름) {
  const v = 벤치.안전읽기JSON(p, 이름);
  if (!객체인가(v)) throw new 벤치오류('INVALID_BENCHMARK', `무효(INVALID_BENCHMARK): ${이름} 내용이 객체가 아니다(null · 배열 · 글은 생략으로 보지 않는다)`, 2);
  return v;
}

/**
 * 채점 입력: 폴더면 eval-sheet.json + 사전등록.json(+ manifest.json), 파일이면 그 JSON + 내장 사전등록 또는 인접 사전등록.json(+ 인접 manifest.json).
 * → { 입력: { 시트, 사전등록, 키, manifest }, 읽은: [{ 경로, 폴더 }] } — 읽은 경로는 --출력 겹침 검사에 쓴다.
 */
function 채점입력읽기(입력, 키경로) {
  const abs = 벤치.심링크검사(입력, '--입력');
  let st;
  try { st = fs.lstatSync(abs); } catch { throw new 벤치오류('INVALID_BENCHMARK', '무효(INVALID_BENCHMARK): --입력이 없다', 2); }
  let 시트; let 사전등록 = null; let manifest = null; let 기본키 = null;
  const 읽은 = [];
  if (st.isDirectory()) {
    const 시트경로 = path.join(abs, 'eval-sheet.json'); const 사전경로 = path.join(abs, '사전등록.json'); const man경로 = path.join(abs, 'manifest.json');
    읽은.push({ 경로: abs, 폴더: true }, { 경로: 시트경로 }, { 경로: 사전경로 });
    시트 = 벤치.안전읽기JSON(시트경로, 'eval-sheet.json');
    사전등록 = 벤치.안전읽기JSON(사전경로, '사전등록.json');
    if (존재하나(man경로)) { 읽은.push({ 경로: man경로 }); manifest = 매니페스트읽기(man경로, 'manifest.json'); }
    // 기본 키는 실경로(8.3 단축 · 긴 이름 무관) 옆 형제 파일이다(초기화의 기본 키 경로와 같은 계산).
    기본키 = `${벤치.실경로(abs)}.blind-key.json`;
  } else {
    읽은.push({ 경로: abs });
    시트 = 벤치.안전읽기JSON(abs, '--입력');
    if (!객체인가(시트)) throw new 벤치오류('INVALID_BENCHMARK', '무효(INVALID_BENCHMARK): --입력 JSON은 객체다', 2);
    const 폴더 = path.dirname(abs);
    const 인접 = path.join(폴더, '사전등록.json');
    // 인접 사전등록.json은 「있음」 자체로 대조 대상이다(내용이 false · null 같은 falsy여도 건너뛰지 않는다).
    const 인접존재 = 존재하나(인접);
    let 인접값 = null;
    if (인접존재) {
      읽은.push({ 경로: 인접 });
      인접값 = 벤치.안전읽기JSON(인접, '인접 사전등록.json');
      if (!객체인가(인접값)) throw new 벤치오류('PREREG_MISMATCH', '무효(PREREG_MISMATCH): 인접 사전등록.json 내용이 객체가 아니다', 2);
    }
    // 내장 사전등록 칸이 있으면(값이 false · null이어도) 그것이 정본 후보다 — 무효 값이 인접 사전등록.json으로 조용히 넘어가지 않는다.
    const 내장있음 = Object.hasOwn(시트, '사전등록');
    if (내장있음 && !객체인가(시트.사전등록)) throw new 벤치오류('PREREG_MISMATCH', '무효(PREREG_MISMATCH): 입력 내장 사전등록이 객체가 아니다', 2);
    const 내장 = 내장있음 ? 시트.사전등록 : null;
    if (내장 && 인접존재 && 벤치.정규해시(내장) !== 벤치.정규해시(인접값)) throw new 벤치오류('PREREG_MISMATCH', '무효(PREREG_MISMATCH): 입력 내장 사전등록과 인접 사전등록.json이 다르다', 2);
    사전등록 = 내장 || (인접존재 ? 인접값 : null);
    시트 = { ...시트 }; delete 시트.사전등록;
    // 파일을 직접 지정해도 같은 폴더에 manifest.json이 있으면 함께 읽어 봉인(assignmentId · keyHash · preregHash · 기회)을 대조한다.
    const 인접man = path.join(폴더, 'manifest.json');
    if (존재하나(인접man)) { 읽은.push({ 경로: 인접man }); manifest = 매니페스트읽기(인접man, '인접 manifest.json'); }
  }
  const 키파일 = 키경로 != null ? 키경로 : (기본키 && 존재하나(기본키) ? 기본키 : null);
  if (키파일) 읽은.push({ 경로: 키파일 });
  const 키 = 키파일 ? 벤치.안전읽기JSON(키파일, '--키') : null;
  return { 입력: { 시트, 사전등록, 키, manifest }, 읽은 };
}

/**
 * --출력의 실경로(기존 상위 폴더까지 realpath.native)가 입력 파일과 같거나 겹치면(조상 · 자손) 쓰기 전에 USAGE(종료 2).
 * 입력 폴더(폴더 채점의 --입력)는 같거나 --출력이 그 조상일 때만 겹침으로 본다(폴더 안 새 결과 파일은 입력 파일과 겹치지 않는다).
 */
function 출력겹침검사(출력, 읽은) {
  const o = 벤치.실경로정규화(출력);
  for (const { 경로, 폴더 } of 읽은) {
    const i = 벤치.실경로정규화(경로);
    if (o === i || 벤치.아래인가(o, i) || (!폴더 && 벤치.아래인가(i, o))) throw new 벤치오류('USAGE', '사용법 오류(USAGE): --출력이 입력 파일(--입력 · eval-sheet.json · 사전등록.json · manifest.json · --키 · --결과 · --매니페스트 · --본질잣대 · --바깥근거)과 같거나 겹친다. 입력을 덮어쓰지 않게 다른 경로를 쓴다', 2);
  }
}

/** 출력 값 · 글에서 경로 문자열(그대로 · 셸 인용형)을 자리표로 바꾼다 — 경로는 경로 전용 검사(벤치.경로검사)로 따로 본다. */
function 경로빼기(v, 경로들, 깊이 = 0) {
  if (깊이 > 40) return v;
  if (typeof v === 'string') return 경로들.includes(v) ? '[경로]' : v;
  if (Array.isArray(v)) return v.map((x) => 경로빼기(x, 경로들, 깊이 + 1));
  if (객체인가(v)) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, 경로빼기(x, 경로들, 깊이 + 1)]));
  return v;
}
/** 최종 출력 검사: 경로는 경로검사(64자 소문자 hex 파일명 허용), 나머지 값 · 글은 개인정보 · 비밀값 검사. 파일을 쓰기 전에 부른다. */
function 출력점검(o, 값, 글, 경로들 = []) {
  for (const p of 경로들) 벤치.경로검사(p, '출력 경로');
  벤치.개인정보검사(경로빼기(값, 경로들), '출력 값');
  if (!o.json) {
    let s = String(글);
    // 긴 경로부터 치환한다: 짧은 경로가 긴 경로의 앞부분이면(예: /tmp/a 와 /tmp/a/b.json) 먼저 바뀌어 긴 경로 꼬리가 검사에 새지 않게.
    for (const p of [...경로들].sort((a, b) => b.length - a.length)) s = s.split(셸인용(p)).join('[경로]').split(p).join('[경로]');
    벤치.개인정보검사(s, '출력 글');
  }
}

function 출력쓰기(경로, 값, 덮어쓰기) {
  벤치.개인정보검사(값, '출력');
  벤치.묶음쓰기([{ 경로, 값, 이름: '--출력' }], { 덮어쓰기: !!덮어쓰기, 훅: 시험훅() });
  return path.resolve(경로);
}

/** --카테고리배분 글(work_chief:3,routine_coach:4,warm_companion:3)을 객체로 푼다. 검사는 코어(카테고리배분정규화)가 한다. */
function 배분글(v) {
  if (v == null) return null;
  // 프로토타입 없는 객체 + 정본 카테고리 화이트리스트: __proto__ · constructor 같은 키로 프로토타입을 바꾸거나 검사를 비껴가지 못한다.
  const o = Object.create(null);
  for (const 조각 of String(v).split(',')) {
    const m = /^\s*([a-z_]+)\s*[:=]\s*(\d{1,2})\s*$/.exec(조각);
    if (!m) 쓰임(`--카테고리배분은 work_chief:3,routine_coach:4,warm_companion:3 꼴이다: ${조각}`);
    if (!벤치.카테고리목록.includes(m[1])) 쓰임(`--카테고리배분에 모르는 카테고리: ${m[1]}(${벤치.카테고리목록.join(' | ')}만)`);
    if (Object.hasOwn(o, m[1])) 쓰임(`--카테고리배분에 ${m[1]}를 두 번 줬다`);
    o[m[1]] = Number(m[2]);
  }
  return o;
}


function 목록글(r) {
  const 줄 = [`SHIFT 고정 벤치마크 ${r.판} — 과제 ${r.과제수}건(대표 ${r.대표} · 교차 ${r.교차}) · 기준 대안 측정일 ${r.측정일}`];
  for (const 축 of Object.keys(r.축)) {
    줄.push(`[${축}] 기준 대안: ${r.축기준대안[축]}`);
    for (const t of r.과제.filter((x) => x.축 === 축)) 줄.push(`  ${t.과제ID.padEnd(20)} ${t.유형}${t.과업유형 ? `(${t.과업유형})` : ''} · ${t.제목} · ${t.기준대안}`);
  }
  return 줄.join('\n');
}

async function 주(argv) {
  const 명령 = argv[0];
  // 최종 출력도 개인정보 · 비밀값 검사: 값(해시 칸은 형식 검증)과 실제로 찍을 글을 모두 본다. 경로 칸은 경로 전용 검사로 본다.
  const 찍기 = (o, 값, 글) => { console.log(o.json ? JSON.stringify(값, null, 2) : 글); };
  const 내기 = (o, 값, 글, 경로들 = []) => { 출력점검(o, 값, 글, 경로들); 찍기(o, 값, 글); };
  if (명령 === '목록') {
    const o = 깃발풀기(argv.slice(1), [], ['--json']);
    const r = 벤치.목록();
    내기(o, r, 목록글(r));
    return 0;
  }
  if (명령 === '초기화') {
    const o = 깃발풀기(argv.slice(1), ['--축', '--출력', '--키출력', '--참가자수', '--과업수', '--카테고리배분', '--시드', '--기회'], ['--덮어쓰기', '--json']);
    if (!o.축 || !o.출력) 쓰임('--축과 --출력이 필요하다');
    경로인자검사(o);
    const r = 벤치.초기화({
      축: o.축, 출력: o.출력, 키출력: o.키출력 !== undefined ? o.키출력 : null, 참가자수: 정수글(o.참가자수, '--참가자수'), 과업수: 정수글(o.과업수, '--과업수'),
      카테고리배분: 배분글(o.카테고리배분), 시드: o.시드 ?? null, 기회: o.기회 ?? null, 덮어쓰기: !!o.덮어쓰기, 훅: 시험훅(),
    });
    내기(o, r, [
      `초기화(${r.축}${r.덮어씀 ? ' · 덮어씀' : ''}): 평가자 폴더 ${r.출력} (사전등록.json · manifest.json · eval-sheet.json)`,
      `블라인드 키(평가자에게 주지 않는다): ${r.키출력}`,
      `assignmentId ${r.assignmentId.slice(0, 12)}… · preregHash ${r.preregHash.slice(0, 12)}… · 과업 ${r.과업수}${r.기회 ? ` · 기회 ${r.기회}` : ''}${r.참가자수 ? ` · 참가자 ${r.참가자수}명 · 인당 슬롯 ${JSON.stringify(r.슬롯산술)}` : ''}`,
      '원본 manifest.json 사본을 평가자 · 채점자가 손댈 수 없는 곳에 따로 보관한다(전이내보내기 --매니페스트 필수 닻).',
    ].join('\n'), [r.출력, r.키출력]);
    return 0;
  }
  if (명령 === '채점') {
    const o = 깃발풀기(argv.slice(1), ['--종류', '--입력', '--키', '--출력'], ['--덮어쓰기', '--json']);
    if (!o.종류 || !o.입력) 쓰임('--종류와 --입력이 필요하다');
    경로인자검사(o);
    let r; let 읽은 = [];
    if (o.종류 === '재현') {
      if (o.키 !== undefined) 쓰임('--종류 재현은 --키를 받지 않는다');
      const abs = 벤치.심링크검사(o.입력, '--입력');
      let 폴더임 = false;
      try { 폴더임 = fs.existsSync(abs) && fs.lstatSync(abs).isDirectory(); } catch { throw new 벤치오류('INVALID_BENCHMARK', '무효(INVALID_BENCHMARK): --입력을 볼 수 없다(사라졌거나 바뀌었다)', 2); }
      if (폴더임) 쓰임('--종류 재현의 --입력은 JSON 파일이다');
      읽은 = [{ 경로: abs }];
      r = 벤치.재현판정(벤치.안전읽기JSON(abs, '--입력'));
    } else if (o.종류 === '실험' || o.종류 === '모티프0') {
      const 읽기 = 채점입력읽기(o.입력, o.키 !== undefined ? o.키 : null);
      읽은 = 읽기.읽은;
      r = o.종류 === '실험' ? 벤치.실험판정(읽기.입력) : 벤치.모티프0채점(읽기.입력);
    } else 쓰임('--종류는 재현 | 실험 | 모티프0이다');
    // --출력: 입력과 겹침 검사 → 최종 출력(값 · 글 · 경로) 검사를 모두 통과한 뒤에만 파일을 쓴다(검사 실패로 파일만 남거나 반쯤 덮이는 일 없음).
    const 쓸곳 = o.출력 !== undefined ? path.resolve(o.출력) : null;
    if (쓸곳) 출력겹침검사(쓸곳, 읽은);
    const 요약 = r.종류 === '재현' ? `기술돌파 ${r.기술돌파} · 경과 ${r.실행메타.경과분 ?? '미확정'}분 · 개선 지표 ${r.개선지표.join(', ') || '없음'}`
      : r.종류 === '실험' ? `승률 ${r.요약.승률} · 수정시간비율 ${r.요약.수정시간비율} · 수정0회율 ${r.실험.수정0회율}% · 미완료 ${r.요약.미완료} · C2PA 미준수 ${r.요약.c2pa미준수}`
        : `참가자 ${r.지표.참가자수} · ④-b vs ② ${r.지표.쌍대['④-b vs ②'].승률} · 반바넘 ${r.지표.반바넘.승률} · 유효 교차 ${r.지표.교차.유효건수}건`;
    const 최종 = 쓸곳 ? { ...r, 출력: 쓸곳 } : r;
    const 글 = [`채점(${r.종류}): ${r.통과 ? '통과' : '관문 미달'} — ${요약}`, ...r.까닭.map((x) => `  - ${x}`), ...(쓸곳 ? [`결과 파일: ${쓸곳}`] : [])].join('\n');
    출력점검(o, 최종, 글, 쓸곳 ? [쓸곳] : []);
    if (쓸곳) 출력쓰기(쓸곳, r, o.덮어쓰기);
    찍기(o, 최종, 글);
    return r.통과 ? 0 : 3;
  }
  if (명령 === '전이내보내기') {
    const o = 깃발풀기(argv.slice(1), ['--결과', '--기회', '--본질잣대', '--엔터부서', '--바깥근거', '--키', '--매니페스트', '--출력'], ['--덮어쓰기', '--json']);
    for (const k of ['결과', '기회', '본질잣대', '엔터부서', '바깥근거']) if (!o[k]) 쓰임(`--${k}가 필요하다`);
    경로인자검사(o);
    const 근거 = 벤치.전이내보내기({
      결과: 벤치.안전읽기JSON(o.결과, '--결과'), 기회: o.기회, 본질잣대: json인자(o.본질잣대, '--본질잣대'), 엔터부서: o.엔터부서, 바깥근거: json인자(o.바깥근거, '--바깥근거'),
      키: o.키 !== undefined ? 벤치.안전읽기JSON(o.키, '--키') : null, // --키 생략 → 라이브러리가 KEY_MISSING(종료 2)
      // --매니페스트 생략 → 라이브러리가 MANIFEST_MISSING(종료 2). 파일 내용이 null · 비객체면 생략으로 보지 않고 바로 거절한다.
      매니페스트: o.매니페스트 !== undefined ? 매니페스트읽기(o.매니페스트, '--매니페스트') : null,
    });
    if (o.출력 === undefined) { 내기({ json: true }, 근거, null); return 0; }
    const 쓸곳 = path.resolve(o.출력);
    // --결과 · --키 · --매니페스트는 언제나 파일 경로다(이름이 {} 같아도 JSON 글로 보지 않는다). JSON 글 인자는 --본질잣대 · --바깥근거뿐이다.
    출력겹침검사(쓸곳, [
      ...['결과', '키', '매니페스트'].filter((k) => o[k] != null),
      ...['본질잣대', '바깥근거'].filter((k) => o[k] != null && !json글인가(o[k])),
    ].map((k) => ({ 경로: o[k] })));
    const 명령줄 = 벤치.전이안내명령(o.기회, 쓸곳);
    const 값 = { 출력: 쓸곳, 안내명령: 명령줄 };
    const 글 = [
      `전이 근거를 썼다: ${쓸곳}`,
      '원장은 이 도구가 고치지 않는다. 사람이 확인한 뒤 다음을 돌린다(시험은 임시 --상태폴더):',
      `  ${안내명령글(명령줄)}`,
    ].join('\n');
    출력점검(o, 값, 글, [쓸곳]);
    출력쓰기(쓸곳, 근거, o.덮어쓰기);
    찍기(o, 값, 글);
    return 0;

  }
  return 쓰임(명령 ? `모르는 명령: ${명령}` : '명령이 없다');
}

if (require.main === module) {
  주(process.argv.slice(2)).then((c) => { process.exitCode = c; }, (e) => {
    if (e instanceof 벤치오류) { console.error(가림(e.message)); process.exitCode = e.종료; return; }
    if (e && e.code === 'INVALID_EXPERIMENT') { console.error(가림(`무효(INVALID_BENCHMARK ← INVALID_EXPERIMENT): ${e.message}`)); process.exitCode = 2; return; }
    console.error(가림(String(e?.stack || e)));
    process.exitCode = 1;
  });
}

module.exports = { 주, 깃발풀기, 사용법, 셸인용, 안내명령글, json인자 };
