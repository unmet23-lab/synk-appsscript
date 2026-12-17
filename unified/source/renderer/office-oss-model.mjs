/* 개발부 「오픈소스」 작업 화면의 줄 자료(조사관_오픈소스_설계.md 9절, 시안 「나 받은편지함」 유호님 12-01).
   DOM이 없다. 본체 스냅숏(office-feature-oss.cjs snapshot)과 기능 업무 하나를 받아 화면이 그릴 꼴을 만든다.
   숫자 · 라이선스 꼬리표 · 「이 구절이 README에 있습니다」는 코드가 모은 칸에서만 온다. 조사관의 글은 where · how · gain · what · why뿐이다 */
import { linkOpenable } from './source-link-model.mjs';

export const OSS_FEATURE = 'oss';
export const attachesOss = dept => /개발/.test(String(dept?.name || ''));

export const OSS_SOURCE = Object.freeze({ github: 'GitHub', 'hf-model': '허깅페이스 모델', 'hf-space': '허깅페이스 Space' });
export const OSS_EFFORT = Object.freeze({ 하: '한나절', 중: '며칠', 상: '한 주 넘게' });
const COUNT = ['', '하나', '둘', '셋', '넷', '다섯', '여섯', '일곱', '여덟', '아홉', '열'];
const countWord = n => COUNT[n] || n + '개';
const TOOL = p => (p === 'codex' ? 'Codex' : 'Claude Code');
/* 본체가 실패 기록 없이 멈춘 까닭(업무의 reason, 설계 9.3 · 17.3). 로그인 · 구독 한도 · 도구 없음 */
const STOP_SAY = Object.freeze({
  LOGIN: p => `${TOOL(p)}에 로그인하면 조사합니다.`,
  LIMIT: () => '구독을 다 써서 다시 찰 때 조사합니다.',
  NO_CLI: p => `이 PC의 ${TOOL(p)}를 찾지 못했거나 판이 낮습니다. 새 판으로 올린 뒤 다시 눌러 주세요.`,
});
/* 받침이 있으면 참. 괄호 꼬리는 떼고 본다(「GitHub 뜨는 목록(주간)」 → 목록) */
const batchim = w => { const s = String(w).replace(/\([^)]*\)\s*$/, '').trim(), ch = s.charCodeAt(s.length - 1); return ch >= 0xAC00 && ch <= 0xD7A3 && (ch - 0xAC00) % 28 !== 0; };
/* 실패 기록의 까닭(본체 failed()의 말과 같다) */
export const OSS_FAIL_SAY = Object.freeze({
  COLLECT: 'GitHub와 허깅페이스에 닿지 못했습니다.', COLLECT_PROXY: '이 PC는 프록시를 거쳐 인터넷에 나가 읽지 못했습니다.',
  TIMEOUT: '조사가 20분을 넘겨 멈췄습니다.', AI: '조사관이 답하지 못했습니다.', ABOUT_EMPTY: '우리 일을 먼저 적어 주세요.', BROKEN: '설정 파일을 읽지 못했습니다.',
});
/* 동작의 거절 말(본체 act의 code) */
export const OSS_CODE_SAY = Object.freeze({
  ABOUT_EMPTY: '우리 일을 한 칸 이상 적어 주세요.', NOTICE: '보내기 안내를 확인한 뒤 다시 눌러 주세요.', NOT_FOUND: '그 카드를 찾지 못했습니다. 화면을 다시 읽었습니다.',
  PLAN_BLOCKED: '이 카드는 계획을 맡길 수 없습니다.', HIDDEN_FULL: '관심 없음이 가득 찼습니다. 되돌릴 것을 먼저 골라 주세요.', NOT_BROKEN: '설정 파일이 멀쩡해 지우지 않았습니다.',
  BUSY: '이미 조사하고 있습니다.', AUTH_CHANGED: '계정이 바뀌어 멈췄습니다.', NOT_AVAILABLE: '이 판에서는 쓸 수 없습니다.', STORAGE_FULL: '업무 기록이 가득 찼습니다.', VALUE: '적은 값을 확인해 주세요.',
  // 원문 열기(본체가 GitHub · 허깅페이스 페이지인지 보고 기본 브라우저로 연다)
  OFF_SOURCE: 'GitHub나 허깅페이스 주소가 아니라 열지 않았습니다.', OPEN_FAILED: '원문을 열지 못했습니다. 잠시 뒤 다시 눌러 주세요.',
});
export const ossCodeSay = code => (code && Object.hasOwn(OSS_CODE_SAY, code) ? OSS_CODE_SAY[code] : '하지 못했습니다. 잠시 뒤 다시 해 주세요.');
/* 원문 열기 단추를 세울 주소. 본체 open은 이 기능이 모으는 곳(GitHub와 허깅페이스, office-feature-oss.cjs OPEN_SOURCES)의 페이지를
   본체가 여는 꼴(source-link-model.mjs)일 때만 기본 브라우저로 연다. 다른 곳의 주소는 눌러도 열리지 않으니 단추를 세우지 않는다 */
export const OSS_OPEN_HOSTS = Object.freeze(['github.com', 'huggingface.co']);
export const ossOpenable = u => linkOpenable(u, OSS_OPEN_HOSTS);

const hm = t => { const d = new Date(t); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
const md = t => { const d = new Date(t); return `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const fmt = n => Number(n || 0).toLocaleString('en-US');
const RUNNING = new Set(['queued', 'running']);

/* 부서 줄의 기능 줄(사업계획서와 같은 꼴) */
export function ossLine(task) {
  if (!task) return { line: '우리 일에 쓸 만한 오픈소스를 골라 드립니다', when: '시작' };
  if (task.status === 'queued') return { line: '자리가 비면 조사합니다', when: '기다림' };
  if (task.status === 'running') return { line: '조사관이 쓸 만한 오픈소스를 고르는 중입니다', when: '조사 중' };
  if (task.status === 'completed') return { line: String(task.answer || '').split(/(?<=\.)\s/)[0].replace(/\.$/, '') || '조사를 마쳤습니다', when: hm(task.updatedAt) + ' 조사', alert: !!task.featureAlert };
  if (task.status === 'interrupted') return { line: '조사를 멈췄습니다', when: '열어 보기' };
  if (task.reason === 'LOGIN') return { line: `${TOOL(task.provider)}에 로그인하면 조사합니다`, when: '로그인 필요' };
  if (task.reason === 'LIMIT') return { line: '구독을 다 써서 다시 찰 때 조사합니다', when: '구독 한도' };
  if (task.reason === 'NO_CLI') return { line: `이 PC의 ${TOOL(task.provider)}를 찾지 못했습니다`, when: '열어 보기' };
  return { line: '이번에는 조사하지 못했습니다', when: '열어 보기' };
}

/* 숫자 한 줄. 코드가 모은 값만 쓴다 */
export function ossNumbers(c) {
  const n = c?.numbers || {};
  if (c?.source === 'github') {
    return [`★ ${fmt(n.stars)}`, n.weekStars ? `이번 주 +${fmt(n.weekStars)}` : '', n.dayStars ? `오늘 +${fmt(n.dayStars)}` : '',
      n.pushed ? `올림 ${String(n.pushed).slice(5, 10)}` : '', Number.isFinite(n.ageDays) && n.ageDays < 30 ? `만든 지 ${n.ageDays}일` : ''].filter(Boolean);
  }
  return [`♥ ${fmt(n.likes)}`, n.downloads ? `내려받기 ${fmt(n.downloads)}` : '', n.created ? `만든 날 ${String(n.created).slice(5, 10)}` : ''].filter(Boolean);
}
/* 「뜨는 것」 줄의 대표 숫자 하나. 이번 주 · 오늘 늘어난 별, 없으면 별 수. 허깅페이스는 내려받기, 없으면 좋아요 */
export function ossHotNumber(h) {
  const n = h?.numbers || {};
  if (h?.source === 'github') return n.weekStars ? `이번 주 +${fmt(n.weekStars)}` : n.dayStars ? `오늘 +${fmt(n.dayStars)}` : `★ ${fmt(n.stars)}`;
  return n.downloads ? `내려받기 ${fmt(n.downloads)}` : `♥ ${fmt(n.likes)}`;
}
/* 꼬리표: 라이선스(출처 함께), 이 PC에서 무거움, 새 계정, 들어가는 일 */
export function ossTags(c) {
  const L = c?.license || {}, out = [];
  out.push({ kind: L.label === '상업 이용 됨' ? 'ok' : '', mono: L.name || '적힌 라이선스 없음', text: L.label || '확인 필요', title: L.says || '' });
  if (Number.isFinite(c?.heavyGb)) out.push({ kind: '', text: '이 PC에서 무거움', mono: c.heavyGb + 'GB', title: 'README에 적힌 그래픽 메모리가 이 PC보다 큽니다' });
  if (c?.owner === 'new' || c?.owner === 'unknown') out.push({ kind: '', text: c.owner === 'new' ? '새 계정' : '주인 계정 모름', mono: '', title: '' });
  if (c?.effort && OSS_EFFORT[c.effort]) out.push({ kind: '', text: '들어가는 일 · ' + OSS_EFFORT[c.effort], mono: '', title: '' });
  return out;
}
/* 목록 줄 오른쪽의 상태 */
export function ossStatus(c, { hidden = false, planned = false } = {}) {
  if (hidden) return { text: '관심 없음', can: false };
  if (planned) return { text: '맡김', can: false };
  const young = Number.isFinite(c?.numbers?.ageDays) ? `만든 지 ${c.numbers.ageDays}일` : '새 저장소';
  const text = { ok: '맡길 수 있음', young, license: '라이선스 확인 필요', owner: '주인 계정 확인 필요', level1: '가볍게 고름' }[c?.plan] || '';
  return { text, can: c?.plan === 'ok' };
}

/* 맨 위 두 줄. 관심 없음으로 접은 것은 세지 않는다 */
export function ossSummary(read, hidden = new Set(), deptName = '') {
  const fit = (read?.fit || []).filter(c => !hidden.has(c.id));
  // 이번에 권한 것을 손님이 모두 접었으면 그 사실을 말한다. 되돌리기는 아래 「관심 없음」에 있다
  if (!fit.length && (read?.fit || []).length) return ['권한 것을 모두 관심 없음으로 접었습니다.', '아래 「관심 없음」에서 되돌릴 수 있습니다.'];
  if (!fit.length) {
    return (read?.hot || []).length ? ['이번에는 새로 권할 것이 없습니다.', '지난번에 권한 것과 관심 없음은 빼고 골랐습니다. 지금 뜨는 것만 아래에 있습니다.'] : ['이번에는 새로 권할 것이 없습니다.', '지난번에 권한 것과 관심 없음은 빼고 골랐습니다.'];
  }
  const heavy = fit.filter(c => Number.isFinite(c.heavyGb)).length;
  const head = `우리 일에 쓸 만한 것이 ${countWord(fit.length)} 있습니다.`;
  const tail = !heavy ? '' : heavy === fit.length ? (fit.length === 1 ? ' 이 PC에서 무겁습니다.' : ' 모두 이 PC에서 무겁습니다.') : ` ${countWord(heavy)}${heavy === 1 || !COUNT[heavy] ? '는' : '은'} 이 PC에서 무겁습니다.`;
  // 부서 이름은 사무실 판의 이름이다. 이름을 바꾼 부서도 이 화면에 들어온다(Fable 최종 F1, oss-used-screen)
  return [head + tail, `맨 위 것부터 읽고, 쓸 만하면 ${deptName || '이 부서'}에 계획을 맡기세요.`];
}

/* 조사 중 다섯 칸. 지금 칸은 본체가 보낸 제목을 그대로 쓴다 */
const STEP_DONE = ['후보를 모았습니다', '걸렀습니다', '조사관이 골랐습니다', 'README를 읽었습니다', '썼습니다'];
const STEP_WAIT = ['후보를 모읍니다', '거릅니다', '조사관이 고릅니다', 'README를 읽습니다', '조사관이 씁니다'];
export function ossSteps(progress, level = 2) {
  const part = Number.isInteger(progress?.part) ? progress.part : 0;
  const n = level === 1 ? 3 : 5;
  return Array.from({ length: n }, (_, i) => {
    const k = i + 1;
    if (k < part) return { text: STEP_DONE[i], state: 'done' };
    if (k === part) return { text: String(progress.title || STEP_WAIT[i]), state: 'now' };
    return { text: STEP_WAIT[i], state: '' };
  });
}

/* 가장 새 실패가 가장 새 성공보다 뒤면 그 까닭 한 줄 */
export function ossFailLine(snap, task = null) {
  // 업무가 실패 기록 없이 멈췄고 그 뒤의 결과나 기록이 없으면 업무의 까닭을 쓴다(Fable F3)
  const t = task && (task.status === 'failed' || task.status === 'interrupted') ? task : null, tAt = Number(t?.updatedAt) || 0;
  if (t && tAt && !(snap?.read?.at >= tAt) && !(snap?.last?.at >= tAt)) {
    // 본체가 실패를 기록한 조사는 업무가 「완료」로 끝난다. 「실패」 업무는 기록 없이 멈춘 것이라 까닭을 몰라도 한 줄을 쓴다(Fable FA2)
    const say = STOP_SAY[t.reason]?.(t.provider) || (t.status === 'interrupted' ? '조사가 중간에 멈췄습니다. 「지금 조사」를 다시 눌러 주세요.' : '이번에는 조사하지 못했습니다. 잠시 뒤 다시 눌러 주세요.');
    if (say) return `${md(tAt)} ${hm(tAt)} · ${say}`;
  }
  const l = snap?.last;
  if (!l || l.status !== 'failed') return '';
  const code = l.reason === 'COLLECT' && l.proxy ? 'COLLECT_PROXY' : l.reason;
  return `${md(l.at)} ${hm(l.at)} · ${OSS_FAIL_SAY[code] || '이번에는 조사하지 못했습니다.'}`;
}

/* 이번 조사가 덜 읽은 곳(본체 read.collected, 설계 9.3). GitHub 한도면 다시 차는 때, 일부만 모았으면 못 읽은 곳 이름 */
export function ossCollectLine(read) {
  const c = read?.collected || {};
  if (c.githubLimited) return Number.isFinite(c.limitedUntil) ? `GitHub가 한 시간 몫을 다 써서 ${hm(c.limitedUntil)}까지 허깅페이스와 뜨는 목록만 봤습니다.` : 'GitHub 한도로 이번에는 GitHub 저장소를 권하지 못했습니다.';
  const missed = Array.isArray(c.missed) ? c.missed.filter(x => typeof x === 'string' && x) : [];
  if (!missed.length) return '';
  return `${missed.join(', ')}${batchim(missed[missed.length - 1]) ? '은' : '는'} 이번에 읽지 못했습니다.`;
}
/* 본체가 알리는 것. state-reset은 추천 기록 파일이 깨져 새로 적기 시작한 것이다 */
export const ossNoticeLine = snap => (snap?.notice === 'state-reset' ? '추천 기록을 읽지 못해 새로 적기 시작했습니다. 지난번에 권한 것이 다시 보일 수 있습니다.' : '');

/* 어느 화면인가: loading · error · broken · start · run · none · result */
export function ossStage(snap, task, { settings = false } = {}) {
  if (!snap) return 'loading';
  if (snap.ok === false) return 'error';
  if (snap.broken) return 'broken';
  if ((task && RUNNING.has(task.status)) || snap.progress) return 'run';
  if (settings || !snap.read) return 'start';
  const hidden = new Set(snap.list?.hidden || []);
  return (snap.read.fit || []).some(c => !hidden.has(c.id)) ? 'result' : 'none';
}

/* 고른 카드: 남은 것 가운데 고른 id, 없으면 첫 카드. J K는 관심 없음도 지나간다(되돌릴 수 있게) */
export function ossPick(fit, cur) {
  const list = Array.isArray(fit) ? fit : [];
  return list.find(c => c.id === cur) || list[0] || null;
}
export function ossStep(fit, cur, dir) {
  const list = Array.isArray(fit) ? fit : [];
  if (!list.length) return null;
  const i = Math.max(0, list.findIndex(c => c.id === cur));
  return list[Math.max(0, Math.min(list.length - 1, i + dir))].id;
}
export const ossShortName = id => String(id || '').replace(/^(?:gh|hf:model|hf:space):/, '');

/* ── 둘째 판: 사업계획서에서 우리 일 가져오기(설계 8.1절). 본체 snapshot.plan을 받는다 ── */
const norm = v => String(v ?? '').replace(/\s+/g, ' ').trim();
const planName = n => { const s = norm(n); return s.length > 40 ? s.slice(0, 39) + '…' : s; };
const monthDay = t => { const d = new Date(t); return `${d.getMonth() + 1}월 ${d.getDate()}일`; };
/* 세 칸 위의 한 줄. go가 참이면 「사업계획서 넣기」 단추를 함께 둔다 */
export function ossPlanLine(plan) {
  const name = planName(plan?.name), when = Number.isFinite(plan?.at) ? monthDay(plan.at) + '에 읽은 ' : '';
  const which = name ? `사업계획서 「${name}」` : '사업계획서';
  if (plan?.state === 'ok') return { text: `${when}${which}에서 우리 일을 가져옵니다. 고친 칸은 계획서가 바뀌어도 그대로 둡니다.`, go: false };
  if (plan?.state === 'empty') return { text: `${when}${which}에서 우리 일을 찾지 못했습니다. 세 칸을 직접 적어 주세요.`, go: false };
  if (plan?.state === 'failed') return { text: '사업계획서 읽은 결과를 열지 못했습니다. 세 칸을 직접 적어 주세요.', go: false };
  return { text: '사업계획서를 넣으면 세 칸을 채워 드립니다. 직접 적어도 됩니다.', go: true };
}
/* 칸 아래의 한 줄: 계획서의 어디서 왔는지, 손님이 고쳤는지, 계획서에 없었는지. 계획서에서 가져온 것이 없으면 null.
   revert가 참이면 「계획서 글로 되돌리기」를 함께 둔다. 칸의 글이 바뀔 때마다 화면이 다시 부른다 */
export function ossFieldNote(k, text, plan) {
  if (plan?.state !== 'ok' || !['work', 'make', 'tools'].includes(k)) return null;
  const p = norm(plan.about?.[k]), t = norm(text);
  if (p && t === p) {
    const f = plan.from?.[k] || {};
    const said = f.kind === 'label' && f.label ? `계획서의 「${f.label}」에서 가져왔습니다.` : f.kind === 'tools' ? '계획서에 나온 도구 이름을 모았습니다.' : f.kind === 'title' ? '계획서 제목에서 가져왔습니다.' : '계획서 본문에서 가져왔습니다.';
    return { kind: 'plan', text: said, revert: false };
  }
  if (p) return { kind: 'own', text: '직접 고친 글입니다. 계획서가 바뀌어도 그대로 둡니다.', revert: true };
  return t ? { kind: 'own', text: '직접 적은 글입니다.', revert: false } : { kind: 'none', text: '계획서에서 찾지 못했습니다.', revert: false };
}

/* 솔리오 첫 화면 「한 번에 처리」의 할 일 꼴(bizplanTodoItems와 같은 모양). snap: 오픈소스 기능 스냅숏 하나(office featureSnapshot).
   - oss:<부서>:broken          설정 파일이 깨져 조사할 수 없다
   - oss:<부서>:about           우리 일이 비어 조사할 수 없다(조사한 적이 있거나 안내를 본 부서만, 계획서도 비었을 때)
   - oss:<부서>:fail:<기록 id>  가장 새 조사가 실패했다(모으지 못함 · 시간 넘김 · 조사관 답 없음)
   - oss:<부서>:read:<결과 id>  아직 보지 않은 결과에 쓸 만한 것이 있다. 계획 맡기기를 기다리는 수를 함께 말한다
   조사 중에는 아무것도 내지 않는다. 카드의 단추는 사무실의 그 부서 오픈소스 화면을 연다 */
export function ossTodoItems(snap, now = Date.now()) {
  if (!snap || snap.ok === false || typeof snap.departmentId !== 'string' || !snap.departmentId || snap.progress) return [];
  const dept = snap.departmentId, base = 'oss:' + dept + ':';
  const since = t => (Number.isFinite(t) && t <= now ? t : null);
  const open = label => ({ id: 'open', label, kind: 'go', run: { prog: 'office', office: { act: 'feature-open', key: 'd:' + dept, arg: OSS_FEATURE } } });
  const seen = label => ({ id: 'done', label, kind: 'mark' });
  if (snap.broken) return [{ key: base + 'broken', src: 'oss', where: '오픈소스', since: null, say: '오픈소스 설정 파일을 읽지 못했습니다.', then: '오픈소스에서 지우고 처음부터 하면 다시 고를 수 있습니다.',
    todo: '오픈소스 설정 다시 고르기', todoLine: '설정 파일을 읽지 못했습니다. 오픈소스에서 지우고 처음부터 하면 다시 고를 수 있습니다.', acts: [open('오픈소스에서 보기')] }];
  const out = [];
  const about = snap.list?.about || {}, empty = !['work', 'make', 'tools'].some(k => norm(about[k]));
  const l = snap.last;
  if (empty && (l?.reason === 'ABOUT_EMPTY' || snap.read || snap.list?.noticed)) {
    const none = !snap.plan || snap.plan.state === 'none', then = none ? '사업계획서를 넣으면 세 칸을 채워 드립니다. 직접 적어도 됩니다.' : '무슨 일을 하는지 세 칸 가운데 한 칸 이상 적어 주세요.';
    out.push({ key: base + 'about', src: 'oss', where: '오픈소스', since: l?.reason === 'ABOUT_EMPTY' ? since(l.at) : null,
      say: '오픈소스 조사관이 우리 일을 몰라 고르지 못합니다.', then, todo: '오픈소스 조사관에게 우리 일 알려 주기', todoLine: '우리 일을 몰라 쓸 만한 것을 고르지 못합니다. ' + then,
      acts: [open('우리 일 적기'), ...(none ? [{ id: 'plan', label: '사업계획서 넣기', kind: 'go', run: { bizplan: {} } }] : [])] });
  }
  if (l && l.status === 'failed' && ['COLLECT', 'TIMEOUT', 'AI'].includes(l.reason) && typeof l.id === 'string') {
    const why = OSS_FAIL_SAY[l.reason === 'COLLECT' && l.proxy ? 'COLLECT_PROXY' : l.reason];
    out.push({ key: base + 'fail:' + l.id, src: 'oss', where: '오픈소스', since: since(l.at), say: '오픈소스 조사가 멈췄습니다.', then: why + ' 「지금 조사」를 다시 눌러 주세요.',
      todo: '오픈소스 조사 다시 하기', todoLine: '조사가 멈췄습니다. ' + why + ' 「지금 조사」를 다시 눌러 주세요.',
      acts: [open('오픈소스에서 다시 조사'), seen('봤어요')] });
  }
  const r = snap.read;
  if (r && snap.unseen && typeof r.id === 'string') {
    const hidden = new Set(snap.list?.hidden || []);
    const fit = (r.fit || []).filter(c => c && !hidden.has(c.id)), can = fit.filter(c => c.plan === 'ok').length;
    if (fit.length) {
      // 하나만 골랐으면 「가운데 · 모두 · 맨 위 것부터」를 쓰지 않는다(카본 A3).
      // 고른 것이 모두 맡길 수 있으면 「가운데 둘이 … 모두 둘을 골랐습니다」처럼 같은 수를 두 번 말하지 않는다(12-03 첫 화면 카드)
      const n = countWord(fit.length), m = countWord(can), one = fit.length === 1, all = can === fit.length;
      const say = can ? (one ? '조사관이 고른 오픈소스 하나가 계획 맡기기를 기다립니다.' : all ? `조사관이 고른 오픈소스 ${m}${batchim(m) ? '이' : '가'} 계획 맡기기를 기다립니다.` : `조사관이 고른 오픈소스 가운데 ${m}${batchim(m) ? '이' : '가'} 계획 맡기기를 기다립니다.`)
          : `조사관이 우리 일에 쓸 만한 오픈소스를 ${n} 골랐습니다.`;
      const then = can ? (one ? '읽어 보고 쓸 만하면 계획을 맡기세요.' : all ? '맨 위 것부터 읽고 쓸 만하면 계획을 맡기세요.' : `모두 ${n}${batchim(n) ? '을' : '를'} 골랐습니다. 맨 위 것부터 읽고 쓸 만하면 계획을 맡기세요.`)
          : one ? '읽어 보세요. 이번에는 바로 맡길 수 없습니다.' : '맨 위 것부터 읽어 보세요. 이번에는 바로 맡길 수 있는 것이 없습니다.';
      out.push({ key: base + 'read:' + r.id, src: 'oss', where: '오픈소스', since: since(r.at), say, then, todo: '쓸 만한 오픈소스 읽어 보기', todoLine: say + ' ' + then,
        acts: [open('오픈소스에서 보기'), seen('봤어요')] });
    }
  }
  return out;
}
