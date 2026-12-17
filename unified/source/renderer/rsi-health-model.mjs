// 솔리오 「시스템 건강」(2026-12-02)의 방을 본체의 요약에서 만든다. DOM이 없다.
// 요약은 desktop/src/rsi-health.cjs가 %LOCALAPPDATA%\synk\rsi에서 읽는다(계기판 스냅샷, 무인 실행 기록, 멈춤 · 꺼둠, 교훈, 제안 결정).
// 이 모델은 요약의 글을 믿지 않는다. 아는 칸만 받아 보이지 않는 글자를 빼고 길이를 자르고, 가운뎃점과 줄표를 쉼표로 바꾼다.
// 화면 글은 솔리오 검정 구의 합니다체로 쓰고, 화면은 모두 textContent로만 넣는다.
// 돌려주는 꼴은 계정 건강(sns-health-model.mjs)과 같고 위 단추(acts)와 알림 한 줄(note)이 더 있다:
//   { visible, say, then, when, scope, stale, unchecked, problem, note, acts:[{ act, label, arg?, primary?, disabled? }], rows:[{ key, nm, mid, val, when, now, unread, more }] }
// unchecked는 원격 기준을 확인하지 못한 채 잰 판(요약 latest.원격미확인)이다. 결론과 잰 때 줄이 확인을 부탁한다.
// 줄 안쪽(more)의 꼴: ['say' | 'note' | 'head' | 'text', 글] · ['row', 이름, 가운데, 값, 오른쪽, 강조] · ['gauge', 이름, 0~100, 값, 오른쪽]
//   ['acts', [[이름, 동작, 인자, 표시]], 앞 글] — 동작은 rsi-decide(인자 「제안번호|결정|본 결정 때」)와 rsi-revert(인자 커밋 40자리)뿐이다.
// problem은 계기판 파일을 하나도 읽지 못한 까닭(VERSION · UNREADABLE · TOO_LARGE)이다. 그때 결론은 「아직 잰 계기판이 없습니다」 대신 그 까닭을 말한다.
//   표시 'warn'은 한 번 더 누르면 되는 단추(되돌리기 확인), 'off'는 지금 누를 수 없는 단추다.
// 되돌리기는 두 번 누른다. 첫 누름은 컨트롤러가 그 커밋을 「확인 중(armed)」으로 두고, 이 모델이 단추 이름을 바꿔 다시 누르게 한다.
import { monthDay, stamp, rowSpeech } from './site-visits-model.mjs';

export { rowSpeech };
export const RSI_HEALTH_NAME = '시스템 건강';
export const SUPPORTED_SUMMARY = 1;
/* 되돌리기의 첫 누름이 기다리는 시간(ms). 지나면 다시 처음부터 두 번 눌러야 한다 */
export const RSI_ARM_MS = 8000;
export const LIMITS = Object.freeze({ cell: 120, head: 300, text: 600, proposals: 12, runs: 15, lessons: 10, trend: 14 });
export const RSI_DECISIONS = Object.freeze(['승인', '보류', '안 함']);
const STALE_DAYS = 2; // 계기판이 이보다 오래면 결론 앞에 그것을 말한다. 새벽 회차가 날마다 잰다
const DAY = 864e5;
const COMMIT = /^[0-9a-f]{40}$/;
/* 제안 번호: 16자리 hex나 마침표 없는 4~64자 안전한 열쇠. API 키 꼴과 객체 꼴을 바꾸는 이름은 받지 않는다(본체 validId, preload와 같다) */
const DECISION_ID = /^(?:[0-9a-f]{16}|[A-Za-z0-9:_-]{4,64})$/;
const SECRET_ID = /(?:^|[^A-Za-z0-9])(?:sk-|gh[pousr]_|AKIA|AIza|xox)/;
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const validId = id => typeof id === 'string' && DECISION_ID.test(id) && !SECRET_ID.test(id) && !FORBIDDEN_KEYS.has(id);
const REVERTIBLE = Object.freeze(['올림', '유지']);
/* 실행 상태 → [줄의 짧은 값, 문장 끝]. 모르는 상태는 그 낱말을 그대로 쓴다 */
const RUN_WORDS = Object.freeze({
  올림: ['반영', '정리한 문서를 반영했습니다'],
  유지: ['유지', '7일 검증을 넘어 그대로 두었습니다'],
  되돌림: ['되돌림', '7일 검증에서 나빠져 되돌렸습니다'],
  수동되돌림: ['직접 되돌림', '직접 되돌렸습니다'],
  '못 고침': ['못 고침', '고치지 못했습니다'],
  수정안함: ['제안만', '고칠 것 없이 제안만 남겼습니다'],
  '도는 중': ['도는 중', '지금 돌고 있습니다'],
  끊김: ['끊김', '중간에 끊겼습니다'],
  되돌리는중: ['되돌리는 중', '되돌리는 중입니다'],
  되돌림중단: ['되돌리다 멈춤', '되돌리다 멈췄습니다'],
  되돌리기실패: ['되돌리기 실패', '되돌리기에 실패했습니다'],
  미검증종료: ['판정 없음', '7일 검증 자료가 모자라 판정 없이 닫았습니다'],
});
const RUN_ATTENTION = new Set(['끊김', '되돌림중단', '되돌리기실패']);
const DECIDED = Object.freeze({ 승인: '승인으로', 보류: '보류로', '안 함': '안 함으로' });
const COLLECT_WORDS = Object.freeze({ 실패: '실패', 지연: '늦어짐', 기록없음: '기록 없음', 파일없음: '파일 없음' });

const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const isNum = value => typeof value === 'number' && Number.isFinite(value);
const num = n => Number(n || 0).toLocaleString('ko-KR');
/** 보이지 않는 글자와 글 방향을 뒤집는 글자의 구간(코드 값). 소스에 그 글자를 직접 쓰지 않으려고 숫자로 둔다 */
const HIDDEN = [[0x00, 0x1f], [0x7f, 0x9f], [0x200b, 0x200f], [0x2028, 0x202e], [0x2066, 0x2069], [0xfeff, 0xfeff]];
const hidden = code => HIDDEN.some(([from, to]) => code >= from && code <= to);
const SPACE = new Set([0x09, 0x0a, 0x0b, 0x0c, 0x0d]);
/* 가운뎃점(· • ‧ ・)과 줄표(— – ―). 화면 문장에는 쉼표로 바꿔 넣는다 */
const DOT = /\s*[\u00b7\u2022\u2027\u30fb]\s*/g;
const DASH = /\s*[\u2013\u2014\u2015]\s*/g;
/** 요약에서 온 글 — 글이 아니면 빈 글. 보이지 않는 글자를 빼고, 가운뎃점과 줄표를 쉼표로 바꾸고, 길이를 자른다(글자 하나를 반으로 자르지 않는다) */
export function clean(s, max = LIMITS.cell) {
  const raw = typeof s === 'string' ? s : isNum(s) ? String(s) : '';
  let text = '';
  for (const ch of raw) {
    const code = ch.codePointAt(0);
    if (SPACE.has(code)) text += ' ';
    else if (!hidden(code)) text += ch;
  }
  text = text.replace(DOT, ', ').replace(DASH, ', ').replace(/(?:,\s*){2,}/g, ', ').replace(/\s+/g, ' ').replace(/^\s*,\s*|\s*,\s*$/g, '').trim();
  let out = '';
  for (const ch of text) {
    if (out.length + ch.length > max) break;
    out += ch;
  }
  return out.trim();
}
const dayText = ymd => (typeof ymd === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(ymd) ? `${Number(ymd.slice(5, 7))}월 ${Number(ymd.slice(8, 10))}일` : '');
const commit8 = c => (typeof c === 'string' && COMMIT.test(c) ? c.slice(0, 8) : '');
const paths = (list, max = 3) => (Array.isArray(list) ? list : []).map(p => clean(p, 80)).filter(Boolean).slice(0, max).join(', ');
const runWords = state => RUN_WORDS[state] || [clean(state, 12) || '알 수 없음', `${clean(state, 20) || '알 수 없는'} 상태입니다`];
const pct = v => (isNum(v) ? Math.max(0, Math.min(100, Math.round(v))) : 0);
const counted = (v, unit) => (isNum(v) ? `${num(v)}${unit}` : '확인 못 함');

/* 화면이 본 결정 때: 40자 안의 날짜 글이면 그대로, 아니면 결정 없음(null) */
const seenAt = value => (typeof value === 'string' && value.length <= 40 && Number.isFinite(Date.parse(value)) ? value : null);
/**
 * 결정 단추의 인자: 「제안번호|결정|본 때」. 지우기는 결정이 빈 글이다. 본 때는 단추를 그릴 때 화면이 본 그 제안의 결정 때이고,
 * 결정이 없었으면 빈 글이다. 본체가 잠금 안의 최신 파일과 견주어, 그사이 다른 곳이 바꿨으면 덮지 않는다(CHANGED)
 */
export function decisionArg(id, status, decidedAt = null) { return `${id}|${status}|${seenAt(decidedAt) ?? ''}`; }
/** 단추에서 온 인자를 되읽는다: { id, status, expectedDecidedAt(본 때 · 결정 없음은 null) }. 꼴이 틀리면 null */
export function parseDecisionArg(arg) {
  if (typeof arg !== 'string') return null;
  const parts = arg.split('|');
  if (parts.length !== 3) return null;
  const [id, status, seen] = parts;
  if (!validId(id) || !(status === '' || RSI_DECISIONS.includes(status))) return null;
  if (seen !== '' && seenAt(seen) === null) return null;
  return { id, status, expectedDecidedAt: seen === '' ? null : seen };
}
/** 지금 읽은 요약에서 되돌릴 수 있는 커밋(자동 반영 상태 올림 · 유지). 컨트롤러가 누른 단추를 다시 확인할 때 쓴다 */
export function rsiRevertible(result) {
  const out = new Set();
  const runs = result?.ok === true && result.available === true && Array.isArray(result.summary?.runs) ? result.summary.runs : [];
  for (const r of runs.slice(0, LIMITS.runs)) if (isObject(r) && REVERTIBLE.includes(r.상태) && typeof r.커밋 === 'string' && COMMIT.test(r.커밋)) out.add(r.커밋);
  return out;
}

/** 단추를 누른 뒤 위에 잠깐 서는 한 줄 */
export function rsiActionNotice(action, result) {
  const ok = result?.ok === true, code = typeof result?.code === 'string' ? result.code : '';
  if (ok) {
    return {
      'rsi-refresh': '방금 계기판을 다시 쟀습니다.',
      'rsi-pause': '자동 개선을 일시 정지했습니다. 다시 켤 때까지 무인 실행이 돌지 않습니다.',
      'rsi-resume': '자동 개선을 다시 켰습니다. 다음 새벽 점검부터 이어 갑니다.',
      'rsi-decide': '결정을 저장했습니다.',
      'rsi-revert': '되돌렸습니다. 자동 개선은 멈춤 상태가 되었으니 확인한 뒤 다시 켜 주세요.',
    }[action] || '';
  }
  if (code === 'BUSY') return '다른 일을 하는 중입니다. 끝난 뒤 다시 눌러 주세요.';
  if (code === 'SCRIPT_MISSING') return action === 'rsi-revert' ? '되돌리기 도구를 이 PC에서 찾지 못했습니다.' : '계기판을 재는 도구를 이 PC에서 찾지 못했습니다.';
  if (code === 'NODE_MISSING') return '이 PC에서 Node.js를 찾지 못해 도구를 띄우지 못했습니다.';
  if (code === 'TIMEOUT') return action === 'rsi-revert' ? '되돌리기가 제시간에 끝나지 않았습니다. 실행 기록을 다시 확인해 주세요.' : '재는 데 1분이 넘게 걸려 멈췄습니다. 잠시 뒤 다시 눌러 주세요.';
  if (code === 'PENDING_REVERT') return '되돌리기 기록을 맞추는 중이라 아직 다시 켤 수 없습니다. 다음 새벽 점검이 끝난 뒤 다시 눌러 주세요.';
  if (code === 'STOP_UNREADABLE') return '멈춤 기록 파일을 읽을 수 없어 다시 켜지 못했습니다. 파일을 확인해 주세요.';
  if (code === 'CHANGED') return '다른 곳에서 판단이 먼저 바뀌어 화면을 새로 고쳤습니다.';
  if (action === 'rsi-decide' && code === 'TOO_LARGE') return '결정 파일이 너무 커서 저장하지 않았습니다. 있던 결정은 그대로 두었습니다.';
  if (action === 'rsi-decide' && code === 'UNREADABLE') return '결정 파일을 읽지 못해 저장하지 않았습니다. 있던 결정은 그대로 두었습니다.';
  if (code === 'NOT_REVERTIBLE') return '이 커밋은 되돌릴 수 있는 자동 반영 기록에 없습니다.';
  if (code === 'NOT_ALLOWED' || code === 'SIGN_IN_REQUIRED') return '이 계정으로는 바꿀 수 없습니다.';
  if (action === 'rsi-revert') {
    const why = clean(result?.outcome?.이유, LIMITS.cell);
    return why ? `되돌리지 못했습니다. 도구가 남긴 이유는 「${why}」입니다.` : '되돌리지 못했습니다.';
  }
  return {
    'rsi-refresh': '계기판을 다시 재지 못했습니다. 잠시 뒤 다시 눌러 주세요.',
    'rsi-pause': '일시 정지하지 못했습니다. 잠시 뒤 다시 눌러 주세요.',
    'rsi-resume': '다시 켜지 못했습니다. 잠시 뒤 다시 눌러 주세요.',
    'rsi-decide': '결정을 저장하지 못했습니다. 잠시 뒤 다시 눌러 주세요.',
  }[action] || '하지 못했습니다.';
}

/* ── 줄 다섯 ── */

function proposalsRow(s, busy) {
  const list = (Array.isArray(s.proposals) ? s.proposals : []).filter(isObject).slice(0, LIMITS.proposals)
    .map(p => {
      const id = validId(p.id) ? p.id : '';
      const d = isObject(p.decision) && RSI_DECISIONS.includes(p.decision.status) ? p.decision : null;
      return { id, area: clean(p.영역, 30), title: clean(p.제목, LIMITS.head), gain: clean(p.이득, LIMITS.text), basis: clean(p.근거, LIMITS.text), ask: clean(p.질문, LIMITS.head), decision: d, from: p.from === 'run' ? 'run' : 'snapshot' };
    })
    .filter(p => p.id && p.title);
  const waiting = list.filter(p => !p.decision).length, decided = list.length - waiting;
  const off = busy ? 'off' : '';
  const more = [];
  if (!list.length) more.push(['say', '아직 올라온 재설계 제안이 없습니다.'], ['note', '계기판이 큰 손질 거리를 찾거나 무인 실행이 제안을 남기면 여기에 올라옵니다.']);
  else more.push(['say', waiting ? `결정을 기다리는 제안이 ${num(waiting)}건 있습니다. 하나씩 승인하거나 보류하거나 하지 않기로 골라 주세요.` : '올라온 제안을 모두 정했습니다. 정한 것은 지우고 다시 고를 수 있습니다.']);
  list.forEach((p, i) => {
    more.push(['head', `제안 ${i + 1}${p.area ? `, ${p.area}` : p.from === 'run' ? ', 무인 실행' : ''}`]);
    more.push(['say', p.title]);
    if (p.gain) more.push(['text', `얻는 것: ${p.gain}`]);
    if (p.basis) more.push(['text', `근거: ${p.basis}`]);
    more.push(['note', p.ask || '이대로 진행할까요?']);
    // 단추마다 지금 화면이 본 결정 때를 싣는다. 그사이 동기화나 다른 창이 바꿨으면 본체가 덮지 않고 최신 판을 돌려준다
    const seen = seenAt(p.decision?.decidedAt);
    if (p.decision) {
      const at = p.decision.decidedAt ? ` (${monthDay(p.decision.decidedAt)})` : '';
      more.push(['acts', [['지우기', 'rsi-decide', decisionArg(p.id, '', seen), off]], `${DECIDED[p.decision.status]} 정했습니다${at}`]);
    } else {
      more.push(['acts', RSI_DECISIONS.map(st => [st, 'rsi-decide', decisionArg(p.id, st, null), off]), '결정']);
    }
  });
  return {
    key: 'proposals', nm: '재설계 제안',
    mid: !list.length ? '아직 제안이 없습니다' : waiting ? `결정을 기다리는 제안 ${num(waiting)}건` : '모두 정했습니다',
    val: `${num(waiting)}건`, when: decided ? `정한 제안 ${num(decided)}건` : '', now: waiting ? 1 : 0, unread: 0, more,
  };
}

function dietRow(latest) {
  if (!latest) return { key: 'diet', nm: '마감과 지침 군살', mid: '아직 잰 계기판이 없습니다', val: '측정 전', when: '', now: 0, unread: 1, more: [['note', '새벽 점검이나 「지금 다시 재기」로 계기판을 재면 보입니다.']] };
  const g = isObject(latest.지침) ? latest.지침 : {}, old = isObject(g.낡은곳) ? g.낡은곳 : {};
  const fat = (Array.isArray(g.비만문서) ? g.비만문서 : []).filter(isObject);
  const oldMeasured = old.상태 === '측정됨';
  const oldTotal = oldMeasured ? (isNum(old.물러남수) ? old.물러남수 : 0) + (isNum(old.사라짐수) ? old.사라짐수 : 0) : null;
  const fixes = (Array.isArray(latest.자동고침) ? latest.자동고침 : []).filter(isObject);
  const more = [['say', fat.length ? `너무 긴 핵심 문서가 ${num(fat.length)}개 있습니다. 줄이면 다음 작업이 읽을 양이 줄어듭니다.` : '너무 긴 핵심 문서는 없습니다.']];
  for (const d of fat) more.push(['row', clean(d.경로, LIMITS.cell), `${isNum(d.글자) ? `${num(d.글자)}자` : '길이 확인 못 함'}${isNum(d.상한비율) ? `, 상한의 ${num(d.상한비율)}%` : ''}`, '비만', '', 1]);
  more.push(['row', '낡은 곳', oldMeasured ? `물러난 말 ${counted(old.물러남수, '곳')}, 사라진 길 ${counted(old.사라짐수, '곳')}` : '이번에는 확인하지 못했습니다', counted(oldTotal, '곳'), '', 0]);
  more.push(['row', '기한이 지난 한시 문구', '', counted(g.만료수, '건'), '', 0]);
  more.push(['row', '깨진 경로', '', counted(g.깨진길수, '건'), '', 0]);
  more.push(['row', '중복 문단', '', counted(g.중복수, '건'), '', 0]);
  if (isNum(g.사람차례수)) more.push(['row', '사람이 볼 군살', '의무 표현이 섞여 있어 자동으로 고치지 않습니다', `${num(g.사람차례수)}건`, '', 0]);
  more.push(['head', '자동 고침 후보']);
  if (!fixes.length) more.push(['note', '지금은 자동으로 고칠 후보가 없습니다.']);
  const top = Math.max(1, ...fixes.map(f => (isNum(f.점수) ? f.점수 : 0)));
  for (const f of fixes) {
    const parts = [`만료 ${num(f.만료)}`, `깨진 경로 ${num(f.깨진길)}`, `낡은 표현 ${num(f.낡은)}`, `중복 ${num(f.중복)}`].join(', ');
    more.push(['gauge', clean(f.경로, LIMITS.cell), pct(((isNum(f.점수) ? f.점수 : 0) / top) * 100), `${num(f.점수)}점`, parts]);
  }
  return {
    key: 'diet', nm: '마감과 지침 군살',
    mid: `비만 문서 ${num(fat.length)}개, 낡은 곳 ${counted(oldTotal, '곳')}`,
    val: `자동 고침 후보 ${num(fixes.length)}곳`, when: isNum(g.깨진길수) ? `깨진 경로 ${num(g.깨진길수)}건` : '', now: 0, unread: 0, more,
  };
}

function qualityRow(latest) {
  if (!latest) return { key: 'quality', nm: '완성도와 수집', mid: '아직 잰 계기판이 없습니다', val: '측정 전', when: '', now: 0, unread: 1, more: [] };
  const done = isObject(latest.완성도) ? latest.완성도 : {}, pick = isObject(latest.고르심) ? latest.고르심 : {}, col = isObject(latest.수집) ? latest.수집 : {};
  const pass = done.상태 === '측정됨' && isNum(done.평균첫판통과율) ? done.평균첫판통과율 : null;
  const hit = pick.상태 === '측정됨' && isNum(pick.전체적중률) ? pick.전체적중률 : null;
  const trouble = col.상태 === '측정됨' && isNum(col.문제수) ? col.문제수 : null;
  const more = [['say', pass === null ? '첫 판 통과율은 이번에 재지 못했습니다.' : `흠 장부에서 첫 판이 그대로 통과한 비율은 평균 ${num(pass)}%입니다.`]];
  if (pass !== null) more.push(['gauge', '첫 판 통과율', pct(pass), `${num(pass)}%`, '흠 장부 평균']);
  if (done.상태 === '측정됨') more.push(['row', '넘김', `막은 뒤에도 넘어간 흠 ${counted(done.막기뒤넘김, '건')}`, counted(done.전체넘김, '건'), '', 0]);
  if (hit !== null) more.push(['gauge', '고르심 적중률', pct(hit), `${num(hit)}%`, isNum(pick.기다림수) ? `기다리는 묶음 ${num(pick.기다림수)}건` : '']);
  else more.push(['row', '고르심 적중률', '이번에는 확인하지 못했습니다', '확인 못 함', '', 0]);
  more.push(['row', '수집', col.상태 === '측정됨' ? `켜진 수집 ${counted(col.켜진수, '개')} 가운데 점검이 필요한 것 ${counted(trouble, '개')}` : '이번에는 확인하지 못했습니다', counted(trouble, '개'), '', trouble ? 1 : 0]);
  for (const c of (Array.isArray(col.문제) ? col.문제 : []).filter(isObject).slice(0, 5)) {
    const why = c.읽는곳있음 === false ? '읽는 곳이 비어 있습니다' : COLLECT_WORDS[c.상태] || clean(c.상태, 20);
    more.push(['row', clean(c.이름, LIMITS.cell), why, isNum(c.경과일) ? `${num(c.경과일)}일 전` : '', '', 1]);
  }
  for (const x of (Array.isArray(done.올릴차례) ? done.올릴차례 : []).filter(isObject).slice(0, 3)) {
    more.push(['row', [clean(x.길, 20), clean(x.이름, 60)].filter(Boolean).join(' '), isNum(x.편수) ? `최근 편 가운데 ${num(x.편수)}편에서 되풀이됩니다` : '되풀이되는 흠입니다', '기계 검사 후보', '', 0]);
  }
  return {
    key: 'quality', nm: '완성도와 수집',
    mid: `첫 판 통과율 ${pass === null ? '확인 못 함' : `${num(pass)}%`}, 고르심 적중률 ${hit === null ? '확인 못 함' : `${num(hit)}%`}`,
    val: trouble === null ? '수집 확인 못 함' : `수집 점검 ${num(trouble)}개`, when: done.상태 === '측정됨' ? `넘김 ${counted(done.전체넘김, '건')}` : '', now: 0, unread: 0, more,
  };
}

/* 추이 한 줄: 가장 오래된 날과 가장 최근 날의 값을 견준다 */
const TREND = Object.freeze([
  ['낡은곳', '낡은 곳은', '곳', '으로'], ['첫판통과율', '첫 판 통과율은', '%', '로'], ['관문3배', '관문에서 놓친 큰 편은', '편', '으로'], ['재검수', '반복 재검수는', '건', '으로'],
]);
export function trendLine(trend) {
  const pts = (Array.isArray(trend) ? trend : []).filter(x => isObject(x) && typeof x.day === 'string').slice(0, LIMITS.trend);
  if (pts.length < 2) return '추이는 이틀치가 쌓이면 보입니다.';
  const newest = pts[0], oldest = pts[pts.length - 1];
  const parts = [];
  for (const [key, label, unit, ro] of TREND) {
    const a = oldest[key], b = newest[key];
    if (!isNum(a) || !isNum(b)) continue;
    parts.push(a === b ? `${label} ${num(b)}${unit} 그대로` : `${label} ${num(a)}${unit}에서 ${num(b)}${unit}${ro}`);
  }
  if (!parts.length) return '비교할 숫자가 아직 모자랍니다.';
  return `${dayText(oldest.day)}부터 ${dayText(newest.day)}까지 ${parts.join(', ')} 바뀌었습니다.`.replace(/ 그대로 바뀌었습니다\.$/, ' 그대로입니다.');
}

function speedRow(latest, trend) {
  if (!latest) return { key: 'speed', nm: '속도와 관문', mid: '아직 잰 계기판이 없습니다', val: '측정 전', when: '', now: 0, unread: 1, more: [['head', '최근 14일 추이'], ['text', trendLine(trend)]] };
  const sp = isObject(latest.속도) ? latest.속도 : {};
  const gate = isObject(sp.관문대조) ? sp.관문대조 : {}, again = isObject(sp.검수반복) ? sp.검수반복 : {}, credit = isObject(sp.크레딧작업) ? sp.크레딧작업 : {};
  const missed = gate.상태 === '측정됨' && isNum(gate.못넘음3배이상) ? gate.못넘음3배이상 : null;
  const loops = again.상태 === '측정됨' && isNum(again.사슬2회이상) ? again.사슬2회이상 : null;
  const warn = credit.상태 === '측정됨' && isNum(credit.실패수) ? credit.실패수 : null;
  const spots = (Array.isArray(gate.자리상위) ? gate.자리상위 : []).filter(isObject).slice(0, 3).map(x => `${clean(x.자리, 30)} ${num(x.수)}`).filter(x => x.trim()).join(', ');
  const chains = (Array.isArray(again.목록) ? again.목록 : []).filter(isObject).slice(0, 3).map(x => `${clean(x.이름, 40)} ${num(x.회차)}회`).join(', ');
  const jobs = (Array.isArray(credit.실패목록) ? credit.실패목록 : []).filter(isObject).slice(0, 3).map(x => `${clean(x.작업, 40)} ${clean(x.상태, 12)}`.trim()).join(', ');
  // 재지 못한 관문 대조(missed가 null)를 0건처럼 「막은 기록 없음」으로 말하지 않는다
  const more = [['say', missed === null ? '관문 대조 기록을 아직 확인하지 못했습니다.'
    : missed ? `성과가 3배 넘게 난 편 가운데 ${num(missed)}편이 관문을 못 넘었습니다. 관문이 좋은 편을 막는지 볼 때입니다.` : '관문이 성과 좋은 편을 막은 기록은 지금 없습니다.']];
  more.push(['row', '관문 못 넘음 중 3배 이상', spots ? `많이 걸린 자리: ${spots}` : '걸린 자리가 없습니다', counted(missed, '편'), isNum(gate.전체편수) ? `전체 ${num(gate.전체편수)}편` : '', missed ? 1 : 0]);
  more.push(['row', '반복 재검수', chains ? `2회차 이상 사슬: ${chains}` : '2회차 이상 사슬이 없습니다', counted(loops, '건'), '', 0]);
  more.push(['row', '크레딧 작업 주의', jobs || '주의할 작업이 없습니다', counted(warn, '건'), '', warn ? 1 : 0]);
  more.push(['head', '최근 14일 추이'], ['text', trendLine(trend)]);
  return {
    key: 'speed', nm: '속도와 관문',
    mid: `3배 이상 놓친 편 ${counted(missed, '편')}, 반복 재검수 ${counted(loops, '건')}`,
    val: warn === null ? '주의 확인 못 함' : `주의 ${num(warn)}건`, when: '', now: 0, unread: 0, more,
  };
}

function runsRow(s, ui) {
  const runs = (Array.isArray(s.runs) ? s.runs : []).filter(isObject).slice(0, LIMITS.runs);
  const lessons = (Array.isArray(s.lessons) ? s.lessons : []).filter(isObject).slice(0, LIMITS.lessons);
  const more = [];
  const last = runs[0];
  more.push(['say', last ? `마지막 무인 실행은 ${last.시작 ? `${monthDay(last.시작)}에 ` : ''}${runWords(last.상태)[1]}.` : '아직 무인 실행 기록이 없습니다.']);
  let marked = false;
  for (const r of runs) {
    const [word] = runWords(r.상태);
    const what = paths(r.경로들) || clean(r.무엇, LIMITS.cell) || clean(r.까닭, LIMITS.cell) || clean(r.판정까닭, LIMITS.cell) || '바뀐 문서가 없습니다';
    const attention = RUN_ATTENTION.has(r.상태) ? 1 : 0;
    more.push(['row', r.시작 ? stamp(r.시작) : clean(r.id, 20), what, word, commit8(r.커밋), attention]);
    if (REVERTIBLE.includes(r.상태) && typeof r.커밋 === 'string' && COMMIT.test(r.커밋)) {
      const armed = ui.armed === r.커밋, going = ui.busy === 'rsi-revert' && ui.target === r.커밋;
      if (armed) marked = true;
      const label = going ? '되돌리는 중입니다' : armed ? '한 번 더 누르면 되돌립니다' : '되돌리기';
      const flags = [armed && !going ? 'warn' : '', ui.busy ? 'off' : ''].filter(Boolean).join(' ');
      more.push(['acts', [[label, 'rsi-revert', r.커밋, flags]], armed ? `${commit8(r.커밋)} 커밋을 되돌릴까요?` : '']);
    }
  }
  more.push(['head', '되돌림 교훈']);
  if (!lessons.length) more.push(['note', '아직 되돌린 개선이 없습니다.']);
  for (const l of lessons) {
    more.push(['row', l.때 ? monthDay(l.때) : '날 모름', clean(l.걸린기준, LIMITS.cell) || '이유를 남기지 않았습니다', commit8(l.원본커밋) || commit8(l.커밋), paths(l.경로들, 2), 0]);
  }
  return {
    key: 'runs', nm: '최근 무인 실행과 교훈',
    mid: last ? `마지막 ${last.시작 ? monthDay(last.시작) : ''} ${runWords(last.상태)[0]}`.replace(/\s+/g, ' ') : '아직 기록이 없습니다',
    val: `${num(runs.length)}건`, when: lessons.length ? `교훈 ${num(lessons.length)}건` : '', now: marked || (last && RUN_ATTENTION.has(last.상태)) ? 1 : 0, unread: 0, more,
  };
}

/** 한 줄을 만들다 요약이 덜 차서 막히면, 그 줄만 「못 읽음」으로 둔다 */
function safeRow(build, key, nm) {
  try { return build(); } catch { return { key, nm, mid: '요약의 이 칸을 읽지 못했습니다.', val: '못 읽음', when: '', now: 0, unread: 1, more: [] }; }
}

/* 맞출 되돌리기 기록(새벽 회차를 기다리는 것과 지금 도는 수동 되돌리기)이 남았는가. 남은 동안 「다시 켜기」는 누를 수 없다 */
const pendingOf = s => isObject(s.pauseInfo) && isNum(s.pauseInfo.대기) && s.pauseInfo.대기 > 0;
/* 멈춤.json을 읽지 못했는가(깨짐 · 너무 큼). 본체는 그 파일을 지우지 않으니(STOP_UNREADABLE) 「다시 켜기」를 잠그고 파일을 확인해 달라고 한다 */
const stopProblemOf = s => isObject(s.pauseInfo) && typeof s.pauseInfo.problem === 'string' && s.pauseInfo.problem !== '';
const PENDING_THEN = '되돌리기 기록을 맞추는 중이라 다음 새벽 점검에서 정리가 끝난 뒤에 다시 켤 수 있습니다.';
const STOP_PROBLEM_THEN = '멈춤 기록 파일을 읽을 수 없어 자동으로 다시 켤 수 없습니다. 파일을 확인해 주세요.';
const NORMAL_SAY = '지금 자동화 시스템이 정상적으로 돌고 있습니다.';
const UNCHECKED_SAY = '원격 기준을 확인하지 못한 상태로 잰 판이라 확인이 필요합니다.';
/* 계기판 파일을 하나도 읽지 못한 까닭(요약 snapshotProblem) → 결론 한 줄 */
const SNAPSHOT_PROBLEM_SAY = Object.freeze({
  UNREADABLE: '계기판 파일이 깨져 읽지 못했습니다.',
  TOO_LARGE: '계기판 파일이 너무 커서 읽지 못했습니다.',
  VERSION: '계기판 파일이 이 앱이 모르는 꼴이라 읽지 못했습니다.',
});
/* 멈춘 동안 「다시 켜기」 앞에 둘 말: 멈춤 파일을 못 읽음, 되돌리기 기록을 맞추는 중, 눌러도 됨 */
const resumeThen = (s, ready) => (stopProblemOf(s) ? STOP_PROBLEM_THEN : pendingOf(s) ? PENDING_THEN : ready);

function topActs(s, busy) {
  const stopped = s.off === true || s.paused === true;
  const locked = pendingOf(s) || stopProblemOf(s);
  const acts = [{ act: 'rsi-refresh', label: busy === 'rsi-refresh' ? '재는 중입니다' : '지금 다시 재기', primary: !stopped, disabled: !!busy }];
  if (stopped) acts.push({ act: 'rsi-resume', label: busy === 'rsi-resume' ? '켜는 중입니다' : '다시 켜기', primary: true, disabled: !!busy || locked });
  else acts.push({ act: 'rsi-pause', label: busy === 'rsi-pause' ? '멈추는 중입니다' : '일시 정지', disabled: !!busy });
  return acts;
}

/**
 * 요약 → 화면에 보일 것.
 * @param result desktop/src/rsi-health.cjs snapshot()의 답
 * @param ui 컨트롤러의 화면 상태 { busy: 도는 동작 이름, target: 도는 되돌리기의 커밋, armed: 첫 누름을 받은 커밋, notice: 알림 한 줄 }
 * @returns {visible:false} | { visible:true, say, then, when, scope, stale, unchecked, problem, note, acts, rows }
 */
export function rsiHealthView(result, now = Date.now(), ui = {}) {
  if (!result || result.available !== true) return { visible: false };
  const state = {
    busy: typeof ui?.busy === 'string' ? ui.busy : '',
    target: typeof ui?.target === 'string' && COMMIT.test(ui.target) ? ui.target : '',
    armed: typeof ui?.armed === 'string' && COMMIT.test(ui.armed) ? ui.armed : '',
  };
  const note = clean(ui?.notice, LIMITS.head);
  const s = isObject(result.summary) ? result.summary : null;
  if (!result.ok || !s || s.version !== SUPPORTED_SUMMARY) {
    const newer = !!s && Number.isInteger(s.version) && s.version > SUPPORTED_SUMMARY;
    return {
      visible: true, say: '시스템 건강 기록을 읽지 못했습니다.',
      then: newer ? '앱보다 새 꼴로 쓴 기록입니다. 앱을 업데이트하면 보입니다.' : '다음 점검 때 다시 쓰면 저절로 보입니다.',
      when: '', scope: '', stale: false, unchecked: false, problem: result.ok && s ? 'VERSION' : clean(result.code, 40) || 'UNREADABLE',
      note, acts: [{ act: 'rsi-refresh', label: state.busy === 'rsi-refresh' ? '재는 중입니다' : '지금 다시 재기', primary: true, disabled: !!state.busy }], rows: [],
    };
  }
  const latest = isObject(s.latest) ? s.latest : null;
  const trend = Array.isArray(s.trend) ? s.trend : [];
  const runs = (Array.isArray(s.runs) ? s.runs : []).filter(isObject);
  const rows = [
    safeRow(() => proposalsRow(s, state.busy), 'proposals', '재설계 제안'),
    safeRow(() => dietRow(latest), 'diet', '마감과 지침 군살'),
    safeRow(() => qualityRow(latest), 'quality', '완성도와 수집'),
    safeRow(() => speedRow(latest, trend), 'speed', '속도와 관문'),
    safeRow(() => runsRow(s, state), 'runs', '최근 무인 실행과 교훈'),
  ];
  const waiting = rows[0].key === 'proposals' && !rows[0].unread ? rows[0].more.filter(m => m[0] === 'acts' && m[2] === '결정').length : 0;
  const last = runs[0];
  const measuredAt = latest ? Date.parse(latest.at || `${latest.day}T00:00:00+09:00`) : NaN;
  const stale = !!latest && (!Number.isFinite(measuredAt) || now - measuredAt > STALE_DAYS * DAY);
  // 자기개선.js가 원격(origin)을 받지 못한 채 잰 판이다. 정상이라 말하지 않고 확인을 부탁한다
  const unchecked = !!latest && latest.원격미확인 === true;
  const stopped = s.off === true || s.paused === true;
  // 계기판 파일을 하나도 읽지 못했으면(새 판이 없는 것이 아니라) 그 까닭을 말한다
  const snapshotProblem = !latest && typeof s.snapshotProblem === 'string' && Object.hasOwn(SNAPSHOT_PROBLEM_SAY, s.snapshotProblem) ? s.snapshotProblem : null;
  let say, then;
  if (s.off === true) {
    say = '자동 개선을 일시 정지해 두었습니다.';
    // 맞출 되돌리기 기록이 남았거나 멈춤 파일을 읽지 못했으면 「다시 켜기」가 잠겨 있으니 누르라고 하지 않는다
    then = `${s.offAt ? `${monthDay(s.offAt)}부터 ` : ''}멈춰 있습니다. ${resumeThen(s, '「다시 켜기」를 누르면 다음 새벽 점검부터 이어 갑니다.')}`;
  } else if (s.paused === true) {
    const why = clean(s.pauseInfo?.까닭, LIMITS.cell);
    say = '자동 개선이 스스로 멈춰 있습니다.';
    then = [why ? `이유는 「${why}」입니다.` : '', resumeThen(s, '확인한 뒤 「다시 켜기」를 누르면 다음 새벽 점검부터 이어 갑니다.')].filter(Boolean).join(' ');
  } else if (snapshotProblem) {
    say = SNAPSHOT_PROBLEM_SAY[snapshotProblem];
    then = snapshotProblem === 'VERSION' ? '「지금 다시 재기」를 누르면 이 앱이 읽는 꼴로 새로 잽니다.' : '「지금 다시 재기」를 누르면 새로 잽니다.';
  } else if (!latest) {
    say = '아직 잰 계기판이 없습니다.';
    then = '「지금 다시 재기」를 누르면 바로 잽니다.';
  } else if (s.running === true) {
    say = '자동 개선이 지금 돌고 있습니다.';
    then = waiting ? `재설계 제안 ${num(waiting)}건이 결정을 기다립니다.` : '끝나면 결과가 아래 무인 실행 줄에 남습니다.';
  } else if (last && RUN_ATTENTION.has(last.상태)) {
    say = `마지막 무인 실행이 ${runWords(last.상태)[1]}.`;
    then = waiting ? `아래 무인 실행 줄에서 확인해 주세요. 재설계 제안 ${num(waiting)}건도 결정을 기다립니다.` : '아래 무인 실행 줄에서 확인해 주세요.';
  } else {
    say = NORMAL_SAY;
    then = waiting ? `재설계 제안 ${num(waiting)}건이 결정을 기다립니다.` : last ? `마지막 무인 실행은 ${last.시작 ? `${monthDay(last.시작)}에 ` : ''}${runWords(last.상태)[1]}.` : '아직 무인 실행 기록은 없습니다.';
  }
  if ((stale || unchecked) && !stopped) {
    // 오래된 판이나 원격을 확인하지 못한 판으로는 정상이라 말하지 않는다. 정상이라는 결론은 버리고, 도는 중이거나 확인할 실행이 있다는 말은
    // 둘째 줄로 내린다. 두 가지가 겹치면 오래됐다는 말이 먼저고, 원격 확인을 부탁하는 말이 둘째 줄의 맨 앞이다
    const rest = [say === NORMAL_SAY ? '' : say, then];
    if (stale) {
      then = [unchecked ? UNCHECKED_SAY : '', ...rest].filter(Boolean).join(' ');
      say = `${latest.at ? monthDay(latest.at) : dayText(latest.day)} 뒤로 계기판을 새로 재지 못했습니다.`;
    } else {
      then = rest.filter(Boolean).join(' ');
      say = UNCHECKED_SAY;
    }
  }
  const at = latest?.at ? stamp(latest.at) : latest ? dayText(latest.day) : '';
  const older = latest && typeof s.snapshotProblem === 'string' && s.snapshotProblem ? ' 가장 최근 계기판 파일을 읽지 못해 그 앞 판을 보입니다.' : '';
  return {
    visible: true, say, then,
    when: latest ? `${at}에 ${latest.from === 'app' ? '솔리오에서 ' : ''}잰 계기판입니다.${unchecked ? ' 원격 기준을 확인하지 못한 채 잰 판이라 확인이 필요합니다.' : ''} 매일 새벽에 다시 잽니다.${older}` : '계기판은 매일 새벽에 잽니다.',
    scope: `계기판 ${num(trend.length)}일치, 무인 실행 ${num(runs.slice(0, LIMITS.runs).length)}건`,
    stale, unchecked, problem: snapshotProblem, note, acts: topActs(s, state.busy), rows,
  };
}
