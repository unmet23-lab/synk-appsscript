#!/usr/bin/env node
'use strict';
/**
 * Node `tools/현장주입.js 훅`과 Rust `synk-field-cards-hook.exe`의 100% 일치 시험.
 *
 *   node tools/field-cards-hook/parity.cjs [--exe <경로>] [--자세히]
 *
 * 1부(대량 대조): 문맥규칙 원문, 문맥추론, Date.parse, localeCompare, 세션 파일 이름, 한줄모양을 JS 원본 함수와 수천 건 대조한다.
 * 2부(프로세스 시나리오): 같은 stdin · 환경 · 시계로 두 엔진을 따로 돌려 stdout · 끝 코드 · 상태 파일 · 기록.jsonl(ms 제외)을 비교한다.
 * 3부(상호 운용 · 동시 실행): Node가 쓴 상태를 Rust가 읽고 그 반대도 보며, 같은 세션에 4종류 명령 × 2개를 동시에 돌려 카드 유실과 중복 주입이 없는지 본다.
 * Node 쪽 시계는 node-clock.cjs(-r 미리 읽기)로 Rust와 같은 SYNK_FIELD_CARDS_NOW_MS · SYNK_FIELD_CARDS_TODAY를 쓴다.
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync, spawn } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..', '..');
const NODE_HOOK = path.join(ROOT, 'tools', '현장주입.js');
const CLOCK = path.join(__dirname, 'node-clock.cjs');
const argv = process.argv.slice(2);
const exeArg = argv.indexOf('--exe');
if (exeArg >= 0 && !argv[exeArg + 1]) {
  console.error('--exe 뒤에 실행 파일 경로가 필요합니다.');
  process.exit(1);
}
const exeOpt = exeArg >= 0 ? argv[exeArg + 1] : '';
// --exe를 주면 Cargo를 띄우지 않는다. 없을 때만 Cargo에게 산출물을 묻는다.
const EXE = path.resolve(exeOpt || require('./install.cjs').기본산출물());
const VERBOSE = argv.includes('--자세히');
const { 문맥추론, MARK } = require(NODE_HOOK);

if (!fs.existsSync(EXE)) {
  console.error(`Rust 실행 파일이 없습니다: ${EXE}\n먼저 cargo build --release --locked --manifest-path tools/field-cards-hook/Cargo.toml`);
  process.exit(1);
}

let pass = 0;
const fails = [];
function check(name, ok, detail) {
  if (ok) { pass += 1; if (VERBOSE) console.log(`  통과 ${name}`); }
  else { fails.push(name); console.log(`  실패 ${name}${detail ? `\n${detail}` : ''}`); }
}
const canon = (v) => JSON.stringify(sortKeys(v));
function sortKeys(v) {
  if (Array.isArray(v)) return v.map(sortKeys);
  if (v && typeof v === 'object') return Object.fromEntries(Object.keys(v).sort().map((k) => [k, sortKeys(v[k])]));
  return v;
}
function rustBatch(kind, items) {
  const r = spawnSync(EXE, ['--selftest', kind], { input: JSON.stringify(items), encoding: 'utf8', maxBuffer: 1 << 28 });
  return JSON.parse(r.stdout);
}

// 결정적 난수(재현 가능)
let seed = 20261204;
const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x80000000; };
const pick = (a) => a[Math.floor(rnd() * a.length)];

// ── 1부: 대량 대조 ──────────────────────────────────────────────────────
console.log('1부: 규칙 원문 · 추론 · 날짜 · 정렬 · 이름 대량 대조');

const src = fs.readFileSync(NODE_HOOK, 'utf8');
const 규칙줄 = [...src.matchAll(/^\s*\{ 식: \/(.*)\/i, (파일전용: true, )?단계: (\[.*?\]), 도구: (\[.*?\]) \},?\s*$/gm)]
  .map((m) => ({ source: m[1], 파일전용: Boolean(m[2]), 단계: JSON.parse(m[3].replace(/'/g, '"')), 도구: JSON.parse(m[4].replace(/'/g, '"')) }));
const rustRules = rustBatch('rules', []);
check(`문맥규칙 ${규칙줄.length}개 원문 · 파일전용 · 단계 · 도구가 글자 단위로 같다`, 규칙줄.length >= 40 && canon(규칙줄) === canon(rustRules),
  `JS ${규칙줄.length}개 / Rust ${rustRules.length}개`);
const jsRegs = 규칙줄.map((r) => new RegExp(r.source, 'i'));

const PROBES = [
  ['python tools/시드림그림.py x', ''], ['python -I tools/꾸러미만들기.py 편 --실행', ''], ['node tools/플로우영상.js', ''], ['omni_1.2 test', ''],
  ['ffmpeg -i a.mp4 b.mp4', ''], ['npx remotion render Film.tsx', ''], ['python tools/영상관문판.py 굽기전 편', ''], ['node tools/vfx/마감레일.mjs', ''], ['node tools/영상직시청관문.mjs', ''], ['python tools/영상관문판.py 마감 편', ''],
  ['python tools/영상관문판.py 편', ''], ['python tools/받은뒤검사.py', ''], ['node tools/낯선이시험.js', ''], ['node tools/아르곤웹.js', ''],
  ['python tools/영상묻기.py', ''], ['ego run x', ''], ['node aside-chain.cjs', ''], ['node tools/돌림표.js', ''], ['node tools/작업실예약.js', ''],
  ['node tools/sns-발행.js', ''], ['node tools/게시성과.js', ''], ['open https://mail.google.com', ''], ['node tools/카본조사.js deep research', ''],
  ['open https://claude.ai/new', ''], ['dreamina-canvas open', ''], ['', 'C:\\repo\\tools\\공개.js'], ['node tools/공개.js --검수없이 "x"', ''],
  ['node deploy-security-check.js --push', ''], ['clasp push', ''], ['node .tmp/company-release-light/올리기.cjs --실행', ''],
  ['node desktop/tools/native-smoke.cjs', ''], ['node tools/바로올리기.js a -m x --실행', ''], ['git push origin master', ''], ['git worktree add ../x', ''],
  ['node tools/검수묶음.mjs', ''], ['codex exec "hi"', ''], ['agy -p hi', ''], ['node tools/그록호출.js', ''], ['pwsh -c x', ''], ['node --test tests/x.js', ''],
  ['npx playwright test', ''], ['yt-dlp https://y', ''], ['node 수요스캔/릴스.js', ''], ['node 수집/돌리기.js', ''], ['node tools/공모찾기.js', ''],
  ['curl https://itunes.apple.com/rss/customerreviews', ''],
  ['영상ffmpeg처리', ''], ['GIT PUSH', ''], ['FFMPEG -i', ''], ['node x/train.cjs', ''], ['', 'D:/a/Code.js'], ['', 'tools\\lib\\검수증명.mjs'],
  ['ego-browser', ''], ['taskSpace (', ''], ['MSYS_NO_PATHCONV=1 x', ''], ['ſeedream', ''], ['tas\u212Akill', ''], ['git\u0085push', ''], ['git\uFEFFpush', ''],
  ['영상관문판\r마감', ''], ['영상관문판 x 마감', ''], ['desktop\\installer\\x', ''], ['account/dist/platform.js', ''], ['수요스캔\\스캔.js', ''],
];
const TOKENS = [...new Set([...규칙줄.flatMap((r) => [...r.도구, ...r.단계]), 'git push', 'git  commit', 'git\tstash', 'ego run', 'ego  eval', 'node --test',
  'omni 1.2', 'omni_1.2', 'omni-1.2', 'deep research', 'deep_research', '영상관문판 굽기전', '영상관문판\n마감', '영상관문판\r굽기전', 'Code.js', '/Code.js',
  '\\엔진_synkbrief.js', 'train.cjs', 'x-train.cjs', '_train.cjs', 'desktop\\src', 'desktop/installer', 'tools/공개.js', 'tools\\lib\\검수증명.mjs',
  'codex.exe', 'agy.exe', 'grok.exe', 'pwsh.exe', 'powershell.exe', 'CODEX_HOME', 'mail.google.com', 'gemini.google.com', 'cosmos.so', 'sec.gov',
  'ffprobe', 'electron', 'aside', 'gmail', 'clasp', 'worktree', 'npx', 'taskkill', 'workspace/server.mjs', 'rearm-ops', '준비.json', 'th-post'])];
const SEPS = ['', ' ', '/', '\\', '가', '_', '-', '\n', '\r', '\t', '\u3000', '\u0085', '\uFEFF', 'x', '1', '.', 'ſ', '\u212A', '\u2028'];
const flipCase = (s) => [...s].map((c) => (rnd() < 0.3 ? (c === c.toLowerCase() ? c.toUpperCase() : c.toLowerCase()) : c)).join('');
const fuzz = [...PROBES];
for (let i = 0; i < 4000; i++) {
  const n = 1 + Math.floor(rnd() * 3);
  let s = pick(SEPS);
  for (let k = 0; k < n; k++) {
    let t = pick(TOKENS);
    if (rnd() < 0.3) t = flipCase(t);
    if (rnd() < 0.15) { const cut = Math.floor(rnd() * t.length); t = t.slice(0, cut) + pick(SEPS) + t.slice(cut); }
    s += t + pick(SEPS);
  }
  const r = rnd();
  fuzz.push(r < 0.55 ? [s, ''] : r < 0.85 ? ['', s] : [s, pick(TOKENS)]);
}
const rustInfer = rustBatch('infer', fuzz);
let inferBad = 0; let firstBad = '';
fuzz.forEach(([c, f], i) => {
  const want = 문맥추론(c, f);
  if (canon(want) !== canon(rustInfer[i])) { inferBad += 1; if (!firstBad) firstBad = `    입력 ${JSON.stringify([c, f])}\n    JS ${JSON.stringify(want)}\n    Rust ${JSON.stringify(rustInfer[i])}`; }
});
check(`문맥추론 ${fuzz.length}건(규칙별 탐침 + 무작위 대소문자 · 한글 인접 · 구분자 · 유니코드 공백)이 모두 같다`, inferBad === 0, firstBad);
const hit = jsRegs.map((re, i) => fuzz.some(([c, f]) => { const 전체 = [c, f].filter(Boolean).join('\n'); const 대상 = 규칙줄[i].파일전용 ? f : 전체; return 대상 && re.test(대상); }));
const PROBE_HIT = jsRegs.map((re, i) => PROBES.some(([c, f]) => { const 전체 = [c, f].filter(Boolean).join('\n'); const 대상 = 규칙줄[i].파일전용 ? f : 전체; return 대상 && re.test(대상); }));
check(`문맥규칙 ${규칙줄.length}개 전수가 탐침에서 한 번 이상 걸렸다`, hit.every(Boolean) && PROBE_HIT.every(Boolean),
  `안 걸린 규칙: ${규칙줄.filter((_, i) => !PROBE_HIT[i]).map((r) => r.source).join(' | ')}`);

const pad = (n, w) => String(n).padStart(w, '0');
const dates = ['2026-12-01T10:10:00Z', '2026-12-01T10:10:00.1234Z', '2026-12-01T10:10Z', '2026-12-01T10:10:00+09:00', '2026-12-01T10:10:00+0900', '2026-12-01',
  '2026-12', '2026', '+002026-12-01T00:00:00Z', '-000000-01-01T00:00:00Z', '2026-02-30T00:00:00Z', '2026-12-01T24:00:00Z', '2026-12-01T24:00:01Z',
  '2026-12-01t10:10:00z', '2026-12-01T10:10:60Z', '2026-13-01', '2026-12-01T10Z', '2026-12-01 10:10:00Z', ' 2026-12-01T10:10:00Z', '2026-12-00',
  '2026-12-01T10:10:00.5+09:30', '', 'abc', '2026-12-01T10:10:00.Z', '2026-12-01T10:10:00Zx', '2026-12-01T10:10:00+24:00', '1969-12-31T23:59:59.999Z'];
for (let i = 0; i < 1500; i++) {
  // ISO 꼴만 만든다(V8의 옛 꼴 해석기로 넘어가는 비표준 문자열은 README의 「다른 점」에 적었다).
  let s = `${pad(1950 + Math.floor(rnd() * 150), 4)}`;
  const full = rnd() < 0.8;
  if (full) s += `-${pad(Math.floor(rnd() * 14), 2)}-${pad(Math.floor(rnd() * 33), 2)}`;
  else if (rnd() < 0.5) s += `-${pad(Math.floor(rnd() * 14), 2)}`;
  if (full && rnd() < 0.8) {
    s += `${pick(['T', 'T', 't'])}${pad(Math.floor(rnd() * 26), 2)}:${pad(Math.floor(rnd() * 61), 2)}`;
    if (rnd() < 0.8) s += `:${pad(Math.floor(rnd() * 61), 2)}`;
    if (rnd() < 0.4) s += `.${String(Math.floor(rnd() * 100000)).slice(0, 1 + Math.floor(rnd() * 5))}`;
    s += pick(['Z', 'Z', 'z', '+09:00', '-05:30', '+0130', '-23:59']);
  }
  dates.push(s);
}
const rustDates = rustBatch('date', dates);
let dateBad = 0; let dateFirst = '';
dates.forEach((s, i) => { const js = Date.parse(s); const want = Number.isFinite(js) ? js : null; if (want !== rustDates[i]) { dateBad += 1; if (dateBad <= 8) dateFirst += `    ${JSON.stringify(s)} JS ${want} Rust ${rustDates[i]}
`; } });
check(`Date.parse(ISO · 오프셋 꼴) ${dates.length}건이 같다`, dateBad === 0, dateFirst);

const ALPHA = 'Aa-_0Z9z. bB1';
const pairs = [];
for (let i = 0; i < 3000; i++) {
  const mk = () => Array.from({ length: 1 + Math.floor(rnd() * 6) }, () => pick([...ALPHA])).join('');
  pairs.push([mk(), mk()]);
}
const ids = [];
for (const f of fs.readdirSync(path.join(ROOT, 'docs', '현장카드')).filter((x) => x.endsWith('.json'))) {
  try { for (const c of JSON.parse(fs.readFileSync(path.join(ROOT, 'docs', '현장카드', f), 'utf8').replace(/^\uFEFF/, '')).카드 || []) ids.push(String(c.id)); } catch { /* */ }
}
for (const a of ids) for (const b of ids) pairs.push([a, b]);
const rustColl = rustBatch('collate', pairs);
let collBad = 0; let collFirst = '';
pairs.forEach(([a, b], i) => { const want = Math.sign(a.localeCompare(b)); if (want !== rustColl[i]) { collBad += 1; if (!collFirst) collFirst = `    ${JSON.stringify([a, b])} JS ${want} Rust ${rustColl[i]}`; } });
check(`localeCompare ${pairs.length}건(실제 카드 id ${ids.length}개 전수 쌍 포함)이 같다`, collBad === 0, collFirst);

const sess = ['sess-001', '', null, 12, 'a b/c\\d', '가나다', '😀x', 'x'.repeat(200), '.._--', ['a', 'b'], true, { a: 1 }];
const jsSess = (s) => `${String(s || 'default').replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 80)}.json`;
check('세션 상태 파일 이름(UTF-16 단위 치환 · 80자)이 같다', canon(sess.map(jsSess)) === canon(rustBatch('session', sess)));
const lineCards = [{ id: 'A', 제목: 't', 행동: 'x' }, { id: 1, 제목: null }, { id: ['a', null, 2], 제목: { a: 1 }, 행동: true }, { 제목: 1e21, 행동: 1.5e-7 }];
const jsLine = (c) => `- [${c.id}] ${c.제목} → ${c.행동}`;
check('한줄모양(String 변환 · undefined · 배열 · 지수 표기)이 같다', canon(lineCards.map(jsLine)) === canon(rustBatch('line', lineCards)));

// ── 2부: 프로세스 시나리오 ───────────────────────────────────────────────
console.log('2부: 훅 프로세스 시나리오');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'field-cards-parity-'));
const T0 = 1_796_119_800_000; // 2026-12-01T10:10:00Z

function baseEnv(extra = {}) {
  const env = { ...process.env };
  for (const k of Object.keys(env)) if (k.toUpperCase().startsWith('SYNK_FIELD_CARDS')) delete env[k];
  delete env.NODE_TEST_CONTEXT;
  return { ...env, ...extra };
}
function runEngine(engine, input, env) {
  const opts = { input, env, encoding: 'utf8', windowsHide: true };
  const r = engine === 'node'
    ? spawnSync(process.execPath, ['-r', CLOCK, NODE_HOOK, '훅'], opts)
    : spawnSync(EXE, [], opts);
  return { status: r.status, stdout: r.stdout };
}
function snapshot(dir) {
  const out = {};
  if (!fs.existsSync(dir)) return out;
  for (const f of fs.readdirSync(dir).sort()) {
    const p = path.join(dir, f);
    // `.lock`은 Rust 판이 OS 잠금을 거는 빈 파일이라(지우지 않고 다시 씀) 상태 비교에서 뺀다.
    if (!fs.statSync(p).isFile() || f.endsWith('.tmp') || f.endsWith('.lock') || f.startsWith('transcript')) continue;
    const t = fs.readFileSync(p, 'utf8');
    if (f === '기록.jsonl') out[f] = t.split('\n').filter(Boolean).map((l) => { const o = JSON.parse(l); delete o.ms; return o; });
    else { try { out[f] = sortKeys(JSON.parse(t)); } catch { out[f] = `RAW:${t}`; } }
  }
  return out;
}

// 시험 저장소(fixture)
function writeJson(p, v, bom = false) { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, (bom ? '\uFEFF' : '') + JSON.stringify(v, null, 2)); }
const card = (id, o = {}) => ({ id, 단계: ['편집'], 도구: ['ffmpeg'], 스택: 's1', 상태: '활성', 중요도: '보통', 확인일: '2026-11-25', 제목: `제목 ${id}`, 행동: `행동 ${id}`, ...o });
const FX = path.join(TMP, 'fx');
writeJson(path.join(FX, 'docs', '현장카드', '영상.json'), {
  기본유통일: 30, 활성스택: { a: 's1', b: 's2' }, 은퇴스택: ['old'],
  카드: [
    card('V-B'), card('V-A'), card('V-C', { 확인일: '2026-11-30' }), card('V-HIGH', { 중요도: '높음', 확인일: '2026-11-01' }),
    card('V-OLD', { 스택: 'old' }), card('V-NOSTACK', { 스택: '  ' }), card('V-OTHER', { 스택: 's9' }), card('V-EXP', { 확인일: '2026-10-01' }),
    card('V-EXP-OWN', { 확인일: '2026-10-01', 유통일: 90 }), card('V-PROMO', { 상태: '코드승격' }), card('V-BADDATE', { 확인일: '2026/11/25' }),
    card('V-SND', { 도구: [], 단계: ['소리'] }), card('V-LONG', { 단계: ['자막'], 도구: ['remotion'], 행동: '가'.repeat(1490) }),
    card('V-LONG2', { 단계: ['자막'], 도구: ['remotion'], 확인일: '2026-11-29', 행동: '나'.repeat(700) }),
    card('V-LONG3', { 단계: ['자막'], 도구: ['remotion'], 확인일: '2026-11-28', 행동: '😀'.repeat(400) }),
    card('V-LONG4', { 단계: ['자막'], 도구: ['remotion'], 확인일: '2026-11-27', 행동: 'x'.repeat(200) }),
  ],
}, true);
writeJson(path.join(FX, 'docs', '현장카드', '후보.json'), { 카드: [card('CAND-1', { 중요도: '높음' })] });
writeJson(path.join(FX, 'docs', '현장카드', '운영.json'), { 카드: [card('O-GIT', { 단계: ['git'], 도구: ['git'], 스택: 'g' })] });
fs.writeFileSync(path.join(FX, 'docs', '현장카드', '깨짐.json'), '{ "카드": [');
fs.writeFileSync(path.join(FX, 'docs', '현장카드', 'README.md'), '#');
// null 원장이 하나라도 있으면 JS는 TypeError로 조용히 끝난다.
const FXNULL = path.join(TMP, 'fxnull');
writeJson(path.join(FXNULL, 'docs', '현장카드', 'a.json'), { 카드: [card('N-1')] });
fs.writeFileSync(path.join(FXNULL, 'docs', '현장카드', 'b.json'), 'null');
// 워크트리: 공용 저장소(.git 폴더 + 원장) + .git 파일 포인터 + commondir
const SHARED = path.join(TMP, 'shared');
const WTGIT = path.join(SHARED, '.git', 'worktrees', 'w1');
fs.mkdirSync(WTGIT, { recursive: true });
fs.writeFileSync(path.join(WTGIT, 'commondir'), '../..\n');
writeJson(path.join(SHARED, 'docs', '현장카드', '영상.json'), { 카드: [card('W-1', { 스택: 'x' })] });
const WT = path.join(TMP, 'w1');
fs.mkdirSync(path.join(WT, 'sub', 'deep'), { recursive: true });
fs.writeFileSync(path.join(WT, '.git'), `gitdir: ${WTGIT.replace(/\\/g, '/')}\n`);
const PLAIN = path.join(TMP, 'plain');
fs.mkdirSync(path.join(PLAIN, '.git'), { recursive: true });

const bash = (command, o = {}) => ({ hook_event_name: 'PreToolUse', session_id: o.session ?? 'sess', cwd: o.cwd ?? ROOT, transcript_path: o.transcript, tool_name: 'Bash', tool_input: { command } });
const write = (tool, file, o = {}) => ({ session_id: o.session ?? 'sess', cwd: o.cwd ?? ROOT, tool_name: tool, tool_input: o.pathKey ? { path: file } : { file_path: file } });

/** 시나리오: steps = [{ input(ctx) | raw, now, today?, env?, engine?(비교 엔진 대신 강제), before?(ctx) }] */
const scenarios = [];
const S = (name, steps, o = {}) => scenarios.push({ name, steps, ...o });
S('무매칭 Bash(echo hi)', [{ input: bash('echo hi') }]);
S('지원 외 도구(Read)', [{ input: { ...bash('ffmpeg'), tool_name: 'Read', tool_input: { file_path: 'ffmpeg.txt' } } }]);
S('SYNK_FIELD_CARDS=off', [{ input: bash('ffmpeg -i a'), env: { SYNK_FIELD_CARDS: 'off' } }]);
S('깨진 stdin JSON', [{ raw: '{깨짐' }]);
S('빈 stdin', [{ raw: '' }]);
S('stdin이 배열 · null · 숫자', [{ raw: '[1]' }, { raw: 'null' }, { raw: '5' }]);
S('잘못된 UTF-8 바이트', [{ rawBytes: Buffer.concat([Buffer.from('{"tool_name":"Bash","cwd":'), Buffer.from(JSON.stringify(ROOT)), Buffer.from(',"tool_input":{"command":"ffmpeg \xff\xfe"}}', 'latin1')]) }]);
S('없는 cwd', [{ input: bash('ffmpeg -i a', { cwd: path.join(TMP, '없는', '폴더') }) }]);
S('cwd 없음 · 숫자 cwd', [{ input: { ...bash('ffmpeg'), cwd: undefined } }, { input: { ...bash('ffmpeg'), cwd: 5 } }]);
S('.git 폴더 저장소에 원장 없음', [{ input: bash('ffmpeg', { cwd: PLAIN }) }]);
S('tool_input이 문자열 · command가 숫자', [{ input: { ...bash('x'), tool_input: 'ffmpeg' } }, { input: { ...bash('x'), tool_input: { command: 123 } } }]);
PROBES.forEach(([c, f], i) => {
  const input = c ? bash(c, { session: `probe-${i}` }) : write(['Write', 'Edit', 'MultiEdit'][i % 3], f, { session: `probe-${i}` });
  S(`실제 원장 탐침 ${i + 1}: ${JSON.stringify(c || f).slice(0, 50)}`, [{ input }]);
});
S('Edit의 path 키 · MultiEdit 파일', [{ input: write('Edit', 'C:\\r\\tools\\공개.js', { pathKey: true }) }, { input: write('MultiEdit', 'x/desktop/src/main.js', { session: 'm2' }) }]);
S('시험 원장: 점수 · 확인일 · id 정렬, 은퇴 · 스택 누락 · 만료 · 코드승격 · 후보 제외', [{ input: bash('ffmpeg -i a.mp4 && ffmpeg x', { cwd: FX }) }]);
S('시험 원장: 1,500자(UTF-16, 이모지 포함) 상한 절단', [{ input: bash('npx remotion render', { cwd: path.join(FX, 'docs') }) }]);
S('시험 원장: 원장별 기본유통일 · 기본 45일', [{ input: bash('git push', { cwd: FX }), today: '2027-01-08' }, { input: bash('git push', { cwd: FX, session: 's2' }), today: '2027-01-10' }]);
S('기준일(TODAY) 주입으로 유통기한 경계', [{ input: bash('ffmpeg', { cwd: FX }), today: '2026-12-25' }, { input: bash('ffmpeg', { cwd: FX, session: 's3' }), today: '2026-12-26' }]);
S('null 원장이 섞이면 조용히 끝', [{ input: bash('ffmpeg', { cwd: FXNULL }) }]);
S('워크트리(.git 파일 + commondir)에서 공용 저장소 원장 발견', [{ input: bash('ffmpeg', { cwd: path.join(WT, 'sub', 'deep') }) }]);
S('30분 억제 경계(1,799,999ms 억제 → 1,800,000ms 재주입)', [
  { input: bash('ffmpeg -i a', { cwd: FX }), now: T0 },
  { input: bash('ffmpeg -i a', { cwd: FX }), now: T0 + 300_000 },
  { input: bash('ffmpeg -i a', { cwd: FX }), now: T0 + 1_799_999 },
  { input: bash('ffmpeg -i a', { cwd: FX }), now: T0 + 1_800_000 },
]);
S('일부만 새 카드(다른 명령이 겹치는 카드)', [
  { input: bash('ffmpeg -i a', { cwd: FX }), now: T0 },
  { input: bash('ffmpeg && npx remotion', { cwd: FX }), now: T0 + 60_000 },
]);
const tr = (ctx) => path.join(ctx.dir, 'transcript.jsonl');
const compactLine = (ts) => JSON.stringify({ type: 'system', subtype: 'compact_boundary', ...(ts ? { timestamp: ts } : {}) }) + '\n';
S('transcript compact_boundary 뒤 즉시 재주입', [
  { before: (ctx) => fs.writeFileSync(tr(ctx), '{"type":"user","timestamp":"2026-12-01T10:00:00Z"}\n'), input: (ctx) => bash('ffmpeg', { cwd: FX, transcript: tr(ctx) }), now: T0 },
  { input: (ctx) => bash('ffmpeg', { cwd: FX, transcript: tr(ctx) }), now: T0 + 60_000 },
  { before: (ctx) => fs.appendFileSync(tr(ctx), compactLine('2026-12-01T10:11:00.000Z')), input: (ctx) => bash('ffmpeg', { cwd: FX, transcript: tr(ctx) }), now: T0 + 120_000 },
  { input: (ctx) => bash('ffmpeg', { cwd: FX, transcript: tr(ctx) }), now: T0 + 180_000 },
]);
S('timestamp 없는 compact_boundary(1) · 깨진 줄 · CRLF', [
  { before: (ctx) => fs.writeFileSync(tr(ctx), '{broken compact_boundary\r\n' + compactLine().replace('\n', '\r\n')), input: (ctx) => bash('ffmpeg', { cwd: FX, transcript: tr(ctx) }), now: T0 },
  { input: (ctx) => bash('ffmpeg', { cwd: FX, transcript: tr(ctx) }), now: T0 + 1000 },
]);
S('2MiB보다 큰 transcript의 끝만 읽음', [
  { before: (ctx) => fs.writeFileSync(tr(ctx), compactLine('2026-12-01T10:20:00Z') + 'x'.repeat(2 * 1024 * 1024 + 10) + '\n' + compactLine('2026-12-01T10:05:00Z')), input: (ctx) => bash('ffmpeg', { cwd: FX, transcript: tr(ctx) }), now: T0 },
]);
const preState = (body) => (ctx) => { fs.mkdirSync(ctx.dir, { recursive: true }); fs.writeFileSync(path.join(ctx.dir, 'sess.json'), body); };
S('상태 파일이 깨짐', [{ before: preState('{깨짐'), input: bash('ffmpeg', { cwd: FX }) }]);
S('상태 파일이 null(조용히 끝)', [{ before: preState('null'), input: bash('ffmpeg', { cwd: FX }) }]);
S('상태 파일이 배열', [{ before: preState('[1,2]'), input: bash('ffmpeg', { cwd: FX }) }]);
S('상태 주입됨이 문자열 · 다른 키 보존', [{ before: preState('{"압축시각":5,"주입됨":"x","덤":{"a":[1,2]}}'), input: bash('ffmpeg', { cwd: FX }) }]);
S('상태 주입됨 값이 문자열 숫자', [{ before: preState(`{"압축시각":0,"주입됨":{"V-C":"${T0 - 1000}","V-A":"abc"}}`), input: bash('ffmpeg', { cwd: FX }), now: T0 }]);
S('세션 id 유니코드 · 긴 이름 · 없음 · 숫자', [
  { input: bash('ffmpeg', { cwd: FX, session: '세션/😀:1' }) },
  { input: bash('ffmpeg', { cwd: FX, session: 'y'.repeat(120) }) },
  { input: { ...bash('ffmpeg', { cwd: FX }), session_id: undefined } },
  { input: bash('ffmpeg', { cwd: FX, session: 77 }) },
]);
S('상호 운용: Node가 쓴 상태를 Rust가 읽음', [
  { input: bash('ffmpeg', { cwd: FX }), now: T0, engine: 'node' },
  { input: bash('ffmpeg', { cwd: FX }), now: T0 + 600_000 },
  { input: bash('ffmpeg', { cwd: FX }), now: T0 + 1_800_000 },
], { interop: true });
S('상호 운용: Rust가 쓴 상태를 Node가 읽음', [
  { input: bash('ffmpeg', { cwd: FX }), now: T0, engine: 'rust' },
  { input: bash('ffmpeg', { cwd: FX }), now: T0 + 600_000 },
  { input: bash('ffmpeg', { cwd: FX }), now: T0 + 1_800_000 },
], { interop: true });

for (const sc of scenarios) {
  const results = {};
  for (const engine of ['node', 'rust']) {
    const dir = path.join(TMP, 'state', `${scenarios.indexOf(sc)}-${engine}`);
    const ctx = { dir };
    fs.mkdirSync(dir, { recursive: true });
    const outs = [];
    for (const st of sc.steps) {
      if (st.before) st.before(ctx);
      const env = baseEnv({ SYNK_FIELD_CARDS_STATE: dir, SYNK_FIELD_CARDS_NOW_MS: String(st.now ?? T0), ...(st.today ? { SYNK_FIELD_CARDS_TODAY: st.today } : {}), ...(st.env || {}) });
      const input = st.rawBytes ?? st.raw ?? JSON.stringify(typeof st.input === 'function' ? st.input(ctx) : st.input);
      outs.push(runEngine(st.engine || engine, input, env));
    }
    results[engine] = { outs, snap: snapshot(dir) };
  }
  const a = results.node; const b = results.rust;
  const same = canon(a.outs) === canon(b.outs) && canon(a.snap) === canon(b.snap);
  const allZero = [...a.outs, ...b.outs].every((o) => o.status === 0);
  let detail = '';
  if (!same) {
    a.outs.forEach((o, i) => { if (canon(o) !== canon(b.outs[i])) detail += `    단계 ${i + 1}\n    Node ${JSON.stringify(o).slice(0, 400)}\n    Rust ${JSON.stringify(b.outs[i]).slice(0, 400)}\n`; });
    if (canon(a.snap) !== canon(b.snap)) detail += `    상태 Node ${JSON.stringify(a.snap).slice(0, 600)}\n    상태 Rust ${JSON.stringify(b.snap).slice(0, 600)}`;
  }
  const injected = a.outs.filter((o) => o.stdout).length;
  check(`${sc.name} (주입 ${injected}/${sc.steps.length})`, same && allZero, detail || (allZero ? '' : '    끝 코드가 0이 아님'));
}

// 몇몇 시나리오는 「같다」뿐 아니라 실제로 기대한 모양인지도 본다(둘 다 틀리는 경우를 막는다).
function expectOut(name, steps, pred) {
  const dir = path.join(TMP, 'expect', String(Math.floor(rnd() * 1e9)));
  const outs = steps.map((st) => runEngine('rust', JSON.stringify(st.input), baseEnv({ SYNK_FIELD_CARDS_STATE: dir, SYNK_FIELD_CARDS_NOW_MS: String(st.now ?? T0), ...(st.today ? { SYNK_FIELD_CARDS_TODAY: st.today } : {}) })));
  const ctxs = outs.map((o) => (o.stdout ? JSON.parse(o.stdout).hookSpecificOutput.additionalContext : ''));
  check(name, pred(ctxs, dir));
}
const idsOf = (ctx) => [...ctx.matchAll(/^- \[([^\]]+)\]/gm)].map((m) => m[1]);
expectOut('기대값: 중요도 · 확인일 · id 정렬(V-HIGH → V-C → V-A → V-B → V-EXP-OWN), 은퇴 · 만료 · 승격 · 후보 제외', [{ input: bash('ffmpeg', { cwd: FX }) }], ([c]) =>
  c.startsWith(`${MARK} Bash 실행 직전 자동 주입 (5건)
`) && canon(idsOf(c)) === canon(['V-HIGH', 'V-C', 'V-A', 'V-B', 'V-EXP-OWN']));
expectOut('기대값: 1,500자 UTF-16 상한(이모지 800단위 카드에서 절단 → V-LONG2 한 장)', [{ input: bash('npx remotion', { cwd: FX }) }], ([c]) =>
  canon(idsOf(c)) === canon(['V-LONG2']));
expectOut('기대값: 30분 억제 → 재주입', [
  { input: bash('ffmpeg', { cwd: FX }), now: T0 }, { input: bash('ffmpeg', { cwd: FX }), now: T0 + 1_799_999 }, { input: bash('ffmpeg', { cwd: FX }), now: T0 + 1_800_000 },
], ([a, b, c]) => a && !b && c);
expectOut('기대값: 워크트리에서 공용 원장 W-1', [{ input: bash('ffmpeg', { cwd: WT }) }], ([c]) => idsOf(c)[0] === 'W-1');

// ── 3부: 동시 실행 ──────────────────────────────────────────────────────
async function concurrency() {
  console.log('3부: 동시 실행');
  // 같은 세션에서 서로 다른 카드를 꽂는 명령 4종류를 2개씩 8개 동시에 돌린다. 잠금이 없으면 마지막 저장만 남는다.
  const RACE = path.join(TMP, 'race-fx');
  writeJson(path.join(RACE, 'docs', '현장카드', '경합.json'), {
    카드: [
      card('R-FF', { 단계: ['편집'], 도구: ['ffmpeg'], 스택: 'r' }),
      card('R-GIT', { 단계: ['git'], 도구: ['git'], 스택: 'r' }),
      card('R-PW', { 단계: ['화면확인'], 도구: ['playwright'], 스택: 'r' }),
      card('R-EGO', { 단계: ['ego'], 도구: ['ego'], 스택: 'r' }),
    ],
  });
  const KINDS = [['ffmpeg -i a.mp4 b.mp4', 'R-FF'], ['git push origin master', 'R-GIT'], ['npx playwright test', 'R-PW'], ['ego run x', 'R-EGO']];
  const runOne = (dir, i, session) => new Promise((resolve) => {
    const child = spawn(EXE, [], { env: baseEnv({ SYNK_FIELD_CARDS_STATE: dir, SYNK_FIELD_CARDS_NOW_MS: String(T0 + i) }), windowsHide: true });
    let out = '';
    child.stdout.on('data', (d) => { out += d; });
    child.on('close', (code) => resolve({ code, out }));
    child.stdin.end(JSON.stringify(bash(KINDS[i % 4][0], { cwd: RACE, session })));
  });
  for (let round = 0; round < 3; round++) {
    const dir = path.join(TMP, 'concurrent', String(round));
    const rs = await Promise.all(Array.from({ length: 8 }, (_, i) => runOne(dir, i, 'race')));
    const codes = rs.every((r) => r.code === 0);
    // stdout도 실제로 본다: 네 카드가 각각 정확히 한 번 PreToolUse 카드로 나오고, 나머지 네 호출은 빈 출력이어야 한다.
    const outIds = []; let emptyCount = 0; let outsOk = true;
    rs.forEach((r, i) => {
      if (r.out === '') { emptyCount += 1; return; }
      try {
        const o = JSON.parse(r.out).hookSpecificOutput;
        const ctx = o && o.hookEventName === 'PreToolUse' ? String(o.additionalContext || '') : '';
        // 실제로 찍힌 카드 ID를 뽑아 이 호출이 기대한 한 장과 정확히 같은지 본다(접두어 일치 · 다른 카드 섞임을 거른다).
        const got = [...ctx.matchAll(/^- \[([^\]]+)\]/gm)].map((m) => m[1]);
        outIds.push(...got);
        if (!ctx.startsWith(MARK) || !(got.length === 1 && got[0] === KINDS[i % 4][1])) outsOk = false;
      } catch { outsOk = false; }
    });
    let ids = []; let logOk = false; let logIds = [];
    try { ids = Object.keys(JSON.parse(fs.readFileSync(path.join(dir, 'race.json'), 'utf8')).주입됨 || {}); } catch { /* */ }
    try {
      const lines = fs.readFileSync(path.join(dir, '기록.jsonl'), 'utf8').split(/\r?\n/).filter(Boolean).map((l) => JSON.parse(l));
      logOk = lines.every((l) => Array.isArray(l.ids));
      logIds = lines.flatMap((l) => l.ids);
    } catch { /* */ }
    const want = KINDS.map((k) => k[1]);
    const missing = want.filter((id) => !ids.includes(id));
    // 같은 카드는 한 번만 꽂힌다(30분 억제가 동시 호출 사이에서도 지켜짐).
    const dupOk = want.every((id) => logIds.filter((x) => x === id).length === 1);
    const stdoutOk = outsOk && emptyCount === 4 && outIds.length === 4 && want.every((id) => outIds.filter((x) => x === id).length === 1);
    // .lock은 OS 잠금을 거는 자리라 남는 것이 정상이다. 반쯤 쓴 임시 파일만 없어야 한다.
    const leftovers = fs.readdirSync(dir).filter((f) => f.endsWith('.tmp'));
    check(`Rust 8개 동시 실행(같은 세션 · 4종류 × 2) ${round + 1}회차: 카드 유실 0 · 중복 주입 0 · stdout 카드 4건과 빈 출력 4건 · 끝 코드 0 · 기록 손상 없음 · 임시 파일 남지 않음`,
      codes && stdoutOk && missing.length === 0 && dupOk && logOk && leftovers.length === 0,
      `    codes=${codes} outs=${outsOk} 출력ids=${outIds.join(',')} 빈출력=${emptyCount} 유실=${missing.join(',') || '없음'} 기록ids=${logIds.join(',')} log=${logOk} 남은파일=${leftovers.join(',')}`);
  }
}

concurrency().then(() => {
  fs.rmSync(TMP, { recursive: true, force: true });
  const total = pass + fails.length;
  console.log(`\n결과: ${pass}/${total} 통과${fails.length ? ` — 실패 ${fails.length}건` : ' (100% 일치)'}`);
  process.exitCode = fails.length ? 1 : 0;
});
