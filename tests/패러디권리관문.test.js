'use strict';
// 패러디 권리 5중 점검기 — 판정 엔진 단위 시험 + CLI 회귀 시험.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { pathToFileURL } = require('node:url');

const ROOT = path.resolve(__dirname, '..');
const LIB = pathToFileURL(path.join(ROOT, 'tools', 'lib', '패러디권리규칙.mjs')).href;
const CLI = path.join(ROOT, 'tools', '패러디권리관문.mjs');
// GA15: UTF-8 BOM이 붙은 JSON도 모듈 로드 단계에서 읽는다.
const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, ''));
const GEODUN = readJson(path.join(ROOT, 'tools', 'lib', '거둔말.json'));
const NOW = new Date('2026-12-09T12:00:00+09:00');

let R;
test.before(async () => { R = await import(LIB); });

function goodMeta(over = {}) {
  return {
    title: '편의점 신메뉴 리뷰 패러디',
    description: '우리 가게 캐릭터가 신메뉴를 맛보는 짧은 영상이에요.',
    hashtags: ['#신메뉴', '#편의점'],
    captions: '오늘은 새로 나온 도시락을 먹어 볼게요',
    media: { audioSource: 'original_inhouse', videoSource: 'original_ai_generated', thirdPartyAudioSec: 0, thirdPartyVideoSec: 0, containsOriginalTrack: false, containsThirdPartyClip: false },
    similarityAudit: { melodyMaxScore: 0.12, sceneMaxScore: 0.2, passed: true, checkedAt: '2026-12-01', reviewer: '콘텐츠 검수 담당' },
    platforms: ['youtube', 'tiktok', 'meta'],
    aiDisclosure: { youtubeAlteredContent: true, tiktokAiGenerated: true, metaAiInfo: true, disclosureLabelVisible: true, c2paAttached: true },
    ...over,
  };
}
const evalMeta = (meta, opts = {}) => R.evaluateRights(meta, { banned: GEODUN, now: NOW, ...opts });
const layersFailed = (r) => r.layers.filter((l) => !l.passed).map((l) => l.id);

test('정상 메타는 5층 모두 통과', () => {
  const r = evalMeta(goodMeta());
  assert.equal(r.passed, true, JSON.stringify(r.violations));
  assert.equal(r.layers.length, 5);
  assert.ok(r.layers.every((l) => l.passed));
});

test('메타가 객체가 아니면 통과시키지 않는다', () => {
  for (const m of [null, [], 'x', 3]) assert.equal(evalMeta(m).passed, false);
});

test('1층: 출처 누락·제3자·드라마 클립·숫자 아닌 길이·boolean 아닌 포함 여부 차단', () => {
  const cases = [
    { audioSource: undefined }, { audioSource: 'third_party' }, { audioSource: 'original_song_clip' },
    { videoSource: 'third_party' }, { videoSource: 'drama_clip' }, { videoSource: 'mv_clip' }, { videoSource: undefined },
    { thirdPartyAudioSec: 1.5 }, { thirdPartyAudioSec: '0' }, { thirdPartyVideoSec: null },
    { containsOriginalTrack: 'false' }, { containsOriginalTrack: undefined }, { containsThirdPartyClip: 0 },
  ];
  for (const c of cases) {
    const m = goodMeta();
    Object.assign(m.media, c);
    for (const [k, v] of Object.entries(c)) if (v === undefined) delete m.media[k];
    const r = evalMeta(m);
    assert.deepEqual(layersFailed(r), ['원본미디어0'], JSON.stringify(c));
  }
  const r = evalMeta(goodMeta({ media: undefined }));
  assert.ok(layersFailed(r).includes('원본미디어0'));
});

test('정규화: NFKC·제로폭·소문자·압축·띄어쓰기', () => {
  const n = R.normalizeForRights('Ｂ\u200B.T_S  뉴·진/스!');
  assert.equal(n.compact, 'bts뉴진스');
  assert.equal(n.spaced, 'b t s 뉴 진 스');
});

test('2층: 우회 표기까지 가수명·작품명을 잡는다', () => {
  const hits = ['B.T.S 커버', '뉴 진 스 느낌', '오 징 어 게 임 패러디', 'Ｂ Ｔ Ｓ', '방\u200B탄소년단', 'N-C-T 안무', '#NewJeansStyle', 'squid-game 챌린지', 'ROSÉ 무대', 'Black Pink', '멋지다 연진아!', 'iu 노래', '더 글로리 명장면'];
  const matchers = R.buildProtectedMatchers();
  for (const t of hits) {
    const v = R.checkProtectedTerms([{ field: 'title', text: t }], matchers);
    assert.ok(v.length > 0, `놓침: ${t}`);
    assert.equal(v[0].layer, '작품인물명차단');
  }
});

test('2층: 짧은 영문 약어는 정상 영단어에서 오탐하지 않는다', () => {
  const words = 'active archive executive text medium gives drive creative I\'ve rose garden psychology function exotic nctx bitsy fiuu';
  const v = R.checkProtectedTerms([{ field: 'description', text: words }], R.buildProtectedMatchers());
  assert.deepEqual(v, []);
  const r = evalMeta(goodMeta({ description: words }));
  assert.equal(r.passed, true, JSON.stringify(r.violations));
});

test('2층: 로제 파스타 같은 일상 합성어는 두되 로제 단독은 막는다', () => {
  const m = R.buildProtectedMatchers();
  assert.deepEqual(R.checkProtectedTerms([{ field: 't', text: '로제 파스타 맛집' }], m), []);
  assert.ok(R.checkProtectedTerms([{ field: 't', text: '로제 무대 따라하기' }], m).length > 0);
});

test('2층: extraTerms로 편별 차단어를 더한다', () => {
  const r = evalMeta(goodMeta({ captions: '그 노래 가사 별빛이 내린다 따라 부르기' }), { extraTerms: ['별빛이 내린다', { term: 'Moonlight Sonata', kind: 'work' }] });
  assert.equal(r.passed, false);
  assert.ok(r.violations.some((x) => x.match === '별빛이 내린다'));
  const r2 = evalMeta(goodMeta({ title: 'moonlight-sonata 리믹스' }), { extraTerms: [{ term: 'Moonlight Sonata', kind: 'work' }] });
  assert.ok(r2.violations.some((x) => x.layer === '작품인물명차단'));
  assert.throws(() => R.buildProtectedMatchers(['']), TypeError);
});

test('2층: 해시태그·script·여러 자막 칸까지 검사한다', () => {
  assert.equal(evalMeta(goodMeta({ hashtags: ['#일상', '#블랙핑크'] })).passed, false);
  assert.equal(evalMeta(goodMeta({ script: '기생충 장면처럼' })).passed, false);
  assert.equal(evalMeta(goodMeta({ captions: ['괜찮아요', '아이유 노래'] })).passed, false);
});

test('SRT 파서: 순번·타임코드·태그를 걷고 대사만 남긴다', () => {
  const srt = '\uFEFF1\r\n00:00:01,000 --> 00:00:03,000\r\n<i>안녕하세요</i>\r\n\r\n2\r\n00:00:03,500 --> 00:00:05,000\r\n오늘의 메뉴는\r\n도시락이에요\r\n\r\n3\r\n00:00:06.000 --> 00:00:07.000\r\n10\r\n';
  assert.deepEqual(R.parseSrt(srt), ['안녕하세요', '오늘의 메뉴는 도시락이에요', '10']);
  assert.equal(R.looksLikeSrt(srt), true);
  const r = evalMeta(goodMeta({ captions: '1\n00:00:01,000 --> 00:00:02,000\n오징어 게임 하자\n' }));
  assert.ok(r.violations.some((x) => x.field === 'captions:1' && x.layer === '작품인물명차단'));
  const r2 = evalMeta(goodMeta(), { srtLines: ['좋아요', '미드저니로 만든 그림'] });
  assert.ok(r2.violations.some((x) => x.field === '자막파일:2' && x.layer === '금칙어및도구명'));
});

test('3층: 내부 AI 도구명 한·영을 막는다', () => {
  for (const t of ['시댄스로 만든 영상', '드 리 미 나', 'Made with Midjourney', 'kling 2.1', 'GPT-4 대본', 'gpt 5', 'ChatGPT', 'Claude가 썼어요', '일레븐랩스 목소리', 'eleven labs voice', 'Suno 음악']) {
    const v = R.checkBannedAndTools([{ field: 'description', text: t }], []);
    assert.ok(v.length > 0, `놓침: ${t}`);
  }
});

test('3층: sparkling·스파클링·정합성 같은 안전어는 통과', () => {
  const text = 'sparkling water 스파클링 음료 정합성 복합성 적합성 확인 supernova runways geminis';
  assert.deepEqual(R.checkBannedAndTools([{ field: 'description', text }], R.compileBannedPhrases(GEODUN)), []);
});

test('3층: 거둔말.json 정규식을 그대로 쓴다', () => {
  const r = evalMeta(goodMeta({ description: '오늘은 AI 감독이 찍었어요' }));
  assert.ok(r.violations.some((x) => x.layer === '금칙어및도구명' && x.match === 'AI 감독'));
  assert.throws(() => R.compileBannedPhrases({}), TypeError);
  assert.throws(() => R.compileBannedPhrases({ 말: [{ 꼴: '' }] }), TypeError);
});

test('4층: 유사도 누락·초과·비숫자·passed 아님·날짜 이상·검수자 없음 차단', () => {
  const base = goodMeta().similarityAudit;
  const cases = [
    null, {}, { ...base, melodyMaxScore: 0.36 }, { ...base, sceneMaxScore: NaN }, { ...base, sceneMaxScore: '0.1' },
    { ...base, melodyMaxScore: -0.1 }, { ...base, passed: 'true' }, { ...base, checkedAt: '2026-13-40' },
    { ...base, checkedAt: '어제' }, { ...base, checkedAt: '2026-12-25' }, { ...base, checkedAt: '2026-08-01' },
    { ...base, reviewer: '  ' }, { ...base, reviewer: undefined },
  ];
  for (const a of cases) {
    const r = evalMeta(goodMeta({ similarityAudit: a }));
    assert.deepEqual(layersFailed(r), ['유사성점검'], JSON.stringify(a));
  }
});

test('4층: 상한 조정과 경계값', () => {
  const m = goodMeta({ similarityAudit: { ...goodMeta().similarityAudit, melodyMaxScore: 0.35, checkedAt: '2026-09-11T09:00:00+09:00' } });
  assert.equal(evalMeta(m).passed, true);
  assert.equal(evalMeta(m, { threshold: 0.3 }).passed, false);
  assert.throws(() => evalMeta(m, { threshold: 1.5 }), RangeError);
});

test('5층: 플랫폼별 AI 표시와 화면 표시 문구', () => {
  assert.ok(layersFailed(evalMeta(goodMeta({ platforms: [] }))).includes('AI표시'));
  assert.ok(layersFailed(evalMeta(goodMeta({ platforms: undefined }))).includes('AI표시'));
  assert.ok(layersFailed(evalMeta(goodMeta({ platforms: ['youtube', 'x'] }))).includes('AI표시'));
  for (const k of ['youtubeAlteredContent', 'tiktokAiGenerated', 'metaAiInfo', 'disclosureLabelVisible']) {
    const m = goodMeta();
    m.aiDisclosure[k] = 'yes';
    assert.deepEqual(layersFailed(evalMeta(m)), ['AI표시'], k);
  }
  const yOnly = goodMeta({ platforms: ['youtube'], aiDisclosure: { youtubeAlteredContent: true, disclosureLabelVisible: true } });
  assert.equal(evalMeta(yOnly).passed, true);
  assert.ok(layersFailed(evalMeta(goodMeta({ aiDisclosure: undefined }))).includes('AI표시'));
});

test('5층: TikTok 대상인데 C2PA가 false면 경고만 남긴다', () => {
  const m = goodMeta();
  m.aiDisclosure.c2paAttached = false;
  const r = evalMeta(m);
  assert.equal(r.passed, true);
  assert.equal(r.warnings.length, 1);
  const m2 = goodMeta({ platforms: ['youtube'] });
  m2.aiDisclosure.c2paAttached = false;
  assert.equal(evalMeta(m2).warnings.length, 0);
});

// ── CLI ──
const TMP_DIRS = [];
process.on('exit', () => { for (const d of TMP_DIRS) fs.rmSync(d, { recursive: true, force: true }); });
function tmp() { const d = fs.mkdtempSync(path.join(os.tmpdir(), '패러디권리-')); TMP_DIRS.push(d); return d; }
function cli(args) { return spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8' }); }
function writeJson(dir, name, obj) { const p = path.join(dir, name); fs.writeFileSync(p, typeof obj === 'string' ? obj : JSON.stringify(obj)); return p; }

test('CLI: 통과 0 · 위반 2 · JSON 출력', () => {
  const d = tmp();
  const ok = cli(['--메타', writeJson(d, 'ok.json', goodMeta()), '--기준일', '2026-12-09', '--json']);
  assert.equal(ok.status, 0, ok.stdout + ok.stderr);
  const j = JSON.parse(ok.stdout);
  assert.equal(j.passed, true);
  assert.equal(j.layers.length, 5);
  const bad = cli(['--메타', writeJson(d, 'bad.json', goodMeta({ title: 'BTS 커버' })), '--기준일', '2026-12-09']);
  assert.equal(bad.status, 2);
  assert.match(bad.stdout, /작품인물명차단/);
  assert.match(bad.stdout, /판정: 차단/);
});

test('CLI: SRT 파일과 추가차단 파일을 합산 검사', () => {
  const d = tmp();
  const meta = writeJson(d, 'm.json', goodMeta());
  const srt = path.join(d, 'a.srt');
  fs.writeFileSync(srt, '1\n00:00:00,500 --> 00:00:02,000\n별빛이 내린다\n\n2\n00:00:02,000 --> 00:00:03,000\n안녕\n');
  const extra = writeJson(d, 'x.json', ['별빛이 내린다']);
  const r = cli(['--메타', meta, '--자막', srt, '--추가차단', extra, '--기준일', '2026-12-09', '--json']);
  assert.equal(r.status, 2);
  const j = JSON.parse(r.stdout);
  // GA8: 자막 파일이 하나면 예전 칸 이름(자막파일:N)을 그대로 쓴다.
  assert.ok(j.violations.some((x) => x.field === '자막파일:1'));
  const clean = cli(['--메타', meta, '--자막', srt, '--기준일', '2026-12-09']);
  assert.equal(clean.status, 0, clean.stdout);
});

test('CLI: 기준일로 90일 경과를 판정하고 유사도상한을 받는다', () => {
  const d = tmp();
  const meta = writeJson(d, 'm.json', goodMeta());
  assert.equal(cli(['--메타', meta, '--기준일', '2027-03-15']).status, 2);
  assert.equal(cli(['--메타', meta, '--기준일', '2026-12-09', '--유사도상한', '0.1']).status, 2);
  assert.equal(cli(['--메타', meta, '--기준일', '2026-12-01']).status, 0); // 점검 당일(한국 날짜) 통과
});

test('CLI: 인자·파일 오류는 1', () => {
  const d = tmp();
  const meta = writeJson(d, 'm.json', goodMeta());
  assert.equal(cli([]).status, 1);
  assert.equal(cli(['--메타']).status, 1);
  assert.equal(cli(['--메타', path.join(d, 'none.json')]).status, 1);
  assert.equal(cli(['--메타', writeJson(d, 'broken.json', '{ not json')]).status, 1);
  assert.equal(cli(['--메타', writeJson(d, 'arr.json', [])]).status, 1);
  assert.equal(cli(['--메타', meta, '--유사도상한', '2']).status, 1);
  assert.equal(cli(['--메타', meta, '--유사도상한', 'abc']).status, 1);
  assert.equal(cli(['--메타', meta, '--기준일', '2026-02-30']).status, 1);
  assert.equal(cli(['--메타', meta, '--모르는']).status, 1);
  assert.equal(cli(['--메타', meta, '--추가차단', writeJson(d, 'xo.json', { a: 1 })]).status, 1);
  assert.equal(cli(['--메타', meta, '--자막', path.join(d, 'none.srt')]).status, 1);
});


// ── GA2~GA10 회귀 ──
test('GA2: 한 큐 안 여러 줄 자막을 합쳐 작품명을 잡는다', () => {
  const srt = '1\n00:00:01,000 --> 00:00:02,000\n오징어\n게임\n\n2\n00:00:02,500 --> 00:00:03,000\n안녕\n';
  assert.deepEqual(R.parseSrt(srt), ['오징어 게임', '안녕']);
  const r = evalMeta(goodMeta(), { srtLines: R.parseSrt(srt) });
  assert.ok(r.violations.some((x) => x.field === '자막파일:1' && x.layer === '작품인물명차단'), JSON.stringify(r.violations));
  // 빈 줄 없이 다음 순번이 오거나 CR만 쓴 파일도 큐를 나눈다
  assert.deepEqual(R.parseSrt('1\r00:00:01,000 --> 00:00:02,000\r더\r글로리\r2\r00:00:03,000 --> 00:00:04,000\r끝\r'), ['더 글로리', '끝']);
});

test('GA2 CLI: 두 줄로 나뉜 작품명 자막 파일은 차단(2)', () => {
  const d = tmp();
  const srt = path.join(d, 'split.srt');
  fs.writeFileSync(srt, '1\n00:00:01,000 --> 00:00:02,000\n오징어\n게임\n');
  const r = cli(['--메타', writeJson(d, 'm.json', goodMeta()), '--자막', srt, '--기준일', '2026-12-09', '--json']);
  assert.equal(r.status, 2, r.stdout + r.stderr);
  assert.ok(JSON.parse(r.stdout).violations.some((x) => x.field === '자막파일:1' && x.match === '오징어게임'));
});

test('GA3: 자막 바이트를 BOM으로 풀고 널 문자가 남으면 던진다', () => {
  const body = '1\n00:00:01,000 --> 00:00:02,000\n블랙핑크 춤\n';
  const le = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(body, 'utf16le')]);
  const be = Buffer.concat([Buffer.from([0xfe, 0xff]), Buffer.from(body, 'utf16le').swap16()]);
  const u8 = Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(body, 'utf8')]);
  for (const b of [le, be, u8, Buffer.from(body, 'utf8')]) assert.equal(R.decodeTextBuffer(b), body);
  assert.throws(() => R.decodeTextBuffer(Buffer.from(body, 'utf16le')), TypeError); // BOM 없는 UTF-16
  assert.throws(() => R.decodeTextBuffer(Buffer.from([0x31, 0x00, 0x0a, 0x00, 0x00])), TypeError);
  assert.throws(() => R.decodeTextBuffer(Buffer.from([0xff, 0xfe, 0x41])), TypeError); // 홀수 바이트
});

test('GA3 CLI: UTF-16LE·UTF-16BE·UTF-8 BOM 자막도 검사하고, 깨진 파일은 1', () => {
  const d = tmp();
  const meta = writeJson(d, 'm.json', goodMeta());
  const body = '1\r\n00:00:01,000 --> 00:00:02,000\r\n블랙핑크 춤\r\n';
  const files = {
    'le.srt': Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(body, 'utf16le')]),
    'be.srt': Buffer.concat([Buffer.from([0xfe, 0xff]), Buffer.from(body, 'utf16le').swap16()]),
    'u8.srt': Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(body, 'utf8')]),
  };
  for (const [name, buf] of Object.entries(files)) {
    const p = path.join(d, name);
    fs.writeFileSync(p, buf);
    const r = cli(['--메타', meta, '--자막', p, '--기준일', '2026-12-09', '--json']);
    assert.equal(r.status, 2, `${name}: ${r.stdout}${r.stderr}`);
    assert.ok(JSON.parse(r.stdout).violations.some((x) => x.field === '자막파일:1' && x.match === '블랙핑크'), name);
  }
  const bin = path.join(d, 'bin.srt');
  fs.writeFileSync(bin, Buffer.from(body, 'utf16le')); // BOM 없는 UTF-16 → 널 문자
  const r = cli(['--메타', meta, '--자막', bin, '--기준일', '2026-12-09']);
  assert.equal(r.status, 1, r.stdout + r.stderr);
  assert.match(r.stderr, /널 문자|UTF-8/);
});

test('GA4: 문자열이 아닌 자막·해시태그·제목·설명·대본은 INVALID_TEXT_FIELD로 차단', () => {
  const cases = [
    { captions: [{ text: 'BTS' }] }, { captions: ['괜찮아요', 3] }, { captions: 42 }, { captions: { a: '블랙핑크' } },
    { hashtags: ['#일상', { tag: '#BTS' }] }, { hashtags: 7 }, { title: { ko: '제목' } }, { description: 3 }, { script: ['기생충'] },
  ];
  for (const c of cases) {
    const r = evalMeta(goodMeta(c));
    assert.equal(r.passed, false, JSON.stringify(c));
    assert.ok(r.violations.some((x) => x.code === 'INVALID_TEXT_FIELD' && x.layer === '작품인물명차단'), JSON.stringify(c));
  }
  assert.deepEqual(R.checkTextFieldTypes(goodMeta({ captions: null, script: undefined })), []);
});

test('GA5: 거둔말 목록을 명시했는데 null·배열·말 누락이면 던지고, CLI는 1', () => {
  for (const b of [null, [], {}, { 말: null }, { 말: 'x' }, { 말: [null] }, 'x', 3]) {
    assert.throws(() => R.evaluateRights(goodMeta(), { banned: b, now: NOW }), TypeError, JSON.stringify(b));
  }
  assert.equal(R.evaluateRights(goodMeta(), { banned: { 말: [] }, now: NOW }).passed, true); // 빈 목록은 명시해야 통과
  const d = tmp();
  const meta = writeJson(d, 'm.json', goodMeta());
  for (const [name, body] of [['null.json', 'null'], ['arr.json', '[]'], ['nomal.json', '{"x":1}']]) {
    const r = cli(['--메타', meta, '--거둔말', writeJson(d, name, body), '--기준일', '2026-12-09']);
    assert.equal(r.status, 1, `${name}: ${r.stdout}${r.stderr}`);
    assert.match(r.stderr, /거둔말/);
  }
  assert.equal(cli(['--메타', meta, '--거둔말', path.join(ROOT, 'tools', 'lib', '거둔말.json'), '--기준일', '2026-12-09']).status, 0);
});

test('GA6: 안전 합성어 예외는 내장 「로제」에만, 호출자가 더한 「로제 파스타」는 그대로 막는다', () => {
  assert.equal(R.normalizeForRights('로제 파스타').compact, '로제파스타');
  assert.deepEqual(R.checkProtectedTerms([{ field: 't', text: '로제 파스타 맛집' }], R.buildProtectedMatchers()), []);
  const v = R.checkProtectedTerms([{ field: 't', text: '로제 파스타 맛집' }], R.buildProtectedMatchers(['로제 파스타']));
  assert.ok(v.some((x) => x.match === '로제 파스타'), JSON.stringify(v));
  const r = evalMeta(goodMeta({ title: '로제파스타 레시피' }), { extraTerms: ['로제 파스타'] });
  assert.equal(r.passed, false);
});

test('GA7: 발음 구별 기호를 걷어 Pokémon 같은 추가 차단어를 잡는다', () => {
  assert.equal(R.normalizeForRights('Pokémon').lower, 'pokemon');
  assert.equal(R.normalizeForRights('한글은 그대로 Café').compact, '한글은그대로cafe');
  const m = R.buildProtectedMatchers(['Pokémon']);
  for (const t of ['포켓몬 Pokemon 카드', 'pokémon go', 'POKÉMON 리뷰', 'P.o.k.é.m.o.n']) {
    assert.ok(R.checkProtectedTerms([{ field: 't', text: t }], m).some((x) => x.layer === '작품인물명차단'), t);
  }
  assert.ok(R.checkProtectedTerms([{ field: 't', text: 'Rosé 무대' }], R.buildProtectedMatchers()).length > 0);
});

test('GA8: 카멜케이스·해시태그·구두점 우회는 잡고 일반 영단어 속 부분 문자열은 두지 않는다', () => {
  const m = R.buildProtectedMatchers();
  for (const t of ['#BTSCover', '#NewJeansStyle', 'B.T.S', 'b-t-s 안무', 'S.E.V.E.N.T.E.E.N', 'seventeen 무대', '#SquidGameChallenge', 'EXO_fan']) {
    assert.ok(R.checkProtectedTerms([{ field: 't', text: t }], m).length > 0, `놓침: ${t}`);
  }
  for (const t of ['The seventeenth customer', 'active archive executive text gives drive creative', 'seventeenths', 'newjeansy']) {
    assert.deepEqual(R.checkProtectedTerms([{ field: 't', text: t }], m), [], t);
  }
});

test('GA9: 달력에 없는 날짜는 자동 이월로 통과시키지 않는다', () => {
  for (const s of ['2026-11-31', '2026-02-29', '2026-02-30', '2026-04-31', '2026-11-31T10:00:00+09:00', '2026-12-01T24:00:00Z']) {
    assert.equal(R.parseIsoDate(s), null, s);
  }
  assert.ok(R.parseIsoDate('2028-02-29'));
  const r = evalMeta(goodMeta({ similarityAudit: { ...goodMeta().similarityAudit, checkedAt: '2026-11-31' } }));
  assert.deepEqual(layersFailed(r), ['유사성점검']);
  const d = tmp();
  const meta = writeJson(d, 'm.json', goodMeta());
  assert.equal(cli(['--메타', meta, '--기준일', '2026-11-31']).status, 1);
  assert.equal(cli(['--메타', meta, '--기준일', '2025-02-29']).status, 1);
});

test('GA10: 날짜만 적힌 점검일은 한국 날짜의 시작으로 읽어 당일 오전에도 미래가 아니다', () => {
  assert.equal(R.parseIsoDate('2026-12-09').toISOString(), '2026-12-08T15:00:00.000Z');
  assert.equal(R.parseIsoDate('2026-12-09T09:00:00').toISOString(), '2026-12-09T00:00:00.000Z'); // 시간대 없는 시각은 KST
  const morning = new Date('2026-12-09T08:00:00+09:00');
  const m = goodMeta({ similarityAudit: { ...goodMeta().similarityAudit, checkedAt: '2026-12-09' } });
  assert.equal(R.evaluateRights(m, { banned: GEODUN, now: morning }).passed, true);
  const before = new Date('2026-12-08T23:59:00+09:00');
  assert.deepEqual(layersFailed(R.evaluateRights(m, { banned: GEODUN, now: before })), ['유사성점검']);
});


// ── r2 회귀(GA5~GA12 · GB2 · GB4 · GB5) ──
test('r2 GA5: 연속 큐로 쪼갠 작품명도 이어 붙인 전체 자막으로 잡는다', () => {
  const fields = R.collectTextFields(goodMeta(), ['오징어', '게임 패러디']);
  assert.ok(fields.some((f) => f.field === '자막파일:전체' && f.text === '오징어 게임 패러디'));
  const r = evalMeta(goodMeta(), { srtLines: ['오징어', '게임 패러디'] });
  assert.ok(r.violations.some((x) => x.field === '자막파일:전체' && x.match === '오징어게임'), JSON.stringify(r.violations));
  const r2 = evalMeta(goodMeta({ captions: ['오늘은 오징어', '게임 패러디예요'] }));
  assert.ok(r2.violations.some((x) => x.field === 'captions:전체'), JSON.stringify(r2.violations));
  const srt = '1\n00:00:01,000 --> 00:00:02,000\n오징어\n\n2\n00:00:02,000 --> 00:00:03,000\n게임 패러디\n';
  assert.equal(evalMeta(goodMeta(), { srtLines: R.parseSrt(srt) }).passed, false);
});

test('r2 GA6: CP949·Windows-1252 자막은 대체 문자로 통과하지 않고 던지며 CLI는 1', () => {
  const cp949 = Buffer.from([0xbf, 0xc0, 0xc2, 0xa1, 0xbe, 0xee]); // 「오징어」 CP949
  const win1252 = Buffer.from('caf\xe9 r\xe9sum\xe9', 'latin1');
  for (const b of [cp949, win1252]) assert.throws(() => R.decodeTextBuffer(b), /UTF-8/);
  assert.equal(R.decodeTextBuffer(Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from('블랙핑크')])), '블랙핑크');
  const d = tmp();
  const meta = writeJson(d, 'm.json', goodMeta());
  const p = path.join(d, 'cp949.srt');
  fs.writeFileSync(p, Buffer.concat([Buffer.from('1\n00:00:01,000 --> 00:00:02,000\n'), cp949, Buffer.from('\n')]));
  const r = cli(['--메타', meta, '--자막', p, '--기준일', '2026-12-09']);
  assert.equal(r.status, 1, r.stdout + r.stderr);
  assert.match(r.stderr, /UTF-8/);
});

test('r2 GB5: CLI JSON(메타·추가차단·거둔말)도 엄격 UTF-8로 읽는다', () => {
  const d = tmp();
  const bad = path.join(d, 'bad.json');
  fs.writeFileSync(bad, Buffer.concat([Buffer.from('{"title":"'), Buffer.from([0xbf, 0xc0]), Buffer.from('"}')]));
  const meta = writeJson(d, 'm.json', goodMeta());
  for (const args of [['--메타', bad], ['--메타', meta, '--추가차단', bad], ['--메타', meta, '--거둔말', bad]]) {
    const r = cli([...args, '--기준일', '2026-12-09']);
    assert.equal(r.status, 1, args.join(' ') + r.stdout + r.stderr);
    assert.match(r.stderr, /UTF-8/);
  }
  const bom = path.join(d, 'bom.json');
  fs.writeFileSync(bom, Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(JSON.stringify(goodMeta()))]));
  assert.equal(cli(['--메타', bom, '--기준일', '2026-12-09']).status, 0);
});

test('r2 GA7: 단독 CR 줄끝 SRT도 판별·파싱한다', () => {
  const srt = '1\r00:00:01,000 --> 00:00:02,000\r<i>블랙핑크</i> 커버\r\r2\r00:00:02,000 --> 00:00:03,000\r안녕\r';
  assert.equal(R.looksLikeSrt(srt), true);
  assert.deepEqual(R.parseSrt(srt), ['블랙핑크 커버', '안녕']);
  const r = evalMeta(goodMeta({ captions: srt }));
  assert.ok(r.violations.some((x) => x.match === '블랙핑크'));
  assert.ok(!r.violations.some((x) => /00:00/.test(String(x.match))));
});

test('r2 GA8: 소문자 결합 해시태그는 잡고 일반 본문 영단어는 두지 않는다', () => {
  const m = R.buildProtectedMatchers();
  const hit = (field, text) => R.checkProtectedTerms([{ field, text }], m).length > 0;
  for (const t of ['#btscover', '#coverbts', '#ivefan', '#blackpinkcover', '#newjeansstyle', '#straykidsdance', '#jungkookedit', '#rosecover', '#seventeendance']) {
    assert.ok(hit('description', `오늘 영상 ${t}`), `놓침(본문): ${t}`);
    assert.ok(hit('hashtags[0]', t), `놓침(해시태그 칸): ${t}`);
  }
  assert.ok(hit('hashtags[1]', 'btscover')); // # 없이 적은 해시태그 칸
  for (const t of ['The seventeenth customer', 'active archive executive text gives drive creative', '#seventeenth', '#creative', '#live', '#active', '#distinct', '#tipsy', '#exotic', '#psychology', '#roses', '#rose', '#prose', '#illiterate', '#doubts', '#일상']) {
    assert.ok(!hit('description', t), `오탐(본문): ${t}`);
  }
  for (const t of ['#seventeenth', '#creative', '#live', '#rose']) assert.ok(!hit('hashtags[0]', t), `오탐(해시태그): ${t}`);
  assert.equal(evalMeta(goodMeta({ hashtags: ['#btscover'] })).passed, false);
  assert.equal(evalMeta(goodMeta({ description: 'The seventeenth customer gets a creative gift' })).passed, true);
});

test('r2 GA9: 호출자가 kind를 지정해 넘긴 「로제」에는 내장 안전 합성어를 쓰지 않는다', () => {
  assert.deepEqual(R.checkProtectedTerms([{ field: 't', text: '로제 파스타 맛집' }], R.buildProtectedMatchers()), []);
  const v = R.checkProtectedTerms([{ field: 't', text: '로제 파스타 맛집' }], R.buildProtectedMatchers([{ term: '로제', kind: 'artist' }]));
  assert.ok(v.some((x) => x.match === '로제'), JSON.stringify(v));
  assert.ok(R.buildProtectedMatchers([{ term: '로제', kind: 'artist' }]).at(-1)._fromExtra);
});

test('r2 GA10: banned를 빼면 3층 MISSING_BANNED_LIST로 막는다', () => {
  const r = R.evaluateRights(goodMeta(), { now: NOW });
  assert.equal(r.passed, false);
  assert.deepEqual(layersFailed(r), ['금칙어및도구명']);
  assert.ok(r.violations.some((x) => x.code === 'MISSING_BANNED_LIST'));
  assert.equal(R.evaluateRights(goodMeta(), { banned: { 말: [] }, now: NOW }).passed, true);
});

test('r2 GA11: 공백만 있는 글 칸은 검사 대상으로 치지 않는다', () => {
  const r = evalMeta(goodMeta({ title: ' ', description: '\t', hashtags: [' '], captions: '  ' }));
  assert.equal(r.passed, false);
  assert.ok(r.violations.some((x) => x.field === '(글)'));
  assert.deepEqual(R.collectTextFields({ title: '   ' }, ['  ']), []);
});

test('r2 GA12: 한자+숫자 추가 차단어는 그대로만 잡고 숫자만으로 오탐하지 않는다', () => {
  const m = R.buildProtectedMatchers(['流浪地球2']);
  const hits = (t) => R.checkProtectedTerms([{ field: 't', text: t }], m).filter((x) => x.match === '流浪地球2');
  assert.deepEqual(hits('2인분 레시피'), []);
  assert.deepEqual(hits('오늘은 2배 할인'), []);
  assert.equal(hits('流浪地球2 패러디').length, 1);
  assert.equal(hits('流浪 地球 2 리뷰').length, 1);
  assert.equal(hits('流浪\u200B地球２').length, 1); // 제로폭·전각 숫자
});

test('r2 GB2·GB4: 빈 옵션 값과 프로토타입 키 인자는 1', () => {
  const d = tmp();
  const meta = writeJson(d, 'm.json', goodMeta());
  for (const opt of ['--메타', '--자막', '--추가차단', '--거둔말', '--기준일', '--유사도상한']) {
    const args = opt === '--메타' ? [opt, ''] : ['--메타', meta, opt, '  '];
    const r = cli(args);
    assert.equal(r.status, 1, `${opt}: ${r.stdout}${r.stderr}`);
  }
  for (const k of ['constructor', 'toString', '__proto__', 'hasOwnProperty']) {
    const r = cli(['--메타', meta, k, 'x']);
    assert.equal(r.status, 1, k);
    assert.match(r.stderr, /알 수 없는 인자/);
  }
});


// ── wave4c-rights-tools-20261209-core-r1 회귀(B1~B11 · GB1~GB12 · A6 · GA16) ──
// 특수 문자는 소스에 리터럴로 넣지 않고 문자 코드로 만든다.
const ZWSP = String.fromCharCode(0x200b);
const ZWJ = String.fromCharCode(0x200d);
const WJ = String.fromCharCode(0x2060);
const SHY = String.fromCharCode(0x00ad);
const NUL = String.fromCharCode(0);
const hitTerms = (text, field = 'title', matchers = R.buildProtectedMatchers()) => R.checkProtectedTerms([{ field, text }], matchers);
const hitTools = (text, field = 'title') => R.checkBannedAndTools([{ field, text }], []);

test('B1: 제로폭 문자를 걷고 하이픈은 남긴다(2층 · 3층 · 거둔말)', () => {
  assert.ok(String(R.normalizeForRights('a-b').lower).includes('-'));
  for (const zw of [ZWSP, ZWJ, WJ, SHY]) {
    assert.ok(hitTerms(`방${zw}탄소년단`).length > 0, zw.codePointAt(0).toString(16));
    assert.ok(hitTerms(`B${zw}TS 커버`).length > 0);
    assert.ok(hitTools(`시${zw}댄스로 만든 영상`).length > 0);
  }
  const r2 = evalMeta(goodMeta({ description: `오늘은 AI 감${ZWSP}독이 찍었어요` }));
  assert.ok(r2.violations.some((x) => x.layer === '금칙어및도구명' && x.match === 'AI 감독'), JSON.stringify(r2.violations));
});

test('B2 · GB1: SRT 서식 태그만 걷고 부등호 글은 그대로 검사한다', () => {
  const line0 = '<i>안녕</i> <b>하세요</b> <font color="red">빨강</font> <c.yellow>노랑</c> <v 진행자>말</v>';
  // SubRip(쉼표 밀리초)은 표준 서식 태그만 걷고 WebVTT 전용 <c> · <v>는 글로 남긴다.
  assert.deepEqual(R.parseSrt(`1\n00:00:01,000 --> 00:00:02,000\n${line0}\n`), ['안녕 하세요 빨강 <c.yellow>노랑</c> <v 진행자>말</v>']);
  // WebVTT는 <c> · <v> 태그까지 걷되 화자 이름(진행자)은 대사에 끼워 넣지 않는다.
  assert.deepEqual(R.parseSrt(`WEBVTT\n\n00:00:01.000 --> 00:00:02.000\n${line0}\n`), ['안녕 하세요 빨강 노랑 말']);
  for (const line of ['<오징어 게임>', '<더 글로리>', '<BTS>', '<제작: 시댄스>', '1 < 2, 오늘의 작품은 오징어게임, 3 > 2']) {
    const s = `1\n00:00:01,000 --> 00:00:02,000\n${line}\n`;
    assert.deepEqual(R.parseSrt(s), [line]);
    assert.equal(evalMeta(goodMeta(), { srtLines: R.parseSrt(s) }).passed, false, line);
  }
});

test('B3 · B4 · GB4: 해시태그 전체 토큰에서 조각을 뽑고 4글자 이상 라틴 차단어는 결합까지 잡는다', () => {
  for (const t of ['#패러디btscover', '#kpop_btscover', '#kpop-btscover']) {
    assert.ok(R.normalizeForRights(t).tags.includes('btscover'), t);
    assert.ok(hitTerms(`영상 ${t}`, 'description').length > 0, t);
  }
  for (const t of ['#squidgame2', '#squidgameparody', '#thegloryedit', '#parasiteparody', '#gdragoncover']) {
    assert.ok(hitTerms(`오늘 ${t}`, 'description').length > 0, `본문 ${t}`);
    assert.ok(hitTerms(t, 'hashtags[0]').length > 0, `해시태그 칸 ${t}`);
  }
  for (const t of ['#midjourneyart', '#sunoai', '#klingai', '#seedance2']) assert.ok(hitTools(`작업기 ${t}`, 'description').length > 0, t);
  const m = R.buildProtectedMatchers([{ term: 'Moonlight Sonata', kind: 'work' }]);
  assert.ok(hitTerms('#moonlightsonataremix', 'description', m).some((x) => x.match === '#moonlightsonataremix'));
  // 3글자 이하는 수동 목록 정책 유지(#creative · #tipsy는 그대로 통과)
  for (const t of ['#creative', '#tipsy', '#distinct', '#exotic']) assert.deepEqual(hitTerms(t, 'description'), [], t);
  assert.equal(R.hashtagDirection('squidgame'), 'both');
  assert.equal(R.hashtagDirection('abc'), null);
  assert.equal(R.hashtagDirection('constructor'), 'both');
  assert.equal(R.hashtagDirection('ive'), 'prefix');
});

test('GB12: 카멜케이스로 띄워도 원래 토큰이 일반 영단어 예외면 통과', () => {
  for (const t of ['#ExoPlanet', '#exoplanet', '#ExoPlanets', '#PsychoLogy']) assert.deepEqual(hitTerms(t, 'description'), [], t);
  assert.ok(hitTerms('#ExoFan', 'description').length > 0);
  assert.ok(hitTerms('#SquidGameChallenge', 'description').length > 0);
});

test('B5: 안전 합성어는 어절 · 문장부호 경계를 지켜서만 걷는다', () => {
  for (const t of ['싸이, 월드 스타 패러디', '싸이 월드투어', '로제, 치킨 광고 패러디', '로제! 와인 브이로그', '정국, 불안한 눈빛', '로제  파스타']) {
    assert.ok(hitTerms(t).length > 0, `놓침: ${t}`);
  }
  assert.ok(hitTools('온천 스파, 클링으로 제작').length > 0);
  for (const t of ['로제 파스타 맛집', '로제파스타', '로제 와인 한잔', '싸이월드 감성', '정국불안 뉴스', '방탄유리', '방탄조끼', '아이브로우 그리기', '오징어볶음 레시피']) {
    assert.deepEqual(hitTerms(t), [], `오탐: ${t}`);
  }
  for (const t of ['스파클링 워터', 'sparkling water']) assert.deepEqual(hitTools(t), [], t);
});

test('B6 · GB3: 확장 라틴 문자와 아포스트로피가 든 차단어를 정확히 잡고 MØ는 m 하나로 줄지 않는다', () => {
  assert.equal(R.foldDiacritics('S' + String.fromCharCode(0xf8) + 'ren'), 'Soren');
  assert.equal(R.foldDiacritics(String.fromCharCode(0xc6, 0xdf, 0x153, 0x111, 0x142, 0xfe, 0xf0)), 'AEssoedlthd');
  const mo = 'M' + String.fromCharCode(0xd8);
  const m = R.buildProtectedMatchers(["O'Connor", 'S' + String.fromCharCode(0xf8) + 'ren', mo, 'IT!', 'Wham!']);
  const extraHit = (t) => hitTerms(t, 'title', m).filter((x) => x.reason.includes('(extra)'));
  for (const t of ["O'Connor 무대", 'O' + String.fromCharCode(0x2019) + 'Connor 커버', 'OConnor', 'Soren 노래', `${mo} 커버`, 'MO live', 'IT! 무대', 'Wham 커버']) {
    assert.ok(extraHit(t).length > 0, `놓침: ${t}`);
  }
  for (const t of ["I'm fine", 'mom', 'with item']) assert.deepEqual(extraHit(t), [], `오탐: ${t}`);
  // 아포스트로피는 차단어에 있는 자리에서만 구분자로 받는다(I've는 IVE가 아니다).
  assert.deepEqual(hitTerms("I've got it", 'description'), []);
});

test('B7 · GB11: 기호만 있는 추가 차단어는 INVALID_EXTRA_TERM', () => {
  for (const bad of ['...', '---', '!?', { term: '~~' }]) {
    assert.throws(() => R.buildProtectedMatchers([bad]), (e) => e instanceof TypeError && e.code === 'INVALID_EXTRA_TERM', JSON.stringify(bad));
  }
  const d = tmp();
  const meta = writeJson(d, 'm.json', goodMeta());
  const r = cli(['--메타', meta, '--추가차단', writeJson(d, 'x.json', ['...']), '--기준일', '2026-12-09']);
  assert.equal(r.status, 1, r.stdout + r.stderr);
});

test('B8 · GB5: UTF-16 짝 없는 서로게이트는 던지고 CLI는 1', () => {
  assert.throws(() => R.decodeTextBuffer(Buffer.from([0xff, 0xfe, 0x00, 0xd8])), TypeError);
  assert.throws(() => R.decodeTextBuffer(Buffer.from([0xfe, 0xff, 0xd8, 0x00])), TypeError);
  assert.throws(() => R.decodeTextBuffer(Buffer.from([0xff, 0xfe, 0x00, 0xdc, 0x41, 0x00])), TypeError);
  const d = tmp();
  const p = path.join(d, 'lone.srt');
  fs.writeFileSync(p, Buffer.from([0xff, 0xfe, 0x00, 0xd8]));
  assert.equal(cli(['--메타', writeJson(d, 'm.json', goodMeta()), '--자막', p, '--기준일', '2026-12-09']).status, 1);
});

test('GB6: 메타 글 칸과 자막 줄의 널 문자는 NULL_BYTE_IN_TEXT', () => {
  for (const over of [{ title: `제목${NUL}` }, { description: `a${NUL}b` }, { script: NUL }, { hashtags: ['#a', `#b${NUL}`] }, { captions: `자막${NUL}` }]) {
    const r = evalMeta(goodMeta(over));
    assert.ok(r.violations.some((x) => x.code === 'NULL_BYTE_IN_TEXT'), JSON.stringify(Object.keys(over)));
  }
  const r = evalMeta(goodMeta(), { srtLines: ['괜찮아요', `오징${NUL}어`] });
  assert.ok(r.violations.some((x) => x.code === 'NULL_BYTE_IN_TEXT' && x.field === '자막파일:2'));
});

test('GB7: 제로폭 문자만 있는 글은 빈 칸으로 본다', () => {
  assert.deepEqual(R.collectTextFields({ title: ZWSP, description: `${ZWSP} ${WJ}` }), []);
  const r = evalMeta({ ...goodMeta(), title: ZWSP, description: undefined, hashtags: undefined, captions: undefined });
  assert.ok(r.violations.some((x) => x.field === '(글)'));
});

test('GB2 · B9: meta.captions SRT는 --자막과 똑같이 큐별 칸 + 공백으로 이은 전체 칸', () => {
  const srt = '1\n00:00:01,000 --> 00:00:02,000\n금지표현\n\n2\n00:00:02,000 --> 00:00:03,000\n오징어\n\n3\n00:00:03,000 --> 00:00:04,000\n게임 패러디\n';
  const banned = { 말: [{ 꼴: '^금지표현$', 까닭: '시험' }, { 꼴: '오징어 게임', 까닭: '두 큐에 걸친 말' }] };
  const viaMeta = R.evaluateRights(goodMeta({ captions: srt }), { banned, now: NOW });
  const viaFile = R.evaluateRights(goodMeta({ captions: undefined }), { banned, now: NOW, srtLines: R.parseSrt(srt) });
  const L3 = (r) => r.violations.filter((x) => x.layer === '금칙어및도구명').map((x) => x.match).sort();
  assert.deepEqual(L3(viaMeta), L3(viaFile));
  assert.deepEqual(L3(viaMeta), ['금지표현', '오징어 게임']);
  const fields = R.collectTextFields(goodMeta({ captions: [srt, srt] }));
  assert.ok(fields.some((f) => f.field === 'captions[1]:3' && f.text === '게임 패러디'));
  assert.ok(fields.some((f) => f.field === 'captions:전체' && !f.text.includes('\n')));
});

test('GB8: srtLines가 배열이 아니거나 문자열 아닌 원소가 있으면 INVALID_SRT_LINES', () => {
  // GB12 뒤로 string[][](파일별 묶음)는 정상 형식이다. 문자열과 배열을 섞거나 묶음 안에 문자열이 아닌 값이 있으면 막는다.
  for (const s of ['오징어게임', { 0: '오징어게임' }, null, ['괜찮아요', 3], [['오징어게임'], '괜찮아요'], [['괜찮아요', 3]], [[null]]]) {
    const r = evalMeta(goodMeta(), { srtLines: s });
    assert.equal(r.passed, false, JSON.stringify(s));
    assert.ok(r.violations.some((x) => x.code === 'INVALID_SRT_LINES'), JSON.stringify(s));
  }
  assert.equal(evalMeta(goodMeta(), { srtLines: [] }).passed, true);
  const grouped = evalMeta(goodMeta(), { srtLines: [['오징어게임']] });
  assert.ok(!grouped.violations.some((x) => x.code === 'INVALID_SRT_LINES'));
  // GA8: 묶음이 하나면 번호 없는 칸 이름
  assert.ok(grouped.violations.some((x) => x.field === '자막파일:1' && x.match === '오징어게임'));
});

test('B10: 잘못된 기준 시각은 4층 INVALID_NOW', () => {
  for (const now of [new Date(NaN), '2026-12-09', 0]) {
    assert.ok(R.checkSimilarity(goodMeta(), { now }).some((x) => x.code === 'INVALID_NOW'), String(now));
    const r = R.evaluateRights(goodMeta(), { banned: GEODUN, now });
    assert.equal(r.passed, false);
    assert.equal(r.now, null);
  }
});

test('GB9: 빈 자막 파일과 대사 없는 SRT는 CLI 1', () => {
  const d = tmp();
  const meta = writeJson(d, 'm.json', goodMeta());
  const empty = path.join(d, 'empty.srt');
  fs.writeFileSync(empty, '');
  const onlyTime = path.join(d, 'time.srt');
  fs.writeFileSync(onlyTime, '1\n00:00:01,000 --> 00:00:02,000\n\n2\n00:00:02,000 --> 00:00:03,000\n\n');
  for (const p of [empty, onlyTime]) assert.equal(cli(['--메타', meta, '--자막', p, '--기준일', '2026-12-09']).status, 1, p);
});

test('GB10 · B11: --자막 · --추가차단은 여러 번 받아 합산하고 단일 값 옵션 중복은 1', () => {
  const d = tmp();
  const meta = writeJson(d, 'm.json', goodMeta());
  const first = path.join(d, 'first.srt');
  const second = path.join(d, 'second.srt');
  fs.writeFileSync(first, '1\n00:00:01,000 --> 00:00:02,000\n블랙핑크 춤\n');
  fs.writeFileSync(second, '1\n00:00:01,000 --> 00:00:02,000\n별빛이 내린다\n');
  const x1 = writeJson(d, 'x1.json', ['별빛이 내린다']);
  const x2 = writeJson(d, 'x2.json', { terms: ['블랙핑크 춤'] });
  const r = cli(['--메타', meta, '--자막', first, '--자막', second, '--추가차단', x1, '--추가차단', x2, '--기준일', '2026-12-09', '--json']);
  assert.equal(r.status, 2, r.stdout + r.stderr);
  const j = JSON.parse(r.stdout);
  assert.ok(j.violations.some((x) => x.field === '자막파일1:1' && x.match === '블랙핑크'));
  assert.ok(j.violations.some((x) => x.field === '자막파일2:1' && x.match === '별빛이 내린다'));
  assert.ok(j.violations.some((x) => x.match === '블랙핑크 춤'));
  assert.deepEqual(j.srt, [first, second]);
  for (const [opt, a, b] of [['--메타', meta, meta], ['--거둔말', path.join(ROOT, 'tools', 'lib', '거둔말.json'), path.join(ROOT, 'tools', 'lib', '거둔말.json')], ['--기준일', '2026-12-09', '2026-12-09'], ['--유사도상한', '0.3', '0.3']]) {
    const args = opt === '--메타' ? [opt, a, opt, b] : ['--메타', meta, opt, a, opt, b];
    assert.equal(cli(args).status, 1, opt);
  }
});

test('A6 · GA16: 1층 원본 포함 · 4층 passed false와 장면 유사도 초과 · 5층 플랫폼별 false를 각각 막는다', () => {
  for (const c of [{ containsOriginalTrack: true }, { containsThirdPartyClip: true }, { thirdPartyVideoSec: 0.5 }]) {
    const m = goodMeta();
    Object.assign(m.media, c);
    assert.deepEqual(layersFailed(evalMeta(m)), ['원본미디어0'], JSON.stringify(c));
  }
  for (const a of [{ passed: false }, { sceneMaxScore: 0.36 }]) {
    const r = evalMeta(goodMeta({ similarityAudit: { ...goodMeta().similarityAudit, ...a } }));
    assert.deepEqual(layersFailed(r), ['유사성점검'], JSON.stringify(a));
  }
  for (const k of ['youtubeAlteredContent', 'tiktokAiGenerated', 'metaAiInfo', 'disclosureLabelVisible']) {
    const m = goodMeta();
    m.aiDisclosure[k] = false;
    const r = evalMeta(m);
    assert.deepEqual(layersFailed(r), ['AI표시'], k);
    assert.ok(r.violations.some((x) => x.field === `aiDisclosure.${k}`), k);
  }
});

test('GA15: BOM이 붙은 거둔말 JSON도 시험 도우미와 CLI가 읽는다', () => {
  const d = tmp();
  const p = path.join(d, 'bom.json');
  fs.writeFileSync(p, String.fromCharCode(0xfeff) + JSON.stringify(GEODUN));
  assert.deepEqual(readJson(p), GEODUN);
  assert.equal(cli(['--메타', writeJson(d, 'm.json', goodMeta()), '--거둔말', p, '--기준일', '2026-12-09']).status, 0);
});

// ── Fable 5.2 설계 검토 구조 결함(P1-1 · P1-2 · P2 4 · 8 · 9) 회귀 ──
// 불가시 문자와 기호는 파일에 리터럴로 쓰지 않고 코드포인트로 만든다.
const CP = (n) => String.fromCodePoint(n);

test('구조 P1-1: 이모지·별·콜론·별표·불가시 문자·이체 선택자 우회를 종류째 잡는다', () => {
  const matchers = R.buildProtectedMatchers();
  const hits = [
    '오징어' + CP(0x1F991) + '게임', '블랙' + CP(0x2605) + '핑크', 'Squid: Game', 'B*T*S', '오' + CP(0x2063) + '징어게임',
    'B' + CP(0xFE0F) + 'TS', 'N' + CP(0xE0101) + 'CT', '뉴' + CP(0x200D) + '진스', 'S' + CP(0x2060) + 'quid Game', 'B' + CP(0x1F525) + 'T' + CP(0x1F525) + 'S',
    'R' + CP(0x2605) + 'O' + CP(0x2605) + 'S' + CP(0x2605) + 'E', '오징어|게임', '오징어' + CP(0xAD) + '게임',
  ];
  for (const t of hits) {
    const v = R.checkProtectedTerms([{ field: 'title', text: t }], matchers);
    assert.ok(v.length > 0, `놓침: ${JSON.stringify(t)}`);
  }
  // 불가시 문자만 있는 글은 빈 칸으로 본다.
  const r = evalMeta({ ...goodMeta(), title: CP(0x2063) + CP(0xFE0F), description: undefined, hashtags: undefined, captions: undefined });
  assert.ok(r.violations.some((x) => x.field === '(글)'));
  // 압축본은 글자·숫자만 남는다.
  assert.equal(R.normalizeForRights('오징어' + CP(0x1F991) + ': 게임*' + CP(0x2605)).compact, '오징어게임');
});

test('구조 P1-1: 구분자 화이트리스트 반전 뒤에도 안전 영단어는 오탐하지 않는다', () => {
  const matchers = R.buildProtectedMatchers();
  const safe = ["I've been there", 'active', 'archive', 'executive', 'text', 'gives', 'drive', 'creative', 'The seventeenth customer', 'B2B 영업', "it's fine", 'rose garden', '아이브로우 그리기', '로제 파스타'];
  for (const t of safe) {
    assert.deepEqual(R.checkProtectedTerms([{ field: 'description', text: t }], matchers), [], t);
    assert.deepEqual(R.checkBannedAndTools([{ field: 'description', text: t }], []), [], t);
  }
});

test('구조 P1-2: 알 수 없는 메타 칸(caption 오타 · thumbnailText · tags · 묶음 칸 안 칸)은 UNKNOWN_META_KEY로 막는다', () => {
  for (const [k, val] of [['caption', 'BTS 오징어게임 커버'], ['thumbnailText', '평범한 글'], ['tags', ['#편의점']], ['notes', '메모'], ['episodeId', 'ep01']]) {
    const r = evalMeta(goodMeta({ [k]: val }));
    assert.equal(r.passed, false, k);
    assert.ok(r.violations.some((x) => x.code === 'UNKNOWN_META_KEY' && x.field === k), k + JSON.stringify(r.violations));
  }
  for (const [box, sub] of [['media', 'notes'], ['similarityAudit', 'memo'], ['aiDisclosure', 'label']]) {
    const m = goodMeta();
    m[box] = { ...m[box], [sub]: 'BTS 커버' };
    assert.ok(evalMeta(m).violations.some((x) => x.code === 'UNKNOWN_META_KEY' && x.field === `${box}.${sub}`), `${box}.${sub}`);
  }
  assert.deepEqual([...R.KNOWN_META_KEYS].sort(), ['aiDisclosure', 'captions', 'description', 'hashtags', 'media', 'platforms', 'script', 'similarityAudit', 'title']);
  assert.equal(evalMeta(goodMeta()).passed, true);
  // CLI도 2로 막는다.
  const d = tmp();
  const res = cli(['--메타', writeJson(d, 'cap.json', goodMeta({ caption: 'BTS 오징어게임 커버' })), '--기준일', '2026-12-09', '--json']);
  assert.equal(res.status, 2, res.stdout + res.stderr);
  assert.ok(JSON.parse(res.stdout).violations.some((x) => x.code === 'UNKNOWN_META_KEY'));
});

test('구조 P2-4: 유사도 상한은 0.35보다 올릴 수 없다(라이브러리 · CLI)', () => {
  const m = goodMeta();
  for (const threshold of [0.5, 1, 0, -0.1, 0.36]) {
    assert.throws(() => evalMeta(m, { threshold }), (e) => e instanceof RangeError && e.code === 'INVALID_SIMILARITY_THRESHOLD', String(threshold));
  }
  assert.ok(R.checkSimilarity(m, { threshold: 1, now: NOW }).some((x) => x.code === 'INVALID_SIMILARITY_THRESHOLD'));
  // 더 엄격하게 낮추는 것은 받는다: 0.20이면 0.2를 넘는 장면 점수(0.2는 경계 통과, 0.21은 차단).
  assert.equal(evalMeta(m, { threshold: 0.2 }).passed, true);
  const m2 = goodMeta({ similarityAudit: { ...goodMeta().similarityAudit, sceneMaxScore: 0.21 } });
  assert.equal(evalMeta(m2, { threshold: 0.2 }).passed, false);
  const d = tmp();
  const meta = writeJson(d, 'm.json', goodMeta());
  for (const t of ['1', '0.5', '0.36', '0']) assert.equal(cli(['--메타', meta, '--유사도상한', t, '--기준일', '2026-12-09']).status, 1, t);
  assert.equal(cli(['--메타', meta, '--유사도상한', '0.20', '--기준일', '2026-12-09']).status, 0);
  assert.equal(cli(['--메타', meta, '--유사도상한', '0.35', '--기준일', '2026-12-09']).status, 0);
});

test('구조 P2-8: 「아이브로」는 안전 합성어가 아니다(「아이브로우」만 안전)', () => {
  assert.ok(!R.DEFAULT_SAFE_COMPOUNDS['아이브'].includes('아이브로'));
  const matchers = R.buildProtectedMatchers();
  assert.ok(R.checkProtectedTerms([{ field: 'title', text: '아이브로 입덕한 썰' }], matchers).some((x) => x.match === '아이브'));
  assert.deepEqual(R.checkProtectedTerms([{ field: 'title', text: '아이브로우 그리는 법' }], matchers), []);
});

test('구조 P2-9: 영문 차단어 뒤에 숫자가 붙어도 잡는다(BTS2024 · Squid Game2)', () => {
  const matchers = R.buildProtectedMatchers();
  for (const t of ['BTS2024 콘서트', 'Squid Game2 패러디', 'NewJeans2 무대', 'ROSE2024']) {
    assert.ok(R.checkProtectedTerms([{ field: 'title', text: t }], matchers).length > 0, t);
  }
  for (const t of ['B2B 영업', 'active2 버전', 'text2speech', 'GPT-40 아님']) {
    assert.deepEqual(R.checkProtectedTerms([{ field: 'title', text: t }], matchers), [], t);
  }
});


// ── wave4c-rights-tools-20261209-core-r2 회귀(Part B) ──
const cp = (...xs) => String.fromCodePoint(...xs);
const srtOf = (...lines) => lines.map((l, i) => `${i + 1}\n00:00:0${i + 1},000 --> 00:00:0${i + 2},000\n${l}\n`).join('\n');

test('r2 B1 · GB5: 한글 채움 문자와 기본 무시 코드 포인트를 종류째 걷는다', () => {
  for (const inv of [0x3164, 0x115f, 0x1160, 0xffa0, 0x200b, 0x2060, 0x034f, 0x180e, 0xfe0f, 0xe0101, 0x00ad, 0x061c]) {
    const z = cp(inv);
    assert.ok(hitTerms(`방${z}탄소년단`).length > 0, inv.toString(16));
    assert.ok(hitTerms(`B${z}TS 커버`).length > 0, inv.toString(16));
    assert.ok(hitTools(`시${z}댄스로 만든 영상`).length > 0, inv.toString(16));
    assert.equal(R.stripInvisible(`a${z}b`), 'ab', inv.toString(16));
    assert.equal(R.hasVisibleText(z), false, inv.toString(16));
  }
  // 보이지 않는 문자만 있는 검수자는 빈 값
  const m = goodMeta({ similarityAudit: { ...goodMeta().similarityAudit, reviewer: cp(0x3164) } });
  assert.ok(evalMeta(m).violations.some((x) => x.field === 'similarityAudit.reviewer'));
});

test('r2 B2 · GB6 · GB7: 진짜 서식 태그만 걷고 꺾쇠 글은 그대로, <br>은 공백으로 바꾼다', () => {
  const keep = ['<B.T.S>', '<B급 패러디: 오징어 게임>', '<S급 무대 BTS 커버>', '<V로그: 시댄스 제작기>', '점수 a < b, 오징어 게임, c > d'];
  for (const line of keep) {
    assert.deepEqual(R.parseSrt(srtOf(line)), [line], line);
    assert.equal(evalMeta(goodMeta(), { srtLines: R.parseSrt(srtOf(line)) }).passed, false, line);
  }
  const strip = [
    ['<i>안녕</i>', '안녕'], ['<b>안녕</b>', '안녕'], ['<B>안녕</B>', '안녕'], ['<font color="#fff">안녕</font>', '안녕'],
    ['<span class="x">안녕</span>', '안녕'], ['<u>안</u><s>녕</s>', '안녕'],
  ];
  for (const [line, out] of strip) assert.deepEqual(R.parseSrt(srtOf(line)), [out], line);
  for (const line of ['today<br>bts<br>cover', 'today<br/>bts<BR />cover']) {
    assert.deepEqual(R.parseSrt(srtOf(line)), ['today bts cover'], line);
    const r = evalMeta(goodMeta(), { srtLines: R.parseSrt(srtOf(line)) });
    assert.ok(r.violations.some((x) => x.match === 'bts'), line + JSON.stringify(r.violations));
  }
  // SubRip에서는 <v BTS>가 서식 태그가 아니므로 글로 남아 검사된다.
  assert.equal(evalMeta(goodMeta(), { srtLines: R.parseSrt(srtOf('<v BTS>안녕</v>')) }).passed, false);
  // WebVTT 클래스 태그는 WebVTT에서만 걷는다.
  assert.deepEqual(R.parseSrt('WEBVTT\n\n00:00:01.000 --> 00:00:02.000\n<c.yellow>안녕</c>\n'), ['안녕']);
});

test('r2 GB8: 터키어 ı · İ와 확장 라틴 ħ · ŧ · ŋ · ĸ · ſ를 기본 글자로 접는다', () => {
  const dotless = cp(0x131);
  const dotted = cp(0x130);
  assert.equal(R.foldDiacritics(`S${dotless}la`), 'Sila');
  assert.equal(R.foldDiacritics(`${dotted}stanbul`), 'Istanbul');
  assert.equal(R.foldDiacritics(cp(0x127, 0x167, 0x14b, 0x138, 0x17f)), 'htngks');
  const matchers = R.buildProtectedMatchers([`S${dotless}la`]);
  for (const t of [`S${dotless}la 무대`, 'Sila 무대', 'SILA 무대', `S${dotted.toLowerCase()}la 무대`]) {
    assert.ok(R.checkProtectedTerms([{ field: 'title', text: t }], matchers).some((x) => x.term === undefined || x.reason.includes('extra')), t);
  }
  assert.deepEqual(R.checkProtectedTerms([{ field: 'title', text: 'Silas 무대' }], matchers), []);
});

test('r2 GB9: 「로제/와인」은 안전 합성어로 걷지 않고 로제로 막는다', () => {
  for (const t of ['로제/와인 광고 패러디', '로제|와인 광고', '로제, 와인 광고']) assert.ok(hitTerms(t).some((x) => x.match === '로제'), t);
  for (const t of ['로제 와인 한 잔', '로제와인 한 잔', '로제 파스타 만들기']) assert.deepEqual(hitTerms(t), [], t);
});

test('r2 GB10: 3층은 현재 SYNK 내부 모델 · 도구 이름을 빈 거둔말 목록에서도 막고 일상 영단어는 두지 않는다', () => {
  for (const t of ['gpt-6.2-astra로 만든 대본', 'gpt-6.2-sol 요약', 'GPT-6 대본', 'GPT-6.2 번역', 'gpt-6.3-astra로 만든 대본', 'GPT-6.3 번역', 'Claude Fable이 쓴 글', 'Claude Opus 초안', 'Claude Sonnet 검수',
    'Fable 5.2 결과', 'Opus 5.5 결과', 'Opus 5.6 결과', 'Gemini Carbon 카피', 'Gemini Neon 카피', 'HappyWan 영상', '해피완으로 만든 영상', '#happywan']) {
    assert.ok(hitTools(t).length > 0, t);
    const r = R.evaluateRights(goodMeta({ title: t }), { banned: { 말: [] }, now: NOW });
    assert.ok(r.violations.some((x) => x.layer === '금칙어및도구명'), t);
  }
  for (const t of ['이솝 우화(fable) 같은 이야기', 'magnum opus를 꿈꾸다', '셰익스피어 sonnet 낭독', 'carbon neutral 매장', 'neon sign 간판', 'Fable 동화책', 'GPT-60 아님', 'GPT-620 아님', 'GPT-630 아님']) {
    assert.deepEqual(hitTools(t), [], t);
  }
});

test('r2 GB11: 보이지 않는 문자만 있는 SRT는 --자막 1, meta.captions는 EMPTY_CAPTIONS_SRT', () => {
  const ZW = cp(0x200b);
  const HF = cp(0x3164);
  for (const body of [srtOf(ZW), srtOf(`${ZW}${HF}`, `<i>${ZW}</i>`), '1\n00:00:01,000 --> 00:00:02,000\n\n']) {
    const r = evalMeta(goodMeta({ captions: body }));
    assert.ok(r.violations.some((x) => x.code === 'EMPTY_CAPTIONS_SRT' && x.field === 'captions'), JSON.stringify(body));
    assert.equal(r.passed, false);
    const r2 = evalMeta(goodMeta({ captions: ['오늘의 도시락', body] }));
    assert.ok(r2.violations.some((x) => x.code === 'EMPTY_CAPTIONS_SRT' && x.field === 'captions[1]'));
  }
  assert.equal(evalMeta(goodMeta({ captions: srtOf('오늘의 도시락') })).passed, true);
  const d = tmp();
  const meta = writeJson(d, 'm.json', goodMeta());
  for (const [name, body] of [['zw.srt', srtOf(ZW)], ['hf.srt', srtOf(HF, `${ZW}${ZW}`)]]) {
    const p = path.join(d, name);
    fs.writeFileSync(p, body);
    const r = cli(['--메타', meta, '--자막', p, '--기준일', '2026-12-09']);
    assert.equal(r.status, 1, name + r.stdout + r.stderr);
  }
});

test('r2 GB12: 여러 --자막 파일은 각 파일 안에서만 이어 붙인다', () => {
  // 라이브러리: 파일별 묶음(srtGroups · string[][])
  const r = evalMeta(goodMeta(), { srtGroups: [['안녕', '오징어'], ['게임 시작', '끝']] });
  assert.equal(r.passed, true, JSON.stringify(r.violations));
  assert.ok(r.fieldsChecked.includes('자막파일1:전체') && r.fieldsChecked.includes('자막파일2:전체'));
  assert.ok(!r.fieldsChecked.includes('자막파일:전체'));
  const same = evalMeta(goodMeta(), { srtLines: [['오징어', '게임 시작']] });
  assert.ok(same.violations.some((x) => x.field === '자막파일:전체' && x.match === '오징어게임'));
  // 예전 string[]은 한 묶음 그대로
  assert.ok(evalMeta(goodMeta(), { srtLines: ['오징어', '게임 패러디'] }).violations.some((x) => x.field === '자막파일:전체'));
  // CLI: 파일 1 끝 「오징어」 + 파일 2 첫 줄 「게임」은 오탐하지 않고, 한 파일 안이면 잡는다.
  const d = tmp();
  const meta = writeJson(d, 'm.json', goodMeta());
  const a = path.join(d, 'a.srt');
  const b = path.join(d, 'b.srt');
  fs.writeFileSync(a, srtOf('안녕하세요', '오징어'));
  fs.writeFileSync(b, srtOf('게임 시작', '끝'));
  const ok = cli(['--메타', meta, '--자막', a, '--자막', b, '--기준일', '2026-12-09', '--json']);
  assert.equal(ok.status, 0, ok.stdout + ok.stderr);
  assert.ok(JSON.parse(ok.stdout).fieldsChecked.includes('자막파일2:전체'));
  const c = path.join(d, 'c.srt');
  fs.writeFileSync(c, srtOf('오징어', '게임 시작'));
  const bad = cli(['--메타', meta, '--자막', a, '--자막', c, '--기준일', '2026-12-09', '--json']);
  assert.equal(bad.status, 2);
  assert.ok(JSON.parse(bad.stdout).violations.some((x) => x.field === '자막파일2:전체' && x.match === '오징어게임'));
});

test('r2 GB15: 숫자로 끝나는 도구명은 해시태그에서도 숫자가 이어지면 다른 이름이다', () => {
  for (const t of ['GPT-40 아님', '#GPT-40', '#gpt40', '#gpt50 이야기', '#gpt-60', '#GPT620 아님']) assert.deepEqual(hitTools(t), [], t);
  for (const t of ['#GPT-4', '#gpt4', '#gpt4cover', '#gpt4_대본', '#GPT-5', '#gpt6', '#gpt62astra', '#GPT62']) assert.ok(hitTools(t).length > 0, t);
  assert.deepEqual(R.checkBannedAndTools([{ field: 'hashtags[0]', text: 'GPT-40' }], []), []);
  assert.ok(R.checkBannedAndTools([{ field: 'hashtags[0]', text: 'gpt4' }], []).length > 0);
  assert.equal(R.hashtagHit('gpt40', 'gpt4'), false);
  assert.equal(R.hashtagHit('gpt4x', 'gpt4'), true);
});


// ── wave4c-rights-tools-20261209-core-r3 회귀(A1 · A5 · A6 · GA2 · GA3 · GA4 · GA5 · GA8 · GA16 · GA17 · GA18 · GA19) ──
const vttOf = (...lines) => `WEBVTT\n\n${lines.map((l, i) => `00:00:0${i + 1}.000 --> 00:00:0${i + 2}.000\n${l}\n`).join('\n')}`;
const BEL = cp(0x7);

test('r3 A1 · GA19: SubRip과 WebVTT를 가른다(머리말 · 점 밀리초는 WebVTT, 쉼표가 섞이면 SubRip)', () => {
  assert.equal(R.isWebVtt(vttOf('안녕')), true);
  assert.equal(R.isWebVtt('00:00:01.000 --> 00:00:02.000\n안녕\n'), true);
  assert.equal(R.isWebVtt('00:01.000 --> 00:02.000\n안녕\n'), true);
  assert.equal(R.isWebVtt(srtOf('안녕')), false);
  assert.equal(R.isWebVtt('1\n00:00:01,000 --> 00:00:02,000\n안녕\n\n2\n00:00:02.000 --> 00:00:03.000\n끝\n'), false);
  // 머리말 블록은 대사가 아니다.
  assert.deepEqual(R.parseSrt('WEBVTT - 제목\nKind: captions\n\n00:00:01.000 --> 00:00:02.000\n안녕\n'), ['안녕']);
});

test('r3 A1: 대문자 <V.BTS 커버> · <V.ChatGPT 대본>은 SubRip · WebVTT 모두 태그로 걷지 않고 차단한다', () => {
  for (const body of [srtOf('<V.BTS 커버>'), vttOf('<V.BTS 커버>')]) {
    assert.deepEqual(R.parseSrt(body), ['<V.BTS 커버>']);
    const r = evalMeta(goodMeta(), { srtLines: R.parseSrt(body) });
    assert.ok(r.violations.some((x) => x.layer === '작품인물명차단' && x.match === 'bts'), JSON.stringify(r.violations));
  }
  for (const body of [srtOf('<V.ChatGPT 대본>'), vttOf('<V.ChatGPT 대본>')]) {
    assert.deepEqual(R.parseSrt(body), ['<V.ChatGPT 대본>']);
    assert.ok(evalMeta(goodMeta(), { srtLines: R.parseSrt(body) }).violations.some((x) => x.layer === '금칙어및도구명'));
  }
  // SubRip은 소문자 <v> · <c>도 걷지 않는다.
  assert.deepEqual(R.parseSrt(srtOf('<v 진행자>안녕</v>')), ['<v 진행자>안녕</v>']);
  assert.deepEqual(R.parseSrt(srtOf('<c.x>안녕</c>')), ['<c.x>안녕</c>']);
  // WebVTT도 대문자 <C.x> · <V x>는 태그가 아니다(대소문자 구분).
  assert.deepEqual(R.parseSrt(vttOf('<C.x>안녕</C>')), ['<C.x>안녕</C>']);
});

test('r3 GA2: WebVTT 화자 이름은 대사에 끼워 넣지 않아 큐를 이은 「오징어 게임」을 잡는다', () => {
  const body = vttOf('<v 진행자>오징어</v>', '<v 진행자>게임</v>');
  assert.deepEqual(R.parseSrt(body), ['오징어', '게임']);
  const r = evalMeta(goodMeta(), { srtLines: R.parseSrt(body) });
  assert.ok(r.violations.some((x) => x.field === '자막파일:전체' && x.match === '오징어게임'), JSON.stringify(r.violations));
  const r2 = evalMeta(goodMeta({ captions: body }));
  assert.ok(r2.violations.some((x) => x.field === 'captions:전체' && x.match === '오징어게임'), JSON.stringify(r2.violations));
  // 한 큐 안에서 화자 태그가 둘이어도 화자 이름은 빠진다.
  assert.deepEqual(R.parseSrt(vttOf('<v.loud 진행자>오징어</v> <v 손님>게임</v>')), ['오징어 게임']);
});

test('r3 GA3: WebVTT 한글 클래스 이름 <c.강조>로 작품명을 쪼개도 잡는다', () => {
  const body = vttOf('<c.강조>오징어</c><c.강조>게임</c>');
  assert.deepEqual(R.parseSrt(body), ['오징어게임']);
  assert.ok(evalMeta(goodMeta(), { srtLines: R.parseSrt(body) }).violations.some((x) => x.match === '오징어게임'));
  assert.deepEqual(R.parseSrt(vttOf('<i.강조>블랙</i><b.x>핑크</b><00:00:01.500>춤')), ['블랙핑크춤']);
});

test('r3 GA19: <v 진행자></v>만 있는 WebVTT는 빈 자막이다(라이브러리 · 메타 · CLI 모두 막는다)', () => {
  const body = vttOf('<v 진행자></v>');
  assert.deepEqual(R.parseSrt(body), []);
  assert.ok(evalMeta(goodMeta({ captions: body })).violations.some((x) => x.code === 'EMPTY_CAPTIONS_SRT'));
  assert.ok(evalMeta(goodMeta(), { srtGroups: [R.parseSrt(body)] }).violations.some((x) => x.code === 'EMPTY_SRT_GROUP'));
  const d = tmp();
  const p = path.join(d, 'empty.vtt');
  fs.writeFileSync(p, body);
  const r = cli(['--메타', writeJson(d, 'm.json', goodMeta()), '--자막', p, '--기준일', '2026-12-09']);
  assert.equal(r.status, 1, r.stdout + r.stderr);
});

test('r3 A5 · GA17: <br> · <br/> · <br class="line"> · </br>을 모두 공백으로 바꿔 BTS를 잡는다', () => {
  for (const line of ['today<br class="line">bts<br class="line">cover', 'today</br>bts</br>cover', 'today<br>bts<br/>cover', 'today<BR CLASS="x"/>bts<br >cover']) {
    for (const body of [srtOf(line), vttOf(line)]) {
      assert.deepEqual(R.parseSrt(body), ['today bts cover'], line);
      const r = evalMeta(goodMeta(), { srtLines: R.parseSrt(body) });
      assert.ok(r.violations.some((x) => x.match === 'bts'), line + JSON.stringify(r.violations));
    }
  }
  // <bread>처럼 br로 시작하는 다른 글은 걷지 않는다.
  assert.deepEqual(R.parseSrt(srtOf('<bread>')), ['<bread>']);
});

test('r3 A6 · GA18: 접기 목록에 없는 확장 라틴 문자도 차단어 글자로 보존한다', () => {
  const hadiza = `Ha${cp(0x257)}iza`;
  const m = R.buildProtectedMatchers([hadiza]);
  assert.ok(hitTerms(`${hadiza} 무대`, 'title', m).some((x) => x.reason.includes(hadiza)));
  assert.ok(hitTerms(`#${hadiza.toLowerCase()}cover`, 'description', m).length > 0);
  assert.ok(hitTerms(`${hadiza.toUpperCase()} 무대`, 'title', m).length > 0);
  // 다른 라틴 글자로 바꾼 이름이나 더 긴 낱말은 같은 이름이 아니다.
  assert.deepEqual(hitTerms('Hadiza 무대', 'title', m).filter((x) => x.reason.includes(hadiza)), []);
  assert.deepEqual(hitTerms(`${hadiza}s 무대`, 'title', m).filter((x) => x.reason.includes(hadiza)), []);
  const ali = `${cp(0x18f)}li`;
  assert.ok(hitTerms(`${ali} 무대`, 'title', R.buildProtectedMatchers([ali])).length > 0);
  assert.ok(hitTerms(`${cp(0x259)}li 무대`, 'title', R.buildProtectedMatchers([ali])).length > 0);
  for (const [term, text] of [[`S${cp(0xf8)}ren`, 'Soren 무대'], [`M${cp(0xd8)}`, `M${cp(0xd8)} 무대`], [`S${cp(0x131)}la`, 'SILA 무대']]) {
    assert.ok(hitTerms(text, 'title', R.buildProtectedMatchers([term])).length > 0, term);
  }
  // 숫자로 끝나는 이름은 숫자가 더 붙으면 다른 이름이다.
  assert.deepEqual(hitTools('GPT-40 아님'), []);
});

test('r3 GA4: srtLines와 srtGroups를 함께 넘기면 어느 쪽도 지우지 않는다', () => {
  const r = evalMeta(goodMeta(), { srtLines: ['오징어게임'], srtGroups: [] });
  assert.ok(r.violations.some((x) => x.match === '오징어게임'), JSON.stringify(r.violations));
  assert.ok(r.violations.some((x) => x.code === 'EMPTY_SRT_GROUP'));
  const both = evalMeta(goodMeta(), { srtLines: ['오징어게임'], srtGroups: [['안녕하세요']] });
  assert.ok(both.violations.some((x) => x.field === '자막파일1:1' && x.match === '오징어게임'), JSON.stringify(both.violations));
  assert.ok(both.fieldsChecked.includes('자막파일2:1'));
  const g = evalMeta(goodMeta(), { srtLines: ['안녕'], srtGroups: [['블랙핑크 춤']] });
  assert.ok(g.violations.some((x) => x.field === '자막파일2:1' && x.match === '블랙핑크'));
  // 형식 검사도 따로 한다.
  assert.ok(evalMeta(goodMeta(), { srtLines: [3], srtGroups: [['안녕']] }).violations.some((x) => x.code === 'INVALID_SRT_LINES' && x.field === 'srtLines[0]'));
});

test('r3 GA5: 넘긴 srtGroups가 비었거나 빈 묶음 · 보이는 글자 없는 묶음이면 EMPTY_SRT_GROUP', () => {
  for (const g of ['오징어게임', null, {}, [], [[]], [R.parseSrt('')], [[ZWSP]], [['안녕'], []], [[BEL]], [[`${ZWSP}${BEL}`]]]) {
    const r = evalMeta(goodMeta(), { srtGroups: g });
    assert.equal(r.passed, false, JSON.stringify(g));
    assert.ok(r.violations.some((x) => x.code === 'EMPTY_SRT_GROUP'), JSON.stringify(g));
  }
  for (const g of [['안녕'], [['안녕', 3]], [[null]]]) {
    assert.ok(evalMeta(goodMeta(), { srtGroups: g }).violations.some((x) => x.code === 'INVALID_SRT_LINES'), JSON.stringify(g));
  }
  assert.equal(evalMeta(goodMeta(), { srtGroups: [['안녕하세요']] }).passed, true);
  assert.equal(evalMeta(goodMeta()).passed, true); // 넘기지 않으면 검사하지 않는다
});

test('r3 GA8: 자막 묶음이 하나면 「자막파일:N」, 둘 이상이면 「자막파일N:M」', () => {
  const one = evalMeta(goodMeta(), { srtGroups: [['안녕', '오징어게임']] });
  assert.ok(one.violations.some((x) => x.field === '자막파일:2'));
  assert.ok(one.fieldsChecked.includes('자막파일:전체'));
  assert.ok(!one.fieldsChecked.some((f) => /^자막파일\d/.test(f)));
  const nul = evalMeta(goodMeta(), { srtGroups: [['안녕', '오징어\u0000게임']] });
  assert.ok(nul.violations.some((x) => x.code === 'NULL_BYTE_IN_TEXT' && x.field === '자막파일:2'));
  const two = evalMeta(goodMeta(), { srtGroups: [['안녕'], ['오징어게임']] });
  assert.ok(two.violations.some((x) => x.field === '자막파일2:1'));
  const d = tmp();
  const meta = writeJson(d, 'm.json', goodMeta());
  const a = path.join(d, 'a.srt');
  fs.writeFileSync(a, srtOf('안녕', '블랙핑크 춤'));
  const j = JSON.parse(cli(['--메타', meta, '--자막', a, '--기준일', '2026-12-09', '--json']).stdout);
  assert.ok(j.violations.some((x) => x.field === '자막파일:2' && x.match === '블랙핑크'));
  assert.ok(j.fieldsChecked.includes('자막파일:전체'));
});

test('r3 GA16: 제어문자(\\p{Cc}) 한 글자는 빈 값이다', () => {
  for (const c of [0x7, 0x1, 0x1b, 0x7f, 0x85, 0x9f]) {
    const ch = cp(c);
    assert.equal(R.hasVisibleText(ch), false, c.toString(16));
    assert.equal(R.hasVisibleText(`${ch}${ZWSP} `), false, c.toString(16));
    const m = goodMeta({ similarityAudit: { ...goodMeta().similarityAudit, reviewer: ch } });
    assert.ok(evalMeta(m).violations.some((x) => x.field === 'similarityAudit.reviewer'), c.toString(16));
    assert.ok(evalMeta(goodMeta({ captions: srtOf(ch) })).violations.some((x) => x.code === 'EMPTY_CAPTIONS_SRT'), c.toString(16));
  }
  assert.equal(R.hasVisibleText(`a${BEL}`), true);
  // 제목 · 설명 · 자막이 모두 제어문자뿐이면 검사할 글이 없다.
  const empty = evalMeta(goodMeta({ title: BEL, description: BEL, hashtags: [BEL], captions: BEL }));
  assert.ok(empty.violations.some((x) => x.field === '(글)'), JSON.stringify(empty.violations));
});
