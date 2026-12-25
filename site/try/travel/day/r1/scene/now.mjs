/* 길 위. 나선 뒤에는 지금 할 일 하나만 크게 말하고, 모형의 해와 노란 점이 실제 시각을 따라간다 */
import { S, city, wall, row, sound, change, wide, busy, stand, frame, drop, make, $ } from '../stage.mjs';
import { ruler } from '../view/ruler.mjs';
import { signs, towns } from '../view/labels.mjs';
import { tell, fresh, press, speak, headline } from '../view/say.mjs';
import { PLACE } from '../core/places.mjs';
import { near, path } from '../core/move.mjs';
import { now, plus } from '../core/calendar.mjs';
import { fits } from '../core/hours.mjs';
import * as W from '../core/words.mjs';
import * as nav from '../nav.mjs';
import { brain, keep, weather, sync } from '../mind.mjs';
import { notices, recheck, rainText } from '../notes.mjs';
import { store } from '../draft.mjs';
import { build, lamps, share, mean, key, follow, where, first, last, nameAt } from './flow.mjs';
import { day, keepsake } from './day.mjs';
import { scene } from './index.mjs';

/* 지금 시각을 얼마마다 다시 보고, 비는 몇 분 앞까지 살피는가 */
const BEAT = 15000, AHEAD = 120;
/* 하루가 자정을 넘기면 다음 날 새벽도 같은 하루로 센다 */
const clockNow = () => {
  const { date, minute } = now();
  if (date === S.t.date) return minute;
  if (date === plus(S.t.date, 1) && minute < 360) return minute + 1440;
  return date < S.t.date ? -1 : 9999;
};
const isFood = p => p.kind === 'eat' || p.kind === 'cafe';
const tripButton = { key: 'trip', kind: 'main', text: '가는 길 보기', run: () => scene.trip() };
let timer = 0;

export const road = {
  /* 지금이 하루의 어디인가. before 시작 전, stay 머무는 중, go 가는 중, done 마침, wait 아직 그날이 아님 */
  state() {
    const m = clockNow();
    if (m < 0) return { k: 'wait', i: 0, m: first() };
    if (m < first()) return { k: 'before', i: 0, m };
    if (m >= last()) return { k: 'done', i: S.stops.length - 1, m: Math.min(m, 1559) };
    const at = where(m);
    return { k: at.going ? 'go' : 'stay', i: at.i, m };
  },
  /* 앞으로 갈 곳들 가운데 첫 번째. 머무는 중이면 그다음 곳이다 */
  ahead(s = this.state()) { return s.k === 'stay' ? s.i + 1 : s.i; },

  enter({ stops = S.stops, push = true } = {}) {
    const from = S.scene, old = row.panes;
    S.turn = (S.turn || 0) + 1;
    change('now');
    S.leave = () => { clearInterval(timer); me.hide(); };
    Object.assign(S, {
      stops: stops.map(key), now: true, versus: false, sel: -1, cur: -1, row: -1, hover: null, play: null,
      note: null, back: null, late: false, raining: '', draw: 1, drawTo: 1, color: false,
    });
    if (push) nav.push('now');
    ruler.show(false);
    towns.clear();
    $('.grip')?.remove();
    $('.plus')?.remove();
    const s = this.state(), avg = mean(S.stops);
    build(i => this.tap(i));
    signs.show();
    S.m = S.goal = s.m;
    S.pace = 3;
    city.time(S.m, true);
    city.dark(null);
    city.light(lamps());
    stand('day', !old.length);
    wall.lid.to = 1;
    if (from !== 'day' || S.panes.length !== S.stops.length) {
      const made = S.stops.map(x => day.pane(x, avg, { from: share(x.stay, avg), low: 0 }));
      for (const p of made) p.up.to = 1;
      S.panes = made;
      row.panes = made;
      drop(old);
    }
    for (const p of S.panes) p.el.classList.remove('gone');
    busy(500);
    me.show();
    this.keep();
    this.word(fresh());
    this.lay();
    this.card();
    frame(!old.length);
    signs.arrange();
    follow(this.turned);
    notices();
    store();
    this.beat();
    this.rain();
    city.go();
  },
  /* 길 자료가 뒤늦게 오면 실제 길로 다시 놓는다 */
  again() {
    build();
    signs.show();
    signs.arrange();
    this.word(true);
    me.moved();
    city.go();
  },
  /* 나선 하루를 적어 둔다. 지나온 곳은 다녀온 곳이 되어 다음 하루에서 빠진다 */
  keep() {
    const s = this.state(), past = S.stops.filter((_, i) => s.k === 'done' || i < s.i), done = past.map(x => x.id).filter(id => !S.missed?.has(id));
    S.saved = keep.save({ id: S.saved, from: S.from, t: S.t, stops: S.stops, title: W.titleText(S.t, S.stops), state: 'gone', done })?.id || S.saved;
    for (const id of done) keep.visit(id, S.t.date);
  },
  /* 지금 시각으로 옮긴다 */
  beat() {
    clearInterval(timer);
    timer = setInterval(() => { if (S.scene === 'now') this.step(); else clearInterval(timer); }, BEAT);
  },
  step() {
    const s = this.state(), turned = `${s.k}${s.i}` !== S.tag;
    S.goal = s.m;
    if (turned) {
      this.keep();
      this.lay();
      this.card();
      S.late = false;
      notices();
      store();
    }
    this.word(!turned);
    me.moved();
    if (turned && s.k !== 'wait') speak(headline, 900);
    this.rain();
    city.go();
  },
  turned: () => { road.lay(); road.card(); },
  /* 남은 하루에 비가 곧 오는지. 남은 곳이 모두 실내면 알리지 않는다 */
  async rain() {
    const w = S.t.rain ? null : await weather.on(S.t.date);
    if (S.scene !== 'now') return;
    const s = this.state(), out = S.stops.slice(this.ahead(s)).some(x => !PLACE[x.id].inside);
    const text = w && out && s.k !== 'done' && s.k !== 'wait' ? rainText(w, s.m, s.m + AHEAD, true) : '';
    if (text === S.raining) return;
    S.raining = text;
    recheck();
  },

  /* ---------- 말 ---------- */
  word(quick) {
    const s = this.state(), st = S.stops, p = st[s.i], next = st[s.i + 1], name = nameAt(p);
    S.tag = `${s.k}${s.i}`;
    if (S.late) return this.ask(quick);
    const late = { key: 'late', text: '늦었습니다', run: () => { S.late = true; this.word(); speak('얼마나 늦었는지 고르세요'); } };
    if (s.k === 'wait') {
      const text = W.bits(`첫 곳은 ${W.josa(name, '이')}고 모두 ${W.count(st.length)} 곳입니다.`, '그날 열면 여기서 길을 알려 드립니다.');
      return tell(W.dayFull(S.t.date), `${W.num(W.clock(first()))}에 시작합니다`, text, [tripButton, { key: 'edit', text: '하루 고치기', run: () => nav.back() }], quick);
    }
    if (s.k === 'done') {
      const been = st.filter(x => !S.missed?.has(x.id)).length, fresh = { key: 'again', text: '새 하루 짜기', run: () => scene.restart() };
      if (!been) return tell('다녀온 곳이', '없습니다', '사진을 다시 누르면 다녀온 곳으로 적습니다.', [{ ...fresh, kind: 'main' }], quick);
      return tell(`${W.count(been)} 곳을`, '다녀오셨습니다', W.bits('가지 않은 곳은 사진을 눌러 빼 주세요.', '다음 하루에는 다녀온 곳을 빼고 짭니다.'), [
        { key: 'card', kind: 'main', text: '사진으로 남기기', run: () => scene.send() }, fresh,
      ], quick);
    }
    if (s.k === 'stay' && !next) {
      return tell(name, `${W.num(W.clock(p.leave))}에 마칩니다`, W.bits('오늘의 마지막 곳입니다.', this.door(p)), [tripButton], quick);
    }
    const i = this.ahead(s), to = st[i], where = this.away(to) || this.door(to), staying = s.k === 'stay';
    const how = i ? W.ride(path(st[i - 1].id, to.id)?.legs) : '';
    const guide = { key: 'guide', kind: 'main', text: '길 찾기', say: `${nameAt(to)}까지 길 찾기`, run: () => scene.guide(i) };
    const skip = st.length > 1 && { key: 'skip', kind: 'bare', text: staying ? '다음 곳 건너뛰기' : '건너뛰기', run: () => this.skip(i) };
    if (s.k === 'before') {
      const left = W.span(Math.max(1, Math.round(p.arrive - s.m)));
      return tell(name, `${W.num(W.clock(p.arrive))}에 시작합니다`, W.bits(`${left} 남았습니다.`, where), [guide, late], quick);
    }
    if (staying) {
      const shut = this.shuts(p) === p.leave && '이때 문을 닫습니다.', then = `다음은 ${nameAt(to)}, ${W.GO[to.go.how]} ${to.go.min}분입니다.`;
      const text = W.bits(shut, then, wide() && how, where);
      return tell(name, `${W.num(W.clock(p.leave))}에 나섭니다`, text, [guide, late, skip], quick);
    }
    const at = W.num(W.clock(p.arrive)), come = p.wait >= 15 ? `${at}에 들어갑니다. ${W.span(p.wait)} 여유가 있습니다.` : `${at}에 도착합니다.`;
    const text = W.bits(come, how, (wide() || !how) && where);
    return tell(W.josa(name, '으로'), `${W.GO[p.go.how]} ${W.num(p.go.min)}분`, text, [guide, late, skip], quick);
  },
  /* 지금 있는 곳이 문을 닫는 시각 */
  shuts: s => fits(PLACE[s.id], S.t.date, s.arrive, 5, 45)?.until ?? Infinity,
  /* 들어갈 수 있는 마지막 시각 */
  door(s) {
    const p = PLACE[s.id], f = fits(p, S.t.date, s.arrive, Math.min(30, s.stay), 45);
    if (!f) return '이 시각에는 문을 열지 않습니다. 건너뛰거나 다른 곳으로 바꿔 주세요.';
    if (p.always || f.until >= 1560) return '';
    return f.last < f.until ? `마지막 ${isFood(p) ? '주문' : '입장'}은 ${W.num(W.clock(f.last))}입니다.` : `${W.num(W.clock(f.until))}까지 엽니다.`;
  },
  /* 지금 선 자리에서 얼마나 걸리는지. 자리를 켰을 때만 */
  away(s) {
    const w = S.here && near([S.here.lon, S.here.lat], s.id);
    if (!w || w.minutes > 240) return '';
    const how = w.legs?.find(l => l.kind !== 'walk')?.kind || 'walk';
    return `지금 자리에서 ${W.GO[how]} ${w.minutes}분쯤입니다.`;
  },
  lay() {
    const s = this.state(), avg = mean(S.stops);
    $('#aids').hidden = s.k === 'done';
    const to = s.k === 'stay' || s.k === 'done' ? -1 : s.i, done = s.k === 'done';
    S.panes.forEach((p, i) => {
      const x = S.stops[i], past = done ? !!S.missed?.has(x.id) : i < s.i, on = i === s.i && !done;
      p.w.to = p.to = share(x.stay, avg) * (on ? 1.6 : past && !done ? .62 : 1);
      p.up.to = on ? 1.1 : 1;
      p.dim.to = past ? .5 : 0;
      p.tone.to = done ? Number(past) : Number(!on);
      p.el.querySelector('.at').textContent = W.clock(x.arrive);
      const label = done ? `${nameAt(x)} ${past ? '가지 않음' : '다녀옴'}` : `${W.hour(x.arrive)} ${nameAt(x)}${i === to ? ', 다음에 갈 곳' : ''}`;
      p.el.setAttribute('aria-label', label);
      if (done) p.el.setAttribute('aria-pressed', !past); else p.el.removeAttribute('aria-pressed');
      p.el.removeAttribute('aria-expanded');
      p.el.classList.toggle('late', !!x.late);
    });
    wall.go();
  },
  card() {
    const box = $('#here'), s = this.state(), i = Math.min(this.ahead(s), S.stops.length - 1);
    box.hidden = !wide() || s.k === 'done';
    if (box.hidden) return;
    const x = S.stops[i], p = PLACE[x.id], head = make('div', 'head'), text = make('p'), d = make('div', 'do');
    const tag = i !== s.i ? '다음 곳' : s.k === 'before' ? '첫 곳' : x.go ? `${W.GO[x.go.how]} ${x.go.min}분` : '';
    head.append(make('time', '', W.clock(x.arrive)), make('small', '', tag));
    text.innerHTML = W.bits(...[p.note, p.address, W.but(x, S.t)].filter(Boolean).map(t => `${W.safe(t)}.`));
    d.append(press({ key: 'more', text: '자세히', run: () => scene.place(x.id) }));
    box.replaceChildren(head, make('b', '', p.name), text, d);
  },
  tap(i) {
    const s = this.state(), x = S.stops[i];
    if (!x) return;
    if (s.k !== 'done') return void scene.place(x.id);
    S.missed ||= new Set();
    if (S.missed.delete(x.id)) keep.visit(x.id, S.t.date); else { S.missed.add(x.id); keep.unvisit(x.id); }
    sound.tok(.7);
    this.lay();
    this.word(true);
    this.keep();
  },

  /* ---------- 남은 하루 다시 짜기 ---------- */
  ask(quick) {
    const late = m => ({ key: `late${m}`, kind: 'side', text: m === 60 ? '1시간' : `${m}분`, run: () => this.late(m) });
    const no = { key: 'no', kind: 'bare', text: '그만두기', run: () => { S.late = false; this.word(); } };
    return tell('얼마나', '늦었는지 고르세요', W.bits('남은 하루를 다시 맞춥니다.', '꼭 갈 곳과 끼니부터 지킵니다.'), [late(15), late(30), late(60), no], quick);
  },
  async late(m) {
    S.late = false;
    const s = this.state(), i = this.ahead(s), x = S.stops[i];
    if (!x) return this.word();
    const was = keepsake(''), { turn } = S, r = await brain.late(S.stops, S.t, { now: Math.max(s.m, x.arrive) + m, at: i });
    if (S.turn !== turn || S.scene !== 'now') return null;
    const cut = r.cut.map(id => PLACE[id].name);
    const how = cut.length ? `${W.josa(W.list(cut), '을')} 빼고` : r.short.length ? '머무는 시간을 줄여' : `모두 ${W.span(m)} 늦춰`;
    was.text = `${how} ${W.clock(r.end)}까지로 맞췄습니다.`;
    /* 아직 나서지 않았으면 하루의 시작을 미룬 것이다 */
    const t = i ? S.t : { ...S.t, from: r.stops[0].arrive };
    return this.change(s.k === 'stay' ? this.linger(r.stops, s.i) : r.stops, was, t);
  },
  /* 지금 있는 곳에서는 다음 곳에 닿을 때를 맞춰 그만큼 늦게 나선다. 문을 닫는 시각보다 늦게 나서지는 않는다 */
  linger(stops, i) {
    const next = stops[i + 1], s = stops[i];
    if (!next?.go) return stops;
    const free = Math.floor((next.arrive - (next.wait || 0) - next.go.min) / 5) * 5, leave = Math.max(s.leave, Math.min(this.shuts(s), free));
    const wait = Math.max(0, next.arrive - leave - next.go.min);
    return stops.map((x, k) => k === i ? { ...x, leave, stay: leave - x.arrive } : k === i + 1 ? { ...x, wait } : x);
  },
  async skip(i) {
    const x = S.stops[i];
    if (!x || S.stops.length < 2) return;
    const s = this.state(), was = keepsake(`${W.josa(nameAt(x), '을')} 건너뛰었습니다.`), left = S.stops.filter((_, k) => k !== i), { turn } = S;
    if (i >= left.length) return void this.change(left, was);
    const r = await brain.late(left, S.t, { now: Math.max(s.m, i ? left[i - 1].leave : s.m), at: i });
    if (S.turn === turn && S.scene === 'now') this.change(s.k === 'stay' ? this.linger(r.stops, s.i) : r.stops, was);
  },
  async dry() {
    /* 조금 전에 다녀온 곳을 남은 자리에 다시 넣지 않게, 다녀온 곳을 답지에 먼저 옮긴다 */
    sync();
    const was = keepsake(''), { turn } = S, i = this.ahead(), r = await brain.shelter(S.stops.slice(i), S.t);
    if (S.turn !== turn || S.scene !== 'now') return null;
    S.raining = '';
    const { swap } = r;
    if (!swap.length) return notices({ key: 'dry', text: '남은 곳은 비를 피할 수 있거나 꼭 가실 곳이라 그대로 두었습니다.' });
    was.text = W.dried(swap);
    return this.change([...S.stops.slice(0, i), ...r.stops], was, r.t);
  },
  change(stops, was, t = S.t) {
    S.t = t;
    S.back = was;
    day.match(stops);
    S.cur = S.row = -1;
    build(i => this.tap(i));
    signs.show();
    city.light(lamps());
    sound.slide(.34);
    sound.tok(.9, .3);
    frame();
    signs.arrange();
    follow(this.turned);
    this.keep();
    this.lay();
    this.word();
    this.card();
    notices();
    store();
    city.go();
    return null;
  },
  undo() {
    const b = S.back;
    if (!b) return;
    this.change(b.stops, null, b.t);
    speak('되돌렸습니다');
  },
};

/* ---------- 내 자리 ---------- */
/* 손님이 켰을 때만 본다. 자리는 이 기기 안에서만 쓰고 어디에도 보내거나 적지 않는다 */
const inSeoul = ({ longitude: x, latitude: y }) => x > 126.7 && x < 127.25 && y > 37.4 && y < 37.72;
const HOW = { enableHighAccuracy: true, maximumAge: 20000, timeout: 20000 };
export const me = {
  watch: null,
  /* 길 종이의 지도처럼 자리를 함께 옮겨 보일 데 */
  onmove: null,
  show() {
    $('#aids').hidden = false;
    $('#locate').hidden = !('geolocation' in navigator);
    this.paint();
  },
  hide() {
    this.stop();
    $('#aids').hidden = true;
  },
  toggle() {
    if (this.watch !== null) this.stop();
    else this.watch = navigator.geolocation.watchPosition(p => this.found(p.coords), e => this.lost(e), HOW);
    this.paint();
  },
  found(at) {
    if (this.watch === null) return;
    if (!inSeoul(at)) return void this.sorry('far-away', '지금은 서울 밖에 계십니다. 시각에 맞춘 자리를 보여 드립니다.');
    S.here = { lon: at.longitude, lat: at.latitude, m: at.accuracy };
    this.paint();
  },
  /* 한 번 읽은 뒤에 잠깐 놓친 것이면 마지막 자리를 그대로 둔다 */
  lost(e) {
    if (e.code === 1 || !S.here) this.sorry('no-here', '자리를 읽지 못했습니다. 브라우저에서 위치를 허용했는지 확인해 주세요.');
  },
  sorry(key, text) {
    this.stop();
    this.paint();
    notices({ key, text });
  },
  stop() {
    if (this.watch !== null) navigator.geolocation.clearWatch(this.watch);
    this.watch = S.here = null;
  },
  paint() {
    const finding = this.watch !== null && !S.here;
    for (const b of document.querySelectorAll('.locate')) {
      b.setAttribute('aria-pressed', !!S.here);
      b.setAttribute('aria-label', S.here ? '내 자리 끄기' : finding ? '내 자리 찾는 중' : '내 자리 켜기');
      b.lastElementChild.textContent = finding ? '찾는 중' : '내 자리';
    }
    this.moved();
    if (S.scene !== 'now') return;
    road.word(true);
    city.go();
  },
  moved() { this.onmove?.(); },
  press() {
    sound.wake();
    sound.tok(.5);
    me.toggle();
  },
};
$('#locate').onclick = me.press;
$('#atlas').onclick = () => { sound.wake(); scene.trip(); };

nav.teach('now', more => {
  S.leave?.();
  Object.assign(S, { now: false, late: false, missed: null, note: null, back: null, raining: '' });
  if (more) return;
  day.enter({ stops: S.stops, how: 'again', push: false, m: Math.min(last(), Math.max(first(), S.m)) });
});
