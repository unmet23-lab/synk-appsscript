// 서버 접기의 순서(설계 §5-3 · 단계 3 계획 §4-3 · §4-5). 어느 근거 줄 · 단위 · 계열 · 능력을 다시 접나를 여기서 정하고,
// 계산 자체는 단계 2의 src/fold(foldUnit · skillRowsOf · foldSkill · firstMeeting)를 부른다. 닿은 묶음의 근거 줄을 통째로 다시 짓고,
// 닿은 단위 · 계열을 그 근거 줄에서 처음부터 다시 접는다. 능력 줄 · 칸 줄은 새 만남이 제 차례로만 붙었으면 저장된 줄에 이어 접고,
// 가운데 끼면 그 능력만 처음부터 접는다(설계 주인 11-23 (가) — 아래 appendPlan).
//
// 저장소(store)는 한 계정 · 한 판 묶음의 작은 비동기 포트다 — 패키지 시험은 메모리로, SYNK-talk은 SQL로 꽂는다.
//   head()                         { foldedUntil, floorSeq, lineSeq, issued } (없으면 null) — floorSeq는 계정의 비운 바닥(판 묶음과 무관)
//   writeHead(patch)
//   entriesAfter(seq, limit)       [{ seq, receivedMs, event }] — server_seq 순, seq보다 뒤
//   maxSeq()
//   eventById(id, until)           { seq, receivedMs, event } | null
//   presentationsOf(decisionId, until)  [{ seq, receivedMs, event }] — 옛 꼴 결정의 제시들
//   group(sourceId, until)         { source, children, exclusions } — 기록(위 꼴)의 묶음. 머리가 없으면 null
//                                  until = 이번 접기의 끝 차례 — 그보다 뒤의 사건은 묶음에 넣지 않는다(표지가 정확하게)
//   linesSince(seq)                [{ kind, key, value, seq }] — 줄 갱신 차례 순
//   rowsOf(sourceId)  replaceRows(sourceId, rows)
//   unitRows(unit)  familyRows(family)  familiesOfSkill(skill)
//   lines(kind, keys)              Map<key, value>
//   writeLines(changes)            [{ kind, key, value }] — 저장소가 줄 갱신 차례를 하나씩 올려 붙인다
// floorSeq(비운 바닥 — 비우기 전 그 계정의 마지막 차례) 이하의 사건은 저장소가 어디서도 돌려주지 않는다(비우기 — 계획 §14).
// 비우기는 교실 연결 · 첫걸음 점수가 문 사건을 남기고(선생님 쪽 기록), 접기는 바닥 위만 읽는다. 바닥은 Trail 머리(파생 값)가 아니라
// 계정 기록(SQL engine.synk_practice_floors)이라 머리를 지우거나 옆에 다시 지어도 그대로다.
// 4-4c 둘째 묶음(단계 4 계획 §21-22)에서 더한 포트:
//   head()                         위 꼴에 처음 장부 칸 carried = { built, value, seq } — built 거짓이면 아직 안 지음(이 칸 전에 접힌 머리)
//   writeCarried(value)            칸을 적는다 — 저장소가 머리의 줄 차례를 하나 올리고 그 차례를 칸의 차례(seq)로 적는다
//   ledgerEvents(until)            [event] — 장부 사건과 그 장부를 겨눈 거둠 사건(받은 차례 순, 바닥 위, until까지)
//   missedUnits(from, to)          [unit] — 앞 창 [from, to) 안에 놓침 줄(kind 'unit' · grade 'again')이 있는 단위(30일째 문장의 첫 걸음)
//   unitRowsOf(units)              Map<unit, rows> — 그 단위들의 단위 줄 · 본인 말 줄 전부(둘째 걸음)
// 4-4d(단계 4 계획 §21-23의 2 — 예상 급수의 근거 셈, record/first.mjs firstAnswersOfStore)에서 더한 포트:
//   meetRows()                     Map<family, rows> — 이 계정 · 이 판 묶음의 만남 · 장부 줄(kind 'meet' · 'carry') 전부
//   eventsByIds(ids)               Map<id, { seq, receivedMs, event }> — 그 사건 번호들의 사건(바닥 위, 없는 번호는 빠진다)
import { EMPTY_SKILL, stepSkill } from '../ability/index.mjs';
import { sortByTime } from '../fold/order.mjs';
import { firstMeeting, skillRowsOf } from '../fold/server.mjs';
import { firstLedgerCells } from './carry.mjs';
import { EVENT_FORM, EVENT_TYPES } from './events.mjs';
import { EMPTY_INDEX, serverKey, sourcesOf } from './adapt.mjs';
import {
  cellLines,
  familyLine,
  groupBy,
  itemLine,
  rowsOfGroup,
  skillLine,
  skillRowsFor,
  toMark,
  unitLine,
} from './rows.mjs';

export const FOLD_CAP = 2000;
export const ISSUED_KEEP_MS = 2 * 86_400_000;

// 기록 · 어댑터 · 근거 줄 규칙의 판 — 이 폴더의 접기 규칙을 고치면 올린다(옛 줄이 새 규칙으로 다시 접히게).
export const RECORD_EDITION = 'record-6'; // 2: 2판 제시의 firstExposure false를 장부 만남으로(11-11) · 3: 옛 꼴 차례 열쇠를 적힌 시각 먼저로(11-11 GPT GA1) · 4: 첫 답 뒤의 도움은 도움 만남을 세우지 않는다(11-12 Fable 5.2 최종 F1) · 5: 열쇠로 못 찾은 옛 꼴 제시를 계열 줄로 다시 찾는다 — 옛 한글 답이 글자 단위로(11-25 단계 4 계획 §26-6) · 6: 처음 보는 문항의 답을 단위 근거 줄(bits 1)에 싣고 단위 줄에 1 · 7 · 30일 확인 칸을 접는다(12-05)

// 세대 표지(단계 4 계획 §18-5-4) — 머리를 만들 때 단다. `<머리 만든 서버 시각 13자리>.<난수 8자>`라 견줄 수 있다(시각이 큰 쪽이
// 새 머리 — 기기는 summary.mjs headOrder로 가른다). 같은 판 묶음 이름의 머리를 다시 지어도(비우기 · A → B → A) 기기의 옛 since가
// 부분 요약으로 통하지 않는다. random은 시험만 준다.
export function newGen(nowMs, random = Math.random) {
  const time = String(Math.max(0, Math.floor(nowMs)))
    .padStart(13, '0')
    .slice(-13);
  const tail = Math.floor(random() * 36 ** 8)
    .toString(36)
    .padStart(8, '0');
  return `${time}.${tail}`;
}

// 판 묶음 — 접기에 드는 판(매개변수 · 기억 · 난도 · 문항 색인의 태그 판 · 기록 규칙). 이것이 바뀌면 그 계정을 옆에 다시 접는다(§4-5).
export const foldEdition = (params, index = EMPTY_INDEX) =>
  [
    params.editions.params,
    params.editions.memory,
    params.editions.ability,
    index.edition,
    RECORD_EDITION,
  ].join('+');

// 서버가 받은 기록 → 어댑터의 기록. 접는 시각 = min(사건 at, 받은 시각) — 저장된 값만 읽어 몇 번을 다시 접어도 같다.
export function entryOf({ seq, receivedMs, event }) {
  const at = Date.parse(event.at);
  return {
    event,
    key: event.schema === EVENT_FORM.current ? event.id : serverKey(seq, event),
    atMs: Math.min(at, receivedMs),
    clamped: at > receivedMs,
    seq,
  };
}

const groupEntries = group =>
  group && {
    source: entryOf(group.source),
    children: group.children.map(entryOf),
    exclusions: group.exclusions.map(entryOf),
  };

async function sourcesOfBatch(store, records, until) {
  const out = new Set();
  const byId = new Map(records.map(record => [record.event.id, record.event]));
  const missing = records
    .filter(r => r.event.type === EVENT_TYPES.excluded && !byId.has(r.event.targetId))
    .map(r => r.event.targetId);
  for (const id of missing) {
    const found = await store.eventById(id, until);
    if (found) byId.set(id, found.event);
  }
  const decisions = new Map();
  for (const record of records) {
    const target = byId.get(record.event.targetId);
    if (target?.type === EVENT_TYPES.setDecided && target.schema !== EVENT_FORM.current)
      decisions.set(
        target.id,
        (await store.presentationsOf(target.id, until)).map(r => r.event),
      );
  }
  const context = { byId: id => byId.get(id), presentationsOf: id => decisions.get(id) ?? [] };
  for (const record of records) for (const id of sourcesOf(record.event, context)) out.add(id);
  return out;
}

function collect(rows, touched) {
  for (const row of rows) {
    if (row.kind === 'unit' || row.kind === 'say') touched.units.add(row.unit);
    else touched.families.add(row.family);
    if (row.item) touched.items.add(row.item);
    if (row.skill) touched.skills.add(row.skill);
  }
}

// 견주기는 열쇠 차례와 무관하게 — SQL 저장소(jsonb)는 줄 값의 열쇠를 길이 · 글자 순으로 바꿔 돌려준다. 그대로 견주면 값이 같은 줄도
// 늘 「다르다」가 되어 갱신 차례가 오르고 달라진 줄로 다시 내려간다(Fable 5.2 Talk 끝 판 P2-2 — 설계 §4-3 「값이 같으면 차례를 올리지 않는다」).
const canonical = value =>
  JSON.stringify(value, (_key, v) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(
          Object.keys(v)
            .sort()
            .map(key => [key, v[key]]),
        )
      : v,
  );
const same = (a, b) => canonical(a) === canonical(b);

// 만남 · 장부 줄의 견주기 — 능력 · 칸 줄이 읽는 칸(toMark)만 본다. 묶음 비트(bits)와 문항(item)은 계열 · 문항 줄만 읽어, 답 뒤 풀이 보기가
// 다음 접기에 와도 이어 접는다(Fable 5.2 설계 검토 S4). 새 줄은 touched.added에, 지운 줄 · 바뀐 줄이 있으면 touched.rewritten.
const isMark = row => row.kind === 'meet' || row.kind === 'carry';
const markId = row => `${row.kind}\u0000${row.family}\u0000${row.key}`;
function diffMarks(before, after, touched) {
  const old = new Map(before.filter(isMark).map(row => [markId(row), canonical(toMark(row))]));
  for (const row of after.filter(isMark)) {
    const id = markId(row);
    if (!old.has(id)) touched.added.add(id);
    else if (old.get(id) !== canonical(toMark(row))) touched.rewritten = true;
    old.delete(id);
  }
  if (old.size) touched.rewritten = true;
}

async function rebuildGroups(store, sources, { index, until }, touched) {
  for (const sourceId of sources) {
    const before = await store.rowsOf(sourceId);
    const group = groupEntries(await store.group(sourceId, until));
    const after = group ? rowsOfGroup(group, index) : [];
    collect(before, touched);
    collect(after, touched);
    diffMarks(before, after, touched);
    if (!same(before, after)) await store.replaceRows(sourceId, after);
  }
}

async function changedLines(store, kind, values) {
  const current = await store.lines(kind, [...values.keys()]);
  const out = [];
  for (const [key, value] of values)
    if (!same(current.get(key) ?? null, value ?? null)) out.push({ kind, key, value });
  return out;
}

async function familyRowsMap(store, families) {
  const out = new Map();
  for (const family of families) out.set(family, await store.familyRows(family));
  return out;
}

// 처음부터 — 그 능력에 만남이 있는 계열 전부를 읽는다(첫 만남 lead는 계열마다, 능력 줄은 그 계열들의 답 줄에서).
async function refoldSkills(store, skills, params, { skillOut, cellOut }) {
  for (const skill of skills) {
    const families = await familyRowsMap(store, await store.familiesOfSkill(skill));
    const rows = skillRowsFor(skill, families.values());
    skillOut.set(skill, skillLine(rows, params));
    for (const [key, cell] of cellLines(skill, rows)) cellOut.set(key, cell);
  }
  // 그 능력의 칸 가운데 더는 없는 칸은 없어진 줄로 — 칸 열쇠는 「능력|난도」.
  for (const skill of skills)
    for (const difficulty of [1, 2, 3]) {
      const key = `${skill}|${difficulty}`;
      if (!cellOut.has(key)) cellOut.set(key, null);
    }
}

// 이어 접기(설계 주인 11-23 (가) · Fable 5.2 설계 검토 S1~S3). 새 만남이 앞 줄 뒤에만 붙었으면 그 능력의 새 답 줄(도움 줄 포함)을 저장된
// 능력 줄에 stepSkill로 잇고, 새 첫 만남 줄의 셈을 저장된 칸에 더한다 — 처음부터 접은 값과 같은 글자다. 아래 가운데 하나면 처음부터 접는다.
//   접기 전체(canAppend): 새 머리 · 이번 사건에 제외 · 본인 말 · 장부 · 근거 줄에서 지운 만남이나 능력 · 칸이 읽는 칸이 바뀐 만남
//   계열(blocked): 앞 줄이 있는 계열에 든 새 만남 · 장부 줄(능력 줄에 서지 않는 것 포함)이 앞 첫 만남보다 엄격히 뒤가 아니다 — 첫 만남이
//     바뀔 수 있어(같은 시각은 번호 차례) 그 계열에 만남이 있는 능력 전부를 처음부터 접는다
//   능력: 새 답 줄이 저장된 lastAt보다 엄격히 뒤가 아니다(같은 시각은 번호 차례라 처음부터)
// 앞 줄이 없던 계열은 그 계열의 줄 전부에 skillRowsOf를 돌려 첫 만남을 정한다(firstExposure false 제시의 장부 만남이 첫 만남이면 그 답은
// 측정 답이 아니다). 저장된 줄은 접은 값 그대로 믿는다 — 줄 꼴을 바꾸면 판 묶음(foldEdition)을 올린다.
function appendPlan(familyRows, added) {
  const plan = { rows: new Map(), blocked: new Set() };
  for (const [family, list] of familyRows) planFamily(plan, family, list, added);
  return plan;
}

const laterThan = (rows, first) => rows.every(row => toMark(row).at > first);

// 한 계열 — 새 만남이 없으면 그대로, 앞 첫 만남보다 엄격히 뒤가 아닌 새 줄이 있으면 그 계열의 능력 전부를 막고, 아니면 새 답 줄을 능력마다 모은다.
function planFamily(plan, family, list, added) {
  const fresh = list.filter(row => added.has(markId(row)));
  if (!fresh.length) return;
  const old = list.filter(row => !added.has(markId(row))).map(toMark);
  if (old.length && !laterThan(fresh, firstMeeting(old))) {
    for (const row of list) if (row.skill) plan.blocked.add(row.skill);
    return;
  }
  for (const row of skillRowsOf(list.map(toMark))) {
    if (!added.has(markId({ kind: 'meet', family, key: row.id }))) continue;
    if (!plan.rows.has(row.skillId)) plan.rows.set(row.skillId, []);
    plan.rows.get(row.skillId).push(row);
  }
}

// 한 능력 — 이을 수 없으면 null, 이으면 { line, cells }(새 답 줄이 없으면 line 없이 — 줄 값이 그대로다).
function appendSkill(plan, skill, stored, params) {
  if (plan.blocked.has(skill)) return null;
  const rows = plan.rows.get(skill) ?? [];
  if (!rows.length) return { cells: new Map() };
  const lastAt = stored?.lastAt ?? Number.NEGATIVE_INFINITY;
  if (!rows.every(row => row.at > lastAt)) return null;
  // 열쇠 차례는 처음부터 접은 줄(EMPTY_SKILL의 차례)과 같게 — jsonb가 바꿔 돌려준 차례로 이으면 글자가 달라진다.
  const start = stored ? { ...EMPTY_SKILL, ...stored } : EMPTY_SKILL;
  const line = sortByTime(rows).reduce((value, row) => stepSkill(value, row, params), start);
  return { line, cells: cellLines(skill, rows) };
}

// 칸은 첫 만남 줄의 누적 셈(cellLines)이다 — 새 첫 만남 줄의 셈을 저장된 칸에 더하면 처음부터 센 칸과 같다(열쇠 차례도 cellLines와 같게).
// 이어 접는 길에서는 칸이 없어지지 않는다(없어지는 칸은 지운 줄 · 바뀐 줄 · 첫 만남이 바뀐 때뿐 — 처음부터 접는 길).
const addCell = (cell, more) =>
  cell
    ? {
        skillId: more.skillId,
        difficulty: more.difficulty,
        independent: cell.independent + more.independent,
        correct: cell.correct + more.correct,
        helped: cell.helped + more.helped,
        lastAt: Math.max(cell.lastAt, more.lastAt),
      }
    : more;

// 이을 수 있는 능력은 잇고, 처음부터 접을 능력을 돌려준다.
async function appendSkills(store, touched, familyRows, params, { skillOut, cellOut }) {
  const plan = appendPlan(familyRows, touched.added);
  const stored = await store.lines('skill', [...touched.skills]);
  const full = [];
  const cells = new Map();
  for (const skill of touched.skills) {
    const next = appendSkill(plan, skill, stored.get(skill) ?? null, params);
    if (!next) full.push(skill);
    else if (next.line) skillOut.set(skill, next.line);
    for (const [key, cell] of next?.cells ?? []) cells.set(key, cell);
  }
  const current = await store.lines('cell', [...cells.keys()]);
  for (const [key, cell] of cells) cellOut.set(key, addCell(current.get(key) ?? null, cell));
  return full;
}

// 처음부터 접는 접기(설계 주인 11-23 (가)) — 새 머리(판 묶음을 옆에 짓기 시작했거나 비운 뒤: 접은 표지가 아직 바닥 위로 오르지 않았다) ·
// 제외 · 본인 말 · 장부 사건이 든 접기 · 근거 줄에서 만남이 지워지거나 바뀐 접기. append: false면 늘 처음부터(대조 시험 · 되돌릴 스위치).
const WHOLE = new Set([EVENT_TYPES.excluded, EVENT_TYPES.stated, EVENT_TYPES.carried]);
const canAppend = (head, records, touched, append) =>
  append !== false &&
  head.foldedUntil > head.floorSeq &&
  !records.some(record => WHOLE.has(record.event.type)) &&
  !touched.rewritten;

async function skillValues(store, touched, familyRows, { params, appendable }) {
  const out = { skillOut: new Map(), cellOut: new Map() };
  const full = appendable
    ? await appendSkills(store, touched, familyRows, params, out)
    : [...touched.skills];
  await refoldSkills(store, full, params, out);
  return { ...out, skills: { appended: touched.skills.size - full.length, refolded: full.length } };
}

async function refold(store, touched, { memory, params, appendable }) {
  const units = new Map();
  for (const unit of touched.units) units.set(unit, unitLine(await store.unitRows(unit), memory));
  const familyRows = await familyRowsMap(store, touched.families);
  const families = new Map();
  for (const [family, rows] of familyRows) {
    families.set(family, familyLine(rows));
    for (const row of rows) if (row.skill) touched.skills.add(row.skill);
  }
  const itemRows = groupBy(
    [...familyRows.values()]
      .flat()
      .filter(row => row.kind === 'meet' && touched.items.has(row.item)),
    row => row.item,
  );
  const items = new Map([...touched.items].map(item => [item, itemLine(itemRows.get(item) ?? [])]));
  const { skillOut, cellOut, skills } = await skillValues(store, touched, familyRows, {
    params,
    appendable,
  });
  const changes = [
    ...(await changedLines(store, 'unit', units)),
    ...(await changedLines(store, 'family', families)),
    ...(await changedLines(store, 'item', items)),
    ...(await changedLines(store, 'skill', skillOut)),
    ...(await changedLines(store, 'cell', cellOut)),
  ];
  return { changes, skills };
}

// 「낸 것」 — 최근 이틀의 2판 제시(설계 §5-4 한도 세기). 접기 재료가 아니다.
function issuedAfter(issued, records, nowMs) {
  const byId = new Map(issued.map(row => [row.id, row]));
  for (const record of records) {
    const event = record.event;
    if (event.type !== EVENT_TYPES.presented || event.schema !== EVENT_FORM.current) continue;
    byId.set(event.id, {
      id: event.id,
      at: entryOf(record).atMs, // 접는 시각과 같게 받은 시각으로 누른다(시계가 앞선 기기의 제시가 한도에 오래 남지 않게 — 아르곤 끝 판 E3)
      review: event.reason.tier === 1,
      units: [...event.reason.introduced],
    });
  }
  return [...byId.values()]
    .filter(row => row.at >= nowMs - ISSUED_KEEP_MS)
    .sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1));
}

// 처음 장부 칸(단계 4 계획 §21-22 — 설계 주인 답 1 · 설계 검토로 고친 것). 머리에 적는다 — head().carried = { built, value, seq }.
// 다시 짓는 때는 아직 안 지은 머리(이 칸 전에 접힌 머리 · 새로 만든 머리)이거나, 이번 묶음에 장부 사건이나 거둠 사건이 들었을 때다(상한으로
// 나뉜 다음 묶음에 와도 같다). 칸은 until까지의 장부 사건과 그 장부를 겨눈 거둠 사건에서 손님과 같은 firstLedgerCells로 짓는다(장부가
// 둘 이상이면 서버가 받은 차례로 맨 앞 하나). 값이 같으면 적지 않는다 — 줄 차례를 올리지 않는다. 짓거나 바꾸면 저장소가 머리의 줄 차례를
// 하나 올려 그 차례를 칸의 차례로 적는다 — since가 최신인 기기도 그 칸을 받는다. 서버가 사건을 지우는 길은 비우기뿐이고 비우기는 머리째 지운다.
async function settleCarried(store, head, until, records) {
  const built = head.carried?.built === true;
  const touched = (records ?? []).some(
    record =>
      record.event.type === EVENT_TYPES.carried || record.event.type === EVENT_TYPES.excluded,
  );
  if (built && !touched) return false;
  const value = firstLedgerCells(await store.ledgerEvents(until));
  if (built && same(head.carried.value ?? null, value ?? null)) return false;
  await store.writeCarried(value);
  return true;
}

// 「어디까지 접었나」 뒤의 사건 전부에서(이번 요청이 가져온 것만이 아니다) 상한만큼 접는다.
// 표지는 접은 데까지만 올린다 — 던지면 아무것도 올리지 않는다(부르는 쪽이 세이브포인트로 되돌린다).
// skills = 이번 접기에서 이어 접은 능력 수(appended) · 처음부터 접은 능력 수(refolded) — 운영 기록 · 재기용이다.
export async function foldPending(
  store,
  { memory, params, index = EMPTY_INDEX, nowMs, cap = FOLD_CAP, append = true },
) {
  const head = await store.head();
  const start = Math.max(head.foldedUntil, head.floorSeq);
  const records = await store.entriesAfter(start, cap);
  if (!records.length) {
    // 접을 사건이 없어도 아직 안 지은 칸은 짓는다 — 이 칸 전에 접힌 계정이 새 답 없이 읽어도 칸을 받는다(§21-22).
    await settleCarried(store, head, start, null);
    return {
      folded: 0,
      until: start,
      changed: 0,
      done: true,
      skills: { appended: 0, refolded: 0 },
    };
  }
  const touched = {
    units: new Set(),
    families: new Set(),
    items: new Set(),
    skills: new Set(),
    added: new Set(),
    rewritten: false,
  };
  const until = records.at(-1).seq;
  const sources = await sourcesOfBatch(store, records, until);
  await rebuildGroups(store, sources, { index, until }, touched);
  const appendable = canAppend(head, records, touched, append);
  const { changes, skills } = await refold(store, touched, { memory, params, appendable });
  if (changes.length) await store.writeLines(changes);
  await store.writeHead({ foldedUntil: until, issued: issuedAfter(head.issued, records, nowMs) });
  await settleCarried(store, head, until, records);
  return {
    folded: records.length,
    until,
    changed: changes.length,
    done: until >= (await store.maxSeq()),
    skills,
  };
}

// 한 계정의 접기 — 판 묶음이 바뀌었으면 옆에 짓고 따라잡으면 바꿔 끼운다(설계 §5-3 「전부 다시 접기는 옆에 짓는다」).
//   account.active()                       { edition } | null — 활성 머리
//   account.head(edition)                  그 판 묶음의 머리 | null
//   account.create(edition, state, { gen }) 머리를 만든다(state: 'active' | 'building', gen — 세대 표지 newGen)
//   account.store(edition)                 위 store 포트(head()가 gen을 함께 돌려준다)
//   account.activate(edition)              그 판 묶음을 활성으로, 나머지 판 묶음의 머리 · 근거 줄 · 줄을 지운다(파생 값)
// 돌려주는 served = 지금 내려 줄 요약의 판 묶음(짓는 동안은 앞 판 — 판이 섞인 요약은 내려가지 않는다).
export async function foldAccount(account, context) {
  const edition = foldEdition(context.params, context.index);
  const gen = () => ({ gen: newGen(context.nowMs, context.random) });
  const active = await account.active();
  if (!active) {
    await account.create(edition, 'active', gen());
    return { served: edition, ...(await foldPending(account.store(edition), context)) };
  }
  if (active.edition === edition)
    return { served: edition, ...(await foldPending(account.store(edition), context)) };
  if (!(await account.head(edition))) await account.create(edition, 'building', gen());
  const result = await foldPending(account.store(edition), context);
  if (!result.done) {
    // 짓는 동안 내주는 옛 머리는 접지 않는다 — 그 머리가 아직 안 지은 칸이면 여기서 짓는다(설계 검토로 고친 것, §21-22).
    const old = account.store(active.edition);
    const oldHead = await old.head();
    if (oldHead)
      await settleCarried(old, oldHead, Math.max(oldHead.foldedUntil, oldHead.floorSeq ?? 0), null);
    return { served: active.edition, building: edition, ...result };
  }
  await account.activate(edition);
  return { served: edition, swapped: true, ...result };
}

// 요약에서 달라진 줄(설계 §5-3 「요약」). since = { edition, seq, gen? } — 같은 판 묶음 · 같은 머리(gen)이고 seq가 지금 차례
// 이하면 그 뒤 줄만, 아니면 통째로(없어진 줄 표지 없이). 판 묶음이 바뀌거나 머리를 다시 지은 뒤에는 기기가 요약을 통째로 다시
// 받는다 — gen이 없는 since는 gen 없는 머리와만 같다(§18-5-4).
export async function summaryOf(store, { edition, since = null }) {
  const head = await store.head();
  const gen = head.gen ?? null;
  const partial =
    since?.edition === edition &&
    Number.isSafeInteger(since.seq) &&
    since.seq <= head.lineSeq &&
    (since.gen ?? null) === gen;
  const lines = await store.linesSince(partial ? since.seq : 0);
  return {
    edition,
    ...(gen ? { gen } : {}),
    full: !partial,
    // 바닥 아래(비우기가 남긴 사건)는 셈을 마친 것이다 — 비운 뒤 새 사건이 아직 없어도 표지가 바닥보다 뒤로 가지 않는다(아르곤 끝 판 E1).
    foldedUntil: Math.max(head.foldedUntil, head.floorSeq ?? 0),
    lineSeq: head.lineSeq,
    issued: head.issued,
    // 처음 장부 칸(§21-22) — 통째 답은 지은 칸을 늘 싣고(없으면 null), 부분 답은 칸의 차례가 since보다 클 때만 싣는다. 아직 안 지은
    // 머리(접기가 실패해 짓지 못한 채 내주는 머리)는 싣지 않는다 — 기기는 통째 답에 키가 없으면 칸이 없는 것으로 둔다.
    ...(head.carried?.built === true && (!partial || head.carried.seq > since.seq)
      ? { carried: head.carried.value ?? null }
      : {}),
    lines: partial ? lines : lines.filter(line => line.value != null),
  };
}

// 눌린 시각 — 이 기록들 가운데 서버가 받은 시각으로 누른 사건 id(답에 싣는다).
export const clampedOf = records =>
  records
    .map(entryOf)
    .filter(entry => entry.clamped)
    .map(entry => entry.event.id);
