import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawnSync } from 'node:child_process';
import { main, root, readJson, validatePair } from '../tools/책자동화/주간업데이트초안.mjs';
import manual from '../experiences/synk-ai-manual/src/manual.js';

function put(file, content) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, typeof content === 'string' ? content : JSON.stringify(content));
  return file;
}

function setup(t) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'weekly-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const repo = path.join(tmp, 'repo'), dir = path.join(tmp, 'drafts');
  const files = {}, pair = {};
  const week = '2030-01-07';
  for (const lang of ['ko', 'en']) {
    const relative = 'experiences/synk-ai-manual/src/data/patchnotes' + (lang === 'ko' ? '' : '.en') + '.json';
    const data = readJson(path.join(root, relative));
    files[lang] = put(path.join(repo, relative), data);
    pair[lang] = { ...data.weeks[0], week, published: week };
  }
  const reply = put(path.join(tmp, 'reply.json'), pair);
  const deps = { repo, now: Date.parse('2030-01-06T13:00Z'), ask: assert.fail, runner: assert.fail };
  const draft = ['초안', '--출력', dir, '--답', reply, '--실행'];
  const apply = ['적용', dir, '--실행'];
  return { tmp, repo, dir, files, pair, week, deps, draft, apply };
}

test('일요일 밤에는 다음 월요일 전 7일의 공개 가능한 요약만 모은다', async t => {
  const { repo, dir, tmp, week, deps, pair } = setup(t);
  put(path.join(repo, 'docs/_ops/트랙.md'), [
    '- 2029-12-30 Blender 오류 수정', '- 2029-12-31 Codex CLI 오류 수정 홍길동 a@example.invalid /home/test/file',
    '- 2030-01-07 Canva 기능 출시', '- 2030-01-03 Claude 미확인 루머 기능 추가',
  ].join('\n'));
  put(path.join(repo, 'docs/_ops/보관/트랙_기다림.md'), '# 트랙, 기다리는 일\n- 2030-01-04 Windows 예약 복구');
  put(path.join(repo, 'docs/_ops/결정.md'), '| 2030-01-02 | 확정 | GitHub 지원 추가 | 내부 기록 |');
  put(path.join(repo, '.tmp/라디오소재/2030-01-03/서버_1.json'), { answer: { cards: [{ title: 'ChatGPT 검색 기능 추가' }] } });
  put(path.join(repo, '.tmp/수요스캔/2030-01-01/도구인기.md'), '## 통과 위 1개\n| 1 | GitHub | Python |\n## 떨어진 것\nCanva');
  const watch = put(path.join(tmp, 'latest.md'), '# 2030-01-06\nGemini 한도 변경 C:\\Users\\dummy 010-0000-0000\nAI token=hidden');
  const report = await main(['모으기', '--출력', dir, '--도구감시', watch], deps);
  assert.equal(report.week, week);
  const data = readJson(path.join(dir, 'sources.json'));
  assert.equal(data.from, '2029-12-31');
  assert.equal(data.to, '2030-01-06');
  assert.deepEqual(new Set(data.items.map(x => x.source)), new Set(['트랙', '트랙_기다림', '결정', '라디오소재', '도구인기', '도구감시']));
  for (const name of ['sources.md', 'sources.json']) {
    const text = fs.readFileSync(path.join(dir, name), 'utf8');
    assert.match(text, /Codex/);
    assert.match(text, /Gemini/);
    assert.match(text, /Windows/);
    assert.doesNotMatch(text, /Blender|Canva|Claude|홍길동|@|home|Users|dummy|010-|hidden/);
  }
  const result = await main(['초안', '--원천', path.join(dir, 'sources.json'), '--출력', dir, '--실행'],
    { ...deps, ask: prompt => { assert.match(prompt, /Codex/); return pair; } });
  assert.equal(result.executed, true);
});

test('초안 미리보기는 쓰기와 AI 호출 없이 중복, 프롬프트와 계획을 표시한다', async t => {
  const { dir, files, deps } = setup(t);
  const week = readJson(files.ko).weeks[0].week;
  const plan = await main(['초안', '--주', week, '--출력', dir], deps);
  assert.ok(plan.changes.every(x => x.duplicate));
  assert.match(plan.prompt, /"waste"/);
  assert.equal(fs.existsSync(dir), false);
  await assert.rejects(main(['초안', '--주', week, '--출력', dir, '--실행'], deps), /이미/);
  await assert.rejects(main(['초안', '--출력', dir, '--실행', '--미리보기'], deps));
  await assert.rejects(main(['모으기', '--주', '2030-02-30', '--출력', dir], deps));
  assert.equal(fs.existsSync(dir), false);
});

test('한영 필수 키, 날짜, 문구, 판결, 요약과 수정일을 모두 검사한다', t => {
  const { pair, week } = setup(t);
  for (const change of [
    x => delete x.en, x => delete x.ko.waste.why, x => x.en.wasteAlert = {}, x => x.ko.recipe.extra = 'x',
    x => x.en.week = '2030-01-14', x => x.ko.published = '2030-01-01', x => x.en.verdict.light = 'stop',
    x => x.ko.recipe.prompt = ' ', x => x.en.summary.pop(), x => x.ko.summary[0] = 'TODO',
    x => x.en.verdict.body = 'Guaranteed results', x => x.ko.waste.why = '100% 성공', x => x.en.summary[1] = 'a@example.invalid',
    x => x.ko.revised = { date: '2030-01-06', note: '설명' },
  ]) {
    const modified = structuredClone(pair);
    change(modified);
    assert.throws(() => validatePair(modified, week), String(change));
  }
  pair.ko.revised = { date: week, note: '설명' };
  validatePair(pair, week);
});

test('답 파일로 네 파일만 저장하고 적용 전 재검증, 순차 빌드, 중복 방지를 거친다', async t => {
  const { draft, apply, deps, dir, files, week, pair } = setup(t);
  const before = readJson(files.ko);
  await main(draft, deps);
  assert.deepEqual(fs.readdirSync(dir).sort(), ['checklist.json', 'draft.en.json', 'draft.ko.json', 'preview.md']);
  assert.deepEqual(readJson(files.ko), before);
  assert.equal((await main(['적용', dir], deps)).applied, false);
  const english = path.join(dir, 'draft.en.json');
  put(english, { ...pair.en, summary: [] });
  await assert.rejects(main(apply, deps), /summary/);
  assert.deepEqual(readJson(files.ko), before);
  put(english, pair.en);
  const commands = [];
  const report = await main(apply, { ...deps, runner: (script, args, cwd) => {
    assert.equal(cwd, deps.repo);
    commands.push([script, ...args]);
    for (const file of Object.values(files)) {
      const data = readJson(file);
      assert.equal(data.weeks[0].week, week);
      assert.deepEqual(manual.validatePatchnotes(data), []);
    }
  } });
  assert.equal(report.built, true);
  assert.deepEqual(commands, [['desktop/tools/sync-book-assets.cjs', '--build'], ['experiences/synk-ai-manual/build.mjs']]);
  assert.equal((await main(apply, deps)).applied, false);
  assert.deepEqual(readJson(files.ko), { ...before, weeks: [pair.ko, ...before.weeks] });
});

test('빌드 실패 때 두 원본 복구, 건너뜀과 한쪽만 중복된 경우', async t => {
  const { draft, apply, deps, files } = setup(t);
  await main(draft, deps);
  const original = Object.values(files).map(f => fs.readFileSync(f));
  await assert.rejects(main(apply, { ...deps, runner: script => { if (script.includes('manual')) throw Error(); } }), /빌드 실패/);
  assert.deepEqual(Object.values(files).map(f => fs.readFileSync(f)), original);
  assert.equal((await main([...apply, '--빌드건너뜀'], deps)).applied, true);
  fs.writeFileSync(files.en, original[1]);
  await assert.rejects(main(apply, deps), /한쪽/);
  assert.deepEqual(fs.readFileSync(files.en), original[1]);
});

test('저장소 내부 출력과 저장소로 우회하는 경로를 거부한다', async t => {
  const { repo, tmp, deps } = setup(t);
  const alias = path.join(tmp, 'alias');
  fs.symlinkSync(repo, alias, 'junction');
  for (const dir of [repo, alias]) await assert.rejects(main(['모으기', '--출력', path.join(dir, 'blocked')], deps), /저장소/);
  assert.equal(fs.existsSync(path.join(repo, 'blocked')), false);
});

test('예약은 초안만 실행하며 미리보기는 설치나 제거 전에 끝난다', () => {
  const script = path.join(root, 'tools/책자동화/예약설치.ps1');
  const source = fs.readFileSync(script, 'utf8');
  assert.match(source, /-Weekly -DaysOfWeek Sunday -At '22:00'/);
  assert.match(source, /-RepetitionInterval \(New-TimeSpan -Hours 1\)/);
  assert.match(source, /Resolve-SynkHiddenRunAction/);
  assert.doesNotMatch(source, /적용|공개\.js/);
  if (process.platform === 'win32') {
    for (const more of [[], ['-Remove']]) {
      const result = spawnSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script, '-DryRun', ...more]);
      assert.equal(result.status, 0);
    }
  }
});

test('격리된 예약 CLI가 자동 수집하고 카본만 호출한 뒤 승인 적용에서만 두 빌드를 실행한다', t => {
  const { tmp, repo, files, pair, week } = setup(t);
  const cli = 'tools/책자동화/주간업데이트초안.mjs';
  for (const file of [cli, 'tools/lib/공용작업본.js', 'tools/lib/트랙파일.js']) {
    put(path.join(repo, file), fs.readFileSync(path.join(root, file), 'utf8'));
  }
  put(path.join(repo, 'docs/_ops/트랙.md'), '- 2030-01-05 Codex CLI 변경 확인');
  put(path.join(repo, 'tools/lib/제미나이구독호출.js'), [
    'exports.부르기 = async ({model, thinking, prompt}) => {',
    "if (model !== 'gemini-4-carbon' || thinking !== 'high' || !prompt.includes('Codex')) throw Error();",
    'return { text: ' + JSON.stringify(JSON.stringify(pair)) + ' }; }',
  ].join('\n'));
  const marker = path.join(tmp, 'build.txt');
  put(path.join(repo, 'desktop/tools/sync-book-assets.cjs'),
    "require('node:fs').writeFileSync(" + JSON.stringify(marker) + ",process.argv[2]); console.log('sync');");
  put(path.join(repo, 'experiences/synk-ai-manual/build.mjs'),
    "import fs from 'node:fs'; fs.appendFileSync(" + JSON.stringify(marker) + ",' web'); console.log('build');");
  const run = (...args) => {
    const file = path.join(tmp, 'result.txt');
    const fd = fs.openSync(file, 'w');
    try {
      const p = spawnSync(process.execPath, [cli, ...args, '--json'], {
        cwd: repo, env: { ...process.env, LOCALAPPDATA: tmp }, stdio: ['ignore', fd, 'ignore'],
      });
      assert.equal(p.status, 0);
    } finally { fs.closeSync(fd); }
    return readJson(file);
  };
  const plan = run('초안', '--주', week, '--실행');
  assert.equal(plan.dir, path.join(tmp, 'synk/book-weekly-drafts', week));
  assert.equal(readJson(path.join(plan.dir, 'sources.json')).items.length, 1);
  assert.equal(fs.existsSync(marker), false);
  assert.notEqual(readJson(files.ko).weeks[0].week, week);
  assert.equal(run('적용', plan.dir, '--실행').built, true);
  assert.equal(fs.readFileSync(marker, 'utf8'), '--build web');
  assert.equal(readJson(files.en).weeks[0].week, week);
});
