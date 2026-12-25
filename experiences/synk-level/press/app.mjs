// SYNK LEVEL 새 화면 「꾹」. 말랑한 젤리 속의 말을 종이의 빈자리에 꾹 눌러 찍는다.
// 여기서는 무대, 종이, 손, 소리를 열고 화면을 차례로 부른다. 화면마다 할 일은 async 함수 하나이고, 나가면 GONE으로 풀려난다.
// 셈과 기록은 지금 앱의 lib/을 그대로 쓴다.
import calendarRaw from '../../play-common/topik-calendar.json';
import { readTopikCalendar } from '../../play-common/topik-calendar.mjs';
import { addCopy, chooseLang, glue, LANG_KEY, LANGS, LANG_SHORT, t } from '../copy.mjs';
import STUDY from '../content/study-copy.json';
import { weeks } from '../content/weeks.json';
import { h } from '../dom.mjs';
import { createReporter } from '../lib/level-action.mjs';
import { localDay, today as seoulDay } from '../lib/plan.mjs';
import { KEY, openStore } from '../lib/store.mjs';
import PRESS from './copy.json';
import { createActs } from './acts.mjs';
import { createArcade } from './arcade.mjs';
import { createCheck } from './check.mjs';
import { createDeck } from './deck.mjs';
import { createDoor } from './door.mjs';
import { fileAt } from './files.mjs';
import { createHand } from './hand.mjs';
import { createMenu } from './menu.mjs';
import { createPaper, prepare } from './paper.mjs';
import { createSound, buzz } from './sound.mjs';
import { createStage } from './stage.mjs';
import { createStudy } from './study.mjs';
import { createToday } from './today.mjs';
import { mark } from './marks.mjs';
import { look, rectOf, view } from './view.mjs';
import { createWall } from './wall.mjs';
import { createWay } from './way.mjs';

addCopy(STUDY); addCopy(PRESS);
const $ = (id) => document.getElementById(id), app = $('app'), bar = $('bar'), leaf = $('leaf');
const wide = matchMedia('(min-width: 900px)'), calmed = matchMedia('(prefers-reduced-motion: reduce)');
const keep = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch { /* 저장이 막혀도 이번 화면은 돈다 */ } }, drop(k) { try { localStorage.removeItem(k); } catch { /* 저장이 막힌 곳에는 지울 것도 없다 */ } }, all() { try { return Object.keys(localStorage); } catch { return []; } } };
export const GONE = Symbol('나감'), LOST = 'synk.level.lost';
const quick = { get(k) { try { return sessionStorage.getItem(k); } catch { return null; } }, set(k, v) { try { sessionStorage.setItem(k, v); } catch { /* 없어도 된다 */ } } };

const ui = { lang: chooseLang({ search: location.search, saved: keep.get(LANG_KEY), nav: navigator.language }) };
const store = openStore(), units = [], asked = new URLSearchParams(location.search).get('lang'); if (!keep.get(LANG_KEY) && LANGS.includes(asked)) keep.set(LANG_KEY, asked); // 몽골어 링크로 처음 온 사람은 다음에 주소만 치고 들어와도 몽골어다
const k = {
  ui, store, units, keep, view, wide: () => wide.matches, calm: () => calmed.matches, LANGS, LANG_SHORT,
  calendar: { rounds: readTopikCalendar(calendarRaw)?.pbt ?? [] }, seoulDay, GONE,
  T: (id, vars) => t(ui.lang, id, vars),
  L: (o) => (o ? glue(ui.lang, o[ui.lang] ?? o.ko) : ''),
  raw: (o) => (o ? o[ui.lang] ?? o.ko : ''),
  /** 아이폰 아래쪽의 손잡이 자리 */
  safe: () => parseFloat(getComputedStyle(app).paddingBottom) || 0,
  say: (text) => { $('told').textContent = text; },
  speak(lang) { ui.lang = lang; keep.set(LANG_KEY, lang); dress(); },
  /** 다시 왔을 때 설 화면. 공부를 시작한 사람은 언제나 오늘부터 서고, 그다음은 하다 만 10분 확인, 고른 시험, 확인에서 나온 자리 차례다 */
  home() { const s = store.get(); return s.done.length || s.now ? ['today'] : s.check?.answers.length ? ['check'] : s.plan ? ['today'] : s.seat?.from === 'check' ? ['seat'] : ['door']; },
};
function dress() { document.documentElement.lang = ui.lang; document.title = `${k.T('k_title')} | SYNK LEVEL`; document.querySelector('meta[name=description]')?.setAttribute('content', k.T('k_desc')); }

// ── 기록이 바뀔 때마다 ──
/** 위에서 잠깐 내려왔다 올라가는 한 줄. 하던 것을 막지 않는다 */
const slip = h('p', { id: 'slip', role: 'status', hidden: true }); app.append(slip); let slipped = 0;
k.slip = (text) => { slip.textContent = text; slip.lang = ui.lang; slip.hidden = false; slip.getAnimations().forEach((a) => a.cancel()); if (!k.calm()) slip.animate([{ transform: 'translateY(-101%)' }, { transform: 'none' }], { duration: 320, easing: 'cubic-bezier(.22,1,.36,1)' }); clearTimeout(slipped); slipped = setTimeout(() => { const off = k.calm() ? null : slip.animate([{ transform: 'none' }, { transform: 'translateY(-101%)' }], { duration: 240, easing: 'ease-in' }); (off?.finished ?? Promise.resolve()).then(() => { slip.hidden = true; }, () => {}); }, 4200); };
const report = createReporter(store), put = store.set; let warned = false;
store.set = (patch) => { const now = put(patch); if (!store.kept && !warned) { warned = true; k.slip(k.T('not_saved')); } report(); return now; }; // 저장이 막힌 브라우저면 한 번만 알린다

// ── 휴대폰의 뒤로 단추 ──
/** 돌아갈 데가 있는 동안에만 기록을 한 칸 쌓아 둔다. 뒤로 가면 펼친 종이를 닫거나, 하던 놀이나 화면에서 나오고, 돌아갈 데가 없으면 이 앱을 나간다 */
let back = null, deep = Boolean(history.state?.deep);
const dive = () => { if (!deep && (back || leaf.open || k.arcade?.on)) { deep = true; history.pushState({ deep: true }, ''); } };
Object.defineProperty(k, 'back', { get: () => back, set(to) { back = to; dive(); } });
addEventListener('popstate', () => { if (!deep) return; deep = false; if (leaf.open) k.shut(); else if (k.arcade.on) k.arcade.leave(); else if (back) back(); else { history.back(); return; } setTimeout(dive, 0); });

// ── 나가기 ──
let gone = null;
const fresh = () => { let end; const p = new Promise((_, no) => { end = no; }); p.catch(() => {}); gone = { p, end }; };
/** 나가면 함께 풀려나는 기다림 */
k.until = (p) => Promise.race([p, gone.p]);
k.wait = (ms) => k.until(new Promise((r) => { setTimeout(r, ms); }));
k.leave = () => { k.sound.hush(); k.deck.free(); k.deck.clear(); gone.end(GONE); }; // 놓여 있던 젤리는 떠나는 순간 가라앉는다. 다음 화면이 제 젤리를 놓을 때까지 기다리면 새 종이 위에 남아 보인다

// ── 자리 ──
/** 잉크판의 높이. kind: four 젤리 넷, fit 어간 하나와 어미 넷, one 젤리 하나, talk 고를 말 셋, big 큰 젤리, board 자판, words 띄어 쓰는 자판, tall 긴 글, none 잉크 없이 종이만 */
function edgeOf(kind) {
  const H = view.h - k.safe(), p = !wide.matches, clamp = (a, v, b) => Math.max(a, Math.min(b, v));
  const ink = p ? { four: clamp(236, H * .425, 366), fit: clamp(244, H * .432, 372), one: clamp(152, H * .245, 214), duo: clamp(126, H * .18, 160), talk: clamp(176, H * .262, 226), big: clamp(192, H * .32, 280), board: clamp(246, H * .385, 330), words: clamp(302, H * .445, 380), desk: clamp(302, H * .445, 380), tall: 132, none: 0 }
    : { four: clamp(218, H * .30, 290), fit: clamp(258, H * .37, 336), one: clamp(200, H * .27, 260), duo: clamp(150, H * .205, 190), talk: clamp(200, H * .27, 260), big: clamp(230, H * .32, 300), board: clamp(300, H * .385, 350), words: clamp(300, H * .44, 404), desk: clamp(256, H * .345, 330), tall: 190, none: 0 };
  return Math.round(H - ink[kind]);
}
let kindNow = 'big';
function frame() { look(true); const { w } = view, pw = wide.matches ? Math.min(1080, w - 140) : w; k.stage.st.left = k.dark ? -1e4 : (w - pw) / 2; k.stage.st.right = k.dark ? -9e3 : (w + pw) / 2; app.style.setProperty('--goal', `${edgeOf(kindNow)}px`); }
/** 다음 장을 놓는다. 종이가 끝나는 자리도 함께 옮긴다. trim은 빈틈을 줄이기 앞에, print는 크기가 다 정해진 뒤에 부른다 */
k.lay = async (sheet, kind, { dark = false, trim = null, print = null, brisk = false, ...opts } = {}) => {
  k.dark = dark; frame();
  const first = !k.paper.now, edge = edgeOf(kind); kindNow = kind; app.style.setProperty('--goal', `${edge}px`); k.stage.rim(edge, first || k.calm());
  const fed = k.paper.feed(sheet, { edge, ...opts }); sheet.querySelectorAll('.line').forEach(fit); trim?.(); squeeze(sheet); print?.(); sheet.querySelectorAll('.in, .aside').forEach(follow); await k.until(brisk && !k.calm() ? Promise.race([fed, k.wait(brisk === true ? 130 : brisk)]) : fed); // 종이가 올라오는 동안 젤리도 함께 솟는다
};
/** 작은 휴대폰에서 물음이 조금 넘치면 빈틈과 글자를 차례로 줄여 한 화면에 앉힌다 */
function squeeze(sheet) {
  const box = sheet.querySelector('.in'); if (!box || !/s-(ask|echo|rows|join|hear|today|steps)/.test(sheet.className)) return; const over = () => box.scrollHeight - box.clientHeight > 2;
  sheet.dataset.sizing = '1'; for (let n = 1; n < 4 && over(); n += 1) sheet.dataset.tight = String(n); if (sheet.querySelector('.passage') && over()) sheet.dataset.tight = '1'; // 긴 글은 어차피 밀어 읽으니 글자까지 줄이지 않는다
  void box.offsetHeight; delete sheet.dataset.sizing;
}
/** 아래에 글이 더 있으면 끝을 옅게 해서 밀 수 있다는 것을 보인다 */
function follow(box) {
  if (!box) return; const look = () => box.toggleAttribute('data-more', box.scrollHeight - box.scrollTop - box.clientHeight > 8), size = new ResizeObserver(look);
  box.addEventListener('scroll', look, { passive: true }); const all = () => { size.disconnect(); for (const el of box.children) size.observe(el); look(); }; new MutationObserver(all).observe(box, { childList: true }); all();
}
/** 조금만 줄이면 한 줄이 덜 드는 문장은 줄여서 앉힌다. 낱말 하나만 남는 끝줄을 막는다 */
function fit(el) {
  const full = parseFloat(getComputedStyle(el).fontSize), lines = (px) => { el.style.setProperty('--fs', `${px}px`); return Math.round(el.offsetHeight / (px * 1.56)); }; let best = [full, lines(full)];
  for (const s of [.97, .94, .91, .88, .85]) { const px = Math.round(full * s * 2) / 2; if (px < 21) break; const n = lines(px); if (n < best[1]) best = [px, n]; }
  el.style.setProperty('--fs', `${best[0]}px`);
}
/** 장은 그대로 두고 종이가 끝나는 자리만 옮긴다 */
k.rim = (kind) => { const edge = edgeOf(kind); kindNow = kind; app.style.setProperty('--goal', `${edge}px`); k.paper.now?.style.setProperty('--edge', `${edge}px`); k.stage.rim(edge, k.calm()); };
/** 맞힌 뒤 접히고 있는 줄들의 높이. 곧 비는 자리다 */
k.folding = (sheet) => [...sheet.querySelectorAll('.row[data-off]')].reduce((sum, r) => sum + r.offsetHeight, 0);
/** 풀이가 넘치면 자리를 낸다. 고를 젤리가 남지 않았으면 잉크판을 내리고, 할 일을 알려 주던 줄을 걷고, 그래도 넘치면 빈틈을 줄인다. 글은 있던 자리에서 미끄러진다. 답: 그래도 넘치는지 */
k.yield = (sheet, free) => {
  const inn = sheet.querySelector('.in'), over = () => inn.scrollHeight - inn.clientHeight - k.folding(sheet) > 2; if (!over()) return false; const kids = [...inn.children].filter((el) => !el.classList.contains('top')), was = kids.map((el) => rectOf(el).top);
  if (free && kindNow !== 'one') k.rim('one'); if (over()) sheet.querySelector('.in > .top')?.remove(); if (over() && !sheet.dataset.tight) sheet.dataset.tight = '1'; if (k.calm()) return over();
  kids.forEach((el, i) => { const by = was[i] - rectOf(el).top; if (Math.abs(by) > 1) el.animate([{ transform: `translateY(${by}px)` }, { transform: 'none' }], { duration: 320, easing: 'cubic-bezier(.22,1,.36,1)' }); }); return over();
};
/** 그래도 넘치면 민다. 물음의 글줄이 반만 남지 않게 줄 사이에서 끊고, 맞힌 줄이나 찍은 자리는 가리지 않는다 */
k.reveal = (sheet, box) => {
  const inn = sheet.querySelector('.in'), bar = parseFloat(getComputedStyle(inn).paddingTop) - 6, topOf = (el) => rectOf(el).top - rectOf(inn).top + inn.scrollTop - bar, right = sheet.querySelector('.row[data-right]'), line = sheet.querySelector('h1.line'), slot = line?.querySelector('.slot'), need = inn.scrollHeight - inn.clientHeight - k.folding(sheet); let to = need;
  const tall = line ? parseFloat(getComputedStyle(line).lineHeight) : 0, from = line ? topOf(line) : 0, cut = (most) => { const n = Math.min(most, Math.ceil((need - from) / tall)); return from + n * tall + (n > 0 ? 6 : 0); }; // 6px은 넘긴 줄의 끝자락까지 위 띠 뒤로 숨기는 몫
  if (right) { to = topOf(right) - 10; for (const r of sheet.querySelectorAll('.row')) { if (r === right) break; if (r.dataset.off) to -= r.offsetHeight; } if (line && need > from && need < to) to = Math.min(to, cut(Infinity)); }
  else if (slot && need > from) to = cut(Math.floor((topOf(slot) + rectOf(slot).height / 2 - from) / tall));
  if (to > need) box.style.paddingBottom = `${to - need}px`;
  inn.scrollTo({ top: to, behavior: k.calm() ? 'auto' : 'smooth' });
};
/** 한 장. body는 가운데 글, top은 작은 말 */
k.sheet = (kind, top, body, more = null) => h('section', { class: `sheet s-${kind}`, tabindex: '-1' }, h('div', { class: 'in' }, top ? h('p', { class: 'top', lang: ui.lang }, top) : null, body, more));

/** 위 띠: 왼쪽 닫기, 오른쪽 소리와 몇 째인지 */
k.bar = ({ at = null, of = null, close = null, name = null, tools = [], dark = false, full = false } = {}) => {
  const next = of && bar.dataset.at !== String(at); bar.dataset.at = String(at); bar.hidden = false; delete bar.dataset.gone; bar.toggleAttribute('data-dark', dark); bar.toggleAttribute('data-full', full);
  const sound = h('button', { type: 'button', class: 'tool', 'aria-label': k.T(k.sound.on ? 'k_sound_on' : 'k_sound_off'), onclick: (e) => { const on = k.sound.toggle(); e.currentTarget.replaceChildren(mark(on ? 'sound' : 'mute')); e.currentTarget.setAttribute('aria-label', k.T(on ? 'k_sound_on' : 'k_sound_off')); if (on) { k.sound.open(); k.sound.play('key'); } } }, mark(k.sound.on ? 'sound' : 'mute'));
  bar.replaceChildren(...[close ? h('button', { type: 'button', class: 'tool', 'aria-label': k.T('close'), onclick: close }, mark('close')) : h('span', { class: 'brand' }, h('b', {}, 'SYNK'), ' LEVEL'), name ? h('h1', { class: 'name', lang: ui.lang }, name) : null, h('span', { class: 'gap' }), ...tools, of ? h('span', { class: 'of', 'aria-label': `${at} / ${of}` }, h('b', { 'data-new': next || null }, String(at)), h('span', {}, `/${of}`)) : null, sound].filter(Boolean));
};
/** 종이 한 장을 위에 펼친다(글 다시 보기, 차림) */
k.open = (title, kids, more = null, shut = null, ink = false, lang = 'ko') => {
  leaf.onshut = shut; leaf.toggleAttribute('data-ink', ink); leaf.toggleAttribute('data-full', Boolean(more));
  leaf.replaceChildren(h('div', { class: 'head' }, h('h2', { lang }, title), h('button', { type: 'button', class: 'tool', 'aria-label': k.T('close'), onclick: () => k.shut() }, mark('close'))), ...(more ?? [h('div', { class: 'text' }, kids)]));
  const text = leaf.querySelector('.text'); leaf.removeAttribute('data-past'); if (text) { follow(text); text.addEventListener('scroll', () => leaf.toggleAttribute('data-past', text.scrollTop > 3), { passive: true }); }
  leaf.tabIndex = -1; leaf.showModal(); leaf.focus(); k.sound.play('slide', { gain: .5 }); dive();
};
k.shut = () => { if (leaf.open) leaf.close(); };
leaf.addEventListener('close', () => { k.sound.hush(); const { onshut } = leaf; leaf.onshut = null; onshut?.(); });
leaf.addEventListener('pointerdown', (e) => { if (e.target === leaf) k.shut(); });

// ── 가로로 눕힌 휴대폰 ──
/** 휴대폰을 눕히면 종이와 젤리가 함께 설 자리가 없다. 하던 것은 그대로 두고 세워 달라고만 한다. 세우면 하던 자리가 그대로 돌아온다 */
const lying = matchMedia('(min-width: 540px) and (max-height: 479px)'), turned = h('div', { id: 'turn', role: 'status', hidden: true }); app.append(turned);
function upright() { const flat = lying.matches; if (flat && turned.hidden) { turned.replaceChildren(mark('phone'), h('p', { lang: ui.lang }, k.T(matchMedia('(pointer: coarse)').matches ? 'k_turn' : 'k_taller'))); k.sound.hush(); } turned.hidden = !flat; return !flat; }

// ── 단추 젤리 하나 ──
/** 젤리 하나를 놓고 누를 때까지 기다린다. within이 있으면 그동안 차오르다가 스스로 눌린다. aside가 있으면 그 말을 단 작은 젤리가 아래에 함께 서고, 그것을 누르면 답이 true다 */
k.go = async (word, { lang = ui.lang, big = false, say = null, within = 0, aside = null, even = false } = {}) => {
  const [one, other] = aside && even ? k.deck.lay([{ word, lang, say }, { word: aside, lang }]) : aside ? k.deck.pair({ word, lang, say }, { word: aside, lang }) : k.deck.lay([{ word, lang, say }], { big }); let p = one; if (!within || await k.until(k.deck.charge(p, within)) === 'stay') p = (await k.until(k.deck.press())).pad ?? one;
  if (other) k.deck.melt(p); k.deck.done(p); k.hand.push(p).then(() => k.hand.sink(p)); await k.wait(k.calm() ? 40 : 112); return Boolean(other) && p === other;
};

async function boot() {
  dress();
  const image = new Image(); image.src = fileAt('/art/jelly.webp');
  const coming = Promise.all([image.decode(), prepare(), document.fonts.load("800 30px 'Level Inter'", 'A')]);
  k.sound = createSound({ url: fileAt('/art/foley.wav'), get: () => keep.get('synk.level.sound'), put: (v) => keep.set('synk.level.sound', v) });
  await coming;
  const plain = () => { const was = $('ink'), next = was.cloneNode(); was.replaceWith(next); return createStage(next, image, { flat: true }); }; // 입체를 그리지 못하면 평면으로 그린다
  k.stage = quick.get(LOST) === '2' ? await plain() : await createStage($('ink'), image).catch((e) => { console.warn(e); return plain(); });
  // 휴대폰이 그림판을 거두어 가면(오래 다른 앱을 쓰다 돌아올 때) 하던 걸음에서 다시 연다. 두 번 이어지면 평면으로 바꾼다
  k.stage.st.onlost = () => { const again = () => { quick.set(LOST, quick.get(LOST) === '1' ? '2' : '1'); location.reload(); }; if (document.hidden) document.addEventListener('visibilitychange', again, { once: true }); else again(); };
  k.hand = createHand(k.stage, { sound: k.sound.play, buzz, calm: k.calm, splash: (...at) => k.paper.splash(...at) });
  k.paper = createPaper($('paper'), { sound: k.sound.play, calm: k.calm });
  k.acts = createActs({ sound: k.sound, paper: k.paper, calm: k.calm, buzz });
  k.deck = createDeck({ stage: k.stage, hand: k.hand, box: $('hands'), paper: $('paper'), sound: Object.assign(k.sound.play, { open: k.sound.open }), buzz, wide: k.wide, safe: k.safe });
  addEventListener('pointerdown', (e) => k.sound.open(e.pointerType === 'mouse'), { capture: true }); for (const type of ['pointerup', 'touchend', 'click']) addEventListener(type, () => k.sound.open(true), { capture: true });
  addEventListener('keydown', (e) => { k.sound.open(true); if (e.key === 'Escape' && !leaf.open) k.back?.(); }, { capture: true });
  // 휴대폰 주소창이 접히고 펴질 때는 그대로 두고, 화면을 돌리거나 창의 크기를 바꿨을 때만 다시 놓는다
  frame(); upright(); let late = 0, was = [innerWidth, innerHeight]; addEventListener('resize', () => { clearTimeout(late); late = setTimeout(() => { if (!upright() || (innerWidth === was[0] && Math.abs(innerHeight - was[1]) < 130)) return; was = [innerWidth, innerHeight]; look(true); k.stage.size(); frame(); k.again?.(); }, 160); });
  // 휴대폰을 흔들면 젤리도 함께 출렁인다(허락을 따로 묻지 않는 기기에서만)
  addEventListener('devicemotion', (e) => { const { x, y } = e.acceleration ?? {}; if (k.calm() || !(Math.hypot(x ?? 0, y ?? 0) > 1.4)) return; for (const p of [...k.deck.pads, ...k.deck.keys]) k.stage.jolt(p, y * .011, -x * 5, y * 3); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) k.sound.hush(); else wake(); });
  addEventListener('pageshow', (e) => { if (e.persisted) wake(); }); addEventListener('storage', (e) => { if (e.key === KEY || e.key === null) wake(); });
  addEventListener('offline', () => k.slip(k.T(store.kept ? 'offline' : 'offline_open')));
}
/** 휴대폰은 탭을 며칠씩 켜 둔다. 다시 보일 때 날이 바뀌었거나 다른 창에서 공부했으면 기록을 다시 읽고 오늘을 새로 그린다. 공부하는 중에는 기록만 읽는다 */
let day = localDay();
function wake() { const now = localDay(), fresh = store.refresh(), turned = now !== day; day = now; if ((fresh || turned) && k.where?.[0] === 'today' && !leaf.open && !k.arcade.on) k.again(); }
/** 한글 글꼴. 몽골어와 영어의 첫 장에는 한글이 없어서, 그 장은 이것이 오기 전에 먼저 선다 */
const letters = document.fonts.load("800 30px 'Level SUIT'", '회의').catch(() => {});
/** 열린 단원을 받아 둔다. 문을 여는 데는 필요 없어서 기다리지 않는다. 한 번 놓치면 잠깐 쉬고 다시 받는다. 느린 망에서는 첫 화면에 쓸 그림과 글꼴이 먼저 온다(priority) */
const bring = async (name) => { for (let n = 0; ; n += 1) { try { const res = await fetch(fileAt(`/units/${name}.json`), { priority: 'low' }); if (!res.ok) throw new Error(`${name} ${res.status}`); return await res.json(); } catch (e) { if (n > 1) throw e; await new Promise((r) => { setTimeout(r, 500 + 1200 * n); }); } } };
let packs = null; const pull = () => { packs = Promise.all(weeks.filter((w) => w.state === 'open').map((w) => bring(w.unit))); packs.catch(() => {}); };
/** 단원이 다 올 때까지 기다린다. 끝내 못 받으면 까닭과 다시 받는 젤리를 보인다 */
async function ready() {
  if (!packs) pull();
  while (!units.length) {
    const late = setTimeout(() => { if (!k.paper.now) k.paper.feed(k.sheet('wait', null, h('p', { class: 'lead', lang: ui.lang }, k.T('check_loading'))), { edge: edgeOf('big') }); }, 700);
    try { units.push(...await k.until(packs)); } catch (e) { if (e === GONE) throw e; await k.missed(); pull(); } finally { clearTimeout(late); }
  }
}
/** 못 받았다. 까닭을 보이고 다시 해 보겠다고 할 때까지 기다린다 */
k.missed = async (close = null) => { k.bar({ close }); await k.lay(k.sheet('wait', null, h('p', { class: 'lead', lang: ui.lang, role: 'alert' }, k.T(navigator.onLine ? 'load_fail' : 'offline'))), 'big'); await k.go(k.T('retry')); };
/** 파일 하나를 받아 읽는다. 못 받았거나 꼴이 어긋나면 다시 받게 한다 */
k.fetched = async (url, read, close = null) => { for (;;) { const made = await k.until(fetch(url).then((r) => (r.ok ? r.json() : null)).then((x) => (x ? read(x) : null)).catch(() => null)); if (made) return made; await k.missed(close); } };

const BARE = new Set(['door', 'check', 'seat', 'carry', 'receive', 'reset']); // 단원이 오기 전에도 설 수 있는 화면
const ask = new URLSearchParams(location.search); if (ask.get('at') || ask.has('play') || !BARE.has(k.home()[0])) pull(); // 문으로 들어오는 사람은 첫 장이 놓인 뒤에 받는다
await boot();
k.arcade = createArcade(k); Object.assign(k, { door: createDoor(k), today: createToday(k), way: createWay(k), study: createStudy(k), wall: createWall(k), check: createCheck(k) }, createMenu(k));
document.documentElement.dataset.ready = '1';
globalThis.press = k;
let turn = null;
/** 화면 하나를 돈다. 다음에 설 화면의 이름을 돌려주면 이어서 돈다 */
async function run(name, arg) {
  while (name) {
    fresh(); const mine = turn = {};
    try { if (name !== 'door' || ui.lang === 'ko') await k.until(letters); if (!BARE.has(name)) await ready(); [name, arg] = (await k[name](arg)) ?? []; } catch (e) { if (e !== GONE) throw e; if (turn !== mine) return; [name, arg] = k.after ?? ['today']; k.after = null; }
  }
}
k.jump = (name, arg) => { k.after = [name, arg]; k.leave(); };
/** 창의 크기가 바뀌면 지금 걸음을 새 자리에 다시 놓는다. 게임은 제 크기를 스스로 맞춘다 */
k.again = () => { if (k.arcade.on) return; const [name, arg] = k.where ?? ['today']; k.jump(name, arg); };
// 주소로 바로 연다: ?at=공부&step=걸음, ?play(놀이 고르기)나 ?play=song|road|kitchen(바로 그 놀이)
run(...(ask.get('at') ? ['study', { id: ask.get('at'), from: Number(ask.get('step') ?? 0) }] : ask.has('play') ? ['way', { play: ask.get('play') || null }] : k.received() ? ['receive'] : k.home())); report();
// 첫 장이 그려진 뒤에 소리판을 만들고 손맛 소리와 단원을 받는다. 느린 휴대폰과 느린 망에서도 첫 화면이 먼저 선다
const drawn = (then) => requestAnimationFrame(() => setTimeout(then, 0)); (ui.lang === 'ko' ? letters : Promise.resolve()).then(() => drawn(() => { k.sound.warm(); k.sound.gather(); })); letters.then(() => drawn(() => { if (!packs) pull(); }));
