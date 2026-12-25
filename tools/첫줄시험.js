#!/usr/bin/env node
'use strict';
// 첫 줄 시험(장 docs/오리진/판/261213-MARKETING-mn-story-first-line-test.md) — LAB 몽골 이야기 편의 첫 줄을
// 가(그 자리에서 듣는 말)와 나(반응이나 장면 말)로 칸마다 나눠 내고 7일 저장률로 가린다.
// 규칙 원문은 docs/오리진/시험/첫줄_20261213/사전등록.md, 이야기 편 회차의 안내는 docs/마케팅/기획장부/절차_LAB.md 「첫 줄 시험」.
//
//   node tools/첫줄시험.js 배정 <편 폴더>                          그 칸의 판을 받는다(원장에 한 줄을 올리고 기획.md에 판 줄을 쓴다)
//   node tools/첫줄시험.js 빠짐 <편 폴더 이름> --까닭 "…"          판을 받은 편을 시험에서 뺀다(그 칸은 다시 쓰지 않는다)
//   node tools/첫줄시험.js 빈칸 "<칸 시각>" --까닭 "…"             주인 없는 시험 칸을 닫는다
//   node tools/첫줄시험.js 상태                                    시험 칸 40개의 진행과 드러낼 것
//   node tools/첫줄시험.js 판정 [--조작 <채점 파일>] [--바탕 <커밋>]  바탕 커밋에서만 읽어 셈하고, 조건을 채울 때만 결과에 한 줄 적는다
//   node tools/첫줄시험.js 묶음                                    판을 가린 맹검 채점 묶음을 .tmp/첫줄시험/에 낸다
//
// 정본은 origin/master의 docs/_ops/첫줄시험_배정원장.jsonl과 docs/_ops/첫줄시험_결과.jsonl이다. 줄의 꼴과 주인 셈은 tools/lib/첫줄시험셈.js.
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const 셈 = require('./lib/첫줄시험셈.js');

const { 경로, 글인가, 객체인가, 중간칸수, 문턱, 평균, 조작통과, 갈래of } = 셈;
const 하루 = 86400e3;
const 끝날 = 28;
const 섞기수 = 10000;
const 정의 = [
  '가: 몽골 학생이 한국의 그 자리에서 실제로 듣거나 해야 하는 말이다. 배우는 말 그 자체이거나 그 말이 답하는 물음이다. 예: 병원 편 「어디가 아프세요?」',
  '나: 보는 사람이 그 자리에서 듣거나 하는 말이 아니다. 반응, 소리, 장면을 말하는 말로 열고 배우는 말은 그 뒤에 나온다. 예: 한입만 편 「와아~!」',
].join('\n');
const 따라가기 = 'node tools/바로올리기.js 따라가기 --실행';

/** 까닭과 다음에 할 일을 알리고 멈춘다 */
class 거절 extends Error {}

const 원격 = 'refs/remotes/origin/master';  // 짧은 이름은 같은 이름의 로컬 가지나 태그를 먼저 고른다

// ── git ────────────────────────────────────────────────────
function git(root, args, opts = {}) {
  const r = spawnSync('git', ['-c', 'core.quotepath=off', ...args], { cwd: root, maxBuffer: 1024 * 1024 * 1024, ...opts });
  return { ok: !r.error && r.status === 0, code: r.status, 바이트: r.stdout || Buffer.alloc(0), out: String(r.stdout || ''), err: (String(r.stderr || '') || (r.error && r.error.message) || '').replace(/\s+/g, ' ').trim().slice(0, 300) };
}
/** origin/master를 받아 그 커밋을 한 번만 정한다 */
function 받기(root) {
  const r = git(root, ['fetch', '-q', 'origin', `+refs/heads/master:${원격}`]);
  if (!r.ok) throw new 거절(`origin을 받지 못했다(${r.err}). 연결을 확인하고 다시 부른다`);
  return 커밋of(root, 원격);
}
function 커밋of(root, 이름) {
  const r = git(root, ['rev-parse', '--verify', '-q', '--end-of-options', `${이름}^{commit}`]);
  if (!r.ok) throw new 거절(`커밋을 찾지 못했다: ${이름}`);
  return r.out.trim();
}
/** 한 커밋에서 파일 여럿을 한 번에 읽는다 → Map(경로 → Buffer | null(그 커밋에 없음)). 있는데 못 읽으면 거절(폴더건너뜀이면 폴더를 가리키는 자리는 없는 것으로 친다) */
function 커밋읽기(root, 커밋, 경로들, { 폴더건너뜀 = false } = {}) {
  const out = new Map(); const 폴더인 = new Set();
  const 목록 = [...new Set(경로들)];
  if (!목록.length) return out;
  const r = git(root, ['cat-file', '--batch'], { input: 목록.map((p) => `${커밋}:${p}\n`).join('') });
  if (!r.ok) throw new 거절(`커밋 ${커밋.slice(0, 9)}에서 파일을 읽지 못했다(${r.err})`);
  let i = 0;
  for (const p of 목록) {
    const j = r.바이트.indexOf(10, i);
    const 머리 = r.바이트.subarray(i, j).toString('utf8');
    const m = / blob (\d+)$/.exec(머리); const 폴더 = 폴더건너뜀 && / tree (\d+)$/.exec(머리);
    i = j + 1;
    if (폴더) { out.set(p, null); 폴더인.add(p); i += Number(폴더[1]) + 1; } else if (m) { out.set(p, r.바이트.subarray(i, i + Number(m[1]))); i += Number(m[1]) + 1; } else if (/ missing$/.test(머리)) out.set(p, null); else throw new 거절(`커밋 ${커밋.slice(0, 9)}의 ${p}을 읽지 못했다(${머리.slice(0, 120)})`);
  }
  const 없음 = 목록.filter((p) => out.get(p) === null && !폴더인.has(p));
  if (없음.length) {
    const t = git(root, ['ls-tree', '-z', '--name-only', 커밋, '--', ...없음]);
    if (!t.ok || t.out) throw new 거절(`커밋 ${커밋.slice(0, 9)}에 있는 파일을 읽지 못했다(${t.out.split('\0')[0] || t.err})`);
  }
  return out;
}
const 글of = (b) => (b === null || b === undefined ? null : b.toString('utf8'));

// ── 배정 · 빠짐 · 빈칸의 공통 차례 ──────────────────────────
/** 1 · 2단계: origin을 받고, 사전등록과 원장이 작업 사본과 origin/master에서 같은지 본다 → { 커밋, 값, 원장 } */
function 받아견주기(root) {
  const 커밋 = 받기(root);
  const 글들 = 커밋읽기(root, 커밋, [경로.사전등록, 경로.원장, 경로.결과]);
  for (const p of [경로.사전등록, 경로.원장]) {
    if (글들.get(p) === null) throw new 거절(`${p}이 origin/master에 없다. 사전등록과 빈 원장이 먼저 올라가야 한다`);
    if (!fs.existsSync(path.join(root, p)) || !git(root, ['diff', '--quiet', 커밋, '--', p]).ok) throw new 거절(`${p}이 origin/master와 다르다. 먼저 따라간다(${따라가기})`);
  }
  const 값 = 셈.사전등록풀기(글of(글들.get(경로.사전등록)));
  const 원장 = 셈.원장풀기(글of(글들.get(경로.원장)), 값);
  if (셈.결과풀기(글of(글들.get(경로.결과))).끝났나) throw new 거절('첫 줄 시험이 끝났다. 판을 받거나 적지 않고 지금 방식대로 만든다');
  return { 커밋, 값, 원장 };
}
/** 저장소의 올리기 도구로 파일 하나를 올린다 → { ok, 글 }. 이 도구는 커밋과 push를 따로 짓지 않는다 */
function 바로올리기(root, rel, 메시지) {
  const r = spawnSync(process.execPath, [path.join(__dirname, '바로올리기.js'), rel, '-m', 메시지, '--실행', '--저장소', root], { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  return { ok: !r.error && r.status === 0, 글: `${r.stdout || ''}${r.stderr || ''}${r.error ? r.error.message : ''}`.trim() };
}
/** jsonl 글(꼴은 부른 쪽이 먼저 본다) 끝에 한 줄을 덧붙인 글. 마지막 줄에 줄바꿈이 없을 때만 먼저 넣는다 */
const 덧붙인글 = (전, 줄, eol) => `${전}${셈.BOM뺌(전) && !전.endsWith('\n') ? eol : ''}${줄}${eol}`;
/** jsonl 파일 끝에 한 줄을 잇는다. 파일을 통째로 다시 쓰지 않으므로 같은 사본에서 그사이 적힌 남의 줄이 지워지지 않는다 */
function 덧붙이기(자리, 줄) {
  const 전 = 셈.있으면읽기(자리) || '';
  fs.appendFileSync(자리, 덧붙인글(전, 줄, 전.includes('\r\n') ? '\r\n' : '\n').slice(전.length));
}
/** 5 · 6단계: 원장 끝에 한 줄을 덧붙여 올리고 origin을 다시 받아 읽는다 → 새 원장. 안 올라갔으면 그 줄을 되돌리고 멈춘다 */
function 덧붙여올리기(root, 줄, 값, 메시지, 올리기) {
  const 자리 = path.join(root, 경로.원장);
  const 글 = JSON.stringify(줄);
  const 까닭 = 셈.원장줄틀림(줄, 값);
  if (까닭) throw new 거절(`원장에 적을 줄의 꼴이 맞지 않는다: ${까닭}. 아무것도 쓰지 않았다`);
  const 전 = fs.readFileSync(자리, 'utf8');
  const 고른 = (s) => s.replace(/\r\n/g, '\n');
  const 되돌리기 = () => {
    // 올리는 사이에 같은 사본에서 남이 적거나 받은 줄이 있으면 그 줄은 두고 내 줄만 뺀다
    const 온글 = 셈.있으면읽기(자리) ?? 전; const 줄들 = 셈.BOM뺌(온글).split('\n');
    const 내줄 = 줄들.findLastIndex((l) => l.replace(/\r$/, '') === 글);
    if (내줄 >= 0) 줄들.splice(내줄, 1);
    const 뺀글 = `${온글.startsWith('\uFEFF') ? '\uFEFF' : ''}${줄들.join('\n')}`;
    // 합치다 만 표식이나 쓰다 만 줄이 남은 글, 전에 있던 줄이 사라지거나 자리가 바뀐 글은 두지 않는다
    const 줄글 = (s) => 셈.원장풀기(s, 값).줄들.map((z) => z.글);
    const 지켜짐 = (() => { try { const 새 = 줄글(뺀글); let i = 0; for (const l of 줄글(전)) { i = 새.indexOf(l, i) + 1; if (!i) return false; } return true; } catch { return false; } })();
    if (지켜짐 && 고른(뺀글).trimEnd() !== 고른(전).trimEnd()) { fs.writeFileSync(자리, 뺀글); return; }
    const 지금 = 커밋읽기(root, 커밋of(root, 원격), [경로.원장]).get(경로.원장);
    // 줄끝만 다른 사본(CRLF로 꺼낸 것)은 덧붙이기 전 글 그대로 돌린다
    fs.writeFileSync(자리, 지금 === null || 고른(글of(지금)) === 고른(전) ? 전 : 지금);
  };
  const 올라갔나 = () => {
    const 커밋 = 받기(root);
    const 원장 = 셈.원장풀기(글of(커밋읽기(root, 커밋, [경로.원장]).get(경로.원장)), 값);
    return { 원장, 있음: 원장.줄들.some((z) => z.글 === 글) };
  };
  let r;
  try {
    덧붙이기(자리, 글);
    r = 올리기(root, 경로.원장, 메시지);
  } catch (e) { r = { ok: false, 글: e.message }; }
  if (!r.ok) {
    let 본 = null;
    try { 본 = 올라갔나(); } catch { /* origin에 닿지 못하면 받아 둔 값으로 되돌린다 */ }
    되돌리기();
    const 덧 = 본 && 본.있음 ? ' 다만 origin에는 이 줄이 올라가 있으니 같은 명령을 다시 부르면 이어진다.' : '';
    throw new 거절(`원장을 올리지 못해 적은 줄을 되돌렸다.${덧} 막힌 까닭을 풀고 다시 부른다. 올리기 도구의 말:\n${r.글}`);
  }
  let 본;
  try { 본 = 올라갔나(); } catch (e) {
    throw new 거절(`원장 줄은 올라갔는데 origin을 다시 읽어 확인하지 못했다(${e.message}). 연결되면 ${따라가기} 뒤에 같은 명령을 다시 부른다. 배정이면 같은 판을 돌려주고 기획.md의 판 줄을 되살린다`);
  }
  if (!본.있음) { 되돌리기(); throw new 거절(`올리기 도구는 끝났다고 했지만 origin/master에 이 줄이 없다. 적은 줄을 되돌렸다. 올리기 도구의 말:\n${r.글}`); }
  return 본.원장;
}

/** 편 폴더 인자 → { root, dir, 편 }. 폴더 이름은 디스크에 적힌 글자 그대로 쓴다 */
function 편폴더(인자) {
  const dir0 = path.resolve(인자);
  const root = 셈.뿌리of(dir0);
  if (!root) throw new 거절(`편 폴더(docs/마케팅/<편>)가 아니다: ${인자}`);
  const 편 = 셈.폴더이름(dir0);
  return { root, 편, dir: path.join(root, 경로.편뿌리, 편) };
}
function 판줄쓰기(기획자리, 판, { 되살리기만 = false } = {}) {
  const 전 = fs.readFileSync(기획자리, 'utf8');
  if (되살리기만 && 셈.판줄들(전).length) return false;
  const 새 = 셈.판줄넣기(셈.판줄빼기(전), 판);
  if (새 === null) throw new 거절(`판은 「${판}」인데 기획.md에 「# 」 제목 줄이 없어 판 줄을 쓰지 못했다. 제목을 적고 다시 부른다`);
  fs.writeFileSync(기획자리, 새);
  return true;
}
/** 인스타 판이 게시됨으로 적힌 곳('작업 사본' | 'origin/master'), 없으면 null. 읽지 못하면 거절 */
function 나간자리(root, 커밋, 편) {
  const rel = `${경로.편뿌리}/${편}/게시/게시결과.json`;
  for (const [어디, 글] of [['작업 사본', 셈.있으면읽기(path.join(root, rel))], ['origin/master', 글of(커밋읽기(root, 커밋, [rel]).get(rel))]]) {
    let v;
    try { v = 셈.게시결과읽기(글); } catch (e) { throw new 거절(`${어디}의 게시결과.json을 읽지 못해 나갔는지 모른다(${e.message})`); }
    if (셈.게시됨(v)) return 어디;
  }
  return null;
}
function 배정(인자, { 지금 = new Date(), 올리기 = 바로올리기 } = {}) {
  const { root, 편, dir } = 편폴더(인자);
  const 기획자리 = path.join(dir, '기획.md');
  const 기획 = 셈.있으면읽기(기획자리);
  if (기획 === null) throw new 거절(`기획.md가 없다: ${dir}`);
  const { 커밋, 값, 원장 } = 받아견주기(root);
  const 받은 = 원장.편주인.get(편);
  if (받은 && !원장.빠짐.has(편)) return { 판: 받은.판, 칸: 받은.칸, 새로: false, 되살림: 판줄쓰기(기획자리, 받은.판, { 되살리기만: true }) };
  if (원장.빠짐적힌편.has(편)) throw new 거절(`${편}은 빠짐으로 적힌 편이다. 시험 밖 편으로 만든다`);
  let prep;
  try { prep = 셈.json글(셈.있으면읽기(path.join(dir, '게시', '준비.json'))) || {}; } catch (e) { throw new 거절(`준비.json을 읽지 못했다(${e.message})`); }
  if (셈.판꼴틀림(prep, ['계정', '게시글', '첫댓글'])) throw new 거절(`준비.json의 꼴이 틀렸다(${셈.판꼴틀림(prep, ['계정', '게시글', '첫댓글'])}). 고치고 다시 부른다`);
  const 자리 = 셈.편자리({ 편, prep, 기획, 값, 원장 });
  if (자리.갈래 !== '받을 편') throw new 거절(`판을 주지 않는다. ${자리.까닭}`);
  if (!셈.편인가(편)) throw new 거절(`판을 주지 않는다. 폴더 이름 「${편}」의 ${셈.이름안내}`);
  const 나간곳 = 나간자리(root, 커밋, 편);
  if (나간곳) throw new 거절(`판을 주지 않는다. ${나간곳}의 게시결과.json에 인스타 판이 이미 게시됨이다. 판 없이 나간 편이니 그 칸은 빈칸으로 적는다(node tools/첫줄시험.js 빈칸 "${자리.칸}" --까닭 "…")`);
  if (지금.getTime() >= 셈.칸ms(자리.칸) + 끝날 * 하루) throw new 거절(`판을 주지 않는다. 칸 ${자리.칸}은 ${끝날}일이 지나 빈 칸으로 끝났다`);
  if (!셈.제목of(기획)) throw new 거절('판을 주지 않는다. 기획.md의 「# 」 제목 줄이 비었다. 제목과 「남는 것」을 먼저 채운다');
  const 뽑음 = 셈.한국어말(셈.남는것of(기획));
  if (!뽑음.말) throw new 거절(`판을 주지 않는다. 「남는 것」: ${뽑음.까닭}`);
  const 줄 = { 종류: '배정', 칸: 자리.칸, 판: 값.판표.get(자리.칸), 편, 때: 셈.때글(지금), 말: 뽑음.말 };
  const 새원장 = 덧붙여올리기(root, 줄, 값, `첫줄시험: ${편} 배정`, 올리기);
  const 주인 = 새원장.주인.get(자리.칸);
  const 내배정 = 새원장.편주인.get(편);
  if (내배정 && 내배정.글 !== JSON.stringify(줄)) throw new 거절(`그사이 다른 사본이 같은 이름의 편으로 칸 ${내배정.칸}을 먼저 받았다. 이 줄은 뒤에 쓴 줄로 남고, 칸 ${자리.칸}의 처음 줄이면 그 칸은 빈칸으로 닫힌다. 먼저 따라가고 그 편을 만든 회차를 확인한다`);
  if (!내배정) throw new 거절(`이 칸은 ${주인.편 || '빈칸 기록'}이 먼저 받았다. 이 편은 시험 밖 편이다. 판 없이 지금 방식대로 만든다`);
  // 한계 ①(장 「하지 않을 것」): 확인 뒤 올리는 몇 초 사이에 게시됨이 먼저 올라왔어도 배정 줄은 주인으로 남고 시험 편으로 센다.
  // 사후 빠짐 줄을 덧붙이지 않고 알림 한 줄로 드러낸다. 원장은 건드리지 않는다
  const 그사이나감 = !!나간자리(root, 커밋of(root, 원격), 편);
  판줄쓰기(기획자리, 주인.판);
  return { 판: 주인.판, 칸: 자리.칸, 새로: true, 되살림: false, 그사이나감 };
}
const 까닭of = (s) => { if (!글인가(s) || !s.trim()) throw new 거절('--까닭 "…"을 적는다'); return s.trim(); };
function 빠짐(root, 인자, 까닭, { 지금 = new Date(), 올리기 = 바로올리기 } = {}) {
  까닭 = 까닭of(까닭);
  const 편 = path.basename(path.resolve(String(인자)));
  const { 커밋, 값, 원장 } = 받아견주기(root);
  if (원장.빠짐.has(편)) return { 이미: true, 칸: 원장.편주인.get(편).칸 };
  if (!원장.편주인.has(편)) throw new 거절(`${편}은 판을 받은 시험 편이 아니다. 원장에 적힌 폴더 이름을 글자 그대로 적는다`);
  const 나간곳 = 나간자리(root, 커밋, 편);
  if (나간곳) throw new 거절(`${나간곳}의 게시결과.json에 인스타 판이 게시됨이다. 나간 편은 시험에서 빼지 않는다`);
  const 새원장 = 덧붙여올리기(root, { 종류: '빠짐', 편, 때: 셈.때글(지금), 까닭 }, 값, `첫줄시험: ${편} 빠짐`, 올리기);
  if (!새원장.빠짐.has(편)) throw new 거절('빠짐 줄은 올라갔지만 세어지지 않았다. 상태로 원장을 확인한다');
  // 장이 정한 동작: 「빠짐이 세어졌다」는 주인 배정 뒤에 빠짐 줄이 있다는 뜻 하나뿐이고 「그 편이 나갔는지로 뒤집지 않는다」. 원장은 덧붙이기만 하므로
  // 올리는 몇 초 사이에 게시 결과가 먼저 올라왔어도 빠짐이다. 그 판의 빠짐 수에 들고 상태에 「빠진 뒤 나간 편」으로 드러나며, 여기서 바로 알린다
  return { 이미: false, 칸: 새원장.편주인.get(편).칸, 그사이나감: !!나간자리(root, 커밋of(root, 원격), 편) };
}
function 빈칸(root, 칸, 까닭, { 지금 = new Date(), 올리기 = 바로올리기 } = {}) {
  까닭 = 까닭of(까닭);
  const { 값, 원장 } = 받아견주기(root);
  if (!값.판표.has(칸)) throw new 거절(`시험 칸이 아니다: ${칸}. 사전등록의 글자 그대로 「${값.칸[0]}」 꼴로 적는다`);
  const 누구 = (z) => (z.종류 === '배정' ? `${z.편}이 이미 받았다` : '이미 빈칸으로 적혔다');
  if (원장.주인.has(칸)) throw new 거절(`칸 ${칸}은 ${누구(원장.주인.get(칸))}`);
  const 줄 = { 종류: '빈칸', 칸, 때: 셈.때글(지금), 까닭 };
  const 주인 = 덧붙여올리기(root, 줄, 값, `첫줄시험: ${칸} 빈칸`, 올리기).주인.get(칸);
  if (주인.글 !== JSON.stringify(줄)) throw new 거절(`그사이 칸 ${칸}은 ${누구(주인)}. 이 줄은 뒤에 쓴 줄로 남는다`);
  return { 칸 };
}

// ── 게시 성과 잇기와 칸 셈 ──────────────────────────────────
/** 관측 시각 → ms. 시간대(Z나 +09:00)가 없는 글은 PC마다 다르게 읽히므로 읽지 못한 것(NaN)으로 본다 */
const 때ms = (s) => (글인가(s) && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/.test(s) ? Date.parse(s) : NaN);
/** 인스타 주소의 게시물 ID: `/synk.mn/reel/<ID>/` · `/reel/<ID>/` · `/p/<ID>/` 세 꼴만 받고 `reel/`이나 `p/` 바로 뒤의 경로 조각을 읽는다. 그 밖의 주소(계정 주소뿐 등)는 없는 것으로 본다 */
const 주소ID = (s) => (글인가(s) && (/^https?:\/\/(?:www\.)?instagram\.com\/(?:synk\.mn\/reel|reel|p)\/([A-Za-z0-9_-]+)(?:[/?#]|$)/.exec(s.trim()) || [])[1]) || null;
const 줄ID = (x) => (글인가(x.post) && (/^instagram:([A-Za-z0-9_-]+)$/.exec(x.post) || [])[1]) || null;
const 참조꼴 = 'synk-perf-part/v1';
/** 한 줄이 보관 조각 참조 줄인가 → 참조 객체, 아니면 null. kind가 synk-perf-part로 시작하는데 꼴이 틀리면 멈춘다 */
function 참조of(l, 어디) {
  let r;
  try { r = JSON.parse(l); } catch { if (l.includes('synk-perf-part')) throw new 셈.꼴오류(`${어디}: 참조 줄이 JSON이 아니다`); return null; }
  // kind가 틀려도 참조의 네 칸을 모두 갖춘 줄은 참조 줄이다(관측 줄로 넘겨 버리면 조각 하나가 조용히 빠진다)
  if (!객체인가(r) || !((글인가(r.kind) && r.kind.startsWith('synk-perf-part')) || ['sha256', 'count', 'from', 'to'].every((k) => Object.hasOwn(r, k)))) return null;
  if (r.kind !== 참조꼴 || !글인가(r.sha256) || !/^[0-9a-f]{64}$/.test(r.sha256) || ![r.count, r.from, r.to].every(Number.isSafeInteger) || !(0 <= r.from && r.from < r.to && r.to <= r.count)) throw new 셈.꼴오류(`${어디}: 참조 줄의 꼴이 틀렸다(kind · sha256 · count · from · to)`);
  return r;
}
/** 게시 성과 원장 펼쳐 읽기(장 「재는 법」): 본 파일을 위에서부터 읽다가 참조 줄을 만나면 조각읽기(sha256)로 그 조각을 읽어 from째부터 to째 앞까지를 그 자리에 편다.
 *  조각이 없거나, 조각 바이트의 sha256 · 줄 수가 참조와 다르거나, 조각 안에 참조 줄이 있거나, 같은 조각의 범위들이 빈틈과 겹침 없이 차례대로 조각 전체를 덮지 않으면 멈춘다.
 *  조각읽기는 판정 · 묶음에서는 바탕 커밋의 바이트를, 상태에서는 작업 사본의 글(Windows 사본이면 줄끝만 LF로 맞춘 것)을 돌려준다(없으면 null).
 *  여기서는 받은 바이트를 그대로 해시와 대 본다. 펼친 글(줄마다 \n)을 돌려준다 */
function 성과펼치기(본글, 조각읽기) {
  const 줄들 = (t) => 셈.BOM뺌(t || '').split(/\r?\n/).filter((l) => l.trim());
  const 조각들 = new Map(); const out = [];
  for (const [i, l] of 줄들(본글).entries()) {
    const r = 참조of(l, `게시 성과 원장 ${i + 1}째 줄`);
    if (!r) { out.push(l); continue; }
    const 이름 = `게시 성과 원장 ${i + 1}째 줄의 참조(${r.sha256.slice(0, 12)})`;
    if (!조각들.has(r.sha256)) {
      const b = 조각읽기(r.sha256);
      if (b === null || b === undefined) throw new 셈.꼴오류(`${이름}: 보관 조각 ${경로.게시성과보관}/${r.sha256}.jsonl이 없다`);
      if (셈.sha(b) !== r.sha256) throw new 셈.꼴오류(`${이름}: 조각 바이트의 sha256이 참조와 다르다`);
      const 안 = 줄들(b.toString('utf8'));
      안.forEach((x, k) => { if (참조of(x, `${이름} 조각 ${k + 1}째 줄`)) throw new 셈.꼴오류(`${이름}: 조각 안에 참조 줄이 있다`); });
      조각들.set(r.sha256, { 안, 끝: 0 });
    }
    const p = 조각들.get(r.sha256);
    if (p.안.length !== r.count) throw new 셈.꼴오류(`${이름}: 조각 줄 수 ${p.안.length}가 참조의 count ${r.count}와 다르다`);
    if (p.끝 !== r.from) throw new 셈.꼴오류(`${이름}: 범위 ${r.from}~${r.to}가 앞 범위의 끝 ${p.끝}에서 이어지지 않는다(조각 순서 · 빈틈 · 겹침)`);
    out.push(...p.안.slice(r.from, r.to));
    p.끝 = r.to;
  }
  for (const [h, p] of 조각들) if (p.끝 !== p.안.length) throw new 셈.꼴오류(`게시 성과 원장: 조각 ${h.slice(0, 12)}의 ${p.끝}째부터 ${p.안.length}째 앞까지가 펼쳐지지 않았다(조각 누락)`);
  return out.length ? `${out.join('\n')}\n` : '';
}
/** 본 파일 글에 든 참조 줄의 sha256들(조각을 미리 한 번에 읽으려고) */
function 참조들(본글) {
  const out = [];
  for (const [i, l] of 셈.BOM뺌(본글 || '').split(/\r?\n/).filter((x) => x.trim()).entries()) { const r = 참조of(l, `게시 성과 원장 ${i + 1}째 줄`); if (r) out.push(r.sha256); }
  return [...new Set(out)];
}
/** 펼친 게시 성과 원장 글 → @synk.mn 인스타 줄. id는 주소의 ID(없으면 게시물 ID), ids는 그 게시물을 가리키는 ID 모두. 읽지 못한 줄이 있으면 관측 없음과 가릴 수 없어 멈춘다 */
function 성과풀기(글) {
  const out = [];
  for (const [i, l] of 셈.BOM뺌(글 || '').split(/\r?\n/).entries()) {
    if (!l.trim()) continue;
    let x;
    try { x = JSON.parse(l); } catch { throw new 셈.꼴오류(`게시 성과 원장 ${i + 1}째 줄이 JSON이 아니다`); }
    if (객체인가(x) && x.kind === 참조꼴) throw new 셈.꼴오류(`게시 성과 원장 ${i + 1}째 줄이 펼치지 않은 참조 줄이다`);
    if (객체인가(x) && x.platform === 'instagram' && (x.account === 'lab-instagram' || /@synk\.mn(?![\w.])/.test(글인가(x.channel) ? x.channel : ''))) out.push({ ...x, id: 주소ID(x.url) || 줄ID(x), ids: [주소ID(x.url), 줄ID(x)].filter(Boolean) });
  }
  // 주소 없이 게시물 ID만 적힌 줄도 같은 게시물의 다른 줄과 한 id로 모은다
  const 대표 = new Map(out.filter((x) => x.ids.length === 2).map((x) => [x.ids[1], x.ids[0]]));
  return out.map((x) => ({ ...x, id: 대표.get(x.id) || x.id }));
}
/** 편의 게시결과와 게시 성과 원장을 주소(세 꼴)의 ID와 게시물 ID로만 잇는다 → { id들, 나감, 못이음, 주소없음 }.
 *  게시됨인 인스타 판만 본다. 한 판에 적힌 주소 ID와 게시물 ID는 같은 게시물이므로, 원장에서 서로 다른 줄에 나뉘어 있어도 모두 모은다.
 *  게시 시각이나 커밋 시각으로 추측해 잇는 길은 두지 않는다(한계 ③). 게시됨인데 주소와 ID가 모두 없으면 잇지 않고 28일 뒤 못 이음이다 */
function 잇기(게시결과, 성과) {
  const 판ID들 = 셈.인스타판들(게시결과).filter((p) => p.상태 === '게시됨')
    .map((p) => [글인가(p.게시물ID) && /^[A-Za-z0-9_-]+$/.test(p.게시물ID) ? p.게시물ID : null, 주소ID(p.주소)].filter(Boolean));
  const 나감 = 판ID들.length > 0;
  for (const ids of 판ID들) {
    const id들 = new Set(성과.filter((y) => y.ids.some((id) => ids.includes(id))).map((y) => y.id));
    if (id들.size) return { id들, 나감, 못이음: false, 주소없음: false };
  }
  // ID가 적혔는데 원장에 그 줄이 하나도 없거나, 게시됨인데 주소와 ID가 모두 없으면 못 이음(28일 뒤)
  return { id들: new Set(), 나감, 못이음: 나감, 주소없음: 나감 && !판ID들.flat().length };
}
const 수of = (v) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null);
const 도달of = (m) => 수of(m.reach) || 수of(m.views);
/** 7일 관측에서 주 지표를 셈할 수 없는 까닭(맞으면 '') */
const 지표틀림 = (m) => (!객체인가(m) ? '지표(metrics)가 객체가 아니다' : 수of(m.saves) === null ? '저장 수(saves)가 0 이상의 수가 아니다'
  : [m.reach, m.views].some((v) => v !== null && v !== undefined && 수of(v) === null) ? '도달(reach)이나 조회(views)에 0 이상의 수가 아닌 값이 있다'
  : 수of(m.reach) === null && 수of(m.views) === null ? '도달(reach)도 조회(views)도 없다' : '');
/** 도달과 조회가 모두 0이면 깨진 관측이 아니라 나눌 수가 없는 편이다. 값을 내지 못하고, 28일이 지나도 그대로면 관측 없음으로 센다 */
const 저장값 = (m) => (지표틀림(m) || !도달of(m) ? null : Math.log((m.saves + 0.5) / 도달of(m)));
const 관측고침 = '바른 지표를 적은 관측 줄을 원장 끝에 더하고 다시 부른다. 그 줄의 observedAt에는 실제로 잰 때를 적는다(가장 늦은 때의 줄을 쓰고, 같은 때면 뒤에 적은 줄을 쓰며, 칸에서 28일이 지난 때의 관측은 쓰지 않는다)';
/** 같은 게시물 같은 나이의 가장 늦은 관측 → { 지표, 틀림 }(관측이 없으면 null). 한 번 끝난 칸은 다시 열리지 않으므로 칸이 끝난 뒤의 관측은 보지 않는다.
 *  때를 읽을 수 없는 줄은 앞뒤를 가릴 수 없으므로 틀린 관측이다. 원장에서 그 뒤에 쓸 수 있는 줄(칸에서 28일 안이고 앞서 본 줄보다 이르지 않은 것)이
 *  적혀야 그 줄이 대신한다. 쓰지 않는 줄은 앞의 틀림을 지우지 않는다 */
function 관측of(성과, id들, point, 까지) {
  let 늦은 = null; let 때틀림 = false;
  for (const x of 성과) {
    if (!id들.has(x.id) || x.point !== point) continue;
    const ms = 때ms(x.observedAt);
    if (Number.isNaN(ms)) 때틀림 = true;
    else if (ms <= 까지 && (!늦은 || ms >= 때ms(늦은.observedAt))) { 늦은 = x; 때틀림 = false; }
  }
  if (때틀림) return { 지표: null, 틀림: '관측 시각(observedAt)이 시간대까지 적힌 때가 아니다' };
  return 늦은 ? { 지표: 늦은.metrics, 틀림: 지표틀림(늦은.metrics) } : null;
}
/** 판을 받은 편마다 잇되 게시물 하나는 한 편에만 잇는다 → Map(편 → 이음). 한 게시물을 두 편이 쥐면 가를 수 없으므로 모두 못 이음이다 */
function 모두잇기(편들, 결과of, 성과) {
  const out = new Map(편들.map((편) => [편, 잇기(결과of(편), 성과)]));
  const 쥔 = new Map();
  for (const [편, x] of out) for (const id of x.id들) 쥔.set(id, [...(쥔.get(id) || []), 편]);
  for (const 편 of [...쥔.values()].filter((xs) => xs.length > 1).flat()) out.set(편, { ...out.get(편), id들: new Set(), 못이음: true });
  return out;
}
/** 40칸 → [{ 번, 칸, 판, 편, 끝남, 갈래, 값, 보조, 나감 }]. 결과of(편)은 그 편 게시결과.json의 값(없으면 null) */
function 칸셈({ 값, 원장, 성과, 결과of, 지금ms }) {
  const 이음들 = 모두잇기([...원장.편주인.keys()], 결과of, 성과);
  return 값.칸.map((칸, i) => {
    const 주인 = 원장.주인.get(칸);
    const 끝ms = 셈.칸ms(칸) + 끝날 * 하루;
    const 넘음 = 지금ms >= 끝ms;
    const row = { 번: i + 1, 칸, 판: 값.판표.get(칸), 편: null, 끝남: false, 갈래: '기다림', 값: null };
    const 끝 = (갈래, 덧) => Object.assign(row, { 끝남: true, 갈래 }, 덧);
    if (!주인) return 넘음 ? 끝('빈 칸') : row;
    if (주인.종류 === '빈칸') return 끝('빈 칸');
    row.편 = 주인.편;
    const 이음 = 이음들.get(주인.편);
    Object.assign(row, { 나감: 이음.나감, 주소없음: 이음.주소없음 });
    if (원장.빠짐.has(주인.편)) return 끝('빠짐');
    const 칠일 = 관측of(성과, 이음.id들, '7d', 끝ms); const 칠 = 칠일 && 칠일.지표;
    if (칠일 && !칠일.틀림 && 도달of(칠)) {
      const 본72 = 관측of(성과, 이음.id들, '72h', 끝ms); const 칠둘 = 본72 && 객체인가(본72.지표) ? 본72.지표 : {};
      const 율 = (v) => (수of(v) === null ? null : v / 도달of(칠));  // 나누는 수는 도달이고 없으면 조회다. 「7일 도달」 칸에는 잰 도달만 적는다
      return 끝('분석', { 값: 저장값(칠), 보조: { '72시간 3초 유지율': 수of(칠둘.earlyRetention3sPct), '72시간 평균 시청 초': 수of(칠둘.averageWatchSeconds), '7일 공유율': 율(칠.shares), '7일 팔로우율': 율(칠.follows), '7일 저장률': 율(칠.saves), '7일 저장': 칠.saves, '7일 도달': 수of(칠.reach) } });
    }
    // 관측 줄은 왔는데 지표가 깨진 것은 관측 없음이 아니다. 판정과 묶음은 멈추고 상태는 알린다
    if (칠일 && 칠일.틀림) row.깨진관측 = `${주인.편}의 7일 관측(${[...이음.id들].join(', ')}): ${칠일.틀림}`;
    else if (칠일) row.도달없음 = true;
    if (!넘음) return row;
    return 끝(이음.못이음 ? '못 이음' : 이음.나감 ? '관측 없음' : '나가지 않음');
  });
}

// ── 단계 셈 ────────────────────────────────────────────────
const 중앙 = (xs) => { const a = xs.filter((x) => x !== null).sort((p, q) => p - q); const m = a.length >> 1; return !a.length ? null : a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2; };
/** 판 이름을 섞는 한쪽 순열 검정 */
function 순열p(가, 나) {
  const 실제 = 평균(가) - 평균(나);
  const 모두 = [...가, ...나]; const rnd = 셈.난수기(셈.씨앗);
  let 넘음 = 0;
  for (let i = 0; i < 섞기수; i++) {
    const s = 셈.섞기(모두, rnd);
    if (평균(s.slice(0, 가.length)) - 평균(s.slice(가.length)) >= 실제 - 1e-12) 넘음++;  // 더하는 차례가 달라 생기는 끝자리 차이는 같은 값으로 본다
  }
  return (넘음 + 1) / (섞기수 + 1);
}
const 판마다 = (f) => ({ 가: f('가'), 나: f('나') });
const 단계칸 = (칸들, 단계) => (단계 === '중간' ? 칸들.slice(0, 중간칸수) : 칸들);
function 단계셈(칸들, 단계, 조작 = null) {
  const rows = 단계칸(칸들, 단계);
  const 분석 = rows.filter((r) => r.갈래 === '분석');
  const 값들 = 판마다((판) => 분석.filter((r) => r.판 === 판).map((r) => r.값));
  const 둘다 = 값들.가.length > 0 && 값들.나.length > 0;
  const 셀 = (갈래) => 판마다((판) => rows.filter((r) => r.판 === 판 && 갈래.includes(r.갈래)).length);
  const out = {
    단계, 남은칸: rows.filter((r) => !r.끝남).length, 분석, 분석수: 판마다((판) => 값들[판].length),
    R: 둘다 ? 셈.배수(값들.가, 값들.나) : null, p: 둘다 ? 순열p(값들.가, 값들.나) : null,
    빠짐수: 셀(['빠짐', '관측 없음', '나가지 않음', '못 이음']), 빈칸수: 셀(['빈 칸']), 조작,
    보조: 판마다((판) => { const xs = 분석.filter((r) => r.판 === 판).map((r) => r.보조); return xs.length ? Object.fromEntries(Object.keys(xs[0]).map((k) => [k, 중앙(xs.map((x) => x[k]))])) : {}; }),
  };
  [out.갈래, out.까닭] = 갈래of(단계, out);
  return out;
}

// ── 바탕 커밋에서 읽기, 묶음과 채점 ─────────────────────────
/** 커밋 하나에서만 읽어 40칸을 센다 */
function 바탕읽기(root, 커밋) {
  const 글들 = 커밋읽기(root, 커밋, [경로.사전등록, 경로.원장, 경로.결과, 경로.게시성과]);
  if (글들.get(경로.사전등록) === null) throw new 거절(`커밋 ${커밋.slice(0, 9)}에 ${경로.사전등록}이 없다`);
  if (글들.get(경로.게시성과) === null) throw new 거절(`커밋 ${커밋.slice(0, 9)}에 ${경로.게시성과}이 없다`);
  const 값 = 셈.사전등록풀기(글of(글들.get(경로.사전등록)));
  if (글들.get(경로.원장) === null) throw new 거절(`커밋 ${커밋.slice(0, 9)}에 ${경로.원장}이 없다`);
  const 원장 = 셈.원장풀기(글of(글들.get(경로.원장)), 값);
  const 결과글 = 글of(글들.get(경로.결과));
  const 결과 = 셈.결과풀기(결과글);
  const 때 = git(root, ['show', '-s', '--format=%ct', 커밋]);
  if (!때.ok || !/^\d+$/.test(때.out.trim())) throw new 거절(`커밋 ${커밋.slice(0, 9)}의 시각을 읽지 못했다(${때.err})`);
  const 자리 = (편) => `${경로.편뿌리}/${편}/게시/게시결과.json`;
  const 편글 = 커밋읽기(root, 커밋, [...원장.편주인.keys()].map(자리));
  const 결과of = (편) => { try { return 셈.게시결과읽기(글of(편글.get(자리(편)))); } catch (e) { throw new 거절(`커밋 ${커밋.slice(0, 9)}의 ${자리(편)}을 읽지 못했다(${e.message})`); } };
  // 게시 성과 원장은 바탕 커밋의 본 파일과 보관 조각을 펼쳐 읽는다. 디스크의 조각은 읽지 않는다
  const 본글 = 글of(글들.get(경로.게시성과));
  let 조각글들;
  try { const 해시들 = 참조들(본글); 조각글들 = 커밋읽기(root, 커밋, 해시들.map((h) => `${경로.게시성과보관}/${h}.jsonl`)); } catch (e) { throw new 거절(`커밋 ${커밋.slice(0, 9)}의 게시 성과 원장을 펼치지 못했다(${e.message})`); }
  let 펼친;
  try { 펼친 = 성과펼치기(본글, (h) => 조각글들.get(`${경로.게시성과보관}/${h}.jsonl`)); } catch (e) { throw new 거절(`커밋 ${커밋.slice(0, 9)}의 게시 성과 원장을 펼치지 못했다. ${e.message}. 빈 원장으로 보고 셈하지 않는다`); }
  const 칸들 = 칸셈({ 값, 원장, 성과: 성과풀기(펼친), 결과of, 지금ms: Number(때.out) * 1000 });
  const 깨진 = 칸들.filter((r) => r.깨진관측).map((r) => r.깨진관측);
  if (깨진.length) throw new 거절(`커밋 ${커밋.slice(0, 9)}의 게시 성과 원장에 지표가 깨진 7일 관측이 있다. ${깨진.join(' / ')}. 관측 없음으로 세지 않는다. ${관측고침}`);
  return { 커밋, 값, 원장, 결과, 결과글, 칸들 };
}
/** 그 단계 분석 편의 1번 칸 글과 지문 → { 항목: [{ 편, 판, 말 }](가나다순), 지문 } */
function 묶음셈(root, 바탕, 단계) {
  const rows = 단계칸(바탕.칸들, 단계).filter((r) => r.갈래 === '분석').sort((a, b) => 셈.가나다(a.편, b.편));
  const 자리 = (r) => `${경로.편뿌리}/${r.편}/기획.md`;
  const 글들 = 커밋읽기(root, 바탕.커밋, rows.map(자리));
  const 항목 = rows.map((r) => {
    if (글들.get(자리(r)) === null) throw new 거절(`커밋 ${바탕.커밋.slice(0, 9)}에 ${자리(r)}가 없어 조작 확인을 할 수 없다`);
    return { 편: r.편, 판: r.판, 말: 셈.첫칸말(글of(글들.get(자리(r)))) };
  });
  return { 항목, 지문: 셈.sha(항목.map((x) => `${x.편}\n${x.말}\n`).join('')) };
}
/** 단계셈에서 결과 줄에 적는 근거. 한 판의 분석 편이 하나도 없으면 견줄 수 없으므로 R과 p를 차이 없음(1, 1)으로 적고 그렇다고 표시한다 */
const 근거of = (s) => ({ R: s.R ?? 1, p: s.p ?? 1, ...(s.R === null ? { 견줄수없음: true } : {}), 분석수: s.분석수, 빠짐수: s.빠짐수, 빈칸수: s.빈칸수, 분석편: s.분석.map((x) => ({ 편: x.편, 칸: x.칸, 판: x.판, 값: x.값 })) });
/** 채점자가 받는 차례 — 단계마다 하나로 정해진다 */
const 섞은차례 = (항목, 단계) => 셈.섞기(항목, 셈.난수기(셈.씨앗 + (단계 === '중간' ? 1 : 2)));
const 다음단계 = (결과) => (결과.중간 ? '끝' : '중간');
function 묶음(root) {
  const 바탕 = 바탕읽기(root, 받기(root));
  if (바탕.결과.끝났나) throw new 거절('첫 줄 시험이 끝났다. 더 채점할 것이 없다');
  const 단계 = 다음단계(바탕.결과);
  const 남음 = 단계칸(바탕.칸들, 단계).filter((r) => !r.끝남).length;
  if (남음) throw new 거절(`${단계} 단계의 칸이 아직 ${남음}개 남았다. 모두 끝난 뒤에 묶음을 낸다`);
  const { 항목, 지문 } = 묶음셈(root, 바탕, 단계);
  const 섞은 = 섞은차례(항목, 단계);
  const 폴더 = path.join(root, '.tmp', '첫줄시험');
  fs.mkdirSync(폴더, { recursive: true });
  const 묶음자리 = path.join(폴더, `${단계}_묶음.md`); const 틀자리 = path.join(폴더, `${단계}_채점틀.json`);
  fs.writeFileSync(묶음자리, [
    `# 첫 줄 맹검 채점(${단계}, ${섞은.length}개)`, '', `바탕 커밋: ${바탕.커밋}`, '',
    '번호마다 「이 칸에서 가장 먼저 들리거나 보이는 대사나 말풍선(머리 카드와 장소 칩 말고)이 가의 정의에 맞는가」를 예나 아니오로 답한다.', '', 정의, '',
    ...섞은.map((x, i) => `${i + 1}. ${x.말 || '(빈 칸)'}`), '',
  ].join('\n'));
  fs.writeFileSync(틀자리, `${JSON.stringify({ 단계, 바탕: 바탕.커밋, 지문, 편: 섞은.map((x) => x.편), 채점: { '<회사 1>/<모델>': 섞은.map(() => ''), '<회사 2>/<모델>': 섞은.map(() => '') } }, null, 2)}\n`);
  return { 단계, 수: 섞은.length, 묶음자리, 틀자리, 지문 };
}
/** 채점 파일 글 → { 통과, 가, 나, 채점자 }. 편 목록이나 지문이 이 단계 묶음과 다르면 거절 */
function 조작셈(글, 단계, 묶) {
  let v;
  try { v = JSON.parse(셈.BOM뺌(글)); } catch (e) { throw new 거절(`채점 파일이 JSON이 아니다(${e.message})`); }
  if (!객체인가(v) || v.단계 !== 단계) throw new 거절(`채점 파일이 ${단계} 단계의 것이 아니다`);
  // 답은 차례로만 편에 붙으므로 목록뿐 아니라 차례도 낸 그대로여야 한다
  const 편들 = 섞은차례(묶.항목, 단계).map((x) => x.편);
  if (!Array.isArray(v.편) || JSON.stringify(v.편) !== JSON.stringify(편들)) throw new 거절('채점 파일의 편 목록이나 차례가 이 단계의 묶음과 다르다. 묶음부터 다시 낸다');
  if (v.지문 !== 묶.지문) throw new 거절('채점 파일의 지문이 다르다. 1번 칸 글이 묶음 뒤에 바뀌었으니 묶음부터 다시 낸다');
  const 채점자 = Object.entries(객체인가(v.채점) ? v.채점 : {});
  // 채점자 이름은 「회사/모델」이다. 같은 회사의 모델 둘은 서로 다른 눈이 아니다
  const 회사들 = new Set(채점자.map(([이름]) => (/^([^/<>]+)\/[^/<>]+$/.exec(이름.normalize('NFKC').replace(/\s/gu, '').toLowerCase()) || [])[1]).filter(Boolean));
  if (채점자.length !== 2 || 회사들.size !== 2) throw new 거절('채점 파일에 「회사/모델」로 적은, 회사가 서로 다른 채점자가 둘이 아니다');
  if (채점자.some(([, 답]) => !Array.isArray(답) || 답.length !== 편들.length || 답.some((x) => x !== '예' && x !== '아니오'))) throw new 거절(`채점자마다 예나 아니오로 된 답이 ${편들.length}개여야 한다`);
  const 점 = new Map(v.편.map((편, i) => [편, 평균(채점자.map(([, 답]) => (답[i] === '예' ? 1 : 0)))]));
  const m = 판마다((판) => { const xs = 묶.항목.filter((x) => x.판 === 판).map((x) => 점.get(x.편)); return xs.length ? 평균(xs) : null; });
  return { 통과: 조작통과(m.가, m.나), ...m, 채점자: 채점자.map(([이름]) => 이름) };
}
/** 분석 편 가운데 캡션 첫 줄의 물음이 판과 맞는 비율(바탕 커밋에서 읽는다). 캡션을 찾지 못한 편은 세지 않고, 준비.json이 깨진 편은 못읽음에 이름을 남긴다 */
function 캡션지킴(root, 커밋, 분석) {
  const 준비글 = 커밋읽기(root, 커밋, 분석.map((r) => `${경로.편뿌리}/${r.편}/게시/준비.json`));
  const 짝 = []; const 못읽음 = [];
  for (const r of 분석) {
    let prep = null;
    try { prep = 셈.json글(글of(준비글.get(`${경로.편뿌리}/${r.편}/게시/준비.json`))); } catch { /* 아래에서 이름을 남긴다 */ prep = []; }
    if (prep !== null && 셈.판꼴틀림(prep, ['계정', '게시글'])) { 못읽음.push(r.편); continue; }
    const p = (셈.준비판들(prep).find((x) => x.계정 === 'lab-instagram') || {}).게시글;
    // 관문과 같은 후보 차례로 찾는다. 저장소 밖을 가리키는 자리는 커밋에 없다
    const 후보 = 글인가(p) && !/[\r\n]/.test(p) ? 셈.원고후보(root, path.join(root, 경로.편뿌리, r.편), p.replace(/\\/g, '/')).map((f) => path.relative(root, f).split(path.sep).join('/')).filter((q) => q && q !== '..' && !q.startsWith('../') && !path.isAbsolute(q)) : [];
    if (후보.length) 짝.push([r.판, 후보]);
  }
  const 글들 = 커밋읽기(root, 커밋, 짝.flatMap(([, 후보]) => 후보), { 폴더건너뜀: true });
  const 본 = 짝.map(([판, 후보]) => [판, 후보.map((q) => 글들.get(q)).find((b) => b !== null)]).filter(([, b]) => b !== undefined);
  return { 본: 본.length, 지킴: 본.filter(([판, b]) => 셈.묻는가(글of(b)) === (판 === '가')).length, 못읽음 };
}

// ── 판정 ───────────────────────────────────────────────────
/** 바탕 커밋과 단계를 셈한다. 조작rel은 그 커밋 안의 채점 파일 경로 */
function 판정셈(root, 커밋, { 단계 = null, 조작rel = null } = {}) {
  const 바탕 = 바탕읽기(root, 커밋);
  단계 = 단계 || (바탕.결과.끝 || 바탕.결과.중간 ? '끝' : '중간');
  let 조작 = null; let 조작막힘 = '채점 파일(--조작)이 없다';
  if (조작rel) {
    try {
      if (!조작rel.startsWith(`${경로.시험폴더}/`)) throw new 거절(`채점 파일이 시험 폴더(${경로.시험폴더}) 안에 없다`);
      const 글 = 글of(커밋읽기(root, 커밋, [조작rel]).get(조작rel));
      if (글 === null) throw new 거절(`채점 파일이 바탕 커밋에 없다(${조작rel}). 먼저 올린다`);
      조작 = 조작셈(글, 단계, 묶음셈(root, 바탕, 단계)); 조작막힘 = '';
    } catch (e) { if (!(e instanceof 거절)) throw e; 조작막힘 = e.message; }
  }
  return { 바탕, 단계, 조작막힘, 셈: 단계셈(바탕.칸들, 단계, 조작) };
}
const 자리수 = (v, n) => (v === null || v === undefined ? '-' : Number(v).toFixed(n));
const 두판 = (o, n = 0) => `가 ${자리수(o.가, n)}, 나 ${자리수(o.나, n)}`;
function 판정(root, { 조작파일 = null, 바탕 = null } = {}) {
  const 셈만 = 바탕 !== null;
  const 커밋 = 셈만 ? 커밋of(root, 바탕) : 받기(root);
  const 조작rel = 조작파일 ? path.relative(root, path.resolve(root, 조작파일)).split(path.sep).join('/') : null;
  const r = 판정셈(root, 커밋, { 조작rel });
  const { 셈: s, 단계 } = r; const { 결과 } = r.바탕;
  // 판별 7일 저장률은 끝 판정에만 적는다. 중간의 보조 값에서는 뺀다. 화면에는 끝 판정이 적힌 뒤에만 보인다(채점하기 전에 판별 성과를 보지 않도록)
  const 보조 = 단계 === '끝' ? s.보조 : 판마다((판) => Object.fromEntries(Object.entries(s.보조[판]).filter(([k]) => k !== '7일 저장률')));
  const 캡션 = 캡션지킴(root, 커밋, s.분석);
  // 빈 칸은 판을 받은 편이 없으므로 끝 판정 전에는 판별로 나누지 않는다(한 칸만 비었으면 그 칸의 판이 드러난다)
  const 줄들 = [`바탕 커밋 ${커밋}의 ${단계} 단계다. 남은 칸 ${s.남은칸}, 분석 편 ${두판(s.분석수)}, 빠짐 ${두판(s.빠짐수)}, 빈 칸 ${결과.끝 ? 두판(s.빈칸수) : s.빈칸수.가 + s.빈칸수.나}.`,
    `잠정 배수 R ${자리수(s.R, 3)}, 한쪽 순열 p ${자리수(s.p, 4)}. 캡션 첫 줄 물음은 ${캡션.본}편 가운데 ${캡션.지킴}편이 판을 지켰다.${캡션.못읽음.length ? ` 준비.json이 깨져 세지 못한 편 ${캡션.못읽음.length}: ${캡션.못읽음.join(', ')}.` : ''}`];
  // 판별 저장률 같은 보조 값은 그 단계의 칸이 모두 끝난 뒤에만 보인다(도중에 엿보고 편을 고르지 않도록)
  const 보조줄 = (k) => `  ${k}(중앙값): ${두판({ 가: 보조.가[k], 나: 보조.나[k] }, /[율률]$/.test(k) && !/유지율/.test(k) ? 4 : 1)}`;
  for (const k of s.남은칸 ? [] : Object.keys({ ...보조.가, ...보조.나 })) if (k !== '7일 저장률' || 결과.끝) 줄들.push(보조줄(k));
  if (s.조작) 줄들.push(`조작 확인: ${두판(s.조작, 2)}. ${s.조작.통과 ? '판을 지켰다.' : '문턱에 못 미친다.'}`);
  if (!s.남은칸) 줄들.push(`잠정 갈래: 「${s.갈래}」(${s.까닭})`);
  const 적지않음 = (까닭) => { 줄들.push(`적지 않았다: ${까닭}`); return { ...r, 줄들, 적음: false }; };
  if (셈만) return 적지않음('--바탕을 주면 셈만 한다');
  if (결과.끝났나) return 적지않음(`이미 ${결과.끝 ? `끝 판정 「${결과.끝.갈래}」` : '중간 판정 「멈춤」'}으로 끝난 시험이다`);
  if (s.남은칸) return 적지않음(`${단계} 단계의 칸이 아직 ${s.남은칸}개 남았다`);
  if (r.조작막힘) return 적지않음(r.조작막힘);
  const 자리 = path.join(root, 경로.결과);
  const 전 = 셈.있으면읽기(자리);
  const 고른 = (t) => 셈.BOM뺌(t || '').replace(/\r\n/g, '\n');
  if ((전 === null) !== (r.바탕.결과글 === null) || 고른(전) !== 고른(r.바탕.결과글)) return 적지않음(`작업 사본의 ${경로.결과}이 바탕 커밋과 다르다. 올리지 않은 판정이면 먼저 올리고, 낡은 것이면 따라간다(${따라가기})`);
  if (s.R === null) 줄들.push('한 판의 분석 편이 하나도 없어 R과 p를 셈할 수 없다. 결과에는 둘 다 1과 「견줄 수 없음」으로 적는다.');
  const 줄 = { 단계, 갈래: s.갈래, 까닭: s.까닭, ...근거of(s), 조작: { ...s.조작, 파일: 조작rel }, 캡션, 보조, 바탕: 커밋 };
  fs.mkdirSync(path.dirname(자리), { recursive: true });
  덧붙이기(자리, JSON.stringify(줄));
  // 같은 사본에서 판정 둘이 함께 돌았으면 처음 줄만 그 단계의 판정이다
  const 처음 = 셈.결과풀기(셈.있으면읽기(자리))[단계];
  if (처음.글 !== JSON.stringify(줄)) { 줄들.push(`같은 사본에서 먼저 적힌 ${단계} 판정 「${처음.갈래}」이 있다. 방금 적은 줄은 뒤에 쓴 줄로 남고 세지 않는다.`); return { ...r, 줄들, 적음: false }; }
  줄들.push(`${단계} 판정 「${s.갈래}」을 ${경로.결과}에 적었다.${단계 === '끝' ? ` 빈 칸은 ${두판(s.빈칸수)}이고${보조줄('7일 저장률').replace(/^ +/, ' ')}.` : ''} 올려야 다른 사본의 관문과 상태에 듣는다:`, `  node tools/바로올리기.js ${경로.결과} -m "첫줄시험: ${단계} 판정 ${s.갈래}" --실행`);
  if (단계 === '중간' && !s.조작.통과) 줄들.push('경고: 중간 조작 확인이 문턱에 못 미친다. 판정은 그대로 두고 시험을 계속하되, 장 기록에 적고, 절차_LAB_첫줄시험.md의 가와 나 설명을 고치고, 사전등록.md에 날짜를 단 덧붙임을 남긴다.');
  return { ...r, 줄들, 적음: true };
}

// ── 상태 ───────────────────────────────────────────────────
function 상태(root, { 지금 = new Date() } = {}) {
  const 읽기 = (p) => 셈.있으면읽기(path.join(root, p));
  const 등록글 = 읽기(경로.사전등록);
  if (등록글 === null) throw new 거절(`${경로.사전등록}이 없다. 첫 줄 시험이 없다`);
  const 값 = 셈.사전등록풀기(등록글);
  const 원장 = 셈.원장풀기(읽기(경로.원장), 값);
  const 결과 = 셈.결과풀기(읽기(경로.결과));
  const 드러냄 = [];
  const 깨진 = new Set();
  const 편json = (편, 파일) => { try { const t = 읽기(`${경로.편뿌리}/${편}/게시/${파일}`); return 파일 === '게시결과.json' ? 셈.게시결과읽기(t) : 셈.json글(t); } catch { 깨진.add(`${편}/게시/${파일}`); return null; } };
  // 상태는 작업 사본에서 보이는 대로: 작업 사본의 본 파일과 보관 조각을 같은 규칙으로 펼친다. 펼치지 못하면 그 사실을 한 줄로 보인다
  let 성과 = []; let 성과모름 = false;
  try { const 본글 = 읽기(경로.게시성과); if (본글 === null) throw new 거절(`${경로.게시성과}이 없다(${따라가기})`); 성과 = 성과풀기(성과펼치기(본글, (h) => { const t = 읽기(`${경로.게시성과보관}/${h}.jsonl`); return t && t.replace(/\r\n/g, '\n'); })); } catch (e) { 성과모름 = true; 드러냄.push(`게시 성과 원장을 펼치지 못했다: ${e.message}`); }
  const 칸들 = 칸셈({ 값, 원장, 성과, 결과of: (편) => 편json(편, '게시결과.json'), 지금ms: 지금.getTime() });
  const 줄들 = [`첫 줄 시험: D ${값.D}, 시험 칸 ${값.칸.length}개(${값.칸[0]}부터 ${값.칸[값.칸.length - 1]}까지)`];
  for (const r of 칸들) {
    const 주인 = 원장.주인.get(r.칸);
    const 누구 = !주인 ? '주인 없음' : 주인.종류 === '빈칸' ? '빈칸 기록' : `${r.편}${r.나감 ? ', 나감' : ', 아직 안 나감'}`;
    줄들.push(`${String(r.번).padStart(2)} ${r.칸}${결과.끝 ? ` [${r.판}]` : ''} ${누구}, ${성과모름 && r.편 && r.갈래 !== '빠짐' ? '관측을 읽지 못해 모름' : r.갈래 === '분석' ? '7일 관측 있음' : r.갈래}`);
  }
  // 게시 성과 원장을 못 읽었으면 관측이 없는 것으로 세지 않고 모른다고 말한다
  const 남음 = (단계) => (성과모름 ? '셀 수 없음' : 단계칸(칸들, 단계).filter((r) => !r.끝남).length);
  줄들.push(결과.중간 ? `중간 판정: 「${결과.중간.갈래}」` : `중간 판정까지 남은 칸 ${남음('중간')}`);
  줄들.push(결과.끝 ? `끝 판정: 「${결과.끝.갈래}」, ${결과.끝.견줄수없음 ? '한 판의 분석 편이 없어 R과 p는 견줄 수 없음' : `R ${자리수(결과.끝.R, 3)}, p ${자리수(결과.끝.p, 4)}`}` : 결과.끝났나 ? '「멈춤」으로 시험이 끝났다' : `끝 판정까지 남은 칸 ${남음('끝')}`);
  if (결과.끝 && 성과모름) 줄들.push('7일 저장률(중앙값): 게시 성과 원장을 읽지 못해 셈하지 못했다');
  else if (결과.끝) { const s = 단계셈(칸들, '끝'); 줄들.push(`7일 저장률(중앙값): ${두판({ 가: s.보조.가['7일 저장률'], 나: s.보조.나['7일 저장률'] }, 4)}`); } else 줄들.push('받지 않은 칸의 판과 판별 저장률은 끝 판정 전까지 보이지 않는다.');

  // 드러낼 것
  const 짧은 = (z) => `${z.번}째 줄(${[z.종류 || z.단계, z.칸, z.편, z.종류 ? null : z.갈래].filter(Boolean).join(', ')})`;
  for (const z of 원장.뒤줄) 드러냄.push(`뒤에 쓴 줄: 배정 원장 ${짧은(z)}`);
  for (const z of 결과.뒤줄) 드러냄.push(`뒤에 쓴 줄: 결과 ${짧은(z)}`);
  const 뿌리 = path.join(root, 경로.편뿌리);
  const 폴더들 = 셈.폴더들of(뿌리).filter((n) => /_mn_/.test(n)).sort(셈.가나다);
  for (const r of 칸들.filter((x) => x.편)) {
    if (원장.빠짐.has(r.편)) { if (r.나감) 드러냄.push(`빠진 뒤 나간 편: ${r.편}(분석에 넣지 않는다)`); } else if (!폴더들.includes(r.편)) 드러냄.push(`원장 편의 폴더가 없다: ${r.편}(칸 ${r.칸})`);
    if (r.주소없음 && !r.끝남) 드러냄.push(`게시됨인데 주소와 ID가 없다: ${r.편}(칸 ${r.칸}. 게시 회차가 게시결과.json의 주소나 게시물 ID를 채우면 이어진다. 28일 안에 안 채우면 못 이음)`);
  }
  const 지난빈 = 칸들.filter((r) => !원장.주인.has(r.칸) && 셈.칸ms(r.칸) <= 지금.getTime()).length;
  줄들.push(`칸 시각이 지났는데 주인이 없는 칸: ${지난빈}`);
  const 밖 = [];
  for (const 편 of 폴더들) {
    const 기획 = 읽기(`${경로.편뿌리}/${편}/기획.md`) || '';
    const prep = 편json(편, '준비.json') || {};
    const 자리 = 셈.편자리({ 편, prep, 기획, 값, 원장 });
    if (자리.갈래 === '볼 편 아님') continue;
    if (자리.갈래 === '시험 편') {
      const 줄 = 셈.판줄들(기획);
      if (줄.length !== 1 || 줄[0] !== 자리.배정.판) 드러냄.push(`판 줄이 원장과 다른 편: ${편}`);
      continue;
    }
    if (자리.갈래 === '시험 밖') 밖.push(편);
    if (자리.등록안된시각) 드러냄.push(`시험 칸 날짜에 등록되지 않은 시각으로 기획한 볼 편: ${편}(${자리.까닭}. 시험 칸에 낼 편이면 슬롯을 그날 등록된 칸 글자 그대로 고친다)`);
    if (원장.편주인.has(편)) continue;
    // 판 없이 시험 칸에 나간 편: 게시 시각으로 추측하지 않고 기획.md 슬롯이 시험 칸인 편만 본다
    if (!자리.칸 || !값.판표.has(자리.칸) || !셈.게시됨(편json(편, '게시결과.json'))) continue;
    const z = 원장.주인.get(자리.칸);
    드러냄.push(`판 없이 시험 칸에 나간 편: ${편}(칸 ${자리.칸}, ${!z ? '주인 없음' : z.종류 === '빈칸' ? '빈칸으로 적힌 칸' : `${z.편}의 칸`})`);
  }
  if (밖.length) 줄들.push(`시험 밖 편 ${밖.length}: ${밖.join(', ')}`);
  try {
    const 커밋 = 받기(root);
    const 원 = 커밋읽기(root, 커밋, [경로.원장, 경로.결과]);
    const 같나 = (p) => (읽기(p) === null) === (원.get(p) === null) && 셈.BOM뺌(읽기(p) || '').replace(/\r\n/g, '\n') === 셈.BOM뺌(글of(원.get(p)) || '').replace(/\r\n/g, '\n');
    if (!같나(경로.원장)) 드러냄.push(`작업 사본의 배정 원장이 origin/master와 다르다(${따라가기})`);
    if (!같나(경로.결과)) {
      // 줄 수가 같아도 서로 다른 판정일 수 있으므로 줄의 글로 견준다
      let 저쪽;
      try { 저쪽 = 셈.결과풀기(글of(원.get(경로.결과))).줄들; } catch (e) { throw new 거절(`origin/master의 결과를 읽지 못했다(${e.message})`); }
      const 없는 = (a, b) => a.filter((z) => !b.some((y) => y.글 === z.글)).length;
      const 안올림 = 없는(결과.줄들, 저쪽); const 안받음 = 없는(저쪽, 결과.줄들);
      드러냄.push(`작업 사본의 결과가 origin/master와 다르다.${안올림 ? ` 올리지 않은 판정이 ${안올림}줄 있다(이 사본의 관문에만 듣는다).` : ''}${안받음 || !안올림 ? ` 먼저 따라간다(${따라가기})` : ''}`);
    }
  } catch (e) { 드러냄.push(`origin과 견주지 못했다: ${e.message}`); }
  for (const r of 칸들) if (r.깨진관측) 드러냄.push(`지표가 깨진 관측: ${r.깨진관측}. 고치기 전에는 판정과 묶음이 멈춘다. ${관측고침}`);
  for (const r of 칸들) if (r.도달없음) 드러냄.push(`${r.편}의 7일 관측은 도달과 조회가 모두 0이라 저장률을 셈할 수 없다. 칸에서 28일이 지나도 그대로면 관측 없음으로 센다`);
  for (const z of [결과.중간, 결과.끝].filter(Boolean)) {
    try {
      const { 셈: s, 조작막힘 } = 판정셈(root, 커밋of(root, z.바탕), { 단계: z.단계, 조작rel: 객체인가(z.조작) && 글인가(z.조작.파일) ? z.조작.파일 : null });
      // 적는 조건을 채우지 못한 채 적힌 줄(칸이 남았거나 채점 파일이 그 커밋에 없거나 틀린 것)도 드러낸다
      if (s.남은칸) 드러냄.push(`적힌 ${z.단계} 판정의 바탕 커밋에는 끝나지 않은 칸이 ${s.남은칸}개 있다`);
      if (조작막힘) 드러냄.push(`적힌 ${z.단계} 판정의 조작 확인을 그 바탕 커밋에서 다시 셈하지 못했다: ${조작막힘}`);
      const 다시 = { 갈래: s.갈래, 견줄수없음: undefined, ...근거of(s) }; const 다른 = Object.keys(다시).filter((k) => JSON.stringify(다시[k]) !== JSON.stringify(z[k]));
      if (s.조작 && ['통과', '가', '나'].some((k) => s.조작[k] !== z.조작[k])) 다른.push('조작 확인');
      if (다른.length) 드러냄.push(`적힌 ${z.단계} 판정이 그 바탕 커밋의 셈과 다르다(${다른.join(', ')}): 적힌 「${z.갈래}」 R ${z.R} p ${z.p} 분석 편 ${두판(z.분석수)}, 다시 셈 「${다시.갈래}」 R ${다시.R} p ${다시.p} 분석 편 ${두판(다시.분석수)}`);
    } catch (e) { 드러냄.push(`적힌 ${z.단계} 판정을 다시 셈하지 못했다: ${e.message}`); }
  }
  for (const f of 깨진) 드러냄.push(`읽지 못한 파일: ${f}`);
  줄들.push(드러냄.length ? `드러낼 것 ${드러냄.length}` : '드러낼 것 없음', ...드러냄.map((x) => `- ${x}`));
  return 줄들;
}

// ── 명령 ───────────────────────────────────────────────────
const 사용법 = `사용: node tools/첫줄시험.js 배정 <편 폴더>
      node tools/첫줄시험.js 빠짐 <편 폴더 이름> --까닭 "…"
      node tools/첫줄시험.js 빈칸 "<칸 시각>" --까닭 "…"
      node tools/첫줄시험.js 상태
      node tools/첫줄시험.js 판정 [--조작 <채점 파일>] [--바탕 <커밋>]
      node tools/첫줄시험.js 묶음`;
const 받는것 = { 배정: [1], 빠짐: [1, '--까닭'], 빈칸: [1, '--까닭'], 상태: [0], 판정: [0, '--조작', '--바탕'], 묶음: [0] };
function 인자읽기(argv) {
  const [명령, ...rest] = argv;
  if (!Object.hasOwn(받는것, 명령 || '')) return null;
  const [몇, ...이름들] = 받는것[명령]; const 값들 = {}; const 위치 = [];
  for (let i = 0; i < rest.length; i++) {
    if (!rest[i].startsWith('--')) 위치.push(rest[i]);
    else if (이름들.includes(rest[i]) && i + 1 < rest.length && rest[i + 1].trim() && !rest[i + 1].startsWith('--')) { 값들[rest[i].slice(2)] = rest[i + 1]; i++; } else return null;
  }
  return 위치.length === 몇 ? { 명령, 첫: 위치[0], ...값들 } : null;
}
function main(argv, { root = path.resolve(__dirname, '..'), 올리기 = 바로올리기, 지금 = new Date() } = {}) {
  const a = 인자읽기(argv);
  if (!a) { console.error(사용법); return 2; }
  try {
    if (a.명령 === '배정') {
      const r = 배정(a.첫, { 올리기, 지금 });
      console.log(r.새로 ? `칸 ${r.칸}의 판은 「${r.판}」이다. 기획.md 제목 아래에 「- 첫줄시험: ${r.판}」을 썼다. 첫 줄과 인스타 캡션 첫 줄을 이 판대로 쓰고 나머지 기획과 굽기 전 세 관문으로 간다.${r.그사이나감 ? ' 다만 판을 받는 사이에 이미 나간 편이다(인스타 게시 결과가 origin에 먼저 올라왔다). 배정 줄은 그대로 주인이고 이 편은 시험 편으로 센다. 장 기록에 적는다.' : ''}`
        : `이미 받은 판 「${r.판}」이다(칸 ${r.칸}).${r.되살림 ? ' 지워진 판 줄을 되살렸다.' : ''}`);
    } else if (a.명령 === '빠짐') {
      const r = 빠짐(root, a.첫, a.까닭, { 올리기, 지금 });
      console.log(r.이미 ? '이미 빠짐으로 적힌 편이다.' : `빠짐으로 적었다. 칸 ${r.칸}은 시험에서 빠지고 다시 쓰지 않는다. 그 칸에 새로 만드는 편은 시험 밖 편이다.${r.그사이나감 ? ' 다만 적는 사이에 이 편의 인스타 게시 결과가 origin에 올라왔다. 빠짐은 그대로 세어지고 상태에 「빠진 뒤 나간 편」으로 보인다. 장 기록에 적는다.' : ''}`);
    } else if (a.명령 === '빈칸') console.log(`칸 ${빈칸(root, a.첫, a.까닭, { 올리기, 지금 }).칸}을 빈칸으로 닫았다.`);
    else if (a.명령 === '상태') console.log(상태(root, { 지금 }).join('\n'));
    else if (a.명령 === '판정') console.log(판정(root, { 조작파일: a.조작, 바탕: a.바탕 }).줄들.join('\n'));
    else {
      const r = 묶음(root);
      console.log(`${r.단계} 단계 ${r.수}편의 묶음을 냈다.\n  채점자에게 줄 것: ${r.묶음자리}\n  채점 틀: ${r.틀자리}\n편을 만든 모델이 아닌 서로 다른 회사의 모델 둘에게 묶음만 준다. 채점자 이름은 「회사/모델」로 적는다. 답을 채운 틀을 ${경로.시험폴더}/에 두고 올린 뒤 판정 --조작 <채점 파일>을 돌린다.`);
    }
    return 0;
  } catch (e) {
    if (e instanceof 거절 || e instanceof 셈.꼴오류) { console.error(`멈춤: ${e.message}`); return 1; }
    throw e;
  }
}

module.exports = { 덧붙인글, main, 배정, 빠짐, 빈칸, 판정, 묶음, 상태, 바로올리기, 성과풀기, 성과펼치기, 주소ID, 잇기, 칸셈, 단계셈, 갈래of, 조작통과, 순열p, 거절, 문턱 };

if (require.main === module) process.exitCode = main(process.argv.slice(2));
