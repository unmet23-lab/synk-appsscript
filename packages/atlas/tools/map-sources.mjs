// 지도 원천 읽기(단계 1 계획 §1 · §4): 저장소의 strata 원천(단위 · 능력)과 제품 문항 은행(문항 메타), 이름 붙인 조각의 원천 표
// (단계 4 계획 §25-4 — 진단 풀 표). 패키지 밖을 읽는 곳은
// 이 파일 하나다. 제품의 문항 메타 함수(지금 엔진에 넘기는 그 값)를 그대로 부른다 — 제품 코드를 복사하지 않는다.
// 엔진 묶음 · unit 시험은 이 파일을 부르지 않는다(제품 모듈을 읽으므로). tools/map-build.mjs와 build 시험만 쓴다.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { applySenses } from '../src/map/senses.mjs';

export const PACKAGE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const REPO_ROOT = path.resolve(PACKAGE_ROOT, '..', '..');

const readJson = (root, relative) =>
  JSON.parse(fs.readFileSync(path.join(root, relative), 'utf8').replace(/^﻿/, ''));
const load = (root, relative) => import(pathToFileURL(path.join(root, relative)).href);

// ── 단위 ──────────────────────────────────────────────────────────────────────────────

// 문형의 급: TOPIK I은 지도(maps/topik-i.json)의 도입 급(level.intro — 원천 4번째 칸은 단계 step이라 쓰지 않는다),
// 3~4급 층은 표준 교육과정 등급(3 · 4).
function grammarUnits(root) {
  const intro = new Map(
    readJson(root, 'strata/maps/topik-i.json')
      .nodes.filter(node => node.kind === 'grammar_point')
      .map(node => [node.id, node.level?.intro ?? null]),
  );
  const first = readJson(root, 'strata/topik-i.grammar.json').points;
  const second = readJson(root, 'strata/topik-ii.grammar.json').points;
  return [
    ...first.map(([id, label]) => [`ko.grammar.${id}`, 'grammar', label, intro.get(id) ?? null]),
    ...second.map(([id, label, , level]) => [`ko.grammar.${id}`, 'grammar', label, level ?? null]),
  ];
}

// 3~4급 문형의 갈래와 뜻(원천의 category · meaning 칸) — 태그 검수자가 받는 단위 목록에 싣는다. 이름이 같은 문형
// (S313 「-는다거나1」 나열 · S452 「-는다거나2」 선택, S427 「-던데1」 연결어미 · S331 「-던데2」 종결어미)을 번호만으로는 가를 수 없다.
// 지도 단위(units)에는 넣지 않는다 — 커밋된 지도 자료의 꼴이 바뀌지 않는다.
export function grammarNotes(root = REPO_ROOT) {
  const { fields, points } = readJson(root, 'strata/topik-ii.grammar.json');
  const at = name => fields.indexOf(name);
  return new Map(
    points.map(point => [
      `ko.grammar.${point[at('id')]}`,
      [
        [point[at('level')] && `${point[at('level')]}급`, point[at('category')]]
          .filter(Boolean)
          .join(' '),
        point[at('meaning')],
      ]
        .filter(Boolean)
        .join(' · '),
    ]),
  );
}

function hangulUnits(root) {
  return readJson(root, 'strata/hangul.json').letters.map(([id, glyph]) => [
    `ko.hangul.${id}`,
    'hangul',
    glyph,
    null,
  ]);
}

// 생활 표현 단위 = 생활 레슨이 가르치는 표현(LESSONS의 expressions — 원고가 붙인 id, 11-10 Fable 설계 검토 P1-2로 설계 §3-1의
// 「지금의 71계열」을 좁혔다). 계열은 「한 문항의 답이 다른 문항의 답을 알려 주는가」의 측정 묶음이라 기억 단위가 아니다 — 사실 답
// (「1,000원」 · 「카페 창가」)과 다른 표현이 한 계열에 섞인다. 문항 → 표현은 태그 자료가 정한다(규칙이 아니라 2중 검수).
// 문항이 하나도 물리지 않는 표현은 단위로 세우지 않는다 — 그런 단위는 간격 복습에 한 번도 들지 않고 「내 위치」에 빈 칸으로만 남는다(B 전
// 묶음 5 · 지도 판 7, 12-04). cafe-soldout: 품절이 나오는 문항(cafe-visit-soldout-menu와 그 복습)은 안내문이 「주문할 수 있어요」로 답을 바로
// 말해 품절을 몰라도 고를 수 있어 이 표현을 싣지 않는다(11-10 2중 검수와 같은 까닭). 품절을 읽어야 고르는 문항이 생기면 여기서 뺀다.
// plans-time: 약속 시각 문항 넷(plans-expressions-time · plans-apply-time과 그 복습)은 정답이 시각이라는 사실 답이라 이 표현을 싣지
// 않는다(12-04 묶음 map7-life-20261204 2중 검수와 판정, 기준 r2 생활 표현 줄). 표현 자체를 답으로 고르는 문항이 생기면 여기서 뺀다.
const LIFE_UNITS_WITHOUT_ITEMS = new Set(['cafe-soldout', 'plans-time']);
async function lifeUnits(root) {
  const { LESSONS } = await load(root, 'experiences/synk-world-app/life-content.mjs');
  const units = new Map();
  for (const lesson of LESSONS)
    for (const expression of lesson.expressions ?? [])
      if (!units.has(expression.id) && !LIFE_UNITS_WITHOUT_ITEMS.has(expression.id))
        units.set(expression.id, [`ko.life.${expression.id}`, 'life', expression.korean, null]);
  return [...units.values()];
}

// 낱말 = 원천 2,000 + 뜻 고르기(map/senses.json — 표제어 · 보조 용언 고침과 자리를 빼앗긴 뜻의 덧붙임, src/map/senses.mjs).
function wordUnits(root, mapDir) {
  const file = path.join(mapDir, 'senses.json');
  const senses = fs.existsSync(file)
    ? JSON.parse(fs.readFileSync(file, 'utf8').replace(/^﻿/, ''))
    : null;
  return applySenses(readJson(root, 'strata/topik-i.words.json').words, senses);
}

// 능력 = strata 지도들의 skill 마디 전부(TOPIK I · II · 한글 · 말하기 층).
function skillIds(root) {
  const dir = path.join(root, 'strata', 'maps');
  const skills = new Set();
  for (const file of fs
    .readdirSync(dir)
    .filter(name => name.endsWith('.json'))
    .sort()) {
    for (const node of readJson(root, path.join('strata', 'maps', file)).nodes ?? [])
      if (node.kind === 'skill') skills.add(node.id);
  }
  return skills;
}

export async function readUnits(
  root = REPO_ROOT,
  { mapDir = path.join(PACKAGE_ROOT, 'map') } = {},
) {
  return {
    units: [...grammarUnits(root), ...(await lifeUnits(root)), ...hangulUnits(root)],
    words: wordUnits(root, mapDir),
    skills: skillIds(root),
  };
}

// ── 문항 은행 ────────────────────────────────────────────────────────────────────────────
// 은행마다 { bank, items: [메타] } — 메타는 제품 함수가 낸 그대로(능력이 skillIds 배열이면 첫째).

const meta = item => ({
  itemKey: item.itemKey,
  familyKey: item.familyKey || item.itemKey,
  skillId: item.skillId ?? item.skillIds?.[0],
  difficulty: item.difficulty,
  responseFormat: item.responseFormat,
  conceptIds: item.conceptIds ?? [],
  audioRequired: !!item.audioRequired,
  unknownOption: !!item.unknownOption,
});

const withPractice = content => [
  ...content.ITEMS,
  ...(Array.isArray(content.PRACTICE) ? content.PRACTICE : []),
];

// 찰칵 낱말: 문항 열쇠는 꼴 × 낱말이라 셀 수 있다. 부탁은 pickMissions(core.mjs)의 풀 규칙 — 안내문 무리는 안내문 부탁(ask가
// 있을 때), 그 밖은 뜻 부탁(ask) · 소리 부탁(voice), 물건은 낱말 부탁. 회상은 makeRecall — 물건은 낱말 고르기, 판 · 고정 판은 뜻 고르기.
function snapFormsOf(group, entry) {
  if (group.notice) return entry.ask ? ['notice'] : [];
  return [...(entry.ask ? ['meaning'] : []), ...(entry.voice ? ['sound'] : [])];
}
function snapMissions(place, wordOf) {
  return Object.values(place.groups)
    .filter(group => !group.noMission)
    .flatMap(group =>
      group.pool.flatMap(word => snapFormsOf(group, wordOf(word)).map(form => [form, word])),
    );
}
function snapRecalls(place) {
  return [
    ...Object.values(place.groups).flatMap(group =>
      group.pool.map(word => ['recall-meaning', word]),
    ),
    ...place.fixed.filter(fixed => fixed.word).map(fixed => ['recall-meaning', fixed.word]),
    ...place.things.map(thing => ['recall-word', thing.word]),
  ];
}
async function snapWords(root) {
  const { PLACES, PLACE_ORDER } = await load(root, 'experiences/snap-words/places.mjs');
  const { wordOf } = await load(root, 'experiences/snap-words/words.mjs');
  const { itemMetadata } = await load(root, 'experiences/snap-words/learning.mjs');
  return PLACE_ORDER.map(id => PLACES[id])
    .flatMap(place => [
      ...snapMissions(place, wordOf),
      ...place.things.map(thing => ['word', thing.word]),
      ...snapRecalls(place),
    ])
    .map(([form, word]) => itemMetadata(form, word));
}

// 한글 단계는 판마다 보기를 섞어 문항 열쇠가 그때 생긴다 — 계열 줄(꼴 × 글자)로 펼친다. 꼴 목록과 능력은 core.mjs의
// TYPES · skillOf 그대로다(내보내지 않아 여기 적고, build 시험이 원문과 맞댄다). 받침은 짝 맞추기 카드가 없다(makeMatch).
// 단위는 계열이 겨누는 글자 하나 — 규칙으로 정해지는 값이라 basis 'rule'이다(1판, 계획 §2).
export const HANGUL_TYPES = Object.freeze([
  'listen_pick',
  'see_pick',
  'build',
  'match',
  'pair',
  'teach',
]);
// 계열이 실제로 내는 문항 난도(levels — 단계 4 계획 §26-4. 진도의 「단」이 아니다). core.mjs에서 읽은 규칙이다: 짝 맞추기는
// min(단, 2), 짝 고르기는 늘 1, U7 받침(ㄱ · ㄷ · ㅂ · ㅅ · ㅈ — core.mjs hardByEar)은 1단에서 소리로 묻지 않아 듣고 고르기 · 가르쳐 주기 ·
// 음절 만들기가 2단부터다. 나머지는 min(단, 보기 수 − 1)이거나 단 그대로라 1~3이다. 빌드 시험(test/build/hangul-levels.test.mjs)이
// core.mjs를 진도 차례의 앞머리 · 단 · 회차로 돌려 나온 난도와 맞댄다.
const HARD_BY_EAR_UNIT = 'U7';
const BY_EAR_FROM_TWO = new Set(['listen_pick', 'teach', 'build']);
function hangulLevels(type, hardByEar) {
  if (type === 'match') return [1, 2];
  if (type === 'pair') return [1];
  return hardByEar && BY_EAR_FROM_TWO.has(type) ? [2, 3] : [1, 2, 3];
}
async function hangulTemplates(root) {
  const layer = readJson(root, 'strata/hangul.json');
  const byEar = new Set(layer.units.find(unit => unit.id === HARD_BY_EAR_UNIT)?.letters ?? []);
  if (!byEar.size) throw new Error(`한글 층에 ${HARD_BY_EAR_UNIT} 단원 글자가 없다(levels 규칙)`);
  const rows = [];
  for (const [id, , role] of layer.letters) {
    for (const type of HANGUL_TYPES) {
      if (type === 'match' && role === 'final') continue;
      rows.push({
        familyKey: `hangul-stage.${type}.${id}`,
        skillId: type === 'see_pick' ? 'ko.hangul.read' : 'ko.hangul.sound',
        ruleUnits: [`ko.hangul.${id}`],
        audioRequired: type !== 'see_pick',
        levels: hangulLevels(type, byEar.has(id)),
      });
    }
  }
  return rows;
}
// 드라마 시범: 문항 열쇠 = 대사 줄 id인데 장면(1) · 새 상황(2)에 따라 난도가 달라 계열 줄로 둔다(learning-entry.cjs open).
async function dramaTemplates(root) {
  const { PILOT } = await load(root, 'experiences/drama/pilot/content.mjs');
  const lines = new Map();
  const walk = value => {
    if (Array.isArray(value)) value.forEach(walk);
    else if (value && typeof value === 'object') {
      if (typeof value.id === 'string' && /^ko\.speaking\./.test(value.skill ?? ''))
        if (!lines.has(value.id)) lines.set(value.id, value.skill);
      Object.values(value).forEach(walk);
    }
  };
  walk(PILOT);
  return [...lines].map(([id, skillId]) => ({ familyKey: id, skillId, audioRequired: false }));
}
// 미리 서울(기록 약속 개정안 5-5): 문항 열쇠가 곧 계열이다(lib/record.mjs itemOf — familyKey = itemKey). 문항은 앱의 allItems(lib/bank.mjs —
// 화면과 같은 함수로 지은, 화면이 낼 수 있는 모든 문항)다. 난도는 글자 수로 정해져 계열마다 하나라 levels도 그 하나다(levels 밖 난도는 map.item이
// null을 내 그 판의 기록이 멈춘다). 단위는 지도가 읽는 칸으로 옮긴다: 한 주의 자모 단위(ko.hangul.*)는 규칙 단위(ruleUnits), 거리 날의 낱말 ·
// 생활 말 · 문형 단위는 제품 단위(conceptIds). 멈춤 셋: 지도(strata)에 없는 단위(여기) · 같은 열쇠가 두 셈이나 두 걸음에서 다른 단위로 나옴 ·
// 같은 열쇠에 한 말의 뜻풀이가 둘(앱의 settle이 allItems 안에서 던진다). bank는 시험이 넘기는 은행이다(없으면 앱의 lib/bank.mjs).
async function mongleTemplates(root, bank = null) {
  const { allItems } = bank ?? (await load(root, 'experiences/mongle-app/lib/bank.mjs'));
  const { units, words } = await readUnits(root);
  const known = new Set([...units.map(([id]) => id), ...words.map(([id]) => `ko.word.${id}`)]);
  const problems = [];
  const rows = allItems().map(item => {
    const missing = item.units.filter(unit => !known.has(unit));
    if (missing.length) problems.push(`${item.itemKey}: 지도에 없는 단위 ${missing.join(', ')}`);
    const rule = item.units.filter(unit => unit.startsWith('ko.hangul.'));
    if (rule.length && rule.length !== item.units.length)
      problems.push(`${item.itemKey}: 자모 단위와 다른 단위가 한 문항에 섞였다`);
    return {
      familyKey: item.familyKey,
      skillId: item.skillId,
      ...(rule.length ? { ruleUnits: rule } : { conceptIds: [...item.units] }),
      audioRequired: item.audioRequired,
      levels: [item.difficulty],
    };
  });
  if (problems.length)
    throw new Error(`Atlas map: 미리 서울 문항 은행 — ${problems.slice(0, 10).join(' · ')}`);
  return rows;
}
export const TEMPLATE_BANKS = Object.freeze({
  'hangul-stage': hangulTemplates,
  'drama-pilot': dramaTemplates,
  'mongle-app': mongleTemplates,
});

export const BANKS = Object.freeze({
  // 검수 통과 문항 전부(일반 은행 PUBLISHED + 재확인 예약 — WORLD followup · 리듬 보충이 예약 문항을 낸다).
  'topik-items': async root => {
    const bank = await load(root, 'experiences/topik-items/bank.mjs');
    return bank.REVIEWED_ITEMS.map(bank.itemMeta);
  },
  'blank-slice': async root => {
    const content = await load(root, 'experiences/blank-slice/content.mjs');
    const learning = await load(root, 'experiences/blank-slice/learning.mjs');
    return withPractice(content).map(learning.itemMetadata);
  },
  'talk-rally': async root => {
    const content = await load(root, 'experiences/talk-rally/content.mjs');
    const learning = await load(root, 'experiences/talk-rally/learning.mjs');
    return withPractice(content).map(learning.itemMetadata);
  },
  'order-rush': async root => {
    const core = await load(root, 'experiences/order-rush/core.mjs');
    const learning = await load(root, 'experiences/order-rush/learning.mjs');
    const orders = new Map();
    for (const order of [
      ...core.ORDERS,
      ...core.REVIEW,
      ...core.DELAYED_ORDERS,
      ...core.ADDITIONAL_ORDERS,
    ])
      if (!orders.has(order.id)) orders.set(order.id, order);
    return [...orders.values()].map(learning.orderMetadata);
  },
  'order-rush-beginner': async root => {
    const core = await load(root, 'experiences/order-rush/beginner-core.mjs');
    const voices = new Map();
    for (let stage = 0; stage < core.STAGES.length; stage += 1)
      for (const order of core.stageOrders(stage, 1))
        if (!voices.has(order.voice)) voices.set(order.voice, order);
    return [...voices.values()].map(core.metadata);
  },
  'korean-rhythm': async root => {
    const core = await load(root, 'experiences/korean-rhythm/core.mjs');
    const personal = await load(root, 'experiences/korean-rhythm/personalization.mjs');
    const supplemental = await load(root, 'experiences/korean-rhythm/supplemental.mjs');
    // 노래 문항 하나 = 주장 둘(variant 0 · 1) + 다시 묻기 하나(recall — 같은 계열).
    const songs = core.TRACKS.flatMap(track =>
      track.questions.flatMap((_, i) => [
        personal.rhythmItem(track.id, { sourceIndex: i, variant: 0 }),
        personal.rhythmItem(track.id, { sourceIndex: i, variant: 1 }),
        personal.rhythmItem(track.id, { sourceIndex: i }, { recall: true }),
      ]),
    );
    return [
      ...songs,
      ...supplemental.supplementalItems(),
      ...supplemental.supplementalItems({ purpose: 'delayed', seen: () => false }),
    ];
  },
  'entry-check': async root => {
    const content = await load(root, 'experiences/entry-check/content.mjs');
    const learning = await load(root, 'experiences/entry-check/learning.mjs');
    return content.VENUES.flatMap(venue => venue.cases).map(learning.caseMetadata);
  },
  'story-classroom': async root => {
    const story = await load(root, 'experiences/story-classroom/story.mjs');
    const learning = await load(root, 'experiences/story-classroom/learning.mjs');
    return [...story.EPISODE.acts.flatMap(act => act.missions), ...story.EPISODE.review].map(
      learning.missionMetadata,
    );
  },
  'korean-runner': async root => {
    const check = await load(root, 'experiences/korean-runner/listening-check.mjs');
    const learning = await load(root, 'experiences/korean-runner/learning.mjs');
    const { INSTRUCTIONS } = await load(root, 'experiences/korean-runner/instructions.mjs');
    return [
      ...check.LISTENING_CHECKS.map(check.checkMetadata),
      ...INSTRUCTIONS.map(learning.instructionMetadata),
    ];
  },
  // 캠페인 · 결승 문항 + 낱말 판(400판 × 낱말 다섯 = 2,000, 모두 듣거나 그림 — 소리가 든다). racingItem을 바로 부른다
  // (RACING_CANDIDATES에는 audioRequired가 없다).
  'korean-racing': async root => {
    const personal = await load(root, 'experiences/korean-racing/personalization.js');
    const { CAMPAIGN } = await load(root, 'experiences/korean-racing/campaign.js');
    const { FINALES } = await load(root, 'experiences/korean-racing/finales.js');
    const { STAGES } = await load(root, 'experiences/korean-racing/curriculum.js');
    return [
      ...CAMPAIGN.flatMap(stage => stage.items),
      ...FINALES.flatMap(finale => finale.items),
      ...STAGES.flatMap(stage => stage.words.map(answer => ({ answer, mode: stage.mode }))),
    ].map(personal.racingItem);
  },
  // 갈림 결정 · 만남의 변형 전체(문항 검수 원본 reviewItems — 게임과 같은 decisionMeta · meetingMeta).
  'subway-rush': async root => {
    const review = await load(root, 'experiences/subway-rush/review-items.mjs');
    return review.reviewItems();
  },
  'word-magic': async root => {
    const core = await load(root, 'experiences/word-magic/core.mjs');
    const learning = await load(root, 'experiences/word-magic/learning.mjs');
    const out = [];
    for (let chapter = 0; core.chapterProgress(core.initialProgress(), chapter); chapter += 1)
      for (const index of [0, 1])
        out.push(learning.checkpointMetadata(core.checkpoint(chapter, index)));
    return out;
  },
  'synk-town-reading': async root => {
    const town = await load(root, 'experiences/synk-town/understanding.mjs');
    return town.READING_CHECKS.map(town.readingMetadata);
  },
  'world-speaking': async root => {
    const { speakingMeasure } = await load(root, 'strata/topik-speaking.js');
    const bank = readJson(root, 'experiences/synk-world-app/world-speaking-items.json');
    const rows = [
      ...bank.items.map(item => [item.id, speakingMeasure({ type: item.type })]),
      ...(bank.roleplays ?? []).map(play => [play.id, speakingMeasure({ roleplay: play.id })]),
    ];
    return rows.map(([id, measure]) => ({
      ...measure,
      itemKey: `speaking.${id}`,
      familyKey: `speaking.${id}`,
    }));
  },
  'world-writing': async root => {
    const { WRITING_SKILLS } = await load(
      root,
      'experiences/synk-world-app/world-writing-practice.mjs',
    );
    const bank = readJson(root, 'experiences/synk-world-app/world-writing-items.json');
    return bank.items.map(item => ({
      itemKey: `writing.${item.id}`,
      familyKey: `writing.${item.id}`,
      skillId: WRITING_SKILLS[item.type],
      difficulty: 2,
      responseFormat: 'unknown',
      audioRequired: false,
    }));
  },
  'world-life': async root => {
    const { worldLearning } = await load(root, 'experiences/synk-world-app/world-learning-map.mjs');
    return worldLearning.life.lifeItems();
  },
  'snap-words': snapWords,
});

// 은행을 정해진 차례로 읽는다. 같은 문항이 한 은행 안에 두 번 나오면(찰칵의 두 장소처럼) 조립(compose)이 칸이 같을 때만
// 첫 자리 하나로 합치고, 다르면 멈춘다.
export async function readBanks(root = REPO_ROOT, names = Object.keys(BANKS)) {
  const banks = [];
  for (const bank of names) banks.push({ bank, items: (await BANKS[bank](root)).map(meta) });
  for (const [bank, read] of Object.entries(TEMPLATE_BANKS))
    banks.push({ bank, template: true, items: await read(root) });
  return banks;
}

// ── 이름 붙인 조각 ──────────────────────────────────────────────────────────────────────────
// 은행 하나에서 고른 문항만 싣는 조각(tools/map-ship.mjs — map/items/<이름>.json). 조각마다 { bank, keys: [문항 열쇠] }이고 keys는 원천 차례다.
// 지도 빌드가 이것으로 map/slices.json을 짓는다. 전체 색인에는 들지 않는다 — 색인 바이트 · 판 표지가 조각 때문에 바뀌지 않는다.
export const SLICE_SOURCES = Object.freeze({
  // 진단의 레이싱 조각(단계 4 계획 §25-4): 「내 위치」 짧은 진단이 쓰는 레이싱 낱말 13개. 진단 풀 표는 아무것도 import하지 않는 낱말 표이고,
  // 문항 열쇠는 레이싱 은행과 같은 제품 함수(racingItem)로 짓는다 — 열쇠 꼴을 여기 옮겨 적지 않는다.
  'korean-racing-diagnostic': async root => {
    const { DIAG_RACING_WORDS } = await load(
      root,
      'experiences/synk-world-app/world-diagnostic-racing.mjs',
    );
    const personal = await load(root, 'experiences/korean-racing/personalization.js');
    return {
      bank: 'korean-racing',
      keys: DIAG_RACING_WORDS.map(([id]) => personal.racingItem({ answer: id }).itemKey),
    };
  },
});

export async function readSliceSources(root = REPO_ROOT) {
  const slices = [];
  for (const [name, read] of Object.entries(SLICE_SOURCES))
    slices.push({ name, ...(await read(root)) });
  return slices;
}
