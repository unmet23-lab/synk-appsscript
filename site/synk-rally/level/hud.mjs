// 밤하늘 위의 글자. 문장은 목소리에 맞춰 한 낱말씩 떠오르고, 문형만 굵다. 알아들으면 문형은 노란 빛이 되어 차에 앉은 젤리로 빨려 들고 나머지는 어둠에 스민다.
// 글이 없이 목소리만 나올 때도, 위의 앞길 줄이 목소리만큼 떨려 지금이 듣는 때임을 알린다.
// 움직임은 모두 step에 넘긴 시각으로만 셈한다. 영상으로 뽑을 때도 똑같이 움직인다.
import { speak } from '../hud.mjs';
import { text as felt } from '../words.mjs';
import { onPress } from '../input.mjs';
import { clamp, mix, smooth } from '../road.mjs';

const make = (tag, cls, parent, html = '') => { const n = document.createElement(tag); if (cls) n.className = cls; if (html) n.innerHTML = html; parent?.append(n); return n; };
const put = (n, k, v) => { if (n._?.[k] !== v) { (n._ ??= {})[k] = v; n.style[k] = v; } };

const T = {
  title: { ko: '말이 켜는 길', mn: 'Үгээр гэрэлтэх зам', en: 'The road that words light up' }, go: { ko: '톡 눌러 출발', mn: 'Товшоод хөдөл', en: 'Tap to set off' },
  drag: { ko: '들은 대로 손가락으로 끌어요', mn: 'Сонссоныхоо дагуу хуруугаараа чир', en: 'Drag the way you hear' }, keys: { ko: '들은 대로 끌거나 화살표 키', mn: 'Сонссоныхоо дагуу чирэх эсвэл сумтай товч', en: 'Drag the way you hear, or use the arrow keys' },
  again: { ko: '한 번 더', mn: 'Дахиад', en: 'Again' }, next: { ko: '다음 길', mn: 'Дараах', en: 'Next' }, arrive: { ko: '시청까지', mn: 'Хотын захиргаа', en: 'City Hall in' }, full: { ko: '시청까지 모든 길에 불이 켜졌어요', mn: 'Хотын захиргаа хүртэл бүх зам гэрэлтлээ', en: 'Every road to City Hall is lit' },
  tap: { ko: '꺼진 등을 눌러 다시 들어 보세요', mn: 'Унтарсан дэнлүүг дараад дахин сонсоорой', en: 'Tap a dark lantern to hear it again' }, last: { ko: '지난번', mn: 'Өмнөх', en: 'Last time' }, radio: { ko: '교통 방송', mn: 'Замын мэдээ', en: 'Traffic radio' },
};
export const text = (lang) => (k) => (T[k] ? T[k][lang] ?? T[k].en : felt(lang)(k));
const SHAPE = { L: 'M44 24H8M22 10 8 24l14 14', R: 'M4 24h36M26 10l14 14-14 14', slow: 'M24 4v36M10 26l14 14 14-14', fast: 'M24 44V8M10 22 24 8l14 14' };
export const arrow = (k) => `<svg viewBox="0 0 48 48" aria-hidden="true"><path d="${SHAPE[k]}"/></svg>`;
const AIM = { L: [-1, 0], R: [1, 0], slow: [0, 1], fast: [0, -1] };
/** 문장을 낱말로 나누고, 문형이 선 낱말을 굵게 한다 */
export function split(call) { const a = call.ko.indexOf(call.hit), b = a + call.hit.length; let at = 0; return call.ko.split(' ').map((w) => { const s = at; at += w.length + 1; return { w, bold: s < b && s + w.length > a }; }); }
/** 문장을 낱말마다 한 마디로 놓고, 그 마디들을 차례대로 돌려준다. 문형은 여러 낱말이어도 한 덩이로 묶어, 줄 끝에서 갈라지지 않고 함께 다음 줄로 내려간다 */
export function lay(into, call) {
  let knot = null; return split(call).map(({ w, bold }, i) => { if (i) (bold && knot ? knot : into).append(' '); if (!bold) knot = null; else knot ??= make('span', 'l-knot', into); const n = make(bold ? 'b' : 'span', '', knot ?? into); n.textContent = w; return n; });
}
/** 앞길의 줄 한 가닥. 말이 들리는 동안, 그 말이 맡은 구간이 목소리만큼 떨린다 */
const strand = (x, long, w, a, t) => { if (a < 0.015) return `M0 3.5H${w}`; let d = `M0 3.5H${x.toFixed(1)}`; for (let i = 2; i <= long; i += 2) d += `L${(x + i).toFixed(1)} ${(3.5 + a * 10.5 * Math.sin((Math.PI * i) / long) * Math.sin(i * 0.34 - t * 33)).toFixed(2)}`; return `${d}H${w}`; };
const meters = (m) => (m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.max(0, Math.round(m / 10) * 10)} m`);

export function hud(el, { lang = 'mn', calm = false } = {}) {
  const t = text(lang), box = make('div', 'l-hud', el), fine = globalThis.matchMedia?.('(pointer: fine)').matches; box.dataset.phase = 'ready'; const hush = speak(el, lang);
  const pause = make('button', 'l-pause', box, '<i></i><i></i>'), way = make('div', 'l-way', box, '<p><b lang="ko">시청</b><span></span></p><div></div>'), line = way.lastChild, left = way.querySelector('span'), say = make('div', 'l-say', box), who = make('p', 'l-who', say), ko = make('p', 'l-ko', say), mean = make('p', 'l-mean', say), easy = make('p', 'l-easy', say);
  pause.type = 'button'; pause.setAttribute('aria-label', t('pause')); say.setAttribute('aria-live', 'polite'); say.hidden = true; ko.lang = easy.lang = 'ko';
  const start = make('button', 'l-start', box, `<span class="l-title" lang="ko">말이 <b>켜는</b> 길</span>${lang === 'ko' ? '' : `<span class="l-sub">${t('title')}</span>`}<span class="l-press"><b>${t('go')}</b><small>${fine ? t('keys') : t('drag')}</small></span>`); start.type = 'button'; const slow = make('p', 'l-wait', box); slow.hidden = true; slow.textContent = t('wait'); slow.setAttribute('role', 'status'); const shut = make('p', 'l-wake', box); shut.hidden = true; shut.textContent = t('wake'); shut.setAttribute('role', 'status');
  const thumb = make('div', 'l-thumb', box, `<img alt="" src="${new URL('./assets/hand.webp', import.meta.url)}">`); thumb.setAttribute('aria-hidden', 'true'); let lead = null, leadAt = 0, reach = 1;
  const menu = make('div', 'l-menu', box); menu.hidden = true; let phase = 'ready', shown = null, came = 0, gone = 0, pouring = false, words = [], at = [], helped = '', eased = 0, marks = [], total = 1, zero = 0, held = false, aim = null, flight = new Map(), loud = 0, heard_ = 0, about = null, was = 0, span = 0, drawn = '', linger = 0.9, foot = 0, top_ = 0; const sit = () => { top_ = 0; foot = (say.offsetTop + say.offsetHeight) / (el.clientHeight || 1); }, brow = () => (way.offsetTop + way.offsetHeight) / (el.clientHeight || 1);          // 글 상자의 아래끝과 앞길 줄의 아래끝. 풍경은 여기까지 종이로 비워 준다
  const wave = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), string = document.createElementNS('http://www.w3.org/2000/svg', 'path'); wave.append(string); wave.setAttribute('aria-hidden', 'true');
  for (const [e, v] of [['pointerdown', true], ['pointerup', false], ['pointercancel', false], ['pointerleave', false]]) start.addEventListener(e, () => { held = v; });

  return {
    box, start, pause, menu, T: t, get tall() { return el.clientHeight > el.clientWidth * 1.05; }, get held() { return held; }, get showing() { return !!shown && !gone; }, get staying() { return !!shown; }, get foot() { return shown ? foot : (top_ ||= brow()); },
    phase(k) { phase = k; box.dataset.phase = k; held = false; },
    /** 눌렀는데 목소리가 아직이면 그렇다고 알린다 */
    late(on) { if (slow.hidden === on) slow.hidden = !on; },
    /** 전화가 소리를 잠가 두었으면 톡 한 번이면 열린다고 알린다 */
    locked(on) { if (shut.hidden === on) shut.hidden = !on; },
    /** 처음 온 사람에게 손놀림을 보인다: 쥔 젤리 한 알이 눌려 그쪽으로 미끄러진다 */
    guide(k, now) { if (lead !== k) { lead = k; leadAt = now; reach = thumb.clientWidth / 74 || 1; } },
    words: (call) => call.hit,
    line(lap) { line.replaceChildren(wave); span = 0; drawn = ''; zero = lap.begin; total = lap.finish - lap.begin; marks = lap.parts.map((p) => { const i = make('i', '', line); const a = Math.max(p.from, zero); i.style.left = `${((a - zero) / total) * 100}%`; i.style.width = `${((Math.min(p.to, lap.finish) - a) / total) * 100}%`; return i; }); marks.dot = make('u', '', line); },
    clear() { shown = null; gone = 0; say.hidden = true; eased = 0; loud = heard_ = 0; about = null; },
    /** 지금 들리는 목소리의 크기(0..1)와, 그 말이 맡은 구간. 알아들은 구간은 노란 줄로 굳어 더 떨리지 않는다 */
    hear(v, part = null) { heard_ = part ? v : 0; if (part) about = part; },
    /** 문장을 띄운다. heard는 말이 시작된 뒤 몇 초, times는 낱말이 들리는 때([낱말, 시작, 끝]), all이면 한꺼번에 */
    say(call, now, { heard = 0, times = null, all = false, dim = false, form = '', mean: m = '' } = {}) {
      if (shown !== call || gone) {
        shown = call; came = now; gone = 0; pouring = false; eased = 0; helped = ''; easy.hidden = true; say.hidden = false; put(say, 'opacity', '1'); say.classList.toggle('dim', dim); who.textContent = call.who === 'radio' ? t('radio') : ''; ko.replaceChildren(); words = lay(ko, call); at = words.map((_, i) => (all ? now + i * 0.018 : now - heard + (times?.[i]?.[1] ?? i * 0.32)));
      }
      const key = `${call.id}|${form}|${m}`; if (helped !== key) { helped = key; mean.replaceChildren(); mean.hidden = !m; if (m) { make('b', '', mean).textContent = form; mean.firstChild.lang = 'ko'; make('span', '', mean).textContent = m; } sit(); }
    },
    /** 머뭇거리면 같은 말을 쉬운 말과 화살표로 한 번 더 */
    easy(line_, dir, now) { if (eased) return; eased = now; if (!shown || gone) { ko.replaceChildren(); words = []; at = []; mean.hidden = true; who.textContent = ''; shown = 'easy'; came = now; gone = 0; pouring = false; say.hidden = false; put(say, 'opacity', '1'); say.classList.remove('dim'); } easy.innerHTML = `${arrow(dir)}<b>${line_}</b>`; easy.hidden = false; sit(); },
    /** 알아들은 순간. 굵은 문형은 한 벌 더 찍혀 차의 등으로 날아가고, 문장은 stay초 동안 더 읽힌다. to는 차의 번호판 자리가 지금 화면의 어디인지 알려 준다 */
    pour(now, to = null, stay = 0.9) {
      if (!shown || gone) return; gone = now; pouring = true; aim = to; linger = stay; flight.clear(); const bold = words.filter((n) => n.tagName === 'B'), o = el.getBoundingClientRect(), R = bold.map((n) => n.getBoundingClientRect()), gap = R.length ? R[0].height * 0.17 : 0, all = R.reduce((a, r) => a + r.width, gap * (R.length - 1)); let x = -all / 2;
      for (const [i, n] of bold.entries()) { const r = R[i]; const fly = make('i', '', n); fly.textContent = n.textContent; fly.setAttribute('aria-hidden', 'true'); flight.set(n, { fly, x: r.left - o.left + r.width / 2, y: r.top - o.top + r.height / 2, at: x + r.width / 2, all }); x += r.width + gap; }
    }, hide(now) { if (shown && !gone) { gone = now; pouring = false; } },
    step(now, g) {
      if (phase !== 'run' || !g) return;
      if (lead) { const u = (now - leadAt) / 1.25, n = Math.floor(u), f = u - n, [dx, dy] = AIM[lead], m = smooth((f - 0.18) / 0.42), k = clamp(f / 0.16, 0, 1), o = clamp(f / 0.12, 0, 1) * clamp((1 - f) / 0.2, 0, 1); put(thumb, 'opacity', n < 4 ? o.toFixed(3) : '0'); put(thumb, 'transform', `translate(calc(-50% + ${(dx * m * 92 * reach).toFixed(1)}px), ${(dy * m * 74 * reach).toFixed(1)}px) scale(${mix(1.12, 1, k).toFixed(3)}, ${mix(1.12, 0.9, k).toFixed(3)})`); } else put(thumb, 'opacity', '0');
      if (shown) {
        const u = gone ? now - gone : 0, stay = pouring ? linger : 0, off = gone ? smooth(clamp((u - stay) / 0.24, 0, 1)) : 0, dock = pouring ? aim?.() ?? null : null; for (const [i, n] of words.entries()) {
          const a = smooth(clamp((now - at[i] + 0.05) / 0.16, 0, 1)), q = pouring ? flight.get(n) : null; put(n, 'opacity', (a * (1 - off)).toFixed(3)); put(n, 'transform', calm || a >= 1 ? '' : `translateY(${((1 - a) * -7).toFixed(1)}px)`);
          if (q) { const k = dock && !calm ? clamp(u / 0.34, 0, 1) : 1, side = smooth(k), z = dock ? dock.wide / q.all : 1; put(q.fly, 'opacity', (1 - smooth(clamp((k - 0.84) / 0.16, 0, 1))).toFixed(3)); if (dock) put(q.fly, 'transform', `translate(${((dock.x + q.at * z - q.x) * side).toFixed(1)}px, ${((dock.y - q.y) * k ** 2.1).toFixed(1)}px) scale(${mix(1, z, side).toFixed(3)})`); }
        }
        const rest = 1 - off; put(mean, 'opacity', (rest * smooth(clamp((now - Math.max(came, at[0] ?? came) - 0.25) / 0.25, 0, 1))).toFixed(3)); put(who, 'opacity', rest.toFixed(3)); put(easy, 'opacity', (rest * smooth(clamp((now - eased) / 0.16, 0, 1))).toFixed(3));
        if (!pouring && gone) put(say, 'opacity', rest.toFixed(3)); if (gone && u > stay + 0.24) { shown = null; gone = 0; say.hidden = true; }
      }
      for (const [i, n] of marks.entries()) { const r = g.result[i], c = r.level > 0.3 ? 'on' : i < g.ask ? 'off' : ''; if (n.className !== c) n.className = c; }
      const k = clamp((g.s - zero) / total, 0, 1), m = meters(total * (1 - k)); if (left.textContent !== m) left.textContent = m; put(marks.dot, 'left', `${(k * 100).toFixed(2)}%`);
      const dt = clamp(now - was, 0, 0.1); was = now; loud += (heard_ - loud) * (1 - Math.exp(-dt / (heard_ > loud ? 0.03 : 0.11))); if (!span || loud > 0.02) span = line.clientWidth || span; const q = about, a = q ? (Math.max(q.from, zero) - zero) / total : k, b = q ? (Math.min(q.to, zero + total) - zero) / total : k, long = Math.min(span, Math.max(72, (b - a) * span)), d = strand(clamp(((a + b) / 2) * span - long / 2, 0, span - long), long, span, calm ? 0 : loud, now); if (d !== drawn) { string.setAttribute('d', drawn = d); string.setAttribute('stroke-width', (1 + loud * 0.9).toFixed(2)); string.setAttribute('opacity', Math.min(1, 0.24 + loud * 1.6).toFixed(2)); }
    },
    fly() {},
    rest(o) {
      const list = make('div', 'l-list'), add = (k, fn, cls = '') => { const b = make('button', cls, list); b.type = 'button'; b.textContent = t(k); onPress(b, fn); return b; }, set = (k, all, now, fn) => { const r = make('div', 'l-set', list); make('span', '', r).textContent = t(k); const d = make('div', '', r); for (const [v, n] of all) { const b = make('button', '', d); b.type = 'button'; b.textContent = t(n); b.setAttribute('aria-pressed', String(v === now)); onPress(b, () => { for (const q of d.children) q.setAttribute('aria-pressed', String(q === b)); fn(v); }); } };
      const first = add('resume', o.onResume, 'main'); set('speed', [['easy', 'easy'], ['normal', 'normal'], ['fast', 'fast']], o.pace, o.onPace); set('sound', [[false, 'on'], [true, 'off']], o.mute, o.onMute); add('restart', o.onRestart, 'rest'); if (o.leave) add('leave', o.onLeave);
      menu.replaceChildren(list); menu.setAttribute('role', 'dialog'); menu.setAttribute('aria-label', t('pause')); const h = document.createElement('h2'); h.textContent = t('pause'); menu.prepend(h); menu.hidden = false; if (o.keyed) first.focus({ preventScroll: true });
    },
    free() { box.remove(); hush(); },
  };
}
