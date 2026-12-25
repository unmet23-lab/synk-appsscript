/* 솔리오 표준의 기능 하나를 방에서 보이는 판(2026-12-24). 어느 기능이든 이 판 하나가 그린다.
   이름과 지금의 말, 시작 단추, 건마다의 줄과 단추는 본체의 얼굴에서 나온다(solio-std-view.mjs). 기능마다 다른 것은 적는 칸뿐이라 그것만 받는다(내 사이트는 아래의 SITE_FACE).
   짜임은 한 번만 짓고 바뀐 글과 줄만 고친다. 그래서 적으시던 글과 초점이 그대로 있다. 모든 글은 textContent로 넣고, 회원이 바뀌면 바로 비운다 */
import { stdCure, stdDoor, stdHead, stdLines, stdReply } from './solio-std-view.mjs';

/* 적으신 주소를 보내기 전에 다듬는다. 앞뒤 빈칸을 지우고, 방식이 없으면 https를 붙인다. 이 PC의 경로와 다른 방식은 그대로 두어 본체가 거절하게 한다.
   한글 도메인(내사이트.com)도 받는다. 「example.com:8080」의 앞부분은 방식이 아니라 주소다 */
export function siteAddress(raw) {
  const v = String(raw ?? '').trim();
  if (!v || /^[a-z][a-z0-9+.-]*:(?!\d)/i.test(v) || /^[a-z]:[\\/]/i.test(v) || v.startsWith('\\') || v.startsWith('/')) return v;
  return /^[^\s:/?#\\]+\.[^\s:/?#\\]{2,}(?:[:/?#].*)?$/u.test(v) ? 'https://' + v : v;
}
/* 내 사이트. list는 적어 두신 것마다의 줄, add와 remove는 카드의 적기 이름과 그 말이다. fix는 이 방을 열어 달라는 답이 왔을 때 여기서 하실 일이고, fixFull은 자리가 다 차 있을 때의 말이다 */
export const SITE_FACE = Object.freeze({
  id: 'site-watch', name: '내 사이트', unit: '곳', empty: '홈페이지나 쇼핑몰, 공개 링크를 적어 두시면 손님께도 잘 열리는지, 보안 인증서가 언제 끝나는지 봐 드립니다.', fix: '새 주소를 적어 더하신 뒤 지금 주소는 지워 주세요.',
  fixFull: '자리가 다 차 있어 지금 주소를 먼저 지우셔야 새 주소를 적으실 수 있습니다. 지우시기 전에 주소를 따로 적어 두시면 편합니다.',
  list: mine => mine.items.map(i => ({ key: i.id, name: i.label, sub: i.url })), limit: mine => mine.limit,
  add: Object.freeze({
    name: 'add', label: '주소 추가', aria: '확인할 주소 더하기', said: '주소를 더했습니다. 바로 확인해 드립니다.', same: '이미 적어 두신 주소입니다.', none: '확인할 주소를 적어 주세요.',
    fields: Object.freeze([{ key: 'url', label: '주소', hint: 'https://내사이트.com', max: 512, mode: 'url', clean: siteAddress }, { key: 'label', label: '이름(선택)', hint: '예: 쇼핑몰', max: 60, clean: v => v.trim() }]),
  }),
  remove: Object.freeze({ name: 'remove', label: '지우기', said: '주소를 지웠습니다.', back: '지운 주소 되돌리기', backSaid: '지운 주소를 되돌렸습니다.' }),
});

const LOADING = '불러오는 중입니다.', LOST = '지금은 불러오지 못했습니다. 잠시 뒤 다시 열어 주세요.';

/* bridge는 solio-std-bridge.mjs의 다리, onOpen은 다른 자리를 여는 일이다. show(회원, 열림)이 그 회원의 판을 세우고, 회원이 null이면 비운다. name은 본체의 답이 오기 전에 세울 이름이다 */
export function mountStdFace(host, bridge, { id, name = '', unit, empty, fix = '', fixFull = fix, list: entries = null, limit = null, add = null, remove = null, doc = host?.ownerDocument, now = () => Date.now(), onOpen = () => {} } = {}) {
  if (!host || !bridge) return { show() { return Promise.resolve(); }, dispose() {} };
  const el = (tag, cls, text = '') => { const n = doc.createElement(tag); n.className = cls; n.textContent = text; return n; };
  const put = (n, text) => { if (n.textContent !== text) n.textContent = text; };
  let owner = null, shown = false, gen = 0, seq = 0, reading = null, off = null, f = null, lost = '', busy = false, asking = false, drawn = '', told = '', heard = false, stood = null;

  /* 하는 동안에는 단추를 끄지 않고 받지 않는다. 껐다 켜면 키보드의 초점이 사라진다 */
  function button(cls, label, does) {
    const b = el('button', cls, label);
    b.type = 'button';
    b.addEventListener('click', () => { if (!busy && b.getAttribute('aria-disabled') !== 'true') void does(); });
    return b;
  }
  const rest = (b, on) => (on ? b.setAttribute('aria-disabled', 'true') : b.removeAttribute('aria-disabled'));

  const head = el('header', 'sfv-head'), title = el('h2', 'sfv-title'), say = el('p', 'sfv-say'), then = el('p', 'sfv-then');
  title.id = `sfv-${id}`;
  say.setAttribute('role', 'status');
  head.append(title, say, then);
  const form = el('form', 'sfv-add'), addBtn = el('button', 'sfv-go', add?.label), inputs = (add?.fields || []).map(x => {
    const box = el('label', 'sfv-field'), input = el('input', 'sfv-in');
    box.dataset.field = x.key;
    Object.assign(input, { type: 'text', name: x.key, autocomplete: 'off', spellcheck: false, maxLength: x.max, placeholder: x.hint });
    if (x.mode) input.inputMode = x.mode;
    box.append(el('span', 'sfv-lab', x.label), input);
    form.append(box);
    return input;
  });
  form.setAttribute('aria-label', add?.aria || '');
  form.noValidate = true;
  form.hidden = !add;
  addBtn.type = 'submit';
  form.append(addBtn);
  const bar = el('div', 'sfv-bar'), count = el('span', 'sfv-count'), backBtn = button('oss-ghost', remove?.back, () => act({ do: 'undo' }, () => bridge.undo(id, f.rev), remove.backSaid)), startBtn = button('', '', turn), cureBtn = button('oss-pill', '', cure);
  bar.append(count, backBtn, startBtn, cureBtn);
  const ask = el('div', 'sfv-ask'), askSay = el('p', 'sfv-text'), askMore = el('p', 'sfv-text'), yes = button('oss-pill', '', cure), no = button('oss-ghost', '', () => { asking = false; paint(); cureBtn.focus(); });
  ask.setAttribute('role', 'group');
  ask.append(askSay, askMore, yes, no);
  const live = el('p', 'sfv-live');
  live.setAttribute('role', 'status');
  const list = el('ol', 'sfv-list');
  host.classList.add('oss-host', 'fx-host');
  host.setAttribute('role', 'region');
  host.setAttribute('aria-labelledby', title.id);
  host.replaceChildren(head, form, bar, ask, live, list);

  /* 이 방을 여는 단추는 방 안에서는 뜻이 없다. 문이 없는 기능으로 보면 다시 해 보는 단추가 선다 */
  const inside = () => ({ ...f, door: null });
  const cureOf = () => (f?.why && stdHead(f, { now: now() }).mood === 'stop' ? stdCure(inside(), f.why, { asking }) : null);
  const mineOf = () => (entries && f?.mine ? entries(f.mine) : []);
  function rowsOf() {
    const lines = f ? stdLines(inside(), now()) : [];
    if (!entries) return lines.map(l => ({ ...l, name: l.title, sub: '', text: [l.line, l.note], facts: l.rows, can: false }));
    return mineOf().map(m => {
      const l = lines.find(x => x.key === m.key) || { mark: '', tone: 'idle', word: f.state === 'working' ? '확인하는 중' : '확인 전', say: '', rows: [], note: '', acts: [], back: '' };
      return { ...l, ...m, text: [l.say, l.note], facts: l.rows.filter(([, v]) => !m.sub.includes(v)), can: true };
    });
  }
  function rowEl(r, n) {
    const li = el('li', 'sfv-row'), main = el('div', 'sfv-main'), facts = el('div', 'sfv-facts'), acts = el('div', 'sfv-acts');
    li.dataset.tone = r.tone;
    main.append(el('b', 'sfv-name', r.name));
    if (r.sub) main.append(el('small', 'sfv-sub', r.sub));
    for (const [k, v] of r.facts) facts.append(el('span', 'sfv-fact', `${k} ${v}`));
    const key = (b, name) => { b.dataset.k = `${r.key}:${name}`; return b; };
    li.append(main, facts, el('span', 'sfv-word', r.word));
    if (r.can && remove) { const b = key(button('sfv-del', remove.label, () => drop(r.key, n)), 'remove'); b.setAttribute('aria-label', `${r.name} ${remove.label}`); li.append(b); }
    for (const t of r.text) if (t) li.append(el('p', 'sfv-text', t));
    for (const a of r.acts) { const b = key(button('oss-ghost', a.label, () => (a.run.open ? onOpen(a.run.open) : act(a.run.std, () => tell(a.run.std)))), a.id); rest(b, a.busy || a.disabled); acts.append(b); }
    if (r.back) acts.append(key(button('oss-ghost', r.back, () => act({ do: 'undo' }, () => bridge.undo(id, r.mark), r.tone === 'idle' ? '다시 알려 드립니다.' : '')), 'back'));
    if (acts.childNodes.length) li.append(acts);
    return li;
  }
  const tell = p => bridge[p.do](p.id, ...(p.do === 'answer' ? [p.what] : []), p.seen);

  function paint() {
    if (!shown) return;
    const c = cureOf(), mine = mineOf(), run = f?.state === 'working', most = f?.mine && limit ? limit(f.mine) : 0, full = !!most && mine.length >= most, closed = !f?.mine || full;
    const can = !!f && !c && (run || !!f.start) && (!entries || mine.length > 0); // 시작 단추가 설 때
    const { say: big, then: small } = f ? stdHead({ ...f, note: told }, { now: now(), unit, empty: f.mine && !mine.length ? empty : '', can }) : { say: lost || LOADING, then: '' };
    put(title, f?.name || name); put(say, big); put(then, small);
    for (const i of inputs) i.disabled = closed;
    addBtn.disabled = closed;
    count.hidden = !entries || !f?.mine;
    if (!count.hidden) put(count, `등록 ${mine.length}${most ? '/' + most : ''}${full ? '. 하나를 지우시면 새로 더하실 수 있습니다.' : ''}`); // 적는 칸이 흐려진 까닭을 말한다
    backBtn.hidden = !remove || f?.back?.name !== remove.name;
    startBtn.hidden = !can;
    if (!startBtn.hidden) put(startBtn, run ? '확인하는 중' : f.start);
    rest(startBtn, run);
    cureBtn.hidden = !c || !!c.consent;
    if (c) put(cureBtn, c.label);
    ask.hidden = !c?.consent;
    if (c?.consent) { put(askSay, c.consent.head); put(askMore, c.consent.market); put(yes, c.consent.confirm); put(no, c.consent.cancel); }
    // 꽉 찬 단추는 하나다. 멈췄으면 푸는 단추, 적으신 것이 없으면 더하는 단추, 그 밖에는 시작 단추
    addBtn.className = (c || (entries && mine.length) ? 'oss-ghost' : 'oss-pill') + ' sfv-go';
    startBtn.className = 'oss-pill sfv-start';
    bar.hidden = [backBtn, startBtn, cureBtn].every(n => n.hidden) && !mine.length;
    const rows = rowsOf(), was = JSON.stringify(rows);
    if (was === drawn) return;
    // 줄을 새로 세울 때는 보시던 단추에 초점을 돌려준다. 그 단추가 없어졌으면 그 줄의 다른 단추나 판의 큰 단추, 그것도 없으면 적는 칸이다. 지우기로는 보내지 않는다. Enter를 또 누르시면 지워진다
    const at = list.contains(doc.activeElement) ? doc.activeElement.dataset.k : null;
    drawn = was;
    list.setAttribute('aria-label', f?.name || name);
    list.replaceChildren(...rows.map(rowEl));
    if (at) { const all = [...list.querySelectorAll('[data-k]')], row = at.slice(0, at.lastIndexOf(':') + 1); (all.find(b => b.dataset.k === at) || all.find(b => b.dataset.k.startsWith(row) && !b.classList.contains('sfv-del')) || [startBtn, cureBtn].find(b => !b.hidden) || inputs[0])?.focus({ preventScroll: true }); }
  }

  /* 누르신 뒤의 한 줄. 된 일의 말(done)은 그 뒤에 본 것이 달라지면 지나간 말이라 내린다. 「괜찮습니다」 아래에 「고치고 돌아오시면 바로 다시 확인합니다」가 남지 않는다.
     안 된 일의 말은 누르신 것이 되지 않았다는 뜻이라 다음에 누르실 때까지 둔다 */
  const shape = () => JSON.stringify([f?.why?.key, f?.next, f?.items?.map(i => [i.key, i.mark, i.state, i.at])]);
  function speak(text, done = false) { put(live, text); stood = text && done ? shape() : null; }
  const settle = () => { if (stood && stood !== shape()) speak(''); };
  /* 한 번 알릴 말(되살렸습니다). 보여 드렸으면 본체에 보셨다고 알리고, 이 방을 보고 계신 동안에는 그대로 세워 둔다. 알리지 않으면 며칠 뒤에 여셔도 방금 되살린 것처럼 나온다.
     본체가 그 말을 내린 뒤에 같은 말이 또 오면 새로 난 일이다. 그때도 보셨다고 알린다 */
  function noted(note) {
    if (!note) { heard = false; return; }
    if (!shown || (heard && told.includes(note))) return;
    told = note; heard = true;
    void bridge.answer(id, 'seen');
  }
  /* 겹쳐 부른 읽기는 가장 나중 것이 답이다. 먼저 부른 쪽도 그 답까지 기다린다. 그래야 됐는지를 옛 판으로 말하지 않는다 */
  function load() {
    const g = gen, n = ++seq;
    return (reading = read(g, n));
  }
  async function read(g, n) {
    const r = await bridge.look(id);
    if (g !== gen) return undefined;
    if (n !== seq) return reading;
    if (Array.isArray(r?.items)) { f = r; lost = ''; if (!r.why) asking = false; noted(r.note); settle(); } else if (!f) lost = r?.code === 'SIGN_IN_REQUIRED' || r?.code === 'AUTH_CHANGED' ? '' : LOST; // 열쇠가 오면 다리가 다시 읽으라고 알린다
    return paint();
  }
  /* 시키신 일 하나. p는 stdReply가 읽는 꼴이고 said는 잘됐을 때의 말이다. 됐으면 true. 그사이 회원이 바뀌었으면 답을 버린다 */
  async function act(p, call, said = '') {
    const g = gen;
    busy = true; speak('');
    const r = stdReply(p, await call());
    if (g !== gen) return false;
    await load();
    if (g !== gen) return false;
    busy = false;
    if (!shown) return r.ok; // 그사이 다른 자리로 가셨다. 거기서 화면을 갑자기 바꾸지 않고, 감춰진 방에 적어 두지도 않는다. 며칠 뒤에 여시면 방금 일처럼 선다
    speak(r.note && r.note === f?.why?.say ? '' : r.note || r.say || (r.ok ? said : ''), r.ok); // 판의 머리가 하는 말을 되풀이하지 않는다
    if (r.open && JSON.stringify(r.open) === JSON.stringify(stdDoor(f?.door))) { speak(addBtn.disabled ? fixFull : fix); if (!addBtn.disabled) inputs[0]?.focus(); } else if (r.open) onOpen(r.open); // 적는 칸이 꺼져 있으면 초점은 누르신 단추에 둔다. 지우기로 옮기면 Enter를 또 누르실 때 지워진다
    return r.ok;
  }
  async function turn() {
    const g = gen, was = f, guess = { ...f, state: 'working', start: null, progress: null };
    f = guess;
    speak(''); paint();
    const r = stdReply({ do: 'turn' }, await bridge.turn(id));
    if (g !== gen) return;
    await load();
    if (g !== gen) return;
    if (f === guess) { f = was; paint(); } // 받지 않았고 새 판도 오지 않았다(로그인을 다시 확인하는 동안). 하지도 않는 일을 하는 중이라고 하지 않고, 단추도 다시 누르실 수 있게 둔다
    if (shown && !r.ok && !f?.why) speak(r.note); // 멈춘 까닭은 판의 머리가 한다
  }
  function cure() {
    const { run } = cureOf() || {};
    if (!run) return undefined;
    if (run.open) return onOpen(run.open);
    if (run.std.ask && !asking) { asking = true; paint(); return yes.focus(); }
    asking = false;
    return act(run.std, () => tell(run.std));
  }
  async function send() {
    if (busy || addBtn.disabled) return;
    const input = Object.fromEntries(add.fields.map((x, n) => [x.key, x.clean(inputs[n].value)]).filter(([, v]) => v)), was = mineOf().length;
    if (!input[add.fields[0].key]) { speak(add.none); inputs[0].focus(); return; }
    if (!(await act({ do: 'edit' }, () => bridge.edit(id, add.name, input, f.rev), add.said))) { if (owner) inputs[0].focus(); return; }
    if (shown && mineOf().length === was) speak(add.same);
    for (const i of inputs) i.value = '';
  }
  /* 지운 뒤 초점은 같은 자리의 다음 줄로, 없으면 앞 줄로, 다 지우셨으면 적는 칸으로 간다 */
  async function drop(key, n) {
    if (!(await act({ do: 'edit' }, () => bridge.edit(id, remove.name, { id: key }, f.rev), remove.said))) return;
    const all = [...list.querySelectorAll('.sfv-del')];
    (all[Math.min(n, all.length - 1)] || inputs[0])?.focus({ preventScroll: true });
  }
  const onSubmit = e => { e.preventDefault(); void send(); };
  form.addEventListener('submit', onSubmit);
  function clear() {
    gen++; owner = null; shown = false; f = null; lost = ''; busy = false; asking = false; drawn = ''; told = ''; heard = false;
    off?.(); off = null;
    list.replaceChildren(); speak('');
    for (const i of inputs) i.value = '';
    host.hidden = true;
  }
  clear();
  return {
    /* 다른 자리를 잠깐 다녀오시는 동안(open이 거짓)에는 감추기만 하고 적으시던 글을 둔다. 비우는 것은 회원이 바뀌었을 때뿐이다 */
    show(next, open = true) {
      if ((next || null) !== owner) { clear(); owner = next || null; }
      const was = shown;
      shown = !!owner && open;
      host.hidden = !shown;
      if (was || !shown) { if (shown) paint(); else if (was) { asking = false; told = ''; heard = false; speak(''); } return Promise.resolve(); }
      off ??= bridge.onChanged(news => { if (shown && (!news?.ids?.length || news.ids.includes(id))) void load(); });
      paint();
      return load();
    },
    dispose() { clear(); form.removeEventListener('submit', onSubmit); },
  };
}
