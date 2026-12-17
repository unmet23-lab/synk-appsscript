// 솔리오 「알림함」의 장면과 기록(docs/디자인/솔리오_알림함_20261202/README.md). DOM이 없다.
// 정의: 「오른쪽 위에 조용히 두고 누르면 크게 본다」(docs/디자인/솔리오_추가기능_20261130/README.md 기본 기능 1).
// 앱이 이미 읽는 자료(구독 스냅숏, 사업계획서 원클릭 판, 원클릭 장면, 사무실 판, 앱 판)에서 일어난 일만 고른다. 새로 묻거나 보내지 않는다.
//   할 일(사람이 해야 하는 것)은 오늘의 목록이 맡고, 여기에는 일어난 것을 지난 말로 적는다. 그 줄이 서 있는 알림은 그 줄로 가고 새 알림으로 세지 않는다.
//   잘 끝난 일도 끝난 그날 바로 여기에 선다(2026-12-15 한 목록. 첫 화면 오른쪽의 「오늘 솔리오가 끝낸 일」이 빠져 그날 볼 곳이 여기뿐이다).
//   맡긴 일은 새 알림이고, 사람이 오늘에서 직접 끝낸 일과 매일 점검은 이미 아는 일이라 처음부터 읽은 줄이다(mine).
// 때가 자료에 있는 일(맡긴 일, 심사, 되살리기 확인)은 저장하지 않고 매번 다시 센다. 때가 없는 상태(한도, 로그인, 심사 실패)는 처음 본 때를 이 PC에 계정마다 한 줄 적는다.
import { officeDone, humanDone } from './solio-finished.mjs';
import { isSolioTask } from './solio-places.mjs';
import { solioTaskItem, solioTaskWords } from './solio-queue.mjs';
import { classifyCodexTask } from './office-task-room.mjs';
import { officeSessions } from './office-model.mjs';
import { bizplanLine, bizplanOneClick } from './office-bizplan-model.mjs';
import { ossLine } from './office-oss-model.mjs';
import { noticeText } from './solio-bizplan-room.mjs';
import { SOLIO_BACKUP_NAME, solioBackupView, backupAttentionOnlyUpdate } from './solio-backup-model.mjs';
import { SOLIO_TODAY_NAMES, whenWords, josa, joinNames } from './solio-today.mjs';
import { nameOf, accountState, gaugeLevel, serviceGroups } from './subscriptions-model.mjs';

/* 이 PC의 기록. 계정마다 둔다 */
export const INBOX_KEY = 'synk.solio.inbox.';
const HOUR = 3600e3, DAY = 24 * HOUR;
/* 알림을 보이는 기간, 많아야 몇 줄, 처음에 보이는 줄 */
export const INBOX_KEEP_MS = 7 * DAY;
export const INBOX_MAX = 60;
export const INBOX_SHOWN = 20;
/* 같은 상태가 이 안에 끊겼다 이어지면 같은 일로 본다(읽기가 한 번 실패한 것 따위로 줄을 또 적지 않는다) */
const EPISODE_GAP = 6 * HOUR;
/* 상태가 이어지는 동안 기록을 다시 쓰는 간격. 장면은 1분마다 다시 그리므로 매번 쓰지 않는다 */
const TOUCH_MS = 10 * 60e3;
const SKEW = 5 * 60e3;
/* 끝난 상태의 둘째 글. 상태마다 다르면 endSay로 준다 */
const END_SAY = '지금은 해결됐습니다.';
const VERSION = /^\d+\.\d+\.\d+/;

const num = v => (v != null && v !== '' && Number.isFinite(Number(v)) ? Number(v) : null);
const timeOf = v => { const n = num(v); if (n != null) return n; const p = typeof v === 'string' ? Date.parse(v) : NaN; return Number.isFinite(p) ? p : null; };
const str = v => (typeof v === 'string' ? v : '');
// 12-14 이전에 이 PC에 남은 기록의 옛 자리 이름(사무실)도 새 이름으로 보인다
const placeWord = w => (w === '사무실' ? 'AI 직원' : w);
const sentence = s => { const t = str(s).trim(); return !t ? '' : /[.!?。]$/.test(t) ? t : t + '.'; };
const eul = w => josa(w, ['을', '를']), ga = w => josa(w, ['이', '가']);
/* 판 숫자 뒤의 조사. 끝 숫자를 읽은 소리로 고른다(영 · 삼 · 육은 「으로」, 받침 있는 숫자는 「이」) */
const euro = v => v + (/[036]$/.test(String(v)) ? '으로' : '로');
const pad = n => String(n).padStart(2, '0');
const dayStart = t => { const d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); };
/* 알림을 보이는 기간에 든 때인가 */
const keep = (at, now) => at != null && at <= now + SKEW && now - at < INBOX_KEEP_MS;

/* ── 자료에서 일어난 일 고르기 ──
   timed: 때가 자료에 있는 일 { key, at, where, say, more, go, todo }
   states: 때가 없는 상태 { key, src, where, say, more, until, untilSay, endSay, go, todo, replaces, gap }. 처음 본 때가 그 일의 때다
   todo: 그 일의 할 일 카드 열쇠(solio-queue.mjs). 카드가 줄에 서 있을 때만 쓴다
   go: 누르면 갈 방 { room, task }
   loaded: 그 자료를 지금 제대로 읽었는가. 못 읽은 동안은 상태가 끝난 것으로 보지 않는다
   unsure: 자료는 읽었지만 아직 모르는 상태의 열쇠. 이것도 끝난 것으로 보지 않는다
   names: 지금 목록에 있는 구독의 번호와 서비스. 여기에 없는 계정의 줄은 지운다(지운 계정의 일이다) */
function subsFacts(snap, now) {
  const states = [];
  if (!snap || typeof snap !== 'object' || snap.ok === false || !Array.isArray(snap.rows)) return { states, loaded: false, unsure: [], names: [] };
  const autos = snap.rows.filter(r => r && r.source === 'auto'), rows = autos.filter(r => r.state !== 'elsewhere'), checkAt = snap.check?.at || null;
  const go = { room: 'subs' }, where = '구독';
  const svcOf = r => SOLIO_TODAY_NAMES[r.service] || str(r.label).trim() || '구독';
  const acctOf = r => [svcOf(r), nameOf(r)].filter(Boolean).join(' ') + ' 계정';
  // 지금 확인하지 못한 계정(로그인이 풀렸거나 못 읽었거나 아직 읽지 않음, 이 PC에 로그인되어 있지 않음)의 상태는 끝난 것으로 보지 않는다
  const unsure = [], doubt = id => unsure.push(...['login:', 'read:', 'out:', 'low:', 'credit:'].map(k => k + id));
  // 쓸 수 있는 계정이 하나라도 확인된 서비스. 이것이 있어야 「모두 막혔습니다」가 끝난 것이다
  const free = new Set();
  for (const r of autos) if (r.state === 'elsewhere') doubt(r.id);
  for (const r of rows) {
    // 계정의 지금 상태는 구독 방과 같은 셈(accountState)을 따른다. 이번에 읽지 못해 열두 시간이 넘은 값은 「못 읽음」이다(카본 A1)
    const acct = acctOf(r), base = { src: 'subs', where, go }, a = accountState(r, now, checkAt);
    if (['login', 'error', 'unknown'].includes(a.state) || r.state === 'unknown') doubt(r.id);
    else if (['ok', 'low'].includes(a.state)) free.add(r.service);
    if (a.state === 'login') { states.push({ ...base, key: 'login:' + r.id, todo: 'login:' + r.id, say: `${acct}의 로그인이 풀렸습니다.` }); continue; }
    if (a.state === 'error') { states.push({ ...base, key: 'read:' + r.id, todo: 'read:' + r.id, say: `${acct}의 남은 양을 읽지 못했습니다.` }); continue; }
    if (r.kind === 'credit') { if (a.state === 'low') states.push({ ...base, key: 'credit:' + r.id, say: `${acct}의 크레딧이 거의 남지 않았습니다.`, endSay: '지금은 다시 채워졌습니다.' }); continue; }
    // 주간 한도만 본다. accountState의 left는 5시간 한도와 주간 한도 가운데 덜 남은 쪽이라, 그대로 쓰면 5시간 한도를 이번 주 한도라고 말한다(설계 검토 4)
    const w = a.g?.weekly || null, level = w && !w.guess ? gaugeLevel(w) : null;
    if (level === 'out') states.push({ ...base, key: 'out:' + r.id, replaces: 'low:' + r.id, say: `${acct}의 이번 주 한도를 다 썼습니다.`, until: num(w.resetsAt), untilSay: '다시 열립니다.', endSay: '주간 한도는 다시 열렸습니다.' });
    else if (level === 'low') states.push({ ...base, key: 'low:' + r.id, say: `${acct}의 이번 주 한도가 ${w.left}% 남았습니다.`, until: num(w.resetsAt), untilSay: '초기화됩니다.', endSay: '' });
  }
  // 5시간 한도는 그 서비스의 계정이 모두 막혔을 때만 알린다. 한 계정이 막힌 것은 하루에 몇 번도 있는 일이다
  for (const g of serviceGroups(rows, now, checkAt)) {
    const list = g.accounts.filter(a => !a.away);
    if (g.kind !== 'weekly' || !g.service || !list.length || g.out.length !== list.length || !g.out.some(a => a.focus === 'session')) continue;
    const first = g.out[0], svc = SOLIO_TODAY_NAMES[g.service] || g.label;
    states.push({ key: 'stuck:' + g.service, src: 'subs', where, go, gap: HOUR,
      say: list.length === 1 ? `${acctOf(first.row)}의 5시간 한도를 다 썼습니다.` : `${svc} 계정이 모두 막혔습니다.`,
      until: num(first.unblock), untilSay: list.length === 1 ? '다시 열립니다.' : `${ga(acctOf(first.row))} 먼저 다시 열립니다.`, endSay: '지금은 다시 쓸 수 있습니다.' });
  }
  const services = [...new Set(autos.map(r => r.service))];
  unsure.push(...services.filter(s => !free.has(s)).map(s => 'stuck:' + s));
  return { states, loaded: autos.length > 0 || checkAt != null, unsure, names: [...autos.map(r => String(r.id)), ...services] };
}

function bizplanFacts(snap) {
  const timed = [], states = [];
  if (!snap || typeof snap !== 'object' || snap.ok === false) return { timed, states, loaded: false };
  const where = '사업계획서', go = { room: 'bizplan' }, view = snap.view && typeof snap.view === 'object' ? snap.view : null, read = view?.read;
  if (!snap.busy && read && ['ok', 'partial'].includes(read.status) && str(read.id) && num(read.at) != null) {
    // 심사위원이 하나라도 답했을 때만 끝난 것이다(표시 수가 있다). 아무도 답하지 않았으면 아래의 실패가 말한다
    let one = null;
    try { one = bizplanOneClick(view); } catch { one = null; }
    const head = (one?.head || []).join(' '), name = str(read.plan?.name).trim();
    if (one?.tally?.length) timed.push({ key: 'biz:' + read.id, at: num(view.scores?.at) ?? num(read.at), where, say: `${name ? `「${name}」` : '사업계획서'} 심사가 끝났습니다.`, more: head, go });
  }
  // 심사를 시작한 뒤의 실패만 알린다. 그런 알림에는 무료를 썼는지(counted)가 실린다.
  // 파일을 받지 못한 까닭(PLAN_LOCKED 따위)과 손님이 멈춘 것은 그 자리에서 보므로 넣지 않는다(설계 검토 5)
  const n = snap.notice;
  if (!snap.busy && n && typeof n === 'object' && typeof n.counted === 'boolean' && str(n.code) && n.code !== 'CANCELLED') {
    let more = '';
    try { more = str(noticeText(n, snap.free || null)); } catch { more = ''; }
    states.push({ key: 'bizfail:' + n.code, src: 'bizplan', where, say: '사업계획서 심사를 마치지 못했습니다.', more, go, gap: 0, endSay: more });
  }
  return { timed, states, loaded: true };
}

function backupFacts(scene, raw, now) {
  const timed = [], states = [];
  if (!raw || typeof raw !== 'object' || raw.available !== true || scene?.visible !== true) return { timed, states, loaded: false };
  const where = SOLIO_BACKUP_NAME, go = { room: 'backup' };
  // 방 안에 화면을 열어 두었으면 그 길 대신 방 밖의 상태 장면으로 센다(solio-queue.mjs backupItems와 같다)
  let s = scene;
  if (scene.door && raw.room?.open === true) { try { s = solioBackupView({ ...raw, room: null }, now); } catch { s = scene; } }
  const proof = raw.status?.proof, pat = timeOf(proof?.at), proofBad = proof?.result === 'failed' && pat != null;
  if (proofBad) timed.push({ key: 'proof:' + pat, at: pat, where, say: '백업에서 파일을 되살려 보는 확인에 실패했습니다.', more: '', go, todo: 'backup:확인 필요' });
  const ver = str(raw.update?.available);
  const onlyUpd = backupAttentionOnlyUpdate(raw);
  // 손님이 스스로 멈추거나 끈 백업은 알림이 아니다. 할 일 카드에 그대로 선다
  if (raw.view === 'checking') states.push({ key: 'bk:checking', src: 'backup', where, say: '예정된 업무 백업의 소식이 2시간 넘게 없습니다.', go });
  else if (s.note === '백업 부품 없음') states.push({ key: 'bk:removed', src: 'backup', where, say: '백업 부품이 지워져 업무 백업이 멈췄습니다.', go, todo: 'backup:백업 부품 없음' });
  // 업데이트 알림(bk:update)이 실제로 나간 때만 update 전용 주의를 가린다. available이 비었으면 설정 → 업데이트로 가는 알림을 남긴다(v4 A5 · CA8 · Fable 설계 C)
  else if (s.note === '확인 필요' && !proofBad && !(onlyUpd && ver)) {
    states.push({ key: 'bk:look', src: 'backup', where, say: onlyUpd ? '솔리오 자동 백업 새 판을 확인할 수 있습니다.' : '업무 백업에 확인할 일이 생겼습니다.', go: onlyUpd ? { room: 'settings' } : go, todo: onlyUpd ? '' : 'backup:확인 필요' });
  }
  // 자동 백업 새 판은 설정 → 업데이트에서 솔리오와 함께 올린다(2026-12-07). 따로 할 일 카드로 보내지 않는다
  if (ver) states.push({ key: 'bk:update:' + ver, src: 'backup', where: 'SYNK', say: '솔리오 자동 백업 새 판(' + ver + ')이 나왔습니다.', go: { room: 'settings' }, todo: '', endSay: '' });
  return { timed, states, loaded: raw.ok !== false };
}

function officeFacts(snap, now) {
  const timed = [], states = [];
  if (!snap || typeof snap !== 'object' || snap.ok === false || snap.available !== true) return { timed, states, loaded: false };
  // 지금 느낌표가 붙는 새 소식(직원이 2분 넘게 한 일을 끝냄). 훅 소식이 있을 때만 생긴다
  const departments = (Array.isArray(snap.departments) ? snap.departments : []).filter(d => d && typeof d.id === 'string');
  let sessions = [];
  try { sessions = officeSessions(snap.state, now, { departments, assignments: snap.assignments && typeof snap.assignments === 'object' ? snap.assignments : {} }); } catch { sessions = []; }
  for (const v of sessions) {
    if (v.status !== 'done' || !v.alert) continue;
    const who = v.departmentName || (v.folder ? v.folder + ' 폴더' : '부서 없는 일');
    states.push({ key: 'news:' + v.id, src: 'office', where: 'AI 직원', say: `${ga(who)} 일을 하나 끝냈습니다.`, go: { room: 'office' }, todo: 'done:' + v.id, endSay: '' });
  }
  for (const t of Array.isArray(snap.tasking?.tasks) ? snap.tasking.tasks : []) {
    if (!t || typeof t !== 'object' || t.id == null || !['failed', 'interrupted'].includes(t.status)) continue;
    // 솔리오 자리의 실패는 수집기가 정한 때에 스스로 다시 하고 모은 자료의 줄이 말한다. 알림함에 시도마다 쌓지 않는다(메뉴 정리 2단계 3-8절)
    if (isSolioTask(t)) continue;
    const reason = str(t.reason).trim(), at = timeOf(t.updatedAt);
    // 손님이 취소한 일과 고르기를 기다리는 일(할 일이다)은 실패가 아니다
    if (['CANCELLED', 'MAIL_CHOOSE', 'MAIL_REVIEW'].includes(reason) || !keep(at, now)) continue;
    const go = { room: 'office', task: String(t.id) }, key = 'fail:' + t.id + ':' + at;
    if (t.feature === 'bizplan' || t.feature === 'oss') {
      // 기능 일이 멈춘 것은 손님이 멈춘 것이다. 실패한 것만 그 방의 줄과 같은 문장으로 적는다
      if (t.status !== 'failed') continue;
      let line = '';
      try { line = (t.feature === 'bizplan' ? bizplanLine(t, now) : ossLine(t))?.line || ''; } catch { line = ''; }
      if (line) timed.push({ key, at, where: t.feature === 'bizplan' ? '사업계획서' : '조사관', say: sentence(line), more: '', go: { room: 'office' } });
      continue;
    }
    if (t.feature) continue;
    const cs = classifyCodexTask(t);
    if (cs.manualResult || cs.memberResult || cs.legacyViaTerminal) continue;
    const w = solioTaskWords(t);
    timed.push({ key, at, where: w.where, say: w.who ? `${w.who}의 견적 답장 초안을 쓰지 못했습니다.` : `${eul(w.job)} 끝내지 못했습니다.`, more: '', go, todo: solioTaskItem(t, now)?.key || '' });
  }
  // 끝난 맡긴 일. 오늘 것도 여기에 선다
  for (const x of officeDone(snap, now, keep)) timed.push({ key: x.key, at: x.at, where: x.where || 'AI 직원', say: x.say, more: x.more || '', go: x.go || { room: 'office', task: x.key.startsWith('task:') ? x.key.slice(5) : '' } });
  return { timed, states, loaded: true };
}

/* 자료 모두에서 일어난 일. fin은 이 PC에 적은 사람이 끝낸 일의 기록(solio-queue.mjs), version은 지금 앱의 판(모르면 빈 글) */
export function inboxFacts({ subs = null, bizplan = null, backup = null, backupRaw = null, office = null, fin = [], version = '' } = {}, now = Date.now()) {
  const a = subsFacts(subs, now), b = bizplanFacts(bizplan), c = backupFacts(backup, backupRaw, now), d = officeFacts(office, now);
  const own = humanDone(fin, now, keep).map(x => ({ ...x, more: '', go: null, mine: true }));
  return { timed: [...b.timed, ...c.timed, ...d.timed, ...own].map(e => ({ ...e, at: Math.min(e.at, now) })), states: [...a.states, ...b.states, ...c.states, ...d.states],
    loaded: { subs: a.loaded, bizplan: b.loaded, backup: c.loaded, office: d.loaded }, unsure: a.unsure, names: a.names, version: VERSION.test(str(version)) ? version : '' };
}

/* ── 이 PC의 기록 ──
   base: 이 계정이 알림함을 처음 켠 때. 그보다 앞선 일은 읽은 것이다(첫날에 옛일을 새 알림으로 세지 않는다)
   log: 때가 없는 상태를 처음 본 줄. on: 지금 이어지는 상태 { [열쇠]: { id, seen } }. read: 읽은 줄. ver: 마지막으로 본 앱의 판 */
const map = v => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
export function inboxMemoRead(raw, now = Date.now()) {
  let v = null;
  try { v = typeof raw === 'string' ? JSON.parse(raw) : raw; } catch { v = null; }
  const ok = v && typeof v === 'object' && v.v === 1 && num(v.base) != null;
  if (!ok) return { v: 1, base: now, log: [], on: {}, read: {}, ver: '' };
  const log = (Array.isArray(v.log) ? v.log : []).filter(e => e && typeof e === 'object' && str(e.id) && str(e.key) && str(e.say).trim() && num(e.at) != null)
    .map(e => ({ id: e.id, key: e.key, src: str(e.src), at: Math.min(Number(e.at), now), where: placeWord(str(e.where)), say: e.say, more: str(e.more), until: num(e.until), untilSay: str(e.untilSay), end: num(e.end), go: e.go && typeof e.go === 'object' && str(e.go.room) ? { room: e.go.room } : null, todo: str(e.todo), endSay: typeof e.endSay === 'string' ? e.endSay : END_SAY }));
  const on = Object.fromEntries(Object.entries(map(v.on)).filter(([k, o]) => k && o && typeof o === 'object' && str(o.id) && num(o.seen) != null).map(([k, o]) => [k, { id: o.id, seen: Math.min(Number(o.seen), now) }]));
  const read = Object.fromEntries(Object.entries(map(v.read)).filter(([k, at]) => k && num(at) != null).map(([k, at]) => [k, Number(at)]));
  return prune({ v: 1, base: Math.min(Number(v.base), now), log, on, read, ver: VERSION.test(str(v.ver)) ? v.ver : '' }, now);
}
function prune(memo, now) {
  const log = memo.log.filter(e => now - e.at < INBOX_KEEP_MS || memo.on[e.key]?.id === e.id).slice(-INBOX_MAX);
  const on = Object.fromEntries(Object.entries(memo.on).filter(([, o]) => now - o.seen < 2 * INBOX_KEEP_MS));
  // 읽은 표시는 그 줄이 다시 설 수 있는 동안만 남긴다
  const ids = new Set(log.map(e => e.id));
  const read = Object.fromEntries(Object.entries(memo.read).filter(([k, at]) => ids.has(k) || now - at < 2 * INBOX_KEEP_MS));
  return { ...memo, log, on, read };
}

/* 지금 자료를 기록에 맞춘다. 바뀐 것이 있으면 새 기록을, 없으면 받은 기록을 그대로 돌려준다(저장은 부르는 쪽이 한다) */
export function inboxStep(memo, facts, now = Date.now()) {
  let log = memo.log, on = memo.on, ver = memo.ver, dirty = false;
  const edit = () => { if (!dirty) { log = [...log]; on = { ...on }; dirty = true; } };
  const held = new Set(facts.states.map(s => s.key));
  for (const s of facts.states) {
    const cur = on[s.key], at = cur ? log.findIndex(e => e.id === cur.id) : -1, ended = at >= 0 && log[at].end != null;
    // 이어지는 상태다. 끝난 것으로 적었다가 간격 안에 다시 서면 같은 일로 잇는다(gap이 0이면 잇지 않는다)
    if (cur && (!ended || now - log[at].end < (s.gap ?? EPISODE_GAP)) && (ended || now - cur.seen < 2 * INBOX_KEEP_MS)) {
      if (ended || now - cur.seen >= TOUCH_MS) { edit(); on[s.key] = { id: cur.id, seen: now }; if (ended) log[at] = { ...log[at], end: null }; }
      continue;
    }
    edit();
    // 「8% 남았습니다」 뒤에 「다 썼습니다」가 오면 앞 줄을 이 줄로 바꾼다. 이미 초기화 때가 지난 앞 주의 줄은 그대로 둔다
    if (s.replaces && on[s.replaces]) {
      const id = on[s.replaces].id, old = log.find(e => e.id === id);
      if (old && !(old.until != null && old.until <= now)) log = log.filter(e => e.id !== id);
      delete on[s.replaces];
    }
    const id = s.key + '@' + now;
    on[s.key] = { id, seen: now };
    log.push({ id, key: s.key, src: s.src, at: now, where: s.where, say: s.say, more: s.more || '', until: s.until ?? null, untilSay: s.untilSay || '', end: null, go: s.go || null, todo: s.todo || '', endSay: s.endSay ?? END_SAY });
  }
  // 목록에서 지운 구독의 줄은 함께 지운다. 「다시 쓸 수 있습니다」라고 말할 계정이 없다
  if (facts.loaded.subs) {
    const names = new Set(facts.names), gone = new Set(log.filter(e => e.src === 'subs' && !names.has(e.key.slice(e.key.indexOf(':') + 1))).map(e => e.key));
    if (gone.size) { edit(); log = log.filter(e => !gone.has(e.key)); for (const k of gone) delete on[k]; }
  }
  // 자료를 제대로 읽었는데 그 상태가 없으면 끝난 것이다. 끝난 때를 적는다. 못 읽은 동안은 끝난 것으로 보지 않는다
  for (const [key, o] of Object.entries(on)) {
    if (held.has(key)) continue;
    const at = log.findIndex(e => e.id === o.id);
    if (at < 0 || !facts.loaded[log[at].src] || log[at].end != null || facts.unsure.includes(key)) continue;
    edit();
    log[at] = { ...log[at], end: now };
  }
  // 앱의 판이 바뀌었으면 한 줄. 판을 모르면(아직 못 읽음) 적지 않고, 처음 본 판은 알림이 아니다
  if (facts.version && facts.version !== ver) {
    edit();
    if (ver) log.push({ id: 'ver:' + facts.version + '@' + now, key: 'ver:' + facts.version, src: 'app', at: now, where: 'SYNK', say: `SYNK가 새 판 ${euro(facts.version)} 바뀌었습니다.`, more: '', until: null, untilSay: '', end: null, go: { room: 'settings' }, todo: '', endSay: '' });
    ver = facts.version;
  }
  return dirty ? prune({ ...memo, log, on, ver }, now) : memo;
}

/* 줄 하나하나를 읽은 것으로 적는다. 이미 다 읽었으면 받은 기록을 그대로 돌려준다 */
export function inboxRead(memo, keys, now = Date.now()) {
  const fresh = [...new Set(keys)].filter(k => k && !memo.read[k]);
  if (!fresh.length) return memo;
  return prune({ ...memo, read: { ...memo.read, ...Object.fromEntries(fresh.map(k => [k, now])) } }, now);
}

/* ── 장면 ──
   queue: 지금 줄에 선 할 일 카드의 열쇠들, cards: 그 카드로 갈 수 있는가(처음 안내가 앞을 막고 서 있으면 거짓이고, 그 방으로 간다), rooms: 갈 수 있는 방들(subs · bizplan · backup · office · settings) */
const ROOM_LABEL = Object.freeze({ subs: '구독 보기', bizplan: 'AI 심사 보기', backup: SOLIO_BACKUP_NAME + ' 보기', office: 'AI 직원 보기', settings: '업데이트 보기', collect: '모은 자료 보기' });
const WEEK = ['일', '월', '화', '수', '목', '금', '토'];
function dayName(t, now) {
  const days = Math.round((dayStart(now) - dayStart(t)) / DAY), d = new Date(t);
  return days <= 0 ? '오늘' : days === 1 ? '어제' : `${d.getMonth() + 1}월 ${d.getDate()}일 ${WEEK[d.getDay()]}요일`;
}
/* 줄 둘째 글. 끝난 상태는 끝났다고 적고(endSay), 때가 걸린 한도는 그때까지만 「…에 다시 열립니다」다 */
function moreOf(e, now) {
  if (e.end != null) return e.endSay;
  return e.until == null ? e.more : e.until > now ? `${whenWords(e.until, now, { withTime: true })}에 ${e.untilSay}` : '';
}
/* 일어난 일을 줄로. 늦은 시각이 위다. 설정으로 가는 줄은 앱의 판이 바뀐 줄뿐이라 그 방의 「업데이트」 줄을 연다 */
export function inboxRows({ memo, facts, queue = [], cards = true, rooms = [] }, now = Date.now()) {
  const line = new Set(queue), can = new Set(rooms), seen = new Set();
  const logged = memo.log.map(e => ({ key: e.id, at: e.at, where: e.where, say: e.say, go: e.go, todo: e.end == null ? e.todo : '', more: moreOf(e, now) }));
  return [...logged, ...facts.timed].filter(e => now - e.at < INBOX_KEEP_MS && !seen.has(e.key) && seen.add(e.key))
    .sort((a, b) => b.at - a.at || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0)).slice(0, INBOX_MAX).map(e => {
      const card = !!e.todo && line.has(e.todo), room = e.go && can.has(e.go.room) ? e.go.room : '', d = new Date(e.at);
      // 카드가 서 있는 일은 머리의 할 일 수가 이미 센다. 새 알림으로 또 세지 않는다(설계 검토 6)
      const fresh = !card && e.mine !== true && e.at >= memo.base && !memo.read[e.key];
      return { key: e.key, at: e.at, time: pad(d.getHours()) + ':' + pad(d.getMinutes()), day: dayName(e.at, now), where: e.where, say: e.say, more: e.more || '', fresh, card,
        act: card && cards ? { label: '할 일 보기', todo: e.todo } : room ? { label: ROOM_LABEL[room], room, task: e.go.task || '' } : null };
    });
}
/* 알림함 장면. load: 자료마다 'ok' · 'checking' · 'failed' · 'none'(컨트롤러 todoLive와 같은 말), names: 자료의 이름 */
export function inboxScene({ rows, open = false, all = false, todo = 0, load = {}, names = {} }) {
  const fresh = rows.filter(r => r.fresh).length;
  if (!open) return { open: false, count: fresh };
  const failed = joinNames(Object.keys(names).filter(k => load[k] === 'failed').map(k => names[k])), checking = !failed && Object.values(load).includes('checking');
  // 새 알림은 접지 않는다. 닫을 때 보인 줄을 읽은 것으로 적으므로, 접힌 채 읽은 것이 되는 새 알림이 없어야 한다(최종 검수 F2)
  const shown = all ? rows : rows.slice(0, Math.max(INBOX_SHOWN, rows.findLastIndex(r => r.fresh) + 1)), groups = [];
  for (const r of shown) { const g = groups.at(-1); if (g && g.day === r.day) g.rows.push(r); else groups.push({ day: r.day, rows: [r] }); }
  // 할 일은 여기에 없다. 어디에 있는지 한 줄로 말한다. 수는 오늘 목록이 세는 그 수다
  const homeSay = todo ? `할 일 ${todo}개는 오늘에 있습니다.` : '';
  const say = fresh ? `새 알림이 ${fresh}개 있습니다.` : rows.length ? '새 알림은 없습니다.' : failed ? `${failed} 소식을 불러오지 못했습니다.` : checking ? '알림을 확인하고 있습니다.' : '아직 알림이 없습니다.';
  const then = rows.length ? homeSay || '지난 7일의 알림을 모았습니다.' : failed ? '다시 불러오면 알림을 이어서 보여 드립니다.' : checking ? ''
    : ['구독 한도나 사업계획서 심사처럼 알려 드릴 일이 생기면 여기에 남깁니다.', homeSay].filter(Boolean).join(' ');
  return { open: true, count: fresh, say, then, groups, total: rows.length, hidden: rows.length - shown.length, folded: !all,
    // 줄이 있는데 못 불러온 자료가 있으면 그 줄을 따로 말한다. 줄이 없으면 맨 위 문장이 이미 말했다
    fail: failed ? { say: rows.length ? `${failed} 소식을 불러오지 못했습니다.` : '', label: '다시 불러오기' } : null,
    busy: checking && rows.length ? '새 소식을 확인하고 있습니다.' : '' };
}
