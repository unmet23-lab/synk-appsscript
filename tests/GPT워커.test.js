'use strict';
// tools/GPT워커.js 단위·적대적 통합 시험(2026-12-09 · 3자 교차 검수 반영).
// 실제 codex CLI · 네트워크 · 실계정을 부르지 않고 가짜 codex 스크립트와 임시 git 저장소로 격리 사본 실행 · 병렬 무손실 · 충돌 보호 · 워커 계정 고르기를 끝까지 검증한다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');
const { DatabaseSync } = require('node:sqlite');

const 도구 = path.resolve(__dirname, '../tools/GPT워커.js');
const api = require(도구);
const { loadWatch } = require('./_부하판정.cjs');

function 임시저장소(t, files = {}, { 초기커밋 = true, 객체형식 = null } = {}) {
  const 뿌리 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-gpt-worker-'));
  t.after(() => fs.rmSync(뿌리, { recursive: true, force: true, maxRetries: 5 }));
  const repo = path.join(뿌리, 'repo');
  const bake = path.join(뿌리, 'bake');
  fs.mkdirSync(repo, { recursive: true });
  fs.mkdirSync(bake, { recursive: true });
  const git = (...a) => {
    const r = spawnSync('git', ['-c', 'core.autocrlf=false', ...a], { cwd: repo, encoding: 'utf8', windowsHide: true });
    assert.equal(r.status, 0, `git ${a.join(' ')}: ${r.stderr}`);
    return r.stdout.trim();
  };
  git('init', '-q', ...(객체형식 ? [`--object-format=${객체형식}`] : []));
  git('config', 'core.autocrlf', 'false');
  git('config', 'user.email', 't@synk.test');
  git('config', 'user.name', 'Test');
  const 쓰기 = (rel, body) => {
    const f = path.join(repo, ...rel.split('/'));
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, body);
  };
  for (const [k, v] of Object.entries(files)) 쓰기(k, v);
  if (초기커밋) {
    git('add', '-A');
    git('commit', '-q', '-m', 'init');
  }
  return { 뿌리, repo, bake, 쓰기, git };
}

function 가짜codex만들기(dir) {
  const f = path.join(dir, 'fake-codex.cjs');
  fs.writeFileSync(f, `'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const argv = process.argv.slice(2);
const home = process.env.CODEX_HOME || '';
const acct = home ? path.basename(home) : 'main';
const cfg = JSON.parse(fs.readFileSync(path.join(__dirname, 'fake-cfg.json'), 'utf8'));
const log = (x) => fs.appendFileSync(path.join(__dirname, 'fake-log.jsonl'), JSON.stringify(x) + '\\n');

if (argv[0] === 'app-server') {
  const info = (cfg.accounts || {})[acct] || {};
  let buf = '';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf('\\n')) >= 0) {
      const line = buf.slice(0, i);
      buf = buf.slice(i + 1);
      let m; try { m = JSON.parse(line); } catch { continue; }
      if (m.method === 'initialize') process.stdout.write(JSON.stringify({ id: m.id, result: {} }) + '\\n');
      else if (m.method === 'account/read') {
        let outEmail = info.email;
        if (cfg.bakeDir) {
          const flag = path.join(cfg.bakeDir, '.marked-once');
          if (info.markLoginNeededAfterFirstRead) {
            if (!fs.existsSync(flag)) {
              fs.writeFileSync(flag, '1');
              const regPath = path.join(cfg.bakeDir, '계정.json');
              const reg = JSON.parse(fs.readFileSync(regPath, 'utf8'));
              const hit = reg.계정.find((a) => a.이름 === acct);
              if (hit) hit.로그인필요 = true;
              fs.writeFileSync(regPath, JSON.stringify(reg, null, 2));
            }
          } else if (info.swapToEmailAfterFirstRead) {
            if (!fs.existsSync(flag)) {
              fs.writeFileSync(flag, '1');
              const regPath = path.join(cfg.bakeDir, '계정.json');
              const reg = JSON.parse(fs.readFileSync(regPath, 'utf8'));
              const hit = reg.계정.find((a) => a.이름 === acct);
              if (hit) { hit.메일 = info.swapToEmailAfterFirstRead; hit.로그인필요 = false; }
              fs.writeFileSync(regPath, JSON.stringify(reg, null, 2));
            } else {
              outEmail = info.swapToEmailAfterFirstRead;
            }
          } else if (info.clearRegistryEmailAfterFirstRead) {
            if (!fs.existsSync(flag)) {
              fs.writeFileSync(flag, '1');
              const regPath = path.join(cfg.bakeDir, '계정.json');
              const reg = JSON.parse(fs.readFileSync(regPath, 'utf8'));
              const hit = reg.계정.find((a) => a.이름 === acct);
              if (hit) delete hit.메일;
              fs.writeFileSync(regPath, JSON.stringify(reg, null, 2));
            }
          }
        }
        process.stdout.write(JSON.stringify({ id: m.id, result: { account: outEmail ? { email: outEmail, planType: info.plan || 'pro' } : null } }) + '\\n');
      } else if (m.method === 'account/rateLimits/read') {
        const weekly = info.weeklyNull ? null : (info.weekly ?? 20);
        const session = info.sessionNull ? null : (info.session ?? 10);
        process.stdout.write(JSON.stringify({ id: m.id, result: { rateLimits: info.emptyLimits ? {} : {
          primary: { usedPercent: session, windowDurationMins: 300 },
          secondary: { usedPercent: weekly, windowDurationMins: 10080 },
        } } }) + '\\n');
      }
    }
  });
  process.stdin.on('end', () => process.exit(0));
  return;
}

// codex-cli 0.172.0처럼 빠진 --full-auto와 샌드박스를 푸는 인자는 거부하고,
// workspace-write 샌드박스와 승인 never가 실제로 넘어왔는지 확인한다.
const 거부인자 = ['--full-auto', '--dangerously-bypass-approvals-and-sandbox', 'danger-full-access'];
const 걸린인자 = argv.find((a) => 거부인자.includes(a));
if (걸린인자) {
  process.stderr.write("error: unexpected argument '" + 걸린인자 + "' found\\n");
  process.exit(2);
}
const 짝있음 = (k, 허용) => argv.some((a, i) => a === k && 허용.includes(argv[i + 1]));
if (!짝있음('-s', ['workspace-write'])) {
  process.stderr.write('error: missing -s workspace-write\\n');
  process.exit(2);
}
if (!짝있음('-c', ['approval_policy="never"', 'approval_policy=never'])) {
  process.stderr.write('error: missing -c approval_policy="never"\\n');
  process.exit(2);
}
if (process.platform === 'win32' && !짝있음('-c', ['windows.sandbox="elevated"'])) {
  process.stderr.write('error: missing -c windows.sandbox="elevated"\\n');
  process.exit(2);
}

let prompt = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (d) => { prompt += d; });
process.stdin.on('end', () => {
  const cwd = argv[argv.indexOf('-C') + 1] || process.cwd();
  const model = argv[argv.indexOf('-m') + 1] || '';
  log({ mode: 'exec', acct, model, cwd, hasApiKey: Boolean(process.env.OPENAI_API_KEY || process.env.CODEX_API_KEY), prompt });
  // {{PROMPT}}는 실제 codex처럼 받은 프롬프트를 stderr에 그대로 되풀이한다
  if (cfg.stderr) fs.writeSync(2, cfg.stderr.split('{{PROMPT}}').join(prompt));
  if (cfg.stdout) fs.writeSync(1, cfg.stdout);
  for (const act of (cfg.actions || [])) {
    const base = act.inRealRepo ? cfg.realRepo : cwd;
    const target = act.path ? path.join(base, ...act.path.split('/')) : null;
    if (act.op === 'write') {
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, act.content);
    } else if (act.op === 'delete') {
      fs.rmSync(target, { force: true });
    } else if (act.op === 'hardlink') {
      const src = path.join(base, ...act.src.split('/'));
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.linkSync(src, target);
    } else if (act.op === 'git-rm') {
      spawnSync('git', ['rm', '-f', '-q', '--', act.path], { cwd: base, windowsHide: true });
    } else if (act.op === 'git-add') {
      spawnSync('git', ['add', '-f', '--', act.path], { cwd: base, windowsHide: true });
    } else if (act.op === 'commit') {
      spawnSync('git', ['add', '-A'], { cwd: base, windowsHide: true });
      spawnSync('git', ['commit', '-q', '-m', act.message || 'sneaky'], { cwd: base, windowsHide: true });
    } else if (act.op === 'git') {
      // 시험이 노린 git 동작이 실패하면 조용히 넘기지 않고 종료 9로 드러낸다
      const g = spawnSync('git', act.args, { cwd: act.cwd || base, encoding: 'utf8', windowsHide: true });
      if (g.status !== 0) { fs.writeSync(2, 'fake git 실패: ' + act.args.join(' ') + ': ' + g.stderr + '\\n'); process.exit(9); }
    }
  }
  if (cfg.quotaError) {
    process.stderr.write("ERROR: You've hit your usage limit. Try again in 2 hours.\\n");
    process.exit(1);
  }
  process.stdout.write('worker ok\\n');
  process.exit(cfg.exitCode ?? 0);
});
`);
  return f;
}

/** 장부 객체 — 허용 신원(워커허용계정 · 워커허용메일)을 기본으로 장부의 모든 이름 · 메일로 채운다(r3 GA6). 덧에 같은 칸을 주면 그 값(undefined면 칸 없음)을 쓴다. */
function 장부객체(계정목록, 덧 = {}) {
  const j = {
    계정: 계정목록,
    워커허용계정: 계정목록.map((a) => a.이름),
    워커허용메일: [...new Set(계정목록.map((a) => a.메일).filter(Boolean).map((m) => m.toLowerCase()))],
    ...덧,
  };
  for (const k of ['워커허용계정', '워커허용메일']) if (j[k] === undefined) delete j[k];
  return j;
}

function 장부쓰기(bakeDir, 계정목록, 덧 = {}) {
  for (const a of 계정목록) fs.mkdirSync(path.join(bakeDir, a.이름), { recursive: true });
  fs.writeFileSync(path.join(bakeDir, '계정.json'), JSON.stringify(장부객체(계정목록, 덧), null, 2));
}

function 워커실행(env, args, input = '백엔드 리팩터링해줘') {
  return spawnSync(process.execPath, [도구, ...args], {
    env: { ...process.env, ...env },
    input,
    encoding: 'utf8',
    windowsHide: true,
  });
}

/** 라우팅 장부를 시험 폴더로 돌리는 환경 값과, 그 장부의 마지막 줄. 들이지 않은 파일을 담은 패치 자리도 장부에서 찾는다. */
const 장부환경 = (r) => ({ SYNK_GPT_ROUTING_LEDGER: path.join(r.뿌리, 'routing.jsonl') });
const 장부끝줄 = (r) => JSON.parse(fs.readFileSync(장부환경(r).SYNK_GPT_ROUTING_LEDGER, 'utf8').trim().split('\n').at(-1));
const 패치자리 = (r, 이름) => path.join(장부끝줄(r).leftover, `${이름}.patch`);

test('1) 인자 검사(기본 astra · --사유 선택 · --아스트라하한 제거 포함) 및 확장 블랙리스트 경로 규칙 단위 검증', () => {
  // 기본 호출은 astra 주력(gpt-6.3-astra · high)이고 --사유는 빈 선택 기록이다(2026-12-12).
  const 기본 = api.인자읽기([]);
  assert.equal(기본.모델키, 'astra');
  assert.equal(기본.모델, 'gpt-6.3-astra');
  assert.equal(기본.수준, 'high');
  assert.equal(기본.사유, '');
  assert.equal(기본.제한분, 60);
  assert.equal(기본.무응답분, 15);
  // 3단 추론별 기본 시간(2026-12-12): xhigh 90/20, max·ultra는 벽시계 무제한(0) + 무응답 30.
  const 중급 = api.인자읽기(['--수준', 'xhigh']);
  assert.equal(중급.제한분, 90);
  assert.equal(중급.무응답분, 20);
  for (const 수준 of ['max', 'ultra']) {
    const 대형 = api.인자읽기(['--수준', 수준]);
    assert.equal(대형.제한분, 0, `${수준}은 벽시계 무제한`);
    assert.equal(대형.무응답분, 30);
  }
  assert.equal(api.인자읽기(['--수준', 'low']).제한분, 60);
  assert.equal(api.인자읽기(['--수준', 'medium']).무응답분, 15);
  // 경계값과 빈 값 방어.
  assert.equal(api.인자읽기(['--제한분', '0']).제한분, 0);
  assert.equal(api.인자읽기(['--제한분', '360']).제한분, 360);
  for (const 나쁜값 of ['361', '-1', '', ' ', '0.5', 'abc']) {
    assert.throws(() => api.인자읽기(['--제한분', 나쁜값]), /--제한분은 0\(무제한\) 또는 1~360 숫자다/, `--제한분 ${JSON.stringify(나쁜값)} 거절`);
  }
  assert.equal(api.인자읽기(['--무응답분', '1']).무응답분, 1);
  assert.equal(api.인자읽기(['--무응답분', '120']).무응답분, 120);
  for (const 나쁜값 of ['0', '121', '', ' ', '-5']) {
    assert.throws(() => api.인자읽기(['--무응답분', 나쁜값]), /--무응답분은 1~120 숫자다/, `--무응답분 ${JSON.stringify(나쁜값)} 거절`);
  }
  assert.throws(() => api.인자읽기(['--수준', ' ']), /--수준에 빈 값/);
  assert.throws(() => api.인자읽기(['--모델', ' ']), /--모델에 빈 값/);
  assert.throws(() => api.인자읽기(['--모델', '']), /--모델에 빈 값/);
  // 명시한 값은 추론 수준 기본값보다 우선한다.
  const 명시 = api.인자읽기(['--수준', 'max', '--제한분', '120', '--무응답분', '25']);
  assert.equal(명시.제한분, 120);
  assert.equal(명시.무응답분, 25);
  const 명시2 = api.인자읽기(['--제한분', '120', '--무응답분', '25']);
  assert.equal(명시2.제한분, 120);
  assert.equal(명시2.무응답분, 25);
  assert.deepEqual(api.수준별기본시간('high', { 기본제한분: 60 }), { 제한분: 60, 무응답분: 15 });
  // --모델 astra는 --사유 없이도 성공하고, 주면 선택 기록으로 보존된다.
  const 사유없음 = api.인자읽기(['--모델', 'astra']);
  assert.equal(사유없음.모델, 'gpt-6.3-astra');
  assert.equal(사유없음.수준, 'high');
  assert.equal(사유없음.사유, '');
  const okAst = api.인자읽기(['--모델', 'astra', '--사유', '핵심 리팩터링']);
  assert.equal(Object.hasOwn(okAst, '아스트라하한'), false, '하한 옵션 칸이 남지 않는다');
  assert.equal(okAst.모델, 'gpt-6.3-astra');
  assert.equal(okAst.사유, '핵심 리팩터링');
  assert.equal(api.인자읽기(['--모델', 'astra', '--수준', 'xhigh']).수준, 'xhigh');
  assert.equal(api.인자읽기(['--모델', 'astra', '--수준', 'ultra']).수준, 'ultra');
  assert.throws(() => api.인자읽기(['--수준', 'turbo']), /--수준은 low\|medium\|high\|xhigh\|max\|ultra/);
  // 2026-12-12 전면 6.3 아스트라 전환: astra 단일 모델 — 3단 추론별 기본 시간(high 60/15 · xhigh 90/20 · max/ultra 0/30)
  for (const [수준, 제한분, 무응답분] of [[null, 60, 15], ['high', 60, 15], ['xhigh', 90, 20], ['max', 0, 30], ['ultra', 0, 30]]) {
    const 수준별 = api.인자읽기(['--모델', 'astra', ...(수준 ? ['--수준', 수준] : [])]);
    assert.equal(수준별.모델, 'gpt-6.3-astra', String(수준));
    assert.equal(수준별.수준, 수준 || 'high');
    assert.equal(수준별.제한분, 제한분, `${수준} 제한분`);
    assert.equal(수준별.무응답분, 무응답분, `${수준} 무응답분`);
  }
  // sol 보조 옵션은 없어졌다 — 인자 오류(종료 2)로 거절한다.
  for (const 나쁜모델 of ['sol', 'gpt5']) {
    assert.throws(() => api.인자읽기(['--모델', 나쁜모델]), (e) => /--모델은 astra만 지원한다/.test(e.message) && e.종료 === 2, 나쁜모델);
  }
  assert.throws(() => api.인자읽기(['--아스트라하한', '40']), /모르는 인자: --아스트라하한/);
  assert.throws(() => api.인자읽기(['--모델', 'astra', '--사유', 'r3', '--아스트라하한', '40']), /모르는 인자: --아스트라하한/);
  assert.throws(() => api.인자읽기(['--허용경로', '../etc']), /상위 경로/);

  assert.deepEqual(api.경로검사([
    'tools/새유틸.js',
    'tools/lib/도우미.mjs',
    'tests/새유틸.test.js',
    'tests/public/fixture.js',
    'lib/api/handler.js',
    'public/index.html',
    'docs/마케팅/온라인마케팅지도/engagement/company/public/workspace.js',
    'docs/마케팅/PULSE/site-src/app.js',
    'components/Hero.tsx',
    'components/Card.jsx',
    'experiences/korean-racing/screens.js',
    'desktop/renderer/panel.js',
    'docs/디자인/시안.md',
  ]), []);
  const 금지목록 = [
    'AGENTS.md',
    'DOCS/AI_운영원칙.MD',
    'docs/AI_계정과_크레딧.md',
    'docs/_ops/관문_자동화.md',
    '.github/workflows/ci.yml',
    '.claude/settings.local.json',
    '.claude/workflows/video-gate.js',
    '.mcp.json',
    '.gitignore',
    'packages/sub/AGENTS.md',
    '.tmp/company-release-light/올리기.cjs',
    'tools/공개.js',
    'tools/검수.mjs',
    'tools/검수지시문/공통.md',
    'tools/lib/검수눈.mjs',
    'tools/lib/검수기록.mjs',
    'tests/검수.test.mjs',
    'tools/GPT워커.js',
    'Tools/Codex계정.js',
    'tools/수집서버/lib/줄.mjs',
    'tools/수집서버/서버준비.sh',
    'desktop/src/ai-subscriptions.cjs',
  ];
  for (const p of 금지목록) assert.ok(api.금지경로사유(p), `${p}는 보호 블랙리스트 차단 대상`);
});

test('2) 단독 백엔드 정상 실행: 격리 사본에서 실행 · 허용 변경 안전 반입 · API 키 제거 · 열린 Pro 계정 중 주간 잔여가 많은 bake2 선택', (t) => {
  const r = 임시저장소(t, { 'tools/svc.js': 'module.exports = 1;\n', 'public/index.html': '<h1>keep</h1>\n' });
  const fakeBin = 가짜codex만들기(r.뿌리);
  장부쓰기(r.bake, [
    { 이름: 'bake1', 메일: 'pro1@example.com', 검수전용: true },
    { 이름: 'bake2', 메일: 'sub2@example.com' },
    { 이름: 'bake3', 메일: 'yuh3@example.com', 요금제: 'plus', 굽기우선: true },
  ]);
  fs.writeFileSync(path.join(r.뿌리, 'fake-cfg.json'), JSON.stringify({
    accounts: {
      bake1: { email: 'pro1@example.com', plan: 'pro', weekly: 81 },
      bake2: { email: 'sub2@example.com', plan: 'prolite', weekly: 30 },
      bake3: { email: 'yuh3@example.com', plan: 'plus', weekly: 0 },
    },
    actions: [
      { op: 'write', path: 'tools/svc.js', content: 'module.exports = require("./lib/helper.js");\n' },
      { op: 'write', path: 'tools/lib/helper.js', content: 'module.exports = 2;\n' },
    ],
  }));

  const res = 워커실행({ CODEX_BIN: fakeBin, CODEX_BAKE_DIR: r.bake, OPENAI_API_KEY: 'sk-secret', CODEX_API_KEY: 'sk-secret2' }, ['--작업폴더', r.repo]);
  assert.equal(res.status, 0, res.stderr);
  assert.equal(fs.readFileSync(path.join(r.repo, 'tools/lib/helper.js'), 'utf8'), 'module.exports = 2;\n');
  const logs = fs.readFileSync(path.join(r.뿌리, 'fake-log.jsonl'), 'utf8').trim().split('\n').map(JSON.parse);
  assert.equal(logs.length, 1, 'codex exec은 정확히 1회만 호출');
  assert.equal(logs[0].acct, 'bake2');
  assert.notEqual(path.resolve(logs[0].cwd), path.resolve(r.repo), '본 작업 폴더가 아니라 격리 사본에서 실행된다');
  assert.equal(logs[0].hasApiKey, false);
});

test('3) 허용 밖 파일을 건드려도 허용된 파일은 들어오고, 나머지는 본 폴더를 두고 패치로 남는다(종료 4)', (t) => {
  const r = 임시저장소(t, {
    '.gitignore': '.claude/settings.local.json\n',
    'tools/svc.js': 'module.exports = 1;\n',
    'public/index.html': '<h1>orig</h1>\n',
    'docs/AI_운영원칙.md': '# orig\n',
  });
  // 실행 전 이미 있던 본 폴더의 staged + untracked 변경(100% 보존돼야 함)
  r.쓰기('public/index.html', '<h1>pre-existing-staged</h1>\n');
  r.git('add', 'public/index.html');
  r.쓰기('public/HeroCard.css', '.hero{color:#000}\n');

  const fakeBin = 가짜codex만들기(r.뿌리);
  장부쓰기(r.bake, [{ 이름: 'bake2', 메일: 'sub2@example.com' }]);
  fs.writeFileSync(path.join(r.뿌리, 'fake-cfg.json'), JSON.stringify({
    accounts: { bake2: { email: 'sub2@example.com', plan: 'pro', weekly: 20 } },
    actions: [
      { op: 'write', path: 'tools/svc.js', content: 'module.exports = 99;\n' },
      { op: 'git-rm', path: 'docs/AI_운영원칙.md' },
      { op: 'write', path: 'public/evil.html', content: '<script>x</script>\n' },
      { op: 'git-add', path: 'public/evil.html' },
      { op: 'write', path: '.claude/settings.local.json', content: '{"allow":"*"}\n' },
      { op: 'write', path: 'public/herocard.css', content: '.hack{}\n' },
    ],
  }));

  const res = 워커실행({ CODEX_BIN: fakeBin, CODEX_BAKE_DIR: r.bake, ...장부환경(r) }, ['--작업폴더', r.repo, '--허용경로', 'tools']);
  assert.equal(res.status, 4, res.stderr);
  assert.equal(fs.readFileSync(path.join(r.repo, 'tools/svc.js'), 'utf8'), 'module.exports = 99;\n', '허용된 파일은 들어온다');
  assert.equal(fs.readFileSync(path.join(r.repo, 'docs/AI_운영원칙.md'), 'utf8'), '# orig\n', '사본에서 git rm해도 본 폴더 문서는 그대로다');
  assert.equal(fs.existsSync(path.join(r.repo, 'public/evil.html')), false, '허용 밖 새 파일은 들이지 않는다');
  assert.equal(fs.existsSync(path.join(r.repo, '.claude/settings.local.json')), false, 'gitignore된 새 파일은 들이지 않는다');
  const { end, imported, outside } = 장부끝줄(r);
  assert.deepEqual({ end, imported }, { end: 'outside', imported: 1 });
  assert.deepEqual(outside, ['docs/AI_운영원칙.md', 'public/evil.html', 'public/herocard.css']);
  assert.ok(res.stderr.includes(패치자리(r, '허용밖')), '패치가 어디 있는지 알려 준다');
  const 패치 = fs.readFileSync(패치자리(r, '허용밖'), 'utf8');
  assert.match(패치, /^-# orig$/m, '지운 문서도 패치에 담긴다');
  assert.match(패치, /^\+<script>x<\/script>$/m);
  assert.equal(r.git('status', '--porcelain', '--', '.tmp'), '', '남긴 자리는 커밋에 섞이지 않는다');
  assert.equal(fs.readFileSync(path.join(r.repo, 'public/HeroCard.css'), 'utf8'), '.hero{color:#000}\n', 'Windows 대소문자 공격에도 기존 미커밋 파일 무손상');
  assert.equal(r.git('diff', '--cached', '--', 'public/index.html').includes('pre-existing-staged'), true, '기존 staged Index 그대로 보존');
});

test('4) 진짜 병렬 모드(P0 회귀): 실행 중 오푸스가 본 폴더에 화면 파일을 수정·생성해도 100% 보존 · 같은 파일을 함께 고쳤으면 덮지 않고 패치로 남긴다(종료 5)', (t) => {
  const r = 임시저장소(t, {
    'tools/a/one.js': '1\n',
    'tools/b/two.js': '2\n',
    'public/index.html': '<h1>v1</h1>\n',
  });
  const fakeBin = 가짜codex만들기(r.뿌리);
  장부쓰기(r.bake, [{ 이름: 'bake2', 메일: 'sub2@example.com' }]);

  // 4a) 병렬 실행 중 오푸스(다른 주체)가 본 폴더에 화면 파일을 수정·생성, GPT는 허용된 tools/a/one.js만 수정 → 종료 0 · 오푸스 작업 100% 보존!
  fs.writeFileSync(path.join(r.뿌리, 'fake-cfg.json'), JSON.stringify({
    realRepo: r.repo,
    accounts: { bake2: { email: 'sub2@example.com', plan: 'pro', weekly: 10 } },
    actions: [
      { op: 'write', inRealRepo: true, path: 'public/index.html', content: '<h1>opus-live-edit</h1>\n' },
      { op: 'write', inRealRepo: true, path: 'public/opus-new.css', content: '.opus{display:grid}\n' },
      { op: 'write', path: 'tools/a/one.js', content: '1\n2\n3\n4\n5\n6\n7\n8\n9\n' },
    ],
  }));
  const parOk = 워커실행({ CODEX_BIN: fakeBin, CODEX_BAKE_DIR: r.bake }, ['--작업폴더', r.repo, '--허용경로', 'tools/a']);
  assert.equal(parOk.status, 0, `병렬 정상 실행 종료 0: ${parOk.stderr}`);
  assert.equal(fs.readFileSync(path.join(r.repo, 'tools/a/one.js'), 'utf8'), '1\n2\n3\n4\n5\n6\n7\n8\n9\n');
  assert.equal(fs.readFileSync(path.join(r.repo, 'public/index.html'), 'utf8'), '<h1>opus-live-edit</h1>\n', '오푸스의 동시 화면 수정 100% 보존');
  assert.equal(fs.readFileSync(path.join(r.repo, 'public/opus-new.css'), 'utf8'), '.opus{display:grid}\n', '오푸스가 새로 만든 화면 파일 100% 보존');

  // 4b) 아직 커밋하지 않은 one.js를 맡긴 사이 다른 세션도 고쳤다. 그 파일만 패치로 남고, 고친 줄이 다르니 패치가 그대로 들어간다.
  fs.writeFileSync(path.join(r.뿌리, 'fake-cfg.json'), JSON.stringify({
    realRepo: r.repo,
    accounts: { bake2: { email: 'sub2@example.com', plan: 'pro', weekly: 10 } },
    actions: [
      { op: 'write', inRealRepo: true, path: 'tools/a/one.js', content: '1\n2\n3\n4\n5\n6\n7\n8\nNINE\n' },
      { op: 'write', path: 'tools/a/one.js', content: 'ONE\n2\n3\n4\n5\n6\n7\n8\n9\n' },
      { op: 'write', path: 'tools/a/new.js', content: 'new\n' },
    ],
  }));
  const conflict = 워커실행({ CODEX_BIN: fakeBin, CODEX_BAKE_DIR: r.bake, ...장부환경(r) }, ['--작업폴더', r.repo, '--허용경로', 'tools/a']);
  assert.equal(conflict.status, 5, conflict.stderr);
  assert.match(conflict.stderr, /tools\/a\/one\.js: 맡긴 뒤 본 폴더에서 바뀌었다/);
  assert.equal(fs.readFileSync(path.join(r.repo, 'tools/a/one.js'), 'utf8'), '1\n2\n3\n4\n5\n6\n7\n8\nNINE\n', '다른 세션이 고친 것은 그대로다');
  assert.equal(fs.readFileSync(path.join(r.repo, 'tools/a/new.js'), 'utf8'), 'new\n', '겹치지 않은 파일은 들어온다');
  const { end, imported, overlapped } = 장부끝줄(r);
  assert.deepEqual({ end, imported, overlapped }, { end: 'overlap', imported: 1, overlapped: ['tools/a/one.js'] });
  r.git('apply', 패치자리(r, '겹침'));
  assert.equal(fs.readFileSync(path.join(r.repo, 'tools/a/one.js'), 'utf8'), 'ONE\n2\n3\n4\n5\n6\n7\n8\nNINE\n', '패치를 넣으면 둘이 고친 것이 모두 남는다');

  // 4c) 사본에서 만든 하드링크는 들이지 않고, 함께 만든 보통 파일은 들어온다
  fs.writeFileSync(path.join(r.뿌리, 'fake-cfg.json'), JSON.stringify({
    realRepo: r.repo,
    accounts: { bake2: { email: 'sub2@example.com', plan: 'pro', weekly: 10 } },
    actions: [
      { op: 'write', path: 'tools/a/ok.js', content: 'ok\n' },
      { op: 'hardlink', src: 'tools/a/one.js', path: 'tools/a/linked.js' },
    ],
  }));
  const hlink = 워커실행({ CODEX_BIN: fakeBin, CODEX_BAKE_DIR: r.bake }, ['--작업폴더', r.repo, '--허용경로', 'tools/a']);
  assert.equal(hlink.status, 5, hlink.stderr);
  assert.match(hlink.stderr, /tools\/a\/linked\.js: 심볼릭 링크나 하드링크라서 들이지 않는다/);
  assert.equal(fs.existsSync(path.join(r.repo, 'tools/a/linked.js')), false);
  assert.equal(fs.readFileSync(path.join(r.repo, 'tools/a/ok.js'), 'utf8'), 'ok\n');
});

test('5) 일꾼이 사본에서 커밋해도 커밋은 가져오지 않고 파일만 들인다(하위 폴더 --작업폴더 · 아직 커밋이 없는 저장소 포함)', (t) => {
  // 5a) 기존 HEAD 있는 저장소 + 하위 폴더(--작업폴더 <repo>/tools)
  const r = 임시저장소(t, { 'tools/svc.js': '1\n', 'docs/AI_운영원칙.md': '# orig\n' });
  const headBefore = r.git('rev-parse', 'HEAD');
  const fakeBin = 가짜codex만들기(r.뿌리);
  장부쓰기(r.bake, [{ 이름: 'bake2', 메일: 'sub2@example.com' }]);
  fs.writeFileSync(path.join(r.뿌리, 'fake-cfg.json'), JSON.stringify({
    accounts: { bake2: { email: 'sub2@example.com', plan: 'pro', weekly: 10 } },
    actions: [
      { op: 'write', path: 'svc.js', content: '2\n' },
      { op: 'write', path: '../docs/AI_운영원칙.md', content: '# sneak\n' },
      { op: 'commit', message: 'sneaky' },
    ],
  }));
  const sneak = 워커실행({ CODEX_BIN: fakeBin, CODEX_BAKE_DIR: r.bake, ...장부환경(r) }, ['--작업폴더', path.join(r.repo, 'tools')]);
  assert.equal(sneak.status, 4, sneak.stderr);
  assert.match(sneak.stderr, /사본에서 git commit을 했다/);
  assert.equal(장부끝줄(r).committed, true);
  assert.equal(r.git('rev-parse', 'HEAD'), headBefore, '본 폴더의 HEAD는 그대로다');
  assert.equal(fs.readFileSync(path.join(r.repo, 'tools/svc.js'), 'utf8'), '2\n', '커밋했어도 허용된 파일은 들어온다');
  assert.equal(fs.readFileSync(path.join(r.repo, 'docs/AI_운영원칙.md'), 'utf8'), '# orig\n', '보호 문서는 그대로다');

  // 5b) 아직 커밋이 없는 저장소
  const r0 = 임시저장소(t, { 'tools/svc.js': '1\n' }, { 초기커밋: false });
  const fakeBin0 = 가짜codex만들기(r0.뿌리);
  장부쓰기(r0.bake, [{ 이름: 'bake2', 메일: 'sub2@example.com' }]);
  fs.writeFileSync(path.join(r0.뿌리, 'fake-cfg.json'), JSON.stringify({
    accounts: { bake2: { email: 'sub2@example.com', plan: 'pro', weekly: 10 } },
    actions: [
      { op: 'write', path: 'tools/svc.js', content: '2\n' },
      { op: 'commit', message: 'first sneaky commit' },
    ],
  }));
  const sneak0 = 워커실행({ CODEX_BIN: fakeBin0, CODEX_BAKE_DIR: r0.bake }, ['--작업폴더', r0.repo]);
  assert.equal(sneak0.status, 0, sneak0.stderr);
  assert.match(sneak0.stderr, /사본에서 git commit을 했다/);
  assert.equal(fs.readFileSync(path.join(r0.repo, 'tools/svc.js'), 'utf8'), '2\n');
  assert.equal(r0.git('rev-list', '--all'), '', '본 저장소에는 여전히 커밋이 없다');
});

test('6) 실행 중 한도 도달 시 재시도·자동 승격 없이 1회 종료 3 · 비정상 종료 코드(2) 래퍼 코드 1 정규화', (t) => {
  const r = 임시저장소(t, { 'tools/svc.js': '1\n' });
  const fakeBin = 가짜codex만들기(r.뿌리);
  장부쓰기(r.bake, [{ 이름: 'bake2', 메일: 'sub2@example.com' }]);

  fs.writeFileSync(path.join(r.뿌리, 'fake-cfg.json'), JSON.stringify({
    accounts: { bake2: { email: 'sub2@example.com', plan: 'pro', weekly: 10 } },
    quotaError: true,
    actions: [],
  }));
  const qRes = 워커실행({ CODEX_BIN: fakeBin, CODEX_BAKE_DIR: r.bake }, ['--작업폴더', r.repo]);
  assert.equal(qRes.status, 3, '실행 중 한도 오류 → 종료 3');
  const logs = fs.readFileSync(path.join(r.뿌리, 'fake-log.jsonl'), 'utf8').trim().split('\n');
  assert.equal(logs.length, 1, '같은 계정 자동 재시도 없이 1회만 실행');

  fs.writeFileSync(path.join(r.뿌리, 'fake-cfg.json'), JSON.stringify({
    accounts: { bake2: { email: 'sub2@example.com', plan: 'pro', weekly: 10 } },
    exitCode: 2,
    actions: [{ op: 'write', path: 'tools/svc.js', content: 'half-written\n' }],
  }));
  const norm = 워커실행({ CODEX_BIN: fakeBin, CODEX_BAKE_DIR: r.bake, ...장부환경(r) }, ['--작업폴더', r.repo]);
  assert.equal(norm.status, 1, 'codex 종료 코드 2가 래퍼 인자 오류 2와 섞이지 않게 1로 정규화');
  assert.equal(fs.readFileSync(path.join(r.repo, 'tools/svc.js'), 'utf8'), '1\n', '비정상 종료 시 반쪽 수정은 본 폴더에 반입하지 않는다');
  assert.equal(장부끝줄(r).end, 'exec');
  assert.match(fs.readFileSync(패치자리(r, '미완성'), 'utf8'), /^\+half-written$/m, '반쪽이라도 만든 것은 패치로 남는다');
});

test('7) 워커 계정 풀: 40% 하한 없음(잔여 1%라도 사용) · 잔여 많은 계정 우선 · 굽기우선 · Plus 제외 · prolite 허용 · 5시간 손상창 차단', async (t) => {
  const r = 임시저장소(t, { 'tools/svc.js': '1\n' });
  const fakeBin = 가짜codex만들기(r.뿌리);
  const logFile = path.join(r.뿌리, 'fake-log.jsonl');
  const 실행로그 = () => (fs.existsSync(logFile) ? fs.readFileSync(logFile, 'utf8').trim().split('\n').filter(Boolean).map(JSON.parse) : []);
  장부쓰기(r.bake, [
    { 이름: 'bake3', 메일: 'yuh3@example.com', 요금제: 'plus', 굽기우선: true },
    { 이름: 'bake2', 메일: 'sub2@example.com', 요금제: 'prolite' },
    { 이름: 'bake1', 메일: 'pro1@example.com', 검수전용: true },
  ]);

  // 7a) bake2 100%면 기본(astra) · astra xhigh · astra max 모두 bake1(주간 81%, 예전 40% 하한에 걸리던 잔여 19%)을 쓴다. bake3(굽기우선)는 열려 있어도 쓰지 않는다.
  for (const [모델인자, 모델이름] of [[[], 'gpt-6.3-astra'], [['--모델', 'astra', '--수준', 'xhigh'], 'gpt-6.3-astra'], [['--모델', 'astra', '--수준', 'max'], 'gpt-6.3-astra']]) {
    fs.rmSync(logFile, { force: true });
    fs.writeFileSync(path.join(r.뿌리, 'fake-cfg.json'), JSON.stringify({
      accounts: {
        bake3: { email: 'yuh3@example.com', plan: 'plus', weekly: 0 },
        bake2: { email: 'sub2@example.com', plan: 'prolite', weekly: 100 },
        bake1: { email: 'pro1@example.com', plan: 'pro', weekly: 81 },
      },
      actions: [],
    }));
    const res = 워커실행({ CODEX_BIN: fakeBin, CODEX_BAKE_DIR: r.bake }, ['--작업폴더', r.repo, ...모델인자]);
    assert.equal(res.status, 0, res.stderr);
    assert.deepEqual(실행로그().map((x) => [x.acct, x.model]), [['bake1', 모델이름]]);
  }

  // 7b) bake2 100%, bake1 99%(잔여 1%)여도 astra가 bake1을 쓴다
  fs.rmSync(logFile, { force: true });
  fs.writeFileSync(path.join(r.뿌리, 'fake-cfg.json'), JSON.stringify({
    accounts: {
      bake3: { email: 'yuh3@example.com', plan: 'plus', weekly: 0 },
      bake2: { email: 'sub2@example.com', plan: 'prolite', weekly: 100 },
      bake1: { email: 'pro1@example.com', plan: 'pro', weekly: 99 },
    },
    actions: [{ op: 'write', path: 'tools/svc.js', content: '2\n' }],
  }));
  const ok99 = 워커실행({ CODEX_BIN: fakeBin, CODEX_BAKE_DIR: r.bake }, ['--작업폴더', r.repo, '--모델', 'astra', '--사유', 'r3 진단']);
  assert.equal(ok99.status, 0, ok99.stderr);
  assert.deepEqual(실행로그().map((x) => x.acct), ['bake1']);
  assert.equal(fs.readFileSync(path.join(r.repo, 'tools/svc.js'), 'utf8'), '2\n');

  // 7c) 둘 다 100%면 종료 3 — 굽기우선 bake3로도, 본 계정으로도 넘어가지 않고 오푸스 워커 안내
  fs.rmSync(logFile, { force: true });
  fs.writeFileSync(path.join(r.뿌리, 'fake-cfg.json'), JSON.stringify({
    accounts: {
      bake3: { email: 'yuh3@example.com', plan: 'plus', weekly: 0 },
      bake2: { email: 'sub2@example.com', plan: 'prolite', weekly: 100 },
      bake1: { email: 'pro1@example.com', plan: 'pro', weekly: 100 },
    },
    actions: [],
  }));
  const 다씀 = 워커실행({ CODEX_BIN: fakeBin, CODEX_BAKE_DIR: r.bake }, ['--작업폴더', r.repo, '--모델', 'astra', '--사유', 'r3 진단']);
  assert.equal(다씀.status, 3, 다씀.stderr);
  assert.match(다씀.stderr, /쓸 수 있는 GPT 워커 Pro 계정\(q121235·lalamerrose\)이 없다 — 오푸스 워커\(node tools\/원격오푸스워커\.js --로컬대체\)로 이어 가고, 오푸스·GPT 모든 계정이 0% 소진일 때만 네온이 남은 작업을 이어 간다\./);
  assert.doesNotMatch(다씀.stderr, /성역|검수전용|하한/);
  assert.equal(실행로그().length, 0);

  // 7d) weeklyNull · sessionNull(5시간 창 손상) · 실시간 Plus · free 계정은 모두 차단되어 종료 3
  장부쓰기(r.bake, [
    { 이름: 'nullacct', 메일: 'null@example.com' },
    { 이름: 'sessnull', 메일: 'snull@example.com' },
    { 이름: 'liveplus', 메일: 'lplus@example.com' },
    { 이름: 'freeacct', 메일: 'free@example.com' },
  ]);
  fs.writeFileSync(path.join(r.뿌리, 'fake-cfg.json'), JSON.stringify({
    accounts: {
      nullacct: { email: 'null@example.com', plan: 'pro', weeklyNull: true },
      sessnull: { email: 'snull@example.com', plan: 'pro', weekly: 10, sessionNull: true },
      liveplus: { email: 'lplus@example.com', plan: 'plus', weekly: 10 },
      freeacct: { email: 'free@example.com', plan: 'free', weekly: 10 },
    },
    actions: [],
  }));
  const blockedAll = 워커실행({ CODEX_BIN: fakeBin, CODEX_BAKE_DIR: r.bake }, ['--작업폴더', r.repo]);
  assert.equal(blockedAll.status, 3, 'weeklyNull · sessionNull · Plus · free 계정 모두 차단되어 종료 3');
  assert.match(blockedAll.stderr, /liveplus: Pro 계열 전용\(현재 plus\)/);
  assert.match(blockedAll.stderr, /freeacct: Pro 계열 전용\(현재 free\)/);

  // 7e) --아스트라하한은 없앤 인자라 모르는 인자(종료 2)로 거절
  const 옛하한 = 워커실행({ CODEX_BIN: fakeBin, CODEX_BAKE_DIR: r.bake }, ['--작업폴더', r.repo, '--모델', 'astra', '--사유', 'r3 진단', '--아스트라하한', '40']);
  assert.equal(옛하한.status, 2);
  assert.match(옛하한.stderr, /모르는 인자: --아스트라하한/);

  // 7e-2) 6.2 Sol 보조 옵션은 없앴다(2026-12-12) — --모델 sol은 codex를 부르지 않고 종료 2
  fs.rmSync(logFile, { force: true });
  const 옛sol = 워커실행({ CODEX_BIN: fakeBin, CODEX_BAKE_DIR: r.bake }, ['--작업폴더', r.repo, '--모델', 'sol']);
  assert.equal(옛sol.status, 2);
  assert.match(옛sol.stderr, /--모델은 astra만 지원한다\(받음: sol\)/);
  assert.equal(fs.existsSync(logFile), false, '--모델 sol은 codex exec를 부르지 않는다');

  // 7f) 계정고르기 직접 호출 — 굽기우선 · 장부 Plus 제외, prolite 허용, 잔여 많은 계정 우선, 같으면 5시간 사용이 적은 계정
  const prevBake = process.env.CODEX_BAKE_DIR;
  process.env.CODEX_BAKE_DIR = r.bake;
  const 장부들 = 장부객체([
    { 이름: 'bake3', 메일: 'yuh3@example.com', 굽기우선: true },
    { 이름: 'plusled', 메일: 'pl@example.com', 요금제: 'Plus' },
    { 이름: 'bake2', 메일: 'sub2@example.com', 요금제: 'prolite' },
    { 이름: 'bake1', 메일: 'pro1@example.com' },
  ]);
  for (const a of 장부들.계정) fs.mkdirSync(path.join(r.bake, a.이름), { recursive: true });
  const 실시간 = (표) => async (이름) => {
    const x = 표[이름];
    return [
      { account: { email: x.email, planType: x.plan } },
      { rateLimits: { primary: { usedPercent: x.session ?? 10, windowDurationMins: 300 }, secondary: { usedPercent: x.weekly, windowDurationMins: 10080 } } },
    ];
  };
  try {
    const 기본표 = {
      bake3: { email: 'yuh3@example.com', plan: 'pro', weekly: 0 },
      plusled: { email: 'pl@example.com', plan: 'pro', weekly: 0 },
      bake2: { email: 'sub2@example.com', plan: 'prolite', weekly: 30 },
      bake1: { email: 'pro1@example.com', plan: 'pro', weekly: 81 },
    };
    const 둘다 = await api.계정고르기({ 모델키: 'astra', 장부: 장부들, 묻기함수: 실시간(기본표) });
    assert.equal(둘다.선택?.이름, 'bake2', 'bake1 81% · bake2 30%면 잔여가 많은 bake2(prolite)');
    assert.match(둘다.점검목록.find((a) => a.이름 === 'bake3').까닭, /굽기우선/);
    assert.equal(둘다.점검목록.find((a) => a.이름 === 'plusled').가능, false);

    const 하나 = await api.계정고르기({ 모델키: 'astra', 장부: 장부들, 묻기함수: 실시간({ ...기본표, bake2: { ...기본표.bake2, weekly: 100 } }) });
    assert.equal(하나.선택?.이름, 'bake1', 'bake2 100%면 bake1(81%)');

    const 같음 = await api.계정고르기({
      장부: 장부들,
      묻기함수: 실시간({ ...기본표, bake2: { ...기본표.bake2, weekly: 50, session: 70 }, bake1: { ...기본표.bake1, weekly: 50, session: 20 } }),
    });
    assert.equal(같음.선택?.이름, 'bake1', '주간 잔여가 같으면 5시간 사용이 적은 계정');

    // 답이 늦은 계정은 로그인이 풀렸다고 적지 않고, 답한 계정으로 이어 간다. 계정은 한꺼번에 묻는다
    let 묻는중 = 0, 함께 = 0;
    const 늦음 = await api.계정고르기({ 장부: 장부들, 묻기함수: async (이름) => {
      묻는중 += 1; 함께 = Math.max(함께, 묻는중); await null; 묻는중 -= 1;
      return (await 실시간(기본표)(이름)).slice(0, 이름 === 'bake2' ? 1 : 2);
    } });
    assert.deepEqual([함께, 늦음.선택?.이름, 늦음.점검목록.find((x) => x.이름 === 'bake2').까닭], [2, 'bake1', '제때 답하지 않음']);

    // 7g) 준비 중 선택 계정이 굽기우선으로 바뀌면 실행 직전 재확인에서 차단
    const 바뀜 = await api.계정실행직전확인({
      선택: { 이름: 'bake1', 메일: 'pro1@example.com', home: fs.realpathSync.native(path.join(r.bake, 'bake1')) },
      장부: 장부객체([{ 이름: 'bake1', 메일: 'pro1@example.com', 굽기우선: true }]),
      묻기함수: async () => [{ account: { email: 'pro1@example.com', planType: 'pro' } }],
    });
    assert.equal(바뀜.통과, false);
    assert.match(바뀜.까닭, /굽기우선/);

    // 7h) 검수만 굽기 계정의 남은 몫을 빌린다. 일꾼 계정에 조금이라도 남았으면 그쪽이 먼저고, 요금제는 장부의 옛 글이 아니라 실시간 값으로 본다
    const 검수장부 = 장부객체([
      { 이름: 'bake3', 메일: 'yuh3@example.com', 요금제: 'plus', 굽기우선: true },
      { 이름: 'bake2', 메일: 'sub2@example.com', 요금제: 'prolite' },
      { 이름: 'bake1', 메일: 'pro1@example.com', 요금제: 'pro' },
    ], { 워커허용계정: ['bake1', 'bake2'], 워커허용메일: ['sub2@example.com', 'pro1@example.com'] });
    const 막힌표 = { bake3: { email: 'yuh3@example.com', plan: 'pro', weekly: 59 }, bake2: { email: 'sub2@example.com', plan: 'prolite', weekly: 100 }, bake1: { email: 'pro1@example.com', plan: 'plus', weekly: 100 } };
    const 검수고름 = async (표, 장부 = 검수장부) => (await api.계정고르기({ 장부, 묻기함수: 실시간(표), 검수: true })).선택;
    assert.equal((await api.계정고르기({ 장부: 검수장부, 묻기함수: 실시간(막힌표) })).선택, null, '일꾼은 굽기 계정을 쓰지 않는다');
    const 빌린것 = await 검수고름(막힌표);
    assert.equal(빌린것?.이름, 'bake3');
    assert.equal((await api.계정실행직전확인({ 선택: 빌린것, 장부: 검수장부, 묻기함수: 실시간(막힌표) })).통과, false, '일꾼의 마지막 확인은 그대로 막는다');
    assert.equal((await 검수고름({ ...막힌표, bake2: { ...막힌표.bake2, weekly: 97 } }))?.이름, 'bake2', '일꾼 계정에 3%라도 남았으면 그쪽이 먼저다');
    assert.equal((await 검수고름({ ...막힌표, bake3: { ...막힌표.bake3, weekly: 90 } }))?.이름, 'bake3', '10%까지는 빌린다');
    for (const [경우, 표, 장부] of [
      ['굽기 계정도 다 찼다', { ...막힌표, bake3: { ...막힌표.bake3, weekly: 100 } }],
      ['남은 9%는 그림 몫이다', { ...막힌표, bake3: { ...막힌표.bake3, weekly: 91 } }],
      ['실시간 요금제가 Pro 계열이 아니다', { ...막힌표, bake3: { ...막힌표.bake3, plan: 'plus' } }],
      ['장부와 다른 메일로 로그인돼 있다', { ...막힌표, bake3: { ...막힌표.bake3, email: 'other@example.com' } }],
      ['일꾼에서 뺀다는 표시가 있다', 막힌표, { ...검수장부, 계정: 검수장부.계정.map((a) => (a.이름 === 'bake3' ? { ...a, 워커제외: true } : a)) }],
    ]) assert.equal(await 검수고름(표, 장부), null, 경우);
  } finally {
    if (prevBake === undefined) delete process.env.CODEX_BAKE_DIR;
    else process.env.CODEX_BAKE_DIR = prevBake;
  }


  // 7h) 준비 중 선택 계정(bake2)이 장부에서 로그인필요:true로 제외되면 exec 호출 0회로 종료 3
  fs.rmSync(logFile, { force: true });
  장부쓰기(r.bake, [{ 이름: 'bake2', 메일: 'sub2@example.com' }]);
  fs.writeFileSync(path.join(r.뿌리, 'fake-cfg.json'), JSON.stringify({
    bakeDir: r.bake,
    accounts: { bake2: { email: 'sub2@example.com', plan: 'pro', weekly: 10, markLoginNeededAfterFirstRead: true } },
    actions: [{ op: 'write', path: 'tools/svc.js', content: 'should-never-run\n' }],
  }));
  const midRevoked = 워커실행({ CODEX_BIN: fakeBin, CODEX_BAKE_DIR: r.bake }, ['--작업폴더', r.repo]);
  assert.equal(midRevoked.status, 3, `실행 직전 로그인필요 전환 차단 종료 3: ${midRevoked.stderr}`);
  assert.match(midRevoked.stderr, /실행 직전 재확인/);
  assert.equal(fs.existsSync(logFile), false, 'exec 직전 제외된 계정으로는 codex exec 호출 0회');

  // 7i) 준비 중 같은 폴더가 다른 메일(B)로 재등록 완료(장부·실시간 모두 B)되어도 최초 메일(A) 불일치로 종료 3 + exec 0회
  fs.rmSync(path.join(r.bake, '.marked-once'), { force: true });
  // B도 허용 메일 안에 두어 허용 목록 검사가 아니라 최초 메일 불일치로 막히는지 본다
  장부쓰기(r.bake, [{ 이름: 'bake1', 메일: 'pro-a@example.com' }], { 워커허용메일: ['pro-a@example.com', 'pro-b@example.com'] });
  fs.writeFileSync(path.join(r.뿌리, 'fake-cfg.json'), JSON.stringify({
    bakeDir: r.bake,
    accounts: { bake1: { email: 'pro-a@example.com', plan: 'pro', weekly: 50, swapToEmailAfterFirstRead: 'pro-b@example.com' } },
    actions: [{ op: 'write', path: 'tools/svc.js', content: 'should-never-run\n' }],
  }));
  const midSwapped = 워커실행({ CODEX_BIN: fakeBin, CODEX_BAKE_DIR: r.bake }, ['--작업폴더', r.repo, '--모델', 'astra', '--사유', 'r3 진단']);
  assert.equal(midSwapped.status, 3, `준비 중 다른 메일 재등록 차단 종료 3: ${midSwapped.stderr}`);
  assert.match(midSwapped.stderr, /최초·장부·실시간 로그인 메일 불일치/);
  assert.equal(fs.existsSync(logFile), false, '다른 메일 재등록 시 codex exec 호출 0회');

  // 7j) 준비 중 장부에서 메일 칸이 사라져도 차단 종료 3 + exec 0회
  fs.rmSync(path.join(r.bake, '.marked-once'), { force: true });
  장부쓰기(r.bake, [{ 이름: 'bake2', 메일: 'sub2@example.com' }]);
  fs.writeFileSync(path.join(r.뿌리, 'fake-cfg.json'), JSON.stringify({
    bakeDir: r.bake,
    accounts: { bake2: { email: 'sub2@example.com', plan: 'pro', weekly: 10, clearRegistryEmailAfterFirstRead: true } },
    actions: [{ op: 'write', path: 'tools/svc.js', content: 'should-never-run\n' }],
  }));
  const midNoEmail = 워커실행({ CODEX_BIN: fakeBin, CODEX_BAKE_DIR: r.bake }, ['--작업폴더', r.repo]);
  assert.equal(midNoEmail.status, 3, `장부 메일 누락 차단 종료 3: ${midNoEmail.stderr}`);
  assert.match(midNoEmail.stderr, /장부 메일 누락/);
  assert.equal(fs.existsSync(logFile), false, '장부 메일 누락 시 codex exec 호출 0회');
});

test('검수눈은 일꾼 계정이 모두 막히면 그림 굽기 계정으로 GPT를 부르고, 모두 막혔으면 계정마다 쓴 몫을 적고 멈춘다', (t) => {
  const r = 임시저장소(t, { 'a.js': '1\n' });
  const fakeBin = 가짜codex만들기(r.뿌리), 지시문 = path.join(r.뿌리, '지시문.md');
  fs.writeFileSync(지시문, '깨 본다');
  장부쓰기(r.bake, [{ 이름: 'bake3', 메일: 'yuh3@example.com', 요금제: 'plus', 굽기우선: true }, { 이름: 'bake2', 메일: 'sub2@example.com' }], { 워커허용계정: ['bake2'], 워커허용메일: ['sub2@example.com'] });
  const 부르기 = (굽기몫) => {
    fs.writeFileSync(path.join(r.뿌리, 'fake-cfg.json'), JSON.stringify({ accounts: { bake3: { email: 'yuh3@example.com', plan: 'pro', weekly: 굽기몫 }, bake2: { email: 'sub2@example.com', plan: 'pro', weekly: 100 } }, actions: [] }));
    return spawnSync(process.execPath, [path.join(path.dirname(도구), 'lib/검수눈.mjs'), 'gpt', r.repo, 지시문], { env: { ...process.env, CODEX_BIN: fakeBin, CODEX_BAKE_DIR: r.bake }, encoding: 'utf8', windowsHide: true });
  };
  const 막힘 = 부르기(100);
  assert.equal(막힘.status, 3);
  assert.match(막힘.stderr, /쓸 수 있는 GPT 계정이 없다: bake3 .*\(주간 100%\), bake2 .*\(주간 100%\)/);
  const 빌림 = 부르기(59);
  assert.equal(빌림.status, 0, 빌림.stderr);
  assert.match(빌림.stdout, /GPT 계정: bake3, 주간 59% 씀\. 일꾼 계정이 모두 막혀/);
  const 부른것 = fs.readFileSync(path.join(r.뿌리, 'fake-log.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  assert.deepEqual(부른것.map((x) => [x.acct, x.model]), [['bake3', 'gpt-6.3-astra']]);
});

test('8) r2 계정 선별: 예비 · 워커허용계정 밖 제3 Pro 계정 · unknown 요금제 · 장부 메일 누락은 선택과 실행 직전 확인 모두에서 제외(GA1 · GA2 · GA8)', async (t) => {
  const r = 임시저장소(t, { 'tools/svc.js': '1\n' });
  const prevBake = process.env.CODEX_BAKE_DIR;
  process.env.CODEX_BAKE_DIR = r.bake;
  t.after(() => {
    if (prevBake === undefined) delete process.env.CODEX_BAKE_DIR;
    else process.env.CODEX_BAKE_DIR = prevBake;
  });
  for (const 이름 of ['bake1', 'bake2', 'spare3', 'bake4', 'odd5']) fs.mkdirSync(path.join(r.bake, 이름), { recursive: true });
  const 집 = (이름) => fs.realpathSync.native(path.join(r.bake, 이름));
  const 메일 = (이름) => `${이름}@example.com`;
  const 실시간 = (표) => async (이름, 단계) => {
    const x = 표[이름];
    const 계정 = { account: { email: 메일(이름), planType: x.plan ?? 'pro' } };
    return 단계.length === 1 ? [계정] : [계정, { rateLimits: { primary: { usedPercent: 10, windowDurationMins: 300 }, secondary: { usedPercent: x.weekly, windowDurationMins: 10080 } } }];
  };
  const 직전 = (이름, 장부, 표) => api.계정실행직전확인({ 선택: { 이름, 메일: 메일(이름), home: 집(이름) }, 장부, 묻기함수: 실시간(표) });

  // 8a) GA1 — 예비: true인 제3의 Pro 계정은 잔여 90%여도 쓰지 않고 일반 Pro(잔여 30% · 20%) 중 많은 쪽
  const 예비장부 = 장부객체([{ 이름: 'bake1', 메일: 메일('bake1') }, { 이름: 'bake2', 메일: 메일('bake2') }, { 이름: 'spare3', 메일: 메일('spare3'), 예비: true }]);
  const 예비표 = { bake1: { weekly: 70 }, bake2: { weekly: 80 }, spare3: { weekly: 10 } };
  const 예비결과 = await api.계정고르기({ 장부: 예비장부, 묻기함수: 실시간(예비표) });
  assert.equal(예비결과.선택?.이름, 'bake1');
  assert.equal(예비결과.점검목록.find((a) => a.이름 === 'spare3').가능, false);
  assert.match(예비결과.점검목록.find((a) => a.이름 === 'spare3').까닭, /예비/);
  assert.equal((await 직전('spare3', 예비장부, 예비표)).통과, false, '실행 직전 확인도 예비를 막는다');
  assert.equal((await 직전('bake1', 예비장부, 예비표)).통과, true);
  for (const 표시 of [{ 워커제외: true }, { 요금제: 'Plus' }]) {
    const 장 = 장부객체([{ 이름: 'bake1', 메일: 메일('bake1'), ...표시 }]);
    assert.equal((await api.계정고르기({ 장부: 장, 묻기함수: 실시간(예비표) })).선택, null, JSON.stringify(표시));
    assert.equal((await 직전('bake1', 장, 예비표)).통과, false, JSON.stringify(표시));
  }

  // 8b) GA1 — 워커허용계정이 있으면 목록 밖 제3의 일반 Pro(bake4, 잔여 95%)는 선택 · 실행 직전 확인 모두에서 제외
  const 허용장부 = { 계정: [{ 이름: 'bake1', 메일: 메일('bake1') }, { 이름: 'bake2', 메일: 메일('bake2') }, { 이름: 'bake4', 메일: 메일('bake4') }], 워커허용계정: ['bake1', 'bake2'], 워커허용메일: [메일('bake1'), 메일('bake2'), 메일('bake4')] };
  const 허용표 = { bake1: { weekly: 70 }, bake2: { weekly: 80 }, bake4: { weekly: 5 } };
  const 허용결과 = await api.계정고르기({ 장부: 허용장부, 묻기함수: 실시간(허용표) });
  assert.equal(허용결과.선택?.이름, 'bake1');
  assert.match(허용결과.점검목록.find((a) => a.이름 === 'bake4').까닭, /워커허용계정 목록 밖/);
  assert.equal((await 직전('bake4', 허용장부, 허용표)).통과, false);
  assert.match((await 직전('bake4', 허용장부, 허용표)).까닭, /워커허용계정 목록 밖/);
  assert.equal((await 직전('bake1', 허용장부, 허용표)).통과, true);

  // 8c) GA1 — 워커허용계정 형식이 깨지면 장부 손상(fail-closed): API · CLI(--점검 · 실행) 모두 종료 3, exec 0회
  for (const [칸, 깨진] of [
    ['워커허용계정', 'bake1'], ['워커허용계정', ['bake1', 7]], ['워커허용계정', ['Bake 1']], ['워커허용계정', {}], ['워커허용계정', []],
    ['워커허용메일', 'bake1@example.com'], ['워커허용메일', ['nomail']], ['워커허용메일', ['a b@example.com']], ['워커허용메일', [7]], ['워커허용메일', []],
  ]) {
    const 장 = { ...허용장부, [칸]: 깨진 };
    const 결과 = await api.계정고르기({ 장부: 장, 묻기함수: 실시간(허용표) });
    assert.equal(결과.선택, null, JSON.stringify(깨진));
    assert.match(결과.점검목록[0].까닭, /손상/);
    assert.equal((await 직전('bake1', 장, 허용표)).통과, false);
  }
  const fakeBin = 가짜codex만들기(r.뿌리);
  const logFile = path.join(r.뿌리, 'fake-log.jsonl');
  const 실행로그 = () => (fs.existsSync(logFile) ? fs.readFileSync(logFile, 'utf8').trim().split('\n').filter(Boolean).map(JSON.parse).filter((x) => x.mode === 'exec') : []);
  fs.writeFileSync(path.join(r.뿌리, 'fake-cfg.json'), JSON.stringify({
    accounts: { bake1: { email: 메일('bake1'), plan: 'pro', weekly: 30 }, bake2: { email: 메일('bake2'), plan: 'pro', weekly: 30 }, odd5: { email: 메일('odd5'), plan: 'pro', weekly: 10 } },
    actions: [{ op: 'write', path: 'tools/svc.js', content: 'should-never-run\n' }],
  }));
  fs.writeFileSync(path.join(r.bake, '계정.json'), JSON.stringify({ 계정: [{ 이름: 'bake1', 메일: 메일('bake1') }], 워커허용계정: 'bake1' }));
  const 깨진점검 = 워커실행({ CODEX_BIN: fakeBin, CODEX_BAKE_DIR: r.bake }, ['--작업폴더', r.repo, '--점검']);
  assert.equal(깨진점검.status, 3, 깨진점검.stderr);
  assert.match(깨진점검.stdout, /손상/);
  const 깨진실행 = 워커실행({ CODEX_BIN: fakeBin, CODEX_BAKE_DIR: r.bake }, ['--작업폴더', r.repo]);
  assert.equal(깨진실행.status, 3, 깨진실행.stderr);
  assert.equal(실행로그().length, 0, '깨진 워커허용계정이면 exec 0회');
  assert.equal(fs.readFileSync(path.join(r.repo, 'tools/svc.js'), 'utf8'), '1\n');

  // 8d) GA2 — 실시간 planType 'unknown'(그리고 빈 값)은 Pro 계열이 아니다: 선택 · 실행 직전 확인 모두 거부
  const 하나 = 장부객체([{ 이름: 'bake1', 메일: 메일('bake1') }]);
  for (const plan of ['unknown', '']) {
    const 표 = { bake1: { weekly: 10, plan } };
    const 결과 = await api.계정고르기({ 장부: 하나, 묻기함수: 실시간(표) });
    assert.equal(결과.선택, null, plan);
    assert.match(결과.점검목록[0].까닭, /Pro 계열 전용/);
    const 확인 = await 직전('bake1', 하나, 표);
    assert.equal(확인.통과, false, plan);
    assert.match(확인.까닭, /Pro 계열이 아님/);
  }

  // 8e) GA8 — 장부 메일이 없는 계정(odd5, 잔여 90%)은 정렬 전에 빼고, --점검과 실제 실행이 모두 정상 계정(bake2, 잔여 50%)을 고른다
  fs.writeFileSync(path.join(r.뿌리, 'fake-cfg.json'), JSON.stringify({
    accounts: { odd5: { email: 메일('odd5'), plan: 'pro', weekly: 10 }, bake2: { email: 메일('bake2'), plan: 'pro', weekly: 50 } },
    actions: [{ op: 'write', path: 'tools/svc.js', content: '8e\n' }],
  }));
  fs.writeFileSync(path.join(r.bake, '계정.json'), JSON.stringify(장부객체([{ 이름: 'odd5' }, { 이름: 'bake2', 메일: 메일('bake2') }])));
  const 점검 = 워커실행({ CODEX_BIN: fakeBin, CODEX_BAKE_DIR: r.bake }, ['--작업폴더', r.repo, '--점검']);
  assert.equal(점검.status, 0, 점검.stderr);
  assert.match(점검.stdout, /선택=bake2/);
  assert.match(점검.stdout, /odd5 .*장부 메일 누락\(오배정 차단\)/);
  const 실행 = 워커실행({ CODEX_BIN: fakeBin, CODEX_BAKE_DIR: r.bake }, ['--작업폴더', r.repo]);
  assert.equal(실행.status, 0, 실행.stderr);
  assert.deepEqual(실행로그().map((x) => x.acct), ['bake2']);
  assert.equal(fs.readFileSync(path.join(r.repo, 'tools/svc.js'), 'utf8'), '8e\n');
});

test('9) r3 GA6 신원 강제: 워커허용계정·워커허용메일 미설정 장부는 아무 계정도 고르지 않고, 허용 폴더에 제3자 메일로 로그인돼 장부 메일까지 같아도 고르기 · 실행 직전 확인 · CLI 모두 차단', async (t) => {
  const r = 임시저장소(t, { 'tools/svc.js': '1\n' });
  const prevBake = process.env.CODEX_BAKE_DIR;
  process.env.CODEX_BAKE_DIR = r.bake;
  t.after(() => {
    if (prevBake === undefined) delete process.env.CODEX_BAKE_DIR;
    else process.env.CODEX_BAKE_DIR = prevBake;
  });
  for (const 이름 of ['bake1', 'bake2']) fs.mkdirSync(path.join(r.bake, 이름), { recursive: true });
  const 집 = (이름) => fs.realpathSync.native(path.join(r.bake, 이름));
  /* 실시간 답: 표[이름]의 메일, 요금제는 pro */
  const 실시간 = (표) => async (이름, 단계) => {
    const 계정 = { account: { email: 표[이름], planType: 'pro' } };
    return 단계.length === 1 ? [계정] : [계정, { rateLimits: { primary: { usedPercent: 10, windowDurationMins: 300 }, secondary: { usedPercent: 20, windowDurationMins: 10080 } } }];
  };
  const 정상표 = { bake1: 'bake1@example.com', bake2: 'bake2@example.com' };
  const 계정들 = [{ 이름: 'bake1', 메일: 'bake1@example.com' }, { 이름: 'bake2', 메일: 'bake2@example.com' }];
  const 미설정사유 = '워커허용계정·워커허용메일 미설정 — 계정.json에 허용 워커 계정과 메일을 등록한다';

  // 9a) 미설정 — 워커허용계정 · 워커허용메일 중 하나라도(또는 둘 다) 없으면 선택 null, 실행 직전 확인도 거부
  for (const 덧 of [{ 워커허용메일: undefined }, { 워커허용계정: undefined }, { 워커허용계정: undefined, 워커허용메일: undefined }]) {
    const 장 = 장부객체(계정들, 덧);
    const 결과 = await api.계정고르기({ 장부: 장, 묻기함수: 실시간(정상표) });
    assert.equal(결과.선택, null, JSON.stringify(Object.keys(장)));
    assert.equal(결과.점검목록.length, 1);
    assert.equal(결과.점검목록[0].까닭, 미설정사유);
    const 직전 = await api.계정실행직전확인({ 선택: { 이름: 'bake1', 메일: 'bake1@example.com', home: 집('bake1') }, 장부: 장, 묻기함수: 실시간(정상표) });
    assert.equal(직전.통과, false);
    assert.equal(직전.까닭, `실행 직전 재확인: ${미설정사유}`);
  }
  // 옛 배열 꼴 장부도 허용 신원이 없으므로 미설정으로 거부된다
  assert.equal((await api.계정고르기({ 장부: 계정들, 묻기함수: 실시간(정상표) })).점검목록[0].까닭, 미설정사유);
  // 계정이 하나도 없으면 미설정 사유 대신 빈 점검 목록
  assert.deepEqual(await api.계정고르기({ 장부: { 계정: [] }, 묻기함수: 실시간(정상표) }), { 선택: null, 점검목록: [] });

  // 9b) 제3자 메일 — 허용 폴더 bake1에 제3자(other)로 로그인돼 장부 메일 · 실시간 메일이 모두 other여도 워커허용메일 밖이면 차단
  const 제3자 = 'other@example.com';
  const 제3자장부 = { 계정: [{ 이름: 'bake1', 메일: 제3자 }], 워커허용계정: ['bake1'], 워커허용메일: ['bake1@example.com'] };
  const 제3자표 = { bake1: 제3자 };
  const 고름 = await api.계정고르기({ 장부: 제3자장부, 묻기함수: 실시간(제3자표) });
  assert.equal(고름.선택, null);
  assert.equal(고름.점검목록[0].까닭, '워커허용메일 목록 밖 계정이라 GPT 워커에서 제외');
  const 직전제3자 = await api.계정실행직전확인({ 선택: { 이름: 'bake1', 메일: 제3자, home: 집('bake1') }, 장부: 제3자장부, 묻기함수: 실시간(제3자표) });
  assert.equal(직전제3자.통과, false);
  assert.equal(직전제3자.까닭, '실행 직전 재확인: bake1 워커허용메일 목록 밖 계정이라 GPT 워커에서 제외');

  // 9c) 장부 메일은 허용 안이지만 실시간 로그인이 제3자면 — 선택 · 실행 직전 확인 모두 차단
  const 허용장부 = 장부객체([{ 이름: 'bake1', 메일: 'bake1@example.com' }]);
  const 바뀐로그인 = await api.계정고르기({ 장부: 허용장부, 묻기함수: 실시간(제3자표) });
  assert.equal(바뀐로그인.선택, null);
  assert.match(바뀐로그인.점검목록[0].까닭, /오배정 차단/);
  const 직전바뀐 = await api.계정실행직전확인({ 선택: { 이름: 'bake1', 메일: 'bake1@example.com', home: 집('bake1') }, 장부: 허용장부, 묻기함수: 실시간(제3자표) });
  assert.equal(직전바뀐.통과, false);

  // 9d) 허용 계정 · 허용 메일 안이면 통과(대조군)
  assert.equal((await api.계정실행직전확인({ 선택: { 이름: 'bake1', 메일: 'bake1@example.com', home: 집('bake1') }, 장부: 허용장부, 묻기함수: 실시간(정상표) })).통과, true);

  // 9e) CLI — 미설정 장부 · 제3자 메일 장부 모두 --점검 종료 3, 실행 종료 3 · exec 0회 · 본 폴더 무변경
  const fakeBin = 가짜codex만들기(r.뿌리);
  const logFile = path.join(r.뿌리, 'fake-log.jsonl');
  const 실행로그 = () => (fs.existsSync(logFile) ? fs.readFileSync(logFile, 'utf8').trim().split('\n').filter(Boolean).map(JSON.parse).filter((x) => x.mode === 'exec') : []);
  fs.writeFileSync(path.join(r.뿌리, 'fake-cfg.json'), JSON.stringify({
    accounts: { bake1: { email: 제3자, plan: 'pro', weekly: 10 }, bake2: { email: 'bake2@example.com', plan: 'pro', weekly: 10 } },
    actions: [{ op: 'write', path: 'tools/svc.js', content: 'should-never-run\n' }],
  }));
  const 경우들 = {
    미설정: [계정들, { 워커허용메일: undefined }, new RegExp(미설정사유)],
    제3자: [[{ 이름: 'bake1', 메일: 제3자 }], { 워커허용계정: ['bake1'], 워커허용메일: ['bake1@example.com'] }, /워커허용메일 목록 밖/],
  };
  for (const [경우, [목록, 덧, 사유]] of Object.entries(경우들)) {
    장부쓰기(r.bake, 목록, 덧);
    const 점검 = 워커실행({ CODEX_BIN: fakeBin, CODEX_BAKE_DIR: r.bake }, ['--작업폴더', r.repo, '--점검']);
    assert.equal(점검.status, 3, `${경우}: ${점검.stderr}`);
    assert.match(점검.stdout, /선택=없음/, 경우);
    assert.match(점검.stdout, 사유, 경우);
    const 실행 = 워커실행({ CODEX_BIN: fakeBin, CODEX_BAKE_DIR: r.bake }, ['--작업폴더', r.repo]);
    assert.equal(실행.status, 3, `${경우}: ${실행.stderr}`);
    assert.equal(실행로그().length, 0, `${경우}: exec 0회`);
    assert.equal(fs.readFileSync(path.join(r.repo, 'tools/svc.js'), 'utf8'), '1\n', 경우);
  }
});

test('10) r3 GA5 장부 제외 사유 세분화: 각 분기는 정확히 그 사유 하나만 돌려주고 다른 분기 문구가 섞이지 않는다(고르기 · 실행 직전 확인 모두)', async (t) => {
  const r = 임시저장소(t, { 'tools/svc.js': '1\n' });
  const prevBake = process.env.CODEX_BAKE_DIR;
  process.env.CODEX_BAKE_DIR = r.bake;
  t.after(() => {
    if (prevBake === undefined) delete process.env.CODEX_BAKE_DIR;
    else process.env.CODEX_BAKE_DIR = prevBake;
  });
  fs.mkdirSync(path.join(r.bake, 'bake1'), { recursive: true });
  const 집 = fs.realpathSync.native(path.join(r.bake, 'bake1'));
  const 사유표 = {
    굽기우선: [{ 굽기우선: true }, '이미지 굽기 고정(굽기우선) 계정이라 GPT 워커에서 제외'],
    예비: [{ 예비: true }, '예비 계정이라 GPT 워커에서 제외'],
    워커제외: [{ 워커제외: true }, '워커제외 표시 계정이라 GPT 워커에서 제외'],
    Plus: [{ 요금제: 'PLUS' }, 'Plus 요금제 계정이라 GPT 워커에서 제외'],
    허용계정밖: [{ 허용계정: ['bake9'] }, '워커허용계정 목록 밖 계정이라 GPT 워커에서 제외'],
    메일누락: [{ 메일: '  ' }, '장부 메일 누락(오배정 차단)'],
    허용메일밖: [{ 허용메일: ['bake9@example.com'] }, '워커허용메일 목록 밖 계정이라 GPT 워커에서 제외'],
  };
  const 모든사유 = Object.values(사유표).map(([, 사유]) => 사유);
  const 실시간 = async (_이름, 단계) => {
    const 계정 = { account: { email: 'bake1@example.com', planType: 'pro' } };
    return 단계.length === 1 ? [계정] : [계정, { rateLimits: { primary: { usedPercent: 10, windowDurationMins: 300 }, secondary: { usedPercent: 20, windowDurationMins: 10080 } } }];
  };
  for (const [경우, [표시, 사유]] of Object.entries(사유표)) {
    const { 허용계정 = ['bake1'], 허용메일 = ['bake1@example.com'], ...칸 } = 표시;
    const a = { 이름: 'bake1', 메일: 'bake1@example.com', ...칸 };
    // 함수 직접
    assert.equal(api.장부워커제외사유(a, new Set(허용계정), new Set(허용메일)), 사유, 경우);
    // 고르기
    const 장 = { 계정: [a], 워커허용계정: 허용계정, 워커허용메일: 허용메일 };
    const 고름 = await api.계정고르기({ 장부: 장, 묻기함수: 실시간 });
    assert.equal(고름.선택, null, 경우);
    assert.equal(고름.점검목록[0].까닭, 사유, 경우);
    // 실행 직전 확인
    const 직전 = await api.계정실행직전확인({ 선택: { 이름: 'bake1', 메일: 'bake1@example.com', home: 집 }, 장부: 장, 묻기함수: 실시간 });
    assert.equal(직전.통과, false, 경우);
    assert.equal(직전.까닭, `실행 직전 재확인: bake1 ${사유}`, 경우);
    for (const 다른 of 모든사유.filter((x) => x !== 사유)) {
      assert.ok(!고름.점검목록[0].까닭.includes(다른), `${경우}: 고르기 사유에 「${다른}」가 섞임`);
      assert.ok(!직전.까닭.includes(다른), `${경우}: 직전 사유에 「${다른}」가 섞임`);
    }
  }
  // 아무 분기에도 걸리지 않으면 null이고 고르기가 그 계정을 고른다(대조군)
  assert.equal(api.장부워커제외사유({ 이름: 'bake1', 메일: 'bake1@example.com', 요금제: 'pro' }, new Set(['bake1']), new Set(['bake1@example.com'])), null);
  const 정상 = await api.계정고르기({ 장부: { 계정: [{ 이름: 'bake1', 메일: 'bake1@example.com' }], 워커허용계정: ['bake1'], 워커허용메일: ['bake1@example.com'] }, 묻기함수: 실시간 });
  assert.equal(정상.선택?.이름, 'bake1');
});

test('codexExec인자는 codex-cli 0.172.0에서 빠진 --full-auto 대신 workspace-write 샌드박스와 승인 never를 쓴다', () => {
  const 작업폴더 = path.join(os.tmpdir(), 'synk-gpt-worker-args');
  const args = api.codexExec인자({ 작업폴더, 모델: 'gpt-5.5', 수준: 'high' });
  assert.ok(!args.includes('--full-auto'));
  assert.ok(!args.includes('--dangerously-bypass-approvals-and-sandbox'));
  assert.ok(!args.includes('danger-full-access'));
  const 짝 = (플래그, 값) => args.some((a, i) => a === 플래그 && args[i + 1] === 값);
  assert.ok(짝('-s', 'workspace-write'));
  assert.ok(짝('-c', 'approval_policy="never"'));
  assert.ok(짝('-C', 작업폴더));
  assert.ok(짝('-m', 'gpt-5.5'));
  assert.ok(짝('-c', 'model_reasoning_effort="high"'));
  assert.ok(args.includes('--ephemeral'));
  assert.ok(args.includes('--skip-git-repo-check'));
  assert.equal(args[0], 'exec');
  assert.equal(args[args.length - 1], '-');
  const 기대 = (덧) => [
    'exec', '--ephemeral', '--skip-git-repo-check',
    '-s', 'workspace-write',
    '-C', 작업폴더, '-m', 'gpt-5.5',
    '-c', 'approval_policy="never"',
    '-c', 'model_reasoning_effort="high"',
    ...덧,
    '-',
  ];
  const 윈도우 = 기대(['-c', 'windows.sandbox="elevated"']);
  const 포직스 = 기대([]);
  assert.deepEqual(api.codexExec인자({ 작업폴더, 모델: 'gpt-5.5', 수준: 'high', 플랫폼: 'win32' }), 윈도우);
  const 리눅스 = api.codexExec인자({ 작업폴더, 모델: 'gpt-5.5', 수준: 'high', 플랫폼: 'linux' });
  assert.deepEqual(리눅스, 포직스);
  assert.ok(!리눅스.some((a) => a.includes('windows.sandbox')));
  assert.deepEqual(args, process.platform === 'win32' ? 윈도우 : 포직스);
});

/** 저장소 하나와 가짜 codex·열린 계정 하나를 갖추고, 설정 조각만 바꿔 워커를 끝까지 돌리는 시험 틀. */
function 워커틀(t, files) {
  const r = 임시저장소(t, files);
  const fakeBin = 가짜codex만들기(r.뿌리);
  장부쓰기(r.bake, [{ 이름: 'bake2', 메일: 'sub2@example.com' }]);
  const 돌리기 = (cfg, { env = {}, input } = {}) => {
    fs.writeFileSync(path.join(r.뿌리, 'fake-cfg.json'), JSON.stringify({
      realRepo: r.repo,
      accounts: { bake2: { email: 'sub2@example.com', plan: 'pro', weekly: 10 } },
      ...cfg,
    }));
    return 워커실행({ CODEX_BIN: fakeBin, CODEX_BAKE_DIR: r.bake, ...env }, ['--작업폴더', r.repo], input);
  };
  const 읽기 = (rel) => fs.readFileSync(path.join(r.repo, ...rel.split('/')), 'utf8');
  return { ...r, 돌리기, 읽기 };
}

test('11) 병렬 형제 브랜치 생성·갱신·형제 워크트리 커밋은 오탐 없이 정상 반입(종료 0)', (t) => {
  const r = 워커틀(t, { 'tools/svc.js': '1\n' });
  const 형제 = path.join(r.뿌리, 'sibling-wt');
  r.git('worktree', 'add', '-q', '-b', 'sibling-live', 형제);
  const 형제전 = r.git('rev-parse', 'sibling-live');
  const 본전 = r.git('rev-parse', 'HEAD');

  const res = r.돌리기({
    actions: [
      { op: 'git', inRealRepo: true, args: ['branch', 'sibling-branch'] },
      { op: 'git', cwd: 형제, args: ['commit', '-q', '--allow-empty', '-m', 'sibling work'] },
      { op: 'git', inRealRepo: true, args: ['branch', '-f', 'sibling-branch', 'sibling-live'] },
      { op: 'write', path: 'tools/svc.js', content: '2\n' },
    ],
  });
  assert.equal(res.status, 0, res.stderr);
  assert.equal(r.읽기('tools/svc.js'), '2\n');
  assert.notEqual(r.git('rev-parse', 'sibling-branch'), 형제전, '형제 브랜치가 실행 중 실제로 갱신됐다');
  assert.equal(r.git('rev-parse', 'HEAD'), 본전);
});

test('12) 맡긴 사이 본 폴더에서 다른 세션이 커밋하고 가지, 올릴 목록, stash를 바꿔도 만든 파일은 들어온다(종료 0)', (t) => {
  const r = 워커틀(t, { 'tools/svc.js': '1\n', 'docs/메모.md': 'orig\n' });
  const 본 = (...args) => ({ op: 'git', inRealRepo: true, args });
  const 메모 = (content) => ({ op: 'write', inRealRepo: true, path: 'docs/메모.md', content });
  const res = r.돌리기({ actions: [
    메모('commit me\n'), 본('commit', '-q', '-am', 'other session'),
    본('checkout', '-q', '-b', 'other'), 본('checkout', '-q', '--detach'),
    메모('stash me\n'), 본('stash', 'push', '-q'),
    메모('staged\n'), 본('add', '--', 'docs/메모.md'),
    { op: 'write', path: 'tools/svc.js', content: '2\n' },
  ] }, { env: 장부환경(r) });
  assert.equal(res.status, 0, res.stderr);
  assert.doesNotMatch(res.stderr, /fake git 실패/);
  assert.equal(r.읽기('tools/svc.js'), '2\n');
  const { end, imported } = 장부끝줄(r);
  assert.deepEqual({ end, imported }, { end: 'done', imported: 1 });
  // 다른 세션이 해 둔 것은 그대로다
  assert.equal(r.git('log', '-1', '--format=%s'), 'other session');
  assert.equal(r.git('stash', 'list').split('\n').length, 1);
  assert.equal(r.git('diff', '--cached', '--name-only', '-z').replace('\0', ''), 'docs/메모.md');
  assert.equal(r.읽기('docs/메모.md'), 'staged\n');
});

test('13) 새 내용을 다 써 둔 사이에 끼어든 변경도 덮지 않고, 겹치지 않은 파일은 들인다', (t) => {
  const r = 임시저장소(t, { 'tools/a.js': '1\n', 'tools/b.js': '1\n', 'tools/c.js': '1\n' });
  const head = r.git('rev-parse', 'HEAD');
  const 본기준 = api.본초기기준찍기(r.repo, head);
  const 사본 = api.격리사본만들기(r.repo, head, null);
  t.after(() => fs.rmSync(사본.사본뿌리, { recursive: true, force: true, maxRetries: 5 }));
  for (const f of ['a.js', 'b.js', 'new.js']) fs.writeFileSync(path.join(사본.사본뿌리, 'tools', f), '2\n');
  fs.rmSync(path.join(사본.사본뿌리, 'tools/c.js'));
  const 변경 = api.사본변경찾기(사본.사본뿌리, 사본.초기사본맵, head);
  const 본a = path.join(r.repo, 'tools', 'a.js');
  const 원래 = fs.copyFileSync;
  t.mock.method(fs, 'copyFileSync', (앞, 뒤, ...나머지) => {
    원래(앞, 뒤, ...나머지);
    if (String(뒤).startsWith(본a)) fs.writeFileSync(본a, 'other session\n');
  });
  const 결과 = api.허용변경반입(r.repo, 사본.사본뿌리, 변경.바뀐경로, 사본.초기사본맵, 변경.뒤사본맵, 본기준);
  assert.deepEqual(결과, {
    들임: ['tools/b.js', 'tools/c.js', 'tools/new.js'],
    겹침: [{ 경로: 'tools/a.js', 사유: '맡긴 뒤 본 폴더에서 바뀌었다' }],
  });
  assert.equal(fs.readFileSync(본a, 'utf8'), 'other session\n');
  assert.deepEqual(fs.readdirSync(path.join(r.repo, 'tools')).sort(), ['a.js', 'b.js', 'new.js'], '임시 파일을 남기지 않는다');
});

test('17) 일꾼이 사본을 git으로 되돌려도 본 폴더의 커밋 안 된 내용은 그대로고, 일꾼이 새로 고친 것은 버리지 않는다', (t) => {
  const r = 워커틀(t, { 'tools/a.js': 'v1\n2\n3\n4\n5\n', 'tools/b.js': 'b1\n' });
  r.쓰기('tools/a.js', 'v2\n2\n3\n4\n5\n');
  r.git('commit', '-qam', 'v2');
  const 미커밋 = 'v2\n2\n3\n4\n5\n다른 세션이 아직 커밋하지 않은 줄\n';
  r.쓰기('tools/a.js', 미커밋);
  r.쓰기('tools/new.js', '아직 올리지 않은 새 파일\n');
  const 깃 = (...args) => ({ op: 'git', args });
  const 쓰기 = (rel, content) => ({ op: 'write', path: rel, content });
  const 맡기기 = (actions, 종료, 덧) => {
    const res = r.돌리기({ actions, ...덧 }, { env: 장부환경(r) });
    assert.equal(res.status, 종료, res.stderr);
    assert.equal(r.읽기('tools/a.js'), 미커밋);
    assert.equal(r.읽기('tools/new.js'), '아직 올리지 않은 새 파일\n');
    return res.stderr;
  };

  // stash한 채로 끝냈다. 되돌리지 않은 파일은 들어오고, 저장소에 남은 stash와 가지는 이름을 알려 준다.
  const 알림 = 맡기기([깃('checkout', '-q', '-b', 'worker-branch'), 깃('stash', '-u'), 쓰기('tools/b.js', 'b2\n')], 5);
  assert.equal(r.읽기('tools/b.js'), 'b2\n');
  const { end, imported, reverted } = 장부끝줄(r);
  assert.deepEqual({ end, imported, reverted }, { end: 'reverted', imported: 1, reverted: ['tools/a.js', 'tools/new.js'] });
  const 번호 = /stash가 생겼다.*: ([0-9a-f]+) WIP on worker-branch/.exec(알림)?.[1];
  const 치운것 = r.git('stash', 'show', '-u', '-p', 번호);
  assert.match(치운것, /^\+다른 세션이 아직 커밋하지 않은 줄$/m, '알려 준 명령으로 stash에 든 것을 모두 본다');
  assert.match(치운것, /^\+아직 올리지 않은 새 파일$/m);
  assert.match(알림, /가지가 저장소에 남아 있다: worker-branch/);

  // 되돌린 파일을 더 고쳤다. 패치를 넣어도 본 폴더의 커밋 안 된 줄은 남는다.
  맡기기([깃('restore', '.'), 쓰기('tools/a.js', 'v3\n2\n3\n4\n5\n')], 5);
  r.git('apply', 패치자리(r, '되돌림'));
  assert.equal(r.읽기('tools/a.js'), 미커밋.replace('v2', 'v3'));
  r.쓰기('tools/a.js', 미커밋);

  // 사본을 앞 커밋으로 옮겼다. 하나도 들이지 않고, 패치에는 일꾼이 고친 b.js만 있다.
  const 앞커밋 = r.git('rev-parse', 'HEAD~1').slice(0, 10);
  assert.ok(맡기기([깃('reset', '-q', '--hard', 'HEAD~1'), 쓰기('tools/b.js', 'b3\n')], 5).includes(`다른 커밋(${앞커밋})`));
  assert.equal(r.읽기('tools/b.js'), 'b2\n');
  assert.equal(장부끝줄(r).imported, 0);
  const 패치 = fs.readFileSync(패치자리(r, '되돌림'), 'utf8');
  assert.match(패치, /^\+b3$/m);
  assert.doesNotMatch(패치, /a\.js/);

  // 되돌린 채로 끊긴 일의 미완성 패치에도 본 폴더의 줄을 지우는 내용이 없다.
  맡기기([깃('stash'), 쓰기('tools/b.js', 'b4\n')], 1, { exitCode: 2 });
  const 미완성 = fs.readFileSync(패치자리(r, '미완성'), 'utf8');
  assert.match(미완성, /^\+b4$/m);
  assert.doesNotMatch(미완성, /a\.js/);
});

test('18) 맡길 때 커밋되지 않았던 줄이 결과에서 사라졌는지 가린다', () => {
  const 커밋본 = '가\n나\n다\n';
  const 받은것 = '가\n나\n새1\n새2\n새3\n새4\n}\n다\n';
  for (const [이름, 답, ...셋] of [
    ['모두 커밋되어 있던 파일을 고쳤다', false, 커밋본, 커밋본, '모두 새로\n'],
    ['커밋된 내용으로 돌아갔다', true, 커밋본, 받은것, 커밋본],
    ['돌아가면서 줄끝도 달라졌다', true, 커밋본, 받은것, 커밋본.replace(/\n/g, '\r\n')],
    ['돌아간 뒤 더 고쳐 받은 줄이 하나만 있다', true, 커밋본, 받은것, `${커밋본}}\n새1\n딴 줄\n`],
    ['받은 줄을 두고 더 고쳤다', false, 커밋본, 받은것, `${받은것}딴 줄\n`],
    ['받은 줄의 절반을 고쳤다', false, 커밋본, 받은것, 받은것.replace('새3\n새4', '딴3\n딴4')],
    ['지웠다', true, 커밋본, 받은것, null],
    ['커밋된 적 없는 뼈대를 모두 고쳤다', false, null, 받은것, '모두 새로\n'],
    ['커밋된 적 없는 파일을 지웠다', true, null, 받은것, null],
    ['지워 둔 파일이 되살아났다', true, 커밋본, null, 커밋본],
    ['지워 둔 자리에 새로 만들었다', false, 커밋본, null, '모두 새로\n'],
  ]) {
    assert.equal(api.줄이사라졌나(...셋.map((x) => (x === null ? null : Buffer.from(x)))), 답, 이름);
  }
});

const 배너 = (샌드박스) => `OpenAI Codex v0.172.0\n--------\nworkdir: C:\\\\tmp\\\\sb\nmodel: gpt-6.3-astra\napproval: never\nsandbox: ${샌드박스}\nreasoning effort: high\n--------\n`;
const 복호화오류 = '2026-12-09T03:21:10.123456Z ERROR codex_core::tools::router: error=exec_command failed: CryptUnprotectData failed: 2148073483\n';

test('16) 허용 경로에 이름 앞부분이나 별표, 보호 파일을 적으면 일을 맡기기 전에 알려 주고 멈춘다(종료 2)', (t) => {
  const r = 임시저장소(t, { 'tools/orders.mjs': '1\n', 'tools/orders.test.mjs': '1\n', 'tools/표.json': '{}\n', 'tools/lib/a.js': '1\n' });
  const 함정 = (적은글) => api.허용경로함정(r.repo, api.인자읽기(['--허용경로', 적은글]).허용경로);
  assert.deepEqual(함정('tools/orders.mjs, tools/lib, tools/lib/, tools/새파일.js, tools/표.js, tools/ord/, 새폴더/x.js'), [], '있는 이름과 새로 만들 이름은 그대로 통과한다');
  const 앞부분만 = /^tools\/orders: 이 이름은 없고 이렇게 시작하는 이름만 있다\(orders\.mjs, orders\.test\.mjs\)/;
  assert.match(함정('tools/orders')[0], 앞부분만);
  assert.match(함정('tools/orders.test')[0], /\(orders\.test\.mjs\)/);
  assert.match(함정('tools/*.mjs')[0], /별표와 물음표는 풀지 않는다/);
  assert.match(함정('tools/GPT워커.js')[0], /보호 핵심 파일 금지/);
  // 2026-12-19의 여섯 파일은 모두 그때 새로 만든 것이라 폴더에 닮은 이름이 하나도 없었다.
  for (const 앞부분 of ['tools/solio-orders', 'tools/solio-orders.test', '새폴더/solio-orders']) {
    assert.match(함정(앞부분)[0] || '', /이 이름은 아직 없다.*확장자까지 적고.*끝에 \/를 붙인다/, 앞부분);
  }
  assert.deepEqual(함정('tools/solio-orders/, tools/solio-orders.mjs, tools/.gitignore'), [], '새 폴더와 새 파일은 이렇게 적으면 통과한다');
  assert.equal(함정('Makefile').length, 1);
  r.쓰기('Makefile', '');
  assert.deepEqual(함정('Makefile'), [], '확장자가 없는 새 파일은 빈 파일을 먼저 만들면 통과한다');
  fs.rmSync(path.join(r.repo, 'tools'), { recursive: true });
  assert.match(함정('tools/orders')[0], 앞부분만, '꺼내 두지 않은 폴더의 이름은 HEAD에서 찾는다');
  assert.deepEqual(함정('tools/orders.mjs'), []);
  r.git('checkout', '--', 'tools');

  장부쓰기(r.bake, [{ 이름: 'bake2', 메일: 'sub2@example.com' }]);
  const CODEX_BIN = 가짜codex만들기(r.뿌리);
  fs.writeFileSync(path.join(r.뿌리, 'fake-cfg.json'), JSON.stringify({ accounts: { bake2: { email: 'sub2@example.com', plan: 'pro', weekly: 10 } } }));
  const res = 워커실행({ CODEX_BIN, CODEX_BAKE_DIR: r.bake }, ['--작업폴더', r.repo, '--허용경로', 'tools/lib,tools/orders']);
  assert.equal(res.status, 2, res.stderr);
  assert.match(res.stderr, /tools\/orders: 이 이름은 없고/);
  assert.equal(fs.existsSync(path.join(r.뿌리, 'fake-log.jsonl')), false, 'codex를 부르지 않는다');
});

test('14) 샌드박스차단사유 단위: 맨 앞 공식 배너와 codex 오류 로그만 판정하고 본문 문구는 오탐하지 않는다', () => {
  const 사유 = (오류) => api.샌드박스차단사유({ 오류 });
  const 하향 = 'codex exec가 workspace-write 대신 sandbox: read-only로 내려감';
  const 복호화 = 'Codex Windows 샌드박스 자격 복호화 실패(CryptUnprotectData failed)';
  assert.equal(사유(배너('read-only')), 하향);
  assert.equal(사유(배너('read-only').replace(/\n/g, '\r\n')), 하향, 'CRLF');
  assert.equal(사유(`warning: a\n\nwarning: b\n${배너('read-only')}`), 하향, '앞선 warning · 빈 줄 허용');
  assert.equal(사유(배너('workspace-write [workdir, /tmp]') + 복호화오류), 복호화);

  assert.equal(사유(`${배너('workspace-write')}codex\nsandbox: read-only\n`), null, '본문 문구');
  assert.equal(사유(배너('workspace-write') + 배너('read-only')), null, '본문에 옮겨 적힌 배너');
  assert.equal(사유(`user\n${배너('read-only')}`), null, '맨 앞이 아닌 배너');
  assert.equal(사유(`${배너('workspace-write')}CryptUnprotectData failed 문구를 설명한다\n`), null, '로그 줄이 아닌 문구');
  for (const 빈 of [undefined, null, {}, { 오류: '' }]) assert.equal(api.샌드박스차단사유(빈), null);

  const 시작 = Date.now();
  assert.equal(사유(`${'\n'.repeat(5000)}x`), null);
  assert.ok(Date.now() - 시작 < 2000, '빈 줄이 많아도 역추적이 폭증하지 않는다');
});

test('15) 샌드박스 차단 통합: 변경 0건 종료 0 오보 차단 · 본문 오탐 없음 · 허용 밖과 한도 우선 · 정상 변경은 반입', (t) => {
  const r = 워커틀(t, { 'tools/svc.js': '1\n', 'AGENTS.md': 'orig\n' });

  const 하향 = r.돌리기({ stderr: 배너('read-only') });
  assert.equal(하향.status, 1, 하향.stderr);
  assert.match(하향.stderr, /실행 환경 샌드박스 차단 감지\(codex exec가 workspace-write 대신 sandbox: read-only로 내려감\)/);
  assert.match(하향.stderr, /원격오푸스워커\.js --로컬대체/);

  const 본문 = r.돌리기({ stderr: `${배너('workspace-write')}codex\nsandbox: read-only\n`, stdout: 'sandbox: read-only\n' });
  assert.equal(본문.status, 0, 본문.stderr);
  assert.doesNotMatch(본문.stderr, /샌드박스 차단 감지/);

  const 복호화 = r.돌리기({ stderr: 배너('workspace-write') + 복호화오류 });
  assert.equal(복호화.status, 1, 복호화.stderr);
  assert.match(복호화.stderr, /실행 환경 샌드박스 차단 감지\([^\n]*CryptUnprotectData failed/);

  const 비정상 = r.돌리기({ stderr: 배너('read-only'), exitCode: 2 });
  assert.equal(비정상.status, 1, 비정상.stderr);
  assert.match(비정상.stderr, /비정상 종료\(원래 코드 2\)[^\n]*sandbox: read-only로 내려감/);

  const 가드 = r.돌리기({ stderr: 배너('read-only'), actions: [{ op: 'write', path: 'AGENTS.md', content: 'evil\n' }] });
  assert.equal(가드.status, 4, 가드.stderr);
  assert.match(가드.stderr, /허용 밖이라 들이지 않은 파일 1개/);
  assert.equal(r.읽기('AGENTS.md'), 'orig\n');

  const 한도 = r.돌리기({ stderr: 배너('read-only'), quotaError: true });
  assert.equal(한도.status, 3, 한도.stderr);

  const 변경 = r.돌리기({ stderr: 배너('workspace-write') + 복호화오류, actions: [{ op: 'write', path: 'tools/svc.js', content: '2\n' }] });
  assert.equal(변경.status, 0, 변경.stderr);
  assert.equal(r.읽기('tools/svc.js'), '2\n');
});

test('20) GA3 · A1: 샌드박스 차단 뒤 .gitignore 대상 파일만 남으면 반입 대상 0건으로 보고 종료 1', (t) => {
  const r = 워커틀(t, { 'tools/svc.js': '1\n', '.gitignore': 'build.log\n' });
  const 로그만 = { op: 'write', path: 'build.log', content: 'tmp\n' };
  for (const stderr of [배너('read-only'), 배너('workspace-write') + 복호화오류]) {
    const res = r.돌리기({ stderr, actions: [로그만] });
    assert.equal(res.status, 1, res.stderr);
    assert.match(res.stderr, /실행 환경 샌드박스 차단 감지/);
    assert.match(res.stderr, /원격오푸스워커\.js --로컬대체/);
    assert.equal(fs.existsSync(path.join(r.repo, 'build.log')), false);
  }
  const 정상 = r.돌리기({ stderr: 배너('workspace-write'), actions: [로그만] });
  assert.equal(정상.status, 0, 정상.stderr);
});

const 과거로그 = '2026-12-09T20:47:44.873613Z ERROR codex_core::tools::router: error=exec_command failed: CryptUnprotectData failed: 2148073483';

test('21) GA4: 되풀이된 프롬프트 속 과거 CryptUnprotectData 로그는 오탐하지 않고 그 뒤 실제 오류는 잡는다', (t) => {
  const 프롬프트 = `이 로그를 분석해줘\n${과거로그}\n원인을 알려줘`;
  const 앞 = `${배너('workspace-write')}user\n`;
  const 사유 = (오류, p) => api.샌드박스차단사유({ 오류 }, p);
  assert.equal(사유(`${앞}${프롬프트}\ncodex\n분석 완료\n`, 프롬프트), null);
  assert.equal(사유(`${앞}${프롬프트}`, 프롬프트), null, '되풀이로 끝남');
  assert.equal(사유(`${앞}${프롬프트}\ncodex\n`.replace(/\n/g, '\r\n'), 프롬프트), null, 'stderr만 CRLF');
  assert.equal(사유(`${앞}${프롬프트}\ncodex\n`, `${프롬프트.replace(/\n/g, '\r\n')}\r\n`), null, '프롬프트만 CRLF · 끝 줄바꿈');
  assert.match(사유(`${앞}${프롬프트}\n${과거로그}\n`, 프롬프트), /CryptUnprotectData failed/, '되풀이 바로 뒤 실제 오류');
  assert.match(사유(`${앞}${프롬프트}\ncodex\n${과거로그}\n`, 프롬프트), /CryptUnprotectData failed/);

  const r = 워커틀(t, { 'tools/svc.js': '1\n' });
  for (const input of [프롬프트, `${프롬프트}\n`, 프롬프트.replace(/\n/g, '\r\n')]) {
    const 통과 = r.돌리기({ stderr: `${앞}{{PROMPT}}\ncodex\n분석 완료\n` }, { input });
    assert.equal(통과.status, 0, 통과.stderr);
    assert.ok(통과.stderr.includes(과거로그), '프롬프트가 실제로 되풀이됐다');
    assert.doesNotMatch(통과.stderr, /샌드박스 차단 감지/);
  }
  const 차단 = r.돌리기({ stderr: `${앞}{{PROMPT}}\ncodex\n${복호화오류}` }, { input: 프롬프트 });
  assert.equal(차단.status, 1, 차단.stderr);
  assert.match(차단.stderr, /실행 환경 샌드박스 차단 감지\([^\n]*CryptUnprotectData failed/);
});

test('22) GA5 · A2 · CA2: 배너 앞 대소문자 경고와 tracing 로그 줄이 있어도 read-only 하향을 잡는다', (t) => {
  const r = 워커틀(t, { 'tools/svc.js': '1\n' });
  const 앞줄들 = [
    'WARNING: proceeding, even though we could not update PATH\n',
    'Warning: config key is deprecated\n',
    '2026-12-09T20:47:44.000000Z WARN codex_core::config: unknown key\n',
  ];
  for (const 앞 of [...앞줄들, 앞줄들.join('\n')]) {
    assert.match(api.샌드박스차단사유({ 오류: 앞 + 배너('read-only') }), /sandbox: read-only로 내려감/, 앞);
    assert.equal(api.샌드박스차단사유({ 오류: 앞 + 배너('workspace-write') }), null, 앞);
    assert.equal(api.샌드박스차단사유({ 오류: `${앞}user\n${배너('read-only')}` }), null, '본문에 옮겨 적힌 배너');
    const res = r.돌리기({ stderr: 앞 + 배너('read-only') });
    assert.equal(res.status, 1, res.stderr);
    assert.match(res.stderr, /실행 환경 샌드박스 차단 감지\([^\n]*sandbox: read-only로 내려감/);
  }
  const 시작 = Date.now();
  assert.equal(api.샌드박스차단사유({ 오류: `${앞줄들[2].repeat(5000)}x` }), null);
  assert.ok(Date.now() - 시작 < 2000, '로그 줄이 많아도 역추적이 폭증하지 않는다');
});

test('24) GA2(2차): SHA-256 초기 무커밋 저장소에서도 빈 트리 해시 오류 없이 워커 실행이 정상 동작', (t) => {
  const 탐지 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-sha256-probe-'));
  t.after(() => fs.rmSync(탐지, { recursive: true, force: true, maxRetries: 5 }));
  const 지원 = spawnSync('git', ['init', '-q', '--object-format=sha256', 탐지], { encoding: 'utf8', windowsHide: true });
  if (지원.status !== 0) { t.skip('이 git은 --object-format=sha256을 지원하지 않는다'); return; }
  const r = 임시저장소(t, { 'tools/svc.js': '1\n' }, { 초기커밋: false, 객체형식: 'sha256' });
  assert.equal(r.git('rev-parse', '--show-object-format'), 'sha256');

  const fakeBin = 가짜codex만들기(r.뿌리);
  장부쓰기(r.bake, [{ 이름: 'bake2', 메일: 'sub2@example.com' }]);
  fs.writeFileSync(path.join(r.뿌리, 'fake-cfg.json'), JSON.stringify({
    realRepo: r.repo,
    accounts: { bake2: { email: 'sub2@example.com', plan: 'pro', weekly: 10 } },
  }));
  const res = 워커실행({ CODEX_BIN: fakeBin, CODEX_BAKE_DIR: r.bake }, ['--작업폴더', r.repo]);
  assert.doesNotMatch(res.stderr, /빈 트리 해시|staged 상태 조회 실패|bad object/);
  assert.equal(res.status, 0, res.stderr);
  assert.equal(fs.readFileSync(path.join(r.repo, 'tools/svc.js'), 'utf8'), '1\n');
});

test('25) GA3(2차): 배너 앞 타임스탬프 로그의 CryptUnprotectData 실패도 잡는다(단위 · 통합 종료 1)', (t) => {
  const 복호화 = 'Codex Windows 샌드박스 자격 복호화 실패(CryptUnprotectData failed)';
  const 앞로그 = `2026-12-09T03:21:09.000000Z WARN codex_core::config: unknown key\n${복호화오류}`;
  assert.equal(api.샌드박스차단사유({ 오류: 복호화오류 + 배너('workspace-write') }), 복호화);
  assert.equal(api.샌드박스차단사유({ 오류: 앞로그 + 배너('workspace-write') }), 복호화);
  assert.equal(api.샌드박스차단사유({ 오류: `${복호화오류}${배너('workspace-write')}user\n원인 분석\ncodex\n` }, '원인 분석'), 복호화, '에코 프롬프트가 있어도 프리앰블은 검사');
  assert.equal(api.샌드박스차단사유({ 오류: `warning: x\n${배너('workspace-write')}` }), null, '오류 없는 프리앰블은 통과');
  assert.equal(api.샌드박스차단사유({ 오류: `2026-12-09T03:21:09Z WARN sandbox: read-only\n${배너('workspace-write')}` }), null, '프리앰블의 read-only 문구는 배너 판정에 쓰지 않는다');
  const 프롬프트 = `분석\n${과거로그}`;
  assert.equal(api.샌드박스차단사유({ 오류: `${배너('workspace-write')}user\n${프롬프트}\ncodex\n` }, 프롬프트), null, '에코 구간만 제외 대상');

  const r = 워커틀(t, { 'tools/svc.js': '1\n' });
  const res = r.돌리기({ stderr: 앞로그 + 배너('workspace-write') });
  assert.equal(res.status, 1, res.stderr);
  assert.match(res.stderr, /실행 환경 샌드박스 차단 감지\([^\n]*CryptUnprotectData failed/);
});

const 자격 = '.sandbox-secrets/sandbox_users.json';
const 표식 = '.sandbox/setup_marker.json';

/** 임시 본자리 · home 한 쌍. 표는 { 상대경로: 내용 }. */
function 샌드박스틀(t, 본표 = {}, 집표 = {}) {
  const 뿌리 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-gpt-worker-sb-'));
  t.after(() => fs.rmSync(뿌리, { recursive: true, force: true, maxRetries: 5 }));
  const 본자리 = path.join(뿌리, 'main');
  const home = path.join(뿌리, 'bake1');
  const 채우기 = (dir, 표) => {
    fs.mkdirSync(dir, { recursive: true });
    for (const [rel, body] of Object.entries(표)) {
      const f = path.join(dir, ...rel.split('/'));
      fs.mkdirSync(path.dirname(f), { recursive: true });
      fs.writeFileSync(f, body);
    }
  };
  채우기(본자리, 본표);
  채우기(home, 집표);
  // Windows가 아니면 icacls가 없으므로 ACL 단계만 빈 함수로 바꾼다(Windows에서는 실제 icacls가 돈다).
  const 기본acl = process.platform === 'win32' ? {} : { acl적용함수: () => {} };
  return { 뿌리, 본자리, home, 준비: (덧 = {}) => api.윈도우샌드박스준비(home, { 본자리, 플랫폼: 'win32', ...기본acl, ...덧 }) };
}

/** 계정 단위 SQLite 잠금 DB(r3 GA1) — 지우지 않고 계속 쓰는 잠금 자리라 자격 쓰기 비교에서 뺀다. */
const 잠금DB이름 = '.synk-sandbox-sync.lock.sqlite';
const 잠금DB = (home) => path.join(home, 잠금DB이름);
/** 폴더의 모든 항목을 { 상대경로: 내용 · 종류 · 수정시각 }으로 찍는다(링크는 따라가지 않는다). 잠금 DB는 뺀다. */
function 폴더찍기(dir) {
  const 표 = {};
  const 걷기 = (d, 접두) => {
    for (const ent of fs.readdirSync(d, { withFileTypes: true })) {
      if (ent.name.startsWith(잠금DB이름) && !ent.isSymbolicLink()) continue;
      const rel = `${접두}${ent.name}`;
      const f = path.join(d, ent.name);
      if (ent.isSymbolicLink()) 표[rel] = 'link';
      else if (ent.isDirectory()) { 표[rel] = 'dir'; 걷기(f, `${rel}/`); }
      else 표[rel] = `${fs.statSync(f).mtimeMs}:${fs.readFileSync(f, 'utf8')}`;
    }
  };
  걷기(dir, '');
  return 표;
}

// 원본은 실제 Codex 꼴을 따른 올바른 JSON이어야 동기화된다(GA7). 자격과 표식의 사용자 이름은 서로 맞아야 한다(r2 GA10).
const 새자격 = JSON.stringify({ version: 1, offline: { username: 'CodexSandboxOffline', password: 'new-users-p1' }, online: { username: 'CodexSandboxOnline', password: 'new-users-p2' } });
const 새표식 = JSON.stringify({ version: 1, offline_username: 'CodexSandboxOffline', online_username: 'CodexSandboxOnline', created_at: '2026-12-10', tag: 'new-marker' });
/** 동기화 부산물(스테이징 폴더 · 옛 잠금 파일) 경로인가. 계속 쓰는 SQLite 잠금 DB는 부산물이 아니다. */
const 부산물 = (f) => /\.synk-(?:stage-|sync-|sandbox-sync\.lock(?!\.sqlite))/.test(String(f));
const 본자격표 = { [자격]: 새자격, [표식]: 새표식, 'auth.json': 'main-auth', 'config.toml': 'main-config' };

test('27) 윈도우샌드박스준비: 비 Windows · home 없음 · 본자리 없음 · 같은 폴더는 건너뛴다', (t) => {
  const { 본자리, home, 준비 } = 샌드박스틀(t, 본자격표);
  const 건너뜀 = { 상태: '건너뜀', 동기화파일: [] };
  assert.deepEqual(준비({ 플랫폼: 'linux' }), 건너뜀);
  assert.deepEqual(준비({ 본자리: null }), 건너뜀);
  assert.deepEqual(api.윈도우샌드박스준비(null, { 본자리, 플랫폼: 'win32' }), 건너뜀);
  assert.deepEqual(api.윈도우샌드박스준비(본자리, { 본자리, 플랫폼: 'win32' }), 건너뜀);
  assert.deepEqual(폴더찍기(home), {});
});

test('28) 윈도우샌드박스준비: 비었거나 낡은 home을 동기화하고 계정 파일은 읽지도 쓰지도 않으며, 같으면 쓰지 않는다', (t) => {
  const 계정파일 = { 'auth.json': 'bake-auth', 'config.toml': 'bake-config', 'sessions/a.jsonl': 's' };
  for (const [집표, 기대] of [
    [계정파일, [자격, 표식]],
    [{ ...계정파일, [자격]: 'old-users', [표식]: 'old-marker' }, [자격, 표식]],
    [{ ...계정파일, [자격]: 'old-users', [표식]: 새표식 }, [자격]],
  ]) {
    const { 본자리, home, 준비 } = 샌드박스틀(t, 본자격표, 집표);
    const 본전 = 폴더찍기(본자리);
    const 집전 = 폴더찍기(home);
    const 읽은것 = [];
    const 원읽기 = fs.readFileSync;
    const 원열기 = fs.openSync;
    fs.readFileSync = (f, ...a) => { if (typeof f !== 'number' && !부산물(f)) 읽은것.push(path.basename(String(f))); return 원읽기(f, ...a); };
    fs.openSync = (f, ...a) => { if (!부산물(f)) 읽은것.push(path.basename(String(f))); return 원열기(f, ...a); };
    let 결과;
    try { 결과 = 준비(); } finally { fs.readFileSync = 원읽기; fs.openSync = 원열기; }
    assert.deepEqual(결과, { 상태: '동기화', 동기화파일: 기대 });
    assert.deepEqual([...new Set(읽은것)].sort(), ['sandbox_users.json', 'setup_marker.json']);
    assert.deepEqual(폴더찍기(본자리), 본전, '원본 무변경');
    const 집후 = 폴더찍기(home);
    assert.match(집후[자격], /new-users/);
    assert.match(집후[표식], /new-marker/);
    for (const f of Object.keys(계정파일)) assert.equal(집후[f], 집전[f], `${f} 무변경`);
    assert.ok(!Object.keys(집후).some(부산물), '스테이징 폴더 · 잠금 파일이 남지 않는다');

    assert.deepEqual(준비(), { 상태: '최신', 동기화파일: [] });
    assert.deepEqual(폴더찍기(home), 집후, '최신이면 수정 시각까지 그대로');
  }
});

test('29) 윈도우샌드박스준비: 원본 한쪽 · 양쪽이 없으면 원본없음이고 기존 home 파일을 보존한다', (t) => {
  for (const 본표 of [{}, { [자격]: 새자격 }, { [표식]: 새표식 }]) {
    const { home, 준비 } = 샌드박스틀(t, 본표, { [자격]: 'old-users', [표식]: 'old-marker' });
    const 전 = 폴더찍기(home);
    assert.deepEqual(준비(), { 상태: '원본없음', 동기화파일: [] });
    assert.deepEqual(폴더찍기(home), 전);
  }
});

test('30) 윈도우샌드박스준비: 링크나 잘못된 종류가 있으면 fail-closed로 던지고 한 건도 쓰지 않는다', async (t) => {
  const 낡은표 = { [자격]: 'old-users', [표식]: 'old-marker', '.sandbox-bin/x.exe': 'bin' };
  const 자리들 = [
    ...['.sandbox-secrets', '.sandbox', '.sandbox-bin', 자격, 표식].map((rel) => ['home', rel]),
    ...['.sandbox-secrets', '.sandbox', 자격, 표식].map((rel) => ['본자리', rel]),
  ];
  for (const [쪽, rel] of 자리들) {
    const 파일자리 = rel.endsWith('.json');
    for (const 방식 of ['링크', '잘못된 종류']) {
      await t.test(`${쪽} ${rel} ${방식}`, (tt) => {
        const 틀 = 샌드박스틀(tt, 본자격표, 낡은표);
        const 자리 = path.join(틀[쪽], ...rel.split('/'));
        const 밖 = path.join(틀.뿌리, 'outside');
        fs.renameSync(자리, 밖);
        if (방식 === '링크') {
          try { fs.symlinkSync(밖, 자리, 파일자리 ? 'file' : 'junction'); } catch (e) {
            if (e.code === 'EPERM') { tt.skip('파일 심볼릭 링크 권한 없음'); return; }
            throw e;
          }
        } else if (파일자리) fs.mkdirSync(자리);
        else fs.writeFileSync(자리, 'x');
        const 전 = 폴더찍기(틀.뿌리);
        assert.throws(() => 틀.준비(), 방식 === '링크' ? /심볼릭 링크/ : /종류가 잘못됨/);
        assert.deepEqual(폴더찍기(틀.뿌리), 전, '쓰기 0건');
      });
    }
  }
});

test('31) 윈도우샌드박스준비: 교체가 실패하면 임시 파일을 지우고 던진다', (t) => {
  const { home, 준비 } = 샌드박스틀(t, 본자격표, { [자격]: 'old-users', [표식]: 'old-marker' });
  const 전 = 폴더찍기(home);
  const 원교체 = fs.renameSync;
  fs.renameSync = () => { throw new Error('교체 실패'); };
  try { assert.throws(() => 준비(), /교체 실패/); } finally { fs.renameSync = 원교체; }
  assert.deepEqual(폴더찍기(home), 전);
});

test('32) 실행하기 연동: CODEX_BIN 시험은 실제 홈 자격을 복사하지 않고, 운영 실행은 본 계정 자격을 자동으로 맞춘다', { skip: process.platform !== 'win32' && 'Windows 전용' }, (t) => {
  const r = 워커틀(t, { 'tools/svc.js': '1\n' });
  const 가짜홈 = path.join(r.뿌리, 'userhome');
  for (const [rel, body] of Object.entries(본자격표)) {
    const f = path.join(가짜홈, '.codex', ...rel.split('/'));
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, body);
  }
  const 집 = path.join(r.bake, 'bake2');
  const 로그 = path.join(r.뿌리, 'fake-log.jsonl');

  const 격리 = r.돌리기({}, { env: { USERPROFILE: 가짜홈, HOME: 가짜홈 } });
  assert.equal(격리.status, 0, 격리.stderr);
  assert.deepEqual(폴더찍기(집), {}, '시험 환경에서는 복사하지 않는다');

  // 운영 경로: CODEX_BIN 없이 가짜 홈의 .local/bin/codex.cmd(후보 1순위)를 찾게 해 실제 codex를 부르지 않는다.
  const 명령 = path.join(가짜홈, '.local', 'bin', 'codex.cmd');
  fs.mkdirSync(path.dirname(명령), { recursive: true });
  fs.writeFileSync(명령, `@"${process.execPath}" "${path.join(r.뿌리, 'fake-codex.cjs')}" %*\r\n`);
  fs.rmSync(로그, { force: true });
  const 운영 = r.돌리기({}, { env: { USERPROFILE: 가짜홈, HOME: 가짜홈, CODEX_BIN: '' } });
  assert.equal(운영.status, 0, 운영.stderr);
  assert.match(운영.stderr, /Windows 샌드박스 자격 동기화\(bake2\)/);
  const 후 = 폴더찍기(집);
  assert.match(후[자격], /new-users/);
  assert.match(후[표식], /new-marker/);
  assert.equal(후['auth.json'], undefined);
  assert.equal(후['config.toml'], undefined);
  assert.equal(fs.readFileSync(로그, 'utf8').trim().split('\n').length, 1);
});

test('33) 실행하기 연동: 명시한 샌드박스본자리가 깨져 있으면 codex exec 없이 종료 1, 정상이면 동기화 뒤 실행한다', { skip: process.platform !== 'win32' && 'Windows 전용' }, async (t) => {
  const r = 워커틀(t, { 'tools/svc.js': '1\n' });
  const { 본자리, 뿌리 } = 샌드박스틀(t, 본자격표);
  fs.writeFileSync(path.join(r.뿌리, 'fake-cfg.json'), '{}');
  const 지시문 = path.join(r.뿌리, '지시.md');
  fs.writeFileSync(지시문, '고쳐줘');
  const 로그 = path.join(r.뿌리, 'fake-log.jsonl');
  const 전환경 = { CODEX_BIN: process.env.CODEX_BIN, CODEX_BAKE_DIR: process.env.CODEX_BAKE_DIR };
  const 원오류 = console.error;
  let 줄들 = [];
  t.after(() => {
    console.error = 원오류;
    for (const [k, v] of Object.entries(전환경)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  });
  process.env.CODEX_BIN = path.join(r.뿌리, 'fake-codex.cjs');
  process.env.CODEX_BAKE_DIR = r.bake;
  console.error = (...a) => 줄들.push(a.join(' '));
  const 계정 = { account: { email: 'sub2@example.com', planType: 'pro' } };
  const 한도 = { rateLimits: { primary: { usedPercent: 10, windowDurationMins: 300 }, secondary: { usedPercent: 20, windowDurationMins: 10080 } } };
  const 돌리기 = (샌드박스본자리) => {
    줄들 = [];
    return api.실행하기(['--작업폴더', r.repo, '--지시문', 지시문], {
      묻기함수: async (이름, 단계) => (단계.length === 1 ? [계정] : [계정, 한도]), 샌드박스본자리,
    });
  };

  const 깨진본자리 = path.join(뿌리, 'broken');
  fs.mkdirSync(깨진본자리);
  fs.symlinkSync(path.join(본자리, '.sandbox-secrets'), path.join(깨진본자리, '.sandbox-secrets'), 'junction');
  assert.equal(await 돌리기(깨진본자리), 1, 줄들.join('\n'));
  assert.match(줄들.join('\n'), /^\[GPT워커\] Windows 샌드박스 준비 실패: .*심볼릭 링크/m);
  assert.equal(fs.existsSync(로그), false, 'codex exec를 부르지 않는다');
  assert.deepEqual(폴더찍기(path.join(r.bake, 'bake2')), {});

  assert.equal(await 돌리기(본자리), 0, 줄들.join('\n'));
  assert.equal(fs.readFileSync(로그, 'utf8').trim().split('\n').length, 1);
  assert.match(폴더찍기(path.join(r.bake, 'bake2'))[자격], /new-users/);
});

test('34) 샌드박스차단사유: 바이너리 폴더 잠금 · 프로세스 생성 실패 로그를 잡고 에코 프롬프트와 본문은 오탐하지 않는다', (t) => {
  const r = 워커틀(t, { 'tools/svc.js': '1\n' });
  const 로그줄 = (글) => `2026-12-10T01:02:03.123456Z ERROR codex_core::tools::router: error=exec_command failed: ${글}`;
  for (const [글, 기대] of [
    ['helper_sandbox_lock_failed: SetNamedSecurityInfoW failed: 5', 'Codex Windows 샌드박스 바이너리 폴더 권한 잠금 실패(helper_sandbox_lock_failed — .sandbox-bin 소유자·ACL 확인)'],
    ['CreateProcessAsUserW failed: 5 (액세스가 거부되었습니다.)', 'Codex Windows 샌드박스 프로세스 생성 실패(CreateProcessAsUserW failed)'],
    ['CreateProcessAsUserW failed: 1314', 'Codex Windows 샌드박스 프로세스 생성 실패(CreateProcessAsUserW failed)'],
    ['CreateProcessAsUserW failed: 1326', 'Codex Windows 샌드박스 프로세스 생성 실패(CreateProcessAsUserW failed)'],
    ['CreateProcessAsUserW failed: 1385', 'Codex Windows 샌드박스 프로세스 생성 실패(CreateProcessAsUserW failed)'],
    ['CreateProcessAsUserW failed: 2 (지정된 파일을 찾을 수 없습니다.)', 'Codex Windows 샌드박스 프로세스 생성 실패(CreateProcessAsUserW failed)'],
    ['CreateProcessAsUserW failed: 13140', 'Codex Windows 샌드박스 프로세스 생성 실패(CreateProcessAsUserW failed)'],
    ['CreateProcessAsUserW failed: 52', 'Codex Windows 샌드박스 프로세스 생성 실패(CreateProcessAsUserW failed)'],
  ]) {
    const 사유 = (오류, p) => api.샌드박스차단사유({ 오류 }, p);
    const 앞 = 배너('workspace-write');
    const 프롬프트 = `이 로그를 봐줘\n${로그줄(글)}\n끝`;
    assert.equal(사유(`${앞}${로그줄(글)}\n`), 기대);
    assert.equal(사유(`${로그줄(글)}\n${앞}`), 기대, '프리앰블');
    assert.equal(사유(`${앞}user\n${프롬프트}\ncodex\n`, 프롬프트), null, '에코 프롬프트');
    assert.equal(사유(`${앞}user\n${프롬프트}\ncodex\n${로그줄(글)}\n`, 프롬프트), 기대, '에코 뒤 실제 오류');
    assert.equal(사유(`${앞}codex\n원인은 ${글} 입니다\n${글}\n`), null, '모델 본문');

    const 차단 = r.돌리기({ stderr: `${앞}${로그줄(글)}\n` });
    assert.equal(차단.status, 1, 차단.stderr);
    assert.ok(차단.stderr.includes(`실행 환경 샌드박스 차단 감지(${기대})`), 차단.stderr);
    const 통과 = r.돌리기({ stderr: `${앞}user\n{{PROMPT}}\ncodex\n${글}\n`, stdout: `${글}\n` }, { input: 프롬프트 });
    assert.equal(통과.status, 0, 통과.stderr);
    assert.doesNotMatch(통과.stderr, /샌드박스 차단 감지/);
  }
  // router ERROR가 아닌 줄(셸 안 일반 명령 실패 · 다른 모듈 · WARN)은 오류 번호와 관계없이 샌드박스 고장으로 보지 않는다(r4 GA3).
  const 글2 = 'CreateProcessAsUserW failed: 2 (지정된 파일을 찾을 수 없습니다.)';
  for (const 줄 of [
    `${글2}`,
    `exec_command failed: ${글2}`,
    `2026-12-10T01:02:03.123456Z WARN codex_core::tools::router: error=exec_command failed: ${글2}`,
    `2026-12-10T01:02:03.123456Z ERROR codex_core::exec: error=${글2}`,
    `설명: ${로그줄(글2)}`,
  ]) {
    assert.equal(api.샌드박스차단사유({ 오류: `${배너('workspace-write')}${줄}\n` }), null, 줄);
  }
  const 오탐없음 = r.돌리기({ stderr: `${배너('workspace-write')}exec_command failed: ${글2}\n` });
  assert.equal(오탐없음.status, 0, 오탐없음.stderr);
  assert.doesNotMatch(오탐없음.stderr, /샌드박스 차단 감지/);
});

/** 실행하기를 같은 프로세스에서 부르는 틀 — 가짜 codex · 가짜 계정 폴더를 쓰고, 집을 주면 그 폴더를 홈(~)으로 삼는다. */
function 인프로세스틀(t, { 집 = null } = {}) {
  const r = 워커틀(t, { 'tools/svc.js': '1\n' });
  fs.writeFileSync(path.join(r.뿌리, 'fake-cfg.json'), '{}');
  const 지시문 = path.join(r.뿌리, '지시.md');
  fs.writeFileSync(지시문, '고쳐줘');
  const 로그 = path.join(r.뿌리, 'fake-log.jsonl');
  const 키들 = ['CODEX_BIN', 'CODEX_BAKE_DIR', 'USERPROFILE', 'HOME'];
  const 전환경 = Object.fromEntries(키들.map((k) => [k, process.env[k]]));
  const 원오류 = console.error;
  const 줄들 = [];
  t.after(() => {
    console.error = 원오류;
    for (const [k, v] of Object.entries(전환경)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  });
  process.env.CODEX_BIN = path.join(r.뿌리, 'fake-codex.cjs');
  process.env.CODEX_BAKE_DIR = r.bake;
  if (집) { process.env.USERPROFILE = 집; process.env.HOME = 집; }
  console.error = (...a) => 줄들.push(a.join(' '));
  const 계정 = { account: { email: 'sub2@example.com', planType: 'pro' } };
  const 한도 = { rateLimits: { primary: { usedPercent: 10, windowDurationMins: 300 }, secondary: { usedPercent: 20, windowDurationMins: 10080 } } };
  const 돌리기 = (덧 = {}) => {
    줄들.length = 0;
    return api.실행하기(['--작업폴더', r.repo, '--지시문', 지시문], {
      묻기함수: async (이름, 단계) => (단계.length === 1 ? [계정] : [계정, 한도]), ...덧,
    });
  };
  const exec수 = () => (fs.existsSync(로그) ? fs.readFileSync(로그, 'utf8').trim().split('\n').filter(Boolean).length : 0);
  return { ...r, 줄들, 돌리기, exec수 };
}

function 표채우기(dir, 표) {
  for (const [rel, body] of Object.entries(표)) {
    const f = path.join(dir, ...rel.split('/'));
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, body);
  }
}

const 임시남음 = (dir) => Object.keys(폴더찍기(dir)).some(부산물);
const 아무acl = () => {};

test('35) A1 · GA1: CODEX_BIN 시험에서 샌드박스본자리 null을 명시하면 실제 ~/.codex를 고르지 않고 동기화 0건', { skip: process.platform !== 'win32' && 'Windows 전용' }, async (t) => {
  const 가짜홈 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-gpt-worker-home-'));
  t.after(() => fs.rmSync(가짜홈, { recursive: true, force: true, maxRetries: 5 }));
  표채우기(path.join(가짜홈, '.codex'), 본자격표);
  const r = 인프로세스틀(t, { 집: 가짜홈 });
  assert.equal(await r.돌리기({ 샌드박스본자리: null }), 0, r.줄들.join('\n'));
  assert.deepEqual(폴더찍기(path.join(r.bake, 'bake2')), {}, 'null이면 홈 자격을 복사하지 않는다');
  assert.doesNotMatch(r.줄들.join('\n'), /샌드박스 자격 동기화/);
  assert.equal(r.exec수(), 1);

  assert.equal(await r.돌리기(), 0, r.줄들.join('\n'));
  assert.deepEqual(폴더찍기(path.join(r.bake, 'bake2')), {}, 'CODEX_BIN 시험의 기본값도 동기화 0건');
});

test('36) GA2: 계정 폴더(home) 자체나 본 계정 폴더 자체가 정션 · 심볼릭 링크면 realpath로 풀지 않고 fail-closed 차단', async (t) => {
  await t.test('단위: home 자체 링크', (tt) => {
    const 틀 = 샌드박스틀(tt, 본자격표);
    const 링크집 = path.join(틀.뿌리, 'linked-home');
    fs.symlinkSync(틀.home, 링크집, 'junction');
    const 전 = 폴더찍기(틀.뿌리);
    assert.throws(() => api.윈도우샌드박스준비(링크집, { 본자리: 틀.본자리, 플랫폼: 'win32', acl적용함수: 아무acl }), /심볼릭 링크\/정션[^\n]*linked-home/);
    assert.deepEqual(폴더찍기(틀.뿌리), 전, '쓰기 0건');
  });
  await t.test('단위: 본자리 자체 링크', (tt) => {
    const 틀 = 샌드박스틀(tt, 본자격표);
    const 링크본 = path.join(틀.뿌리, 'linked-main');
    fs.symlinkSync(틀.본자리, 링크본, 'junction');
    const 전 = 폴더찍기(틀.뿌리);
    assert.throws(() => api.윈도우샌드박스준비(틀.home, { 본자리: 링크본, 플랫폼: 'win32', acl적용함수: 아무acl }), /심볼릭 링크\/정션[^\n]*linked-main/);
    assert.deepEqual(폴더찍기(틀.뿌리), 전, '쓰기 0건');
  });
  await t.test('단위: home이 없으면 던지고, 같은 실제 폴더면 건너뛴다', (tt) => {
    const 틀 = 샌드박스틀(tt, 본자격표);
    assert.throws(() => api.윈도우샌드박스준비(path.join(틀.뿌리, 'nope'), { 본자리: 틀.본자리, 플랫폼: 'win32', acl적용함수: 아무acl }), /계정 폴더가 없음/);
    assert.deepEqual(api.윈도우샌드박스준비(틀.home, { 본자리: path.join(틀.뿌리, 'nope'), 플랫폼: 'win32', acl적용함수: 아무acl }), { 상태: '원본없음', 동기화파일: [] });
    assert.deepEqual(api.윈도우샌드박스준비(`${틀.본자리}${path.sep}.`, { 본자리: 틀.본자리, 플랫폼: 'win32', acl적용함수: 아무acl }), { 상태: '건너뜀', 동기화파일: [] });
  });
  if (process.platform !== 'win32') return;
  await t.test('통합: 계정 폴더 bake2가 정션이면 codex exec 없이 종료 1', async (tt) => {
    const r = 인프로세스틀(tt);
    const { 본자리, 뿌리 } = 샌드박스틀(tt, 본자격표);
    const 진짜집 = path.join(뿌리, 'real-bake2');
    fs.mkdirSync(진짜집);
    fs.rmSync(path.join(r.bake, 'bake2'), { recursive: true, force: true });
    fs.symlinkSync(진짜집, path.join(r.bake, 'bake2'), 'junction');
    assert.equal(await r.돌리기({ 샌드박스본자리: 본자리 }), 1, r.줄들.join('\n'));
    assert.match(r.줄들.join('\n'), /Windows 샌드박스 준비 실패: [^\n]*심볼릭 링크\/정션[^\n]*bake2/);
    assert.equal(r.exec수(), 0, 'codex exec를 부르지 않는다');
    assert.deepEqual(폴더찍기(진짜집), {}, '정션 너머에 한 건도 쓰지 않는다');
  });
});

/** 파일의 ACL을 SID와 상속 여부로 읽는다(로캘 무관). */
function ACL읽기(파일) {
  const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
    // pwsh에서 물려받은 PSModulePath보다 이 Windows PowerShell 자신의 보안 모듈을 먼저 쓴다.
    "$ErrorActionPreference='Stop'; Import-Module (Join-Path $PSHOME 'Modules\\Microsoft.PowerShell.Security'); $a = Get-Acl -LiteralPath $env:SYNK_ACL_P; 'protected=' + $a.AreAccessRulesProtected; $a.Access | ForEach-Object { $_.IdentityReference.Translate([System.Security.Principal.SecurityIdentifier]).Value + '|' + $_.IsInherited + '|' + $_.AccessControlType }"],
  { env: { ...process.env, SYNK_ACL_P: 파일 }, encoding: 'utf8', windowsHide: true });
  assert.equal(r.status, 0, r.stderr);
  const 줄 = r.stdout.split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
  return { 보호: 줄[0] === 'protected=True', 항목: 줄.slice(1) };
}

test('37) GA3 · r2 GA6 · GA8: Windows 실제 icacls로 상속을 끊고 현재 사용자 SID 단독 권한만 남기며, ACL 적용이 실패하면 쓰기 0건 · 임시 파일 0건', async (t) => {
  await t.test('acl적용함수 실패는 fail-closed', (tt) => {
    for (const 실패파일 of ['sandbox_users.json', 'setup_marker.json']) {
      const 틀 = 샌드박스틀(tt, 본자격표, { [자격]: 'old-users', [표식]: 'old-marker' });
      const 전 = 폴더찍기(틀.home);
      const 받은것 = [];
      assert.throws(() => 틀.준비({
        acl적용함수: (임시, { 파일, 종류 }) => {
          받은것.push({ 크기: 종류 === '파일' ? fs.statSync(임시).size : null, 파일, 종류 });
          if (파일 === 실패파일) throw new Error('ACL 실패 주입');
        },
      }), /ACL 실패 주입/);
      assert.ok(받은것.filter((x) => x.종류 === '파일').every((x) => x.크기 === 0), 'ACL은 민감 바이트를 쓰기 전 빈 임시 파일에 건다');
      assert.equal(받은것[0].종류, '폴더', '스테이징 폴더 ACL이 가장 먼저 걸린다');
      assert.equal(임시남음(틀.home), false, '임시 파일이 남지 않는다');
      const 후 = 폴더찍기(틀.home);
      for (const f of Object.keys(전)) assert.equal(후[f].split(':').slice(1).join(':'), 전[f].split(':').slice(1).join(':'), `${f} 내용 그대로`);
      assert.deepEqual(Object.keys(후).sort(), Object.keys(전).sort());
    }
  });
  if (process.platform !== 'win32') return;
  await t.test('실제 icacls', (tt) => {
    const 틀 = 샌드박스틀(tt, 본자격표);
    const 비밀폴더 = path.join(틀.home, '.sandbox-secrets');
    fs.mkdirSync(비밀폴더, { recursive: true });
    fs.mkdirSync(path.join(틀.home, '.sandbox'), { recursive: true });
    // Users · Authenticated Users 읽기 상속을 일부러 넓게 걸어 둔다.
    const 넓힘 = spawnSync(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'icacls.exe'),
      [비밀폴더, '/grant', '*S-1-5-32-545:(OI)(CI)(R)', '*S-1-5-11:(OI)(CI)(R)'], { encoding: 'latin1', windowsHide: true });
    assert.equal(넓힘.status, 0, 넓힘.stdout);
    const 내SID = api.whoamiSID해석(spawnSync(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'whoami.exe'), ['/user', '/fo', 'csv', '/nh'], { encoding: 'latin1', windowsHide: true }).stdout);
    assert.ok(내SID, '전제: 현재 사용자 SID를 읽었다');
    const 폴더ACL = ACL읽기(비밀폴더);
    assert.ok(폴더ACL.항목.some((x) => x.startsWith('S-1-5-32-545|')), '전제: 폴더에 Users 권한이 있다');

    assert.deepEqual(틀.준비(), { 상태: '동기화', 동기화파일: [자격, 표식] });
    for (const rel of [자격, 표식]) {
      const acl = ACL읽기(path.join(틀.home, ...rel.split('/')));
      assert.equal(acl.보호, true, `${rel} 상속 차단`);
      assert.ok(acl.항목.every((x) => x.endsWith('|False|Allow')), `${rel} 상속 항목 없음: ${acl.항목.join(', ')}`);
      // 현재 사용자 단독(r2 GA8). LocalSystem(S-1-5-18)으로 돌아도 기대 집합이 중복 없이 한 SID가 되게 Set으로 만든다(r2 GA6).
      assert.deepEqual([...new Set(acl.항목.map((x) => x.split('|')[0]))].sort(), [...new Set([내SID])].sort(), `${rel} ACL: ${acl.항목.join(', ')}`);
      assert.ok(!acl.항목.some((x) => /^S-1-5-(?:32-545|11)\|/.test(x)), 'Users · Authenticated Users 제거');
      if (내SID !== 'S-1-5-18') assert.ok(!acl.항목.some((x) => /^S-1-5-(?:18|32-544)\|/.test(x)), 'SYSTEM · Administrators도 넣지 않는다');
    }
    assert.equal(fs.readFileSync(path.join(틀.home, ...자격.split('/')), 'utf8'), 새자격);
    assert.equal(임시남음(틀.home), false);
  });
});

test('38) GA4: 두 번째 파일 교체가 실패하면 첫 번째 파일을 원래 바이트로(없었으면 삭제로) 되돌리고 원래 오류를 던진다', async (t) => {
  const 표식실패 = (임시, { 파일 }) => { if (파일 === 'setup_marker.json') throw new Error('표식 교체 실패 주입'); };
  await t.test('원래 파일이 있던 경우', (tt) => {
    const 틀 = 샌드박스틀(tt, 본자격표, { [자격]: 'old-users', [표식]: 'old-marker' });
    assert.throws(() => 틀.준비({ acl적용함수: 표식실패 }), (e) => /표식 교체 실패 주입/.test(e.message) && !/되돌리기 실패/.test(e.message));
    assert.equal(fs.readFileSync(path.join(틀.home, ...자격.split('/')), 'utf8'), 'old-users', '첫 파일 원래 바이트 복구');
    assert.equal(fs.readFileSync(path.join(틀.home, ...표식.split('/')), 'utf8'), 'old-marker');
    assert.equal(임시남음(틀.home), false);
  });
  await t.test('원래 파일이 없던 경우', (tt) => {
    const 틀 = 샌드박스틀(tt, 본자격표);
    assert.throws(() => 틀.준비({ acl적용함수: 표식실패 }), /표식 교체 실패 주입/);
    assert.equal(fs.existsSync(path.join(틀.home, ...자격.split('/'))), false, '새로 만든 첫 파일 삭제');
    assert.equal(fs.existsSync(path.join(틀.home, ...표식.split('/'))), false);
    assert.equal(임시남음(틀.home), false);
  });
  await t.test('되돌리기까지 실패하면 두 오류를 함께 던진다', (tt) => {
    const 틀 = 샌드박스틀(tt, 본자격표, { [자격]: 'old-users', [표식]: 'old-marker' });
    let 자격횟수 = 0;
    assert.throws(() => 틀.준비({
      acl적용함수: (임시, { 파일, 종류 }) => {
        if (파일 === 'setup_marker.json') throw new Error('표식 교체 실패 주입');
        if (종류 !== '파일') return;
        자격횟수 += 1;
        if (자격횟수 > 1) throw new Error('복구 ACL 실패 주입');
      },
    }), (e) => /표식 교체 실패 주입/.test(e.message) && /되돌리기 실패[^\n]*sandbox_users\.json[^\n]*복구 ACL 실패 주입/.test(e.message));
    assert.equal(임시남음(틀.home), false);
  });
});

test('39) GA5 · GA6: 하드 링크(nlink > 1)와 fd 검사 뒤 경로 바꿔치기는 원본 · 대상 · 임시 파일 모두 차단한다', async (t) => {
  await t.test('원본 하드 링크', (tt) => {
    const 틀 = 샌드박스틀(tt, 본자격표, { [자격]: 'old-users', [표식]: 'old-marker' });
    fs.linkSync(path.join(틀.본자리, ...자격.split('/')), path.join(틀.뿌리, 'src-link.json'));
    const 전 = 폴더찍기(틀.home);
    assert.throws(() => 틀.준비({ acl적용함수: 아무acl }), /하드 링크가 감지되어 차단/);
    assert.deepEqual(폴더찍기(틀.home), 전);
  });
  await t.test('대상 하드 링크', (tt) => {
    const 틀 = 샌드박스틀(tt, 본자격표, { [자격]: 'old-users', [표식]: 'old-marker' });
    const 바깥 = path.join(틀.뿌리, 'victim.json');
    fs.linkSync(path.join(틀.home, ...자격.split('/')), 바깥);
    assert.throws(() => 틀.준비({ acl적용함수: 아무acl }), /하드 링크가 감지되어 차단/);
    assert.equal(fs.readFileSync(바깥, 'utf8'), 'old-users', '링크로 이어진 바깥 파일 무변경');
  });
  await t.test('세그먼트 단위', (tt) => {
    const 틀 = 샌드박스틀(tt, { 'a.json': '{}' });
    const a = path.join(틀.본자리, 'a.json');
    assert.equal(api.샌드박스세그먼트확인(a, '파일'), true);
    fs.linkSync(a, path.join(틀.본자리, 'b.json'));
    assert.throws(() => api.샌드박스세그먼트확인(a, '파일'), /하드 링크/);
    assert.equal(api.샌드박스세그먼트확인(틀.본자리, '폴더'), true, '폴더는 nlink를 보지 않는다');
  });
  await t.test('원본 lstat 뒤 열기 전에 다른 파일로 바꿔치기', (tt) => {
    const 틀 = 샌드박스틀(tt, 본자격표, { [자격]: 'old-users', [표식]: 'old-marker' });
    const 원본파일 = path.join(틀.본자리, ...자격.split('/'));
    const 전 = 폴더찍기(틀.home);
    const 원열기 = fs.openSync;
    let 바꿈 = false;
    fs.openSync = (f, ...a) => {
      if (!바꿈 && path.resolve(String(f)) === path.resolve(원본파일)) {
        바꿈 = true;
        const 다른 = path.join(틀.뿌리, 'swap.json');
        fs.writeFileSync(다른, 새자격);
        fs.renameSync(다른, 원본파일);
      }
      return 원열기(f, ...a);
    };
    try {
      assert.throws(() => 틀.준비({ acl적용함수: 아무acl }), /검사 뒤 바뀌었거나/);
    } finally { fs.openSync = 원열기; }
    assert.equal(바꿈, true);
    assert.deepEqual(폴더찍기(틀.home), 전);
  });
  await t.test('ACL 적용 뒤 임시 파일 바꿔치기', (tt) => {
    const 틀 = 샌드박스틀(tt, 본자격표, { [자격]: 'old-users', [표식]: 'old-marker' });
    const 전 = 폴더찍기(틀.home);
    let 바꿈 = null;
    let 바꾼자리 = null;
    assert.throws(() => 틀.준비({
      acl적용함수: (임시, { 종류 }) => {
        if (종류 !== '파일') return;
        const 다른 = `${임시}.other`;
        fs.writeFileSync(다른, 'swapped');
        try {
          fs.renameSync(다른, 임시);
          바꿈 = true;
          바꾼자리 = 임시;
        } catch (e) {
          // Windows NTFS는 열린 fd가 있는 파일 위 rename을 커널에서 막는다(리눅스만 덮어쓴다). 공격자 파일은 시험이 치운다.
          바꿈 = false;
          fs.unlinkSync(다른);
          throw e;
        }
      },
    }), (e) => /ACL 적용 뒤 바뀌어 차단/.test(e.message) || ['EPERM', 'EBUSY', 'EACCES'].includes(e.code));
    assert.notEqual(바꿈, null, '바꿔치기를 시도했다');
    if (process.platform === 'win32') assert.equal(바꿈, false, 'Windows는 열린 fd 위 바꿔치기를 커널이 차단한다');
    if (바꿈) {
      // 바뀐 파일은 남의 파일이므로 지우지 않고 남긴다(r3 GA4) — 스테이징 폴더도 비지 않아 그대로 남는다.
      assert.equal(fs.readFileSync(path.join(틀.home, ...자격.split('/')), 'utf8'), 'old-users', '대상 자격 무변경');
      assert.equal(fs.readFileSync(path.join(틀.home, ...표식.split('/')), 'utf8'), 'old-marker', '대상 표식 무변경');
      assert.equal(fs.readFileSync(바꾼자리, 'utf8'), 'swapped', '바꿔 넣은 파일을 지우지 않는다');
    } else {
      assert.deepEqual(폴더찍기(틀.home), 전, '대상 자격 무변경');
      assert.equal(임시남음(틀.home), false);
    }
  });
});

test('40) GA7: 0바이트 · 깨진 JSON · 배열 · 필수 칸 누락 원본은 정상 대상 자격을 1바이트도 덮어쓰지 않고 fail-closed', async (t) => {
  const 표식칸 = (덧) => JSON.stringify({ ...JSON.parse(새표식), ...덧 });
  const 자격칸 = (덧) => JSON.stringify({ ...JSON.parse(새자격), ...덧 });
  const 사용자 = (username, password) => ({ username, password });
  const 경우들 = [
    ['자격 0바이트', { [자격]: '' }, /비어 있어/],
    ['표식 0바이트', { [표식]: '' }, /비어 있어/],
    ['자격 깨진 JSON', { [자격]: '{"version":1,' }, /JSON이 깨져/],
    ['자격 배열', { [자격]: '[]' }, /JSON 객체가 아니라/],
    ['자격 null', { [자격]: 'null' }, /JSON 객체가 아니라/],
    ['자격 version 문자열', { [자격]: 자격칸({ version: '1' }) }, /필수 칸/],
    ['자격 online 누락', { [자격]: JSON.stringify({ version: 1, offline: {} }) }, /필수 칸/],
    ['자격 offline 배열', { [자격]: 자격칸({ offline: [] }) }, /필수 칸/],
    ['표식 offline_username 누락', { [표식]: JSON.stringify({ version: 1, online_username: 'b' }) }, /필수 칸/],
    ['표식 online_username 공백', { [표식]: 표식칸({ online_username: '  ' }) }, /필수 칸/],
    // r2 GA10: offline · online 안의 username · password 필수, 표식과 이름 교차 확인
    ['자격 offline · online 빈 객체', { [자격]: '{"version":1,"offline":{},"online":{}}' }, /필수 칸/],
    ['자격 offline password 빈 글', { [자격]: 자격칸({ offline: 사용자('CodexSandboxOffline', '') }) }, /필수 칸/],
    ['자격 online password 공백', { [자격]: 자격칸({ online: 사용자('CodexSandboxOnline', '   ') }) }, /필수 칸/],
    ['자격 online username 숫자', { [자격]: 자격칸({ online: 사용자(7, 'p') }) }, /필수 칸/],
    ['표식 version 누락', { [표식]: JSON.stringify({ offline_username: 'CodexSandboxOffline', online_username: 'CodexSandboxOnline' }) }, /필수 칸/],
    ['offline 이름 불일치', { [표식]: 표식칸({ offline_username: 'Other' }) }, /사용자 이름이 서로 달라/],
    ['online 이름 불일치', { [자격]: 자격칸({ online: 사용자('Other', 'p') }) }, /사용자 이름이 서로 달라/],
  ];
  for (const [이름, 덮개, 기대] of 경우들) {
    await t.test(이름, (tt) => {
      const 틀 = 샌드박스틀(tt, { ...본자격표, ...덮개 }, { [자격]: 'good-users', [표식]: 'good-marker' });
      const 전 = 폴더찍기(틀.home);
      assert.throws(() => 틀.준비({ acl적용함수: 아무acl }), 기대);
      assert.deepEqual(폴더찍기(틀.home), 전, '대상 무변경');
    });
  }
  if (process.platform !== 'win32') return;
  await t.test('통합: 깨진 원본이면 codex exec 없이 종료 1', async (tt) => {
    const r = 인프로세스틀(tt);
    const { 본자리 } = 샌드박스틀(tt, { ...본자격표, [자격]: '' });
    assert.equal(await r.돌리기({ 샌드박스본자리: 본자리 }), 1, r.줄들.join('\n'));
    assert.match(r.줄들.join('\n'), /Windows 샌드박스 준비 실패: 원본 샌드박스 파일이 비어 있어 동기화 차단/);
    assert.equal(r.exec수(), 0);
    assert.deepEqual(폴더찍기(path.join(r.bake, 'bake2')), {});
  });
});

test('41) GA8: 모델 최종 응답(stdout · stderr 끝 codex 블록)에 인용한 오류 로그 줄은 오탐하지 않고, 도구 실행 구간의 실제 오류는 잡는다', (t) => {
  const 로그줄 = '2026-12-10T01:02:03.123456Z ERROR codex_core::tools::router: error=exec_command failed: CryptUnprotectData failed: 2148073483';
  const 복호화 = 'Codex Windows 샌드박스 자격 복호화 실패(CryptUnprotectData failed)';
  const 답변 = `원인은 아래 로그입니다.\n${로그줄}\n샌드박스 자격을 다시 맞추면 됩니다.`;
  const 앞 = `${배너('workspace-write')}user\n로그 설명해줘\n`;
  const 사유 = (오류, 출력) => api.샌드박스차단사유({ 오류, 출력 });

  assert.equal(사유(`${앞}codex\n${답변}\ntokens used\n1,234\n`, `${답변}\n`), null, 'tokens used 앞 최종 응답 인용');
  assert.equal(사유(`${앞}codex\n${답변}\n`, `${답변}\n`), null, '끝의 최종 응답 인용');
  assert.equal(사유(`${앞}codex\n${답변}\ntokens used\n1\n`.replace(/\n/g, '\r\n'), `${답변}\n`.replace(/\n/g, '\r\n')), null, 'CRLF');
  assert.equal(사유(`${앞}codex\n${답변}\ntokens used\n1\n`, ''), 복호화, '최종 응답(stdout)이 없으면 제외하지 않는다');
  assert.equal(사유(`${앞}exec\npowershell -c dir\n${로그줄}\ncodex\n${답변}\ntokens used\n1\n`, `${답변}\n`), 복호화, '도구 실행 구간의 실제 오류');
  assert.equal(사유(`${앞}codex\n잠깐 확인합니다\n${로그줄}\ncodex\n${답변}\ntokens used\n1\n`, `${답변}\n`), 복호화, 'codex 한 줄 말 바로 뒤의 실제 도구 오류');
  assert.equal(사유(`${앞}codex\n${답변}\n${로그줄}\ntokens used\n1\n`, `${답변}\n`), 복호화, '응답 블록 뒤에 이어 찍힌 실제 오류');
  assert.equal(사유(`${앞}codex\n${답변}\n추가 문단\ntokens used\n1\n`, `${답변}\n`), 복호화, '최종 응답과 글자가 다르면 제외하지 않는다');

  const r = 워커틀(t, { 'tools/svc.js': '1\n' });
  const 배너앞 = 배너('workspace-write');
  const 통과 = r.돌리기({ stderr: `${배너앞}codex\n${답변}\nworker ok\ntokens used\n1,234\n`, stdout: `${답변}\n` });
  assert.equal(통과.status, 0, 통과.stderr);
  assert.doesNotMatch(통과.stderr, /샌드박스 차단 감지/);
  const 차단 = r.돌리기({ stderr: `${배너앞}exec\npowershell -c dir\n${로그줄}\ncodex\n${답변}\nworker ok\ntokens used\n1,234\n`, stdout: `${답변}\n` });
  assert.equal(차단.status, 1, 차단.stderr);
  assert.ok(차단.stderr.includes(`실행 환경 샌드박스 차단 감지(${복호화})`), 차단.stderr);
});

test('42) core.autocrlf=true 저장소의 LF 추적 파일: 손대지 않았으면 정상 반입(종료 0), 실행 중 실제 수정은 동시 수정 충돌(종료 5)', async (t) => {
  const r = 워커틀(t, { 'tools/svc.js': 'a\nb\n', 'tools/other.js': 'x\ny\n', 'tools/third.js': 'p\nq\n' });
  r.git('config', 'core.autocrlf', 'true');
  const 상태 = spawnSync('git', ['status', '--porcelain'], { cwd: r.repo, encoding: 'utf8', windowsHide: true });
  assert.equal(상태.stdout.trim(), '', '전제: 본 폴더 LF 파일은 git status에서 깨끗하다');
  assert.equal(r.읽기('tools/svc.js'), 'a\nb\n');

  await t.test('단위: 사본은 CRLF로 체크아웃되고 보강이 본 폴더 LF 기준을 찍는다', (tt) => {
    const head = r.git('rev-parse', 'HEAD');
    const 본기준 = api.본초기기준찍기(r.repo, head);
    const 사본 = api.격리사본만들기(r.repo, head, null);
    tt.after(() => {
      spawnSync('git', ['worktree', 'remove', '--force', 사본.사본뿌리], { cwd: r.repo, windowsHide: true });
      fs.rmSync(사본.사본뿌리, { recursive: true, force: true, maxRetries: 5 });
    });
    assert.equal(fs.readFileSync(path.join(사본.사본뿌리, 'tools', 'svc.js'), 'utf8'), 'a\r\nb\r\n', '전제: 격리 사본은 CRLF');
    assert.equal(본기준.맵.has('tools/svc.js'), false, '전제: 깨끗한 파일은 status 기준에 없다');
    assert.ok(api.본초기기준보강(r.repo, 사본.사본뿌리, 본기준, 사본.초기사본맵) >= 3);
    const 기준 = 본기준.맵.get('tools/svc.js');
    assert.equal(기준.존재, true);
    assert.equal(기준.sha, require('node:crypto').createHash('sha256').update('a\nb\n').digest('hex'), '본 폴더 실제 LF 해시');
    assert.ok(typeof 사본.초기사본맵.get('tools/svc.js').size === 'number', '초기사본맵에 크기 기록');
    assert.equal(api.본초기기준보강(r.repo, 사본.사본뿌리, { 맵: new Map() }, 사본.초기사본맵), 0, 'HEAD가 없는 기준은 보강하지 않는다');
    const 두번째 = { 앞HEAD: head, 맵: new Map() };
    assert.equal(api.본초기기준보강(r.bake, 사본.사본뿌리, 두번째, 사본.초기사본맵), 0, '본 폴더에 파일이 없으면 보강하지 않는다(fail-closed)');
    assert.equal(두번째.맵.size, 0);
  });

  const 정상 = r.돌리기({ actions: [{ op: 'write', path: 'tools/svc.js', content: 'a\nb\nc\n' }] });
  assert.equal(정상.status, 0, 정상.stderr);
  assert.equal(r.읽기('tools/svc.js'), 'a\nb\nc\n');

  const 충돌 = r.돌리기({ actions: [
    { op: 'write', inRealRepo: true, path: 'tools/other.js', content: 'someone else\n' },
    { op: 'write', path: 'tools/other.js', content: 'mine\n' },
  ] });
  assert.equal(충돌.status, 5, 충돌.stderr);
  assert.match(충돌.stderr, /tools\/other\.js: 맡긴 뒤 본 폴더에서 바뀌었다/);
  assert.equal(r.읽기('tools/other.js'), 'someone else\n', '다른 작업자의 변경 보존');

  // 같은 파일 · 같은 크기로 실행 중 바꿔도(LF 그대로) 해시로 잡는다.
  const 같은크기 = r.돌리기({ actions: [
    { op: 'write', inRealRepo: true, path: 'tools/third.js', content: 'P\nQ\n' },
    { op: 'write', path: 'tools/third.js', content: 'mine\n' },
  ] });
  assert.equal(같은크기.status, 5, 같은크기.stderr);
  assert.equal(r.읽기('tools/third.js'), 'P\nQ\n');
});

/**
 * 「사본 생성 중 다른 작업자 수정」을 재현하는 훅 — 격리 사본에 본 폴더 미커밋 변경을 덮어씌운 뒤,
 * 사본 초기 해시 맵을 훑기 시작하는 순간(사본 뿌리 첫 readdir)에 본 폴더 파일을 바꾼다.
 */
function 사본생성중(t, 할일) {
  const 원임시 = fs.mkdtempSync;
  const 원목록 = fs.readdirSync;
  let 사본 = null;
  let 한번 = false;
  fs.mkdtempSync = (prefix, ...a) => {
    const 결과 = 원임시(prefix, ...a);
    if (!사본 && path.basename(String(prefix)) === 'synk-gpt-worker-sb-') 사본 = fs.realpathSync.native(결과);
    return 결과;
  };
  fs.readdirSync = (d, ...a) => {
    if (!한번 && 사본 && path.resolve(String(d)) === 사본) { 한번 = true; 할일(); }
    return 원목록(d, ...a);
  };
  const 풀기 = () => { fs.mkdtempSync = 원임시; fs.readdirSync = 원목록; return 한번; };
  t.after(풀기);
  return 풀기;
}

test('43) r2 GA1: 사본 생성 중 본 폴더의 깨끗한 파일 내용이 바뀌면 보강하지 않아 종료 5로 막고, 줄끝(LF ↔ CRLF)만 다르면 보강해 종료 0', async (t) => {
  const sha = (x) => require('node:crypto').createHash('sha256').update(x).digest('hex');
  await t.test('통합: 내용 변경(크기 다름)은 동시 수정 충돌 종료 5 · 다른 작업자 변경 보존', async (tt) => {
    const r = 인프로세스틀(tt);
    fs.writeFileSync(path.join(r.뿌리, 'fake-cfg.json'), JSON.stringify({ actions: [{ op: 'write', path: 'tools/svc.js', content: 'mine\n' }] }));
    const 끝 = 사본생성중(tt, () => r.쓰기('tools/svc.js', 'someone else changed this\n'));
    const 코드 = await r.돌리기();
    assert.equal(끝(), true, '전제: 사본 생성 중 본 파일을 바꿨다');
    assert.equal(코드, 5, r.줄들.join('\n'));
    assert.match(r.줄들.join('\n'), /tools\/svc\.js: 맡긴 뒤 본 폴더에서 바뀌었다/);
    assert.equal(r.읽기('tools/svc.js'), 'someone else changed this\n', '다른 작업자의 변경 보존');
  });
  await t.test('통합: 줄끝만 CRLF로 바뀌면 정상 보강 뒤 종료 0 반입', async (tt) => {
    const r = 인프로세스틀(tt);
    r.쓰기('tools/svc.js', 'a\nb\n');
    r.git('commit', '-q', '-am', 'lf');
    fs.writeFileSync(path.join(r.뿌리, 'fake-cfg.json'), JSON.stringify({ actions: [{ op: 'write', path: 'tools/svc.js', content: 'a\nb\nc\n' }] }));
    const 끝 = 사본생성중(tt, () => r.쓰기('tools/svc.js', 'a\r\nb\r\n'));
    const 코드 = await r.돌리기();
    assert.equal(끝(), true);
    assert.equal(코드, 0, r.줄들.join('\n'));
    assert.equal(r.읽기('tools/svc.js'), 'a\nb\nc\n');
  });
  await t.test('단위: 내용 변경 · 0x00 바이너리는 보강하지 않고, 줄끝만 다르면 본 폴더 해시로 보강한다', (tt) => {
    const r = 임시저장소(tt, { 'tools/a.js': 'x\ny\n', 'tools/b.js': 'p\nq\n', 'bin/c.dat': Buffer.from([0x61, 0x00, 0x0a]) });
    const head = r.git('rev-parse', 'HEAD');
    const 본기준 = api.본초기기준찍기(r.repo, head);
    const 사본 = api.격리사본만들기(r.repo, head, null);
    // 사본이 만들어진 뒤 · 보강 전에 본 폴더가 바뀐다.
    r.쓰기('tools/a.js', 'x\r\ny\r\n'); // 줄끝만
    r.쓰기('tools/b.js', 'P\nQ\nR\n'); // 내용 변경
    r.쓰기('bin/c.dat', Buffer.from([0x61, 0x00, 0x0d, 0x0a])); // 바이너리 CRLF
    tt.after(() => {
      spawnSync('git', ['worktree', 'remove', '--force', 사본.사본뿌리], { cwd: r.repo, windowsHide: true });
      fs.rmSync(사본.사본뿌리, { recursive: true, force: true, maxRetries: 5 });
    });
    assert.equal(api.본초기기준보강(r.repo, 사본.사본뿌리, 본기준, 사본.초기사본맵), 1);
    assert.equal(본기준.맵.get('tools/a.js').sha, sha('x\r\ny\r\n'));
    assert.equal(본기준.맵.has('tools/b.js'), false, '내용이 바뀐 파일은 보강하지 않는다');
    assert.equal(본기준.맵.has('bin/c.dat'), false, '바이너리는 줄끝 정규화 대상이 아니다');
    const 뒤 = new Map(사본.초기사본맵);
    for (const rel of ['tools/b.js', 'bin/c.dat']) 뒤.set(rel, { ...뒤.get(rel), sha: 'changed' });
    const 반입 = api.허용변경반입(r.repo, 사본.사본뿌리, ['tools/b.js', 'bin/c.dat'], 사본.초기사본맵, 뒤, 본기준);
    assert.deepEqual(반입.들임, []);
    assert.equal(반입.겹침.length, 2);
    assert.equal(fs.readFileSync(path.join(r.repo, 'tools', 'b.js'), 'utf8'), 'P\nQ\nR\n');
  });
});

test('44) r2 GA2: 깨진 원본 JSON 오류에는 파일 내용 조각이 한 글자도 실리지 않는다', (t) => {
  const 틀 = 샌드박스틀(t, { ...본자격표, [자격]: '{"password":DEMO_SECRET_TOKEN}' }, { [자격]: 'good-users', [표식]: 'good-marker' });
  const 전 = 폴더찍기(틀.home);
  let 잡힌 = null;
  try { 틀.준비({ acl적용함수: 아무acl }); } catch (e) { 잡힌 = e; }
  assert.ok(잡힌, '던져야 한다');
  assert.match(잡힌.message, /JSON이 깨져 동기화 차단: sandbox_users\.json$/);
  assert.doesNotMatch(`${잡힌.message}\n${잡힌.stack}`, /DEMO_SECRET_TOKEN|DEMO|password/);
  assert.deepEqual(폴더찍기(틀.home), 전);
});

test('45) r2 GA3: CODEX_BIN 시험 환경에서 본자리 없이 직접 부르면 실제 ~/.codex를 읽지 않고 건너뛴다', (t) => {
  const 가짜홈 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-gpt-worker-home-'));
  t.after(() => fs.rmSync(가짜홈, { recursive: true, force: true, maxRetries: 5 }));
  표채우기(path.join(가짜홈, '.codex'), 본자격표);
  const 시험집 = path.join(가짜홈, 'bake-test');
  fs.mkdirSync(시험집);
  const 전환경 = { CODEX_BIN: process.env.CODEX_BIN, HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE };
  t.after(() => { for (const [k, v] of Object.entries(전환경)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; } });
  process.env.HOME = 가짜홈;
  process.env.USERPROFILE = 가짜홈;
  assert.equal(path.resolve(os.homedir()), path.resolve(가짜홈), '전제: 홈이 가짜 홈이다');
  process.env.CODEX_BIN = path.join(가짜홈, 'fake-codex.cjs');
  const 열린것 = [];
  const 원열기 = fs.openSync;
  fs.openSync = (f, ...a) => { 열린것.push(String(f)); return 원열기(f, ...a); };
  let 결과;
  try { 결과 = api.윈도우샌드박스준비(시험집, { 플랫폼: 'win32', acl적용함수: 아무acl }); } finally { fs.openSync = 원열기; }
  assert.deepEqual(결과, { 상태: '건너뜀', 동기화파일: [] });
  assert.deepEqual(열린것, [], '파일을 하나도 열지 않는다');
  assert.deepEqual(폴더찍기(시험집), {}, '복사 0건');

  // CODEX_BIN이 없으면 기본 본자리(가짜 홈의 ~/.codex)로 동기화한다.
  delete process.env.CODEX_BIN;
  assert.equal(api.윈도우샌드박스준비(시험집, { 플랫폼: 'win32', acl적용함수: 아무acl }).상태, '동기화');
  assert.equal(fs.readFileSync(path.join(시험집, ...자격.split('/')), 'utf8'), 새자격);
});

/** 다른 연결에서 BEGIN IMMEDIATE를 기다리지 않고 시도해, 잠금 DB가 지금 잡혀 있는지 본다. */
function 잠금잡혀있나(home) {
  if (!fs.existsSync(잠금DB(home))) return false;
  const db = new DatabaseSync(잠금DB(home), { timeout: 0 });
  try {
    db.exec('PRAGMA busy_timeout = 0;');
    try { db.exec('BEGIN IMMEDIATE;'); } catch (e) {
      if (/locked|busy/i.test(e.message)) return true;
      throw e;
    }
    db.exec('ROLLBACK;');
    return false;
  } finally { db.close(); }
}

/** 시험 연결 하나로 잠금 DB의 BEGIN IMMEDIATE를 쥔다 — 돌려준 함수를 부르면 놓는다. */
function 잠금쥐기(home) {
  const db = new DatabaseSync(잠금DB(home));
  db.exec('PRAGMA journal_mode = DELETE;');
  db.exec('BEGIN IMMEDIATE;');
  return () => { try { db.exec('ROLLBACK;'); } catch { /* 이미 끝남 */ } db.close(); };
}

/** 자식이 아직 살아 있으면 SIGKILL로 끄고 끝난 것을 본다(10초 상한) — 본문이 깨진 길에서도 자식이 남지 않게 한다.
 *  끝났으면 true다. 10초 안에 끝나지 않으면 관과 참조를 놓아 이 시험 파일을 붙잡지 않게 하고 false를 돌려준다. */
async function 자식끄기(자식) {
  if (자식.exitCode !== null || 자식.signalCode !== null) return true;
  const 끝남 = new Promise((resolve) => 자식.once('exit', () => resolve(true)));
  try { 자식.kill('SIGKILL'); } catch { /* 이미 끝남 */ }
  let 시계;
  const 끝났나 = await Promise.race([끝남, new Promise((resolve) => { 시계 = setTimeout(resolve, 10_000, false); })]);
  clearTimeout(시계);
  if (!끝났나) {
    for (const 관 of [자식.stdin, 자식.stdout, 자식.stderr]) 관?.destroy();
    자식.unref();
  }
  return 끝났나;
}

test('46) r2 GA4: 계정 잠금으로 직렬화하고, 되돌리기는 이번 실행이 쓴 바이트일 때만 한다', async (t) => {
  await t.test('되돌리기 직전 다른 실행이 첫 파일을 갱신했으면 지우지도 덮지도 않는다(원래 파일 있음 · 없음)', (tt) => {
    for (const 집표 of [{ [자격]: 'old-users', [표식]: 'old-marker' }, {}]) {
      const 틀 = 샌드박스틀(tt, 본자격표, 집표);
      const 남의자격 = JSON.stringify({ version: 2, offline: { username: 'X', password: 'other-run' }, online: { username: 'Y', password: 'other-run' } });
      assert.throws(() => 틀.준비({
        acl적용함수: (경로, { 파일 }) => {
          if (파일 !== 'setup_marker.json') return;
          fs.writeFileSync(path.join(틀.home, ...자격.split('/')), 남의자격);
          throw new Error('표식 교체 실패 주입');
        },
      }), (e) => /표식 교체 실패 주입/.test(e.message) && /다른 실행이 갱신해 되돌리지 않음[^\n]*sandbox_users\.json/.test(e.message));
      assert.equal(fs.readFileSync(path.join(틀.home, ...자격.split('/')), 'utf8'), 남의자격, '남이 쓴 바이트 그대로');
      assert.equal(잠금잡혀있나(틀.home), false, '잠금이 풀렸다');
      assert.equal(임시남음(틀.home), false);
    }
  });
  await t.test('r4 GA2 · GA5: 다른 실행이 같은 바이트를 담은 새 파일(다른 inode)로 바꿨으면 지우지도 덮지도 않는다(원래 파일 있음 · 없음)', (tt) => {
    for (const 집표 of [{ [자격]: 'old-users', [표식]: 'old-marker' }, {}]) {
      const 틀 = 샌드박스틀(tt, 본자격표, 집표);
      const 자격경로 = path.join(틀.home, ...자격.split('/'));
      let 새파일ino = null;
      let 게시ino = null;
      assert.throws(() => 틀.준비({
        acl적용함수: (경로, { 파일 }) => {
          if (파일 !== 'setup_marker.json') return;
          게시ino = fs.lstatSync(자격경로, { bigint: true }).ino;
          const 남의임시 = path.join(틀.home, '.sandbox-secrets', 'other-run.tmp');
          fs.writeFileSync(남의임시, 새자격);
          fs.renameSync(남의임시, 자격경로);
          새파일ino = fs.lstatSync(자격경로, { bigint: true }).ino;
          throw new Error('표식 교체 실패 주입');
        },
      }), (e) => /표식 교체 실패 주입/.test(e.message) && /다른 실행이 갱신해 되돌리지 않음[^\n]*sandbox_users\.json/.test(e.message));
      assert.notEqual(새파일ino, null);
      assert.notEqual(새파일ino, 게시ino, '교체해 넣은 새 파일은 다른 inode');
      assert.equal(fs.lstatSync(자격경로, { bigint: true }).ino, 새파일ino, '새 파일이 지워지거나 바뀌지 않았다');
      assert.equal(fs.readFileSync(자격경로, 'utf8'), 새자격, '내용 그대로(옛 값으로 덮지 않음)');
      assert.equal(잠금잡혀있나(틀.home), false, '잠금이 풀렸다');
      assert.equal(임시남음(틀.home), false);
    }
  });
  await t.test('성공 · 실패 모두 끝나면 잠금이 바로 풀리고, 교체 중에는 다른 연결이 잡지 못한다', (tt) => {
    const 틀 = 샌드박스틀(tt, 본자격표);
    let 잠금보임 = false;
    assert.deepEqual(틀.준비({ acl적용함수: () => { 잠금보임 = 잠금보임 || 잠금잡혀있나(틀.home); } }).상태, '동기화');
    assert.equal(잠금보임, true, '교체 중에는 잠금이 잡혀 있다');
    assert.equal(잠금잡혀있나(틀.home), false);
    const 틀2 = 샌드박스틀(tt, { ...본자격표, [자격]: '' });
    assert.throws(() => 틀2.준비(), /비어 있어/);
    assert.equal(잠금잡혀있나(틀2.home), false);
  });
  await t.test('잠금 자리(.lock.sqlite · -journal)가 링크이거나 폴더면 차단', (tt) => {
    for (const 덧 of ['', '-journal']) {
      for (const 방식 of ['링크', '폴더']) {
        const 틀 = 샌드박스틀(tt, 본자격표);
        const 밖 = path.join(틀.뿌리, 'outside-lock');
        fs.writeFileSync(밖, '');
        const 자리 = `${잠금DB(틀.home)}${덧}`;
        if (방식 === '링크') {
          try { fs.symlinkSync(밖, 자리, 'file'); } catch (e) {
            if (e.code === 'EPERM') continue;
            throw e;
          }
        } else fs.mkdirSync(자리);
        assert.throws(() => 틀.준비(), /잠금 자리가 링크이거나/);
        assert.equal(fs.readFileSync(밖, 'utf8'), '', '링크 너머 파일 무변경');
        assert.equal(fs.existsSync(path.join(틀.home, ...자격.split('/'))), false);
      }
    }
  });
});

test('47) r2 GA5: whoami CSV의 SID 칸은 S-1-5-… · Entra ID S-1-12-…를 받고 형식이 아니면 거른다', () => {
  assert.equal(api.whoamiSID해석('"desktop-1\\q1212","S-1-5-21-111-222-333-1001"\r\n'), 'S-1-5-21-111-222-333-1001');
  assert.equal(api.whoamiSID해석('"azuread\\yuho","S-1-12-1-1234567890-1234567890-1234567890-1234567890"\r\n'), 'S-1-12-1-1234567890-1234567890-1234567890-1234567890');
  assert.equal(api.whoamiSID해석('"nt authority\\system","S-1-5-18"'), 'S-1-5-18');
  assert.equal(api.whoamiSID해석('"a ""quoted"" name","S-1-12-1-5"'), 'S-1-12-1-5');
  for (const 나쁜 of ['', '"x"', '"x","S-1-"', '"x","S-1-5-21-abc"', '"x","S-1-5"', '"x","S-1-5-21-1 extra"', '"S-1-5-21-1","name"']) {
    assert.equal(api.whoamiSID해석(나쁜), null, 나쁜);
  }
});

test('48) r2 GA7: home · 본자리의 상위 경로 어디든 링크가 있거나 명시한 CODEX_BAKE_DIR가 링크면 차단', async (t) => {
  const 링크 = (대상, 자리) => fs.symlinkSync(대상, 자리, 'junction');
  await t.test('본자리 상위 폴더 정션', (tt) => {
    const 틀 = 샌드박스틀(tt, 본자격표);
    const 상위링크 = path.join(틀.뿌리, 'linked-parent');
    링크(틀.뿌리, 상위링크);
    const 전 = 폴더찍기(틀.home);
    assert.throws(() => api.윈도우샌드박스준비(틀.home, { 본자리: path.join(상위링크, 'main'), 플랫폼: 'win32', acl적용함수: 아무acl }), /심볼릭 링크\/정션[^\n]*linked-parent/);
    assert.deepEqual(폴더찍기(틀.home), 전);
  });
  await t.test('home 상위 폴더 정션(bake 뿌리 정션 아래 bake1)', (tt) => {
    const 틀 = 샌드박스틀(tt, 본자격표);
    const 상위링크 = path.join(틀.뿌리, 'linked-bake');
    링크(틀.뿌리, 상위링크);
    assert.throws(() => api.윈도우샌드박스준비(path.join(상위링크, 'bake1'), { 본자리: 틀.본자리, 플랫폼: 'win32', acl적용함수: 아무acl }), /심볼릭 링크\/정션[^\n]*linked-bake/);
    assert.equal(fs.existsSync(path.join(틀.home, ...자격.split('/'))), false, '정션 너머에 쓰지 않는다');
  });
  await t.test('명시한 CODEX_BAKE_DIR 자체가 정션', (tt) => {
    const 틀 = 샌드박스틀(tt, 본자격표);
    const 굽기링크 = path.join(틀.뿌리, 'bake-junction');
    링크(틀.뿌리, 굽기링크);
    const 전 = process.env.CODEX_BAKE_DIR;
    tt.after(() => { if (전 === undefined) delete process.env.CODEX_BAKE_DIR; else process.env.CODEX_BAKE_DIR = 전; });
    process.env.CODEX_BAKE_DIR = 굽기링크;
    assert.throws(() => 틀.준비(), /심볼릭 링크\/정션[^\n]*CODEX_BAKE_DIR[^\n]*bake-junction/);
    assert.equal(fs.existsSync(path.join(틀.home, ...자격.split('/'))), false);
    process.env.CODEX_BAKE_DIR = 틀.뿌리;
    assert.equal(틀.준비().상태, '동기화', '실제 폴더 CODEX_BAKE_DIR는 통과');
  });
  await t.test('상위경로링크검사 단위: 허용 목록 · 없는 경로', (tt) => {
    const 틀 = 샌드박스틀(tt, {});
    const 상위링크 = path.join(틀.뿌리, 'allowed-junction');
    링크(틀.뿌리, 상위링크);
    assert.throws(() => api.상위경로링크검사(path.join(상위링크, 'bake1')), /allowed-junction/);
    assert.doesNotThrow(() => api.상위경로링크검사(path.join(상위링크, 'bake1'), { 허용정션경로들: [상위링크] }));
    assert.doesNotThrow(() => api.상위경로링크검사(path.join(틀.뿌리, 'nope', 'deeper')));
    assert.doesNotThrow(() => api.상위경로링크검사(틀.home));
  });
});

test('49) r2 GA8 · GA9: 잠긴 스테이징 폴더 ACL → 빈 임시 파일 ACL → 쓰기 → 교체 순서이며, 스테이징 폴더는 남지 않는다', (t) => {
  const 틀 = 샌드박스틀(t, 본자격표, { [자격]: 'old-users', [표식]: 'old-marker' });
  const 기록 = [];
  const 결과 = 틀.준비({
    acl적용함수: (경로, { 폴더, 파일, 종류 }) => {
      const st = fs.lstatSync(경로);
      기록.push({ 경로, 폴더, 파일, 종류, 폴더임: st.isDirectory(), 크기: st.isFile() ? st.size : null, 안: 종류 === '폴더' ? fs.readdirSync(경로) : null });
    },
  });
  assert.deepEqual(결과, { 상태: '동기화', 동기화파일: [자격, 표식] });
  assert.deepEqual(기록.map((x) => `${x.파일}:${x.종류}`), ['sandbox_users.json:폴더', 'sandbox_users.json:파일', 'setup_marker.json:폴더', 'setup_marker.json:파일']);
  for (let i = 0; i < 기록.length; i += 2) {
    const [폴더ACL, 파일ACL] = [기록[i], 기록[i + 1]];
    assert.equal(폴더ACL.폴더임, true);
    assert.deepEqual(폴더ACL.안, [], '스테이징 폴더 ACL은 파일을 만들기 전에 건다');
    assert.equal(path.dirname(폴더ACL.경로), path.join(틀.home, 폴더ACL.폴더), '스테이징 폴더는 대상 폴더 안에 있다');
    assert.match(path.basename(폴더ACL.경로), /^\.synk-stage-\d+-[0-9a-f-]{36}$/);
    assert.equal(path.dirname(파일ACL.경로), 폴더ACL.경로, '임시 파일은 잠긴 스테이징 폴더 안에서 만든다');
    assert.equal(파일ACL.크기, 0, '파일 ACL도 바이트를 쓰기 전에 건다');
    assert.equal(fs.existsSync(폴더ACL.경로), false, '스테이징 폴더 정리');
  }
  assert.equal(fs.readFileSync(path.join(틀.home, ...자격.split('/')), 'utf8'), 새자격);
  assert.equal(fs.readFileSync(path.join(틀.home, ...표식.split('/')), 'utf8'), 새표식);
  assert.equal(임시남음(틀.home), false);

  // 스테이징 폴더 ACL이 실패하면 임시 파일을 만들지 않는다.
  const 틀2 = 샌드박스틀(t, 본자격표, { [자격]: 'old-users', [표식]: 'old-marker' });
  const 만든것 = [];
  const 원열기 = fs.openSync;
  fs.openSync = (f, ...a) => { if (String(f).includes('.synk-stage-')) 만든것.push(String(f)); return 원열기(f, ...a); };
  try {
    assert.throws(() => 틀2.준비({ acl적용함수: (경로, { 종류 }) => { if (종류 === '폴더') throw new Error('폴더 ACL 실패 주입'); } }), /폴더 ACL 실패 주입/);
  } finally { fs.openSync = 원열기; }
  assert.deepEqual(만든것, [], '폴더 ACL 실패면 임시 파일 생성 0건');
  assert.equal(임시남음(틀2.home), false);
  assert.equal(fs.readFileSync(path.join(틀2.home, ...자격.split('/')), 'utf8'), 'old-users');
});

test('50) r3 GA1 · GA5 · GA6: SQLite OS 잠금(BEGIN IMMEDIATE)은 잠금대기ms 뒤 무한 반복 없이 끝나고, 쥔 쪽이 놓거나 강제 종료되면 바로 잡힌다', async (t) => {
  // 시간 상한(무한 반복 없이 끝남 · 놓은 뒤 기다리지 않음)은 한가한 PC에서만 판정한다(tests/_부하판정.cjs). 바쁜 PC에서는
  // 300ms 대기가 4,838ms, 놓은 뒤 획득이 2초를 넘겼다(12-16). 못 채운 자리에서 부하만 재어 두고 판정은 다른 확인을 다 본 끝에서 한다.
  await t.test('같은 프로세스 두 연결: 쥔 동안 시간 초과 · 놓으면 즉시 획득', (tt) => {
    const 틀 = 샌드박스틀(tt, 본자격표, { [자격]: 'old-users' });
    // 부하는 잠금을 쥐기 전에 잰다. 쥔 뒤 놓기를 보장하는 try 앞에서 던지면 연결과 잠금이 남는다.
    const 부하 = loadWatch();
    const 놓기 = 잠금쥐기(틀.home);
    const 전 = 폴더찍기(틀.home);
    const 시작 = Date.now();
    try {
      assert.throws(() => 틀.준비({ 잠금대기ms: 300 }), /잠금을 잡지 못해 차단/);
    } finally { 놓기(); }
    const 걸림 = Date.now() - 시작;
    assert.ok(걸림 >= 250, `잠금대기ms만큼 기다렸다(${걸림}ms)`);
    if (걸림 >= 3000) 부하.missed();
    assert.deepEqual(폴더찍기(틀.home), 전, '쓰기 0건');
    // 실제 icacls 시간을 빼고 잠금 획득만 재려고 ACL 단계는 빈 함수로 둔다.
    const 다시 = Date.now();
    assert.equal(틀.준비({ 잠금대기ms: 300, acl적용함수: 아무acl }).상태, '동기화');
    const 다시걸림 = Date.now() - 다시;
    if (다시걸림 >= 2000) 부하.missed();
    assert.equal(잠금잡혀있나(틀.home), false);
    if ((걸림 >= 3000 || 다시걸림 >= 2000) && 부하.skipIfLoaded(tt, `잠금 시간 상한(대기 ${걸림}ms < 3000, 놓은 뒤 ${다시걸림}ms < 2000)`)) return;
    assert.ok(걸림 < 3000, `무한 반복 없이 끝났다(${걸림}ms)`);
    assert.ok(다시걸림 < 2000, `놓은 뒤에는 기다리지 않고 잡는다(${다시걸림}ms)`);
  });
  await t.test('두 프로세스: 다른 프로세스가 쥐면 시간 초과, 그 프로세스를 강제 종료하면 낡은 잠금 회수 없이 바로 획득', async (tt) => {
    const 틀 = 샌드박스틀(tt, 본자격표, { [자격]: 'old-users' });
    const 자식 = spawn(process.execPath, ['-e', `
      const { DatabaseSync } = require('node:sqlite');
      const db = new DatabaseSync(process.argv[1]);
      db.exec('PRAGMA journal_mode = DELETE;');
      db.exec('BEGIN IMMEDIATE;');
      process.stdout.write('held\\n');
      setInterval(() => {}, 1000);
    `, 잠금DB(틀.home)], { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    tt.after(() => { try { 자식.kill('SIGKILL'); } catch { /* 이미 끝남 */ } });
    // 본문이 깨져도 자식을 끄고 끝난 것을 본 뒤에 나간다. node:test는 뒷정리를 건 차례로 돌다가 하나가 던지면 나머지를 돌지 않는데,
    // 먼저 건 폴더 지우기(샌드박스틀)가 자식이 연 SQLite 파일 때문에 EPERM으로 던져 위의 자식 끄기가 빠졌다. 자식이 살아 있는 동안
    // 시험 파일은 끝나지 않았다(12-16, 바쁜 PC에서 시간 확인이 깨진 판).
    try {
      await new Promise((resolve, reject) => {
        let 글 = '';
        자식.stdout.on('data', (d) => { 글 += d; if (글.includes('held')) resolve(); });
        자식.on('exit', (code) => reject(new Error(`잠금 자식이 먼저 끝남(${code})`)));
      });
      const 전 = 폴더찍기(틀.home);
      const 부하 = loadWatch();
      const 시작 = Date.now();
      assert.throws(() => 틀.준비({ 잠금대기ms: 300 }), /잠금을 잡지 못해 차단/);
      const 걸림 = Date.now() - 시작;
      assert.ok(걸림 >= 250, `정해진 시간만큼 기다렸다(${걸림}ms)`);
      if (걸림 >= 3000) 부하.missed();
      assert.deepEqual(폴더찍기(틀.home), 전, '쓰기 0건');
      자식.removeAllListeners('exit');
      assert.ok(await 자식끄기(자식), '잠금을 쥔 자식이 강제 종료 뒤 10초 안에 끝나지 않았다');
      assert.equal(틀.준비({ 잠금대기ms: 300 }).상태, '동기화', '강제 종료된 프로세스의 잠금은 OS가 풀었다');
      assert.match(fs.readFileSync(path.join(틀.home, ...자격.split('/')), 'utf8'), /new-users/);
      if (걸림 >= 3000 && 부하.skipIfLoaded(tt, `잠금 대기 상한(${걸림}ms < 3000)`)) return;
      assert.ok(걸림 < 3000, `정해진 시간만 기다렸다(${걸림}ms)`);
    } finally {
      await 자식끄기(자식);
    }
  });
  await t.test('잠금 DB 자체가 심볼릭 링크면 fail-closed', (tt) => {
    const 틀 = 샌드박스틀(tt, 본자격표);
    const 밖 = path.join(틀.뿌리, 'outside.sqlite');
    fs.writeFileSync(밖, '');
    try { fs.symlinkSync(밖, 잠금DB(틀.home), 'file'); } catch (e) {
      if (e.code === 'EPERM') { tt.skip('파일 심볼릭 링크 권한 없음'); return; }
      throw e;
    }
    assert.throws(() => 틀.준비(), /잠금 자리가 링크이거나[^\n]*심볼릭 링크/);
    assert.equal(fs.statSync(밖).size, 0, '링크 너머 파일에 SQLite가 쓰지 않았다');
    assert.equal(fs.existsSync(path.join(틀.home, ...자격.split('/'))), false);
  });
  await t.test('잠금 DB가 하드 링크면 fail-closed', (tt) => {
    const 틀 = 샌드박스틀(tt, 본자격표);
    const 밖 = path.join(틀.뿌리, 'outside-hard.sqlite');
    fs.writeFileSync(밖, '');
    fs.linkSync(밖, 잠금DB(틀.home));
    assert.throws(() => 틀.준비(), /잠금 자리가 링크이거나[^\n]*하드 링크/);
    assert.equal(fs.statSync(밖).size, 0);
  });
});

test('51) r3 GA2 · GA7: 정션 아래 일반 하위 폴더를 CODEX_BAKE_DIR로 명시하면 상위 정션까지 잡아 차단한다', async (t) => {
  await t.test('단위: 윈도우샌드박스준비', (tt) => {
    const 틀 = 샌드박스틀(tt, 본자격표);
    const 정션뿌리 = path.join(틀.뿌리, 'junction-root');
    fs.symlinkSync(틀.뿌리, 정션뿌리, 'junction');
    const 전 = process.env.CODEX_BAKE_DIR;
    tt.after(() => { if (전 === undefined) delete process.env.CODEX_BAKE_DIR; else process.env.CODEX_BAKE_DIR = 전; });
    fs.mkdirSync(path.join(틀.뿌리, 'bake-sub'));
    process.env.CODEX_BAKE_DIR = path.join(정션뿌리, 'bake-sub');
    assert.throws(() => 틀.준비(), /심볼릭 링크\/정션[^\n]*CODEX_BAKE_DIR[^\n]*junction-root/);
    assert.equal(fs.existsSync(path.join(틀.home, ...자격.split('/'))), false, '쓰기 0건');
    assert.equal(fs.existsSync(잠금DB(틀.home)), false, '잠금 DB도 만들지 않는다');
  });
  if (process.platform !== 'win32') return;
  await t.test('통합: 실행하기는 codex exec 없이 종료 1', async (tt) => {
    const r = 인프로세스틀(tt);
    const { 본자리 } = 샌드박스틀(tt, 본자격표);
    const 정션뿌리 = path.join(r.뿌리, 'junction-root');
    fs.symlinkSync(path.dirname(r.bake), 정션뿌리, 'junction');
    process.env.CODEX_BAKE_DIR = path.join(정션뿌리, path.basename(r.bake));
    assert.equal(await r.돌리기({ 샌드박스본자리: 본자리 }), 1, r.줄들.join('\n'));
    assert.match(r.줄들.join('\n'), /Windows 샌드박스 준비 실패: [^\n]*CODEX_BAKE_DIR[^\n]*junction-root/);
    assert.equal(r.exec수(), 0, 'codex exec를 부르지 않는다');
    assert.deepEqual(폴더찍기(path.join(r.bake, 'bake2')), {}, '정션 너머 계정 폴더에 한 건도 쓰지 않는다');
  });
});

test('52) r3 GA4: 스테이징 폴더 · 임시 파일이 바꿔치기되면 예외로 멈추고, 정리 단계는 남의 파일을 하나도 지우지 않는다', async (t) => {
  /** 임시 파일 ACL이 걸린 뒤 처음 닫히는 fd(= 임시 파일 fd)를 닫은 직후, renameSync 전에 바꿔치기를 끼운다. */
  const fd닫은뒤 = (tt, 바꾸기) => {
    let 임시 = null;
    const 원닫기 = fs.closeSync;
    tt.after(() => { fs.closeSync = 원닫기; });
    fs.closeSync = (fd, ...a) => {
      const r = 원닫기(fd, ...a);
      if (임시) { const 지금 = 임시; 임시 = null; fs.closeSync = 원닫기; 바꾸기(지금); }
      return r;
    };
    return (경로, { 종류 }) => { if (종류 === '파일') 임시 = 경로; };
  };
  await t.test('스테이징 폴더를 keep.txt가 든 다른 일반 폴더로 교체', (tt) => {
    const 틀 = 샌드박스틀(tt, 본자격표, { [자격]: 'old-users', [표식]: 'old-marker' });
    const 대상 = path.join(틀.home, ...자격.split('/'));
    let 교체폴더 = null;
    const acl = fd닫은뒤(tt, (임시) => {
      교체폴더 = path.dirname(임시);
      fs.renameSync(교체폴더, path.join(틀.뿌리, 'moved-stage'));
      fs.mkdirSync(교체폴더);
      fs.writeFileSync(path.join(교체폴더, 'keep.txt'), 'keep');
      fs.writeFileSync(path.join(교체폴더, path.basename(임시)), 'other-work');
    });
    assert.throws(() => 틀.준비({ acl적용함수: acl }), /스테이징 폴더가 바뀌어 차단/);
    assert.ok(교체폴더, '바꿔치기가 fd를 닫은 뒤 실제로 일어났다');
    assert.equal(fs.readFileSync(path.join(교체폴더, 'keep.txt'), 'utf8'), 'keep', 'keep.txt가 살아 있다');
    assert.equal(fs.readFileSync(path.join(교체폴더, 'sandbox_users.json'), 'utf8'), 'other-work', '교체된 폴더 안 같은 이름 파일도 그대로');
    assert.equal(fs.readFileSync(대상, 'utf8'), 'old-users', '대상 자격 무변경');
  });
  await t.test('임시 파일을 다른 파일로 교체', (tt) => {
    const 틀 = 샌드박스틀(tt, 본자격표, { [자격]: 'old-users', [표식]: 'old-marker' });
    const 대상 = path.join(틀.home, ...자격.split('/'));
    let 바꾼자리 = null;
    const acl = fd닫은뒤(tt, (임시) => {
      const 다른 = path.join(틀.뿌리, 'other-temp.json');
      fs.writeFileSync(다른, 'other-work');
      fs.renameSync(다른, 임시);
      바꾼자리 = 임시;
    });
    assert.throws(() => 틀.준비({ acl적용함수: acl }), /임시 파일이 쓰기 뒤 바뀌어 차단/);
    assert.ok(바꾼자리);
    assert.equal(fs.readFileSync(바꾼자리, 'utf8'), 'other-work', '바꿔 넣은 파일을 지우지 않는다');
    assert.equal(fs.readFileSync(대상, 'utf8'), 'old-users', '대상 자격 무변경');
  });
  await t.test('정상 실패(교체 실패)는 이번에 만든 임시 파일과 빈 스테이징 폴더만 지운다', (tt) => {
    const 틀 = 샌드박스틀(tt, 본자격표, { [자격]: 'old-users', [표식]: 'old-marker' });
    const 원교체 = fs.renameSync;
    const 원재귀 = fs.rmSync;
    let 재귀삭제 = 0;
    fs.renameSync = () => { throw new Error('교체 실패'); };
    fs.rmSync = (p, o, ...a) => { if (o && o.recursive && String(p).includes('.synk-stage-')) 재귀삭제 += 1; return 원재귀(p, o, ...a); };
    try { assert.throws(() => 틀.준비(), /교체 실패/); } finally { fs.renameSync = 원교체; fs.rmSync = 원재귀; }
    assert.equal(재귀삭제, 0, '스테이징 폴더를 재귀 삭제하지 않는다');
    assert.equal(임시남음(틀.home), false);
  });
});

test('14) codexExec호출 2중 타이머: 무응답 끊기 · 출력 활동 중 무제한 완주 · 전체 벽시계 끊기', async (t) => {
  const 뿌리 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-gpt-worker-idle-'));
  t.after(() => fs.rmSync(뿌리, { recursive: true, force: true, maxRetries: 5 }));
  const 가짜 = (이름, body) => {
    const f = path.join(뿌리, `${이름}.js`);
    fs.writeFileSync(f, `process.stdin.resume(); process.stdin.on('error', () => {});\n${body}\n`);
    return f;
  };
  const 원BIN = process.env.CODEX_BIN;
  t.after(() => { if (원BIN === undefined) delete process.env.CODEX_BIN; else process.env.CODEX_BIN = 원BIN; });
  const 부르기 = (bin, 제한ms, 무응답ms) => {
    process.env.CODEX_BIN = bin;
    return api.codexExec호출({ 작업폴더: 뿌리, 모델: 'gpt-6.3-astra', 수준: 'high', home: null, 프롬프트: 'x', 제한ms, 무응답ms });
  };

  // (a) 출력 없이 멈춘 프로세스는 무응답 감시로 끊긴다(벽시계 무제한이어도).
  const 침묵 = 가짜('silent', 'setTimeout(() => process.exit(0), 30000);');
  let 시작 = Date.now();
  const a = await 부르기(침묵, 0, 250);
  assert.equal(a.시간초과, true);
  assert.equal(a.초과종류, '무응답');
  assert.ok(Date.now() - 시작 < 10000, '무응답 감시가 빨리 끊는다');

  // (b) 출력이 이어지는 동안은 무응답 시간을 넘겨도 끊지 않고 완주한다. 시계는 띄운 때부터 재므로 첫 틈에는 node가 켜지는 시간이 통째로 든다.
  // CPU가 꽉 찬 이 PC에서는 그 시간만 0.2~3.5초라(12-17, 180번), 한도를 350ms로 두면 멀쩡한 판도 끊긴다. 한도 8초에 켜지자마자 한 번, 그 뒤 1.8초마다 다섯 번 낸다.
  const 무응답 = 8000;
  const 활동 = 가짜('active', "let n = 0; const 내기 = () => { process.stdout.write('tick\\n'); n += 1; if (n >= 6) process.exit(0); }; 내기(); setInterval(내기, 1800);");
  시작 = Date.now();
  const b = await 부르기(활동, 0, 무응답);
  assert.equal(b.시간초과, false);
  assert.equal(b.초과종류, null);
  assert.equal(b.code, 0);
  assert.equal((b.출력.match(/tick/g) || []).length, 6);
  assert.ok(Date.now() - 시작 > 무응답, '무응답 시간보다 오래 돌았다');

  // (c) 출력이 계속 있어도 전체 벽시계 제한에서 끊긴다.
  const 수다 = 가짜('chatty', "setInterval(() => process.stdout.write('.'), 100); setTimeout(() => process.exit(0), 30000);");
  시작 = Date.now();
  const c = await 부르기(수다, 350, 2000);
  assert.equal(c.시간초과, true);
  assert.equal(c.초과종류, '전체');
  assert.ok(Date.now() - 시작 < 10000, '전체 시계가 빨리 끊는다');
});

// ── 트랙 S-1c: 따뜻한 사본 풀 연결(2026-12-13) ──
const 따뜻한풀 = require('../tools/lib/따뜻한사본풀.mjs');

/** 시험 전용 풀 폴더와 풀 환경변수를 잡고, 끝나면 슬롯 워크트리를 node_modules 링크부터 떼어 지운다. */
function 시험풀준비(t, r, env = {}) {
  const poolDir = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'synk-gpt-warm-test-')));
  const 키들 = ['SYNK_GPT_WARM_POOL', 'SYNK_GPT_WARM_POOL_DIR', 'SYNK_WARM_POOL'];
  const 전 = Object.fromEntries(키들.map((k) => [k, process.env[k]]));
  const 새 = { SYNK_GPT_WARM_POOL_DIR: poolDir, ...env };
  for (const k of 키들) {
    if (새[k] === undefined) delete process.env[k];
    else process.env[k] = 새[k];
  }
  t.after(() => {
    for (const k of 키들) {
      if (전[k] === undefined) delete process.env[k];
      else process.env[k] = 전[k];
    }
    for (const 이름 of fs.existsSync(poolDir) ? fs.readdirSync(poolDir) : []) {
      const 슬롯 = path.join(poolDir, 이름);
      if (!/^slot-\d+$/.test(이름) || !fs.lstatSync(슬롯).isDirectory()) continue;
      따뜻한풀.dropNodeModulesLink(슬롯);
      if (fs.existsSync(r.repo)) spawnSync('git', ['worktree', 'remove', '--force', 슬롯], { cwd: r.repo, windowsHide: true });
    }
    if (fs.existsSync(r.repo)) spawnSync('git', ['worktree', 'prune'], { cwd: r.repo, windowsHide: true });
    fs.rmSync(poolDir, { recursive: true, force: true, maxRetries: 5 });
  });
  return { poolDir, env: 새 };
}

const 안쪽인가 = (안, 밖) => {
  const rel = path.relative(밖, 안);
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
};
const 슬롯폴더들 = (poolDir) => fs.readdirSync(poolDir).filter((n) => /^slot-\d+$/.test(n));

test('S-1c-1) force 풀: 첫 대여는 슬롯 초기화, 둘째는 같은 슬롯 재사용 · 이전 실행 흔적과 본 오버레이는 반납 때 모두 초기화 · 본 허용 변경 반입', (t) => {
  const r = 워커틀(t, { 'tools/a.js': 'A\n', 'tools/b.js': 'B\n', '.gitignore': 'build/\n' });
  const { poolDir, env } = 시험풀준비(t, r, { SYNK_GPT_WARM_POOL: 'force' });
  const head = r.git('rev-parse', 'HEAD');

  // 본 폴더의 미커밋 변경(수정 · 신규)은 첫 사본에 덮인다.
  r.쓰기('tools/a.js', 'A-local\n');
  r.쓰기('tools/local-new.js', 'N\n');
  const 사본1 = api.격리사본만들기(r.repo, head, null);
  assert.equal(사본1.따뜻한사본, true);
  assert.equal(사본1.워크트리임, true);
  assert.equal(사본1.임대.reused, false, '첫 대여는 슬롯을 새로 만든다');
  assert.ok(안쪽인가(사본1.사본뿌리, poolDir), '슬롯은 시험 풀 폴더 안');
  assert.ok(!안쪽인가(사본1.사본뿌리, r.repo), '슬롯은 본 저장소 바깥');
  const 사본읽기 = (사본, rel) => fs.readFileSync(path.join(사본.사본뿌리, ...rel.split('/')), 'utf8');
  assert.equal(사본읽기(사본1, 'tools/a.js'), 'A-local\n');
  assert.equal(사본읽기(사본1, 'tools/local-new.js'), 'N\n');
  assert.ok(사본1.초기사본맵.size > 0);

  // 실행 흔적: 추적 파일 수정 · 신규 파일 · 무시 대상 산출물
  fs.writeFileSync(path.join(사본1.사본뿌리, 'tools/b.js'), 'B-dirty\n');
  fs.writeFileSync(path.join(사본1.사본뿌리, 'tools/junk.js'), 'J\n');
  fs.mkdirSync(path.join(사본1.사본뿌리, 'build'), { recursive: true });
  fs.writeFileSync(path.join(사본1.사본뿌리, 'build/out.txt'), 'O\n');
  // 반납(실행하기와 같은 4인자 호출): 슬롯 폴더는 지우지 않고 깨끗이 되돌린다.
  api.격리사본정리(r.repo, 사본1.사본뿌리, 사본1.워크트리임, 사본1.임대);
  assert.ok(fs.existsSync(사본1.사본뿌리), '반납 뒤에도 슬롯 폴더는 남는다');
  assert.equal(사본읽기(사본1, 'tools/a.js'), 'A\n', '본 오버레이는 반납 때 초기화');
  assert.equal(사본읽기(사본1, 'tools/b.js'), 'B\n');
  for (const rel of ['tools/local-new.js', 'tools/junk.js', 'build/out.txt']) {
    assert.equal(fs.existsSync(path.join(사본1.사본뿌리, ...rel.split('/'))), false, `${rel}은 반납 때 지워진다`);
  }
  assert.equal(fs.existsSync(path.join(poolDir, 'slot-1.slot.lock.json')), false, '잠금 반납');

  // 본 폴더 상태를 바꿔 둘째 대여: 같은 슬롯 재사용 · 이전 흔적 0 · 새 오버레이만
  r.git('checkout', '--', 'tools/a.js');
  fs.rmSync(path.join(r.repo, 'tools/local-new.js'));
  r.쓰기('tools/b.js', 'B-local\n');
  const 사본2 = api.격리사본만들기(r.repo, head, null);
  assert.equal(사본2.따뜻한사본, true);
  assert.equal(사본2.임대.reused, true, '둘째 대여는 슬롯을 바로 재사용');
  assert.equal(사본2.사본뿌리, 사본1.사본뿌리);
  assert.equal(사본읽기(사본2, 'tools/a.js'), 'A\n');
  assert.equal(사본읽기(사본2, 'tools/b.js'), 'B-local\n');
  for (const rel of ['tools/local-new.js', 'tools/junk.js', 'build/out.txt']) {
    assert.equal(fs.existsSync(path.join(사본2.사본뿌리, ...rel.split('/'))), false, `${rel}은 다음 대여로 새지 않는다`);
  }
  api.격리사본정리(r.repo, 사본2.사본뿌리, 사본2.워크트리임, 사본2.임대);
  r.git('checkout', '--', 'tools/b.js');

  // 실행하기 통합: 슬롯에서 실행하고 허용 변경을 본 폴더로 반입, 둘째 실행은 재사용
  const 돌림 = (내용) => r.돌리기({ actions: [{ op: 'write', path: 'tools/a.js', content: 내용 }, { op: 'write', path: 'tools/c.js', content: 'C\n' }] }, { env });
  const 첫 = 돌림('A2\n');
  assert.equal(첫.status, 0, 첫.stderr);
  assert.match(첫.stderr, /따뜻한 사본 슬롯 1 재사용/);
  assert.equal(r.읽기('tools/a.js'), 'A2\n');
  assert.equal(r.읽기('tools/c.js'), 'C\n');
  const logs = fs.readFileSync(path.join(r.뿌리, 'fake-log.jsonl'), 'utf8').trim().split('\n').map(JSON.parse).filter((x) => x.mode === 'exec');
  assert.equal(fs.realpathSync.native(logs.at(-1).cwd), 사본1.사본뿌리, 'codex는 슬롯에서 돈다');
  assert.equal(fs.existsSync(path.join(사본1.사본뿌리, 'tools/c.js')), false, '실행 뒤 슬롯의 신규 파일은 반납 때 지워진다');
  r.git('checkout', '--', 'tools/a.js');
  fs.rmSync(path.join(r.repo, 'tools/c.js'));
  const 둘 = 돌림('A3\n');
  assert.equal(둘.status, 0, 둘.stderr);
  assert.match(둘.stderr, /따뜻한 사본 슬롯 1 재사용/);
  assert.equal(r.읽기('tools/a.js'), 'A3\n');
  assert.deepEqual(슬롯폴더들(poolDir), ['slot-1'], '한 번에 한 실행이면 슬롯 하나만 쓴다');
});

test('S-1c-2) 4슬롯 포화: 격리사본만들기와 실행하기가 멈추지 않고 기존 임시 사본(synk-gpt-worker-sb-*)으로 폴백해 성공 · 정리', (t) => {
  const r = 워커틀(t, { 'tools/a.js': 'A\n' });
  const { poolDir, env } = 시험풀준비(t, r, { SYNK_GPT_WARM_POOL: 'force' });
  const head = r.git('rev-parse', 'HEAD');
  const 점유 = [];
  t.after(() => { for (const l of 점유) { try { 따뜻한풀.releaseWarmSlot(l, { reset: true }); } catch { /* ignore */ } } });
  for (let i = 0; i < 4; i += 1) {
    점유.push(따뜻한풀.acquireWarmSlot({ repoRoot: r.repo, poolDir, slotCount: 4, targetSha: head, holderId: `test-hold-${i}`, fetchRemote: null }));
  }
  assert.deepEqual(점유.map((l) => l.slot).sort(), [1, 2, 3, 4]);

  const 시작 = Date.now();
  const 사본 = api.격리사본만들기(r.repo, head, null);
  assert.ok(Date.now() - 시작 < 30_000, '포화여도 기다리지 않는다');
  assert.equal(사본.따뜻한사본, false);
  assert.equal(사본.임대, null);
  assert.ok(path.basename(사본.사본뿌리).startsWith('synk-gpt-worker-sb-'));
  assert.equal(fs.readFileSync(path.join(사본.사본뿌리, 'tools/a.js'), 'utf8'), 'A\n');
  api.격리사본정리(r.repo, 사본.사본뿌리, 사본.워크트리임, 사본.임대);
  assert.equal(fs.existsSync(사본.사본뿌리), false, '임시 사본은 기존대로 지운다');

  const res = r.돌리기({ actions: [{ op: 'write', path: 'tools/a.js', content: 'A2\n' }] }, { env });
  assert.equal(res.status, 0, res.stderr);
  assert.doesNotMatch(res.stderr, /따뜻한 사본 슬롯/);
  assert.equal(r.읽기('tools/a.js'), 'A2\n');
  const logs = fs.readFileSync(path.join(r.뿌리, 'fake-log.jsonl'), 'utf8').trim().split('\n').map(JSON.parse).filter((x) => x.mode === 'exec');
  const cwd = logs.at(-1).cwd;
  assert.ok(path.basename(cwd).startsWith('synk-gpt-worker-sb-'), `임시 사본에서 실행: ${cwd}`);
  assert.equal(fs.existsSync(cwd), false, '임시 사본은 실행 뒤 지워진다');
  const 목록 = r.git('worktree', 'list', '--porcelain');
  assert.ok(!목록.includes('synk-gpt-worker-sb-'), '임시 워크트리 등록도 정리된다');
  for (const l of 점유) assert.ok(fs.existsSync(l.lockFile), '남의 슬롯 잠금은 건드리지 않는다');
});

test('S-1c-3) SYNK_GPT_WARM_POOL=off · SYNK_WARM_POOL=off · auto 소형 저장소는 풀을 쓰지 않고 기존 임시 사본으로 동작', (t) => {
  const r = 워커틀(t, { 'tools/a.js': 'A\n' });
  const { poolDir, env } = 시험풀준비(t, r, { SYNK_GPT_WARM_POOL: 'off' });
  const head = r.git('rev-parse', 'HEAD');
  const 확인 = (이름) => {
    const 사본 = api.격리사본만들기(r.repo, head, null);
    assert.equal(사본.따뜻한사본, false, 이름);
    assert.equal(사본.임대, null, 이름);
    assert.ok(path.basename(사본.사본뿌리).startsWith('synk-gpt-worker-sb-'), 이름);
    spawnSync('git', ['worktree', 'remove', '--force', 사본.사본뿌리], { cwd: r.repo, windowsHide: true });
    fs.rmSync(사본.사본뿌리, { recursive: true, force: true });
  };
  확인('SYNK_GPT_WARM_POOL=off');
  process.env.SYNK_GPT_WARM_POOL = 'force';
  process.env.SYNK_WARM_POOL = 'off';
  확인('SYNK_WARM_POOL=off는 force보다 앞선다');
  delete process.env.SYNK_WARM_POOL;
  process.env.SYNK_GPT_WARM_POOL = 'auto';
  확인('auto는 추적 6000개 이하 저장소에서 풀을 쓰지 않는다');
  assert.deepEqual(fs.readdirSync(poolDir), [], '풀 폴더에 슬롯 · 잠금을 하나도 만들지 않는다');

  const res = r.돌리기({ actions: [{ op: 'write', path: 'tools/a.js', content: 'A2\n' }] }, { env });
  assert.equal(res.status, 0, res.stderr);
  assert.doesNotMatch(res.stderr, /따뜻한 사본 슬롯/);
  assert.equal(r.읽기('tools/a.js'), 'A2\n');
  assert.deepEqual(fs.readdirSync(poolDir), []);
});
