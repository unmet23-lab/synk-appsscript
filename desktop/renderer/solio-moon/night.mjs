/* 오늘 한 말을 적는 차례. 글을 먼저 적고, 약속을 하나씩 잡고, 아침에 보낼 답장을 적는다.
   움직임을 기다리지 않는다. 화면(moon.mjs)은 여기서 받은 결과(seats)를 하나씩 보여 주기만 하므로, 도중에 닫아도 말한 것이 남는다.
   S는 화면과 함께 보는 상태다. before는 오늘 앞서 한 말, kept는 앞서 맡긴 답장, did는 이번 말로 한 일이다.
   did 한 줄: {id, was: 고치기 전의 약속(없던 것이면 null), made: 새로 만든 것인지, twin: 이미 있던 것인지, side: 메모만 더한 것인지, who, asked, moved, guess, want, hit, note} */
import * as E from './read.mjs';

const minute = e => E.minuteOf(new Date(e.start)), join = (...t) => t.filter(Boolean).join(' ');

export function createNight(S, port) {
  let line = Promise.resolve(); const key = () => E.iso(S.today), said_ = () => S.diary.get(key()) ?? '';
  /* 적는 일은 한 줄로 선다. 닫을 때는 이 줄이 빌 때까지 기다린다 */
  const queue = f => { const r = line.then(f); line = r.catch(() => {}); return r; };
  /* 아침에 보낼 답장. 지워진 약속의 것은 빼고, 이미 맡긴 답장에 이번에 들은 말을 보탠다 */
  function letters() {
    const mine = S.did.filter(d => d.who && !d.side).map(d => { const k = S.kept.find(x => x.id === d.id), note = join(k?.note, d.note).slice(0, 300); return d.twin && k ? { ...k, note } : { id: d.id, who: d.who, asked: d.asked, moved: d.moved, guess: d.guess, note }; });
    return [...S.kept.filter(k => !mine.some(m => m.id === k.id)), ...mine].filter(k => S.blind || S.events.some(e => e.id === k.id)).slice(-20);
  }
  /* 그날의 말과 답장을 적는다. said를 주지 않으면 답장만 새로 적는다. 달을 켠 채 새벽 네 시를 넘겼으면 새 날에 적는다 */
  async function write(said = null) {
    const say = () => (said === null ? said_() : join(S.before, said)); if (said === null && !say()) return { ok: true };
    let r = await port.write({ day: key(), say: say(), letters: letters() });
    if (r.code === 'STALE') {
      if (said === null) return { ok: true }; const o = await port.open(); if (!o.ok) return o;
      Object.assign(S, { today: E.from(o.today), diary: new Map(o.days), kept: o.tonight ?? [], rolled: true }); S.before = said_(); r = await port.write({ day: key(), say: say(), letters: letters() });
    }
    if (r.ok) S.diary.set(key(), say()); return r;
  }
  /* 한 말을 고치면 그 말로 한 일을 거꾸로 되돌린다 */
  async function undo(did) { for (const d of did.slice().reverse()) if (d.made) await port.drop(d.id); else if (d.was) await port.put(d.was, { exact: true }); }
  /* 같은 약속을 두 번 만지면 처음 모습과 들은 말을 쥔 채 한 줄로 둔다 */
  function mark(d) { const i = S.did.findIndex(x => x.id === d.id && !x.side); if (i < 0) S.did.push(d); else { const o = S.did[i]; S.did[i] = { ...d, was: o.was, made: o.made, twin: o.twin && d.twin, who: d.who || o.who, note: join(o.note, d.note) }; } }
  const plain = { was: null, made: false, twin: false, side: false, who: '', asked: null, moved: false, guess: false, want: 0, hit: null, note: '' };

  async function note(p) {
    const d = S.did.findLast(x => !x.side && p.who && x.who === p.who), k = p.who || p.key, e = S.events.find(x => x.id === d?.id) ?? S.events.filter(x => k && x.title.includes(k)).sort((a, b) => a.start - b.start)[0], text = p.say.replace(/[.!?]$/, ''); if (!e) return { p };
    if (d) d.note = join(d.note, text); else if (S.kept.some(x => x.id === e.id)) mark({ ...plain, id: e.id, who: p.who, twin: true, note: text });
    if (e.notes.includes(text)) return { p, event: e }; const r = await port.put({ ...e, notes: [e.notes, `${S.today.getMonth() + 1}월 ${S.today.getDate()}일 저녁: ${text}`].filter(Boolean).join('\n').slice(-1900) }, { exact: true });
    if (r.ok) { S.did.push({ ...plain, id: e.id, was: e, side: true }); S.events = port.events(); } return { p, event: e };
  }
  async function seat(p) {
    const old = E.oldOf(p, S.events), twin = old ? null : E.twinOf(p, S.events), day = p.to ?? (old && new Date(old.start)); if (!day) return { p, code: 'LOST' };
    if (twin) { mark({ ...plain, id: twin.id, twin: true, who: p.who, asked: p.at, want: minute(twin) }); return { p, event: twin, twin: true }; }
    /* 시각을 말하지 않으셨으면 옮기는 약속은 제 시각을, 새 약속은 「오전에」 같은 말이나 흔한 시각을 쓴다 */
    const near = old && (p.about === null || Math.abs(minute(old) - p.about) <= 180) ? minute(old) : p.about, want = p.at ?? near ?? (p.who ? 840 : 600);
    const r = await port.put({ ...(old ?? { title: p.title }), start: E.atOf(day, want) }); if (!r.ok) return { p, day, want, code: r.code }; S.events = port.events(); const e = r.event;
    mark({ ...plain, id: e.id, was: old, made: !old, who: p.who, asked: p.at, moved: !!old && old.start !== e.start, guess: p.at === null && !(old && minute(old) === minute(e)), want, hit: p.at !== null || old ? r.hit : null }); return { p, event: e, old, day, want };
  }
  /* 말한 것을 모두 적는다. redo는 고치는 중인 앞의 말이다. 글을 적지 못하면 아무것도 바꾸지 않는다 */
  async function settle(said, redo) {
    S.did = []; const r = await write(said); if (!r.ok) return { ...r, said, redo };
    if (redo) await undo(redo.did); S.blind = !(await port.list()).ok; S.events = port.events();
    const pieces = E.read(said, { today: S.today, names: E.namesOf(S.events) }), seats = []; for (const p of pieces) seats.push(p.kind === 'cal' ? await seat(p) : p.kind === 'note' ? await note(p) : { p });
    const left = pieces.map(p => E.leftOf(p, S.events.filter(e => !S.did.some(d => d.id === e.id && !d.side)))).find(Boolean) ?? null, done = { ok: true, pieces, seats, left, missed: seats.filter(s => s.code) };
    if (!S.did.some(d => d.who && !d.side)) return done; const w = await write(); return w.ok ? done : { ...done, ...w, late: true };
  }
  return { queue, write: said => queue(() => write(said)), settle: (said, redo) => queue(() => settle(said, redo)), letters, rest: () => line };
}
