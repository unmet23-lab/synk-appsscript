'use strict';
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');

const catalog = require('../tools/workflow-board/board-catalog.js');
const scanner = require('../tools/workflow-board/scanner.js');
const cli = require('../tools/워크플로우계기판.js');

function makeTempEnv() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-wf-board-'));
  const home = path.join(root, 'home');
  const localAppData = path.join(home, 'AppData', 'Local');
  const repo = path.join(root, 'repo');
  const lora = path.join(root, 'SYNK-LoRA');
  const ollama = path.join(root, 'ollama');

  fs.mkdirSync(path.join(repo, 'docs', '_ops'), { recursive: true });
  fs.mkdirSync(path.join(repo, '.github', 'workflows'), { recursive: true });
  fs.mkdirSync(path.join(repo, '.claude', 'skills', 'last30days'), { recursive: true });
  fs.mkdirSync(path.join(repo, 'tools', '수집'), { recursive: true });
  fs.mkdirSync(path.join(repo, 'tools', 'argon-schedules', 'production-units'), { recursive: true });
  fs.mkdirSync(path.join(repo, 'tools', 'argon-schedules', 'configuration'), { recursive: true });
  fs.mkdirSync(path.join(repo, 'docs', '브랜드_폰트', 'SUIT'), { recursive: true });
  fs.mkdirSync(path.join(repo, 'docs', '브랜드_폰트', 'InterTight'), { recursive: true });
  fs.mkdirSync(path.join(repo, 'docs', '브랜드_폰트', 'DM_Mono'), { recursive: true });

  fs.writeFileSync(path.join(repo, 'docs', '_ops', '관문_자동화.md'), [
    '# 관문',
    '## Windows 예약 작업',
    '| 작업 | 주기 | 하는 일 | 코드 위치 |',
    '|---|---|---|---|',
    '| SYNK 테스트 작업 | 5분 | 테스트 설명 | tools/test.js |',
    '## Claude 앱 예약 작업',
    '| 예약 | 언제 | 하는 일 |',
    '|---|---|---|',
    '| 테스트 예약 `test-sched` | 매일 09:00 | 매일 점검 |',
    '## Codex 앱 예약 작업',
    '| 예약 | 언제 | 하는 일·끄는 때 |',
    '|---|---|---|',
    '| Codex 감시 | 매시간 | 답변 확인 |',
  ].join('\n'));

  fs.writeFileSync(path.join(repo, '.github', 'workflows', 'syntax-check.yml'), 'name: syntax-check\non:\n  push:\n');
  fs.writeFileSync(path.join(repo, 'tools', '수집', '목록.json'), JSON.stringify({
    수집: [
      { id: '오픈소스', 이름: '허깅페이스 · GitHub 조사', 누가: '카본과 GPT', 주기: { 간격일: 3, 시각: '07:00' }, 명령: ['tools/수집/오픈소스조사.js'], 읽는곳: '워크스페이스' },
    ],
  }));
  fs.writeFileSync(path.join(repo, 'tools', 'argon-schedules', 'production-units', 'synk-argon-ultra-full.timer'), '[Timer]\nOnCalendar=*-*-* 05:00:00 Asia/Seoul\n');
  fs.writeFileSync(path.join(repo, 'tools', 'argon-schedules', 'configuration', 'paused.json'), '{}');
  fs.writeFileSync(path.join(repo, '.claude', 'skills', '외부반입_출처.md'), [
    '## 표',
    '| 스킬 | 원본이 있는 곳 | 우리 판 | 우리가 고친 것 |',
    '|---|---|---|---|',
    '| `last30days` | `mvanhorn/last30days-skill` → `skills/last30days` | 3.23.0 | 없음 |',
  ].join('\n'));

  // Hermes
  fs.mkdirSync(path.join(localAppData, 'hermes', 'cron'), { recursive: true });
  fs.mkdirSync(path.join(localAppData, 'hermes', 'plugins', 'synk-work'), { recursive: true });
  fs.writeFileSync(path.join(localAppData, 'hermes', 'cron', 'jobs.json'), JSON.stringify({
    jobs: [{ id: 'h1', name: 'synk-three-flows', enabled: true, no_agent: true, schedule_display: 'every 5m', last_status: 'ok', repeat: { completed: 10 } }],
  }));

  // Codex automation
  fs.mkdirSync(path.join(home, '.codex', 'automations', 'synk'), { recursive: true });
  fs.writeFileSync(path.join(home, '.codex', 'automations', 'synk', 'automation.toml'), 'id = "synk"\nkind = "heartbeat"\nname = "운영 홈 갱신"\nprompt = "상태 갱신"\n');

  // Claude scheduled task & settings
  fs.mkdirSync(path.join(home, '.claude', 'scheduled-tasks', 'test-sched'), { recursive: true });
  fs.writeFileSync(path.join(home, '.claude', 'scheduled-tasks', 'test-sched', 'SKILL.md'), '---\nname: test-sched\ndescription: 매일 점검\nmodel: claude-opus-5-5\n---\n내용');
  fs.writeFileSync(path.join(home, '.claude', 'settings.json'), JSON.stringify({ hooks: { SessionStart: [] } }));

  // GitHub tool & ComfyUI node
  fs.mkdirSync(path.join(lora, 'tools', 'ComfyUI', 'custom_nodes', 'ComfyUI-SeedVR2_VideoUpscaler', '.git'), { recursive: true });
  fs.writeFileSync(path.join(lora, 'tools', 'ComfyUI', 'custom_nodes', 'ComfyUI-SeedVR2_VideoUpscaler', '.git', 'config'), '[remote "origin"]\nurl = https://github.com/numz/ComfyUI-SeedVR2_VideoUpscaler.git\n');

  // HuggingFace model (blobs + snapshots 중복 방지 검증)
  const hfModel = path.join(home, '.cache', 'huggingface', 'hub', 'models--adefossez--HTDemucs');
  fs.mkdirSync(path.join(hfModel, 'blobs'), { recursive: true });
  fs.mkdirSync(path.join(hfModel, 'snapshots', 'abc'), { recursive: true });
  fs.writeFileSync(path.join(hfModel, 'blobs', 'b1'), Buffer.alloc(4096));
  fs.writeFileSync(path.join(hfModel, 'snapshots', 'abc', 'model.bin'), Buffer.alloc(4096)); // 중복 카운트되면 안 됨

  // HuggingFace space (own)
  fs.mkdirSync(path.join(home, '.cache', 'huggingface', 'hub', 'spaces--q121235--pulse-lora-render', 'blobs'), { recursive: true });
  fs.writeFileSync(path.join(home, '.cache', 'huggingface', 'hub', 'spaces--q121235--pulse-lora-render', 'blobs', 's1'), Buffer.alloc(1024));

  // Ollama
  fs.mkdirSync(path.join(ollama, 'manifests', 'registry.ollama.ai', 'library', 'qwen3.8'), { recursive: true });
  fs.mkdirSync(path.join(ollama, 'blobs'), { recursive: true });
  fs.writeFileSync(path.join(ollama, 'blobs', 'sha256-test'), Buffer.alloc(2048));

  // RSI snapshot
  fs.mkdirSync(path.join(localAppData, 'synk', 'rsi', 'snapshots'), { recursive: true });
  fs.writeFileSync(path.join(localAppData, 'synk', 'rsi', 'snapshots', '2026-12-01.json'), JSON.stringify({
    기준날: '2026-12-01',
    지침: { 비만문서: [], 낡은곳: { 물러남수: 1, 사라짐수: 0 }, 만료문구: [] },
    완성도: { 평균첫판통과율: 92, 전체넘김: 0 },
    고르심: { 전체적중률: 85 },
    수집: { 문제수: 0 },
    속도: { 검수반복: { 사슬2회이상: 1 } },
    후보: { 자동고침: [], 재설계: [] },
  }));

  return { root, home, localAppData, repo, lora, ollama };
}

describe('워크플로우 통합 계기판', () => {
  it('가운뎃점·줄표 없이 쉬운 UI 문구를 생성하고 마스킹한다', () => {
    assert.equal(scanner.uiText('테스트 · 설명 — 완료'), '테스트, 설명, 완료');
    const masked = scanner.maskDisplay('C:\\Users\\tester\\secret\\a.txt test@example.com sk-ant-1234567890abcdef', 'C:\\Users\\tester');
    assert.ok(!masked.includes('test@example.com'));
    assert.ok(!masked.includes('sk-ant-'));
    assert.ok(masked.startsWith('~'));
    for (const s of catalog.STAGES) {
      assert.ok(!s.name.includes('·') && !s.name.includes('—'));
      assert.ok(!s.role.includes('·') && !s.role.includes('—'));
    }
  });

  it('스캐너가 12개 원천과 허깅페이스 blobs 중복 제거 용량, RSI 연동을 정확히 집계한다', () => {
    const env = makeTempEnv();
    try {
      const { snapshot, allowedPaths } = scanner.scanAll({
        repoRoot: env.repo,
        homeDir: env.home,
        localAppData: env.localAppData,
        loraRoot: env.lora,
        ollamaRoot: env.ollama,
        rsiDir: path.join(env.localAppData, 'synk', 'rsi'),
        winTasksResult: {
          available: true,
          items: [{ name: 'SYNK 테스트 작업', state: 'Ready', lastRun: '2026-12-01T00:00:00Z', lastResult: 0, action: 'node test.js' }],
        },
      });

      assert.equal(snapshot.rsi.connected, true);
      assert.equal(snapshot.rsi.metrics.firstPassRate, 92);
      assert.ok(snapshot.workflows.some((w) => w.actor === 'hermes' && w.name.includes('synk-three-flows')));
      assert.ok(snapshot.workflows.some((w) => w.actor === 'gpt'));
      assert.ok(snapshot.workflows.some((w) => w.actor === 'claude'));
      assert.ok(snapshot.workflows.some((w) => w.actor === 'gemini'));
      assert.ok(snapshot.workflows.some((w) => w.actor === 'github_ci'));
      assert.equal(catalog.ACTORS.gemini.name, 'Gemini / 카본');
      const serverResearch = snapshot.workflows.find((w) => w.id === 'argon:full');
      assert.ok(serverResearch && serverResearch.name === '예비 서버 자동 조사 (full)' && serverResearch.sourceTag === '예비 서버');
      for (const w of snapshot.workflows) {
        assert.doesNotMatch(w.name, /\bArgon\b|아르곤/i);
        assert.doesNotMatch(w.sourceTag || '', /\bArgon\b|아르곤/i);
      }

      const htdemucs = snapshot.huggingfaceAssets.find((m) => m.name === 'adefossez/HTDemucs');
      assert.ok(htdemucs);
      assert.equal(htdemucs.sizeBytes, 4096); // blobs만 재어 중복 없음

      const ownSpace = snapshot.huggingfaceAssets.find((m) => m.name === 'q121235/pulse-lora-render');
      assert.ok(ownSpace && ownSpace.isOwnSpace);

      const comfyNode = snapshot.githubAssets.find((g) => g.name === 'ComfyUI-SeedVR2_VideoUpscaler');
      assert.ok(comfyNode && comfyNode.kind === 'comfy-node');
      assert.equal(comfyNode.sourceUrl, 'https://github.com/numz/ComfyUI-SeedVR2_VideoUpscaler');

      assert.ok(allowedPaths.size > 0);
    } finally {
      fs.rmSync(env.root, { recursive: true, force: true });
    }
  });

  it('RSI 스냅샷이 없어도 대기 상태로 안전하게 폴백한다', () => {
    const env = makeTempEnv();
    try {
      fs.rmSync(path.join(env.localAppData, 'synk', 'rsi'), { recursive: true, force: true });
      const { snapshot } = scanner.scanAll({
        repoRoot: env.repo,
        homeDir: env.home,
        localAppData: env.localAppData,
        loraRoot: env.lora,
        ollamaRoot: env.ollama,
        rsiDir: path.join(env.localAppData, 'synk', 'rsi'),
        skipWindowsTasks: true,
      });
      assert.equal(snapshot.rsi.connected, false);
      assert.equal(snapshot.rsi.metrics, null);
    } finally {
      fs.rmSync(env.root, { recursive: true, force: true });
    }
  });

  it('HTTP 서버가 스냅샷을 서빙하고 비허용 폴더 열기 및 외부 Origin 요청을 차단한다', async () => {
    const env = makeTempEnv();
    const server = cli.createServer({
      repoRoot: env.repo,
      scanOptions: {
        homeDir: env.home,
        localAppData: env.localAppData,
        loraRoot: env.lora,
        ollamaRoot: env.ollama,
        rsiDir: path.join(env.localAppData, 'synk', 'rsi'),
        skipWindowsTasks: true,
      },
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();

    try {
      const snapRes = await fetch(`http://127.0.0.1:${port}/api/snapshot`);
      assert.equal(snapRes.status, 200);
      const snapData = await snapRes.json();
      assert.ok(snapData.workflows.length > 0);

      // 미등록 ID로 open-folder 시 404 차단
      const badOpen = await fetch(`http://127.0.0.1:${port}/api/open-folder`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: 'C:\\Windows\\System32' }),
      });
      assert.equal(badOpen.status, 404);

      // 외부 Origin으로 rescan 시 403 차단
      const badOrigin = await new Promise((resolve, reject) => {
        const req = http.request({
          hostname: '127.0.0.1',
          port,
          path: '/api/rescan',
          method: 'POST',
          headers: { Origin: 'https://evil.example' },
        }, (res) => {
          res.resume();
          resolve(res.statusCode);
        });
        req.on('error', reject);
        req.end();
      });
      assert.equal(badOrigin, 403);
    } finally {
      server.close();
      fs.rmSync(env.root, { recursive: true, force: true });
    }
  });
});

describe('워크스페이스 동기화(--동기화)', () => {
  // Windows 예약을 정상으로 읽은 스캔. 예약 조회가 실패한 스캔(skipWindowsTasks)은 GC4 시험에서 따로 본다.
  const scanOptionsOf = (env, extra = {}) => ({
    homeDir: env.home,
    localAppData: env.localAppData,
    loraRoot: env.lora,
    ollamaRoot: env.ollama,
    rsiDir: path.join(env.localAppData, 'synk', 'rsi'),
    winTasksResult: { available: true, items: [] },
    ...extra,
  });
  // 가짜 작업실 연결: 보낸 요청을 차례로 적고, 스냅샷 요청이 실패하게 만들 수 있다.
  function fakeConnect({ failSnapshot = false } = {}) {
    const calls = [];
    let connects = 0;
    const connect = async (options) => {
      connects += 1;
      assert.deepEqual(options, {});
      return {
        async post(p, body) {
          calls.push({ path: p, body });
          if (p === '/api/workflow-board/snapshot') {
            if (failSnapshot) throw Object.assign(new Error('스냅샷 올리기 실패(500)'), { status: 500 });
            return { stored: true, syncedAt: '2026-12-02T05:00:00.000Z', counts: { workflows: body.workflows.length, github: body.github.length, huggingface: body.huggingface.length } };
          }
          return {};
        },
      };
    };
    return { connect, calls, connects: () => connects };
  }
  function withoutBorrowedSession(fn) {
    const saved = process.env.SYNK_WORKSPACE_SESSION;
    delete process.env.SYNK_WORKSPACE_SESSION;
    return Promise.resolve().then(fn).finally(() => { if (saved !== undefined) process.env.SYNK_WORKSPACE_SESSION = saved; });
  }
  const hasKeyDeep = (value, names) => {
    if (Array.isArray(value)) return value.some((v) => hasKeyDeep(v, names));
    if (value && typeof value === 'object') return Object.keys(value).some((k) => names.includes(k) || hasKeyDeep(value[k], names));
    return false;
  };

  it('미리보기(dryRun)는 연결하지 않고 항목 수와 바이트 크기만 돌려준다', async () => {
    const env = makeTempEnv();
    try {
      const fake = fakeConnect();
      const report = await cli.syncToWorkspace({ repoRoot: env.repo, scanOptions: scanOptionsOf(env), connect: fake.connect, dryRun: true });
      assert.equal(report.sent, false);
      assert.equal(fake.connects(), 0);
      assert.equal(fake.calls.length, 0);
      assert.ok(report.bytes > 0 && report.bytes < cli.SYNC_LIMITS.bytes);
      assert.ok(report.counts.workflows > 0 && report.counts.github > 0 && report.counts.huggingface > 0);
      assert.ok(Number.isFinite(Date.parse(report.generatedAt)));
      // 기본값도 미리보기다
      const preview = await cli.syncToWorkspace({ repoRoot: env.repo, scanOptions: scanOptionsOf(env), connect: fake.connect });
      assert.equal(preview.sent, false);
      assert.equal(fake.connects(), 0);
      assert.deepEqual(cli.parseArgs(['--동기화']).execute, false);
      assert.deepEqual(cli.parseArgs(['--동기화', '--실행']).execute, true);
    } finally {
      fs.rmSync(env.root, { recursive: true, force: true });
    }
  });

  it('실행하면 마스킹 스냅샷만 보내고 rawPath와 allowedPaths, 실제 홈 경로를 싣지 않으며 끝에 로그아웃한다', async () => {
    const env = makeTempEnv();
    try {
      await withoutBorrowedSession(async () => {
        const fake = fakeConnect();
        const report = await cli.syncToWorkspace({ repoRoot: env.repo, scanOptions: scanOptionsOf(env), connect: fake.connect, dryRun: false });
        assert.equal(report.sent, true);
        assert.equal(report.result.stored, true);
        assert.deepEqual(fake.calls.map((c) => c.path), ['/api/workflow-board/snapshot', '/api/logout']);
        const body = fake.calls[0].body;
        assert.equal(body.version, 1);
        assert.ok(Number.isFinite(Date.parse(body.generatedAt)));
        for (const key of ['summary', 'workflows', 'github', 'huggingface', 'rsi', 'stages', 'actors', 'guide']) assert.ok(Object.hasOwn(body, key), key);
        assert.equal(hasKeyDeep(body, ['rawPath', 'allowedPaths', 'localPath', 'fullPath']), false);
        const json = JSON.stringify(body);
        assert.equal(json.includes(env.home), false, '실제 홈 경로가 남으면 안 된다');
        assert.equal(json.includes(env.home.replace(/\\/g, '\\\\')), false);
        assert.equal(json.includes(env.repo.replace(/\\/g, '\\\\')), false, '저장소의 실제 경로도 보내지 않는다');
        assert.ok(body.huggingface.some((m) => m.localPathDisplay && m.localPathDisplay.startsWith('~')));
        assert.ok(body.guide.steps.length >= 4 && body.guide.roles.length >= 4 && body.guide.stages.length === 7);
        assert.doesNotMatch(JSON.stringify(body.guide), /[\u00b7\u2014]/);
        for (const asset of [...body.github, ...body.huggingface]) if (asset.sourceUrl) assert.match(asset.sourceUrl, /^https?:\/\//);
      });
    } finally {
      fs.rmSync(env.root, { recursive: true, force: true });
    }
  });

  // 12-02: 홈 밖 저장소 경로는 홈 가림에 걸리지 않아 그대로 실렸다. 위 시험은 임시 폴더가 사용자 폴더 아래인 Windows에서 우연히 가려져 통과했고 CI(Linux)만 잡았다.
  it('홈 밖에 둔 저장소의 경로는 폴더 이름만 남기고, 홈 아래 저장소의 ~ 표시와 이름이 비슷한 이웃 폴더는 그대로 둔다', () => {
    const homeDir = 'C:\\Users\\tester';
    const build = (root, sep) => cli.buildUploadSnapshot({
      repoRootDisplay: root,
      githubAssets: [
        { id: 'g1', kind: 'external-skill', name: 'tool', localPathDisplay: [root, '.claude', 'skills', 'tool'].join(sep) },
        { id: 'g2', kind: 'external-skill', name: 'other', localPathDisplay: [root + '-old', 'skills'].join(sep) },
      ],
      workflows: [{ id: 'w1', name: '예약', status: 'active', codePath: [root, 'tools', 'a.js'].join(sep), description: '"' + root + '" 에서 돈다' }],
    }, { homeDir });
    for (const [root, sep] of [['D:\\work\\SYNK-appsscript', '\\'], ['D:\\work\\SYNK-appsscript', '/'], ['/tmp/synk-wf-board-x/repo', '/']]) {
      const body = build(root, sep), name = root.split(/[\\/]/).pop(), other = root.includes('\\') ? root.replace(/\\/g, '/') : root;
      const json = JSON.stringify(body).replace(/\\\\/g, '/');
      assert.equal(json.split(other).length - 1, json.split(other + '-old').length - 1, root + ' 이 남았다');
      assert.equal(body.sources.repo, name);
      assert.equal(body.github[0].localPathDisplay, [name, '.claude', 'skills', 'tool'].join(sep));
      assert.equal(body.github[1].localPathDisplay, [root + '-old', 'skills'].join(sep), '이름이 이어지는 이웃 폴더는 저장소가 아니다');
      assert.equal(body.workflows[0].codePath, [name, 'tools', 'a.js'].join(sep));
      assert.equal(body.workflows[0].description, '"' + name + '" 에서 돈다');
    }
    const inside = cli.buildUploadSnapshot({ repoRootDisplay: '~\\Documents\\SYNK-appsscript',
      githubAssets: [{ id: 'g1', kind: 'own-repo', name: 'x', localPathDisplay: '~\\Documents\\SYNK-appsscript\\.claude' }] }, { homeDir });
    assert.deepEqual([inside.sources.repo, inside.github[0].localPathDisplay], ['~\\Documents\\SYNK-appsscript', '~\\Documents\\SYNK-appsscript\\.claude']);
  });

  it('보내기가 실패해도 로그아웃으로 정리하고 오류를 그대로 알린다', async () => {
    const env = makeTempEnv();
    try {
      await withoutBorrowedSession(async () => {
        const fake = fakeConnect({ failSnapshot: true });
        await assert.rejects(
          cli.syncToWorkspace({ repoRoot: env.repo, scanOptions: scanOptionsOf(env), connect: fake.connect, dryRun: false }),
          /스냅샷 올리기 실패/,
        );
        assert.deepEqual(fake.calls.map((c) => c.path), ['/api/workflow-board/snapshot', '/api/logout']);
      });
    } finally {
      fs.rmSync(env.root, { recursive: true, force: true });
    }
  });

  it('스냅샷 변환은 고른 칸만 옮기고 자격 증명 링크와 다른 사용자 폴더를 가린다', () => {
    const home = 'C:\\Users\\tester';
    const upload = cli.buildUploadSnapshot({
      scannedAt: '2026-12-02T01:00:00.000Z',
      summary: { totalWorkflows: 1 },
      workflows: [{ id: 'w1', name: '예약', codePath: 'C:\\Users\\tester\\repo\\a.js', rawPath: 'C:\\Users\\tester\\repo\\a.js' }],
      githubAssets: [{ id: 'g1', name: 'tool', kind: 'external-tool', sourceUrl: 'https://user:pw@github.com/a/b', sourceDisplay: 'https://user:pw@github.com/a/b', localPathDisplay: 'C:\\Users\\other\\tools\\b', localPath: 'C:\\Users\\tester\\tools\\b' }],
      huggingfaceAssets: [{ id: 'h1', name: 'm', kind: 'hf-model', sourceUrl: 'javascript:alert(1)', localPathDisplay: '/Users/tester/.cache/m' }],
      rsi: { connected: false, summaryText: '대기', metrics: null },
    }, { homeDir: home });
    assert.equal(upload.workflows[0].rawPath, undefined);
    assert.equal(upload.workflows[0].codePath, '~\\repo\\a.js');
    assert.equal(upload.github[0].localPath, undefined);
    assert.equal(upload.github[0].sourceUrl, '');
    assert.equal(upload.github[0].sourceDisplay.includes('pw@'), false);
    assert.equal(upload.github[0].localPathDisplay, '~\\tools\\b');
    assert.equal(upload.huggingface[0].sourceUrl, '');
    assert.equal(upload.huggingface[0].localPathDisplay, '~/.cache/m');
    assert.equal(upload.generatedAt, '2026-12-02T01:00:00.000Z');
  });

  it('GC2·GC3·GC6·CC5: 올리기 전 가림이 주소 사용자 정보를 메일보다 먼저 지우고, 비밀 쿼리, 명령줄 값, 공백 든 계정 폴더, 열쇠를 직접 가린다', () => {
    const mask = (text) => cli.maskUploadText(text, 'C:\\Users\\tester');
    // 사용자 정보에 !와 @가 섞여도 비밀번호 조각이 남지 않는다(메일 가림보다 먼저)
    const userinfo = mask('저장소 https://user:pass!word@host.example.com/a 와 tester@example.com');
    assert.equal(userinfo, '저장소 https://host.example.com/a 와 [계정]');
    assert.equal(mask('https://u:p@ss@host.example.com/x'), 'https://host.example.com/x');
    // 주소 쿼리의 비밀 칸과 # 뒤
    assert.equal(mask('https://example.test/cb?access_token=abc&q=1#frag'), 'https://example.test/cb?access_token=[비공개키]&q=1');
    assert.equal(mask('https://example.test/cb#access_token=abc'), 'https://example.test/cb');
    assert.equal(mask('https://example.test/?keyword=design'), 'https://example.test/?keyword=design', '비밀 낱말이 아닌 쿼리는 그대로');
    // 명령줄 플래그와 환경 변수 꼴의 값(접두사 없는 합성 값 포함), 인증 머리말
    const command = mask('node run.js --api-key synthetic123 --token=plainvalue --secret "two words" --password p@ss --passwd q1 --auth z9 API_KEY=abc HF_TOKEN=def SECRET=ghi PASSWORD=jkl');
    for (const leak of ['synthetic123', 'plainvalue', 'two words', 'p@ss', 'q1', 'z9', 'abc', 'def', 'ghi', 'jkl']) assert.equal(command.includes(leak), false, leak);
    assert.match(command, /--api-key \[비공개키\] --token=\[비공개키\]/);
    assert.equal(mask('curl -H "Authorization: Bearer synthetic-bearer-value"'), 'curl -H "Authorization: [비공개키]"');
    assert.equal(mask('--max-tokens 100 --token-limit 5'), '--max-tokens 100 --token-limit 5', '비밀이 아닌 비슷한 플래그는 그대로');
    // 공백 든 Windows 계정, Git Bash, WSL, macOS, 리눅스 홈 폴더
    assert.equal(mask('C:\\Users\\Sample Account\\Documents\\board.json'), '~\\Documents\\board.json');
    assert.equal(mask('"C:\\Users\\Sample Account"'), '"~"');
    assert.equal(mask('/c/Users/Sample Account/repo/a.js'), '~/repo/a.js');
    assert.equal(mask('/mnt/c/Users/other/repo'), '~/repo');
    assert.equal(mask('/Users/other/.cache/m'), '~/.cache/m');
    assert.equal(mask('/home/other/x'), '~/x');
    assert.equal(mask('C:\\Users\\tester2\\x'), '~\\x', '이 PC 홈 이름으로 시작하는 다른 계정도 조각 없이 가린다');
    assert.equal(mask('https://github.com/Users/x'), 'https://github.com/Users/x', '주소 경로의 Users는 홈 폴더가 아니다');
    // 열쇠: 허깅페이스 이름은 그대로, 실제 토큰 꼴만 가린다
    assert.equal(mask('hf_transfer hf_hub_download tools/hf_model_scan.py'), 'hf_transfer hf_hub_download tools/hf_model_scan.py');
    assert.equal(mask('hf_AbCdEfGhIjKlMnOpQrStUvWx sk-ant-abcdefghijklmnop ghp_abcdefghijklmnop sk-learn'), '[비공개키] [비공개키] [비공개키] sk-learn');
    // 링크
    assert.equal(cli.safeUploadLink('https://github.com/a/b?token=abc&x=1#readme'), 'https://github.com/a/b?x=1');
    assert.equal(cli.safeUploadLink('https://example.test/a?X-Amz-Signature=1&X-Amz-Credential=2&keyword=3'), 'https://example.test/a?keyword=3');
    for (const bad of ['https://user:pw@github.com/a', 'javascript:alert(1)', 'https://example.test/?file=C:%5CUsers%5Ctester%5Ca', 'https://example.test/home/tester/a',
      'https://example.test/c/Users/tester/a', 'https://example.test/?k=hf_AbCdEfGhIjKlMnOpQrStUvWx', 'https://example.test/?mail=a@example.com']) assert.equal(cli.safeUploadLink(bad), '', bad);
    assert.equal(cli.safeUploadLink('https://huggingface.co/spaces/a/b'), 'https://huggingface.co/spaces/a/b');
  });

  it('GC4: Windows 예약을 읽지 못한 스캔은 --강제 없이 올리지 않아 서버의 정상 판을 덮지 않는다', async () => {
    const env = makeTempEnv();
    try {
      await withoutBorrowedSession(async () => {
        const failedScan = scanOptionsOf(env, { winTasksResult: undefined, skipWindowsTasks: true });
        const fake = fakeConnect();
        await assert.rejects(
          cli.syncToWorkspace({ repoRoot: env.repo, scanOptions: failedScan, connect: fake.connect, dryRun: false }),
          (error) => error.code === 'INCOMPLETE_SCAN' && error.incomplete === true && /--강제/.test(error.message),
        );
        assert.equal(fake.connects(), 0, '연결조차 하지 않는다');
        const preview = await cli.syncToWorkspace({ repoRoot: env.repo, scanOptions: failedScan, connect: fake.connect, dryRun: true });
        assert.equal(preview.sent, false);
        assert.equal(preview.incomplete, true);
        const forced = await cli.syncToWorkspace({ repoRoot: env.repo, scanOptions: failedScan, connect: fake.connect, dryRun: false, force: true });
        assert.equal(forced.sent, true);
        assert.equal(cli.parseArgs(['--동기화', '--실행', '--강제']).force, true);
        assert.equal(cli.parseArgs(['--동기화', '--실행']).force, false);
      });
    } finally {
      fs.rmSync(env.root, { recursive: true, force: true });
    }
  });

  it('GC5: generatedAt은 스캔을 시작하기 직전 시각이라, 먼저 시작해 늦게 끝난 스캔이 나중에 시작한 스캔보다 이르다', async () => {
    const env = makeTempEnv();
    try {
      await withoutBorrowedSession(async () => {
        const fake = fakeConnect();
        const started = '2026-12-02T01:00:00.000Z';
        const report = await cli.syncToWorkspace({ repoRoot: env.repo, scanOptions: scanOptionsOf(env), connect: fake.connect, dryRun: false, clock: () => new Date(started) });
        assert.equal(report.generatedAt, started);
        assert.equal(fake.calls[0].body.generatedAt, started, '스캔이 끝난 시각(scannedAt)이 아니라 시작 시각을 보낸다');
        // 시작 시각을 주면 스캐너의 scannedAt보다 앞선다
        const upload = cli.buildUploadSnapshot({ scannedAt: '2026-12-02T01:00:09.000Z', summary: {} }, { homeDir: 'C:\\Users\\tester', generatedAt: started });
        assert.equal(upload.generatedAt, started);
      });
    } finally {
      fs.rmSync(env.root, { recursive: true, force: true });
    }
  });

  it('GC7: 상한을 넘으면 확인 필요를 먼저 남기고, summary 건수를 자른 목록에 맞추며 뺀 수를 남기고 미리보기에도 보인다', async () => {
    const calm = Array.from({ length: 640 }, (_, i) => ({ id: `w${i}`, name: `예약 ${i}`, status: i % 2 ? 'paused' : 'active', stage: 'ops', actor: 'windows' }));
    const urgent = Array.from({ length: 12 }, (_, i) => ({ id: `a${i}`, name: `실패 ${i}`, status: 'attention', stage: 'backup', actor: 'hermes' }));
    const unknown = { id: 'u1', name: '새 상태', status: 'mystery', stage: 'backup', actor: 'hermes' };
    const workflows = [...calm, ...urgent, unknown];
    const github = Array.from({ length: cli.SYNC_LIMITS.github + 7 }, (_, i) => ({ id: `g${i}`, name: `tool${i}`, kind: i ? 'external-tool' : 'own-repo' }));
    const upload = cli.buildUploadSnapshot({
      scannedAt: '2026-12-02T01:00:00.000Z',
      summary: { totalWorkflows: workflows.length, activeWorkflows: 320, attentionWorkflows: 12, pausedWorkflows: 320, oneOffWorkflows: 0, githubTotal: github.length },
      workflows,
      githubAssets: github,
      huggingfaceAssets: [],
      stages: [{ id: 'ops', order: 5, name: '감시', count: 640, activeCount: 320 }, { id: 'backup', order: 6, name: '백업', count: 13, activeCount: 0 }],
      actors: [{ id: 'windows', name: 'Windows 예약', count: 640, activeCount: 320 }, { id: 'hermes', name: '헤르메스', count: 13, activeCount: 0 }],
    }, { homeDir: 'C:\\Users\\tester' });
    assert.equal(upload.workflows.length, cli.SYNC_LIMITS.workflows);
    const kept = new Set(upload.workflows.map((w) => w.id));
    for (const w of [...urgent, unknown]) assert.ok(kept.has(w.id), `${w.id}는 남는다`);
    assert.deepEqual(upload.workflows.slice(0, 3).map((w) => w.id), ['w0', 'w1', 'w2'], '남긴 줄은 원래 순서를 지킨다');
    const s = upload.summary;
    assert.equal(s.totalWorkflows, 600);
    assert.equal(s.attentionWorkflows, 12);
    assert.equal(s.activeWorkflows + s.attentionWorkflows + s.pausedWorkflows + s.oneOffWorkflows + 1, 600, '알 수 없는 상태 하나를 더하면 전체와 같다');
    assert.deepEqual(s.truncated, { workflows: workflows.length - 600, github: 7, huggingface: 0 });
    assert.equal(s.githubTotal, cli.SYNC_LIMITS.github);
    assert.equal(upload.stages.find((st) => st.id === 'backup').count, 13);
    assert.equal(upload.stages.find((st) => st.id === 'ops').count, 600 - 13);
    assert.equal(upload.actors.find((a) => a.id === 'windows').count, 600 - 13);
    // 미리보기 출력에도 뺀 수가 보인다
    const lines = [];
    const code = await cli.runSync({ execute: false }, { sync: async () => ({ sent: false, bytes: 1000, counts: { workflows: 600, github: 300, huggingface: 0 }, truncated: s.truncated, incomplete: false }), log: (line) => lines.push(line), warn: () => {} });
    assert.equal(code, 0);
    assert.ok(lines.some((line) => line.includes(`워크플로우 ${workflows.length - 600}개(확인 필요를 먼저 남김)`) && line.includes('GitHub 7개')), lines.join('\n'));
    // 상한 안이면 summary를 건드리지 않고 truncated도 없다
    const small = cli.buildUploadSnapshot({ summary: { totalWorkflows: 1 }, workflows: [{ id: 'w', status: 'active' }] }, { homeDir: 'C:\\Users\\tester' });
    assert.equal(small.summary.truncated, undefined);
    assert.equal(small.summary.totalWorkflows, 1);
  });

  it('CC3: 서버가 판을 저장하지 않으면(stored가 true가 아니면) 결과 JSON을 찍은 뒤 종료 코드 1로 끝난다', async () => {
    const run = async (result) => {
      const lines = [];
      const warnings = [];
      const code = await cli.runSync({ execute: true }, {
        sync: async (options) => {
          assert.equal(options.dryRun, false);
          return { sent: true, bytes: 10, counts: { workflows: 1, github: 0, huggingface: 0 }, truncated: null, incomplete: false, result };
        },
        log: (line) => lines.push(line),
        warn: (line) => warnings.push(line),
      });
      return { code, json: JSON.parse(lines[0]), warnings };
    };
    const refused = await run({ stored: false, syncedAt: '2026-12-02T05:00:00.000Z', counts: { workflows: 1, github: 0, huggingface: 0 } });
    assert.equal(refused.code, 1);
    assert.equal(refused.json.저장, false);
    assert.match(refused.warnings.join('\n'), /저장하지 않았습니다/);
    assert.equal((await run(undefined)).code, 1, '응답이 비어도 실패다');
    const stored = await run({ stored: true, syncedAt: '2026-12-02T05:00:00.000Z' });
    assert.equal(stored.code, 0);
    assert.equal(stored.json.저장, true);
  });

  it('CC1: 실제 buildUploadSnapshot 출력(rsi.metrics가 null인 판 포함)을 서버의 normalizeWorkflowBoardSnapshot이 그대로 받는다', async () => {
    const { pathToFileURL } = require('node:url');
    const server = await import(pathToFileURL(path.join(__dirname, '..', 'docs', '마케팅', '온라인마케팅지도', 'engagement', 'company', 'workflow-board.mjs')).href);
    const env = makeTempEnv();
    try {
      // RSI 스냅샷이 없어 metrics가 null인 실제 스캔
      fs.rmSync(path.join(env.localAppData, 'synk', 'rsi'), { recursive: true, force: true });
      const { snapshot } = scanner.scanAll({ repoRoot: env.repo, ...scanOptionsOf(env) });
      const upload = cli.buildUploadSnapshot(snapshot, { homeDir: env.home, generatedAt: '2026-12-02T01:00:00.0019Z' });
      assert.equal(upload.rsi.metrics, null);
      const now = Date.parse('2026-12-02T01:05:00.000Z');
      const normalized = server.normalizeWorkflowBoardSnapshot(JSON.parse(JSON.stringify(upload)), { now });
      assert.equal(normalized.rsi.metrics, null);
      assert.equal(normalized.rsi.connected, false);
      assert.equal(normalized.generatedAt, '2026-12-02T01:00:00.001Z');
      // PC가 이미 가렸으므로 서버가 한 번 더 가려도 목록 칸이 바뀌지 않는다(두 가림이 같은 결)
      assert.deepEqual(normalized.workflows, upload.workflows);
      assert.deepEqual(normalized.github, upload.github);
      assert.deepEqual(normalized.huggingface, upload.huggingface);
      assert.deepEqual(normalized.guide, upload.guide);
      assert.deepEqual(normalized.summary, upload.summary);
      // 손으로 만든 판(지표 있는 판)도 받는다
      const withMetrics = cli.buildUploadSnapshot({
        scannedAt: '2026-12-02T01:00:00.000Z',
        summary: { totalWorkflows: 1 },
        workflows: [{ id: 'w1', name: '예약', status: 'active', codePath: 'C:\\Users\\Sample Account\\repo\\a.js', description: 'node a.js --token synthetic HF_TOKEN=x' }],
        rsi: { connected: true, snapshotDate: '2026-12-01', metrics: { firstPassRate: 92, bloatedDocs: ['AGENTS.md'] } },
      }, { homeDir: 'C:\\Users\\Sample Account' });
      const served = server.normalizeWorkflowBoardSnapshot(withMetrics, { now });
      assert.deepEqual(served.rsi.metrics, { firstPassRate: 92, bloatedDocs: ['AGENTS.md'] });
      assert.equal(served.workflows[0].codePath, '~\\repo\\a.js');
      assert.equal(served.workflows[0].description, 'node a.js --token [비공개키] HF_TOKEN=[비공개키]');
      assert.deepEqual(served.workflows, withMetrics.workflows);
    } finally {
      fs.rmSync(env.root, { recursive: true, force: true });
    }
  });
});
