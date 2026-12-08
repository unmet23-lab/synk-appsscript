// 0토큰 광학 흐름 · 색 연속성 계측기(tools/모션색연속성.js → tools/lib/모션색연속성관문.py) 시험.
// 실제 ffmpeg로 초경량 합성 MP4 넷을 만들어 잰다. cv2가 없는 리눅스에서도 numpy 블록 매칭으로 같은 시험이 돈다(건너뛰기 없음).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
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

// ── L1: 영상 해시 봉인 · 영상관문판 detail 컷표 ──
test('결과 JSON 최상위에 입력 영상의 소문자 64자리 SHA-256(videoSha256)을 봉인한다', async () => {
  const want = crypto.createHash('sha256').update(fs.readFileSync(smooth)).digest('hex');
  const r = await analyzeMotionColor(smooth);
  assert.match(r.videoSha256, /^[0-9a-f]{64}$/);
  assert.equal(r.videoSha256, want);
  const out = path.join(dir, 'sha-out');
  const r2 = await analyzeMotionColor(colorCut, { outDir: out });
  const saved = JSON.parse(fs.readFileSync(path.join(out, '결과.json'), 'utf8'));
  assert.equal(saved.videoSha256, crypto.createHash('sha256').update(fs.readFileSync(colorCut)).digest('hex'));
  assert.equal(r2.videoSha256, saved.videoSha256);
  assert.notEqual(saved.videoSha256, want);
});

test('영상관문판 컷표 { detail: [{ cut, t, dur }] }(seq 없음)도 컷 경계로 읽는다', async () => {
  const r = await analyzeMotionColor(shortCut, { cutTable: cutTable('detail.json', { 총길이: 3, detail: [{ cut: 'C1', t: 0, dur: 1 }, { cut: 'C2', t: 1, dur: 1 / 24 }, { cut: 'C3', t: 1 + 1 / 24, dur: 1 }] }) });
  assert.deepEqual(r.cuts.map((c) => c.id), ['C1', 'C2', 'C3']);
  assert.deepEqual(r.suspectFlicker, []);
  assert.deepEqual(r.suspectColorJumps.map((j) => `${j.fromCut}>${j.toCut}`), ['C1>C2', 'C2>C3']);
  await assert.rejects(analyzeMotionColor(smooth, { cutTable: cutTable('detail-bad.json', { detail: [{ cut: 'C1', t: 0 }, { cut: 'C2', dur: 1 }] }) }), /모션색 계측 실패 — .*detail\[1\]의 시작 시각이 없거나 숫자가 아니다/);
  await assert.rejects(analyzeMotionColor(smooth, { cutTable: cutTable('detail-empty.json', { detail: [] }) }), /컷이 하나도 없다/);
});

// ── GC4(12-08 GPT 6.2 교차 검수): 계측 도중 영상 교체(TOCTOU) — 프레임을 읽은 뒤 · 비교 띠를 뽑은 뒤 해시가 바뀌면 종료 2 ──
const swapHarness = String.raw`
import importlib.util, sys, shutil
spec = importlib.util.spec_from_file_location("mc", sys.argv[1])
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)
video, other, where = sys.argv[2], sys.argv[3], sys.argv[4]
if where == "frames":
    real = m.read_frames
    def swapped(*a, **k):
        r = real(*a, **k)
        shutil.copyfile(other, video)
        return r
    m.read_frames = swapped
    sys.exit(m.entry([video, "--json"]))
else:
    real = m.write_strip
    def swapped(*a, **k):
        r = real(*a, **k)
        shutil.copyfile(other, video)
        return r
    m.write_strip = swapped
    sys.exit(m.entry([video, "--json", "--밖", sys.argv[5]]))
`;

test('GC4 — 프레임을 읽는 사이 영상 파일이 바뀌면 옛 해시도 새 해시도 봉인하지 않고 종료 2', () => {
  const v = path.join(dir, 'swap-frames.mp4');
  fs.copyFileSync(smooth, v);
  const r = spawnSync(PY, ['-I', '-X', 'utf8', '-c', swapHarness, SCRIPT, v, reversal, 'frames'], { encoding: 'utf8' });
  assert.equal(r.status, 2, r.stderr + r.stdout);
  assert.match(r.stderr, /계측 도중 영상 파일이 바뀌었다 — 다시 계측한다/);
  assert.ok(!r.stdout.includes('videoSha256'), '결과 JSON을 내지 않는다');
});

test('GC4 — 색경계 비교 띠를 뽑은 뒤 영상이 바뀌어 있으면 띠 · 결과.json을 남기지 않고 종료 2', () => {
  const v = path.join(dir, 'swap-strip.mp4');
  fs.copyFileSync(colorCut, v);
  const out = path.join(dir, 'swap-strip-out');
  const r = spawnSync(PY, ['-I', '-X', 'utf8', '-c', swapHarness, SCRIPT, v, smooth, 'strip', out], { encoding: 'utf8' });
  assert.equal(r.status, 2, r.stderr + r.stdout);
  assert.match(r.stderr, /계측 도중 영상 파일이 바뀌었다/);
  assert.ok(!fs.existsSync(path.join(out, '색경계_비교.jpg')), '다른 영상 프레임이 든 띠를 남기지 않는다');
  assert.ok(!fs.existsSync(path.join(out, '결과.json')));
});

test('GC4 — 바뀌지 않으면 결과의 videoSha256은 프레임을 읽기 전에 잰 해시다', async () => {
  const r = await analyzeMotionColor(colorCut, { outDir: path.join(dir, 'swap-none') });
  assert.equal(r.videoSha256, crypto.createHash('sha256').update(fs.readFileSync(colorCut)).digest('hex'));
  assert.ok(fs.existsSync(path.join(dir, 'swap-none', '색경계_비교.jpg')));
});

// ── GA8(12-08 GPT 6.2 r2): A→B→A 교체 — 해시 · probe · 프레임 · 비교 띠를 모두 불변 스냅샷 한 벌에서만 읽는다 ──
const abaHarness = String.raw`
import importlib.util, json, os, sys, shutil
spec = importlib.util.spec_from_file_location("mc", sys.argv[1])
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)
video, other, out = sys.argv[2], sys.argv[3], sys.argv[4]
backup = video + ".orig"
shutil.copyfile(video, backup)
seen = []
def spy(name):
    real = getattr(m, name)
    def wrapped(*a, **k):
        target = a[1] if name == "write_strip" else a[0]
        seen.append([name, os.path.abspath(target)])
        if name == "read_frames":
            shutil.copyfile(other, video)      # A → B
            try:
                return real(*a, **k)
            finally:
                shutil.copyfile(backup, video)  # B → A
        return real(*a, **k)
    setattr(m, name, wrapped)
for n in ("probe", "read_frames", "read_selected_frames", "write_strip"):
    spy(n)
code = m.entry([video, "--json", "--밖", out])
sys.stderr.write("SEEN " + json.dumps(seen, ensure_ascii=False) + "\n")
sys.exit(code)
`;

test('GA8 — 원본이 계측 도중 A→B→A로 바뀌어도 모든 읽기는 불변 스냅샷에서만 하고 결과는 A 그대로다', () => {
  const v = path.join(dir, 'aba.mp4');
  fs.copyFileSync(colorCut, v);
  const out = path.join(dir, 'aba-out');
  const r = spawnSync(PY, ['-I', '-X', 'utf8', '-c', abaHarness, SCRIPT, v, smooth, out], { encoding: 'utf8' });
  assert.equal(r.status, 1, r.stderr);   // colorCut은 색 튐 의심(종료 1)
  const seen = JSON.parse(r.stderr.match(/SEEN (.*)/)[1]);
  for (const n of ['probe', 'read_frames', 'read_selected_frames', 'write_strip']) assert.ok(seen.some(([k]) => k === n), `${n}를 불렀다`);
  for (const [n, p] of seen) {
    assert.notEqual(path.resolve(p), path.resolve(v), `${n}는 원본이 아니라 스냅샷을 읽는다`);
    assert.match(path.basename(path.dirname(p)), /^synk-mc-snap-/, `${n}는 synk-mc-snap- 임시 폴더의 스냅샷`);
    assert.equal(path.extname(p), '.mp4', '원래 확장자 유지');
    assert.ok(!fs.existsSync(p), '스냅샷 임시 폴더는 끝나면 지워진다');
  }
  const res = JSON.parse(r.stdout);
  assert.equal(res.video, 'aba.mp4', '결과의 video는 스냅샷 이름이 아니라 원래 이름');
  assert.equal(res.videoSha256, crypto.createHash('sha256').update(fs.readFileSync(colorCut)).digest('hex'));
  assert.ok(res.suspectColorJumps.length >= 1, '계측은 B가 아니라 A(색 튐 있음)를 본다');
  assert.ok(fs.existsSync(path.join(out, '색경계_비교.jpg')));
  assert.deepEqual(fs.readdirSync(out).sort(), ['결과.json', '색경계_비교.jpg'], '임시 띠가 남지 않는다');
});

test('GA4 — 띠를 뽑은 뒤 원본이 바뀌어 종료 2가 나도 기존 색경계_비교.jpg는 그대로 두고 자기 임시 띠만 지운다', () => {
  const v = path.join(dir, 'keep-strip.mp4');
  fs.copyFileSync(colorCut, v);
  const out = path.join(dir, 'keep-strip-out');
  fs.mkdirSync(out, { recursive: true });
  const old = Buffer.from('OLD-STRIP-BYTES');
  fs.writeFileSync(path.join(out, '색경계_비교.jpg'), old);
  const r = spawnSync(PY, ['-I', '-X', 'utf8', '-c', swapHarness, SCRIPT, v, smooth, 'strip', out], { encoding: 'utf8' });
  assert.equal(r.status, 2, r.stderr + r.stdout);
  assert.match(r.stderr, /계측 도중 영상 파일이 바뀌었다 — 다시 계측한다/);
  assert.deepEqual(fs.readFileSync(path.join(out, '색경계_비교.jpg')), old, '기존 비교 띠는 파괴되지 않는다');
  assert.deepEqual(fs.readdirSync(out), ['색경계_비교.jpg'], '임시 띠(.tmp-<pid>-<rand>) · 결과.json을 남기지 않는다');
});
