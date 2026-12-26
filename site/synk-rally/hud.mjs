// 화면 위의 글자. 말은 크게 한 번, 뜻은 작게 그 아래. 상자도 알약도 없이 밤하늘 위에 바로 놓는다.
// 움직임은 모두 step에 넘긴 시각으로만 셈한다. 영상으로 뽑을 때도 똑같이 움직인다.
import { WORDS, text } from './words.mjs';
import { clamp, mix, smooth } from './road.mjs';
import { onPress } from './input.mjs';

const HERE = new URL('./assets/', import.meta.url), WAY = { L: [-1, 0], R: [1, 0], slow: [0, 1], fast: [0, -1] };
/** 0에서 1로, 살짝 넘쳤다가 앉는다 */
const settle = (t, w = 13, z = 0.52) => (t <= 0 ? 0 : 1 - Math.exp(-z * w * t) * Math.cos(w * Math.sqrt(1 - z * z) * t));
const make = (tag, cls, parent, html = '') => { const n = document.createElement(tag); if (cls) n.className = cls; if (html) n.innerHTML = html; parent?.append(n); return n; };
const put = (n, k, v) => { if (n._[k] !== v) { n._[k] = v; n.style[k] = v; } };

const spoken = new WeakMap();
/** 이 자리의 말을 정하고, 되돌리는 손잡이를 돌려준다. 판이 겹쳐 앉았으면 남은 판의 말이 서고, 마지막 판이 나가면 앱이 적어 둔 대로 돌아간다. 안 적어 둔 자리였으면 적은 자취도 남기지 않는다 */
export function speak(el, lang) {
  const on = spoken.get(el) ?? { was: el.getAttribute('lang'), all: [] }, mine = { lang }; spoken.set(el, on); on.all.push(mine); el.lang = lang;
  return () => { if (!on.all.includes(mine)) return; on.all = on.all.filter((q) => q !== mine); if (!on.all.length) spoken.delete(el); const now = on.all.at(-1)?.lang ?? on.was; if (now === null) el.removeAttribute('lang'); else el.setAttribute('lang', now); };
}

export function hud(el, { lang = 'mn', calm = false }) {
  const T = text(lang), box = make('div', 'r-hud', el); box.dataset.phase = 'ready'; const fine = globalThis.matchMedia?.('(pointer: fine)').matches; box._ = {}; const hush = speak(el, lang);
  const pause = make('button', 'r-pause', box, '<i></i><i></i>'), way = make('div', 'r-way', box), say = make('div', 'r-say', box), arrow = make('img', 'r-arrow', say), words = make('div', 'r-words', say), puck = make('div', 'r-puck', box, `<img alt="" src="${new URL('hud-dot.webp', HERE)}">`);
  pause.type = 'button'; pause.setAttribute('aria-label', T('pause')); say.setAttribute('aria-live', 'polite'); arrow.alt = ''; puck.setAttribute('aria-hidden', 'true');
  const start = make('button', 'r-start', box, `<span class="r-title r-ko">말이 켜는 길</span>${lang === 'ko' ? '' : `<span class="r-sub">${T('title')}</span>`}<span class="r-press"><img alt="" src="${new URL('hud-dot.webp', HERE)}"><b>${T('go')}</b><small>${fine ? T('keys') : T('drag')}</small></span>`); start.type = 'button'; const slow = make('p', 'r-wait', box); slow.hidden = true; slow.textContent = T('wait'); slow.setAttribute('role', 'status'); const shut = make('p', 'r-wake', box); shut.hidden = true; shut.textContent = T('wake'); shut.setAttribute('role', 'status');
  const menu = make('div', 'r-menu', box); menu.hidden = true; for (const n of [pause, way, say, arrow, words, puck, start, start.querySelector('img')]) n._ = {};
  const art = {}; for (const k of ['L', 'R', 'slow', 'fast']) { art[k] = new URL(`hud-${k}.webp`, HERE).href; new Image().src = art[k]; }
  let shown = null, came = 0, gone = 0, dir = 'L', T0 = 0, guide = null, guideAt = 0, stitches = [], phase = 'ready', readyAt = 0, leave = 0, reach = 1;

  /** 낱말을 띄운다. list: [{ key, mean }]. 숫자가 붙은 말은 둘을 나란히 놓는다. */
  function word(list, t, { arrow: a = null, dim = false } = {}) {
    const id = JSON.stringify([list, a, dim]); if (shown === id) return; if (shown === null || gone) { came = t; } shown = id; gone = 0; words.replaceChildren(); words.className = `r-words${list.length > 1 ? ' two' : ''}${dim ? ' dim' : ''}`;
    for (const w of list) { const d = make('div', '', words); make('span', 'r-ko', d).textContent = WORDS[w.key].ko; const m = make('span', 'r-mean', d); m.textContent = w.mean || ' '; }
    if (a) { arrow.src = art[a]; dir = a; say.dataset.at = a; } arrow.hidden = !a; say.hidden = false;
  }
  /** 알아들은 말은 그쪽으로 날아가 길이 된다 */
  const fly = (d, t) => { if (shown && !gone) { gone = t; dir = d; leave = 1; } }, hide = (t) => { if (shown && !gone) { gone = t; leave = 0; } };

  return {
    box, start, pause, menu, T, words: say, get tall() { return el.clientHeight > el.clientWidth * 1.05; },
    phase(k, t = 0) { phase = k; box.dataset.phase = k; if (k !== 'ready') readyAt = t; }, word, fly, hide, get showing() { return !!shown && !gone; },
    /** 눌렀는데 목소리가 아직이면 그렇다고 알린다 */
    late(on) { if (slow.hidden === on) slow.hidden = !on; },
    /** 전화가 소리를 잠가 두었으면 톡 한 번이면 열린다고 알린다 */
    locked(on) { if (shut.hidden === on) shut.hidden = !on; },
    guide(k, t) { if (guide !== k) { guide = k; guideAt = t; reach = puck.clientWidth / 66 || 1; } },
    /** 오른쪽 위의 실땀 한 줄. 말 하나가 한 땀이고, 알아들은 땀만 환하다 */
    line(lap, crew = []) { way.replaceChildren(); const n = lap.parts.length; stitches = lap.parts.map(() => make('i', '', way)); stitches.mates = crew.map((c) => { const u = make('u', 'mate', way); u._ = {}; u.style.background = c.dot; return u; }); stitches.dot = make('u', '', way); stitches.dot._ = {}; way.style.setProperty('--n', n); stitches.ends = lap.parts.map((p) => p.s1); stitches.begin = lap.begin; stitches.finish = lap.finish; },
    step(t, g, team = null) {
      if (phase === 'ready') { const im = start.querySelector('img'), b = calm ? 0 : Math.max(0, Math.sin(t * 2.5)) ** 6; put(im, 'transform', `scale(${(1 - b * 0.09).toFixed(3)})`); return; }
      if (shown) {
        const a = calm ? Math.min(1, (t - came) / 0.15) : settle(t - came), k = gone ? clamp((t - gone) / (leave ? 0.34 : 0.22), 0, 1) : 0, [dx, dy] = WAY[dir], e = k * k, W = el.clientWidth;
        put(say, 'opacity', String(+(Math.min(1, (t - came) / 0.09) * (1 - k)).toFixed(3))); put(words, 'transform', `translate(${(dx * e * W * 0.42 * leave).toFixed(1)}px,${(mix(16, 0, a) + dy * e * 90 * leave).toFixed(1)}px) scale(${(mix(0.86, 1, a) * (1 - e * 0.25 * leave)).toFixed(3)})`);
        const nudge = calm || gone ? 0 : Math.max(0, Math.sin((t - came - 0.35) * 5.2)) * Math.exp(-Math.max(0, t - came - 1.6) * 1.2) * 11; put(arrow, 'transform', `translate(${(dx * (nudge + e * W * 0.55 * leave)).toFixed(1)}px,${(dy * (nudge + e * 130 * leave) + mix(16, 0, a)).toFixed(1)}px) scale(${mix(0.7, 1, a).toFixed(3)})`);
        if (k >= 1) { shown = null; gone = 0; say.hidden = true; }
      }
      // 엄지 자국: 눌러서 그쪽으로 미끄러지는 손놀림을 세 번까지 보여 준다
      if (guide) { const u = (t - guideAt) / 1.25, n = Math.floor(u), f = u - n, [dx, dy] = WAY[guide], m = smooth((f - 0.18) / 0.42), o = clamp(f / 0.12, 0, 1) * clamp((1 - f) / 0.2, 0, 1); put(puck, 'opacity', n < 4 ? o.toFixed(3) : '0'); put(puck, 'transform', `translate(calc(-50% + ${(dx * m * 92 * reach).toFixed(1)}px),${(dy * m * 74 * reach).toFixed(1)}px) scale(${mix(1.12, 0.94, clamp(f / 0.16, 0, 1)).toFixed(3)})`); } else put(puck, 'opacity', '0');
      if (g && stitches.length) for (const [i, n] of stitches.entries()) { const r = g.result[i], c = r.level > 0.3 ? 'on' : i < g.ask ? 'off' : i === g.ask && g.talk ? 'now' : ''; if (n.className !== c) n.className = c; }
      if (g && stitches.dot) { const at = clamp((g.s - stitches.begin) / (stitches.finish - stitches.begin), 0, 1); put(stitches.dot, 'left', `${(at * 100).toFixed(1)}%`); team?.cars.forEach((c, i) => { const u = stitches.mates[i]; if (u) put(u, 'left', `${(clamp((c.s - stitches.begin) / (stitches.finish - stitches.begin), 0, 1) * 100).toFixed(1)}%`); }); }
    },
    /** 쉬는 화면 */
    rest(o) {
      const list = make('div', 'r-list'), add = (k, fn, cls = '') => { const b = make('button', cls, list); b.type = 'button'; b.textContent = T(k); onPress(b, fn); return b; }, set = (k, all, now, fn) => { const r = make('div', 'r-set', list); make('span', '', r).textContent = T(k); const d = make('div', '', r); for (const [v, n] of all) { const b = make('button', '', d); b.type = 'button'; b.textContent = T(n); b.setAttribute('aria-pressed', String(v === now)); onPress(b, () => { for (const q of d.children) q.setAttribute('aria-pressed', String(q === b)); fn(v); }); } };
      const first = add('resume', o.onResume, 'main'); set('speed', [['easy', 'easy'], ['normal', 'normal'], ['fast', 'fast']], o.pace, o.onPace); set('sound', [[false, 'on'], [true, 'off']], o.mute, o.onMute); add('restart', o.onRestart, 'rest'); if (o.leave) add('leave', o.onLeave);
      menu.replaceChildren(list); menu.setAttribute('role', 'dialog'); menu.setAttribute('aria-label', T('pause')); const h = document.createElement('h2'); h.textContent = T('pause'); menu.prepend(h); menu.hidden = false; if (o.keyed) first.focus({ preventScroll: true });
    },
    free() { box.remove(); hush(); },
  };
}
