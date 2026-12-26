/* 곳 찾기. 첫 물음에서는 꼭 갈 곳을 담고, 다 짠 하루에서는 고른 곳을 바로 넣는다 */
import { S, make, sound } from '../stage.mjs';
import { PLACES, PLACE } from '../core/places.mjs';
import { rest, fits } from '../core/hours.mjs';
import { move } from '../core/move.mjs';
import * as E from '../core/engine.mjs';
import { barred } from '../core/score.mjs';
import * as W from '../core/words.mjs';
import { small } from '../view/pictures.mjs';
import { speak } from '../view/say.mjs';
import { pictureOf } from '../view/album.mjs';
import { ask } from '../scene/ask.mjs';
import { day } from '../scene/day.mjs';
import { scene } from '../scene/index.mjs';
import { sheet, act, thumb } from './sheet.mjs';

const bare = s => s.toLowerCase().replace(/\s+/g, ''), CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
const initials = s => [...s].map(c => { const n = c.charCodeAt(0) - 0xac00; return n >= 0 && n < 11172 ? CHO[Math.floor(n / 588)] : c; }).join('');
const BOOK = new Map(PLACES.map(p => {
  const name = bare(p.name), said = [p.name, p.full, p.en, p.note, ...p.words, W.nameOf[p.sub], W.nameOf[p.kind], E.AREA[p.area], p.address];
  return [p.id, { name, cho: initials(name), all: bare(said.filter(Boolean).join(' ')) }];
}));
/* 이름이 맞는 곳을 먼저, 설명이 맞는 곳을 그다음에. 첫소리만 쳐도 찾는다 */
function hit(p, q) {
  const b = BOOK.get(p.id);
  if (b.name.startsWith(q)) return 4;
  if (b.name.includes(q)) return 3;
  if (/^[ㄱ-ㅎ]+$/.test(q)) return b.cho.startsWith(q) ? 3 : b.cho.includes(q) ? 2 : 0;
  return b.all.includes(q) ? 1 : 0;
}
/* 한 곳을 빼서 빈 자리(room)에 넣으러 왔을 때, 앞뒤 곳 사이에 다녀올 수 있으면 앞 곳에서 가는 길을 준다. 끼니 사이라 식당은 권하지 않는다 */
const LEAST = 30, NEAR = 20;
function between(p, room) {
  const before = S.stops[room.i - 1], after = S.stops[room.i];
  if (p.kind === 'eat' || S.stops.some(s => s.id === p.id)) return null;
  const come = move(before.id, p.id), leave = move(p.id, after.id);
  if (come.min > NEAR || leave.min > NEAR || come.min + LEAST + leave.min > room.min + after.go.min) return null;
  return fits(p, S.t.date, room.from + come.min, LEAST, 10) && !barred(p, S.t) ? come : null;
}
const NONE = '아직 모르는 곳입니다. 다른 이름이나 동네로 찾아보세요.';
const KIND = { all: '전체', walk: '걷기', art: '전시', market: '시장', river: '강가', shop: '가게', view: '전망', eat: '밥', cafe: '카페' };

const GLASS = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.4 15.4 21 21"/></svg>';

function find() {
  const adding = S.scene === 'day', done = act('', 'main', () => it.close()), it = sheet({
    name: 'find', foot: adding ? [] : [done],
    onclose() {
      if (S.scene !== 'ask') return;
      for (const id of S.t.must) if (!was.includes(id)) S.on[PLACE[id].area] = 1;
      ask.redraw();
    },
  }), was = [...S.t.must], input = make('input'), tabs = make('div', 'tabs'), list = make('ul');
  const room = adding && S.back?.room, slot = new Map(PLACES.map(p => [p.id, room ? between(p, room) : null]));
  const rank = new Map(PLACES.map(p => [p.id, E.fit(p, S.t).score + (slot.get(p.id) ? 9 : 0)]));
  let kind = 'all';
  Object.assign(input, { type: 'search', placeholder: adding ? '넣을 곳 찾기' : '꼭 갈 곳 찾기', autocomplete: 'off', spellcheck: false, enterKeyHint: 'search' });
  for (const n of [input, it.n]) n.setAttribute('aria-label', adding ? '넣을 곳 찾기' : '꼭 갈 곳 찾기');
  it.n.removeAttribute('aria-labelledby');
  it.h.innerHTML = GLASS;
  it.h.append(input);
  tabs.setAttribute('role', 'group');
  tabs.setAttribute('aria-label', '갈래');
  it.n.insertBefore(tabs, it.body);
  if (room) it.body.append(make('p', 'lead', `${W.clock(room.from)}부터 ${W.span(room.min)} 사이에 다녀올 수 있는 곳부터 보여 드립니다.`));
  it.body.append(list);
  for (const [k, text] of Object.entries(KIND)) {
    const b = act(text, '', () => {
      kind = k;
      for (const x of tabs.children) x.setAttribute('aria-pressed', x === b);
      count(draw());
      it.body.scrollTop = 0;
    });
    b.setAttribute('aria-pressed', k === kind);
    tabs.append(b);
  }
  const has = p => adding ? S.stops.some(s => s.id === p.id) : S.t.must.includes(p.id);
  const foot = () => { done.textContent = S.t.must.length ? `${W.count(S.t.must.length)} 곳 담고 돌아가기` : '돌아가기'; };
  const row = p => {
    const li = make('li'), b = make('button'), d = make('div'), off = rest(p, S.t.date), mark = make('em');
    const shut = off && (off.why === 'over' ? '지금 전시가 끝난 뒤입니다' : `${W.yoil(S.t.date)}에 쉽니다`), go = slot.get(p.id);
    const lead = go ? `${W.GO[go.how]} ${go.min}분` : E.AREA[p.area];
    d.append(make('b', '', p.name), make('small', '', [lead, p.note, shut].filter(Boolean).join('. ')));
    const paint = () => {
      const on = has(p);
      mark.textContent = !on ? '넣기' : adding ? '들어 있음' : '담음';
      mark.classList.toggle('in', on && adding);
      b.setAttribute('aria-pressed', on);
    };
    b.classList.toggle('off', !!off);
    b.append(thumb(small(pictureOf(p))), d, mark);
    paint();
    b.onclick = () => {
      sound.wake();
      if (adding) {
        if (has(p)) return;
        it.close();
        setTimeout(() => { if (S.scene === 'day') day.add(p.id); }, 200);
        return;
      }
      S.t = { ...S.t, must: has(p) ? S.t.must.filter(x => x !== p.id) : [...S.t.must, p.id] };
      sound.tok(has(p) ? .9 : .4);
      paint();
      foot();
    };
    li.append(b);
    return li;
  };
  const draw = () => {
    const q = bare(input.value.trim()), fits = PLACES.filter(p => kind === 'all' || p.kind === kind || p.also === kind);
    const by = new Map(fits.map(p => [p, q ? hit(p, q) : (adding ? -1 : 1) * Number(has(p))]));
    const found = fits.filter(p => !q || by.get(p)).sort((a, b) => by.get(b) - by.get(a) || rank.get(b.id) - rank.get(a.id));
    list.replaceChildren(...found.map(row));
    if (!found.length) list.append(make('li', 'none', NONE));
    return found.length;
  };
  const count = n => speak(n ? `${n}곳을 찾았습니다` : NONE, 700);
  input.oninput = () => count(draw());
  foot();
  draw();
  /* 휴대폰에서는 자판이 바로 올라와 목록을 가리지 않게 한다 */
  if (matchMedia('(hover: hover)').matches) input.focus({ preventScroll: true });
}
Object.assign(scene, { find });
