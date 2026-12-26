/* 솔리오 「오늘」의 점검 줄 이름과 여는 글(2026-12-13 메뉴 정리 1단계에서 시작, 2026-12-15 한 목록 판 2에서 옛 네 묶음 화면을 걷었다).
   한 목록(solio-today-list.mjs)과 오늘 회차(orb-face.mjs)가 함께 쓰는 묶음, 줄 이름, 도는 차례, 단추 글, 수와 날짜 읽기만 둔다. DOM이 없다.
   화면 글에는 가운뎃점, 줄표를 쓰지 않는다 */

/* 네 묶음. 판정이 off(이 계정에 없는 방)인 줄은 묶음과 개수에서 빠진다. 솔리오 표준의 기능은 카드의 id(site-watch)로 제 묶음에 선다 */
export const TODAY_GROUPS = Object.freeze([
  Object.freeze({ key: 'pc', name: 'PC와 파일', rows: Object.freeze(['pc', 'backup', 'update']) }),
  Object.freeze({ key: 'ai', name: 'AI 도구', rows: Object.freeze(['ai', 'runtime', 'rsi']) }),
  Object.freeze({ key: 'work', name: '손님과 일', rows: Object.freeze(['todo', 'sns']) }),
  Object.freeze({ key: 'biz', name: '사이트와 사업', rows: Object.freeze(['site-watch', 'site', 'biz']) }),
]);
/* 오늘 회차가 도는 차례. 묶음 차례와 같아 묶음이 위에서 아래로 한 번씩만 돈다(설계 3-2절 「도는 차례」).
   점검실 회차에는 이 목록을, 사무실 회차에는 아래 차례로 줄 세운 그 계정의 줄 열쇠를 넘긴다 */
export const TODAY_CHECKUP_STEPS = Object.freeze(['pc', 'backup', 'update', 'ai', 'runtime']);
export const TODAY_OFFICE_ORDER = Object.freeze(['rsi', 'todo', 'sns', 'site', 'biz']);
export const todayOfficeSteps = steps => (Array.isArray(steps) ? [...steps].filter(k => TODAY_OFFICE_ORDER.includes(k)).sort((a, b) => TODAY_OFFICE_ORDER.indexOf(a) - TODAY_OFFICE_ORDER.indexOf(b)) : []);
export const TODAY_ROW_NAME = Object.freeze({
  pc: '보안과 저장 공간', backup: '업무 파일 백업', update: '앱 새 판',
  ai: 'AI 구독과 비용', runtime: 'AI 도구 연결', rsi: '시스템 건강',
  todo: '일감과 문의', sns: 'SNS 계정',
  site: '사이트 방문자', biz: '내 가게 정보와 조사',
});
/* 직접 챙길 것의 차례: 손님이 기다리는 것부터 */
export const TODAY_PICK_ORDER = Object.freeze(['todo', 'backup', 'pc', 'ai', 'runtime', 'sns', 'site', 'biz', 'update', 'rsi']);
/* 주 단추는 누르면 실제로 하는 일만 말한다(GPT 검수 GB8 · GC1). 끝난 뒤 다시 눌러도 같은 일이 다시 돈다(GPT 2차 검수 GB1) */
export const TODAY_CTA = Object.freeze({
  plain: '지금 점검하기', backup: '점검하고 백업하기', free: '공간 비우고 백업하기',
  plainAgain: '다시 점검하기', backupAgain: '다시 점검하고 백업하기', freeAgain: '다시 비우고 백업하기',
});

const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
export const KOR = ['', '한', '두', '세', '네', '다섯', '여섯', '일곱', '여덟', '아홉', '열', '열한', '열두'];
/* 「한 가지」 … 「열두 가지」, 열셋부터는 「13가지」 */
export const countWords = n => (Number.isInteger(n) && n > 0 && n < KOR.length ? `${KOR[n]} 가지` : `${Math.max(0, Math.trunc(Number(n) || 0))}가지`);
const DAYS = ['일', '월', '화', '수', '목', '금', '토'];
// 이름과 판정을 잇는다. 판정의 첫 낱말이 이름의 끝 낱말과 같으면 한 번만 쓴다(「내 가게 정보와 조사」와 「조사 전」은 「내 가게 정보와 조사 전」)
export const nameWord = (name, word) => { const n = String(name || '').trim(), w = String(word || '').trim(); if (!w) return n; const last = n.split(' ').pop(); return last && (w === last || w.startsWith(last + ' ')) ? n + w.slice(last.length) : `${n} ${w}`.trim(); };
export const dateWords = now => { const d = new Date(now); return Number.isFinite(d.getTime()) ? `${d.getMonth() + 1}월 ${d.getDate()}일 ${DAYS[d.getDay()]}요일` : ''; };

/* 단추 글은 줄 열쇠가 아니라 실제로 여는 곳으로 정한다(설계 3-2절 표). 같은 pc 줄도 진단 다리가 없으면 백업 방을 연다 */
const ROOM_VERB = Object.freeze({ backup: '백업 열기', subs: '구독 보기', workflows: '협업 흐름 보기', todo: '일감 보기', health: 'SNS 상태 보기', visits: '방문자 보기', rsi: '시스템 건강 보기', bizplan: 'AI 심사 열기' });
export function openLabel(open) {
  if (!isObj(open)) return '';
  if (open.kind === 'aside') return open.key === 'pc' ? 'PC 진단 보기' : open.key === 'settings' && open.focus === 'update' ? '새 판 보기' : '자세히 보기';
  if (open.kind === 'office-feature') return ['competitors', 'contests', 'oss'].includes(open.feature) ? '조사 결과 보기' : open.feature === 'auto-reply' ? '답장 초안 보기' : '자세히 보기';
  if (open.kind === 'room') return ROOM_VERB[open.key] || '자세히 보기';
  return '자세히 보기';
}
