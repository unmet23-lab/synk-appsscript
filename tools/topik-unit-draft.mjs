#!/usr/bin/env node
// TOPIK 3→4급 단원 글 원고와 문항 초안을 Claude API 무료 크레딧으로 만든다(2026-12-04 유호님 「1번은 지금 바로 진행하자」).
// 단원 원천(strata/topik-ii.units.draft.json)의 문형 · 기능 · 유형과 U14 원고 · 문항을 본보기로 넣고, Opus 5.5가 uNN.json과 tii-uNN.json을 함께 쓴다.
// 부르는 통로는 tools/lib/클로드키.js 그대로다 — 결제 수단 없는 키만(한도키제외) 갱신일이 가까운 것부터 쓴다. 새 LLM 실행기가 아니다.
//
//   node tools/topik-unit-draft.mjs 보내기 U17 U18 [--바로]     초안 요청(기본은 Message Batches 반값, --바로는 한 건씩)
//   node tools/topik-unit-draft.mjs 받기 [<상태 파일>]          끝난 일괄을 받아 점검하고 원고 · 문항 파일로 쓴다(없으면 마지막 상태)
//   node tools/topik-unit-draft.mjs 점검 U17 [U18 …]           지금 파일을 U14 기준으로 점검만 한다
//   node tools/topik-unit-draft.mjs 고치기 U17 [U18 …] [--검수 <검수 묶음 이름>…] [--지적 <글 파일>] [--바로]   점검에서 걸린 것과 검수 지적을 주고 고친 판을 받는다
//   node tools/topik-unit-draft.mjs 어림 U19 [U20 …]           요청 크기와 비용 어림만(보내지 않음)
//
// 결과 상태 · 받은 원문은 output/topik-unit-draft/(Git 제외)에 남는다. U13~U16 파일은 쓰지 않는다.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { draftUnit, unitFile, itemFile, checkUnitContent, checkUnitItems } from './lib/topik-unit-check.mjs';

const require = createRequire(import.meta.url);
const 클로드 = require('./lib/클로드키.js');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'output/topik-unit-draft');
export const MODEL = 'claude-opus-5-5';
const MAX_TOKENS = 96000;
const LOCKED = new Set(['U13', 'U14', 'U15', 'U16']);
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8').replace(/^﻿/, '').replace(/\r\n/g, '\n');
const readJson = rel => JSON.parse(read(rel));
const today = () => new Date().toISOString().slice(0, 10);

// ── 요청 만들기 ──────────────────────────────────────────────────────
function exemplar() {
  const items = readJson('experiences/topik-items/items/tii-u14.json');
  // 본보기 문항의 검수 기록은 새 초안에 쓰지 않는다 — draft · review [] 로 써야 하니 빼고 보여 준다.
  items.items = items.items.map(item => ({ ...item, rev: 1, reviewStatus: 'draft', review: [] }));
  return { unit: readJson('experiences/topik-units/u14.json'), items };
}

const RULES = `너는 한국어 교육 콘텐츠 작가다. 몽골 대학생(TOPIK II 3→4급 준비 성인)이 쓰는 학습 앱 SYNK의 「동아리 카페」 TOPIK 단원 원고를 쓴다.
아래 본보기(U14 원고와 그 문항 묶음)와 똑같은 칸 이름 · 짜임 · 밀도로, 요청한 단원 하나의 원고와 문항 묶음을 새로 쓴다.

# 내야 할 것
JSON 객체 하나만 낸다. 앞뒤 설명 · 마크다운 울타리 없이 { 로 시작해 } 로 끝난다.
{"unit": <원고 — 본보기 U14 원고와 같은 꼴>, "items": <문항 묶음 — 본보기 tii-u14와 같은 꼴>}

# 원고(unit) 규칙
- schema "topik-unit-content-1", unit은 단원 id(예: "U17"), title은 원천 title 그대로, status "ai_draft", reviewed false.
- note: 이 원고가 뼈대 단원의 AI 초안이고 수치 · 기관 · 사건이 모두 가상 자료이며, 측정 C 자료는 연습에서 미리 보여 주지 않는다는 것을 한두 문장으로.
- cast: 말하는 손님은 to를 꼭 적는다(senior 선배 · staff 직원/조교/교직원 · professor 교수 · stranger 처음 보는 어른/손님 · group 여럿 앞 · friend 동기/룸메이트/친구 — friend에게 하는 모범 대사는 반말로 쓰고, 그 밖에는 해요체 · 합쇼체). 단톡방에만 나오는 인물은 to 없이. 이름은 다음 가상 인물만 쓴다: 하린, 박 조교, 문지영 교수, 정민, 수빈, 권태오, 마린, 몽글, 까몽, 서하. 그 밖의 인물은 이름 없이 역할 이름(「학보사 선배」, 「처음 온 손님」, 「도서관 직원」처럼 손님·선배·조교·교수·선생님·기자·담당자·직원·부원·매니저·감독·대표·학생·교직원으로 끝나는 말)으로만 쓴다. 실존 인물 · 연예인 · 실제 기관 담당자 이름을 쓰지 않는다.
- data: A, B, C 세 자료(필요하면 menu). 제목 끝에 「(가상 자료)」를 붙인다. 실제 기관 · 법령 · 통계 · 하이코리아 규정 · 실제 학교 수치를 지어내지 않는다 — 모두 「우리 학교 동아리 카페」 같은 가상 세계의 수치다.
  · 설문 표(tables)는 survey {by, who, n}과 각 표의 unit을 적는다. unit "%"이면 합이 정확히 100이고 각 비율 × n ÷ 100이 정수여야 한다. unit "명"이면 합이 n과 같아야 한다.
  · 변화 표(rows)는 columns를 함께 적고(columns 길이 = 행의 칸 수) 수치 칸 단위를 "unit"으로 적는다(예: "unit":"명", "unit":"건", "unit":"개"). 합계를 말하는 표면 "total": {"열 제목": 합} 을 넣고 행의 합과 같게 한다. causes · outlook · notes로 까닭 · 전망 · 메모를 적을 수 있다.
  · 자료 C는 측정 C에서 처음 보여 주는 다른 상황의 자료다. "firstExposure": "측정 C" 를 넣고 연습 대사 · 동아리 공지 · 쓰기 과제 · 문 열기에서 쓰지 않는다.
- cafe.open: 본보기처럼 choice(읽기 선택 — options 둘의 result가 "more"와 "same", 못 맞혀도 잃는 것 없음, rule 문구)와 taste(취향 선택 둘, 각 option의 next). taste 두 label은 연습 대사 두 줄의 앞줄.when으로 하나씩 돌아온다.
- cafe.frames: 정확히 원천 grammar 개수 × 3줄(문형마다 3줄 — 문형이 넷이면 12줄, 셋이면 9줄). 원천 grammar 순서대로 문형마다 3줄. id는 "<단원 소문자>-f01"부터. grammar는 문형 id. 모범 대사(말)에 그 문형의 stems 가운데 하나가 글자 그대로 들어간다(예: -는 바람에 → 「바람에」).
  · 능력: 연습 대사의 말하기 능력은 기본이 ko.speaking.explain(겪은 일과 그 까닭 말하기)이다. 까닭이 아니라 약속 · 대안 · 처리 안내를 하는 대사면 "능력": "ko.speaking.promise"처럼 맞는 ko.speaking.* 능력을 그 줄에 적는다.
  · 칸: id, grammar, 손님(cast 이름), data(A/B/menu — C 아님), 손님말, 뜻(손님말 영어), 말(학생 모범 대사, 해요체 또는 합쇼체), 모범뜻(영어), 명세, 반응(손님의 다음 말). 두 줄에 앞줄 {when, text}.
  · 명세: {to(손님의 cast to와 같게), minSyllables, keys:[{word, alts}], variants:[통째로 받을 다른 대사 1~2개], 필요하면 orderedPairs}. 아래 판정 규칙을 반드시 지킨다.
- cafe.close: {kind:"writing", ask, before, model, why} — 단원 문형이나 격식을 쓰는 짧은 고쳐 쓰기.
- measure.B · measure.C: 본보기와 같은 칸(id "<단원>-mb" · "<단원>-mc", 회차, grammar[단원 문형 id], 손님, data, 능력, 상황{ko,en,mn}, 손님말, 말, 모범뜻, 명세, formChecked, 그 밖의 메모 칸)에 더해 "wrong": 이 상황에서 가장 흔할 틀린 답 3~5개(자료와 반대 방향 · 다른 수치 · 다른 대상 · 부정을 바꾼 말). 판정기가 이 틀린 답을 확실한 통과로 세면 안 된다. 능력은 ko.speaking.explain · ko.speaking.purpose · ko.speaking.ask · ko.speaking.promise · ko.speaking.thank 가운데 맞는 것. 상황.ko는 답에 쓸 핵심 말을 미리 알려 주지 않는다(손님말에 이미 있는 말은 괜찮다). 측정 B는 원천 measure.B, 측정 C는 원천 measure.C 장면이고 C는 data "C"를 쓴다.
- club: 두 편(id "<단원>-c1" · "-c2", 주 1 · 2, 자료 A · B, topik "TII-W-51", skill "ko2.writing.sentence", ask, must 셋, ending "해요체", model 정확히 세 문장, reactions 3~5줄 — who는 cast에 있는 이름).
- writing: 원천 writing_spec 순서대로(id "<단원>-w1"…, 주, 자료, topik, course, ask, model). model 글자 수(띄어쓰기 포함, 줄바꿈 제외)가 min~max 안이고 모든 문장이 「-다.」로 끝나는 문어체다. 54번 글은 문단을 \\n\\n으로 나눈다. W5 서론 과제는 ask에 개요 짜기를 함께 시키고 model은 서론 문단만 쓴다.
- items: 원고 끝 "items" 칸에 문항 id 목록(묶음의 순서 그대로).

# 판정 규칙(드라마 판정기 — 명세가 지켜야 할 것)
- keys[].word는 모범 대사(말)에 글자 그대로 들어 있어야 한다. 빠지면 대사 목적이 무너지는 말(정보 · 목표 문형)만 핵심 말로 잡는다. 조사 · 군말 · 인사는 잡지 않는다.
- alts에는 같은 뜻 · 같은 높임의 흔한 바꿔 말하기를 넣는다(문형의 관련형, 숫자의 한글 읽기 「30명」→「삼십 명」「서른 명」, 「퍼센트 · % · 프로」). 다른 사실(반대 방향, 다른 수치, 다른 대상)은 절대 넣지 않는다.
- 핵심 말 word와 그 alts를 모두 지운 모범 대사는 확실한 통과가 되면 안 된다 — 그래서 한 대사의 핵심 말은 2~4개, 서로 겹치지 않게.
- minSyllables는 모범 대사 한글 음절 수보다 작게(대략 절반~2/3).
- variants는 같은 높임(모범이 해요체면 해요체 또는 합쇼체)의 자연스러운 다른 대사이고 모든 핵심 말(또는 그 alts)을 담는다.
- 이름(하린 등)은 핵심 말에 넣지 않는다.
- 측정 카드는 처음 보는 대사(free)라 핵심 말이 모두 들려야 확실한 통과다. 흔한 맞는 답이 확신 없음으로 빠지지 않게 alts를 넉넉히(본보기 U14 측정 B처럼 십여 개도 된다) 넣고, variants에 맞는 답 4~8개를 넣는다. 그러면서 wrong의 틀린 답은 확실한 통과가 되지 않게 한다(틀린 답이 바꾼 낱말이 alts에 들어가지 않게).
- 판정기는 숫자를 「숫자+붙은 꼬리」 덩이로 견주고, 늘다/줄다 · 많다/적다 · 오르다/내리다 · 크다/작다 · 높다/낮다 · 빠르다/느리다 · 아침/저녁 같은 반의어와 부정(안 · 못 · -지 않-)이 모범과 어긋나면 확실한 통과로 세지 않는다. 이 밖의 반대말(예: 일찍/늦게, 있다/없다를 뺀 다른 짝)은 판정기가 가르지 못하니, 측정 카드의 핵심 말에 그 정보를 직접 잡아 틀린 답이 빠지게 한다.

# 문항 묶음(items) 규칙
- schema "topik-item-1", batch "tii-<단원 소문자>", author "${MODEL} · topik-unit-draft · ${today()}", note(단원과 자료가 자체 창작 · 가상이라는 말), items 5개.
- 문항 칸은 본보기와 같다: id "tii-<단원>-001"…, rev 1, family(= id), exam "topik-ii", format "pbt", section, officialType(원천 topik_types 가운데 쓰기 유형을 뺀 것을 고루), targetGrade는 요청의 「이 단원의 targetGrade」 값(3급 단원은 3 — 어려우면 4, 4급 단원은 4 — 쉬우면 3), skillId(원천 skills 또는 그 유형에 맞는 TOPIK II 능력), difficulty 1~3, responseFormat "single-choice", set(같은 지문을 쓰는 문항만 {id:"tii-<단원>-s01", order}), passage(읽기)/script(듣기 — "남자: …\\n여자: …" 꼴, 숫자 · 시각은 읽는 대로 한글로), question, choices 넷, answer(0~3, 다섯 문항의 정답 자리를 고루), explanation{ko,en,mn}, choiceNotes 넷(ko), conceptIds [], audio(읽기는 null, 듣기는 {"file":"audio/<문항 id 또는 세트 id>.mp3","plays":<유형의 plays>,"status":"pending"} — 세트 문항은 같은 파일), origin "synk-original", reviewStatus "draft", review [].
- 요청에 함께 주는 「이 단원의 문항 유형 표」를 지킨다: skillId는 그 유형의 skills 가운데 하나, 유형에 set 칸이 있으면 그 문항은 같은 세트 자리(set 값이 같은 유형)의 다른 문항과 한 지문을 나누는 세트(둘 이상, set.order 1·2…)로만 쓴다. set 칸이 없는 유형은 set null.
- 해설은 한국어 · 영어 · 몽골어. 영어 · 몽골어 해설에서 「 」로 인용한 한국어에는 처음 나올 때 괄호로 뜻을 붙인다. 몽골어 해설은 자연스러운 몽골어로 쓴다.
- 정답이 하나뿐이고, 오답은 지문에 없는 정보나 거울 오답이 아니라 그럴듯하게 틀린 것. 공식 기출 · 교재 문장을 옮기지 않는다. 단원 사건 · 자료와 이어지는 자체 창작 글(학보 기사 · 안내문 · 대화 등)이다.

# 말투와 수준
- 학습자는 요청에 적은 급(「이 단원의 급」)의 문형을 익히는 중이다. 3급 단원은 낱말 · 문장을 3급 수준(일상 · 학교생활의 익숙한 말)으로 쉽게 쓰고, 원천에 idioms_note가 있으면 그 관용 표현 하나를 손님 · 선배 대사 한 줄과 읽기 21번 꼴 문항에 넣는다. 모범 대사는 카운터에서 실제로 할 법한 짧고 자연스러운 한국어(한 문장, 15~35음절 안팎). 지나치게 문어적인 말은 손님 대사에서 피하되, 원천 use가 「글 · 공식 설명」인 문형(으로 인하여 · -기에)은 공식 안내 · 설명 상황에 맞게 쓴다.
- 영어 뜻(뜻 · 모범뜻 · 상황.en)은 자연스러운 영어. 몽골어(상황.mn)는 자연스러운 몽골어.
- 문화 · 국적 · 성별 · 몸에 대한 편견이 없게.`;

function unitPrompt(id) {
  const unit = draftUnit(id);
  const layer = readJson('strata/topik-ii.grammar.json');
  const points = unit.grammar.map(g => layer.points.find(p => p[0] === g.id)).map(p => ({ id: p[0], form: p[1], related: p[2], level: p[3], category: p[4] }));
  const allTypes = readJson('strata/topik-types.json').types;
  const unitTypes = allTypes.filter(t => unit.topik_types.includes(t.id) && !t.id.startsWith('TII-W-'));
  const setMates = allTypes.filter(t => t.set && unitTypes.some(u => u.set === t.set) && !unitTypes.includes(t));
  const skeleton = read('docs/TOPIK_3to4급_뼈대_시안_20261102.md').split('\n').find(line => line.startsWith(`| ${unit.id} `)) || '';
  const parts = [`# 이번에 쓸 단원: ${unit.id} ${unit.title}`, '## 단원 원천(strata/topik-ii.units.draft.json)', JSON.stringify(unit, null, 1),
    `## 이 단원의 급: ${unit.level}급(${unit.semester === 'spring' ? '봄' : '가을'} 학기) — 학습자는 ${unit.level}급 문형을 익히는 중이다. 이 단원의 targetGrade: ${unit.level === 3 ? '3(어려우면 4)' : '4(쉬우면 3)'}`,
    `## 문형 층의 그 문형(국립국어원 등급 목록 ${unit.level}급, related는 관련형)`, JSON.stringify(points), `## 뼈대 ${unit.level === 3 ? '4-1' : '4-2'} 표의 그 줄`, skeleton,
    '## 이 단원의 문항 유형 표(strata/topik-types.json — 문항은 이 유형으로, set이 있는 유형은 같은 세트 자리 유형과 묶어서)', JSON.stringify(unitTypes),
    ...(setMates.length ? ['## 같은 세트 자리의 다른 유형(세트를 채울 때 쓸 수 있다)', JSON.stringify(setMates)] : [])];
  if (unit.course?.writing) {
    const writing = read('docs/온라인반_TOPIK4급/쓰기과제.md');
    for (const spec of unit.writing_spec.filter(s => s.course)) {
      const start = writing.indexOf(`<a id="${spec.course.toLowerCase()}"></a>`);
      if (start >= 0) parts.push(`## 온라인 반 ${spec.course}(짜임만 받고 주제는 이 단원 것으로)`, writing.slice(start, writing.indexOf('<a id=', start + 10) > 0 ? writing.indexOf('<a id=', start + 10) : start + 4000).slice(0, 4000));
    }
  }
  parts.push('위 규칙과 본보기대로 이 단원의 {"unit", "items"} JSON 하나만 내라.');
  return parts.join('\n\n');
}

function systemBlocks() {
  const ex = exemplar();
  const text = [RULES,
    '# 판정기 검수 기준(대사 칸 명세 검수가 이 원고에 쓰는 기준 — 명세를 쓸 때 함께 지킨다)', read('experiences/drama/review/rubric-spec-r6.md'),
    '# 문항 작성 기준', read('experiences/topik-items/작성기준.md'),
    '# 본보기 1 — U14 원고(experiences/topik-units/u14.json)', JSON.stringify(ex.unit, null, 1),
    '# 본보기 2 — U14 문항 묶음(experiences/topik-items/items/tii-u14.json, 검수 기록은 뺌)', JSON.stringify(ex.items, null, 1)].join('\n\n');
  // 단원마다 같은 앞부분 — 1시간 캐시로 일괄의 다른 요청이 읽는다.
  return [{ type: 'text', text, cache_control: { type: 'ephemeral', ttl: '1h' } }];
}

export function draftParams(id, { repair = null } = {}) {
  const messages = [{ role: 'user', content: unitPrompt(id) }];
  if (repair) messages.push({ role: 'assistant', content: repair.previous }, { role: 'user', content: repair.ask });
  return { model: MODEL, max_tokens: MAX_TOKENS, system: systemBlocks(), output_config: { effort: 'high' }, messages };
}

// ── 받은 글 다루기 ───────────────────────────────────────────────────
export function parseDraft(text) {
  const body = String(text).trim().replace(/^```(?:json)?\s*/, '').replace(/```\s*$/, '');
  const start = body.indexOf('{'), end = body.lastIndexOf('}');
  const json = JSON.parse(body.slice(start, end + 1));
  if (!json.unit || !json.items) throw new Error('unit · items 칸이 없다');
  return json;
}
const textOf = message => (message?.content || []).filter(b => b.type === 'text').map(b => b.text).join('');

async function writeDraft(id, draft, raw, { label }) {
  if (LOCKED.has(id)) throw new Error(`${id}는 쓰지 않는다(다른 세션의 원고)`);
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, `${id.toLowerCase()}-${label}.txt`), raw);
  // 고친 판에서는 이미 대사 칸 명세 검수를 통과한 줄(검수: "passed")을 앞 판 그대로 되살린다 — 고칠 필요 없는 줄이 바뀌어 통과가 풀리지 않게.
  if (label === 'fix' && fs.existsSync(unitFile(id))) {
    const before = JSON.parse(fs.readFileSync(unitFile(id), 'utf8'));
    const kept = [];
    const frames = draft.unit.cafe?.frames || [];
    for (const row of before.cafe?.frames || []) {
      if (row.검수 !== 'passed') continue;
      const i = frames.findIndex(f => f.id === row.id);
      if (i >= 0) { frames[i] = row; kept.push(row.id); }
    }
    for (const key of ['B', 'C']) if (before.measure?.[key]?.검수 === 'passed' && draft.unit.measure) { draft.unit.measure[key] = before.measure[key]; kept.push(before.measure[key].id); }
    if (fs.existsSync(itemFile(id))) {
      const oldItems = JSON.parse(fs.readFileSync(itemFile(id), 'utf8')).items || [];
      const list = draft.items.items || [];
      const { contentHash } = await import('../experiences/topik-items/validate.mjs');
      for (const item of oldItems) {
        const i = list.findIndex(x => x.id === item.id);
        if (i < 0) continue;
        if (item.reviewStatus === 'ai-reviewed') { list[i] = item; kept.push(item.id); continue; }
        // 검수에 걸린(held) 문항을 고쳤으면 판(rev)을 올리고 앞 검수 계보를 이어 붙인다 — 작성 기준 「내용을 고치면 rev를 올리고 다시 받는다」.
        if ((item.review || []).length) {
          const changed = contentHash({ ...list[i], rev: item.rev }) !== contentHash(item);
          list[i] = { ...list[i], rev: changed ? item.rev + 1 : item.rev, family: item.family, review: item.review, reviewStatus: changed ? 'draft' : item.reviewStatus };
        }
      }
    }
    if (kept.length) console.log(`${id}: 검수를 통과한 ${kept.length}줄은 앞 판 그대로 둠`);
  }
  const problems = [...await checkUnitContent(draft.unit, draftUnit(id)), ...await checkUnitItems(draft.items, draft.unit)];
  fs.writeFileSync(unitFile(id), JSON.stringify(draft.unit, null, 2) + '\n');
  fs.writeFileSync(itemFile(id), JSON.stringify(draft.items, null, 2) + '\n');
  console.log(`${id}: ${path.relative(root, unitFile(id))} · ${path.relative(root, itemFile(id))} 씀 — 점검 ${problems.length ? `걸림 ${problems.length}` : '통과'}`);
  for (const p of problems) console.log('  · ' + p);
  return problems;
}

function usd(n) { return `$${n.toFixed(4)}`; }

// ── 명령 ────────────────────────────────────────────────────────────
async function send(ids, { direct, repairs = null }) {
  const label = repairs ? 'fix' : 'draft';
  const reqs = ids.map(id => ({ custom_id: `${id.toLowerCase()}-${label}`, params: draftParams(id, { repair: repairs?.[id] }) }));
  if (direct) {
    let total = 0;
    for (const { custom_id, params } of reqs) {
      const id = custom_id.split('-')[0].toUpperCase();
      // 긴 출력이라 시간 제한을 넉넉히 — 시간 초과는 청구됐을 수 있어 클로드키.js가 다른 키로 넘기지 않는다.
      const { 응답, 키이름 } = await 클로드.보내기(params, { 용도: 'topik-unit-draft', 한도키제외: true, 시간제한: 1800000 });
      const cost = 클로드.추정USD(MODEL, 응답.usage) ?? 0;
      total += cost;
      console.log(`${id}: 키 ${키이름} · 입력 ${응답.usage.input_tokens}+캐시 ${응답.usage.cache_read_input_tokens || 0}/${응답.usage.cache_creation_input_tokens || 0} · 출력 ${응답.usage.output_tokens} · ${usd(cost)} · ${응답.stop_reason}`);
      if (응답.stop_reason !== 'end_turn') throw new Error(`${id}: 끝나지 않았다(${응답.stop_reason})`);
      await writeDraft(id, parseDraft(textOf(응답)), textOf(응답), { label });
    }
    console.log(`쓴 크레딧 어림 합계(Claude, 일반 요금): ${usd(total)}`);
    return;
  }
  const { 배치id, 키이름 } = await 클로드.배치보내기(reqs, { 용도: 'topik-unit-draft', 한도키제외: true });
  fs.mkdirSync(outDir, { recursive: true });
  const state = path.join(outDir, `${new Date().toISOString().replace(/[:.]/g, '-')}-${label}.json`);
  fs.writeFileSync(state, JSON.stringify({ 배치id, 키이름, ids, label, at: new Date().toISOString() }, null, 2));
  console.log(`일괄 ${배치id}(키 ${키이름}) 보냄 — ${ids.join(', ')}. 상태 ${path.relative(root, state)}\n  받기: node tools/topik-unit-draft.mjs 받기`);
}

async function receive(stateFile) {
  const files = fs.existsSync(outDir) ? fs.readdirSync(outDir).filter(f => f.endsWith('.json')).sort() : [];
  const file = stateFile || (files.length ? path.join(outDir, files.at(-1)) : null);
  if (!file) throw new Error('받을 상태 파일이 없다');
  const state = JSON.parse(fs.readFileSync(file, 'utf8'));
  const batch = await 클로드.배치보기(state.배치id, state.키이름);
  if (batch.processing_status !== 'ended') { console.log(`${state.배치id}: ${batch.processing_status} ${JSON.stringify(batch.request_counts)}`); return; }
  const { 결과, 합계 } = await 클로드.배치결과(state.배치id, state.키이름, { 용도: 'topik-unit-draft' });
  for (const r of 결과) {
    const id = r.custom_id.split('-')[0].toUpperCase();
    if (r.result.type !== 'succeeded') { console.log(`${id}: ${r.result.type} ${JSON.stringify(r.result.error || '')}`); continue; }
    const m = r.result.message, raw = textOf(m);
    console.log(`${id}: 출력 ${m.usage.output_tokens} · ${m.stop_reason}`);
    if (m.stop_reason !== 'end_turn') { fs.mkdirSync(outDir, { recursive: true }); fs.writeFileSync(path.join(outDir, `${r.custom_id}.txt`), raw); continue; }
    try { await writeDraft(id, parseDraft(raw), raw, { label: state.label }); }
    catch (e) { fs.writeFileSync(path.join(outDir, `${r.custom_id}.txt`), raw); console.log(`${id}: JSON을 읽지 못했다 — ${e.message}`); }
  }
  console.log(`쓴 크레딧 어림(Claude, 일괄 반값): ${usd(합계.추정USD)} · 요청 ${합계.요청} · 성공 ${합계.성공}`);
}

async function check(ids) {
  let bad = 0;
  for (const id of ids) {
    const content = JSON.parse(fs.readFileSync(unitFile(id), 'utf8'));
    const items = JSON.parse(fs.readFileSync(itemFile(id), 'utf8'));
    const problems = [...await checkUnitContent(content, draftUnit(id)), ...await checkUnitItems(items, content)];
    console.log(`${id}: ${problems.length ? `걸림 ${problems.length}` : '통과'}`);
    for (const p of problems) console.log('  · ' + p);
    bad += problems.length;
  }
  return bad;
}

/** 대사 칸 명세 검수 묶음(output/topik-review/<이름>)에서 통과하지 못한 줄의 두 검수 의견과 고칠 것을 줄 id를 붙여 글로 뽑는다. */
export function reviewNotes(name) {
  const dir = path.join(root, 'output/topik-review', name);
  const packet = JSON.parse(fs.readFileSync(path.join(dir, 'packet.json'), 'utf8'));
  const merged = JSON.parse(fs.readFileSync(path.join(dir, 'merged.json'), 'utf8'));
  const rows = merged.items || merged, out = [];
  for (const unit of packet.units) {
    const r = rows[unit.ref];
    // 한쪽 결과가 빠진 줄(incomplete)도 다른 쪽의 고침 의견은 넘긴다.
    if (!r || r.outcome === 'pass') continue;
    for (const stage of ['claude', 'argon', 'judge']) {
      const v = r[stage];
      if (!v || v.verdict === 'pass') continue;
      const id = unit.id ?? unit.key;
      out.push(`${id} [${stage} ${v.verdict}] ${String(v.notes || v.reason || '').replace(/\s+/g, ' ')}`);
      for (const fix of v.fixes || []) out.push(`${id}   고칠 것: ${fix}`);
    }
  }
  return out.join('\n');
}

async function repair(ids, { direct, notesFile, reviews = [] }) {
  const notes = [notesFile ? fs.readFileSync(notesFile, 'utf8') : '', ...reviews.map(reviewNotes)].join('\n');
  const repairs = {};
  for (const id of ids) {
    const content = JSON.parse(fs.readFileSync(unitFile(id), 'utf8'));
    const items = JSON.parse(fs.readFileSync(itemFile(id), 'utf8'));
    const problems = [...await checkUnitContent(content, draftUnit(id)), ...await checkUnitItems(items, content)];
    const mine = notes.split('\n').filter(line => line.includes(id) || line.includes(id.toLowerCase())).join('\n');
    if (!problems.length && !mine) { console.log(`${id}: 고칠 것 없음`); continue; }
    repairs[id] = { previous: JSON.stringify({ unit: content, items }), ask: [
      '위 초안을 기계 점검과 검수에 돌렸더니 아래가 걸렸다. 걸린 곳을 모두 고치고, 걸리지 않은 줄은 되도록 그대로 두어 {"unit","items"} JSON 전체를 다시 내라(설명 없이 JSON만). 「선택:」 지적은 판단해서 받아들이고, 능력 꼬리표 지적은 그 줄에 "능력" 칸을 달아 고친다. 문법 꼬리표를 TOPIK II 읽기 문법에 잇는 지적은 원고 밖(말하기 지도)의 일이니 원고에서 고치지 않는다.',
      problems.length ? '## 기계 점검\n' + problems.map(p => '- ' + p).join('\n') : '', mine ? '## 검수 지적\n' + mine : ''].filter(Boolean).join('\n\n') };
  }
  if (Object.keys(repairs).length) await send(Object.keys(repairs), { direct, repairs });
}

function estimate(ids) {
  for (const id of ids) {
    const params = draftParams(id);
    const chars = JSON.stringify(params).length;
    console.log(`${id}: 요청 약 ${chars.toLocaleString()}자 · 어림 ${usd(클로드.요청어림USD(params))}(일반 요금 상한 어림, 일괄은 그 절반 안팎)`);
  }
}

export async function main(argv = process.argv.slice(2)) {
  const [cmd, ...rest] = argv;
  const flag = name => rest.includes(name);
  const value = name => { const i = rest.indexOf(name); return i >= 0 ? rest[i + 1] : null; };
  const ids = rest.filter((a, i) => /^U\d{2}$/i.test(a) && !['--지적', '--검수'].includes(rest[i - 1])).map(a => a.toUpperCase());
  if (cmd === '보내기') return send(ids, { direct: flag('--바로') });
  if (cmd === '받기') return receive(rest[0] && !rest[0].startsWith('--') ? path.resolve(rest[0]) : null);
  if (cmd === '점검') { const bad = await check(ids); process.exitCode = bad ? 1 : 0; return; }
  if (cmd === '고치기') return repair(ids, { direct: flag('--바로'), notesFile: value('--지적'), reviews: rest.flatMap((a, i) => rest[i - 1] === '--검수' ? [a] : []) });
  if (cmd === '어림') return estimate(ids);
  console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').filter(l => l.startsWith('//')).slice(0, 12).join('\n'));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(e => { console.error(e.message); process.exitCode = 1; });
}
