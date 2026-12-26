// 화면 위의 글: 손님의 말, 낱말의 뜻, 나가기와 소리. 그림은 모두 view/scene.mjs가 그린다.
import { breaks } from './breaks.mjs';

const CSS = `
.kt{position:absolute;inset:0;overflow:hidden;background:#04060d;color:#fff;font-family:"SUIT Variable","SUIT",sans-serif;-webkit-user-select:none;user-select:none;-webkit-tap-highlight-color:transparent;touch-action:none;overscroll-behavior:none}
.kt canvas.kt-stage{position:absolute;inset:0;width:100%;height:100%;display:block;outline:none}
.kt-say{position:absolute;left:var(--l,60px);right:var(--r,60px);top:max(calc(env(safe-area-inset-top,0px) + 4px),var(--say,36px));display:flex;justify-content:center;gap:.26em;text-align:center;font-weight:800;font-size:var(--fs,28px);line-height:1.24;letter-spacing:-.022em;white-space:nowrap;pointer-events:none;opacity:0;transform:translateY(6px);transition:opacity .22s,transform .32s cubic-bezier(.2,.9,.3,1);text-shadow:0 1px 14px rgba(3,6,16,.72)}
.kt-say.on{opacity:1;transform:none}.kt-say.rest{opacity:.62}.kt-say.gone{opacity:0;transition:opacity .5s}.kt-say.gone button{pointer-events:none}
.kt-say span[hidden]{display:none}.wide .kt-say{flex-direction:column;justify-content:flex-start;align-items:flex-start;text-align:left;gap:.08em}.kt-say button{all:unset;display:inline-block;pointer-events:auto;cursor:pointer;color:rgba(255,255,255,.34);transition:color .1s linear;padding:5px 0;margin:-5px 0;-webkit-tap-highlight-color:transparent}
.kt-say button.lit{color:#fff}.kt-say button:focus-visible{outline:2px solid #fff;outline-offset:3px;border-radius:6px}
.kt-gloss{position:absolute;transform:translate(-50%,0);font-family:"Inter Tight Variable","Inter Tight","SUIT Variable",sans-serif;font-weight:560;font-size:16px;line-height:1.25;letter-spacing:-.005em;color:#fff;white-space:nowrap;pointer-events:none;opacity:0;transition:opacity .16s,margin .22s cubic-bezier(.2,.9,.3,1);margin-top:-4px;text-shadow:0 1px 10px rgba(3,6,16,.9)}
.kt-gloss.on{opacity:.92;margin-top:0}
.kt-key{position:absolute;top:calc(env(safe-area-inset-top,0px) + 8px);width:44px;height:44px;display:grid;place-items:center;border:0;background:none;color:#fff;opacity:.62;cursor:pointer;padding:0;transition:opacity .15s,transform .12s}
.kt-key:active{transform:scale(.9)}.kt-key:hover{opacity:1}.kt-key:focus-visible{opacity:1;outline:2px solid #fff;outline-offset:-6px;border-radius:12px}.kt-key svg{width:22px;height:22px;stroke:currentColor;fill:none;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}
.kt-key.kt-leave{left:max(9px,env(safe-area-inset-left,0px));top:calc(env(safe-area-inset-top,0px) + 5px);width:48px;height:48px;opacity:.72;z-index:3}.kt-key.kt-leave:hover{opacity:1}.kt-key.kt-leave svg{width:24px;height:24px;stroke-width:2.5;stroke-linecap:butt}
.kt-live{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
.kt-wall{position:absolute;inset:0;display:none;touch-action:none}.kt-wall.on{display:block}.kt-wall canvas{position:absolute;inset:0;width:100%;height:100%;display:block}
.kt-wall button{all:unset;position:absolute;pointer-events:none}.kt-wall button:focus-visible{outline:2px solid #fff;outline-offset:3px;border-radius:4px}
.kt-wall .kt-more{left:50%;bottom:calc(env(safe-area-inset-bottom,0px) + 8px);transform:translate(-50%,0);pointer-events:auto;cursor:pointer;padding:12px 20px;font-family:"Inter Tight Variable","SUIT Variable",sans-serif;font-weight:600;font-size:16px;line-height:20px;letter-spacing:-.01em;white-space:nowrap;color:#fff;opacity:.74;animation:kt-more .5s ease-out backwards}.kt-wall .kt-more:hover{opacity:1}.kt.ink .kt-more{color:#0a0a0a}@keyframes kt-more{from{opacity:0}}
.kt-wall .kt-note{left:50%;top:50%;transform:translate(-50%,-50%) rotate(-1.4deg);pointer-events:auto;cursor:pointer;box-sizing:border-box;min-width:176px;max-width:76%;padding:32px 26px 34px;background:#fed027;color:#0a0a0a;text-align:center;font-family:"Inter Tight Variable","SUIT Variable",sans-serif;font-weight:800;font-size:27px;line-height:1.2;letter-spacing:-.02em;box-shadow:0 16px 34px rgba(3,6,16,.34);animation:kt-more .3s ease-out backwards}.kt-note small{display:block;font-weight:700;font-size:15px;letter-spacing:-.01em;margin-bottom:9px}
.kt-wall.day{background:#e9e9ea}.kt-day{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;pointer-events:none}.kt-wall.day.on{animation:kt-day .8s ease-out}@keyframes kt-day{from{opacity:0}}
.kt.ink{background:#d8d8d9;color:#0a0a0a}.kt.ink canvas.kt-stage{opacity:0;transition:opacity .28s}.kt.ink.lit canvas.kt-stage{opacity:1}.kt.ink .kt-say{z-index:2}.kt.ink .kt-leave{z-index:3}.kt.ink .kt-wall button:focus-visible{outline-color:#0a0a0a}
.kt.ink .kt-say{display:block;white-space:nowrap;letter-spacing:-.042em;line-height:1.20;text-shadow:none;transform:none;transition:opacity .16s}
.kt.ink.wide .kt-say{text-align:center}.kt.ink .kt-say.gone{opacity:0;transition:opacity 1.5s ease-in}.kt.ink .kt-say button{color:transparent;transition:none}
.kt.ink .kt-say button.lit{color:#0a0a0a;animation:kt-stamp .17s cubic-bezier(.2,.8,.3,1)}
.kt.ink .kt-say button:focus-visible{outline-color:#0a0a0a}
.kt.ink .kt-gloss{color:#0a0a0a;text-shadow:none;font-weight:600}
.kt.ink .kt-key{color:#0a0a0a;opacity:.5}.kt.ink .kt-key:focus-visible{outline-color:#0a0a0a}
@keyframes kt-stamp{0%{transform:scale(1.14);opacity:.2}55%{transform:scale(.975);opacity:1}100%{transform:none}}
@media (prefers-reduced-motion:reduce){.kt.ink .kt-say button.lit{animation:none}.kt-say,.kt-gloss{transition-duration:.01s}}
`;
const TEXT = { leave: { mn: 'Буцах', en: 'Leave', ko: '나가기' }, stage: { mn: 'Шөнийн гудамжны хоолны газар. Үйлчлүүлэгчийн хэлснээр хоол хийнэ.', en: 'A night food stall. Cook what the guest asks for.', ko: '밤의 포장마차. 손님이 말한 대로 만든다.' }, call: { mn: 'Утсаар захиалга авдаг гал тогоо. Сонссоноороо хоол хийнэ.', en: 'A kitchen that takes phone orders. Cook what the caller asks for.', ko: '전화로 주문을 받는 부엌. 들은 대로 만든다.' } };
const svg = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;

export class Hud {
  constructor(el, { lang = 'mn', gloss, onWord, onLeave, onMute, mute, ink = false }) {
    this.lang = TEXT.leave[lang] ? lang : 'en'; this.ink = ink; this.gloss = gloss; this.onWord = onWord; if (!document.getElementById('kt-css')) document.head.append(Object.assign(document.createElement('style'), { id: 'kt-css', textContent: CSS }));
    const root = this.root = document.createElement('div'); root.className = ink ? 'kt ink' : 'kt'; const T = (k) => TEXT[ink && k === 'stage' ? 'call' : k][this.lang];
    root.innerHTML = `<canvas class="kt-stage" tabindex="0" role="application" aria-label="${T('stage')}"></canvas><div class="kt-say" lang="ko"></div><div class="kt-gloss" lang="${this.lang}"></div><button class="kt-key kt-leave" aria-label="${T('leave')}">${svg('<path d="M4.93 4.93l14.14 14.14M19.07 4.93L4.93 19.07"/>')}</button><div class="kt-live" aria-live="polite" lang="ko"></div>`;
    el.append(root); const q = (s) => root.querySelector(s); this.canvas = q('canvas'); this.say_ = q('.kt-say'); this.gl_ = q('.kt-gloss'); this.live = q('.kt-live'); q('.kt-leave').onclick = () => onLeave(); this.muted = !!mute; root.addEventListener('keydown', (e) => { if (e.key === 'm' || e.key === 'M' || e.key === 'ㅡ') onMute(this.muted = !this.muted); });
    this.words = []; this.t = 0; this.until = 0;
  }

  /** 화면 크기에 맞춘다. 세로 화면은 두 전구 사이, 가로 화면은 손님의 오른쪽 어두운 골목이 글자리다 */
  size(w, h, { left = 0.17, right = 0.17, top = null, tall = 9e9 } = {}) {
    const wide = this.wide = w / h > 0.8, fs = this.ink ? (wide ? Math.min(48, h * 0.052, w * 0.031) : Math.min(36, w * 0.082)) : wide ? Math.min(46, h * 0.048) : Math.min(30, w * 0.0725); this.fs = fs; this.tall = tall; this.box = [w * left, w * (1 - right)]; const r = this.root.style; r.setProperty('--fs', fs.toFixed(1) + 'px'); r.setProperty('--say', (top ?? h * 0.042).toFixed(0) + 'px'); r.setProperty('--l', (w * left).toFixed(0) + 'px'); r.setProperty('--r', (w * right).toFixed(0) + 'px'); this.root.classList.toggle('wide', wide); if (this.words.length) this.fit();
  }
  /** 글줄의 아래 끝(px). 무대가 이만큼은 비워 둔다 */
  get foot() { const s = getComputedStyle(this.say_); return parseFloat(s.top) + this.fs * 1.24; }

  /** 손님의 말. 문장마다 갈아 보이고, 낱말은 목소리를 따라 켜진다. 남겨 둘 말(keep)은 마지막에 인사를 뺀 모두를 다시 세운다 */
  say(text, { cues = null, seconds = 2, keep = true } = {}) {
    if (this.ink) text = text.replace(/!/g, '.'); const parts = text.split(' '), n = parts.map((p) => [...p].length + 1), all = n.reduce((a, b) => a + b, 0); let acc = 0, end = true, line = null; this.say_.textContent = ''; this.hideGloss(); this.lines = [];
    this.words = parts.map((p, i) => {
      const at = cues?.length === parts.length * 2 ? cues[i * 2] : (acc / all) * seconds; acc += n[i]; const b = document.createElement('button'); b.type = 'button'; b.textContent = p; b.onclick = (e) => { e.stopPropagation(); this.tapWord(b, p, i, parts); };
      if (end) { line = document.createElement('span'); this.say_.append(line); this.lines.push({ el: line, at, hello: /^(안녕하세요|삐빅)[!.?…]*$/.test(p) }); } else line.append(' '); end = /[.!?]$/.test(p); if (!end) this.lines.at(-1).hello = false; line.append(b); return { b, at, p };
    });
    // 짧은 감탄이나 인사는 다음 말과 갈라 두되, 나머지 말이 한 줄에 들면 함께 둔다
    this.t = 0; this.live.textContent = text; this.keep = keep; this.until = seconds + (keep ? 9e9 : 0.55); this.whole = seconds + 0.15; this.fit(); this.say_.className = 'kt-say on'; this.show(0);
  }
  /** 팻말로 말하는 손님: 화면 글은 비우고 읽어 주는 기기에만 알린다. 손님을 누르면 그때 글로 띄운다 */
  quiet(text) { this.hide(); this.live.textContent = text; }
  /** 한 줄에 들도록 글자 크기를 맞춘다. 모두 한 줄에 들면 문장을 나누지 않는다 */
  fit() {
    if (this.ink) return this.fitInk();
    const L = this.lines, room = this.box[1] - this.box[0]; this.say_.style.fontSize = ''; for (const l of L) l.el.hidden = false; const w = (l) => l.el.offsetWidth, gap = this.fs * 0.26, wide = (B) => B.reduce((a, l) => a + w(l), 0) + gap * (B.length - 1), some = L.filter((l) => !l.hello), body = (this.wide ? L.length < 3 : wide(L) <= room * 1.06) || !some.length ? L : some, sum = wide(body);
    this.body = body; this.joined = !this.wide && sum <= room * 1.12; const widest = Math.max(...L.map(w)), k = this.wide ? 1 : Math.min(1, room / (this.joined ? sum : widest)); this.say_.style.fontSize = `${(this.fs * Math.max(0.74, k)).toFixed(1)}px`; this.say_.style.marginTop = this.wide && body.length > 2 ? `${((2 - body.length) * this.fs * 1.32).toFixed(0)}px` : ''; this.show(this.now ?? 0);          // 가로 화면은 두 줄까지가 그릇 위다. 더 길면 위로 올린다
  }
  /** 흰 부엌의 글은 크게 여러 줄로 선다. 말의 토막에서 꺾고, 자리에 넘치거나 한 덩이가 갈라지겠으면 글자를 조금 줄인다 */
  fitInk() {
    const { say_: S, lines: L, fs } = this, room = this.box[1] - this.box[0]; S.style.fontSize = `${fs.toFixed(1)}px`; S.style.marginTop = ''; for (const l of L) { l.el.hidden = false; for (const b of l.el.querySelectorAll('br')) b.remove(); }
    const M = L.map((l) => { const B = [...l.el.children], w = B.map((b) => b.offsetWidth); return { B, p: B.map((b) => b.textContent), w, gap: B.length > 1 ? (l.el.offsetWidth - w.reduce((a, x) => a + x, 0)) / (B.length - 1) : 0 }; }); let best = null;
    for (let i = 0; i < 9; i++) { const k = 0.94 ** i, R = M.map((m) => breaks(m.p, m.w.map((x) => x * k), m.gap * k, room)), over = Math.max(...R.map((r) => r.at.length + 1)) * fs * k * 1.20 > this.tall + 1, c = R.reduce((a, r) => a + r.c, 0) + 0.9 * i * R.length + (over ? 1e4 : 0); if (!best || c < best.c) best = { R, k, c }; }
    S.style.fontSize = `${(fs * best.k).toFixed(1)}px`; M.forEach((m, j) => { for (const i of best.R[j].at) m.B[i].before(document.createElement('br')); }); this.body = L; this.joined = false; this.show(this.now ?? 0);
  }
  show(i) { this.now = i; const L = this.lines, one = !this.ink && this.wide || (this.joined && this.body.includes(L[i])); L.forEach((l, j) => { l.el.hidden = !(j === i || (one && this.body.includes(l) && this.body.includes(L[i]))); }); }
  hide() { if (this.say_.classList.contains('on')) this.say_.className = 'kt-say on gone'; this.hideGloss(); }

  tapWord(b, p, i, parts) { const g = this.gloss(p, i, parts); this.onWord?.(g?.ko ?? p); if (!g) { this.hideGloss(); return; } const r = b.getBoundingClientRect(), o = this.root.getBoundingClientRect(), s = this.say_.getBoundingClientRect(); this.gl_.textContent = g.mean; this.gl_.style.top = `${s.bottom - o.top + 3}px`; this.gl_.style.left = '0px'; const w = this.gl_.offsetWidth / 2 + 12; this.gl_.style.left = `${Math.max(w, Math.min(o.width - w, r.left - o.left + r.width / 2))}px`; this.gl_.classList.add('on'); this.glossEnd = this.t + 3.6; for (const x of this.words) x.b.classList.toggle('lit', x.b === b || this.t > x.at); }
  hideGloss() { this.gl_.classList.remove('on'); this.glossEnd = 0; }

  tick(dt) { this.t += dt; if (this.lines?.length > 1) { let i = 0; this.lines.forEach((l, j) => { if (this.t >= l.at - 0.04) i = j; }); if (i !== this.now) this.show(i); } for (const w of this.words) if (!w.on && this.t >= w.at) { w.on = true; w.b.classList.add('lit'); } if (this.words.length && this.t > this.until && this.say_.classList.contains('on') && !this.say_.classList.contains('gone')) this.hide(); if (this.glossEnd && this.t > this.glossEnd) this.hideGloss(); }

  remove() { this.root.remove(); }
}
