// 거르개가 손떨림을 얼마나 지우고, 일부러 기울일 때 얼마나 늦는지 잰다:  node 손떨림.mjs
let T = 0;
Object.defineProperty(globalThis, 'performance', { value: { now: () => T }, configurable: true });
const { Hand } = await import('../../시안/lib/hand.mjs');
const RAD = Math.PI / 180;
const el = { addEventListener() {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 390, height: 844 }) };
function play(sec, hand, rate = 60, settle = 9) {
  T = 1000;
  const h = new Hand(el, { DeviceOrientationEvent: {}, addEventListener() {}, screen: { orientation: { angle: 0 } } });
  h.settle = settle;
  const rows = []; let next = T;
  for (let i = 0; i < sec * 120; i++) {
    T = 1000 + i * 1000 / 120; const t = i / 120;
    while (next <= T) { const [b, g] = hand((next - 1000) / 1000); h.tilt({ beta: 38 + b, gamma: g, timeStamp: next }); next += 1000 / rate; }
    if (i % 2 === 0) { h.read(1 / 60); rows.push([t, hand(t), [h.rawY, h.rawX]]); }
  }
  return rows;
}
const rms = (a) => Math.sqrt(a.reduce((s, v) => s + v * v, 0) / a.length);
// 손떨림: 1.4Hz 0.25도, 3.5Hz 0.12도, 9Hz 0.10도, 느린 흔들림 0.2Hz 0.4도
const shake = (t) => [0.25 * Math.sin(t * 9.1) + 0.12 * Math.sin(t * 23) + 0.10 * Math.sin(t * 57) + 0.4 * Math.sin(t * 1.3), 0.25 * Math.sin(t * 7.7) + 0.12 * Math.cos(t * 21) + 0.10 * Math.cos(t * 55) + 0.4 * Math.cos(t * 1.1)];
const still = play(14, shake).slice(240);
console.log(`두 손으로 가만히: 폰이 떤 만큼 ${(rms(still.map((r) => r[1][1]))).toFixed(3)}도 → 물에 전한 만큼 ${(rms(still.map((r) => r[2][1])) / RAD).toFixed(3)}도`);
const desk = play(8, (t) => [0.02 * Math.sin(t * 60), 0.02 * Math.cos(t * 71)]).slice(120);
console.log(`책상 위: ${(rms(desk.map((r) => r[1][1]))).toFixed(4)}도 → ${(rms(desk.map((r) => r[2][1])) / RAD).toFixed(5)}도`);
const lag = (rows, len) => { let best = [9, 0]; for (let s = 0; s <= 24; s++) { let e = 0, n = 0; for (let i = 60; i < len - 24; i++) { const d = rows[i][1][1] * RAD - rows[i + s][2][1]; e += d * d; n++; } if (e / n < best[0]) best = [e / n, s]; } return best[1] / 60 * 1000; };
for (const [name, deg, w] of [['살며시 5도', 5, 2.3], ['보통 9도', 9, 3.5], ['빠르게 14도', 14, 6]]) { const r = play(8, (t) => [0, t < 1 ? 0 : deg * Math.sin((t - 1) * w)]); const out = r.slice(120).map((v) => v[2][1]); console.log(`${name}: 손보다 ${lag(r, r.length).toFixed(0)}밀리초 늦고, 크기는 ${(Math.max(...out) / RAD / deg * 100).toFixed(0)}%(38도로 들면 79%가 제값)`); }
// 확 기울였을 때: 60ms에 걸쳐 12도. 반쯤 따라오는 데 걸리는 시간
const step = play(3, (t) => [0, 12 * Math.min(1, Math.max(0, (t - 1.5) / 0.06))]); const half = step.find((r) => r[0] > 1.5 && r[2][1] > 6 * RAD); console.log(`확 12도: 손이 반쯤 간 때부터 ${((half[0] - 1.53) * 1000).toFixed(0)}밀리초 뒤에 물도 반쯤`);
const lie = play(20, (t) => [t > 2 ? 18 * Math.min(1, (t - 2) / 1) : 0, 0]); for (const t of [4, 8, 12, 18]) { const r = lie.find((v) => v[0] >= t); console.log(`18도 눕혀 가만히 든 뒤 ${t - 3}초: 물에 남은 기울기 ${(r[2][0] / RAD).toFixed(1)}도`); }
// 폰을 눕히는 도중에 화면 각이 바뀌어도, 지나가던 한 장이 아니라 멈춘 자세를 새 자리로 삼아야 한다
const view = { DeviceOrientationEvent: {}, addEventListener() {}, screen: { orientation: { angle: 0 } } }, turned = new Hand(el, view); T = 1000;
const one = (b, g) => { T += 1000 / 60; turned.tilt({ beta: b, gamma: g, timeStamp: T }); turned.read(1 / 60); };
for (let i = 0; i < 120; i++) one(40, 0);
view.screen.orientation.angle = 90;
for (let i = 0; i < 60; i++) one(0, -40 + 25 * Math.max(0, 1 - i / 5));
const rest = Math.hypot(turned.rawX, turned.rawY) / RAD; console.log(`25도 남기고 화면이 돌아간 뒤 1초: 물에 남은 기울기 ${rest.toFixed(1)}도(6도 안쪽이어야 한다) ${rest < 6 ? '좋음' : '탈'}`);
// 움직일 때만 신호를 주는 기기: 든 채로 「처음부터」를 누르고 3.5초 뒤에 10도 기울이면, 열 번 온 신호만으로도 알아들어야 한다
const quiet = new Hand(el, { DeviceOrientationEvent: {}, addEventListener() {}, screen: { orientation: { angle: 0 } } }); T = 1000;
const wait = (n) => { for (let i = 0; i < n; i++) { T += 1000 / 60; quiet.read(1 / 60); } }, send = (b) => { quiet.tilt({ beta: b, gamma: 0, timeStamp: T }); wait(1); };
for (let i = 0; i < 30; i++) send(35 + i % 2 * 0.2);
send(47); quiet.rest(); wait(210); const before = Math.hypot(quiet.rawX, quiet.rawY) / RAD;
for (let i = 1; i <= 10; i++) send(47 + i);
wait(20); const after = Math.hypot(quiet.rawX, quiet.rawY) / RAD;
console.log(`신호가 뜸한 기기에서 처음부터: 가만히 ${before.toFixed(1)}도, 10도 기울인 뒤 ${after.toFixed(1)}도(1도 안쪽에서 7도 넘게 바뀌어야 한다) ${before < 1 && after > 7 ? '좋음' : '탈'}`);
