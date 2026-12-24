// 문항 AI 이중 검수 연결(설계 8절 · 10절 P1-1). 공용 검수 도구(tools/topik-review.mjs)는 고치지 않고, 그 도구가 내보낸 함수에
// 이 시험지의 기준 글(검수 기준 r1 + 작성 기준 + 작성덧장)을 넘겨 돌린다. 판정은 이 폴더 묶음(data/parts) 문항의 review에만 적는다.
//   node experiences/topik-mock/tools/검수.mjs 준비 <이름> [--묶음 <ti-l1…>] [--문항 <id…>] [--미통과]
//   node experiences/topik-mock/tools/검수.mjs 클로드 <이름> [--보내기|--받기]   1차 Opus 일괄(블라인드 풀이 + 기준 열 가지), 옵션이 없으면 상태
//   node experiences/topik-mock/tools/검수.mjs 카본 <이름> [--묶음 4] [--동시 3]   2차 카본(독립 검수 · 영어 · 몽골어 해설 역번역)
//   node experiences/topik-mock/tools/검수.mjs 판정 <이름> [--보내기 [--다시]]   두 검수 합치기, 엇갈린 문항은 Opus 판정(--다시: 응답을 못 받은 요청도 다시 보낸다)
//   node experiences/topik-mock/tools/검수.mjs 반영 <이름>                      묶음 문항의 review 줄과 reviewStatus
//   node experiences/topik-mock/tools/검수.mjs 보고 <이름>                      experiences/topik-mock/review/<이름>.md
//   node experiences/topik-mock/tools/검수.mjs 현황                             지금 내용(mockHash)으로 통과한 문항 수
// 원자료(요청 · 응답 · 합친 판정)는 output/topik-review/<이름>/(git 밖)에 둔다. 공용 도구의 반영 · 보고 명령은 문항 은행에 쓰므로 이 묶음에 쓰지 않는다.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import {
  newItemView, claudeRequests, parseClaudeResults, argonPrompt, argonWritingPrompt, merge,
  ARGON_SCHEMA, ARGON_WRITING_SCHEMA, CLAUDE_MODEL, ARGON,
} from '../../../tools/topik-review.mjs';
import { BLUEPRINT } from '../blueprint.mjs';
import { readParts, PARTS_DIR } from './합치기.mjs';
import { mockHash, mockOutcome, isWritingItem, responseId } from './지문.mjs';
import { acquire, jsonText, readJson, withPartsLock, writeJson } from './잠금.mjs';

const require = createRequire(import.meta.url);
const MOCK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ROOT = path.resolve(MOCK, '..', '..');
const PACKETS = path.join(ROOT, 'output', 'topik-review');
const REPORTS = path.join(MOCK, 'review');
const sha = text => crypto.createHash('sha256').update(text).digest('hex');
const readIf = (file, fallback = null) => (fs.existsSync(file) ? readJson(file) : fallback);
const textFile = rel => fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n');

export const MOCK_RUBRIC_ID = 'topik-mock-review-r1';
export const MOCK_WRITING_RUBRIC_ID = 'topik-mock-writing-r1';
const ADDENDUM_HEAD = '# 이 시험지의 작성덧장(작성 기준보다 앞선다)\n\n이 묶음은 공식 PBT 한 회 전체를 새로 만든 모의시험이다. 아래 덧장이 작성 기준과 다르게 정한 곳(난도 3, 그림 · 그래프 자리, 밑줄 표식 ⟦…⟧, 번호 · 배점 · 정답 자리를 청사진이 정함)은 덧장을 따른다. 그림 · 그래프 보기는 문항의 media에 장면 명세 · 세 언어 대체 글 · 수치가 글로 있다(보기 k번째가 media의 k번째). 정답 자리 고르기와 보기 길이는 시험지 전체에서 따로 맞추므로 한 문항만 보고 문제 삼지 않는다. 검수 자료에는 정답을 드러내는 칸(traps, choiceNotesI18n)과 소리 · 그림 파일 경로를 일부러 뺐다. 이 칸들은 기계 검사와 현지어 대조가 따로 보므로 없다고 지적하지 않는다.\n\n';

/** 고르기 문항의 기준 글: 공용 검수 기준 r1 + 작성 기준 + 이 시험지의 작성덧장. */
export function mockRubric() {
  const text = `${textFile('experiences/topik-items/review/rubric-r1.md')}\n\n---\n\n# 함께 주는 작성 기준\n\n${textFile('experiences/topik-items/작성기준.md')}\n\n---\n\n${ADDENDUM_HEAD}${textFile('experiences/topik-mock/작성덧장.md')}`;
  return { text, sha: sha(text).slice(0, 16), id: MOCK_RUBRIC_ID };
}
/** 쓰기 문항의 기준 글: 공용 쓰기 기준 r3 + 이 시험지의 작성덧장. */
export function mockWritingRubric() {
  const text = `${textFile('experiences/topik-items/review/rubric-writing-r3.md')}\n\n---\n\n${ADDENDUM_HEAD}${textFile('experiences/topik-mock/작성덧장.md')}`;
  return { text, sha: sha(text).slice(0, 16), id: MOCK_WRITING_RUBRIC_ID };
}

// ── 검수 단위 ── 지문은 tools/지문.mjs의 mockHash(시험지 formHash와 같은 셈), 통과 여부는 mockOutcome이다.
function skillLabels() {
  const labels = {};
  for (const rel of ['strata/maps/topik-i.json', 'strata/maps/topik-ii.json']) for (const node of readJson(path.join(ROOT, rel)).nodes) if (node.kind === 'skill') labels[node.id] = node.label_ko;
  return labels;
}
// 블라인드 풀이에는 정답 · 해설 · 보기 풀이가 빠진다(공용 blindView). 함정(traps)과 보기 풀이 번역(choiceNotesI18n)은 정답을 드러내므로 단위에 넣지 않는다.
function mediaView(media) {
  if (!media) return null;
  return {
    ...(media.choicePictures ? { choicePictures: media.choicePictures.map(pic => ({ scene: pic.scene, alt: pic.alt })) } : {}),
    ...(media.choiceCharts ? { choiceCharts: media.choiceCharts } : {}),
    ...(media.chart ? { chart: media.chart } : {}),
  };
}
export function choiceUnit(item, part, types, labels) {
  const media = mediaView(item.media), view = newItemView(item, types, labels);
  // 유형 지도의 「이번 묶음에서는 만들지 않는다」는 은행 묶음 이야기다. 이 시험지는 덧장 1절대로 그 자리를 만든다.
  if (/이번 묶음/.test(view.officialType?.note || '')) view.officialType = { ...view.officialType, note: `${view.officialType.note} (은행 묶음 이야기. 이 모의시험은 작성덧장 1절대로 이 자리를 만든다)` };
  return { key: `topik-mock.${item.id}`, kind: 'new', file: `data/parts/${part}`, id: item.id, rev: item.rev, hash: mockHash(item),
    view: { ...view, number: item.number, points: item.points, kind: item.kind ?? null, ...(media ? { media } : {}) } };
}
export function writingUnit(item, part) {
  const { review, reviewStatus, origin, ...view } = item;
  return { key: `topik-mock.${item.id}`, kind: 'writing', file: `data/parts/${part}`, id: item.id, rev: item.rev, hash: mockHash(item), view: { ...view, existing: false, section: 'writing' } };
}

/** 묶음의 지문: 어느 문항의 어느 내용을 어느 번호(ref)로 물었는가. 응답마다 적어 두고, 저장하거나 합칠 때 이 묶음의 응답인지 대조한다. */
// 준비 회차(round, createdAt)와 기준 글의 지문까지 넣는다. 같은 문항을 같은 이름으로 다시 준비해도 앞 회차의 응답이 새 묶음에 섞이지 않는다.
// 회차 표(round)가 없는 묶음은 이 셈을 넣기 전에 준비한 것이라 그때의 셈(문항만)으로 잰다. 그때 받아 둔 응답을 다시 사지 않고 쓴다.
export const packetId = packet => {
  const units = packet.units.map(unit => [unit.ref, unit.id, unit.rev ?? null, unit.hash]);
  return sha(JSON.stringify(packet.round == null ? units : [packet.round, packet.createdAt ?? null, packet.rubric ?? null, units])).slice(0, 16);
};
function samePacket(packet, id, what) {
  if (id !== packetId(packet)) throw new Error(`${packet.name}: ${what}이 이 묶음의 것이 아니다(적힌 지문 ${id}, 이 묶음 ${packetId(packet)}). 같은 이름으로 다시 준비했다면 그 응답은 쓰지 않는다`);
}
// 응답을 기다리는 사이 같은 이름이 다시 준비됐으면, 늦게 온 응답을 새 묶음에 섞지 않는다.
function stillPrepared(packet, dir) {
  const now = readIf(path.join(dir, 'packet.json'));
  if (now) samePacket(now, packetId(packet), '받은 응답');
}

/** 묶음 준비. 이름(폴더)을 먼저 잡고 짓는다: 폴더 만들기는 하나만 성공하므로 같은 이름을 함께 준비해도 뒤엣것이 앞 묶음을 덮지 못한다. */
export function prepare(name, { base = PACKETS, ...options } = {}) {
  const dir = packetDir(name, base);
  fs.mkdirSync(base, { recursive: true });
  try { fs.mkdirSync(dir); } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    throw new Error(`이미 있는 묶음: ${dir}${fs.existsSync(path.join(dir, 'packet.json')) ? '' : '(packet.json이 아직 없다: 다른 준비가 도는 중이거나 멈춘 준비가 남긴 폴더다)'}`);
  }
  try { return writePacket(name, dir, options); } catch (error) { fs.rmSync(dir, { recursive: true, force: true }); throw error; }
}
function writePacket(name, dir, { parts = null, ids = null, notPassed = false, from = readParts() }) {
  const types = readJson(path.join(ROOT, 'strata/topik-types.json')).types, labels = skillLabels();
  const units = [];
  for (const { name: part, data } of from) {
    if (parts?.length && !parts.includes(part) && !parts.includes(part.replace(/\.json$/, ''))) continue;
    for (const item of data.items) {
      if (ids?.length && !ids.includes(item.id)) continue;
      if (notPassed && mockOutcome(item) === 'pass') continue;
      units.push(isWritingItem(item) ? writingUnit(item, part) : choiceUnit(item, part, types, labels));
    }
  }
  if (!units.length) throw new Error('검수할 문항이 없다');
  units.forEach((unit, index) => { unit.ref = `u${String(index + 1).padStart(3, '0')}`; });
  const rubric = mockRubric(), writing = units.some(unit => unit.kind === 'writing') ? mockWritingRubric() : null;
  const packet = { name, round: crypto.randomUUID(), createdAt: new Date().toISOString(), mock: 'topik-mock-1', rubric: { id: rubric.id, sha: rubric.sha, ...(writing ? { writing: { id: writing.id, sha: writing.sha } } : {}) }, units };
  fs.writeFileSync(path.join(dir, 'rubric.md'), rubric.text);
  if (writing) fs.writeFileSync(path.join(dir, 'rubric-writing.md'), writing.text);
  writeJson(path.join(dir, 'packet.json'), packet);
  return packet;
}

// 묶음의 기준 글: 준비 때 남긴 글(rubric.md)을 읽고 지문이 묶음과 같은지 본다. 옛 묶음은 지금 글이 같을 때만 쓴다.
export function packetRubrics(packet, dir) {
  const pick = (stored, id, want, current) => {
    const file = path.join(dir, stored);
    const text = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : current().text;
    if (sha(text).slice(0, 16) !== want) throw new Error(`${packet.name}: 기준 글(${id})이 준비 때(${want})와 다르다. 바뀐 기준으로는 새 묶음을 준비한다`);
    return { text, sha: want, id };
  };
  return {
    rubric: pick('rubric.md', packet.rubric.id, packet.rubric.sha, mockRubric),
    writing: packet.rubric.writing ? pick('rubric-writing.md', packet.rubric.writing.id, packet.rubric.writing.sha, mockWritingRubric) : null,
  };
}

// ── 1차 Opus 일괄 ── 보내기 전에 자리표(claude-batch.json)를 먼저 만든다. 자리표가 있으면 다시 보내지 않는다(같은 검수를 두 번 사지 않는다).
export async function sendClaude(packet, dir, { 클로드, rubrics = packetRubrics(packet, dir) }) {
  const batchFile = path.join(dir, 'claude-batch.json'), id = packetId(packet), at = new Date().toISOString();
  // 요청 번호 끝에 묶음 지문을 붙인다(parseClaudeResults는 앞 두 칸만 읽는다). 받은 결과가 이 묶음의 것인지 결과만 보고도 안다.
  const requests = claudeRequests(packet, rubrics.rubric, packet.units.some(u => u.kind === 'writing') ? rubrics.writing : null)
    .map(request => ({ ...request, custom_id: `${request.custom_id}-${id}` }));
  try { fs.writeFileSync(batchFile, jsonText({ at, packet: id }), { flag: 'wx' }); } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    throw new Error(`이미 보냈거나 보내는 중인 일괄이 있다(${batchFile}). 보내다 실패했으면 Console의 일괄 목록에서 접수되지 않은 것을 확인하고 이 파일을 지운 뒤 다시 보낸다`);
  }
  const made = await 클로드.배치보내기(requests, { 용도: `topik-mock-review:${packet.name}` });
  const saved = { ...made, requests: requests.length, at, packet: id };
  // 보내는 사이 같은 이름을 다시 준비했으면 새 묶음의 자리표를 덮지 않는다. 받은 일괄 번호는 오류 글에 남긴다.
  const holder = readIf(batchFile);
  if (holder?.at !== at || holder?.packet !== id || holder.배치id) throw new Error(`${packet.name}: 일괄(${made?.배치id ?? '번호 모름'})을 보내는 사이 묶음이 바뀌어 자리표에 적지 않았다. 이 일괄의 결과는 쓰지 않는다`);
  stillPrepared(packet, dir);
  writeJson(batchFile, saved);
  return saved;
}

/** 보낸 일괄의 자리표. */
function sentBatch(packet, dir) {
  const made = readJson(path.join(dir, 'claude-batch.json'));
  if (!made.배치id) throw new Error(`${packet.name}: 일괄을 보내는 중이거나 보내다 실패했다(${made.at})`);
  samePacket(packet, made.packet, '보낸 일괄');
  return made;
}
export async function receiveClaude(packet, dir, { 클로드 }) {
  const made = sentBatch(packet, dir);
  const { 결과, 합계 } = await 클로드.배치결과(made.배치id, made.키이름, { 용도: `topik-mock-review:${packet.name}` });
  for (const row of 결과) samePacket(packet, String(row.custom_id).split('-')[2], `일괄 결과 ${row.custom_id}`);
  stillPrepared(packet, dir);
  fs.writeFileSync(path.join(dir, 'claude-results.jsonl'), `${결과.map(r => JSON.stringify(r)).join('\n')}\n`);
  writeJson(path.join(dir, 'claude.json'), { batch: made.배치id, key: made.키이름, packet: packetId(packet), total: 합계, results: parseClaudeResults(packet, 결과) });
  return 합계;
}

// ── 판정 요청(공용 judgeRequest와 같은 꼴, 기준 글만 이 시험지 것) ──
const textOf = message => (message?.content || []).filter(block => block.type === 'text').map(block => block.text).join('');
export function judgeRequest(unit, merged, rubrics = { rubric: mockRubric(), writing: mockWritingRubric() }) {
  const rubric = unit.kind === 'writing' ? rubrics.writing : rubrics.rubric;
  return { model: CLAUDE_MODEL, max_tokens: 12000, system: [{ type: 'text', text: rubric.text, cache_control: { type: 'ephemeral', ttl: '1h' } }],
    output_config: { effort: 'high', format: { type: 'json_schema', schema: { type: 'object', additionalProperties: false, required: ['verdict', 'reason', 'fixes'],
      properties: { verdict: { type: 'string', enum: ['pass', 'fix', 'drop'] }, reason: { type: 'string' }, fixes: { type: 'array', items: { type: 'string' } } } } } },
    messages: [{ role: 'user', content: `두 검수자가 같은 문항에 다른 판정을 냈다. 문항과 두 의견을 놓고 직접 다시 따져 최종 판정을 내려라. 어느 쪽 지적이든 맞으면 받아들이고, 학생 화면에 나가도 되는지만 본다(확신이 없으면 fix).\n\n# 문항\n${JSON.stringify(unit.view, null, 1)}\n\n# 검수자 A(Claude)\n${JSON.stringify(merged.claude, null, 1)}\n\n# 검수자 B(카본)\n${JSON.stringify(merged.argon, null, 1)}` }] };
}

// ── 합치기와 판정 ── 판정은 자기가 본 두 의견의 지문(basis)을 적어 둔다. 의견이 그사이 바뀌었으면 그 판정을 쓰지 않는다.
const VERDICTS = ['pass', 'fix', 'drop'];
const opinionId = opinion => sha(JSON.stringify([opinion.verdict, opinion.notes, opinion.fixes ?? null])).slice(0, 16);

/** 묶음 폴더에 받아 둔 응답 셋. */
export const responses = dir => ({ claude: readIf(path.join(dir, 'claude.json')), argon: readIf(path.join(dir, 'argon.json')), judge: readIf(path.join(dir, 'judge.json'), {}) });
/** 두 검수와 판정을 합친다. 다른 묶음의 응답은 받지 않고, 판정은 지금 두 의견이 엇갈린 문항에서 그 두 의견을 보고 내린 것만 쓴다. */
export function mergeAll(packet, { claude = null, argon = null, judge = {} }) {
  if (claude) samePacket(packet, claude.packet, 'Opus 응답');
  if (argon) samePacket(packet, argon.packet, '카본 응답');
  const open = merge(packet, claude?.results || {}, argon, {});
  // 판정은 지금 두 의견의 지문(basis)을 다 적은 것만 쓴다. 지문이 없는 옛 판정은 무엇을 보고 내렸는지 몰라 쓰지 않는다.
  const fits = (ref, j) => Boolean(j?.basis) && j.basis.claude === opinionId(open[ref].claude) && j.basis.argon === opinionId(open[ref].argon);
  const usable = Object.fromEntries(Object.entries(judge).filter(([ref, j]) => open[ref]?.outcome === 'split' && VERDICTS.includes(j?.verdict) && fits(ref, j)));
  const merged = merge(packet, claude?.results || {}, argon, usable);
  for (const unit of packet.units) {
    merged[unit.ref].hash = unit.hash;
    // 판정 파일에 이 문항의 판정이 있었나. 있었는데 못 쓰게 됐으면 반영은 앞서 적은 최종 판정 줄까지 걷어 낸다(applyToParts).
    merged[unit.ref].judgeSeen = Boolean(judge[unit.ref]);
  }
  return merged;
}

/** 엇갈린 문항을 Opus에 판정받는다. 한 묶음의 판정은 한 실행만 보낸다(잠금). 보내기 전에 보낸 표(judge-sent.json)를 남겨, 응답을 못 받은 요청을 모르고 다시 사지 않는다. */
export async function judgeSplits(packet, dir, { 클로드, rubrics = packetRubrics(packet, dir), again = false, log = console.log }) {
  const sentFile = path.join(dir, 'judge-sent.json'), release = acquire(path.join(dir, 'judge.lock'), { what: `${packet.name}의 다른 판정 보내기` });
  try {
    const answers = responses(dir), { judge } = answers, merged = mergeAll(packet, answers), sent = readIf(sentFile, {}), unsure = [];
    const mark = (ref, value) => { if (value) sent[ref] = value; else delete sent[ref]; writeJson(sentFile, sent); };
    for (const unit of packet.units.filter(u => merged[u.ref].outcome === 'split')) {
      const m = merged[unit.ref];
      if (sent[unit.ref] && !again) { unsure.push(unit); continue; }
      mark(unit.ref, { id: unit.id, at: new Date().toISOString() });
      let 응답;
      try { ({ 응답 } = await 클로드.보내기(judgeRequest(unit, m, rubrics), { 용도: `topik-mock-review:${packet.name}:판정` })); } catch (error) {
        if (!error.청구모름) mark(unit.ref, null);
        throw error;
      }
      let answer = null;
      try { answer = JSON.parse(textOf(응답)); } catch { /* 아래에서 읽지 못한 응답으로 다룬다 */ }
      const read = VERDICTS.includes(answer?.verdict);
      if (!read) log(`${unit.id}: 판정 응답을 읽지 못했다(${응답?.stop_reason ?? '까닭 모름'}). 다음 판정에서 다시 묻는다`);
      stillPrepared(packet, dir);
      judge[unit.ref] = { ...(read ? answer : { verdict: null }), at: new Date().toISOString(), basis: { claude: opinionId(m.claude), argon: opinionId(m.argon) } };
      writeJson(path.join(dir, 'judge.json'), judge);
      mark(unit.ref, null);
    }
    return unsure;
  } finally { release(); }
}

// ── 2차 카본(공용 runArgon과 같은 셈, 기준 글만 이 시험지 것) ──
export async function runCarbon(packet, dir, options = {}) {
  const release = acquire(path.join(dir, 'argon.lock'), { what: `${packet.name}의 다른 카본 검수` });
  try { return await carbonCalls(packet, dir, options); } finally { release(); }
}
async function carbonCalls(packet, dir, { groupSize = 4, parallel = 3, call, log = console.log, rubrics = packetRubrics(packet, dir) }) {
  for (const [label, value] of [['묶음 크기', groupSize], ['동시 호출', parallel]]) if (!Number.isInteger(value) || value < 1) throw new Error(`카본 ${label}는 1 이상의 정수다: ${value}`);
  const outFile = path.join(dir, 'argon.json');
  const state = readIf(outFile) || { packet: packetId(packet), model: ARGON.label, rubric: packet.rubric, calls: [], results: {} };
  samePacket(packet, state.packet, '카본 응답');
  const pending = packet.units.filter(unit => !state.results[unit.ref]);
  const rubric = rubrics.rubric, writingRubric = pending.some(unit => unit.kind === 'writing') ? rubrics.writing : null;
  const groups = [];
  for (const kind of ['new', 'writing']) {
    const same = pending.filter(unit => unit.kind === kind), size = kind === 'writing' ? Math.min(groupSize, 2) : groupSize;
    for (let i = 0; i < same.length; i += size) groups.push({ kind, units: same.slice(i, i + size) });
  }
  const one = async ({ kind, units: group }) => {
    const { marker, prompt } = kind === 'writing' ? argonWritingPrompt(group, writingRubric) : argonPrompt(group, rubric);
    const started = Date.now();
    let record, error = null;
    // 12-17 웹 먼저: 같은 카본을 Gemini Ultra 웹이 먼저 받고 던지면 agy로 한 번 넘긴다(공용 tools/topik-review.mjs와 같다). 검수(12-24): 2027-01-03까지는 바로 agy다
    try { record = await call({ model: ARGON.model, thinking: ARGON.thinking, 웹먼저: true, 검수: true, prompt, schema: kind === 'writing' ? ARGON_WRITING_SCHEMA : ARGON_SCHEMA, timeoutMs: 1_200_000 }); }
    catch (e) { error = e.message; }
    const seconds = Math.round((Date.now() - started) / 1000);
    let parsed = null;
    if (!error) { try { parsed = JSON.parse(record.text); } catch { error = '답이 JSON이 아니다'; } }
    if (parsed && (parsed.seen || []).includes('truncated')) error = '카본이 목록 끝을 못 봤다(잘림)';
    const rows = !error && Array.isArray(parsed?.items) ? parsed.items.filter(row => row && typeof row === 'object') : [];
    // 한 문항의 판정이 둘 이상이면 어느 것이 그 문항의 판정인지 모른다. 쓰지 않고 다시 묻게 남긴다.
    const twice = [...new Set(rows.map(row => row.ref).filter((ref, i, all) => all.indexOf(ref) !== i))];
    state.calls.push({ refs: group.map(u => u.ref), seconds, marker, error, at: new Date().toISOString(), selectedModel: record?.selectedModel ?? null, ...(twice.length ? { twice } : {}) });
    const seen = new Set(Array.isArray(parsed?.seen) ? parsed.seen : []);
    for (const row of rows) if (seen.has(row.ref) && !twice.includes(row.ref) && group.some(u => u.ref === row.ref)) state.results[row.ref] = row;
    const missing = group.filter(u => !state.results[u.ref]).map(u => u.ref);
    log(`카본 ${group.map(u => u.ref).join(',')} · ${seconds}초${error ? ` · 실패: ${error}` : missing.length ? ` · 빠짐 ${missing.join(',')}` : ''}${twice.length ? ` · 판정이 겹쳐 버림 ${twice.join(',')}` : ''}`);
    stillPrepared(packet, dir);
    writeJson(outFile, state);
  };
  // 한 호출이 실패하면 새 호출은 내지 않고, 이미 나간 호출이 다 끝난 뒤에 실패를 알린다. 잠금을 푼 뒤 늦게 끝난 호출이 다음 실행의 결과를 덮지 않게 한다.
  let failure = null;
  const worker = async () => { while (groups.length && !failure) try { await one(groups.shift()); } catch (error) { failure ??= error; groups.length = 0; } };
  await Promise.all(Array.from({ length: Math.min(parallel, 6) }, worker));
  if (failure) throw failure;
  const missing = packet.units.filter(unit => !state.results[unit.ref]).map(unit => unit.ref);
  if (missing.length) log(`카본 빠진 문항 ${missing.length}: ${missing.join(',')} — 같은 명령을 다시 부르면 이것만 보낸다`);
  return state;
}

// ── 반영: 묶음 문항의 review에 줄을 더하고 reviewStatus를 바꾼다. 검수 뒤 내용이 바뀐 문항은 건너뛴다. ──
const STATUS_OF = { pass: 'ai-reviewed', fix: 'held', drop: 'rejected', split: 'held' };
// 문항에 적을 검수 줄: 두 응답, 엇갈려 판정했으면 그 판정까지. 판정 줄은 자기가 본 두 응답의 지문을 적는다(mockOutcome이 대조한다).
function reviewLines(packet, unit, item, m, at) {
  const rubric = unit.kind === 'writing' ? packet.rubric.writing?.id ?? MOCK_WRITING_RUBRIC_ID : packet.rubric.id;
  const base = { rubric, at, rev: item.rev, hash: unit.hash, packet: packet.name, packetAt: packet.createdAt };
  const claude = { stage: 'claude', model: CLAUDE_MODEL, verdict: m.claude.verdict, notes: m.claude.notes, ...base };
  const argon = { stage: 'argon', model: ARGON.label, verdict: m.argon.verdict, notes: m.argon.notes, ...base };
  if (!m.judge) return [claude, argon];
  // opinions는 판정이 본 두 의견(고칠 점까지)의 지문이다. 판정 파일 없이 다시 반영할 때 이 줄을 지켜도 되는지 대조한다.
  return [claude, argon, { stage: 'adjudication', model: CLAUDE_MODEL, verdict: m.judge.verdict, notes: m.judge.reason, ...base,
    basis: { claude: responseId(claude), argon: responseId(argon) }, opinions: { claude: opinionId(m.claude), argon: opinionId(m.argon) } }];
}
export function applyToParts(packet, merged, { at = new Date().toISOString(), dir = PARTS_DIR } = {}) {
  const changed = [], skipped = [], stale = [], created = Date.parse(packet.createdAt);
  for (const unit of packet.units) if (merged[unit.ref]?.hash && merged[unit.ref].hash !== unit.hash) throw new Error(`${packet.name}: 합친 판정(merged.json)이 이 묶음의 것이 아니다(${unit.id}). 「판정」을 다시 돌린다`);
  // 문항 묶음을 쓰는 도구는 잠금 안에서 최신 파일을 다시 읽고 자기 칸만 고친다.
  withPartsLock(dir, () => {
    for (const file of [...new Set(packet.units.map(unit => unit.file))]) {
      const full = path.join(dir, path.basename(file)), data = readJson(full), before = changed.length;
      for (const unit of packet.units.filter(u => u.file === file)) {
        const item = data.items.find(x => x?.id === unit.id), m = merged[unit.ref];
        if (!item || !m || m.outcome === 'incomplete') continue;
        if (mockHash(item) !== unit.hash || (unit.rev != null && unit.rev !== item.rev)) { skipped.push(unit.id); continue; }
        // 같은 내용을 더 나중에 준비한 묶음이 반영했거나 이 묶음의 같은 판정을 이미 적었으면 그대로 둔다.
        // 엇갈린 채로 먼저 적은 줄은 최종 판정까지 든 새 줄로 갈아 끼운다.
        const same = (item.review || []).filter(entry => entry.hash === unit.hash && entry.rev === item.rev), mine = same.filter(entry => entry.packet === packet.name);
        const lines = reviewLines(packet, unit, item, m, at);
        // 같은 줄인지는 판정과 지적에 더해 회차(packetAt)까지 본다. 최종 판정 줄은 그 판정이 본 두 의견의 지문(opinions)까지 같아야 같은 줄이다:
        // 의견이 바뀐 뒤 다시 받은 판정이 같은 결론이어도 새 지문을 적어 둬야, 판정 파일 없이 다시 반영할 때 그 판정을 지킨다.
        const sameOpinions = (a, b) => a?.claude === b?.claude && a?.argon === b?.argon;
        const noted = line => mine.some(entry => entry.stage === line.stage && entry.verdict === line.verdict && entry.notes === line.notes
          && entry.packetAt === line.packetAt && (line.stage !== 'adjudication' || sameOpinions(entry.opinions, line.opinions)));
        // 이미 적은 그대로면 건너뛴다: 새 줄이 다 있고, 더 적힌 줄이 없고, 상태도 맞을 때. 판정 파일만 잃었으면(이 문항의 판정을 못 봤다) 앞서 적은 최종 판정 줄은 지킨다.
        // 다만 그 줄이 이 회차에 지금 두 의견(고칠 점까지)을 보고 내린 것일 때만이다. 판정이 있었는데 못 쓰게 됐거나, 의견이 바뀌었거나,
        // 같은 이름으로 앞 회차가 적은 판정이면 그 줄도 걷어 내고 엇갈림으로 되돌린다.
        const extra = mine.filter(entry => !lines.some(line => line.stage === entry.stage));
        const kept = extra.length === 1 && extra[0].stage === 'adjudication' ? extra[0] : null;
        const keepJudge = m.outcome === 'split' && !m.judgeSeen && VERDICTS.includes(kept?.verdict) && kept.packetAt === packet.createdAt
          && sameOpinions(kept.opinions, { claude: opinionId(m.claude), argon: opinionId(m.argon) });
        const recorded = lines.every(noted) && (!extra.length || keepJudge) && item.reviewStatus === (keepJudge ? STATUS_OF[kept.verdict] : STATUS_OF[m.outcome]);
        if (same.some(entry => Date.parse(entry.packetAt) > created) || recorded) { stale.push(unit.id); continue; }
        item.review = [...(item.review || []).filter(entry => !mine.includes(entry)), ...lines];
        item.reviewStatus = STATUS_OF[m.outcome];
        changed.push(item.id);
      }
      if (changed.length > before) writeJson(full, data);
    }
  });
  return { changed, skipped, stale };
}

// ── 보고: 판정 수와 고칠 문항의 지적을 한 장에 ── 쓴 비용은 공용 사용 기록(tools/lib/클로드키.js)이 용도별로 센다.
export function report(packet, merged) {
  const count = outcome => Object.values(merged).filter(m => m.outcome === outcome).length;
  const lines = [`# 검수 묶음 ${packet.name}`, '',
    `- 문항 ${packet.units.length}(고르기 ${packet.units.filter(u => u.kind === 'new').length} · 쓰기 ${packet.units.filter(u => u.kind === 'writing').length}) · 기준 ${packet.rubric.id} ${packet.rubric.sha}${packet.rubric.writing ? ` · ${packet.rubric.writing.id} ${packet.rubric.writing.sha}` : ''}`,
    `- 판정: 통과 ${count('pass')} · 고침 ${count('fix')} · 뺌 ${count('drop')} · 엇갈림(판정 전) ${count('split')} · 미완 ${count('incomplete')}`, '',
    '| 문항 | 번호 | 결과 | Opus | 카본 | 판정 |', '|---|---|---|---|---|---|',
    ...packet.units.map(u => { const m = merged[u.ref]; return `| ${u.id} | ${u.view.number ?? ''} | ${m.outcome} | ${m.claude.verdict ?? '-'} | ${m.argon.verdict ?? '-'} | ${m.judge?.verdict ?? ''} |`; })];
  const open = packet.units.filter(u => merged[u.ref].outcome !== 'pass');
  if (open.length) lines.push('', '## 통과하지 못한 문항의 지적', '');
  for (const u of open) {
    const m = merged[u.ref], fixes = [...new Set([...(m.judge?.fixes || []), ...(m.claude.fixes || []), ...(m.argon.fixes || [])])];
    lines.push(`### ${u.id}(${u.view.number ?? ''}번) · ${m.outcome}`, '', `- Opus(${m.claude.verdict ?? '-'}): ${String(m.claude.notes || '').replace(/\n/g, ' ')}`,
      `- 카본(${m.argon.verdict ?? '-'}): ${String(m.argon.notes || '').replace(/\n/g, ' ')}`, ...(m.judge ? [`- 판정(${m.judge.verdict}): ${m.judge.reason}`] : []),
      ...(fixes.length ? ['- 고칠 점:', ...fixes.map(f => `  - ${String(f).replace(/\n/g, ' ')}`)] : []), '');
  }
  return `${lines.join('\n')}\n`;
}

/** 문항마다 지금 내용의 검수 결과. 청사진의 문항 가운데 묶음에 없는 것(missing)과 청사진에 없거나 두 번 든 것(extra)도 함께 센다. */
export function status(parts = readParts()) {
  const rows = parts.flatMap(({ name, data }) => (data.items || []).filter(item => item?.id).map(item => ({ part: name, id: item.id, outcome: mockOutcome(item) })));
  const want = Object.values(BLUEPRINT).flat().map(row => row.id), have = rows.map(row => row.id);
  return { rows, missing: want.filter(id => !have.includes(id)), extra: have.filter((id, i) => !want.includes(id) || have.indexOf(id) !== i) };
}

// ── 명령 ──
function packetDir(name, base = PACKETS) {
  if (!/^[\w.-]+$/.test(name || '')) throw new Error(`묶음 이름 꼴: ${name}`);
  return path.join(base, name);
}
const list = (argv, flag) => { const i = argv.indexOf(flag); if (i < 0) return null; const out = []; for (let j = i + 1; j < argv.length && !argv[j].startsWith('--'); j += 1) out.push(argv[j]); return out; };
// 「--묶음 4」처럼 개수를 받는 옵션. 없으면 기본값이고, 빈 값이나 음수는 멈춘다.
function count(argv, flag, fallback) {
  const i = argv.indexOf(flag);
  if (i >= 0 && !/^[1-9]\d{0,2}$/.test(argv[i + 1] || '')) throw new Error(`${flag} 뒤에는 1 이상의 정수를 쓴다: ${argv[i + 1] ?? '(없음)'}`);
  return i < 0 ? fallback : Number(argv[i + 1]);
}

async function main([command, name, ...argv]) {
  if (command === '현황') {
    const { rows, missing, extra } = status(), by = Object.groupBy(rows, row => row.outcome);
    console.log(Object.entries(by).map(([k, v]) => `${k} ${v.length}`).join(' · ') || '묶음에 문항이 없다');
    for (const [k, v] of Object.entries(by)) if (k !== 'pass') console.log(`${k}: ${v.map(r => r.id).join(' ')}`);
    if (missing.length) console.log(`묶음에 없는 문항 ${missing.length}: ${missing.join(' ')}`);
    if (extra.length) console.log(`청사진에 없거나 두 번 든 문항 ${extra.length}: ${extra.join(' ')}`);
    return !missing.length && !extra.length && rows.every(row => row.outcome === 'pass') ? 0 : 1;
  }
  if (!command || !name) { console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(0, 10).join('\n')); return 2; }
  if (command === '준비') {
    const parts = list(argv, '--묶음'), ids = list(argv, '--문항');
    if ((parts && !parts.length) || (ids && !ids.length)) throw new Error('--묶음이나 --문항 뒤에 값이 없다');
    const packet = prepare(name, { parts, ids, notPassed: argv.includes('--미통과') });
    console.log(`${packetDir(name)} · 문항 ${packet.units.length}(고르기 ${packet.units.filter(u => u.kind === 'new').length} · 쓰기 ${packet.units.filter(u => u.kind === 'writing').length}) · 기준 ${packet.rubric.id} ${packet.rubric.sha}`);
    return 0;
  }
  const dir = packetDir(name), packet = readJson(path.join(dir, 'packet.json'));
  const 클로드 = require(path.join(ROOT, 'tools/lib/클로드키.js'));
  if (command === '클로드') {
    if (argv.includes('--보내기')) {
      const made = await sendClaude(packet, dir, { 클로드 });
      console.log(`일괄 ${made.배치id} · 키 ${made.키이름} · 요청 ${made.requests}`);
      return 0;
    }
    if (argv.includes('--받기')) {
      const total = await receiveClaude(packet, dir, { 클로드 });
      console.log(`결과 ${total.요청} · 성공 ${total.성공} · 추정 $${total.추정USD}`);
      return 0;
    }
    const made = sentBatch(packet, dir), state = await 클로드.배치보기(made.배치id, made.키이름);
    console.log(`${made.배치id}: ${state.processing_status} ${JSON.stringify(state.request_counts)}`);
    return state.processing_status === 'ended' ? 0 : 3;
  }
  if (command === '카본') {
    const groupSize = count(argv, '--묶음', 4), parallel = count(argv, '--동시', 3);
    const { 부르기 } = require(path.join(ROOT, 'tools/lib/제미나이구독호출.js'));
    const state = await runCarbon(packet, dir, { groupSize, parallel, call: 부르기 });
    console.log(`카본 결과 ${Object.keys(state.results).length}/${packet.units.length} · 호출 ${state.calls.length}`);
    return Object.keys(state.results).length === packet.units.length ? 0 : 1;
  }
  if (command === '판정') {
    const unsure = argv.includes('--보내기') ? await judgeSplits(packet, dir, { 클로드, again: argv.includes('--다시') }) : [];
    if (unsure.length) console.log(`앞서 보냈지만 응답을 받지 못한 판정 ${unsure.length}: ${unsure.map(unit => unit.id).join(' ')}. 청구됐을 수 있어 건너뛰었다. 다시 보내려면 「--보내기 --다시」`);
    const final = mergeAll(packet, responses(dir));
    writeJson(path.join(dir, 'merged.json'), final);
    console.log(['pass', 'fix', 'drop', 'split', 'incomplete'].map(o => `${o} ${Object.values(final).filter(m => m.outcome === o).length}`).join(' · '));
    return 0;
  }
  if (command === '반영') {
    const { changed, skipped, stale } = applyToParts(packet, readJson(path.join(dir, 'merged.json')));
    console.log(`반영 ${changed.length}${skipped.length ? ` · 검수 뒤 바뀌어 건너뜀 ${skipped.join(' ')}` : ''}${stale.length ? ` · 이미 반영했거나 더 새 묶음이 있어 건너뜀 ${stale.join(' ')}` : ''}`);
    return 0;
  }
  if (command === '보고') {
    const text = report(packet, readJson(path.join(dir, 'merged.json')));
    fs.mkdirSync(REPORTS, { recursive: true });
    fs.writeFileSync(path.join(REPORTS, `${name}.md`), text);
    fs.writeFileSync(path.join(dir, 'report.md'), text);
    console.log(text.split('\n').slice(0, 5).join('\n'));
    return 0;
  }
  throw new Error(`모르는 명령 ${command}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then(code => { process.exitCode = code; }, error => { console.error(error.stack || error.message); process.exitCode = 2; });
}
