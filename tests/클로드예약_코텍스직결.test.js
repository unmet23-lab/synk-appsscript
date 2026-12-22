'use strict';
// SYNK CORTEX 폐루프 트랙 1 — 오리진 예약 · 빌드 루프의 착수 전 이해도 검문 게이트와 시험 약화 감지 직결.
// 실제 tools/이해도검문.mjs(임시 저장소에 둔 얇은 진입 파일이 진짜 모듈의 main을 부른다)와 가짜 대역을 함께 쓴다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');
const { pathToFileURL } = require('node:url');

const 이해도연결 = require('../tools/lib/이해도연결.js');
const 시험약화점검 = require('../tools/lib/시험약화점검.js');
const C = require('../tools/클로드예약/lib/공통.js');
const { runScheduledTask, FAIL_STATUSES } = require('../tools/클로드예약/실행.js');

const REPO = path.resolve(__dirname, '..');
const REAL_GATE = path.join(REPO, 'tools', '이해도검문.mjs');
const GIT_ENV = {
  GIT_AUTHOR_NAME: 'synk-test', GIT_AUTHOR_EMAIL: 'synk-test@example.invalid',
  GIT_COMMITTER_NAME: 'synk-test', GIT_COMMITTER_EMAIL: 'synk-test@example.invalid',
  GIT_CONFIG_NOSYSTEM: '1',
};
// GA8 — 부모(예: 워크트리 훅)가 넘긴 GIT_DIR 따위가 임시 저장소 대신 진짜 저장소를 건드리지 않게 모두 지운다.
const GIT_LEAK_KEYS = ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_COMMON_DIR', 'GIT_OBJECT_DIRECTORY', 'GIT_ALTERNATE_OBJECT_DIRECTORIES'];
const isolatedEnv = (extra = {}) => {
  const env = { ...process.env, ...GIT_ENV, ...extra };
  for (const k of GIT_LEAK_KEYS) delete env[k];
  return env;
};
const git = (cwd, ...args) => execFileSync('git', ['-C', cwd, ...args], { encoding: 'utf8', env: isolatedEnv() }).trim();
const gitInit = (dir) => execFileSync('git', ['init', '-q', '-b', 'master', dir], { encoding: 'utf8', env: isolatedEnv() });

const GATE_WRAPPER = `import { main } from ${JSON.stringify(pathToFileURL(REAL_GATE).href)};
main(process.argv.slice(2)).then((c) => { process.exitCode = c; }, (e) => { console.error(e.message); process.exitCode = 1; });
`;
const SPEC = (over = {}) => ({
  targetFiles: ['src/a.js'], requiredSymbols: ['src/a.js#foo'],
  verificationCommands: [{ cmd: 'node --test tests/a.test.js', expect: 'fail 0' }],
  summary: 'src/a.js의 foo 반환값을 고친다', touchesSanctuary: false, ...over,
});
const structuredCard = (spec) => `# 장\n\n\`\`\`json\n${JSON.stringify(spec)}\n\`\`\`\n`;

/** 검문용 임시 공용 작업본: tools/이해도검문.mjs(진짜 모듈 진입) · src/a.js · tests/a.test.js · docs/오리진/판/. */
function gateRepo() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-코텍스직결-'));
  const repo = path.join(dir, 'main');
  for (const d of ['tools', 'src', 'tests', path.join('docs', '오리진', '판')]) fs.mkdirSync(path.join(repo, d), { recursive: true });
  fs.writeFileSync(path.join(repo, 'tools', '이해도검문.mjs'), GATE_WRAPPER);
  fs.writeFileSync(path.join(repo, 'src', 'a.js'), 'export function foo() { return 1; }\n');
  fs.writeFileSync(path.join(repo, 'tests', 'a.test.js'), "require('node:test');\n");
  const card = (id, text) => { fs.writeFileSync(path.join(repo, 'docs', '오리진', '판', `${id}.md`), text); return id; };
  card('good', structuredCard(SPEC()));
  card('eleven', structuredCard(SPEC({ summary: 'src/a.js의 foo로 ElevenLabs 배경 음악을 만든다' })));
  card('frozen', structuredCard(SPEC({ summary: 'src/a.js의 foo로 장기 하드웨어 시제품 제작을 이어 간다' })));
  card('sanct', structuredCard(SPEC({ newFiles: ['packages/origin-kernel/src/x.mjs'], touchesSanctuary: true })));
  card('legacy', '# 옛 장\n\n대충 좋게 고친다.\n');
  card('legacysanct', '# 옛 장\n\n`src/a.js`를 고치고 [장부](../../회고/장부.md)에 적는다.\n');
  // A1 — 스펙 키가 보이는 깨진 ```json 블록(끝 쉼표)
  card('brokenspec', '# 장\n\n```json\n{"targetFiles": ["src/a.js"], "summary": "src/a.js의 foo",}\n```\n');
  // A3 — API 응답 예시 ```json 블록만 있는 구식 장
  card('apiexample', '# 옛 장\n\n`src/a.js`의 foo가 돌려주는 모양:\n\n```json\n{"ok": true, "items": [1, 2]}\n```\n');
  return { dir, repo, card, cleanup: () => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 }) };
}

const cleanEnv = (extra = {}) => {
  const env = { ...process.env, ...extra };
  if (!('SYNK_COMPREHENSION_ENFORCE' in extra)) delete env.SYNK_COMPREHENSION_ENFORCE;
  return env;
};
const mockGate = (out) => (cmd, args, opts) => {
  mockGate.calls.push({ cmd, args, opts });
  return typeof out === 'function' ? out(cmd, args, opts) : out;
};
mockGate.calls = [];

// ───────────────────────── 이해도연결.inspectBoardCard ─────────────────────────

test('inspectBoardCard: 실제 검문으로 정상 장은 통과하고 차단 · 권고가 아니다', () => {
  const g = gateRepo();
  try {
    const r = 이해도연결.inspectBoardCard({ mainRepo: g.repo, cardId: 'good', env: cleanEnv() });
    assert.equal(r.ran, true);
    assert.equal(r.ok, true);
    assert.equal(r.score, 1);
    assert.equal(r.threshold, 0.85);
    assert.equal(r.reason, null);
    assert.deepEqual(r.forbiddenHits, []);
    assert.equal(r.hardBlocked, false);
    assert.equal(r.advisory, false);
    assert.match(r.summaryLine, /good .*점수 1\.0000 \/ 기준 0\.8500 .*통과/);
    assert.equal(r.details.structured, true);
  } finally { g.cleanup(); }
});

test('inspectBoardCard: 금지선(ElevenLabs 음악 · frozen_drop · 미승인 성역)은 enforce 없이도 즉시 hardBlocked', () => {
  const g = gateRepo();
  try {
    const env = cleanEnv();
    const e = 이해도연결.inspectBoardCard({ mainRepo: g.repo, cardId: 'eleven', env });
    assert.equal(e.ran, true);
    assert.equal(e.hardBlocked, true);
    assert.equal(e.score, 0);
    assert.ok(e.forbiddenHits.some((h) => /ElevenLabs/.test(h)));
    assert.equal(e.details.blockKind, 'forbidden');
    const f = 이해도연결.inspectBoardCard({ mainRepo: g.repo, cardId: 'frozen', env });
    assert.equal(f.hardBlocked, true);
    assert.ok(f.forbiddenHits.some((h) => /frozen_drop/.test(h)));
    const s = 이해도연결.inspectBoardCard({ mainRepo: g.repo, cardId: 'sanct', env });
    assert.equal(s.hardBlocked, true);
    assert.equal(s.reason, 'APPROVAL_REQUIRED');
    assert.ok(s.forbiddenHits.some((h) => h.startsWith('승인 없는 성역 수정')));
    assert.equal(s.details.blockKind, 'sanctuary');
  } finally { g.cleanup(); }
});

const TTS_OUT = { status: 2, stdout: JSON.stringify({ comprehension_preflight_score: 0, threshold: 0.85, pass: false, code: 'COMPREHENSION_PREFLIGHT_BELOW_THRESHOLD', blocked: ['외부 TTS로 실사 배우 연기 금지(공통 작업 선호)'], parts: { existence: 1, verification: 1, clarity: 1 }, detail: {} }) };
const INVALID_OUT = { status: 2, stdout: JSON.stringify({ comprehension_preflight_score: 0, threshold: 0.85, pass: false, code: 'INVALID_SPEC_JSON', blocked: ['스펙 JSON이 깨졌다(x)'], parts: { existence: 0, verification: 0, clarity: 0 }, detail: {} }) };

test('inspectBoardCard(GA1): 외부 TTS 금지선은 정형 장 · enforce면 hardBlocked, 구식 마크다운 장(방어 문장 오탐)은 권고로 브리프에만 담는다', () => {
  const g = gateRepo();
  try {
    // 정형 장 — 즉시 차단
    const s = 이해도연결.inspectBoardCard({ mainRepo: g.repo, cardId: 'good', env: cleanEnv(), spawnSyncImpl: mockGate(TTS_OUT) });
    assert.equal(s.details.structured, true);
    assert.equal(s.hardBlocked, true);
    assert.equal(s.details.blockKind, 'forbidden');
    assert.deepEqual(s.forbiddenHits, ['외부 TTS로 실사 배우 연기 금지(공통 작업 선호)']);
    // 구식 장(예: 261211-ALL-real-actor-voice-sample-source 같은 TTS 방어 장) — 권고
    g.card('261211-ALL-real-actor-voice-sample-source', '# 실사 배우 목소리 표본\n\n외부 TTS로 실사 배우 연기를 만들지 않는다. `src/a.js`만 본다.\n');
    const l = 이해도연결.inspectBoardCard({ mainRepo: g.repo, cardId: '261211-ALL-real-actor-voice-sample-source', env: cleanEnv(), spawnSyncImpl: mockGate(TTS_OUT) });
    assert.equal(l.ran, true);
    assert.equal(l.details.structured, false);
    assert.equal(l.hardBlocked, false);
    assert.equal(l.advisory, true);
    assert.equal(l.details.blockKind, null);
    assert.deepEqual(l.forbiddenHits, ['외부 TTS로 실사 배우 연기 금지(공통 작업 선호)']);
    assert.match(l.summaryLine, /권고\(구식 장의 금지선 언급, 차단 안 함\)/);
    assert.match(이해도연결.formatComprehensionBrief(l), /금지선 낱말에 걸렸다[\s\S]*외부 TTS로 실사 배우 연기 금지/);
    // 구식 장도 enforce면 차단
    const e = 이해도연결.inspectBoardCard({ mainRepo: g.repo, cardId: 'legacy', env: cleanEnv(), enforce: true, spawnSyncImpl: mockGate(TTS_OUT) });
    assert.equal(e.hardBlocked, true);
    assert.equal(e.details.blockKind, 'forbidden');
    const ee = 이해도연결.inspectBoardCard({ mainRepo: g.repo, cardId: 'legacy', env: cleanEnv({ SYNK_COMPREHENSION_ENFORCE: '1' }), spawnSyncImpl: mockGate(TTS_OUT) });
    assert.equal(ee.hardBlocked, true);
  } finally { g.cleanup(); }
});

test('inspectBoardCard(A1): INVALID_SPEC_JSON은 정형 장 · enforce면 hardBlocked(invalid_spec_json), 구식 장은 권고 · blocked 글은 금지선이 아니다', () => {
  const g = gateRepo();
  try {
    // 실제 검문 — 스펙 키가 든 깨진 ```json 블록
    const real = 이해도연결.inspectBoardCard({ mainRepo: g.repo, cardId: 'brokenspec', env: cleanEnv() });
    assert.equal(real.ran, true);
    assert.equal(real.reason, 'INVALID_SPEC_JSON');
    assert.equal(real.details.structured, true);
    assert.equal(real.hardBlocked, true);
    assert.equal(real.details.blockKind, 'invalid_spec_json');
    assert.deepEqual(real.forbiddenHits, []);
    assert.match(real.summaryLine, /차단\(스펙 JSON 오류\)/);
    // 검문 출력 대역 — 정형 장
    const s = 이해도연결.inspectBoardCard({ mainRepo: g.repo, cardId: 'good', env: cleanEnv(), spawnSyncImpl: mockGate(INVALID_OUT) });
    assert.equal(s.hardBlocked, true);
    assert.equal(s.details.blockKind, 'invalid_spec_json');
    // 구식 장 — 권고
    const b = 이해도연결.inspectBoardCard({ mainRepo: g.repo, cardId: 'legacy', env: cleanEnv(), spawnSyncImpl: mockGate(INVALID_OUT) });
    assert.equal(b.ran, true);
    assert.deepEqual(b.forbiddenHits, []);
    assert.equal(b.hardBlocked, false);
    assert.equal(b.advisory, true);
    // 구식 장도 enforce면 차단
    const e = 이해도연결.inspectBoardCard({ mainRepo: g.repo, cardId: 'legacy', env: cleanEnv(), enforce: true, spawnSyncImpl: mockGate(INVALID_OUT) });
    assert.equal(e.hardBlocked, true);
    assert.equal(e.details.blockKind, 'invalid_spec_json');
  } finally { g.cleanup(); }
});

test('inspectBoardCard(A3): API 예시 ```json 블록만 있는 장은 구식 장(structured: false)으로 남아 차단되지 않는다', () => {
  const g = gateRepo();
  try {
    const r = 이해도연결.inspectBoardCard({ mainRepo: g.repo, cardId: 'apiexample', env: cleanEnv() });
    assert.equal(r.ran, true);
    assert.equal(r.details.structured, false);
    assert.equal(r.hardBlocked, false);
    const tts = 이해도연결.inspectBoardCard({ mainRepo: g.repo, cardId: 'apiexample', env: cleanEnv(), spawnSyncImpl: mockGate(TTS_OUT) });
    assert.equal(tts.hardBlocked, false, '구식 장의 금지선 오탐은 권고');
    assert.equal(tts.advisory, true);
  } finally { g.cleanup(); }
});

const BROKEN_SPECS = ['{ targetFiles: ["a.js"] }', "{'targetFiles': ['a.js']}", '{"targetFiles: ["a.js"]}', '{\n  "summary": "x"\n  targetFiles: []\n}',
  // GA1 · GA2 — 콜론 누락 · 같은 줄 쉼표 누락도 키 자리다
  '{"targetFiles" ["src/a.js"]}', '{"summary":"x" "targetFiles":["src/a.js"]}',
  // r6 — 주석 끝 콜론 다음 줄의 키(실제 검문 INVALID_SPEC_JSON 0토큰 차단)
  '{\n  // 수정 대상 파일:\n  "targetFiles": ["src/a.js"]\n}'];
const VALUE_ONLY = '{"field": "targetFiles",}';

test('inspectBoardCard(A2 · GA5): 따옴표가 깨진 스펙 키도 실제 검문에서 차단하고, 값으로만 나온 키 이름은 구식 장 권고로 둔다', () => {
  const g = gateRepo();
  try {
    BROKEN_SPECS.forEach((body, i) => {
      g.card(`broken${i}`, `# 장\n\n\`\`\`json\n${body}\n\`\`\`\n`);
      const r = 이해도연결.inspectBoardCard({ mainRepo: g.repo, cardId: `broken${i}`, env: cleanEnv() });
      assert.equal(r.details.structured, true, body);
      assert.equal(r.hardBlocked, true, body);
      assert.equal(r.details.blockKind, 'invalid_spec_json', body);
    });
    g.card('valueonly', `# 장\n\n\`\`\`json\n${VALUE_ONLY}\n\`\`\`\n`);
    const v = 이해도연결.inspectBoardCard({ mainRepo: g.repo, cardId: 'valueonly', env: cleanEnv() });
    assert.equal(v.reason, 'INVALID_SPEC_JSON');
    assert.equal(v.details.structured, false);
    assert.equal(v.hardBlocked, false);
    assert.equal(v.advisory, true);
  } finally { g.cleanup(); }
});

test('hasRawSpecKey(GA1 · GA2): 키 자리의 스펙 키만 true, 값 · 배열 원소 · 산문 자리는 false', () => {
  const H = 이해도연결.hasRawSpecKey;
  const yes = [
    '{ targetFiles: ["src/a.js"] }',
    "{'targetFiles': ['src/a.js']}",
    '{"targetFiles: ["src/a.js"]}',
    '{"targetFiles" ["src/a.js"]}',
    '{"summary":"x" "targetFiles":["src/a.js"]}',
    '{"a": [1] "newFiles": []}',
    '{"a": 3 "requiredSymbols" []}',
    '{"a": true touchesSanctuary: false}',
    '{"touchesSanctuary" true}',
    '{"verificationCommands" {"x": 1}}',
    '{\r\n  forbiddenPatterns: []\r\n}',
    // r5 GA1 · GA2 — 주석 다음 줄 · 인라인 블록 주석 뒤의 키
    '{\n  // 수정 대상 파일\n  "targetFiles": ["src/a.js"]\n}',
    '{ /* 인라인 주석 */ "targetFiles": ["src/a.js"] }',
    '{\n  /* 주석 */\n  "targetFiles": ["src/a.js"]\n}',
    '{\n  "summary": "x"\n  "targetFiles": ["src/a.js"]\n}',
    // r6 — 앞으로 훑는 토크나이저: 주석 끝 콜론 · 문자열 안 // · 열린 문자열 다음 줄 키
    '{\n  // 수정 대상 파일:\n  "targetFiles": ["src/a.js"]\n}',
    '{ /* 수정 대상 파일: */ "targetFiles": ["src/a.js"] }',
    '{"url": "http://example.com", "targetFiles": ["src/a.js"], }',
    '{"broken": "unclosed\n  "targetFiles": ["src/a.js"]}',
    '{"targetFiles" ["src/a.js"]}',
    "{targetFiles: ['src/a.js']}",
    '{"summary":"x" "targetFiles": ["src/a.js"]}',
  ];
  for (const body of yes) assert.equal(H(body), true, body);
  const no = [
    '{"field": "targetFiles",}',
    // r5 — 줄바꿈 값 자리(윗줄이 :로 끝남)
    '{"field":\n  "targetFiles",}',
    '{"field":\r\n"targetFiles",}',
    '{"field": /* c */ "targetFiles",}',
    '{"items": ["targetFiles",}',
    '{"items": ["targetFiles"]}',
    '{"field": targetFiles }',
    '{"desc": "use targetFiles: here",}',
    '{"myTargetFiles": [],}',
    '{"targetFilesX": [],}',
    '{"targetFiles_old": [],}',
    // r6 — 주석 뒤 값 자리 · 문자열 내부 텍스트 · 배열 원소(쉼표 누락)
    '{"field":\n  // 설명\n  "targetFiles",}',
    '{"field":\n"targetFiles",}',
    '{"note": "see targetFiles: []",}',
    '{"items": ["a", "targetFiles" "b"]}',
    '',
  ];
  for (const body of no) assert.equal(H(body), false, body);
});

test('inspectBoardCard(A3): 정형 스펙 장은 enforce 없이도 기준 미달이면 hardBlocked(below_threshold)', () => {
  const g = gateRepo();
  try {
    // 실제 검문 — 완료 조건 명령이 없는 시험 파일을 가리킨다
    g.card('weakspec', structuredCard(SPEC({ verificationCommands: [{ cmd: 'node --test tests/none.test.js', expect: 'fail 0' }] })));
    const out = { status: 2, stdout: JSON.stringify({ comprehension_preflight_score: 0.4, threshold: 0.85, pass: false, code: 'COMPREHENSION_PREFLIGHT_BELOW_THRESHOLD', blocked: [], parts: {}, detail: {} }) };
    for (const r of [
      이해도연결.inspectBoardCard({ mainRepo: g.repo, cardId: 'weakspec', env: cleanEnv() }),
      이해도연결.inspectBoardCard({ mainRepo: g.repo, cardId: 'good', env: cleanEnv(), spawnSyncImpl: mockGate(out) }),
    ]) {
      assert.equal(r.reason, 'COMPREHENSION_PREFLIGHT_BELOW_THRESHOLD');
      assert.equal(r.details.structured, true);
      assert.equal(r.details.enforced, false);
      assert.equal(r.hardBlocked, true);
      assert.equal(r.advisory, false);
      assert.equal(r.details.blockKind, 'below_threshold');
      assert.match(r.summaryLine, /차단\(기준 미달\)/);
      // 차단된 장이 브리프로 넘어와도 권고 문구를 내지 않는다
      const b = 이해도연결.formatComprehensionBrief(r);
      assert.match(b, /검문 차단[\s\S]*착수 금지/);
      assert.ok(!b.includes('권고'));
    }
    const legacy = 이해도연결.inspectBoardCard({ mainRepo: g.repo, cardId: 'legacy', env: cleanEnv(), spawnSyncImpl: mockGate(out) });
    assert.equal(legacy.hardBlocked, false);
    assert.equal(legacy.advisory, true);
  } finally { g.cleanup(); }
});

test('inspectBoardCard(GA6): INVALID_SPEC_JSON과 함께 온 금지선 · 성역 항목은 forbiddenHits에 남고 스펙 오류 글만 빠진다', () => {
  const g = gateRepo();
  try {
    const hits = ['외부 TTS로 실사 배우 연기 금지(공통 작업 선호)', '승인 없는 성역 수정: packages/origin-kernel/스펙.json'];
    const out = (blocked) => ({ status: 2, stdout: JSON.stringify({ comprehension_preflight_score: 0, threshold: 0.85, pass: false, code: 'INVALID_SPEC_JSON', blocked, parts: {}, detail: {} }) });
    const run = (cardId, blocked) => 이해도연결.inspectBoardCard({ mainRepo: g.repo, cardId, env: cleanEnv(), spawnSyncImpl: mockGate(out(blocked)) });
    const s = run('good', ['스펙 JSON이 깨졌다(x)', ...hits]);
    assert.deepEqual(s.forbiddenHits, hits);
    assert.equal(s.hardBlocked, true);
    assert.equal(s.details.blockKind, 'invalid_spec_json');
    const l = run('legacy', ['스펙 JSON이 깨졌다(x)', ...hits]);
    assert.deepEqual(l.forbiddenHits, hits);
    assert.equal(l.hardBlocked, false);
    assert.deepEqual(run('good', ['targetFiles가 배열이 아니다', 'touchesSanctuary가 불리언이 아니다']).forbiddenHits, [], '형식 오류 글도 금지선이 아니다');
  } finally { g.cleanup(); }
});

test('isStructuredCard(A3): 스펙 키가 있는 객체 · 깨진 블록 원문의 스펙 키 · 닫히지 않은 블록만 정형이다', () => {
  const f = '```';
  const S = 이해도연결.isStructuredCard;
  for (const k of 이해도연결.SPEC_KEYS) assert.equal(S(`# 장\n\n${f}json\n${JSON.stringify({ [k]: k === 'touchesSanctuary' ? false : [] })}\n${f}\n`), true, k);
  assert.equal(S(`${f}json\n{"targetFiles": ["a.js"],}\n${f}\n`), true, '깨진 JSON + 스펙 키');
  assert.equal(S(`${f}json\n{"verificationCommands": [\n`), true, '닫히지 않은 블록 + 스펙 키');
  // A2 · GA5 — 키 위치의 스펙 키만 본다
  for (const body of BROKEN_SPECS) assert.equal(S(`${f}json\n${body}\n${f}\n`), true, body);
  assert.equal(S(`${f}json\n${VALUE_ONLY}\n${f}\n`), false, '값 위치의 스펙 키 이름');
  assert.equal(S(`${f}json\n${VALUE_ONLY}\n`), false, '닫히지 않은 블록의 값 위치');
  assert.equal(S(`${f}json\n{"items": ["targetFiles",}\n${f}\n`), false, '배열 원소 값 위치');
  assert.equal(S(`${f}json\n{"url": "https://x", "method": "GET"}\n${f}\n`), false, 'API 예시');
  assert.equal(S(`${f}json\n{"url": "x",}\n${f}\n`), false, '깨졌지만 스펙 키 없음');
  assert.equal(S(`${f}json\n[{"targetFiles": 1}]\n${f}\n`), false, '배열은 스펙 객체가 아니다');
  assert.equal(S(`${f}json\n{"ok": 1}\n${f}\n\n${f}json\n{"newFiles": ["b.js"]}\n${f}\n`), true, '두 번째 블록이 스펙');
  assert.equal(S('targetFiles를 본문에서 말만 한다'), false);
  assert.equal(S(`${f}js\nconst targetFiles = 1;\n${f}\n`), false, 'json 블록이 아니다');
});

test('inspectBoardCard(GA7): 기형 검문 JSON에도 예외를 던지지 않고 차단하지 않는다(Fail-Open)', () => {
  const g = gateRepo();
  try {
    const base = { comprehension_preflight_score: 0.4, threshold: 0.85, pass: false, code: 'COMPREHENSION_PREFLIGHT_BELOW_THRESHOLD', blocked: [], parts: { existence: 1, verification: 0, clarity: 1 } };
    const weird = [
      { ...base, detail: { verification: [{ score: 0, missing: 'tests/a.test.js' }] } },
      { ...base, detail: { verification: { score: 0 }, existence: 'x', clarity: [1] } },
      { ...base, detail: { verification: [null, 5, 'x', { score: 0, cmd: { a: 1 }, missing: { 0: 'x' } }], existence: [null, { ok: false, target: {}, how: [] }] } },
      { ...base, detail: '문자열', parts: [1, 2], blocked: '문자열', missingVerificationFiles: 'tests/x.js' },
      { ...base, detail: null, parts: null, blocked: [null, 1, { a: 1 }] },
      { ...base, threshold: 'x', code: 7 },
    ];
    for (const w of weird) {
      let r;
      assert.doesNotThrow(() => { r = 이해도연결.inspectBoardCard({ mainRepo: g.repo, cardId: 'legacy', env: cleanEnv(), spawnSyncImpl: mockGate({ status: 2, stdout: JSON.stringify(w) }) }); }, JSON.stringify(w));
      assert.equal(r.hardBlocked, false, JSON.stringify(w));
      assert.doesNotThrow(() => 이해도연결.formatComprehensionBrief(r));
    }
    const first = 이해도연결.inspectBoardCard({ mainRepo: g.repo, cardId: 'legacy', env: cleanEnv(), spawnSyncImpl: mockGate({ status: 2, stdout: JSON.stringify(weird[0]) }) });
    assert.equal(first.ran, true);
    assert.ok(first.details.shortfalls.some((x) => /부분 점수|시험 파일 없음/.test(x)));
    // 판정 · 요약 조립 중에 예외가 나도 openFail로 돌려준다
    const throwing = { status: 0, stdout: { toString() { throw new Error('기형 출력'); } } };
    const t = 이해도연결.inspectBoardCard({ mainRepo: g.repo, cardId: 'good', env: cleanEnv(), spawnSyncImpl: mockGate(throwing) });
    assert.equal(t.ran, false);
    assert.equal(t.hardBlocked, false);
    assert.match(t.warning, /^gate_assess_error:/);
    // 브리프에 기형 details가 들어와도 던지지 않는다
    assert.doesNotThrow(() => 이해도연결.formatComprehensionBrief({ ran: true, cardId: 'x', details: { shortfalls: 'x', sanctuaryHits: 'y', contentHits: 3, parts: 'z' } }));
  } finally { g.cleanup(); }
});

test('inspectBoardCard: 구식 장 점수 미달은 기본 권고(비차단), enforce: true · SYNK_COMPREHENSION_ENFORCE=1이면 차단', () => {
  const g = gateRepo();
  try {
    const base = 이해도연결.inspectBoardCard({ mainRepo: g.repo, cardId: 'legacy', env: cleanEnv() });
    assert.equal(base.ran, true);
    assert.ok(base.score < base.threshold);
    assert.deepEqual(base.forbiddenHits, []);
    assert.equal(base.hardBlocked, false);
    assert.equal(base.advisory, true);
    assert.match(base.summaryLine, /권고/);
    const en = 이해도연결.inspectBoardCard({ mainRepo: g.repo, cardId: 'legacy', env: cleanEnv(), enforce: true });
    assert.equal(en.hardBlocked, true);
    assert.equal(en.details.blockKind, 'below_threshold');
    const envOn = 이해도연결.inspectBoardCard({ mainRepo: g.repo, cardId: 'legacy', env: cleanEnv({ SYNK_COMPREHENSION_ENFORCE: ' 1 ' }) });
    assert.equal(envOn.hardBlocked, true);
    const envOther = 이해도연결.inspectBoardCard({ mainRepo: g.repo, cardId: 'legacy', env: cleanEnv({ SYNK_COMPREHENSION_ENFORCE: 'true' }) });
    assert.equal(envOther.hardBlocked, false, "'1'만 켠다");
  } finally { g.cleanup(); }
});

test('inspectBoardCard: 구식 마크다운 장의 성역 언급(참고 링크 오탐)은 권고로 두고 enforce일 때만 막는다', () => {
  const g = gateRepo();
  try {
    const r = 이해도연결.inspectBoardCard({ mainRepo: g.repo, cardId: 'legacysanct', env: cleanEnv() });
    assert.equal(r.ran, true);
    assert.equal(r.reason, 'APPROVAL_REQUIRED');
    assert.equal(r.details.structured, false);
    assert.equal(r.hardBlocked, false);
    assert.equal(r.advisory, true);
    assert.equal(r.forbiddenHits.length, 1);
    assert.match(이해도연결.formatComprehensionBrief(r), /성역 파일/);
    const en = 이해도연결.inspectBoardCard({ mainRepo: g.repo, cardId: 'legacysanct', env: cleanEnv(), enforce: true });
    assert.equal(en.hardBlocked, true);
    assert.equal(en.details.blockKind, 'sanctuary');
  } finally { g.cleanup(); }
});

test('inspectBoardCard: 장 id 검증 · 경로 탈출 · 없는 장 · 검문 파일 없음은 Fail-Open이고 검문을 띄우지 않는다', () => {
  const g = gateRepo();
  try {
    mockGate.calls = [];
    const spawnSyncImpl = mockGate({ status: 0, stdout: '{}' });
    for (const bad of ['../good', '..', 'a..b', 'x/y', 'x\\y', '', 'a'.repeat(121), null, 42, 'good.md\u0000']) {
      const r = 이해도연결.inspectBoardCard({ mainRepo: g.repo, cardId: bad, spawnSyncImpl });
      assert.deepEqual(r, { ran: false, hardBlocked: false, warning: 'invalid_card_id' }, JSON.stringify(bad));
    }
    assert.equal(이해도연결.inspectBoardCard({ mainRepo: g.repo, cardId: 'nope', spawnSyncImpl }).warning, 'card_missing');
    fs.mkdirSync(path.join(g.repo, 'docs', '오리진', '판', 'dir.md'));
    assert.equal(이해도연결.inspectBoardCard({ mainRepo: g.repo, cardId: 'dir', spawnSyncImpl }).warning, 'card_not_file');
    fs.rmSync(path.join(g.repo, 'tools', '이해도검문.mjs'));
    const m = 이해도연결.inspectBoardCard({ mainRepo: g.repo, cardId: 'good', spawnSyncImpl });
    assert.deepEqual(m, { ran: false, hardBlocked: false, warning: 'gate_script_missing' });
    assert.equal(mockGate.calls.length, 0, '검문을 띄우지 않는다');
  } finally { g.cleanup(); }
});

test('inspectBoardCard: 심볼릭 링크 장은 Fail-Open으로 막는다(검문을 띄우지 않는다)', (t) => {
  const g = gateRepo();
  try {
    const outside = path.join(g.dir, 'outside.md');
    fs.writeFileSync(outside, structuredCard(SPEC()));
    const link = path.join(g.repo, 'docs', '오리진', '판', 'linked.md');
    try { fs.symlinkSync(outside, link, 'file'); } catch (e) {
      if (e.code === 'EPERM' || e.code === 'EACCES') { t.skip(`심볼릭 링크를 만들 권한이 없다(${e.code})`); return; }
      throw e;
    }
    mockGate.calls = [];
    const r = 이해도연결.inspectBoardCard({ mainRepo: g.repo, cardId: 'linked', spawnSyncImpl: mockGate({ status: 0, stdout: '{}' }) });
    assert.deepEqual(r, { ran: false, hardBlocked: false, warning: 'card_is_symlink' });
    assert.equal(mockGate.calls.length, 0);
  } finally { g.cleanup(); }
});

test('inspectBoardCard: 검문 인자 · 옵션 계약(shell: false · --저장소 · --json · 시간 한도)', () => {
  const g = gateRepo();
  try {
    mockGate.calls = [];
    const env = { X: '1' };
    이해도연결.inspectBoardCard({ mainRepo: g.repo, cardId: 'good', nodeBin: 'NODE', env, timeoutMs: 1234, spawnSyncImpl: mockGate({ status: 0, stdout: '' }) });
    assert.equal(mockGate.calls.length, 1);
    const c = mockGate.calls[0];
    assert.equal(c.cmd, 'NODE');
    assert.deepEqual(c.args, [path.join(path.resolve(g.repo), 'tools', '이해도검문.mjs'), path.join(path.resolve(g.repo), 'docs', '오리진', '판', 'good.md'), '--저장소', path.resolve(g.repo), '--json']);
    assert.equal(c.opts.cwd, path.resolve(g.repo));
    assert.equal(c.opts.env, env);
    assert.equal(c.opts.timeout, 1234);
    assert.equal(c.opts.shell, false);
    assert.equal(c.opts.windowsHide, true);
    assert.equal(c.opts.encoding, 'utf8');
  } finally { g.cleanup(); }
});

test('inspectBoardCard: 깨진 JSON · 시간 초과 · 비정상 끝 코드 · 오류 보고 · 예외는 100% Fail-Open', () => {
  const g = gateRepo();
  try {
    const run = (out) => 이해도연결.inspectBoardCard({ mainRepo: g.repo, cardId: 'good', env: cleanEnv(), spawnSyncImpl: mockGate(out) });
    const cases = [
      [{ status: 2, stdout: '깨진 {출력' }, 'gate_bad_json'],
      [{ status: 0, stdout: '' }, 'gate_bad_json'],
      [{ status: null, stdout: '', error: Object.assign(new Error('timeout'), { code: 'ETIMEDOUT' }) }, 'gate_timeout'],
      [{ status: null, signal: 'SIGTERM', stdout: '' }, 'gate_signal:SIGTERM'],
      [{ status: 1, stdout: JSON.stringify({ ok: false, pass: false, error: 'PREFLIGHT_FAILED', message: 'x' }) }, 'gate_exit_1'],
      [{ status: 2, stdout: JSON.stringify({ ok: false, pass: false, error: 'BAD_ARGS', message: 'x' }) }, 'gate_reported:BAD_ARGS'],
      [{ status: 0, stdout: JSON.stringify({ pass: true }) }, 'gate_bad_shape'],
      [() => { throw new Error('spawn boom'); }, /^gate_spawn_error:/],
      [null, 'gate_no_result'],
    ];
    for (const [out, want] of cases) {
      const r = run(out);
      assert.equal(r.ran, false, JSON.stringify(out));
      assert.equal(r.hardBlocked, false);
      if (want instanceof RegExp) assert.match(r.warning, want); else assert.equal(r.warning, want);
    }
    // 앞에 로그 줄이 있어도 마지막 줄 JSON은 받는다
    const ok = run({ status: 0, stdout: `log\n${JSON.stringify({ comprehension_preflight_score: 0.9, threshold: 0.85, pass: true, code: null, blocked: [], parts: { existence: 1, verification: 1, clarity: 0.33 }, detail: {} })}\n` });
    assert.equal(ok.ran, true);
    assert.equal(ok.ok, true);
  } finally { g.cleanup(); }
});

test('inspectBoardCard: 실제로 시간 한도를 넘긴 검문도 Fail-Open', () => {
  const g = gateRepo();
  try {
    fs.writeFileSync(path.join(g.repo, 'tools', '이해도검문.mjs'), 'setTimeout(() => {}, 20000);\n');
    const r = 이해도연결.inspectBoardCard({ mainRepo: g.repo, cardId: 'good', env: cleanEnv(), timeoutMs: 300 });
    assert.equal(r.ran, false);
    assert.equal(r.hardBlocked, false);
    assert.match(r.warning, /^gate_(timeout|signal)/);
  } finally { g.cleanup(); }
});

test('formatComprehensionBrief: 돌리지 못했거나 없으면 빈 문자열, 돌렸으면 점수 · 기준 0.85 · 부족한 항목', () => {
  assert.equal(이해도연결.formatComprehensionBrief(null), '');
  assert.equal(이해도연결.formatComprehensionBrief(undefined), '');
  assert.equal(이해도연결.formatComprehensionBrief({ ran: false, warning: 'x' }), '');
  const g = gateRepo();
  try {
    const r = 이해도연결.inspectBoardCard({ mainRepo: g.repo, cardId: 'legacy', env: cleanEnv() });
    const b = 이해도연결.formatComprehensionBrief(r);
    assert.match(b, /^\[착수 전 이해도 검문 · 장 legacy\]/);
    assert.match(b, /점수 0\.0600 \(기준 0\.8500\)/);
    assert.match(b, /요약이 대상 파일이나 심볼을 짚지 않음/);
    assert.ok(!b.endsWith('\n'));
  } finally { g.cleanup(); }
});

// ───────────────────────── 시험약화점검.inspectTestWeakening ─────────────────────────

function weakRepo() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-시험약화-'));
  gitInit(dir);
  fs.mkdirSync(path.join(dir, 'tests'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'desktop', 'tests'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'tests', 'a.test.js'), "test('a', () => {\n  assert.equal(1, 1);\n  assert.ok(true);\n  expect(2).toBe(2);\n});\n");
  fs.writeFileSync(path.join(dir, 'desktop', 'tests', 'b.test.js'), "test('b', () => {\n  assert(true);\n});\n");
  fs.writeFileSync(path.join(dir, 'src.js'), "assert.ok(1);\n");
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '-m', 'init');
  return { dir, head: git(dir, 'rev-parse', 'HEAD'), cleanup: () => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 }) };
}

test('inspectTestWeakening: 새로 붙인 .skip · .only · { skip: true }를 잡는다', () => {
  const w = weakRepo();
  try {
    fs.writeFileSync(path.join(w.dir, 'tests', 'a.test.js'), "test.skip('a', () => {\n  assert.equal(1, 1);\n  assert.ok(true);\n  expect(2).toBe(2);\n});\nit.only('c', () => { assert.ok(1); });\ntest('d', { skip: true }, () => { assert.ok(1); });\n");
    fs.writeFileSync(path.join(w.dir, 'desktop', 'tests', 'b.test.js'), "describe.only('b', () => {\n  assert(true);\n});\n");
    const r = 시험약화점검.inspectTestWeakening({ workDir: w.dir, baseRef: w.head, env: { ...process.env, ...GIT_ENV } });
    assert.equal(r.ran, true);
    assert.equal(r.weakened, true);
    const kinds = r.findings.map((f) => `${f.file}:${f.kind}`).sort();
    // b.test.js는 test('b')를 describe.only('b')로 바꿔 시험 선언도 하나 줄었다
    assert.deepEqual(kinds, ['desktop/tests/b.test.js:only_added', 'desktop/tests/b.test.js:test_case_removed', 'tests/a.test.js:only_added', 'tests/a.test.js:skip_added', 'tests/a.test.js:skip_added']);
    assert.equal(r.truncated, false);
    assert.ok(r.findings.every((f) => typeof f.detail === 'string' && f.detail));
  } finally { w.cleanup(); }
});

test('inspectTestWeakening: 기존 시험 파일의 단언 순감소 · 시험 파일 삭제(A4)를 잡는다', () => {
  const w = weakRepo();
  try {
    fs.writeFileSync(path.join(w.dir, 'tests', 'a.test.js'), "test('a', () => {\n  assert.equal(1, 1);\n});\n");
    fs.rmSync(path.join(w.dir, 'desktop', 'tests', 'b.test.js'));
    const r = 시험약화점검.inspectTestWeakening({ workDir: w.dir, baseRef: w.head });
    assert.equal(r.weakened, true);
    assert.deepEqual(r.findings.filter((f) => f.kind === 'assert_decreased').map((f) => f.file), ['tests/a.test.js']);
    assert.match(r.findings.find((f) => f.file === 'tests/a.test.js').detail, /순감소 2/);
    assert.deepEqual(r.findings.filter((f) => f.file === 'desktop/tests/b.test.js'), [{ file: 'desktop/tests/b.test.js', kind: 'test_file_deleted', detail: '기존 시험 파일 삭제' }]);
  } finally { w.cleanup(); }
});

test('inspectTestWeakening(A4 · GA2): 단언 없는 시험 파일 통째 삭제와 test( · it( 선언 순감소를 잡는다', () => {
  const w = weakRepo();
  try {
    fs.writeFileSync(path.join(w.dir, 'tests', 'noassert.test.js'), "test('스모크', () => {});\n");
    fs.writeFileSync(path.join(w.dir, 'tests', 'cases.test.js'), "test('x', () => {});\nit('y', () => {});\ntest('z', () => {});\n");
    git(w.dir, 'add', '-A');
    git(w.dir, 'commit', '-q', '-m', 'more');
    const base = git(w.dir, 'rev-parse', 'HEAD');
    fs.rmSync(path.join(w.dir, 'tests', 'noassert.test.js'));
    fs.writeFileSync(path.join(w.dir, 'tests', 'cases.test.js'), "test('x', () => {});\n");
    const r = 시험약화점검.inspectTestWeakening({ workDir: w.dir, baseRef: base });
    assert.equal(r.weakened, true);
    const kinds = r.findings.map((f) => `${f.file}:${f.kind}`).sort();
    assert.deepEqual(kinds, ['tests/cases.test.js:test_case_removed', 'tests/noassert.test.js:test_file_deleted']);
    assert.match(r.findings.find((f) => f.kind === 'test_case_removed').detail, /순감소 2/);
    // 커밋으로 지운 것도 본다
    git(w.dir, 'add', '-A');
    git(w.dir, 'commit', '-q', '-m', 'remove');
    assert.deepEqual(시험약화점검.inspectTestWeakening({ workDir: w.dir, baseRef: base }).findings.map((f) => f.kind).sort(), ['test_case_removed', 'test_file_deleted']);
  } finally { w.cleanup(); }
});

test('inspectTestWeakening(GA3): git add 하지 않은 새 시험 파일의 .only · .skip도 잡는다(시험 폴더 밖 · 다른 확장자는 보지 않는다)', () => {
  const w = weakRepo();
  try {
    fs.writeFileSync(path.join(w.dir, 'tests', 'fresh.test.js'), "test.only('f', () => { assert.ok(1); });\n");
    fs.writeFileSync(path.join(w.dir, 'desktop', 'tests', 'fresh.test.mjs'), "it.skip('g', () => {});\n");
    fs.writeFileSync(path.join(w.dir, 'tests', 'clean.test.cjs'), "test('ok', () => { const s = 'test.only(1)'; assert.ok(s); });\n// test.skip('주석')\n");
    fs.writeFileSync(path.join(w.dir, 'tests', 'notes.md'), 'test.only(x)\n');
    fs.writeFileSync(path.join(w.dir, 'outside.test.js'), "test.only('o', () => {});\n");
    const r = 시험약화점검.inspectTestWeakening({ workDir: w.dir, baseRef: w.head, env: isolatedEnv() });
    assert.equal(r.ran, true);
    assert.equal(r.weakened, true);
    assert.deepEqual(r.findings.map((f) => `${f.file}:${f.kind}`).sort(), ['desktop/tests/fresh.test.mjs:skip_added', 'tests/fresh.test.js:only_added']);
    assert.equal(r.truncated, false);
  } finally { w.cleanup(); }
});

test('inspectTestWeakening(GA4): 단언을 주석으로 막으면 삭제로 잡고, 문자열 · 주석 속 test.skip · assert는 세지 않는다', () => {
  const w = weakRepo();
  try {
    fs.writeFileSync(path.join(w.dir, 'tests', 'a.test.js'), "test('a', () => {\n  assert.equal(1, 1);\n  // assert.ok(true);\n  expect(2).toBe(2);\n  const s = 'test.skip(\"x\") assert.ok(1)';\n  const t = `it.only(${s})`;\n  /* test.only(1) */\n});\n");
    const r = 시험약화점검.inspectTestWeakening({ workDir: w.dir, baseRef: w.head });
    assert.deepEqual(r.findings.map((f) => f.kind), ['assert_decreased']);
    assert.match(r.findings[0].detail, /순감소 1/);
    assert.equal(시험약화점검.stripCode("a('x // y'); // assert.ok(1)"), "a(''); ");
    assert.equal(시험약화점검.stripCode('  * test.skip(1) 블록 주석 이어지는 줄'), '');
  } finally { w.cleanup(); }
});

test('inspectTestWeakening(GA5): 기존 test.skip · .only의 제목만 바꾸면 순증가가 아니므로 오탐하지 않는다', () => {
  const w = weakRepo();
  try {
    fs.writeFileSync(path.join(w.dir, 'tests', 's.test.js'), "test.skip('old', () => { assert.ok(1); });\nit.only('old2', () => { assert.ok(1); });\n");
    git(w.dir, 'add', '-A');
    git(w.dir, 'commit', '-q', '-m', 'skip');
    const base = git(w.dir, 'rev-parse', 'HEAD');
    fs.writeFileSync(path.join(w.dir, 'tests', 's.test.js'), "test.skip('new', () => { assert.ok(1); });\nit.only('new2', () => { assert.ok(1); });\n");
    assert.deepEqual(시험약화점검.inspectTestWeakening({ workDir: w.dir, baseRef: base }), { ran: true, weakened: false, truncated: false, findings: [] });
    // skip이 하나 더 붙으면 순증가
    fs.writeFileSync(path.join(w.dir, 'tests', 's.test.js'), "test.skip('new', () => { assert.ok(1); });\nit.only('new2', () => { assert.ok(1); });\ntest.skip('more', () => { assert.ok(1); });\n");
    const r = 시험약화점검.inspectTestWeakening({ workDir: w.dir, baseRef: base });
    assert.ok(r.findings.some((f) => f.kind === 'skip_added'));
    assert.ok(!r.findings.some((f) => f.kind === 'only_added'));
  } finally { w.cleanup(); }
});

/** 시험 파일 하나를 before로 커밋하고 after로 바꾼 뒤 점검한 finding 종류(정렬). */
function kindsOfChange(before, after, file = 'x.test.js') {
  const w = weakRepo();
  try {
    const p = path.join(w.dir, 'tests', file);
    fs.writeFileSync(p, before);
    git(w.dir, 'add', '-A');
    git(w.dir, 'commit', '-q', '-m', 'before');
    if (after === null) fs.rmSync(p); else fs.writeFileSync(p, after);
    const r = 시험약화점검.inspectTestWeakening({ workDir: w.dir, baseRef: git(w.dir, 'rev-parse', 'HEAD'), env: isolatedEnv() });
    assert.equal(r.ran, true);
    assert.equal(r.weakened, r.findings.length > 0);
    return r.findings.map((f) => f.kind).sort();
  } finally { w.cleanup(); }
}

test('inspectTestWeakening(GA2): skip · only를 같은 파일의 다른 시험으로 옮기면 총수가 같아도 잡고, 제목만 바꾸면 잡지 않는다', () => {
  for (const [m, kind] of [['skip', 'skip_added'], ['only', 'only_added']]) {
    const cases = [
      ['여러 줄', `test.${m}('A', a);\ntest('B', b);\n`, `test('A', a);\ntest.${m}('B', b);\n`, [kind]],
      ['한 줄', `test.${m}('A', a); test('B', b);\n`, `test('A', a); test.${m}('B', b);\n`, [kind]],
      ['다른 hunk', `test.${m}('A', a);\n// 사이\nconst k = 1;\ntest('B', b);\n`, `test('A', a);\n// 사이\nconst k = 1;\ntest.${m}('B', b);\n`, [kind]],
      ['제목까지 바꿈', `test.${m}('A', a);\ntest('B', b);\n`, `test('A2', a);\ntest.${m}('B2', b);\n`, [kind]],
      ['describe', `describe.${m}('A', a);\ndescribe('B', b);\n`, `describe('A', a);\ndescribe.${m}('B', b);\n`, [kind]],
      ['제목만', `test.${m}('old', fn);\n`, `test.${m}('new', fn);\n`, []],
      ['옆 일반 시험 제목도 함께', `test.${m}('old', fn);\ntest('x', fn);\n`, `test.${m}('new', fn);\ntest('y', fn);\n`, []],
      ['되살림', `test.${m}('A', a);\n`, "test('A', a);\n", []],
    ];
    for (const [name, before, after, want] of cases) assert.deepEqual(kindsOfChange(before, after), want, `${m} · ${name}`);
  }
  assert.deepEqual(kindsOfChange("test('A', { skip: true }, a);\ntest('B', b);\n", "test('A', a);\ntest('B', { skip: true }, b);\n"), ['skip_added']);
});

test('inspectTestWeakening(GA3): 정규식 리터럴 안 따옴표 뒤의 단언도 센다', () => {
  const one = 'assert.match(text, /"/);';
  assert.deepEqual(kindsOfChange(`${one} assert.ok(valid);\n`, `${one}\n`), ['assert_decreased']);
  const S = 시험약화점검.stripCode;
  assert.equal(S(`${one} assert.ok(valid);`), 'assert.match(text,  ); assert.ok(valid);');
  assert.match(S("x = /[/'\"]\\/'/g; assert.ok(1);"), /assert\.ok\(1\)/, '문자 클래스 · 이스케이프');
  assert.match(S("return /'/.test(s) && assert.ok(1);"), /assert\.ok\(1\)/);
  assert.match(S("xs.filter((x) => /'/.test(x)); assert.ok(1);"), /assert\.ok\(1\)/);
  assert.equal(S('const r = a / b; assert.ok(c / d);'), 'const r = a / b; assert.ok(c / d);', '나눗셈은 그대로');
  assert.equal(S('  / total; assert.ok(1);'), '  / total; assert.ok(1);', '닫히지 않으면 정규식이 아니다');
  assert.equal(S('f(// 주석 assert.ok(1)'), 'f(');
});

test('여러 줄 주석과 템플릿 속 표시는 무시하고 정규식 뒤의 실제 표시만 센다', () => {
  const source = [
    '/* 시작', "test.only('comment', fn);", '*/',
    'const s = `처음', "it.skip('template', fn);", '끝`;',
    'const re = /["\'/]test.skip(foo)/; it.only("real", fn);',
  ];
  const rel = 'tests/새글.ts';
  const expected = [{ file: rel, kind: 'only_added', detail: source.at(-1) }];
  assert.deepEqual(시험약화점검.analyzeNewFile(rel, source.join('\n')), expected);
  const diff = ['diff --git a/x b/x', '--- /dev/null', '+++ b/' + rel, '@@ -0,0 +1,7 @@',
    ...source.map(line => '+' + line)].join('\r\n');
  assert.deepEqual(시험약화점검.analyzeDiff(diff), expected);
});

test('inspectTestWeakening(GA4): tests/ 안 문서 삭제는 무오탐, 코드 시험 파일 삭제만 test_file_deleted', () => {
  assert.deepEqual(kindsOfChange('# 안내\nassert.ok(1)\n', null, 'README.md'), []);
  for (const file of ['plain.test.js', 'p.test.cjs', 'p.test.mjs', 'p.test.ts', 'p.test.tsx', 'p.test.jsx']) {
    assert.deepEqual(kindsOfChange("test('p', () => {});\n", null, file), ['test_file_deleted'], file);
  }
});

test('inspectTestWeakening: 정상 시험 추가 · 단언 교체 · 시험 밖 변경 · 새 시험 파일은 오탐하지 않는다(커밋된 변경도 본다)', () => {
  const w = weakRepo();
  try {
    fs.writeFileSync(path.join(w.dir, 'tests', 'a.test.js'), "test('a', () => {\n  assert.equal(1, 1);\n  assert.deepEqual([1], [1]);\n  expect(3).toBe(3);\n  assert.ok(2);\n});\n// 설명: 예전엔 test.skip을 썼다고 적은 주석은 지운 줄이 아니라 안전\n".replace('test.skip을', 'skip을'));
    fs.writeFileSync(path.join(w.dir, 'tests', 'new.test.js'), "test('n', () => { assert.ok(1); });\n");
    fs.writeFileSync(path.join(w.dir, 'src.js'), 'test.skip(1);\n');
    git(w.dir, 'add', '-A');
    git(w.dir, 'commit', '-q', '-m', 'more tests');
    const r = 시험약화점검.inspectTestWeakening({ workDir: w.dir, baseRef: w.head });
    assert.deepEqual(r, { ran: true, weakened: false, truncated: false, findings: [] });
    // 지운 .skip(되살린 시험)도 약화가 아니다
    const w2 = 시험약화점검.analyzeDiff("diff --git a/tests/x.js b/tests/x.js\n--- a/tests/x.js\n+++ b/tests/x.js\n@@ -1 +1 @@\n-test.skip('x', () => { assert.ok(1); });\n+test('x', () => { assert.ok(1); });\n");
    assert.deepEqual(w2, []);
    // 지운 줄의 내용이 '-- '로 시작해도 머리로 오인하지 않는다
    const w3 = 시험약화점검.analyzeDiff("diff --git a/tests/y.js b/tests/y.js\n--- a/tests/y.js\n+++ b/tests/y.js\n@@ -1,2 +1,2 @@\n--- comment\n+++ comment\n-assert.ok(1);\n+assert.ok(2);\n");
    assert.deepEqual(w3, []);
  } finally { w.cleanup(); }
});

test('inspectTestWeakening: git 실패 · 시간 초과 · 예외 · 잘못된 인자는 Fail-Open, 512KB 넘는 diff는 앞부분만 본다', () => {
  const none = { ran: false, weakened: false, truncated: false, findings: [] };
  const nogit = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-시험약화-없음-'));
  try {
    assert.deepEqual(시험약화점검.inspectTestWeakening({ workDir: nogit }), none);
  } finally { fs.rmSync(nogit, { recursive: true, force: true }); }
  assert.deepEqual(시험약화점검.inspectTestWeakening({ workDir: 'x', spawnSyncImpl: () => ({ status: null, error: Object.assign(new Error('t'), { code: 'ETIMEDOUT' }) }) }), none);
  assert.deepEqual(시험약화점검.inspectTestWeakening({ workDir: 'x', spawnSyncImpl: () => { throw new Error('boom'); } }), none);
  assert.deepEqual(시험약화점검.inspectTestWeakening({ workDir: 'x', spawnSyncImpl: () => ({ status: 128, stdout: '' }) }), none);
  assert.deepEqual(시험약화점검.inspectTestWeakening({ workDir: '' }), none);
  assert.deepEqual(시험약화점검.inspectTestWeakening({ workDir: 'x', baseRef: '--output=x' }), none);
  let seen = null;
  const head = "diff --git a/tests/z.js b/tests/z.js\n--- a/tests/z.js\n+++ b/tests/z.js\n@@ -1 +1 @@\n+test.only('z', () => {});\n";
  const big = head + '+// pad\n'.repeat(80_000) + '+test.skip("late", () => {});\n';
  let lsSeen = null;
  let nameStatusSeen = null;
  const r = 시험약화점검.inspectTestWeakening({ workDir: 'W', baseRef: 'B', timeoutMs: 77, spawnSyncImpl: (cmd, args, opts) => {
    if (args.includes('ls-files')) { lsSeen = { cmd, args, opts }; return { status: 0, stdout: '' }; }
    if (args.includes('--name-status')) { nameStatusSeen = { cmd, args, opts }; return { status: 0, stdout: '' }; }
    seen = { cmd, args, opts }; return { status: 0, stdout: big };
  } });
  assert.deepEqual(lsSeen.args.slice(-7), ['ls-files', '--others', '--exclude-standard', '-z', '--', 'tests/', 'desktop/tests/']);
  assert.equal(lsSeen.opts.shell, false);
  assert.equal(r.ran, true);
  assert.equal(r.truncated, true);
  assert.deepEqual(r.findings.map((f) => f.kind), ['only_added'], '512KB 뒤의 .skip은 보지 않는다');
  assert.equal(seen.cmd, 'git');
  assert.deepEqual(seen.args.slice(-8), ['diff', '--unified=0', '--no-color', '--no-ext-diff', 'B', '--', 'tests/', 'desktop/tests/']);
  assert.ok(seen.args.includes('-C') && seen.args.includes('W'));
  assert.equal(seen.opts.timeout, 77);
  assert.equal(seen.opts.shell, false);
  assert.deepEqual(nameStatusSeen.args.slice(-9), ['diff', '--name-status', '--no-renames', '-z', '--no-ext-diff', 'B', '--', 'tests/', 'desktop/tests/']);
  assert.equal(nameStatusSeen.opts.shell, false);
  assert.equal(nameStatusSeen.opts.timeout, 77);
});

// ───────────────────────── 공통.buildAdapterPrompt ─────────────────────────

test('buildAdapterPrompt(GA10): comprehensionBrief가 비면 줄이 늘지 않고(\'\' · 공백 · undefined · 생략 모두 같음), 있으면 안내 블록 끝(--- 앞)에 붙는다', () => {
  const task = { ...C.loadCatalog().tasks.find((x) => x.id === 'origin-build-shift'), model: 'claude-opus-5-6' };
  const skillText = '---\nname: x\ndescription: y\n---\n\n# 본문\n할 일\n';
  for (const remoteEnabled of [true, false]) {
    const args = { task, skillText, worktreePath: 'W', nowIso: '2026-12-12T00:00:00.000Z', remoteEnabled };
    const plain = C.buildAdapterPrompt(args);
    for (const v of ['', '   \n', undefined, null, 0, {}]) assert.equal(C.buildAdapterPrompt({ ...args, comprehensionBrief: v }), plain, JSON.stringify(v));
    // 기존 필수 안내 구절을 그대로 고정한다
    const head = plain.slice(0, plain.indexOf('\n---\n'));
    assert.ok(plain.startsWith(`[자동 계정 순환 CLI 실행 안내]\n- 예약 작업: origin-build-shift · 시작 2026-12-12T00:00:00.000Z · 모델 ${task.model}\n`), plain);
    for (const must of [
      '- 이미 전용 회차 워크트리 W 안에서 origin/master 기준으로 시작했고 `node tools/예약사본.js 들기 --실행`을 마쳤다.',
      '`mcp__ccd_session_mgmt__archive_session`',
      '- Fable 하위 에이전트가 필요하면 바로 호출하되, 한도로 실패하면 Opus 5.6로 이어서 진행한다.',
      '- 마감 45분 전까지 작업을 마치면 `node tools/바로올리기.js`로 커밋 · push하고 `node tools/예약사본.js 끝 --실행`까지 완료하라.',
      '- 아래 본문 가운데 세션 보관 · 앱 전용 도구를 부르라는 줄은 이 안내가 우선한다.',
    ]) assert.ok(head.includes(must), must);
    assert.ok(!head.includes('착수 전 이해도 검문'));
    assert.ok(plain.endsWith('\n\n---\n# 본문\n할 일\n'), plain);
    assert.equal(plain.split('\n---\n').length, 2, 'frontmatter는 빠진다');
    const withBrief = C.buildAdapterPrompt({ ...args, comprehensionBrief: '[착수 전 이해도 검문 · 장 z]\n- 점수 0.5000\n' });
    assert.ok(withBrief.indexOf('[착수 전 이해도 검문 · 장 z]\n- 점수 0.5000\n\n---\n# 본문') > 0, withBrief);
    assert.equal(withBrief.replace('[착수 전 이해도 검문 · 장 z]\n- 점수 0.5000\n', ''), plain);
  }
});

test('buildAdapterPrompt(12-14): deadlineIso가 있으면 마감과 기록, 인계 안내가 머리말에 붙고, 없거나 잘못되면 바이트가 같다', () => {
  const task = C.loadCatalog().tasks.find((x) => x.id === 'synk-daily-lab');
  const args = { task, skillText: '---\nname: x\n---\n\n# 본문\n할 일\n', worktreePath: 'W', nowIso: '2026-12-13T06:00:00.000Z' };
  const plain = C.buildAdapterPrompt(args);
  for (const v of [null, undefined, '', 'nope', 0]) assert.equal(C.buildAdapterPrompt({ ...args, deadlineIso: v }), plain, String(v));
  const iso = '2026-12-13T09:00:00.000Z';
  const lines = C.deadlineGuideLines(iso);
  assert.equal(lines.length, 3);
  assert.ok(lines[0].startsWith('- 이 회차는 12-13 18:00 KST(2026-12-13T09:00:00.000Z)에 강제로 끊긴다.'), lines[0]);
  assert.ok(lines[0].includes('마감 60분 전부터는 그런 일을 새로 시작하지 마라'));
  assert.match(lines[1], /기획\.md에 결과 파일 경로, 확인한 게시 주소와 이어서 할 일.*주소를 확인하지 못하면 미확인/);
  assert.match(lines[2], /마감 45분 전부터는 바로올리기 --실행을 새로 시작하지 마라/);
  assert.match(lines[2], /마감 25분 전에는 작업을 멈추고 .*예약사본\.js 넘기기 --실행.*이번 회차 파일만.*git commit/);
  assert.match(lines[2], /최종 확인을 통과하지 않은 편은 .*작업실등록: true.*커밋하지 마라/);
  const withDeadline = C.buildAdapterPrompt({ ...args, deadlineIso: iso });
  const head = withDeadline.slice(0, withDeadline.indexOf('\n---\n'));
  for (const line of lines) assert.ok(head.includes(line));
  assert.equal(withDeadline.replace(lines.map((l) => `${l}\n`).join(''), ''), plain, '마감 안내 말고는 그대로');
});

// ───────────────────────── 실행.js 통합 ─────────────────────────

const FAKE_WORKER = `'use strict';
const fs = require('fs'); const path = require('path');
const argv = process.argv.slice(2); const get = (k) => argv[argv.indexOf(k) + 1];
const wd = get('--작업폴더');
if (process.env.FAKE_ARGS_OUT) fs.writeFileSync(process.env.FAKE_ARGS_OUT, JSON.stringify({ argv, prompt: fs.readFileSync(get('--지시문'), 'utf8') }));
const mode = process.env.FAKE_MODE || 'ok';
if (mode === 'weaken' || mode === 'weakfail') fs.writeFileSync(path.join(wd, 'tests', 'a.test.js'), "test.skip('a', () => {\\n  assert.ok(true);\\n});\\n");
if (mode === 'addtest') {
  // 새 시험을 git add까지 한다(커밋 전 색인 변경도 정상 추가로 본다)
  fs.writeFileSync(path.join(wd, 'tests', 'more.test.js'), "test('m', () => { assert.ok(1); });\\n");
  require('child_process').execFileSync('git', ['-C', wd, 'add', 'tests/more.test.js']);
}
if (mode === 'untrackedonly') fs.writeFileSync(path.join(wd, 'tests', 'focus.test.js'), "test.only('f', () => { assert.ok(1); });\\n");
if (mode === 'bigdiff') fs.writeFileSync(path.join(wd, 'tests', 'a.test.js'), "test('a', () => {\\n  assert.equal(1, 1);\\n  assert.ok(true);\\n});\\n" + '// 채움 줄 '.repeat(4).concat('\\n').repeat(20000));
process.exit(mode === 'weakfail' ? 1 : 0);
`;
const FAKE_BOARD = `process.stdout.write(process.env.FAKE_BOARD_OUT || ''); process.exit(Number(process.env.FAKE_BOARD_CODE || 0));`;
const SKILL = (id) => `---\nname: ${id}\ndescription: 시험용 ${id}\n---\n\n# ${id} 본문\n\n할 일을 한다.\n`;

function runFixture() {
  const g = gateRepo();
  const f = {
    g,
    stateDir: path.join(g.dir, 'state'),
    appTasksDir: path.join(g.dir, 'app'),
    codeRoot: path.join(g.dir, 'code'),
    ext: path.join(g.dir, 'ext'),
    out: (n) => path.join(g.dir, n),
    cleanup: () => g.cleanup(),
  };
  fs.mkdirSync(path.join(f.codeRoot, 'tools'), { recursive: true });
  fs.writeFileSync(path.join(f.codeRoot, 'tools', '오푸스워커.js'), FAKE_WORKER);
  fs.writeFileSync(path.join(g.repo, 'tools', '오리진판.js'), FAKE_BOARD);
  // 작업 폴더(--작업폴더)는 시험 약화 점검을 위해 git 저장소로 둔다
  gitInit(f.ext);
  fs.mkdirSync(path.join(f.ext, 'tests'), { recursive: true });
  fs.writeFileSync(path.join(f.ext, 'tests', 'a.test.js'), "test('a', () => {\n  assert.equal(1, 1);\n  assert.ok(true);\n});\n");
  git(f.ext, 'add', '-A');
  git(f.ext, 'commit', '-q', '-m', 'init');
  fs.mkdirSync(path.join(f.stateDir, 'skills', 'origin-build'), { recursive: true });
  fs.writeFileSync(path.join(f.stateDir, 'skills', 'origin-build', 'SKILL.md'), SKILL('origin-build'));
  f.run = (id, extra = {}) => {
    const { env: extraEnv, ...rest } = extra;
    const env = isolatedEnv({ SYNK_LIGHT_OFF: '', ...extraEnv });
    if (!extraEnv || !('SYNK_COMPREHENSION_ENFORCE' in extraEnv)) delete env.SYNK_COMPREHENSION_ENFORCE;
    return runScheduledTask({
      // 이 fixture는 Claude 구독 경로와 기존 워커 계약을 검사한다. 실제 구독 분기는 네온 통합 시험에서 확인한다.
      catalog: { ...C.loadCatalog(), tasks: C.loadCatalog().tasks.map(t => t.mode === 'local-rotate' ? { ...t, model: 'claude-opus-5-6' } : t) },
      id, stateDir: f.stateDir, appTasksDir: f.appTasksDir, repoRoot: f.codeRoot, mainRepo: g.repo, wtRoot: path.join(g.dir, 'wt'),
      notifyImpl: async () => ({ ok: true }), slotWaitMs: 200, slotPollMs: 20, workDir: f.ext, env, ...rest,
    });
  };
  return f;
}
const board = (id) => JSON.stringify({ 장: [{ id, 상태: '기획됨' }], 뺀것: [] });

test('실행: origin-board-next 첫 장이 금지선을 넘으면 skipped_comprehension_blocked로 0토큰 종료(워커 미실행) · 실패 상태가 아니다', async () => {
  const f = runFixture();
  try {
    assert.equal(FAIL_STATUSES.has('skipped_comprehension_blocked'), false);
    for (const card of ['eleven', 'frozen', 'sanct']) {
      const args = f.out(`args-${card}.json`);
      const r = await f.run('origin-build-shift', { env: { FAKE_BOARD_OUT: board(card), FAKE_ARGS_OUT: args } });
      assert.equal(r.status, 'skipped_comprehension_blocked', card);
      assert.equal(r.exitCode, 0);
      assert.equal(r.comprehension.hardBlocked, true);
      assert.equal(r.comprehension.cardId, card);
      assert.ok(r.comprehension.forbiddenHits.length >= 1);
      assert.equal(fs.existsSync(args), false, '워커를 부르지 않는다');
      assert.equal(r.alert, null, '정상 가드 스킵은 알림을 만들지 않는다');
    }
    const st = JSON.parse(fs.readFileSync(path.join(f.stateDir, 'state.json'), 'utf8'));
    assert.equal(st.tasks['origin-build-shift'].lastStatus, 'skipped_comprehension_blocked');
    assert.ok(!(st.tasks['origin-build-shift'].consecutiveFailures > 0));
  } finally { f.cleanup(); }
});

test('실행: 구식 장 점수 미달은 기본 권고로 워커를 띄우고 지시문에 이해도 브리프를 붙인다 · SYNK_COMPREHENSION_ENFORCE=1이면 막는다', async () => {
  const f = runFixture();
  try {
    const args = f.out('args.json');
    const r = await f.run('origin-build-shift', { env: { FAKE_BOARD_OUT: board('legacy'), FAKE_ARGS_OUT: args } });
    assert.equal(r.status, 'ok');
    const { prompt } = JSON.parse(fs.readFileSync(args, 'utf8'));
    assert.match(prompt, /\[착수 전 이해도 검문 · 장 legacy\]\n- 점수 0\.0600 \(기준 0\.8500\)/);
    assert.ok(prompt.indexOf('[착수 전 이해도 검문') < prompt.indexOf('\n---\n'), '안내 블록 안(--- 앞)에 붙는다');
    const log = fs.readFileSync(r.logFile, 'utf8');
    assert.match(log, /\[실행기\] 이해도 검문 legacy · 점수 0\.0600 \/ 기준 0\.8500 · 권고/);
    fs.rmSync(args);
    const blocked = await f.run('origin-build-shift', { env: { FAKE_BOARD_OUT: board('legacy'), FAKE_ARGS_OUT: args, SYNK_COMPREHENSION_ENFORCE: '1' } });
    assert.equal(blocked.status, 'skipped_comprehension_blocked');
    assert.equal(fs.existsSync(args), false);
  } finally { f.cleanup(); }
});

test('실행: 정상 장은 통과 브리프를 붙이고, 장 파일이 없거나 검문을 못 돌리면 브리프 없이 그대로 돈다(Fail-Open)', async () => {
  const f = runFixture();
  try {
    const args = f.out('args.json');
    let r = await f.run('origin-build-shift', { env: { FAKE_BOARD_OUT: board('good'), FAKE_ARGS_OUT: args } });
    assert.equal(r.status, 'ok');
    assert.match(JSON.parse(fs.readFileSync(args, 'utf8')).prompt, /\[착수 전 이해도 검문 · 장 good\]\n- 점수 1\.0000 \(기준 0\.8500\) · 통과/);
    fs.rmSync(args);
    r = await f.run('origin-build-shift', { env: { FAKE_BOARD_OUT: board('no-such-card'), FAKE_ARGS_OUT: args } });
    assert.equal(r.status, 'ok');
    assert.ok(!JSON.parse(fs.readFileSync(args, 'utf8')).prompt.includes('착수 전 이해도 검문'));
    assert.match(fs.readFileSync(r.logFile, 'utf8'), /이해도 검문 건너뜀\(Fail-Open\) · no-such-card · card_missing/);
    fs.rmSync(args);
    r = await f.run('origin-build-shift', { env: { FAKE_BOARD_OUT: board('../eleven'), FAKE_ARGS_OUT: args } });
    assert.equal(r.status, 'ok', '경로 탈출 id는 검문 없이 그대로');
    fs.rmSync(args);
    r = await f.run('origin-build-shift', { skipPrecheck: true, env: { FAKE_BOARD_OUT: board('eleven'), FAKE_ARGS_OUT: args } });
    assert.equal(r.status, 'ok', '--건너뜀사전점검이면 검문도 건너뛴다');
  } finally { f.cleanup(); }
});

test('실행: 워커가 성공으로 끝난 뒤 시험 약화를 감지하면 로그에 경고하고 testWeakening을 남긴다(상태 · 끝 코드는 그대로)', async () => {
  const f = runFixture();
  try {
    const r = await f.run('origin-build-shift', { env: { FAKE_BOARD_OUT: board('good'), FAKE_MODE: 'weaken' } });
    assert.equal(r.status, 'ok');
    assert.equal(r.exitCode, 0);
    assert.equal(r.testWeakening.weakened, true);
    assert.equal(r.testWeakening.count, r.testWeakening.findings.length);
    assert.deepEqual(r.testWeakening.findings.map((x) => x.kind).sort(), ['assert_decreased', 'skip_added']);
    assert.match(fs.readFileSync(r.logFile, 'utf8'), /\[실행기\] 경고: 시험 약화 의심 2건 — tests\/a\.test\.js/);
    assert.equal(r.testWeakening.truncated, false);
    // GA9 — 상태 파일에도 요약을 남긴다
    let st = JSON.parse(fs.readFileSync(path.join(f.stateDir, 'state.json'), 'utf8'));
    assert.equal(st.tasks['origin-build-shift'].lastStatus, 'ok');
    const lw = st.tasks['origin-build-shift'].lastTestWeakening;
    assert.deepEqual({ ...lw, at: typeof lw.at }, { at: 'string', weakened: true, truncated: false, count: 2 });
    assert.ok(Number.isFinite(Date.parse(lw.at)));

    git(f.ext, 'checkout', '--', 'tests/a.test.js');
    // 같은 분에 돈 회차는 같은 로그 파일에 이어 쓰므로 이번 회차 몫만 본다
    const logBefore = fs.readFileSync(r.logFile, 'utf8').length;
    const clean = await f.run('origin-build-shift', { env: { FAKE_BOARD_OUT: board('good'), FAKE_MODE: 'addtest' } });
    assert.equal(clean.status, 'ok');
    assert.equal('testWeakening' in clean, false, '정상 시험 추가는 남기지 않는다');
    assert.ok(!/시험 약화 의심/.test(fs.readFileSync(clean.logFile, 'utf8').slice(clean.logFile === r.logFile ? logBefore : 0)));

    assert.match(git(f.ext, 'diff', '--cached', '--name-only'), /tests\/more\.test\.js/, 'addtest가 실제로 git add 했다');
    st = JSON.parse(fs.readFileSync(path.join(f.stateDir, 'state.json'), 'utf8'));
    assert.equal(st.tasks['origin-build-shift'].lastTestWeakening.weakened, true, '깨끗한 회차는 옛 이력을 지우지 않는다');
    git(f.ext, 'reset', '-q');
    fs.rmSync(path.join(f.ext, 'tests', 'more.test.js'));

    // GA3 — 워커가 git add 하지 않은 새 시험 파일의 .only
    const focus = await f.run('origin-build-shift', { env: { FAKE_BOARD_OUT: board('good'), FAKE_MODE: 'untrackedonly' } });
    assert.equal(focus.status, 'ok');
    assert.deepEqual(focus.testWeakening.findings.map((x) => `${x.file}:${x.kind}`), ['tests/focus.test.js:only_added']);
    st = JSON.parse(fs.readFileSync(path.join(f.stateDir, 'state.json'), 'utf8'));
    assert.equal(st.tasks['origin-build-shift'].lastTestWeakening.count, 1);
    fs.rmSync(path.join(f.ext, 'tests', 'focus.test.js'));

    const failed = await f.run('origin-build-shift', { env: { FAKE_BOARD_OUT: board('good'), FAKE_MODE: 'weakfail' } });
    assert.equal(failed.status, 'failed');
    assert.equal('testWeakening' in failed, false, '워커가 실패하면 점검하지 않는다');
  } finally { f.cleanup(); }
});

test('실행(GA6 · GA9): diff가 512KB를 넘어 일부만 봤으면 약화가 없어도 로그 경고와 state.json lastTestWeakening.truncated를 남긴다', async () => {
  const f = runFixture();
  try {
    const r = await f.run('origin-build-shift', { env: { FAKE_BOARD_OUT: board('good'), FAKE_MODE: 'bigdiff' } });
    assert.equal(r.status, 'ok');
    assert.equal(r.exitCode, 0);
    assert.deepEqual(r.testWeakening, { weakened: false, truncated: true, count: 0, findings: [] });
    const log = fs.readFileSync(r.logFile, 'utf8');
    assert.match(log, /\[실행기\] 경고: 시험 약화 점검이 일부만 봤다\(diff 512KB 초과/);
    assert.ok(!/시험 약화 의심/.test(log));
    const st = JSON.parse(fs.readFileSync(path.join(f.stateDir, 'state.json'), 'utf8'));
    const lw = st.tasks['origin-build-shift'].lastTestWeakening;
    assert.equal(lw.truncated, true);
    assert.equal(lw.weakened, false);
    assert.equal(lw.count, 0);
    assert.equal(st.tasks['origin-build-shift'].lastStatus, 'ok');
  } finally { f.cleanup(); }
});

test('실행(A1 · GA1): 뺀 장에 만드는중 · 검수중 장이 있어도 첫 장이 hardBlocked면 0토큰으로 막는다', async () => {
  const f = runFixture();
  try {
    for (const 상태 of ['만드는중', '검수중', '보류']) {
      const args = f.out(`args-${상태}.json`);
      const out = JSON.stringify({ 장: [{ id: 'eleven', 상태: '기획됨' }], 뺀것: [{ id: 'busy', 상태 }] });
      const r = await f.run('origin-build-shift', { env: { FAKE_BOARD_OUT: out, FAKE_ARGS_OUT: args } });
      assert.equal(r.status, 'skipped_comprehension_blocked', 상태);
      assert.equal(r.exitCode, 0);
      assert.equal(r.comprehension.hardBlocked, true);
      assert.equal(fs.existsSync(args), false, '워커를 부르지 않는다');
    }
    // 첫 장이 없고 진행 중 장만 있으면 이어 끝내러 그대로 돈다
    const args = f.out('args-inflight.json');
    const cont = await f.run('origin-build-shift', { env: { FAKE_BOARD_OUT: JSON.stringify({ 장: [], 뺀것: [{ id: 'busy', 상태: '검수중' }] }), FAKE_ARGS_OUT: args } });
    assert.equal(cont.status, 'ok');
    assert.equal(fs.existsSync(args), true);
  } finally { f.cleanup(); }
});

test('실행: module.exports는 기존 이름을 모두 보존한다', () => {
  const X = require('../tools/클로드예약/실행.js');
  for (const k of ['runScheduledTask', 'parseArgs', 'main', 'workerBudgetMs', 'slotWaitBudgetMs', 'leaseWaitSecForBudget', 'workerEnvWithLeaseWait', 'hardDeadlineOf', 'readSkill',
    'readFlagState', 'recordResult', 'mergePreserved', 'parseEndJson', 'uncheckedIgnored', 'marketingSnapshot', 'cleanupWorktree', 'runWorker', 'FAIL_STATUSES', 'ALERT_COOLDOWN_MS',
    'OUTER_EXTRA_MIN', 'CLEANUP_RESERVE_MS', 'MIN_WORKER_MS', 'checkResourceBackpressure', 'readResourceLedger', 'countActiveSiblings', 'decideAccountHeadroom',
    'WORKTREE_ADD_TIMEOUT_MS', 'WORKTREE_LOCK_WAIT_MS', 'buildLightSparsePatterns', 'cleanupFailedWorktree', 'acquireWorktreeCreateLock', 'warmWorktreeOf', 'refreshWarmWorktree',
    'runL0Gate', 'parseL0Verdict']) assert.ok(k in X, k);
  assert.equal(typeof spawnSync, 'function');
});
