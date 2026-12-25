/* 답 하나만 바꾸면. 여러 하루를 줄로 세우고, 고른 줄의 길을 모형에 놓아 본다 */
import { S, city, wall, row, app, sound, calm, wide, busy, isBusy, free, stand, frame, make, $ } from '../stage.mjs';
import { signs } from '../view/labels.mjs';
import { tell, fresh, speak } from '../view/say.mjs';
import { button } from '../view/panes.mjs';
import { picture, seen } from '../view/pictures.mjs';
import { pictureIn } from '../view/album.mjs';
import { clamp } from '../view/spring.mjs';
import * as W from '../core/words.mjs';
import { moved } from '../core/engine.mjs';
import * as nav from '../nav.mjs';
import { brain } from '../mind.mjs';
import { notices } from '../notes.mjs';
import { store } from '../draft.mjs';
import { build, lamps, share, mean, key, stopPane, follow, first, last } from './flow.mjs';
import { day, keepsake } from './day.mjs';

let made = {}, idle = 0;
/* 다른 하루는 손이 멈춘 사이에 미리 짜고 사진도 불러 둔다. 그래야 단추를 누르자마자 갈라진다 */
function load() {
  const { t, stops } = S;
  if (made.t === t && made.stops === stops) return made.job;
  const job = Promise.all([brain.versus(t, stops), others(t, stops)]).then(([list, same]) => {
    const use = list.filter(r => r.stops.length).slice(0, wide() || !same ? 3 : 2).map(r => {
      const [from, to] = r.say;
      return { ...r, name: [`${from} 대신`, to], done: `${from} 대신 ${W.josa(to, '으로')} 바꿨습니다.` };
    });
    if (same) use.push(same);
    for (const r of use) for (const s of r.stops) picture(pictureIn(r.stops, s.id));
    return use;
  });
  made = { t, stops, job };
  return job;
}
/* 같은 답으로도 하루는 여럿이다. 이미 보여 드린 곳은 덜 고르고, 손으로 시간을 정하신 곳은 지킨다 */
async function others(t, stops) {
  const seen = [...new Set([...S.seen, ...stops.map(s => s.id)])].filter(id => !t.must.includes(id)).slice(-40);
  const hold = new Map(stops.filter(s => s.mine).map(s => [s.id, s.stay])), d = await brain.plan({ ...t, seen }, { fix: false, hold });
  if (moved({ stops }, d) < 2 || !d.stops.length) return null;
  return { t, stops: d.stops, missing: d.missing, seen, name: ['같은 답으로', '다른 곳들'], done: '같은 답으로 다른 곳들을 골랐습니다.' };
}

/* 고른 줄의 하루를 모형에 놓는다 */
function put({ t, stops }) {
  Object.assign(S, { t, stops, cur: -1, row: -1, draw: 0, drawTo: 1 });
  build(day.tap);
  S.m = S.goal = clamp(first(), last(), S.m);
  city.light(lamps());
  frame();
  signs.arrange();
  signs.list.forEach((g, i) => wall.after(calm() ? 0 : 320 + i * 60, () => g.classList.add('show')));
  city.go();
}

export const versus = {
  ahead() {
    clearTimeout(idle);
    idle = setTimeout(() => {
      if (S.scene !== 'day' || S.versus) return;
      if (S.play || S.hold || isBusy()) return void this.ahead();
      load();
    }, 700);
  },
  async enter() {
    if (isBusy() || S.versus) return;
    day.hold();
    if (S.sel >= 0) { S.sel = -1; nav.forget('open'); }
    const { turn } = S, found = await load();
    if (S.turn !== turn || S.scene !== 'day' || S.versus) return;
    if (!found.length) return void notices({ key: 'no-versus', text: '답을 바꿔 보아도 지금 하루가 가장 잘 맞습니다.' });
    const list = found.map(r => ({ ...r, stops: r.stops.map(key) })), n = list.length + 1, avg = mean(S.stops);
    nav.push('versus');
    S.versus = true;
    app.dataset.versus = 'true';
    busy(720);
    S.nth = 0;
    S.rows = [{ row, t: S.t, stops: S.stops }];
    S.panes.forEach((p, i) => {
      p.el.classList.add('gone');
      p.up.to = 1;
      p.dim.to = 0;
      p.w.to = share(S.stops[i].stay, avg);
    });
    stand('many');
    wall.lid.to = 0;
    row.h.to = 1 / n;
    /* 지금 줄이 줄어드는 만큼 새 줄이 바닥에서 자라, 한 줄이 여러 줄로 갈라져 보인다 */
    list.forEach((r, i) => {
      const lane = wall.row({ y: 1, h: 0 }), own = mean(r.stops);
      lane.y.to = (i + 1) / n;
      lane.h.to = 1 / n;
      lane.panes = r.stops.map(s => {
        const pic = picture(pictureIn(r.stops, s.id));
        seen(pic, () => wall.go());
        return wall.pane({ key: s.key, pic, w: share(s.stay, own) });
      });
      S.rows.push({ row: lane, ...r });
    });
    sound.slide(.32);
    S.rows.forEach((r, i) => {
      const b = make('button', 'lane'), x = make('b');
      x.innerHTML = i ? `<i>${r.name[0]}</i> ${r.name[1]}` : '지금 내 하루';
      b.append(x);
      b.onclick = () => free(() => this.show(i));
      wall.layer.append(b);
      r.tag = b;
      wall.after(420 + i * 90, () => b.classList.add('on'));
    });
    this.dim();
    this.word(fresh());
    this.card();
    notices();
    frame();
    signs.arrange();
    speak(`다른 하루 ${W.count(list.length)} 가지를 함께 놓았습니다`, 900);
  },
  word(quick) {
    const r = S.rows[S.nth];
    tell('답 하나가 달라지면', '하루도 달라집니다', S.nth && !wide() ? W.bits(W.differ(S.rows[0].stops, r.stops)) : '줄을 누르면 모형 위의 길이 바뀝니다.', [
      S.nth ? { key: 'take', kind: 'main', text: '이 하루로 바꾸기', run: () => this.take() } : null,
      { key: 'keep', kind: S.nth ? 'side' : 'main', text: '원래 하루로', run: () => nav.back() },
    ], quick);
  },
  card() {
    const box = $('#here');
    box.hidden = !wide();
    if (box.hidden) return;
    const r = S.rows[S.nth], st = r.stops, head = make('div', 'head'), b = make('b'), text = make('p');
    head.append(make('time', '', `${W.clock(st[0].arrive)}부터 ${W.clock(st.at(-1).leave)}까지`), make('small', '', `${W.count(st.length)} 곳`));
    b.innerHTML = r.name ? W.bits(`<i>${r.name[0]}</i>`, r.name[1]) : '지금 내 하루';
    text.innerHTML = W.bits(r.name && W.differ(S.rows[0].stops, st), W.legs(st));
    box.replaceChildren(head, b, text);
  },
  dim() {
    S.rows.forEach((r, i) => {
      r.tag.setAttribute('aria-pressed', i === S.nth);
      for (const p of r.row.panes) { p.dim.to = i === S.nth ? 0 : .5; p.tone.to = i === S.nth ? 0 : 1; }
    });
    wall.go();
  },
  show(i) {
    if (i === S.nth || !S.rows[i]) return;
    S.nth = i;
    sound.wake();
    sound.slide(.26);
    sound.tok(.8, .2);
    this.dim();
    put(S.rows[i]);
    this.word(true);
    this.card();
    const r = S.rows[i];
    speak(i ? `${r.name.join(' ')}. ${W.differ(S.rows[0].stops, r.stops)}` : '지금 내 하루');
  },
  take() {
    const i = S.nth, r = S.rows[i];
    if (!i || isBusy()) return;
    const from = S.rows[0], was = { ...keepsake(r.done), t: from.t, stops: from.stops.map(s => ({ ...s })) };
    /* 못 넣은 것도 고른 하루의 것으로 바뀐다 */
    S.day = { stops: r.stops, missing: r.missing || [] };
    if (r.seen) S.seen = r.seen;
    this.leave(i);
    nav.forget('versus');
    S.back = was;
    notices();
    store();
  },
  /* 고른 줄이 병풍을 채우고 나머지는 물러난다 */
  leave(i) {
    busy(700);
    const r = S.rows[i], rows = S.rows, moved = i !== S.nth;
    S.versus = false;
    delete app.dataset.versus;
    S.t = r.t;
    if (moved) put(r); else S.stops = r.stops;
    for (const x of rows) x.tag.classList.remove('on');
    for (const p of r.row.panes) { p.dim.to = 0; p.tone.to = 0; }
    rows.forEach((x, k) => { x.row.y.to = k > i ? 1 : 0; x.row.h.to = x === r ? 1 : 0; });
    stand('day');
    wall.lid.to = 1;
    sound.slide(.34);
    sound.tok(1, .3);
    S.rows = [];
    if (r.row !== row) {
      for (const p of row.panes) p.el?.remove();
      r.row.panes.forEach((p, k) => {
        const o = stopPane(r.stops[k], r.stops);
        p.id = o.id;
        p.el = button(o, n => day.tap(n));
        p.el.pane = p;
      });
      S.panes = r.row.panes;
    }
    for (const p of S.panes) { p.el.classList.remove('gone'); p.el.classList.add('hush'); }
    wall.after(300, () => { for (const p of S.panes) p.el.classList.remove('hush'); });
    S.cur = S.row = -1;
    follow(day.turned);
    wall.after(560, () => {
      for (const x of rows) x.tag.remove();
      row.panes = S.panes;
      wall.rows = [row];
      row.y.x = row.y.to = 0;
      row.h.x = row.h.to = 1;
      row.y.v = row.h.v = 0;
      S.cur = S.row = -1;
      follow(day.turned);
      wall.go();
    });
    day.word(fresh());
    frame();
    signs.arrange();
    notices();
    this.ahead();
    city.go();
  },
  /* 줄 이름을 줄 자리에 맞춘다 */
  place() {
    const H = wall.tall.x, top = wall.floor - H;
    for (const { tag, row: r } of S.rows) {
      if (!tag) continue;
      tag.style.left = `${wall.left}px`;
      tag.style.width = `${wall.W}px`;
      tag.style.top = `${top + r.y.x * H}px`;
      tag.style.height = `${r.h.x * H}px`;
    }
  },
};
nav.teach('versus', more => {
  if (!S.versus) return;
  versus.leave(0);
  if (more) { S.rows = []; S.versus = false; }
});
