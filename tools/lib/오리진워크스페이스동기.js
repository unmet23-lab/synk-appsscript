'use strict';
/**
 * 워크스페이스 「오리진 직통 지시창과 진행 현황판」 PC 동기화(2026-12-07, 설계 docs/설계_워크스페이스_5대생산성_20261207.md 3절).
 *
 * PC가 docs/오리진/판/*.md를 민감정보를 걷어 낸 스냅샷으로 만들어 회사 서버 POST /api/origin-board/sync에 올리고,
 * 같은 응답의 pendingDirectives(대표 지시)와 pendingCardActions(카드 결정)를 로컬에 멱등 반영한 뒤
 * ackDirectiveIds · actionResults로 두 번째 sync에서 돌려준다(2단계 확정). 회사 서버는 PC 실행기에 직접 닿지 않는다.
 *
 *   스냅샷짓기({ repoRoot, boardDir, clock, ackDirectiveIds, directiveUpdates, actionResults, 생성ms, directivesFile })
 *     → { snapshot, bytes, counts } — 장마다 서버 CARD_KEYS 그대로 { id, title, status, dept, size, order, designFingerprint, summary, updatedAt, who }
 *       대표지시.jsonl의 지시 태그(#앞8자)가 판 본문에 보이면 그 장의 상태를 directiveUpdates로 자동 회신한다(A2)
 *   지시로컬기록(directives, { repoRoot, directivesFile, requestFile }) — 대표지시.jsonl · 요청.md를 서로 독립적으로 멱등 기록(GA8)
 *   카드결정반영(actions, { repoRoot, boardDir, actionLogFile, runBoardCli, env }) — approve · hold · revise를 지문 · 상태 재확인 뒤 오리진판.js로 반영(CA5 · GA9)
 *   await 동기화실행({ env, repoRoot, connect, dryRun = true, … })
 *   await 비차단동기화(옵션) — 10초 마감, 예외를 내지 않는다(작업본 CLI 및 예약 호출용)
 *
 * 안전: 시험 자리(NODE_TEST_CONTEXT)에서는 connect를 주입하지 않으면 네트워크 0회이고, 판 · 수집함 · 상태 폴더를 명시하지 않으면
 *       실제 공용 저장소나 사용자 AppData를 건드리지 않는다. 올리는 글은 모두 마스킹글을 거쳐 길이를 자른다.
 *       오리진판.js는 정적 인자 배열로만 부르고(shell 없음), 사용자 글은 「--글」 값 한 칸으로만 넘긴다.
 * 시험: node --test tests/워크스페이스5대동기.test.js
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const 승인동기 = require('./워크스페이스승인동기.js');
const { 마스킹글, 시험자리인가, 로컬앱데이터 } = 승인동기;
const 판도구 = () => require('../오리진판.js');

const 뿌리 = path.resolve(__dirname, '..', '..');
const 경로들 = Object.freeze({ sync: '/api/origin-board/sync', logout: '/api/logout' });
// summary는 서버 ORIGIN_BOARD_LIMITS.summary(600)와 같다 — 승인 전에 웹에서 설계 핵심(만들 것 · 완료 조건 등)까지 보게(GPT GB2)
const 한도 = Object.freeze({ cards: 400, title: 200, summary: 600, ownerNote: 300, note: 600, directiveTitle: 140, directiveBody: 2000,
  bodyExcerpt: 120, resultNote: 300, ids: 200, bytes: 850 * 1024, reportedDone: 10000 });
const 부서들 = Object.freeze(['전체', 'LAB', 'SHIFT', 'PULSE', 'PATH', 'ARTIST', 'CONTENTS', 'ACADEMY', 'LIFE', 'MARKETING']);
// 새 부서 키 → 수집기가 아직 읽는 옛 키 절(tools/수집/오리진원천수집.js의 새키옛키를 그대로 쓴다, GPT GB4)
const 기본새키옛키 = Object.freeze({ ACADEMY: 'LAB', LIFE: 'PATH', ARTIST: 'PULSE', CONTENTS: 'PULSE', MARKETING: 'PULSE' });
let 새키옛키캐시 = null;
function 새키옛키() {
  if (새키옛키캐시) return 새키옛키캐시;
  try {
    const v = require('../수집/오리진원천수집.js').새키옛키;
    새키옛키캐시 = v && typeof v === 'object' ? v : 기본새키옛키;
  } catch { 새키옛키캐시 = 기본새키옛키; }
  return 새키옛키캐시;
}
const 우선순위들 = Object.freeze(['보통', '높음', '긴급']);
const 결정들 = Object.freeze(['approve', 'hold', 'revise']);
const 서버결과상태들 = Object.freeze(['applied', 'stale_fingerprint', 'failed']);
// 로컬 결정 로그 · 반환값 상태. stale은 카드가 이미 다음 단계로 넘어가 설계 단계 결정이 낡았다는 뜻이다(GC5)
const 결과상태들 = Object.freeze([...서버결과상태들, 'stale']);
const 상태바꿈 = Object.freeze({ 설계중: 'planned', 유호님께: 'planned', 기획됨: 'planned', 만드는중: 'building', 검수중: 'reviewing', 반영됨: 'done', 닫음: 'done' });
const 진행차례 = Object.freeze({ planned: 1, building: 2, reviewing: 3, done: 4 });
const 누가 = '유호님 · 워크스페이스';
const UUID꼴 = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const 지문꼴 = /^[0-9a-f]{12}$/;
const 액션id꼴 = /^[A-Za-z0-9][A-Za-z0-9:_-]{0,79}$/;
const 제어 = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g;

const 한줄 = (s, 최대) => 마스킹글(s).replace(제어, ' ').replace(/[\r\n\t]+/g, ' ').replace(/\s{2,}/g, ' ').trim().slice(0, 최대).trim();
const 여러줄 = (s, 최대) => 마스킹글(s).replace(/\r\n?/g, '\n').replace(제어, '').slice(0, 최대);
// 지시 제목 · 본문에 다른 지시의 태그를 흉내 낸 글이 있으면 그 지시가 이미 기록된 것으로 잘못 보일 수 있어 태그 꼴을 푼다
// 전체 id 표식 「(id:<UUID>)」을 흉내 낸 글도 같은 까닭으로 푼다(GB3)
const 태그풀기 = (s) => String(s).replace(/\[\s*대표\s*지시\s*#/g, '(대표 지시 ').replace(/\(\s*id\s*:/gi, '(id ');
const 짧은id = (id) => String(id).toLowerCase().slice(0, 8);
const 지시태그 = (id) => `[대표 지시 #${짧은id(id)}]`;
const 전체id표식 = (id) => `(id:${String(id).toLowerCase()})`;
/** 작업실 연결용 fetch — 동기화 마감 signal을 잇되, 로그아웃(/api/logout)은 이미 중단된 그 signal을 다시 쓰지 않고 따로 2초 마감을 건다(카본 B1) */
const 신호fetch = (signal, fetchImpl = (u, i) => fetch(u, i)) => (u, i = {}) => fetchImpl(u, {
  ...i, signal: /\/api\/logout(?:[?#]|$)/.test(String(u)) ? AbortSignal.timeout(2000) : signal,
});

// ── 자리 ──────────────────────────────────────────────────────────────────

function 상태폴더(env = process.env) {
  if (env?.SYNK_OPS_STATE_DIR) return path.resolve(env.SYNK_OPS_STATE_DIR);
  // 시험 자리에서는 호스트 AppData로 떨어지지 않는다 — 승인동기의 로컬앱데이터 격리 규칙(카본 C4), 없으면 fail-closed
  const L = 로컬앱데이터(env);
  if (L) return path.join(L, 'synk', 'ops');
  if (시험자리인가(env)) throw new Error('TEST_NO_STATE_DIR: 시험 자리에서는 LOCALAPPDATA나 SYNK_OPS_STATE_DIR를 주어야 해요.');
  return path.join(os.homedir(), 'AppData', 'Local', 'synk', 'ops');
}

function 자리들({ env = process.env, repoRoot, boardDir, directivesFile, requestFile, actionLogFile, stateFile, 운영상태폴더 } = {}) {
  const 시험 = 시험자리인가(env);
  const 판명시 = Boolean(boardDir || repoRoot);
  const 수집명시 = Boolean((directivesFile && requestFile) || repoRoot);
  if (시험 && (!판명시 || !수집명시)) throw new Error('TEST_NO_REPO: 시험 자리에서는 repoRoot나 판 · 수집함 파일을 직접 주어야 해요(공용 저장소 보호).');
  const 저장소 = path.resolve(repoRoot || 뿌리);
  const 상태 = () => 상태폴더(env);
  return {
    저장소,
    판: path.resolve(boardDir || path.join(저장소, 'docs', '오리진', '판')),
    지시: path.resolve(directivesFile || path.join(저장소, 'docs', '오리진', '수집함', '대표지시.jsonl')),
    요청: path.resolve(requestFile || path.join(저장소, 'docs', '오리진', '수집함', '요청.md')),
    // 운영상태폴더를 넘기면 결정 로그도 그 폴더에 둔다 — 격리 회차가 호스트 AppData 로그를 쓰지 않게(GC3)
    액션로그: () => path.resolve(actionLogFile || path.join(운영상태폴더 ? path.resolve(운영상태폴더) : 상태(), 'origin-card-actions.jsonl')),
    // 운영사본.js가 운영상태폴더를 넘기면(stateFile 미지정) 그 폴더의 ws-origin-sync.json을 쓴다(카본 D4 · GC6)
    상태파일: () => path.resolve(stateFile || (운영상태폴더 ? path.join(path.resolve(운영상태폴더), 'ws-origin-sync.json') : path.join(상태(), 'origin-ws-sync.json'))),
  };
}

// ── 파일 ──────────────────────────────────────────────────────────────────

function 원자쓰기(파일, 글) {
  fs.mkdirSync(path.dirname(파일), { recursive: true });
  const 임시 = `${파일}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2)}.tmp`;
  fs.writeFileSync(임시, 글, 'utf8');
  try { fs.renameSync(임시, 파일); } catch (e) { try { fs.rmSync(임시, { force: true }); } catch { /* 무시 */ } throw e; }
}

function jsonl읽기(파일) {
  let 글 = '';
  try { 글 = fs.readFileSync(파일, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return { 줄들: [], 글: '' }; throw e; }
  글 = 글.replace(/^\uFEFF/, '');
  const 줄들 = [];
  for (const 줄 of 글.split(/\r?\n/)) {
    if (!줄.trim()) continue;
    try { const v = JSON.parse(줄); if (v && typeof v === 'object') 줄들.push(v); } catch { /* 깨진 줄은 건너뛴다 */ }
  }
  return { 줄들, 글 };
}

const 빈상태 = () => ({ ackDirectiveIds: [], actionResults: [], retryDirectives: [], reportedDone: {}, reportedProgress: {}, lastGeneratedAt: null });
const 일반객체 = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const 상태못읽음오류 = () => Object.assign(new Error('오리진 동기화 상태 파일을 읽지 못했어요.'), { 상태못읽음: true });
/**
 * 상태 파일을 읽는다. 파일이 없으면(ENOENT) 빈 상태, 그 밖의 읽기 오류 · JSON 손상 · 꼴 불일치는 빈 상태로 덮어쓰지 않게
 * 상태못읽음 오류를 던진다(GC2 · C4 — 밀린 ack · 결과 · reportedDone을 잃지 않게). UTF-8 BOM은 걷고 읽는다
 */
function 상태읽기(파일) {
  let 글;
  try { 글 = fs.readFileSync(파일, 'utf8'); } catch (e) { if (e?.code === 'ENOENT') return 빈상태(); throw 상태못읽음오류(); }
  let v;
  try { v = JSON.parse(글.charCodeAt(0) === 0xFEFF ? 글.slice(1) : 글); } catch { throw 상태못읽음오류(); }
  if (!일반객체(v)) throw 상태못읽음오류();
  for (const k of ['ackDirectiveIds', 'actionResults', 'retryDirectives']) if (v[k] !== undefined && !Array.isArray(v[k])) throw 상태못읽음오류();
  for (const k of ['reportedDone', 'reportedProgress']) if (v[k] !== undefined && !일반객체(v[k])) throw 상태못읽음오류();
  return {
    // 서버가 받는 UUID 소문자로만 남긴다 — 보낼 수 없는 항목이 상태 파일에 영구히 남아 두 번째 sync를 되풀이하지 않게(카본 C3)
    ackDirectiveIds: [...new Set(Array.isArray(v?.ackDirectiveIds) ? v.ackDirectiveIds.filter((x) => typeof x === 'string' && UUID꼴.test(x)).map((x) => x.toLowerCase()) : [])],
    actionResults: Array.isArray(v?.actionResults) ? v.actionResults.filter((x) => x && typeof x.actionId === 'string' && UUID꼴.test(x.actionId))
      .map((x) => ({ ...x, actionId: x.actionId.toLowerCase() })) : [],
    // 서버가 이미 내준(dispatchedAt) 지시를 기록하지 못했을 때 다음 회차가 다시 기록하려고 남긴 마스킹된 지시
    retryDirectives: Array.isArray(v?.retryDirectives) ? v.retryDirectives.map(지시정리).filter(Boolean) : [],
    // 서버에 done 회신을 마친 지시 id → 때(최근 10000건) — 새 done 전환이 앞선 완료 지시에 밀려 상한 밖으로 빠지지 않게(GPT GB5)
    reportedDone: 보고됨정리(v.reportedDone),
    reportedProgress: 보고진행정리(v.reportedProgress),
    lastGeneratedAt: typeof v.lastGeneratedAt === 'string' ? v.lastGeneratedAt : null,
  };
}
/**
 * reportedDone을 정리한다. 상한(10000)을 넘으면 지금 지시 목록(지금id들)에 없는 id부터, 그다음 오래된 것부터 뺀다(GC6 · C5)
 */
function 보고됨정리(v, 지금id들 = null) {
  const 줄 = 일반객체(v) ? Object.entries(v) : [];
  const 고른 = 줄.filter(([id, 때]) => UUID꼴.test(id) && typeof 때 === 'string')
    .map(([id, 때]) => [id.toLowerCase(), 때.slice(0, 40)]);
  if (고른.length <= 한도.reportedDone) return Object.fromEntries(고른);
  const 지금 = 지금id들 ? new Set([...지금id들].map((x) => String(x).toLowerCase())) : null;
  고른.sort((a, b) => {
    if (지금) { const 차 = Number(지금.has(b[0])) - Number(지금.has(a[0])); if (차) return 차; }
    return b[1].localeCompare(a[1]);
  });
  return Object.fromEntries(고른.slice(0, 한도.reportedDone));
}
/** 비완료 지시의 진행 서명 — 같은 서명을 이미 서버에 보고했으면 다시 앞자리를 차지하지 않는다(GC6) */
const 진행서명 = (x) => `${x?.status || ''}|${x?.linkedCardId || ''}|${x?.resultNote || ''}`;
function 보고진행정리(v) {
  const 줄 = 일반객체(v) ? Object.entries(v) : [];
  return Object.fromEntries(줄.filter(([id, 서명]) => UUID꼴.test(id) && typeof 서명 === 'string')
    .map(([id, 서명]) => [id.toLowerCase(), 서명.slice(0, 600)]).slice(0, 한도.reportedDone));
}
/**
 * 보낸 판의 done 지시를 reportedDone에 더한다. 받은id들(서버 응답 updated)을 주면 서버가 실제로 반영한 id만 더한다(r4 · Fable P2) —
 * 서버가 ACK 전 · 같은 시각 판 등으로 건너뛴 done을 보고한 것으로 착각해 영구히 빠뜨리지 않는다. 없으면(옛 가짜 서버) 보낸 done을 모두 더한다.
 * 이미 reportedDone에 있는 id의 시각은 덮어쓰지 않는다 — 옛 완료 재전송이 다른 id를 상한 밖으로 밀어내지 않게(GC6 · C5)
 */
function 보고됨더하기(앞, 보낸판, 때 = new Date().toISOString(), 받은id들 = null) {
  const 새 = { ...보고됨정리(앞) };
  const 받음 = 받은id들 ? new Set([...받은id들].map((x) => String(x).toLowerCase())) : null;
  const 보낸 = 보낸판?.snapshot?.directiveUpdates || [];
  for (const u of 보낸) {
    if (u?.status !== 'done' || !UUID꼴.test(String(u.id || ''))) continue;
    const id = String(u.id).toLowerCase();
    if (받음 && !받음.has(id)) continue;
    if (!새[id]) 새[id] = 때;
  }
  return 보고됨정리(새, 보낸판?.allDirectiveIds || 보낸.map((u) => u?.id));
}
/**
 * 보낸 판의 비완료 지시 진행 서명을 reportedProgress에 기록한다. 받은id들이 있으면 서버가 updated로 확인한 것만 기록하고,
 * 완료됐거나 지금 지시 목록에 없는 id는 정리한다(GC6)
 */
function 보고진행더하기(앞, 보낸판, 받은id들 = null) {
  const 새 = { ...보고진행정리(앞) };
  const 받음 = 받은id들 ? new Set([...받은id들].map((x) => String(x).toLowerCase())) : null;
  for (const u of 보낸판?.snapshot?.directiveUpdates || []) {
    if (!UUID꼴.test(String(u?.id || ''))) continue;
    const id = String(u.id).toLowerCase();
    if (u.status === 'done') { delete 새[id]; continue; }
    if (받음 && !받음.has(id)) continue;
    새[id] = 진행서명(u);
  }
  const 전체 = 보낸판?.allDirectiveIds ? new Set(보낸판.allDirectiveIds) : null;
  const 끝 = 보낸판?.doneDirectiveIds ? new Set(보낸판.doneDirectiveIds) : new Set();
  for (const id of Object.keys(새)) if ((전체 && !전체.has(id)) || 끝.has(id)) delete 새[id];
  return 보고진행정리(새);
}
function 상태쓰기(파일, 판) {
  원자쓰기(파일, `${JSON.stringify({ version: 1, ...판, updatedAt: new Date().toISOString() }, null, 2)}\n`);
}

// ── 스냅샷 ────────────────────────────────────────────────────────────────

function 절글(장, 이름) {
  const s = 장.절?.get?.(이름);
  if (!s) return '';
  return 장.줄들.slice(s.시작, s.끝).map((l) => l.글).join(' ');
}

function 장시각(장, 파일) {
  let 최근 = null;
  for (const e of 장.전체기록 || []) if (Number.isFinite(e.ms) && (최근 === null || e.ms > 최근)) 최근 = e.ms;
  if (최근 === null) { try { 최근 = fs.statSync(파일).mtimeMs; } catch { 최근 = null; } }
  return 최근 === null ? null : new Date(최근).toISOString();
}

/** 판 폴더의 장들. 폴더가 없거나(폴더가 아님) 한 장이라도 읽지 못하면 던진다 — 빈 판으로 보지 않는다(GC7) */
function 장읽기(판폴더) {
  const 판 = 판도구();
  let st;
  try { st = fs.statSync(판폴더); } catch (e) { throw new Error(e?.code === 'ENOENT' ? '오리진 판 폴더가 없어요.' : `오리진 판 폴더를 보지 못했어요: ${e?.code || e?.message || e}`); }
  if (!st.isDirectory()) throw new Error('오리진 판 자리가 폴더가 아니에요.');
  return 판.판읽기({ 폴더: 판폴더 });
}

/**
 * 회사 서버 origin-board.mjs의 CARD_KEYS와 한 글자도 다르지 않게 맞춘 열쇠(exactKeys라 모르는 열쇠가 하나라도 있으면 sync 전체가 400이다).
 * 서버가 ownerNote(머리의 유호님 칸)를 받게 되면 여기와 시험의 서버 열쇠 대조가 함께 바뀌어야 한다.
 */
const 서버카드키 = Object.freeze(['id', 'title', 'status', 'dept', 'size', 'order', 'designFingerprint', 'summary', 'updatedAt', 'who']);
const 카드id꼴 = /^[\p{L}\p{N}._-]{1,120}$/u;
const 지시진행상태들 = Object.freeze(['planned', 'building', 'reviewing', 'done']);

// 승인 전에 웹에서 보고 판단할 설계 핵심 절(차례대로). 절마다 마스킹 · 한 줄로 줄여 「이름: 글」로 잇는다(GPT GB2)
const 요약절들 = Object.freeze(['한 문장', '만들 것', '하지 않을 것', '완료 조건', '재는 값']);
function 설계요약(장, 최대 = 한도.summary) {
  const 줄들 = [];
  let 남은 = 최대;
  // 앞 절(만들 것 등)이 예산을 다 써서 완료 조건이 통째로 잘리지 않게, 완료 조건 몫을 미리 남겨 둔다(GC7)
  const 완료글 = 한줄(절글(장, '완료 조건'), 최대);
  // 몫 = 본문(최대 180자) + 「완료 조건: 」 머리 + 줄바꿈 1자(GD3)
  const 완료몫 = 완료글 ? Math.min(완료글.length, 180) + '완료 조건: '.length + 1 : 0;
  let 완료지남 = false;
  for (const 이름 of 요약절들) {
    const 글 = 이름 === '완료 조건' ? 완료글 : 한줄(절글(장, 이름), 최대);
    if (이름 === '완료 조건') 완료지남 = true;
    if (!글) continue;
    const 머리 = 이름 === '한 문장' ? '' : `${이름}: `;
    const 줄바꿈 = 줄들.length ? 1 : 0;
    const 남겨둘 = !완료지남 && 완료몫 ? 완료몫 : 0;
    const 자리 = 남은 - 줄바꿈 - 머리.length - 남겨둘;
    if (자리 < Math.min(글.length, 12)) { if (남겨둘) continue; break; }
    const 몸 = 글.length > 자리 ? `${글.slice(0, 자리 - 1).trim()}…` : 글;
    줄들.push(`${머리}${몸}`);
    남은 -= 줄바꿈 + 머리.length + 몸.length;
  }
  return 줄들.join('\n').slice(0, 최대);
}

function 카드요약(장) {
  const 판 = 판도구();
  const h = 장.머리 || {};
  const 차례 = /^[1-9]\d*$/.test(String(h.차례 || '')) && Number(h.차례) <= 100000 ? Number(h.차례) : null;
  const 최근 = [...(장.전체기록 || [])].reverse().find((e) => e && e.누가);
  const 카드 = {
    id: 한줄(장.id, 120),
    title: 한줄(장.제목 || 장.id, 한도.title) || 한줄(장.id, 120),
    status: 판.상태목록.includes(h.상태) ? h.상태 : null,
    dept: 부서들.includes(h.부서) ? h.부서 : '전체',
    size: ['작음', '중간', '큼'].includes(h.크기) ? h.크기 : '',
    order: 차례,
    designFingerprint: String(판.설계지문(장) || '').slice(0, 128),
    summary: 설계요약(장),
    updatedAt: 장시각(장, 장.경로) || '',
    who: 한줄(최근?.누가 || '', 80),
  };
  // 서버가 받지 않는 장(알 수 없는 상태 · id 꼴)은 sync 전체를 막지 않게 빼고 경고로 남긴다
  if (!카드.status) throw new Error(`알 수 없는 상태라 올리지 않았어요: ${한줄(h.상태 || '(없음)', 40)}`);
  if (!카드id꼴.test(카드.id)) throw new Error('장 id 꼴이 서버 규칙과 달라 올리지 않았어요.');
  return Object.fromEntries(서버카드키.map((k) => [k, 카드[k]]));
}

/** 대표지시.jsonl의 지시가 판 본문(태그 #앞8자 또는 전체 id)에 보이면 그 장 상태를 지시 진행으로 바꿔 돌려준다(A2) */
function 지시진행찾기(지시줄들, 장들) {
  const 결과 = [];
  const 본문들 = 장들.map((장) => ({ 장, 글: 장.줄들.map((l) => l.글).join('\n').toLowerCase() }));
  const 본id = new Set();
  // 앞 8자가 같은 지시가 둘 이상이면(충돌 무리) 짧은 태그로는 어느 지시인지 알 수 없어 전체 id로만 맞춘다(GB3)
  const 앞셈 = new Map();
  for (const id of new Set(지시줄들.map((d) => String(d?.directiveId || '').toLowerCase()).filter((x) => UUID꼴.test(x)))) 앞셈.set(짧은id(id), (앞셈.get(짧은id(id)) || 0) + 1);
  for (const d of 지시줄들) {
    const id = String(d?.directiveId || '').toLowerCase();
    if (!UUID꼴.test(id) || 본id.has(id)) continue;
    본id.add(id);
    const 충돌 = (앞셈.get(짧은id(id)) || 0) > 1;
    let 고른 = null;
    for (const { 장, 글 } of 본문들) {
      if (!글.includes(id) && (충돌 || !글.includes(`#${짧은id(id)}`))) continue;
      const status = 상태바꿈[장.머리?.상태];
      if (!status) continue;
      // 서버 cardId 규칙에 맞는 장 id만 linkedCardId로 싣는다 — 꼴이 틀린 id 하나로 sync 전체가 400이 되지 않게(카본 B2)
      const 연결 = 한줄(장.id, 120);
      if (!카드id꼴.test(연결)) continue;
      if (!고른 || 진행차례[status] > 진행차례[고른.status] || (진행차례[status] === 진행차례[고른.status] && 연결 < 고른.linkedCardId)) {
        고른 = { id, status, linkedCardId: 연결 };
      }
    }
    if (고른) 결과.push(고른);
  }
  return 결과;
}

function 결과정리(x) {
  // 서버 actionResults[].actionId는 UUID만 받는다. 낡은 설계 단계 결정(stale)은 서버 꼴 stale_fingerprint로 회신한다(GC5)
  if (!x || typeof x.actionId !== 'string' || !UUID꼴.test(x.actionId)) return null;
  const status = x.status === 'stale' ? 'stale_fingerprint' : 서버결과상태들.includes(x.status) ? x.status : 'failed';
  return { actionId: x.actionId.toLowerCase(), status, resultNote: 한줄(x.resultNote || '', 한도.resultNote) };
}

/**
 * directiveUpdates를 상한까지 고른다 — 새 done 전환 · 바뀐 진행(reportedProgress 서명과 다름) → 이미 보고한 진행 →
 * 이미 보고한 done(reportedDone) 순으로 채운다(GC12 · GPT GB5 · GC6). 새 done과 바뀐 진행이 함께 넘치면 각자 절반씩 보장해
 * 200건의 진행 · 1,200건의 완료가 쌓여도 어느 쪽 보고도 영구히 밀리지 않는다
 */
function 지시갱신고르기(목록, 상한 = 한도.ids, 보고됨 = {}, 보고진행 = {}) {
  const 본 = 보고됨 instanceof Set ? 보고됨 : new Set(Object.keys(보고됨 || {}));
  const 진행본 = 보고진행 && typeof 보고진행 === 'object' ? 보고진행 : {};
  const 새끝 = 목록.filter((x) => x.status === 'done' && !본.has(x.id));
  const 새진행 = 목록.filter((x) => x.status !== 'done' && 진행본[x.id] !== 진행서명(x));
  const 기존진행 = 목록.filter((x) => x.status !== 'done' && 진행본[x.id] === 진행서명(x));
  const 옛끝 = 목록.filter((x) => x.status === 'done' && 본.has(x.id));
  // 새 done 전환과 바뀐 진행을 먼저 싣되, 둘 다 넘치면 한쪽이 상한을 독점하지 않게 각자 최소 절반을 보장하고 번갈아 싣는다(GC6 · C5).
  // 남은 자리에 이미 보고한 진행, 마지막에 이미 보고한 done을 채운다
  if (새끝.length + 새진행.length <= 상한) return [...새끝, ...새진행, ...기존진행, ...옛끝].slice(0, 상한);
  // 상한이 홀수면 남는 한 자리는 새 done이 갖는다
  const 끝최소 = Math.ceil(상한 / 2); const 진최소 = 상한 - 끝최소;
  let 끝몫 = 새끝.length; let 진몫 = 새진행.length;
  if (끝몫 <= 끝최소) 진몫 = 상한 - 끝몫;
  else if (진몫 <= 진최소) 끝몫 = 상한 - 진몫;
  else { 끝몫 = 끝최소; 진몫 = 진최소; }
  const 앞 = [];
  for (let i = 0; i < Math.max(끝몫, 진몫); i += 1) {
    if (i < 끝몫) 앞.push(새끝[i]);
    if (i < 진몫) 앞.push(새진행[i]);
  }
  return [...앞, ...기존진행, ...옛끝].slice(0, 상한);
}

/**
 * 판 스냅샷을 짓는다(네트워크 0회). directiveUpdates를 주면 자동 추적 결과 위에 덮어쓴다(같은 id는 준 값이 이긴다).
 */
function 스냅샷짓기({ env = process.env, repoRoot, boardDir, directivesFile, clock = () => new Date(), ackDirectiveIds = [], directiveUpdates, actionResults = [], 생성ms, reportedDone = {}, reportedProgress = {} } = {}) {
  const 자리 = 자리들({ env, repoRoot, boardDir, directivesFile, requestFile: directivesFile ? '-' : undefined });
  const warnings = [];
  let 장들 = [];
  // 판 폴더가 없거나 읽기에 실패하면 boardReadable: false — 동기화실행은 이 판을 올리지 않는다(빈 cards로 현황판을 지우지 않게, GC7)
  let boardReadable = true;
  try { 장들 = 장읽기(자리.판); } catch (e) { boardReadable = false; 장들 = []; warnings.push({ source: 'board', error: 한줄(e?.message || e, 200) }); }
  const cards = [];
  for (const 장 of 장들) {
    if (cards.length >= 한도.cards) break;
    try { cards.push(카드요약(장)); } catch (e) { warnings.push({ source: `card:${한줄(장.id, 80)}`, error: 한줄(e?.message || e, 200) }); }
  }
  // 모든 장이 요약에 실패하면 빈 cards로 현황판을 덮지 않는다(GD1)
  if (장들.length > 0 && cards.length === 0) boardReadable = false;
  let 지시줄들 = [];
  try { 지시줄들 = jsonl읽기(자리.지시).줄들; } catch (e) { warnings.push({ source: 'directives', error: 한줄(e?.message || e, 200) }); }
  const 자동 = 지시진행찾기(지시줄들, 장들);
  const 합침 = new Map(자동.map((x) => [x.id, x]));
  for (const u of Array.isArray(directiveUpdates) ? directiveUpdates : []) {
    if (!u || !UUID꼴.test(String(u.id || ''))) continue;
    // 서버 sync는 진행 4상태(planned · building · reviewing · done)만 받는다
    const status = 지시진행상태들.includes(u.status) ? u.status : null;
    if (!status) continue;
    const 연결 = u.linkedCardId ? 한줄(u.linkedCardId, 120) : '';
    합침.set(String(u.id).toLowerCase(), { id: String(u.id).toLowerCase(), status, ...(카드id꼴.test(연결) ? { linkedCardId: 연결 } : {}),
      ...(u.resultNote ? { resultNote: 한줄(u.resultNote, 한도.resultNote) } : {}) });
  }
  const ms = Number.isFinite(생성ms) ? 생성ms : new Date(clock()).getTime();
  const snapshot = {
    version: 1,
    generatedAt: new Date(ms).toISOString(),
    cards,
    directiveUpdates: 지시갱신고르기([...합침.values()], 한도.ids, reportedDone, reportedProgress),
    ackDirectiveIds: [...new Set((ackDirectiveIds || []).filter((x) => typeof x === 'string' && UUID꼴.test(x)).map((x) => x.toLowerCase()))].slice(0, 한도.ids),
    actionResults: (actionResults || []).map(결과정리).filter(Boolean).slice(0, 한도.ids),
  };
  const bytes = Buffer.byteLength(JSON.stringify(snapshot));
  const 셈 = {};
  for (const c of cards) 셈[c.status || '모름'] = (셈[c.status || '모름'] || 0) + 1;
  // 지금 지시 목록 전체 id · 완료 id — reportedDone 상한 정리와 reportedProgress 정리에 쓴다(서버로는 보내지 않는다, GC6)
  const 전체지시 = [...합침.values()];
  return { snapshot, bytes, tooLarge: bytes > 한도.bytes, boardReadable, warnings, counts: { cards: cards.length, byStatus: 셈, directiveUpdates: snapshot.directiveUpdates.length },
    allDirectiveIds: 전체지시.map((x) => x.id), doneDirectiveIds: 전체지시.filter((x) => x.status === 'done').map((x) => x.id) };
}

// ── 대표 지시 2파일 독립 멱등 기록(GA8) ─────────────────────────────────────

function 지시정리(d) {
  const id = String(d?.id || d?.directiveId || '').toLowerCase();
  if (!UUID꼴.test(id)) return null;
  // 제어 문자 제거 · 공백 정리 뒤에 다시 태그 꼴이 생길 수 있어(「[대표\u200e지시 #」 등) 정리 뒤에도 한 번 더 푼다(카본 B4)
  const 제목 = 태그풀기(한줄(태그풀기(d.title || ''), 한도.directiveTitle)).slice(0, 한도.directiveTitle).trim() || '(제목 없음)';
  return {
    directiveId: id,
    dept: 부서들.includes(d.dept) ? d.dept : '전체',
    priority: 우선순위들.includes(d.priority) ? d.priority : '보통',
    title: 제목,
    body: 태그풀기(여러줄(태그풀기(d.body || ''), 한도.directiveBody)).slice(0, 한도.directiveBody),
    createdAt: typeof d.createdAt === 'string' ? 한줄(d.createdAt, 40) : null,
  };
}

function 요청줄(x) {
  const 발췌 = 한줄(x.body, 한도.bodyExcerpt);
  // 짧은 태그(옛 줄과 호환)에 전체 id 표식을 덧붙인다 — 앞 8자가 같은 다른 지시와 헷갈리지 않게(GB3)
  return `- [ ] ${지시태그(x.directiveId)} (${x.priority}) ${x.title}${발췌 ? ` - ${발췌}` : ''} (원문: docs/오리진/수집함/대표지시.jsonl) ${전체id표식(x.directiveId)}`;
}

/**
 * 지시를 적을 요청.md 절(GPT GB4): ① 「## <부서>」 절이 있으면 그 절 ② 없으면 새키옛키[부서](MARKETING → PULSE · ACADEMY → LAB 등) 절이
 * 있으면 그 호환 절 — 수집기의 요청초점이 곧바로 읽는다 ③ 둘 다 없으면 「## <부서>」를 새로 만든다(전체일 때만 「## 전체」)
 */
function 요청절고르기(글, 부서) {
  const 키 = 부서들.includes(부서) ? 부서 : '전체';
  if (키 === '전체') return '전체';
  const 있음 = (이름) => String(글 || '').split(/\r?\n/).some((l) => l.replace(/\s+$/, '') === `## ${이름}`);
  if (있음(키)) return 키;
  const 옛 = 새키옛키()[키];
  if (옛 && 있음(옛)) return 옛;
  return 키;
}

/** 요청.md 글에 줄들을 부서 절 끝에 덧붙인 새 글. 절이 없으면 끝에 새로 만든다. 줄끝(CRLF/LF)은 원래 글을 따른다 */
function 요청덧붙이기(글, 부서, 줄들) {
  const 끝 = /\r\n/.test(글) ? '\r\n' : '\n';
  const 줄목록 = 글 ? 글.split(/\r?\n/) : ['# 수집 요청', ''];
  if (줄목록.length && 줄목록[줄목록.length - 1] === '') 줄목록.pop();
  const 머리 = `## ${부서}`;
  let 시작 = 줄목록.findIndex((l) => l.replace(/\s+$/, '') === 머리);
  if (시작 < 0) {
    while (줄목록.length && !줄목록[줄목록.length - 1].trim()) 줄목록.pop();
    줄목록.push('', 머리, '', ...줄들);
    return 줄목록.join(끝) + 끝;
  }
  let 다음 = 줄목록.findIndex((l, i) => i > 시작 && /^##(?!#)\s/.test(l));
  if (다음 < 0) 다음 = 줄목록.length;
  let 넣을 = 다음;
  while (넣을 > 시작 + 1 && !줄목록[넣을 - 1].trim()) 넣을--;
  const 앞빈줄 = 넣을 === 시작 + 1 ? [''] : [];
  const 뒤빈줄 = 다음 < 줄목록.length ? [''] : [];
  줄목록.splice(넣을, 다음 - 넣을, ...앞빈줄, ...줄들, ...뒤빈줄);
  return 줄목록.join(끝) + 끝;
}

/**
 * 요청.md에 이 지시 줄이 이미 있는가(GB3). 전체 id 표식 「(id:<UUID>)」이 있으면 있다.
 * 짧은 태그만 맞으면 옛 줄(전체 id 표식 없음)과 호환해 있다고 보되, 앞 8자가 같은 다른 지시(아는id)가 있거나
 * 그 태그 줄이 다른 전체 id 표식을 달고 있으면 어느 지시의 줄인지 알 수 없어 없다고 보고 새 줄을 쓴다
 */
function 요청에있음(글, id, 아는id = new Set()) {
  const 소 = String(id).toLowerCase();
  if (글.includes(전체id표식(소))) return true;
  const 태그 = 지시태그(소);
  if (!글.includes(태그)) return false;
  const 충돌 = [...아는id].some((x) => x !== 소 && 짧은id(x) === 짧은id(소));
  if (충돌) return false;
  return 글.split(/\r?\n/).some((l) => l.includes(태그) && !/\(id:[0-9a-f-]{36}\)/i.test(l));
}

/**
 * 받은 대표 지시를 두 파일에 서로 독립적으로 멱등 기록한다. 한쪽만 쓰고 끊겨도 다음 회차가 빠진 쪽만 채운다.
 *   → { recorded: [id…](두 파일 모두 확인된 지시 — ack 대상), jsonlAdded, requestAdded, invalid, errors }
 */
function 지시로컬기록(directives, { env = process.env, repoRoot, directivesFile, requestFile, clock = () => new Date(), 요청잠금 } = {}) {
  const 자리 = 자리들({ env, repoRoot, boardDir: repoRoot || '-', directivesFile, requestFile });
  const 지시들 = []; const invalid = []; const 본 = new Set();
  for (const d of Array.isArray(directives) ? directives : []) {
    const x = 지시정리(d);
    if (!x) { invalid.push(한줄(d?.id || '', 60)); continue; }
    if (본.has(x.directiveId)) continue;
    본.add(x.directiveId); 지시들.push(x);
  }
  const 결과 = { recorded: [], jsonlAdded: [], requestAdded: [], invalid, errors: [] };
  if (!지시들.length) return 결과;
  let jsonl됨 = new Set(); let 요청됨 = new Set();
  // 대표지시.jsonl과 요청.md를 오리진RSI.잠그고의 같은 잠금 묶음([대표지시.jsonl, 요청.md]) 안에서 읽고 고치고 원자 쓰기 한다 —
  // 다른 상태 파일로 도는 동시 동기화가 서로의 jsonl 줄을 덮어쓰지 않게(GB1 · GC2). 두 파일의 기록 성패는 서로 독립이다
  const 잠그고 = 요청잠금 || require('./오리진RSI.js').잠그고;
  try {
    잠그고([자리.지시, 자리.요청], 5000, () => {
      // 앞 8자 충돌 판정에 쓸 아는 지시 id(이번 지시 + 대표지시.jsonl, GB3)
      const 아는id = new Set(지시들.map((x) => x.directiveId));
      // ① 대표지시.jsonl
      try {
        const { 줄들, 글 } = jsonl읽기(자리.지시);
        const 있는 = new Set(줄들.map((v) => String(v.directiveId || '').toLowerCase()));
        for (const id of 있는) if (UUID꼴.test(id)) 아는id.add(id);
        const 새줄 = [];
        for (const x of 지시들) {
          if (있는.has(x.directiveId)) continue;
          새줄.push(JSON.stringify({ ...x, receivedAt: new Date(clock()).toISOString(), source: 'workspace' }));
          결과.jsonlAdded.push(x.directiveId);
        }
        if (새줄.length) 원자쓰기(자리.지시, `${글 && !/\n$/.test(글) ? `${글}\n` : 글}${새줄.join('\n')}\n`);
        jsonl됨 = new Set(지시들.map((x) => x.directiveId));
      } catch (e) { 결과.errors.push({ file: 'directives', error: 한줄(e?.message || e, 200) }); 결과.jsonlAdded = []; }
      // ② 요청.md — jsonl 결과와 상관없이 독립적으로 태그를 본다
      try {
        let 글 = '';
        try { 글 = fs.readFileSync(자리.요청, 'utf8'); } catch (e) { if (e.code !== 'ENOENT') throw e; }
        const 원래 = 글;
        const 새것 = [];
        for (const x of 지시들) {
          if (요청에있음(글, x.directiveId, 아는id)) continue;
          글 = 요청덧붙이기(글, 요청절고르기(글, x.dept), [요청줄(x)]);
          새것.push(x.directiveId);
        }
        if (글 !== 원래) 원자쓰기(자리.요청, 글);
        결과.requestAdded = 새것;
        요청됨 = new Set(지시들.map((x) => x.directiveId));
      } catch (e) { 결과.errors.push({ file: 'request', error: 한줄(e?.message || e, 200) }); }
    });
  } catch (e) {
    // 잠금을 얻지 못하면 두 파일 모두 이번 회차에 쓰지 않는다(다음 회차가 다시 기록한다)
    const 글 = 한줄(e?.message || e, 200);
    결과.jsonlAdded = []; 결과.requestAdded = [];
    jsonl됨 = new Set(); 요청됨 = new Set();
    결과.errors.push({ file: 'directives', error: 글 }, { file: 'request', error: 글 });
  }
  결과.recorded = 지시들.map((x) => x.directiveId).filter((id) => jsonl됨.has(id) && 요청됨.has(id));
  return 결과;
}

// ── 카드 결정 반영(CA5 · GA9) ──────────────────────────────────────────────

/**
 * 오리진판.js를 비동기 자식으로 부르는 실행기(카본 B3) — 이벤트 루프를 막지 않아 비차단동기화의 10초 마감 타이머가 제때 돈다.
 *   signal이 중단되거나 timeoutMs가 지나면 자식을 정리하고 { status: null, aborted | timedOut }으로 돌아온다(그 결정은 in_progress로 남아
 *   다음 회차가 판의 결정 기록으로 확인한다)
 */
function 기본보드실행({ 저장소, 판, env }) {
  // 반영할 저장소에 오리진판.js가 있으면 그 판을, 없으면(시험 판 폴더 등) 이 도구 저장소의 것을 쓴다. 판 폴더는 늘 SYNK_ORIGIN_BOARD_DIR로 고정한다
  const 저장소도구 = path.join(저장소, 'tools', '오리진판.js');
  const 도구 = fs.existsSync(저장소도구) ? 저장소도구 : path.join(뿌리, 'tools', '오리진판.js');
  return (args, { signal, timeoutMs = 120_000 } = {}) => new Promise((res) => {
    if (signal?.aborted) { res({ status: null, aborted: true, notStarted: true, stdout: '', stderr: '시작 전에 중단됐어요.' }); return; }
    let out = ''; let err = ''; let 끝남 = false; let 타이머 = null; let 자식;
    const 끝 = (v) => { if (끝남) return; 끝남 = true; if (타이머) clearTimeout(타이머); signal?.removeEventListener?.('abort', 중단); res(v); };
    const 죽이기 = () => { try { 자식?.kill?.('SIGKILL'); } catch { /* 이미 끝남 */ } };
    function 중단() { 죽이기(); 끝({ status: null, aborted: true, stdout: out, stderr: err || '중단됐어요.' }); }
    try {
      자식 = spawn(process.execPath, [도구, ...args], {
        cwd: path.dirname(path.dirname(도구)), windowsHide: true, shell: false, stdio: ['ignore', 'pipe', 'pipe'],
        env: { ...(env || process.env), SYNK_ORIGIN_BOARD_DIR: 판 },
      });
    } catch (e) { 끝({ status: null, stdout: '', stderr: String(e?.message || e) }); return; }
    자식.stdout?.setEncoding?.('utf8'); 자식.stderr?.setEncoding?.('utf8');
    자식.stdout?.on?.('data', (d) => { if (out.length < 4 * 1024 * 1024) out += d; });
    자식.stderr?.on?.('data', (d) => { if (err.length < 4 * 1024 * 1024) err += d; });
    자식.on('error', (e) => 끝({ status: null, stdout: out, stderr: err || String(e?.message || e) }));
    자식.on('close', (code) => 끝({ status: code, stdout: out, stderr: err }));
    if (Number(timeoutMs) > 0) {
      타이머 = setTimeout(() => { 죽이기(); 끝({ status: null, timedOut: true, stdout: out, stderr: err || '오리진판이 시간 안에 끝나지 않았어요.' }); }, Number(timeoutMs));
      타이머.unref?.();
    }
    signal?.addEventListener?.('abort', 중단, { once: true });
  });
}

function 결정정리(a) {
  if (!a || typeof a !== 'object') return null;
  // 서버 actionResults[].actionId는 UUID만 받는다 — 회신할 수 없는 결정은 받지 않고, 대소문자는 소문자로 맞춘다(카본 C3)
  const actionId = String(a.actionId || a.id || '');
  if (!UUID꼴.test(actionId)) return null;
  return {
    actionId: actionId.toLowerCase(),
    cardId: String(a.cardId || ''),
    decision: String(a.decision || ''),
    designFingerprint: String(a.designFingerprint || '').toLowerCase(),
    note: 한줄(a.note || '', 한도.note),
  };
}

function 실행요약(r) {
  const 글 = `${r?.stderr || ''} ${r?.stdout || ''}`.trim();
  return 한줄(글.replace(/^거절:\s*/, ''), 200);
}

// 결정마다 받는 카드 단계(GC5). 설계 승인은 유호님께에서만, 보류 · 수정 의견은 설계 단계(유호님께 · 설계중)에서만 받는다.
// 카드가 기획됨 · 만드는중 · 검수중 · 반영됨 등으로 넘어갔으면 설계 단계 결정이 낡은 것이라 카드를 건드리지 않는다(stale)
const 결정받는상태 = Object.freeze({ approve: Object.freeze(['유호님께']), hold: Object.freeze(['유호님께', '설계중']), revise: Object.freeze(['유호님께', '설계중']) });
/**
 * 판 기록 줄에 남기는 결정 기록 — 전체 actionId와 결정한 설계 지문(GPT GB6). in_progress만 남은 결정이 다시 오면
 * 카드 상태를 추측하지 않고 이 기록이 판에 있는지로 반영 여부를 확인한다
 */
const 결정기록 = (actionId, 지문) => `[결정 #${String(actionId).toLowerCase()} 지문 ${String(지문 || '').toLowerCase()}]`;
/** 예전(8자) 수정 의견 표식 — 이미 판에 남은 옛 줄을 읽기 위해서만 쓴다(GC11) */
const 결정표식 = (actionId) => `[결정 #${String(actionId).toLowerCase().slice(0, 8)}]`;
/** 장 글의 「## 기록」 절(다음 「## 」 절 전까지)의 「- 」 기록 줄들 */
function 기록절줄들(글) {
  const 줄 = String(글).split(/\r?\n/);
  const 시작 = 줄.findIndex((l) => /^##\s+기록\s*$/.test(l));
  if (시작 < 0) return [];
  const 결과 = [];
  for (let i = 시작 + 1; i < 줄.length && !/^##\s+/.test(줄[i]); i += 1) if (/^\s*-\s/.test(줄[i])) 결과.push(줄[i]);
  return 결과;
}
/** 판 글의 「## 기록」 절 기록 줄에 이 결정의 기록이 있는가 — 설계 본문 · 메모의 「[결정 #…]」 글은 반영으로 보지 않는다(GC4) */
// 닫힌 완전한 표식만 인정한다 — 지문을 주면 그 지문의 표식, 없으면 16진 지문과 닫는 「]」까지 갖춘 표식(GD2)
// 결정 종류마다 오리진판.js · 판직접반영이 실제로 적는 결정 줄 꼴과 맞아야 한다 — 같은 id의 다른 결정 줄이나 그 표식을 인용한
// 일반 적기 메모를 반영으로 보지 않는다(r6 GA9 · r7 GA9). 한글 뒤에는 \b가 서지 않아 공백 · 줄끝으로 끊는다
//   줄 끝($)의 표식을 1번 캡처로 꺼내 대조한다 — 인용문 안의 「글: … [결정 #…]」이 든 일반 기록 줄은 받지 않는다(r8 A2 · GA16)
const 결정줄꼴 = Object.freeze({
  approve: /^\s*-\s+\d{4}-\d\d-\d\d\s+\d\d:\d\d\s+[^:]+:\s+기획됨(?=\s+—\s+).*?(?:^|[\s—])글:\s+워크스페이스 설계 승인\s+(\[결정 #[0-9a-f-]+ 지문 [0-9a-f]+\])\s*$/,
  hold: /^\s*-\s+\d{4}-\d\d-\d\d\s+\d\d:\d\d\s+[^:]+:\s+보류\s+—\s+(?:.*[\s—])?글:\s+워크스페이스 보류:.*\s(\[결정 #[0-9a-f-]+ 지문 [0-9a-f]+\])\s*$/,
  revise: /^\s*-\s+\d{4}-\d\d-\d\d\s+\d\d:\d\d\s+[^:]+:\s+적음\s+—\s+워크스페이스 수정 의견:.*\s(\[결정 #[0-9a-f-]+(?: 지문 [0-9a-f]+)?\])\s*$/,
});
const 판에결정있음 = (글, actionId, decision, designFingerprint) => {
  const 꼴 = Object.hasOwn(결정줄꼴, decision) ? 결정줄꼴[decision] : null;
  if (!꼴) return false;
  const id = String(actionId).toLowerCase().replace(/[^0-9a-z-]/g, '');
  // 지문을 넘기면 그 지문의 표식만 받는다 — 구형 8자 표식으로 물러나지 않는다(r8 A2)
  if (typeof designFingerprint === 'string' && designFingerprint) return 기록절줄들(글).some((l) => 꼴.exec(l)?.[1] === 결정기록(actionId, designFingerprint));
  const 완전 = new RegExp(`^\\[결정 #${id} 지문 [0-9a-f]+\\]$`);
  // 구형 8자 표식은 지문을 생략했고 그 줄에 전체 지문 표식이 없을 때만 인정한다 — 다른 지문이 찍힌 줄을 8자 표식으로 오판하지 않는다
  const 구형 = (l, 표) => decision === 'revise' && 표 === `[결정 #${id.slice(0, 8)}]` && !/\[결정 #[0-9a-f-]+ 지문 /i.test(l);
  return 기록절줄들(글).some((l) => { const 표 = 꼴.exec(l)?.[1]; return Boolean(표) && (완전.test(표) || 구형(l, 표)); });
};

/**
 * 결정 로그에 줄들을 덧붙인다(로그 파일 잠금 안에서 읽기 → 원자 쓰기). 다른 상태 파일로 도는 두 동기화가 같은 로그를
 * 서로 덮어쓰지 않게 한다(GC3). 잠금이 바쁘면 던진다 — 부르는 쪽이 이번 결정을 보류하고 다음 회차에 다시 한다
 */
function 로그덧붙이기(로그, 줄들) {
  if (!줄들.length) return;
  fs.mkdirSync(path.dirname(로그), { recursive: true });
  const r = 장잠그고(로그, () => {
    const { 글 } = jsonl읽기(로그);
    원자쓰기(로그, `${글 && !/\n$/.test(글) ? `${글}\n` : 글}${줄들.map((x) => JSON.stringify(x)).join('\n')}\n`);
  });
  if (r.busy || r.aborted) throw new Error('결정 로그를 다른 동기화가 쓰는 중이에요.');
}

const 잠깐 = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const 장잠금기다림ms = 5000;

/**
 * tools/오리진판.js와 같은 장 잠금(판 폴더의 .<id>.md.lock, 배타 만들기)을 잡고 일을 한다 — 오리진판.js 상태 · 적기와 서로 배타다.
 *   5초 안에 못 잡으면 { busy: true }를 돌려준다(다음 회차에 다시).
 *   기한ms(절대 시각) · signal을 주면 기다리는 동안과 잠금을 얻은 직후에 다시 확인해 마감 · 중단이면 일을 하지 않고
 *   { aborted: true }를 돌려준다 — 마감이 지난 뒤 카드를 고치지 않는다(GC5)
 */
function 장잠그고(장파일, 일, { 기다림ms = 장잠금기다림ms, 기한ms, signal } = {}) {
  const 잠금 = path.join(path.dirname(장파일), `.${path.basename(장파일)}.lock`);
  const 끝 = Date.now() + 기다림ms;
  const 멈춤 = () => Boolean(signal?.aborted || (기한ms && Date.now() >= 기한ms));
  let fd;
  for (;;) {
    if (멈춤()) return { aborted: true };
    try { fd = fs.openSync(잠금, 'wx'); break; } catch (e) {
      if (!['EEXIST', 'EPERM', 'EACCES', 'EBUSY'].includes(e.code)) throw e;
      if (Date.now() >= 끝) return { busy: true };
      const 남음 = Math.min(끝, 기한ms || Infinity) - Date.now();
      잠깐(Math.max(1, Math.min(50, 남음)));
    }
  }
  try {
    try { fs.writeSync(fd, `pid ${process.pid} ${new Date().toISOString()} workspace-origin-sync`); } finally { fs.closeSync(fd); }
    if (멈춤()) return { aborted: true };
    return { 값: 일() };
  } finally {
    try { fs.unlinkSync(잠금); } catch { /* 이미 없음 */ }
  }
}

/** 장 글의 머리 「- 상태:」를 바꾸고(새상태가 있으면) 「## 기록」 절 끝에 한 줄을 넣은 새 글. 줄끝 · BOM · 끝 줄바꿈 모양을 지킨다 */
function 장글고치기(원래글, { 새상태, 기록줄 }) {
  const bom = 원래글.startsWith('\uFEFF') ? '\uFEFF' : '';
  const 몸 = bom ? 원래글.slice(1) : 원래글;
  const 끝 = /\r\n/.test(몸) ? '\r\n' : '\n';
  const 끝줄바꿈 = /\r?\n$/.test(몸);
  const 줄 = 몸.split(/\r?\n/);
  if (끝줄바꿈) 줄.pop();
  const 첫절 = 줄.findIndex((l) => /^##(?!#)[ \t]+\S/.test(l));
  const 머리끝 = 첫절 < 0 ? 줄.length : 첫절;
  if (새상태) {
    const i = 줄.slice(0, 머리끝).findIndex((l) => /^- 상태:/.test(l));
    if (i < 0) throw new Error('장 머리에 상태 줄이 없어요.');
    줄[i] = `- 상태: ${새상태}`;
  }
  const 기록머리 = 줄.findIndex((l, i) => i >= 머리끝 && /^##(?!#)[ \t]+기록[ \t]*$/.test(l));
  if (기록머리 < 0) throw new Error('장에 「## 기록」 절이 없어요.');
  let 다음 = 줄.findIndex((l, i) => i > 기록머리 && /^##(?!#)[ \t]+\S/.test(l));
  if (다음 < 0) 다음 = 줄.length;
  let 뒤 = -1;
  for (let i = 다음 - 1; i > 기록머리; i -= 1) if (줄[i].trim()) { 뒤 = i; break; }
  if (뒤 < 0) 줄.splice(기록머리 + 1, 0, '', 기록줄);
  else 줄.splice(뒤 + 1, 0, 기록줄);
  return bom + 줄.join(끝) + (끝줄바꿈 ? 끝 : '');
}

/** 같은 폴더의 임시 파일에 쓰고 rename으로 바꿔 끼운다 */
function 장원자쓰기(파일, 글) {
  const 임시 = path.join(path.dirname(파일), `.${path.basename(파일)}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2)}.tmp`);
  fs.writeFileSync(임시, 글, { encoding: 'utf8', flag: 'wx' });
  try {
    for (let n = 0; ; n += 1) {
      try { fs.renameSync(임시, 파일); return; } catch (e) {
        if (n >= 5 || !['EPERM', 'EBUSY', 'EACCES'].includes(e.code)) throw e;
        잠깐(50 * (n + 1));
      }
    }
  } catch (e) { try { fs.unlinkSync(임시); } catch { /* 이미 없음 */ } throw e; }
}

/**
 * 보류 · 수정 의견을 판 파일에 직접 반영한다(GPT GB3) — 오리진판.js와 같은 장 잠금 안에서 장을 다시 읽어 상태(설계 단계)와
 * 설계 지문을 다시 대조한 뒤, 오리진판.js 기록 꼴 그대로 한 줄을 넣고(보류는 머리 상태도) 원자 교체한다.
 *   → { status: 'applied'|'stale'|'stale_fingerprint'|'failed'|'busy', resultNote }
 */
function 판직접반영(파일, a, { 지금ms, 기한ms, signal } = {}) {
  const 판 = 판도구();
  const r = 장잠그고(파일, () => {
    const 원래글 = fs.readFileSync(파일, 'utf8');
    const 장 = 판.장풀기(원래글, 파일);
    const 상태 = 장.머리?.상태 || '';
    const 지금지문 = 판.설계지문(장);
    if (판에결정있음(원래글, a.actionId, a.decision, a.designFingerprint)) return { status: 'applied', resultNote: '앞 회차에 반영한 결정이에요(판 기록으로 확인).' };
    if (!결정받는상태[a.decision].includes(상태)) return { status: 'stale', resultNote: `카드가 이미 ${상태 || '다른'} 단계로 넘어가 설계 단계 결정은 반영하지 않았어요.` };
    if (a.designFingerprint !== 지금지문) {
      return { status: 'stale_fingerprint', resultNote: `결정한 뒤 설계가 바뀌었어요(결정한 설계 ${a.designFingerprint || '없음'}, 지금 설계 ${지금지문}). 새 설계를 보고 다시 결정해 주세요.` };
    }
    const 때 = 판.KST(지금ms());
    const 표 = 결정기록(a.actionId, 지금지문);
    const 기록줄 = a.decision === 'hold'
      ? `- ${때.날} ${때.시각} ${누가}: 보류 — 글: 워크스페이스 보류: ${a.note || '사유 없음'} ${표}`
      // 적기 줄은 오리진판.js 적기와 똑같이 「적음 — <글>」이다(글표 「글: 」는 상태 줄에만 붙는다)
      : `- ${때.날} ${때.시각} ${누가}: 적음 — 워크스페이스 수정 의견: ${a.note} ${표}`;
    const 새글 = 장글고치기(원래글, { 새상태: a.decision === 'hold' ? '보류' : null, 기록줄 });
    // 고친 글을 다시 풀어 상태와 기록 줄이 오리진판.js 규칙대로 읽히는지 확인한 뒤에만 바꿔 끼운다
    const 새장 = 판.장풀기(새글, 파일);
    if ((a.decision === 'hold' && 새장.머리?.상태 !== '보류') || !새장.전체기록.some((e) => String(e.글 || '').includes(표))) {
      return { status: 'failed', resultNote: '판 기록 줄을 오리진판 형식으로 만들지 못해 반영하지 않았어요.' };
    }
    장원자쓰기(파일, 새글);
    return { status: 'applied', resultNote: a.decision === 'hold' ? '카드를 보류로 옮겼어요.' : '수정 의견을 카드 기록에 남겼어요.' };
  }, { ...(기한ms ? { 기한ms } : {}), ...(signal ? { signal } : {}) });
  if (r.busy) return { status: 'busy', resultNote: '다른 회차가 이 카드를 고치는 중이라 다음 동기화에 다시 반영해요.' };
  // 마감 · 중단 — 카드를 고치지 않았다. in_progress로 남겨 다음 회차가 판 기록으로 확인한다(GC5)
  if (r.aborted) return { status: 'busy', aborted: true, resultNote: '동기화 마감에 걸려 카드를 고치지 않았어요(다음 동기화에 다시).' };
  return r.값;
}

/**
 * 카드 결정들을 반영하고 [{ actionId, status, resultNote }]를 돌려준다(async). 같은 actionId는 로컬 로그의 결과를 다시 쓴다(두 번 반영하지 않는다).
 *   판을 고치기 직전에 로그에 in_progress 줄을 먼저 남기고, 결과는 결정마다 곧바로 적는다(GC11). in_progress를 쓰지 못하면
 *   판을 고치지 않고 결과에서도 빼 다음 회차에 다시 받는다(카본 B1 · GPT GB7, 경고들에 남긴다).
 *   in_progress만 남은 결정이 다시 오면 판 기록의 [결정 #<전체 actionId> 지문 <지문>]으로 반영 여부를 확인한다(GPT GB6).
 *   runBoardCli를 주지 않은 실제 판 반영에서 보류 · 수정 의견은 장 잠금 안 재대조 뒤 판 파일에 직접 쓴다(GPT GB3). 승인은 오리진판.js를 부른다.
 */
async function 카드결정반영(actions, { env = process.env, repoRoot, boardDir, actionLogFile, 운영상태폴더, runBoardCli, signal, 시간제한ms, 경고들 } = {}) {
  const 시험 = 시험자리인가(env);
  const 자리 = 자리들({ env, repoRoot, boardDir, directivesFile: '-', requestFile: '-', actionLogFile, 운영상태폴더 });
  const 로그 = 자리.액션로그();
  const 이미 = new Map(); const 진행중 = new Map();
  for (const v of jsonl읽기(로그).줄들) {
    if (typeof v.actionId !== 'string') continue;
    const id = v.actionId.toLowerCase();
    if (결과상태들.includes(v.status)) { 이미.set(id, v); 진행중.delete(id); } else if (v.status === 'in_progress' && !이미.has(id)) 진행중.set(id, v);
  }
  // 시험 자리에서는 판 폴더나 저장소를 명시했을 때만 실제 오리진판.js를 부른다(자리들과 같은 격리 기준, 카본 C4)
  const 주입 = typeof runBoardCli === 'function';
  const 실제허용 = 주입 || !(시험 && !boardDir && !repoRoot);
  const 실행 = 주입 ? runBoardCli : (실제허용 ? 기본보드실행({ 저장소: 자리.저장소, 판: 자리.판, env }) : null);
  const 마감 = Number(시간제한ms) > 0 ? Date.now() + Number(시간제한ms) : null;
  const 판 = 판도구();
  const 결과 = [];
  const 경고 = (x) => { if (Array.isArray(경고들)) 경고들.push(x); };
  for (const 원 of Array.isArray(actions) ? actions : []) {
    const a = 결정정리(원);
    if (!a) continue;
    if (이미.has(a.actionId)) { const v = 이미.get(a.actionId); 결과.push({ actionId: a.actionId, status: v.status, resultNote: 한줄(v.resultNote || '', 한도.resultNote) }); continue; }
    const 끝 = (status, resultNote) => {
      const x = { actionId: a.actionId, status, resultNote: 한줄(resultNote, 한도.resultNote) };
      결과.push(x);
      이미.set(a.actionId, x); 진행중.delete(a.actionId);
      try { 로그덧붙이기(로그, [{ ...x, cardId: 한줄(a.cardId, 120), decision: 결정들.includes(a.decision) ? a.decision : 'unknown', at: new Date().toISOString() }]); } catch { /* 다음 회차에 판 기록으로 다시 맞춘다 */ }
    };
    if (!결정들.includes(a.decision)) { 끝('failed', '알 수 없는 카드 결정이에요.'); continue; }
    if (!판.id풀기(a.cardId)) { 끝('failed', '카드 이름 꼴이 맞지 않아요.'); continue; }
    const 파일 = path.join(자리.판, `${a.cardId}.md`);
    if (path.dirname(파일) !== 자리.판 || !fs.existsSync(파일)) { 끝('failed', '오리진 판에서 이 카드를 찾지 못했어요.'); continue; }
    let 장; let 판글;
    try { 판글 = fs.readFileSync(파일, 'utf8'); 장 = 판.장풀기(판글, 파일); } catch (e) { 끝('failed', `카드를 읽지 못했어요: ${한줄(e?.message || e, 120)}`); continue; }
    const 상태 = 장.머리?.상태 || '';
    // 판에 이 결정의 기록(전체 actionId)이 이미 있으면 다시 부르지 않고 applied로 닫는다 — 앞 회차가 반영 뒤 로그를 못 바꾸고 끊긴 경우(GC11 · GPT GB6)
    if (판에결정있음(판글, a.actionId, a.decision, a.designFingerprint)) {
      끝('applied', 진행중.has(a.actionId) ? '앞 회차에 반영한 결정이에요(판 기록으로 확인).' : '이 결정은 이미 카드 기록에 있어요.');
      continue;
    }
    const 받는 = 결정받는상태[a.decision];
    if (!받는.includes(상태)) {
      // 설계 승인은 설계중 카드(아직 유호님께 올라오지 않음)에는 내릴 수 없다 — 그 밖에 이미 다음 단계로 넘어간 카드는 낡은 결정이다
      if (a.decision === 'approve' && 상태 === '설계중') { 끝('failed', `유호님께 단계의 카드만 설계 승인할 수 있어요(지금 상태: ${상태}).`); continue; }
      끝('stale', `카드가 이미 ${상태 || '다른'} 단계로 넘어가 설계 단계 결정은 반영하지 않았어요.`);
      continue;
    }
    const 지금지문 = 판.설계지문(장);
    if (!지문꼴.test(a.designFingerprint) || a.designFingerprint !== 지금지문) {
      끝('stale_fingerprint', `결정한 뒤 설계가 바뀌었어요(결정한 설계 ${a.designFingerprint || '없음'}, 지금 설계 ${지금지문}). 새 설계를 보고 다시 결정해 주세요.`);
      continue;
    }
    const 표 = 결정기록(a.actionId, 지금지문);
    let args;
    if (a.decision === 'approve') args = ['상태', a.cardId, '기획됨', '--누가', 누가, '--유호님', '보셨음: 워크스페이스 승인', '--본설계', 지금지문, '--글', `워크스페이스 설계 승인 ${표}`];
    else if (a.decision === 'hold') {
      if (!(판.옮김표[상태] || []).includes('보류')) { 끝('failed', `지금 상태(${상태 || '모름'})에서는 보류로 옮길 수 없어요.`); continue; }
      args = ['상태', a.cardId, '보류', '--누가', 누가, '--글', `워크스페이스 보류: ${a.note || '사유 없음'} ${표}`];
    } else {
      if (!(판.적기받는상태.적음 || []).includes(상태)) { 끝('failed', `지금 상태(${상태 || '모름'})에는 의견을 적을 수 없어요.`); continue; }
      if (!a.note) { 끝('failed', '수정 의견이 비어 있어요.'); continue; }
      args = ['적기', a.cardId, '--누가', 누가, '--글', `워크스페이스 수정 의견: ${a.note} ${표}`];
    }
    if (!실행) { 끝('failed', '시험 자리에서는 실제 오리진 판을 고치지 않아요.'); continue; }
    if (signal?.aborted || (마감 !== null && Date.now() >= 마감)) break;
    // 판을 고치기 직전에 in_progress를 남긴다 — 이 줄을 못 쓰면 판을 고치지 않고 결과에서도 뺀다(서버가 다시 내려보내 다음 회차에 재시도, 카본 B1 · GPT GB7)
    try { 로그덧붙이기(로그, [{ actionId: a.actionId, status: 'in_progress', cardId: 한줄(a.cardId, 120), decision: a.decision, designFingerprint: 지금지문, at: new Date().toISOString() }]); 진행중.set(a.actionId, true); }
    catch (e) { 경고({ actionId: a.actionId, error: 한줄(`결정 로그를 쓰지 못해 이번에는 반영하지 않았어요(다음 동기화에 다시): ${e?.message || e}`, 한도.resultNote) }); continue; }
    if (!주입 && a.decision !== 'approve') {
      // 보류 · 수정 의견은 오리진판.js와 같은 장 잠금 안에서 다시 대조해 직접 쓴다(GPT GB3)
      let r;
      try { r = 판직접반영(파일, a, { 지금ms: () => 판.지금ms({}), ...(마감 !== null ? { 기한ms: 마감 } : {}), ...(signal ? { signal } : {}) }); } catch (e) { r = { status: 'failed', resultNote: `카드에 반영하지 못했어요: ${한줄(e?.message || e, 160)}` }; }
      if (r.status === 'busy') { 경고({ actionId: a.actionId, error: r.resultNote }); continue; }
      끝(r.status, r.resultNote);
      continue;
    }
    let r;
    const 남은ms = 마감 === null ? 120_000 : Math.max(1, 마감 - Date.now());
    try { r = await 실행(args, { ...(signal ? { signal } : {}), timeoutMs: Math.min(120_000, 남은ms) }); } catch (e) { r = { status: 1, stderr: String(e?.message || e) }; }
    // 중단 · 마감으로 끊기면 결과를 확정하지 않는다 — in_progress로 남겨 다음 회차가 판 기록으로 확인한다
    if (r && (r.aborted || r.timedOut) && r.status !== 0) { 경고({ actionId: a.actionId, error: '오리진판 실행이 마감에 걸려 다음 동기화에 확인해요.' }); continue; }
    if (r && r.status === 0) 끝('applied', a.decision === 'approve' ? '설계를 승인해 기획됨으로 옮겼어요.' : a.decision === 'hold' ? '카드를 보류로 옮겼어요.' : '수정 의견을 카드 기록에 남겼어요.');
    else 끝('failed', `오리진 판이 거절했어요: ${실행요약(r) || '까닭 모름'}`);
  }
  return 결과;
}

// ── 동기화 ────────────────────────────────────────────────────────────────

const 응답요약 = (r) => (r && typeof r === 'object' ? { ok: r.ok === true, stored: r.stored === true, reason: r.reason || '', revision: r.revision ?? null } : null);

/**
 * 한 번 동기화한다. dryRun(기본)은 판만 만들고 로그인 · 네트워크 0회.
 *   실행: 잠금 → 로그인 → sync(밀린 ackDirectiveIds · actionResults 포함) → pendingDirectives 기록 · pendingCardActions 반영 →
 *   새 ack · 결과를 상태 파일에 원자 저장 → 두 번째 sync(바뀐 판 + ack + 결과) → finally 로그아웃.
 */
async function 동기화실행({ env = process.env, repoRoot, boardDir, directivesFile, requestFile, actionLogFile, stateFile, 운영상태폴더, connect, dryRun = true,
  runBoardCli, clock = () => new Date(), signal, 시간제한ms, logout = !(env || process.env).SYNK_WORKSPACE_SESSION, 받기 = true } = {}) {
  // 받기: false — 판 스냅샷과 밀린 ack · 결과만 올리고 새 지시 · 카드 결정은 받지 않는다(pullPending:false).
  //   오리진 현황판 동기화(카드 올림 + 지시 · 결재 받기)는 결정을 반영하는 작업본의 tools/오리진워크스페이스동기.js --실행 전용이다.
  //   운영 사본(tools/운영사본.js)은 더 이상 부르지 않는다 — 운영 사본의 옛 판이 작업본의 미push 설계 · 결재를 덮지 않게(GPT GB1)
  const 위치 = { env, repoRoot, boardDir, directivesFile };
  const 마감 = Number(시간제한ms) > 0 ? Date.now() + Number(시간제한ms) : null;
  const 중단됨 = () => Boolean(signal?.aborted || (마감 !== null && Date.now() >= 마감));
  const 시험 = 시험자리인가(env);
  if (dryRun) {
    const 판 = 스냅샷짓기({ ...위치, clock });
    return { ok: true, sent: false, bytes: 판.bytes, counts: 판.counts, warnings: 판.warnings, boardReadable: 판.boardReadable, snapshot: 판.snapshot };
  }
  // 시험 자리에서는 주입 connect 없이 실제 작업실 연결기를 절대 부르지 않는다(우회 환경 변수 없음, GC8)
  if (시험 && typeof connect !== 'function') {
    return { ok: false, skipped: true, reason: 'TEST_NO_CONNECT' };
  }
  const 자리 = 자리들({ env, repoRoot, boardDir, directivesFile, requestFile, actionLogFile, stateFile, 운영상태폴더 });
  const 상태파일 = 자리.상태파일();
  const { OS잠금 } = require('./OS잠금.js');
  fs.mkdirSync(path.dirname(상태파일), { recursive: true });
  const 잠금 = OS잠금(상태파일.replace(/\.json$/i, '') + '.lock.sqlite', { 기다림ms: 2000 });
  if (잠금.busy) return { ok: false, skipped: true, reason: 'BUSY' };
  let ws = null; let 보냄 = false;
  let 직전ms = 0;
  const 다음ms = () => { const 지금 = new Date(clock()).getTime(); const ms = 직전ms && 직전ms - 지금 < 4 * 60_000 ? Math.max(지금, 직전ms + 1) : 지금; 직전ms = ms; return ms; };
  const 시간끝 = (단계) => ({ ok: false, timeout: true, sent: 보냄, 단계, error: '오리진 현황판 동기화 시간제한에 걸려 멈췄어요(다음 동기화에 이어서).' });
  // 판을 읽지 못한(폴더 없음 · 읽기 실패) 스냅샷은 cards: []로 현황판을 지울 수 있어 절대 보내지 않는다(GC7)
  const 판못읽음 = (판) => Object.assign(new Error(`오리진 판을 읽지 못해 현황판을 올리지 않았어요: ${판.warnings.find((w) => w.source === 'board')?.error || '까닭 모름'}`), { 판못읽음: true });
  // 끌기: false — 회신(ACK · actionResults) 전용 두 번째 sync는 pullPending:false로 보내 두 요청 사이에 새로 등록된 지시 · 결정이
  //   PC가 처리하지 않은 채 dispatchedAt으로 잠기지 않게 한다(GC8)
  const 보내기 = async (판상태, { 끌기 = 받기 } = {}) => {
    const 판 = 스냅샷짓기({ ...위치, clock, 생성ms: 다음ms(), ackDirectiveIds: 판상태.ackDirectiveIds, actionResults: 판상태.actionResults,
      ...(({ reportedDone, reportedProgress }) => ({ reportedDone, reportedProgress }))(상태읽기(상태파일)) });
    if (판.boardReadable === false) throw 판못읽음(판);
    if (판.tooLarge) throw new Error('오리진 판 스냅샷이 너무 커서 올리지 않았어요.');
    if (!끌기) 판.snapshot.pullPending = false;
    상태쓰기(상태파일, { ...상태읽기(상태파일), lastGeneratedAt: 판.snapshot.generatedAt });
    const r = await ws.post(경로들.sync, 판.snapshot, ...(signal ? [{ signal }] : []));
    보냄 = true; // 서버가 응답했다 — 판이 실제로 닿았다(C6)
    return { 판, r };
  };
  // 서버가 판을 받았다 — 보낸 ack · 결과를 덜고, 보낸 done 지시를 reportedDone에 기록한다(GPT GB5).
  // 서버 응답에 updated 배열이 있으면 그 안에 든 done만 기록한다(r4 · Fable P2, 건너뛴 완료 보고를 다음 회차에 다시 싣는다)
  const 덜기 = (보낸, 응답) => {
    // 응답 유실 뒤 다시 보낸 done은 서버가 updated 대신 confirmedDone으로 알려 준다 — 둘을 합쳐 기록한다(재전송 영구 반복 방지)
    const 받은id들 = 응답 && Array.isArray(응답.updated)
      ? [...응답.updated, ...(Array.isArray(응답.confirmedDone) ? 응답.confirmedDone : [])] : null;
    const 지금 = 상태읽기(상태파일);
    const ack = new Set(보낸.snapshot.ackDirectiveIds); const 결과 = new Set(보낸.snapshot.actionResults.map((x) => x.actionId));
    상태쓰기(상태파일, { ...지금, ackDirectiveIds: 지금.ackDirectiveIds.filter((x) => !ack.has(x)), actionResults: 지금.actionResults.filter((x) => !결과.has(x.actionId)),
      reportedDone: 보고됨더하기(지금.reportedDone, 보낸, new Date(clock()).toISOString(), 받은id들),
      // 서버 updated가 확인한 비완료 지시의 진행 서명만 기록한다 — 같은 진행은 다음 회차에 앞자리를 차지하지 않는다(GC6)
      reportedProgress: 보고진행더하기(지금.reportedProgress, 보낸, 받은id들) });
  };
  const 상태못읽음결과 = (e) => ({ ok: false, sent: 보냄, stateUnreadable: true, error: 한줄(e?.message || e, 300) });
  try {
    // 상태 파일이 손상됐으면 빈 상태로 덮어쓰지 않고 로그인 없이 멈춘다(GC2 · C4)
    const 처음 = 상태읽기(상태파일);
    직전ms = Date.parse(처음.lastGeneratedAt) || 0;
    // 로그인 전에 판을 한 번 읽어 본다 — 판을 못 읽으면 로그인 · 네트워크 없이 멈춘다(GC7)
    const 미리판 = 스냅샷짓기({ ...위치, clock });
    if (미리판.boardReadable === false) {
      return { ok: false, sent: false, boardReadable: false, warnings: 미리판.warnings, error: 판못읽음(미리판).message };
    }
    if (중단됨()) return 시간끝('로그인 전');
    const open = connect || ((o) => require('../작업실예약.js').connect({ ...(signal ? { fetchImpl: 신호fetch(signal) } : {}), ...o }));
    ws = await open(signal ? { signal } : {});
    if (중단됨()) return 시간끝('로그인 뒤');
    const 첫 = await 보내기(처음);
    if (!첫.r || 첫.r.ok !== true) throw new Error('오리진 현황판 동기화 응답을 확인하지 못했어요.');
    덜기(첫.판, 첫.r);
    // 지난 회차에 기록하지 못한 지시를 먼저 받고, 이번에 받은 지시는 기록 전에 상태 파일에 남긴다(기록 중 끊겨도 잃지 않게).
    // 서버는 이번 응답으로 지시에 dispatchedAt을 찍었으므로 마감 검사보다 먼저 저장한다 — 마감을 넘겨도 다음 회차가 이어서 기록한다(카본 C2)
    const 받은지시 = (받기 && Array.isArray(첫.r.pendingDirectives) ? 첫.r.pendingDirectives : []).map(지시정리).filter(Boolean);
    const 지시맵 = new Map((받기 ? 상태읽기(상태파일).retryDirectives : []).map((x) => [x.directiveId, x]));
    for (const x of 받은지시) 지시맵.set(x.directiveId, x);
    const 지시들 = [...지시맵.values()];
    if (받은지시.length) 상태쓰기(상태파일, { ...상태읽기(상태파일), retryDirectives: 지시들 });
    if (중단됨()) return 시간끝('첫 응답 뒤');
    const 결정들목록 = 받기 && Array.isArray(첫.r.pendingCardActions) ? 첫.r.pendingCardActions : [];
    const 기록 = 지시들.length ? 지시로컬기록(지시들, { env, repoRoot: 자리.저장소, directivesFile: 자리.지시, requestFile: 자리.요청, clock }) : null;
    if (중단됨()) {
      if (기록?.recorded.length) {
        const s = 상태읽기(상태파일); const 됨 = new Set(기록.recorded);
        상태쓰기(상태파일, { ...s, ackDirectiveIds: [...new Set([...s.ackDirectiveIds, ...됨])], retryDirectives: s.retryDirectives.filter((x) => !됨.has(x.directiveId)) });
      }
      return 시간끝('지시 기록 뒤');
    }
    const 결정경고 = [];
    const 반영 = 결정들목록.length ? await 카드결정반영(결정들목록, { env, repoRoot: 자리.저장소, boardDir: 자리.판, actionLogFile: 자리.액션로그(), runBoardCli,
      ...(signal ? { signal } : {}), ...(마감 !== null ? { 시간제한ms: Math.max(1, 마감 - Date.now()) } : {}), 경고들: 결정경고 }) : [];
    const 마감뒤 = 중단됨();
    const s = 상태읽기(상태파일);
    const 새결과 = new Map(s.actionResults.map((x) => [x.actionId, x]));
    for (const x of 반영) 새결과.set(x.actionId, x);
    const 기록됨 = new Set(기록?.recorded || []);
    상태쓰기(상태파일, { ...s, ackDirectiveIds: [...new Set([...s.ackDirectiveIds, ...기록됨])], actionResults: [...새결과.values()],
      retryDirectives: s.retryDirectives.filter((x) => !기록됨.has(x.directiveId)) });
    // 카드 결정 반영 중에 마감 · 중단됐으면 회신할 것이 없어도 성공으로 보고하지 않는다(C1) — 결과는 상태 파일에 남아 다음 회차에 간다
    if (마감뒤) return 시간끝('카드 결정 반영 뒤');
    let r2 = null; let 둘째시도 = false;
    const 둘째상태 = 상태읽기(상태파일);
    if (둘째상태.ackDirectiveIds.length || 둘째상태.actionResults.length) {
      if (중단됨()) return 시간끝('두 번째 동기화 전');
      둘째시도 = true;
      try {
        const 둘 = await 보내기(둘째상태, { 끌기: false });
        r2 = 둘.r;
        if (r2?.ok === true) 덜기(둘.판, r2);
      } catch (e) { r2 = { ok: false, error: 한줄(e?.message || e, 200) }; }
    }
    // 두 번째(ack · 결과 회신) sync가 실패하면(응답 없음 · ok 아님 · 오류) ack · 결과는 상태 파일에 남아 다음 회차에 다시 가지만,
    // 이번 회차는 ok:false로 알려 CLI가 종료 코드 1로 끝난다(GD4)
    const 둘째실패 = 둘째시도 && (!r2 || r2.ok !== true || Boolean(r2.error));
    return { ok: !둘째실패, sent: true, bytes: 첫.판.bytes, counts: 첫.판.counts, first: 응답요약(첫.r), second: r2?.error ? r2 : 응답요약(r2),
      ...(둘째실패 ? { secondFailed: true, error: `결과 회신(두 번째 동기화)이 실패했어요: ${한줄(r2?.error || r2?.reason || '응답을 확인하지 못했어요.', 200)} 다음 동기화에 다시 보내요.` } : {}),
      directives: 기록 ? { recorded: 기록.recorded, jsonlAdded: 기록.jsonlAdded, requestAdded: 기록.requestAdded, errors: 기록.errors } : null,
      actionResults: 반영, ...(결정경고.length ? { actionWarnings: 결정경고 } : {}) };
  } catch (e) {
    if (e?.판못읽음) return { ok: false, sent: false, boardReadable: false, error: 한줄(e.message, 300) };
    if (e?.상태못읽음) return 상태못읽음결과(e);
    if (중단됨()) return 시간끝('응답 대기');
    return { ok: false, sent: 보냄, error: 한줄(e?.message || e, 300) };
  } finally {
    // 로그아웃은 이미 중단됐을 수 있는 동기화 signal을 쓰지 않고 따로 2초 마감으로 보낸다(연결 fetch도 /api/logout은 2초 마감, 카본 B1)
    if (ws && logout) { try { await ws.post(경로들.logout, {}, { signal: AbortSignal.timeout(2000) }); } catch { /* 세션은 서버 기한에 끝난다 */ } }
    잠금.풀기();
  }
}

/** 시간 초과로 멈춤 신호를 보낸 뒤 안쪽 실행이 잠금을 풀 때까지 기다리는 최대 시간 */
// /api/logout 2초 마감보다 길게 기다린다(C2)
const 정리대기ms = 2500;
/** 운영사본.js 앞뒤에서 부르는 동기화 — 예외를 내지 않고 시간제한ms(기본 10초) 안에 돌아온다 */
async function 비차단동기화({ env = process.env, 시간제한ms = 10_000, ...옵션 } = {}) {
  try {
    if (String(env?.SYNK_ORIGIN_WS_SYNC || '').trim().toLowerCase() === 'off') return { ok: true, skipped: true, reason: 'OFF' };
    if (시험자리인가(env) && typeof 옵션.connect !== 'function') return { ok: false, skipped: true, reason: 'TEST_NO_CONNECT' };
    const ac = new AbortController();
    let 타이머; let 늦었음 = false;
    const 실행 = 동기화실행({ env, dryRun: false, ...옵션, signal: ac.signal, 시간제한ms }).catch((e) => ({ ok: false, error: 한줄(e?.message || e, 300) }));
    const 늦음 = new Promise((res) => {
      타이머 = setTimeout(() => { 늦었음 = true; ac.abort(); res({ ok: false, timeout: true, error: `오리진 현황판 동기화가 ${Math.round(시간제한ms / 1000)}초 안에 끝나지 않았어요.` }); }, 시간제한ms);
      타이머.unref?.();
    });
    try {
      const 먼저 = await Promise.race([실행, 늦음]);
      if (!늦었음) return 먼저;
      // 멈춤 신호를 보낸 뒤 곧바로 돌아가지 않고 안쪽 실행이 finally에서 OS 잠금을 풀 때까지 잠깐(정리대기ms) 기다린다.
      // 그래야 다음 호출이 BUSY로 막히지 않고, Windows에서 잠금 파일이 열린 채 상태 폴더를 지우다 EPERM이 나지 않는다.
      // 그 안에 끝나면 안쪽 결과를, 아니면 시간 초과 결과를 돌려준다.
      let 정리타이머;
      const 정리끝 = new Promise((res) => { 정리타이머 = setTimeout(() => res(null), 정리대기ms); 정리타이머.unref?.(); });
      try {
        const 안쪽 = await Promise.race([실행, 정리끝]);
        return 안쪽 ?? 먼저;
      } finally { clearTimeout(정리타이머); }
    } finally { clearTimeout(타이머); }
  } catch (e) { return { ok: false, error: 한줄(e?.message || e, 300) }; }
}

module.exports = {
  스냅샷짓기, 지시로컬기록, 요청에있음, 신호fetch, 카드결정반영, 동기화실행, 비차단동기화, 지시진행찾기, 요청덧붙이기, 요청줄, 지시태그, 상태폴더, 상태읽기, 자리들,
  지시갱신고르기, 결과정리, 결정정리, 결정표식, 결정기록, 결정받는상태, 제어, 한줄, 설계요약, 요약절들, 요청절고르기, 새키옛키, 보고됨더하기, 보고됨정리,
  판직접반영, 판에결정있음, 장글고치기, 장잠그고, 기본보드실행, 카드요약,
  경로들, 한도, 부서들, 우선순위들, 상태바꿈, 누가, 서버카드키, 지시진행상태들,
};
