/* 다 짠 하루. 병풍이 내려앉아 하루의 시간표가 되고, 뒤에 있던 모형에 길이 놓인다 */
import { S, city, wall, row, app, side, sound, change, calm, wide, tall, busy, isBusy, stand, sink, drop, frame, make, $ } from '../stage.mjs';
import { ruler } from '../view/ruler.mjs';
import { signs, towns } from '../view/labels.mjs';
import { tell, fresh, press, speak } from '../view/say.mjs';
import { button, stand as upright } from '../view/panes.mjs';
import { picture, seen } from '../view/pictures.mjs';
import { pictureIn } from '../view/album.mjs';
import { clamp } from '../view/spring.mjs';
import { PLACE } from '../core/places.mjs';
import { sun } from '../core/sun.mjs';
import { days } from '../core/link.mjs';
import * as E from '../core/engine.mjs';
import * as W from '../core/words.mjs';
import * as nav from '../nav.mjs';
import { brain, keep } from '../mind.mjs';
import { notices, recheck } from '../notes.mjs';
import { store } from '../draft.mjs';
import { build, lamps, share, stayFor, mean, key, stopPane, follow, mAt, first, last, nameAt } from './flow.mjs';
import { scene } from './index.mjs';

/* 이보다 오래 옮기는 길은 카드에서 빼지 않고 말한다 */
const FAR = 25;
/* 지난 하루는 보기만 한다. 고치려면 새 날짜로 옮긴다 */
const gone = () => days(S.t) === 'past';
/* 사진을 한 번 눌러 보신 뒤에는 누르라는 말을 걷는다 */
let used = false;
const byKey = () => app.dataset.by === 'key', stay = $('#stay');
const at = i => S.stops[i].arrive + Math.min(12, S.stops[i].stay / 3);
const light = () => sun(S.t.date);
/* 마지막으로 그렸을 때 지난 하루였는지 */
let past = false;
/* 고치기 전의 하루를 담아 두면 한 번에 되돌릴 수 있다 */
export const keepsake = text => ({ text, t: S.t, stops: S.stops.map(s => ({ ...s })), edits: [...S.edits], day: S.day });

/* 단추를 새로 만들어도 글쇠로 누르던 자리를 지킨다. 그 단추가 없어졌으면 다른 자리(or)로 옮긴다 */
const called = b => b.getAttribute('aria-label') || b.textContent;
function holdFocus(box) {
  const was = box.contains(document.activeElement) ? called(document.activeElement) : null;
  return or => { if (was) ([...box.querySelectorAll('button')].find(b => called(b) === was) || or)?.focus({ preventScroll: true }); };
}

export const day = {
  /* how: draw 처음 짜서 길을 하나씩 놓는다, open 저장하거나 받은 하루를 연다, again 새로 고친 뒤 되살린다 */
  enter({ stops = S.day.stops, how = 'draw', push = true, m } = {}) {
    const from = S.scene;
    S.turn = (S.turn || 0) + 1;
    change('day');
    S.leave = () => { stay.hidden = true; };
    delete app.dataset.versus;
    Object.assign(S, {
      stops: stops.map(key), sel: -1, cur: -1, row: -1, hover: null, play: null, edit: null,
      versus: false, now: false, leaving: false, rush: () => this.rush(),
    });
    past = gone();
    if (push) nav.push('day');
    ruler.show(false);
    towns.clear();
    $('.grip')?.remove();
    if (!S.stops.length) return this.none();
    const st = S.stops, n = st.length, avg = mean(st), old = row.panes, quick = how === 'again' || calm();
    S.draw = S.drawTo = 0;
    S.color = !quick;
    signs.clear();
    build(day.tap);
    S.m = quick ? m ?? at(0) : Math.max(300, first() - 90);
    S.goal = m ?? first();
    S.pace = 2.4;
    city.time(S.m, true);
    city.light(lamps());
    city.fly = 2.2;
    city.dark(null);
    this.word(fresh());
    /* 답을 고르던 사진은 물러난다. 글쇠와 화면 읽기의 자리를 하루의 첫 단추로 옮긴다 */
    const on = document.activeElement;
    if (from && (!on || on === document.body || wall.layer.contains(on))) $('#do button')?.focus({ preventScroll: true });
    sound.slide(.5);
    stand('day', !old.length);
    wall.lid.to = 1;
    /* 넓은 화면은 사진과 왼쪽 칸이 모형을 다 가린 사이에 하루 자리로 옮겨 두고, 병풍이 내려가며 드러낸다 */
    const veil = !tall() && old.length > 0 && !quick;
    if (veil) {
      wall.tall.to = wall.tall.x;
      wall.after(240, () => {
        if (S.scene !== 'day') return;
        stand('day');
        frame(true);
        city.cam.k *= .92;
        signs.arrange();
        city.go();
      });
    } else { frame(quick); signs.arrange(); }
    for (const p of old) p.el?.classList.add('gone');
    const made = st.map(s => this.pane(s, avg, { from: old.length ? 0 : share(s.stay, avg), low: old.length || quick ? 1 : 0 }));
    S.panes = made;
    row.panes = [...old, ...made];
    if (quick) {
      for (const p of made) { p.w.x = p.w.to = p.to; }
      drop(old);
      S.draw = S.drawTo = 1;
      signs.show();
      city.fly = 0;
      S.rush = null;
      busy(60);
      follow(this.turned);
      this.lay();
      this.card();
    } else {
      /* 사진이 하나 놓일 때마다 길도 그곳까지 이어진다 */
      const lead = veil ? 960 : old.length ? 760 : 420, gap = Math.min(200, 1500 / n), end = lead + n * gap;
      busy(end + 700);
      made.forEach((p, i) => wall.after(lead + i * gap, () => {
        if (!i) for (const q of old) q.w.to = 0;
        p.w.to = p.to;
        p.up.to = 1;
        signs.list[i]?.classList.add('show');
        S.drawTo = n > 1 ? i / (n - 1) : 1;
        sound.tok(.55 + i * .05);
        city.go();
      }, 'rise'));
      wall.after(end + 640, () => { drop(old); city.fly = 0; S.rush = null; }, 'rise');
      wall.after(end + 1300, () => this.play(), 'play');
    }
    this.plus();
    scene.versus.ahead();
    notices();
    store();
    speak(`${W.titleText(S.t, st)}. ${W.hour(first())}부터 ${W.hour(last())}까지 ${W.count(n)} 곳입니다.`, 900);
    return null;
  },
  /* 사진이 다 서기 전에 하나를 누르면, 남은 것을 한꺼번에 세우고 바로 연다 */
  rush() {
    S.rush = null;
    wall.forget('rise');
    for (const p of S.panes) { p.w.to = p.to; p.up.to = 1; }
    drop(row.panes.filter(p => !S.panes.includes(p)));
    S.drawTo = 1;
    city.fly = 0;
    signs.show();
    busy(40);
  },
  pane(s, avg, { from, low }) {
    const o = stopPane(s), p = wall.pane({ ...o, w: share(s.stay, avg), from, low });
    p.id = o.id;
    seen(p.pic, () => wall.go());
    p.el = button(o, i => day.tap(i));
    p.el.pane = p;
    return p;
  },
  /* 사진 줄 끝의 좁은 칸. 곳을 하나 더 넣는다 */
  plus() {
    let b = $('.plus');
    if (!b) {
      b = make('button', 'plus');
      b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg><span>곳 넣기</span>';
      b.setAttribute('aria-label', '곳 넣기');
      wall.layer.append(b);
    }
    b.hidden = gone();
    b.onclick = () => { sound.wake(); scene.find(); };
  },
  none() {
    sink();
    city.dark(1);
    S.pts = [];
    signs.clear();
    $('#here').hidden = true;
    change('none');
    const m = (S.day?.missing || []).find(x => x.fix), why = S.day?.missing?.[0];
    tell('고르신 시간에는', '갈 수 있는 곳이 없습니다', why ? W.missing(why, S.t) : '시간을 바꾸면 하루를 짤 수 있습니다.', [
      m && { key: 'fix', kind: 'main', text: W.fixText(m.fix, S.t), run: () => scene.fix(m) },
      { key: 'time', kind: m ? 'side' : 'main', text: '시간 바꾸기', run: () => scene.restart({ keep: true }) },
      { key: 'back', kind: 'bare', text: '이전', run: () => nav.back() },
    ], fresh());
    notices();
    store();
    return null;
  },
  /* 하루가 저절로 한 번 흐른다. 손을 대면 멈춘다 */
  play() {
    if (S.scene !== 'day' || S.versus || S.hold || S.sel >= 0 || document.querySelector('dialog[open]')) return;
    S.color = false;
    this.lay();
    S.play = { a: S.m, b: last(), dur: 1.6 + S.stops.length * 1.15, p: 0, even: true };
    city.go();
  },
  gone,
  turned: () => { if (S.versus || S.scene !== 'day') return; day.lay(); day.card(); },

  /* ---------- 말 ---------- */
  word(quick) {
    const st = S.stops, i = S.sel;
    this.step();
    if (i >= 0 && !wide()) {
      const s = st[i], why = W.because(s, S.t, light(), st[i - 1]), go = s.go ? `앞 장소에서 ${W.GO[s.go.how]} ${s.go.min}분입니다` : '';
      const text = this.brief(PLACE[s.id].note, why, W.but(s, S.t), go, s.go?.min > FAR);
      return tell(nameAt(s), `${W.num(W.clock(s.arrive))}부터 ${W.span(s.stay)}`, text, this.acts(i), quick);
    }
    const [a, b] = W.title(S.t, st), over = st.some(s => s.late), from = W.num(W.clock(first())), to = W.num(W.clock(last()));
    const tip = wide() || S.note || used ? '' : `<br>${W.bits('사진을 누르면 다른 곳으로 바꿀 수 있습니다.')}`;
    if (gone()) {
      return tell(`${a} `, b, W.bits(`이미 지난 ${W.dayFull(S.t.date)} 하루입니다.`, `${W.count(st.length)} 곳입니다.`), [
        { key: 'go', kind: 'main', text: '이 코스로 다시 가기', run: () => scene.revive() },
        { key: 'trip', text: '길 보기', run: () => scene.trip() },
      ], quick);
    }
    return tell(`${a} `, b, this.sum(`${from}부터 ${to}까지`, tip), [
      { key: 'go', kind: 'main', text: over ? '시간 다시 맞추기' : '이대로 출발', run: () => over ? this.settle() : scene.trip() },
      { key: 'versus', text: '답 하나만 바꿔 보기', run: () => scene.versus.enter() },
    ], quick);
  },
  /* 하루의 첫 줄은 고르신 답이 어떻게 들어갔는지다. 좁은 화면에서는 곳의 수를 빼고 옮기는 시간을 한데 모으고, 낮은 화면에서는 누르라는 말까지 뺀다 */
  sum(when, tip) {
    const st = S.stops, won = W.wishes(st, S.t), low = city.h < 700, long = W.bits(`${when} ${W.count(st.length)} 곳입니다.`, W.legs(st));
    if (!won) return long + tip;
    const all = W.moving(st), short = W.bits(all ? `${when}, ${all}.` : `${when}입니다.`);
    return `${W.bits(`<em>${won}</em>`)}<br>${wide() && !low ? long : short}${low ? '' : tip}`;
  },
  /* 이 하루를 「저장한 하루」에 적는다. 적어 둔 것이면 그 자리에 덮는다 */
  save() {
    const kept = keep.save({ id: S.saved, from: S.from, t: S.t, stops: S.stops, title: W.titleText(S.t, S.stops), state: 'made', done: [] });
    S.saved = kept?.id || S.saved;
  },
  /* 휴대폰의 열린 칸에는 세 줄까지만 적는다. 넘치면 덜 중요한 말부터 뺀다. 멀리 옮겨 가는 곳이면 그 시간은 빼지 않는다 */
  brief(note, why, no, go, far) {
    const probe = make('p', 'sub probe');
    const html = list => W.bits(`${note}.`, ...list.filter(Boolean).map(x => why.includes(x) ? `<em>${x}.</em>` : `${x}.`));
    side.append(probe);
    const fits = list => { probe.innerHTML = html(list); return probe.offsetHeight < parseFloat(getComputedStyle(probe).lineHeight) * 3.4; };
    const near = [[why[0], no || why[1], go], no ? [why[0], no] : [why[0], go], [no || why[0]]];
    const pick = (far ? [[why[0], no, go], [why[0], go], [no, go], [go]] : near).find(fits) || [];
    probe.remove();
    return html(pick);
  },
  acts(i) {
    const more = { key: 'more', text: '자세히', run: () => scene.place(S.stops[S.sel].id) };
    if (gone()) return [more];
    return [
      { key: 'swap', kind: wide() ? 'side' : 'main', text: '다른 곳 보기', run: () => this.swap(1) },
      S.stops.length > 1 && { key: 'drop', text: '빼기', run: () => this.drop() },
      more,
    ].filter(Boolean);
  },
  stepper(s) {
    const d = make('div', 'stay'), a = make('button', 'sq', '−'), b = make('b', '', W.span(s.stay)), c = make('button', 'sq', '+');
    a.setAttribute('aria-label', '머무는 시간 15분 줄이기');
    c.setAttribute('aria-label', '머무는 시간 15분 늘리기');
    a.onclick = () => this.more(-15);
    c.onclick = () => this.more(15);
    d.append(make('small', '', '머무는 시간'), a, b, c);
    return d;
  },
  /* 넓은 화면은 지금 있는 곳의 칸에, 다른 화면은 연 곳의 시각 곁에 머무는 시간 단추를 세운다 */
  step() {
    const s = S.sel >= 0 && !wide() && !gone() ? S.stops[S.sel] : null;
    stay.hidden = !s;
    if (!s) return;
    if (!stay.firstChild) stay.append(...this.stepper(s).childNodes);
    $('b', stay).textContent = W.span(s.stay);
  },
  /* 왼쪽 아래에 지금 있는 곳을 적는다. 사진을 눌러 열면 고치는 단추가 붙는다 */
  card() {
    const box = $('#here'), i = S.sel >= 0 ? S.sel : S.row;
    box.hidden = !wide() || S.scene !== 'day' || S.versus || i < 0;
    if (box.hidden) return;
    const s = S.stops[i], p = PLACE[s.id], head = make('div', 'head'), text = make('p'), keep = holdFocus(box);
    head.append(make('time', '', W.clock(s.arrive)), make('small', '', s.go ? `${W.GO[s.go.how]} ${s.go.min}분` : ''));
    const why = W.because(s, S.t, light(), S.stops[i - 1]).map(x => `<em>${x}.</em>`), no = W.but(s, S.t);
    text.innerHTML = W.bits(`${p.note}.`, ...why, no && `${no}.`);
    box.replaceChildren(head, make('b', '', p.name), text);
    if (S.sel < 0) {
      if (!used && !gone()) box.append(make('small', 'tip', '사진을 누르면 다른 곳으로 바꾸거나 뺄 수 있습니다.'));
      return void keep(S.panes[i]?.el);
    }
    const d = make('div', 'do');
    d.append(...this.acts(i).map(a => press(a)));
    box.append(gone() ? '' : this.stepper(s), d);
    keep(S.panes[i]?.el);
  },
  lay() {
    const st = S.stops, n = st.length, avg = mean(st), open = S.sel, r = wide() ? .36 : .5;
    if (S.panes.length !== n) return;
    S.panes.forEach((p, i) => {
      const own = share(st[i].stay, avg), here = i === S.cur && !S.pulling, h = S.hover === p.id;
      if (isBusy() && !p.w.to) return;
      p.w.to = p.to = open < 0 ? own * (here ? 1.42 : 1) : i === open ? (n > 1 ? n * r / (1 - r) * .94 : 1) : own * (h ? 1.3 : 1);
      if (p.up.to) p.up.to = i === open ? 1.24 : here && open < 0 ? 1.1 : 1;
      p.dim.to = open < 0 || i === open || h ? 0 : .5;
      p.tone.to = S.color || i === open || h || (open < 0 && i === S.row) ? 0 : 1;
      p.el.querySelector('.at').textContent = W.clock(st[i].arrive);
      const y = p.el.querySelector('.why');
      if (y) y.textContent = W.wish(st[i], S.t);
      p.el.setAttribute('aria-label', `${W.hour(st[i].arrive)} ${nameAt(st[i])}`);
      p.el.setAttribute('aria-expanded', i === open);
      p.el.classList.toggle('late', !!st[i].late);
    });
    wall.go();
  },

  /* ---------- 훑어보기 ---------- */
  /* 손을 대면 저절로 흐르던 것을 멈추고 그 자리에서 이어 받는다 */
  hold() {
    S.play = null;
    wall.forget('play');
    S.draw = S.drawTo = 1;
    signs.show();
    if (S.color) { S.color = false; this.lay(); }
  },
  scrub(x) { this.hold(); S.goal = mAt(x); S.pace = 13; city.go(); },
  over(i) {
    const id = S.panes[i]?.id ?? null;
    if (id === S.hover) return;
    S.hover = id;
    if (S.sel >= 0) this.lay();
  },
  tap(i) {
    if (S.versus || !S.stops[i]) return;
    if (S.sel === i) return nav.back();
    const was = S.sel;
    used = true;
    S.sel = i;
    if (was < 0) nav.push('open');
    day.opened();
    /* 글쇠로 여셨으면 방금 생긴 고치는 단추로 간다. 닫으면 그 사진으로 돌아온다 */
    if (byKey()) $(wide() ? '#here .do button' : '#do button')?.focus({ preventScroll: true });
  },
  opened() {
    this.hold();
    S.hover = null;
    if (S.sel >= 0) {
      const s = S.stops[S.sel];
      S.goal = at(S.sel);
      S.pace = 4;
      city.ahead(S.goal);
      speak(`${W.hour(s.arrive)} ${nameAt(s)}. ${this.acts(S.sel).map(x => x.text).join(', ')} 단추가 있습니다`);
    }
    sound.slide(.24);
    sound.tok(.8, .2);
    this.lay();
    this.word(byKey());
    this.card();
    notices();
    city.go();
  },
  go(d) {
    const i = clamp(0, S.stops.length - 1, (S.sel >= 0 ? S.sel : S.row) + d);
    if (S.sel >= 0) { if (i !== S.sel) this.tap(i); return; }
    this.hold();
    S.goal = at(i);
    S.pace = 3.4;
    city.ahead(S.goal);
    sound.tok(.6);
    speak(`${W.hour(S.stops[i].arrive)} ${nameAt(S.stops[i])}`);
    city.go();
  },

  /* ---------- 고치기 ---------- */
  /* 바꾼 뒤의 시각과 자리를 모형, 사진, 말에 한꺼번에 맞춘다 */
  again(i) {
    const to = clamp(0, S.stops.length - 1, i);
    S.cur = S.row = -1;
    build(day.tap);
    signs.show();
    S.goal = at(to);
    S.pace = 6;
    city.ahead(S.goal);
    city.light(lamps());
    frame();
    signs.arrange();
    follow(this.turned);
    this.lay();
    this.word(true);
    this.card();
    scene.versus.ahead();
    notices();
    store();
    city.go();
  },
  /* 사진 줄을 새 차례에 맞춘다. 남은 곳은 제자리에서 움직이고, 빠진 곳은 닫히고, 새 곳은 열린다 */
  match(stops) {
    const old = S.panes, avg = mean(stops), kept = new Map(old.map(p => [p.id, p])), by = new Map(S.stops.map(s => [s.id, s.key]));
    S.stops = stops.map(s => key({ ...s, key: s.key && kept.has(s.key) ? s.key : by.get(s.id) }));
    const next = S.stops.map(s => kept.get(s.key) || this.pane(s, avg, { from: 0, low: 1 })), out = old.filter(p => !next.includes(p));
    for (const p of next) if (!p.w.to) p.w.to = p.to || 1;
    for (const p of out) { p.w.to = 0; p.el.classList.add('gone'); }
    /* 닫히는 칸은 새 칸의 옆자리에서 닫힌다 */
    const all = [...next];
    for (const p of out) all.splice(Math.min(all.length, old.indexOf(p)), 0, p);
    S.panes = next;
    row.panes = all;
    wall.after(560, () => drop(out));
    for (const p of next) wall.layer.append(p.el);
    wall.layer.append($('.plus') || '');
  },
  /* 하루를 통째로 바꾼다. 되돌릴 것(was)이 있으면 알림에 「되돌리기」가 붙는다 */
  change({ t = S.t, stops, edits, was = null, at: i = 0 }) {
    if (!stops?.length) return;
    if (S.sel >= 0) { S.sel = -1; nav.forget('open'); }
    this.hold();
    S.t = t;
    this.age();
    if (edits) S.edits = edits;
    S.back = was;
    this.match(stops);
    sound.slide(.34);
    sound.tok(.9, .3);
    this.again(i);
  },
  /* 지난 하루는 보기만 한다. 켜 둔 채 날이 바뀌거나 날짜를 옮기면 곳을 넣는 칸이 달라진다 */
  age() {
    if (past === gone()) return false;
    past = gone();
    stand('day');
    this.plus();
    return true;
  },
  /* 켜 둔 채 두신 사이에 날이 바뀌었으면 지난 하루로 보인다. 첫 곳의 시각만 지났으면 알림이 말한다 */
  wake() {
    if (past === gone()) return void recheck();
    this.hold();
    while (S.versus) nav.back();
    this.age();
    this.word(true);
    this.card();
    frame();
    notices();
  },
  undo() {
    const b = S.back;
    if (!b) return;
    if (b.day) S.day = b.day;
    if ('saved' in b) S.saved = b.saved;
    this.change({ t: b.t, stops: b.stops, edits: b.edits });
    speak('되돌렸습니다');
  },
  time() { S.stops = E.retime(S.stops, S.t).map(s => ({ ...s, stay: s.leave - s.arrive })); },
  /* 머무는 시간을 줄여 맞추고, 그래도 어긋나면 덜 맞는 곳부터 뺀다 */
  async settle() {
    const was = keepsake('시간을 다시 맞췄습니다.'), free = S.stops.map(s => ({ ...s, mine: false })), { turn } = S, r = { stops: E.ease(free, S.t), cut: [] };
    if (r.stops.some(s => s.late)) {
      Object.assign(r, await brain.late(free, S.t, { now: S.t.from, at: 0 }));
      if (S.turn !== turn || S.scene !== 'day') return;
    }
    if (r.stops.some(s => s.late)) return void notices({ key: 'no-settle', text: '이날에는 맞출 수 없는 곳이 있습니다. 다른 곳으로 바꾸거나 빼 주세요.' });
    was.text = `${W.without(r.cut)}시간을 다시 맞췄습니다.`;
    this.change({ stops: r.stops, was });
  },
  /* 두 칸 사이의 선을 민 만큼(dx) 앞 칸의 시간이 뒤 칸으로 옮겨 간다 */
  pull(e, dx) {
    this.hold();
    if (!S.pulling) S.prior = keepsake('머무는 시간을 옮겼습니다.');
    S.pulling = true;
    const { stops } = S.prior, avg = mean(stops), a = S.stops[e - 1], b = S.stops[e], both = a.stay + b.stay;
    const m = Math.round(stayFor(share(stops[e - 1].stay, avg) + dx / wall.W * stops.length, avg) / 5) * 5, v = Math.min(both - 20, Math.max(20, m));
    if (v !== a.stay) {
      a.stay = v;
      b.stay = both - v;
      a.mine = b.mine = true;
      sound.tick();
      for (const p of S.panes) p.w.k = 26;
      this.time();
    }
    S.goal = S.stops[e].arrive;
    S.pace = 14;
    this.lay();
    city.go();
    const [p, q] = [S.stops[e - 1], S.stops[e]];
    tell(`${nameAt(p)} ${W.span(p.stay)}`, `${nameAt(q)} ${W.span(q.stay)}`, '선을 놓으면 이대로 정해집니다.', [], true);
  },
  /* 손을 떼면 그대로 정한다. 손짓이 끊겼거나(off) 달라진 것이 없으면 옮기기 전으로 돌린다 */
  rest(e, off) {
    const { prior } = S, s = S.stops[e - 1], was = prior.stops[e - 1];
    S.pulling = false;
    for (const p of S.panes) p.w.k = 11;
    if (off || s.stay === was.stay) S.stops = prior.stops;
    else {
      sound.tok(.7);
      if (Math.abs(s.stay - was.stay) >= 15) this.learn(s.stay > was.stay ? 'longer' : 'shorter', s.id);
      S.back = prior;
    }
    S.cur = S.row = -1;
    follow(this.turned);
    this.word(true);
    notices();
    store();
  },
  more(d) {
    const s = S.stops[S.sel];
    if (!s || gone()) return;
    s.stay = clamp(20, 300, s.stay + d);
    s.mine = true;
    this.learn(d > 0 ? 'longer' : 'shorter', s.id);
    sound.tick();
    this.time();
    this.lay();
    this.word(true);
    this.card();
    store();
    speak(W.span(S.stops[S.sel].stay));
  },
  /* 같은 자리에 어울리는 다음 곳이 올라온다. 모형 위의 길도 그곳으로 옮겨 간다 */
  async swap(way) {
    const i = S.sel, s = S.stops[i], p = S.panes[i];
    if (!s || p.next || gone()) return;
    s.own ||= s.id;
    s.pool ||= [s.id, ...E.others(S.stops, i, S.t, 8).map(x => x.id)];
    if (s.pool.length < 2) { S.note = null; return notices({ key: 'no-other', text: '이 시각에 바꿔 갈 만한 곳이 없습니다.' }); }
    const nth = s.nth = ((s.nth ?? 0) + way + s.pool.length) % s.pool.length, q = PLACE[s.pool[nth]];
    const pic = picture(pictureIn([...S.stops.filter(x => x !== s), { id: q.id }], q.id));
    await Promise.race([pic.done, new Promise(ok => { setTimeout(ok, 700); })]);
    if (S.stops[i] !== s || S.sel !== i) return;
    Object.assign(p, { next: pic, way });
    seen(pic, () => wall.go());
    p.roll.x = 0;
    p.roll.to = way;
    p.el.querySelector('.v').textContent = upright(q.name);
    p.el.style.setProperty('--n', [...q.name].length);
    const far = Object.keys(S.t.area).length > 0 && !S.t.area[q.area], stay = Math.max(30, Math.round(q.stay * 1.1 / 5) * 5);
    Object.assign(s, { id: q.id, far, stay, why: E.fit(q, S.t).why, mine: false, changed: q.id !== s.own });
    S.stops = E.ease(S.stops, S.t).map(key);
    sound.page();
    sound.tok(.5, .3);
    this.again(i);
    speak(`${W.hour(S.stops[i].arrive)} ${q.name}`);
    wall.after(600, () => { p.pic = pic; p.see.x = p.see.to = 1; p.was = p.next = null; p.roll.x = p.roll.to = 0; p.mode = 'own'; });
  },
  /* 열린 사진을 닫을 때. 바꾼 곳은 정한 뒤 한 번만 적는다 */
  shut() {
    const s = S.stops[S.sel];
    if (s?.changed && s.own !== s.id) this.learn('swap', s.own, s.id);
    if (s) { delete s.changed; s.own = s.id; }
    S.sel = -1;
  },
  drop() {
    const i = S.sel, s = S.stops[i];
    if (!s || S.stops.length < 2 || gone()) return;
    const was = keepsake(''), t = { ...S.t, skip: [...S.t.skip, s.id], must: S.t.must.filter(x => x !== s.id) };
    const edits = [...S.edits, { how: 'drop', id: s.id }];
    /* 첫 곳을 빼면 새 첫 곳에는 앞 길이 없다. 남겨 두면 하루의 뒷부분만 받은 것으로 센다 */
    const stops = E.ease(S.stops.filter(x => x !== s).map((x, k) => k ? x : { ...x, go: null, wait: 0 }), t), room = W.hole(stops);
    /* 비는 시간이 생기면 그 말만 보인다. 무엇을 뺐는지는 방금 누르셨으니 화면 읽기에만 들린다 */
    const said = `${W.josa(nameAt(s), '을')} 뺐습니다.`;
    was.text = room ? `<span class="unseen">${said}</span> ${room.text}` : said;
    was.room = room;
    this.change({ t, edits, stops, was, at: Math.min(i, stops.length - 1) });
    scene.hunch();
  },
  /* 찾아서 고른 곳을 가장 좋은 자리에 넣는다. at은 비어 있어 채우러 오신 자리다 */
  add(id, at) {
    const r = E.insert(S.stops, id, S.t, at), name = PLACE[id].name;
    if (r.i < 0 || !r.stops.some(s => s.id === id)) return notices({ key: 'no-room', text: `${W.josa(name, '은')} 이 하루에 넣을 시간이 없습니다.` });
    const cut = r.cut.length ? ` 시간이 모자라 ${W.josa(W.list(r.cut.map(x => PLACE[x].name)), '을')} 뺐습니다.` : '';
    const was = keepsake(`${W.josa(name, '을')} 넣었습니다.${cut}`), t = { ...S.t, must: [...new Set([...S.t.must, id])], skip: S.t.skip.filter(x => x !== id) };
    this.change({ t, edits: [...S.edits, { how: 'add', id }], stops: r.stops, was, at: r.i });
    scene.hunch();
    return true;
  },
  learn(how, id, to) {
    const e = { how, id, ...(to ? { to } : {}) };
    /* 시간을 여러 번 눌러도 한 곳에 한 번만 적는다 */
    S.edits = [...S.edits.filter(x => !(x.id === id && x.how === how && how !== 'swap')), e];
    if (how === 'swap') scene.hunch();
  },
};
nav.teach('open', more => {
  const i = S.sel;
  day.shut();
  if (more || S.scene !== 'day') return;
  day.opened();
  if (byKey()) S.panes[i]?.el.focus({ preventScroll: true });
});
