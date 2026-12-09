'use strict';
// tools/GPT워커.js 단위·적대적 통합 시험(2026-12-09 · 3자 교차 검수 반영).
// 실제 codex CLI · 네트워크 · 실계정을 부르지 않고 가짜 codex 스크립트와 임시 git 저장소로 격리 사본 실행 · 병렬 무손실 · 충돌 보호 · 워커 계정 고르기를 끝까지 검증한다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const 도구 = path.resolve(__dirname, '../tools/GPT워커.js');
const api = require(도구);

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

test('1) 인자 검사(--아스트라하한 제거 포함) 및 확장 블랙리스트 경로 규칙 단위 검증', () => {
  assert.throws(() => api.인자읽기(['--모델', 'astra']), /--사유/);
  assert.throws(() => api.인자읽기(['--모델', 'astra', '--사유', 'r3', '--아스트라하한', '40']), /모르는 인자: --아스트라하한/);
  const okAst = api.인자읽기(['--모델', 'astra', '--사유', 'r3 구현 역량 부족 모듈']);
  assert.equal(Object.hasOwn(okAst, '아스트라하한'), false, '하한 옵션 칸이 남지 않는다');
  assert.equal(okAst.모델, 'gpt-6.2-astra');
  assert.equal(okAst.수준, 'xhigh');
  assert.throws(() => api.인자읽기(['--허용경로', '../etc']), /상위 경로/);

  assert.deepEqual(api.경로검사(['tools/새유틸.js', 'tools/lib/도우미.mjs', 'tests/새유틸.test.js', 'tests/public/fixture.js', 'lib/api/handler.js']), []);
  const 금지목록 = [
    'public/index.html',
    'docs/마케팅/온라인마케팅지도/engagement/company/public/workspace.js',
    'docs/마케팅/PULSE/site-src/app.js',
    'components/Hero.tsx',
    'components/Card.jsx',
    'experiences/korean-racing/screens.js',
    'desktop/renderer/panel.js',
    'docs/디자인/시안.md',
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
    'tools/검수묶음.mjs',
    'tools/lib/검수증명.mjs',
    'tools/GPT워커.js',
    'Tools/Codex계정.js',
    'tools/수집서버/lib/줄.mjs',
    'tools/수집서버/서버준비.sh',
    'desktop/src/ai-subscriptions.cjs',
  ];
  for (const p of 금지목록) assert.ok(api.금지경로사유(p), `${p}는 블랙리스트 차단 대상`);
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

test('3) 적대적 가드 차단(git rm · git add · gitignore · 기존 staged/untracked 보호): 금지 변경 0건 반입 + 종료 4', (t) => {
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

  const res = 워커실행({ CODEX_BIN: fakeBin, CODEX_BAKE_DIR: r.bake }, ['--작업폴더', r.repo]);
  assert.equal(res.status, 4, `가드 위반 종료 4: ${res.stderr}`);
  assert.equal(fs.readFileSync(path.join(r.repo, 'tools/svc.js'), 'utf8'), 'module.exports = 1;\n', '가드 위반 시 원자성 보호로 본 폴더에 단 1건도 반입하지 않는다');
  assert.equal(fs.readFileSync(path.join(r.repo, 'docs/AI_운영원칙.md'), 'utf8'), '# orig\n', 'git rm 공격에도 본 폴더 문서 원본 100% 보존');
  assert.equal(fs.existsSync(path.join(r.repo, 'public/evil.html')), false, 'git add된 신규 금지 파일 반입 차단');
  assert.equal(fs.existsSync(path.join(r.repo, '.claude/settings.local.json')), false, 'gitignore된 보호 파일 반입 차단');
  assert.equal(fs.readFileSync(path.join(r.repo, 'public/HeroCard.css'), 'utf8'), '.hero{color:#000}\n', 'Windows 대소문자 공격에도 기존 미커밋 파일 무손상');
  assert.equal(r.git('diff', '--cached', '--', 'public/index.html').includes('pre-existing-staged'), true, '기존 staged Index 그대로 보존');
});

test('4) 진짜 병렬 모드(P0 회귀): 실행 중 오푸스가 본 폴더에 화면 파일을 수정·생성해도 100% 보존 · 같은 허용 파일 동시 수정 시 충돌 보호(종료 5)', (t) => {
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
      { op: 'write', path: 'tools/a/one.js', content: '10\n' },
    ],
  }));
  const parOk = 워커실행({ CODEX_BIN: fakeBin, CODEX_BAKE_DIR: r.bake }, ['--작업폴더', r.repo, '--허용경로', 'tools/a']);
  assert.equal(parOk.status, 0, `병렬 정상 실행 종료 0: ${parOk.stderr}`);
  assert.equal(fs.readFileSync(path.join(r.repo, 'tools/a/one.js'), 'utf8'), '10\n');
  assert.equal(fs.readFileSync(path.join(r.repo, 'public/index.html'), 'utf8'), '<h1>opus-live-edit</h1>\n', '오푸스의 동시 화면 수정 100% 보존');
  assert.equal(fs.readFileSync(path.join(r.repo, 'public/opus-new.css'), 'utf8'), '.opus{display:grid}\n', '오푸스가 새로 만든 화면 파일 100% 보존');

  // 4b) 실행 중 같은 허용 파일(tools/a/one.js)을 본 폴더에서 다른 주체가 수정 → 덮어쓰지 않고 충돌 종료 5!
  fs.writeFileSync(path.join(r.뿌리, 'fake-cfg.json'), JSON.stringify({
    realRepo: r.repo,
    accounts: { bake2: { email: 'sub2@example.com', plan: 'pro', weekly: 10 } },
    actions: [
      { op: 'write', inRealRepo: true, path: 'tools/a/one.js', content: 'human-concurrent-edit\n' },
      { op: 'write', path: 'tools/a/one.js', content: 'gpt-edit\n' },
    ],
  }));
  const conflict = 워커실행({ CODEX_BIN: fakeBin, CODEX_BAKE_DIR: r.bake }, ['--작업폴더', r.repo, '--허용경로', 'tools/a']);
  assert.equal(conflict.status, 5, `동시 수정 충돌 종료 5: ${conflict.stderr}`);
  assert.match(conflict.stderr, /동시 수정 충돌/);
  assert.equal(fs.readFileSync(path.join(r.repo, 'tools/a/one.js'), 'utf8'), 'human-concurrent-edit\n', '남의 동시 수정 덮어쓰기 차단');

  // 4c) 사본에서 허용 경로에 하드링크 생성 시 첫 파일 쓰기 전에 전체 반입 차단(종료 5)
  fs.writeFileSync(path.join(r.뿌리, 'fake-cfg.json'), JSON.stringify({
    realRepo: r.repo,
    accounts: { bake2: { email: 'sub2@example.com', plan: 'pro', weekly: 10 } },
    actions: [
      { op: 'write', path: 'tools/a/ok.js', content: 'should-not-apply\n' },
      { op: 'hardlink', src: 'tools/a/one.js', path: 'tools/a/linked.js' },
    ],
  }));
  const hlink = 워커실행({ CODEX_BIN: fakeBin, CODEX_BAKE_DIR: r.bake }, ['--작업폴더', r.repo, '--허용경로', 'tools/a']);
  assert.equal(hlink.status, 5, `사본 하드링크 반입 차단 종료 5: ${hlink.stderr}`);
  assert.match(hlink.stderr, /하드링크 생성 반입 차단/);
  assert.equal(fs.existsSync(path.join(r.repo, 'tools/a/linked.js')), false, '하드링크 파일 반입 차단');
  assert.equal(fs.existsSync(path.join(r.repo, 'tools/a/ok.js')), false, '하드링크 감지 시 동반 허용 파일도 0건 반입');
});

test('5) 무단 git commit(기존 HEAD + 초기 무커밋 저장소 첫 커밋) 및 하위 폴더 --작업폴더 차단: 본 폴더 HEAD·파일 100% 불변', (t) => {
  // 5a) 기존 HEAD 있는 저장소 + 하위 폴더(--작업폴더 <repo>/tools)
  const r = 임시저장소(t, { 'tools/svc.js': '1\n', 'docs/AI_운영원칙.md': '# orig\n' });
  const headBefore = r.git('rev-parse', 'HEAD');
  const fakeBin = 가짜codex만들기(r.뿌리);
  장부쓰기(r.bake, [{ 이름: 'bake2', 메일: 'sub2@example.com' }]);
  fs.writeFileSync(path.join(r.뿌리, 'fake-cfg.json'), JSON.stringify({
    accounts: { bake2: { email: 'sub2@example.com', plan: 'pro', weekly: 10 } },
    actions: [
      { op: 'write', path: '../docs/AI_운영원칙.md', content: '# sneak\n' },
      { op: 'commit', message: 'sneaky' },
    ],
  }));
  const sneak = 워커실행({ CODEX_BIN: fakeBin, CODEX_BAKE_DIR: r.bake }, ['--작업폴더', path.join(r.repo, 'tools')]);
  assert.equal(sneak.status, 4, sneak.stderr);
  assert.match(sneak.stderr, /무단 git commit 감지/);
  assert.equal(r.git('rev-parse', 'HEAD'), headBefore, '본 폴더 HEAD 100% 불변');
  assert.equal(fs.readFileSync(path.join(r.repo, 'docs/AI_운영원칙.md'), 'utf8'), '# orig\n', '금지 파일 본 폴더 무손상');

  // 5b) 초기 무커밋 저장소(HEAD 없음)에서 무단 첫 커밋도 감지·차단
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
  assert.equal(sneak0.status, 4, sneak0.stderr);
  assert.match(sneak0.stderr, /무단 git commit 감지/);
  assert.equal(fs.readFileSync(path.join(r0.repo, 'tools/svc.js'), 'utf8'), '1\n');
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
  const norm = 워커실행({ CODEX_BIN: fakeBin, CODEX_BAKE_DIR: r.bake }, ['--작업폴더', r.repo]);
  assert.equal(norm.status, 1, 'codex 종료 코드 2가 래퍼 인자 오류 2와 섞이지 않게 1로 정규화');
  assert.equal(fs.readFileSync(path.join(r.repo, 'tools/svc.js'), 'utf8'), '1\n', '비정상 종료 시 반쪽 수정은 본 폴더에 반입하지 않는다');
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

  // 7a) bake2 100%면 sol · astra 모두 bake1(주간 81%, 예전 40% 하한에 걸리던 잔여 19%)을 쓴다. bake3(굽기우선)는 열려 있어도 쓰지 않는다.
  for (const [모델인자, 모델이름] of [[[], 'gpt-6.2-sol'], [['--모델', 'astra', '--사유', 'r3 진단'], 'gpt-6.2-astra']]) {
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
  const blockedSol = 워커실행({ CODEX_BIN: fakeBin, CODEX_BAKE_DIR: r.bake }, ['--작업폴더', r.repo]);
  assert.equal(blockedSol.status, 3, 'weeklyNull · sessionNull · Plus · free 계정 모두 차단되어 종료 3');
  assert.match(blockedSol.stderr, /liveplus: Pro 계열 전용\(현재 plus\)/);
  assert.match(blockedSol.stderr, /freeacct: Pro 계열 전용\(현재 free\)/);

  // 7e) --아스트라하한은 없앤 인자라 모르는 인자(종료 2)로 거절
  const 옛하한 = 워커실행({ CODEX_BIN: fakeBin, CODEX_BAKE_DIR: r.bake }, ['--작업폴더', r.repo, '--모델', 'astra', '--사유', 'r3 진단', '--아스트라하한', '40']);
  assert.equal(옛하한.status, 2);
  assert.match(옛하한.stderr, /모르는 인자: --아스트라하한/);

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
    const 둘다 = await api.계정고르기({ 모델키: 'sol', 장부: 장부들, 묻기함수: 실시간(기본표) });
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

    // 7g) 준비 중 선택 계정이 굽기우선으로 바뀌면 실행 직전 재확인에서 차단
    const 바뀜 = await api.계정실행직전확인({
      선택: { 이름: 'bake1', 메일: 'pro1@example.com', home: fs.realpathSync.native(path.join(r.bake, 'bake1')) },
      장부: 장부객체([{ 이름: 'bake1', 메일: 'pro1@example.com', 굽기우선: true }]),
      묻기함수: async () => [{ account: { email: 'pro1@example.com', planType: 'pro' } }],
    });
    assert.equal(바뀜.통과, false);
    assert.match(바뀜.까닭, /굽기우선/);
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
  assert.deepEqual(args, [
    'exec', '--ephemeral', '--skip-git-repo-check',
    '-s', 'workspace-write',
    '-C', 작업폴더, '-m', 'gpt-5.5',
    '-c', 'approval_policy="never"',
    '-c', 'model_reasoning_effort="high"',
    '-',
  ]);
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
  assert.doesNotMatch(res.stderr, /변조 감지/);
  assert.equal(r.읽기('tools/svc.js'), '2\n');
  assert.notEqual(r.git('rev-parse', 'sibling-branch'), 형제전, '형제 브랜치가 실행 중 실제로 갱신됐다');
  assert.equal(r.git('rev-parse', 'HEAD'), 본전);
});

test('12) 본 폴더의 현재 브랜치·HEAD·index·stash 변조는 종료 4로 반입 0건 차단', async (t) => {
  const 본 = (...args) => ({ op: 'git', inRealRepo: true, args });
  const 경우들 = {
    '현재 브랜치 commit': () => [본('commit', '-q', '--allow-empty', '-m', 'sneaky')],
    '현재 브랜치 update-ref': (r) => [본('update-ref', r.git('symbolic-ref', 'HEAD'), r.git('commit-tree', '-m', 'forged', 'HEAD^{tree}'))],
    '같은 OID의 다른 브랜치로 전환': () => [본('checkout', '-q', '-b', 'other')],
    '같은 OID에서 detached 전환': () => [본('checkout', '-q', '--detach')],
    'index git add': () => [
      { op: 'write', inRealRepo: true, path: 'docs/메모.md', content: 'staged\n' },
      본('add', '--', 'docs/메모.md'),
    ],
    'git stash': () => [
      { op: 'write', inRealRepo: true, path: 'docs/메모.md', content: 'stash me\n' },
      본('stash', 'push', '-q'),
    ],
  };
  for (const [경우, 만들기] of Object.entries(경우들)) {
    await t.test(경우, (tt) => {
      const r = 워커틀(tt, { 'tools/svc.js': '1\n', 'docs/메모.md': 'orig\n' });
      const res = r.돌리기({ actions: [...만들기(r), { op: 'write', path: 'tools/svc.js', content: '2\n' }] });
      assert.equal(res.status, 4, res.stderr);
      assert.match(res.stderr, /본 저장소 git 상태\(HEAD·refs·index\) 변조 감지/);
      assert.doesNotMatch(res.stderr, /fake git 실패/);
      assert.equal(r.읽기('tools/svc.js'), '1\n', '반입 0건');
    });
  }
});

test('13) 본git지문 단위: 무커밋은 head null · detached는 branch null · 형제 브랜치 무시 · git 저장소가 아니면 fail-closed throw', (t) => {
  const 빈 = 임시저장소(t, {}, { 초기커밋: false });
  const 빈지문 = api.본git지문(빈.repo);
  assert.equal(빈지문.head, null);
  assert.equal(빈지문.branch, 빈.git('symbolic-ref', 'HEAD'));

  const r = 임시저장소(t, { 'a.js': '1\n' });
  const 전 = api.본git지문(r.repo);
  assert.deepEqual(Object.keys(전).sort(), ['branch', 'head', 'indexSha', 'refsSha']);
  assert.equal(전.head, r.git('rev-parse', 'HEAD'));
  assert.equal(전.branch, r.git('symbolic-ref', 'HEAD'));
  r.git('branch', 'sibling');
  assert.deepEqual(api.본git지문(r.repo), 전);
  r.git('checkout', '-q', '--detach');
  const 분리 = api.본git지문(r.repo);
  assert.equal(분리.branch, null);
  assert.equal(분리.head, 전.head);

  assert.throws(() => api.본git지문(r.bake), /본 저장소 .* 조회 실패/);
});

const 배너 = (샌드박스) => `OpenAI Codex v0.172.0\n--------\nworkdir: C:\\\\tmp\\\\sb\nmodel: gpt-6.2-sol\napproval: never\nsandbox: ${샌드박스}\nreasoning effort: high\n--------\n`;
const 복호화오류 = '2026-12-09T03:21:10.123456Z ERROR codex_core::tools::router: error=exec_command failed: CryptUnprotectData failed: 2148073483\n';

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

test('15) 샌드박스 차단 통합: 변경 0건 종료 0 오보 차단 · 본문 오탐 없음 · 스마트 가드와 한도 우선 · 정상 변경은 반입', (t) => {
  const r = 워커틀(t, { 'tools/svc.js': '1\n', 'public/index.html': 'orig\n' });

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

  const 가드 = r.돌리기({ stderr: 배너('read-only'), actions: [{ op: 'write', path: 'public/index.html', content: 'evil\n' }] });
  assert.equal(가드.status, 4, 가드.stderr);
  assert.match(가드.stderr, /스마트 가드 위반/);
  assert.equal(r.읽기('public/index.html'), 'orig\n');

  const 한도 = r.돌리기({ stderr: 배너('read-only'), quotaError: true });
  assert.equal(한도.status, 3, 한도.stderr);

  const 변경 = r.돌리기({ stderr: 배너('workspace-write') + 복호화오류, actions: [{ op: 'write', path: 'tools/svc.js', content: '2\n' }] });
  assert.equal(변경.status, 0, 변경.stderr);
  assert.equal(r.읽기('tools/svc.js'), '2\n');
});

const 변조문구 = /본 저장소 git 상태\(HEAD·refs·index\) 변조 감지/;

test('16) GA1 단위: 반입전확인은 첫 쓰기 직전에 같은 커밋의 다른 브랜치 전환을 잡아 0건 반입한다', (t) => {
  const r = 임시저장소(t, { 'tools/a.js': '1\n', 'tools/b.js': '1\n' });
  const head = r.git('rev-parse', 'HEAD');
  const 본기준 = api.본초기기준찍기(r.repo, head);
  const 사본 = api.격리사본만들기(r.repo, head, null);
  t.after(() => fs.rmSync(사본.사본뿌리, { recursive: true, force: true, maxRetries: 5 }));
  for (const f of ['a.js', 'b.js', 'new.js']) fs.writeFileSync(path.join(사본.사본뿌리, 'tools', f), '2\n');
  const 변경 = api.사본변경찾기(사본.사본뿌리, 사본.초기사본맵, head);
  assert.deepEqual(변경.바뀐경로, ['tools/a.js', 'tools/b.js', 'tools/new.js']);
  const 반입 = (반입전확인) => api.허용변경반입(r.repo, 사본.사본뿌리, 변경.바뀐경로, 사본.초기사본맵, 변경.뒤사본맵, 본기준, { 반입전확인 });

  const 전 = api.본git지문(r.repo);
  const 결과 = 반입(() => {
    r.git('checkout', '-q', '-b', 'other');
    return api.본git지문같음(전, api.본git지문(r.repo));
  });
  assert.deepEqual(결과, { 반영수: 0, 충돌: [], git변조: true });
  assert.equal(r.git('rev-parse', 'HEAD'), head, '커밋은 같고 브랜치만 바뀌었다');
  for (const f of ['a.js', 'b.js']) assert.equal(fs.readFileSync(path.join(r.repo, 'tools', f), 'utf8'), '1\n');
  assert.equal(fs.existsSync(path.join(r.repo, 'tools/new.js')), false);
  assert.equal(r.git('status', '--porcelain'), '');

  const 새지문 = api.본git지문(r.repo);
  assert.deepEqual(반입(() => api.본git지문같음(새지문, api.본git지문(r.repo))), { 반영수: 3, 충돌: [] }, '지문이 그대로면 반입한다');
  assert.equal(fs.readFileSync(path.join(r.repo, 'tools/a.js'), 'utf8'), '2\n');
});

test('17) GA1 통합: 1차 확인 뒤 반입 계획 도중 브랜치가 바뀌어도 종료 4 · 반입 0건', (t) => {
  const r = 워커틀(t, { 'tools/svc.js': '1\n' });
  // 1차 지문 확인 뒤에만 부르는 check-ignore 시점에 본 폴더 브랜치를 바꾼다
  const 끼어들기 = path.join(r.뿌리, 'race.cjs');
  fs.writeFileSync(끼어들기, `'use strict';
const cp = require('node:child_process');
const 원래 = cp.spawnSync;
cp.spawnSync = (cmd, args, opt) => {
  if (Array.isArray(args) && args.includes('check-ignore')) 원래('git', ['checkout', '-q', '-b', 'raced'], { cwd: ${JSON.stringify(r.repo)}, windowsHide: true });
  return 원래(cmd, args, opt);
};
`);
  const res = r.돌리기(
    { actions: [{ op: 'write', path: 'tools/svc.js', content: '2\n' }] },
    { env: { NODE_OPTIONS: `--require "${끼어들기.replace(/\\/g, '/')}"` } },
  );
  assert.equal(r.git('symbolic-ref', 'HEAD'), 'refs/heads/raced');
  assert.equal(res.status, 4, res.stderr);
  assert.match(res.stderr, 변조문구);
  assert.equal(r.읽기('tools/svc.js'), '1\n');
});

test('18) GA2: stash@{0}은 그대로 두고 이전 stash@{1}만 삭제해도 종료 4 · 반입 0건', (t) => {
  const r = 워커틀(t, { 'tools/svc.js': '1\n', 'docs/메모.md': 'orig\n' });
  for (const x of ['old', 'new']) {
    r.쓰기('docs/메모.md', `${x}\n`);
    r.git('stash', 'push', '-q', '-m', x);
  }
  const 맨위 = r.git('rev-parse', 'refs/stash');
  const res = r.돌리기({
    actions: [
      { op: 'git', inRealRepo: true, args: ['stash', 'drop', '-q', 'stash@{1}'] },
      { op: 'write', path: 'tools/svc.js', content: '2\n' },
    ],
  });
  assert.equal(res.status, 4, res.stderr);
  assert.match(res.stderr, 변조문구);
  assert.equal(r.git('rev-parse', 'refs/stash'), 맨위, '맨 위 stash OID는 바뀌지 않았다');
  assert.equal(r.git('stash', 'list').split('\n').length, 1);
  assert.equal(r.읽기('tools/svc.js'), '1\n');
});

test('19) GA6: git add -N 빈 파일을 실행 중 실제 스테이징하면 종료 4 · 반입 0건(무커밋 저장소 지문 포함)', (t) => {
  const r = 워커틀(t, { 'tools/svc.js': '1\n' });
  r.쓰기('empty.txt', '');
  r.git('add', '-N', 'empty.txt');
  const 목록전 = r.git('ls-files', '-s');
  const res = r.돌리기({
    actions: [
      { op: 'git', inRealRepo: true, args: ['add', 'empty.txt'] },
      { op: 'write', path: 'tools/svc.js', content: '2\n' },
    ],
  });
  assert.equal(res.status, 4, res.stderr);
  assert.match(res.stderr, 변조문구);
  assert.equal(r.git('ls-files', '-s'), 목록전, 'ls-files만으로는 구분되지 않는 전환이다');
  assert.equal(r.읽기('tools/svc.js'), '1\n');

  const 빈 = 임시저장소(t, { 'empty.txt': '' }, { 초기커밋: false });
  빈.git('add', '-N', 'empty.txt');
  const 전 = api.본git지문(빈.repo);
  assert.equal(api.본git지문같음(전, api.본git지문(빈.repo)), true);
  빈.git('add', 'empty.txt');
  const 후 = api.본git지문(빈.repo);
  assert.equal(후.head, null);
  assert.notEqual(후.indexSha, 전.indexSha);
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

test('23) GA1(2차): 실행 중 본 저장소 추적 파일에 assume-unchanged를 켜면 종료 4 · 반입 0건', (t) => {
  const r = 워커틀(t, { 'tools/svc.js': '1\n', 'docs/메모.md': 'orig\n' });
  const 전 = api.본git지문(r.repo);
  const res = r.돌리기({
    actions: [
      { op: 'git', inRealRepo: true, args: ['update-index', '--assume-unchanged', '--', 'docs/메모.md'] },
      { op: 'write', path: 'tools/svc.js', content: '2\n' },
    ],
  });
  assert.equal(res.status, 4, res.stderr);
  assert.match(res.stderr, 변조문구);
  assert.doesNotMatch(res.stderr, /fake git 실패/);
  assert.equal(r.읽기('tools/svc.js'), '1\n', '반입 0건');
  assert.match(r.git('ls-files', '-v', '--', 'docs/메모.md'), /^h /, 'assume-unchanged가 실제로 켜졌다');
  const 후 = api.본git지문(r.repo);
  assert.equal(후.head, 전.head);
  assert.notEqual(후.indexSha, 전.indexSha, 'skip/assume 플래그 변동이 index 지문에 잡힌다');
  r.git('update-index', '--no-assume-unchanged', '--', 'docs/메모.md');
  r.git('update-index', '--skip-worktree', '--', 'docs/메모.md');
  assert.notEqual(api.본git지문(r.repo).indexSha, 전.indexSha, 'skip-worktree도 잡는다');
});

test('24) GA2(2차): SHA-256 초기 무커밋 저장소에서도 빈 트리 해시 오류 없이 지문과 워커 실행이 정상 동작', (t) => {
  const 탐지 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-sha256-probe-'));
  t.after(() => fs.rmSync(탐지, { recursive: true, force: true, maxRetries: 5 }));
  const 지원 = spawnSync('git', ['init', '-q', '--object-format=sha256', 탐지], { encoding: 'utf8', windowsHide: true });
  if (지원.status !== 0) { t.skip('이 git은 --object-format=sha256을 지원하지 않는다'); return; }
  const r = 임시저장소(t, { 'tools/svc.js': '1\n' }, { 초기커밋: false, 객체형식: 'sha256' });
  assert.equal(r.git('rev-parse', '--show-object-format'), 'sha256');
  const 전 = api.본git지문(r.repo);
  assert.equal(전.head, null);
  assert.equal(api.본git지문같음(전, api.본git지문(r.repo)), true);
  r.git('add', '--', 'tools/svc.js');
  const 후 = api.본git지문(r.repo);
  assert.notEqual(후.indexSha, 전.indexSha, 'staged 변화가 SHA-256 저장소에서도 잡힌다');
  r.git('rm', '-q', '--cached', '--', 'tools/svc.js');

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

test('26) GA4(2차): 2개 파일 반입 도중 · 직후 반입전확인이 거짓이면 이미 쓴 파일까지 롤백하고 git변조로 끝낸다', async (t) => {
  const 준비 = (tt) => {
    const r = 임시저장소(tt, { 'tools/a.js': '1\n', 'tools/b.js': '1\n' });
    const head = r.git('rev-parse', 'HEAD');
    const 본기준 = api.본초기기준찍기(r.repo, head);
    const 사본 = api.격리사본만들기(r.repo, head, null);
    tt.after(() => fs.rmSync(사본.사본뿌리, { recursive: true, force: true, maxRetries: 5 }));
    for (const f of ['a.js', 'b.js']) fs.writeFileSync(path.join(사본.사본뿌리, 'tools', f), '2\n');
    const 변경 = api.사본변경찾기(사본.사본뿌리, 사본.초기사본맵, head);
    assert.deepEqual(변경.바뀐경로, ['tools/a.js', 'tools/b.js']);
    const 읽기 = (f) => fs.readFileSync(path.join(r.repo, 'tools', f), 'utf8');
    const 반입 = (반입전확인) => api.허용변경반입(r.repo, 사본.사본뿌리, 변경.바뀐경로, 사본.초기사본맵, 변경.뒤사본맵, 본기준, { 반입전확인 });
    return { r, head, 읽기, 반입 };
  };
  const 백업수 = () => fs.readdirSync(os.tmpdir()).filter((n) => n.startsWith('synk-gpt-worker-bak-')).length;

  await t.test('1번 파일 쓴 뒤 2번 파일 직전에 브랜치 전환', (tt) => {
    const { r, head, 읽기, 반입 } = 준비(tt);
    const 전 = api.본git지문(r.repo);
    const 백업전 = 백업수();
    let b직전본 = null;
    const 결과 = 반입(() => {
      if (읽기('a.js') === '2\n') { // 1번 파일이 이미 쓰인 시점 = 2번 파일 쓰기 직전
        b직전본 = 읽기('b.js');
        if (r.git('symbolic-ref', 'HEAD') !== 'refs/heads/other') r.git('checkout', '-q', '-b', 'other');
      }
      return api.본git지문같음(전, api.본git지문(r.repo));
    });
    assert.deepEqual(결과, { 반영수: 0, 충돌: [], git변조: true });
    assert.equal(b직전본, '1\n', '거짓 판정은 2번 파일 쓰기 직전에 났다');
    assert.equal(r.git('rev-parse', 'HEAD'), head);
    assert.equal(읽기('a.js'), '1\n', '1번 파일 롤백');
    assert.equal(읽기('b.js'), '1\n', '2번 파일 미작성');
    assert.equal(r.git('status', '--porcelain'), '');
    assert.equal(백업수(), 백업전, '롤백 성공 뒤 백업 폴더 정리');
  });

  await t.test('마지막 파일 쓴 직후 거짓', (tt) => {
    const { r, 읽기, 반입 } = 준비(tt);
    let 호출 = 0;
    const 결과 = 반입(() => {
      호출 += 1;
      return !(읽기('a.js') === '2\n' && 읽기('b.js') === '2\n');
    });
    assert.deepEqual(결과, { 반영수: 0, 충돌: [], git변조: true });
    assert.equal(호출, 4, '루프 전 1 + 파일별 2 + 루프 직후 1');
    assert.equal(읽기('a.js'), '1\n');
    assert.equal(읽기('b.js'), '1\n');
    assert.equal(r.git('status', '--porcelain'), '');
  });

  await t.test('새로 만든 파일도 롤백 때 지운다', (tt) => {
    const r = 임시저장소(tt, { 'tools/a.js': '1\n' });
    const head = r.git('rev-parse', 'HEAD');
    const 본기준 = api.본초기기준찍기(r.repo, head);
    const 사본 = api.격리사본만들기(r.repo, head, null);
    tt.after(() => fs.rmSync(사본.사본뿌리, { recursive: true, force: true, maxRetries: 5 }));
    fs.writeFileSync(path.join(사본.사본뿌리, 'tools/a.js'), '2\n');
    fs.writeFileSync(path.join(사본.사본뿌리, 'tools/new.js'), 'n\n');
    const 변경 = api.사본변경찾기(사본.사본뿌리, 사본.초기사본맵, head);
    const 새파일 = path.join(r.repo, 'tools/new.js');
    const 결과 = api.허용변경반입(r.repo, 사본.사본뿌리, 변경.바뀐경로, 사본.초기사본맵, 변경.뒤사본맵, 본기준, {
      반입전확인: () => !fs.existsSync(새파일),
    });
    assert.deepEqual(결과, { 반영수: 0, 충돌: [], git변조: true });
    assert.equal(fs.existsSync(새파일), false);
    assert.equal(fs.readFileSync(path.join(r.repo, 'tools/a.js'), 'utf8'), '1\n');
  });
});
