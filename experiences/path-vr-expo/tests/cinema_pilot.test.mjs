import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { createCinemaState, matchVoiceCheckin, PHASES } from '../src/cinema_state.mjs';
import { createExpoServer, parseRange } from '../server.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pilot = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'cinema_pilot.json'), 'utf8'));

// Every quoted literal ('', "", or a template string that may span lines).
function allLiterals(src) {
  const re = /'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`/g;
  return src.match(re) || [];
}

// The device voice word is assembled so this test file never contains it.
const DEVICE_VOICE = new RegExp(['speech', 'Synthesis'].join('') + '|' + ['Speech', 'Synthesis', 'Utterance'].join(''), 'i');

test('자산, 소품 좌표, 객실 정의가 지시대로 있다', () => {
  for (const rel of [
    ...Object.values(pilot.posters),
    ...Object.values(pilot.walls),
    'assets/fonts/SUIT.woff2',
    'assets/fonts/InterTight.woff2',
    'assets/fonts/DMMono.woff2',
    'vendor/three.module.js',
    'vendor/three.core.js'
  ]) {
    assert.ok(fs.existsSync(path.join(ROOT, rel)), `없는 자산: ${rel}`);
  }
  assert.deepEqual(Object.keys(pilot.clips).sort(), ['c01_orient', 'c02_handover', 'c03_junho_in', 'c03b_junho_listen', 'c04_junho_happy']);
  for (const [key, clip] of Object.entries(pilot.clips)) {
    assert.equal(clip.src, `assets/cinema/${key}.mp4`);
    assert.ok(pilot.posters[clip.poster], `${key} 포스터`);
  }
  assert.equal(pilot.clips.c03b_junho_listen.loop, true);
  assert.equal(pilot.clips.c03b_junho_listen.muted, true);
  assert.deepEqual(pilot.props.pms, { u: 0.088, v: 0.585, w: 0.18, h: 0.42, label: pilot.props.pms.label });
  assert.deepEqual(pilot.props.passport, { u: 0.285, v: 0.815, w: 0.19, h: 0.15, label: pilot.props.passport.label });
  assert.deepEqual(pilot.props.encoder, { u: 0.745, v: 0.81, w: 0.12, h: 0.13, label: pilot.props.encoder.label });
  assert.deepEqual(pilot.props.bell, { u: 0.878, v: 0.775, w: 0.13, h: 0.17, label: pilot.props.bell.label });
  const rooms = Object.fromEntries(pilot.rooms.map((r) => [r.no, r]));
  assert.equal(rooms['604'].status, '정비 중');
  assert.equal(rooms['701'].status, '투숙 중');
  assert.equal(rooms['802'].status, '빈방');
  assert.equal(rooms['802'].note, '고층 안쪽');
  assert.equal(rooms['805'].note, '승강기 앞');
});

test('화면 문구에 가운뎃점, 줄표, 내부 기술 용어, 평가 낱말, 기기 음성이 없다', () => {
  const banned = ['·', '—', 'WebXR', 'Three.js', 'Whisper', 'WASM', '추천', '적합', '합격', '검증', '보장', '점수', '등급'];
  const userText = [
    JSON.stringify({ ...pilot, clips: Object.fromEntries(Object.entries(pilot.clips).map(([k, c]) => [k, c.caption])) }),
    fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8')
  ];
  // Every string literal (Hangul and non-Hangul) in UI scripts so banned terms or marks cannot slip in.
  for (const rel of ['src/app.mjs', 'src/cinema_ui.mjs', 'src/cinema_stage.mjs', 'src/cinema_state.mjs', 'src/voice_mic.mjs']) {
    userText.push(allLiterals(fs.readFileSync(path.join(ROOT, rel), 'utf8')).join('\n'));
  }
  userText.push(fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8'));
  for (const blob of userText) {
    for (const bad of banned) assert.equal(blob.includes(bad), false, `금지 표현: ${bad}`);
  }
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(html.includes('체험 시안 | 2027년 2월 정식 출시 예정'));
  assert.equal((html.match(/체험 시안 \| 2027년 2월 정식 출시 예정/g) || []).length, 2, '타이틀과 완료 카드 두 곳에 고지');
  for (const rel of ['index.html', 'src/app.mjs', 'src/cinema_ui.mjs', 'src/cinema_stage.mjs', 'src/cinema_state.mjs', 'src/voice_mic.mjs', 'src/sfx_vr.mjs', 'server.mjs']) {
    assert.equal(DEVICE_VOICE.test(fs.readFileSync(path.join(ROOT, rel), 'utf8')), false, `기기 음성 사용: ${rel}`);
  }
  // Old procedural counter is gone.
  for (const rel of ['src/vr_scene.mjs', 'src/state_engine.mjs']) assert.equal(fs.existsSync(path.join(ROOT, rel)), false, `남은 옛 모듈: ${rel}`);
});

test('효과음은 모두 마스터 음량을 거쳐 음소거가 빠짐없이 걸린다', () => {
  const src = fs.readFileSync(path.join(ROOT, 'src', 'sfx_vr.mjs'), 'utf8');
  const direct = src.match(/\.connect\(c\.destination\)/g) || [];
  assert.equal(direct.length, 0, 'c.destination 직결 효과음이 남았다');
});

test('전체 단계 흐름: title부터 complete까지, 그리고 reset', () => {
  const st = createCinemaState(pilot);
  const seen = [st.snapshot().phase];
  const step = (res) => { seen.push(res.snapshot.phase); return res; };
  assert.equal(st.snapshot().phase, 'title');
  assert.equal(st.snapshot().activeProp, null);

  step(st.start());
  assert.equal(st.snapshot().clip, 'c01_orient');
  assert.equal(st.snapshot().activeProp, null, '오리엔테이션 초반에는 벨이 아직 빛나지 않는다');
  st.clipProgress('c01_orient', 0.7);
  assert.equal(st.snapshot().activeProp, 'bell');
  step(st.clipEnded('c01_orient'));
  assert.equal(st.snapshot().phase, 'orient_bell');
  assert.equal(st.snapshot().clipHold, true);
  assert.equal(st.snapshot().activeProp, 'bell');

  step(st.triggerProp('bell'));
  assert.equal(st.snapshot().clip, 'c02_handover');
  assert.equal(st.clipEnded('c01_orient').ok, false, '지난 클립의 끝 신호는 무시한다');
  step(st.clipEnded('c02_handover'));
  assert.equal(st.snapshot().clip, 'c03_junho_in');
  assert.equal(st.snapshot().poster, 'junho');
  step(st.clipEnded('c03_junho_in'));
  assert.equal(st.snapshot().clip, 'c03b_junho_listen');
  assert.equal(st.snapshot().clipLoop, true);
  assert.equal(st.snapshot().activeProp, 'passport');

  const opened = st.triggerProp('passport');
  assert.equal(opened.opened, 'passport');
  assert.equal(opened.snapshot.passportOpen, true);
  step(st.confirmPassport());
  assert.equal(st.snapshot().activeProp, 'pms');
  const pms = st.triggerProp('pms');
  assert.equal(pms.snapshot.pmsOpen, true);
  step(st.selectRoom('802'));
  assert.equal(st.snapshot().assignedRoom, '802');
  assert.equal(st.snapshot().activeProp, 'encoder');
  step(st.triggerProp('encoder'));
  const voice = step(st.submitVoice('김준호 고객님, 802호 조용한 고층 안쪽 방으로 준비했습니다.'));
  assert.equal(voice.ok, true);
  assert.equal(st.snapshot().method, 'voice');
  assert.equal(st.snapshot().clip, 'c04_junho_happy');
  step(st.clipEnded('c04_junho_happy'));
  assert.equal(st.snapshot().clip, 'c04_junho_happy', '완료 화면은 마지막 장면을 붙든다');

  assert.deepEqual(seen, [
    'title', 'orient_speak', 'orient_bell', 'orient_handover', 'guest_speak', 'guest_passport',
    'guest_pms', 'guest_encoder', 'guest_voice', 'guest_happy', 'complete'
  ]);
  assert.deepEqual(seen, PHASES);

  const fresh = st.reset();
  assert.equal(fresh.phase, 'title');
  assert.equal(fresh.assignedRoom, null);
  assert.equal(fresh.voiceText, '');
  assert.equal(st.start().snapshot.phase, 'orient_speak');
});

test('편의 규칙: 오리엔테이션 중 벨, 여권을 연 채 모니터, 대사 중 여권, 키 전달로 마침', () => {
  const st = createCinemaState(pilot);
  st.start();
  const early = st.triggerProp('bell');
  assert.equal(early.ok, true);
  assert.equal(early.snapshot.phase, 'orient_handover', '재생 중에도 벨을 누르면 바로 넘어간다');
  assert.equal(st.triggerProp('bell').ok, false, '넘어간 뒤의 벨은 진행을 바꾸지 않는다');
  st.clipEnded('c02_handover');
  assert.equal(st.snapshot().phase, 'guest_speak');
  assert.equal(st.triggerProp('pms').ok, false);
  const pp = st.triggerProp('passport');
  assert.equal(pp.snapshot.phase, 'guest_passport');
  assert.equal(pp.snapshot.passportOpen, true);
  const direct = st.triggerProp('pms');
  assert.equal(direct.ok, true);
  assert.equal(direct.snapshot.phase, 'guest_pms');
  assert.equal(direct.snapshot.passportChecked, true);
  assert.equal(direct.snapshot.pmsOpen, true);

  const st2 = createCinemaState(pilot);
  st2.start(); st2.triggerProp('bell'); st2.clipEnded('c02_handover'); st2.clipEnded('c03_junho_in');
  const blocked = st2.triggerProp('pms');
  assert.equal(blocked.ok, false);
  assert.equal(blocked.hint, 'passport', '여권을 열지 않았으면 모니터는 여권부터 안내한다');
  st2.triggerProp('passport');
  assert.equal(st2.closePassport().snapshot.phase, 'guest_pms', '여권 카드를 닫아도 다음으로 간다');
  st2.triggerProp('pms');
  st2.selectRoom('802');
  st2.triggerProp('encoder');
  assert.equal(st2.submitVoice('').ok, false);
  assert.equal(st2.snapshot().phase, 'guest_voice');
  const skip = st2.skipVoice();
  assert.equal(skip.snapshot.phase, 'guest_happy');
  assert.equal(skip.snapshot.method, 'key');
  assert.equal(skip.snapshot.voiceText, '');
});

test('오답 객실 604, 701, 805는 짧은 한 줄 사유만 띄우고 802에서만 진행한다', () => {
  const st = createCinemaState(pilot);
  st.start(); st.triggerProp('bell'); st.clipEnded('c02_handover'); st.clipEnded('c03_junho_in');
  st.triggerProp('passport'); st.confirmPassport(); st.triggerProp('pms');
  for (const no of ['604', '701', '805']) {
    const r = st.selectRoom(no);
    assert.equal(r.ok, false, no);
    assert.equal(r.snapshot.phase, 'guest_pms', no);
    assert.equal(r.snapshot.roomHint.no, no);
    assert.ok(r.hint.length > 4 && r.hint.length <= 30 && !r.hint.includes('\n'), `${no} 사유는 짧은 한 줄`);
  }
  assert.equal(st.selectRoom('805').hint, '승강기 앞이라 회의 중 소음이 들릴 수 있어요');
  assert.equal(st.selectRoom('999').ok, false);
  const ok = st.selectRoom('802');
  assert.equal(ok.ok, true);
  assert.equal(ok.snapshot.phase, 'guest_encoder');
  assert.equal(ok.snapshot.roomHint, null);
  assert.equal(st.selectRoom('805').ok, false, '배정 뒤에는 객실을 다시 고르지 않는다');
});

test('matchVoiceCheckin: 다양한 체크인 발화는 통과, 빈 입력과 잡음은 거부', () => {
  const kw = { keywords: pilot.voice.keywords, minHangul: pilot.voice.minHangul };
  for (const said of [
    '802호로 준비했습니다',
    '팔공이호 키 드릴게요',
    '팔백이 호 조용한 방입니다',
    '김준호 고객님 체크인 도와드렸습니다',
    '고층 안쪽이라 회의하시기 편안하실 거예요',
    '안녕하세요. 여기 카드키입니다!',
    '엘리베이터 타고 올라가시면 됩니다',
    '좋은 하루 되세요'
  ]) {
    const m = matchVoiceCheckin(said, kw);
    assert.equal(m.matched, true, said);
  }
  assert.equal(matchVoiceCheckin('802', kw).reason, 'keyword');
  assert.equal(matchVoiceCheckin('좋은 하루 되세요', kw).reason, 'speech');
  for (const noise of ['', '   ', null, undefined, '...', '[음악]', '(박수)', '음', '아아아아', 'ㅋㅋ', '시청해 주셔서 감사합니다.']) {
    assert.equal(matchVoiceCheckin(noise, kw).matched, false, String(noise));
  }
  assert.equal(matchVoiceCheckin('', kw).reason, 'empty');
});

function request(port, urlPath, { method = 'GET', headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path: urlPath, method, headers }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
    });
    req.on('error', reject);
    req.end();
  });
}

test('parseRange: 단일 범위, 접미 범위, 끝 넘김, 잘못된 범위', () => {
  assert.deepEqual(parseRange('bytes=0-99', 1000), { start: 0, end: 99 });
  assert.deepEqual(parseRange('bytes=900-', 1000), { start: 900, end: 999 });
  assert.deepEqual(parseRange('bytes=-100', 1000), { start: 900, end: 999 });
  assert.deepEqual(parseRange('bytes=990-5000', 1000), { start: 990, end: 999 });
  assert.equal(parseRange('bytes=1000-1001', 1000), 'invalid');
  assert.equal(parseRange('bytes=5-2', 1000), 'invalid');
  assert.equal(parseRange(undefined, 1000), null);
  assert.equal(parseRange('bytes=0-1,5-6', 1000), null);
});

test('서버: 200, 206 범위 응답, HEAD, 음성 자산 마운트, 경로 이탈 403', async () => {
  const server = await createExpoServer(0);
  const { port } = server.address();
  try {
    const index = await request(port, '/');
    assert.equal(index.status, 200);
    assert.match(index.headers['content-type'], /text\/html/);
    assert.equal(index.headers['accept-ranges'], 'bytes');

    const posterPath = path.join(ROOT, 'assets/cinema/poster_eunjeong.webp');
    const size = fs.statSync(posterPath).size;
    const whole = await request(port, '/assets/cinema/poster_eunjeong.webp');
    assert.equal(whole.status, 200);
    assert.equal(Number(whole.headers['content-length']), size);
    assert.equal(whole.body.length, size);

    const part = await request(port, '/assets/cinema/poster_eunjeong.webp', { headers: { Range: 'bytes=100-1123' } });
    assert.equal(part.status, 206);
    assert.equal(part.headers['content-range'], `bytes 100-1123/${size}`);
    assert.equal(part.headers['content-length'], '1024');
    assert.equal(part.headers['accept-ranges'], 'bytes');
    assert.ok(part.body.equals(fs.readFileSync(posterPath).subarray(100, 1124)));

    const tail = await request(port, '/assets/cinema/poster_eunjeong.webp', { headers: { Range: 'bytes=-16' } });
    assert.equal(tail.status, 206);
    assert.equal(tail.body.length, 16);

    const bad = await request(port, '/assets/cinema/poster_eunjeong.webp', { headers: { Range: `bytes=${size + 10}-` } });
    assert.equal(bad.status, 416);
    assert.equal(bad.headers['content-range'], `bytes */${size}`);

    const head = await request(port, '/assets/cinema/poster_eunjeong.webp', { method: 'HEAD', headers: { Range: 'bytes=0-9' } });
    assert.equal(head.status, 206);
    assert.equal(head.headers['content-length'], '10');
    assert.equal(head.body.length, 0);

    const post = await request(port, '/', { method: 'POST' });
    assert.equal(post.status, 405);

    const speech = await request(port, '/speech/interview/whisper-model.mjs');
    assert.equal(speech.status, 200);
    assert.match(speech.headers['content-type'], /javascript/);
    assert.match(speech.body.toString('utf8'), /createWhisperModel/);
    const worklet = await request(port, '/speech/interview/audio-worklet.js', { method: 'HEAD' });
    assert.equal(worklet.status, 200);
    const cfg = await request(port, '/speech/models/whisper-base/config.json');
    assert.equal(cfg.status, 200);
    const wasm = await request(port, '/speech/vendor/transformers/ort-wasm-simd-threaded.jsep.wasm', { method: 'HEAD' });
    assert.equal(wasm.status, 200);
    assert.equal(wasm.headers['content-type'], 'application/wasm');

    const fav = await request(port, '/favicon.ico');
    assert.equal(fav.status, 204);

    for (const evil of [
      '/../package.json',
      '/../path-vr-expo-sibling/secret.txt',
      '/%2e%2e/%2e%2e/package.json',
      '/speech/interview/../../path-vr-expo/server.mjs',
      '/speech/interview/../interview-x/secret.js',
      '/speech/interview/%2e%2e/%2e%2e/%2e%2e/package.json',
      '/speech/models/..%2f..%2f..%2fpackage.json',
      '/speech/vendor/..%5c..%5cindex.html'
    ]) {
      const r = await request(port, evil);
      assert.equal(r.status, 403, evil);
    }
    assert.equal((await request(port, '/speech/interview-x/x.js')).status, 404);
    assert.equal((await request(port, '/speech/other/x.js')).status, 404);
    assert.equal((await request(port, '/assets/cinema/c99_missing.mp4')).status, 404);
  } finally {
    await new Promise((r) => server.close(r));
  }
});

test('GB7, GB9: 있는 실사 MP4는 10KB 넘는 진짜 파일이고 206으로 나가며, 임시 파일은 실패해도 남지 않는다', async () => {
  const dir = path.join(ROOT, 'assets', 'cinema');
  const present = Object.values(pilot.clips).map((c) => path.join(ROOT, c.src)).filter((p) => fs.existsSync(p));
  for (const p of present) assert.ok(fs.statSync(p).size > 10 * 1024, `너무 작은 영상: ${path.basename(p)}`);
  let server = null;
  let tmp = null;
  try {
    server = await createExpoServer(0);
    const { port } = server.address();
    let target = present[0];
    if (!target) {
      // A fresh clone has no film files: probe the same path with a throwaway file made inside try.
      tmp = path.join(dir, `__range_probe_${process.pid}.mp4`);
      fs.writeFileSync(tmp, Buffer.alloc(16 * 1024, 7));
      target = tmp;
    }
    const size = fs.statSync(target).size;
    const rel = path.relative(ROOT, target).split(path.sep).join('/');
    const r = await request(port, `/${rel}`, { headers: { Range: 'bytes=0-1023' } });
    assert.equal(r.status, 206);
    assert.equal(r.headers['content-type'], 'video/mp4');
    assert.equal(r.headers['content-range'], `bytes 0-1023/${size}`);
    assert.ok(r.body.equals(fs.readFileSync(target).subarray(0, 1024)));
    if (!tmp) assert.equal(r.body.subarray(4, 8).toString('latin1'), 'ftyp', 'MP4 머리 상자');
  } finally {
    if (server) await new Promise((res) => server.close(res));
    if (tmp) fs.rmSync(tmp, { force: true });
  }
  assert.equal(fs.readdirSync(dir).some((f) => f.startsWith('__range_probe_')), false, '임시 파일이 남았다');
});

test('무대: 소품 좌표 투영과 반응형 시야각(16:9는 52도, 16:10은 모든 소품이 들어오게)', async () => {
  const { uvToWorld, fitVerticalFov, propSpanHalfWidth, CAMERA_POS, FRONT_Z } = await import('../src/cinema_stage.mjs');
  const bell = uvToWorld(pilot.props.bell.u, pilot.props.bell.v);
  assert.ok(Math.abs(bell.x - (-1.6 + 0.878 * 3.2)) < 1e-9);
  assert.ok(Math.abs(bell.y - (2.4 - 0.775 * 1.8)) < 1e-9);
  assert.equal(bell.z, -1.585);
  assert.equal(fitVerticalFov(16 / 9, pilot.props), 52);
  const narrow = fitVerticalFov(1440 / 900, pilot.props);
  assert.ok(narrow > 52 && narrow <= 64, `16:10 시야각 ${narrow}`);
  const dist = CAMERA_POS[2] - FRONT_Z;
  const hHalf = Math.atan(Math.tan((narrow * Math.PI) / 360) * (1440 / 900));
  assert.ok(Math.tan(hHalf) * dist >= propSpanHalfWidth(pilot.props) - 1e-9, '왼쪽 모니터부터 오른쪽 벨까지 보인다');
  assert.equal(fitVerticalFov(0.5, pilot.props), 64);
});

// ---------------------------------------------------------------------------------------------
// GPT cross review fixes (GA1 to GA12, GB1 to GB9)
// ---------------------------------------------------------------------------------------------
import { roomReadings } from '../src/cinema_state.mjs';
import {
  VOICE_STATUS,
  VOICE_STUCK,
  PROP_ACTIONS,
  captionText,
  currentPropAction,
  roomLabel,
  shortcutProp,
  xrPanelSpec
} from '../src/cinema_ui.mjs';
import { createVoiceMic } from '../src/voice_mic.mjs';

const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const flush = () => new Promise((r) => setImmediate(r));

function walkTo(phase) {
  const st = createCinemaState(pilot);
  const steps = {
    orient_speak: () => st.start(),
    orient_bell: () => st.clipEnded('c01_orient'),
    orient_handover: () => st.triggerProp('bell'),
    guest_speak: () => st.clipEnded('c02_handover'),
    guest_passport: () => st.clipEnded('c03_junho_in'),
    guest_pms: () => { st.triggerProp('passport'); st.confirmPassport(); st.triggerProp('pms'); },
    guest_encoder: () => st.selectRoom('802'),
    guest_voice: () => st.triggerProp('encoder'),
    guest_happy: () => st.skipVoice(),
    complete: () => st.clipEnded('c04_junho_happy')
  };
  for (const p of PHASES.slice(1)) {
    steps[p]();
    if (p === phase) break;
  }
  assert.equal(st.snapshot().phase, phase);
  return st;
}

test('GA1: 영상이 없으면 무대가 알리고, 앱은 자막을 저절로 켜되 손님이 고른 설정은 존중하며, README가 있다', () => {
  const stage = read('src/cinema_stage.mjs');
  const failBody = stage.slice(stage.indexOf('function fail(play)'), stage.indexOf('function playClip('));
  assert.match(failBody, /onVideoFallback\(play\.key\)/, 'fail()이 onVideoFallback을 부른다');
  assert.match(stage, /onVideoFallback = \(\) => \{\}/);
  const app = read('src/app.mjs');
  assert.match(app, /onVideoFallback: handleVideoFallback/);
  const fb = app.slice(app.indexOf('function handleVideoFallback'), app.indexOf('function handleProp'));
  assert.match(fb, /!ui\.captionsChosen/, '손님이 직접 끈 자막은 다시 켜지 않는다');
  assert.match(fb, /setCaptions\(true, \{ auto: true \}\)/);
  assert.match(app, /if \(!auto\) ui\.captionsChosen = true;/);
  const readme = read('README.md');
  for (const key of Object.keys(pilot.clips)) assert.ok(readme.includes(`assets/cinema/${key}.mp4`), `README에 ${key}`);
  assert.match(readme, /node experiences\/path-vr-expo\/server\.mjs/);
});

test('GA2: 키보드로 현재 소품을 실행하는 단추와 단축키', () => {
  const html = read('index.html');
  assert.match(html, /<button id="btn-prop-action" class="sr-action hidden" type="button"><\/button>/);
  const css = read('style.css');
  assert.match(css, /\.sr-action \{[^}]*clip-path: inset\(50%\)/);
  assert.match(css, /\.sr-action:focus-visible \{[^}]*clip-path: none/);

  assert.equal(currentPropAction(createCinemaState(pilot).snapshot()), null, '타이틀에는 할 일이 없다');
  assert.deepEqual(currentPropAction(walkTo('orient_speak').snapshot()), { id: 'bell', label: '프런트 벨 누르기' });
  assert.deepEqual(currentPropAction(walkTo('orient_bell').snapshot()), { id: 'bell', label: PROP_ACTIONS.bell });
  assert.deepEqual(currentPropAction(walkTo('guest_passport').snapshot()), { id: 'passport', label: '여권 확인하기' });
  const opened = walkTo('guest_passport');
  opened.triggerProp('passport');
  assert.deepEqual(currentPropAction(opened.snapshot()), { id: 'pms', label: '객실 모니터 열기' });
  assert.deepEqual(currentPropAction(walkTo('guest_encoder').snapshot()), { id: 'encoder', label: '키카드 발급하기' });
  assert.equal(currentPropAction(walkTo('guest_voice').snapshot()), null);

  const bellSnap = walkTo('orient_bell').snapshot();
  assert.equal(shortcutProp({ key: 'b', target: { tagName: 'BODY' } }, bellSnap), 'bell');
  assert.equal(shortcutProp({ key: 'B', target: { tagName: 'BUTTON' } }, bellSnap), 'bell', '단추에 초점이 있어도 된다');
  assert.equal(shortcutProp({ key: 'b', target: { tagName: 'INPUT' } }, bellSnap), null, '입력 중에는 가로채지 않는다');
  assert.equal(shortcutProp({ key: 'b', target: { tagName: 'DIV', isContentEditable: true } }, bellSnap), null);
  assert.equal(shortcutProp({ key: 'b', ctrlKey: true, target: {} }, bellSnap), null);
  assert.equal(shortcutProp({ key: 'b', repeat: true, target: {} }, bellSnap), null);
  assert.equal(shortcutProp({ key: 'e', target: {} }, bellSnap), null, '지금 만질 수 없는 소품은 무시한다');
  assert.equal(shortcutProp({ key: 'p', target: {} }, walkTo('guest_passport').snapshot()), 'passport');
  assert.equal(shortcutProp({ key: 'm', target: {} }, walkTo('guest_pms').snapshot()), 'pms');
  assert.equal(shortcutProp({ key: 'e', target: {} }, walkTo('guest_encoder').snapshot()), 'encoder');
  const app = read('src/app.mjs');
  assert.match(app, /shortcutProp\(e, state\.snapshot\(\)\)/);
  assert.match(app, /\$\('btn-prop-action'\)\.addEventListener\('click'/);
});

test('GA3: 세로 화면은 보폭 22도로 키카드 발급기와 벨이 한두 번 만에 들어오고, 가로는 45도', async () => {
  const { lookStepDeg, horizontalFov, fitVerticalFov, uvToWorld, CAMERA_POS, FRONT_Z } = await import('../src/cinema_stage.mjs');
  const aspect = 390 / 844;
  const vFov = fitVerticalFov(aspect, pilot.props);
  const step = lookStepDeg(aspect, vFov);
  assert.equal(step, 22);
  const half = horizontalFov(vFov, aspect) / 2;
  const dist = CAMERA_POS[2] - FRONT_Z;
  const angle = (id) => (Math.atan(uvToWorld(pilot.props[id].u, pilot.props[id].v).x / dist) * 180) / Math.PI;
  assert.ok(Math.abs(angle('encoder') - step) < half * 0.5, `발급기 ${angle('encoder')}도가 한 번에 가운데 근처`);
  assert.ok(Math.abs(angle('bell') - 2 * step) < half * 0.75, `벨 ${angle('bell')}도가 두 번에 화면 안`);
  assert.equal(lookStepDeg(16 / 9, 52), 45);
  assert.equal(lookStepDeg(1440 / 900, 53.5), 45);
  assert.ok(lookStepDeg(0.3, 64) >= 18);
  const app = read('src/app.mjs');
  assert.match(app, /stage\.nudgeStep\(dir\)/);
  assert.doesNotMatch(app, /nudgeYaw\(-?45\)/, '고정 45도 보폭이 남지 않았다');
});

test('GA4: 다른 객실 번호만 말하면 wrong-room으로 다시 안내한다', () => {
  assert.deepEqual(roomReadings('802'), ['802', '팔공이', '팔백이']);
  assert.deepEqual(roomReadings('604'), ['604', '육공사', '육백사']);
  assert.deepEqual(roomReadings('701'), ['701', '칠공일', '칠백일']);
  assert.deepEqual(roomReadings('805'), ['805', '팔공오', '팔백오']);
  const opts = { keywords: pilot.voice.keywords, minHangul: 4, assignedRoom: '802', wrongRooms: ['604', '701', '805'] };
  for (const said of ['805호로 준비했습니다', '팔공오호 키 드릴게요', '육공사 호 방입니다', '칠백일호로 올라가세요', '903호 조용한 방입니다']) {
    const m = matchVoiceCheckin(said, opts);
    assert.equal(m.matched, false, said);
    assert.equal(m.reason, 'wrong-room', said);
  }
  for (const said of ['802호로 준비했습니다', '805 말고 802호로 드릴게요', '팔백이호 고층 안쪽입니다', '15분 뒤 회의 편하게 하세요']) {
    assert.equal(matchVoiceCheckin(said, opts).matched, true, said);
  }
  const st = walkTo('guest_voice');
  const wrong = st.submitVoice('805호 키 여기 있습니다');
  assert.equal(wrong.ok, false);
  assert.equal(wrong.match.reason, 'wrong-room');
  assert.equal(wrong.snapshot.phase, 'guest_voice');
  assert.equal(VOICE_STATUS['wrong-room'], '배정한 802호로 다시 말씀해 주세요');
  assert.equal(VOICE_STUCK.includes('wrong-room'), false, '오답 객실은 다시 말하면 되니 키 전달 단추를 강조하지 않는다');
  assert.equal(st.submitVoice('802호 키 여기 있습니다').snapshot.phase, 'guest_happy');
});

test('GA5: 헤드셋 객실 패널도 방 특징까지 보이고, 글자는 단추 폭에 맞게 줄어든다', async () => {
  const st = walkTo('guest_pms');
  const spec = xrPanelSpec(st.snapshot(), { pilot });
  assert.equal(spec.id, 'pms');
  assert.deepEqual(spec.buttons.map((b) => b.label), ['604 정비 중', '701 투숙 중', '802 빈방 고층 안쪽', '805 빈방 승강기 앞']);
  assert.equal(roomLabel({ no: '802', status: '빈방', note: '고층 안쪽' }), '802 빈방 고층 안쪽');
  const { fitFontSize } = await import('../src/cinema_stage.mjs');
  const measure = (text, px) => text.length * px * 0.9;
  assert.equal(fitFontSize(measure, '확인', 400, 32, 20), 32);
  const size = fitFontSize(measure, '805 빈방 승강기 앞', 300, 32, 20);
  assert.ok(size < 32 && measure('805 빈방 승강기 앞', size) <= 300, `줄어든 크기 ${size}`);
  assert.equal(fitFontSize(measure, '아주 긴 글'.repeat(20), 100, 32, 20), 20, '최소 크기 밑으로는 줄이지 않는다');
  assert.match(read('src/cinema_stage.mjs'), /fitFontSize\(\(text, px\) =>/);
});

test('GA6: 자막을 켜면 대사 장면에서만 헤드셋 자막 바에도 같은 글이 뜬다', () => {
  assert.equal(captionText(walkTo('orient_speak').snapshot(), true, pilot), pilot.clips.c01_orient.caption);
  assert.equal(captionText(walkTo('orient_handover').snapshot(), true, pilot), pilot.clips.c02_handover.caption);
  assert.equal(captionText(walkTo('guest_speak').snapshot(), true, pilot), pilot.clips.c03_junho_in.caption);
  assert.equal(captionText(walkTo('guest_happy').snapshot(), true, pilot), pilot.clips.c04_junho_happy.caption);
  assert.equal(captionText(walkTo('orient_speak').snapshot(), false, pilot), '', '자막이 꺼져 있으면 비운다');
  assert.equal(captionText(walkTo('orient_bell').snapshot(), true, pilot), '', '멈춘 장면에는 자막이 없다');
  assert.equal(captionText(walkTo('guest_pms').snapshot(), true, pilot), '', '기다리는 반복 장면에는 자막이 없다');
  assert.equal(captionText(walkTo('complete').snapshot(), true, pilot), '');
  const stage = read('src/cinema_stage.mjs');
  assert.match(stage, /function setXrCaption\(text\)/);
  assert.match(stage, /captionBar\.visible = Boolean\(captionText\) && renderer\.xr\.isPresenting/);
  assert.match(read('src/app.mjs'), /stage\.setXrCaption\(text\)/);
});

test('GA7: 헤드셋 지원 확인은 무대가 만들어진 뒤에 알린다', () => {
  const stage = read('src/cinema_stage.mjs');
  assert.match(stage, /queueMicrotask\(\(\) => \{ void checkXr\(\); \}\)/);
  assert.doesNotMatch(stage, /^\s*checkXr\(\);\s*$/m, '동기 호출이 남지 않았다');
  const app = read('src/app.mjs');
  assert.match(app, /let stage = null;/);
  assert.match(app, /if \(stage\) syncXrPanel\(state\.snapshot\(\)\);/);
});

test('GA8, GA11: 말하기 단추와 자막 단추가 읽히는 이름을 가진다', () => {
  const html = read('index.html');
  assert.match(html, /<button id="voice-orb"[^>]*aria-labelledby="voice-label"/);
  assert.match(html, /<button id="btn-cc"[^>]*aria-label="자막 켜기"[^>]*>자막<\/button>/);
  assert.doesNotMatch(html, />CC</);
  assert.match(html, /<span class="sr-only">음소거<\/span>/);
  const app = read('src/app.mjs');
  assert.match(app, /orb\.setAttribute\('aria-label', label\)/);
  assert.match(app, /'마이크 여는 중'/);
  assert.match(app, /'인식하는 중'/);
  assert.match(app, /btn\.setAttribute\('aria-label', label\)/);
  assert.match(app, /'자막 끄기' : '자막 켜기'/);
  assert.match(read('style.css'), /\.mini-cc \{ min-width: 44px; padding: 0 12px;/);
});

test('GA9: 오답 객실을 눌러도 단추를 새로 만들지 않아 키보드 초점이 남는다', () => {
  const app = read('src/app.mjs');
  const body = app.slice(app.indexOf('function renderRooms'), app.indexOf('function renderVoice'));
  assert.doesNotMatch(body, /textContent = ''/);
  assert.doesNotMatch(body, /innerHTML/);
  assert.match(body, /box\.querySelector\(`\[data-room="\$\{r\.no\}"\]`\)/);
  assert.match(body, /if \(!b\) \{/);
});

test('GA10: 헤드셋 음성 패널에 인식된 말과 마이크 상태 안내가 함께 뜬다', () => {
  const snap = walkTo('guest_voice').snapshot();
  const spec = xrPanelSpec(snap, { pilot, voiceLive: '', voiceCode: 'mic-denied' });
  assert.deepEqual(spec.lines, [VOICE_STATUS['mic-denied']]);
  const both = xrPanelSpec(snap, { pilot, voiceListening: true, voiceLive: '802호입니다', voiceCode: 'model-loading' });
  assert.deepEqual(both.lines, ['802호입니다', VOICE_STATUS['model-loading']]);
  assert.equal(both.buttons[0].label, '말하기 마침');
  assert.deepEqual(xrPanelSpec(snap, { pilot }).lines, []);
});

test('GB5, GB6: 화살표와 사용 중 객실 글자가 밝은 바탕에서도 4.5:1을 넘는다', () => {
  const lin = (c) => { const v = c / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  const lum = ([r, g, b]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const over = (fg, a, bg) => fg.map((c, i) => c * a + bg[i] * (1 - a));
  const css = read('style.css');
  const arrow = css.slice(css.indexOf('.edge-arrow {'), css.indexOf('}', css.indexOf('.edge-arrow {')));
  const bgA = Number(/background: rgba\(14, 11, 8, ([\d.]+)\)/.exec(arrow)[1]);
  const fgA = Number(/color: rgba\(246, 239, 226, ([\d.]+)\)/.exec(arrow)[1]);
  assert.match(arrow, /width: 44px;/);
  assert.match(arrow, /border-radius: 50%;/);
  for (const wall of [[255, 255, 255], [240, 228, 205], [0, 0, 0]]) {
    const bg = over([14, 11, 8], bgA, wall);
    const fg = over([246, 239, 226], fgA, bg);
    assert.ok(ratio(fg, bg) >= 4.5, `화살표 대비 ${ratio(fg, bg).toFixed(2)} (바탕 ${wall})`);
  }
  assert.match(css, /\.room-btn\.is-busy \.room-no, \.room-btn\.is-busy \.room-state \{ opacity: 1; color: #bdb2a0; \}/);
  assert.ok(ratio([0xbd, 0xb2, 0xa0], [0x14, 0x10, 0x0c]) >= 7, '사용 중 객실 글자 대비');
});

// ---------- voice_mic races with a fake browser ----------
function fakeModel({ ready = true } = {}) {
  const events = new Map();
  const m = {
    ready,
    recognizers: [],
    ports: 0,
    on(name, cb) {
      if (!events.has(name)) events.set(name, new Set());
      events.get(name).add(cb);
      return () => events.get(name).delete(cb);
    },
    emit(name, ev) { for (const cb of [...(events.get(name) || [])]) cb(ev); },
    connectAudioPort() { m.ports += 1; },
    dispose() {}
  };
  m.KaldiRecognizer = class {
    constructor() { this.id = `r${m.recognizers.length}`; this.ev = new Map(); this.removed = false; m.recognizers.push(this); }
    on(name, cb) { this.ev.set(name, cb); }
    setWords() {}
    remove() { this.removed = true; }
    fire(name, ev) { this.ev.get(name)?.(ev); }
  };
  return m;
}

function deferred() {
  let resolve;
  const promise = new Promise((r) => { resolve = r; });
  return { promise, resolve };
}

function fakePlatform({ addModuleGate = null } = {}) {
  const log = { gum: 0, tracksStopped: 0, contextsClosed: 0, addModule: 0, flushes: 0, nodes: 0 };
  const node = () => ({ connect(n) { return n || { connect() {} }; }, disconnect() {} });
  class Ctx {
    constructor() {
      this.state = 'running';
      this.sampleRate = 16000;
      this.destination = {};
      this.audioWorklet = { addModule: () => { log.addModule += 1; return addModuleGate ? addModuleGate.promise : Promise.resolve(); } };
    }
    resume() { return Promise.resolve(); }
    close() { this.state = 'closed'; log.contextsClosed += 1; return Promise.resolve(); }
    createMediaStreamSource() { return node(); }
    createAnalyser() { return { ...node(), fftSize: 32, getFloatTimeDomainData(b) { b.fill(0); } }; }
    createGain() { return { ...node(), gain: { value: 1 } }; }
  }
  class WorkletNode {
    constructor() {
      log.nodes += 1;
      this.port = { postMessage: (msg) => { if (msg?.type === 'flush') log.flushes += 1; }, close() {} };
    }
    connect(n) { return n; }
    disconnect() {}
  }
  const platform = {
    isSecureContext: true,
    location: { href: 'http://localhost/' },
    navigator: {
      mediaDevices: {
        getUserMedia: async () => {
          log.gum += 1;
          return { getTracks: () => [{ stop() { log.tracksStopped += 1; } }] };
        }
      }
    },
    AudioContext: Ctx,
    AudioWorkletNode: WorkletNode,
    MessageChannel: class { constructor() { this.port1 = { close() {} }; this.port2 = {}; } },
    requestAnimationFrame: () => 0,
    setTimeout: (...a) => setTimeout(...a),
    clearTimeout: (t) => clearTimeout(t)
  };
  return { platform, log };
}

async function readyMic(extra = {}) {
  const model = extra.model || fakeModel();
  const { platform, log } = fakePlatform(extra);
  const finals = [];
  const mic = createVoiceMic({ platform, modelFactory: async () => model, finalTimeoutMs: 60_000, onFinal: (r) => finals.push(r) });
  await mic.warmup();
  return { mic, model, platform, log, finals };
}

test('GB1: 마지막 인식을 기다리는 중 취소하면 바로 풀리고 결과를 알리지 않는다', async () => {
  const { mic, model, log, finals } = await readyMic();
  const started = await mic.start();
  assert.deepEqual(started, { ok: true, recognizing: true, code: null });
  const stopping = mic.stop('user');
  await flush();
  assert.equal(log.flushes, 1, '마지막 조각을 보냈다');
  await mic.cancel();
  // 60s final timer would keep the test process alive if it were not cleared.
  const out = await stopping;
  assert.deepEqual(out, { text: '', code: 'cancelled', reason: 'cancel' });
  assert.equal(finals.length, 0, '취소된 녹음은 onFinal을 부르지 않는다');
  assert.equal(model.recognizers[0].removed, true);
  assert.equal(log.tracksStopped, 1);
  assert.equal(mic.listening, false);
});

test('GB2: 작업 모듈을 불러오는 중 취소하면 인식기를 만들지 않고 모두 정리한다', async () => {
  const gate = deferred();
  const { mic, model, log } = await readyMic({ addModuleGate: gate });
  const starting = mic.start();
  for (let i = 0; i < 10 && log.addModule === 0; i++) await flush();
  assert.equal(log.addModule, 1);
  await mic.cancel();
  gate.resolve();
  assert.deepEqual(await starting, { ok: false, code: 'cancelled' });
  assert.equal(model.recognizers.length, 0, '취소 뒤에는 인식기를 만들지 않는다');
  assert.equal(log.nodes, 0);
  assert.equal(log.tracksStopped, 1, '마이크를 닫았다');
  assert.ok(log.contextsClosed >= 1, '오디오 문맥을 닫았다');
  assert.equal(mic.listening, false);
});

test('GB3: 마치는 중에 다시 시작하면 앞 녹음이 끝난 뒤 새 마이크를 연다', async () => {
  const { mic, model, log, finals } = await readyMic();
  await mic.start();
  const stopping = mic.stop('user');
  await flush();
  const restarting = mic.start();
  await flush();
  assert.equal(log.gum, 1, '앞 녹음이 끝나기 전에는 마이크를 다시 열지 않는다');
  model.recognizers[0].fire('result', { final: true, result: { text: '802호 준비했습니다' } });
  const out = await stopping;
  assert.equal(out.text, '802호 준비했습니다');
  assert.equal(finals.length, 1);
  const again = await restarting;
  assert.deepEqual(again, { ok: true, recognizing: true, code: null });
  assert.equal(log.gum, 2, '새 마이크를 열었다');
  assert.equal(model.recognizers.length, 2, '새 녹음에는 새 인식기');
  assert.equal(mic.listening, true);
  await mic.cancel();
});

test('GB4: 모델을 불러오는 중 시작한 녹음은 모델이 준비되면 그 자리에서 인식을 붙인다', async () => {
  const model = fakeModel({ ready: false });
  const { platform } = fakePlatform();
  const states = [];
  const mic = createVoiceMic({ platform, modelFactory: async () => model, onModel: (s) => states.push(s) });
  const warming = mic.warmup();
  await flush();
  const started = await mic.start();
  assert.deepEqual(started, { ok: true, recognizing: false, code: 'model-loading' });
  assert.equal(model.recognizers.length, 0);
  model.ready = true;
  model.emit('load', { result: true });
  assert.equal(await warming, true);
  for (let i = 0; i < 10 && !mic.recognizing; i++) await flush();
  assert.equal(mic.recognizing, true, '준비되자마자 인식을 붙였다');
  assert.equal(model.recognizers.length, 1);
  assert.equal(model.ports, 1);
  assert.deepEqual(states, ['loading', 'ready']);
  await mic.cancel();

  // A recording cancelled before the model is ready never gets a recognizer.
  const model2 = fakeModel({ ready: false });
  const mic2 = createVoiceMic({ platform: fakePlatform().platform, modelFactory: async () => model2 });
  const warming2 = mic2.warmup();
  await flush();
  await mic2.start();
  await mic2.cancel();
  model2.ready = true;
  model2.emit('load', { result: true });
  await warming2;
  for (let i = 0; i < 5; i++) await flush();
  assert.equal(model2.recognizers.length, 0, '취소된 녹음에는 붙이지 않는다');
});
