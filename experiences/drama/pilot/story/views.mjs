// 2화와 3화의 화면 글(장 261215-LIFE-seoul-drama-ep2-play, 261217-LIFE-seoul-drama-ep3-play). 이야기 속에 놓인 물건으로 그린다 — 손에 든 휴대폰(단톡방),
// 게시판의 종이(공고와 결과), 방문의 쪽지, 냉장고 문의 포스트잇, 지원서의 고향 칸, 그리고 속말. 사진 위, 자막과 판 아래의 층 하나(.story-layer)에 놓고 다음 장면으로 가면 걷는다.
// 글은 늘 텍스트 노드로 넣는다(h). 차례와 시계는 screen.mjs가 정한다.

/** 글을 낱말마다 묶는다: 줄은 빈칸에서만 바뀌고 「」 뒤의 조사만 아랫줄로 떨어지지 않는다. 글 자체는 그대로다. */
export const byWord = (h, text) => text.split(' ').flatMap((w, i) => [i ? ' ' : null, h('span', { class: 'w' }, w)]);

/** 장면 사진 둘을 겹쳐 0.5초에 바꾼다. 사진이 없거나(null) 받지 못하면 앞 사진이 그대로 있다. */
export function createShots({ h, anim, stage }) {
  const layers = [0, 1].map(() => h('img', { class: 'layer shot', alt: '', decoding: 'async', 'aria-hidden': 'true' }));
  const grain = stage.querySelector('.grain');
  for (const el of layers) stage.insertBefore(el, grain);
  const loaded = new Map();
  const load = (url) => {
    if (!loaded.has(url)) loaded.set(url, new Promise((res) => {
      const img = new Image();
      img.onload = () => res(true);
      img.onerror = () => { loaded.delete(url); res(false); };
      img.src = url;
    }));
    return loaded.get(url);
  };
  let front = 1, wanted = null, shown = null;
  return Object.freeze({
    preload(urls) { for (const url of urls) if (url) load(url); },
    async show(url) {
      if (!url || url === wanted) return;
      wanted = url;
      const ok = await load(url);
      if (wanted !== url) return;                 // 기다리는 사이 다음 사진으로 넘어갔다
      if (!ok) { wanted = shown; return; }
      const next = layers[1 - front], last = layers[front];
      next.src = url;
      next.classList.add('on');
      last.classList.remove('on');
      front = 1 - front;
      shown = url;
      anim(next, [{ transform: 'scale(1.06)' }, { transform: 'scale(1)' }], { duration: 9000, easing: 'linear' });
    },
    get shown() { return shown; },
  });
}

/** 사진 위의 층. 한 번에 물건 하나만 놓인다(휴대폰은 같은 방의 말이 이어지는 동안 그대로 둔다). */
export function createLayer({ h, anim, app, before, lang: langNow, home, words }) {
  const layer = h('div', { class: 'story-layer' });
  app.insertBefore(layer, before);
  let phone = null, board = null;
  // 뜻은 학습자의 언어로, 없으면 영어로(1화 meaningOf와 같은 규칙).
  const gloss = (line, cls) => {
    const mn = home() === 'mn' && line.meaningMn, text = mn || line.meaning;
    return text ? h('span', { class: cls, lang: mn ? 'mn' : 'en' }, text) : null;
  };
  const rise = (el, y = 14) => anim(el, [{ opacity: 0, transform: `translateY(${y}px)` }, { opacity: 1, transform: 'none' }], { duration: 420, fill: 'backwards' });
  function clear() {
    phone = null; board = null;
    layer.replaceChildren();
    delete layer.dataset.view;
  }
  function put(view, el) {
    clear();
    layer.dataset.view = view;
    layer.append(el);
    return el;
  }

  /* ── 종이 ── */
  // 긴 종이는 안에서 밀어 읽는다. 자판으로도 밀 수 있게 초점을 받는다.
  function sheet(view, label, lines, cls = '') {
    const el = put(view, h('article', { class: `paper ${cls}`.trim(), tabindex: '0', role: 'region', 'aria-label': label },
      h('span', { class: 'pin', 'aria-hidden': 'true' }),
      lines.map((line) => h('div', { class: `line ${line.role ?? 'body'}` }, h('p', { class: 'ko', lang: 'ko' }, byWord(h, line.text)), gloss(line, 'gloss')))));
    rise(el);
    return el;
  }
  const notice = (item) => sheet('notice', words().notice, item.lines);
  const result = (item) => sheet('result', words().notice, item.lines, 'result');
  const postit = (line) => sheet('postit', words().postit, [line], 'postit');

  // 지원서의 고향 칸. 정 실장이 지원서를 넘기며 고향을 읽는 동안만 사진 위쪽에 얹는다(자막 자리를 쓰지 않는다).
  let formLabel = null;
  const cellOf = (label, lang) => [h('b', { lang: 'ko' }, label.ko), ...(lang === 'ko' || !label[lang] ? [] : [h('small', { lang }, label[lang])])];
  function form(label, from, lang) {
    formLabel = label;
    rise(put('form', h('p', { class: 'form-line' }, h('span', { class: 'cell' }, ...cellOf(label, lang)), h('span', { class: 'value' }, from))), 6);
  }

  /* ── 냉장고 문(3화) ── */
  // 문에 붙은 글 한 장과 포스트잇들. 지문이 지나가는 동안은 걷고 사진을 보이지만, 붙은 것은 장면이 끝날 때까지 기억한다. 다음 날 아침에 열어도 어젯밤 쪽지가 그대로 있다.
  let pinned = null;
  const newScene = () => { pinned = null; };
  // 쪽지의 글. wrong이 있으면 그 한 글자에만 빨간 볼펜 자국을 긋는다. 낱말을 묶는 것은 byWord와 같다.
  function written(text, wrong) {
    let left = wrong;
    return text.split(' ').flatMap((w, i) => {
      const at = left ? w.indexOf(left) : -1;
      const word = at < 0 ? [w] : [w.slice(0, at), h('del', { class: 'pen' }, left, h('span', { class: 'stroke', 'aria-hidden': 'true' })), w.slice(at + left.length)].filter((x) => x !== '');
      if (at >= 0) left = null;
      return [i ? ' ' : null, h('span', { class: 'w' }, word)];
    });
  }
  const stickies = (note) => h('div', { class: `note ${note.from}`, data: { note: note.id } }, h('p', { class: 'ko', lang: 'ko' }, written(note.text, pinned.struck.get(note.id))), gloss(note, 'gloss'));
  // 판이 이미 서 있으면 새로 붙는 것만 더하고, 걷혀 있었으면 앞서 붙은 것까지 다시 놓는다.
  // 차례: 어젯밤 쪽지가 먼저 보이고, 볼펜이 한 글자를 긋고, 옆방의 새 쪽지가 붙는다.
  function fridge(item) {
    pinned ??= { door: null, notes: [], struck: new Map() };
    if (item.door) pinned.door = item.door;
    if (!board) {
      const el = put('fridge', h('article', { class: 'fridge', tabindex: '0', role: 'region', 'aria-label': words().fridge },
        pinned.door ? h('div', { class: 'sign' }, h('span', { class: 'magnet', 'aria-hidden': 'true' }), h('p', { class: 'ko', lang: 'ko' }, byWord(h, pinned.door.text)), gloss(pinned.door, 'gloss')) : null,
        pinned.notes.map(stickies)));
      board = { el };
      rise(el);
      keep?.disconnect(); keep?.observe(el);
    }
    const on = item.strike && board.el.querySelector(`[data-note="${CSS.escape(item.strike.note)}"]`);
    if (on) {
      pinned.struck.set(item.strike.note, item.strike.text);
      on.querySelector('.ko').replaceChildren(...written(pinned.notes.find((n) => n.id === item.strike.note).text, item.strike.text).filter(Boolean));
      anim(on.querySelector('.stroke'), [{ clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0 0 0)' }], { duration: 260, delay: 620, fill: 'backwards' });
    }
    for (const note of item.notes ?? []) {
      pinned.notes.push(note);
      const el = stickies(note);
      board.el.append(el);
      anim(el, [{ opacity: 0, transform: 'translateY(16px)' }, { opacity: 1, transform: 'none' }], { duration: 420, delay: on ? 1000 : 0, fill: 'backwards' });
    }
    bottom();
  }

  /* ── 휴대폰 ── */
  const icon = (d) => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', d); svg.append(path);
    return svg;
  };
  const nameOf = (speaker) => [h('b', { lang: 'ko' }, speaker.name.ko), langNow() === 'ko' ? null : h('span', { lang: langNow() }, speaker.name[langNow()])];
  function bubble(message, speakers) {
    const mine = message.from === 'me';
    const row = h('div', { class: `say ${mine ? 'mine' : 'theirs'}`, data: { from: message.from } });
    const last = phone.list.lastElementChild;
    // 같은 사람이 이어 보낸 말에는 이름을 되풀이하지 않는다.
    if (!mine && last?.dataset.from !== message.from) row.append(h('p', { class: 'name' }, nameOf(speakers[message.from])));
    // 말에 붙은 사진(3화의 연습실 거울). 아직 없거나(null) 받지 못하면 말만 있다. 무엇이 찍혔는지는 바로 아래 말이 알려 준다.
    if (message.photo) {
      const img = h('img', { class: 'photo', src: message.photo, alt: '', decoding: 'async' });
      img.addEventListener('load', bottom, { once: true });
      img.addEventListener('error', () => img.remove(), { once: true });
      row.append(img);
    }
    row.append(h('div', { class: 'bubble' }, h('p', { class: 'ko', lang: 'ko' }, message.text), gloss(message, 'gloss')));
    return row;
  }
  // 새로 온 말과 새로 붙은 쪽지는 늘 맨 아래에 있다.
  const bottom = () => { const el = phone?.scroll ?? board?.el; if (el) el.scrollTop = el.scrollHeight; };
  // 말이 다 온 뒤 아래에 단추가 나오면 말을 놓는 자리가 줄어든다. 그때도 마지막 말이 보이게 다시 맨 아래로 민다.
  const keep = window.ResizeObserver ? new ResizeObserver(bottom) : null;
  // 방을 연다. 앞 말과 같은 방이면 그대로 이어 쌓고, 다른 방이면 화면만 바뀐다(휴대폰은 손에 그대로 있다).
  function room(item) {
    const key = item.room.ko;
    if (phone?.key === key) return;
    const lang = langNow();
    const title = h('p', { class: 'room' }, h('b', { lang: 'ko' }, item.room.ko), lang === 'ko' ? null : h('span', { lang }, item.room[lang]));
    const list = h('div', { class: 'says', role: 'log', 'aria-label': item.room[lang] ?? item.room.ko });
    const scroll = h('div', { class: 'scroll', tabindex: '0' }, list);
    keep?.disconnect(); keep?.observe(scroll);
    const face = [h('div', { class: 'bar', 'aria-hidden': 'true' }, h('span', {}, '9:12'), h('i')),
      h('div', { class: 'head' }, icon('M14.5 5.5 8 12l6.5 6.5'), title), scroll];
    if (phone) {
      phone.glass.replaceChildren(...face);
      anim(phone.glass, [{ opacity: 0 }, { opacity: 1 }], { duration: 260 });
      Object.assign(phone, { key, item, list, scroll, title });
      return;
    }
    const glass = h('div', { class: 'glass' }, face);
    const body = h('div', { class: 'phone' }, glass);
    put('phone', body);
    phone = { key, item, body, glass, list, scroll, title };
    anim(body, [{ opacity: 0, transform: 'translateY(60px)' }, { opacity: 1, transform: 'none' }], { duration: 520, fill: 'backwards' });
  }
  // 말이 하나씩 도착한다. 화면을 누르거나 자판을 치면(hurry) 남은 말이 바로 다 온다. 처음 말은 방이 열리자마자 있다.
  async function chat(item, speakers, { wait, hurried }) {
    room(item);
    for (const [i, message] of item.messages.entries()) {
      if (!hurried() && (i > 0 || phone.list.children.length)) await wait(Math.min(1500, 620 + [...message.text].length * 28));
      if (!phone) return;
      const row = bubble(message, speakers);
      phone.list.append(row);
      if (!hurried()) rise(row, 8);
      bottom();
    }
  }
  // 내 마지막 말 옆의 안 읽은 사람 수. 한 명씩 줄어든다.
  async function unread(item, { wait, hurried }) {
    const mine = phone && [...phone.list.querySelectorAll('.say.mine')].at(-1);
    if (!mine) return;
    const num = h('b', {}, String(item.counts[0]));
    const el = h('span', { class: 'unread' }, h('span', { class: 'cap' }, words().unread), ' ', num);
    mine.append(el);
    rise(el, 4);
    bottom();
    for (const count of item.counts.slice(1)) {
      if (!hurried()) await wait(1100);
      num.textContent = String(count);
      if (!hurried()) anim(num, [{ opacity: .2, transform: 'translateY(-5px)' }, { opacity: 1, transform: 'none' }], { duration: 260 });
    }
  }
  // 「나에게서만 삭제」: 내 화면에서만 그 말이 사라진다.
  function erase() {
    const mine = phone && [...phone.list.querySelectorAll('.say.mine')].at(-1);
    if (!mine) return;
    const a = anim(mine, [{ opacity: 1 }, { opacity: 0, transform: 'scale(.96)' }], { duration: 320 });
    if (a) a.onfinish = () => mine.remove(); else mine.remove();
  }
  // 휴대폰을 엎어 둔다.
  function lower() {
    if (!phone) return;
    const body = phone.body; phone = null;
    const a = anim(body, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(120px)' }], { duration: 420 });
    const gone = () => { if (body.isConnected) clear(); };
    if (a) a.onfinish = gone; else gone();
  }
  // 화면 언어를 바꾸면 이름표와 안내만 그 언어로 바꾼다(대사와 뜻은 그대로).
  function relabel(speakers) {
    const lang = langNow();
    layer.querySelectorAll('.unread .cap').forEach((el) => { el.textContent = words().unread; });
    const view = layer.dataset.view;
    if (view === 'notice' || view === 'result') layer.firstElementChild.setAttribute('aria-label', words().notice);
    if (view === 'postit') layer.firstElementChild.setAttribute('aria-label', words().postit);
    if (view === 'fridge') layer.firstElementChild.setAttribute('aria-label', words().fridge);
    if (view === 'form' && formLabel) layer.querySelector('.form-line .cell')?.replaceChildren(...cellOf(formLabel, lang));
    if (!phone) return;
    phone.title.replaceChildren(h('b', { lang: 'ko' }, phone.item.room.ko), ...(lang === 'ko' ? [] : [h('span', { lang }, phone.item.room[lang])]));
    phone.list.setAttribute('aria-label', phone.item.room[lang] ?? phone.item.room.ko);
    for (const row of phone.list.querySelectorAll('.say.theirs')) row.querySelector('.name')?.replaceChildren(...nameOf(speakers[row.dataset.from]).filter(Boolean));
  }
  return Object.freeze({ el: layer, clear, newScene, notice, result, postit, form, fridge, chat, unread, erase, lower, relabel, get phone() { return !!phone; }, get board() { return !!board; } });
}
