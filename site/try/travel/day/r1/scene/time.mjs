/* 언제. 모형의 그림자를 밀어 시작할 시각과 마칠 시각을 고른다 */
import { S, city, sound, change, calm, frame, sink, isToday, $ } from '../stage.mjs';
import { ruler } from '../view/ruler.mjs';
import { signs, towns } from '../view/labels.mjs';
import { tell, fresh, speak, headline } from '../view/say.mjs';
import { clamp } from '../view/spring.mjs';
import { LAMP } from '../view/city.mjs';
import { PLACES } from '../core/places.mjs';
import { fits } from '../core/hours.mjs';
import { now, plus } from '../core/calendar.mjs';
import { STEP, FIRST, LATEST, END, LEAST, soon, forward } from '../core/when.mjs';
import * as W from '../core/words.mjs';
import * as nav from '../nav.mjs';
import { notices } from '../notes.mjs';
import { store } from '../draft.mjs';
import { keep, taste } from '../mind.mjs';
import { scene } from './index.mjs';

/* 첫 장면의 해가 뜨기 시작하는 시각 */
const DAWN = 482;
/* 그 시각에 문을 연 곳이 많은 동네일수록 밝다 */
const seen = new Map();
function openAt(m) {
  const key = `${S.t.date} ${m}`;
  if (seen.has(key)) return seen.get(key);
  const v = Object.fromEntries(Object.keys(LAMP).map(a => [a, 0]));
  for (const p of PLACES) if (fits(p, S.t.date, m, 30)) v[p.area] += 1;
  const max = Math.max(1, ...Object.values(v));
  for (const a in v) v[a] = .1 + .72 * v[a] / max;
  seen.set(key, v);
  return v;
}

/* 다시 오신 분께는 첫 줄부터 지난 하루를 말한다. 하루를 짠 적은 없고 취향만 알려 두셨으면 그것을 말한다.
   지금 하루의 시각을 고치러 오셨을 때는 말하지 않는다 */
export function back() {
  const known = Object.values({ ...taste.known('do'), ...taste.known('food') }), name = keep.days[0]?.title;
  if (S.edit || !known.length || keep.next(now())) return null;
  if (!name && known.every(size => size === 1)) {
    return { was: '알려 주신 취향을 기억하고 있습니다.', how: '그 취향으로 바로 짜거나 하나씩 고를 수 있습니다.', same: '이 취향으로 짜기', go: '하나씩 고르기' };
  }
  const was = name ? `지난번에는 ${name}였습니다.` : '지난번 답을 기억하고 있습니다.';
  return { was, how: '그 답 그대로 짜거나 새로 고를 수 있습니다.', same: '지난번처럼 짜기', go: '새로 고르기' };
}
export const time = {
  low: () => S.step === 'to' ? S.t.from + LEAST : isToday() ? clamp(FIRST, LATEST, soon()) : FIRST,
  high: () => S.step === 'to' ? END : LATEST,
  /* 고르신 시각. 숫자가 저절로 흐르거나 손을 뒤따라오는 동안에도 멈출 자리를 준다 */
  at() {
    const p = S.play;
    return p ? (p.then || p).b : clamp(this.low(), this.high(), Math.round(S.goal / STEP) * STEP);
  },
  enter(step = 'from', { sweep = true } = {}) {
    const from = S.scene;
    change('time');
    Object.assign(S, { step, play: null, versus: false, now: false, draft: null, rush: null, leaving: false, timed: step === 'to' || !sweep });
    $('#here').hidden = true;
    signs.clear();
    towns.clear();
    sink();
    notices();
    city.prepare([]);
    city.light({});
    city.dark(null);
    ruler.set(FIRST, END);
    ruler.show(true);
    S.pace = 9;
    if (step === 'to') {
      S.snap = S.m = S.goal = S.t.to;
      city.time(S.m, true);
    } else {
      const to = S.snap = S.m = S.goal = clamp(this.low(), this.high(), S.t.from || 600);
      if (!calm() && sweep && to > DAWN) {
        S.play = { a: DAWN, b: to, dur: 2.8, p: 0 };
        /* 모형이 오기 전에는 시계를 세워 둔다. 빈 책상 위에서 해가 혼자 떠 버리지 않게 한다 */
        if (S.open) S.snap = S.m = S.goal = DAWN; else S.play.wait = true;
      }
      city.time(S.m, true);
    }
    ruler.put(S.m);
    if (step === 'to') ruler.span(S.t.from, S.m); else ruler.span(0, 0);
    this.name();
    this.word(fresh());
    if (from) speak(headline, 900);
    frame();
    city.go();
  },
  /* 모형이 서면 시계를 아침으로 되감았다가 해를 띄운다. 그사이 손을 대셨으면 두고 본다 */
  rise() {
    const p = S.play;
    if (!p?.wait || S.scene !== 'time') return;
    S.play = { a: S.m, b: p.a, dur: .45, p: 0, then: { ...p, wait: false } };
    city.go();
  },
  word(quick) {
    const at = W.num(W.clock(S.snap)), next = S.snap >= 1440;
    const old = S.step === 'from' && back();
    if (old) return tell(at, '시작합니다', `${W.bits(old.was)}<br>${W.bits(old.how)}`, [
      { key: 'same', kind: 'main', text: old.same, run: () => scene.same() },
      { key: 'go', kind: 'side', text: old.go, run: () => this.done() },
    ], quick);
    if (S.step === 'from' && S.edit) return tell(at, '시작합니다', W.bits('옆으로 밀어 시작할 시각을 바꿉니다.', '마칠 시각은 다음에 고릅니다.'), [
      { key: 'go', kind: 'main', text: '이때 시작하기', run: () => this.done() },
      { key: 'back', kind: 'bare', text: '그만두기', run: () => nav.back() },
    ], quick);
    if (S.step === 'from') return tell(at, '시작합니다', `${W.bits('몇 가지만 고르면 서울 하루 코스를 짜 줍니다.')}<br>${W.bits('옆으로 밀어 시작할 시각을 정합니다.')}`, [
      { key: 'go', kind: 'main', text: '이때 시작하기', run: () => this.done() },
      { key: 'date', text: W.dayNear(S.t.date, now().date, plus(now().date, 1)), run: () => scene.dates() },
    ], quick);
    const until = S.play ? S.play.b : S.snap, text = `${W.num(W.clock(S.t.from))}부터 ${W.span(until - S.t.from)} 동안입니다.`;
    tell(at, next ? '다음 날 마칩니다' : '마칩니다', `${W.bits(text)}<br>${W.bits('불빛이 밝은 동네일수록 그 시각에 연 곳이 많습니다.')}`, [
      { key: 'go', kind: 'main', text: '이때 마치기', run: () => this.done() },
      { key: 'back', kind: 'bare', text: '시작 시각 바꾸기', run: () => nav.back() },
    ], quick);
  },
  /* 지금 가리키는 시각. 30분마다 똑 하고 걸린다 */
  put() {
    const m = S.m, s = clamp(S.play && S.step === 'from' ? FIRST : this.low(), this.high(), Math.round(m / STEP) * STEP);
    if (s !== S.snap) {
      S.snap = s;
      if (S.hold || S.play) sound.tick();
      this.word(true);
      /* 흐르는 동안 지나치는 시각은 읽지 않고 멈출 시각에 닿았을 때 한 번 읽는다 */
      if (!S.play && Math.abs(S.goal - s) <= STEP / 2) this.speak();
    }
    ruler.put(m);
    if (S.step === 'to') ruler.span(S.t.from, m);
    if (m > 1000 || m < 480) Object.assign(city.lampTo, openAt(s)); else for (const a in LAMP) city.lampTo[a] = 0;
  },
  /* 화면 읽기에 자가 무엇을 고르는 것인지와 지금 값을 알린다 */
  name(m = this.at()) { ruler.tell(this.low(), this.high(), m, S.step === 'from' ? '시작할 시각' : '마칠 시각'); },
  speak() {
    this.name();
    speak(`${W.hour(this.at())}에 ${S.step === 'from' ? '시작' : '마침'}`);
  },
  /* 손을 떼면 가리키신 자리에 선다. 숫자가 아직 뒤따라오는 중이어도 지나는 자리에서 멈추지 않는다 */
  settle() {
    S.goal = this.at();
    S.pace = 9;
    S.timed = true;
    sound.tok(.5);
    store();
    city.go();
  },
  move(d) {
    S.goal = clamp(this.low(), this.high(), this.at() + d * STEP);
    S.play = null;
    S.pace = 9;
    S.timed = true;
    sound.tick();
    store();
    city.go();
  },
  done() {
    S.goal = this.at();
    S.play = null;
    /* 켜 둔 채 시간이 흘렀으면 지난 때로 짜지 않는다 */
    this.wake();
    const at = this.at();
    if (S.step === 'from') {
      S.t = { ...S.t, from: at };
      S.step = 'to';
      S.timed = true;
      sound.tok(.9);
      nav.push('to');
      const keep = S.t.to > S.t.from + 120 ? S.t.to : 0, to = keep || Math.min(END, Math.max(S.t.from + 180, Math.min(1260, S.t.from + 720)));
      S.play = { a: S.m, b: to, dur: calm() ? .01 : 2.2, p: 0 };
      S.snap = clamp(this.low(), to, Math.round(S.m / STEP) * STEP);
      this.word();
      notices();
      this.name();
      speak(`${W.hour(to)}에 마칩니다`, 900);
      store();
      return city.go();
    }
    S.t = { ...S.t, to: at };
    sound.tok(.9);
    return S.edit ? scene.remake() : scene.ask();
  },
  /* 켜 둔 채 두신 사이에 날짜나 시각이 지났으면 앞으로 옮긴다 */
  wake() {
    const to = S.step === 'to', was = S.t, at = this.at(), t = forward(to ? { ...was, to: at } : { ...was, from: at, to: END });
    if (t) S.t = { ...was, date: t.date, ...(to && { from: t.from }) };
    const m = clamp(this.low(), this.high(), at);
    if (!t && m === at) return;
    S.play = null;
    S.goal = m;
    if (t) {
      if (to) ruler.span(S.t.from, S.m);
      notices(to ? { key: 'forward', text: W.forwarded(was, S.t, now().date) } : undefined);
      this.word(true);
      store();
    }
    this.name();
    city.go();
  },
};
nav.teach('to', more => {
  if (more) return;
  if (S.scene !== 'time') return time.enter('from', { sweep: false });
  S.step = 'from';
  S.play = null;
  S.goal = S.t.from;
  S.pace = 3;
  ruler.span(0, 0);
  time.word();
  time.name(S.t.from);
  notices();
  city.go();
});
/* 자를 밀 수 없는 보조 기기에서도 시각을 옮길 수 있게 한다. 초점이 왔을 때만 보인다 */
for (const [id, d] of [['#sooner', -1], ['#later', 1]]) $(id).onclick = () => { if (S.scene === 'time') time.move(d); };
