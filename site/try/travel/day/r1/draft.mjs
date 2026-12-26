/* 고르던 자리를 적어 둔다. 새로 고치거나 탭이 닫혔다 열려도 하던 데서 이어 간다 */
import { S } from './stage.mjs';
import { trail } from './nav.mjs';
import { keep } from './mind.mjs';

/* 적는 꼴이 바뀌면 하나 올린다. 다른 판이 적은 자리는 이어 가지 않는다 */
const SHAPE = 2;
let timer = 0;
const STOP = ['id', 'role', 'arrive', 'leave', 'stay', 'go', 'wait', 'why', 'far', 'mine', 'late'];
/* 장면에서 있는 그대로 옮겨 적는 것 */
const SAME = ['scene', 'step', 'timed', 'q', 't', 'asked', 'on', 'mood', 'moved', 'before', 'changed', 'news', 'edits', 'saved', 'from', 'own', 'm'];
const only = (o, keys) => Object.fromEntries(keys.filter(k => o[k] !== undefined).map(k => [k, o[k]]));
const bare = s => only(s, STOP);
const pack = d => d && { stops: d.stops.map(bare), missing: d.missing };

function write() {
  clearTimeout(timer);
  timer = 0;
  if (!S.scene) return;
  const live = S.scene === 'day' || S.scene === 'now', { edit } = S, stops = live && !S.versus ? S.stops : S.rows[0]?.stops || S.stops;
  keep.draft = {
    v: SHAPE, ...only(S, SAME), stops: stops.map(bare), day: pack(S.day), past: S.past.map(p => ({ ...p, day: pack(p.day) })),
    edit: edit && { ...only(edit, ['q', 't', 'edits']), stops: edit.stops.map(bare) },
    hushed: [...S.hushed], missed: [...(S.missed || [])], goal: S.play?.b ?? S.goal,
    /* 종이와 열린 사진은 되살리지 않는다. 장면까지만 이어 간다 */
    trail: trail.filter(n => n !== 'sheet' && n !== 'open' && n !== 'versus'),
  };
}
export function store() { if (!timer) timer = setTimeout(write, 250); }
const flush = () => { if (timer) write(); };
export function draft() {
  const d = keep.draft;
  return d?.v === SHAPE && d.t && Array.isArray(d.stops) ? d : null;
}
addEventListener('pagehide', flush);
document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });
