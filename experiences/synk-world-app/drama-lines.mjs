// 드라마 1화 학습 기록 훑기(보임마다 시도 · 도움). 세 곳이 함께 쓴다.
//  · 1화 새 길(drama/pilot/atlas-next-play.mjs, 12-05 신판 한 길) — 새 엔진 코치가 받은 보임 · 도움 · 시도를 이 기기의 줄 기록에 적고(writeLineLog),
//    다시 만나기의 재료를 그 기록에서 읽는다(revisitOf — 드라마 설계 §18-1). 새 엔진은 게임에 사건 목록을 돌려주지 않는다(코치에 events()가 없다).
//  · 서울행 seoul-entry.mjs — 「내 팬」 대사별 칭찬(experiences/seoul-arrival/팬설계.md 13-2). 같은 줄 기록을 읽는다(logResults).
//  · 옛 기록 도구(learning-entry.cjs의 revisitFacts · tools/드라마시범집계.mjs) — 옛 Atlas 사건을 같은 꼴로 훑는다(scanPresentations).
// 의존이 없는 순수 함수다. 기록에는 받아 적은 글 · 소리가 원래 없다.
export const GAME_ID = 'drama-s1';
// 판정된 시도의 갈래(choice). hold(판정 보류) · unclear(한국어인지 · 말 빠르기를 못 가림)는 판정이 아니라 건너뛴다.
// note-call-wrong · note-call-unheard는 부르는 말 노트다(12-09, WORLD 그룹 합류 설계 5절. 부르는 말 표가 있는 5화 뒤 줄에서만 난다).
export const JUDGED = Object.freeze(['pass', 'note-call-wrong', 'note-call-unheard', 'note-ending', 'note-length', 'note-missing']);
// 노트 차례: 판정기가 주는 차례와 같다(부르는 말 → 끝맺음 → 길이 → 빠진 말). 1화 줄에는 부르는 말 노트가 없어 pilot.mjs pickNote의 차례와 어긋나지 않는다.
export const NOTE_ORDER = Object.freeze(['call-wrong', 'call-unheard', 'ending', 'length', 'missing']);
const TASK = /^drama-s1\.(scene|retake|transfer|review)\.([a-zA-Z0-9_.:-]+)$/;
const noteKind = (choice) => (typeof choice === 'string' && choice.startsWith('note-') ? choice.slice(5) : null);

// 보임(practice.presented)마다 {id, lineId, phase, at, attempts, answers, dropped}. 이 게임의 결정 → 보임 → 시도를 잇는다.
// attempts는 사건 차례대로 [{no, choice, unanswered, at, k}], answers는 대사 전체(answer 도움)를 본 사건 자리 k.
// 「그 시도 전에 도움을 봤나」는 사건 차례(배열 자리 k)로 가른다 — 시각은 ms가 같을 수 있다(결과 화면이 판정 바로 뒤 도움을 남긴다).
// 「제가 한 말과 달라요」로 뺀 보임은 없고, 뺀 시도는 attempts에 넣지 않고 dropped로 센다.
export function scanPresentations(events) {
  const list = Array.isArray(events) ? events : [];
  const byId = new Map(list.map((e) => [e?.id, e]));
  const gone = new Set(list.filter((e) => e?.type === 'record.excluded').map((e) => e.targetId));
  const out = new Map();
  for (const e of list) {
    if (e?.type !== 'practice.presented' || gone.has(e.id)) continue;
    const d = byId.get(e.decisionId), m = TASK.exec(e.taskId || '');
    if (d?.type !== 'decision.made' || d.experienceId !== GAME_ID || !m || m[2] !== e.itemKey) continue;
    out.set(e.id, { id: e.id, lineId: e.itemKey, phase: m[1], at: Date.parse(e.at), attempts: [], answers: [], dropped: 0 });
  }
  list.forEach((e, k) => {
    const p = out.get(e?.presentationId); if (!p) return;
    if (gone.has(e.id)) { if (e.type === 'practice.attempted') p.dropped += 1; return; }
    const at = Date.parse(e.at); if (!Number.isFinite(at)) return;
    if (e.type === 'practice.helped' && e.level === 'answer') p.answers.push(k);
    if (e.type === 'practice.attempted') p.attempts.push({ no: e.attemptNo, choice: e.choice?.selectedId ?? null, unanswered: e.reason === 'unanswered', at, k });
  });
  return out;
}

// 한 보임의 결과(팬설계 13-2 표). 마지막 판정이 고칠 점이면 칭찬하지 않고 todo다.
//  clean: 시도 1이 pass이고, 그 앞에 대사 전체를 보지 않았고, 같은 보임에 뺀 시도가 없다.
//  fixed: 판정된 첫 시도가 note-<kind>이고, 뒤에 pass가 있으며, 그 pass 앞에 대사 전체를 보지 않았다.
//  heard: 시도 1이 안 들림(unanswered)이고, 판정된 첫 시도가 대사 전체를 보지 않은 pass다.
//  todo: 마지막 판정이 note-<kind>다(끝내 못 고친 줄).
export function judgePresentation(p) {
  const judged = (p?.attempts || []).filter((a) => JUDGED.includes(a.choice)).sort((a, b) => a.no - b.no || a.k - b.k);
  if (!judged.length) return null;
  const first = judged[0], last = judged.at(-1), sawAnswer = (k) => p.answers.some((x) => x < k);
  if (noteKind(last.choice)) return { result: 'todo', kind: noteKind(last.choice) };
  const one = p.attempts.find((a) => a.no === 1);
  if (one?.choice === 'pass' && !sawAnswer(one.k) && !p.dropped) return { result: 'clean' };
  if (noteKind(first.choice)) {
    const pass = judged.find((a) => a.choice === 'pass' && a.no > first.no);
    if (pass && !sawAnswer(pass.k)) return { result: 'fixed', kind: noteKind(first.choice) };
  }
  if (one?.unanswered && first.choice === 'pass' && !sawAnswer(first.k)) return { result: 'heard' };
  return null;
}

// 한 판의 줄 결과: (since, until] 사이에 보인 장면(scene) 보임 가운데 줄마다 마지막 것. 같은 패널에서 「처음부터 다시」를 하면 판이 바뀌므로
// 여는 시각이 아니라 완주 시각으로 가른다 — since는 앞 완주, until은 이번 완주. 완주하지 않은 판은 부르는 쪽이 부르지 않는다.
// 테이크 2(retake)는 노트를 보고 말한 것이라 넣지 않는다. 결과는 보인 차례(대본 차례)로 [{line, result, kind?}], 결과 없는 줄은 뺀다.
export function lineResults(events, opts = {}) {
  return presentationResults(scanPresentations(events).values(), opts);
}
// 보임 목록(scanPresentations의 값 · 1화 줄 기록)에서 바로 — lineResults와 같은 셈이다.
export function presentationResults(presentations, { since = -Infinity, until = Infinity } = {}) {
  const last = new Map();
  for (const p of presentations ?? []) {
    if (p.phase !== 'scene' || !Number.isFinite(p.at) || !(p.at > since && p.at <= until)) continue;
    const was = last.get(p.lineId); if (!was || p.at >= was.at) last.set(p.lineId, p);
  }
  return [...last.values()].sort((a, b) => a.at - b.at).flatMap((p) => {
    const r = judgePresentation(p);
    return r ? [{ line: p.lineId, ...r }] : [];
  });
}

// 말하는 팬의 줄(팬설계 13-2 「누가 무엇을 말하나」). praise: fixed(대본 차례) → clean(목표 줄, 다음 대본 차례) → heard.
// todo: 튜터 pickNote와 같은 차례(끝맺음 → 길이 → 빠진 말, 목표 줄, 대본 차례). 대본 차례는 results의 차례다.
export function pickLines(results, { goal = null } = {}) {
  const list = Array.isArray(results) ? results : [], at = new Map(list.map((r, i) => [r, i]));
  const goalFirst = (a, b) => (b.line === goal) - (a.line === goal) || at.get(a) - at.get(b);
  const praise = list.find((r) => r.result === 'fixed')
    || list.filter((r) => r.result === 'clean').sort(goalFirst)[0]
    || list.find((r) => r.result === 'heard') || null;
  const todo = list.filter((r) => r.result === 'todo' && NOTE_ORDER.includes(r.kind))
    .sort((a, b) => NOTE_ORDER.indexOf(a.kind) - NOTE_ORDER.indexOf(b.kind) || goalFirst(a, b))[0] || null;
  return { praise, todo };
}

// 다시 만나기의 재료(드라마 설계 §18-1) — 보임 목록에서 읽는다. history: 줄마다 장면(scene) · 복습(review) 보임의 「첫 판정 시도」를 시각 차례로
// [{at, choice, helped}] — 테이크 2(retake)는 코치 노트를 본 뒤라 넣지 않는다. 판정 보류 · 안 들림 · 「제가 한 말과 달라요」로 뺀 시도는 건너뛴다.
// helped는 그 시도 전에 같은 보임에서 대사 전체(answer 도움)를 봤는지. transferAt: 새 상황 B의 판정된 첫 시도 가운데 가장 이른 시각(없으면 null).
// shown: 보임이 있는 줄. 정책(3일 · 고침과 닫힘 · 고르는 차례)은 화면(takes.mjs planRevisit)이 정한다.
export function revisitOf(presentations, { lineIds = [], transferId = null } = {}) {
  const lines = new Set((Array.isArray(lineIds) ? lineIds : []).filter((id) => LINE.test(String(id)))), history = {}, shown = new Set();
  let transferAt = null;
  for (const p of presentations ?? []) {
    shown.add(p.lineId);
    let first = null;
    for (const a of p.attempts) if (JUDGED.includes(a.choice) && (!first || a.no < first.no)) first = a;
    if (!first) continue;
    if (p.phase === 'transfer' && p.lineId === transferId) transferAt = transferAt == null ? first.at : Math.min(transferAt, first.at);
    if ((p.phase === 'scene' || p.phase === 'review') && lines.has(p.lineId))
      (history[p.lineId] ||= []).push({ at: first.at, choice: first.choice, helped: p.answers.some((k) => k < first.k) });
  }
  for (const list of Object.values(history)) list.sort((a, b) => a.at - b.at);
  return { history, transferAt, shown };
}

// ── 1화 줄 기록(12-05 — 신판 한 길) ──
// 1화가 새 엔진 코치에 남긴 것 가운데 코치가 받은 보임 · 대사 전체 도움(answer) · 시도만 이 기기에 적는다. 꼴은 scanPresentations의 값과 같다 —
// 보임마다 {id, lineId, phase, at, attempts: [{no, choice, unanswered, at, k}], answers: [k], dropped}이고 k는 그 보임 안의 차례다. 「제가 한 말과
// 달라요」로 뺀 시도는 attempts에서 빼고 dropped로 센다. 열쇠는 주인마다 따로다 — 서울행 owner()와 같은 값(WORLD 셸 client.snapshot.accountId,
// 없으면 'guest'). gen은 코치 기록부의 비움 세대(summary().storage.generation)라, 기록을 비우면 1화가 다음에 적을 때 앞 기록을 버린다.
// 오래된 보임(120일)과 넘친 보임(200개)은 적을 때 앞에서부터 덜어 낸다. 읽을 때는 꼴이 맞는 보임만 받는다(저장소의 값은 믿지 않는다).
export const LINE_LOG_PREFIX = 'synk.drama.lines.v1:';
export const LINE_LOG_LIMIT = 200;
export const LINE_LOG_DAYS = 120;
const DAY_MS = 86400000;
const PHASES = Object.freeze(['scene', 'retake', 'transfer', 'review']);
const LINE = /^[a-zA-Z0-9_.:-]{1,120}$/;
export const lineLogKey = (owner) => LINE_LOG_PREFIX + encodeURIComponent(String(owner));

function cleanAttempt(a) {
  if (!a || !Number.isInteger(a.no) || a.no < 1 || !Number.isFinite(a.at) || !Number.isInteger(a.k)) return null;
  return { no: a.no, choice: typeof a.choice === 'string' && LINE.test(a.choice) ? a.choice : null, unanswered: a.unanswered === true, at: a.at, k: a.k };
}
function cleanPresentation(p) {
  if (!p || typeof p.id !== 'string' || !p.id || p.id.length > 200 || !LINE.test(String(p.lineId)) || !PHASES.includes(p.phase) || !Number.isFinite(p.at)) return null;
  return {
    id: p.id, lineId: p.lineId, phase: p.phase, at: p.at,
    attempts: (Array.isArray(p.attempts) ? p.attempts : []).map(cleanAttempt).filter(Boolean),
    answers: (Array.isArray(p.answers) ? p.answers : []).filter(Number.isInteger),
    dropped: Number.isInteger(p.dropped) && p.dropped > 0 ? p.dropped : 0,
  };
}

/** 그 주인의 줄 기록 { gen, presentations } — 없거나 읽지 못하면 null. */
export function readLineLog(storage, owner) {
  let raw = null;
  try { raw = JSON.parse(storage?.getItem(lineLogKey(owner)) ?? 'null'); } catch { raw = null; }
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.presentations)) return null;
  return { gen: Number.isInteger(raw.gen) ? raw.gen : null, presentations: raw.presentations.map(cleanPresentation).filter(Boolean) };
}

/** 그 주인의 줄 기록을 적는다 — 적었으면 true. */
export function writeLineLog(storage, owner, { gen = null, presentations = [] } = {}, { now = Date.now() } = {}) {
  const since = now - LINE_LOG_DAYS * DAY_MS;
  const kept = presentations.map(cleanPresentation).filter((p) => p && p.at > since).slice(-LINE_LOG_LIMIT);
  try {
    storage.setItem(lineLogKey(owner), JSON.stringify({ v: 1, gen: Number.isInteger(gen) ? gen : null, presentations: kept }));
    return true;
  } catch {
    return false;
  }
}

/** 서울행 「내 팬」 — 그 주인의 줄 기록에서 한 판의 줄 결과(lineResults와 같은 셈). */
export function logResults(storage, owner, opts = {}) {
  return presentationResults(readLineLog(storage, owner)?.presentations ?? [], opts);
}
