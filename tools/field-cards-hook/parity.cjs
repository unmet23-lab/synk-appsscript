#!/usr/bin/env node
'use strict';
/**
 * Node `tools/현장주입.js 훅`과 Rust `synk-field-cards-hook.exe`의 100% 일치 시험.
 *
 *   node tools/field-cards-hook/parity.cjs [--exe <경로>] [--자세히]
 *
 * 1부(대량 대조): 문맥규칙 원문, 문맥추론, 도는명령, 함정 찾기, localeCompare, 세션 파일 이름, 한줄모양을 JS 원본 함수와 수천 건 대조한다.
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
const { 문맥추론, 산카드들, MARK } = require(NODE_HOOK);
const { 도는명령, 읽기만하나 } = require('../lib/도는명령.js');
const { 함정하나, 함정글 } = require('../lib/함정찾기.js');
const 명령경우 = require('./명령경우.cjs');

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
console.log('1부: 규칙 원문, 추론, 함정, 정렬, 이름 대량 대조');

const src = fs.readFileSync(NODE_HOOK, 'utf8');
const 규칙줄 = [...src.matchAll(/^\s*\{ 식: \/(.*)\/i, 단계: (\[.*?\]), 도구: (\[.*?\]) \},?\s*$/gm)]
  .map((m) => ({ source: m[1], 단계: JSON.parse(m[2].replace(/'/g, '"')), 도구: JSON.parse(m[3].replace(/'/g, '"')) }));
const rustRules = rustBatch('rules', []);
check(`문맥규칙 ${규칙줄.length}개 원문 · 단계 · 도구가 글자 단위로 같다`, 규칙줄.length >= 40 && canon(규칙줄) === canon(rustRules),
  `JS ${규칙줄.length}개 / Rust ${rustRules.length}개`);
const jsRegs = 규칙줄.map((r) => new RegExp(r.source, 'i'));

const PROBES = [
  ['python tools/시드림그림.py x', ''], ['python -I tools/꾸러미만들기.py 편 --실행', ''], ['node tools/플로우영상.js', ''], ['omni_1.2 test', ''],
  ['ffmpeg -i a.mp4 b.mp4', ''], ['npx remotion render Film.tsx', ''], ['python tools/영상관문판.py 굽기전 편', ''], ['node tools/vfx/마감레일.mjs', ''], ['node tools/영상직시청관문.mjs', ''], ['python tools/영상관문판.py 마감 편', ''],
  ['python tools/영상관문판.py 편', ''], ['python tools/받은뒤검사.py', ''], ['node tools/낯선이시험.js', ''], ['node tools/아르곤웹.js', ''],
  ['/굽기전검수 편', ''], ['ego run x', ''], ['node aside-chain.cjs', ''], ['node tools/돌림표.js', ''], ['node tools/작업실예약.js', ''],
  ['node tools/sns-발행.js', ''], ['node tools/게시성과.js', ''], ['open https://mail.google.com', ''], ['node tools/카본조사.js deep research', ''],
  ['open https://claude.ai/new', ''], ['dreamina-canvas open', ''], ['', 'C:\\repo\\tools\\공개.js'], ['node tools/공개.js --검수없이 "x"', ''],
  ['node deploy-security-check.js --push', ''], ['clasp push', ''], ['node .tmp/company-release-light/올리기.cjs --실행', ''],
  ['node desktop/tools/native-smoke.cjs', ''], ['python tools/입모양검사.py a.mp4', ''], ['node tools/문지기.js 올리기', ''], ['node tools/바로올리기.js a -m x --실행', ''], ['git push origin master', ''], ['git worktree add ../x', ''],
  ['codex exec "hi"', ''], ['agy -p hi', ''], ['node tools/그록호출.js', ''], ['pwsh -c x', ''], ['node --test tests/x.js', ''],
  ['npx playwright test', ''], ['yt-dlp https://y', ''], ['node 수요스캔/릴스.js', ''], ['node 수집/돌리기.js', ''], ['node tools/공모찾기.js', ''],
  ['curl https://itunes.apple.com/rss/customerreviews', ''],
  ['영상ffmpeg처리', ''], ['GIT PUSH', ''], ['FFMPEG -i', ''], ['node x/train.cjs', ''], ['', 'D:/a/Code.js'],
  // 이름 일부만 같은 파일은 어느 쪽에서도 걸리지 않는다
  ['python tools/공고첨부글.py a.pdf', ''], ['node tools/lib/게시성과나라.js', ''], ['', 'tests\\바로올리기.test.js'], ['', 'tools\\lib\\링크드인공개.js'], ['', 'desktop\\src\\main.cjs'],
  ['ego-browser', ''], ['taskSpace (', ''], ['MSYS_NO_PATHCONV=1 x', ''], ['ſeedream', ''], ['tas\u212Akill', ''], ['git\u0085push', ''], ['git\uFEFFpush', ''],
  ['영상관문판\r마감', ''], ['영상관문판 x 마감', ''], ['desktop\\installer\\x', ''], ['account/dist/platform.js', ''], ['수요스캔\\스캔.js', ''],
];
const TOKENS = [...new Set([...규칙줄.flatMap((r) => [...r.도구, ...r.단계]), 'git push', 'git  commit', 'git\tstash', 'ego run', 'ego  eval', 'node --test',
  'omni 1.2', 'omni_1.2', 'omni-1.2', 'deep research', 'deep_research', '영상관문판 굽기전', '영상관문판\n마감', '영상관문판\r굽기전', 'Code.js', '/Code.js',
  '\\엔진_synkbrief.js', 'train.cjs', 'x-train.cjs', '_train.cjs', 'desktop\\src', 'desktop/installer', 'tools/공개.js', 'tools\\lib\\공고첨부글.py',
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
const 걸림 = (묶음) => jsRegs.map((re) => 묶음.some(([c, f]) => re.test([c, f].filter(Boolean).join('\n').replaceAll('\\', '/'))));
const PROBE_HIT = 걸림(PROBES);
check(`문맥규칙 ${규칙줄.length}개 전수가 탐침에서 한 번 이상 걸렸다`, 걸림(fuzz).every(Boolean) && PROBE_HIT.every(Boolean),
  `안 걸린 규칙: ${규칙줄.filter((_, i) => !PROBE_HIT[i]).map((r) => r.source).join(' | ')}`);

// 경우들을 토막 내 이어 붙이면 짝이 안 맞는 따옴표와 히어독이 섞인다.
const 셸글 = [...명령경우.배시.map(([c]) => [c, false]), ...명령경우.파워셸.map(([c]) => [c, true])];
const 토막 = 셸글.flatMap(([c]) => c.split(/(?<=[\s;|&()"'`$])/));
for (let i = 0; i < 4000; i++) 셸글.push([Array.from({ length: 1 + Math.floor(rnd() * 12) }, () => pick(토막)).join(''), rnd() < 0.3]);
const rustRun = rustBatch('running', 셸글);
const jsRun = 셸글.map(([c, ps]) => { const h = 도는명령(c, ps); return [h, 읽기만하나(h)]; });
const runBad = 셸글.findIndex((_, i) => canon(jsRun[i]) !== canon(rustRun[i]));
check(`도는명령 ${셸글.length}건(경우 전부 + 토막을 무작위로 이은 글)이 모두 같다`, runBad < 0,
  runBad < 0 ? '' : `    입력 ${JSON.stringify(셸글[runBad])}\n    JS ${JSON.stringify(jsRun[runBad])}\n    Rust ${JSON.stringify(rustRun[runBad])}`);

const 함정원문 = fs.readFileSync(path.join(ROOT, 'tools', 'lib', '함정찾기.js'), 'utf8');
const 함정식 = ['오류낱말', '명령꼴', '흔한말'].map((이름) => new RegExp(`^const ${이름} = /(.*)/;$`, 'm').exec(함정원문)?.[1]);
check('함정 찾기의 식 셋이 글자 단위로 같다', 함정식.every(Boolean) && canon(함정식) === canon(rustBatch('pitfall-rules', [])));

const 실패카드 = 산카드들(ROOT, {}).filter((c) => c.단계.includes('실패'));
const 실제오류 = 실패카드.map((c) => `Exit code 1\n${/「(.+?)」/.exec(c.제목)[1]} (x)`);
const 함정답 = (뿌리, 카드들, 오류) => { const h = 함정하나({ 뿌리, 카드들, 오류 }); return h && [h.id, h.점수, 함정글(h, 400)]; };
const 실제답 = 실제오류.map((오류) => 함정답(ROOT, 실패카드, 오류));
check(`실제 「실패」 카드 ${실패카드.length}장이 제 오류에 나오고, 자리를 노트의 줄까지 가리키며, 두 판의 글이 같다`,
  실제답.every((h, i) => h[0] === 실패카드[i].id && /\.md:\d+\)\n/.test(h[2])) && canon(실제답) === canon(rustBatch('pitfall', 실제오류.map((e) => [ROOT, 실패카드, e]))),
  `    ${JSON.stringify(실제답)}`);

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
console.log('2부: 함정 찾기와 훅 프로세스 시나리오');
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
    card('V-FAIL', { 단계: ['실패'], 중요도: '높음', 확인일: '2026-11-30', 제목: '소리가 없으면 「Stream map 0:a matches no streams」로 멈춘다', 행동: '-map 0:a?로 준다.', 원문: 'docs/현장노트/영상.md#드문-두-곳-2026-12-24' }),
    card('V-FAIL-SHORT', { 단계: ['실패'], 제목: '「denied」로 막힌다', 원문: 'docs/현장노트/없는노트.md' }),
  ],
}, true);
// 두 장을 합쳐 꼭 700자면 둘 다 넣고, 한 자만 넘어도 첫 장만 넣는다.
const 두장 = (도구, 넘침) => {
  const 짝 = [card(`L-${도구}-1`, { 단계: ['화면확인'], 도구: [도구] }), card(`L-${도구}-2`, { 단계: ['화면확인'], 도구: [도구] })];
  const 글 = [`${MARK} Bash 실행 직전 자동 주입 (2건)`, ...짝.map((c) => `- [${c.id}] ${c.제목} → ${c.행동}`)].join('\n');
  짝[1].행동 += '가'.repeat(700 + 넘침 - 글.length);
  return 짝;
};
writeJson(path.join(FX, 'docs', '현장카드', '길이.json'), { 카드: [...두장('playwright', 0), ...두장('화면배율.mjs', 1)].map((c) => ({ ...c, 단계: ['길이'] })) });
const 항목 = (제목, 증상, 고침) => `### ${제목}\n- 증상: ${증상}\n- 원인: 모른다\n- 고침: ${고침}\n`;
const 노트 = (이름, 글) => { const p = path.join(FX, 'docs', '현장노트', 이름); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, 글); };
노트('영상.md', '# 영상\n## 먼저 볼 것\n- 고침: 항목 밖의 줄은 읽지 않는다\n'
  + 항목('`-vsync 0`을 쓰면 「Unrecognized option \'vsync\'」로 멈춘다 (2026-11-18)', '프레임이 하나도 안 나온다.', '**`-fps_mode passthrough`를 쓴다. 😀 ' + '긴 설명. '.repeat(90))
  + 항목('드문 `두 곳` (2026-12-24)', '`could not lock config file .git/config: File exists`가 떴다', '잠금을 쥔 git을 기다린다')
  + 항목('짧은 인용', '`Permission denied`', '짧아서 확신하지 않는다')
  + 항목('막힘', '「Permission for this action was denied by the classifier」', '허락을 받는다')
  + '### 고침이 없는 항목\n- 증상: `the quick brown error jumped over a lazy limit`\n');
노트('지난기록/깃.md', ('# 깃\n' + 항목('또 겪은 것', '「원격 판과 N곳이 겹친다 — 코드 · 데이터 파일은 손으로 합친다」', '손으로 합친다')
  + 항목('드문 두 곳의 옛 판', '`could not lock config file .git/config: File exists`', '옛 고침')).replace(/\n/g, '\r\n'));
노트('README.md', 항목('안내', '`Unable to negotiate with host port 22: no matching key`', '읽지 않는다'));
const 오류들 = ["Exit code 8\nUnrecognized option 'vsync'.\nError splitting the argument list", 'error: could not lock config file .git/config: File exists', 'Permission denied', '',
  '원격 판과 3곳이  겹친다 — 코드 · 데이터 파일은 손으로 합친다\r\n', 'the quick brown error jumped over a lazy limit', 'Unable to negotiate with host port 22: no matching key',
  "Unrecognized option 'vsync'" + '\n줄'.repeat(29), "Unrecognized option 'vsync'" + '\n줄'.repeat(30), 'Stream map 0:a matches no streams', 'STREAM  MAP 7:a MATCHES no streams.', 'Permission for this action was denied by the classifier'];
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
const fail = (error, o = {}) => ({ ...bash(o.command ?? 'node a.cjs', { cwd: FX, ...o }), hook_event_name: 'PostToolUseFailure', error });
const write = (tool, file, o = {}) => ({ session_id: o.session ?? 'sess', cwd: o.cwd ?? ROOT, tool_name: tool, tool_input: o.pathKey ? { path: file } : { file_path: file } });

const 시험카드 = JSON.parse(fs.readFileSync(path.join(FX, 'docs', '현장카드', '영상.json'), 'utf8').slice(1)).카드.filter((c) => c.단계.includes('실패'));
const jsPit = 오류들.map((오류) => 함정답(FX, 시험카드, 오류));
check(`함정 찾기 ${오류들.length}건의 답, 점수, 글이 같다`, canon(jsPit) === canon(rustBatch('pitfall', 오류들.map((e) => [FX, 시험카드, e]))));
check('기대값: 함정은 확신할 때만 하나를 내고 400자를 넘지 않는다', canon(jsPit.map((h) => h && (h[0].startsWith('docs/') ? /현장노트\/([^)]+)\)\n/.exec(h[2])[1] : h[0])))
  === canon(['영상.md:4', '영상.md:8', null, null, '지난기록/깃.md:2', null, null, '영상.md:4', null, 'V-FAIL', 'V-FAIL', null]) && jsPit.every((h) => !h || h[2].length <= 400)
  && jsPit[9][2].includes('(docs/현장노트/영상.md:8)'),
  `    ${JSON.stringify(jsPit.map((h) => h && [h[0], h[2].length]))}`);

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
S('실제로 도는 명령만: 읽기, 커밋 글, 히어독은 걸리지 않고 PowerShell은 걸린다', [
  { input: bash('rg ffmpeg docs | head', { cwd: FX }) },
  { input: bash('git commit -m "ffmpeg 고침"', { cwd: FX }) },
  { input: bash("cat > a.sh <<'EOF'\nffmpeg -i a b\nEOF", { cwd: FX }) },
  { input: { ...bash('ffmpeg -i a b', { cwd: FX }), tool_name: 'PowerShell' } },
]);
S('고치는 파일은 저장소에서 잰 경로로 본다', [
  { input: write('Write', path.join(FX, 'ffmpeg', 'a.js'), { cwd: FX }) },
  { input: write('Write', path.join(PLAIN, 'ffmpeg', 'a.js'), { cwd: FX }) },
  { input: write('Edit', 'ffmpeg/b.js', { cwd: path.join(TMP, 'w1'), session: 'rel' }) },
  { input: write('Edit', path.join(FX, 'ffmpeg', 'a.MD'), { cwd: FX, session: 'md' }) },
]);
S('이름 일부만 같은 파일과 명령은 그 도구로 보지 않는다', ['tools/공개.js', 'tools/lib/링크드인공개.js', 'a/발매준비.json', 'a/준비.json', 'a/rec_omni.cjs', 'a/installed-platform.json', '문지기.js', 'tools\\램문지기.js', '가공개.js공개.js', '공개.js가 tools/공개.js']
  .flatMap((f, i) => [{ input: write('Edit', f, { session: `f${i}` }) }, { input: bash(`node ${f} 올리기`, { session: `c${i}` }) }]));
S('시험 원장: 합쳐 700자 경계', [{ input: bash('npx playwright test', { cwd: FX }) }, { input: bash('node 화면배율.mjs', { cwd: FX }) }]);
S('시험 원장: 1,500자(UTF-16, 이모지 포함) 상한 절단', [{ input: bash('npx remotion render', { cwd: path.join(FX, 'docs') }) }]);
S('시험 원장: 원장별 기본유통일 · 기본 45일', [{ input: bash('git push', { cwd: FX }), today: '2027-01-08' }, { input: bash('git push', { cwd: FX, session: 's2' }), today: '2027-01-10' }]);
S('기준일(TODAY) 주입으로 유통기한 경계', [{ input: bash('ffmpeg', { cwd: FX }), today: '2026-12-25' }, { input: bash('ffmpeg', { cwd: FX, session: 's3' }), today: '2026-12-26' }]);
S('null 원장이 섞이면 조용히 끝', [{ input: bash('ffmpeg', { cwd: FXNULL }) }]);
S('워크트리(.git 파일 + commondir)에서 공용 저장소 원장 발견', [{ input: bash('ffmpeg', { cwd: path.join(WT, 'sub', 'deep') }) }]);
S('나머지 카드가 두 장씩 나오고, 다 넣으면 압축 전에는 하루가 지나도 없다', [0, 1, 2, 3, 1440].map((분) => ({ input: bash('ffmpeg -i a', { cwd: FX }), now: T0 + 분 * 60_000 })));
S('실패 직후: 카드나 노트 하나를 한 번만, 확신이 없거나 읽기만 한 명령이면 없음', [
  ...오류들.map((e) => ({ input: fail(e) })),
  { input: fail(오류들[0]) },
  { input: fail(오류들[0], { command: 'cat a.log | tail -3', session: 's2' }) },
  { input: fail(`a\n/usr/bin/bash: eval: line 3: ${오류들[1]}\r\n`, { command: 'cat a.log', session: 's2' }) },
  { input: fail(`/usr/bin/bash: ${오류들[1]}\nb`, { command: 'cat a.log', session: 's7' }) },
  { input: { ...fail(오류들[0], { session: 's3' }), is_interrupt: true } },
  { input: { ...fail(오류들[0], { session: 's4' }), tool_name: 'EnterWorktree', tool_input: { name: 'x' } } },
  { input: { ...fail(오류들[0], { session: 's5' }), error: undefined, tool_input: undefined } },
  { input: fail(오류들[0], { cwd: PLAIN, session: 's6' }) },
]);
S('실패 카드는 실행 직전에 꽂지 않는다', [{ input: bash('ffmpeg', { cwd: FX }), today: '2027-01-05' }]);
S('일부만 새 카드(다른 명령이 겹치는 카드)', [
  { input: bash('ffmpeg -i a', { cwd: FX }), now: T0 },
  { input: bash('ffmpeg && npx remotion', { cwd: FX }), now: T0 + 60_000 },
]);
const tr = (ctx) => path.join(ctx.dir, 'transcript.jsonl');
const 압축줄 = '{"type":"system","subtype":"compact_boundary"}\n';
const 쌓고 = (...글) => ({ before: (ctx) => fs.appendFileSync(tr(ctx), 글.join('')), input: (ctx) => bash('ffmpeg', { cwd: FX, transcript: tr(ctx) }) });
S('대화 기록이 첫 명령보다 늦게 생겨도, 압축이 없었으면 다시 넣지 않는다', [
  { input: (ctx) => bash('git push', { transcript: tr(ctx) }) },
  { before: (ctx) => fs.appendFileSync(tr(ctx), '{"type":"user"}\n'), input: (ctx) => bash('git push', { transcript: tr(ctx) }) },
  { before: (ctx) => fs.appendFileSync(tr(ctx), 압축줄), input: (ctx) => bash('git push', { transcript: tr(ctx) }) },
]);
S('대화가 압축되면 다시 넣는다. 인용한 말, 깨진 줄, 쓰는 중인 줄은 압축이 아니고, 기록이 줄면 처음부터 센다', [
  쌓고('{"type":"user"}\n'), 쌓고('{"type":"user"}\n'),
  쌓고(압축줄, '한'.repeat(1 << 20), '\n'),
  쌓고(JSON.stringify({ type: 'user', text: 압축줄 }), '\n{compact_boundary\n', 압축줄.slice(0, 20)),
  쌓고(압축줄.slice(20).replace('\n', '\r\n')),
  { ...쌓고(), before: (ctx) => fs.writeFileSync(tr(ctx), '') },
]);
const sub = (ctx, ...p) => path.join(ctx.dir, 'transcript', 'subagents', ...p);
const agent = (ctx, id) => ({ ...bash('ffmpeg', { cwd: FX, transcript: tr(ctx) }), agent_id: id });
S('하위 에이전트는 따로 세고, 제 기록의 압축만 본다', [
  { before: (ctx) => { fs.mkdirSync(sub(ctx, 'workflows', 'wf_1'), { recursive: true }); fs.writeFileSync(sub(ctx, 'agent-a1.jsonl'), ''); fs.writeFileSync(sub(ctx, 'workflows', 'wf_1', 'agent-b1.jsonl'), ''); }, input: (ctx) => bash('ffmpeg', { cwd: FX, transcript: tr(ctx) }), now: T0 },
  { input: (ctx) => agent(ctx, 'a1'), now: T0 },
  { input: (ctx) => agent(ctx, 'b1'), now: T0 },
  { input: (ctx) => agent(ctx, 'c1'), now: T0 },
  { before: (ctx) => fs.writeFileSync(tr(ctx), 압축줄), input: (ctx) => agent(ctx, 'a1'), now: T0 + 60_000 },
  { before: (ctx) => fs.writeFileSync(sub(ctx, 'agent-a1.jsonl'), 압축줄), input: (ctx) => agent(ctx, 'a1'), now: T0 + 120_000 },
  { before: (ctx) => fs.writeFileSync(sub(ctx, 'workflows', 'wf_1', 'agent-b1.jsonl'), 압축줄), input: (ctx) => agent(ctx, 'b1'), now: T0 + 120_000 },
]);
const preState = (body) => (ctx) => { fs.mkdirSync(ctx.dir, { recursive: true }); fs.writeFileSync(path.join(ctx.dir, 'sess.json'), body); };
S('상태 파일이 깨짐', [{ before: preState('{깨짐'), input: bash('ffmpeg', { cwd: FX }) }]);
S('상태 파일이 null(조용히 끝)', [{ before: preState('null'), input: bash('ffmpeg', { cwd: FX }) }]);
S('상태 파일이 배열', [{ before: preState('[1,2]'), input: bash('ffmpeg', { cwd: FX }) }]);
S('상태 주입됨이 문자열 · 다른 키 보존', [{ before: preState('{"읽은곳":5,"주입됨":"x","덤":{"a":[1,2]}}'), input: bash('ffmpeg', { cwd: FX }) }]);
S('넣을 것이 없으면 많이 읽었을 때만 읽은 자리를 옮겨 적는다', [쌓고('{}\n'), 쌓고('{}\n'), 쌓고('{}\n'), 쌓고('{}\n'), 쌓고('한'.repeat(3 << 20), '\n'), 쌓고('{}\n')]);
S('상태에 읽은 자리가 없으면 압축된 것으로 본다', [{ ...쌓고(), before: (ctx) => { preState('{"주입됨":{"V-HIGH":1}}')(ctx); fs.writeFileSync(tr(ctx), 압축줄); } }, 쌓고()]);
S('상태 주입됨 값이 문자열 숫자', [{ before: preState(`{"주입됨":{"V-C":"${T0 - 1000}","V-A":"abc"}}`), input: bash('ffmpeg', { cwd: FX }), now: T0 }]);
S('세션 id 유니코드 · 긴 이름 · 없음 · 숫자', [
  { input: bash('ffmpeg', { cwd: FX, session: '세션/😀:1' }) },
  { input: bash('ffmpeg', { cwd: FX, session: 'y'.repeat(120) }) },
  { input: { ...bash('ffmpeg', { cwd: FX }), session_id: undefined } },
  { input: bash('ffmpeg', { cwd: FX, session: 77 }) },
]);
S('상호 운용: Node가 쓴 상태를 Rust가 읽음', [
  { input: bash('ffmpeg', { cwd: FX }), now: T0, engine: 'node' },
  { input: bash('ffmpeg', { cwd: FX }), now: T0 + 600_000 },
], { interop: true });
S('상호 운용: Rust가 쓴 상태를 Node가 읽음', [
  { input: bash('ffmpeg', { cwd: FX }), now: T0, engine: 'rust' },
  { input: bash('ffmpeg', { cwd: FX }), now: T0 + 600_000 },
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
expectOut('기대값: 중요도와 확인일이 앞선 두 장(V-HIGH → V-C), 은퇴 · 만료 · 승격 · 후보 · 실패 제외', [{ input: bash('ffmpeg', { cwd: FX }) }], ([c]) =>
  c.startsWith(`${MARK} Bash 실행 직전 자동 주입 (2건)
`) && canon(idsOf(c)) === canon(['V-HIGH', 'V-C']));
expectOut('기대값: 합쳐 700자면 두 장, 701자면 한 장', [{ input: bash('npx playwright test', { cwd: FX }) }, { input: bash('node 화면배율.mjs', { cwd: FX }) }], ([a, b]) =>
  a.length === 700 && idsOf(a).length === 2 && idsOf(b).length === 1);
expectOut('기대값: 1,500자 UTF-16 상한(이모지 800단위 카드에서 절단 → V-LONG2 한 장)', [{ input: bash('npx remotion', { cwd: FX }) }], ([c]) =>
  canon(idsOf(c)) === canon(['V-LONG2']));
expectOut('기대값: 한 번 넣은 카드는 다시 넣지 않고, 하위 에이전트에는 처음부터 넣는다', [
  ...[0, 1, 2, 1440].map((분) => ({ input: bash('ffmpeg', { cwd: FX }), now: T0 + 분 * 60_000, today: '2026-12-01' })), { input: { ...bash('ffmpeg', { cwd: FX }), agent_id: 'a1' } },
], (글들) => canon(글들.map(idsOf)) === canon([['V-HIGH', 'V-C'], ['V-A', 'V-B'], ['V-EXP-OWN'], [], ['V-HIGH', 'V-C']]));
expectOut('기대값: 실패 직후에는 맞는 함정 하나를 한 번만', [{ input: fail(오류들[0]) }, { input: fail(오류들[0]) }], ([a, b]) => a.startsWith('〔현장 노트〕 `-vsync 0`') && !b);
expectOut('기대값: 읽기만 한 명령은 셸이 낸 말로 끝났을 때만', [{ input: fail(오류들[1], { command: 'cat a.log' }) }, { input: fail(`bash: ${오류들[1]}`, { command: 'cat a.log' }) }], ([a, b]) => !a && b.startsWith('〔현장 노트〕 드문'));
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
    // 같은 카드는 동시 호출 사이에서도 한 번만 꽂힌다.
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
