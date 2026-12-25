/* 언제. 모형의 그림자를 밀어 시작할 시각과 마칠 시각을 고른다 */
import { S, STEP, city, sound, change, calm, frame, sink, firstDay, isToday, $ } from '../stage.mjs';
import { ruler } from '../view/ruler.mjs';
import { signs, towns } from '../view/labels.mjs';
import { tell, fresh, speak, headline } from '../view/say.mjs';
import { clamp } from '../view/spring.mjs';
import { LAMP } from '../view/city.mjs';
import { PLACES } from '../core/places.mjs';
import { fits } from '../core/hours.mjs';
import { now, plus } from '../core/calendar.mjs';
import * as W from '../core/words.mjs';
import * as nav from '../nav.mjs';
import { notices } from '../notes.mjs';
import { scene } from './index.mjs';

const FIRST = 360, LATEST = 1320, END = 1560, LEAST = 60;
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

export const time = {
  low: () => S.step === 'to' ? S.t.from + LEAST : isToday() ? clamp(FIRST, LATEST, Math.ceil((now().minute + 20) / STEP) * STEP) : FIRST,
  high: () => S.step === 'to' ? END : LATEST,
  enter(step = 'from', { sweep = true } = {}) {
    const from = S.scene;
    change('time');
    Object.assign(S, { step, play: null, versus: false, now: false, draft: null, rush: null, leaving: false });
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
      const to = clamp(this.low(), this.high(), S.t.from || 600), dawn = Math.max(FIRST, Math.min(482, to));
      S.snap = to;
      S.m = S.goal = calm() || !sweep ? to : dawn;
      city.time(S.m, true);
      if (!calm() && sweep && to > dawn) { S.snap = Math.round(dawn / STEP) * STEP; S.play = { a: dawn, b: to, dur: 2.8, p: 0 }; }
    }
    ruler.put(S.m);
    if (step === 'to') ruler.span(S.t.from, S.m); else ruler.span(0, 0);
    this.name();
    this.word(fresh());
    if (from) speak(headline, 900);
    frame();
    city.go();
  },
  word(quick) {
    const at = W.num(W.clock(S.snap)), next = S.snap >= 1440;
    if (S.step === 'from') return tell(at, '시작합니다', `${W.bits('몇 가지만 고르면 서울 하루 코스를 짜 줍니다.')}<br>${W.bits('옆으로 밀어 시작할 시각을 정합니다.')}`, [
      { key: 'go', kind: 'main', text: '이때 시작하기', run: () => this.done() },
      { key: 'date', text: W.dayNear(S.t.date, now().date, plus(now().date, 1)), run: () => scene.dates() },
    ], quick);
    const text = `${W.num(W.clock(S.t.from))}부터 ${W.span(S.snap - S.t.from)} 동안입니다.`;
    tell(at, next ? '다음 날 마칩니다' : '마칩니다', `${W.bits(text)}<br>${W.bits('불빛이 밝은 동네일수록 그 시각에 연 곳이 많습니다.')}`, [
      { key: 'go', kind: 'main', text: '이때 마치기', run: () => this.done() },
      { key: 'back', kind: 'bare', text: '시작 시각 바꾸기', run: () => nav.back() },
    ], quick);
  },
  /* 지금 가리키는 시각. 30분마다 똑 하고 걸린다 */
  put() {
    const m = S.m, s = clamp(S.play ? FIRST : this.low(), this.high(), Math.round(m / STEP) * STEP);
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
  name(m = S.play ? S.play.b : S.snap) { ruler.tell(this.low(), this.high(), m, S.step === 'from' ? '시작할 시각' : '마칠 시각'); },
  speak() {
    this.name();
    speak(`${W.hour(S.snap)}에 ${S.step === 'from' ? '시작' : '마침'}`);
  },
  settle() { S.goal = S.snap; S.pace = 9; sound.tok(.5); city.go(); },
  move(d) {
    S.play = null;
    S.goal = clamp(this.low(), this.high(), Math.round(S.goal / STEP) * STEP + d * STEP);
    S.pace = 9;
    sound.tick();
    city.go();
  },
  done() {
    /* 숫자가 저절로 흐르는 동안 누르면 다 흐른 뒤의 시각으로 한다 */
    const at = S.play ? S.play.b : S.snap;
    S.play = null;
    if (S.step === 'from') {
      /* 켜 둔 채 시간이 흘렀으면 지난 시각에 시작하지 않게 */
      S.t.from = Math.max(at, this.low());
      S.step = 'to';
      sound.tok(.9);
      nav.push('to');
      const keep = S.t.to > S.t.from + 120 ? S.t.to : 0, to = keep || Math.min(END, Math.max(S.t.from + 180, Math.min(1260, S.t.from + 720)));
      this.word();
      notices();
      S.play = { a: S.m, b: to, dur: calm() ? .01 : 2.2, p: 0 };
      this.name();
      speak(`${W.hour(to)}에 마칩니다`, 900);
      return city.go();
    }
    S.t.to = at;
    sound.tok(.9);
    S.edit ? scene.remake() : scene.ask();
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
/* 켜 둔 탭으로 돌아왔는데 날이 바뀌었거나 시각이 지났으면 맞춘다 */
export function catchUp() {
  if (S.t.date < now().date && S.scene === 'time') { S.t.date = firstDay(); notices(); time.word(true); }
  if (S.scene !== 'time' || S.hold || S.play) return;
  const m = clamp(time.low(), time.high(), S.goal);
  if (m !== S.goal) { S.goal = m; city.go(); }
}
