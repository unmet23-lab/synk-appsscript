'use strict';
// 기획 점검(tools/lib/LAB기획점검.js · tools/LAB기획점검.js, 12-04 퀄리티 강화 ②) — 굽기 전 칸표 글만으로 끝의 힘 · 볼 이유 · 개연성을 묻고 답을 엄격하게 판정한다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const 점검 = require('../tools/lib/LAB기획점검.js');
const 도구 = require('../tools/LAB기획점검.js');

const REPO = path.join(__dirname, '..');

// 실제 기획.md 꼴(머리 줄 · 핵심 두 칸 표 · ## 원본 1:1 · 칸표 절의 표)
const 기획글 = [
  '기획 · LAB · @synklabusa(lab-us-youtube) · E99 · 2026-12-04 · 슬롯 **2026-12-09(화) 21:00 뉴욕**',
  '',
  '# 「시험」 — 같은 말인데 둘',
  '',
  '| 칸 | 내용 |',
  '|---|---|',
  '| **무엇으로 이기나** | **한 장면 + 끝 반전** — 똑같은 두 알 |',
  '| 누구에게 | 한국어 입문자 |',
  '| 재미가 나는 초와 장면 | 4.8초 톡 · 16.0초 셋째 이름 |',
  '| 첫 2초 | 부엌 조리대 넓게, 상자 둘 |',
  '| **한 문장** | "계란 and 달걀 are the same egg" |',
  '',
  '## 원본 1:1 · 칸표',
  '',
  '원본 12.7초 · 일곱 컷.',
  '',
  '| 칸 | 우리 초 | 이 칸에서 새로 일어나는 일 | 글 · 소리 |',
  '|---|---|---|---|',
  '| 1 | 0.0–2.2 | 상자 둘 사이에서 몽글이 묻는다 | 「계란? 달걀?」 |',
  '| 2 | 2.2–5.6 | 마린이 달걀 둘을 깬다 | 톡 톡 |',
  '| 3 | 5.6–9.0 | **끝 새 사건** — 까몽이 에그타르트를 얹고 날아든다 | 「에그?! 셋째 이름?!」 |',
  '',
  '## 되풀이 뿌리',
  '',
  '- 끝',
  '',
].join('\r\n');

function 편(이름 = 'LAB_시험기획_20261204', 글 = 기획글) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), '기획점검-'));
  const dir = path.join(root, 이름);
  fs.mkdirSync(dir, { recursive: true });
  if (글 !== null) fs.writeFileSync(path.join(dir, '기획.md'), 글);
  return { root, dir, 지우기: () => fs.rmSync(root, { recursive: true, force: true }) };
}
const 답 = (o = {}) => [
  '1. 끝의 힘',
  `**끝한문장**: ${o.끝한문장 ?? '에그라는 셋째 이름이 나와 앞의 두 이름 배움이 더 넓어진다'}`,
  `- 끝변화: ${o.끝변화 ?? '반전'}`,
  `볼이유: ${o.볼이유 ?? '4'}`,
  '볼이유까닭: 짧고 웃긴 끝',
  '김빠지는칸: 2',
  '고칠방향: 깨는 소리를 키운다',
  `개연성끊김： ${o.개연성끊김 ?? '없음'}`,
  `판정: ${o.판정 ?? '통과'}`,
  '고칠곳: 2칸 소리',
].join('\n');

test('기획읽기: 실제 기획.md 꼴 — 브랜드 · 제목 · 핵심 칸(굵게 걷음) · 칸표(「칸표」 절) · 끝 새 사건 줄', () => {
  const p = 편();
  try {
    const g = 점검.기획읽기(p.dir);
    assert.equal(g.브랜드, 'LAB');
    assert.equal(g.제목, '「시험」 — 같은 말인데 둘');
    assert.equal(g.핵심['무엇으로 이기나'], '한 장면 + 끝 반전 — 똑같은 두 알');
    assert.equal(g.핵심['한 문장'], '"계란 and 달걀 are the same egg"');
    assert.equal(g.핵심['첫 2초'], '부엌 조리대 넓게, 상자 둘');
    assert.equal(g.핵심['재미가 나는 초와 장면'], '4.8초 톡 · 16.0초 셋째 이름');
    assert.match(g.핵심['끝 새 사건'], /끝 새 사건 — 까몽이 에그타르트를 얹고 날아든다/);
    assert.deepEqual(g.칸표.머리, ['칸', '우리 초', '이 칸에서 새로 일어나는 일', '글 · 소리']);
    assert.equal(g.칸표.줄들.length, 3);
    assert.equal(g.칸표.줄들[1]['이 칸에서 새로 일어나는 일'], '마린이 달걀 둘을 깬다');
    assert.equal(g.칸표.절, '원본 1:1 · 칸표');
  } finally { p.지우기(); }
});

test('기획읽기: 저장소의 실제 편(계란달걀 · 드릴게요)을 읽는다 — 「칸표」 절을 「원본 1:1」보다 먼저', () => {
  const g = 점검.기획읽기(path.join(REPO, 'docs', '마케팅', 'LAB_계란달걀_20261203'));
  assert.equal(g.브랜드, 'LAB');
  assert.equal(g.칸표.줄들.length, 9);
  assert.ok(g.핵심['한 문장'] && g.핵심['무엇으로 이기나'] && g.핵심['첫 2초']);
  const d = 점검.기획읽기(path.join(REPO, 'docs', '마케팅', 'LAB_드릴게요_mn_20261203'));
  assert.match(d.칸표.절, /칸표/);
  assert.ok(d.칸표.줄들.length >= 5);
});

test('기획읽기: 파일 · 칸표가 없으면 분명한 오류, 「원본 1:1」 절만 있어도 읽고, 브랜드는 폴더 이름 → 머리 줄 순', () => {
  const 없음 = 편('LAB_없음_20261204', null);
  const 표없음 = 편('LAB_표없음_20261204', '기획 · LAB\n\n# 제목\n\n## 칸표\n\n표가 아직 없다\n\n## 다음\n\n| a | b |\n|---|---|\n| 1 | 2 |\n');
  const 원본만 = 편('그래픽편_20261204', '기획 · synkbrief · B9\n\n# 제목\n\n## 원본 1:1\n\n| 칸 | 우리 화면 |\n|---|---|\n| 1 | 첫 칸 |\n| 2 | 끝 칸 |\n');
  try {
    assert.throws(() => 점검.기획읽기(없음.dir), /기획\.md가 없다/);
    assert.throws(() => 점검.기획읽기(표없음.dir), /칸표.*표가 없다/);
    const g = 점검.기획읽기(원본만.dir);
    assert.equal(g.브랜드, 'synkbrief');
    assert.equal(g.칸표.줄들.length, 2);
    assert.equal(g.핵심['끝 새 사건'], '2 | 끝 칸', '끝 새 사건 표시가 없으면 마지막 줄(P2-25)');
  } finally { 없음.지우기(); 표없음.지우기(); 원본만.지우기(); }
});

test('질문만들기: 맥락 없는 검수자용 — 칸표 · 끝 장면 · 네 물음과 양식, 의도(한 문장 · 무엇으로 이기나)는 주지 않는다', () => {
  const p = 편();
  try {
    const q = 점검.질문만들기(점검.기획읽기(p.dir));
    assert.match(q, /다른 파일 · 폴더 · 인터넷은 보지 마라/);
    assert.match(q, /한국어를 이제 막 배우기 시작한 외국인/);
    assert.match(q, /\| 2 \| 2\.2–5\.6 \| 마린이 달걀 둘을 깬다 \| 톡 톡 \|/);
    assert.match(q, /- 끝 장면\(마지막 칸\): 3 \| 5\.6–9\.0 \| 끝 새 사건 — 까몽이/);
    assert.match(q, /마지막에 무슨 일이 생겨서 앞 장면들의 의미가 어떻게 달라졌나/);
    assert.match(q, /「반복」.*「반전」/s);
    assert.match(q, /끝까지 보고 친구에게 보낼 이유/);
    assert.match(q, /왜 갑자기 이 행동 · 장면이 나왔지\?/);
    for (const k of ['끝한문장:', '끝변화: 반전 \\| 반복', '볼이유:', '개연성끊김: 없음', '판정: 통과 \\| 끝다시쓰기 \\| 기획다시', '고칠곳:']) assert.match(q, new RegExp(k));
    assert.doesNotMatch(q, /same egg|무엇으로 이기나|한 장면 \+ 끝 반전/, '의도를 일러 주지 않는다');
  } finally { p.지우기(); }
});

test('답읽기: 굵게 · 번호 · 글머리 · 전각 쌍점을 걷고 칸을 읽는다', () => {
  const r = 점검.답읽기(답());
  assert.equal(r.끝변화, '반전');
  assert.equal(r.볼이유, 4);
  assert.equal(r.개연성끊김, '없음');
  assert.deepEqual(r.끊긴칸, []);
  assert.equal(r.판정, '통과');
  assert.equal(r.김빠지는칸, '2');
  assert.match(r.끝한문장, /셋째 이름/);
  const r2 = 점검.답읽기(답({ 끝변화: '「반복」', 볼이유: '2/5', 개연성끊김: '2번, 3칸 — 왜 깨는지 없음, 4칸 까몽 등장 까닭', 판정: '**끝다시쓰기**' }));
  assert.equal(r2.끝변화, '반복');
  assert.equal(r2.볼이유, 2);
  assert.deepEqual(r2.끊긴칸, [2, 3]);
  assert.equal(r2.판정, '끝다시쓰기');
  const 빈 = 점검.답읽기('아무 말');
  assert.deepEqual([빈.끝변화, 빈.볼이유, 빈.판정, 빈.개연성끊김], [null, null, null, null]);
});

test('판정하기: 검수자보다 엄격한 쪽 — 반복이면 통과라도 끝다시쓰기, 볼이유 2점 이하면 기획다시, 모자란 답은 판정 없음', () => {
  const 판 = (o) => 점검.판정하기(점검.답읽기(답(o)));
  assert.equal(판({}).판정, '통과');
  assert.deepEqual(판({}).올림, []);
  const 반복 = 판({ 끝변화: '반복' });
  assert.equal(반복.판정, '끝다시쓰기');
  assert.equal(반복.검수자판정, '통과');
  assert.match(반복.올림[0], /끝변화 「반복」/);
  assert.equal(판({ 볼이유: '2' }).판정, '기획다시');
  assert.equal(판({ 볼이유: '1', 끝변화: '반복' }).판정, '기획다시');
  assert.equal(판({ 볼이유: '3', 판정: '기획다시' }).판정, '기획다시', '검수자가 더 엄격하면 그대로');
  assert.equal(판({ 끝변화: '반복', 판정: '기획다시' }).판정, '기획다시');
  assert.equal(판({ 판정: '끝다시쓰기' }).판정, '끝다시쓰기');
  const 끊김 = 판({ 개연성끊김: '2칸 — 왜 깨는지 빠짐' });
  assert.equal(끊김.판정, '통과');
  assert.match(끊김.주의[0], /개연성 끊김 — 2칸/);
  const 모자람 = 점검.판정하기(점검.답읽기('볼이유: 4'));
  assert.equal(모자람.판정, null);
  assert.ok(모자람.오류.length >= 3);
});

test('CLI: 기본은 --밖에 질문.md · 요약.json, --답은 게시/기획점검.json과 끝 코드(통과 0 · 다시 1 · 꼴 오류 2)', () => {
  const p = 편();
  const 밖 = path.join(p.root, '밖');
  const 돌림 = (argv) => { const out = []; const err = []; const 코드 = 도구.main(argv, { 찍기: (x) => out.push(x), 오류: (x) => err.push(x) }); return { 코드, out: out.join('\n'), err: err.join('\n') }; };
  try {
    let r = 돌림([p.dir, '--밖', 밖]);
    assert.equal(r.코드, 0, r.err);
    assert.ok(fs.existsSync(path.join(밖, '질문.md')));
    const 요약 = JSON.parse(fs.readFileSync(path.join(밖, '요약.json'), 'utf8'));
    assert.equal(요약.칸수, 3);
    assert.match(요약.기획지문, /^[a-f0-9]{12}$/);
    assert.match(r.out, /다음: 질문\.md를 이 대화 맥락이 없는 새 검수자/);
    const 답파일 = path.join(p.root, '답.md');
    fs.writeFileSync(답파일, 답());
    r = 돌림([p.dir, '--답', 답파일, '--밖', 밖]);
    assert.equal(r.코드, 0, r.err);
    const 기록 = JSON.parse(fs.readFileSync(path.join(p.dir, '게시', '기획점검.json'), 'utf8'));
    assert.equal(기록.판정, '통과');
    assert.equal(기록.기획지문, 요약.기획지문);
    assert.ok(fs.existsSync(path.join(밖, '판정.json')));
    fs.writeFileSync(답파일, 답({ 끝변화: '반복' }));
    r = 돌림([p.dir, '--답', 답파일, '--밖', 밖]);
    assert.equal(r.코드, 1);
    assert.match(r.out, /끝다시쓰기\(검수자 「통과」에서 올림\)/);
    assert.equal(JSON.parse(fs.readFileSync(path.join(p.dir, '게시', '기획점검.json'), 'utf8')).판정, '끝다시쓰기');
    fs.writeFileSync(답파일, 답({ 볼이유: '1' }));
    fs.rmSync(path.join(p.dir, '게시'), { recursive: true });
    fs.rmSync(path.join(밖, '판정.json'));
    r = 돌림([p.dir, '--답', 답파일, '--밖', 밖, '--저장안함', '--json']);
    assert.equal(r.코드, 1);
    assert.equal(fs.existsSync(path.join(밖, '판정.json')), false, '--저장안함은 판정.json도 쓰지 않는다');
    assert.equal(JSON.parse(r.out).판정, '기획다시');
    assert.equal(fs.existsSync(path.join(p.dir, '게시')), false, '--저장안함은 쓰지 않는다');
    fs.writeFileSync(답파일, '좋아요!');
    assert.equal(돌림([p.dir, '--답', 답파일]).코드, 2);
    assert.equal(돌림([p.dir, '--답', path.join(p.root, '없음.md')]).코드, 2);
    assert.equal(돌림([]).코드, 2);
    assert.equal(돌림([p.dir, '--모름']).코드, 2);
    assert.equal(돌림([path.join(p.root, '없는편')]).코드, 2);
  } finally { p.지우기(); }
});

test('표읽기(P1-17 · P1-18 · P2-10): 절 경계 · \\| 이스케이프 · 바깥 | 없는 표 · 짧은 가름줄 · 칸 수 어긋남 · 겹친 열 이름', () => {
  // 절 바로 다음 줄이 같은 수준 제목이면 그 절에는 표가 없다(다음 절 표를 끌어오지 않는다)
  assert.equal(점검.표읽기(['## 다음', '', '| a | b |', '|---|---|', '| 1 | 2 |'], 0), null);
  // ### 하위 제목은 넘어간다
  const 하위 = 점검.표읽기(['### 1막', '', '| a | b |', '|---|---|', '| 1 | 2 |'], 0, 2);
  assert.deepEqual(하위.셀줄들, [['1', '2']]);
  // \| 는 칸 글 속 막대, \\ 는 역빗금
  assert.deepEqual(점검.칸풀기('| 1 | 「A \\| B」 고르기 | 끝 \\\\ |'), ['1', '「A | B」 고르기', '끝 \\']);
  assert.deepEqual(점검.칸풀기('A | B | C'), ['A', 'B', 'C']);
  assert.deepEqual(점검.칸풀기('| A | B |'), ['A', 'B']);
  assert.deepEqual(점검.칸풀기('| A | |'), ['A', '']);
  const 바깥없음 = 점검.표읽기(['칸 | 장면', '-|-', '1 | 「A \\| B」', '2 | 끝'], 0);
  assert.deepEqual(바깥없음.머리, ['칸', '장면']);
  assert.deepEqual(바깥없음.셀줄들, [['1', '「A | B」'], ['2', '끝']]);
  assert.match(점검.표글(바깥없음), /\| 1 \| 「A \\\| B」 \|/, '표글은 다시 이스케이프한다');
  assert.throws(() => 점검.표읽기(['| a | b | c |', '|---|---|', '| 1 | 2 | 3 |'], 0), /가름줄 칸 수\(2\)가 머리 칸 수\(3\)/);
  assert.throws(() => 점검.표읽기(['| a | b |', '|---|---|', '| 1 | 2 | 3 |'], 0), /칸 수\(3\)가 머리 칸 수\(2\)보다 많다/);
  // 겹친 열 이름 — 값이 덮이지 않고 표글에 모든 열이 나온다
  const 겹침 = 점검.표읽기(['| 칸 | 글 | 글 |', '|---|---|---|', '| 1 | 화면 글 | 나레이션 |'], 0);
  assert.deepEqual(겹침.열쇠들, ['칸', '글', '글 (2)']);
  assert.equal(겹침.줄들[0]['글 (2)'], '나레이션');
  assert.match(점검.표글(겹침), /\| 1 \| 화면 글 \| 나레이션 \|/);
});

test('기획읽기 절 경계(P1-17): 「## 칸표」 바로 아래가 다음 ## 절이면 그 절 표를 칸표로 읽지 않는다', () => {
  const p = 편('LAB_경계_20261204', '기획 · LAB\n\n# 제목\n\n## 칸표\n## 다른 절\n\n| a | b |\n|---|---|\n| 1 | 2 |\n');
  try { assert.throws(() => 점검.기획읽기(p.dir), /칸표.*표가 없다/); } finally { p.지우기(); }
});

test('답읽기 엄격(P1-15 · P1-16 · P1-19 · P1-4 · P1-5): 값 전체가 양식 그대로일 때만 — 모호하면 null → 답 꼴 오류', () => {
  const 볼 = (v) => 점검.답읽기(답({ 볼이유: v })).볼이유;
  assert.deepEqual(['4', '4점', '4/5', ' 4 / 5 ', '**3**'].map(볼), [4, 4, 4, 4, 3]);
  for (const v of ['0/5', '5점 만점에 2점', '10점 만점에 7', '6', '3~4', '4점 정도']) assert.equal(볼(v), null, v);
  const 끝 = (v) => 점검.답읽기(답({ 끝변화: v })).끝변화;
  assert.deepEqual(['반전', ' 「반복」 ', '"반전"', '**반복**'].map(끝), ['반전', '반복', '반전', '반복']);
  for (const v of ['반전 없는 반복', '반전이라기보다 반복', '반전 | 반복', '반복(앞 말 요약)']) assert.equal(끝(v), null, v);
  const 판 = (v) => 점검.답읽기(답({ 판정: v })).판정;
  assert.deepEqual(['통과', '「끝다시쓰기」', '기획다시'].map(판), ['통과', '끝다시쓰기', '기획다시']);
  for (const v of ['통과 불가', '통과 아님, 끝다시쓰기', '통과 | 끝다시쓰기 | 기획다시', '끝다시쓰기 — 끝 칸만']) assert.equal(판(v), null, v);
  // 모호한 값은 판정 오류 → CLI 끝 코드 2
  const 오류 = 점검.판정하기(점검.답읽기(답({ 볼이유: '5점 만점에 2점', 판정: '통과 불가' })));
  assert.equal(오류.판정, null);
  assert.ok(오류.오류.some((x) => /볼이유.*받은 값 「5점 만점에 2점」/.test(x)));
  assert.ok(오류.오류.some((x) => /판정.*받은 값 「통과 불가」/.test(x)));
});

test('개연성끊김 엄격(P1-16 · P1-5): 「없음」은 값 전체일 때만, 칸 번호는 구분자 앞에서 · 범위 검사 · 번호 없으면 오류', () => {
  const 끊 = (v, 칸수) => 점검.답읽기(답({ 개연성끊김: v }), { 칸수 });
  assert.equal(끊('없음').개연성끊김, '없음');
  assert.equal(끊('「없음」').개연성끊김, '없음');
  const 아님 = 끊('없음이 아니라 3번', 5);
  assert.equal(아님.개연성끊김, '없음이 아니라 3번');
  assert.deepEqual(아님.끊긴칸, [3]);
  assert.deepEqual(끊('2칸 — 3초 뒤 왜 깨는지 빠짐', 5).끊긴칸, [2], '설명 속 숫자는 칸으로 안 센다');
  assert.deepEqual(끊('2번: 까닭 10개', 5).끊긴칸, [2]);
  assert.match(끊('모름').끊김오류, /칸 번호가 없다/);
  assert.match(끊('7번 — 빠짐', 3).끊김오류, /범위\(1~3\) 밖/);
  assert.equal(점검.판정하기(끊('모름')).판정, null);
  assert.equal(점검.판정하기(끊('7번 — 빠짐', 3)).판정, null);
});

test('답읽기 양식 블록 우선(P1-15): 본문 서술의 같은 열쇠보다 마지막 코드블록 양식을 먼저 읽는다', () => {
  const 글 = [
    '판정: 나는 처음엔 통과라고 봤다',
    '끝변화: 반복 같기도 하다',
    '```',
    '끝변화: 반전',
    '볼이유: 4',
    '개연성끊김: 없음',
    '판정: 통과',
    '```',
    '덧붙임 — 판정: 기획다시 라고 쓰는 사람도 있겠다',
  ].join('\n');
  const r = 점검.답읽기(글);
  assert.deepEqual([r.끝변화, r.볼이유, r.개연성끊김, r.판정], ['반전', 4, '없음', '통과']);
  // 블록이 없으면 같은 열쇠의 마지막 줄
  const r2 = 점검.답읽기('판정: 통과 불가\n끝변화: 반전\n볼이유: 3\n개연성끊김: 없음\n판정: 끝다시쓰기');
  assert.equal(r2.판정, '끝다시쓰기');
});

test('2점 이하 문구 통일: 코드 · 질문 · 안내 · 올림 글이 모두 「2점 이하」', () => {
  assert.equal(점검.볼이유문턱, 2);
  const 올림 = 점검.판정하기(점검.답읽기(답({ 볼이유: '2' }))).올림;
  assert.match(올림[0], /2점 이하면 기획다시/);
  const p = 편();
  try { assert.match(점검.질문만들기(점검.기획읽기(p.dir)), /2점 이하면 기획다시/); } finally { p.지우기(); }
  for (const f of ['tools/lib/LAB기획점검.js', 'tools/LAB기획점검.js']) assert.doesNotMatch(fs.readFileSync(path.join(REPO, f), 'utf8'), /2점 아래/, f);
});

test('CLI 지문 대조 · --저장안함(P1-14 · P1-20 · P2-11): 질문 뒤 기획.md가 바뀌면 2, --저장안함은 게시 · 밖 어디에도 안 쓴다', () => {
  const p = 편();
  const 밖 = path.join(p.root, '밖');
  const 돌림 = (argv) => { const out = []; const err = []; const 코드 = 도구.main(argv, { 찍기: (x) => out.push(x), 오류: (x) => err.push(x) }); return { 코드, out: out.join('\n'), err: err.join('\n') }; };
  try {
    const 답파일 = path.join(p.root, '답.md');
    fs.writeFileSync(답파일, 답());
    // 요약.json이 없는 밖 — 대조 없이 채점하지 않고 거절(질문을 먼저 만든다), 게시 기록도 쓰지 않는다
    const 빈밖 = path.join(p.root, '빈밖');
    let r = 돌림([p.dir, '--답', 답파일, '--밖', 빈밖, '--json']);
    assert.equal(r.코드, 2);
    assert.match(r.err, /요약\.json이 없다.*질문을 먼저 만들어 요약\.json을 둔 뒤 같은 --밖 경로로 --답을 넘긴다/);
    assert.equal(fs.existsSync(path.join(p.dir, '게시')), false);
    // 질문을 만든 뒤 같은 기획이면 요약대조 true
    assert.equal(돌림([p.dir, '--밖', 밖]).코드, 0);
    r = 돌림([p.dir, '--답', 답파일, '--밖', 밖, '--json']);
    assert.equal(r.코드, 0, r.err);
    assert.equal(JSON.parse(r.out).요약대조, true);
    // 기획.md가 바뀌면 거절 — 게시 기록도 새로 쓰지 않는다
    const 전 = fs.readFileSync(path.join(p.dir, '게시', '기획점검.json'), 'utf8');
    fs.appendFileSync(path.join(p.dir, '기획.md'), '\n덧붙임 한 줄\n');
    r = 돌림([p.dir, '--답', 답파일, '--밖', 밖]);
    assert.equal(r.코드, 2);
    assert.match(r.err, /질문을 만든 뒤 기획\.md가 바뀌었다 — |질문을 만든 뒤 기획\.md가 바뀌었다\(/);
    assert.match(r.err, /질문을 다시 만들고 새 답을 받는다/);
    assert.equal(fs.readFileSync(path.join(p.dir, '게시', '기획점검.json'), 'utf8'), 전);
    // 깨진 요약.json도 거절
    fs.writeFileSync(path.join(밖, '요약.json'), '{깨짐');
    assert.equal(돌림([p.dir, '--답', 답파일, '--밖', 밖]).코드, 2);
    // --저장안함 — 질문을 다시 만든 밖으로 채점해도 판정.json · 게시 폴더를 만들지 않는다
    fs.rmSync(path.join(p.dir, '게시'), { recursive: true, force: true });
    fs.rmSync(path.join(밖, '판정.json'), { force: true });   // 앞의 저장 실행이 남긴 판정
    assert.equal(돌림([p.dir, '--밖', 밖]).코드, 0);
    r = 돌림([p.dir, '--답', 답파일, '--밖', 밖, '--저장안함']);
    assert.equal(r.코드, 0, r.err);
    assert.equal(fs.existsSync(path.join(밖, '판정.json')), false, '판정.json을 쓰지 않는다');
    assert.equal(fs.existsSync(path.join(p.dir, '게시')), false, '게시 폴더를 만들지 않는다');
    // 요약.json이 없는 새 밖은 --저장안함이어도 2, 밖 폴더도 만들지 않는다
    const 새밖 = path.join(p.root, '새밖');
    assert.equal(돌림([p.dir, '--답', 답파일, '--밖', 새밖, '--저장안함']).코드, 2);
    assert.equal(fs.existsSync(새밖), false, '밖 폴더를 만들지 않는다');
    // 답 꼴이 모호하면 2
    fs.writeFileSync(답파일, 답({ 판정: '통과 아님, 끝다시쓰기' }));
    assert.equal(돌림([p.dir, '--답', 답파일, '--밖', 밖, '--저장안함']).코드, 2);
  } finally { p.지우기(); }
});

test('2차 교차 검수 — 기획읽기: 한 번 읽은 바이트의 지문 · 코드펜스 무시 · 칸표 절 제목 정확 일치 · 바깥 | 없는 핵심 표', () => {
  const crypto = require('node:crypto');
  const p = 편();
  try {
    const g = 점검.기획읽기(p.dir);
    const 기대 = crypto.createHash('sha256').update(fs.readFileSync(path.join(p.dir, '기획.md'))).digest('hex').slice(0, 12);
    assert.equal(g.기획지문, 기대);
  } finally { p.지우기(); }
  // 「## 칸표 작성 예시」는 칸표 절이 아니다 · 코드펜스 속 「## 칸표」 제목과 표도 읽지 않는다
  const 예시 = 편('LAB_예시_20261204', [
    '기획 · LAB', '', '# 제목', '',
    '첫 2초 | 문이 열린다', '',
    '## 칸표 작성 예시', '', '| 칸 | 예시 |', '|---|---|', '| 9 | 예시 줄 |', '',
    '```', '## 칸표', '', '| 칸 | 펜스 속 |', '|---|---|', '| 8 | 펜스 줄 |', '```', '',
    '## 칸표(진짜)', '', '| 칸 | 장면 |', '|---|---|', '| 1 | 진짜 첫 칸 |', '| 2 | 진짜 끝 칸 |', '',
  ].join('\n'));
  try {
    const g = 점검.기획읽기(예시.dir);
    assert.equal(g.칸표.절, '칸표(진짜)');
    assert.deepEqual(g.칸표.셀줄들, [['1', '진짜 첫 칸'], ['2', '진짜 끝 칸']]);
    assert.equal(g.핵심['첫 2초'], '문이 열린다', '바깥 | 없는 핵심 표도 읽는다');
  } finally { 예시.지우기(); }
  // 펜스 속에만 칸표가 있으면 칸표 없음
  const 펜스만 = 편('LAB_펜스만_20261204', '기획 · LAB\n\n# 제목\n\n~~~\n## 칸표\n\n| a | b |\n|---|---|\n| 1 | 2 |\n~~~\n');
  try { assert.throws(() => 점검.기획읽기(펜스만.dir), /칸표.*표가 없다/); } finally { 펜스만.지우기(); }
});

test('2차 교차 검수 — 표읽기: 본문 줄 칸 수가 머리보다 적어도 줄 번호와 함께 던진다', () => {
  assert.throws(() => 점검.표읽기(['| a | b | c |', '|---|---|---|', '| 1 | 2 | 3 |', '| 4 | 5 |'], 0), /표 4째 줄의 칸 수\(2\)가 머리 칸 수\(3\)보다 적다/);
});

test('2차 교차 검수 — 답읽기: 선택한 코드블록 하나에서만 읽는다(본문 · 다른 블록을 섞지 않는다)', () => {
  const 글 = [
    '볼이유: 5', '판정: 통과',
    '```', '볼이유: 1', '판정: 기획다시', '```',
    '```', '끝변화: 반전', '개연성끊김: 없음', '판정: 통과', '```',
  ].join('\n');
  const r = 점검.답읽기(글);
  assert.equal(r.끝변화, '반전');
  assert.equal(r.판정, '통과');
  assert.equal(r.볼이유, null, '마지막 블록에 없는 볼이유를 본문 · 앞 블록에서 끌어오지 않는다');
  assert.equal(점검.판정하기(r).판정, null);
});

test('2차 교차 검수 — 개연성끊김 · 김빠지는칸 범위와 설명', () => {
  const 끊 = (v, 칸수 = 5) => 점검.답읽기(답({ 개연성끊김: v }), { 칸수 });
  for (const v of ['없음', '「없음」', '없음.', '없음 (끊김 없음)']) assert.equal(끊(v).개연성끊김, '없음', v);
  const 아님 = 끊('없음이 아니라 3번');
  assert.notEqual(아님.개연성끊김, '없음');
  assert.deepEqual(아님.끊긴칸, [3]);
  assert.equal(아님.끊김오류, null);
  assert.match(끊('2-99 — 빠짐').끊김오류, /99.*범위\(1~5\) 밖/, '2-99는 2와 99 둘 다');
  assert.deepEqual(끊('2 - 왜 깨는지 빠짐').끊긴칸, [2], '빈칸 둘린 - 는 설명 구분자');
  assert.deepEqual(끊('3칸 (12초) — 까몽 등장 까닭 빠짐').끊긴칸, [3], '괄호 속 시간은 칸 번호가 아니다');
  assert.match(끊('2초').끊김오류, /설명이 없다/);
  assert.match(끊('2칸 —').끊김오류, /설명이 없다/);
  // 김빠지는칸 범위
  const 김 = (v, 칸수) => 점검.판정하기(점검.답읽기(답().replace('김빠지는칸: 2', `김빠지는칸: ${v}`), { 칸수 }), { 칸수 });
  assert.equal(김('3', 3).판정, '통과');
  assert.ok(김('7', 3).오류.some((x) => /김빠지는칸 번호 7이 칸표 범위\(1~3\) 밖/.test(x)));
  assert.equal(김('0', 3).판정, null);
});

test('2차 교차 검수 — 판정하기 직접 호출도 값을 다시 본다', () => {
  const 기본 = { 끝변화: '반전', 볼이유: 4, 판정: '통과', 개연성끊김: '없음' };
  assert.equal(점검.판정하기(기본).판정, '통과');
  for (const 틀린 of [{ 끝변화: '반전아님' }, { 볼이유: 9 }, { 볼이유: 0 }, { 볼이유: 3.5 }, { 판정: '대충통과' }]) {
    const 판 = 점검.판정하기({ ...기본, ...틀린 });
    assert.equal(판.판정, null, JSON.stringify(틀린));
    assert.ok(판.오류.length >= 1);
  }
  assert.equal(점검.판정하기({ ...기본, 개연성끊김: '9번 — 빠짐' }, { 칸수: 3 }).판정, null);
  assert.equal(점검.판정하기({ ...기본, 김빠지는칸: '9' }, { 칸수: 3 }).판정, null);
});

test('2차 교차 검수 — CLI 질문 모드: --저장안함은 쓰지 않고 질문만 찍고, 안내 명령에 --밖을 붙인다', () => {
  const p = 편();
  const 돌림 = (argv) => { const out = []; const err = []; const 코드 = 도구.main(argv, { 찍기: (x) => out.push(x), 오류: (x) => err.push(x) }); return { 코드, out: out.join('\n'), err: err.join('\n') }; };
  try {
    const 밖 = path.join(p.root, '밖 폴더');
    let r = 돌림([p.dir, '--밖', 밖, '--저장안함']);
    assert.equal(r.코드, 0, r.err);
    assert.match(r.out, /다른 파일 · 폴더 · 인터넷은 보지 마라/);
    assert.equal(fs.existsSync(밖), false);
    r = 돌림([p.dir, '--밖', 밖, '--저장안함', '--json']);
    assert.equal(JSON.parse(r.out).저장안함, true);
    assert.equal(fs.existsSync(밖), false);
    r = 돌림([p.dir, '--밖', 밖]);
    assert.equal(r.코드, 0);
    assert.ok(r.out.includes(`--밖 "${밖}"`), r.out);
    const 요약 = JSON.parse(fs.readFileSync(path.join(밖, '요약.json'), 'utf8'));
    assert.equal(요약.기획지문, 점검.기획읽기(p.dir).기획지문);
  } finally { p.지우기(); }
});
