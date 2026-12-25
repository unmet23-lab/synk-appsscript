#!/usr/bin/env node
'use strict';
/* 작업표 — 지금 누가 무엇을 맡고 있는지 한 줄씩 적는 공유 표(2026-12-24 유호님 「1줄 작업표를 먼저 확인하고 기록」).
 *
 *   node tools/작업표.js                                                지금 맡은 일, 오리진 판에서 만드는 중인 일, 최근에 끝난 일
 *   node tools/작업표.js 맡기 "<무엇을>" [--곳 <경로,경로>] [--누가 <이름>]   겹치는 일이 없으면 한 줄 적는다. 겹치면 적지 않고 그 줄을 보인다(종료 3)
 *        … --함께 "<까닭>"                                              겹쳐도 나눠 맡기로 했을 때. 까닭이 줄에 남는다
 *   node tools/작업표.js 놓기 [<줄 앞의 네 글자나 낱말>]                      끝났거나 그만둔 줄을 지운다. 안 주면 이 가지의 줄
 *
 * 어디에 있나: 이 저장소의 work-board 가지에 있는 작업표.md 한 장이다(https://github.com/unmet23-lab/synk-appsscript/blob/work-board/작업표.md).
 *   master에 두면 한 줄 적을 때마다 다른 세션의 올리기를 다시 쌓게 하고 검사까지 띄운다. 그 가지에는 이 파일 하나뿐이라 몇 초면 적히고
 *   아무 검사도 뜨지 않는다. git만 쓰므로 Claude · GPT · Gemini · 서버 어디서나 같은 명령이 듣는다.
 * 겹침은 두 가지로 본다: 고치는 곳이 같거나 한쪽이 다른 쪽 폴더 안일 때, 또는 하는 일의 낱말이 둘 이상, 절반 넘게 같을 때. 한 낱말만 같으면 알리기만 한다.
 * 하루가 지난 줄은 「오래됨」으로 보이고 막지 않는다. 멈춘 세션의 줄이 남의 일을 막지 않게 하려는 것이다.
 * 공개 저장소다 — 손님 이름, 비공개 일정 같은 것은 적지 않는다. 시험: node --test tests/작업표.test.js
 */
const { spawnSync } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const 가지 = 'work-board', 파일 = '작업표.md';
const 하루 = 24 * 3600e3, 끝난줄수 = 30;
class 멈춤 extends Error { constructor(글, 코드 = 1) { super(글); this.코드 = 코드; } }

// 정말 멈춘 것만 끊는다 — 붐비는 PC에서는 표를 받는 fetch 하나가 1분을 넘겨, 옛 60초로는 아무도 표를 보거나 적지 못했다(12-25).
function git(root, 인자, { env, input, 허용 = [0], timeout = 180000 } = {}) {
  const r = spawnSync('git', ['-c', 'core.quotepath=false', '-c', 'gc.auto=0', '-c', 'maintenance.auto=false', ...인자], { cwd: root, env: { ...process.env, ...env }, input, timeout, encoding: 'utf8', windowsHide: true });
  if (r.error) throw new 멈춤(`git을 못 돌렸다: ${r.error.code || r.error.message}`);
  if (허용 && !허용.includes(r.status)) throw new 멈춤(`git ${인자[0]} 실패: ${String(r.stderr).trim().split('\n').at(-1)}`);
  return { 끝: r.status, 글: String(r.stdout).replace(/\r?\n$/, ''), 오류: String(r.stderr) };
}

// ── 표 ──────────────────────────────────────────────────────────────────────

const 머리글 = `# 작업표

지금 누가 무엇을 맡고 있는지 한 줄씩 적는 표입니다. 손으로 고치지 말고 저장소에서 \`node tools/작업표.js\`로 적습니다.
시작하기 전에 보고, 맡으면 한 줄 적고, 끝나면 지웁니다. 쓰는 법은 master의 \`docs/_ops/작업표.md\`에 있습니다.
`;
const 칸막이 = '|---|---|---|---|---|';
const 칸글 = (s) => String(s ?? '').replace(/[\r\n]+/g, ' ').replace(/\|/g, '/').trim();
const 때글 = (d) => new Date(d.getTime() + 9 * 3600e3).toISOString().slice(0, 16).replace('T', ' '); // 한국 시각
const 때읽기 = (글) => Date.parse(`${글.replace(' ', 'T')}:00+09:00`);

/** 글 → { 줄들: [{ 때, 누가, 무엇, 곳: [경로], 자리 }], 끝남: [글] } */
function 표읽기(글) {
  const 줄들 = [], 끝남 = [];
  let 끝칸 = false;
  for (const l of String(글 || '').split(/\r?\n/)) {
    if (/^## /.test(l)) 끝칸 = /끝난 일/.test(l);
    else if (끝칸 && l.startsWith('- ')) 끝남.push(l.slice(2));
    else if (/^\| \d{4}-\d{2}-\d{2} \d{2}:\d{2} \|/.test(l)) {
      const [때, 누가, 무엇, 곳, 자리] = l.split('|').slice(1, 6).map((x) => x.trim());
      줄들.push({ 때, 누가, 무엇, 곳: 곳.split(',').map((x) => x.trim()).filter(Boolean), 자리 });
    }
  }
  return { 줄들, 끝남 };
}
function 표쓰기({ 줄들, 끝남 }) {
  return `${머리글}
## 맡은 일

| 맡은 때 | 누가 | 무엇을 | 고치는 곳 | 가지 |
${칸막이}
${줄들.map((x) => `| ${[x.때, x.누가, x.무엇, x.곳.join(', '), x.자리].map(칸글).join(' | ')} |\n`).join('')}
## 최근에 끝난 일

${끝남.slice(0, 끝난줄수).map((l) => `- ${칸글(l)}\n`).join('')}`;
}

// ── 겹침 ────────────────────────────────────────────────────────────────────

const 흔한말 = new Set(('고치 고침 수정 만들 추가 정리 개선 작업 기능 화면 시험 문서 새로 위한 관련 그리고 하기 전체 일부 다시 적용 반영 확인 점검 '
  + '앱 쪽 판 글 일 첫 새 더 안 못 그 이 저 등 및 뒤 앞 위 중 내 남 한 두 세 네 것 수 줄 곳 때 번 개 건 전 후 다 또 꼭 잘 각 맨 할 될 된 본').split(' '));
/** 하는 일의 뜻이 담긴 낱말만. 조사와 「고치기 · 만들기」 같은 흔한 말은 뺀다. 「강의 · 회의」가 잘리지 않게 두 글자 말에서는 을, 를, 은, 는만 뗀다. */
function 낱말들(글) {
  const 나옴 = new Set();
  for (const w of String(글).toLowerCase().match(/[a-z0-9]{2,}|[가-힣]+/g) || []) {
    const 몸 = !/[가-힣]/.test(w) ? w : w.length > 2 ? w.replace(/(?:에서는|에서|으로|부터|까지|하기|하고|하는|들을|들이|을|를|이|가|은|는|의|에|로|와|과|도|만|기)$/, '') : w.replace(/(?<=.)[을를은는]$/, '');
    if (!흔한말.has(몸)) 나옴.add(몸);
  }
  return 나옴;
}
/** 두 일의 낱말이 절반 넘게 같으면 비슷하다 → { 같은: [낱말], 세기: 0 아님 | 1 한 낱말뿐이라 알리기만 | 2 둘 이상이라 같은 일로 본다 } */
function 비슷함(내말, 남말) {
  const 같은 = [...내말].filter((w) => 남말.has(w));
  return { 같은, 세기: 같은.length && 같은.length * 2 >= Math.min(내말.size, 남말.size) ? Math.min(같은.length, 2) : 0 };
}
/** 저장소 뿌리에서 잰 경로로 다듬는다. 같은 파일을 tools/a.js와 tools/./a.js로 달리 적어도 겹침을 본다. */
const 경로다듬기 = (p) => path.posix.normalize(String(p).trim().replace(/\\/g, '/').replace(/\/\*+$/, '')).replace(/\/+$/, '');
const 곳겹침 = (a, b) => a === b || a.startsWith(`${b}/`) || b.startsWith(`${a}/`);

const 모르는자리 = '공용 작업본'; // 세션 표시가 없는 공용 작업본. 여기 적힌 줄은 서로 다른 사람의 것일 수 있다
const 같은자리 = (a, b) => a === b && a !== 모르는자리;
/** 줄의 이름. 표가 바뀌어도 그대로라, 번호와 달리 다른 줄을 가리키게 되지 않는다. */
const 줄이름 = (x) => crypto.createHash('sha256').update([x.때, x.누가, x.무엇, x.곳.join(', '), x.자리].map(칸글).join('\0')).digest('hex').slice(0, 4);

/** 새 일이 표의 어느 줄과 겹치나 → [{ 줄, 까닭 }]. 같은 자리(이 가지)의 줄과 하루 지난 줄은 뺀다. */
function 겹침(새, 줄들, 지금 = Date.now()) {
  const 내말 = 낱말들(새.무엇), 나옴 = [];
  for (const 줄 of 줄들) {
    if (같은자리(줄.자리, 새.자리) || 지금 - 때읽기(줄.때) > 하루) continue;
    const 곳 = 새.곳.filter((a) => 줄.곳.some((b) => 곳겹침(경로다듬기(a), 경로다듬기(b))));
    if (곳.length) { 나옴.push({ 줄, 까닭: `고치는 곳이 같다: ${곳.join(', ')}` }); continue; }
    const { 같은, 세기 } = 비슷함(내말, 낱말들(줄.무엇));
    if (세기 === 2) 나옴.push({ 줄, 까닭: `하는 일이 비슷하다: ${같은.join(', ')}` });
  }
  return 나옴;
}

// ── 원격 ────────────────────────────────────────────────────────────────────

/**
 * 표를 받는다 → { 앞: 커밋|null, 표 }. 여러 세션이 동시에 받아도 안 부딪히게 저마다 다른 임시 이름으로 받고 지운다. --refmap=이 없으면 git이
 * 함께 쓰는 origin/work-board까지 덤으로 고치려다 그 참조에서 부딪힌다(12-25). 판도면 본선을 같은 번에 받아 그 커밋도 준다(본선).
 */
function 받기(root, { 판도 = false } = {}) {
  const 임시 = `refs/synk/work-board-${process.pid}`, 본선 = `${임시}-master`;
  const r = git(root, ['fetch', '-q', '--no-tags', '--no-write-fetch-head', '--refmap=', 'origin', `+refs/heads/${가지}:${임시}`, ...(판도 ? [`+refs/heads/master:${본선}`] : [])], { 허용: null });
  if (r.끝 !== 0) {
    if (/couldn't find remote ref/i.test(r.오류)) return 판도 ? 받기(root) : { 앞: null, 표: { 줄들: [], 끝남: [] } };
    throw new 멈춤(`작업표를 못 받았다: ${r.오류.trim().split('\n').at(-1)}`);
  }
  const [앞, 본선커밋 = null] = git(root, ['rev-parse', 임시, ...(판도 ? [본선] : [])]).글.split('\n');
  const 글 = git(root, ['show', `${앞}:${파일}`]).글;
  git(root, ['update-ref', '--stdin'], { input: `delete ${임시}\n${판도 ? `delete ${본선}\n` : ''}`, 허용: null });
  return { 앞, 표: 표읽기(글), 본선: 본선커밋 };
}

/** 고치기(표) → 새 표나 null(쓰지 않음). 그사이 다른 세션이 적었으면 새 표를 받아 다시 고친다. */
function 고쳐쓰기(root, 말, 고치기) {
  for (let i = 0; i < 6; i++) {
    const { 앞, 표 } = 받기(root);
    const 새 = 고치기(표);
    if (!새) return null;
    const blob = git(root, ['hash-object', '-w', '--stdin'], { input: 표쓰기(새) }).글;
    const 인덱스 = path.join(os.tmpdir(), `synk-work-board-${process.pid}-${i}.idx`);
    let tree;
    try {
      git(root, ['update-index', '--add', '--cacheinfo', `100644,${blob},${파일}`], { env: { GIT_INDEX_FILE: 인덱스 } });
      tree = git(root, ['write-tree'], { env: { GIT_INDEX_FILE: 인덱스 } }).글;
    } finally { fs.rmSync(인덱스, { force: true }); }
    const 커밋 = git(root, ['commit-tree', tree, ...(앞 ? ['-p', 앞] : []), '-m', 말]).글;
    const r = git(root, ['push', '-q', 'origin', `${커밋}:refs/heads/${가지}`], { 허용: null });
    if (r.끝 === 0) return 새;
    if (!/rejected|fetch first|non-fast-forward|cannot lock|incorrect old value/i.test(r.오류)) throw new 멈춤(`작업표를 못 적었다: ${r.오류.trim().split('\n').at(-1)}`);
  }
  throw new 멈춤('다른 세션이 계속 적고 있어 여섯 번 안에 못 적었다. 다시 한다');
}

/** 겹치는 줄이 없을 때만 새 줄을 적는다 → { 됨, 걸린: [{ 줄, 까닭 }], 비슷: [글] }. 같은 가지에서 다시 맡으면 새 줄로 바꾼다.
 *  표를 본 뒤 다른 세션이 먼저 적었으면 고쳐쓰기가 새 표로 이 판단을 다시 하므로, 둘이 함께 맡아도 한 줄만 남는다. */
function 맡기(root, 새, { 겹쳐도 = false, 쓰기 = 고쳐쓰기 } = {}) {
  let 걸린 = [], 비슷 = [];
  const 됨 = 쓰기(root, `맡음: ${새.누가} ${새.무엇}`, (표) => {
    걸린 = 겹쳐도 ? [] : 겹침(새, 표.줄들);
    const 내말 = 낱말들(새.무엇), 볼까 = (글) => 비슷함(내말, 낱말들(글)).세기 > 0;
    비슷 = [
      ...표.줄들.filter((x) => !같은자리(x.자리, 새.자리) && 볼까(x.무엇)).map((x) => `지금 하고 있는 비슷한 일이 있다. 같은 것인지 본다: ${한줄(x)}`),
      ...표.끝남.filter((l) => 볼까(l.replace(/^\S+ \S+ [^:]*: /, ''))).map((l) => `비슷한 일이 최근에 끝났다. 먼저 본다: ${l}`),
    ];
    return 걸린.length ? null : { ...표, 줄들: [...표.줄들.filter((x) => !같은자리(x.자리, 새.자리)), 새] };
  });
  return { 됨: Boolean(됨), 걸린, 비슷 };
}

/** 줄을 끝난 일로 옮긴다 → { 뺀: [줄], 여럿: [줄] }. 말이 없으면 이 자리의 줄, 있으면 줄 이름이나 하는 일의 낱말로 고른다.
 *  처음 고른 줄만 뺀다. 적는 사이 다른 세션이 표를 고쳐도 다른 줄을 고르지 않는다. */
function 놓기(root, 말, 자리, { 쓰기 = 고쳐쓰기 } = {}) {
  let 고른 = null, 뺀 = [];
  쓰기(root, '놓음', (표) => {
    고른 ??= (() => {
      const 이름맞음 = 표.줄들.filter((x) => 줄이름(x) === 말);
      return 말 ? (이름맞음.length ? 이름맞음 : 표.줄들.filter((x) => x.무엇.includes(말))) : 표.줄들.filter((x) => x.자리 === 자리);
    })();
    if (!고른.length || 고른.length > 1 || (!말 && 자리 === 모르는자리)) return null;
    뺀 = 표.줄들.filter((x) => 줄이름(x) === 줄이름(고른[0]));
    if (!뺀.length) return null;
    const 때 = 때글(new Date()).slice(5);
    return { 줄들: 표.줄들.filter((x) => !뺀.includes(x)), 끝남: [...뺀.map((x) => `${때} ${x.누가}: ${x.무엇}${x.곳.length ? ` (${x.곳.join(', ')})` : ''}`), ...표.끝남] };
  });
  return { 뺀, 여럿: 뺀.length ? [] : 고른 };
}

/** 고친 곳을 맡고 있는 남의 줄 → 알림 글. 올리기 도구(문지기, 바로올리기)가 부른다. 막지 않고, 표를 못 읽으면 지나간다. */
function 알림(root, 경로들) {
  if (!경로들.length) return [];
  try {
    return 겹침({ 무엇: '', 곳: 경로들, 자리: 내자리(root) }, 받기(root).표.줄들)
      .map(({ 줄 }) => `작업표에서 ${줄.누가}가 같은 곳을 맡고 있다: ${줄.무엇} (${줄.자리}). 같은 기능이면 하나로 모은다`);
  } catch { return []; }
}

// ── 명령줄 ──────────────────────────────────────────────────────────────────

function 나는(env = process.env) {
  if (env.CLAUDECODE) return 'Claude';
  const 있나 = (앞) => Object.keys(env).some((k) => k.startsWith(앞));
  if (있나('GEMINI_CLI') || 있나('ANTIGRAVITY')) return 'Gemini';
  if (있나('CODEX_')) return 'GPT';
  return null;
}
function 내자리(root, env = process.env) {
  const 이름 = git(root, ['symbolic-ref', '-q', '--short', 'HEAD'], { 허용: null }).글 || path.basename(root);
  if (이름 !== 'master') return 이름;
  const 세션 = env.CLAUDE_CODE_SESSION_ID || env.CODEX_THREAD_ID || env.CODEX_SESSION_ID || '';
  return 세션 ? `${모르는자리} ${세션.slice(-12)}` : 모르는자리; // 세션 번호의 앞쪽은 시각이라 같은 때 켠 세션끼리 같을 수 있다
}
const 한줄 = (x, 지금 = Date.now()) => `[${줄이름(x)}] ${x.때.slice(5)} ${x.누가} · ${x.무엇}${x.곳.length ? ` (${x.곳.join(', ')})` : ''} · ${x.자리}${지금 - 때읽기(x.때) > 하루 ? ' · 오래됨' : ''}`;

/** 방금 받은 본선 커밋의 오리진 판에서 만드는중 · 검수중인 장. 못 읽으면 null. 따로 띄우고 다시 받으면 붐비는 PC에서 1분이 넘어 여기서 바로 읽는다(12-25). */
function 판의일(root, 본선) {
  try {
    const 판 = 본선 && require('./오리진판.js').원격판읽기({ 저장소: root, 원격커밋: 본선 });
    return 판 ? 판.장들.filter((x) => ['만드는중', '검수중'].includes(x.머리.상태)).map((x) => `${x.id} · ${x.제목 || ''}`) : null;
  } catch { return null; }
}

const 쓰는법 = '쓰는 법: node tools/작업표.js [보기] | 맡기 "<무엇을>" [--곳 <경로,경로>] [--누가 <이름>] [--함께 "<까닭>"] | 놓기 [<줄 앞의 네 글자나 낱말>]';
function 인자읽기(argv) {
  const o = { 명령: argv[0] || '보기', 말: [], 곳: [] };
  if (!['보기', '맡기', '놓기'].includes(o.명령)) throw new 멈춤(쓰는법, 2);
  for (let i = 1; i < argv.length; i++) {
    const a = argv[i];
    if (o.명령 === '맡기' && ['--곳', '--누가', '--함께'].includes(a)) {
      const v = argv[++i];
      if (!v || v.startsWith('--')) throw new 멈춤(`${a} 뒤에 값을 준다`, 2);
      if (a !== '--곳') { o[a.slice(2)] = v; continue; }
      const 곳들 = v.split(',').filter((x) => x.trim()).map(경로다듬기), 밖 = 곳들.find((p) => p === '.' || /^(?:\.\.(?:\/|$)|\/|[A-Za-z]:)/.test(p));
      if (밖) throw new 멈춤(`--곳에는 저장소 안의 폴더나 파일을 뿌리에서 잰 경로로 준다: ${밖}`, 2);
      o.곳.push(...곳들);
    } else if (a.startsWith('-') || o.명령 === '보기') throw new 멈춤(`${o.명령}에 쓰지 않는 인자다: ${a}\n${쓰는법}`, 2);
    else o.말.push(a);
  }
  return o;
}

function main(argv = process.argv.slice(2)) {
  const o = 인자읽기(argv);
  const root = git(process.cwd(), ['rev-parse', '--show-toplevel']).글;
  if (o.명령 === '보기') {
    const { 표, 본선 } = 받기(root, { 판도: true }), 판 = 판의일(root, 본선);
    console.log(표.줄들.length ? `맡은 일 ${표.줄들.length}개` : '맡은 일이 없다');
    for (const x of 표.줄들) console.log(`  ${한줄(x)}`);
    if (판 === null) console.log('오리진 판은 읽지 못했다. node tools/오리진판.js 보기 --원격으로 따로 본다');
    else if (판.length) { console.log(`오리진 판에서 만드는 중 ${판.length}개`); for (const x of 판) console.log(`  - ${x}`); }
    if (표.끝남.length) { console.log('최근에 끝난 일'); for (const x of 표.끝남.slice(0, 8)) console.log(`  - ${x}`); }
    return 0;
  }
  const 자리 = 내자리(root);
  if (o.명령 === '맡기') {
    const 무엇 = o.말.join(' ').trim(), 누가 = o.누가 || 나는();
    if (!무엇) throw new 멈춤('무엇을 맡는지 적는다: node tools/작업표.js 맡기 "<무엇을>" --곳 <경로>', 2);
    if (!누가) throw new 멈춤('누가 맡는지 --누가 GPT처럼 적는다', 2);
    const 새 = { 때: 때글(new Date()), 누가, 무엇: o.함께 ? `${무엇} (함께: ${o.함께})` : 무엇, 곳: o.곳, 자리 };
    const { 됨, 걸린, 비슷 } = 맡기(root, 새, { 겹쳐도: Boolean(o.함께) });
    if (!됨) {
      console.log('겹치는 일이 있어 적지 않았다');
      for (const x of 걸린) console.log(`  ${한줄(x.줄)}\n    → ${x.까닭}`);
      console.log('같은 기능이면 만들지 않고 그쪽에 잇는다. 정말 다른 일이거나 나눠 맡기로 했으면 --함께 "<까닭>"을 붙인다');
      return 3;
    }
    console.log(`적었다: ${한줄(새)}`);
    for (const x of 비슷.slice(0, 4)) console.log(`  ${x}`);
    return 0;
  }
  const 말 = o.말.join(' ').trim(), { 뺀, 여럿 } = 놓기(root, 말, 자리);
  for (const x of 뺀) console.log(`놓았다: ${한줄(x)}`);
  if (뺀.length) return 0;
  console.log(여럿.length ? `어느 줄인지 정해 준다. 줄 앞의 네 글자를 쓴다: node tools/작업표.js 놓기 <네 글자>\n${여럿.map((x) => `  ${한줄(x)}`).join('\n')}` : `놓을 줄이 없다${말 ? '' : `(${자리})`}`);
  return 여럿.length ? 2 : 0;
}

module.exports = { 표읽기, 표쓰기, 낱말들, 비슷함, 겹침, 때글, 때읽기, 나는, 내자리, 인자읽기, 받기, 고쳐쓰기, 맡기, 놓기, 줄이름, 알림, main };

if (require.main === module) { try { process.exitCode = main(); } catch (e) { console.error(e instanceof 멈춤 ? e.message : e.stack || e.message); process.exitCode = e.코드 || 1; } }
