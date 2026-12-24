// 손으로 하는 일을 하나씩 눌러 본다
let PART = '';
let flaw = console.log;
const ok = (name, pass, more = '') => { const line = `[${PART}] ${name}${more !== '' ? ` (${more})` : ''}`; if (pass) console.log(`좋음 ${line}`); else flaw(`흠   ${line}`); };
const S = (pg, fn, arg) => pg.evaluate(fn, arg);
const active = (pg) => S(pg, () => { const a = document.activeElement; return a ? (a.id || a.dataset.protocolId || a.dataset.layerKey || a.className || a.tagName) : null; });
const get = (pg, k) => S(pg, (key) => { const s = window.__synkCalmDebug.getState(); return key.split('.').reduce((o, x) => o?.[x], s); }, k);

/** 세션에서 가만히 두면 조작이 물러난다. 마우스를 움직여 다시 부른 뒤에 누른다 */
const press = async (pg, sel) => {
  await pg.mouse.move(600, 200); await pg.mouse.move(640, 220);
  await pg.waitForFunction(() => !document.querySelector('.calm').classList.contains('is-ambient'));
  await pg.waitForTimeout(250);
  await pg.click(sel);
};

const parts = {
  async keys({ open, out }) {
    const pg = await open('?mode=reset', 1440, 900, 1);
    await pg.waitForTimeout(900);
    const order = [];
    for (let i = 0; i < 6; i += 1) { await pg.keyboard.press('Tab'); order.push(await active(pg)); }
    ok('첫 화면 Tab 차례', order.some((x) => x === 'previewToggle') && order.some((x) => x === 'homeMoreBtn') && order.some((x) => x === 'reset') && order.some((x) => x === 'playBtn'), order.join(' → '));
    // 초점은 굵기로 보이고 옆이 밀리지 않는다
    const widths = async () => S(pg, () => Array.from(document.querySelectorAll('.scenes .jelly-btn')).map((n) => Math.round(n.getBoundingClientRect().left * 10) / 10).join());
    await S(pg, () => document.activeElement.blur());
    const before = await widths();
    await S(pg, () => document.querySelector('#homeMoreBtn').focus());
    await pg.keyboard.press('Tab');
    const focused = await S(pg, () => { const a = document.activeElement; const l = a.querySelector('[data-label]') || a; return { id: a.dataset.protocolId, w: getComputedStyle(l).fontWeight, vis: a.matches(':focus-visible') }; });
    ok('고른 장면 칸에 초점이 서고 더 굵어진다', focused.id === 'reset' && focused.vis && Number(focused.w) >= 900, JSON.stringify(focused));
    ok('굵어져도 옆 칸이 밀리지 않는다', before === await widths());
    await pg.screenshot({ path: out('k-1.png') });
    await pg.keyboard.press('ArrowRight');
    ok('오른쪽 방향키로 다음 장면', await S(pg, () => window.__synkCalmDebug.getFocus()) === 1 && await active(pg) === 'focus');
    await pg.keyboard.press('4');
    ok('숫자 4로 밤의 전환', await S(pg, () => window.__synkCalmDebug.getFocus()) === 3);
    await pg.keyboard.press('1');
    // 메뉴
    await S(pg, () => document.querySelector('#homeMoreBtn').focus());
    await pg.keyboard.press('Enter'); await pg.waitForTimeout(350);
    ok('Enter로 더보기가 열리고 첫 줄에 초점', await S(pg, () => window.__synkCalmDebug.isMenuOpen()) && /menu-item/.test(await active(pg)));
    await pg.keyboard.press('ArrowDown');
    const second = await S(pg, () => document.activeElement.textContent.trim());
    ok('아래 방향키로 다음 줄', second === '저장한 소리', second);
    await pg.keyboard.press('Escape'); await pg.waitForTimeout(100);
    ok('Esc로 닫히고 더보기로 돌아온다', !(await S(pg, () => window.__synkCalmDebug.isMenuOpen())) && await active(pg) === 'homeMoreBtn');
    await pg.keyboard.press('Enter'); await pg.waitForTimeout(350); await pg.keyboard.press('Tab'); await pg.waitForTimeout(450);
    ok('메뉴에서 Tab을 누르면 닫히고 더보기 다음 것으로 간다', !(await S(pg, () => window.__synkCalmDebug.isMenuOpen())) && await active(pg) === 'reset', await active(pg));
    // 세션
    await S(pg, () => document.activeElement.blur());
    await pg.keyboard.press('Enter'); await pg.waitForTimeout(700);
    ok('Enter로 바로 시작', await get(pg, 'status') === 'running', await get(pg, 'status'));
    ok('시작하면 멈춤 단추에 초점', await active(pg) === 'primaryActionBtn');
    await pg.keyboard.press('Space'); await pg.waitForTimeout(150);
    ok('스페이스로 멈춘다', await get(pg, 'status') === 'paused', await get(pg, 'status'));
    await pg.screenshot({ path: out('k-2.png') });
    const names = await S(pg, () => [document.querySelector('#primaryLabel').textContent, getComputedStyle(document.querySelector('#stopBtn')).display]);
    ok('멈추면 이어서 듣기와 마치기가 선다', names[0] === '이어서 듣기' && names[1] !== 'none', names.join());
    await pg.keyboard.press('Space'); await pg.waitForTimeout(150);
    ok('다시 스페이스로 잇는다', await get(pg, 'status') === 'running');
    await S(pg, () => document.querySelector('#moreBtn').focus()); await pg.keyboard.press('Enter'); await pg.waitForTimeout(350);
    await S(pg, () => document.querySelector('#fullscreenBtn').focus()); await pg.keyboard.press('Enter'); await pg.waitForTimeout(500);
    ok('전체 화면을 고르면 메뉴가 닫히고 더보기로 돌아온다', !(await S(pg, () => window.__synkCalmDebug.isMenuOpen())) && await active(pg) === 'moreBtn', await active(pg));
    await S(pg, () => (document.fullscreenElement ? document.exitFullscreen().catch(() => {}) : null)); await pg.waitForTimeout(300);
    // 시트 안에서 Tab이 돈다
    await S(pg, () => document.querySelector('#soundBtn').focus());
    await pg.keyboard.press('Enter'); await pg.waitForTimeout(700);
    ok('사운드 공간이 열리고 닫기에 초점', await S(pg, () => window.__synkCalmDebug.getOpenDrawer()) === 'sound' && /sheet-close/.test(await active(pg)));
    let inside = true;
    for (let i = 0; i < 26; i += 1) { await pg.keyboard.press('Tab'); inside = inside && await S(pg, () => Boolean(document.activeElement.closest('#soundDrawer'))); }
    ok('Tab을 스물여섯 번 눌러도 시트 밖으로 나가지 않는다', inside);
    await pg.keyboard.press('Escape'); await pg.waitForTimeout(600);
    ok('Esc로 닫히고 연 단추로 돌아온다', await S(pg, () => window.__synkCalmDebug.getOpenDrawer()) === null && await active(pg) === 'soundBtn', await active(pg));
    await S(pg, () => window.__synkCalmDebug.app.sheets.show('science', { from: document.querySelector('#soundBtn') })); await pg.waitForTimeout(700);
    const kept = [];
    for (const [text, key] of [['.sheet-title', 'Shift+Tab'], ['.sheet-foot', 'Tab']]) { // 글을 누르면 초점은 어디에도 없다
      const at = await S(pg, (sel) => { const r = document.querySelector(`#scienceModal ${sel}`).getBoundingClientRect(); return [r.left + 40, r.top + r.height / 2]; }, text);
      await pg.mouse.click(at[0], at[1]);
      const free = await S(pg, () => document.activeElement === document.body);
      await pg.keyboard.press(key); kept.push(free && await S(pg, () => Boolean(document.activeElement.closest('#scienceModal'))));
    }
    ok('시트의 글을 누른 뒤에 Tab을 눌러도 시트 밖으로 나가지 않는다', kept.every(Boolean), kept.join());
    await pg.keyboard.press('Escape'); await pg.waitForTimeout(600);
    await S(pg, () => document.querySelector('#backToHomeBtn').click()); await pg.waitForTimeout(800);
    ok('뒤로 가면 첫 화면과 시작 단추', await S(pg, () => window.__synkCalmDebug.getView()) === 'home' && await active(pg) === 'playBtn');
  },

  async sound({ open, out }) {
    const pg = await open('?mode=recover&view=session', 1440, 900, 1);
    await pg.waitForTimeout(800);
    await S(pg, () => window.__synkCalmDebug.app.sheets.show('sound')); await pg.waitForTimeout(1500);
    const at = (k) => S(pg, (key) => { const n = document.querySelector(`[data-layer-key="${key}"]`); return { v: Number(n.getAttribute('aria-valuenow')), text: n.getAttribute('aria-valuetext') }; }, k);
    const keys = await S(pg, () => Array.from(document.querySelectorAll('.bar[data-layer-key]')).map((n) => n.dataset.layerKey));
    const k0 = keys[2];
    const ballNow = () => S(pg, (i) => { const { bars } = window.__synkCalmDebug.app.sheets.sound; const c = document.querySelector('#soundBars canvas').getBoundingClientRect(); const b = bars.ballOf(i); return { x: c.left + b.x, y: c.top + b.y, r: b.r }; }, 2);
    /** 출렁임이 멎은 자리. 바쁜 PC에서는 더 오래 걸린다 */
    const ball = async () => { let was = await ballNow(); for (let i = 0; i < 40; i += 1) { await pg.waitForTimeout(100); const now = await ballNow(); if (Math.abs(now.x - was.x) + Math.abs(now.y - was.y) < 0.2) return now; was = now; } return was; };
    const a = await at(k0);
    const b0 = await ball();
    // 이름을 눌러도 값이 바뀌지 않는다
    const word = await S(pg, (key) => { const r = document.querySelector(`[data-layer-key="${key}"] .bar-name`).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, k0);
    await pg.mouse.click(word[0], word[1]);
    ok('이름을 눌러도 값이 그대로다', (await at(k0)).v === a.v);
    // 구슬을 잡아 오른쪽으로 끈다
    await pg.mouse.move(b0.x + 5, b0.y); await pg.mouse.down();
    const grabbed = await at(k0);
    ok('구슬을 잡는 순간 값이 튀지 않는다', Math.abs(grabbed.v - a.v) <= 1, `${a.v} → ${grabbed.v}`);
    for (let i = 1; i <= 10; i += 1) { await pg.mouse.move(b0.x + 5 + i * 6, b0.y + i); await pg.waitForTimeout(16); }
    await pg.waitForTimeout(400);
    await pg.screenshot({ path: out('d-1.png') });
    const b = await at(k0);
    const mix = await S(pg, (key) => window.__synkCalmDebug.getState().mix.layers[key], k0);
    ok('오른쪽으로 끌면 그 소리가 커진다', b.v > a.v + 15 && Math.abs(mix * 100 - b.v) < 1.01, `${a.v} → ${b.v}, 소리 ${mix}`);
    const b1 = await ball();
    ok('구슬이 손끝을 따라온다', Math.abs(b1.x - (b0.x + 60)) < 3, `손 ${Math.round(b0.x + 60)}, 구슬 ${Math.round(b1.x)}`);
    await pg.mouse.up(); await pg.waitForTimeout(500);
    const c = await at(k0);
    ok('놓아도 값이 그대로다', c.v === b.v, `${c.v}`);
    // 키보드
    await S(pg, (key) => document.querySelector(`[data-layer-key="${key}"]`).focus(), k0);
    await pg.keyboard.press('ArrowUp'); const d = await at(k0); ok('위 방향키는 5 크게', d.v === Math.min(100, c.v + 5), `${d.v}`);
    await pg.keyboard.press('Home'); await pg.waitForTimeout(700); const e = await at(k0); ok('Home은 꺼짐', e.v === 0 && e.text === '꺼짐', `${e.v} ${e.text}`);
    const low = await ball();
    await pg.keyboard.press('End'); await pg.waitForTimeout(1100); const f = await at(k0); ok('End는 100', f.v === 100 && f.text === '100%', `${f.v} ${f.text}`);
    const [full, val] = [await ball(), await S(pg, (key) => { const n = document.querySelector(`[data-layer-key="${key}"] .bar-val`); const g = document.createRange(); g.selectNodeContents(n); return g.getBoundingClientRect().left; }, k0)];
    ok('가장 클 때도 젤리가 숫자에 닿지 않는다', full.x + full.r + 2 < val && full.x > low.x + 120, `구슬 끝 ${Math.round(full.x + full.r)}, 숫자 ${Math.round(val)}`);
    await pg.screenshot({ path: out('d-2.png') });
    // 세기와 이어폰
    await pg.click('[data-intensity]:last-child', { timeout: 3000 }).catch(() => {});
    ok('소리 리듬 세기가 바뀐다', await get(pg, 'mix.intensity') !== 'balanced', await get(pg, 'mix.intensity'));
    await pg.click('#binauralSwitch');
    ok('이어폰 입체 주파수가 켜진다', await get(pg, 'mix.binauralEnabled') === true && await S(pg, () => document.querySelector('#binauralSwitch').getAttribute('aria-checked')) === 'true');
    // 저장
    for (const name of ['비 오는 오후', '잠들기 전']) { await pg.fill('#presetNameInput', name); await pg.keyboard.press('Enter'); await pg.waitForTimeout(120); }
    const saved = await S(pg, () => window.__synkCalmDebug.getPresets().map((p) => p.name));
    ok('저장한 소리가 둘 쌓인다', saved.length === 2, saved.join(', '));
    await S(pg, () => { const x = document.querySelector('#soundDrawer .sheet-body'); x.scrollTop = 1e5; }); await pg.waitForTimeout(300);
    await pg.screenshot({ path: out('d-3.png') });
    await S(pg, (key) => { const app = window.__synkCalmDebug; app.session.setLayers({ [key]: 0.1 }); }, k0);
    await pg.click('[data-apply-preset]'); await pg.waitForTimeout(400);
    ok('고르면 저장한 값으로 돌아온다', Math.round((await S(pg, (key) => window.__synkCalmDebug.getState().mix.layers[key], k0)) * 100) === 100);
    await pg.click('[data-delete-preset]'); await pg.waitForTimeout(150);
    ok('지우면 하나 남고 초점은 남은 소리로 간다', (await S(pg, () => window.__synkCalmDebug.getPresets().length)) === 1 && await active(pg) === 'preset-go', await active(pg));
    // 첫 화면에서 저장한 소리를 열면 이름 칸이 아니라 저장한 것에 선다(휴대폰에서 자판이 목록을 가리지 않게)
    await pg.keyboard.press('Escape'); await pg.waitForTimeout(600);
    await S(pg, () => { const d = window.__synkCalmDebug; d.app.goHome(); d.app.sheets.show('presets'); }); await pg.waitForTimeout(700);
    ok('저장한 소리를 열면 첫 줄에 초점', await active(pg) === 'preset-go', await active(pg));
  },

  async done({ open, out }) {
    const pg = await open('?mode=reset&view=session', 1440, 900, 1);
    await pg.waitForTimeout(2300);
    await S(pg, () => window.__synkCalmDebug.session.stop()); await pg.waitForTimeout(1500);
    ok('마치면 끝 화면과 손잡이에 초점', await S(pg, () => window.__synkCalmDebug.getView()) === 'done' && await active(pg) === 'liftSlider', await active(pg));
    const sl = () => S(pg, () => { const n = document.querySelector('#liftSlider'); return `${n.getAttribute('aria-valuenow')} ${n.getAttribute('aria-valuetext')}`; });
    ok('답하기 전에는 가운데이고 아직 고르지 않음', /^3 /.test(await sl()), await sl());
    await pg.keyboard.press('ArrowRight'); await pg.waitForTimeout(500);
    ok('오른쪽 방향키로 4점', await sl() === '4 차분해짐', await sl());
    const an = await S(pg, () => window.__synkCalmDebug.getAnalytics());
    ok('기록에 남는다', an.recent[0]?.rating === 4, JSON.stringify(an.recent[0] || {}).slice(0, 120));
    // 끌기
    const box = await S(pg, () => { const { stage } = window.__synkCalmDebug; return { x: stage.bead.x, y: stage.bead.y, w: stage.size.w }; });
    await pg.mouse.move(box.x, box.y); await pg.mouse.down();
    for (let i = 1; i <= 12; i += 1) { await pg.mouse.move(box.x - i * 28, box.y + i * 4); await pg.waitForTimeout(16); } // 왼쪽 끝 눈금(구슬이 멈추는 자리) 바로 앞까지
    await pg.waitForTimeout(600);
    const mid = await S(pg, () => window.__synkCalmDebug.stage.bead.x);
    ok('구슬이 손을 따라온다', Math.abs(mid - (box.x - 336)) < 4, `손 ${Math.round(box.x - 336)}, 구슬 ${Math.round(mid)}`);
    await pg.screenshot({ path: out('e-1.png') });
    await pg.mouse.up(); await pg.waitForTimeout(900);
    const last = await sl();
    ok('놓은 자리의 말로 앉는다', /^[1-3] /.test(last), last);
    ok('고친 답이 기록에 다시 적힌다', (await S(pg, () => window.__synkCalmDebug.getAnalytics().recent[0].rating)) === Number(last[0]));
    await pg.click('#doneRestartBtn'); await pg.waitForTimeout(700);
    ok('다시 시작하기는 같은 세션을 처음부터', await get(pg, 'status') === 'running' && (await get(pg, 'elapsedSec')) < 1.5 && await active(pg) === 'primaryActionBtn', `${await get(pg, 'elapsedSec')} ${await active(pg)}`);
    await S(pg, () => window.__synkCalmDebug.session.stop()); await pg.waitForTimeout(900);
    await pg.click('#doneHomeBtn'); await pg.waitForTimeout(900);
    ok('다른 장면 고르기는 첫 화면으로', await S(pg, () => window.__synkCalmDebug.getView()) === 'home');
    const r = await S(pg, () => { const { stage } = window.__synkCalmDebug; return [stage.bead.x, stage.spot.nowX]; });
    ok('구슬이 첫 자리로 돌아온다', Math.abs(r[0] - r[1]) < 6, r.map(Math.round).join(' '));

    // 작은 휴대폰에서는 눈금이 짧다. 끄는 동안 고른 말이 끝의 말과 겹치지 않는다
    const small = await open('?mode=reset&view=session', 375, 549, 2, { hasTouch: true, isMobile: true });
    await small.waitForTimeout(1200);
    await S(small, () => window.__synkCalmDebug.session.stop()); await small.waitForTimeout(1500);
    const line = await S(small, () => { const { stage } = window.__synkCalmDebug; return { ...stage.hill, y: stage.bead.y }; });
    const hits = []; let seen = 0;
    await small.mouse.move(line.from, line.y); await small.mouse.down();
    for (let i = 0; i <= 24; i += 1) {
      await small.mouse.move(line.from + (line.to - line.from) * i / 24, line.y); await small.waitForTimeout(330); // 비켜 주는 말은 0.2초에 걸쳐 사라진다
      const at = await S(small, () => { const of = (n) => { const r = n.getBoundingClientRect(); return { w: n.textContent, l: r.left, r: r.right, on: Number(getComputedStyle(n).opacity) > 0.05 }; }; return { now: of(document.querySelector('#liftNow')), ends: [...document.querySelectorAll('.lift-end')].map(of) }; });
      for (const e of at.ends) if (e.on) { seen += 1; if (at.now.l < e.r + 4 && e.l < at.now.r + 4) hits.push(`${at.now.w}/${e.w} ${Math.round(at.now.l)}~${Math.round(at.now.r)} ${Math.round(e.l)}~${Math.round(e.r)}`); }
    }
    await small.mouse.up();
    ok('작은 휴대폰에서 끄는 동안 눈금 밑의 말이 겹치지 않는다', !hits.length && seen > 6, `겹침 ${hits.length} ${hits.slice(0, 2).join(', ')} / 보인 끝의 말 ${seen}`);
  },

  async touch({ open, out }) {
    const pg = await open('?mode=recover&view=session&touch=1', 390, 844, 2, { hasTouch: true, isMobile: true });
    await pg.waitForTimeout(1200);
    ok('손끝 호흡이 켜진 채 시작', await get(pg, 'touchBreathEnabled') === true && await S(pg, () => document.querySelector('.calm').dataset.count) === 'none');
    const y = () => S(pg, () => window.__synkCalmDebug.stage.bead.y);
    const y0 = await y();
    await pg.mouse.move(200, 560); await pg.mouse.down(); await pg.waitForTimeout(2600);
    const b1 = await get(pg, 'breath.breathValue'); const y1 = await y();
    await pg.screenshot({ path: out('t-1.png') });
    ok('누르는 동안 숨이 차고 구슬이 오른다', b1 > 0.45 && y1 < y0 - 25, `숨 ${b1.toFixed(2)}, 구슬 ${Math.round(y0)} → ${Math.round(y1)}`);
    await pg.mouse.up(); await pg.waitForTimeout(3200);
    const b2 = await get(pg, 'breath.breathValue'); const y2 = await y();
    await pg.screenshot({ path: out('t-2.png') });
    ok('떼면 길게 내쉬며 구슬이 내려온다', b2 < b1 - 0.2 && y2 > y1 + 15, `숨 ${b2.toFixed(2)}, 구슬 ${Math.round(y2)}`);
    // 스페이스로도. 키보드로 쓰면 초점은 늘 어느 단추에 서 있다
    await S(pg, () => document.querySelector('#primaryActionBtn').focus());
    const b3 = await get(pg, 'breath.breathValue');
    await pg.keyboard.down('Space'); await pg.waitForTimeout(1100);
    const b4 = await get(pg, 'breath.breathValue');
    await pg.keyboard.up('Space'); await pg.waitForTimeout(900);
    const b5 = await get(pg, 'breath.breathValue');
    ok('초점이 멈춤 단추에 있어도 스페이스를 누르는 동안 들이마시고 떼면 내쉰다', b4 > b3 + 0.1 && b5 < b4 - 0.03 && await get(pg, 'status') === 'running', [b3, b4, b5].map((v) => v.toFixed(2)).join(' → '));
    await pg.keyboard.press('Enter'); await pg.waitForTimeout(150);
    const held = await get(pg, 'status'); await pg.keyboard.press('Space'); await pg.waitForTimeout(150);
    ok('단추는 Enter로 누르고, 멈춘 동안의 스페이스는 이어서 듣기다', held === 'paused' && await get(pg, 'status') === 'running', held);
  },

  async reduce({ open, out }) {
    const pg = await open('?mode=reset', 1440, 900, 1, { reducedMotion: 'reduce' });
    await pg.waitForTimeout(1200);
    const f0 = await S(pg, () => window.__synkCalmDebug.getFrameCount()); await pg.waitForTimeout(900);
    const f1 = await S(pg, () => window.__synkCalmDebug.getFrameCount());
    ok('움직임 줄이기면 쉬는 동안 한 장도 더 그리지 않는다', f1 === f0, `${f0} → ${f1}`);
    await pg.keyboard.press('3'); await pg.waitForTimeout(1300);
    ok('장면은 바뀐다', await S(pg, () => document.querySelector('.calm').dataset.protocol) === 'recover');
    await pg.screenshot({ path: out('r-1.png') });
    const b0 = await S(pg, () => window.__synkCalmDebug.stage.bead.y);
    await S(pg, () => window.__synkCalmDebug.stage.hop(4)); await pg.waitForTimeout(120);
    ok('구슬이 튀지 않는다', Math.abs((await S(pg, () => window.__synkCalmDebug.stage.bead.y)) - b0) < 1.5);
    const reach = await S(pg, () => new Promise((res) => { // 누르고 네 장 만에 오른쪽 끝까지 차 있는지
      document.querySelector('#playBtn').click(); let n = 0;
      const look = () => { n += 1; if (n < 4) { requestAnimationFrame(look); return; } const { stage } = window.__synkCalmDebug; res([Math.round(stage.spot.y0 - stage.surfaceY(innerWidth - 12)), stage.scene.mode]); };
      requestAnimationFrame(look);
    }));
    ok('젤리가 옆으로 늘어나는 모습 없이 바로 오른쪽 끝까지 흐른다', reach[1] === 'flow' && reach[0] > 30, reach.join());
    await pg.waitForTimeout(2400);
    const y1 = await S(pg, () => window.__synkCalmDebug.stage.bead.y);
    ok('세션의 숨은 그대로 흐른다(숨을 알리는 움직임)', Math.abs(y1 - b0) > 15, `${Math.round(b0)} → ${Math.round(y1)}`);
  },

  async notch({ open, out }) {
    for (const [w, h, name] of [[844, 390, 'low'], [390, 844, 'tall']]) {
      const pg = await open('?mode=reset', w, h, 1.5);
      await S(pg, (low) => { const c = document.querySelector('.calm').style; if (low) { c.setProperty('--safe-l', '47px'); c.setProperty('--safe-r', '47px'); c.setProperty('--safe-b', '21px'); } else { c.setProperty('--safe-t', '47px'); c.setProperty('--safe-b', '34px'); } window.__synkCalmDebug.stage.resize(); }, name === 'low');
      await pg.waitForTimeout(1000);
      await pg.screenshot({ path: out(`n-${name}-1.png`) });
      await pg.click('#playBtn'); await pg.waitForTimeout(2300);
      await pg.screenshot({ path: out(`n-${name}-2.png`) });
      await S(pg, () => window.__synkCalmDebug.session.stop()); await pg.waitForTimeout(1300);
      await pg.keyboard.press('4'); await pg.waitForTimeout(900);
      await pg.screenshot({ path: out(`n-${name}-3.png`) });
      const xs = await S(pg, () => Array.from(document.querySelectorAll('.done .title span, .done .quiet > span, .done .satin, .lift-now')).map((n) => { const r = n.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.right), Math.round(r.bottom)]; }));
      const lo = Math.min(...xs.map((v) => v[0])); const hi = Math.max(...xs.map((v) => v[1])); const down = Math.max(...xs.map((v) => v[2]));
      ok(`${w}×${h} 끝 화면이 노치 안쪽에 선다`, name === 'low' ? lo >= 47 && hi <= w - 47 && down <= h - 21 : down <= h - 34, `${lo}~${hi}, 아래 ${down}`);
    }
  },

  async idle({ open }) {
    const pg = await open('?mode=reset', 900, 600, 1);
    await pg.waitForTimeout(4200); // 처음 차오르는 움직임이 다 멎은 뒤에 센다
    // 바쁜 PC에서는 1초를 기다려도 1초가 아니다. 쪽 안에서 흐른 때로 나눈다
    const rate = (page) => S(page, () => new Promise((res) => { const d = window.__synkCalmDebug; const f = d.getFrameCount(); const t = performance.now(); setTimeout(() => res(Math.round(((d.getFrameCount() - f) * 1000) / (performance.now() - t))), 1000); }));
    const resting = await rate(pg);
    ok('쉬는 동안 서른 장 안팎만 그린다', resting >= 20 && resting <= 36, `1초에 ${resting}장`);
    const p2 = await open('?mode=recover&view=session', 900, 600, 1); await p2.waitForTimeout(3200);
    const flowing = await rate(p2);
    ok('세션은 1초에 60장 안팎', flowing >= 40 && flowing <= 80, `1초에 ${flowing}장`);
    await p2.close();
    // 흐르는 그림이 오기 전에 되돌아오면 첫 화면도 다시 쉰다
    let send = null;
    const kept = new Promise((go) => { send = go; });
    const p4 = await open('?mode=recover', 900, 600, 1, { until: 'domcontentloaded', net: async (r) => { if (/run-/.test(r.request().url())) await kept; return r.continue(); } });
    await p4.waitForTimeout(1200); await p4.click('#playBtn'); await p4.waitForTimeout(400);
    const began = await S(p4, () => [window.__synkCalmDebug.getView(), window.__synkCalmDebug.stage.scene.mode]);
    await S(p4, () => document.querySelector('#backToHomeBtn').click()); await p4.waitForTimeout(3600);
    const again = await rate(p4);
    ok('세션의 그림이 오기 전에 되돌아와도 첫 화면은 서른 장 안팎으로 쉰다', began.join() === 'session,lone' && again <= 36, `${began.join()} 1초에 ${again}장`);
    send(); await p4.close();
    const p3 = await open('?mode=recover&view=done', 900, 600, 1); await p3.waitForTimeout(3600);
    const h0 = await S(p3, () => window.__synkCalmDebug.getFrameCount()); await p3.waitForTimeout(1000);
    ok('끝 화면은 멎으면 그리지 않는다', (await S(p3, () => window.__synkCalmDebug.getFrameCount())) === h0);
    await p3.close();
    await pg.clock.install(); await pg.waitForTimeout(150); // 그리던 차례가 새 시계로 옮겨 탈 틈을 준다
    await pg.clock.runFor(100000);
    const f2 = await S(pg, () => window.__synkCalmDebug.getFrameCount()); await pg.clock.runFor(3000);
    const f3 = await S(pg, () => window.__synkCalmDebug.getFrameCount());
    ok('1분 반이 지나면 그리기를 멈춘다', f3 === f2, `${f2} → ${f3}`);
    await pg.mouse.move(400, 420); await pg.clock.runFor(500);
    ok('다시 만지면 살아난다', (await S(pg, () => window.__synkCalmDebug.getFrameCount())) > f3);
  },

  async end({ open, out }) {
    const pg = await open('?mode=reset', 900, 600, 1);
    await pg.waitForTimeout(800);
    await pg.clock.install();
    await S(pg, () => { const d = window.__synkCalmDebug; d.app.enterSession('reset'); d.session.setDuration(180); });
    await pg.clock.runFor(1000);
    await S(pg, () => window.__synkCalmDebug.app.sheets.show('science', { from: document.querySelector('#soundBtn') })); await pg.clock.runFor(700); // 근거를 읽는 사이에 끝난다
    const t = await get(pg, 'durationSec');
    // 끝 5초 앞으로 건너뛴다(세션은 벽시계로 센다)
    await pg.clock.fastForward((t - 6) * 1000); await pg.clock.runFor(200);
    const near = await get(pg, 'remainingSec');
    await pg.clock.runFor(7000); await pg.waitForTimeout(700);
    ok('시간이 다 되면 저절로 끝 화면으로', await S(pg, () => window.__synkCalmDebug.getView()) === 'done', `남은 ${near?.toFixed?.(1)}초에서`);
    ok('읽던 시트는 그대로 있고 닫으면 답하는 구슬에 초점', await S(pg, () => { const d = window.__synkCalmDebug; const inside = Boolean(document.activeElement.closest('#scienceModal')); d.app.sheets.close(); return d.getOpenDrawer() === null && inside && document.activeElement.id === 'liftSlider'; }), await active(pg));
    await pg.clock.runFor(700); await pg.waitForTimeout(200);
    ok('끝까지 한 시간이 적힌다', await S(pg, () => document.querySelector('#doneMeta').textContent) === '과열 식히기 3분', await S(pg, () => document.querySelector('#doneMeta').textContent));
    await pg.screenshot({ path: out('x-1.png') });
    // 초점 모으기 → 3분 뇌 식히기
    const p2 = await open('?mode=focus', 900, 600, 1);
    await p2.waitForTimeout(700); await p2.clock.install();
    await S(p2, () => { const d = window.__synkCalmDebug; d.app.enterSession('focus'); if (!d.getState().autoCooldown) d.session.setAutoCooldown(true); });
    await p2.clock.runFor(1000);
    const t2 = await get(p2, 'durationSec');
    await p2.clock.fastForward((t2 - 3) * 1000); await p2.clock.runFor(4200); await p2.waitForTimeout(500);
    const after = await S(p2, () => ({ id: window.__synkCalmDebug.getState().protocol.id, st: window.__synkCalmDebug.getState().status, tone: document.querySelector('.calm').dataset.protocol, notice: !document.querySelector('#cooldownNotice').hidden }));
    ok('집중을 마치면 3분 식히기로 이어지고 젤리 색도 바뀐다', after.id === 'reset' && after.st === 'running' && after.tone === 'reset', JSON.stringify(after));
    await p2.screenshot({ path: out('x-2.png') });
    await S(p2, () => { const d = window.__synkCalmDebug; d.app.goHome(); d.app.enterSession('sleep'); });
    ok('식히기를 떠나 다른 장면을 시작하면 그 안내는 남지 않는다', after.notice && await S(p2, () => document.querySelector('#cooldownNotice').hidden));
  },

  // WebGL2가 없는 기기: 납작한 붓으로 같은 짜임이 서고 숨이 흐른다
  async flat({ open, out }) {
    const init = () => { const get = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (kind, ...rest) { return kind === 'webgl2' ? null : get.call(this, kind, ...rest); }; };
    // 쉬는 동안의 오르내림은 두 창의 때가 달라 몇 px씩 어긋난다. 재는 동안만 멈춘다
    const still = async (pg, on) => { await pg.emulateMedia({ reducedMotion: on ? 'reduce' : 'no-preference' }); await S(pg, () => window.__synkCalmDebug.stage.setView('home', { immediate: true })); };
    const spot = (pg) => S(pg, () => { const { stage } = window.__synkCalmDebug; stage.settle(); return [stage.bead.x, stage.surfaceY(700), document.querySelector('.title').getBoundingClientRect().top].map(Math.round); });
    const [flat, full] = await Promise.all([open('?mode=recover', 1440, 900, 1, { init }), open('?mode=recover', 1440, 900, 1)]);
    await flat.waitForTimeout(1600);
    await Promise.all([still(flat, true), still(full, true)]);
    const [a, b] = await Promise.all([spot(flat), spot(full)]);
    ok('구슬, 윤곽, 제목이 젤리 붓과 같은 자리', a.every((v, i) => Math.abs(v - b[i]) <= 1), `${a.join(' ')} / ${b.join(' ')}`);
    const lit = (pg, x, y) => S(pg, ([px, py]) => new Promise((res) => { requestAnimationFrame(() => { const c = document.querySelector('canvas'); const o = document.createElement('canvas'); o.width = 1; o.height = 1; const g = o.getContext('2d'); window.__synkCalmDebug.stage.settle(); g.drawImage(c, px * (c.width / innerWidth), py * (c.height / innerHeight), 1, 1, 0, 0, 1, 1); res(Array.from(g.getImageData(0, 0, 1, 1).data.slice(0, 3))); }); }), [x, y]);
    for (const y of [420, 600, 690, 860]) { const [p, q] = await Promise.all([lit(flat, 740, y), lit(full, 740, y)]); ok(`높이 ${y}의 색이 가깝다`, p.every((v, i) => Math.abs(v - q[i]) <= 60), `${p.join()} / ${q.join()}`); }
    await still(flat, false);
    await flat.screenshot({ path: out('f-1.png') });
    const y0 = await S(flat, () => window.__synkCalmDebug.stage.bead.y);
    await flat.click('#playBtn'); await flat.waitForTimeout(3200);
    ok('세션의 숨이 흐른다', y0 - (await S(flat, () => window.__synkCalmDebug.stage.bead.y)) > 40);
    await flat.screenshot({ path: out('f-2.png') });
  },

  // 장치는 있는데 셰이더를 못 짓는 기기: 납작한 그림판이 덮고, 고르고 시작하고 답하는 일은 그대로 된다
  async broken({ open, out }) {
    const init = () => { const get = WebGL2RenderingContext.prototype.getShaderParameter; WebGL2RenderingContext.prototype.getShaderParameter = function (s, what) { return what === this.COMPILE_STATUS ? false : get.call(this, s, what); }; };
    const pg = await open('?mode=recover', 1440, 900, 1, { init });
    await pg.waitForTimeout(1600);
    ok('덮은 그림판이 하나', (await S(pg, () => document.querySelectorAll('.stage').length)) === 2);
    await pg.screenshot({ path: out('b-1.png') });
    const y0 = await S(pg, () => window.__synkCalmDebug.stage.bead.y);
    const at = await S(pg, () => { const b = window.__synkCalmDebug.stage.bead; return [b.x, b.y]; });
    await pg.mouse.move(at[0], at[1]); await pg.waitForTimeout(900); await pg.mouse.down(); await pg.waitForTimeout(420);
    const down = await S(pg, () => window.__synkCalmDebug.stage.bead.y);
    ok('구슬을 누르면 젤리 속으로 들어간다', down > y0 + 4, `${Math.round(y0)} → ${Math.round(down)}`);
    await pg.mouse.up(); await pg.waitForTimeout(3000);
    const up = await S(pg, () => window.__synkCalmDebug.stage.bead.y);
    ok('떼면 세션이 시작되고 숨이 흐른다', await S(pg, () => window.__synkCalmDebug.getView()) === 'session' && y0 - up > 40, `구슬 ${Math.round(y0)} → ${Math.round(up)}`);
    await pg.mouse.move(700, 300); await pg.waitForTimeout(150); // 조용해진 화면을 깨운다
    await press(pg, '#moreBtn'); await pg.waitForTimeout(400);
    ok('메뉴도 열린다', await S(pg, () => !document.querySelector('#moreMenu').hidden));
    await pg.screenshot({ path: out('b-2.png') });
    await S(pg, () => { const c = document.querySelector('canvas'); c.addEventListener('webglcontextlost', (e) => e.preventDefault()); window.lose = c.getContext('webgl2').getExtension('WEBGL_lose_context'); window.lose.loseContext(); }); await pg.waitForTimeout(300);
    await S(pg, () => window.lose.restoreContext()); await pg.waitForTimeout(500);
    ok('덮은 뒤에 그래픽 장치가 끊겼다 돌아와도 구슬은 움직인다', await S(pg, () => new Promise((res) => { const { stage } = window.__synkCalmDebug; const { y } = stage.bead; setTimeout(() => res(Math.abs(stage.bead.y - y) > 0.5), 900); })));
  },

  // 그래픽 장치가 끊겼다 돌아오면 무대가 다시 그려진다. 쉬는 숨이 밝기를 오르내리지 않게 움직임을 줄인 채로 견준다
  async lost({ open, out }) {
    const pg = await open('?mode=recover', 1440, 900, 1, { reducedMotion: 'reduce' });
    await pg.waitForTimeout(1600);
    const lit = async () => { const file = out('l-now.png'); await pg.screenshot({ path: file }); return S(pg, async (src) => { const im = new Image(); im.src = src; await im.decode(); const o = document.createElement('canvas'); o.width = 1; o.height = 1; const g = o.getContext('2d'); g.drawImage(im, 800, 480, 1, 1, 0, 0, 1, 1); return Array.from(g.getImageData(0, 0, 1, 1).data.slice(0, 3)); }, `data:image/png;base64,${require('fs').readFileSync(file).toString('base64')}`); };
    const before = await lit();
    await S(pg, () => { window.lose = document.querySelector('canvas').getContext('webgl2').getExtension('WEBGL_lose_context'); window.lose.loseContext(); });
    await pg.waitForTimeout(400);
    ok('끊긴 동안에도 시작 단추가 살아 있다', await S(pg, () => { const r = document.querySelector('#playBtn').getBoundingClientRect(); return document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.closest('#playBtn') !== null; }));
    await S(pg, () => window.lose.restoreContext()); await pg.waitForTimeout(1000);
    const after = await lit();
    ok('돌아오면 같은 색으로 다시 그린다', before.every((v, i) => Math.abs(v - after[i]) <= 6) && before[1] > 40, `${before.join()} / ${after.join()}`);
    // 돌아왔는데 셰이더를 다시 짓지 못하면 오류 없이 기다리고, 다음에 돌아올 때 그린다
    const again = async (broken) => {
      await S(pg, (off) => {
        const P = WebGL2RenderingContext.prototype;
        window.was = window.was || P.getShaderParameter;
        P.getShaderParameter = off ? function (s, what) { return what === this.COMPILE_STATUS ? false : window.was.call(this, s, what); } : window.was;
        window.lose = document.querySelector('canvas').getContext('webgl2').getExtension('WEBGL_lose_context') || window.lose;
        window.lose.loseContext();
      }, broken);
      await pg.waitForTimeout(300); await S(pg, () => window.lose.restoreContext()); await pg.waitForTimeout(900);
    };
    await again(true);
    ok('다시 짓지 못해도 시작 단추는 살아 있다', await S(pg, () => { const r = document.querySelector('#playBtn').getBoundingClientRect(); return document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.closest('#playBtn') !== null; }));
    await again(false);
    const third = await lit();
    ok('그다음에 돌아오면 다시 그린다', before.every((v, i) => Math.abs(v - third[i]) <= 6), third.join());
  },

  // 젤리 밖으로 끈 손가락, 그림이 오기 전에 되돌린 장면
  async slip({ open }) {
    let send = null;
    const held = new Promise((go) => { send = go; }); // 초점 장면의 그림은 되돌린 뒤에야 보낸다
    let flow = null;
    const kept = new Promise((go) => { flow = go; }); // 흐르는 그림은 끝까지 붙들어 둔다
    const [pg, slow] = await Promise.all([
      open('?mode=reset', 1440, 900, 1, { reducedMotion: 'reduce' }),
      open('?mode=reset', 1440, 900, 1, { until: 'domcontentloaded', reducedMotion: 'reduce', net: async (r) => { const url = r.request().url(); if (/one-focus/.test(url)) await held; if (/run-/.test(url)) await kept; return r.continue(); } }),
    ]);
    await slow.click('[data-protocol-id="focus"]'); await slow.waitForTimeout(120); await slow.click('[data-protocol-id="reset"]'); await slow.waitForTimeout(120);
    send();
    const at = await S(pg, () => { const { spot } = window.__synkCalmDebug.stage; return [spot.x0 + 3.2 * spot.ppu, spot.floor - 0.4 * spot.ppu, spot.floor + 40, spot.ppu]; });
    const top = () => S(pg, (x) => window.__synkCalmDebug.stage.surfaceY(x), at[0]);
    const rest = await top();
    await pg.mouse.move(at[0], at[1]); await pg.mouse.down(); await pg.waitForTimeout(400);
    let worst = 0;
    await pg.mouse.move(at[0], at[2]);
    for (let i = 0; i < 8; i += 1) { await pg.waitForTimeout(45); worst = Math.max(worst, Math.abs(await top() - rest)); }
    ok('손가락을 젤리 아래로 끌어내려도 윗면이 갑자기 꺼지지 않는다', worst < 0.08 * at[3], `${worst.toFixed(1)}px`);
    await pg.mouse.move(at[0], rest + 0.1 * at[3]); await pg.waitForTimeout(400);
    const back = await top() - rest;
    await pg.mouse.move(at[0], rest - 1.6 * at[3]); await pg.waitForTimeout(700);
    const off = await top() - rest;
    ok('윗면을 누르면 들어가고 허공으로 나가면 풀린다', back > 0.15 * at[3] && Math.abs(off) < 0.05 * at[3], `${back.toFixed(1)}px → ${off.toFixed(1)}px`);
    await pg.mouse.up();
    await slow.waitForTimeout(1200);
    const now = await S(slow, () => [document.querySelector('.calm').dataset.protocol, window.__synkCalmDebug.stage.scene.id]);
    ok('그림이 오기 전에 되돌리면 늦게 온 장면이 덮지 않는다', now.join() === 'reset,reset', now.join());
    // 흐르는 그림이 오기 전에 되돌아오면 세션에서 차오르던 빛도 첫 화면의 높이로 가라앉는다
    const belly = await S(slow, () => { const { stage } = window.__synkCalmDebug; const { spot } = stage; const x = spot.x0 + 3.2 * spot.ppu; const y = stage.surfaceY(x); return [x, y + (spot.floor - y) * 0.45]; });
    const glow = async () => S(slow, async ([src, x, y]) => {
      const im = new Image(); im.src = src; await im.decode();
      const o = document.createElement('canvas'); o.width = im.width; o.height = im.height; const g = o.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0);
      return Math.max(...g.getImageData(Math.round(x), Math.round(y), 1, 1).data.slice(0, 3));
    }, [`data:image/png;base64,${(await slow.screenshot()).toString('base64')}`, ...belly]);
    const low = await glow();
    await slow.click('#playBtn'); await slow.waitForFunction(() => window.__synkCalmDebug.getState().breath.breathValue > 0.8, null, { timeout: 9000 });
    const mode = await S(slow, () => window.__synkCalmDebug.stage.scene.mode);
    await S(slow, () => document.querySelector('#backToHomeBtn').click()); await slow.waitForTimeout(2600);
    const after = await glow();
    ok('세션의 그림이 오기 전에 되돌아오면 차오르던 빛도 가라앉는다', mode === 'lone' && Math.abs(after - low) <= 5, `${mode} 밝기 ${low} → ${after}`);
    flow();
  },

  // 연결이 나빠 그림이 안 와도 시작 구슬은 보인다. 그림이 오면 구운 결로 바뀐다
  async late({ open, out }) {
    const noGl = () => { const get = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (kind, ...rest) { return kind === 'webgl2' ? null : get.call(this, kind, ...rest); }; };
    let cut = true;
    const [pg, flat] = await Promise.all([
      open('?mode=reset', 390, 844, 2, { net: (r) => (cut ? r.abort() : r.continue()) }),
      open('?mode=recover', 1440, 900, 1, { init: noGl, net: (r) => r.abort() }),
    ]);
    /** 구슬의 가운데 위쪽, 구슬의 밑, 젤리 한복판의 색 */
    const look = async (page, name) => {
      const file = out(name); await page.screenshot({ path: file });
      return S(page, async (src) => {
        const im = new Image(); im.src = src; await im.decode();
        const o = document.createElement('canvas'); o.width = im.width; o.height = im.height; const g = o.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0);
        const { bead, spot } = window.__synkCalmDebug.stage; const k = im.width / innerWidth;
        return [[bead.x, bead.y - bead.r * 0.7], [bead.x, bead.y + bead.r * 0.88], [spot.x0 + spot.ppu * 2.4, spot.floor - spot.ppu * 0.9]].map(([x, y]) => Array.from(g.getImageData(Math.round(x * k), Math.round(y * k), 1, 1).data.slice(0, 3)));
      }, `data:image/png;base64,${require('fs').readFileSync(file).toString('base64')}`);
    };
    const [plain, flatly] = await Promise.all([look(pg, 'late-1.png'), look(flat, 'late-flat.png')]);
    cut = false;
    for (const [who, c] of [['젤리 붓', plain], ['납작한 붓', flatly]]) ok(`그림이 안 와도 흰 구슬과 빛깔 있는 젤리가 보인다(${who})`, Math.min(...c[0]) > 215 && Math.max(...c[2]) - Math.min(...c[2]) > 18, c.map((v) => v.join()).join(' / '));
    await flat.click('#playBtn'); await flat.waitForTimeout(2600);
    ok('구슬을 누르면 숨이 시작된다', await S(flat, () => window.__synkCalmDebug.getView()) === 'session' && await get(flat, 'elapsedSec') > 1);
    await S(flat, () => window.__synkCalmDebug.app.sheets.show('records')); await flat.waitForTimeout(700);
    const names = await S(flat, () => Array.from(document.querySelectorAll('.week-name')).map((n) => Math.round(n.getBoundingClientRect().left)));
    ok('기록의 이름 일곱은 그림보다 먼저 제자리에 선다', names.length === 7 && names.every((x, i) => !i || x - names[i - 1] > 24), names.join(' '));
    // 다시 받는 사이가 8초까지 벌어진다(stage/art.mjs). 여럿이 함께 돌아 늦어진 날에도 다음 차례까지 기다린다
    const baked = (c) => c[1][2] - c[1][0] > plain[1][2] - plain[1][0] + 12;
    let real = await look(pg, 'late-2.png');
    for (const until = Date.now() + 16000; !baked(real) && Date.now() < until;) { await pg.waitForTimeout(600); real = await look(pg, 'late-2.png'); }
    ok('연결이 돌아오면 구운 그림으로 바뀐다', baked(real), `${plain[1].join()} → ${real[1].join()}`);
  },

  // 소리는 귀로 듣는 대신 나가는 소리의 크기를 잰다
  async listen({ open }) {
    const pg = await open('?mode=reset', 1440, 900, 1);
    await pg.waitForTimeout(900);
    const level = async (ms = 900) => { let top = 0; for (let t = 0; t < ms; t += 90) { await pg.waitForTimeout(90); top = Math.max(top, await S(pg, () => window.__synkCalmDebug.getTelemetry().rms)); } return top; };
    const sw = () => S(pg, () => document.querySelector('#previewToggle').getAttribute('aria-checked'));
    ok('처음에는 미리 듣기가 켜져 있고 손대기 전에는 조용하다', await sw() === 'true' && (await level(300)) < 1e-4);
    await pg.click('[data-protocol-id="focus"]'); await pg.waitForTimeout(500);
    const on = await level();
    ok('장면을 고르면 그 장면의 소리가 들린다', on > 0.0003, on.toFixed(4));
    await pg.click('#previewToggle'); await pg.waitForTimeout(1600);
    const off = await level(500);
    ok('소리 단추로 끄면 조용해진다', await sw() === 'false' && off < Math.max(0.0003, on * 0.2), off.toFixed(4));
    ok('끈 것을 기억한다', await S(pg, () => localStorage.getItem('synkCalm.previewSound')) === '0');
    await pg.click('[data-protocol-id="reset"]'); await pg.click('#playBtn'); await pg.waitForTimeout(3200);
    const live = await level(); const t = await S(pg, () => ({ ctx: window.__synkCalmDebug.getTelemetry().contextState, am: window.__synkCalmDebug.getState().breath.currentAmHz }));
    ok('시작하면 세션의 소리가 난다', live > 0.0005 && t.ctx === 'running' && t.am > 7, `${live.toFixed(4)} ${JSON.stringify(t)}`);
    await pg.click('#primaryActionBtn'); await pg.waitForTimeout(1500);
    const still = await level(500);
    ok('멈추면 소리도 멎는다', still < live * 0.2, still.toFixed(4));
  },

  // 숨을 이끄는 숫자와 글, 물러나는 조작
  async guide({ open, out }) {
    const pg = await open('?mode=reset', 1440, 900, 1);
    await pg.waitForTimeout(900);
    const f0 = await S(pg, () => window.__synkCalmDebug.getFocus());
    for (const id of ['focus', 'sleep']) { await pg.hover(`[data-protocol-id="${id}"]`); await pg.waitForTimeout(120); }
    ok('마우스를 올리기만 해서는 장면이 바뀌지 않는다', await S(pg, () => window.__synkCalmDebug.getFocus()) === f0);
    const dims = await S(pg, () => Array.from(document.querySelectorAll('#scoreDims .dim')).map((n) => n.textContent.replace(/\s+/g, '')).join(' '));
    ok('젤리 아래에 들숨과 날숨의 초가 적힌다', dims === '3초두번들숨 6초날숨', dims);
    await S(pg, () => { // 숫자와 굵기가 바뀔 때마다 적어 둔다
      const [num, phase, count] = ['#kNum', '#kPhase', '#kCount'].map((s) => document.querySelector(s));
      window.seen = [];
      const look = () => { if (window.__synkCalmDebug.getView() === 'session') { const v = window.__synkCalmDebug.getState(); const last = window.seen[window.seen.length - 1]; const now = { n: num.textContent, p: phase.textContent, w: Number(count.style.getPropertyValue('--w')), t: v.elapsedSec }; if (!last || last.n !== now.n || last.p !== now.p) window.seen.push(now); else last.top = Math.max(last.top || 0, now.w); } requestAnimationFrame(look); };
      requestAnimationFrame(look);
    });
    await pg.click('#playBtn'); await pg.waitForTimeout(4300);
    const amb = await S(pg, () => { const at = (s) => { const n = document.querySelector(s); let o = 1; for (let p = n; p && p.classList; p = p.parentElement) o *= Number(getComputedStyle(p).opacity); return o; }; const b = document.querySelector('#primaryActionBtn').getBoundingClientRect(); return { on: document.querySelector('.calm').classList.contains('is-ambient'), top: at('#soundBtn'), act: at('#primaryActionBtn'), clock: at('#timerReadout'), hit: Boolean(document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2)?.closest('#primaryActionBtn')), h: b.height }; });
    // 시작한 뒤 초점이 멈춤 단추에 서므로 마우스로 시작했으면 물러나고, 키보드로 시작했으면 초점이 보이는 동안 남는다
    ok('가만히 두면 위의 조작은 물러나고 멈춤은 그대로 눌린다', amb.on && amb.top < 0.05 && amb.act > 0.95 && amb.clock > 0.4 && amb.hit && amb.h >= 44, JSON.stringify(amb));
    await pg.screenshot({ path: out('g-1.png') });
    await pg.mouse.move(700, 300); await pg.mouse.move(720, 320); await pg.waitForTimeout(500);
    ok('마우스를 움직이면 조작이 돌아온다', await S(pg, () => !document.querySelector('.calm').classList.contains('is-ambient')));
    await pg.waitForTimeout(5200);
    const seen = await S(pg, () => window.seen);
    const say = seen.map((x) => x.n).join(' ');
    ok('숫자가 이 숨에서 남은 초를 하나씩 센다', say.startsWith('2 1 1 6 5 4 3 2 1 2'), say);
    ok('숨이 바뀌면 할 일도 바뀐다', ['천천히 들이마십니다', '한 번 더 깊이 들이마십니다', '한 번 더 짧게 들이마십니다', '길게 내쉽니다'].filter((w) => seen.some((x) => x.p === w)).length >= 3, [...new Set(seen.map((x) => x.p))].join(' / '));
    const full = Math.max(...seen.map((x) => x.top || x.w)); const empty = Math.min(...seen.map((x) => x.w));
    ok('들이마실수록 숫자가 굵어진다', full >= 660 && empty <= 280, `${empty} → ${full}`);
    // 과열 식히기의 단계는 숨이 끝난 자리에서만 넘어간다
    const cut = await S(pg, async () => { const { breathPlan, evaluateBreathState, getProtocol } = await import('./core/index.mjs'); const p = getProtocol('reset'); const { stretch, stages } = breathPlan(p.breathProfile, 180); return stages.slice(1).map((s) => evaluateBreathState(p, s.from * stretch - 0.05, 180).breathValue); });
    ok('단계가 숨 한가운데에서 넘어가지 않는다', cut.length === 2 && cut.every((v) => v < 0.01), cut.map((v) => v.toFixed(4)).join());
  },

  // 더보기 안의 것들: 시간, 끝나면 3분 식히기, 몸 이완 안내, 작동 원리
  async more({ open, out }) {
    const [pg, p2] = await Promise.all([open('?mode=focus&view=session', 1440, 900, 1), open('?mode=recover&view=session', 1440, 900, 1)]);
    await pg.waitForTimeout(900);
    const num = await S(pg, () => [document.querySelector('.calm').dataset.count, document.querySelector('#kNum').textContent, getComputedStyle(document.querySelector('#kCount .unit')).display]);
    ok('초점 모으기는 숨을 세지 않고 남은 시간을 보인다', num[0] === 'clock' && /^(10:00|09:[2-5]\d)$/.test(num[1]) && num[2] === 'none', num.join());
    await press(pg, '#moreBtn'); await pg.waitForTimeout(350);
    const rows = await S(pg, () => ['#autoCooldownSwitch', '#nsdrSwitch', '#touchBreathSwitch'].map((s) => !document.querySelector(s).hidden));
    ok('초점 모으기의 더보기에는 식히기가 있고 몸 이완 안내는 없다', rows.join() === 'true,false,true', rows.join());
    const was = await get(pg, 'autoCooldown'); await pg.click('#autoCooldownSwitch');
    ok('끝나면 3분 식히기를 켜고 끈다', await get(pg, 'autoCooldown') === !was && await S(pg, () => document.querySelector('#autoCooldownSwitch').getAttribute('aria-checked')) === String(!was));
    await pg.click('[data-duration-sec="1500"]'); await pg.waitForTimeout(400);
    ok('시간을 고르면 세션 길이가 바뀐다', await get(pg, 'durationSec') === 1500 && /^2[45]:/.test(await S(pg, () => document.querySelector('#kNum').textContent)), await S(pg, () => document.querySelector('#kNum').textContent));
    await pg.screenshot({ path: out('m-1.png') });
    // 몸 이완 안내. 조작이 물러난 뒤에는 40초마다 잠깐씩만 보이니 마우스로 깨우고 본다
    await p2.mouse.move(400, 300); await p2.mouse.move(420, 320); await p2.waitForTimeout(400);
    const line = await S(p2, () => ({ on: document.querySelector('#guideBlock').classList.contains('is-on'), text: document.querySelector('#guideLine').textContent, phase: document.querySelector('#kPhase').textContent }));
    ok('깊은 이완에서는 몸 이완 안내가 숨 방향 아래에 선다', line.on && line.text.includes('눈꺼풀') && line.phase && line.phase !== line.text, JSON.stringify(line));
    await press(p2, '#moreBtn'); await p2.waitForTimeout(300); await p2.click('#nsdrSwitch'); await p2.waitForTimeout(500);
    const quiet = await S(p2, () => [window.__synkCalmDebug.getState().nsdrEnabled, document.querySelector('.calm').dataset.lines, getComputedStyle(document.querySelector('#guideBlock')).opacity, getComputedStyle(document.querySelector('#guideBlock')).display, document.querySelector('#guideLine').textContent]);
    ok('안내를 끄면 글까지 비고, 다음 안내를 화면 읽기 프로그램에 알릴 자리는 남는다', quiet[0] === false && quiet[1] === '1' && Number(quiet[2]) < 0.05 && quiet[3] === 'block' && quiet[4] === '' && await S(p2, () => document.querySelector('#guideBlock').getAttribute('aria-live')) === 'polite', quiet.join());
    await p2.click('#moreMenu [data-open-sheet="science"]'); await p2.waitForTimeout(700);
    const sci = await S(p2, () => document.querySelector('#scienceModal').innerText);
    ok('작동 원리에 논문의 출처와 꼬리말이 있다', /Lehrer et al\./.test(sci) && sci.includes(await S(p2, async () => (await import('./core/index.mjs')).UX_COPY.scienceFooter)));
    const claims = ['과학적 근거', '입증', '개선', '유의미', '효과', '촉진', '유도', '치료'].filter((w) => sci.includes(w));
    ok('효과를 단정하는 말이 없다', !claims.length, claims.join());
  },

  async records({ open, out }) {
    const pg = await open('?mode=reset', 1440, 900, 1);
    await pg.waitForTimeout(700); await pg.clock.install();
    await S(pg, () => { const d = window.__synkCalmDebug; d.app.enterSession('reset'); });
    await pg.clock.runFor(500); await pg.clock.fastForward(38000); await pg.clock.runFor(300);
    await S(pg, () => window.__synkCalmDebug.session.stop()); await pg.clock.runFor(1500);
    await pg.click('#doneRecordsBtn'); await pg.clock.runFor(1500); await pg.waitForTimeout(300);
    const r = await S(pg, () => ({ open: window.__synkCalmDebug.getOpenDrawer(), days: document.querySelectorAll('.week-day').length, row: document.querySelector('.log .part-hint')?.textContent || '', text: document.querySelector('#recordsDrawer').innerText }));
    ok('끝 화면에서 회복 기록이 열리고 이레가 선다', r.open === 'records' && r.days === 7);
    ok('1분이 안 되는 세션은 초로 적는다', /\/ [34]\d초$/.test(r.row), r.row);
    ok('이번 주 회복 시간과 평균이 있고 연속 기록을 재촉하지 않는다', r.text.includes('이번 주 회복 시간') && r.text.includes('평균') && !r.text.includes('연속'));
    await pg.screenshot({ path: out('h-1.png') });
    await pg.keyboard.press('Tab');
    const read = await S(pg, () => ({ id: document.activeElement.id, weight: getComputedStyle(document.querySelector('#recordsDrawerTitle')).fontWeight }));
    ok('읽기만 하는 시트는 몸에 초점이 서고 제목이 굵어진다', read.id === 'recordsDrawerBody' && Number(read.weight) > 800, JSON.stringify(read));
    await pg.keyboard.press('Tab');
    ok('다시 Tab을 누르면 닫기로 돈다', /sheet-close/.test(await active(pg)), await active(pg));
    // 열린 채 두 번 다시 그린다. 앞서 그린 젤리의 때늦은 일이 새 젤리에 손대면 뒤의 수가 열넷이 된다
    await S(pg, async () => {
      const { sheets } = window.__synkCalmDebug.app;
      window.sets = [0, 0];
      for (const i of [0, 1]) {
        sheets.refreshRecords();
        const { week } = sheets.records;
        const { set } = week;
        week.set = (...a) => { window.sets[i] += 1; return set(...a); };
        await week.loaded;
      }
    });
    await pg.clock.runFor(600);
    const sets = await S(pg, () => window.sets.join());
    ok('다시 그리면 새 젤리만 한 번 차오른다', sets === '0,7', sets);
    await pg.keyboard.press('Escape'); await pg.clock.runFor(900);
    ok('닫으면 기록 단추로 초점이 돌아온다', await S(pg, () => window.__synkCalmDebug.getOpenDrawer()) === null && await active(pg) === 'doneRecordsBtn', await active(pg));
    // 저장한 소리는 첫 화면의 더보기에서도 열린다
    await pg.click('#doneHomeBtn'); await pg.clock.runFor(1200);
    await pg.click('#homeMoreBtn'); await pg.clock.runFor(400);
    // 첫 화면에서 연 사운드 공간은 보이는 장면의 소리를 고친다
    await pg.keyboard.press('Escape'); await pg.click('[data-protocol-id="sleep"]'); await pg.clock.runFor(1200);
    const mixes = () => S(pg, () => { const { storage } = window.__synkCalmDebug; return ['reset', 'sleep'].map((id) => JSON.stringify(storage.getMix(id))); });
    const old = await mixes();
    await pg.click('#homeMoreBtn'); await pg.clock.runFor(400); await pg.click('#homeMenu [data-open-sheet="presets"]'); await pg.clock.runFor(900);
    await S(pg, () => document.querySelector('#soundBars .bar').focus()); await pg.keyboard.press('End');
    await pg.fill('#presetNameInput', '잠들기 전'); await pg.click('#presetSaveBtn'); await pg.clock.runFor(200);
    const fresh = await mixes();
    const saved = await S(pg, () => document.querySelector('#presetList .part-hint').textContent);
    ok('첫 화면에서 고른 장면의 소리가 바뀌고 저장된다', fresh[0] === old[0] && fresh[1] !== old[1] && saved.startsWith('밤의 전환'), saved);
    await pg.keyboard.press('Escape'); await pg.clock.runFor(900); await S(pg, () => document.activeElement.blur()); await pg.keyboard.press('Enter'); await pg.clock.runFor(700);
    const first = await S(pg, () => { const s = window.__synkCalmDebug.getState(); return [s.protocolId, Object.values(s.mix.layers)[0]]; });
    ok('그대로 시작하면 방금 맞춘 소리로 흐른다', first.join() === 'sleep,1', first.join());
    await S(pg, () => window.__synkCalmDebug.app.goHome()); await pg.clock.runFor(900); await pg.click('#homeMoreBtn'); await pg.clock.runFor(400);
    ok('첫 화면의 더보기에는 기록과 저장한 소리가 있다', await S(pg, () => Array.from(document.querySelectorAll('#homeMenu .menu-item')).filter((n) => n.offsetParent).map((n) => n.textContent.trim()).join()) === '회복 기록,저장한 소리');
  },

  // 휴대폰에서 겪는 일: 뒤로 가기, 전화가 끊은 소리, 화면이 꺼진 사이에 다 된 시간
  async phone({ open, out }) {
    const hand = { isMobile: true, hasTouch: true };
    const tap = async (pg, sel) => { const r = await pg.locator(sel).boundingBox(); await pg.touchscreen.tap(r.x + r.width / 2, r.y + r.height / 2); };
    const jelly = (pg) => pg.touchscreen.tap(210, 470);
    const now = (pg) => S(pg, () => { const d = window.__synkCalmDebug; return [d.getView(), d.getOpenDrawer() || '-', d.isMenuOpen() ? '메뉴' : '-', d.getState().status, history.state?.calm || 0].join(' '); });
    const back = async (pg) => { await pg.goBack(); await pg.waitForTimeout(700); };
    const pg = await open('?mode=reset', 390, 844, 2, hand);
    await pg.waitForTimeout(700);
    await tap(pg, '#homeMoreBtn'); await pg.waitForTimeout(500);
    const menu = await now(pg);
    await back(pg);
    ok('뒤로 가면 메뉴만 닫힌다', menu === 'home - 메뉴 idle 1' && await now(pg) === 'home - - idle 0', `${menu} → ${await now(pg)}`);
    await tap(pg, '#homeMoreBtn'); await pg.waitForTimeout(500); await tap(pg, '#homeMenu [data-open-sheet="records"]'); await pg.waitForTimeout(800);
    const records = await now(pg);
    await back(pg);
    ok('뒤로 가면 기록만 닫힌다', records === 'home records - idle 1' && await now(pg) === 'home - - idle 0', `${records} → ${await now(pg)}`);
    await tap(pg, '#playBtn'); await pg.waitForTimeout(900);
    await tap(pg, '#soundBtn'); await pg.waitForTimeout(800);
    const deep = await now(pg);
    await back(pg);
    ok('숨 쉬다 연 소리는 뒤로 가면 닫히고 숨은 이어진다', deep === 'session sound - running 2' && await now(pg) === 'session - - running 1', `${deep} → ${await now(pg)}`);
    // 닫자마자 다시 여는 손님: 앞에서 되돌리던 것이 새로 연 것을 닫지 않는다
    await jelly(pg); await pg.waitForTimeout(400); await tap(pg, '#soundBtn'); await pg.waitForTimeout(700);
    await S(pg, () => { document.querySelector('#soundDrawer .sheet-close').click(); setTimeout(() => document.querySelector('#soundBtn').click(), 1); }); await pg.waitForTimeout(1500);
    ok('닫자마자 다시 연 시트가 그대로 있다', await now(pg) === 'session sound - running 2', await now(pg));
    await back(pg); await back(pg);
    ok('숨 쉬다 뒤로 가면 첫 화면이다', await now(pg) === 'home - - idle 0', await now(pg));
    await tap(pg, '#playBtn'); await pg.waitForTimeout(700); await S(pg, () => window.__synkCalmDebug.session.stop()); await pg.waitForTimeout(700);
    const done = await now(pg);
    await tap(pg, '#doneHomeBtn'); await pg.waitForTimeout(1100);
    ok('끝 화면에서 단추로 나오면 쌓인 칸도 없어진다', done === 'done - - completed 1' && await now(pg) === 'home - - idle 0', `${done} → ${await now(pg)}`);
    await pg.goBack(); await pg.waitForTimeout(400);
    ok('첫 화면에서 뒤로 가면 앱을 나간다', !pg.url().includes('index.html'), pg.url());

    // 사파리에서는 손가락으로 누른 뒤 코드가 옮긴 초점도 :focus-visible이다. 같은 처지를 만들어 단추가 물러나는지 본다
    const p5 = await open('?mode=reset', 390, 844, 2, hand);
    const seen5 = () => S(p5, () => ({ ring: Boolean(document.querySelector('.session :focus-visible')), away: document.querySelector('.calm').classList.contains('is-ambient'), bold: Number(getComputedStyle(document.querySelector('#primaryLabel')).fontWeight) }));
    await p5.waitForTimeout(700); await jelly(p5); await S(p5, () => window.__synkCalmDebug.app.startFocused()); await p5.waitForTimeout(4200);
    const byHand = await seen5(); await p5.keyboard.press('Shift'); await p5.waitForTimeout(4200); const byKey = await seen5();
    ok('손가락으로 시작하면 단추가 물러나고, 글쇠를 쓰면 초점이 보이고 단추가 남는다', byHand.ring && byHand.away && byHand.bold < 800 && byKey.ring && !byKey.away && byKey.bold >= 800, `${JSON.stringify(byHand)} ${JSON.stringify(byKey)}`);

    // 다른 앱으로 가면 첫 화면의 미리 듣기는 쉰다. 돌아오면 다시 난다
    const p4 = await open('?mode=reset', 390, 844, 2, hand);
    const see = async (on) => { await S(p4, (v) => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => !v }); document.dispatchEvent(new Event('visibilitychange')); }, on); await p4.waitForTimeout(500); return S(p4, () => window.__synkCalmDebug.getTelemetry().running); };
    await p4.waitForTimeout(700); const mute = [await see(false), await see(true)];
    await tap(p4, '.scenes [data-idx="2"]'); await p4.waitForTimeout(600); const heardAt = await S(p4, () => window.__synkCalmDebug.getTelemetry().running);
    const gone = await see(false); const again = await see(true);
    await tap(p4, '#previewToggle'); await p4.waitForTimeout(300); const off = [await see(false), await see(true)];
    ok('미리 듣기는 다른 앱에 가 있는 동안 쉬고, 끈 소리는 돌아와도 꺼져 있다', !mute.some(Boolean) && heardAt && !gone && again && !off.some(Boolean), `${mute} / ${heardAt} ${gone} ${again} / ${off}`);

    // 잠금 화면의 멈춤, 이어폰, 전화는 창을 그대로 두고 소리 장치만 세운다
    const p2 = await open('?mode=reset', 390, 844, 2, hand);
    const audio = () => S(p2, () => window.__synkCalmDebug.getTelemetry().contextState);
    const outside = async (what) => { await S(p2, (name) => { window.__device ||= window.__synkCalmDebug.soundEngine.getNodes().masterGain.context; return window.__device[name](); }, what); await p2.waitForTimeout(500); };
    const both = async () => `${await audio()} ${await get(p2, 'status')}`;
    await p2.waitForTimeout(700); await tap(p2, '.scenes [data-idx="0"]'); await p2.waitForTimeout(500);
    await outside('suspend'); const mum = await audio(); await jelly(p2); await p2.waitForTimeout(400); const byTap = await audio();
    await outside('suspend'); await S(p2, () => window.dispatchEvent(new Event('pageshow'))); await p2.waitForTimeout(400);
    ok('끊긴 미리 듣기는 젤리를 누르거나 앱으로 돌아오면 이어진다', mum === 'suspended' && byTap === 'running' && await audio() === 'running', `${mum} → ${byTap}, ${await audio()}`);
    await tap(p2, '#playBtn'); await p2.waitForTimeout(4600);
    const away = await S(p2, () => document.querySelector('.calm').classList.contains('is-ambient'));
    await outside('suspend'); const cut = await both(); const shown = await S(p2, () => [!document.querySelector('.calm').classList.contains('is-ambient'), document.querySelector('#primaryLabel').textContent]);
    ok('밖에서 소리를 멈추면 숨도 멈추고, 물러났던 단추가 돌아온다', away && cut === 'suspended paused' && shown[0] && shown[1] === '이어서 듣기', `${cut} ${shown}`);
    await jelly(p2); await S(p2, () => window.dispatchEvent(new Event('pageshow'))); await p2.waitForTimeout(400); const kept = await both();
    await outside('resume');
    ok('밖에서 다시 틀 때까지 멈춰 있다가 숨과 소리가 함께 이어진다', kept === 'suspended paused' && await both() === 'running running', `${kept} → ${await both()}`);
    await outside('suspend'); await tap(p2, '#primaryActionBtn'); await p2.waitForTimeout(500);
    ok('밖에서 멈춘 숨을 앱에서 이어 할 수 있다', await both() === 'running running', await both());
    await tap(p2, '#primaryActionBtn'); await p2.waitForTimeout(700); await jelly(p2); await p2.waitForTimeout(400);
    ok('손님이 멈춘 소리는 젤리를 눌러도 멈춰 있다', await both() === 'suspended paused', await both());
    await tap(p2, '#primaryActionBtn'); await p2.waitForTimeout(500); await outside('suspend'); await S(p2, () => window.__synkCalmDebug.session.stop()); await p2.waitForTimeout(2400); // 끝날 때 걸어 둔 재우기가 지나간 뒤에 켜진다
    await outside('resume'); const roused = await audio(); await p2.waitForTimeout(2300);
    ok('전화를 받는 사이에 끝낸 숨은 통화가 끝나 장치가 켜져도 도로 잠든다', roused === 'running' && await audio() === 'suspended', `${roused} → ${await audio()}`);

    // 잠금 화면과 미디어 키의 재생 칸. 시간을 안 넘기면 막대와 남은 시간이 비어 보인다
    const p6 = await open('?mode=reset', 390, 844, 2, { ...hand, init: () => {
      const real = MediaSession.prototype.setPositionState; window.__panel = null;
      MediaSession.prototype.setPositionState = function (...a) { window.__panel = a[0] ? [a[0].duration, Math.round(a[0].position), a[0].playbackRate] : null; return real.apply(this, a); };
    } });
    const panel = () => S(p6, () => { const m = navigator.mediaSession; return [m.playbackState, m.metadata?.title, m.metadata?.artwork.length, window.__panel?.join('/') ?? '비움'].join(' '); });
    const picture = () => S(p6, () => navigator.mediaSession.metadata.artwork[0].src);
    await p6.waitForTimeout(700); await tap(p6, '#playBtn'); await p6.waitForTimeout(2600); const started = await panel(); const firstPicture = await picture();
    await S(p6, () => { const { session, app } = window.__synkCalmDebug; session.saveCurrentPreset('밤비'); window.__panel = null; app.applyPreset(session.getPresets()[0]); }); await p6.waitForTimeout(300); const anew = await panel();
    await S(p6, () => { window.__panel = null; }); await p6.waitForTimeout(1200); const steady = await panel(); await p6.waitForTimeout(1400);
    ok('숨 쉬다 저장한 소리를 고르면 재생 칸도 처음부터 세고, 그 뒤로는 기기가 스스로 센다', anew === 'playing 과열 식히기 2 180/0/1' && steady.endsWith('비움'), `${anew} → ${steady}`);
    await S(p6, () => { const { session } = window.__synkCalmDebug; session.pause(); session.setDuration(600); }); await p6.waitForTimeout(300); const held = await panel();
    await S(p6, () => window.__synkCalmDebug.session.stop()); await p6.waitForTimeout(500); const over = await panel();
    ok('재생 칸에 제목과 그림, 길이와 지난 시간이 맞게 서고 끝나면 비운다', started === 'playing 과열 식히기 2 180/0/1' && /^paused 과열 식히기 2 600\/[23]\/1$/.test(held) && over.startsWith('none') && over.endsWith('비움'), `${started} → ${held} → ${over}`);
    // 사파리는 지난 시간을 버리므로 남은 시간을 길이로 받는다. 26판은 잠그고 멈추고 이을 때에만, 그 앞 판은 1초마다
    for (const [name, old] of [['26', false], ['18', true]]) {
      const p7 = await open('?mode=reset', 390, 844, 2, { ...hand, init: `
        Object.defineProperty(navigator, 'audioSession', { configurable: true, value: { type: 'auto' } });
        if (${old}) delete window.URLPattern;
        window.__told = []; MediaSession.prototype.setPositionState = function (a) { window.__told.push(a ? [Math.round(a.duration), a.position] : null); };` });
      const told = () => S(p7, () => { const all = window.__told; window.__told = []; return JSON.stringify(all); });
      await p7.waitForTimeout(700); await tap(p7, '#playBtn'); await p7.waitForTimeout(400); const first = await told();
      await p7.waitForTimeout(4200); const quiet = JSON.parse(await told());
      await S(p7, () => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); }); const locked = JSON.parse(await told()).at(-1);
      await S(p7, () => window.__synkCalmDebug.session.pause()); const stopped = JSON.parse(await told()).at(-1);
      const left = 180 - await get(p7, 'elapsedSec'); const near = (v) => v && v[1] === 0 && Math.abs(v[0] - left) <= 1.5;
      ok(`아이폰 ${name}의 재생 칸은 남은 시간을 길이로 받는다`, first.endsWith('[180,0]]') && (old ? quiet.length >= 3 : !quiet.length) && near(locked) && near(stopped), `${first} ${JSON.stringify(quiet)} ${locked} ${stopped} / ${left.toFixed(1)}`);
      await p7.close();
    }
    const device = () => S(p6, () => window.__synkCalmDebug.getTelemetry().contextState);
    await p6.waitForTimeout(2300); const asleep = await device(); await tap(p6, '#doneHomeBtn'); await p6.waitForTimeout(700);
    ok('숨이 끝나면 소리 장치도 잠들고, 첫 화면으로 가면 다시 깬다', asleep === 'suspended' && await device() === 'running', `${asleep} → ${await device()}`);
    await tap(p6, '#playBtn'); await p6.waitForTimeout(600); const nextPicture = await picture();
    ok('숨을 새로 시작하면 재생 칸의 그림 이름표도 새것이다(사파리는 이름표가 같으면 앞 숨의 제목과 시간을 그대로 둔다)', nextPicture !== firstPicture && nextPicture.split('#')[0] === firstPicture.split('#')[0], `${firstPicture.split('/').pop()} → ${nextPicture.split('/').pop()}`);

    // 화면이 꺼지면 그림은 멈추고 소리는 이어진다. 시간이 다 되면 그 사이에 끝나야 한다
    const p3 = await open('?mode=reset', 390, 844, 2, hand);
    await p3.waitForTimeout(700); await p3.clock.install();
    await S(p3, () => { const d = window.__synkCalmDebug; d.app.enterSession('reset'); d.session.setDuration(180); }); await p3.clock.runFor(1000);
    await S(p3, () => {
      window.requestAnimationFrame = () => 0;
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await p3.clock.runFor(5000);
    const heard = await get(p3, 'elapsedSec'); const bv = await S(p3, () => window.__synkCalmDebug.getTelemetry().breathValue);
    await p3.clock.runFor(2000);
    ok('화면이 꺼진 동안에도 소리가 숨을 따라간다', await S(p3, () => window.__synkCalmDebug.getTelemetry().breathValue) !== bv, `${heard?.toFixed?.(1)}초`);
    await p3.clock.fastForward(172000); await p3.clock.runFor(3000);
    const end = await S(p3, () => { const d = window.__synkCalmDebug; return [d.getView(), d.getState().status, d.soundEngine.isRunning() ? '소리 남' : '소리 멎음', d.getTelemetry().contextState].join(' '); });
    ok('화면이 꺼져 있어도 제시간에 끝나고 소리 장치까지 잠든다', end === 'done completed 소리 멎음 suspended', end);
    await p2.screenshot({ path: out('p-1.png') });
  },

  // 보이는 글: 피하기로 한 표현이 없고, 첫 화면에는 전문어가 없다
  async words({ open }) {
    const pg = await open('?mode=reset&from=platform', 1440, 900, 1);
    await pg.waitForTimeout(800);
    const text = (sel) => S(pg, (s) => Array.from(document.querySelectorAll(s)).map((n) => `${n.innerText} ${n.getAttribute('aria-label') || ''}`).join('\n'), sel);
    const bad = (t, list) => list.filter((w) => t.includes(w));
    const never = ['528Hz', '432Hz', '솔페지오', '해요', '드려요', '봐요', '\u2014', '\u00B7'];
    for (const id of ['reset', 'focus', 'recover', 'sleep']) {
      await pg.click(`[data-protocol-id="${id}"]`); await pg.waitForTimeout(500);
      const home = await text('#stageHome');
      ok(`${id} 첫 화면의 말`, !bad(home, [...never, 'SYNK SHIFT', '바이노럴', '브라운', '핑크', '0.1Hz']).length && home.includes('시작하기'), bad(home, never).join());
      await S(pg, (k) => { const d = window.__synkCalmDebug; d.app.enterSession(k, { immediate: true }); d.app.sheets.show('sound'); }, id); await pg.waitForTimeout(250);
      const sound = await text('#soundDrawer');
      await S(pg, () => window.__synkCalmDebug.app.sheets.show('science')); await pg.waitForTimeout(250);
      const science = await text('#scienceModal');
      await S(pg, () => { const d = window.__synkCalmDebug; d.app.sheets.close(); d.session.stop(); }); await pg.waitForTimeout(400);
      const done = await text('#doneOverlay');
      ok(`${id} 소리, 근거, 끝 화면의 말`, sound.length > 40 && science.length > 80 && done.length > 20 && !bad(sound + science + done, never).length, bad(sound + science + done, never).join());
      await S(pg, () => window.__synkCalmDebug.app.goHome()); await pg.waitForTimeout(300);
    }
  },
};

module.exports = { parts: Object.keys(parts), run: (name, ctx) => { PART = name; flaw = ctx.flaw; return parts[name](ctx); } };
