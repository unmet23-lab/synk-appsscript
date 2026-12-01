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
