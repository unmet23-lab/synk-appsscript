#!/usr/bin/env node
'use strict';
/**
 * Node `tools/현장주입.js 훅` 대 Rust `synk-field-cards-hook.exe` 속도 비교.
 *
 *   node tools/field-cards-hook/bench.cjs [--exe <경로>] [--횟수 20] [--json]
 *
 * 네 경우(무매칭 · 첫 매칭 주입 · 같은 세션 재호출 · 실패 직후 함정)를 두 엔진이 번갈아(교차 순서) 각 N회 돌려
 * 프로세스 시작부터 끝까지의 벽시계 시간 p50/p95(ms)와 단축 배율을 낸다. 실제 저장소의 원장과 현장 노트를 읽는다.
 * 판정 기준(Fable 5.2): Rust p50 < 50ms, p95 < 100ms(노트를 모두 읽는 실패 직후는 p95 < 300ms). 그리고 두 엔진 모두
 * 넣어야 할 때는 N회 전부, 재호출 · 무매칭은 0회 넣어야 통과다(원장이 만료돼 아무것도 꽂지 않는 빠른 길만 재는 일을 막는다).
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..', '..');
const NODE_HOOK = path.join(ROOT, 'tools', '현장주입.js');
const argv = process.argv.slice(2);
const opt = (name, d) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : d; };
const exeArg = argv.indexOf('--exe');
if (exeArg >= 0 && !argv[exeArg + 1]) {
  console.error('--exe 뒤에 실행 파일 경로가 필요합니다.');
  process.exit(1);
}
const exeOpt = exeArg >= 0 ? argv[exeArg + 1] : '';
// --exe를 주면 Cargo를 띄우지 않는다. 없을 때만 Cargo에게 산출물을 묻는다.
const EXE = path.resolve(exeOpt || require('./install.cjs').기본산출물());
const N = Math.max(1, Number(opt('--횟수', 20)) || 20);
const JSON_OUT = argv.includes('--json');
if (!fs.existsSync(EXE)) {
  console.error(`Rust 실행 파일이 없습니다: ${EXE}`);
  process.exit(1);
}

const STATE = fs.mkdtempSync(path.join(os.tmpdir(), 'field-cards-bench-'));
const env = { ...process.env };
for (const k of Object.keys(env)) if (k.toUpperCase().startsWith('SYNK_FIELD_CARDS')) delete env[k];
env.SYNK_FIELD_CARDS_STATE = STATE;

const input = (command, session) => JSON.stringify({
  hook_event_name: 'PreToolUse', session_id: session, cwd: ROOT, tool_name: 'Bash', tool_input: { command },
});
const fail = (session) => JSON.stringify({ ...JSON.parse(input('node a.cjs', session)), hook_event_name: 'PostToolUseFailure', error: "Exit code 1\nUnicodeEncodeError: 'cp949' codec can't encode character" });
const CMD = 'python -I -X utf8 tools/꾸러미만들기.py docs/마케팅/편 --실행';
const CASES = [
  // 기대주입: 각 엔진이 N회 중 실제로 카드를 내야 하는 횟수. 다르면(첫 매칭 0건 포함) 속도와 상관없이 미달이다.
  { key: '무매칭', make: (eng, i) => input('echo hi', `bench-none-${eng}-${i}`), expect: () => 0 },
  { key: '첫 매칭 주입', make: (eng, i) => input(CMD, `bench-first-${eng}-${i}`), expect: (n) => n },
  { key: '같은 세션 재호출', make: (eng) => input(CMD, `bench-repeat-${eng}`), prime: true, expect: () => 0 },
  { key: '실패 직후 함정', make: (eng, i) => fail(`bench-fail-${eng}-${i}`), expect: (n) => n, p95: 300 },
];

function once(engine, stdin) {
  const t = process.hrtime.bigint();
  const r = engine === 'node'
    ? spawnSync(process.execPath, [NODE_HOOK, '훅'], { input: stdin, env, encoding: 'utf8', windowsHide: true })
    : spawnSync(EXE, [], { input: stdin, env, encoding: 'utf8', windowsHide: true });
  const ms = Number(process.hrtime.bigint() - t) / 1e6;
  if (r.status !== 0) throw Error(`${engine} 끝 코드 ${r.status}`);
  return { ms, out: r.stdout };
}
/** stdout이 실제 현장 카드나 함정인지(개행 하나나 다른 JSON은 주입으로 세지 않는다). */
function 카드주입됨(out) {
  try {
    const o = JSON.parse(out).hookSpecificOutput;
    const ctx = String((o && o.additionalContext) || '');
    if (o && o.hookEventName === 'PostToolUseFailure') return /^〔현장 노트〕 .+\n고침: ./.test(ctx);
    if (!o || o.hookEventName !== 'PreToolUse' || !ctx.includes('〔현장 지식 카드〕')) return false;
    return ctx.split(/\r?\n/).some((line) => {
      const m = /^- \[[^\]]+\] (.+)$/.exec(line);
      if (!m) return false;
      const body = m[1];
      const arrow = body.lastIndexOf(' → ');
      return arrow > 0 && body.slice(0, arrow).trim().length > 0 && body.slice(arrow + 3).trim().length > 0;
    });
  } catch { return false; }
}
const pct = (xs, p) => { const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1)]; };
const r1 = (x) => Math.round(x * 10) / 10;

// 예열(디스크 캐시 · 백신 첫 검사)
for (const eng of ['node', 'rust']) once(eng, CASES[1].make(eng, 'warm'));

const report = [];
for (const c of CASES) {
  if (c.prime) {
    for (const eng of ['node', 'rust']) {
      if (!카드주입됨(once(eng, c.make(eng)).out)) throw Error(`${eng}: 재호출 시나리오의 첫 호출이 카드를 내지 않았습니다(원장 만료나 규칙 변경을 확인하세요).`);
      while (카드주입됨(once(eng, c.make(eng)).out)); // 두 장씩 들어가니 남은 카드가 없을 때까지 부른다
    }
  }
  const t = { node: [], rust: [] };
  let injected = { node: 0, rust: 0 };
  // 카드를 내지 말아야 할 경우(기대 0)에 빈 문자열이 아닌 출력(머리말만 담긴 JSON, 공백 · 개행 등)은 비정상으로 센다.
  const 비정상 = { node: 0, rust: 0 };
  for (let i = 0; i < N; i++) {
    const order = i % 2 ? ['rust', 'node'] : ['node', 'rust'];
    for (const eng of order) {
      const { ms, out } = once(eng, c.make(eng, i));
      t[eng].push(ms);
      if (카드주입됨(out)) injected[eng] += 1;
      else if (c.expect(N) === 0 && out !== '') 비정상[eng] += 1;
    }
  }
  const row = {
    경우: c.key,
    node: { p50: r1(pct(t.node, 50)), p95: r1(pct(t.node, 95)) },
    rust: { p50: r1(pct(t.rust, 50)), p95: r1(pct(t.rust, 95)) },
    주입: injected,
    기대주입: c.expect(N),
    비정상출력: 비정상,
  };
  row.주입맞음 = injected.node === row.기대주입 && injected.rust === row.기대주입 && 비정상.node === 0 && 비정상.rust === 0;
  row.속도맞음 = row.rust.p95 < (c.p95 || 100) && (c.p95 || row.rust.p50 < 50);
  row.배율p50 = r1(row.node.p50 / row.rust.p50);
  row.배율p95 = r1(row.node.p95 / row.rust.p95);
  report.push(row);
}
fs.rmSync(STATE, { recursive: true, force: true });

const passSpeed = report.every((r) => r.속도맞음);
const passInject = report.every((r) => r.주입맞음);
const passFable = passSpeed && passInject;
if (JSON_OUT) {
  console.log(JSON.stringify({ 횟수: N, report, 속도통과: passSpeed, 주입통과: passInject, fable기준통과: passFable }, null, 2));
} else {
  console.log(`현장 카드 훅 속도(각 ${N}회, 교차 순서, ms)\n`);
  console.log('경우                    | Node p50 | Node p95 | Rust p50 | Rust p95 | 배율 p50 | 배율 p95 | 주입(Node/Rust/기대)');
  for (const r of report) {
    console.log(`${r.경우.padEnd(20)} | ${String(r.node.p50).padStart(8)} | ${String(r.node.p95).padStart(8)} | ${String(r.rust.p50).padStart(8)} | ${String(r.rust.p95).padStart(8)} | ${String(r.배율p50 + '배').padStart(7)} | ${String(r.배율p95 + '배').padStart(7)} | ${r.주입.node}/${r.주입.rust}/${r.기대주입}${r.비정상출력.node + r.비정상출력.rust ? ` 비정상출력 ${r.비정상출력.node}/${r.비정상출력.rust}` : ''}${r.주입맞음 ? '' : ' 어긋남'}`);
  }
  console.log(`\n주입 횟수(첫 매칭과 실패 직후 ${N}/${N}, 재호출 · 무매칭 0회이고 출력 없음): ${passInject ? '맞음' : '어긋남'}`);
  console.log(`Fable 5.2 기준(Rust p50 < 50ms, p95 < 100ms, 실패 직후 p95 < 300ms, 주입 횟수 맞음): ${passFable ? '통과' : '미달'}`);
}
process.exitCode = passFable ? 0 : 1;
