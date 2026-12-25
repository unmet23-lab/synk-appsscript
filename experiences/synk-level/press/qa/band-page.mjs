// 「종이」 띠에 쓸 움직이는 그림. 젤리가 말을 찍으면 종이가 한 줄 올라가고, 다음 빈자리에 다음 말이 찍힌다. 말이 한 바퀴 돌면 처음과 같은 그림이 되어 이음매 없이 이어진다.
// 보기: http://127.0.0.1:5531/qa/band?words=회의,제안,결정&px=118&beat=1400  시작은 band.go()
import { createHand } from '../hand.mjs';
import { inkWord, middle, prepare, printIn, slotOf } from '../paper.mjs';
import { createStage, widthOf } from '../stage.mjs';
import { view } from '../view.mjs';

const ask = new URLSearchParams(location.search), words = (ask.get('words') ?? '회의,제안,결정').split(','), px = Number(ask.get('px') ?? 118), beat = Number(ask.get('beat') ?? 1400), cx = view.w * Number(ask.get('x') ?? .5), cy = view.h * Number(ask.get('y') ?? .5), step = px * 2.05;
const image = new Image(); image.src = '/art/jelly.webp'; await Promise.all([image.decode(), prepare('/art/'), document.fonts.load("800 30px 'Level SUIT'", words.join(''))]);
const stage = await createStage(document.getElementById('ink'), image), hand = createHand(stage), strip = document.getElementById('strip'), wait = (ms) => new Promise((r) => { setTimeout(r, ms); }); stage.rim(view.h * 4, true);
const rows = [], many = 40, wordAt = (i) => words[((i % words.length) + words.length) % words.length];
for (let i = -3; i < many; i += 1) { const word = wordAt(i), slot = slotOf(widthOf(word) + .34); Object.assign(slot.style, { left: `${cx}px`, top: `${cy + i * step}px`, fontSize: `${px}px` }); strip.append(slot); rows[i] = slot; if (i < 0) printIn(slot, word, { ink: inkWord(word, px, { wet: false }) }); }
const move = (from, to, ms) => new Promise((done) => { const t0 = performance.now(), tick = () => { const t = Math.min(1, (performance.now() - t0) / ms), e = 1 - (1 - t) ** 3.4; strip.style.transform = `translate3d(0, ${-(from + (to - from) * e) * step}px, 0)`; if (t < 1) requestAnimationFrame(tick); else done(); }; tick(); });
async function go() {
  for (let i = 0; i < many - 3; i += 1) {
    const t0 = performance.now(), word = wordAt(i), slot = rows[i]; if (i) move(i - 1, i, 420); await wait(i ? 210 : 0);
    const u = px * .86, p = stage.add({ x: cx + px * .5, y: cy + px * 3.1, u, w: px * 2.62, word, px: px * .92, fine: 1.2 }); p.force = .6; p.held.to = 1; await wait(120); slot.dataset.now = '1'; const at = () => ({ x: cx, y: cy });
    await hand.stamp(p, at(), { heavy: 1.5, hold: 250, size: px / p.px, fit: { w: slot.offsetWidth, h: slot.offsetHeight }, onTouch() { delete slot.dataset.now; printIn(slot, word, { ink: inkWord(word, px, { force: .8 }) }); strip.animate([{ marginTop: '0px' }, { marginTop: '5px' }, { marginTop: '0px' }], { duration: 180 }); } });
    hand.peel(p); await wait(Math.max(0, beat - (performance.now() - t0)));
  }
}
globalThis.band = { go, stage, middle, many: words.length, beat }; document.documentElement.dataset.ready = '1';
