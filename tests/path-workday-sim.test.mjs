// 가치 경영 체험(experiences/path-vr/workday/sim)의 규격 검사, 시나리오 두 벌, 결정론적 엔진, 고용주 기록 분리, 서버 경계를 본다.
//   node --test tests/path-workday-sim.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { readFileSync, existsSync, mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { FORBIDDEN_RECORD_WORDS as JOB_WORDS } from '../experiences/path-vr/workday/engine/job-schema.mjs';
import { RECORD_NOTICE } from '../experiences/path-vr/workday/engine/record.mjs';
import { BLOCKED_ENTITY_PATTERNS as TOOL_PATTERNS } from '../tools/path일터현장/schema.mjs';
import { BLOCKED_ENTITY_PATTERNS, FORBIDDEN_RECORD_WORDS, HINT_LANGUAGES, MIRROR_RULES, OFFICIAL_ALLOWED_TERMS, PHONE_PATTERN, josa, simTexts, stripContacts, textProblems, validateSimJob, wholeTerm } from '../experiences/path-vr/workday/sim/sim-schema.mjs';
import { buildEmployerRecord, cleanSelfText, createSimSession, employerRecordLines, mirrorRule, resolveMirrorProfile } from '../experiences/path-vr/workday/sim/sim-engine.mjs';
import { CAMERA_YAW, FLOOR_COLORS } from '../experiences/path-vr/workday/sim/sim-stage3d.mjs';
import { checkedFiles, createServer, publicFiles, SIM_PUBLIC, workdayRealityFiles, workdaySimDataFiles } from '../experiences/path-vr/server.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PATH_VR = path.join(ROOT, 'experiences', 'path-vr');
const SIM = path.join(PATH_VR, 'workday', 'sim');
const JOB_IDS = ['hotel-front', 'trade-office'];
const read = (file) => JSON.parse(readFileSync(file, 'utf8'));
const simJob = (id) => read(path.join(SIM, 'data', `${id}.json`));
const clone = (value) => JSON.parse(JSON.stringify(value));
const has = (errors, piece) => errors.some((error) => error.includes(piece));

// ---------- 규격 검사 ----------
test('검사기는 장면표와 같은 금지 낱말 목록과 같은 상호 차단 목록을 쓴다', () => {
  assert.equal(FORBIDDEN_RECORD_WORDS, JOB_WORDS);
  assert.deepEqual([...FORBIDDEN_RECORD_WORDS], ['추천', '적합', '합격', '검증', '보장', '점수', '등급']);
  // 브라우저용 목록은 구형 Safari 때문에 후방 탐색을 쓰지 않아 정규식 글자는 다르다. 대신 같은 이름표와 같은 판정을 맞대 본다.
  assert.deepEqual(BLOCKED_ENTITY_PATTERNS.map(({ label, re }) => [label, re.flags]), TOOL_PATTERNS.map(({ label, re }) => [label, re.flags]));
  const probes = ['힐튼 프런트', 'Hilton desk', '이비스 앰배서더', '이비스', '스이비스 카페', 'ibis hotel', '라마다 호텔', '부라마다 시장', 'Ramada', '롯데호텔', '(주)무역상사', '㈜한빛', '삼성전자', 'LG전자', 'CJ대한통운', '산하정보기술', '우리 동네 호텔', '시티 호텔 프런트', 'Courtyard', 'courtyard garden', 'conrad'];
  for (const probe of probes) assert.deepEqual(BLOCKED_ENTITY_PATTERNS.map(({ re }) => re.test(probe)), TOOL_PATTERNS.map(({ re }) => re.test(probe)), probe);
});

test('정상 시나리오는 통과하고, 금지 낱말은 막되 allowedTerms의 제도명 전체만 예외로 둔다', () => {
  const data = simJob('hotel-front');
  assert.deepEqual(validateSimJob(data).errors, []);
  const bad = clone(data); bad.acts[0].dilemma.quote = '이건 합격 기준이에요';
  assert.ok(has(validateSimJob(bad).errors, '「합격」'));
  const graded = clone(data); graded.mirrorProfiles[0].summary = '오늘 점수는 높아요';
  assert.ok(has(validateSimJob(graded).errors, '「점수」'));
  const allowed = clone(data); allowed.careerTower[3].peakExtension = '호텔업 등급결정 요령과 고용추천 제도는 공식 안내로 확인해요.';
  assert.deepEqual(validateSimJob(allowed).errors, []);
  const noTerms = clone(allowed); delete noTerms.allowedTerms;
  assert.ok(has(validateSimJob(noTerms).errors, '「등급」'));
  assert.ok(has(validateSimJob(noTerms).errors, '「추천」'));
  const bare = clone(data); bare.allowedTerms = ['등급'];
  assert.ok(has(validateSimJob(bare).errors, '제도명 전체'));
});

test('공식 제도명 목록과 정확히 같은 낱말만 예외로 두고, 금지 낱말보다 길기만 한 말은 거절한다', () => {
  assert.deepEqual([...OFFICIAL_ALLOWED_TERMS], ['고용추천', '호텔업 등급결정 요령']);
  assert.equal(wholeTerm('고용추천'), true);
  assert.equal(wholeTerm('호텔업 등급결정 요령'), true);
  for (const term of ['합격 보장', '추천서', '점수표', '등급']) assert.equal(wholeTerm(term), false, term);
  const data = simJob('hotel-front');
  const sneaky = clone(data); sneaky.allowedTerms = [...data.allowedTerms, '합격 보장']; sneaky.acts[0].dilemma.quote = '합격 보장이 돼요';
  const errors = validateSimJob(sneaky).errors;
  assert.ok(has(errors, 'allowedTerms: 「합격 보장」'), errors.join('\n'));
  assert.ok(has(errors, '「합격」을 쓰지 않아요'), '예외로 받지 않았으니 본문의 금지 낱말도 그대로 걸린다');
});

test('금지 낱말 안내는 받침에 맞는 조사를 쓴다', () => {
  assert.deepEqual(textProblems('합격과 점수와 등급과 추천'), ['「추천」을 쓰지 않아요', '「합격」을 쓰지 않아요', '「점수」를 쓰지 않아요', '「등급」을 쓰지 않아요']);
  assert.equal(josa('손님 안심', '이', '가'), '손님 안심이');
  assert.equal(josa('바이어 신뢰', '이', '가'), '바이어 신뢰가');
  assert.equal(josa('거래 정확도', '이', '가'), '거래 정확도가');
});

test('필수 키 누락, 4막과 4층 불일치, 지표 범위를 잡아낸다', () => {
  const data = simJob('trade-office');
  const noHeadline = clone(data); delete noHeadline.valueProposition.headline;
  assert.ok(has(validateSimJob(noHeadline).errors, 'valueProposition.headline'));
  const noHint = clone(data); delete noHint.valueProposition.hints.mn;
  assert.ok(has(validateSimJob(noHint).errors, 'valueProposition.hints.mn'));
  const noDisclaimer = clone(data); delete noDisclaimer.disclaimer;
  assert.ok(has(validateSimJob(noDisclaimer).errors, 'disclaimer'));
  const threeActs = clone(data); threeActs.acts.pop();
  assert.ok(has(validateSimJob(threeActs).errors, '막은 정확히 4개'));
  const swapped = clone(data); swapped.acts[1].floor = 3;
  assert.ok(has(validateSimJob(swapped).errors, 'acts[1].floor'));
  const fiveFloors = clone(data); fiveFloors.careerTower.push({ ...fiveFloors.careerTower[3], floor: 5 });
  assert.ok(has(validateSimJob(fiveFloors).errors, '정확히 4층'));
  const lowPeak = clone(data); lowPeak.careerTower[3].isPeak = false;
  assert.ok(has(validateSimJob(lowPeak).errors, 'careerTower[3].isPeak'));
  const over = clone(data); over.metrics[0].start = 101;
  assert.ok(has(validateSimJob(over).errors, 'metrics[0].start'));
  const under = clone(data); under.metrics[2].start = -1;
  assert.ok(has(validateSimJob(under).errors, 'metrics[2].start'));
  const twoColors = clone(data); twoColors.metrics[1].colorKey = 'customer';
  assert.ok(has(validateSimJob(twoColors).errors, 'colorKey 「trust」'));
  const noOverreach = clone(data); noOverreach.acts[2].dilemma.options[2].stance = 'value';
  assert.ok(has(validateSimJob(noOverreach).errors, '「overreach」 선택지가 빠졌어요'));
  const trigger = clone(data); trigger.recovery.triggerBelow = 30;
  assert.ok(has(validateSimJob(trigger).errors, 'recovery.triggerBelow'));
  const weak = clone(data); weak.recovery.options = weak.recovery.options.map((option) => ({ ...option, delta: { focus: 10 } }));
  assert.ok(has(validateSimJob(weak).errors, '18 이상'));
  const rules = clone(data); rules.mirrorProfiles[1].rule = 'balanced';
  assert.ok(has(validateSimJob(rules).errors, '「value-guardian」 규칙'));
});

test('특정 상호, 이메일, 전화번호를 막는다', () => {
  const data = simJob('hotel-front');
  for (const [text, piece] of [['힐튼 프런트처럼 해요', '글로벌 호텔 브랜드'], ['롯데호텔 사례예요', '국내 호텔 브랜드'], ['(주)무역상사 바이어', '법인 표기'], ['연락은 desk@example.com', '이메일'], ['전화 02-1234-5678로 주세요', '전화번호']]) {
    const bad = clone(data); bad.acts[1].task.note = text;
    assert.ok(has(validateSimJob(bad).errors, piece), text);
  }
});

const PHONES = ['+82 10-1234-5678', '+82-10-1234-5678', '+821012345678', '(02) 123-4567', '+84 90-123-4567', '+976 9911-2233', '010-1234-5678', '1588-1234'];
test('국제 표기와 괄호 지역번호 전화번호도 검사기와 본인 입력 정리에서 모두 막고, 날짜와 금액은 그대로 둔다', () => {
  const data = simJob('trade-office');
  for (const phone of PHONES) {
    const bad = clone(data); bad.acts[0].task.note = `연락은 ${phone}로 주세요`;
    assert.ok(has(validateSimJob(bad).errors, '전화번호'), phone);
    const cleaned = cleanSelfText(`연락 ${phone} 주세요`, 100);
    assert.equal(cleaned, '연락 주세요', phone);
  }
  for (const safe of ['2026-12-06', '3,000만~4,000만 원대', '1,200 CTNS', '8516.71', '30,000원', '14:20', '+12 회복']) {
    const ok = clone(data); ok.acts[0].task.note = `확인한 값: ${safe}`;
    assert.deepEqual(validateSimJob(ok).errors, [], safe);
    assert.equal(cleanSelfText(`값 ${safe}`, 100), `값 ${safe}`, safe);
  }
});

test('괄호 국가번호, 베트남과 몽골 번호, 빈칸 섞인 구분자, 하이픈 경계, 구분자 없는 대표번호도 막는다', () => {
  const data = simJob('trade-office');
  for (const phone of ['(+82) 10-1234-5678', '(+84) 90-123-4567', '(+976) 9911-2233', '82-10-1234-5678', '84 912 345 678', '976 9911 2233', '0912 345 678', '0912.345.678', '0912-345-678', '9911 2233', '9911-2233', '99112233', '010 - 1234 - 5678', '+82 (0)10 1234 5678', '15881234', '16441234']) {
    assert.ok(PHONE_PATTERN.test(`연락 ${phone} 주세요`), phone);
    const bad = clone(data); bad.acts[0].task.note = `연락은 ${phone}로 주세요`;
    assert.ok(has(validateSimJob(bad).errors, '전화번호'), phone);
    assert.equal(cleanSelfText(`연락 ${phone} 주세요`, 100), '연락 주세요', phone);
    assert.equal(cleanSelfText(`연락:${phone}`, 100), '연락:', `붙여 쓴 ${phone}`);
  }
  for (const [raw, expected] of [['TEL-010-1234-5678', 'TEL-'], ['연락처-010-1234-5678', '연락처-'], ['010-1234-5678-', '-'], ['9911 2233 원하시면 연락 주세요', '원하시면 연락 주세요'], ['9911-2233 개인 번호', '개인 번호']]) {
    assert.ok(PHONE_PATTERN.test(raw), raw);
    assert.equal(cleanSelfText(raw, 100), expected, raw);
  }
});

test('연도, 금액 범위, 날짜는 번호로 보지 않는다', () => {
  const data = simJob('trade-office');
  for (const safe of ['1998-2003', '월 1800-2000 달러', '2026-12-06', '7000-8000 달러', '2026.12.06', '1,020 CTNS(박스)', '9,000원']) {
    assert.equal(PHONE_PATTERN.test(safe), false, safe);
    const ok = clone(data); ok.acts[0].task.note = `확인한 값: ${safe}`;
    assert.deepEqual(validateSimJob(ok).errors, [], safe);
    assert.equal(cleanSelfText(`값 ${safe}`, 100), `값 ${safe}`, safe);
    assert.equal(stripContacts(safe), safe, safe);
  }
});

test('지운 자리에서 새로 붙은 번호와 금지 낱말도 몇 겹이든 남지 않는다', () => {
  assert.equal(cleanSelfText('연락 010-12합격34-5678 주세요', 100), '연락 주세요');
  assert.equal(cleanSelfText('합합격격 다짐', 100), '다짐');
  assert.equal(cleanSelfText('합합합격격격', 100), '');
  assert.equal(cleanSelfText('합'.repeat(7) + '격'.repeat(7) + ' 다짐', 100), '다짐');
  assert.equal(cleanSelfText('추추천천 받고 싶어요', 100), '받고 싶어요');
  assert.equal(cleanSelfText('메일 me@exa합격mple.com 남겨요', 100), '메일 남겨요');
});

test('브라우저가 읽는 검사기와 엔진은 구형 Safari가 못 읽는 후방 탐색 문법을 쓰지 않는다', () => {
  for (const name of ['sim-schema.mjs', 'sim-engine.mjs', 'sim-app.mjs', 'sim-stage3d.mjs', 'sim-audio.mjs']) assert.ok(!readFileSync(path.join(SIM, name), 'utf8').includes('(?<'), name);
  for (const { re } of BLOCKED_ENTITY_PATTERNS) assert.ok(!re.source.includes('(?<'), re.source.slice(0, 30));
  assert.ok(!PHONE_PATTERN.source.includes('(?<'));
});

// ---------- 시나리오 두 벌 ----------
for (const id of JOB_IDS) {
  test(`${id}: 시나리오가 검사를 통과하고 실측 자료와 같은 직종이며 4개 언어 도움말을 다 갖췄다`, () => {
    const data = simJob(id);
    assert.deepEqual(validateSimJob(data).errors, []);
    assert.equal(data.jobId, id);
    const reality = read(path.join(PATH_VR, 'workday', 'reality', `${id}.json`));
    assert.equal(reality.jobId, id);
    assert.equal(data.acts.length, 4);
    assert.equal(data.acts.map((act) => [act.task, act.dilemma]).flat().length, 8);
    assert.deepEqual(data.acts.map((act) => act.lighting), ['morning', 'rush', 'night', 'peak']);
    const hinted = [data.valueProposition, ...data.metrics, ...data.careerTower, ...data.acts.flatMap((act) => [act.task, act.dilemma, ...act.task.options, ...act.dilemma.options])];
    for (const item of hinted) for (const code of HINT_LANGUAGES) assert.ok(item.hints?.[code]?.trim(), `${code} 도움말`);
    assert.deepEqual([data.disclaimer.notice1, data.disclaimer.notice2], [...RECORD_NOTICE]);
  });

  test(`${id}: 가치를 지키는 선택에도 현실의 대가(내 에너지 감소)가 따라온다`, () => {
    for (const act of simJob(id).acts) {
      const value = act.dilemma.options.find((option) => option.stance === 'value');
      assert.ok(value.delta.energy <= -8, `${act.id} value energy ${value.delta.energy}`);
      const shortcut = act.dilemma.options.find((option) => option.stance === 'shortcut');
      assert.ok(shortcut.delta.trust < 0 && shortcut.delta.customer < 0, `${act.id} shortcut`);
    }
  });
}

test('화면 고정 문구와 코드에 금지 낱말, 상호, 연락처가 없고 CSP를 지킨다', () => {
  for (const name of ['index.html', 'sim-app.mjs', 'sim-stage3d.mjs', 'sim-audio.mjs', 'sim-engine.mjs']) {
    const text = readFileSync(path.join(SIM, name), 'utf8');
    assert.deepEqual(textProblems(text), [], name);
  }
  const html = readFileSync(path.join(SIM, 'index.html'), 'utf8');
  assert.match(html, /<meta name="synk-visit-scope" content="excluded">/);
  for (const tag of html.match(/<script\b[^>]*>/g) || []) assert.match(tag, /\bsrc="\.\/sim-app\.mjs"/, '인라인 스크립트 없음');
  assert.doesNotMatch(html, /<script\b[^>]*>\s*[^<\s]/);
  assert.doesNotMatch(html, /\son[a-z]+\s*=/i, 'onclick 같은 속성 없음');
  assert.doesNotMatch(html, /https?:\/\//, '외부 요청 없음');
  for (const href of ['href="../"', 'href="./"', 'href="../../interview/film/rehearsal.html"', '../../assets/logo-path-320.webp']) assert.ok(html.includes(href), href);
  assert.ok(existsSync(path.join(PATH_VR, 'interview', 'film', 'rehearsal.html')), '면접 연습 링크가 가리키는 파일이 있다');
  const css = readFileSync(path.join(SIM, 'sim.css'), 'utf8');
  assert.doesNotMatch(css, /https?:\/\/|@import/);
  for (const font of ['SUIT.woff2', 'InterTight.woff2', 'DMMono.woff2']) assert.ok(css.includes(`../../assets/${font}`), font);
  assert.doesNotMatch(css, /text-decoration:\s*underline/);
  for (const name of ['sim-app.mjs', 'sim-stage3d.mjs', 'sim-audio.mjs', 'sim-engine.mjs', 'sim-schema.mjs']) assert.doesNotMatch(readFileSync(path.join(SIM, name), 'utf8'), /https?:\/\/(?!www\.w3\.org\/2000\/svg)/, name);
});

test('3층과 에너지 색은 모든 작은 글자에서 WCAG AA 대비를 넘는 같은 색이다', () => {
  assert.equal(FLOOR_COLORS[2], '#8a5508');
  assert.match(readFileSync(path.join(SIM, 'sim.css'), 'utf8'), /--energy:\s*#8a5508;/);
  assert.match(readFileSync(path.join(SIM, 'sim-app.mjs'), 'utf8'), /energy:\s*'#8a5508'/);
  const lum = (hex) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
  for (const bg of ['#f7f7f4', '#ffffff']) assert.ok(ratio('#8a5508', bg) >= 4.5, bg);
});

test('승진 카드의 흰 글자와 압박 꼬리표 글자는 바탕 위에서 WCAG AA를 넘는다', () => {
  const css = readFileSync(path.join(SIM, 'sim.css'), 'utf8');
  const lum = (hex) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
  const mix = (a, b, t) => `#${[1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * t + parseInt(b.slice(i, i + 2), 16) * (1 - t)).toString(16).padStart(2, '0')).join('')}`;
  assert.match(css, /\.promote \.impact div \{ background: rgba\(17, 17, 17, \.24\); \}/);
  assert.match(css, /\.promote \.impact dt \{ color: #ffffff; opacity: 1; \}/);
  assert.match(css, /\.promote \.gloss \{ color: #ffffff; opacity: 1; \}/);
  for (const floor of FLOOR_COLORS.slice(1)) {
    assert.ok(ratio('#ffffff', mix('#111111', floor, 0.24)) >= 7, `승진 칸 ${floor}`);
    assert.ok(ratio('#ffffff', floor) >= 4.5, `승진 카드 ${floor}`);
  }
  const warn = /--warn:\s*(#[0-9a-f]{6});/i.exec(css)?.[1];
  assert.equal(warn, '#b92d1f');
  assert.ok(ratio(warn, mix(warn, '#ffffff', 0.09)) >= 5.1, '압박 꼬리표');
});

test('화면은 일터마다 적은 글을 따로 두고, 소리는 단추로만 켜며, 진행 카드와 기록 칸을 바르게 그린다', () => {
  const app = readFileSync(path.join(SIM, 'sim-app.mjs'), 'utf8');
  assert.match(app, /store\.read\('self:name'\)/);
  assert.match(app, /store\.(?:read|write)\(`self:\$\{(?:id|app\.jobId)\}`/);
  assert.ok(!/store\.write\('self', /.test(app), '모든 일터가 같은 칸을 쓰지 않는다');
  assert.match(app, /app\.self = readSelf\(id\);/);
  assert.match(app, /createSimAudio\(\{ muted: true \}\)/);
  assert.ok(!/addEventListener\('(?:pointerdown|keydown)'/.test(app), '다른 곳을 눌러 몰래 소리를 켜지 않는다');
  assert.match(app, /if \(key === playCardKey/);
  assert.match(app, /h\('div', \{ class: 'self-field' \}, h\('label', \{ for: /);
  assert.ok(!/h\('label'[^;]*role: 'status'/.test(app));
  assert.match(app, /restored\.phase === 'summary' \? 4 : restored\.phase === 'promote' \? restored\.floor \+ 1 : restored\.floor/);
  const erase = app.slice(app.indexOf('function eraseDevice()'), app.indexOf('// ---------- VR 보드'));
  assert.match(erase, /store\.clear\(\);/);
  assert.match(erase, /app\.self = \{ \.\.\.EMPTY_SELF \};/);
  assert.match(erase, /focusPhase\(\);/);
  assert.match(erase, /scrollIntoView/);
  assert.match(readFileSync(path.join(SIM, 'sim-audio.mjs'), 'utf8'), /승진: 네 음 차임/);
});

test('시나리오의 시각은 한국어 12시간제로 적고, 무역 실무의 맞는 답은 한 자리에 몰리지 않는다', () => {
  for (const id of JOB_IDS) for (const { where, value } of simTexts(simJob(id))) assert.doesNotMatch(value, /(?:^|\D)(1[3-9]|2[0-3])시/, `${id} ${where}: ${value}`);
  const trade = simJob('trade-office');
  const spots = trade.acts.map((act) => act.task.options.findIndex((option) => option.correct));
  assert.ok(new Set(spots).size >= 2, spots.join(','));
  assert.ok(spots.some((spot) => spot !== 0));
  for (const id of JOB_IDS) assert.deepEqual(simJob(id).recovery.options.find((option) => option.id === 'push-alone').delta, { focus: 12, energy: -4 });
});

/** 자바스크립트 원문에서 주석을 건너뛰고 따옴표와 백틱 안의 글만 모은다. 화면에 나오는 글은 모두 이 안에 있다. */
function jsStrings(source) {
  const out = [];
  let i = 0;
  while (i < source.length) {
    const c = source[i], d = source[i + 1];
    if (c === '/' && d === '/') { i = source.indexOf('\n', i); if (i < 0) break; continue; }
    if (c === '/' && d === '*') { i = source.indexOf('*/', i + 2); if (i < 0) break; i += 2; continue; }
    if (c === "'" || c === '"' || c === '`') {
      let j = i + 1, buf = '';
      while (j < source.length && source[j] !== c) { if (source[j] === '\\') { buf += source[j + 1]; j += 2; continue; } buf += source[j]; j++; }
      out.push(buf); i = j + 1; continue;
    }
    i++;
  }
  return out;
}
/** index.html에서 주석, 스크립트, 스타일을 빼고 사람이 읽는 글(텍스트와 읽히는 속성)만 모은다. */
function htmlTexts(html) {
  const bare = html.replace(/<!--[\s\S]*?-->/g, '').replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, '');
  const attrs = [...bare.matchAll(/\s(?:aria-label|alt|title|placeholder|content)="([^"]*)"/g)].map((m) => m[1]);
  return [...bare.replace(/<[^>]+>/g, '\n').split('\n').map((line) => line.trim()).filter(Boolean), ...attrs];
}

test('화면에 나오는 글에 가운뎃점과 줄표를 쓰지 않는다(주석은 보지 않는다)', () => {
  const shown = [];
  for (const id of JOB_IDS) for (const { where, value } of simTexts(simJob(id))) shown.push([`${id} ${where}`, value]);
  for (const value of htmlTexts(readFileSync(path.join(SIM, 'index.html'), 'utf8'))) shown.push(['index.html', value]);
  for (const name of ['sim-app.mjs', 'sim-engine.mjs', 'sim-stage3d.mjs']) for (const value of jsStrings(readFileSync(path.join(SIM, name), 'utf8'))) shown.push([name, value]);
  assert.ok(shown.some(([, value]) => value === '소리 켜기'), '화면 문자열을 실제로 모았다');
  assert.ok(shown.some(([, value]) => value.includes('가치 경영')), 'index.html 글을 모았다');
  for (const [where, value] of shown) assert.doesNotMatch(value, /[·—]/, `${where}: ${value}`);
  // 주석 속 가운뎃점은 화면에 나오지 않으니 걸지 않는다.
  assert.deepEqual(jsStrings("// 호텔 · 무역\nconst a = '호텔과 무역';"), ['호텔과 무역']);
});

test('무대 시점 이동은 12도 안쪽이다', () => {
  assert.ok(Math.max(...CAMERA_YAW) - Math.min(...CAMERA_YAW) <= 12);
});

// ---------- 엔진 ----------
/** 4막을 끝까지 돈다. tasks는 'correct' 또는 'wrong', stances는 막마다 고를 태도, recovery는 수습 선택지 id. */
function play(job, { stances, tasks = 'correct', recovery = 'ask-senior', minutes = 4 } = {}) {
  let clock = Date.UTC(2026, 11, 6, 1, 0, 0);
  const session = createSimSession(job, { now: () => clock });
  const log = [];
  assert.equal(session.start(), true);
  const settle = () => { while (session.state.phase === 'recovery') { log.push({ act: session.state.actIndex, metric: session.state.recoveryMetric }); session.chooseRecovery(recovery); session.next(); } };
  for (let index = 0; index < 4; index++) {
    const act = job.acts[index];
    const option = act.task.options.find((item) => item.correct === (tasks === 'correct'));
    assert.equal(session.chooseTask(option.id), true);
    session.next(); settle();
    assert.equal(session.state.phase, 'dilemma');
    if (index === 3) clock += minutes * 60000;
    assert.equal(session.chooseDilemma(act.dilemma.options.find((item) => item.stance === stances[index]).id), true);
    session.next(); settle();
    if (index < 3) { assert.equal(session.state.phase, 'promote'); session.next(); assert.equal(session.state.floor, index + 2); }
  }
  assert.equal(session.state.phase, 'summary');
  return { session, log };
}

test('거울 규칙은 데이터와 무관하게 정해진 순서로 정한다', () => {
  assert.equal(mirrorRule([60, 60, 60], { value: 2, shortcut: 2, overreach: 0 }), 'balanced');
  assert.equal(mirrorRule([59, 90, 90], { value: 2, shortcut: 2, overreach: 0 }), 'value-guardian');
  assert.equal(mirrorRule([10, 10, 10], { value: 3, shortcut: 0, overreach: 1 }), 'value-guardian');
  assert.equal(mirrorRule([90, 90, 90], { value: 1, shortcut: 3, overreach: 0 }), 'speed-pragmatist');
  assert.equal(mirrorRule([90, 90, 90], { value: 0, shortcut: 2, overreach: 2 }), 'speed-pragmatist');
  assert.equal(mirrorRule([90, 90, 90], { value: 1, shortcut: 0, overreach: 3 }), 'empathy-overreach');
  assert.equal(mirrorRule([90, 90, 90], { value: 1, shortcut: 1, overreach: 1 }), 'value-guardian');
  assert.deepEqual([...MIRROR_RULES], ['balanced', 'value-guardian', 'speed-pragmatist', 'empathy-overreach']);
});

for (const id of JOB_IDS) {
  test(`${id}: 네 가지 전략으로 4막을 끝까지 돌면 네 가지 거울이 모두 정확히 나온다`, () => {
    const job = simJob(id);
    const cases = [
      [['value', 'value', 'value', 'value'], 'value-guardian'],
      [['shortcut', 'shortcut', 'shortcut', 'shortcut'], 'speed-pragmatist'],
      [['overreach', 'overreach', 'overreach', 'overreach'], 'empathy-overreach'],
      [['value', 'shortcut', 'value', 'shortcut'], 'balanced'],
      // 동률: 가치와 과잉이 2대 2이고 에너지가 60 아래면 가치 쪽, 지름길과 과잉이 2대 2면 지름길 쪽이다.
      [['value', 'value', 'overreach', 'overreach'], 'value-guardian'],
      [['shortcut', 'overreach', 'shortcut', 'overreach'], 'speed-pragmatist'],
    ];
    const seen = new Set();
    for (const [stances, rule] of cases) {
      const { session } = play(job, { stances });
      const profile = resolveMirrorProfile(session.state, job);
      assert.equal(profile.rule, rule, stances.join(','));
      assert.equal(session.mirror().id, profile.id);
      seen.add(profile.rule);
      for (const value of Object.values(session.state.metrics)) assert.ok(Number.isInteger(value) && value >= 0 && value <= 100);
    }
    assert.deepEqual([...seen].sort(), [...MIRROR_RULES].sort());
  });
}

/** 첫 막의 실무 결과로 지표를 원하는 자리에 놓는 시험용 직종. */
function tuned(starts, taskDelta, dilemmaDelta = { customer: 0 }) {
  const job = clone(simJob('hotel-front'));
  job.metrics.forEach((metric) => { metric.start = starts[metric.id]; });
  for (const act of job.acts) {
    for (const option of act.task.options) option.delta = { ...taskDelta };
    for (const option of act.dilemma.options) option.delta = { ...dilemmaDelta };
  }
  return job;
}
const firstTask = (session, job) => { session.start(); session.chooseTask(job.acts[0].task.options[0].id); };

test('수습은 지표가 25일 때 걸리지 않고 24일 때 걸린다', () => {
  const at25 = tuned({ customer: 33, trust: 70, energy: 70 }, { customer: -8 });
  const s25 = createSimSession(at25); firstTask(s25, at25);
  assert.equal(s25.state.metrics.customer, 25);
  assert.equal(s25.state.recoveryPending, null);
  s25.next(); assert.equal(s25.state.phase, 'dilemma');

  const at24 = tuned({ customer: 33, trust: 70, energy: 70 }, { customer: -9 });
  const s24 = createSimSession(at24); firstTask(s24, at24);
  assert.equal(s24.state.metrics.customer, 24);
  assert.equal(s24.state.recoveryPending, 'customer');
  s24.next();
  assert.equal(s24.state.phase, 'recovery');
  assert.equal(s24.state.recoveryMetric, 'customer');
  s24.chooseRecovery('breathe-checklist');
  assert.equal(s24.state.metrics.customer, 42);
  assert.equal(s24.state.phase, 'recovery-result');
  s24.next(); assert.equal(s24.state.phase, 'dilemma');
});

test('여러 지표가 함께 떨어지면 가장 낮은 하나로 한 번만, 같으면 앞 순서로 건다', () => {
  const lowest = tuned({ customer: 30, trust: 28, energy: 70 }, { customer: -6, trust: -6 });
  const a = createSimSession(lowest); firstTask(a, lowest);
  assert.equal(a.state.recoveryPending, 'trust');
  a.next(); a.chooseRecovery('push-alone'); a.next();
  assert.equal(a.state.recoveryCountTotal, 1);
  assert.equal(a.state.phase, 'dilemma');

  const tie = tuned({ customer: 30, trust: 30, energy: 70 }, { customer: -6, trust: -6 });
  const b = createSimSession(tie); firstTask(b, tie);
  assert.equal(b.state.recoveryPending, 'customer');
});

test('수습은 한 막에 한 번, 한 판에 두 번까지이고 그 뒤에는 낮아도 다음 단계로 간다', () => {
  const job = tuned({ customer: 30, trust: 70, energy: 70 }, { customer: -8 }, { customer: -4 });
  const session = createSimSession(job); session.start();
  const phases = [];
  for (let index = 0; index < 4; index++) {
    session.chooseTask(job.acts[index].task.options[0].id); session.next();
    if (session.state.phase === 'recovery') { phases.push(`task-${index}`); session.chooseRecovery('push-alone'); session.next(); }
    assert.equal(session.state.phase, 'dilemma');
    session.chooseDilemma(job.acts[index].dilemma.options[0].id); session.next();
    if (session.state.phase === 'recovery') { phases.push(`dilemma-${index}`); session.chooseRecovery('push-alone'); session.next(); }
    if (index < 3) { assert.equal(session.state.phase, 'promote'); session.next(); assert.equal(session.state.recoveryUsedInAct, 0); }
  }
  assert.deepEqual(phases, ['task-0', 'task-1']);
  assert.equal(session.state.recoveryCountTotal, 2);
  assert.ok(session.state.metrics.customer < 25, '여전히 낮아도 끝까지 진행했다');
  assert.equal(session.state.phase, 'summary');
});

test('지표는 0부터 100까지의 정수로 묶인다', () => {
  const up = tuned({ customer: 95, trust: 98, energy: 99 }, { customer: 40, trust: 100, energy: 7 });
  const a = createSimSession(up); firstTask(a, up);
  assert.deepEqual(a.state.metrics, { customer: 100, trust: 100, energy: 100 });
  assert.deepEqual(a.state.deltas, { customer: 5, trust: 2, energy: 1 });
  const down = tuned({ customer: 5, trust: 3, energy: 70 }, { customer: -100, trust: -40 });
  const b = createSimSession(down); firstTask(b, down);
  assert.equal(b.state.metrics.customer, 0);
  assert.equal(b.state.metrics.trust, 0);
});

test('틀린 실무는 막마다 한 번 다시 고를 수 있고, 고른 틀린 답은 닫힌다', () => {
  const job = simJob('hotel-front');
  const session = createSimSession(job); session.start();
  const wrong = job.acts[0].task.options.find((option) => !option.correct);
  session.chooseTask(wrong.id);
  assert.equal(session.retryTask(), true);
  assert.equal(session.chooseTask(wrong.id), false);
  session.chooseTask(job.acts[0].task.options.find((option) => option.correct).id);
  assert.equal(session.retryTask(), false);
  assert.equal(session.state.history.filter((row) => row.kind === 'task').length, 1);
  assert.equal(session.state.history[0].tries, 2);
});

test('틀린 답으로 걸린 수습은 다시 골라 25 이상으로 되살아나면 비워지고 바로 갈림길로 간다', () => {
  const job = clone(simJob('hotel-front'));
  job.metrics.find((metric) => metric.id === 'trust').start = 33;
  for (const option of job.acts[0].task.options) option.delta = option.correct ? { trust: 6 } : { trust: -10 };
  const session = createSimSession(job); session.start();
  session.chooseTask(job.acts[0].task.options.find((option) => !option.correct).id);
  assert.equal(session.state.metrics.trust, 23);
  assert.equal(session.state.recoveryPending, 'trust');
  assert.equal(session.retryTask(), true);
  assert.equal(session.state.recoveryPending, null);
  session.chooseTask(job.acts[0].task.options.find((option) => option.correct).id);
  assert.equal(session.state.metrics.trust, 29);
  assert.equal(session.state.recoveryPending, null);
  session.next();
  assert.equal(session.state.phase, 'dilemma');
  assert.equal(session.state.recoveryCountTotal, 0);

  // 다시 골라도 25 아래면 수습이 다시 걸린다.
  const still = clone(job);
  for (const option of still.acts[0].task.options) option.delta = option.correct ? { trust: 1 } : { trust: -10 };
  const again = createSimSession(still); again.start();
  again.chooseTask(still.acts[0].task.options.find((option) => !option.correct).id);
  again.retryTask();
  again.chooseTask(still.acts[0].task.options.find((option) => option.correct).id);
  assert.equal(again.state.metrics.trust, 24);
  assert.equal(again.state.recoveryPending, 'trust');
});

for (const id of JOB_IDS) {
  test(`${id}: 혼자 버티기 수습도 위험 지표가 에너지일 때 순 변화가 0보다 크다`, () => {
    const job = clone(simJob(id));
    job.metrics.forEach((metric) => { metric.start = metric.id === 'energy' ? 30 : 70; });
    for (const act of job.acts) for (const option of act.task.options) option.delta = { energy: -8 };
    const session = createSimSession(job); session.start();
    session.chooseTask(job.acts[0].task.options[0].id);
    assert.equal(session.state.recoveryPending, 'energy');
    session.next();
    const before = session.state.metrics.energy;
    session.chooseRecovery('push-alone');
    assert.ok(session.state.metrics.energy - before > 0, `${before} -> ${session.state.metrics.energy}`);
    assert.equal(session.state.deltas.energy, 8);
  });
}

test('저장한 진행을 되살리고, 꼴이 다른 저장본은 버린다', () => {
  const job = simJob('trade-office');
  const a = createSimSession(job); a.start(); a.chooseTask(job.acts[0].task.options[0].id);
  const saved = clone(a.state);
  const b = createSimSession(job);
  assert.equal(b.restore(saved), true);
  assert.equal(b.state.phase, 'task-result');
  assert.equal(b.state.last.option.id, job.acts[0].task.options[0].id);
  assert.equal(createSimSession(job).restore({ ...saved, jobId: 'hotel-front' }), false);
  assert.equal(createSimSession(job).restore({ ...saved, phase: 'nowhere' }), false);
});

test('깨진 수습과 승진 저장본은 되살리지 않고, 태도 횟수와 닫힌 답은 꼴을 바로잡는다', () => {
  const job = simJob('hotel-front');
  const a = createSimSession(job); a.start();
  const saved = clone(a.state);
  const last = job.acts.length - 1;
  const b = createSimSession(job);
  assert.equal(b.restore({ ...saved, phase: 'recovery', recoveryMetric: 'nowhere' }), false);
  assert.equal(b.restore({ ...saved, phase: 'recovery', recoveryMetric: null }), false);
  assert.equal(b.restore({ ...saved, phase: 'promote', actIndex: last }), false);
  assert.equal(b.state.phase, 'intro', '거절한 저장본은 지금 상태를 건드리지 않는다');
  assert.equal(createSimSession(job).restore({ ...saved, phase: 'recovery', recoveryMetric: job.metrics[0].id }), true);
  assert.equal(createSimSession(job).restore({ ...saved, phase: 'promote', actIndex: last - 1 }), true);
  const c = createSimSession(job);
  assert.equal(c.restore({ ...saved, stanceCounts: { value: -3, shortcut: 1.5, overreach: '2', extra: 9 }, disabledTaskOptions: ['a', 3, null, 'b'] }), true);
  assert.deepEqual(c.state.stanceCounts, { value: 0, shortcut: 0, overreach: 0 });
  assert.deepEqual(c.state.disabledTaskOptions, ['a', 'b']);
  const d = createSimSession(job);
  assert.equal(d.restore({ ...saved, stanceCounts: 'broken', disabledTaskOptions: 'x' }), true);
  assert.deepEqual(d.state.stanceCounts, { value: 0, shortcut: 0, overreach: 0 });
  assert.deepEqual(d.state.disabledTaskOptions, []);
});

test('결과 카드를 되살릴 때 같은 막의 같은 종류 기록만 찾는다', () => {
  const job = simJob('hotel-front');
  const a = createSimSession(job); a.start();
  a.chooseTask(job.acts[0].task.options.find((option) => option.correct).id);
  const saved = clone(a.state);
  // 실무 기록만 있는 막에서 갈림길 결과를 되살리려 하면 실무 선택지를 잘못 붙이지 않고 다음 단계로 넘긴다.
  const b = createSimSession(job);
  assert.equal(b.restore({ ...saved, phase: 'dilemma-result' }), true);
  assert.notEqual(b.state.phase, 'dilemma-result');
  assert.equal(b.state.last, null);
  const c = createSimSession(job);
  assert.equal(c.restore(saved), true);
  assert.equal(c.state.last.kind, 'task');
});

// ---------- 고용주 기록 한 장 ----------
for (const id of JOB_IDS) {
  test(`${id}: 고용주 기록에는 지표 숫자, 변화량, 태도 거울, 금지 낱말이 없고 사실과 본인 입력만 있다`, () => {
    const job = simJob(id);
    const { session } = play(job, { stances: ['value', 'shortcut', 'value', 'shortcut'], minutes: 4 });
    const record = buildEmployerRecord(session.state, job, { name: '테스트 학생', hard: '야간 근무가 길 것 같아요', pledge: '교대 전에 확인 목록을 소리 내 읽을게요', date: '2026-12-06' });
    const lines = employerRecordLines(record);
    const text = lines.join('\n');
    const json = JSON.stringify(record);

    for (const key of ['metrics', 'deltas', 'stanceCounts', 'profile', 'mirror', 'stance', 'correct', 'consequenceTag']) assert.ok(!json.includes(`"${key}"`), key);
    for (const profile of job.mirrorProfiles) { assert.ok(!text.includes(profile.title), profile.title); assert.ok(!json.includes(profile.summary)); }
    for (const metric of job.metrics) assert.ok(!text.includes(metric.label), metric.label);
    assert.doesNotMatch(text, /[+\-−]\s?\d/, '변화량 표기 없음');
    for (const value of Object.values(session.state.metrics)) assert.doesNotMatch(text, new RegExp(`(?<![\\d,.])${value}(?![\\d,.])`), `지표 숫자 ${value}`);
    for (const sample of ['65', '78', '+12', '-8']) assert.ok(!lines.some((line) => new RegExp(`(?<![\\d,.])${sample.replace('+', '\\+')}(?![\\d,.])`).test(line)), sample);
    assert.deepEqual(textProblems(text, job.allowedTerms), []);
    for (const word of FORBIDDEN_RECORD_WORDS) assert.ok(!text.split('고용추천').join('').includes(word), word);

    assert.equal(record.workplace, job.title);
    assert.equal(record.date, '2026년 12월 6일');
    assert.equal(record.acts, '4막 가운데 4막');
    assert.equal(record.duration, '약 4분');
    assert.deepEqual(record.tasks, job.acts.map((act) => act.task.recordLabel));
    assert.deepEqual(record.dilemmas.map((row) => row.situation), job.acts.map((act) => act.dilemma.recordLabel));
    assert.deepEqual(record.dilemmas.map((row) => row.choice), [job.acts[0].dilemma.options.find((o) => o.stance === 'value').label, job.acts[1].dilemma.options.find((o) => o.stance === 'shortcut').label, job.acts[2].dilemma.options.find((o) => o.stance === 'value').label, job.acts[3].dilemma.options.find((o) => o.stance === 'shortcut').label]);
    assert.ok(text.includes('본인이 적음'));
    assert.ok(text.includes('테스트 학생') && text.includes('야간 근무가 길 것 같아요') && text.includes('교대 전에 확인 목록을 소리 내 읽을게요'));
    for (const notice of [job.disclaimer.notice1, job.disclaimer.notice2, job.disclaimer.reviewNote]) assert.ok(lines.includes(notice));
  });
}

test('본인이 적은 칸에서 연락처와 평가처럼 읽히는 낱말을 지우고 길이를 자른다', () => {
  assert.equal(cleanSelfText('제 점수는 높아요 me@example.com 010-1234-5678', 100), '제 는 높아요');
  assert.equal(Array.from(cleanSelfText('가'.repeat(300), 40)).length, 40);
  const job = simJob('hotel-front');
  const { session } = play(job, { stances: ['value', 'value', 'value', 'value'] });
  const text = employerRecordLines(buildEmployerRecord(session.state, job, { name: '합격 보장 학생', hard: '등급이 걱정돼요', pledge: '추천받고 싶어요' })).join('\n');
  for (const word of FORBIDDEN_RECORD_WORDS) assert.ok(!text.includes(word), word);
});

test('끝까지 가지 않은 판은 마친 막 수를 그대로 적는다', () => {
  const job = simJob('trade-office');
  const session = createSimSession(job); session.start();
  session.chooseTask(job.acts[0].task.options[0].id); session.next();
  session.chooseDilemma(job.acts[0].dilemma.options[0].id);
  const record = buildEmployerRecord(session.state, job, { date: '2026-12-06' });
  assert.equal(record.acts, '4막 가운데 1막');
  assert.equal(record.tasks.length, 1);
});

// ---------- 서버 ----------
function get(base, rawPath) {
  return new Promise((resolve, reject) => {
    const request = http.request(`${base}/`, { method: 'GET', path: rawPath }, (response) => { response.resume(); response.on('end', () => resolve(response.statusCode)); });
    request.on('error', reject); request.end();
  });
}

test('서버는 열린 직종의 검사 통과 파일만 열고, 그 밖의 경계는 404로 막는다', async (t) => {
  assert.deepEqual(await workdaySimDataFiles(), ['workday/sim/data/hotel-front.json', 'workday/sim/data/trade-office.json']);
  assert.deepEqual(await workdayRealityFiles(), ['workday/reality/hotel-front.json', 'workday/reality/trade-office.json']);
  const server = createServer({ port: 0 }); await server.start();
  t.after(() => new Promise((resolve) => { server.closeAllConnections(); server.close(resolve); }));
  const base = `http://127.0.0.1:${server.address().port}`;
  for (const ok of ['/workday/sim/', '/workday/sim/sim.css', '/workday/sim/sim-app.mjs', '/workday/sim/data/hotel-front.json', '/workday/sim/data/trade-office.json', '/workday/reality/hotel-front.json', '/workday/reality/trade-office.json', '/interview/film/rehearsal.html']) assert.equal(await get(base, ok), 200, ok);
  for (const blocked of ['/workday/reality/README.md', '/workday/reality/care-home.json', '/workday/sim/data/care-home.json', '/workday/docs/%EC%A7%84%ED%96%89%EA%B8%B0_%EC%84%A4%EA%B3%84.md', '/workday/sim/%2e%2e/server.mjs', '/workday/sim/%2e%2e/%2e%2e/server.mjs', '/workday/sim/data/']) assert.equal(await get(base, blocked), 404, blocked);
  const response = await fetch(`${base}/workday/sim/`);
  assert.match(response.headers.get('content-security-policy'), /script-src 'self' 'wasm-unsafe-eval'/);
  assert.match(await response.text(), /가치 경영 체험/);
});

test('checkedFiles는 검사가 예외를 던지는 파일만 빼고, 유효한 파일은 그대로 연다', async (t) => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'path-sim-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(path.join(root, 'workday', 'jobs'), { recursive: true });
  mkdirSync(path.join(root, 'workday', 'sim', 'data'), { recursive: true });
  // 실제 검사를 통과하는 시나리오 하나와, 검사기가 읽다가 예외를 던지는 파일 하나를 같은 폴더에 둔다.
  writeFileSync(path.join(root, 'workday', 'jobs', 'index.json'), JSON.stringify({ jobs: [{ id: 'hotel-front', status: 'open' }, { id: 'broken-job', status: 'open' }] }));
  writeFileSync(path.join(root, 'workday', 'sim', 'data', 'hotel-front.json'), JSON.stringify(simJob('hotel-front')));
  writeFileSync(path.join(root, 'workday', 'sim', 'data', 'broken-job.json'), JSON.stringify({ jobId: 'broken-job' }));
  let threw = 0;
  const check = (data) => { if (data.jobId === 'broken-job') { threw++; throw Error('검사기가 꼴을 읽다 멈춤'); } return validateSimJob(data); };
  assert.deepEqual(await checkedFiles(root, 'sim/data', check), ['workday/sim/data/hotel-front.json'], '유효한 파일은 남고 예외 파일만 빠진다');
  assert.equal(threw, 1, '예외 파일도 검사까지는 갔다');
  assert.deepEqual(await workdaySimDataFiles(root), ['workday/sim/data/hotel-front.json'], '실제 검사기는 꼴이 다른 파일을 거절만 하고 멈추지 않는다');
  const files = await publicFiles();
  assert.ok(files.includes('workday/sim/data/hotel-front.json'));
});

test('sim 모듈이 가져오는 모든 상대 경로 모듈이 공개 목록에 있다', async () => {
  const approved = new Set(await publicFiles());
  for (const file of SIM_PUBLIC) assert.ok(approved.has(file), file);
  const pattern = /(?:import|export)\s[^'"]*?from\s*['"](\.{1,2}\/[^'"]+)['"]|import\(\s*['"](\.{1,2}\/[^'"]+)['"]\s*\)|import\s*['"](\.{1,2}\/[^'"]+)['"]/g;
  const queue = ['sim-app.mjs', 'sim-stage3d.mjs', 'sim-engine.mjs', 'sim-schema.mjs', 'sim-audio.mjs'].map((name) => `workday/sim/${name}`);
  const visited = new Set();
  while (queue.length) {
    const file = queue.shift();
    if (visited.has(file)) continue;
    visited.add(file);
    assert.ok(approved.has(file), `공개 목록에 없음: ${file}`);
    const absolute = path.join(PATH_VR, file);
    assert.ok(existsSync(absolute), file);
    for (const match of readFileSync(absolute, 'utf8').matchAll(pattern)) {
      const spec = match[1] || match[2] || match[3];
      queue.push(path.posix.normalize(path.posix.join(path.posix.dirname(file), spec)));
    }
  }
  for (const needed of ['workday/engine/job-schema.mjs', 'vendor/three.module.js', 'vendor/three.core.js', 'xr.mjs']) assert.ok(visited.has(needed), needed);
  for (const file of visited) if (!file.startsWith('vendor/')) assert.ok(!readFileSync(path.join(PATH_VR, file), 'utf8').includes('(?<'), `후방 탐색 금지: ${file}`);
  const html = readFileSync(path.join(SIM, 'index.html'), 'utf8');
  for (const match of html.matchAll(/(?:src|href)="(\.{1,2}\/[^"]+)"/g)) {
    const target = path.posix.normalize(path.posix.join('workday/sim', match[1]));
    if (target.endsWith('/') || target === 'workday' || target === 'workday/sim') continue;
    assert.ok(approved.has(target), `index.html이 가리키는 파일: ${target}`);
  }
});
