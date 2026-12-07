#!/usr/bin/env node
'use strict';
/* 기기음성찾기 — 고객 화면(experiences/)이 녹음해 둔 목소리 대신 브라우저 · 기기의 기본 읽기 음성을 부르는 자리를 찾는다 (2026-12-06).
 *
 *   node tools/기기음성찾기.js           찾은 파일과 줄, 허용 목록(tools/기기음성허용.json)과 맞는지 보인다
 *   node tools/기기음성찾기.js --json    같은 것을 기계가 읽는 꼴로 낸다
 *   끝 코드: 0 허용 목록과 맞음 · 1 목록 밖 호출, 낡은 줄, 갈래나 까닭이 빈 줄이 있음 · 2 쓰는 법 오류
 *
 * 왜 있나: 11-25에 기계처럼 들리는 말소리를 지적받았고 같은 흠이 화면 두 곳에서 나왔다. 목소리 규칙은 그 전부터 있었는데도
 *   되풀이돼 코드가 잡게 했다(오리진 판 261206-ALL-device-voice-guard). 지킴이 시험은 tests/기기음성지킴이.test.js다.
 *
 * 무엇을 세나: `git ls-files -- experiences`가 내는 .js · .mjs · .cjs · .jsx · .ts · .tsx · .html 가운데 이름에 `.test.`가 없고
 *   qa/ · tests/ · node_modules/ 아래가 아닌 파일에서, 주석을 뺀 코드에 `speechSynthesis`나 `SpeechSynthesisUtterance`가
 *   한 낱말로 나오는 줄. 문자열 안의 낱말('speechSynthesis' in window)은 센다. 주석 안의 낱말은 세지 않는다.
 *   Node 내장 모듈(`node:…`)을 읽는 파일은 화면을 띄워 보는 도구라 손님 귀에 소리를 내지 못하므로 빼고, 뺀 까닭과 함께 따로 보인다.
 *   음성 인식(SpeechRecognition)은 막지 않는다.
 */
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const 뿌리 = path.resolve(__dirname, '..');
const 허용파일 = 'tools/기기음성허용.json';
const 갈래들 = ['녹음 뒤 대체', '기기 음성만', '손님이 고른 읽어주기'];
const 낱말들 = ['speechSynthesis', 'SpeechSynthesisUtterance'];
const 푸는법 = '녹음해 둔 목소리를 먼저 쓰고, 꼭 기기 음성이 필요하면 `tools/기기음성허용.json`에 갈래와 까닭을 적는다';

const 확장자 = /\.(js|mjs|cjs|jsx|ts|tsx|html)$/i;

/** 훑을 파일인가(저장소 뿌리 기준 `/` 경로). */
function 훑을파일인가(rel) {
  const p = String(rel).replace(/\\/g, '/');
  if (!p.startsWith('experiences/')) return false;
  if (!확장자.test(p)) return false;
  if (path.posix.basename(p).includes('.test.')) return false;
  if (/(^|\/)(qa|tests|node_modules)\//.test(p)) return false;
  return true;
}

const 이름글자 = /[A-Za-z0-9_$\u0080-￿]/;
// 이 낱말 뒤의 `/`는 나눗셈이 아니라 정규식의 시작이다.
const 식앞낱말 = new Set(['return', 'typeof', 'instanceof', 'in', 'of', 'new', 'delete', 'void', 'throw', 'case', 'do', 'else', 'yield', 'await']);

/** 같은 길이로 바꾼다 — 줄바꿈은 남기고 나머지는 빈칸으로(줄 번호와 자리가 그대로다). */
const 비우기 = (s) => s.replace(/[^\n]/g, ' ');

/**
 * JS 글에서 주석만 빈칸으로 바꾼다. 문자열(' " `), 틀 글의 ${…}, 정규식 글자 안의 `//` · `/*`는 그대로 둔다.
 * 끝(멈춘 자리)도 돌려준다 — HTML의 <script> 안에서 `</script`를 만나면 멈추게 하려고.
 */
function JS주석빼기(글, { 시작 = 0, 멈춤 = null } = {}) {
  let 밖 = '';
  let i = 시작;
  const n = 글.length;
  let 앞 = ''; // 앞의 뜻 있는 토큰 갈래: '' | '이름' | '값' | '닫음' | '기호'
  let 앞낱말 = '';
  const 틀깊이 = []; // 틀 글 ${ 안에서 연 중괄호 수
  const 멈출까작게 = () => 멈춤 && 글.slice(i, i + 멈춤.length).toLowerCase() === 멈춤;
  const 틀글읽기 = () => { // i는 ` 다음 또는 } 다음(틀 글 안)
    while (i < n) {
      const c = 글[i];
      if (c === '\\') { 밖 += 글.slice(i, i + 2); i += 2; continue; }
      if (c === '`') { 밖 += c; i++; 앞 = '값'; return; }
      if (c === '$' && 글[i + 1] === '{') { 밖 += '${'; i += 2; 틀깊이.push(0); 앞 = '기호'; return; }
      밖 += c; i++;
    }
  };
  while (i < n) {
    if (멈출까작게()) break;
    const c = 글[i];
    const d = 글[i + 1];
    if (c === '/' && d === '/') {
      let j = i;
      while (j < n && 글[j] !== '\n' && !(멈춤 && 글.slice(j, j + 멈춤.length).toLowerCase() === 멈춤)) j++;
      밖 += 비우기(글.slice(i, j)); i = j; continue;
    }
    if (c === '/' && d === '*') {
      const 끝 = 글.indexOf('*/', i + 2);
      const j = 끝 < 0 ? n : 끝 + 2;
      밖 += 비우기(글.slice(i, j)); i = j; continue;
    }
    if (c === '<' && 글.startsWith('<!--', i) && 앞 !== '이름' && 앞 !== '값' && 앞 !== '닫음') {
      // JS 안의 HTML 꼴 한 줄 주석(<!-- …): 브라우저 스크립트는 이를 주석으로 읽는다.
      let j = i;
      while (j < n && 글[j] !== '\n') j++;
      밖 += 비우기(글.slice(i, j)); i = j; continue;
    }
    if (c === '"' || c === "'") {
      let j = i + 1;
      while (j < n && 글[j] !== c && 글[j] !== '\n') j += 글[j] === '\\' ? 2 : 1;
      j = Math.min(n, j + 1);
      밖 += 글.slice(i, j); i = j; 앞 = '값'; continue;
    }
    if (c === '`') { 밖 += c; i++; 틀글읽기(); continue; }
    if (c === '}' && 틀깊이.length && 틀깊이[틀깊이.length - 1] === 0) {
      틀깊이.pop(); 밖 += c; i++; 틀글읽기(); continue;
    }
    if (c === '/') {
      const 정규식 = 앞 === '' || 앞 === '기호' || (앞 === '이름' && 식앞낱말.has(앞낱말));
      if (정규식) {
        let j = i + 1;
        let 묶음 = false;
        while (j < n && 글[j] !== '\n') {
          const e = 글[j];
          if (e === '\\') { j += 2; continue; }
          if (묶음) { if (e === ']') 묶음 = false; } else if (e === '[') 묶음 = true; else if (e === '/') break;
          j++;
        }
        j++;
        while (j < n && /[a-z]/i.test(글[j])) j++;
        밖 += 글.slice(i, j); i = j; 앞 = '값'; continue;
      }
      밖 += c; i++; 앞 = '기호'; continue;
    }
    if (이름글자.test(c)) {
      let j = i;
      while (j < n && 이름글자.test(글[j])) j++;
      앞낱말 = 글.slice(i, j);
      앞 = /^[0-9]/.test(앞낱말) ? '값' : '이름';
      밖 += 앞낱말; i = j; continue;
    }
    if (c === '{') { if (틀깊이.length) 틀깊이[틀깊이.length - 1]++; 앞 = '기호'; }
    else if (c === '}') { if (틀깊이.length) 틀깊이[틀깊이.length - 1]--; 앞 = '닫음'; }
    else if (c === ')' || c === ']') 앞 = '닫음';
    else if (!/\s/.test(c)) 앞 = '기호';
    밖 += c; i++;
  }
  return { 글: 밖, 끝: i };
}

/** HTML 글에서 <!-- … --> 주석과 <script> 안의 JS 주석을 뺀다. 태그 속성(onclick="…")의 글은 그대로 센다. */
function HTML주석빼기(글) {
  let 밖 = '';
  let i = 0;
  const n = 글.length;
  while (i < n) {
    if (글.startsWith('<!--', i)) {
      const 끝 = 글.indexOf('-->', i + 4);
      const j = 끝 < 0 ? n : 끝 + 3;
      밖 += 비우기(글.slice(i, j)); i = j; continue;
    }
    if (글[i] === '<' && /^<script\b/i.test(글.slice(i, i + 8))) {
      const 태그끝 = 글.indexOf('>', i);
      const j = 태그끝 < 0 ? n : 태그끝 + 1;
      밖 += 글.slice(i, j); i = j;
      const js = JS주석빼기(글, { 시작: i, 멈춤: '</script' });
      밖 += js.글; i = js.끝; continue;
    }
    밖 += 글[i]; i++;
  }
  return 밖;
}

/** 파일 이름으로 갈래를 골라 주석을 뺀 글을 낸다(길이와 줄바꿈은 그대로). */
function 주석빼기(글, 파일이름 = 'a.js') {
  const 원 = String(글);
  return /\.html?$/i.test(파일이름) ? HTML주석빼기(원) : JS주석빼기(원).글;
}

const 낱말식 = () => new RegExp(`(?<![A-Za-z0-9_$])(?:${낱말들.join('|')})(?![A-Za-z0-9_$])`, 'g');

/** 글 하나에서 기기 음성 낱말이 나오는 줄들: [{ 줄, 낱말: [...], 글 }]. 줄 번호는 1부터. */
function 글에서찾기(글, 파일이름 = 'a.js') {
  const 원줄 = String(글).split('\n');
  const 뺀줄 = 주석빼기(글, 파일이름).split('\n');
  const 줄들 = [];
  뺀줄.forEach((줄글, k) => {
    const 낱말 = [...줄글.matchAll(낱말식())].map((m) => m[0]);
    if (낱말.length) 줄들.push({ 줄: k + 1, 낱말: [...new Set(낱말)], 글: (원줄[k] || '').trim().slice(0, 200) });
  });
  return 줄들;
}

/** 주석을 뺀 글이 Node 내장 모듈을 읽는가 — 그러면 브라우저가 아니라 Node에서 도는 도구다. */
function Node도구인가(글, 파일이름 = 'a.js') {
  if (/\.html?$/i.test(파일이름)) return false;
  const 뺀글 = 주석빼기(글, 파일이름);
  return /\brequire\s*\(\s*['"]node:|\bfrom\s*['"]node:|\bimport\s*\(\s*['"]node:/.test(뺀글);
}

function git파일들(저장소) {
  const 글 = execFileSync('git', ['-c', 'core.quotepath=false', 'ls-files', '-z', '--', 'experiences'], { cwd: 저장소, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  return 글.split('\0').filter(Boolean);
}

/**
 * 저장소를 훑는다. 더할파일은 아직 git에 없는 새 파일(바로올리기의 SYNK_새파일)을 더할 때 쓴다.
 * 돌려줌: { 찾음: [{ 파일, 줄들 }], 뺀파일: [{ 파일, 까닭, 줄들 }], 훑은수 }
 */
function 찾기({ 저장소 = 뿌리, 더할파일 = [] } = {}) {
  const 후보 = [...new Set([...git파일들(저장소), ...더할파일.map((p) => String(p).replace(/\\/g, '/'))])].filter(훑을파일인가).sort();
  const 찾음 = [];
  const 뺀파일 = [];
  let 훑은수 = 0;
  for (const rel of 후보) {
    let 글;
    try { 글 = fs.readFileSync(path.join(저장소, rel), 'utf8'); } catch { continue; } // 지웠지만 아직 색인에 남은 파일
    훑은수++;
    if (!/speechSynthesis|SpeechSynthesisUtterance/.test(글)) continue;
    const 줄들 = 글에서찾기(글, rel);
    if (!줄들.length) continue;
    if (Node도구인가(글, rel)) { 뺀파일.push({ 파일: rel, 까닭: 'Node 내장 모듈을 읽는 화면 점검 도구라 손님 귀에 소리를 내지 않는다', 줄들 }); continue; }
    찾음.push({ 파일: rel, 줄들 });
  }
  return { 찾음, 뺀파일, 훑은수 };
}

/** 허용 목록을 읽는다: { 파일: [{ 파일, 갈래, 까닭, 고칠차례? }] } */
function 허용읽기(저장소 = 뿌리) {
  return JSON.parse(fs.readFileSync(path.join(저장소, 허용파일), 'utf8'));
}

/** 허용 목록 자체의 흠: 갈래가 셋 밖이거나 까닭이 비었거나 같은 파일이 두 번 나온 줄. */
function 허용목록흠(허용) {
  const 흠 = [];
  const 줄들 = Array.isArray(허용?.파일) ? 허용.파일 : null;
  if (!줄들) return [`${허용파일}에 「파일」 배열이 없다`];
  const 본 = new Set();
  for (const 줄 of 줄들) {
    const 이름 = typeof 줄?.파일 === 'string' ? 줄.파일 : '(이름 없음)';
    if (!줄 || typeof 줄.파일 !== 'string' || !줄.파일) 흠.push(`${허용파일}: 파일 이름이 빈 줄이 있다`);
    if (!갈래들.includes(줄?.갈래)) 흠.push(`${허용파일}: ${이름}의 갈래 「${줄?.갈래 ?? ''}」는 ${갈래들.map((g) => `「${g}」`).join(', ')} 가운데 하나여야 한다`);
    if (typeof 줄?.까닭 !== 'string' || !줄.까닭.trim()) 흠.push(`${허용파일}: ${이름}의 까닭이 비었다`);
    if ('고칠차례' in (줄 || {}) && typeof 줄.고칠차례 !== 'boolean') 흠.push(`${허용파일}: ${이름}의 고칠차례는 true나 false다`);
    if (본.has(이름)) 흠.push(`${허용파일}: ${이름}이 두 번 적혔다`);
    본.add(이름);
  }
  return 흠;
}

/**
 * 찾은 것과 허용 목록을 대 본다.
 * 돌려줌: { 맞음, 목록밖: [{ 파일, 줄들 }], 낡은줄: [파일], 목록흠: [글], 글: 사람이 읽는 실패 글 }
 */
function 대조(결과, 허용) {
  const 목록흠 = 허용목록흠(허용);
  const 허용이름 = new Set((Array.isArray(허용?.파일) ? 허용.파일 : []).map((줄) => 줄?.파일));
  const 찾은이름 = new Set(결과.찾음.map((f) => f.파일));
  const 목록밖 = 결과.찾음.filter((f) => !허용이름.has(f.파일));
  const 낡은줄 = [...허용이름].filter((이름) => typeof 이름 === 'string' && !찾은이름.has(이름)).sort();
  const 글줄 = [];
  for (const f of 목록밖) {
    for (const 줄 of f.줄들) 글줄.push(`허용 목록 밖에서 기기 음성을 부른다: ${f.파일}:${줄.줄} (${줄.낱말.join(', ')}) ${줄.글}`);
  }
  if (목록밖.length) 글줄.push(`푸는 법: ${푸는법}.`);
  for (const 이름 of 낡은줄) 글줄.push(`허용 목록에 있는데 더는 기기 음성을 부르지 않는다(또는 없는 파일이다): ${이름} — ${허용파일}에서 그 줄을 지운다.`);
  글줄.push(...목록흠);
  return { 맞음: !글줄.length, 목록밖, 낡은줄, 목록흠, 글: 글줄.join('\n') };
}

function 사람글(결과, 대조결과, 허용) {
  const 갈래표 = new Map((Array.isArray(허용?.파일) ? 허용.파일 : []).map((줄) => [줄.파일, 줄]));
  const 줄 = [`기기 음성 찾기 — experiences/ 고객 화면 파일 ${결과.훑은수}개를 훑어 ${결과.찾음.length}개 파일에서 찾았다.`, ''];
  for (const f of 결과.찾음) {
    const 허 = 갈래표.get(f.파일);
    줄.push(`${f.파일}  [${허 ? `${허.갈래}${허.고칠차례 ? ', 고칠 차례' : ''}` : '허용 목록 밖'}]`);
    for (const r of f.줄들) 줄.push(`  ${r.줄}: ${r.글}`);
  }
  if (결과.뺀파일.length) {
    줄.push('', '뺀 파일(화면 점검 도구):');
    for (const f of 결과.뺀파일) 줄.push(`  ${f.파일} — ${f.까닭} (${f.줄들.map((r) => r.줄).join(', ')}줄)`);
  }
  줄.push('', 대조결과.맞음 ? `허용 목록(${허용파일})과 맞다.` : 대조결과.글);
  return 줄.join('\n');
}

function 주(argv) {
  const 모름 = argv.filter((a) => a !== '--json');
  if (모름.length) { console.error(`모르는 인자: ${모름.join(' ')}\n쓰는 법: node tools/기기음성찾기.js [--json]`); return 2; }
  const 결과 = 찾기();
  let 허용;
  try { 허용 = 허용읽기(); } catch (e) { 허용 = { 파일: [] }; console.error(`${허용파일}을 읽지 못했다: ${e.message}`); }
  const 대조결과 = 대조(결과, 허용);
  if (argv.includes('--json')) {
    console.log(JSON.stringify({ 훑은수: 결과.훑은수, 찾음: 결과.찾음, 뺀파일: 결과.뺀파일, 맞음: 대조결과.맞음, 목록밖: 대조결과.목록밖.map((f) => f.파일), 낡은줄: 대조결과.낡은줄, 목록흠: 대조결과.목록흠 }, null, 2));
  } else {
    console.log(사람글(결과, 대조결과, 허용));
  }
  return 대조결과.맞음 ? 0 : 1;
}

module.exports = { 갈래들, 낱말들, 푸는법, 허용파일, 훑을파일인가, 주석빼기, 글에서찾기, Node도구인가, 찾기, 허용읽기, 허용목록흠, 대조 };

if (require.main === module) process.exitCode = 주(process.argv.slice(2));
