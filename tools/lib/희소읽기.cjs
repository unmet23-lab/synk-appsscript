'use strict';
/* 희소읽기 — push 전 관련 시험이 읽은 추적 파일 가운데, 그 시험이 도는 CI 워크플로의 희소 체크아웃이 내려받지 않는 것을 짚는다(2026-12-07).
 *
 * 왜 있나: 이 PC와 일꾼 서버에는 파일이 다 있어 관련 시험이 통과해도, CI는 워크플로의 sparse-checkout 목록이 뺀 미디어를 받지 않아
 *   시험이 ENOENT로 깨졌다(11-30 편 틀 끝 소리 9cc8e02a3 · 12-06 관용구 소리 폴더 7d4aa86e3d · 12-06 솔리오 백업 data-worker.wasm d0da708199).
 *   낸 쪽은 CI 알림이 올 때까지 몰랐다. Bazel 샌드박스의 짜임 「CI에 없을 파일은 이 PC에서도 없는 것으로 친다」를 가져오되, 시험마다
 *   입력을 적지 않고 워크플로 파일의 sparse-checkout 목록 하나를 기준으로 쓴다(목록을 따로 베껴 두지 않는다).
 * 무엇을:
 *   CI에내려오나 — 워크플로 글과 추적 파일들 → 파일마다 그 CI 체크아웃에 내려오는가. 판정은 git 자신(`git sparse-checkout check-rules`)이 하고,
 *     블록은 CI 읽기 대조와 같은 tools/ci읽기대조.cjs 희소단계들로 읽는다.
 *   시험읽음 — tools/ci읽기기록.cjs가 남긴 프로세스 기록을 고른 시험 파일별 「연 추적 파일」과 「자식 명령에 건넨 추적 파일」로 묶는다.
 *   희소판정 — 시험마다 그 시험이 실제로 도는 워크플로만 기준으로 빠진 파일을 낸다.
 * 무엇을 「읽음」으로 치나: CI 읽기 대조(tools/ci읽기대조.cjs)와 같다. 연 · 읽은 · 있는지 본 · 잰 파일은 세고 폴더 나열만은 세지 않는다(열었나).
 *   자식 명령의 인자 경로(인자경로)는 wide-tests만 센다 — CI도 wide 희소 대조만 그것을 센다(syntax-check ③은 읽기만 본다).
 * 어느 워크플로가 그 시험을 도나(워크플로 글에서 읽는다):
 *   syntax-check — 스텝의 run 글에서 실제로 실행되는 `node --test`의 위치 인자(파일 · 무늬). 세 단계 순수 함수로 읽는다(12-07 7차):
 *     run블록들(YAML → 스텝 run 글) → 셸명령나누기(POSIX 셸 → 명령마다 토큰) → nodeTest인자들(명령 → 무늬 · 직접 지정).
 *     확신하지 못하는 `node … --test` 꼴(동적 인자 · xargs · 비 bash 셸 · 모르는 래퍼)은 버리지 않고 던져 못봄으로 보고한다.
 *     셸은 서브셸 경계를 남긴 나무(셸명령트리 → nodeTest트리)로 읽어 ( cd … )가 바깥 기준 폴더를 바꾸지 않게 하고, 스텝 · 명령마다 따로
 *     잡아 한 곳을 못 읽어도 다른 곳에서 확정한 무늬 · 직접 지정은 남긴다(못 읽은 까닭은 도나.못봄 → 희소판정 못봄, 12-07 8차).
 *     한계(해석하지 않음): npm run · package.json 스크립트 · 다른 도구가 띄우는 node --test, 셸 함수 · 별칭 호출부, if: false 스텝(과다 집계).
 *   wide-tests — matrix bundle 줄의 묶음(tools/ci넓은시험.js 묶음들).
 *   conditional-qa — matrix route 줄의 길(windows · linux)로 tools/conditional-qa/cases.json에 등록된 파일.
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { 희소단계들, 열었나, 인자경로 } = require('../ci읽기대조.cjs');

const 흐름글자리 = (이름) => `.github/workflows/${이름}.yml`;

const 상대 = (full, root) => {
  const rel = path.relative(root, full);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) return null;
  return rel.split(path.sep).join('/');
};

/** 시험 무늬 → 정규식(12-07 7차 N5). `*` · `?`는 `/`를 넘지 않고 `[…]`는 문자 클래스다(`[!…]` → `[^…]`).
 *  `**`는 따옴표 안(Node 글로브)일 때만 여러 단계를 넘는다 — 따옴표 없는 무늬는 bash가 펼치고 globstar가 꺼져 있어 `*`와 같다. */
function 무늬식(무늬, { 인용됨 = false } = {}) {
  const s = String(무늬);
  let re = '';
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '*') {
      let j = i;
      while (s[j] === '*') j++;
      // `**`는 경로 조각 전체일 때만 `/`를 넘는다(12-07 8차 GA5) — Node의 "tests/**.test.js"는 하위 폴더와 맞지 않고, `***`도 `*`와 같다.
      const 조각전체 = (i === 0 || s[i - 1] === '/') && (j === s.length || s[j] === '/');
      if (j - i === 2 && 인용됨 && 조각전체) {
        // 「**/」는 0단계 이상(tests/**/a.test.js는 tests/a.test.js와도 맞는다)
        if (s[j] === '/') { re += '(?:.*/)?'; j++; } else re += '.*';
      } else re += '[^/]*';
      i = j - 1;
      continue;
    }
    if (c === '?') { re += '[^/]'; continue; }
    if (c === '[') {
      let j = i + 1;
      if (s[j] === '!' || s[j] === '^') j++;
      if (s[j] === ']') j++;
      while (j < s.length && s[j] !== ']') j++;
      if (j < s.length) {
        let 안 = s.slice(i + 1, j);
        if (안[0] === '!') 안 = `^${안.slice(1)}`;
        re += `(?!/)[${안.replace(/\\/g, '\\\\')}]`;
        i = j;
        continue;
      }
    }
    re += c.replace(/[.+^$()|\\[\]{}?*]/g, '\\$&');
  }
  return new RegExp(`^${re}$`);
}

// ── 1단계: YAML 스텝 run 글 ────────────────────────────────────────────────────────────────

/** YAML 한 줄 스칼라를 푼다 — 큰따옴표(이스케이프) · 작은따옴표('' → ') · plain(줄 시작이나 공백 뒤 #부터 주석). 닫히지 않은 따옴표는 던진다.
 *  YAML 따옴표는 스칼라 전체가 따옴표로 시작할 때만 뜻이 있다 — plain의 「"Git #1"」은 공백 뒤 #라 주석이다(GitHub도 그렇게 읽는다). */
function YAML스칼라풀기(값글) {
  const s = String(값글 ?? '').trim();
  const 뒤 = (j) => {
    const 남음 = s.slice(j).trim();
    if (남음 && !남음.startsWith('#')) throw new Error(`YAML 인용 스칼라 뒤에 글이 남았다: ${s}`);
  };
  if (s.startsWith('"')) {
    const 풀이 = { n: '\n', r: '\r', t: '\t', '"': '"', '\\': '\\', '/': '/', "'": "'", 0: '\0', a: '\x07', b: '\b', e: '\x1b', f: '\f', v: '\v', ' ': ' ', N: '\x85', _: '\xa0' };
    let out = '';
    for (let i = 1; i < s.length; i++) {
      const c = s[i];
      if (c === '"') { 뒤(i + 1); return out; }
      if (c === '\\') {
        const n = s[++i];
        if (n === undefined) break;
        if (n in 풀이) { out += 풀이[n]; continue; }
        const 길이 = { x: 2, u: 4, U: 8 }[n];
        if (길이 && /^[0-9a-fA-F]+$/.test(s.slice(i + 1, i + 1 + 길이)) && s.slice(i + 1, i + 1 + 길이).length === 길이) {
          out += String.fromCodePoint(parseInt(s.slice(i + 1, i + 1 + 길이), 16));
          i += 길이;
          continue;
        }
        throw new Error(`YAML 큰따옴표 이스케이프 \\${n}를 모른다`);
      }
      out += c;
    }
    throw new Error(`닫히지 않은 YAML 큰따옴표: ${s}`);
  }
  if (s.startsWith("'")) {
    let out = '';
    for (let i = 1; i < s.length; i++) {
      if (s[i] !== "'") { out += s[i]; continue; }
      if (s[i + 1] === "'") { out += "'"; i++; continue; }
      뒤(i + 1);
      return out;
    }
    throw new Error(`닫히지 않은 YAML 작은따옴표: ${s}`);
  }
  const 주석 = /(^|[ \t\n])#/.exec(s);
  return (주석 ? s.slice(0, 주석.index) : s).trimEnd();
}

const 들여 = (줄) => 줄.length - 줄.replace(/^ +/, '').length;
const 블록머리 = /^([|>])([1-9]?[-+]?|[-+]?[1-9]?)\s*(?:#.*)?$/;
/** 키 줄 → { 키, 값 } 또는 null(12-07 8차 GA2). "steps": · 'run': 같은 인용 키를 풀고, plain 키는 「:」 뒤에 공백 · 줄끝이 올 때만 끊는다
 *  (foo:bar: baz → 키 foo:bar). */
function 키줄풀기(나머지) {
  const s = String(나머지);
  const 뒤풀기 = (끝) => {
    const m = /^[ \t]*:(?:[ \t]+(.*)|[ \t]*$)/.exec(s.slice(끝));
    if (!m) return null;
    let 키;
    try { 키 = YAML스칼라풀기(s.slice(0, 끝)); } catch { return null; }
    return { 키, 값: m[1] ?? '' };
  };
  if (s.startsWith('"')) {
    for (let i = 1; i < s.length; i++) {
      if (s[i] === '\\') { i++; continue; }
      if (s[i] === '"') return 뒤풀기(i + 1);
    }
    return null;
  }
  if (s.startsWith("'")) {
    for (let i = 1; i < s.length; i++) {
      if (s[i] !== "'") continue;
      if (s[i + 1] === "'") { i++; continue; }
      return 뒤풀기(i + 1);
    }
    return null;
  }
  const m = /^([^\s#'"{[\]\-?:](?:[^:#]|:(?![ \t]|$))*?|-[^\s:#](?:[^:#]|:(?![ \t]|$))*?)[ \t]*:(?:[ \t]+(.*))?$/.exec(s);
  return m ? { 키: m[1].trim(), 값: m[2] ?? '' } : null;
}

/** 흐름 매핑 · 시퀀스(`{ … }` · `[ … ]`)를 따옴표와 괄호 깊이를 세어 진짜 닫힘까지 모은다(12-07 8차 GA2) → { 글, 끝(마지막 줄 번호), 열림? } */
function 흐름모으기(줄들, i, 첫) {
  let 깊이 = 0, 따옴 = null, 앞 = '', 글 = '', k = i, 줄 = 첫;
  for (;;) {
    for (let p = 0; p < 줄.length; p++) {
      const c = 줄[p];
      if (따옴 === '"') { if (c === '\\') p++; else if (c === '"') 따옴 = null; continue; }
      if (따옴 === "'") { if (c === "'") { if (줄[p + 1] === "'") p++; else 따옴 = null; } continue; }
      if ((c === '"' || c === "'") && (앞 === '' || '{[,:'.includes(앞))) { 따옴 = c; 앞 = c; continue; }
      if (c === '#' && (p === 0 || /[ \t]/.test(줄[p - 1]))) break;  // 주석
      if (c === '{' || c === '[') 깊이++;
      else if ((c === '}' || c === ']') && --깊이 === 0) return { 글: 글 + 줄.slice(0, p + 1), 끝: k };
      if (!/[ \t]/.test(c)) 앞 = c;
    }
    글 += `${줄}\n`;
    if (k + 1 >= 줄들.length) return { 글, 끝: k, 열림: true };
    줄 = 줄들[++k];
  }
}

/** i번 줄 뒤로 기준열보다 깊은 줄(과 빈 줄)을 넘긴 다음 줄 번호 — 못 읽은 스텝의 몸을 건너뛴다. */
function 몸넘기기(줄들, i, 기준열) {
  let j = i + 1;
  while (j < 줄들.length && (!줄들[j].trim() || 들여(줄들[j]) > 기준열)) j++;
  return j;
}
const 노드시험글 = (글) => /(^|[^\w.$-])node(?:\.exe)?(?=[\s;&|)]|$)/m.test(글) && /(^|[\s"'])--test(?=[\s"';&|)]|$)/m.test(글);

/** 인용 스칼라가 닫혔나(첫 글자가 따옴표). */
function 인용닫힘(글, q) {
  for (let i = 1; i < 글.length; i++) {
    if (q === '"' && 글[i] === '\\') { i++; continue; }
    if (글[i] !== q) continue;
    if (q === "'" && 글[i + 1] === "'") { i++; continue; }
    return true;
  }
  return false;
}

/** 흐름 스칼라(plain · 인용) 여러 줄 접기 — 줄바꿈은 공백 하나, 빈 줄은 줄바꿈 하나로. */
function 흐름접기(조각들) {
  let out = 조각들[0].trimEnd();
  let 빈 = 0;
  for (const p of 조각들.slice(1)) {
    const t = p.trim();
    if (!t) { 빈++; continue; }
    out += 빈 ? '\n'.repeat(빈) : ' ';
    out += t;
    빈 = 0;
  }
  return out;
}

/** 접힌 블록(>) 본문 — 같은 기본 들여쓰기 줄끼리는 공백으로 접고, 빈 줄 · 더 들여쓴 줄 둘레의 줄바꿈은 남긴다. */
function 블록접기(줄들) {
  let out = '';
  let 앞 = null;
  let 빈 = 0;
  for (const 줄 of 줄들) {
    if (줄 === '') { 빈++; continue; }
    const 종류 = /^[ \t]/.test(줄) ? '깊음' : '보통';
    if (앞 === null) out += '\n'.repeat(빈) + 줄;
    else if (앞 === '보통' && 종류 === '보통') out += (빈 ? '\n'.repeat(빈) : ' ') + 줄;
    else out += '\n' + '\n'.repeat(빈) + 줄;
    빈 = 0;
    앞 = 종류;
  }
  return out;
}

/** 키 값 하나를 읽는다 — 블록 스칼라(| >) · 여러 줄 인용 · 여러 줄 plain. 기준열보다 깊은 줄(과 빈 줄)이 이어지는 몸이다.
 *  엄격(run 값)이면 읽지 못하는 꼴(별칭 · 앵커 · 태그 · 흐름 꼴 · 틀린 블록 머리)을 던진다. → { 글, 다음(다음 줄 번호) } */
function 스칼라읽기(줄들, i, 기준열, 값, 엄격) {
  const v = String(값 ?? '').trim();
  const 이어짐 = (l) => l !== undefined && (!l.trim() || 들여(l) > 기준열);
  let j = i + 1;
  if (/^[|>]/.test(v)) {
    const m = 블록머리.exec(v);
    if (!m && 엄격) throw new Error(`${i + 1}번 줄: 블록 스칼라 머리 「${v}」를 읽지 못한다`);
    const 몸 = [];
    while (j < 줄들.length && 이어짐(줄들[j])) 몸.push(줄들[j++]);
    if (!m) return { 글: '', 다음: j };
    const 지시 = (m[2].match(/[1-9]/) || [])[0];
    const 깎기 = (m[2].match(/[-+]/) || [])[0] || '';
    const 첫 = 몸.find((l) => l.trim());
    const 들여씀 = 지시 ? 기준열 + Number(지시) : 첫 ? 들여(첫) : 기준열 + 1;
    const 내용 = 몸.map((l) => {
      if (!l.trim()) return l.length > 들여씀 ? l.slice(들여씀) : '';
      if (들여(l) < 들여씀) throw new Error(`${i + 1}번 줄: 블록 스칼라 들여쓰기가 어긋난다`);
      return l.slice(들여씀);
    });
    let 끝빈 = 0;
    while (내용.length && 내용[내용.length - 1] === '') { 내용.pop(); 끝빈++; }
    if (!내용.length) return { 글: '', 다음: j };
    const 글 = m[1] === '|' ? 내용.join('\n') : 블록접기(내용);
    return { 글: 깎기 === '-' ? 글 : 깎기 === '+' ? `${글}\n${'\n'.repeat(끝빈)}` : `${글}\n`, 다음: j };
  }
  if (/^[*&!{[]/.test(v)) {
    if (엄격) throw new Error(`${i + 1}번 줄: run 값이 별칭 · 앵커 · 태그 · 흐름 꼴(${v.slice(0, 24)})이라 읽지 않는다`);
    while (j < 줄들.length && 이어짐(줄들[j])) j++;
    return { 글: '', 다음: j };
  }
  if (v.startsWith('"') || v.startsWith("'")) {
    const 조각들 = [v];
    while (!인용닫힘(조각들.join('\n'), v[0]) && j < 줄들.length) 조각들.push(줄들[j++]);
    try {
      return { 글: YAML스칼라풀기(흐름접기(조각들)), 다음: j };
    } catch (e) {
      if (엄격) throw new Error(`${i + 1}번 줄: ${e.message}`);
      return { 글: '', 다음: j };
    }
  }
  const 주석 = /(^|[ \t])#/.exec(v);
  if (주석) return { 글: v.slice(0, 주석.index).trimEnd(), 다음: j };
  const 조각들 = [v];
  while (j < 줄들.length && 이어짐(줄들[j])) {
    const t = 줄들[j].trim();
    if (t.startsWith('#')) break;
    j++;
    const c = /[ \t]#/.exec(t);
    if (c) { 조각들.push(t.slice(0, c.index)); break; }
    조각들.push(t);
  }
  while (조각들.length > 1 && !조각들[조각들.length - 1].trim()) 조각들.pop();
  return { 글: 흐름접기(조각들).trim(), 다음: j };
}

/** 작업 폴더 값 → 저장소 뿌리 기준 상대 경로('.'이 뿌리). CI 체크아웃 자리(SYNK-appsscript)는 저장소 뿌리다. */
function 작업폴더풀기(값) {
  if (값 == null) return '.';
  let s = String(값).trim().replace(/^(?:\.\/)+/, '').replace(/\/+$/, '');
  if (!s || s === '.' || s === 'SYNK-appsscript') return '.';
  if (s.startsWith('SYNK-appsscript/')) s = s.slice('SYNK-appsscript/'.length);
  return s;
}

/** 1단계: 워크플로 글 → 스텝의 run 글들 [{ 글, 줄번호, 셸, 작업폴더 }].
 *  `steps:` 시퀀스 항목(또는 맨 위에 바로 놓인 `- run:` 조각)의 직속 키 run · shell · working-directory만 읽는다 —
 *  defaults.run 매핑이나 with: · env: 아래의 run은 스텝 명령이 아니다(Y1). job · 워크플로의 defaults.run.shell · working-directory는 물려준다.
 *  bash · sh가 아닌 셸 스텝에 node와 --test가 함께 보이면 POSIX로 읽을 수 없어 던진다(Y8).
 *  「-」만 있는 줄 다음 줄의 매핑 · 인용 키("steps": · 'run':) · 여러 줄 흐름 매핑도 읽고, steps: 값이 블록 시퀀스가 아니면 오류다(12-07 8차 GA2).
 *  계속: 참이면 던지지 않고 스텝별 오류를 모아 { 블록들, 오류들 }을 돌려준다(GA1). 거짓(기본)이면 처음 오류에서 던지고 블록 배열을 돌려준다. */
function run블록들(yaml, { 계속 = false } = {}) {
  const 줄들 = String(yaml ?? '').replace(/^﻿/, '').replace(/\r\n?/g, '\n').split('\n');
  if (줄들.length > 1 && 줄들[줄들.length - 1] === '') 줄들.pop();  // 끝 줄바꿈 뒤는 줄이 아니다
  const 스택 = [];
  const 스텝들 = [];
  const 전역 = { 기본: {} };
  const 오류들 = [];
  // 계속: 참이면 스텝 하나를 못 읽어도 오류들에 적고 나머지 스텝을 읽는다(12-07 8차 GA1). 거짓이면 처음 오류에서 던진다.
  const 오류 = (글) => { if (!계속) throw new Error(글); 오류들.push(글); };
  const 한줄 = (i) => {
    const 줄 = 줄들[i];
    const 내용 = 줄.trim();
    if (!내용 || 내용.startsWith('#') || /^(?:---|\.\.\.)(?:\s|$)/.test(내용)) return i + 1;
    let 열 = 들여(줄);
    let 나머지 = 줄.slice(열).trimEnd();
    const 항목 = /^-(?:[ \t]+|$)/.exec(나머지);
    while (스택.length) {
      const 위 = 스택[스택.length - 1];
      if (위.열 < 열) break;
      if (위.열 === 열 && 항목 && 위.종류 === '키') break;  // steps:와 같은 열의 「- 」 항목도 그 키의 시퀀스다
      스택.pop();
    }
    let 부모 = 스택[스택.length - 1];
    // 「-」만 있는 줄 다음의 매핑 — 첫 자식 키 줄의 열이 그 항목의 키 열이다(12-07 8차 GA2)
    if (!항목 && 부모 && 부모.종류 === '항목' && 부모.키열 === null && 열 > 부모.열) 부모.키열 = 열;
    if (항목) {
      // 워크플로 스키마 경로로만 스텝을 가린다 — jobs.<id>.steps · 맨 위 steps: 조각 · 맨 위 「- run:」 조각(12-07 9차 GA3).
      // strategy.matrix.steps · env.steps · with.steps · outputs.steps · on.*.steps 아래의 「- run:」은 자료다.
      const 키길 = (n) => 스택.length === n && 스택.every((x) => x.종류 === '키');
      const 스텝 = 스택.length === 0
        || (키길(1) && 스택[0].키 === 'steps')
        || (키길(3) && 스택[0].키 === 'jobs' && 스택[2].키 === 'steps');
      나머지 = 나머지.slice(항목[0].length);
      const 빈항목 = !나머지 || 나머지.startsWith('#');
      const 엔트리 = { 종류: '항목', 열, 키열: 빈항목 ? null : 열 + 항목[0].length, 스텝, 조상: [...스택], 값: {} };
      스택.push(엔트리);
      if (스텝) 스텝들.push(엔트리);
      if (빈항목) return i + 1;
      열 = 엔트리.키열;
      if (나머지.startsWith('{')) {
        // 따옴표 · 괄호 깊이를 세어 진짜 닫힘까지 모은다 — 「{ env: { A: 1 },\n run: … }」의 안쪽 } 에서 멈추지 않게(12-07 8차 GA2)
        const f = 흐름모으기(줄들, i, 나머지);
        if (스텝 && f.열림) 오류(`${i + 1}번 줄: 닫히지 않은 흐름 매핑 스텝이라 읽지 않는다`);
        else if (스텝 && /(^|[{,\s])(?:['"])?run(?:['"])?\s*:/.test(f.글)) 오류(`${i + 1}번 줄: 흐름 매핑 스텝({ run: … })은 읽지 않는다`);
        return f.끝 + 1;
      }
      부모 = 엔트리;
    }
    if (!항목 && 나머지.startsWith('{') && 부모 && 부모.종류 === '항목' && 부모.스텝 && 열 === 부모.키열) {
      const f = 흐름모으기(줄들, i, 나머지);
      if (f.열림) 오류(`${i + 1}번 줄: 닫히지 않은 흐름 매핑 스텝이라 읽지 않는다`);
      else if (/(^|[{,\s])(?:['"])?run(?:['"])?\s*:/.test(f.글)) 오류(`${i + 1}번 줄: 흐름 매핑 스텝({ run: … })은 읽지 않는다`);
      return f.끝 + 1;
    }
    const k = 키줄풀기(나머지);
    if (!k) {
      // 시퀀스의 스칼라 항목 등 — 이어지는 더 깊은 줄까지 넘긴다
      return 스칼라읽기(줄들, i, 항목 ? 부모.열 : 열, 나머지, false).다음;
    }
    const { 키, 값 } = k;
    const 빈값 = !값.trim() || 값.trim().startsWith('#');
    // 「steps: *별칭」 · 「steps: [{ run: … }]」 — 스텝을 읽지 못하니 조용히 넘기지 않는다(12-07 8차 GA2)
    const 스텝키자리 = 스택.length === 0 || (스택.length === 2 && 스택.every((x) => x.종류 === '키') && 스택[0].키 === 'jobs');
    if (키 === 'steps' && !빈값 && 스텝키자리) {
      const 정리 = 값.replace(/(^|[ \t])#.*$/, '').trim();
      if (정리 !== '[]') 오류(`${i + 1}번 줄: steps 값(${정리.slice(0, 24)})이 블록 시퀀스가 아니라 읽지 않는다`);
      return 스칼라읽기(줄들, i, 열, 값, false).다음;
    }
    const 스텝직속 = 부모 && 부모.종류 === '항목' && 부모.스텝 && 열 === 부모.키열;
    if (스텝직속 && 키 === 'run') {
      const r = 스칼라읽기(줄들, i, 열, 빈값 ? '' : 값, true);
      부모.run = r.글;
      부모.줄번호 = i + 1;
      return r.다음;
    }
    if ((스텝직속 || (부모 && 부모.기본대상)) && (키 === 'shell' || 키 === 'working-directory')) {
      const r = 스칼라읽기(줄들, i, 열, 빈값 ? '' : 값, false);
      if (스텝직속) 부모.값[키] = r.글;
      else 부모.기본대상.기본 = { ...부모.기본대상.기본, [키]: r.글 };
      return r.다음;
    }
    if (빈값) {
      const 엔트리 = { 종류: '키', 열, 키 };
      // 워크플로 맨 위 defaults.run · jobs.<id>.defaults.run만 물려준다(12-07 9차 GA3) — strategy.matrix.defaults.run 등은 자료다.
      if (키 === 'run' && 스택.every((x) => x.종류 === '키')) {
        if (스택.length === 1 && 스택[0].키 === 'defaults') 엔트리.기본대상 = 전역;
        else if (스택.length === 3 && 스택[0].키 === 'jobs' && 스택[2].키 === 'defaults') 엔트리.기본대상 = 스택[1];
      }
      스택.push(엔트리);
      return i + 1;
    }
    return 스칼라읽기(줄들, i, 열, 값, false).다음;
  };
  let i = 0;
  while (i < 줄들.length) {
    const 시작 = i;
    try {
      i = 한줄(i);
    } catch (e) {
      오류(e.message);  // 계속이 아니면 여기서 다시 던진다
      i = 몸넘기기(줄들, 시작, 들여(줄들[시작]));
    }
  }
  const 블록들 = [];
  for (const s of 스텝들) {
    if (typeof s.run !== 'string') continue;
    const 물림 = (키) => {
      if (s.값[키] != null) return s.값[키];
      for (let a = s.조상.length - 1; a >= 0; a--) if (s.조상[a].기본 && s.조상[a].기본[키] != null) return s.조상[a].기본[키];
      return 전역.기본[키] ?? null;
    };
    const 셸 = 물림('shell');
    if (셸 && !/^(?:\/(?:usr\/)?bin\/)?(?:bash|sh)(?:\s|$)/.test(셸.trim()) && 노드시험글(s.run)) {
      오류(`${s.줄번호}번 줄: shell ${셸} 스텝의 node --test는 POSIX 셸로 읽을 수 없다`);
      continue;
    }
    블록들.push({ 글: s.run, 줄번호: s.줄번호, 셸, 작업폴더: 작업폴더풀기(물림('working-directory')) });
  }
  return 계속 ? { 블록들, 오류들 } : 블록들;
}

// ── 2단계: POSIX 셸 명령 나누기 ─────────────────────────────────────────────────────────────

/** `${{ … }}` 끝 다음 자리(GitHub 식은 셸보다 먼저 바뀐다 — 안의 '…' · # · || 가 셸 상태를 깨지 않게 한 덩어리로 본다). */
function 식끝(s, j) {
  for (let m = j + 3; m < s.length; m++) {
    if (s[m] === "'") { const e = s.indexOf("'", m + 1); if (e < 0) break; m = e; continue; }
    if (s.startsWith('}}', m)) return m + 2;
  }
  throw new Error('닫히지 않은 ${{ … }}');
}
function 백틱끝(s, j) {
  for (let m = j + 1; m < s.length; m++) {
    if (s[m] === '\\') { m++; continue; }
    if (s[m] === '`') return m + 1;
  }
  throw new Error('닫히지 않은 백틱');
}
function 안시끝(s, j) {
  for (let m = j + 2; m < s.length; m++) {
    if (s[m] === '\\') { m++; continue; }
    if (s[m] === "'") return m + 1;
  }
  throw new Error("닫히지 않은 $'…'");
}
function 큰따옴끝(s, j) {
  for (let m = j + 1; m < s.length; m++) {
    if (s.startsWith('${{', m)) { m = 식끝(s, m) - 1; continue; }
    const c = s[m];
    if (c === '\\') { m++; continue; }
    if (c === '"') return m + 1;
    if (c === '$' && s[m + 1] === '(') { m = 짝괄호(s, m + 1) - 1; continue; }
    if (c === '$' && s[m + 1] === '{') { m = 짝중괄호(s, m + 1) - 1; continue; }
    if (c === '`') { m = 백틱끝(s, m) - 1; continue; }
  }
  throw new Error('닫히지 않은 큰따옴표');
}
/** s[k] === '(' — 짝 맞는 ')' 다음 자리. 따옴표 · 백틱 · 안쪽 $( ) · 주석을 건너뛴다. */
function 짝괄호(s, k) {
  let 깊이 = 0;
  for (let j = k; j < s.length; j++) {
    if (s.startsWith('${{', j)) { j = 식끝(s, j) - 1; continue; }
    const c = s[j];
    if (c === '\\') { j++; continue; }
    if (c === '$' && s[j + 1] === "'") { j = 안시끝(s, j) - 1; continue; }
    if (c === "'") { const e = s.indexOf("'", j + 1); if (e < 0) break; j = e; continue; }
    if (c === '"') { j = 큰따옴끝(s, j) - 1; continue; }
    if (c === '`') { j = 백틱끝(s, j) - 1; continue; }
    if (c === '#' && j > k && /[\s;&|(]/.test(s[j - 1])) { const e = s.indexOf('\n', j); j = e < 0 ? s.length : e - 1; continue; }
    if (c === '(') 깊이++;
    else if (c === ')' && --깊이 === 0) return j + 1;
  }
  throw new Error('닫히지 않은 ( … )');
}
/** s[k] === '{' (${ … }) — 짝 맞는 '}' 다음 자리. */
function 짝중괄호(s, k) {
  let 깊이 = 0;
  for (let j = k; j < s.length; j++) {
    const c = s[j];
    if (c === '\\') { j++; continue; }
    if (c === "'") { const e = s.indexOf("'", j + 1); if (e < 0) break; j = e; continue; }
    if (c === '"') { j = 큰따옴끝(s, j) - 1; continue; }
    if (c === '$' && s[j + 1] === '(') { j = 짝괄호(s, j + 1) - 1; continue; }
    if (c === '{') 깊이++;
    else if (c === '}' && --깊이 === 0) return j + 1;
  }
  throw new Error('닫히지 않은 ${ … }');
}
const 안시풀이 = { n: '\n', t: '\t', r: '\r', a: '\x07', b: '\b', e: '\x1b', E: '\x1b', f: '\f', v: '\v', '\\': '\\', "'": "'", '"': '"', '?': '?' };

/** heredoc 구분자 단어 — 따옴표를 벗긴다. → { 구분자, 끝 } */
function 구분자읽기(s, i) {
  let j = i;
  while (s[j] === ' ' || s[j] === '\t') j++;
  let 글 = '';
  while (j < s.length && !/[\s;&|()<>]/.test(s[j])) {
    const c = s[j];
    if (c === "'") { const e = s.indexOf("'", j + 1); if (e < 0) throw new Error('닫히지 않은 heredoc 구분자 따옴표'); 글 += s.slice(j + 1, e); j = e + 1; continue; }
    if (c === '"') { const e = 큰따옴끝(s, j); 글 += s.slice(j + 1, e - 1).replace(/\\(["\\$`])/g, '$1'); j = e; continue; }
    if (c === '\\') { 글 += s[j + 1] ?? ''; j += 2; continue; }
    글 += c;
    j++;
  }
  if (!글) throw new Error('heredoc 구분자가 없다');
  return { 구분자: 글, 끝: j };
}

/** 산술식((( … )) · $(( … ))) 안의 명령 치환 $( … ) · 백틱을 찾아 안쪽(글)으로 넘긴다(12-07 9차 GA1).
 *  작은따옴표 · $'…' 안은 치환이 없고, 큰따옴표 안 · 밖은 치환이 돈다. 안쪽 $(( … ))는 다시 산술식으로 읽는다. */
function 산술안명령들(글, 안쪽) {
  const s = String(글);
  let 큰 = false;
  for (let p = 0; p < s.length; p++) {
    const c = s[p];
    if (c === '\\') { p++; continue; }
    if (s.startsWith('${{', p)) { p = 식끝(s, p) - 1; continue; }
    if (!큰 && c === '$' && s[p + 1] === "'") { p = 안시끝(s, p) - 1; continue; }
    if (!큰 && c === "'") { const e = s.indexOf("'", p + 1); if (e < 0) throw new Error('닫히지 않은 작은따옴표'); p = e; continue; }
    if (c === '"') { 큰 = !큰; continue; }
    if (c === '$' && s[p + 1] === '(') {
      const e = 짝괄호(s, p + 1);
      if (s[p + 2] === '(' && 짝괄호(s, p + 2) === e - 1) 산술안명령들(s.slice(p + 3, e - 2), 안쪽);
      else 안쪽(s.slice(p + 2, e - 1));
      p = e - 1;
      continue;
    }
    if (c === '`') { const e = 백틱끝(s, p); 안쪽(s.slice(p + 1, e - 1).replace(/\\([`\\$])/g, '$1')); p = e - 1; continue; }
  }
}

/** 2단계(나무): 셸 글 → 노드 배열 [{ 명령: 토큰 배열, 파이프앞? } | { 서브셸: 노드 배열 }](12-07 8차 GA1).
 *  따옴표('…' · "…" · $'…') · 이스케이프 · 줄 이음을 풀고, 주석 · heredoc 본문은 건너뛴다(본문은 명령의 heredoc들에 단다).
 *  서브셸 경계를 남긴다 — 명령 자리의 ( … ) · $( ) · 백틱 · <( ) · >( ) 안쪽은 { 서브셸 }이라 그 안의 cd가 바깥 기준 폴더를 바꾸지 않는다.
 *  { …; } 묶음은 현재 셸이라 경계가 아니다. (( … )) 산술식은 건너뛴다. arr=( … ) · fn() 처럼 단어에 붙은 (는 서브셸이 아니다.
 *  명령 자리의 ( … )는 한 번에 읽어 가며 층을 쌓는다 — 안쪽 heredoc 본문이 ) 뒤 줄에 있어도 놓치지 않는다.
 *  파이프 | · |& 바로 앞 노드에는 파이프앞: true를 단다. <<< 대상 토큰은 명령의 herestring들에도 단다(GA3).
 *  리다이렉션 연산자와 그 대상은 리다이렉션: true로 표시한다. */
function 셸명령트리(script) {
  const s = String(script ?? '').replace(/\r\n?/g, '\n');
  const 뿌리 = [];
  // 케이스들: case … esac 상태 스택 — { 상태: '머리' | '패턴' | '몸', 대상봄 }(12-07 9차 GA5)
  const 층들 = [{ 노드들: 뿌리, 일반괄호: 0, 케이스들: [] }];
  const 지금 = () => 층들[층들.length - 1];
  const 안쪽 = (글) => { 지금().노드들.push({ 서브셸: 셸명령트리(글) }); };
  let cmd = [];
  let tok = null;
  let 대상기다림 = false;
  let 히어스트링기다림 = null;  // { 표준입력대상, fd } — <<< 대상 토큰을 기다린다
  let 파일리다기다림 = null;  // fd 0의 < · <> · <& 대상 토큰을 기다린다(12-07 9차 GA2)
  let 대기 = [];
  let i = 0;
  // 바깥동적: 작은따옴표 · $'…' 밖의 ${{ }} · $( ) · ${ } · 백틱 · $변수 — 바깥 셸이 런타임에 값을 만든다(12-07 9차 GA6)
  const 새토큰 = () => { if (!tok) tok = { 값: '', 인용됨: false, 바깥동적: false, 시작: i }; return tok; };
  const 변수머리 = /[A-Za-z_@*#?$!0-9-]/;
  const 명령자리인가 = () => cmd.every((x) => x.리다이렉션 || (!x.인용됨 && 키워드.has(x.값)));
  const 케이스위 = () => { const k = 지금().케이스들; return k[k.length - 1]; };
  const 끝토큰 = () => {
    if (!tok) return;
    const t = { 값: tok.값, 인용됨: tok.인용됨, 바깥동적: tok.바깥동적, 원문: s.slice(tok.시작, i) };
    if (대상기다림) {
      t.리다이렉션 = true;
      대상기다림 = false;
      if (히어스트링기다림) {
        t.fd = 히어스트링기다림.fd;
        (cmd.herestring들 ||= []).push(t);
        if (히어스트링기다림.표준입력대상) cmd.최종표준입력 = { 종류: 'herestring', 토큰: t };
        히어스트링기다림 = null;
      }
      if (파일리다기다림) { cmd.최종표준입력 = { 종류: '파일', 연산자: 파일리다기다림, 대상: t }; 파일리다기다림 = null; }
    } else {
      // case 머리 · 패턴 · 몸 상태(12-07 9차 GA5) — 따옴표 없는 case · in · esac만 낱말이고, 패턴 자리의 낱말은 명령이 아니다
      const 위 = 케이스위();
      const 맨 = !t.인용됨;
      if (위 && 위.상태 === '머리') {
        if (!위.대상봄) 위.대상봄 = true;
        else if (맨 && t.값 === 'in') 위.상태 = '패턴';
      } else if (위 && 위.상태 === '패턴') {
        if (맨 && t.값 === 'esac') 지금().케이스들.pop();
      } else if (맨 && 명령자리인가()) {
        if (t.값 === 'case') 지금().케이스들.push({ 상태: '머리', 대상봄: false });
        else if (t.값 === 'esac' && 위 && 위.상태 === '몸') 지금().케이스들.pop();
      }
    }
    cmd.push(t);
    tok = null;
  };
  const 끝명령 = () => {
    끝토큰();
    대상기다림 = false;
    히어스트링기다림 = null;
    파일리다기다림 = null;
    let 노드 = null;
    if (cmd.length) { 노드 = { 명령: cmd }; 지금().노드들.push(노드); }
    cmd = [];
    return 노드;
  };
  const 본문읽기 = () => {
    for (const h of 대기) {
      const 몸 = [];
      while (i < s.length) {
        const e = s.indexOf('\n', i);
        const 줄 = s.slice(i, e < 0 ? s.length : e);
        i = e < 0 ? s.length : e + 1;
        if ((h.탭 ? 줄.replace(/^\t+/, '') : 줄) === h.구분자) break;
        몸.push(h.탭 ? 줄.replace(/^\t+/, '') : 줄);
      }
      (h.주인.heredoc들 ||= []).push(몸.join('\n'));
    }
    대기 = [];
  };
  while (i < s.length) {
    const c = s[i];
    if (s.startsWith('${{', i)) { const e = 식끝(s, i); 새토큰().값 += s.slice(i, e); tok.바깥동적 = true; i = e; continue; }
    if (c === '\\') {
      if (s[i + 1] === '\n') { i += 2; continue; }
      새토큰();
      tok.값 += s[i + 1] ?? '';
      tok.인용됨 = true;
      i += 2;
      continue;
    }
    if (c === "'") {
      새토큰().인용됨 = true;
      let j = i + 1;
      for (;;) {
        if (j >= s.length) throw new Error('닫히지 않은 작은따옴표');
        if (s.startsWith('${{', j)) { const e = 식끝(s, j); tok.값 += s.slice(j, e); tok.바깥동적 = true; j = e; continue; }
        if (s[j] === "'") break;
        tok.값 += s[j++];
      }
      i = j + 1;
      continue;
    }
    if (c === '$' && s[i + 1] === "'") {
      새토큰().인용됨 = true;
      const e = 안시끝(s, i);
      tok.값 += s.slice(i + 2, e - 1).replace(/\\(x[0-9a-fA-F]{1,2}|[0-7]{1,3}|.)/g, (m, x) => {
        if (x in 안시풀이) return 안시풀이[x];
        if (/^x/.test(x)) return String.fromCharCode(parseInt(x.slice(1), 16));
        if (/^[0-7]/.test(x)) return String.fromCharCode(parseInt(x, 8));
        return m;
      });
      i = e;
      continue;
    }
    if (c === '"' || (c === '$' && s[i + 1] === '"')) {
      새토큰().인용됨 = true;
      let j = i + (c === '$' ? 2 : 1);
      for (;;) {
        if (j >= s.length) throw new Error('닫히지 않은 큰따옴표');
        if (s.startsWith('${{', j)) { const e = 식끝(s, j); tok.값 += s.slice(j, e); tok.바깥동적 = true; j = e; continue; }
        const d = s[j];
        if (d === '"') { j++; break; }
        if (d === '\\') {
          const n = s[j + 1];
          if (n === '\n') { j += 2; continue; }
          if (n !== undefined && '"\\$`'.includes(n)) { tok.값 += n; j += 2; continue; }
          tok.값 += d;
          j++;
          continue;
        }
        if (d === '$' && s[j + 1] === '(') {
          const e = 짝괄호(s, j + 1);
          if (s[j + 2] === '(' && 짝괄호(s, j + 2) === e - 1) 산술안명령들(s.slice(j + 3, e - 2), 안쪽);
          else 안쪽(s.slice(j + 2, e - 1));
          tok.값 += s.slice(j, e);
          tok.바깥동적 = true;
          j = e;
          continue;
        }
        if (d === '$' && s[j + 1] === '{') { const e = 짝중괄호(s, j + 1); tok.값 += s.slice(j, e); tok.바깥동적 = true; j = e; continue; }
        if (d === '`') { const e = 백틱끝(s, j); 안쪽(s.slice(j + 1, e - 1).replace(/\\([`\\$])/g, '$1')); tok.값 += s.slice(j, e); tok.바깥동적 = true; j = e; continue; }
        if (d === '$' && 변수머리.test(s[j + 1] ?? '')) tok.바깥동적 = true;
        tok.값 += d;
        j++;
      }
      i = j;
      continue;
    }
    if (c === '$' && s[i + 1] === '(') {
      const e = 짝괄호(s, i + 1);
      if (s[i + 2] === '(' && 짝괄호(s, i + 2) === e - 1) 산술안명령들(s.slice(i + 3, e - 2), 안쪽);
      else 안쪽(s.slice(i + 2, e - 1));
      새토큰().값 += s.slice(i, e);
      tok.바깥동적 = true;
      i = e;
      continue;
    }
    if (c === '$' && s[i + 1] === '{') { const e = 짝중괄호(s, i + 1); 새토큰().값 += s.slice(i, e); tok.바깥동적 = true; i = e; continue; }
    if (c === '`') { const e = 백틱끝(s, i); 안쪽(s.slice(i + 1, e - 1).replace(/\\([`\\$])/g, '$1')); 새토큰().값 += s.slice(i, e); tok.바깥동적 = true; i = e; continue; }
    if ((c === '<' || c === '>') && s[i + 1] === '(') {
      const e = 짝괄호(s, i + 1);
      안쪽(s.slice(i + 2, e - 1));
      새토큰().값 += s.slice(i, e);
      i = e;
      continue;
    }
    if (c === '#' && !tok) { const e = s.indexOf('\n', i); i = e < 0 ? s.length : e; continue; }
    if (c === ' ' || c === '\t') { 끝토큰(); i++; continue; }
    if (c === '\n') { 끝명령(); i++; if (대기.length) 본문읽기(); continue; }
    if (c === ';') {
      끝명령();
      const 길이 = s.startsWith(';;&', i) ? 3 : s.startsWith(';;', i) || s.startsWith(';&', i) ? 2 : 1;
      const 위 = 케이스위();
      if (길이 > 1 && 위 && 위.상태 === '몸') 위.상태 = '패턴';
      i += 길이;
      continue;
    }
    // case 패턴 자리(12-07 9차 GA5): ( 는 패턴 머리 괄호, | 는 패턴 OR, ) 는 패턴 끝 — 서브셸 · 파이프가 아니고,
    // case 머리 · 패턴 낱말(case cd in cd) …)은 명령으로 남기지 않고 버린다
    // 패턴 앞의 「(」는 선택 괄호라 패턴은 「)」 하나로 닫힌다(case x in (a|b) … — bash와 같다). 「esac)」처럼 앞 토큰이 case를 닫으면 여기서 다루지 않는다.
    if ((c === '(' || c === '|' || c === ')') && 케이스위()?.상태 === '패턴') 끝토큰();
    if ((c === '(' || c === '|' || c === ')') && 케이스위()?.상태 === '패턴') {
      if (c === ')') {
        if (지금().일반괄호 > 0) 지금().일반괄호--;
        else {
          cmd = [];
          대상기다림 = false;
          히어스트링기다림 = null;
          파일리다기다림 = null;
          케이스위().상태 = '몸';
        }
      }
      i++;
      continue;
    }
    if (c === '|') {
      const 파이프 = s[i + 1] !== '|';
      const 노드 = 끝명령();
      if (파이프) {
        const 앞노드 = 노드 || 지금().노드들[지금().노드들.length - 1];
        if (앞노드) 앞노드.파이프앞 = true;
      }
      i += s[i + 1] === '|' || s[i + 1] === '&' ? 2 : 1;
      continue;
    }
    if (c === '&' && s[i + 1] === '>') {
      끝토큰();
      const op = s[i + 2] === '>' ? '&>>' : '&>';
      cmd.push({ 값: op, 인용됨: false, 원문: op, 리다이렉션: true });
      대상기다림 = true;
      i += op.length;
      continue;
    }
    if (c === '&') { 끝명령(); i += s[i + 1] === '&' ? 2 : 1; continue; }
    if (c === '(') {
      // 명령 자리(앞에 키워드 · 리다이렉션뿐)의 ( 만 서브셸이다
      const 명령자리 = !tok && cmd.every((x) => x.리다이렉션 || (!x.인용됨 && 키워드.has(x.값)));
      if (명령자리 && s[i + 1] === '(') {
        let 산술끝 = -1;
        try { const e = 짝괄호(s, i); if (짝괄호(s, i + 1) === e - 1) 산술끝 = e; } catch { /* 서브셸로 본다 */ }
        if (산술끝 > 0) { 끝명령(); 산술안명령들(s.slice(i + 2, 산술끝 - 2), 안쪽); i = 산술끝; continue; }
      }
      끝명령();
      if (명령자리) 층들.push({ 노드들: [], 일반괄호: 0, 케이스들: [] });
      else 지금().일반괄호++;
      i++;
      continue;
    }
    if (c === ')') {
      끝명령();
      if (지금().일반괄호 > 0) 지금().일반괄호--;
      else if (층들.length > 1) { const 층 = 층들.pop(); 지금().노드들.push({ 서브셸: 층.노드들 }); }
      i++;
      continue;
    }
    if (c === '{' && !tok && (i + 1 >= s.length || /\s/.test(s[i + 1]))) { 끝명령(); i++; continue; }
    if (c === '}' && !tok && (i + 1 >= s.length || /[\s;&|)]/.test(s[i + 1]))) { 끝명령(); i++; continue; }
    if (c === '<' || c === '>') {
      let 앞 = '';
      if (tok && !tok.인용됨 && /^(?:\d+|\{[A-Za-z_]\w*\})$/.test(tok.값) && s.slice(tok.시작, i) === tok.값) { 앞 = tok.값; tok = null; } else 끝토큰();
      const op = ['<<<', '<<-', '<<', '<>', '<&', '>>', '>&', '>|'].find((x) => s.startsWith(x, i)) || c;
      i += op.length;
      cmd.push({ 값: 앞 + op, 인용됨: false, 원문: 앞 + op, 리다이렉션: true });
      // 표준입력(fd 0)을 바꾸는 리다이렉션만 셸 스크립트 입력이다 — 3<<< · 3<<EOF는 아니다. 나중 것이 앞 것을 덮는다(12-07 9차 GA2)
      const 표준입력대상 = c === '<' && (앞 === '' || 앞 === '0');
      if (op === '<<' || op === '<<-') {
        const { 구분자, 끝 } = 구분자읽기(s, i);
        if (표준입력대상) {
          const 차례 = (cmd.heredoc들?.length || 0) + 대기.filter((h) => h.주인 === cmd).length;
          cmd.최종표준입력 = { 종류: 'heredoc', 차례 };
        }
        대기.push({ 구분자, 탭: op === '<<-', 주인: cmd, 표준입력대상 });
        i = 끝;
        continue;
      }
      대상기다림 = true;
      if (op === '<<<') 히어스트링기다림 = { 표준입력대상, fd: 앞 || '0' };
      else if (표준입력대상 && (op === '<' || op === '<>' || op === '<&')) 파일리다기다림 = op;
      continue;
    }
    if (c === '$' && 변수머리.test(s[i + 1] ?? '')) 새토큰().바깥동적 = true;
    새토큰().값 += c;
    i++;
  }
  끝명령();
  if (층들.length > 1) throw new Error('닫히지 않은 ( … )');
  return 뿌리;
}

/** 노드 배열을 깊이 우선으로 편 명령 배열. */
function 명령펴기(노드들, 결과 = []) {
  for (const n of 노드들) {
    if (n.서브셸) 명령펴기(n.서브셸, 결과);
    else 결과.push(n.명령);
  }
  return 결과;
}

/** 2단계: 셸 글 → 명령마다 토큰 배열 [[{ 값, 인용됨, 원문, 리다이렉션? }]] — 셸명령트리를 깊이 우선으로 편다(각 명령의 heredoc들 · herestring들 포함). */
function 셸명령나누기(script) {
  return 명령펴기(셸명령트리(script));
}

// ── 3단계: node --test 위치 인자 ────────────────────────────────────────────────────────────

const 노드실행 = /(^|\/)node(?:\.exe)?$/i;
const 셸실행 = /^(?:.*\/)?(?:bash|sh|dash|zsh|ksh)$/;
const 키워드 = new Set(['if', 'then', 'elif', 'else', 'while', 'until', 'do', '!', 'coproc']);
const 출력유틸 = new Set(['echo', 'printf', 'grep', 'egrep', 'fgrep', 'rg', 'awk', 'gawk', 'sed', 'cat', 'tee', 'test', '[', '[[', ':', 'true', 'false']);
const 조회 = new Set(['type', 'which', 'hash']);
const 실어나름 = new Set(['xargs', 'find', 'parallel', 'eval', 'sudo', 'npx', 'nodemon']);
const 실행아님 = new Set(['-e', '--eval', '-p', '--print', '-pe', '-ep', '--run', '-c', '--check', '-v', '--version', '-h', '--help', '-i', '--interactive', '--v8-options']);
/** 값을 다음 인자로 받는 Node 옵션(12-07 8차 GA4) — Node 20 · 22 · 24 · 26의 값 옵션을 정적으로 두고, 돌고 있는 node --help의
 *  「--옵션=…」 줄을 한 번 읽어 더한다. `--inspect[=…]`처럼 값이 선택인 옵션은 「[=」라 맞지 않아 빠진다(다음 경로를 삼키지 않는다).
 *  불린인 --experimental-default-config-file(help에 --config-file=…의 별칭으로 나온다)과 실행아님 옵션은 뺀다. */
const 정적값옵션 = ['-r', '--require', '--import', '-C', '--conditions', '--loader', '--experimental-loader', '--input-type', '--env-file', '--env-file-if-exists',
  '--disable-warning', '--localstorage-file', '--config-file', '--experimental-config-file', '--test-name-pattern', '--test-skip-pattern', '--test-reporter',
  '--test-reporter-destination', '--test-concurrency', '--test-timeout', '--test-shard', '--test-coverage-include', '--test-coverage-exclude',
  '--test-global-setup', '--watch-path', '--test-isolation', '--experimental-test-isolation', '--test-coverage-branches', '--test-coverage-functions',
  '--test-coverage-lines', '--test-rerun-failures', '--test-random-seed', '--experimental-test-tag-filter', '--watch-kill-signal',
  '--unhandled-rejections', '--title', '--redirect-warnings', '--diagnostic-dir', '--report-dir', '--report-directory', '--report-filename', '--report-signal',
  '--dns-result-order', '--debug-port', '--inspect-port', '--inspect-publish-uid', '--cpu-prof-dir', '--cpu-prof-interval', '--cpu-prof-name',
  '--heap-prof-dir', '--heap-prof-interval', '--heap-prof-name', '--heapsnapshot-near-heap-limit', '--heapsnapshot-signal', '--icu-data-dir',
  '--max-http-header-size', '--max-old-space-size-percentage', '--network-family-autoselection-attempt-timeout', '--openssl-config', '--process-timeout',
  '--secure-heap', '--secure-heap-min', '--snapshot-blob', '--build-snapshot-config', '--experimental-sea-config', '--build-sea', '--tls-cipher-list',
  '--tls-keylog', '--trace-event-categories', '--trace-event-file-pattern', '--trace-require-module', '--use-largepages', '--v8-pool-size',
  '--disable-proto', '--allow-fs-read', '--allow-fs-write', '--experimental-package-map', '--experimental-default-type', '--experimental-policy',
  '--policy-integrity', '--experimental-specifier-resolution', '--vfs-load', '--bench-isolation', '--bench-name-pattern', '--bench-reporter',
  '--bench-reporter-destination', '--bench-samples', '--bench-warmup'];
const 값옵션아님 = new Set(['--experimental-default-config-file', '-e', '--eval', '-p', '--print', '--run']);
let 값옵션캐시 = null;
function 값옵션목록() {
  if (값옵션캐시) return 값옵션캐시;
  const 모음 = new Set(정적값옵션);
  try {
    const r = spawnSync(process.execPath, ['--help'], { encoding: 'utf8', timeout: 5000, windowsHide: true });
    for (const 줄 of String(r.stdout || '').split('\n')) {
      const m = /^\s+((?:-[A-Za-z]|--[a-z0-9-]+)(?:,\s*(?:-[A-Za-z]|--[a-z0-9-]+))*)=/.exec(줄);
      if (m) for (const 옵 of m[1].split(/,\s*/)) 모음.add(옵);
    }
  } catch { /* 정적 목록만 쓴다 */ }
  for (const 옵 of 값옵션아님) 모음.delete(옵);
  값옵션캐시 = 모음;
  return 모음;
}

/** 따옴표 없는 {a,b} · {1..3} 중괄호를 bash처럼 펼친다(범위: false면 Node 글로브의 {a,b}만, 너무 많으면 던진다). */
function 중괄호펼치기(값, { 범위 = true } = {}) {
  let 판 = [값];
  for (let 번 = 0; 번 < 16; 번++) {
    let 바뀜 = false;
    판 = 판.flatMap((v) => {
      const m = /\{([^{}]*,[^{}]*)\}/.exec(v) || (범위 ? /\{(-?\d+)\.\.(-?\d+)(?:\.\.(-?\d+))?\}/.exec(v) : null);
      const 문자 = !m && 범위 ? /\{([a-zA-Z])\.\.([a-zA-Z])(?:\.\.(-?\d+))?\}/.exec(v) : null;
      if (!m && !문자) return [v];
      바뀜 = true;
      if (문자) {
        // bash 영문 한 글자 범위 {a..c} · {a..e..2} — 보폭 0은 1이다(12-07 9차 GA4)
        const 앞 = v.slice(0, 문자.index), 뒤 = v.slice(문자.index + 문자[0].length);
        const a = 문자[1].codePointAt(0), b = 문자[2].codePointAt(0);
        const 보폭 = 문자[3] !== undefined ? BigInt(문자[3]) : 1n;
        const 절보폭 = 보폭 === 0n ? 1n : (보폭 < 0n ? -보폭 : 보폭);
        const 개수 = BigInt(Math.abs(b - a)) / 절보폭 + 1n;
        if (개수 > 256n) throw new Error(`중괄호 ${문자[0]}가 너무 넓다`);
        const 방향 = a <= b ? Number(절보폭) : -Number(절보폭);
        const 글자들 = [];
        for (let k = 0; k < Number(개수); k++) 글자들.push(`${앞}${String.fromCodePoint(a + 방향 * k)}${뒤}`);
        return 글자들;
      }
      const 앞 = v.slice(0, m.index), 뒤 = v.slice(m.index + m[0].length);
      if (m[2] !== undefined) {
        // BigInt — Number는 2^53 너머에서 두 끝이 같아지고 n += 1이 값을 못 바꿔 멈추지 않았다(12-07 8차 GA6)
        const a = BigInt(m[1]), b = BigInt(m[2]);
        const 보폭 = m[3] !== undefined ? BigInt(m[3]) : 1n;
        // bash는 보폭 0을 1로 본다({1..3..0} → 1 2 3, 12-07 9차 GA4)
        const 절보폭 = 보폭 === 0n ? 1n : (보폭 < 0n ? -보폭 : 보폭);
        const 차 = a <= b ? b - a : a - b;
        const 개수 = 차 / 절보폭 + 1n;
        if (개수 > 256n) throw new Error(`중괄호 ${m[0]}가 너무 넓다`);
        // bash처럼 한쪽 끝이라도 0으로 시작하면 그 너비로 0을 채운다({01..03} → 01 02 03)
        const 너비 = /^-?0\d/.test(m[1]) || /^-?0\d/.test(m[2]) ? Math.max(m[1].length, m[2].length) : 0;
        const 글 = (n) => (n < 0n ? `-${String(-n).padStart(Math.max(너비 - 1, 0), '0')}` : String(n).padStart(너비, '0'));
        const 방향 = a <= b ? 절보폭 : -절보폭;
        const 수 = [];
        for (let k = 0n; k < 개수; k++) 수.push(`${앞}${글(a + 방향 * k)}${뒤}`);
        return 수;
      }
      return m[1].split(',').map((x) => `${앞}${x}${뒤}`);
    });
    if (판.length > 256) throw new Error('중괄호 펼침이 너무 많다');
    if (!바뀜) return 판;
  }
  throw new Error('중괄호가 너무 깊다');
}

/** 명령의 첫 실행어(리다이렉션 · 키워드 · 대입을 뺀). */
function 첫명령어(cmd) {
  for (const t of cmd) {
    if (t.리다이렉션) continue;
    if (!t.인용됨 && 키워드.has(t.값)) continue;
    if (/^[A-Za-z_]\w*\+?=/.test(t.원문)) continue;
    return t.값;
  }
  return '';
}

/** 래퍼(셸 키워드 · 환경 대입 · exec · time · nohup · nice · stdbuf · env · timeout · command · builtin)를 벗긴다.
 *  → { a: 남은 토큰, 불확실, 조회? (command -v · -V) }. 던져: env -S로 쪼갠 node --test를 만나면 부른다. */
function 래퍼벗기기(토큰들, 던져) {
  let a = 토큰들;
  let 불확실 = null;
  const 옵션건너뛰기 = (값받음, 시작 = 1) => {
    let j = 시작;
    while (j < a.length && /^-./.test(a[j].값)) {
      if (a[j].값 === '--') { j++; break; }
      if (값받음(a[j].값)) j++;
      j++;
    }
    return j;
  };
  for (;;) {
    if (!a.length) return { a, 불확실 };
    const v = a[0].값;
    if (!a[0].인용됨 && 키워드.has(v)) { a = a.slice(1); continue; }
    if (/^[A-Za-z_]\w*\+?=/.test(a[0].원문)) { a = a.slice(1); continue; }
    if (v === 'exec') { a = a.slice(옵션건너뛰기((w) => w === '-a')); continue; }
    if (v === 'time' || v === 'nohup' || v === 'builtin') { a = a.slice(옵션건너뛰기(() => false)); continue; }
    if (v === 'nice') { a = a.slice(옵션건너뛰기((w) => w === '-n' || w === '--adjustment')); continue; }
    if (v === 'stdbuf') { a = a.slice(옵션건너뛰기((w) => /^-[ioe]$/.test(w) || /^--(?:input|output|error)$/.test(w))); continue; }
    if (v === 'env') {
      let j = 1;
      while (j < a.length) {
        const w = a[j].값;
        if (w === '--') { j++; break; }
        if (/^-[^-]*[CS]|^--(?:chdir|split-string)/.test(w)) 불확실 = `env ${w}`;
        if (/^-[^-]*S|^--split-string/.test(w) && 노드시험글(`${w} ${a[j + 1] ? a[j + 1].값 : ''}`)) 던져(`env ${w}로 쪼갠 node --test`);
        if (/^-./.test(w)) { j += /^(?:-[uCS]|--unset|--chdir|--split-string)$/.test(w) ? 2 : 1; continue; }
        if (/^[A-Za-z_]\w*=/.test(w)) { j++; continue; }
        break;
      }
      a = a.slice(j);
      continue;
    }
    if (v === 'timeout') {
      const j = 옵션건너뛰기((w) => /^-[ks]$/.test(w) || w === '--kill-after' || w === '--signal');
      a = a.slice(j + 1);  // 기간 인자 하나
      continue;
    }
    if (v === 'command') {
      const j = 옵션건너뛰기(() => false);
      if (a.slice(1, j).some((t) => /^-[^-]*[vV]/.test(t.값))) return { a: [], 불확실, 조회: true };  // command -v · -V는 정의 조회다
      a = a.slice(j);
      continue;
    }
    return { a, 불확실 };
  }
}

/** 셸 실행(bash · sh …)의 옵션 → { j: 첫 비옵션 자리, c: -c, 표준입력: 스크립트를 표준입력에서 읽나(-s이거나 스크립트 파일 인자가 없다) }. */
function 셸옵션(a) {
  let j = 1, c = false, s = false;
  while (j < a.length && /^[-+]./.test(a[j].값)) {
    const w = a[j].값;
    if (w === '--') { j++; break; }
    if (/^-[A-Za-z]*c[A-Za-z]*$/.test(w)) c = true;
    if (/^-[A-Za-z]*s[A-Za-z]*$/.test(w)) s = true;
    if (/^[-+]O?o$/.test(w) || w === '--rcfile' || w === '--init-file') j++;
    j++;
  }
  return { j, c, 표준입력: !c && (s || j >= a.length) };
}

/** 표준입력을 스크립트로 읽어 돌리는 셸 명령인가(echo … | bash · cat <<EOF | sh). */
function 표준입력셸인가(cmd) {
  const { a, 조회 } = 래퍼벗기기(cmd.filter((t) => !t.리다이렉션), () => {});
  return !조회 && a.length > 0 && 셸실행.test(a[0].값) && 셸옵션(a).표준입력;
}

/** 노드(명령 · 서브셸)의 글 — 토큰 값 · heredoc · here-string에 node --test가 보이나. */
function 노드에시험글(노드) {
  return 명령펴기(노드.서브셸 ? 노드.서브셸 : [노드]).some((cmd) => 노드시험글(cmd.map((t) => t.값).join(' '))
    || (cmd.heredoc들 || []).some(노드시험글) || (cmd.herestring들 || []).some((h) => 노드시험글(h.값)));
}

/** 셸 나무 → { 무늬들, 직접들, 오류들 }(12-07 8차 GA1). cd본(cd · pushd · popd를 지났나)을 따라가며 서브셸에는 물려주되,
 *  서브셸 안의 cd는 바깥을 바꾸지 않는다. 명령마다 따로 잡아, 한 명령을 못 읽어도 다른 명령에서 확정한 경로는 남는다.
 *  파이프로 node --test 글을 표준입력 셸에 넘기면(echo '…' | bash) 오류로 적는다(GA3). */
function nodeTest트리(노드들, 선택 = {}, 초기cd본 = false) {
  const 줄머리 = 선택.줄번호 ? `${선택.줄번호}번 줄: ` : '';
  const 결과 = { 무늬들: [], 직접들: [], 오류들: [] };
  const 합치기 = (r) => { 결과.무늬들.push(...r.무늬들); 결과.직접들.push(...r.직접들); if (r.오류들) 결과.오류들.push(...r.오류들); };
  let cd본 = 초기cd본;
  let 파이프앞들 = [];
  for (const 노드 of 노드들) {
    if (노드.서브셸) {
      try {
        if (파이프앞들.length && 노드.서브셸.length && !노드.서브셸[0].서브셸 && !노드.서브셸[0].명령.최종표준입력
          && 표준입력셸인가(노드.서브셸[0].명령) && 파이프앞들.some(노드에시험글)) {
          throw new Error(`${줄머리}파이프로 셸에 넘긴 node --test를 확정하지 못했다: ${노드.서브셸[0].명령.map((t) => t.원문).join(' ').slice(0, 200)}`);
        }
      } catch (e) { 결과.오류들.push(e.message); }
      합치기(nodeTest트리(노드.서브셸, 선택, cd본));
      if (노드.파이프앞) 파이프앞들.push(노드); else 파이프앞들 = [];
      continue;
    }
    const cmd = 노드.명령;
    try {
      // 셸에 붙은 표준입력 리다이렉션(<<< · <<EOF · <)이 파이프 입력을 덮으면 파이프 글은 돌지 않는다(12-07 9차 GA2)
      if (파이프앞들.length && !cmd.최종표준입력 && 표준입력셸인가(cmd) && 파이프앞들.some(노드에시험글)) {
        throw new Error(`${줄머리}파이프로 셸에 넘긴 node --test를 확정하지 못했다: ${cmd.map((t) => t.원문).join(' ').slice(0, 200)}`);
      }
    } catch (e) { 결과.오류들.push(e.message); }
    if (노드.파이프앞) 파이프앞들.push(노드); else 파이프앞들 = [];
    try {
      const r = nodeTest인자들(cmd, { ...선택, 계속: true });
      if (r.무늬들.length && cd본) throw new Error(`${줄머리}cd 뒤의 node --test라 시험 경로의 기준 폴더를 확정하지 못했다`);
      합치기(r);
    } catch (e) { 결과.오류들.push(e.message); }
    if (/^(?:cd|pushd|popd)$/.test(첫명령어(cmd))) cd본 = true;
  }
  return 결과;
}

/** 3단계: 명령 하나 → 그 명령이 node --test로 돌리는 위치 인자 { 무늬들: [{ 값, 인용됨 }], 직접들: [글로브 없는 경로] }.
 *  셸 키워드 · 환경 대입 · 래퍼(exec · time · nohup · nice · stdbuf · env · timeout · command · builtin)를 벗기고, bash -c '…'와
 *  표준입력 셸의 here-string(bash -e <<< '…')은 다시 나눈다(서브셸 cd까지 나무로 읽는다, 12-07 8차 GA3).
 *  node와 --test가 함께 보이는데 확정하지 못하면(xargs · find -exec · eval · 모르는 래퍼 · 동적 인자 · 저장소 밖 경로) 던진다. */
function nodeTest인자들(cmd, 선택 = {}) {
  const { 줄번호 = null, 작업폴더 = '.', 계속 = false } = 선택;
  const 결과 = { 무늬들: [], 직접들: [] };
  const 안오류들 = [];
  const 원문 = cmd.map((t) => t.원문).join(' ');
  const 던져 = (이유) => { throw new Error(`${줄번호 ? `${줄번호}번 줄 ` : ''}node --test를 확정하지 못했다(${이유}): ${원문.slice(0, 200)}`); };
  const 이름 = (v) => String(v).replace(/^.*\//, '');
  const 보임 = (토큰들) => 토큰들.some((t) => !t.인용됨 && 노드실행.test(t.값)) && 토큰들.some((t) => t.값 === '--test');
  const 합치기 = (r) => { 결과.무늬들.push(...r.무늬들); 결과.직접들.push(...r.직접들); };
  const 벗김 = 래퍼벗기기(cmd.filter((t) => !t.리다이렉션), 던져);
  if (벗김.조회) return 결과;
  const a = 벗김.a;
  const 불확실 = 벗김.불확실;
  if (!a.length) return 결과;
  const v0 = a[0].값;
  if (조회.has(v0)) return 결과;
  const 이음 = a.map((t) => t.값).join(' ');
  // bash -c '…' · bash <<< '…' 안쪽(셸안): 실행어가 $ · 백틱이거나 eval "$X"면 무엇을 돌리는지 정적으로 모른다(12-07 9차 GA6)
  if (선택.셸안 && (/[$`]/.test(v0) || (v0 === 'eval' && a.slice(1).some((t) => /[$`]/.test(t.값))))) 던져(`안쪽 동적 셸 명령 ${a[0].원문}`);
  if (v0 === 'eval') { if (노드시험글(이음)) 던져('eval'); return 결과; }
  if (셸실행.test(v0)) {
    const { j, c, 표준입력 } = 셸옵션(a);
    // 안쪽 셸 글을 나무로 읽는다 — 계속: 참이면 확정한 경로를 남기고 오류만 함께 올려 다른 명령 · 줄의 검사를 잃지 않는다.
    const 안읽기 = (토큰, 어디) => {
      // 바깥 셸이 $변수 · $( ) · 백틱 · ${{ }}로 스크립트를 만들면 내용을 정적으로 확정할 수 없다(12-07 9차 GA6)
      if (토큰.바깥동적) {
        const msg = `${줄번호 ? `${줄번호}번 줄 ` : ''}node --test를 확정하지 못했다(${어디}의 동적 스크립트(${토큰.원문.slice(0, 80)})를 확정하지 못했다): ${원문.slice(0, 200)}`;
        if (!계속) throw new Error(msg);
        안오류들.push(msg);
        return;
      }
      const 글 = 토큰.값;
      let 나무;
      try { 나무 = 셸명령트리(글); } catch (e) {
        const msg = `${줄번호 ? `${줄번호}번 줄 ` : ''}node --test를 확정하지 못했다(${어디}를 셸 명령으로 못 나눴다 — ${e.message}): ${원문.slice(0, 200)}`;
        if (!계속) throw new Error(msg);
        안오류들.push(msg);
        return;
      }
      const r = nodeTest트리(나무, { 줄번호, 작업폴더, 셸안: true });
      합치기(r);
      if (r.오류들.length) {
        const msg = `${r.오류들.join('; ')} — ${어디} 안`;
        if (!계속) throw new Error(msg);
        안오류들.push(msg);
      }
    };
    const 마무리 = () => (안오류들.length ? { ...결과, 오류들: 안오류들 } : 결과);
    if (c) {
      if (j >= a.length) return 결과;
      안읽기(a[j], `${v0} -c`);
      return 마무리();
    }
    // 스크립트 파일 인자 없이(또는 -s로) 표준입력을 스크립트로 읽으면 here-string이 곧 스크립트다(bash -e <<< 'node --test …').
    // 파일 인자가 있으면(bash script.sh <<< '…') here-string은 그 스크립트의 입력 자료라 돌리지 않는다.
    // 표준입력은 마지막 fd 0 리다이렉션만 본다(12-07 9차 GA2) — 3<<< · 3<<EOF는 fd 3이고, 뒤의 < /dev/null은 앞 <<<을 덮는다.
    const 최종 = cmd.최종표준입력;
    if (표준입력 && 최종?.종류 === 'herestring') 안읽기(최종.토큰, `${v0} <<<`);
    const 표준heredoc = 최종?.종류 === 'heredoc' ? (cmd.heredoc들 || [])[최종.차례] : undefined;
    if (보임(a) || 노드시험글(이음) || (표준heredoc !== undefined && 노드시험글(표준heredoc))) {
      const msg = `${줄번호 ? `${줄번호}번 줄 ` : ''}node --test를 확정하지 못했다(${v0}가 읽어 돌리는 스크립트 · heredoc 안의 node --test): ${원문.slice(0, 200)}`;
      if (!계속) throw new Error(msg);
      안오류들.push(msg);
    }
    return 마무리();
  }
  if (!노드실행.test(v0)) {
    if (출력유틸.has(이름(v0))) return 결과;
    if (실어나름.has(이름(v0)) && 노드시험글(이음)) 던져(`${v0}가 띄우는 node --test`);
    if (보임(a)) 던져(`${v0} 뒤의 node --test`);
    if (/[$`]/.test(v0) && a.some((t) => t.값 === '--test')) 던져(`동적 실행 파일 ${a[0].원문}`);
    if (불확실 && 노드시험글(이음)) 던져(불확실);
    return 결과;
  }
  let 시험 = false, 끝옵션 = false, 위치시작 = false;
  const 위치 = [];
  for (let j = 1; j < a.length; j++) {
    const t = a[j], w = t.값;
    if (끝옵션) { 위치.push(t); continue; }
    if (w === '--') { 끝옵션 = true; continue; }
    if (/^-./.test(w)) {
      const 옵원 = w.split('=')[0];
      // Node는 「--」 옵션의 _를 -로 읽는다(--report_filename = --report-filename)
      const 옵 = 옵원.startsWith('--') ? 옵원.replace(/_/g, '-') : 옵원;
      if (w === '--test') { if (!위치시작) 시험 = true; continue; }
      if (!위치시작 && 실행아님.has(옵)) return 결과;
      if (값옵션목록().has(옵) && !w.includes('=')) j++;
      continue;
    }
    위치.push(t);
    위치시작 = true;
  }
  if (!시험) return 결과;
  if (불확실) 던져(불확실);
  if (!위치.length) 던져('시험 파일 인자가 없다 — Node 기본 무늬로 저장소 전체를 돈다');
  if (작업폴더 !== '.' && (/[$`~]/.test(작업폴더) || 작업폴더.startsWith('/') || /^[A-Za-z]:/.test(작업폴더))) 던져(`작업 폴더 ${작업폴더}`);
  for (const t of 위치) {
    if (/[$`]/.test(t.값) || (!t.인용됨 && t.값.startsWith('~'))) 던져(`동적 인자 ${t.원문}`);
    // 따옴표 없는 {a,b} · {1..2}는 bash가 별개 인자로 펼친다(각각 직접 지정). 따옴표 안 "{a,b}"는 Node 글로브라 무늬로만 펼친다(한쪽이 없어도 통과).
    const 인용중괄호글로브 = t.인용됨 && /\{[^{}]*,[^{}]*\}/.test(t.값);
    let 펼침;
    try {
      펼침 = !t.인용됨 && /[{}]/.test(t.값) ? 중괄호펼치기(t.값)
        : 인용중괄호글로브 ? 중괄호펼치기(t.값, { 범위: false })
        : [t.값];
    } catch (e) { 던져(e.message); }
    for (const 인자 of 펼침) {
      if (!인자 || 인자.endsWith('/')) 던져(`폴더 인자 ${t.원문}`);
      const n = path.posix.normalize(작업폴더 === '.' ? 인자 : path.posix.join(작업폴더, 인자));
      if (n.startsWith('/') || /^[A-Za-z]:/.test(n) || n === '.' || n === '..' || n.startsWith('../')) 던져(`저장소 밖 · 폴더 경로 ${t.원문}`);
      결과.무늬들.push({ 값: n, 인용됨: t.인용됨 });
      if (!인용중괄호글로브 && !/[*?[]/.test(n)) 결과.직접들.push(n);
    }
  }
  return 결과;
}

/** 워크플로마다 「이 시험 파일을 도나」를 가르는 함수를 만든다. 못 읽으면 던진다(부르는 쪽이 못봄으로 적는다). */
/** matrix include를 식 안의 JSON({"os":…,"route":…})으로 적은 흐름(비공개일 때 Windows 길을 빼는 conditional-qa, 12-19)을 줄 꼴로 편다. */
const 갈래펴기 = (yaml) => String(yaml).replace(/\{"os":"([\w.-]+)","route":"([\w-]+)"\}/g, '\n- os: $1\n  route: $2\n');

const 흐름들 = Object.freeze([
  {
    이름: 'syntax-check',
    시험: (root, yaml) => {
      // YAML 스텝 run → 셸 명령 → node --test 위치 인자(12-07 7차). 주석 · echo 문자열 · heredoc 본문은 실행되지 않으니 세지 않는다.
      // 스텝 · 명령마다 따로 잡는다(12-07 8차 GA1) — 한 스텝을 못 읽어도 다른 스텝에서 확정한 무늬 · 직접 지정은 남기고, 못 읽은 까닭은 도나.못봄에 단다.
      const 무늬 = new Map();
      const 직접 = new Set();
      const { 블록들, 오류들 } = run블록들(yaml, { 계속: true });
      const 못봄들 = [...오류들];
      for (const 블록 of 블록들) {
        try {
          let 나무;
          try { 나무 = 셸명령트리(블록.글); } catch (e) { throw new Error(`${블록.줄번호}번 줄 run을 셸 명령으로 못 나눴다(${e.message})`); }
          const r = nodeTest트리(나무, { 줄번호: 블록.줄번호, 작업폴더: 블록.작업폴더 });
          for (const m of r.무늬들) 무늬.set(`${m.인용됨 ? '"' : ''}${m.값}`, m);
          for (const d of r.직접들) 직접.add(d);
          못봄들.push(...r.오류들);
        } catch (e) {
          못봄들.push(e.message);
        }
      }
      if (!무늬.size) throw new Error(못봄들.length ? 못봄들.join('; ') : 'node --test 줄에서 시험 파일을 못 찾았다');
      const 식들 = [...무늬.values()].map((m) => 무늬식(m.값, { 인용됨: m.인용됨 }));
      const 도나 = (p) => 식들.some((식) => 식.test(p));
      // 글로브 없이 경로를 직접 적은 시험 — 지워져도 CI가 그 경로를 돌려 실패한다(12-07 5차 GA1)
      도나.직접 = 직접;
      if (못봄들.length) 도나.못봄 = 못봄들;
      return 도나;
    },
  },
  {
    이름: 'wide-tests',
    자식명령: true,
    시험: (root, yaml) => {
      const m = yaml.match(/^\s*bundle:\s*\[([^\]\n]*)\]\s*$/m);
      if (!m) throw new Error('matrix bundle 줄을 못 찾았다');
      const { 묶음들 } = require('../ci넓은시험.js');
      const 맞음들 = m[1].split(',').map((s) => s.trim().replace(/^['"]|['"]$/g, '')).filter(Boolean).map((이름) => {
        if (typeof 묶음들[이름] !== 'function') throw new Error(`모르는 묶음 ${이름}`);
        return 묶음들[이름];
      });
      return (p) => !/(^|\/)node_modules\//.test(p) && 맞음들.some((맞음) => 맞음(p));
    },
  },
  {
    이름: 'conditional-qa',
    // 파일읽기(rel): 등록부를 어디서 읽나 — 올릴 커밋에서 읽게 넘긴다(12-07 GA1). 없으면 작업본 파일이다.
    시험: (root, yaml, 파일읽기) => {
      const 길 = [...갈래펴기(yaml).matchAll(/^\s*(?:-\s+)?route:\s*([\w-]+)\s*$/gm)].map((m) => m[1]);
      if (!길.length) throw new Error('matrix route 줄을 못 찾았다');
      const 글 = typeof 파일읽기 === 'function' ? 파일읽기('tools/conditional-qa/cases.json')
        : fs.readFileSync(path.join(root, 'tools', 'conditional-qa', 'cases.json'), 'utf8');
      const 등록 = JSON.parse(String(글));
      const 파일 = new Set(등록.cases.filter((c) => 길.includes(c.route)).map((c) => c.file));
      const 도나 = (p) => 파일.has(p);
      도나.직접 = 파일;  // 등록부에 경로를 직접 적었다(12-07 5차 GA1)
      return 도나;
    },
  },
].map((x) => Object.freeze({ ...x, 파일: 흐름글자리(x.이름) })));

/** 워크플로 글(yaml)의 저장소 체크아웃에 파일들이 내려오는가 → Map(파일 → 참·거짓).
 *  sparse-checkout이 없거나 비었으면 다 받는다(actions/checkout은 빈 목록이면 희소로 받지 않는다). 저장소 체크아웃이 둘 이상이면 던진다.
 *  git 2.41 이상의 `sparse-checkout check-rules`가 작업본 · 색인을 바꾸지 않고 목록만 판정한다(희소 사본이 아니어도 된다). */
function CI에내려오나({ root, 흐름글, 파일들 }) {
  const 목록 = [...new Set(파일들)].filter((f) => typeof f === 'string' && f && !f.includes('\0'));
  const 결과 = new Map();
  const 단계 = 희소단계들(흐름글);
  if (단계.length > 1) throw new Error(`저장소 체크아웃의 sparse-checkout이 ${단계.length}개다`);
  if (!단계.length || !단계[0].규칙.length || !목록.length) { for (const f of 목록) 결과.set(f, true); return 결과; }
  const 폴더 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-희소규칙-'));
  try {
    const 규칙파일 = path.join(폴더, 'rules');
    fs.writeFileSync(규칙파일, `${단계[0].규칙.join('\n')}\n`);
    // core.ignoreCase=false — Windows 저장소 설정(true)을 따르면 /keep/tray.png가 keep/TRAY.PNG까지 받는다고 본다. CI(리눅스)는 대소문자를 가른다.
    const r = spawnSync('git', ['-c', 'core.quotepath=false', '-c', 'core.ignoreCase=false', 'sparse-checkout', 'check-rules', 단계[0].원뿔 ? '--cone' : '--no-cone', '--rules-file', 규칙파일, '-z'],
      { cwd: root, input: `${목록.join('\0')}\0`, encoding: 'utf8', windowsHide: true, maxBuffer: 64 << 20, timeout: 30000 });
    if (r.error || r.status !== 0) {
      throw new Error(`git sparse-checkout check-rules를 못 돌렸다(${r.error ? r.error.code || r.error.message : `종료 ${r.status}: ${String(r.stderr).trim().split('\n')[0]}`}) — git 2.41 이상이 있어야 한다`);
    }
    const 들어옴 = new Set(String(r.stdout).split('\0').filter(Boolean));
    for (const f of 목록) 결과.set(f, 들어옴.has(f));
  } finally {
    fs.rmSync(폴더, { recursive: true, force: true });
  }
  return 결과;
}

/** 읽기 기록 폴더의 JSON들. 깨진 기록은 건너뛴다(쓰다 죽은 프로세스). */
function 기록읽기(폴더) {
  let 이름들 = [];
  try { 이름들 = fs.readdirSync(폴더); } catch { return []; }
  const 결과 = [];
  for (const 이름 of 이름들) {
    if (!이름.endsWith('.json')) continue;
    try {
      const r = JSON.parse(fs.readFileSync(path.join(폴더, 이름), 'utf8'));
      if (r && Number.isInteger(r.pid) && Array.isArray(r.argv)) 결과.push(r);
    } catch { /* 위와 같다 */ }
  }
  return 결과;
}

function 추적목록(root) {
  const r = spawnSync('git', ['-c', 'core.quotepath=false', 'ls-files', '-z'], { cwd: root, encoding: 'utf8', windowsHide: true, maxBuffer: 256 << 20, timeout: 60000 });
  if (r.error || r.status !== 0) throw new Error('git ls-files를 못 돌렸다');
  return String(r.stdout).split('\0').filter(Boolean);
}

/** 커밋의 추적 파일 목록 — 올릴 커밋 그대로 센다(작업본 색인이 아니라, 12-07 GA1). 못 읽으면 던진다. */
function 커밋추적목록(root, 커밋) {
  const r = spawnSync('git', ['-c', 'core.quotepath=false', 'ls-tree', '-r', '-z', '--name-only', String(커밋)],
    { cwd: root, encoding: 'utf8', windowsHide: true, maxBuffer: 256 << 20, timeout: 60000 });
  if (r.error || r.status !== 0) throw new Error(`커밋 ${커밋}의 파일 목록을 못 읽었다(${r.error ? r.error.code || r.error.message : String(r.stderr).trim().split('\n')[0]})`);
  return String(r.stdout).split('\0').filter(Boolean);
}

/** 두 커밋 사이에 바뀐 경로(추가 · 지움 · 고침) — push가 거절돼 다시 쌓은 커밋에서 어느 시험의 읽기 기록이 낡았나 가른다(12-07 GA2). 못 돌리면 던진다.
 *  --no-renames: 이름을 바꾼 파일도 옛 경로(지움)와 새 경로(더함)를 둘 다 낸다 — 옛 경로를 읽던 시험을 놓치지 않는다(12-07 3차 GA2 · GA4).
 *  사용자 설정 diff.renames(copies 포함)보다 이 플래그가 이긴다. */
function 커밋바뀐파일(root, 앞커밋, 뒤커밋) {
  const r = spawnSync('git', ['-c', 'core.quotepath=false', 'diff', '--no-renames', '--name-only', '-z', String(앞커밋), String(뒤커밋)],
    { cwd: root, encoding: 'utf8', windowsHide: true, maxBuffer: 64 << 20, timeout: 30000 });
  if (r.error || r.status !== 0) throw new Error(`커밋 ${String(앞커밋).slice(0, 10)}..${String(뒤커밋).slice(0, 10)}의 바뀐 파일을 못 읽었다(${r.error ? r.error.code || r.error.message : String(r.stderr).trim().split('\n')[0]})`);
  return String(r.stdout).split('\0').filter(Boolean);
}

/** 실제로 내용을 연 읽기인가(read · open) — 있는지만 본(exists · stat) 것은 빠진 파일을 너그럽게 다루는 시험일 수 있어 「커밋에 없음」으로는 짚지 않는다(12-07 GA1). */
const 직접열었나 = (kinds) => Array.isArray(kinds) && kinds.some((k) => k === 'read' || k === 'open');

/** 커밋 안 파일을 읽는 함수(rel → 글)를 만든다(12-07 GA1) — 워크플로 · 조건부 등록부를 작업본이 아니라 실제로 올릴 커밋에서 읽는다.
 *  그 커밋에 파일이 없을 때만 ENOENT로 던진다(그 워크플로는 없는 것이다). 커밋 해시가 틀렸거나 git이 실패하면 일반 오류로 던져
 *  부르는 쪽이 못봄에 적는다 — 파일 없음으로 착각해 조용히 건너뛰지 않게. */
function 커밋파일읽기(root, 커밋) {
  return (rel) => {
    const p = String(rel).replace(/\\/g, '/');
    const 덧 = (r) => (r.error ? r.error.code || r.error.message : `종료 ${r.status}: ${String(r.stderr).trim().split('\n')[0]}`);
    const t = spawnSync('git', ['-c', 'core.quotepath=false', 'ls-tree', '-z', '--format=%(objecttype) %(objectname)', String(커밋), '--', p],
      { cwd: root, encoding: 'utf8', windowsHide: true, timeout: 10000 });
    if (t.error || t.status !== 0) throw new Error(`커밋 ${커밋}의 ${p}를 못 찾았다(${덧(t)})`);
    const 줄 = String(t.stdout).split('\0').filter(Boolean)[0];
    if (!줄) throw Object.assign(new Error(`커밋 ${커밋}에 ${p}가 없다`), { code: 'ENOENT' });
    const [종류, sha] = 줄.trim().split(' ');
    if (종류 !== 'blob') throw new Error(`커밋 ${커밋}의 ${p}가 파일이 아니다(${종류})`);
    const b = spawnSync('git', ['-c', 'core.quotepath=false', 'cat-file', 'blob', sha],
      { cwd: root, encoding: 'utf8', windowsHide: true, maxBuffer: 64 << 20, timeout: 10000 });
    if (b.error || b.status !== 0) throw new Error(`커밋 ${커밋}의 ${p}를 못 읽었다(${덧(b)})`);
    return String(b.stdout);
  };
}

/** 읽기 기록을 고른 시험 파일별로 묶는다 → { 읽음: { 시험: [연 추적 파일] }, 인자: { 시험: [자식 명령에 건넨 추적 파일] }, 본: [기록이 있는 시험] }.
 *  주인: 프로세스와 그 조상 가운데 argv에 고른 시험 파일이 있는 맨 바깥 것(시험이 다른 시험 파일을 띄워도 몰이가 띄운 쪽이 주인이다).
 *  pid는 한 실행 안에서 다시 쓰이고, worker 스레드도 같은 pid로 기록을 따로 남긴다. 그래서 부모 후보는 자식이 시작할 때 살아 있던 같은 pid의
 *  기록이고, 후보들이 서로 다른 주인으로 이어지면 잇지 않는다(잘못 짚기보다 못 보는 쪽을 고른다).
 *  추적: 저장소 추적 파일(없으면 시험이 돈 작업본의 git ls-files에 커밋의 파일을 더한 합집합 — 작업본에서 git add만 하고 커밋에 빠뜨린 파일의
 *  읽기도 버리지 않는다, 12-07 GA1). 더할추적: 이번 push로 처음 들어가는 파일(push 전 작업본에서는 아직 추적 밖이다).
 *  직접도: 참이면 결과에 직접읽음(시험별로 read · open으로 실제로 연 추적 파일)을 더한다 — 희소판정이 올릴 커밋에 없는 파일을 가른다.
 *  셸(cmd.exe · sh)이나 npm처럼 Node가 아닌 프로세스를 거쳐 뜬 자식은 ppid로 기록이 이어지지 않는다 — 기록기가 물려준 조상 Node pid
 *  사슬(ancestors)을 뒤에서부터 보아 처음으로 살아 있던 후보가 있는 조상을 부모로 쓴다(12-07 CA2).
 *  임시 폴더 · node_modules · .tmp처럼 추적되지 않는 파일은 세지 않는다. */
function 시험읽음({ root, 시험, 폴더, 추적 = null, 더할추적 = [], 커밋 = null, 직접도 = false }) {
  const 고른 = new Set(시험.map((t) => String(t).replace(/\\/g, '/')));
  const 기록들 = 기록읽기(폴더);
  if (!기록들.length) return { 읽음: {}, 인자: {}, 본: [], ...(직접도 ? { 직접읽음: {} } : {}) };
  const 기본추적 = 추적 || [...추적목록(root), ...(커밋 ? 커밋추적목록(root, 커밋) : [])];
  const 추적들 = new Set([...기본추적, ...더할추적.map((p) => String(p).replace(/\\/g, '/'))]);
  // 시험의 cwd는 실제 경로(getcwd)라, 저장소 자리가 링크를 거치면 글자가 다르다 — 둘 다 저장소로 본다.
  let 실제 = root;
  try { 실제 = fs.realpathSync.native(root); } catch { /* 그대로 */ }
  const 저장소안 = (full) => 상대(full, root) ?? (실제 !== root ? 상대(full, 실제) : null);
  const byPid = new Map();
  for (const r of 기록들) { if (!byPid.has(r.pid)) byPid.set(r.pid, []); byPid.get(r.pid).push(r); }
  const 시험인가 = (r) => {
    for (const a of r.argv.slice(1)) {
      if (typeof a !== 'string' || !a || a.startsWith('-')) continue;
      const rel = 저장소안(path.resolve(typeof r.cwd === 'string' ? r.cwd : root, a));
      if (rel && 고른.has(rel)) return rel;
    }
    return null;
  };
  const 살았나 = (부모, 자식) => !Number.isFinite(자식.시작) || !Number.isFinite(부모.시작) ||
    (부모.시작 <= 자식.시작 && (!Number.isFinite(부모.끝) || 자식.시작 <= 부모.끝));
  const 기억 = new Map();
  const 주인 = (r, 깊이 = 0) => {
    if (기억.has(r)) return 기억.get(r);
    기억.set(r, null); // 고리를 끊는다
    const 자기 = 시험인가(r);
    let 위 = null;
    if (깊이 < 64) {
      const 후보찾기 = (pid) => (pid === r.pid ? [] : (byPid.get(pid) || []).filter((p) => p !== r && 살았나(p, r)));
      let 부모들 = 후보찾기(r.ppid);
      if (!부모들.length && Array.isArray(r.ancestors)) {
        for (let i = r.ancestors.length - 1; i >= 0 && !부모들.length; i--) {
          if (Number.isInteger(r.ancestors[i])) 부모들 = 후보찾기(r.ancestors[i]);
        }
      }
      // null(주인 없음)도 하나의 갈래로 센다 — 모호한 pid 재사용이면 잇지 않는다
      const 주인들 = new Set(부모들.map((p) => 주인(p, 깊이 + 1)));
      if (주인들.size === 1) 위 = [...주인들][0];
    }
    const 값 = 위 || 자기;
    기억.set(r, 값);
    return 값;
  };
  const 읽음 = new Map(), 인자 = new Map(), 직접 = new Map(), 본 = new Set();
  const 더하기 = (표, t, rel) => { if (!표.has(t)) 표.set(t, new Set()); 표.get(t).add(rel); };
  for (const r of 기록들) {
    const t = 주인(r);
    if (!t) continue;
    본.add(t);
    for (const [full, kinds] of Array.isArray(r.reads) ? r.reads : []) {
      if (!열었나(kinds) || typeof full !== 'string') continue;
      const rel = 저장소안(path.resolve(full));
      if (!rel || !추적들.has(rel)) continue;
      더하기(읽음, t, rel);
      if (직접도 && 직접열었나(kinds)) 더하기(직접, t, rel);
    }
    for (const s of Array.isArray(r.spawns) ? r.spawns : []) {
      for (const rel of [...인자경로(s, root), ...(실제 !== root ? 인자경로(s, 실제) : [])]) if (추적들.has(rel)) 더하기(인자, t, rel);
    }
  }
  const 글로 = (표) => Object.fromEntries([...표].sort(([a], [b]) => (a < b ? -1 : 1)).map(([t, s]) => [t, [...s].sort()]));
  return { 읽음: 글로(읽음), 인자: 글로(인자), 본: [...본].sort(), ...(직접도 ? { 직접읽음: 글로(직접) } : {}) };
}

/** 시험별 읽음을 그 시험이 도는 워크플로의 희소 체크아웃에 댄다 → { 걸림: [{ 흐름, 흐름파일, 시험, 파일들 }], 못봄: [글] }.
 *  흐름글읽기(rel): 워크플로 글을 돌려준다. 파일이 없으면(ENOENT) 그 워크플로는 이 저장소에 없는 것이라 건너뛴다. 그 밖에 못 읽거나
 *  못 가르면 못봄에 적는다(막지 않는다 — CI가 다시 본다). 모름: 읽기 기록을 얻지 못한 시험(일꾼 서버가 읽음을 보내지 않음) —
 *  그 워크플로가 도는 시험이면 못봄에 적는다. 로컬모름: 이 PC에서 돌았는데 읽기 기록이 없거나 빠진 시험(12-07 GA3) — 같이 못봄에 적는다.
 *  파일읽기(rel): 워크플로 밖 기준 파일(conditional-qa 등록부)을 읽는다 — 흐름글읽기와 같은 곳(올릴 커밋)에서 읽게 넘긴다(12-07 GA1).
 *  직접읽음 · 커밋파일(Set): 둘 다 주면, 시험이 실제로 연(read · open) 파일 가운데 올릴 커밋에 아예 없는 것(작업본에서 git add만 하고 이번 push에서
 *  빠뜨린 파일)을 커밋없음 걸림으로 낸다 — 희소 예외 줄이 있어도 CI에는 없다(12-07 GA1). 이미 희소 제외로 걸린 파일은 겹쳐 내지 않는다.
 *  오래됨: push가 거절돼 다시 쌓는 사이 시험 · 의존 파일이 바뀌어 읽기 기록을 버린 시험(12-07 GA2) — 그 워크플로가 도는 시험이면 못봄에 적고,
 *  결과의 오래됨에 남긴다(부르는 쪽이 새 커밋에서 다시 돌릴 수 있게). */
function 희소판정({ root, 읽음 = {}, 인자 = {}, 직접읽음 = null, 커밋파일 = null, 모름 = [], 로컬모름 = [], 오래됨 = [], 흐름글읽기, 파일읽기 = null }) {
  const 걸림 = [], 못봄 = [], 도는오래됨 = new Set();
  const 시험들 = [...new Set([...Object.keys(읽음), ...Object.keys(인자), ...Object.keys(직접읽음 || {})])];
  if (!시험들.length && !모름.length && !로컬모름.length && !오래됨.length && !커밋파일) return { 걸림, 못봄, 오래됨: [] };
  const 읽기함수 = 흐름글읽기 || 파일읽기;
  for (const 흐름 of 흐름들) {
    let yaml;
    try { yaml = 읽기함수(흐름.파일); } catch (e) {
      if (e && e.code === 'ENOENT') continue;
      못봄.push(`${흐름.이름}: 워크플로를 못 읽었다(${e && (e.code || e.message)})`);
      continue;
    }
    try {
      const 도나 = 흐름.시험(root, String(yaml), 파일읽기);
      // 일부 스텝만 못 읽었으면 확정한 것으로 판정하되 못 읽은 까닭도 남긴다(12-07 8차 GA1)
      if (도나.못봄?.length) for (const 이유 of 도나.못봄) 못봄.push(`${흐름.이름}: ${이유}`);
      // 올릴 커밋에서 지워진 시험 파일은 CI가 돌지 않는다 — 못봄 · 오래됨(재실행)에 넣지 않는다(12-07 4차 GA1)
      const 존재 = (t) => !커밋파일 || 커밋파일.has(t);
      const 못본 = 모름.filter((t) => 도나(t) && 존재(t));
      if (못본.length) 못봄.push(`${흐름.이름}: 일꾼 서버가 읽기 기록을 보내지 않아 시험 ${못본.length}개(${못본.slice(0, 2).join(', ')}${못본.length > 2 ? ' …' : ''})의 읽기를 못 봤다`);
      const 로컬못본 = 로컬모름.filter((t) => 도나(t) && 존재(t));
      if (로컬못본.length) 못봄.push(`${흐름.이름}: 이 PC에서 읽기 기록을 얻지 못해 시험 ${로컬못본.length}개(${로컬못본.slice(0, 2).join(', ')}${로컬못본.length > 2 ? ' …' : ''})의 읽기를 못 봤다`);
      const 낡은 = 오래됨.filter((t) => 도나(t) && 존재(t));
      if (낡은.length) {
        for (const t of 낡은) 도는오래됨.add(t);
        못봄.push(`${흐름.이름}: 다시 쌓은 커밋에서 시험·의존 파일이 바뀌어 시험 ${낡은.length}개(${낡은.slice(0, 2).join(', ')}${낡은.length > 2 ? ' …' : ''})의 읽기를 못 봤다`);
      }
      // 올릴 커밋에서 지웠는데 워크플로 · 등록부에는 경로가 직접 남은 시험 — 첫 판에 고른 시험이 아니어도 CI가 그 경로를 돌려 실패한다(12-07 6차 GA3)
      if (커밋파일 && 도나.직접 && 도나.직접.size) {
        const 빠진시험 = [...도나.직접].filter((t) => !커밋파일.has(t)).sort();
        for (const t of 빠진시험) 걸림.push({ 흐름: 흐름.이름, 흐름파일: 흐름.파일, 시험: t, 파일들: [t], 시험없음: true });
      }
      const 판 = 시험들.filter(도나).map((t) => [t, [...new Set([...(읽음[t] || []), ...(흐름.자식명령 ? 인자[t] || [] : [])])]]);
      if (!판.length) continue;
      const 내려옴 = CI에내려오나({ root, 흐름글: String(yaml), 파일들: 판.flatMap(([, 파일들]) => 파일들) });
      for (const [t, 파일들] of 판) {
        const 빠짐 = 파일들.filter((f) => 내려옴.get(f) === false).sort();
        if (빠짐.length) 걸림.push({ 흐름: 흐름.이름, 흐름파일: 흐름.파일, 시험: t, 파일들: 빠짐 });
        if (!커밋파일 || !직접읽음) continue;
        const 빠짐집합 = new Set(빠짐);
        const 없는파일들 = [...new Set(직접읽음[t] || [])].filter((f) => !커밋파일.has(f) && !빠짐집합.has(f)).sort();
        if (없는파일들.length) 걸림.push({ 흐름: 흐름.이름, 흐름파일: 흐름.파일, 시험: t, 파일들: 없는파일들, 커밋없음: true });
      }
    } catch (e) {
      못봄.push(`${흐름.이름}: ${e && e.message}`);
    }
  }
  return { 걸림, 못봄, 오래됨: [...도는오래됨].sort() };
}

/** 걸림 하나를 사람이 읽는 한 줄로 — 무엇을 어디에 더하거나 빼면 되는지까지. */
function 걸림글(x) {
  const 보기 = x.파일들.slice(0, 3).join(', ') + (x.파일들.length > 3 ? ` 외 ${x.파일들.length - 3}개` : '');
  if (x.시험없음) return `${x.시험}가 ${x.흐름} CI에 직접 적혀 있는데 올릴 커밋에서 지워졌다 — ${x.흐름파일}에서도 빼거나 시험 파일을 되살려라`;
  if (x.커밋없음) return `${x.시험}가 올릴 커밋에 없는 파일을 읽는다(${보기}) — 이 파일도 함께 올리거나 시험이 읽지 않게 하라`;
  return `${x.시험}가 ${x.흐름} CI의 희소 체크아웃이 받지 않는 파일을 읽는다(${보기}) — ${x.흐름파일}의 sparse-checkout 예외 줄에 더하거나 시험이 읽지 않게 하라`;
}

/** 시험 프로세스에 읽기 기록을 붙이는 환경 — CI가 쓰는 tools/ci읽기기록.cjs 그대로. 이미 붙은 NODE_OPTIONS 뒤에 더한다. */
function 기록환경(폴더, 앞 = process.env.NODE_OPTIONS) {
  const 기록기 = path.join(__dirname, '..', 'ci읽기기록.cjs').split(path.sep).join('/');
  return { SYNK_READ_TRACE_DIR: 폴더, NODE_OPTIONS: [앞, `--require "${기록기}"`].filter(Boolean).join(' ') };
}

module.exports = {
  흐름들, 갈래펴기, run블록들, 셸명령나누기, 셸명령트리, nodeTest인자들, nodeTest트리, YAML스칼라풀기, 무늬식, CI에내려오나, 시험읽음, 희소판정, 걸림글, 기록환경, 기록읽기, 추적목록, 커밋추적목록, 커밋바뀐파일, 커밋파일읽기 };
