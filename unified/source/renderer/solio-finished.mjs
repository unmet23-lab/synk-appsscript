// 솔리오 첫 화면 오른쪽의 「오늘 솔리오가 끝낸 일」(docs/디자인/솔리오_첫화면_20261201/README.md 「앱에 옮길 때」). DOM이 없다.
// 이 앱이 이미 읽는 자료에서 오늘 끝난 일만 고른다. 지어낸 숫자는 넣지 않고, 자료가 없으면 빈 목록이다(화면이 목록을 숨긴다).
//   사무실 판의 맡긴 일(끝난 때 updatedAt) · 원클릭 상태 파일(마지막 백업 확인 lastBackupAt, 되살리기 확인 proof) ·
//   구독 스냅숏(읽은 때 check.at, 다음 초기화 resetsAt) · 「한 번에 처리」에서 사람이 끝낸 일(이 PC의 기록 fin)
// 늦은 시각이 위다. 여섯을 넘으면 화면이 「끝낸 일 모두 보기」로 접는다(FINISHED_SHOWN).
import { solioTaskWords } from './solio-queue.mjs';
import { isSolioTask, COLLECT_NAME } from './solio-places.mjs';
import { classifyCodexTask } from './office-task-room.mjs';
import { bizplanLine } from './office-bizplan-model.mjs';
import { ossLine } from './office-oss-model.mjs';
import { SOLIO_BACKUP_NAME, backupBytes } from './solio-backup-model.mjs';
import { SOLIO_TODAY_NAMES, whenWords, josa } from './solio-today.mjs';
import { nameOf, limitGauge, readAhead } from './subscriptions-model.mjs';

export const FINISHED_SHOWN = 6;
/* 시계가 조금 어긋난 기록(다른 프로그램이 쓴 시각)도 오늘 것으로 받는 너비 */
const SKEW = 5 * 60e3;
const pad = n => String(n).padStart(2, '0');
const timeOf = v => { const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? (/^\d+$/.test(v.trim()) ? Number(v) : Date.parse(v)) : NaN; return Number.isFinite(n) ? n : null; };
const sameDay = (a, b) => { const x = new Date(a), y = new Date(b); return x.getFullYear() === y.getFullYear() && x.getMonth() === y.getMonth() && x.getDate() === y.getDate(); };
export const today = (at, now) => at != null && at <= now + SKEW && sameDay(at, now);
const firstLine = (s, n = 140) => { const t = String(s ?? '').split('\n').map(l => l.trim()).find(Boolean) || ''; return t.length > n ? t.slice(0, n - 1).trimEnd() + '…' : t; };
const eul = w => josa(w, ['을', '를']);
const sentence = s => { const t = String(s || '').trim(); return !t ? '' : /[.!?。]$/.test(t) ? t : t + '.'; };

/* 사무실의 맡긴 일 가운데 오늘 끝난 것(when을 주면 그 때에 드는 것). 사람이 붙여 넣어 끝낸 일과 옛 기록은 AI가 끝낸 일이 아니라 넣지 않는다.
   「알림함」(solio-inbox.mjs)은 어제까지 끝난 일을 같은 말로 쓰려고 when을 준다 */
export function officeDone(snap, now, when = today) {
  if (!snap || typeof snap !== 'object' || snap.ok === false || snap.available !== true) return [];
  const out = [];
  for (const t of Array.isArray(snap.tasking?.tasks) ? snap.tasking.tasks : []) {
    if (!t || typeof t !== 'object' || t.id == null || t.status !== 'completed') continue;
    const at = timeOf(t.updatedAt);
    if (!when(at, now)) continue;
    const key = 'task:' + t.id;
    // 솔리오가 정본으로 모은 일(메뉴 정리 2단계 3-8절). 정말 읽은 회차만 남기고, 누르면 모은 자료를 연다
    if (isSolioTask(t)) {
      const name = Object.hasOwn(COLLECT_NAME, t.feature) ? COLLECT_NAME[t.feature] : '';
      if (name && t.featureCounted === true) out.push({ key, at, where: '솔리오', say: `${eul(name)} 모았습니다.`, go: { room: 'collect' } });
      continue;
    }
    // 기능 일(사업계획서 · 조사관)은 그 방의 줄과 같은 첫 문장을 쓴다. 답이 비어 읽지 못하면 넣지 않는다
    if (t.feature === 'bizplan' || t.feature === 'oss') {
      let line = '';
      try { line = (t.feature === 'bizplan' ? bizplanLine(t, now) : ossLine(t))?.line || ''; } catch { line = ''; }
      if (line) out.push({ key, at, where: t.feature === 'bizplan' ? '사업계획서' : '조사관', say: sentence(line) });
      continue;
    }
    if (t.feature) continue;
    const cs = classifyCodexTask(t);
    if (cs.manualResult || cs.memberResult || cs.legacyViaTerminal) continue;
    const w = solioTaskWords(t);
    if (t.quoteSource && typeof t.quoteSource === 'object') {
      if (t.quoteOutcome === 'draft') out.push({ key, at, where: w.where, say: `${w.who}의 견적 문의에 보낼 답장 초안을 썼습니다.` });
      else if (t.quoteOutcome === 'held') out.push({ key, at, where: w.where, say: `${w.who}의 견적 문의를 읽고 보류했습니다.` });
      continue;
    }
    out.push({ key, at, where: w.where, say: `${eul(w.job)} 끝냈습니다.`, more: firstLine(t.answer) });
  }
  return out;
}

/* 원클릭(업무 백업) 상태 파일에서: 오늘 마지막으로 백업을 확인한 때와 지킨 폴더 수, 오늘 통과한 되살리기 확인 */
function backupDone(raw, now) {
  const s = raw && typeof raw === 'object' && raw.available === true ? raw.status : null;
  if (!s || typeof s !== 'object') return [];
  const out = [], last = timeOf(s.lastBackupAt), folders = Number.isSafeInteger(s.folders) && s.folders > 0 ? s.folders : 0, size = backupBytes(s.bytes);
  if (today(last, now)) out.push({ key: 'backup:last', at: last, where: SOLIO_BACKUP_NAME, say: folders ? `업무 폴더 ${folders}개의 백업을 확인했습니다.` : '업무 폴더의 백업을 확인했습니다.', more: size ? `마지막 백업의 원본은 모두 ${size}입니다.` : '' });
  const proof = s.proof && typeof s.proof === 'object' ? s.proof : null, pat = timeOf(proof?.at);
  if (proof?.result === 'passed' && today(pat, now)) out.push({ key: 'backup:proof', at: pat, where: SOLIO_BACKUP_NAME, say: '되살리기 확인을 통과했습니다.', more: '백업에서 파일을 되살려 원본과 맞춰 봤습니다.' });
  return out;
}

/* 구독 스냅숏에서: 오늘 남은 양을 읽은 때 한 줄. 다음 초기화가 있으면 펼친 줄에 적는다 */
function subsDone(snap, now) {
  if (!snap || typeof snap !== 'object' || snap.ok === false) return [];
  const at = timeOf(snap.check?.at);
  // 확인 때는 이 PC 본체가 적는다. 다른 프로그램 몫의 5분 여유(SKEW) 대신 계정 줄과 같은 readAhead로 미래 값을 거른다(0.6.5 검수 후속)
  if (!today(at, now) || readAhead(at, now)) return [];
  const rows = (Array.isArray(snap.rows) ? snap.rows : []).filter(r => r && r.source === 'auto' && r.state !== 'elsewhere');
  if (!rows.length) return [];
  let next = null;
  for (const r of rows) {
    let g = null;
    try { g = limitGauge(r, now); } catch { g = null; }
    const reset = g?.weekly?.resetsAt;
    if (Number.isFinite(reset) && reset > now && (!next || reset < next.at)) next = { at: reset, row: r };
  }
  const acct = next ? [SOLIO_TODAY_NAMES[next.row.service] || String(next.row.label || '').trim(), nameOf(next.row)].filter(Boolean).join(' ') + ' 계정' : '';
  return [{ key: 'subs:read', at, where: '구독', say: `구독 계정 ${rows.length}개의 남은 양을 읽었습니다.`, more: next ? `${acct}이 가장 먼저 ${whenWords(next.at, now, { withTime: true })}에 초기화됩니다.` : '' }];
}

/* 오늘에서 사람이 끝낸 일과 저절로 마친 매일 점검(컨트롤러가 이 PC에 적은 기록). 「알림함」은 officeDone처럼 지난 이레를 쓰려고 when을 준다 */
export function humanDone(fin, now, when = today) {
  return (Array.isArray(fin) ? fin : []).filter(f => f && typeof f.say === 'string' && f.say.trim() && when(timeOf(f.at), now))
    .map(f => ({ key: 'fin:' + f.key + ':' + f.at, at: timeOf(f.at), where: typeof f.where === 'string' ? (f.where === '사무실' ? 'AI 직원' : f.where) : '', say: f.say }));
}

/* 오늘 끝낸 일 모두. 늦은 시각이 위이고, 같은 때면 열쇠 차례다. 줄마다 「09:40」 꼴의 시각을 붙인다 */
export function solioFinished({ office = null, backup = null, subs = null, fin = [] } = {}, now = Date.now()) {
  const list = [...humanDone(fin, now), ...officeDone(office, now), ...backupDone(backup, now), ...subsDone(subs, now)];
  const seen = new Set();
  return list.filter(x => (seen.has(x.key) ? false : seen.add(x.key)))
    .sort((a, b) => b.at - a.at || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
    .map(x => { const d = new Date(x.at); return { key: x.key, at: x.at, time: pad(d.getHours()) + ':' + pad(d.getMinutes()), where: x.where || '', say: x.say, more: x.more || '' }; });
}
