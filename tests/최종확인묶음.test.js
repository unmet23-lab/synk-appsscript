'use strict';
// 최종 확인 묶음(tools/최종확인묶음.py) — 최종본 하나로 시트 · 1/8초 띠 · 컷 앞뒤 · 끝 3초 · 소리 숫자와 독립 검수 지시문을 만든다(11-15).
// 6초 시험 영상: 0~2초 시험 그림, 2~4초 같은 그림을 잘라 키움, 4~6초 다른 그림. 받아쓰기는 무거워 건너뛴다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');

const tool = path.join(__dirname, '..', 'tools', '최종확인묶음.py');
const py = process.env.SYNK_PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
// CI의 문법 검사 작업에는 ffmpeg · OpenCV가 없다 — 그때는 건너뛴다(tests/최종본검사.test.js와 같은 꼴)
const 파이썬 = spawnSync(py, ['-B', '--version']).status === 0;
const 라이브러리 = spawnSync(py, ['-B', '-I', '-X', 'utf8', '-c', 'import numpy, cv2, PIL'], { encoding: 'utf8' }).status === 0;
const ffmpeg = spawnSync('ffmpeg', ['-version'], { encoding: 'utf8' }).status === 0 && spawnSync('ffprobe', ['-version'], { encoding: 'utf8' }).status === 0;
const 없음 = !(라이브러리 && ffmpeg) && `${라이브러리 ? '' : 'numpy · cv2 · PIL '}${ffmpeg ? '' : 'ffmpeg '}없음`;
// 직시청의 입력, 보고서, 결과 정리는 얼굴 검출 모델과 별도로 확인한다.
const 직시청없음 = !ffmpeg || spawnSync(py, ['-B', '-I', '-c', 'import numpy, PIL']).status !== 0;
const 직시청사유 = 직시청없음 && 'numpy, PIL 또는 ffmpeg 없음';
// 얼굴 모델(YuNet · SFace)이 있는 PC에서만 얼굴 단계까지 돌았는지 본다 — 리눅스 CI에는 모델이 없어 그 단계만 「못 만듦」이다
const 얼굴모델 = ['face_detection_yunet_2023mar.onnx', 'face_recognition_sface_2021dec.onnx']
  .every((f) => fs.existsSync(path.join(os.homedir(), '.rembg', 'models', 'yunet', f)));

test('묶음 자료와 독립 검수 지시문을 만들고, 지시문에는 컷 경계 · 음량 · 기계 검사 걸림 · 채울 칸이 든다', { skip: 없음, timeout: 600000 }, (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), '최종확인묶음-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const video = path.join(dir, 'syn.mp4');
  execFileSync('ffmpeg', ['-v', 'error', '-y',
    '-f', 'lavfi', '-i', 'testsrc2=s=540x960:r=24:d=4', '-f', 'lavfi', '-i', 'cellauto=s=540x960:r=24:rule=110', '-f', 'lavfi', '-i', 'sine=f=440:d=6:sample_rate=48000',
    '-filter_complex', '[0:v]split[a][b];[a]trim=0:2,setpts=PTS-STARTPTS[v1];[b]trim=2:4,setpts=PTS-STARTPTS,crop=iw/1.4:ih/1.4,scale=540:960,setsar=1[v2];'
      + '[1:v]trim=0:2,setpts=PTS-STARTPTS,format=yuv420p,setsar=1[v3];[v1][v2][v3]concat=n=3:v=1:a=0,format=yuv420p[v]',
    '-map', '[v]', '-map', '2:a', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', video]);
  const out = path.join(dir, '묶음');
  // 승인 얼굴 그림도 한글 경로에 둔다 — 11-15까지 cv2.imread가 한글 경로(묶음 폴더 · 편 폴더)를 못 열어 얼굴 단계가 통째로 빠졌다
  const ref = path.join(dir, '승인얼굴.jpg');
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', video, '-frames:v', '1', ref]);
  const r = spawnSync(py, ['-B', '-I', '-X', 'utf8', tool, video, '--out', out, '--skip-stt', '--ref', ref], { encoding: 'utf8', timeout: 600000 });
  // 얼굴 모델이 없는 PC에서는 얼굴 단계만 「못 만듦」(끝 코드 2)이고 나머지는 만든다
  assert.ok([0, 2].includes(r.status), r.stderr);
  const last = JSON.parse(r.stdout.trim().split(/\r?\n/).filter((l) => l.startsWith('{')).pop());
  assert.deepEqual(last.컷, [2, 4]);
  if (얼굴모델) {
    assert.ok(!last.못만듦.some((x) => x.startsWith('얼굴')), `한글 경로에서도 얼굴 단계가 돈다: ${last.못만듦.join(' / ')}`);
    const report = fs.readFileSync(path.join(out, 'report.txt'), 'utf8');
    assert.match(report, /얼굴 \d+개 · 무리 \d+/);
    assert.doesNotMatch(report, /승인 얼굴 그림을 못 읽음/, '한글 경로의 승인 얼굴 그림도 읽는다');
  }
  for (const f of ['sheet_0.jpg', 'm8_00.jpg', 'cuts_0.jpg', 'end.jpg', 'report.txt', '최종본검사.json', '독립검수_지시문.md']) {
    assert.ok(fs.existsSync(path.join(out, f)), `${f}가 있어야 한다`);
  }
  assert.equal(fs.readdirSync(path.join(out, 'z')).length, 3, '컷마다 가운데 한 장');
  const prompt = fs.readFileSync(path.join(out, '독립검수_지시문.md'), 'utf8');
  assert.match(prompt, /경계: 2\.00 4\.00초/);
  assert.match(prompt, /1초 음량 dB/);
  assert.match(prompt, /같은판/, '최종본 검사가 잡은 같은 판이 기계 검사 칸에 든다');
  assert.match(prompt, /\{\{원고/, '부르는 쪽이 채울 칸이 남아 있다');
  assert.match(prompt, /평소 속도로 한 번 볼 때 알아채나/);
  assert.doesNotMatch(prompt, /\{\{\{/);
  // 말 시각 절(11-16 흠 장부 「소리」) — VAD가 있는 PC는 사인파에서 말이 안 잡혔다고, 없는 CI는 못 쟀다고 한 줄을 낸다
  assert.match(prompt, /## 말 시각\(기계가 잰 것/);
  assert.match(prompt, /말이 잡히지 않았다|말 시각을 못 쟀다/);
  // 말 시각이 없으면 지어낸 받아쓰기 줄을 거를 수 없어 대사 줄 크기도 짚지 않는다고 적는다(GPT 검수 GA2)
  if (/말 시각을 못 쟀다/.test(prompt)) assert.match(prompt, /대사 줄 크기도 짚지 않았다/);
  const fc = JSON.parse(fs.readFileSync(path.join(out, '최종본검사.json'), 'utf8'));
  assert.ok(fc.알림.some((n) => n.항목 === '말'), '최종본 검사를 「기본,말」로 불렀다');
});

test('없는 파일은 끝 코드 2와 오류 한 줄', { skip: !파이썬 && 'Python 없음' }, t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'missing-video-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const r = spawnSync(py, ['-B', '-I', '-X', 'utf8', tool, path.join(dir, '없는영상.mp4'), '--out', dir], { encoding: 'utf8', timeout: 60000 });
  assert.equal(r.status, 2, r.stderr);
  assert.ok(JSON.parse(r.stdout).오류);
});

test('MP4 해시를 못 읽으면 비교 요청이 있어도 오류 JSON 한 줄과 종료 2로 끝낸다', { skip: !파이썬 && 'Python 없음' }, t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'final-hash-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const old = path.join(dir, '직시청', '직시청_결과.json');
  fs.mkdirSync(path.dirname(old));
  fs.writeFileSync(old, '지난 결과');
  const r = spawnSync(py, ['-B', '-I', '-X', 'utf8', tool, dir, '--out', dir, '--비교구간', '0~1'], { encoding: 'utf8' });
  assert.equal(r.status, 2, r.stderr);
  assert.match(JSON.parse(r.stdout).오류, /영상을 읽지 못했다/);
  assert.doesNotMatch(r.stderr, /NameError/);
  assert.ok(!fs.existsSync(old));
});

test('아스트라 직시청은 결함과 실행 실패를 구별하고 이번 묶음의 영상과 증거만 받는다', { skip: 직시청사유, timeout: 600000 }, t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'final-watch-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const video = path.join(dir, '검수.mp4'), out = path.join(dir, '묶음');
  const resultFile = path.join(out, '직시청', '직시청_결과.json');
  execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=s=108x192:r=12:d=1',
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', video]);
  const fake = path.join(dir, 'watch.cjs');
  fs.writeFileSync(fake, String.raw`
    const fs = require('node:fs'), path = require('node:path');
    const [mode, video, flag, out, json] = process.argv.slice(2);
    if (flag !== '--밖' || json !== '--json' || path.basename(out) !== '직시청') process.exit(4);
    for (const key of ['SYNK_ASTRA_VIDEO_FAKE', 'SYNK_ASTRA_VIDEO_FAKE_ALLOW', 'SYNK_FINAL_WATCH_CMD',
                       'SYNK_FINAL_WATCH_CMD_ALLOW', 'NODE_TEST_CONTEXT']) {
      if (key in process.env) process.exit(5);
    }
    const file = path.join(out, '직시청_결과.json');
    if (fs.existsSync(file)) process.exit(6);
    if (mode === 'stale') { console.error('이전 결과 없음'); process.exit(1); }
    if (mode === 'timeout') {
      fs.writeFileSync(file, '시청 중');
      require('node:child_process').spawn(process.execPath, ['-e',
        "setTimeout(() => require('fs').writeFileSync(process.argv[1], '손자가 남음'), 2200)", path.join(out, '잔여.txt')],
      { stdio: 'inherit' });
      setTimeout(() => process.exit(7), 5000);
      return;
    }
    const hash = require('node:crypto').createHash('sha256').update(fs.readFileSync(video)).digest('hex');
    const item = { startSec: 0.1, endSec: 0.75, category: 'freeze_morph', severity: 'P1',
      observedEvidence: '손끝이 갑자기 사라짐\r\n##\t근거\u0000끝 ' + '가'.repeat(300) + '잘릴부분' };
    const findings = mode === 'clean' || mode === 'clean-exit-one' ? [] : [item];
    const w = { watched: mode !== 'unwatched', invalidResponse: mode === 'invalid', pass: !findings.length,
      model: mode === 'clean' ? ' ASTRA ' : 'gpt-6.3-astra', findings, videoSha256: mode === 'mismatch' ? '0'.repeat(64) : hash };
    const fields = {
      model: { model: 'gpt-6.3-astra-other' }, nullModel: { model: null },
      pass: { pass: 'false' }, missingPass: { pass: undefined }, contradiction: { pass: true },
      missing: { findings: undefined }, null: { findings: null }, object: { findings: {} }, nonItem: { findings: [null] },
    };
    const bad = {
      nan: { startSec: 'NaN' }, infinite: { endSec: 'Infinity' }, reverse: { startSec: 0.9 },
      bool: { startSec: false }, negative: { startSec: -1 }, over: { endSec: 2.01 },
      category: { category: 'motion' }, severity: { severity: 'P3' }, empty: { observedEvidence: '  \t' },
      number: { observedEvidence: 12 },
    };
    Object.assign(w, fields[mode]);
    Object.assign(item, bad[mode]);
    fs.writeFileSync(file, JSON.stringify(w).replace(/"(NaN|Infinity)"/, '$1'));
    process.exitCode = mode === 'error' ? 2 : mode === 'exit-zero' || mode === 'clean' ? 0 : 1;
  `);
  // 실제 자식과 손자를 띄우되 이 시험에서만 1800초 기다림을 1초로 줄인다.
  const 짧게 = `
import runpy, subprocess, sys
original = subprocess.Popen.communicate
def shortened(self, *args, **kwargs):
    if '--밖' in self.args:
        assert kwargs['timeout'] == 1800
        kwargs['timeout'] = 1
    return original(self, *args, **kwargs)
subprocess.Popen.communicate = shortened
sys.argv = sys.argv[1:]
runpy.run_path(sys.argv[0], run_name='__main__')
`;
  const runWatch = (mode, args = ['--watch'], extra = {}, skipStt = true) => {
    fs.mkdirSync(path.dirname(resultFile), { recursive: true });
    fs.writeFileSync(resultFile, JSON.stringify({ pass: true, watched: true, findings: [] }));
    const prefix = mode === 'timeout' ? ['-c', 짧게] : [];
    const r = spawnSync(py, ['-B', '-I', '-X', 'utf8', ...prefix, tool, video, '--out', out, ...(skipStt ? ['--skip-stt'] : []), ...args], {
      env: { ...process.env, CI: '', SYNK_직시청: '', SYNK_검사이력: '끔', SYNK_말시각: '끔',
        SYNK_FINAL_WATCH_CMD: JSON.stringify([process.execPath, fake, mode]), SYNK_FINAL_WATCH_CMD_ALLOW: '1',
        SYNK_ASTRA_VIDEO_FAKE: '우회금지', SYNK_ASTRA_VIDEO_FAKE_ALLOW: '1', ...extra },
      encoding: 'utf8', timeout: 90000,
    });
    assert.ok([0, 2].includes(r.status), r.stderr);
    const result = JSON.parse(r.stdout.trim().split(/\r?\n/).at(-1));
    const failed = result.못만듦.filter(x => !x.startsWith('얼굴:'));
    if (얼굴모델 && 라이브러리) assert.deepEqual(failed, result.못만듦, r.stderr);
    assert.equal(fs.existsSync(resultFile), result.직시청?.실행 === true, mode);
    return { code: r.status, result, failed, prompt: fs.readFileSync(path.join(out, '독립검수_지시문.md'), 'utf8'),
      report: fs.readFileSync(path.join(out, 'report.txt'), 'utf8') };
  };
  const hit = runWatch('hit');
  assert.deepEqual(hit.failed, []);
  assert.equal(hit.code, hit.result.못만듦.length ? 2 : 0);
  assert.deepEqual(hit.result.직시청, { 실행: true, 통과: false, 결함수: 1, 모델: 'gpt-6.3-astra', 시험대체명령: true });
  assert.match(hit.prompt, /## 자료[^#]*직시청\/직시청_결과\.json — gpt-6\.3-astra \(시험 대체 명령\)/);
  assert.match(hit.prompt, /## 기계 검사가 짚은 것[^#]*0\.10~0\.75초: 아스트라 직시청\(freeze_morph · P1\) — 손끝이 갑자기 사라짐 ## 근거 끝/);
  assert.equal(hit.prompt.match(/freeze_morph · P1\) — (.*)/)[1].length, 240);
  assert.doesNotMatch(hit.prompt, /잘릴부분|\u0000/);
  assert.match(hit.report, /아스트라 직시청: 결함 1건/);
  for (const mode of ['timeout', 'stale', 'error', 'mismatch', 'invalid', 'unwatched', 'model', 'nullModel', 'pass', 'missingPass',
    'contradiction', 'missing', 'null', 'object', 'nonItem', 'nan', 'infinite', 'reverse', 'bool', 'negative', 'over',
    'category', 'severity', 'empty', 'number', 'exit-zero', 'clean-exit-one']) {
    const x = runWatch(mode);
    assert.equal(x.code, 2, mode);
    assert.equal(x.failed.length, 1, mode);
    assert.match(x.failed[0], /^아스트라 직시청:/);
    assert.doesNotMatch(x.failed[0], /종료 [456]/);
    if (mode === 'mismatch') assert.match(x.failed[0], /SHA-256/);
    if (mode === 'error') assert.match(x.failed[0], /종료 2/);
    if (mode === 'timeout') assert.match(x.failed[0], /직시청 시간 초과\(1800초\)/);
    if (mode === 'stale') assert.match(x.failed[0], /이전 결과 없음/);
    if (mode === 'exit-zero' || mode === 'clean-exit-one') assert.match(x.failed[0], /종료 코드/);
    assert.equal(x.result.직시청, undefined);
    assert.doesNotMatch(x.prompt, /직시청_결과|손끝이 갑자기/);
  }
  assert.ok(!fs.existsSync(path.join(out, '직시청', '잔여.txt')), '시간 초과 때 손자도 종료한다');
  const clean = runWatch('clean', [], { SYNK_FINAL_WATCH_CMD_ALLOW: '' });
  assert.deepEqual(clean.failed, []);
  assert.deepEqual(clean.result.직시청, { 실행: true, 통과: true, 결함수: 0, 모델: 'ASTRA', 시험대체명령: true });
  assert.match(clean.prompt, /직시청_결과\.json — ASTRA \(시험 대체 명령\)/);
  assert.doesNotMatch(clean.prompt.split('## 기계 검사가 짚은 것')[1], /아스트라 직시청/);
  for (const x of [runWatch('error', ['--watch', '--skip-watch']), runWatch('error', ['--watch'], { SYNK_직시청: '끔' })]) {
    assert.equal(x.code, 2);
    assert.equal(x.failed.length, 1);
    assert.match(x.failed[0], /--watch와 직시청 끄기 설정이 충돌합니다/);
    assert.equal(x.result.직시청, undefined);
  }
  const 허용없음 = { NODE_TEST_CONTEXT: '', SYNK_FINAL_WATCH_CMD_ALLOW: '' };
  for (const [사유, args, env, skipStt] of [
    ['--skip-watch', ['--skip-watch'], {}], ['SYNK_직시청=끔', [], { SYNK_직시청: '끔' }],
    ['--skip-stt', [], 허용없음], ['CI', [], { ...허용없음, CI: '1' }, false],
    ['NODE_TEST_CONTEXT', [], { SYNK_FINAL_WATCH_CMD: '' }, false],
  ]) {
    const x = runWatch('error', args, env, skipStt);
    assert.deepEqual(x.failed, [], 사유);
    assert.deepEqual(x.result.직시청, { 실행: false, 사유 });
    assert.ok(x.report.includes('아스트라 직시청: 건너뜀(' + 사유 + ')'));
    assert.doesNotMatch(x.prompt, /직시청_결과/);
  }
});

test('허용되지 않은 대체 명령은 무시하고 실제 아스트라 관문의 통과와 결함 결과를 검증한다',
  { skip: (!파이썬 || !ffmpeg) && 'Python 또는 ffmpeg 없음', timeout: 120000 }, async t => {
    const { CATEGORIES, SEVERITIES } = await import('../tools/영상직시청관문.mjs');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'watch-contract-'));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    const video = path.join(dir, '검수.mp4');
    execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=s=108x192:r=12:d=1',
      '-c:v', 'libx264', '-pix_fmt', 'yuv420p', video], { stdio: ['ignore', 'ignore', 'pipe'] });

    // 묶음은 가져오는 즉시 시트와 받아쓰기까지 만든다. 영상 라이브러리 없이 직시청 함수와 설정만 그대로 실행한다.
    const 검증 = `
import ast, hashlib, json, math, os, re, signal, subprocess, sys
from types import SimpleNamespace
from unittest.mock import patch
tool, MP4, watch_dir, fixture = sys.argv[1:]
HERE = os.path.dirname(tool)
DUR = 1
a = SimpleNamespace(skip_watch=False, watch=False, skip_stt=False)
with open(tool, encoding='utf-8') as f:
    tree = ast.parse(f.read())
functions = {'watch_skip_reason', 'run_watch', 'video_hash', 'watch_evidence', 'validate_watch'}
settings = {'fake_cmd', 'fake_allowed', 'watch_disabled'}
tree.body = [n for n in tree.body if (isinstance(n, ast.FunctionDef) and n.name in functions)
             or (isinstance(n, ast.Assign) and getattr(n.targets[0], 'id', '') in settings)]
exec(compile(tree, tool, 'exec'))
assert watch_skip_reason() is None
a.skip_stt = True
assert watch_skip_reason() == '--skip-stt'
a.skip_stt = False
bundle_start_hash = video_hash()
# 모션색 계측은 별도 시험에서 다룬다. 같은 영상의 해시로 준비해서 여기서는 NumPy가 필요 없다.
motion = os.path.join(watch_dir, '모션색.json')
with open(motion, 'w', encoding='utf-8') as f:
    json.dump(dict(videoSha256=bundle_start_hash, durationSec=DUR, hasAudio=False, summary=dict(focusWindows=[])), f)
popen = subprocess.Popen
def with_fixture(cmd, **kwargs):
    assert cmd == ['node', os.path.join(HERE, '영상직시청관문.mjs'), MP4, '--모델', 'astra', '--밖', watch_dir, '--json']
    kwargs['env'].update(SYNK_ASTRA_VIDEO_FAKE=fixture, SYNK_ASTRA_VIDEO_FAKE_ALLOW='1')
    return popen([*cmd, '--모션색', motion], **kwargs)
with patch.object(subprocess, 'Popen', with_fixture):
    code, error = run_watch()
assert code in (0, 1), (code, error)
with open(os.path.join(watch_dir, '직시청_결과.json'), encoding='utf-8') as f:
    validate_watch(json.load(f), code)
print(code)
`;
    const 결함들 = CATEGORIES.flatMap(category => SEVERITIES.map(severity => ({
      startSec: 0.1, endSec: 0.75, cutId: '', category, severity, observedEvidence: '손끝이 한순간 사라진다',
    })));
    for (const findings of [[], 결함들]) {
      const out = path.join(dir, findings.length ? '결함' : '통과');
      fs.mkdirSync(out);
      const r = spawnSync(py, ['-B', '-I', '-X', 'utf8', '-c', 검증, tool, video, out, require.resolve('./fixtures/astra-codex.cjs')], {
        env: { ...process.env, CI: '', NODE_TEST_CONTEXT: '', SYNK_직시청: '', SYNK_FINAL_WATCH_CMD_ALLOW: '',
          SYNK_FINAL_WATCH_CMD: '허용되지 않은 명령', ASTRA_TEST_REPLY: JSON.stringify({ findings }), ASTRA_TEST_LOG: '' },
        stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8', timeout: 55000,
      });
      assert.equal(r.status, 0, r.stderr);
      assert.equal(r.stdout.trim(), findings.length ? '1' : '0');
      const result = JSON.parse(fs.readFileSync(path.join(out, '직시청_결과.json'), 'utf8'));
      assert.equal(result.model, 'gpt-6.3-astra');
      assert.equal(result.pass, !findings.length);
      assert.deepEqual(result.findings, findings);
    }
  });
