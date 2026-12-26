// 가상 안드로이드의 크롬에서: 폰을 진짜로 기울인 것처럼 가속도 센서의 값을 바꾸고, 물이 그쪽으로 가는지 본다
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import { serve, LOOK } from './serve.mjs';

const OUT = 'out', ADB = `${process.env.ANDROID_HOME}/platform-tools/adb`, sleep = (s) => new Promise((k) => setTimeout(k, s * 1000));
const adb = (...a) => spawnSync(ADB, a, { timeout: 90000, maxBuffer: 1 << 26 }).stdout, sh = (c) => String(adb('shell', c) || '');
const log = (...a) => { const l = a.map((v) => (typeof v === 'string' ? v : JSON.stringify(v))).join(' '); console.log(l); fs.appendFileSync(`${OUT}/look.txt`, l + '\n'); };
let bad = 0; const judge = (ok, what, more = '') => { if (!ok) bad++; log(ok ? '좋음' : '탈  ', what, more); };
const shot = (n) => { const b = adb('exec-out', 'screencap', '-p'); if (b?.length > 1000) fs.writeFileSync(`${OUT}/${n}.png`, b); };
const RAD = Math.PI / 180;
/** 화면에서 본 자세(위로 세운 각도, 오른쪽을 내린 각도)를 가속도 센서의 값으로. turned는 화면이 돌아간 각도 */
function hold(up, right, turned = 0) {
  const s = [Math.cos(up * RAD) * Math.sin(right * RAD), -Math.sin(up * RAD), -Math.cos(up * RAD) * Math.cos(right * RAD)], a = turned * RAD;
  const d = [s[0] * Math.cos(a) + s[1] * Math.sin(a), -s[0] * Math.sin(a) + s[1] * Math.cos(a), s[2]];   // 화면의 쪽을 기기의 쪽으로 되돌린다
  adb('emu', 'sensor', 'set', 'acceleration', d.map((v) => (-9.81 * v).toFixed(3)).join(':'));
}
serve();
let ws, id = 0; const wait = new Map();
async function link() {
  for (let i = 0; i < 60; i++) {
    try {
      const list = await (await fetch('http://127.0.0.1:9222/json', { signal: AbortSignal.timeout(5000) })).json(), t = list.find((x) => x.type === 'page' && x.url.includes(':8123'));
      if (!t) throw 0;
      ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
      ws.onmessage = (m) => { const o = JSON.parse(m.data); wait.get(o.id)?.(o); wait.delete(o.id); }; return;
    } catch { await sleep(3); }
  }
  throw new Error('크롬에 붙지 못함');
}
const js = (code, s = 60) => new Promise((ok, no) => {
  const n = ++id, stop = setTimeout(() => { wait.delete(n); no(new Error('답이 없음')); }, s * 1000);
  wait.set(n, (o) => { clearTimeout(stop); o.result?.exceptionDetails ? no(new Error(o.result.exceptionDetails.text)) : ok(o.result?.result?.value); });
  ws.send(JSON.stringify({ id: n, method: 'Runtime.evaluate', params: { expression: code, returnByValue: true, awaitPromise: true } }));
});
const look = () => js(LOOK);
/** 기울인 뒤 몇 초 동안 물에 전해진 기울기를 보고, 가장 컸던 때의 값을 준다 */
async function lean(name, up, right, turned, key, sign) {
  hold(up, right, turned); let best = 0, last;
  for (let i = 0; i < 9; i++) { await sleep(1); last = await look(); if (Math.abs(last[key]) > Math.abs(best)) best = last[key]; if (i === 3) shot(name); }
  judge(Math.sign(best) === sign && Math.abs(best) > 0.06, name, `${key} ${best}`);
  hold(38, 0, turned); await sleep(9);
}
try {
  sh('settings put global hide_error_dialogs 1'); sh('am force-stop com.google.android.apps.nexuslauncher');   // 가상 기기의 홈 앱이 멈췄다는 창이 떠서 톡을 가로챈 적이 있다
  adb('reverse', 'tcp:8123', 'tcp:8123'); hold(38, 0); await sleep(3);
  sh(`am start -W -n com.android.chrome/com.google.android.apps.chrome.Main -a android.intent.action.VIEW -d 'http://localhost:8123/water/?%EC%88%A8=26'`); await sleep(8);
  adb('forward', 'tcp:9222', 'localabstract:chrome_devtools_remote'); await link(); log(await js('navigator.userAgent'));
  let r; for (let i = 0; i < 80; i++) { r = await look().catch((e) => ({ ready: 0, trouble: e.message })); if (r.ready || (r.trouble && r.trouble !== '답이 없음')) break; await sleep(3); }
  shot('1_열림'); log(r);
  if (!r.ready) throw new Error(`열리지 않음 ${r.trouble} ${r.err}`);
  for (let i = 0; i < 20; i++) { await sleep(3); r = await look(); if (r.events > 20) break; }   // 막 켠 가상 기기는 처음 몇 초 동안 몹시 더디다
  log(r); shot('2_처음');
  judge(r.kind === 'tilt' && r.events > 5, '묻지 않아도 기울기를 읽는다', `${r.kind} ${r.events}`);
  judge(r.home && Math.abs(r.home[1] + Math.sin(38 * RAD)) < 0.12 && Math.abs(r.home[0]) < 0.1, '처음 든 자세를 반듯한 자리로 삼는다', JSON.stringify(r.home));
  judge(r.core === 1, '러스트 셈으로 돈다'); judge(r.font === 1, '서체가 들어온다'); judge(/on 화면을 톡/.test(r.hint), '안내가 뜬다', r.hint);
  await lean('3_오른쪽을 내리면 물이 오른쪽으로', 38, 16, 0, 'rawX', 1);
  await lean('4_왼쪽을 내리면 물이 왼쪽으로', 38, -16, 0, 'rawX', -1);
  await lean('5_세우면 물이 아래로', 56, 0, 0, 'rawY', -1);
  await lean('6_눕히면 물이 위로', 20, 0, 0, 'rawY', 1);
  for (let i = 0; i < 4 && /Not Responding/i.test(sh('dumpsys window | grep mCurrentFocus')); i++) { log('참고 다른 앱이 멈췄다는 창을 닫는다'); sh('input tap 280 800'); await sleep(4); }
  sh('input tap 360 1000'); await sleep(6); r = await look(); log(r); shot('7_톡');
  judge(r.sound === 'on' && r.audio === 'running' && r.heard === 1, '톡 누르면 소리가 켜진다', `${r.audio} ${r.heard}`);
  const kept = r.clock; await sleep(4); r = await look(); judge(r.clock > kept, '소리의 시계가 간다', `${kept} ${r.clock}`);
  sh('settings put system accelerometer_rotation 0'); 
  for (const [turn, angle] of [[1, 90], [3, 270]]) {
    hold(38, 0, angle); sh(`settings put system user_rotation ${turn}`); await sleep(12); r = await look(); log(r);
    judge(r.turn === angle, `화면이 ${angle}도 돌아간다`, String(r.turn));
    await lean(`8_눕힘${angle}에서 오른쪽을 내리면 물이 오른쪽으로`, 38, 16, angle, 'rawX', 1);
    await lean(`9_눕힘${angle}에서 세우면 물이 아래로`, 56, 0, angle, 'rawY', -1);
  }
  hold(38, 0); sh('settings put system user_rotation 0'); await sleep(8);
  await js(`localStorage.removeItem('synk.calm.stones');__물.stones.days.length=0;__물.arrange();__물.begin()`); hold(56, 0);                      // 네 쪽과 눕힘을 재는 동안 물이 혼자 끝까지 다녀간다. 그때 놓인 돌을 비우고 처음부터 다시 열어 숨을 잰다
  for (let i = 0; i < 90; i++) { r = await look(); if (r.step !== 'hold') break; await sleep(1); }
  hold(38, 0);
  for (let i = 0; i < 120; i++) { r = await look(); if (['whole', 'breath'].includes(r.step)) break; await sleep(1); }
  log(r); shot('10_온전'); judge(['whole', 'breath'].includes(r.step), '가만히 두면 달이 온전해진다', `${r.step} ${r.stir}`);
  for (let i = 0; i < 60 && r.step !== 'breath'; i++) { await sleep(0.5); r = await look(); }
  judge(r.step === 'breath' && /숨을 들이쉬며/.test(r.words), '숨을 권한다', r.words); shot('11_숨');
  // 몸 쪽으로 기울였다 되돌리는 손. 처음 두 숨은 제 빠르기로, 그다음은 물이 돌아서면 따라 돌아선다. 가상 기기는 제 시간의 3분의 1로 느리게 가기도 해서 화면 속 시간(t)으로 잰다
  let dark = 1, said = new Set(), most = 0, taken = false, up = true, at = r.t; const from = Date.now(); hold(52, 0);
  while (Date.now() - from < 420000) {
    await sleep(0.3); r = await look(); if (r.step !== 'breath') break;
    dark = Math.min(dark, r.light); said.add(r.words); most = Math.max(most, r.breath[1]);
    if (dark < 0.3 && !taken) { taken = true; shot('12_눈감음'); }
    const [how, , rising] = r.breath, went = r.t - at;
    if (how === 'read' ? went > 2.2 : how === 'lead' && (rising === 1) !== up && went > 0.4) { up = !up; hold(up ? 52 : 38, 0); at = r.t; }
  }
  hold(38, 0); log(r); judge(most >= 3 && r.went, '손의 숨을 읽어 함께 간다', `${most}번 ${JSON.stringify(r.went)}`); judge(r.tide === 1 && r.tides >= 3, '숨마다 물결 소리가 난다', `${r.tides}`);
  judge([...said].some((v) => /눈을 감고/.test(v)) && dark < 0.4, '세 숨 뒤에 눈을 감으라 하고 화면이 어두워진다', `빛 ${dark}`);
  const ends = new Set(); for (let i = 0; i < 150; i++) { r = await look(); ends.add(r.words); if (r.step === 'rest') break; await sleep(1); }
  await sleep(2); r = await look(); log(r); shot('13_끝'); judge(r.step === 'rest' && r.again === 1 && r.light > 0.95 && /조약돌이 놓였어요/.test(r.words), '끝에 빛이 돌아오고 오늘의 조약돌이 놓인다', r.words); judge([...ends].some((v) => /길어졌어요|다녀갔어요/.test(v)), '숨이 어땠는지 말해 준다', [...ends].join(' / '));
  judge(r.stones.length === 1 && r.stones[0][1] > 0.99 && r.kept === 1, '돌이 이 기기에 적힌다', JSON.stringify([r.stones, r.kept]));
  sh('input tap 360 1000'); await sleep(3); r = await look(); const dpr = r.size[2], top = 1000 - r.tap[1] * dpr;      // 주소창의 높이는 누른 자리와 쪽이 받은 자리의 차이로 안다
  sh(`input tap ${Math.round(r.spot[0] * dpr)} ${Math.round(r.spot[1] * dpr + top)}`); for (let i = 0; i < 8; i++) { await sleep(0.7); r = await look(); if (r.stones[0][2] > 0.8) break; }
  log(r); shot('14_돌'); judge(/^\d+월 \d+일/.test(r.words) && r.stones[0][2] > 0.5, '돌을 톡 누르면 그날의 숨을 말한다', r.words);
  await js('location.reload()').catch(() => {}); await sleep(6); for (let i = 0; i < 40; i++) { r = await look().catch(() => ({})); if (r.ready) break; await sleep(2); }
  await sleep(6); r = await look(); log(r); shot('15_다시'); judge(r.stones?.length === 1 && r.stones[0][1] > 0.99 && r.step === 'hold', '다시 열면 돌이 처음부터 놓여 있다', JSON.stringify([r.step, r.stones]));
  judge(r.floor?.[0] === 0, '바닥에 칠이 빠진 자리가 없다', JSON.stringify(r.floor));
  judge(!r.err.length, '콘솔에 탈이 없다', r.err.join(' / '));
} catch (e) { bad++; log('탈   멈춤', e.message); shot('탈'); }
log(bad ? `탈 ${bad}` : '모두 좋음'); process.exit(bad ? 1 : 0);
