// 0토큰 광학 흐름 · 색 연속성 계측기(tools/모션색연속성.js → tools/lib/모션색연속성관문.py) 시험.
// 실제 ffmpeg로 초경량 합성 MP4 넷을 만들어 잰다. cv2가 없는 리눅스에서도 numpy 블록 매칭으로 같은 시험이 돈다(건너뛰기 없음).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { analyzeMotionColor, maskString, parseArgs, SCRIPT } = require('../tools/모션색연속성.js');
const PY = process.env.SYNK_PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
const CLI = path.join(path.dirname(SCRIPT), '..', '모션색연속성.js');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-motion-color-'));
process.on('exit', () => { try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* 남아도 무해 */ } });
const userName = path.basename(os.homedir());

function ff(args) { execFileSync('ffmpeg', ['-v', 'error', '-nostdin', '-y', ...args], { stdio: ['ignore', 'ignore', 'pipe'] }); }
// libx264가 없는 ffmpeg(일부 리눅스 일꾼)에서는 내장 mpeg4로 내린다. SYNK_TEST_FORCE_MPEG4=1이면 그 길을 강제한다.
const hasX264 = process.env.SYNK_TEST_FORCE_MPEG4 !== '1'
  && /libx264/.test(execFileSync('ffmpeg', ['-v', 'error', '-hide_banner', '-encoders'], { encoding: 'utf8' }));
const ENC = hasX264 ? ['-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '12'] : ['-c:v', 'mpeg4', '-q:v', '2'];

// 결정론적 무늬(가로 세로 6px 칸 랜덤 블록) — 블록 매칭 · Farneback이 잡을 결이 있다.
const tex = path.join(dir, 'tex.png');
ff(['-f', 'lavfi', '-i', 'nullsrc=s=16x16,geq=lum=random(1)*255:cb=128:cr=128', '-frames:v', '1', '-vf', 'scale=96:96:flags=neighbor', tex]);

function moving(name, xExpr, extraVf = '') {
  const out = path.join(dir, name);
  ff(['-f', 'lavfi', '-i', 'color=c=0x606060:s=320x180:d=3:r=24', '-loop', '1', '-i', tex,
    '-filter_complex', `[0][1]overlay=x='${xExpr}':y=42:shortest=1${extraVf ? `,${extraVf}` : ''},format=yuv420p`,
    '-t', '3', ...ENC, out]);
  return out;
}

const smooth = moving('smooth.mp4', '20+t*60');
const reversal = moving('reversal.mp4', 'if(lt(t,1.5),20+t*90,20+135-(t-1.5)*90)');
const flicker = moving('flicker.mp4', '100', "drawbox=x=0:y=0:w=iw:h=ih:color=white:t=fill:enable='eq(n,36)'");
const colorCut = path.join(dir, 'colorcut.mp4');
ff(['-f', 'lavfi', '-i', 'color=c=0x102040:s=320x180:d=1.5:r=24', '-f', 'lavfi', '-i', 'color=c=0xFF9933:s=320x180:d=1.5:r=24',
  '-filter_complex', '[0][1]concat=n=2:v=1:a=0,format=yuv420p', ...ENC, colorCut]);

function noPrivate(obj) {
  const s = JSON.stringify(obj);
  assert.ok(!s.includes(userName), '출력 JSON에 사용자 이름이 보인다');
  assert.ok(!/[A-Za-z]:[\\/]+Users[\\/]/i.test(s) && !/\/(home|Users)\//.test(s), '출력 JSON에 홈 경로가 보인다');
}

test('정상 매끄러운 이동은 통과하고 의심이 없다', async () => {
  const r = await analyzeMotionColor(smooth);
  assert.equal(r.schema, 'synk-motion-color-gate/v1');
  assert.equal(r.video, 'smooth.mp4');
  assert.deepEqual([r.suspectMotion, r.suspectFlicker, r.suspectColorJumps], [[], [], []], JSON.stringify(r.summary));
  assert.equal(r.summary.pass, true);
  assert.deepEqual(r.summary.focusWindows, []);
  noPrivate(r);
});

test('한 컷 안의 180도 이동 급반전은 direction_reversal로 잡힌다', async () => {
  const r = await analyzeMotionColor(reversal);
  const hit = r.suspectMotion.find((m) => m.type === 'direction_reversal');
  assert.ok(hit, JSON.stringify(r.suspectMotion));
  assert.ok(hit.startSec <= 1.6 && hit.endSec >= 1.4, `반전 구간이 1.5초를 덮어야 한다: ${hit.startSec}–${hit.endSec}`);
  assert.ok(hit.metric.beforeDx > 0 && hit.metric.afterDx < 0);
  assert.equal(r.summary.pass, false);
  assert.ok(r.summary.focusWindows.some((w) => w.startSec <= 1.5 && w.endSec >= 1.5 && /direction_reversal/.test(w.reason)));
});

test('컷 내부 1프레임 백색 플리커는 flicker_spike로 잡히고 컷으로 세지 않는다', async () => {
  const r = await analyzeMotionColor(flicker);
  assert.equal(r.suspectFlicker.length, 1, JSON.stringify(r.suspectFlicker));
  const f = r.suspectFlicker[0];
  assert.equal(f.type, 'flicker_spike');
  assert.equal(f.metric.frames, 1);
  assert.ok(Math.abs(f.startSec - 1.5) < 0.1, `플리커 시각 ${f.startSec}`);
  assert.ok(f.metric.lumaDelta > 0.3);
  assert.equal(r.cuts.length, 1, '플리커를 컷 경계로 세면 안 된다');
  assert.deepEqual(r.suspectColorJumps, []);
});

test('어두운 파랑 → 밝은 주황 컷 경계는 suspectColorJumps로 잡히고 색경계_비교.jpg를 남긴다', async () => {
  const out = path.join(dir, 'colorcut-out');
  const r = await analyzeMotionColor(colorCut, { outDir: out });
  assert.equal(r.cuts.length, 2);
  assert.equal(r.suspectColorJumps.length, 1, JSON.stringify(r.suspectColorJumps));
  const j = r.suspectColorJumps[0];
  assert.ok(Math.abs(j.boundarySec - 1.5) < 0.1);
  assert.ok(j.lumaDelta >= 0.2 && j.tempShift >= 0.2, JSON.stringify(j));
  assert.equal(j.severity, 'P1');
  assert.deepEqual(r.suspectFlicker, []);
  assert.equal(r.comparisonImage, '색경계_비교.jpg');
  const jpg = fs.readFileSync(path.join(out, '색경계_비교.jpg'));
  assert.ok(jpg.length > 200 && jpg[0] === 0xff && jpg[1] === 0xd8, 'JPEG가 아니다');
  const saved = JSON.parse(fs.readFileSync(path.join(out, '결과.json'), 'utf8'));
  assert.equal(saved.summary.colorJumpCount, 1);
  noPrivate(saved);
  // 임시 파일에 쓴 뒤 원자 교체 — 임시 파일이 남지 않는다
  assert.deepEqual(fs.readdirSync(out).sort(), ['결과.json', '색경계_비교.jpg']);
});

// ── 교차 검수 video-p123-20261207 지적 반영 ──
const shortCut = path.join(dir, 'shortcut.mp4');
ff(['-f', 'lavfi', '-i', 'color=c=0x404040:s=320x180:d=1:r=24', '-f', 'lavfi', '-i', 'color=c=white:s=320x180:d=1:r=24',
  '-f', 'lavfi', '-i', 'color=c=0x404040:s=320x180:d=1:r=24',
  '-filter_complex', '[1]trim=end_frame=1,setpts=PTS-STARTPTS[b];[0][b][2]concat=n=3:v=1:a=0,format=yuv420p', ...ENC, shortCut]);
const flicker60 = path.join(dir, 'flicker60.mp4');
ff(['-f', 'lavfi', '-i', 'color=c=0x606060:s=320x180:d=3:r=60', '-loop', '1', '-i', tex,
  '-filter_complex', "[0][1]overlay=x=100:y=42:shortest=1,drawbox=x=0:y=0:w=iw:h=ih:color=white:t=fill:enable='eq(n,91)',format=yuv420p",
  '-t', '3', ...ENC, flicker60]);
function cutTable(name, rows) { const f = path.join(dir, name); fs.writeFileSync(f, JSON.stringify(rows)); return f; }

test('컷표의 1프레임 명시 컷은 플리커로 사라지지 않고 컷 · 색 경계 양쪽에 남는다(GA4 · GA2)', async () => {
  const auto = await analyzeMotionColor(shortCut);
  assert.equal(auto.suspectFlicker.length, 1, '컷표 없이는 1프레임 흰 화면이 플리커로 보인다');
  const r = await analyzeMotionColor(shortCut, { cutTable: cutTable('short.json', [{ id: 'A', startSec: 0 }, { id: 'B', startSec: 1 }, { id: 'C', startSec: 1 + 1 / 24 }]) });
  assert.deepEqual(r.cuts.map((c) => c.id), ['A', 'B', 'C']);
  const b = r.cuts[1];
  assert.ok(b.endSec > b.startSec && b.endSec - b.startSec < 0.05, `B는 1프레임 컷: ${b.startSec}–${b.endSec}`);
  assert.deepEqual(r.suspectFlicker, [], JSON.stringify(r.suspectFlicker));
  assert.deepEqual(r.suspectColorJumps.map((j) => `${j.fromCut}>${j.toCut}`), ['A>B', 'B>C']);
});

test('가까운 · 겹친 컷표 경계도 프레임이 엄격히 늘어 0프레임 컷이 생기지 않는다(GA2)', async () => {
  const r = await analyzeMotionColor(smooth, { cutTable: cutTable('dup.json', { seq: [['a', 0], ['b', 1.0], ['c', 1.0], ['d', 1.01], ['e', 2.0]] }) });
  assert.deepEqual(r.cuts.map((c) => c.id), ['a', 'b', 'c', 'd', 'e']);
  for (const c of r.cuts) assert.ok(c.endSec > c.startSec, `0프레임 컷: ${JSON.stringify(c)}`);
  for (let i = 1; i < r.cuts.length; i++) assert.ok(r.cuts[i].startSec > r.cuts[i - 1].startSec);
});

test('컷표 행에 시작 시각이 없거나 숫자가 아니면 조용히 버리지 않고 계측 실패다(GA3)', async () => {
  await assert.rejects(analyzeMotionColor(smooth, { cutTable: cutTable('miss.json', [{ id: 'A', startSec: 0 }, { id: 'B' }]) }), /모션색 계측 실패 — .*시작 시각이 없거나 숫자가 아니다/);
  await assert.rejects(analyzeMotionColor(smooth, { cutTable: cutTable('nan.json', [{ id: 'A', startSec: 0 }, { id: 'B', startSec: 'abc' }]) }), /숫자가 아니다/);
  await assert.rejects(analyzeMotionColor(smooth, { cutTable: cutTable('seqbad.json', { seq: [['a', 0], ['b']] }) }), /seq\[1\] 행 모양/);
});

test('60fps 원본의 1프레임 플리커를 30fps로 솎아 놓치지 않는다(GA5)', async () => {
  const r = await analyzeMotionColor(flicker60);
  assert.equal(r.flickerFps, 60);
  assert.ok(r.fps < 10, `움직임만 약 8fps로 솎는다: ${r.fps}`);
  assert.equal(r.suspectFlicker.length, 1, JSON.stringify(r.suspectFlicker));
  assert.ok(Math.abs(r.suspectFlicker[0].startSec - 91 / 60) < 0.05);
});

const harness = String.raw`
import importlib.util, io, sys
spec = importlib.util.spec_from_file_location("mc", sys.argv[1])
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)
if sys.argv[2] == "partial":
    class P:
        def __init__(self, *a, **k):
            self.stdout = io.BytesIO(bytes(16 * 16 * 3 * 3))
            self.stderr = io.BytesIO(b"decode error near frame 3")
            self.returncode = None
        def wait(self, *a):
            self.returncode = 1
            return 1
        def kill(self):
            pass
    m.subprocess.Popen = P
    m.read_frames("x.mp4", 24.0, 16, 16)
    print("PASSED-THROUGH")
else:
    def boom(*a, **k):
        raise RuntimeError("unexpected")
    m.analyze = boom
    sys.exit(m.entry([sys.argv[3]]))
`;

test('ffmpeg가 실패 코드로 끝나면 일부 프레임을 읽었어도 종료 2, 처리되지 않은 예외도 종료 2(GA1 · GA12)', () => {
  const partial = spawnSync(PY, ['-I', '-X', 'utf8', '-c', harness, SCRIPT, 'partial'], { encoding: 'utf8' });
  assert.equal(partial.status, 2, partial.stderr);
  assert.match(partial.stderr, /ffmpeg 종료 1 · 읽은 프레임 3/);
  assert.ok(!partial.stdout.includes('PASSED-THROUGH'));
  const crash = spawnSync(PY, ['-I', '-X', 'utf8', '-c', harness, SCRIPT, 'crash', smooth], { encoding: 'utf8' });
  assert.equal(crash.status, 2, crash.stderr);
  assert.match(crash.stderr, /처리되지 않은 오류 — RuntimeError/);
});

test('값 받는 옵션 뒤에 값이 없거나 틀리면 파이썬 · Node CLI 모두 종료 2(GA12 · GE4)', () => {
  for (const extra of [['--컷표'], ['--밖'], ['--fps', 'abc'], ['--컷표', '--json']]) {
    const py = spawnSync(PY, ['-I', '-X', 'utf8', SCRIPT, smooth, ...extra], { encoding: 'utf8' });
    assert.equal(py.status, 2, `${extra.join(' ')}: ${py.stderr}`);
    assert.match(py.stderr, /확인 불가: /);
    const js = spawnSync(process.execPath, [CLI, smooth, ...extra], { encoding: 'utf8' });
    assert.equal(js.status, 2, `${extra.join(' ')}: ${js.stderr}`);
    assert.match(js.stderr, /뒤에 값이 없다|0보다 큰 수가 아니다/);
  }
  assert.throws(() => parseArgs(['a.mp4', '--컷표']), /--컷표 뒤에 값이 없다/);
  assert.throws(() => parseArgs(['a.mp4', '--밖', '--json']), /--밖 뒤에 값이 없다/);
});

test('maskString은 어느 드라이브의 절대 경로든 앞 폴더(고객 이름)를 지우고 파일 이름만 남긴다(GE5)', () => {
  const cases = [
    [String.raw`확인 불가: ffprobe 실패 — D:\고객사\김철수 가게\영상\최종 판.mp4: Invalid data`, '최종 판.mp4'],
    ['D:/고객사/김철수/a.mp4', 'a.mp4'],
    [String.raw`E:\고객사\김철수`, null],
    [String.raw`\\nas\고객사\김철수\b.mov`, 'b.mov'],
    ['/Users/kim/고객사/김철수/c.mp4', 'c.mp4'],
    ['/home/kim/고객사/김철수/d.mp4', 'd.mp4'],
  ];
  for (const [s, keep] of cases) {
    const m = maskString(s);
    assert.ok(!/고객사|김철수|kim/.test(m), `${s} → ${m}`);
    assert.ok(!/[A-Za-z]:[\\/]/.test(m) && !/\/(home|Users)\//.test(m), m);
    if (keep) assert.ok(m.includes(`<경로>/${keep}`), m);
  }
  assert.equal(maskString('1.5–2.0초 R-B/채도 튐'), '1.5–2.0초 R-B/채도 튐');
});

test('파이썬이 종료 1이어도 결과 JSON이 아니면 stderr 원인(경로 가림)과 함께 계측 실패로 거절한다(GE8)', async () => {
  const fake = path.join(dir, 'fake_gate.py');
  fs.writeFileSync(fake, String.raw`import sys
sys.stdout.write("Traceback (most recent call last):\n")
sys.stderr.write("RuntimeError: D:\\고객사\\김철수\\a.mp4 열기 실패\n")
sys.exit(1)
`);
  await assert.rejects(analyzeMotionColor(smooth, { script: fake }), (e) => {
    assert.match(e.message, /모션색 계측 실패 — 결과 JSON이 없다\(종료 1\): RuntimeError: <경로>\/a\.mp4 열기 실패/);
    assert.ok(!/고객사|김철수/.test(e.message), e.message);
    return true;
  });
  const wrong = path.join(dir, 'fake_shape.py');
  fs.writeFileSync(wrong, 'import sys\nsys.stdout.write("{}\\n")\nsys.exit(1)\n');
  await assert.rejects(analyzeMotionColor(smooth, { script: wrong }), /결과 JSON 모양이 틀렸다/);
});

test('numpy 폴백을 강제해도 같은 결함을 잡고 출력에 사용자 이름이 없다', async () => {
  const env = { SYNK_MOTION_FORCE_NUMPY: '1' };
  const rev = await analyzeMotionColor(reversal, { env });
  assert.equal(rev.engine, 'numpy-blockmatch');
  assert.ok(rev.suspectMotion.some((m) => m.type === 'direction_reversal'), JSON.stringify(rev.suspectMotion));
  const ok = await analyzeMotionColor(smooth, { env });
  assert.equal(ok.engine, 'numpy-blockmatch');
  assert.equal(ok.summary.pass, true, JSON.stringify(ok.summary));
  noPrivate(rev);
  noPrivate(ok);
  if (userName.length >= 3) assert.ok(!maskString(path.join(os.homedir(), 'a.mp4')).includes(userName));
});
