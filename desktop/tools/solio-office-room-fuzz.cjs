'use strict';
// 3D 사무실의 친구들이 몸짓 끝에 멈추거나, 봇의 상태와 다른 모습에 머물거나, 모습이 바뀌는 사이에 비치는지를 상태를 아무 순서로나 바꿔 가며 잰다(2026-12-20).
// 정해진 순서만 누르는 앱 창 시험(solio-office-room-browser-qa.cjs)이 놓친 멈춤과 깜빡임을 이 방법이 찾았다. 친구의 영상이나 몸짓이 바뀌는 차례를 고치면 함께 돌린다.
// 쓰기: node desktop/tools/solio-office-room-fuzz.cjs [창 수 4] [창마다 판 6] [처음 씨앗 0] [초당 장 60]   한 판은 10초에서 40초이고 자료는 모두 지어낸 것이다.
// 느린 PC는 초당 장을 2나 5로 낮춰 흉내 낸다. 창은 넷까지만 띄운다. 영상이 너무 많으면 브라우저가 일부를 풀지 못해 앱과 상관없이 멈춘다.
const fs = require('node:fs'), path = require('node:path');
const desk = path.join(__dirname, '..');
const [winsN = 4, rounds = 6, seed0 = 0, fps = 60] = process.argv.slice(2).filter(x => /^\d+$/.test(x)).map(Number), wins = Math.min(4, winsN);

if (!process.versions.electron) {
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  const run = require('node:child_process').spawnSync(require('electron'), [__filename, wins, rounds, seed0, fps].map(String), { env, stdio: 'inherit', windowsHide: true, timeout: 60000 + rounds * 45000 });
  process.exit(run.status ?? 1);
}

const PAGE = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><link rel="stylesheet" href="/renderer/solio-office.css">
<style>html,body{margin:0;height:100%}#host{position:relative;width:1400px;height:820px}#host .or-stage{position:absolute;inset:0;overflow:hidden}</style></head>
<body><div id="portal-entry"><div class="room-more"><div class="of" id="host"></div></div></div><script type="module">
import { createOfficeRoom, CHARS, poseOf } from '/renderer/solio-office-room3d.mjs';
import { BOT_ORDER, PAL, BOTS } from '/renderer/solio-office-model.mjs';
const wait = ms => new Promise(r => setTimeout(r, ms)), host = document.getElementById('host');
const btn = (c, cls, fill) => { const b = document.createElement('button'); b.dataset.c = c; b.className = cls; fill(b); return b; };
window.play = async (rounds, seed) => {
  let x = 104729 * (seed + 1);
  const rnd = () => (x = x * 48271 % 2147483647) / 2147483647, pick = a => a[Math.floor(rnd() * a.length)], out = [];
  for (let k = 0; k < rounds; k++) {
    const room = createOfficeRoom(document, { btn }), cur = {}, steps = [], t0 = performance.now(), past = () => Math.round(performance.now() - t0);
    for (const b of BOT_ORDER) cur[b] = [pick(['work', 'check', 'done', 'rest']), 0];
    let sel = 'guest';
    const draw = () => room.render({ sel, listed: Object.values(cur).reduce((a, v) => a + v[1], 0), rows: BOT_ORDER.map(b => ({ bot: b, state: cur[b][0], n: cur[b][1], sel: b === sel, word: '', nick: PAL[b].nick, name: BOTS[b].name, lv: 1, say: '' })) }, { flat: false });
    host.append(room.el); draw();
    // 친구마다 겹친 영상들의 진하기를 합친 값. 바탕 그림에는 친구가 없어서 1보다 작으면 그만큼 비친다
    const thin = {}; let early = null;
    const look = setInterval(() => {
      for (const c of CHARS) {
        const vs = [...room.el.querySelectorAll('.or-who[data-c="' + c + '"] video')], cover = 1 - vs.reduce((a, v) => a * (1 - getComputedStyle(v).opacity), 1);
        if (vs.length && cover < (thin[c]?.[0] ?? .9)) thin[c] = [cover, past()];
        // 솔리오는 일하며 옆으로 구른다. 앞의 영상 위로 다 스며들기 전에 구르면 공이 둘로 보인다
        const up = vs.at(-1);
        if (c === 'solio' && vs.length > 1 && up.dataset.clip === 'work' && !up.paused && getComputedStyle(up).opacity < 1) early ??= past();
      }
    }, 10);
    steps.push('0 ' + BOT_ORDER.map(b => b + '=' + cur[b][0]).join(' '));
    while (past() < 7000) {
      await wait(rnd() * 900);
      if (rnd() < .15) { sel = pick(BOT_ORDER); steps.push(past() + ' 고름 ' + sel); room.near(); }
      else { const b = pick(BOT_ORDER), s = pick(['work', 'check', 'done', 'rest']); cur[b] = [s, s === 'check' ? 1 + Math.floor(rnd() * 3) : 0]; steps.push(past() + ' ' + b + '=' + s); }
      draw();
      if (rnd() < .4) { await wait(rnd() * 250); draw(); }   // 모습이 바뀌는 사이에 한 번 더 그려지는 때
    }
    // 걸린 몸짓이 끝나고 모두 제 모습으로 돌아올 때까지. 바쁜 PC에서는 영상이 느리게 가니 넉넉히 기다린다
    const top = c => room.el.querySelector('.or-who[data-c="' + c + '"]').lastElementChild, left = new Map(BOT_ORDER.map(b => [PAL[b].c, poseOf(b, cur[b][0])]));
    for (const end = performance.now() + 30000; left.size && performance.now() < end; await wait(50)) {
      for (const [c, want] of left) { const v = top(c), k = v?.dataset.clip; if (v && !v.paused && (k === want || want === 'idle' && k === 'work')) left.delete(c); }
    }
    const bad = [...left].map(([c, want]) => { const v = top(c); return c + (v?.paused ? ' 멈춤' : ' 모습이 다름') + ' · 있어야 할 모습 ' + want + ' · 지금 ' + v?.dataset.clip + ' ' + v?.currentTime.toFixed(2) + '초' + (v?.ended ? ' 끝남' : ''); });
    clearInterval(look);
    if (early !== null) bad.push('솔리오가 ' + early + ' 때 다 덮이기 전에 구름');
    for (const c in thin) bad.push(c + ' 비침 · ' + thin[c][1] + ' 때 진하기 ' + thin[c][0].toFixed(2));
    out.push({ round: k, bad, steps });
    room.dispose();
    await wait(150);
  }
  return out;
};
</script></body></html>`;

const { app, BrowserWindow, protocol } = require('electron'), os = require('node:os');
const TYPE = { '.mjs': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.webm': 'video/webm' };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'or-fuzz-'));
app.setPath('userData', tmp);
protocol.registerSchemesAsPrivileged([{ scheme: 'qa', privileges: { standard: true, secure: true, stream: true } }]);
app.on('window-all-closed', () => {});
app.whenReady().then(async () => {
  protocol.handle('qa', req => {
    const p = decodeURIComponent(new URL(req.url).pathname);
    if (p === '/') return new Response(PAGE, { headers: { 'content-type': 'text/html; charset=utf-8' } });
    const file = path.join(desk, p);
    if (!/^\/(renderer|assets)\//.test(p) || !fs.existsSync(file)) return new Response('none', { status: 404 });
    const buf = fs.readFileSync(file), type = TYPE[path.extname(file)] || 'application/octet-stream', range = /bytes=(\d+)-(\d*)/.exec(req.headers.get('range') || '');
    if (!range) return new Response(buf, { headers: { 'content-type': type, 'accept-ranges': 'bytes' } });
    const a = +range[1], b = range[2] ? +range[2] : buf.length - 1;
    return new Response(buf.subarray(a, b + 1), { status: 206, headers: { 'content-type': type, 'accept-ranges': 'bytes', 'content-range': `bytes ${a}-${b}/${buf.length}` } });
  });
  const one = async seed => {
    const win = new BrowserWindow({ width: 1440, height: 940, show: false, webPreferences: { sandbox: true, contextIsolation: true, backgroundThrottling: false, offscreen: true } });
    win.webContents.setFrameRate(fps);   // 그냥 숨긴 창은 장을 거의 그리지 않아 스며들기가 흐르지 않는다
    await win.loadURL('qa://app/');
    const r = await win.webContents.executeJavaScript(`window.play(${rounds}, ${seed})`);
    win.destroy();
    return r;
  };
  let n = 0, bad = 0;
  const all = await Promise.all(Array.from({ length: wins }, (_, i) => one(seed0 + i).then(r => ({ seed: seed0 + i, r }), e => ({ seed: seed0 + i, error: String(e) }))));
  for (const w of all) {
    if (w.error) { bad++; console.log(`씨앗 ${w.seed} 시험이 돌지 못함: ${w.error}`); continue; }
    for (const r of w.r) { n++; if (r.bad.length) { bad++; console.log(`씨앗 ${w.seed} 판 ${r.round}: ${r.bad.join(' / ')}\n   ${r.steps.join(' → ')}`); } }
  }
  console.log(`${n}판 가운데 걸림 ${bad}`);
  app.exit(bad || !n ? 1 : 0);
}).catch(e => { console.error(e); app.exit(1); });
app.on('quit', () => { try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {} });
