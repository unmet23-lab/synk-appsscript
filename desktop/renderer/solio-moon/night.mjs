/* 오늘 한 말을 적는 차례. 글을 먼저 적고, 약속을 하나씩 잡고, 아침에 보낼 답장을 적는다.
   움직임을 기다리지 않는다. 화면(moon.mjs)은 여기서 받은 결과(seats)를 하나씩 보여 주기만 하므로, 도중에 닫아도 말한 것이 남는다.
   S는 화면과 함께 보는 상태다. before는 오늘 앞서 한 말, kept는 앞서 맡긴 답장, did는 이번 말로 한 일이다.
   did 한 줄: {id, was: 고치기 전의 약속(없던 것이면 null), made: 새로 만든 것인지, twin: 이미 있던 것인지, side: 메모만 더한 것인지, who, asked, moved, guess, want, hit, note, line: 메모에 더한 줄, anew: 옮기자는 옛 날에 약속이 없어 새로 잡았으면 그 옛 날, off: 없던 일이 되었다고 하신 약속(답장을 보내지 않는다)} */
import * as E from './read.mjs';

const minute = e => E.minuteOf(new Date(e.start)), join = (...t) => t.filter(Boolean).join(' ');

export function createNight(S, port) {
  let line = Promise.resolve(); const key = () => E.iso(S.today), said_ = () => S.diary.get(key()) ?? '';
  /* 적는 일은 한 줄로 선다. 닫을 때는 이 줄이 빌 때까지 기다린다 */
  const queue = f => { const r = line.then(f); line = r.catch(() => {}); return r; };
  /* 아침에 보낼 답장. 지워진 약속의 것은 빼고, 이미 맡긴 답장에 이번에 들은 말을 보탠다 */
  function letters() {
    const gone = new Set(S.did.filter(d => d.off).map(d => d.id)), mine = S.did.filter(d => d.who && !d.side).map(d => { const k = S.kept.find(x => x.id === d.id), note = join(k?.note, d.note).slice(0, 300); return d.twin && k ? { ...k, note, ...(d.asked !== null && { asked: d.asked, guess: false }) } : { id: d.id, who: d.who, asked: d.asked, moved: d.moved, guess: d.guess, note }; });
    return [...S.kept.filter(k => !mine.some(m => m.id === k.id)), ...mine].filter(k => !gone.has(k.id)).filter(k => S.blind || S.events.some(e => e.id === k.id)).slice(-20);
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
  /* 한 말을 고치면 그 말로 한 일을 거꾸로 되돌린다. 바꾼 것만 되돌리고, 이미 되돌린 것은 건너뛴다. 하나라도 못 되돌리면 멈춘다 */
  async function undo(did) {
    for (const d of did.slice().reverse()) {
      const e = port.events().find(x => x.id === d.id); if (!e) continue; let r = { ok: true };
      if (d.made) r = await port.drop(d.id); else if (d.line) r = e.notes.includes(d.line) ? await port.put({ id: d.id, notes: e.notes.split('\n').filter(l => l !== d.line).join('\n') }, { exact: true }) : r; else if (d.was && d.was.start !== e.start) r = await port.put({ id: d.id, start: d.was.start }, { exact: true });
      if (!r.ok && !/^(?:PAST|CONFLICT)$/.test(r.code)) return r;    // 옛 자리가 지났거나 찼으면 지금 자리에 둔다
    }
    return { ok: true };
  }
  /* 같은 약속을 두 번 만지면 처음 모습과 들은 말을 쥔 채 한 줄로 둔다 */
  function mark(d) { const i = S.did.findIndex(x => x.id === d.id && !x.side); if (i < 0) S.did.push(d); else { const o = S.did[i]; S.did[i] = { ...(d.twin ? { ...o, ...(d.asked !== null && { asked: d.asked, guess: false }) } : d), was: o.was, made: o.made, twin: o.twin && d.twin, off: d.off, who: d.who || o.who, note: join(o.note, d.note) }; } }
  const plain = { was: null, made: false, twin: false, side: false, who: '', asked: null, moved: false, guess: false, want: 0, hit: null, note: '', line: '', anew: null, off: false };

  async function note(p) {
    const d = S.did.findLast(x => !x.side && p.who && x.who === p.who), k = p.who || p.key, his = S.events.filter(x => k && E.has(x.title, k)).sort((a, b) => a.start - b.start), e = S.events.find(x => x.id === d?.id) ?? his.find(x => p.to && E.same(new Date(x.start), p.to)) ?? his[0], text = p.say.replace(/[.!?]$/, ''); if (!e) return { p };
    if (d) d.note = join(d.note, text); else if (S.kept.some(x => x.id === e.id)) mark({ ...plain, id: e.id, who: p.who, twin: true, note: text });
    /* 있던 메모는 한 글자도 자르지 않는다. 자리가 모자라면 그날의 말에만 남긴다 */
    const line_ = `${S.today.getMonth() + 1}월 ${S.today.getDate()}일 저녁: ${text}`; let r = null;
    for (let k = 0; k < 2 && r?.ok !== true; k++) { const now = port.events().find(x => x.id === e.id); if (!now) return { p }; if (now.notes.includes(text)) return { p, event: e }; const notes = [now.notes, line_].filter(Boolean).join('\n'); if (notes.length > 2000) return { p }; r = await port.put({ id: e.id, notes }, { exact: true }); if (!r.ok && r.code !== 'STALE') break; }
    if (!r.ok) return { p }; S.did.push({ ...plain, id: e.id, was: e, side: true, line: line_ }); S.events = port.events(); return { p, event: e };
  }
  async function seat(p) {
    const old = E.oldOf(p, S.events), twin = old ? null : E.twinOf(p, S.events), day = p.to ?? (old && new Date(old.start)); if (!day) return { p, code: 'LOST' };
    if (twin) { mark({ ...plain, id: twin.id, twin: true, who: p.who, asked: p.at, want: minute(twin) }); return { p, event: twin, twin: true }; }
    /* 시각을 말하지 않으셨으면 옮기는 약속은 제 시각을, 새 약속은 「오전에」 같은 말이나 흔한 시각을 쓴다 */
    const open_ = !!old && [...S.did, ...S.kept].some(x => x.id === old.id && x.guess);    // 앞서 앱이 고른 시각이면 날만 옮겨도 여전히 여쭐 시각이다
    const near = old && (p.about === null || Math.abs(minute(old) - p.about) <= 180) ? minute(old) : p.about, want = p.at ?? near ?? (p.who ? 840 : 600);
    const r = await port.put({ ...(old ? { id: old.id } : { title: p.title }), start: E.atOf(day, want) }); if (!r.ok) return { p, day, want, code: r.code }; S.events = port.events(); const e = r.event;
    mark({ ...plain, id: e.id, was: old, made: !old, anew: !old && p.move ? p.from : null, who: p.who, asked: p.at, moved: !!old && old.start !== e.start, guess: p.at === null && (open_ || !(old && minute(old) === minute(e))), want, hit: p.at !== null || old ? r.hit : null }); return { p, event: e, old, day, want };
  }
  /* 말한 것을 모두 적는다. redo는 고치는 중인 앞의 말이다. 글을 적지 못하면 아무것도 바꾸지 않는다 */
  async function settle(said, redo) {
    S.did = []; const r = await write(said); if (!r.ok) return { ...r, said, redo };
    S.blind = !(await port.list()).ok; S.events = port.events();
    if (redo) { const u = S.blind ? { ok: false, code: 'STORAGE' } : await undo(redo.did); S.events = port.events(); if (!u.ok) { S.did = redo.did; await write(redo.said); return { ...u, said, redo }; } }    // 앞의 약속을 못 치웠으면 새로 잡지 않는다
    const pieces = E.read(said, { today: S.today, names: E.namesOf(S.events) }), seats = []; for (const p of pieces) seats.push(p.kind === 'cal' ? await seat(p) : p.kind === 'note' ? await note(p) : { p });
    const kept = S.events.filter(e => !S.did.some(d => d.id === e.id && !d.side && (d.made || d.was))), off = pieces.map(p => E.leftOf(p, kept)).filter(Boolean), left = off[0] ?? null; for (const e of off) mark({ ...plain, id: e.id, twin: true, off: true });
    const done = { ok: true, pieces, seats, left, missed: seats.filter(s => s.code) };
    if (!S.did.some(d => (d.who && !d.side) || d.off)) return done; const w = await write(); return w.ok ? done : { ...done, ...w, late: true };
  }
  return { queue, write: said => queue(() => write(said)), settle: (said, redo) => queue(() => settle(said, redo)), letters, rest: () => line };
}
