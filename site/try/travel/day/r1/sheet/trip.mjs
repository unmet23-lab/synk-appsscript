/* 길. 왼쪽에는 차례와 가는 법, 오른쪽에는 골목까지 보이는 지도. 여기서 나서거나 보낸다 */
import { S, make, sound, calm, city, tall } from '../stage.mjs';
import { PLACE } from '../core/places.mjs';
import { path, rough } from '../core/move.mjs';
import { credit } from '../core/ways.mjs';
import * as W from '../core/words.mjs';
import { route } from '../core/link.mjs';
import { clamp } from '../view/spring.mjs';
import { Street } from '../view/street.mjs';
import { keep } from '../mind.mjs';
import { speak } from '../view/say.mjs';
import { road, me } from '../scene/now.mjs';
import { day } from '../scene/day.mjs';
import { first, phase } from '../scene/flow.mjs';
import { scene } from '../scene/index.mjs';
import { sheet, act, link } from './sheet.mjs';

const KEY = { kakao: '카카오맵', naver: '네이버 지도' };
const mapApp = () => keep.prefs.map || 'kakao';
const spot = s => {
  const { id, name, lon, lat, kakao } = PLACE[s.id];
  return { id, name, lon, lat, kakao };
};
const routeTo = (from, to) => route({ from: from && spot(from), to: spot(to), how: to.go?.how || 'walk', app: mapApp() });

/* 한 곳으로 가는 법. 다리마다 한 줄이고, 굵은 글은 무엇으로 얼마나 가는지다 */
function way(from, to) {
  const box = make('div', 'way'), legs = path(from.id, to.id)?.legs?.filter(l => l.minutes > 0) || [];
  const lines = legs.length ? legs.map(W.leg) : [[`${W.GO[to.go.how]} ${to.go.min}분`, '']];
  const line = (head, text) => {
    const p = make('p');
    p.append(make('b', '', head), text && ` ${text}`);
    box.append(p);
  };
  for (const [head, text] of lines) line(rough ? head.replace(/(\d+분)$/, '약 $1') : head, text);
  if (to.wait >= 15) line(`${W.span(to.wait)} 남음`, `${W.clock(to.arrive)}에 들어갑니다`);
  const guide = link('길 찾기', routeTo(from, to));
  guide.setAttribute('aria-label', `${PLACE[to.id].name}까지 ${KEY[mapApp()]}에서 길 찾기`);
  box.append(guide);
  return box;
}

/* 하루가 지금 어디쯤인지에 따라 아래의 큰 단추가 하는 일 */
const GO = {
  ready: ['지금 나서기', () => road.enter()], late: ['지금부터 맞춰 나서기', () => scene.hurry(true)],
  over: ['내일로 옮기기', () => scene.revive()], past: ['이 코스로 다시 가기', () => scene.revive()], ahead: ['이 하루 저장하기'],
};
const BLOCKED = '이 창은 저장이 막혀 있어 닫으면 하루가 사라집니다. 「보내기」로 링크를 남겨 두세요.';

function trip() {
  if (S.scene === 'day') day.hold();
  const st = S.stops, live = S.scene === 'now', [head, light] = W.title(S.t, st), said = make('p');
  /* 다 짠 하루는 보는 순간 저장된다. 나중에 「저장한 하루」에서 다시 연다. 지난 하루는 다녀온 기록이 덮이지 않게 두고 본다 */
  if (!live && phase() !== 'past') day.save();
  /* 길 위에서 열었으면 다음에 갈 곳부터 보인다 */
  const next = live && !['wait', 'done'].includes(road.state().k) && road.ahead() < st.length ? road.ahead() : -1;
  const leave = run => {
    it.close();
    setTimeout(run, 200);
  };
  const go = act('', 'main', () => {
    if (go.ariaDisabled === 'true') return;
    if (next >= 0) return void scene.guide(next);
    if (live) return void it.close();
    /* 종이를 펴 둔 사이에 때가 달라졌으면 달라진 단추부터 보여 드린다 */
    if (dress()) return;
    if (GO[at][1]) return void leave(GO[at][1]);
    day.save();
    const text = keep.held ? `${W.dayFull(S.t.date)}에 열면 여기서 길을 알려 드립니다.` : BLOCKED;
    go.textContent = keep.held ? '저장했습니다' : '저장하지 못했습니다';
    go.ariaDisabled = 'true';
    said.textContent = text;
    speak(`${go.textContent}. ${text}`);
    sound.tok();
  });
  const asis = act('시각 그대로 나서기', 'text', () => leave(() => road.enter())), skip = act('', 'skip', () => go.focus());
  /* 지금 할 수 있는 일로 단추와 말을 맞춘다. 달라졌으면 참이다 */
  let at = '';
  const dress = () => {
    const was = at;
    at = live ? 'live' : phase();
    if (at === was) return false;
    go.textContent = live ? (next >= 0 ? '길 찾기' : '돌아가기') : GO[at][0];
    go.ariaDisabled = null;
    skip.textContent = `${go.textContent} 단추로 가기`;
    asis.hidden = at !== 'late' && at !== 'over';
    said.innerHTML = W.bits(
      at === 'late' && W.passed(first()), at === 'late' && '지금부터 갈 수 있는 곳만 남깁니다.', at === 'over' && W.OVER,
      !live && at !== 'past' && !keep.held && BLOCKED,
    );
    return true;
  };
  dress();
  const it = sheet({
    name: 'trip', head, light, foot: [go, act('보내기', 'side', () => scene.send()), said, asis],
    onclose() {
      me.onmove = null;
      map.close();
    },
  });
  it.wake = dress;
  /* 곳마다 단추가 둘셋씩 있어 글쇠로는 아래 단추까지 멀다. 초점이 왔을 때만 보이는 지름길을 제목 곁에 둔다 */
  it.h.after(skip);
  /* 지도는 종이가 선 뒤에 붙인다. 크기를 알아야 길이 다 들어오게 맞춘다 */
  const land = make('div', 'land'), list = make('ol'), rows = [];
  it.n.append(land);
  const map = new Street(land, { calm: calm(), dark: city.night > .5, base: new URL('../street/', import.meta.url).href });
  it.n.classList.toggle('wide', !tall());

  let row = -1;
  const show = i => {
    row = i;
    rows.forEach((r, k) => {
      r.classList.toggle('now', k === row);
      r.querySelector('.name').setAttribute('aria-expanded', k === row);
    });
    map.focus(row);
    if (row >= 0) rows[row].scrollIntoView({ block: 'nearest', behavior: calm() ? 'auto' : 'smooth' });
  };
  const near = i => {
    sound.tok(.5);
    show(row === i ? -1 : i);
  };
  map.onpick = i => { if (i !== row) near(i); };

  st.forEach((s, i) => {
    const li = make('li'), p = PLACE[s.id], name = make('button', 'name', p.name), text = make('p', 'about');
    const more = act('자세히', 'text', () => scene.place(s.id));
    name.onclick = () => { sound.wake(); near(i); };
    name.setAttribute('aria-expanded', 'false');
    more.setAttribute('aria-label', `${p.name} 자세히`);
    text.innerHTML = W.bits(`${W.safe(p.note)}.`, `${W.span(s.stay)} 머뭅니다.`);
    if (i) li.append(way(st[i - 1], s));
    li.append(make('time', '', W.clock(s.arrive)), name, more, text);
    if (live) li.classList.toggle('past', i < next - 1);
    rows.push(li);
    list.append(li);
  });
  const relink = () => rows.forEach((r, i) => { if (i) r.querySelector('.way').replaceWith(way(st[i - 1], st[i])); });
  it.body.append(list, tail(st, relink));

  if (live) {
    const own = make('button', 'aid locate');
    own.innerHTML = document.querySelector('#locate').innerHTML;
    own.onclick = me.press;
    land.append(own);
    me.onmove = () => {
      const s = road.state(), from = st[s.i - 1]?.leave, f = s.k === 'go' ? clamp(0, 1, (s.m - from) / Math.max(1, st[s.i].arrive - from)) : 1;
      map.here(S.here && [S.here.lon, S.here.lat], S.here?.m);
      map.ride(['go', 'stay'].includes(s.k) ? s.i : null, f);
    };
  }
  map.open().then(() => {
    map.set(st.map(s => ({ ...spot(s), time: W.clock(s.arrive) })), st.map((s, i) => i ? path(st[i - 1].id, s.id) : null));
    if (!live) return;
    me.paint();
    if (next >= 0) show(next);
  }).catch(() => land.classList.add('none'));
}

/* 하루에 드는 돈과, 길 찾기를 어느 지도로 열지. 한 번 고르면 다음에도 그 지도로 연다 */
function tail(st, relink) {
  const pick = make('div', 'pick'), box = make('div', 'tail'), sum = st.reduce((n, s) => n + (PLACE[s.id].price || 0), 0);
  pick.setAttribute('role', 'group');
  pick.setAttribute('aria-label', '길 찾기를 여는 지도');
  for (const [k, text] of Object.entries(KEY)) {
    const c = act(text, '', () => {
      keep.prefs = { map: k };
      for (const x of pick.children) x.setAttribute('aria-pressed', x === c);
      relink();
      sound.tok(.5);
    });
    c.setAttribute('aria-pressed', k === mapApp());
    pick.append(c);
  }
  if (sum) box.append(make('p', '', `한 사람 입장료와 밥값은 모두 ${W.won(Math.round(sum / 1000) * 1000)}쯤입니다.`));
  box.append(make('small', '', '길 찾기를 여는 지도'), pick, make('p', 'from', credit));
  return box;
}
/* 길 안내. 고른 지도 앱에서 다음 곳까지의 길을 연다. 자리를 켜셨으면 지금 선 데서부터다 */
function guide(i) {
  const to = S.stops[i], from = S.here ? null : S.stops[i - 1];
  if (to) window.open(routeTo(from, to), '_blank', 'noopener');
}
Object.assign(scene, { trip, guide });
