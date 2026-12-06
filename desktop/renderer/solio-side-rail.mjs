/* 솔리오 첫 화면의 오른쪽 요약 레일(docs/디자인/솔리오_로비리디자인_20261206/설계.md 2절). DOM이 없다.
   레일은 세 구역이다: 1 오늘 솔리오가 끝낸 일(orb-face-view.mjs의 renderDone이 그대로 그린다), 2 지금 돌아가는 내 팀과 구독, 3 자주 쓰는 원클릭.
   이 모듈은 2와 3의 장면만 만든다. 자료는 컨트롤러(orb-face.mjs)가 이미 가진 사무실 장면과 구독 판에서만 읽고, 새로 묻지 않는다.
   화면 글에는 가운뎃점과 줄표를 쓰지 않는다 */
import { accountState, balance, nameOf } from './subscriptions-model.mjs';
import { SOLIO_TODAY_NAMES, josa } from './solio-today.mjs';

/* 자주 쓰는 원클릭 후보. 앞에서부터 이 계정이 열 수 있는 것만 셋까지 고른다. key는 컨트롤러의 room-go가 받는 방 이름이다 */
export const SIDE_QUICK = Object.freeze([
  Object.freeze({ key: 'bizplan', label: '사업계획서 심사', desc: '계획서를 놓으면 심사위원 둘이 읽습니다' }),
  Object.freeze({ key: 'backup', label: '업무 폴더 백업', desc: '정해 둔 폴더를 한 번에 챙깁니다' }),
  Object.freeze({ key: 'pc', label: 'PC 보안 진단', desc: '이 PC의 위험한 곳을 짚어 드립니다' }),
  Object.freeze({ key: 'export', label: '설정 내보내기', desc: '솔리오 없이도 이어 하게 꺼내 둡니다' }),
]);
export const SIDE_QUICK_MAX = 3;
/* 셋 아래의 「원클릭 전체 보기」: 13개 도구를 모은 원클릭 허브(solio-oneclick-hub.mjs)로 간다. key는 room-go가 받는 이름이다 */
export const SIDE_QUICK_ALL = Object.freeze({ key: 'oneclick', label: '원클릭 전체 보기' });
/* 남은 양이 이만큼 이하면 「주의할 계정」으로 말한다(subscriptions-model의 gaugeLevel 'low'와 같은 기준) */
const LOW_LEFT = 10;
const WORKING = new Set(['working', 'silent']);
/* 사무실에 맡긴 일 가운데 지금 돌고 있는 것(office-tasks.cjs가 BUSY로 보는 상태). 멈춘 일(paused)은 일하는 중으로 세지 않는다 */
const TASK_RUNNING = new Set(['queued', 'running', 'terminal']);

const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
const pct = n => Math.round(n) + '%';

/* 구독 판에서 연결한 구독 수와, 가장 여유 있는 계정과 주의할 계정 하나씩.
   남은 양은 구독 판(subscriptions-model.mjs accountState)의 판정을 그대로 따른다(GPT 검수 GC2):
   이 PC에서 바로 쓸 수 없는 계정(다른 로그인 elsewhere, 다시 로그인 needs-login, 읽기 실패 error)은 여유 계정도 주의 계정도 아니다.
   마지막으로 읽은 뒤 초기화 시각이 지나 「다시 찼을 것」으로만 보는 계정(projected)은 남은 %를 지어 말하지 않는다.
   크레딧 구독(Typecast 따위)은 남은 크레딧이 그 계정의 주의 기준(lowAt, 없으면 1) 이하면 주의 계정이다 */
export function sideSubs(snapshot, now = Date.now()) {
  const rows = Array.isArray(snapshot?.rows) ? snapshot.rows.filter(isObj) : [];
  if (!rows.length) return null;
  const sameService = new Map();
  for (const r of rows) sameService.set(r.service, (sameService.get(r.service) || 0) + 1);
  const named = r => {
    const svc = SOLIO_TODAY_NAMES[r.service] || String(r.label || '').trim() || '구독';
    if ((sameService.get(r.service) || 0) < 2) return svc;
    const who = String(nameOf(r) || '').trim();
    return who && who !== svc ? `${svc} ${who}` : svc;
  };
  const gauged = [], lowCredits = [];
  for (const r of rows) {
    // 본체가 이 PC에서 지금 쓸 수 없다고 한 계정은 거른다
    if (typeof r.state === 'string' && r.state && r.state !== 'ok') continue;
    let a = null;
    try { a = accountState(r, now); } catch { a = null; }
    if (!a || a.away || a.state === 'login' || a.state === 'error') continue;
    if (r.kind === 'credit') {
      if (a.state === 'low') { const b = balance(r); lowCredits.push({ name: named(r), credits: b && Number.isFinite(b.value) ? Math.max(0, b.value) : 0 }); }
      continue;
    }
    if (!Number.isFinite(a.left) || a.projected || a.g?.[a.focus]?.guess) continue;
    gauged.push({ name: named(r), left: Math.max(0, Math.min(100, a.left)) });
  }
  const byLeft = [...gauged].sort((a, b) => b.left - a.left);
  const best = byLeft[0] && byLeft[0].left > LOW_LEFT ? byLeft[0] : null;
  const low = byLeft.filter(x => x.left <= LOW_LEFT).sort((a, b) => a.left - b.left)[0] || lowCredits.sort((a, b) => a.credits - b.credits)[0] || null;
  return { count: rows.length, best, low };
}

/* 사무실 장면(office-room.mjs의 officeRoom)에서 일하는 직원 수와 승인을 기다리는 직원 수.
   tasks: 사무실에 맡긴 일(본체 판의 tasking.tasks). 맡긴 일이 돌고 있는데 그 세션이 아직 자리에 잡히지 않았어도 일하는 중으로 센다(GPT 검수 GC3) */
export function sideStaff(office, tasks = null) {
  if (!isObj(office) || office.visible !== true) return null;
  const staff = Array.isArray(office.seated) ? office.seated.filter(isObj) : [];
  const running = Array.isArray(tasks) ? tasks.filter(t => isObj(t) && TASK_RUNNING.has(t.status)).length : 0;
  const working = Math.max(staff.filter(v => WORKING.has(v.status)).length, running);
  return { total: Math.max(staff.length, working), working, asked: staff.filter(v => v.status === 'asked').length, alert: !!office.alert };
}

/* 팀 카드의 글. 사무실을 볼 계정이면 직원과 승인, 아니면 구독만 말한다. 말할 것이 없으면 null.
   subsOpenable: 이 계정이 구독 방을 열 수 있다. 사무실이 없는 일반 회원이 아직 구독을 하나도 잇지 않았어도 여기서 구독 방으로 간다(GPT 검수 GC1) */
export function sideTeam({ office = null, subs = null, now = Date.now(), subsOpenable = false, tasks = null } = {}) {
  const staff = sideStaff(office, tasks), s = sideSubs(subs, now);
  if (!staff && !s && subsOpenable) return { head: '연결한 AI 구독', lines: [{ key: 'subs', text: '연결한 AI 구독이 아직 없습니다', warn: false }], go: { key: 'subs', label: '구독 연결' }, office: false };
  if (!staff && !s) return null;
  const lines = [];
  let head;
  if (staff) {
    // 일하는 직원이 없어도 승인을 기다리는 직원이 있으면 「모두 쉬고 있다」고 하지 않는다(GPT 검수 GC3)
    head = staff.working > 0 ? `AI 직원 ${staff.working}명이 일하고 있습니다` : staff.asked > 0 ? `AI 직원 ${staff.asked}명이 승인을 기다리고 있습니다` : staff.total > 0 ? 'AI 직원이 모두 쉬고 있습니다' : '아직 일하는 AI 직원이 없습니다';
    lines.push({ key: 'ask', text: staff.asked > 0 ? `승인을 기다리는 일이 ${staff.asked}건 있습니다` : '승인을 기다리는 일은 없습니다', warn: staff.asked > 0 });
  } else head = '연결한 AI 구독';
  if (s) {
    lines.push({ key: 'subs', text: `AI 구독 ${s.count}개를 연결했습니다`, warn: false });
    if (s.low) lines.push({ key: 'low', text: Number.isFinite(s.low.left) ? `${josa(s.low.name, ['은', '는'])} ${pct(s.low.left)} 남아 주의가 필요합니다` : `${josa(s.low.name, ['은', '는'])} 크레딧이 ${s.low.credits.toLocaleString('ko-KR')} 남아 주의가 필요합니다`, warn: true });
    else if (s.best) lines.push({ key: 'best', text: `가장 여유 있는 계정은 ${s.best.name}, ${pct(s.best.left)} 남았습니다`, warn: false });
  }
  const go = staff ? { key: 'office', label: 'AI 직원 보기' } : { key: 'subs', label: '구독 보기' };
  return { head, lines, go, office: !!staff };
}

/* 자주 쓰는 원클릭: 열 수 있는 것만 셋까지.
   exclude: 지금 왼쪽 본문 카드가 이미 권하는 도구(예: 처음 안내나 오늘 카드의 사업계획서). 빼고 고르되, 빼면 하나도 남지 않을 때는 그대로 둔다(카본 맹검 V4) */
export function sideQuick({ backup = false, pc = false, exportable = false, exclude = [] } = {}) {
  const can = { bizplan: true, backup: !!backup, pc: !!pc, export: !!exportable };
  const open = SIDE_QUICK.filter(q => can[q.key]);
  const skip = new Set(Array.isArray(exclude) ? exclude : []);
  const kept = open.filter(q => !skip.has(q.key));
  return (kept.length ? kept : open).slice(0, SIDE_QUICK_MAX).map(q => ({ ...q }));
}

/* 레일의 장면. 회원이 아니면 세우지 않는다 */
export function solioSideRail({ member = false, office = null, subs = null, subsOpenable = false, tasks = null, backup = false, pc = false, exportable = false, exclude = [], now = Date.now() } = {}) {
  if (!member) return null;
  const team = sideTeam({ office, subs, now, subsOpenable, tasks }), quick = sideQuick({ backup, pc, exportable, exclude });
  return { team, quick, all: { ...SIDE_QUICK_ALL } };
}
