// 현지어 대조 묶음 만들기(설계 8절 「현지어」). 화면 글 · 그림 대체 글 · 해설 · 보기 풀이를 화면에서 읽는 차례대로 묶어
// 몽골어는 tools/몽골어대조.js --구독에(몽골어 600자 안쪽 묶음, 현장 노트 AI_CLI 「650자」), 영어는 tools/현지어대조.js에 넣을 파일을 쓴다.
//   node experiences/topik-mock/tools/현지어묶음.mjs --밖 <새 폴더> [--무엇 화면,그림,해설,풀이] [--문항 <id…>]
// 아직 없는 폴더에만 쓴다. 지난 묶음의 대조 결과(<묶음>.out.txt)가 새 글 옆에 남지 않는다.
// 파일 꼴 = 한국어 원문 블록 / 단독 줄 --- / 번역 블록. 줄마다 같은 번호(「12. 글」)를 달아 짝을 맞춘다.
// 영어 파일에는 [구역] 머리를 둔다(현지어대조.js의 구역 이름). 몽골어 묶음에는 머리를 두지 않는다(문법 채점에 한국어가 섞이지 않게).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { COPY, t } from '../src/copy.mjs';
import { EXAMS } from '../blueprint.mjs';
import { examItems, readParts } from './합치기.mjs';
import { writeJson } from './잠금.mjs';

const MN_LIMIT = 600; // 번호와 줄바꿈까지 센 글자 수. 한 줄이 더 길면 그 줄만 한 묶음이 된다.

// 화면 글의 {자리}에 넣을 보기 값(언어마다 그 말로).
const SAMPLE = {
  ko: { n: 3, c: 2, a: 4, b: 1, m: 12, min: 200, max: 300, exam: 'TOPIK I', mark: '②', who: '여자' },
  en: { n: 3, c: 2, a: 4, b: 1, m: 12, min: 200, max: 300, exam: 'TOPIK I', mark: '②', who: 'the woman' },
  mn: { n: 3, c: 2, a: 4, b: 1, m: 12, min: 200, max: 300, exam: 'TOPIK I', mark: '②', who: 'эмэгтэй' },
};
const AREA = { app: '앱', lang: '언어', entry: '시작 화면', mode: '방식', scope: '범위', section: '영역', guide: '실전 안내', ready: '듣기 준비', room: '시험지', listen: '듣기 방송',
  writing: '쓰기', confirm: '제출 확인', closed: '영역 끝', break: '쉬는 시간', result: '결과', self: '쓰기 스스로 매기기', practice: '연습', notice: '알림', skill: '능력 이름', trap: '놓친 정보 이름' };

// 화면에서 숫자 바로 뒤에 붙어 나오는 글(「498 칸 썼어요.」)은 숫자를 앞에 붙여 묶는다. 홀로 두면 검사가 조각 문장으로 읽는다.
const AFTER_NUMBER = new Set(['writing.cells']);
function screenRows() {
  const text = (lang, key) => `${AFTER_NUMBER.has(key) ? `${SAMPLE[lang].m * 40} ` : ''}${t(lang, key, SAMPLE[lang])}`;
  return Object.keys(COPY).map(key => ({ area: AREA[key.split('.')[0]] || key.split('.')[0], key,
    ko: text('ko', key), en: text('en', key), mn: text('mn', key) }));
}
/** 묶음(data/parts)의 문항을 시험지 차례(시험, 영역, 번호)로. ids를 주면 그 문항만, 없는 id가 섞였으면 멈춘다. */
export function paperItems(parts = readParts(), ids = null) {
  const items = Object.keys(EXAMS).flatMap(exam => examItems(exam, parts).items);
  const unknown = (ids || []).filter(id => !items.some(item => item.id === id));
  if (unknown.length) throw new Error(`없는 문항: ${unknown.join(' ')}`);
  return ids ? items.filter(item => ids.includes(item.id)) : items;
}
const pictureRows = items => items.filter(item => item.media?.choicePictures)
  .flatMap(item => item.media.choicePictures.map((pic, k) => ({ area: `그림 ${item.id}`, key: `${item.id}#${k + 1}`, ...pic.alt })));
const explanationRows = items => items.map(item => ({ area: `해설 ${item.exam === 'topik-i' ? 'I' : 'II'}`, key: item.id, ...item.explanation }));
// 보기 풀이는 두 시험의 고르기 문항 모두 세 언어가 있어야 한다. 빠진 번역은 빈 글로 남겨 아래 검사가 잡는다.
const noteRows = items => items.filter(item => Array.isArray(item.choices)).flatMap(item => {
  if (!Array.isArray(item.choiceNotes) || item.choiceNotes.length !== item.choices.length) throw new Error(`보기 풀이가 보기 수만큼 없다: ${item.id}`);
  return item.choiceNotes.map((ko, k) => (
  { area: `보기 풀이 ${item.id}`, key: `${item.id}#${k + 1}`, ko, en: item.choiceNotesI18n?.en?.[k], mn: item.choiceNotesI18n?.mn?.[k] }));
});

const one = text => String(text).replace(/\s*\n\s*/g, ' ').trim();
function englishFile(rows) {
  const ko = [], en = [];
  let area = null;
  rows.forEach((row, i) => {
    if (row.area !== area) { area = row.area; ko.push(`[${area}]`); en.push(`[${area}]`); }
    ko.push(`${i + 1}. ${one(row.ko)}`); en.push(`${i + 1}. ${one(row.en)}`);
  });
  return `${ko.join('\n')}\n---\n${en.join('\n')}\n`;
}
function mongolianChunks(rows) {
  const chunks = [];
  let cur = [], size = 0;
  rows.forEach((row, i) => {
    const line = { key: row.key, ko: `${i + 1}. ${one(row.ko)}\n`, mn: `${i + 1}. ${one(row.mn)}\n` };
    if (cur.length && size + line.mn.length > MN_LIMIT) { chunks.push(cur); cur = []; size = 0; }
    cur.push(line); size += line.mn.length;
  });
  if (cur.length) chunks.push(cur);
  return chunks.map(lines => ({ keys: lines.map(line => line.key), text: `${lines.map(line => line.ko).join('')}---\n${lines.map(line => line.mn).join('')}` }));
}

const SOURCES = { 화면: () => screenRows(), 그림: pictureRows, 해설: explanationRows, 풀이: noteRows };
/** 무엇마다 영어 파일 하나와 몽골어 묶음들을 짓는다(파일은 아직 쓰지 않는다). */
export function bundle(what, items) {
  const files = new Map(), index = [], lines = [];
  for (const kind of what) {
    if (!Object.hasOwn(SOURCES, kind)) throw new Error(`모르는 --무엇 ${kind}(${Object.keys(SOURCES).join(' · ')})`);
    const rows = SOURCES[kind](items);
    if (!rows.length) { lines.push(`${kind}: 해당하는 문항이 없다`); continue; }
    for (const row of rows) for (const lang of ['ko', 'en', 'mn']) if (!String(row[lang] || '').trim()) throw new Error(`${kind} ${row.key}: ${lang} 글이 비었다`);
    files.set(`en-${kind}.txt`, englishFile(rows));
    const chunks = mongolianChunks(rows);
    chunks.forEach((chunk, k) => {
      const name = `mn-${kind}-${String(k + 1).padStart(2, '0')}.txt`;
      files.set(name, chunk.text);
      index.push({ file: name, keys: chunk.keys });
    });
    lines.push(`${kind}: ${rows.length}줄 · 영어 파일 1 · 몽골어 묶음 ${chunks.length}`);
  }
  return { files, index, lines };
}

function main(argv) {
  const values = flag => { const i = argv.indexOf(flag); if (i < 0) return null; const end = argv.findIndex((arg, k) => k > i && arg.startsWith('--')); return argv.slice(i + 1, end < 0 ? undefined : end); };
  const place = values('--밖')?.[0], what = values('--무엇')?.join(',').split(',').filter(Boolean) ?? Object.keys(SOURCES), ids = values('--문항');
  if (!place || !what.length || (ids && !ids.length)) throw new Error('--밖, --무엇, --문항 뒤에 값이 없다(--밖은 꼭 준다)');
  const made = bundle(what, ids || what.some(kind => kind !== '화면') ? paperItems(readParts(), ids) : []);
  const out = path.resolve(place);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.mkdirSync(out); // 이미 있는 폴더면 멈춘다
  for (const [name, text] of made.files) fs.writeFileSync(path.join(out, name), text);
  writeJson(path.join(out, 'mn-index.json'), made.index);
  for (const line of made.lines) console.log(line);
  console.log(out);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main(process.argv.slice(2));
