/* 내 취향과 저장한 하루. 무엇을 알아보고 있는지 그대로 보이고, 그 자리에서 고치고 지운다 */
import { S, make, sound } from '../stage.mjs';
import { PLACE } from '../core/places.mjs';
import { now } from '../core/calendar.mjs';
import * as W from '../core/words.mjs';
import { small } from '../view/pictures.mjs';
import { pictureFor, pictureOf, pictureIn } from '../view/album.mjs';
import { speak } from '../view/say.mjs';
import { keep, taste, say, told, sync } from '../mind.mjs';
import * as synk from '../synk.mjs';
import { scene } from '../scene/index.mjs';
import { sheet, act, thumb, redraw, X } from './sheet.mjs';

const LOSE = '이 창에서는 저장되지 않아 창을 닫으면 사라집니다.';
const join = o => W.list(Object.keys(o).map(k => W.nameOf[k]));
const section = (title, rows) => {
  const s = make('section'), ul = make('ul');
  ul.append(...rows);
  s.append(make('h3', '', title), ul);
  return s;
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
  draw();
}

/* ---------- 내 취향 ---------- */
function tastes(it, again) {
  const out = [], t = S.t, live = S.scene === 'day', given = S.asked.length || live ? told() : null;
  /* 여기서 고치신 것은 지금 답지에도 바로 옮긴다 */
  const draw = () => { sync(); again(); };
  const answers = [
    ['언제', W.dayFull(t.date), () => scene.dates()],
    ['시각', `${W.clock(t.from)}부터 ${W.clock(t.to)}까지`, () => scene.edit('time')],
    ['동네', join(t.area) || '상관없음', () => scene.edit('area')],
    ['하고 싶은 것', join(t.do) || '상관없음', () => scene.edit('do')],
    ['먹고 싶은 것', W.dishes(t.sub) || join(t.food) || '상관없음', () => scene.edit('food')],
    ['분위기', t.mood === null ? '상관없음' : `${W.MOOD[W.mood5(t.mood)]} 하루`, () => scene.edit('mood')],
    ['누구와', t.who ? W.nameOf[t.who] : '상관없음', () => scene.edit('who')],
    ['꼭 갈 곳', W.list(t.must.map(id => PLACE[id]?.name).filter(Boolean)) || '없음', () => scene.find()],
    ['못 드시는 것', W.list(Object.keys(t.avoid).map(k => W.HAS[k])) || '없음', () => scene.avoid()],
  ];
  if (S.asked.length || live) {
    out.push(section(live ? '이번 하루의 답' : '지금까지 고른 답', answers.map(([name, value, run]) => {
      const li = make('li', 'answer');
      li.append(make('small', '', name), make('b', '', value));
      if (live) {
        const fix = act('고치기', 'text', () => { it.close(); setTimeout(run, 200); });
        fix.setAttribute('aria-label', `${name} 고치기`);
        li.append(fix);
      }
      return li;
    })));
  }
  const list = taste.list(given).filter(x => W.nameOf[x.what] || W.HAS[x.what]);
  if (list.length) {
    out.push(section('기억하는 취향', list.map(x => know(it, x, given, draw))));
  }
  const been = Object.entries(keep.been).filter(([id]) => PLACE[id]).sort((x, y) => (y[1] > x[1] ? 1 : -1));
  if (been.length) {
    out.push(section('다녀온 곳', been.map(([id, date]) => went(it, id, date, draw))));
  }
  if (!out.length) out.push(make('p', 'none', '아직 고르신 것이 없습니다. 하루를 짜면 고르신 취향이 여기에 모입니다.'));
  const said = it.foot.querySelector('.said'), text = keep.held && taste.held ? '이 기기에만 저장합니다. 다른 곳으로 보내지 않습니다.' : LOSE;
  if (said) said.textContent = text;
  else {
    const share = synk.sharing();
    it.foot.append(make('p', 'said', text));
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
    if (list.length) it.foot.append(act('취향 모두 지우기', 'text', () => { undoable(it, '취향을 모두 지웠습니다.', say.clear(given), draw); draw(); }));
    it.foot.append(act('자료 출처', 'text', () => scene.source()));
  }
  return out;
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
  if (!list.length) return [make('p', 'none', '아직 저장한 하루가 없습니다. 하루를 짜고 「이대로 출발」을 누르면 여기에 남습니다.')];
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
    b.onclick = () => { sound.wake(); it.close(); setTimeout(() => scene.open(d.id), 200); };
    li.append(b, dropper(`${W.dayFull(d.t.date)} 하루`, () => { undoable(it, '하루를 지웠습니다.', keep.drop(d.id), draw, name); draw(); }));
    return li;
  };
  const near = list.filter(d => d.t.date >= today).sort((a, b) => (a.t.date > b.t.date ? 1 : -1)), past = list.filter(d => d.t.date < today);
  return [near.length && section('다가오는 하루', near.map(row)), past.length && section('지난 하루', past.map(row))].filter(Boolean);
}
Object.assign(scene, { mine });
