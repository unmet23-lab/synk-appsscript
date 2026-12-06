// 차례별 판 그리기. 상태는 엔진이 쥐고, 여기는 view(state)를 받아 DOM만 만든다.
// style 속성 대신 클래스와 CSS 변수(setProperty)만 쓴다(CSP 'self').
import { UI, tx, money, meaning, meanLang } from './cafe-i18n.mjs';
import { hallSvg, counterSvg } from './cafe-stage.mjs';

/* ------------------------------------------------------------ 작은 도구 */

export function h(tag, props, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'vars') for (const [n, val] of Object.entries(v)) el.style.setProperty(n, String(val));
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, String(v));
  }
  for (const c of children.flat(Infinity)) {
    if (c == null || c === false || c === '') continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

const koP = (line, cls = 'ko') => h('p', { class: cls, lang: 'ko' }, line.ko);
/** 한국어 줄의 뜻. 몽골어 화면은 몽골어 뜻을, 영어와 한국어 화면은 영어 뜻을 편다(cafe-i18n.mjs의 meaning). */
const meanP = (line, L, cls = 'mean') => {
  const m = meaning(line, L);
  return h('p', { class: cls, lang: m.lang }, m.text);
};

/** 한국어 아래에 작게 붙는 뜻. 한국어 화면에서는 붙이지 않는다. */
function subMean(item, L, lead = '') {
  if (L === 'ko' || !item) return null;
  const m = meaning(item, L);
  return m.text ? h('small', { class: 'sub', lang: m.lang }, `${lead}${m.text}`) : null;
}

function btn(label, onClick, { kind = 'secondary', disabled = false, k = null, cls = '', lang = null, title = null } = {}) {
  return h('button', { type: 'button', class: `btn btn-${kind} ${cls}`.trim(), disabled, 'data-k': k, lang, title, onclick: disabled ? null : onClick }, label);
}

/** 화면 언어가 한국어가 아니면 한국어 이름 아래에 그 화면 말의 뜻을 작게 붙인다(이름표, 메뉴, 꾸미기 물건). */
function nameWithSub(item, lang) {
  return [h('span', { class: 'nm', lang: 'ko' }, item.ko), subMean(item, lang)];
}

const personName = (p, lang) => (p ? tx(p, lang) : '');

/* ------------------------------------------------------------ 젤리 홈(고르는 줄) */

const jellyAt = new Map();

/**
 * 회색 홈 하나 안에 고른 칸만 말랑한 흰 알약이 뜬다. 누르면 앞쪽 끝이 먼저 닿으며 옮겨 간다.
 * @param {string} name 줄 이름(움직임을 이어 가는 열쇠)
 * @param {{id:string, picked:boolean, label:any, k?:string}[]} options
 */
export function jelly(name, label, options, onPick, { vertical = false, cls = '' } = {}) {
  // 하나를 고르는 단추 묶음. 방향키로 옮기는 라디오 대신, 눌린 칸을 aria-pressed로 알리는 보통 단추를 쓴다.
  const track = h('div', { class: `jelly-track ${vertical ? 'vertical' : ''} ${cls}`.trim(), role: 'group', 'aria-label': label, 'data-jelly': name });
  const thumb = h('span', { class: 'jelly', 'aria-hidden': 'true' });
  track.append(thumb);
  for (const o of options) {
    track.append(h('button', {
      type: 'button', 'aria-pressed': String(!!o.picked), class: `seg${o.picked ? ' on' : ''}`, 'data-k': o.k || `${name}:${o.id}`,
      onclick: () => onPick(o.id),
    }, o.label));
  }
  return track;
}

/**
 * 그린 뒤에 젤리 알약 자리를 맞춘다. 글꼴이 늦게 오거나 창 크기가 바뀌면 다시 부른다.
 * 줄을 가로지르는 쪽 크기(가로줄의 높이, 세로줄의 너비)는 style.css가 홈 안쪽에 맞추고, 여기서는 줄 방향의 자리와 길이만 잰다.
 */
export function placeJellies(root, reduced) {
  for (const track of root.querySelectorAll('[data-jelly]')) {
    const name = track.dataset.jelly;
    const thumb = track.querySelector('.jelly');
    const on = track.querySelector('.seg.on');
    if (!on) {
      thumb.classList.add('hide');
      jellyAt.delete(name);
      continue;
    }
    const vertical = track.classList.contains('vertical');
    const to = vertical ? { at: on.offsetTop, len: on.offsetHeight } : { at: on.offsetLeft, len: on.offsetWidth };
    const from = jellyAt.get(name);
    const side = vertical ? 'height' : 'width';
    thumb.style.setProperty('transform', vertical ? `translateY(${to.at}px)` : `translateX(${to.at}px)`);
    thumb.style.setProperty(side, `${to.len}px`);
    track.classList.add('placed');
    if (from && !reduced && thumb.animate && (from.at !== to.at || from.len !== to.len)) {
      const L = (a, b, t) => a + (b - a) * t;
      if (!vertical) {
        const right = to.at > from.at;
        const l = right ? L(from.at, to.at, 0.22) : L(from.at, to.at, 0.78);
        const r = right ? L(from.at + from.len, to.at + to.len, 0.78) : L(from.at + from.len, to.at + to.len, 0.22);
        thumb.animate([
          { transform: `translateX(${from.at}px) scaleY(1)`, width: `${from.len}px` },
          { transform: `translateX(${l}px) scaleY(.88)`, width: `${r - l}px`, offset: 0.45 },
          { transform: `translateX(${to.at}px) scaleY(1.05)`, width: `${to.len}px`, offset: 0.78 },
          { transform: `translateX(${to.at}px) scaleY(1)`, width: `${to.len}px` },
        ], { duration: 480, easing: 'cubic-bezier(.3,.7,.25,1)' });
      } else {
        thumb.animate([
          { transform: `translateY(${from.at}px) scaleX(1)`, height: `${from.len}px` },
          { transform: `translateY(${L(from.at, to.at, 0.6)}px) scaleX(.96)`, height: `${L(from.len, to.len, 0.6)}px`, offset: 0.5 },
          { transform: `translateY(${to.at}px) scaleX(1)`, height: `${to.len}px` },
        ], { duration: 420, easing: 'cubic-bezier(.3,.7,.25,1)' });
      }
    }
    jellyAt.set(name, to);
  }
}

/* ------------------------------------------------------------ 틀 */

export function mount(root) {
  root.textContent = '';
  const els = {
    root,
    top: h('header', { class: 'top' }),
    main: h('main', { class: 'main' }),
    stageCol: h('section', { class: 'stage-col', 'aria-label': 'stage' }),
    stage: h('div', { class: 'stage', 'data-view': 'hall' }),
    hall: h('div', { class: 'scene scene-hall' }),
    counter: h('div', { class: 'scene scene-counter' }),
    arrival: h('div', { class: 'arrival', hidden: true }),
    subs: h('div', { class: 'subs', 'aria-live': 'polite' }),
    panel: h('section', { class: 'panel' }),
    dialog: h('dialog', { class: 'sheet', 'aria-labelledby': 'notebook-title' }),
    cache: { hallKey: '', counterKey: '', subsKey: '', subsMean: '', phase: '', conv: '', decor: null },
  };
  els.stage.append(els.hall, els.counter);
  els.stageCol.append(els.stage, els.subs);
  els.main.append(els.stageCol, els.panel);
  root.append(els.top, els.main, els.arrival, els.dialog);
  return els;
}

export function paint(els, v, ctx) {
  const lang = ctx.lang;
  els.root.dataset.phase = v.phase;
  els.root.dataset.lang = lang;
  document.documentElement.lang = lang;
  els.stageCol.setAttribute('aria-label', tx(UI.stageLabel, lang));
  paintTop(els, v, ctx);
  paintStage(els, v, ctx);
  paintSubs(els, v, ctx);
  paintArrival(els, v, ctx);
  paintPanel(els, v, ctx);
  paintDialog(els, v, ctx);
  els.cache.phase = v.phase;
}

/* ------------------------------------------------------------ 위 띠 */

function paintTop(els, v, ctx) {
  const L = ctx.lang;
  const top = els.top;
  top.textContent = '';
  top.append(
    h('div', { class: 'top-day' },
      h('strong', { class: 'day' }, tx(UI.dayN(v.day), L)),
      h('span', { class: 'weather' }, tx(v.weather, L))),
    h('div', { class: 'top-tags' },
      h('span', { class: 'tag-ko' }, tx(UI.tagStudent, L)),
      h('span', { class: 'tag-ko' }, tx(UI.tagShift, L))),
    h('div', { class: 'top-tools' },
      // 좁은 화면에서는 글자를 숨기므로 읽기 이름을 따로 단다.
      h('button', { type: 'button', class: 'tool', 'data-k': 'tool:notebook', 'aria-haspopup': 'dialog', 'aria-label': tx(UI.notebook, L), title: tx(UI.notebook, L), onclick: () => ctx.openNotebook() },
        icon('book'), h('span', { class: 'tool-label' }, tx(UI.notebook, L))),
      h('button', { type: 'button', class: 'tool', 'data-k': 'tool:sound', 'aria-pressed': String(ctx.soundOn), 'aria-label': tx(UI.sound, L), title: tx(ctx.soundOn ? UI.soundOn : UI.soundOff, L), onclick: () => ctx.toggleSound() },
        icon(ctx.soundOn ? 'sound' : 'mute')),
      jelly('lang', tx(UI.langLabel, L), [
        { id: 'en', picked: L === 'en', label: 'EN' },
        { id: 'mn', picked: L === 'mn', label: h('span', { lang: 'mn' }, 'Монгол') },
        { id: 'ko', picked: L === 'ko', label: h('span', { lang: 'ko' }, '한국어') },
      ], (id) => ctx.setLang(id), { cls: 'lang' })),
  );
}

function icon(name) {
  const paths = {
    book: '<path d="M5 4.5h9.5a2 2 0 0 1 2 2V20H7a2 2 0 0 1-2-2z"/><path d="M5 18a2 2 0 0 1 2-2h9.5"/>',
    sound: '<path d="M4 9.5h3.5L12 6v12l-4.5-3.5H4z"/><path d="M15.5 9a4 4 0 0 1 0 6"/><path d="M18 6.5a7.5 7.5 0 0 1 0 11"/>',
    mute: '<path d="M4 9.5h3.5L12 6v12l-4.5-3.5H4z"/><path d="M16 10l4 4M20 10l-4 4"/>',
    arrow: '<path d="M5 12h13"/><path d="M13 7l5 5-5 5"/>',
  };
  const span = h('span', { class: 'ico', 'aria-hidden': 'true' });
  span.innerHTML = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${paths[name]}</svg>`;
  return span;
}

/* ------------------------------------------------------------ 무대 */

const DURING = new Set(['hall', 'arrival']);

function paintStage(els, v, ctx) {
  const mode = v.phase === 'counter' || v.phase === 'afterhours' ? 'counter' : 'hall';
  els.stage.dataset.view = mode;
  els.stage.classList.toggle('blurred', v.phase === 'arrival');
  const closed = !['open', 'hall', 'arrival', 'counter'].includes(v.phase);
  const prevDecor = els.cache.decor;
  const changed = prevDecor ? Object.keys(v.decor).filter((k) => prevDecor[k] !== v.decor[k]) : [];
  if (prevDecor && !prevDecor.terraceOpen && v.unlocked.terrace) changed.push('terrace');
  els.cache.decor = { ...v.decor, terraceOpen: !!v.unlocked.terrace };

  const bonus = v.hall?.bonus && v.hall.beat === 0 ? v.hall.bonus.figure : null;
  const hallOpts = {
    weather: v.weather.id, decor: v.decor, unlocked: v.unlocked,
    silhouettes: DURING.has(v.phase) || mode === 'counter' ? v.silhouettes : [],
    menu: v.menuToday.map((m) => m.ko), bonus, closed, id: 'h',
    // 꾸미기에서는 휴대폰의 낮은 무대가 오른쪽 칠판을 반만 잘라 보이므로 왼쪽(창, 간판, 의자)에 맞춘다
    align: v.phase === 'shop' ? 'xMinYMid' : 'xMidYMid',
  };
  const hallKey = JSON.stringify(hallOpts);
  if (hallKey !== els.cache.hallKey) {
    els.hall.innerHTML = hallSvg(hallOpts);
    els.cache.hallKey = hallKey;
    markFresh(els.hall, changed, ctx);
  }
  if (mode === 'counter') {
    const c = v.counter;
    const opts = { weather: v.weather.id, decor: v.decor, unlocked: v.unlocked, figure: c.who?.figure || null, setting: c.setting, cup: !!c.finished, id: 'c' };
    const key = JSON.stringify(opts);
    if (key !== els.cache.counterKey) {
      els.counter.innerHTML = counterSvg(opts);
      if (els.cache.conv !== c.conv) els.counter.querySelector('.guest')?.classList.add('enter');
      els.cache.counterKey = key;
      els.cache.conv = c.conv;
    }
  } else {
    els.cache.conv = '';
  }
}

function markFresh(scope, slots, ctx) {
  if (ctx.reduced) return;
  for (const slot of slots) for (const el of scope.querySelectorAll(`.decor[data-slot="${slot}"]`)) el.classList.add('fresh');
}

/* ------------------------------------------------------------ 자막 */

function subsFor(v) {
  if (v.phase === 'hall') {
    return (v.hall.lines || []).map((x) => ({ kind: 'main', tag: x.who ? x.who.tag : UI.insideTag, line: x.line }));
  }
  if (v.phase === 'counter' || v.phase === 'afterhours') {
    const c = v.counter;
    const tag = c.who?.tag || '';
    if (c.finished) return c.lead ? [{ kind: 'main', tag, line: c.lead }] : [];
    const out = [];
    if (c.react) {
      // 질문은 이미 다 나온 줄이다(still). 손님이 되묻거나 기다려 주는 동안 읽던 문장이 사라졌다 다시 나오지 않는다.
      out.push({ kind: 'lead', tag, line: c.line, still: true });
      out.push({ kind: 'react', tag, line: c.react });
    } else {
      const still = !!c.say; // 맞힌 뒤 소리 내어 말하는 동안에도 질문은 그대로 있다
      if (c.lead) out.push({ kind: 'lead', tag, line: c.lead, still });
      out.push({ kind: 'main', tag, line: c.line, still });
    }
    return out;
  }
  return [];
}

/** 지금 자막이 다 나오기까지 걸리는 시간(ms). paintSubs와 같은 셈을 화면 없이 해서, 타이머가 그리기를 기다리지 않게 한다. */
export function subsDuration(v, wordMs) {
  let delay = 0;
  for (const it of subsFor(v)) {
    if (!it.line || it.still) continue;
    delay += it.line.ko.split(' ').length * wordMs + (it.kind === 'lead' ? 260 : 0);
  }
  return delay;
}

function paintSubs(els, v, ctx) {
  const items = subsFor(v);
  const showMeaning = (v.phase === 'counter' || v.phase === 'afterhours') ? !!v.counter.meaning : (v.phase === 'hall' ? !!ctx.ui.hallMeaning : false);
  const key = JSON.stringify(items.map((x) => [x.kind, x.tag, x.line?.ko]));
  const mean = meanLang(ctx.lang);
  const subs = els.subs;
  subs.classList.toggle('empty', !items.length);
  if (key === els.cache.subsKey) {
    subs.classList.toggle('show-mean', showMeaning);
    if (mean !== els.cache.subsMean) {
      // 화면 언어만 바뀌었다. 읽던 한국어 자막은 그대로 두고 뜻 줄만 그 말로 갈아 끼운다
      const rows = subs.querySelectorAll('.sub-line');
      items.filter((it) => it.line).forEach((it, i) => rows[i]?.querySelector('.mean')?.replaceWith(meanP(it.line, ctx.lang)));
      els.cache.subsMean = mean;
    }
    return;
  }
  els.cache.subsKey = key;
  els.cache.subsMean = mean;
  subs.textContent = '';
  subs.classList.remove('all'); // 눌러서 한 번에 펼친 것은 그 자막에만. 새 자막은 다시 한 낱말씩 나온다
  subs.classList.toggle('show-mean', showMeaning);
  let delay = 0;
  const step = ctx.wordMs;
  for (const it of items) {
    if (!it.line) continue;
    const row = h('div', { class: `sub-line ${it.kind}${it.line.narration ? ' narration' : ''}${it.still ? ' still' : ''}` });
    if (!it.line.narration && it.tag) row.append(h('span', { class: 'sub-tag' }, it.tag));
    const ko = h('p', { class: 'ko', lang: 'ko' });
    const words = it.line.ko.split(' ');
    words.forEach((w, i) => {
      const span = h('span', { class: 'w' }, w);
      span.style.setProperty('--d', `${delay + i * step}ms`);
      ko.append(span, i < words.length - 1 ? ' ' : '');
    });
    if (!it.still) delay += words.length * step + (it.kind === 'lead' ? 260 : 0);
    row.append(ko, meanP(it.line, ctx.lang));
    subs.append(row);
  }
  subs.onclick = () => subs.classList.add('all');
}

/* ------------------------------------------------------------ 내 차례(도착) */

function paintArrival(els, v, ctx) {
  const box = els.arrival;
  if (v.phase !== 'arrival') {
    box.hidden = true;
    box.textContent = '';
    return;
  }
  const L = ctx.lang;
  const a = v.arrival;
  const sig = JSON.stringify([a.guests.map((g) => g.conv), L]);
  if (box.dataset.sig === sig && !box.hidden) return;
  box.dataset.sig = sig;
  box.hidden = false;
  box.textContent = '';
  if (!a.pair) {
    const g = a.guests[0];
    box.append(h('div', { class: 'arrive-card', role: 'group', 'aria-label': tx(g.arrive, L) },
      h('p', { class: 'arrive-line' }, tx(g.arrive, L)),
      btn(tx(UI.greet, L), () => ctx.act({ type: 'greet', conv: g.conv }), { kind: 'primary', cls: 'big', k: `greet:${g.conv}` })));
    return;
  }
  box.append(h('div', { class: 'arrive-card pair', role: 'group', 'aria-label': tx(UI.pairTitle, L) },
    h('p', { class: 'arrive-line' }, tx(UI.pairTitle, L)),
    h('p', { class: 'arrive-note' }, tx(UI.pairNote, L)),
    // 두 사람은 같은 무게의 선택이라 보라 단추를 둘 세우지 않고 카드 자체를 누르게 한다.
    h('div', { class: 'pair-row' }, a.guests.map((g) => h('button', {
      type: 'button', class: 'pair-col', 'data-k': `greet:${g.conv}`, onclick: () => ctx.act({ type: 'greet', conv: g.conv }),
    },
    h('span', { class: 'pair-name' }, personName(g.who, L)),
    g.hint ? h('span', { class: 'pair-hint' }, tx(g.hint, L)) : null,
    h('span', { class: 'pair-go' }, tx(UI.greet, L), icon('arrow')))))));
}

/* ------------------------------------------------------------ 판 */

function paintPanel(els, v, ctx) {
  const panel = els.panel;
  const body = h('div', { class: `phase phase-${v.phase}` });
  if (ctx.notice) body.append(noticeBar(ctx));
  const parts = {
    open: openPanel, hall: hallPanel, arrival: hallPanel, counter: counterPanel, afterhours: counterPanel,
    reviews: reviewsPanel, writing: writingPanel, grant: grantPanel, ledger: ledgerPanel, shop: shopPanel, week: weekPanel,
  }[v.phase];
  body.append(...(parts ? parts(v, ctx).flat(Infinity).filter(Boolean) : []));
  if (els.cache.phase !== v.phase) body.classList.add('enter');
  panel.textContent = '';
  panel.append(body);
  if (v.phase === 'arrival') panel.setAttribute('inert', '');
  else panel.removeAttribute('inert');
}

function noticeBar(ctx) {
  const L = ctx.lang;
  return h('div', { class: 'notice', role: 'status' }, h('p', {}, tx(UI[ctx.notice], L)), btn(tx(UI.dismiss, L), () => ctx.dismissNotice(), { kind: 'text', k: 'notice:ok' }));
}

const title = (text, sub) => h('header', { class: 'p-head' }, h('h2', { class: 'p-title' }, text), sub ? h('p', { class: 'p-sub' }, sub) : null);
const section = (label, ...kids) => h('section', { class: 'blk' }, h('h3', { class: 'blk-title' }, label), ...kids);

function helpToggle(open, onOpen, L, k) {
  return h('button', { type: 'button', class: `help${open ? ' open' : ''}`, 'aria-expanded': String(open), 'data-k': k, onclick: onOpen }, tx(open ? UI.hideMeaning : UI.showMeaning, L));
}

/* 문 열기 */
function openPanel(v, ctx) {
  const o = v.open;
  const L = ctx.lang;
  const act = ctx.act;
  const chip = v.chip ? h('aside', { class: 'chip-card', 'aria-label': tx(v.chip.label, L) },
    h('span', { class: L === 'en' ? 'mono-tag' : 'chip-label' }, L === 'en' ? 'FROM THE DRAMA' : tx(v.chip.label, L)),
    h('strong', { class: 'chip-ko', lang: 'ko' }, v.chip.ko),
    h('p', { class: 'chip-desc' }, tx(v.chip.desc, L))) : null;

  const info = o.info.map((c, i) => {
    const key = `info:${v.day}:${i}`;
    const open = !!ctx.ui.meaning[key];
    const from = c.from ? personName(c.from, L) : c.fromLabel ? tx(c.fromLabel, L) : null;
    return h('article', { class: 'info' },
      h('header', { class: 'info-head' }, h('span', { class: 'info-kind' }, tx(UI.infoKinds[c.kind] || UI.infoKinds.notice, L)), from ? h('span', { class: 'info-from' }, from) : null),
      koP(c.line, 'ko info-ko'),
      open ? meanP(c.line, L) : null,
      helpToggle(open, () => ctx.toggleMeaning(key, { type: 'readHelp', what: 'meaning', index: i }), L, `help:${key}`));
  });

  // 음료 단추는 메뉴(drink:)와 메뉴 칸(slot:)을 오가도 같은 이름표(data-drink)를 단다. 다른 기기의 판을 받은 뒤처럼 음료가 어느 쪽에 섰는지
  // 모르는 자리에서 열쇠 머리를 바꿔 끼우지 않고 음료로 바로 찾게 한다(qa/cafe-next-click.mjs cellAfterPick).
  const slots = h('div', { class: 'menu-slots' }, o.menuSlots.map((m, i) => (m
    ? h('button', { type: 'button', class: 'drink in-slot', 'data-flip': `drink-${m.id}`, 'data-k': `slot:${m.id}`, 'data-drink': m.id, 'aria-label': tx(UI.takeOut(m), L), onclick: () => act({ type: 'setChoice', group: 'menu', id: m.id }) }, nameWithSub(m, L))
    : h('div', { class: 'drink empty' }, h('span', { class: 'nm' }, tx(UI.emptySlot, L), ' ', String(i + 1))))));
  const grid = h('div', { class: 'menu-grid' }, o.menu.map((m) => (m.picked
    ? h('div', { class: 'drink ghost', 'aria-hidden': 'true' }, h('span', { class: 'nm', lang: 'ko' }, m.ko))
    : h('button', { type: 'button', class: 'drink', 'data-flip': `drink-${m.id}`, 'data-k': `drink:${m.id}`, 'data-drink': m.id, onclick: () => act({ type: 'setChoice', group: 'menu', id: m.id }) }, nameWithSub(m, L)))));

  const promo = jelly('promo', tx(UI.pickPromo, L), o.promos.map((p) => ({ id: p.id, picked: p.picked, label: nameWithSub(p, L) })), (id) => act({ type: 'setChoice', group: 'promo', id }), { vertical: true });
  const seat = jelly('seat', tx(UI.pickSeat, L), o.seats.map((p) => ({ id: p.id, picked: p.picked, label: nameWithSub(p, L) })), (id) => act({ type: 'setChoice', group: 'seat', id }));
  const mode = jelly('mode', tx(UI.pickMode, L), o.modes.map((p) => ({ id: p.id, picked: p.picked, label: tx(p, L) })), (id) => act({ type: 'setChoice', group: 'mode', id }));

  return [
    title(tx(UI.openTitle, L)),
    chip,
    section(tx(UI.newsTitle, L), h('div', { class: 'info-list' }, info)),
    section(tx(UI.pickMenu, L), slots, grid, h('p', { class: 'note' }, tx(UI.pickMenuNote, L))),
    section(tx(UI.pickPromo, L), promo),
    section(tx(UI.pickSeat, L), seat),
    section(tx(UI.pickMode, L), mode, h('p', { class: 'note' }, tx(UI.modeNote, L))),
    h('div', { class: 'actions' },
      btn(tx(UI.openShop, L), () => act({ type: 'openShop' }), { kind: 'primary', disabled: !o.ready, k: 'openShop' }),
      o.ready ? null : h('p', { class: 'note' }, tx(UI.openNeeds, L))),
  ];
}

/* 가게 안 */
function hallPanel(v, ctx) {
  const L = ctx.lang;
  const hl = v.hall;
  const open = !!ctx.ui.hallMeaning;
  return [
    title(tx(UI.inside, L)),
    h('p', { class: 'crowd' }, tx(hl.crowdLabel, L)),
    h('p', { class: 'note' }, tx(hl.closing ? UI.hallClosing : UI.hallSoon, L)),
    hl.bonus ? h('p', { class: 'note bonus-note' }, tx(UI.bonusCame(hl.bonus), L)) : null,
    h('dl', { class: 'facts' },
      h('div', {}, h('dt', {}, tx(UI.todayMenu, L)), h('dd', { lang: 'ko' }, v.menuToday.map((m) => m.ko).join(', '))),
      v.promoToday ? h('div', {}, h('dt', {}, tx(UI.todayPromo, L)), h('dd', { lang: 'ko' }, v.promoToday.ko)) : null),
    hl.lines.length ? helpToggle(open, () => ctx.toggleHallMeaning(), L, 'help:hall') : null,
  ];
}

/* 카운터 */
function counterPanel(v, ctx) {
  const L = ctx.lang;
  const c = v.counter;
  const act = ctx.act;
  const head = h('div', { class: 'who-row' },
    h('span', { class: 'mono-tag' }, v.phase === 'afterhours' ? UI.afterTag : UI.counterTag),
    h('span', { class: 'who-name' }, personName(c.who, L)),
    h('span', { class: 'who-about' }, tx(c.who?.about, L)));
  if (c.finished) {
    return [head,
      c.chrome ? h('div', { class: 'chrome-chip', role: 'status' }, tx(UI.chromeChip, L)) : null,
      h('div', { class: 'actions' }, btn(tx(v.phase === 'afterhours' ? UI.afterDone : UI.backToHall, L), () => act({ type: 'leaveCounter' }), { kind: 'primary', k: `leave:${c.conv}` }))];
  }
  if (c.say) {
    return [head,
      h('p', { class: 'task' }, tx(UI.sayPrompt, L)),
      h('div', { class: 'say-box' }, koP(c.say.line, 'ko say-ko'), meanP(c.say.line, L, 'mean say-mean')),
      h('div', { class: 'actions row' },
        btn(tx(UI.said, L), () => act({ type: 'said' }), { kind: 'primary', k: 'said' }),
        btn(tx(UI.skipSay, L), () => act({ type: 'skipSay' }), { kind: 'secondary', k: 'skipSay' }))];
  }
  const st = c.step;
  const helpRow = h('div', { class: 'help-row' },
    h('button', { type: 'button', class: `help${c.meaning ? ' open' : ''}`, disabled: c.meaning, 'data-k': `meaning:${st.id}`, onclick: () => act({ type: 'meaning' }) }, tx(UI.showMeaning, L)),
    st.type !== 'taste' ? h('button', { type: 'button', class: `help${c.hint ? ' open' : ''}`, disabled: !!c.hint, 'data-k': `hint:${st.id}`, onclick: () => act({ type: 'hint' }) }, tx(UI.hint, L)) : null);
  const coach = (c.coach || c.hint) ? h('div', { class: 'coach', role: 'note' },
    h('span', { class: 'mono-tag sky' }, UI.coachTag),
    c.coachIntro ? h('p', { class: 'coach-intro' }, tx(c.coachIntro, L)) : null,
    c.coach ? h('p', { class: 'coach-line' }, tx(c.coach, L)) : null,
    c.hint ? h('p', { class: 'coach-line' }, tx(c.hint, L)) : null) : null;
  // 두 번째로 틀리면 모범을 보인다. 모범은 차례 값(view의 counter.step.model)에 있다
  const md = st.model;
  const model = md ? h('div', { class: 'model', role: 'note' }, h('span', { class: 'model-label' }, tx(UI.modelLabel, L)), koP(md.line, 'ko model-ko'), meanP(md.line, L)) : null;
  let work;
  if (st.type === 'build') {
    work = buildBox({ key: `${st.id}:${st.attempt}`, chunks: st.chunks, ctx, onSubmit: (chunks) => act({ type: 'answer', step: st.id, attempt: st.attempt, chunks, ms: ctx.answerMs() }) });
  } else {
    work = h('div', { class: `options${st.type === 'taste' ? ' taste' : ''}`, role: 'group', 'aria-label': tx(st.task, L) }, st.options.map((o) => h('button', {
      type: 'button', class: `opt${md && md.index === o.i ? ' is-model' : ''}`, 'data-k': `opt:${st.id}:${o.i}`,
      onclick: () => act({ type: 'answer', step: st.id, attempt: st.attempt, choice: o.i, ms: ctx.answerMs() }),
    }, h('span', { class: 'opt-ko', lang: 'ko' }, o.ko), st.type === 'taste' ? subMean(o, L) : null)));
  }
  return [head,
    h('p', { class: 'task' }, tx(st.task, L)),
    st.type === 'taste' ? h('p', { class: 'note' }, tx(UI.tasteNote, L)) : null,
    helpRow, coach, model, work];
}

/** 낱말 붙이기: 조각을 누르면 답 줄로 옮겨 앉는다. 답 줄의 조각을 누르면 돌아간다. */
function buildBox({ key, chunks, ctx, onSubmit, submitLabel }) {
  const L = ctx.lang;
  const placed = ctx.buildFor(key);
  const set = (next) => ctx.setBuild(key, next);
  const row = h('div', { class: `answer-row${placed.length ? '' : ' empty'}`, 'aria-live': 'polite' },
    placed.length ? placed.map((c) => h('button', { type: 'button', class: 'chunk placed', 'data-flip': `chunk-${c}`, 'data-k': `placed:${key}:${c}`, lang: 'ko', onclick: () => set(placed.filter((x) => x !== c)) }, c)) : h('span', { class: 'answer-empty' }, tx(UI.buildEmpty, L)));
  const tray = h('div', { class: 'tray' }, chunks.map((c) => (placed.includes(c)
    ? h('span', { class: 'chunk ghost', 'aria-hidden': 'true', lang: 'ko' }, c)
    : h('button', { type: 'button', class: 'chunk', 'data-flip': `chunk-${c}`, 'data-k': `chunk:${key}:${c}`, lang: 'ko', onclick: () => set([...placed, c]) }, c))));
  return h('div', { class: 'build' }, row, tray,
    h('div', { class: 'actions row' },
      btn(submitLabel || tx(UI.buildSubmit, L), () => onSubmit(placed), { kind: 'primary', disabled: !placed.length, k: `submit:${key}` }),
      btn(tx(UI.buildClear, L), () => set([]), { kind: 'secondary', disabled: !placed.length, k: `clear:${key}` })));
}

/* 손님 후기 */
function reviewsPanel(v, ctx) {
  const L = ctx.lang;
  return [
    title(tx(UI.reviewsTitle, L)),
    h('div', { class: 'reviews' }, v.reviews.items.map((r, i) => {
      const key = `review:${v.day}:${i}`;
      const open = !!ctx.ui.meaning[key];
      return h('article', { class: 'review' },
        h('header', { class: 'review-head' }, h('span', { class: 'mono-tag' }, r.who ? r.who.tag : 'GUEST'), h('span', { class: 'review-who' }, r.who ? personName(r.who, L) : tx(UI.aGuest, L))),
        koP(r.line, 'ko review-ko'), open ? meanP(r.line, L) : null,
        helpToggle(open, () => ctx.toggleMeaning(key, { type: 'readHelp', what: 'meaning', index: i }), L, `help:${key}`));
    })),
    h('div', { class: 'actions' }, btn(tx(UI.next, L), () => ctx.act({ type: 'next' }), { kind: 'primary', k: 'next:reviews' })),
  ];
}

/* 마감 쓰기 */
function writingPanel(v, ctx) {
  const L = ctx.lang;
  const w = v.writing;
  const act = ctx.act;
  const doc = h('div', { class: `doc frame-${w.frame}`, lang: 'ko' },
    h('p', { class: 'doc-title' }, w.title.ko),
    w.lines.map((ln) => h('div', { class: 'doc-line' },
      h('p', { class: 'doc-ko' }, ln.segs.map((s) => (s.text != null ? s.text : h('span', { class: `blank${s.fill ? ' filled' : ''}${s.active ? ' active' : ''}` }, s.fill || ' ', s.fill ? null : h('span', { class: 'sr-only' }, tx(s.active ? UI.blankNow : UI.blankLater, L)))))),
      L !== 'ko' ? meanP(ln, L, 'doc-en') : null)));
  const b = w.blanks.find((x) => x.key === w.active);
  let work = null;
  if (b) {
    // 영어 화면만 고정폭 대문자 꼬리표를 단다(고정폭 글꼴에 라틴 글자만 있다). 한국어와 몽골어 화면은 할 일 줄이 「무엇이든 좋아요」를 이미 말한다.
    const head = [b.taste && L === 'en' ? h('span', { class: 'mono-tag' }, tx(UI.writingPick, 'en').toUpperCase()) : null, h('p', { class: 'task' }, tx(b.task, L))];
    if (b.taste) {
      work = h('div', { class: 'blank-work' }, head, h('div', { class: 'options taste' }, b.options.map((o) => h('button', {
        type: 'button', class: 'opt', 'data-k': `wopt:${b.key}:${o.i}`,
        onclick: () => act({ type: 'writeBlank', blank: b.key, attempt: b.attempt, choice: o.i }),
      }, h('span', { class: 'opt-ko', lang: 'ko' }, o.ko), subMean(o, L)))));
    } else {
      work = h('div', { class: 'blank-work' }, head,
        b.coach ? h('div', { class: 'coach' }, h('span', { class: 'mono-tag sky' }, UI.coachTag), h('p', { class: 'coach-line' }, tx(b.coach, L))) : null,
        b.model ? h('div', { class: 'model' }, h('span', { class: 'model-label' }, tx(UI.modelLabel, L)), koP(b.model.line, 'ko model-ko'), meanP(b.model.line, L)) : null,
        buildBox({ key: `w:${w.task}:${b.key}:${b.attempt}`, chunks: b.chunks, ctx, submitLabel: tx(UI.writeSubmit, L), onSubmit: (chunks) => act({ type: 'writeBlank', blank: b.key, attempt: b.attempt, chunks }) }));
    }
  }
  return [
    title(tx(UI.writingTitle, L), tx(w.intro, L)),
    doc,
    work,
    w.allDone
      ? h('div', { class: 'actions' }, h('p', { class: 'note' }, tx(UI.writingDone, L)), btn(tx(w.grant ? UI.writingSubmit : UI.writingPut, L), () => act({ type: 'finishWriting' }), { kind: 'primary', k: 'finishWriting' }))
      : h('div', { class: 'actions' }, btn(tx(w.skipLine, L), () => act({ type: 'skipWriting' }), { kind: 'text', k: 'skipWriting' })),
  ];
}

function speakerCard(person, line, ctx, key) {
  const L = ctx.lang;
  const open = !!ctx.ui.meaning[key];
  return h('figure', { class: 'speaker' },
    h('figcaption', {}, h('span', { class: 'mono-tag' }, person?.tag || ''), h('span', { class: 'who-name' }, personName(person, L))),
    koP(line, 'ko speaker-ko'), open ? meanP(line, L) : null,
    helpToggle(open, () => ctx.toggleMeaning(key, null), L, `help:${key}`));
}

/* 신청서 결과 */
function grantPanel(v, ctx) {
  const L = ctx.lang;
  return [
    title(tx(UI.grantTitle, L)),
    speakerCard(v.grant.from, v.grant.line, ctx, `grant:${v.day}`),
    h('p', { class: 'crowd' }, tx(UI.terraceOpen, L)),
    h('div', { class: 'actions' }, btn(tx(UI.next, L), () => ctx.act({ type: 'next' }), { kind: 'primary', k: 'next:grant' })),
  ];
}

/* 장부 */
function ledgerPanel(v, ctx) {
  const L = ctx.lang;
  const g = v.ledger;
  const today = money(g.income, L);
  const acct = money(g.funds, L);
  const num = h('span', { class: 'num', 'data-count-from': g.before, 'data-count-to': g.funds, 'data-count-key': `ledger:${v.day}` }, acct.num);
  return [
    title(tx(UI.ledgerTitle, L)),
    h('div', { class: 'money-board' },
      h('div', { class: 'money' }, h('span', { class: 'money-label' }, tx(UI.todayMoney, L)), h('span', { class: 'money-val' }, h('span', { class: 'num' }, today.num), h('span', { class: 'unit' }, today.unit))),
      h('div', { class: 'money' }, h('span', { class: 'money-label' }, tx(UI.account, L)), h('span', { class: 'money-val' }, num, h('span', { class: 'unit' }, acct.unit)))),
    speakerCard(g.from, g.line, ctx, `ledger:${v.day}`),
    h('div', { class: 'actions' }, btn(tx(UI.next, L), () => ctx.act({ type: 'next' }), { kind: 'primary', k: 'next:ledger' })),
  ];
}

/* 꾸미기 */
function shopPanel(v, ctx) {
  const L = ctx.lang;
  const s = v.shop;
  const act = ctx.act;
  const funds = money(s.funds, L);
  return [
    title(tx(UI.shopTitle, L), tx(UI.shopNote, L)),
    h('p', { class: 'funds-line' }, h('span', { class: 'money-label' }, tx(UI.account, L)), ' ', h('span', { class: 'money-val sm' }, h('span', { class: 'num' }, funds.num), h('span', { class: 'unit' }, funds.unit))),
    h('div', { class: 'slots' }, s.slots.map((slot) => h('section', { class: `slot${slot.locked ? ' locked' : ''}` },
      h('h3', { class: 'slot-name' }, nameWithSub(slot, L)),
      slot.locked
        ? h('p', { class: 'note' }, tx(slot.lockedNote, L))
        : h('div', { class: 'items' }, slot.options.map((o) => {
          const price = o.start ? tx(UI.starter, L) : `${money(o.price, L).num}${money(o.price, L).unit}`;
          let action;
          if (o.owned && o.equipped) action = h('span', { class: 'in-use' }, tx(UI.inUse, L));
          else if (o.owned) action = btn(tx(UI.use, L), () => act({ type: 'equip', slot: slot.id, option: o.id }), { kind: 'secondary', cls: 'sm', k: `equip:${o.id}` });
          else action = btn(tx(UI.buy, L), () => act({ type: 'buy', slot: slot.id, option: o.id }), { kind: 'secondary', cls: 'sm', disabled: !o.affordable, k: `buy:${o.id}` });
          return h('div', { class: `item${o.equipped ? ' equipped' : ''}` },
            h('div', { class: 'item-name' }, nameWithSub(o, L)),
            h('span', { class: 'item-price' }, price),
            action,
            !o.owned && !o.affordable ? h('p', { class: 'tiny' }, tx(UI.notYet, L)) : null);
        }))))),
    h('p', { class: 'note' }, tx(s.upstairs, L)),
    s.teaser ? h('div', { class: 'teaser' }, h('span', { class: 'teaser-label' }, tx(UI.tomorrow, L)), koP(s.teaser, 'ko teaser-ko'), L !== 'ko' ? meanP(s.teaser, L) : null) : null,
    h('div', { class: 'actions' }, btn(tx(s.last ? UI.endWeek : UI.endDay, L), () => ctx.act({ type: 'endDay' }), { kind: 'primary', k: 'endDay' })),
  ];
}

/* 한 주 마무리 */
function weekPanel(v, ctx) {
  const L = ctx.lang;
  const w = v.week;
  const mini = (decor, unlocked, caption, id) => {
    const fig = h('figure', { class: 'mini' });
    const pic = h('div', { class: 'mini-pic' });
    pic.innerHTML = hallSvg({ weather: v.weather.id, decor, unlocked, silhouettes: [], menu: [], closed: false, id });
    fig.append(pic, h('figcaption', {}, caption));
    return fig;
  };
  const confirm = ctx.ui.confirm === 'restart';
  return [
    title(w.title.ko, L !== 'ko' ? meaning(w.title, L).text : null),
    h('div', { class: 'compare' }, mini(w.firstDecor, {}, tx(UI.firstDay, L), 'w1'), mini(w.nowDecor, { terrace: w.terrace }, tx(UI.nowShop, L), 'w2')),
    h('p', { class: 'note compare-note', 'data-k': 'week:changed' }, w.changed.length || w.terrace
      ? `${tx(UI.weekChanged, L)} ${[...w.changed.map((c) => tx(c, L)), ...(w.terrace ? [tx(UI.weekTerrace, L)] : [])].join(', ')}`
      : tx(UI.weekSame, L)),
    speakerCard(w.from, w.seoha, ctx, 'week:seoha'),
    w.notes.length ? section(tx(UI.weekNotes, L), h('ul', { class: 'notes' }, w.notes.map((n) => h('li', {}, h('span', { class: 'mono-tag' }, n.who.tag), koP(n.line, 'ko note-ko'), L !== 'ko' ? meanP(n.line, L) : null)))) : null,
    w.families.length ? section(tx(UI.weekPracticed, L), h('ul', { class: 'families' }, w.families.map((f) => h('li', {}, h('span', { lang: 'ko' }, f.ko), subMean(f, L))))) : null,
    w.again.length ? section(tx(UI.weekAgain, L), h('ul', { class: 'notes' }, w.again.map((a) => h('li', { 'data-k': `again:${a.step}` }, koP(a.line, 'ko note-ko'), L !== 'ko' ? meanP(a.line, L) : null))), h('p', { class: 'note' }, tx(UI.weekAgainNote, L))) : null,
    h('p', { class: 'note', lang: 'ko' }, w.next.ko, subMean(w.next, L, ' ')),
    h('p', { class: 'note' }, tx(w.ladder, L)),
    confirm
      ? h('div', { class: 'confirm', role: 'group' }, h('p', {}, tx(UI.restartAsk, L)), h('div', { class: 'actions row' },
        btn(tx(UI.restartYes, L), () => ctx.restart(), { kind: 'primary', k: 'restart:yes' }),
        btn(tx(UI.cancel, L), () => ctx.setConfirm(null), { kind: 'secondary', k: 'restart:no' })))
      : h('div', { class: 'actions' }, btn(tx(UI.restart, L), () => ctx.setConfirm('restart'), { kind: 'primary', k: 'restart' })),
  ];
}

/* ------------------------------------------------------------ 단골 수첩 */

function paintDialog(els, v, ctx) {
  const d = els.dialog;
  if (!ctx.ui.notebook) {
    if (d.open) d.close();
    d.textContent = '';
    return;
  }
  const L = ctx.lang;
  const list = ctx.notebook();
  d.textContent = '';
  d.append(h('div', { class: 'sheet-body' },
    h('header', { class: 'sheet-head' }, h('h2', { class: 'p-title', id: 'notebook-title' }, tx(UI.notebookTitle, L)), btn(tx(UI.close, L), () => ctx.closeNotebook(), { kind: 'text', k: 'nb:close' })),
    h('p', { class: 'note' }, tx(UI.notebookNote, L)),
    list.length ? h('ul', { class: 'nb-list' }, list.map((p) => {
      const ask = ctx.ui.confirm === `erase:${p.who.id}`;
      return h('li', { class: 'nb-person' },
        h('header', {}, h('span', { class: 'mono-tag' }, p.who.tag), h('strong', { class: 'who-name' }, personName(p.who, L)), h('span', { class: 'who-about' }, tx(p.who.about, L))),
        h('p', { class: 'nb-visits' }, tx(UI.visits(p.visits), L)),
        h('ul', { class: 'nb-notes' }, p.notes.map((n) => h('li', {}, koP(n, 'ko nb-ko'), L !== 'ko' ? meanP(n, L) : null))),
        ask
          ? h('div', { class: 'actions row' }, h('p', { class: 'tiny' }, tx(UI.eraseAsk, L)),
            btn(tx(UI.eraseYes, L), () => ctx.erase(p.who.id), { kind: 'secondary', k: `erase:yes:${p.who.id}` }),
            btn(tx(UI.cancel, L), () => ctx.setConfirm(null), { kind: 'text', k: `erase:no:${p.who.id}` }))
          : btn(tx(UI.erase, L), () => ctx.setConfirm(`erase:${p.who.id}`), { kind: 'text', k: `erase:${p.who.id}` }));
    })) : h('p', { class: 'note' }, tx(UI.notebookEmpty, L)),
    list.length ? (ctx.ui.confirm === 'erase:all'
      ? h('div', { class: 'actions row' }, h('p', { class: 'tiny' }, tx(UI.eraseAsk, L)),
        btn(tx(UI.eraseAll, L), () => ctx.erase('all'), { kind: 'secondary', k: 'erase:yes:all' }),
        btn(tx(UI.cancel, L), () => ctx.setConfirm(null), { kind: 'text', k: 'erase:no:all' }))
      : h('div', { class: 'actions' }, btn(tx(UI.eraseAll, L), () => ctx.setConfirm('erase:all'), { kind: 'text', k: 'erase:all' }))) : null));
  if (!d.open) d.showModal();
}

/* ------------------------------------------------------------ 옮겨 앉기(FLIP)와 숫자 차오름 */

export function measureFlip(root) {
  const m = new Map();
  for (const el of root.querySelectorAll('[data-flip]')) m.set(el.dataset.flip, el.getBoundingClientRect());
  return m;
}

export function playFlip(root, before, reduced) {
  if (reduced) return;
  for (const el of root.querySelectorAll('[data-flip]')) {
    const a = before.get(el.dataset.flip);
    if (!a || !el.animate) continue;
    const b = el.getBoundingClientRect();
    const dx = a.left - b.left;
    const dy = a.top - b.top;
    if (Math.abs(dx) < 1 && Math.abs(dy) < 1) continue;
    el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'translate(0, 0)' }], { duration: 350, easing: 'cubic-bezier(.23,1,.32,1)' });
  }
}

const counted = new Set();
/** 처음부터 다시 할 때 부른다. 새 주의 통장 숫자도 다시 차오른다. */
export function resetCounts() {
  counted.clear();
}
export function playCounts(root, lang, reduced) {
  for (const el of root.querySelectorAll('[data-count-key]')) {
    const key = el.dataset.countKey;
    if (counted.has(key)) continue;
    counted.add(key);
    const from = Number(el.dataset.countFrom);
    const to = Number(el.dataset.countTo);
    if (reduced || !Number.isFinite(from) || from === to) continue;
    const fmt = (n) => money(Math.round(n), lang).num;
    const t0 = performance.now();
    const dur = 600;
    el.textContent = fmt(from);
    const tick = (t) => {
      const k = Math.min(1, (t - t0) / dur);
      const e = 1 - (1 - k) ** 3;
      el.textContent = fmt(from + (to - from) * e);
      if (k < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }
}
