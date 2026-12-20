import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import {
  parseArgs, isCarbonAuthored, parseVerdictJson, buildCarbonPrompt, runFinalCheckBypass,
} from '../tools/최종확인카본우회.mjs';

const pass = { verdict: '통과', memo: '마지막 컷까지 내레이션과 자막 시각이 맞는다', defects: [], independentNote: '마지막 음절이 끝난 뒤에 화면이 닫힌다' };
const fail = { ...pass, verdict: '미흡', memo: '끝 3초에 말보다 자막이 한 박자 늦다', defects: ['소리', '26'] };
const now = () => new Date('2026-12-20T03:30:00Z');

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-bypass-test-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const locks = path.join(root, 'locks');
  const flags = ['--폴더', root, '--오늘', '2026-12-20', '--누가', '시험 회차'];
  const cli = [], outputs = [];
  function add(name, extra = {}) {
    const dir = path.join(root, 'synkbrief_' + name);
    fs.mkdirSync(path.join(dir, '게시'), { recursive: true });
    fs.writeFileSync(path.join(dir, '게시/final.mp4'), '시험 영상 ' + name);
    fs.writeFileSync(path.join(dir, '게시/준비.json'), JSON.stringify({
      브랜드: 'synkbrief', 슬롯: '2026-12-20', 상태: '완성', 검사: { 결과: '확인할 것' },
      판: [{ 계정: 'synkbrief-instagram', 파일: '게시/final.mp4' }], ...extra,
    }));
    return dir;
  }
  function runCommand(command, args) {
    if (command === 'python') {
      assert.deepEqual(args.slice(0, 3), ['-I', '-X', 'utf8']);
      assert.equal(path.basename(args[3]), '최종확인묶음.py');
      const video = args[4], out = args[6];
      assert.equal(args[5], '--out');
      assert.equal(path.dirname(out), os.tmpdir());
      assert.ok(path.basename(out).startsWith(`synk-final-carbon-${process.pid}-`));
      outputs.push(out);
      fs.writeFileSync(path.join(out, '독립검수_지시문.md'), '검수 기준\n## 답 형식\n모델 ID부터 적는다');
      fs.writeFileSync(path.join(out, 'report.txt'), '음량 요약');
      if (args.includes('--skip-watch')) {
        assert.deepEqual(args.slice(7), ['--skip-watch', '--skip-stt']);
      } else {
        fs.writeFileSync(path.join(out, 'stt.txt'), '마지막 음절');
        fs.mkdirSync(path.join(out, '직시청'));
        fs.writeFileSync(path.join(out, '직시청/직시청_결과.json'), JSON.stringify({
          watched: true, model: 'gpt-6.3-astra', pass: true, findings: [],
          videoSha256: createHash('sha256').update(fs.readFileSync(video)).digest('hex'),
        }));
      }
      return { status: 0 };
    }
    assert.equal(command, process.execPath);
    assert.equal(path.basename(args[0]), '최종확인.js');
    cli.push(args.slice(1));
    // 판정 기록과 잠금은 기존 CLI를 그대로 쓰고 잠금과 학습 기록은 시험 안에 가둔다.
    return spawnSync(command, args, { encoding: 'utf8', stdio: ['ignore', 'ignore', 'pipe'],
      env: { ...process.env, SYNK_FINAL_LOCK_DIR: locks, SYNK_AGENT_LOOP_V1: 'off' } });
  }
  function execute(extra = [], deps = {}) {
    return runFinalCheckBypass(['--실행', ...flags, ...extra], {
      runCommand, callCarbon: async () => ({ text: JSON.stringify(pass) }), now, ...deps,
    });
  }
  function clean() {
    for (const out of outputs) assert.equal(fs.existsSync(out), false);
    assert.deepEqual(fs.existsSync(locks) ? fs.readdirSync(locks) : [], []);
  }
  return { root, flags, cli, outputs, add, runCommand, execute, clean };
}

test('미리보기 기본값, 실행 옵션, 잘못된 입력과 끄기 스위치', async t => {
  const opts = parseArgs([]);
  assert.equal(opts.max, 2);
  assert.equal(opts.execute, false);
  assert.equal(parseArgs(['--실행', '--json']).execute, true);
  for (const args of [['--미리보기', '--실행'], ['--최대', '0'], ['--최대', '1.2'], ['--오늘', '2026-02-30'], ['--편'], ['--오타']]) {
    assert.throws(() => parseArgs(args));
  }
  const key = 'SYNK_FINAL_CHECK_CARBON_BYPASS';
  const original = process.env[key];
  t.after(() => { if (original === undefined) delete process.env[key]; else process.env[key] = original; });
  process.env[key] = 'off';
  assert.deepEqual(await runFinalCheckBypass(['--실행', '--오타']), { skipped: true, reason: 'disabled' });
});

test('편집과 대본, 카피의 카본 작성 표기만 잡고 독립 검수자는 제외한다', () => {
  for (const prep of [
    { 편집주전: 'Gemini Carbon High' }, { 후반편집자: ['네온', '카본'] },
    { 제작: { 대본작성자: 'gemini-4-carbon' } }, { 카피: { 작성자: 'CARBON' } },
    { 참여: [{ 역할: '후반 편집', 모델: '카본' }] },
  ]) assert.ok(isCarbonAuthored(prep));
  for (const plan of ['- **대본 작성자**: 카본', '| 카피 작성 | Gemini-4-carbon-high |', '후반 편집은 카본', '카본이 대본 작성', '카피 작성자: GPT, 카본']) {
    assert.ok(isCarbonAuthored({}, plan), plan);
  }
  assert.equal(isCarbonAuthored({ 편집주전: '네온', 검수: '카본' }, '대본 작성자: GPT, 검수: 카본\n카본 독립 검수'), false);
  assert.equal(isCarbonAuthored({}, '카피 작성자: GPT (카본 검수)'), false);
});

test('엄격한 판정 JSON만 허용하고 짧은 메모, 빈 근거, 잘못된 흠갈래를 거절한다', () => {
  assert.deepEqual(parseVerdictJson(JSON.stringify(pass)), pass);
  assert.deepEqual(parseVerdictJson(JSON.stringify(fail)), fail);
  for (const raw of ['bad', 'null', '모델 ID\n' + JSON.stringify(pass), ...[
    { ...pass, verdict: '작은흠' }, { ...pass, memo: ' 123456789 ' }, { ...pass, independentNote: ' ' },
    { ...pass, verdict: '작은 흠' }, { ...fail, defects: [] }, { ...fail, defects: [' '] },
    { ...fail, defects: [26] }, { ...fail, defects: ['모름'] }, { ...pass, defects: null },
    { ...pass, error: '판정 불가' }, { ...pass, defects: ['소리'] },
  ].map(item => JSON.stringify(item))]) assert.throws(() => parseVerdictJson(raw));
});

test('독립 판정 요청에서 기존 표 형식을 제거하고 직시청과 받아쓰기를 구분한다', () => {
  const prompt = buildCarbonPrompt({ instructions: '기준\n## 답 형식\n기존 양식', report: '음량', stt: '대사',
    watch: { model: 'astra', pass: true, watched: true, findings: [], private: '불필요한 필드' } });
  for (const word of ['기준', '음량', '대사', 'astra', 'JSON', '작은 흠', 'independentNote']) assert.ok(prompt.includes(word));
  assert.doesNotMatch(prompt, /기존 양식|불필요한 필드/);
});

test('미리보기는 오늘 이후 슬롯을 먼저 보여 주고 잠금이나 파일을 만들지 않는다', async t => {
  const f = fixture(t);
  f.add('지난', { 슬롯: '2026-12-19' });
  f.add('오늘');
  f.add('다음', { 슬롯: '2026-12-21' });
  const files = fs.readdirSync(f.root, { recursive: true });
  const result = await runFinalCheckBypass(f.flags, { runCommand: assert.fail, callCarbon: assert.fail });
  assert.equal(result.preview, true);
  assert.deepEqual(result.results.map(x => x.편), ['synkbrief_오늘', 'synkbrief_다음']);
  assert.deepEqual(fs.readdirSync(f.root, { recursive: true }), files);
});

test('자가 검수를 맡기 전에 막고 선점한 편은 놓지 않는다', async t => {
  const f = fixture(t);
  f.add('가', { 카피작성자: 'Carbon' });
  fs.writeFileSync(path.join(f.add('나'), '기획.md'), '후반 편집 주전: 카본');
  f.add('다');
  const verbs = [];
  const result = await f.execute([], { runCommand: (_, args) => { verbs.push(args[2]); return { status: 1 }; }, callCarbon: assert.fail });
  assert.deepEqual(result.results.map(x => x.status), ['skipped_carbon_self_review', 'skipped_carbon_self_review', 'skipped_locked']);
  assert.deepEqual(verbs, ['맡기']);
});

test('순차 처리와 기본 상한, 카본 high 요청, 통과와 작은 흠의 기록 및 잠금 해제', async t => {
  const f = fixture(t);
  const dirs = ['가', '나', '다'].map(x => f.add(x));
  let calls = 0;
  const result = await f.execute([], { callCarbon: async request => {
    assert.equal(request.model, 'gemini-4-carbon');
    assert.equal(request.thinking, 'high');
    assert.ok(request.웹먼저);
    for (const part of ['검수 기준', '음량 요약', '마지막 음절', 'gpt-6.3-astra']) assert.ok(request.prompt.includes(part));
    return { text: JSON.stringify(calls++ ? { ...fail, verdict: '작은 흠' } : pass) };
  } });
  assert.equal(result.failed, 0, JSON.stringify(result));
  assert.deepEqual(f.cli.map(args => args[1]), ['맡기', '통과', '놓기', '맡기', '작은흠', '놓기']);
  for (const [i, verdict] of ['통과', '작은 흠'].entries()) {
    const record = JSON.parse(fs.readFileSync(path.join(dirs[i], '게시/최종확인.json')));
    assert.equal(record.결과, verdict);
    assert.equal(record.독립검수, 'GPT 6.3 아스트라 직시청 + Gemini 카본 독립 판정(Claude 한도 우회) — ' + pass.independentNote);
    if (i) assert.deepEqual(record.갈래, fail.defects);
    assert.equal(fs.existsSync(path.join(dirs[i], '기획.md')), false);
  }
  assert.equal(fs.existsSync(path.join(dirs[2], '게시/최종확인.json')), false);
  f.clean();
});

test('지정한 편만 시험 응답으로 미흡 처리하고 같은 판의 기획 메모는 한 번만 덧붙인다', async t => {
  const f = fixture(t);
  f.add('다른편');
  const dir = f.add('지정');
  const plan = path.join(dir, '기획.md');
  fs.writeFileSync(plan, '기존 기획');
  const file = path.join(f.root, '응답.json');
  fs.writeFileSync(file, JSON.stringify(fail));
  const flags = ['--편', dir, '--직시청건너뜀', '--응답파일', file];
  for (let i = 0; i < 2; i++) {
    if (i) fs.unlinkSync(path.join(dir, '게시/최종확인.json'));
    const result = await f.execute(flags, { callCarbon: assert.fail, now: () => new Date(+now() + i * 60000) });
    assert.equal(result.total, 1);
    assert.equal(result.results[0].verdict, '미흡', JSON.stringify(result));
  }
  const content = fs.readFileSync(plan, 'utf8');
  assert.match(content, /^기존 기획\n\n## 최종 확인 미흡 2026-12-20 12:30/);
  assert.equal(content.match(/## 최종 확인 미흡/g).length, 1);
  assert.ok(content.includes(fail.memo));
  f.clean();
});

for (const reason of ['묶음 오류', '직시청 누락', '직시청 실패', '영상 불일치', '응답 오류', '카본 호출 실패', '검수 중 영상 교체', '기록 실패']) {
  test(`${reason} 때 판정을 남기지 않고 잠금과 임시 폴더를 정리한다`, async t => {
    const f = fixture(t);
    const dir = f.add('검증');
    let calls = 0;
    const result = await f.execute([], {
      runCommand(command, args) {
        if (reason === '기록 실패' && args[2] === '통과') return { status: 2 };
        const r = f.runCommand(command, args);
        if (command !== 'python') return r;
        const file = path.join(args[6], '직시청/직시청_결과.json');
        if (reason === '묶음 오류') return { status: 2 };
        if (reason === '직시청 누락') fs.unlinkSync(file);
        if (reason === '직시청 실패' || reason === '영상 불일치') {
          const w = JSON.parse(fs.readFileSync(file));
          if (reason === '직시청 실패') w.pass = false;
          else w.videoSha256 = '0'.repeat(64);
          fs.writeFileSync(file, JSON.stringify(w));
        }
        return r;
      },
      callCarbon() {
        calls++;
        if (reason === '응답 오류') return '깨진 응답';
        if (reason === '카본 호출 실패') throw new Error('실패');
        if (reason === '검수 중 영상 교체') fs.appendFileSync(path.join(dir, '게시/final.mp4'), '변경');
        return JSON.stringify(pass);
      },
    });
    assert.equal(result.failed, 1);
    assert.equal(calls, /묶음|직시청|불일치/.test(reason) ? 0 : 1);
    assert.equal(f.outputs.length, 1);
    assert.deepEqual(f.cli.map(args => args[1]), ['맡기', '놓기']);
    assert.equal(fs.existsSync(path.join(dir, '게시/최종확인.json')), false);
    assert.equal(fs.existsSync(path.join(dir, '게시/최종확인_이력.jsonl')), false);
    f.clean();
  });
}

test('묶음을 만드는 동안 카본 작성 사실이 추가되면 구독 호출 전에 중단한다', async t => {
  const f = fixture(t);
  const dir = f.add('작성자변경');
  const result = await f.execute([], {
    runCommand(command, args) {
      const r = f.runCommand(command, args);
      if (command === 'python') fs.writeFileSync(path.join(dir, '기획.md'), '대본 작성자: 카본');
      return r;
    },
    callCarbon: assert.fail,
  });
  assert.equal(result.results[0].status, 'skipped_carbon_self_review');
  assert.deepEqual(f.cli.map(args => args[1]), ['맡기', '놓기']);
  f.clean();
});

test('놓기에서 오류가 나도 원래 오류와 임시 폴더 정리 결과를 보존한다', async t => {
  const f = fixture(t);
  f.add('실패');
  const result = await f.execute([], {
    runCommand(command, args) {
      if (args[2] === '놓기') throw new Error('잠금 해제 실패');
      return f.runCommand(command, args);
    },
    callCarbon: () => '잘못된 JSON',
  });
  assert.equal(result.failed, 1);
  assert.match(result.results[0].error, /JSON/);
  assert.equal(result.results[0].releaseError, '잠금 해제 실패');
  assert.equal(fs.existsSync(f.outputs[0]), false);
});

test('Windows 숨김 예약은 하루 여덟 번 실행하고 시험 옵션은 사용하지 않는다', () => {
  const script = fs.readFileSync(new URL('../tools/최종확인카본우회_예약설치.ps1', import.meta.url), 'utf8');
  assert.match(script, /SYNK SNS 최종확인 카본우회/);
  assert.deepEqual(script.match(/\d\d:45/g), ['00:45', '03:45', '06:45', '09:45', '12:45', '15:45', '18:45', '21:45']);
  assert.match(script, /Resolve-SynkHiddenRunAction .*--실행 --json/);
  assert.doesNotMatch(script, /직시청건너뜀|응답파일/);
  assert.match(script, /if \(\$Remove\)[\s\S]*?if \(\$DryRun\)[\s\S]*?Unregister-ScheduledTask/);
  assert.match(script, /-MultipleInstances IgnoreNew/);
});

test('복합 역할과 여러 열의 작성자만 잡고 검수자는 제외한다', () => {
  for (const text of ['대본/연출: 카본', '카피·기획：카본', '기획/문구 = gemini-4-carbon',
    '| 대본 | 15초 훅 원고 | Gemini 카본 |', '| 1 | 최종 편집 | 자막 | Carbon |',
    '| 작성 | 내용 | 카본 |', '| 원고 | 설명 | 카본 |', '| 후반 | 작업 | gemini-4-carbon |',
    '| 제목 문구 | 표지 | 카본 |', '대본: GPT, 카피: 카본']) {
    assert.equal(isCarbonAuthored({}, text), true, text);
  }
  assert.ok(isCarbonAuthored({ '대본/연출': '카본' }));
  for (const text of ['대본/연출: GPT, 검수자：카본', '| 대본 | GPT | 독립검수 | 카본 |',
    '| 검수자 | 원고 | 카본 |', '카본 대본 독립 검수', '| 검수자 | 15초 훅 원고 | 카본 |', '| 카피 검수자 | 카본 |', '| 카본 | 대본 | GPT |',
    '| 원고 | GPT | 카본 독립 검수 |', '대본 검수자: 카본']) {
    assert.equal(isCarbonAuthored({}, text), false, text);
  }
});

test('같은 행의 검수자 값 뒤에서 새 작성 역할을 판별한다', () => {
  assert.equal(isCarbonAuthored({}, '| 독립 검수 GPT | 후반 편집 | 카본 |'), true);
  for (const role of ['후반 편집', '대본', '카피', '작성', '원고', '후반', '문구']) {
    assert.equal(isCarbonAuthored({}, `| 독립 검수 | GPT | ${role} | Gemini 카본 |`), true, role);
    assert.equal(isCarbonAuthored({}, `| 독립 검수 | Gemini 카본 | ${role} | GPT |`), false, role);
  }
});

test('표의 머리글과 구분선으로 각 본문 행의 작성 열과 검수 열을 구분한다', () => {
  const header = '| **대본** | 편집 | 독립 검수 |\n|:---|:---:|---:|\n';
  const reviewOnly = '| GPT | 네온 | Gemini 카본 |';
  assert.equal(isCarbonAuthored({}, header + reviewOnly), false);
  assert.equal(isCarbonAuthored({}, header + '| Gemini 카본 | 네온 | GPT |'), true);
  assert.equal(isCarbonAuthored({}, header + reviewOnly + '\n| | Carbon | GPT |'), true);
  assert.equal(isCarbonAuthored({}, header + reviewOnly + '\n\n검수 | 원고\n---|---\n카본 | GPT'), false);
  assert.equal(isCarbonAuthored({}, '역할 | 담당\n---|---\n대본 | 카본'), true);
});

test('마케팅 경로에서는 직시청을 하더라도 로컬 응답으로 판정을 기록할 수 없다', async t => {
  const f = fixture(t);
  const dir = f.add('실물');
  const root = path.join(f.root, 'docs/마케팅');
  const moved = path.join(root, path.basename(dir));
  fs.mkdirSync(root, { recursive: true });
  fs.renameSync(dir, moved);
  const file = path.join(f.root, '응답.json');
  fs.writeFileSync(file, JSON.stringify(pass));
  const result = await f.execute(['--폴더', root, '--응답파일', file], { callCarbon: assert.fail });
  assert.equal(result.failed, 1);
  assert.match(result.results[0].error, /응답파일/);
  assert.deepEqual(f.cli, []);
  assert.equal(fs.existsSync(path.join(moved, '게시/최종확인.json')), false);
});

test('격리 시험 폴더에서는 직시청 후 로컬 응답을 사용할 수 있다', async t => {
  const f = fixture(t);
  f.add('시험');
  const file = path.join(f.root, '응답.json');
  fs.writeFileSync(file, JSON.stringify(pass));
  const result = await f.execute(['--응답파일', file], { callCarbon: assert.fail });
  assert.equal(result.results[0].verdict, '통과');
  assert.deepEqual(f.cli.map(args => args[1]), ['맡기', '통과', '놓기']);
  f.clean();
});

test('다른 사본과 하위 시리즈, 연결된 편의 마케팅 경로는 임시 폴더 안에서도 직시청을 생략할 수 없다', async t => {
  for (const sub of ['docs/마케팅', '다른사본/docs/마케팅/시리즈', 'synk/ops/SYNK-appsscript/DOCS/마케팅/시리즈/주간', '연결']) {
    const f = fixture(t);
    const dir = f.add('시험');
    const target = path.join(f.root, sub === '연결' ? 'docs/마케팅' : sub);
    fs.mkdirSync(target, { recursive: true });
    const moved = path.join(target, path.basename(dir));
    fs.renameSync(dir, moved);
    if (sub === '연결') fs.symlinkSync(moved, dir, 'junction');
    const result = await f.execute(['--폴더', sub === '연결' ? f.root : target, '--직시청건너뜀']);
    assert.equal(result.failed, 1, JSON.stringify(result));
    assert.match(result.results[0].error, /직시청건너뜀/);
    assert.deepEqual(f.cli, []);
  }
});

test('시험 폴더 밖에서는 마케팅 경로가 없어도 직시청이 필요하다', async t => {
  const f = fixture(t);
  f.add('시험');
  const tmp = path.join(f.root, '별도임시');
  fs.mkdirSync(tmp);
  t.mock.method(os, 'tmpdir', () => tmp);
  const result = await f.execute(['--직시청건너뜀']);
  assert.equal(result.failed, 1);
  assert.match(result.results[0].error, /직시청건너뜀/);
  assert.deepEqual(f.cli, []);
});

test('예약은 운영 사본에서만 실행하며 사본이 없어도 미리보기는 가능하다', t => {
  const script = path.resolve(import.meta.dirname, '../tools/최종확인카본우회_예약설치.ps1');
  const source = fs.readFileSync(script, 'utf8');
  assert.match(source, /-not \$DryRun -and -not \(Test-SynkHiddenRunRegularFile -Path \$scriptPath\)/);
  assert.doesNotMatch(source, /Split-Path -Parent \$PSScriptRoot/);
  if (process.platform !== 'win32') return;
  const local = fixture(t).root;
  const ps = (...args) => spawnSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', ...args],
    { env: { ...process.env, LOCALAPPDATA: local, SYNK_TEST_SCRIPT: script }, encoding: 'utf8' });
  const preview = ps('-File', script, '-DryRun');
  assert.equal(preview.status, 0, preview.stderr);
  assert.match(preview.stdout, /synk\\ops\\SYNK-appsscript\\tools\\/i);
  assert.match(preview.stdout, /--json/);
  assert.equal(ps('-File', script, '-Remove', '-DryRun').status, 0);
  const register = ps('-Command', '[Console]::OutputEncoding = [Text.Encoding]::UTF8; function Register-ScheduledTask { throw "unexpected registration" }; try { & $env:SYNK_TEST_SCRIPT } catch { Write-Output $_.Exception.Message; exit 1 }');
  assert.equal(register.status, 1);
  assert.match(register.stdout, /운영 사본/);
});
