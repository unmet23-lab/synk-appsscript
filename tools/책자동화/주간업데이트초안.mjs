#!/usr/bin/env node
// 일요일 예약은 다음 날 월요일 발행분을 준비한다. 적용 --실행은 승인 후 사람이 따로 부른다.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { parseArgs } from 'node:util';
import shared from '../lib/공용작업본.js';
import tracks from '../lib/트랙파일.js';

export const root = fileURLToPath(new URL('../../', import.meta.url));
export const local = path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'synk');
export const kst = ms => new Date(ms + 9 * 3600000).toISOString().slice(0, 10);
export const json = value => JSON.stringify(value, null, 2) + '\n';
export const read = file => fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
export const readJson = file => JSON.parse(read(file));
export class InputError extends Error {}
export function check(condition, message) {
  if (!condition) throw new InputError(message);
}

// 두 CLI 공통. 아직 없는 하위 폴더도 가장 가까운 부모의 실제 위치로 검사한다.
export function privatePath(target, repo = root) {
  const absolute = path.resolve(target);
  const reject = '저장소 밖의 비공개 경로를 지정하세요.';
  let parent = absolute;
  while (!fs.lstatSync(parent, { throwIfNoEntry: false })) {
    check(parent !== path.dirname(parent), reject);
    parent = path.dirname(parent);
  }
  const physical = path.resolve(fs.realpathSync(parent), path.relative(parent, absolute));
  for (const location of [absolute, physical]) {
    const rel = path.relative(fs.realpathSync(repo), location);
    check(path.isAbsolute(rel) || rel === '..' || rel.startsWith('..' + path.sep), reject);
    for (let p = location; ; p = path.dirname(p)) {
      const git = path.join(p, '.git');
      check(!fs.statSync(git, { throwIfNoEntry: false })?.isFile() && !fs.existsSync(path.join(git, 'HEAD')), reject);
      if (p === path.dirname(p)) break;
    }
  }
  check(!fs.lstatSync(absolute, { throwIfNoEntry: false })?.isSymbolicLink(), reject);
  return absolute;
}

export function atomic(file, content, { exclusive = false, mode = 0o600 } = {}) {
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const temp = file + '.' + randomUUID() + '.tmp';
  try {
    fs.writeFileSync(temp, content, { flag: 'wx', mode, flush: true });
    if (exclusive) fs.linkSync(temp, file);
    else fs.renameSync(temp, file);
  } finally {
    fs.rmSync(temp, { force: true });
  }
}

export function options(args, strings, flags = []) {
  const spec = Object.fromEntries([...strings, ...flags, 'json'].map(k => [k, { type: strings.includes(k) ? 'string' : 'boolean' }]));
  const { values, tokens } = parseArgs({ args, options: spec, tokens: true });
  check(tokens.length === Object.keys(values).length && !strings.some(k => values[k] === '') &&
    !(values.미리보기 && values.실행), '옵션과 실행 방식을 확인하세요.');
  return values;
}

export async function cli(run) {
  const args = process.argv.slice(2);
  try {
    const result = await run(args);
    console.log(args.includes('--json') ? JSON.stringify(result) : json(result));
    if (result.errors?.length) process.exitCode = 1;
  } catch (e) {
    const error = e instanceof InputError ? e.message : '파일과 옵션 또는 실행 환경을 확인하세요.';
    console.error(args.includes('--json') ? JSON.stringify({ error }) : error);
    process.exitCode = 2;
  }
}

const day = (date, n) => new Date(Date.parse(date) + n * 86400000).toISOString().slice(0, 10);
export const validDate = d => typeof d === 'string' && /^\d{4}-\d\d-\d\d$/.test(d) && Number.isFinite(Date.parse(d)) && day(d, 0) === d;
const monday = d => validDate(d) && new Date(d).getUTCDay() === 1;
const languages = ['ko', 'en'];
const records = [...tracks.트랙들, 'docs/_ops/결정.md'];
const recordName = file => path.basename(file, '.md');
const sourceNames = [...records.map(recordName), '라디오소재', '도구인기', '도구감시'];

// 임의의 원문, 인명, 주소, 식별자를 내보내지 않는다. 같은 문장에서 확인한 공개 용어와 변화만 조합한다.
const tools = ['ChatGPT', 'GPT', 'Claude Code', 'Claude', 'Codex', 'Gemini', 'Copilot', 'NotebookLM', 'Cursor',
  'OpenAI', 'Anthropic', 'Google', 'GitHub', 'Git', 'Node.js', 'Python', 'PowerShell', 'Rust', 'Windows',
  'Hugging Face', 'Canva', 'Figma', 'Blender', 'Photoshop', 'Premiere', 'Veo', 'Suno', 'Grok', 'AI'];
const topics = ['CLI', 'API', 'PDF', 'JSON', '웹북', '작업 폴더', '프롬프트', '구독', '요금', '한도', '모델', '검색',
  '번역', '요약', '자막', '음성', '영상', '이미지', '코딩', '파일', '브라우저', '자동화', '빌드', '테스트', '백업',
  '업데이트', '예약', '작업 시간', '알림', '답장', '중복', '프로필', '로그인', '다운로드', '업로드', '아이콘',
  '오픈소스', '라이선스', '저장 공간', '첨부 파일', '맞춤법', '오디오', '화질', '해상도', '한글', '단축키'];
// 점검할 동작이 분명한 경우 원문에 동시에 나타난 조건을 한 문장으로 묶는다.
const checks = [
  [['예약', '요일', '시각'], '예약의 요일과 실행 시각을 대조한다.'],
  [['작업 폴더', '모델'], '실행할 작업 폴더와 모델 설정을 확인한다.'],
  [['구독', '한도'], '구독 한도에 닿았을 때 작업을 이어갈 수 있는지 점검한다.'],
  [['브라우저', '프로필'], '브라우저 프로필을 나누어 같은 작업을 시험한다.'],
  [['브라우저', '아이콘'], '브라우저 탭의 아이콘을 확인한다.'],
  [['파일', '업로드'], '파일을 올린 뒤 결과를 확인한다.'],
  [['저장', '복구'], '저장한 자료를 다시 열어 복구 여부를 확인한다.'],
  [['자막', '영상'], '영상과 자막을 함께 재생해 결과를 확인한다.'],
  [['검색', '결과'], '같은 검색어로 결과를 비교한다.'],
  [['번역', '원문'], '번역과 원문을 나란히 대조한다.'],
  [['중복', '실행'], '같은 작업을 두 번 실행해 중복 여부를 확인한다.'],
];
const changes = [
  [/복구|restored/i, '복구 기록'],
  [/고쳤|고침|수정|\bfix(?:ed|es)?\b/i, '수정 기록'],
  [/종료|중단|폐지|제거|deprecated|removed/i, '종료 또는 중단 안내'],
  [/제한|limits?/i, '사용 제한 안내'],
  [/출시|\breleased?\b|launched/i, '출시 소식'],
  [/추가|도입|\badded\b/i, '기능 추가 기록'],
  [/옮겼|이전했다|migrated/i, '이전 기록'],
  [/변경|개선|업데이트|바뀌|바꿨|교체|갱신|통합|update|change|improve/i, '변경 기록'],
  [/지원|supports?/i, '지원 범위 안내'],
  [/시험|검증|통과|검수|확인|대조|tested|verified/i, '동작 점검 기록'],
];
const labels = changes.map(([, label]) => label).concat('도구 비교 후보');
const vocabulary = new Set([...tools, ...topics]);
const termPatterns = [...vocabulary].map(term => [term, new RegExp('(?<![a-z0-9])' + term.replaceAll('.', '\\.') + '(?![a-z0-9])', 'i')]);

function summarize(raw, source) {
  const text = raw.replace(/\]\([^)]+\)|https?:\/\/\S+|\S*@\S+|(?:[a-z]:[\\/]|\/|\\\\)\S+/gi, ' ');
  if (/미검증|추측|루머|미확인|예정|계획|검토 중|보류|검증 실패|unverified|rumou?r|비공개|비밀번호|비밀값|api[_ -]?key|password|secret|token/i.test(text)) return;
  const label = source === '도구인기' ? labels.at(-1) : changes.find(([re]) => re.test(text))?.[1];
  if (!label) return;
  const terms = termPatterns.filter(([, re]) => re.test(text)).map(([term]) => term);
  if (!terms.length || (terms.length === 1 && (!tools.includes(terms[0]) || terms[0] === 'AI'))) return;
  const suggestion = checks.find(([words]) => words.every(word => text.includes(word)))?.[1];
  return { summary: [...terms.slice(0, 5), label].join(' / '), suggestion };
}

function recordDate(line, week) {
  const iso = line.match(/^(?:[-|#*\s]*)(\d{4}-\d\d-\d\d)/);
  if (iso) return iso[1];
  const short = line.match(/^[-*].{0,200}?\((\d{1,2})월 (\d{1,2})일/);
  if (short) {
    const date = week.slice(0, 4) + '-' + short[1].padStart(2, '0') + '-' + short[2].padStart(2, '0');
    return date >= week ? (Number(week.slice(0, 4)) - 1) + date.slice(4) : date;
  }
}

export function collect(week, { repo = root, watch } = {}) {
  const from = day(week, -7), to = day(week, -1);
  const items = new Map();
  function add(source, date, text, line) {
    if (!validDate(date) || date < from || date > to) return;
    const record = text.replace(/\(\d{1,2}월 \d{1,2}일[^)]*\)\*\*|「[^」]*」|`[^`]*`/g, ' ');
    for (const sentence of record.split(/(?<=[.!?])\s+/).slice(0, 4)) {
      const result = summarize(sentence, source);
      if (result) items.set([source, date, result.summary].join('|'), { source, date, line, ...result });
    }
  }
  for (const record of records) {
    const source = recordName(record), file = path.join(repo, record);
    if (!fs.existsSync(file)) continue;
    for (const [i, line] of read(file).split(/\r?\n/).entries()) {
      const date = recordDate(line, week);
      if (!date) continue;
      if (source === '결정' && line.startsWith('|')) {
        const [, , kind, decision] = line.split('|');
        if (kind?.trim() === '확정' && decision) add(source, date, decision, i + 1);
      } else add(source, date, line.split('남은 일')[0], i + 1);
    }
  }
  function scan(file, source, date) {
    const lines = read(file).split(/\r?\n/);
    for (const [i, line] of lines.entries()) {
      if (source === '도구인기' && /^## (떨어진|못 잰)/.test(line)) break;
      const stamped = recordDate(line, week);
      if (stamped && line.startsWith('#')) date = stamped;
      if (line.trim()) add(source, stamped || date, line, i + 1);
    }
  }
  const common = shared.공용작업본(repo);
  for (const source of ['라디오소재', '도구인기']) {
    const dir = path.join(common, '.tmp', source === '도구인기' ? '수요스캔' : source);
    if (!fs.existsSync(dir)) continue;
    for (const entry of fs.readdirSync(dir, { recursive: true, withFileTypes: true })) {
      if (!entry.isFile() || !(source === '도구인기' ? entry.name === '도구인기.md' : /\.(md|json)$/i.test(entry.name))) continue;
      const file = path.join(entry.parentPath, entry.name);
      const date = path.relative(dir, file).match(/\d{4}-\d\d-\d\d/)?.[0] || kst(fs.statSync(file).mtimeMs);
      if (date < from || date > to) continue;
      if (/\.json$/i.test(file)) {
        const data = readJson(file);
        for (const card of data.answer?.cards ?? data.cards ?? []) {
          if (card.verified !== false) add(source, date, [card.title, card.summary].join(' '));
        }
      } else scan(file, source, date);
    }
  }
  const file = watch || path.join(local, 'book-tool-watch/latest.md');
  if (watch || fs.existsSync(file)) scan(file, '도구감시', kst(fs.statSync(file).mtimeMs));
  const all = [...items.values()].sort((a, b) => b.date.localeCompare(a.date));
  return { week, from, to, items: all };
}

function sourceText(data, week) {
  check(data.week === week && Array.isArray(data.items), '원천 주차와 항목을 확인하세요.');
  return data.items.map(({ source, date, summary, suggestion, line }) => {
    const words = typeof summary === 'string' ? summary.split(' / ') : [];
    check(sourceNames.includes(source) && validDate(date) && date >= day(week, -7) && date < week &&
      words.length >= 2 && words.length <= 6 && labels.includes(words.pop()) && words.every(w => vocabulary.has(w)), '공개 가능한 원천 요약만 사용하세요.');
    check(suggestion === undefined || checks.some(([, text]) => text === suggestion), '원천의 점검 제안을 확인하세요.');
    const location = Number.isSafeInteger(line) && line > 0 ? ' ' + line + '행' : '';
    return `- ${date} [${source}${location}] ${summary}` + (suggestion ? ' → ' + suggestion : '');
  }).join('\n');
}

const shape = {
  week: 'YYYY-MM-DD', published: 'YYYY-MM-DD',
  verdict: { light: 'keep|watch|change', headline: '', body: '' },
  waste: { name: '', why: '', instead: '' },
  recipe: { title: '', when: '', prompt: '' },
  summary: ['', '', ''],
};

function keys(value, required, at) {
  check(value && typeof value === 'object' && !Array.isArray(value) &&
    Object.keys(value).length === required.length && required.every(key => Object.hasOwn(value, key)), at + ' 필수 항목 또는 알 수 없는 키를 확인하세요.');
}

const unsafeClaim = /무조건|반드시\s*(?:성공|절약|수익)|보장|세계\s*최초|업계\s*최고|절대적|완벽|누구나\s*(?:성공|가능)|검증된|입증|확실히|틀림없|항상\s*(?:정확|성공)|\b(?:guarantee\w*|always|never fails?|best ever|world.s first|proven|perfect|risk.free|everyone can|definitely|without fail)\b|\d[\d.,]*\s*(?:%|퍼센트|배(?:\s|나|로|$)|원|달러|percent|times faster)|[$€₩]\s*\d/iu;
const privateText = /@|(?:[a-z]:[\\/]|\\\\|\/(?:home|Users|tmp|root)\/)|\b(?:sk-|ghp_|SYNK-[A-Z0-9]{4}-|Bearer\s+)|(?:api[ _-]?key|token|secret|password|비밀번호)\s*[:=]|\d{2,3}[- ]?\d{3,4}[- ]?\d{4}/i;
const placeholder = /\b(TODO|TBD|FIXME|lorem|placeholder)\b|예시 ?글|자리 ?글|여기에 ?(적|쓰)|^\s*[-. …]+\s*$/i;
// 수집 단계에서 요금, 성능 수치, 출시 사실을 증명할 원문은 내보내지 않는다.
const unsupported = /(?:출시|공식\s*발표|무료화|유료화|지원\s*종료)(?:됐|했|되었|됩니다)|(?:가격|요금)이?\s*(?:올랐|내렸)|\d+\s*(?:분|시간)\s*(?:절약|단축)|\b(?:just launched|has released|is now free|officially announced|saves? \d+ (?:minutes|hours)|no longer supports?)\b/i;
function validateEntry(entry, week, lang, fresh) {
  const required = Object.keys(shape);
  if (entry?.revised !== undefined) required.push('revised');
  keys(entry, required, lang);
  check(monday(week) && entry.week === week, lang + ' week가 대상 월요일과 다릅니다.');
  check(validDate(entry.published) && entry.published >= week, lang + ' published 날짜를 확인하세요.');
  function checkText(value, key) {
    check(typeof value === 'string' && value.trim() && !placeholder.test(value), lang + ' ' + key + '에 실제 문장이 필요합니다.');
    if (fresh) {
      const normalized = value.normalize('NFKC').replace(/\p{Cf}/gu, '');
      check(/[\p{L}\p{N}]/u.test(normalized) && !unsafeClaim.test(normalized) && !unsupported.test(normalized) && !privateText.test(normalized),
        lang + ' ' + key + '에 빈 문구, 과장, 근거 없는 단정 또는 비공개 정보가 있습니다.');
    }
  }
  for (const field of ['verdict', 'waste', 'recipe']) {
    const fields = Object.keys(shape[field]);
    keys(entry[field], fields, lang + '.' + field);
    for (const key of fields) checkText(entry[field][key], field + '.' + key);
  }
  check(['keep', 'watch', 'change'].includes(entry.verdict.light), lang + ' verdict.light가 잘못됐습니다.');
  check(Array.isArray(entry.summary) && entry.summary.length === 3, lang + ' summary는 세 줄이어야 합니다.');
  for (const line of entry.summary) checkText(line, 'summary');
  if (entry.revised !== undefined) {
    keys(entry.revised, ['date', 'note'], lang + '.revised');
    check(validDate(entry.revised.date) && entry.revised.date >= entry.published, lang + ' revised 날짜를 확인하세요.');
    checkText(entry.revised.note, 'revised.note');
  }
}

export function validatePair(pair, week) {
  keys(pair, languages, '한영 초안');
  for (const lang of languages) validateEntry(pair[lang], week, lang, true);
  check(pair.ko.published === pair.en.published && pair.ko.verdict.light === pair.en.verdict.light, '한영 발행 날짜와 판결이 다릅니다.');
  check(/[가-힣]/.test(pair.ko.verdict.body) && /[a-z]/i.test(pair.en.verdict.body) &&
    pair.ko.verdict.body !== pair.en.verdict.body, '한국어와 영어 판결 본문을 확인하세요.');
}

function editions(repo) {
  return languages.map(lang => {
    const file = path.join(repo, 'experiences/synk-ai-manual/src/data', lang === 'ko' ? 'patchnotes.json' : 'patchnotes.en.json');
    const before = fs.readFileSync(file, 'utf8');
    const data = JSON.parse(before.replace(/^\uFEFF/, ''));
    keys(data, ['version', 'season', 'weeks'], lang);
    check(data.version === 1 && Array.isArray(data.weeks), '기존 패치노트 판과 주 목록을 확인하세요.');
    if (data.season !== null) {
      const s = data.season;
      keys(s, ['name', 'start', 'promised'], 'season');
      check(typeof s.name === 'string' && s.name.trim() && monday(s.start) && Number.isInteger(s.promised) && s.promised > 0, '시즌 정보를 확인하세요.');
    }
    let previous;
    for (const row of data.weeks) {
      validateEntry(row, row?.week, lang, false);
      check(!previous || previous > row.week, '기존 패치노트 주차 순서가 잘못됐습니다.');
      previous = row.week;
    }
    return { lang, file, before, data };
  });
}

function diff(editions, week) {
  return editions.map(({ lang, data: { weeks } }) => ({
    lang, latest: weeks[0]?.week ?? null, duplicate: weeks.some(row => row.week === week),
    add: !weeks.length || week > weeks[0].week,
  }));
}

// 저장 중 또는 빌드 중 실패하면 이번 실행이 쓴 파일만 원래 바이트로 되돌린다.
async function replaceBatch(files, verify = () => {}) {
  const written = [];
  try {
    for (const item of files) {
      const { file, before, after, mode } = item;
      check(before === undefined ? !fs.existsSync(file) : fs.readFileSync(file, 'utf8') === before, '작업 중 파일이 바뀌었습니다.');
      atomic(file, after, { mode, exclusive: before === undefined });
      written.push(item);
    }
    await verify();
  } catch (error) {
    for (const { file, before, after, mode } of written.reverse()) {
      if (!fs.existsSync(file) || fs.readFileSync(file, 'utf8') !== after) continue;
      if (before === undefined) fs.unlinkSync(file);
      else atomic(file, before, { mode });
    }
    throw error;
  }
}

function save(dir, repo, entries) {
  return replaceBatch(Object.entries(entries).map(([name, after]) => {
    const file = privatePath(path.join(dir, name), repo);
    const before = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : undefined;
    return { file, before, after };
  }));
}

function promptFor(week, text) {
  return [
    '1호 책 독자가 이번 주 바로 해 볼 작업 하나를 고르고 한국어 ko와 영어 en으로 같은 내용을 작성하세요.',
    '자료는 확인할 주제를 나타냅니다. 실제 출시나 성능, 요금, 수치, 사용 경험을 추측하거나 단정하지 마세요.',
    '독자가 직접 비교하거나 확인하는 방법과 비용을 아끼는 대안을 제시하세요. 내부 작업, 개인정보, 자리 글, 과장 표현은 쓰지 마세요.',
    'verdict.light는 keep, watch, change 중 하나입니다. summary는 판결, 헛돈 경보, 레시피 순서의 세 문장입니다.',
    '모든 칸을 채우고 양쪽 week와 published를 ' + week + '로 맞추세요. 추가 키나 코드 블록 없이 JSON 객체만 답하세요.',
    JSON.stringify({ ko: shape, en: shape }), text,
  ].join('\n');
}

async function generate(prompt) {
  const { default: gemini } = await import('../lib/제미나이구독호출.js');
  const answer = await gemini.부르기({ model: 'gemini-4-carbon', thinking: 'high', prompt, timeoutMs: 900000 });
  return JSON.parse(answer.text);
}

function build(script, args, repo) {
  execFileSync(process.execPath, [script, ...args], { cwd: repo, windowsHide: true, stdio: ['ignore', 2, 2] });
}

async function apply(dir, opts, repo, runner) {
  const pair = Object.fromEntries(languages.map(lang => [lang, readJson(privatePath(path.join(dir, 'draft.' + lang + '.json'), repo))]));
  const checklist = path.join(dir, 'checklist.json');
  const week = fs.existsSync(checklist) ? readJson(checklist).week : pair.ko?.week;
  validatePair(pair, week);
  const files = editions(repo);
  const changes = diff(files, week);
  const report = { week, valid: true, changes: changes.map(change => ({
    ...change, headline: pair[change.lang].verdict.headline, published: pair[change.lang].published,
  })), applied: false, built: false };
  if (!opts.실행 || changes.every(x => x.duplicate)) return report;
  check(changes.every(x => x.add), '한쪽에 이미 있거나 최신 주차보다 이릅니다. 두 판을 확인하세요.');
  await replaceBatch(files.map(({ lang, file, before, data }) => {
    data.weeks.unshift(pair[lang]);
    const after = JSON.stringify(data, null, 1) + '\n';
    return { file, before, after, mode: fs.statSync(file).mode & 0o777 };
  }), async () => {
    if (opts.빌드건너뜀) return;
    for (const [script, args] of [['desktop/tools/sync-book-assets.cjs', ['--build']], ['experiences/synk-ai-manual/build.mjs', []]]) {
      try { await runner(script, args, repo); }
      catch { throw new InputError(script + ' 빌드 실패. 패치노트 복구 후 빌드 산출물을 확인하세요.'); }
    }
    report.built = true;
  });
  return { ...report, applied: true };
}

export async function main([action, ...args], { repo = root, now = Date.now(), runner = build, ask = generate } = {}) {
  if (action === '적용') {
    const dir = args.shift();
    check(dir && !dir.startsWith('--'), '적용할 초안 폴더가 필요합니다.');
    return apply(dir, options(args, [], ['실행', '미리보기', '빌드건너뜀']), repo, runner);
  }
  check(['모으기', '초안'].includes(action), '모으기, 초안, 적용 중 하나를 지정하세요.');
  const gather = action === '모으기';
  const opts = gather ? options(args, ['주', '출력', '도구감시']) : options(args, ['주', '출력', '원천', '답'], ['실행', '미리보기']);
  const today = kst(now);
  const week = opts.주 ?? day(today, (8 - new Date(today).getUTCDay()) % 7);
  check(monday(week), '--주는 월요일 날짜 YYYY-MM-DD로 적어 주세요.');
  const dir = privatePath(opts.출력 ?? path.join(local, 'book-weekly-drafts', week), repo);
  const changes = gather ? [] : diff(editions(repo), week);
  const fromDisk = opts.원천 ?? path.join(dir, 'sources.json');
  const fresh = gather || (!opts.원천 && (!fs.existsSync(fromDisk) || (opts.실행 && !opts.답 && !opts.출력)));
  const data = fresh ? collect(week, { repo, watch: opts.도구감시 }) : readJson(fromDisk);
  const text = sourceText(data, week);
  const report = { week, dir, count: data.items.length };
  if (gather || (fresh && text && opts.실행 && !opts.답 && changes.every(x => x.add))) {
    await save(dir, repo, { 'sources.json': json(data), 'sources.md': '# ' + week + ' 발행 자료\n\n' + text + '\n' });
  }
  if (gather) return report;
  const prompt = promptFor(week, text);
  if (!opts.실행) return { ...report, changes, prompt, plan: opts.답 ? '답 파일 검증' : 'Gemini 카본 한영 초안', executed: false };
  check(changes.every(x => x.add), '이미 있는 주차이거나 최신 주차보다 이릅니다.');
  check(opts.답 || text, '원천 자료가 없어 자동 생성을 중단했습니다.');
  const pair = opts.답 ? readJson(opts.답) : await ask(prompt);
  validatePair(pair, week);
  const preview = ['# ' + week + ' 발행 전 검토', ...languages.flatMap(lang => {
    const entry = pair[lang];
    return ['', '## ' + lang + ' (' + entry.published + ', ' + entry.verdict.light + ')', entry.verdict.headline,
      ...entry.summary.map(line => '- ' + line), '', entry.recipe.title, entry.recipe.when];
  }), '', '원천과 두 언어의 주장, 비용 안내, 요청문을 대조한 뒤 유호님 승인 후 적용하세요.'].join('\n');
  await save(dir, repo, {
    'draft.ko.json': json(pair.ko), 'draft.en.json': json(pair.en), 'preview.md': preview + '\n',
    'checklist.json': json({ week, valid: true, sourceCount: data.items.length, changes, approvalRequired: true,
      review: ['원천 대조', '한영 내용 일치', '요청문 실행 확인', '유호님 승인'] }),
  });
  return { ...report, executed: true, valid: true };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await cli(main);
