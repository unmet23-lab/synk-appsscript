'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { 아스트라영상묻기, 스키마정규화, 시청증거읽기, Pro계정순서 } = require('../tools/lib/아스트라영상눈.js');
const { watch, event } = require('./fixtures/astra-codex.cjs');

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'astra-eye-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = (name, data = name) => {
    const f = path.join(dir, name);
    fs.writeFileSync(f, data);
    return f;
  };
  const video = file('우리광고.mp4');
  const ask = opts => 아스트라영상묻기({ 영상들: [video], 글: '눈으로 확인', ...opts });
  return { dir, file, video, ask };
}
const ok = (events = watch('video_01.mp4')) => ({ code: 0, events, 답: '답' });

test('오류 없는 codex_apps 완료 이벤트만 센다. 답만 쓰거나 실패한 시청은 막는다', async t => {
  const { ask } = fixture(t);
  const [meta, view] = watch('video_01.mp4');
  const lines = [meta, { ...view, type: 'item.started' }, ...[
    { status: 'failed' }, { error: '실패' }, { server: 'other' }, { result: { isError: true } },
  ].map(diff => ({ ...view, item: { ...view.item, ...diff } }))].map(x => JSON.stringify(x)).join('\r\n');
  const stdout = 'bad line\n' + lines;
  const evidence = 시청증거읽기(stdout);
  assert.deepEqual(evidence.metadataPaths, ['video_01.mp4']);
  assert.equal(evidence.viewCount, 0);
  for (const log of [stdout, '', JSON.stringify(view)]) {
    const r = await ask({ 실행기: () => ({ stdout: log, 답: '{"findings":[]}' }) });
    assert.deepEqual([r.결과, r.꼴, r.코드, r.답], ['막힘', '미시청', 2, '']);
  }
});

test('두 파일 중 한 편만 읽거나 한 참조를 두 번 시청해도 막는다', async t => {
  const { ask, video, file } = fixture(t);
  const 영상들 = [{ 경로: video, 이름: 'cand_A.mp4' }, { 경로: file('B.mp4'), 이름: 'cand_B.mp4' }];
  const a = watch('cand_A.mp4'), b = watch('cand_B.mp4');
  for (const events of [a, [...a, b[0]], [...a, b[0], a[1]], [...a, ...a], [...a, ...watch('other.mp4')]]) {
    assert.equal((await ask({ 영상들, 최소시청수: 2, 실행기: () => ok(events) })).꼴, '미시청');
  }
  const r = await ask({ 영상들, 실행기: () => ok([...a, ...b]) });
  assert.equal(r.시청증거.viewCount, 2);
  assert.deepEqual(r.영상들.map(v => v.이름), ['cand_A.mp4', 'cand_B.mp4']);
  assert.equal(r.결과, '받음');
});

test('오디오는 영상별로 대조한다. 무음이 명시된 영상도 프레임은 필요하다', async t => {
  const { ask, video, file } = fixture(t);
  const 영상들 = [video, file('B.mp4')];
  const a = watch('video_01.mp4');
  const [meta, frames] = watch('video_02.mp4', ['frames']);
  const ref = frames.item.arguments.source_ref;
  const audio = source_ref => event('video_view', { source_ref, modalities: ['audio'] });
  const run = (...events) => ask({ 영상들, 오디오필수: true, 실행기: () => ok([...a, ...events]) });
  for (const extra of [[], [audio(a[1].item.arguments.source_ref)], [audio('other')]]) {
    assert.equal((await run(meta, frames, ...extra)).꼴, '미시청');
  }
  assert.equal((await run(meta, frames, audio(ref))).결과, '받음');
  for (const result of [
    { source_ref: ref, has_audio: false },
    { structuredContent: { source_ref: ref, has_audio: false } },
    { structured_content: { source_ref: ref, has_audio: false } },
    { content: [{ text: '설명' }, { text: JSON.stringify({ source_ref: ref, has_audio: false }) }] },
    { source_ref: ref, content: [{ text: '{"has_audio":false}' }] },
  ]) {
    meta.item.result = result;
    const r = await run(meta, frames);
    assert.equal(r.결과, '받음');
    assert.equal(r.시청증거.calls[2].has_audio, false);
    assert.equal(r.시청증거.calls[2].source_ref, ref);
    assert.equal((await run(meta, audio(ref))).꼴, '미시청');
  }
  meta.item.result = { source_ref: ref, has_audio: 'false' };
  assert.equal((await run(meta, frames)).꼴, '미시청');
});

test('structured_content 참조를 읽고 Windows에서만 드라이브와 파일명 대소문자를 무시한다', async t => {
  const { ask } = fixture(t);
  const 실행기 = ({ cwd }) => {
    const file = path.join(cwd.toLowerCase(), 'VIDEO_01.MP4');
    return ok([event('get_metadata', { path: file }, { structured_content: { source_ref: 'v', has_audio: true } }),
      event('video_view', { source_ref: 'v', modalities: ['frames', 'audio'] })]);
  };
  const r = await ask({ 실행기, 오디오필수: true });
  assert.equal(r.시청증거.calls[0].source_ref, 'v');
  assert.equal(r.시청증거.calls[0].has_audio, true);
  assert.equal(r.결과, process.platform === 'win32' ? '받음' : '막힘');
});

test('시험 밖에서 명시적인 허용 없이 모의 파일을 지정하면 실행 전에 차단한다', t => {
  const { file } = fixture(t);
  const env = { ...process.env, SYNK_ASTRA_VIDEO_FAKE: file('fake.json', '{}') };
  delete env.NODE_TEST_CONTEXT;
  delete env.SYNK_ASTRA_VIDEO_FAKE_ALLOW;
  const script = `
    import assert from 'node:assert/strict';
    import { 아스트라영상묻기 } from './tools/lib/아스트라영상눈.js';
    import { astraWatchImpl } from './tools/영상직시청관문.mjs';
    import { judgeTournament } from './tools/맞대결심사.mjs';
    const error = /SYNK_ASTRA_VIDEO_FAKE는 시험 전용이다/;
    await assert.rejects(아스트라영상묻기(), error);
    await assert.rejects(astraWatchImpl(), error);
    await assert.rejects(judgeTournament({ outDir: '.', judge: '교차' }), error);
  `;
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', script], {
    cwd: path.resolve(__dirname, '..'), env, encoding: 'utf8',
  });
  assert.equal(r.status, 0, r.stderr);
});

test('오디오 필수일 때 frames 전용을 막고 기본 modalities는 허용한다', async t => {
  const { ask } = fixture(t);
  const [meta, frames] = watch('video_01.mp4', ['frames']);
  const 실행기 = () => ok([meta, frames]);
  assert.equal((await ask({ 실행기 })).결과, '받음');
  assert.equal((await ask({ 실행기, 오디오필수: true })).꼴, '미시청');
  const implicit = event('video_view', { source_ref: frames.item.arguments.source_ref });
  assert.equal((await ask({ 실행기: () => ok([meta, implicit]), 오디오필수: true })).결과, '받음');
});

test('스키마 원본 불변, 블라인드 방, -i 쌍 뒤에 스키마와 stdin, JSONL과 별도 답파일', async t => {
  const { ask, file, video } = fixture(t);
  const schema = Object.freeze({ type: 'object', properties: { items: { type: 'array', items: { type: 'object', properties: {} } } } });
  const n = 스키마정규화(schema);
  assert.equal(n.additionalProperties, false);
  assert.equal(n.properties.items.items.additionalProperties, false);
  assert.equal(schema.properties.items.items.additionalProperties, undefined);
  assert.equal(스키마정규화({ ...schema, additionalProperties: true }).additionalProperties, true);
  let ctx;
  const r = await ask({ 그림들: [file('판_A.jpg'), file('판_B.jpg')], 스키마: schema, 실행기: c => {
    ctx = { ...c, schema: JSON.parse(fs.readFileSync(path.join(c.cwd, 'schema.json'))), names: fs.readdirSync(c.cwd) };
    fs.writeFileSync(c.답파일, '파일 답');
    return { code: 0, stdout: watch('video_01.mp4').map(x => JSON.stringify(x)).join('\n') };
  } });
  assert.equal(r.답, '파일 답');
  assert.equal(r.영상들[0].sha256, crypto.createHash('sha256').update(fs.readFileSync(video)).digest('hex'));
  assert.deepEqual(ctx.schema, n);
  assert.deepEqual(ctx.names.sort(), ['schema.json', 'video_01.mp4', '판_A.jpg', '판_B.jpg'].sort());
  assert.match(ctx.input, /^Use ONLY.*video_understanding.*video_01\.mp4/);
  assert.doesNotMatch(ctx.input, /우리광고/);
  assert.deepEqual(ctx.args, ['exec', '--skip-git-repo-check', '--ephemeral', '-C', ctx.cwd, '-s', 'read-only', '--disable', 'shell_tool',
    '-m', 'gpt-6.3-astra', '-c', 'model_reasoning_effort="high"', '-c', 'approval_policy="never"',
    '-i', path.join(ctx.cwd, '판_A.jpg'), '-i', path.join(ctx.cwd, '판_B.jpg'), '--output-schema', path.join(ctx.cwd, 'schema.json'),
    '--json', '-o', ctx.답파일, '-']);
  assert.equal(fs.existsSync(ctx.cwd), false);
  assert.equal(ctx.env.OPENAI_API_KEY, undefined);
  assert.equal(ctx.env.CODEX_API_KEY, undefined);
});

test('변경, 해시 불일치, 빈 영상, 경로 탈출, 구형 아스트라와 무주입 실호출을 차단한다', async t => {
  const { ask, video, file } = fixture(t);
  const 실행기 = () => ok();
  for (const row of [{ 이름: '../A.mp4' }, { 이름: '..\\A.mp4' }, { sha256: '0'.repeat(64) }, { 경로: file('empty.mp4', '') }]) {
    await assert.rejects(ask({ 실행기, 영상들: [{ 경로: video, ...row }] }));
  }
  await assert.rejects(ask({}), /시험/);
  assert.equal((await ask({ 실행기, 검수설정: { 모델: 'gpt-6.2-astra', 추론: 'high' } })).결과, '막힘');
  let dir;
  const r = await ask({ 실행기: ({ cwd }) => { dir = cwd; fs.appendFileSync(video, '!'); return ok(); } });
  assert.equal(r.꼴, '영상 변경');
  assert.equal(fs.existsSync(dir), false);
});

test('실시간 Pro 주간 잔여순, 굽기우선과 한도 및 로그인 막힘 제외, 실행 도중 한도면 다음 Pro로', async t => {
  const { ask } = fixture(t);
  const 계정조회 = {
    장부읽기: () => ({ 계정: [{ 이름: 'bake1' }, { 이름: 'bake2' }, { 이름: 'plus' }, { 이름: 'priority', 굽기우선: true },
      { 이름: 'full' }, { 이름: 'loggedout', 로그인필요: true }, { 이름: 'blocked', 막힘까지: Date.now() + 10000 }] }),
    묻기: async name => [{ account: { planType: name === 'plus' ? 'plus' : name === 'bake2' ? 'prolite' : 'pro', email: 'a@example.invalid' } },
      { rateLimits: { primary: { windowDurationMins: 300, usedPercent: 5 },
        secondary: { windowDurationMins: 10080, usedPercent: { bake1: 60, bake2: 20, full: 100 }[name] ?? 0 } } }],
  };
  assert.deepEqual((await Pro계정순서(계정조회)).map(x => x.이름), ['bake2', 'bake1']);
  const calls = [];
  const limit = { code: 1, stderr: 'You have hit your usage limit' };
  const r = await ask({ 계정조회, 실행기: ({ 계정 }) => { calls.push(계정); return calls.length === 1 ? limit : ok(); } });
  assert.deepEqual(calls, ['bake2', 'bake1']);
  assert.equal(r.계정, 'bake1');
  const blocked = await ask({ 계정조회, 실행기: () => limit });
  assert.deepEqual([blocked.결과, blocked.꼴, blocked.코드], ['막힘', '계정 없음', 3]);
});


const python = process.platform === 'win32' ? 'python' : 'python3';
const have = bin => spawnSync(bin, [bin === python ? '--version' : '-version']).status === 0;

test('첫 컷 구간의 소리와 좌우 반전, 무음, 긴 변 상한, 정지 전용 질문과 판정자 해시', {
  skip: ![python, 'ffmpeg', 'ffprobe'].every(have) && 'Python 및 FFmpeg 필요',
}, t => {
  const { dir } = fixture(t);
  const code = String.raw`
import sys, json, hashlib, os, subprocess
from pathlib import Path
sys.path.insert(0, sys.argv[1])
import 첫컷검사 as first
d = Path(sys.argv[2])
args = ([Path('초_00.jpg')], 2, 0.125, 4, '주문', {'컷':'확인'})
still = first.눈글(*args, 구간영상=False)
assert first.판정자 == '다른 눈 db6be2882fa2'
assert first.눈글(*args) == still
assert hashlib.sha256(still.encode()).hexdigest() == 'aaf8f620234064e46c2d63282c42802ba95b5372955890cafa7d048f5fd9b5ea'
motion = first.눈글(*args, 구간영상=True, 끝=2.8)
for word in ['## 구간 영상(소리 포함)', '구간.mp4', '2~2.8초', 't - 2초', '컷연결.jpg', '초_NN.jpg', 'video_understanding', '입모양']:
    assert word in motion, word
for audio in [True, False]:
    file = d/'source.mp4'
    result = d/'구간.mp4'
    subprocess.run(['ffmpeg','-v','error','-nostdin','-y','-f','lavfi','-i','color=black:s=480x960:r=24:d=2',
        *(['-f','lavfi','-i','sine=duration=2'] if audio else []), '-vf','drawbox=w=iw/2:h=ih:color=white:t=fill',
        '-c:v','libx264',str(file)], check=True)
    assert first.구간클립뽑기(file,0.5,1.5,result,좌우=True) == result
    streams = json.loads(subprocess.check_output(['ffprobe','-v','error','-show_streams','-of','json',str(result)]))['streams']
    v = streams[0]
    assert v['width'] == 360 and v['height'] == 720 and v['pix_fmt']=='yuv420p'
    assert abs(float(v['duration']) - 1) < 0.06
    assert any(s.get('codec_name') == 'aac' for s in streams) == audio
    frame = subprocess.check_output(['ffmpeg','-v','error','-i',str(result),'-frames:v','1','-pix_fmt','gray','-f','rawvideo','-'])
    assert frame[40] < 30 and frame[310] > 220
    if audio:
        os.environ['SYNK_ASTRA_VIDEO_FAKE'] = sys.argv[3]
        os.environ['SYNK_ASTRA_VIDEO_FAKE_ALLOW'] = '1'
        os.environ['ASTRA_TEST_LOG'] = str(d/'call.json')
        os.environ['ASTRA_TEST_REPLY'] = json.dumps({'판정': {'컷': {'결과':'충족','관찰':'0.5초 왼쪽이 희다'}}})
        verdict, receipt = first.눈부르기(file, 0.5, 1.5, '주문', {'컷':'확인'}, d, '구간')
        assert receipt['경로'].startswith('GPT-video(') and receipt['시험']
        assert verdict['컷']['결과'] == '충족'
        sent = json.loads((d/'call.json').read_text(encoding='utf8'))
        assert sent['videos'] == ['구간.mp4'] and sent['images'] == ['초_00.jpg']
        assert '0.5~1.5초' in sent['input']
        assert '구간.mp4' in (d/receipt['질문']).read_text(encoding='utf8')
        from unittest.mock import patch
        reply = subprocess.CompletedProcess([], 0, os.environ['ASTRA_TEST_REPLY'], '')
        with patch.object(first, '눈들', return_value=[('정지', ['still'])]), \
             patch.object(first, '눈시트들', return_value=([Path('초_00.jpg')], 0.125, 4)), \
             patch.object(first, '구간클립뽑기', return_value=result), \
             patch.object(subprocess, 'run', return_value=reply) as run:
            _, record = first.눈부르기(file, 0.5, 1.5, '주문', {'컷':'확인'}, d, '정지')
            question = (d/record['질문']).read_text(encoding='utf8')
            assert question == run.call_args.kwargs['input'] and '구간.mp4' not in question
        with patch.dict(os.environ, {'SYNK_ASTRA_VIDEO_FAKE': 'fake', 'SYNK_ASTRA_VIDEO_FAKE_ALLOW': '0'}, clear=True):
            assert not first.시험눈인가() and not first.실제눈환경()
    result.unlink()
os.environ['SYNK_FIRSTCUT_STILL_ONLY']='1'
assert first.구간클립뽑기(file,0,1,result) is None and not result.exists()
del os.environ['SYNK_FIRSTCUT_STILL_ONLY']
file.write_bytes(b'bad')
assert first.구간클립뽑기(file,0,1,result) is None and not result.exists()
`;
  const r = spawnSync(python, ['-I', '-B', '-X', 'utf8', '-c', code, path.resolve(__dirname, '../tools'), dir,
    path.resolve(__dirname, 'fixtures/astra-codex.cjs')], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
});

test('첫 컷 GPT 눈에 구간 영상과 정지 시트를 함께 넣고, 돌림 시험은 기존 그림 눈으로 남긴다', t => {
  const { dir, file } = fixture(t);
  file('초_01.jpg'); file('컷연결.jpg'); file('초_00.jpg');
  const clip = file('구간.mp4');
  const log = path.join(dir, 'call.json');
  const run = extra => spawnSync(process.execPath, [path.resolve(__dirname, '../tools/lib/첫컷눈_gpt.js')], {
    cwd: dir, encoding: 'utf8', input: '시청 질문', env: { ...process.env,
      SYNK_ASTRA_VIDEO_FAKE: path.resolve(__dirname, 'fixtures/astra-codex.cjs'), SYNK_ASTRA_VIDEO_FAKE_ALLOW: '1',
      ASTRA_TEST_LOG: log, ...extra },
  });
  const result = run();
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stderr, /\[첫컷눈\] 경로=GPT-video\(gpt-6\.3-astra·high\) /);
  assert.equal(result.stdout, '시청 완료');
  const sent = JSON.parse(fs.readFileSync(log));
  assert.deepEqual(sent.videos, ['구간.mp4']);
  assert.deepEqual(sent.images, ['컷연결.jpg', '초_00.jpg', '초_01.jpg']);
  const rotate = file('fake.cjs', "require('node:fs').writeFileSync(process.argv[process.argv.indexOf('-o')+1],'정지')");
  for (const size of [1, 0]) {
    if (!size) fs.truncateSync(clip);
    const still = run({ SYNK_CODEX_ROTATE: rotate });
    assert.equal(still.status, 0, still.stderr);
    assert.match(still.stderr, /경로=GPT\(/);
    assert.equal(still.stdout, '정지');
  }
});
