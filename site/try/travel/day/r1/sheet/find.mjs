/* 곳 찾기. 첫 물음에서는 꼭 갈 곳을 담고, 다 짠 하루에서는 고른 곳을 바로 넣는다 */
import { S, make, sound } from '../stage.mjs';
import { PLACES, PLACE } from '../core/places.mjs';
import { rest } from '../core/hours.mjs';
import * as E from '../core/engine.mjs';
import * as W from '../core/words.mjs';
import { small } from '../view/pictures.mjs';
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
const KIND = { all: '전체', walk: '걷기', art: '전시', market: '시장', river: '강가', shop: '가게', view: '전망', eat: '밥', cafe: '카페' };

function find() {
  const adding = S.scene === 'day', done = act('', 'main', () => it.close()), it = sheet({
    name: 'find', foot: adding ? [] : [done],
    onclose() {
      if (S.scene !== 'ask') return;
      for (const id of S.t.must) if (!was.includes(id)) S.on[PLACE[id].area] = 1;
      ask.redraw();
    },
  }), was = [...S.t.must], input = make('input'), tabs = make('div', 'tabs'), list = make('ul');
  const rank = new Map(PLACES.map(p => [p.id, E.fit(p, S.t).score]));
  let kind = 'all';
  Object.assign(input, { type: 'search', placeholder: '리움, 냉면, 한강', autocomplete: 'off', spellcheck: false, enterKeyHint: 'search' });
  input.setAttribute('aria-label', adding ? '넣을 곳 찾기' : '꼭 갈 곳 찾기');
  it.h.replaceChildren(input);
  tabs.setAttribute('role', 'group');
  tabs.setAttribute('aria-label', '갈래');
  it.n.insertBefore(tabs, it.body);
  it.body.append(list);
  for (const [k, text] of Object.entries(KIND)) {
    const b = act(text, '', () => {
      kind = k;
      for (const x of tabs.children) x.setAttribute('aria-pressed', x === b);
      draw();
      it.body.scrollTop = 0;
    });
    b.setAttribute('aria-pressed', k === kind);
    tabs.append(b);
  }
  const has = p => adding ? S.stops.some(s => s.id === p.id) : S.t.must.includes(p.id);
  const foot = () => { done.textContent = S.t.must.length ? `${W.count(S.t.must.length)} 곳 담고 돌아가기` : '돌아가기'; };
  const row = p => {
    const li = make('li'), b = make('button'), d = make('div'), off = rest(p, S.t.date), mark = make('em');
    const shut = off && (off.why === 'over' ? '지금 전시가 끝난 뒤입니다' : `${W.yoil(S.t.date)}에 쉽니다`);
    d.append(make('b', '', p.name), make('small', '', [E.AREA[p.area], p.note, shut].filter(Boolean).join('. ')));
    const paint = () => {
      const on = has(p);
      mark.textContent = !on ? '넣기' : adding ? '들어 있음' : '빼기';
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
    const by = new Map(fits.map(p => [p, q ? hit(p, q) : Number(has(p))]));
    const found = fits.filter(p => !q || by.get(p)).sort((a, b) => by.get(b) - by.get(a) || rank.get(b.id) - rank.get(a.id));
    list.replaceChildren(...found.map(row));
    if (!found.length) list.append(make('li', 'none', '아직 모르는 곳입니다. 다른 이름이나 동네로 찾아 보세요.'));
  };
  input.oninput = draw;
  foot();
  draw();
  /* 휴대폰에서는 자판이 바로 올라와 목록을 가리지 않게 한다 */
  if (matchMedia('(hover: hover)').matches) input.focus({ preventScroll: true });
}
Object.assign(scene, { find });
