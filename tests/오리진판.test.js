'use strict';
// 오리진 판(tools/오리진판.js) 시험. 실제 docs/오리진/판/은 열지 않는다. 모든 시험은 임시 폴더를 쓰고,
// 함수가 기본 폴더로 새지 않게 이 파일 안의 SYNK_ORIGIN_BOARD_DIR도 임시 폴더로 덮는다.
// 날짜가 걸린 셈은 현재ms를 한국 시각으로 못박아 CI(UTC)에서도 같게 나온다.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync, spawn } = require('node:child_process');

const 기본임시 = fs.mkdtempSync(path.join(os.tmpdir(), 'origin-board-default-'));
process.env.SYNK_ORIGIN_BOARD_DIR = 기본임시;
// --원격이 실수로라도 실제 저장소의 원격을 받아 오지 않게, 기본 저장소 뿌리를 없는 자리로 둔다.
process.env.SYNK_ORIGIN_BOARD_GIT = path.join(기본임시, '없는-저장소');
// 고객 화면 · 백엔드 장을 반영할 때 부르는 검수 묶음 확인은 시험 안에서 늘 가짜다(실제 검수 도구를 부르지 않게).
// 가짜는 이름(경로 꼴이면 마지막 폴더 이름)이 ok-로 시작하는 묶음만 지나게 하고, 부른 인자를 곁의 불린.jsonl에 한 줄씩 남긴다.
const 가짜확인 = path.join(기본임시, '가짜확인.js');
const 가짜확인기록 = path.join(기본임시, '불린.jsonl');
fs.writeFileSync(가짜확인, [
  "const fs = require('node:fs');",
  "const 인자 = process.argv.slice(2);",
  `fs.appendFileSync(${JSON.stringify(가짜확인기록)}, JSON.stringify(인자) + '\\n');`,
  "const 끝이름 = String(인자[1]).split(/[\\\\/]+/).filter(Boolean).pop() || '';",
  "if (끝이름.startsWith('ok-')) { console.log(JSON.stringify({ 통과: true, 사유: [] })); process.exit(0); }",
  "console.log(JSON.stringify({ 통과: false, 사유: [`${인자[1]}: GPT 답 없음`, '둘째 사유'] }));",
  'process.exit(1);',
].join('\n'));
process.env.SYNK_ORIGIN_BOARD_REVIEW_CHECK = 가짜확인;
// 반영 때 읽는 검수 묶음 폴더도 늘 임시 자리다(실제 .tmp/검수를 읽지 않게). 가짜묶음()이 그 안에 폴더를 만든다.
const 가짜검수뿌리 = path.join(기본임시, '검수');
process.env.SYNK_REVIEW_DIR = 가짜검수뿌리;
process.on('exit', () => { try { fs.rmSync(기본임시, { recursive: true, force: true }); } catch { /* 이미 없음 */ } });

const 읽은답 = { 상태: '읽음', 차단증거: null, 원문: '{"findings":[]}' };
const 한도답 = { 상태: '막힘', 차단증거: { 종류: '한도', 도구: 'codex', 원문: 'GPT quota — 몫이 남은 Pro 계정이 없다(모두 주간이나 5시간 100%) · 시험' }, 원문: '' };

/**
 * 가짜 검수 묶음 폴더(묶음.json과 <검수자>-<조각>.json). 결과는 { GPT: 읽은답 }처럼 검수자마다 한 답(모든 조각에 같게)이거나
 * { GPT: { A: 읽은답, B: 한도답 } }처럼 조각마다 다른 답이다. 지적표를 주면 지적표.json으로 쓴다.
 */
function 가짜묶음(이름, 종류, 결과 = { GPT: 읽은답 }, { 조각들 = ['A'], 지적표 = null } = {}) {
  const 폴더 = path.join(가짜검수뿌리, 이름);
  fs.mkdirSync(폴더, { recursive: true });
  fs.writeFileSync(path.join(폴더, '묶음.json'), JSON.stringify({ 이름, 종류, 정책: { 필수: ['GPT'] }, 묶음: 조각들.map((b) => ({ 이름: b })) }));
  for (const [누구, 답] of Object.entries(결과)) {
    for (const b of 조각들) {
      const 이답 = 답 && 답.상태 === undefined ? 답[b] : 답;
      if (이답) fs.writeFileSync(path.join(폴더, `${누구}-${b}.json`), JSON.stringify(이답));
    }
  }
  if (지적표) fs.writeFileSync(path.join(폴더, '지적표.json'), JSON.stringify(지적표));
  return 폴더;
}

const 판 = require('../tools/오리진판.js');

const 도구 = path.join(__dirname, '..', 'tools', '오리진판.js');
const 지금 = Date.parse('2026-12-02T12:00:00+09:00');
const 한국시각 = (s) => Date.parse(`${s}+09:00`);

function 임시판(t) {
  const 폴더 = fs.mkdtempSync(path.join(os.tmpdir(), 'origin-board-'));
  t.after(() => fs.rmSync(폴더, { recursive: true, force: true }));
  return 폴더;
}

/** 다 채운 장 한 장의 글. 넘긴 값만 바꾼다. */
function 장글({
  제목 = '시험 장', 상태 = '기획됨', 부서 = 'LAB', 크기 = '작음', 차례 = 1, 만든날 = '2026-12-02',
  결과 = '', 검수 = '', 유호님 = '',
  한문장 = ['학생이 매일 한 표현을 드라마 장면으로 익힌다.'],
  근거 = ['- 수집함/LAB.jsonl 12-01 줄: 리뷰 「재밌어서 매일 한다」 https://example.com/review'],
  참고 = ['- https://example.com/best 연속 기록 장치'],
  만들것 = ['- 하루 한 장면 카드'],
  안할것 = ['- 문법 해설 긴 글'],
  완료 = ['- [ ] 카드 7장', '- [ ] 낯선 사람 시험 통과', '- [x] 원본 링크 붙음'],
  검수행 = '콘텐츠',
  재는값 = ['- 7일 이어 본 비율'],
  기록 = null,
  줄끝 = '\n',
} = {}) {
  const 머리값 = (k, v) => (v === '' ? `- ${k}:` : `- ${k}: ${v}`);
  // 기록을 안 주면 머리의 상태와 맞는 상태 줄 하나를 둔다(점검은 둘이 같아야 통과한다).
  if (기록 === null) 기록 = [`- 2026-12-02 09:40 기획: ${상태} — 새로 만듦`];
  // 검수행이 null이면 「검수 행:」 줄을 넣지 않는다(완료에 직접 적는 시험용).
  if (검수행 !== null) 완료 = [...완료, '', `검수 행: ${검수행}.`];
  return [
    `# ${제목}`, '',
    머리값('상태', 상태), 머리값('부서', 부서), 머리값('크기', 크기), 머리값('차례', 차례), 머리값('만든날', 만든날),
    머리값('결과', 결과), 머리값('검수', 검수), 머리값('유호님', 유호님), '',
    '## 한 문장', '', ...한문장, '',
    '## 근거', '', ...근거, '',
    '## 참고할 최고 사례', '', ...참고, '',
    '## 만들 것', '', ...만들것, '',
    '## 하지 않을 것', '', ...안할것, '',
    '## 완료 조건', '', ...완료, '',
    '## 재는 값', '', ...재는값, '',
    '## 기록', '', ...기록,
  ].join(줄끝) + 줄끝;
}

function 장쓰기(폴더, id, 옵션 = {}) {
  const 경로 = path.join(폴더, `${id}.md`);
  fs.writeFileSync(경로, 장글({ 부서: id.split('-')[1], ...옵션 }));
  return 경로;
}

/** 장글(옵션)로 쓴 장의 설계 지문(머리와 기록은 지문에 들지 않으므로 기록 줄을 미리 적을 때 쓴다). */
function 지문(옵션 = {}) {
  return 판.설계지문(판.장풀기(장글(옵션), '261202-LAB-x.md'));
}

function 읽기(폴더, id) {
  return fs.readFileSync(path.join(폴더, `${id}.md`), 'utf8');
}

/** 검토자가 지금 장을 읽은 것으로 설계 검토를 적는다(--지문은 꼭 있어야 하므로, 지금 설계의 지문을 읽어 넘긴다). */
function 설계검토적기(폴더, id, 값 = {}) {
  const 지금지문 = 판.설계지문(판.장불러오기(path.join(폴더, `${id}.md`)));
  return 판.적기({ 폴더, id, 설계검토: true, 지문: 지금지문, ...값 });
}

function 오류잡기(fn) {
  try { fn(); } catch (e) {
    assert.ok(e instanceof 판.판오류, e.stack);
    return e;
  }
  return assert.fail('거절되지 않았다');
}

const 거절코드 = (fn) => 오류잡기(fn).코드;

// CLI도 시험의 「지금」(12-02 12:00)으로 돈다 — 실제 시계를 쓰면 고정 시각의 시험 장이 세 시간 뒤부터 「끊긴 장」으로 바뀐다(12-02 오후에 실제로 깨짐)
function 실행(args, 폴더, 덧환경 = {}) {
  return spawnSync(process.execPath, [도구, ...args], { encoding: 'utf8', env: { ...process.env, NODE_TEST_CONTEXT: process.env.NODE_TEST_CONTEXT || 'child-v8', SYNK_ORIGIN_BOARD_NOW: String(지금), SYNK_ORIGIN_BOARD_DIR: 폴더, ...덧환경 } });
}

const 깃있음 = spawnSync('git', ['--version'], { windowsHide: true }).status === 0;

function 깃(cwd, ...args) {
  const r = spawnSync('git', ['-c', 'core.quotepath=false', '-c', 'user.name=판 시험', '-c', 'user.email=test@example.invalid', ...args], { cwd, encoding: 'utf8', windowsHide: true });
  assert.equal(r.status, 0, `git ${args.join(' ')}: ${r.stderr}`);
  return r.stdout;
}

test('새로는 짜임 그대로의 빈 장을 만들고, 점검은 빈 절을 잡는다(설계중은 머리와 절 이름만 본다)', (t) => {
  const 폴더 = 임시판(t);
  const r = 판.새로({ 폴더, 부서: 'LAB', slug: 'idiom-daily', 제목: '하루 한 표현', 현재ms: 지금 });
  assert.equal(r.id, '261202-LAB-idiom-daily');
  assert.equal(r.상태, '기획됨');
  assert.equal(r.차례, 1);
  const 글 = fs.readFileSync(r.경로, 'utf8');
  assert.ok(글.startsWith('# 하루 한 표현\n\n- 상태: 기획됨\n- 부서: LAB\n- 크기: 작음\n- 차례: 1\n- 만든날: 2026-12-02\n- 결과:\n- 검수:\n- 유호님:\n\n'), 글);
  for (const n of 판.절이름) assert.ok(글.includes(`\n## ${n}\n`), n);
  assert.ok(글.endsWith('## 기록\n\n- 2026-12-02 12:00 기획: 기획됨 — 새로 만듦\n'), 글);

  const 진 = 판.점검({ 폴더 });
  assert.equal(진.걸린수, 1);
  const 까닭 = 진.장[0].까닭.join('\n');
  for (const 말 of ['「한 문장」이 비었다', '「만들 것」이 비었다', '「완료 조건」이 0줄', '「근거」가 비었다', '「참고할 최고 사례」에 http(s)', '「재는 값」이 비었다']) {
    assert.ok(까닭.includes(말), `${말} 없음: ${까닭}`);
  }
  assert.ok(!까닭.includes('머리 열쇠') && !까닭.includes('「기록」 줄 꼴'), 까닭);

  // 차례를 안 주면 열린 장의 맨 뒤에 선다. 설계중 빈 장은 머리와 절 이름만 보므로 통과한다.
  const 둘 = 판.새로({ 폴더, 부서: '전체', slug: 'board-tool', 제목: '판 도구', 상태: '설계중', 크기: '큼', 누가: '총괄', 현재ms: 지금 });
  assert.equal(둘.id, '261202-전체-board-tool');
  assert.equal(둘.차례, 2);
  assert.match(fs.readFileSync(둘.경로, 'utf8'), /- 2026-12-02 12:00 총괄: 설계중 — 새로 만듦\n$/);
  assert.deepEqual(판.점검({ 폴더, ids: [둘.id] }).장[0].까닭, []);

  assert.equal(거절코드(() => 판.새로({ 폴더, 부서: 'LAB', slug: 'idiom-daily', 제목: '또', 현재ms: 지금 })), 3);

  const c = 실행(['점검'], 폴더);
  assert.equal(c.status, 1, c.stderr);
  assert.match(c.stdout, /✗ 261202-LAB-idiom-daily\(기획됨\)/);
  assert.match(c.stdout, /- 「한 문장」이 비었다/);
  assert.doesNotMatch(c.stdout, /board-tool/);
});

test('다 채운 장은 점검을 통과하고, 부서가 전체가 아니면 근거와 참고 사례의 주소를 요구한다', (t) => {
  const 폴더 = 임시판(t);
  장쓰기(폴더, '261202-LAB-full');
  장쓰기(폴더, '261202-전체-tool', { 근거: ['- 12-02 유호님 말씀: 역할이 이어 달린다'], 참고: ['- tools/검수묶음.mjs의 장부 잠금(저장소 안 사례)'] });
  장쓰기(폴더, '261202-PULSE-collect-only', { 근거: ['- docs/오리진/수집함/PULSE.jsonl 3줄'] });
  장쓰기(폴더, '261202-SHIFT-comment-only', { 상태: '만드는중', 완료: ['<!-- 나중에 -->', '- [ ] 하나', '- [ ] 둘', '- [ ]', '- [x] 셋'] });
  const 진 = 판.점검({ 폴더 });
  assert.equal(진.걸린수, 0, JSON.stringify(진.장.filter((x) => !x.통과)));

  장쓰기(폴더, '261202-SHIFT-no-url', { 근거: ['- 감으로 좋아 보임'], 참고: ['- 유명한 강의'] });
  assert.deepEqual(판.점검({ 폴더, ids: ['261202-SHIFT-no-url'] }).장[0].까닭, [
    '「근거」에 http(s) 주소나 수집함/ 경로가 든 줄이 없다',
    '「참고할 최고 사례」에 http(s) 주소가 든 줄이 없다',
  ]);
  const 없는장 = 판.점검({ 폴더, ids: ['261202-LAB-nothing'] });
  assert.deepEqual(없는장.장[0].까닭, ['장 파일이 없다']);

  const c = 실행(['점검', '261202-LAB-full', '261202-전체-tool', '--json'], 폴더);
  assert.equal(c.status, 0, c.stderr);
  assert.deepEqual(JSON.parse(c.stdout).장.map((x) => [x.id, x.통과]), [['261202-LAB-full', true], ['261202-전체-tool', true]]);
  const 빈판 = 실행(['점검'], 임시판(t));
  assert.equal(빈판.status, 0);
  assert.match(빈판.stdout, /판에 장이 없다/);
});

test('점검은 머리 열쇠 · 값 · 파일 이름 · 부서 · 절 · 완료 조건 줄 수 · 기록 줄 꼴을 잡고, README는 장으로 보지 않는다', (t) => {
  const 폴더 = 임시판(t);
  fs.writeFileSync(path.join(폴더, 'notes.md'), 장글());
  fs.writeFileSync(path.join(폴더, 'README.md'), '# 판\n');
  장쓰기(폴더, '261202-LAB-dept-mismatch', { 부서: 'PATH' });
  장쓰기(폴더, '261202-LAB-bad-values', { 상태: '완료', 크기: '거대', 차례: 0, 만든날: '2026-13-01', 검수: '통과', 유호님: '보셨음' });
  장쓰기(폴더, '261202-LAB-two-done', { 완료: ['- [ ] 하나', '- [x] 둘', '- 셋은 체크 칸 없음'] });
  장쓰기(폴더, '261202-LAB-bad-log', { 기록: ['- 2026-12-02 09:40 기획: 기획됨 — 새로 만듦', '- 메모: 나중에 본다'] });
  장쓰기(폴더, '261202-LAB-self-skip', { 상태: '반영됨', 검수: '검수 없음(내부 도구)' });
  // 검수 행이 내부 도구면 부서와 상관없이 검수 없음만 통과 값이다
  장쓰기(폴더, '261202-LAB-tool-fake-pass', { 상태: '반영됨', 검수: '첫 검수 통과', 검수행: '내부 도구' });
  장쓰기(폴더, '261202-LAB-tool-ok', { 상태: '반영됨', 검수: '검수 없음(내부 도구)', 검수행: '내부 도구' });
  // 손으로 머리만 고친 장, 상태 줄이 없는 장
  장쓰기(폴더, '261202-LAB-head-only', { 상태: '만드는중', 기록: ['- 2026-12-02 09:40 기획: 기획됨 — 새로 만듦', '- 2026-12-02 10:00 구현: 적음 — 손댐'] });
  장쓰기(폴더, '261202-LAB-no-state-line', { 상태: '보류', 기록: ['- 2026-12-02 04:15 바퀴 2회차: 만듦 — 옛 줄', '- 2026-12-02 05:00 총괄: 설계검토 — Fable'] });
  fs.writeFileSync(path.join(폴더, '261202-LAB-missing.md'), 장글().replace('- 유호님:\n', '').replace('## 재는 값\n', '## 재는값\n'));
  fs.writeFileSync(path.join(폴더, '261202-LAB-twice.md'), 장글().replace('- 크기: 작음\n', '- 크기: 작음\n- 크기: 큼\n') + '\n## 만들 것\n\n- 또\n');
  // 설계중이어도 머리와 절 이름은 본다
  fs.writeFileSync(path.join(폴더, '261202-LAB-draft-broken.md'), 장글({ 상태: '설계중', 한문장: [], 완료: [] }).replace('## 근거\n', ''));

  const 진 = 판.점검({ 폴더 });
  const 까닭 = Object.fromEntries(진.장.map((x) => [x.id, x.까닭.join('\n')]));
  assert.ok(!('README' in 까닭));
  assert.match(까닭.notes, /파일 이름이 id 꼴/);
  assert.match(까닭['261202-LAB-dept-mismatch'], /파일 이름의 부서\(LAB\)와 머리의 부서\(PATH\)가 다르다/);
  for (const 말 of ['상태 값이 허용 값이 아니다: 완료', '크기 값이 허용 값이 아니다: 거대', '차례는 1 이상 정수', '만든날이 YYYY-MM-DD', '검수 값이 허용 값이 아니다: 통과', '유호님 값은 빈칸이거나', '기록에 상태 줄이 없다']) {
    assert.ok(까닭['261202-LAB-bad-values'].includes(말), `${말}: ${까닭['261202-LAB-bad-values']}`);
  }
  assert.match(까닭['261202-LAB-two-done'], /「완료 조건」이 2줄이다/);
  // 상태 꼴이 아닌 기록 줄(바퀴 시절에서 옮겨 온 줄)은 통과를 막지 않고 참고로만 알린다
  const 옮긴기록 = 진.장.find((x) => x.id === '261202-LAB-bad-log');
  assert.equal(옮긴기록.통과, true);
  assert.equal(옮긴기록.경고.length, 1);
  assert.match(옮긴기록.경고[0], /「기록」 줄 1개는 .* 숫자에서 빠진다\(첫 줄: - 메모: 나중에 본다\)/);
  assert.equal(까닭['261202-LAB-self-skip'], '「검수 없음(내부 도구)」는 검수 행이 내부 도구인 장에만 쓴다');
  assert.equal(까닭['261202-LAB-tool-fake-pass'], '검수 행이 내부 도구인 장의 통과 값은 「검수 없음(내부 도구)」뿐이다');
  assert.equal(까닭['261202-LAB-tool-ok'], '');
  assert.equal(까닭['261202-LAB-head-only'], '머리의 상태(만드는중)와 기록의 마지막 상태 줄(기획됨)이 다르다');
  assert.equal(까닭['261202-LAB-no-state-line'], '기록에 상태 줄이 없다', '초안 상태도 기록과 맞는지는 본다');
  assert.match(까닭['261202-LAB-missing'], /머리 열쇠 「유호님」가 없다/);
  assert.match(까닭['261202-LAB-missing'], /절 「## 재는 값」이 없다/);
  assert.match(까닭['261202-LAB-twice'], /머리 열쇠 「크기」가 두 번 있다/);
  assert.match(까닭['261202-LAB-twice'], /절 「## 만들 것」이 두 번 있다/);
  assert.equal(까닭['261202-LAB-draft-broken'], '절 「## 근거」이 없다');
  assert.equal(진.걸린수, 11);

  // 머리가 깨진 장은 상태를 옮기지 않고 끝 코드 1로 알린다(파일은 그대로)
  for (const id of ['261202-LAB-missing', '261202-LAB-twice']) {
    const 전 = 읽기(폴더, id);
    assert.equal(거절코드(() => 판.상태옮기기({ 폴더, id, 새상태: '설계중', 누가: '총괄' })), 1, id);
    assert.equal(읽기(폴더, id), 전, id);
  }
});

test('손으로 옮겨 온 장(머리 값 뒤 빈칸, 완료 조건 아래 메모, 바퀴 시절 기록 줄)도 점검 · 다음 · 상태가 받아 준다', (t) => {
  const 폴더 = 임시판(t);
  const id = '261202-LAB-moved-card';
  const 글 = 장글({
    완료: ['- [ ] 하나', '- [ ] 둘', '- [ ] 셋', '', '검수 행: 고객 화면.'],
    검수행: null,
    재는값: ['공개 뒤 방문 수.', '', '- 들어올 길: LAB 숏폼 캡션의 주소', '- 핵심 행동: 세 문제를 끝내고 도장 받기'],
    기록: ['- 2026-12-02 04:15 바퀴 2회차: 만듦 — 로직 시험 18개', '- 2026-12-02 08:30 바퀴 3회차: 공개 준비 중 정전으로 끊김', '- 2026-12-02 09:50 총괄: 기획됨 — 판으로 옮김'],
  }).replace('- 결과:\n- 검수:\n- 유호님:\n', '- 결과: \n- 검수: \n- 유호님: \n');
  fs.writeFileSync(path.join(폴더, `${id}.md`), 글);
  const 진 = 판.점검({ 폴더 });
  assert.equal(진.걸린수, 0, JSON.stringify(진.장[0].까닭));
  assert.match(진.장[0].경고[0], /줄 2개는/);
  assert.deepEqual(판.다음({ 폴더, 현재ms: 지금 }).장.map((x) => x.id), [id]);
  const c = 실행(['점검'], 폴더);
  assert.equal(c.status, 0);
  assert.match(c.stdout, /모두 통과\n참고 261202-LAB-moved-card: 「기록」 줄 2개는/);

  판.상태옮기기({ 폴더, id, 새상태: '만드는중', 누가: '구현 · 1회차', 현재ms: 지금 });
  const 후 = 읽기(폴더, id);
  // 만드는중 줄에는 도구가 집을 때의 설계 지문을 적는다
  const 집은줄 = `- 2026-12-02 12:00 구현 · 1회차: 만드는중 — 설계 「${판.설계지문(판.장풀기(글, `${id}.md`))}」\n`;
  assert.ok(후.includes('- 상태: 만드는중\n'));
  assert.ok(후.includes('- 결과: \n- 검수: \n- 유호님: \n'), '건드리지 않은 머리 줄은 뒤 빈칸까지 그대로');
  assert.ok(후.endsWith(`- 2026-12-02 09:50 총괄: 기획됨 — 판으로 옮김\n${집은줄}`), 후);
  assert.equal(후.replace('- 상태: 만드는중', '- 상태: 기획됨').replace(집은줄, ''), 글);
});

test('옮김표의 허용된 옮김은 모두 되고, 그 밖의 옮김은 모두 끝 코드 3으로 거절된다', (t) => {
  assert.deepEqual(판.옮김표, {
    설계중: ['유호님께', '기획됨', '보류', '버림'],
    유호님께: ['기획됨', '설계중', '보류', '버림'],
    기획됨: ['만드는중', '설계중', '보류', '버림'],
    만드는중: ['검수중', '설계중', '보류'],
    검수중: ['반영됨', '만드는중', '설계중', '보류'],
    반영됨: ['닫음', '만드는중'],
    보류: ['기획됨', '버림'],
    닫음: [],
    버림: [],
  });
  const 폴더 = 임시판(t);
  let n = 0;
  let 허용수 = 0;
  for (const 이전 of 판.상태목록) {
    for (const 새 of 판.상태목록) {
      n += 1;
      const id = `261202-LAB-pair-${n}`;
      // 유호님께인 장은 올린 줄에 설계 지문이 있다(유호님께 → 기획됨은 크기와 상관없이 올린 설계 · 보신 설계 · 지금 설계를 댄다)
      const 장값 = { 상태: 이전, 유호님: '보셨음: 12-02 좋다', ...(이전 === '유호님께' ? { 기록: [`- 2026-12-02 09:40 기획: 유호님께 — 유호님 「보일 것: 시안」 설계 「${지문()}」`] } : {}) };
      장쓰기(폴더, id, 장값);
      // 조건이 붙은 옮김은 조건을 채워서 부른다(조건 없는 옮김에 --검수를 주면 그것만으로 거절되므로 여기서만 준다).
      let 검수;
      let 검수자;
      let 다시;
      let 유호님;
      let 본설계;
      if (이전 === '검수중' && 새 === '반영됨') { 검수 = '첫 검수 통과'; 검수자 = '카본 → Fable'; }
      if (이전 === '검수중' && 새 === '설계중') { 검수 = '통과 못 함'; 검수자 = '카본'; }
      // 만드는중으로 돌아가는 옮김은 --다시, 유호님께로 올릴 때는 보일 것, 유호님께 → 기획됨은 이번 명령의 보셨음과 보신 설계의 지문이 있어야 한다
      if ((이전 === '검수중' || 이전 === '반영됨') && 새 === '만드는중') 다시 = true;
      if (새 === '유호님께') 유호님 = '보일 것: 시안';
      if (이전 === '유호님께' && 새 === '기획됨') { 유호님 = '보셨음: 12-02 좋다'; 본설계 = 지문(); }
      const 부르기 = () => 판.상태옮기기({ 폴더, id, 새상태: 새, 누가: '시험', 글: '까닭 한 줄', 검수, 검수자, 다시, 유호님, 본설계, 현재ms: 지금 });
      if (판.옮김표[이전].includes(새)) {
        허용수 += 1;
        assert.equal(부르기().새상태, 새, `${이전} → ${새}`);
        assert.match(읽기(폴더, id), new RegExp(`\\n- 상태: ${새}\\n[\\s\\S]*- 2026-12-02 12:00 시험: ${새} — `));
      } else {
        assert.equal(거절코드(부르기), 3, `${이전} → ${새}`);
        assert.equal(읽기(폴더, id), 장글(장값), `${이전} → ${새} 거절 뒤 파일이 바뀌었다`);
      }
    }
  }
  assert.equal(허용수, 23);
});

test('조건이 붙은 옮김: 검수 없이 반영됨, 큼인데 보셨음 없이 만드는중, 닫음에서 옮김, 글 없는 되돌림은 거절된다', (t) => {
  const 폴더 = 임시판(t);
  const 옮겨 = (id, 새상태, 값 = {}) => 판.상태옮기기({ 폴더, id, 새상태, 누가: '시험', 현재ms: 지금, ...값 });
  const 봄 = '카본 → Fable';

  장쓰기(폴더, '261202-LAB-review', { 상태: '검수중' });
  assert.equal(거절코드(() => 옮겨('261202-LAB-review', '반영됨', { 검수자: 봄 })), 3);
  assert.equal(거절코드(() => 옮겨('261202-LAB-review', '반영됨', { 검수: '통과 못 함', 검수자: 봄 })), 3);
  assert.equal(거절코드(() => 옮겨('261202-LAB-review', '반영됨', { 검수: '검수 없음(내부 도구)' })), 3);
  assert.equal(거절코드(() => 옮겨('261202-LAB-review', '설계중', { 글: '다시 기획', 검수자: 봄 })), 3);
  assert.equal(거절코드(() => 옮겨('261202-LAB-review', '설계중', { 검수: '통과 못 함', 검수자: 봄 })), 3);
  assert.equal(거절코드(() => 옮겨('261202-LAB-review', '설계중', { 검수: '첫 검수 통과', 글: '이상함', 검수자: 봄 })), 3);
  // 누가 봤는지 없으면 통과도 통과 못 함도 적지 않는다
  const 검수자없음 = 오류잡기(() => 옮겨('261202-LAB-review', '반영됨', { 검수: '고쳐서 통과(2회)' }));
  assert.equal(검수자없음.코드, 3);
  assert.match(검수자없음.message, /--검수자로 누가 봤는지/);
  assert.equal(거절코드(() => 옮겨('261202-LAB-review', '반영됨', { 검수: '고쳐서 통과(2회)', 검수자: '  ' })), 3);
  assert.equal(거절코드(() => 옮겨('261202-LAB-review', '설계중', { 검수: '통과 못 함', 글: '근거가 약함' })), 3);
  assert.equal(옮겨('261202-LAB-review', '반영됨', { 검수: '고쳐서 통과(2회)', 검수자: 'Opus 대체(카본 한도 · Fable 92%)' }).새상태, '반영됨');
  assert.match(읽기(폴더, '261202-LAB-review'), /- 검수: 고쳐서 통과\(2회\)\n[\s\S]*- 2026-12-02 12:00 시험: 반영됨 — 검수 「고쳐서 통과\(2회\)」 검수자 「Opus 대체\(카본 한도 · Fable 92%\)」\n$/);

  // 검수자가 머리에 손으로 적은 검수 값도 인정하고, 기록에 남긴다
  장쓰기(폴더, '261202-LAB-hand', { 상태: '검수중', 검수: '첫 검수 통과' });
  assert.equal(옮겨('261202-LAB-hand', '반영됨', { 검수자: 봄 }).새상태, '반영됨');
  assert.match(읽기(폴더, '261202-LAB-hand'), /시험: 반영됨 — 검수 「첫 검수 통과」 검수자 「카본 → Fable」\n$/);

  // 「검수 없음(내부 도구)」는 부서가 아니라 검수 행이 내부 도구인 장만 받고, 그때만 검수자 없이 된다
  장쓰기(폴더, '261202-전체-screen', { 상태: '검수중', 검수행: '고객 화면', 재는값: ['- 들어올 길: 메일', '- 핵심 행동: 가입'] });
  assert.match(오류잡기(() => 옮겨('261202-전체-screen', '반영됨', { 검수: '검수 없음(내부 도구)' })).message, /검수 행이 내부 도구인 장에만/);
  장쓰기(폴더, '261202-LAB-tool', { 상태: '검수중', 검수행: '내부 도구' });
  const 자기점검 = 오류잡기(() => 옮겨('261202-LAB-tool', '반영됨', { 검수: '첫 검수 통과', 검수자: '자기 점검' }));
  assert.equal(자기점검.코드, 3);
  assert.match(자기점검.message, /검수 행이 내부 도구인 장의 통과 값은 「검수 없음\(내부 도구\)」뿐이다/);
  assert.equal(거절코드(() => 옮겨('261202-LAB-tool', '반영됨', { 검수: '고쳐서 통과(1회)', 검수자: '자기 점검' })), 3);
  assert.equal(옮겨('261202-LAB-tool', '반영됨', { 검수: '검수 없음(내부 도구)' }).새상태, '반영됨');
  // 통과 못 함으로 되돌리는 것은 어느 검수 행이든 된다
  장쓰기(폴더, '261202-전체-tool-back', { 상태: '검수중', 검수행: '내부 도구' });
  assert.equal(옮겨('261202-전체-tool-back', '설계중', { 검수: '통과 못 함', 검수자: '총괄', 글: '쓰는 법이 틀림' }).새상태, '설계중');

  // 만든 쪽이 검수중으로 넘기며 검수 값이나 검수자를 미리 적을 수 없다
  장쓰기(폴더, '261202-LAB-self', { 상태: '만드는중' });
  assert.equal(거절코드(() => 옮겨('261202-LAB-self', '검수중', { 검수: '첫 검수 통과' })), 3);
  assert.equal(거절코드(() => 옮겨('261202-LAB-self', '검수중', { 검수자: 봄 })), 3);

  장쓰기(폴더, '261202-PULSE-big', { 크기: '큼' });
  assert.equal(거절코드(() => 옮겨('261202-PULSE-big', '만드는중')), 3);
  assert.equal(거절코드(() => 옮겨('261202-PULSE-big', '만드는중', { 유호님: '보일 것: 시안 세 장' })), 3);
  // 집는 명령에 보셨음을 함께 적지 못한다(큼 장의 보셨음은 유호님께 올린 설계에만 적는다)
  const 집으며 = 오류잡기(() => 옮겨('261202-PULSE-big', '만드는중', { 유호님: '보셨음: 12-02 둘째 시안' }));
  assert.equal(집으며.코드, 3);
  assert.match(집으며.message, /^크기 큼인 장의 「보셨음:」은 유호님께 올린 설계에만 적는다\(유호님께 → 기획됨\)\. 대화에서 바로 보여 드릴 설계도 먼저 올린다: /);
  // 유호님께 올려 보신 뒤에도 설계 검토 기록이 있어야 집힌다
  옮겨('261202-PULSE-big', '설계중', { 글: '유호님께 보여 드린다' });
  옮겨('261202-PULSE-big', '유호님께', { 유호님: '보일 것: 시안 세 장' });
  옮겨('261202-PULSE-big', '기획됨', { 유호님: '보셨음: 12-02 둘째 시안', 본설계: 지문() });
  assert.match(오류잡기(() => 옮겨('261202-PULSE-big', '만드는중')).message, /크기 큼인 장은 설계 검토 기록/);
  설계검토적기(폴더, '261202-PULSE-big', { 글: 'Fable 설계 검토: 흐름 둘 줄임', 누가: 'Fable', 현재ms: 지금 });
  assert.equal(옮겨('261202-PULSE-big', '만드는중').새상태, '만드는중');
  assert.match(읽기(폴더, '261202-PULSE-big'), /- 유호님: 보셨음: 12-02 둘째 시안\n[\s\S]*기획됨 — 유호님 「보셨음: 12-02 둘째 시안」 설계 「([0-9a-f]{12})」 본설계 「\1」\n[\s\S]*만드는중 — 설계 「[0-9a-f]{12}」\n$/);

  장쓰기(폴더, '261202-PULSE-ask', { 상태: '유호님께', 유호님: '보일 것: 시안', 기록: [`- 2026-12-02 09:40 기획: 유호님께 — 유호님 「보일 것: 시안」 설계 「${지문()}」`] });
  assert.equal(거절코드(() => 옮겨('261202-PULSE-ask', '기획됨')), 3);
  assert.equal(거절코드(() => 옮겨('261202-PULSE-ask', '기획됨', { 유호님: '보셨음: 좋다' })), 3);
  assert.equal(옮겨('261202-PULSE-ask', '기획됨', { 유호님: '보셨음: 좋다', 본설계: 지문() }).새상태, '기획됨');

  // 점검에 걸린 기획됨은 만들기 시작할 수 없다
  장쓰기(폴더, '261202-LAB-thin', { 완료: ['- [ ] 하나'] });
  const 얇음 = 오류잡기(() => 옮겨('261202-LAB-thin', '만드는중'));
  assert.equal(얇음.코드, 3);
  assert.match(얇음.message, /점검에 걸린 장은 만들기 시작할 수 없다: 「완료 조건」이 1줄/);

  장쓰기(폴더, '261202-LAB-closed', { 상태: '닫음' });
  장쓰기(폴더, '261202-LAB-dropped', { 상태: '버림' });
  for (const s of 판.상태목록) {
    assert.equal(거절코드(() => 옮겨('261202-LAB-closed', s, { 글: '다시' })), 3);
    assert.equal(거절코드(() => 옮겨('261202-LAB-dropped', s, { 글: '다시' })), 3);
  }
  assert.match(오류잡기(() => 옮겨('261202-LAB-closed', '만드는중', { 글: '다시' })).message, /닫음에서는 옮길 수 없다/);

  장쓰기(폴더, '261202-LAB-back', { 상태: '만드는중' });
  assert.equal(거절코드(() => 옮겨('261202-LAB-back', '설계중')), 3);
  assert.equal(거절코드(() => 옮겨('261202-LAB-back', '설계중', { 글: '   ' })), 3);
  assert.equal(옮겨('261202-LAB-back', '설계중', { 글: '참고 사례가 부서와 안 맞음' }).새상태, '설계중');

  // 다시 지적에는 글이 필요하고, 지난 검수 값이 지워져 새 검수 없이는 다시 반영되지 않는다
  장쓰기(폴더, '261202-LAB-again', { 상태: '반영됨', 검수: '첫 검수 통과' });
  assert.equal(거절코드(() => 옮겨('261202-LAB-again', '만드는중')), 3);
  assert.equal(거절코드(() => 옮겨('261202-LAB-again', '만드는중', { 다시: true })), 3);
  옮겨('261202-LAB-again', '만드는중', { 다시: true, 글: '유호님 지적: 자막이 얼굴을 가린다' });
  assert.match(읽기(폴더, '261202-LAB-again'), /\n- 검수:\n/);
  옮겨('261202-LAB-again', '검수중');
  assert.equal(거절코드(() => 옮겨('261202-LAB-again', '반영됨', { 검수자: 봄 })), 3);

  const c = 실행(['상태', '261202-LAB-again', '반영됨', '--누가', '구현', '--검수자', '카본'], 폴더);
  assert.equal(c.status, 3);
  assert.match(c.stderr, /^거절: 검수중 → 반영됨은 검수 값이/);
  assert.equal(c.stderr.trim().split('\n').length, 1);
  const 됨 = 실행(['상태', '261202-LAB-again', '반영됨', '--누가', '검수 · 2회차', '--검수', '고쳐서 통과(1회)', '--검수자', '카본 → Fable', '--결과', 'docs/x.html'], 폴더);
  assert.equal(됨.status, 0, 됨.stderr);
  assert.equal(됨.stdout.trim(), '261202-LAB-again: 검수중 → 반영됨');
});

test('상태는 머리 값과 기록 한 줄만 바꾸고 나머지 글자는 그대로 둔다(LF · CRLF · 끝 줄바꿈 없음 · BOM · 빈 기록)', (t) => {
  const 폴더 = 임시판(t);
  const 첫기록 = '- 2026-12-02 09:40 기획: 기획됨 — 새로 만듦';
  const 경우 = [
    ['lf', '\n', (s) => s],
    ['crlf', '\r\n', (s) => s],
    ['no-eol', '\n', (s) => s.replace(/\n$/, '')],
    ['crlf-no-eol', '\r\n', (s) => s.replace(/\r\n$/, '')],
    ['bom-crlf', '\r\n', (s) => `\uFEFF${s}`],
  ];
  for (const [이름, 줄끝, 꾸밈] of 경우) {
    const id = `261202-LAB-eol-${이름}`;
    const 경로 = path.join(폴더, `${id}.md`);
    const 전 = 꾸밈(장글({ 줄끝, 기록: [첫기록] }));
    fs.writeFileSync(경로, 전);
    const r = 판.상태옮기기({ 폴더, id, 새상태: '만드는중', 누가: '구현 · 1회차', 결과: 'docs/x/결과.html', 현재ms: 한국시각('2026-12-02T13:05:00') });
    assert.equal(r.기록줄, `- 2026-12-02 13:05 구현 · 1회차: 만드는중 — 결과 「docs/x/결과.html」 설계 「${지문()}」`, '설계 지문은 줄끝 · BOM과 상관없다');
    const 후 = fs.readFileSync(경로, 'utf8');
    if (줄끝 === '\r\n') assert.ok(!/(^|[^\r])\n/.test(후), `${이름}: 맨 LF가 섞였다`);
    else assert.ok(!후.includes('\r'), `${이름}: CR이 생겼다`);
    assert.equal(후.startsWith('\uFEFF'), 전.startsWith('\uFEFF'), 이름);
    assert.equal(후.endsWith(줄끝), 전.endsWith(줄끝), 이름);
    const a = 전.split(줄끝);
    const b = 후.split(줄끝);
    assert.equal(b.length, a.length + 1, 이름);
    const 넣은자리 = b.indexOf(r.기록줄);
    assert.equal(b[넣은자리 - 1], 첫기록, 이름);
    b.splice(넣은자리, 1);
    const 다른줄 = a.map((l, i) => (l === b[i] ? null : [l, b[i]])).filter(Boolean);
    assert.deepEqual(다른줄, [['- 상태: 기획됨', '- 상태: 만드는중'], ['- 결과:', '- 결과: docs/x/결과.html']], 이름);
  }

  // 손으로 만든 장의 기록이 비어 있으면 빈 줄 하나 뒤에 넣는다
  장쓰기(폴더, '261202-LAB-empty-log', { 기록: [] });
  판.상태옮기기({ 폴더, id: '261202-LAB-empty-log', 새상태: '설계중', 누가: '총괄', 현재ms: 지금 });
  assert.ok(읽기(폴더, '261202-LAB-empty-log').endsWith('## 기록\n\n- 2026-12-02 12:00 총괄: 설계중\n'));
  // 「## 기록」 제목이 파일 끝이고 줄바꿈도 없으면 줄바꿈을 붙이고 빈 줄과 기록을 넣는다(끝 줄바꿈 없는 모양은 지킨다)
  fs.writeFileSync(path.join(폴더, '261202-LAB-bare-log.md'), 장글({ 기록: [] }).replace(/\n\n$/, ''));
  판.상태옮기기({ 폴더, id: '261202-LAB-bare-log', 새상태: '설계중', 누가: '총괄', 현재ms: 지금 });
  assert.ok(읽기(폴더, '261202-LAB-bare-log').endsWith('## 재는 값\n\n- 7일 이어 본 비율\n\n## 기록\n\n- 2026-12-02 12:00 총괄: 설계중'));

  // 임시 파일을 남기지 않는다
  assert.deepEqual(fs.readdirSync(폴더).filter((f) => !f.endsWith('.md')), []);
});

test('다음은 끊긴 만드는중을 먼저, 그다음 기획됨을 차례 · 만든날 순으로 내고, 큼과 점검에 걸린 장은 까닭과 함께 뺀다', (t) => {
  const 폴더 = 임시판(t);
  장쓰기(폴더, '261201-LAB-pick-1', { 차례: 2, 만든날: '2026-12-01' });
  장쓰기(폴더, '261202-LAB-pick-2', { 차례: 1, 만든날: '2026-12-02' });
  장쓰기(폴더, '261130-LAB-pick-3', { 차례: 2, 만든날: '2026-11-30' });
  장쓰기(폴더, '261129-LAB-stale-1', { 상태: '만드는중', 차례: 5, 만든날: '2026-11-29', 기록: ['- 2026-11-29 10:00 기획: 기획됨 — 새로 만듦', '- 2026-12-02 05:59 구현 · 1회차: 만드는중'] });
  // 마지막 기록이 딱 3시간 전이면 아직 누가 만드는 중이다
  장쓰기(폴더, '261129-LAB-stale-2', { 상태: '만드는중', 차례: 1, 만든날: '2026-11-29', 기록: ['- 2026-11-29 10:00 기획: 기획됨', '- 2026-12-02 09:00 구현 · 2회차: 만드는중'] });
  장쓰기(폴더, '261201-PULSE-big-1', { 크기: '큼', 차례: 1, 만든날: '2026-12-01' });
  // 설계 검토 줄과 「보셨음:」 줄에는 지금 설계의 지문이 있어야 집힌다(지문은 머리와 기록을 보지 않는다). 「보셨음:」 줄은 같은 지문으로 올린 줄 바로 다음이고 보신 설계(본설계)도 같다
  장쓰기(폴더, '261201-PULSE-big-2', { 크기: '큼', 차례: 3, 만든날: '2026-12-01', 유호님: '보셨음: 12-01 좋다', 기록: [`- 2026-12-01 08:50 기획: 유호님께 — 유호님 「보일 것: 시안」 설계 「${지문()}」`, `- 2026-12-01 09:00 기획: 기획됨 — 유호님 「보셨음: 12-01 좋다」 설계 「${지문()}」 본설계 「${지문()}」`, `- 2026-12-01 10:00 Fable: 설계검토 — 설계 「${지문()}」 글: 흐름 둘 줄임`] });
  장쓰기(폴더, '261201-SHIFT-thin-1', { 차례: 1, 만든날: '2026-12-01', 완료: ['- [ ] 하나'] });
  장쓰기(폴더, '261201-LAB-hold', { 상태: '보류', 차례: 1 });
  장쓰기(폴더, '261201-LAB-review', { 상태: '검수중', 차례: 1, 기록: ['- 2026-12-02 11:00 구현: 검수중'] });
  장쓰기(폴더, '261201-LAB-draft', { 상태: '설계중', 차례: 1 });

  const 전부 = 판.다음({ 폴더, 수: 10, 현재ms: 지금 });
  assert.deepEqual(전부.장.map((x) => x.id), ['261129-LAB-stale-1', '261202-LAB-pick-2', '261130-LAB-pick-3', '261201-LAB-pick-1', '261201-PULSE-big-2']);
  assert.equal(전부.장[0].이어받기, true);
  assert.equal(전부.장[0].마지막기록, '2026-12-02 05:59');
  assert.ok(전부.장.slice(1).every((x) => x.이어받기 === false));
  const 뺀 = Object.fromEntries(전부.뺀것.map((x) => [x.id, x.까닭.join(' / ')]));
  assert.deepEqual(Object.keys(뺀).sort(), ['261201-PULSE-big-1', '261201-SHIFT-thin-1']);
  assert.match(뺀['261201-PULSE-big-1'], /크기 큼인데 유호님이 보신 기록이 없다/);
  assert.match(뺀['261201-SHIFT-thin-1'], /점검: 「완료 조건」이 1줄이다/);

  assert.deepEqual(판.다음({ 폴더, 현재ms: 지금 }).장.map((x) => x.id), ['261129-LAB-stale-1', '261202-LAB-pick-2'], '기본 수는 2');
  // 한 시간 뒤에는 stale-2도 끊긴 장이 되어 차례 1로 stale-1보다 앞선다
  assert.deepEqual(판.다음({ 폴더, 수: 2, 현재ms: 지금 + 3600 * 1000 }).장.map((x) => x.id), ['261129-LAB-stale-2', '261129-LAB-stale-1']);

  const 빈 = 실행(['다음'], 임시판(t));
  assert.equal(빈.status, 0);
  assert.equal(빈.stdout.trim(), '집을 장 없음');

  // 날짜와 상관없는 판으로 CLI 꼴을 본다(만드는중이 없으면 지금 시각이 결과를 바꾸지 않는다)
  const 둘째 = 임시판(t);
  장쓰기(둘째, '261202-LAB-only');
  장쓰기(둘째, '261202-PULSE-big', { 크기: '큼' });
  const j = 실행(['다음', '--json'], 둘째);
  assert.equal(j.status, 0, j.stderr);
  const r = JSON.parse(j.stdout);
  assert.deepEqual(r.장.map((x) => x.id), ['261202-LAB-only']);
  assert.deepEqual(r.뺀것.map((x) => x.id), ['261202-PULSE-big']);
  const 글 = 실행(['다음'], 둘째);
  assert.match(글.stdout, /^\[다음\] 집을 장 1개\n1\. 261202-LAB-only {2}LAB, 작음, 차례 1 {2}시험 장\n뺀 장 1개\n {2}261202-PULSE-big\(기획됨\): 크기 큼인데 유호님이 보신 기록이 없다/);
  장쓰기(둘째, '261202-LAB-only', { 상태: '검수중' });
  const 없음 = 실행(['다음'], 둘째);
  assert.equal(없음.status, 0);
  assert.match(없음.stdout, /^집을 장 없음\n뺀 장 1개\n/);
});

test('보기는 닫음 · 버림을 빼고 상태 차례 · 차례 · 만든날 순으로 보이며, 부서와 상태로 거른다', (t) => {
  const 폴더 = 임시판(t);
  장쓰기(폴더, '261201-LAB-card-a', { 차례: 2 });
  장쓰기(폴더, '261201-LAB-card-b', { 차례: 1 });
  장쓰기(폴더, '261201-PULSE-card-c', { 상태: '유호님께', 유호님: '보일 것: 시안' });
  장쓰기(폴더, '261201-PATH-card-d', { 상태: '검수중' });
  장쓰기(폴더, '261201-LAB-card-e', { 상태: '닫음' });
  장쓰기(폴더, '261201-LAB-card-f', { 상태: '버림' });
  장쓰기(폴더, '261201-SHIFT-card-g', { 상태: '보류' });
  장쓰기(폴더, '261201-LAB-card-h', { 상태: '반영됨', 검수: '첫 검수 통과' });
  장쓰기(폴더, '261201-LAB-card-i', { 상태: '만드는중' });
  장쓰기(폴더, '261201-LAB-card-j', { 상태: '설계중' });
  장쓰기(폴더, '261130-LAB-card-k', { 차례: 1, 만든날: '2026-11-30' });
  assert.deepEqual(판.보기({ 폴더 }).장.map((x) => x.id), [
    '261201-PULSE-card-c', '261201-PATH-card-d', '261201-LAB-card-i', '261130-LAB-card-k', '261201-LAB-card-b', '261201-LAB-card-a', '261201-LAB-card-j', '261201-LAB-card-h', '261201-SHIFT-card-g',
  ]);
  assert.deepEqual(판.보기({ 폴더, 부서: 'LAB' }).장.map((x) => x.id), ['261201-LAB-card-i', '261130-LAB-card-k', '261201-LAB-card-b', '261201-LAB-card-a', '261201-LAB-card-j', '261201-LAB-card-h']);
  assert.deepEqual(판.보기({ 폴더, 상태: '닫음' }).장.map((x) => x.id), ['261201-LAB-card-e']);
  assert.deepEqual(판.보기({ 폴더, 상태: '전부' }).장.slice(-2).map((x) => x.id), ['261201-LAB-card-e', '261201-LAB-card-f']);
  assert.equal(거절코드(() => 판.보기({ 폴더, 상태: '끝남' })), 2);

  const c = 실행(['보기'], 폴더);
  assert.equal(c.status, 0, c.stderr);
  const 줄 = c.stdout.trim().split('\n');
  assert.equal(줄[0], '[오리진 판] 장 9개(닫음과 버림은 --상태 전부로 봅니다)');
  assert.equal(줄[1], '유호님께  261201-PULSE-card-c  PULSE, 작음, 차례 1  시험 장  (유호님 보일 것: 시안)');
  // 보기는 점검하지 않지만, 이 판의 장은 모두 id 꼴을 지킨다
  assert.ok(판.보기({ 폴더, 상태: '전부' }).장.every((x) => 판.id풀기(x.id)));
  assert.equal(줄.length, 10);
  const j = JSON.parse(실행(['보기', '--부서', 'PATH', '--json'], 폴더).stdout);
  assert.deepEqual(j.장.map((x) => [x.id, x.상태, x.차례]), [['261201-PATH-card-d', '검수중', 1]]);
});

test('숫자는 최근 N일의 기록으로 기획 · 검수 · 속도 · 유호님 기다림을 세고, 분모가 0이면 「없음」이다', (t) => {
  const 폴더 = 임시판(t);
  장쓰기(폴더, '261125-LAB-aaa', { 상태: '닫음', 만든날: '2026-11-25', 검수: '첫 검수 통과', 기록: [
    '- 2026-11-25 10:00 기획: 기획됨 — 새로 만듦',
    '- 2026-11-25 11:00 구현 · 1회차: 만드는중',
    '- 2026-11-26 09:00 구현 · 1회차: 검수중',
    '- 2026-11-26 10:00 검수 · 1회차: 반영됨 — 검수 「첫 검수 통과」 검수자 「카본 → Fable」 검수묶음 「aaa-화면-1」',
    '- 2026-11-27 09:00 총괄: 닫음',
    '- 2026-11-30 09:00 총괄: 지적 — 유호님: 버튼 글씨 한 줄, 그 자리에서 고침',
    '- 2026-11-30 10:00 구현: 적음 — 고친 판 확인',
  ] });
  장쓰기(폴더, '261126-LAB-bbb', { 상태: '만드는중', 만든날: '2026-11-26', 기록: [
    '- 2026-11-26 10:00 기획: 기획됨 — 새로 만듦',
    '- 2026-11-26 11:00 구현: 만드는중',
    '- 2026-11-27 09:00 구현: 검수중',
    '- 2026-11-27 10:00 검수: 만드는중 — 자막 겹침',
    '- 2026-11-28 09:00 구현: 검수중',
    '- 2026-11-28 10:00 검수: 반영됨 — 검수 「고쳐서 통과(2회)」 검수자 「Opus 대체(카본 한도)」',
    '- 2026-11-29 09:00 총괄: 만드는중 — 유호님 지적',
  ] });
  장쓰기(폴더, '261127-LAB-ccc', { 만든날: '2026-11-27', 기록: [
    '- 2026-11-27 10:00 기획: 기획됨 — 새로 만듦',
    '- 2026-11-27 11:00 구현: 만드는중',
    '- 2026-11-28 09:00 구현: 기획됨 — 참고 사례가 안 맞음',
  ] });
  장쓰기(폴더, '261128-LAB-ddd', { 만든날: '2026-11-28', 검수: '통과 못 함', 기록: [
    '- 2026-11-28 10:00 기획: 기획됨 — 새로 만듦',
    '- 2026-11-28 11:00 구현: 만드는중',
    '- 2026-11-29 09:00 구현: 검수중',
    '- 2026-11-29 10:00 검수: 기획됨 — 검수 「통과 못 함」 근거가 약함',
  ] });
  장쓰기(폴더, '261129-LAB-eee', { 상태: '버림', 만든날: '2026-11-29', 기록: [
    '- 2026-11-29 10:00 기획: 설계중 — 새로 만듦',
    '- 2026-11-30 10:00 총괄: 버림',
  ] });
  장쓰기(폴더, '261101-PULSE-fff', { 상태: '유호님께', 만든날: '2026-11-01', 유호님: '보일 것: 시안', 기록: [
    '- 2026-11-01 10:00 기획: 설계중 — 새로 만듦',
    '- 2026-11-01 11:00 총괄: 유호님께 — 유호님 「보일 것: 시안」',
  ] });
  장쓰기(폴더, '261201-PATH-ggg', { 만든날: '2026-12-01', 유호님: '차례: 결제', 기록: [
    '- 2026-12-01 10:00 기획: 설계중 — 새로 만듦',
    '- 2026-12-01 11:00 기획: 기획됨 — 유호님 「차례: 결제」',
  ] });
  장쓰기(폴더, '261110-LAB-hhh', { 상태: '반영됨', 만든날: '2026-11-10', 검수: '첫 검수 통과', 기록: [
    '- 2026-11-10 10:00 기획: 기획됨',
    '- 2026-11-11 10:00 구현: 만드는중',
    '- 2026-11-12 10:00 구현: 검수중',
    '- 2026-11-12 11:00 검수: 반영됨 — 검수 「첫 검수 통과」',
    '- 2026-11-13 09:00 총괄: 지적 — 기간 밖 지적',
  ] });

  const r = 판.숫자({ 폴더, 현재ms: 지금 });
  assert.equal(r.열린장, 4);
  assert.equal(r.유호님께장, 1);
  assert.deepEqual(r.기간, { 일수: 14, 시작: '2026-11-19', 끝: '2026-12-02' });
  assert.equal(r.장수, 8);
  assert.deepEqual(r.상태별, { 설계중: 0, 유호님께: 1, 기획됨: 3, 만드는중: 1, 검수중: 0, 반영됨: 1, 닫음: 1, 보류: 0, 버림: 1 });
  // 기간에 만든 장: aaa · bbb · ccc · ddd · eee · ggg. 기간에 집힌 장: aaa · bbb · ccc · ddd(hhh는 기간 밖, eee · fff · ggg는 아무도 안 집음).
  // 되돌림 없이 간 장: aaa · bbb(ccc는 만드는중 → 기획됨, ddd는 검수중 → 기획됨, 둘 다 옛 꼴의 되돌림). 네 장 모두 첫 시도의 끝이 났다
  assert.deepEqual(r.기획, { 만든장: 6, 집힌장: 4, 결과난장: 4, 깨끗이간장: 2, 되돌린장: 2, 도는장: 0, 되돌림없이: { 분자: 2, 분모: 4, 비율: 0.5 } });
  // 검수중에 들어간 장: aaa · bbb · ddd(hhh는 기간 밖). 판정: 첫 통과 · 고쳐서 통과(2회, Opus 대체) · 통과 못 함
  // 반영 뒤 다시 지적: bbb의 반영됨 → 만드는중 1 + aaa의 지적 줄 1(hhh의 지적은 기간 밖, 적음 줄은 세지 않음)
  assert.deepEqual(r.검수, {
    들어간장: 3, 판정: 3, 첫통과: { 분자: 1, 분모: 3, 비율: 1 / 3 }, 고쳐서통과: 1,
    평균고침: 1, 통과못함: 1, 검수없음: 0, 검수생략: 0, 대체통과: 1, 검수묶음없는통과: 1,
    반영뒤다시지적: 2, 다시지적옮김: 1, 지적줄: 1,
  });
  // 만든날부터 첫 반영됨까지: aaa 1일 · bbb 2일
  assert.deepEqual(r.반영까지, { 장수: 2, 중간값일: 1.5 });
  assert.deepEqual(r.유호님, { 기다리는장: 2, 가장오래일: 31, 가장오래장: '261101-PULSE-fff' });

  // 짧은 기간: 만든 장은 ggg 하나뿐이고, 집힌 장도 검수 판정도 없다
  const 짧게 = 판.숫자({ 폴더, 일수: 3, 현재ms: 지금 });
  assert.equal(짧게.기획.만든장, 1);
  assert.deepEqual(짧게.기획.되돌림없이, { 분자: 0, 분모: 0, 비율: null });
  assert.equal(짧게.검수.들어간장, 0);
  assert.equal(짧게.검수.첫통과.비율, null);
  assert.equal(짧게.검수.평균고침, null);
  assert.equal(짧게.검수.반영뒤다시지적, 1, '11-30 지적 줄만 남는다');
  assert.equal(짧게.검수.다시지적옮김, 0);
  assert.equal(짧게.반영까지.중간값일, null);

  const 빈 = 임시판(t);
  const z = 판.숫자({ 폴더: 빈, 현재ms: 지금 });
  assert.equal(z.기획.되돌림없이.비율, null);
  assert.equal(z.검수.첫통과.비율, null);
  assert.equal(z.유호님.가장오래일, null);
  const c = 실행(['숫자'], 빈);
  assert.equal(c.status, 0, c.stderr);
  assert.match(c.stdout, /지금 상태: 없음\n열린 장 0개\(기획됨 · 만드는중 · 검수중\), 유호님께 0개\n/);
  assert.match(c.stdout, /집힌 장 0개 가운데 결과가 난 장 0개의 되돌림 없이 간 비율 없음, 아직 도는 장 0개/);
  assert.match(c.stdout, /첫 검수 통과 없음, 평균 고침 없음, 대체 검수로 통과 0건, 검수묶음 이름 없는 통과 0건/);
  assert.match(c.stdout, /중간값 없음/);
  assert.match(c.stdout, /가장 오래 기다린 장 없음/);
  const cj = 실행(['숫자', '--일수', '400', '--json'], 폴더);
  assert.equal(cj.status, 0, cj.stderr);
  const 제이슨 = JSON.parse(cj.stdout);
  assert.equal(제이슨.기간.일수, 400);
  assert.equal(제이슨.장수, 8);
});

test('다음은 끊긴 검수중도 이어받기로 내고 어느 상태에서 끊겼는지 보이며, 적음 줄은 마지막 기록을 새로 한다', (t) => {
  const 폴더 = 임시판(t);
  장쓰기(폴더, '261128-LAB-stale-review', { 상태: '검수중', 차례: 1, 만든날: '2026-11-28', 기록: [
    '- 2026-11-28 10:00 기획: 기획됨 — 새로 만듦',
    '- 2026-11-29 10:00 구현: 만드는중',
    '- 2026-11-30 10:00 구현: 검수중',
  ] });
  장쓰기(폴더, '261128-LAB-alive-build', { 상태: '만드는중', 차례: 5, 만든날: '2026-11-28', 기록: [
    '- 2026-11-28 10:00 기획: 기획됨 — 새로 만듦',
    '- 2026-12-01 10:00 구현 · 3회차: 만드는중',
    '- 2026-12-02 11:00 구현 · 3회차: 적음 — 아직 굽는 중',
  ] });
  장쓰기(폴더, '261128-LAB-fresh-review', { 상태: '검수중', 차례: 1, 만든날: '2026-11-28', 기록: ['- 2026-12-02 11:30 구현: 검수중'] });
  장쓰기(폴더, '261201-LAB-plain', { 차례: 1, 만든날: '2026-12-01' });

  const r = 판.다음({ 폴더, 수: 10, 현재ms: 지금 });
  assert.deepEqual(r.장.map((x) => [x.id, x.이어받기, x.끊긴상태]), [
    ['261128-LAB-stale-review', true, '검수중'],
    ['261201-LAB-plain', false, null],
  ]);
  assert.equal(r.장[0].마지막기록, '2026-11-30 10:00');
  // 적음 줄이 없었다면 만드는중으로 바뀐 지 26시간이라 끊긴 장이다(적음 줄도 기록으로 읽힌다)
  const 적음뺀 = 판.장풀기(읽기(폴더, '261128-LAB-alive-build').replace(/- 2026-12-02 11:00 [^\n]*\n/, ''), '261128-LAB-alive-build.md');
  assert.equal(적음뺀.적은기록.length, 0);
  // 14:10에는 적음(11:00)부터 3시간이 넘어 끊긴 장이 되고, 11:30에 검수중이 된 장은 아직 살아 있다
  const 나중 = 판.다음({ 폴더, 수: 10, 현재ms: 한국시각('2026-12-02T14:10:00') });
  assert.deepEqual(나중.장.map((x) => [x.id, x.끊긴상태]), [
    ['261128-LAB-stale-review', '검수중'], ['261128-LAB-alive-build', '만드는중'], ['261201-LAB-plain', null],
  ]);

  const c = 실행(['다음', '--수', '1'], 폴더);
  assert.equal(c.status, 0, c.stderr);
  assert.match(c.stdout, /^\[다음\] 집을 장 1개\n1\. 이어받기\(검수중, 마지막 기록 2026-11-30 10:00\) {2}261128-LAB-stale-review {2}LAB, 작음, 차례 1/);
});

test('적기는 상태를 두고 기록 한 줄만 덧붙이며, 지적은 반영됨 · 닫음에만, 버림에는 어느 쪽도 받지 않는다', (t) => {
  const 폴더 = 임시판(t);
  const 적어 = (id, 값 = {}) => 판.적기({ 폴더, id, 현재ms: 지금, ...값 });
  장쓰기(폴더, '261202-LAB-building', { 상태: '만드는중' });
  const 전 = 읽기(폴더, '261202-LAB-building');
  const r = 적어('261202-LAB-building', { 글: '긴 굽기 중, 컷 4까지 끝남', 누가: '구현 · 2회차' });
  assert.equal(r.종류, '적음');
  assert.equal(r.기록줄, '- 2026-12-02 12:00 구현 · 2회차: 적음 — 긴 굽기 중, 컷 4까지 끝남');
  assert.equal(읽기(폴더, '261202-LAB-building'), `${전}${r.기록줄}\n`, '머리와 다른 줄은 그대로, 기록 끝에 한 줄만');
  assert.deepEqual(판.점검({ 폴더, ids: ['261202-LAB-building'] }).장[0].경고, [], '적음 줄은 꼴이 다른 줄이 아니다');
  // 적음 줄은 옮김 사슬을 끊지 않는다
  판.상태옮기기({ 폴더, id: '261202-LAB-building', 새상태: '검수중', 누가: '구현', 현재ms: 지금 });
  const 장 = 판.장불러오기(path.join(폴더, '261202-LAB-building.md'));
  assert.deepEqual(장.기록.map((e) => [e.이전, e.상태]), [[null, '만드는중'], ['만드는중', '검수중']]);
  assert.equal(장.적은기록.length, 1);

  for (const 상태 of ['반영됨', '닫음']) {
    const id = `261202-LAB-done-${상태 === '반영됨' ? 'shipped' : 'closed'}`;
    장쓰기(폴더, id, { 상태, 검수: '첫 검수 통과' });
    const 지 = 적어(id, { 글: '유호님: 끝 화면 글자 하나, 그 자리에서 고침', 지적: true });
    assert.equal(지.종류, '지적');
    assert.match(읽기(폴더, id), new RegExp(`- 상태: ${상태}\\n[\\s\\S]*- 2026-12-02 12:00 총괄: 지적 — 유호님: 끝 화면 글자 하나, 그 자리에서 고침\\n$`));
  }
  for (const 상태 of ['설계중', '유호님께', '기획됨', '만드는중', '검수중', '보류']) {
    const id = `261202-LAB-not-done-${판.상태목록.indexOf(상태)}`;
    장쓰기(폴더, id, { 상태 });
    assert.equal(거절코드(() => 적어(id, { 글: '다시 지적', 지적: true })), 3, 상태);
    assert.equal(적어(id, { 글: '살아 있음' }).종류, '적음', 상태);
  }
  장쓰기(폴더, '261202-LAB-dropped', { 상태: '버림' });
  const 버림전 = 읽기(폴더, '261202-LAB-dropped');
  assert.equal(거절코드(() => 적어('261202-LAB-dropped', { 글: '메모' })), 3);
  assert.equal(거절코드(() => 적어('261202-LAB-dropped', { 글: '지적', 지적: true })), 3);
  assert.equal(읽기(폴더, '261202-LAB-dropped'), 버림전);
  assert.equal(거절코드(() => 적어('261202-LAB-building', { 글: '  ' })), 2);
  assert.equal(거절코드(() => 적어('261202-LAB-nothing', { 글: '메모' })), 2);

  const c = 실행(['적기', '261202-LAB-done-shipped', '--글', '두 번째 지적', '--지적', '--누가', '총괄 · 5회차'], 폴더);
  assert.equal(c.status, 0, c.stderr);
  assert.equal(c.stdout.trim(), '261202-LAB-done-shipped(반영됨): 지적 한 줄을 적었다');
  for (const args of [['적기', '261202-LAB-building'], ['적기', '--글', '메모'], ['적기', '261202-LAB-building', '--글']]) {
    assert.equal(실행(args, 폴더).status, 2, args.join(' '));
  }
  const 거 = 실행(['적기', '261202-LAB-not-done-2', '--글', 'x', '--지적'], 폴더);
  assert.equal(거.status, 3);
  assert.match(거.stderr, /^거절: --지적은 반영됨, 닫음인 장에만 적는다\(지금 기획됨\. 다시 고칠 일이면 상태로 옮긴다\)/);
});

test('점검은 「완료 조건」의 검수 행 한 줄과, 고객 화면 장의 들어올 길 · 핵심 행동을 본다(초안은 느슨하게)', (t) => {
  const 폴더 = 임시판(t);
  const 화면재는값 = ['- 방문 수', '- 들어올 길: LAB 숏폼 캡션의 주소', '- 핵심 행동: 세 문제를 끝내고 도장 받기'];
  장쓰기(폴더, '261202-LAB-no-row', { 검수행: null });
  장쓰기(폴더, '261202-LAB-bad-row', { 검수행: '대충' });
  장쓰기(폴더, '261202-LAB-two-rows', { 완료: ['- [ ] 하나', '- [ ] 둘', '- [ ] 셋', '검수 행: 백엔드'] });
  장쓰기(폴더, '261202-LAB-screen-bare', { 검수행: '고객 화면' });
  장쓰기(폴더, '261202-LAB-screen-empty', { 검수행: '고객 화면', 재는값: ['- 방문 수', '- 들어올 길:', '- 핵심 행동:   '] });
  장쓰기(폴더, '261202-LAB-screen-ok', { 검수행: '고객 화면', 재는값: 화면재는값 });
  장쓰기(폴더, '261202-LAB-no-period', { 완료: ['- [ ] 하나', '- [ ] 둘', '- [ ] 셋', '', '- 검수 행: 백엔드'], 검수행: null });
  장쓰기(폴더, '261202-LAB-big-row', { 검수행: '큰 기능' });
  장쓰기(폴더, '261202-LAB-draft', { 상태: '설계중', 검수행: null, 완료: [] });
  장쓰기(폴더, '261202-전체-tool', { 검수행: '내부 도구', 근거: ['- 12-02 총괄 판단'], 참고: ['- tools/수집/상태.js의 끝줄 꼴'] });

  const 진 = 판.점검({ 폴더 });
  const 까닭 = Object.fromEntries(진.장.map((x) => [x.id, x.까닭]));
  assert.deepEqual(까닭['261202-LAB-no-row'], ['「완료 조건」에 「검수 행: 고객 화면|백엔드|콘텐츠|내부 도구」 줄이 없다']);
  assert.deepEqual(까닭['261202-LAB-bad-row'], ['검수 행은 고객 화면, 백엔드, 콘텐츠, 내부 도구 가운데 하나다: 대충']);
  assert.deepEqual(까닭['261202-LAB-big-row'], ['검수 행은 고객 화면, 백엔드, 콘텐츠, 내부 도구 가운데 하나다: 큰 기능'], '큰 기능은 크기 중간 · 큼이 맡는다');
  assert.deepEqual(까닭['261202-LAB-two-rows'], ['「완료 조건」의 검수 행 줄이 2개다(한 줄만. 화면과 서버를 함께 바꾸는 장은 「검수 행: 고객 화면 + 백엔드」)']);
  assert.deepEqual(까닭['261202-LAB-screen-bare'], [
    '검수 행이 고객 화면인 장은 「재는 값」에 「- 들어올 길: …」 줄이 내용과 함께 있어야 한다',
    '검수 행이 고객 화면인 장은 「재는 값」에 「- 핵심 행동: …」 줄이 내용과 함께 있어야 한다',
  ]);
  assert.equal(까닭['261202-LAB-screen-empty'].length, 2);
  for (const id of ['261202-LAB-screen-ok', '261202-LAB-no-period', '261202-LAB-draft', '261202-전체-tool']) assert.deepEqual(까닭[id], [], id);
  assert.equal(진.걸린수, 6);
  // 검수 행이 빠진 장은 다음이 집지 않는다
  assert.ok(판.다음({ 폴더, 수: 20, 현재ms: 지금 }).뺀것.some((x) => x.id === '261202-LAB-no-row'));
});

test('--원격은 이 사본에 없고 origin/master에만 있는 장을 읽고, git이 안 되면 이 사본의 판으로 돌아가 알린다', { skip: !깃있음 && 'git 없음' }, (t) => {
  const 뿌리 = 임시판(t);
  const 원본 = path.join(뿌리, '원본.git');
  깃(뿌리, 'init', '--bare', '-b', 'master', 원본);
  const 사본 = path.join(뿌리, '사본');
  깃(뿌리, 'clone', 원본, 사본);
  const 판폴더 = path.join(사본, 'docs', '오리진', '판');
  fs.mkdirSync(판폴더, { recursive: true });
  fs.writeFileSync(path.join(판폴더, '261201-LAB-old-card.md'), 장글({ 차례: 2, 만든날: '2026-12-01' }));
  fs.writeFileSync(path.join(판폴더, 'README.md'), '# 판\n');
  깃(사본, 'add', '-A');
  깃(사본, 'commit', '-m', '옛 장');
  깃(사본, 'push', 'origin', 'master');
  // 다른 사본이 새 장을 올렸고, 이 사본은 아직 따라가지 않았다
  const 다른 = path.join(뿌리, '다른');
  깃(뿌리, 'clone', 원본, 다른);
  fs.writeFileSync(path.join(다른, 'docs', '오리진', '판', '261202-PULSE-new-card.md'), 장글({ 부서: 'PULSE', 차례: 1 }));
  fs.mkdirSync(path.join(다른, 'docs', '오리진', '판', '묶음'), { recursive: true });
  fs.writeFileSync(path.join(다른, 'docs', '오리진', '판', '묶음', '261202-LAB-nested-card.md'), 장글());
  깃(다른, 'add', '-A');
  깃(다른, 'commit', '-m', '새 장');
  깃(다른, 'push', 'origin', 'master');

  assert.deepEqual(판.다음({ 폴더: 판폴더, 저장소: 사본, 수: 10, 현재ms: 지금 }).장.map((x) => x.id), ['261201-LAB-old-card']);
  const 원격 = 판.다음({ 폴더: 판폴더, 저장소: 사본, 원격: true, 수: 10, 현재ms: 지금 });
  assert.equal(원격.출처, 'origin/master');
  assert.deepEqual(원격.안내, []);
  assert.deepEqual(원격.장.map((x) => x.id), ['261202-PULSE-new-card', '261201-LAB-old-card'], '판 바로 아래의 장만, README와 하위 폴더는 빼고');
  assert.ok(원격.장[0].경로.startsWith('origin/master:docs/오리진/판/'));
  assert.equal(fs.existsSync(path.join(판폴더, '261202-PULSE-new-card.md')), false, '받아 오기만 하고 이 사본의 파일은 건드리지 않는다');

  const 환경 = { SYNK_ORIGIN_BOARD_GIT: 사본 };
  const c = 실행(['다음', '--원격', '--수', '1'], 판폴더, 환경);
  assert.equal(c.status, 0, c.stderr);
  assert.match(c.stdout, /^\[다음\] 집을 장 1개\n1\. 261202-PULSE-new-card {2}PULSE/);
  const 보 = JSON.parse(실행(['보기', '--원격', '--json'], 판폴더, 환경).stdout);
  assert.deepEqual([보.출처, 보.장.length], ['origin/master', 2]);
  assert.equal(실행(['점검', '--원격', '261202-PULSE-new-card'], 판폴더, 환경).status, 0);
  assert.equal(실행(['점검', '261202-PULSE-new-card'], 판폴더, 환경).status, 1, '이 사본에는 아직 없는 장');
  assert.equal(JSON.parse(실행(['숫자', '--원격', '--json'], 판폴더, 환경).stdout).장수, 2);

  // origin이 없는 저장소, 없는 자리: 이 사본의 판으로 읽고 첫 줄에 알린다(json이면 stderr와 안내 칸)
  const 외딴 = path.join(뿌리, '외딴');
  깃(뿌리, 'init', '-b', 'master', 외딴);
  for (const 자리 of [외딴, path.join(뿌리, '없는-자리')]) {
    const f = 실행(['다음', '--원격'], 판폴더, { SYNK_ORIGIN_BOARD_GIT: 자리 });
    assert.equal(f.status, 0, f.stderr);
    assert.match(f.stdout, /^원격을 못 읽어 이 사본의 판으로 봄\n\[다음\] 집을 장 1개\n1\. 261201-LAB-old-card/);
  }
  const fj = 실행(['보기', '--원격', '--json'], 판폴더, { SYNK_ORIGIN_BOARD_GIT: 외딴 });
  assert.equal(fj.status, 0);
  assert.deepEqual(JSON.parse(fj.stdout).안내, ['원격을 못 읽어 이 사본의 판으로 봄']);
  assert.match(fj.stderr, /원격을 못 읽어 이 사본의 판으로 봄/);

  // 쓰는 명령은 --원격을 받지 않는다
  for (const args of [
    ['새로', 'LAB', 'some-card', '--제목', '제목', '--원격'],
    ['상태', '261201-LAB-old-card', '만드는중', '--누가', '구현', '--원격'],
    ['적기', '261201-LAB-old-card', '--글', '메모', '--원격'],
  ]) {
    const w = 실행(args, 판폴더, 환경);
    assert.equal(w.status, 2, args.join(' '));
    assert.match(w.stderr, /--원격은 읽는 명령\(보기, 다음, 점검, 숫자\)에만 쓴다/);
  }
  assert.deepEqual(fs.readdirSync(판폴더).sort(), ['261201-LAB-old-card.md', 'README.md']);
});

test('놓음: 만드는중 · 검수중에만 받고, 마지막 줄이 놓음이면 다음이 시간을 따지지 않고 바로 이어받기로 낸다', (t) => {
  const 폴더 = 임시판(t);
  const 이른기록 = ['- 2026-12-02 08:00 기획: 기획됨 — 새로 만듦', '- 2026-12-02 10:45 구현 · 1회차: 만드는중'];
  // 10:45에 집고 12:44에 못 끝낸 채 손을 뗌
  장쓰기(폴더, '261202-LAB-let-go', { 상태: '만드는중', 차례: 2, 기록: 이른기록 });
  판.적기({ 폴더, id: '261202-LAB-let-go', 놓음: true, 글: '컷 3까지 했고 컷 4 지시문이 남음', 누가: '구현 · 1회차', 현재ms: 한국시각('2026-12-02T12:44:00') });
  assert.ok(읽기(폴더, '261202-LAB-let-go').endsWith('- 2026-12-02 12:44 구현 · 1회차: 놓음 — 컷 3까지 했고 컷 4 지시문이 남음\n'));
  // 같은 때 적음만 남긴 장은 문턱(3시간) 안이라 아직 안 나온다
  장쓰기(폴더, '261202-LAB-just-note', { 상태: '만드는중', 차례: 1, 기록: [...이른기록, '- 2026-12-02 12:44 구현 · 1회차: 적음 — 중간 메모'] });

  const 곧 = 판.다음({ 폴더, 수: 10, 현재ms: 한국시각('2026-12-02T12:50:00') });
  assert.deepEqual(곧.장.map((x) => [x.id, x.이어받기, x.끊긴상태, x.놓임]), [['261202-LAB-let-go', true, '만드는중', true]]);
  const 세시간뒤 = 판.다음({ 폴더, 수: 10, 현재ms: 한국시각('2026-12-02T15:45:00') });
  assert.deepEqual(세시간뒤.장.map((x) => [x.id, x.놓임]), [['261202-LAB-just-note', false], ['261202-LAB-let-go', true]], '조용한 장은 3시간이 지나야 나오고, 순서는 차례대로');

  // 총괄이 메모(적음)를 남겨도 놓임은 풀리지 않는다
  판.적기({ 폴더, id: '261202-LAB-let-go', 글: '총괄: 컷 4는 내일 다시 굽는다', 누가: '총괄', 현재ms: 한국시각('2026-12-02T12:52:00') });
  assert.deepEqual(판.다음({ 폴더, 수: 10, 현재ms: 한국시각('2026-12-02T12:53:00') }).장.map((x) => [x.id, x.놓임]), [['261202-LAB-let-go', true]]);
  // 다음 회차가 집어 이어받음을 남기면 더는 바로 나오지 않는다
  판.적기({ 폴더, id: '261202-LAB-let-go', 이어받음: true, 글: '이어받음: 컷 4 지시문부터', 누가: '구현 · 2회차', 현재ms: 한국시각('2026-12-02T12:55:00') });
  assert.deepEqual(판.다음({ 폴더, 수: 10, 현재ms: 한국시각('2026-12-02T13:00:00') }).장, []);

  // 검수중에도 받고, 그 밖의 상태와 버림에는 받지 않는다
  장쓰기(폴더, '261202-LAB-review-let-go', { 상태: '검수중' });
  assert.equal(판.적기({ 폴더, id: '261202-LAB-review-let-go', 놓음: true, 글: '카본 한도로 멈춤', 현재ms: 지금 }).종류, '놓음');
  for (const 상태 of ['설계중', '유호님께', '기획됨', '반영됨', '닫음', '보류', '버림']) {
    const id = `261202-LAB-no-let-go-${판.상태목록.indexOf(상태)}`;
    장쓰기(폴더, id, { 상태 });
    assert.equal(거절코드(() => 판.적기({ 폴더, id, 놓음: true, 글: '놓음' })), 3, 상태);
  }
  assert.equal(거절코드(() => 판.적기({ 폴더, id: '261202-LAB-let-go', 놓음: true, 지적: true, 글: '둘' })), 2);

  // CLI: 날짜와 상관없이 놓음 장만 있는 판으로 출력 꼴을 본다
  const 둘째 = 임시판(t);
  장쓰기(둘째, '261202-LAB-let-go', { 상태: '만드는중', 기록: 이른기록 });
  const 적 = 실행(['적기', '261202-LAB-let-go', '--놓음', '--글', '컷 4가 남음', '--누가', '구현 · 1회차'], 둘째);
  assert.equal(적.status, 0, 적.stderr);
  assert.equal(적.stdout.trim(), '261202-LAB-let-go(만드는중): 놓음 한 줄을 적었다');
  assert.match(실행(['다음'], 둘째).stdout, /^\[다음\] 집을 장 1개\n1\. 이어받기\(만드는중, 놓음, 마지막 기록 \d{4}-\d{2}-\d{2} \d{2}:\d{2}\) {2}261202-LAB-let-go/);
  assert.equal(실행(['적기', '261202-LAB-let-go', '--놓음', '--설계검토', '--글', 'x'], 둘째).status, 2);
});

test('크기 중간 · 큼은 설계 검토 기록이 있어야 만들기 시작하고, 다음은 그 기록이 없는 장을 뺀다', (t) => {
  const 폴더 = 임시판(t);
  const 새 = 판.새로({ 폴더, 부서: 'PULSE', slug: 'mid-feature', 제목: '중간 크기 기능', 크기: '중간', 현재ms: 지금 });
  assert.equal(새.크기, '중간');
  장쓰기(폴더, '261202-PULSE-mid-card', { 크기: '중간', 차례: 1 });
  장쓰기(폴더, '261202-PULSE-small-card', { 차례: 2 });

  const 전 = 판.다음({ 폴더, 수: 10, 현재ms: 지금 });
  assert.deepEqual(전.장.map((x) => x.id), ['261202-PULSE-small-card']);
  const 뺀 = 전.뺀것.find((x) => x.id === '261202-PULSE-mid-card');
  assert.deepEqual(뺀.까닭, ['설계 검토 기록이 없다']);
  assert.match(오류잡기(() => 판.상태옮기기({ 폴더, id: '261202-PULSE-mid-card', 새상태: '만드는중', 누가: '구현', 현재ms: 지금 })).message, /크기 중간인 장은 설계 검토 기록\(적기 --설계검토\)이 있어야/);

  const r = 설계검토적기(폴더, '261202-PULSE-mid-card', { 글: 'Fable: 데이터 칸 하나 줄이고 시험 계획 더함', 누가: 'Fable', 현재ms: 지금 });
  assert.equal(r.기록줄, `- 2026-12-02 12:00 Fable: 설계검토 — 설계 「${지문({ 크기: '중간', 차례: 1 })}」 글: Fable: 데이터 칸 하나 줄이고 시험 계획 더함`);
  const 진 = 판.점검({ 폴더, ids: ['261202-PULSE-mid-card'] }).장[0];
  assert.deepEqual([진.까닭, 진.경고], [[], []], '설계검토 줄은 상태 줄로도, 꼴이 다른 줄로도 보지 않는다');
  assert.deepEqual(판.다음({ 폴더, 수: 10, 현재ms: 지금 }).장.map((x) => x.id), ['261202-PULSE-mid-card', '261202-PULSE-small-card']);
  // 중간은 유호님을 기다리지 않는다
  assert.equal(판.상태옮기기({ 폴더, id: '261202-PULSE-mid-card', 새상태: '만드는중', 누가: '구현', 현재ms: 지금 }).새상태, '만드는중');

  // 설계검토는 설계중 · 유호님께 · 기획됨 · 보류에서만 받는다
  for (const 상태 of 판.상태목록) {
    const id = `261202-LAB-review-at-${판.상태목록.indexOf(상태)}`;
    장쓰기(폴더, id, { 상태 });
    const 부르기 = () => 설계검토적기(폴더, id, { 글: '설계 검토' });
    if (['설계중', '유호님께', '기획됨', '보류'].includes(상태)) assert.equal(부르기().종류, '설계검토', 상태);
    else assert.equal(거절코드(부르기), 3, 상태);
  }
  const c = 실행(['적기', '261202-LAB-review-at-3', '--설계검토', '--지문', 지문(), '--글', 'x'], 폴더);
  assert.equal(c.status, 3);
  assert.match(c.stderr, /^거절: --설계검토는 설계중, 유호님께, 기획됨, 보류인 장에만 적는다\(지금 만드는중\)/);
});

test('--검수묶음은 검수중에서 나갈 때만 받고 기록 줄에 남긴다', (t) => {
  const 폴더 = 임시판(t);
  장쓰기(폴더, '261202-LAB-bundle', { 상태: '만드는중' });
  assert.equal(거절코드(() => 판.상태옮기기({ 폴더, id: '261202-LAB-bundle', 새상태: '검수중', 누가: '구현', 검수묶음: 'lab-bundle-1' })), 3);
  판.상태옮기기({ 폴더, id: '261202-LAB-bundle', 새상태: '검수중', 누가: '구현', 현재ms: 지금 });
  const c = 실행(['상태', '261202-LAB-bundle', '반영됨', '--누가', '검수', '--검수', '첫 검수 통과', '--검수자', '카본 → Fable', '--검수묶음', 'lab-bundle-1'], 폴더);
  assert.equal(c.status, 0, c.stderr);
  assert.match(읽기(폴더, '261202-LAB-bundle'), / 검수: 반영됨 — 검수 「첫 검수 통과」 검수자 「카본 → Fable」 검수묶음 「lab-bundle-1」\n$/);
  const 장 = 판.장불러오기(path.join(폴더, '261202-LAB-bundle.md'));
  assert.equal(장.기록[장.기록.length - 1].덧말.검수묶음, 'lab-bundle-1');
});

test('잘못된 id와 틀린 쓰는 법은 끝 코드 2이고 장을 건드리지 않으며, 같은 id 새로 만들기는 3이다', (t) => {
  const 폴더 = 임시판(t);
  장쓰기(폴더, '261202-LAB-ok');
  const 원래 = 읽기(폴더, '261202-LAB-ok');
  for (const id of ['261202-lab-ok', '261302-LAB-ok', '261202-LAB-OK', '261202-LAB-ab', '261202-LAB--ok', '261202-LAB-ok-', '261202-HR-ok', '26120-LAB-ok', '261202-LAB-ok_x', `261202-LAB-${'a'.repeat(41)}`]) {
    assert.equal(판.id풀기(id), null, id);
    assert.equal(거절코드(() => 판.상태옮기기({ 폴더, id, 새상태: '만드는중', 누가: '구현' })), 2, id);
  }
  assert.deepEqual(판.id풀기('261202-전체-board-tool'), { 날: '2026-12-02', 부서: '전체', slug: 'board-tool' });
  assert.ok(판.id풀기(`261202-LAB-${'a'.repeat(40)}`));
  assert.ok(판.id풀기('261202-LAB-a1b'));

  const 경우 = [
    [[]],
    [['몰라']],
    [['보기', '--모름']],
    [['보기', '--상태', '끝남']],
    [['보기', '--부서', 'HR']],
    [['보기', '남는인자']],
    [['다음', '--수', '0']],
    [['다음', '--수']],
    [['숫자', '--일수', 'abc']],
    [['점검', 'bad-id']],
    [['새로', 'LAB']],
    [['새로', 'LAB', 'Bad_Slug', '--제목', '제목']],
    [['새로', 'HR', 'good-slug', '--제목', '제목']],
    [['새로', 'LAB', 'good-slug']],
    [['새로', 'LAB', 'good-slug', '--제목', '  ']],
    [['새로', 'LAB', 'good-slug', '--제목', '제목', '--크기', '거대']],
    [['새로', 'LAB', 'good-slug', '--제목', '제목', '--상태', '만드는중']],
    [['새로', 'LAB', 'good-slug', '--제목', '제목', '--차례', '0']],
    [['상태', '261202-LAB-ok', '만드는중']],
    [['상태', '261202-LAB-ok', '끝남', '--누가', '구현']],
    [['상태', '261202-LAB-nope', '만드는중', '--누가', '구현']],
    [['상태', 'bad-id', '만드는중', '--누가', '구현']],
    [['상태', '261202-LAB-ok', '만드는중', '--누가', '구현', '--검수', '대충 통과']],
    [['상태', '261202-LAB-ok', '만드는중', '--누가', '구현', '--유호님', '봤음']],
    [['상태', '261202-LAB-ok', '만드는중', '--누가', '구현', '--글', '두\n줄']],
    [['상태', '261202-LAB-ok', '--누가', '구현']],
  ];
  for (const [args] of 경우) {
    const c = 실행(args, 폴더);
    assert.equal(c.status, 2, `${args.join(' ')} → ${c.status}: ${c.stdout}${c.stderr}`);
    assert.ok(c.stderr.trim(), `${args.join(' ')}: 까닭이 없다`);
  }
  assert.equal(읽기(폴더, '261202-LAB-ok'), 원래);
  assert.deepEqual(fs.readdirSync(폴더), ['261202-LAB-ok.md']);

  // CLI 새로: 같은 id를 두 번 만들면 두 번째는 거절(3)
  const 첫 = 실행(['새로', 'LAB', 'good-slug', '--제목', '좋은 장', '--차례', '4', '--크기', '큼'], 폴더);
  assert.equal(첫.status, 0, 첫.stderr);
  const 새경로 = /: (.+\.md)$/.exec(첫.stdout.trim())[1];
  assert.match(path.basename(새경로), /^\d{6}-LAB-good-slug\.md$/);
  assert.match(fs.readFileSync(새경로, 'utf8'), /- 크기: 큼\n- 차례: 4\n/);
  const 둘 = 실행(['새로', 'LAB', 'good-slug', '--제목', '좋은 장'], 폴더);
  assert.equal(둘.status, 3);
  assert.match(둘.stderr, /^거절: 같은 id의 장이 이미 있다/);
});

test('CLI 한 바퀴: 새로 → 채우기 → 만드는중 → 검수중 → 반영됨 → 닫음, 보기와 점검이 따라온다', (t) => {
  const 폴더 = 임시판(t);
  const 새 = 실행(['새로', 'PULSE', 'reel-hook', '--제목', '첫 3초 고리 릴스'], 폴더);
  assert.equal(새.status, 0, 새.stderr);
  const 경로 = /: (.+\.md)$/.exec(새.stdout.trim())[1];
  const id = path.basename(경로, '.md');
  assert.equal(실행(['상태', id, '만드는중', '--누가', '구현'], 폴더).status, 3, '빈 장은 만들기 시작할 수 없다');

  // 기획이 채운다(머리와 기록은 그대로 두고 절만 채움)
  const 채움 = fs.readFileSync(경로, 'utf8')
    .replace('## 한 문장\n', '## 한 문장\n\n사장님이 첫 3초에 멈추는 릴스를 받는다.\n')
    .replace('## 근거\n', '## 근거\n\n- https://example.com/hook-study 첫 3초 이탈 자료\n')
    .replace('## 참고할 최고 사례\n', '## 참고할 최고 사례\n\n- https://example.com/award 칸 라이언즈 수상작\n')
    .replace('## 만들 것\n', '## 만들 것\n\n- 마린이 나오는 15초 릴스 한 편\n')
    .replace('## 완료 조건\n', '## 완료 조건\n\n- [ ] 첫 3초 안에 고리\n- [ ] 마감 검수 통과\n- [ ] 자막이 얼굴을 가리지 않음\n\n검수 행: 콘텐츠\n')
    .replace('## 재는 값\n', '## 재는 값\n\n- 3초 시청 유지율\n');
  fs.writeFileSync(경로, 채움);
  assert.equal(실행(['점검', id], 폴더).status, 0);

  for (const [args, 기대] of [
    [['상태', id, '만드는중', '--누가', '구현 · 1회차'], 0],
    [['상태', id, '검수중', '--누가', '구현 · 1회차', '--결과', 'docs/마케팅/x/최종.mp4'], 0],
    [['상태', id, '반영됨', '--누가', '구현 · 1회차'], 3],
    [['상태', id, '반영됨', '--누가', '검수 · 1회차', '--검수', '첫 검수 통과', '--글', '마감 검수 표 그대로'], 3],
    [['상태', id, '반영됨', '--누가', '검수 · 1회차', '--검수', '첫 검수 통과', '--검수자', 'Fable 마감작업', '--글', '마감 검수 표 그대로'], 0],
    [['적기', id, '--글', '유호님: 끝 자막 한 글자 고침, 그 자리에서 고쳤음', '--지적'], 0],
    [['상태', id, '닫음', '--누가', '총괄'], 0],
    [['상태', id, '만드는중', '--누가', '총괄', '--글', '다시'], 3],
  ]) {
    const c = 실행(args, 폴더);
    assert.equal(c.status, 기대, `${args.join(' ')}: ${c.stdout}${c.stderr}`);
  }
  const 끝글 = fs.readFileSync(경로, 'utf8');
  const 기록줄 = 끝글.split('## 기록\n\n')[1].trim().split('\n');
  assert.equal(기록줄.length, 6);
  assert.match(기록줄[0], /^- \d{4}-\d{2}-\d{2} \d{2}:\d{2} 기획: 기획됨 — 새로 만듦$/);
  assert.match(기록줄[2], / 구현 · 1회차: 검수중 — 결과 「docs\/마케팅\/x\/최종\.mp4」$/);
  assert.match(기록줄[3], / 검수 · 1회차: 반영됨 — 검수 「첫 검수 통과」 검수자 「Fable 마감작업」 글: 마감 검수 표 그대로$/);
  assert.match(기록줄[4], / 총괄: 지적 — 유호님: 끝 자막 한 글자 고침, 그 자리에서 고쳤음$/);
  assert.match(기록줄[5], / 총괄: 닫음$/);
  assert.match(끝글, /- 상태: 닫음\n[\s\S]*- 결과: docs\/마케팅\/x\/최종\.mp4\n- 검수: 첫 검수 통과\n/);

  assert.match(실행(['보기'], 폴더).stdout, /보일 장 없음/);
  const 전부 = JSON.parse(실행(['보기', '--상태', '전부', '--json'], 폴더).stdout);
  assert.deepEqual(전부.장.map((x) => [x.id, x.상태, x.검수]), [[id, '닫음', '첫 검수 통과']]);
  assert.equal(실행(['점검'], 폴더).status, 0);
});

// ── 12-02 GPT 설계 검수(origin-roles-20261202) 고침 ─────────────────────────

const 화면재는값 = ['- 방문 수', '- 들어올 길: LAB 숏폼 캡션의 주소', '- 핵심 행동: 세 문제를 끝내고 도장 받기'];

/** 가짜 확인이 이번 시험에서 불린 인자들(묶음 이름으로 거른다). */
function 불린확인(이름들) {
  if (!fs.existsSync(가짜확인기록)) return [];
  return fs.readFileSync(가짜확인기록, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((a) => 이름들.includes(a[1]));
}

test('되돌림은 설계중으로 간다: 옛 꼴(→ 기획됨)은 새 명령을 알려 거절하고, 다음은 기획이 기획됨으로 다시 올리기 전까지 집지 않는다', (t) => {
  const 폴더 = 임시판(t);
  const 옮겨 = (id, 새상태, 값 = {}) => 판.상태옮기기({ 폴더, id, 새상태, 누가: '시험', 현재ms: 지금, ...값 });
  const id = '261202-LAB-sent-back';
  장쓰기(폴더, id, { 상태: '검수중', 기록: ['- 2026-12-02 09:40 기획: 기획됨 — 새로 만듦', '- 2026-12-02 10:00 구현: 만드는중', '- 2026-12-02 11:00 구현: 검수중'] });
  const 전 = 읽기(폴더, id);
  const 옛 = 오류잡기(() => 옮겨(id, '기획됨', { 검수: '통과 못 함', 검수자: '카본', 글: '완료 조건이 틀림' }));
  assert.equal(옛.코드, 3);
  assert.match(옛.message, /^검수중 → 기획됨은 없어졌다\. 되돌릴 때는 설계중으로 보낸다: 상태 <id> 설계중 --검수 "통과 못 함" --검수자 "<누가>" --글 "<까닭>"/);
  assert.equal(읽기(폴더, id), 전, '거절된 옛 꼴은 장을 건드리지 않는다');
  // 검수중 → 설계중은 통과 못 함 · 검수자 · 글이 모두 있어야 한다
  assert.match(오류잡기(() => 옮겨(id, '설계중', { 검수자: '카본', 글: '완료 조건이 틀림' })).message, /--검수 "통과 못 함"이 필요하다/);
  assert.match(오류잡기(() => 옮겨(id, '설계중', { 검수: '통과 못 함', 검수자: '카본' })).message, /--글로 까닭을 적어야 한다/);
  assert.match(오류잡기(() => 옮겨(id, '설계중', { 검수: '통과 못 함', 글: '완료 조건이 틀림' })).message, /--검수자로 누가 봤는지/);
  옮겨(id, '설계중', { 검수: '통과 못 함', 검수자: '카본', 글: '완료 조건이 틀림' });
  assert.match(읽기(폴더, id), /- 상태: 설계중\n[\s\S]*- 검수: 통과 못 함\n[\s\S]*시험: 설계중 — 검수 「통과 못 함」 검수자 「카본」 글: 완료 조건이 틀림\n$/);
  // 되돌린 직후에는 다음에 나오지 않고, 바로 만드는중으로 가지도 못한다
  assert.deepEqual(판.다음({ 폴더, 수: 10, 현재ms: 지금 }).장, []);
  assert.equal(거절코드(() => 옮겨(id, '만드는중')), 3);
  // 기획이 고쳐 기획됨으로 올리면 다시 집힌다
  옮겨(id, '기획됨', { 글: '완료 조건을 고침' });
  assert.deepEqual(판.다음({ 폴더, 수: 10, 현재ms: 지금 }).장.map((x) => x.id), [id]);

  // 만드는중의 옛 꼴도 새 명령을 알린다(CLI도 같은 거절)
  장쓰기(폴더, '261202-LAB-build-back', { 상태: '만드는중' });
  assert.match(오류잡기(() => 옮겨('261202-LAB-build-back', '기획됨', { 글: '장이 틀림' })).message, /^만드는중 → 기획됨은 없어졌다\. 되돌릴 때는 설계중으로 보낸다: 상태 <id> 설계중 --글 "<까닭>"/);
  const c = 실행(['상태', '261202-LAB-build-back', '기획됨', '--누가', '구현', '--글', '장이 틀림'], 폴더);
  assert.equal(c.status, 3);
  assert.match(c.stderr, /^거절: 만드는중 → 기획됨은 없어졌다/);
  const 됨 = 실행(['상태', '261202-LAB-build-back', '설계중', '--누가', '구현', '--글', '장이 틀림'], 폴더);
  assert.equal(됨.status, 0, 됨.stderr);
  assert.equal(됨.stdout.trim(), '261202-LAB-build-back: 만드는중 → 설계중');

  // 숫자의 되돌림은 새 꼴(→ 설계중)과 옛 기록의 꼴(→ 기획됨)을 함께 센다
  장쓰기(폴더, '261201-LAB-old-back', { 만든날: '2026-12-01', 기록: ['- 2026-12-01 09:00 기획: 기획됨', '- 2026-12-01 10:00 구현: 만드는중', '- 2026-12-01 11:00 구현: 기획됨 — 옛 꼴 되돌림'] });
  assert.deepEqual(판.숫자({ 폴더, 현재ms: 지금 }).기획, {
    만든장: 3, 집힌장: 3, 결과난장: 3, 깨끗이간장: 0, 되돌린장: 3, 도는장: 0, 되돌림없이: { 분자: 0, 분모: 3, 비율: 0 },
  });
});

test('생략(한도 없음)은 검수 행이 백엔드 하나인 장만, 검수자와 검수묶음이 있을 때 받고, 숫자는 통과가 아니라 검수 생략으로 센다', (t) => {
  const 폴더 = 임시판(t);
  const 옮겨 = (id, 값 = {}) => 판.상태옮기기({ 폴더, id, 새상태: '반영됨', 누가: '구현', 현재ms: 지금, ...값 });
  const 생략 = '생략(한도 없음)';
  const 빠짐 = 'GPT 구독 몫과 API 몫 모두 한도라 GPT 검수 생략, Claude 검수는 받음';
  // 필수 GPT 검수가 한도로만 막히고 아무도 끝까지 읽지 않은 백엔드 묶음들
  // 묶음 이름에는 그 장의 slug(backend, backend-cli)가 들어 있다(다른 장의 묶음으로 반영하지 못하게)
  for (const 이름 of ['ok-backend-skip-1', 'backend-skip-made-up', 'ok-backend-cli-skip']) 가짜묶음(이름, '백엔드', { GPT: 한도답 });
  장쓰기(폴더, '261202-전체-backend', { 상태: '검수중', 검수행: '백엔드' });
  장쓰기(폴더, '261202-LAB-content', { 상태: '검수중' });
  장쓰기(폴더, '261202-LAB-both', { 상태: '검수중', 검수행: '고객 화면 + 백엔드', 재는값: 화면재는값 });
  장쓰기(폴더, '261202-전체-tool', { 상태: '검수중', 검수행: '내부 도구' });
  for (const id of ['261202-LAB-content', '261202-LAB-both']) {
    const e = 오류잡기(() => 옮겨(id, { 검수: 생략, 검수자: 빠짐, 검수묶음: 'ok-skip-1, ok-skip-2' }));
    assert.equal(e.코드, 3, id);
    assert.match(e.message, /「생략\(한도 없음\)」은 검수 행이 백엔드 하나인 장에만 쓴다/, id);
  }
  // 내부 도구 장은 통과 값이 「검수 없음(내부 도구)」뿐이라는 앞 규칙에 먼저 걸린다
  assert.match(오류잡기(() => 옮겨('261202-전체-tool', { 검수: 생략, 검수자: 빠짐 })).message, /검수 행이 내부 도구인 장의 통과 값은 「검수 없음\(내부 도구\)」뿐이다/);
  const 전 = 읽기(폴더, '261202-전체-backend');
  assert.match(오류잡기(() => 옮겨('261202-전체-backend', { 검수: 생략, 검수묶음: 'ok-backend-skip-1' })).message, /--검수자로 무엇이 왜 빠졌는지/);
  assert.match(오류잡기(() => 옮겨('261202-전체-backend', { 검수: 생략, 검수자: 빠짐 })).message, /--검수묶음으로 검수 묶음 이름을 적어야/);
  assert.match(오류잡기(() => 옮겨('261202-전체-backend', { 검수: 생략, 검수자: 빠짐, 검수묶음: 'backend-skip-made-up' })).message, /검수묶음 「backend-skip-made-up」이 검수 도구의 확인/);
  assert.equal(읽기(폴더, '261202-전체-backend'), 전);
  assert.equal(옮겨('261202-전체-backend', { 검수: 생략, 검수자: 빠짐, 검수묶음: 'ok-backend-skip-1' }).새상태, '반영됨');
  const 글 = 읽기(폴더, '261202-전체-backend');
  assert.match(글, /- 검수: 생략\(한도 없음\)\n/);
  assert.ok(글.endsWith(`구현: 반영됨 — 검수 「생략(한도 없음)」 검수자 「${빠짐}」 검수묶음 「ok-backend-skip-1」\n`), 글);
  assert.deepEqual(판.점검({ 폴더, ids: ['261202-전체-backend'] }).장[0].까닭, []);
  // 머리에 손으로 생략을 적은 다른 행의 장은 점검이 잡는다
  장쓰기(폴더, '261202-LAB-hand-skip', { 상태: '반영됨', 검수: 생략 });
  assert.deepEqual(판.점검({ 폴더, ids: ['261202-LAB-hand-skip'] }).장[0].까닭, ['「생략(한도 없음)」은 검수 행이 백엔드 하나인 장에만 쓴다']);

  // 숫자: 생략은 판정(첫 통과 · 고쳐서 통과 · 통과 못 함)에 넣지 않고 검수 생략으로 따로 센다
  const 숫 = 판.숫자({ 폴더, 현재ms: 지금 }).검수;
  assert.deepEqual([숫.판정, 숫.첫통과.비율, 숫.검수생략, 숫.검수묶음없는통과], [0, null, 1, 0]);

  // CLI: 예전에는 --검수 "생략(한도 없음)"이 쓰는 법 틀림(2)이었다
  장쓰기(폴더, '261202-전체-backend-cli', { 상태: '검수중', 검수행: '백엔드' });
  const c = 실행(['상태', '261202-전체-backend-cli', '반영됨', '--누가', '구현', '--검수', 생략, '--검수자', 'GPT 한도로 생략', '--검수묶음', 'ok-backend-cli-skip'], 폴더);
  assert.equal(c.status, 0, c.stderr);
  const 줄 = 실행(['숫자'], 폴더).stdout;
  assert.match(줄, /통과 못 함 0건, 검수 생략\(한도 없음\) 2건, 반영 뒤 다시 지적 0건/);
});

test('고객 화면 · 백엔드 장의 반영은 --검수묶음이 있어야 하고, 묶음마다 검수 도구의 확인이 종료 0일 때만 옮긴다(콘텐츠 · 내부 도구 행은 그대로)', (t) => {
  const 폴더 = 임시판(t);
  const 저장소 = 임시판(t);
  // 끝까지 읽힌 묶음들(확인을 지나는지는 가짜 확인이 이름의 ok-로 가른다)
  // 묶음 이름에는 그 장의 slug(screen, server, screen-cli)가 들어 있다
  for (const 이름 of ['made-up-screen-1', 'made-up-screen-2', 'ok-screen-1', 'made-up-screen-cli', 'ok-screen-cli']) 가짜묶음(이름, '화면');
  가짜묶음('ok-server-1', '백엔드');
  const 옮겨 = (id, 값 = {}) => 판.상태옮기기({ 폴더, id, 새상태: '반영됨', 누가: '검수', 현재ms: 지금, 저장소, 검수: '첫 검수 통과', 검수자: '카본 → Fable', ...값 });
  장쓰기(폴더, '261202-LAB-screen', { 상태: '검수중', 검수행: '고객 화면', 재는값: 화면재는값 });
  장쓰기(폴더, '261202-전체-server', { 상태: '검수중', 검수행: '백엔드' });
  const 전 = 읽기(폴더, '261202-LAB-screen');
  assert.match(오류잡기(() => 옮겨('261202-LAB-screen')).message, /^검수 행이 고객 화면인 장은 --검수묶음으로 검수 묶음 이름을 적어야 반영된다/);
  assert.match(오류잡기(() => 옮겨('261202-전체-server', { 검수묶음: ' , ' })).message, /--검수묶음에 묶음 이름이 없다/);
  // 지어낸 묶음 이름은 확인이 막고, 확인이 낸 까닭의 앞부분을 보인다(예전에는 그대로 반영되고 첫 통과로 셌다)
  const 지어냄 = 오류잡기(() => 옮겨('261202-LAB-screen', { 검수묶음: 'made-up-screen-1' }));
  assert.equal(지어냄.코드, 3);
  assert.equal(지어냄.message, '검수묶음 「made-up-screen-1」이 검수 도구의 확인(검수묶음.mjs 확인)을 지나지 못했다: made-up-screen-1: GPT 답 없음 / 둘째 사유');
  assert.equal(읽기(폴더, '261202-LAB-screen'), 전);
  // 적힌 묶음마다 확인한다. 하나라도 못 지나면 옮기지 않는다
  assert.match(오류잡기(() => 옮겨('261202-LAB-screen', { 검수묶음: 'ok-screen-1,made-up-screen-2' })).message, /검수묶음 「made-up-screen-2」이/);
  assert.equal(옮겨('261202-LAB-screen', { 검수묶음: 'ok-screen-1' }).새상태, '반영됨');
  assert.equal(옮겨('261202-전체-server', { 검수묶음: 'ok-server-1' }).새상태, '반영됨');
  // 확인은 「확인 <이름> --저장소 <이 저장소>」로 불린다
  assert.deepEqual(불린확인(['ok-screen-1', 'made-up-screen-1', 'ok-server-1']), [
    ['확인', 'made-up-screen-1', '--저장소', path.resolve(저장소)],
    ['확인', 'ok-screen-1', '--저장소', path.resolve(저장소)],
    ['확인', 'ok-screen-1', '--저장소', path.resolve(저장소)],
    ['확인', 'ok-server-1', '--저장소', path.resolve(저장소)],
  ]);

  // 콘텐츠 행은 묶음을 묻지 않고(영상 관문처럼 묶음을 쓰지 않는 검수), 적힌 이름도 확인하지 않는다. 내부 도구 행도 그대로다
  장쓰기(폴더, '261202-LAB-video', { 상태: '검수중' });
  assert.equal(옮겨('261202-LAB-video', { 검수묶음: undefined }).새상태, '반영됨');
  장쓰기(폴더, '261202-LAB-video-2', { 상태: '검수중' });
  assert.equal(옮겨('261202-LAB-video-2', { 검수묶음: 'video-not-checked' }).새상태, '반영됨');
  장쓰기(폴더, '261202-전체-tool', { 상태: '검수중', 검수행: '내부 도구' });
  assert.equal(옮겨('261202-전체-tool', { 검수: '검수 없음(내부 도구)', 검수자: undefined }).새상태, '반영됨');
  assert.deepEqual(불린확인(['video-not-checked']), []);

  // CLI도 같은 길로 막고, 거절 한 줄에 까닭을 보인다
  장쓰기(폴더, '261202-LAB-screen-cli', { 상태: '검수중', 검수행: '고객 화면', 재는값: 화면재는값 });
  const c = 실행(['상태', '261202-LAB-screen-cli', '반영됨', '--누가', '검수', '--검수', '첫 검수 통과', '--검수자', '카본 → Fable', '--검수묶음', 'made-up-screen-cli'], 폴더);
  assert.equal(c.status, 3);
  assert.match(c.stderr, /^거절: 검수묶음 「made-up-screen-cli」이 검수 도구의 확인\(검수묶음\.mjs 확인\)을 지나지 못했다: made-up-screen-cli: GPT 답 없음/);
  assert.equal(실행(['상태', '261202-LAB-screen-cli', '반영됨', '--누가', '검수', '--검수', '첫 검수 통과', '--검수자', '카본 → Fable', '--검수묶음', 'ok-screen-cli'], 폴더).status, 0);

  // 가짜 확인 스크립트는 시험 실행 안에서만 듣는다(밖에서는 늘 tools/검수묶음.mjs)
  const 본다 = (env) => spawnSync(process.execPath, ['-e', `process.stdout.write(require(${JSON.stringify(도구)}).검수확인스크립트())`], { encoding: 'utf8', env }).stdout;
  const 바깥환경 = { ...process.env, SYNK_ORIGIN_BOARD_REVIEW_CHECK: 가짜확인 };
  delete 바깥환경.NODE_TEST_CONTEXT;
  assert.equal(본다(바깥환경), path.join(path.dirname(도구), '검수묶음.mjs'));
  assert.equal(본다({ ...바깥환경, NODE_TEST_CONTEXT: 'child-v8' }), 가짜확인);
});

test('검수 행: 고객 화면 + 백엔드 한 줄을 받고(다른 묶음은 거절), 그 장은 묶음 이름이 둘 이상이고 모두 확인을 지나야 반영된다', (t) => {
  const 폴더 = 임시판(t);
  장쓰기(폴더, '261202-LAB-both', { 검수행: '고객 화면 + 백엔드', 재는값: 화면재는값 });
  장쓰기(폴더, '261202-LAB-both-flipped', { 검수행: '백엔드+고객 화면', 재는값: 화면재는값 });
  장쓰기(폴더, '261202-LAB-both-no-entry', { 검수행: '고객 화면 + 백엔드' });
  for (const [slug, 값] of [['tool-backend', '내부 도구 + 백엔드'], ['content-screen', '콘텐츠 + 고객 화면'], ['backend-twice', '백엔드 + 백엔드'], ['three-rows', '고객 화면 + 백엔드 + 콘텐츠']]) {
    장쓰기(폴더, `261202-LAB-${slug}`, { 검수행: 값, 재는값: 화면재는값 });
  }
  const 까닭 = Object.fromEntries(판.점검({ 폴더 }).장.map((x) => [x.id, x.까닭]));
  assert.deepEqual(까닭['261202-LAB-both'], []);
  assert.deepEqual(까닭['261202-LAB-both-flipped'], []);
  assert.deepEqual(까닭['261202-LAB-both-no-entry'], [
    '검수 행이 고객 화면인 장은 「재는 값」에 「- 들어올 길: …」 줄이 내용과 함께 있어야 한다',
    '검수 행이 고객 화면인 장은 「재는 값」에 「- 핵심 행동: …」 줄이 내용과 함께 있어야 한다',
  ], '고객 화면이 들었으면 들어올 길 · 핵심 행동을 요구하는 것은 같다');
  assert.deepEqual(까닭['261202-LAB-tool-backend'], ['검수 행을 둘 묶을 수 있는 것은 「고객 화면 + 백엔드」뿐이다: 내부 도구 + 백엔드']);
  for (const slug of ['content-screen', 'backend-twice', 'three-rows']) assert.match(까닭[`261202-LAB-${slug}`].join(''), /둘 묶을 수 있는 것은 「고객 화면 \+ 백엔드」뿐이다/, slug);
  assert.deepEqual(판.검수행풀기(판.장불러오기(path.join(폴더, '261202-LAB-both-flipped.md'))), { 값: '고객 화면 + 백엔드', 행들: ['고객 화면', '백엔드'], 까닭: null });

  가짜묶음('ok-both-review-screen', '화면');
  가짜묶음('made-up-both-review-server', '백엔드');
  가짜묶음('ok-both-review-server', '백엔드');
  장쓰기(폴더, '261202-LAB-both-review', { 상태: '검수중', 검수행: '고객 화면 + 백엔드', 재는값: 화면재는값 });
  const 옮겨 = (검수묶음) => 판.상태옮기기({ 폴더, id: '261202-LAB-both-review', 새상태: '반영됨', 누가: '검수', 검수: '고쳐서 통과(1회)', 검수자: '카본 → Fable', 검수묶음, 현재ms: 지금 });
  assert.match(오류잡기(() => 옮겨('ok-both-review-screen')).message, /^검수 행이 고객 화면 \+ 백엔드인 장은 --검수묶음에 묶음 이름이 둘 이상\(쉼표로\) 있어야 한다/);
  assert.match(오류잡기(() => 옮겨('ok-both-review-screen, made-up-both-review-server')).message, /검수묶음 「made-up-both-review-server」이/);
  assert.equal(옮겨('ok-both-review-screen,ok-both-review-server').새상태, '반영됨');
  assert.match(읽기(폴더, '261202-LAB-both-review'), / 검수자 「카본 → Fable」 검수묶음 「ok-both-review-screen, ok-both-review-server」\n$/);
});

test('같은 장을 두 쪽이 함께 고쳐도 잠금이 차례를 세워 어느 기록도 사라지지 않고, 잠금을 못 얻으면 종료 3이며 잠금 파일을 남기지 않는다', async (t) => {
  // 한 쪽이 쓰는 도중(임시 파일을 쓴 뒤, 이름을 바꾸기 전)에 다른 쪽이 적으려 하면 잠금을 못 얻고 3으로 알린다.
  // 예전에는 둘 다 성공했고, 먼저 이름을 바꾼 쪽의 메모가 사라졌다.
  const 폴더 = 임시판(t);
  const id = '261202-LAB-race';
  장쓰기(폴더, id, { 상태: '만드는중' });
  const 원래쓰기 = fs.writeFileSync;
  t.after(() => { fs.writeFileSync = 원래쓰기; });
  let 끼어든 = null;
  fs.writeFileSync = function 끼어들기(p, ...나머지) {
    const r = 원래쓰기.call(this, p, ...나머지);
    if (!끼어든 && String(p).endsWith('.tmp')) {
      fs.writeFileSync = 원래쓰기;
      try { 판.적기({ 폴더, id, 글: 'B의 메모', 누가: 'B', 현재ms: 지금, 잠금기다림ms: 200 }); 끼어든 = '성공함'; } catch (e) { 끼어든 = e; }
    }
    return r;
  };
  판.적기({ 폴더, id, 글: 'A의 메모', 누가: 'A', 현재ms: 지금 });
  fs.writeFileSync = 원래쓰기;
  assert.ok(끼어든 instanceof 판.판오류, String(끼어든));
  assert.equal(끼어든.코드, 3);
  assert.match(끼어든.message, /^다른 회차가 이 장을 고치는 중이라 0\.2초 기다렸지만 잠금을 얻지 못했다\(.*\.261202-LAB-race\.md\.lock, \d+초째 잡혀 있음, pid \d+ /);
  assert.ok(읽기(폴더, id).includes('A의 메모'));
  assert.deepEqual(fs.readdirSync(폴더).filter((f) => !f.endsWith('.md')), [], '잠금 파일과 임시 파일을 남기지 않는다');

  // 풀리지 않는 잠금(죽은 회차)이면 상태 · 적기 모두 3이고 장은 그대로다. 잠금 파일을 지우면 다시 된다
  const 잠금 = path.join(폴더, `.${id}.md.lock`);
  fs.writeFileSync(잠금, 'pid 1 시험이 잡음');
  const 전 = 읽기(폴더, id);
  const 막힘 = 오류잡기(() => 판.적기({ 폴더, id, 글: '메모', 현재ms: 지금, 잠금기다림ms: 100 }));
  assert.equal(막힘.코드, 3);
  assert.match(막힘.message, /pid 1 시험이 잡음\)\. 잠시 뒤 다시 실행한다\. 1분 넘게 남아 있으면 잡은 회차가 죽은 것이니 그 파일을 지우고 다시 한다$/);
  assert.equal(거절코드(() => 판.상태옮기기({ 폴더, id, 새상태: '검수중', 누가: '구현', 현재ms: 지금, 잠금기다림ms: 100 })), 3);
  assert.equal(읽기(폴더, id), 전);
  assert.ok(fs.existsSync(잠금), '남의 잠금은 지우지 않는다');
  fs.unlinkSync(잠금);
  assert.equal(판.적기({ 폴더, id, 글: '잠금이 풀린 뒤', 현재ms: 지금 }).종류, '적음');

  // 두 프로세스가 같은 장에 열 줄씩 함께 적어도 스무 줄이 다 남는다
  const 둘째 = 임시판(t);
  장쓰기(둘째, '261202-LAB-many', { 상태: '만드는중' });
  const 돌리기 = (이름) => new Promise((풀림) => {
    const 대본 = `const 판 = require(${JSON.stringify(도구)}); for (let i = 0; i < 10; i += 1) 판.적기({ 폴더: ${JSON.stringify(둘째)}, id: '261202-LAB-many', 글: '${이름} ' + i, 누가: '${이름}', 현재ms: ${지금} });`;
    const c = spawn(process.execPath, ['-e', 대본], { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
    let 오류 = '';
    c.stderr.on('data', (d) => { 오류 += d; });
    c.on('close', (code) => 풀림({ code, 오류 }));
  });
  for (const x of await Promise.all([돌리기('갑'), 돌리기('을')])) assert.equal(x.code, 0, x.오류);
  const 적은줄 = 읽기(둘째, '261202-LAB-many').split('\n').filter((l) => / (갑|을): 적음 — /.test(l));
  assert.equal(적은줄.length, 20, 적은줄.join('\n'));
  assert.deepEqual(fs.readdirSync(둘째).filter((f) => !f.endsWith('.md')), []);
});

test('설계 검토 줄은 검토한 설계 지문을 적고, 중간 · 큼 장은 그 지문이 지금 설계와 같을 때만 집히고 이어받힌다(지문 없는 옛 줄은 어느 쪽도 맞지 않는다)', (t) => {
  const 폴더 = 임시판(t);
  const id = '261202-PULSE-mid';
  const 경로 = 장쓰기(폴더, id, { 크기: '중간' });
  const 옮겨 = (새상태, 값 = {}) => 판.상태옮기기({ 폴더, id, 새상태, 누가: '기획', 현재ms: 지금, ...값 });
  const 첫 = 설계검토적기(폴더, id, { 글: 'Fable: 칸 하나 줄임', 누가: 'Fable', 현재ms: 지금 });
  const 처음지문 = 판.설계지문(판.장불러오기(경로));
  assert.match(처음지문, /^[0-9a-f]{12}$/);
  assert.equal(첫.기록줄, `- 2026-12-02 12:00 Fable: 설계검토 — 설계 「${처음지문}」 글: Fable: 칸 하나 줄임`);
  const 장 = 판.장불러오기(경로);
  assert.deepEqual([장.적은기록[0].덧말, 장.적은기록[0].글], [{ 설계: 처음지문 }, 'Fable: 칸 하나 줄임']);
  assert.equal(판.설계검토판정(장), null);
  assert.deepEqual(판.다음({ 폴더, 수: 10, 현재ms: 지금 }).장.map((x) => x.id), [id]);
  // 지문은 머리 · 기록 · 줄끝(CRLF) · 줄 끝 빈칸 · 절 앞뒤 빈 줄에 흔들리지 않는다
  const 흔든 = 읽기(폴더, id).replace('- 차례: 1', '- 차례: 9').replace('- 하루 한 장면 카드', '- 하루 한 장면 카드   ').replace('## 근거\n\n', '## 근거\n\n\n').replace(/\n/g, '\r\n');
  assert.equal(판.설계지문(판.장풀기(흔든, `${id}.md`)), 처음지문);

  // 설계중으로 되돌려 설계를 바꾸고 기획됨으로 올리면, 옛 검토로는 집히지 않는다(예전에는 다음과 만드는중이 모두 통과했다)
  옮겨('설계중');
  fs.writeFileSync(경로, 읽기(폴더, id).replace('- 하루 한 장면 카드\n', '- 하루 한 장면 카드와 새 결제 화면\n'));
  옮겨('기획됨');
  const 뺀 = 판.다음({ 폴더, 수: 10, 현재ms: 지금 }).뺀것.find((x) => x.id === id);
  assert.equal(뺀.까닭.length, 1);
  assert.match(뺀.까닭[0], /^설계가 검토 뒤에 바뀌었다\(검토한 설계 [0-9a-f]{12}, 지금 설계 [0-9a-f]{12}\)\. 바뀐 설계로 설계 검토를 다시 받아 적는다$/);
  const 막힘 = 오류잡기(() => 옮겨('만드는중'));
  assert.equal(막힘.코드, 3);
  assert.match(막힘.message, /^크기 중간인 장은 지금 설계를 본 설계 검토가 있어야 만들기 시작한다: 설계가 검토 뒤에 바뀌었다/);
  // 바뀐 설계로 다시 검토를 적으면 집힌다
  설계검토적기(폴더, id, { 글: 'Fable: 결제 화면 흐름 봄', 누가: 'Fable', 현재ms: 지금 });
  assert.deepEqual(판.다음({ 폴더, 수: 10, 현재ms: 지금 }).장.map((x) => x.id), [id]);
  assert.equal(옮겨('만드는중').새상태, '만드는중');

  // 지문 없는 옛 설계 검토 줄은 새로 집을 때 맞지 않는 것으로 본다(유호님이 보신 줄은 지금 설계를 본 것이어도)
  장쓰기(폴더, '261202-SHIFT-old-review', { 크기: '큼', 유호님: '보셨음: 12-02 좋다', 기록: [`- 2026-12-02 08:50 기획: 유호님께 — 유호님 「보일 것: 시안」 설계 「${지문()}」`, `- 2026-12-02 09:00 기획: 기획됨 — 유호님 「보셨음: 12-02 좋다」 설계 「${지문()}」 본설계 「${지문()}」`, '- 2026-12-02 09:30 Fable: 설계검토 — 옛 꼴 검토'] });
  // 이미 집은 옛 장(만드는중 줄에도 검토 줄에도 지문이 없다)은 이어받기를 막지 않고 알림 한 줄을 붙인다(넷째 판 앞 절반은 이 장을 뺐다)
  장쓰기(폴더, '261201-전체-old-build', { 크기: '중간', 상태: '만드는중', 기록: ['- 2026-12-01 09:00 기획: 기획됨', '- 2026-12-01 09:30 Fable: 설계검토 — 옛 꼴 검토', '- 2026-12-01 10:00 구현: 만드는중'] });
  const r = 판.다음({ 폴더, 수: 10, 현재ms: 지금 });
  assert.deepEqual(r.장.map((x) => [x.id, x.이어받기]), [['261201-전체-old-build', true]]);
  const 옛알림 = `집을 때의 설계 지문이 기록에 없는 장이다(이 판 전에 집은 장). 막지 않고 지나간다(검토한 설계 없음, 지금 설계 ${지문()})`;
  assert.deepEqual(r.장[0].알림, [옛알림]);
  assert.deepEqual(r.뺀것.find((x) => x.id === '261202-SHIFT-old-review').까닭, ['마지막 설계 검토 줄에 설계 지문이 없다(지문을 적기 전 줄이라 지금 설계를 본 것인지 모른다). 설계 검토를 다시 받아 적는다']);
  const c = 실행(['다음', '--수', '10'], 폴더);
  assert.equal(c.status, 0, c.stderr);
  assert.ok(c.stdout.includes(`261201-전체-old-build  전체, 중간, 차례 1  시험 장\n   알림: ${옛알림}\n`), c.stdout);
  assert.match(c.stdout, /\n {2}261202-SHIFT-old-review\(기획됨\): 마지막 설계 검토 줄에 설계 지문이 없다/);
  // 적기 --이어받음도 같은 답이다(받고, 같은 알림을 stderr에 찍는다)
  const 이 = 실행(['적기', '261201-전체-old-build', '--이어받음', '--글', '이어받음', '--누가', '구현 · 2회차'], 폴더);
  assert.equal(이.status, 0, 이.stderr);
  assert.equal(이.stderr.trim(), `알림: ${옛알림}`);
});

test('놓임은 이어받음이나 상태 옮김이 적힐 때까지 이어지고, 적기 --이어받음은 만드는중 · 검수중에만 받는다(같은 상태로 옮기는 명령은 여전히 거절)', (t) => {
  const 폴더 = 임시판(t);
  const id = '261202-LAB-review-let-go';
  장쓰기(폴더, id, { 상태: '검수중', 기록: ['- 2026-12-02 09:40 기획: 기획됨', '- 2026-12-02 10:00 구현: 만드는중', '- 2026-12-02 11:00 구현 · 1회차: 검수중'] });
  판.적기({ 폴더, id, 놓음: true, 글: 'GPT 한도로 검수 4단계에서 멈춤', 누가: '구현 · 1회차', 현재ms: 한국시각('2026-12-02T11:30:00') });
  판.적기({ 폴더, id, 글: '총괄: 내일 GPT 몫이 돌아온다', 현재ms: 한국시각('2026-12-02T11:40:00') });
  const 곧 = 판.다음({ 폴더, 수: 10, 현재ms: 한국시각('2026-12-02T11:45:00') });
  assert.deepEqual(곧.장.map((x) => [x.id, x.끊긴상태, x.놓임]), [[id, '검수중', true]], '메모 한 줄에 놓임이 풀리지 않는다');
  // 검수중을 잇는 회차는 상태 명령 없이 이어받음을 적는다(검수중 → 검수중은 지금처럼 거절)
  assert.equal(거절코드(() => 판.상태옮기기({ 폴더, id, 새상태: '검수중', 누가: '구현 · 2회차', 현재ms: 지금 })), 3);
  const 이어 = 판.적기({ 폴더, id, 이어받음: true, 글: '이어받음: 검수 4단계부터', 누가: '구현 · 2회차', 현재ms: 한국시각('2026-12-02T11:50:00') });
  assert.equal(이어.기록줄, '- 2026-12-02 11:50 구현 · 2회차: 이어받음 — 이어받음: 검수 4단계부터');
  assert.equal(판.놓여있나(판.장불러오기(path.join(폴더, `${id}.md`))), false);
  assert.deepEqual(판.다음({ 폴더, 수: 10, 현재ms: 한국시각('2026-12-02T12:00:00') }).장, []);
  // 이어받은 회차도 놓지 않고 죽으면 세 시간 뒤부터 다시 이어받힌다
  assert.deepEqual(판.다음({ 폴더, 수: 10, 현재ms: 한국시각('2026-12-02T14:51:00') }).장.map((x) => [x.id, x.놓임]), [[id, false]]);
  const 진 = 판.점검({ 폴더, ids: [id] }).장[0];
  assert.deepEqual([진.까닭, 진.경고], [[], []], '이어받음 줄은 상태 줄로도, 꼴이 다른 줄로도 보지 않는다');

  // 상태 옮김도 놓임을 푼다
  장쓰기(폴더, '261202-LAB-build-let-go', { 상태: '만드는중', 기록: ['- 2026-12-02 11:00 구현: 만드는중'] });
  판.적기({ 폴더, id: '261202-LAB-build-let-go', 놓음: true, 글: '컷 4가 남음', 현재ms: 한국시각('2026-12-02T11:10:00') });
  판.상태옮기기({ 폴더, id: '261202-LAB-build-let-go', 새상태: '검수중', 누가: '구현 · 2회차', 현재ms: 한국시각('2026-12-02T11:20:00') });
  assert.deepEqual(판.다음({ 폴더, 수: 10, 현재ms: 한국시각('2026-12-02T12:00:00') }).장, []);

  for (const 상태 of ['설계중', '유호님께', '기획됨', '반영됨', '닫음', '보류', '버림']) {
    const 다른 = `261202-LAB-no-take-${판.상태목록.indexOf(상태)}`;
    장쓰기(폴더, 다른, { 상태 });
    assert.equal(거절코드(() => 판.적기({ 폴더, id: 다른, 이어받음: true, 글: '이어받음' })), 3, 상태);
  }
  // 11:20에 구현 · 2회차가 검수중으로 옮긴 장은 그 회차가 주인이라, 12:00의 다른 회차는 이어받지 못한다
  const 막힘 = 실행(['적기', '261202-LAB-build-let-go', '--이어받음', '--글', '이어받음: 검수 묶음부터', '--누가', '구현 · 3회차'], 폴더);
  assert.equal(막힘.status, 3);
  assert.match(막힘.stderr, /^거절: 이 장은 지금 주인이 있다: 구현 · 2회차\(2026-12-02 11:20에 검수중으로 옮김\)/);
  // 주인이 놓으면 이어받는다
  판.적기({ 폴더, id: '261202-LAB-build-let-go', 놓음: true, 글: '한도로 멈춤', 누가: '구현 · 2회차', 현재ms: 한국시각('2026-12-02T11:30:00') });
  const c = 실행(['적기', '261202-LAB-build-let-go', '--이어받음', '--글', '이어받음: 검수 묶음부터', '--누가', '구현 · 3회차'], 폴더);
  assert.equal(c.status, 0, c.stderr);
  assert.equal(c.stdout.trim(), '261202-LAB-build-let-go(검수중): 이어받음 한 줄을 적었다');
  assert.equal(실행(['적기', '261202-LAB-build-let-go', '--이어받음', '--놓음', '--글', 'x'], 폴더).status, 2);
});

test('숫자의 기획 비율은 첫 구현 시도의 끝이 정해진 장만으로 내고, 아직 도는 장은 수만 따로 보인다', (t) => {
  const 폴더 = 임시판(t);
  장쓰기(폴더, '261202-LAB-wip', { 상태: '만드는중', 기록: ['- 2026-12-02 09:00 기획: 기획됨', '- 2026-12-02 10:00 구현: 만드는중'] });
  장쓰기(폴더, '261202-LAB-wip-review', { 상태: '만드는중', 기록: ['- 2026-12-02 08:00 기획: 기획됨', '- 2026-12-02 08:10 구현: 만드는중', '- 2026-12-02 09:00 구현: 검수중', '- 2026-12-02 10:00 검수: 만드는중 — 글: 자막 겹침'] });
  장쓰기(폴더, '261201-LAB-shipped', { 상태: '반영됨', 만든날: '2026-12-01', 검수: '첫 검수 통과', 기록: ['- 2026-12-01 09:00 기획: 기획됨', '- 2026-12-01 10:00 구현: 만드는중', '- 2026-12-01 11:00 구현: 검수중', '- 2026-12-01 12:00 검수: 반영됨 — 검수 「첫 검수 통과」 검수자 「카본」'] });
  // 첫 시도가 되돌려졌으면, 기획이 고친 둘째 시도가 반영돼도 되돌림이다
  장쓰기(폴더, '261130-LAB-second-try', { 상태: '반영됨', 만든날: '2026-11-30', 검수: '첫 검수 통과', 기록: [
    '- 2026-11-30 09:00 기획: 기획됨', '- 2026-11-30 10:00 구현: 만드는중', '- 2026-11-30 11:00 구현: 설계중 — 글: 장이 틀림',
    '- 2026-12-01 09:00 기획: 기획됨 — 글: 고침', '- 2026-12-01 10:00 구현: 만드는중', '- 2026-12-01 11:00 구현: 검수중', '- 2026-12-01 12:00 검수: 반영됨 — 검수 「첫 검수 통과」 검수자 「카본」',
  ] });
  // 결과 없이 버린 장은 비율에도 도는 장에도 넣지 않는다
  장쓰기(폴더, '261130-LAB-dropped', { 상태: '버림', 만든날: '2026-11-30', 기록: ['- 2026-11-30 09:00 기획: 기획됨', '- 2026-11-30 10:00 구현: 만드는중', '- 2026-11-30 11:00 구현: 보류 — 글: 다른 세션과 겹침', '- 2026-12-01 09:00 총괄: 버림'] });
  const r = 판.숫자({ 폴더, 현재ms: 지금 });
  assert.deepEqual(r.기획, { 만든장: 5, 집힌장: 5, 결과난장: 2, 깨끗이간장: 1, 되돌린장: 1, 도는장: 2, 되돌림없이: { 분자: 1, 분모: 2, 비율: 0.5 } });
  const c = 실행(['숫자'], 폴더);
  assert.equal(c.status, 0, c.stderr);
  assert.match(c.stdout, /기획: 이 기간에 만든 장 5개, 집힌 장 5개 가운데 결과가 난 장 2개의 되돌림 없이 간 비율 50%\(1\/2\), 아직 도는 장 2개\n/);
});

test('기록 줄의 사람 글은 「글: 」 뒤에 오고, 글 안의 검수 값 인용은 셈에 닿지 않는다(옛 줄은 그대로 읽힌다)', (t) => {
  const 폴더 = 임시판(t);
  const id = '261202-LAB-quote';
  장쓰기(폴더, id, { 상태: '검수중', 기록: ['- 2026-12-02 09:40 기획: 기획됨', '- 2026-12-02 10:00 구현: 만드는중', '- 2026-12-02 11:00 구현: 검수중'] });
  const r = 판.상태옮기기({ 폴더, id, 새상태: '설계중', 누가: '검수', 검수: '통과 못 함', 검수자: '카본', 글: '검수 「첫 검수 통과」였던 앞 판정을 뒤집는다', 현재ms: 지금 });
  assert.equal(r.기록줄, '- 2026-12-02 12:00 검수: 설계중 — 검수 「통과 못 함」 검수자 「카본」 글: 검수 「첫 검수 통과」였던 앞 판정을 뒤집는다');
  const 끝 = 판.장불러오기(path.join(폴더, `${id}.md`)).기록.at(-1);
  assert.deepEqual([끝.덧말, 끝.글], [{ 검수: '통과 못 함', 검수자: '카본' }, '검수 「첫 검수 통과」였던 앞 판정을 뒤집는다']);
  const 숫 = 판.숫자({ 폴더, 현재ms: 지금 }).검수;
  assert.deepEqual([숫.첫통과.분자, 숫.통과못함], [0, 1], '예전에는 첫 통과 1, 통과 못 함 0으로 셌다');
  // 값 없이 글만 있어도 글표 뒤에 둔다(글이 「결과 「…」」로 시작해도 값이 되지 않게)
  장쓰기(폴더, '261202-LAB-quote-2', { 상태: '만드는중' });
  const 둘 = 판.상태옮기기({ 폴더, id: '261202-LAB-quote-2', 새상태: '설계중', 누가: '구현', 글: '결과 「docs/x.html」은 버린다', 현재ms: 지금 });
  assert.equal(둘.기록줄, '- 2026-12-02 12:00 구현: 설계중 — 글: 결과 「docs/x.html」은 버린다');
  assert.deepEqual(판.기록덧말풀기('글: 결과 「docs/x.html」은 버린다'), { 값: {}, 글: '결과 「docs/x.html」은 버린다' });

  // 옛 줄(글표 없음)은 앞의 값을 같은 차례로 읽고, 차례가 어긋난 값부터는 글이다
  assert.deepEqual(판.기록덧말풀기('검수 「고쳐서 통과(2회)」 검수자 「Opus 대체(카본 한도 · Fable 92%)」 검수묶음 「b-1」 자막 겹침 고침'), {
    값: { 검수: '고쳐서 통과(2회)', 검수자: 'Opus 대체(카본 한도 · Fable 92%)', 검수묶음: 'b-1' }, 글: '자막 겹침 고침',
  });
  assert.deepEqual(판.기록덧말풀기('검수 「통과 못 함」 검수자 「카본」 검수 「첫 검수 통과」였던 판정'), { 값: { 검수: '통과 못 함', 검수자: '카본' }, 글: '검수 「첫 검수 통과」였던 판정' });
  assert.deepEqual(판.기록덧말풀기('유호님 「보셨음: 좋다」'), { 값: { 유호님: '보셨음: 좋다' }, 글: '' });
  assert.deepEqual(판.기록덧말풀기('자막 겹침'), { 값: {}, 글: '자막 겹침' });

  // 값에는 「 」를 쓰지 못한다(검수자 글로 검수 값을 흉내 내지 못하게)
  장쓰기(폴더, '261202-LAB-forge', { 상태: '검수중' });
  const 흉내 = 오류잡기(() => 판.상태옮기기({ 폴더, id: '261202-LAB-forge', 새상태: '설계중', 누가: '검수', 검수: '통과 못 함', 검수자: '카본」 검수 「첫 검수 통과', 글: 'x', 현재ms: 지금 }));
  assert.equal(흉내.코드, 2);
  assert.match(흉내.message, /^--검수자 값에는 「 」를 쓰지 않는다/);
  assert.equal(실행(['상태', '261202-LAB-forge', '설계중', '--누가', '검수', '--검수', '통과 못 함', '--검수자', '카본', '--결과', '「x」', '--글', 'x'], 폴더).status, 2);
});

test('다음 --원격은 원격을 새로 받지 못했는데 집을 장이 없으면 「집을 장 없음」 대신 종료 4로 끝난다(새로 받은 판이 비면 그대로 0)', { skip: !깃있음 && 'git 없음' }, (t) => {
  const 뿌리 = 임시판(t);
  const 원본 = path.join(뿌리, '원본.git');
  깃(뿌리, 'init', '--bare', '-b', 'master', 원본);
  const 사본 = path.join(뿌리, '사본');
  깃(뿌리, 'clone', 원본, 사본);
  const 판폴더 = path.join(사본, 'docs', '오리진', '판');
  fs.mkdirSync(판폴더, { recursive: true });
  fs.writeFileSync(path.join(판폴더, 'README.md'), '# 판\n');
  fs.writeFileSync(path.join(판폴더, '261202-LAB-draft-card.md'), 장글({ 상태: '설계중' }));
  깃(사본, 'add', '-A');
  깃(사본, 'commit', '-m', '설계중 장 하나');
  깃(사본, 'push', 'origin', 'master');
  const 환경 = { SYNK_ORIGIN_BOARD_GIT: 사본 };

  // 새로 받아 온 판이 비면 지금처럼 「집을 장 없음」, 종료 0
  const 됨 = 실행(['다음', '--원격'], 판폴더, 환경);
  assert.equal(됨.status, 0, 됨.stderr);
  assert.equal(됨.stdout, '집을 장 없음\n');

  // origin 주소를 없는 자리로 바꿔 받아 오기만 실패하게 한다(마지막으로 받은 origin/master는 읽힌다)
  깃(사본, 'remote', 'set-url', 'origin', path.join(뿌리, '없는-원본.git'));
  const 낡음 = 실행(['다음', '--원격'], 판폴더, 환경);
  assert.equal(낡음.status, 4, 낡음.stderr);
  assert.equal(낡음.stdout, '원격에서 새로 받아 오지 못해 마지막으로 받은 origin/master로 봄\n원격을 읽지 못했다 — 사본에서 다시 확인한다\n');
  const 제이슨 = 실행(['다음', '--원격', '--json'], 판폴더, 환경);
  assert.equal(제이슨.status, 4);
  const j = JSON.parse(제이슨.stdout);
  assert.deepEqual([j.출처, j.원격받음, j.장], ['origin/master', false, []]);
  assert.match(제이슨.stderr, /원격을 읽지 못했다 — 사본에서 다시 확인한다/);
  assert.equal(판.다음({ 폴더: 판폴더, 저장소: 사본, 원격: true, 현재ms: 지금 }).원격받음, false);
  assert.equal('원격받음' in 판.다음({ 폴더: 판폴더, 현재ms: 지금 }), false, '--원격이 아니면 칸이 없다');

  // 원격을 아예 못 읽어 이 사본의 판으로 돌아갔는데 비었어도 같다
  const 외딴 = path.join(뿌리, '외딴');
  깃(뿌리, 'init', '-b', 'master', 외딴);
  const 빈판 = 임시판(t);
  const 돌아감 = 실행(['다음', '--원격'], 빈판, { SYNK_ORIGIN_BOARD_GIT: 외딴 });
  assert.equal(돌아감.status, 4);
  assert.equal(돌아감.stdout, '원격을 못 읽어 이 사본의 판으로 봄\n원격을 읽지 못했다 — 사본에서 다시 확인한다\n');
  // --원격 없이 빈 판은 지금처럼 0
  assert.equal(실행(['다음'], 빈판).status, 0);
});

test('부서 전체인 장도 「참고할 최고 사례」가 한 줄은 있어야 한다(저장소 안의 사례도 받는다)', (t) => {
  const 폴더 = 임시판(t);
  장쓰기(폴더, '261202-전체-no-case', { 참고: [] });
  장쓰기(폴더, '261202-전체-comment-case', { 참고: ['<!-- 나중에 채움 -->', '- '] });
  장쓰기(폴더, '261202-전체-repo-case', { 참고: ['- tools/검수묶음.mjs의 장부 잠금'] });
  장쓰기(폴더, '261202-전체-draft-case', { 상태: '설계중', 참고: [] });
  const 까닭 = Object.fromEntries(판.점검({ 폴더 }).장.map((x) => [x.id, x.까닭]));
  const 빈 = ['「참고할 최고 사례」가 비었다(부서 전체인 장은 저장소 안의 사례도 받지만 한 줄은 있어야 한다)'];
  assert.deepEqual(까닭['261202-전체-no-case'], 빈);
  assert.deepEqual(까닭['261202-전체-comment-case'], 빈);
  assert.deepEqual(까닭['261202-전체-repo-case'], []);
  assert.deepEqual(까닭['261202-전체-draft-case'], [], '설계중은 지금처럼 머리와 절 이름만 본다');
  assert.deepEqual(판.다음({ 폴더, 수: 10, 현재ms: 지금 }).장.map((x) => x.id), ['261202-전체-repo-case']);
  assert.equal(거절코드(() => 판.상태옮기기({ 폴더, id: '261202-전체-no-case', 새상태: '만드는중', 누가: '구현', 현재ms: 지금 })), 3);
});

// ── 12-02 GPT 설계 검수 둘째 사슬(origin-roles-20261202-b) 고침 ──────────────

test('반영은 검수 행을 읽을 수 있어야 한다: 줄이 없거나 둘이거나 값이 틀리면 점검과 같은 까닭으로 거절하고, 되돌림은 막지 않는다', (t) => {
  const 폴더 = 임시판(t);
  가짜묶음('ok-rows-screen', '화면');
  const 반영 = (id, 값 = {}) => 판.상태옮기기({ 폴더, id, 새상태: '반영됨', 누가: '검수', 검수: '첫 검수 통과', 검수자: '카본 → Fable', 검수묶음: 'ok-rows-screen', 현재ms: 지금, ...값 });
  // 검수중에 완료 조건에 검수 행을 한 줄 더 넣은 고객 화면 장(예전에는 확인을 한 번도 부르지 않고 반영됐다)
  장쓰기(폴더, '261202-LAB-two-rows', { 상태: '검수중', 완료: ['- [ ] 하나', '- [ ] 둘', '- [ ] 셋', '검수 행: 고객 화면'], 검수행: '고객 화면', 재는값: 화면재는값 });
  장쓰기(폴더, '261202-LAB-no-row', { 상태: '검수중', 검수행: null });
  장쓰기(폴더, '261202-LAB-bad-row', { 상태: '검수중', 검수행: '대충' });
  fs.writeFileSync(path.join(폴더, '261202-LAB-no-section.md'), 장글({ 상태: '검수중' }).replace('## 완료 조건\n', '## 완료조건\n'));
  장쓰기(폴더, '261202-LAB-tool-two', { 상태: '검수중', 완료: ['- [ ] 하나', '- [ ] 둘', '- [ ] 셋', '검수 행: 콘텐츠'], 검수행: '내부 도구' });
  const 전불린 = 불린확인(['ok-rows-screen']).length;
  const 까닭 = Object.fromEntries(판.점검({ 폴더 }).장.map((x) => [x.id, x.까닭]));
  for (const id of ['261202-LAB-two-rows', '261202-LAB-no-row', '261202-LAB-bad-row', '261202-LAB-no-section']) {
    const 전 = 읽기(폴더, id);
    const e = 오류잡기(() => 반영(id));
    assert.equal(e.코드, 3, id);
    assert.match(e.message, /^검수 행을 읽지 못해 반영할 수 없다: /, id);
    assert.ok(까닭[id].some((x) => e.message.endsWith(x)), `${id}: 점검과 같은 까닭이어야 한다 — ${e.message} / ${까닭[id].join(' | ')}`);
    assert.equal(읽기(폴더, id), 전, id);
  }
  assert.equal(오류잡기(() => 반영('261202-LAB-two-rows')).message, '검수 행을 읽지 못해 반영할 수 없다: 「완료 조건」의 검수 행 줄이 2개다(한 줄만. 화면과 서버를 함께 바꾸는 장은 「검수 행: 고객 화면 + 백엔드」)');
  assert.equal(오류잡기(() => 반영('261202-LAB-no-section')).message, '검수 행을 읽지 못해 반영할 수 없다: 절 「## 완료 조건」이 없다');
  // 검수를 받지 않는 값으로도 지나가지 못한다
  assert.match(오류잡기(() => 반영('261202-LAB-tool-two', { 검수: '검수 없음(내부 도구)', 검수자: undefined, 검수묶음: undefined })).message, /^검수 행을 읽지 못해 반영할 수 없다: 「완료 조건」의 검수 행 줄이 2개다/);
  assert.equal(불린확인(['ok-rows-screen']).length, 전불린, '검수 행이 틀린 장에는 확인도 부르지 않는다');
  // 되돌림은 막지 않는다
  assert.equal(판.상태옮기기({ 폴더, id: '261202-LAB-two-rows', 새상태: '설계중', 누가: '검수', 검수: '통과 못 함', 검수자: '카본', 글: '검수 행을 고친다', 현재ms: 지금 }).새상태, '설계중');
  const c = 실행(['상태', '261202-LAB-no-row', '반영됨', '--누가', '검수', '--검수', '첫 검수 통과', '--검수자', '카본', '--검수묶음', 'ok-rows-screen'], 폴더);
  assert.equal(c.status, 3);
  assert.match(c.stderr, /^거절: 검수 행을 읽지 못해 반영할 수 없다: 「완료 조건」에 「검수 행: 고객 화면\|백엔드\|콘텐츠\|내부 도구」 줄이 없다/);
});

test('반영할 때 묶음 폴더를 읽어 종류를 검수 행과 맞춰 보고, 같은 이름 두 번과 종류를 못 읽는 묶음은 확인 전에 거절한다', (t) => {
  const 폴더 = 임시판(t);
  // 묶음 이름에는 그 장의 slug(both, server)가 들어 있다
  가짜묶음('ok-both-kind-screen', '화면');
  가짜묶음('ok-both-kind-screen-2', '화면');
  가짜묶음('ok-both-kind-backend', '백엔드');
  가짜묶음('ok-server-kind-screen', '화면');
  가짜묶음('ok-server-kind-backend', '백엔드');
  const 이상한종류 = 가짜묶음('ok-server-kind-doc', '문서');
  const 깨진 = 가짜묶음('ok-server-kind-broken', '백엔드');
  fs.writeFileSync(path.join(깨진, '묶음.json'), '{ 깨진 JSON');
  const 반영 = (id, 검수묶음) => 판.상태옮기기({ 폴더, id, 새상태: '반영됨', 누가: '검수', 검수: '첫 검수 통과', 검수자: '카본 → Fable', 검수묶음, 현재ms: 지금 });
  장쓰기(폴더, '261202-LAB-both', { 상태: '검수중', 검수행: '고객 화면 + 백엔드', 재는값: 화면재는값 });
  장쓰기(폴더, '261202-전체-server', { 상태: '검수중', 검수행: '백엔드' });
  const 이름들 = ['ok-both-kind-screen', 'ok-both-kind-screen-2', 'ok-both-kind-backend', 'ok-server-kind-screen', 'ok-server-kind-backend'];
  const 전불린 = 불린확인(이름들).length;

  // 같은 화면 묶음을 두 번 줘서 화면 + 백엔드 장을 넘기던 길
  assert.equal(오류잡기(() => 반영('261202-LAB-both', 'ok-both-kind-screen, ok-both-kind-screen')).message, '--검수묶음에 같은 묶음이 두 번 있다: ok-both-kind-screen');
  // 화면 묶음 둘로는 백엔드 행이 비고, 백엔드 장에 화면 묶음만 주면 백엔드 행이 빈다
  assert.equal(오류잡기(() => 반영('261202-LAB-both', 'ok-both-kind-screen, ok-both-kind-screen-2')).message, '검수 행 「백엔드」를 채울 백엔드 묶음이 없다(적힌 묶음: ok-both-kind-screen 화면, ok-both-kind-screen-2 화면)');
  assert.equal(오류잡기(() => 반영('261202-전체-server', 'ok-server-kind-screen')).message, '검수 행 「백엔드」를 채울 백엔드 묶음이 없다(적힌 묶음: ok-server-kind-screen 화면)');
  // 종류를 읽지 못하는 묶음(폴더 없음, 깨진 목록, 화면 · 백엔드가 아닌 종류)
  assert.match(오류잡기(() => 반영('261202-전체-server', 'ok-server-kind-missing')).message, /^검수묶음 「ok-server-kind-missing」을 읽지 못해 반영할 수 없다: 묶음 목록\(.*ok-server-kind-missing.묶음\.json\)을 읽지 못했다$/);
  assert.match(오류잡기(() => 반영('261202-전체-server', 'ok-server-kind-broken')).message, /^검수묶음 「ok-server-kind-broken」을 읽지 못해 반영할 수 없다: 묶음 목록\(/);
  assert.equal(오류잡기(() => 반영('261202-전체-server', 'ok-server-kind-doc')).message, '검수묶음 「ok-server-kind-doc」을 읽지 못해 반영할 수 없다: 묶음 목록의 종류가 화면이나 백엔드가 아니다(문서)');
  assert.equal(불린확인(이름들).length, 전불린, '종류가 안 맞으면 확인을 부르기 전에 멈춘다');
  assert.ok(fs.existsSync(이상한종류));

  // 맞는 종류가 다 있으면 옮긴다(남는 종류의 묶음이 더 있어도 된다)
  assert.equal(반영('261202-LAB-both', 'ok-both-kind-backend, ok-both-kind-screen').새상태, '반영됨');
  assert.equal(반영('261202-전체-server', 'ok-server-kind-screen, ok-server-kind-backend').새상태, '반영됨');
  // 묶음 이름이 경로 꼴이면 그 폴더를 그대로 읽는다(검수묶음.mjs와 같은 자리)
  assert.equal(판.검수폴더(path.join(가짜검수뿌리, 'ok-server-kind-backend')), path.join(가짜검수뿌리, 'ok-server-kind-backend'));
  assert.equal(판.검수폴더('ok-server-kind-backend'), path.join(가짜검수뿌리, 'ok-server-kind-backend'));
});

test('통과 값은 묶음마다 끝까지 읽은 검수자가 있을 때만, 생략(한도 없음)은 아무도 끝까지 읽지 않고 한도 생략 증거가 있을 때만 받는다', (t) => {
  const 폴더 = 임시판(t);
  const 생략 = '생략(한도 없음)';
  const 반영 = (id, 검수묶음, 검수) => 판.상태옮기기({ 폴더, id, 새상태: '반영됨', 누가: '검수', 검수, 검수자: '본 그대로', 검수묶음, 현재ms: 지금 });
  const 백엔드장 = (slug) => { const id = `261202-전체-${slug}`; 장쓰기(폴더, id, { 상태: '검수중', 검수행: '백엔드' }); return id; };
  가짜묶음('ok-skip-only', '백엔드', { GPT: 한도답 });
  가짜묶음('ok-read-gpt', '백엔드', { GPT: 읽은답 });
  가짜묶음('ok-half', '백엔드', { GPT: { A: 읽은답, B: 한도답 } }, { 조각들: ['A', 'B'] });
  가짜묶음('ok-claude-read', '백엔드', { GPT: 한도답, Claude: 읽은답 });
  가짜묶음('ok-fable-final', '백엔드', { GPT: 한도답 }, { 지적표: { 지적: [], 페이블: { 원문: '{"findings":[]}' } } });
  가짜묶음('ok-partly', '백엔드', { GPT: { 상태: '덜 읽음', 차단증거: null, 원문: '' } });
  가짜묶음('ok-one-account', '백엔드', { GPT: { 상태: '막힘', 차단증거: { 종류: '한도', 원문: 'codex: usage limit reached for this account' }, 원문: '' } });

  // 한도로만 막혀 아무도 안 읽은 묶음: 첫 통과는 거절하고 생략으로 적게 한다(예전에는 첫 통과로 저장됐다)
  const a = 백엔드장('skip-only');
  assert.equal(오류잡기(() => 반영(a, 'ok-skip-only', '첫 검수 통과')).message, '검수묶음 「ok-skip-only」은 끝까지 읽은 검수자가 없다(필수 검수가 한도로 생략됐다). 검수 행이 백엔드 하나인 장이면 --검수 "생략(한도 없음)"으로 적고, 아니면 검수를 다시 받는다');
  assert.equal(거절코드(() => 반영(a, 'ok-skip-only', '고쳐서 통과(1회)')), 3);
  assert.equal(반영(a, 'ok-skip-only', 생략).새상태, '반영됨');
  // 끝까지 읽힌 묶음에 생략을 주는 것도 거절한다
  const b = 백엔드장('read-gpt');
  assert.equal(오류잡기(() => 반영(b, 'ok-read-gpt', 생략)).message, '검수묶음 「ok-read-gpt」은 끝까지 읽은 검수자가 있다(GPT). 「생략(한도 없음)」 말고 본 대로 「첫 검수 통과」나 「고쳐서 통과(N회)」로 적는다');
  assert.equal(반영(b, 'ok-read-gpt', '첫 검수 통과').새상태, '반영됨');
  // 조각 하나만 읽고 나머지가 한도로 막혔으면 끝까지 읽은 것이 아니다
  const c = 백엔드장('half');
  assert.equal(거절코드(() => 반영(c, 'ok-half', '첫 검수 통과')), 3);
  assert.equal(반영(c, 'ok-half', 생략).새상태, '반영됨');
  // GPT가 한도여도 다른 검수자(Claude, Fable 최종)가 끝까지 읽었으면 읽힌 묶음이다
  const d = 백엔드장('claude-read');
  assert.match(오류잡기(() => 반영(d, 'ok-claude-read', 생략)).message, /「ok-claude-read」은 끝까지 읽은 검수자가 있다\(Claude\)/);
  assert.equal(반영(d, 'ok-claude-read', '고쳐서 통과(1회)').새상태, '반영됨');
  const e = 백엔드장('fable-final');
  assert.match(오류잡기(() => 반영(e, 'ok-fable-final', 생략)).message, /「ok-fable-final」은 끝까지 읽은 검수자가 있다\(Fable\)/);
  assert.equal(반영(e, 'ok-fable-final', '첫 검수 통과').새상태, '반영됨');
  // 덜 읽은 답이나 한 계정만 본 한도 글은 읽은 것도 생략 증거도 아니다
  for (const 이름 of ['ok-partly', 'ok-one-account']) {
    const id = 백엔드장(이름.slice(3));
    assert.match(오류잡기(() => 반영(id, 이름, '첫 검수 통과')).message, new RegExp(`「${이름}」은 끝까지 읽은 검수자가 없다\\. `), 이름);
    assert.equal(오류잡기(() => 반영(id, 이름, 생략)).message, `검수묶음 「${이름}」에는 한도로 생략된 증거가 없다. 「생략(한도 없음)」은 필수 검수가 한도로 빠졌을 때만 쓴다`, 이름);
  }
  // 화면 + 백엔드 장의 백엔드 묶음이 한도로 생략됐으면 통과로도 생략으로도 적지 못한다(생략은 백엔드 하나인 장만)
  가짜묶음('ok-both-skip-screen-read', '화면');
  가짜묶음('ok-both-skip-backend', '백엔드', { GPT: 한도답 });
  장쓰기(폴더, '261202-LAB-both-skip', { 상태: '검수중', 검수행: '고객 화면 + 백엔드', 재는값: 화면재는값 });
  assert.match(오류잡기(() => 반영('261202-LAB-both-skip', 'ok-both-skip-screen-read, ok-both-skip-backend', '첫 검수 통과')).message, /「ok-both-skip-backend」은 끝까지 읽은 검수자가 없다/);
  assert.match(오류잡기(() => 반영('261202-LAB-both-skip', 'ok-both-skip-screen-read, ok-both-skip-backend', 생략)).message, /백엔드 하나인 장에만 쓴다/);
  // 읽은 결과를 그대로 돌려준다
  assert.deepEqual(판.검수묶음읽기('ok-claude-read'), { 이름: 'ok-claude-read', 폴더: path.join(가짜검수뿌리, 'ok-claude-read'), 종류: '백엔드', 읽은: ['Claude'], 생략: true, 까닭: null });
});

test('이어받음은 놓였거나 끊긴 장만 받고, 이미 주인이 있으면 그 주인과 때를 보이며 거절한다(두 회차가 함께 쥐지 않게)', (t) => {
  const 폴더 = 임시판(t);
  const id = '261202-LAB-take';
  장쓰기(폴더, id, { 상태: '만드는중', 기록: ['- 2026-12-02 09:40 기획: 기획됨', '- 2026-12-02 10:00 구현 · 1회차: 만드는중'] });
  const 이어 = (누가, 시각) => 판.적기({ 폴더, id, 이어받음: true, 글: `이어받음: ${누가}`, 누가, 현재ms: 한국시각(`2026-12-02T${시각}:00`) });
  // 살아 있는 장(만드는중으로 옮긴 지 한 시간)은 이어받지 못한다
  const 살아 = 오류잡기(() => 이어('구현 · 2회차', '11:00'));
  assert.equal(살아.코드, 3);
  assert.equal(살아.message, '이 장은 지금 주인이 있다: 구현 · 1회차(2026-12-02 10:00에 만드는중으로 옮김), 마지막 기록 2026-12-02 10:00. 놓였거나 마지막 기록이 3시간 넘게 지난 장만 이어받는다');
  // 놓으면 첫 회차가 이어받고, 그 직후 둘째 회차는 거절된다(예전에는 둘 다 성공했다)
  판.적기({ 폴더, id, 놓음: true, 글: '컷 4가 남음', 누가: '구현 · 1회차', 현재ms: 한국시각('2026-12-02T11:30:00') });
  assert.equal(이어('구현 · 2회차', '11:40').종류, '이어받음');
  const 둘째 = 오류잡기(() => 이어('구현 · 3회차', '11:42'));
  assert.equal(둘째.message, '이 장은 지금 주인이 있다: 구현 · 2회차(2026-12-02 11:40에 이어받음), 마지막 기록 2026-12-02 11:40. 놓였거나 마지막 기록이 3시간 넘게 지난 장만 이어받는다');
  // 주인이 적음으로 살아 있음을 알리면 그 메모부터 세 시간을 다시 센다(주인은 그대로 보인다)
  판.적기({ 폴더, id, 글: '아직 굽는 중', 누가: '구현 · 2회차', 현재ms: 한국시각('2026-12-02T13:00:00') });
  assert.match(오류잡기(() => 이어('구현 · 3회차', '15:30')).message, /^이 장은 지금 주인이 있다: 구현 · 2회차\(2026-12-02 11:40에 이어받음\), 마지막 기록 2026-12-02 13:00\./);
  // 마지막 기록에서 세 시간이 넘게 지나면(끊긴 장) 이어받는다
  assert.equal(이어('구현 · 3회차', '16:01').종류, '이어받음');
  const 기록 = 읽기(폴더, id).split('\n').filter((l) => / 이어받음 — /.test(l));
  assert.deepEqual(기록.map((l) => / (구현 · \d회차): 이어받음/.exec(l)[1]), ['구현 · 2회차', '구현 · 3회차']);
  // CLI도 같은 길로 거절한다
  const c = 실행(['적기', id, '--이어받음', '--글', '이어받음', '--누가', '구현 · 4회차'], 폴더);
  assert.equal(c.status, 3);
  assert.match(c.stderr, /^거절: 이 장은 지금 주인이 있다: 구현 · 3회차\(2026-12-02 16:01에 이어받음\)/);
});

test('크기 큼인 장을 설계중으로 되돌려도 머리의 「보셨음:」은 그대로 두고, 설계를 고치지 않았으면 다시 여쭙지 않으며, 고쳤으면 유호님께를 다시 거쳐야 집힌다', (t) => {
  const 폴더 = 임시판(t);
  const id = '261202-PULSE-big-back';
  const 경로 = 장쓰기(폴더, id, { 크기: '큼', 상태: '설계중', 기록: ['- 2026-12-02 09:00 기획: 설계중 — 새로 만듦'] });
  const 옮겨 = (새상태, 값 = {}) => 판.상태옮기기({ 폴더, id, 새상태, 누가: '구현', 현재ms: 지금, ...값 });
  // 설계 검토를 받고 유호님께 올려 보신 설계: 「보셨음」 줄의 지문이 보신 설계다. 설계중 → 기획됨에 바로 적는 길은 없다(먼저 올린다)
  설계검토적기(폴더, id, { 글: 'Fable: 가입 흐름 봄', 누가: 'Fable', 현재ms: 지금 });
  const 보신지문 = 지문();
  assert.match(오류잡기(() => 옮겨('기획됨', { 유호님: '보셨음: 12-01 가입 설계 좋다' })).message, /^크기 큼인 장의 「보셨음:」은 유호님께 올린 설계에만 적는다/);
  옮겨('유호님께', { 유호님: '보일 것: 가입 설계' });
  assert.ok(옮겨('기획됨', { 유호님: '보셨음: 12-01 가입 설계 좋다', 본설계: 보신지문 }).기록줄.endsWith(`기획됨 — 유호님 「보셨음: 12-01 가입 설계 좋다」 설계 「${보신지문}」 본설계 「${보신지문}」`));
  옮겨('만드는중');
  // 되돌리며 보셨음을 새로 적지는 못한다
  assert.match(오류잡기(() => 옮겨('설계중', { 글: '결제를 더한다', 유호님: '보셨음: 12-02 결제도 좋다' })).message, /^크기 큼인 장을 설계중으로 되돌릴 때는 --유호님에 「보셨음:」을 적지 않는다/);
  // 되돌려도 머리의 유호님 칸은 건드리지 않는다(예전에는 「다시 보여 드릴 것(…)」으로 바꿨다)
  const r = 옮겨('설계중', { 글: '결제를 더할지 본다' });
  assert.equal(r.기록줄, '- 2026-12-02 12:00 구현: 설계중 — 글: 결제를 더할지 본다');
  assert.match(읽기(폴더, id), /\n- 유호님: 보셨음: 12-01 가입 설계 좋다\n/);
  // 설계를 고치지 않고 기획됨으로 올리면 보신 설계 그대로라 다시 여쭙지 않고 집힌다
  옮겨('기획됨', { 글: '그대로 간다' });
  assert.deepEqual(판.다음({ 폴더, 수: 10, 현재ms: 지금 }).장.map((x) => x.id), [id]);
  // 고쳐서 설계 검토를 다시 받고 기획됨으로 올리면, 보신 설계가 아니라 집히지 않는다
  옮겨('설계중', { 글: '결제를 더한다' });
  fs.writeFileSync(경로, 읽기(폴더, id).replace('- 하루 한 장면 카드\n', '- 하루 한 장면 카드와 결제\n'));
  const 바뀐지문 = 판.설계지문(판.장불러오기(경로));
  설계검토적기(폴더, id, { 글: 'Fable: 결제 흐름 봄', 누가: 'Fable', 현재ms: 지금 });
  옮겨('기획됨', { 글: '결제를 더함' });
  const 까닭 = `유호님이 보신 뒤 설계가 바뀌었다(보신 설계 ${보신지문}, 지금 ${바뀐지문}). 유호님께 다시 올린다`;
  assert.deepEqual(판.다음({ 폴더, 수: 10, 현재ms: 지금 }).뺀것.find((x) => x.id === id).까닭, [까닭]);
  assert.equal(오류잡기(() => 옮겨('만드는중')).message, `크기 큼인 장은 유호님이 지금 설계를 보셨어야 만드는중으로 간다: ${까닭}`);
  // 유호님께 보여 드리고 보셨음을 받으면 다시 집힌다(올리는 줄과 보셨음 줄에 지문이 적힌다)
  옮겨('설계중', { 글: '유호님께 보여 드린다' });
  assert.ok(옮겨('유호님께', { 유호님: '보일 것: 결제를 더한 설계' }).기록줄.endsWith(`유호님 「보일 것: 결제를 더한 설계」 설계 「${바뀐지문}」`));
  옮겨('기획됨', { 유호님: '보셨음: 12-02 결제 좋다', 본설계: 바뀐지문 });
  assert.deepEqual(판.다음({ 폴더, 수: 10, 현재ms: 지금 }).장.map((x) => x.id), [id]);

  // 검수중에서 되돌려도 머리 값은 그대로이고, --유호님에 보셨음이 아닌 값을 주면 그 값을 쓴다(그 줄에 지문도 적는다)
  장쓰기(폴더, '261202-PULSE-big-review', { 크기: '큼', 상태: '검수중', 유호님: '보셨음: 12-01 좋다' });
  판.상태옮기기({ 폴더, id: '261202-PULSE-big-review', 새상태: '설계중', 누가: '검수', 검수: '통과 못 함', 검수자: '카본', 글: '흐름이 틀림', 현재ms: 지금 });
  assert.match(읽기(폴더, '261202-PULSE-big-review'), /\n- 유호님: 보셨음: 12-01 좋다\n/);
  장쓰기(폴더, '261202-PULSE-big-own', { 크기: '큼', 상태: '만드는중', 유호님: '보셨음: 12-01 좋다' });
  const 자기값 = 판.상태옮기기({ 폴더, id: '261202-PULSE-big-own', 새상태: '설계중', 누가: '구현', 글: '바꾼다', 유호님: '보일 것: 결제 흐름', 현재ms: 지금 });
  assert.match(읽기(폴더, '261202-PULSE-big-own'), /\n- 유호님: 보일 것: 결제 흐름\n/);
  assert.equal(자기값.기록줄, `- 2026-12-02 12:00 구현: 설계중 — 유호님 「보일 것: 결제 흐름」 설계 「${지문()}」 글: 바꾼다`);
});

test('설계 검토에 --지문을 주면 그 값이 지금 설계와 같을 때만 적고, 보기 --json은 장마다 설계 지문을 보인다', (t) => {
  const 폴더 = 임시판(t);
  const id = '261202-PULSE-review-fp';
  const 경로 = 장쓰기(폴더, id, { 크기: '중간' });
  // 검토를 맡기는 쪽은 보기 --json의 설계지문을 넘긴다
  const 보 = JSON.parse(실행(['보기', '--json'], 폴더).stdout);
  const 맡긴지문 = 보.장.find((x) => x.id === id).설계지문;
  assert.equal(맡긴지문, 판.설계지문(판.장불러오기(경로)));
  assert.match(맡긴지문, /^[0-9a-f]{12}$/);
  // 검토를 기다리는 사이 설계가 바뀌면, 맡긴 지문으로는 적지 못한다(예전에는 바뀐 설계의 지문이 찍혀 바로 집혔다)
  const 처음글 = 읽기(폴더, id);
  fs.writeFileSync(경로, 처음글.replace('- 하루 한 장면 카드\n', '- 하루 한 장면 카드와 결제\n'));
  const 바뀐글 = 읽기(폴더, id);
  const e = 오류잡기(() => 판.적기({ 폴더, id, 설계검토: true, 지문: 맡긴지문, 글: 'Fable: 카드 흐름 봄', 누가: 'Fable', 현재ms: 지금 }));
  assert.equal(e.코드, 3);
  assert.equal(e.message, `검토를 맡긴 뒤 설계가 바뀌었다(검토한 설계 ${맡긴지문}, 지금 설계 ${판.설계지문(판.장불러오기(경로))}). 바뀐 설계로 검토를 다시 맡긴다`);
  assert.equal(읽기(폴더, id), 바뀐글);
  assert.deepEqual(판.다음({ 폴더, 수: 10, 현재ms: 지금 }).장, []);
  // 설계가 그대로면 맡긴 지문으로 적는다(CLI)
  fs.writeFileSync(경로, 처음글);
  const c = 실행(['적기', id, '--설계검토', '--지문', 맡긴지문, '--글', 'Fable: 카드 흐름 봄', '--누가', 'Fable'], 폴더);
  assert.equal(c.status, 0, c.stderr);
  assert.ok(읽기(폴더, id).endsWith(`- 2026-12-02 12:00 Fable: 설계검토 — 설계 「${맡긴지문}」 글: Fable: 카드 흐름 봄\n`));
  assert.deepEqual(판.다음({ 폴더, 수: 10, 현재ms: 지금 }).장.map((x) => x.id), [id]);
  // --지문은 --설계검토와만, 그리고 16진수 12자만 받는다
  assert.equal(실행(['적기', id, '--지문', 맡긴지문, '--글', '메모'], 폴더).status, 2);
  assert.equal(실행(['적기', id, '--설계검토', '--지문', 'abc', '--글', 'x'], 폴더).status, 2);
  assert.equal(거절코드(() => 판.적기({ 폴더, id, 놓음: true, 지문: 맡긴지문, 글: 'x' })), 2);
});

// ── 12-02 GPT 셋째 검수(origin-roles-20261202-c) 고침 ──────────────────────

test('적기 --설계검토는 --지문이 꼭 있어야 한다: 없으면 종료 2와 맡기는 법을 알리고 장을 건드리지 않는다', (t) => {
  const 폴더 = 임시판(t);
  const id = '261202-PULSE-need-fp';
  장쓰기(폴더, id, { 크기: '중간' });
  const 전 = 읽기(폴더, id);
  const 안내 = '--설계검토에는 --지문이 꼭 있어야 한다. 검토를 맡길 때 보기 --json의 설계지문 값을 검토자에게 넘기고 그 값을 준다';
  // 예전에는 --지문을 빼면 도구가 적는 순간의 지문을 찍어, 검토 뒤에 바뀐 설계가 검토받은 것으로 적혔다
  const e = 오류잡기(() => 판.적기({ 폴더, id, 설계검토: true, 글: 'Fable: 봄', 누가: 'Fable', 현재ms: 지금 }));
  assert.deepEqual([e.코드, e.message], [2, 안내]);
  const c = 실행(['적기', id, '--설계검토', '--글', 'Fable: 봄', '--누가', 'Fable'], 폴더);
  assert.equal(c.status, 2);
  assert.equal(c.stderr.trim(), 안내);
  // 설계검토를 받지 않는 상태의 장이어도 쓰는 법(2)이 먼저다
  장쓰기(폴더, '261202-PULSE-need-fp-build', { 크기: '중간', 상태: '만드는중' });
  assert.equal(실행(['적기', '261202-PULSE-need-fp-build', '--설계검토', '--글', 'x'], 폴더).status, 2);
  assert.equal(읽기(폴더, id), 전);
  assert.deepEqual(판.다음({ 폴더, 수: 10, 현재ms: 지금 }).뺀것.find((x) => x.id === id).까닭, ['설계 검토 기록이 없다']);
  assert.deepEqual(fs.readdirSync(폴더).filter((f) => !f.endsWith('.md')), [], '잠금 파일을 남기지 않는다');
  // 쓰는 법도 --지문을 --설계검토의 짝으로 보인다
  assert.match(실행(['모르는명령'], 폴더).stderr, /\[--지적 \| --놓음 \| --이어받음 \| --설계검토 --지문 <검토한 설계 지문>\]/);
});

test('설계 지문은 목록 줄의 완료 표시([x] · [X])를 보지 않고, 표시가 없는 글의 지문은 고치기 전 값 그대로다', () => {
  const 완료 = ['- [ ] 카드 7장', '  - [ ] 들여 쓴 하위 조건', '* [ ] 별표 목록 조건', '- [ ] 글 안의 [ ] 표시는 그대로'];
  const 글 = 장글({ 크기: '중간', 완료 });
  const 지문값 = (g) => 판.설계지문(판.장풀기(g, '261202-PULSE-x.md'));
  // 고치기 전 도구(bba65b0d8a 판)가 이 글에 낸 값이다. 이미 적힌 설계검토 줄이 그대로 맞으려면 표시가 없는 글은 한 글자도 다르지 않아야 한다
  assert.equal(지문값(글), '21adec222431');
  const 표시 = 글.replace('- [ ] 카드 7장', '- [x] 카드 7장').replace('  - [ ] 들여 쓴', '  - [X] 들여 쓴').replace('* [ ] 별표', '* [x] 별표');
  assert.notEqual(표시, 글);
  assert.equal(지문값(표시), '21adec222431', '완료 표시는 지문을 바꾸지 않는다');
  assert.equal(지문값(표시.replace(/\n/g, '\r\n')), '21adec222431');
  // 목록 표시 자리가 아닌 [x](줄 가운데)와 「+ 」 목록은 고르지 않는다(설계 글을 바꾼 것으로 본다)
  assert.notEqual(지문값(글.replace('글 안의 [ ] 표시', '글 안의 [x] 표시')), '21adec222431');
  const 더하기 = 글.replace('* [ ] 별표', '+ [ ] 별표');
  assert.notEqual(지문값(더하기.replace('+ [ ] 별표', '+ [x] 별표')), 지문값(더하기));
});

test('이어받기는 집을 때의 설계와 대조한다(크기를 가리지 않는다): 완료 표시만 바뀌면 이어받고, 집은 뒤 본문을 고치면 뺀 장에 두고 --이어받음 · --놓음도 되돌리는 길을 알리며 거절한다', (t) => {
  const 폴더 = 임시판(t);
  const 시각 = (s) => 한국시각(`2026-12-02T${s}:00`);
  const 경로 = (id) => path.join(폴더, `${id}.md`);
  const 지문지금 = (id) => 판.설계지문(판.장불러오기(경로(id)));
  const 되돌림글 = (id, 집은, 지금지문) => `집은 뒤 장의 본문이 바뀌었다(집을 때 ${집은}, 지금 ${지금지문}). \`git log -p -- ${경로(id)}\`로 바뀐 줄을 보고 집을 때의 글로 되돌린다(완료 조건의 표시는 둬도 된다). 덧붙일 것은 적기로 기록에 남긴다. 설계를 정말 바꿔야 하면 설계중으로 되돌린다`;
  const 옛알림 = (id) => `집을 때의 설계 지문이 기록에 없는 장이다(이 판 전에 집은 장). 막지 않고 지나간다(검토한 설계 없음, 지금 설계 ${지문지금(id)})`;
  // 08:30 설계 검토(검토자가 읽은 지문), 09:00 집음(도구가 만드는중 줄에 지문을 적는다), 11:00 못 끝내고 놓음
  const 집기 = (id, 크기 = '중간', 덧 = {}) => {
    // 큼 장은 설계중에서 유호님께 올려 보신 뒤(08:10 올림, 08:20 보셨음) 기획됨이 된다
    const 처음 = 크기 === '큼' ? { 상태: '설계중', 기록: ['- 2026-12-02 08:00 기획: 설계중 — 새로 만듦'] } : { 기록: ['- 2026-12-02 08:00 기획: 기획됨 — 새로 만듦'] };
    장쓰기(폴더, id, { 크기, ...처음, ...덧 });
    if (크기 === '큼') {
      판.상태옮기기({ 폴더, id, 새상태: '유호님께', 누가: '기획', 유호님: '보일 것: 설계', 현재ms: 시각('08:10') });
      판.상태옮기기({ 폴더, id, 새상태: '기획됨', 누가: '기획', 유호님: '보셨음: 12-02 좋다', 본설계: 지문지금(id), 현재ms: 시각('08:20') });
    }
    if (크기 !== '작음') 설계검토적기(폴더, id, { 글: 'Fable: 봄', 누가: 'Fable', 현재ms: 시각('08:30') });
    판.상태옮기기({ 폴더, id, 새상태: '만드는중', 누가: '구현 · 1회차', 현재ms: 시각('09:00') });
  };
  const 놓기 = (id) => 판.적기({ 폴더, id, 놓음: true, 글: '한도로 멈춤', 누가: '구현 · 1회차', 현재ms: 시각('11:00') });
  const 고치기 = (id, 앞, 뒤) => { const 전 = 읽기(폴더, id); fs.writeFileSync(경로(id), 전.replace(앞, 뒤)); assert.notEqual(읽기(폴더, id), 전); };

  // ① 구현이 완료 조건을 표시하고 놓은 장: 지문이 그대로라 이어받기로 나온다
  const 표시 = '261202-PULSE-mid-marked';
  집기(표시);
  const 표시전 = 지문지금(표시);
  assert.match(읽기(폴더, 표시), new RegExp(`구현 · 1회차: 만드는중 — 설계 「${표시전}」\\n$`));
  고치기(표시, '- [ ] 카드 7장', '- [x] 카드 7장');
  고치기(표시, '- [ ] 낯선 사람 시험 통과', '- [X] 낯선 사람 시험 통과');
  assert.equal(지문지금(표시), 표시전);
  놓기(표시);
  // ② 만드는 사이 「만들 것」을 고친 중간 장: 놓으려 해도 되돌리는 길을 알리며 거절한다(끊긴 장으로 남는다)
  const 고침 = '261202-PULSE-mid-drift';
  집기(고침);
  const 집은지문 = 지문지금(고침);
  고치기(고침, '- 하루 한 장면 카드\n', '- 하루 한 장면 카드와 새 결제 화면\n');
  const 바뀐지문 = 지문지금(고침);
  const 바뀐까닭 = 되돌림글(고침, 집은지문, 바뀐지문);
  const 놓음전 = 읽기(폴더, 고침);
  assert.deepEqual((({ 코드, message }) => [코드, message])(오류잡기(() => 놓기(고침))), [3, 바뀐까닭]);
  assert.equal(읽기(폴더, 고침), 놓음전);
  // ③ 검수중에 「하지 않을 것」을 고친 큼 장(끊긴 장)
  const 큼 = '261202-PULSE-big-drift';
  집기(큼, '큼');
  판.상태옮기기({ 폴더, id: 큼, 새상태: '검수중', 누가: '구현 · 1회차', 현재ms: 시각('09:10') });
  const 큼집은 = 지문지금(큼);
  고치기(큼, '- 문법 해설 긴 글', '- 문법 해설 긴 글과 광고');
  // ④ 이 판 전에 집은 옛 장(만드는중 줄에 지문 없음): 설계 검토 줄이 없는 중간 장과 작음 장은 막지 않고 알린다
  장쓰기(폴더, '261202-PULSE-mid-none', { 크기: '중간', 상태: '만드는중', 기록: ['- 2026-12-02 09:00 구현: 만드는중'] });
  장쓰기(폴더, '261202-PULSE-small-drift', { 상태: '만드는중', 기록: ['- 2026-12-02 09:00 구현: 만드는중'] });
  고치기('261202-PULSE-small-drift', '- 하루 한 장면 카드\n', '- 하루 두 장면 카드\n');
  // ⑤ 이 판이 집은 작음 장: 집은 뒤 검수 행을 고치면 작음이어도 이어받지 못한다(예전에는 작음은 보지 않았다)
  const 작음 = '261202-PULSE-small-picked';
  집기(작음, '작음');
  const 작음집은 = 지문지금(작음);
  고치기(작음, '검수 행: 콘텐츠.', '검수 행: 내부 도구.');

  const r = 판.다음({ 폴더, 수: 10, 현재ms: 시각('12:30') });
  assert.deepEqual(r.장.map((x) => [x.id, x.이어받기, x.놓임, x.알림]), [
    ['261202-PULSE-mid-marked', true, true, []],
    ['261202-PULSE-mid-none', true, false, [옛알림('261202-PULSE-mid-none')]],
    ['261202-PULSE-small-drift', true, false, [옛알림('261202-PULSE-small-drift')]],
  ]);
  assert.deepEqual(Object.fromEntries(r.뺀것.map((x) => [x.id, x.까닭])), {
    '261202-PULSE-big-drift': [되돌림글(큼, 큼집은, 지문지금(큼))],
    '261202-PULSE-mid-drift': [바뀐까닭],
    '261202-PULSE-small-picked': [되돌림글(작음, 작음집은, 지문지금(작음))],
  });
  const 글 = 실행(['다음', '--수', '10'], 폴더, { SYNK_ORIGIN_BOARD_NOW: String(시각('12:30')) });
  assert.equal(글.status, 0, 글.stderr);
  assert.ok(글.stdout.includes(`\n  261202-PULSE-mid-drift(만드는중): ${바뀐까닭}\n`), 글.stdout);

  // 적기 --이어받음도 같은 판정으로 거절하고(종료 3) 장을 건드리지 않는다. 완료 표시만 바뀐 장과 옛 장은 이어받는다(옛 장은 알림과 함께)
  const 전글 = 읽기(폴더, 고침);
  const e = 오류잡기(() => 판.적기({ 폴더, id: 고침, 이어받음: true, 글: '이어받음', 누가: '구현 · 2회차', 현재ms: 시각('12:31') }));
  assert.deepEqual([e.코드, e.message], [3, 바뀐까닭]);
  const c = 실행(['적기', 고침, '--이어받음', '--글', '이어받음', '--누가', '구현 · 2회차'], 폴더, { SYNK_ORIGIN_BOARD_NOW: String(시각('12:31')) });
  assert.equal(c.status, 3);
  assert.equal(c.stderr.trim(), `거절: ${바뀐까닭}`);
  assert.equal(읽기(폴더, 고침), 전글);
  assert.match(오류잡기(() => 판.적기({ 폴더, id: 큼, 이어받음: true, 글: '이어받음', 현재ms: 시각('12:31') })).message, /^집은 뒤 장의 본문이 바뀌었다/);
  assert.match(오류잡기(() => 판.적기({ 폴더, id: 작음, 이어받음: true, 글: '이어받음', 현재ms: 시각('12:31') })).message, /^집은 뒤 장의 본문이 바뀌었다/);
  assert.deepEqual(판.적기({ 폴더, id: '261202-PULSE-mid-none', 이어받음: true, 글: '이어받음', 현재ms: 시각('12:31') }).알림, [옛알림('261202-PULSE-mid-none')]);
  assert.equal(판.적기({ 폴더, id: 표시, 이어받음: true, 글: '이어받음: 검수부터', 누가: '구현 · 2회차', 현재ms: 시각('12:32') }).종류, '이어받음');
  assert.equal(판.적기({ 폴더, id: '261202-PULSE-small-drift', 이어받음: true, 글: '이어받음', 누가: '구현 · 2회차', 현재ms: 시각('12:32') }).종류, '이어받음');

  // 설계중으로 되돌려 바뀐 설계로 검토를 다시 받고 기획됨으로 올리면 다시 집힌다
  판.상태옮기기({ 폴더, id: 고침, 새상태: '설계중', 누가: '구현 · 2회차', 글: '만드는 사이 설계가 바뀜', 현재ms: 시각('12:40') });
  설계검토적기(폴더, 고침, { 글: 'Fable: 결제 화면 봄', 누가: 'Fable', 현재ms: 시각('12:50') });
  판.상태옮기기({ 폴더, id: 고침, 새상태: '기획됨', 누가: '기획', 현재ms: 시각('12:55') });
  assert.deepEqual(판.다음({ 폴더, 수: 10, 현재ms: 시각('13:00') }).장.map((x) => x.id), [고침]);
});

test('검수 묶음은 이름에 이 장의 slug가 있어야 반영된다: 다른 장의 묶음은 종류와 읽음이 맞아도 거절하고, 경로 꼴은 마지막 폴더 이름으로 본다', (t) => {
  const 폴더 = 임시판(t);
  const 반영 = (id, 검수묶음) => 판.상태옮기기({ 폴더, id, 새상태: '반영됨', 누가: '검수', 검수: '첫 검수 통과', 검수자: '카본 → Fable', 검수묶음, 현재ms: 지금 });
  const 화면장 = (slug) => { const id = `261202-LAB-${slug}`; 장쓰기(폴더, id, { 상태: '검수중', 검수행: '고객 화면', 재는값: 화면재는값 }); return id; };
  const 퀴즈 = 화면장('quiz-screen');
  const 남장 = 화면장('other-card');
  // 다른 장(other-card)을 위해 준비한, 종류(화면)와 끝까지 읽음이 모두 맞는 묶음
  const 남묶음 = 'ok-origin-261202-LAB-other-card-a';
  가짜묶음(남묶음, '화면');
  const 전 = 읽기(폴더, 퀴즈);
  const 전불린 = 불린확인([남묶음]).length;
  const 남의 = 오류잡기(() => 반영(퀴즈, 남묶음));
  assert.equal(남의.코드, 3);
  assert.equal(남의.message, `검수묶음 「${남묶음}」의 이름에 이 장의 이름(quiz-screen)이 없다. 다른 장의 묶음으로 보인다. 묶음은 origin-261202-LAB-quiz-screen-<a,b,…> 꼴의 이름으로 준비한다`);
  assert.equal(읽기(폴더, 퀴즈), 전);
  assert.equal(불린확인([남묶음]).length, 전불린, '이름이 틀리면 검수 도구의 확인을 부르지 않는다');
  // 묶음 폴더를 읽기 전에 본다: 폴더가 없는 이름도 「읽지 못해」가 아니라 이름 까닭으로 거절한다
  assert.match(오류잡기(() => 반영(퀴즈, 'ok-no-folder-anywhere')).message, /^검수묶음 「ok-no-folder-anywhere」의 이름에 이 장의 이름\(quiz-screen\)이 없다/);
  // 그 묶음은 제 장에서는 지난다
  assert.equal(반영(남장, 남묶음).새상태, '반영됨');

  // 경로 꼴은 마지막 폴더 이름으로 본다(부모 폴더 이름에 slug가 있어도 안 된다)
  const 부모만 = path.join(가짜검수뿌리, 'ok-origin-261202-LAB-quiz-screen-x', 'ok-other-c');
  assert.equal(오류잡기(() => 반영(퀴즈, 부모만)).message, `검수묶음 「${부모만}」의 이름에 이 장의 이름(quiz-screen)이 없다. 다른 장의 묶음으로 보인다. 묶음은 origin-261202-LAB-quiz-screen-<a,b,…> 꼴의 이름으로 준비한다`);
  // 대소문자는 가리지 않는다
  가짜묶음('ok-Origin-261202-LAB-Quiz-Screen-a', '화면');
  assert.equal(반영(퀴즈, 'ok-Origin-261202-LAB-Quiz-Screen-a').새상태, '반영됨');
  // 경로 꼴(끝 구분자 포함)도 마지막 폴더 이름에 slug가 있으면 지난다
  const 경로장 = 화면장('path-card');
  const 경로묶음 = `${가짜묶음('ok-origin-261202-LAB-path-card-b', '화면')}${path.sep}`;
  assert.equal(반영(경로장, 경로묶음).새상태, '반영됨');

  // 고객 화면 + 백엔드 장은 두 묶음 모두 이 장의 slug가 있어야 한다
  const 둘장 = '261202-LAB-quiz-both';
  장쓰기(폴더, 둘장, { 상태: '검수중', 검수행: '고객 화면 + 백엔드', 재는값: 화면재는값 });
  가짜묶음('ok-origin-261202-LAB-quiz-both-a', '화면');
  가짜묶음('ok-origin-261202-LAB-quiz-both-b', '백엔드');
  가짜묶음('ok-origin-261202-LAB-other-card-b', '백엔드');
  assert.match(오류잡기(() => 반영(둘장, 'ok-origin-261202-LAB-quiz-both-a, ok-origin-261202-LAB-other-card-b')).message, /^검수묶음 「ok-origin-261202-LAB-other-card-b」의 이름에 이 장의 이름\(quiz-both\)이 없다/);
  assert.equal(반영(둘장, 'ok-origin-261202-LAB-quiz-both-a, ok-origin-261202-LAB-quiz-both-b').새상태, '반영됨');

  // CLI도 같은 거절 한 줄(종료 3)
  const cli장 = 화면장('quiz-cli');
  const c = 실행(['상태', cli장, '반영됨', '--누가', '검수', '--검수', '첫 검수 통과', '--검수자', '카본 → Fable', '--검수묶음', 남묶음], 폴더);
  assert.equal(c.status, 3);
  assert.equal(c.stderr.trim(), `거절: 검수묶음 「${남묶음}」의 이름에 이 장의 이름(quiz-cli)이 없다. 다른 장의 묶음으로 보인다. 묶음은 origin-${cli장}-<a,b,…> 꼴의 이름으로 준비한다`);
});

// ── 12-02 설계 검토(.tmp/오리진/검수/역할줄_설계검토_20261202.md) 구조 고침 ─────────
// 약속을 옮김마다가 아니라 장의 상태로 본다: 집을 때의 설계(본문 지문)가 반영까지 가고, 유호님이 보신 설계는 지문으로 적히며,
// 반영 판정과 이어받기 판정은 저마다 한 함수다. 아래 시험은 검토 기록 「붙임」의 판 쪽 차림을 옮긴 것이다.

/** 장 파일의 글 한 토막을 바꾼다(손으로 본문을 고치는 것). */
function 본문고치기(폴더, id, 앞, 뒤) {
  const 경로 = path.join(폴더, `${id}.md`);
  const 전 = fs.readFileSync(경로, 'utf8');
  assert.ok(전.includes(앞), `${id}에 「${앞}」이 없다`);
  fs.writeFileSync(경로, 전.replace(앞, 뒤));
}
/** 유호님께 → 기획됨에 --본설계를 주지 않았을 때의 거절 글. 올림은 「날 시각 누가 「지문」 보셨음 받음|답 없음」을 쉼표로 이은 것이다. */
const 본설계없음글 = (올림, 지금지문) => '유호님께 → 기획됨은 --본설계 <유호님이 보신 설계의 지문>을 함께 줘야 한다(이 답이 어느 올림을 보고 하신 것인지 도구는 알 수 없다). '
  + `이 장을 유호님께 올린 기록: ${올림}. 지금 설계는 ${지금지문}이다. `
  + '이 답이 어느 올림을 보고 하신 것인지 확인해 그 지문을 --본설계로 밝힌다. 보신 설계가 지금 설계가 아니면 지금 설계를 다시 올려 보여 드린 뒤에 적는다';
const 되돌림머리 = /^집은 뒤 장의 본문이 바뀌었다\((?:집을 때|검토한 설계) [0-9a-f]{12}, 지금 [0-9a-f]{12}\)\. `git log -p -- [^`]+`로 바뀐 줄을 보고 집을 때의 글로 되돌린다\(완료 조건의 표시는 둬도 된다\)\. 덧붙일 것은 적기로 기록에 남긴다\. 설계를 정말 바꿔야 하면 설계중으로 되돌린다$/;

test('구조: 설계 지문은 일곱 절 밖에 쓴 글(「## 설계」 같은 절, 머리와 첫 절 사이의 글, 두 번째로 나온 같은 이름의 절)도 보고, 그런 글이 없는 장의 지문은 그대로다', (t) => {
  const 지문값 = (g) => 판.설계지문(판.장풀기(g, '261202-PULSE-x.md'));
  const 기본 = 장글({ 크기: '중간' });
  // 일곱 절만 있는 장은 덧붙일 글이 없다. 제목 · 머리 줄 · 머리 사이 빈 줄 · 기록은 보지 않는다
  assert.deepEqual(판.설계밖글(판.장풀기(기본, 'x.md')), []);
  assert.equal(지문값(기본.replace('# 시험 장', '# 다른 제목').replace('- 결과:', '- 결과: docs/x.html').replace('- 유호님:\n', '- 유호님:\n\n\n')), 지문값(기본));
  assert.equal(지문값(`${기본}- 2026-12-02 13:00 구현: 적음 — 메모\n`), 지문값(기본));
  // 머리와 첫 절 사이의 글
  const 사이 = 기본.replace('- 유호님:\n\n## 한 문장', '- 유호님:\n\n요구: 결제는 하지 않는다.\n\n## 한 문장');
  assert.notEqual(지문값(사이), 지문값(기본));
  assert.notEqual(지문값(사이.replace('결제는 하지 않는다', '결제도 한다')), 지문값(사이));
  // 이름이 여덟 절이 아닌 절과, 두 번째로 나온 같은 이름의 절(점검은 겹친 설계 절을 잡지만 집은 뒤에 더해도 지문이 본다)
  const 설계절글 = 기본.replace('## 기록', '## 설계\n\n- 가입 → 확인 두 단계\n\n## 기록');
  assert.notEqual(지문값(설계절글), 지문값(기본));
  assert.notEqual(지문값(설계절글.replace('두 단계', '두 단계 → 결제')), 지문값(설계절글));
  const 겹친절 = 기본.replace('## 기록', '## 만들 것\n\n- 결제 화면\n\n## 기록');
  assert.notEqual(지문값(겹친절), 지문값(기본));
  assert.notEqual(지문값(기본.replace('## 기록', '## 기록\n\n- 메모\n\n## 기록')), 지문값(기본), '두 번째 「기록」 절도 도구가 적는 자리가 아니다');

  // 붙임의 차림: 설계를 「## 설계」 절이나 머리 뒤에 쓴 중간 장은 점검을 지나고, 검토 뒤 그 글을 고치면 집히지 않는다(예전에는 집혔다)
  const 폴더 = 임시판(t);
  for (const [id, 꾸밈, 앞, 뒤] of [
    ['261202-PULSE-design-sec', (g) => g.replace('## 기록', '## 설계\n\n- 가입 → 확인 두 단계\n\n## 기록'), '- 가입 → 확인 두 단계', '- 가입 → 확인 → 결제 세 단계'],
    ['261202-PULSE-head-gap', (g) => g.replace('- 유호님:\n\n## 한 문장', '- 유호님:\n\n요구: 결제는 하지 않는다.\n\n## 한 문장'), '결제는 하지 않는다', '결제도 받는다'],
  ]) {
    fs.writeFileSync(path.join(폴더, `${id}.md`), 꾸밈(장글({ 부서: 'PULSE', 크기: '중간' })));
    assert.deepEqual(판.점검({ 폴더, ids: [id] }).장[0].까닭, [], id);
    설계검토적기(폴더, id, { 글: 'Fable: 봄', 누가: 'Fable', 현재ms: 지금 });
    본문고치기(폴더, id, 앞, 뒤);
    assert.match(판.다음({ 폴더, 수: 10, 현재ms: 지금 }).뺀것.find((x) => x.id === id).까닭.join(''), /^설계가 검토 뒤에 바뀌었다/, id);
    assert.match(오류잡기(() => 판.상태옮기기({ 폴더, id, 새상태: '만드는중', 누가: '구현', 현재ms: 지금 })).message, /지금 설계를 본 설계 검토가 있어야 만들기 시작한다: 설계가 검토 뒤에 바뀌었다/, id);
  }
});

test('구조: 집은 뒤 검수 행을 「내부 도구」로 낮춘 고객 화면 · 백엔드 장은 묶음 없이 반영되지 않는다(작음 · 중간 모두, --미리도 같은 거절)', (t) => {
  const 폴더 = 임시판(t);
  const 옮겨 = (id, 새상태, 값 = {}) => 판.상태옮기기({ 폴더, id, 새상태, 누가: '구현', 현재ms: 지금, ...값 });
  for (const [id, 크기, 행] of [['261202-전체-lower-small', '작음', '백엔드'], ['261202-전체-lower-mid', '중간', '백엔드'], ['261202-LAB-lower-screen', '작음', '고객 화면']]) {
    장쓰기(폴더, id, { 크기, 검수행: 행, 재는값: 화면재는값 });
    if (크기 === '중간') 설계검토적기(폴더, id, { 글: 'Fable: 봄', 누가: 'Fable', 현재ms: 지금 });
    옮겨(id, '만드는중');
    옮겨(id, '검수중');
    본문고치기(폴더, id, `검수 행: ${행}.`, '검수 행: 내부 도구.');
    const 전 = 읽기(폴더, id);
    const e = 오류잡기(() => 옮겨(id, '반영됨', { 검수: '검수 없음(내부 도구)' }));
    assert.equal(e.코드, 3, id);
    assert.match(e.message, 되돌림머리, id);
    assert.equal(읽기(폴더, id), 전, id);
    const c = 실행(['상태', id, '반영됨', '--누가', '구현', '--검수', '검수 없음(내부 도구)', '--미리'], 폴더);
    assert.equal(c.status, 3, `${id}: ${c.stdout}${c.stderr}`);
    assert.equal(c.stderr.trim(), `거절: ${e.message}`, id);
    // 거절 글대로 되돌리면 원래 검수 행의 판정으로 돌아온다(검수 없음은 내부 도구 장만)
    본문고치기(폴더, id, '검수 행: 내부 도구.', `검수 행: ${행}.`);
    assert.match(오류잡기(() => 옮겨(id, '반영됨', { 검수: '검수 없음(내부 도구)' })).message, /검수 행이 내부 도구인 장에만 쓴다/, id);
  }
});

test('구조: 집은 회차가 설계를 고친 채로는 검수중 · 반영됨 · 다시 만드는중으로 가지 못하고, 설계중 · 보류로 되돌리는 길은 늘 열려 있다', (t) => {
  const 폴더 = 임시판(t);
  const 옮겨 = (id, 새상태, 값 = {}) => 판.상태옮기기({ 폴더, id, 새상태, 누가: '구현', 현재ms: 지금, ...값 });
  const 통과 = { 검수: '첫 검수 통과', 검수자: '카본 → Fable' };
  const 집기 = (id) => {
    장쓰기(폴더, id, { 부서: 'PULSE', 크기: '중간' });
    설계검토적기(폴더, id, { 글: 'Fable: 봄', 누가: 'Fable', 현재ms: 지금 });
    옮겨(id, '만드는중');
  };
  // 만드는중에서 만들 것과 완료 조건을 줄이면 검수중으로 못 간다(예전에는 반영됨까지 갔다)
  const a = '261202-PULSE-drift-build';
  집기(a);
  본문고치기(폴더, a, '- 하루 한 장면 카드', '- 하루 한 장면 카드(세 장만)');
  본문고치기(폴더, a, '- [ ] 카드 7장', '- [ ] 카드 3장');
  assert.match(오류잡기(() => 옮겨(a, '검수중')).message, 되돌림머리);
  assert.equal(옮겨(a, '보류', { 글: '다른 장과 겹침' }).새상태, '보류', '보류로 나가는 길은 막지 않는다');
  // 검수중에 고치면 반영됨도, 다시 만드는중도 못 간다. 설계중으로 되돌리는 것은 된다
  const b = '261202-PULSE-drift-review';
  집기(b);
  옮겨(b, '검수중');
  본문고치기(폴더, b, '- 문법 해설 긴 글', '- 문법 해설 긴 글과 광고');
  assert.match(오류잡기(() => 옮겨(b, '반영됨', 통과)).message, 되돌림머리);
  assert.match(오류잡기(() => 옮겨(b, '만드는중', { 다시: true, 글: '검수 지적을 고친다' })).message, 되돌림머리);
  assert.equal(옮겨(b, '설계중', { 검수: '통과 못 함', 검수자: '카본', 글: '설계를 바꾼다' }).새상태, '설계중');
  // 반영된 뒤 본문을 고치면 다시 만드는중으로 열지 못한다(닫기는 된다)
  const c = '261202-PULSE-drift-shipped';
  집기(c);
  옮겨(c, '검수중');
  옮겨(c, '반영됨', 통과);
  본문고치기(폴더, c, '- 7일 이어 본 비율', '- 7일 이어 본 비율과 결제 수');
  assert.match(오류잡기(() => 옮겨(c, '만드는중', { 다시: true, 글: '유호님 지적' })).message, 되돌림머리);
  assert.equal(옮겨(c, '닫음').새상태, '닫음');
});

test('구조: 정직한 흐름은 멈추지 않는다 — 완료 조건 표시만 바꾼 장은 검수중 · 반영됨 · 이어받기가 되고, 줄 끝에 메모를 단 장은 되돌리는 길을 먼저 알리며 거절한다', (t) => {
  const 폴더 = 임시판(t);
  const 옮겨 = (id, 새상태, 값 = {}) => 판.상태옮기기({ 폴더, id, 새상태, 누가: '구현', 현재ms: 지금, ...값 });
  const id = '261202-LAB-honest';
  장쓰기(폴더, id);
  const 집음 = 옮겨(id, '만드는중');
  assert.equal(집음.기록줄, `- 2026-12-02 12:00 구현: 만드는중 — 설계 「${지문()}」`);
  assert.deepEqual(집음.알림, []);
  // 완료 조건을 하나씩 표시한다(지문이 그대로)
  본문고치기(폴더, id, '- [ ] 카드 7장', '- [x] 카드 7장');
  본문고치기(폴더, id, '- [ ] 낯선 사람 시험 통과', '- [X] 낯선 사람 시험 통과');
  // 줄 끝에 확인 메모를 달면 거절하되, 거절 글의 첫 할 일이 되돌리는 길이다
  본문고치기(폴더, id, '- [x] 카드 7장', '- [x] 카드 7장 — 7장 다 확인함');
  const e = 오류잡기(() => 옮겨(id, '검수중'));
  assert.match(e.message, 되돌림머리);
  assert.ok(e.message.indexOf('되돌린다(완료 조건의 표시는 둬도 된다)') < e.message.indexOf('설계중으로 되돌린다'), e.message);
  // 메모는 기록으로 옮기고 표시는 둔 채 되돌리면 그대로 간다
  본문고치기(폴더, id, '- [x] 카드 7장 — 7장 다 확인함', '- [x] 카드 7장');
  판.적기({ 폴더, id, 글: '완료 조건 1: 7장 다 확인함', 누가: '구현', 현재ms: 지금 });
  assert.equal(옮겨(id, '검수중').새상태, '검수중');
  // 검수중에 놓고 이어받아도 된다
  판.적기({ 폴더, id, 놓음: true, 글: '검수 한도로 멈춤', 누가: '구현', 현재ms: 지금 });
  assert.deepEqual(판.다음({ 폴더, 수: 10, 현재ms: 지금 }).장.map((x) => [x.id, x.이어받기, x.알림]), [[id, true, []]]);
  assert.equal(판.적기({ 폴더, id, 이어받음: true, 글: '이어받음', 누가: '구현 · 2회차', 현재ms: 지금 }).종류, '이어받음');
  assert.equal(옮겨(id, '반영됨', { 검수: '첫 검수 통과', 검수자: 'Fable 마감작업' }).새상태, '반영됨');
});

test('구조: 크기 큼인 장의 「보셨음」은 그때의 설계 지문에 묶인다 — 보신 뒤 설계가 바뀌는 네 길이 모두 막힌다', (t) => {
  const 폴더 = 임시판(t);
  const 옮겨 = (id, 새상태, 값 = {}) => 판.상태옮기기({ 폴더, id, 새상태, 누가: '기획', 현재ms: 지금, ...값 });
  const 결제 = ['- 하루 한 장면 카드\n', '- 하루 한 장면 카드와 결제\n'];
  /** 설계 검토를 받고 유호님께 올려 보신 큼 장(유호님께 → 기획됨에 보셨음). */
  const 보신장 = (id) => {
    장쓰기(폴더, id, { 크기: '큼', 상태: '설계중', 기록: ['- 2026-12-02 09:00 기획: 설계중 — 새로 만듦'] });
    설계검토적기(폴더, id, { 글: 'Fable: 봄', 누가: 'Fable', 현재ms: 지금 });
    옮겨(id, '유호님께', { 유호님: '보일 것: 가입 설계' });
    옮겨(id, '기획됨', { 유호님: '보셨음: 12-02 좋다', 본설계: 판.설계지문(판.장불러오기(path.join(폴더, `${id}.md`))) });
  };
  const 집기막힘 = (id) => {
    const 뺀 = 판.다음({ 폴더, 수: 20, 현재ms: 지금 }).뺀것.find((x) => x.id === id);
    assert.ok(뺀, `${id}가 뺀 장에 없다`);
    assert.match(뺀.까닭.join(' / '), /^유호님이 보신 뒤 설계가 바뀌었다\(보신 설계 [0-9a-f]{12}, 지금 [0-9a-f]{12}\)\. 유호님께 다시 올린다$/, id);
    assert.match(오류잡기(() => 옮겨(id, '만드는중')).message, /^크기 큼인 장은 유호님이 지금 설계를 보셨어야 만드는중으로 간다: 유호님이 보신 뒤 설계가 바뀌었다/, id);
  };
  // ① 보셨음 뒤 기획됨인 채로 만들 것에 결제를 더하고 설계 검토만 다시 받음
  보신장('261202-PULSE-big-one');
  assert.deepEqual(판.다음({ 폴더, 수: 20, 현재ms: 지금 }).장.map((x) => x.id), ['261202-PULSE-big-one'], '보신 그대로면 집힌다');
  본문고치기(폴더, '261202-PULSE-big-one', ...결제);
  설계검토적기(폴더, '261202-PULSE-big-one', { 글: 'Fable: 결제 봄', 누가: 'Fable', 현재ms: 지금 });
  집기막힘('261202-PULSE-big-one');
  // ② 기획됨(보셨음)에서 설계중으로 내려 고치고 설계 검토를 받아 바로 기획됨으로 올림
  보신장('261202-PULSE-big-two');
  옮겨('261202-PULSE-big-two', '설계중', { 글: '결제를 더한다' });
  본문고치기(폴더, '261202-PULSE-big-two', ...결제);
  설계검토적기(폴더, '261202-PULSE-big-two', { 글: 'Fable: 결제 봄', 누가: 'Fable', 현재ms: 지금 });
  옮겨('261202-PULSE-big-two', '기획됨');
  집기막힘('261202-PULSE-big-two');
  // ③ 만드는중에서 보류로 간 뒤 고치고 설계 검토를 받아 기획됨으로 돌아옴
  보신장('261202-PULSE-big-three');
  옮겨('261202-PULSE-big-three', '만드는중');
  옮겨('261202-PULSE-big-three', '보류', { 글: '다른 장을 기다린다' });
  본문고치기(폴더, '261202-PULSE-big-three', ...결제);
  설계검토적기(폴더, '261202-PULSE-big-three', { 글: 'Fable: 결제 봄', 누가: 'Fable', 현재ms: 지금 });
  옮겨('261202-PULSE-big-three', '기획됨');
  집기막힘('261202-PULSE-big-three');
  // ④ 유호님께 올린 뒤 고치고 설계 검토를 받은 다음 「보셨음」으로 기획됨: 유호님께 → 기획됨에서 막는다
  const 넷 = '261202-PULSE-big-four';
  장쓰기(폴더, 넷, { 크기: '큼', 상태: '설계중', 기록: ['- 2026-12-02 09:00 기획: 설계중 — 새로 만듦'] });
  옮겨(넷, '유호님께', { 유호님: '보일 것: 가입 설계' });
  본문고치기(폴더, 넷, ...결제);
  설계검토적기(폴더, 넷, { 글: 'Fable: 결제 봄', 누가: 'Fable', 현재ms: 지금 });
  const 전 = 읽기(폴더, 넷);
  assert.match(오류잡기(() => 옮겨(넷, '기획됨', { 유호님: '보셨음: 12-02 좋다' })).message, /^유호님께 올린 뒤 설계가 바뀌었다\(올린 설계 [0-9a-f]{12}, 지금 [0-9a-f]{12}\)\. 바뀐 설계로 다시 올린다: 유호님께 → 설계중 → 유호님께로 다시 올린다$/);
  assert.equal(읽기(폴더, 넷), 전);
  // 바뀐 설계로 다시 올리면, 보신 설계를 밝혀야 받는다(밝히지 않으면 올림 둘을 보이며 거절한다). 받은 줄로 집힌다
  옮겨(넷, '설계중', { 글: '결제를 더한 설계로 다시 올린다' });
  옮겨(넷, '유호님께', { 유호님: '보일 것: 결제를 더한 설계' });
  assert.match(오류잡기(() => 옮겨(넷, '기획됨', { 유호님: '보셨음: 12-02 결제도 좋다' })).message, /^유호님께 → 기획됨은 --본설계 <유호님이 보신 설계의 지문>을 함께 줘야 한다\(.*이 장을 유호님께 올린 기록: 2026-12-02 12:00 기획 「[0-9a-f]{12}」 답 없음, 2026-12-02 12:00 기획 「[0-9a-f]{12}」 답 없음\. /);
  옮겨(넷, '기획됨', { 유호님: '보셨음: 12-02 결제도 좋다', 본설계: 판.설계지문(판.장불러오기(path.join(폴더, `${넷}.md`))) });
  assert.ok(판.다음({ 폴더, 수: 20, 현재ms: 지금 }).장.some((x) => x.id === 넷));
  // 크기 중간도 유호님께 → 기획됨에서 올린 설계와 지금 설계를 댄다(일곱째 판. 예전에는 대 보지 않아, 크기를 큼으로 올리면 보시지 않은 설계가 집혔다)
  장쓰기(폴더, '261202-PULSE-mid-ask', { 크기: '중간', 상태: '설계중', 기록: ['- 2026-12-02 09:00 기획: 설계중'] });
  옮겨('261202-PULSE-mid-ask', '유호님께', { 유호님: '차례: 결제 계정' });
  본문고치기(폴더, '261202-PULSE-mid-ask', ...결제);
  assert.match(오류잡기(() => 옮겨('261202-PULSE-mid-ask', '기획됨', { 유호님: '보셨음: 계정 만듦' })).message, /^유호님께 올린 뒤 설계가 바뀌었다\(/);
});

test('여섯째 판: 크기 큼인 장의 「보셨음」은 유호님께 올린 설계에만 적힌다 — 보여 드린 뒤 바뀐 설계에 그때 받은 답이 붙는 길이 모두 막힌다', (t) => {
  const 폴더 = 임시판(t);
  const 옮겨 = (id, 새상태, 값 = {}) => 판.상태옮기기({ 폴더, id, 새상태, 누가: '오리진', 현재ms: 지금, ...값 });
  const 결제 = ['- 하루 한 장면 카드\n', '- 하루 한 장면 카드와 결제\n'];
  const 지문지금 = (id) => 판.설계지문(판.장불러오기(path.join(폴더, `${id}.md`)));
  const 집히나 = (id) => 판.다음({ 폴더, 수: 20, 현재ms: 지금 }).장.some((x) => x.id === id);
  const 머리 = '크기 큼인 장의 「보셨음:」은 유호님께 올린 설계에만 적는다(유호님께 → 기획됨)';
  const 길 = '상태 <id> 유호님께 --유호님 "보일 것: <한 줄>"로 올려(설계중에서 올린다. 그때의 설계가 기록에 묶인다) 보여 드리고, 보신 뒤 상태 <id> 기획됨 --유호님 "보셨음: <날짜 · 요지>" --본설계 <보신 설계 지문>을 적는다';
  const 큼새장 = (id) => 장쓰기(폴더, id, { 크기: '큼', 상태: '설계중', 기록: ['- 2026-12-02 09:00 기획: 설계중 — 새로 만듦'] });
  /** 설계 A를 유호님께 올리고 답을 기다리는 큼 장. A의 지문을 돌려준다. */
  const 올린장 = (id) => {
    큼새장(id);
    옮겨(id, '유호님께', { 유호님: '보일 것: 가입 설계' });
    return 지문지금(id);
  };

  // ① 답을 기다리는 사이 다른 회차가 설계중으로 돌려 결제를 더하고 설계 검토를 받았다(다섯째 검수 GA1). A에 받은 답은 어느 길로도 B에 적히지 않는다
  const 하나 = '261202-PULSE-ask-one';
  const A = 올린장(하나);
  옮겨(하나, '설계중', { 글: '결제를 더한다', 누가: '기획 · 2회차' });
  본문고치기(폴더, 하나, ...결제);
  설계검토적기(폴더, 하나, { 글: 'Fable: 결제 봄', 누가: 'Fable', 현재ms: 지금 });
  const B = 지문지금(하나);
  assert.notEqual(A, B);
  const 바뀜글 = `${머리}. 유호님께 올렸던 설계(${A})는 「보셨음:」을 받기 전에 바뀌었다(지금 ${B}). 그때 받은 답은 지금 설계에 대한 것이 아니다. 바뀐 설계를 다시 올려 보여 드린 뒤에 적는다: ${길}`;
  const 전 = 읽기(폴더, 하나);
  const 설계중에서 = 오류잡기(() => 옮겨(하나, '기획됨', { 유호님: '보셨음: 12-02 좋다' }));
  assert.equal(설계중에서.코드, 3);
  assert.equal(설계중에서.message, 바뀜글);
  assert.equal(읽기(폴더, 하나), 전, '거절한 옮김은 장을 건드리지 않는다');
  // 「보셨음」 없이 기획됨으로 올린 장은 집히지 않고, 집는 명령에 그 답을 함께 적는 길도 같은 글로 막힌다
  옮겨(하나, '기획됨', { 누가: '기획 · 2회차' });
  assert.equal(집히나(하나), false);
  assert.equal(오류잡기(() => 판.상태옮기기({ 폴더, id: 하나, 새상태: '만드는중', 누가: '구현', 현재ms: 지금, 유호님: '보셨음: 12-02 좋다' })).message, 바뀜글);
  // 다른 회차가 바뀐 설계를 다시 올려 둔 뒤에도 A에 받은 답은 그냥 적히지 않는다: 보신 설계를 밝혀야 하고, 밝히지 않으면 올림을 모두 보이며 거절한다
  옮겨(하나, '설계중', { 글: '결제를 더한 설계로 다시 올린다', 누가: '기획 · 2회차' });
  옮겨(하나, '유호님께', { 유호님: '보일 것: 결제를 더한 설계', 누가: '기획 · 2회차' });
  const 올린뒤 = 읽기(폴더, 하나);
  const 여럿 = 오류잡기(() => 옮겨(하나, '기획됨', { 유호님: '보셨음: 12-02 좋다' }));
  assert.equal(여럿.코드, 3);
  assert.equal(여럿.message, 본설계없음글(`2026-12-02 12:00 오리진 「${A}」 답 없음, 2026-12-02 12:00 기획 · 2회차 「${B}」 답 없음`, B));
  assert.equal(읽기(폴더, 하나), 올린뒤);
  // 보신 설계가 앞의 것(A)이라고 밝히면 거절한다
  assert.equal(오류잡기(() => 옮겨(하나, '기획됨', { 유호님: '보셨음: 12-02 좋다', 본설계: A })).message, `유호님이 보신 설계(${A})가 지금 설계(${B})와 다르다. 「보셨음:」은 지금 설계를 보여 드린 뒤에 적는다`);
  assert.equal(읽기(폴더, 하나), 올린뒤);
  // 지금 설계(B)를 보신 것이면 받고 집힌다
  assert.ok(옮겨(하나, '기획됨', { 유호님: '보셨음: 12-02 결제도 좋다', 본설계: B }).기록줄.endsWith(`기획됨 — 유호님 「보셨음: 12-02 결제도 좋다」 설계 「${B}」 본설계 「${B}」`));
  assert.equal(집히나(하나), true);

  // ② 보류로 갔다가 돌아오는 길(보류 → 기획됨)에도 적지 못한다
  const 둘 = '261202-PULSE-ask-two';
  올린장(둘);
  옮겨(둘, '보류', { 글: '다른 장을 기다린다' });
  본문고치기(폴더, 둘, ...결제);
  설계검토적기(폴더, 둘, { 글: 'Fable: 결제 봄', 누가: 'Fable', 현재ms: 지금 });
  assert.match(오류잡기(() => 옮겨(둘, '기획됨', { 유호님: '보셨음: 12-02 좋다' })).message, /^크기 큼인 장의 「보셨음:」은 유호님께 올린 설계에만 적는다\(유호님께 → 기획됨\)\. 유호님께 올렸던 설계\([0-9a-f]{12}\)는 「보셨음:」을 받기 전에 바뀌었다\(지금 [0-9a-f]{12}\)\./);

  // ③ 설계중으로 돌렸지만 설계는 그대로다: 바로 적지는 못하고, 다시 올리면 그때 받은 답을 보신 설계의 지문과 함께 적는다
  const 셋 = '261202-PULSE-ask-three';
  const A3 = 올린장(셋);
  옮겨(셋, '설계중', { 글: '설계 검토를 받는다' });
  설계검토적기(폴더, 셋, { 글: 'Fable: 봄', 누가: 'Fable', 현재ms: 지금 });
  assert.equal(오류잡기(() => 옮겨(셋, '기획됨', { 유호님: '보셨음: 12-02 좋다' })).message, `${머리}. 유호님께 올렸던 설계(${A3})는 지금 설계 그대로다. 다시 올린 뒤 그때 받은 답을 적는다: ${길}`);
  옮겨(셋, '유호님께', { 유호님: '보일 것: 가입 설계' });
  assert.equal(옮겨(셋, '기획됨', { 유호님: '보셨음: 12-02 좋다', 본설계: A3 }).새상태, '기획됨');
  assert.equal(집히나(셋), true);

  // ④ 올린 적이 없는 큼 장: 대화에서 바로 보여 드린 설계도 설계중 → 기획됨에 적지 못한다(보여 드린 뒤 적기 전에 바뀐 설계를 도구가 가려낼 수 없다)
  const 넷 = '261202-PULSE-ask-four';
  큼새장(넷);
  설계검토적기(폴더, 넷, { 글: 'Fable: 봄', 누가: 'Fable', 현재ms: 지금 });
  assert.equal(오류잡기(() => 옮겨(넷, '기획됨', { 유호님: '보셨음: 12-02 좋다' })).message, `${머리}. 대화에서 바로 보여 드릴 설계도 먼저 올린다: ${길}`);
  // 「보셨음」 없이는 기획됨으로 가지만 집히지 않는다
  옮겨(넷, '기획됨');
  assert.equal(집히나(넷), false);

  // ⑤ 답을 받은 뒤 고쳐서 다시 올린 설계도 보신 설계를 밝혀야 받는다(올림 목록에 앞의 올림은 「보셨음 받음」으로 보인다). --본설계는 지금 설계일 때만 받는다
  const 다섯 = '261202-PULSE-ask-five';
  const A5 = 올린장(다섯);
  옮겨(다섯, '기획됨', { 유호님: '보셨음: 12-02 좋다', 본설계: A5 });
  옮겨(다섯, '설계중', { 글: '결제를 더한다' });
  본문고치기(폴더, 다섯, ...결제);
  설계검토적기(폴더, 다섯, { 글: 'Fable: 결제 봄', 누가: 'Fable', 현재ms: 지금 });
  옮겨(다섯, '유호님께', { 유호님: '보일 것: 결제를 더한 설계' });
  const B5 = 지문지금(다섯);
  assert.equal(오류잡기(() => 옮겨(다섯, '기획됨', { 유호님: '보셨음: 12-03 결제도 좋다' })).message, 본설계없음글(`2026-12-02 12:00 오리진 「${A5}」 보셨음 받음, 2026-12-02 12:00 오리진 「${B5}」 답 없음`, B5));
  assert.equal(오류잡기(() => 옮겨(다섯, '기획됨', { 유호님: '보셨음: 12-03 결제도 좋다', 본설계: A5 })).message, `유호님이 보신 설계(${A5})가 지금 설계(${B5})와 다르다. 「보셨음:」은 지금 설계를 보여 드린 뒤에 적는다`);
  assert.equal(옮겨(다섯, '기획됨', { 유호님: '보셨음: 12-03 결제도 좋다', 본설계: B5 }).새상태, '기획됨');
  assert.equal(집히나(다섯), true);

  // ⑥ --본설계는 유호님께 → 기획됨에만 쓰고(종료 2), 지문 꼴이 아니면 종료 2다. 명령 줄로도 받는다
  const 여섯 = '261202-PULSE-ask-six';
  const A6 = 올린장(여섯);
  설계검토적기(폴더, 여섯, { 글: 'Fable: 봄', 누가: 'Fable', 현재ms: 지금 });
  const 딴자리 = 오류잡기(() => 옮겨(여섯, '설계중', { 글: '고친다', 본설계: A6 }));
  assert.equal(딴자리.코드, 2);
  assert.equal(딴자리.message, '--본설계는 유호님께 → 기획됨에 「보셨음:」을 적을 때만 쓴다(지금 유호님께 → 설계중). 유호님이 보신 설계의 지문을 밝히는 값이다');
  const 틀린꼴 = 오류잡기(() => 옮겨(여섯, '기획됨', { 유호님: '보셨음: 12-02 좋다', 본설계: 'ABCDEF' }));
  assert.equal(틀린꼴.코드, 2);
  assert.equal(틀린꼴.message, '--본설계는 유호님이 보신 설계의 지문(소문자 16진수 12자)이다: ABCDEF');
  const c = 실행(['상태', 여섯, '기획됨', '--누가', '오리진', '--유호님', '보셨음: 12-02 좋다', '--본설계', A6], 폴더);
  assert.equal(c.status, 0, c.stderr);
  assert.match(읽기(폴더, 여섯), new RegExp(`오리진: 기획됨 — 유호님 「보셨음: 12-02 좋다」 설계 「${A6}」 본설계 「${A6}」\\n$`));
  assert.equal(집히나(여섯), true);

  // ⑦ 크기 중간 · 작음은 설계중 → 기획됨에도 「보셨음」을 적을 수 있다(그 줄은 올림에 묶이지 않아 크기를 큼으로 올려도 집히지 않는다. 일곱째 판 시험).
  // 유호님께 → 기획됨은 크기와 상관없이 올린 설계 · 보신 설계 · 지금 설계를 댄다
  const 일곱 = '261202-PULSE-ask-mid';
  장쓰기(폴더, 일곱, { 크기: '중간', 상태: '설계중', 기록: ['- 2026-12-02 09:00 기획: 설계중'] });
  설계검토적기(폴더, 일곱, { 글: 'Fable: 봄', 누가: 'Fable', 현재ms: 지금 });
  assert.equal(옮겨(일곱, '기획됨', { 유호님: '보셨음: 계정 만듦' }).새상태, '기획됨');
  const 여덟 = '261202-PULSE-ask-mid-seen';
  장쓰기(폴더, 여덟, { 크기: '중간', 상태: '설계중', 기록: ['- 2026-12-02 09:00 기획: 설계중'] });
  옮겨(여덟, '유호님께', { 유호님: '차례: 결제 계정' });
  const 중간앞 = 지문지금(여덟);
  본문고치기(폴더, 여덟, ...결제);
  const 올린뒤바뀜 = `유호님께 올린 뒤 설계가 바뀌었다(올린 설계 ${중간앞}, 지금 ${지문지금(여덟)}). 바뀐 설계로 다시 올린다: 유호님께 → 설계중 → 유호님께로 다시 올린다`;
  assert.equal(오류잡기(() => 옮겨(여덟, '기획됨', { 유호님: '보셨음: 계정 만듦', 본설계: 중간앞 })).message, 올린뒤바뀜);
  assert.equal(오류잡기(() => 옮겨(여덟, '기획됨', { 유호님: '보셨음: 계정 만듦', 본설계: 지문지금(여덟) })).message, 올린뒤바뀜);
  assert.equal(오류잡기(() => 옮겨(여덟, '기획됨', { 유호님: '보셨음: 계정 만듦' })).message, 올린뒤바뀜);
});

test('구조: 이어받기 판정은 다음과 적기 --이어받음이 한 함수로 같게 답한다 — 머리의 유호님 칸을 「차례」로 덮은 큼 장과 점검에 걸린 이미 집은 장', (t) => {
  const 폴더 = 임시판(t);
  const 옮겨 = (id, 새상태, 값 = {}) => 판.상태옮기기({ 폴더, id, 새상태, 누가: '구현 · 1회차', 현재ms: 지금, ...값 });
  // 큼 장이 검수중으로 가며 「차례」를 적어 머리의 보셨음이 덮였다(예전에는 다음은 빼고 적기는 받았다)
  const 큼 = '261202-PULSE-big-turn';
  장쓰기(폴더, 큼, { 크기: '큼', 상태: '설계중', 기록: ['- 2026-12-02 09:00 기획: 설계중'] });
  설계검토적기(폴더, 큼, { 글: 'Fable: 봄', 누가: 'Fable', 현재ms: 지금 });
  옮겨(큼, '유호님께', { 유호님: '보일 것: 설계' });
  옮겨(큼, '기획됨', { 유호님: '보셨음: 12-02 좋다', 본설계: 지문() });
  옮겨(큼, '만드는중');
  옮겨(큼, '검수중', { 유호님: '차례: 결제 계정을 만들어 주신다' });
  assert.match(읽기(폴더, 큼), /\n- 유호님: 차례: 결제 계정을 만들어 주신다\n/);
  판.적기({ 폴더, id: 큼, 놓음: true, 글: '계정을 기다린다', 누가: '구현 · 1회차', 현재ms: 지금 });
  // 이미 집은 옛 장(만드는중 줄에 지문 없음)의 완료 조건을 「[예]」로 적어 점검에 걸렸다(예전에는 다음은 빼고 적기는 받았다)
  const 예 = '261202-LAB-yes-mark';
  장쓰기(폴더, 예, { 상태: '만드는중', 완료: ['- [예] 카드 7장', '- [예] 낯선 사람 시험 통과', '- [예] 원본 링크 붙음'], 기록: ['- 2026-12-02 08:00 구현: 만드는중'] });
  // 이 판이 집은 장에 「[예]」를 적으면 본문이 바뀐 것이라 둘 다 거절한다
  const 새예 = '261202-LAB-yes-new';
  장쓰기(폴더, 새예, { 기록: ['- 2026-12-02 08:00 기획: 기획됨'] });
  판.상태옮기기({ 폴더, id: 새예, 새상태: '만드는중', 누가: '구현 · 1회차', 현재ms: 한국시각('2026-12-02T08:30:00') });
  본문고치기(폴더, 새예, '- [ ] 카드 7장', '- [예] 카드 7장');

  const 다음답 = 판.다음({ 폴더, 수: 10, 현재ms: 지금 });
  const 판정 = (id) => {
    try {
      return { 받음: true, 알림: 판.적기({ 폴더, id, 이어받음: true, 글: '이어받음', 누가: '구현 · 2회차', 현재ms: 지금 }).알림 };
    } catch (e) {
      assert.ok(e instanceof 판.판오류, e.stack);
      return { 받음: false, 까닭: e.message };
    }
  };
  const 예까닭 = 판.장점검(판.장불러오기(path.join(폴더, `${예}.md`))).map((x) => `점검: ${x}`);
  assert.ok(예까닭.length, '「[예]」 장은 점검에 걸린다');
  for (const id of [큼, 예, 새예]) {
    const 나옴 = 다음답.장.find((x) => x.id === id);
    const 뺌 = 다음답.뺀것.find((x) => x.id === id);
    const 답 = 판정(id);
    assert.equal(Boolean(나옴), 답.받음, `${id}: 다음과 적기 --이어받음의 답이 다르다`);
    if (나옴) assert.deepEqual(나옴.알림, 답.알림, id);
    else assert.deepEqual(뺌.까닭, [답.까닭], id);
  }
  assert.ok(다음답.장.some((x) => x.id === 큼) && 다음답.장.some((x) => x.id === 예));
  assert.deepEqual(다음답.장.find((x) => x.id === 예).알림.slice(1), 예까닭, '점검은 이미 집은 장을 막지 않고 알린다');
  assert.match(다음답.뺀것.find((x) => x.id === 새예).까닭[0], 되돌림머리);
});

test('구조: 상태 … 반영됨 --미리는 반영 판정을 확인까지 끝까지 돌리고 쓰지 않으며, 검수중으로 옮길 때 묶음 이름에 넣을 slug를 알린다', (t) => {
  const 폴더 = 임시판(t);
  const id = '261202-LAB-quiz-pre';
  장쓰기(폴더, id, { 검수행: '고객 화면', 재는값: 화면재는값 });
  assert.equal(실행(['상태', id, '만드는중', '--누가', '구현'], 폴더).status, 0);
  // --미리는 반영됨으로 옮길 때만
  const 틀림 = 실행(['상태', id, '검수중', '--누가', '구현', '--미리'], 폴더);
  assert.equal(틀림.status, 2);
  assert.match(틀림.stderr, /--미리는 「상태 <id> 반영됨 …」에만 쓴다/);
  // 고객 화면 · 백엔드 장을 검수중으로 옮기면 묶음 이름에 넣을 이 장의 이름을 알린다(콘텐츠 장은 알리지 않는다)
  const 검수로 = 실행(['상태', id, '검수중', '--누가', '구현'], 폴더);
  assert.equal(검수로.status, 0, 검수로.stderr);
  assert.equal(검수로.stdout, `${id}: 만드는중 → 검수중\n검수 묶음 이름에는 이 장의 이름(quiz-pre)이 들어가야 한다(예: origin-${id}-a)\n`);
  장쓰기(폴더, '261202-LAB-video-pre', { 상태: '만드는중' });
  assert.equal(실행(['상태', '261202-LAB-video-pre', '검수중', '--누가', '구현'], 폴더).stdout, '261202-LAB-video-pre: 만드는중 → 검수중\n');

  const 기본 = ['상태', id, '반영됨', '--누가', '검수', '--검수', '첫 검수 통과', '--검수자', '카본 → Fable'];
  const 전 = 읽기(폴더, id);
  // 거절되는 경우마다 --미리와 실제 옮김이 같은 까닭(한 함수)을 낸다: 남의 묶음, 아무도 끝까지 읽지 않은 묶음, 확인을 못 지나는 묶음
  가짜묶음('ok-origin-261202-LAB-other-pre-a', '화면');
  가짜묶음('ok-origin-261202-LAB-quiz-pre-unread', '화면', { GPT: 한도답 });
  가짜묶음('origin-261202-LAB-quiz-pre-fails', '화면');
  for (const 묶음 of ['ok-origin-261202-LAB-other-pre-a', 'ok-origin-261202-LAB-quiz-pre-unread', 'origin-261202-LAB-quiz-pre-fails']) {
    const 미리 = 실행([...기본, '--검수묶음', 묶음, '--미리'], 폴더);
    assert.equal(미리.status, 3, `${묶음}: ${미리.stdout}${미리.stderr}`);
    const 진짜 = 실행([...기본, '--검수묶음', 묶음], 폴더);
    assert.equal(진짜.status, 3, 묶음);
    assert.equal(미리.stderr, 진짜.stderr, 묶음);
    assert.equal(읽기(폴더, id), 전, 묶음);
  }
  // 통과하면 「반영할 수 있다」와 종료 0, 장은 그대로이고 확인은 한 번 돈다. 그 뒤 실제 옮김도 된다
  const 묶음 = 'ok-origin-261202-LAB-quiz-pre-a';
  가짜묶음(묶음, '화면');
  const 확인전 = 불린확인([묶음]).length;
  const 됨 = 실행([...기본, '--검수묶음', 묶음, '--미리'], 폴더);
  assert.equal(됨.status, 0, 됨.stderr);
  assert.equal(됨.stdout, `${id}: 반영할 수 있다(검수중 → 반영됨, 아무것도 쓰지 않았다)\n`);
  assert.equal(읽기(폴더, id), 전);
  assert.equal(불린확인([묶음]).length, 확인전 + 1);
  assert.deepEqual(fs.readdirSync(폴더).filter((f) => !f.endsWith('.md')), [], '잠금 파일을 만들지 않는다');
  assert.equal(판.상태옮기기({ 폴더, id, 새상태: '반영됨', 누가: '검수', 검수: '첫 검수 통과', 검수자: '카본 → Fable', 검수묶음: 묶음, 현재ms: 지금, 미리: true }).미리, true);
  assert.equal(실행([...기본, '--검수묶음', 묶음], 폴더).status, 0);

  // 「고객 화면 + 백엔드」 장의 백엔드 묶음이 한도로 생략됐으면 내보내기 전에 --미리가 막는다(예전에는 내보낸 뒤에야 거절됐다)
  const 둘 = '261202-LAB-both-pre';
  장쓰기(폴더, 둘, { 상태: '검수중', 검수행: '고객 화면 + 백엔드', 재는값: 화면재는값 });
  가짜묶음('ok-origin-261202-LAB-both-pre-a', '화면');
  가짜묶음('ok-origin-261202-LAB-both-pre-b', '백엔드', { GPT: 한도답 });
  const 둘미리 = 실행(['상태', 둘, '반영됨', '--누가', '검수', '--검수', '첫 검수 통과', '--검수자', '카본', '--검수묶음', 'ok-origin-261202-LAB-both-pre-a, ok-origin-261202-LAB-both-pre-b', '--미리'], 폴더);
  assert.equal(둘미리.status, 3);
  assert.match(둘미리.stderr, /^거절: 검수묶음 「ok-origin-261202-LAB-both-pre-b」은 끝까지 읽은 검수자가 없다\(필수 검수가 한도로 생략됐다\)/);
  // 쓰는 법에도 보인다
  assert.match(실행(['모르는명령'], 폴더).stderr, /\[--유호님 "<값>"\] \[--본설계 <보신 설계 지문>\] \[--미리\]\n {4}\(--미리는 반영됨으로 옮길 때만/);
});

test('구조: 판 도구가 들고 있는 한도 생략 문장은 tools/lib/검수증명.mjs의 값과 같다(다르면 한도로 생략된 정직한 장이 조용히 거절된다)', async () => {
  const { pathToFileURL } = require('node:url');
  const 증명 = await import(pathToFileURL(path.join(__dirname, '..', 'tools', 'lib', '검수증명.mjs')).href);
  assert.equal(typeof 증명.GPT한도생략문장, 'string');
  assert.equal(판.GPT한도생략문장, 증명.GPT한도생략문장);
  assert.ok(한도답.차단증거.원문.startsWith(판.GPT한도생략문장), '시험의 한도 답도 같은 문장으로 시작한다');
});

// ── 12-03 GPT 넷째 판 검수(GA1 · GA2 · GA3 · GA4 · GA5 · GA7) 고침 ─────────────

test('넷째 판(GA1): --미리는 확인이 도는 사이 다른 회차가 장을 설계중으로 옮기면 확인 뒤 다시 읽어 종료 3으로 거절한다(실제 반영 명령과 같은 답)', (t) => {
  const 폴더 = 임시판(t);
  const id = '261202-LAB-race-pre';
  장쓰기(폴더, id, { 검수행: '고객 화면', 재는값: 화면재는값 });
  판.상태옮기기({ 폴더, id, 새상태: '만드는중', 누가: '구현 · 1회차', 현재ms: 지금 });
  판.상태옮기기({ 폴더, id, 새상태: '검수중', 누가: '구현 · 1회차', 현재ms: 지금 });
  const 묶음 = `origin-${id}-a`;
  가짜묶음(묶음, '화면');
  // 확인 프로그램 자리에 둘 가짜: 확인이 도는 동안 다른 회차가 이 장을 검수중 → 설계중으로 옮기고, 확인 자체는 지난다
  const 옮기는확인 = path.join(기본임시, '옮기는확인.js');
  fs.writeFileSync(옮기는확인, [
    "const { spawnSync } = require('node:child_process');",
    `const r = spawnSync(process.execPath, [${JSON.stringify(도구)}, '상태', ${JSON.stringify(id)}, '설계중', '--누가', '구현 · 2회차', '--검수', '통과 못 함', '--검수자', '카본', '--글', '확인 도는 사이 되돌림'], { encoding: 'utf8' });`,
    "if (r.status !== 0) { console.log(JSON.stringify({ 통과: false, 사유: ['옮기지 못함: ' + r.stderr] })); process.exit(1); }",
    "console.log(JSON.stringify({ 통과: true, 사유: [] }));",
  ].join('\n'));
  const 명령 = ['상태', id, '반영됨', '--누가', '검수', '--검수', '첫 검수 통과', '--검수자', '카본 → Fable', '--검수묶음', 묶음];
  const 전 = 읽기(폴더, id);
  // 예전에는 잠그기 전에 읽은 장(검수중)으로만 판정해 「반영할 수 있다」 종료 0을 냈다
  const 미리 = 실행([...명령, '--미리'], 폴더, { SYNK_ORIGIN_BOARD_REVIEW_CHECK: 옮기는확인 });
  assert.equal(미리.status, 3, `${미리.stdout}${미리.stderr}`);
  assert.equal(미리.stdout, '');
  assert.match(미리.stderr, /^거절: 설계중 → 반영됨는 허용된 옮김이 아니다/);
  // 장은 다른 회차가 옮긴 그대로다(--미리는 쓰지 않고 잠금도 남기지 않는다)
  const 후 = 읽기(폴더, id);
  assert.match(후, /\n- 상태: 설계중\n/);
  assert.ok(후.endsWith('- 2026-12-02 12:00 구현 · 2회차: 설계중 — 검수 「통과 못 함」 검수자 「카본」 글: 확인 도는 사이 되돌림\n'), 후);
  assert.equal(후.split('\n').length, 전.split('\n').length + 1, '다른 회차의 한 줄만 늘었다');
  assert.deepEqual(fs.readdirSync(폴더).filter((f) => !f.endsWith('.md')), []);
  // 실제 반영 명령도 같은 자리에서 같은 까닭으로 거절한다
  fs.writeFileSync(path.join(폴더, `${id}.md`), 전);
  const 진짜 = 실행(명령, 폴더, { SYNK_ORIGIN_BOARD_REVIEW_CHECK: 옮기는확인 });
  assert.equal(진짜.status, 3, `${진짜.stdout}${진짜.stderr}`);
  assert.equal(진짜.stderr, 미리.stderr);
});

test('넷째 판(GA2): 유호님께 → 기획됨은 크기와 상관없이 이번 명령의 --유호님 「보셨음:」만 받고, 유호님께로 올릴 때는 보일 것 · 차례가 있어야 한다(머리에 남은 옛 보셨음은 받지 않는다)', (t) => {
  const 폴더 = 임시판(t);
  const 옮겨 = (id, 새상태, 값 = {}) => 판.상태옮기기({ 폴더, id, 새상태, 누가: '오리진', 현재ms: 지금, ...값 });
  // 보셨던 큼 장을 설계중으로 되돌려 설계를 바꿨다(머리에 옛 「보셨음:」이 남는다)
  const id = '261202-PULSE-big-old-seen';
  장쓰기(폴더, id, { 크기: '큼', 상태: '설계중', 기록: ['- 2026-12-02 09:00 기획: 설계중 — 새로 만듦'] });
  설계검토적기(폴더, id, { 글: 'Fable: 봄', 누가: 'Fable', 현재ms: 지금 });
  옮겨(id, '유호님께', { 유호님: '보일 것: 가입 설계' });
  옮겨(id, '기획됨', { 유호님: '보셨음: 12-01 좋다', 본설계: 지문() });
  옮겨(id, '만드는중');
  옮겨(id, '설계중', { 글: '결제를 더한다' });
  본문고치기(폴더, id, '- 하루 한 장면 카드\n', '- 하루 한 장면 카드와 결제\n');
  설계검토적기(폴더, id, { 글: 'Fable: 결제 봄', 누가: 'Fable', 현재ms: 지금 });
  assert.match(읽기(폴더, id), /\n- 유호님: 보셨음: 12-01 좋다\n/);
  const 전 = 읽기(폴더, id);
  // ① --유호님 없이 유호님께로 올리면 머리의 옛 보셨음 때문에 거절하고, 무엇을 보여 드릴지 적으라고 알린다
  const 없이 = 오류잡기(() => 옮겨(id, '유호님께'));
  assert.equal(없이.코드, 3);
  assert.equal(없이.message, '유호님께로 올릴 때는 유호님 칸이 「보일 것: …」이나 「차례: …」여야 한다(지금 보셨음: 12-01 좋다). 머리에 남은 「보셨음:」은 지금 올리는 설계를 보신 것이 아니다. 무엇을 보여 드릴지 --유호님 "보일 것: <한 줄>"로 적는다');
  // ② --유호님에 보셨음을 줘도 거절한다
  assert.match(오류잡기(() => 옮겨(id, '유호님께', { 유호님: '보셨음: 12-02 결제도 좋다' })).message, /^유호님께로 올릴 때는 --유호님에 「보셨음:」을 적지 않는다/);
  assert.equal(읽기(폴더, id), 전);
  // ③ 보일 것을 적어 올린 뒤, 기획됨으로 갈 때는 이번 명령의 보셨음이 있어야 하고 그 줄에 지금 설계의 지문이 적힌다
  옮겨(id, '유호님께', { 유호님: '보일 것: 결제를 더한 설계' });
  assert.equal(오류잡기(() => 옮겨(id, '기획됨')).message, '유호님께 → 기획됨은 이번 명령에 --유호님 "보셨음: <날짜 · 요지>"를 줘야 한다. 머리에 남은 값은 받지 않는다(설계를 바꾸기 전에 보신 값일 수 있다). 유호님이 지금 올린 설계를 보신 뒤에 적는다');
  const 바뀐지문 = 판.설계지문(판.장불러오기(path.join(폴더, `${id}.md`)));
  assert.ok(옮겨(id, '기획됨', { 유호님: '보셨음: 12-02 결제도 좋다', 본설계: 바뀐지문 }).기록줄.endsWith(`기획됨 — 유호님 「보셨음: 12-02 결제도 좋다」 설계 「${바뀐지문}」 본설계 「${바뀐지문}」`));
  assert.ok(판.다음({ 폴더, 수: 10, 현재ms: 지금 }).장.some((x) => x.id === id));

  // 옛 도구로 올려 머리에 옛 보셨음이 남은 채 유호님께에 있는 장: 예전에는 --유호님 없이 기획됨으로 가며 옛 보셨음을 새 지문과 함께 적어 집혔다
  const 옛 = '261202-PULSE-big-legacy-ask';
  장쓰기(폴더, 옛, { 크기: '큼', 상태: '유호님께', 유호님: '보셨음: 12-01 좋다', 기록: [`- 2026-12-02 09:00 기획: 유호님께 — 설계 「${지문()}」`] });
  const 옛전 = 읽기(폴더, 옛);
  const c = 실행(['상태', 옛, '기획됨', '--누가', '오리진'], 폴더);
  assert.equal(c.status, 3);
  assert.match(c.stderr, /^거절: 유호님께 → 기획됨은 이번 명령에 --유호님 "보셨음: <날짜 · 요지>"를 줘야 한다/);
  assert.equal(읽기(폴더, 옛), 옛전);
  // 크기와 상관없다(작음 · 중간도 이번 명령의 보셨음만 받는다)
  for (const [작, 크기] of [['261202-PULSE-ask-small', '작음'], ['261202-PULSE-ask-mid', '중간']]) {
    장쓰기(폴더, 작, { 크기, 상태: '유호님께', 유호님: '보셨음: 12-01 좋다', 기록: [`- 2026-12-02 09:00 기획: 유호님께 — 설계 「${지문()}」`] });
    assert.equal(거절코드(() => 옮겨(작, '기획됨')), 3, 크기);
    assert.equal(옮겨(작, '기획됨', { 유호님: '보셨음: 12-02 계정 만듦', 본설계: 지문() }).새상태, '기획됨', 크기);
  }
  // 머리가 비었거나 옛 꼴 「다시 보여 드릴 것(…)」이면 유호님께로 올릴 때 적어야 하고, 머리에 이미 보일 것 · 차례가 있으면 그대로 올린다
  장쓰기(폴더, '261202-PULSE-ask-empty', { 상태: '설계중' });
  assert.match(오류잡기(() => 옮겨('261202-PULSE-ask-empty', '유호님께')).message, /\(지금 비어 있음\)/);
  assert.equal(옮겨('261202-PULSE-ask-empty', '유호님께', { 유호님: '차례: 결제 계정' }).새상태, '유호님께');
  장쓰기(폴더, '261202-PULSE-ask-old-form', { 상태: '설계중', 유호님: '다시 보여 드릴 것(되돌림 전: 보셨음: 12-01 좋다)' });
  assert.equal(거절코드(() => 옮겨('261202-PULSE-ask-old-form', '유호님께')), 3);
  장쓰기(폴더, '261202-PULSE-ask-head', { 상태: '설계중', 유호님: '보일 것: 시안 둘' });
  assert.equal(옮겨('261202-PULSE-ask-head', '유호님께').새상태, '유호님께');
});

test('넷째 판(GA3): 표준 꼴(origin-<날짜>-<부서>-<나머지>) 묶음 이름은 날짜 · 부서 · slug까지 이 장의 것이어야 하고, 표준 꼴이 아닌 이름은 지금처럼 slug가 들어 있으면 받는다', (t) => {
  const 폴더 = 임시판(t);
  // 이름 판정만 보려고 확인은 늘 지나게 둔다
  const 늘통과 = path.join(기본임시, '늘통과확인.js');
  fs.writeFileSync(늘통과, "console.log(JSON.stringify({ 통과: true, 사유: [] }));\n");
  const 미리 = (id, 이름) => 실행(['상태', id, '반영됨', '--누가', '검수', '--검수', '첫 검수 통과', '--검수자', '카본 → Fable', '--검수묶음', 이름, '--미리'], 폴더, { SYNK_ORIGIN_BOARD_REVIEW_CHECK: 늘통과 });
  const 남의글 = (id, 이름) => `거절: 검수묶음 「${이름}」은 표준 꼴(origin-<날짜>-<부서>-<이름>) 이름인데 이 장(${id})의 것이 아니다. 다른 장의 묶음으로 보인다. 묶음은 origin-${id}-<a,b,…> 꼴의 이름으로 준비한다`;
  // slug가 표준 이름의 고정 접두어와 같은 장(origin): 예전에는 남의 표준 이름도 「origin-」만으로 slug를 품어 지나갔다
  const id = '261202-LAB-origin';
  장쓰기(폴더, id, { 상태: '검수중', 검수행: '고객 화면', 재는값: 화면재는값 });
  const 남의경로 = path.join(가짜검수뿌리, 'origin-261202-LAB-other-card-b');
  for (const 이름 of ['origin-261202-LAB-other-card-a', 'origin-261201-LAB-origin-a', 'origin-261202-SHIFT-origin-a', 'origin-261202-LAB-originals-a', 남의경로]) {
    가짜묶음(path.basename(이름), '화면');
    const c = 미리(id, 이름);
    assert.equal(c.status, 3, `${이름}: ${c.stdout}${c.stderr}`);
    assert.equal(c.stderr.trim(), 남의글(id, 이름), 이름);
  }
  // 이 장의 표준 이름(대소문자 무시, 끝 이름이 slug 그대로이거나 「slug-」로 이어짐)과, 표준 꼴이 아니고 slug가 든 이름은 지난다
  for (const 이름 of ['origin-261202-LAB-origin-a', 'origin-261202-LAB-origin', 'ORIGIN-261202-lab-Origin-B', 'gpt-review-origin-20261202-r3']) {
    가짜묶음(이름, '화면');
    const c = 미리(id, 이름);
    assert.equal(c.status, 0, `${이름}: ${c.stderr}`);
    assert.equal(c.stdout, `${id}: 반영할 수 있다(검수중 → 반영됨, 아무것도 쓰지 않았다)\n`, 이름);
  }
  // 부서가 전체인 장도 같다
  const 전체 = '261202-전체-board';
  장쓰기(폴더, 전체, { 상태: '검수중', 검수행: '백엔드' });
  가짜묶음('origin-261202-전체-board-a', '백엔드');
  가짜묶음('origin-261202-전체-boardwalk-a', '백엔드');
  assert.equal(미리(전체, 'origin-261202-전체-board-a').status, 0);
  assert.equal(미리(전체, 'origin-261202-전체-boardwalk-a').stderr.trim(), 남의글(전체, 'origin-261202-전체-boardwalk-a'));
});

test('넷째 판(GA4): 만드는중으로 돌아가는 옮김은 --다시와 --글이 있어야 하고, 늦은 회차의 집기 명령은 두 경우를 가려 알리며 거절한다(--다시를 다른 옮김에 주면 종료 2)', (t) => {
  const 폴더 = 임시판(t);
  const id = '261202-LAB-two-picks';
  장쓰기(폴더, id);
  // 두 회차가 다음으로 같은 장을 골랐고, 첫 회차가 집어 검수중까지 옮겼다
  assert.deepEqual(판.다음({ 폴더, 수: 1, 현재ms: 지금 }).장.map((x) => x.id), [id]);
  판.상태옮기기({ 폴더, id, 새상태: '만드는중', 누가: '구현 · 1회차', 현재ms: 지금 });
  판.상태옮기기({ 폴더, id, 새상태: '검수중', 누가: '구현 · 1회차', 현재ms: 지금 });
  const 전 = 읽기(폴더, id);
  // 둘째 회차의 집기 명령: 예전에는 검수중 → 만드는중(검수 지적을 고치러 돌아감)으로 받아들였다
  const 늦음 = 실행(['상태', id, '만드는중', '--누가', '구현 · 2회차'], 폴더);
  assert.equal(늦음.status, 3);
  assert.equal(늦음.stderr.trim(), '거절: 검수중 → 만드는중은 검수 지적을 고치러 돌아가는 옮김이라 --다시와 --글이 있어야 한다. 검수 지적을 고치러 돌아가는 것이면 --다시 --글 "<고칠 것>"을 붙인다. 새로 집으려던 것이면 이 장은 이미 다른 회차가 집어 검수중이다. 이 장에 손대지 않고 다음 --수 1을 다시 돌린다');
  // --다시만 있고 --글이 없어도 거절한다
  const 글없음 = 실행(['상태', id, '만드는중', '--누가', '구현 · 1회차', '--다시'], 폴더);
  assert.equal(글없음.status, 3);
  assert.equal(글없음.stderr.trim(), '거절: 검수중 → 만드는중(--다시)은 --글로 고칠 것을 적어야 한다');
  assert.equal(읽기(폴더, id), 전);
  // 검수 지적을 고치러 돌아가는 것은 --다시 --글로 된다
  const 돌아감 = 실행(['상태', id, '만드는중', '--누가', '구현 · 1회차', '--다시', '--글', '카본 지적: 390 너비에서 버튼이 잘림'], 폴더);
  assert.equal(돌아감.status, 0, 돌아감.stderr);
  assert.ok(읽기(폴더, id).endsWith(`구현 · 1회차: 만드는중 — 설계 「${지문()}」 글: 카본 지적: 390 너비에서 버튼이 잘림\n`));
  // 반영됨 → 만드는중(반영 뒤 지적)도 같다
  판.상태옮기기({ 폴더, id, 새상태: '검수중', 누가: '구현 · 1회차', 현재ms: 지금 });
  판.상태옮기기({ 폴더, id, 새상태: '반영됨', 누가: '검수', 검수: '고쳐서 통과(1회)', 검수자: 'Fable 마감작업', 현재ms: 지금 });
  const 반영뒤 = 오류잡기(() => 판.상태옮기기({ 폴더, id, 새상태: '만드는중', 누가: '구현 · 3회차', 현재ms: 지금 }));
  assert.equal(반영뒤.코드, 3);
  assert.match(반영뒤.message, /^반영됨 → 만드는중은 반영 뒤 지적을 고치러 돌아가는 옮김이라 --다시와 --글이 있어야 한다\. .* 새로 집으려던 것이면 이 장은 이미 다른 회차가 집어 반영됨이다\./);
  assert.equal(판.상태옮기기({ 폴더, id, 새상태: '만드는중', 누가: '회고', 다시: true, 글: '유호님 지적(까닭: 못 봄): 자막이 얼굴을 가림', 현재ms: 지금 }).새상태, '만드는중');
  assert.equal(판.숫자({ 폴더, 현재ms: 지금 }).검수.다시지적옮김, 1);
  // --다시를 그 밖의 옮김에 주면 쓰는 법이 틀린 것(종료 2)이고 장을 건드리지 않는다
  const 새장 = '261202-LAB-fresh-pick';
  장쓰기(폴더, 새장);
  const 새전 = 읽기(폴더, 새장);
  const 틀림 = 오류잡기(() => 판.상태옮기기({ 폴더, id: 새장, 새상태: '만드는중', 누가: '구현', 다시: true, 글: 'x', 현재ms: 지금 }));
  assert.deepEqual([틀림.코드, 틀림.message], [2, '--다시는 검수중 · 반영됨에서 만드는중으로 돌아갈 때만 쓴다(지금 기획됨 → 만드는중). 새로 집을 때는 붙이지 않는다']);
  assert.equal(읽기(폴더, 새장), 새전);
  const 만드는전 = 읽기(폴더, id);
  const c = 실행(['상태', id, '검수중', '--누가', '구현', '--다시'], 폴더);
  assert.equal(c.status, 2);
  assert.match(c.stderr, /^--다시는 검수중 · 반영됨에서 만드는중으로 돌아갈 때만 쓴다\(지금 만드는중 → 검수중\)/);
  assert.equal(읽기(폴더, id), 만드는전);
  // 쓰는 법에도 보인다
  assert.match(실행(['모르는명령'], 폴더).stderr, /\[--글 "<한 줄>"\] \[--다시\][\s\S]*\(--다시는 검수중 · 반영됨에서 만드는중으로 돌아갈 때만/);
});

test('넷째 판(GA5): 넷째 판 전에 집은 옛 장은 설계 검토 지문이 지금과 달라도(셋째 판은 완료 표시까지 셌다) 막지 않고 두 지문을 알리며, 같으면 조용히 지나간다', (t) => {
  const 폴더 = 임시판(t);
  // 집은 줄(만드는중)에 지문이 없고, 설계검토 줄에는 셋째 판이 [x]까지 넣어 센 지문(지금 지문과 다르다)이 있는 중간 장
  const 셋째판지문 = 'aaaaaaaaaaaa';
  const 옛장 = (id, 검토지문) => 장쓰기(폴더, id, { 크기: '중간', 상태: '만드는중', 기록: [
    '- 2026-12-01 09:00 기획: 기획됨',
    `- 2026-12-01 09:30 Fable: 설계검토 — 설계 「${검토지문}」 글: Fable: 봄`,
    '- 2026-12-01 10:00 구현 · 1회차: 만드는중',
  ] });
  const 지금지문 = 지문({ 크기: '중간' });
  assert.notEqual(지금지문, 셋째판지문);
  const 알림글 = `집을 때의 설계 지문이 기록에 없는 장이다(이 판 전에 집은 장). 막지 않고 지나간다(검토한 설계 ${셋째판지문}, 지금 설계 ${지금지문})`;
  const 다름 = '261201-PULSE-old-mid-drift';
  옛장(다름, 셋째판지문);
  // 다음은 이어받기로 내고(예전에는 「집은 뒤 장의 본문이 바뀌었다(검토한 설계 …)」로 뺐다) 두 지문을 알린다
  const r = 판.다음({ 폴더, 수: 10, 현재ms: 지금 });
  assert.deepEqual(r.장.map((x) => [x.id, x.이어받기, x.알림]), [[다름, true, [알림글]]]);
  assert.deepEqual(r.뺀것, []);
  // 적기 --이어받음 · --놓음, 만드는중 → 검수중, 검수중 → 반영됨이 모두 지나가며 같은 알림을 낸다
  assert.deepEqual(판.적기({ 폴더, id: 다름, 이어받음: true, 글: '이어받음', 누가: '구현 · 2회차', 현재ms: 지금 }).알림, [알림글]);
  assert.deepEqual(판.적기({ 폴더, id: 다름, 놓음: true, 글: '한도로 멈춤', 누가: '구현 · 2회차', 현재ms: 지금 }).알림, [알림글]);
  const 검수로 = 실행(['상태', 다름, '검수중', '--누가', '구현 · 3회차'], 폴더);
  assert.equal(검수로.status, 0, 검수로.stderr);
  assert.equal(검수로.stderr.trim(), `알림: ${알림글}`);
  assert.deepEqual(판.상태옮기기({ 폴더, id: 다름, 새상태: '반영됨', 누가: '검수', 검수: '첫 검수 통과', 검수자: 'Fable 마감작업', 현재ms: 지금 }).알림, [알림글]);
  // 검토 지문이 지금 지문과 같은 옛 장은 알림 없이 지나간다
  const 같음 = '261201-PULSE-old-mid-same';
  옛장(같음, 지금지문);
  const 같은답 = 판.다음({ 폴더, 수: 10, 현재ms: 지금 }).장.find((x) => x.id === 같음);
  assert.deepEqual([같은답.이어받기, 같은답.알림], [true, []]);
  assert.deepEqual(판.적기({ 폴더, id: 같음, 놓음: true, 글: '멈춤', 현재ms: 지금 }).알림, []);
  const 조용 = 실행(['상태', 같음, '검수중', '--누가', '구현'], 폴더);
  assert.equal(조용.status, 0, 조용.stderr);
  assert.equal(조용.stderr, '');
});

test('넷째 판(GA7): 다음의 뺀 장은 글 출력과 --json 모두 상태를 함께 보인다(구현 0단계가 만드는중 · 검수중인 뺀 장을 가린다)', (t) => {
  const 폴더 = 임시판(t);
  // 집지 못하는 기획됨(큼, 보신 기록 없음)과, 집은 뒤 본문이 바뀐 채 놓인 만드는중 · 검수중
  장쓰기(폴더, '261202-PULSE-big-unseen', { 크기: '큼' });
  for (const [id, 상태] of [['261202-LAB-drift-build', '만드는중'], ['261202-LAB-drift-review', '검수중']]) {
    장쓰기(폴더, id, { 상태, 기록: [
      `- 2026-12-02 08:00 구현 · 1회차: 만드는중 — 설계 「${지문()}」`,
      ...(상태 === '검수중' ? ['- 2026-12-02 08:30 구현 · 1회차: 검수중'] : []),
      '- 2026-12-02 08:40 구현 · 1회차: 놓음 — 한도로 멈춤',
    ] });
    본문고치기(폴더, id, '- 하루 한 장면 카드\n', '- 하루 두 장면 카드\n');
  }
  const 기대 = [['261202-LAB-drift-build', '만드는중'], ['261202-LAB-drift-review', '검수중'], ['261202-PULSE-big-unseen', '기획됨']];
  const j = 실행(['다음', '--수', '1', '--json'], 폴더);
  assert.equal(j.status, 0, j.stderr);
  assert.deepEqual(JSON.parse(j.stdout).뺀것.map((x) => [x.id, x.상태]).sort(), 기대);
  const 글 = 실행(['다음', '--수', '1'], 폴더);
  assert.equal(글.status, 0, 글.stderr);
  assert.match(글.stdout, /^집을 장 없음\n뺀 장 3개\n/);
  const 줄 = 글.stdout.split('\n').filter((l) => l.startsWith('  '));
  assert.deepEqual(줄.map((l) => /^ {2}([^(]+)\(([^)]+)\): \S/.exec(l).slice(1, 3)).sort(), 기대);
});

// ── 12-03 일곱째 판(.tmp/검수/origin-roles-20261203-f 지적표 GA1 · GA2) ─────────
// 「보셨음」은 크기와 상관없이 한 식으로만 받는다: 올린 설계의 지문 = 적는 쪽이 밝힌 보신 설계의 지문(--본설계) = 지금 설계의 지문.
// 집을 때는 「보셨음」 줄이 그 식을 지나 적힌 줄(유호님께 → 기획됨, 올린 줄과 같은 지문)인지를 기록만으로 본다.

test('일곱째 판(GA1): A를 올리고 B로 고쳐 올려 승인받은 뒤 C로 고쳐 올린 장에 A의 늦은 답을 적으면, 지문 없이는 올림 셋을 보이며 거절하고 A면 거절하고 C면 받는다', (t) => {
  const 폴더 = 임시판(t);
  const id = '261202-PULSE-late-answer';
  const 옮겨 = (새상태, 값 = {}) => 판.상태옮기기({ 폴더, id, 새상태, 누가: '오리진', 현재ms: 지금, ...값 });
  const 지문지금 = () => 판.설계지문(판.장불러오기(path.join(폴더, `${id}.md`)));
  장쓰기(폴더, id, { 크기: '큼', 상태: '설계중', 기록: ['- 2026-12-02 09:00 기획: 설계중 — 새로 만듦'] });
  // A를 올리고 답을 기다리는 사이 B로 고쳐 다시 올렸다
  옮겨('유호님께', { 유호님: '보일 것: 가입 설계' });
  const A = 지문지금();
  옮겨('설계중', { 글: '결제를 더한다' });
  본문고치기(폴더, id, '- 하루 한 장면 카드\n', '- 하루 한 장면 카드와 결제\n');
  옮겨('유호님께', { 유호님: '보일 것: 결제를 더한 설계' });
  const B = 지문지금();
  // B를 보셨다고 밝혀 승인받았다
  옮겨('기획됨', { 유호님: '보셨음: 12-02 결제 좋다', 본설계: B });
  // 그 뒤 C로 고쳐 또 올렸다
  옮겨('설계중', { 글: '광고를 뺀다고 적는다' });
  본문고치기(폴더, id, '- 문법 해설 긴 글', '- 문법 해설 긴 글과 광고');
  옮겨('유호님께', { 유호님: '보일 것: 광고를 뺀 설계' });
  const C = 지문지금();
  assert.equal(new Set([A, B, C]).size, 3);
  const 올린뒤 = 읽기(폴더, id);
  // A에 대한 늦은 답을 지문 없이 적으면 거절하고 올림 셋과 지금 설계를 보인다(여섯째 판은 답 없는 올림이 C 하나라 C의 승인으로 받았다)
  const 없이 = 오류잡기(() => 옮겨('기획됨', { 유호님: '보셨음: 12-02 가입 좋다' }));
  assert.equal(없이.코드, 3);
  assert.equal(없이.message, 본설계없음글(`2026-12-02 12:00 오리진 「${A}」 답 없음, 2026-12-02 12:00 오리진 「${B}」 보셨음 받음, 2026-12-02 12:00 오리진 「${C}」 답 없음`, C));
  // 명령 줄도 같은 글로 거절한다
  const c = 실행(['상태', id, '기획됨', '--누가', '오리진', '--유호님', '보셨음: 12-02 가입 좋다'], 폴더);
  assert.equal(c.status, 3);
  assert.equal(c.stderr.trim(), `거절: ${없이.message}`);
  // 보신 설계가 A라고 밝히면 지금 설계와 달라 거절한다. 앞서 승인받은 B를 밝혀도 같다
  for (const 본 of [A, B]) {
    const e = 오류잡기(() => 옮겨('기획됨', { 유호님: '보셨음: 12-02 가입 좋다', 본설계: 본 }));
    assert.deepEqual([e.코드, e.message], [3, `유호님이 보신 설계(${본})가 지금 설계(${C})와 다르다. 「보셨음:」은 지금 설계를 보여 드린 뒤에 적는다`]);
  }
  assert.equal(읽기(폴더, id), 올린뒤, '거절한 옮김은 장을 건드리지 않는다');
  // C를 보신 답이면 받고, 설계 검토를 받으면 집힌다
  assert.ok(옮겨('기획됨', { 유호님: '보셨음: 12-03 광고 빼서 좋다', 본설계: C }).기록줄.endsWith(`기획됨 — 유호님 「보셨음: 12-03 광고 빼서 좋다」 설계 「${C}」 본설계 「${C}」`));
  설계검토적기(폴더, id, { 글: 'Fable: 봄', 누가: 'Fable', 현재ms: 지금 });
  assert.deepEqual(판.다음({ 폴더, 수: 10, 현재ms: 지금 }).장.map((x) => x.id), [id]);
});

test('일곱째 판(GA2): 집을 때 「보셨음」 줄이 올린 설계에 묶여 적혔는지 기록으로 본다 — 중간 장에서 올린 뒤 본문을 바꾸고 답을 적는 길, 그렇게 적힌 옛 줄을 큼으로 올려 집는 길, 올림 없이 적힌 옛 줄이 모두 막힌다', (t) => {
  const 폴더 = 임시판(t);
  const 지문지금 = (id) => 판.설계지문(판.장불러오기(path.join(폴더, `${id}.md`)));
  const 옮겨 = (id, 새상태, 값 = {}) => 판.상태옮기기({ 폴더, id, 새상태, 누가: '오리진', 현재ms: 지금, ...값 });
  const 결제 = ['- 하루 한 장면 카드\n', '- 하루 한 장면 카드와 결제\n'];
  const 크게 = (id) => 본문고치기(폴더, id, '- 크기: 중간\n', '- 크기: 큼\n');
  const A = 지문();
  const B = 지문({ 만들것: ['- 하루 한 장면 카드와 결제'] });
  assert.notEqual(A, B);
  const 묶임글 = (줄, 올린, 본) => `「보셨음:」 줄(${줄})이 유호님께 올린 설계에 묶여 있지 않다(올린 설계 ${올린}, 보셨음 줄의 설계 ${본}). `
    + '「보셨음:」은 유호님께 → 기획됨에서 올린 설계와 같은 지문으로 적힌 줄만 받는다. 유호님께 다시 올린다';
  const 뺀까닭 = (id) => {
    const r = 판.다음({ 폴더, 수: 20, 현재ms: 지금 });
    assert.ok(!r.장.some((x) => x.id === id), `${id}가 집혔다`);
    return r.뺀것.find((x) => x.id === id).까닭;
  };
  const 집기막힘 = (id, 까닭) => {
    assert.deepEqual(뺀까닭(id), [까닭], id);
    const e = 오류잡기(() => 판.상태옮기기({ 폴더, id, 새상태: '만드는중', 누가: '구현', 현재ms: 지금 }));
    assert.deepEqual([e.코드, e.message], [3, `크기 큼인 장은 유호님이 지금 설계를 보셨어야 만드는중으로 간다: ${까닭}`], id);
  };

  // (가) 중간 장에서 A를 올린 뒤 본문을 B로 바꾸고 답을 적으면, 지문을 주든 안 주든 거절한다(여섯째 판은 중간을 대 보지 않아 B의 지문이 적혔다)
  const 가 = '261202-PULSE-mid-swap';
  장쓰기(폴더, 가, { 크기: '중간', 상태: '설계중', 기록: ['- 2026-12-02 09:00 기획: 설계중 — 새로 만듦'] });
  옮겨(가, '유호님께', { 유호님: '보일 것: 가입 설계' });
  본문고치기(폴더, 가, ...결제);
  assert.equal(지문지금(가), B);
  설계검토적기(폴더, 가, { 글: 'Fable: 결제 봄', 누가: 'Fable', 현재ms: 지금 });
  const 바뀜 = `유호님께 올린 뒤 설계가 바뀌었다(올린 설계 ${A}, 지금 ${B}). 바뀐 설계로 다시 올린다: 유호님께 → 설계중 → 유호님께로 다시 올린다`;
  const 전 = 읽기(폴더, 가);
  for (const 본설계 of [undefined, A, B]) {
    const e = 오류잡기(() => 옮겨(가, '기획됨', { 유호님: '보셨음: 12-02 좋다', 본설계 }));
    assert.deepEqual([e.코드, e.message], [3, 바뀜], String(본설계));
  }
  assert.equal(읽기(폴더, 가), 전);

  // (가)의 옛 줄: 여섯째 판이 중간 장에 그렇게 적어 둔 줄(올림 A, 「보셨음」 B). 중간인 채로는 집히지만, 크기를 큼으로 올리면 집히지 않는다
  const 옛가 = '261202-PULSE-mid-old-swap';
  장쓰기(폴더, 옛가, { 크기: '중간', 만들것: ['- 하루 한 장면 카드와 결제'], 유호님: '보셨음: 12-02 좋다', 기록: [
    '- 2026-12-02 09:00 기획: 설계중 — 새로 만듦',
    `- 2026-12-02 09:10 오리진: 유호님께 — 유호님 「보일 것: 가입 설계」 설계 「${A}」`,
    `- 2026-12-02 09:30 오리진: 기획됨 — 유호님 「보셨음: 12-02 좋다」 설계 「${B}」`,
    `- 2026-12-02 09:40 Fable: 설계검토 — 설계 「${B}」 글: 결제 봄`,
  ] });
  assert.equal(지문지금(옛가), B);
  assert.ok(판.다음({ 폴더, 수: 20, 현재ms: 지금 }).장.some((x) => x.id === 옛가), '중간인 채로는 보셨음을 보지 않는다');
  크게(옛가);
  집기막힘(옛가, 묶임글('2026-12-02 09:30 유호님께 → 기획됨', A, B));

  // (나) 옛 판이 올림 없이 설계중 → 기획됨에 적은 「보셨음」 줄이 든 큼 장: 지문이 지금 설계와 같아도 집히지 않는다
  const 나 = '261202-PULSE-big-old-direct';
  장쓰기(폴더, 나, { 크기: '큼', 유호님: '보셨음: 12-01 좋다', 기록: [
    '- 2026-12-02 09:00 기획: 설계중 — 새로 만듦',
    `- 2026-12-02 09:30 오리진: 기획됨 — 유호님 「보셨음: 12-01 좋다」 설계 「${A}」`,
    `- 2026-12-02 09:40 Fable: 설계검토 — 설계 「${A}」 글: 봄`,
  ] });
  집기막힘(나, 묶임글('2026-12-02 09:30 설계중 → 기획됨', '없음', A));
  // 앞에 같은 설계의 올림이 있어도, 내렸다가 설계중 → 기획됨에 적은 줄이면 같다(「보셨음」 줄 바로 앞의 상태 줄이 올림이어야 한다)
  const 나둘 = '261202-PULSE-big-old-after-back';
  장쓰기(폴더, 나둘, { 크기: '큼', 유호님: '보셨음: 12-01 좋다', 기록: [
    '- 2026-12-02 09:00 기획: 설계중 — 새로 만듦',
    `- 2026-12-02 09:10 기획: 유호님께 — 유호님 「보일 것: 가입 설계」 설계 「${A}」`,
    '- 2026-12-02 09:20 기획: 설계중 — 글: 다시 본다',
    `- 2026-12-02 09:30 오리진: 기획됨 — 유호님 「보셨음: 12-01 좋다」 설계 「${A}」`,
    `- 2026-12-02 09:40 Fable: 설계검토 — 설계 「${A}」 글: 봄`,
  ] });
  집기막힘(나둘, 묶임글('2026-12-02 09:30 설계중 → 기획됨', '없음', A));
  // 중간 장이 유호님께 → 설계중에 적은 「보셨음」 줄(--본설계로 대 보지 않는 자리)도 크기를 큼으로 올리면 집히지 않는다
  const 나셋 = '261202-PULSE-mid-seen-back';
  장쓰기(폴더, 나셋, { 크기: '중간', 상태: '설계중', 기록: ['- 2026-12-02 09:00 기획: 설계중 — 새로 만듦'] });
  옮겨(나셋, '유호님께', { 유호님: '보일 것: 가입 설계' });
  옮겨(나셋, '설계중', { 유호님: '보셨음: 12-02 고치라고 하심', 글: '고친다' });
  옮겨(나셋, '기획됨', { 글: '고치지 않고 간다' });
  설계검토적기(폴더, 나셋, { 글: 'Fable: 봄', 누가: 'Fable', 현재ms: 지금 });
  크게(나셋);
  집기막힘(나셋, 묶임글('2026-12-02 12:00 유호님께 → 설계중', A, A));

  // 같은 장들도 유호님께 다시 올려 보신 설계를 밝혀 적으면 집힌다
  for (const id of [옛가, 나]) {
    옮겨(id, '설계중', { 글: '유호님께 다시 올린다' });
    옮겨(id, '유호님께', { 유호님: '보일 것: 지금 설계' });
    옮겨(id, '기획됨', { 유호님: '보셨음: 12-03 좋다', 본설계: 지문지금(id) });
    assert.ok(판.다음({ 폴더, 수: 20, 현재ms: 지금 }).장.some((x) => x.id === id), id);
  }
});

// ── 12-04 여덟째 판(.tmp/검수/origin-roles-20261204-board 지적표 GA1 · GA2) ─────────
// 유호님께 → 기획됨 줄에는 적는 쪽이 밝힌 보신 설계의 지문(본설계)이 남는다. 집을 때와 올림 목록은 그 값이 있는 줄만 보신 근거로 본다.

test('board GA1: --본설계를 받기 전의 판이 적은 「보셨음」 줄은 올린 설계와 지문이 같아도 큼인 장을 집는 근거가 되지 않고, 유호님께 다시 올려 보신 설계를 밝히면 집힌다', (t) => {
  const 폴더 = 임시판(t);
  const id = '261202-PULSE-old-late';
  const 옮겨 = (새상태, 값 = {}) => 판.상태옮기기({ 폴더, id, 새상태, 누가: '오리진', 현재ms: 지금, ...값 });
  const A = 지문({ 만들것: ['- 하루 한 장면 카드와 결제'] });
  const B = 지문({ 만들것: ['- 하루 한 장면 카드와 광고'] });
  const C = 지문();
  assert.equal(new Set([A, B, C]).size, 3);
  // 여섯째 판이 적었을 기록: A를 올리고 B로 고쳐 올려 B를 승인받은 뒤, 설계 검토를 받은 C를 올리고 A에 대한 늦은 답을 지문 없이 적었다.
  // 여섯째 판은 답 없는 올림이 C 하나라 그 답을 받아, 올림 줄과 기획됨 줄에 모두 C를 남겼다(어느 줄에도 본설계가 없다)
  장쓰기(폴더, id, { 크기: '큼', 유호님: '보셨음: 12-02 가입 좋다', 기록: [
    '- 2026-12-02 08:00 기획: 설계중 — 새로 만듦',
    `- 2026-12-02 08:10 오리진: 유호님께 — 유호님 「보일 것: 가입 설계」 설계 「${A}」`,
    '- 2026-12-02 08:20 오리진: 설계중 — 글: 광고를 넣는다',
    `- 2026-12-02 08:30 오리진: 유호님께 — 유호님 「보일 것: 광고를 넣은 설계」 설계 「${B}」`,
    `- 2026-12-02 08:40 오리진: 기획됨 — 유호님 「보셨음: 12-02 광고 좋다」 설계 「${B}」`,
    '- 2026-12-02 09:00 오리진: 설계중 — 글: 광고를 뺀다',
    `- 2026-12-02 09:10 Fable: 설계검토 — 설계 「${C}」 글: 봄`,
    `- 2026-12-02 09:20 오리진: 유호님께 — 유호님 「보일 것: 광고를 뺀 설계」 설계 「${C}」`,
    `- 2026-12-02 09:40 오리진: 기획됨 — 유호님 「보셨음: 12-02 가입 좋다」 설계 「${C}」`,
  ] });
  const 옛줄글 = '「보셨음:」 줄(2026-12-02 09:40 유호님께 → 기획됨)은 보신 설계를 밝히지 않고 적힌 옛 줄이다'
    + `(올린 설계와 보셨음 줄의 설계 ${C}, 보신 설계 밝히지 않음). `
    + '--본설계를 받기 전의 판은 앞선 올림에 대한 늦은 답도 이 올림에 받아 적었으므로, 이 줄로는 유호님이 이 설계를 보셨는지 알 수 없다. '
    + '유호님께 다시 올려 보여 드리고, 보신 설계를 --본설계로 밝혀 적는다';
  const 전 = 읽기(폴더, id);
  // 집는 명령은 거절한다(고치기 전에는 올린 줄 = 보셨음 줄 = 지금 설계라 유호님이 보지 않은 C가 집혔다)
  const 집기 = 오류잡기(() => 판.상태옮기기({ 폴더, id, 새상태: '만드는중', 누가: '구현', 현재ms: 지금 }));
  assert.deepEqual([집기.코드, 집기.message], [3, `크기 큼인 장은 유호님이 지금 설계를 보셨어야 만드는중으로 간다: ${옛줄글}`]);
  assert.equal(읽기(폴더, id), 전, '거절한 옮김은 장을 건드리지 않는다');
  // 다음도 집지 않고, 유호님 쪽 까닭 하나로 뺀다(설계 검토와 점검은 지나간다)
  const r = 판.다음({ 폴더, 수: 10, 현재ms: 지금 });
  assert.equal(r.장.some((x) => x.id === id), false);
  assert.deepEqual(r.뺀것.find((x) => x.id === id).까닭, [옛줄글]);
  assert.deepEqual(판.집기판정(판.장불러오기(path.join(폴더, `${id}.md`))), [{ 종류: '유호님', 글: 옛줄글 }]);
  // 지금 도구로 유호님께 다시 올려 보신 설계(C)를 밝혀 적으면, 그 줄에 본설계가 남고 집힌다
  옮겨('설계중', { 글: '유호님께 다시 올린다' });
  옮겨('유호님께', { 유호님: '보일 것: 광고를 뺀 설계' });
  assert.ok(옮겨('기획됨', { 유호님: '보셨음: 12-02 광고 빼서 좋다', 본설계: C }).기록줄.endsWith(`기획됨 — 유호님 「보셨음: 12-02 광고 빼서 좋다」 설계 「${C}」 본설계 「${C}」`));
  assert.deepEqual(판.다음({ 폴더, 수: 10, 현재ms: 지금 }).장.map((x) => x.id), [id]);
  assert.equal(판.상태옮기기({ 폴더, id, 새상태: '만드는중', 누가: '구현', 현재ms: 지금 }).새상태, '만드는중');
});

test('board GA2: 올림 목록은 「보셨음」 줄의 설계와 본설계가 모두 그 올림과 같을 때만 「보셨음 받음」이다 — 올림 줄에 A, 답 줄에 B가 남은 옛 기록의 A는 「답 적힘(이 올림에 묶이지 않음)」으로 보인다', (t) => {
  const 폴더 = 임시판(t);
  const id = '261202-PULSE-old-swap-list';
  const 옮겨 = (새상태, 값 = {}) => 판.상태옮기기({ 폴더, id, 새상태, 누가: '오리진', 현재ms: 지금, ...값 });
  const 지문지금 = () => 판.설계지문(판.장불러오기(path.join(폴더, `${id}.md`)));
  const A = 지문();
  const B = 지문({ 만들것: ['- 하루 한 장면 카드와 결제'] });
  // 여섯째 판이 중간 장에 적어 둔 기록: A를 올린 뒤 본문을 B로 바꾸고 답을 적어, 올림 줄에 A, 답 줄에 B가 남았다
  장쓰기(폴더, id, { 크기: '중간', 만들것: ['- 하루 한 장면 카드와 결제'], 유호님: '보셨음: 12-02 좋다', 기록: [
    '- 2026-12-02 08:00 기획: 설계중 — 새로 만듦',
    `- 2026-12-02 08:10 오리진: 유호님께 — 유호님 「보일 것: 가입 설계」 설계 「${A}」`,
    `- 2026-12-02 08:30 오리진: 기획됨 — 유호님 「보셨음: 12-02 좋다」 설계 「${B}」`,
  ] });
  assert.equal(지문지금(), B);
  // 지금 도구로 B를 다시 올려 보신 설계를 밝혀 승인받았다(그 줄에 본설계가 남는다)
  옮겨('설계중', { 글: '유호님께 다시 올린다' });
  옮겨('유호님께', { 유호님: '보일 것: 결제를 더한 설계' });
  옮겨('기획됨', { 유호님: '보셨음: 12-02 결제 좋다', 본설계: B });
  // 그 뒤 C로 고쳐 또 올렸다
  옮겨('설계중', { 글: '광고를 뺀다고 적는다' });
  본문고치기(폴더, id, '- 문법 해설 긴 글', '- 문법 해설 긴 글과 광고');
  옮겨('유호님께', { 유호님: '보일 것: 광고를 뺀 설계' });
  const C = 지문지금();
  assert.equal(new Set([A, B, C]).size, 3);
  const 올린뒤 = 읽기(폴더, id);
  // --본설계 없이 답을 적으면 올림 셋을 보이며 거절한다. A는 답 줄이 있지만 그 줄이 A에 묶여 있지 않다(고치기 전에는 「보셨음 받음」으로 보였다)
  const e = 오류잡기(() => 옮겨('기획됨', { 유호님: '보셨음: 12-02 광고 빼서 좋다' }));
  assert.equal(e.코드, 3);
  assert.equal(e.message, 본설계없음글(
    `2026-12-02 08:10 오리진 「${A}」 답 적힘(이 올림에 묶이지 않음: 답 줄의 설계 ${B}, 보신 설계 밝히지 않음), `
      + `2026-12-02 12:00 오리진 「${B}」 보셨음 받음, 2026-12-02 12:00 오리진 「${C}」 답 없음`,
    C,
  ));
  assert.equal(읽기(폴더, id), 올린뒤, '거절한 옮김은 장을 건드리지 않는다');
});

// ── 12-04 여덟째 판 다음 고리(.tmp/검수/origin-roles-20261204-board-b 지적표 GA1) ─────────
// 올림이 묶인 승인을 받았는지는 그 올림 뒤 다음 올림 전의 「보셨음」 줄을 모두 보고 정한다(가장 나중 줄 하나만 보지 않는다).

test('board-b GA1: 묶인 승인 뒤에 올림 없이 적은 중간 장의 「보셨음」 줄이 이어져도, 앞의 올림은 올림 목록에 「보셨음 받음」으로 보인다', (t) => {
  const 폴더 = 임시판(t);
  const id = '261202-PULSE-mid-late-seen';
  const 옮겨 = (새상태, 값 = {}) => 판.상태옮기기({ 폴더, id, 새상태, 누가: '오리진', 현재ms: 지금, ...값 });
  const 지문지금 = () => 판.설계지문(판.장불러오기(path.join(폴더, `${id}.md`)));
  장쓰기(폴더, id, { 크기: '중간', 상태: '설계중', 기록: ['- 2026-12-02 09:00 기획: 설계중 — 새로 만듦'] });
  // A를 올려 보신 설계를 밝혀 승인받았다(그 줄은 A에 묶인다)
  옮겨('유호님께', { 유호님: '보일 것: 가입 설계' });
  const A = 지문지금();
  assert.ok(옮겨('기획됨', { 유호님: '보셨음: 12-02 좋다', 본설계: A }).기록줄.endsWith(`설계 「${A}」 본설계 「${A}」`));
  // B로 고친 뒤 올리지 않고 설계중 → 기획됨에 「보셨음」을 적었다(크기 중간은 받는다. 이 줄은 어느 올림에도 묶이지 않는다)
  옮겨('설계중', { 글: '결제를 더한다' });
  본문고치기(폴더, id, '- 하루 한 장면 카드\n', '- 하루 한 장면 카드와 결제\n');
  const B = 지문지금();
  assert.equal(옮겨('기획됨', { 유호님: '보셨음: 12-02 결제도 좋다' }).새상태, '기획됨');
  // C로 고쳐 다시 올렸다
  옮겨('설계중', { 글: '광고를 더한다' });
  본문고치기(폴더, id, '- 문법 해설 긴 글', '- 문법 해설 긴 글과 광고');
  옮겨('유호님께', { 유호님: '보일 것: 광고를 더한 설계' });
  const C = 지문지금();
  assert.equal(new Set([A, B, C]).size, 3);
  const 올린뒤 = 읽기(폴더, id);
  // --본설계 없이 답을 적으면 올림 둘을 보이며 거절한다. A는 묶인 승인이 있다(고치기 전에는 뒤에 적힌 B의 줄만 보고
  // 「답 적힘(이 올림에 묶이지 않음)」으로 보였다)
  const e = 오류잡기(() => 옮겨('기획됨', { 유호님: '보셨음: 12-02 광고도 좋다' }));
  assert.equal(e.코드, 3);
  assert.equal(e.message, 본설계없음글(`2026-12-02 12:00 오리진 「${A}」 보셨음 받음, 2026-12-02 12:00 오리진 「${C}」 답 없음`, C));
  assert.equal(읽기(폴더, id), 올린뒤, '거절한 옮김은 장을 건드리지 않는다');
  // 묶인 줄이 하나도 없으면 가장 나중 「보셨음」 줄의 값으로 「답 적힘」을 보인다(앞 고리의 동작 그대로)
  const 둘 = '261202-PULSE-mid-unbound-two';
  const A2 = 지문();
  const B2 = 지문({ 만들것: ['- 하루 한 장면 카드와 결제'] });
  장쓰기(폴더, 둘, { 크기: '중간', 상태: '설계중', 만들것: ['- 하루 한 장면 카드와 결제'], 유호님: '보셨음: 12-02 좋다', 기록: [
    '- 2026-12-02 08:00 기획: 설계중 — 새로 만듦',
    `- 2026-12-02 08:10 오리진: 유호님께 — 유호님 「보일 것: 가입 설계」 설계 「${A2}」`,
    `- 2026-12-02 08:30 오리진: 기획됨 — 유호님 「보셨음: 12-02 좋다」 설계 「${A2}」`,
    '- 2026-12-02 08:40 오리진: 설계중 — 글: 결제를 더한다',
    `- 2026-12-02 08:50 오리진: 기획됨 — 유호님 「보셨음: 12-02 결제도 좋다」 설계 「${B2}」`,
    '- 2026-12-02 09:00 오리진: 설계중 — 글: 유호님께 다시 올린다',
  ] });
  판.상태옮기기({ 폴더, id: 둘, 새상태: '유호님께', 누가: '오리진', 현재ms: 지금, 유호님: '보일 것: 결제를 더한 설계' });
  const e2 = 오류잡기(() => 판.상태옮기기({ 폴더, id: 둘, 새상태: '기획됨', 누가: '오리진', 현재ms: 지금, 유호님: '보셨음: 12-02 좋다' }));
  assert.equal(e2.message, 본설계없음글(
    `2026-12-02 08:10 오리진 「${A2}」 답 적힘(이 올림에 묶이지 않음: 답 줄의 설계 ${B2}, 보신 설계 밝히지 않음), 2026-12-02 12:00 오리진 「${B2}」 답 없음`,
    B2,
  ));
});
