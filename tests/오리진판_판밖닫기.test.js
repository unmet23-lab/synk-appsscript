'use strict';
// 판 밖에서 끝난 장을 보류에서 바로 반영됨으로 닫는 길(2026-12-22 유호님 「판부터 고쳐 줘」) 시험.
// 임시 판, 임시 저장소, 임시 검수 폴더만 쓴다(원장은 판 폴더마다 따로 생긴다). 시각은 현재ms와 커밋 시각으로 못박아 CI(UTC)에서도 같게 나온다.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const 임시 = fs.mkdtempSync(path.join(os.tmpdir(), 'origin-outside-'));
process.on('exit', () => { try { fs.rmSync(임시, { recursive: true, force: true }); } catch { /* 이미 없음 */ } });
const 저장소 = path.join(임시, '저장소');
const 검수뿌리 = path.join(임시, '검수');
for (const k of Object.keys(process.env)) if (/^GIT_(DIR|WORK_TREE|INDEX_FILE|COMMON_DIR|OBJECT_DIRECTORY|ALTERNATE_OBJECT_DIRECTORIES)$/.test(k)) delete process.env[k];
process.env.SYNK_ORIGIN_BOARD_DIR = path.join(임시, '기본판');
process.env.SYNK_ORIGIN_BOARD_GIT = 저장소;
process.env.SYNK_REVIEW_DIR = 검수뿌리;
// 검수 도구의 확인은 가짜다. 꺼내 준 판의 src/a.txt가 검수본(v1)일 때만 지난다. 이름에 open이 든 묶음은 지적이 열려 있다고 함께 답한다.
// moved가 든 묶음은 배포 후보 폴더가, ring이 든 묶음은 앞 고리가 치워져 확인이 멈춘다. 멈춘 답에는 열린 지적이 빠지고, 대조를 빼고 물으면 앞 고리가 없는 것만 다시 멈춘다.
const 가짜확인 = path.join(임시, '가짜확인.cjs');
fs.writeFileSync(가짜확인, [
  "const fs = require('node:fs'); const path = require('node:path');",
  "const 이름 = process.argv[3], 대조없이 = process.argv.includes('--대조없이');",
  "const 멈춤 = (파일) => { console.log(JSON.stringify({ 통과: false, 사유: [`ENOENT: no such file or directory, open 'C:\\\\x\\\\${파일}'`] })); process.exit(1); };",
  "if (이름.includes('ring')) 멈춤('.tmp\\\\검수\\\\moved-r1\\\\묶음.json');",
  "if (이름.includes('moved') && !대조없이) 멈춤('.tmp\\\\공개후보\\\\후보.json');",
  "const 자리 = process.argv[process.argv.indexOf('--저장소') + 1];",
  "const 맞나 = 대조없이 || fs.readFileSync(path.join(자리, 'src', 'a.txt'), 'utf8') === 'v1';",
  "const 사유 = [...(이름.includes('open') ? ['GA1 P1 미해결'] : []), ...(맞나 ? [] : ['검수 뒤 파일 변경: src/a.txt', '바뀐 부분만 다시 검수한다: node tools/검수묶음.mjs 다시 <새 이름> --앞 x'])];",
  "console.log(JSON.stringify({ 통과: !사유.length, 사유 })); process.exit(사유.length ? 1 : 0);",
].join('\n'));
process.env.SYNK_ORIGIN_BOARD_REVIEW_CHECK = 가짜확인;

const 판 = require('../tools/오리진판.js');
const 판밖 = require('../tools/lib/오리진판밖.cjs');
const RSI = require('../tools/lib/오리진RSI.js');
const 반응 = require('../tools/오리진반응판정.js');

const 도구 = path.join(__dirname, '..', 'tools', '오리진판.js');
const 한국 = (s) => Date.parse(`${s}+09:00`);
const 지금 = 한국('2026-12-12T12:00:00');

/** 결과 커밋의 시각은 UTC로는 12-09, 한국 날짜로는 12-10이다. */
const 커밋 = (() => {
  fs.mkdirSync(저장소, { recursive: true });
  const g = (때, ...a) => {
    const r = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=test@example.invalid', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=.git/none', '-c', 'core.autocrlf=false', ...a], {
      cwd: 저장소, encoding: 'utf8', windowsHide: true, env: { ...process.env, GIT_AUTHOR_DATE: 때, GIT_COMMITTER_DATE: 때 },
    });
    assert.equal(r.status, 0, `git ${a.join(' ')}: ${r.stderr}`);
    return r.stdout.trim();
  };
  const 올림 = (때, 글, 파일들) => {
    for (const [p, v] of Object.entries(파일들)) { fs.mkdirSync(path.dirname(path.join(저장소, p)), { recursive: true }); fs.writeFileSync(path.join(저장소, p), v); }
    g(때, 'add', '-A'); g(때, 'commit', '-qm', 글);
    return g(때, 'rev-parse', 'HEAD');
  };
  g('2026-12-01T01:00:00Z', 'init', '-q');
  const r = {};
  r.앞선 = 올림('2026-12-01T01:00:00Z', '맡기 전', { 'src/a.txt': 'v0' });
  r.결과 = 올림('2026-12-09T23:30:00Z', '결과', { 'src/a.txt': 'v1', 'docs/오리진/판/x.md': '1' });
  r.기록 = 올림('2026-12-10T03:00:00Z', '판과 장부', { 'docs/오리진/판/x.md': '2', 'docs/오리진/작업장부.md': '1', 'docs/_ops/트랙.md': '1', 'docs/_ops/결정.md': '1' });
  r.뒤 = 올림('2026-12-10T05:00:00Z', '다른 일이 같은 파일을 고침(261208-ACADEMY-fixed-again)', { 'src/a.txt': 'v2' });
  r.이름 = 올림('2026-12-10T05:30:00Z', '261208-ALL-named-commit: 결과를 올린다', { 'src/n.txt': 'n' });
  올림('2026-12-10T05:40:00Z', '두 갈래의 바탕', { 'src/p.txt': '1\n\n\n\n1\n' });
  g('2026-12-10T05:41:00Z', 'checkout', '-qb', 'twin');
  r.갈래 = 올림('2026-12-10T05:50:00Z', '261208-ALL-two-branches: 위를 고친다', { 'src/p.txt': '2\n\n\n\n1\n' });
  g('2026-12-10T05:51:00Z', 'checkout', '-q', '-');
  올림('2026-12-10T05:45:00Z', '261208-ALL-two-branches: 아래를 고친다', { 'src/p.txt': '1\n\n\n\n2\n' });
  g('2026-12-10T05:55:00Z', 'merge', '--no-ff', '-qm', '두 갈래를 합침', 'twin');
  r.두갈래 = g('2026-12-10T05:55:00Z', 'rev-parse', 'HEAD');
  g('2026-12-10T06:00:00Z', 'checkout', '-qb', 'side');
  올림('2026-12-10T06:00:00Z', '곁가지 결과', { 'src/b.txt': 'b' });
  g('2026-12-10T06:00:00Z', 'checkout', '-q', '-');
  올림('2026-12-10T07:00:00Z', '판만', { 'docs/오리진/판/x.md': '3' });
  g('2026-12-11T00:00:00Z', 'merge', '--no-ff', '-qm', '곁가지를 합침', 'side');
  r.합침 = g('2026-12-11T00:00:00Z', 'rev-parse', 'HEAD');
  g('2026-12-11T00:00:00Z', 'update-ref', 'refs/remotes/origin/master', 'HEAD');
  g('2026-12-11T01:00:00Z', 'checkout', '-qb', 'local');
  r.안올림 = 올림('2026-12-11T01:00:00Z', '올리지 않음', { 'src/c.txt': 'c' });
  g('2026-12-11T01:00:00Z', 'checkout', '-q', '-');
  return r;
})();

function 임시판(t) {
  const 폴더 = fs.mkdtempSync(path.join(임시, '판-'));
  t.after(() => fs.rmSync(폴더, { recursive: true, force: true }));
  return 폴더;
}
const 맡은줄 = '- 2026-12-09 09:00 개발 세션: 보류 — 글: 판 밖에서 만든다: 시험 기능';
/** 근거와 참고 사례에 바깥 주소가 없는 장이다(판 밖에서 닫는 장에는 그것을 묻지 않는다). */
function 장쓰기(폴더, id, { 상태 = '보류', 검수행 = '내부 도구', 기록 = ['- 2026-12-08 09:00 기획: 기획됨 — 새로 만듦', 맡은줄], 완료 = ['- [ ] 하나', '- [ ] 둘', '- [ ] 셋'], 사례 = ['- 앞에서 만든 화면'], 재는값 = ['- 끝낸 날 수'], 결과 = '', 검수 = '' } = {}) {
  const 값 = (k, v) => (v ? `- ${k}: ${v}` : `- ${k}:`);
  fs.writeFileSync(path.join(폴더, `${id}.md`), [
    '# 시험 장', '', 값('상태', 상태), 값('부서', id.split('-')[1]), '- 크기: 작음', '- 차례: 1', '- 만든날: 2026-12-08', 값('결과', 결과), 값('검수', 검수), '- 유호님:', '',
    '## 한 문장', '', '맡은 일을 닫는다.', '', '## 근거', '', '- 유호님 말씀', '', '## 참고할 최고 사례', '', ...사례, '',
    '## 만들 것', '', '- src/a.txt', '', '## 하지 않을 것', '', '- 그 밖', '', '## 완료 조건', '', ...완료, '', `검수 행: ${검수행}.`, '', '## 재는 값', '', ...재는값, '', '## 기록', '', ...기록, '',
  ].join('\n'));
}
const 읽기 = (폴더, id) => fs.readFileSync(path.join(폴더, `${id}.md`), 'utf8');
const 장읽기 = (폴더, id) => 판.장불러오기(path.join(폴더, `${id}.md`));
const 끝줄 = (폴더, id) => 읽기(폴더, id).trimEnd().split('\n').at(-1);
const 닫기 = (폴더, id, 값 = {}) => 판.상태옮기기({
  폴더, id, 새상태: '반영됨', 누가: '시험', 저장소, 확인커밋: 커밋.결과, 결과: 'src/a.txt', 검수: '검수 없음(내부 도구)', 글: '완료 조건 셋을 시험으로 확인', 현재ms: 지금, ...값,
});
/** 거절을 확인하고 까닭을 낸다. 거절된 장의 파일은 그대로여야 한다. */
function 거절(폴더, id, 코드, 값) {
  const 앞 = 읽기(폴더, id);
  let 오류 = null;
  try { 닫기(폴더, id, 값); } catch (e) { 오류 = e; }
  assert.ok(오류 instanceof 판.판오류, 오류 ? 오류.stack : '거절되지 않았다');
  assert.equal(오류.코드, 코드, 오류.message);
  assert.equal(읽기(폴더, id), 앞, '거절된 장의 파일이 바뀌었다');
  return 오류.message;
}
const 읽은답 = { 상태: '읽음', 차단증거: null, 원문: '{"findings":[]}' };
const 한도답 = { 상태: '막힘', 차단증거: { 종류: '한도', 도구: 'codex', 원문: 'GPT quota — 몫이 남은 Pro 계정이 없다(모두 주간이나 5시간 100%) · 시험' }, 원문: '' };
function 묶음(이름, 종류 = '백엔드', 답 = 읽은답, 경로들 = ['src/a.txt']) {
  const 폴더 = path.join(검수뿌리, 이름);
  fs.mkdirSync(폴더, { recursive: true });
  fs.writeFileSync(path.join(폴더, '묶음.json'), JSON.stringify({ 이름, 종류, 정책: { 필수: ['GPT'] }, 파일: 경로들.map((v) => ({ 경로: v })), 묶음: [{ 이름: 'A' }] }));
  fs.writeFileSync(path.join(폴더, 'GPT-A.json'), JSON.stringify(답));
  return 이름;
}

test('판 밖에서 끝난 장은 보류에서 바로 반영됨으로 닫히고, 다시 열어 고친 뒤에도 구현 회차의 근거를 묻지 않는다', (t) => {
  const 폴더 = 임시판(t), id = '261208-ALL-outside-tool';
  장쓰기(폴더, id);
  const r = 닫기(폴더, id);
  assert.deepEqual([r.이전, r.새상태], ['보류', '반영됨']);
  assert.equal(끝줄(폴더, id), `- 2026-12-12 12:00 시험: 반영됨 — 검수 「검수 없음(내부 도구)」 결과 「src/a.txt」 경로 「없음」 올린날 「2026-12-10」 글: 완료 조건 셋을 시험으로 확인 (올린 커밋 ${커밋.결과.slice(0, 10)})`);
  assert.match(읽기(폴더, id), /\n- 상태: 반영됨\n/);
  assert.deepEqual(판.점검({ 폴더 }).장[0].까닭, []);
  const 장 = 장읽기(폴더, id);
  assert.equal(판밖.올린날(장.기록.at(-1)), '2026-12-10');
  assert.equal(판밖.판밖회차인가(장), true);
  // 닫은 뒤 지적이 나오면 만드는중으로 다시 열어 고치고 다시 반영한다
  const 공통 = { 폴더, id, 누가: '시험', 현재ms: 지금 + 60000 };
  판.상태옮기기({ ...공통, 새상태: '만드는중', 다시: true, 글: '빠진 줄을 더한다' });
  assert.equal(판밖.판밖회차인가(장읽기(폴더, id)), true);
  판.상태옮기기({ ...공통, 새상태: '검수중' });
  판.상태옮기기({ ...공통, 새상태: '반영됨', 검수: '검수 없음(내부 도구)' });
  assert.deepEqual(판.점검({ 폴더 }).장[0].까닭, []);
  // 두 번째 반영은 판 안의 반영이라 적은 시각이 반영한 때다
  const 끝 = 장읽기(폴더, id).기록.at(-1);
  assert.equal(판밖.올린날(끝), null);
  assert.equal(판밖.반영시각(끝), 지금 + 60000);
});

test('빠진 값은 한 번에 모두 알려 주고, 판 밖에서 맡은 보류가 아니면 반영됨으로 가지 못한다', (t) => {
  const 폴더 = 임시판(t);
  const 비움 = { 확인커밋: undefined, 결과: undefined, 검수: undefined, 글: undefined };
  // 머리에 남은 옛 결과와 검수 값은 이번에 끝난 결과와 이번 확인으로 보지 않는다
  장쓰기(폴더, '261208-ALL-missing', { 결과: 'src/a.txt', 검수: '검수 없음(내부 도구)' });
  const 도구글 = 거절(폴더, '261208-ALL-missing', 3, 비움);
  for (const 말 of ['--확인커밋', '--결과', '--검수 "검수 없음(내부 도구)"', '--글']) assert.ok(도구글.includes(말), `${말}: ${도구글}`);
  assert.ok(!/--검수자|--검수묶음/.test(도구글), 도구글);
  장쓰기(폴더, '261208-ACADEMY-missing', { 검수행: '고객 화면' });
  const 화면글 = 거절(폴더, '261208-ACADEMY-missing', 3, 비움);
  for (const 말 of ['--검수 "<받은 검수>"', '--검수자', '--검수묶음']) assert.ok(화면글.includes(말), `${말}: ${화면글}`);
  장쓰기(폴더, '261208-MARKETING-missing', { 검수행: '콘텐츠' });
  const 콘텐츠글 = 거절(폴더, '261208-MARKETING-missing', 3, 비움);
  assert.ok(콘텐츠글.includes('--검수자') && !콘텐츠글.includes('--검수묶음'), 콘텐츠글);

  for (const [slug, 기록] of [
    ['hold-other', ['- 2026-12-09 09:00 기획: 보류 — 글: 다른 장과 겹쳐 멈춘다']],
    ['hold-again', [맡은줄, '- 2026-12-10 09:00 총괄: 보류 — 글: 동결 기간이라 멈춘다']],
  ]) {
    const id = `261208-ALL-${slug}`;
    장쓰기(폴더, id, { 기록 });
    assert.match(거절(폴더, id, 3), /「판 밖에서 만든다: …」로 세운 장이 다 끝났을 때만/);
    assert.match(거절(폴더, id, 2, { 올린날: '2026-12-10' }), /--올린날과 --대조까닭은/);
    assert.match(거절(폴더, id, 2, { 대조까닭: '까닭' }), /--올린날과 --대조까닭은/);
  }
  // 판 안에서 검수까지 온 장에도 두 깃발은 쓰지 않는다
  장쓰기(폴더, '261208-ALL-in-review', { 상태: '검수중', 기록: ['- 2026-12-09 09:00 구현: 검수중'] });
  거절(폴더, '261208-ALL-in-review', 2, { 올린날: '2026-12-10' });
});

test('올린 날은 커밋의 한국 날짜이고, 맡기 전이나 오지 않은 날과 결과가 없는 커밋은 받지 않는다', (t) => {
  const 폴더 = 임시판(t), id = '261208-ALL-dates';
  장쓰기(폴더, id);
  for (const 날 of ['12-11', '2026-02-30', '', '2026-12-11 09:00']) assert.match(거절(폴더, id, 2, { 올린날: 날 }), /YYYY-MM-DD/, 날);
  assert.match(거절(폴더, id, 3, { 올린날: '2026-12-08' }), /맡은 날\(2026-12-09\)보다 이르다/);
  assert.match(거절(폴더, id, 3, { 올린날: '2026-12-13' }), /아직 오지 않았다/);
  assert.match(거절(폴더, id, 3, { 확인커밋: 커밋.앞선 }), /맡은 날\(2026-12-09\)보다 이르다/);
  assert.match(거절(폴더, id, 3, { 확인커밋: 커밋.기록 }), /판이나 장부만 고친 커밋/);
  assert.match(거절(폴더, id, 3, { 확인커밋: 커밋.안올림 }), /origin\/master에 없는 커밋/);
  assert.match(거절(폴더, id, 3, { 확인커밋: 'abcdef1234' }), /확인할 수 없다/);
  assert.match(거절(폴더, id, 2, { 확인커밋: 'HEAD' }), /해시/);
  // 회사 서버나 앱으로 뒤에 낸 장은 낸 날을 준다. 곁가지를 합친 커밋은 첫 부모와 견준 파일로 본다.
  닫기(폴더, id, { 확인커밋: 커밋.합침, 결과: 'src/b.txt', 올린날: '2026-12-12' });
  assert.match(끝줄(폴더, id), /올린날 「2026-12-12」/);
  assert.match(끝줄(폴더, id), new RegExp(`올린 커밋 ${커밋.합침.slice(0, 10)}\\)$`));
});

test('올린 커밋이 이 장의 것임이 커밋 글, 이 장의 기록, 결과 파일 가운데 하나로 보여야 닫힌다', (t) => {
  const 폴더 = 임시판(t), id = '261208-ALL-whose-commit';
  const 다른 = { 확인커밋: 커밋.합침 }; // src/b.txt를 올린 커밋이고, 이 장의 결과는 src/a.txt다
  장쓰기(폴더, id, { 기록: [`- 2026-12-08 09:00 기획: 기획됨 — 글: 참고 커밋 ${커밋.합침}`, 맡은줄, '- 2026-12-10 09:00 개발 세션: 적음 — 아직 만드는 중'] });
  const 글 = 거절(폴더, id, 3, 다른);
  assert.match(글, new RegExp(`이 장의 결과를 올린 커밋인지 알 수 없다.*적기 ${id} --글 "올린 커밋 ${커밋.합침.slice(0, 10)}"`), '맡기 전에 적힌 커밋은 이번 결과가 아니다');
  assert.equal(닫기(폴더, id, { ...다른, 결과: './src/b.txt', 미리: true }).미리, true);
  const 맞나 = (결과, 고친파일 = 'src/b.txt') => 판.이장의커밋인가(장읽기(폴더, id), 커밋.합침, '곁가지를 합침', [고친파일], 결과);
  for (const 결과 of ['docs/, src/b.txt', './src/b.txt', 'src\\b.txt', '숫자를 바로잡음(src/b.txt를 고침)']) assert.equal(맞나(결과), true, 결과);
  for (const 결과 of ['', 'https://synk.im/src/b.txt', 'sr/', 'src/b', 'lib/src/b.txt', '../src/b.txt', 'src/b.txt.bak', 'src/b.txt-2']) assert.equal(맞나(결과), false, 결과);
  // 폴더는 그 안의 파일로 보되, 저장소 맨 위 폴더는 넓어 세지 않는다
  for (const 결과 of ['src/part/', './src/part', 'src\\part\\']) assert.equal(맞나(결과, 'src/part/b.txt'), true, 결과);
  for (const 결과 of ['src/', './src', 'src/par']) assert.equal(맞나(결과, 'src/part/b.txt'), false, 결과);
  // 기록에 적힌 커밋(줄여 적어도)이면 결과가 공개 주소뿐이어도 된다
  판.적기({ 폴더, id, 누가: '개발 세션', 글: `master ${커밋.합침.slice(0, 8)}에 올렸다`, 현재ms: 지금 });
  닫기(폴더, id, { ...다른, 결과: 'https://synk.im/world/' });
  // 다른 장의 일이라고 적힌 커밋은 같은 파일을 고쳤어도 이 장의 기록에 적혀 있어야 한다
  const 남의일 = '261208-ALL-other-named';
  장쓰기(폴더, 남의일);
  assert.match(거절(폴더, 남의일, 3, { 확인커밋: 커밋.뒤 }), /다른 장의 일이라고 적힌 커밋/);
  판.적기({ 폴더, id: 남의일, 누가: '개발 세션', 글: `함께 고쳐 올린 커밋 ${커밋.뒤.slice(0, 10)}`, 현재ms: 지금 });
  assert.equal(닫기(폴더, 남의일, { 확인커밋: 커밋.뒤, 미리: true }).미리, true);
  // 올린 커밋 뒤에 이 장이 같은 파일을 또 고쳤으면 그 커밋으로 닫는다(검수 묶음이 없는 장도 같다)
  const 또 = '261208-ACADEMY-fixed-again';
  장쓰기(폴더, 또);
  assert.match(거절(폴더, 또, 3), new RegExp(`이 장\\(${또}\\)이 같은 파일을 고친 커밋이 있다\\(${커밋.뒤.slice(0, 10)}`));
  assert.equal(닫기(폴더, 또, { 확인커밋: 커밋.뒤, 미리: true }).미리, true);
  // 커밋 글에 이 장의 id가 없어도 이 장의 기록에 적힌 뒤 커밋은 이 장의 고침이다
  const 적힌뒤 = '261208-ALL-recorded-again';
  장쓰기(폴더, 적힌뒤);
  assert.equal(닫기(폴더, 적힌뒤, { 미리: true }).미리, true);
  판.적기({ 폴더, id: 적힌뒤, 누가: '개발 세션', 글: `${커밋.결과.slice(0, 9)}에 올리고 ${커밋.뒤.slice(0, 9)}에서 고쳤다`, 현재ms: 지금 });
  assert.match(거절(폴더, 적힌뒤, 3), new RegExp(`같은 파일을 고친 커밋이 있다\\(${커밋.뒤.slice(0, 10)}\\. 이 장의 기록에 적힌 커밋도 센다`));
  // 같은 장의 두 갈래를 합쳤으면 master의 판은 합친 커밋에 있다. 한 갈래로는 닫지 않고 합친 커밋으로 닫는다.
  const 갈래 = '261208-ALL-two-branches';
  장쓰기(폴더, 갈래);
  assert.match(거절(폴더, 갈래, 3, { 확인커밋: 커밋.갈래, 결과: 'src/p.txt' }), /두 갈래를 합쳤으면 합친 커밋/);
  assert.equal(닫기(폴더, 갈래, { 확인커밋: 커밋.두갈래, 결과: 'src/p.txt', 미리: true }).미리, true);
  // 커밋 글에 이 장의 id가 있으면 기록에 없어도 된다
  장쓰기(폴더, '261208-ALL-named-commit');
  assert.equal(닫기(폴더, '261208-ALL-named-commit', { 확인커밋: 커밋.이름, 결과: 'https://synk.im/world/', 미리: true }).미리, true);
});

test('묶음을 묻는 장은 이 장의 묶음인지와 올린 커밋의 파일이 검수본과 같은지를 본다', (t) => {
  const 폴더 = 임시판(t), id = '261208-ACADEMY-ledger-sum';
  const 값 = { 검수: '첫 검수 통과', 검수자: '6.3 아스트라' };
  // 맡기 전에 적힌 이름은 이번에 만든 결과의 묶음이 아니다
  장쓰기(폴더, id, { 검수행: '백엔드', 기록: ['- 2026-12-08 09:00 기획: 기획됨 — 글: 설계 검토 묶음 counted-old', 맡은줄] });
  for (const 이름 of ['counted-1210', 'counted-old', 'origin-261208-ACADEMY-other-a', 'origin-261208-ACADEMY-ledger-sum-a']) 묶음(이름);
  assert.match(거절(폴더, id, 3, { ...값, 검수묶음: 'counted-old' }), /이 장의 묶음인지 알 수 없다/);
  판.적기({ 폴더, id, 누가: '개발 세션', 글: '검수 묶음 counted-1210b와 origin-261208-ACADEMY-other-a, 고친 파일 src/counted-1210.test.js와 qa/counted-1210', 현재ms: 지금 });
  assert.match(거절(폴더, id, 3, { ...값, 검수묶음: 'counted-1210' }), /적기 261208-ACADEMY-ledger-sum --글 "검수 묶음 counted-1210"/, '더 긴 이름이나 파일 경로의 일부는 적힌 것이 아니다');
  거절(폴더, id, 3, { ...값, 검수묶음: 'origin-261208-ACADEMY-other-a' }); // 다른 장의 표준 이름은 적혀 있어도 받지 않는다
  판.적기({ 폴더, id, 누가: '개발 세션', 글: '검수 답은 .tmp/검수/Counted-1210에 있다', 현재ms: 지금 });
  닫기(폴더, id, { ...값, 검수묶음: 'counted-1210' });
  assert.match(끝줄(폴더, id), new RegExp(`검수묶음 「counted-1210」 .*올린날 「2026-12-10」 글: .*\\(검수 확인은 올린 커밋 ${커밋.결과.slice(0, 10)}의 판으로, 그 뒤 같은 파일을 고친 다른 커밋 ${커밋.뒤.slice(0, 10)}\\)$`));
  // 뒤에 고친 커밋이 이 장의 기록에 적혀 있으면 이 장의 고침이라 앞 커밋으로 닫지 못하고, 뒤 커밋으로는 검수본과 달라 닫지 못한다
  const 또고친 = '261208-ACADEMY-ledger-again';
  장쓰기(폴더, 또고친, { 검수행: '백엔드', 기록: [맡은줄, `- 2026-12-10 09:00 개발 세션: 적음 — 검수 묶음 counted-1210, ${커밋.결과.slice(0, 9)}에 올리고 ${커밋.뒤.slice(0, 9)}에서 고침`] });
  assert.match(거절(폴더, 또고친, 3, { ...값, 검수묶음: 'counted-1210' }), new RegExp(`이 장\\(${또고친}\\)이 같은 파일을 고친 커밋이 있다\\(${커밋.뒤.slice(0, 10)}`));
  assert.match(거절(폴더, 또고친, 3, { ...값, 검수묶음: 'counted-1210', 확인커밋: 커밋.뒤 }), /검수 뒤 파일 변경/);

  // 경로로 적혔으면 검수 폴더(.tmp/검수/<이름>)일 때만 묶음을 적은 것이다
  const 적힘 = (글) => {
    장쓰기(폴더, id, { 검수행: '백엔드', 기록: [맡은줄, `- 2026-12-10 09:00 개발 세션: 적음 — ${글}`] });
    return 판.판밖기록에적힘(장읽기(폴더, id), 'counted-1210');
  };
  for (const 글 of ['검수 묶음 counted-1210이 지났다', '(Counted-1210).', '답은 .tmp/검수/counted-1210/', '`.tmp/검수/counted-1210/지적표.md`를 본다', 'C:\\work\\.tmp\\검수\\counted-1210\\에 있다']) assert.equal(적힘(글), true, 글);
  assert.equal(판.판밖기록에적힘(장읽기(폴더, id), 'tmp'), false, '경로의 조각');
  for (const [글, 맞음] of [
    ['검수 묶음 그룹합류-화면-3을 지났다', true], ['그룹합류-화면-3이다.', true], ['.tmp/검수/그룹합류-화면-3에서', true], ['.tmp/검수/그룹합류-화면-3/지적표.md', true],
    ['새그룹합류-화면-3', false], ['그룹합류-화면-31', false], ['그룹합류-화면-3차', false], ['그룹합류-화면-3이미지', false],
    ['.tmp/검수/그룹합류-화면-3차/지적표.md', false], ['.tmp/검수/그룹합류-화면-3차', false], ['.tmp/검수/그룹합류-화면-3이/지적표.md', false],
  ]) {
    적힘(글);
    assert.equal(판.판밖기록에적힘(장읽기(폴더, id), '그룹합류-화면-3'), 맞음, 글);
  }
  for (const 글 of ['작업 경로 src/미검수/counted-1210', 'qa/검수/counted-1210', 'counted-1210.json', 'old-counted-1210', '.tmp/검수/counted-1210-b/']) assert.equal(적힘(글), false, 글);

  // 이 장의 이름이 든 표준 묶음은 기록에 없어도 된다. 표준 꼴이 아니면 이 장의 이름이 들어 있어도 기록에 적혀 있어야 하고, 맡은 줄에 적은 이름은 세지 않는다.
  const 누구것 = (장id, 이름, 모든id) => 판.반영판정(장읽기(폴더, 장id), { 효력: { 검수: 값.검수 }, 준값: { ...값, 검수묶음: 이름 }, 확인하기: () => null, ...(모든id ? { 모든id } : {}) }).까닭;
  장쓰기(폴더, id, { 검수행: '백엔드', 기록: ['- 2026-12-09 09:00 개발 세션: 보류 — 글: 판 밖에서 만든다: ledger-sum-1209 뒤를 잇는다'] });
  묶음('ledger-sum-1209'); 묶음('origin-261208-ACADEMY-ledger-sum');
  assert.equal(누구것(id, 'origin-261208-ACADEMY-ledger-sum-a'), null);
  assert.match(누구것(id, 'ledger-sum-1209'), /이 장의 묶음인지 알 수 없다/);
  // 이름이 이 장의 이름으로 시작하는 다른 장이 판에 있으면 그 장의 묶음은 받지 않는다. 그런 장이 없으면 이 장의 묶음 이름이다.
  const 짧은장 = '261208-ACADEMY-ledger';
  장쓰기(폴더, 짧은장, { 검수행: '백엔드' });
  for (const 이름 of ['origin-261208-ACADEMY-ledger-sum-a', 'origin-261208-ACADEMY-ledger-sum']) {
    assert.match(거절(폴더, 짧은장, 3, { ...값, 검수묶음: 이름 }), /이 장\(261208-ACADEMY-ledger\)의 것이 아니다/, 이름);
    assert.equal(누구것(짧은장, 이름, [짧은장]), null, 이름);
  }

  // 고객 화면과 백엔드 두 행이면 묶음도 둘이 있어야 한다
  const 둘 = '261208-ACADEMY-two-rows';
  장쓰기(폴더, 둘, { 검수행: '고객 화면 + 백엔드', 재는값: ['- 측정 경로: /korean/idioms/', '- 14일 목표: 방문 20회 이상', '- 들어올 길: 숏폼 캡션의 주소', '- 핵심 행동: 세 문제를 끝내기'], 기록: [맡은줄, '- 2026-12-10 09:00 개발 세션: 적음 — 검수 묶음 rows-ui와 rows-be'] });
  묶음('rows-ui', '화면'); 묶음('rows-be');
  거절(폴더, 둘, 3, { ...값, 검수묶음: 'rows-be' });
  닫기(폴더, 둘, { ...값, 검수묶음: 'rows-ui, rows-be' });
});

test('파일이 많아 경로를 명령줄에 다 실을 수 없는 묶음도 닫히고, 그 가운데 하나라도 덜 올라갔으면 거절한다', (t) => {
  const 폴더 = 임시판(t), id = '261208-ACADEMY-many-files';
  const 값 = { 검수: '첫 검수 통과', 검수자: '6.3 아스트라', 검수묶음: 'many-1210' };
  const 많은 = Array.from({ length: 700 }, (_, i) => `experiences/world-home/assets/avatar-textiles/많은 파일 ${String(i).padStart(4, '0')}.webp`);
  assert.ok(많은.join(' ').length > 32767);
  묶음('many-1210', '백엔드', 읽은답, ['src/a.txt', ...많은]);
  장쓰기(폴더, id, { 검수행: '백엔드', 기록: [맡은줄, '- 2026-12-10 09:00 개발 세션: 적음 — 검수 묶음 many-1210'] });
  const 끝파일 = path.join(저장소, 많은.at(-1));
  fs.mkdirSync(path.dirname(끝파일), { recursive: true });
  fs.writeFileSync(끝파일, '아직 올리지 않음');
  try { assert.match(거절(폴더, id, 3, 값), /원격에 올리지 않은 변경이 있다/); } finally { fs.rmSync(path.join(저장소, 'experiences'), { recursive: true, force: true }); }
  닫기(폴더, id, 값);
  assert.match(끝줄(폴더, id), new RegExp(`그 뒤 같은 파일을 고친 다른 커밋 ${커밋.뒤.slice(0, 10)}`));
});

test('검수본과 맞춰 보지 못한 묶음은 검수 기록이 온전할 때만 까닭을 남기고 닫히고, 열린 지적과 읽은 검수자와 뒤 고침은 그대로 본다', (t) => {
  const 폴더 = 임시판(t), id = '261208-ACADEMY-waived';
  const 값 = { 검수: '고쳐서 통과(2회)', 검수자: '6.3 아스트라', 확인커밋: 커밋.뒤 };
  const 기록 = [맡은줄, `- 2026-12-10 15:00 개발 세션: 적음 — ${커밋.결과.slice(0, 10)}, ${커밋.뒤.slice(0, 10)} 검수 묶음 waived-ok, waived-quota, waived-moved, waived-open, waived-moved-open, waived-ring`];
  장쓰기(폴더, id, { 검수행: '백엔드', 기록 });
  for (const 이름 of ['waived-ok', 'waived-moved', 'waived-open', 'waived-moved-open', 'waived-ring']) 묶음(이름);
  묶음('waived-quota', '백엔드', 한도답);
  assert.match(거절(폴더, id, 2, { ...값, 검수묶음: 'waived-ok', 대조까닭: ' ' }), /까닭을 적는다/);
  assert.match(거절(폴더, id, 3, { ...값, 검수묶음: 'waived-quota', 대조까닭: '사본이 치워짐' }), /끝까지 읽은 검수자가 없다/);
  assert.match(거절(폴더, id, 3, { ...값, 검수묶음: 'waived-ok' }), /검수 뒤 파일 변경: src\/a\.txt/);
  assert.match(거절(폴더, id, 3, { ...값, 검수묶음: 'waived-moved' }), /ENOENT/);
  // 검수본과 다르거나 파일이 치워졌다는 것 말고 다른 까닭이 섞였으면(열린 지적) 어느 차례로 오든 까닭을 줘도 닫지 않는다
  assert.match(거절(폴더, id, 3, { ...값, 검수묶음: 'waived-open', 대조까닭: '까닭' }), /GA1 P1 미해결/);
  // 후보 폴더가 없어 확인이 멈추면 그 답에는 열린 지적이 보이지 않는다. 대조를 빼고 다시 물어 드러난 것은 닫지 않는다.
  assert.doesNotMatch(거절(폴더, id, 3, { ...값, 검수묶음: 'waived-moved-open' }), /GA1/);
  assert.match(거절(폴더, id, 3, { ...값, 검수묶음: 'waived-moved-open', 대조까닭: '까닭' }), /GA1 P1 미해결 \(대조를 빼고 본 검수 기록의 답이다/);
  // 앞 고리나 검수 입력이 없어 기록을 끝까지 읽지 못하는 묶음은 까닭을 줘도 닫지 않는다
  assert.match(거절(폴더, id, 3, { ...값, 검수묶음: 'waived-ring', 대조까닭: '까닭' }), /ENOENT.*묶음\.json.*대조를 빼고 본/);
  const 없음 = "ENOENT: no such file or directory, open 'C:\\x\\moved-r1\\묶음.json'", 열림 = 'GA1 P1 미해결', 바뀜 = '검수 뒤 파일 변경: src/a.txt', 안내 = '바뀐 부분만 다시 검수한다: node 다시';
  for (const 답 of [[열림], [없음, 열림], [열림, 없음], [바뀜, 열림], [열림, 바뀜, 안내], [`${없음} 그리고 다른 말`], [안내], ['']]) assert.equal(판.대조만안맞는글(답.join(' / ')), null, 답.join(' / '));
  assert.equal(판.대조만안맞는글([없음, 바뀜, 안내, '검수 뒤 배포 후보 변경'].join(' / ')), '검수 뒤 바뀐 파일: src/a.txt, 검수 뒤 배포 후보 변경, 검수에 쓴 파일이 없음: moved-r1/묶음.json');
  assert.equal(판.대조만안맞는글("ENOENT: no such file or directory, open 'C:/Users/O'Neil/.tmp/검수/moved-r1/묶음.json'"), '검수에 쓴 파일이 없음: moved-r1/묶음.json');
  닫기(폴더, id, { ...값, 검수묶음: 'waived-ok, waived-moved', 대조까닭: '다른 장의 변경이 합쳐졌고 공개 후보는 치워짐' });
  assert.ok(끝줄(폴더, id).endsWith(`(검수 확인은 올린 커밋 ${커밋.뒤.slice(0, 10)}의 판으로) (검수본과 맞춰 보지 못한 묶음: waived-ok(검수 뒤 바뀐 파일: src/a.txt), waived-moved(검수에 쓴 파일이 없음: 공개후보/후보.json). 이 장의 검수로 본 까닭: 다른 장의 변경이 합쳐졌고 공개 후보는 치워짐)`), 끝줄(폴더, id));
  // 묶음이 확인을 지나면 까닭을 줘도 적지 않는다
  장쓰기(폴더, '261208-ACADEMY-matched', { 검수행: '백엔드', 기록: [맡은줄, `- 2026-12-10 08:40 개발 세션: 적음 — ${커밋.결과.slice(0, 10)} 검수 묶음 waived-ok`] });
  닫기(폴더, '261208-ACADEMY-matched', { ...값, 확인커밋: 커밋.결과, 검수묶음: 'waived-ok', 대조까닭: '쓸 일이 없는 까닭' });
  assert.ok(!끝줄(폴더, '261208-ACADEMY-matched').includes('쓸 일이 없는 까닭'));
  // 올린 커밋 뒤에 이 장이 같은 파일을 또 고쳤으면 까닭을 줘도 닫지 않는다
  const 또 = '261208-ACADEMY-fixed-again';
  장쓰기(폴더, 또, { 검수행: '백엔드', 기록 });
  const 이름붙은 = 거절(폴더, 또, 3, { ...값, 확인커밋: 커밋.결과, 검수묶음: 'waived-ok', 대조까닭: '까닭' });
  assert.equal(판.확인커밋뒤({ 저장소, 확인커밋: 커밋.결과 }, ['waived-ok'], id).까닭, null, '장을 주지 않는 판 안의 반영은 커밋 글의 id만 본다');
  assert.match(이름붙은, /이 장\(261208-ACADEMY-fixed-again\)이 같은 파일을 고친 커밋이 있다/);
  // 검수 묶음을 묻지 않는 장에는 쓸 데가 없다
  장쓰기(폴더, '261208-ALL-no-bundle');
  거절(폴더, '261208-ALL-no-bundle', 2, { 대조까닭: '까닭' });
});

test('닫은 뒤 점검에 걸릴 장은 닫지 않고, --미리는 판정만 한다', (t) => {
  const 폴더 = 임시판(t), id = '261208-ALL-bad-body';
  장쓰기(폴더, id, { 완료: ['완료한 일을 글로만 적었다.'] });
  assert.match(거절(폴더, id, 3), /닫은 뒤 점검에 걸리는 장이라 닫지 않았다.*완료 조건/);
  // 커밋이나 묶음을 보기 전에, 빠진 값과 함께 알린다
  assert.match(거절(폴더, id, 3, { 확인커밋: 'abcdef1234', 결과: undefined }), /더 있어야 한다: --결과.*장의 본문을 먼저 고친다: .*완료 조건/);
  장쓰기(폴더, id, { 완료: ['1. 글로 적은 조건'], 검수행: '' });
  assert.match(거절(폴더, id, 3, { 확인커밋: 'abcdef1234' }), /장의 본문을 먼저 고친다: .*검수 행/);
  // 근거와 참고 사례에 바깥 주소는 묻지 않아도 한 줄은 있어야 한다
  for (const 빈장 of [id, '261208-ACADEMY-bad-body']) {
    장쓰기(폴더, 빈장, { 사례: [] });
    assert.match(거절(폴더, 빈장, 3), /「참고할 최고 사례」가 비었다/, 빈장);
  }
  장쓰기(폴더, id);
  const 앞 = 읽기(폴더, id);
  const c = spawnSync(process.execPath, [도구, '상태', id, '반영됨', '--누가', '시험', '--확인커밋', 커밋.결과.slice(0, 10), '--결과', 'src/a.txt', '--검수', '검수 없음(내부 도구)', '--글', '확인', '--올린날', '2026-12-11', '--미리'], {
    encoding: 'utf8', env: { ...process.env, NODE_TEST_CONTEXT: process.env.NODE_TEST_CONTEXT || 'child-v8', SYNK_ORIGIN_BOARD_NOW: String(지금), SYNK_ORIGIN_BOARD_DIR: 폴더 },
  });
  assert.equal(c.status, 0, c.stderr);
  assert.equal(읽기(폴더, id), 앞);
});

test('보기는 맡은 뒤 사흘 넘게 기록이 없는 판 밖 장을 막 멈춘 것부터 알린다', (t) => {
  const 폴더 = 임시판(t);
  const 맡음 = (때) => [`- ${때} 개발 세션: 보류 — 글: 판 밖에서 만든다: 시험`];
  장쓰기(폴더, '261208-ALL-quiet-old', { 기록: 맡음('2026-12-08 09:00') });
  장쓰기(폴더, '261208-ALL-quiet-new', { 기록: [...맡음('2026-12-08 09:00'), '- 2026-12-09 12:00 개발 세션: 적음 — 반쯤 만듦'] });
  장쓰기(폴더, '261208-ALL-busy', { 기록: 맡음('2026-12-09 12:01') });
  장쓰기(폴더, '261208-ALL-held', { 기록: ['- 2026-12-08 09:00 기획: 보류 — 글: 겹쳐서 멈춘다'] });
  장쓰기(폴더, '261208-ALL-closed', { 기록: 맡음('2026-12-08 09:00') });
  닫기(폴더, '261208-ALL-closed');
  assert.deepEqual(판.보기({ 폴더, 현재ms: 지금 }).조용한판밖, [{ id: '261208-ALL-quiet-new', 일: 3 }, { id: '261208-ALL-quiet-old', 일: 4 }]);
  const c = spawnSync(process.execPath, [도구, '보기'], { encoding: 'utf8', env: { ...process.env, NODE_TEST_CONTEXT: process.env.NODE_TEST_CONTEXT || 'child-v8', SYNK_ORIGIN_BOARD_NOW: String(지금), SYNK_ORIGIN_BOARD_DIR: 폴더 } });
  assert.equal(c.status, 0, c.stderr);
  assert.match(c.stdout, /기록이 없는 장 2개: 261208-ALL-quiet-new\(3일\), 261208-ALL-quiet-old\(4일\)\n\s+다 끝났으면 상태 <id> 반영됨으로 닫고/);
});

test('구현 회차의 숫자와 ALL 상한에는 판 밖에서 닫은 장을 세지 않는다', (t) => {
  const 폴더 = 임시판(t);
  장쓰기(폴더, '261208-ALL-outside');
  // 구현 회차가 집었다가 놓은 뒤 판 밖에서 끝난 장
  장쓰기(폴더, '261208-ALL-picked-then-outside', { 기록: ['- 2026-12-08 10:00 구현: 만드는중', 맡은줄] });
  for (const id of ['261208-ALL-outside', '261208-ALL-picked-then-outside']) 닫기(폴더, id);
  const r = 판.숫자({ 폴더, 현재ms: 지금 });
  assert.equal(r.상태별.반영됨, 2);
  assert.deepEqual([r.기획.집힌장, r.기획.결과난장, r.기획.깨끗이간장, r.기획.도는장, r.검수.판정], [1, 0, 0, 0, 0]);
  assert.ok(!JSON.stringify(r).includes('NaN'));
  const 장들 = 판.판읽기({ 폴더 });
  const 배분 = (목록) => RSI.슬롯배분정렬([], 목록, { 지금ms: 지금 }).배분.최근ALL수;
  const 바깥 = (목록) => 목록.filter((x) => x.id === '261208-ALL-outside');
  assert.equal(배분(바깥(장들)), 0);
  assert.equal(배분(장들), 1, '구현 회차가 집은 일은 그대로 센다');
  // 닫은 장을 지적 때문에 다시 열어 고친 것은 새로 집은 시도가 아니다. 고치는 동안에는 지금 도는 일로 세고, 다시 반영하면 세지 않는다.
  const 옮김 = (새상태, 값 = {}) => 판.상태옮기기({ 폴더, id: '261208-ALL-outside', 새상태, 누가: '시험', 현재ms: 지금, ...값 });
  옮김('만드는중', { 다시: true, 글: '빠진 줄을 더한다' });
  assert.equal(배분(바깥(판.판읽기({ 폴더 }))), 1);
  옮김('검수중');
  옮김('반영됨', { 검수: '검수 없음(내부 도구)' });
  assert.equal(배분(바깥(판.판읽기({ 폴더 }))), 0);
  const 뒤 = 판.숫자({ 폴더, 현재ms: 지금 }).기획;
  assert.deepEqual([뒤.집힌장, 뒤.결과난장, 뒤.깨끗이간장, 뒤.도는장], [1, 0, 0, 0]);
});

test('검수와 속도 숫자는 판 밖에서 닫은 회차를 건너뛰고, 되돌려 새로 집은 회차부터 센다', (t) => {
  const 폴더 = 임시판(t);
  const 센것 = () => { const r = 판.숫자({ 폴더, 현재ms: 지금 }); return [r.검수.들어간장, r.검수.판정, r.검수.첫통과.분자, r.검수.통과못함, r.반영까지.장수, r.반영까지.중간값일]; };
  const 닫은줄 = '- 2026-12-10 09:00 시험: 반영됨 — 검수 「고쳐서 통과(2회)」 올린날 「2026-12-10」';
  const 다시연줄 = '- 2026-12-10 10:00 시험: 만드는중 — 글: 다시: 빠진 줄을 더한다';
  // 다시 열어 고친 회차의 검수는 통과하든 되돌려지든 세지 않는다
  장쓰기(폴더, '261208-ACADEMY-reopened', { 상태: '반영됨', 검수행: '백엔드', 기록: [맡은줄, 닫은줄, 다시연줄, '- 2026-12-10 11:00 시험: 검수중', '- 2026-12-10 12:00 시험: 반영됨 — 검수 「첫 검수 통과」'] });
  장쓰기(폴더, '261208-ACADEMY-sent-back', { 상태: '설계중', 검수행: '백엔드', 기록: [맡은줄, 닫은줄, 다시연줄, '- 2026-12-10 11:00 시험: 검수중', '- 2026-12-10 12:00 시험: 설계중 — 검수 「통과 못 함」'] });
  assert.deepEqual(센것(), [0, 0, 0, 0, 0, null]);
  // 설계로 되돌린 뒤 구현 회차가 새로 집어 반영했으면 그 회차를 센다(만든 12-08부터 반영한 12-11까지 사흘)
  장쓰기(폴더, '261208-ACADEMY-rebuilt', { 상태: '반영됨', 검수행: '백엔드', 기록: [맡은줄, 닫은줄, 다시연줄, '- 2026-12-10 11:00 시험: 설계중', '- 2026-12-10 12:00 기획: 기획됨', '- 2026-12-11 09:00 구현: 만드는중', '- 2026-12-11 10:00 구현: 검수중', '- 2026-12-11 11:00 구현: 반영됨 — 검수 「첫 검수 통과」'] });
  assert.deepEqual(센것(), [1, 1, 1, 0, 1, 3]);
});

test('반응 판정과 자율 공급은 닫은 날이 아니라 올린 날부터 잰다', async (t) => {
  const 폴더 = 임시판(t), id = '261208-ACADEMY-measured';
  장쓰기(폴더, id, { 검수행: '콘텐츠', 재는값: ['- 측정 경로: /korean/idioms/', '- 14일 목표: 방문 20회 이상, 전환율 20% 이상'], 기록: [맡은줄, `- 2026-12-10 10:00 개발 세션: 적음 — master ${커밋.결과.slice(0, 10)}`] });
  닫기(폴더, id, { 검수: '첫 검수 통과', 검수자: '6.3 아스트라', 결과: 'https://synk.im/korean/idioms/' });
  const 장 = 장읽기(폴더, id);
  assert.match(끝줄(폴더, id), /경로 「\/korean\/idioms\/」 올린날 「2026-12-10」/);
  assert.equal(반응.반영날(장), '2026-12-10');
  assert.equal(반응.경로소유정리([장]).get('/korean/idioms/').최신반영날, '2026-12-10');
  // 늦게 닫았어도 먼저 올라간 장이 그 뒤에 올라간 장의 자리를 가져가지 않는다
  const 뒤장 = '261209-ACADEMY-later';
  장쓰기(폴더, 뒤장, { 상태: '반영됨', 검수행: '콘텐츠', 기록: ['- 2026-12-11 08:00 구현: 검수중', '- 2026-12-11 09:30 구현: 반영됨 — 검수 「첫 검수 통과」 경로 「/korean/idioms/」'] });
  const 소유 = 반응.경로소유정리([장, 장읽기(폴더, 뒤장)]).get('/korean/idioms/');
  assert.deepEqual([소유.최신반영날, 소유.최신들, 소유.최신활성들, 소유.앞선들], ['2026-12-11', [뒤장], [뒤장], [id]]);
  const { deployedAtOf } = await import('../tools/오리진자율공급.mjs');
  assert.equal(deployedAtOf(읽기(폴더, id)), new Date(한국('2026-12-10T00:00:00')).toISOString());
  assert.equal(판밖.반영시각(장.기록.at(-1)), 한국('2026-12-10T00:00:00'));
  // 적기 줄의 글에 든 「: 반영됨」은 상태 줄이 아니다
  판.적기({ 폴더, id, 누가: '총괄', 글: '현재 상태: 반영됨 유지', 지적: true, 현재ms: 지금 + 86400000 });
  assert.equal(deployedAtOf(읽기(폴더, id)), new Date(한국('2026-12-10T00:00:00')).toISOString());
  // 판 안에서 반영한 줄과 손으로 적은 줄은 전처럼 적은 시각이다
  for (const 줄 of ['- 2026-12-11 09:30 구현: 반영됨 — 검수 「첫 검수 통과」', '- 2026-12-11 09:30 구현: 반영됨 — 글: 올린날 「2026-12-01」이라고 적었다']) {
    장쓰기(폴더, id, { 상태: '반영됨', 기록: ['- 2026-12-11 08:00 구현: 검수중', 줄] });
    assert.equal(deployedAtOf(읽기(폴더, id)), new Date(한국('2026-12-11T09:30:00')).toISOString());
    assert.equal(반응.반영날(장읽기(폴더, id)), '2026-12-11');
  }
});

test('판 밖 판별은 손으로 적은 반영됨이나 새로 집은 회차를 판 밖에서 닫은 것으로 보지 않는다', () => {
  const 줄 = (상태, 글 = '', 덧말 = {}) => ({ 종류: '상태', 상태, 글, 덧말, 날: '2026-12-10', ms: 지금 });
  const 맡음 = 줄('보류', '판 밖에서 만든다: 시험'), 닫음 = 줄('반영됨', '', { 올린날: '2026-12-10' });
  const 회차 = (...기록) => 판밖.판밖회차인가({ 기록 });
  assert.equal(회차(맡음, 닫음), true);
  assert.equal(회차(맡음, 닫음, 줄('닫음')), true);
  assert.equal(회차(맡음, 줄('반영됨')), false, '도구를 거치지 않은 줄');
  assert.equal(회차(맡음, 줄('반영됨', '', { 올린날: '2026-02-30' })), false);
  assert.equal(회차(줄('보류', '겹쳐서 멈춘다'), 닫음), false);
  assert.equal(회차(줄('검수중'), 닫음), false);
  assert.equal(회차(맡음, 닫음, 줄('만드는중'), 줄('설계중'), 줄('기획됨'), 줄('만드는중')), false, '되돌린 뒤 새로 집은 회차');
  assert.deepEqual([0, 1, 2, 3, 4, 5].map((i) => 판밖.판밖회차줄인가({ 기록: [맡음, 닫음, 줄('만드는중'), 줄('반영됨'), 줄('설계중'), 줄('만드는중')] }, i)), [false, true, true, true, false, false]);
  assert.equal(회차(), false);
  assert.equal(판밖.판밖회차인가(null), false);
  assert.equal(판밖.판밖맡은장인가({ 기록: [맡음, 줄('기획됨')] }), false);
  assert.equal(판밖.판밖보류인가(줄('보류', '판 밖에서 만든다 : 띄어 쓴 쌍점')), true);
});
