'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { execFileSync } = require('node:child_process');
const { 출처, 기준읽기, 기준글, 실사학습자리 } = require('../tools/영상기준.js');

// 자동 정리는 끈다. 커밋이 뒤에서 띄운 정리가 바로 다음 worktree add의 반쯤 만든 폴더를 지워, Linux에서 어쩌다 깨졌다(2026-12-24).
function git(뿌리, 인자, 날 = '2020-01-02') {
  return execFileSync('git', ['-c', 'user.name=시험', '-c', 'user.email=test@example.invalid', '-c', 'gc.auto=0', '-c', 'maintenance.auto=false',
    '-c', 'core.autocrlf=false', '-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgsign=false', ...인자], {
    cwd: 뿌리, encoding: 'utf8', windowsHide: true, stdio: 'pipe',
    env: { ...process.env, GIT_AUTHOR_DATE: 날 + 'T12:00:00Z', GIT_COMMITTER_DATE: 날 + 'T12:00:00Z' },
  }).trim();
}

function 저장소(t) {
  const 임시 = fs.mkdtempSync(path.join(os.tmpdir(), 'video-criteria-'));
  t.after(() => fs.rmSync(임시, { recursive: true, force: true, maxRetries: 3 }));
  const 공용 = path.join(임시, 'main'), 옛본 = path.join(임시, 'old');
  fs.mkdirSync(공용);
  git(공용, ['init', '-b', 'master']);
  const 행 = [1, 2, 3, 4, 5, 26].map(n => `| ${n} | 항목${n} | 첫 지적 | 확인 | 고침 |`);
  const 표 = path.join(공용, 출처.점검표);
  const 원본 = {
    제작규칙: '제작 원문', 제작절차: '제작 절차', 스킬: '## 열두 원칙 — 번호\n1. **행동을 봅니다.** 근거\n## 다음\n',
    점검표: ['## 점검표', ...행].join('\n') + '\n',
    흠갈래: '{"줄":[],"항목":{}}', 모음: '{"지적":[]}',
    LAB교훈: '{"교훈":[{"id":"L01","단계":["원본"],"할것":"글자 폭 확인"}]}',
    만족사례: '## 분야별 찾기\n| 분야 | 사례 |\n|---|---|\n| 연기 | S01 |\n## 사례\n### S01 · 연기\n- **좋았던 범위:** 표정\n- **방법:** 가까이 본다\n',
  };
  for (const [이름, 내용] of Object.entries(원본)) {
    const p = path.join(공용, 출처[이름]); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, 내용);
  }
  git(공용, ['add', '.']); git(공용, ['commit', '-m', '시작']);
  git(공용, ['worktree', 'add', '--detach', 옛본, 'HEAD']);
  const 편 = path.join(옛본, '오래된 편'); fs.mkdirSync(편);
  fs.writeFileSync(path.join(편, '컷표.json'), JSON.stringify({ 가까운사례: 'S01 — 연기' }));
  const 읽기 = () => 기준읽기(편, { 작업본: 옛본, 편이력: false });
  return { 공용, 옛본, 표, 원본, 읽기 };
}

test('공용 클론에 파일을 체크아웃하지 않은 일꾼은 자리 워크트리에서 기준을 읽는다', t => {
  const { 공용 } = 저장소(t);
  const 부모 = path.dirname(공용);
  const 클론 = path.join(부모, 'repo'), 자리 = path.join(부모, 'slot', '0');
  git(부모, ['clone', '--no-checkout', 공용, 클론]);
  git(클론, ['worktree', 'add', '--detach', 자리, 'HEAD']);
  const 읽기 = 작업본 => 기준읽기('그래픽', { 작업본, 편이력: false });
  assert.ok(!fs.existsSync(path.join(클론, 출처.점검표)));
  assert.equal(읽기(자리).기준판, 읽기(공용).기준판);
});

test('부분 사본에서는 점검표의 옛 판을 하나씩 따로 받지 않고 한 번에 받으며, 읽은 기준은 온전한 사본과 같다', t => {
  const { 공용, 표, 원본 } = 저장소(t);
  let 글 = 원본.점검표;
  for (const n of [1, 2, 3]) {
    글 = 글.replace(`항목${n} | 첫 지적`, `항목${n} | 지적 ${n}`);
    fs.writeFileSync(표, 글);
    git(공용, ['commit', '-am', `지적 ${n}`], `2020-01-0${n + 2}`);
  }
  git(공용, ['config', 'uploadpack.allowFilter', 'true']);
  git(공용, ['config', 'uploadpack.allowAnySHA1InWant', 'true']);
  const 부모 = path.dirname(공용), 부분 = path.join(부모, 'partial'), 자취 = path.join(부모, 'trace.json');
  git(부모, ['clone', '--filter=blob:none', pathToFileURL(공용).href, 부분]);
  const 읽기 = 작업본 => 기준읽기('그래픽', { 작업본, 편이력: false });
  const 전 = process.env.GIT_TRACE2_EVENT;
  process.env.GIT_TRACE2_EVENT = 자취;
  let 부분판;
  try { 부분판 = 읽기(부분).기준판; } finally {
    if (전 === undefined) delete process.env.GIT_TRACE2_EVENT; else process.env.GIT_TRACE2_EVENT = 전;
  }
  const 받기 = fs.readFileSync(자취, 'utf8').split('\n').filter(Boolean).map(줄 => JSON.parse(줄))
    .filter(일 => 일.event === 'start' && 일.argv.includes('fetch'));
  assert.equal(받기.length, 1, '옛 판 셋을 한 번에 받는다');
  assert.equal(부분판, 읽기(공용).기준판);
});

test('오래된 작업본에서 기존 1번 지적 한 줄을 보완하면 새 편과 재개의 근거·기준판이 즉시 바뀐다', t => {
  const { 공용, 옛본, 원본, 표, 읽기 } = 저장소(t);
  const 전 = 읽기();
  fs.writeFileSync(표, 원본.점검표.replace('항목1 | 첫 지적', '항목1 | 색이 또 흐립니다'));
  const 후 = 읽기();
  assert.equal(후.공용작업본, 공용);
  assert.notEqual(후.기준판, 전.기준판);
  assert.notEqual(후.피드백판, 전.피드백판);
  assert.deepEqual([후.최근지적[0].번호, 후.최근지적[0].말씀], [1, '색이 또 흐립니다']);
  assert.match(기준글(후), /색이 또 흐립니다/);
  assert.match(기준글(후), /좋았던 범위.*표정/);
  const 신규 = 기준읽기('그래픽', { 작업본: 옛본, 편이력: false });
  assert.equal(신규.피드백판, 후.피드백판);
  assert.equal(신규.최근지적[0].말씀, '색이 또 흐립니다');
  git(공용, ['commit', '-am', '지적 한 번 반영'], '2020-01-03');
  assert.equal(읽기().최근지적[0].번호, 1, '커밋 뒤에도 기존 번호가 앞에 온다');
  assert.equal(읽기().기준판, 후.기준판, 'Git 커밋만으로 작품 기준을 바꾸지 않는다');
  assert.equal(fs.readFileSync(path.join(옛본, 출처.점검표), 'utf8'), 원본.점검표);
});

test('공용본보다 먼저 받은 원격 지적은 곧바로 읽고, 양쪽 지적이 겹치면 명시적으로 재시도한다', t => {
  const { 공용, 옛본, 표, 읽기, 원본 } = 저장소(t);
  const 전 = 읽기();
  const 원격표 = path.join(옛본, 출처.점검표);
  fs.writeFileSync(원격표, 원본.점검표.replace('항목26 | 첫 지적', '항목26 | 손이 멈추는 버릇'));
  git(옛본, ['commit', '-am', '최신 번호 26'], '2020-01-03');
  git(공용, ['update-ref', 'refs/remotes/origin/master', git(옛본, ['rev-parse', 'HEAD'])]);
  const 후 = 읽기();
  assert.deepEqual(후.원격원문, ['점검표']);
  assert.equal(후.최근지적[0].번호, 26);
  assert.notEqual(후.피드백판, 전.피드백판);
  fs.writeFileSync(표, 원본.점검표.replace('항목26 | 첫 지적', '항목26 | 별도 보완'));
  assert.throws(읽기, /공용 수정과 받은 원격 기준/);
  fs.writeFileSync(표, fs.readFileSync(원격표));
  assert.equal(읽기().기준판, 후.기준판);
});

test('승인 사례와 지적을 읽지 못한 상태를 빈 결과로 성공 처리하지 않는다', t => {
  const { 공용, 표, 읽기, 원본 } = 저장소(t);
  fs.writeFileSync(표, 원본.점검표.replace('항목26 | 첫 지적 | 확인 | 고침', '항목26 | 중간 칸 없음'));
  assert.throws(읽기, /다섯 칸/);
  fs.writeFileSync(표, 원본.점검표);
  fs.writeFileSync(path.join(공용, 출처.만족사례), 원본.만족사례.replace('### S01', '### S02'));
  assert.throws(읽기, /S01.*찾지 못했습니다/);
  fs.unlinkSync(표);
  assert.throws(읽기, /ENOENT/);
});

test('편의 가까운사례가 바뀌면 다시 확인하고, LAB에서 나온 교훈은 LAB의 기준판만 바꾼다', t => {
  const { 공용, 옛본, 읽기, 원본 } = 저장소(t);
  const LAB = () => 기준읽기('LAB', { 작업본: 옛본, 편이력: false }).기준판;
  const 원래편 = 읽기().기준판, 원래LAB = LAB();
  fs.writeFileSync(path.join(공용, 출처.LAB교훈), 원본.LAB교훈.replace('글자 폭 확인', '말풍선까지 한 줄 폭으로'));
  assert.notEqual(LAB(), 원래LAB);
  assert.equal(읽기().기준판, 원래편);
  const 사례 = 원본.만족사례 + '\n### S02 · 소리\n- **좋았던 범위:** 음량\n';
  fs.writeFileSync(path.join(공용, 출처.만족사례), 사례);
  assert.equal(읽기().기준판, 원래편, '선택하지 않은 별도 사례가 추가됐다');
  fs.writeFileSync(path.join(옛본, '오래된 편', '컷표.json'), JSON.stringify({ 가까운사례: 'S02 — 목소리' }));
  const 새사례 = 읽기();
  assert.notEqual(새사례.기준판, 원래편);
  assert.match(기준글(새사례), /좋았던 범위.*음량/);
  fs.writeFileSync(path.join(공용, 출처.흠갈래), '{"줄":[{"번호":1,"올린검사":[{"검사":"색"}]}]}');
  assert.notEqual(읽기().기준판, 새사례.기준판);
});

test('컷순서만 있는 편에서 LAB을 지정해도 승인 사례를 편 경로에서 읽고, S01에서 S02로 바꾸면 기준과 검수 대상이 바뀐다', t => {
  const { 공용, 옛본, 원본 } = 저장소(t);
  const 편 = path.join(옛본, '오래된 편');
  const 표 = path.join(편, '컷순서.json');
  fs.renameSync(path.join(편, '컷표.json'), 표);
  fs.writeFileSync(path.join(공용, 출처.만족사례), 원본.만족사례 + '\n### S02 · 소리\n- **좋았던 범위:** 음량\n');
  const LAB = { 작업본: 옛본, 종류: 'LAB' };
  const 전 = 기준읽기(편, LAB);
  assert.equal(전.길, 'LAB');
  assert.equal(전.이력.길, 'LAB');
  assert.equal(전.만족사례.선택[0].id, 'S01');
  assert.match(기준글(전), /제작 방식 LAB/);
  assert.match(기준글(전), /좋았던 범위.*표정/);
  fs.writeFileSync(표, JSON.stringify({ 가까운사례: 'S02 — 목소리' }));
  const 후 = 기준읽기(편, LAB);
  assert.equal(후.만족사례.선택[0].id, 'S02');
  assert.match(기준글(후), /좋았던 범위.*음량/);
  assert.notEqual(후.기준판, 전.기준판);
  assert.equal(기준읽기(표, LAB).기준판, 후.기준판, '컷순서 파일을 직접 줄 때도 같다');
  const 지정표 = path.join(편, '이번주문.json');
  fs.writeFileSync(지정표, '{}');
  fs.writeFileSync(표, 'broken legacy JSON');
  assert.deepEqual(기준읽기(지정표, LAB).만족사례.선택, [], '명시한 표만 읽는다');
  fs.writeFileSync(path.join(편, '컷표.json'), '{}');
  assert.deepEqual(기준읽기(편, LAB).만족사례.선택, [], '현행 표가 있으면 옛 표로 물러나지 않는다');
});

test('최근 지적은 말씀 칸의 가장 늦은 날로 고른다 — 표 전체를 한 커밋에서 다시 써도 모든 줄이 「최근」이 되지 않는다(11-23 점검표 압축)', t => {
  const { 공용, 표, 읽기 } = 저장소(t);
  const 행 = { 1: '11-04 「가」', 2: '11-05 「나」 11-20 「다」', 3: '11-20 「라」', 4: '10-28 「마」', 5: '(심사에서 나옴) 11-08 바', 26: '11-07 「사」 11-23 「아」' };
  const 쓰기 = 바꿈 => fs.writeFileSync(표, ['## 점검표', ...Object.entries({ ...행, ...바꿈 }).map(([n, 말씀]) => `| ${n} | 항목${n} | ${말씀} | 확인 | 고침 |`)].join('\n') + '\n');
  쓰기({});
  git(공용, ['commit', '-am', '표 전체를 한 번에 다시 씀'], '2026-11-23');
  const 한꺼번에 = 읽기();
  assert.deepEqual(한꺼번에.최근지적.map(x => x.번호), [26, 3, 2], '가장 늦은 말씀(11-23) 하나와 그다음 날들만 앞에 온다');
  쓰기({ 1: '11-04 「가」 11-24 「새 말씀」' });
  assert.equal(읽기().최근지적[0].번호, 1, '아직 커밋하지 않은 새 말씀이 맨 앞에 온다');
  쓰기({ 3: '12-28 「연말」', 4: '01-03 「새해」' });
  git(공용, ['commit', '-am', '해를 넘긴 말씀'], '2027-01-05');
  assert.equal(읽기().최근지적[0].번호, 4, '해가 없는 01-03은 고친 해(2027)로, 12-28은 그 앞 해로 읽는다');
});

// 컨셉 팩(2026-11-24) — 컷표 「컨셉」에 이름을 적은 편만 그 팩을 읽는다. 설계 docs/마케팅/제작양식/영상양식/컨셉팩_설계_20261124.md
const { 팩자리 } = require('../tools/영상기준.js');
function 팩시험(t) {
  const 저 = 저장소(t);
  const 행 = { 1: '11-04 「가」', 2: '11-05 「나」', 3: '11-20 「다」', 4: '10-28 「라」', 5: '11-08 「마」', 26: '11-23 「바」' };
  fs.writeFileSync(저.표, ['## 점검표', ...Object.entries(행).map(([n, 말씀]) => `| ${n} | 항목${n} | ${말씀} | 확인${n} | 고침${n} |`)].join('\n') + '\n');
  const 편표 = path.join(저.옛본, '오래된 편', '컷표.json');
  const 편쓰기 = 컨셉 => fs.writeFileSync(편표, JSON.stringify({ 가까운사례: 'S01 — 연기', ...(컨셉 === undefined ? {} : { 컨셉 }) }));
  const 팩 = (덧 = {}) => ({ 팩: 1, 컨셉: '코믹', 컨셉감독: { 무엇으로이기나: '웃김', 먼저볼공통줄: { 줄: [4] } },
    작가: [{ 번: '코믹-작가-1', 기준: '되풀이하다 뒤집는다', 근거: 'S55' }],
    촬영감독: [{ 번: '코믹-촬영-1', 기준: '표정이 웃음인 판은 6~8초 한 샷', 근거: 'S44', 공통과다름: 26 }], ...덧 });
  const 팩쓰기 = (값, 뿌리 = 저.공용) => {
    const p = path.join(뿌리, 팩자리, '코믹.json'); fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, typeof 값 === 'string' ? 값 : JSON.stringify(값));
  };
  return { ...저, 편쓰기, 팩, 팩쓰기 };
}

test('컨셉이 없는 편은 팩 파일이 생겨도 출력과 기준판이 그대로다', t => {
  const { 읽기, 편쓰기, 팩, 팩쓰기 } = 팩시험(t);
  편쓰기();
  const 전 = 읽기();
  팩쓰기(팩());
  const 후 = 읽기();
  assert.equal(후.기준판, 전.기준판);
  assert.equal(기준글(후), 기준글(전));
  assert.equal('팩' in 후, false);
});

test('컨셉 팩이 있으면 팩 줄을 보이고, 공통과 다른 줄은 점검표 질문을 팩 문장으로 바꾸고, 먼저 볼 줄을 최근 지적에 더한다', t => {
  const { 읽기, 편쓰기, 팩, 팩쓰기 } = 팩시험(t);
  편쓰기();
  const 없음 = 읽기();
  assert.deepEqual(없음.최근지적.map(x => x.번호), [26, 3, 5]);
  팩쓰기(팩());
  편쓰기('코믹');
  const 후 = 읽기();
  assert.equal(후.팩.컨셉, '코믹');
  assert.notEqual(후.기준판, 없음.기준판, '팩을 읽는 편은 기준판이 바뀐다');
  const 글 = 기준글(후);
  assert.match(글, /컨셉 팩 「코믹」 웃김/);
  assert.match(글, /코믹-촬영-1 {2}표정이 웃음인 판은 6~8초 한 샷 {2}\(점검표 #26 대신\)/);
  assert.match(글, /코믹-작가-1 {2}되풀이하다 뒤집는다/);
  assert.match(글, /먼저 볼 점검표 줄 {2}#4/);
  assert.match(글, /^컨셉팩 {2}.*코믹\.json$/m);
  const 줄26 = 후.최근지적.find(x => x.번호 === 26);
  assert.match(줄26.확인, /팩 줄을 기준으로 본다\(코믹-촬영-1\)\. 표정이 웃음인 판은/);
  assert.equal(후.점검표.find(x => x.번호 === 26).확인, 줄26.확인, '종전 지적 목록도 같은 문장이다');
  assert.equal(후.점검표.find(x => x.번호 === 3).확인, '확인3', '팩이 다루지 않는 줄은 그대로다');
  assert.deepEqual(후.최근지적.map(x => x.번호), [26, 3, 5, 4]);
  assert.equal(후.최근지적.at(-1).먼저볼, '코믹');
  팩쓰기(팩({ 작가: [{ 번: '코믹-작가-1', 기준: '끝에 반전 한 번', 근거: 'S19' }] }));
  assert.notEqual(읽기().기준판, 후.기준판, '팩을 고치면 그 컨셉 편의 기준판이 바뀐다');
});

test('팩이 없는 컨셉과 이름 꼴이 아닌 컨셉은 멈추지 않고 공통 기준만 쓴다', t => {
  const { 공용, 읽기, 편쓰기, 팩, 팩쓰기 } = 팩시험(t);
  편쓰기();
  const 없음 = 읽기();
  팩쓰기(팩());
  편쓰기('감동');
  const 감동 = 읽기();
  assert.equal(감동.팩.없음, true);
  assert.equal(감동.기준판, 없음.기준판, '팩이 없으면 기준이 같으니 기준판도 같다');
  assert.match(기준글(감동), /컨셉 「감동」의 팩이 아직 없습니다\. 공통 기준만 적용합니다\./);
  assert.deepEqual(감동.최근지적.map(x => x.확인), 없음.최근지적.map(x => x.확인));
  fs.writeFileSync(path.join(공용, 팩자리, '..', '밖.json'), JSON.stringify(팩({ 컨셉: '밖' })));
  편쓰기('../밖');
  const 밖 = 읽기();
  assert.equal(밖.팩.없음, true);
  assert.match(밖.팩.까닭, /글자와 숫자/);
  편쓰기('');
  assert.equal('팩' in 읽기(), false, '빈 컨셉은 컨셉이 없는 것과 같다');
});

test('깨진 팩은 빈 결과로 넘기지 않는다', t => {
  const { 읽기, 편쓰기, 팩, 팩쓰기 } = 팩시험(t);
  편쓰기('코믹');
  팩쓰기('{ 깨진');
  assert.throws(읽기, /컨셉 팩 .*코믹\.json을 읽을 수 없습니다/);
  팩쓰기(팩({ 컨셉: '감동' }));
  assert.throws(읽기, /파일 이름과 다릅니다/);
  팩쓰기(팩({ 촬영감독: [{ 번: '코믹-촬영-1', 기준: '한 샷', 공통과다름: 99 }] }));
  assert.throws(읽기, /점검표에 없는 번호 99/);
  팩쓰기(팩({ 작가: { 번: '코믹-작가-1' } }));
  assert.throws(읽기, /줄 목록이어야/);
  팩쓰기(팩({ 작가: [{ 번: '코믹-작가-1', 기준: ' ' }] }));
  assert.throws(읽기, /「번」과 「기준」/);
});

// 11-24 유호님 「컨셉마다 전부 기승전결 적용해서 만드는거 적용 되어있어?」 → 「넣어줘」
test('팩의 기승전결 모양을 한 줄로 보이고, 검사가 있는 팩은 T24가 본다고 알리며, 빈 띠가 있는 모양은 멈춘다', t => {
  const { 읽기, 편쓰기, 팩, 팩쓰기 } = 팩시험(t);
  const 모양 = { 기: '버릇을 세운다', 승: '되풀이해 쌓는다', 전: '터지기 직전', 결: '반전 한 방' };
  편쓰기('코믹');
  팩쓰기(팩());
  assert.doesNotMatch(기준글(읽기()), /기승전결/, '모양이 없는 팩은 그 줄을 쓰지 않는다');
  팩쓰기(팩({ 기승전결: { 모양, 검사: { 가장센: '결' }, 근거: 'S55' } }));
  const 후 = 읽기();
  assert.deepEqual(후.팩.모양, { ...모양, 검사: true });
  assert.match(기준글(후), /^ {2}기승전결 {2}기 버릇을 세운다 → 승 되풀이해 쌓는다 → 전 터지기 직전 → 결 반전 한 방 {2}\(컷 연속성 검사 T24가 감정흐름으로 본다\)$/m);
  팩쓰기(팩({ 기승전결: { 모양, 근거: '바깥 본보기' } }));
  assert.match(기준글(읽기()), /^ {2}기승전결 {2}기 버릇을 세운다 → .* → 결 반전 한 방$/m, '검사가 없는 팩은 모양만');
  팩쓰기(팩({ 기승전결: { 모양: { ...모양, 결: ' ' } } }));
  assert.throws(읽기, /기승전결\.모양은 기 · 승 · 전 · 결마다 한 문장/);
  팩쓰기(팩({ 기승전결: '반전' }));
  assert.throws(읽기, /기승전결\.모양은/);
});

// 11-24 유호님 「컨셉별로 카메라 엥글 사용법이 다 재각각일텐데 … 각 카메라감독이 잘 배치되어있는지」 → 「재서 넣어 줘」
test('팩의 앵글 견줄 값을 한 줄로 보이고, 20컷이 안 되면 참고만이라고 알리며, 꼴이 틀리면 멈춘다', t => {
  const { 읽기, 편쓰기, 팩, 팩쓰기 } = 팩시험(t);
  const 앵글 = { 잰컷: 69, 가까이: 38, 눈높이밖: 25, 정면밖: 55, 뻔한앵글: 12, 크기: { 클로즈: 20 }, 근거: '본보기 둘' };
  편쓰기('코믹');
  팩쓰기(팩());
  assert.doesNotMatch(기준글(읽기()), /촬영 견줄 값/, '앵글이 없는 팩은 그 줄을 쓰지 않는다');
  팩쓰기(팩({ 앵글 }));
  const 후 = 읽기();
  assert.deepEqual(후.팩.앵글, { 잰컷: 69, 가까이: 38, 눈높이밖: 25, 정면밖: 55, 뻔한앵글: 12 });
  assert.match(기준글(후), /^ {2}촬영 견줄 값 {2}가까운 컷 38% · 눈높이 밖 25% · 정면 밖 55% · 사람 컷의 허리 위 · 눈높이 · 정면 12% {2}\(본보기 69컷 — 컷 연속성 검사 T29가 견준다\)$/m);
  팩쓰기(팩({ 앵글: { ...앵글, 잰컷: 3 } }));
  assert.match(기준글(읽기()), /\(본보기 3컷 — 컷이 적어 참고만 한다\)$/m);
  팩쓰기(팩({ 앵글: { ...앵글, 정면밖: 120 } }));
  assert.throws(읽기, /앵글\(과 앵글\.만족\)은 잰컷\(수\)과 가까이 · 눈높이밖 · 정면밖 · 뻔한앵글\(0~100\)/);
  팩쓰기(팩({ 앵글: { ...앵글, 잰컷: '69' } }));
  assert.throws(읽기, /앵글\(과 앵글\.만족\)은 잰컷/);
  // 만족하신 우리 편의 앵글(11-24 「재서 올려 줘」) — 20컷 넘게 쟀으면 검사는 그 값과 견주고 본보기는 참고로 남는다
  const 만족 = { 잰컷: 41, 가까이: 52, 눈높이밖: 10, 정면밖: 45, 뻔한앵글: 20, 근거: 'S44 · S55' };
  팩쓰기(팩({ 앵글: { ...앵글, 만족 } }));
  const 만족후 = 읽기();
  assert.deepEqual(만족후.팩.앵글.만족, { 잰컷: 41, 가까이: 52, 눈높이밖: 10, 정면밖: 45, 뻔한앵글: 20 });
  assert.match(기준글(만족후), /^ {2}만족하신 편의 앵글 {2}가까운 컷 52% · 눈높이 밖 10% · 정면 밖 45% · 사람 컷의 허리 위 · 눈높이 · 정면 20% {2}\(41컷 — 컷 연속성 검사 T29가 견준다\)$/m);
  assert.match(기준글(만족후), /^ {2}촬영 견줄 값 {2}.*\(본보기 69컷 — 참고\)$/m);
  팩쓰기(팩({ 앵글: { ...앵글, 만족: { ...만족, 잰컷: 8 } } }));
  const 적음 = 기준글(읽기());
  assert.match(적음, /\(8컷 — 컷이 적어 참고만 한다\)$/m);
  assert.match(적음, /\(본보기 69컷 — 컷 연속성 검사 T29가 견준다\)$/m);
  팩쓰기(팩({ 앵글: { ...앵글, 만족: { ...만족, 가까이: -1 } } }));
  assert.throws(읽기, /앵글\(과 앵글\.만족\)은/);
});

test('공용본에 아직 없는 팩도 받은 원격에 있으면 그 팩을 읽는다', t => {
  const { 공용, 옛본, 읽기, 편쓰기, 팩, 팩쓰기 } = 팩시험(t);
  git(공용, ['add', '.']); git(공용, ['commit', '-m', '점검표 날짜'], '2020-01-03');
  git(옛본, ['checkout', '--detach', git(공용, ['rev-parse', 'HEAD'])]);
  편쓰기('코믹');
  팩쓰기(팩(), 옛본);
  git(옛본, ['add', 팩자리]); git(옛본, ['commit', '-m', '코믹 팩'], '2020-01-04');
  git(공용, ['update-ref', 'refs/remotes/origin/master', git(옛본, ['rev-parse', 'HEAD'])]);
  assert.equal(fs.existsSync(path.join(공용, 팩자리, '코믹.json')), false);
  const 후 = 읽기();
  assert.equal(후.팩.컨셉, '코믹');
  assert.ok(후.원격원문.includes('컨셉팩'));
  assert.match(기준글(후), /^컨셉팩 {2}git show [0-9a-f]+:docs\/마케팅\/제작양식\/영상양식\/컨셉팩\/코믹\.json$/m);
});

// 11-25 유호님 「카메라감독한테 몇미리(렌즈mm) 이것도 설정하는게 있어야」 → 「지금 해 줘」
test('팩이 있는 편은 렌즈 계획의 그 컨셉 줄을 보이고, 렌즈 계획이 바뀌어도 기준판은 그대로다', t => {
  const { 읽기, 편쓰기, 팩, 팩쓰기, 공용 } = 팩시험(t);
  편쓰기('코믹');
  팩쓰기(팩());
  const 전 = 읽기();
  assert.doesNotMatch(기준글(전), /렌즈 출발 묶음/, '렌즈 계획이 없으면 그 줄을 쓰지 않는다');
  const 쓰기 = 글 => fs.writeFileSync(path.join(공용, 'docs', '마케팅', '제작양식', '영상양식', '렌즈_계획.md'), 글);
  쓰기(['# 렌즈', '', '## 컨셉마다 출발 묶음', '', '| 컨셉 | 출발 묶음 | 까닭 |', '|---|---|---|',
    '| 코믹 | 24 · 35 · 50 | 몸 개그는 넓게 |', '| 감동 | 35 · 85 | 얼굴은 85 |', '', '## 고르는 법', '', '| 코믹 | 99 | 다른 절의 줄 |', ''].join('\n'));
  const 후 = 읽기();
  assert.deepEqual(후.팩.렌즈, { 묶음: '24 · 35 · 50', 까닭: '몸 개그는 넓게' });
  assert.match(기준글(후), /^ {2}렌즈 출발 묶음 {2}24 · 35 · 50mm — 몸 개그는 넓게 {2}\(docs\/마케팅\/제작양식\/영상양식\/렌즈_계획\.md/m);
  assert.equal(후.기준판, 전.기준판, '출발값이라 첫 컷 확인을 다시 받지 않는다');
  쓰기('## 컨셉마다 출발 묶음\n\n| 감동 | 35 · 85 | 얼굴은 85 |\n');
  assert.equal(읽기().팩.렌즈, undefined, '그 컨셉 줄이 없으면 보이지 않는다');
});

// 11-25 유호님 「불릿샷이나 이런거 카메라 앵글 효과가 이것보다 훨씬 많을텐데 너무 없는데?」
test('팩이 있는 편은 카메라 기법 사전의 그 컨셉 줄(자주 · 한 방 · 피함 · 요령)을 보이고, 사전이 바뀌거나 깨져도 기준판은 그대로다', t => {
  const { 읽기, 편쓰기, 팩, 팩쓰기, 공용 } = 팩시험(t);
  편쓰기('코믹');
  팩쓰기(팩());
  const 전 = 읽기();
  assert.doesNotMatch(기준글(전), /카메라 기법/, '사전이 없으면 그 줄을 쓰지 않는다');
  const 쓰기 = 글 => fs.writeFileSync(path.join(공용, 'docs', '마케팅', '제작양식', '영상양식', '카메라기법.json'), 글);
  쓰기(JSON.stringify({ 기법: [], 컨셉: { 코믹: { 최소: 3, 자주: ['크래시 줌', '휩 팬 전환'], 한방: ['정지 화면'], 피함: [], 요령: '웃음은 박자다.' } } }));
  const 후 = 읽기();
  assert.deepEqual(후.팩.기법, { 최소: 3, 자주: ['크래시 줌', '휩 팬 전환'], 한방: ['정지 화면'], 피함: [], 요령: '웃음은 박자다.' });
  assert.match(기준글(후), /^ {2}카메라 기법 {2}자주 크래시 줌 · 휩 팬 전환 {2}\/ {2}한 방 정지 화면 {2}\(고정 말고 3가지부터 · docs\/마케팅\/제작양식\/영상양식\/카메라기법\.json · 컷표 「앵글\.기법」에 적는다\)$/m);
  assert.match(기준글(후), /^ {2}카메라 기법 요령 {2}웃음은 박자다\.$/m);
  assert.equal(후.기준판, 전.기준판, '출발값이라 첫 컷 확인을 다시 받지 않는다');
  쓰기('{ 깨진');
  assert.equal(읽기().팩.기법, undefined, '깨진 사전은 보이지 않고 넘어간다(사전 꼴은 tests/카메라기법.test.js가 본다)');
});

// 11-25 유호님 「각 컨셉마다 자막이나 CG나 모션그래픽을 어떻게 넣을지 … 특히 자막이 가장 문제야」
test('팩이 있는 편은 글자 · CG 사전의 그 컨셉 줄과 말자막 꼴을 보이고, 사전이 바뀌거나 깨져도 기준판은 그대로다', t => {
  const { 읽기, 편쓰기, 팩, 팩쓰기, 공용 } = 팩시험(t);
  편쓰기('코믹');
  팩쓰기(팩());
  const 전 = 읽기();
  assert.doesNotMatch(기준글(전), /글자 · CG/, '사전이 없으면 그 줄을 쓰지 않는다');
  const 쓰기 = 글 => fs.writeFileSync(path.join(공용, 'docs', '마케팅', '제작양식', '영상양식', '글자CG.json'), 글);
  const 줄 = 자막 => JSON.stringify({ 종류: [], 컨셉: { 코믹: { 자주: ['말자막', '이름표'], 한방: ['소리말'], 피함: ['노랫말'], 요령: '말자막은 심심하게.', 자막 } } });
  쓰기(줄({ 상태: '견본 고르심 전', 견본: '자막견본-코믹-20261125' }));
  const 후 = 읽기();
  assert.deepEqual(후.팩.글자.자주, ['말자막', '이름표']);
  assert.match(기준글(후), /^ {2}글자 · CG {2}자주 말자막 · 이름표 {2}\/ {2}한 방 소리말 {2}\/ {2}피함 노랫말 {2}\(docs\/마케팅\/제작양식\/영상양식\/글자CG\.json · 컷표 「글자」의 종류에 적는다\)$/m);
  assert.match(기준글(후), /^ {2}글자 요령 {2}말자막은 심심하게\.$/m);
  assert.match(기준글(후), /^ {2}말자막 꼴 {2}견본 고르심 전 — 실제 장면 위 시안 둘을 먼저 만들어 고르시게 한다\(견본 자막견본-코믹-20261125\)$/m);
  assert.equal(후.기준판, 전.기준판, '출발값이라 첫 컷 확인을 다시 받지 않는다');
  쓰기(줄({ 상태: '고르심', 꼴: '어두운 둥근 상자 안 SUIT SemiBold 64px · 말하는 사람 색' }));
  assert.match(기준글(읽기()), /^ {2}말자막 꼴 {2}어두운 둥근 상자 안 SUIT SemiBold 64px · 말하는 사람 색$/m, '고르신 꼴은 그대로 보인다');
  쓰기('{ 깨진');
  assert.equal(읽기().팩.글자, undefined, '깨진 사전은 보이지 않고 넘어간다(사전 꼴은 tests/글자CG.test.js가 본다)');
});

// 11-29 유호님 「말그대로 기본이고 기본에서 추가로 여러 색감을 적용할수있게 준비해두자. 그래야 컨셉에따라 스토리에따라 골라쓰면 되니까」
test('팩이 있는 편은 색감 이름 표의 그 컨셉 줄(기본 · 스토리에 따라 고를 것)을 보이고, 표가 바뀌거나 깨져도 기준판은 그대로다', t => {
  const { 읽기, 편쓰기, 팩, 팩쓰기, 공용 } = 팩시험(t);
  편쓰기('코믹');
  팩쓰기(팩());
  const 전 = 읽기();
  assert.doesNotMatch(기준글(전), /^ {2}색감 /m, '표가 없으면 그 줄을 쓰지 않는다');
  const 쓰기 = 글 => fs.writeFileSync(path.join(공용, 'docs', '마케팅', '제작양식', '영상양식', '색감이름.json'), 글);
  const 이름 = ['시스루', '16mm', '팝', '맑음'].map(x => ({ 이름: x }));
  쓰기(JSON.stringify({ 이름, 컨셉: { 코믹: { 기본: '시스루', 상태: '고르심', 고를것: ['16mm', '팝', '없는색', '시스루', '팝'] } } }));
  const 후 = 읽기();
  assert.deepEqual(후.팩.색감, { 기본: '시스루', 상태: '고르심', 고를것: ['16mm', '팝'] }, '표에 없는 이름 · 기본과 같은 이름 · 겹친 이름은 뺀다');
  assert.match(기준글(후), /^ {2}색감 {2}기본 시스루 {2}\/ {2}스토리에 따라 16mm · 팝 {2}\(docs\/마케팅\/제작양식\/영상양식\/색감이름\.json · 컷표 「색감」에 하나를 적는다\)$/m);
  assert.equal(후.기준판, 전.기준판, '출발값이라 첫 컷 확인을 다시 받지 않는다');
  const 표원문 = 후.원문.find(x => x.이름 === '색감이름');
  assert.ok(표원문 && /색감이름\.json$/.test(표원문.경로) && 표원문.지문, '원문 목록에 색감 이름 표의 경로와 지문이 있다');
  쓰기(JSON.stringify({ 이름, 컨셉: { 코믹: { 기본: '맑음', 상태: '제안', 고를것: ['팝'] } } }));
  const 제안 = 읽기();
  assert.match(기준글(제안), /^ {2}색감 {2}기본 맑음\(제안 — 첫 편에서 같은 장면 비교로 여쭙는다\) {2}\/ {2}스토리에 따라 팝 /m);
  assert.equal(제안.기준판, 전.기준판, '표를 바꿔도 기준판은 그대로다');
  assert.notEqual(제안.원문.find(x => x.이름 === '색감이름').지문, 표원문.지문, '원문 지문은 표를 따라 바뀐다');
  쓰기(JSON.stringify({ 이름, 컨셉: { 코믹: { 기본: '시스루오타', 상태: '고르심', 고를것: ['팝'] } } }));
  assert.match(기준글(읽기()), /^ {2}색감 {2}기본 「시스루오타」은 색감 이름 표에 없다 — 표를 고친다 {2}\/ {2}스토리에 따라 팝 /m, '오타를 견본부터로 보이지 않는다');
  쓰기(JSON.stringify({ 이름, 컨셉: { 코믹: { 기본: null, 상태: '기본값 없음', 고를것: ['16mm'] } } }));
  assert.match(기준글(읽기()), /^ {2}색감 {2}기본 없음 — 같은 장면 견본을 먼저 보여 드려 고르시게 한다 {2}\/ {2}스토리에 따라 16mm /m);
  쓰기('{ 깨진');
  const 깨짐 = 읽기();
  assert.equal(깨짐.팩.색감, undefined, '깨진 표는 보이지 않고 넘어간다');
  assert.equal(깨짐.기준판, 전.기준판, '깨진 표도 기준판을 흔들지 않는다');
});

test('색감 이름 표 — 「컨셉」이 컨셉 팩과 같은 아홉이고, 기본 · 고를 것이 표의 이름이며, 상태가 정해진 말이다', () => {
  const 뿌리 = path.join(__dirname, '..');
  const 표 = JSON.parse(fs.readFileSync(path.join(뿌리, 'docs', '마케팅', '제작양식', '영상양식', '색감이름.json'), 'utf8'));
  const 이름들 = new Set(표.이름.map(x => x.이름));
  const 팩들 = fs.readdirSync(path.join(뿌리, 'docs', '마케팅', '제작양식', '영상양식', '컨셉팩')).filter(f => f.endsWith('.json')).map(f => f.replace(/\.json$/, ''));
  const 컨셉들 = Object.keys(표.컨셉).filter(k => k !== '읽는법');
  assert.deepEqual(컨셉들.sort(), 팩들.sort(), '컨셉 팩과 같은 아홉');
  for (const c of 컨셉들) {
    const 줄 = 표.컨셉[c];
    assert.ok(['고르심', '제안', '기본값 없음'].includes(줄.상태), `${c}: 상태 ${줄.상태}`);
    if (줄.상태 === '기본값 없음') assert.equal(줄.기본, null, `${c}: 기본값 없음이면 기본은 null`);
    else assert.ok(이름들.has(줄.기본), `${c}: 기본 「${줄.기본}」이 표에 없다`);
    assert.ok(Array.isArray(줄.고를것) && 줄.고를것.length, `${c}: 고를 것이 비었다`);
    for (const n of 줄.고를것) assert.ok(이름들.has(n) && n !== 줄.기본, `${c}: 고를 것 「${n}」`);
    assert.ok(typeof 줄.근거 === 'string' && 줄.근거.trim(), `${c}: 근거`);
  }
});

// 11-25 — 두 세션이 같은 날 S66을 하나씩 붙여 영상기준이 앞의 S66(펠트 대화극)만 읽었다. 번호는 장부에서 하나다
test('만족 사례 장부 — S 번호가 겹치지 않는다', () => {
  const 글 = fs.readFileSync(path.join(__dirname, '..', 'docs', '마케팅', '제작양식', '만족사례_장부.md'), 'utf8');
  const 번호 = [...글.matchAll(/^### (S\d+)\b/gm)].map(m => m[1]);
  assert.ok(번호.length > 60, `사례 ${번호.length}개`);
  const 겹침 = 번호.filter((n, i) => 번호.indexOf(n) !== i);
  assert.deepEqual(겹침, [], `겹친 번호 ${겹침.join(' · ')} — 새 사례는 장부 끝 번호의 다음을 쓴다`);
});

// 12-17 대본 대결, 공동 스토리보드와 타사 교차 검수 사전
test('컨셉 주전 사전 — 아홉 컨셉과 일일 갈래가 다 있고, 영상기준이 출력하되 기존 기준판 지문은 흔들지 않는다', t => {
  const 뿌리 = path.join(__dirname, '..');
  const 사전경로 = path.join('docs', '마케팅', '제작양식', '영상양식', '컨셉주전.json');
  const 사전 = JSON.parse(fs.readFileSync(path.join(뿌리, 사전경로), 'utf8'));
  const 팩들 = fs.readdirSync(path.join(뿌리, 팩자리)).filter(f => f.endsWith('.json')).map(f => f.replace(/\.json$/, ''));
  assert.deepEqual(Object.keys(사전.컨셉).sort(), 팩들.sort(), '컨셉 팩과 같은 아홉 컨셉');
  for (const c of 팩들) {
    const 줄 = 사전.컨셉[c];
    for (const k of ['방식', '전반전', '후반전', '교차검수', '근거']) {
      assert.ok(typeof 줄[k] === 'string' && 줄[k].trim(), `${c}.${k}`);
    }
    assert.ok(Array.isArray(줄.편집참여) && 줄.편집참여.length >= 1, `${c}.편집참여`);
    const 단독 = ['뮤직', '스릴러'].includes(c);
    assert.deepEqual(줄.지시문주전, 단독 ? ['gemini'] : ['gemini', 'gpt']);
    assert.match(줄.방식, 단독 ? /원스톱/ : /공동/);
    assert.match(줄.교차검수, /클로드 Fable 5\.2/);
    assert.equal(줄.카본맹검생략, true);
    if (['코믹', '감동', 'B급', '멜로'].includes(c)) {
      assert.equal(줄.방식, '2안 대본 + 제미나이·GPT 공동 스토리보드');
      assert.match(줄.대본주전, /2안 블라인드 대결/);
    }
    if (c === '홍보') assert.match(줄.대본주전, /오푸스 초안 금지/);
  }
  assert.deepEqual(사전.컨셉.비주얼.편집참여, ['gemini', 'gpt']);
  assert.deepEqual(사전.컨셉.스펙터클.편집참여, ['gemini', 'gpt']);
  assert.match(사전.컨셉.비주얼.교차검수, /제미나이 · GPT는 독립 눈에서 제외/);
  assert.match(사전.공통원칙.한창완결, /사용자 창 이동 0회/);
  assert.equal(사전.공통원칙.바통터치, undefined, '창 이동을 부르는 수동 바통터치 항목은 두지 않는다');
  for (const g of ['LAB', '그래픽', '컷표영상']) assert.ok(사전.일일갈래?.[g], `일일갈래.${g}`);

  const { 읽기, 편쓰기, 팩, 팩쓰기, 공용, 옛본 } = 팩시험(t);
  편쓰기('코믹');
  팩쓰기(팩());
  const 전 = 읽기();
  const 그래픽전 = 기준읽기('그래픽', { 작업본: 공용, 편이력: false });
  assert.doesNotMatch(기준글(전), /3사 주전 배치/, '사전이 없는 저장소에서는 줄을 쓰지 않고 깨지지 않는다');

  const 쓰기 = 글 => fs.writeFileSync(path.join(공용, 사전경로), 글);
  쓰기(fs.readFileSync(path.join(뿌리, 사전경로), 'utf8'));
  const 후 = 읽기();
  const 그래픽후 = 기준읽기('그래픽', { 작업본: 공용, 편이력: false });
  assert.equal(후.기준판, 전.기준판, '주전 사전이 추가되거나 바뀌어도 진행 중 편의 기준판은 그대로다');
  assert.equal(그래픽후.기준판, 그래픽전.기준판, '일일 갈래 기준판도 주전 사전 추가 전후로 그대로다');
  assert.equal(후.팩.주전.방식, '2안 대본 + 제미나이·GPT 공동 스토리보드');
  assert.match(기준글(후), /3사 주전 배치 {2}\[2안 대본 \+ 제미나이·GPT 공동 스토리보드\] 전반전: .*제미나이 4.*GPT 6\.3 Astra/);
  assert.match(기준글(후), /타사 교차 검수 {2}클로드 Fable 5\.2.*\(제미나이 편집본은 카본 웹 맹검 생략\)/);
  assert.match(기준글(후), /한 창 완결 {2}유호님은 처음 여신 한 창.*사용자 창 이동 0회/);

  // 정본 스킬 원문이 바뀌면 기준판은 정상적으로 바뀐다(CA7: 상수 해시 대신 전후 비교로 회귀와 정당한 변경을 구분)
  const 스킬경로 = path.join(공용, '.claude', 'skills', 'synk-video', 'SKILL.md');
  const 원래스킬 = fs.readFileSync(스킬경로, 'utf8');
  fs.writeFileSync(스킬경로, `${원래스킬}\n<!-- 기준판 변동 확인 -->\n`, 'utf8');
  assert.notEqual(기준읽기('그래픽', { 작업본: 공용, 편이력: false }).기준판, 그래픽후.기준판, '정본 스킬 수정은 기준판에 반영된다');
  fs.writeFileSync(스킬경로, 원래스킬, 'utf8');

  const 일일 = 기준읽기('LAB', { 작업본: 옛본, 편이력: false });
  assert.ok(일일.일일주전?.정기예약);
  assert.match(기준글(일일), /\[3사 주전 배치 · LAB\]/);

  // GA5: 컨셉이 있는 편을 --종류 그래픽(일일 갈래)으로 읽어도 컨셉 팩과 일일 갈래 배치가 함께 출력된다
  const 복합 = 기준읽기(path.join(옛본, '오래된 편'), { 작업본: 옛본, 종류: '그래픽', 편이력: false });
  assert.match(기준글(복합), /3사 주전 배치 {2}\[2안 대본 \+ 제미나이·GPT 공동 스토리보드\]/);
  assert.match(기준글(복합), /\[3사 주전 배치 · 그래픽\]/);

  쓰기('{ 깨진');
  const 깨짐 = 읽기();
  assert.equal(깨짐.팩.주전, undefined);
  assert.equal(깨짐.기준판, 전.기준판);
});

test('PULSE 실사 자동 학습(12-07) — 파일이 없거나 비거나 깨져도 기준판 · 원문 목록이 같고, 있으면 참고 블록만 더한다', t => {
  const { 공용, 읽기 } = 저장소(t);
  const 없음 = 읽기();
  assert.equal(없음.실사학습, undefined, '파일이 없으면 실사학습 칸도 없다');
  assert.doesNotMatch(기준글(없음), /PULSE 실사 자동 학습/);
  const 파일 = path.join(공용, 실사학습자리);
  fs.mkdirSync(path.dirname(파일), { recursive: true });
  fs.writeFileSync(파일, '');
  assert.equal(읽기().기준판, 없음.기준판, '빈 파일은 없는 것과 같다');
  fs.writeFileSync(파일, '{ 깨짐');
  assert.equal(읽기().실사학습, undefined, '깨진 파일은 블록 없이 넘어간다');
  fs.writeFileSync(파일, JSON.stringify({ 판: 1, 표본상태: '가설단계', 스캔편수: 3,
    시행착오상위: ['a', 'b', 'c', 'd'].map((k, i) => ({ 열쇠: `열쇠${k}`, 출처: '입모양검사', 횟수: 4 - i, 최근편: null, 예방규칙: `규칙${k}` })),
    PULSE적용규칙: ['하나', '둘', '셋', '넷', '다섯'], 성과지문요약: { 표본수: 2, 상태: '가설단계', 상위25중앙: null, 하위25중앙: null, 권고: '가설' } }));
  const 있음 = 읽기();
  assert.equal(있음.기준판, 없음.기준판, '기준판 지문에는 넣지 않는다');
  assert.deepEqual(있음.원문.map(x => x.이름), 없음.원문.map(x => x.이름), '원문 목록도 같다');
  const 글 = 기준글(있음);
  assert.match(글, /\[PULSE 실사 자동 학습\]/);
  assert.equal((글.match(/시행착오 \d\./g) || []).length, 3, '시행착오는 셋까지');
  assert.equal((글.match(/적용 규칙 \d\./g) || []).length, 4, '적용 규칙은 넷까지');
  assert.match(글, /성과 지문 {2}표본 2편 · 가설단계/);
});

test('12-07 교차 검수 GB2 · B1 — 원격과 공용에 서로 다른 PULSE_실사학습.json이 있어도 기준 읽기는 멈추지 않고 원격원문 · 원문 목록에 섞이지 않는다', t => {
  const { 공용, 옛본, 읽기 } = 저장소(t);
  const 판 = (표본상태, 규칙) => JSON.stringify({ 판: 1, 표본상태, 스캔편수: 1, 시행착오상위: [], PULSE적용규칙: [규칙], 성과지문요약: null });
  const 공용파일 = path.join(공용, 실사학습자리);
  fs.mkdirSync(path.dirname(공용파일), { recursive: true });
  fs.writeFileSync(공용파일, 판('가설단계', '처음 규칙'));
  git(공용, ['add', '.']); git(공용, ['commit', '-m', '실사 학습 처음']);
  // 원격(옛본에서 고쳐 origin으로 둔다)에서 바뀌고 공용에서도 다르게 바뀐 상태 — 원문이었으면 「공용 수정과 받은 원격 기준을 함께 확인」으로 멈췄다
  const 원격 = path.join(path.dirname(공용), 'remote');
  git(path.dirname(공용), ['clone', '-q', 공용, 원격]);
  fs.writeFileSync(path.join(원격, 실사학습자리), 판('유의미', '원격 규칙'));
  git(원격, ['-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-qam', '원격 실사 학습']);
  git(공용, ['remote', 'add', 'origin', 원격]);
  git(공용, ['fetch', '-q', 'origin']);
  fs.writeFileSync(공용파일, 판('가설단계', '공용 규칙'));
  let r;
  assert.doesNotThrow(() => { r = 읽기(); });
  assert.ok(!r.원격원문.includes('PULSE실사학습'), r.원격원문.join(','));
  assert.ok(!r.원문.some(x => /PULSE_실사학습/.test(x.경로)));
  assert.deepEqual(r.실사학습.규칙, ['공용 규칙'], '공용 작업본 파일만 참고로 읽는다');
  // 깨진 파일 · 폴더 자리여도 예외 없음
  fs.writeFileSync(공용파일, '{ 깨짐');
  assert.equal(읽기().실사학습, undefined);
  fs.rmSync(공용파일); fs.mkdirSync(공용파일);
  assert.equal(읽기().실사학습, undefined);
  assert.ok(옛본);
});

test('12-07 2차 교차 검수 CC1 · CC2 · CC3 · GC13 — 실사 학습 블록은 실사 편에만, 머리에 갱신시각 · 7일 넘으면 낡음, 모듈을 못 불러오면 표준 오류 한 줄', t => {
  const { 공용, 옛본 } = 저장소(t);
  const 파일 = path.join(공용, 실사학습자리);
  fs.mkdirSync(path.dirname(파일), { recursive: true });
  const 판 = 갱신시각 => JSON.stringify({ 판: 1, 스키마: 'synk-pulse-real-learning/v1', 갱신시각, 표본상태: '가설단계', 스캔편수: 2,
    시행착오상위: [{ 열쇠: '입모양-걸림', 출처: '입모양검사', 횟수: 1, 최근편: null, 예방규칙: '다시 굽는다' }], PULSE적용규칙: ['하나'],
    성과지문요약: { 표본수: 2, 성과표본수: 4, 지문표본수: 2, 상태: '가설단계', 상위25중앙: null, 하위25중앙: null, 권고: '가설',
      상위25지문: { 유효표본수: 1, 컷간격중앙초: 1.5, 첫3초소리비율: 1, 무음비율: 0.1 }, 하위25지문: { 유효표본수: 1, 컷간격중앙초: 3, 첫3초소리비율: 0, 무음비율: 0.3 } } });
  fs.writeFileSync(파일, 판(new Date().toISOString()));
  const 편 = (이름, 파일들) => {
    const d = path.join(옛본, 이름);
    for (const [상대, 값] of Object.entries(파일들)) { const f = path.join(d, 상대); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(값)); }
    fs.mkdirSync(d, { recursive: true });
    return d;
  };
  const 읽기 = d => 기준읽기(d, { 작업본: 옛본, 편이력: false });
  // 실사가 아닌 펠트 LAB 이야기 · 그래픽 편, 편 없이 방식만
  const 펠트 = 편('LAB_더먹어_mn_20261122', { '게시/준비.json': { 형식: '이야기' } });
  assert.equal(읽기(펠트).실사학습, undefined, '펠트 LAB 이야기 편에는 넣지 않는다');
  assert.doesNotMatch(기준글(읽기(펠트)), /PULSE 실사 자동 학습/);
  assert.equal(기준읽기('그래픽', { 작업본: 옛본, 편이력: false }).실사학습, undefined);
  // 실사 편 — 준비.json 형식 · 실사, 폴더 이름 PULSE_ · 오팔린, 컷표.json
  for (const d of [편('LAB_실사_20261208', { '게시/준비.json': { 형식: '오팔린실사' } }), 편('LAB_실사2_20261208', { '게시/준비.json': { 실사: true } }),
    편('PULSE_광고_20261201', {}), 편('LAB_오팔린귀테스트_20261208', {}), 편('광고편_20261209', { '컷표.json': { 가까운사례: 'S01' } })]) {
    assert.ok(읽기(d).실사학습, path.basename(d));
  }
  const 실사 = 편('PULSE_광고2_20261201', {});
  let 글 = 기준글(읽기(실사));
  assert.match(글, /\[PULSE 실사 자동 학습\] \(docs\/마케팅\/제작양식\/PULSE_실사학습\.json · 갱신 \d{4}-\d\d-\d\dT/);
  assert.doesNotMatch(글, /낡음/);
  assert.match(글, /성과 지문 {2}표본 2편 · 가설단계 · 성과 표본 4편 · 지문 표본 2편/);
  assert.match(글, /상하위 지문 {2}상위25% 유효 1편 · 컷 간격 중앙 1\.5초 · 첫 3초 소리 1 · 무음 0\.1 \/ 하위25% 유효 1편/);
  // 7일 넘게 묵음
  fs.writeFileSync(파일, 판(new Date(Date.now() - 8 * 86_400_000).toISOString()));
  글 = 기준글(읽기(실사));
  assert.match(글, /갱신 [^·]+ · 낡음 — 수집 다시/);
  // 모듈을 못 불러오면 표준 오류 한 줄(학습 파일이 없거나 깨진 것은 조용히)
  const Module = require('node:module');
  const 원래 = Module._load;
  const 쓴 = [];
  const 원쓰기 = process.stderr.write;
  Module._load = function (요청, ...나머지) { if (/실사학습환류\.js$/.test(요청)) throw new Error('모듈 없음 시험'); return 원래.call(this, 요청, ...나머지); };
  process.stderr.write = x => { 쓴.push(String(x)); return true; };
  let 결과;
  try { 결과 = 읽기(실사); } finally { Module._load = 원래; process.stderr.write = 원쓰기; }
  assert.equal(결과.실사학습, undefined);
  assert.equal(쓴.length, 1);
  assert.match(쓴[0], /실사학습환류\.js를 불러오지 못해[^\n]*모듈 없음 시험\n$/);
  쓴.length = 0;
  fs.writeFileSync(파일, '{ 깨짐');
  process.stderr.write = x => { 쓴.push(String(x)); return true; };
  try { 결과 = 읽기(실사); } finally { process.stderr.write = 원쓰기; }
  assert.equal(결과.실사학습, undefined);
  assert.deepEqual(쓴, [], '깨진 학습 파일은 조용히 넘긴다');
});

test('12-07 v2 확인 검수 GD12 · CD4 — 준비.json(편 뿌리 · 게시) 「실사」 false나 이야기 · 그래픽 · 손글씨이름 형식 · 코믹 컨셉은 컷표.json · 이름과 상관없이 실사 편이 아니다', t => {
  const { 실사편인가 } = require('../tools/영상기준.js');
  const 임시 = fs.mkdtempSync(path.join(os.tmpdir(), 'video-criteria-live-'));
  t.after(() => fs.rmSync(임시, { recursive: true, force: true }));
  const 편 = (이름, 파일들) => {
    const d = path.join(임시, 이름);
    fs.mkdirSync(d, { recursive: true });
    for (const [상대, 값] of Object.entries(파일들)) { const f = path.join(d, 상대); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(값)); }
    return d;
  };
  const 컷표 = { '컷표.json': { 가까운사례: 'S01' } };
  // 아님 — 컷표.json이 있거나 이름이 PULSE_ · 오팔린이어도
  for (const [이름, 파일들] of [
    ['PULSE_그림_20261210', { '준비.json': { 실사: false } }],
    ['광고편_20261210', { ...컷표, '게시/준비.json': { 실사: false } }],
    ['광고편2_20261210', { ...컷표, '준비.json': { 형식: '이야기' } }],
    ['광고편3_20261210', { ...컷표, '게시/준비.json': { 포맷: '그래픽' } }],
    ['LAB_오팔린이름_20261210', { '게시/준비.json': { 형식: '손글씨이름' } }],
    ['광고편4_20261210', { ...컷표, '게시/준비.json': { 돌림: { 형식: '이야기' } } }],
    ['광고편5_20261210', { '컷표.json': { 컨셉: '코믹' } }],
    ['PULSE_코믹_20261210', { '준비.json': { 컨셉: '코믹' } }],
    ['광고편6_20261210', { ...컷표, '준비.json': { 형식: '오팔린실사' }, '게시/준비.json': { 실사: false } }],
  ]) assert.equal(실사편인가(편(이름, 파일들)), false, 이름);
  // 맞음 — 적힌 부정이 없으면 예전과 같다(편 뿌리 준비.json도 읽는다)
  for (const [이름, 파일들] of [
    ['편_20261211', { '준비.json': { 실사: true } }], ['편2_20261211', { '준비.json': { 포맷: '오팔린실사' } }],
    ['PULSE_광고_20261211', {}], ['광고편_20261211', 컷표], ['편3_20261211', { ...컷표, '준비.json': { 형식: '아무형식' } }],
  ]) assert.equal(실사편인가(편(이름, 파일들)), true, 이름);
  assert.equal(실사편인가(path.join(임시, '없는편')), false);
  assert.equal(실사편인가('그래픽'), false);
});

test('12-07 v2 확인 검수 GA8 · GD14 — 낡음은 .tmp/실사학습_마지막수집.json의 마지막수집시각으로 재고, 없으면 갱신시각으로 잰다', t => {
  const { 실사학습참고읽기 } = require('../tools/영상기준.js');
  const 상태 = require('../tools/lib/실사학습상태.js');
  const 뿌리 = fs.mkdtempSync(path.join(os.tmpdir(), 'video-criteria-stale-'));
  t.after(() => fs.rmSync(뿌리, { recursive: true, force: true }));
  const 파일 = path.join(뿌리, 실사학습자리);
  fs.mkdirSync(path.dirname(파일), { recursive: true });
  const 지금 = Date.parse('2026-12-07T00:00:00Z');
  const 옛 = new Date(지금 - 30 * 86_400_000).toISOString();
  fs.writeFileSync(파일, JSON.stringify({ 판: 1, 스키마: 'synk-pulse-real-learning/v1', 갱신시각: 옛, 표본상태: '가설단계', 시행착오상위: [], PULSE적용규칙: ['하나'] }));
  const 알림 = () => {};
  // 수집 기록 없음 → 갱신시각(30일 전)으로 낡음
  let r = 실사학습참고읽기(뿌리, { 지금, 알림 });
  assert.ok(r);
  assert.equal(r.낡음, true);
  assert.equal(r.마지막수집시각, undefined);
  // 내용이 같아 갱신시각은 그대로지만 하루 전에 수집을 확인했다 → 낡지 않음
  const 바이트 = fs.readFileSync(파일);
  상태.마지막수집기록(뿌리, 실사학습자리, new Date(지금 - 86_400_000));
  r = 실사학습참고읽기(뿌리, { 지금, 알림 });
  assert.equal(r.낡음, false);
  assert.equal(r.마지막수집시각, new Date(지금 - 86_400_000).toISOString());
  assert.equal(r.갱신시각, 옛);
  assert.deepEqual(fs.readFileSync(파일), 바이트, '공개 JSON 바이트는 그대로');
  // 수집 확인도 8일 전이면 낡음
  상태.마지막수집기록(뿌리, 실사학습자리, new Date(지금 - 8 * 86_400_000));
  assert.equal(실사학습참고읽기(뿌리, { 지금, 알림 }).낡음, true);
  // 깨진 수집 기록은 갱신시각으로
  fs.writeFileSync(path.join(뿌리, 상태.수집파일), '{ 깨짐');
  r = 실사학습참고읽기(뿌리, { 지금, 알림 });
  assert.equal(r.낡음, true);
  assert.equal(r.마지막수집시각, undefined);
});

test('12-09 교차 검수 A2·CA3 — 영상기준 실사편인가는 2음절(증시우려·출시우선·피아노아저씨)·영문 부분문자열(drivetime)을 오탐하지 않는다', () => {
  const { 실사편인가 } = require('../tools/영상기준.js');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), '영상기준-경계-'));
  try {
    for (const bad of ['synkbrief_증시우려_20261210', 'SHIFT_출시우선_20261210', 'LAB_피아노아저씨_20261210', 'LAB_drivetime_20261210']) {
      const p = path.join(dir, bad);
      fs.mkdirSync(p, { recursive: true });
      assert.equal(실사편인가(p), false, `${bad} 오탐 금지`);
    }
    for (const ok of ['LAB_리벳인사_mn_20261209', 'LAB_윤슬_인사_mn_20261210', 'PULSE_RIVET_데뷔티저_20261208']) {
      const p = path.join(dir, ok);
      fs.mkdirSync(p, { recursive: true });
      assert.equal(실사편인가(p), true, `${ok} 실사 인식`);
    }
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
