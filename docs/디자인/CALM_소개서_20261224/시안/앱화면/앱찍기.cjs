'use strict';
// 소개서에 싣는 앱 화면을 찍는다. node 앱찍기.cjs <나갈 폴더> [이름,이름…]
// 이 저장소의 앱을 이 PC 안에서만 열고(127.0.0.1:5392), 쪽 비율(16:9)과 휴대폰 크기로 두 배에서 세 배로 찍는다.
// 소개서가 쓰는 것은 pc-session-a, pc-home-reset, ph-session, pc-done-4, pc-records 다섯 장이다. 찍은 뒤 앱화면다듬기.py로 다듬는다.
const path = require('path'), fs = require('fs'), { spawn } = require('child_process');
const ROOT = path.join(__dirname, '../../../../..');
const { chromium } = require(ROOT + '/node_modules/playwright');
const OUT = path.resolve(process.argv[2]), only = (process.argv[3] || '').split(',').filter(Boolean);
const PORT = 5392, URL0 = `http://127.0.0.1:${PORT}/experiences/synk-calm/index.html`;
fs.mkdirSync(OUT, { recursive: true });
const want = (n) => !only.length || only.includes(n);
const 멈춤 = (ms) => new Promise((r) => setTimeout(r, ms));

// 회복 기록 시연용 기록 일곱(이 브라우저 안에만 둔다). 앱의 저장 형식 그대로다
const 시연 = () => {
  const now = new Date(); const key = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const rows = [['reset', 180, 6, 15, 10, 4, 'brown'], ['focus', 600, 5, 10, 30, 4, 'rain'], ['reset', 180, 4, 16, 40, 5, 'brown'], ['recover', 900, 3, 21, 0, 4, 'rain'], ['reset', 300, 2, 14, 20, 3, 'brown'], ['reset', 180, 1, 17, 50, 4, 'brown'], ['sleep', 1200, 1, 23, 10, 5, 'train']];
  const s = { version: 2, daily: {}, streak: { count: 0, lastDate: null }, history: [], mixes: {}, presets: [] };
  for (const [protocolId, sec, back, h, m, rating, dominantLayer] of rows) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - back, h, m), k = key(d);
    s.daily[k] = s.daily[k] || { seconds: 0, sessions: 0 }; s.daily[k].seconds += sec; s.daily[k].sessions += 1;
    s.history.push({ protocolId, durationSec: sec, completedSec: sec, completed: true, rating, dominantLayer, intensity: 'balanced', date: k, endedAt: d.toISOString() });
  }
  localStorage.setItem('synk.calm.v1', JSON.stringify(s));
};

(async () => {
  const srv = spawn(process.execPath, [ROOT + '/experiences/synk-calm/qa/serve.mjs', String(PORT)], { stdio: 'ignore' });
  let b;
  try {
    await 멈춤(1200);
    b = await chromium.launch({ channel: 'chrome', args: ['--disable-lcd-text', '--ignore-gpu-blocklist', '--enable-gpu', '--autoplay-policy=no-user-gesture-required', '--mute-audio'] });
    const 창 = (width, height, deviceScaleFactor, 폰) => b.newContext({ viewport: { width, height }, deviceScaleFactor, isMobile: !!폰, hasTouch: !!폰, locale: 'ko-KR' });
    const pc = await 창(1280, 720, 2), ph = await 창(390, 844, 3, true);
    const 열기 = async (c, q, 기록) => { const p = await c.newPage(); if (기록) await p.addInitScript(시연); await p.goto(`${URL0}?${q}`, { waitUntil: 'load', timeout: 60000 }); await p.evaluate(() => document.fonts.ready); return p; };
    const 찍 = async (p, n) => { await p.screenshot({ path: path.join(OUT, n + '.png'), timeout: 60000 }); console.log('찍음', n); };
    // [이름, 창, 주소 뒤, 기다릴 ms, 찍기 전에 할 일, 기록을 넣을지]
    const 끝고름 = (v) => async (p) => { await p.locator('#liftSlider').focus(); await p.keyboard.press(String(v)); await 멈춤(1900); await p.evaluate(() => document.activeElement?.blur()); await 멈춤(300); };
    const 일 = [
      ['pc-home-reset', pc, 'mode=reset', 1800],
      ['pc-home-sleep', pc, 'mode=sleep', 1800],
      ['pc-session-a', pc, 'mode=reset&view=session', 5200],
      ['pc-session-b', pc, 'mode=reset&view=session', 11200],
      ['pc-session-recover', pc, 'mode=recover&view=session', 12600],
      ['pc-session-sleep', pc, 'mode=sleep&view=session', 13600],
      ['pc-sound-sleep', pc, 'mode=sleep&view=session&drawer=sound', 3000],
      ['pc-sound-reset', pc, 'mode=reset&view=session&drawer=sound', 3000],
      ['pc-done-4', pc, 'mode=reset&view=done', 1500, 끝고름(4)],
      ['pc-done-4-recover', pc, 'mode=recover&view=done', 1500, 끝고름(4)],
      ['pc-records', pc, 'mode=reset&drawer=records', 2600, null, true],
      ['pc-done-records', pc, 'mode=recover&view=done&drawer=records', 2600, null, true],
      ['ph-home', ph, 'mode=reset', 1800],
      ['ph-session', ph, 'mode=reset&view=session', 5200],
      ['ph-done', ph, 'mode=reset&view=done', 1500, 끝고름(4)],
      ['ph-sound', ph, 'mode=reset&view=session&drawer=sound', 3000],
      ['ph-records', ph, 'mode=reset&drawer=records', 2600, null, true],
    ];
    for (const [n, c, q, ms, 할일, 기록] of 일) {
      if (!want(n)) continue;
      const p = await 열기(c, q, 기록); await 멈춤(ms); if (할일) await 할일(p); await 찍(p, n); await p.close();
    }
  } finally { if (b) await b.close(); srv.kill(); }
})().catch((e) => { console.error(e); process.exit(1); });
