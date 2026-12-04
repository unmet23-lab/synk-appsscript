// WORLD 맞춤 화면 시안 가 · 나 · 다 짓기: 원고.html에 실제 자료를 넣고 SUIT를 심는다.
//   node docs/디자인/WORLD_아틀라스화면_20261204/짓기.mjs   → .tmp/world-atlas-1204/{index.html,img/,audio/}
// 넣는 실제 자료
//   · 이유 문장: Atlas 새 엔진의 Vellum render()가 그대로 짓는다(packages/atlas/src/vellum). 문장을 손으로 쓰지 않는다.
//   · 문항: WORLD 생활 한국어 「버스로 꽃길까지」의 「다음 정류장에서 내려요」 문항과 그 다른 장면 문항(life-content.mjs),
//           TOPIK I 듣기 공개 문항 하나(topik-items/bank.mjs PUBLISHED, 소리 포함).
//   · 내 위치 16칸 이름: strata/maps/topik-i.json. 표현 녹음: world-front/says.mjs가 잇는 소리.
//   · 인물 그림: PULSE 하린(서하 언니 역). 12-04 WORLD 겉모습 투표가 구운 실사 판을 공용 작업본의 편 폴더(git 밖)에서 가져온다.
// 보기 학습자의 날짜와 칸 상태는 예시다(실제 학생이 아니다). 화면에도 그렇게 적는다.
import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
import path from 'node:path';
import {createRequire} from 'node:module';
import {fileURLToPath, pathToFileURL} from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../../..');
const OUT = path.join(ROOT, '.tmp/world-atlas-1204');
const require = createRequire(import.meta.url);
const 폰트 = require(path.join(ROOT, 'tools/lib/브랜드폰트.js'));
const imp = rel => import(pathToFileURL(path.join(ROOT, rel)).href);

const {render} = await imp('packages/atlas/src/vellum/index.mjs');
const {LESSONS} = await imp('experiences/synk-world-app/life-content.mjs');
const {PUBLISHED} = await imp('experiences/topik-items/bank.mjs');
const saysSrc = fs.readFileSync(path.join(ROOT, 'experiences/world-front/says.mjs'), 'utf8');
const topikMap = JSON.parse(fs.readFileSync(path.join(ROOT, 'strata/maps/topik-i.json'), 'utf8'));

// ── 내 위치 16칸(TOPIK I) ──
const SKILLS = topikMap.nodes
  .filter(n => n.kind === 'skill' && /^ko\.(listening|reading)\./.test(n.id))
  .map(n => ({id: n.id, label: n.label_ko, part: n.domain === 'listening' ? '듣기' : '읽기'}));
if (SKILLS.length !== 16) throw new Error(`TOPIK I 능력 칸이 16개가 아니다: ${SKILLS.length}`);

// ── 표현과 녹음 ──
const sayOf = ko => {
  const m = new RegExp(`'${ko.replace(/[.?*+^$()[\]{}|\\]/g, '\\$&')}':\\s*'([a-z0-9-]+)'`).exec(saysSrc);
  if (!m) throw new Error(`녹음이 없는 표현: ${ko}`);
  return m[1];
};
const transit = LESSONS.find(l => l.id === 'transit-expressions');
if (!transit) throw new Error('생활 레슨 transit-expressions가 없다');
const PHRASES = transit.expressions.map(e => ({id: e.id, ko: e.korean, mean: e.meaning, audio: `audio/${sayOf(e.korean)}.mp3`}));

// ── 문항: 「다음 정류장에서 내려요」를 처음 보는 장면에서 다시 ──
const lifeQ = id => {
  for (const l of LESSONS) for (const q of l.questions || []) {
    if (q.id === id) return q;
    if (q.review?.id === id) return q.review;
  }
  throw new Error(`생활 문항이 없다: ${id}`);
};
const asItem = (q, extra) => ({
  id: q.id, prompt: q.prompt, context: q.context || '',
  choices: q.choices.map(c => c.text), answer: q.choices.findIndex(c => c.id === q.answerId),
  why: q.explanation, ...extra,
});
const missed = lifeQ('transit-expressions-alight');
const topik = PUBLISHED.find(x => x.id === 'ti-l-a-012');
if (!topik || topik.reviewStatus !== 'ai-reviewed') throw new Error('공개 TOPIK 문항 ti-l-a-012가 없다');
const ITEMS = {
  d1: asItem(lifeQ('transit-expressions-alight-transfer'), {scene: '처음 보는 장면: 정류장에 멈춘 버스', kind: '생활 한국어 고르기'}),
  d2: asItem(lifeQ('transit-story-alight-transfer'), {scene: '처음 보는 장면: 마루 도서관 가는 길', kind: '생활 한국어 고르기'}),
  d7: asItem(lifeQ('transit-apply-alight-transfer'), {scene: '처음 보는 장면: 학교 가는 버스 안내 방송', kind: '생활 한국어 안내 읽기'}),
  d30: {
    id: topik.id, prompt: topik.question, context: '', choices: topik.choices, answer: topik.answer,
    why: topik.explanation.ko, script: topik.script, audio: `audio/${topik.id}.mp3`,
    scene: '처음 보는 시험 문항: 정류장 대화', kind: 'TOPIK I 듣기 공개 문항',
  },
};
// 날짜는 손으로 쓰지 않고 달력에서 요일까지 짓는다(12월 4일은 금요일).
const DAY0 = Date.UTC(2026, 11, 4);
const on = n => {
  const t = new Date(DAY0 + n * 864e5);
  return `${t.getUTCMonth() + 1}월 ${t.getUTCDate()}일 ${'일월화수목금토'[t.getUTCDay()]}`;
};
const MISSED = {prompt: missed.prompt, context: missed.context, picked: missed.choices.find(c => c.id === 'a').text, answer: missed.choices.find(c => c.id === missed.answerId).text};

// ── 이유 문장: Vellum이 짓는다 ──
const LABEL = {
  'ko.life.transit-alight': '다음 정류장에서 내려요',
  'ko.reading.detail': '읽고 세부 정보 찾기',
  transit: '버스 타기',
};
const line = why => {
  const s = render(why, {lang: 'ko', label: id => LABEL[id] ?? null});
  if (!s) throw new Error(`Vellum이 문장을 짓지 못했다: ${JSON.stringify(why)}`);
  return s;
};
const U = 'ko.life.transit-alight';
const REASONS = {
  d1: line({code: 'unit.retry', slots: {other: true, unit: U}}),
  d2: line({code: 'unit.shaky', slots: {days: 1, reviews: 1, misses: 1, unit: U}}),
  d2goal: line({code: 'goal.match', slots: {topic: 'transit'}}),
  d7: line({code: 'unit.due', slots: {days: 7, unit: U}}),
  d30: line({code: 'progress.month', slots: {misses: 2, reviews: 3, unit: U}}),
  skillUp: line({code: 'skill.up', slots: {streak: 3, skill: 'ko.reading.detail'}}),
  skillEase: line({code: 'skill.ease', slots: {skill: 'ko.reading.detail'}}),
  start: line({code: 'host.start', slots: {}}),
  recheck: line({code: 'host.recheck', slots: {}}),
  capped: line({code: 'day.capped', slots: {}}),
  idle: line({code: 'idle', slots: {left: false}}),
};

// ── 보기 학습자의 30일(예시) ──
const pos = (solo, prac) => Object.fromEntries(SKILLS.map(s => [s.id, solo.includes(s.id) ? 'solo' : prac.includes(s.id) ? 'prac' : 'none']));
const L = 'ko.listening.', R = 'ko.reading.';
const STATES = {
  d1: {
    tab: '첫날', date: on(0), day: 1, next: on(1),
    log: [`${on(0)}, 레슨에서 놓침`],
    did: ['1화 「개강 첫날」을 봤어요', '「버스 타기 전후」 레슨에서 「다음 정류장에서 내려요」를 놓쳤어요'],
    focus: R + 'detail',
    recheck: ['later', 'later', 'later'],
    pos: pos([], [L + 'word', R + 'vocabulary', R + 'detail']),
  },
  d2: {
    tab: '다음 날', date: on(1), day: 2, next: on(7),
    log: [`${on(0)}, 레슨에서 놓침`, `${on(1)}, 짧은 진단에서 연습 중으로 시작`],
    did: ['어제 놓친 「다음 정류장에서 내려요」를 다른 장면에서 혼자 맞혔어요', '짧은 진단 16문항으로 실력 9가지의 시작점을 잡았어요'],
    didHelped: '어제 놓친 「다음 정류장에서 내려요」를 도움 보고 맞혔어요',
    didAgain: '어제 놓친 「다음 정류장에서 내려요」를 오늘도 놓쳤어요',
    focus: R + 'detail',
    recheck: ['today', 'later', 'later'],
    pos: pos([], [L + 'word', L + 'detail', L + 'response', L + 'sequence', R + 'vocabulary', R + 'grammar', R + 'detail', R + 'sequence', R + 'main']),
  },
  d7: {
    tab: '7일 뒤', date: on(7), day: 8, next: on(30),
    log: [`${on(1)}, 혼자 맞힘`, `${on(4)}, 혼자 맞힘`, `${on(6)}, 혼자 맞힘`],
    did: ['「다음 정류장에서 내려요」를 7일 만에 다시 만나 혼자 맞혔어요', '지하철 안내 방송 듣기 게임은 한 번 놓친 뒤 다음 판에서 해냈어요'],
    didHelped: '「다음 정류장에서 내려요」를 7일 만에 다시 만나 도움 보고 맞혔어요',
    didAgain: '「다음 정류장에서 내려요」를 7일 만에 다시 만났는데 이번엔 놓쳤어요',
    focus: R + 'detail',
    recheck: ['done', 'today', 'later'],
    pos: pos([L + 'word', R + 'vocabulary', R + 'detail'], [L + 'detail', L + 'response', L + 'sequence', L + 'negation', L + 'condition', R + 'grammar', R + 'sequence', R + 'main']),
  },
  d30: {
    tab: '30일 뒤', date: on(30), day: 31, next: null,
    log: [`${on(18)}, 처음 풀어 봄, 놓침`, `${on(25)}, 도움 받고 맞힘`],
    did: ['30일 돌아보기로 처음 보는 시험 문제를 혼자 맞혔어요', '한 달 동안 19일을 연습했어요'],
    didHelped: '30일 돌아보기 시험 문제를 도움 보고 맞혔어요',
    didAgain: '30일 돌아보기 시험 문제는 이번엔 놓쳤어요',
    focus: L + 'main',
    recheck: ['done', 'done', 'today'],
    pos: pos([L + 'word', L + 'detail', L + 'response', R + 'vocabulary', R + 'grammar', R + 'detail'],
      [L + 'sequence', L + 'negation', L + 'condition', L + 'main', R + 'sequence', R + 'main', R + 'negation']),
  },
};
for (const [k, s] of Object.entries(STATES)) {
  s.reason = REASONS[k];
  s.item = ITEMS[k];
  const c = Object.values(s.pos);
  s.count = {solo: c.filter(x => x === 'solo').length, prac: c.filter(x => x === 'prac').length, none: c.filter(x => x === 'none').length};
}
STATES.d2.goal = REASONS.d2goal;
// 내 지도(나)의 「오늘」 칸을 누르면 나오는 엔진 문장. 첫날은 칸 문장이 없어 화면 글로 둔다.
STATES.d2.skillWhy = REASONS.skillEase;
STATES.d7.skillWhy = REASONS.skillUp;
STATES.d30.skillWhy = REASONS.recheck;
// 하루 끝 쪽지(다)에서 서하 언니가 하는 한 줄. 오늘 확인을 혼자 맞힌 밤의 문장이고, 놓치거나 도움을 봤으면 화면이 아침 까닭으로 돌아간다.
STATES.d1.nightWhy = REASONS.d1;
STATES.d2.nightWhy = REASONS.idle;
STATES.d7.nightWhy = REASONS.skillUp;
STATES.d30.nightWhy = REASONS.d30;
const RECHECK = [
  {k: '1일 뒤', date: on(1)},
  {k: '7일 뒤', date: on(7)},
  {k: '30일 뒤', date: on(30)},
];

const DATA = {skills: SKILLS, phrases: PHRASES, missed: MISSED, states: STATES, recheck: RECHECK, reasons: REASONS, unit: LABEL[U]};

let html = fs.readFileSync(path.join(HERE, '원고.html'), 'utf8');
if (!html.includes('/*DATA*/null')) throw new Error('원고에 DATA 자리가 없다');
html = html.replace('/*DATA*/null', JSON.stringify(DATA)).replace(/<!--FONT-->.*<!--\/FONT-->/, () => 폰트.블록()); // 원고는 정본 글꼴 파일을 부르고, 지은 쪽에는 심는다
if (!폰트.심겼나(html)) throw new Error('SUIT를 심지 못했다');

fs.rmSync(OUT, {recursive: true, force: true});
fs.mkdirSync(path.join(OUT, 'img'), {recursive: true});
fs.mkdirSync(path.join(OUT, 'audio'), {recursive: true});
fs.writeFileSync(path.join(OUT, 'index.html'), html);
// 게시 때는 틀(doctype · charset · viewport)을 게시 쪽이 씌운다. 내 PC에서 찍어 볼 때만 같은 틀을 씌운 사본을 쓴다.
fs.writeFileSync(path.join(OUT, 'preview.html'), `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><style>:root{padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)}body{margin:0}[hidden]{display:none!important}img{max-width:100%}</style></head><body>${html}</body></html>`);
// 사람이 나오는 그림은 PULSE 모델만 쓴다. 서하 · 지호 · 태오가 나오는 생활 레슨 사진은 쓰지 않는다.
const VOTE = 'C:/Users/q1212/Documents/SYNK-appsscript/docs/마케팅/LAB_월드결투표_mn_20261204/게시/재료';
const IMG = {greet: ['greet_photo.png', 1400], night: ['night_photo_al.png', 900], harin: ['av_photo.png', 176]};
const SHRINK = 'import sys\nfrom PIL import Image\nim=Image.open(sys.argv[1]).convert("RGB"); w=int(sys.argv[3])\nif im.width>w: im=im.resize((w, round(im.height*w/im.width)), Image.LANCZOS)\nim.save(sys.argv[2], "WEBP", quality=80, method=6)';
for (const [k, [src, w]] of Object.entries(IMG)) {
  const from = path.join(VOTE, src);
  if (!fs.existsSync(from)) throw new Error(`PULSE 하린 그림이 없다(겉모습 투표 편 폴더): ${from}`);
  execFileSync('python', ['-c', SHRINK, from, path.join(OUT, 'img', k + '.webp'), String(w)]);
}
const AUD = [...PHRASES.map(p => p.audio.replace('audio/', 'experiences/world-front/assets/say/')), `experiences/topik-items/audio/${topik.id}.mp3`];
for (const src of AUD) fs.copyFileSync(path.join(ROOT, src), path.join(OUT, 'audio', path.basename(src)));
console.log(`지음 ${path.relative(ROOT, OUT)} · index.html ${(fs.statSync(path.join(OUT, 'index.html')).size / 1024).toFixed(0)}KB · 그림 ${Object.keys(IMG).length} · 소리 ${AUD.length}`);
for (const [k, v] of Object.entries(REASONS)) console.log(`  이유 ${k}: ${v}`);
