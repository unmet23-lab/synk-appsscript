// TOPIK 단원 글 원고(experiences/topik-units/uNN.json)와 그 문항 묶음(items/tii-uNN.json)을 U14와 같은 기준으로 본다(2026-12-04).
// 생성 도구(tools/topik-unit-draft.mjs)가 받은 초안을 쓰기 전에 돌리고, 시험(tests/topik-unit-drafts.test.js)이 같은 함수를 부른다.
// U13~U16은 각자의 시험이 따로 있어 여기서 보지 않는다. 판정기(tools/lib/드라마판정.mjs)는 읽기만 한다.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const readJson = rel => JSON.parse(fs.readFileSync(path.join(root, rel), 'utf8').replace(/^﻿/, ''));
export const DRAFT_SOURCE = 'strata/topik-ii.units.draft.json';
export const unitFile = id => path.join(root, 'experiences/topik-units', id.toLowerCase() + '.json');
export const itemFile = id => path.join(root, 'experiences/topik-items/items', `tii-${id.toLowerCase()}.json`);

export function draftUnits() { return readJson(DRAFT_SOURCE).units; }
export function draftUnit(id) {
  const unit = draftUnits().find(row => row.id === id.toUpperCase());
  if (!unit) throw new Error(`${DRAFT_SOURCE}에 ${id}가 없다`);
  return unit;
}

// 실존 인물 실명을 막으려고 원고에 나올 수 있는 이름을 드라마와 앞 단원의 가상 인물로 묶는다. 이름이 아닌 역할 이름(○○ 선생님 등)은 꼴로 받는다.
export const KNOWN_CAST = Object.freeze(['하린', '박 조교', '문지영 교수', '정민', '수빈', '권태오', '마린', '몽글', '까몽', '서하', '지수', '태오']);
const ROLE = /(손님|선배|조교|교수님?|선생님|기자|담당자|직원|부원|매니저|감독님?|조감독|대표님?|학생|교직원|사서|팀장)$/;
export const castNameOk = name => KNOWN_CAST.includes(name) || ROLE.test(name);

const sentences = text => String(text).trim().split(/(?<=[.!?])\s+/).filter(Boolean);
const specOf = row => ({ id: row.id, line: row.말, ...row.명세 });
const linesOf = content => [...(content.cafe?.frames || []), content.measure?.B, content.measure?.C].filter(Boolean);

/** 원고 하나를 본다. 돌려주는 값은 문제 글 목록(빈 목록이면 통과). */
export async function checkUnitContent(content, unit = draftUnit(content?.unit || '')) {
  const problems = [], bad = message => problems.push(`${unit.id} ${message}`);
  const { judgeLine, checkSpec } = await import(pathToFileURL(path.join(root, 'tools/lib/드라마판정.mjs')).href);
  const speaking = new Set(readJson('strata/maps/ko-speaking.json').nodes.filter(n => n.kind === 'skill').map(n => n.id));
  const types = new Set(readJson('strata/topik-types.json').types.map(t => t.id));
  const forms = new Map(readJson('strata/topik-ii.grammar.json').points.map(p => [p[0], p[1]]));

  if (content.schema !== 'topik-unit-content-1') bad('schema가 topik-unit-content-1이 아니다');
  if (content.unit !== unit.id) bad(`unit ${content.unit}`);
  if (content.title !== unit.title) bad(`title이 원천과 다르다: ${content.title}`);
  if (content.status !== 'ai_draft' || content.reviewed !== false) bad('status는 ai_draft, reviewed는 false');
  if (!/가상/.test(content.note || '')) bad('note에 수치가 가상 자료라는 말이 없다');

  // 인물
  const cast = content.cast || {};
  for (const [name, who] of Object.entries(cast)) {
    if (!castNameOk(name)) bad(`등장인물 ${name}: 드라마 · 앞 단원의 가상 인물이나 역할 이름만 쓴다`);
    if (!who?.소개 || !who?.말투) bad(`등장인물 ${name}: 소개 · 말투가 없다`);
  }

  // 자료: 가상 표시, 퍼센트 합 100, 설문 인원과 맞는 사람 수, 측정 C 자료는 따로
  const data = content.data || {};
  for (const key of ['A', 'B', 'C']) {
    const d = data[key];
    if (!d) { bad(`자료 ${key}가 없다`); continue; }
    if (!/가상/.test(d.title || '')) bad(`자료 ${key} 제목에 (가상 자료)가 없다`);
    for (const table of d.tables || []) {
      const values = table.rows.map(row => row[1]);
      if (!values.every(Number.isFinite)) { bad(`자료 ${key} 「${table.q}」 값이 수가 아니다`); continue; }
      const sum = values.reduce((a, b) => a + b, 0);
      if (table.unit === '%' && sum !== 100) bad(`자료 ${key} 「${table.q}」 합이 100%가 아니다(${sum})`);
      if (table.unit === '%' && d.survey?.n) for (const v of values) if (!Number.isInteger(d.survey.n * v / 100)) bad(`자료 ${key} 「${table.q}」 ${v}%가 ${d.survey.n}명에서 정수가 아니다`);
      if (table.unit === '명' && d.survey?.n && sum !== d.survey.n) bad(`자료 ${key} 「${table.q}」 합 ${sum}명이 응답자 ${d.survey.n}명과 다르다`);
    }
    if (d.rows && !d.tables) {
      if (!Array.isArray(d.columns) || d.columns.length !== d.rows[0]?.length) bad(`자료 ${key} columns와 rows의 칸 수가 다르다`);
      if (d.total) for (const [col, total] of Object.entries(d.total)) {
        const i = d.columns.indexOf(col), sum = d.rows.reduce((a, row) => a + (Number(row[i]) || 0), 0);
        if (i < 1 || sum !== total) bad(`자료 ${key} 「${col}」 합계 ${total}가 행의 합 ${sum}과 다르다`);
      }
    }
  }
  if (data.C && data.C.firstExposure !== '측정 C') bad('자료 C에 firstExposure: "측정 C"가 없다');

  // 문 열기 선택
  const open = content.cafe?.open;
  if (!open?.choice || !open?.taste) bad('cafe.open에 choice와 taste가 없다');
  else {
    if (JSON.stringify(open.choice.options.map(o => o.result).sort()) !== '["more","same"]') bad('읽기 선택의 결과는 more · same 둘(못 맞혀도 잃는 것 없음)');
    if (open.shows === 'C') bad('문 열기가 자료 C를 먼저 보여 준다');
    const labels = open.taste.options.map(o => o.label).sort();
    const back = (content.cafe.frames || []).filter(f => f.앞줄).map(f => f.앞줄.when).sort();
    if (JSON.stringify(labels) !== JSON.stringify(back)) bad(`취향 선택 ${labels.join('/')}가 연습 대사 앞줄로 하나씩 돌아오지 않는다(${back.join('/')})`);
  }

  // 연습 대사 12줄: 문형마다 셋, 모범에 그 문형
  const frames = content.cafe?.frames || [];
  if (frames.length !== unit.grammar.length * 3) bad(`연습 대사가 ${frames.length}줄(문형 ${unit.grammar.length}개 × 3이어야 함)`);
  if (new Set(frames.map(f => f.id)).size !== frames.length) bad('연습 대사 id가 겹친다');
  for (const g of unit.grammar) {
    const rows = frames.filter(f => f.grammar === g.id);
    if (rows.length !== 3) bad(`${g.id} ${forms.get(g.id)} 연습 대사가 ${rows.length}줄`);
    for (const row of rows) if (!g.stems.some(stem => row.말.includes(stem))) bad(`${row.id} 모범에 ${g.form}(${g.stems.join('/')})가 없다: ${row.말}`);
  }
  for (const f of frames) {
    if (f.data === 'C') bad(`${f.id}가 자료 C를 연습에서 먼저 보여 준다`);
    if (f.data && f.data !== 'menu' && !data[f.data]) bad(`${f.id} 자료 ${f.data}가 없다`);
    if (!f.id?.startsWith(unit.id.toLowerCase() + '-f')) bad(`${f.id} id 꼴(${unit.id.toLowerCase()}-fNN)`);
    for (const k of ['손님', '손님말', '뜻', '말', '모범뜻', '명세', '반응']) if (!f[k]) bad(`${f.id} ${k} 칸이 없다`);
    if (f.능력 !== undefined && !speaking.has(f.능력)) bad(`${f.id} 능력 ${f.능력}이 말하기 지도에 없다`);
  }

  // 판정기: 명세 점검, 모범 · 변형 통과, 핵심 말을 뺀 말은 확실한 통과가 아님, 듣는 사람이 인물 표와 같음
  for (const row of linesOf(content)) {
    if (!row.명세) continue;
    const spec = specOf(row);
    for (const p of checkSpec(spec)) bad(`${row.id} 명세: ${p}`);
    if (judgeLine(spec, { transcript: row.말 }).verdict !== 'pass') bad(`${row.id} 모범이 통과하지 못한다`);
    for (const v of row.명세.variants || []) if (judgeLine(spec, { transcript: v }).verdict !== 'pass') bad(`${row.id} 변형이 통과하지 못한다: ${v}`);
    for (const key of row.명세.keys || []) {
      if (!row.말.includes(key.word)) continue;
      const dropped = [key.word, ...(key.alts || [])].reduce((line, word) => line.split(word).join(''), row.말);
      const r = judgeLine(spec, { transcript: dropped });
      if (r.verdict === 'pass' && r.sure) bad(`${row.id} 「${key.word}」를 빼도 확실한 통과다`);
    }
    // drama-judge-7: 숫자 하나를 바꾼 답은 확실한 통과가 아니다(U14 시험과 같은 검사를 모든 숫자 대사에).
    const number = /\d+/.exec(row.말);
    if (number) {
      const r = judgeLine(spec, { transcript: row.말.replace(number[0], String(Number(number[0]) + 7)) });
      if (r.verdict === 'pass' && r.sure) bad(`${row.id} 숫자 ${number[0]}를 바꿔도 확실한 통과다`);
    }
    if (cast[row.손님] && row.명세.to !== cast[row.손님].to) bad(`${row.id} 명세.to ${row.명세.to}가 인물 표의 ${cast[row.손님].to}와 다르다`);
    if (!cast[row.손님]) bad(`${row.id} 손님 ${row.손님}이 인물 표에 없다`);
  }

  // 측정 카드
  for (const name of ['B', 'C']) {
    const card = content.measure?.[name];
    if (!card) { bad(`측정 ${name}가 없다`); continue; }
    if (!speaking.has(card.능력)) bad(`측정 ${name} 능력 ${card.능력}이 말하기 지도에 없다`);
    for (const lang of ['ko', 'en', 'mn']) if (!card.상황?.[lang]) bad(`측정 ${name} 상황 ${lang}이 없다`);
    for (const key of card.명세?.keys || []) if (!card.손님말.includes(key.word) && card.상황?.ko?.includes(key.word)) bad(`측정 ${name} 상황 글이 답 「${key.word}」를 먼저 알려 준다`);
    if (!Array.isArray(card.grammar) || !card.grammar.every(id => unit.grammar.some(g => g.id === id))) bad(`측정 ${name} grammar가 단원 문형이 아니다`);
    if (typeof card.formChecked !== 'boolean') bad(`측정 ${name} formChecked가 없다`);
    if (!Array.isArray(card.wrong) || card.wrong.length < 2) bad(`측정 ${name} wrong(가장 흔할 틀린 답)이 둘 이상 없다`);
    else for (const say of card.wrong) {
      const r = judgeLine(specOf(card), { transcript: say });
      if (r.verdict === 'pass' && r.sure) bad(`측정 ${name} 틀린 답이 확실한 통과다: ${say}`);
    }
    if (frames.some(f => f.말 === card.말)) bad(`측정 ${name} 모범이 연습 대사와 같다`);
  }
  if (content.measure?.C?.data !== 'C') bad('측정 C는 자료 C를 쓴다');

  // 동아리 공지
  for (const row of content.club || []) {
    if (!types.has(row.topik)) bad(`${row.id} 유형 ${row.topik}`);
    if (row.자료 === 'C') bad(`${row.id}가 자료 C를 쓴다`);
    if (row.must?.length !== 3) bad(`${row.id} must는 셋`);
    if (!(row.reactions?.length >= 3 && row.reactions.length <= 5)) bad(`${row.id} 반응은 3~5줄`);
    for (const r of row.reactions || []) if (!cast[r.who]) bad(`${row.id} 반응한 ${r.who}이 인물 표에 없다`);
    if (sentences(row.model).length !== 3) bad(`${row.id} 모범이 세 문장이 아니다`);
  }
  if ((content.club || []).length !== 2) bad('동아리 공지는 두 편');

  // 쓰기
  const writing = content.writing || [];
  if (writing.length !== unit.writing_spec.length) bad(`쓰기 과제 ${writing.length}편(원천 ${unit.writing_spec.length}편)`);
  for (const [i, spec] of unit.writing_spec.entries()) {
    const row = writing[i];
    if (!row) continue;
    if (row.topik !== spec.topik || row.주 !== spec.주 || (row.course ?? null) !== spec.course) bad(`${row.id} 유형 · 주 · course가 원천(${spec.topik} ${spec.주}주 ${spec.course})과 다르다`);
    if (row.자료 === 'C') bad(`${row.id}가 자료 C를 쓴다`);
    const len = writingLength(row.model);
    if (len < spec.min || len > spec.max) bad(`${row.id} 모범 ${len}자(${spec.min}~${spec.max}자)`);
    for (const s of sentences(row.model.replace(/\n+/g, ' '))) if (!s.endsWith(spec.ending + '.')) bad(`${row.id} 문어 종결이 아닌 문장: ${s}`);
  }
  if (content.cafe?.close?.kind !== 'writing' || !content.cafe.close.model) bad('cafe.close(마감 쓰기)가 없다');
  return problems;
}

/** 쓰기 글자 수 — 원고지처럼 띄어쓰기를 넣고 줄바꿈은 뺀다. */
export const writingLength = text => String(text).replace(/\n+/g, '').length;

/** 문항 묶음 하나를 본다 — 문항 검사기(validate.mjs) + 원고의 items 목록 + 세트 지문 같음. */
export async function checkUnitItems(file, content) {
  const problems = [];
  const { validateFile } = await import(pathToFileURL(path.join(root, 'experiences/topik-items/validate.mjs')).href);
  const typeDoc = readJson('strata/topik-types.json');
  const ids = rel => new Set(readJson(rel).nodes.filter(n => n.kind === 'skill').map(n => n.id));
  const name = `items/tii-${content.unit.toLowerCase()}.json`;
  problems.push(...validateFile(file, { name, types: typeDoc.types, skillIds: { 'topik-i': ids('strata/maps/topik-i.json'), 'topik-ii': ids('strata/maps/topik-ii.json') }, pending: new Set(Object.keys(typeDoc.pending || {})) }));
  const items = file.items || [];
  if (JSON.stringify(items.map(i => i.id)) !== JSON.stringify(content.items || [])) problems.push(`${name}: 원고의 items 목록과 문항 id가 다르다`);
  if (items.length < 4 || items.length > 6) problems.push(`${name}: 문항이 ${items.length}개(5개 안팎)`);
  // 새 문항은 draft로 쓰고, 검수를 통과해 반영된 문항(ai-reviewed)의 계보는 문항 검사기가 본다.
  for (const item of items) if (item.reviewStatus === 'draft' && (item.review || []).some(r => r.stage !== 'author-fix' && r.rev === item.rev)) problems.push(`${name} ${item.id}: draft 문항에 지금 판의 검수 기록이 있다(고쳤으면 rev를 올린다)`);
  const bySet = new Map();
  for (const item of items) if (item.set) bySet.set(item.set.id, [...(bySet.get(item.set.id) || []), item]);
  for (const [id, members] of bySet) if (new Set(members.map(i => JSON.stringify([i.passage, i.script]))).size !== 1) problems.push(`${name} ${id}: 세트 문항의 지문 · 대본이 다르다`);
  return problems;
}
