/* 내 취향과 저장한 하루. 무엇을 알아보고 있는지 그대로 보이고, 그 자리에서 고치고 지운다 */
import { S, make, sound } from '../stage.mjs';
import { PLACE } from '../core/places.mjs';
import { now } from '../core/calendar.mjs';
import * as W from '../core/words.mjs';
import { small, src } from '../view/pictures.mjs';
import { DO, FOOD } from '../core/engine.mjs';
import { pictureFor, pictureOf, pictureIn } from '../view/album.mjs';
import { speak } from '../view/say.mjs';
import { keep, taste, say, told, sync } from '../mind.mjs';
import * as synk from '../synk.mjs';
import { scene } from '../scene/index.mjs';
import { day } from '../scene/day.mjs';
import { sheet, act, thumb, redraw, X } from './sheet.mjs';

const LOSE = '이 창에서는 저장되지 않아 창을 닫으면 사라집니다.';
const join = o => W.list(Object.keys(o).map(k => W.nameOf[k]));
const section = (title, rows) => {
  const s = make('section'), ul = make('ul');
  ul.append(...rows);
  s.append(make('h3', '', title), ul);
  return s;
};
const tell = (...lines) => {
  const p = make('p', 'tell');
  p.innerHTML = W.bits(...lines);
  return p;
};
const dropper = (name, run) => {
  const b = act('', 'drop', run);
  b.innerHTML = X;
  b.setAttribute('aria-label', `${name} 지우기`);
  return b;
};
/* 지우거나 바꾼 뒤 아래에 한 줄로 되돌릴 길을 남긴다 */
function undoable(it, text, back, draw, name) {
  const box = make('div', 'was');
  it.foot.querySelector('.was')?.remove();
  box.append(make('p', 'done', text), act('되돌리기', 'side', () => {
    back();
    box.remove();
    draw();
    /* 되살아난 줄로 간다 */
    const row = [...it.body.querySelectorAll('li:not(.answer)')].find(li => li.querySelector('b')?.textContent === name);
    (row?.querySelector('button') || it.h).focus({ preventScroll: true });
    speak('되돌렸습니다');
  }));
  it.foot.prepend(box);
  speak(text);
}

function mine(tab = 'taste') {
  const it = sheet({ name: 'mine' }), tabs = make('div', 'pair');
  const show = to => { tab = to; it.foot.replaceChildren(); draw(); it.body.scrollTop = 0; };
  const [a, b] = [act('내 취향', '', () => show('taste')), act('저장한 하루', '', () => show('days'))];
  tabs.append(a, b);
  it.h.replaceChildren(tabs);
  it.n.removeAttribute('aria-labelledby');
  const draw = () => redraw(it, () => {
    a.setAttribute('aria-pressed', tab === 'taste');
    b.setAttribute('aria-pressed', tab === 'days');
    it.n.setAttribute('aria-label', (tab === 'taste' ? a : b).textContent);
    it.body.replaceChildren(...(tab === 'taste' ? tastes(it, draw) : saved(it, draw)));
  });
  it.wake = draw;
  draw();
}

/* ---------- 내 취향 ---------- */
/* 아직 하루를 짜기 전이면 좋아하시는 것을 사진에서 바로 고르신다. 다음 물음에서 미리 켜 둔다 */
const ROWS = { do: DO, food: FOOD };
function pictures(group, draw) {
  const ul = make('ul', 'row'), known = taste.known(group);
  for (const [id, name] of Object.entries(ROWS[group])) {
    const li = make('li'), on = !!known[id], b = act('', '', () => {
      /* 한 번 고르신 적이 있어 켜져 있던 것도 꺼지게, 끌 때는 그날의 기록까지 지운다 */
      if (on) say.forget({ what: id }); else say.always(group, id);
      sound.tok(on ? .4 : .8);
      draw();
    });
    b.append(thumb(src(pictureFor(id))), make('b', '', name));
    b.setAttribute('aria-pressed', on);
    li.append(b);
    ul.append(li);
  }
  return ul;
}
/* 이번 하루의 답. 정하신 것만 한 줄씩 보이고, 아직 정하지 않으신 것은 맨 아래 한 줄에 모은다 */
function answers(it, live) {
  const { t } = S, go = run => () => { it.close(); setTimeout(run, 200); }, all = [
    ['언제', W.dayFull(t.date), () => scene.dates()],
    ['시각', `${W.clock(t.from)}부터 ${W.clock(t.to)}까지`, () => scene.edit('time')],
    ['동네', join(t.area), () => scene.edit('area')],
    ['하고 싶은 것', join(t.do), () => scene.edit('do')],
    ['먹고 싶은 것', W.dishes(t.sub) || join(t.food), () => scene.edit('food')],
    ['분위기', t.mood === null ? '' : `${W.MOOD[W.mood5(t.mood)]} 하루`, () => scene.edit('mood')],
    ['누구와', t.who ? W.nameOf[t.who] : '', () => scene.edit('who')],
    ['꼭 갈 곳', W.list(t.must.map(id => PLACE[id]?.name).filter(Boolean)), () => scene.find()],
    ['못 드시는 것', W.list(Object.keys(t.avoid).map(k => W.HAS[k])), () => scene.avoid()],
  ];
  const rows = all.filter(([, value]) => value).map(([name, value, run]) => {
    const li = make('li', 'answer');
    li.append(make('small', '', name), make('b', '', value));
    if (live) {
      const fix = act('고치기', 'text', go(run));
      fix.setAttribute('aria-label', `${name} 고치기`);
      li.append(fix);
    }
    return li;
  });
  const left = live ? all.filter(([, value]) => !value) : [];
  if (left.length) {
    const li = make('li', 'open'), more = make('div');
    more.append(...left.map(([name, , run]) => act(name, 'text', go(run))));
    li.append(make('small', '', '더 정하기'), more);
    rows.push(li);
  }
  return section(live ? '이번 하루의 답' : '지금까지 고른 답', rows);
}
function tastes(it, again) {
  const live = S.scene === 'day', asked = S.asked.length > 0 || live, given = asked ? told() : null;
  /* 여기서 고치신 것은 지금 답지에도 바로 옮긴다 */
  const draw = () => { sync(); again(); };
  const all = taste.list(given).filter(x => W.nameOf[x.what] || W.HAS[x.what]);
  /* 사진 줄에 이미 켜져 있는 것은 아래에 또 적지 않는다 */
  const list = asked ? all : all.filter(x => x.keep === 'never' || !ROWS[x.group]), out = [];
  if (!asked) {
    const n = all.length - list.length, first = n ? `${W.count(n)} 가지를 기억했습니다.` : '좋아하시는 것을 눌러 두세요.';
    out.push(tell(first, '하루를 짤 때 미리 골라 둡니다.'), pictures('do', draw), pictures('food', draw));
  }
  if (list.length) out.push(section('알아본 취향', list.map(x => know(it, x, given, draw))));
  if (asked) out.push(answers(it, live));
  const been = Object.entries(keep.been).filter(([id]) => PLACE[id]).sort((x, y) => (y[1] > x[1] ? 1 : -1));
  if (been.length) out.push(section('다녀온 곳', been.map(([id, date]) => went(it, id, date, draw))));
  foot(it, { text: list.length ? '「늘 좋아함」으로 두면 다음에 미리 골라 둡니다. 이 기기에만 저장합니다.' : '이 기기에만 저장합니다.', some: all.length > 0, given, draw });
  return out;
}
/* 아래에 남는 말과 단추. 고칠 때마다 다시 그리지 않고 글과 「모두 지우기」만 맞춘다 */
function foot(it, { text, some, given, draw }) {
  const said = it.foot.querySelector('.said'), line = keep.held && taste.held ? text : LOSE;
  if (said) {
    said.textContent = line;
    it.foot.querySelector('.wipe').hidden = !some;
    return;
  }
  it.foot.append(make('p', 'said', line));
  const share = synk.sharing();
  if (share) {
    const row = make('p', '', `${share.text} `);
    row.append(act(share.label, 'text share', () => {
      share.turn();
      it.foot.replaceChildren();
      draw();
      it.foot.querySelector('.share')?.focus({ preventScroll: true });
      speak(synk.sharing()?.text || '');
    }));
    it.foot.append(row);
  }
  const wipe = act('취향 모두 지우기', 'text wipe', () => { undoable(it, '취향을 모두 지웠습니다.', say.clear(given), draw); draw(); });
  wipe.hidden = !some;
  it.foot.append(wipe, act('자료 출처', 'text', () => scene.source()));
}
/* 취향 한 줄. 이번만인지 늘 그런지 고르고, 지운다 */
function know(it, x, given, draw) {
  const li = make('li', 'know'), d = make('div'), pick = make('div', 'pick'), name = W.nameOf[x.what] || W.HAS[x.what];
  const gone = `${W.josa(name, '을')} 지웠습니다.`;
  const set = to => {
    const back = to === 'never' ? say.never(x.what) : say.always(x.group, x.what, to === 'always');
    sound.tok(.5);
    /* 말씀만 있던 것을 거두시면 줄도 사라진다. 지우신 것과 같으니 되돌릴 길을 남긴다 */
    if (!taste.list(given).some(row => row.what === x.what)) undoable(it, gone, back, draw, name);
    draw();
  };
  const when = x.keep !== 'before' ? '' : x.at ? `. ${W.day(x.at)}에 고르심` : '. 지난번에 고르심';
  d.append(make('b', '', name), make('small', '', (W.cuisineOf(x.what) || W.GROUP[x.group]) + when));
  pick.setAttribute('role', 'group');
  pick.setAttribute('aria-label', name);
  const ways = { avoid: ['never'], mood: ['today', 'always'] }[x.group] || ['today', 'always', 'never'];
  for (const k of ways) {
    const c = act({ today: '이번만', always: '늘 좋아함', never: '늘 피함' }[k], '', () => set(k));
    c.setAttribute('aria-pressed', x.keep === k || (k === 'today' && x.keep === 'before'));
    pick.append(c);
  }
  const drop = dropper(name, () => { undoable(it, gone, say.forget(x, given), draw, name); draw(); });
  li.append(pictureFor(x.what) ? thumb(small(pictureFor(x.what))) : make('i'), d, pick, drop);
  return li;
}
function went(it, id, date, draw) {
  const li = make('li', 'know'), d = make('div'), p = PLACE[id];
  d.append(make('b', '', p.name), make('small', '', `${W.day(date)}에 다녀오심. 다음 하루에서는 뺍니다`));
  const drop = dropper(p.name, () => {
    keep.unvisit(id);
    undoable(it, `${W.josa(p.name, '을')} 지웠습니다.`, () => keep.visit(id, date), draw, p.name);
    draw();
  });
  li.append(thumb(small(pictureOf(p))), d, drop);
  return li;
}

/* ---------- 저장한 하루 ---------- */
function saved(it, draw) {
  const today = now().date, list = keep.days;
  if (!keep.held && !it.foot.querySelector('.said')) it.foot.append(make('p', 'said', LOSE));
  const row = d => {
    const li = make('li', 'saved'), b = make('button'), strip = make('div', 'strip'), text = make('div'), went = d.stops.filter(s => PLACE[s.id]);
    for (const s of went) {
      const i = thumb(small(pictureIn(went, s.id)));
      i.style.flexGrow = Math.max(.5, s.stay / 60);
      strip.append(i);
    }
    const when = `${d.t.date === today ? '오늘 ' : ''}${W.dayFull(d.t.date)}`, [from, to] = [went[0]?.arrive ?? d.t.from, went.at(-1)?.leave ?? d.t.to];
    const name = d.title || W.titleText(d.t, went);
    text.append(
      make('small', '', `${when}, ${W.clock(from)}부터 ${W.clock(to)}까지`),
      make('b', '', name),
      make('p', '', W.list(went.map(s => PLACE[s.id].name))),
    );
    b.append(strip, text);
    b.onclick = () => { sound.wake(); it.close(); if (d.id) setTimeout(() => scene.open(d.id), 200); };
    li.append(b, d.id ? dropper(`${W.dayFull(d.t.date)} 하루`, () => { undoable(it, '하루를 지웠습니다.', keep.drop(d.id), draw, name); draw(); }) : '');
    return li;
  };
  /* 지금 보고 계신 하루가 아직 저장되지 않았으면 맨 위에서 바로 저장하실 수 있다 */
  const fresh = S.scene === 'day' && !keep.day(S.saved) && S.t.date >= today && { t: S.t, stops: S.stops };
  const none = !list.length && !fresh, main = fresh ? act('이 하루 저장하기', 'main', () => { day.save(); sound.tok(); draw(); speak('저장했습니다'); })
    : none && act('하루 짜기', 'main', () => it.close());
  it.foot.querySelector('.main')?.remove();
  if (main) it.foot.append(main);
  if (none) return [tell('아직 저장한 하루가 없습니다.', '하루를 짜고 「이대로 출발」을 누르면 여기에 남습니다.')];
  const near = list.filter(d => d.t.date >= today).sort((a, b) => (a.t.date > b.t.date ? 1 : -1)), past = list.filter(d => d.t.date < today);
  const some = (title, days) => days.length > 0 && section(title, days.map(row));
  return [fresh && section('지금 짠 하루', [row(fresh)]), some('다가오는 하루', near), some('지난 하루', past)].filter(Boolean);
}
Object.assign(scene, { mine });
