'use strict';
// tools/GPT워커.js 단위·적대적 통합 시험(2026-12-09 · 3자 교차 검수 반영).
// 실제 codex CLI · 네트워크 · 실계정을 부르지 않고 가짜 codex 스크립트와 임시 git 저장소로 격리 사본 실행 · 병렬 무손실 · 충돌 보호 · 성역 격리를 끝까지 검증한다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const 도구 = path.resolve(__dirname, '../tools/GPT워커.js');
const api = require(도구);

function 임시저장소(t, files = {}, { 초기커밋 = true } = {}) {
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
  git('init', '-q');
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

let prompt = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (d) => { prompt += d; });
process.stdin.on('end', () => {
  const cwd = argv[argv.indexOf('-C') + 1] || process.cwd();
  const model = argv[argv.indexOf('-m') + 1] || '';
  log({ mode: 'exec', acct, model, cwd, hasApiKey: Boolean(process.env.OPENAI_API_KEY || process.env.CODEX_API_KEY), prompt });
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

function 장부쓰기(bakeDir, 계정목록) {
  for (const a of 계정목록) fs.mkdirSync(path.join(bakeDir, a.이름), { recursive: true });
  fs.writeFileSync(path.join(bakeDir, '계정.json'), JSON.stringify({ 계정: 계정목록 }, null, 2));
}

function 워커실행(env, args, input = '백엔드 리팩터링해줘') {
  return spawnSync(process.execPath, [도구, ...args], {
    env: { ...process.env, ...env },
    input,
    encoding: 'utf8',
    windowsHide: true,
  });
}

test('1) 인자 검사(40% 하한선 하드 강제 포함) 및 확장 블랙리스트 경로 규칙 단위 검증', () => {
  assert.throws(() => api.인자읽기(['--모델', 'astra']), /--사유/);
  assert.throws(() => api.인자읽기(['--모델', 'astra', '--사유', 'r3', '--아스트라하한', '0']), /40~100/);
  assert.throws(() => api.인자읽기(['--모델', 'astra', '--사유', 'r3', '--아스트라하한', '39']), /40~100/);
  const okAst = api.인자읽기(['--모델', 'astra', '--사유', 'r3 구현 역량 부족 모듈', '--아스트라하한', '40']);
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

test('2) 단독 백엔드 정상 실행: 격리 사본에서 실행 · 허용 변경 안전 반입 · API 키 제거 · 검수전용 성역(bake1) 회피', (t) => {
  const r = 임시저장소(t, { 'tools/svc.js': 'module.exports = 1;\n', 'public/index.html': '<h1>keep</h1>\n' });
  const fakeBin = 가짜codex만들기(r.뿌리);
  장부쓰기(r.bake, [
    { 이름: 'bake1', 메일: 'pro1@example.com', 예비: true, 검수전용: true },
    { 이름: 'bake2', 메일: 'sub2@example.com' },
  ]);
  fs.writeFileSync(path.join(r.뿌리, 'fake-cfg.json'), JSON.stringify({
    accounts: {
      bake1: { email: 'pro1@example.com', plan: 'pro', weekly: 5 },
      bake2: { email: 'sub2@example.com', plan: 'pro', weekly: 35 },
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

test('7) 성역 하드 격리: 동일 메일 별칭 · 5시간 손상창 · astra API 40% 하한 강제 · 미등록 폴백 금지 · 잔여 40% 경계', async (t) => {
  const r = 임시저장소(t, { 'tools/svc.js': '1\n' });
  const fakeBin = 가짜codex만들기(r.뿌리);

  // 7a) 성역 미등록 상태에서 astra 요청 → ~/.codex 암묵 폴백 없이 종료 3
  장부쓰기(r.bake, [{ 이름: 'bake2', 메일: 'sub2@example.com' }]);
  fs.writeFileSync(path.join(r.뿌리, 'fake-cfg.json'), JSON.stringify({
    accounts: { bake2: { email: 'sub2@example.com', plan: 'pro', weekly: 10 } },
    actions: [],
  }));
  const noSanc = 워커실행({ CODEX_BIN: fakeBin, CODEX_BAKE_DIR: r.bake }, ['--작업폴더', r.repo, '--모델', 'astra', '--사유', 'r3 진단']);
  assert.equal(noSanc.status, 3, '검수전용 미등록 시 astra는 본 계정으로 폴백하지 않고 종료 3');

  // 7b) sol 모드에서 bake1 동일 메일 별칭 + weeklyNull + sessionNull(5시간 창 손상) 모두 차단
  장부쓰기(r.bake, [
    { 이름: 'bake1', 메일: 'pro1@example.com', 예비: true, 검수전용: true },
    { 이름: 'alias1', 메일: 'other@example.com' },
    { 이름: 'nullacct', 메일: 'null@example.com' },
    { 이름: 'sessnull', 메일: 'snull@example.com' },
  ]);
  fs.writeFileSync(path.join(r.뿌리, 'fake-cfg.json'), JSON.stringify({
    accounts: {
      bake1: { email: 'pro1@example.com', plan: 'pro', weekly: 10 },
      alias1: { email: 'pro1@example.com', plan: 'pro', weekly: 10 },
      nullacct: { email: 'null@example.com', plan: 'pro', weeklyNull: true },
      sessnull: { email: 'snull@example.com', plan: 'pro', weekly: 10, sessionNull: true },
    },
    actions: [],
  }));
  const blockedSol = 워커실행({ CODEX_BIN: fakeBin, CODEX_BAKE_DIR: r.bake }, ['--작업폴더', r.repo]);
  assert.equal(blockedSol.status, 3, '성역 별칭 · weeklyNull · sessionNull 계정 모두 차단되어 종료 3');

  // 7c) 계정고르기 프로그래밍 호출에서도 아스트라하한 0 우회 차단(내부 40% 하한 강제)
  const prevBake = process.env.CODEX_BAKE_DIR;
  process.env.CODEX_BAKE_DIR = r.bake;
  try {
    const directRes = await api.계정고르기({
      모델키: 'astra',
      아스트라하한: 0,
      장부: [{ 이름: 'bake1', 메일: 'pro1@example.com', 검수전용: true }],
      묻기함수: async () => [
        { account: { email: 'pro1@example.com', planType: 'pro' } },
        { rateLimits: { primary: { usedPercent: 10, windowDurationMins: 300 }, secondary: { usedPercent: 61, windowDurationMins: 10080 } } },
      ],
    });
    assert.equal(directRes.선택, null, '프로그래밍 API로 아스트라하한: 0을 넘겨도 내부 40% 하한선 강제');
  } finally {
    if (prevBake === undefined) delete process.env.CODEX_BAKE_DIR;
    else process.env.CODEX_BAKE_DIR = prevBake;
  }

  // 7d) astra 잔여 경계: 사용 61%(잔여 39%) 거절, 사용 60%(잔여 정확히 40%) 허용
  fs.writeFileSync(path.join(r.뿌리, 'fake-cfg.json'), JSON.stringify({
    accounts: { bake1: { email: 'pro1@example.com', plan: 'pro', weekly: 61 } },
    actions: [],
  }));
  assert.equal(워커실행({ CODEX_BIN: fakeBin, CODEX_BAKE_DIR: r.bake }, ['--작업폴더', r.repo, '--모델', 'astra', '--사유', 'r3 진단']).status, 3);

  fs.writeFileSync(path.join(r.뿌리, 'fake-cfg.json'), JSON.stringify({
    accounts: { bake1: { email: 'pro1@example.com', plan: 'pro', weekly: 60 } },
    actions: [{ op: 'write', path: 'tools/svc.js', content: '2\n' }],
  }));
  const ok40 = 워커실행({ CODEX_BIN: fakeBin, CODEX_BAKE_DIR: r.bake }, ['--작업폴더', r.repo, '--모델', 'astra', '--사유', 'r3 진단']);
  assert.equal(ok40.status, 0, ok40.stderr);
  assert.equal(fs.readFileSync(path.join(r.repo, 'tools/svc.js'), 'utf8'), '2\n');

  // 7e) 준비 중 선택 계정(bake2)이 장부에서 로그인필요:true로 제외되면 exec 호출 0회로 종료 3
  const logFile = path.join(r.뿌리, 'fake-log.jsonl');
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

  // 7f) 준비 중 같은 폴더가 다른 메일(B)로 재등록 완료(장부·실시간 모두 B)되어도 최초 메일(A) 불일치로 종료 3 + exec 0회
  fs.rmSync(path.join(r.bake, '.marked-once'), { force: true });
  장부쓰기(r.bake, [{ 이름: 'bake1', 메일: 'pro-a@example.com', 검수전용: true }]);
  fs.writeFileSync(path.join(r.뿌리, 'fake-cfg.json'), JSON.stringify({
    bakeDir: r.bake,
    accounts: { bake1: { email: 'pro-a@example.com', plan: 'pro', weekly: 50, swapToEmailAfterFirstRead: 'pro-b@example.com' } },
    actions: [{ op: 'write', path: 'tools/svc.js', content: 'should-never-run\n' }],
  }));
  const midSwapped = 워커실행({ CODEX_BIN: fakeBin, CODEX_BAKE_DIR: r.bake }, ['--작업폴더', r.repo, '--모델', 'astra', '--사유', 'r3 진단']);
  assert.equal(midSwapped.status, 3, `준비 중 다른 메일 재등록 차단 종료 3: ${midSwapped.stderr}`);
  assert.match(midSwapped.stderr, /최초·장부·실시간 로그인 메일 불일치/);
  assert.equal(fs.existsSync(logFile), false, '다른 메일 재등록 시 codex exec 호출 0회');

  // 7g) 준비 중 장부에서 메일 칸이 사라져도 차단 종료 3 + exec 0회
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
