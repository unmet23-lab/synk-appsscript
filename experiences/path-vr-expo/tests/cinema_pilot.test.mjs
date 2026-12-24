import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { readCode } from '../../path-vr-shared/node/read_code.mjs';
import {
  createCinemaState,
  matchVoiceCheckin,
  matchApologySpeech,
  roomReadings,
  PHASES,
  PHASE_INFO,
  GUEST_ORDER
} from '../src/cinema_state.mjs';
import { createExpoServer, parseRange } from '../server.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pilot = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'cinema_pilot.json'), 'utf8'));
const guestById = Object.fromEntries(pilot.guests.map((g) => [g.id, g]));
const g1Keywords = { keywords: [...pilot.voice.keywords, ...guestById.g1.keywords], minHangul: pilot.voice.minHangul };

// Every quoted literal ('', "", or a template string that may span lines).
function allLiterals(src) {
  const re = /'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`/g;
  return src.match(re) || [];
}

// The device voice word is assembled so this test file never contains it.
const DEVICE_VOICE = new RegExp(['speech', 'Synthesis'].join('') + '|' + ['Speech', 'Synthesis', 'Utterance'].join(''), 'i');

const CLIP_KEYS = [
  'c01_orient', 'c02_handover', 'c03_junho_in', 'c03b_junho_listen', 'g1_impatient', 'g1_warn', 'c04_junho_happy',
  'g2_in', 'g2_listen', 'g2_impatient', 'g2_happy', 'g2_cold', 'g3_in', 'g3_listen', 'g3_happy', 'c05_debrief'
];

/** A shift driver with a controllable clock. Each step is one visitor action or one clip ending. */
function shift({ mode = 'standard' } = {}) {
  let t = 1_000_000;
  const st = createCinemaState(pilot, { now: () => t });
  st.tick = (sec) => { t += sec * 1000; };
  st.mode = mode;
  return st;
}

// The plain path through the whole shift (g1 by voice, g2 warm apology to 901, g3 with both perks).
const ROUTE = {
  orient_speak: (st) => st.start(st.mode),
  orient_bell: (st) => st.clipEnded('c01_orient'),
  orient_handover: (st) => st.triggerProp('bell'),
  g1_speak: (st) => st.clipEnded('c02_handover'),
  g1_passport: (st) => st.clipEnded('c03_junho_in'),
  g1_pms: (st) => { st.triggerProp('passport'); st.confirmId(); st.triggerProp('pms'); },
  g1_encoder: (st) => st.selectRoom('802'),
  g1_voice: (st) => st.triggerProp('encoder'),
  g1_happy: (st) => st.submitVoice('김준호 고객님, 802호 조용한 고층 안쪽 방으로 준비했습니다'),
  g2_speak: (st) => st.clipEnded('c04_junho_happy'),
  g2_apology: (st) => st.clipEnded('g2_in'),
  g2_pms: (st) => { st.submitVoice('정말 죄송합니다. 바로 확인해서 새 객실로 준비하겠습니다'); st.triggerProp('pms'); },
  g2_encoder: (st) => st.selectRoom('901'),
  g2_voice: (st) => st.triggerProp('encoder'),
  g2_happy: (st) => st.submitVoice('901호 코너 스위트로 업그레이드해 드렸습니다'),
  g3_speak: (st) => st.clipEnded('g2_happy'),
  g3_vipcard: (st) => st.clipEnded('g3_in'),
  g3_pms: (st) => { st.triggerProp('passport'); st.confirmId(); st.triggerProp('pms'); },
  g3_encoder: (st) => { st.togglePerk('breakfast'); st.togglePerk('lateCheckout'); st.selectRoom('1102'); },
  g3_voice: (st) => st.triggerProp('encoder'),
  g3_happy: (st) => st.submitVoice('한서진 고객님, 남산 뷰 1102호에 조식과 오후 2시 체크아웃까지 준비했습니다'),
  debrief_speak: (st) => st.clipEnded('g3_happy'),
  complete: (st) => st.clipEnded('c05_debrief')
};
const ROUTE_ORDER = Object.keys(ROUTE);

function walkTo(phase, opts) {
  const st = shift(opts);
  for (const p of ROUTE_ORDER) {
    ROUTE[p](st);
    assert.equal(st.snapshot().phase, p, `경로에서 ${p}에 닿지 못했다`);
    if (p === phase) break;
  }
  assert.equal(st.snapshot().phase, phase);
  return st;
}

test('자산, 소품 좌표, 객실 정의가 지시대로 있다', () => {
  for (const [, rel] of Object.entries(pilot.posters)) {
    assert.ok(fs.existsSync(path.join(ROOT, rel)), `없는 포스터: ${rel}`);
  }
  for (const rel of [
    ...Object.values(pilot.walls),
    'assets/fonts/SUIT.woff2',
    'assets/fonts/InterTight.woff2',
    'assets/fonts/DMMono.woff2',
    'vendor/three.module.js',
    'vendor/three.core.js'
  ]) {
    assert.ok(fs.existsSync(path.join(ROOT, rel)), `없는 자산: ${rel}`);
  }
  assert.deepEqual(Object.keys(pilot.clips).sort(), [...CLIP_KEYS].sort());
  for (const [key, clip] of Object.entries(pilot.clips)) {
    assert.equal(clip.src, `assets/cinema/${key}.mp4`);
    assert.ok(pilot.posters[clip.poster], `${key} 포스터`);
    assert.equal(Boolean(clip.caption), !clip.loop, `${key}: 반복 장면만 자막이 없다`);
  }
  for (const key of ['c03b_junho_listen', 'g2_listen', 'g3_listen']) {
    assert.equal(pilot.clips[key].loop, true, key);
    assert.equal(pilot.clips[key].muted, true, key);
  }
  assert.deepEqual(pilot.props.pms, { u: 0.088, v: 0.585, w: 0.18, h: 0.42, label: pilot.props.pms.label });
  assert.deepEqual(pilot.props.passport, { u: 0.285, v: 0.815, w: 0.19, h: 0.15, label: pilot.props.passport.label });
  assert.deepEqual(pilot.props.encoder, { u: 0.745, v: 0.81, w: 0.12, h: 0.13, label: pilot.props.encoder.label });
  assert.deepEqual(pilot.props.bell, { u: 0.878, v: 0.775, w: 0.13, h: 0.17, label: pilot.props.bell.label });
  const rooms = Object.fromEntries(guestById.g1.rooms.map((r) => [r.no, r]));
  assert.equal(rooms['604'].status, '정비 중');
  assert.equal(rooms['701'].status, '투숙 중');
  assert.equal(rooms['802'].status, '빈방');
  assert.equal(rooms['802'].note, '고층 안쪽');
  assert.equal(rooms['805'].note, '승강기 앞');
  assert.equal(rooms['805'].warn, true);
});

test('화면 문구에 가운뎃점, 줄표, 내부 기술 용어, 평가 낱말, 기기 음성이 없다', () => {
  const banned = ['·', '—', 'WebXR', 'Three.js', 'Whisper', 'WASM', '추천', '적합', '합격', '검증', '보장', '점수', '등급'];
  const userText = [
    JSON.stringify(pilot),
    fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8')
  ];
  // Every string literal (Hangul and non-Hangul) in UI scripts so banned terms or marks cannot slip in.
  for (const rel of ['src/app.mjs', 'src/cinema_ui.mjs', 'src/cinema_stage.mjs', 'src/cinema_state.mjs', 'src/voice_mic.mjs', 'src/sfx_vr.mjs']) {
    userText.push(allLiterals(fs.readFileSync(path.join(ROOT, rel), 'utf8')).join('\n'));
  }
  userText.push(fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8'));
  userText.push((fs.readFileSync(path.join(ROOT, 'style.css'), 'utf8').match(/content:\s*(?:'[^']*'|"[^"]*")/g) || []).join('\n'));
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

test('첫 손님 흐름: 오리엔테이션부터 김준호 님 만족까지, 그리고 reset', () => {
  const st = shift();
  assert.equal(st.snapshot().phase, 'title');
  assert.equal(st.snapshot().activeProp, null);

  st.start();
  assert.equal(st.snapshot().clip, 'c01_orient');
  assert.equal(st.snapshot().activeProp, null, '오리엔테이션 초반에는 벨이 아직 빛나지 않는다');
  st.clipProgress('c01_orient', 0.7);
  assert.equal(st.snapshot().activeProp, 'bell');
  st.clipEnded('c01_orient');
  assert.equal(st.snapshot().phase, 'orient_bell');
  assert.equal(st.snapshot().clipHold, true);

  st.triggerProp('bell');
  assert.equal(st.snapshot().clip, 'c02_handover');
  assert.equal(st.clipEnded('c01_orient').ok, false, '지난 클립의 끝 신호는 무시한다');
  st.clipEnded('c02_handover');
  assert.equal(st.snapshot().phase, 'g1_speak');
  assert.equal(st.snapshot().poster, 'junho');
  assert.equal(st.snapshot().guestIndex, 1);
  st.clipEnded('c03_junho_in');
  assert.equal(st.snapshot().clip, 'c03b_junho_listen');
  assert.equal(st.snapshot().clipLoop, true);
  assert.equal(st.snapshot().activeProp, 'passport');

  const opened = st.triggerProp('passport');
  assert.equal(opened.opened, 'passport');
  assert.equal(opened.snapshot.passportOpen, true);
  st.confirmPassport();
  assert.equal(st.snapshot().phase, 'g1_pms');
  assert.equal(st.triggerProp('pms').snapshot.pmsOpen, true);
  st.selectRoom('802');
  assert.equal(st.snapshot().assignedRoom, '802');
  assert.equal(st.snapshot().activeProp, 'encoder');
  st.triggerProp('encoder');
  assert.equal(st.snapshot().voiceKind, 'checkin');
  assert.equal(st.snapshot().voicePrompt, '802호 안내를 직접 말씀해 주세요');
  assert.equal(st.submitVoice('김준호 고객님, 802호 조용한 고층 안쪽 방으로 준비했습니다.').ok, true);
  assert.equal(st.snapshot().phase, 'g1_happy');
  assert.equal(st.snapshot().method, 'voice');
  assert.equal(st.snapshot().clip, 'c04_junho_happy');

  const fresh = st.reset();
  assert.equal(fresh.phase, 'title');
  assert.equal(fresh.assignedRoom, null);
  assert.deepEqual(fresh.badges, []);
  assert.equal(st.start().snapshot.phase, 'orient_speak');
});

test('편의 규칙: 오리엔테이션 중 벨, 여권을 연 채 모니터, 대사 중 여권, 키 전달로 마침', () => {
  const st = shift();
  st.start();
  const early = st.triggerProp('bell');
  assert.equal(early.ok, true);
  assert.equal(early.snapshot.phase, 'orient_handover', '재생 중에도 벨을 누르면 바로 넘어간다');
  assert.equal(st.triggerProp('bell').ok, false, '넘어간 뒤의 벨은 진행을 바꾸지 않는다');
  st.clipEnded('c02_handover');
  assert.equal(st.snapshot().phase, 'g1_speak');
  assert.equal(st.triggerProp('pms').ok, false);
  const pp = st.triggerProp('passport');
  assert.equal(pp.snapshot.phase, 'g1_passport');
  assert.equal(pp.snapshot.passportOpen, true);
  const direct = st.triggerProp('pms');
  assert.equal(direct.ok, true);
  assert.equal(direct.snapshot.phase, 'g1_pms');
  assert.equal(direct.snapshot.pmsOpen, true);

  const st2 = walkTo('g1_passport');
  const blocked = st2.triggerProp('pms');
  assert.equal(blocked.ok, false);
  assert.equal(blocked.hint, 'passport', '여권을 열지 않았으면 모니터는 여권부터 안내한다');
  st2.triggerProp('passport');
  assert.equal(st2.closePassport().snapshot.phase, 'g1_pms', '여권 카드를 닫아도 다음으로 간다');
  st2.triggerProp('pms');
  st2.selectRoom('802');
  st2.triggerProp('encoder');
  assert.equal(st2.submitVoice('').ok, false);
  assert.equal(st2.snapshot().phase, 'g1_voice');
  const skip = st2.skipVoice();
  assert.equal(skip.snapshot.phase, 'g1_happy');
  assert.equal(skip.snapshot.method, 'key');
  assert.equal(skip.snapshot.voiceText, '');
});

test('오답 객실 604, 701은 짧은 한 줄 사유만, 805는 같은 사유와 함께 손님이 되묻고 802에서만 진행한다', () => {
  const st = walkTo('g1_pms');
  for (const no of ['604', '701', '805']) {
    const r = st.selectRoom(no);
    assert.equal(r.ok, false, no);
    assert.equal(r.snapshot.phase, 'g1_pms', no);
    assert.equal(r.snapshot.roomHint.no, no);
    assert.ok(r.hint.length > 4 && r.hint.length <= 30 && !r.hint.includes('\n'), `${no} 사유는 짧은 한 줄`);
  }
  assert.equal(st.selectRoom('805').hint, '승강기 앞이라 회의 중 소음이 들릴 수 있어요');
  assert.equal(st.selectRoom('999').ok, false);
  const ok = st.selectRoom('802');
  assert.equal(ok.ok, true);
  assert.equal(ok.snapshot.phase, 'g1_encoder');
  assert.equal(ok.snapshot.roomHint, null);
  assert.equal(st.selectRoom('805').ok, false, '배정 뒤에는 객실을 다시 고르지 않는다');
});

test('matchVoiceCheckin: 다양한 체크인 발화는 통과, 빈 입력과 잡음은 거부', () => {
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
    assert.equal(matchVoiceCheckin(said, g1Keywords).matched, true, said);
  }
  assert.equal(matchVoiceCheckin('802', g1Keywords).reason, 'keyword');
  assert.equal(matchVoiceCheckin('좋은 하루 되세요', g1Keywords).reason, 'speech');
  for (const noise of ['', '   ', null, undefined, '...', '[음악]', '(박수)', '음', '아아아아', 'ㅋㅋ', '시청해 주셔서 감사합니다.']) {
    assert.equal(matchVoiceCheckin(noise, g1Keywords).matched, false, String(noise));
  }
  assert.equal(matchVoiceCheckin('', g1Keywords).reason, 'empty');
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
// GPT cross review fixes (GA1 to GA12, GB1 to GB9), kept on the three guest shift
// ---------------------------------------------------------------------------------------------
import {
  VOICE_STATUS,
  VOICE_STUCK,
  PROP_ACTIONS,
  PULSE_AT,
  captionText,
  currentPropAction,
  debriefView,
  formatSeconds,
  guestToast,
  newBadgeLabels,
  progressDots,
  roomLabel,
  shortcutProp,
  tensionLevel,
  voiceStatusText,
  xrPanelSpec
} from '../src/cinema_ui.mjs';
import { createVoiceMic } from '../src/voice_mic.mjs';

const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
// The same file together with the shared engine modules it runs on.
const code = (rel) => readCode(path.join(ROOT, rel));
const flush = () => new Promise((r) => setImmediate(r));

test('GA1: 영상이 없으면 무대가 알리고, 앱은 자막을 저절로 켜되 손님이 고른 설정은 존중하며, README가 있다', () => {
  const stage = code('src/cinema_stage.mjs');
  const failBody = stage.slice(stage.indexOf('function fail(play)'), stage.indexOf('function playClip('));
  assert.match(failBody, /onVideoFallback\(play\.key\)/, 'fail()이 onVideoFallback을 부른다');
  assert.match(stage, /onVideoFallback = \(\) => \{\}/);
  const app = code('src/app.mjs');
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

  assert.equal(currentPropAction(shift().snapshot()), null, '타이틀에는 할 일이 없다');
  assert.deepEqual(currentPropAction(walkTo('orient_speak').snapshot()), { id: 'bell', label: '프런트 벨 누르기' });
  assert.deepEqual(currentPropAction(walkTo('orient_bell').snapshot()), { id: 'bell', label: PROP_ACTIONS.bell });
  assert.deepEqual(currentPropAction(walkTo('g1_passport').snapshot()), { id: 'passport', label: '여권 확인하기' });
  const opened = walkTo('g1_passport');
  opened.triggerProp('passport');
  assert.deepEqual(currentPropAction(opened.snapshot()), { id: 'pms', label: '객실 모니터 열기' });
  assert.deepEqual(currentPropAction(walkTo('g1_encoder').snapshot()), { id: 'encoder', label: '키카드 발급하기' });
  assert.equal(currentPropAction(walkTo('g1_voice').snapshot()), null);
  assert.deepEqual(currentPropAction(walkTo('g3_vipcard').snapshot()), { id: 'passport', label: '단골 카드 확인하기' });
  assert.equal(currentPropAction(walkTo('g2_apology').snapshot()), null, '사과는 소품이 아니라 말로 한다');

  const bellSnap = walkTo('orient_bell').snapshot();
  assert.equal(shortcutProp({ key: 'b', target: { tagName: 'BODY' } }, bellSnap), 'bell');
  assert.equal(shortcutProp({ key: 'B', target: { tagName: 'BUTTON' } }, bellSnap), 'bell', '단추에 초점이 있어도 된다');
  assert.equal(shortcutProp({ key: 'b', target: { tagName: 'INPUT' } }, bellSnap), null, '입력 중에는 가로채지 않는다');
  assert.equal(shortcutProp({ key: 'b', target: { tagName: 'DIV', isContentEditable: true } }, bellSnap), null);
  assert.equal(shortcutProp({ key: 'b', ctrlKey: true, target: {} }, bellSnap), null);
  assert.equal(shortcutProp({ key: 'b', repeat: true, target: {} }, bellSnap), null);
  assert.equal(shortcutProp({ key: 'e', target: {} }, bellSnap), null, '지금 만질 수 없는 소품은 무시한다');
  assert.equal(shortcutProp({ key: 'p', target: {} }, walkTo('g1_passport').snapshot()), 'passport');
  assert.equal(shortcutProp({ key: 'm', target: {} }, walkTo('g2_pms').snapshot()), 'pms');
  assert.equal(shortcutProp({ key: 'e', target: {} }, walkTo('g3_encoder').snapshot()), 'encoder');
  const app = code('src/app.mjs');
  assert.match(app, /shortcutProp\(e, state\.snapshot\(\)\)/);
  assert.match(app, /actionButtonId: 'btn-prop-action'/);
  assert.match(app, /actionBtn\(\)\.addEventListener\('click'/);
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
  const app = code('src/app.mjs');
  assert.match(app, /stage\.nudgeStep\(dir\)/);
  assert.doesNotMatch(app, /nudgeYaw\(-?45\)/, '고정 45도 보폭이 남지 않았다');
});

test('GA4: 다른 객실 번호만 말하면 wrong-room으로 다시 안내한다', () => {
  assert.deepEqual(roomReadings('802'), ['802', '팔공이', '팔백이']);
  assert.deepEqual(roomReadings('604'), ['604', '육공사', '육백사']);
  assert.deepEqual(roomReadings('701'), ['701', '칠공일', '칠백일']);
  assert.deepEqual(roomReadings('805'), ['805', '팔공오', '팔백오']);
  const opts = { ...g1Keywords, assignedRoom: '802', wrongRooms: ['604', '701', '805'] };
  for (const said of ['805호로 준비했습니다', '팔공오호 키 드릴게요', '육공사 호 방입니다', '칠백일호로 올라가세요', '903호 조용한 방입니다']) {
    const m = matchVoiceCheckin(said, opts);
    assert.equal(m.matched, false, said);
    assert.equal(m.reason, 'wrong-room', said);
  }
  for (const said of ['802호로 준비했습니다', '805 말고 802호로 드릴게요', '팔백이호 고층 안쪽입니다', '15분 뒤 회의 편하게 하세요']) {
    assert.equal(matchVoiceCheckin(said, opts).matched, true, said);
  }
  const st = walkTo('g1_voice');
  const wrong = st.submitVoice('805호 키 여기 있습니다');
  assert.equal(wrong.ok, false);
  assert.equal(wrong.match.reason, 'wrong-room');
  assert.equal(wrong.snapshot.phase, 'g1_voice');
  assert.equal(VOICE_STATUS['wrong-room'], '배정한 802호로 다시 말씀해 주세요');
  assert.equal(VOICE_STUCK.includes('wrong-room'), false, '오답 객실은 다시 말하면 되니 키 전달 단추를 강조하지 않는다');
  assert.equal(st.submitVoice('802호 키 여기 있습니다').snapshot.phase, 'g1_happy');
});

test('GA5: 헤드셋 객실 패널도 방 특징까지 보이고, 글자는 단추 폭에 맞게 줄어든다', async () => {
  const st = walkTo('g1_pms');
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
  assert.match(code('src/cinema_stage.mjs'), /fitFontSize\(\(text, px\) =>/);
});

test('GA6: 자막을 켜면 대사 장면에서만 헤드셋 자막 바에도 같은 글이 뜬다', () => {
  assert.equal(captionText(walkTo('orient_speak').snapshot(), true, pilot), pilot.clips.c01_orient.caption);
  assert.equal(captionText(walkTo('orient_handover').snapshot(), true, pilot), pilot.clips.c02_handover.caption);
  assert.equal(captionText(walkTo('g1_speak').snapshot(), true, pilot), pilot.clips.c03_junho_in.caption);
  assert.equal(captionText(walkTo('g1_happy').snapshot(), true, pilot), pilot.clips.c04_junho_happy.caption);
  assert.equal(captionText(walkTo('g2_speak').snapshot(), true, pilot), pilot.clips.g2_in.caption);
  assert.equal(captionText(walkTo('debrief_speak').snapshot(), true, pilot), pilot.clips.c05_debrief.caption);
  assert.equal(captionText(walkTo('orient_speak').snapshot(), false, pilot), '', '자막이 꺼져 있으면 비운다');
  assert.equal(captionText(walkTo('orient_bell').snapshot(), true, pilot), '', '멈춘 장면에는 자막이 없다');
  assert.equal(captionText(walkTo('g1_pms').snapshot(), true, pilot), '', '기다리는 반복 장면에는 자막이 없다');
  assert.equal(captionText(walkTo('complete').snapshot(), true, pilot), '');
  const stage = code('src/cinema_stage.mjs');
  assert.match(stage, /function setXrCaption\(text\)/);
  assert.match(stage, /captionBar\.visible = Boolean\(captionText\) && renderer\.xr\.isPresenting/);
  assert.match(code('src/app.mjs'), /stage\.setXrCaption\(line\)/);
});

test('GA7: 헤드셋 지원 확인은 무대가 만들어진 뒤에 알린다', () => {
  const stage = code('src/cinema_stage.mjs');
  assert.match(stage, /queueMicrotask\(\(\) => \{ void checkXr\(\); \}\)/);
  assert.doesNotMatch(stage, /^\s*checkXr\(\);\s*$/m, '동기 호출이 남지 않았다');
  const app = code('src/app.mjs');
  assert.match(app, /let stage = null;/);
  assert.match(app, /if \(stage\) syncXrPanel\(state\.snapshot\(\)\);/);
});

test('GA8, GA11: 말하기 단추와 자막 단추가 읽히는 이름을 가진다', () => {
  const html = read('index.html');
  assert.match(html, /<button id="voice-orb"[^>]*aria-labelledby="voice-label"/);
  assert.match(html, /<button id="btn-cc"[^>]*aria-label="자막 켜기"[^>]*>자막<\/button>/);
  assert.doesNotMatch(html, />CC</);
  assert.match(html, /<span class="sr-only">음소거<\/span>/);
  const app = code('src/app.mjs');
  assert.match(app, /orb\.setAttribute\('aria-label', label\)/);
  assert.match(app, /'마이크 여는 중'/);
  assert.match(app, /'인식하는 중'/);
  assert.match(app, /btn\.setAttribute\('aria-label', label\)/);
  assert.match(app, /'자막 끄기' : '자막 켜기'/);
  assert.match(read('style.css'), /\.mini-cc \{ min-width: 44px; padding: 0 12px;/);
});

test('GA9: 오답 객실이나 특전을 눌러도 단추를 새로 만들지 않아 키보드 초점이 남는다', () => {
  const app = code('src/app.mjs');
  const body = app.slice(app.indexOf('function renderRooms'), app.indexOf('function pickRoom'))
    + app.slice(app.indexOf('export function renderPerks'));
  assert.match(body, /renderPerks\(perks, snap, app, togglePerk\);/);
  assert.doesNotMatch(app.slice(app.indexOf('function renderRooms'), app.indexOf('function pickRoom')), /textContent = ''/);
  assert.doesNotMatch(body, /innerHTML/);
  assert.match(body, /box\.querySelector\(`\[data-room="\$\{r\.no\}"\]`\)/);
  assert.match(body, /box\.querySelector\(`\[data-perk="\$\{p\.id\}"\]`\)/);
  assert.match(body, /if \(!b\) \{/);
  assert.match(body, /if \(!c\) \{/);
  // Buttons are only cleared when the next guest's rooms arrive.
  assert.match(body, /if \(box\.dataset\.guest !== snap\.guestId\) \{\s*box\.replaceChildren\(\);\s*perks\.replaceChildren\(\);\s*box\.dataset\.guest = snap\.guestId;\s*\}/);
  assert.equal((body.match(/replaceChildren\(\)/g) || []).length, 2);
});

test('GA10: 헤드셋 음성 패널에 인식된 말과 마이크 상태 안내가 함께 뜬다', () => {
  const snap = walkTo('g1_voice').snapshot();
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
  const bgA = Number(/background: rgba\(11, 11, 11, ([\d.]+)\)/.exec(arrow)[1]);
  const fgA = Number(/color: rgba\(255, 255, 255, ([\d.]+)\)/.exec(arrow)[1]);
  assert.match(arrow, /width: 44px;/);
  assert.match(arrow, /border-radius: 50%;/);
  for (const wall of [[255, 255, 255], [240, 228, 205], [0, 0, 0]]) {
    const bg = over([11, 11, 11], bgA, wall);
    const fg = over([255, 255, 255], fgA, bg);
    assert.ok(ratio(fg, bg) >= 4.5, `화살표 대비 ${ratio(fg, bg).toFixed(2)} (바탕 ${wall})`);
  }
  assert.match(css, /\.room-btn\.is-busy \.room-no, \.room-btn\.is-busy \.room-state \{ opacity: 1; color: #a8a8a8; \}/);
  assert.ok(ratio([0xa8, 0xa8, 0xa8], [0x0b, 0x0b, 0x0b]) >= 7, '사용 중 객실 글자 대비');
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

// ---------------------------------------------------------------------------------------------
// Three guest live shift: pressure, branches, achievement and the closing record
// ---------------------------------------------------------------------------------------------

test('시프트 자료 2판: 포스터 4장, 영상 16편, 근무 방식 2가지, 손님 3명, 배지 6개', () => {
  assert.equal(pilot.schemaVersion, 2);
  assert.deepEqual(Object.keys(pilot.posters).sort(), ['eunjeong', 'junho', 'seojin', 'taejun']);
  assert.equal(Object.keys(pilot.clips).length, 16);
  assert.deepEqual(pilot.modes.standard, { label: '기본 근무', patienceSec: 22, phone: false });
  assert.equal(pilot.modes.rush.label, '러시아워');
  assert.equal(pilot.modes.rush.patienceSec, 13);
  assert.equal(pilot.modes.rush.phone, true);
  assert.deepEqual(pilot.modes.rush.phoneGuests, ['g2', 'g3']);
  assert.deepEqual(pilot.guests.map((g) => g.id), GUEST_ORDER);
  assert.deepEqual(pilot.guests.map((g) => g.name), ['김준호', '박태준', '한서진']);
  for (const g of pilot.guests) {
    assert.ok(g.tip.length > 20, `${g.id} 현장 표현`);
    assert.ok(g.reactionLabels.happy, `${g.id} 표정 변화`);
    for (const clip of Object.values(g.clips)) assert.ok(pilot.clips[clip], `${g.id} 클립 ${clip}`);
  }
  assert.deepEqual(guestById.g1.reactionLabels, { happy: '다급함에서 안도로' });
  assert.deepEqual(guestById.g2.reactionLabels, { happy: '강한 항의에서 신뢰로', cold: '강한 항의에서 아쉬운 수긍으로' });
  assert.deepEqual(guestById.g3.reactionLabels, { happy: '세심한 요청에서 만족으로' });
  assert.deepEqual(Object.values(pilot.badges), ['신속한 첫 응대', '오배정 침착 수습', '클레임 진정 성공', '단골 세부 요청 반영', '직접 음성 응대', '러시아워 완주']);
  assert.deepEqual(guestById.g3.rooms.map(roomLabel), ['1102 빈방 남산 뷰 고층', '1105 빈방 도심 뷰', '904 투숙 중']);
  assert.deepEqual(guestById.g3.perks.map((p) => p.label), ['조식 쿠폰 포함', '오후 2시 체크아웃']);
  for (const phase of PHASES) assert.ok(PHASE_INFO[phase], `${phase} 정보`);
  for (const info of Object.values(PHASE_INFO)) if (info.clip) assert.ok(pilot.clips[info.clip], info.clip);
});

test('3인 풀 시프트: 정해진 순서로 손님 셋과 지배인 마무리까지 간다', () => {
  const st = shift();
  const seen = ['title'];
  for (const p of ROUTE_ORDER) {
    ROUTE[p](st);
    seen.push(st.snapshot().phase);
  }
  assert.deepEqual(seen, ['title', ...ROUTE_ORDER]);
  assert.deepEqual(seen, PHASES.filter((p) => p !== 'g2_cold'));
  const snap = st.snapshot();
  assert.equal(snap.phase, 'complete');
  assert.equal(snap.clip, 'c05_debrief');
  assert.equal(snap.clipHold, true, '마무리 인사의 마지막 장면을 붙든다');
  assert.equal(snap.poster, 'eunjeong');
  const expectedPoster = { g1: 'junho', g2: 'taejun', g3: 'seojin' };
  for (const [phase, info] of Object.entries(PHASE_INFO)) {
    if (info.guest) assert.equal(info.poster, expectedPoster[info.guest], `${phase} 포스터`);
  }
});

test('805호 오배정: 손님이 실사로 되묻고, 끝나면 같은 패널로 돌아와 802호로 수습한다', () => {
  const st = walkTo('g1_pms');
  const warn = st.selectRoom('805');
  assert.equal(warn.ok, false);
  assert.equal(warn.warn, true);
  assert.equal(warn.clip, 'g1_warn');
  assert.equal(warn.snapshot.clip, 'g1_warn');
  assert.equal(warn.snapshot.interrupt, 'g1_warn');
  assert.equal(warn.snapshot.clipLoop, false);
  assert.equal(warn.snapshot.pmsOpen, true, '되묻는 동안에도 객실 패널은 그대로 열려 있다');
  assert.equal(captionText(warn.snapshot, true, pilot), pilot.clips.g1_warn.caption);
  const back = st.clipEnded('g1_warn');
  assert.equal(back.ok, true);
  assert.equal(back.resumed, true);
  assert.equal(back.snapshot.phase, 'g1_pms');
  assert.equal(back.snapshot.clip, 'c03b_junho_listen');
  st.selectRoom('802');
  st.triggerProp('encoder');
  st.submitVoice('802호로 다시 준비했습니다');
  assert.ok(st.snapshot().badges.includes('calmFix'));
  assert.equal(st.snapshot().badges.includes('fastFirst'), false, '되물음이 있었으니 신속한 첫 응대는 아니다');

  // Immediately correcting 805 -> 802 while g1_warn is still playing clears the warn interrupt at once.
  const immediate = walkTo('g1_pms');
  assert.equal(immediate.selectRoom('805').snapshot.interrupt, 'g1_warn');
  const fixed = immediate.selectRoom('802');
  assert.equal(fixed.ok, true);
  assert.equal(fixed.snapshot.phase, 'g1_encoder');
  assert.equal(fixed.snapshot.interrupt, null, '802호로 바로잡으면 805호 되물음 영상과 자막이 즉시 내려간다');
  assert.equal(fixed.snapshot.clip, 'c03b_junho_listen');
});

test('신속한 첫 응대: 재촉도 오배정도 없이 끝내면 받는다', () => {
  const st = walkTo('g1_happy');
  assert.ok(st.snapshot().badges.includes('fastFirst'));
  assert.ok(st.snapshot().badges.includes('ownVoice'));
  assert.equal(st.snapshot().badges.includes('calmFix'), false);
});

test('재촉 끼어들기 g1: 기다리는 단계에서만 한 번, 끝나면 하던 일 그대로 기다리는 장면으로 돌아간다', () => {
  const st = walkTo('g1_speak');
  assert.equal(st.triggerImpatience().ok, false, '손님이 말하는 중에는 재촉하지 않는다');
  st.clipEnded('c03_junho_in');
  st.triggerProp('passport');
  const imp = st.triggerImpatience();
  assert.equal(imp.ok, true);
  assert.equal(imp.clip, 'g1_impatient');
  assert.equal(imp.snapshot.clip, 'g1_impatient');
  assert.equal(imp.snapshot.passportOpen, true, '열어 둔 여권은 그대로');
  assert.equal(imp.snapshot.impatientCount, 1);
  assert.equal(captionText(imp.snapshot, true, pilot), pilot.clips.g1_impatient.caption);
  assert.equal(st.triggerImpatience().ok, false, '한 손님에게 재촉은 한 번뿐');
  assert.equal(st.clipEnded('c03b_junho_listen').ok, false, '반복 장면의 끝 신호로는 넘어가지 않는다');
  const back = st.clipEnded('g1_impatient');
  assert.equal(back.snapshot.clip, 'c03b_junho_listen');
  assert.equal(back.snapshot.phase, 'g1_passport');
  assert.equal(back.snapshot.passportOpen, true);
  st.triggerProp('pms');
  st.selectRoom('802');
  st.triggerProp('encoder');
  st.skipVoice();
  assert.equal(st.snapshot().badges.includes('fastFirst'), false, '재촉을 받았으면 신속한 첫 응대는 없다');
  assert.equal(st.buildDebrief().guests[0].hadDelay, true);
});

test('재촉 끼어들기 g2와 g3: 박태준 님은 사과 단계부터 재촉하고, 한서진 님은 재촉 장면이 없다', () => {
  const st = walkTo('g2_apology');
  const imp = st.triggerImpatience();
  assert.equal(imp.ok, true);
  assert.equal(imp.snapshot.clip, 'g2_impatient');
  assert.equal(imp.snapshot.voiceKind, 'apology', '재촉 중에도 사과는 바로 할 수 있다');
  assert.equal(st.clipEnded('g2_impatient').snapshot.clip, 'g2_listen');
  const g3 = walkTo('g3_pms');
  assert.equal(g3.triggerImpatience().ok, false);
  for (const p of ['orient_bell', 'g1_happy', 'g2_happy', 'debrief_speak', 'complete']) {
    assert.equal(walkTo(p).triggerImpatience().ok, false, p);
  }
});

test('손님 인내심: 기본 근무 22초, 러시아워 13초 기준으로 차오르고 압박선은 절반부터 은은하게', () => {
  const st = walkTo('g1_passport');
  assert.deepEqual(st.patience(), { ratio: 0, waiting: true });
  st.tick(11);
  assert.equal(st.patience().ratio, 0.5);
  assert.equal(tensionLevel(st.patience().ratio), 0);
  st.tick(11);
  assert.equal(st.patience().ratio, 1);
  assert.equal(tensionLevel(1), 1);
  assert.equal(tensionLevel(0.75), 0.5);
  assert.equal(PULSE_AT, 0.7);

  const rush = walkTo('g1_passport', { mode: 'rush' });
  assert.equal(rush.snapshot().mode, 'rush');
  rush.tick(6.5);
  assert.equal(rush.patience().ratio, 0.5);
  rush.tick(13);
  assert.equal(rush.patience().ratio, 1, '1을 넘지 않는다');
  rush.triggerImpatience();
  assert.equal(rush.patience().ratio, 0, '재촉 뒤에는 다시 처음부터 기다린다');
  assert.equal(walkTo('g1_speak').patience().waiting, false, '손님이 말하는 동안에는 재지 않는다');
});

test('matchApologySpeech: 진심 어린 사과와 공감만 warm, 탓하거나 사과 없는 말은 brief, 잡음은 거부', () => {
  for (const said of ['정말 죄송합니다', '불편을 드려 죄송해요', '진심으로 사과드립니다', '많이 놀라셨죠 바로 확인하겠습니다', '미안합니다 새 객실로 바꿔 드릴게요']) {
    const m = matchApologySpeech(said);
    assert.equal(m.matched, true, said);
    assert.equal(m.quality, 'warm', said);
  }
  for (const said of ['네 알겠습니다 잠시만요', '그러시군요 손님', '그 방은 고객님이 잘못 들어가신 거예요', '확인은 본인이 하셨어야죠', '바로 객실 확인하겠습니다']) {
    const m = matchApologySpeech(said);
    assert.equal(m.matched, true, said);
    assert.equal(m.quality, 'brief', said);
  }
  for (const noise of ['', '음', '아아아아', '[음악]', '시청해 주셔서 감사합니다']) {
    assert.equal(matchApologySpeech(noise).matched, false, String(noise));
  }
});

function g2Run({ apology = '정말 죄송합니다. 바로 확인하겠습니다', skipApology = false, room = '901', delay = false } = {}) {
  const st = walkTo('g2_apology');
  if (delay) { st.triggerImpatience(); st.clipEnded('g2_impatient'); }
  if (skipApology) st.skipVoice();
  else assert.equal(st.submitVoice(apology).ok, true);
  assert.equal(st.snapshot().phase, 'g2_pms');
  st.triggerProp('pms');
  assert.equal(st.selectRoom('604').ok, false, '항의하신 그 방은 다시 줄 수 없다');
  assert.equal(st.selectRoom(room).ok, true);
  st.triggerProp('encoder');
  assert.equal(st.snapshot().voicePrompt, `${room}호 안내를 직접 말씀해 주세요`);
  st.skipVoice();
  return st;
}

test('박태준 님 분기: 따뜻한 사과에 901호나 지연 없는 수습이면 신뢰, 아니면 아쉬운 수긍', () => {
  assert.equal(g2Run().snapshot().phase, 'g2_happy');
  assert.equal(g2Run({ room: '704' }).snapshot().phase, 'g2_happy', '지연이 없으면 일반 객실도 괜찮다');
  assert.equal(g2Run({ room: '901', delay: true }).snapshot().phase, 'g2_happy', '재촉을 받았어도 스위트 업그레이드면 풀린다');
  assert.equal(g2Run({ room: '704', delay: true }).snapshot().phase, 'g2_cold');
  assert.equal(g2Run({ apology: '네 알겠습니다 잠시만요' }).snapshot().phase, 'g2_cold', '사과 없는 응대는 차갑게 끝난다');
  assert.equal(g2Run({ skipApology: true }).snapshot().phase, 'g2_happy', '마이크 없이 사과를 전해도 진심으로 본다');
  const happy = g2Run();
  assert.equal(happy.snapshot().clip, 'g2_happy');
  assert.ok(happy.snapshot().badges.includes('claimCalm'));
  const cold = g2Run({ room: '704', delay: true });
  assert.equal(cold.snapshot().clip, 'g2_cold');
  assert.equal(cold.snapshot().badges.includes('claimCalm'), false);
  assert.equal(cold.clipEnded('g2_cold').snapshot.phase, 'g3_speak', '차갑게 끝나도 다음 손님으로 이어진다');
  const apology = walkTo('g2_apology').snapshot();
  assert.equal(apology.voicePrompt, '먼저 진심을 담아 사과하고 바로 확인하겠다고 말씀해 주세요');
  assert.equal(apology.voiceSkipLabel, '마이크 없이 사과 전하기');
  assert.equal(walkTo('g2_apology').submitVoice('').ok, false);
});

test('한서진 님 VIP: 카드지갑 확인, 1102호와 특전 두 가지, 빠뜨리면 한 번 알려 준다', () => {
  const st = walkTo('g3_vipcard');
  assert.equal(st.snapshot().idCard.kind, 'vip');
  assert.equal(st.triggerProp('pms').hint, 'vip', '카드지갑부터 본다');
  assert.equal(st.triggerProp('passport').opened, 'vip');
  st.confirmId();
  st.triggerProp('pms');
  const snap = st.snapshot();
  assert.deepEqual(snap.perkOptions.map((p) => [p.id, p.on]), [['breakfast', false], ['lateCheckout', false]]);
  assert.equal(st.selectRoom('904').ok, false);
  assert.equal(st.selectRoom('1105').hint, '지난번 묵으신 남산 뷰가 아니에요');
  const first = st.selectRoom('1102');
  assert.equal(first.ok, false);
  assert.equal(first.hint, '조식 쿠폰과 오후 2시 체크아웃도 부탁하셨어요');
  assert.deepEqual(first.perks, ['breakfast', 'lateCheckout']);
  assert.equal(st.togglePerk('breakfast').on, true);
  assert.equal(st.togglePerk('breakfast').on, false, '다시 누르면 꺼진다');
  st.togglePerk('breakfast', true);
  st.togglePerk('lateCheckout', true);
  assert.equal(st.snapshot().roomHint, null, '둘 다 챙기면 안내가 사라진다');
  assert.equal(st.togglePerk('spa').ok, false);
  assert.equal(st.selectRoom('1102').ok, true);
  assert.equal(st.togglePerk('breakfast').ok, false, '객실 배정 뒤에는 바꾸지 않는다');
  st.triggerProp('encoder');
  st.submitVoice('천백이호 남산 뷰로 준비했습니다');
  assert.equal(st.snapshot().phase, 'g3_happy');
  assert.ok(st.snapshot().badges.includes('vipDetail'));

  // Missing any perk keeps blocking 1102 until both VIP requests are checked, so g3_happy stays truthful.
  const miss = walkTo('g3_pms');
  miss.togglePerk('breakfast');
  const firstMiss = miss.selectRoom('1102');
  assert.equal(firstMiss.ok, false);
  assert.deepEqual(firstMiss.perks, ['lateCheckout']);
  const secondMiss = miss.selectRoom('1102');
  assert.equal(secondMiss.ok, false, '오후 2시 체크아웃을 빠뜨린 채 두 번 눌러도 넘어가지 않는다');
  assert.deepEqual(secondMiss.perks, ['lateCheckout']);
  miss.togglePerk('lateCheckout');
  assert.equal(miss.selectRoom('1102').ok, true);
  miss.triggerProp('encoder');
  miss.skipVoice();
  assert.ok(miss.snapshot().badges.includes('vipDetail'));
  assert.deepEqual(miss.buildDebrief().guests[2].perks, ['조식 쿠폰 포함', '오후 2시 체크아웃']);
});

test('동적 객실 번호: 901호나 1102호를 배정하면 그 방이 기준이 되어 다른 번호는 wrong-room', () => {
  assert.deepEqual(roomReadings('901'), ['901', '구공일', '구백일']);
  assert.deepEqual(roomReadings('704'), ['704', '칠공사', '칠백사']);
  assert.deepEqual(roomReadings('1102'), ['1102', '일일공이', '천백이']);
  const opts901 = { assignedRoom: '901', wrongRooms: ['604', '704'] };
  assert.equal(matchVoiceCheckin('704호로 모시겠습니다', opts901).reason, 'wrong-room');
  assert.equal(matchVoiceCheckin('칠백사호 키입니다', opts901).reason, 'wrong-room');
  assert.equal(matchVoiceCheckin('구백일호 코너 스위트입니다', opts901).matched, true);
  const opts1102 = { assignedRoom: '1102', wrongRooms: ['1105', '904'] };
  assert.equal(matchVoiceCheckin('1105호로 드릴게요', opts1102).reason, 'wrong-room');
  assert.equal(matchVoiceCheckin('802호입니다', opts1102).reason, 'wrong-room');
  assert.equal(matchVoiceCheckin('천백이호 남산 뷰입니다', opts1102).matched, true);
  assert.equal(matchVoiceCheckin('오후 2시 체크아웃까지 준비했어요', opts1102).matched, true, '시각 숫자는 객실 번호가 아니다');
  assert.equal(matchVoiceCheckin('체크아웃은 14:00까지 가능합니다', opts1102).matched, true, '콜론이 붙은 시각 14:00도 객실 번호로 오인하지 않는다');
  assert.equal(matchVoiceCheckin('2:00 체크아웃으로 준비해 드렸습니다', opts1102).matched, true, '2:00 시각도 통과한다');

  const st = walkTo('g2_voice');
  const wrong = st.submitVoice('704호로 옮겨 드렸습니다');
  assert.equal(wrong.match.reason, 'wrong-room');
  assert.equal(voiceStatusText('wrong-room', wrong.snapshot), '배정한 901호로 다시 말씀해 주세요');
  const g3 = walkTo('g3_voice');
  assert.equal(g3.submitVoice('1105호 키 드릴게요').match.reason, 'wrong-room');
  assert.equal(voiceStatusText('wrong-room', g3.snapshot()), '배정한 1102호로 다시 말씀해 주세요');
});

test('실전 정리 기록: 표정 변화, 객실, 소요 시간, 내가 한 말, 현장 표현, 배지', () => {
  const st = shift({ mode: 'rush' });
  for (const p of ROUTE_ORDER) {
    ROUTE[p](st);
    st.tick(3);
  }
  const d = st.buildDebrief();
  assert.equal(d.title, '첫 출근 실전 근무를 마쳤습니다');
  assert.equal(d.mode, 'rush');
  assert.equal(d.modeLabel, '러시아워');
  assert.ok(d.totalSec > 0);
  assert.deepEqual(d.guests.map((g) => g.reaction), ['다급함에서 안도로', '강한 항의에서 신뢰로', '세심한 요청에서 만족으로']);
  assert.deepEqual(d.guests.map((g) => g.room), ['802', '901', '1102']);
  assert.equal(d.guests[1].upgrade, true);
  assert.deepEqual(d.guests[2].perks, ['조식 쿠폰 포함', '오후 2시 체크아웃']);
  // g1: speak 3s, passport 3s, pms 3s, encoder 3s, voice 3s before happy -> 15s with the ticking driver.
  assert.equal(d.guests[0].elapsedSec, 15);
  assert.equal(d.guests[1].spokenLines.length, 2, '사과와 객실 안내 두 문장');
  assert.match(d.guests[1].spokenLines[0], /죄송합니다/);
  for (const g of d.guests) assert.ok(g.tip, g.id);
  assert.deepEqual(d.badges.map((b) => b.id).sort(), ['claimCalm', 'fastFirst', 'ownVoice', 'rushDone', 'vipDetail'].sort());
  const blob = JSON.stringify(d);
  for (const bad of ['추천', '적합', '합격', '검증', '보장', '점수', '등급', '·', '—']) assert.equal(blob.includes(bad), false, bad);

  const std = walkTo('complete');
  assert.equal(std.snapshot().badges.includes('rushDone'), false, '기본 근무에는 러시아워 완주가 없다');
  assert.ok(std.snapshot().badges.includes('ownVoice'));
});

test('마이크 없이 끝까지: 음성 배지 없이도 근무는 완주된다', () => {
  const st = shift();
  for (const p of ROUTE_ORDER) {
    if (p === 'g1_happy' || p === 'g2_happy' || p === 'g3_happy') st.skipVoice();
    else if (p === 'g2_pms') { st.skipVoice(); st.triggerProp('pms'); }
    else ROUTE[p](st);
    assert.equal(st.snapshot().phase, p);
  }
  const d = st.buildDebrief();
  assert.equal(d.badges.some((b) => b.id === 'ownVoice'), false);
  assert.deepEqual(d.guests.map((g) => g.method), ['key', 'key', 'key']);
  assert.deepEqual(d.guests.map((g) => g.spokenLines.length), [0, 0, 0]);
});

test('근무 방식: 타이틀에서만 바꾸고, reset(mode)로 새 방식으로 다시 시작한다', () => {
  const st = shift();
  assert.equal(st.snapshot().mode, 'standard');
  assert.equal(st.setMode('rush').ok, true);
  assert.equal(st.snapshot().modeLabel, '러시아워');
  assert.equal(st.setMode('nope').ok, false);
  st.start();
  assert.equal(st.setMode('standard').ok, false, '근무 중에는 바꾸지 않는다');
  assert.equal(st.reset().mode, 'rush', '방식은 그대로 이어진다');
  assert.equal(st.reset('standard').mode, 'standard');
  assert.equal(st.start('rush').snapshot.mode, 'rush');
});

test('화면 도우미: 진행 점, 배지 알림, 정리 카드, 헤드셋 패널', () => {
  assert.equal(progressDots(shift().snapshot()), null, '타이틀에는 점이 없다');
  assert.equal(progressDots(walkTo('orient_bell').snapshot()), null);
  assert.deepEqual(progressDots(walkTo('g1_pms').snapshot()), { current: 1, total: 3, done: 0, label: '1 / 3' });
  assert.deepEqual(progressDots(walkTo('g1_happy').snapshot()), { current: 1, total: 3, done: 1, label: '1 / 3' });
  assert.deepEqual(progressDots(walkTo('g2_pms').snapshot()), { current: 2, total: 3, done: 1, label: '2 / 3' });
  assert.deepEqual(progressDots(walkTo('debrief_speak').snapshot()), { current: 3, total: 3, done: 3, label: '3 / 3' });
  assert.equal(progressDots(walkTo('complete').snapshot()), null);

  const before = walkTo('g2_voice').snapshot();
  const after = walkTo('g2_happy').snapshot();
  assert.deepEqual(newBadgeLabels(before, after, pilot), ['클레임 진정 성공']);
  assert.deepEqual(guestToast(before, after, pilot), { text: '클레임 진정 성공', badge: true, all: ['클레임 진정 성공'] });
  const coldBefore = g2Run({ room: '704', delay: true });
  const prevSnap = { ...coldBefore.snapshot(), phase: 'g2_voice', step: 'voice' };
  assert.deepEqual(guestToast(prevSnap, coldBefore.snapshot(), pilot), { text: '박태준 님 응대를 마쳤어요', badge: false, all: [] });
  assert.equal(guestToast(after, after, pilot), null);

  assert.equal(formatSeconds(48), '48초');
  assert.equal(formatSeconds(72), '1분 12초');
  const view = debriefView(walkTo('complete').buildDebrief(), pilot);
  assert.equal(view.guests.length, 3);
  assert.equal(view.guests[1].room, '901호 업그레이드');
  assert.equal(view.guests[0].method, '직접 음성 안내');
  assert.equal(view.rushOffer, true);
  assert.equal(view.altMode, 'rush');
  assert.equal(view.altModeLabel, '러시아워로 도전');
  const rushView = debriefView(walkTo('complete', { mode: 'rush' }).buildDebrief(), pilot);
  assert.equal(rushView.rushOffer, false);
  assert.equal(rushView.altMode, 'standard');
  assert.equal(rushView.altModeLabel, '기본 근무로 돌아가기');

  const title = xrPanelSpec(shift().snapshot(), { pilot });
  assert.deepEqual(title.buttons.map((b) => b.id), ['mode-standard', 'mode-rush', 'start']);
  const vip = walkTo('g3_pms');
  vip.togglePerk('breakfast');
  const pms = xrPanelSpec(vip.snapshot(), { pilot });
  assert.deepEqual(pms.buttons.map((b) => b.id), ['room-1102', 'room-1105', 'room-904', 'perk-breakfast', 'perk-lateCheckout']);
  assert.equal(pms.buttons[3].label, '선택됨  조식 쿠폰 포함');
  assert.equal(pms.buttons[4].label, '미선택  오후 2시 체크아웃');
  const card = walkTo('g3_vipcard');
  assert.equal(currentPropAction(card.snapshot()).label, '단골 카드 확인하기');
  card.triggerProp('passport');
  assert.equal(xrPanelSpec(card.snapshot(), { pilot }).id, 'vipcard');
  const g1Card = walkTo('g1_passport');
  g1Card.triggerProp('passport');
  const g1PassportPanel = xrPanelSpec(g1Card.snapshot(), { pilot });
  assert.equal(g1PassportPanel.lines.length, 4, '여권 요청 사항까지 4줄 모두 헤드셋에 보인다');
  assert.ok(g1PassportPanel.lines.some((line) => line.includes('조용한 고층 방')));
  const apology = xrPanelSpec(walkTo('g2_apology').snapshot(), { pilot });
  assert.equal(apology.id, 'apology');
  assert.equal(apology.buttons[1].label, '사과 전하기');
  const completeSt = walkTo('complete');
  const done = xrPanelSpec(completeSt.snapshot(), { pilot, debrief: completeSt.buildDebrief() });
  assert.deepEqual(done.buttons.map((b) => b.id), ['replay', 'replay-rush']);
  assert.equal(done.lines.length, 4, '헤드셋 완료 패널에도 근무 요약과 손님 3명 결과가 보인다');
  assert.ok(done.lines.some((line) => line.includes('김준호') && line.includes('802호')));
  assert.ok(done.lines.some((line) => line.includes('한서진') && line.includes('1102호')));
  assert.deepEqual(xrPanelSpec(walkTo('complete', { mode: 'rush' }).snapshot(), { pilot }).buttons.map((b) => b.id), ['replay', 'replay-standard']);
});

test('무대: 포스터 4장 슬롯 교대로 어떤 순서든 엉뚱한 얼굴 없이 넘어가고, 긴장은 가장자리에만', async () => {
  const { planPosterSwap } = await import('../src/cinema_stage.mjs');
  let s = { a: 'eunjeong', b: 'junho', target: 0 };
  const shown = (x) => (x.target === 0 ? x.a : x.b);
  for (const key of ['junho', 'taejun', 'seojin', 'eunjeong', 'eunjeong', 'taejun', 'junho']) {
    const prevShown = shown(s);
    const next = planPosterSwap(s, key);
    assert.equal(shown(next), key, `${key}가 보인다`);
    if (next.changed) {
      // The outgoing slot keeps the face that was on screen, so the fade never passes a stranger.
      assert.equal(next.target === 0 ? next.b : next.a, prevShown);
    }
    s = next;
  }
  assert.equal(planPosterSwap(s, 'junho').changed, false, '같은 얼굴이면 그대로');
  const stage = code('src/cinema_stage.mjs');
  assert.match(stage, /function setTension\(level\)/);
  assert.match(stage, /uniform float uTension;/);
  assert.match(stage, /max\(side, topEdge\) \* clamp\(uTension, 0\.0, 1\.0\) \* 0\.38/, '가장자리만 은은하게');
  assert.match(stage, /float srgbToLinear|vec3 srgbToLinear/, '영상 색 보정은 그대로');
  assert.match(stage, /opacity: '0\.001'/, '숨긴 영상 요소 설정은 그대로');
  assert.match(stage, /A portrait that is not on disk yet borrows the team lead's/);
  assert.match(stage, /pendingPosterFallbacks/, '포스터 대체는 400ms 지연 대신 onLoad 대기열로 안전하게 복사한다');
  assert.match(stage, /const titleSize = fitFontSize/, '헤드셋 패널 제목도 길이에 맞춰 자동 축소한다');
  assert.match(stage, /if \(activeProp && !renderer\.xr\.isPresenting && camera\.aspect < 1/, '화면 밖 소품 자동 회전은 그대로');
});

test('효과음 3가지: 전화벨, 긴장 맥박, 배지 차임이 마스터 음량을 거친다', async () => {
  const src = code('src/sfx_vr.mjs').replace(/\r\n/g, '\n');
  assert.match(src, /playPhoneSoft: engine\.playPhoneRing/);
  for (const fn of ['playPhoneRing', 'playTensionPulse', 'playBadge']) {
    const start = src.indexOf(`function ${fn}()`);
    assert.notEqual(start, -1, `${fn} 선언 없음`);
    const end = src.indexOf('\n  }\n', start);
    assert.notEqual(end, -1, `${fn} 끝 중괄호 없음`);
    const body = src.slice(start, end);
    assert.ok(body.length > 50, fn);
    assert.match(body, /outNode\(\)/, `${fn}은 masterGain으로`);
    assert.doesNotMatch(body, /destination/, `${fn}은 바로 스피커로 가지 않는다`);
  }
  const { createVrSfx } = await import('../src/sfx_vr.mjs');
  const sfx = createVrSfx();
  for (const fn of ['playPhoneSoft', 'playTensionPulse', 'playBadge']) {
    assert.equal(typeof sfx[fn], 'function');
    assert.doesNotThrow(() => sfx[fn](), '오디오가 없는 곳에서도 조용히 넘어간다');
  }
  const app = code('src/app.mjs');
  assert.match(app, /mode\?\.phone && \(mode\.phoneGuests \|\| \[\]\)\.includes\(snap\.guestId\)/, '러시아워의 손님 2, 3 응대 중에만 전화벨');
  assert.match(app, /p\.ratio >= view\.PULSE_AT && !ui\.pulsed\[key\]/, '맥박은 손님마다 한 번');
});

test('화면 틀: 진행 점, 압박선, 배지 알림, 근무 방식 고르기, 특전 칩, 정리 카드', () => {
  const html = read('index.html');
  assert.match(html, /<div id="shift-dots" class="shift-dots hidden" role="status" aria-live="polite" aria-atomic="true">/);
  assert.match(html, /<span id="shift-dots-text" class="sr-only"><\/span>/);
  assert.ok(html.indexOf('id="shift-dots"') < html.indexOf('role="toolbar"'), '진행 점 상태 영역은 도구 모음 밖에 둔다');
  assert.match(html, /<div id="tension-edge" class="tension-edge" aria-hidden="true">/);
  assert.match(html, /<div id="badge-toast" class="badge-toast" role="status" aria-live="polite">/);
  assert.match(html, /data-mode="standard">기본 근무<\/button>/);
  assert.match(html, /data-mode="rush">러시아워<\/button>/);
  assert.match(html, /<div id="pms-perks" class="pms-perks hidden" role="group"/);
  assert.match(html, /<h2 id="done-title">첫 출근 실전 근무를 마쳤습니다<\/h2>/);
  assert.match(html, /<button id="btn-replay-rush" class="btn-ghost" type="button">러시아워로 도전<\/button>/);
  const css = read('style.css');
  assert.match(css, /--safe-t:\s*env\(safe-area-inset-top,\s*0px\);/, '상단 안전 영역 변수 정의');
  assert.doesNotMatch(css, /body\.voice-on\s+\.caption/, '말하는 중 손님 재촉 자막을 숨기지 않는다');
  assert.match(css, /\.tension-edge \{[^}]*height: 2px;/);
  assert.match(css, /\.badge-toast \{[^}]*top: 64px;/);
  assert.match(css, /\.complete-card \{[^}]*max-height: calc\(100dvh - 82px[^}]*overflow-y: auto;/);
  assert.doesNotMatch(css, /#ff0000|#f00\b|rgb\(255, 0, 0/i, '빨간 타이머 색은 쓰지 않는다');
  // Parse actual CSS hex/rgba colors from style.css and verify 4.5:1 WCAG contrast on the dark panel.
  const hexRgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const blend = (fg, alpha, bg) => fg.map((v, i) => Math.round(v * alpha + bg[i] * (1 - alpha)));
  const cssBlock = (sel) => {
    const escaped = sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const m = new RegExp(`${escaped}\\s*\\{([^}]*)\\}`).exec(css);
    assert.ok(m, `CSS 블록 없음: ${sel}`);
    return m[1];
  };
  const cssHexColor = (block, prop = 'color') => {
    const m = new RegExp(`(?:^|;|\\s)${prop}:\\s*(#[0-9a-fA-F]{6})`).exec(block);
    assert.ok(m, `CSS 색 없음: ${prop}`);
    return hexRgb(m[1]);
  };
  const cssRgbaBg = (block, base) => {
    const m = /background:\s*rgba\(\s*(\d+),\s*(\d+),\s*(\d+),\s*([0-9.]+)\s*\)/.exec(block);
    assert.ok(m, 'CSS rgba 배경 없음');
    return blend([Number(m[1]), Number(m[2]), Number(m[3])], Number(m[4]), base);
  };
  const lin = (c) => { const v = c / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  const lum = ([r, g, b]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const darkPanel = [0x14, 0x10, 0x0c];
  const offChip = cssBlock('.perk-chip');
  const onChip = cssBlock(".perk-chip[aria-pressed='true']");
  const badgeChip = cssBlock('.badge-chip');
  assert.ok(ratio(cssHexColor(offChip), cssRgbaBg(offChip, darkPanel)) >= 4.5, '꺼진 칩 글자');
  assert.ok(ratio(cssHexColor(onChip), cssRgbaBg(onChip, darkPanel)) >= 4.5, '켜진 칩 글자');
  assert.ok(ratio(cssHexColor(badgeChip), cssRgbaBg(badgeChip, darkPanel)) >= 4.5, '배지 칩 글자');
  const app = code('src/app.mjs');
  assert.match(app, /c\.setAttribute\('aria-pressed', p\.on \? 'true' : 'false'\)/, '특전 칩은 눌림 상태를 읽어 준다');
  assert.match(app, /e\.stopPropagation\(\);[\s\S]*arrowKeyGroup\(modeBtns, \(b\) => setMode\(b\.dataset\.mode\)\)/, '라디오 단추 화살표는 근무 방식을 바꾼다');
  assert.match(app, /const speakingNow = Boolean\(ui\.voiceListening \|\| ui\.voiceBusy\);\s*if \(!p\.waiting \|\| speakingNow\) return;/, '마이크로 말하는 중에는 재촉 영상과 효과음이 끼어들지 않는다');
  assert.match(app, /if \(ui\.voiceListening \|\| ui\.voiceBusy \|\| ui\.activeVoiceToken\)[\s\S]*void voice\.cancel\(\)/, '음성 시작·처리 중 건너뛰어도 이전 녹음과 결과를 안전하게 끊는다');
  assert.match(app, /handle: \{[^}]*toggleVipPerk:/);
  for (const fn of ['setMode', 'triggerImpatience', 'buildDebrief']) {
    assert.match(app, new RegExp(`\\n    ${fn}[,:]`), `디버그 핸들 ${fn}`);
  }
});

test('README: 3인 실전 시프트와 영상 16편 목록', () => {
  const readme = read('README.md');
  for (const name of ['김준호', '박태준', '한서진', '러시아워', '첫 출근 실전 근무를 마쳤습니다']) assert.ok(readme.includes(name), name);
  for (const key of CLIP_KEYS) assert.ok(readme.includes(`${key}.mp4`), key);
  for (const key of ['poster_taejun.webp', 'poster_seojin.webp']) assert.ok(readme.includes(key), key);
});

test('손님이 말하기 도크가 떠 있는 중에 재촉해도 자막은 도크 위로 올라가 겹치지 않는다', () => {
  const css = read('style.css');
  const m = /body\.dock-on \.caption \{ bottom: calc\((\d+)px \+ var\(--safe-b\)\); \}/.exec(css);
  assert.ok(m, 'dock-on 자막 위치');
  assert.ok(Number(m[1]) >= 220, '도크 높이보다 위');
  assert.ok(code('src/app.mjs').includes("${voiceOn ? ' dock-on' : ''}"));
  assert.match(code('src/app.mjs'), /voiceWanted: \(snap\) => snap\.voiceKind,/);
  const imp = walkTo('g2_apology');
  const snap = imp.triggerImpatience().snapshot;
  assert.equal(snap.voiceKind, 'apology');
  assert.equal(captionText(snap, true, pilot), pilot.clips.g2_impatient.caption, '도크와 재촉 자막이 함께 뜨는 경우');
});

test('홈페이지 공개 경로(/path/workday/)에서는 /path/interview/ 음성 모델을, 로컬에서는 /speech/interview/를 쓴다', async () => {
  const { defaultSpeechBase } = await import('../src/voice_mic.mjs');
  assert.equal(defaultSpeechBase({ location: { pathname: '/' } }), '/speech/interview/');
  assert.equal(defaultSpeechBase({ location: { pathname: '/path/workday/' } }), '/path/interview/');
  assert.equal(defaultSpeechBase({ location: { pathname: '/path/workday/index.html' } }), '/path/interview/');
  const html = read('index.html');
  assert.match(html, /<meta name="synk-visit-scope" content="excluded"/);
  assert.match(html, /Content-Security-Policy/);
  assert.match(html, /<main>/);
});

test('근무 완료 카드: PATH 사전예약 쪽으로 이어지는 링크가 있고 금지 표현이 없다', () => {
  const html = read('index.html');
  const card = html.slice(html.indexOf('<section id="complete-card"'), html.indexOf('</section>', html.indexOf('<section id="complete-card"')));
  const actions = card.slice(card.indexOf('class="done-actions"'), card.indexOf('</div>', card.indexOf('class="done-actions"')));
  const m = /<a id="btn-reserve-path" class="btn-reserve" href="([^"]+)">([^<]+)<\/a>/.exec(actions);
  assert.ok(m, '#btn-reserve-path 링크가 완료 카드의 .done-actions 안에 있다');
  assert.equal(m[1], '/reserve/path/?from=path-workday&amp;lang=ko');
  assert.equal(m[2], '2027년 2월 출시 사전예약');
  for (const bad of ['·', '—', '추천', '적합', '합격', '검증', '보장', '점수', '등급']) assert.equal(m[2].includes(bad), false, bad);
  assert.equal(DEVICE_VOICE.test(m[0]), false);
  const css = read('style.css');
  assert.match(css, /\.btn-reserve\s*\{[^}]*border:[^;]*#fed027/);
  assert.match(css, /\.done-actions \.btn-reserve\s*\{[^}]*flex: 1 1 100%/);
});

test('직무 전환 입구: 타이틀 카드 위쪽 탭과 완료 카드 보조 링크가 해외영업과 무역(/path/trade/)으로 이어지고 금지 표현이 없다', () => {
  const html = read('index.html');
  const bar = html.slice(html.indexOf('<section id="title-bar"'), html.indexOf('</section>', html.indexOf('<section id="title-bar"')));
  const nav = /<nav class="job-switch" aria-label="직무 선택">([\s\S]*?)<\/nav>/.exec(bar);
  assert.ok(nav, '타이틀 카드 안에 직무 탭이 있다');
  assert.match(nav[1], /<span class="job-tab is-active" aria-current="page" data-job="hotel">호텔 프런트<\/span>/);
  assert.match(nav[1], /<a class="job-tab" href="\/path\/trade\/" data-job="trade">해외영업과 무역<\/a>/);
  assert.ok(bar.indexOf('class="job-switch"') < bar.indexOf('<h1>'), '탭은 직무 제목 위쪽');
  const card = html.slice(html.indexOf('<section id="complete-card"'), html.indexOf('</section>', html.indexOf('<section id="complete-card"')));
  const link = /<a id="btn-switch-trade" class="job-switch-link" href="\/path\/trade\/">([^<]+)<\/a>/.exec(card);
  assert.ok(link, '완료 카드에 해외영업과 무역 링크가 있다');
  assert.equal(link[1], '해외영업과 무역 실사 VR도 체험하기');
  const actionsOpen = card.indexOf('class="done-actions"');
  const actionsClose = card.indexOf('</div>', actionsOpen);
  const switchAt = card.indexOf('btn-switch-trade');
  assert.ok(actionsOpen >= 0 && actionsClose > actionsOpen && switchAt > actionsClose, '사전예약 버튼 줄 아래 보조 링크');
  for (const text of [nav[0], link[0]]) {
    for (const bad of ['·', '—', '추천', '적합', '합격', '검증', '보장', '점수', '등급', 'WebXR', 'Three.js', 'Whisper', 'WASM']) assert.equal(text.includes(bad), false, bad);
    assert.equal(DEVICE_VOICE.test(text), false);
  }
  // Espresso and champagne gold: tab and link text stay above 4.5:1 over the darkest and lightest glass.
  const css = read('style.css');
  const hexRgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const blend = (fg, a, bg) => fg.map((v, i) => v * a + bg[i] * (1 - a));
  const lin = (c) => { const v = c / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  const lum = ([r, g, b]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const block = (sel) => {
    const esc = sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const m = new RegExp(`(?:^|\\n)${esc}\\s*\\{([^}]*)\\}`).exec(css);
    assert.ok(m, `CSS 블록 없음: ${sel}`);
    return m[1];
  };
  // Lightest stop of the shared glass gradient over a white frame of film, and plain espresso.
  const glass = /rgba\(\s*(\d+),\s*(\d+),\s*(\d+),\s*([0-9.]+)\s*\)/.exec(block('.glass-bar, .glass-card'));
  const glassOverWhite = blend([Number(glass[1]), Number(glass[2]), Number(glass[3])], Number(glass[4]), [255, 255, 255]);
  for (const sel of ['.job-tab', '.job-tab.is-active', '.job-switch-link']) {
    const b = block(sel);
    const fg = hexRgb(/(?:^|;|\s)color:\s*(#[0-9a-fA-F]{6})/.exec(b)[1]);
    const solid = /background:\s*(#[0-9a-fA-F]{6})/.exec(b);
    if (solid) {
      assert.ok(ratio(fg, hexRgb(solid[1])) >= 4.5, `${sel} 솔리드 대비 ${ratio(fg, hexRgb(solid[1])).toFixed(2)}`);
      continue;
    }
    const bg = /background:\s*rgba\(\s*(\d+),\s*(\d+),\s*(\d+),\s*([0-9.]+)\s*\)/.exec(b);
    for (const panel of [[0x0b, 0x0b, 0x0b], glassOverWhite]) {
      const base = blend([Number(bg[1]), Number(bg[2]), Number(bg[3])], Number(bg[4]), panel);
      assert.ok(ratio(fg, base) >= 4.5, `${sel} 대비 ${ratio(fg, base).toFixed(2)} (바탕 ${panel})`);
    }
  }
  assert.match(block('.job-tab'), /white-space: nowrap;/);
  assert.match(block('.job-switch'), /flex-wrap: wrap;/, '좁은 화면에서는 탭이 줄을 바꿔 넘치지 않는다');
  assert.match(block('.job-switch-link'), /max-width: 100%;/);
});

// ---------- language hint mode and the record card ----------
const i18n = await import('../src/i18n_hints.mjs');
const card = await import('../src/record_card.mjs');
const uiMod = await import('../src/cinema_ui.mjs');
const BANNED_ALL = ['·', '—', '추천', '적합', '합격', '검증', '보장', '점수', '등급', 'WebXR', 'Three.js', 'Whisper', 'WASM'];
// Evaluation, pass or promise words in the two new languages stay out of a calm practice screen.
const BANNED_ZH_UZ = ['推荐', '合格', '通过面试', '验证', '保证', '分数', '评分', '得分', '等级', '——', 'tavsiya', 'baho', 'kafolat', 'daraja'];
const HINT_LANGS = ['mn', 'en', 'vi', 'zh', 'uz'];
const NEW_LANGS = ['zh', 'uz'];

test('다국어 힌트: 여섯 언어 공통 사전은 키가 같고 확정 문구 그대로다', () => {
  assert.deepEqual(i18n.LANGS, ['ko', 'mn', 'en', 'vi', 'zh', 'uz']);
  assert.deepEqual(i18n.HINT_LANGS, HINT_LANGS);
  assert.deepEqual(i18n.LANG_BUTTONS, { ko: 'KO', mn: 'MN', en: 'EN', vi: 'VI', zh: 'ZH', uz: 'UZ' });
  const keys = Object.keys(i18n.COMMON_I18N.ko).sort();
  for (const lang of i18n.LANGS) assert.deepEqual(Object.keys(i18n.COMMON_I18N[lang]).sort(), keys, lang);
  assert.equal(i18n.COMMON_I18N.mn.hubTab, 'Ажлын лобби');
  assert.equal(i18n.COMMON_I18N.en.tradeTab, 'Export Trade');
  assert.equal(i18n.COMMON_I18N.vi.recordSaved, 'Đã lưu ảnh thẻ trải nghiệm');
  assert.equal(i18n.COMMON_I18N.ko.notice, '체험 시안 | 2027년 2월 정식 출시 예정');
  assert.equal(i18n.COMMON_I18N.en.speakHintLabel, 'Try saying in Korean');
  // Neon-approved wording for Chinese and Uzbek, exactly.
  assert.equal(i18n.COMMON_I18N.zh.hubTab, '职场大厅');
  assert.equal(i18n.COMMON_I18N.zh.hotelTab, '酒店前台');
  assert.equal(i18n.COMMON_I18N.zh.speakHintLabel, '试着用韩语这样说');
  assert.equal(i18n.COMMON_I18N.zh.notice, '体验预览 | 预计2027年2月正式上线');
  assert.equal(i18n.COMMON_I18N.zh.reserve, '预约2027年2月正式上线');
  assert.equal(i18n.COMMON_I18N.zh.recordSavedCopied, '已保存卡片并复制链接');
  assert.equal(i18n.COMMON_I18N.uz.hubTab, 'Ish lobbisi');
  assert.equal(i18n.COMMON_I18N.uz.airportTab, 'Incheon roʻyxatga olish');
  assert.equal(i18n.COMMON_I18N.uz.speakHintLabel, 'Koreys tilida shunday aytib koʻring');
  assert.equal(i18n.COMMON_I18N.uz.notice, 'Sinov versiyasi | 2027-yil fevralda rasmiy ochiladi');
  assert.equal(i18n.COMMON_I18N.uz.methodHand, 'Qoʻlda topshirildi');
  assert.equal(i18n.common('zh', 'cc'), '字幕');
  assert.equal(i18n.common('uz', 'mute'), 'Ovozsiz');
});

test('다국어 힌트: 자막이 있는 장면 13편 모두 다섯 번역 언어(몽골어, 영어, 베트남어, 중국어, 우즈베크어)가 있고 한국어 원문은 그대로다', () => {
  const spoken = Object.entries(pilot.clips).filter(([, c]) => c.caption).map(([k]) => k);
  assert.equal(spoken.length, 13);
  assert.deepEqual(Object.keys(i18n.CAPTION_I18N).sort(), [...spoken].sort());
  for (const key of spoken) {
    assert.deepEqual(Object.keys(i18n.CAPTION_I18N[key]), HINT_LANGS, `${key} 언어 순서`);
    for (const lang of HINT_LANGS) {
      const lines = i18n.captionLines(key, pilot.clips[key].caption, lang);
      assert.equal(lines.ko, pilot.clips[key].caption, `${key} 한국어 원문`);
      assert.ok(lines.tr.length > 10, `${key} ${lang}`);
      assert.equal(/[가-힣]/.test(lines.tr), false, `${key} ${lang} 번역에 한국어가 남음`);
    }
    assert.match(i18n.CAPTION_I18N[key].zh, /[一-鿿]/, `${key} 중국어 간체`);
    assert.equal(/[一-鿿]/.test(i18n.CAPTION_I18N[key].uz), false, `${key} 우즈베크어는 라틴 문자`);
    assert.equal(i18n.captionLines(key, pilot.clips[key].caption, 'ko').tr, '', 'ko는 둘째 줄이 없다');
  }
  assert.equal(i18n.CAPTION_I18N.g2_cold.en, 'Understood. Please make sure to inspect the room before check-in next time.');
  assert.deepEqual(i18n.captionLines('c03b_junho_listen', '', 'en'), { ko: '', tr: '' });
});

test('다국어 힌트: 언어 고르기, ?lang= 읽기와 링크 유지(ko는 생략)', () => {
  assert.equal(i18n.normalizeLang('MN'), 'mn');
  assert.equal(i18n.normalizeLang('fr'), 'ko');
  assert.equal(i18n.langFromSearch('?lang=vi'), 'vi');
  assert.equal(i18n.langFromSearch('?fast=1&lang=en'), 'en');
  assert.equal(i18n.langFromSearch('?lang=jp'), 'ko');
  assert.equal(i18n.langFromSearch(''), 'ko');
  assert.equal(i18n.withLang('/path/vr/', 'mn'), '/path/vr/?lang=mn');
  assert.equal(i18n.withLang('/path/trade/?lang=en', 'ko'), '/path/trade/');
  assert.equal(i18n.withLang('/path/medical/?from=x#top', 'vi'), '/path/medical/?from=x&lang=vi#top');
  assert.equal(i18n.withLang('/path/workday/', 'ko'), '/path/workday/');
  // Chinese and Uzbek ride the same address rule.
  assert.equal(i18n.normalizeLang('ZH'), 'zh');
  assert.equal(i18n.normalizeLang(' uz '), 'uz');
  assert.equal(i18n.normalizeLang('zh-tw'), 'ko', '지원하지 않는 변형은 한국어');
  assert.equal(i18n.langFromSearch('?lang=zh'), 'zh');
  assert.equal(i18n.langFromSearch('?booth=1&lang=uz'), 'uz');
  assert.equal(i18n.withLang('/path/vr/', 'zh'), '/path/vr/?lang=zh');
  assert.equal(i18n.withLang('/path/trade/?lang=zh', 'uz'), '/path/trade/?lang=uz');
  assert.equal(i18n.withLang('/path/kbeauty/?lang=uz#top', 'ko'), '/path/kbeauty/#top');
});

test('다국어 힌트: 화면에 나오는 한국어 문구는 다섯 번역 언어 모두 번역이 있다', () => {
  const lines = [
    ...Object.values(pilot.badges),
    ...pilot.guests.flatMap((g) => [
      ...Object.values(g.reactionLabels), ...(g.perks || []).map((p) => p.label), g.voicePrompt, g.voiceSkip,
      g.apologyPrompt, g.apologySkip, g.perkHint, g.idCard?.title,
      ...g.rooms.flatMap((r) => [r.reason, r.status, r.note])
    ]),
    ...Object.values(uiMod.PROP_ACTIONS), '단골 카드 확인하기',
    ...Object.values(uiMod.VOICE_STATUS),
    pilot.complete.title, pilot.complete.methodVoice, pilot.complete.methodKey,
    '기본 근무', '러시아워', '근무 시작', '러시아워로 도전', '기본 근무로 돌아가기', '자막 켜기', '자막 끄기', '소리 켜기', '소리 끄기',
    '말하기 시작', '말하기 마침', '마이크 여는 중', '인식하는 중', '확인', '객실 배정', '여권을 먼저 확인해 주세요', '단골 카드를 먼저 확인해 주세요',
    '802호 안내를 직접 말씀해 주세요', '배정한 901호로 다시 말씀해 주세요', '손님 2 / 3', '근무 시간 1분 5초', '김준호 님 응대를 마쳤어요',
    '해외영업과 무역 실사 VR도 체험하기', '보고 듣고 직접 말하며 손님 세 분을 맞이해 보세요'
  ].filter(Boolean);
  for (const lang of HINT_LANGS) {
    for (const ko of lines) {
      const out = i18n.tr(lang, ko);
      assert.notEqual(out, ko, `${lang} 번역 없음: ${ko}`);
      assert.equal(/[가-힣]/.test(out), false, `${lang} 번역에 한국어가 남음: ${out}`);
    }
    assert.equal(i18n.tr('ko', '러시아워'), '러시아워');
  }
  // Every screen dictionary carries the same Korean keys in all five translation languages.
  const textKeys = Object.keys(i18n.TEXT_I18N.mn).sort();
  for (const lang of HINT_LANGS) assert.deepEqual(Object.keys(i18n.TEXT_I18N[lang]).sort(), textKeys, `${lang} 화면 사전 키`);
  assert.equal(i18n.tr('en', '802호 안내를 직접 말씀해 주세요'), 'Tell the guest about room 802 yourself');
  assert.equal(i18n.tr('en', '김준호 님 응대를 마쳤어요'), 'You finished helping Kim Junho');
  assert.equal(i18n.formatDuration('vi', 65), '1 phút 5 giây');
  assert.equal(i18n.tr('zh', '802호 안내를 직접 말씀해 주세요'), '请亲口向客人介绍802号房');
  assert.equal(i18n.tr('uz', '배정한 901호로 다시 말씀해 주세요'), 'Ajratilgan 901-xonani qayta ayting');
  assert.equal(i18n.tr('zh', '김준호 님 응대를 마쳤어요'), '已完成对Kim Junho的接待');
  assert.equal(i18n.tr('uz', '한서진 님 응대를 마쳤어요'), 'Han Seojin uchun xizmat yakunlandi');
  assert.equal(i18n.tr('zh', '손님 2 / 3'), '客人 2 / 3');
  assert.equal(i18n.tr('uz', '근무 시간 1분 5초'), 'Smena vaqti 1 daqiqa 5 soniya');
  assert.equal(i18n.formatDuration('zh', 65), '1分5秒');
  assert.equal(i18n.formatDuration('zh', 40), '40秒');
  assert.equal(i18n.formatDuration('uz', 120), '2 daqiqa 0 soniya');
  assert.equal(i18n.personName('zh', 'g1', '김준호'), 'Kim Junho');
  assert.equal(i18n.personName('uz', 'g3', '한서진'), 'Han Seojin');
  assert.equal(i18n.roomText('zh', '901', true), '901号房 升级');
  assert.equal(i18n.roomText('uz', '802', false), '802-xona');
  for (const g of pilot.guests) for (const lang of HINT_LANGS) assert.ok(i18n.tipTranslation(lang, g.id), `${g.id} ${lang} 현장 표현 해설`);
  for (const id of ['g1', 'g3']) assert.match(i18n.tipTranslation('zh', id), /\d{3,4}号房/, `${id} 중국어 현장 표현에 객실 번호`);
  for (const id of ['g1', 'g3']) assert.match(i18n.tipTranslation('uz', id), /\d{3,4}-xona/, `${id} 우즈베크어 현장 표현에 객실 번호`);
});

test('다국어 힌트: 말하기 도우미는 ko에서 숨고, 모국어에서는 안내와 예시 한국어 한 줄을 보여 준다', () => {
  const g1 = walkTo('g1_voice').snapshot();
  assert.equal(i18n.voiceHintView('ko', g1, pilot), null);
  const en = i18n.voiceHintView('en', g1, pilot);
  assert.equal(en.label, 'Try saying in Korean');
  assert.equal(en.example, `예시 한국어: ${guestById.g1.tip}`);
  assert.ok(en.guide && en.exampleTr);
  const apology = i18n.voiceHintView('vi', walkTo('g2_apology').snapshot(), pilot);
  assert.ok(apology.example.includes('죄송합니다') && !apology.example.includes('704') && !apology.example.includes('901'));
  assert.equal(walkTo('g2_apology').submitVoice(apology.example.slice(i18n.EXAMPLE_PREFIX.length)).ok, true, '사과 예시가 사과 판정을 통과한다');
  // Park Taejun room handover shows the actual assigned room (704 or 901), not the generic apology.
  const st901 = walkTo('g2_voice');
  const h901 = i18n.voiceHintView('en', st901.snapshot(), pilot);
  assert.ok(h901.example.includes('901') && h901.exampleTr.includes('901'));
  assert.equal(st901.submitVoice(h901.example.slice(i18n.EXAMPLE_PREFIX.length)).ok, true);
  const st704 = walkTo('g2_pms');
  st704.triggerProp('pms');
  st704.selectRoom('704');
  st704.triggerProp('encoder');
  const h704 = i18n.voiceHintView('en', st704.snapshot(), pilot);
  assert.ok(h704.example.includes('704') && !h704.example.includes('901') && h704.exampleTr.includes('704'));
  assert.equal(st704.submitVoice(h704.example.slice(i18n.EXAMPLE_PREFIX.length)).ok, true);
  assert.equal(i18n.COMMON_I18N.en.micBusy, 'Recognizing');
  assert.equal(i18n.voiceHintView('mn', walkTo('g1_pms').snapshot(), pilot), null, '말할 차례가 아니면 없다');
  // Chinese and Uzbek get the same helper, in their own words, with the same Korean line.
  for (const lang of NEW_LANGS) {
    const v = i18n.voiceHintView(lang, g1, pilot);
    assert.equal(v.label, i18n.COMMON_I18N[lang].speakHintLabel);
    assert.equal(v.example, `예시 한국어: ${guestById.g1.tip}`);
    assert.ok(v.guide && v.exampleTr && !/[가-힣]/.test(v.guide + v.exampleTr), `${lang} 도우미`);
    const a = i18n.voiceHintView(lang, walkTo('g2_apology').snapshot(), pilot);
    assert.ok(a.example.includes('죄송합니다') && a.guide && a.exampleTr, `${lang} 사과 도우미`);
    const fresh901 = walkTo('g2_voice');
    const v901 = i18n.voiceHintView(lang, fresh901.snapshot(), pilot);
    assert.ok(v901.example.includes('901') && v901.exampleTr.includes('901'), `${lang} 901호 예시`);
    assert.equal(fresh901.submitVoice(v901.example.slice(i18n.EXAMPLE_PREFIX.length)).ok, true, `${lang} 901호 예시 한국어가 통과`);
    const fresh704 = walkTo('g2_pms');
    fresh704.triggerProp('pms');
    fresh704.selectRoom('704');
    fresh704.triggerProp('encoder');
    const v704 = i18n.voiceHintView(lang, fresh704.snapshot(), pilot);
    assert.ok(v704.exampleTr.includes('704') && !v704.exampleTr.includes('901'), `${lang} 704호 예시`);
  }
  // The example line really passes the shift's own speech check.
  const st = walkTo('g1_voice');
  assert.equal(st.submitVoice(guestById.g1.tip).ok, true, '예시 한국어로 말하면 응대가 이어진다');
  const g3 = walkTo('g3_voice');
  assert.equal(g3.submitVoice(guestById.g3.tip).ok, true);
  // D5: room button aria-label translates in foreign languages.
  const appSrc = code('src/app.mjs');
  assert.match(appSrc, /b\.setAttribute\('aria-label', ui\.lang === 'ko' \? view\.roomLabel\(r\) : \[r\.no, T\(r\.status\), T\(r\.note\)\]\.filter\(Boolean\)\.join\(' '\)\);/);
});

test('다국어 힌트와 기록 카드: 새 모듈 문구에 금지 표현, 가운뎃점, 줄표, 기술 용어, 기기 음성이 없다', () => {
  const blobs = [
    i18n.allTranslatedText().join('\n'),
    allLiterals(code('src/i18n_hints.mjs')).join('\n'),
    allLiterals(code('src/record_card.mjs')).join('\n'),
    allLiterals(code('src/app.mjs')).join('\n')
  ];
  for (const blob of blobs) for (const bad of BANNED_ALL) assert.equal(blob.includes(bad), false, `금지 표현: ${bad}`);
  const translated = i18n.allTranslatedText().join('\n').toLowerCase();
  for (const bad of BANNED_ZH_UZ) assert.equal(translated.includes(bad), false, `중국어·우즈베크어 금지 표현: ${bad}`);
  assert.equal(/'/.test(allLiterals(code('src/i18n_hints.mjs')).filter((l) => l.startsWith("'")).map((l) => l.slice(1, -1)).join('')), false, '우즈베크어 끊김표는 따옴표가 아닌 ʻ, ʼ');
  for (const rel of ['src/i18n_hints.mjs', 'src/record_card.mjs']) assert.equal(DEVICE_VOICE.test(read(rel)), false, rel);
  assert.equal(/\bfetch\(|XMLHttpRequest|sendBeacon/.test(code('src/record_card.mjs')), false, '기록 카드는 네트워크로 보내지 않는다');
  for (const [, spec] of (read('src/record_card.mjs') + read('src/i18n_hints.mjs')).matchAll(/from '(\.\.\/[^']+)'/g)) assert.ok(spec.startsWith('../../path-vr-shared/'), `공용 엔진 말고는 폴더 밖 모듈을 불러오지 않는다: ${spec}`);
});

function completedView(mode = 'standard') {
  const st = shift({ mode });
  for (const p of ROUTE_ORDER) { ROUTE[p](st); st.tick(3); }
  return uiMod.debriefView(st.buildDebrief(), pilot);
}

test('기록 카드 모델: 1080x1350, 일터 이름, 날짜, 근무 모드, 소요 시간, 배지, 세 건 요약, 바닥글', () => {
  const view = completedView('rush');
  const ko = card.buildRecordCardModel({ job: 'hotel', debriefView: view, lang: 'ko', dateText: '2026.12.07' });
  assert.equal(ko.width, 1080);
  assert.equal(ko.height, 1350);
  assert.equal(ko.pill, 'SYNK PATH');
  assert.equal(ko.title, '호텔 프런트 실전 체험 기록');
  assert.deepEqual(ko.meta, ['2026.12.07', '러시아워', `소요 시간 ${view.total}`]);
  assert.deepEqual(ko.badges, view.badges);
  assert.equal(ko.items.length, 3);
  assert.deepEqual(ko.items.map((i) => i.name), ['김준호 님', '박태준 님', '한서진 님']);
  assert.deepEqual(ko.items.map((i) => i.reaction), ['다급함에서 안도로', '강한 항의에서 신뢰로', '세심한 요청에서 만족으로']);
  assert.deepEqual(ko.items.map((i) => i.result), ['배정 802호', '배정 901호 업그레이드', '배정 1102호']);
  assert.match(ko.items[0].said, /^“김준호 고객님/);
  assert.deepEqual(ko.footer, ['실전 일터 체험 기록 | synk.im/path/vr/', '체험 시안 | 2027년 2월 정식 출시 예정']);
  assert.equal(ko.filename, 'synk-path-hotel-20261207.png');
  assert.deepEqual(ko.theme, { ...ko.theme, bgTop: '#0b0b0b', bgBottom: '#0a0a0a', accent: '#fed027' });
  const en = card.buildRecordCardModel({ job: 'hotel', debriefView: view, lang: 'en', dateText: '2026.12.07' });
  assert.equal(en.title, 'Hotel Front Desk Shift Record');
  assert.deepEqual(en.items.map((i) => i.name), ['Kim Junho', 'Park Taejun', 'Han Seojin']);
  assert.equal(en.items[1].result, 'Room 901 upgrade');
  assert.match(en.items[0].said, /[가-힣]/, '내가 한 한국어 문장은 그대로');
  assert.equal(en.footer[1], 'Preview | Launching February 2027');
  // Chinese and Uzbek cards: approved titles and labels, romanized names, own room wording.
  const zh = card.buildRecordCardModel({ job: 'hotel', debriefView: view, lang: 'zh', dateText: '2026.12.07' });
  assert.equal(zh.title, '酒店前台实景体验记录');
  assert.deepEqual(zh.items.map((i) => i.name), ['Kim Junho', 'Park Taejun', 'Han Seojin']);
  assert.deepEqual(zh.items.map((i) => i.result), ['分配 802号房', '分配 901号房 升级', '分配 1102号房']);
  assert.deepEqual(zh.items.map((i) => i.reaction), ['从着急到安心', '从强烈不满到信任', '从细致要求到满意']);
  assert.deepEqual(zh.meta, ['2026.12.07', '高峰时段', `用时 ${i18n.durationText('zh', view.total)}`]);
  assert.deepEqual(zh.footer, ['实景职场体验记录 | synk.im/path/vr/', '体验预览 | 预计2027年2月正式上线']);
  assert.match(zh.items[0].said, /[가-힣]/, '내가 한 한국어 문장은 그대로');
  const uz = card.buildRecordCardModel({ job: 'hotel', debriefView: view, lang: 'uz', dateText: '2026.12.07' });
  assert.equal(uz.title, 'Mehmonxona amaliy tajriba yozuvi');
  assert.deepEqual(uz.items.map((i) => i.result), ['802-xona', '901-xona yuqori toifa', '1102-xona']);
  assert.deepEqual(uz.footer, ['Amaliy ish tajribasi yozuvi | synk.im/path/vr/', 'Sinov versiyasi | 2027-yil fevralda rasmiy ochiladi']);
  assert.equal(uz.meta[2], `Vaqt ${i18n.durationText('uz', view.total)}`);
  assert.equal(card.buildRecordCardModel({ job: 'trade', debriefView: view, lang: 'zh', dateText: '2026.12.07' }).title, '海外贸易实景体验记录');
  assert.equal(card.buildRecordCardModel({ job: 'trade', debriefView: view, lang: 'uz', dateText: '2026.12.07' }).title, 'Eksport savdo amaliy tajriba yozuvi');
  assert.deepEqual(Object.keys(card.CARD_LABELS), i18n.LANGS);
  for (const job of ['hotel', 'trade']) assert.deepEqual(Object.keys(card.CARD_TITLES[job]), i18n.LANGS, job);
  for (const lang of i18n.LANGS) {
    const m = card.buildRecordCardModel({ job: 'hotel', debriefView: view, lang, dateText: '2026.12.07' });
    const text = card.modelText(m).join('\n');
    for (const bad of BANNED_ALL) assert.equal(text.includes(bad), false, `${lang} 금지 표현 ${bad}`);
    for (const item of m.items) assert.ok([...item.said].length <= card.SAID_MAX + 2, '말줄임');
  }
  // Long speech is cut with an ellipsis.
  const long = { ...view, guests: view.guests.map((g) => ({ ...g, spoken: ['가'.repeat(120)] })) };
  const cut = card.buildRecordCardModel({ job: 'hotel', debriefView: long, lang: 'ko', dateText: '2026.12.07' });
  assert.ok(cut.items[0].said.endsWith('…'));
  // Without the mic the line shows how it was handled.
  const st = shift();
  for (const p of ROUTE_ORDER) {
    if (p === 'g1_happy' || p === 'g2_happy' || p === 'g3_happy') st.skipVoice();
    else if (p === 'g2_pms') { st.skipVoice(); st.triggerProp('pms'); } else ROUTE[p](st);
  }
  const quiet = card.buildRecordCardModel({ job: 'hotel', debriefView: uiMod.debriefView(st.buildDebrief(), pilot), lang: 'en', dateText: '2026.12.07' });
  assert.equal(quiet.items[0].said, 'Handed over');
  assert.equal(card.formatCardDate(new Date(2027, 1, 3)), '2027.02.03');
});

function fakeCanvasDoc() {
  const calls = [];
  const ctx = new Proxy({
    font: '16px x',
    measureText(s) { const px = Number(/(\d+)px/.exec(this.font)?.[1] || 16); return { width: [...String(s)].length * px * 0.55 }; },
    fillText(text, x, y, maxWidth) { calls.push({ text, x, y, maxWidth, align: this.textAlign }); },
    createLinearGradient() { return { addColorStop() {} }; }
  }, { get: (t, k) => (k in t ? t[k] : () => {}), set: (t, k, v) => { t[k] = v; return true; } });
  const anchors = [];
  const doc = {
    fonts: { ready: Promise.resolve() },
    body: { append(a) { anchors.push(a); } },
    createElement(tag) {
      if (tag === 'canvas') return { width: 0, height: 0, getContext: () => ctx, toBlob: (cb, type) => cb({ type, size: 1 }) };
      return { tag, style: {}, clicked: 0, click() { this.clicked += 1; }, remove() {} };
    }
  };
  return { doc, calls, anchors };
}

test('기록 카드 그리기: 모든 글은 최대 폭을 지켜 캔버스 밖으로 넘치지 않는다', () => {
  const view = completedView('rush');
  for (const lang of i18n.LANGS) {
    const { doc, calls } = fakeCanvasDoc();
    const canvas = card.renderRecordCardCanvas(card.buildRecordCardModel({ job: 'hotel', debriefView: view, lang, dateText: '2026.12.07' }), doc);
    assert.equal(canvas.width, 1080);
    assert.equal(canvas.height, 1350);
    assert.ok(calls.length >= 12, '글을 그렸다');
    for (const c of calls) {
      assert.ok(Number.isFinite(c.maxWidth) && c.maxWidth > 0, `최대 폭 없음: ${c.text}`);
      const left = c.align === 'center' ? c.x - c.maxWidth / 2 : c.x;
      assert.ok(left >= 0 && left + c.maxWidth <= 1080, `가로 넘침: ${c.text}`);
      assert.ok(c.y > 0 && c.y < 1350, `세로 넘침: ${c.text}`);
    }
    const texts = calls.map((c) => c.text);
    assert.ok(texts.includes('SYNK PATH'));
    assert.ok(texts.some((t) => t.includes('synk.im/path/vr/')));
  }
  const { doc } = fakeCanvasDoc();
  const ctx = doc.createElement('canvas').getContext('2d');
  ctx.font = '26px x';
  const lines = card.wrapLines(ctx, '가'.repeat(200), 400, 2);
  assert.equal(lines.length, 2);
  assert.ok(lines[1].endsWith('…'));
});

test('기록 카드 저장: 글꼴을 기다린 뒤 PNG를 synk-path-hotel-YYYYMMDD.png로 내려받고 주소를 정리한다', async () => {
  const { doc, anchors } = fakeCanvasDoc();
  const urls = { made: 0, revoked: [] };
  const urlApi = { createObjectURL: (b) => { urls.made += 1; assert.equal(b.type, 'image/png'); return 'blob:x'; }, revokeObjectURL: (u) => urls.revoked.push(u) };
  const model = card.buildRecordCardModel({ job: 'hotel', debriefView: completedView(), lang: 'mn', dateText: '2026.12.07' });
  const res = await card.downloadRecordCard(model, model.filename, { doc, urlApi });
  assert.deepEqual(res, { ok: true, filename: 'synk-path-hotel-20261207.png' });
  assert.equal(anchors[0].download, 'synk-path-hotel-20261207.png');
  assert.equal(anchors[0].href, 'blob:x');
  assert.equal(anchors[0].clicked, 1);
  await new Promise((r) => setTimeout(r, 1600));
  assert.deepEqual(urls.revoked, ['blob:x']);
  const src = code('src/record_card.mjs');
  assert.match(src, /await doc\.fonts\?\.ready/);
  // Chinese and Uzbek cards also come out as one PNG each, drawn with a Simplified Chinese font fallback.
  for (const lang of NEW_LANGS) {
    const fake = fakeCanvasDoc();
    const m = card.buildRecordCardModel({ job: 'hotel', debriefView: completedView(), lang, dateText: '2026.12.07' });
    const r = await card.downloadRecordCard(m, m.filename, { doc: fake.doc, urlApi: { createObjectURL: (b) => { assert.equal(b.type, 'image/png'); return 'blob:y'; }, revokeObjectURL() {} } });
    assert.deepEqual(r, { ok: true, filename: 'synk-path-hotel-20261207.png' }, lang);
    const drawn = fake.calls.map((c) => c.text).join(' ').replace(/\s+/g, '');
    assert.ok(drawn.includes(m.title.replace(/\s+/g, '')), `${lang} 제목을 그렸다(줄바꿈 포함)`);
  }
  for (const name of ['FONT', 'LATIN']) {
    const line = new RegExp(`const ${name} = '([^']+)'`).exec(src)[1];
    for (const fam of ['"Noto Sans SC"', '"Microsoft YaHei"', '"PingFang SC"']) assert.ok(line.includes(fam), `${name} ${fam}`);
  }
});

test('화면 틀: 언어 선택기, 직무 탭 6종, OG 메타, 2단 자막, 말하기 도우미, 체험 기록 저장 및 공유 단추', () => {
  const html = read('index.html');
  assert.match(html, /property="og:image" content="https:\/\/synk\.im\/path\/vr\/assets\/og\/og-hotel\.png"/);
  assert.match(html, /href="style\.css\?v=\d+"/);
  assert.match(html, /src="src\/app\.mjs\?v=\d+"/);
  const top = html.slice(html.indexOf('<div class="top-controls">'), html.indexOf('role="toolbar"'));
  assert.match(top, /<div id="lang-switch" class="lang-switch" role="group" aria-label="언어 선택">/);
  for (const [code, label] of [['ko', 'KO'], ['mn', 'MN'], ['en', 'EN'], ['vi', 'VI'], ['zh', 'ZH'], ['uz', 'UZ']]) {
    assert.match(top, new RegExp(`data-lang="${code}" aria-pressed="(true|false)"[^>]*>${label}</button>`));
  }
  assert.equal((top.match(/class="lang-opt"/g) || []).length, 6, '언어 단추 6개');
  assert.match(top, /data-lang="zh" aria-pressed="false" lang="zh-Hans">ZH<\/button>/);
  assert.match(top, /data-lang="uz" aria-pressed="false" lang="uz">UZ<\/button>/);
  // One cache token per module across the page and every importer (the publish cache check warns on mixes).
  assert.match(html, /src="src\/app\.mjs\?v=6"/);
  const appImports = code('src/app.mjs');
  assert.match(appImports, /from '\.\/i18n_hints\.mjs\?v=5';/);
  assert.match(appImports, /from '\.\/record_card\.mjs\?v=4';/);
  assert.match(code('src/record_card.mjs'), /from '\.\/i18n_hints\.mjs\?v=5';/);
  for (const rel of ['src/app.mjs', 'src/record_card.mjs']) {
    for (const mod of ['i18n_hints', 'record_card']) {
      const tokens = new Set([...read(rel).matchAll(new RegExp(`'\\./${mod}\\.mjs(\\?v=\\d+)?'`, 'g'))].map((m) => m[1] || ''));
      assert.ok(tokens.size <= 1, `${rel}에서 ${mod} 토큰이 섞임`);
    }
  }
  assert.match(appImports, /document\.documentElement\.lang = htmlLang\(L\);/, '중국어는 zh-Hans로 간체 글꼴');
  const nav = /<nav class="job-switch" aria-label="직무 선택">([\s\S]*?)<\/nav>/.exec(html)[1];
  assert.match(nav, /<a class="job-tab" href="\/path\/vr\/" data-job="hub">일터 로비<\/a>/);
  assert.match(nav, /<a class="job-tab" href="\/path\/medical\/" data-job="medical">의료 코디네이터<\/a>/);
  assert.match(nav, /<a class="job-tab" href="\/path\/kbeauty\/" data-job="kbeauty">K-뷰티 어드바이저<\/a>/);
  assert.match(nav, /<a class="job-tab" href="\/path\/cafe\/" data-job="cafe">카페 바리스타<\/a>/);
  assert.match(nav, /<a class="job-tab" href="\/path\/startup\/" data-job="startup">IT 스타트업 오피스<\/a>/);
  assert.match(nav, /<a class="job-tab" href="\/path\/airport\/" data-job="airport">인천공항 체크인<\/a>/);
  assert.equal((nav.match(/class="job-tab/g) || []).length, 8);
  assert.ok(html.indexOf('id="voice-hint-box"') > html.indexOf('id="voice-prompt"'), '도우미는 프롬프트 바로 아래');
  assert.match(html, /<div id="voice-hint-box" class="voice-hint-box hidden"/);
  const actions = html.slice(html.indexOf('class="done-actions"'), html.indexOf('</div>', html.indexOf('class="done-actions"')));
  assert.match(actions, /<button id="btn-save-record" class="btn-ghost" type="button">체험 기록 저장<\/button>/);
  assert.match(actions, /<button id="btn-share-record" class="btn-ghost btn-share" type="button">/);
  assert.equal(typeof card.shareRecordCard, 'function');
  assert.match(code('src/app.mjs'), /if \(ui\.sharing \|\| !ui\.recordView\)/, 'C2: 중복 공유 잠금');
  assert.equal(i18n.COMMON_I18N.ko.recordShared, '체험 기록 카드를 공유했습니다', 'C4: 합쇼체 통일');
  assert.equal(i18n.COMMON_I18N.ko.recordSavedCopied, '카드를 저장하고 링크를 복사했습니다', 'C4: 합쇼체 통일');
  assert.match(html, /<a id="btn-other-jobs" class="job-switch-link" href="\/path\/vr\/">다른 일터 체험 보러 가기<\/a>/);
  const css = read('style.css');
  assert.match(css, /\.caption \.cap-tr \{[^}]*color: #fed027;[^}]*font-size: 0\.9em;/);
  assert.match(css, /\.job-switch \{[^}]*flex-wrap: wrap;/, '좁은 화면에서 탭이 줄을 바꾼다');
  const app = code('src/app.mjs');
  assert.match(app, /history\.replaceState\(/);
  assert.match(app, /withLang\(a\.dataset\.href, L\)/);
  assert.match(app, /if \(L !== 'ko' && !ui\.captions && !ui\.captionsChosen\) setCaptions\(true, \{ auto: true \}\);/, '직접 끈 자막은 다시 켜지 않는다');
  assert.match(app, /make\('span', 'cap-ko'\)/);
  assert.match(app, /make\('span', 'cap-tr'\)/);
  assert.match(app, /make\('p', 'case-tip-tr', meaning\)/);
  assert.match(app, /buildRecordCardModel\(\{ job: app\.job\.key,/);
  assert.match(app, /key: 'hotel',/);
  // Language buttons stay readable: pressed and idle text over the darkest and a white frame of film.
  const lin = (c) => { const v = c / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  const lum = ([r, g, b]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const blend = (fg, a, bg) => fg.map((v, i) => v * a + bg[i] * (1 - a));
  for (const film of [[255, 255, 255], [0, 0, 0]]) {
    const bgA = Number(/\.lang-switch \{[^}]*background: rgba\(11, 11, 11, ([\d.]+)\)/.exec(css)[1]);
    const base = blend([11, 11, 11], bgA, film);
    assert.ok(ratio([0xd9, 0xcf, 0xbf], base) >= 4.5, '언어 단추 글자');
    assert.ok(ratio([0xf3, 0xdc, 0xa6], blend([232, 198, 128], 0.2, base)) >= 4.5, '고른 언어 단추 글자');
  }
});

test('좁은 휴대폰(360~375px): 언어 6칸은 자막과 소리 단추 아래 둘째 줄로 내려가 진행 점과 겹치지 않는다', () => {
  const css = read('style.css');
  const html = read('index.html');
  const narrow = css.slice(css.lastIndexOf('@media (max-width: 720px)'));
  assert.match(narrow, /\.top-controls \{[^}]*display: grid; grid-template-columns: auto auto;/);
  assert.match(narrow, /\.top-controls \.shift-dots \{ grid-column: 1; grid-row: 1; \}/);
  assert.match(narrow, /\.top-controls \.top-toolbar \{ grid-column: 2; grid-row: 1; \}/);
  assert.match(narrow, /\.top-controls \.lang-switch \{ grid-column: 1 \/ -1; grid-row: 2; \}/);
  // 둘째 줄은 위에서 약 86px에서 끝나므로 안내와 배지 알림은 그 아래에서 시작한다
  assert.match(narrow, /\.hint \{ top: calc\(96px \+ var\(--safe-t\)\); \}/);
  assert.match(narrow, /\.badge-toast \{ top: 96px; \}/);
  assert.match(html, /href="style\.css\?v=4"/);
});
