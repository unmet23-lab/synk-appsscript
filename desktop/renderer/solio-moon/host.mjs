/* 저녁달이 앱에 닿는 창구. 하루 기록과 받아쓰기는 solioMoon, 약속은 치프의 일정(solioChief.agenda)에 적는다.
   화면(moon.mjs)이 아는 바깥은 여기서 내는 port 하나뿐이라, 가짜 port로도 똑같이 돈다 */
import { openMic } from './mic.mjs';
import { atOf, freeOn, minuteOf, namesOf } from './read.mjs';
import { heard } from './heard.mjs';

export function createMoonPort({ moon, chief, copy, changed = () => {}, mic = openMic, now = Date.now }) {
  let snap = null, over = false; const no = code => ({ ok: false, code });
  const call = (f, ...a) => (over ? Promise.resolve(no('AUTH_CHANGED')) : Promise.resolve().then(() => f(...a))).then(r => r ?? no('FAIL'), () => no('FAIL'));
  const ask = (action, v = {}) => call(chief.agenda, { action, compartment: 'company', ...(action === 'list' ? {} : { session: snap?.session, revision: snap?.revision }), ...v }).then(r => { if (r.ok) snap = r; return r; });
  /* 다른 화면이 그새 일정을 고쳤으면 한 번 새로 읽고 다시 한다 */
  const act = async (action, make) => { if (!snap) { const r = await ask('list'); if (!r.ok) return r; } const go = () => { const v = make(); return v ? ask(action, v) : no('STALE'); }, r = await go(); if (r.ok || r.code !== 'STALE') return r; const l = await ask('list'); return l.ok ? go() : l; };
  const slim = e => ({ id: e.id, title: e.title, start: e.start, minutes: e.minutes, before: e.before, after: e.after, notes: e.notes });
  const events = () => (snap?.events ?? []).filter(e => !e.cancelled && e.start > now()).map(slim);
  return {
    async open() {
      const [day, list] = await Promise.all([call(moon.open), ask('list')]); if (!day.ok) return day;
      return { ok: true, today: day.today, days: day.days, letters: day.letters, tonight: day.tonight, mic: day.mic === true, events: events(), agenda: list.ok };
    },
    events, list: () => ask('list'),
    /* 계정이 바뀌어 닫힐 때. 적다 만 것이 다음 분의 일정에 들어가지 않게 창구를 닫는다 */
    stop() { over = true; },
    write: v => call(moon.write, v),
    answered: v => call(moon.answered, v),
    /* 약속을 적는다. 그 시각이 비어 있지 않으면 같은 날의 가까운 빈 시각에 앉히고, 무엇에 걸렸는지(hit) 알려 준다. 개인 일정이나 구글 일정에 걸렸으면 이름을 모르므로 「다른 일정」이다. exact면 그 시각에만 앉힌다.
       있던 약속은 부른 쪽이 바꾼 칸만 가장 새 약속에 얹는다. 다른 창이 같은 칸을 그새 고쳤으면 덮지 않고 멈춘다(STALE) */
    async put({ id, ...v }, { exact = false } = {}) {
      const find = () => { const e = snap?.events.find(x => x.id === id && !x.cancelled); return e ? slim(e) : null; }, was = id ? find() : { minutes: 60, before: 0, after: 0, notes: '' }; if (!was) return no('STALE');
      const mine = Object.entries(v).filter(([k, x]) => x !== undefined && x !== was[k]), start = v.start ?? was.start, moves = start !== was.start, d = new Date(start), want = minuteOf(d), { minutes } = { ...was, ...v }; if (start <= now()) return no('PAST');
      const with_ = at => () => { const e = id ? find() : was; return !e || mine.some(([k]) => e[k] !== was[k]) ? null : { ...e, ...Object.fromEntries(mine), ...(id && { id }), start: moves ? at : e.start }; };
      const hit = events().find(e => e.id !== id && start < e.start + (e.minutes + e.after) * 6e4 && e.start - e.before * 6e4 < start + minutes * 6e4) ?? null;
      const tries = [want, ...(exact ? [] : freeOn(events(), d, want, minutes, id))].filter(m => atOf(d, m) > now()).slice(0, exact ? 1 : 25);
      for (const m of tries) {
        const at = atOf(d, m), see = await act('preview', with_(at)); if (!see.ok) return see; if (see.preview.conflict) continue;
        const r = await act('save', with_(at)); if (r.code === 'CONFLICT') continue; if (!r.ok) return r; changed(); return { ok: true, event: slim(r.events.find(e => e.id === r.id)), hit: m === want ? null : hit ?? { title: '다른 일정' } };
      }
      return { ...no('CONFLICT'), hit };
    },
    async drop(id) { const r = await act('cancel', () => ({ id })); if (r.ok) changed(); return r; },
    async back(id) { const r = await act('restore', () => ({ id })); if (r.ok) changed(); return r; },
    copy: text => call(async () => ((await copy(text)) === true ? { ok: true } : no('FAIL'))),
    /* 달을 건드린 바로 그때만 마이크가 열린다 */
    async listen() { const r = await call(moon.arm); if (!r.ok) return r; try { return { ok: true, ear: await mic() }; } catch (e) { return no(e?.name === 'NotFoundError' ? 'MIC_NONE' : 'MIC_OFF'); } },
    async hear(pcm) { const r = await call(moon.hear, { pcm }); return r.ok ? { ...r, text: heard(r.text, namesOf(events())) } : r; },
    ear: () => call(moon.ear), hush: () => { void call(moon.hush); },
  };
}
