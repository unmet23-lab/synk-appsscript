import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { createExpoEngine } from '../src/state_engine.mjs';
import { createExpoServer } from '../server.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const scenario = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'expo_scenario.json'), 'utf8'));

test('시나리오·글꼴·3D 자산이 모두 존재하고 금지어·가운뎃점·내부용어가 없다', () => {
  for (const c of Object.values(scenario.cast)) {
    for (const rel of Object.values(c.portraits)) {
      const p = path.join(ROOT, rel);
      assert.ok(fs.existsSync(p), `Missing portrait: ${rel}`);
      assert.ok(fs.statSync(p).size > 2000, `Empty portrait: ${rel}`);
    }
  }
  for (const rel of [
    'assets/panos/lobby_360_day.webp',
    'assets/panos/lobby_360_night.webp',
    'assets/textures/marble_top.webp',
    'assets/textures/walnut_fluted.webp',
    'assets/fonts/SUIT.woff2',
    'assets/fonts/InterTight.woff2',
    'assets/fonts/DMMono.woff2',
    'vendor/three.module.js',
    'vendor/three.core.js'
  ]) {
    assert.ok(fs.existsSync(path.join(ROOT, rel)), `Missing asset: ${rel}`);
  }

  const textBlob = JSON.stringify(scenario);
  for (const bad of ['추천', '적합', '합격', '검증', '보장', '점수', '등급', '·', '—', 'WebXR']) {
    assert.equal(textBlob.includes(bad), false, `Forbidden token found in scenario JSON: ${bad}`);
  }

  const htmlSrc = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.equal(htmlSrc.includes('WebXR'), false, 'User-facing HTML must not expose WebXR jargon');

  for (const rel of ['index.html', 'src/app.mjs', 'src/vr_scene.mjs', 'src/sfx_vr.mjs', 'src/state_engine.mjs']) {
    const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    assert.equal(/speechSynthesis|SpeechSynthesisUtterance/i.test(src), false, `Device voice forbidden in ${rel}`);
  }
});

test('박은정 지배인 오리엔테이션부터 3명 손님(701 OC->OOO 전환, 902 VC 안내, 한글 입실명) 정상 흐름', () => {
  const eng = createExpoEngine(scenario);
  assert.equal(eng.snapshot().phase, 'title');

  let s = eng.startExperience();
  assert.equal(s.phase, 'orientation');
  assert.equal(s.targetProp, 'bell');
  assert.equal(s.rooms.find((r) => r.no === '701').status, 'OC');

  const bellRes = eng.ringBell();
  assert.equal(bellRes.advanced, true);
  assert.equal(bellRes.snapshot.orientationIndex, 1);
  assert.equal(bellRes.snapshot.activeExpression, 'coach');

  s = eng.finishOrientation();
  assert.equal(s.phase, 'guest');
  assert.equal(s.guest.id, 'guest_junho');
  assert.equal(s.targetProp, 'passport');

  // Wrong prop click guides user without roomMistakes penalty
  const redirect = eng.clickProp('encoder');
  assert.equal(redirect.action, 'guide_redirect');
  assert.equal(redirect.snapshot.roomMistakes, 0);

  eng.clickProp('passport');
  s = eng.confirmPassport();
  assert.equal(s.targetProp, 'pms');

  // Wrong rooms: VD (604), OC (701), OOO (805), AND valid VC wrong tier (902)
  eng.clickProp('pms');
  assert.match(eng.selectRoom('604').reason, /청소 중/);
  assert.match(eng.selectRoom('701').reason, /투숙 중/);
  assert.match(eng.selectRoom('805').reason, /수리 중/);
  const wrongVc = eng.selectRoom('902');
  assert.equal(wrongVc.ok, false);
  assert.match(wrongVc.reason, /VIP 전용 스위트/);
  assert.equal(wrongVc.snapshot.roomMistakes, 4);

  // Correct room 802 VC -> encode -> room 802 OC with Korean name
  assert.equal(eng.selectRoom('802').ok, true);
  const enc1 = eng.clickProp('encoder');
  assert.equal(enc1.action, 'encoded');
  assert.equal(enc1.snapshot.rooms.find((r) => r.no === '802').note, '김준호 고객 입실 완료');

  // Guest 2 (Seojin EN/KO/HINT + best choice)
  s = eng.nextGuest();
  assert.equal(s.dialogue.bilingual, true);
  assert.match(s.dialogue.text, /Good afternoon/);
  assert.match(eng.setLangMode('ko').dialogue.text, /싱가포르/);
  assert.match(eng.setLangMode('hint').dialogue.text, /핵심:/);

  eng.clickProp('passport');
  eng.confirmPassport();
  eng.clickProp('pms');
  assert.equal(eng.selectRoom('902').ok, true);
  assert.equal(eng.pickChoice('complimentary_upgrade').ok, true);
  const enc2 = eng.clickProp('encoder');
  assert.equal(enc2.snapshot.rooms.find((r) => r.no === '902').note, '한서진 고객 입실 완료');

  // Guest 3 (Taejun night): 701 flips OC -> OOO upon arrival, radio flips 1004 VD -> VC
  s = eng.nextGuest();
  assert.equal(s.lighting, 'night');
  assert.equal(s.rooms.find((r) => r.no === '701').status, 'OOO');
  assert.equal(s.rooms.find((r) => r.no === '1004').status, 'VD');

  eng.clickProp('radio');
  s = eng.callHousekeepingRadio();
  assert.equal(s.rooms.find((r) => r.no === '1004').status, 'VC');

  eng.clickProp('pms');
  assert.equal(eng.selectRoom('1004').ok, true);
  assert.equal(eng.pickChoice('swift_recovery').ok, true);
  const enc3 = eng.clickProp('encoder');
  assert.equal(enc3.snapshot.activeExpression, 'relieved');

  s = eng.nextGuest();
  assert.equal(s.phase, 'summary');
  assert.equal(s.summary.guestsServed, 3);
  assert.equal(s.summary.bestChoices, 2);
  assert.equal(s.summary.roomMistakes, 4);
});

test('차선 응대 선택 시 결말 대사·표정·객실 상태가 일관되게 분기하고 객실 정정 횟수와 분리된다', () => {
  const eng = createExpoEngine(scenario);
  eng.startExperience({ skipOrientation: true });

  // Finish Guest 1 cleanly (0 roomMistakes)
  eng.clickProp('passport');
  eng.confirmPassport();
  eng.clickProp('pms');
  eng.selectRoom('802');
  eng.clickProp('encoder');

  // Guest 2: choose wait_original -> resolves immediately without issuing 902 gold key!
  eng.nextGuest();
  eng.clickProp('passport');
  eng.confirmPassport();
  eng.clickProp('pms');
  eng.selectRoom('902');
  const waitRes = eng.pickChoice('wait_original');
  assert.equal(waitRes.ok, true);
  assert.equal(waitRes.snapshot.guestResolved, true);
  assert.equal(waitRes.snapshot.activeExpression, 'neutral');
  assert.equal(waitRes.snapshot.rooms.find((r) => r.no === '902').status, 'VC');
  assert.match(eng.setLangMode('ko').dialogue.text, /604호/);

  // Guest 3: choose facility_excuse -> upset alt farewell, 0 roomMistakes preserved!
  eng.nextGuest();
  eng.clickProp('radio');
  eng.callHousekeepingRadio();
  eng.clickProp('pms');
  eng.selectRoom('1004');
  eng.pickChoice('facility_excuse');
  const enc3 = eng.clickProp('encoder');
  assert.equal(enc3.snapshot.activeExpression, 'upset');
  assert.match(enc3.snapshot.dialogue.text, /시설 인력 사정/);

  const sum = eng.nextGuest().summary;
  assert.equal(sum.bestChoices, 0);
  assert.equal(sum.roomMistakes, 0);
});

test('로컬 정적 서버가 index, 자산, favicon 204 및 경로 이탈·이웃 접두사 403을 정확히 응답한다', async () => {
  const srv = await createExpoServer(0);
  const port = srv.address().port;
  const rawGet = (reqPath) =>
    new Promise((resolve, reject) => {
      const req = http.request({ hostname: '127.0.0.1', port, path: reqPath, method: 'GET' }, (res) => {
        res.resume();
        res.on('end', () => resolve(res.statusCode));
      });
      req.on('error', reject);
      req.end();
    });

  try {
    const r1 = await fetch(`http://127.0.0.1:${port}/`);
    assert.equal(r1.status, 200);
    assert.match(await r1.text(), /2027년 2월 정식 출시 예정/);

    const rFav = await fetch(`http://127.0.0.1:${port}/favicon.ico`);
    assert.equal(rFav.status, 204);

    const rPano = await fetch(`http://127.0.0.1:${port}/assets/panos/lobby_360_day.webp`);
    assert.equal(rPano.status, 200);
    assert.equal(rPano.headers.get('content-type'), 'image/webp');

    // True raw HTTP path traversal + sibling prefix checks (CA17 & CA18)
    assert.equal(await rawGet('/../path-vr/README.md'), 403);
    assert.equal(await rawGet('/../path-vr-expo-sibling/secret.txt'), 403);
  } finally {
    await new Promise((res) => srv.close(res));
  }
});
