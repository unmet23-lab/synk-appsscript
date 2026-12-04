#!/usr/bin/env node
// 모의시험 문항 꼴 검사(작성기준 + 작성덧장 + 청사진). 문제를 모두 모아 돌려주고 고치지 않는다. 작성자 · 빌드 · 시험(tests/topik-mock.test.mjs)이 같은 함수를 쓴다.
//   node experiences/topik-mock/tools/문항검사.mjs [<묶음 파일…>]   문제 목록(파일을 주지 않으면 data/parts의 묶음 전부)
//   node experiences/topik-mock/tools/문항검사.mjs --세기 "<글>"   글자 수(띄어쓰기 포함, 줄바꿈 뺌)와 원고지 칸 수
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BLUEPRINT, PARTS, scriptCap } from '../blueprint.mjs';
import { cellsOf, writingLength } from '../src/writing.mjs';
import { endingOf, sentencesOf } from '../../synk-world-app/world-writing-check.mjs';
import { readJson } from './잠금.mjs';
import { readParts } from './합치기.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../..');
const types = readJson(path.join(root, 'strata/topik-types.json')).types;
const typeById = new Map(types.map(t => [t.id, t]));
export const ROWS = new Map(Object.values(BLUEPRINT).flat().map(r => [r.id, r]));

export const TRAPS = Object.freeze(['detail', 'negation', 'sequence', 'reason', 'condition', 'scope', 'main', 'stance', 'form', 'flow']);
export const CHOICE_FIELDS = Object.freeze(['id', 'rev', 'family', 'exam', 'format', 'section', 'number', 'points', 'officialType', 'targetGrade', 'skillId',
  'difficulty', 'responseFormat', 'set', 'kind', 'passage', 'script', 'question', 'choices', 'answer', 'traps', 'explanation', 'choiceNotes',
  'choiceNotesI18n', 'media', 'audio', 'conceptIds', 'origin', 'reviewStatus', 'review']);
export const WRITING_FIELDS = Object.freeze(['id', 'rev', 'type', 'exam', 'domain', 'number', 'points', 'officialType', 'skillId', 'difficulty', 'targetGrade',
  'label', 'instruction', 'style', 'heading', 'passage', 'blanks', 'min', 'max', 'data', 'facts', 'prompt', 'questions', 'model', 'modelLength',
  'modelCells', 'check', 'points_to_cover', 'watch', 'rubric', 'explanation', 'origin', 'reviewStatus', 'review']);
const AUDIO_FIELDS = ['file', 'plays', 'status', 'voices', 'seconds', 'scriptHash', 'sha256'];
const REVIEW_STATUSES = ['draft', 'ai-reviewed', 'held', 'rejected'];
const HANGUL = /[가-힣]/, CYRILLIC = /[А-Яа-яӨөҮүЁё]/, LATIN = /[A-Za-z]/;
const text = value => typeof value === 'string' && value.trim().length > 0;
const outsideQuotes = value => String(value).replace(/「[^」]*」/g, '').replace(/'[^']*'/g, '').replace(/"[^"]*"/g, '');

// 쓰지 않는 말(작성기준 8절): 우리 이름 · 마스코트 · AI 도구 · 실제 상표 · 실제 학교. 낱말 안의 겹침(토스트 · 애플파이)은 피해 고른 목록이다.
export const BANNED = Object.freeze([
  /SYNK|싱크(?!대)/i, /까몽|몽글|마린/, /ChatGPT|챗GPT|챗지피티|GPT|Claude|클로드|Gemini|제미나이|Copilot|코파일럿|Midjourney|미드저니/i,
  /스타벅스|삼성전자|카카오|네이버|쿠팡|배달의민족|이마트|롯데|현대백화점|GS25|세븐일레븐|맥도날드|버거킹|올리브영|다이소|유튜브|인스타그램|틱톡|넷플릭스|아이폰|갤럭시|구글|당근마켓/,
  /서울대|연세대|고려대|카이스트/,
]);
// TOPIK I(초급)에서 피할 무거운 소재.
export const HEAVY = /사망|장례|입원|수술|교통사고|화재|지진|전쟁|돌아가셨|숨졌|숨지|중환자|응급실/;
const PEOPLE = /(사람(?!\s*없)|남자|여자|아이|학생|손님|아저씨|아주머니|어린이|직원|선생님)(가|이|는|은|를|을|의|와|과|도|들|\s|,|\.|$)/;
const UNDERLINE = /⟦([^⟦⟧]+)⟧/g;
const BLANK = /\(\s{2,}\)/;

// 금지어 · 소재 검사가 훑는 글: 학습자가 읽는 칸만. 기록 칸(검수 · 출처 · 소리 · id · 파일 경로)은 뺀다 — origin 「synk-original」이 금지어에 걸렸다(12-04 쓰기 작성자 지적).
const META_KEYS = new Set(['review', 'reviewStatus', 'origin', 'audio', 'id', 'family', 'file']);
function stringsOf(value, out = []) {
  if (typeof value === 'string') out.push(value);
  else if (Array.isArray(value)) value.forEach(v => stringsOf(v, out));
  else if (value && typeof value === 'object') Object.entries(value).forEach(([k, v]) => { if (!META_KEYS.has(k)) stringsOf(v, out); });
  return out;
}
const otherNames = part => new Set(Object.entries(PARTS).filter(([p]) => p !== part).flatMap(([, v]) => v.names));
const partOf = row => Object.entries(PARTS).find(([, p]) => p.exam === row.exam && p.section === row.section && row.number >= p.from && row.number <= p.to)?.[0];

function checkChart(chart, bad, where) {
  if (!chart || typeof chart !== 'object') return bad(`${where} 그래프가 없다`);
  if (!['bar', 'line', 'pie'].includes(chart.type)) bad(`${where}.type은 bar · line · pie`);
  if (!text(chart.title) || !HANGUL.test(chart.title)) bad(`${where}.title`);
  if (!text(chart.unit)) bad(`${where}.unit`);
  if (!text(chart.source) || !/가상/.test(chart.source)) bad(`${where}.source에 「(가상 자료)」`);
  if (!Array.isArray(chart.categories) || chart.categories.length < 2 || !chart.categories.every(text)) bad(`${where}.categories`);
  const series = chart.series;
  if (!Array.isArray(series) || !series.length || series.length > (chart.type === 'line' ? 2 : 1)) bad(`${where}.series 수(막대 · 원 하나, 선 둘까지)`);
  else for (const s of series) {
    if (!Array.isArray(s.values) || s.values.length !== (chart.categories || []).length || !s.values.every(v => Number.isFinite(v) && v >= 0)) bad(`${where}.series 값 수 · 꼴`);
    if (series.length > 1 && !text(s.name)) bad(`${where}.series 이름`);
  }
  if (chart.type === 'pie' && Array.isArray(series?.[0]?.values)) {
    const sum = series[0].values.reduce((a, b) => a + b, 0);
    if (chart.unit === '%' && Math.abs(sum - 100) > 0.5) bad(`${where} 원 그래프 합이 100이 아니다(${sum})`);
  }
}

export function checkChoiceItem(item, bad, { part = null } = {}) {
  const row = ROWS.get(item.id);
  if (!row) return bad('청사진에 없는 id');
  for (const key of Object.keys(item)) if (!CHOICE_FIELDS.includes(key)) bad(`모르는 칸 ${key}`);
  for (const key of ['exam', 'section', 'number', 'officialType', 'skillId', 'difficulty', 'targetGrade', 'points']) {
    if (item[key] !== row[key]) bad(`${key} ${JSON.stringify(item[key])} ≠ 청사진 ${JSON.stringify(row[key])}`);
  }
  if (JSON.stringify(item.set ?? null) !== JSON.stringify(row.set)) bad(`set ≠ 청사진 ${JSON.stringify(row.set)}`);
  if ((item.kind ?? null) !== row.kind) bad(`kind ${item.kind ?? null} ≠ 청사진 ${row.kind}`);
  if (item.answer !== row.answer) bad(`answer ${item.answer} ≠ 청사진 정답 자리 ${row.answer}`);
  if (!Number.isInteger(item.rev) || item.rev < 1) bad('rev는 1 이상');
  if (!text(item.family)) bad('family');
  if (item.format !== 'pbt') bad('format은 pbt');
  if (item.responseFormat !== 'single-choice') bad('responseFormat');
  if (item.origin !== 'synk-original') bad('origin');
  if (!REVIEW_STATUSES.includes(item.reviewStatus)) bad('reviewStatus');
  if (!Array.isArray(item.review)) bad('review는 목록');
  const type = typeById.get(item.officialType);
  if (!text(item.question) || !HANGUL.test(item.question) || !/(십시오|니까)[.?]$/.test(item.question.trim())) bad('question(시험 말투 「-십시오.」)');
  const choices = item.choices;
  if (!Array.isArray(choices) || choices.length !== 4 || !choices.every(text)) bad('choices는 글 넷');
  else {
    if (new Set(choices.map(c => c.trim())).size !== 4) bad('보기가 겹친다');
    if (choices.some(c => /^\s*([①②③④]|[1-4][.)])/.test(c))) bad('보기 앞에 번호를 쓰지 않는다');
    const lengths = choices.map(c => [...c.trim()].length), min = Math.min(...lengths), max = Math.max(...lengths);
    if (min >= 8 && max / min > 2.2) bad(`보기 길이가 고르지 않다(${lengths.join(' · ')})`);
    const sentences = c => (c.match(/[.?!](\s|$)/g) || []).length;
    if (sentences(choices[item.answer] || '') >= 2 && choices.filter((c, i) => i !== item.answer).every(c => sentences(c) < 2)) bad('정답만 두 문장이다');
  }
  const traps = item.traps;
  if (!Array.isArray(traps) || traps.length !== 4) bad('traps는 넷');
  else traps.forEach((t, i) => {
    if (i === item.answer ? t !== null : !TRAPS.includes(t)) bad(`traps[${i}] ${JSON.stringify(t)}(정답 자리는 null, 오답은 ${TRAPS.join(' · ')})`);
  });
  const ex = item.explanation;
  if (!ex || typeof ex !== 'object' || Object.keys(ex).some(k => !['ko', 'en', 'mn'].includes(k))) bad('explanation은 ko · en · mn');
  else {
    if (!text(ex.ko) || !HANGUL.test(ex.ko)) bad('explanation.ko');
    else {
      if (!/「[^」]+」/.test(ex.ko)) bad('explanation.ko에 근거 인용 「…」이 없다');
      if (!/요[.!]?\s*$/.test(ex.ko.trim())) bad('explanation.ko는 해요체');
    }
    if (!text(ex.en) || !LATIN.test(ex.en) || HANGUL.test(outsideQuotes(ex.en))) bad('explanation.en(라틴, 한국어는 「」 안에만)');
    if (!text(ex.mn) || !CYRILLIC.test(ex.mn) || HANGUL.test(outsideQuotes(ex.mn)) || /[A-Za-z]{3,}/.test(outsideQuotes(ex.mn))) bad('explanation.mn(키릴, 한국어는 「」 안에만)');
  }
  if (!Array.isArray(item.choiceNotes) || item.choiceNotes.length !== 4 || !item.choiceNotes.every(n => text(n) && HANGUL.test(n))) bad('choiceNotes는 한국어 넷');
  const i18n = item.choiceNotesI18n;
  {
    // 보기 풀이 번역은 두 시험 모두 넣는다(처음 요구 「한국어·영어·몽골어 해설과 보기별 오답 근거를 모두 채운다」, 12-04 화면 검수 C8).
    if (!i18n || typeof i18n !== 'object' || Object.keys(i18n).some(k => !['en', 'mn'].includes(k))) bad('choiceNotesI18n은 en · mn');
    else {
      if (!Array.isArray(i18n.en) || i18n.en.length !== 4 || !i18n.en.every(n => text(n) && LATIN.test(n) && !HANGUL.test(outsideQuotes(n)))) bad('choiceNotesI18n.en 넷(라틴)');
      if (!Array.isArray(i18n.mn) || i18n.mn.length !== 4 || !i18n.mn.every(n => text(n) && CYRILLIC.test(n) && !HANGUL.test(outsideQuotes(n)))) bad('choiceNotesI18n.mn 넷(키릴)');
    }
  }
  // 글과 대본
  if (item.section === 'reading') {
    if (!text(item.passage)) bad('읽기 문항에 passage가 없다');
    if (item.script != null) bad('읽기 문항에 script가 있다');
    if (item.audio != null) bad('읽기 문항에 audio가 있다');
  } else {
    if (item.passage != null) bad('듣기 문항에 passage가 있다');
    const script = item.script;
    if (!Array.isArray(script) || !script.length) bad('듣기 문항에 script가 없다');
    else {
      for (const line of script) {
        if (!line || !['남자', '여자'].includes(line.speaker) || !text(line.text) || Object.keys(line).some(k => !['speaker', 'text'].includes(k))) { bad('script 줄 꼴'); continue; }
        if (/[0-9]/.test(line.text)) bad(`대본에 숫자: 「${line.text.slice(0, 30)}」 — 읽는 대로 한글로`);
        if (/[/~%·×()[\]{}<>+=*#@&]/.test(line.text)) bad(`대본에 기호 · 괄호: 「${line.text.slice(0, 30)}」`);
        if (LATIN.test(line.text)) bad(`대본에 영문: 「${line.text.slice(0, 30)}」`);
        const enders = (line.text.match(/[.?!]/g) || []).length;
        if (enders > 3) bad(`대본 한 줄이 길다(문장 ${enders}): 「${line.text.slice(0, 30)}」`);
      }
      const speakers = new Set(script.map(l => l.speaker));
      if (speakers.size === 2) for (let i = 1; i < script.length; i++) if (script[i].speaker === script[i - 1].speaker) bad(`${i + 1}번째 줄: 같은 사람이 이어 말하면 한 줄로 합친다`);
      if (type?.speakers && speakers.size > type.speakers) bad(`${type.id}은 말하는 사람 ${type.speakers}명 자리다`);
      const first = row.set ? Number(row.set.id.slice(-2)) : row.number;
      const length = script.reduce((n, l) => n + [...String(l.text)].length, 0), cap = scriptCap(row.exam, first);
      if (length > cap) bad(`대본 ${length}자 > 상한 ${cap}자`);
    }
    const audio = item.audio, file = `audio/${row.set ? row.set.id : row.id}.mp3`;
    if (!audio || audio.file !== file || audio.plays !== row.plays || !['pending', 'ready'].includes(audio.status)) bad(`audio는 { file: "${file}", plays: ${row.plays}, status: "pending" }`);
    else {
      for (const key of Object.keys(audio)) if (!AUDIO_FIELDS.includes(key)) bad(`audio에 모르는 칸 ${key}`);
      if (audio.status === 'ready' && !/^[a-f0-9]{64}$/.test(audio.sha256)) bad('구운 소리(status ready)에는 파일의 지문 audio.sha256이 있어야 한다');
    }
  }
  // 밑줄 표식: 밑줄을 묻는 번호가 든 세트(또는 그 번호)의 지문에만 한 번.
  const setRows = row.set ? [...ROWS.values()].filter(r => r.set?.id === row.set.id) : [row];
  const wantsUnderline = setRows.some(r => r.kind === 'underline');
  const raw = String(item.passage || ''), opens = (raw.match(/⟦/g) || []).length, closes = (raw.match(/⟧/g) || []).length, pairs = [...raw.matchAll(UNDERLINE)].length;
  if (opens !== closes || opens !== pairs) bad('밑줄 표식 ⟦ ⟧의 짝이 맞지 않는다');
  if (wantsUnderline ? pairs !== 1 : opens !== 0) bad(wantsUnderline ? '밑줄 ⟦…⟧이 지문에 한 번 있어야 한다' : '밑줄 표식은 밑줄 자리에만');
  // 자리별 꼴
  const passage = String(item.passage || '');
  if (/빈칸|\(\s{2,}\)에/.test(item.question || '') && !BLANK.test(passage)) bad('빈칸 문항인데 지문에 (    )가 없다');
  if (item.kind === 'order') {
    if (!/^\(가\)[^\n]+\n\(나\)[^\n]+\n\(다\)[^\n]+\n\(라\)[^\n]+$/.test(passage.trim())) bad('순서 배열 지문은 (가)~(라) 네 줄');
    const seq = /^\((가|나|다|라)\)-\((가|나|다|라)\)-\((가|나|다|라)\)-\((가|나|다|라)\)$/;
    if (!Array.isArray(choices) || !choices.every(c => seq.test(c.trim()) && new Set(c.match(/[가나다라]/g)).size === 4)) bad('순서 보기는 (나)-(가)-(라)-(다) 꼴');
  }
  if (item.kind === 'insert') {
    if (!/^\[넣을 문장\] .+\n\n/.test(passage)) bad('문장 넣기 지문 첫 줄은 「[넣을 문장] …」, 그다음 빈 줄');
    for (const mark of ['(㉠)', '(㉡)', '(㉢)', '(㉣)']) if (passage.split(mark).length !== 2) bad(`문장 넣기 지문에 ${mark}가 한 번`);
    if (JSON.stringify(choices) !== JSON.stringify(['㉠', '㉡', '㉢', '㉣'])) bad('문장 넣기 보기는 ㉠ ㉡ ㉢ ㉣');
  }
  if (item.kind === 'email' && !/^받는 사람: .+\n제목: .+\n\n/.test(passage)) bad('메일 지문은 「받는 사람: …」 「제목: …」 다음 빈 줄');
  if (item.kind === 'headline' && (/\n/.test(passage.trim()) || [...passage.trim()].length > 45)) bad('기사 제목은 한 줄 45자 안');
  if (item.kind === 'notice' && ['TI-R-40', 'TII-R-09'].includes(item.officialType) && !/^〈[^〉]+〉/.test(passage.trim())) bad('안내문은 「〈제목〉」으로 시작');
  if (item.kind === 'picture') {
    const pics = item.media?.choicePictures;
    if (!Array.isArray(pics) || pics.length !== 4) bad('그림 문항은 media.choicePictures 넷');
    else pics.forEach((p, i) => {
      if (!text(p?.scene) || !HANGUL.test(p.scene)) bad(`choicePictures[${i}].scene`);
      else if (PEOPLE.test(p.scene)) bad(`choicePictures[${i}]: 사람을 그리지 않는다(물건 · 자리만)`);
      if (!p?.alt || !HANGUL.test(p.alt.ko || '') || !LATIN.test(p.alt.en || '') || !CYRILLIC.test(p.alt.mn || '')) bad(`choicePictures[${i}].alt는 ko · en · mn`);
    });
  } else if (item.kind === 'chart') {
    if (item.section === 'listening') {
      const charts = item.media?.choiceCharts;
      if (!Array.isArray(charts) || charts.length !== 4) bad('그래프 보기는 media.choiceCharts 넷');
      else charts.forEach((c, i) => checkChart(c, bad, `choiceCharts[${i}]`));
    } else checkChart(item.media?.chart, bad, 'media.chart');
  } else if (item.media !== undefined && item.media !== null) bad('media는 그림 · 그래프 자리에만');
  // 쓰지 않는 말 · 다른 묶음 이름
  const all = stringsOf(item);
  for (const re of BANNED) { const hit = all.find(s => re.test(s)); if (hit) bad(`쓰지 않는 말 ${re}: 「${hit.match(re)[0]}」`); }
  if (item.exam === 'topik-i') { const hit = all.find(s => HEAVY.test(s)); if (hit) bad(`초급에서 피할 소재: 「${hit.match(HEAVY)[0]}」`); }
  const names = otherNames(part || partOf(row)), content = stringsOf([item.passage, item.script, item.choices]).join(' ');
  for (const name of names) if (name.length >= 2 && new RegExp(`(^|[^가-힣])${name}(씨|가|는|이|와|에게|의|를|도|한테|\\s|$)`).test(content)) bad(`다른 묶음의 이름 「${name}」`);
}

/** 51 · 52의 지문: 문단의 목록이고, 문단은 글과 빈칸 표식 조각으로 이룬다. 빈칸마다 앞에 답을 미루어 볼 글이 있어야 한다. */
function checkBlankPassage(passage, bad) {
  const parts = Array.isArray(passage) && passage.every(Array.isArray) ? passage.flat() : [], isBlank = part => part !== null && typeof part === 'object' && Object.keys(part).join() === 'blank';
  if (!parts.length || !parts.every(part => text(part) || isBlank(part))) return bad('passage는 문단의 목록이고, 문단은 글과 { blank: "a" } 조각의 목록이다');
  if (JSON.stringify(parts.filter(isBlank).map(part => part.blank)) !== '["a","b"]') return bad('passage에 { blank: "a" } · { blank: "b" }가 차례로 한 번씩');
  let hangul = 0;
  for (const part of parts) {
    if (text(part)) hangul += part.match(/[가-힣]/g)?.length ?? 0;
    else { if (hangul < 10) bad(`빈칸 ${part.blank} 앞에 답을 미루어 볼 글이 없다`); hangul = 0; }
  }
}
/** 53의 자료: 그래프나 표가 하나는 있고, 화면이 그리는 칸이 다 차 있어야 한다. */
function checkData(data, bad) {
  const { source, charts = [], tables = [], lists } = data ?? {};
  if (!text(source) || !/가상/.test(source) || ![charts, tables, lists].every(Array.isArray)) return bad('data(source에 「가상」, charts 또는 tables, lists)');
  if (!charts.length && !tables.length) bad('data에 그래프(charts)나 표(tables)가 하나는 있어야 한다');
  charts.forEach((chart, i) => checkChart(chart, bad, `data.charts[${i}]`));
  tables.forEach((table, i) => {
    const { caption, columns, rows } = table ?? {}, filled = cell => text(cell) || Number.isFinite(cell);
    // 표의 왼쪽 위 칸(첫 세로줄 이름)은 비워 둘 수 있다.
    if (!text(caption) || !Array.isArray(columns) || columns.length < 2 || !columns.slice(1).every(text) || !Array.isArray(rows) || !rows.length
      || !rows.every(row => Array.isArray(row) && row.length === columns.length && row.every(filled))) bad(`data.tables[${i}]는 { caption, columns, rows }이고 줄마다 칸 수가 columns와 같다`);
  });
  lists.forEach((list, i) => { if (!text(list?.caption) || !Array.isArray(list.items) || !list.items.length || !list.items.every(text)) bad(`data.lists[${i}]는 { caption, items }`); });
}

// 자료 수치는 앞뒤 숫자 경계까지 맞아야 찾은 것으로 본다(「12명」이 「112명」, 「12.5명」, 「0.12명」, 「.12명」 안에서 찾아지지 않게).
// 띄어쓰기 앞(또는 글 끝)의 마침표는 문장 끝이고 숫자에 바로 붙은 마침표는 소수점이다. 그래서 문장 끝을 먼저 갈라 둔 뒤 띄어쓰기와 쉼표를 빼고,
// 수 바로 앞에 숫자나 소수점이 있으면 다른 수로 본다. text는 모범 답 글 그대로다.
export function hasFigure(text, figure) {
  const want = String(figure).replace(/[\s,]/g, '');
  if (!want) return false;
  const flat = String(text).replace(/[.](?=\s|$)/g, '\u0001').replace(/[\s,]/g, '');
  const body = want.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const head = /^\d/.test(want) ? '(?<![\\d.])' : '', tail = /\d$/.test(want) ? '(?![.]?\\d)' : '';
  return new RegExp(`${head}${body}${tail}`, 'u').test(flat);
}
const LEVELS = 4;
export function checkWritingItem(item, bad) {
  const row = ROWS.get(item.id);
  if (!row) return bad('청사진에 없는 id');
  // section은 합치기가 시험지에 채우는 칸이라 'writing'일 때만 받는다.
  for (const key of Object.keys(item)) if (!WRITING_FIELDS.includes(key) && !(key === 'section' && item.section === 'writing')) bad(`모르는 칸 ${key}`);
  for (const key of ['exam', 'number', 'officialType', 'skillId', 'difficulty', 'targetGrade', 'points']) if (item[key] !== row[key]) bad(`${key} ≠ 청사진 ${JSON.stringify(row[key])}`);
  if (item.type !== row.number) bad(`type은 ${row.number}`);
  if (item.domain !== 'writing') bad('domain은 writing');
  if (!Number.isInteger(item.rev) || item.rev < 1) bad('rev');
  if (item.origin !== 'synk-original') bad('origin');
  if (!REVIEW_STATUSES.includes(item.reviewStatus) || !Array.isArray(item.review)) bad('reviewStatus · review');
  if (!text(item.label) || !text(item.instruction) || !/십시오\.$/.test(item.instruction.trim())) bad('label · instruction(「-십시오.」)');
  const ex = item.explanation;
  if (!ex || !HANGUL.test(ex.ko || '') || !LATIN.test(ex.en || '') || !CYRILLIC.test(ex.mn || '')) bad('explanation은 ko · en · mn');
  const all = stringsOf(item);
  for (const re of BANNED) { const hit = all.find(s => re.test(s)); if (hit) bad(`쓰지 않는 말 ${re}: 「${hit.match(re)[0]}」`); }
  const type = item.type;
  if (type === 51 || type === 52) {
    if (item.style !== (type === 51 ? 'formal' : 'plain')) bad(`style은 ${type === 51 ? 'formal' : 'plain'}`);
    checkBlankPassage(item.passage, bad);
    if (!Array.isArray(item.blanks) || item.blanks.length !== 2) bad('blanks 둘');
    else item.blanks.forEach((b, i) => {
      if (b.id !== ['a', 'b'][i] || b.mark !== ['㉠', '㉡'][i] || !text(b.model) || !text(b.accept)) bad(`blanks[${i}] 꼴(id · mark · model · accept)`);
      else {
        const ending = endingOf(b.model);
        if (type === 51 && ['polite', 'plain', 'noun'].includes(ending)) bad(`51 모범 답은 「-습니다」 문체: 「${b.model}」`);
        if (type === 52 && ['formal', 'polite'].includes(ending)) bad(`52 모범 답은 「-ㄴ다」 글말: 「${b.model}」`);
        if (sentencesOf(b.model).length > 1) bad(`빈칸 모범 답은 한 문장: 「${b.model}」`);
      }
    });
    for (const key of ['min', 'max', 'data', 'facts', 'prompt', 'questions', 'model', 'rubric']) if (item[key] !== undefined) bad(`51 · 52에는 ${key}를 두지 않는다`);
    if (!text(item.watch)) bad('watch');
    return;
  }
  const [min, max] = type === 53 ? [200, 300] : [600, 700];
  if (item.min !== min || item.max !== max) bad(`min · max는 ${min} · ${max}`);
  if (item.style !== 'plain') bad('style은 plain');
  if (!text(item.model)) return bad('model');
  const length = writingLength(item.model), cells = cellsOf(item.model);
  if (item.modelLength !== length) bad(`modelLength ${item.modelLength} ≠ 센 값 ${length}`);
  if (item.modelCells !== cells) bad(`modelCells ${item.modelCells} ≠ 센 값 ${cells}`);
  if (length < min || length > max) bad(`모범 답 글자 수 ${length}가 ${min}~${max} 밖`);
  if (cells < min || cells > max) bad(`모범 답 원고지 칸 ${cells}가 ${min}~${max} 밖`);
  const off = sentencesOf(item.model).filter(s => ['formal', 'polite'].includes(endingOf(s.text)));
  if (off.length) bad(`모범 답에 「-습니다/-요」 종결: 「${off[0].text.slice(-12)}」`);
  const firstLine = item.model.split('\n')[0].trim();
  if (firstLine.length < 30 && !/[.?!]$/.test(firstLine)) bad('모범 답 첫 줄이 제목처럼 보인다');
  if (!Array.isArray(item.points_to_cover) || !item.points_to_cover.length || !text(item.watch)) bad('points_to_cover · watch');
  const want = type === 53 ? [7, 7, 16] : [12, 12, 26], areas = ['내용 및 과제 수행', '글의 전개 구조', '언어 사용'];
  if (!Array.isArray(item.rubric) || item.rubric.length !== 3) bad('rubric 셋');
  else item.rubric.forEach((r, i) => {
    if (r.area !== areas[i] || r.points !== want[i] || !Array.isArray(r.levels) || r.levels.length !== LEVELS || !r.levels.every(l => text(l) && HANGUL.test(l))) bad(`rubric[${i}]는 { area: "${areas[i]}", points: ${want[i]}, levels: 넷 }`);
  });
  if (type === 53) {
    checkData(item.data, bad);
    if (!Array.isArray(item.facts) || !item.facts.length) bad('facts');
    else {
      for (const f of item.facts) if (!text(f.label) || !Array.isArray(f.any) || !f.any.some(p => hasFigure(item.model, p))) bad(`모범 답에 자료 수치가 없다: ${f.label}`);
    }
    if (!text(item.check)) bad('check(계산 확인)');
    for (const key of ['prompt', 'questions', 'blanks']) if (item[key] !== undefined) bad(`53에는 ${key}를 두지 않는다`);
  } else {
    if (!text(item.prompt) || !Array.isArray(item.questions) || item.questions.length < 2 || item.questions.length > 3 || !item.questions.every(text)) bad('prompt · questions(둘이나 셋)');
    for (const key of ['data', 'facts', 'blanks']) if (item[key] !== undefined) bad(`54에는 ${key}를 두지 않는다`);
  }
}

export function checkItem(item, { part = null } = {}) {
  const problems = [], bad = message => problems.push(`${item?.id || '?'}: ${message}`);
  if (!item || typeof item !== 'object') { bad('문항이 객체가 아니다'); return problems; }
  // 꼴이 크게 어긋나 검사하다 멈춰도, 먼저 찾은 문제와 뒤 문항의 검사는 남긴다.
  try {
    if (item.domain === 'writing' || ROWS.get(item.id)?.section === 'writing') checkWritingItem(item, bad);
    else checkChoiceItem(item, bad, { part });
  } catch (error) { bad(`꼴이 어긋나 검사를 마치지 못했다(${error.message})`); }
  return problems;
}

// 같은 세트의 지문 · 대본 · 소리가 글자 하나 다르지 않은가.
export function checkSets(items) {
  const problems = [], sets = new Map();
  for (const item of items) if (item?.set) { if (!sets.has(item.set.id)) sets.set(item.set.id, []); sets.get(item.set.id).push(item); }
  for (const [id, members] of sets) {
    const same = key => new Set(members.map(m => JSON.stringify(m[key] ?? null))).size === 1;
    if (!same('passage') || !same('script')) problems.push(`set ${id}: 세트끼리 지문 · 대본이 다르다`);
    if (!same('audio')) problems.push(`set ${id}: 세트끼리 audio가 다르다`);
    const orders = members.map(m => m.set.order).sort((a, b) => a - b);
    if (orders.some((o, i) => o !== i + 1)) problems.push(`set ${id}: order가 1부터 이어지지 않는다`);
  }
  return problems;
}

export function checkPart(data, name = '') {
  const problems = [];
  if (!data || data.schema !== 'topik-mock-part-1' || !PARTS[data.part] || !text(data.author) || !Array.isArray(data.items)) return [`${name}: 묶음 꼴({ schema: "topik-mock-part-1", part, author, items })`];
  const want = Object.values(BLUEPRINT).flat().filter(r => r.exam === PARTS[data.part].exam && r.section === PARTS[data.part].section && r.number >= PARTS[data.part].from && r.number <= PARTS[data.part].to).map(r => r.id);
  const got = data.items.map(i => i?.id);
  for (const id of want) if (!got.includes(id)) problems.push(`${name}: ${id}가 없다`);
  for (const id of got) if (!want.includes(id)) problems.push(`${name}: ${id}는 이 묶음 범위 밖`);
  if (new Set(got).size !== got.length) problems.push(`${name}: id가 겹친다`);
  for (const item of data.items) problems.push(...checkItem(item, { part: data.part }));
  problems.push(...checkSets(data.items));
  return problems;
}

async function main(argv) {
  if (argv[0] === '--세기') {
    const value = argv.slice(1).join(' ');
    console.log(`글자 수 ${writingLength(value)} · 원고지 칸 ${cellsOf(value)}`);
    return 0;
  }
  let total = 0;
  for (const { name, data } of argv.length ? argv.map(file => ({ name: path.basename(file), data: readJson(file) })) : readParts()) {
    const problems = checkPart(data, name);
    total += problems.length;
    console.log(`${name}: 문제 ${problems.length}`);
    for (const p of problems) console.log(`  - ${p}`);
  }
  return total ? 1 : 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then(code => { process.exitCode = code; }, error => { console.error(error.stack || error.message); process.exitCode = 2; });
}
