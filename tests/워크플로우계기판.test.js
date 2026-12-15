'use strict';
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const zlib = require('node:zlib');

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
  fs.writeFileSync(path.join(home, '.codex', 'automations', 'synk', 'automation.toml'), 'id = "synk"\nkind = "heartbeat"\nname = "운영 홈 갱신"\nstatus = "PAUSED"\n');

  // Claude scheduled task & settings
  fs.mkdirSync(path.join(home, '.claude', 'scheduled-tasks', 'test-sched'), { recursive: true });
  fs.writeFileSync(path.join(home, '.claude', 'scheduled-tasks', 'test-sched', 'SKILL.md'), '---\nname: test-sched\ndescription: 매일 점검\nmodel: claude-opus-5-5\n---\n내용');
  const registryDir = path.join(localAppData, 'Claude-Data', 'profile', 'claude-code-sessions', 'account', 'org');
  fs.mkdirSync(registryDir, { recursive: true });
  fs.writeFileSync(path.join(registryDir, 'scheduled-tasks.json'), JSON.stringify({
    scheduledTasks: [{ id: 'test-sched', displayName: '실제 등록한 예약', enabled: true, cronExpression: '0 9 * * *' }],
  }));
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

  return { root, home, localAppData, repo, lora, ollama, registryDir };
}

describe('워크플로우 통합 계기판', () => {
  it('Windows·Codex·Claude 예약은 실제 등록, 중지, 일회성 시각을 따라 한 번씩만 센다', (t) => {
    const env = makeTempEnv();
    t.after(() => fs.rmSync(env.root, { recursive: true, force: true }));
    const opts = { repoRoot: env.repo, homeDir: env.home, localAppData: env.localAppData, loraRoot: env.lora,
      ollamaRoot: env.ollama, winTasksResult: { available: true, items: [] } };
    const get = () => {
      const rows = scanner.scanAll(opts).snapshot.workflows;
      const byId = new Map(rows.map((w) => [w.id, w]));
      assert.equal(rows.length, byId.size, '한 예약은 하나의 행에만 나온다');
      return byId;
    };

    const dir = path.join(env.home, '.claude', 'scheduled-tasks');
    for (const id of ['repeating-1205', 'deadline', 'removed']) {
      fs.mkdirSync(path.join(dir, id));
      fs.writeFileSync(path.join(dir, id, 'SKILL.md'), '---\ndescription: 작업 설명\n---');
    }
    const registryFile = path.join(env.registryDir, 'scheduled-tasks.json');
    const customSkill = path.join(env.repo, '.claude', 'skills', 'last30days', 'SKILL.md');
    fs.writeFileSync(customSkill, '---\ndescription: 실제 등록 지시문 설명\nmodel: 등록 모델\n---');
    const outside = path.join(env.root, 'private-local-instructions.md');
    fs.writeFileSync(outside, '---\ndescription: private outside content\n---');
    fs.writeFileSync(registryFile, JSON.stringify({ scheduledTasks: [
      { id: 'repeating-1205', displayName: '반복 예약', enabled: true, cronExpression: '0 9 * * *', lastRunAt: '2026-12-01T01:20:00Z' },
      { id: 'deadline', displayName: '한 번 예약', enabled: true, fireAt: Date.UTC(2026,11,5,1,30) },
      { id: 'test-sched', enabled: false, cronExpression: '0 9 * * *' },
      { id: 'missing-skill', enabled: true, cronExpression: '0 9 * * *' },
      { id: 'custom-skill', enabled: true, cronExpression: '0 9 * * *', filePath: customSkill },
      { id: 'private-skill', enabled: true, cronExpression: '0 9 * * *', filePath: outside },
    ] }));
    let rows = get();
    opts.winTasksResult.items.push({ name: 'SYNK 중단된 예약', state: 'Ready', lastRun: '2026-12-02T10:00:00Z', lastResult: 267014 });
    const stopped = get().get('win:SYNK 중단된 예약');
    assert.equal(stopped.status, 'attention');
    assert.match(stopped.lastResult, /중단/);
    assert.equal(rows.has('win-doc:SYNK 테스트 작업'), false);
    assert.equal(rows.has('codex-doc:Codex 감시'), false);
    assert.equal(rows.get('codex-auto:synk').status, 'paused');
    assert.equal(rows.has('claude-sched:removed'), false);
    assert.equal(rows.get('claude-sched:repeating-1205').status, 'active');
    assert.equal(rows.get('claude-sched:repeating-1205').lastRun, '2026-12-01 10:20');
    assert.equal(rows.get('claude-sched:deadline').status, 'one_off');
    assert.match(rows.get('claude-sched:deadline').schedule, /2026-12-05 10:30/);
    assert.equal(rows.get('claude-sched:test-sched').status, 'paused');
    assert.equal(rows.get('claude-sched:missing-skill').status, 'attention');
    assert.equal(rows.get('claude-sched:custom-skill').codePath, '저장소/.claude/skills/last30days/SKILL.md');
    assert.equal(rows.get('claude-sched:custom-skill').model, '등록 모델');
    assert.equal(rows.get('claude-sched:custom-skill').description, '실제 등록 지시문 설명');
    assert.equal(rows.get('claude-sched:private-skill').codePath, 'Claude 앱에 등록한 사용자 지정 지시문');
    assert.doesNotMatch(JSON.stringify([...rows.values()]), /private outside content|private-local-instructions/);
    const customHome = path.join(env.root, 'private-codex-profile');
    fs.cpSync(path.join(env.home, '.codex'), customHome, { recursive: true });
    const customCodex = scanner.scanAll({ ...opts, codexHome: customHome }).snapshot.workflows.find((w) => w.id === 'codex-auto:synk');
    assert.equal(customCodex.codePath, 'CODEX_HOME/automations/synk/automation.toml');

    const prefs = path.join(env.localAppData, 'Claude-Data', 'profile', 'claude_desktop_config.json');
    fs.writeFileSync(prefs, JSON.stringify({ preferences: { ccdScheduledTasksEnabled: false } }));
    assert.equal(get().get('claude-sched:deadline').status, 'paused');
    fs.writeFileSync(registryFile, '{');
    assert.equal(get().has('claude-sched:deadline'), false);
    assert.equal(get().get('source:claude-schedules').status, 'attention');

    const dbDir = path.join(env.home, '.codex', 'sqlite');
    fs.mkdirSync(dbDir);
    const { DatabaseSync } = require('node:sqlite');
    const db = new DatabaseSync(path.join(dbDir, 'codex.db'));
    try {
      db.exec('CREATE TABLE automations (id, name, status, rrule, last_run_at, next_run_at)');
      const add = db.prepare('INSERT INTO automations VALUES (?, ?, ?, ?, ?, ?)');
      add.run('current', 'Codex 감시', 'ACTIVE', 'RRULE:FREQ=HOURLY;COUNT=12', 1796086800000, null);
      add.run('reminder', '한 번 알림', 'ACTIVE', 'RRULE:COUNT=1;FREQ=MONTHLY', null, Date.UTC(2026, 11, 15, 11, 10));
    } finally { db.close(); }
    rows = get();
    assert.equal(rows.has('codex-auto:synk'), false);
    assert.equal(rows.get('codex-auto:current').status, 'active');
    assert.equal(rows.get('codex-auto:current').description, '답변 확인');
    assert.equal(rows.get('codex-auto:current').schedule, 'RRULE:FREQ=HOURLY;COUNT=12');
    assert.ok(rows.get('codex-auto:current').lastRun);
    assert.equal(rows.get('codex-auto:reminder').status, 'one_off');
    assert.equal(rows.get('codex-auto:reminder').schedule, '2026-12-15 20:10 1회');
  });

  it('손상된 예약 원천을 구분하고 지정한 스킬 폴더 밖의 설명을 싣지 않는다', (t) => {
    const env = makeTempEnv();
    t.after(() => fs.rmSync(env.root, { recursive: true, force: true }));
    const opts = { repoRoot: env.repo, homeDir: env.home, localAppData: env.localAppData, loraRoot: env.lora,
      ollamaRoot: env.ollama, winTasksResult: { available: true, items: [] } };
    const read = () => scanner.scanAll(opts).snapshot.workflows;
    const registry = path.join(env.registryDir, 'scheduled-tasks.json');
    const setTask = (id, filePath) => fs.writeFileSync(registry, JSON.stringify({
      scheduledTasks: [{ id, enabled: true, cronExpression: '0 9 * * *', filePath }],
    }));
    const fresh = path.join(path.dirname(env.registryDir), 'fresh-profile');
    fs.mkdirSync(fresh);
    const freshFile = path.join(fresh, 'scheduled-tasks.json');
    fs.writeFileSync(freshFile, JSON.stringify({ scheduledTasks: [], recordedSkips: {} }));
    fs.utimesSync(freshFile, new Date(Date.now() + 60000), new Date(Date.now() + 60000));
    const conflicting = read();
    assert.ok(conflicting.some(w => w.id === 'source:claude-schedules'));
    assert.ok(!conflicting.some(w => w.id === 'claude-sched:test-sched'));
    fs.writeFileSync(path.join(fresh, 'local_prior.json'), '{}');
    assert.ok(!read().some(w => w.id === 'claude-sched:test-sched'));
    fs.rmSync(fresh, { recursive: true, force: true });
    fs.writeFileSync(path.join(env.home, '.codex', 'automations', 'synk', 'automation.toml'), 'name = "SYNK"\n');
    setTask('invalid/id');
    const partial = read();
    assert.ok(partial.some(w => w.id === 'source:gpt-schedules'));
    assert.ok(partial.some(w => w.id === 'source:claude-schedules'));
    const toml = path.join(env.home, '.codex', 'automations', 'synk', 'automation.toml');
    for (const fields of ['status = "ACTIVE"', 'status = "ACTIVE"\nrrule = "FREQ=BROKEN"', 'status = "ACTIVE"\nrrule = "RRULE:FREQ=DAILY;INTERVAL=oops"',
      'status = "ACTIVE"\nrrule = "RRULE:FREQ=DAıLY"',
      'id = "wrong"\nkind = "heartbeat"\nstatus = "PAUSED"', 'id = "synk"\nkind = "cron"\nstatus = "PAUSED"']) {
      fs.writeFileSync(toml, 'name = "SYNK"\n' + fields + '\n');
      assert.ok(read().some(w => w.id === 'source:gpt-schedules'), fields);
    }
    fs.writeFileSync(toml, 'name = "SYNK"\nstatus = "ACTIVE"\nrrule = "RRULE:FREQ=DAILY;INTERVAL=1"\n');
    assert.equal(read().find(w => w.id === 'codex-auto:synk').status, 'active');
    const custom = path.join(env.home, '.claude', 'skills');
    const outside = path.join(env.root, 'test-folder');
    fs.mkdirSync(outside);
    fs.writeFileSync(path.join(outside, 'SKILL.md'), '---\ndescription: 다른 폴더의 문구\n---');
    fs.symlinkSync(outside, custom, 'junction');
    setTask('test-sched', path.join(custom, 'SKILL.md'));
    assert.doesNotMatch(JSON.stringify(read()), /다른 폴더의 문구/);
    const config = path.join(env.localAppData, 'Claude-Data', 'profile', 'claude_desktop_config.json');
    fs.writeFileSync(config, '{');
    const unknown = read();
    assert.ok(unknown.some(w => w.id === 'source:claude-schedules'));
    assert.ok(!unknown.some(w => w.id === 'claude-sched:test-sched'));
  });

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

  it('실험 보관 Space를 제외하고 두 프로그램의 공유 모델을 한 번만 집계한다', () => {
    const env = makeTempEnv();
    try {
      const hub = path.join(env.home, '.cache', 'huggingface', 'hub');
      for (const name of ['h3-conditioner', 'h3-generator']) {
        fs.mkdirSync(path.join(hub, 'spaces--q121235--' + name));
      }
      const models = path.join(env.lora, 'models');
      const comfy = path.join(models, 'text_encoders', 'qwen.safetensors');
      const training = path.join(models, 'Z-Image-Turbo', 'text_encoder', 'model.safetensors');
      fs.mkdirSync(path.dirname(comfy), { recursive: true });
      fs.mkdirSync(path.dirname(training), { recursive: true });
      fs.writeFileSync(comfy, Buffer.alloc(8192));
      fs.linkSync(comfy, training);
      const { snapshot, allowedPaths } = scanner.scanAll({
        repoRoot: env.repo, homeDir: env.home, localAppData: env.localAppData,
        loraRoot: env.lora, ollamaRoot: env.ollama, skipWindowsTasks: true,
      });
      const assets = snapshot.huggingfaceAssets;
      const linked = assets.filter(a => ['lora:text_encoders:qwen.safetensors', 'lora:dir:Z-Image-Turbo'].includes(a.id));
      assert.equal(linked.length, 2);
      assert.equal(linked.reduce((sum, a) => sum + a.sizeBytes, 0), 8192);
      assert.ok(linked.every(a => allowedPaths.has(a.id)));
      assert.ok(linked.some(a => a.usageLabel.includes('공유 파일')));
      assert.ok(!assets.some(a => a.name.startsWith('q121235/h3-')));
      assert.ok(assets.some(a => a.name === 'q121235/pulse-lora-render'));
    } finally {
      fs.rmSync(env.root, { recursive: true, force: true });
    }
  });

  it('모델 루트 안의 파일 심볼릭 링크는 열 수 있고 용량은 한 번만 센다', (t) => {
    const env = makeTempEnv();
    try {
      const dir = path.join(env.lora, 'models', 'text_encoders');
      fs.mkdirSync(dir, { recursive: true });
      const original = path.join(dir, 'model.safetensors');
      fs.writeFileSync(original, Buffer.alloc(8192));
      try {
        fs.symlinkSync(original, path.join(dir, 'alias.safetensors'), 'file');
      } catch (err) {
        if (err.code === 'EPERM') return t.skip('파일 심볼릭 링크 생성 권한 없음');
        throw err;
      }
      fs.symlinkSync(path.join(env.repo, 'docs', '_ops', '관문_자동화.md'), path.join(dir, 'external'), 'file');
      const models = path.dirname(dir);
      const nested = path.join(models, 'Z-Image-Turbo', 'text_encoder');
      fs.mkdirSync(nested, { recursive: true });
      const weights = path.join(models, 'other.safetensors');
      fs.writeFileSync(weights, Buffer.alloc(1234));
      fs.symlinkSync(weights, path.join(nested, 'model.safetensors'), 'file');
      const { snapshot, allowedPaths } = scanner.scanAll({
        repoRoot: env.repo, homeDir: env.home, localAppData: env.localAppData,
        loraRoot: env.lora, ollamaRoot: env.ollama, skipWindowsTasks: true,
      });
      const rows = snapshot.huggingfaceAssets.filter(a => a.name.startsWith('text_encoders/'));
      assert.deepEqual(rows.map(a => a.name).sort(), ['text_encoders/alias.safetensors', 'text_encoders/model.safetensors']);
      assert.ok(rows.every(a => allowedPaths.has(a.id)));
      assert.equal(rows.reduce((sum, a) => sum + a.sizeBytes, 0), 8192);
      assert.equal(snapshot.huggingfaceAssets.find(a => a.id === 'lora:dir:Z-Image-Turbo').sizeBytes, 1234);
    } finally {
      fs.rmSync(env.root, { recursive: true, force: true });
    }
  });

  it('운영 사본에서도 공용 수집기의 최근 실패를 읽어 표시한다', () => {
    const env = makeTempEnv();
    try {
      const main = path.join(env.root, 'main');
      const admin = path.join(main, '.git', 'worktrees', 'ops');
      fs.mkdirSync(admin, { recursive: true });
      fs.writeFileSync(path.join(admin, 'commondir'), '../..');
      fs.writeFileSync(path.join(env.repo, '.git'), 'gitdir: ' + admin);
      const logs = path.join(main, '.tmp', '수집');
      fs.mkdirSync(logs, { recursive: true });
      fs.writeFileSync(path.join(logs, '기록.jsonl'), JSON.stringify({ id: '오픈소스', 시작: '2026-12-02T05:35:00Z', 결과: '못 부름' }));
      const { snapshot } = scanner.scanAll({
        repoRoot: env.repo, homeDir: env.home, localAppData: env.localAppData,
        loraRoot: env.lora, ollamaRoot: env.ollama, skipWindowsTasks: true,
      });
      const row = snapshot.workflows.find(w => w.id === 'collect:오픈소스');
      assert.deepEqual([row.status, row.statusLabel, row.lastRun], ['attention', '확인 필요', '2026-12-02 14:35']);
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
  it('헤르메스 설치 흔적만으로 가동 수와 연결된 도구가 늘지 않는다', (t) => {
    const env = makeTempEnv();
    t.after(() => fs.rmSync(env.root, { recursive: true, force: true }));
    const hermesHome = path.join(env.localAppData, 'hermes');
    fs.mkdirSync(path.join(hermesHome, 'hermes-agent'));
    fs.writeFileSync(path.join(hermesHome, 'gateway_state.json'), JSON.stringify({ gateway_state: 'running', pid: 99 }));
    const read = () => scanner.scanAll({ repoRoot: env.repo, ...scanOptionsOf(env, { hermesHome }) }).snapshot;
    const linked = (s) => s.githubAssets.find((a) => a.name === 'hermes-agent').usedInWorkflow;
    const active = read();
    assert.equal(linked(active), true);
    assert.equal(active.actors.find((a) => a.id === 'hermes').activeCount, 1);
    const file = path.join(hermesHome, 'cron', 'jobs.json');
    const cron = JSON.parse(fs.readFileSync(file, 'utf8'));
    cron.jobs[0].enabled = false;
    fs.writeFileSync(file, JSON.stringify(cron));
    const stopped = read();
    assert.deepEqual(stopped.workflows.filter((w) => w.actor === 'hermes').map((w) => w.status), ['paused']);
    assert.equal(stopped.actors.find((a) => a.id === 'hermes').activeCount, 0);
    assert.equal(linked(stopped), false);
    assert.ok(!cli.buildUploadSnapshot(stopped).guide.roles.some((r) => r.name === '헤르메스'));
    fs.writeFileSync(file, JSON.stringify({ jobs: [] }));
    assert.equal(read().workflows.some((w) => w.actor === 'hermes'), false);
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

  it('Claude와 Codex 등록부가 깨지면 출처별 주의를 표시하고 정상 Workspace 판을 보존한다', async (t) => {
    const env = makeTempEnv();
    t.after(() => fs.rmSync(env.root, { recursive: true, force: true }));
    const opts = scanOptionsOf(env);
    const codexDir = path.join(env.home, '.codex');
    const sqlite = path.join(codexDir, 'sqlite');
    fs.mkdirSync(sqlite);
    fs.writeFileSync(path.join(sqlite, 'codex.db'), 'unreadable database');
    const registryFile = path.join(env.registryDir, 'scheduled-tasks.json');
    fs.writeFileSync(registryFile, '{');
    const read = () => scanner.scanAll({ ...opts, repoRoot: env.repo }).snapshot;
    let snapshot = read();
    assert.deepEqual(snapshot.summary.scheduleSources, { windows: 'read', codex: 'unavailable', claude: 'unavailable' });
    assert.equal(snapshot.workflows.filter((w) => /^codex-auto:|^claude-sched:/.test(w.id)).length, 0);
    assert.equal(snapshot.workflows.filter((w) => w.id.startsWith('source:') && w.status === 'attention').length, 2);
    const fake = fakeConnect();
    await assert.rejects(cli.syncToWorkspace({ repoRoot: env.repo, scanOptions: opts, connect: fake.connect, dryRun: false }),
      (e) => e.code === 'INCOMPLETE_SCAN' && e.missingSources.includes('Codex 예약') && e.missingSources.includes('Claude 예약'));
    assert.equal(fake.connects(), 0);

    fs.rmSync(sqlite, { recursive: true });
    const same = path.join(codexDir, 'automations', 'copy');
    fs.cpSync(path.join(codexDir, 'automations', 'synk'), same, { recursive: true });
    fs.writeFileSync(registryFile, JSON.stringify({ scheduledTasks: [{ id: 'same' }, { id: 'same' }] }));
    snapshot = read();
    assert.equal(snapshot.summary.scheduleSources.codex, 'unavailable');
    assert.equal(snapshot.summary.scheduleSources.claude, 'unavailable');
    assert.equal(snapshot.workflows.filter((w) => /^codex-auto:|^claude-sched:/.test(w.id)).length, 0);

    fs.rmSync(codexDir, { recursive: true });
    fs.writeFileSync(registryFile, '{"scheduledTasks":[]}');
    assert.deepEqual(read().summary.scheduleSources, { windows: 'read', codex: 'absent', claude: 'read' });
    fs.rmSync(path.join(env.localAppData, 'Claude-Data'), { recursive: true });
    fs.rmSync(path.join(env.home, '.claude', 'scheduled-tasks'), { recursive: true });
    assert.equal(read().summary.scheduleSources.claude, 'absent');
    const empty = await cli.syncToWorkspace({ repoRoot: env.repo, scanOptions: opts, dryRun: true });
    assert.equal(empty.incomplete, false);
  });

  it('GC4: Windows 예약을 읽지 못한 스캔은 --강제 없이 올리지 않아 서버의 정상 판을 덮지 않는다', async () => {
    const env = makeTempEnv();
    try {
      await withoutBorrowedSession(async () => {
        const failedScan = scanOptionsOf(env, { winTasksResult: undefined, skipWindowsTasks: true });
        const local = scanner.scanAll({ repoRoot: env.repo, ...failedScan }).snapshot;
        assert.equal(local.summary.scheduleSources.windows, 'unavailable');
        assert.equal(local.workflows.find((w) => w.id === 'source:windows-schedules').status, 'attention');
        assert.equal(local.workflows.some((w) => w.id.startsWith('win-doc:')), false);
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

describe('계기판 속도 최적화(스캔 기억, 압축 응답, 같은 판 동기화)', () => {
  // fs 함수를 잠시 감싸 몇 번 불렸는지 센다. 스캐너도 같은 fs 객체를 쓰므로 그대로 잡힌다.
  function countCalls(name) {
    const real = fs[name];
    const counter = { n: 0, restore: () => { fs[name] = real; } };
    fs[name] = function counted(...args) { counter.n += 1; return real.apply(this, args); };
    return counter;
  }

  it('measureDir는 같은 폴더를 기억해 다시 걷지 않고, 바로 아래 파일이 늘거나 바뀌면 새로 재며, clearScanCaches로 비운다', (t) => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-wf-measure-'));
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));
    scanner.clearScanCaches();
    const dir = path.join(root, 'tool');
    const deep = path.join(dir, 'deep');
    fs.mkdirSync(deep, { recursive: true });
    fs.writeFileSync(path.join(dir, 'a.bin'), Buffer.alloc(100));
    fs.writeFileSync(path.join(deep, 'b.bin'), Buffer.alloc(50));
    const fixed = new Date('2026-01-01T00:00:00Z');
    fs.utimesSync(deep, fixed, fixed);

    const reads = countCalls('readdirSync');
    try {
      const measure = () => {
        reads.n = 0;
        const r = scanner.measureDir(dir);
        return { bytes: r.bytes, files: r.files, reads: reads.n };
      };
      const first = measure();
      assert.deepEqual([first.bytes, first.files], [150, 2]);
      assert.ok(first.reads >= 3, '처음에는 지문 한 번과 폴더 둘을 걷는다');
      const hit = measure();
      assert.deepEqual([hit.bytes, hit.files, hit.reads], [150, 2, 1], '기억한 결과는 지문 한 단계만 읽는다');
      const copy = scanner.measureDir(dir);
      copy.bytes = 0;
      assert.equal(scanner.measureDir(dir).bytes, 150, '돌려준 결과를 고쳐도 기억은 그대로다');

      // 깊은 곳만 바뀌고 바로 아래 항목이 그대로면 지문이 같아 기억을 쓴다. noCache와 clearScanCaches는 새로 잰다.
      fs.writeFileSync(path.join(deep, 'b.bin'), Buffer.alloc(70));
      fs.utimesSync(deep, fixed, fixed);
      assert.equal(measure().reads, 1);
      assert.equal(scanner.measureDir(dir, { noCache: true }).bytes, 170);
      scanner.clearScanCaches();
      const cleared = measure();
      assert.equal(cleared.bytes, 170);
      assert.ok(cleared.reads >= 3, '비운 뒤에는 다시 걷는다');

      // 바로 아래에 파일이 생기면 새로 잰다
      fs.writeFileSync(path.join(dir, 'c.bin'), Buffer.alloc(30));
      const added = measure();
      assert.deepEqual([added.bytes, added.files], [200, 3]);
      assert.ok(added.reads >= 3);
      assert.equal(measure().reads, 1);

      // 바로 아래 파일의 크기나 수정 시각이 바뀌어도 새로 잰다
      fs.writeFileSync(path.join(dir, 'a.bin'), Buffer.alloc(10));
      const resized = measure();
      assert.equal(resized.bytes, 110);
      assert.ok(resized.reads >= 3);
      fs.writeFileSync(path.join(dir, 'a.bin'), Buffer.alloc(10, 1));
      fs.utimesSync(path.join(dir, 'a.bin'), new Date('2026-02-01T00:00:00Z'), new Date('2026-02-01T00:00:00Z'));
      assert.ok(measure().reads >= 3, '같은 크기라도 수정 시각이 바뀌면 다시 걷는다');
    } finally {
      reads.restore();
      scanner.clearScanCaches();
    }
  });

  it('하드링크 집합을 넘기면 파일마다 bigint stat 한 번으로 크기와 ID를 읽어 한 번만 세고, 기억한 결과를 쓰지 않는다', (t) => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-wf-links-'));
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));
    const one = path.join(root, 'one');
    const two = path.join(root, 'two');
    fs.mkdirSync(one);
    fs.mkdirSync(two);
    fs.writeFileSync(path.join(one, 'w.bin'), Buffer.alloc(8192));
    fs.linkSync(path.join(one, 'w.bin'), path.join(two, 'w.bin'));
    fs.writeFileSync(path.join(two, 'own.bin'), Buffer.alloc(100));

    const links = new Set();
    const first = scanner.measureDir(one, { hardlinks: links, skipSet: null });
    assert.deepEqual([first.bytes, first.sharedBytes, first.files], [8192, 0, 1]);
    const second = scanner.measureDir(two, { hardlinks: links, skipSet: null });
    assert.deepEqual([second.bytes, second.sharedBytes, second.files], [100, 8192, 2]);
    const again = scanner.measureDir(one, { hardlinks: links, skipSet: null });
    assert.deepEqual([again.bytes, again.sharedBytes], [0, 8192], '같은 집합이면 이미 센 파일은 공유로 돌린다(기억한 결과를 돌려주지 않는다)');
    const fileRoot = scanner.measureDir(path.join(two, 'w.bin'), { hardlinks: links });
    assert.deepEqual([fileRoot.bytes, fileRoot.sharedBytes, fileRoot.files], [0, 8192, 1], '파일을 뿌리로 줘도 ID로 센다');

    const stats = countCalls('statSync');
    try {
      const fresh = scanner.measureDir(two, { hardlinks: new Set(), skipSet: null });
      assert.deepEqual([fresh.bytes, fresh.sharedBytes, fresh.files], [8292, 0, 2]);
      assert.equal(stats.n, 3, '뿌리 한 번과 파일마다 한 번만 stat한다');
    } finally {
      stats.restore();
    }
  });

  it('코드 참조 색인은 같은 저장소면 다시 쓰고, tools 폴더에 파일이 생기면 새로 만든다', () => {
    const env = makeTempEnv();
    try {
      scanner.clearScanCaches();
      const toolDir = path.join(env.lora, 'tools', 'zz-sample-tool');
      fs.mkdirSync(path.join(toolDir, '.git'), { recursive: true });
      fs.writeFileSync(path.join(toolDir, '.git', 'config'), '[remote "origin"]\nurl = https://github.com/example/zz-sample-tool.git\n');
      const opts = { repoRoot: env.repo, homeDir: env.home, localAppData: env.localAppData, loraRoot: env.lora, ollamaRoot: env.ollama, skipWindowsTasks: true };
      const used = (extra = {}) => scanner.scanAll({ ...opts, ...extra }).snapshot.githubAssets.find((a) => a.id === 'gh:lora-tool:zz-sample-tool').usedInWorkflow;
      assert.equal(used(), false);
      assert.equal(used(), false);
      fs.writeFileSync(path.join(env.repo, 'tools', 'zz-runner.js'), "require('zz-sample-tool');\n");
      assert.equal(used(), true, 'tools 폴더가 바뀌면 색인을 다시 만든다');
      assert.equal(used({ noCache: true }), true);
    } finally {
      scanner.clearScanCaches();
      fs.rmSync(env.root, { recursive: true, force: true });
    }
  });

  it('HTTP 서버는 스냅샷을 gzip으로 보내고 같은 ETag면 304로 끝내며, 거의 동시에 누른 다시 스캔은 한 번만 스캔한다', async () => {
    const env = makeTempEnv();
    let scans = 0;
    const server = cli.createServer({
      repoRoot: env.repo,
      scanOptions: { homeDir: env.home, localAppData: env.localAppData, loraRoot: env.lora, ollamaRoot: env.ollama, skipWindowsTasks: true },
      scan: (options) => { scans += 1; return scanner.scanAll(options); },
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    const call = (method, urlPath, headers = {}) => new Promise((resolve, reject) => {
      const req = http.request({ hostname: '127.0.0.1', port, path: urlPath, method, headers, agent: false }, (res) => {
        const chunks = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
      });
      req.on('error', reject);
      req.end();
    });
    try {
      assert.equal(scans, 1);
      const plain = await call('GET', '/api/snapshot');
      assert.equal(plain.status, 200);
      assert.equal(plain.headers['content-encoding'], undefined);
      assert.match(plain.headers.etag, /^W\/"[0-9a-f]{16}"$/);
      assert.match(plain.headers.vary, /Accept-Encoding/);
      const snapshot = JSON.parse(plain.body.toString('utf8'));
      assert.ok(snapshot.workflows.length > 0);

      const gz = await call('GET', '/api/snapshot', { 'Accept-Encoding': 'gzip, deflate, br' });
      assert.equal(gz.status, 200);
      assert.equal(gz.headers['content-encoding'], 'gzip');
      assert.equal(gz.headers.etag, plain.headers.etag);
      assert.equal(Number(gz.headers['content-length']), gz.body.length);
      assert.ok(gz.body.length < plain.body.length / 2, `압축 ${gz.body.length}바이트, 원본 ${plain.body.length}바이트`);
      assert.deepEqual(JSON.parse(zlib.gunzipSync(gz.body).toString('utf8')), snapshot);
      assert.equal((await call('GET', '/api/snapshot', { 'Accept-Encoding': 'gzip;q=0' })).headers['content-encoding'], undefined, 'q=0이면 압축하지 않는다');

      const same = await call('GET', '/api/snapshot', { 'If-None-Match': plain.headers.etag, 'Accept-Encoding': 'gzip' });
      assert.equal(same.status, 304);
      assert.equal(same.body.length, 0);
      assert.equal(same.headers.etag, plain.headers.etag);
      assert.equal((await call('GET', '/api/snapshot', { 'If-None-Match': 'W/"0000000000000000"' })).status, 200);

      const app = await call('GET', '/board-app.mjs', { 'Accept-Encoding': 'gzip' });
      assert.equal(app.headers['content-encoding'], 'gzip');
      assert.equal(zlib.gunzipSync(app.body).toString('utf8'), fs.readFileSync(path.join(__dirname, '..', 'tools', 'workflow-board', 'board-app.mjs'), 'utf8'));
      assert.equal((await call('GET', '/board-app.mjs', { 'If-None-Match': app.headers.etag })).status, 304);

      const [r1, r2] = await Promise.all([
        call('POST', '/api/rescan', { 'Accept-Encoding': 'gzip' }),
        call('POST', '/api/rescan', { 'Accept-Encoding': 'gzip' }),
      ]);
      assert.deepEqual([r1.status, r2.status], [200, 200]);
      assert.equal(scans, 2, '거의 동시에 온 두 요청은 스캔 한 번을 나눠 받는다');
      assert.equal(r1.headers.etag, r2.headers.etag);
      assert.notEqual(r1.headers.etag, plain.headers.etag, '새 스캔은 새 판이다');
      assert.equal(r1.headers['content-encoding'], 'gzip');
      assert.ok(JSON.parse(zlib.gunzipSync(r1.body).toString('utf8')).workflows.length > 0);
      const after = await call('GET', '/api/snapshot', { 'If-None-Match': plain.headers.etag });
      assert.equal(after.status, 200, '옛 ETag로 물으면 새 판을 받는다');
      assert.equal(after.headers.etag, r1.headers.etag);

      await new Promise((resolve) => setTimeout(resolve, 650));
      assert.equal((await call('POST', '/api/rescan')).status, 200);
      assert.equal(scans, 3, '앞 스캔이 끝나고 잠시 지나면 다시 스캔한다');
    } finally {
      server.close();
      fs.rmSync(env.root, { recursive: true, force: true });
    }
  });

  it('다시 스캔이 실패하면 500으로 알리고 서버와 이전 판은 그대로 남는다', async () => {
    const env = makeTempEnv();
    let fail = false;
    const server = cli.createServer({
      repoRoot: env.repo,
      scanOptions: { homeDir: env.home, localAppData: env.localAppData, loraRoot: env.lora, ollamaRoot: env.ollama, skipWindowsTasks: true },
      scan: (options) => { if (fail) throw new Error('스캔 실패 시험'); return scanner.scanAll(options); },
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    try {
      const before = await fetch(`http://127.0.0.1:${port}/api/snapshot`);
      const etag = before.headers.get('etag');
      await before.arrayBuffer();
      fail = true;
      const failed = await fetch(`http://127.0.0.1:${port}/api/rescan`, { method: 'POST' });
      assert.equal(failed.status, 500);
      assert.match((await failed.json()).error, /스캔 실패 시험/);
      fail = false;
      const still = await fetch(`http://127.0.0.1:${port}/api/snapshot`);
      assert.equal(still.status, 200);
      assert.equal(still.headers.get('etag'), etag);
      await still.arrayBuffer();
      const retried = await fetch(`http://127.0.0.1:${port}/api/rescan`, { method: 'POST' });
      assert.equal(retried.status, 200, '실패한 뒤에는 기다리지 않고 다시 스캔할 수 있다');
      await retried.arrayBuffer();
    } finally {
      server.close();
      fs.rmSync(env.root, { recursive: true, force: true });
    }
  });

  it('runSync는 서버에 같은 판이 있어 저장하지 않으면(reason: same) 0, 더 이른 판이라 거절되면(reason: older) 1로 끝나고 사유를 남긴다', async () => {
    const run = async (result) => {
      const lines = [];
      const warnings = [];
      const code = await cli.runSync({ execute: true }, {
        sync: async () => ({ sent: true, bytes: 10, counts: { workflows: 1, github: 0, huggingface: 0 }, truncated: null, incomplete: false, result }),
        log: (line) => lines.push(line),
        warn: (line) => warnings.push(line),
      });
      return { code, json: JSON.parse(lines[0]), lines, warnings };
    };
    const counts = { workflows: 1, github: 0, huggingface: 0 };
    const same = await run({ stored: false, reason: 'same', syncedAt: '2026-12-02T05:00:00.000Z', counts });
    assert.equal(same.code, 0);
    assert.equal(same.json.저장, false);
    assert.equal(same.json.사유, 'same');
    assert.equal(same.warnings.length, 0, '같은 판은 경고하지 않는다');
    assert.ok(same.lines.some((line) => /같은 판이 이미 있어/.test(line)));

    const older = await run({ stored: false, reason: 'older', syncedAt: '2026-12-02T05:00:00.000Z', counts });
    assert.equal(older.code, 1);
    assert.equal(older.json.사유, 'older');
    assert.match(older.warnings.join('\n'), /저장하지 않았습니다/);

    const unknown = await run({ stored: false, reason: 'busy' });
    assert.equal(unknown.code, 1, '모르는 사유로 저장하지 않은 것도 실패다');
    const stored = await run({ stored: true, syncedAt: '2026-12-02T05:00:00.000Z' });
    assert.equal(stored.code, 0);
    assert.equal(stored.json.사유, null);
  });
});
