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
 *   await 비차단동기화(옵션) — 10초 마감, 예외를 내지 않는다(운영사본.js 호출용)
 *
 * 안전: 시험 자리(NODE_TEST_CONTEXT)에서는 connect를 주입하지 않으면 네트워크 0회이고, 판 · 수집함 · 상태 폴더를 명시하지 않으면
 *       실제 공용 저장소나 사용자 AppData를 건드리지 않는다. 올리는 글은 모두 마스킹글을 거쳐 길이를 자른다.
 *       오리진판.js는 정적 인자 배열로만 부르고(shell 없음), 사용자 글은 「--글」 값 한 칸으로만 넘긴다.
 * 시험: node --test tests/워크스페이스5대동기.test.js
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const 승인동기 = require('./워크스페이스승인동기.js');
const { 마스킹글, 시험자리인가 } = 승인동기;
const 판도구 = () => require('../오리진판.js');

const 뿌리 = path.resolve(__dirname, '..', '..');
const 경로들 = Object.freeze({ sync: '/api/origin-board/sync', logout: '/api/logout' });
const 한도 = Object.freeze({ cards: 400, title: 200, summary: 500, ownerNote: 300, note: 600, directiveTitle: 140, directiveBody: 2000,
  bodyExcerpt: 120, resultNote: 300, ids: 200, bytes: 850 * 1024 });
const 부서들 = Object.freeze(['전체', 'LAB', 'SHIFT', 'PULSE', 'PATH', 'ARTIST', 'CONTENTS', 'ACADEMY', 'LIFE', 'MARKETING']);
const 요청절부서 = Object.freeze(['LAB', 'SHIFT', 'PULSE', 'PATH']);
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
const 태그풀기 = (s) => String(s).replace(/\[\s*대표\s*지시\s*#/g, '(대표 지시 ');
const 짧은id = (id) => String(id).toLowerCase().slice(0, 8);
const 지시태그 = (id) => `[대표 지시 #${짧은id(id)}]`;

// ── 자리 ──────────────────────────────────────────────────────────────────

function 상태폴더(env = process.env) {
  if (env?.SYNK_OPS_STATE_DIR) return path.resolve(env.SYNK_OPS_STATE_DIR);
  if (env?.LOCALAPPDATA) return path.join(env.LOCALAPPDATA, 'synk', 'ops');
  // 시험 자리에서는 실제 사용자 AppData로 떨어지지 않는다(fail-closed)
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
    액션로그: () => path.resolve(actionLogFile || path.join(상태(), 'origin-card-actions.jsonl')),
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
  const 줄들 = [];
  for (const 줄 of 글.split(/\r?\n/)) {
    if (!줄.trim()) continue;
    try { const v = JSON.parse(줄); if (v && typeof v === 'object') 줄들.push(v); } catch { /* 깨진 줄은 건너뛴다 */ }
  }
  return { 줄들, 글 };
}

function 상태읽기(파일) {
  try {
    const v = JSON.parse(fs.readFileSync(파일, 'utf8'));
    return {
      // 서버가 받는 UUID 소문자로만 남긴다 — 보낼 수 없는 항목이 상태 파일에 영구히 남아 두 번째 sync를 되풀이하지 않게(카본 C3)
      ackDirectiveIds: [...new Set(Array.isArray(v?.ackDirectiveIds) ? v.ackDirectiveIds.filter((x) => typeof x === 'string' && UUID꼴.test(x)).map((x) => x.toLowerCase()) : [])],
      actionResults: Array.isArray(v?.actionResults) ? v.actionResults.filter((x) => x && typeof x.actionId === 'string' && UUID꼴.test(x.actionId))
        .map((x) => ({ ...x, actionId: x.actionId.toLowerCase() })) : [],
      // 서버가 이미 내준(dispatchedAt) 지시를 기록하지 못했을 때 다음 회차가 다시 기록하려고 남긴 마스킹된 지시
      retryDirectives: Array.isArray(v?.retryDirectives) ? v.retryDirectives.map(지시정리).filter(Boolean) : [],
      lastGeneratedAt: typeof v?.lastGeneratedAt === 'string' ? v.lastGeneratedAt : null,
    };
  } catch { return { ackDirectiveIds: [], actionResults: [], retryDirectives: [], lastGeneratedAt: null }; }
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
    summary: 한줄(절글(장, '한 문장'), 한도.summary),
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
  for (const d of 지시줄들) {
    const id = String(d?.directiveId || '').toLowerCase();
    if (!UUID꼴.test(id) || 본id.has(id)) continue;
    본id.add(id);
    let 고른 = null;
    for (const { 장, 글 } of 본문들) {
      if (!글.includes(`#${짧은id(id)}`) && !글.includes(id)) continue;
      const status = 상태바꿈[장.머리?.상태];
      if (!status) continue;
      if (!고른 || 진행차례[status] > 진행차례[고른.status] || (진행차례[status] === 진행차례[고른.status] && 장.id < 고른.linkedCardId)) {
        고른 = { id, status, linkedCardId: 장.id };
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

/** directiveUpdates를 상한까지 고른다 — 진행 중(planned · building · reviewing)을 먼저 넣고 남은 자리에 done을 넣는다(GC12) */
function 지시갱신고르기(목록, 상한 = 한도.ids) {
  const 진행 = 목록.filter((x) => x.status !== 'done');
  const 끝 = 목록.filter((x) => x.status === 'done');
  return [...진행, ...끝].slice(0, 상한);
}

/**
 * 판 스냅샷을 짓는다(네트워크 0회). directiveUpdates를 주면 자동 추적 결과 위에 덮어쓴다(같은 id는 준 값이 이긴다).
 */
function 스냅샷짓기({ env = process.env, repoRoot, boardDir, directivesFile, clock = () => new Date(), ackDirectiveIds = [], directiveUpdates, actionResults = [], 생성ms } = {}) {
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
    directiveUpdates: 지시갱신고르기([...합침.values()]),
    ackDirectiveIds: [...new Set((ackDirectiveIds || []).filter((x) => typeof x === 'string' && UUID꼴.test(x)).map((x) => x.toLowerCase()))].slice(0, 한도.ids),
    actionResults: (actionResults || []).map(결과정리).filter(Boolean).slice(0, 한도.ids),
  };
  const bytes = Buffer.byteLength(JSON.stringify(snapshot));
  const 셈 = {};
  for (const c of cards) 셈[c.status || '모름'] = (셈[c.status || '모름'] || 0) + 1;
  return { snapshot, bytes, tooLarge: bytes > 한도.bytes, boardReadable, warnings, counts: { cards: cards.length, byStatus: 셈, directiveUpdates: snapshot.directiveUpdates.length } };
}

// ── 대표 지시 2파일 독립 멱등 기록(GA8) ─────────────────────────────────────

function 지시정리(d) {
  const id = String(d?.id || d?.directiveId || '').toLowerCase();
  if (!UUID꼴.test(id)) return null;
  const 제목 = 한줄(태그풀기(d.title || ''), 한도.directiveTitle) || '(제목 없음)';
  return {
    directiveId: id,
    dept: 부서들.includes(d.dept) ? d.dept : '전체',
    priority: 우선순위들.includes(d.priority) ? d.priority : '보통',
    title: 제목,
    body: 여러줄(태그풀기(d.body || ''), 한도.directiveBody),
    createdAt: typeof d.createdAt === 'string' ? 한줄(d.createdAt, 40) : null,
  };
}

function 요청줄(x) {
  const 발췌 = 한줄(x.body, 한도.bodyExcerpt);
  return `- [ ] ${지시태그(x.directiveId)} (${x.priority}) ${x.title}${발췌 ? ` - ${발췌}` : ''} (원문: docs/오리진/수집함/대표지시.jsonl)`;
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
  // ① 대표지시.jsonl
  try {
    const { 줄들, 글 } = jsonl읽기(자리.지시);
    const 있는 = new Set(줄들.map((v) => String(v.directiveId || '').toLowerCase()));
    const 새줄 = [];
    for (const x of 지시들) {
      if (있는.has(x.directiveId)) continue;
      새줄.push(JSON.stringify({ ...x, receivedAt: new Date(clock()).toISOString(), source: 'workspace' }));
      결과.jsonlAdded.push(x.directiveId);
    }
    if (새줄.length) 원자쓰기(자리.지시, `${글 && !/\n$/.test(글) ? `${글}\n` : 글}${새줄.join('\n')}\n`);
    jsonl됨 = new Set(지시들.map((x) => x.directiveId));
  } catch (e) { 결과.errors.push({ file: 'directives', error: 한줄(e?.message || e, 200) }); 결과.jsonlAdded = []; }
  // ② 요청.md — jsonl 결과와 상관없이 독립적으로 태그를 본다. 오리진판.js 점검 --요청발행(오리진RSI.js)과 같은 파일 잠금(요청.md.lock)
  //    안에서 읽기 → 고치기 → 원자 쓰기를 해 두 쪽이 서로의 줄을 덮어쓰지 않게 한다(GC2)
  try {
    const 잠그고 = 요청잠금 || require('./오리진RSI.js').잠그고;
    결과.requestAdded = 잠그고(자리.요청, 5000, () => {
      let 글 = '';
      try { 글 = fs.readFileSync(자리.요청, 'utf8'); } catch (e) { if (e.code !== 'ENOENT') throw e; }
      const 원래 = 글;
      const 새것 = [];
      for (const x of 지시들) {
        if (글.includes(지시태그(x.directiveId))) continue;
        const 절 = 요청절부서.includes(x.dept) ? x.dept : '전체';
        글 = 요청덧붙이기(글, 절, [요청줄(x)]);
        새것.push(x.directiveId);
      }
      if (글 !== 원래) 원자쓰기(자리.요청, 글);
      return 새것;
    });
    요청됨 = new Set(지시들.map((x) => x.directiveId));
  } catch (e) { 결과.errors.push({ file: 'request', error: 한줄(e?.message || e, 200) }); }
  결과.recorded = 지시들.map((x) => x.directiveId).filter((id) => jsonl됨.has(id) && 요청됨.has(id));
  return 결과;
}

// ── 카드 결정 반영(CA5 · GA9) ──────────────────────────────────────────────

function 기본보드실행({ 저장소, 판, env }) {
  // 반영할 저장소에 오리진판.js가 있으면 그 판을, 없으면(시험 판 폴더 등) 이 도구 저장소의 것을 쓴다. 판 폴더는 늘 SYNK_ORIGIN_BOARD_DIR로 고정한다
  const 저장소도구 = path.join(저장소, 'tools', '오리진판.js');
  const 도구 = fs.existsSync(저장소도구) ? 저장소도구 : path.join(뿌리, 'tools', '오리진판.js');
  return (args) => {
    const r = spawnSync(process.execPath, [도구, ...args], {
      cwd: path.dirname(path.dirname(도구)), encoding: 'utf8', timeout: 120_000, windowsHide: true, maxBuffer: 4 * 1024 * 1024,
      env: { ...(env || process.env), SYNK_ORIGIN_BOARD_DIR: 판 },
    });
    return { status: r.status, stdout: r.stdout || '', stderr: r.stderr || (r.error ? String(r.error.message) : '') };
  };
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
/** 수정 의견 기록 줄에 붙이는 결정 표식 — 로그 교체가 실패한 뒤 같은 결정이 다시 와도 판에 두 줄 남기지 않게 판 기록에서 찾는다(GC11) */
const 결정표식 = (actionId) => `[결정 #${String(actionId).toLowerCase().slice(0, 8)}]`;

/** 결정 로그에 줄들을 덧붙인다(읽기 → 원자 쓰기) */
function 로그덧붙이기(로그, 줄들) {
  if (!줄들.length) return;
  const { 글 } = jsonl읽기(로그);
  원자쓰기(로그, `${글 && !/\n$/.test(글) ? `${글}\n` : 글}${줄들.map((x) => JSON.stringify(x)).join('\n')}\n`);
}

/**
 * 카드 결정들을 반영하고 [{ actionId, status, resultNote }]를 돌려준다. 같은 actionId는 로컬 로그의 결과를 다시 쓴다(두 번 반영하지 않는다).
 *   오리진판.js를 부르기 직전에 로그에 in_progress 줄을 먼저 남기고, 결과는 결정마다 곧바로 적는다(GC11).
 *   in_progress만 남은 결정이 다시 오면(앞 회차가 반영 뒤 로그를 못 바꾸고 끊김) 판에서 반영 흔적(결정 표식 · 옮겨진 상태)을 찾아 applied로 닫는다.
 */
function 카드결정반영(actions, { env = process.env, repoRoot, boardDir, actionLogFile, runBoardCli } = {}) {
  const 시험 = 시험자리인가(env);
  const 자리 = 자리들({ env, repoRoot, boardDir, directivesFile: '-', requestFile: '-', actionLogFile });
  const 로그 = 자리.액션로그();
  const 이미 = new Map(); const 진행중 = new Map();
  for (const v of jsonl읽기(로그).줄들) {
    if (typeof v.actionId !== 'string') continue;
    const id = v.actionId.toLowerCase();
    if (결과상태들.includes(v.status)) { 이미.set(id, v); 진행중.delete(id); } else if (v.status === 'in_progress' && !이미.has(id)) 진행중.set(id, v);
  }
  // 시험 자리에서는 판 폴더나 저장소를 명시했을 때만 실제 오리진판.js를 부른다(자리들과 같은 격리 기준, 카본 C4)
  const 실행 = typeof runBoardCli === 'function' ? runBoardCli
    : (시험 && !boardDir && !repoRoot ? null : 기본보드실행({ 저장소: 자리.저장소, 판: 자리.판, env }));
  const 판 = 판도구();
  const 결과 = [];
  for (const 원 of Array.isArray(actions) ? actions : []) {
    const a = 결정정리(원);
    if (!a) continue;
    if (이미.has(a.actionId)) { const v = 이미.get(a.actionId); 결과.push({ actionId: a.actionId, status: v.status, resultNote: 한줄(v.resultNote || '', 한도.resultNote) }); continue; }
    const 끝 = (status, resultNote) => {
      const x = { actionId: a.actionId, status, resultNote: 한줄(resultNote, 한도.resultNote) };
      결과.push(x);
      이미.set(a.actionId, x); 진행중.delete(a.actionId);
      try { 로그덧붙이기(로그, [{ ...x, cardId: 한줄(a.cardId, 120), decision: 결정들.includes(a.decision) ? a.decision : 'unknown', at: new Date().toISOString() }]); } catch { /* 다음 회차에 판 흔적으로 다시 맞춘다 */ }
    };
    if (!결정들.includes(a.decision)) { 끝('failed', '알 수 없는 카드 결정이에요.'); continue; }
    if (!판.id풀기(a.cardId)) { 끝('failed', '카드 이름 꼴이 맞지 않아요.'); continue; }
    const 파일 = path.join(자리.판, `${a.cardId}.md`);
    if (path.dirname(파일) !== 자리.판 || !fs.existsSync(파일)) { 끝('failed', '오리진 판에서 이 카드를 찾지 못했어요.'); continue; }
    let 장;
    try { 장 = 판.장불러오기(파일); } catch (e) { 끝('failed', `카드를 읽지 못했어요: ${한줄(e?.message || e, 120)}`); continue; }
    const 상태 = 장.머리?.상태 || '';
    // 앞 회차가 오리진판.js를 부른 뒤 결과를 적기 전에 끊겼다 — 판에 반영 흔적이 있으면 다시 부르지 않고 applied로 닫는다(GC11)
    if (진행중.has(a.actionId)) {
      const 글 = 장.줄들.map((l) => l.글).join('\n');
      const 됨 = a.decision === 'revise' ? 글.includes(결정표식(a.actionId))
        : a.decision === 'hold' ? 상태 === '보류' : 상태 === '기획됨';
      if (됨) { 끝('applied', '앞 회차에 반영한 결정이에요(판 기록으로 확인).'); continue; }
    }
    if (a.decision === 'revise' && 장.줄들.some((l) => String(l.글).includes(결정표식(a.actionId)))) { 끝('applied', '수정 의견이 이미 카드 기록에 있어요.'); continue; }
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
    let args;
    if (a.decision === 'approve') args = ['상태', a.cardId, '기획됨', '--누가', 누가, '--유호님', '보셨음: 워크스페이스 승인', '--본설계', 지금지문];
    else if (a.decision === 'hold') {
      if (!(판.옮김표[상태] || []).includes('보류')) { 끝('failed', `지금 상태(${상태 || '모름'})에서는 보류로 옮길 수 없어요.`); continue; }
      args = ['상태', a.cardId, '보류', '--누가', 누가, '--글', `워크스페이스 보류: ${a.note || '사유 없음'}`];
    } else {
      if (!(판.적기받는상태.적음 || []).includes(상태)) { 끝('failed', `지금 상태(${상태 || '모름'})에는 의견을 적을 수 없어요.`); continue; }
      if (!a.note) { 끝('failed', '수정 의견이 비어 있어요.'); continue; }
      args = ['적기', a.cardId, '--누가', 누가, '--글', `워크스페이스 수정 의견: ${a.note} ${결정표식(a.actionId)}`];
    }
    if (!실행) { 끝('failed', '시험 자리에서는 실제 오리진 판을 고치지 않아요.'); continue; }
    // 판을 고치기 직전에 in_progress를 남긴다 — 이 줄을 못 쓰면 부르지 않는다(다음 회차가 다시 받는다)
    try { 로그덧붙이기(로그, [{ actionId: a.actionId, status: 'in_progress', cardId: 한줄(a.cardId, 120), decision: a.decision, at: new Date().toISOString() }]); 진행중.set(a.actionId, true); }
    catch (e) { 결과.push({ actionId: a.actionId, status: 'failed', resultNote: 한줄(`결정 로그를 쓰지 못해 반영하지 않았어요: ${e?.message || e}`, 한도.resultNote) }); continue; }
    let r;
    try { r = 실행(args); } catch (e) { r = { status: 1, stderr: String(e?.message || e) }; }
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
  //   운영 사본처럼 docs/오리진을 고치면 안 되는 저장소에서 부를 때 쓴다(받는 일은 작업본의 tools/오리진워크스페이스동기.js가 한다)
  const 위치 = { env, repoRoot, boardDir, directivesFile };
  const 마감 = Number(시간제한ms) > 0 ? Date.now() + Number(시간제한ms) : null;
  const 중단됨 = () => Boolean(signal?.aborted || (마감 !== null && Date.now() >= 마감));
  const 시험 = 시험자리인가(env);
  if (dryRun) {
    const 판 = 스냅샷짓기({ ...위치, clock });
    return { ok: true, sent: false, bytes: 판.bytes, counts: 판.counts, warnings: 판.warnings, boardReadable: 판.boardReadable, snapshot: 판.snapshot };
  }
  if (시험 && typeof connect !== 'function' && String(env?.SYNK_ORIGIN_WS_SYNC_ALLOW_TEST || '') !== '1') {
    return { ok: false, skipped: true, reason: 'TEST_NO_CONNECT' };
  }
  const 자리 = 자리들({ env, repoRoot, boardDir, directivesFile, requestFile, actionLogFile, stateFile, 운영상태폴더 });
  const 상태파일 = 자리.상태파일();
  const { OS잠금 } = require('./OS잠금.js');
  fs.mkdirSync(path.dirname(상태파일), { recursive: true });
  const 잠금 = OS잠금(상태파일.replace(/\.json$/i, '') + '.lock.sqlite', { 기다림ms: 2000 });
  if (잠금.busy) return { ok: false, skipped: true, reason: 'BUSY' };
  let ws = null;
  let 직전ms = 0;
  const 다음ms = () => { const 지금 = new Date(clock()).getTime(); const ms = 직전ms && 직전ms - 지금 < 4 * 60_000 ? Math.max(지금, 직전ms + 1) : 지금; 직전ms = ms; return ms; };
  const 시간끝 = (단계) => ({ ok: false, timeout: true, sent: Boolean(ws), 단계, error: '오리진 현황판 동기화 시간제한에 걸려 멈췄어요(다음 동기화에 이어서).' });
  // 판을 읽지 못한(폴더 없음 · 읽기 실패) 스냅샷은 cards: []로 현황판을 지울 수 있어 절대 보내지 않는다(GC7)
  const 판못읽음 = (판) => Object.assign(new Error(`오리진 판을 읽지 못해 현황판을 올리지 않았어요: ${판.warnings.find((w) => w.source === 'board')?.error || '까닭 모름'}`), { 판못읽음: true });
  // 끌기: false — 회신(ACK · actionResults) 전용 두 번째 sync는 pullPending:false로 보내 두 요청 사이에 새로 등록된 지시 · 결정이
  //   PC가 처리하지 않은 채 dispatchedAt으로 잠기지 않게 한다(GC8)
  const 보내기 = async (판상태, { 끌기 = 받기 } = {}) => {
    const 판 = 스냅샷짓기({ ...위치, clock, 생성ms: 다음ms(), ackDirectiveIds: 판상태.ackDirectiveIds, actionResults: 판상태.actionResults });
    if (판.boardReadable === false) throw 판못읽음(판);
    if (판.tooLarge) throw new Error('오리진 판 스냅샷이 너무 커서 올리지 않았어요.');
    if (!끌기) 판.snapshot.pullPending = false;
    상태쓰기(상태파일, { ...상태읽기(상태파일), lastGeneratedAt: 판.snapshot.generatedAt });
    const r = await ws.post(경로들.sync, 판.snapshot, ...(signal ? [{ signal }] : []));
    return { 판, r };
  };
  const 덜기 = (보낸) => {
    const 지금 = 상태읽기(상태파일);
    const ack = new Set(보낸.snapshot.ackDirectiveIds); const 결과 = new Set(보낸.snapshot.actionResults.map((x) => x.actionId));
    상태쓰기(상태파일, { ...지금, ackDirectiveIds: 지금.ackDirectiveIds.filter((x) => !ack.has(x)), actionResults: 지금.actionResults.filter((x) => !결과.has(x.actionId)) });
  };
  try {
    const 처음 = 상태읽기(상태파일);
    직전ms = Date.parse(처음.lastGeneratedAt) || 0;
    // 로그인 전에 판을 한 번 읽어 본다 — 판을 못 읽으면 로그인 · 네트워크 없이 멈춘다(GC7)
    const 미리판 = 스냅샷짓기({ ...위치, clock });
    if (미리판.boardReadable === false) {
      return { ok: false, sent: false, boardReadable: false, warnings: 미리판.warnings, error: 판못읽음(미리판).message };
    }
    if (중단됨()) return 시간끝('로그인 전');
    const open = connect || ((o) => require('../작업실예약.js').connect({ ...(signal ? { fetchImpl: (u, i = {}) => fetch(u, { ...i, signal }) } : {}), ...o }));
    ws = await open(signal ? { signal } : {});
    if (중단됨()) return 시간끝('로그인 뒤');
    const 첫 = await 보내기(처음);
    if (!첫.r || 첫.r.ok !== true) throw new Error('오리진 현황판 동기화 응답을 확인하지 못했어요.');
    덜기(첫.판);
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
    const 반영 = 결정들목록.length ? 카드결정반영(결정들목록, { env, repoRoot: 자리.저장소, boardDir: 자리.판, actionLogFile: 자리.액션로그(), runBoardCli }) : [];
    const s = 상태읽기(상태파일);
    const 새결과 = new Map(s.actionResults.map((x) => [x.actionId, x]));
    for (const x of 반영) 새결과.set(x.actionId, x);
    const 기록됨 = new Set(기록?.recorded || []);
    상태쓰기(상태파일, { ...s, ackDirectiveIds: [...new Set([...s.ackDirectiveIds, ...기록됨])], actionResults: [...새결과.values()],
      retryDirectives: s.retryDirectives.filter((x) => !기록됨.has(x.directiveId)) });
    let r2 = null;
    const 둘째상태 = 상태읽기(상태파일);
    if (둘째상태.ackDirectiveIds.length || 둘째상태.actionResults.length) {
      if (중단됨()) return 시간끝('두 번째 동기화 전');
      try {
        const 둘 = await 보내기(둘째상태, { 끌기: false });
        r2 = 둘.r;
        if (r2?.ok === true) 덜기(둘.판);
      } catch (e) { r2 = { ok: false, error: 한줄(e?.message || e, 200) }; }
    }
    return { ok: true, sent: true, bytes: 첫.판.bytes, counts: 첫.판.counts, first: 응답요약(첫.r), second: r2?.error ? r2 : 응답요약(r2),
      directives: 기록 ? { recorded: 기록.recorded, jsonlAdded: 기록.jsonlAdded, requestAdded: 기록.requestAdded, errors: 기록.errors } : null,
      actionResults: 반영 };
  } catch (e) {
    if (e?.판못읽음) return { ok: false, sent: false, boardReadable: false, error: 한줄(e.message, 300) };
    if (중단됨()) return 시간끝('응답 대기');
    return { ok: false, sent: Boolean(ws), error: 한줄(e?.message || e, 300) };
  } finally {
    if (ws && logout) { try { await ws.post(경로들.logout, {}); } catch { /* 세션은 서버 기한에 끝난다 */ } }
    잠금.풀기();
  }
}

/** 운영사본.js 앞뒤에서 부르는 동기화 — 예외를 내지 않고 시간제한ms(기본 10초) 안에 돌아온다 */
async function 비차단동기화({ env = process.env, 시간제한ms = 10_000, ...옵션 } = {}) {
  try {
    if (String(env?.SYNK_ORIGIN_WS_SYNC || '').trim().toLowerCase() === 'off') return { ok: true, skipped: true, reason: 'OFF' };
    if (시험자리인가(env) && typeof 옵션.connect !== 'function' && String(env?.SYNK_ORIGIN_WS_SYNC_ALLOW_TEST || '') !== '1') return { ok: false, skipped: true, reason: 'TEST_NO_CONNECT' };
    const ac = new AbortController();
    let 타이머;
    const 늦음 = new Promise((res) => {
      타이머 = setTimeout(() => { ac.abort(); res({ ok: false, timeout: true, error: `오리진 현황판 동기화가 ${Math.round(시간제한ms / 1000)}초 안에 끝나지 않았어요.` }); }, 시간제한ms);
      타이머.unref?.();
    });
    try {
      return await Promise.race([동기화실행({ env, dryRun: false, ...옵션, signal: ac.signal, 시간제한ms }).catch((e) => ({ ok: false, error: 한줄(e?.message || e, 300) })), 늦음]);
    } finally { clearTimeout(타이머); }
  } catch (e) { return { ok: false, error: 한줄(e?.message || e, 300) }; }
}

module.exports = {
  스냅샷짓기, 지시로컬기록, 카드결정반영, 동기화실행, 비차단동기화, 지시진행찾기, 요청덧붙이기, 요청줄, 지시태그, 상태폴더, 상태읽기, 자리들,
  지시갱신고르기, 결과정리, 결정정리, 결정표식, 결정받는상태, 제어, 한줄,
  경로들, 한도, 부서들, 우선순위들, 상태바꿈, 누가, 서버카드키, 지시진행상태들,
};
