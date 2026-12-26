/* 알림 한 줄. 지금 장면에서 손님이 정할 것 가운데 가장 앞선 하나만 보인다 */
import { S, $, stand, frame } from './stage.mjs';
import { remark } from './view/say.mjs';
import { signs } from './view/labels.mjs';
import { PLACE } from './core/places.mjs';
import { holds } from './core/engine.mjs';
import { unsure } from './core/hours.mjs';
import { days } from './core/link.mjs';
import { holiday, now, plus } from './core/calendar.mjs';
import * as W from './core/words.mjs';
import { keep, weather } from './mind.mjs';
import { scene } from './scene/index.mjs';
import { back } from './scene/time.mjs';
import { first, phase } from './scene/flow.mjs';

/* ---------- 단추 ---------- */
const does = (key, text, run) => ({ key, kind: 'side', text, run });
const shut = run => ({ key: 'hush', kind: 'shut', text: '', say: '알림 닫기', run });
/* 닫은 알림은 이 하루 동안 다시 띄우지 않는다 */
const hush = key => shut(() => { S.hushed.add(key); S.note = null; notices(); });
const undo = () => S.back?.text && {
  key: `back${S.back.text}`, text: S.back.text,
  does: [
    S.back.room && does('fill', '한 곳 넣기', () => scene.find()),
    does('undo', '되돌리기', () => scene.undo()), shut(() => { S.back = null; notices(); }),
  ],
};

/* ---------- 비 ---------- */
/* 비나 눈이 오는 때를 하루 안에서만 말한다. 시각을 모르는 먼 날은 언제부터인지 말하지 않는다 */
export function rainText(w, from, to, live = false) {
  const wet = weather.during(w, from, to).filter(h => h.kind === 'rain' || h.kind === 'snow');
  if (!wet.length || (live && wet[0].minute === undefined)) return '';
  const what = wet.some(h => h.kind === 'rain') ? '비가' : '눈이', at = wet[0].minute;
  if (at === undefined || at <= from) return `${live ? '지금' : '이날'} ${what} 옵니다.`;
  return `${W.hour(at)}쯤부터 ${what} 옵니다.`;
}

/* ---------- 장면마다 무엇을 먼저 알리는지 ---------- */
const missed = m => `${S.t.date}-${m.ask}-${m.what}-${m.why}`;
const PICK = {
  time() {
    if (S.step === 'to') return null;
    const d = keep.next(now());
    if (d && !S.hushed.has(d.id)) {
      const when = d.t.date === now().date ? '오늘' : W.dayFull(d.t.date);
      return {
        key: d.id, text: `${when} ${W.num(W.clock(d.stops[0].arrive))}에 시작하는 하루가 있습니다.`,
        does: [does('open', '열기', () => scene.open(d.id)), hush(d.id)],
      };
    }
    /* 다시 오신 분께는 단추 둘이 모두 하루를 짜는 일이라 날짜는 이 줄에서 바꾼다 */
    if (!back()) return null;
    const day = now().date;
    return { key: 'date', text: W.dayNear(S.t.date, day, plus(day, 1)), does: [does('date', '날짜 바꾸기', () => scene.dates())] };
  },
  ask() {
    if (S.q !== 'food' && S.q !== 'sub') return null;
    const said = W.avoidText(S.t.avoid);
    return { key: 'avoid', text: said || '못 드시는 것이 있으면 빼고 짭니다.', does: [does('avoid', said ? '바꾸기' : '고르기', () => scene.avoid())] };
  },
  day() {
    if (S.versus || S.sel >= 0) return null;
    if (days(S.t) === 'past') return undo();
    return undo() || slip() || hunch() || lost() || feast() || rain() || whom();
  },
  now() {
    if (undo()) return undo();
    if (!S.raining || S.hushed.has('rain-now')) return null;
    return { key: 'rain-now', text: S.raining, does: [does('dry', '실내로 바꾸기', () => scene.dry()), hush('rain-now')] };
  },
};
/* 오늘 하루를 짜 두고 나서지 않으신 채 첫 곳의 시각이 지났을 때 */
function slip() {
  const k = phase();
  if (S.hushed.has(k)) return null;
  if (k === 'late') return { key: k, text: W.passed(first()), does: [does('hurry', '지금부터 맞추기', () => scene.hurry()), hush(k)] };
  if (k === 'over') return { key: k, text: W.OVER, does: [does('revive', '내일로 옮기기', () => scene.revive()), hush(k)] };
  return null;
}
function hunch() {
  const h = S.hunch;
  if (!h || S.hushed.has(h.key)) return null;
  return { key: h.key, text: W.bits(...W.hunch(h.say)), does: [does('hunch', '다시 짜기', () => scene.follow()), hush(h.key)] };
}
/* 하루를 짠 뒤에 손으로 넣은 것은 더 알리지 않는다 */
function lost() {
  const m = (S.day?.missing || []).find(x => !holds(S.stops, x) && !S.hushed.has(missed(x)) && W.missing(x, S.t));
  if (!m) return null;
  return { key: missed(m), text: W.missing(m, S.t), does: [m.fix && does('fix', W.fixText(m.fix, S.t), () => scene.fix(m)), hush(missed(m))] };
}
/* 명절 당일인데 여는지 확인하지 못한 곳 */
function feast() {
  const day = holiday(S.t.date), list = S.stops.filter(s => unsure(PLACE[s.id], S.t.date));
  if (!day || !list.length || S.hushed.has('unsure')) return null;
  const names = W.list(list.slice(0, 2).map(s => PLACE[s.id].name));
  return {
    key: 'unsure', text: `${W.josa(names, '은')} ${day.name}에 여는지 미리 확인해 주세요.`,
    does: [does('more', '자세히', () => scene.place(list[0].id)), hush('unsure')],
  };
}
function rain() {
  if (!S.sky || S.t.rain || S.hushed.has('rain') || S.stops.every(s => PLACE[s.id].inside)) return null;
  const text = rainText(S.sky, S.stops[0].arrive, S.stops.at(-1).leave);
  return text ? { key: 'rain', text, does: [does('dry', '실내로 다시 짜기', () => scene.dry()), hush('rain')] } : null;
}
/* 물음은 하루가 많이 달라질 때만 나온다. 그래서 누구와 가시는지 모른 채 짠 하루에서는 한 번 여쭌다 */
function whom() {
  if (S.t.who || S.asked.includes('who') || S.edits.length || S.hushed.has('who')) return null;
  return { key: 'who', text: '누구와 가시는지 알려 주세요.', does: [does('who', '고르기', () => scene.edit('who')), hush('who')] };
}
/* 머리의 「내 취향」에 지금까지 고르신 답의 수를 붙인다 */
const mini = $('#mini');
function tally() {
  const { t } = S, picked = [t.area, t.do, Object.keys(t.sub).length ? t.sub : t.food, t.avoid];
  const n = picked.reduce((sum, o) => sum + Object.keys(o).length, 0) + (t.mood !== null) + !!t.who;
  if (mini.dataset.n === String(n)) return;
  mini.dataset.n = n;
  mini.innerHTML = `내 취향${n ? `<b>${n}</b>` : ''}`;
  if (n) mini.setAttribute('aria-label', `내 취향, 고르신 답 ${W.count(n)} 가지`); else mini.removeAttribute('aria-label');
}
/* once는 한 번만 알릴 말. 다음에 무엇이든 하면 사라진다 */
export function notices(once) {
  tally();
  scene.sky();
  S.note = once ? { ...once, does: [hush(once.key)] } : null;
  show(S.note || PICK[S.scene]?.() || null);
}
/* 날씨가 오거나 다른 창에서 하루를 고쳤을 때처럼 손님이 누르지 않은 까닭으로 다시 볼 때. 한 번만 알릴 말은 그대로 둔다 */
export const recheck = () => { if (!S.note) notices(); };

function show(n) {
  if (!remark(n) || !S.tall) return;
  /* 휴대폰에서는 알림이 서는 만큼 사진과 모형이 비켜선다 */
  stand(S.tall);
  frame();
  if (S.scene === 'day' || S.scene === 'now') signs.arrange();
}
