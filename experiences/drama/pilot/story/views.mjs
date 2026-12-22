// 2화부터 8화까지의 화면 글(장 261215-LIFE-seoul-drama-ep2-play, 261217-LIFE-seoul-drama-ep3-play, 261219-LIFE-seoul-drama-ep4-5-play, 261220-LIFE-seoul-drama-ep6-8-play). 이야기 속에 놓인 물건으로 그린다 —
// 손에 든 휴대폰(단톡방, 1:1 문자, 걸려 온 전화, 그날 밤의 방), 게시판의 종이(공고와 결과), 방문의 쪽지, 냉장고 문의 포스트잇, 대본 한 쪽, 지원서의 고향 칸, 그리고 속말.
// 사진 위, 자막과 판 아래의 층 하나(.story-layer)에 놓고 다음 장면으로 가면 걷는다.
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
  let phone = null, board = null, page = null;   // page: 지금 놓인 대본 한 쪽
  // 뜻은 학습자의 언어로, 없으면 영어로(1화 meaningOf와 같은 규칙).
  const gloss = (line, cls) => {
    const mn = home() === 'mn' && line.meaningMn, text = mn || line.meaning;
    return text ? h('span', { class: cls, lang: mn ? 'mn' : 'en' }, text) : null;
  };
  const rise = (el, y = 14) => anim(el, [{ opacity: 0, transform: `translateY(${y}px)` }, { opacity: 1, transform: 'none' }], { duration: 420, fill: 'backwards' });
  function clear() {
    if (phone?.clock) clearInterval(phone.clock);
    phone = null; board = null; page = null;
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
  // 공고의 낱말 하나(6화 「철거」)는 눌러서 뜻을 편다. 종이 아래쪽에 작은 글 단추로 두고, 누르면 그 자리에 낱말과 뜻이 남는다.
  let looked = null;
  function notice(item) {
    const el = sheet('notice', words().notice, item.lines);
    looked = item.lookup ?? null;
    if (!looked) return;
    const ask = h('button', { type: 'button', class: 'lookup', data: { go: 'lookup' }, on: { click: () => {
      const told = h('p', { class: 'lookup told', role: 'status' }, h('b', { lang: 'ko' }, looked.text), gloss(looked, 'gloss'));
      ask.replaceWith(told); rise(told, 4);
    } } }, words().lookup(looked.text));
    el.append(ask);
  }
  // 촬영장 모니터(6화): 사진의 네 귀에 얇은 화면 틀만 얹는다. 글과 단추는 자막과 판의 몫이다.
  // 되감기(8화)는 틀 없이 사진만 흐른다(frame:false). 판의 단추 자리만 모니터와 같다.
  const monitor = ({ frame = true } = {}) => { put('monitor', h('div', { class: 'monitor', 'aria-hidden': 'true' }, frame ? [0, 1, 2, 3].map(() => h('i')) : null)); };
  const result = (item) => sheet('result', words().notice, item.lines, 'result');
  // 이야기 속 종이 한 장(7화: 시간표, 메일, 일정표, 사유서, 벽의 약속, 학보 기사). 처음부터 다 보이고 저절로 움직이지 않는다.
  // 지운 줄에는 가운데 줄을 긋고, 고친 줄은 그 바로 아래에 본문과 같은 굵기로 둔다. 무슨 종이인지는 맨 위에 화면 언어로 적는다.
  let paperLabel = null;
  function paper(item) {
    const koOf = (line) => h('p', { class: 'ko', lang: 'ko' }, line.role === 'struck' ? h('del', {}, line.text) : line.text); // 낱말이 하나씩 나타나지 않게 글을 그대로 둔다
    const el = put('paper', h('article', { class: 'paper memo', tabindex: '0', role: 'region' }, h('p', { class: 'head' }),
      item.title ? h('div', { class: 'title' }, koOf(item.title), gloss(item.title, 'gloss')) : null,
      h('div', { class: 'rows' }, item.lines.map((line) => h('div', { class: line.role === 'line' ? 'row-line' : `row-line ${line.role}` }, koOf(line), gloss(line, 'gloss'))))));
    paperLabel = item.label;
    labelPaper(el);
    rise(el);
  }
  const labelPaper = (el) => { const name = paperLabel?.[langNow()] ?? paperLabel?.ko ?? ''; el.setAttribute('aria-label', name); el.querySelector('.head').textContent = name; };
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
  let pinned = null, script = null;
  const newScene = () => { pinned = null; script = null; };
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
    // 같은 사람이 이어 보낸 말에는 이름을 되풀이하지 않는다. 1:1 문자는 위에 보낸 사람이 있으므로 이름을 달지 않는다.
    if (!mine && phone.item.kind !== 'dm' && last?.dataset.from !== message.from) row.append(h('p', { class: 'name' }, nameOf(speakers[message.from])));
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
  // 방(5화)에서는 말이 붙은 바로 뒤에 내 차례 판이 같은 그림 안에서 걷혔다 다시 선다. 크기 감시는 그 사이의 모습을 보지 못하므로 두 그림 뒤에 한 번 더 민다.
  const settle = () => { bottom(); requestAnimationFrame(() => requestAnimationFrame(bottom)); };
  // 방을 연다. 앞 말과 같은 방이면 그대로 이어 쌓고, 다른 방이면 화면만 바뀐다(휴대폰은 손에 그대로 있다).
  function room(item) {
    const key = `chat:${item.room.ko}`;
    if (phone?.key === key) return;
    const lang = langNow();
    const title = h('p', { class: 'room' }, h('b', { lang: 'ko' }, item.room.ko), lang === 'ko' ? null : h('span', { lang }, item.room[lang]));
    const list = h('div', { class: 'says', role: 'log', 'aria-label': item.room[lang] ?? item.room.ko });
    const scroll = h('div', { class: 'scroll', tabindex: '0' }, list);
    keep?.disconnect(); keep?.observe(list); keep?.observe(scroll);   // 단추 판이 높아지면 글 묶음 끝의 빈자리가 커지고(story.css), 창이 낮아지면 칸이 줄어든다
    const face = [h('div', { class: 'bar', 'aria-hidden': 'true' }, h('span', {}, item.clock ?? '9:12'), h('i')),
      h('div', { class: 'head' }, icon('M14.5 5.5 8 12l6.5 6.5'), title), scroll];
    hold(key, 'chat', item, face, { list, scroll, title, dm: item.kind === 'dm' });
  }
  // 휴대폰 화면을 바꾼다. 손에 든 휴대폰이 있으면 화면만 바꾸고, 없으면 꺼내 든다. view는 chat, call, room 가운데 하나다.
  function hold(key, view, item, face, parts) {
    if (phone) {
      phone.glass.replaceChildren(...face);
      phone.glass.className = `glass ${view}`;
      phone.body.classList.remove('low');
      anim(phone.glass, [{ opacity: 0 }, { opacity: 1 }], { duration: 260 });
      clearInterval(phone.clock);
      Object.assign(phone, { key, view, item, clock: null, ...parts });
      return;
    }
    const glass = h('div', { class: `glass ${view}` }, face);
    const body = h('div', { class: 'phone' }, glass);
    put('phone', body);
    phone = { key, view, item, body, glass, clock: null, ...parts };
    anim(body, [{ opacity: 0, transform: 'translateY(60px)' }, { opacity: 1, transform: 'none' }], { duration: 520, fill: 'backwards' });
  }
  // 말이 하나씩 도착한다. 화면을 누르거나 자판을 치면(hurry) 남은 말이 바로 다 온다. 처음 말은 방이 열리자마자 있다.
  async function chat(item, speakers, { wait, hurried }) {
    room(item);
    for (const [i, message] of item.messages.entries()) {
      if (!hurried() && (i > 0 || phone.list.children.length)) await wait(Math.min(1500, 620 + [...message.text].length * 28));
      if (!phone) return;
      // 날이 바뀐 자리(6화 「5월」, 「6월」)는 말 앞에 날짜 한 줄을 둔다. 화면 언어를 바꾸면 그 줄도 바뀐다
      if (message.day) phone.list.append(h('p', { class: 'sys day', data: message.day }, message.day[langNow()] ?? message.day.ko));
      const row = bubble(message, speakers);
      // 내가 보낸 말 아래의 상태(8화 「읽음」)는 말과 함께 와 있다
      if (message.status) row.append(sentStatus(message.status));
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
    const body = phone.body; clearInterval(phone.clock); phone = null;
    const a = anim(body, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(120px)' }], { duration: 420 });
    const gone = () => { if (body.isConnected) clear(); };
    if (a) a.onfinish = gone; else gone();
  }
  /* ── 걸려 온 전화(4화) ── */
  // 엄마의 우리말 통화: 이름과 흐르는 통화 시간, 그리고 화면 언어로 옮긴 한 덩이 글. 얼굴 없이 손과 찻잔 사진 위에 든다.
  // 통화가 이어지는 동안(전화 너머 한국어 한 줄까지) 화면이 그대로 있다.
  // 8화: 이미 이어져 있던 통화(from분부터)라 옮긴 글이 없고 이름과 시간만 있다. 시간은 장면이 끝날 때까지 흐른다.
  const clockOf = (sec) => `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;
  const callLabel = (item) => (item.time ? item.time[langNow()] ?? item.time.ko : words().call);
  function call(item) {
    const lang = langNow(), before = (item.from ?? 0) * 60, lines = item.lines ?? [], time = h('p', { class: 'time' }, clockOf(before));
    const name = h('p', { class: 'caller' }, item.caller[lang] ?? item.caller.ko);
    const talk = h('div', { class: 'talk', lang }, lines.map((l) => h('p', {}, l[lang] ?? l.en)));
    const face = [h('div', { class: 'bar', 'aria-hidden': 'true' }, h('span', {}, item.clock ?? '8:40'), h('i')),
      h('div', { class: 'who', role: 'group', 'aria-label': callLabel(item) }, name, time), lines.length ? h('div', { class: 'scroll', tabindex: '0' }, talk) : null].filter(Boolean);
    hold(`call:${item.id}`, 'call', item, face, { name, time, talk, scroll: face[2] ?? null });
    phone.body.classList.toggle('low', !lines.length);
    const began = Date.now();
    phone.clock = setInterval(() => { if (time.isConnected) time.textContent = clockOf(before + Math.floor((Date.now() - began) / 1000)); }, 1000);
    rise(talk, 8);
  }

  /* ── 대본 한 쪽(4화, 5화) ── */
  // 대본 원문 줄, 연필로 그은 줄, 고친 줄, 여백의 연필 글. 같은 장면에서 이어 오는 대본 줄은 같은 쪽에 쌓는다.
  // 그은 줄이 앞서 놓인 원문과 글이 같으면 새 줄을 더하지 않고 그 줄에 연필을 긋는다. 연필 자국은 이야기 속 자국이라 그 줄에만 있다.
  function scriptLine(line) {
    const el = h('div', { class: `sline ${line.role}` }, line.role === 'revised' ? h('p', { class: 'rev' }, words().revised) : null,
      h('p', { class: 'ko', lang: 'ko' }, line.role === 'struck' ? h('span', { class: 'pencil' }, byWord(h, line.text), h('span', { class: 'stroke', 'aria-hidden': 'true' })) : byWord(h, line.text)), gloss(line, 'gloss'));
    el.dataset.text = line.text;
    return el;
  }
  const marginNote = (note, speakers) => h('div', { class: 'margin' }, h('p', { class: 'by' }, nameOf(speakers[note.by] ?? { name: { ko: note.by } })), h('p', { class: 'ko', lang: 'ko' }, byWord(h, note.text)), gloss(note, 'gloss'));
  function scriptPage(item, speakers) {
    script ??= { lines: [], margin: [] };
    if (!page) {
      const body = h('div', { class: 'body' }, script.lines.map(scriptLine)), notes = h('div', { class: 'notes' }, script.margin.map((n) => marginNote(n, speakers)));
      const el = put('script', h('article', { class: 'paper script', tabindex: '0', role: 'region', 'aria-label': words().script }, h('p', { class: 'head' }, words().script), body, notes));
      page = { el, body, notes };
      rise(el);
    }
    let delay = 0;
    const strike = (el, at) => anim(el.querySelector('.stroke'), [{ clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0 0 0)' }], { duration: 420, delay: at, fill: 'backwards' });
    for (const line of item.lines ?? []) {
      // 강의가 쪽 전체를 다시 보내도(앞 쪽의 줄을 되풀이해도) 같은 글의 줄은 한 번만 놓는다. 원문 줄을 긋는 것만 그 자리에서 바꾼다.
      const same = [...page.body.querySelectorAll('.sline')].find((el) => el.dataset.text === line.text);
      if (same && line.role === 'struck' && same.classList.contains('line')) {
        const at = script.lines.findIndex((l) => l.role === 'line' && l.text === line.text);
        if (at >= 0) script.lines[at] = line;
        const next = scriptLine(line);
        same.replaceWith(next);
        strike(next, 240);
        delay = 700;
        continue;
      }
      if (same) continue;
      script.lines.push(line);
      const el = scriptLine(line);
      page.body.append(el);
      anim(el, [{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], { duration: 420, delay, fill: 'backwards' });
      if (line.role === 'struck') strike(el, delay + 420);
      delay += line.role === 'struck' ? 700 : 260;
    }
    for (const note of item.margin ?? []) {
      if (script.margin.some((n) => n.text === note.text && n.by === note.by)) continue;
      script.margin.push(note);
      const el = marginNote(note, speakers);
      page.notes.append(el);
      anim(el, [{ opacity: 0 }, { opacity: 1 }], { duration: 420, delay, fill: 'backwards' });
      delay += 260;
    }
    page.el.scrollTop = page.el.scrollHeight;
  }

  /* ── 그날 밤의 방(5화) ── */
  // 메신저 방 하나: 위에 방 이름과 인원, 아래로 초대 알림, 공지, 대본 카드, 멤버 말풍선(얼굴과 이름), 내 말풍선. 단톡방과 같은 휴대폰 겉이다.
  // members는 강의의 lesson.members[팀](자리마다 { name:T, face }), names는 방 이름(T)이다.
  let roomMembers = null;
  const seatName = (seat) => { const m = roomMembers?.[seat]; return [h('b', { lang: 'ko' }, m?.name?.ko ?? seat), langNow() === 'ko' || !m?.name?.[langNow()] ? null : h('span', { lang: langNow() }, m.name[langNow()])]; };
  function chatRoom(item, members) {
    roomMembers = members;
    if (phone?.view === 'room') return;
    const lang = langNow(), count = h('span', { class: 'count', 'aria-label': words().members(item.members?.from ?? 5) }, String(item.members?.from ?? 5));
    const title = h('p', { class: 'room' }, h('b', { lang: 'ko' }, item.roomName.ko, count), lang === 'ko' ? null : h('span', { lang }, item.roomName[lang]));
    const list = h('div', { class: 'says', role: 'log', 'aria-label': item.roomName[lang] ?? item.roomName.ko });
    const scroll = h('div', { class: 'scroll', tabindex: '0' }, list);
    keep?.disconnect(); keep?.observe(list); keep?.observe(scroll);
    const face = [h('div', { class: 'bar', 'aria-hidden': 'true' }, h('span', {}, item.clock ?? '22:47'), h('i')), h('div', { class: 'head' }, icon('M14.5 5.5 8 12l6.5 6.5'), title), scroll];
    hold('room', 'room', item, face, { list, scroll, title, count, names: item.roomName });
    if (item.thread) { for (const message of item.thread) list.append(roomMessage(message)); settle(); } // 글로 보내는 말에 앞서 와 있던 글(7화)
  }
  // 멤버의 줄 하나. 같은 멤버가 이어 보내면 얼굴과 이름을 되풀이하지 않는다.
  function memberRow(seat, content) {
    const last = phone.list.lastElementChild, first = last?.dataset.from !== seat;
    const m = roomMembers?.[seat];
    // 얼굴 사진이 아직 없거나 받지 못하면 메신저의 기본 얼굴처럼 이름 첫 글자를 둔다(pilot.css의 빈칸 .blank와 이름이 겹치지 않게 empty다)
    const empty = () => h('span', { class: 'face empty', 'aria-hidden': 'true' }, [...(m?.name?.ko ?? '')][0] ?? '');
    const avatar = first && m?.face ? h('img', { class: 'face', src: m.face, alt: '', decoding: 'async' }) : empty();
    if (avatar.tagName === 'IMG') avatar.addEventListener('error', () => avatar.replaceWith(empty()), { once: true });
    return h('div', { class: `say theirs member${first ? '' : ' cont'}`, data: { from: seat } }, first ? avatar : h('span', { class: 'face gap', 'aria-hidden': 'true' }),
      h('div', { class: 'col' }, first ? h('p', { class: 'name' }, seatName(seat)) : null, content));
  }
  function roomMessage(m) {
    let row;
    if (m.kind === 'invite') row = h('p', { class: 'sys', data: { from: 'sys' } }, h('span', { lang: 'ko' }, m.text), gloss(m, 'gloss'));
    else if (m.kind === 'notice') row = memberRow(m.from, h('div', { class: 'notice-card' }, h('p', { class: 'cap' }, words().roomNotice), h('p', { class: 'title', lang: 'ko' }, m.title.ko),
      h('p', { class: 'ko', lang: 'ko' }, m.text), gloss(m, 'gloss')));
    else if (m.kind === 'card') row = memberRow(m.from, h('div', { class: 'doc-card' }, h('div', { class: 'cover' }, h('p', { class: 'title', lang: 'ko' }, m.title.ko)),
      h('div', { class: 'meta' }, h('p', { class: 'ko', lang: 'ko' }, m.text), gloss(m, 'gloss'))));
    else row = memberRow(m.from, h('div', { class: 'bubble' }, h('p', { class: 'ko', lang: 'ko' }, m.text), gloss(m, 'gloss')));
    return row;
  }
  // 방에 말 하나가 도착한다. 처음 말은 방이 열리자마자 있고, 다음 말은 읽을 틈을 두고 온다(hurry면 바로).
  async function roomSay(item, { wait, hurried }) {
    if (!hurried() && phone.list.children.length) await wait(Math.min(1500, 620 + [...item.message.text].length * 24));
    if (phone?.view !== 'room') return;
    const row = roomMessage(item.message);
    phone.list.append(row);
    if (!hurried()) rise(row, 8);
    settle();
    // 초대 알림이 붙으면 인원 표시가 하나 는다. 작고 조용하게.
    if (item.members && phone.count) {
      if (!hurried()) await wait(700);
      if (!phone?.count?.isConnected) return;
      phone.count.textContent = String(item.members.to);
      phone.count.setAttribute('aria-label', words().members(item.members.to));
      anim(phone.count, [{ opacity: 0 }, { opacity: 1 }], { duration: 320 });
    }
  }
  // 내가 보낸 답(말한 뒤)과 멤버의 되묻기(글 말풍선).
  function roomMine(line) {
    if (phone?.view !== 'room') return;
    const row = h('div', { class: 'say mine', data: { from: 'me' } }, h('div', { class: 'bubble' }, h('p', { class: 'ko', lang: 'ko' }, line.text), gloss(line, 'gloss')));
    phone.list.append(row); rise(row, 8); settle();
  }
  // 글로 보내는 말(7화)의 1:1 문자: 그 사람에게서 먼저 와 있던 말을 깔고 연다. 보낸 말은 맨 아래에 붙고, 상태(「전송됨. 읽지 않음」)가 그 아래에 남는다.
  function thread(item, speakers) {
    room({ ...item, kind: 'dm' });
    for (const message of item.thread ?? []) phone.list.append(bubble(message, speakers));
    settle();
  }
  function threadMine(line) {
    if (phone?.view !== 'chat') return;
    const row = bubble({ ...line, from: 'me' }, {});
    phone.list.append(row); rise(row, 8); settle();
  }
  const sentStatus = (line) => h('p', { class: 'sent', role: 'status' }, h('span', { lang: 'ko' }, line.text), gloss(line, 'gloss'));
  function threadStatus(line) {
    const mine = phone?.view === 'chat' && [...phone.list.querySelectorAll('.say.mine')].at(-1);
    if (!mine) return;
    const el = sentStatus(line);
    mine.append(el); rise(el, 4); settle();
  }
  // 방이 떠 있지 않으면 붙이지 않고 false를 돌려준다.
  function roomAsk(seat, text) {
    if (phone?.view !== 'room') return false;
    const row = memberRow(seat, h('div', { class: 'bubble' }, h('p', { class: 'ko', lang: 'ko' }, text)));
    phone.list.append(row); rise(row, 8); settle();
    return true;
  }

  /* ── 내 객석과 문마다의 보상(8화) ── */
  // 무대에서 본 불 꺼진 객석. 오늘 도움 없이 말한 줄만큼 한 자리씩 켜지고(아이돌 문은 응원봉, 배우 문은 사람), 맨 앞 가운데 예약석은 마지막에 켜진다.
  // 1화의 객석(서울행 drawCinema)과 같은 그림과 같은 방법이다: 꺼진 판 위에 오려 둔 조각을 제자리에 그린다. 그림 크기 그대로 두고 CSS가 맞춘다.
  // 글은 없다. 화면을 읽어 주는 기기에만 몇 개가 켜졌는지 알린다. 그림을 못 받으면 같은 수의 작은 빛으로 대신한다. 돌려줌: 다 켜질 때까지의 약속.
  let litCount = 0;
  async function seats(hall, lit, { wait, hurried }) {
    litCount = lit;
    const cv = h('canvas', { class: 'hall', width: hall.w, height: hall.h }), x = cv.getContext('2d');
    put('seats', h('div', { class: 'seats', role: 'img', 'aria-label': words().seatsLit(lit) }, cv));
    const pic = (src) => new Promise((res) => { const img = new Image(); img.onload = () => res(img); img.onerror = () => res(null); img.src = src; });
    const soon = (p) => Promise.race([p, new Promise((res) => { setTimeout(res, 6000, null); })]);      // 답이 오지 않는 그림을 끝없이 기다리지 않는다
    const [base, people] = await Promise.all([soon(pic(hall.base)), soon(pic(hall.people))]);
    if (!cv.isConnected) return;
    const on = hall.seats.slice(0, lit).map((seat) => ({ seat, at: null })), [rx, ry, rr] = hall.reserved;
    let reserved = null;
    const glow = (cx, cy, r, stops) => { const g = x.createRadialGradient(cx, cy, 0, cx, cy, r); for (const [k, a] of stops) g.addColorStop(k, `rgba(255,243,222,${a})`); x.globalCompositeOperation = 'screen'; x.fillStyle = g; x.fillRect(cx - r, cy - r, r * 2, r * 2); x.globalCompositeOperation = 'source-over'; };
    const part = (at, t, ms) => (at === null ? 0 : hurried() ? 1 : 1 - Math.pow(1 - Math.min(1, Math.max(0, t - at) / ms), 3));   // 첫 프레임의 시각은 at보다 조금 앞설 수 있다
    // 먼 줄부터 가까운 줄로 그린다(조각의 아래 끝 기준). 앞사람이 뒷사람을 덮는다
    const order = [...on].sort((a, b) => a.seat[1] + a.seat[3] - b.seat[1] - b.seat[3]);
    function paint(t) {
      let moving = false;
      x.globalAlpha = 1;
      if (base) x.drawImage(base, 0, 0, hall.w, hall.h); else { x.fillStyle = '#0a0a0c'; x.fillRect(0, 0, hall.w, hall.h); }
      for (const p of order) {
        const k = part(p.at, t, 900), [X, Y, w, hh, sx, sy] = p.seat;
        if (p.at !== null && k < 1) moving = true;
        if (!k) continue;
        if (!people) { glow(X + w / 2, Y + hh * .3, w * .3, [[0, .8 * k], [1, 0]]); continue; }
        x.globalAlpha = k;
        x.drawImage(people, sx, sy, w, hh, X, hall.sit ? Y - (1 - k) * hh * .04 : Y, w, hh);
        x.globalAlpha = 1;
      }
      const k = part(reserved, t, 1800);
      if (reserved !== null && k < 1) moving = true;
      // 맨 앞 가운데 자리에 세워 둔 휴대폰 한 대. 화면이 켜지며 자리에 빛이 번진다
      if (k) {
        glow(rx, ry, rr, [[0, .34 * k], [.4, .12 * k], [1, 0]]);
        const pw = rr * .25, ph = pw * 2.02, edge = pw * .05;
        x.save(); x.globalAlpha = k; x.translate(rx, ry); x.rotate(-.035);
        x.fillStyle = '#0b0b0d'; x.beginPath(); x.roundRect(-pw / 2 - edge, -ph / 2 - edge, pw + edge * 2, ph + edge * 2, pw * .17); x.fill();
        const face = x.createLinearGradient(0, -ph / 2, 0, ph / 2); face.addColorStop(0, '#fffaf0'); face.addColorStop(1, '#e6dac6');
        x.fillStyle = face; x.beginPath(); x.roundRect(-pw / 2, -ph / 2, pw, ph, pw * .13); x.fill();
        x.restore();
      }
      return moving;
    }
    let raf = 0;
    const frame = (t) => { if (cv.isConnected && paint(t)) raf = requestAnimationFrame(frame); };
    const kick = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(frame); };
    paint(performance.now());
    await wait(900);
    for (const p of on) { if (!cv.isConnected) return; p.at = performance.now(); kick(); if (!hurried()) await wait(340); }
    if (!hurried()) await wait(900);
    if (!cv.isConnected) return;
    reserved = performance.now(); kick();
    if (!hurried()) await wait(1900);
    if (cv.isConnected) paint(performance.now() + 5000);
  }
  // 문마다의 보상은 서울행과 같은 조각(화면조각/일정.mjs)이 그린다. 자리만 내준다.
  const reward = () => { const el = h('div', { class: 'reward', tabindex: '0' }); put('reward', el); rise(el, 10); return el; };

  // 화면 언어를 바꾸면 이름표와 안내만 그 언어로 바꾼다(대사와 뜻은 그대로).
  function relabel(speakers) {
    const lang = langNow();
    layer.querySelectorAll('.unread .cap').forEach((el) => { el.textContent = words().unread; });
    const view = layer.dataset.view;
    if (view === 'notice' || view === 'result') layer.firstElementChild.setAttribute('aria-label', words().notice);
    if (view === 'notice' && looked) { const ask = layer.querySelector('button.lookup'); if (ask) ask.textContent = words().lookup(looked.text); }
    if (view === 'postit') layer.firstElementChild.setAttribute('aria-label', words().postit);
    if (view === 'paper') labelPaper(layer.firstElementChild);
    if (view === 'fridge') layer.firstElementChild.setAttribute('aria-label', words().fridge);
    if (view === 'seats') layer.firstElementChild.setAttribute('aria-label', words().seatsLit(litCount));
    if (view === 'form' && formLabel) layer.querySelector('.form-line .cell')?.replaceChildren(...cellOf(formLabel, lang));
    if (view === 'script' && page) {
      page.el.setAttribute('aria-label', words().script);
      page.el.querySelector('.head').textContent = words().script;
      page.body.querySelectorAll('.rev').forEach((el) => { el.textContent = words().revised; });
      page.notes.querySelectorAll('.margin').forEach((el, i) => el.querySelector('.by').replaceChildren(...nameOf(speakers[script.margin[i].by] ?? { name: { ko: script.margin[i].by } }).filter(Boolean)));
    }
    if (!phone) return;
    if (phone.view === 'call') {
      phone.name.textContent = phone.item.caller[lang] ?? phone.item.caller.ko;
      phone.talk.lang = lang;
      phone.talk.replaceChildren(...(phone.item.lines ?? []).map((l) => h('p', {}, l[lang] ?? l.en)));
      phone.glass.querySelector('.who').setAttribute('aria-label', callLabel(phone.item));
      return;
    }
    if (phone.view === 'room') {
      phone.title.replaceChildren(h('b', { lang: 'ko' }, phone.names.ko, phone.count), ...(lang === 'ko' ? [] : [h('span', { lang }, phone.names[lang])]));
      phone.count.setAttribute('aria-label', words().members(Number(phone.count.textContent)));
      phone.list.setAttribute('aria-label', phone.names[lang] ?? phone.names.ko);
      phone.list.querySelectorAll('.notice-card .cap').forEach((el) => { el.textContent = words().roomNotice; });
      for (const row of phone.list.querySelectorAll('.say.member')) row.querySelector('.name')?.replaceChildren(...seatName(row.dataset.from).filter(Boolean));
      return;
    }
    phone.title.replaceChildren(h('b', { lang: 'ko' }, phone.item.room.ko), ...(lang === 'ko' ? [] : [h('span', { lang }, phone.item.room[lang])]));
    phone.list.setAttribute('aria-label', phone.item.room[lang] ?? phone.item.room.ko);
    for (const row of phone.list.querySelectorAll('.say.theirs')) row.querySelector('.name')?.replaceChildren(...nameOf(speakers[row.dataset.from]).filter(Boolean));
    for (const day of phone.list.querySelectorAll('.day')) day.textContent = day.dataset[lang] ?? day.dataset.ko;
  }
  return Object.freeze({ el: layer, clear, newScene, notice, result, postit, form, fridge, chat, unread, erase, lower, relabel, call, monitor, script: scriptPage, room: chatRoom, roomSay, roomMine, roomAsk, paper, thread, threadMine, threadStatus, seats, reward,
    get phone() { return !!phone; }, get phoneView() { return phone?.view ?? null; }, get board() { return !!board; }, get page() { return !!page; } });
}
