#!/usr/bin/env node
'use strict';
/* 문지기 — 고친 것을 GitHub에서 세 가지로 확인하고, 다 통과하면 저절로 master에 합친다(2026-12-24 유호님 「문지기를 통과한 변경만 병합」).
 *
 *   node tools/문지기.js 올리기 [--이름 <이름>] [--기다림] [--합치지않음] [--남기고]
 *       지금 가지에 커밋한 것을 최신 master 위에 얹어 GitHub 문지기(.github/workflows/gate.yml)로 보낸다. 시험은 GitHub가 돌아 PC를 쓰지 않는다.
 *       --기다림: 끝날 때까지 보고 걸린 까닭까지 찍는다. --합치지않음: 확인만 한다. --남기고: 커밋하지 않은 고침이 있어도 커밋한 것만 보낸다.
 *   node tools/문지기.js 결과 [--이름 <이름>] [--기다림]   이 가지가 보낸 마지막 확인의 결과와 걸린 까닭
 *   node tools/문지기.js 보기                             최근 확인들과 아직 안 합쳐진 것
 *   node tools/문지기.js 검사 <안전|코드|화면|전부> [--바탕 <커밋>] [--머리 <커밋>]   같은 확인을 이 자리에서 돈다(커밋한 것을 본다)
 *   (gate.yml만 부른다) 펼치기 · 계획 · 파이썬목록 · 화면필요 · 합치기. GitHub에서는 늘 master 판의 이 도구로 확인할 커밋을 본다 —
 *       제 도구로 저를 재면, 검사를 약하게 고친 변경이 그 검사를 통과한다. 이 파일을 고친 변경은 합쳐진 뒤부터 쓰인다
 *   GitHub 로그인(gh)이 있는 자리에서 쓴다. 서버 세션처럼 git만 되는 곳은 바로올리기로 올린다.
 *   작업표(tools/작업표.js)에서 다른 AI가 같은 곳을 맡고 있으면 막지 않고 알린다.
 *
 * 확인하는 것
 *   안전: 커밋마다 더한 비밀키, 개인정보와 비공개 표시(tools/공개검사.js), 합치다 남은 충돌 표시, 큰 파일(tools/git-storage-check.cjs)
 *   코드: 바뀐 파일의 문법(js · ts · json · jsonl · yaml · py · html 안 스크립트), 원천과 생성물의 짝(tools/짝검사.js), Apps Script 배포 표면,
 *         바꾼 것과 바로 이어진 시험(tools/관련시험.js — 바로올리기가 push 전에 도는 것과 같은 고르기)
 *   화면: 핵심 화면 여섯을 크롬으로 열어 눌러 본다(tools/체험스모크.mjs, 390px와 1440px). 화면에 닿는 변경일 때만 연다
 *
 * 막는 기준: 이번 변경이 새로 만든 문제만 막는다. 시험이나 화면이 깨지면 한 번 더 돌리고, 그래도 깨지면 바탕(master)에서 같은 것을 돌려
 *   바탕에서도 깨지면 막지 않고 적는다. 여러 AI가 함께 올리는 저장소라, 남이 깨뜨린 시험 하나가 모두를 멈추지 않게 한다.
 *   master에 합친 뒤에는 전체 시험(syntax-check · wide-tests · conditional-qa)이 최신 한 벌로 다시 본다.
 *
 * 합치기: 보낸 커밋은 이미 master 위에 얹혀 있다. 그사이 master가 그대로면 시험한 그 커밋이 그대로 master가 되고, 움직였으면 GitHub가
 *   합친다. 움직였을 때는 확인을 끝내기 직전에 둘을 합친 판을 지어, 양쪽에 다 이어진 시험과 화면을 한 번 더 본다. master가 몇 분마다 움직여
 *   처음부터 다시 보게 하면 영영 못 합치는 변경이 생기므로, 그 뒤 합치기까지의 짧은 틈은 합친 다음 도는 전체 시험이 맡는다.
 *   겹치면 합치지 않고 남긴다. 어느 쪽도 강제로 밀지 않는다. GITHUB_TOKEN으로 올린 커밋은 다른 워크플로를 띄우지 않으니,
 *   그 변경으로 떠야 할 검사는 합치기가 직접 부른다. 워크플로 파일(.github/workflows)은 GITHUB_TOKEN이 못 고쳐, 확인을 통과하면
 *   보낸 PC가 마저 합친다(그때는 올리기가 끝까지 기다린다). 내 변경에 없는데 그사이 master의 워크플로 파일만 바뀐 때도 GitHub의
 *   합치기 API는 같은 권한 오류(403)를 낸다. 그때는 같은 합침을 git으로 올린다. master 쪽에서 보면 워크플로 파일이 그대로라 받아 준다.
 *
 * 왜 가지가 아니라 refs/ready/ 자리에 올리나: 이 저장소의 검사는 모든 가지의 push에 뜬다. 가지로 올리면 같은 변경에 무거운 검사가 한 벌 더 돈다.
 *   문지기 정의(gate.yml)는 늘 master 것이 쓰이므로, 옛 바탕의 작업본에서 보내도 같은 기준으로 본다.
 *
 * 쓰는 법과 막혔을 때: docs/_ops/배포와_되돌리기.md. 시험: node --test tests/문지기.test.js
 */
const { spawnSync, spawn } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { StringDecoder } = require('node:string_decoder');

const 워크플로 = 'gate.yml';
const 자리앞 = 'refs/ready/';
const 본가지 = 'master';
const 시험한도초 = 20 * 60;
/** 자리표시를 채워야 코드가 되는 틀. 그대로는 읽히지 않으니 문법을 보지 않는다. */
const 틀 = new Set([
  'docs/뇌그물_틀.html',
  'docs/디자인/솔리오_워크플로우계기판_20261203/원고.html',
  'docs/마케팅/PULSE_AI모델_캐스팅_20260930/site-src/template.html',
  'docs/마케팅/PULSE_AI모델_캐스팅_20260930/site-src/template-en.html',
  'docs/마케팅/SYNK_인터뷰_20260923/세로클립_20260927/kit-v1/template.html',
  'docs/마케팅/클라이언트_발주서_20260930/src/template.html',
  'experiences/board-decode/qa/sian-20261104/틀.htm',
  'tools/film-check/template.html',
]);
const 화면들 = Object.freeze([ // 곳: 그 폴더가 공개되면 놓이는 synk.im 주소
  { 이름: '홈', 폴더: 'experiences/synk-home-v2/public', 곳: '/', 대상: null },
  { 이름: 'AI 강의', 폴더: 'experiences/synk-home-v2/public', 곳: '/', 대상: 'shift-lectures' },
  { 이름: '업무 체험', 폴더: 'experiences/ai-one-task', 곳: '/shift/ai-one-task/', 대상: 'shift-one-task' },
  { 이름: 'PULSE 핏', 폴더: 'experiences/studio-fit', 곳: '/studio/fit/', 대상: 'pulse-fit' },
  // 이 화면이 읽는 자료(generated/)는 저장소에 없고 유학 앱의 원본을 복사해 만든다
  { 이름: '유학 비용 점검', 폴더: 'experiences/study-cost-check', 곳: '/study-abroad/check/', 대상: 'path-check', 준비: { 대본: 'sync-data.mjs', 읽는것: ['experiences/path-app/study-data.mjs', 'experiences/path-app/study-shape.mjs'] } },
  { 이름: '관용구 앱', 폴더: 'experiences/idiom-daily', 곳: '/korean/idioms/', 대상: 'lab-idioms' },
]);

// ── 공통 ────────────────────────────────────────────────────────────────────

class 멈춤 extends Error { constructor(글, 코드 = 1) { super(글); this.코드 = 코드; } }

function 돌리기(명령, 인자, { cwd, env, input, timeout, 허용 = [0] } = {}) {
  const r = spawnSync(명령, 인자, { cwd, env, input, timeout, encoding: 'utf8', windowsHide: true, maxBuffer: 256 << 20 });
  const 끝줄들 = () => String(r.stderr || r.stdout || '').split('\n').filter((x) => x.trim()).slice(-6).join(' / ').slice(0, 600); // git은 진짜 까닭을 뒤따르는 오류 네댓 줄보다 먼저 적는다
  if (r.error) throw new 멈춤(`${명령}을 못 돌렸다: ${r.error.code || r.error.message} ${끝줄들()}`.trim());
  if (허용 && !허용.includes(r.status)) throw new 멈춤(`${명령} ${인자.slice(0, 3).join(' ')} 실패(${r.status}): ${끝줄들()}`);
  return r;
}
const git = (root, 인자, 옵션 = {}) => String(돌리기('git', ['-c', 'core.quotepath=false', '--no-pager', ...인자], { cwd: root, ...옵션 }).stdout).replace(/\r?\n$/, '');
const 조상인가 = (root, 앞, 뒤) => 돌리기('git', ['merge-base', '--is-ancestor', 앞, 뒤], { cwd: root, 허용: [0, 1] }).status === 0;
const 짧게 = (커밋) => String(커밋).slice(0, 10);
/** 목록에 열쇠가 같은 것이 남아 있으면 하나 쓰고 참을 주는 함수. 같은 것이 여럿이면 개수만큼만 짝짓는다. */
function 짝짓기(목록, 열쇠 = (x) => x) {
  const 수 = new Map();
  for (const x of 목록) 수.set(열쇠(x), (수.get(열쇠(x)) || 0) + 1);
  return (x) => { const k = 열쇠(x), n = 수.get(k) || 0; if (n) 수.set(k, n - 1); return n > 0; };
}
const 쉬기 = (ms) => new Promise((r) => setTimeout(r, ms));

/** GitHub를 한 번 부른다. 세션 수십 개가 도는 PC에서는 답이 1분을 넘기도 한다(12-25, 커밋만 올라가고 확인을 부르다 멈췄다).
 *  시간이 넘으면 멈추지 않고 「늦음」으로 돌려준다. 묻기만 하는 자리는 답까지()로 다시 묻고, 확인을 부르는 자리는 떠 있는지부터 본다.
 *  gh는 첫인사(TLS)가 10초를 넘기면 스스로 포기하고 끝난다. 이것도 GitHub의 거절이 아니라 늦은 것이다(12-25, 20분 사이 두 번). */
function gh(인자, { 명령 = 'gh', ...옵션 } = {}) {
  let r;
  try { r = 돌리기(명령, 인자, { timeout: 120000, 허용: null, ...옵션 }); } catch (e) {
    if (!/ETIMEDOUT/.test(e.message)) throw e;
    return { ok: false, 상태: 0, 늦음: true, out: '', 오류: 'GitHub 답을 제때 받지 못했다. PC가 바쁘면 같은 명령을 다시 한다' };
  }
  const 못닿음 = r.status !== 0 && /^(?:Get|Post) "https:[^"]*": |^error connecting to /m.test(r.stderr);
  return { ok: r.status === 0, 상태: Number((/HTTP (\d{3})/.exec(r.stderr) || [])[1]) || (r.status === 0 ? 200 : 0), ...(못닿음 && { 늦음: true }), out: String(r.stdout), 오류: String(r.stderr).trim().split('\n').slice(-1)[0] };
}
/** 답이 늦었을 때만 두 번 더 묻는다. 두 번 닿아도 같은, 읽기만 하는 부름에 쓴다. */
function 답까지(부르기, 인자) {
  for (let i = 0; ; i++) { const r = 부르기(인자); if (!r.늦음 || i >= 2) return r; }
}
function 저장소이름(root) {
  if (process.env.GITHUB_REPOSITORY) return process.env.GITHUB_REPOSITORY;
  const m = /github\.com[:/]([^/]+\/[^/]+?)(?:\.git)?$/.exec(git(root, ['remote', 'get-url', 'origin']));
  if (!m) throw new 멈춤('origin이 GitHub 저장소가 아니다');
  return m[1];
}

/** 바탕과 머리 사이에 바뀐 파일 → [{ 상태: 'A'|'M'|'D'…, 경로 }]. 이름 바꿈은 지움과 새 파일로 본다. */
function 바뀐파일(root, 바탕, 머리) {
  const 칸 = git(root, ['diff', '--no-renames', '--name-status', '-z', 바탕, 머리]).split('\0').filter(Boolean);
  const 나옴 = [];
  for (let i = 0; i + 1 < 칸.length; i += 2) 나옴.push({ 상태: 칸[i][0], 경로: 칸[i + 1] });
  return 나옴;
}

/** 여러 「판:경로」의 내용을 한 번에 읽는다 → Map(열쇠 → Buffer | null). */
function 내용들(root, 열쇠들) {
  const 결과 = new Map();
  if (!열쇠들.length) return 결과;
  const r = spawnSync('git', ['cat-file', '--batch'], { cwd: root, input: `${열쇠들.join('\n')}\n`, maxBuffer: 1024 << 20, windowsHide: true });
  if (r.error || r.status !== 0) throw new 멈춤(`git cat-file 실패: ${(r.error && r.error.message) || String(r.stderr).slice(0, 200)}`);
  let 자리 = 0;
  for (const 열쇠 of 열쇠들) {
    const 줄끝 = r.stdout.indexOf(10, 자리);
    const 머리글 = r.stdout.subarray(자리, 줄끝).toString('utf8');
    자리 = 줄끝 + 1;
    const m = / (\w+) (\d+)$/.exec(머리글);
    if (!m) { 결과.set(열쇠, null); continue; } // 없는 파일은 「… missing」 한 줄뿐이다
    결과.set(열쇠, m[1] === 'blob' ? r.stdout.subarray(자리, 자리 + Number(m[2])) : null);
    자리 += Number(m[2]) + 1;
  }
  return 결과;
}

/** git 출력을 \n마다 넘긴다. 수백 MB짜리 차이도 메모리에 쌓지 않는다. */
function 줄마다(root, 인자, 받기) {
  return new Promise((끝, 못) => {
    const ch = spawn('git', ['-c', 'core.quotepath=false', '--no-pager', ...인자], { cwd: root, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    const 풀기 = new StringDecoder('utf8');
    let 남은 = '', 오류 = '';
    ch.stdout.on('data', (b) => {
      const 칸 = (남은 + 풀기.write(b)).split('\n');
      남은 = 칸.pop();
      for (const 줄 of 칸) 받기(줄);
    });
    ch.stderr.on('data', (b) => { 오류 = (오류 + b).slice(-2000); });
    ch.on('error', 못);
    ch.on('close', (code) => { if (남은) 받기(남은); if (code === 0) 끝(); else 못(new 멈춤(`git ${인자[0]} 실패(${code}): ${오류.trim().slice(-300)}`)); });
  });
}
const 차이꼴 = ['-U0', '--no-color', '--no-ext-diff', '--no-textconv', '--no-renames', '--src-prefix=a/', '--dst-prefix=b/'];

/** -U0 차이를 읽어 더한 줄마다 받기({ 경로, 줄, 글, 커밋 })를 부르는 함수를 만든다. 커밋 줄은 \x01로 시작한다. */
function 더한줄읽기(받기) {
  let 경로 = null, 커밋 = null, 번호 = 0, 더할 = 0, 뺄 = 0;
  return (줄) => {
    if (더할 > 0 && 줄[0] === '+') { 더할--; 받기({ 경로, 줄: 번호++, 글: 줄.slice(1).replace(/\r$/, ''), 커밋 }); return; }
    if (뺄 > 0 && 줄[0] === '-') { 뺄--; return; }
    if (줄[0] === '\x01') { 커밋 = 줄.slice(1); 경로 = null; return; }
    if (줄.startsWith('+++ ')) { 경로 = 줄 === '+++ /dev/null' ? null : 줄.slice(4).replace(/\t+$/, '').replace(/^"?b\//, '').replace(/"$/, ''); return; }
    const m = /^@@ -\d+(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(줄);
    if (m) { 뺄 = m[1] === undefined ? 1 : Number(m[1]); 번호 = Number(m[2]); 더할 = m[3] === undefined ? 1 : Number(m[3]); }
  };
}

/** 바뀐 파일의 내용 이름 → [{ 커밋, 경로, 뒤, 앞: [부모마다 있던 것] }]. 합침 커밋은 어느 부모와도 다른 파일만 나온다. 한쪽과 같은 파일은 그쪽 커밋에서 보거나 이미 공개된 것이다. */
function 바뀐내용(root, 인자, 커밋 = null) {
  const 나옴 = [], 칸들 = git(root, [...인자, '--raw', '-z', '--no-abbrev', '--no-renames']).split('\0');
  for (let i = 0; i < 칸들.length; i++) {
    const 글 = 칸들[i].replace(/^\n/, '');
    if (글[0] === '\x01') 커밋 = 글.slice(1);
    if (글[0] !== ':') continue;
    // 콜론이 부모 수만큼 있고, 부모들과 결과의 꼴, 부모들과 결과의 내용 이름이 차례로 이어진다. 파일(10)과 링크(12)만 내용이 있다
    const 부모 = /^:+/.exec(글)[0].length, 칸 = 글.slice(부모).split(' ');
    const 내용 = 칸.slice(부모 + 1, 2 * 부모 + 2).map((x, j) => (/^1[02]/.test(칸[j]) ? x : null));
    나옴.push({ 커밋, 경로: 칸들[++i], 뒤: 내용.pop(), 앞: 내용.filter(Boolean) });
  }
  return 나옴;
}

/** 확인 대의 사본에는 파일 내용이 없다. 그냥 두면 git이 파일마다 GitHub에 다녀오니 볼 것을 한 번에 받아 둔다(12-25, 19초에서 3초). 못 받은 것은 볼 때 git이 다시 받으므로 여기서는 멈추지 않는다. */
function 내용먼저받기(root, 이름들) {
  if (!이름들.length || git(root, ['config', '--type=bool', '--get', 'remote.origin.promisor'], { 허용: [0, 1] }) !== 'true') return;
  돌리기('git', ['-c', 'fetch.negotiationAlgorithm=noop', 'fetch', '-q', '--no-tags', '--no-write-fetch-head', '--filter=blob:none', '--stdin', 'origin'], { cwd: root, input: `${이름들.join('\n')}\n`, 허용: null });
}

// ── 안전 ────────────────────────────────────────────────────────────────────

// 길이가 정해진 열쇠는 바로 뒤에 글자가 더 있으면 다른 값의 한 토막이다. 다만 그 글자가 뒤에 이어 적힌 UTF-16 글의 첫 바이트면(그다음에 빈 바이트나 한글의 나머지 바이트가 온다) 열쇠는 거기서 끝났다
const 열쇠꼴 = Object.freeze([
  ['AWS 열쇠', /\b(?:AKIA|ASIA)[0-9A-Z]{16}(?!\w(?![^\x01-\x7f]))/],
  ['Google API 열쇠', /\bAIza[0-9A-Za-z_-]{35}(?![\w-](?![^\x01-\x7f]))/],
  ['Google 로그인 비밀', /\bGOCSPX-[0-9A-Za-z_-]{20,}/],
  ['Google 접근 표', /\bya29\.[0-9A-Za-z_-]{30,}/],
  ['GitHub 표', /\bgh[pousr]_[0-9A-Za-z]{36,}|\bgithub_pat_[0-9A-Za-z_]{50,}/],
  ['Slack 표', /\bxox[abprs]-[0-9A-Za-z-]{20,}/],
  ['Anthropic 열쇠', /\bsk-ant-[0-9A-Za-z_-]{30,}/],
  ['OpenAI 열쇠', /\bsk-(?:proj|svcacct|admin)-[0-9A-Za-z_-]{30,}/],
  ['Supabase 열쇠', /\bsb_secret_[0-9A-Za-z_-]{20,}|\bsbp_[0-9a-f]{40}(?!\w(?![^\x01-\x7f]))/],
  ['Hugging Face 표', /\bhf_[0-9A-Za-z]{30,}/],
  ['텔레그램 봇 표', /(?<=\b|bot)\d{8,10}(?::|%3[Aa])AA[0-9A-Za-z_-]{33}(?![\w-](?![^\x01-\x7f]))/], // 거의 늘 주소에 bot을 붙여 적고(api.telegram.org/bot…), 쌍점이 %3A로 바뀌기도 한다
  ['npm 표', /\bnpm_[0-9A-Za-z]{36}(?!\w(?![^\x01-\x7f]))/],
  ['결제 열쇠', /\b(?:[rs]k_live_|live_g?sk_)[0-9A-Za-z]{20,}/],
  ['Meta 표', /\bEAA[0-9A-Za-z]{80,}/],
  ['서버용 JWT', /\beyJ[0-9A-Za-z_-]{10,}\.eyJ[0-9A-Za-z_-]{10,}\.[0-9A-Za-z_-]{20,}/],
]);

// 비공개 열쇠는 머리 줄 뒤로 몸이 여러 줄 이어진다. 코드나 주석에 적혀 \n, 따옴표, 더하기, #, //로 나뉘어 있어도 잇는다
const 열쇠덩이 = /-----BEGIN (?:[A-Z]+ )*PRIVATE KEY-----((?:(?:\\[nrt]|[\s"'`,;+\\#*>|/])*(?:(?:Proc-Type|DEK-Info):[^\n\\]*|[A-Za-z0-9+/]{16,}={0,2}))+)/g;

/** 시험과 설명에 쓰는 견본 열쇠인가. 무작위로 만든 진짜 열쇠에 우연히 나올 수 없을 만큼 긴 글만 본다(여섯 글자면 천만에 한 번이 안 된다).
 *  이어진 대문자 A만으로는 견본이라 하지 않는다. 빈 바이트가 그렇게 적혀서, OpenSSH 비공개 열쇠의 첫 줄에는 늘 있다. */
function 견본열쇠(값) {
  const 몸 = 값.replace(/^-----[^-]+-----|^AIza|^A[KS]IA|^[A-Za-z]+(?:[-_][a-z]+)*[-_:.]/, '');
  return /example|sample|dummy-|placeholder|redacted|fixture|abcdefg|1234567/i.test(몸) || /0{8}|[xX]{8}|a{8}/.test(몸) || /[-_](?:fake|test|dummy)(?=[-_]|$)/i.test(값) || new Set(몸.toLowerCase()).size < 7;
}

/** 글에 든 비공개 열쇠 → [{ 이름, 값, 원문, 자리 }]. 값은 몸 전체다. 첫 줄만으로는 가를 수 없다. 암호를 걸지 않은 ssh 열쇠는 첫 줄이 모두 같다. */
function 비공개열쇠(글) {
  return [...글.matchAll(열쇠덩이)].map((m) => ({
    이름: '비공개 열쇠 파일', 값: m[1].replace(/(?:Proc-Type|DEK-Info):[^\n\\]*/g, '').replace(/\\[nrt]|[^A-Za-z0-9+/=]/g, ''),
    원문: m[0], 자리: m.index + m[0].length - m[1].length + m[1].search(/[A-Za-z0-9+/]{16}/),
  })).filter((x) => x.값.length >= 40 && !견본열쇠(x.값));
}

/** 한 줄에서 찾은 비밀키 → [{ 이름, 값 }]. 웹 화면에 실려도 되는 JWT(anon 열쇠)는 뺀다. */
function 열쇠찾기(글) {
  const 나옴 = new Map();
  if (글.length < 20) return [];
  // JSON, 주소, 터미널 기록은 줄바꿈과 따옴표와 색과 줄 지움을 \n, \u0027, %3D, ESC[32m, ESC[K처럼 글자로 적는다. 그 끝 글자가 열쇠 앞에 붙으면 놓치므로, 그것을 뺀 글도 본다(봇 표 가운데의 %3A는 남긴다)
  const 뺀글 = 글.replace(/(?:\x1b|\\(?:u001b|x1b|033|e))\[[\d;?]*[a-z]|\\(?:[bfnrt]|u[\da-f]{4}|x[\da-f]{2})|%(?!3aaa)[\da-f]{2}/gi, ' ');
  for (const 읽을 of new Set([글, 뺀글])) for (const [이름, 꼴] of 열쇠꼴) {
    for (const [값] of 읽을.matchAll(new RegExp(꼴.source, 'g'))) {
      if (이름 === '서버용 JWT') {
        let 몫 = null;
        try { 몫 = JSON.parse(Buffer.from(값.split('.')[1], 'base64url').toString('utf8')); } catch { continue; }
        if (몫?.role !== 'service_role') continue;
      } else if (견본열쇠(값)) continue;
      나옴.set(값, { 이름, 값 });
    }
  }
  return [...나옴.values()];
}
/** 파일 내용을 읽은 글들 → [{ 글, 몇째줄(글의 자리) }]. 빈 바이트가 있으면 UTF-16으로도 읽는다. 윈도 PowerShell 5의 >가 그렇게 적고, >>는 UTF-8로 적던 파일 뒤에도 그렇게 이어 적어 글자 자리가 한 바이트 밀리기도 한다.
 *  박아 넣은 글꼴과 그림은 가린다. 글자가 아무렇게나 이어져 EAA로 시작하는 Meta 표로 보인다(12-25에 재니 저장소에서 Meta 표로 걸린 82곳이 모두 그것이었다). 그 안의 +와 /는 JSON에서 \u002B와 \/로, 주소에서 %2B와 %2F로도 적힌다. */
function 글들(b) {
  const 빈 = b.indexOf(0), 여덟 = String(b), 꼴들 = 빈 < 0 ? [] : [['utf-16le', 0], ['utf-16le', 1], ['utf-16be', 0]];
  if (b[0] === 0xfe) 꼴들.reverse(); // 앞머리 표시가 UTF-16BE면 그렇게 먼저 읽는다
  const 가린 = (글) => 글.replace(/(?:;|%3b)base64(?:,|%2c)(?:[a-z0-9+/=]+|\\+(?:\/|u00(?:2b|2f|3d))|%(?:2b|2f|3d))+/gi, (x) => ' '.repeat(x.length)), 줄수 = (앞) => 앞.split('\n').length;
  return [{ 글: 가린(여덟), 몇째줄: (자리) => 줄수(여덟.slice(0, 자리)) }, ...꼴들.map(([꼴, 부터]) => {
    // 앞머리 표시가 없으면, 빈 바이트가 처음 나온 글자의 앞은 UTF-8로 적힌 줄로 보고 바이트에서 줄바꿈을 센다
    const 글 = new TextDecoder(꼴, { ignoreBOM: true }).decode(b.subarray(부터)), 처음 = 글[0] === '\uFEFF' ? 0 : Math.max(0, (빈 - 부터) >> 1);
    return { 글: 가린(글), 몇째줄: (자리) => 줄수(b.toString('latin1', 0, 부터 + 2 * 처음) + 글.slice(처음, 자리)) };
  })];
}
const 가림 = (값) => `${값.trim().slice(0, 6)}…(${값.length}자)`;

/** 안전 확인 → { 막음: [글], 알림: [글], 줄: [글] } */
async function 안전검사({ root, 바탕, 머리 }) {
  const 막음 = [], 알림 = [], 열쇠들 = new Map(), 표시 = new Map();
  const 넣기 = (k, 어디) => { const 열쇠 = `${k.값}\0${어디.경로}`; if (!열쇠들.has(열쇠)) 열쇠들.set(열쇠, { ...k, ...어디 }); };
  // 저장소가 공개라 뒤 커밋이 지운 것도 기록에 남는다. 그래서 커밋마다 부모에 없던 줄을 본다. 끝 모습도 함께 봐서, master가 지운 것을 합치며 되살린 것까지 찾는다.
  // git이 적어 주는 차이 글은 읽지 않고 내용끼리 견준다. 합침 커밋의 차이 글은 확인 대의 사본에서 멈추거나(--remerge-diff), 부모 하나가 UTF-16이거나 부모가 64개 이상이면 줄을 빼먹는다(-c, 12-25)
  const 커밋마다 = 바뀐내용(root, ['log', '--reverse', '-c', '--format=%x01%H', `${바탕}..${머리}`]);
  const 볼것 = [...커밋마다, ...바뀐내용(root, ['diff', 바탕, 머리], 머리)].filter((x) => x.뒤 && !x.앞.includes(x.뒤));
  const 이름들 = (것들) => [...new Set(것들.flatMap((x) => [x.뒤, ...x.앞]))];
  내용먼저받기(root, 이름들(볼것));
  for (let i = 0; i < 볼것.length; i += 50) {
    const 몫 = 볼것.slice(i, i + 50), 내용 = 내용들(root, 이름들(몫));
    const 읽기 = (이름) => {
      if (!내용.get(이름)) throw new 멈춤(`파일 내용을 읽지 못해 비밀키를 확인하지 못했다: ${이름}`);
      return 글들(내용.get(이름));
    };
    for (const { 커밋, 경로, 뒤, 앞 } of 몫) {
      const 앞글 = 앞.flatMap(읽기).map((x) => x.글), 있던줄 = new Set(앞글.flatMap((x) => x.split(/\r?\n/))), 있던열쇠 = new Set(앞글.flatMap((x) => 비공개열쇠(x).map((k) => k.원문)));
      for (const { 글, 몇째줄 } of 읽기(뒤)) {
        for (const 줄 of 글.split(/\r?\n/)) if (!있던줄.has(줄)) for (const k of 열쇠찾기(줄)) 넣기(k, { 경로, 줄: 몇째줄(글.indexOf(k.값)), 커밋 });
        // 비공개 열쇠는 여러 줄에 걸치니 파일을 통째로 본다. 새 줄만 보면, 머리 줄은 그대로 두고 견본이던 몸만 진짜로 바꾼 것을 놓친다
        for (const k of 비공개열쇠(글)) if (!있던열쇠.has(k.원문)) 넣기(k, { 경로, 줄: 몇째줄(k.자리), 커밋 });
      }
    }
  }
  // 커밋 메시지도 함께 올라가 누구나 본다
  for (const 글 of git(root, ['log', '-z', '--format=%H %B', `${바탕}..${머리}`]).split('\0')) for (const k of [...열쇠찾기(글), ...비공개열쇠(글)]) 넣기(k, { 경로: null, 커밋: 글.split(' ')[0] });
  await 줄마다(root, ['diff', ...차이꼴, 바탕, 머리], 더한줄읽기(({ 경로, 줄, 글 }) => {
    if (!경로 || !/^(?:<{7}|>{7})(?: |$)/.test(글)) return;
    if (!표시.has(경로)) 표시.set(경로, { 줄, 꼴: new Set() });
    표시.get(경로).꼴.add(글[0]);
  }));
  for (const x of 열쇠들.values()) {
    // 이미 공개된 값은 막아도 되돌릴 수 없어 알리기만 한다(진짜면 새로 발급받을 일이다). 시험 폴더라고 봐주지 않는다. 공개 저장소에서는 어디에 두든 똑같이 보인다
    const 바탕것 = x.경로 && [...내용들(root, [`${바탕}:${x.경로}`]).values()][0];
    const 있던 = Boolean(바탕것) && 글들(바탕것).some(({ 글 }) => (x.이름 === '비공개 열쇠 파일' ? 비공개열쇠(글).some((k) => k.값 === x.값) : 글.includes(x.값)));
    const 글 = `${x.이름}: ${x.경로 ? `${x.경로}:${x.줄}` : '커밋 메시지'} ${가림(x.값)} (커밋 ${짧게(x.커밋)})`;
    if (있던) 알림.push(`전부터 들어 있던 ${글}`);
    else 막음.push(`${글} — 진짜 열쇠면 그 커밋부터 빼고 다시 쌓는다(뒤에서 지워도 기록에 남는다). 견본이면 값에 EXAMPLE을 넣는다`);
  }
  for (const [경로, x] of 표시) if (x.꼴.size === 2 && !경로.startsWith('tests/')) 막음.push(`합치다 남은 충돌 표시: ${경로}:${x.줄}`);

  const 공개 = await require('./공개검사.js').범위검사({ 저장소: root, 바탕, 머리, 공개판: 바탕 });
  if (공개.켜짐 === false) 막음.push('공개 검사의 허용 목록(tools/공개검사_허용.json)이 없어 개인정보를 확인하지 못했다. 그 파일을 되살린 뒤 보낸다');
  for (const x of 공개.걸림 || []) 막음.push(`${x.규칙}: ${x.경로}${x.줄 ? `:${x.줄}` : ''} ${x.값 || ''}`.trim());

  const 용량 = 돌리기(process.execPath, [path.join(__dirname, 'git-storage-check.cjs'), '--base', 바탕, '--head', 머리, '--allow-lazy-fetch'], { cwd: root, 허용: null, timeout: 600000 }); // 세션 수십 개가 도는 PC에서는 큰 변경 하나에 3분 가까이 걸린다(12-25)
  if (용량.status !== 0) 막음.push(`저장 용량 검사: ${`${용량.stdout}\n${용량.stderr}`.trim().split('\n').slice(0, 6).join(' / ').slice(0, 600) || `아무 글 없이 끝났다(${용량.status ?? 용량.signal})`}`);
  return { 막음, 알림, 줄: [`커밋마다 바꾼 파일 ${커밋마다.length}개와 커밋 메시지에서 비밀키, 개인정보, 충돌 표시, 큰 파일을 봤다`] };
}

// ── 코드: 문법 ──────────────────────────────────────────────────────────────

let 파서 = null;
/** 깨진 자리 둘레의 글. 한 줄로 묶인 파일은 줄머리만 보면 어디가 깨졌는지 알 수 없다 */
const 줄보기 = (줄, 칸 = 0) => { const 조각 = String(줄 ?? '').slice(Math.max(0, 칸 - 40), 칸 + 40).trim(); return 조각 ? ` 「${조각}」` : ''; };
/** js 글의 문법 오류 → 글 또는 null. 꼴을 모르면 스크립트와 모듈 어느 쪽으로든 읽히면 괜찮다. 밖return은 함수 밖 return을 봐줄 꼴이다. */
function js문법(글, 꼴, 밖return = ['script']) {
  파서 ??= require('acorn');
  const 해보기 = (sourceType) => {
    try { 파서.parse(글, { ecmaVersion: 'latest', allowHashBang: true, sourceType, allowReturnOutsideFunction: 밖return.includes(sourceType) }); return null; } catch (e) { return { 곳: e.pos ?? 0, 글: `${e.message}${줄보기(글.split('\n')[e.loc?.line - 1], e.loc?.column)}` }; }
  };
  const 첫 = 해보기(꼴 || 'script'), 둘 = 첫 && !꼴 ? 해보기('module') : 첫;
  return 둘 && (둘.곳 > 첫.곳 ? 둘 : 첫).글; // 더 멀리 읽은 쪽이 그 파일의 꼴이다. 모듈을 스크립트로 읽은 말은 늘 「첫 import」라, 어디가 깨졌는지 말해 주지 못한다
}
/** JSON 글의 문법 오류 → 글 또는 null. 어디를 고칠지 보이게 깨진 줄도 적는다. */
function json문법(글) {
  try { JSON.parse(글); return null; } catch (e) {
    const 곳 = /position (\d+)/.exec(e.message)?.[1] ?? (/end of JSON/.test(e.message) ? 글.trimEnd().length : null); // 자리를 말하지 않는 오류는 그 둘레의 글을 스스로 보인다
    if (곳 === null) return e.message;
    const 앞 = 글.slice(0, Number(곳)).split('\n');
    return `${e.message}${줄보기(글.split('\n')[앞.length - 1], 앞.at(-1).length)}`;
  }
}

/** html 안 스크립트의 문법 → [오류 글]. 하나가 깨져도 브라우저는 나머지를 읽으니 끝까지 본다. src가 있는 것과 모르는 type(틀 · 셰이더)은 보지 않는다. */
function html문법(글) {
  const 나옴 = [];
  for (const m of 글.matchAll(/<!--[\s\S]*?-->|<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)) { // 주석 속에 적힌 태그는 스크립트가 아니다
    if (m[1] === undefined || /\bsrc\s*=/i.test(m[1]) || !m[2].trim()) continue;
    const 종류 = (/\btype\s*=\s*["']?([^"'\s>]+)/i.exec(m[1]) || [])[1]?.toLowerCase() || '';
    let 오류 = null;
    if (['', 'text/javascript', 'application/javascript'].includes(종류)) 오류 = js문법(m[2], 'script', []); // 브라우저는 함수 밖 return을 못 읽는다
    else if (종류 === 'module') 오류 = js문법(m[2], 'module');
    else if (['application/json', 'application/ld+json', 'importmap'].includes(종류)) 오류 = json문법(m[2]);
    if (오류) 나옴.push(`${글.slice(0, m.index).split('\n').length}번째 줄에서 시작하는 스크립트: ${오류}`);
  }
  return 나옴;
}

/** 파일 하나의 문법 → [오류 글]. 괜찮거나 보지 않는 종류면 비어 있다. py와 yaml은 파이썬문법이 한꺼번에 본다. */
function 문법(경로, 버퍼) {
  if (버퍼.length > 8 << 20 || 버퍼.includes(0) || /\.d\.[cm]?ts$/i.test(경로)) return []; // 타입만 적은 선언 파일은 esbuild가 읽지 못한다
  const 글 = 버퍼.toString('utf8').replace(/^\uFEFF/, '');
  const 하나 = (오류) => (오류 ? [오류] : []);
  switch (path.posix.extname(경로).toLowerCase()) {
    case '.js': case '.gs': return 하나(js문법(글, null, /(?:^|\/)\.claude\/workflows\//.test(경로) ? ['script', 'module'] : undefined)); // Claude의 워크플로 대본은 모듈이면서 함수 밖에서 return한다
    case '.cjs': return 하나(js문법(글, 'script'));
    case '.mjs': return 하나(js문법(글, 'module'));
    case '.html': case '.htm': return html문법(글);
    case '.json': return /(?:^|\/)(?:[jt]sconfig[^/]*|\.vscode\/[^/]*)\.json$/.test(경로) ? [] : 하나(json문법(글)); // 이 둘은 주석을 쓴다
    case '.jsonl': return 글.split('\n').flatMap((줄, i) => 하나(줄.trim() && json문법(줄)).map((오류) => `${i + 1}번째 줄: ${오류}`));
    case '.ts': case '.tsx': case '.jsx': case '.mts': case '.cts': {
      try { require('esbuild').transformSync(글, { loader: { '.tsx': 'tsx', '.jsx': 'jsx' }[path.posix.extname(경로).toLowerCase()] || 'ts', logLevel: 'silent' }); return []; } catch (e) { return [`${e.errors?.[0]?.text || e.message}${줄보기(e.errors?.[0]?.location?.lineText, e.errors?.[0]?.location?.column)}`]; }
    }
    default: return [];
  }
}

const 파이썬글 = `import sys, json, ast
kind, rows = json.load(sys.stdin)
if kind == 'yaml':
    import yaml
out = []
for name, text in rows:
    try:
        ast.parse(text) if kind == 'py' else list(yaml.safe_load_all(text))
    except Exception as e:
        out.append([name, (str(e) + ' ' + (getattr(e, 'text', None) or '')).replace('\\n', ' ').strip()[:300]])
print(json.dumps(out))
`;
/** py나 yaml 파일들([[경로, 글]…])을 파이썬 한 번으로 본다 → Map(경로 → 오류), 읽을 도구가 없으면 null. */
function 파이썬문법(종류, 줄들) {
  if (!줄들.length) return new Map();
  // 깐 파이썬에는 yaml이 없을 수 있어 러너의 시스템 파이썬까지 차례로 본다
  for (const 명령 of ['python', 'python3', '/usr/bin/python3']) {
    const r = spawnSync(명령, ['-X', 'utf8', '-I', '-c', 파이썬글], { input: JSON.stringify([종류, 줄들]), encoding: 'utf8', windowsHide: true, timeout: 60000, maxBuffer: 64 << 20 });
    if (r.status === 0) { try { return new Map(JSON.parse(r.stdout)); } catch { /* 다음 파이썬 */ } }
  }
  return null;
}
const 파이썬종류 = (경로) => ({ '.py': 'py', '.yml': 'yaml', '.yaml': 'yaml' })[path.posix.extname(경로).toLowerCase()] || null;

/** 바뀐 파일의 문법 확인. 전부터 깨져 있던 파일도 막는다. 봐주면 그 안에 새로 낸 오류가 숨고, 코드로 도는 파일 가운데 깨져 있는 것은 없다(12-24 저장소 전체를 대 봄).
 *  시험 재료는 일부러 깨뜨린 것이 있어 뺀다. */
function 문법검사({ root, 머리, 바뀐 }) {
  const 막음 = [], 알림 = [], 걸린 = [];
  let 못본 = 0;
  // 읽을 도구가 없으면 안 본 것이지 괜찮은 것이 아니다. GitHub에서는 막고, 도구가 다 안 깔린 PC에서 손으로 돌릴 때는 알리기만 한다
  const 못봄 = (글, 수) => { 못본 += 수; (일회용인가() ? 막음 : 알림).push(글); };
  const 볼것들 = 바뀐.filter((x) => x.상태 !== 'D' && /\.(?:[cm]?js|gs|html?|jsonl?|[cm]?tsx?|jsx|py|ya?ml)$/i.test(x.경로) && !/(?:^|\/)(?:fixtures?|픽스처)\//.test(x.경로) && !틀.has(x.경로));
  const ts인가 = (x) => /\.(?:[cm]?tsx?|jsx)$/i.test(x.경로), ts수 = 볼것들.filter(ts인가).length;
  let esbuild있나 = true;
  if (ts수) try { require('esbuild'); } catch { esbuild있나 = false; 못봄(`esbuild가 없어 ts 파일 ${ts수}개의 문법을 못 봤다`, ts수); }
  const 볼것 = 볼것들.filter((x) => esbuild있나 || !ts인가(x));
  const 지금 = 내용들(root, 볼것.map((x) => `${머리}:${x.경로}`));
  const 파이썬 = { py: [], yaml: [] };
  for (const x of 볼것) {
    const b = 지금.get(`${머리}:${x.경로}`);
    if (!b) continue;
    const 종류 = 파이썬종류(x.경로);
    if (종류) { if (!b.includes(0)) 파이썬[종류].push([x.경로, b.toString('utf8')]); continue; }
    const 오류들 = 문법(x.경로, b);
    if (오류들.length) 걸린.push([x.경로, 오류들]);
  }
  for (const [종류, 줄들] of Object.entries(파이썬)) {
    const r = 파이썬문법(종류, 줄들);
    if (!r) { 못봄(`파이썬으로 ${종류} 파일 ${줄들.length}개의 문법을 못 봤다`, 줄들.length); continue; }
    for (const [경로, 오류] of r) 걸린.push([경로, [오류]]);
  }
  for (const [경로, 오류들] of 걸린) 막음.push(`문법 오류: ${경로} — ${오류들.slice(0, 3).join(' / ')}${오류들.length > 3 ? ` 등 ${오류들.length}곳` : ''}`);
  if (걸린.length) 알림.push('자리표시를 채워야 코드가 되는 틀이면 tools/문지기.js의 「틀」에 경로를 적고 node tools/바로올리기.js로 함께 올린다');
  return { 막음, 알림, 본: 볼것들.length - 못본 };
}

// ── 코드: 시험 ──────────────────────────────────────────────────────────────

/** 고른 시험이나 그 시험이 불러오는 파일이 파이썬 · ffmpeg · 형제 저장소의 꾸러미를 부르나. 부르지 않으면 그것을 까는 1~2분을 아낀다. */
function 도구쓰나(root, 시험) {
  const 꼴 = /ffmpeg|ffprobe|python|\.py\b|SYNK-talk|SYNK-website|parse5|postcss/i;
  let 찾기 = null;
  try { 찾기 = require('./관련시험.js').불러오는파일찾기(root); } catch { /* 시험 파일만 본다 */ }
  const 본 = new Set();
  for (const t of 시험.filter((p) => !p.startsWith('packages/atlas/'))) { // Atlas의 시험은 제 꾸러미에 깔린 것만 쓴다
    let 이어진 = [];
    try { 이어진 = (찾기 && 찾기(t)) || []; } catch { return true; }
    for (const p of [t, ...이어진]) {
      if (본.has(p)) continue;
      본.add(p);
      try { if (꼴.test(fs.readFileSync(path.join(root, p), 'utf8'))) return true; } catch { /* 없는 파일 */ }
    }
  }
  return false;
}

/** 이 변경이 깰 수 있는 Atlas 꾸러미의 시험. syntax-check.yml이 꾸러미의 실행기(npm run check)로 돌아서 관련시험의 후보에 없다.
 *  build 묶음은 게임과 문항 은행과 학습 지도를 읽고(은행은 tools/lib의 파일도 부른다) 다른 묶음에도 게임을 읽는 시험이 있어, 그쪽을 고친 변경에도 돈다.
 *  이것을 안 돌던 12월 15일, 20일, 25일에 build를 깬 변경이 그대로 들어와 master의 검사가 29번 빨갰다. 맨 위 atlas/는 옛 엔진이고, 모든 묶음이 새 엔진과 맞대 본다.
 *  unit은 tests/atlas-package.test.js가 돌고, properties는 합친 뒤 master의 검사가 본다. learners와 변형 시험은 CI에 없어, 두뇌를 고쳤으면 packages/atlas에서 npm run gate를 손으로 돌린다. */
function 아틀라스시험(root, 경로들) {
  const 볼 = 경로들.filter((p) => /\.(?:[cm]?js|json|html)$/.test(p)), 엔진 = 볼.some((p) => /^(?:packages\/)?atlas\//.test(p));
  if (!엔진 && !볼.some((p) => /^(?:experiences|strata|tools\/lib)\//.test(p))) return [];
  const 무늬 = (...묶음) => ['--', ...묶음.map((m) => `packages/atlas/test/${m}/*.test.mjs`)];
  const 나머지 = 무늬('record', 'coach', 'flow'), 고른 = 엔진 ? ['ls-files', ...나머지] : ['grep', '--cached', '-l', 'experiences', ...나머지]; // grep은 없으면 1로 끝난다
  return [['ls-files', ...무늬('build')], 고른].flatMap((인자) => git(root, 인자, { 허용: [0, 1] }).split('\n').filter(Boolean));
}

/** 이번 변경에 돌 시험과 갖출 꾸러미를 정한다. */
function 시험계획({ root, 머리, 바뀐, 몫 = 혼자 }) { // → { 전체: 이어진 시험 모두, 시험: 그 가운데 이 대의 몫, … }
  const 경로들 = 바뀐.map((x) => x.경로);
  const { 관문인가 } = require('./lib/올리기전좁히기.cjs'), { 핵심승격경로인가 } = require('./lib/핵심경로.cjs');
  const 짝 = 몫.차례 === 1 ? require('./짝검사.js').고르기({ root, 바뀐: 경로들 }) : [];
  const 고름 = require('./관련시험.js').고르기({ root, 바뀐: 경로들 });
  if (고름.code === 'PARSE_ERROR') return { 전체: [], 시험: [], 간접: [], 짝, 설치: ['.'], 몫, 못고름: (고름.errors || []).slice(0, 3).map(String).join(' / ') || '까닭 모름' };
  const 간접 = new Set(고름.간접 || []);
  const 모두 = 경로들.some((p) => 관문인가(p) || 핵심승격경로인가(p)); // 올리기 · 시험 · 배포 관문이나 결제, 로그인, 백업처럼 되돌리기 어려운 것을 바꾸면 PC에서처럼 몇 다리 건너 이어진 시험까지 돈다
  const 전체 = [...(모두 ? 고름.시험 : 고름.시험.filter((t) => !간접.has(t))), ...아틀라스시험(root, 경로들)];
  // 깔 것은 제 몫이 아니라 전체에 맞춘다. 합친 판에서는 어느 대든 양쪽에 다 이어진 시험을 모두 다시 본다
  const 설치 = new Set(['.']);
  if (전체.length) for (const p of require('./일꾼시험.js').격리설치폴더(root, 머리, 전체, process.env)) 설치.add(p);
  for (const { 줄 } of 짝) for (const p of 줄.환경 || []) if (/(?:^|\/)node_modules\//.test(p)) 설치.add(p.replace(/\/?node_modules\/.*$/, '') || '.');
  return { 전체, 시험: 내몫(전체, 몫), 몫, 간접: 모두 ? [] : [...간접], 짝, 설치: [...설치], 까닭: 고름.까닭 || {}, 기록전용: Boolean(고름.기록전용) };
}

const 혼자 = Object.freeze({ 차례: 1, 수: 1 });
/** 「2/3」 → { 차례: 2, 수: 3 }. 안 주면 혼자 다 본다. */
function 몫읽기(글) {
  if (!글) return 혼자;
  const [, 차례, 수] = (/^([1-9])\/([1-9])$/.exec(글) || []).map(Number);
  if (!(차례 <= 수)) throw new 멈춤(`--몫은 「2/3」처럼 준다: ${글}`, 2);
  return { 차례, 수 };
}
/** 여러 대 가운데 이 대가 볼 시험. 파일 이름으로 갈라서, 대마다 본 목록이 조금 달라도 한 파일은 늘 같은 대의 몫이다. */
const 내몫 = (시험, 몫) => 시험.filter((p) => parseInt(crypto.createHash('sha1').update(p).digest('hex').slice(0, 8), 16) % 몫.수 === 몫.차례 - 1);
/** wide-tests.yml이 도는 시험인가. syntax-check.yml은 tests/*.test.js와 Atlas 꾸러미의 시험을 돈다. */
const 넓은시험인가 = (p) => !/^(?:tests\/[^/]+\.test\.js$|packages\/atlas\/)/.test(p);

/** 시간이 다 돼 멈춘 판에서 먼저 볼 파일. node는 결과를 파일 이름 차례로 적으니, 마지막에 적힌 파일이나 바로 다음 파일이 붙잡고 있던 것이다. */
function 멈춘자리(tap, root, 파일들) {
  const 본 = new Set([...tap.matchAll(/^\s*location: '(.+):\d+:\d+'$/gm)].map((m) => path.relative(root, path.resolve(root, m[1].replaceAll('\\\\', '\\'))).split(path.sep).join('/')));
  const 차례 = [...파일들].sort(), 끝 = 차례.findLastIndex((p) => 본.has(p));
  return 차례.slice(Math.max(0, 끝), 끝 + 3);
}

/** node --test 한 판 → { 끝, 초, 시간넘김, 멈춘: [파일], 못끝냄, 셈: { 시험, 통과 }, 실패: [{ 파일, 이름, 통째, 줄, 글 }] }. 실행은 시험에서만 바꿔 끼운다. */
function 시험돌리기(root, 파일들, { 한도초, 실행 = spawnSync }) {
  const { tap실패 } = require('./lib/tap실패.js');
  // node는 없는 파일을 말없이 건너뛴다. 받을 파일 목록(syntax-check.yml)을 줄인 변경이 시험 없이 지나가지 않게 먼저 본다
  const 없는 = 파일들.filter((p) => !fs.existsSync(path.join(root, p)));
  if (없는.length) return { 끝: false, 시간넘김: false, 못끝냄: `돌릴 시험 파일이 자리에 없다: ${없는.slice(0, 3).join(', ')}${없는.length > 3 ? ` 등 ${없는.length}개` : ''}`, 셈: { 시험: 0, 통과: 0 }, 실패: [], 초: 0 };
  const 폴더 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-gate-'));
  const 시작 = Date.now();
  try {
    const tap = path.join(폴더, 'r.tap');
    const env = { ...process.env, CI: '1', SYNK_REQUIRE_TALK_SOURCE: '0', ELECTRON_SKIP_BINARY_DOWNLOAD: '1' };
    delete env.NODE_TEST_CONTEXT;
    const r = 실행(process.execPath, ['--test', '--test-timeout=300000', '--test-reporter=tap', `--test-reporter-destination=${tap}`, ...파일들],
      { cwd: root, env, encoding: 'utf8', timeout: Math.max(1, 한도초) * 1000, killSignal: 'SIGKILL', maxBuffer: 256 << 20, windowsHide: true });
    const 시간넘김 = r.error?.code === 'ETIMEDOUT';
    const 글 = fs.existsSync(tap) ? fs.readFileSync(tap, 'utf8') : '', 본 = tap실패(글, { root });
    const 실패 = (본.실패 || []).map((f) => {
      const 통째 = Boolean(f.파일) && path.resolve(root, String(f.시험)) === path.resolve(root, f.파일);
      return { 파일: f.파일 || null, 이름: String(f.시험), 통째, 줄: 통째 ? null : Number(/:(\d+)$/.exec(f.위치 || '')?.[1]) || null,
        글: [f.오류, ...(f.까닭 || [])].filter(Boolean).slice(0, 4).join(' / ').slice(0, 600) };
    });
    let 못끝냄 = null;
    // 신호로 멈춘 판은 앞에서 실패가 몇 개 적혔든 나머지 시험을 돌지 못한 것이다
    if (!시간넘김 && (r.error || r.status === null)) 못끝냄 = `시험 실행기가 도중에 멈췄다(${r.error?.code || r.signal})`;
    else if (!시간넘김 && r.status !== 0 && !실패.length) 못끝냄 = `시험 실행기가 ${r.status ?? r.signal}로 끝났는데 깨진 시험을 못 찾았다: ${String(r.stderr).trim().split('\n').slice(-3).join(' / ').slice(0, 300)}`;
    else if (!시간넘김 && !본.시험) 못끝냄 = '시험이 하나도 돌지 않았다';
    return { 끝: !시간넘김 && !못끝냄, 시간넘김, 멈춘: 시간넘김 ? 멈춘자리(글, root, 파일들) : [], 못끝냄, 셈: { 시험: 본.시험 || 0, 통과: 본.통과 || 0 }, 실패, 초: Math.round((Date.now() - 시작) / 1000) };
  } finally { fs.rmSync(폴더, { recursive: true, force: true, maxRetries: 3 }); }
}

/** 머리에서 몇째 줄이던 것이 바탕에서는 몇째 줄이었나 → 줄 번호. 이번에 더하거나 고친 줄이면 null이다. */
function 옛줄(root, 바탕, 머리, 경로, 줄) {
  let 밀림 = 0;
  for (const [, 뺀 = '1', 곳, 더한 = '1'] of git(root, ['diff', ...차이꼴, 바탕, 머리, '--', 경로]).matchAll(/^@@ -\d+(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/gm)) {
    const 처음 = Number(곳), 수 = Number(더한);
    if (줄 < 처음 + (수 ? 0 : 1)) break; // 이 줄보다 뒤의 고침이다. 지우기만 한 자리는 앞줄의 번호로 적힌다
    if (줄 < 처음 + 수) return null;
    밀림 += 수 - Number(뺀);
  }
  return 줄 - 밀림;
}

/** 깨진 시험을 한 번 더, 그다음 바탕에서 돌려 이번 변경이 깨뜨린 것만 남긴다. 돌림(파일들, '머리'|'바탕') → 시험돌리기의 결과. 바탕줄(실패) → 바탕에서의 줄 번호나 null. */
function 새실패가리기(처음, 돌림, 바탕에있나, 바탕줄 = (x) => x.줄) {
  // 한 파일에 같은 이름의 시험이 여럿일 수 있어 자리까지 본다. 이름만 보면, 하나를 고치면서 다른 하나를 깨뜨린 변경이 「전부터 깨져 있던 것」이 된다
  const 열쇠 = (x) => `${x.파일}\0${x.이름}\0${x.줄 ?? ''}`;
  const 파일들 = [...new Set(처음.실패.map((x) => x.파일))].filter(Boolean);
  if (!파일들.length) return { 막음: 처음.실패, 흔들림: [], 전부터: [] };
  const 다시 = 돌림(파일들, '머리');
  const 다시깨짐 = 짝짓기(다시.실패, 열쇠), 처음깨짐 = 짝짓기(처음.실패, 열쇠);
  // 다시 돌린 판이 끝까지 못 갔으면, 거기서 안 보인 실패를 「괜찮아졌다」로 치지 않는다
  const 남음 = 처음.실패.filter((x) => !x.파일 || 다시깨짐(x) || !다시.끝);
  const 흔들림 = 처음.실패.filter((x) => !남음.includes(x));
  남음.push(...다시.실패.filter((x) => !처음깨짐(x)));
  const 볼파일 = [...new Set(남음.map((x) => x.파일))].filter((p) => p && 바탕에있나(p));
  const 바탕판 = 볼파일.length ? 돌림(볼파일, '바탕') : { 실패: [] };
  // 바탕에서 같은 시험이 깨진 것을 본 때만 봐준다. 파일째 죽어 있던 시험이 이제 돌면서 깨지는 것은 전부터 깨져 있었는지 알 수 없어 막는다
  const 바탕깨짐 = 짝짓기(바탕판.실패, 열쇠);
  const 전부터 = 남음.filter((x) => {
    const 줄 = x.줄 == null ? null : 바탕줄(x);
    if (!x.파일 || (x.줄 != null && 줄 === null)) return false; // 이번에 더하거나 고친 시험이다
    return 바탕깨짐({ ...x, 줄 });
  });
  return { 막음: 남음.filter((x) => !전부터.includes(x)), 흔들림, 전부터 };
}

const 일회용인가 = () => process.env.GITHUB_ACTIONS === 'true' && process.env.RUNNER_ENVIRONMENT !== 'self-hosted';
/** GitHub 러너에는 커밋할 이름이 없다 */
const 문지기이름 = () => ({ ...process.env, ...Object.fromEntries(['AUTHOR', 'COMMITTER'].flatMap((x) => [[`GIT_${x}_NAME`, 'synk-gate'], [`GIT_${x}_EMAIL`, 'synk-gate@users.noreply.github.com']])) });
/** 작업본을 그 커밋으로 옮긴다. GitHub의 일회용 사본에서만 쓴다. */
const 옮기기 = (root, 커밋) => git(root, ['checkout', '-q', '--force', '--detach', 커밋]);

/** 확인하는 사이 master가 앞으로 갔으면 둘을 합친 판을 짓는다 → { 커밋, 새바탕, 사이: [경로] }, 볼 것이 없으면 null.
 *  저마다는 멀쩡해도 합치면 깨지는 변경이 있다. 한쪽이 지운 함수를 다른 쪽이 새로 부르면 git은 겹쳤다고 하지 않는다. */
function 합친판(root, 바탕, 머리) {
  const 새바탕 = 받기(root), 사이 = 바뀐파일(root, 바탕, 새바탕).map((x) => x.경로);
  if (!사이.length) return null;
  const { 커밋 } = 후보짓기(root, 새바탕, 머리, '확인하는 사이 들어온 변경과 함께 보기', 문지기이름());
  return 커밋 ? { 커밋, 새바탕, 사이 } : null; // 겹치거나 이미 들어간 것은 「master에 합치기」가 알린다
}

/** 내 변경과 바로 이어져 있으면서, 그사이 들어온 변경과도 이어진 시험. 합친 판이 펼쳐진 자리에서 부른다. */
function 함께볼시험(root, 내것, 사이, 고르기 = require('./관련시험.js').고르기) {
  const 내 = 고르기({ root, 바뀐: 내것 }), 남 = 고르기({ root, 바뀐: 사이 });
  if ([내, 남].some((x) => x.code === 'PARSE_ERROR')) throw new 멈춤('합친 판에서 이어진 시험을 고르지 못했다. 최신을 받아 다시 보낸다');
  const 간접 = new Set(내.간접 || []), 남것 = new Set([...남.시험, ...아틀라스시험(root, 사이)]);
  return [...내.시험.filter((t) => !간접.has(t)), ...아틀라스시험(root, 내것)].filter((t) => 남것.has(t));
}

/** 시험을 돌리고, 깨진 것은 다시 돌린 뒤 바탕과 견줘 이번 변경이 깨뜨린 것만 막음에 남긴다 → 시험돌리기의 결과 + { 막음, 흔들림, 전부터 } */
function 시험가리기({ root, 바탕, 머리, 시험, 남은초, 환경바뀜 }) {
  const 처음 = 시험돌리기(root, 시험, { 한도초: 남은초() });
  if (!처음.실패.length || !일회용인가()) return { ...처음, 막음: 처음.실패, 흔들림: [], 전부터: [] };
  // 꾸러미나 받을 파일의 목록을 바꾼 변경이면 바탕에서 돌려도 바뀐 자리에서 돈다. 전부터 깨져 있었는지 가를 수 없어 봐주지 않는다
  const 있나 = (p) => !환경바뀜 && 돌리기('git', ['cat-file', '-e', `${바탕}:${p}`], { cwd: root, 허용: null }).status === 0;
  return { ...처음, ...새실패가리기(처음, (파일들, 어느) => {
    if (어느 === '머리') return 시험돌리기(root, 파일들, { 한도초: 남은초() });
    옮기기(root, 바탕);
    try { return 시험돌리기(root, 파일들, { 한도초: 남은초() }); } finally { 옮기기(root, 머리); }
  }, 있나, (x) => 옛줄(root, 바탕, 머리, x.파일, x.줄)) };
}

async function 코드검사({ root, 바탕, 머리, 바뀐, 계획 = null }) {
  const 몫 = 계획?.몫 || 혼자, 첫대 = 몫.차례 === 1; // 여러 대가 나눠 돌 때도 문법과 짝은 첫 대만 본다
  const 문 = 첫대 ? 문법검사({ root, 머리, 바뀐 }) : { 막음: [], 알림: [] };
  const 막음 = [...문.막음], 알림 = [...문.알림], 줄 = 첫대 ? [`문법: 파일 ${문.본}개`] : [];
  const 나옴 = { 막음, 알림, 줄 };
  if (첫대 && 바뀐.some((x) => ['Code.js', '엔진_synkbrief.js', 'appsscript.json'].includes(x.경로))) {
    막음.push(...require('./deploy-security-check.js').checkCode(root).map((x) => `Apps Script 배포 표면: ${x}`));
    줄.push('Apps Script 배포 표면');
  }
  const 판 = 계획 || 시험계획({ root, 머리, 바뀐 });
  if (판.짝.length) {
    const r = await require('./짝검사.js').돌리기({ root, 고름: 판.짝, 올린: 바뀐.map((x) => x.경로), 더러운: [] });
    줄.push(`원천과 생성물의 짝: ${r.결과.length}개, ${r.초}초`);
    for (const x of r.결과) if (x.막음) 막음.push(`원천과 생성물이 다르다: ${x.이름} — 고침: ${x.고침}`); else if (x.주의) 알림.push(`짝 검사 ${x.이름}: ${x.주의}`);
  }
  if (판.못고름) { 막음.push(`이어진 시험을 고르지 못했다: ${판.못고름}`); return 나옴; }

  const 끝시각 = Date.now() + 시험한도초 * 1000;
  const 남은초 = () => Math.max(60, Math.round((끝시각 - Date.now()) / 1000));
  const 환경바뀜 = 바뀐.some((x) => /(?:^|\/)package(?:-lock)?\.json$|^\.github\/workflows\/(?:syntax-check|wide-tests)\.yml$/.test(x.경로));
  const 넣기 = (r, 말) => {
    if (r.시간넘김) 막음.push(`이어진 시험이 ${시험한도초 / 60}분 안에 끝나지 않았다. 여기서 멈춰 있었다: ${r.멈춘.join(', ')}. 이 시험이 혼자 돌 때도 끝나지 않는지 먼저 본다. 급하면 PC에서 node tools/바로올리기.js로 올린다`);
    if (r.못끝냄) 막음.push(r.못끝냄);
    for (const x of r.막음) 막음.push(`${말}: ${x.파일 || ''} › ${x.이름}${x.글 ? ` — ${x.글}` : ''}`);
    if (r.흔들림.length) 알림.push(`한 번 깨졌다가 다시 돌리니 통과한 시험 ${r.흔들림.length}건: ${r.흔들림.slice(0, 3).map((x) => x.이름).join(', ')}`);
    if (r.전부터.length) 알림.push(`여기서는 master에서도 깨져 있어 이번 변경 탓인지 가르지 못한 시험 ${r.전부터.length}건(합친 뒤 전체 시험이 본다): ${r.전부터.slice(0, 8).map((x) => `${x.파일} › ${x.이름}${x.글 ? ` — ${x.글.slice(0, 120)}` : ''}`).join(' / ')}`);
  };
  if (!판.시험.length) 줄.push(판.기록전용 ? '기록만 바뀌어 돌릴 시험 없음' : 몫.수 > 1 ? `${몫.수}대 가운데 ${몫.차례}번째의 몫으로 돌 시험 없음` : '이어진 시험 없음');
  else {
    const r = 시험가리기({ root, 바탕, 머리, 시험: 판.시험, 남은초, 환경바뀜 });
    줄.push(`이어진 시험${몫.수 > 1 ? `(${몫.수}대 가운데 ${몫.차례}번째)` : ''}: 파일 ${판.시험.length}개, ${r.시간넘김 ? '끝까지 못 감' : `${r.셈.시험}건 가운데 ${r.셈.통과}건 통과`}, ${r.초}초${첫대 && 판.간접.length ? `(몇 다리 건너 이어진 ${판.간접.length}개는 합친 뒤 전체 시험이 본다)` : ''}`);
    넣기(r, '시험이 깨졌다');
  }

  const 합 = !막음.length && 일회용인가() ? 합친판(root, 바탕, 머리) : null;
  if (!합) return 나옴;
  // 양쪽이 한 파일의 다른 자리를 고치면 git은 겹쳤다고 하지 않지만, 같은 이름을 둘 다 선언했으면 합친 파일은 읽히지 않는다
  const 함께고친 = 바뀐파일(root, 합.새바탕, 합.커밋).filter((x) => 합.사이.includes(x.경로));
  막음.push(...문법검사({ root, 머리: 합.커밋, 바뀐: 함께고친 }).막음.map((x) => `확인하는 사이 master에 들어온 변경과 합치면 ${x}`));
  if (막음.length || 판.기록전용) return 나옴;
  옮기기(root, 합.커밋);
  try {
    // 여기서는 나누지 않는다. 먼저 끝난 대는 그 뒤에 들어온 변경을 못 본다. 뒤에 끝나는 대가 모두 다시 봐야 빠지는 시험이 없다
    const 볼 = 함께볼시험(root, 바뀐.map((x) => x.경로), 합.사이);
    if (볼.length) 넣기(시험가리기({ root, 바탕: 합.새바탕, 머리: 합.커밋, 시험: 볼, 남은초, 환경바뀜 }), '확인하는 사이 master에 들어온 변경과 합치면 시험이 깨진다');
    줄.push(`확인하는 사이 master에 파일 ${합.사이.length}개가 더 들어와, 함께 고친 파일 ${함께고친.length}개의 문법과 양쪽에 다 이어진 시험 ${볼.length}개를 합친 판에서 다시 봤다`);
  } finally { 옮기기(root, 머리); }
  return 나옴;
}

// ── 화면 ────────────────────────────────────────────────────────────────────

/** 이 변경이 핵심 화면에 닿나 — 화면 폴더나 그 화면이 읽는 자료가 바뀔 때만 연다. 파일이 빠져도(지움) 화면이 깨지니 상태는 가리지 않는다. */
const 화면에닿나 = (경로들) => 경로들.some((p) => !/\.md$/i.test(p) && 화면들.some((x) => p.startsWith(`${x.폴더}/`) || x.준비?.읽는것.includes(p)));

/** 지운 파일들 → 이 화면이 그것을 부를 수 있는 주소들. 제 폴더의 파일은 상대 주소로도, 다른 화면의 파일은 synk.im 주소로 부른다. */
const 지운주소 = (x, 지운) => [...new Set(지운.flatMap((p) => 화면들.filter((s) => p.startsWith(`${s.폴더}/`)).flatMap((s) => {
  const 뒤 = p.slice(s.폴더.length + 1);
  return [`${s.곳}${뒤}`, ...(s.폴더 === x.폴더 ? [`/${뒤}`] : [])];
})))];

/** 화면 하나를 연다 → { …x, 통과, 결함: [열쇠], 글 }. 브라우저가 안 뜨거나 시간을 넘겨 끝까지 못 잰 판은 결함이 null이다.
 *  지운은 이번에 지운 파일들이다. 폴더에 없는 파일은 공개된 synk.im에서 읽어 오므로, 지운 것까지 거기서 채워 주면 빠진 파일을 못 본다. */
function 화면하나(root, x, 지운) {
  if (x.준비) {
    const r = 돌리기(process.execPath, [path.join(root, x.폴더, x.준비.대본)], { cwd: root, 허용: null, timeout: 60000 });
    if (r.status !== 0) return { ...x, 통과: false, 결함: [`준비 · ${x.준비.대본}`], 글: `화면이 읽을 자료를 준비하지 못했다(${x.준비.대본}): ${String(r.stderr).trim().split('\n').slice(-2).join(' / ').slice(0, 400)}` };
  }
  const 지운것 = 지운주소(x, 지운);
  const 목록 = 지운것.length ? path.join(os.tmpdir(), `synk-gate-gone-${crypto.randomUUID()}.json`) : null;
  if (목록) fs.writeFileSync(목록, JSON.stringify(지운것));
  const 인자 = [path.join(__dirname, '체험스모크.mjs'), ...(x.대상 ? ['--대상', x.대상] : []), '--로컬', path.join(root, x.폴더), '--빈자리', 'https://synk.im', ...(목록 ? ['--지운것', 목록] : []), '--시간', '120', '--json'];
  return new Promise((끝) => {
    const ch = spawn(process.execPath, 인자, { cwd: root, windowsHide: true });
    let out = '', err = '';
    ch.stdout.on('data', (b) => { out += b; }); ch.stderr.on('data', (b) => { err += b; });
    ch.on('error', (e) => 끝({ ...x, 통과: false, 결함: null, 글: e.message }));
    ch.on('close', (code) => {
      if (목록) fs.rmSync(목록, { force: true });
      let v = null;
      try { v = JSON.parse(out); } catch { /* 끝까지 못 잰 판이다 */ }
      const 글 = v ? v.요약.줄.filter((l) => l.startsWith('✗')).join(' / ') : `끝까지 못 열었다(종료 ${code}): ${`${out}\n${err}`.trim().split('\n').slice(-4).join(' / ')}`;
      끝({ ...x, 통과: code === 0, 결함: v && 결함열쇠(v), 글: 글.slice(0, 700) });
    });
  });
}
/** 화면 확인 결과(체험스모크의 json)에서 결함마다 견줄 이름을 짓는다. 돌 때마다 다른 포트 번호만 지운다. 숫자를 다 지우면 vendor1.js와 vendor2.js가 같은 것이 된다. */
const 결함열쇠 = (v) => v.결과들.flatMap((r) => (r.결함 || []).map((d) => [r.뷰포트, d.종류, d.단계 || '', String(d.글).replace(/(?<=\/\/127\.0\.0\.1):\d+/g, '')].join(' · ')));

async function 화면들열기(root, 목록, 지운, 함께 = 3) {
  const 결과 = [], 남은 = [...목록];
  await Promise.all(Array.from({ length: Math.min(함께, 남은.length) }, async () => { while (남은.length) 결과.push(await 화면하나(root, 남은.shift(), 지운)); }));
  return 결과;
}

/** 안 열린 화면을 바탕 판과 견준다. 결함이 모두 바탕에도 있던 화면만 봐준다. 화면 이름만 견주면 새 결함이 옛 결함 뒤에 숨는다. */
function 화면견주기(남음, 바탕판) {
  const 옛 = new Map(바탕판.map((x) => [x.이름, x.결함 || []]));
  const 전부터 = 남음.filter((x) => { const 있던 = 짝짓기(옛.get(x.이름) || []); return Boolean(x.결함?.length) && x.결함.every((k) => 있던(k)); });
  return { 막음: 남음.filter((x) => !전부터.includes(x)), 전부터 };
}

/** 핵심 화면을 열고, 안 되는 것은 한 번 더, 그래도 안 되면 바탕에서 열어 이번 변경이 깨뜨린 것만 막음에 남긴다. */
async function 화면가리기({ root, 바탕, 머리, 지운, 바탕지운 = [] }) {
  let 남음 = (await 화면들열기(root, 화면들, 지운)).filter((x) => !x.통과);
  if (남음.length) 남음 = (await 화면들열기(root, 남음, 지운)).filter((x) => !x.통과);
  const 잰것 = 남음.filter((x) => x.결함);
  if (!잰것.length || !일회용인가()) return { 막음: 남음, 전부터: [] };
  옮기기(root, 바탕);
  try { return 화면견주기(남음, await 화면들열기(root, 잰것.filter((x) => fs.existsSync(path.join(root, x.폴더))), 바탕지운)); } finally { 옮기기(root, 머리); }
}

async function 화면검사({ root, 바탕, 머리, 바뀐 }) {
  const 막음 = [], 알림 = [], 줄 = [];
  if (!화면에닿나(바뀐.map((x) => x.경로))) return { 막음, 알림, 줄: ['핵심 화면에 닿는 변경이 없어 열지 않았다'] };
  const 지운것 = (목록) => 목록.filter((x) => x.상태 === 'D').map((x) => x.경로);
  const 넣기 = (r, 말) => {
    for (const x of r.막음) 막음.push(`${말}: ${x.이름}(${x.폴더}) — ${x.글}`);
    for (const x of r.전부터) 알림.push(`master에서도 똑같이 걸려 막지 않은 화면: ${x.이름} — ${x.글}`);
  };
  넣기(await 화면가리기({ root, 바탕, 머리, 지운: 지운것(바뀐) }), '화면이 제대로 안 열린다');
  줄.push(`핵심 화면 ${화면들.length}개를 390px와 1440px로 열어 눌러 봤다`);
  const 합 = !막음.length && 일회용인가() ? 합친판(root, 바탕, 머리) : null;
  if (합 && 화면에닿나(합.사이)) {
    옮기기(root, 합.커밋);
    try {
      넣기(await 화면가리기({ root, 바탕: 합.새바탕, 머리: 합.커밋, 지운: 지운것(바뀐파일(root, 바탕, 합.커밋)), 바탕지운: 지운것(바뀐파일(root, 바탕, 합.새바탕)) }), '확인하는 사이 master에 들어온 변경과 합치면 화면이 제대로 안 열린다');
      줄.push('확인하는 사이 master에 화면 변경이 더 들어와, 합친 판에서 다시 열어 봤다');
    } finally { 옮기기(root, 머리); }
  }
  return { 막음, 알림, 줄 };
}

// ── 올리기 ──────────────────────────────────────────────────────────────────

/** 가지나 폴더 이름 → GitHub 자리와 줄 이름에 쓰는 이름. 가지 이름은 통째로 쓴다. 마지막 칸만 쓰면 feature/home과 fix/home이 서로의 확인을 멈춘다.
 *  쓸 수 없는 글자를 바꿨거나 길어서 자른 이름은 해시를 붙여 가른다. 다듬은 이름을 다시 다듬어도 그대로다. */
function 이름다듬기(글) {
  const 온 = String(글 || 'work');
  const 말끔 = 온.replace(/[^0-9A-Za-z_/-]+/g, '-').replace(/\/{2,}/g, '/').replace(/^[-/]+|[-/]+$/g, '');
  return 말끔 === 온 && 온.length <= 80 ? 온 : `${말끔.slice(0, 60) || 'work'}-${crypto.createHash('sha256').update(온).digest('hex').slice(0, 6)}`;
}

/** 내 커밋을 바탕(최신 master) 위에 얹는다 → { 커밋 } | { 없음: true } | { 충돌: [파일] }. 작업본과 가지는 건드리지 않는다. */
function 후보짓기(root, 바탕, 내, 제목, env = process.env) {
  if (조상인가(root, 내, 바탕)) return { 없음: true };
  // 최신 master 바로 위의 커밋 하나면 그대로 쓴다. 커밋이 여럿이거나 스스로 합친 커밋이면 master를 첫 부모로 다시 묶는다. 그래야 나중에 그 커밋 하나로 이번 변경만 되돌아간다
  if (git(root, ['log', '-1', '--format=%P', 내]) === 바탕) return { 커밋: 내 };
  const r = 돌리기('git', ['merge-tree', '--write-tree', '--name-only', '--no-messages', '-z', 바탕, 내], { cwd: root, 허용: [0, 1] });
  const 칸 = r.stdout.split('\0').filter(Boolean);
  if (r.status === 1) return { 충돌: [...new Set(칸.slice(1))] };
  return { 커밋: git(root, ['commit-tree', 칸[0], '-p', 바탕, '-p', 내, '-m', `합침: ${제목}`], { env }) };
}

function 받기(root) {
  for (let i = 0; ; i++) {
    const r = 돌리기('git', ['fetch', '-q', '--no-tags', 'origin', `+refs/heads/${본가지}:refs/remotes/origin/${본가지}`], { cwd: root, 허용: null, timeout: 600000 });
    if (r.status === 0) return git(root, ['rev-parse', `refs/remotes/origin/${본가지}`]);
    if (i >= 3) throw new 멈춤(`master를 못 받았다: ${String(r.stderr).trim().split('\n').at(-1)}`);
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 2000); // 다른 세션이 같은 자리를 받는 중이면 잠깐 뒤에 된다
  }
}
const 가지이름 = (root) => 돌리기('git', ['symbolic-ref', '-q', '--short', 'HEAD'], { cwd: root, 허용: null }).stdout.trim();

/** 문지기는 GitHub 로그인(gh)으로 부른다. 못 부를 자리면 커밋을 올리기 전에 알려 준다. */
function 부를수있나(저장소, 부르기) {
  let r;
  try { r = 답까지(부르기, ['api', `repos/${저장소}`, '--jq', '.permissions.push']); } catch (e) { r = { ok: false, 오류: e.message }; }
  if (!r.ok || r.out.trim() !== 'true') throw new 멈춤(`이 자리에서는 문지기를 부를 수 없다(GitHub 로그인 gh: ${r.오류 || '쓰기 권한 없음'}). 서버 세션처럼 git만 되는 곳에서는 node tools/바로올리기.js <경로…> -m "…" --실행으로 올린다`, 2);
}

/** 커밋 하나를 문지기로 보낸다. 올리기와 되돌리기(tools/되돌리기.js)가 함께 쓴다 → 끝 코드. 부르기는 시험에서만 바꿔 끼운다. */
async function 보내기({ root, 내, 이름, 제목, 기다림 = false, 합치지않음 = false, 부르기 = gh, 쉼ms = 2500 }) {
  const 저장소 = 저장소이름(root);
  부를수있나(저장소, 부르기);
  const 바탕 = 받기(root);
  const 후보 = 후보짓기(root, 바탕, 내, 제목);
  if (후보.없음) { console.log('올릴 것이 없다. 이 커밋은 이미 master에 있다'); return 0; }
  if (후보.충돌) {
    console.log(`master와 겹친 곳이 있어 보내지 않았다: ${후보.충돌.join(', ')}`);
    console.log('  → 이 가지에서 git merge origin/master로 받아, 겹친 곳마다 양쪽의 좋은 조각만 남기고 커밋한 뒤 다시 보낸다. 두 설계가 정반대라 못 고르면 유호님께 두 줄로 여쭌다');
    return 3;
  }
  const 바뀐 = 바뀐파일(root, 바탕, 후보.커밋);
  if (!바뀐.length) { console.log('master와 내용이 같다. 올릴 것이 없다'); return 0; }
  // 이 저장소는 공개라 올리는 순간 누구나 본다 — 비밀키와 개인정보는 보내기 전에 여기서 막는다
  const 안전 = await 안전검사({ root, 바탕, 머리: 후보.커밋 });
  for (const x of [...안전.알림, ...require('./작업표.js').알림(root, 바뀐.map((y) => y.경로))]) console.log(`  알림: ${x}`);
  if (안전.막음.length) { console.log(`보내지 않았다. 먼저 고칠 것 ${안전.막음.length}개`); for (const x of 안전.막음) console.log(`  ✗ ${x}`); return 1; }
  const 자리 = `${자리앞}${이름}-${짧게(후보.커밋)}`;
  돌리기('git', ['push', '-q', 'origin', `${후보.커밋}:${자리}`], { cwd: root, timeout: 300000 });
  const 표 = `${짧게(후보.커밋)}-${crypto.randomBytes(2).toString('hex')}`; // 같은 이름으로 같은 커밋을 또 보내도 제 실행을 가려낸다
  const 부를말 = ['api', '-X', 'POST', `repos/${저장소}/actions/workflows/${워크플로}/dispatches`, '-f', `ref=${본가지}`, '-f', `inputs[name]=${이름}`,
    '-f', `inputs[title]=${표} ${제목.slice(0, 80)}`, '-f', `inputs[head]=${후보.커밋}`, '-f', `inputs[base]=${바탕}`, '-f', `inputs[merge]=${합치지않음 ? 'false' : 'true'}`];
  const 찾기 = () => 실행찾기(저장소, `문지기 · ${이름} · ${표} `, 부르기, 쉼ms);
  let 부름, 실행 = null;
  // 답만 늦고 확인은 떠 있을 수 있다. 찾아보고 없을 때만 다시 부른다 — 그냥 다시 부르면 먼저 뜬 확인이 취소되고, 떠 있는데 못 불렀다고 알리게 된다
  for (let i = 0; i < 3 && !실행; i++) { 부름 = 부르기(부를말); if (!부름.늦음) break; 실행 = await 찾기(); }
  if (!부름.ok && !실행) throw new 멈춤(`커밋은 올렸지만 문지기를 못 불렀다: ${부름.오류}. 급하면 node tools/바로올리기.js로 올린다`);
  console.log(`보냈다: ${제목} · 파일 ${바뀐.length}개 · ${짧게(후보.커밋)} · ${합치지않음 ? '확인만 한다' : '통과하면 저절로 합쳐진다'}`);
  실행 ??= await 찾기();
  console.log(`  보기: ${실행 ? 실행.html_url : `https://github.com/${저장소}/actions/workflows/${워크플로}`}`);
  const 흐름파일 = !합치지않음 && 바뀐.some((x) => x.경로.startsWith('.github/workflows/'));
  if (흐름파일 && !기다림) console.log('  워크플로 파일이 들어 있어 GitHub가 스스로 못 합친다. 통과할 때까지 기다렸다가 여기서 마저 합친다');
  if (!기다림 && !흐름파일) return 0;
  if (!실행) { console.log('  실행을 못 찾아 기다리지 못했다. node tools/문지기.js 결과로 확인한다'); return 1; }
  const 결 = await 결과까지(저장소, 실행.id);
  if (결 !== 'success') return 1;
  if (합치지않음) { console.log('통과했다(합치지 않음)'); return 0; }
  const 끝 = 마저합치기(root, 후보.커밋, 제목);
  if (끝 === 0) 돌리기('git', ['push', '-q', 'origin', `:${자리}`], { cwd: root, 허용: null, timeout: 60000 }); // 합쳐진 확인 자리는 치운다. GitHub가 이미 치웠으면 그대로 지나간다
  return 끝;
}

/** 확인을 통과한 커밋을 git으로 master에 얹는다. 강제로 밀지 않는다 → { 합침 } · { 충돌 } · { 까닭 }(네 번 안에 못 올림) */
function 깃으로합치기(root, 커밋, 제목, env) {
  let 까닭 = '';
  for (let i = 0; i < 4; i++) {
    const 바탕 = 받기(root);
    const r = 후보짓기(root, 바탕, 커밋, 제목, env);
    if (r.없음) return { 합침: 바탕 };
    if (r.충돌) return { 충돌: r.충돌 };
    const p = 돌리기('git', ['push', '-q', 'origin', `${r.커밋}:refs/heads/${본가지}`], { cwd: root, 허용: null, timeout: 300000 });
    if (p.status === 0) return { 합침: r.커밋 };
    const 줄들 = String(p.stderr).split('\n').map((l) => l.trim()).filter(Boolean);
    까닭 = (줄들.find((l) => l.startsWith('!')) || 줄들[0] || '').slice(0, 240); // 첫 줄은 「To 주소」라 까닭이 아니다
    console.log(`  master가 그사이 움직여 다시 얹는다(${까닭})`);
  }
  return { 까닭 };
}

/** 확인을 통과한 커밋이 아직 master에 없으면(워크플로 파일) 이 PC가 합친다. */
function 마저합치기(root, 커밋, 제목) {
  const r = 깃으로합치기(root, 커밋, 제목);
  if (r.합침) { console.log(`합쳐졌다: master ${짧게(r.합침)}`); return 0; }
  if (r.충돌) { console.log(`통과했지만 그사이 master가 같은 곳을 고쳤다: ${r.충돌.join(', ')}. 최신을 받아 겹친 곳을 고치고 다시 보낸다`); return 3; }
  console.log('master가 계속 움직여 네 번 안에 못 합쳤다. 같은 명령을 다시 한다');
  return 1;
}

async function 올리기(o) {
  const root = git(process.cwd(), ['rev-parse', '--show-toplevel']);
  const 가지 = 가지이름(root);
  if (가지 === 본가지) throw new 멈춤('여기는 master다. 고칠 때는 자기 가지의 워크트리에서 커밋해 보내고, 공용 작업본에서는 node tools/바로올리기.js <경로…>를 쓴다', 2);
  const 더러움 = git(root, ['--no-optional-locks', 'status', '--porcelain=v1', '--untracked-files=no']).split('\n').filter(Boolean);
  if (더러움.length && !o.남기고) throw new 멈춤(`커밋하지 않은 고침이 ${더러움.length}개 있다(${더러움.slice(0, 5).map((x) => x.slice(3)).join(', ')}). 같이 보낼 것이면 커밋하고, 뺄 것이면 --남기고를 붙인다`, 2);
  const 내 = git(root, ['rev-parse', 'HEAD']);
  return 보내기({ root, 내, 이름: 이름다듬기(o.이름 || 가지 || path.basename(root)), 제목: git(root, ['log', '-1', '--format=%s', 내]), 기다림: o.기다림, 합치지않음: o.합치지않음 });
}

// ── 결과 보기 ───────────────────────────────────────────────────────────────

const 실행들 = (저장소, 수 = 30, 부르기 = (인자) => 답까지(gh, 인자)) => { const r = 부르기(['api', `repos/${저장소}/actions/workflows/${워크플로}/runs?per_page=${수}`]); if (!r.ok) throw new 멈춤(r.상태 === 404 ? 'GitHub에서 문지기를 못 찾았다. 로그인(gh auth status)을 본다' : `문지기 실행을 못 읽었다: ${r.오류}`); return JSON.parse(r.out).workflow_runs; };
async function 실행찾기(저장소, 앞글, 부르기 = gh, 쉼ms = 2500) {
  for (let i = 0, 끝 = Date.now() + 60e3; i < 10 && Date.now() < 끝; i++) { // 답이 늦는 PC에서 한 번에 2분씩 열 번을 기다리지 않게 시간도 잰다
    try { const 맞는 = 실행들(저장소, 30, 부르기).find((x) => x.display_title.startsWith(앞글)); if (맞는) return 맞는; } catch { /* 다시 본다 */ }
    await 쉬기(쉼ms);
  }
  return null;
}

/** 작업 하나의 기록 → 글. 새 gh는 색 글자가 든 답을 이 깃발 없이는 내주지 않고(2.103.3에서 겪음), 옛 gh는 그 깃발을 모른다. */
function 작업기록(저장소, id, 부르기 = gh) {
  const 길 = `repos/${저장소}/actions/jobs/${id}/logs`;
  const r = 부르기(['api', '--allow-escape-sequences', 길], { timeout: 120000 });
  return (r.ok ? r : 부르기(['api', 길], { timeout: 120000 })).out.replace(/\x1b\[[0-9;]*m/g, '');
}

/** 실행이 끝날 때까지 기다려 작업마다 한 줄, 걸린 작업은 까닭까지 찍는다 → 결론 */
async function 결과까지(저장소, id, { 기다림 = true, 부르기 = gh, 쉼ms = 12000 } = {}) {
  const 읽기 = () => { const r = 답까지(부르기, ['api', `repos/${저장소}/actions/runs/${id}`]); return r.ok ? JSON.parse(r.out) : null; };
  let v = 읽기();
  const 끝 = Date.now() + 70 * 60e3;
  while (기다림 && v?.status !== 'completed' && Date.now() < 끝) { await 쉬기(쉼ms); v = 읽기() || v; }
  const j = 답까지(부르기, ['api', `repos/${저장소}/actions/runs/${id}/jobs`]);
  const 작업들 = j.ok ? JSON.parse(j.out).jobs : [];
  for (const x of 작업들) {
    const 표 = { success: '✓', skipped: '–' }[x.conclusion] || (x.status === 'completed' ? '✗' : '…');
    console.log(`  ${표} ${x.name}${x.completed_at && x.started_at && x.conclusion !== 'skipped' ? ` ${Math.round((new Date(x.completed_at) - new Date(x.started_at)) / 1000)}초` : ''}`);
    if (표 !== '✗') continue;
    const 줄들 = 작업기록(저장소, x.id, 부르기).split('\n').map((l) => l.replace(/^\S+Z /, '').trimEnd());
    const 까닭 = 줄들.filter((l) => /^ {2}(?:✗|알림:) /.test(l));
    for (const l of (까닭.length ? 까닭 : 줄들.filter((l) => /##\[error\]|Error:/.test(l)).slice(-5)).slice(0, 40)) console.log(`    ${l.trim().slice(0, 700)}`);
  }
  if (v?.status !== 'completed') { console.log(기다림 ? '70분 동안 끝나지 않아 기다리기를 멈췄다' : `아직 확인 중이다: ${v?.html_url || ''}`); return null; }
  if (v.conclusion === 'cancelled') console.log('같은 이름으로 더 새 것을 보내 이 확인은 멈췄다');
  else if (v.conclusion !== 'success') console.log(`${작업들.some((x) => x.name === 'master에 합치기' && x.conclusion === 'failure') ? '확인은 모두 통과했고 합치기에서 걸렸다. 위의 까닭을 본다' : '통과하지 못해 합치지 않았다'}: ${v.html_url}`);
  return v.conclusion;
}

/** 커밋이 master(바탕)에 들었나. master에 든 커밋은 master를 받으면 여기에도 있다. 여기에 없는 커밋은 아직 안 합쳐진 것이다. */
const 합쳐졌나 = (root, 바탕, 커밋) => 돌리기('git', ['merge-base', '--is-ancestor', 커밋, 바탕], { cwd: root, 허용: null }).status === 0;

async function 결과(o) {
  const root = git(process.cwd(), ['rev-parse', '--show-toplevel']), 저장소 = 저장소이름(root);
  const 이름 = 이름다듬기(o.이름 || 가지이름(root) || path.basename(root));
  const 실행 = 실행들(저장소, 100).find((x) => x.display_title.startsWith(`문지기 · ${이름} · `));
  if (!실행) { console.log(`${이름}으로 보낸 것이 없다`); return 1; }
  console.log(실행.display_title);
  const 결 = await 결과까지(저장소, 실행.id, { 기다림: Boolean(o.기다림) });
  if (결 !== 'success') return 1;
  // 합쳐진 것은 확인 자리가 치워진다. 자리가 남아 있으면 합치지 않고 확인만 했거나, 워크플로 파일이라 보낸 PC가 마저 합쳐야 하는 것이다
  const 커밋 = 실행.display_title.split(' · ')[2]?.slice(0, 10), 남은 = git(root, ['ls-remote', 'origin', `${자리앞}${이름}-${커밋}`]).split('\t')[0];
  console.log(남은 && !합쳐졌나(root, 받기(root), 남은) ? '통과했지만 아직 master에 없다. 합치려면 node tools/문지기.js 올리기 --기다림을 다시 한다' : '통과했고 master에 있다');
  return 0;
}

function 보기() {
  const root = git(process.cwd(), ['rev-parse', '--show-toplevel']), 저장소 = 저장소이름(root);
  const 말 = { success: '통과', failure: '걸림', cancelled: '새것으로 바뀜', timed_out: '시간 넘김' };
  for (const x of 실행들(저장소, 12)) {
    const 때 = new Date(x.created_at).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });
    console.log(`${x.status === 'completed' ? 말[x.conclusion] || x.conclusion : '확인 중'} · ${때} · ${x.display_title.replace(/^문지기 · /, '')} · ${x.html_url}`);
  }
  const 바탕 = 받기(root);
  const 남은 = git(root, ['ls-remote', 'origin', `${자리앞}*`]).split('\n').filter((l) => l && !합쳐졌나(root, 바탕, l.split('\t')[0]));
  console.log(남은.length ? `아직 안 합쳐진 것 ${남은.length}개: ${남은.slice(0, 20).map((l) => l.split('\t')[1].slice(자리앞.length)).join(', ')}` : '안 합쳐지고 남은 것 없음');
  return 0;
}

// ── GitHub 안에서만 ─────────────────────────────────────────────────────────

/** 확인할 커밋을 받고, 견줄 커밋이 정말 master의 것인지 본다. 가지 이름은 작업마다 다른 커밋이 될 수 있고, 바탕이 틀리면 안 본 변경이 통과한다. */
function 커밋확인(root, 바탕, 머리) {
  for (const x of [바탕, 머리]) if (!/^[0-9a-f]{40}$/.test(x || '')) throw new 멈춤(`커밋은 40자리로 준다: ${x}`, 2);
  if (돌리기('git', ['cat-file', '-e', `${머리}^{commit}`], { cwd: root, 허용: null, env: { ...process.env, GIT_NO_LAZY_FETCH: '1' } }).status !== 0) {
    돌리기('git', ['fetch', '-q', '--no-tags', '--filter=blob:none', 'origin', 머리], { cwd: root, timeout: 300000 });
  }
  if (!조상인가(root, 바탕, `refs/remotes/origin/${본가지}`)) throw new 멈춤(`견줄 커밋이 master에 없다: ${바탕}`, 2);
  if (바탕 === 머리 || !조상인가(root, 바탕, 머리)) throw new 멈춤(`확인할 커밋이 견줄 커밋 위에 얹혀 있지 않다: ${머리}`, 2);
}

/** 합친 뒤 불러야 할 검사 — 그 변경을 손으로 push했다면 떴을 워크플로. 경로 규칙을 모르면 부른다. 판을 주면 그 커밋의 워크플로를 읽는다. */
function 부를검사(root, 경로들, 판 = null) {
  const { 푸시필터, 걸리나 } = require('./원격ci.js');
  const 폴더 = '.github/workflows/';
  const 이름들 = 판 ? git(root, ['ls-tree', '-z', '--name-only', 판, 폴더]).split('\0').map((p) => p.slice(폴더.length)) : fs.readdirSync(path.join(root, 폴더));
  return 이름들.filter((f) => /\.ya?ml$/.test(f)).filter((f) => {
    const 글 = 판 ? git(root, ['show', `${판}:${폴더}${f}`]) : fs.readFileSync(path.join(root, 폴더, f), 'utf8'), 필터 = 푸시필터(글);
    return 필터.종류 !== '없음' && 걸리나(필터, 경로들) !== false && /^ +workflow_dispatch:/m.test(글);
  }).sort();
}

const 겹침글 = '확인하는 사이 master가 같은 곳을 고쳐 겹친다. 같은 가지에서 node tools/문지기.js 올리기를 다시 하면 최신 master 위에서 다시 본다';
/** 시험한 커밋을 master에 넣는다. api(방법, 길, 몸) → { ok, 상태, out, 오류 } */
function 합치기한번({ 저장소, 머리, 이름, api }) {
  const 바로 = api('PATCH', `repos/${저장소}/git/refs/heads/${본가지}`, { sha: 머리, force: false });
  if (바로.ok) return { 합침: 머리, 그대로: true };
  const 합 = api('POST', `repos/${저장소}/merges`, { base: 본가지, head: 머리, commit_message: `합침: ${이름}` });
  // 204는 본문이 없다(이미 들어 있다)
  if (합.ok) { let sha = 머리; try { sha = JSON.parse(합.out).sha || 머리; } catch { /* 본문 없음 */ } return { 합침: sha, 그대로: false }; }
  if (합.상태 === 409) return { 못함: 겹침글 };
  return { 못함: `합치지 못했다: ${합.오류}`, 권한: [바로.상태, 합.상태].includes(403) || /workflow/i.test(`${바로.오류} ${합.오류}`) };
}

function 합치기({ root, 바탕, 머리, 이름, 부르기 = gh, 쉼ms = 3000 }) {
  const 저장소 = 저장소이름(root);
  const api = (방법, 길, 몸) => 부르기(['api', '-X', 방법, 길, ...(몸 ? ['--input', '-'] : [])], { input: 몸 ? JSON.stringify(몸) : undefined });
  const 경로들 = 바뀐파일(root, 바탕, 머리).map((x) => x.경로);
  const 흐름파일 = 경로들.some((p) => p.startsWith('.github/workflows/'));
  let r = 합치기한번({ 저장소, 머리, 이름, api }), 판 = null;
  // 호출 한도에 걸린 403은 여기 들지 않는다. 그때 올리면 master만 바뀌고, 이어서 부를 전체 시험은 못 부른다
  if (!흐름파일 && /not accessible by integration|workflow/i.test(r.못함)) {
    let 깃;
    try { 깃 = 깃으로합치기(root, 머리, 이름, 문지기이름()); } catch (e) { 깃 = { 까닭: e.message }; }
    판 = 깃.합침; // 워크플로 파일이 바뀐 때이니 이어서 부를 검사도 합친 판의 규칙으로 고른다
    r = 판 ? { 합침: 판, 그대로: 판 === 머리 } : { 못함: 깃.충돌 ? 겹침글 : `합치지 못했다: ${깃.까닭}` };
  }
  if (r.못함) {
    if (흐름파일 && r.권한) {
      요약(['### 확인은 모두 통과했다', '', '워크플로 파일은 GitHub가 스스로 못 합쳐, 보낸 PC가 마저 합친다.']);
      console.log('확인은 모두 통과했다. 워크플로 파일이 들어 있어 보낸 PC가 마저 합친다');
      return 0;
    }
    요약(['### 합치지 못했다', '', r.못함]);
    console.log(`  ✗ ${r.못함}`);
    return 1;
  }
  const 부름 = 부를검사(root, 경로들, 판);
  let 못부름 = 부름;
  for (let i = 0; 못부름.length && i < 3; i++) {
    if (i) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 쉼ms);
    못부름 = 못부름.filter((f) => !api('POST', `repos/${저장소}/actions/workflows/${encodeURIComponent(f)}/dispatches`, { ref: 본가지 }).ok);
  }
  // 합쳐진 자리만 치운다 — 같은 이름의 옛 자리도 이번 커밋에 담겼으면 함께. 안 합쳐진 것은 남긴다.
  // 옛 자리의 커밋은 그때의 master 위에 새로 묶은 것이라 이번 커밋의 조상이 아니다. 그 안에 묶인 가지의 커밋(둘째 부모)이 담겼는지를 본다
  const 안커밋 = (sha) => { const c = api('GET', `repos/${저장소}/git/commits/${sha}`); try { return JSON.parse(c.out).parents[1]?.sha || sha; } catch { return sha; } };
  const 자리들 = api('GET', `repos/${저장소}/git/matching-refs/${자리앞.slice(5)}${이름}-`);
  for (const x of 자리들.ok ? JSON.parse(자리들.out) : []) {
    let 담김 = x.object.sha === 머리;
    if (!담김) { const c = api('GET', `repos/${저장소}/compare/${안커밋(x.object.sha)}...${머리}`); try { 담김 = c.ok && ['ahead', 'identical'].includes(JSON.parse(c.out).status); } catch { 담김 = false; } }
    if (담김) api('DELETE', `repos/${저장소}/git/${x.ref}`);
  }
  const 부른 = 부름.filter((f) => !못부름.includes(f));
  요약([`### master에 합쳤다: ${짧게(r.합침)}`, '', r.그대로 ? '확인한 커밋이 그대로 들어갔다.' : '확인하는 사이 master가 앞으로 가 있어 둘을 합쳤다. 양쪽에 다 이어진 시험과 화면은 합친 판에서 다시 봤다.', '',
    `이어서 부른 전체 시험: ${부른.join(', ') || '없음'}${못부름.length ? ` · 못 부른 것: ${못부름.join(', ')}` : ''}`]);
  console.log(`합쳤다 ${r.합침} · 부른 검사: ${부른.join(', ') || '없음'}`);
  if (!못부름.length) return 0;
  // 여기서 부르지 못하면 이 커밋의 전체 시험은 아무도 돌지 않는다. 통과로 끝내면 아무도 모르고 지나간다
  console.log(`  ✗ master에 합쳤지만 전체 시험을 못 불렀다: ${못부름.join(', ')}. 다음 master 변경이 올라가면 함께 돌고, 바로 돌리려면 ${못부름.map((f) => `gh workflow run ${f} --ref ${본가지}`).join(' / ')}`);
  return 1;
}

/** 받다 멈춘 git이 무엇을 기다리던 중인지 적고 끝낸다. 이 사본에서 도는 것만 적고 끈다. 저장소를 통째로 받는 검사 넷도 같은 글을 쓴다. */
const 멈춘git치우기 = `here=$(for p in $(pgrep -x 'git|git-remote-http'); do if [ "$(readlink "/proc/$p/cwd")" = "$PWD" ]; then echo "$p"; fi; done)
for p in $here; do ps -o pid=,etimes=,stat=,wchan:24=,args= -p "$p"; ss -tnpio | grep -A1 "pid=$p,"; done || true
for p in $here; do kill -9 "$p" || true; done
`;

/** 도구만 받은 사본에 나머지 파일을 편다. 받을 목록은 시험이 원래 도는 워크플로의 것을 쓴다 — 여기 또 적으면 두 곳이 어긋난다.
 *  「넓게」는 wide-tests.yml의 시험을 고른 때다. 그 시험은 그림과 소리도 읽어서, 없으면 깨지거나 켜 둔 시험 서버를 못 닫고 끝없이 기다린다.
 *  파일을 받던 연결이 아주 느려지거나 멈춰도 git은 스스로 놓지 않는다(12-26, 보통 1~2분인 걸음이 10분 한도까지 서 있다가 시험도 못 해 보고 두 번 깨졌다).
 *  받을 파일의 목록은 통째로 보내 3분의 1로 압축되게 하고(http.postBuffer), 그래도 5분 안에 못 받으면 그 git을 치우고 새 연결로 한 번 더 받는다. */
function 펼치기(root, 어디, { 첫한도 = 300000 } = {}) {
  const 받기 = (인자, 옵션) => {
    const env = { ...process.env, GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'http.postBuffer', GIT_CONFIG_VALUE_0: '33554432' };
    let 못받음;
    for (const timeout of [첫한도, 600000]) {
      try { 돌리기('git', ['sparse-checkout', ...인자], { cwd: root, env, timeout, ...옵션 }); return 0; } catch (e) {
        if (!/ETIMEDOUT|could not fetch \w+ from promisor remote/.test(e.message)) throw e; // 잠금처럼 받기와 상관없는 실패는 다시 하지 않는다
        const 치운것 = spawnSync('bash', ['-c', `${멈춘git치우기}rm -f .git/index.lock .git/info/sparse-checkout.lock`], { cwd: root, encoding: 'utf8', timeout: 30000, windowsHide: true });
        console.log(`  파일을 받다 끊겼다: ${e.message}\n${치운것.stdout || ''}`);
        못받음 = e;
      }
    }
    throw 못받음;
  };
  if (어디 === '화면') {
    const 폴더 = [...new Set(화면들.map((x) => x.폴더))];
    return 받기(['add', ...폴더.map((p) => `/${p}/`), ...화면들.flatMap((x) => x.준비?.읽는것 || []).map((p) => `/${p}`)]);
  }
  if (어디 && 어디 !== '넓게') throw new 멈춤(`펼칠 것은 화면이나 넓게다: ${어디}`, 2);
  const 목록 = (흐름) => {
    const 규칙 = require('./ci읽기대조.cjs').희소단계들(fs.readFileSync(path.join(root, '.github/workflows', 흐름), 'utf8'))[0]?.규칙;
    if (!규칙?.length) throw new 멈춤(`${흐름}에서 받을 파일 목록을 못 찾았다`);
    return 규칙;
  };
  const 기본 = 목록('syntax-check.yml');
  // 뒤에 적은 줄이 앞줄을 이긴다. 넓은 목록 뒤에, 구문 검사만 따로 받는 것을 더한다
  const 규칙 = 어디 === '넓게' ? [...목록('wide-tests.yml'), ...기본.filter((x) => x.startsWith('/') && x !== '/*')] : 기본;
  return 받기(['set', '--no-cone', '--stdin'], { input: `${규칙.join('\n')}\n` });
}

/** syntax-check.yml이 까는 파이썬 꾸러미 목록(판과 해시). 판을 한 곳에만 적는다. */
function 파이썬목록(글) {
  const m = /cat > "\$requirements" <<'EOF'\n([\s\S]*?)\n +EOF\n/.exec(글.replace(/\r\n/g, '\n'));
  const 줄들 = m ? m[1].split('\n').map((l) => l.trim()).filter(Boolean) : [];
  if (!줄들.length || !줄들.every((l) => /^[\w.-]+==[\w.]+ --hash=sha256:/.test(l))) throw new 멈춤('syntax-check.yml에서 파이썬 꾸러미 목록을 못 찾았다');
  return 줄들;
}

const 요약 = (줄들) => { if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${줄들.join('\n')}\n`); };
const 내보내기 = (칸) => { if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, Object.entries(칸).map(([k, v]) => `${k}=${v}\n`).join('')); };

function 알리기(이름, r) {
  for (const x of r.줄) console.log(`  ${x}`);
  for (const x of r.알림) console.log(`  알림: ${x}`);
  for (const x of r.막음) console.log(`  ✗ ${x}`);
  const 끝말 = r.막음.length ? `고칠 것 ${r.막음.length}개` : '통과';
  console.log(`${이름}: ${끝말}`);
  요약([`### ${이름}: ${끝말}`, '', ...[...r.막음.map((x) => `**막음** ${x}`), ...r.알림.map((x) => `알림: ${x}`), ...r.줄].map((x) => `- ${x}`), '']);
  return r.막음.length ? 1 : 0;
}

// ── 명령줄 ──────────────────────────────────────────────────────────────────

const 쓰는법 = '쓰는 법: node tools/문지기.js 올리기 [--이름 <이름>] [--기다림] [--합치지않음] [--남기고] | 결과 [--이름 <이름>] [--기다림] | 보기 | 검사 <안전|코드|화면|전부> [--바탕 <커밋>] [--머리 <커밋>]';

/** 명령마다 받는 것 → [이름 없이 주는 말의 최대 수, ...옵션]. 쓰지 않을 인자를 조용히 넘기면 시킨 것과 다른 일을 하고도 끝난 것처럼 보인다. */
const 명령들 = {
  올리기: [0, '이름', '기다림', '합치지않음', '남기고'], 결과: [0, '이름', '기다림'], 보기: [0], 검사: [1, '바탕', '머리'],
  펼치기: [1], 파이썬목록: [0], 계획: [0, '바탕', '머리', '몫'], 화면필요: [0, '바탕', '머리'], 합치기: [0, '이름', '바탕', '머리'],
};
const 켜는것 = new Set(['기다림', '합치지않음', '남기고', '새파일도']); // 값 없이 붙이기만 하는 옵션

/** 명령줄 읽기(되돌리기도 함께 쓴다) → { 명령, 말: [], 옵션… }. 표에 없는 명령이나 그 명령이 안 받는 인자면 끝 코드 2로 멈춘다. */
function 인자읽기(argv, 표 = 명령들, 안내 = 쓰는법) {
  const o = { 명령: argv[0], 말: [] };
  if (!Object.hasOwn(표, o.명령 ?? '')) throw new 멈춤(`${o.명령 === undefined ? '' : `모르는 명령: ${o.명령}\n`}${안내}`, 2);
  const [말수, ...받는것] = 표[o.명령];
  for (let i = 1; i < argv.length; i++) {
    const a = argv[i], 이름 = a.slice(2);
    if (!a.startsWith('-')) { if (o.말.push(a) > 말수) throw new 멈춤(`${o.명령}에 쓰지 않는 말이다: ${a}\n${안내}`, 2); continue; }
    if (!a.startsWith('--') || !받는것.includes(이름)) throw new 멈춤(`${o.명령}에 쓰지 않는 인자다: ${a}\n${안내}`, 2);
    if (켜는것.has(이름)) { o[이름] = true; continue; }
    if (!argv[i + 1] || argv[i + 1].startsWith('--')) throw new 멈춤(`${a} 뒤에 값을 준다`, 2);
    o[이름] = argv[++i];
  }
  return o;
}

async function main(argv = process.argv.slice(2)) {
  const o = 인자읽기(argv);
  if (o.명령 === '올리기') return 올리기(o);
  if (o.명령 === '결과') return 결과(o);
  if (o.명령 === '보기') return 보기();
  // 확인을 거치지 않은 커밋을 손으로 합치거나, 작업본에서 받는 파일 목록을 바꾸는 일이 없게 한다
  if (['합치기', '펼치기'].includes(o.명령) && process.env.GITHUB_ACTIONS !== 'true') throw new 멈춤(`${o.명령}는 GitHub의 문지기만 부른다. 보낼 때는 node tools/문지기.js 올리기를 쓴다`, 2);
  const root = git(process.cwd(), ['rev-parse', '--show-toplevel']);
  if (o.명령 === '펼치기') return 펼치기(root, o.말[0]);
  if (o.명령 === '파이썬목록') { console.log(파이썬목록(fs.readFileSync(path.join(root, '.github/workflows/syntax-check.yml'), 'utf8')).join('\n')); return 0; }
  const 무엇 = o.말[0] || '전부';
  if (!['안전', '코드', '화면', '전부'].includes(무엇)) throw new 멈춤(쓰는법, 2);
  if (process.env.GITHUB_ACTIONS === 'true') 커밋확인(root, o.바탕, o.머리);
  const 머리 = git(root, ['rev-parse', '--verify', `${o.머리 || 'HEAD'}^{commit}`]);
  const 바탕 = git(root, ['rev-parse', '--verify', `${o.바탕 || git(root, ['merge-base', `origin/${본가지}`, 머리])}^{commit}`]);
  if (o.명령 === '합치기') return 합치기({ root, 바탕, 머리, 이름: 이름다듬기(o.이름) });
  if (o.명령 === '검사' && 무엇 !== '안전' && process.env.GITHUB_ACTIONS !== 'true') {
    // 시험과 화면은 이 작업본의 파일로 돈다. 볼 커밋과 다르면 다른 것을 재고 통과했다고 말하게 된다
    if (머리 !== git(root, ['rev-parse', 'HEAD'])) throw new 멈춤(`시험과 화면은 지금 작업본의 파일로 돈다. ${짧게(머리)}로 옮긴 작업본에서 부르거나 --머리를 뺀다`, 2);
    if (git(root, ['--no-optional-locks', 'status', '--porcelain=v1', '--untracked-files=no'])) throw new 멈춤('커밋하지 않은 고침이 있어 커밋한 것과 다르게 잰다. 커밋한 뒤 다시 부른다', 2);
  }
  const 바뀐 = 바뀐파일(root, 바탕, 머리);
  if (o.명령 === '화면필요') { const 열까 = 화면에닿나(바뀐.map((x) => x.경로)); 내보내기({ screens: 열까 }); console.log(열까 ? '핵심 화면을 연다' : '핵심 화면에 닿는 변경이 없다'); return 0; }
  if (o.명령 === '계획') {
    const 판 = 시험계획({ root, 머리, 바뀐, 몫: 몫읽기(o.몫) });
    const 파일 = path.join(process.env.RUNNER_TEMP || os.tmpdir(), 'synk-gate-plan.json');
    fs.writeFileSync(파일, JSON.stringify({ 머리, 바탕, 몫: 판.몫, 시험: 판.시험, 간접: 판.간접, 못고름: 판.못고름 || null, 기록전용: 판.기록전용 }));
    const 덧 = 판.설치.filter((p) => p !== '.');
    내보내기({ plan: 파일, tests: 판.전체.length, install: 덧.join('|'), media: 판.전체.length > 0 && 도구쓰나(root, 판.전체), wide: 판.전체.some(넓은시험인가) });
    console.log(`이어진 시험 ${판.전체.length}개${판.몫.수 > 1 ? `(${판.몫.수}대 가운데 ${판.몫.차례}번째의 몫 ${판.시험.length}개)` : ''} · 짝 검사 ${판.짝.length}개 · 더 깔 꾸러미 ${덧.length}곳`);
    for (const t of 판.시험.slice(0, 80)) console.log(`  ${t}${판.까닭?.[t] ? ` — ${판.까닭[t]}` : ''}`);
    return 0;
  }
  let 끝 = 0;
  if (무엇 === '안전' || 무엇 === '전부') 끝 |= 알리기('비밀키와 치명 오류', await 안전검사({ root, 바탕, 머리 }));
  if (무엇 === '코드' || 무엇 === '전부') {
    let 계획 = null;
    if (process.env.SYNK_GATE_PLAN) {
      const v = JSON.parse(fs.readFileSync(process.env.SYNK_GATE_PLAN, 'utf8'));
      if (v.머리 === 머리 && v.바탕 === 바탕) 계획 = { ...v, 짝: v.몫.차례 === 1 ? require('./짝검사.js').고르기({ root, 바뀐: 바뀐.map((x) => x.경로) }) : [] };
    }
    끝 |= 알리기('코드와 이어진 시험', await 코드검사({ root, 바탕, 머리, 바뀐, 계획 }));
  }
  if (무엇 === '화면' || 무엇 === '전부') 끝 |= 알리기('핵심 화면 열기', await 화면검사({ root, 바탕, 머리, 바뀐 }));
  return 끝;
}

module.exports = { 이름다듬기, 돌리기, 멈춘git치우기, 열쇠찾기, 안전검사, 문법, html문법, 문법검사, 바뀐파일, 더한줄읽기, 내용들, 후보짓기, 보내기, 옛줄, 새실패가리기, 시험돌리기, 도구쓰나, 시험계획, 몫읽기, 내몫, 넓은시험인가, 펼치기, 시험한도초, 코드검사, 합친판, 함께볼시험, 화면에닿나, 화면들, 지운주소, 결함열쇠, 화면견주기,
  합치기한번, 합치기, 마저합치기, 실행찾기, 결과까지, 부를검사, 작업기록, 커밋확인, 파이썬목록, 인자읽기, main, 멈춤, 자리앞, 본가지, git, gh, 받기, 저장소이름, 짧게 };

if (require.main === module) main().then((c) => { process.exitCode = c; }, (e) => { console.error(e instanceof 멈춤 ? e.message : e.stack || e.message); process.exitCode = e.코드 || 1; });
