'use strict';
// 최종본 검사(tools/최종본검사.py) — 만든 영상 하나로 컷 · 같은 판 잘라 키움 · 끝 소리를 실제로 잰다.
// 0~2초 시험 그림, 2~4초 같은 그림을 1.4배로 잘라 키움(같은 판 — 점검표 50), 4~6초 다른 그림. 소리 줄기는 3초에서 끝난다 —
// 영상보다 짧은 소리도 끝이 조용한 것으로 잰다(11-13 Fable 검수 5). 사람 움직임 모듈을 못 찾으면 그 항목만 「못잼」으로 내고 나머지는 낸다(검수 2).
// 사람 굳음 값 자체는 얼굴 모델 · rembg가 드는 무거운 잼이라 여기서는 재지 않는다 — B39 v10 실측(굳음 세 자리 4.42 · 21.42 · 54.42)은 도구 머리말에 적었다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { execFileSync, spawnSync } = require('node:child_process');

const tool = path.join(__dirname, '..', 'tools', '최종본검사.py');
const py = process.env.SYNK_PYTHON || 'python';
// CI의 문법 검사 작업에는 ffmpeg · OpenCV가 없다 — 그때는 건너뛴다(tests/컷연속성검사.test.js와 같은 꼴)
const 그림라이브러리 = spawnSync(py, ['-I', '-X', 'utf8', '-c', 'import numpy, cv2'], { encoding: 'utf8' }).status === 0;
const ffmpeg = spawnSync('ffmpeg', ['-version'], { encoding: 'utf8' }).status === 0 && spawnSync('ffprobe', ['-version'], { encoding: 'utf8' }).status === 0;
const 없음 = !(그림라이브러리 && ffmpeg) && `${그림라이브러리 ? '' : 'numpy · cv2 '}${ffmpeg ? '' : 'ffmpeg '}없음`;
const lastJson = (out) => JSON.parse(out.trim().split(/\r?\n/).filter((l) => l.startsWith('{')).pop());

test('최종본 CLI만 계산 스레드 기본값을 두고, import와 지정한 값은 보존한다', { skip: !그림라이브러리 }, () => {
  const 확인 = String.raw`
import builtins, json, os, sys, types
path = sys.argv[1]
with open(path, "rb") as source:
    code = compile(source.read(), path, "exec")
keys = ("OMP_NUM_THREADS", "OPENBLAS_NUM_THREADS")
class FirstLibrary(Exception):
    pass
def probe(platform, name="__main__", given=None):
    for k in keys:
        os.environ.pop(k, None)
    os.environ.update(given or {})
    # 검사기 본문의 import만 가로채 첫 수치 라이브러리를 읽기 직전에 확인한다.
    def load(module, *args, **kwargs):
        if module == "sys":
            return types.SimpleNamespace(platform=platform)
        if module in ("cv2", "numpy"):
            raise FirstLibrary
        return __import__(module, *args, **kwargs)
    try:
        exec(code, {"__name__": name, "__file__": path, "__builtins__": dict(vars(builtins), __import__=load)})
    except FirstLibrary:
        return [os.environ.get(k) for k in keys]
    raise AssertionError("missing import")
print(json.dumps([probe("win32", "imported"), probe("win32"), probe("win32", given=dict(zip(keys, ["2", "3"]))), probe("linux")]))
`;
  const out = execFileSync(py, ['-I', '-X', 'utf8', '-c', 확인, tool], { encoding: 'utf8' });
  assert.deepEqual(JSON.parse(out.trim()), [[null, null], ['4', '1'], ['2', '3'], [null, null]]);
});

function synthetic(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), '최종본검사-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const video = path.join(dir, 'syn.mp4');
  execFileSync('ffmpeg', ['-v', 'error', '-y',
    // 같은 정지 장면을 두 크기로 내보낸다. 움직이는 시험 무늬의 서로 다른 시각을 비교하면 배율의 참값이 없다.
    '-f', 'lavfi', '-i', 'life=s=108x192:r=24:ratio=0.3:seed=73,scale=540:960:flags=neighbor,trim=end_frame=1,loop=loop=95:size=1:start=0,setpts=N/(24*TB)',
    '-f', 'lavfi', '-i', 'cellauto=s=540x960:r=24:rule=110:random_seed=11', '-f', 'lavfi', '-i', 'sine=f=440:d=3:sample_rate=48000',
    '-filter_complex', '[0:v]split[a][b];[a]trim=0:2,setpts=PTS-STARTPTS[v1];[b]trim=2:4,setpts=PTS-STARTPTS,crop=iw/1.4:ih/1.4,scale=540:960,setsar=1[v2];'
      + '[1:v]trim=0:2,setpts=PTS-STARTPTS,format=yuv420p,setsar=1[v3];[v1][v2][v3]concat=n=3:v=1:a=0,format=yuv420p[v]',
    '-map', '[v]', '-map', '2:a', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', video]);
  return video;
}

test('같은 그림을 잘라 키운 이음은 「같은판」, 다른 그림 이음은 걸지 않고, 소리가 먼저 끝나 끝이 조용하면 「끝소리」', { skip: 없음 }, (t) => {
  const video = synthetic(t);
  const r = spawnSync(py, ['-I', '-X', 'utf8', tool, video, '--항목', '같은판,되풀이,끝', '--json'], { encoding: 'utf8', timeout: 300000 });
  assert.equal(r.status, 1, r.stderr);
  const j = lastJson(r.stdout);
  assert.deepEqual(j.컷, [2, 4]);
  assert.equal(j.fps, 24);
  const same = j.걸림.filter((h) => h.항목 === '같은판');
  assert.deepEqual(same.map((h) => h.초), [2], '4초(다른 그림)는 걸지 않는다');
  assert.ok(Math.abs(same[0].값.배율 - 1.4) < 0.05, `배율 ${same[0].값.배율}`);
  assert.ok(!j.걸림.some((h) => h.항목 === '되풀이'));
  const end = j.걸림.find((h) => h.항목 === '끝소리');
  assert.ok(end && end.값.끝조용초 >= 2.5, `소리 3초 · 영상 6초 — ${JSON.stringify(end)}`);
  assert.equal(j.못잼, undefined);
});

test('사람 움직임 모듈을 못 찾으면 굳음만 「못잼」, 앞서 잰 같은판은 그대로 낸다', { skip: 없음 }, (t) => {
  const video = synthetic(t);
  const r = spawnSync(py, ['-I', '-X', 'utf8', tool, video, '--항목', '같은판,굳음', '--json'],
    { encoding: 'utf8', timeout: 300000, env: { ...process.env, SYNK_MOTION_PY: path.join(os.tmpdir(), '없는_사람움직임.py') } });
  assert.equal(r.status, 1, r.stderr);
  const j = lastJson(r.stdout);
  assert.deepEqual(j.걸림.map((h) => h.항목), ['같은판']);
  assert.deepEqual(j.못잼.map((m) => m.항목), ['굳음']);
});

// 조용구간(11-15 흠 장부 3단계): 24초 시험 그림에 사인파 — 큰 소리 사이 가운데 몇 초를 20dB 낮춘다. 무료체험(12.75초)처럼 11초면 걸리고,
// 통과한 영상통화연인(8.0초)처럼 8초면 지나간다. 조용구간만 걸리면 끝 코드는 0(끝 코드를 바꾸지 않는 걸림), 검사이력 줄에는 등급 「확인」.
function quietClip(t, quiet, { audio = 24 } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), '최종본검사-조용-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const video = path.join(dir, `quiet${quiet}.mp4`);
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=s=320x568:r=24:d=24',
    '-f', 'lavfi', '-i', `aevalsrc=exprs='0.5*sin(2*PI*440*t)*if(between(t,5,${5 + quiet}),0.1,1)':s=48000:d=${audio}`,
    '-map', '0:v', '-map', '1:a', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', video]);
  return { dir, video };
}

test('조용구간 — 가운데 11초가 큰 소리보다 20dB 작으면 걸리고(끝 코드 0 · 이력 등급 확인), 8초면 지나간다', { skip: 없음 }, (t) => {
  const { dir, video } = quietClip(t, 11);
  // 편 폴더처럼 꾸며 검사이력 줄을 본다(임시 폴더 — 실제 편에는 줄을 남기지 않는다)
  fs.mkdirSync(path.join(dir, '게시'));
  fs.writeFileSync(path.join(dir, '게시', '준비.json'), '{"브랜드":"synkbrief"}');
  const env = { ...process.env, SYNK_검사편: dir, SYNK_검사이력: '' };
  const r = spawnSync(py, ['-I', '-X', 'utf8', tool, video, '--항목', '조용,끝', '--json'], { encoding: 'utf8', timeout: 300000, env });
  assert.equal(r.status, 0, `조용구간만 걸리면 끝 코드 0 — ${r.stderr}`);
  const j = lastJson(r.stdout);
  const q = j.걸림.filter((h) => h.항목 === '조용구간');
  assert.equal(q.length, 1, JSON.stringify(j.걸림));
  assert.ok(Math.abs(q[0].초 - 5) <= 0.75 && Math.abs(q[0].끝초 - 16) <= 0.75, `자리 ${q[0].초}~${q[0].끝초}`);
  assert.ok(q[0].값.길이초 >= 10 && q[0].값.기준dB > q[0].값.평균dB + 15, JSON.stringify(q[0].값));
  assert.deepEqual(j.걸림.map((h) => h.항목), ['조용구간'], '끝소리는 걸리지 않는다(끝은 큰 소리)');
  assert.ok(j.알림.some((n) => n.항목 === '조용구간' && n.최장초 === q[0].값.길이초));
  const 줄 = fs.readFileSync(path.join(dir, '게시', '검사이력.jsonl'), 'utf8').trim().split(/\r?\n/).map((l) => JSON.parse(l)).pop();
  assert.deepEqual([줄.눈, 줄.결과, 줄.끝코드, 줄.걸림.map((g) => [g.규칙, g.등급])], ['최종본검사', '확인', 0, [['조용구간', '확인']]]);
  // 8초 — 통과한 편의 가장 긴 조용함과 같은 길이는 지나간다
  const pass = quietClip(t, 8);
  const p = spawnSync(py, ['-I', '-X', 'utf8', tool, pass.video, '--항목', '조용', '--json'], { encoding: 'utf8', timeout: 300000, env: { ...process.env, SYNK_검사이력: '끔' } });
  assert.equal(p.status, 0, p.stderr);
  const pj = lastJson(p.stdout);
  assert.deepEqual(pj.걸림, []);
  const note = pj.알림.find((n) => n.항목 === '조용구간');
  assert.ok(note && note.최장초 >= 7 && note.최장초 < 10, JSON.stringify(note));
});

test('조용구간과 다른 걸림이 함께면 끝 코드는 그대로 1 · 몸통이 10초보다 짧은 영상은 조용구간을 재지 않는다', { skip: 없음 }, (t) => {
  // 소리가 20초에 끝나는 24초 영상 — 끝 4초가 조용해 끝소리가 걸리고, 가운데 11초도 조용하다
  const { video } = quietClip(t, 11, { audio: 20 });
  const env = { ...process.env, SYNK_검사이력: '끔' };
  const r = spawnSync(py, ['-I', '-X', 'utf8', tool, video, '--항목', '끝,조용', '--json'], { encoding: 'utf8', timeout: 300000, env });
  assert.equal(r.status, 1, r.stderr);
  assert.deepEqual(lastJson(r.stdout).걸림.map((h) => h.항목), ['끝소리', '조용구간']);
  const short = synthetic(t);   // 6초 영상
  const s = spawnSync(py, ['-I', '-X', 'utf8', tool, short, '--항목', '끝,조용', '--json'], { encoding: 'utf8', timeout: 300000, env });
  assert.equal(s.status, 1, s.stderr);
  const sj = lastJson(s.stdout);
  assert.deepEqual(sj.걸림.map((h) => h.항목), ['끝소리']);
  assert.ok(!sj.알림.some((n) => n.항목 === '조용구간'), '짧은 영상은 조용구간 알림도 없다');
});

// ── 화면멈춤(11-16 흠 장부 「멈춘 화면」) — 화면 전체가 2초 넘게 그대로인 자리. 끝 코드를 바꾸지 않는 「확인」이다 ──
// 실측 고정 자료(tests/fixtures/화면멈춤_실측.json): 공용 작업본 최종본에서 잰 이웃 장 차이. 한도인수인계(최종 확인 「멈춘화면」)는 걸리고,
// 최종 확인을 통과했거나 멈춘 화면으로 안 걸린 편과 만족 사례는 지나간다. 문턱을 0.05 · 0.12로 바꿔도 판정이 같다.
test('화면멈춤 실측 — 한도인수인계 5.29~7.42초만 걸리고, 통과한 편 · 만족 사례는 지나간다(문턱 0.05~0.12에서 같음)', { skip: 그림라이브러리 ? false : 'numpy · cv2 없음' }, () => {
  const fixture = path.join(__dirname, 'fixtures', '화면멈춤_실측.json');
  const code = [
    'import importlib.util, json, sys',
    'spec = importlib.util.spec_from_file_location("최종본검사", sys.argv[1]); m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)',
    'd = json.load(open(sys.argv[2], encoding="utf-8"))["영상"]',
    'print(json.dumps({th: {k: [r for r in m.frozen_runs(v["dd"], 24.0, float(th)) if not r[2]][:1] for k, v in d.items()} for th in ("0.05", "0.08", "0.12")}, ensure_ascii=False))',
  ].join('\n');
  const r = spawnSync(py, ['-I', '-X', 'utf8', '-c', code, tool, fixture], { encoding: 'utf8', timeout: 120000 });
  assert.equal(r.status, 0, r.stderr);
  const got = JSON.parse(r.stdout.trim().split(/\r?\n/).pop());
  const 판정 = JSON.parse(fs.readFileSync(fixture, 'utf8')).영상;
  for (const [th, rows] of Object.entries(got)) {
    for (const [name, [first]] of Object.entries(rows)) {
      const longest = first ? first[1] - first[0] : 0;
      if (판정[name].판정 === '걸림') {
        assert.ok(longest > 2.0 && Math.abs(first[0] - 5.29) < 0.1 && Math.abs(first[1] - 7.42) < 0.1, `${th} ${name}: ${JSON.stringify(first)}`);
      } else {
        assert.ok(longest <= 1.5, `${th} ${name}: 가장 긴 멈춤 ${longest.toFixed(2)}초 — 지나가야 한다`);
      }
    }
  }
});

function frozenClip(t) {
  // 24fps 12초: 움직임 3초 → 같은 장 2.5초(걸림) → 움직임 2.5초 → 같은 장 1.5초(지나감) → 움직임 1초 → 끝 화면 같은 장 1.5초(끝이라 뺌)
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), '최종본검사-멈춤-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const video = path.join(dir, 'frozen.mp4');
  const seg = (k, a, b) => `[s${k}]trim=${a}:${b},setpts=PTS-STARTPTS[m${k}]`;
  const hold = (k, at, n) => `[h${k}]trim=start_frame=${at}:end_frame=${at + 1},setpts=PTS-STARTPTS,loop=loop=${n - 1}:size=1:start=0,setpts=N/24/TB[f${k}]`;
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=s=320x568:r=24:d=12',
    '-filter_complex', ['[0:v]split=6[s1][h1][s2][h2][s3][h3]',
      seg(1, 0, 3), hold(1, 72, 60), seg(2, 3, 5.5), hold(2, 132, 36), seg(3, 5.5, 6.5), hold(3, 156, 36),
      '[m1][f1][m2][f2][m3][f3]concat=n=6:v=1:a=0,format=yuv420p[v]'].join(';'),
    '-map', '[v]', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-r', '24', video]);
  return { dir, video };
}

test('화면멈춤 — 가운데 2.5초 같은 장은 걸리고(끝 코드 0 · 이력 등급 확인), 1.5초 · 끝 화면은 지나간다', { skip: 없음 }, (t) => {
  const { dir, video } = frozenClip(t);
  fs.mkdirSync(path.join(dir, '게시'));
  fs.writeFileSync(path.join(dir, '게시', '준비.json'), '{"브랜드":"yuhobuilds"}');
  const r = spawnSync(py, ['-I', '-X', 'utf8', tool, video, '--항목', '멈춤', '--json'], { encoding: 'utf8', timeout: 300000, env: { ...process.env, SYNK_검사편: dir, SYNK_검사이력: '' } });
  assert.equal(r.status, 0, `화면멈춤만 걸리면 끝 코드 0 — ${r.stderr}`);
  const j = lastJson(r.stdout);
  assert.deepEqual(j.걸림.map((h) => h.항목), ['화면멈춤'], JSON.stringify(j.걸림));
  const h = j.걸림[0];
  assert.ok(Math.abs(h.초 - 3) <= 0.1 && Math.abs(h.끝초 - 5.5) <= 0.1 && h.값.길이초 > 2, `자리 ${h.초}~${h.끝초}`);
  assert.ok(j.알림.some((n) => n.항목 === '화면멈춤' && n.최장초 === h.값.길이초));
  const 줄 = fs.readFileSync(path.join(dir, '게시', '검사이력.jsonl'), 'utf8').trim().split(/\r?\n/).map((l) => JSON.parse(l)).pop();
  assert.deepEqual([줄.결과, 줄.끝코드, 줄.걸림.map((g) => [g.규칙, g.등급])], ['확인', 0, [['화면멈춤', '확인']]]);
  // 기본 항목에 들고, 「멈춤」을 빼면 재지 않는다
  assert.match(fs.readFileSync(tool, 'utf8'), /DEFAULT_ITEMS = "[^"]*멈춤/);
  const off = spawnSync(py, ['-I', '-X', 'utf8', tool, video, '--항목', '끝', '--json'], { encoding: 'utf8', timeout: 300000, env: { ...process.env, SYNK_검사이력: '끔' } });
  assert.ok(!lastJson(off.stdout).걸림.some((x) => x.항목 === '화면멈춤'));
});

// ── 말(11-16 흠 장부 「소리」) — silero VAD 말 시각으로 말 없는 자리 표 · 마지막 말 뒤 꼬리를 「알림」에 낸다. 걸림은 내지 않는다 ──
// 실측 고정 자료(tests/fixtures/말시각_실측.json): 공용 작업본 최종본 아홉 편의 VAD 말 확률(32ms)과 0.25초 칸 dB.
// 정답이 있는 편(yuhobuilds Remotion VO 놓은 자리)에서 말 없는 자리와 마지막 말 끝이 0.15초 안에 맞는다. 그리고 최종 확인이 짚은 자리보다
// 통과한 편의 자리가 더 길거나 깊어(길이 · 크기 · 꼬리 모두) 걸림 문턱을 두지 않았다는 것을 숫자로 묶어 둔다.
const 말자료 = () => {
  const fixture = path.join(__dirname, 'fixtures', '말시각_실측.json');
  const code = [
    'import importlib.util, json, sys',
    'spec = importlib.util.spec_from_file_location("최종본검사", sys.argv[1]); m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)',
    'd = json.load(open(sys.argv[2], encoding="utf-8"))["영상"]',
    'print(json.dumps({k: m.speech_table(m.speech_runs(v["probs"]), v["db"], v["길이"]) for k, v in d.items()}, ensure_ascii=False))',
  ].join('\n');
  const r = spawnSync(py, ['-I', '-X', 'utf8', '-c', code, tool, fixture], { encoding: 'utf8', timeout: 120000 });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout.trim().split(/\r?\n/).pop());
};
const 가장긴 = (t) => t.말없는자리.reduce((x, r) => (r.길이초 > x.길이초 ? r : x), { 길이초: 0 });

test('말 실측 — 정답 편에서 말 없는 자리 · 마지막 말 끝이 0.15초 안에 맞는다', { skip: 그림라이브러리 ? false : 'numpy · cv2 없음' }, () => {
  const t = 말자료();
  const near = (rows, a, b) => rows.some((r) => Math.abs(r.초 - a) <= 0.15 && Math.abs(r.끝초 - b) <= 0.15);
  const w = t.yuhobuilds_윈도우깨짐다시_20261115;
  assert.ok(near(w.말없는자리, 2.79, 5.72) && near(w.말없는자리, 10.0, 12.52), JSON.stringify(w.말없는자리));
  assert.ok(Math.abs(w.꼬리.초 - 42.77) <= 0.15, `마지막 말 끝 ${w.꼬리.초}`);
  assert.ok(near(t.yuhobuilds_반짝73_20261115.말없는자리, 9.54, 11.32));
  const j = t.yuhobuilds_지적147_20261113;
  assert.ok(near(j.말없는자리, 3.51, 5.72) && near(j.말없는자리, 13.64, 15.72) && near(j.말없는자리, 29.52, 32.56), JSON.stringify(j.말없는자리));
  // 꼬리: 해설 뒤 4.4초(없는판결) · 끝 6초(원생명단)
  assert.ok(Math.abs(t.synkbrief_없는판결_20261111.꼬리.길이초 - 4.34) <= 0.15 && Math.abs(t.synkbrief_원생명단_20261115.꼬리.길이초 - 6.8) <= 0.15);
});

test('말 실측 — 통과한 편의 말 없는 자리 · 꼬리가 걸린 편보다 길거나 깊어 걸림 문턱이 없다', { skip: 그림라이브러리 ? false : 'numpy · cv2 없음' }, () => {
  const t = 말자료();
  // 말 없이 배경음만: 걸린 편의 가장 긴 자리(윈도우깨짐다시 2.98초 · 반짝73 1.82초)보다 통과한 지적147(3.11초) · 영상통화연인(4.23초)이 길다
  const 걸린 = Math.max(가장긴(t.yuhobuilds_윈도우깨짐다시_20261115).길이초, 가장긴(t.yuhobuilds_반짝73_20261115).길이초);
  assert.ok(가장긴(t.yuhobuilds_지적147_20261113).길이초 > 걸린 && 가장긴(t.synkbrief_영상통화연인_20261113).길이초 > 걸린);
  // 짧고 깊은 빈 소리: 필라테스예약 13.95~16.42초(말보다 13.2dB 작음)보다 통과한 영상통화연인 13.95~18.18초가 길고 깊다
  const p = t.synkbrief_필라테스예약_20261113.말없는자리.find((r) => Math.abs(r.초 - 13.95) <= 0.15);
  const v = t.synkbrief_영상통화연인_20261113.말없는자리.find((r) => Math.abs(r.초 - 13.95) <= 0.15);
  assert.ok(p && v && v.길이초 > p.길이초 && v.말보다 > p.말보다, JSON.stringify({ p, v }));
  // 꼬리: 게시 편 목소리되풀이(4.51초 · 말보다 14.9dB 작음)가 걸린 두 편(없는판결 4.34초 16.2dB · 원생명단 6.8초 12.4dB) 사이에 든다 — 길이 · 크기 어느 문턱도 가르지 못한다
  const [a, b, c] = [t.synkbrief_없는판결_20261111.꼬리, t.synkbrief_원생명단_20261115.꼬리, t.yuhobuilds_목소리되풀이_20261103.꼬리];
  assert.ok(c.길이초 > a.길이초 && c.길이초 < b.길이초 && c.말보다 < a.말보다 && c.말보다 > b.말보다, JSON.stringify({ a, b, c }));
});

test('말 표는 선택 항목이고 VAD를 끄면 말넘김을 같은 알림 한 줄로 건너뛴다', { skip: 없음 }, (t) => {
  const video = synthetic(t);
  const env = { ...process.env, SYNK_검사이력: '끔', SYNK_말시각: '끔' };
  const r = spawnSync(py, ['-I', '-X', 'utf8', tool, video, '--항목', '말,말넘김', '--json'], { encoding: 'utf8', timeout: 300000, env });
  assert.equal(r.status, 0, r.stderr);
  const j = lastJson(r.stdout);
  assert.deepEqual(j.걸림, []);
  assert.equal(j.못잼, undefined);
  assert.equal(j.알림.length, 1);
  assert.equal(j.알림[0].항목, '말');
  assert.match(j.알림[0].못잼, /SYNK_말시각=끔/);
  assert.match(j.알림[0].못잼, /말넘김/);
  // --json 없이 부르면(만드는 세션이 표를 보는 길) 말 줄도 찍는다(GPT 검수 GA1)
  const txt = spawnSync(py, ['-I', '-X', 'utf8', tool, video, '--항목', '말'], { encoding: 'utf8', timeout: 300000, env });
  assert.equal(txt.status, 0, txt.stderr);
  assert.match(txt.stdout, /걸림 없음/);
  assert.match(txt.stdout, /^\s*\[말 · 못 잼\] SYNK_말시각=끔\s*$/m);
  // 「기본,말」은 기본 항목에 말을 더한다(최종 확인 묶음이 이렇게 부른다) — 끝소리가 같이 걸린다
  const b = spawnSync(py, ['-I', '-X', 'utf8', tool, video, '--항목', '기본,말', '--json'], { encoding: 'utf8', timeout: 300000, env: { ...env, SYNK_MOTION_PY: path.join(os.tmpdir(), '없는_사람움직임.py') } });
  const bj = lastJson(b.stdout);
  assert.ok(bj.걸림.some((h) => h.항목 === '끝소리') && bj.알림.some((n) => n.항목 === '말'), JSON.stringify(bj).slice(0, 400));
  const control = spawnSync(py, ['-I', '-X', 'utf8', tool, video, '--항목', '끝', '--json'], { encoding: 'utf8', env });
  assert.equal(b.status, control.status);
  assert.deepEqual(bj.걸림.filter((h) => h.항목 === '끝소리'), lastJson(control.stdout).걸림.filter((h) => h.항목 === '끝소리'));
});

// 작은 줄(대사 한 줄만 작음) — 최종 확인 묶음이 받아쓰기 줄마다 크기를 재서 quiet_lines로 짚는다. 고정 자료(tests/fixtures/말줄크기_실측.json):
// 공용 작업본 최종본 50편을 묶음과 같은 셈(받아쓰기 낱말 시각 없음 · 줄 끝을 소리 길이로 자름 · VAD 말 범위)으로 잰 줄 크기.
// 필라테스예약 「되돌려 놔」(15.5dB 작음)만 걸리고 나머지는 11.2dB(무료체험 「됐다」) 아래다. 문턱 12~15dB에서 같다.
// 말 범위 거름이 없으면 받아쓰기가 말 없는 끝에서 지어낸 줄(없는판결 60.0초 「감사합니다.」 · 목소리되풀이 30.0초)이 걸린다.
test('작은 줄 실측 — 필라테스예약 24.1~26.1초 「되돌려 놔」만 걸리고 49편은 지나간다(문턱 12~15dB에서 같음), 말 범위 밖 지어낸 줄은 뺀다', { skip: 그림라이브러리 ? false : 'numpy · cv2 없음' }, () => {
  const fixture = path.join(__dirname, 'fixtures', '말줄크기_실측.json');
  const code = [
    'import importlib.util, json, sys',
    'spec = importlib.util.spec_from_file_location("최종본검사", sys.argv[1]); m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)',
    'd = json.load(open(sys.argv[2], encoding="utf-8"))["영상"]',
    'rows = lambda v: [{"초": a, "끝초": b, "dB": x} for a, b, x, _ in v["줄"]]',
    'span = lambda v: tuple(v["말범위"]) if v["말범위"] else None',
    'out = {th: {k: m.quiet_lines(rows(v), float(th), span(v))[1] for k, v in d.items()} for th in ("12", "13", "14", "15")}',
    'out["범위없이"] = {k: m.quiet_lines(rows(v))[1] for k, v in d.items()}',
    'print(json.dumps(out, ensure_ascii=False))',
  ].join('\n');
  const r = spawnSync(py, ['-I', '-X', 'utf8', '-c', code, tool, fixture], { encoding: 'utf8', timeout: 120000 });
  assert.equal(r.status, 0, r.stderr);
  const { 범위없이, ...got } = JSON.parse(r.stdout.trim().split(/\r?\n/).pop());
  const 걸린 = (all) => Object.entries(all).filter(([, low]) => low.length);
  for (const [th, all] of Object.entries(got)) {
    const hit = 걸린(all);
    assert.deepEqual(hit.map(([k]) => k), ['synkbrief_필라테스예약_20261113'], `${th}dB`);
    const [only] = hit[0][1];
    assert.deepEqual([only.초, only.끝초], [24.1, 26.1]);
    assert.ok(only.가운데보다 > 15 && only.가운데보다 < 16, JSON.stringify(only));
  }
  assert.deepEqual(걸린(범위없이).map(([k]) => k).sort((a, b) => a.localeCompare(b, 'ko')),
    ['synkbrief_없는판결_20261111', 'synkbrief_필라테스예약_20261113', 'yuhobuilds_목소리되풀이_20261103'], '말 범위 거름이 없으면 지어낸 끝 줄이 걸린다');
  assert.match(fs.readFileSync(tool, 'utf8'), /LINE_QUIET_DB = 13\.0/);
});

test('오디오 트랙이 없는 영상은 ffmpeg 오류 문구가 달라도 두 번째 검사에서 캐시를 쓴다', { skip: 없음 }, (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'speech-no-audio-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const video = path.join(dir, 'silent.mp4');
  execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'color=s=96x64:r=24:d=1', '-an', video]);
  const code = `
import importlib.util, json, subprocess, sys
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch
spec = importlib.util.spec_from_file_location("checker", sys.argv[1])
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)
video = sys.argv[2]
m.HERE = str(Path(video).parent / "tools")
model = SimpleNamespace(session=SimpleNamespace(_model_path=m.__file__))
run = subprocess.run
def changed_diagnostic(args, **kwargs):
    result = run(args, **kwargs)
    if args[0] == "ffmpeg" and "-vn" in args and result.returncode:
        result.stderr = b"cannot select output audio"
    return result
with patch.object(m, "load_vad", return_value=(model, None)), patch.object(subprocess, "run", changed_diagnostic):
    args = [video, "--항목", "말,말넘김", "--컷초", "0.25"]
    assert m.main(args + ["--json"]) == 0
    assert m.main(args) == 0
    # 보완 VAD가 필요한 전사에서도 확인된 트랙 부재는 캐시할 수 있다.
    word = {"word": "가", "start": 0.1, "end": 0.9, "source_sha256": m.file_sha256(video)}
    data = {"source_sha256": word["source_sha256"], "words": [dict(word, timebase="video")],
            "segments": [{"words": [dict(word, timebase="pcm")]}]}
    Path(video).with_suffix(".words.json").write_text(json.dumps(data), encoding="utf-8")
    runs, reason, compare = m.transcript_timing(video, None, 1)
    assert runs and compare, (runs, reason, compare)
    assert m.main(args + ["--json"]) == 0
    assert m.main(args) == 0
# ffprobe까지 실패하면 같은 파일도 재시도해야 한다.
with patch.object(subprocess, "run", return_value=subprocess.CompletedProcess([], 1, b"", b"does not contain any stream")):
    _, reason = m.vad_probs(video, model)
    assert reason and reason != "소리 줄기 없음", reason
`;
  const r = spawnSync(py, ['-I', '-X', 'utf8', '-c', code, tool, video], {
    encoding: 'utf8', timeout: 120000, env: { ...process.env, SYNK_최종본캐시: '', SYNK_검사이력: '끔' },
  });
  assert.equal(r.status, 0, r.stderr);
  const [bare, supplemented] = r.stdout.split(/\r?\n/).filter((line) => line.startsWith('{')).map((line) => JSON.parse(line));
  assert.deepEqual(bare.걸림, []);
  assert.match(bare.알림[0].못잼, /소리 줄기 없음/);
  assert.deepEqual(supplemented.걸림.map((hit) => hit.값.근거), ['받아쓰기 낱말 시각']);
  assert.match(supplemented.알림.find((n) => n.항목 === '말넘김').못잼, /보완 검사.*소리 줄기 없음/);
  for (const result of [bare, supplemented]) assert.match(result.말입력지문, /^[a-f0-9]{64}$/);
  assert.equal(r.stdout.match(/같은 영상의 앞 결과/g)?.length, 2);
});

// faster-whisper(VAD 모델)가 있는 PC에서는 사인파가 말이 아니라고 낸다. 없는 PC(CI)에서는 그 항목만 「못 잼」으로 적고 끝 코드는 0이다.
// 건너뛰지 않고 두 길을 나눠 보는 까닭: 등록부(tools/conditional-qa/cases.json)에 없는 조건부 제외는 syntax-check를 빨갛게 한다(11-16 970d2a219).
const VAD있음 = spawnSync(py, ['-I', '-X', 'utf8', '-c', 'from faster_whisper.vad import get_vad_model'], { encoding: 'utf8', timeout: 120000 }).status === 0;
test('말 — VAD가 있으면 사인파 영상에서 말이 잡히지 않고, 없으면 그 항목만 못 잼으로 적는다', { skip: 없음 }, (t) => {
  const video = synthetic(t);
  const r = spawnSync(py, ['-I', '-X', 'utf8', tool, video, '--항목', '말', '--json'], { encoding: 'utf8', timeout: 300000, env: { ...process.env, SYNK_검사이력: '끔' } });
  assert.equal(r.status, 0, r.stderr);
  const n = lastJson(r.stdout).알림.find((x) => x.항목 === '말');
  if (VAD있음) assert.ok(n && !n.못잼 && n.말dB === null && n.꼬리 === null, JSON.stringify(n));
  else assert.ok(n && /faster-whisper VAD를 못 불렀다/.test(n.못잼 || ''), JSON.stringify(n));
});

// /아/, /이/, /우/의 공명 주파수로 배음을 섞는다. 실제 목소리나 선택 설치하는 음성 합성기 없이 VAD에 넣을 PCM을 만든다.
function 합성모음(음절수) {
  const rate = 16000;
  const pcm = Buffer.alloc(rate * 5 * 2);
  const vowels = [[730, 1090, 2440], [270, 2290, 3010], [300, 870, 2240]];
  const levels = [1, 0.6, 0.2], widths = [60, 90, 120];
  for (let syllable = 0; syllable < 음절수; syllable++) {
    const vowel = syllable % vowels.length;
    const weights = Array.from({ length: 34 }, (_, h) => vowels[vowel].reduce((sum, formant, k) => {
      const distance = ((h + 1) * 108 - formant) / widths[k];
      return sum + levels[k] / (1 + distance ** 2);
    }, 0));
    let phase = 0;
    for (let sample = 0; sample < 3400; sample++) {
      const fraction = sample / 3399;
      phase += 2 * Math.PI / rate * (113 - 12 * fraction + 9 * Math.sin(vowel * 0.7 + sample / rate * 8));
      const wave = weights.reduce((sum, amp, h) => sum + amp * Math.sin((h + 1) * phase), 0);
      const level = 5600 * Math.sin(Math.PI * fraction);
      pcm.writeInt16LE(Math.round(level * wave), 2 * (2400 + syllable * 3600 + sample));
    }
  }
  return pcm;
}

// 1초에 그림이 바뀐다. 앞 0.15초와 마지막 음절 뒤는 무음이다.
function 말영상(t, 음절수 = 20) {
  const root = path.join(__dirname, '..', '.tmp');
  fs.mkdirSync(root, { recursive: true });
  const dir = fs.mkdtempSync(path.join(root, 'speech-cut-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const video = path.join(dir, 'speech.mp4');
  execFileSync('ffmpeg', ['-v', 'error', '-y',
    '-f', 'lavfi', '-i', 'testsrc2=s=160x90:r=24:d=1', '-f', 'lavfi', '-i', 'color=white:s=160x90:r=24:d=4',
    '-f', 's16le', '-ar', '16000', '-ac', '1', '-i', 'pipe:0',
    '-filter_complex', '[0:v][1:v]concat=n=2:v=1:a=0[v]',
    '-map', '[v]', '-map', '2:a', '-t', '5', '-c:v', 'libx264', '-c:a', 'aac', video], { input: 합성모음(음절수) });
  return video;
}

const 말넘김자리 = (j) => j.걸림.filter((h) => h.항목 === '말넘김').map((h) => h.초);
const 영상지문 = (video) => createHash('sha256').update(fs.readFileSync(video)).digest('hex');

function 말검사(video, args = []) {
  const r = spawnSync(py, ['-I', '-X', 'utf8', tool, video, '--항목', '말넘김', '--json', ...args],
    { encoding: 'utf8', timeout: 120000, env: { ...process.env, SYNK_검사이력: '끔', SYNK_말시각: '' } });
  assert.equal(r.status, 0, r.stderr || r.stdout);
  const j = lastJson(r.stdout);
  assert.equal(j.못잼, undefined, JSON.stringify(j.못잼));
  return j;
}

test('말넘김은 말이 이어지는 자동 경계와 컷표 경계를 짚고, 말이 끝난 뒤의 컷은 지나간다', { skip: 없음 }, (t) => {
  t.diagnostic(VAD있음 ? '실제 silero VAD로 합성 음성을 검사한다' : 'VAD 패키지가 없어 못잼 폴백을 검사한다');
  const video = 말영상(t);
  const j = 말검사(video);
  assert.deepEqual(j.컷, [1]);
  if (!VAD있음) {
    assert.deepEqual(말넘김자리(j), []);
    assert.match(j.알림.find((n) => n.항목 === '말').못잼, /말넘김/);
    return;
  }
  assert.deepEqual(말넘김자리(j), [1]);
  assert.match(j.걸림[0].글, /silero VAD/i);
  assert.match(j.걸림[0].글, /점검표 10/);
  const onlyTable = 말검사(video, ['--항목', '말']);
  assert.deepEqual(onlyTable.걸림, []);
  assert.deepEqual(onlyTable.알림.map((n) => n.항목), ['말']);
  // 짧은 발화가 컷 전에 끝나 지나간 것이지, VAD 추론이 실패해 빈 목록이 된 것이 아님을 함께 본다(GA2)
  const short = 말검사(말영상(t, 2));
  assert.deepEqual(말넘김자리(short), []);
  const shortNote = short.알림.find((n) => n.항목 === '말넘김');
  assert.ok(shortNote && shortNote.못잼 === undefined && shortNote.근거 === 'silero VAD v6' && shortNote.잰경계 === 1, JSON.stringify(short.알림));
  assert.ok(!short.알림.some((n) => n.못잼), `VAD 실패 · 못잼 알림이 없어야 한다 — ${JSON.stringify(short.알림)}`);
  // 0.5초 경계는 화면만 보면 알 수 없다. 같은 영상 캐시를 읽더라도 새로 준 경계를 반영한다.
  assert.deepEqual(말넘김자리(말검사(video, ['--컷초', '0.5,1'])), [0.5, 1]);
  const sheet = path.join(path.dirname(video), 'cuts.json');
  fs.writeFileSync(sheet, JSON.stringify({ detail: [{ t: 0 }, { t: 0.5 }, { t: 1 }], end: 5 }));
  assert.deepEqual(말넘김자리(말검사(video, ['--컷표', sheet])), [0.5, 1]);
  // PCM 앞에 무음을 붙이지 않고 오디오 패킷의 재생 시각만 늦춘다. 그림의 1초 컷은 같은 자리에 있다.
  for (const [delay, expected] of [[0.5, [1, 2]], [1.25, [2]]]) {
    const delayed = path.join(path.dirname(video), `delay-${delay}.mp4`);
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', video, '-map', '0:v', '-map', '0:a', '-c', 'copy',
      '-bsf:a', `setts=pts=PTS-STARTPTS+${delay}/TB:dts=DTS-STARTDTS+${delay}/TB`, delayed]);
    const start = execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'a:0', '-show_entries', 'stream=start_time', '-of', 'csv=p=0', delayed], { encoding: 'utf8' });
    assert.equal(Number(start), delay);
    assert.deepEqual(말넘김자리(말검사(delayed, ['--컷초', '0.5,2'])), expected, `오디오 트랙이 ${delay}초에 시작`);
  }
  // 16kHz AAC 한 패킷은 64ms이다. 재생 중 80ms를 비우면 둘째 패킷이 0.064초 대신 0.144초에 온다.
  const gap = path.join(path.dirname(video), 'gap.mp4');
  const later = 'gte(PTS*TB\\,0.03)*0.08/TB';
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', video, '-map', '0:v', '-map', '0:a', '-c', 'copy',
    '-bsf:a', `setts=pts=PTS+${later}:dts=DTS+${later}`, gap]);
  const clock = (file) => 말넘김자리(말검사(file, ['--컷초', '0.375']));
  assert.deepEqual(clock(video), [0.38, 1]);
  assert.deepEqual(clock(gap), [1], '0.375초 컷은 실제 말 시작보다 이르다');
  const gapWords = { source_sha256: 영상지문(gap), words: [{ w: '앞.', s: 0.45, e: 0.9 }, { w: '뒤.', s: 1.1, e: 4.6 }] };
  const gapFile = path.join(path.dirname(gap), 'gap.words.json');
  fs.writeFileSync(gapFile, JSON.stringify(gapWords));
  const uncertain = 말검사(gap);
  assert.deepEqual(말넘김자리(uncertain), [1]);
  assert.ok(uncertain.알림.find((n) => n.항목 === '말넘김').낱말제외사유);
  fs.writeFileSync(gapFile, JSON.stringify({ ...gapWords, timebase: 'video' }));
  const aligned = 말검사(gap);
  assert.deepEqual(말넘김자리(aligned), []);
  assert.equal(aligned.알림.find((n) => n.항목 === '말넘김').근거, '받아쓰기 낱말 시각');
});

test('말넘김은 32ms 한 칸의 확률 흔들림은 잇고 0.256초 동안 쉰 두 발화는 가른다', { skip: 없음 }, (t) => {
  const video = 말영상(t);
  const delayed = path.join(path.dirname(video), 'shifted-vad.mp4');
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', video, '-map', '0:v', '-map', '0:a', '-c', 'copy',
    '-bsf:a', 'setts=pts=PTS-STARTPTS+1/TB:dts=DTS-STARTDTS+1/TB', delayed]);
  const code = [
    'import importlib.util, sys',
    'spec = importlib.util.spec_from_file_location("check", sys.argv[1])',
    'm = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)',
    `
import contextlib, io, json, subprocess
from unittest.mock import Mock, patch
import numpy as np

# 실제 두 FFmpeg 디코딩 결과가 같을 때만 같은 main 호출의 모델 계산을 한 번으로 줄인다.
calls = []
def model(pcm):
    calls.append(len(pcm))
    return np.full(len(pcm) // 512, 0.9, dtype=np.float32)

m.load_vad = lambda: (model, None)
for filename, expected in [(sys.argv[2], 1), (sys.argv[3], 2)]:
    calls.clear()
    output = io.StringIO()
    with contextlib.redirect_stdout(output):
        assert m.main([filename, "--항목", "말,말넘김", "--json"]) == 0
    measured = json.loads(output.getvalue())
    assert [note["항목"] for note in measured["알림"]] == ["말", "말넘김"]
    assert len(calls) == expected, (filename, calls)

# 길이가 같아도 표본 하나가 다른 입력은 구분하고, 실패한 추론은 같은 입력에서 재시도한다.
samples = np.zeros(1024, dtype=np.float32)
unchanged = samples.tobytes()
samples[-1] = 0.5
changed = samples.tobytes()
decoded = [subprocess.CompletedProcess([], 0, data, b"") for data in (unchanged, unchanged, changed, changed, changed)]
with patch.object(m.subprocess, "run", side_effect=decoded):
    previous = {}
    counter = Mock(side_effect=[[0.25], [0.75]])
    results = []
    for timeline in (False, True, True):
        probs, why = m.vad_probs(sys.argv[2], counter, timeline=timeline, previous=previous)
        assert why is None
        results.append(probs.tolist())
    assert results == [[0.25], [0.25], [0.75]] and counter.call_count == 2
    previous = {}
    retry = Mock(side_effect=[RuntimeError("test"), [0.5]])
    probs, why = m.vad_probs(sys.argv[2], retry, previous=previous)
    assert probs is None and "VAD 실패" in why
    probs, why = m.vad_probs(sys.argv[2], retry, timeline=True, previous=previous)
    assert why is None and probs.tolist() == [0.5] and retry.call_count == 2
`,
    'crosses = lambda end: bool(m.speech_cut_hits([(0, 24), (24, 48)], 24, [(0.22, end)], "VAD"))',
    'assert not crosses(1.45) and crosses(1.46)',   // 1초 컷 뒤 정확히 0.45초면 지나가고 넘었을 때만 확인한다.
    'for quiet in (1, 8):',   // 1초 컷은 31번째 32ms 칸 안에 있다(0.992~1.024초).
    '    probs = [0.9] * 31 + [0.0] * quiet + [0.9] * 60',
    '    assert len(m.speech_runs(probs)) == 1',   // 종전 말 표는 0.3초보다 짧은 쉼을 잇는다.
    '    m.vad_probs = lambda *_args, **_kwargs: (probs, None)',
    '    assert m.main([sys.argv[2], "--항목", "말,말넘김", "--json"]) == 0',
  ].join('\n');
  const r = spawnSync(py, ['-I', '-X', 'utf8', '-c', code, tool, video, delayed], { encoding: 'utf8',
    env: { ...process.env, SYNK_검사이력: '끔', SYNK_최종본캐시: '끔' } });
  assert.equal(r.status, 0, r.stderr);
  const positions = r.stdout.trim().split(/\r?\n/).map((s) => 말넘김자리(JSON.parse(s)));
  assert.deepEqual(positions, [[1], []]);
});

test('유효한 낱말만으로 말넘김을 재고 VAD 보완이나 말 표가 실패해도 그 판정을 보존한다', { skip: 없음 }, (t) => {
  const video = 말영상(t);
  const code = `
import contextlib, importlib.util, io, json, sys
from unittest.mock import Mock
spec = importlib.util.spec_from_file_location("check", sys.argv[1])
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)
m.load_vad = lambda: (object(), None)
m.speech_input_stamp = lambda *_: "stamp"
for items, compare, expected_calls in [
    ("말넘김", False, []), ("말넘김", True, [True]),
    ("말,말넘김", False, [False]), ("말,말넘김", True, [False, True]),
]:
    m.transcript_timing = lambda *_: ([(0.3, 2.0)], None, compare)
    m.vad_probs = Mock(side_effect=RuntimeError("decode failed"))
    output = io.StringIO()
    with contextlib.redirect_stdout(output):
        assert m.main([sys.argv[2], "--항목", items, "--json"]) == 0
    result = json.loads(output.getvalue())
    assert [call.kwargs["timeline"] for call in m.vad_probs.call_args_list] == expected_calls
    assert [(h["초"], h["값"]["근거"]) for h in result["걸림"]] == [(1, "받아쓰기 낱말 시각")]
    notes = {n["항목"]: n for n in result["알림"]}
    assert list(notes) == items.split(",")
    # 외부 예외 원문은 공개 기록에 싣지 않고 형 이름만 남긴다(GA8 · CA1 허용 목록)
    assert "decode failed" not in json.dumps(result, ensure_ascii=False)
    if "말" in notes:
        assert "RuntimeError" in notes["말"]["못잼"] and "건너뛰었다" not in notes["말"]["못잼"]
    assert ("RuntimeError" in notes["말넘김"].get("못잼", "")) == compare
    assert result["말입력지문"] == (None if expected_calls else "stamp")
`;
  execFileSync(py, ['-I', '-X', 'utf8', '-c', code, tool, video], {
    encoding: 'utf8', env: { ...process.env, SYNK_검사이력: '끔', SYNK_최종본캐시: '끔' },
  });
});

test('받아쓰기 줄의 실제 낱말 끝을 우선하며 같은 영상에서 낱말을 바꿔도 새 판정이 나온다', { skip: 없음 }, (t) => {
  const video = 말영상(t);
  const transcript = path.join(path.dirname(video), 'speech.words.json');
  const digest = 영상지문(video);
  const word = (start, end, text = 'word') => ({ word: text, start, end });
  const write = (groups, hash = digest) => fs.writeFileSync(transcript, JSON.stringify({
    ...(hash ? { source_sha256: hash } : {}),
    segments: groups.map((words) => ({ start: 0, end: 5, words })),
  }));
  // 받아쓰기 줄은 1초 전 끝나고 새 줄은 뒤에서 시작한다. VAD로는 하나로 이어진다.
  write([[word(0.22, 0.9)], [word(1.1, 4.6)]]);
  assert.deepEqual(말넘김자리(말검사(video)), []);
  write([[word(0.22, 0.8, 'Dr.'), word(1.2, 4.6)]]);   // 한 segment 안에서는 약어의 마침표와 0.4초 쉼을 지나 마지막 낱말까지 같은 줄이다.
  const j = 말검사(video);
  if (VAD있음) {
    assert.deepEqual(말넘김자리(j), [1]);
    assert.match(j.걸림[0].글, /받아쓰기 낱말 시각/);
    write([[word(0.22, 0.9)], [word(1.1, 4.6)]], null);
    const unsigned = 말검사(video);
    assert.deepEqual(말넘김자리(unsigned), [1], '지문 없는 자동 후보가 최신이어도 VAD를 쓴다');
    assert.ok(unsigned.알림.find((n) => n.항목 === '말넘김').낱말제외사유);
    const previousRender = new Date(fs.statSync(video).mtimeMs - 10000);
    fs.utimesSync(transcript, previousRender, previousRender);
    const explicitlySelected = path.join(path.dirname(video), 'final-asr.json');
    fs.renameSync(transcript, explicitlySelected);
    const selected = 말검사(video, ['--받아쓰기', explicitlySelected]);
    assert.deepEqual(말넘김자리(selected), []);
    assert.equal(selected.알림.find((n) => n.항목 === '말넘김').근거, '받아쓰기 낱말 시각', '직접 고른 final-asr.json의 segments를 읽는다');
    const flat = `${video}.words.json`;
    const words = [{ w: '첫줄.', s: 0.22, e: 0.99 }, { w: '다음줄.', s: 1.01, e: 4.6 }];
    fs.writeFileSync(flat, JSON.stringify(words));
    const legacyFlat = 말검사(video, ['--받아쓰기', flat]);
    assert.deepEqual(말넘김자리(legacyFlat), []);
    assert.equal(legacyFlat.알림.find((n) => n.항목 === '말넘김').근거, '받아쓰기 낱말 시각');
    fs.writeFileSync(flat, JSON.stringify({ source_sha256: digest, words }));
    const afterPeriod = 말검사(video);
    assert.deepEqual(말넘김자리(afterPeriod), []);
    assert.equal(afterPeriod.알림.find((n) => n.항목 === '말넘김').근거, '받아쓰기 낱말 시각');
    fs.writeFileSync(flat, JSON.stringify({ source_sha256: digest, words: [{ w: '같은', s: 0.22, e: 0.99 }, { w: '줄.', s: 1.01, e: 4.6 }] }));
    assert.deepEqual(말넘김자리(말검사(video)), [1]);
    fs.writeFileSync(flat, `{"source_sha256":"${digest}","words":[{"w":"범위 밖","s":0,"e":${'9'.repeat(400)}}]}`);
    assert.match(말검사(video).걸림[0].글, /silero VAD/i, '부동소수점으로 바꿀 수 없는 시각도 VAD로 다시 잰다');
    const twoMeanings = path.join(path.dirname(video), 'two.json');
    const namedVideo = path.join(path.dirname(video), 'word_segments.mp4');
    fs.copyFileSync(video, namedVideo);
    fs.writeFileSync(twoMeanings, JSON.stringify({ words: [word(0.3, 0.7)], word_segments: [word(0.6, 2)] }));
    for (const [format, hits] of [['단일', []], ['모음', [1]]]) {
      const result = 말검사(namedVideo, ['--받아쓰기', twoMeanings, '--받아쓰기형식', format]);
      assert.deepEqual(말넘김자리(result), hits, format);
      assert.equal(result.알림.find((n) => n.항목 === '말넘김').근거, '받아쓰기 낱말 시각');
    }
    const wordsVideo = path.join(path.dirname(video), 'words.mp4');
    fs.copyFileSync(video, wordsVideo);
    fs.writeFileSync(twoMeanings, JSON.stringify({ source: 'other.mp4', words: [word(0.3, 0.7)], take: [word(2, 3)] }));
    const conflict = 말검사(wordsVideo, ['--받아쓰기', twoMeanings, '--받아쓰기형식', '모음']);
    assert.deepEqual(말넘김자리(conflict), [1], '다른 원본의 짧은 어절을 버리고 실제 발화가 넘는 컷을 짚는다');
    assert.match(conflict.걸림[0].글, /silero VAD/i);
    assert.ok(conflict.알림.find((n) => n.항목 === '말넘김').낱말제외사유);
    const isolated = path.join(path.dirname(video), 'scope');
    fs.mkdirSync(isolated);
    const clip = path.join(isolated, 'text.mp4');
    fs.copyFileSync(video, clip);
    const ambiguous = path.join(isolated, 'legacy.json');
    fs.writeFileSync(ambiguous, JSON.stringify({
      segments: [{ text: '앞', start: 0.1, end: 0.2 }, { word: null, text: '끝', words: null }],
      words: [word(0.3, 0.7)],
    }));
    const layoutResult = 말검사(clip, ['--받아쓰기', ambiguous]);
    fs.writeFileSync(path.join(isolated, 'text.words.json'), JSON.stringify({
      source: 'text.mp4', source_sha256: digest, timebase: 'unknown', text: { timebase: 'video', words: [word(0.3, 0.7)] },
    }));
    const bindingResult = 말검사(clip);
    for (const result of [layoutResult, bindingResult]) {
      assert.deepEqual(말넘김자리(result), [1], '소유나 시간 기준이 불분명하면 실제 발화가 넘는 1초 컷을 짚는다');
      assert.match(result.걸림[0].글, /silero VAD/i);
      assert.ok(result.알림.find((n) => n.항목 === '말넘김').낱말제외사유);
    }
  } else {
    assert.deepEqual(말넘김자리(j), []);
    assert.match(j.알림.find((n) => n.항목 === '말').못잼, /말넘김/);
  }
  // 이미 VAD·낱말 결과가 캐시에 있어도 패키지를 못 부르는 환경이면 같은 알림 한 줄만 남는다.
  // 그 전에 자동 탐색 첫 자리(speech.words.json)에 이 영상 지문이 맞는 온전한 전사가 실제로 있고 채택됨을 확인한다(GA3) — 전사가 없어서 한 줄이 된 것이 아니게
  write([[word(0.22, 0.9)], [word(1.1, 4.6)]]);
  const found = spawnSync(py, ['-I', '-X', 'utf8', '-c', [
    'import importlib.util, json, sys',
    'spec = importlib.util.spec_from_file_location("check", sys.argv[1]); m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)',
    'print(json.dumps(m.transcript_timing(sys.argv[2], None, 5)))',
  ].join('\n'), tool, video], { encoding: 'utf8' });
  assert.equal(found.status, 0, found.stderr);
  assert.deepEqual(JSON.parse(found.stdout), [[[0.22, 0.9], [1.1, 4.6]], null, false], '자동 탐색 경로의 전사를 그대로 채택한다');
  if (VAD있음) assert.equal(말검사(video).알림.find((n) => n.항목 === '말넘김').근거, '받아쓰기 낱말 시각', 'VAD가 있으면 그 전사로 잰다');
  const noPackage ='import runpy, sys; sys.modules["faster_whisper.vad"] = None; sys.argv = sys.argv[1:]; runpy.run_path(sys.argv[0], run_name="__main__")';
  const missing = spawnSync(py, ['-I', '-X', 'utf8', '-c', noPackage, tool, video, '--항목', '말넘김', '--json'],
    { encoding: 'utf8', env: { ...process.env, SYNK_검사이력: '끔', SYNK_말시각: '' } });
  assert.equal(missing.status, 0, missing.stderr);
  const skipped = lastJson(missing.stdout);
  assert.deepEqual(말넘김자리(skipped), []);
  assert.deepEqual(skipped.알림.map((n) => n.항목), ['말']);
  assert.match(skipped.알림[0].못잼, /faster-whisper VAD.*말넘김/);
});

test('지문이 맞는 전사 내 일부 구간의 낱말 시각 누락 시 VAD가 누락된 경계의 말넘김을 잡는다(GB1)', { skip: 없음 }, (t) => {
  const video = 말영상(t);
  const transcript = path.join(path.dirname(video), 'speech.words.json');
  const save = (words) => fs.writeFileSync(transcript, JSON.stringify({ source_sha256: 영상지문(video), segments: [{ start: 0, end: 5, words }] }));
  // 1초 경계를 넘는 대사의 낱말만 시각을 비운다. 시각이 남은 앞 낱말은 컷 전에 끝난다
  save([{ word: '앞', start: 0.2, end: 0.6 }, { word: '넘는' }, { word: '말' }]);
  const partial = 말검사(video);
  if (!VAD있음) {
    assert.deepEqual(말넘김자리(partial), []);
    return;
  }
  assert.deepEqual(말넘김자리(partial), [1], '시각이 남은 일부 낱말만으로 걸림 없이 지나가지 않는다');
  const note = partial.알림.find((n) => n.항목 === '말넘김');
  assert.equal(note.근거, '받아쓰기 낱말 시각 + silero VAD v6');
  assert.equal(note.못잼, undefined);
  assert.match(partial.걸림[0].글, /silero VAD/);
  // 모든 낱말에 시각이 있는 온전한 표는 그 표만으로 잰다(기존 계약)
  fs.writeFileSync(transcript, JSON.stringify({ source_sha256: 영상지문(video), segments: [
    { start: 0, end: 0.9, words: [{ word: '앞', start: 0.2, end: 0.6 }] }, { start: 1, end: 5, words: [{ word: '뒤', start: 1.1, end: 4.6 }] }] }));
  const whole = 말검사(video);
  assert.deepEqual(말넘김자리(whole), []);
  assert.equal(whole.알림.find((n) => n.항목 === '말넘김').근거, '받아쓰기 낱말 시각');
});

test('VAD 구현 파일이 바뀌면 모델 바이트와 전사가 같아도 정밀 지문이 달라 옛 캐시를 쓰지 않는다(GB2)', { skip: !그림라이브러리 }, () => {
  const code = `
import contextlib, importlib.util, io, os, sys, tempfile, types
from pathlib import Path
spec = importlib.util.spec_from_file_location("check", sys.argv[1]); m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
with tempfile.TemporaryDirectory() as folder:
    folder = Path(folder)
    model_file = folder / "vad.onnx"
    model_file.write_bytes(b"same model bytes")
    impl = folder / "fake_vad_impl.py"
    impl.write_text("class FakeVAD:\\n    def __call__(self, pcm):\\n        return []\\n", encoding="utf-8")
    spec2 = importlib.util.spec_from_file_location("fake_vad_impl", impl)
    mod = importlib.util.module_from_spec(spec2); sys.modules["fake_vad_impl"] = mod; spec2.loader.exec_module(mod)
    model = mod.FakeVAD()
    model.session = types.SimpleNamespace(_model_path=str(model_file))
    words = [[], None, False]
    first = m.speech_input_stamp(model, None, words)
    assert first and first == m.speech_input_stamp(model, None, words), "같은 입력이면 같은 지문"
    impl.write_text("class FakeVAD:\\n    def __call__(self, pcm):\\n        return [0.9] * (len(pcm) // 512)\\n", encoding="utf-8")
    second = m.speech_input_stamp(model, None, words)
    assert second and second != first, "VAD 구현 파일이 바뀌면 지문이 달라진다"
    # 올리기 전 검사의 로컬 관측 캐시도 구현 파일을 지켜본다
    os.environ["SYNK_VAD_CACHE_INPUTS"] = "1"
    err = io.StringIO()
    with contextlib.redirect_stderr(err):
        m.speech_input_stamp(model, None, words)
    assert str(impl) in err.getvalue().replace("\\\\\\\\", "\\\\"), err.getvalue()
    del os.environ["SYNK_VAD_CACHE_INPUTS"]
try:
    from faster_whisper.vad import get_vad_model
except Exception:
    pass
else:
    assert m.speech_input_stamp(get_vad_model(), None, [[], None, False]), "실제 silero VAD 모델도 지문을 낸다(캐시가 계속 쓰인다)"
`;
  const r = spawnSync(py, ['-I', '-X', 'utf8', '-c', code, tool], { encoding: 'utf8', timeout: 120000 });
  assert.equal(r.status, 0, r.stderr);
});

test('VAD 모델을 못 열 때 오류 글의 사용자 홈 절대 경로를 알림 · JSON에 남기지 않는다(GB4)', { skip: 없음 }, (t) => {
  const video = 말영상(t);
  const code = `
import contextlib, importlib.util, io, json, sys, types
spec = importlib.util.spec_from_file_location("check", sys.argv[1]); m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
package = types.ModuleType("faster_whisper"); package.__path__ = []
fake = types.ModuleType("faster_whisper.vad")
sys.modules["faster_whisper"], sys.modules["faster_whisper.vad"] = package, fake
for missing in ["C:\\\\Users\\\\홍 길동\\\\AppData\\\\Local\\\\silero_vad_v6.onnx", "/home/someone/.cache/silero_vad_v6.onnx",
                "/Users/someone/Library/silero_vad_v6.onnx", "\\\\\\\\pc\\\\share\\\\silero_vad_v6.onnx"]:
    def get_vad_model(missing=missing):
        raise FileNotFoundError(2, "No such file or directory", missing)
    fake.get_vad_model = get_vad_model
    output = io.StringIO()
    with contextlib.redirect_stdout(output):
        assert m.main([sys.argv[2], "--항목", "말,말넘김", "--json"]) == 0
    result = json.loads(output.getvalue())
    result.pop("파일")   # 영상 경로 자체는 올리기 전 검사가 기록 전에 뺀다
    text = json.dumps(result, ensure_ascii=False)
    for secret in ("홍 길동", "someone", "Users", "/home", "AppData", "share"):
        assert secret not in text, (secret, text)
    assert "FileNotFoundError" in text and "<경로>/silero_vad_v6.onnx" in text, text
assert m.mask_paths("open D:/SYNK/out/a.mp4 failed: [Errno 13] '/tmp/x y/b.onnx'") == "open <경로>/a.mp4 failed: [Errno 13] '<경로>/b.onnx'"
assert m.mask_paths("1/8초 · 3:4 · https://example.com/a") == "1/8초 · 3:4 · https://example.com/a"
`;
  const r = spawnSync(py, ['-I', '-X', 'utf8', '-c', code, tool, video], { encoding: 'utf8', timeout: 120000,
    env: { ...process.env, SYNK_검사이력: '끔', SYNK_최종본캐시: '끔', SYNK_말시각: '' } });
  assert.equal(r.status, 0, r.stderr);
});

test('관문 판은 59.94fps 4.35435초 컷표 경계의 말넘김을 반올림 오차로 앞 컷에 붙이지 않고 뒤 컷에 붙인다(GB5)', { skip: !그림라이브러리 }, () => {
  const code = `
import importlib.util, json, sys, tempfile
from pathlib import Path
def load(name, file):
    spec = importlib.util.spec_from_file_location(name, file); mod = importlib.util.module_from_spec(spec); spec.loader.exec_module(mod); return mod
check, gate = load("check", sys.argv[1]), load("gate", sys.argv[2])
table = {"detail": [{"cut": "A", "t": 0}, {"cut": "B", "t": 4.35435}, {"cut": "C", "t": 6.5}], "end": 8}
with tempfile.TemporaryDirectory() as folder:
    sheet = Path(folder) / "cuts.json"
    sheet.write_text(json.dumps(table), encoding="utf-8")
    passed = check.컷표컷초(str(sheet))
assert passed == "4.354,6.500", passed
fps = check.FPS
frame = int(round(float(passed.split(",")[0]) * fps))   # 최종본검사 msegs와 같은 셈
hit = {"항목": "말넘김", "초": round(frame / fps, 2), "끝초": 5.0}
assert (frame + 0.5) / fps < 4.35435, "장 한가운데가 실제 경계보다 앞선다(예전 판정은 A)"
times = [(c, *tt) for c, tt in zip("ABC", gate.컷시간(table))]
assert gate.걸림컷(hit, times, fps) == "B", gate.걸림컷(hit, times, fps)
assert gate.걸림컷({"항목": "말넘김", "초": 6.5, "끝초": 7}, times, fps) == "C"
assert gate.걸림컷({"항목": "말넘김", "초": round(103 / fps, 2), "끝초": 5}, times, fps) == "B", "찾은 경계에 합쳐진 3장 안의 컷표 경계"
assert gate.걸림컷({"항목": "말넘김", "초": 2.0, "끝초": 3}, times, fps) == "A", "컷표 경계에서 먼 찾은 경계는 장 한가운데로"
assert gate.걸림컷({"항목": "굳음", "초": 4.0, "끝초": 4.3}, times, fps) == "A", "다른 항목은 가운데 시각 그대로"
`;
  const r = spawnSync(py, ['-I', '-X', 'utf8', '-c', code, tool, path.join(path.dirname(tool), '영상관문판.py')], { encoding: 'utf8', timeout: 120000 });
  assert.equal(r.status, 0, r.stderr);
});

test('말넘김은 반올림 전 말끝 시각을 0.45초 문턱에 견준다 — 0.25초 컷 · 0.704초 말끝(0.454초)을 잡는다(GB6)', { skip: 없음 }, (t) => {
  const video = 말영상(t);
  const code = `
import contextlib, importlib.util, io, json, sys
import numpy as np
spec = importlib.util.spec_from_file_location("check", sys.argv[1]); m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
probs = [0.9] * 22 + [0.0] * 134   # 32ms 칸 22개 — 말끝 0.704초
exact = m.speech_runs(probs, join=m.SPEECH_CUT_JOIN, digits=None)
assert len(exact) == 1 and abs(exact[0][1] - 0.704) < 1e-9, exact
hits = m.speech_cut_hits([(0, 6), (6, 48)], 24, exact, "silero VAD v6")
assert [h["초"] for h in hits] == [0.25] and hits[0]["값"]["넘긴초"] == 0.454, hits
assert m.speech_runs(probs) == [(0.0, 0.7)], "말 표의 표시 형식은 소수 둘째 자리 그대로"
assert not m.speech_cut_hits([(0, 6), (6, 48)], 24, m.speech_runs(probs, join=m.SPEECH_CUT_JOIN), "VAD"), "반올림한 시각으로는 빠지던 자리"
m.load_vad = lambda: ((lambda pcm: pcm), None)
m.vad_probs = lambda *_a, **_k: (np.asarray(probs, np.float32), None)
output = io.StringIO()
with contextlib.redirect_stdout(output):
    assert m.main([sys.argv[2], "--항목", "말넘김", "--컷초", "0.25", "--json"]) == 0
result = json.loads(output.getvalue())
said = [h for h in result["걸림"] if h["항목"] == "말넘김"]
assert [h["초"] for h in said] == [0.25], said
assert said[0]["끝초"] == 0.7 and "0.70초까지 0.454초" in said[0]["글"], said   # 넘긴 길이는 셋째 자리 올림(GA4)
# 컷표 경계 하나가 그대로 경계가 되면 걸림에 정수 장 · 입력 순번이 실린다(GA5 · GA9)
assert said[0]["장"] == 6 and said[0]["원본경계순번"] == [0] and said[0]["자동경계"] is False, said
`;
  const r = spawnSync(py, ['-I', '-X', 'utf8', '-c', code, tool, video], { encoding: 'utf8', timeout: 120000,
    env: { ...process.env, SYNK_검사이력: '끔', SYNK_최종본캐시: '끔', SYNK_말시각: '' } });
  assert.equal(r.status, 0, r.stderr);
});

const 파이썬 = (code, ...args) => spawnSync(py, ['-I', '-X', 'utf8', '-c', code, tool, ...args], { encoding: 'utf8', timeout: 120000 });

test('관문 판은 말넘김 컷표 경계를 검사가 실제로 합치는 정수 3장 거리로만 뒤 컷에 붙인다 — 4장 떨어진 경계는 앞 컷(GA1), 정확히 3장은 뒤 컷(GA6)', { skip: !그림라이브러리 }, () => {
  const r = 파이썬(String.raw`
import importlib.util, json, sys, tempfile
from pathlib import Path
def load(name, file):
    spec = importlib.util.spec_from_file_location(name, file); mod = importlib.util.module_from_spec(spec); spec.loader.exec_module(mod); return mod
check, gate = load("check", sys.argv[1]), load("gate", str(Path(sys.argv[1]).with_name("영상관문판.py")))
fps = check.FPS

def case(b_start, auto):
    """컷표 B 시작 b_start · 영상에서 찾은 경계 auto(장) → (검사가 컷표 경계를 합쳤는가, 걸림컷 판정)"""
    table = {"detail": [{"cut": "A", "t": 0}, {"cut": "B", "t": b_start}, {"cut": "C", "t": 7.5}], "end": 9}
    with tempfile.TemporaryDirectory() as folder:
        sheet = Path(folder) / "cuts.json"
        sheet.write_text(json.dumps(table), encoding="utf-8")
        passed = check.컷표컷초(str(sheet))
    extra = [int(round(float(x) * fps)) for x in passed.split(",") if x.strip()]   # 최종본검사 msegs와 같은 셈
    n = int(9 * fps)
    bounds = [a for a, _ in check.merged_segs([auto], extra, n)]
    hit = {"항목": "말넘김", "초": round(auto / fps, 2), "끝초": round(auto / fps + 1, 2)}
    times = [(c, *tt) for c, tt in zip("ABC", gate.컷시간(table))]
    return extra[0], extra[0] not in bounds, gate.걸림컷(hit, times, fps)

# GA1: B 4.020683초 → 넘긴 4.021초 → 97장, 찾은 경계 93장(4장 앞, 합치지 않음). 부동소수 거리 96.496 − 93 = 3.496이라 예전엔 B에 붙었다
frame, merged, cut = case(4.020683, 93)
assert frame == 97 and not merged and abs(4.020683 * fps - 93) <= 3.5, (frame, merged)
assert cut == "A", cut
# GA6: B 4.35435초 → 넘긴 4.354초 → 104장, 찾은 경계 101장(정수 3장, 합침). 부동소수 거리 104.504 − 101 = 3.504라 예전엔 A에 붙었다
frame, merged, cut = case(4.35435, 101)
assert frame == 104 and merged and abs(4.35435 * fps - 101) > 3.5, (frame, merged)
assert cut == "B", cut
# 판정은 검사의 합침과 1장도 어긋나지 않는다 — 컷표 경계 근처 시각 · 앞뒤 6장 안의 찾은 경계를 모두 훑는다
for k in range(0, 2400, 31):
    b_start = 4.0 + k / 10000
    cf = int(round(float(f"{b_start:.3f}") * fps))
    for auto in range(cf - 6, cf + 7):
        frame, merged, cut = case(b_start, auto)
        want = "B" if merged or auto >= frame else "A"
        assert cut == want, (b_start, auto, frame, merged, cut)
`);
  assert.equal(r.status, 0, r.stderr);
});

test('말넘김은 정확히 0.45초 넘김을 부동소수 오차로 걸지 않고 0.454초는 건다(GA2)', { skip: !그림라이브러리 }, () => {
  const r = 파이썬(String.raw`
import importlib.util, sys
spec = importlib.util.spec_from_file_location("check", sys.argv[1]); m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
end = 350 * 0.032
assert end - 258 / 24 > m.SPEECH_CUT_SEC, "부동소수로는 0.45를 살짝 넘는다(재현 조건)"
assert not m.speech_cut_hits([(0, 258), (258, 400)], 24, [(10.0, end)], "VAD"), "정확히 0.45초는 지나간다"
hits = m.speech_cut_hits([(0, 6), (6, 48)], 24, [(0.0, 0.704)], "VAD")
assert [h["초"] for h in hits] == [0.25] and hits[0]["값"]["넘긴초"] == 0.454, hits
`);
  assert.equal(r.status, 0, r.stderr);
});

test('onnxruntime 파일이나 판만 바뀌어도 정밀 지문이 달라지고 관측 목록과 해시 입력이 같은 목록이다(GA3)', { skip: !그림라이브러리 }, () => {
  const r = 파이썬(String.raw`
import contextlib, importlib.util, io, json, os, sys, tempfile, types
from pathlib import Path
spec = importlib.util.spec_from_file_location("check", sys.argv[1]); m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
with tempfile.TemporaryDirectory() as folder:
    folder = Path(folder)
    model_file = folder / "vad.onnx"
    model_file.write_bytes(b"same model bytes")
    impl = folder / "fake_vad_impl_ga3.py"
    impl.write_text("class FakeVAD:\n    pass\n", encoding="utf-8")
    spec2 = importlib.util.spec_from_file_location("fake_vad_impl_ga3", impl)
    mod = importlib.util.module_from_spec(spec2); sys.modules["fake_vad_impl_ga3"] = mod; spec2.loader.exec_module(mod)
    model = mod.FakeVAD()
    model.session = types.SimpleNamespace(_model_path=str(model_file))
    ort_file = folder / "onnxruntime_pybind11_state.pyd"
    ort_file.write_bytes(b"runtime one")
    ort = types.ModuleType("onnxruntime"); ort.__file__ = str(ort_file); ort.__version__ = "1.0.0"
    saved = {k: sys.modules.get(k) for k in m.VAD_RUNTIME_MODULES}
    for k in m.VAD_RUNTIME_MODULES:
        sys.modules.pop(k, None)
    sys.modules["onnxruntime"] = ort
    try:
        words = [[], None, False]
        first = m.speech_input_stamp(model, None, words)
        assert first and first == m.speech_input_stamp(model, None, words)
        ort_file.write_bytes(b"runtime two")   # ONNX Runtime 파일만 바뀐다(크기 같음)
        second = m.speech_input_stamp(model, None, words)
        assert second and second != first, "onnxruntime 파일이 바뀌면 지문이 달라진다"
        ort.__version__ = "1.0.1"
        third = m.speech_input_stamp(model, None, words)
        assert third and third != second, "onnxruntime 판이 바뀌면 지문이 달라진다"
        files = m.vad_input_files(str(model_file), m.vad_source_files(model))
        assert str(ort_file) in files and os.path.abspath(m.__file__) in files, files
        os.environ["SYNK_VAD_CACHE_INPUTS"] = "1"
        err = io.StringIO()
        with contextlib.redirect_stderr(err):
            m.speech_input_stamp(model, None, words)
        del os.environ["SYNK_VAD_CACHE_INPUTS"]
        line = [l for l in err.getvalue().splitlines() if l.startswith("SYNK_VAD_CACHE_INPUTS=")][-1]
        reported = [row[0] for row in json.loads(line.split("=", 1)[1])]
        assert reported == files, (reported, files)
    finally:
        for k, v in saved.items():
            if v is None:
                sys.modules.pop(k, None)
            else:
                sys.modules[k] = v
`);
  assert.equal(r.status, 0, r.stderr);
});

test('경로 가림은 따옴표 안팎의 O\'Connor · O"Brien 같은 이름에서 끊기지 않고 OSError의 파일 이름도 가린다(GA5)', { skip: !그림라이브러리 }, () => {
  const r = 파이썬(String.raw`
import importlib.util, sys
spec = importlib.util.spec_from_file_location("check", sys.argv[1]); m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
cases = {
    'open "/home/O\'Connor/.cache/silero_vad_v6.onnx" failed': 'open "<경로>/silero_vad_v6.onnx" failed',
    "open '/home/O\"Brien/a.onnx' failed": "open '<경로>/a.onnx' failed",
    'open "C:\\Users\\O\'Connor\\AppData\\model.onnx" failed': 'open "<경로>/model.onnx" failed',
    "open /home/O'Connor/.cache/silero_vad_v6.onnx, again": "open <경로>/silero_vad_v6.onnx, again",
    "(C:/Users/O'Connor/x y.onnx)": None,   # 공백 뒤는 파일 이름 조각만 남는다 — 사람 이름 · 중간 경로는 없어야 한다
}
for text, want in cases.items():
    got = m.mask_paths(text)
    for secret in ("O'Connor", 'O"Brien', "Connor", "Brien", ".cache", "AppData", "Users", "/home"):
        assert secret not in got, (text, got)
    if want is not None:
        assert got == want, (text, got)
for name in ("/home/O'Connor/.cache/silero_vad_v6.onnx", "C:\\Users\\O'Connor\\App Data\\model.onnx", "/home/O\"Brien/a b/a.onnx"):
    error = FileNotFoundError(2, "No such file or directory", name, None)
    got = m.mask_paths(error)
    assert "Connor" not in got and "Brien" not in got and "App Data" not in got and ".cache" not in got, got
    assert "<경로>/" + name.replace("\\", "/").rsplit("/", 1)[1] in got, got
    got = m.error_text(error, 400)
    assert got.startswith("FileNotFoundError: ") and "Connor" not in got and "Brien" not in got, got
error = OSError(13, "Permission denied", "/home/O'Connor/a.onnx", None, "/home/O'Connor/b.onnx")
got = m.mask_paths(error)
assert "Connor" not in got and "<경로>/a.onnx" in got and "<경로>/b.onnx" in got, got
`);
  assert.equal(r.status, 0, r.stderr);
});

test('말넘김 걸림은 합쳐진 컷표 경계의 입력 순번을 모두 실어 관문 판이 관련 컷 모두에 붙인다(GA5 · GA9)', { skip: !그림라이브러리 }, () => {
  const r = 파이썬(String.raw`
import importlib.util, json, sys, tempfile
from pathlib import Path
def load(name, file):
    spec = importlib.util.spec_from_file_location(name, file); mod = importlib.util.module_from_spec(spec); spec.loader.exec_module(mod); return mod
check, gate = load("check", sys.argv[1]), load("gate", str(Path(sys.argv[1]).with_name("영상관문판.py")))
fps = check.FPS

def passed_of(table):
    with tempfile.TemporaryDirectory() as folder:
        sheet = Path(folder) / "cuts.json"
        sheet.write_text(json.dumps(table), encoding="utf-8")
        return check.컷표컷초(str(sheet))

def attach(table, names, auto, run):
    """컷표 · 찾은 경계 · 말 구간 하나 → (걸림, 걸림컷들)"""
    extra = [int(round(float(x) * fps)) for x in passed_of(table).split(",") if x.strip()]   # 최종본검사 extra_frames와 같은 셈
    n = int(float(table["end"]) * fps)
    bounds = check.merged_bounds(auto, extra, n)
    assert [f for f, _, _ in bounds] == [a for a, _ in check.merged_segs(auto, extra, n)][1:], "merged_segs와 같은 경계"
    hits = check.speech_cut_hits(check.merged_segs(auto, extra, n), fps, [run], "VAD", bounds)
    times = [(c, *tt) for c, tt in zip(names, gate.컷시간(table))]
    return hits, [gate.걸림컷들(h, times, fps) for h in hits]

# ① 59.94fps 편집 B=4.020초(96장)가 A 안의 찾은 경계 93장에 합쳐진다 → B(경계 뒤 컷)와 A(경계 앞 컷) 모두
table = {"detail": [{"cut": "A", "t": 0}, {"cut": "B", "t": 4.020}, {"cut": "C", "t": 7.5}], "end": 9}
hits, cuts = attach(table, "ABC", [93], (3.0, 5.0))
assert [(h["장"], h["자동경계"], h["원본경계순번"]) for h in hits] == [(93, True, [0])], hits
assert cuts == [[("B", False), ("A", True)]], cuts
# ② X=100장 · B=104장이 모두 찾은 경계 101장에 합쳐진다 → X와 B 모두(B만 다시 검수해도 경고가 남는다)
table = {"detail": [{"cut": "A", "t": 0}, {"cut": "X", "t": 100 / 24}, {"cut": "B", "t": 104 / 24}, {"cut": "C", "t": 7.5}], "end": 9}
hits, cuts = attach(table, "AXBC", [101], (3.5, 5.0))
assert [(h["장"], h["원본경계순번"]) for h in hits] == [(101, [0, 1])], hits
assert cuts == [[("X", False), ("B", False)]], cuts
# 관문 판 최종본받기 — --컷 B로 B만 고른 다시 검수에서도 B에 말넘김 세부 경고가 붙는다
with tempfile.TemporaryDirectory() as folder:
    out = Path(folder)
    (out / "최종본검사.json").write_text(json.dumps({"fps": fps, "걸림": hits}, ensure_ascii=False), encoding="utf-8")
    class Done:
        def wait(self, timeout=None): return 0
    gate.영상정보 = lambda _p: (160, 90, 24.0, 9.0)
    숫자, 편항목, 도구, 못함 = {"B": {}}, [], [], []
    gate.최종본받기(Done(), out, Path("final.mp4"), table, list("AXBC"), 숫자, [], [], 편항목, 도구, 못함)
    assert 숫자["B"]["최종본"] and 숫자["B"]["최종본"][0].startswith("말넘김 · "), 숫자
    assert not 편항목 and not 못함, (편항목, 못함)
    숫자 = {"A": {}, "B": {}}
    (out / "최종본검사.json").write_text(json.dumps({"fps": fps, "걸림": attach({"detail": [{"cut": "A", "t": 0}, {"cut": "B", "t": 4.020}, {"cut": "C", "t": 7.5}], "end": 9}, "ABC", [93], (3.0, 5.0))[0]}, ensure_ascii=False), encoding="utf-8")
    gate.최종본받기(Done(), out, Path("final.mp4"), {"detail": [{"cut": "A", "t": 0}, {"cut": "B", "t": 4.020}, {"cut": "C", "t": 7.5}], "end": 9}, list("ABC"), 숫자, [], [], [], [], [])
    assert 숫자["B"]["최종본"][0].startswith("말넘김 · ") and 숫자["A"]["최종본"][0].startswith("말넘김(경계 앞 컷"), 숫자
# ③ 컷표 경계끼리 3장 안(96 · 98장) → 한 경계에 두 순번, 찾은 경계가 없으니 앞 컷은 붙지 않는다
table = {"detail": [{"cut": "A", "t": 0}, {"cut": "B", "t": 4.0}, {"cut": "C", "t": 4.1}, {"cut": "D", "t": 7.5}], "end": 9}
hits, cuts = attach(table, "ABCD", [], (3.0, 5.0))
assert [(h["장"], h["자동경계"], h["원본경계순번"]) for h in hits] == [(96, False, [0, 1])] and cuts == [[("B", False), ("C", False)]], (hits, cuts)
# ④ 같은 장에 떨어진 두 컷
table = {"detail": [{"cut": "A", "t": 0}, {"cut": "B", "t": 4.0}, {"cut": "C", "t": 4.0}, {"cut": "D", "t": 7.5}], "end": 9}
hits, cuts = attach(table, "ABCD", [], (3.0, 5.0))
assert [h["원본경계순번"] for h in hits] == [[0, 1]] and cuts == [[("B", False), ("C", False)]], (hits, cuts)
# ⑤ 시각 없는 컷(B) 뒤의 순번은 시각 있는 컷만 센다 — 순번 1은 D다(C가 아니다)
table = {"detail": [{"cut": "A", "t": 0}, {"cut": "B"}, {"cut": "C", "t": 4.0}, {"cut": "D", "t": 6.0}], "end": 8}
assert passed_of(table) == "4.000,6.000"
times = [(c, *tt) for c, tt in zip("ABCD", gate.컷시간(table))]
assert [(i, c) for i, c, _ in gate.컷표순번(times)] == [(0, "C"), (1, "D")]
hits, cuts = attach(table, "ABCD", [], (5.5, 7.0))
assert [h["원본경계순번"] for h in hits] == [[1]] and cuts == [[("D", False)]], (hits, cuts)
# ⑥ 범위 밖(2 <= e <= n - 2 밖) 컷표 경계는 어디에도 귀속하지 않는다
assert check.merged_bounds([50], [1, 51, 200], 200) == [(50, True, [1])]
# ⑦ 옛 결과(원본경계순번 · 장 없음)는 예전 걸림컷 길로 같은 컷에 붙는다
table = {"detail": [{"cut": "A", "t": 0}, {"cut": "B", "t": 4.35435}, {"cut": "C", "t": 6.5}], "end": 8}
times = [(c, *tt) for c, tt in zip("ABC", gate.컷시간(table))]
old = {"항목": "말넘김", "초": round(104 / fps, 2), "끝초": 5.0}
assert gate.걸림컷들(old, times, fps) == [("B", False)] == [(gate.걸림컷(old, times, fps), False)]
assert gate.걸림컷들({"항목": "굳음", "초": 4.0, "끝초": 4.3}, times, fps) == [("A", False)]
assert gate.걸림컷들({"항목": "말넘김", "초": 2.0, "끝초": 3, "장": 48, "자동경계": True, "원본경계순번": []}, times, fps) == [("A", False)], "찾은 경계만이면 그 장이 든 컷"
# merged_bounds의 경계는 예전 merged_segs 셈과 1장도 다르지 않다
def old_segs(cuts, extra, n):
    bs = sorted(set(cuts))
    for e in sorted(set(extra)):
        if 2 <= e <= n - 2 and all(abs(e - c) > 3 for c in bs):
            bs.append(e)
    bs = [0] + sorted(bs) + [n]
    return [(bs[k], bs[k + 1]) for k in range(len(bs) - 1)]
import random
rng = random.Random(7)
for _ in range(3000):
    n = rng.randint(10, 120)
    auto = rng.sample(range(1, n), rng.randint(0, 5))
    extra = [rng.randint(-2, n + 2) for _ in range(rng.randint(0, 8))]
    assert check.merged_segs(auto, extra, n) == old_segs(auto, extra, n), (auto, extra, n)
    bounds = check.merged_bounds(auto, extra, n)
    kept = sorted(i for _, _, order in bounds for i in order)
    assert kept == sorted(i for i, e in enumerate(extra) if 2 <= e <= n - 2), (auto, extra, n, bounds)
`);
  assert.equal(r.status, 0, r.stderr);
});

test('오류 글은 허용 목록으로만 짓고, 따옴표 없는 공백 든 경로 · 한 줄 여러 경로도 파일 이름만 남긴다(GA8 · CA1)', { skip: !그림라이브러리 }, () => {
  const r = 파이썬(String.raw`
import importlib.util, sys
spec = importlib.util.spec_from_file_location("check", sys.argv[1]); m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
cases = {
    r"Load model from C:\Users\Sample Person\AppData\Local\silero_vad_v6.onnx failed": "Load model from <경로>/silero_vad_v6.onnx failed",
    r"C:\Users\홍 길동\AppData\Local\silero_vad_v6.onnx": "<경로>/silero_vad_v6.onnx",
    r"a C:\Users\홍 길동\x\a.onnx and D:\Other Man\y z\b.onnx, /home/kim lee/c.onnx end": "a <경로>/a.onnx and <경로>/b.onnx, <경로>/c.onnx end",
    r"\\pc\share name\x.onnx ok": "<경로>/x.onnx ok",
    "open D:/SYNK/out/a.mp4 failed: [Errno 13] '/tmp/x y/b.onnx'": "open <경로>/a.mp4 failed: [Errno 13] '<경로>/b.onnx'",
    "1/8초 · 3:4 · https://example.com/a": "1/8초 · 3:4 · https://example.com/a",
}
for text, want in cases.items():
    assert m.mask_paths(text) == want, (text, m.mask_paths(text))
# 외부 예외 원문은 싣지 않는다 — 형 이름 · 모듈 이름 · errno/winerror · 파일 이름만
class NoSuchFile(Exception):
    pass
secret = r"Load model from C:\Users\Sample Person\AppData\Local\silero_vad_v6.onnx failed"
assert m.error_text(NoSuchFile("[ONNXRuntimeError] : 3 : NO_SUCHFILE : " + secret)) == "NoSuchFile"
assert m.error_text(RuntimeError(secret)) == "RuntimeError"
assert m.error_text(ModuleNotFoundError("No module named 'faster_whisper'", name="faster_whisper")) == "ModuleNotFoundError: no faster_whisper"
assert m.error_text(FileNotFoundError(2, "No such file", r"C:\Users\홍 길동\AppData\silero_vad_v6.onnx")) == "FileNotFoundError: [Errno 2] <경로>/silero_vad_v6.onnx"
assert m.error_text(OSError(13, "denied " + secret, "/home/kim lee/a.onnx", None, r"\\pc\s s\b.onnx")) == "PermissionError: [Errno 13] <경로>/a.onnx <경로>/b.onnx"
assert m.error_text(OSError(22, secret)) == "OSError: [Errno 22]"
assert m.error_text(m.SafeError("ffprobe가 영상을 읽지 못했다")) == "SafeError: ffprobe가 영상을 읽지 못했다"
# VAD 모델을 못 열면 알림 글은 허용 목록 그대로 — 사용자 폴더도, 원문도 남지 않는다
import contextlib, io, json, types
package = types.ModuleType("faster_whisper"); package.__path__ = []
fake = types.ModuleType("faster_whisper.vad")
def get_vad_model():
    raise NoSuchFile("[ONNXRuntimeError] : 3 : NO_SUCHFILE : " + secret)
fake.get_vad_model = get_vad_model
sys.modules["faster_whisper"], sys.modules["faster_whisper.vad"] = package, fake
model, why = m.load_vad()
assert model is None and why == "faster-whisper VAD를 못 불렀다(NoSuchFile)", why
`);
  assert.equal(r.status, 0, r.stderr);
});

test('VAD 정밀 지문은 onnxruntime 꾸러미의 .py 바이트만 바뀌어도 달라지고, 설치 · 체크아웃 자리와 CRLF/LF가 달라도 같다(GA6 · GA3)', { skip: !그림라이브러리 }, () => {
  const r = 파이썬(String.raw`
import importlib.util, os, shutil, sys, tempfile, types
from pathlib import Path
source = Path(sys.argv[1]).read_bytes()

def build(root):
    """root 아래에 가짜 faster_whisper · onnxruntime 꾸러미 · 모델을 짓는다(내용은 어디서나 같다)"""
    (root / "faster_whisper" / "assets").mkdir(parents=True)
    (root / "faster_whisper" / "__init__.py").write_text("__version__ = '9.9'\n", encoding="utf-8")
    (root / "faster_whisper" / "vad.py").write_text("class FakeVAD:\n    pass\n", encoding="utf-8")
    (root / "faster_whisper" / "assets" / "silero_vad_v6.onnx").write_bytes(b"same model bytes")
    (root / "onnxruntime" / "capi").mkdir(parents=True)
    (root / "onnxruntime" / "__init__.py").write_text("__version__ = '1.0'\n", encoding="utf-8")
    (root / "onnxruntime" / "capi" / "onnxruntime_inference_collection.py").write_text("def run(x):\n    return x * 1\n", encoding="utf-8")
    (root / "onnxruntime" / "capi" / "onnxruntime_pybind11_state.pyd").write_bytes(b"native one")
    (root / "onnxruntime" / "capi" / "__pycache__").mkdir()
    (root / "onnxruntime" / "capi" / "__pycache__" / "x.cpython.pyc").write_bytes(b"cache")

def stamp(tool_file, root):
    spec = importlib.util.spec_from_file_location("check_" + str(abs(hash(str(tool_file)))), tool_file)
    m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
    for k in list(sys.modules):
        if k.split(".")[0] in ("faster_whisper", "onnxruntime"):
            del sys.modules[k]
    for name in ("faster_whisper", "onnxruntime"):
        pkg = types.ModuleType(name); pkg.__path__ = [str(root / name)]; pkg.__file__ = str(root / name / "__init__.py"); pkg.__version__ = "1.0"
        sys.modules[name] = pkg
    spec2 = importlib.util.spec_from_file_location("faster_whisper.vad", root / "faster_whisper" / "vad.py")
    vad = importlib.util.module_from_spec(spec2); sys.modules["faster_whisper.vad"] = vad; spec2.loader.exec_module(vad)
    model = vad.FakeVAD()
    model.session = types.SimpleNamespace(_model_path=str(root / "faster_whisper" / "assets" / "silero_vad_v6.onnx"))
    keys = [k for k, _ in m.vad_input_entries(model.session._model_path, m.vad_source_files(model))]
    files = m.vad_input_files(model.session._model_path, m.vad_source_files(model))
    return m.speech_input_stamp(model, None, [[], None, False]), keys, files

with tempfile.TemporaryDirectory() as a, tempfile.TemporaryDirectory() as b:
    a, b = Path(a) / "체크아웃 하나", Path(b) / "other place" / "둘"
    for root in (a, b):
        build(root)
        (root / "tools").mkdir()
    (a / "tools" / "최종본검사.py").write_bytes(source.replace(b"\r\n", b"\n").replace(b"\n", b"\r\n"))   # CRLF 체크아웃
    (b / "tools" / "최종본검사.py").write_bytes(source.replace(b"\r\n", b"\n"))                          # LF 체크아웃
    first, keys, files = stamp(a / "tools" / "최종본검사.py", a)
    assert first, "지문이 나온다"
    assert "pkg:onnxruntime/capi/onnxruntime_inference_collection.py" in keys and "pkg:onnxruntime/capi/onnxruntime_pybind11_state.pyd" in keys, keys
    assert "pkg:faster_whisper/vad.py" in keys and "model" in keys and "tool:최종본검사.py" in keys, keys
    assert not any("__pycache__" in k or ":" in k.split(":", 1)[-1] or "\\" in k or str(a) in k for k in keys), "논리 이름에는 드라이브 · 절대 경로가 없다"
    assert all(os.path.isabs(f) for f in files) and str(a / "onnxruntime" / "capi" / "onnxruntime_inference_collection.py") in files, files
    other, _, _ = stamp(b / "tools" / "최종본검사.py", b)
    assert other == first, "설치 · 체크아웃 자리와 줄끝이 달라도 같은 지문"
    # GA6: 설치된 onnxruntime의 .py 한 파일 바이트만 바꾼다(크기 같음)
    target = a / "onnxruntime" / "capi" / "onnxruntime_inference_collection.py"
    target.write_text("def run(x):\n    return x * 2\n", encoding="utf-8")
    changed, _, _ = stamp(a / "tools" / "최종본검사.py", a)
    assert changed and changed != first, "onnxruntime .py 바이트가 바뀌면 지문이 달라진다"
    (b / "onnxruntime" / "capi" / "onnxruntime_pybind11_state.pyd").write_bytes(b"native two")
    native, _, _ = stamp(b / "tools" / "최종본검사.py", b)
    assert native and native != first, "네이티브 파일이 바뀌어도 달라진다"
    # 32MB를 넘는 네이티브 파일은 크기 · 앞뒤 조각으로 본다
    big = b / "onnxruntime" / "capi" / "onnxruntime_providers_cuda.dll"
    with open(big, "wb") as f:
        f.truncate(33 * 1024 * 1024)
    s1, _, _ = stamp(b / "tools" / "최종본검사.py", b)
    with open(big, "r+b") as f:
        f.seek(33 * 1024 * 1024 - 10); f.write(b"tail")
    s2, _, _ = stamp(b / "tools" / "최종본검사.py", b)
    assert s1 and s2 and s1 != s2, "큰 파일의 끝 조각이 바뀌면 달라진다"
`);
  assert.equal(r.status, 0, r.stderr);
});

test('전사에서 6초대 낱말만 시각이 빠지면 VAD는 그 자리 경계만 보완하고 전사가 확인한 1초 경계에 오탐을 덧씌우지 않는다(GA2)', { skip: 없음 }, (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'speech-gap-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const video = path.join(dir, 'gap.mp4');
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=white:s=160x90:r=24:d=8', '-f', 'lavfi', '-i', 'sine=frequency=220:sample_rate=16000:duration=8',
    '-t', '8', '-c:v', 'libx264', '-c:a', 'aac', video]);
  // 0.98초에 끝나고 1.02초에 새로 시작한 두 말(전사가 확인) · 6초대 「넷」만 시각이 빠졌다
  fs.writeFileSync(path.join(dir, 'gap.words.json'), JSON.stringify({ source_sha256: 영상지문(video), words: [
    { w: '하나.', s: 0.5, e: 0.98 }, { w: '둘.', s: 1.02, e: 1.6 }, { w: '셋', s: 5.5, e: 5.9 }, { w: '넷' }, { w: '다섯.', s: 7.2, e: 7.5 }] }));
  const code = String.raw`
import contextlib, importlib.util, io, json, sys
import numpy as np
spec = importlib.util.spec_from_file_location("check", sys.argv[1]); m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
words, why, compare = m.transcript_timing(sys.argv[2], None, 8.0)
assert why is None and compare == [[5.5, 7.2]], (words, why, compare)   # 앞 낱말 「셋」 5.5~5.9초: max(5.5, 5.9 - 0.45)
# VAD는 0.98~1.02초 쉼을 잇고(1초 경계 오탐) 6.2~7.0초 말이 6.5초 경계를 넘는 것을 본다
probs = np.asarray([0.9 if (0.5 <= i * 0.032 < 1.6 or 6.2 <= i * 0.032 < 7.0) else 0.0 for i in range(250)], np.float32)
m.load_vad = lambda: ((lambda pcm: pcm), None)
m.vad_probs = lambda *_a, **_k: (probs, None)
output = io.StringIO()
with contextlib.redirect_stdout(output):
    assert m.main([sys.argv[2], "--항목", "말넘김", "--컷초", "1,6.5", "--json"]) == 0
result = json.loads(output.getvalue())
said = [h for h in result["걸림"] if h["항목"] == "말넘김"]
assert [h["초"] for h in said] == [6.5], said
assert said[0]["값"]["근거"] == "silero VAD v6" and said[0]["원본경계순번"] == [1], said
note = [n for n in result["알림"] if n["항목"] == "말넘김"][0]
assert note["근거"] == "받아쓰기 낱말 시각 + silero VAD v6" and "못잼" not in note, note
# 빠진 자리를 특정할 수 없는 표(dict가 아닌 줄 → gaps에 None)는 예전처럼 모든 경계를 보완한다(CA2)
from pathlib import Path
words_file = Path(sys.argv[2]).with_suffix(".words.json")
saved_words = words_file.read_text(encoding="utf-8")
table = json.loads(saved_words)
table.pop("words")
table["segments"] = [{"text": "하나.", "start": 0.5, "end": 0.98, "words": [{"word": "하나.", "start": 0.5, "end": 0.98}]}, "깨진 줄",
                     {"text": "다섯.", "start": 7.2, "end": 7.5, "words": [{"word": "다섯.", "start": 7.2, "end": 7.5}]}]
words_file.write_text(json.dumps(table), encoding="utf-8")
words, why, compare = m.transcript_timing(sys.argv[2], None, 8.0)
assert why is None and compare is True and words == [[0.5, 0.98], [7.2, 7.5]], (words, why, compare)
output = io.StringIO()
with contextlib.redirect_stdout(output):
    assert m.main([sys.argv[2], "--항목", "말넘김", "--컷초", "1,6.5", "--json"]) == 0
result = json.loads(output.getvalue())
said = [h for h in result["걸림"] if h["항목"] == "말넘김"]
# 자리를 모르니 전사가 확인한 1초 경계도 VAD로 보완한다 — 낱말만으로는 둘 다 걸리지 않는다
assert [h["초"] for h in said] == [1.0, 6.5] and all(h["값"]["근거"] == "silero VAD v6" for h in said), said
# 표가 빈 자리 목록(best_gaps == [])만 남겨 자리를 특정할 수 없을 때도 True(모든 경계)다
real_word_runs = m.word_runs
def no_gap_runs(rows, flat, dur, gaps=None):
    runs, count, _complete = real_word_runs(rows, flat, dur, None)
    return runs, count, False   # 온전하지 않은데 자리를 하나도 못 적었다
m.word_runs = no_gap_runs
try:
    words, why, compare = m.transcript_timing(sys.argv[2], None, 8.0)
finally:
    m.word_runs = real_word_runs
assert why is None and compare is True and words, (words, why, compare)
words_file.write_text(saved_words, encoding="utf-8")
`;
  const r = spawnSync(py, ['-I', '-X', 'utf8', '-c', code, tool, video], { encoding: 'utf8', timeout: 120000,
    env: { ...process.env, SYNK_검사이력: '끔', SYNK_최종본캐시: '끔', SYNK_말시각: '' } });
  assert.equal(r.status, 0, r.stderr);
});

test('빠진 낱말 바로 앞 낱말 도중의 컷(6.5초 · 앞 낱말 6.2~6.6초 · 다음 낱말 시각 누락)도 VAD 보완 대상이라 말넘김을 잡고, 무관한 1초 경계는 보완하지 않는다(GA1 · CA1)', { skip: 없음 }, (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'speech-gap-left-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const video = path.join(dir, 'gap.mp4');
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=white:s=160x90:r=24:d=8', '-f', 'lavfi', '-i', 'sine=frequency=220:sample_rate=16000:duration=8',
    '-t', '8', '-c:v', 'libx264', '-c:a', 'aac', video]);
  fs.writeFileSync(path.join(dir, 'gap.words.json'), JSON.stringify({ source_sha256: 영상지문(video), words: [
    { w: '하나.', s: 0.5, e: 0.98 }, { w: '둘.', s: 1.02, e: 1.6 }, { w: '셋', s: 6.2, e: 6.6 }, { w: '넷' }, { w: '다섯.', s: 7.2, e: 7.5 }] }));
  const code = String.raw`
import contextlib, importlib.util, io, json, sys
import numpy as np
spec = importlib.util.spec_from_file_location("check", sys.argv[1]); m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
words, why, compare = m.transcript_timing(sys.argv[2], None, 8.0)
assert why is None and compare == [[6.2, 7.2]], (words, why, compare)   # max(연속 발화 시작 6.2, 6.6 - 0.45 = 6.15)
# 낱말만으로는 6.5초 경계를 못 잡는다 — 앞 낱말은 6.6 - 6.5 = 0.1초만 넘는다
assert m.speech_cut_hits([(0, 156), (156, 192)], 24, words, "낱말") == []
# VAD는 0.98~1.02초 쉼을 잇고(1초 경계 오탐) 6.2~7.5초 말이 6.5초 경계를 1초 넘는 것을 본다
probs = np.asarray([0.9 if (0.5 <= i * 0.032 < 1.6 or 6.2 <= i * 0.032 < 7.5) else 0.0 for i in range(250)], np.float32)
m.load_vad = lambda: ((lambda pcm: pcm), None)
m.vad_probs = lambda *_a, **_k: (probs, None)
output = io.StringIO()
with contextlib.redirect_stdout(output):
    assert m.main([sys.argv[2], "--항목", "말넘김", "--컷초", "1,6.5", "--json"]) == 0
result = json.loads(output.getvalue())
said = [h for h in result["걸림"] if h["항목"] == "말넘김"]
assert [h["초"] for h in said] == [6.5], said
assert said[0]["값"]["근거"] == "silero VAD v6" and said[0]["원본경계순번"] == [1], said
`;
  const r = spawnSync(py, ['-I', '-X', 'utf8', '-c', code, tool, video], { encoding: 'utf8', timeout: 120000,
    env: { ...process.env, SYNK_검사이력: '끔', SYNK_최종본캐시: '끔', SYNK_말시각: '' } });
  assert.equal(r.status, 0, r.stderr);
});

test('앞 문장이 0.98초에 끝나고 1초 컷 뒤 1.02~1.20초에 새 문장이 시작해 1.20~1.80초 낱말 시각이 빠져도 VAD 보완은 그 연속 발화 시작(1.02초) 앞의 1초 컷을 끌어오지 않는다(GA2)', { skip: 없음 }, (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'speech-gap-span-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const video = path.join(dir, 'gap.mp4');
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=white:s=160x90:r=24:d=4', '-f', 'lavfi', '-i', 'sine=frequency=220:sample_rate=16000:duration=4',
    '-t', '4', '-c:v', 'libx264', '-c:a', 'aac', video]);
  fs.writeFileSync(path.join(dir, 'gap.words.json'), JSON.stringify({ source_sha256: 영상지문(video), words: [
    { w: '하나.', s: 0.5, e: 0.98 }, { w: '둘', s: 1.02, e: 1.2 }, { w: '셋' }, { w: '넷.', s: 1.8, e: 2.2 }] }));
  const code = String.raw`
import contextlib, importlib.util, io, json, sys
import numpy as np
spec = importlib.util.spec_from_file_location("check", sys.argv[1]); m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
words, why, compare = m.transcript_timing(sys.argv[2], None, 4.0)
# 왼쪽 = max(연속 발화 시작 1.02, 1.20 - 0.45 = 0.75) = 1.02 — 무조건 0.45초를 넓히면 0.75초라 1초 컷이 끌려온다
assert why is None and compare == [[1.02, 1.8]], (words, why, compare)
# VAD는 0.98~1.02초 쉼을 이어 0.5~2.2초를 한 말로 본다 — 1초 컷을 보완 대상에 넣으면 오탐이다
probs = np.asarray([0.9 if 0.5 <= i * 0.032 < 2.2 else 0.0 for i in range(125)], np.float32)
m.load_vad = lambda: ((lambda pcm: pcm), None)
m.vad_probs = lambda *_a, **_k: (probs, None)
output = io.StringIO()
with contextlib.redirect_stdout(output):
    assert m.main([sys.argv[2], "--항목", "말넘김", "--컷초", "1", "--json"]) == 0
result = json.loads(output.getvalue())
said = [h for h in result["걸림"] if h["항목"] == "말넘김"]
assert said == [], said
`;
  const r = spawnSync(py, ['-I', '-X', 'utf8', '-c', code, tool, video], { encoding: 'utf8', timeout: 120000,
    env: { ...process.env, SYNK_검사이력: '끔', SYNK_최종본캐시: '끔', SYNK_말시각: '' } });
  assert.equal(r.status, 0, r.stderr);
});

test('24fps 136장(5.666667초) 컷 · 앞 낱말 5.5~6.1166초 · 다음 낱말 시각 누락이면 왼쪽 경계를 반올림하지 않아(6.1166 - 0.45 = 5.6666) 136장 컷을 VAD로 잡는다(GA5)', { skip: 없음 }, (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'speech-gap-round-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const video = path.join(dir, 'gap.mp4');
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=white:s=160x90:r=24:d=8', '-f', 'lavfi', '-i', 'sine=frequency=220:sample_rate=16000:duration=8',
    '-t', '8', '-c:v', 'libx264', '-c:a', 'aac', video]);
  fs.writeFileSync(path.join(dir, 'gap.words.json'), JSON.stringify({ source_sha256: 영상지문(video), words: [
    { w: '하나.', s: 0.5, e: 0.98 }, { w: '셋', s: 5.5, e: 6.1166 }, { w: '넷' }, { w: '다섯.', s: 7.2, e: 7.5 }] }));
  const code = String.raw`
import contextlib, importlib.util, io, json, sys
import numpy as np
spec = importlib.util.spec_from_file_location("check", sys.argv[1]); m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
words, why, compare = m.transcript_timing(sys.argv[2], None, 8.0)
assert why is None and len(compare) == 1 and compare[0][1] == 7.2, (words, why, compare)
assert abs(compare[0][0] - (6.1166 - m.SPEECH_CUT_SEC)) < 1e-12 and compare[0][0] <= 136 / 24, compare   # 반올림했으면 6.117 - 0.45 = 5.667 > 5.666667
# 낱말만으로는 못 잡는다 — 앞 낱말은 6.1166 - 5.666667 = 0.4499초만 넘는다
assert m.speech_cut_hits([(0, 136), (136, 192)], 24, words, "낱말") == []
probs = np.asarray([0.9 if 5.5 <= i * 0.032 < 7.5 else 0.0 for i in range(250)], np.float32)
m.load_vad = lambda: ((lambda pcm: pcm), None)
m.vad_probs = lambda *_a, **_k: (probs, None)
output = io.StringIO()
with contextlib.redirect_stdout(output):
    assert m.main([sys.argv[2], "--항목", "말넘김", "--컷초", "5.666667", "--json"]) == 0
result = json.loads(output.getvalue())
said = [h for h in result["걸림"] if h["항목"] == "말넘김"]
assert len(said) == 1 and said[0]["값"]["근거"] == "silero VAD v6" and said[0]["원본경계순번"] == [0], said
`;
  const r = spawnSync(py, ['-I', '-X', 'utf8', '-c', code, tool, video], { encoding: 'utf8', timeout: 120000,
    env: { ...process.env, SYNK_검사이력: '끔', SYNK_최종본캐시: '끔', SYNK_말시각: '' } });
  assert.equal(r.status, 0, r.stderr);
});

test('구간 경계를 넘는 연속 발화(구간1 「셋」 5.5~5.9초 → 구간2 첫 낱말 누락 · 빈 words · words 없음)도 앞 낱말 기준으로 VAD 보완해 24fps 137장 컷을 잡고, 마침표로 끝난 앞 구간은 끌어오지 않는다(GA1 · GA4 · CA1)', { skip: 없음 }, (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'speech-gap-seg-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const video = path.join(dir, 'gap.mp4');
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=white:s=160x90:r=24:d=8', '-f', 'lavfi', '-i', 'sine=frequency=220:sample_rate=16000:duration=8',
    '-t', '8', '-c:v', 'libx264', '-c:a', 'aac', video]);
  fs.writeFileSync(path.join(dir, 'gap.words.json'), JSON.stringify({ source_sha256: 영상지문(video), segments: [] }));
  const code = String.raw`
import contextlib, importlib.util, io, json, sys
from pathlib import Path
import numpy as np
spec = importlib.util.spec_from_file_location("check", sys.argv[1]); m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
words_file = Path(sys.argv[2]).with_suffix(".words.json")
table = json.loads(words_file.read_text(encoding="utf-8"))
probs = np.asarray([0.9 if 5.5 <= i * 0.032 < 6.6 else 0.0 for i in range(250)], np.float32)
m.load_vad = lambda: ((lambda pcm: pcm), None)
m.vad_probs = lambda *_a, **_k: (probs, None)
cut = 137 / 24   # 5.708333초
def said_at(segments):
    table["segments"] = segments
    words_file.write_text(json.dumps(table), encoding="utf-8")
    words, why, compare = m.transcript_timing(sys.argv[2], None, 8.0)
    # 낱말만으로는 못 잡는다 — 「셋」은 5.9 - 5.708 = 0.19초만 넘는다
    assert m.speech_cut_hits([(0, 137), (137, 192)], 24, words, "낱말") == [], words
    output = io.StringIO()
    with contextlib.redirect_stdout(output):
        assert m.main([sys.argv[2], "--항목", "말넘김", "--컷초", f"{cut:.6f}", "--json"]) == 0
    return compare, [h for h in json.loads(output.getvalue())["걸림"] if h["항목"] == "말넘김"]
first = {"start": 5.0, "end": 5.9, "text": "셋", "words": [{"word": "셋", "start": 5.5, "end": 5.9}]}
variants = [
    ({"start": 5.9, "end": 7.5, "text": "넷 다섯", "words": [{"word": "넷"}, {"word": "다섯", "start": 7.2, "end": 7.5}]}, [[5.5, 7.2]]),
    ({"start": 5.9, "end": 7.5, "text": "넷 다섯", "words": []}, [[5.5, 7.5]]),
    ({"start": 5.9, "end": 7.5, "text": "넷 다섯"}, [[5.5, 7.5]]),
]
for second, expected in variants:
    compare, said = said_at([first, second])
    # 왼쪽 = min(구간2 시작 5.9, max(연속 발화 시작 5.5, 5.9 - 0.45)) = 5.5 — 예전에는 구간 시작 5.9라 137장 컷이 빠졌다
    assert compare == expected, (second, compare)
    assert len(said) == 1 and said[0]["값"]["근거"] == "silero VAD v6" and said[0]["원본경계순번"] == [0], (second, said)
# 구간1이 마침표로 끝났으면 구간2(5.95초 시작)의 누락 자리는 구간2 시작부터다 — 앞 구간 컷을 끌어오지 않는다
ended = dict(first, text="셋.", words=[{"word": "셋.", "start": 5.5, "end": 5.9}])
compare, said = said_at([ended, {"start": 5.95, "end": 7.5, "text": "넷 다섯", "words": [{"word": "넷"}, {"word": "다섯", "start": 7.2, "end": 7.5}]}])
assert compare == [[5.95, 7.2]] and said == [], (compare, said)
# 구간1의 words에는 마침표가 없고 text 끝에만 마침표가 있어도 문장 끝으로 본다(GA3)
ended_text_only = dict(first, text="셋.", words=[{"word": "셋", "start": 5.5, "end": 5.9}])
compare, said = said_at([ended_text_only, {"start": 5.9, "end": 7.5, "text": "넷 다섯", "words": [{"word": "넷"}, {"word": "다섯", "start": 7.2, "end": 7.5}]}])
assert compare == [[5.9, 7.2]] and said == [], (compare, said)
# 겹치는 두 구간: 앞 구간 발화가 5.68초에 시작하고 뒤 구간 낱말이 5.66~6.00초면 발화 시작을 5.66으로 넓혀 24fps 136장(5.666667초)을 포함한다(GA2)
overlap_rows = [
    {"start": 5.68, "end": 5.90, "text": "앞", "words": [{"word": "앞", "start": 5.68, "end": 5.90}]},
    {"start": 5.66, "end": 7.20, "text": "뒤 누락", "words": [{"word": "뒤", "start": 5.66, "end": 6.00}, {"word": "누락"}]},
    {"start": 7.20, "end": 7.50, "text": "끝", "words": [{"word": "끝", "start": 7.20, "end": 7.50}]},
]
table["segments"] = overlap_rows
words_file.write_text(json.dumps(table), encoding="utf-8")
words_ov, why_ov, compare_ov = m.transcript_timing(sys.argv[2], None, 8.0)
assert why_ov is None and compare_ov == [[5.66, 7.2]], (words_ov, compare_ov)
assert m.speech_cut_hits([(0, 136), (136, 192)], 24, words_ov, "낱말") == [], words_ov
output_ov = io.StringIO()
with contextlib.redirect_stdout(output_ov):
    assert m.main([sys.argv[2], "--항목", "말넘김", "--컷초", f"{136 / 24:.6f}", "--json"]) == 0
said_ov = [h for h in json.loads(output_ov.getvalue())["걸림"] if h["항목"] == "말넘김"]
assert len(said_ov) == 1 and said_ov[0]["값"]["근거"] == "silero VAD v6" and said_ov[0]["원본경계순번"] == [0], said_ov
# 시각 있는 낱말이 없던 구간 뒤에서는 낡은 「셋」 시각을 다음 구간으로 넘기지 않는다
rows = [first, {"start": 5.9, "end": 6.4, "text": "넷"}, {"start": 6.45, "end": 7.5, "text": "다섯", "words": [{"word": "다섯"}]}]
gaps = []
m.word_runs(rows, False, 8.0, gaps)
# text가 빈 문자열이고 words가 빈 목록인 구간이 끼어도 앞 발화 상태를 초기화해 137장 컷을 끌어오지 않는다(GA2)
compare_empty, said_empty = said_at([first, {"start": 5.9, "end": 5.9, "text": "", "words": []}, {"start": 5.9, "end": 7.5, "text": "넷 다섯", "words": [{"word": "넷"}, {"word": "다섯", "start": 7.2, "end": 7.5}]}])
assert compare_empty == [[5.9, 7.2]] and said_empty == [], (compare_empty, said_empty)
assert gaps == [[5.5, 6.4], [6.45, 7.5]], gaps
`;
  const r = spawnSync(py, ['-I', '-X', 'utf8', '-c', code, tool, video], { encoding: 'utf8', timeout: 120000,
    env: { ...process.env, SYNK_검사이력: '끔', SYNK_최종본캐시: '끔', SYNK_말시각: '' } });
  assert.equal(r.status, 0, r.stderr);
});

test('누락 낱말 양옆 시각이 겹치면(앞 6.20~6.52초 · 뒤 6.48~6.90초) 보완 범위 오른쪽을 앞 낱말 원래 끝 6.52초로 지켜 6.50초 컷을 VAD로 잡는다(GA2)', { skip: 없음 }, (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'speech-gap-overlap-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const video = path.join(dir, 'gap.mp4');
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=white:s=160x90:r=24:d=8', '-f', 'lavfi', '-i', 'sine=frequency=220:sample_rate=16000:duration=8',
    '-t', '8', '-c:v', 'libx264', '-c:a', 'aac', video]);
  fs.writeFileSync(path.join(dir, 'gap.words.json'), JSON.stringify({ source_sha256: 영상지문(video), words: [
    { w: '하나.', s: 0.5, e: 0.98 }, { w: '셋', s: 6.2, e: 6.52 }, { w: '넷' }, { w: '다섯.', s: 6.48, e: 6.9 }] }));
  const code = String.raw`
import contextlib, importlib.util, io, json, sys
import numpy as np
spec = importlib.util.spec_from_file_location("check", sys.argv[1]); m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
words, why, compare = m.transcript_timing(sys.argv[2], None, 8.0)
# [min(6.20, 6.48), max(6.48, 6.52)] — 예전에는 [6.20, 6.48]이라 6.50초 컷이 빠졌다
assert why is None and compare == [[6.2, 6.52]], (words, why, compare)
assert m.speech_cut_hits([(0, 156), (156, 192)], 24, words, "낱말") == [], words
probs = np.asarray([0.9 if 6.2 <= i * 0.032 < 7.1 else 0.0 for i in range(250)], np.float32)
m.load_vad = lambda: ((lambda pcm: pcm), None)
m.vad_probs = lambda *_a, **_k: (probs, None)
output = io.StringIO()
with contextlib.redirect_stdout(output):
    assert m.main([sys.argv[2], "--항목", "말넘김", "--컷초", "6.5", "--json"]) == 0
said = [h for h in json.loads(output.getvalue())["걸림"] if h["항목"] == "말넘김"]
assert [h["초"] for h in said] == [6.5] and said[0]["값"]["근거"] == "silero VAD v6", said
`;
  const r = spawnSync(py, ['-I', '-X', 'utf8', '-c', code, tool, video], { encoding: 'utf8', timeout: 120000,
    env: { ...process.env, SYNK_검사이력: '끔', SYNK_최종본캐시: '끔', SYNK_말시각: '' } });
  assert.equal(r.status, 0, r.stderr);
});

test('정밀 지문은 32MiB 넘는 바인딩도 전체 바이트를 해시해 33MiB 파일의 가운데 1바이트만 바뀌어도 달라진다(GA3 · GA6)', { skip: !그림라이브러리 }, () => {
  const r = 파이썬(String.raw`
import hashlib, importlib.util, os, sys, tempfile, types
from pathlib import Path
spec = importlib.util.spec_from_file_location("check", sys.argv[1]); m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
with tempfile.TemporaryDirectory() as folder:
    folder = Path(folder)
    model_file = folder / "vad.onnx"
    model_file.write_bytes(b"same model bytes")
    impl = folder / "fake_vad_impl_ga6.py"
    impl.write_text("class FakeVAD:\n    pass\n", encoding="utf-8")
    spec2 = importlib.util.spec_from_file_location("fake_vad_impl_ga6", impl)
    mod = importlib.util.module_from_spec(spec2); sys.modules["fake_vad_impl_ga6"] = mod; spec2.loader.exec_module(mod)
    model = mod.FakeVAD()
    model.session = types.SimpleNamespace(_model_path=str(model_file))
    ort_file = folder / "onnxruntime_pybind11_state.pyd"
    size = 33 * 1024 * 1024
    with open(ort_file, "wb") as f:
        f.truncate(size)
    ort = types.ModuleType("onnxruntime"); ort.__file__ = str(ort_file); ort.__version__ = "1.0.0"
    saved = {k: sys.modules.get(k) for k in m.VAD_RUNTIME_MODULES}
    for k in m.VAD_RUNTIME_MODULES:
        sys.modules.pop(k, None)
    sys.modules["onnxruntime"] = ort
    try:
        words = [[], None, False]
        first = m.speech_input_stamp(model, None, words)
        assert first and first == m.speech_input_stamp(model, None, words)
        assert m._stamp_digest("dist:onnxruntime/x", str(ort_file)) == (size, hashlib.sha256(ort_file.read_bytes()).digest()), "전체 바이트의 SHA-256"
        with open(ort_file, "r+b") as f:
            f.seek(16 * 1024 * 1024)
            f.write(b"\x01")   # 앞뒤 1MiB 밖 가운데 1바이트만(크기 같음)
        assert os.path.getsize(ort_file) == size
        second = m.speech_input_stamp(model, None, words)
        assert second and second != first, "가운데 1바이트만 바뀌어도 지문이 달라진다"
    finally:
        for k, v in saved.items():
            if v is None:
                sys.modules.pop(k, None)
            else:
                sys.modules[k] = v
`);
  assert.equal(r.status, 0, r.stderr);
});

test('컷표 컷 사이 빈 틈의 자동 경계 말넘김(24fps A 0~2초 · B 5~7초 · C 7~9초 · 3초 경계)은 끝난 A에 붙지 않고 편 단위 경고로 남아 --컷 C 다시 검수에서도 유지된다(GA4)', { skip: !그림라이브러리 }, () => {
  const r = 파이썬(String.raw`
import importlib.util, json, sys, tempfile
from pathlib import Path
def load(name, file):
    spec = importlib.util.spec_from_file_location(name, file); mod = importlib.util.module_from_spec(spec); spec.loader.exec_module(mod); return mod
gate = load("gate", str(Path(sys.argv[1]).with_name("영상관문판.py")))
fps = 24
table = {"detail": [{"cut": "A", "t": 0, "dur": 2}, {"cut": "B", "t": 5, "dur": 2}, {"cut": "C", "t": 7, "dur": 2}], "end": 9}
times = [(c, *tt) for c, tt in zip("ABC", gate.컷시간(table))]
gap = {"항목": "말넘김", "초": 3.0, "끝초": 3.8, "장": 72, "자동경계": True, "원본경계순번": [], "글": "3.00초 컷 경계에서 말이 넘어간다"}
assert gate.걸림컷들(gap, times, fps) == [], "빈 틈의 자동 경계는 어느 컷에도 붙지 않는다"
# 컷 안의 자동 경계는 그대로 그 컷에 붙는다(A 1초 · C 8초)
assert gate.걸림컷들({**gap, "초": 1.0, "장": 24}, times, fps) == [("A", False)]
assert gate.걸림컷들({**gap, "초": 8.0, "장": 192}, times, fps) == [("C", False)]
# 길이가 없는 컷표는 다음 컷 시작이 끝이다 — A 0~5초면 3초 경계는 A다
loose = {"detail": [{"cut": "A", "t": 0}, {"cut": "B", "t": 5}, {"cut": "C", "t": 7}], "end": 9}
assert gate.걸림컷들(gap, [(c, *tt) for c, tt in zip("ABC", gate.컷시간(loose))], fps) == [("A", False)]
with tempfile.TemporaryDirectory() as folder:
    out = Path(folder)
    (out / "최종본검사.json").write_text(json.dumps({"fps": fps, "걸림": [gap]}, ensure_ascii=False), encoding="utf-8")
    class Done:
        def wait(self, timeout=None): return 0
    gate.영상정보 = lambda _p: (160, 90, 24.0, 9.0)
    for 고른 in ({"C": {}}, {"A": {}, "B": {}, "C": {}}):
        숫자, 편항목, 도구, 못함 = 고른, [], [], []
        gate.최종본받기(Done(), out, Path("final.mp4"), table, list("ABC"), 숫자, [], [], 편항목, 도구, 못함)
        assert 편항목 and 편항목[0].startswith("최종본 · 말넘김 · "), (고른, 편항목)
        assert not any(v.get("최종본") for v in 숫자.values()), 숫자
        assert not 못함, 못함
`);
  assert.equal(r.status, 0, r.stderr);
});

test('0.45초를 조금 넘긴 말넘김은 글과 값.넘긴초에 0.45초가 아니라 셋째 자리 올림(0.454초 · 0.451초)으로 적는다(GA4)', { skip: !그림라이브러리 }, () => {
  const r = 파이썬(String.raw`
import importlib.util, sys
spec = importlib.util.spec_from_file_location("check", sys.argv[1]); m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
for end, shown in ((0.704, 0.454), (0.7002, 0.451), (0.75, 0.5), (1.85, 1.6)):
    hits = m.speech_cut_hits([(0, 6), (6, 48)], 24, [(0.0, end)], "VAD")
    assert len(hits) == 1 and hits[0]["값"]["넘긴초"] == shown, (end, hits)
    assert f"{shown:.3f}초 이어진다" in hits[0]["글"] and "0.45초 이어진다" not in hits[0]["글"], hits[0]["글"]
    assert hits[0]["값"]["넘긴초"] > m.SPEECH_CUT_SEC
assert m.over_seconds(0.4500000001) == 0.451 and m.over_seconds(0.454) == 0.454
`);
  assert.equal(r.status, 0, r.stderr);
});

test('전사 파서는 같은 이름의 영상과 낱말 필드를 형식에 따라 고르고 구간 전체 시각을 제외한다', { skip: !그림라이브러리 }, () => {
  const code = `
import json, runpy, sys, tempfile
from pathlib import Path

read = runpy.run_path(sys.argv[1])["transcript_runs"]
first = {"w": "첫째", "s": 0.2, "e": 0.6}
second = {"text": "둘째", "tokens": [1], "start": 1, "end": 1.5}
section = {"text": "구간", "id": 2, "seek": 0, "start": 0, "end": 4}
fields = {"timebase": "video", "words": [section, second]}
named = {**fields, "words.mp4": [first]}
cases = [
    ("전체 파일명 우선", "자동", named, [[0.2, 0.6]]),
    ("모음에서도 전체 파일명 우선", "모음", named, [[0.2, 0.6]]),
    ("단일 전사에서는 words 필드 사용", "단일", named, [[1, 1.5]]),
    ("모음의 동명 words 배열", "모음", fields, [[1, 1.5]]),
    ("설정 객체는 동명 영상 후보에서 제외", "자동",
     {**fields, "words.mp4": {"type": "config", "words": [first]}}, [[1, 1.5]]),
    ("이름으로 고른 일반 배열의 구간 시각 제외", "자동", {**fields, "words.mp4": [section, first]}, [[0.2, 0.6]]),
]
with tempfile.TemporaryDirectory() as folder:
    video, transcript = Path(folder) / "words.mp4", Path(folder) / "sample.json"
    for label, layout, payload, expected in cases:
        transcript.write_text(json.dumps(payload), encoding="utf-8")
        actual, reason = read(video, transcript, 5, layout)
        assert actual == expected, (label, actual, expected, reason)
`;
  const r = spawnSync(py, ['-I', '-X', 'utf8', '-c', code, tool], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
});

test('여러 판의 낱말을 모은 파일에서 영상 이름, 개별 낱말 기록, 실제 영상 바이트로 대응을 확인한다', { skip: 없음 }, (t) => {
  const original = 말영상(t);
  const replacement = 말영상(t, 2);
  const tracks = path.join(path.dirname(original), 'tracks.mp4');
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', original, '-itsoffset', '1.25', '-i', original,
    '-map', '0:v:0', '-map', '0:a:0', '-map', '1:a:0', '-c', 'copy', tracks]);
  const aligned = path.join(path.dirname(original), 'aligned.mp4');
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', original, '-map', '0:v', '-map', '0:a', '-map', '0:a', '-c', 'copy', aligned]);
  const lateDir = path.join(path.dirname(original), 'late');
  fs.mkdirSync(lateDir);
  const delayed = path.join(lateDir, 'text.mp4');
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', original, '-itsoffset', '0.5', '-i', original,
    '-map', '0:v:0', '-map', '1:a:0', '-c', 'copy', delayed]);
  const code = [
    'import hashlib, importlib.util, json, os, shutil, sys',
    'from pathlib import Path',
    'spec = importlib.util.spec_from_file_location("check", sys.argv[1])',
    'm = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)',
    // 이 시험의 여러 JSON이 같은 합성 음성 바이트를 공유한다. 각 바이트·트랙 조합의 첫 검사는 실제 FFmpeg로 한다.
    'probe_clock = m.audio_matches_video_clock',
    'clocks = {}',
    'def cached_clock(media, stream_index=None):',
    '    key = (hashlib.sha256(Path(media).read_bytes()).digest(), stream_index)',
    '    if key not in clocks:',
    '        clocks[key] = probe_clock(media, stream_index)',
    '    return clocks[key]',
    'm.audio_matches_video_clock = cached_clock',
    'video = Path(sys.argv[2]).with_name("segments.mp4"); shutil.copyfile(sys.argv[2], video)',
    'path = video.with_name("final-asr.json")',
    'entry = {"segments": [{"words": [{"word": "Dr.", "start": 0.2, "end": 0.8}, {"word": "Kim", "start": 1.2, "end": 4.6}]}]}',
    'book = {video.stem: entry, "other.mp4": {"segments": []}}',
    'save = lambda: path.write_text(json.dumps(book), encoding="utf-8")',
    'read = lambda explicit=None: m.transcript_runs(video, explicit, 5)',
    'save(); expected = [[0.2, 4.6]]',
    'assert not read()[0] and read()[1], "지문 없는 최초 자동 연결을 거부한다"',
    'assert read(path)[0] == expected, "지문 없는 옛 자료도 명시적으로 선택할 수 있다"',
    'entry["source_sha256"] = hashlib.sha256(video.read_bytes()).hexdigest(); save()',
    'assert read()[0] == expected, "segments라는 이름의 영상을 집계 자료에서 찾고, 약어 뒤까지 한 줄로 잰다"',
    'scene = video.with_name("scene.mp4"); shutil.copyfile(video, scene)',
    'flat = [{"w": "다른 줄.", "s": 0.3, "e": 0.7}]',
    'book["words"] = flat; book[scene.name] = {**entry, "words": flat}; save()',
    'assert read()[0] == expected, "형제 words 배열이 있어도 segments.mp4의 낱말을 고른다"',
    'assert m.transcript_runs(scene, None, 5)[0] == expected, "scene.mp4 한 항목에 segments와 words가 모두 있으면 구조화된 줄을 고른다"',
    'unlisted = video.with_name("unlisted.mp4"); shutil.copyfile(video, unlisted)',
    'assert not m.transcript_runs(unlisted, path, 5)[0], "모음을 명시해도 없는 판에 형제 words 배열을 적용하지 않는다"',
    'single = path.with_name("single.json"); single.write_text(json.dumps({"words": flat}), encoding="utf-8")',
    'assert m.transcript_runs(unlisted, single, 5)[0] == [[0.3, 0.7]], "직접 지정한 단일 낱말 파일은 읽는다"',
    'def selected(media, data):',
    '    single.write_text(json.dumps(data), encoding="utf-8")',
    '    return m.transcript_runs(media, single, 5)[0]',
    'for key in ("source", "source_sha256", "timebase"):',
    '    media = video.with_name(key + ".mp4"); shutil.copyfile(video, media)',
    '    assert selected(media, {**entry, "source": media.name, "timebase": "video"}) == expected, key',
    'for empty in ([], [{"text": "낱말 시각 없음"}]):',
    '    assert selected(scene, {**entry, "segments": empty, "words": flat}) == [[0.3, 0.7]], "쓸 낱말이 없는 segments 다음에는 같은 자료의 words를 쓴다"',
    'assert not selected(unlisted, {"other.mp4": flat, "words": flat}), "다른 판의 flat 목록만 있는 모음을 단일 자료로 오인하지 않는다"',
    `
words_video = video.with_name("words.mp4")
shutil.copyfile(sys.argv[3], words_video)
flat_times = [[0.3, 0.7]]
other_words = [{"word": "다음.", "start": 0.6, "end": 2.0}]
other_times = [[0.6, 2.0]]
untimed = {"word": "시각 없음"}
partial = [{"words": [entry["segments"][0]["words"][0], untimed]}]
root_words = {"source_sha256": hashlib.sha256(words_video.read_bytes()).hexdigest(), "words": flat}
mixed = {**root_words, scene.name: entry}
reserved = {"segments": other_words, "words": flat}
legacy = {"source": scene.name, "segments": entry["segments"], "word_segments": other_words, "timebase": "video"}
cases = [
    ("혼합 파일에서 해당 판 이름을 우선", scene, mixed, True, expected),
    ("혼합 파일의 루트 지문에 해당하는 판", words_video, mixed, True, flat_times),
    ("루트의 source가 다른 영상이어도 이름 맞는 하위 판을 사용", scene, {**mixed, "source": words_video.name}, True, expected),
    ("혼합 파일의 없는 판은 어느 쪽도 쓰지 않음", unlisted, mixed, False, []),
    ("명시한 옛 WhisperX의 보조 어절보다 구조화된 줄 우선", scene, legacy, False, expected),
    ("원본 이름을 안 쓰는 옛 WhisperX도 명시하면 구조화된 줄 사용", scene, {k: v for k, v in legacy.items() if k != "source"}, False, expected),
    ("지문 없는 옛 WhisperX는 자동 사용 안 함", scene, legacy, True, []),
    ("segments라는 판에 대응하는 평평한 낱말", video, reserved, False, other_times, "모음"),
    ("words라는 판에 대응하는 평평한 낱말", words_video, reserved, False, flat_times, "모음"),
    ("예약 키만 있는 모음에서 없는 판의 명시 선택 거부", unlisted, reserved, False, [], "모음"),
    ("구간 안 어절에 시각이 없으면 같은 자료의 유효한 words 사용", scene,
     {**entry, "segments": [{"words": [{"word": "시각 없음"}]}], "words": other_words}, True, other_times),
    ("옛 WhisperX 구간에 시각이 없으면 명시한 자료의 word_segments 사용", scene,
     {**legacy, "segments": [{"text": "시각 없음"}]}, False, other_times),
    ("유효한 words와 word_segments가 같이 있으면 words 우선", scene,
     {**legacy, "segments": [], "words": flat}, False, flat_times),
    ("유효한 구간과 words가 같이 있으면 줄의 마지막 어절까지 사용", scene,
     {**entry, "words": other_words}, True, expected),
    ("대체 낱말이 없으면 구간에서 실제 시각을 아는 어절만 사용", scene,
     {**entry, "segments": partial}, True, [[0.2, 0.8]]),
    ("구간의 일부 어절에만 시각이 있으면 완전한 flat을 우선", scene,
     {**entry, "segments": partial, "words": other_words}, True, other_times),
    ("양쪽 모두 한 어절만 잴 수 있으면 구조화된 줄을 고르고 다른 목록과 합치지 않음", scene,
     {**entry, "segments": partial, "words": [untimed, *other_words]}, True, [[0.2, 0.8]]),
]
failures = []
def check_case(description, media, payload, source, automatic, want, layout="자동", duration=5):
    source.write_text(json.dumps(payload), encoding="utf-8")
    actual, reason = m.transcript_runs(media, None if automatic else source, duration, layout=layout)
    if actual != want:
        failures.append(f"{description} ({source.name}): {actual!r} != {want!r} ({reason})")
    return actual, reason

for description, media, payload, automatic, want, *layout in cases:
    check_case(description, media, payload, path if automatic else single, automatic, want, *layout)

word_segments_video = video.with_name("word_segments.mp4")
take = video.with_name("take.mp4")
for media in (word_segments_video, take):
    shutil.copyfile(video, media)
flat_titles = {"words": flat, "word_segments": other_words}
text_words = [{"text": "말", "start": 0.6, "end": 2.0}]
pause_words = [{"word": "먼저", "start": 0.6, "end": 1.1}, {"word": "다음", "start": 1.46, "end": 2.0}]
structured_book = {"segments": [{"words": text_words}], "words": text_words, take.name: {"words": flat}}
three_titles = {"segments": text_words, "words": flat, "word_segments": [{"text": "끝", "start": 2.1, "end": 2.5}]}
file_cases = [
    ("두 편 모음에서 words 판 선택", words_video, flat_titles, flat_times, "모음"),
    ("두 편 모음에서 word_segments 판 선택", word_segments_video, flat_titles, other_times, "모음"),
    ("두 편 모음에 없는 판 거부", unlisted, flat_titles, []),
    ("명시한 단일 words 읽기", scene, {"words": flat}, flat_times),
    ("빈 segments 다음 같은 단일 자료의 words 읽기", scene, {"segments": [], "words": flat}, flat_times),
    ("text/start/end 배열을 확장자 없는 판명으로 찾음", take, {take.stem: text_words}, other_times),
    ("text/start/end 배열을 전체 파일명으로 찾음", take, {take.name: text_words}, other_times),
    ("원본을 식별한 단일 자료에서는 두 별칭 중 words 우선", scene, {"source": scene.name, **flat_titles}, flat_times),
    ("구조화된 옛 WhisperX에서는 보조 배열보다 구간 우선", scene,
     {"segments": entry["segments"], "word_segments": other_words}, expected),
    ("구조화된 낱말과 함께 있는 장 제목 시각은 구간 선택을 바꾸지 않음", scene,
     {"segments": entry["segments"], "chapters": text_words}, expected),
    ("쉼의 시각 목록은 같은 자료의 words를 가리지 않음", scene,
     {"words": pause_words, "pauses": [{"start": 1.1, "end": 1.46}]}, [[0.6, 1.1], [1.46, 2.0]]),
    ("비어 있는 word_segments가 유효한 words를 가리지 않음", scene, {"words": flat, "word_segments": []}, flat_times),
    ("비어 있는 words 다음 유효한 word_segments 읽기", scene, {"words": [], "word_segments": other_words}, other_times),
    ("최상위 구간의 보조 words를 words 편에 빌려주지 않음", words_video, structured_book, []),
    ("최상위 보조 words가 있어도 실제로 등록된 판은 읽음", take, structured_book, flat_times),
    ("세 예약 키 모음에서 timed text인 segments 판 선택", video, three_titles, other_times, "모음"),
    ("세 예약 키 모음에서 words 판 선택", words_video, three_titles, flat_times, "모음"),
    ("세 예약 키 모음에서 word_segments 판 선택", word_segments_video, three_titles, [[2.1, 2.5]], "모음"),
    ("세 예약 키 모음에서 미등록 영상에 형제의 words를 빌려주지 않음", unlisted, three_titles, []),
]
for blank in ({"text": " ", "words": []}, {"text": " "}):
    file_cases.append((f"공백 구간 {blank!r} 뒤 0.36초 쉬는 한 줄 보존", scene,
                       {"segments": [blank, {"words": pause_words}], "words": pause_words}, [[0.6, 2.0]]))
for description, media, payload, want, *layout in file_cases:
    for source in (path.with_name("shared.json"), path):
        check_case(description, media, payload, source, False, want, *layout)

foreign = {"source": "other.mp4", "words": flat, take.stem: other_words}
foreign_hash = {"source_sha256": "0" * 64, "words": flat, take.stem: other_words}
owned = {**foreign, "source": words_video.name, "source_sha256": root_words["source_sha256"]}
unsigned = {"words": flat, "word_segments": [untimed]}
short_text = [{"text": "짧게", "start": 0.3, "end": 0.7}]
by_stem = {"segments": [{"words": short_text}], "words": short_text, take.stem: other_words}
partly_timed = {**three_titles, "segments": [*text_words, {"text": "끝"}]}
verbose = {"text": "말", "language": "ko", "duration": 5, "words": other_words,
           "segments": [{"id": 0, "seek": 0, "text": "말", "start": 0.2, "end": 2.5, "tokens": [1]}]}
identity_cases = [
    ("강제 모음에서도 다른 원본의 예약 필드는 가져오지 않음", words_video, foreign, "모음", []),
    ("다른 지문을 가진 원본의 예약 필드 거부", words_video, foreign_hash, "모음", []),
    ("부모의 원본 이름과 지문이 모두 일치하는 예약 필드는 읽음", words_video, owned, "모음", flat_times),
    ("예약 필드의 부모가 선언한 시각 기준도 확인", words_video, {**owned, "timebase": "unknown"}, "모음", []),
    ("다른 루트에 있어도 독립된 편 이름은 읽음", take, foreign, "모음", other_times),
    ("예약명 영상도 전체 파일명에 직접 등록한 자료는 읽음", words_video,
     {**foreign_hash, words_video.name: {"words": other_words}}, "모음", other_times),
    ("예약명 stem도 별도 전사 객체에서 자기 출처를 밝히면 읽음", words_video,
     {**foreign, "words": {"source": words_video.name, "words": other_words}}, "모음", other_times),
    ("동명 편의 어절이 모두 미정렬이면 형제 배열을 읽지 않음", word_segments_video, unsigned, "자동", []),
    ("모음을 지정하면 미정렬 형제가 있어도 자신의 유효한 배열은 읽음", words_video, unsigned, "모음", flat_times),
    ("미정렬 편이 포함된 모음의 미등록 영상은 거부", unlisted, unsigned, "자동", []),
    ("정확한 stem이 최상위 구조화된 줄보다 우선", take, by_stem, "자동", other_times),
    ("형제의 stem과 나란한 최상위 words는 words 판이 아님", words_video, by_stem, "자동", []),
    ("형제 stem이 있는 자료의 루트를 미등록 영상에 쓰지 않음", unlisted, by_stem, "자동", []),
    ("자기 stem에 시각 없는 어절만 있으면 유효한 루트로 넘어가지 않음", take,
     {**by_stem, take.stem: [untimed]}, "자동", []),
    ("source가 현재 영상이어도 정확한 이름의 미정렬 항목을 루트로 대체하지 않음", take,
     {**by_stem, "source": take.name, take.stem: [untimed]}, "자동", []),
    ("세 예약 키 중 일부만 정렬된 segments 판의 실제 어절은 보존", video, partly_timed, "모음", other_times),
    ("segments의 미정렬 어절로 word_segments 판 소유자가 바뀌지 않음", word_segments_video, partly_timed, "모음", [[2.1, 2.5]]),
    ("세 예약 키에 정렬되지 않은 어절이 섞여도 미등록 영상은 거부", unlisted, partly_timed, "자동", []),
    ("verbose_json 단일 전사에서 구간 설명과 구별되는 최상위 낱말 시각 사용", scene, verbose, "자동", other_times),
    ("정확한 파일명 값이 null이면 같은 이름의 stem도 읽지 않음", take,
     {**by_stem, take.name: None}, "자동", []),
    ("등록된 일반 stem 값이 null이면 최상위 구간을 읽지 않음", take,
     {**by_stem, take.stem: None}, "자동", []),
    ("등록된 예약명 값이 null이면 형제 words를 읽지 않음", word_segments_video,
     {"words": flat, "word_segments": None}, "자동", []),
    ("빈 지문을 선언한 예약 배열을 강제 모음에서도 거부", words_video,
     {"words": flat, "source_sha256": ""}, "모음", []),
    ("이름 아래에 직접 등록한 구간 배열은 긴 쉼 뒤 낱말까지 한 줄로 보존", take,
     {take.stem: [{"words": pause_words}], "words": flat}, "자동", [[0.6, 2.0]]),
    ("verbose 전사에 비발화 시각 목록이 있어도 낱말을 보존", scene,
     {**verbose, "nonspeech_sections": [{"start": 2.6, "end": 3.0}]}, "자동", other_times),
    ("verbose 전사에 빈 경고 목록이 있어도 낱말을 보존", scene,
     {**verbose, "warnings": []}, "자동", other_times),
    ("편 이름 아래의 구간 시각을 낱말 시각으로 쓰지 않음", take,
     {take.stem: verbose["segments"]}, "자동", []),
    ("같은 구간 배열을 segments로 감싸도 어절이 없으면 낱말 시각 없음", take,
     {take.stem: {"segments": verbose["segments"]}}, "자동", []),
]
for description, media, payload, layout, want in identity_cases:
    check_case(description, media, payload, single, False, want, layout)

speakers_video = video.with_name("speakers.mp4")
text_video = video.with_name("text.mp4")
for media in (speakers_video, text_video):
    shutil.copyfile(video, media)
null_words = [{"text": "미정렬", "words": None}, *short_text]
token_word = {"word": "끝", "text": "끝", "start": None, "end": None, "tokens": [1]}
token_titles = {**three_titles, "segments": [*text_words, token_word]}
speaker_labels = {"source": speakers_video.name, "speakers": {"SPEAKER_00": "화자"}, "words": other_words}
text_titles = {"text": other_words, "words": flat}
section_titles = {"segments": [{"words": flat}], "words": other_words}
metadata_cases = [
    ("낱말 값이 null인 옛 구간과 함께 직접 제공한 최상위 낱말", scene,
     {"segments": null_words, "words": other_words}, "단일", other_times),
    ("낱말 값이 null인 구간에 대체 낱말도 없으면 시각 없음", scene, {"segments": null_words}, "자동", []),
    ("미정렬 어절의 토큰이 있어도 미등록 편은 거부", unlisted, token_titles, "자동", []),
    ("토큰이 있는 미정렬 어절 옆에서 해당 편의 정렬된 어절만 사용", video, token_titles, "모음", other_times),
    ("영상 이름과 같은 화자 이름표가 있어도 원본의 낱말 사용", speakers_video, speaker_labels, "자동", other_times),
    ("같은 이름이 독립된 하위 전사 객체이면 그 낱말 사용", speakers_video,
     {**speaker_labels, "speakers": {"source": speakers_video.name, "words": flat}}, "자동", flat_times),
    ("text라는 편에는 그 편의 낱말을 사용", text_video, text_titles, "자동", other_times),
    ("text라는 편이 포함된 모음의 미등록 편은 거부", unlisted, text_titles, "자동", []),
    ("시작과 끝 시각만 있는 컷 목록은 최상위 낱말을 가리지 않음", scene,
     {"words": other_words, "cuts": [{"start": 0, "end": 1}]}, "자동", other_times),
    ("일반 이름 아래에 어절과 시각이 있으면 독립 편으로 선택", take,
     {"words": flat, take.stem: other_words}, "자동", other_times),
    ("모음으로 지정하면 segments 편의 구조와 독립인 words 편 선택", words_video, section_titles, "모음", other_times),
    ("같은 바이트를 단일로 지정하면 최상위 구간의 낱말 사용", words_video, section_titles, "단일", flat_times),
    ("해석할 수 없는 부모 시각 기준을 미정렬 형제가 가리지 않음", words_video,
     {**unsigned, "timebase": "unknown"}, "모음", []),
    ("부모 시각 기준이 영상이면 해당 편의 낱말 시각 사용", words_video,
     {**unsigned, "timebase": "video"}, "모음", flat_times),
    ("speakers 이름 아래 실제 낱말 배열이면 speakers 편이 소유", speakers_video,
     {"words": flat, "speakers": other_words}, "자동", other_times),
    ("낱말을 가진 speakers 편이 있는 모음에서 미등록 편은 거부", unlisted,
     {"words": flat, "speakers": other_words}, "자동", []),
    ("빈 일반 편 항목도 형제 words를 미등록 편에 허용하지 않음", unlisted,
     {"words": flat, take.stem: []}, "자동", []),
]
for description, media, payload, layout, want in metadata_cases:
    actual, reason = check_case(description, media, payload, single, False, want, layout)
    if bool(actual) == bool(reason):
        failures.append(f"{description}: 낱말 시각과 제외 사유 조합이 잘못됨 ({actual}, {reason})")
    if media == unlisted and not actual and "--받아쓰기형식" not in (reason or ""):
        failures.append(f"{description}: 판을 선택할 수 없을 때 형식 지정 안내가 없음 ({reason})")

cuts_video = video.with_name("cuts.mp4")
take_02 = video.with_name("take_02.mp4")
for media in (cuts_video, take_02):
    shutil.copyfile(video, media)
text_binding = {"source": text_video.name, "text": flat, "words": flat}
null_tail = {"segments": [{"word": "앞", "start": 0.1, "end": 0.2}, {"text": "끝", "words": None}], "words": flat}
token_timing = [{"text": "이어지는", "tokens": [1], "start": 0.6, "end": 2.0}]
speaker_child = {"source": speakers_video.name, "words": None}
cuts_parent = {"source": "other.mp4", "words": flat}
section_header = {"text": "앞말과 뒷말", "language": "ko", "duration": 5, "source": video.name,
                  "segments": [{"text": "앞말과 뒷말", "start": 0.6, "end": 2.0}]}
marker = {"segments": [{"word": None, "words": other_words}], "words": flat, "word_segments": [{"word": "끝", "start": 2.1, "end": 2.5}]}
clock_only = {take_02.stem: [{"start": 0.6, "end": 2.0}], "words": flat}
field_cases = [
    ("원본과 이름이 겹치는 text 배열의 부모 시계가 맞지 않으면 거부", text_video,
     {**text_binding, "timebase": "unknown"}, "자동", []),
    ("원본과 이름이 겹치는 text 배열의 부모 시계가 영상이면 허용", text_video,
     {**text_binding, "timebase": "video"}, "자동", flat_times),
    ("실제 어절 뒤 null 구간 하나가 있어도 형제 시각을 미등록 편에 주지 않음", unlisted, null_tail, "자동", []),
    ("모음에서 같은 배열의 주인에게는 실제 어절의 시각을 보존", video, null_tail, "모음", [[0.1, 0.2]]),
    ("words 안에서 text와 tokens로 기록한 어절은 그 시각을 사용", scene,
     {"source": scene.name, "words": token_timing}, "자동", other_times),
    ("segments 안에서 text와 tokens만 가진 구간의 양끝을 어절로 쓰지 않음", scene,
     {"source": scene.name, "segments": token_timing}, "자동", []),
    ("자기 원본을 선언한 화자명 편에 시각이 없으면 형제 words를 차단", speakers_video,
     {"speakers": speaker_child, "words": flat}, "자동", []),
    ("자기 원본을 선언한 화자명 편에 유효한 단어가 있으면 사용", speakers_video,
     {"speakers": {**speaker_child, "words": other_words}, "words": flat}, "자동", other_times),
    ("타 원본 아래 컷이라는 이름에 직접 등록한 어절은 독립 편에 속함", cuts_video,
     {**cuts_parent, "cuts": other_words}, "자동", other_times),
    ("타 원본의 컷 목록에 위치만 있으면 cuts 편에 쓰지 않음", cuts_video,
     {**cuts_parent, "cuts": [{"start": 0.6, "end": 2.0}]}, "자동", []),
    ("모음으로 지정해도 소유자가 있는 verbose 구간 설명을 어절로 읽지 않음", video, section_header, "모음", []),
    ("같은 verbose 구간 안에 어절이 있으면 구간 전체가 아닌 어절의 시각만 사용", video,
     {**section_header, "segments": [{"text": "앞말과 뒷말", "start": 0.2, "end": 2.5, "words": other_words}]}, "모음", other_times),
    ("빈 word 표시와 함께 실제 어절 배열이 든 단일 구간은 보존", scene, marker, "자동", other_times),
    ("빈 word 표시 없이도 동일한 단일 구간의 어절 사용", scene,
     {**marker, "segments": [{"words": other_words}]}, "자동", other_times),
    ("낱말 글이 생략된 옛 편명별 시각을 정확한 이름으로 조회", take_02, clock_only, "자동", other_times),
    ("글 없는 시각이 등록된 편의 형제 words를 미등록 편에 적용하지 않음", unlisted, clock_only, "자동", []),
]
for description, media, payload, layout, want in field_cases:
    actual, reason = check_case(description, media, payload, single, False, want, layout)
    if bool(actual) == bool(reason):
        failures.append(f"{description}: 시각과 제외 사유가 함께 맞아야 함 ({actual}, {reason})")

owner_cases = []
def ownership(description, media, data, want, layout="자동", *, discover=False):
    owner_cases.append((description, media, data, layout, discover, want))

# 같은 바이트가 한 편의 대체 어절 목록일 수도 있고, 별칭과 같은 이름을 쓰는 편들의 모음일 수도 있다.
for layout, want in [("자동", []), ("단일", flat_times), ("모음", other_times)]:
    ownership("두 별칭과 편 이름이 겹침 / " + layout, word_segments_video, flat_titles, want, layout)
first_word = {"text": "앞", "start": 0.1, "end": 0.2}
bad_rows = [{"word": None, "text": "끝", "words": None}, {"word": None, "text": "끝", "tokens": [1]}]
variants = [("기본", [first_word])]
for i, bad in enumerate(bad_rows):
    variants.extend([(f"손상행 {i} 먼저", [bad, first_word]), (f"손상행 {i} 나중", [first_word, bad])])
for label, rows in variants:
    ambiguous = {"segments": rows, "words": flat}
    for layout, want in [("자동", []), ("단일", flat_times), ("모음", [[0.1, 0.2]])]:
        ownership(label + " / 등록 편 / " + layout, video, ambiguous, want, layout)
    ownership(label + " / 미등록 편", scene, ambiguous, [])
    ownership(label + " / 미등록 편 / 모음", scene, ambiguous, [], "모음")

nested = {"words": other_words}
for label, rows in [("기본", [nested]), ("미정렬 행 먼저", [untimed, nested]), ("미정렬 행 나중", [nested, untimed])]:
    payload = {"segments": rows, "words": other_words}
    ownership("실제 구간과 독립 어절 표지 / " + label, scene, payload, other_times if len(rows) == 1 else [])
    ownership("단일 전사로 지정한 실제 구간 안의 어절 / " + label, scene, payload, other_times, "단일")
section_only = {"text": "앞말과 뒷말", "words": None, "start": 0.6, "end": 2.0}
for label, payload in [("최상위 배열", [section_only]), ("words", {"words": [section_only]}),
                       ("segments", {"segments": [section_only]})]:
    ownership("미정렬 구간 자체의 시각 제외 / " + label, scene, payload, [], "단일")
ownership("words 안에 미정렬 구간이 있어도 별도 어절은 보존", scene, {"words": [section_only, *flat]}, flat_times, "단일")
ownership("출처가 null인 화자 이름표가 있어도 verbose 문서의 낱말 사용", scene,
          {**verbose, "speakers": {"source": None, "SPEAKER_00": "화자"}}, other_times)
for key, annotation, separate in [
    ("scenes", [{"start": 0, "end": 4, "title": "장"}], flat),
    ("metadata", {"source": "upload"}, {"source": "metadata.mp4", "words": flat}),
]:
    for layout, want in [("자동", other_times), ("단일", other_times), ("모음", [])]:
        ownership(key + " / 부가 정보가 붙은 단일 자료 / " + layout, scene, {"words": other_words, key: annotation}, want, layout)
    named = video.with_name(key + ".mp4")
    shutil.copyfile(video, named)
    ownership(key + " / 별도 전사에 등록한 영상", named, {"words": other_words, key: separate}, flat_times)
    ownership(key + " / 별도 전사에 없는 영상", scene, {"words": other_words, key: separate}, [])

for media in (text_video, words_video):
    digest = hashlib.sha256(media.read_bytes()).hexdigest()
    parent = {"source": media.name, "source_sha256": digest, "timebase": "unknown"}
    child = {"timebase": "video", "words": flat}
    for label, fields in [("자체 출처 없음", {}), ("자체 출처 null", {"source": None}),
                          ("자체 지문 없는 이름만", {"source": media.name})]:
        ownership(media.stem + " / 부모 지문과 자식 시계 혼합 거부 / " + label, media,
                  {**parent, media.stem: {**child, **fields}}, [], discover=True)
    signed = {**child, "source": media.name, "source_sha256": digest}
    ownership(media.stem + " / 같은 원본의 지문이 있어도 충돌하는 시계는 거부", media,
              {**parent, media.stem: signed}, [], discover=True)
    ownership(media.stem + " / 같은 원본과 같은 시각 기준", media,
              {**parent, "timebase": "video", media.stem: signed}, flat_times, discover=True)
    ownership(media.stem + " / 다른 원본 아래 온전히 식별된 독립 자료", media,
              {"source": "elsewhere.mp4", "timebase": "unknown", media.stem: signed}, flat_times, discover=True)
    ownership(media.stem + " / 빈 부모 원본 표시는 다른 원본이라는 증거가 아님", media,
              {"source": None, "timebase": "unknown", media.stem: signed}, [], discover=True)
ownership("출처가 null이어도 명시한 자료에서 부모의 부적합한 시계를 지울 수 없음", text_video,
          {"source": text_video.name, "timebase": "unknown", "text": {"source": None, "words": flat}}, [])
ownership("직접 지정한 부모의 PCM 시계에서 자식이 선언한 정상 트랙만 대조", text_video,
          {"source": text_video.name, "timebase": "pcm", "text": {"audio_stream_index": 1, "words": flat}}, flat_times)
early = {"word": "먼저.", "start": 0.1, "end": 0.2}
for label, rows, want in [
    ("빈 구간 먼저", [{"words": []}, *other_words], other_times),
    ("빈 구간 나중", [*other_words, {"words": []}], other_times),
    ("평평한 어절 먼저", [early, {"words": other_words}], [[0.1, 0.2], [0.6, 2.0]]),
    ("하위 어절 구간 먼저", [{"words": other_words}, early], [[0.6, 2.0], [0.1, 0.2]]),
]:
    ownership("편 이름 아래 섞인 구간과 어절을 모두 보존 / " + label, take, {take.stem: rows}, want)
for description, media, payload, layout, discover, want in owner_cases:
    actual, reason = check_case(description, media, payload, path if discover else single, discover, want, layout)
    if bool(actual) == bool(reason):
        failures.append(f"{description}: 실제 시각 또는 제외 사유가 있어야 함 ({actual}, {reason})")

audio_video = video.with_name("audio.mp4")
shutil.copyfile(video, audio_video)
audio_doc = {"source_sha256": hashlib.sha256(audio_video.read_bytes()).hexdigest(), "words": other_words}
media_cases = [
    ("영상명 audio와 겹치는 표본율·채널 메타데이터", audio_video,
     {**audio_doc, "audio": {"sample_rate": 16000, "channels": 1}}, "자동", True, other_times),
    ("영상명 audio와 겹치는 숫자 메타데이터", audio_video,
     {**audio_doc, "audio": 16000}, "자동", True, other_times),
    ("audio에 실제 하위 전사와 영상 지문을 둔 경우", audio_video,
     {**audio_doc, "audio": {**audio_doc, "words": flat}}, "자동", True, flat_times),
]
for kind, extra in [("non_speech", {}), ("speaker_turn", {"speaker": "SPEAKER_00", "text": "화자"})]:
    nonword = {"type": kind, "start": 0.6, "end": 2, **extra}
    media_cases.extend([
        (kind + " / 이름별 모음의 구간", take, {take.stem: [nonword]}, "모음", False, []),
        (kind + " / 단일 words 안의 구간", scene, {"words": [nonword]}, "단일", False, []),
        (kind + " / 정상 어절과 함께 있는 구간", take,
         {take.stem: [{**nonword, "word": "구간"}, {"type": "word", "word": "말", "start": 0.3, "end": 0.7}]},
         "자동", False, flat_times),
    ])
if os.name == "nt":
    scene_hash = hashlib.sha256(scene.read_bytes()).hexdigest()
    signed_scene = {"source": scene.name, "source_sha256": scene_hash, "timebase": "video", "words": other_words}
    parent_clock = {"source": scene.name.upper(), "source_sha256": scene_hash, "timebase": "unknown"}
    media_cases.append(("Windows / 대문자 원본 이름과 현재 지문", scene,
                        {**signed_scene, "source": scene.name.upper()}, "자동", True, other_times))
    for key in (scene.name, scene.stem):
        media_cases.extend([
            ("Windows / 대문자 편명 " + key, scene, {key.upper(): signed_scene}, "자동", True, other_times),
            ("Windows / 같은 원본의 부모 시계와 충돌 / " + key, scene,
             {**parent_clock, key: signed_scene}, "자동", True, []),
        ])
        for layout in ("자동", "모음"):
            media_cases.append(("Windows / 대소문자만 다른 두 편명 / " + key + " / " + layout, scene,
                                {key: signed_scene, key.upper(): {**signed_scene, "words": flat}}, layout, False, []))
late_text = Path(sys.argv[6])
late_words = late_text.with_name("words.mp4")
shutil.copyfile(late_text, late_words)
for media in (late_text, late_words):
    signed_child = {"source_sha256": hashlib.sha256(media.read_bytes()).hexdigest(), "words": flat}
    for label, child, want in [("지문만 있는 자식", signed_child, []),
                               ("자기 지문과 시계를 함께 선언한 자식", {**signed_child, "timebase": "video"}, flat_times)]:
        media_cases.append((media.stem + " / 실제 0.5초 지연 음성 / " + label, media,
                            {"timebase": "video", media.stem: child}, "자동", True, want))

# 구간과 평평한 어절이 모두 있는 segments는 단일 전사와 동명 편을 구분할 수 없다.
for inside in (False, True):
    interval = [0.6, 2.0] if inside else [2.2, 2.5]
    subgroup = {"words": [{"word": "계속", "start": interval[0], "end": interval[1]}]}
    label = "범위 안" if inside else "범위 밖"
    bundle = {"segments": [early, subgroup], "words": flat}
    for layout, media, want in [
        ("자동", unlisted, []), ("자동", video, []), ("모음", unlisted, []),
        ("모음", video, [[0.1, 0.2], interval] if inside else [[0.1, 0.2]]),
        ("단일", unlisted, [interval] if inside else flat_times),
    ]:
        media_cases.append((label + " 하위 어절과 평평한 어절 / " + media.stem + " / " + layout,
                            media, bundle, layout, False, want, 2.1))
scenes_video = video.with_name("scenes.mp4")
grouped_scenes = {"scenes": [{"words": other_words}], "words": flat}
named_without_words = {"take": {"source": take.name, "text": "시각 없는 대사"}, "words": flat}
media_cases.extend([
    ("scenes 편의 구간 안에 명시된 실제 어절 사용", scenes_video, grouped_scenes, "자동", False, other_times),
    ("scenes 편에 등록된 구간이 있어도 미등록 편에 최상위 words를 주지 않음", unlisted, grouped_scenes, "자동", False, []),
    ("자기 원본을 밝힌 편에 낱말이 없으면 그 편의 시각 없음", take, named_without_words, "자동", False, []),
    ("시각 없는 편이 원본을 밝힌 모음이면 미등록 편에 형제 words 사용 금지", unlisted, named_without_words, "자동", False, []),
    ("명시적으로 정렬된 낱말에 비어 있는 하위 words 표지가 있어도 시각을 사용", scene,
     {"words": [{"word": "계속", "words": None, "start": 0.6, "end": 2}]}, "단일", False, other_times),
    ("명시된 어절 다음 미정렬 구간 행을 덧붙여도 그 어절 시각은 보존", scene,
     {"words": [early, section_only]}, "단일", False, [[0.1, 0.2]]),
    ("구간 안의 실제 어절은 이름 미지정 비발화 시각표가 함께 있어도 유효", scene,
     {"segments": [{"words": pause_words}], "silences": [{"start": 1.1, "end": 1.46}]}, "자동", False, other_times),
])
scene_hash = hashlib.sha256(scene.read_bytes()).hexdigest()
scope = {"source": scene.name, "source_sha256": scene_hash, "timebase": "video", "audio_stream_index": 1}
for form in ("어절", "구간"):
    for label, claims, want in [
        ("자체 선언 없음", {}, flat_times), ("일치하는 선언", scope, flat_times),
        ("다른 원본", {"source": "other.mp4"}, []), ("다른 지문", {"source_sha256": "0" * 64}, []),
        ("다른 시간 기준", {"timebase": "pcm"}, []), ("다른 음성 트랙", {"audio_stream_index": 2}, []),
    ]:
        row = {**claims, **flat[0]} if form == "어절" else {**claims, "words": flat}
        media_cases.append(("선택한 원본의 하위 " + form + " / " + label, scene, {**scope, "words": [row]}, "자동", True, want))
for label, declaration in [("다른 원본", {"source": "other.mp4"}), ("다른 시계", {"timebase": "unknown"})]:
    bundle = {"segments": [{**early, **declaration}, {"words": other_words}], "words": flat}
    media_cases.extend([
        ("독립 어절의 " + label + " 선언이 형식 모호성을 없애지 않음", unlisted, bundle, "자동", False, []),
        ("모음 선택 후 " + label + " 어절 처리", video, bundle, "모음", False,
         other_times if "source" in declaration else []),
    ])
late_digest = hashlib.sha256(late_text.read_bytes()).hexdigest()
video_track = {"source_sha256": late_digest, "timebase": "video", "audio_stream_index": 1}
for track, want in [(1, other_times), (2, [])]:
    media_cases.append((f"지연 영상에서 원본의 영상 시계에 어절이 트랙 {track}만 선언", late_text,
                        {**video_track, "words": [{**other_words[0], "audio_stream_index": track}]}, "자동", True, want))
attested = {"source_sha256": late_digest, "timebase": "video"}
for form, signed_row, sibling in [
    ("구간", {**attested, "words": other_words}, {"words": flat}),
    ("어절", {**attested, **other_words[0]}, flat[0]),
]:
    for label, rows, want in [
        ("자체 지문과 시계", [signed_row], other_times), ("지문 없는 형제만", [sibling], []),
        ("같은 원본의 시각 불명 어절 먼저", [sibling, signed_row], []), ("같은 원본의 시각 불명 어절 나중", [signed_row, sibling], []),
    ]:
        media_cases.append(("지연 영상·상위에는 지문만 선언 / " + form + " / " + label, late_text,
                            {"source_sha256": late_digest, "words": rows}, "자동", True, want))
media_cases.extend([
    ("원본 이름과 표본율만 있는 metadata는 별도 전사가 아님", scene,
     {"words": other_words, "metadata": {"source": scene.name, "sample_rate": 16000}}, "자동", False, other_times),
    ("현재 영상 이름과 원본·채널 수만 있는 audio 설정은 루트 낱말 보존", audio_video,
     {**audio_doc, "audio": {"source": audio_video.name, "channels": 1}}, "자동", True, other_times),
])
for description, media, payload, layout, discover, want, *duration in media_cases:
    source = media.with_suffix(".words.json") if discover else single
    actual, reason = check_case(description, media, payload, source, discover, want, layout, *duration)
    if bool(actual) == bool(reason):
        failures.append(f"{description}: 실제 시각 또는 제외 사유가 있어야 함 ({actual}, {reason})")

known_short = {"source_sha256": late_digest, "timebase": "video", "word": "앞", "start": 0.1, "end": 0.3}
unchecked = {"word": "계속", "start": 0.5, "end": 1.6}
short_times = [[0.1, 0.3]]
clock_cases = []
for form in ("어절", "구간"):
    for label, claims, speech, want in [
        ("같은 원본, 시각 불명", {}, True, []),
        ("같은 원본, 알 수 없는 시각 선언", {"source": late_text.name, "timebase": "unknown"}, True, []),
        ("다른 영상 이름", {"source": "elsewhere.mp4"}, True, short_times),
        ("다른 원본 지문", {"source_sha256": "0" * 64}, True, short_times),
        ("비발화 표지", {"timebase": "unknown"}, False, short_times),
    ]:
        item = unchecked if speech else {"type": "non_speech", "start": 0.5, "end": 1.6}
        piece = {**claims, **item} if form == "어절" else {**claims, "words": [item]}
        for order, rows in [("먼저", [piece, known_short]), ("나중", [known_short, piece])]:
            clock_cases.append((form + " / " + label + " / " + order, late_text,
                                {"source_sha256": late_digest, "words": rows}, "자동", True, want))
    bare = unchecked if form == "어절" else {"words": [unchecked]}
    clock_cases.append((form + " / 원본 표시 없는 포장에 미확인 발화가 남으면 음성으로 확인", late_text,
                        {"words": [known_short, bare]}, "자동", True, []))
multi = Path(sys.argv[4])
clock_cases.extend([
    ("명시한 모음의 video 시계를 현재 편에 적용", late_text,
     {"timebase": "video", late_text.name: {"words": other_words}}, "모음", False, other_times),
    ("명시한 모음의 정상 PCM 트랙만 대조", multi,
     {"timebase": "pcm", "audio_stream_index": 1, multi.name: {"words": other_words}}, "모음", False, other_times),
    ("명시한 모음의 실제로 밀린 PCM 트랙은 거부", multi,
     {"timebase": "pcm", "audio_stream_index": 2, multi.name: {"words": other_words}}, "모음", False, []),
    ("같은 부모 지문과 video 기준 아래 자식도 같은 지문이면 사용", late_text,
     {"source_sha256": late_digest, "timebase": "video", late_text.name: {"source_sha256": late_digest, "words": other_words}},
     "자동", True, other_times),
    ("부모만 지문을 보장하면 자동 발견한 독립 자식은 거부", late_text,
     {"source_sha256": late_digest, "timebase": "video", late_text.name: {"words": other_words}}, "자동", True, []),
    ("다른 부모 지문에서 video 기준만 가져올 수 없음", late_text,
     {"source_sha256": "0" * 64, "timebase": "video", late_text.name: {"source_sha256": late_digest, "words": other_words}},
     "자동", True, []),
])
for kind, want in [("segment", other_times), ("utterance", other_times), ("non_speech", [])]:
    clock_cases.append((kind + " / 구간의 종류에 따라 내부 어절을 사용", scene,
                        {"segments": [{"type": kind, "words": other_words}]}, "단일", False, want))
for label, evidence, want in [("부모 지문만", {}, []), ("자체 지문과 영상 시계", {"source_sha256": late_digest}, other_times)]:
    clock_cases.append(("지연 음성의 자동 하위 전사 / " + label, late_text,
                        {"source_sha256": late_digest, late_text.stem: {**evidence, "timebase": "video", "words": other_words}},
                        "자동", True, want))

# 제목·화자·파일 원본을 설명하는 메타데이터와 실제 이름별 전사를 같은 입력 형식에서 대조한다.
timing_book = {"segments": [{"words": flat}], take.stem: [{"start": 0.6, "end": 2.0}]}
text_book = {"segments": [{"words": flat}], take.stem: {"text": "시각 없는 대사"}}
clock_cases.extend([
    ("구간 모음에서 편명 아래 시각 전용 어절 선택", take, timing_book, "자동", False, other_times),
    ("시각 전용 편을 가진 모음에서 미등록 편은 거부", unlisted, timing_book, "자동", False, []),
    ("시각 전용 편과 구간을 단일로 명시하면 최상위 구간 사용", unlisted, timing_book, "단일", False, flat_times),
    ("시각 없는 대사를 담은 자기 이름의 항목을 최상위 구간으로 대체하지 않음", take, text_book, "자동", False, []),
    ("같은 자료를 단일로 직접 지정하면 최상위 구간 사용", take, text_book, "단일", False, flat_times),
    ("장면 제목의 문자열 키워드는 별도 전사가 아님", scene,
     {"words": other_words, "scenes": [{"title": "도입", "words": ["인사"]}]}, "자동", False, other_times),
    ("장면 항목 안의 시각 있는 낱말은 실제 전사", scenes_video,
     {"words": flat, "scenes": [{"title": "도입", "words": other_words}]}, "자동", False, other_times),
    ("원본 이름만 담은 audio 메타데이터는 루트 어절 유지", scene,
     {"words": other_words, "audio": {"source": scene.name}}, "자동", False, other_times),
    ("실제 audio 편의 원본 이름과 어절 배열이 있으면 독립 전사", audio_video,
     {"words": flat, "audio": {"source": audio_video.name, "words": other_words}}, "자동", False, other_times),
])
multi_hash = hashlib.sha256(multi.read_bytes()).hexdigest()
for track, want in [(1, other_times), (2, [])]:
    child = {"source_sha256": multi_hash, "timebase": "pcm", "audio_stream_index": track, "words": other_words}
    clock_cases.append((f"범위를 좁힌 PCM 선언 / 실제 트랙 {track}", multi,
                        {"timebase": "pcm", multi.name: child}, "자동", True, want))
scope_video = {"source_sha256": late_digest, "timebase": "video"}
for label, declaration, want in [
    ("같은 이름과 시계를 반복", {"source": late_text.name, "timebase": "video"}, other_times),
    ("다른 원본 이름을 선언", {"source": "other.mp4", "timebase": "video"}, []),
    ("일치하는 이름에 다른 시계 선언", {"source": late_text.name, "timebase": "pcm"}, []),
]:
    clock_cases.append(("검증된 루트 안의 어절 / " + label, late_text,
                        {**scope_video, "words": [{**other_words[0], **declaration}]}, "자동", True, want))
timing_row = {"start": 0.6, "end": 2.0, **scope_video}
for label, row, want in [("어절 시각", timing_row, other_times),
                         ("같은 시각의 비발화 표지", {**timing_row, "type": "non_speech"}, [])]:
    clock_cases.append(("words 안의 자체 지문과 시계가 있는 글 없는 행 / " + label, late_text,
                        {**scope_video, "words": [row]}, "자동", True, want))
for label, flagged in [
    ("끝 시각 null", {"word": "미정렬", "start": 0.1, "end": None}),
    ("글만 있는 w", {"w": "미정렬"}),
    ("시각 없는 어절과 토큰", {"word": "미정렬", "tokens": [1]}),
]:
    mixed = {"segments": [flagged, {"words": other_words}], "words": flat}
    clock_cases.extend([
        (label + " / 자동은 미등록 영상의 형식을 추측하지 않음", unlisted, mixed, "자동", False, []),
        (label + " / 예약 필드와 동명인 영상도 자동 추측 금지", video, mixed, "자동", False, []),
        (label + " / 단일 지정은 정상 하위 어절을 사용", scene, mixed, "단일", False, other_times),
        (label + " / 모음 지정은 해당 편의 실제 어절만 사용", video, mixed, "모음", False, other_times),
        (label + " / 모음 지정은 다른 편의 독립 시각 사용", words_video, mixed, "모음", False, flat_times),
        (label + " / 원본 이름을 명시한 단일 문서는 자동 선택 가능", scene,
         {**mixed, "source": scene.name}, "자동", False, other_times),
        (label + " / 원본 지문을 명시한 단일 문서 자동 탐색", scene,
         {**mixed, "source_sha256": hashlib.sha256(scene.read_bytes()).hexdigest()}, "자동", True, other_times),
    ])
for description, media, payload, layout, discover, want in clock_cases:
    source_file = media.with_suffix(".words.json") if discover else single
    actual, reason = check_case(description, media, payload, source_file, discover, want, layout)
    if bool(actual) == bool(reason):
        failures.append(f"{description}: 실제 시각 또는 제외 사유가 있어야 함 ({actual}, {reason})")

partial_cases = []
elsewhere_hash = hashlib.sha256(take.read_bytes()).hexdigest()
for form in ("어절", "구간"):
    for label, extra, want in [
        ("소유와 시계 미확인", unchecked, []),
        ("같은 시작 시각·긴 미확인 발화", {**unchecked, "start": known_short["start"]}, []),
        ("시계를 알 수 없는 발화", {**unchecked, "timebase": "unknown"}, []),
        ("다른 원본 지문", {**unchecked, "source_sha256": elsewhere_hash}, short_times),
        ("비발화 시간표", {"type": "non_speech", "start": 0.5, "end": 1.6}, short_times),
        ("시각이 비어 있는 단어", {"word": "계속"}, short_times),
    ]:
        piece = extra if form == "어절" else {"words": [extra]}
        for order, rows in [("앞", [piece, known_short]), ("뒤", [known_short, piece])]:
            for discover in (False, True):
                mode = "자동 탐색" if discover else "직접 지정"
                partial_cases.append((form + " / " + label + " / " + order + " / " + mode, late_text,
                                      {"words": rows}, "자동", discover, want))
owner_only = {take.stem: {"source": take.name}, "segments": [{"words": flat}]}
audio_text = {audio_video.stem: text_words, "words": flat}
prompted = {"words": other_words, "prompt": {"type": "prompt", "text": "회의 용어"}}
partial_cases.extend([
    ("자기 이름 아래 source만 남은 편을 루트 구간으로 대체하지 않음", take, owner_only, "자동", False, []),
    ("자기 이름과 어절이 함께 있는 편 사용", take,
     {**owner_only, take.stem: {"source": take.name, "words": other_words}}, "자동", False, other_times),
    ("audio 편의 text/start/end 배열 선택", audio_video, audio_text, "자동", False, other_times),
    ("audio 편이 있는 모음에서 미등록 영상에 루트 words를 쓰지 않음", unlisted, audio_text, "자동", False, []),
    ("audio 편 모음을 단일로 지정하면 최상위 words 사용", audio_video, audio_text, "단일", False, flat_times),
    ("외부 전사용 prompt의 설명은 루트 어절을 가리지 않음", scene, prompted, "자동", False, other_times),
    ("prompt가 붙은 전사를 단일로 지정해도 같은 어절 사용", scene, prompted, "단일", False, other_times),
])
for parent_base in ("video", "pcm"):
    for word_track, want in [(1, flat_times), (2, [])]:
        short_word = {**flat[0], "timebase": parent_base, "audio_stream_index": word_track}
        partial_cases.append((f"{parent_base} 부모와 자기 트랙 1 선언에 하위 트랙 {word_track}", multi,
                              {"timebase": parent_base, multi.name: {"audio_stream_index": 1, "words": [short_word]}},
                              "모음", False, want))
    for child_track, want in [(1, other_times), (2, [] if parent_base == "pcm" else other_times)]:
        partial_cases.append((f"{parent_base} 부모 아래 트랙 {child_track}만 선언한 자식", multi,
                              {"timebase": parent_base, multi.name: {"audio_stream_index": child_track, "words": other_words}},
                              "모음", False, want))
for root, discover in [({"source_sha256": late_digest}, True), ({}, True), ({"source_sha256": late_digest}, False)]:
    kind = ("같은 지문" if root else "지문 없음") + (" / 자동" if discover else " / 명시")
    alternatives = {"segments": [{"words": [known_short, unchecked]}], **root}
    verified_long = {**unchecked, "source_sha256": late_digest, "timebase": "video"}
    partial_cases.extend([
        ("짧은 대체표가 긴 미확인 발화를 가리지 못함 / " + kind, late_text,
         {**alternatives, "words": [known_short]}, "자동", discover, []),
        ("두 발화를 모두 검증한 대체표 / " + kind, late_text,
         {**alternatives, "words": [known_short, verified_long]}, "자동", discover, [[0.1, 1.6]]),
    ])
repeat_short = {**known_short, "word": "네"}
repeat_long = {**unchecked, "word": "네"}
partial_cases.extend([
    ("두 번 말한 네를 한 번만 담은 대체표는 긴 발화를 덮지 못함", late_text,
     {"source_sha256": late_digest, "segments": [{"words": [repeat_short, repeat_long]}], "words": [repeat_short]},
     "자동", True, []),
    ("짧은 정상 구간이 먼저 있어도 뒤의 words에서 긴 미확인 발화를 찾음", late_text,
     {"source_sha256": late_digest, "segments": [{"words": [known_short]}], "words": [known_short, unchecked]},
     "자동", True, []),
])
for description, media, payload, layout, discover, want in partial_cases:
    source_file = media.with_suffix(".words.json") if discover else single
    actual, reason = check_case(description, media, payload, source_file, discover, want, layout)
    if bool(actual) == bool(reason):
        failures.append(f"{description}: 실제 시각 또는 제외 사유가 있어야 함 ({actual}, {reason})")

binding_cases = []
take_hash = hashlib.sha256(take.read_bytes()).hexdigest()
for label, entry_binding in [
    ("원본 이름만", {"source": take.name}),
    ("원본 이름과 길이", {"source": take.name, "duration": 5.0}),
    ("원본 이름과 언어", {"source": take.name, "language": "ko"}),
    ("원본 지문만", {"source_sha256": take_hash}),
    ("원본 지문과 길이", {"source_sha256": take_hash, "duration": 5.0}),
]:
    book_item = {take.stem: entry_binding, "segments": [{"words": flat}]}
    binding_cases.extend([
        (label + " / 어절 없는 자기 편은 음성으로 확인", take, book_item, "자동", []),
        (label + " / 미등록 편에 루트 구간을 빌려주지 않음", unlisted, book_item, "자동", []),
        (label + " / 단일로 직접 선택한 루트 구간", unlisted, book_item, "단일", flat_times),
        (label + " / 자기 편의 실제 어절이 있으면 해당 시각 사용", take,
         {**book_item, take.stem: {**entry_binding, "words": other_words}}, "자동", other_times),
    ])
binding_cases.extend([
    ("audio 이름의 영상에 붙은 표본율·채널 수는 전사 소유를 바꾸지 않음", audio_video,
     {"source": audio_video.name, "words": other_words, "audio": {"sample_rate": 16000, "channels": 1}}, "자동", other_times),
    ("별도 오디오 설정이 현재 영상의 원본 이름만 담아도 루트 사용", scene,
     {"words": other_words, "audio": {"source": scene.name}}, "자동", other_times),
    ("metadata의 오디오 원본과 표본율은 루트 어절 보존", scene,
     {"words": other_words, "metadata": {"source": scene.name, "sample_rate": 16000}}, "자동", other_times),
])
if os.name == "nt":
    for label, title, owner in [("둘 다 혼합 대소문자", "TaKe", "TaKe.Mp4"),
                                ("키만 대문자", "TAKE", take.name), ("원본만 대문자", take.stem, take.name.upper())]:
        record = {"source": owner}
        only_source = {title: record, "segments": [{"words": flat}]}
        binding_cases.extend([
            (label + " / 원본 이름뿐인 편도 일치", take, only_source, "자동", []),
            (label + " / 미등록 영상은 거부", unlisted, only_source, "자동", []),
            (label + " / 실제 어절이 있는 같은 편은 읽음", take,
             {**only_source, title: {**record, "words": other_words}}, "자동", other_times),
        ])
for key in (take.stem, take.name):
    for label, claims in [("speech 본문", {"type": "speech", "text": "계속"}), ("원본 이름만", {})]:
        named_speech = {key: {"source": take.name, **claims}, "segments": [{"words": flat}]}
        binding_cases.extend([
            (key + " / " + label + " / 자기 편", take, named_speech, "자동", []),
            (key + " / " + label + " / 미등록 편", unlisted, named_speech, "자동", []),
            (key + " / " + label + " / 같은 자료를 단일로 명시", take, named_speech, "단일", flat_times),
        ])
typed_without_source = {take.stem: {"type": "speech", "text": "계속"}, "segments": [{"words": flat}]}
binding_cases.extend([
    ("원본명 없이 speech를 선언한 편 / 자기 시각 없음", take, typed_without_source, "자동", []),
    ("원본명 없이 speech를 선언한 편 / 미등록 영상", unlisted, typed_without_source, "자동", []),
    ("원본명 없이 speech를 선언한 편 / 자기 낱말", take,
     {**typed_without_source, take.stem: {**typed_without_source[take.stem], "words": other_words}}, "자동", other_times),
])
unverified_yes = {**unchecked, "word": "네"}
for label, start, end, want in [
    ("같은 글자, 다른 발화 시각", 0.35, 0.48, []),
    ("같은 글자, 같은 발화 시각", 0.5, 1.6, [[0.1, 1.6]]),
]:
    verified_yes = {"word": "네", "source_sha256": late_digest, "timebase": "video", "start": start, "end": end}
    binding_cases.append((label + " / 긴 미확인 발화의 대체표", late_text,
                          {"source_sha256": late_digest, "segments": [{"words": [known_short, unverified_yes]}],
                           "words": [known_short, verified_yes]}, "자동", want))
for description, media, payload, layout, want in binding_cases:
    actual, reason = check_case(description, media, payload, single, False, want, layout)
    if bool(actual) == bool(reason):
        failures.append(f"{description}: 실제 시각 또는 제외 사유가 있어야 함 ({actual}, {reason})")
prompt_video = take.with_name("prompt.mp4")
shutil.copyfile(take, prompt_video)
unlisted_title = take.with_name("unlisted-title.mp4")
shutil.copyfile(sys.argv[3], unlisted_title)
root_segments = {"segments": [{"words": flat}]}
prompt_title = {**root_segments, "prompt": {"source": prompt_video.name}}
provenance = {"source": take.name, "source_sha256": take_hash}
prompt_settings = {"type": "prompt", "source": take.name, "text": "회의 용어"}
title_cases = [
    ("prompt 편의 시각이 비어 있어도 다른 어절을 빌리지 않음", prompt_video, prompt_title, "자동", []),
    ("prompt 편이 든 모음의 미등록 영상", unlisted_title, prompt_title, "자동", []),
    ("prompt 편이 든 파일을 단일로 직접 지정", prompt_video, prompt_title, "단일", flat_times),
    ("prompt 편의 독립적인 낱말", prompt_video,
     {**root_segments, "prompt": {"source": prompt_video.name, "source_sha256": take_hash, "words": other_words}},
     "자동", other_times),
    ("편 이름 아래 명시된 prompt 설정은 루트 어절을 보존", take,
     {**root_segments, take.stem: prompt_settings}, "자동", flat_times),
    ("prompt 편의 이름 아래 명시한 prompt 설정도 루트 어절을 보존", prompt_video,
     {**root_segments, "prompt": {**prompt_settings, "source": prompt_video.name}}, "자동", flat_times),
    ("원본명과 지문을 담은 provenance는 편 소유자가 아님", take,
     {**root_segments, "provenance": provenance}, "자동", flat_times),
    ("이름별 지문과 길이만 있는 편은 자기 시각이 없으면 음성으로 확인", take,
     {**root_segments, take.stem: {"source_sha256": take_hash, "duration": 5}}, "자동", []),
    ("이름별 지문과 길이만 있는 편이 미등록 영상에 시각을 빌려주지 않음", unlisted_title,
     {**root_segments, take.stem: {"source_sha256": take_hash, "duration": 5}}, "자동", []),
    ("원본 이력 옆에 현재 편의 실제 발화가 있으면 해당 편의 시각", take,
     {**root_segments, "provenance": provenance,
      take.stem: {**provenance, "type": "speech", "words": other_words}}, "자동", other_times),
]
for description, media, payload, layout, want in title_cases:
    # 자동 발견에는 현재 영상 지문을 요구한다. 직접 고른 파일에서도 같은 소유 규칙을 적용한다.
    for discover in ([False, True] if layout == "자동" else [False]):
        source_file = media.with_suffix(".words.json") if discover else single
        supplied = {**payload, "source_sha256": take_hash} if discover else payload
        actual, reason = check_case(description, media, supplied, source_file, discover, want, layout)
        if bool(actual) == bool(reason):
            failures.append(f"{description}: 실제 시각 또는 제외 사유가 있어야 함 ({actual}, {reason})")

old_name = "draft.mp4"
old_binding = {"source": old_name, "source_sha256": take_hash, "timebase": "video"}
old_word = {**other_words[0], "source": old_name}
wrong_hash = hashlib.sha256(unlisted_title.read_bytes()).hexdigest()
rename_cases = []
for key in (take.stem, take.name):
    for label, entry_data, want in [
        ("자기 전사의 시각 없음", old_binding, []),
        ("낱말 시각 있음", {**old_binding, "words": other_words}, other_times),
        ("하위 줄과 어절도 원래 이름 반복", {**old_binding, "segments": [{"source": old_name, "words": [old_word]}]}, other_times),
        ("다른 원본명 어절 제외", {**old_binding, "words": [old_word, {**flat[0], "source": "elsewhere.mp4"}]}, other_times),
        ("다른 지문 어절 제외", {**old_binding, "words": [old_word, {**flat[0], "source_sha256": wrong_hash}]}, other_times),
        ("자기 항목의 지문이 다른 영상", {**old_binding, "source_sha256": wrong_hash, "words": other_words}, []),
        ("자기 항목에 옛 이름만 있고 지문 없음", {"source": old_name, "words": other_words}, []),
        ("자기 항목의 시계 불명", {**old_binding, "timebase": "unknown", "words": other_words}, []),
    ]:
        payload = {**root_segments, "source_sha256": take_hash, key: entry_data}
        rename_cases.append((key + " / " + label, payload, "자동", want))
    named = {**root_segments, "source_sha256": take_hash, key: old_binding}
    rename_cases.extend([
        (key + " / 직접 선택한 단일 자료", named, "단일", flat_times),
        (key + " / 명시한 모음의 현재 편에 시각 없음", named, "모음", []),
        (key + " / 명시한 모음에서 현재 편의 이전 이름 반복", {**named, key: {**old_binding, "words": [old_word]}},
         "모음", other_times),
    ])
rename_cases.append(("다른 이름의 provenance 이력은 편이 아님",
                     {**root_segments, "source_sha256": take_hash, "provenance": old_binding}, "자동", flat_times))
for description, payload, layout, want in rename_cases:
    for discover in ([False, True] if layout == "자동" else [False]):
        source_file = take.with_suffix(".words.json") if discover else single
        actual, reason = check_case(description, take, payload, source_file, discover, want, layout)
        if bool(actual) == bool(reason):
            failures.append(f"{description}: 실제 시각 또는 제외 사유가 있어야 함 ({actual}, {reason})")
alias_clock_cases = []
for key in (late_text.stem, late_text.name):
    for label, parent, child, want in [
        ("옛 루트의 영상 시계에는 독립 지문 없음", {}, {}, []),
        ("옛 루트도 동일 영상 바이트 보증", {"source_sha256": late_digest}, {}, other_times),
        ("옛 루트의 지문은 다른 영상", {"source_sha256": take_hash}, {}, []),
        ("현재 편이 자신의 영상 시계 직접 선언", {}, {"timebase": "video"}, other_times),
    ]:
        payload = {"source": old_name, "timebase": "video", **parent,
                   key: {"source": old_name, "source_sha256": late_digest, "words": other_words, **child}}
        alias_clock_cases.append((key + " / " + label, payload, want))
for description, payload, want in alias_clock_cases:
    for discover in (False, True):
        source_file = late_text.with_suffix(".words.json") if discover else single
        actual, reason = check_case(description, late_text, payload, source_file, discover, want)
        if bool(actual) == bool(reason):
            failures.append(f"{description}: 실제 시각 또는 제외 사유가 있어야 함 ({actual}, {reason})")
save()
assert not failures, "\\n".join(failures)
# 같은 바이트를 읽어도 요청자가 지정한 형식에 따라 사용할 수 있는 시각이 다르다.
single.write_text(json.dumps(flat_titles), encoding="utf-8")
for layout, media, want in [
    ("자동", unlisted, []), ("단일", unlisted, flat_times), ("모음", unlisted, []),
    ("단일", word_segments_video, flat_times), ("모음", word_segments_video, other_times),
]:
    actual, reason = m.transcript_runs(media, single, 5, layout=layout)
    assert actual == want, (layout, media.name, actual, want, reason)
`,
    'tracks = Path(sys.argv[4]); timing = {"words": flat, "source_sha256": hashlib.sha256(tracks.read_bytes()).hexdigest()}',
    'assert not selected(tracks, timing), "원본 음성 트랙을 모르면 재생 시각이 서로 다른 두 트랙 중 하나를 짐작하지 않는다"',
    'assert selected(tracks, {**timing, "audio_stream_index": 1}) == [[0.3, 0.7]], "영상 시계에 맞는 첫 음성 트랙을 지정했다"',
    'assert not selected(tracks, {**timing, "audio_stream_index": 2}), "늦게 시작하는 둘째 음성 트랙의 PCM 시각은 맞지 않는다"',
    'aligned = Path(sys.argv[5]); timing["source_sha256"] = hashlib.sha256(aligned.read_bytes()).hexdigest()',
    'assert selected(aligned, timing) == [[0.3, 0.7]], "두 음성 트랙이 모두 영상 시계에 맞으면 트랙을 지정하지 않아도 된다"',
    'later = path.stat().st_mtime + 10; os.utime(video, (later, later))',
    'assert read()[0] == expected, "시각만 바뀐 같은 영상에는 원래 낱말을 쓴다"',
    'shutil.copyfile(sys.argv[3], video)',
    'book["other.mp4"] = {"segments": [{"text": "다른 판만 갱신"}]}; save(); os.utime(path, (later + 10, later + 10))',
    'assert not read()[0] and read()[1], "모음의 다른 판을 갱신해도 옛 낱말의 지문은 새 영상과 다르다"',
    'assert not read(path)[0] and read(path)[1], "명시한 자료도 선언된 지문이 틀리면 사용하지 않는다"',
  ].join('\n');
  const r = spawnSync(py, ['-I', '-X', 'utf8', '-', tool, original, replacement, tracks, aligned, delayed], { encoding: 'utf8', input: code });
  if (VAD있음) {
    fs.writeFileSync(path.join(lateDir, 'text.words.json'), JSON.stringify({
      timebase: 'video', text: { source_sha256: 영상지문(delayed), words: [{ word: '다른', start: 0.3, end: 0.7 }] },
    }));
    const clockFallback = 말검사(delayed);
    assert.deepEqual(말넘김자리(clockFallback), [1], '지문 없는 부모의 시계를 빌리지 않고 지연 음성에서 실제 1초 컷을 짚는다');
    assert.match(clockFallback.걸림[0].글, /silero VAD/i);
    const currentHash = 영상지문(delayed);
    const known = { word: '앞', start: 0.1, end: 0.3, source_sha256: currentHash, timebase: 'video' };
    const crosses = { word: '계속', start: 0.5, end: 1.6 };
    const partSidecar = path.join(lateDir, 'text.words.json');
    fs.writeFileSync(partSidecar, JSON.stringify({ source_sha256: currentHash, words: [known, crosses] }));
    const sameSource = 말검사(delayed);
    fs.writeFileSync(partSidecar, JSON.stringify({ source_sha256: currentHash, words: [known, { ...crosses, source: 'elsewhere.mp4' }] }));
    const otherSource = 말검사(delayed);
    assert.deepEqual(말넘김자리(sameSource), [1], '같은 영상의 긴 발화가 미확인이면 짧은 어절만으로 통과시키지 않는다');
    assert.match(sameSource.걸림[0].글, /silero VAD/i);
    assert.ok(sameSource.알림.find((n) => n.항목 === '말넘김').낱말제외사유);
    assert.deepEqual(말넘김자리(otherSource), [], '다른 영상의 긴 발화를 제외하고 이 영상의 검증된 짧은 어절을 사용한다');
    assert.equal(otherSource.알림.find((n) => n.항목 === '말넘김').근거, '받아쓰기 낱말 시각');
    const missingRoot = [];
    for (const [owner, longWord] of [['출처 미상', crosses], ['다른 영상', { ...crosses, source_sha256: 영상지문(original) }]]) {
      fs.writeFileSync(partSidecar, JSON.stringify({ words: [known, longWord] }));
      for (const [choice, args] of [['자동', []], ['명시', ['--받아쓰기', partSidecar]]]) {
        const result = 말검사(delayed, args);
        const note = result.알림.find((n) => n.항목 === '말넘김');
        missingRoot.push({ owner, choice, cuts: 말넘김자리(result), source: note.근거, reason: note.낱말제외사유 });
      }
    }
    for (const { owner, choice, cuts, source, reason } of missingRoot) {
      const label = owner + ' / ' + choice;
      if (owner === '출처 미상') {
        assert.deepEqual(cuts, [1], label);
        assert.match(source, /silero VAD/i, label);
        assert.ok(reason, label);
      } else {
        assert.deepEqual(cuts, [], label);
        assert.equal(source, '받아쓰기 낱말 시각', label);
      }
    }
    const repeatedWord = [];
    for (const [label, start, end] of [['다른 시각', 0.35, 0.48], ['같은 시각', 0.5, 1.6]]) {
      const unverifiedYes = { ...crosses, word: '네' };
      const verifiedYes = { word: '네', start, end, source_sha256: currentHash, timebase: 'video' };
      fs.writeFileSync(partSidecar, JSON.stringify({
        source_sha256: currentHash, segments: [{ words: [known, unverifiedYes] }], words: [known, verifiedYes],
      }));
      const result = 말검사(delayed);
      repeatedWord.push({ label, cuts: 말넘김자리(result), evidence: result.알림.find((n) => n.항목 === '말넘김').근거,
        hitSource: result.걸림.find((h) => h.항목 === '말넘김')?.값.근거 });
    }
    // 오디오 PTS만 1.2초 늦춘다. PCM 시각 1.3~2.4초의 발화는 영상 시각으로 2.5~3.6초이다.
    const shifted = path.join(lateDir, 'shifted.mp4');
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', original, '-map', '0:v', '-map', '0:a', '-c', 'copy',
      '-bsf:a', 'setts=pts=PTS-STARTPTS+1.2/TB:dts=DTS-STARTDTS+1.2/TB', shifted]);
    const start = execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'a:0', '-show_entries', 'stream=start_time',
      '-of', 'csv=p=0', shifted], { encoding: 'utf8' });
    assert.equal(Number(start), 1.2);
    const shiftedHash = 영상지문(shifted);
    const shiftedWords = path.join(lateDir, 'shifted.words.json');
    const verified = { word: '네', start: 1.3, end: 2.4, source_sha256: shiftedHash, timebase: 'video' };
    const shiftArgs = ['--컷초', '1.75,3'];
    const shiftedResults = [];
    for (const clock of ['video', 'pcm', 'unknown']) {
      const root = { source_sha256: shiftedHash, words: [verified] };
      if (clock !== 'video') root.segments = [{ words: [{ ...verified, timebase: clock }] }];
      fs.writeFileSync(shiftedWords, JSON.stringify(root));
      const result = 말검사(shifted, shiftArgs);
      shiftedResults.push({ clock, evidence: result.알림.find((n) => n.항목 === '말넘김').근거,
        hits: result.걸림.filter((h) => h.항목 === '말넘김').map((h) => [h.초, h.값.근거]) });
    }
    for (const { clock, evidence, hits } of shiftedResults) {
      const transcriptHit = [1.75, '받아쓰기 낱말 시각'];
      assert.deepEqual(hits, clock === 'video' ? [transcriptHit] : [transcriptHit, [3, 'silero VAD v6']], clock);
      assert.match(evidence, /받아쓰기 낱말 시각/);
      if (clock !== 'video') assert.match(evidence, /silero VAD/i, clock);
    }
    // 같은 입력은 보완한 3초 걸림까지 캐시한다. 응답의 근거와 다시 읽었음을 함께 확인한다.
    const cachedArgs = ['-I', '-X', 'utf8', tool, shifted, '--항목', '말넘김', ...shiftArgs];
    const cacheOptions = { encoding: 'utf8', env: { ...process.env, SYNK_검사이력: '끔', SYNK_말시각: '', SYNK_최종본캐시: '' } };
    execFileSync(py, cachedArgs, cacheOptions);
    const cached = execFileSync(py, cachedArgs, cacheOptions);
    assert.match(cached, /같은 영상의 앞 결과/);
    assert.match(cached, /3(?:\.0+)?초[^\n]*silero VAD/i);
    assert.deepEqual(repeatedWord.map((row) => row.cuts), [[1], [1]], '대체표에 같은 글자가 있어도 실제 발화가 넘는 컷을 보존한다');
    assert.match(repeatedWord[0].evidence, /silero VAD/i);
    assert.equal(repeatedWord[1].hitSource, '받아쓰기 낱말 시각');
    assert.match(repeatedWord[1].evidence, /silero VAD/i, '같은 원시 시각의 대체표도 실제 음성과 대조한다');

    const draft = path.join(lateDir, 'draft.mp4');
    const renamed = path.join(lateDir, 'take.mp4');
    fs.copyFileSync(original, draft);
    const draftHash = 영상지문(draft);
    fs.renameSync(draft, renamed);
    const renameResults = [];
    const renameFile = path.join(lateDir, 'take.words.json');
    for (const key of ['take', 'take.mp4']) {
      fs.writeFileSync(renameFile, JSON.stringify({
        source_sha256: draftHash, segments: [{ words: [{ word: '앞.', start: 0.3, end: 0.7 }] }],
        [key]: { source: 'draft.mp4', source_sha256: draftHash },
      }));
      for (const args of [[], ['--받아쓰기', renameFile]]) {
        const result = 말검사(renamed, args);
        renameResults.push({ key, explicit: Boolean(args.length), hits: 말넘김자리(result),
          source: result.알림.find((n) => n.항목 === '말넘김').근거 });
      }
    }

    // 첫 음성 트랙의 재생 시각을 압축하면 PCM은 읽히지만 영상에 정렬한 결과는 VAD 한 창(512샘플)보다 짧다.
    const audio96k = path.join(lateDir, '96k.m4a');
    const twoTrack = path.join(lateDir, 'two-tracks.mp4');
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', original, '-map', '0:a', '-ar', '96000', '-c:a', 'aac', audio96k]);
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', original, '-i', audio96k, '-map', '0:v', '-map', '1:a', '-map', '0:a',
      '-c', 'copy', '-bsf:a:0', 'setts=pts=(PTS-STARTPTS)/512:dts=(DTS-STARTDTS)/512',
      '-disposition:a:0', 'default', '-disposition:a:1', '0', twoTrack]);
    const signedTrack = { source_sha256: 영상지문(twoTrack), timebase: 'video', audio_stream_index: 2 };
    const front = { word: '앞.', start: 0.15, end: 0.25, ...signedTrack };
    const yes = { word: '네', start: 1.3, end: 2.4 };
    const twoTrackWords = path.join(lateDir, 'two-tracks.words.json');
    fs.writeFileSync(twoTrackWords, JSON.stringify({
      source_sha256: signedTrack.source_sha256, segments: [{ words: [front, { ...yes, timebase: 'pcm', audio_stream_index: 1 }] }],
      words: [front, { ...yes, ...signedTrack }],
    }));
    const failureResults = [];
    for (const items of ['말,말넘김', '말넘김']) {
      const result = 말검사(twoTrack, ['--항목', items, '--컷초', '1.8,3']);
      const note = result.알림.find((n) => n.항목 === '말넘김');
      failureResults.push({ items, hits: result.걸림.map((h) => [h.초, h.값.근거]), alerts: result.알림.map((n) => n.항목),
        firstSpeech: result.알림.find((n) => n.항목 === '말')?.첫말초, source: note?.근거, failure: note?.못잼, stamp: result.말입력지문 });
    }
    for (const row of renameResults) {
      assert.deepEqual(row.hits, [1], JSON.stringify(row));
      assert.match(row.source, /silero VAD/i);
    }
    for (const row of failureResults) {
      assert.deepEqual(row.hits, [[1.79, '받아쓰기 낱말 시각']], row.items);
      assert.deepEqual(row.alerts, row.items.split(','));
      if (row.items === '말,말넘김') assert.ok(Number.isFinite(row.firstSpeech) && row.firstSpeech < 1, '일반 PCM의 말 표는 유효하다');
      assert.equal(row.source, '받아쓰기 낱말 시각');
      assert.match(row.failure, /영상 시각 VAD 보완 검사.*소리 줄기 없음/);
      assert.equal(row.stamp, null, '보완 실패는 다시 잴 수 있게 캐시하지 않는다');
    }
    const failedArgs = ['-I', '-X', 'utf8', tool, twoTrack, '--항목', '말,말넘김', '--컷초', '1.8,3'];
    const retry = execFileSync(py, failedArgs, cacheOptions);
    assert.doesNotMatch(retry, /같은 영상의 앞 결과/);
    assert.match(retry, /1\.79초[^\n]*받아쓰기/);

    fs.unlinkSync(twoTrackWords);
    const noWordResults = [];
    for (const hasRejectedWords of [false, true]) {
      if (hasRejectedWords) fs.writeFileSync(twoTrackWords, JSON.stringify({ source_sha256: '0'.repeat(64), words: [yes] }));
      const result = 말검사(twoTrack, ['--항목', '말,말넘김', '--컷초', '1.8,3']);
      const miss = result.알림.find((note) => note.항목 === '말넘김');
      noWordResults.push({ hasRejectedWords, hits: 말넘김자리(result), alerts: result.알림.map((note) => note.항목),
        firstSpeech: result.알림.find((note) => note.항목 === '말')?.첫말초, failure: miss?.못잼,
        rejection: miss?.낱말제외사유, stamp: result.말입력지문 });
    }
    const withoutModel = lastJson(execFileSync(py, [...failedArgs, '--json'], {
      ...cacheOptions, env: { ...cacheOptions.env, SYNK_말시각: '끔' },
    }));
    const aliasDir = path.join(lateDir, 'renamed-clock');
    fs.mkdirSync(aliasDir);
    const oldClip = path.join(aliasDir, 'draft.mp4'), newClip = path.join(aliasDir, 'take.mp4');
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', original, '-map', '0:v', '-map', '0:a', '-c', 'copy',
      '-bsf:a', 'setts=pts=PTS-STARTPTS+2/TB:dts=DTS-STARTDTS+2/TB', oldClip]);
    const aliasHash = 영상지문(oldClip);
    fs.renameSync(oldClip, newClip);
    const aliasResults = [];
    for (const clockOwner of ['옛 원본명만', '루트도 지문 확인', '편에서 직접 선언']) {
      const part = { source: 'draft.mp4', source_sha256: aliasHash, words: [{ word: '네', start: 0.6, end: 2 }] };
      const data = { source: 'draft.mp4', timebase: 'video', take: part };
      if (clockOwner === '루트도 지문 확인') data.source_sha256 = aliasHash;
      if (clockOwner === '편에서 직접 선언') part.timebase = 'video';
      if (clockOwner !== '옛 원본명만') part.words = [{ word: '네', start: 2.6, end: 4 }];
      const clockFile = path.join(aliasDir, 'take.words.json');
      fs.writeFileSync(clockFile, JSON.stringify(data));
      for (const args of [[], ['--받아쓰기', clockFile]]) {
        const result = 말검사(newClip, ['--컷초', '1,3', ...args]);
        aliasResults.push({ clockOwner, explicit: Boolean(args.length), hits: 말넘김자리(result),
          source: result.알림.find((n) => n.항목 === '말넘김').근거 });
      }
    }
    for (const row of noWordResults) {
      assert.deepEqual(row.alerts, ['말', '말넘김'], '일반 말 표와 영상 시각의 말넘김 실패를 각 항목에 기록한다');
      assert.deepEqual(row.hits, []);
      assert.equal(row.firstSpeech, failureResults[0].firstSpeech, '일반 PCM으로 잰 첫 발화는 그대로다');
      assert.match(row.failure, /소리 줄기 없음/);
      if (row.hasRejectedWords) assert.match(row.rejection, /지문/);
      else assert.equal(row.rejection, undefined);
      assert.equal(row.stamp, null, '영상 시각을 못 잰 항목은 재시도한다');
    }
    const retryWithoutWords = execFileSync(py, failedArgs, cacheOptions);
    assert.doesNotMatch(retryWithoutWords, /같은 영상의 앞 결과/);
    assert.match(retryWithoutWords, /\[말넘김\].*소리 줄기 없음.*낱말 제외 사유/);
    assert.deepEqual(withoutModel.알림.map((n) => n.항목), ['말']);
    assert.match(withoutModel.알림[0].못잼, /말넘김/);
    assert.deepEqual(말넘김자리(withoutModel), []);
    for (const row of aliasResults) {
      assert.deepEqual(row.hits, [3], '오디오가 2초 늦는 영상의 1초 컷은 무음이다');
      assert.equal(row.source, row.clockOwner === '옛 원본명만' ? 'silero VAD v6' : '받아쓰기 낱말 시각');
    }
  }
  assert.equal(r.status, 0, r.stderr);
  if (VAD있음) {
    const updated = 말검사(path.join(path.dirname(original), 'segments.mp4'));
    assert.deepEqual(말넘김자리(updated), []);
    assert.match(updated.알림.find((n) => n.항목 === '말넘김').근거, /silero VAD/i);
    assert.ok(updated.알림.find((n) => n.항목 === '말넘김').낱말제외사유);
  }
});

test('올리기 전 검사에서 실제 말넘김이 확인할 것으로 보이고 이력 등급이 확인이다', { skip: 없음 }, (t) => {
  const video = 말영상(t);
  const dir = path.dirname(video);
  // 작은 저장소 안에 한 편을 두어 올리기 전 검사 기록도 이 시험 폴더 안에 쓴다.
  fs.mkdirSync(path.join(dir, 'tools'));
  fs.mkdirSync(path.join(dir, 'docs', '마케팅'), { recursive: true });
  fs.mkdirSync(path.join(dir, '게시'));
  fs.writeFileSync(path.join(dir, 'docs', '마케팅', 'sns-계정.json'), JSON.stringify({ accounts: { 'test-naverblog': { platform: 'naver-blog' } } }));
  fs.writeFileSync(path.join(dir, 'article.md'), '그림이 바뀌어도 문장이 들린다.');
  fs.writeFileSync(path.join(dir, '게시', '준비.json'), JSON.stringify({
    브랜드: '합성', 기획: '컷 경계 시험', 사람편: true, 슬롯: '2026-12-30', 최종본: ['speech.mp4'],
    판: [{ 계정: 'test-naverblog', 시각: '2026-12-30T12:00:00+09:00', 파일: 'article.md' }],
  }));
  const gate = path.join(path.dirname(tool), '올리기전검사.js');
  // 얼굴 모델 없이도 다른 항목은 정상 종료하게 해서 Python과 올리기 전 검사 양쪽의 캐시를 실제로 쓴다.
  const motion = path.join(dir, 'motion.py');
  fs.writeFileSync(motion, 'W, H = 160, 90\ndef pairs(path):\n    return []\n');
  function runGate(speech) {
    const r = spawnSync(process.execPath, [gate, dir, '--링크건너뛰기', '--글자인식건너뛰기', '--오디오청취건너뛰기'],
      { encoding: 'utf8', timeout: 180000, env: { ...process.env, SYNK_말시각: speech, SYNK_검사이력: '', SYNK_검사편: dir, SYNK_MOTION_PY: motion,
        SYNK_최종본관문캐시: path.join(dir, '관문캐시') } });   // 관측 캐시를 저장소 .tmp에 쌓지 않는다(GB7)
    assert.equal(r.status, 0, r.stderr || r.stdout);
    return fs.readFileSync(path.join(dir, '게시', '검사이력.jsonl'), 'utf8').trim().split(/\r?\n/).map((s) => JSON.parse(s)).at(-1);
  }
  const history = runGate('');
  const report = JSON.parse(fs.readFileSync(path.join(dir, '게시', '준비.json'), 'utf8')).검사;
  assert.equal(history.눈, '올리기전검사');
  assert.equal(history.끝코드, 0);
  const hits = history.걸림.filter((h) => h.규칙 === 'final-cut-말넘김');
  if (VAD있음) {
    assert.equal(history.결과, '확인');
    assert.deepEqual(hits.map((h) => h.등급), ['확인']);
    assert.ok(report.확인할것.some((s) => s.includes('보고 들을 자리') && s.includes('말이 끝나기 전에 컷이 넘어감(')), JSON.stringify(report));
    const cache = path.join(dir, '게시', '최종본검사.json');
    const modified = fs.statSync(cache).mtimeMs;
    const measured = () => JSON.parse(fs.readFileSync(cache, 'utf8'))['speech.mp4'].잰때;
    const first = measured();
    assert.ok(first);
    assert.deepEqual(runGate('').걸림.filter((h) => h.규칙 === 'final-cut-말넘김'), hits);
    assert.deepEqual([fs.statSync(cache).mtimeMs, measured()], [modified, first], '같은 조건이면 저장한 결과를 다시 쓴다');
    assert.ok(!runGate('끔').걸림.some((h) => h.규칙 === 'final-cut-말넘김'), '말 시각을 끄면 지난 올리기 전 검사 캐시에서 걸림을 되살리지 않는다');
  } else assert.deepEqual(hits, []);
  // VAD가 없는 PC(syntax-check)에서도 말넘김 걸림이 올리기 전 검사까지 「확인할 것」으로 전달 · 표시되는지 본다(GA1).
  // 이 영상 · 도구 판에 맞춘 측정 기록에 말넘김 한 줄을 두면 Python 없이 그 기록을 읽는다
  const cacheFile = path.join(dir, '게시', '최종본검사.json');
  const stat = fs.statSync(video);
  const toolStamp = createHash('sha1').update(fs.readFileSync(tool)).update(fs.readFileSync(motion)).digest('hex').slice(0, 12);
  const 말넘김 = { 항목: '말넘김', 초: 1, 끝초: 4.6, 값: { 말시작초: 0.15, 넘긴초: 3.6, 문턱초: 0.45, 근거: '받아쓰기 낱말 시각' },
    글: '1.00초 컷 경계에서 말이 끝나지 않고 다음 컷으로 넘어간다(점검표 10). 받아쓰기 낱말 시각 기준으로 4.60초까지 3.60초 이어진다.' };
  fs.writeFileSync(cacheFile, JSON.stringify({ 'speech.mp4': { 바이트: stat.size, 수정: new Date(stat.mtimeMs).toISOString(), 도구: toolStamp,
    잰때: new Date().toISOString(), 결과: { 걸림: [말넘김], 알림: [{ 항목: '말넘김', 근거: '받아쓰기 낱말 시각', 문턱초: 0.45, 잰경계: 1 }] } } }));
  const mocked = runGate('');
  const mockedHits = mocked.걸림.filter((h) => h.규칙 === 'final-cut-말넘김');
  assert.equal(mocked.결과, '확인', JSON.stringify(mocked));
  assert.deepEqual(mockedHits.map((h) => h.등급), ['확인']);
  const shown = JSON.parse(fs.readFileSync(path.join(dir, '게시', '준비.json'), 'utf8')).검사;
  assert.ok(shown.확인할것.some((s) => s.includes('보고 들을 자리') && s.includes('말이 끝나기 전에 컷이 넘어감(1.00초)')), JSON.stringify(shown));
  const observation = '말입력-' + createHash('sha256').update(JSON.stringify(path.resolve(video))).digest('hex') + '.json';
  assert.equal(fs.existsSync(path.join(__dirname, '..', '.tmp', '최종본검사캐시', observation)), false, '이 시험은 저장소 .tmp/최종본검사캐시에 관측 파일을 남기지 않는다');
});

// ── 흐름(11-16 — 컷 안 탈것 · 배경 움직임, 영상 마감 관문이 「--항목 흐름」으로 부른다) ──
// 합성 영상(tests/_흐름합성.js): 고정된 무늬 바탕(640×360, 24fps) 위에 무늬 네모(차) · 무늬 원판(바퀴)을 움직인다. 셋 다 끝 코드를 바꾸지 않는 「확인」이다.
// 실제 편 대조(서울로 「다리가 기억하는 것」, 화면 너비 1000 기준 px/s):
//   ① 흐름갈림  11-14 판 C08 55.3~57.7초 가운데 띠 왼쪽 −8.0 · 오른쪽 +3.2 → 걸림. 고친 지금 판(11-15 라n 뒤)은 지나간다.
//   ② 멈췄다감  11-14 판 E03k 147.8~151.7초 위 띠 오른쪽 금빛 버스 — 가다가 약 1초 섰다가 다시 감 → 걸림.
//   ③ 제자리바퀴 라f 판(11-14 23:56) Q06 16.6~18.1초 파란 버스 바퀴 — 나머지 칸 흐름 90번째 값 0.2 → 걸림.
//              11-14 노란 택시 판 Q06은 배경이 초당 240px 넘게 흘러 지나간다(그 판의 「1픽셀」은 카메라가 따라가는 택시 몸통을 잰 값이었다).
//   11-14 판 53컷(컷표 경계를 --컷초로 더함)에서 걸린 것은 C08 · E03k와 S06k 셋이다. S06k는 사진 찍는 아이가 0.9초 굳었다가 다시 움직이는 자리로,
//   11-15 카본이 「굳음」으로 짚어 맞음 판정을 받았다. 그래서 나머지 50컷의 헛걸림은 0이다. 고친 지금 판(55덩이)에서는 S06k 하나만 걸린다.
//   라h(C08 · 바퀴 고침)는 E03k · S06k, 라m(E03k b판)도 E03k · S06k다 — 고친 흠은 그 판부터 빠지고 헛걸림은 다섯 판 모두 0이다.
//   문턱을 정하며 걸러 낸 헛걸림: 한 방향 몫 0.8이면 R03 와이퍼(0.82)가 ①에 걸려 0.85로 올렸다. 「감」을 한 창만 봐도 되면 차가 화면 밖으로
//   나간 Y15w가 ②에 걸려 두 창 잇달아로 바꿨다. 컷표 경계 없이 장 차이로만 컷을 나누면 천 닦기 전환 다섯 곳이 붙어 Q02+Y70이 ①에 걸린다.
//   카메라 위로 지나가는 버스(라f Q04, 세로 / 가로 1.4~1.8)는 「옆으로 감」 조건으로 ①에서 뺐다. ②의 멈춤을 「속도 15% 아래」로 두면 몸을 앞뒤로
//   흔드는 S04y와 느려진 실(지금 판 E04m)이 걸려 「크기 1.5px/s 아래」로 바꿨다. 퍼짐 조건을 ②에서 빼면 다가오는 버스(지금 판 Q04)가 걸리고,
//   바닥 없이 쓰면 퍼짐이 0.3%뿐인 라f E03k가 빠져, 두 퍼짐이 모두 1% 넘을 때만 ②를 뺀다.
const { 흐름영상 } = require('./_흐름합성.js');   // 받은 뒤 검사 시험과 함께 쓴다
const flowClip = (t, kind) => 흐름영상(t, kind, { py });
function flow(video) {
  const r = spawnSync(py, ['-I', '-X', 'utf8', tool, video, '--항목', '흐름', '--json'],
    { encoding: 'utf8', timeout: 300000, env: { ...process.env, SYNK_검사이력: '끔' } });
  assert.equal(r.status, 0, `흐름 걸림은 끝 코드를 바꾸지 않는다 — ${r.stderr}`);
  const j = lastJson(r.stdout);
  assert.equal(j.못잼, undefined, JSON.stringify(j.못잼));
  return j;
}
const 흐름이름 = new Set(['흐름갈림', '멈췄다감', '제자리바퀴']);
const 흐름걸림 = (j) => j.걸림.filter((h) => 흐름이름.has(h.항목));

test('흐름 ① 같은 띠의 두 차가 반대로 가면 「흐름갈림」, 같은 방향이면 지나간다', { skip: 없음 }, (t) => {
  const j = flow(flowClip(t, '갈림'));
  const hit = 흐름걸림(j);
  assert.deepEqual(hit.map((h) => h.항목), ['흐름갈림'], JSON.stringify(hit));
  assert.equal(hit[0].값.띠, '가운데');
  assert.ok(hit[0].값.왼 < -2.5 && hit[0].값.오른 > 2.5, JSON.stringify(hit[0].값));
  assert.ok(j.알림.some((n) => n.항목 === '흐름' && n.칸.가운데왼 < 0 && n.칸.가운데오 > 0), JSON.stringify(j.알림));
  assert.deepEqual(흐름걸림(flow(flowClip(t, '같은방향'))), []);
});

test('흐름 ② 가다가 1.2초 섰다가 다시 가면 「멈췄다감」, 고르게 가거나 서 있다가 처음 출발하면 지나간다', { skip: 없음 }, (t) => {
  const hit = 흐름걸림(flow(flowClip(t, '멈춤')));
  assert.deepEqual(hit.map((h) => h.항목), ['멈췄다감'], JSON.stringify(hit));
  assert.equal(hit[0].값.칸, '위왼');
  assert.ok(hit[0].초 >= 1.0 && hit[0].초 <= 1.7 && hit[0].끝초 >= 2.2 && hit[0].끝초 <= 2.9, `멈춘 자리 ${hit[0].초}~${hit[0].끝초}(실제 1.3~2.5)`);
  assert.deepEqual(흐름걸림(flow(flowClip(t, '고른'))), []);
  assert.deepEqual(흐름걸림(flow(flowClip(t, '출발'))), []);
});

test('흐름 ③ 바퀴만 돌고 배경이 안 흐르면 「제자리바퀴」, 배경이 흐르면 지나간다', { skip: 없음 }, (t) => {
  const hit = 흐름걸림(flow(flowClip(t, '바퀴')));
  assert.deepEqual(hit.map((h) => h.항목), ['제자리바퀴'], JSON.stringify(hit));
  assert.ok(hit[0].값.바탕90 < 10, JSON.stringify(hit[0].값));
  assert.deepEqual(흐름걸림(flow(flowClip(t, '바퀴흐름'))), []);
});

test('흐름은 기본 항목이 아니다 — 올리기 전 검사 ⑳이 부르는 기본 항목에는 들지 않는다', () => {
  const src = fs.readFileSync(tool, 'utf8');
  const m = src.match(/^DEFAULT_ITEMS = "([^"]+)"/m);
  assert.ok(m, 'DEFAULT_ITEMS 줄');
  assert.deepEqual(m[1].split(','), ['굳음', '같은판', '되풀이', '끝', '화소', '조용', '멈춤', '첫머리', '말넘김'], '올리기 전에는 말넘김을 확인하고 말 시각 표는 요청할 때만 낸다');
  assert.ok(!m[1].split(',').includes('흐름'));
  for (const k of 흐름이름) assert.ok(new RegExp(`SOFT = \\{[^}]*"${k}"`).test(src), `${k}는 끝 코드를 바꾸지 않는다(SOFT)`);
  const gate = fs.readFileSync(path.join(__dirname, '..', 'tools', '영상관문판.py'), 'utf8');
  assert.ok(/^관문항목 = DEFAULT_ITEMS \+ ",흐름"/m.test(src) && /"--컷표", str\(컷표\)/.test(gate), '마감 관문 판은 「--컷표」로 불러 기본 항목(멈춤 · 첫머리 포함)에 흐름을 붙인다');
});

// ── 첫머리굳음(11-18 — 서울로 1:48 C14s 「이 장면 시작할떄 0.1초정도 굳어있는 상태에서 시작」, 11-14 1:08과 같은 짜임 · 점검표 26) ──
// 생성 영상(Omni · Seedance)은 0~1초를 느리게 출발하는데 편집이 원본 0.3초 언저리부터 쓰고 ease로 미는 창(첫 속도 0)이 겹쳐, 컷 첫 0.1~0.5초가
// 굳어 보였다. 굳음 · 구간굳음은 컷 전체나 컷 안 1.5초 멈춤만 재서 못 잡았다. 끝 코드를 바꾸지 않는 「확인」이다.
// 판정: 긴 변 192 회색 장(컷 찾기와 같은 장 — 더 풀지 않는다)의 이웃 장 차이에서 두 장 안의 큰 값을 장 움직임으로 보고, 컷 경계 다음 6장의 평균이
//   그 컷 가운데(길이 30~70%) 평균의 0.3배 아래이고 컷이 1초 넘으면 걸린다. 카메라가 서 있다가 출발하는 컷과 영상 맨 앞 덩이, 검은 첫머리는 뺀다.
// 실측 고정 자료(tests/fixtures/첫머리굳음_실측.json): 서울로 라t(옛 판)와 라w(네 컷의 원본 시작을 옮기고 C14s 창을 고른 빠르기로 바꾼 판).
//   라t: C14s 107.62초 0.27 · Q05b 13.21초 0.18 · R06k 61.67초 0.17이 걸린다. Q09j 28.88초 0.24도 걸린다(같은 날 시작을 옮긴 넷째 컷).
//   라w: 걸림 0곳. C14s 0.78 · Q05b 0.74가 지나가고, 경계로 본 R06k 0.44 · Q09j 0.34도 지나간다.
//   Q02 3.92초(사람 없는 난간 접사, 카메라가 서 있다가 출발)는 비가 0.09지만 카메라 옮김(첫머리 0.01 → 가운데 0.49 · 컷표 없이 묶이면 바로 뒤 0.33)으로 뺀다.
//   R07r 65.58초(0.75초 뒤 카메라가 움직임)도 같은 까닭으로 뺀다. 헛걸림은 두 판 모두 0곳이다.
// 문턱과 조건을 정한 까닭:
//   - 맡긴 판정 그대로(이웃 장 차이 평균 · 절반)면 라w에서 15곳, 라t에서 17곳이 걸린다. 카메라가 천천히 빨라지는 C08 · R14 · Q04 · E05, 한 그림을 두 장씩 쓰는
//     H1 · E08, 컷 전체가 거의 서 있는 C15 같은 컷이다. 0.3으로 내리면 걸린 넷(가장 높은 C14s 0.27)과 지나갈 컷(가장 낮은 라w Q09j 0.34 · R14 0.36)이 갈린다.
//   - 장 차이를 그대로 쓰면 두 장씩 쓰는 H1이 0.0과 0.9를 번갈아 내 0.30으로 내려간다. 그래서 두 장 안의 큰 값을 쓴다(H1 0.44).
//   - 카메라를 걷어 낸 장 차이(192 장 위상 상관 · ECC 닮음 맞춤)도 해 봤다. Q02의 가운데가 4~6으로 남아 Q02가 그대로 걸렸다. 사람움직임.py 값은 컷 앞 2장을
//     빼고 얼굴 모델 · rembg가 들어 쓰지 않았다. 그래서 카메라 옮김 크기로 「카메라가 출발하는 컷」만 가른다.
//   - 해상도는 판정을 바꾸지 않았다(원본 2000 · 1000 · 640 · 192에서 걸리는 컷이 같다).
// 다른 최종본(11-18 공용 작업본, 컷표 없이 찾은 경계로만):
//   SNS 재연 · 진행자 23편(잰 컷 약 250)에서 1곳 — 발주메모 22.92초 그래픽 카드(글이 늦게 뜬다, 헛걸림).
//   공모전 · 포트폴리오 16편에서 10곳 — 잠깐 18.12 · 19.25초, rs 22.0 · 153.33 · 159.25 · 191.62초, s4 10.46초, p8 18.96초, 또나와 54.71초는 사람 컷의
//   첫 0.3~1초가 거의 그대로인 같은 짜임이다. rs 264.67초(하늘이 비친 물)는 판정하지 못했다.
//   검은 화면에서 밝아지는 첫머리 두 곳(p6 34.54 · rs 255.38초)은 결 조건으로, 영상 맨 앞 덩이 두 곳(빈방채우기 · 요금제질문셋 0초)은 0초 제외로 뺐다.
// 시간: 장 차이는 화면멈춤과 같은 줄을 다시 쓰고, 카메라는 걸릴 만한 컷만 잰다. 서울로 178초 편에서 이 항목만 1초 안팎이다.
const 첫머리자료 = path.join(__dirname, 'fixtures', '첫머리굳음_실측.json');
const 첫머리실측 = () => {
  const code = [
    'import importlib.util, json, sys',
    'import numpy as np',
    'spec = importlib.util.spec_from_file_location("최종본검사", sys.argv[1]); m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)',
    'd = json.load(open(sys.argv[2], encoding="utf-8")); fps = d["fps"]; 컷 = d["컷표"]',
    'name = lambda a: max((c for c in 컷 if round(c["시작"] * fps) <= a + 3), key=lambda c: c["시작"])["컷"]',
    'out = {}',
    'for k, v in d["영상"].items():',
    '    dd = np.asarray(v["dd"], np.float64); n = v["장"]',
    '    cam = {int(i): x for i, x in v["카메라"].items()}; tex = {int(i): x for i, x in v["결"].items()}',
    '    modes = {"컷초": m.merged_segs(v["찾은컷"], [int(round(c["시작"] * fps)) for c in 컷], n), "찾은컷만": m.merged_segs(v["찾은컷"], [], n)}',
    '    res = {}',
    '    for mode, segs in modes.items():',
    '        rows = m.head_freeze(dd, segs, fps, cam.__getitem__, tex.__getitem__)',
    '        res[mode] = [{"컷": name(r["a"]), "초": round(r["a"] / fps, 2), "비": r["비"], "걸림": r["걸림"], "카메라": r["카메라"]} for r in rows]',
    // 문턱 0.5로 돌린 줄 — 0.5 아래 컷 모두 카메라를 재고, 「걸림」은 카메라 출발이 아닌 컷이다
    '    res["0.5"] = [{"컷": name(r["a"]), "비": r["비"], "걸림": r["걸림"]} for r in m.head_freeze(dd, modes["컷초"], fps, cam.__getitem__, tex.__getitem__, th=0.5)]',
    '    plain = []',   // 맡긴 판정 그대로 — 이웃 장 차이 평균, 절반, 카메라 · 결 조건 없음
    '    for a, b in modes["컷초"]:',
    '        L = b - a',
    '        if a == 0 or L / fps <= 1: continue',
    '        if dd[a:a + 6].mean() < 0.5 * dd[a + int(L * 0.3): a + int(np.ceil(L * 0.7)) - 1].mean(): plain.append(name(a))',
    '    res["그대로"] = plain',
    '    out[k] = res',
    'print(json.dumps(out, ensure_ascii=False))',
  ].join('\n');
  const r = spawnSync(py, ['-I', '-X', 'utf8', '-c', code, tool, 첫머리자료], { encoding: 'utf8', timeout: 120000 });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout.trim().split(/\r?\n/).pop());
};

test('첫머리굳음 실측 — 서울로 라t는 C14s · Q05b · R06k(와 Q09j)가 걸리고 라w는 하나도 안 걸린다(컷표 경계를 더해도 · 찾은 경계만으로도)', { skip: 그림라이브러리 ? false : 'numpy · cv2 없음' }, () => {
  const t = 첫머리실측();
  const 옛 = t.서울로_라t;
  const 새 = t.서울로_라w;
  for (const mode of ['컷초', '찾은컷만']) {
    const hits = (rows) => rows.filter((r) => r.걸림);
    assert.deepEqual(hits(옛[mode]).map((r) => r.컷).sort(), ['C14s', 'Q05b', 'Q09j', 'R06k'], `${mode} ${JSON.stringify(hits(옛[mode]))}`);
    const at = Object.fromEntries(hits(옛[mode]).map((r) => [r.컷, r.초]));
    for (const [c, s] of [['C14s', 107.62], ['Q05b', 13.21], ['R06k', 61.67], ['Q09j', 28.88]]) assert.ok(Math.abs(at[c] - s) <= 0.1, `${mode} ${c} ${at[c]}`);
    assert.deepEqual(hits(새[mode]), [], `${mode} 라w는 걸림이 없다`);
    const row = (rows, c) => rows.find((r) => r.컷 === c);
    assert.ok(row(새[mode], 'C14s').비 >= 0.7 && row(새[mode], 'Q05b').비 >= 0.7, '고친 C14s · Q05b는 첫머리가 가운데만큼 움직인다');
    assert.ok(row(새[mode], 'R06k').비 >= 0.4 && row(새[mode], 'Q09j').비 >= 0.33, '경계로 본 R06k · Q09j도 지나간다');
    // Q02: 비는 가장 낮지만 카메라가 서 있다가 출발하는 컷이라 걸지 않는다(두 판 모두)
    for (const rows of [옛[mode], 새[mode]]) {
      const q = row(rows, 'Q02');
      assert.ok(q && q.비 < 0.3 && !q.걸림 && q.카메라[1] >= 0.25 && q.카메라[0] < q.카메라[1] / 2, `${mode} Q02 ${JSON.stringify(q)}`);
    }
  }
});

test('첫머리굳음 문턱 — 맡긴 판정 그대로(장 차이 평균 · 절반)면 라w에서 15곳이 걸린다. 0.3에서 걸린 넷과 지나갈 컷이 갈린다', { skip: 그림라이브러리 ? false : 'numpy · cv2 없음' }, () => {
  const t = 첫머리실측();
  assert.equal(t.서울로_라w.그대로.length, 15, JSON.stringify(t.서울로_라w.그대로));
  assert.equal(t.서울로_라t.그대로.length, 17, JSON.stringify(t.서울로_라t.그대로));
  for (const c of ['Q02', 'C08', 'R14', 'H1', 'E08', 'C15']) assert.ok(t.서울로_라w.그대로.includes(c), `그대로 판정은 ${c}를 건다`);
  // 카메라 출발이 아닌 컷 가운데 0.3 아래는 라t의 넷뿐이고(가장 높은 C14s 0.27), 그다음은 0.33 위다(라w Q09j 0.34 · R14 0.36).
  // 카메라가 빨라지며 들어가는 C08(0.31)은 문턱 바로 위지만 0.5로 돌리면 카메라 출발로 빠진다
  const named = (k) => t[k]['0.5'].map((r) => ({ ...r, 판: k }));
  const live = [...named('서울로_라t'), ...named('서울로_라w')].filter((r) => r.걸림);
  const low = live.filter((r) => r.비 < 0.3);
  assert.deepEqual(low.map((r) => `${r.판} ${r.컷}`).sort(), ['서울로_라t C14s', '서울로_라t Q05b', '서울로_라t Q09j', '서울로_라t R06k']);
  assert.ok(Math.max(...low.map((r) => r.비)) <= 0.27, JSON.stringify(low));
  assert.ok(Math.min(...live.filter((r) => r.비 >= 0.3).map((r) => r.비)) >= 0.33, JSON.stringify(live.sort((a, b) => a.비 - b.비).slice(0, 6)));
  assert.ok(named('서울로_라w').some((r) => r.컷 === 'C08' && r.비 > 0.3 && r.비 < 0.33 && !r.걸림), 'C08은 카메라 출발');
  assert.match(fs.readFileSync(tool, 'utf8'), /^HEAD_RATIO = 0\.3 /m);
});

// 합성 영상(320×568 · 24fps): 0~1.5초 testsrc2(맨 앞 덩이 — 재지 않음), 1.5~3.35초 첫 장을 0.35초 세운 뒤 움직이는 만델브로(걸림),
// 3.35~4.95초 처음부터 움직이는 생명 놀이(지나감), 4.95~6.95초 그림 한 장이 0.4초 서 있다가 옆으로 흐르는 카메라(카메라 출발 — 알림만),
// 6.95~8.9초 검은 화면 0.35초 뒤 밝아지는 만델브로(결 없는 첫머리 — 재지 않음).
function headClip(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), '최종본검사-첫머리-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const video = path.join(dir, 'head.mp4');
  execFileSync('ffmpeg', ['-v', 'error', '-y',
    '-f', 'lavfi', '-i', 'testsrc2=s=320x568:r=24:d=2', '-f', 'lavfi', '-i', 'mandelbrot=s=320x568:r=24',
    '-f', 'lavfi', '-i', 'life=s=320x568:r=24:ratio=0.3:seed=7:mold=8', '-f', 'lavfi', '-i', 'testsrc2=s=640x568:r=24:d=1',
    '-f', 'lavfi', '-i', 'mandelbrot=s=320x568:r=24:start_x=-0.75:start_y=0.1',
    '-filter_complex', ['[0:v]trim=0:1.5,setpts=PTS-STARTPTS,format=yuv420p[a]',
      '[1:v]trim=end_frame=36,tpad=start=8:start_mode=clone,setpts=N/(24*TB),format=yuv420p[b]',
      '[2:v]trim=0:1.6,setpts=PTS-STARTPTS,format=yuv420p[c]',
      "[3:v]trim=start_frame=0:end_frame=1,loop=loop=47:size=1:start=0,setpts=N/24/TB,crop=320:568:'if(lt(t,0.4),0,(t-0.4)*240)':0,format=yuv420p[d]",
      '[4:v]trim=0:1.6,fade=in:st=0:d=0.6,tpad=start=8:color=black,setpts=N/(24*TB),format=yuv420p[e]',
      '[a][b][c][d][e]concat=n=5:v=1:a=0[v]'].join(';'),
    '-map', '[v]', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-r', '24', video]);
  return { dir, video };
}

test('첫머리굳음 — 첫 장을 0.35초 세운 컷만 걸리고(끝 코드 0 · 이력 등급 확인), 카메라 출발 · 처음부터 움직임 · 검은 첫머리 · 맨 앞 덩이는 지나간다', { skip: 없음 }, (t) => {
  const { dir, video } = headClip(t);
  fs.mkdirSync(path.join(dir, '게시'));
  fs.writeFileSync(path.join(dir, '게시', '준비.json'), '{"브랜드":"synkbrief"}');
  const r = spawnSync(py, ['-I', '-X', 'utf8', tool, video, '--항목', '첫머리', '--json'], { encoding: 'utf8', timeout: 300000, env: { ...process.env, SYNK_검사편: dir, SYNK_검사이력: '' } });
  assert.equal(r.status, 0, `첫머리굳음만 걸리면 끝 코드 0 — ${r.stderr}`);
  const j = lastJson(r.stdout);
  assert.equal(j.못잼, undefined, JSON.stringify(j.못잼));
  assert.deepEqual(j.컷, [1.5, 3.33, 4.92, 6.92], '합성 영상의 네 경계');
  assert.deepEqual(j.걸림.map((h) => [h.항목, h.초]), [['첫머리굳음', 1.5]], JSON.stringify(j.걸림));
  assert.ok(j.걸림[0].값.비 < 0.1 && j.걸림[0].끝초 > 3.2, JSON.stringify(j.걸림[0]));
  const note = j.알림.find((n) => n.항목 === '첫머리');
  assert.equal(note.잰컷, 3, '맨 앞 덩이와 검은 첫머리는 재지 않는다');
  const cam = note.낮은컷.find((x) => Math.abs(x.초 - 4.92) < 0.05);
  assert.ok(cam && cam.카메라출발 && cam.카메라출발[1] >= 1, `카메라 출발은 알림에만 — ${JSON.stringify(note)}`);
  const 줄 = fs.readFileSync(path.join(dir, '게시', '검사이력.jsonl'), 'utf8').trim().split(/\r?\n/).map((l) => JSON.parse(l)).pop();
  assert.deepEqual([줄.결과, 줄.끝코드, 줄.걸림.map((g) => [g.규칙, g.등급])], ['확인', 0, [['첫머리굳음', '확인']]]);
  // 컷표 경계(--컷초)를 줘도 같은 경계라 판정이 같다. 「첫머리」를 빼면 재지 않는다
  const withCuts = spawnSync(py, ['-I', '-X', 'utf8', tool, video, '--항목', '첫머리', '--컷초', '1.5,3.35,4.95,6.95', '--json'], { encoding: 'utf8', timeout: 300000, env: { ...process.env, SYNK_검사이력: '끔' } });
  assert.deepEqual(lastJson(withCuts.stdout).걸림.map((h) => h.초), [1.5]);
  const off = spawnSync(py, ['-I', '-X', 'utf8', tool, video, '--항목', '멈춤', '--json'], { encoding: 'utf8', timeout: 300000, env: { ...process.env, SYNK_검사이력: '끔' } });
  assert.ok(!lastJson(off.stdout).걸림.some((x) => x.항목 === '첫머리굳음'));
  assert.ok(/SOFT = \{[^}]*"첫머리굳음"/.test(fs.readFileSync(tool, 'utf8')), '첫머리굳음은 끝 코드를 바꾸지 않는다(SOFT)');
  const gate = fs.readFileSync(path.join(__dirname, '..', 'tools', '영상관문판.py'), 'utf8');
  assert.ok(/"--컷표", str\(컷표\)/.test(gate) && /확인항목 = [^\n]*"첫머리굳음"/.test(gate), '마감 관문 판이 첫머리(기본 항목)를 붙여 부르고 확인으로 센다');
});

test('없는 파일은 끝 코드 2와 오류 한 줄', { skip: 없음 }, () => {
  const r = spawnSync(py, ['-I', '-X', 'utf8', tool, path.join(os.tmpdir(), '없는영상.mp4'), '--json'], { encoding: 'utf8', timeout: 60000 });
  assert.equal(r.status, 2, r.stderr || r.error?.message);
  assert.ok(JSON.parse(r.stdout).오류);
});

test('원본 전환, 말과 컷, 소리사건, 말자막, 무음 중 입 움직임의 정상과 결함을 구분한다', { skip: 없음 }, () => {
  execFileSync(py, ['-I', '-X', 'utf8', path.join(__dirname, 'video_mech_checks.py')], { encoding: 'utf8', timeout: 120000 });
});

test('실제 영상의 VAD로 SRT의 빠진 발화를 찾고 자막이 덮은 발화는 통과한다', { skip: 없음 || !VAD있음 }, (t) => {
  const video = 말영상(t);
  const srt = path.join(path.dirname(video), 'speech.srt');
  function check(end, status) {
    fs.writeFileSync(srt, `1\n00:00:00,000 --> 00:00:0${end},000\n한 줄\n`);
    const r = spawnSync(py, ['-I', '-X', 'utf8', path.join(path.dirname(tool), '자막검사.py'), srt,
      '--영상', video, '--json'], { encoding: 'utf8', env: { ...process.env, SYNK_말시각: '' } });
    assert.equal(r.status, status, r.stderr || r.stdout);
    return JSON.parse(r.stdout).항목;
  }
  assert.deepEqual(check(5, 0), []);
  assert.ok(check(1, 2).some(x => x.글.includes('말자막이 비어 있다')));
});
