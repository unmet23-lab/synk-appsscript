// 솔리오 구독 방의 비서 판(2026-11-20, docs/디자인/솔리오_구독비서_20261120/설계.md 3절과 7절 설계 검토 반영). DOM이 없다.
// 유호님 11-20 「딱 하나만 봤으면 좋겠어」, 「급한것 중요한것 위주로 맨 위로」, 「토큰 출력량이 실시간으로」, 「하루에 한번씩 총 사용량 진단」.
// 맨 위 한 가지(briefHead), 다가오는 일(briefSoon), 지금 출력(briefLive), 오늘 진단(briefDiag), 줄 안쪽 결론(poolSay)을 만든다.
import { serviceGroups, upcoming, costOf, monthPrice, monthCredits, ultraGuess, weightOf, planKey, planName, passTip, nextRefill, balance, poolTimeline, poolRunout, serviceFacts, shareOf, flowCreditOf, apiCreditOf, apiCreditPlan, nameOf, num, usedShown, readAhead, DAY_MS } from './subscriptions-model.mjs';
import { SOLIO_TODAY_NAMES, whenWords, josa, joinNames, benefitInfo } from './solio-today.mjs';
import { tokenDay, tokenText } from './subscriptions-tokens.mjs';
/* 풀 모의와 계정 사실은 subscriptions-model.mjs 한 곳에 있다(구조 다시 보기 5절). 시험과 옛 호출을 위해 이름을 그대로 내보낸다 */
export { poolRunout };

const HOUR = 3600e3, SOON_MS = 48 * HOUR;
/* 문자판 바깥 눈금이 보이는 길이: 지금부터 사흘(11-20 유호님이 고르신 A 문자판) */
export const DIAL_MS = 72 * HOUR;
export const SOON_SHOWN = 3;      // 첫 화면의 다가오는 일(설계 검토 D11). 나머지는 상세내역 맨 위
export const RECENT_MS = 10 * 60e3;
const KEEP_MS = 15 * 60e3;
const WEEKDAY = ['일', '월', '화', '수', '목', '금', '토'];
/* 진단 판정의 문턱(설계 3.4 · 7절 D2 · D3) */
export const DIAG = Object.freeze({ shortShare: 0.5, earlyMs: DAY_MS, minWindows: 2, target: 80, spareOne: 15, creditShort: 0.9, creditSpare: 0.1 });
const VERDICT_WORD = Object.freeze({ short: '모자람', spare: '남음', fit: '알맞음', young: '아직 모름' });
const TOOL_NAME = Object.freeze({ claude: 'Claude Code', gpt: 'Codex', grok: 'Grok', gemini: 'Gemini' });
/* Codex와 Gemini의 %는 CLI 한도라 구독 전체(웹 · 앱)를 말하지 못한다(subscriptions-model.mjs 2차 검수 P1-1, 설계 검토 D3) */
const CLI_ONLY = Object.freeze({ gpt: { tool: 'Codex', web: 'ChatGPT 웹과 앱' }, gemini: { tool: 'Antigravity', web: 'Gemini 웹과 앱' } });

const pad = n => String(n).padStart(2, '0');
const fmt = n => Math.round(Number(n) || 0).toLocaleString('ko-KR');
const ga = w => josa(w, ['이', '가']), neun = w => josa(w, ['은', '는']);
/* 「a가 (먼저) 다시 열립니다」의 주어. 「먼저」는 막힌 계정이 둘 이상일 때만 붙인다(카본 solio-pub-p2-20261120 A1, 최종 검수 F2) */
const reopensFirst = (g, a) => ga(a.name) + (g.out.length > 1 ? ' 먼저 ' : ' ');
const here = g => g.accounts.filter(a => !a.away);
const svcName = g => (g.service && SOLIO_TODAY_NAMES[g.service]) || String(g.label || '').trim() || '직접 넣은 구독';
const dayStart = t => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
const daysBetween = (t, now) => Math.round((dayStart(t) - dayStart(now)) / DAY_MS);
/* 예측한 때(「…쯤」은 반올림, 「…까지는」은 내림)는 풀 모의의 forecast가 한 번만 센다. 여기서는 다시 반올림하지 않는다(구조 다시 보기 P2-2) */
const spoken = (t, now) => whenWords(t, now, { withTime: true });
/* 다가오는 일 왼쪽 칸: 「오늘 22:15」, 「내일 10:59」, 「모레 07:00」, 그 뒤 「일 03:00」 */
export function soonWhen(t, now, dateOnly = false) {
  const d = new Date(t), days = daysBetween(t, now);
  const day = days <= 0 ? '오늘' : days === 1 ? '내일' : days === 2 ? '모레' : days < 7 ? WEEKDAY[d.getDay()] + '요일' : (d.getMonth() + 1) + '월 ' + d.getDate() + '일';
  return dateOnly ? day : day + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
}
/* 막히는 길이: 「40분」, 「20시간」, 「2일」 */
function spanWords(ms) {
  const h = ms / HOUR;
  if (h < 1) return Math.max(1, Math.round(ms / 60e3)) + '분';
  if (h < 48) return Math.round(h) + '시간';
  return Math.round(h / 24) + '일';
}
/* 5시간 한도로 막힌 계정이 섞이면 「다 썼습니다」가 아니라 「막혀 있습니다」다(설계 검토 D5) */
const blocked = list => list.some(a => a.focus === 'session');
/* 「10개 가운데 7개를 다 썼습니다」, 「7개가 막혀 있습니다」 */
const outCount = (n, list) => n + '개 가운데 ' + list.length + (blocked(list) ? '개가 막혀 있습니다.' : '개를 다 썼습니다.');
/* 「Claude는 지금 모든 계정이 막혀 있습니다.」, 「…모든 계정을 다 썼습니다.」 조사를 동사에 맞춘다(화면 검수 r2 A6) */
const allOutSay = (name, list) => neun(name) + ' 지금 모든 계정' + (blocked(list) ? '이 막혀 있습니다.' : '을 다 썼습니다.');

/* 지금 볼 묶음: 이 PC 계정이 하나라도 있는 구독 */
export function briefGroups(snapshot, now) {
  return serviceGroups(snapshot?.rows || [], now, snapshot?.check?.at || null).filter(g => here(g).length > 0);
}

/* ── 지금 속도면 언제 모두 막히나 ── subscriptions-model.mjs poolTimeline(막힌 구간 모두, 서비스마다 한 번)과 poolRunout(첫 막힘)으로 옮겼다 */

/* 줄 안쪽의 결론 문장(설계 검토 D5). 다 쓴 계정이 있거나 일주일 안에 모두 막히는 서비스만 만든다. 그 밖에는 지금 문장(solio-today moreSay) 그대로 */
export function poolSay(snapshot, g, now) {
  if (g.kind !== 'weekly' || !g.service) return '';
  const f = serviceFacts(g, snapshot?.prices), p = poolTimeline(snapshot, g, now), list = here(g), name = svcName(g), one = list.length === 1;
  // 쓸 계정은 없는데 손볼 계정(다시 로그인, 못 읽음, 아직 읽지 않음)이 있으면 「모든 계정」이 아니라 그 할 일을 말한다(Fable 최종 F1, 구조 다시 보기 P1-3)
  if (f.kind === 'fixable') return fixSay(g, f);
  if (f.kind === 'allOut') {
    const first = g.out[0];
    return (one ? neun(name) + ' ' + (first.focus === 'session' ? '5시간 한도' : '이번 주 한도') + '를 다 썼습니다.' : allOutSay(name, g.out))
      + (first.unblock ? ' ' + spoken(first.unblock, now) + '에 ' + (one ? '' : reopensFirst(g, first)) + '다시 열립니다.' : '');
  }
  const fc = p?.forecast;
  const runWords = fc ? '지금 속도면 ' + whenWords(fc.sayAt, now, { withTime: true }) + '쯤 ' + (one ? '바닥납니다.' : '모두 막힙니다.') : '';
  if (g.out.length && !one) {
    const first = g.out[0];
    return name + ' ' + outCount(list.length, g.out) + ' '
      + (runWords || (p ? '지금 속도면 이번 주는 모두 막히지는 않습니다.' : first.unblock ? spoken(first.unblock, now) + '에 ' + reopensFirst(g, first) + '다시 열립니다.' : ''));
  }
  return runWords;
}

/* 다 쓴 계정과 손볼 계정만 있는 서비스: 「Claude 3개 가운데 2개를 다 썼고 1개는 다시 로그인해야 합니다.」 아직 읽지 않은 계정도 막힌 쪽으로 세지 않는다(구조 다시 보기 P1-3).
   5시간 한도로 막힌 계정이 섞이면 outCount처럼 「막혀 있고」다(설계 검토 D5, 최종 검수 solio-struct-20261120 F1).
   아직 읽지 않은 계정은 상세내역 줄의 「읽기 전」과 같은 뜻으로 「아직 읽지 않았습니다」다. 지금 읽고 있지 않을 때도 「읽는 중」이라 했다(같은 검수 F3) */
function fixSay(g, f = serviceFacts(g)) {
  const n = here(g).length, login = f.login.length, error = f.error.length, pending = f.pending.length;
  const rest = login && error ? login + '개는 다시 로그인해야 하고 ' + error + '개는 읽지 못했습니다.' : login ? login + '개는 다시 로그인해야 합니다.' : error ? error + '개는 읽지 못했습니다.' : '';
  return svcName(g) + ' ' + n + '개 가운데 ' + g.out.length + (blocked(g.out) ? '개가 막혀 있고 ' : '개를 다 썼고 ') + rest + (pending ? (rest ? ' ' : '') + pending + '개는 아직 읽지 않았습니다.' : '');
}

/* 맨 위 한 가지(설계 3.1, 설계 검토 D5). 자료를 다 읽은 상태에서만 부른다.
   돌려주는 값: { say, then, covers 다가오는 일에서 뺄 열쇠, service 말한 구독(문자판이 이 구독을 가운데 둔다), pull 둘째 줄을 다가오는 일의 첫 줄로 채울지 }.
   고를 것이 없으면 지금 solioToday 문장(fallback)을 쓴다 */
export function briefHead(snapshot, groups, now, fallback = null) {
  const weekly = groups.filter(g => g.kind === 'weekly' && g.service);
  // 서비스 판정과 풀 모의는 서비스마다 한 번 센다(구조 다시 보기 P1-3 · P3-3)
  const runs = new Map(weekly.map(g => [g, poolTimeline(snapshot, g, now)])), facts = new Map(weekly.map(g => [g, serviceFacts(g, snapshot?.prices)]));
  // 0. 쓸 계정은 없고 다시 로그인하거나 연결을 볼 계정이 남은 서비스: 로그인하면 바로 쓸 수 있으니 그 할 일이 맨 위다(Fable 최종 F1)
  const fixable = weekly.find(g => facts.get(g).kind === 'fixable' && (facts.get(g).login.length || facts.get(g).error.length));
  if (fixable) { const f = facts.get(fixable); return { say: fixSay(fixable, f), then: f.login.length ? '계정 관리에서 다시 로그인합니다.' : '계정 관리에서 연결을 확인합니다.', covers: [], service: fixable.service, kind: 'fix' }; }
  // 1. 한 서비스의 이 PC 계정이 모두 막힘. 다시 열리는 때가 가장 늦은 것부터. 아직 읽지 않은 계정만 남은 서비스도 사람이 할 일이 없으니 여기서
  //    다시 열리는 때를 둘째 줄에 쓴다. 0번에 두면 둘째 줄이 비고 다시 열리는 때가 첫 화면 어디에도 없었다(최종 검수 solio-struct-20261120 F2)
  //    모든 계정이 막힌 서비스를 아직 읽지 않은 계정이 남은 서비스보다 먼저 세운다. 읽기 전 계정은 쓸 수 있을지도 모른다(최종 검수 solio-pub-p2-20261120 F4)
  const shutFirst = g => (facts.get(g).kind === 'allOut' ? 0 : 1);
  const allOut = weekly.filter(g => ['allOut', 'fixable'].includes(facts.get(g).kind)).sort((a, b) => shutFirst(a) - shutFirst(b) || (b.out[0].unblock ?? Infinity) - (a.out[0].unblock ?? Infinity));
  if (allOut.length) {
    const g = allOut[0], first = g.out[0], name = svcName(g), one = here(g).length === 1;
    const say = facts.get(g).kind === 'fixable' ? fixSay(g, facts.get(g)) : one ? neun(name) + ' ' + (first.focus === 'session' ? '5시간 한도' : '이번 주 한도') + '를 다 썼습니다.' : allOutSay(name, g.out);
    const then = first.unblock ? spoken(first.unblock, now) + '에 ' + (one ? '' : reopensFirst(g, first)) + '다시 열립니다.' : '';
    // 아직 읽지 않은 계정이 남은 서비스(fixable)는 막힘이 아니라 손볼 일로 센다. 보고 첫 줄이 「다른 서비스로 일하세요」로 덮지 않게(카본 solio-subs-accounts-20261124 B2)
    return { say, then, covers: first.unblock ? ['unblock:' + first.row.id] : [], service: g.service, kind: facts.get(g).kind === 'fixable' ? 'fix' : 'allOut' };
  }
  // 2. 지금 속도면 48시간 안에 모두 막힘. 막히는 때가 가장 이른 것부터. 30분 안에 다시 열리면 말하지 않는다
  const soonRun = weekly.map(g => ({ g, fc: runs.get(g)?.forecast })).filter(({ fc }) => fc && fc.at <= now + SOON_MS).sort((a, b) => a.fc.at - b.fc.at)[0];
  if (soonRun) {
    const { g, fc } = soonRun, name = svcName(g), one = here(g).length === 1, nx = fc.next;
    const say = '지금 속도면 ' + neun(name) + ' ' + whenWords(fc.sayAt, now, { withTime: true }) + '쯤 ' + (one ? '바닥납니다.' : '모두 막힙니다.');
    // 둘째 줄이 그 사건을 말할 때만 다가오는 일에서 덮는다. 일주일 너머의 다음 주 초기화를 덮으면 같은 계정의 이번 주 초기화 줄이 지워졌다(최종 검수 solio-pub-p2-20261120 F1)
    const said = nx && nx.t <= now + 7 * DAY_MS;
    const then = said
      ? spoken(nx.t, now) + '에 ' + (one ? '' : ga(nx.a.name) + ' ') + (nx.type === 'reopen' ? '다시 열릴' : '초기화될') + ' 때까지 ' + spanWords(nx.t - fc.at) + '쯤 막힙니다.'
      : '일주일 안에는 다시 열리는 계정이 없습니다.';
    return { say, then, covers: ['runout:' + g.service, ...(said ? [(nx.type === 'reopen' ? 'unblock:' : 'reset:') + nx.a.row.id] : [])], service: g.service, kind: 'runout' };
  }
  // 3. 계정 둘 이상인 서비스에서 절반 이상이 막힘. 막힌 몫이 큰 것부터
  const many = weekly.filter(g => here(g).length >= 2 && g.out.length * 2 >= here(g).length).sort((a, b) => b.out.length / here(b).length - a.out.length / here(a).length)[0];
  if (many) {
    const name = svcName(many), p = runs.get(many), first = many.out[0];
    const say = name + ' ' + outCount(here(many).length, many.out);
    let then = '', covers = [];
    if (p) then = p.forecast ? '지금 속도면 ' + whenWords(p.forecast.untilAt, now, { withTime: true }) + '까지는 막히지 않습니다.' : '지금 속도면 이번 주는 모두 막히지는 않습니다.';
    else if (first.unblock) { then = spoken(first.unblock, now) + '에 ' + reopensFirst(many, first) + '다시 열립니다.'; covers = ['unblock:' + first.row.id]; }
    return { say, then, covers, service: many.service, kind: 'many' };
  }
  // 4. 다시 로그인하거나 읽지 못한 계정. 할 일을 그대로 말한다
  const trouble = groups.filter(g => g.service && (g.login.length || g.error.length));
  if (trouble.length) {
    const g = trouble[0], a = g.login[0] || g.error[0], name = svcName(g);
    const what = g.login.length ? '다시 로그인해야 합니다' : '읽지 못했습니다';
    const others = trouble.length > 1 || g.login.length + g.error.length > 1 ? ' 손볼 계정이 더 있으면 상세내역에서 보입니다.' : '';
    return { say: name + ' ' + (a.name ? a.name + ' 계정은 ' : '계정 하나는 ') + what + '.', then: '계정 관리에서 ' + (g.login.length ? '다시 로그인합니다.' : '연결을 확인합니다.') + others, covers: [], service: g.service, kind: 'trouble' };
  }
  // 5. 오늘은 이 계정부터: 24시간 안에 초기화되는데 20% 넘게 남은 계정(serviceGroups의 g.today)
  const today = weekly.filter(g => g.today).sort((a, b) => a.today.g.weekly.resetsAt - b.today.g.weekly.resetsAt)[0];
  if (today) {
    const a = today.today;
    return { say: '오늘은 ' + svcName(today) + ' ' + a.name + '부터 쓰세요.', then: spoken(a.g.weekly.resetsAt, now) + '에 초기화되는데 ' + a.g.weekly.left + '%가 남았습니다.', covers: ['reset:' + a.row.id], service: today.service, kind: 'today' };
  }
  // 6. 거의 다 씀(주간 한도 10% 이하만 남은 서비스, 크레딧 부족)
  const low = groups.find(g => g.best && g.best.state === 'low' && !g.usable.some(a => a.state === 'ok'));
  if (low) {
    const name = svcName(low), b = low.best;
    // 5시간 창이 더 적게 남았으면 어느 한도인지 밝힌다. 계정판의 주간 남은 양과 맞서지 않게(Fable 최종 F1)
    if (low.kind === 'weekly') return { say: neun(name) + ' ' + (b.focus === 'session' ? '5시간 한도가 ' : '') + b.left + '%만 남았습니다.', then: b.g?.resetsAt ? spoken(b.g.resetsAt, now) + '에 초기화됩니다.' : '', covers: [], service: low.service, kind: 'low' };
    // 충전일은 결제일이 아니라 지난 충전에서 센다(Higgsfield 30일, Typecast 한 달). 상세내역 줄과 같은 규칙(화면 검수 r2 A4)
    const refill = nextRefill(low.service, b.row, snapshot?.usage?.accounts?.[b.row.id]?.refillAt || null, now);
    return { say: name + ' 크레딧이 얼마 남지 않았습니다.', then: refill === null ? '' : (d => (d.getMonth() + 1) + '월 ' + d.getDate() + '일에 다시 찹니다.')(new Date(refill)), covers: [], service: low.service, kind: 'low' };
  }
  // 7. 48시간 안 결제
  const bills = upcoming(snapshot?.rows || [], now, snapshot?.check?.at || null, snapshot?.prices || null).filter(i => i.type === 'bill' && i.days <= 1);
  if (bills.length) {
    const same = bills.filter(b => b.days === bills[0].days), day = bills[0].days === 0 ? '오늘' : '내일';
    const names = [...new Set(same.map(b => SOLIO_TODAY_NAMES[b.row.service] || String(b.row.label || '').trim()))];
    const krw = same.reduce((n, b) => { const p = monthPrice(snapshot, b.row, now); return p && n !== null ? n + p.krw : null; }, 0);
    const svcs = [...new Set(same.map(b => b.row.service).filter(Boolean))];
    return { say: day + ' ' + joinNames(names) + ' 결제가 있습니다.', then: krw ? '모두 약 ' + fmt(krw) + '원입니다.' : '', covers: same.map(b => 'bill:' + b.row.id), service: svcs.length === 1 ? svcs[0] : undefined, kind: 'bill', day };
  }
  // 8. 다 쓴 계정이 있지만 급하지 않음. 「넉넉」은 쓰지 않는다(설계 4절 1). 둘째 줄은 다가오는 일의 첫 줄이 맡는다
  if (weekly.some(g => g.out.length)) return { say: '지금은 급한 일이 없습니다.', then: '', covers: [], pull: true, kind: 'calm' };
  // 9. 그 밖(모두 넉넉, 기록 부족, 직접 넣은 구독만)은 지금 문장이 근거를 갖추고 있다(solio-today allSure · young)
  return fallback ? { say: fallback.say, then: fallback.then, covers: [], kind: 'calm' } : { say: '지금은 급한 일이 없습니다.', then: '', covers: [], pull: true, kind: 'calm' };
}

/* 다가오는 일 한 줄의 글(설계 3.2, 설계 검토 D6) */
function soonText(item, snapshot, now, todayIds) {
  const row = item.row, svc = SOLIO_TODAY_NAMES[row.service] || String(row.label || '').trim(), who = row.source === 'auto' ? (row.email ? row.email.split('@')[0] : row.keyHint || '') : '';
  const name = [svc, who].filter(Boolean).join(' ');
  if (item.type === 'unblock') return item.focus === 'session' ? name + '의 5시간 한도가 풀립니다' : ga(name) + ' 다시 열립니다';
  if (item.type === 'reset') {
    if (item.left <= 10) return ga(name) + ' 다시 찹니다';
    if (item.left < 20) return ga(name) + ' 초기화됩니다';
    return ga(name) + ' 초기화됩니다 · 남은 ' + item.left + '%가 사라집니다' + (todayIds.has(row.id) ? ', 오늘 먼저 쓰세요' : '');
  }
  if (item.type === 'bill') {
    const p = monthPrice(snapshot, row, now);
    // 결제일에 사라지는 API 크레딧(upcoming이 결제 줄에 붙인 bill.api)도 함께 쓴다(GPT 검수 GA13)
    // 같은 날 다시 차는 Flow 크레딧(bill.flow: 한 달 양 또는 요금표가 없으면 true)도 결제 줄에 붙는다(GPT 검수 GA3)
    const flow = !item.flow ? '' : typeof item.flow === 'number' && item.flow > 0 ? ' · Flow 크레딧 ' + fmt(item.flow) + '개가 다시 찹니다' : ' · Flow 크레딧이 다시 찹니다';
    return name + ' 결제' + (p && p.krw > 0 ? ' · 약 ' + fmt(p.krw) + '원' : '') + (item.api > 0 ? ' · API 크레딧 $' + Number(item.api).toLocaleString('en-US', { maximumFractionDigits: 2 }) + '가 사라집니다' : '') + flow;
  }
  if (item.type === 'pass') return svc + ' 초기화권 ' + item.count + '장이 사라집니다';
  if (item.type === 'api') return svc + ' API 크레딧 $' + Number(item.amount).toLocaleString('en-US', { maximumFractionDigits: 2 }) + '가 사라집니다';
  if (item.type === 'flow') return 'Gemini Flow 크레딧이 다시 찹니다';
  return '';
}

/* 다가오는 일(설계 3.2): 48시간 안의 것을 시간 차례로. 첫 화면은 세 줄(shown), 상세내역은 모두(all). 48시간 안에 없으면 가장 가까운 하나. 맨 위가 말한 것은 뺀다.
   문자판은 같은 셈을 사흘(horizon)로 쓴다 */
export function briefSoon(snapshot, groups, now, covers = [], horizon = SOON_MS) {
  const skip = new Set(covers), rows = (snapshot?.rows || []).filter(r => r.state !== 'elsewhere');
  const acct = new Map(groups.flatMap(g => g.accounts.map(a => [a.row.id, a])));
  const todayIds = new Set(groups.map(g => g.today?.row?.id).filter(Boolean));
  const items = [], bills = new Map();
  for (const i of upcoming(rows, now, snapshot?.check?.at || null, snapshot?.prices || null)) {
    const key = (['unblock', 'reset', 'bill'].includes(i.type) ? i.type : i.type + '@' + i.t) + ':' + i.row.id;
    if (skip.has(key)) {
      // 맨 위가 결제를 말해도 같은 날 다시 차는 Flow 크레딧은 따로 남긴다(재검수 GA1)
      if (i.type === 'bill' && i.flow && !acct.get(i.row.id)?.away) {
        // 결제일 자정이 아니라 실제 충전 시각으로 세운다. 같은 날 앞선 초기화보다 먼저 서지 않게 한다(3차 검수 GA2)
        const at = i.flowAt || i.t, text = 'Gemini Flow 크레딧' + (typeof i.flow === 'number' && i.flow > 0 ? ' ' + fmt(i.flow) + '개가' : '이') + ' 다시 찹니다';
        items.push({ at, when: soonWhen(at, now), text, key: 'flow@' + at + ':' + i.row.id, say: spoken(at, now) + '에 ' + text + '.' });
      }
      continue;
    }
    const a = acct.get(i.row.id);
    if (a?.away) continue;
    // 같은 날 같은 구독의 결제는 한 줄로 묶는다(계정 열 개면 결제 줄도 열 개가 된다, 유호님 「난잡해」)
    if (i.type === 'bill') { const k = (i.row.service || i.row.label) + '|' + i.t; if (!bills.has(k)) bills.set(k, []); bills.get(k).push(i); continue; }
    const left = a?.g?.weekly && !a.g.weekly.guess ? a.g.weekly.left : a?.left ?? 0;
    const text = soonText({ ...i, left }, snapshot, now, todayIds);
    items.push({ at: i.t, when: soonWhen(i.t, now), text, key, say: spoken(i.t, now) + '에 ' + text.split(' · ')[0] + '.' });
  }
  for (const list of bills.values()) {
    const first = list[0];
    // 결제는 그날 0시로 온다. 때 칸에는 날만 쓴다(설계 검토 D6)
    const svc = SOLIO_TODAY_NAMES[first.row.service] || String(first.row.label || '').trim(), day = soonWhen(first.t, now, true);
    const prices = list.map(b => monthPrice(snapshot, b.row, now)?.krw || 0), krw = prices.every(v => v > 0) ? prices.reduce((s, v) => s + v, 0) : 0;
    // 말로 읽는 글에도 같은 날 다시 차는 Flow 크레딧을 붙인다(재검수 GA1). 양을 모르면 -1
    const flowSay = f => (!f ? '' : f > 0 ? ' Flow 크레딧 ' + fmt(f) + '개가 다시 찹니다.' : ' Flow 크레딧이 다시 찹니다.');
    if (list.length === 1) { items.push({ at: first.t, when: day, text: soonText(first, snapshot, now, todayIds), key: 'bill:' + first.row.id, say: day + ' ' + svc + ' 결제가 있습니다' + (krw ? '(약 ' + fmt(krw) + '원).' : '.') + flowSay(!first.flow ? 0 : typeof first.flow === 'number' && first.flow > 0 ? first.flow : -1) }); continue; }
    // 묶은 결제도 그날 사라지는 API 크레딧을 함께 쓴다(화면 검수 r2 A12)
    const api = list.reduce((n, b) => n + (Number(b.api) || 0), 0);
    // 같은 날 다시 차는 Flow 크레딧도 합쳐 쓴다. 한 건이라도 양을 모르면 합계 없이 다시 찬다고만 쓴다(GPT 검수 GA3)
    const flowItems = list.filter(b => b.flow);
    const flowSum = flowItems.length && flowItems.every(b => typeof b.flow === 'number' && b.flow > 0) ? flowItems.reduce((n, b) => n + b.flow, 0) : 0;
    const flow = flowItems.length ? (flowSum > 0 ? ' · Flow 크레딧 ' + fmt(flowSum) + '개가 다시 찹니다' : ' · Flow 크레딧이 다시 찹니다') : '';
    items.push({ at: first.t, when: day, text: svc + ' 결제 ' + list.length + '건' + (krw ? ' · 약 ' + fmt(krw) + '원' : '') + (api > 0 ? ' · API 크레딧 $' + api.toLocaleString('en-US', { maximumFractionDigits: 2 }) + '가 사라집니다' : '') + flow, key: list.map(b => 'bill:' + b.row.id).join(','), say: day + ' ' + svc + ' 결제가 ' + list.length + '건 있습니다' + (krw ? '(약 ' + fmt(krw) + '원).' : '.') + flowSay(!flowItems.length ? 0 : flowSum > 0 ? flowSum : -1) });
  }
  for (const g of groups) {
    if (g.kind !== 'weekly' || !g.service || skip.has('runout:' + g.service)) continue;
    // 30분 넘는 앞날의 막힘만(풀 모의가 한 번 거른 forecast). 줄 세우는 때와 보이는 때를 같게 한다(화면 검수 r2 A8)
    const fc = poolTimeline(snapshot, g, now)?.forecast;
    if (fc) {
      const what = here(g).length === 1 ? ga(svcName(g)) + ' 바닥납니다' : svcName(g) + ' 계정이 모두 막힙니다';
      const at = fc.sayAt;
      items.push({ at, when: soonWhen(at, now), text: what + ' · 지금 속도면', key: 'runout:' + g.service, say: '지금 속도면 ' + whenWords(at, now, { withTime: true }) + '쯤 ' + what + '.' });
    }
  }
  items.sort((a, b) => a.at - b.at);
  const near = items.filter(i => i.at <= now + horizon);
  const all = near.length ? near : items.slice(0, 1);
  return { all, shown: all.slice(0, SOON_SHOWN), more: Math.max(0, all.length - SOON_SHOWN) };
}

/* ── 오늘 진단(설계 3.4, 설계 검토 D2 · D3 · D4) ── */
/* 4주 기록을 빈틈 없이 아는 계정(subscriptions-model fourKnown과 같은 기준) */
const fourKnown = (row, w4) => row.source === 'auto' && row.state === 'ok' && !!w4?.cover && !!w4.known && (w4.weeks || []).every(w => w.reads > 0);
function mostPlanRow(list) {
  const count = new Map();
  for (const a of list) count.set(planKey(a.row.plan), (count.get(planKey(a.row.plan)) || 0) + 1);
  const key = [...count.entries()].sort((x, y) => y[1] - x[1])[0]?.[0];
  return (list.find(a => planKey(a.row.plan) === key) || list[0]).row;
}
function weeklyVerdict(snapshot, g, now) {
  const stats = snapshot?.usage?.accounts || {}, list = here(g).filter(a => a.row.source === 'auto'), n = list.length, cli = CLI_ONLY[g.service] || null;
  // 주간 창마다 한 번: 판정할 수 있는 창(끝났고 알 수 있는 창, 아직 열렸지만 이미 다 쓴 창). 초기화 하루 넘게 전에 다 썼으면 「일찍 바닥남」
  // 다 쓴 때가 두 읽기 사이 어디인지 몰라 하루 넘게 일찍인지 가를 수 없는 창은 뺀다(early < 하루 ≤ earlyMax, GPT 검수 GA6)
  const unsure = w => w.hit && w.early < DIAG.earlyMs && Number.isFinite(w.earlyMax) && w.earlyMax >= DIAG.earlyMs;
  const wins = list.flatMap(a => (stats[a.row.id]?.weeks4?.windows || []).filter(w => ((w.closed && w.known) || (!w.closed && w.hit)) && !unsure(w)));
  const early = wins.filter(w => w.hit && w.early >= DIAG.earlyMs).length;
  const r = poolRunout(snapshot, g, now);
  if (wins.length >= DIAG.minWindows && early / wins.length >= DIAG.shortShare) {
    // 하나 더 살 때의 값은 그 요금제의 공식 요금이다. 한 계정에 넣은 할인 요금을 쓰지 않는다(GPT 검수 GA11)
    const price = monthPrice(snapshot, { ...mostPlanRow(list), price: null }, now);
    // 「계정 약 n개 몫」은 모든 계정의 요금제가 같을 때만 머릿수와 견줄 수 있다(Max 20x와 Pro가 섞이면 큰 요금제 몫과 머릿수가 다르다, 화면 검수 A3)
    // 보이는 어림값이 지금 계정 수보다 클 때만 쓴다. 「약 1개 몫입니다(지금 1개)」가 되지 않게(화면 검수 r2 A3)
    const perW = r ? Math.round(r.perWeek) : 0;
    const pace = r && r.same && perW > n ? '지금 속도는 한 주에 계정 약 ' + perW + '개 몫입니다(지금 ' + n + '개).' : '';
    return { verdict: 'short', say: '지난 4주 동안 주간 한도 ' + wins.length + '번 가운데 ' + early + '번이 초기화 하루 넘게 전에 바닥났습니다.',
      more: [pace, price && price.krw > 0 ? '계정을 하나 더하면 월 약 ' + fmt(price.krw) + '원입니다.' : ''].filter(Boolean).join(' '), scope: cli ? cli.tool + ' 한도 기준' : '' };
  }
  // 「남음」은 모든 계정의 4주를 빈틈 없이 알 때만, 서비스 합의 가장 바쁜 7일로 센다(설계 검토 D3)
  // 요금제가 섞이면 줄일 계정의 몫이 계정마다 달라 머릿수로 셀 수 없다. 그때는 「남음」을 내지 않는다(화면 검수 A3)
  // 5시간 한도에 닿은 적이 있는 계정이 있으면(읽은 5시간 % 최고 90 이상) 주간이 한가해도 줄이라고 하지 않는다(GPT 검수 GA8)
  const all = list.every(a => fourKnown(a.row, stats[a.row.id]?.weeks4) && !(Number(stats[a.row.id].weeks4.hPeak) >= 90)) && new Set(list.map(a => planKey(a.row.plan))).size === 1;
  if (all && n) {
    const unit = Math.max(...list.map(a => weightOf(a.row)));
    const busiest = Math.max(...[0, 1, 2, 3].map(i => list.reduce((s, a) => { const w = stats[a.row.id].weeks4.weeks[i]; return s + (Math.min(100, Math.max(Number(w.used) || 0, Number(w.peak) || 0)) * weightOf(a.row)) / unit; }, 0)));
    const need = Math.max(1, Math.ceil(busiest / DIAG.target)), k = n - need;
    if (n >= 2 && k >= 1) {
      if (cli) return { verdict: 'spare', say: cli.tool + '로는 가장 바쁜 주에도 계정 ' + need + '개 몫만 썼습니다.', more: cli.web + '을 덜 쓴다면 계정 ' + k + '개를 줄일 수 있습니다.', scope: cli.tool + ' 한도 기준' };
      const cheap = list.map(a => monthPrice(snapshot, a.row, now)?.krw ?? null).filter(v => v !== null).sort((x, y) => x - y);
      const save = cheap.length >= k ? cheap.slice(0, k).reduce((s, v) => s + v, 0) : 0;
      return { verdict: 'spare', say: '가장 바쁜 주에도 계정 ' + need + '개 몫만 썼습니다. 계정 ' + k + '개를 줄여도 됩니다.', more: save > 0 ? '월 약 ' + fmt(save) + '원을 아낍니다.' : '', scope: '' };
    }
    if (n === 1 && busiest <= DIAG.spareOne) {
      const p = monthPrice(snapshot, list[0].row, now), money = p && p.krw > 0 ? '지금 월 약 ' + fmt(p.krw) + '원입니다.' : '';
      if (cli) return { verdict: 'spare', say: cli.tool + '로는 가장 바쁜 주에도 ' + Math.round(busiest) + '%만 썼습니다.', more: cli.web + '을 덜 쓴다면 낮은 요금제로 충분합니다. ' + money, scope: cli.tool + ' 한도 기준' };
      return { verdict: 'spare', say: '가장 바쁜 주에도 ' + Math.round(busiest) + '%만 썼습니다. 끊거나 낮은 요금제로 바꿔도 됩니다.', more: money, scope: '' };
    }
  }
  if (wins.length < DIAG.minWindows) return { verdict: 'young', say: '주간 한도 기록이 두 번 쌓이면 진단합니다.', more: '', scope: '' };
  const seen = early ? '지난 4주 동안 주간 한도 ' + wins.length + '번 가운데 ' + early + '번만 일찍 바닥났습니다.' : '지난 4주 동안 주간 한도 ' + wins.length + '번 모두 초기화 하루 전까지 남았습니다.';
  return { verdict: 'fit', say: seen + ' 지금 ' + (n > 1 ? '계정 수가' : '요금제가') + ' 알맞습니다.', more: '', scope: cli ? cli.tool + ' 한도 기준' : '' };
}
function creditVerdict(snapshot, g) {
  const stats = snapshot?.usage?.accounts || {}, list = here(g).filter(a => a.row.source === 'auto');
  let spent = 0, allot = 0, counted = 0;
  for (const a of list) {
    const w4 = stats[a.row.id]?.weeks4, m = monthCredits(snapshot?.prices, a.row);
    // 한 달 크레딧을 어림하는 계정(Higgsfield Ultra)은 셀 수 없다(설계 검토 D12)
    if (!fourKnown(a.row, w4) || !m || ultraGuess(a.row, m)) continue;
    counted++; spent += w4.weeks.reduce((n, w) => n + (Number(w.used) || 0), 0); allot += m.credits * (28 / (365.25 / 12));
  }
  // 이 PC 계정을 모두 셀 수 있을 때만 서비스 전체를 진단한다. 일부만 세고 「끊어도 됩니다」를 말하지 않는다(GPT 검수 GA10)
  if (!counted || counted < list.length || !(allot > 0)) return { verdict: 'young', say: '모든 계정의 4주 기록과 한 달 크레딧을 알면 진단합니다.', more: '', scope: '' };
  // 4주 동안 쓴 양을 한 달로 늘려 한 달 크레딧과 견준다. 「지난 4주 동안 n%를 썼다」가 아니라 「지금 속도면 한 달에 n%」다(GPT 검수 GA9)
  const pct = Math.round((spent / allot) * 100), pace = '지금 속도면 한 달에 크레딧의 ' + pct + '%를 씁니다.';
  // 첫 화면 한 줄은 속도 문장이다. 「모자람」 옆에 「크레딧이 모자랍니다」만 되풀이하거나 「남음」 옆에서 할 일이 빠졌다(0.5.0 공개 후보 카본 E6)
  // 모자람에는 더 사라고 하지 않는다(업셀, subscriptions-model 머리 원칙, 최종 검수 solio-pub-p2-20261120 F3).
  // 한 달 크레딧 안에 드는 속도면 여유가 거의 없다고 덧붙여 「모자람」과 숫자가 어긋나지 않게 한다. 잔액과 충전일을 보지 않으니 바닥나는 때는 말하지 않는다(다시 검수 solio-pub-p2-20261120-2 FA1 · FA2)
  // 덧붙이는 조건은 화면에 보이는 %다. 같은 「100%」가 두 문장으로 갈리지 않게(다시 검수 -3 FA1)
  // 판정 문턱도 화면에 보이는 %로 견준다. 반올림 전 값으로 견주면 같은 「90%」가 「알맞음」과 「모자람」으로, 같은 「10%」가 「남음」과 「알맞음」으로 갈렸다(다시 검수 solio-pub-p2-20261120-4가 남긴 옛 문제)
  if (pct >= Math.round(DIAG.creditShort * 100)) return { verdict: 'short', say: pace + (pct <= 100 ? ' 한 달 크레딧에 여유가 거의 없습니다.' : ''), more: '', scope: '' };
  if (pct <= Math.round(DIAG.creditSpare * 100)) return { verdict: 'spare', say: pace + ' 끊거나 낮은 요금제로 바꿔도 됩니다.', more: '', scope: '' };
  return { verdict: 'fit', say: pace + ' 지금 요금제가 알맞습니다.', more: '', scope: '' };
}

/* 오늘 진단. 회원이 고른 목표가 「아끼기」(save)면 남음을, 그 밖에는 모자람을 앞에 둔다 */
export function briefDiag(snapshot, groups, now) {
  const items = groups.filter(g => g.service).map(g => ({ key: g.service, name: svcName(g), ...(g.kind === 'credit' ? creditVerdict(snapshot, g) : weeklyVerdict(snapshot, g, now)) }));
  const rank = snapshot?.settings?.goal === 'save' ? { spare: 0, short: 1, fit: 2, young: 3 } : { short: 0, spare: 1, fit: 2, young: 3 };
  items.sort((a, b) => rank[a.verdict] - rank[b.verdict]);
  for (const i of items) {
    i.word = VERDICT_WORD[i.verdict];
    // 첫 화면 한 줄(설계 검토 D11, 화면 검수 A5): 할 일이 담긴 문장을 고른다. 근거 문장은 상세내역에 둔다.
    // CLI 한도만 보는 「남음」은 범위의 단서가 할 일이라 두 문장을 함께 쓴다
    i.line = i.verdict === 'short' && i.more ? i.more : i.verdict === 'spare' && i.scope ? i.say + ' ' + i.more : i.say;
  }
  // 직접 넣은 구독은 쓴 양을 읽지 못한다. 요금을 알면 함께 적는다
  // 묶음(serviceGroups)은 한도형과 크레딧형만 담는다. 월정액만 넣은 구독(Grok Ultra 같은)도 여기서 같이 센다
  const manual = (snapshot?.rows || []).filter(r => r.source !== 'auto').map(r => ({ name: String(r.label || '').trim() || '직접 넣은 구독', krw: monthPrice(snapshot, r, now)?.krw || 0 }));
  const priced = manual.filter(m => m.krw > 0);
  const manualSay = manual.length ? neun(joinNames(manual.map(m => m.name))) + ' 쓴 양을 읽지 못해 진단에서 뺐습니다' + (priced.length ? '(' + priced.map(m => (manual.length > 1 ? m.name + ' ' : '') + '월 ' + fmt(m.krw) + '원').join(', ') + ').' : '.') : '';
  return { items, manual: manualSay, cost: costLine(snapshot, now) };
}
/* 한 달 구독료 한 줄. 진단과 달리 하루 한 번 기억하지 않고 늘 지금 요금과 환율로 센다(상세내역 요금 줄과 같은 값, GPT 검수 GA12) */
export function costLine(snapshot, now) {
  const rows = snapshot?.rows || [], cost = rows.length ? costOf(snapshot, rows, now) : null;
  // 요금을 모르는 구독이 있으면 무엇을 더했는지 문장으로 말한다. 「요금을 모르는 n개 빼고」는 메모처럼 읽혔다(미학 맹검 11-24 2차)
  return cost && cost.count ? (cost.unknown ? '요금을 아는 구독만 더하면 한 달에 ' : '한 달 구독료는 ') + (cost.usd > 0 ? '약 ' : '') + fmt(cost.approx) + '원입니다.' : '';
}
/* 진단을 다시 셀지 정하는 열쇠: 계정과 요금제, 넣은 요금, 목표(설계 검토 D10) */
/* 계정의 상태(다시 로그인, 못 읽음, 처음 읽기 전)가 풀리면 그날 안에서도 다시 센다(화면 검수 A9) */
export const diagKey = snapshot => [snapshot?.settings?.goal || '', snapshot?.settings?.usdKrw ?? '', ...(snapshot?.rows || []).map(r => [r.id, planKey(r.plan), r.price ?? '', r.currency || '', r.cycle || '', r.state || '', r.live?.readAt ? 'read' : ''].join(':')).sort()].join('|');
/* 하루 한 번(설계 검토 D10): 그날 처음 읽은 자료(check.at이 오늘)로 센 진단을 그날 동안 쓴다.
   오늘 아직 읽지 않았으면 앞 진단을 그대로 두고, 앞 진단이 없을 때만 지금 자료로 센다. memo는 컨트롤러가 들고 있다 */
export function dailyDiag(memo, snapshot, groups, now) {
  const at = snapshot?.check?.at || null, key = diagKey(snapshot);
  // 확인 때가 지금보다 뒤면(PC 시계를 뒤로 돌린 경우) 같은 날이어도 오늘 읽은 자료로 치지 않는다. 그 자료로 센 진단을 그날 것으로 잠그면
  // 다시 읽어 확인 때가 지금이 된 뒤에도 그날 내내 옛 진단이 남는다(readAhead, 0.6.5 검수 후속 카본 A1)
  const readToday = at !== null && !readAhead(at, now) && tokenDay(at) === tokenDay(now);
  if (memo?.diag && memo.key === key && (memo.day === tokenDay(now) || !readToday)) return memo;
  return { day: readToday ? tokenDay(now) : null, key, at, diag: briefDiag(snapshot, groups, now) };
}
/* 진단 제목 옆의 때: 「오늘 07:12에 읽은 기록으로」, 「어제 23:40에 읽은 기록으로」.
   읽은 때가 지금보다 뒤면(PC 시계를 뒤로 돌린 경우) 아직 오지 않은 시각을 말하지 않는다(readAhead, 0.6.5 검수 후속) */
export function diagWhen(at, now) {
  if (!at || readAhead(at, now)) return '';
  const d = new Date(at), days = daysBetween(at, now);
  const day = days === 0 ? '오늘' : days === -1 ? '어제' : (d.getMonth() + 1) + '월 ' + d.getDate() + '일';
  return day + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()) + '에 읽은 기록으로';
}

/* ── 지금 출력(설계 3.3, 설계 검토 D7 · D8) ── */
/* 오늘 출력 토큰 합과 도구마다의 몫 */
export function todayOut(tokens, now) {
  const day = tokenDay(now), by = {};
  let out = 0;
  for (const r of Array.isArray(tokens?.cells) ? tokens.cells : []) {
    if (!Array.isArray(r) || r[0] !== day) continue;
    const v = Number(r[4]) || 0;
    out += v; by[r[1]] = (by[r[1]] || 0) + v;
  }
  return { day, out, by };
}
/* 실시간으로 받은 오늘 합계를 (때, 값)으로 15분까지 기억한다. 세는 중이거나 다 훑은 셈(scannedAt)이 바뀐 알림, 날이 바뀐 알림은
   그 사이 밀린 몫이 섞이므로 기억을 비우고 그 값을 새 바닥으로 삼는다. 돌려주는 값은 새 기억(바꾸지 않은 배열은 그대로) */
export function tokSample(samples, tokens, prev, now) {
  if (!tokens || tokens.enabled !== true) return [];
  const t = todayOut(tokens, now), list = samples || [], last = list[list.length - 1];
  // 처음 세는 중(scannedAt 없음)이거나 날이 바뀌면 새로 센다. 15분마다의 다시 세기(scanning)는 기억을 그대로 둔다(Fable 최종 F3)
  if (!last || last.day !== t.day || (tokens.scanning && !tokens.scannedAt)) return [{ t: now, day: t.day, out: t.out }];
  if (tokens.scanning) return list;
  // 다 훑은 셈(5분마다)이 바뀐 알림은 그 사이 밀린 몫을 담는다. 기억을 비우지 않고 앞 값들을 그만큼 올려 잇는다.
  // 비우면 10분 넘게 켜 둔 방이 셈마다 「쉬는 중」으로 떨어졌다(화면 검수 A4). 밀린 몫은 최근 10분에 넣지 않는다(적게 잡는 쪽)
  // 마지막 하나는 오래돼도 남긴다(10분 넘게 조용했어도 바닥이 있어야 「쉬는 중」을 말한다)
  // 15분보다 오래된 기억은 지우되 그 가운데 가장 늦은 하나는 바닥으로 남긴다. 오래 쉬다 다시 쓰면 10분 전 값이 그것이다(GPT 검수 GA14)
  const old = list.filter(s => s.t < now - KEEP_MS), kept = list.filter(s => s.t >= now - KEEP_MS), base = old.length ? [old[old.length - 1], ...kept] : kept.length ? kept : [last];
  // 셈이 바뀐 알림도 같은 바닥을 남긴 채 올려 잇는다(화면 검수 r2 A10)
  if (prev && prev.scannedAt !== tokens.scannedAt) { const shift = t.out - last.out; return base.map(s => ({ ...s, out: s.out + shift })); }
  return last.out === t.out ? base : [...base, { t: now, day: t.day, out: t.out }];
}
/* 최근 10분의 출력: 10분 전 값과의 차이. 기억한 지 10분이 안 됐으면 처음 기억한 값과의 차이(partial) */
export function recentOut(samples, now) {
  // 자정을 넘긴 기억(어제 밤 값)은 오늘 차이에 섞지 않는다(화면 검수 r2 A11)
  const day = tokenDay(now), list = (samples || []).filter(s => s.day === day);
  if (!list.length) return null;
  const last = list[list.length - 1], before = list.filter(s => s.t <= now - RECENT_MS);
  const base = before.length ? before[before.length - 1] : list[0];
  return { delta: Math.max(0, last.out - base.out), partial: !before.length };
}
/* 지금 출력 줄 하나. state: off · first · error · on. 최근 10분은 기억(samples)만으로 센다: 10분 전 기억이 없으면 「방금부터」 */
export function briefLive(tokens, samples, now) {
  if (!tokens) return null;
  if (tokens.enabled !== true) return { state: 'off', big: '', unit: '', small: '토큰 세기가 꺼져 있습니다.' };
  if (!tokens.scannedAt && tokens.scanning) {
    const p = tokens.progress, part = p && Number.isFinite(p.done) && Number.isFinite(p.total) ? ' ' + fmt(p.done) + '/' + fmt(p.total) : '';
    return { state: 'first', big: '', unit: '', small: '처음 세는 중입니다.' + part };
  }
  if (!tokens.scannedAt && tokens.error) return { state: 'error', big: '', unit: '', small: '세다가 멈췄습니다.' };
  const t = todayOut(tokens, now), r = recentOut(samples, now);
  const top = Object.entries(t.by).sort((a, b) => b[1] - a[1])[0];
  // 「Claude Code 100%」만으로는 무엇의 몫인지 몰랐다. 어디서 쓴 몫인지 말한다(미학 맹검 11-24 3차)
  const share = top && t.out > 0 ? (TOOL_NAME[top[0]] || top[0]) + '에서 ' + Math.round((top[1] / t.out) * 100) + '%' : '';
  // 기억한 지 10분이 안 됐으면 「방금부터」다. 10분 넘게 늘지 않았으면 쉬는 중이다
  const recent = !r ? '' : r.partial ? (r.delta > 0 ? '방금부터 ' + tokenText(r.delta) : '') : r.delta > 0 ? '최근 10분 ' + tokenText(r.delta) : '최근 10분은 쉬는 중';
  // 「출력 토큰」은 낯선 말이다. AI가 답으로 쓴 양이라고 쓴다(상세내역 「모델별 토큰 · AI가 답으로 쓴 글의 양」과 같은 말)
  return { state: 'on', big: tokenText(t.out), unit: '오늘 AI가 답으로 쓴 토큰', small: [recent, share].filter(Boolean).join(' · '), out: t.out };
}

/* ── 문자판(11-20 유호님이 고르신 A, 설계 10절) ──
   구를 가운데 둔 사흘짜리 시계판의 자료. DOM이 없다. 때는 모두 지금부터의 거리(ms)다.
   rings: 이 PC 계정이 읽히는 구독마다 계정 칸(left 0~100, 읽지 못한 계정은 null).
   hero: 가운데 구독(맨 위가 말한 구독, 없으면 계정이 가장 많은 한도형 구독)의 큰 숫자.
   arcs: 바깥 궤도의 구간들(from · to, k: safe 막히지 않음 · gap 모두 막힘 · after 그 뒤나 모름). 지금 모두 막혀 있으면 첫 다시 열림까지 gap부터다.
   ticks · days · events: 바깥 눈금(한 시간마다, 여섯 시간마다, 자정), 날 이름, 다가오는 일 표식 */
/* 칸에 다가가면 뜨는 글 */
function cellNote(a, left) {
  if (a.state === 'out') return a.focus === 'session' ? '5시간 한도로 막힘' + (left > 0 ? ' · 주간 ' + left + '% 남음' : '') : '다 씀';
  if (a.state === 'needs-login' || a.state === 'login') return '다시 로그인';
  if (a.state === 'error') return '못 읽음';
  if (left === null) { const b = a.row.kind === 'credit' ? balance(a.row) : null; return b ? fmt(b.value) + ' 크레딧' : '읽기 전'; }
  return left + '% 남음';
}
const KIND = Object.freeze({ unblock: 'open', reset: 'reset', bill: 'bill', runout: 'runout' });
export function briefDial(snapshot, groups, now, focusService = null) {
  const auto = groups.filter(g => g.service && here(g).some(a => a.row.source === 'auto'));
  const weekly = auto.filter(g => g.kind === 'weekly');
  // 맨 위가 말한 구독(한도형이든 크레딧형이든)을 먼저 찾는다(화면 검수 dial A6)
  const focus = auto.find(g => g.service === focusService) || [...weekly].sort((a, b) => here(b).length - here(a).length || (b.service === 'claude') - (a.service === 'claude'))[0] || auto[0];
  if (!focus) return null;
  const prices = snapshot?.prices || null;
  const rings = auto.map(g => ({ key: g.service, name: svcName(g), focus: g === focus, accounts: here(g).filter(a => a.row.source === 'auto').map(a => { const left = shareOf(a, prices); return { id: a.row.id, name: a.name || '', state: a.state, left, blocked: a.state === 'out', note: cellNote(a, left) }; }) }));
  // 큰 숫자와 낭독은 서비스 판정(serviceFacts) 하나를 읽는다(구조 다시 보기 P1-3). 합칠 수 있으면 합친 몫, 크레딧형은 남은 양 또는 남은 크레딧 수,
  // 합칠 수 없는 요금제(Codex Pro와 Plus)는 열린 계정 수다. 읽힌 계정이 없으면 그 까닭을 말한다(Fable 최종 P1)
  // 다시 찼을 계정(projected)은 open 안에 이미 있다. 더하면 「2개 가운데 3개」가 된다(다시 검수 solio-dial-20261120-2 FA1)
  const f = serviceFacts(focus, prices), name = svcName(focus), one = f.list.length === 1, openN = f.open.length;
  let hero;
  if (!f.read.length) hero = { value: '–', unit: '', label: name + (f.login.length ? ' 다시 로그인 필요' : f.error.length ? ' 읽지 못함' : ' 읽기 전') };
  else if (focus.kind === 'credit' && f.share === null) hero = { value: fmt(f.read.reduce((n, a) => n + (balance(a.row)?.value || 0), 0)), unit: '', label: name + ' 남은 크레딧' };
  else if (f.share !== null) hero = { value: String(f.share), unit: '%', label: name + (one || focus.kind === 'credit' ? ' 남은 양' : ' 남은 몫') };
  else hero = { value: String(openN), unit: '/' + f.list.length, label: name + ' 열린 계정' };
  const end = now + DIAL_MS, ticks = [];
  for (let t = Math.ceil(now / HOUR) * HOUR; t < end; t += HOUR) { const h = new Date(t).getHours(); ticks.push({ off: t - now, k: h === 0 ? 'day' : h % 6 === 0 ? 'six' : 'hour' }); }
  // 자정이 「지금」이나 사흘 끝에서 한 시간 반 안이면 날 이름이 「지금」과 겹친다. 그 자정은 눈금만 남긴다(화면 검수 dial A4)
  const NEAR = 1.5 * HOUR;
  const days = [{ off: 0, label: '지금' }, ...ticks.filter(k => k.k === 'day' && k.off > NEAR && k.off < DIAL_MS - NEAR).map(k => ({ off: k.off, label: soonWhen(now + k.off, now, true) }))];
  const p = focus.kind === 'weekly' ? poolTimeline(snapshot, focus, now) : null, fc = p?.forecast || null;
  // 맨 위 구독의 막힘 표식은 궤도와 같은 때(반올림 전)에 찍는다. 글(title)은 반올림한 때 그대로다(화면 검수 dial A5)
  // 표식은 찍는 때로 사흘 안만 남긴다. 반올림한 때는 사흘 안인데 실제 때가 사흘 끝 뒤면 표식이 한 바퀴를 넘어 「지금」 옆에 찍혔다(다시 검수 FA5)
  const events = briefSoon(snapshot, groups, now, [], DIAL_MS + HOUR).all
    .map(i => ({ off: i.key === 'runout:' + focus.service && fc ? fc.at - now : i.at - now, kind: KIND[i.key.split(':')[0]] || 'other', text: i.when + ' ' + i.text }))
    .filter(e => e.off > 0 && e.off <= DIAL_MS);
  // 바깥 궤도: 풀 모의가 고른 막힌 구간(shown)을 붉게, 그 사이를 금색으로 그린다. 지금 막힌 것은 짧아도 그리고(화면 검수 dial A2),
  // 앞날의 막힘은 글과 같은 문턱(30분)을 넘는 것만 그린다(다시 검수 FA4). 문턱은 풀 모의가 한 번만 건다
  // 풀 모의가 없으면(합칠 수 없는 요금제, 읽지 않은 계정) 지금 모두 막혔을 때 첫 다시 열림까지만 붉게 그리고 그 뒤는 모름(점선)이다
  const arcs = [], add = (from, to, k) => { const x = Math.max(0, from), y = Math.min(DIAL_MS, to); if (y > x) arcs.push({ from: x, to: y, k }); };
  if (p) {
    let t0 = 0;
    for (const b of p.shown) {
      const s0 = b.from - now, e0 = b.to - now;
      if (s0 >= DIAL_MS) break;
      add(t0, s0, 'safe'); add(s0, e0, 'gap'); t0 = Math.max(t0, Math.min(DIAL_MS, e0));
    }
    add(t0, DIAL_MS, 'safe');
  } else {
    let start = 0;
    if (f.read.length && !openN) { const t = f.firstOpen ? f.firstOpen.unblock - now : DIAL_MS; add(0, t, 'gap'); start = t; }
    add(start, DIAL_MS, 'after');
  }
  // 낭독 이름. 읽지 않은 계정을 막힌 계정으로 세지 않고 따로 말한다. 지금 모두 막혔으면 예측 대신 첫 다시 열림을 말한다(화면 검수 dial A2, 구조 다시 보기 P1-3)
  const reopenWords = f.firstOpen ? ' ' + spoken(f.firstOpen.unblock, now) + '에 처음 다시 열립니다.' : '';
  const unread = [f.login.length ? f.login.length + '개는 다시 로그인해야 합니다.' : '', f.error.length ? f.error.length + '개는 읽지 못했습니다.' : '', f.pending.length ? f.pending.length + '개는 아직 읽지 않았습니다.' : ''].filter(Boolean).join(' ');
  const label = !f.read.length ? (f.login.length ? name + ' 계정은 다시 로그인해야 합니다.' : f.error.length ? name + ' 계정을 읽지 못했습니다.' : name + ' 계정을 아직 읽지 않았습니다.')
    : !openN ? (f.kind === 'fixable' ? fixSay(focus, f) : one ? neun(name) + ' 막혀 있습니다.' : name + ' 계정 ' + f.read.length + '개가 모두 막혀 있습니다.') + reopenWords
    : [one ? neun(name) + ' 열려 있습니다.' : name + ' 계정 ' + f.list.length + '개 가운데 ' + openN + '개가 열려 있습니다.', unread, hero.unit === '%' ? hero.label + ' ' + hero.value + '%.' : / 남은 크레딧$/.test(hero.label) ? hero.label + ' ' + hero.value + '.' : '',
      fc && fc.at < end ? '지금 속도면 ' + whenWords(fc.sayAt, now, { withTime: true }) + '쯤 ' + (one ? '바닥납니다.' : '모두 막힙니다.') : p ? '지금 속도면 사흘 안에는 막히지 않습니다.' : ''].filter(Boolean).join(' ');
  return { span: DIAL_MS, focus: focus.service, hero, rings, arcs, ticks, days, events, label };
}

/* ── 계정판(11-24 유호님 「어떤 계정이 남아있는지 먼저」, 설계 11절 · 설계 검토 11.8) ──
   자동으로 읽는 한도형 서비스(Claude, Codex, Gemini)마다 머리(이름 · 요금제, 한 문장 요약)와 계정 줄을 만든다.
   12-12 유호님 「클로드 업데이트 된 사용량 프론트로 바꿔줄래? 훨씬 시안성이랑 이해가 좋네」: Claude 설정 → 사용량 화면처럼
   머리는 큰 숫자 대신 한 문장(say)이고, 계정 줄의 막대와 %는 그 계정이 이번 주에 쓴 양(bar · pct)이다. 막대 위의 눈금(pace)은
   주간 한도 7일 가운데 지금이 어디인지다. 막대가 눈금보다 짧으면 이번 주를 넉넉하게 쓰고 있다는 뜻이다(10-18 유호님 「꽉 차면 더 못 쓰는 쪽」과 같은 방향).
   쓸 수 있는 계정과 손볼 계정은 접지 않는다. 접는 것은 다 쓴 계정 한 가지다(설계 검토 9).
   머리 아래 약한 소제목 한 줄(credit)이 무료 크레딧이다(11-26 유호님 「제목,소제목처럼 아래 약하게 소제목으로」, 설계 11.10).
   Claude · Codex는 무료 API 크레딧이 있는지와 남은 금액, Gemini는 Flow 크레딧이다. Gemini의 Cloud 크레딧은 계정 관리의 「API 크레딧」 줄에 있다 */
export const BOARD_ROWS = 4;
const BOARD_SUB = Object.freeze({ gpt: 'ChatGPT 구독', gemini: 'Antigravity 한도' });
const ORDER_OF = g => ['claude', 'gpt', 'gemini'].indexOf(g.service);
const WEEK_MS = 7 * DAY_MS;
// 남은 몫: 주간 초기화가 지나 다시 찼을 계정은 100이다. shareOf는 어림 주간을 버리고 5시간 창으로 떨어진다(Fable 최종 F5). 막대는 100에서 뺀 쓴 양이다
const barOf = (a, prices) => (a.projected && a.g?.weekly?.guess ? 100 : shareOf(a, prices) ?? 0);
/* 주간 한도 7일 가운데 지금 자리(Claude 사용량 화면의 「현재: 7일 중 2일째」). 초기화 때를 읽은 주간 창에만 둔다.
   어림 주간(초기화가 지나 다시 찼을 것)이나 이미 지난 때, 7일보다 먼 때는 자리를 모르니 그리지 않는다.
   자리는 한 시간 단위로 끊는다. 분마다 값이 바뀌면 계정판이 분마다 통째로 다시 지어져 마우스와 화면 읽기 자리가 끊겼다(검수 P3) */
export function paceOf(week, now) {
  const end = num(week?.resetsAt);
  if (!week || week.guess || !end || end <= now || end - now > WEEK_MS) return null;
  const gone = now - (end - WEEK_MS);
  return { at: Math.round((Math.round(gone / HOUR) / (WEEK_MS / HOUR)) * 1e4) / 1e4, day: Math.min(7, Math.floor(gone / DAY_MS) + 1), of: 7 };
}
const monthDay = t => { const d = new Date(t); return (d.getMonth() + 1) + '월 ' + d.getDate() + '일'; };
const usd = n => '$' + (Math.round(Number(n) * 100) / 100).toLocaleString('en-US', { maximumFractionDigits: 2 });
function boardRow(a, g, prices, now) {
  const base = { id: a.row.id, name: a.name || '이름 없는 계정' }; // 접힌 줄 · 솔리오 보고와 같은 이름(PC 0.5.10 공개 후보 카본 F6)
  const week = a.g?.weekly && !a.g.weekly.guess ? a.g.weekly : null;
  if (a.state === 'login') return { ...base, tone: 'fix', bar: null, pct: '', note: '다시 로그인해야 합니다' };
  if (a.state === 'error') return staleRow(a, base, now) || { ...base, tone: 'fix', bar: null, pct: '', note: '읽지 못했습니다' };
  if (a.state === 'unknown') return { ...base, tone: 'idle', bar: null, pct: '', note: '아직 읽지 않았습니다' };
  if (a.state === 'out') {
    const when = a.unblock ? soonWhen(a.unblock, now) : '';
    // 5시간 한도로 잠깐 막힌 계정은 주간에 쓴 양을 흐린 막대와 「주간 n%」로 둔다. 쓸 수 있는 양으로 읽히지 않게 %를 흐리게 쓴다(설계 검토 10)
    if (a.focus === 'session') return { ...base, tone: 'held', bar: week ? 100 - week.left : null, pct: week ? '주간 ' + (100 - week.left) + '%' : '', note: '5시간 한도' + (when ? ' · ' + when + ' 풀림' : ''), pace: paceOf(week, now) };
    return { ...base, tone: 'out', bar: null, pct: '', note: '다 씀' + (when ? ' · ' + when + ' 열림' : '') };
  }
  const v = barOf(a, prices), first = g.today?.row?.id === a.row.id;
  let note;
  // 다시 찼을 것(projected): 초기화 때가 지난 사실만 쓴다(설계 검토 1, Fable 최종 F5, 미학 맹검 2차).
  // 주간이 지났으면 「주간 초기화됨」(5시간 창이 덜 남았으면 그 양도), 5시간 창만 지났으면 읽을 때 막혀 있던 계정만 「5시간 한도 풀림」
  if (a.projected) {
    const s = a.g?.session;
    note = a.g?.weekly?.guess ? '주간 초기화됨 · ' + (s && !s.guess && s.left < 100 ? '5시간 창 ' + (100 - s.left) + '% 사용' : '다시 읽으면 확인')
      : Number(a.row.live?.session?.usedPercent) >= 100 ? '5시간 한도 풀림' : '5시간 창 초기화됨';
  } else if (a.focus === 'session' && a.g?.session) {
    // 12-12부터 막대와 %가 쓴 양이라 작은 글도 쓴 양으로 말한다. 주간 창이 없으면 막대가 곧 5시간 창이니 초기화 때만 쓴다
    const s = a.g.session, at = s.resetsAt ? soonWhen(s.resetsAt, now) + ' 초기화' : '';
    note = week ? '5시간 창 ' + (100 - s.left) + '% 사용' + (at ? ' · ' + at : '') : at;
  }
  else note = week?.resetsAt ? soonWhen(week.resetsAt, now) + ' 초기화' : week && week.used === 0 ? '이번 주 아직 쓰지 않음' : '';
  // 막대가 어느 한도에서 쓴 양인지: 주간 창을 못 읽은 계정은 shareOf가 5시간 창으로 떨어지니 「주간」이라고 못 박지 않는다(검수 P2)
  const scope = week || (a.projected && a.g?.weekly?.guess) ? '주간 한도' : a.g?.session && !a.g.session.guess ? '5시간 한도' : '한도';
  return { ...base, tone: 'open', bar: 100 - v, pct: (100 - v) + '%', note, first, scope, pace: paceOf(week, now) };
}
/* 읽지 못한 계정(본체 state 'error', 12-16 Anthropic 사용량 조회 429)도 마지막으로 읽은 주간 값이 아직 유효하면 흐린 막대와 「주간 n%」로 둔다.
   그 계정에 일을 맡겨도 되는지 볼 수 있게 하되, 다른 계정 로그인 중인 줄(awayRow)처럼 흐린 'away' 모양으로 그려 쓸 수 있는 계정으로 읽히지 않게 한다.
   계정은 여전히 「못 읽음」으로 센다(unread). 실제로 읽은 주간 값이 없거나 읽은 때가 지금보다 뒤이거나 주간 초기화 때가 지났거나 일주일보다 멀면 null을 돌려 「읽지 못했습니다」로 둔다 */
/* 읽은 때가 지금보다 뒤인 값은 읽지 않은 것으로 본다. PC 시계를 뒤로 돌리면 「내일」 읽은 값이 마지막 값처럼 보였다(PC 0.6.4 검수 GA3).
   판정은 계정 줄, 「오늘은 이 계정부터」와 같은 subscriptions-model의 readAhead 하나다(0.6.5 검수 F1) */
function staleRow(a, base, now) {
  // 원본 live.weekly만 쓴다. lastGauge는 다 쓴 때(usedUpAt)나 앞 초기화 일정으로 보충될 수 있어, 읽지 않은 「주간 100%」나 어림 초기화 때가 섞인다(12-16 GPT 6.3 검수 P1-2)
  // 그 값을 읽은 계정(live.email)이 지금 줄의 계정과 같을 때만 쓴다. 메일 없이 읽혔거나 옛 판에서 저장된 값, 다른 계정의 값은
  // 새 계정의 사용량으로 보이면 안 된다(12-16 GPT 6.3 재검수 P1-1)
  const by = a.row.live?.email, mail = a.row.email;
  if (typeof by !== 'string' || !by || typeof mail !== 'string' || by.toLowerCase() !== mail.toLowerCase()) return null;
  const at = num(a.row.live?.readAt), week = a.row.live?.weekly, p = week?.usedPercent, end = week?.resetsAt;
  if (!at || readAhead(at, now) || typeof p !== 'number' || !Number.isFinite(p) || p < 0 || p > 100) return null;
  if (typeof end !== 'number' || !Number.isFinite(end) || end <= now || end - now > 7 * DAY_MS) return null;
  const used = usedShown(p);
  const when = daysBetween(at, now) === 0 ? '오늘 ' + pad(new Date(at).getHours()) + ':' + pad(new Date(at).getMinutes()) : monthDay(at);
  return { ...base, unread: true, tone: 'away', bar: used, pct: '주간 ' + used + '%', note: '읽지 못함 · ' + when + ' 값' };
}
/* 지금 이 PC의 Antigravity에 다른 계정이 로그인되어 있는 Gemini 계정(본체 state 'elsewhere'). Antigravity는 한 번에 한 계정만 로그인된다.
   마지막으로 읽은 주간 남은 양을 흐린 막대와 흐린 %로 두고 읽은 날을 쓴다. 금색으로 쓰지 않고 쓸 수 있는 계정으로 세지 않는다 */
function awayRow(a, now) {
  const base = { id: a.row.id, name: a.name || '이름 없는 계정' }, at = num(a.row.live?.readAt), week = a.g?.weekly;
  if (!at || readAhead(at, now) || !week) return { ...base, away: true, tone: 'idle', bar: null, pct: '', note: '다른 계정 로그인 중 · 아직 읽지 않음' };
  if (week.guess) return { ...base, away: true, tone: 'idle', bar: null, pct: '', note: '다른 계정 로그인 중 · 그 뒤 주간 초기화됨' };
  return { ...base, away: true, tone: 'away', bar: 100 - week.left, pct: (100 - week.left) + '%', note: '다른 계정 로그인 중 · ' + monthDay(at) + ' 값' };
}
/* 서비스 머리의 붉은 말. serviceFacts의 판정 하나만 읽는다(설계 검토 4) */
function boardAlarm(f) {
  if (f.kind === 'allOut') return '지금 모두 막힘';
  // 붉은 말은 막힘과 손볼 일에만. 아직 읽지 않은 계정은 할 일이 아니라 줄의 중립 글로만 보인다(카본 B4)
  if (f.kind === 'fixable') return [f.out.length ? f.out.length + '개 ' + (blocked(f.out) ? '막힘' : '다 씀') : '', f.login.length ? f.login.length + '개 다시 로그인' : '', f.error.length ? f.error.length + '개 못 읽음' : ''].filter(Boolean).join(' · ');
  if (f.kind === 'login') return '다시 로그인 필요';
  if (f.kind === 'error') return '읽지 못함';
  return '';
}
/* 다른 계정 로그인 중인 Gemini 계정이 있는 칸의 붉은 말. serviceFacts는 그 계정을 세지 않으므로 「지금 모두 막힘」 · 「다시 로그인 필요」로 말하면
   그 계정까지 막힌 것처럼 읽힌다. 이 PC에 로그인된 계정에서 본 것만 수로 센다(카본 solio-subs-agy-20261126 A1) */
function countAlarm(f) {
  return [f.out.length ? f.out.length + '개 ' + (blocked(f.out) ? '막힘' : '다 씀') : '', f.login.length ? f.login.length + '개 다시 로그인' : '', f.error.length ? f.error.length + '개 못 읽음' : ''].filter(Boolean).join(' · ');
}
/* 머리 아래 약한 소제목(11-26 유호님 「밑에 작게 소제목으로 무료 api크레딧 여부」). 계정판에 선 계정만 센다.
   남은 금액을 넣은 계정이 있으면 그 합이다. 넣지 않았지만 받는 계정도 있으면 「계정 n개에 넣은 값」을 붙인다.
   넣은 값이 없으면 요금제로 매달 들어오는 금액이다. 칸의 모든 계정이 같은 금액을 받을 때만 「계정마다」라고 쓰고, 일부만 받으면 받는 계정 수와 합을 쓴다.
   받는 요금제(apiCreditPlan)인데 금액을 모르면(요금표가 없거나 오래됨, 등급 모름) 그 수를 따로 쓰고, 받는 계정이 하나도 없을 때만 「없음」이다.
   공식 화면에서 「미연결」로 확인한 계정은 금액이 들어오지 않아 받는 계정으로 세지 않는다(카본 solio-subs-agy-20261126 A2 · A4) */
function apiCreditLine(prices, rows, now) {
  let left = 0, entered = 0, monthly = 0, granted = 0, unknown = 0, linked = 0, noPlan = 0;
  const grants = new Set();
  for (const row of rows) {
    const c = apiCreditOf(prices, row, now);
    if (c && c.left !== null) { left += c.left; entered++; continue; }
    // 요금제를 아직 모르면 「없음」이 아니다(Fable solio-subs-agy-20261126 F4)
    if (!apiCreditPlan(row)) { if (!planKey(row.plan)) noPlan++; continue; }
    const status = benefitInfo(row)?.status;
    if (status === 'unlinked') continue;
    if (status === 'linked') linked++;
    if (c?.grant) { monthly += c.grant; granted++; grants.add(c.grant); } else unknown++;
  }
  const head = '무료 API 크레딧 ';
  if (entered) return head + usd(left) + ' 남음' + (granted || unknown ? ' · 계정 ' + entered + '개에 넣은 값' : '');
  // 「있음」은 공식 화면에서 연결을 확인한 계정에만 쓴다. 요금제만으로는 Console 조직 연결 여부를 모른다(설계 머리, Fable F3).
  // 확인한 계정이 없으면 「확인 전」, 일부면 확인 전인 계정 수를 붙인다
  const counted = granted + unknown, word = linked ? '있음' : '확인 전';
  const unsure = linked && linked < counted ? ' · ' + (counted - linked) + '개는 확인 전' : '';
  const rest = unknown ? ' · ' + unknown + '개는 금액 모름' : '';
  if (granted) {
    // 같은 금액을 여러 계정이 받으면 계정 하나의 금액에 「마다」 · 「씩」을 쓰고, 금액이 섞이면 「합쳐서」를 쓴다.
    // 합계에 「씩」을 붙이면 계정마다 그만큼 받는 것으로 읽힌다(Fable solio-subs-agy-20261126 F1)
    const all = granted === rows.length, each = grants.size === 1 && granted > 1;
    const who = all ? (each ? '계정마다 ' : '') : '계정 ' + granted + '개에 ';
    return head + word + ' · ' + who + (!each && granted > 1 ? '합쳐서 ' : '') + '매달 ' + usd(each ? monthly / granted : monthly) + (each && !all ? '씩' : '') + rest + unsure;
  }
  if (unknown) return head + word + ' · ' + (unknown === rows.length ? '' : '계정 ' + unknown + '개 · ') + '금액은 공식 화면에서 확인' + unsure;
  return head + (noPlan ? '아직 모름' : '없음');
}
/* Gemini의 소제목: 회원이 기입한 Flow 크레딧(남은 개수의 합). 다시 차는 때가 지나 굴린 값은 숫자로 쓰지 않는다(설계 11.10).
   유호님은 Gemini 칸 소제목을 Flow 크레딧으로 정하셨다(11-26). Cloud 크레딧은 넣지 않는다.
   아직 맞는 값이 없으면 까닭을 가른다: 넣은 값의 다시 차는 때가 지났으면 「다시 기입」, 받는 요금제인데 넣지 않았으면 「기입 전」,
   받는 요금제가 없으면(Plus 아래 · 가족 공유 등) 「없음」이다(카본 solio-subs-agy-20261126 A3).
   요금제를 고르지 않았으면 「요금제를 고르면 보임」, 받는 요금제인데 요금표가 없으면 「아직 모름」이다(Fable F4) */
function geminiCreditLine(prices, rows, now) {
  let flow = 0, typed = 0, stale = 0, eligible = 0, noPlan = 0, noTable = 0;
  for (const row of rows) {
    const f = flowCreditOf(prices, row, now);
    if (!f) { if (!planKey(row.plan)) noPlan++; else if (apiCreditPlan(row)) noTable++; continue; }
    eligible++;
    if (f.left !== null && !f.refilled) { flow += f.left; typed++; } else if (f.refilled || f.expired || f.old) stale++;
  }
  if (typed) return 'Flow 크레딧 ' + fmt(flow) + '개 남음' + (typed < eligible ? ' · 계정 ' + typed + '개에 넣은 값' : '');
  if (stale) return 'Flow 크레딧 다시 차는 때 지남 · 새로 기입';
  if (eligible) return 'Flow 크레딧 기입 전';
  return noTable ? 'Flow 크레딧 아직 모름' : noPlan ? 'Flow 크레딧은 요금제를 고르면 보임' : 'Flow 크레딧 없음';
}
export function briefBoard(snapshot, groups, now, focus = null) {
  const prices = snapshot?.prices || null;
  const cols = [];
  for (const g of groups) {
    if (g.kind !== 'weekly' || !g.service) continue;
    const f = serviceFacts(g, prices), list = f.list;
    // Gemini는 한 번에 한 계정만 Antigravity에 로그인된다. 다른 계정 로그인 중인 계정도 칸에 세운다(11-26 유호님 「unmet23 제미나이랑 77yuhbs 제미나이 확인할수있게」)
    const away = g.service === 'gemini' ? (g.away || []).filter(a => a.row.source === 'auto') : [];
    if (!list.length && !away.length) continue;
    const mine = a => !a.away && a.row.source === 'auto';
    // 쓸 수 있는 계정(f.open과 같은 묶음): 남은 양이 큰 것부터, 같으면 확인한 값을 먼저
    const open = [...g.usable, ...g.projected].filter(mine).map(a => ({ a, v: barOf(a, prices) })).sort((x, y) => y.v - x.v || Boolean(x.a.projected) - Boolean(y.a.projected)).map(x => x.a);
    const fix = [...g.login, ...g.error, ...g.pending].filter(mine), out = g.out.filter(mine);
    const row = a => (a.away ? awayRow(a, now) : boardRow(a, g, prices, now));
    let rows, folded, foldLabel = '';
    if (open.length) {
      rows = [...open, ...fix, ...away]; folded = out;
      const first = out.find(a => a.unblock);
      // 다시 열리는 때를 문장으로: 「다 쓴 7개 · 오늘 07:00에 kai부터 열림」. 계정 이름은 접힌 계정이 둘 이상일 때만(카본 B5, 미학 맹검 2차)
      foldLabel = out.length ? (blocked(out) ? '막힌 ' : '다 쓴 ') + out.length + '개' + (first ? ' · ' + soonWhen(first.unblock, now) + '에 ' + (out.length > 1 ? who(first) + '부터 ' : '') + '열림' : '') : '';
    } else {
      const room = Math.max(1, BOARD_ROWS - fix.length - away.length);
      rows = [...fix, ...out.slice(0, room), ...away]; folded = out.slice(room);
      foldLabel = folded.length ? (blocked(folded) ? '막힌 ' : '다 쓴 ') + folded.length + '개 더' : '';
    }
    const all = [...list, ...away], one = all.length === 1, name = svcName(g);
    // 요금제 이름은 모든 계정의 요금제가 같을 때만, 「합쳐서」는 합칠 수 있을 때만(share). 다른 계정 로그인 중인 계정이 있으면 합치지 않는다
    // 「Ultra 10개」만으로는 무엇이 열 개인지 몰랐다. 요금제 이름 뒤에 「계정」을 붙인다(쌍 맹검 11-24)
    const plans = new Set(all.map(a => planKey(a.row.plan)));
    const plan = plans.size === 1 && all[0].row.plan ? planName(all[0].row.plan, g.service) + ' 계정 ' + all.length + '개' : '계정 ' + all.length + '개';
    // 합친 몫은 쓴 양으로 말한다(막대와 같은 방향). 합칠 수 없으면(요금제가 섞임, 다른 계정 로그인 중) 말하지 않는다
    const pooledUsed = !one && !away.length && f.share !== null ? 100 - f.share : null;
    const share = pooledUsed === null ? '' : '합쳐서 ' + pooledUsed + '% 사용';
    // 계정 하나면 요약 문장과 그 이름표가 상태를 말한다. 머리의 붉은 말을 겹쳐 쓰지 않는다(카본 B4)
    const alarm = one ? '' : away.length ? countAlarm(f) : boardAlarm(f);
    // say: Claude 사용량 화면의 맨 위 한 문장(「새로운 한 주입니다. 주간 한도의 9%를 사용했습니다.」). hot이면 붉게 쓴다
    let say, hot = false, label;
    if (one) {
      // 계정 하나: 상태를 먼저 가른다. 막혔으면 막혔다는 말이 먼저이고 주간에 쓴 양은 줄에 있다(설계 검토 3)
      const a0 = rows[0], r = row(a0);
      if (r.tone === 'open') say = a0.projected && a0.g?.weekly?.guess ? '주간 한도 초기화 시각이 지났습니다.' : (r.pace?.day === 1 ? '새로운 한 주입니다. ' : '') + r.scope + '의 ' + r.pct + '를 사용했습니다.';
      else if (r.tone === 'held') { say = '5시간 한도로 잠깐 막혔습니다.'; hot = true; }
      else if (r.tone === 'out') { say = '이번 주 한도를 다 썼습니다.'; hot = true; }
      // 다시 로그인 · 못 읽음은 손볼 일이라 붉게 쓴다. 계정이 여럿일 때 붉은 「다시 로그인」과 같은 색이다(검수 P3)
      // 마지막 값을 흐리게 둔 못 읽은 줄(unread)도 머리 문장은 「읽지 못했습니다.」 그대로 붉게 쓴다
      else if (r.unread) { say = '읽지 못했습니다.'; hot = true; }
      else { say = r.away ? '다른 계정이 로그인되어 있습니다.' : r.note ? r.note + '.' : ''; hot = r.tone === 'fix'; }
      // 읽기 전 · 다른 계정 로그인 중인 계정은 손볼 일이 아니라 붉게 쓰지 않는다. 상태 말과 줄 글이 같은 말로 시작하면 줄 글만 읽는다(「다 씀, 다 씀 · …」가 되지 않게, Fable 최종 F6)
      const word = r.tone === 'held' ? '막힘' : r.tone === 'out' ? '다 씀' : '';
      const dup = !word || String(r.note || '').startsWith(word);
      // 화면 읽기에도 「현재: 7일 중 n일째」를 읽힌다. 막대와 눈금은 aria-hidden이라 이름표가 대신 말한다(검수 P3)
      const pace = r.pace ? '7일 중 ' + r.pace.day + '일째' : '';
      label = name + ' ' + [r.tone === 'open' ? r.scope + '의 ' + r.pct + ' 사용' : dup ? '' : word, r.note, r.unread ? r.pct : '', pace].filter(Boolean).join(', ') + '.';
    } else {
      // 계정 여럿: 지금 쓸 수 있는 계정 수가 먼저다. 모두 막혔으면 그 말을 붉게 쓰고, 손볼 계정이 섞였으면 붉은 말이 까닭을 잇는다(설계 검토 4)
      if (open.length) say = '계정 ' + all.length + '개 가운데 ' + open.length + '개를 지금 쓸 수 있습니다.' + (pooledUsed === null ? '' : ' 합쳐서 ' + pooledUsed + '%를 사용했습니다.');
      else if (f.kind === 'allOut' && !away.length) { say = '계정 ' + all.length + '개가 지금 모두 막혀 있습니다.'; hot = true; }
      else say = '지금 쓸 수 있는 계정이 없습니다.';
      label = name + ' 계정 ' + all.length + '개 가운데 ' + open.length + '개를 지금 쓸 수 있습니다.' + (share ? ' ' + share + '.' : '') + (alarm ? ' ' + alarm + '.' : '')
        + (away.length ? ' ' + away.length + '개는 다른 계정이 로그인되어 있습니다.' : '');
    }
    // 펼친 다 쓴 계정 줄에는 「다 씀 · 」을 되풀이하지 않는다. 접은 줄이 이미 「다 쓴 n개」라고 말한다(미학 맹검 11-24 3차).
    // 쓸 계정이 없어 다 쓴 계정 넷이 바로 보이는 칸에서는 빼지 않는다. 같은 칸에서 같은 상태가 두 꼴로 서지 않게(Fable 다시 검수 P2)
    const foldRows = folded.map(row).map(r => (r.tone === 'out' && open.length > 0 && foldLabel.startsWith('다 쓴') && r.note.startsWith('다 씀 · ') ? { ...r, note: r.note.replace('다 씀 · ', '') } : r));
    const credit = g.service === 'gemini' ? geminiCreditLine(prices, all.map(a => a.row), now) : apiCreditLine(prices, all.map(a => a.row), now);
    // sub는 이름 옆의 작은 글(Claude 사용량 화면의 「사용량 Ultra」)이고, 합친 몫은 요약 문장(say)이 말한다
    cols.push({ key: g.service, name, sub: [BOARD_SUB[g.service], plan].filter(Boolean).join(' · '), alarm, say, hot, credit, label: label + ' ' + credit.replace(/ · /g, ', ') + '.', urgent: g.service === focus,
      rows: rows.map(row), fold: folded.length ? { label: foldLabel, rows: foldRows } : null, ...(g.service === 'gemini' ? { flow: true } : {}) });
  }
  return cols.length ? { cols } : null;
}

/* ── 솔리오 보고(설계 11.3 · 설계 검토 6 · 7 · 8): 할 일을 중요한 차례로 ──
   첫 줄(lead)은 계정판이 이미 말하는 사실(모두 막힘, 절반 이상 막힘)을 되풀이하지 않고 할 일로 바꾼다.
   다시 열림과 초기화는 계정판의 작은 글에 있어 넣지 않는다. 첫 화면에는 첫 줄과 셋까지, 나머지는 상세내역 맨 위 */
export const REPORT_SHOWN = 3;
const HEAD_TAG = Object.freeze({ fix: ['지금', 'now'], allOut: ['지금', 'now'], trouble: ['지금', 'now'], runout: ['곧', 'now'], low: ['곧', 'now'], today: ['오늘', 'plan'], many: ['지금', 'info'], calm: ['지금', 'info'] });
/* 계정 이름이 비면(메일 · 키 끝자리 · 넣은 이름이 모두 없을 때) 문장에 빈칸을 두지 않는다(카본 B3) */
const who = a => a?.name || '이름 없는 계정';
/* 「…으로/로」: ㄹ 받침(한글 끝 글자, 1 · 7 · 8, 영문 l)은 「로」다(「fresh1로」, 「mail로」) */
const rieul = w => { const t = String(w || '').trim(), ch = t.slice(-1), c = ch.charCodeAt(0); if (c >= 0xac00 && c <= 0xd7a3) return (c - 0xac00) % 28 === 8; return /[178]$/.test(t) || /l$/i.test(t); };
const ro = w => (rieul(w) ? w + '로' : josa(w, ['으로', '로']));
export function briefReport(snapshot, groups, now, head, skip = []) {
  const prices = snapshot?.prices || null, said = new Set([...(head?.covers || []), ...skip]);
  const weekly = groups.filter(g => g.kind === 'weekly' && g.service);
  const [tag, tone] = head?.kind === 'bill' ? [head.day || '오늘', 'info'] : HEAD_TAG[head?.kind] || ['지금', 'info'];
  // 「손볼 계정이 더 있으면 상세내역에서 보입니다」는 옛 판의 말이다. 계정판에서는 손볼 계정이 모두 첫 화면에 보인다(카본 B7)
  let lead = { say: head?.say || '', then: String(head?.then || '').replace(' 손볼 계정이 더 있으면 상세내역에서 보입니다.', ''), tag, tone };
  const leadIds = new Set();
  const headG = weekly.find(g => g.service === head?.service) || null;
  const open = g => [...g.usable, ...g.projected].filter(a => !a.away);
  // 모두 막힌 서비스: 다른 서비스에 쓸 계정이 있으면 그 계정으로 일하라고 말한다
  if (head?.kind === 'allOut' && headG && serviceFacts(headG, prices).kind === 'allOut') {
    const first = headG.out[0], other = weekly.filter(g => g !== headG && open(g).length).sort((x, y) => ORDER_OF(x) - ORDER_OF(y))[0];
    if (other && first?.unblock) {
      const best = other.today || open(other).map(a => ({ a, v: shareOf(a, prices) ?? 0 })).sort((x, y) => y.v - x.v)[0].a;
      lead = { say: neun(svcName(headG)) + ' ' + spoken(first.unblock, now) + '에 다시 열립니다.', then: '그동안은 ' + svcName(other) + ' ' + ro(who(best)) + ' 일하세요.', tag: '지금', tone: 'now' };
      leadIds.add(best.row.id);
    }
  }
  // 절반 이상 막힌 서비스: 개수는 계정판에 있으니 이번 주 전망을 첫 줄로
  if (head?.kind === 'many' && headG) {
    const p = poolTimeline(snapshot, headG, now);
    // 결론을 에두르지 않는다. 「모두 막히지는 않습니다」 대신 「쓸 계정이 남습니다」(미학 맹검 11-24 3차)
    if (p) lead = { say: '지금 속도면 ' + neun(svcName(headG)) + ' ' + (p.forecast ? whenWords(p.forecast.untilAt, now, { withTime: true }) + '까지는 막히지 않습니다.' : '이번 주 내내 쓸 계정이 남습니다.'), then: '', tag: '이번 주', tone: 'info' };
  }
  const items = [];
  // 초기화권을 쓰면 지금 풀리는 서비스(모두 막혔고 하루 넘게 기다려야 할 때, passTip mode now, 설계 검토 7)
  for (const g of weekly) {
    const t = passTip(g, now);
    if (t?.mode !== 'now') continue;
    items.push({ key: 'pass-now:' + g.service, tag: '지금', tone: 'now', say: svcName(g) + ' 초기화권 ' + t.total + '장이 있습니다. 쓰면 지금 다시 열립니다.', then: t.release ? '쓰지 않으면 ' + spoken(t.release, now) + '까지 막혀 있습니다.' : '' });
  }
  // 맨 위가 말하지 않은 손볼 계정(다시 로그인, 못 읽음). 서비스마다 한 줄
  const headFix = ['fix', 'trouble'].includes(head?.kind) ? head.service : null;
  for (const g of groups) {
    if (!g.service || g.service === headFix) continue;
    const login = g.login.filter(a => !a.away), error = g.error.filter(a => !a.away);
    if (!login.length && !error.length) continue;
    // 다시 로그인과 못 읽음이 섞이면 둘을 나눠 말한다. 계정판 줄과 같은 말이다(카본 B1)
    const a = login[0] || error[0], n = login.length + error.length;
    const say = login.length && error.length ? svcName(g) + ' 계정 ' + login.length + '개는 다시 로그인해야 하고 ' + error.length + '개는 읽지 못했습니다.'
      : svcName(g) + ' ' + (n > 1 ? '계정 ' + n + '개는 ' : (a.name ? a.name + ' 계정은 ' : '계정 하나는 ')) + (login.length ? '다시 로그인해야 합니다' : '읽지 못했습니다') + '.';
    const then = '계정 관리에서 ' + (login.length && error.length ? '다시 로그인하고 연결을 확인합니다.' : login.length ? '다시 로그인합니다.' : '연결을 확인합니다.');
    items.push({ key: 'fix:' + g.service, tag: '지금', tone: 'now', say, then });
  }
  // 오늘 먼저 쓸 계정(24시간 안에 초기화되는데 20% 넘게 남은 계정). 맨 위나 첫 줄이 말한 계정은 빼고
  for (const g of groups) {
    const a = g.today;
    if (!a || said.has('reset:' + a.row.id) || leadIds.has(a.row.id)) continue;
    items.push({ key: 'today:' + a.row.id, tag: '오늘', tone: 'plan', say: '오늘은 ' + svcName(g) + ' ' + who(a) + '부터 쓰세요.', then: spoken(a.g.weekly.resetsAt, now) + '에 초기화되는데 ' + a.g.weekly.left + '%가 남았습니다.' });
  }
  // 계정판에 없는 일: 바닥 예측은 일주일 안이면, 결제 · 초기화권 · API 크레딧 만료 · Flow는 48시간 안이면. 종류를 먼저 거르고 기간을 자른다(설계 검토 8)
  const run = new Set();
  for (const s of briefSoon(snapshot, groups, now, [...said], 7 * DAY_MS).all) {
    if (said.has(s.key) || /^(unblock|reset):/.test(s.key)) continue;
    const isRun = s.key.startsWith('runout:');
    if (!isRun && s.at > now + SOON_MS) continue;
    if (isRun) { const svc = s.key.slice(7); if (svc === head?.service && ['runout', 'many'].includes(head?.kind)) continue; run.add(svc); }
    items.push({ key: s.key, tag: s.when, tone: isRun ? 'now' : 'info', say: s.say, then: '' });
  }
  // 다 쓴 계정이 있는데 일주일 안에 모두 막히지는 않는 서비스: 안심해도 된다고 한 줄
  for (const g of weekly) {
    if (run.has(g.service) || (g.service === head?.service && ['runout', 'many', 'allOut', 'fix'].includes(head?.kind))) continue;
    if (serviceFacts(g, prices).kind !== 'someOut') continue;
    const p = poolTimeline(snapshot, g, now);
    if (p && !p.forecast) items.push({ key: 'outlook:' + g.service, tag: '이번 주', tone: 'info', say: '지금 속도면 ' + neun(svcName(g)) + ' 이번 주 내내 쓸 계정이 남습니다.', then: '' });
  }
  return { lead, items };
}

/* 스냅숏에서 나오는 판(맨 위, 다가오는 일, 진단, 줄 안쪽 결론). 지금 출력은 따로 붙인다(briefLive).
   today는 solioToday의 결과다. ready일 때만 맨 위를 바꾼다. 줄을 접을지(fold)는 상태로 정한다(설계 검토 D9) */
const FOLD = new Set(['ready', 'stale', 'rereading', 'projected', 'first']);
export function solioBrief({ today, snapshot, memo = null } = {}, now = Date.now()) {
  if (!today || !snapshot || !FOLD.has(today.state) || !(today.rows && today.rows.length)) return null;
  const groups = briefGroups(snapshot, now);
  // 계정판은 스냅숏이 있으면 읽기 상태와 관계없이 선다(다시 찼을 것, 6시간 넘음, 다시 읽는 중, 처음 읽는 중). 보고는 다 읽었을 때만(설계 검토 2)
  if (today.state !== 'ready') return { fold: true, head: null, soon: null, diag: null, board: briefBoard(snapshot, groups, now), report: null, says: {}, memo };
  // 직접 넣은 구독만 있으면 읽을 것이 없고 맨 위 문장이 「아래 줄」을 가리킨다. 접지 않고 줄을 그대로 보인다(Fable 최종 F4)
  if (!groups.some(g => g.service)) return null;
  const head = briefHead(snapshot, groups, now, today);
  const soon = briefSoon(snapshot, groups, now, head.covers);
  const next = dailyDiag(memo, snapshot, groups, now);
  // 할 일이 없는 맨 위(「지금은 급한 일이 없습니다」)만 둘째 줄을 다가오는 일의 첫 줄로 채운다. 그 줄은 다가오는 일에서 뺀다.
  // 다른 갈래의 빈 둘째 줄에 다른 구독의 일정을 섞지 않는다(화면 검수 r2 A7)
  let then = head.then, list = soon, pulled = [];
  if (!then && head.pull && soon.all.length) {
    // 표 조각이 아니라 문장으로 쓴다(화면 검수 A7). 「지금 속도면」으로 시작하는 줄에는 「가장 먼저」를 붙이지 않는다
    const first = soon.all[0];
    then = first.key.startsWith('runout:') ? first.say : '가장 먼저 ' + first.say;
    pulled = [first.key];
    const rest = soon.all.slice(1);
    list = { all: rest, shown: rest.slice(0, SOON_SHOWN), more: Math.max(0, rest.length - SOON_SHOWN) };
  }
  const says = Object.fromEntries(groups.filter(g => g.service).map(g => [g.key, poolSay(snapshot, g, now)]).filter(([, s]) => s));
  const diag = { ...next.diag, cost: costLine(snapshot, now), when: diagWhen(next.at, now) };
  // 첫 화면은 계정판과 솔리오 보고다(11-24 유호님, 설계 11절). 문자판(briefDial)은 그리지 않는다. 셈과 시안은 남긴다.
  // 보고 첫 줄(lead)이 맨 위 한 가지를 대신한다. 계정판이 없으면(한도형 구독이 없음) 맨 위 한 가지 그대로다
  const board = briefBoard(snapshot, groups, now, head.service || null);
  const r = briefReport(snapshot, groups, now, { ...head, then }, pulled);
  const top = diag.items?.[0];
  // 오늘 진단의 가장 무거운 판정 한 줄. 「아직 모름」은 첫 화면에 두지 않는다
  // 「모자람」은 근거(4주 동안 몇 번 바닥났나)를 먼저 쓰고 값은 그다음 줄에. 근거 없이 값만 서면 붙인 권고처럼 읽혔다(쌍 맹검 11-24)
  // 꼬리표는 「4주 진단」이다. 지금 막혔다는 경보가 아니라 4주 기록의 판정이다(미학 맹검 11-24 3차)
  if (top && top.verdict !== 'young') r.items.push({ key: 'diag:' + top.key, tag: '4주 진단', tone: 'plan', name: top.name, word: top.word, say: top.verdict === 'short' && top.more ? top.say : '', then: [top.line || top.say, top.scope ? '(' + top.scope + ')' : ''].filter(Boolean).join(' ') });
  // 급한 줄(지금 · 곧)이 먼저, 그다음 오늘 할 일, 알림, 진단은 맨 끝이다. 넘친 줄이 급한 줄이 되지 않게(Fable 최종 F3)
  const rank = i => (i.key.startsWith('diag:') ? 3 : { now: 0, plan: 1 }[i.tone] ?? 2);
  r.items.sort((x, y) => rank(x) - rank(y));
  // 보고는 계정판과 한 짝이다. 계정판이 없으면(한도형 구독이 없음) 지금 판(맨 위 · 다가오는 일 · 진단)을 그대로 쓴다(카본 B8)
  const report = board ? { tag: r.lead.tag, tone: r.lead.tone, items: r.items, shown: r.items.slice(0, REPORT_SHOWN), more: Math.max(0, r.items.length - REPORT_SHOWN) } : null;
  const shownHead = board ? { say: r.lead.say, then: r.lead.then } : { say: head.say, then };
  return { fold: true, head: shownHead, soon: list, diag, board, report, says, memo: next };
}
