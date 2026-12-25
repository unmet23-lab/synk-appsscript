'use strict';
// 영상 기준 단계별 슬라이스 · 슬롭 색인 · 관문 효율 분석기(2026-12-07).
// 왜: 영상기준 출력은 11,000자를 넘어 단계마다 통째로 읽히지 않았다. 만드는 단계에는 금지 목록 장문이 새지 않고,
//   막는 단계에는 기계가 아직 못 잡는 줄이 먼저 뜨는지, 그리고 단계 없이 부른 출력은 전과 그대로인지 본다.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const 슬롭색인 = require('../tools/슬롭색인짓기.js');
const 영상기준 = require('../tools/영상기준.js');
const { 절차길이줄들 } = require('../tools/짝검사.js');
const { 기준읽기, 기준글, 단계자료, 단계정규화, 단계목록 } = 영상기준;

const 뿌리 = path.join(__dirname, '..');
const 노드 = (도구, 인자) => spawnSync(process.execPath, [path.join(뿌리, 'tools', 도구), ...인자], {
  cwd: 뿌리, encoding: 'utf8', windowsHide: true, timeout: 240000, env: { ...process.env, SYNK_FIELD_CARDS: 'on' },
});
const 임시 = t => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'video-stage-'));
  t.after(() => fs.rmSync(d, { recursive: true, force: true, maxRetries: 3 }));
  return d;
};
const 쓰기 = (파일, 내용) => { fs.mkdirSync(path.dirname(파일), { recursive: true }); fs.writeFileSync(파일, typeof 내용 === 'string' ? 내용 : JSON.stringify(내용)); };
const 만드는단계 = ['기획', '콘티', '그림', '굽기'];

// 실제 저장소 기준은 한 번만 읽는다(점검표 blame이 무겁다).
let 실제;
const 실제기준 = () => (실제 ??= 기준읽기('컷표영상', { 편이력: false }));

test('슬롭 색인 — 실제 점검표를 모두 읽고, 저장된 색인 JSON과 번호가 같으며(--점검 0), 칸마다 꼴이 맞다', () => {
  const 원문 = fs.readFileSync(path.join(뿌리, 슬롭색인.원문자리), 'utf8');
  const 줄들 = 슬롭색인.표읽기(원문);
  assert.ok(줄들.length >= 60, `점검표 줄이 ${줄들.length}개뿐이다`);
  const 색인 = 슬롭색인.색인짓기(원문, { 흠갈래: 슬롭색인.흠갈래읽기(뿌리) });
  assert.equal(색인.schema, 'synk-slop-index/v1');
  assert.equal(색인.count, 줄들.length);
  assert.deepEqual(색인.items.map(x => x.id), 줄들.map(x => x.번호));
  for (const x of 색인.items) {
    assert.ok(x.stages.length && x.stages.every(s => 단계목록.includes(s)), `#${x.id} 단계 ${x.stages}`);
    assert.ok(['machine', 'reviewer', 'human'].includes(x.owner), `#${x.id} 담당 ${x.owner}`);
    assert.ok(x.rule1line && x.rule1line.length <= 120, `#${x.id} 한 줄 ${x.rule1line.length}자`);
    assert.equal(typeof x.isScreenOnly, 'boolean');
  }
  for (const s of 단계목록) assert.ok(색인.items.some(x => x.stages.includes(s)), `${s} 단계 줄이 하나도 없다`);
  assert.ok(색인.items.some(x => x.owner !== 'machine' && x.stages.includes('마감')), '마감에 기계가 못 잡는 줄이 있어야 한다');
  // machine의 정본 근거는 흠갈래 「올린검사」 등록이다 — 등록된 번호와 machine 줄이 정확히 같다.
  const 등록 = 슬롭색인.올린검사번호(슬롭색인.흠갈래읽기(뿌리));
  assert.ok(등록.size > 0, '흠갈래에 올린검사 등록이 있어야 한다');
  assert.deepEqual(색인.items.filter(x => x.owner === 'machine').map(x => x.id).sort((a, b) => a - b), [...등록].sort((a, b) => a - b));
  // GE1 — 「범위: 일부」 검사만 있는 줄(실제 2번 「끝의 힘」)은 machine이 아니라 검수자 몫으로 남아 마감 목록에 든다.
  const 갈래 = 슬롭색인.흠갈래읽기(뿌리);
  const 둘째 = 갈래.줄.find(x => x.번호 === 2);
  assert.ok(둘째.올린검사.length && 둘째.올린검사.every(x => x.범위 === '일부'), '흠갈래 2번은 일부 범위 검사만 있다');
  assert.ok(!등록.has(2), '일부 범위 검사만 있는 번호는 machine 근거가 아니다');
  for (const x of 갈래.줄.filter(y => Array.isArray(y.올린검사) && y.올린검사.length && y.올린검사.every(c => c.범위 === '일부'))) {
    assert.notEqual(색인.items.find(y => y.id === x.번호).owner, 'machine', `#${x.번호}는 일부 범위 검사만 있다`);
  }
  const 저장둘째 = JSON.parse(fs.readFileSync(path.join(뿌리, 슬롭색인.색인자리), 'utf8')).items.find(x => x.id === 2);
  assert.equal(저장둘째.owner, 'reviewer');
  assert.ok(저장둘째.stages.includes('마감'), '2번 끝의 힘은 마감 줄이다');
  const 저장 = JSON.parse(fs.readFileSync(path.join(뿌리, 슬롭색인.색인자리), 'utf8'));
  const 흠갈래글 = 슬롭색인.흠갈래글읽기(뿌리);
  assert.match(저장.sourceSha256, /^[0-9a-f]{64}$/);
  assert.equal(저장.sourceSha256, 슬롭색인.원문지문(원문, 흠갈래글), '색인 원문 지문이 지금 점검표 · 흠갈래와 다르다');
  const 견줌 = 슬롭색인.점검(원문, 저장, 흠갈래글);
  assert.deepEqual([견줌.맞음, 견줌.지문맞음, 견줌.내용맞음], [true, true, true], '색인 JSON이 원문과 다르다 — node tools/슬롭색인짓기.js --쓰기');
  const r = 노드('슬롭색인짓기.js', ['--점검']);
  assert.equal(r.status, 0, r.stderr);
  const 색인글 = JSON.stringify(저장);
  assert.ok(!색인글.includes(path.basename(os.homedir())) && !/[A-Za-z]:\\+Users\\+/i.test(색인글), '색인에 개인 경로가 없다');
});

test('슬롭 색인 — 흠갈래 올린검사 등록만 기계, 흠갈래 없으면 자동 검사기 이름만 기계, 만드는 도구 · 눈 검사는 기계가 아니다', t => {
  const 표 = ['## 점검표', '| # | 자리 | 유호님 말씀 | 이렇게 본다 | 대신 |', '|---|---|---|---|---|',
    '| 1 | 영상 · 컷 사이 소품 | 11-01 「사라짐」 | `tools/컷연속성검사.py`가 잰다 | 컷표에 적는다. |',
    '| 2 | 자막 · 끝 글 | 11-02 「답답」 | 유호님이 고르신 결인가 | 시안 둘을 보인다. |',
    '| 3 | 콘티 · 구도 | 11-03 「지루」 | 같은 구도가 이어지나 | 구도를 나눈다. |',
    '| 4 | 아무 자리 | 11-04 「별로」 | 눈으로 본다 | 다시 한다. |',
    '| 5 | 화면 · 아이콘 | 11-05 「뻔함」 | 눈으로 본다 | 다시 그린다. |',
    '| 6 | 그림 · 얼굴 | 11-06 「번들」 | 시작 그림을 본다 | `tools/시드림그림.py`로 다시 그린다. |',
    '| 7 | 영상 · 손 | 11-07 「손가락」 | 받은 판을 눈으로 검사한다 | 드리미나내기로 다시 굽는다. |',
    '| 8 | 영상 · 굳음 | 11-08 「마네킹」 | T31 둘레 무리가 잰다 | 둘레를 움직인다. |'].join('\r\n') + '\r\n';
  // 흠갈래 없이 표만 — 자동 검사기 이름(컷연속성검사 · T31)만 machine
  const 표만 = Object.fromEntries(슬롭색인.색인짓기(표, { 오늘: '2026-12-07' }).items.map(x => [x.id, x.owner]));
  assert.deepEqual(표만, { 1: 'machine', 2: 'human', 3: 'reviewer', 4: 'reviewer', 5: 'reviewer', 6: 'reviewer', 7: 'reviewer', 8: 'machine' });
  for (const 글 of ['tools/시드림그림.py', '눈으로 검사', '드리미나내기', 'tools/아무거나.js로 검사']) assert.equal(슬롭색인.기계낱말.test(글), false, 글);
  for (const 글 of ['올리기전검사 ⑤', '최종본검사', '화면글검사', '음악층', '입모양검사', '자막검사', '바탕잡음', '오디오청취', '모션색연속성', 'T20:']) assert.equal(슬롭색인.기계낱말.test(글), true, 글);
  // 흠갈래가 있으면 올린검사 등록만이 근거 — 표에 검사기 이름이 있어도(1 · 8) 등록이 없으면 machine이 아니다.
  const 색인 = 슬롭색인.색인짓기(표, { 흠갈래: { 줄: [{ 번호: 4, 올린검사: [{ 검사: '끝판검사.py' }] }, { 번호: 6, 올린검사: [] },
    { 번호: 3, 올린검사: [{ 검사: '컷연속성검사', 범위: '일부' }] }, { 번호: 5, 올린검사: [{ 검사: 'a', 범위: '일부' }, { 검사: 'b', 범위: '전체' }] }] }, 오늘: '2026-12-07' });
  const 번 = Object.fromEntries(색인.items.map(x => [x.id, x]));
  assert.equal(번[1].owner, 'reviewer', '흠갈래에 등록이 없으면 낱말로 machine을 주지 않는다');
  assert.equal(번[2].owner, 'human');
  assert.equal(번[3].owner, 'reviewer', '범위: 일부 검사만 있으면 machine이 아니다(GE1)');
  assert.equal(번[4].owner, 'machine', '흠갈래 올린검사');
  assert.equal(번[5].owner, 'machine', '일부와 함께 전체 범위 검사가 있으면 machine');
  assert.deepEqual([{}, { 범위: '전체' }, { 범위: '일부' }, { 범위: '부분' }, null].map(슬롭색인.온전한검사), [true, true, false, false, false]);
  assert.equal(번[6].owner, 'reviewer', '빈 올린검사 · 시드림그림.py는 machine이 아니다');
  assert.equal(번[7].owner, 'reviewer', '눈으로 검사는 machine이 아니다');
  assert.equal(번[8].owner, 'reviewer');
  assert.ok(번[3].stages.includes('콘티'));
  assert.ok(번[2].stages.includes('편집') && 번[2].stages.includes('마감'));
  assert.equal(번[5].isScreenOnly, true);
  assert.equal(번[1].isScreenOnly, false);
  assert.equal(색인.generatedAt, '2026-12-07');
  assert.throws(() => 슬롭색인.표읽기('| 1 | 칸이 | 모자람 |'), /다섯 칸/);

  const d = 임시(t);
  쓰기(path.join(d, 슬롭색인.원문자리), 표);
  쓰기(path.join(d, 슬롭색인.색인자리), { ...색인, count: 7, items: 색인.items.slice(0, 7) });
  const 원로그 = console.log, 원에러 = console.error;
  console.log = () => {}; console.error = () => {};
  const 색인읽기 = () => JSON.parse(fs.readFileSync(path.join(d, 슬롭색인.색인자리), 'utf8'));
  try {
    assert.equal(슬롭색인.main(['--점검'], { 뿌리: d }), 1, '원문에만 있는 8번');
    assert.equal(슬롭색인.main(['--쓰기'], { 뿌리: d }), 0);
    assert.equal(슬롭색인.main(['--점검'], { 뿌리: d }), 0);
    const 첫지문 = 색인읽기().sourceSha256;
    assert.equal(첫지문, 슬롭색인.원문지문(표, ''), '흠갈래가 없으면 빈 글로 잰 지문');
    // 번호는 그대로 두고 줄 내용만 바꿔도 --점검이 알아챈다(sourceSha256).
    쓰기(path.join(d, 슬롭색인.원문자리), 표.replace('구도를 나눈다.', '구도를 셋으로 나눈다.'));
    const 견줌 = 슬롭색인.점검(fs.readFileSync(path.join(d, 슬롭색인.원문자리), 'utf8'), 색인읽기(), '');
    assert.deepEqual([견줌.맞음, 견줌.지문맞음, 견줌.원문만.length, 견줌.색인만.length], [false, false, 0, 0]);
    assert.equal(슬롭색인.main(['--점검'], { 뿌리: d }), 1, '내용만 바뀐 점검표');
    assert.equal(슬롭색인.main(['--쓰기'], { 뿌리: d }), 0);
    assert.equal(슬롭색인.main(['--점검'], { 뿌리: d }), 0);
    // 흠갈래(담당 근거)만 바뀌어도 알아채고, 다시 지으면 등록된 번호만 machine이 된다.
    쓰기(path.join(d, 슬롭색인.흠갈래자리), { 줄: [{ 번호: 3, 올린검사: [{ 검사: '컷연속성검사' }] }] });
    assert.equal(슬롭색인.main(['--점검'], { 뿌리: d }), 1, '흠갈래만 바뀜');
    assert.equal(슬롭색인.main(['--쓰기'], { 뿌리: d }), 0);
    assert.equal(슬롭색인.main(['--점검'], { 뿌리: d }), 0);
    assert.notEqual(색인읽기().sourceSha256, 첫지문);
    assert.deepEqual(색인읽기().items.filter(x => x.owner === 'machine').map(x => x.id), [3]);
    // 지문은 맞춰도 항목(담당)을 손으로 바꾸면 내용 다름으로 잡는다.
    const 손댐 = 색인읽기(); 손댐.items[0].owner = 'machine';
    쓰기(path.join(d, 슬롭색인.색인자리), 손댐);
    assert.equal(슬롭색인.main(['--점검'], { 뿌리: d }), 1, '항목 내용 다름');
    assert.equal(슬롭색인.main(['--모름'], { 뿌리: d }), 2);
    // GE12 — 흠갈래.json이 있는데 깨졌으면 낱말 가르기로 내려가지 않고 --쓰기 · --점검 모두 멈춘다(색인 파일도 건드리지 않는다).
    const 깨지기전 = fs.readFileSync(path.join(d, 슬롭색인.색인자리), 'utf8');
    쓰기(path.join(d, 슬롭색인.흠갈래자리), '{ "줄": [ { "번호": 3, ');
    const 에러들 = [];
    console.error = (...a) => 에러들.push(a.join(' '));
    assert.equal(슬롭색인.main(['--쓰기'], { 뿌리: d }), 1, '깨진 흠갈래로 짓지 않는다');
    assert.equal(슬롭색인.main(['--점검'], { 뿌리: d }), 1, '깨진 흠갈래로 점검하지 않는다');
    assert.equal(슬롭색인.main([], { 뿌리: d }), 1);
    assert.ok(에러들.length >= 2 && 에러들.every(x => /흠갈래.*JSON이 깨졌습니다/.test(x)), 에러들.join('\n'));
    assert.equal(fs.readFileSync(path.join(d, 슬롭색인.색인자리), 'utf8'), 깨지기전);
    assert.throws(() => 슬롭색인.흠갈래읽기(d), /JSON이 깨졌습니다/);
    assert.throws(() => 슬롭색인.색인짓기(표, { 흠갈래글: '{ 깨짐' }), /JSON이 깨졌습니다/);
    // 파일이 아예 없으면 전처럼 낱말로 가른다.
    fs.rmSync(path.join(d, 슬롭색인.흠갈래자리));
    assert.equal(슬롭색인.흠갈래읽기(d), null);
    assert.equal(슬롭색인.main(['--쓰기'], { 뿌리: d }), 0);
  } finally { console.log = 원로그; console.error = 원에러; }
});

test('단계 없이 부르면 기준글이 전과 같고, 단계 이름과 영문 별칭을 같은 단계로 읽고, 모르는 이름은 멈춘다', () => {
  const r = 실제기준();
  const 전체 = 기준글(r);
  assert.equal(기준글(r, {}), 전체);
  assert.equal(기준글(r, { 단계: '' }), 전체);
  assert.match(전체, /최근 지적이 붙은 점검표 항목/);
  const 별칭 = { plan: '기획', conti: '콘티', image: '그림', motion: '굽기', edit: '편집', finish: '마감' };
  for (const [영, 한] of Object.entries(별칭)) {
    assert.equal(단계정규화(영), 한);
    assert.equal(단계정규화(영.toUpperCase()), 한);
    assert.equal(단계정규화(한), 한);
  }
  assert.equal(단계정규화('이미지'), '그림', 'synk-video/SKILL.md 표의 「3 이미지」');
  assert.equal(단계정규화(' 이미지 '), '그림');
  assert.equal(단계정규화(''), '');
  assert.equal(단계정규화(undefined), '');
  assert.equal(단계정규화('촬영'), null);
  // GF12 — Object.prototype 이름은 단계 별칭이 아니다.
  for (const 이름 of ['constructor', 'toString', '__proto__', 'hasOwnProperty', 'valueOf', 'Constructor']) assert.equal(단계정규화(이름), null, 이름);
  assert.throws(() => 기준글(r, { 단계: '촬영' }), /단계는/);
});

test('만드는 단계(기획 · 콘티 · 그림 · 굽기)는 5,000자 안쪽이고 금지 목록 장문이 들지 않는다', () => {
  const r = 실제기준();
  // 조각 길이는 마감 · 편집처럼 고정 상한으로 잰다. 전체 기준글의 50% · 40%에 견주던 때는 조각이 그대로인데도 12-08과 12-17에 빨개졌다.
  // 전체 기준글은 절반 넘게가 최근 지적 장문인데, 만드는 단계에는 그 장문이 실리지 않는다. 점검표 말씀에 새 날짜가 붙으면 최근 지적이
  // 다른 세 줄로 바뀌고, 지금 점검표로 재도 세 줄 길이가 420자에서 8,931자까지 다르다. 12-17 회고 커밋(d4372cf70)이 22 · 50번에
  // 날짜를 붙이자 CI의 전체가 10,390자에서 7,984자로 줄었고 콘티 조각은 3,264자 그대로였다. 원문 목록이 절대 경로라 같은 커밋도
  // CI(7,984자)와 이 PC 공용 작업본(7,759자)의 전체가 다르다. 그래서 조각 상한을 전체 길이에 묶지 않는다.
  // 4,500자 · 3,600자는 12-08에 최근 지적 세 줄 판(CI 전체 약 9,000자)에서 잡았던 50% · 40% 선을 고정값으로 옮긴 것이다.
  // [만족 사례 공통 원칙] · [유호님 취향]은 단계 조각에만 싣는 블록이라 공통부분에서 뺀다.
  const 상한 = { 조각: 4500, 공통: 3600 };
  for (const 단계 of 만드는단계) {
    const 글 = 기준글(r, { 단계 });
    assert.ok(글.length <= 5000, `${단계} ${글.length}자`);
    const 공통글 = 글
      .replace(/\n\n\[만족 사례 공통 원칙\][\s\S]*?(?=\n\n\[|$)/, '')
      .replace(/\n\n\[유호님 취향[^\]]*\][\s\S]*?(?=\n\n\[|$)/, '');
    assert.ok(글.length <= 상한.조각, `${단계} ${글.length}자 — 공통 원칙 · 취향까지 더한 상한 ${상한.조각}자를 넘는다`);
    assert.ok(공통글.length <= 상한.공통, `${단계} 공통부분 ${공통글.length}자 — 상한 ${상한.공통}자를 넘는다`);
    assert.ok(글.startsWith(`[영상 기준 · ${단계} 단계] ${r.기준판}`), `${단계} 머리줄`);
    assert.doesNotMatch(글, /최근 지적이 붙은 점검표 항목/);
    assert.doesNotMatch(글, /\n {2}(근거|확인할 것|고칠 것) {2}/, `${단계}에 점검표 장문이 샜다`);
    assert.doesNotMatch(글, /기계가 아직 못 잡는/);
    for (const x of r.최근지적) assert.ok(!글.includes(x.말씀.slice(0, 40)), `${단계}에 #${x.번호} 말씀이 들었다`);
    assert.match(글, new RegExp(`\\[${단계} 단계 원칙\\]\\n\\d+\\. `));
    assert.match(글, /승인 사례/);
    assert.match(글, /\[원문 자리/);
    assert.match(글, /점검표 {2}docs\/마케팅\/제작양식\/광고영상_슬롭점검표\.md/);
  }
});

test('마감 단계는 기계가 못 잡는(owner ≠ machine) 마감 줄과 최근 지적 요약 · 마감 현장 카드를 싣는다', t => {
  const 실 = 실제기준();
  const d = 임시(t);
  // 현장 카드는 유통기한이 있어 실제 원장 대신 오늘 확인한 시험 카드를 쓴다.
  const 오늘 = new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
  쓰기(path.join(d, 'docs', '현장카드', '영상.json'), { 기본유통일: 45, 카드: [
    { id: 'TST-FIN-01', 단계: ['마감검수'], 도구: [], 스택: '시험', 상태: '활성', 중요도: '높음', 확인일: 오늘, 유통일: 30, 제목: '시험 마감 카드', 행동: '마감에서 끝 3초를 다시 본다' },
    { id: 'TST-IMG-01', 단계: ['시드림'], 도구: [], 스택: '시험', 상태: '활성', 중요도: '높음', 확인일: 오늘, 유통일: 30, 제목: '시험 그림 카드', 행동: '그림에서 본다' }] });
  // 색인은 원문 지문(점검표 + 흠갈래)과 함께 읽으므로 세 파일을 같이 옮긴다.
  for (const 상대 of [슬롭색인.색인자리, 슬롭색인.원문자리, 슬롭색인.흠갈래자리]) 쓰기(path.join(d, 상대), fs.readFileSync(path.join(뿌리, 상대), 'utf8'));
  const r = { ...실, 공용작업본: d, 원격원문: [] };
  const 원값 = process.env.SYNK_FIELD_CARDS;
  delete process.env.SYNK_FIELD_CARDS;
  t.after(() => { if (원값 !== undefined) process.env.SYNK_FIELD_CARDS = 원값; });
  const 색인 = JSON.parse(fs.readFileSync(path.join(뿌리, 슬롭색인.색인자리), 'utf8'));
  const 자리 = new Map(색인.items.map(x => [x.id, x]));

  const 글 = 기준글(r, { 단계: '마감' });
  // 12-08부터 마감은 기계가 못 잡는 줄을 막는줄최대(28)까지 모두 보여 6,500자 안쪽이다(만드는 단계는 그대로 5,000자 안쪽).
  assert.ok(글.length <= 6500, `마감 ${글.length}자`);
  assert.match(글, new RegExp(`색인 ${슬롭색인.색인자리.replace(/[.]/g, '\\.')}\\)`), '지문이 맞으면 저장된 색인을 쓴다');
  const 절 = /\[마감 · 기계가 아직 못 잡는 점검표 줄\]\n([\s\S]*?)\n\n/.exec(글)?.[1];
  assert.ok(절, '기계가 못 잡는 줄 절');
  const 번호들 = [...절.matchAll(/^#(\d+) /gm)].map(m => Number(m[1]));
  assert.ok(번호들.length >= 3, `마감 줄 ${번호들.length}개`);
  for (const n of 번호들) {
    assert.notEqual(자리.get(n).owner, 'machine', `#${n}은 기계가 잡는 줄이다`);
    assert.ok(자리.get(n).stages.includes('마감'), `#${n}은 마감 줄이 아니다`);
  }
  assert.match(글, /\[최근 지적 요약\]\n#\d+ /);
  assert.match(글, /\[현장 지식 카드\] 마감 단계에서 자주 놓치는 살아있는 함정/);
  assert.match(글, /TST-FIN-01/);
  assert.doesNotMatch(글, /TST-IMG-01/, '그림 카드는 마감에 안 든다');
  assert.doesNotMatch(글, /\n {2}확인할 것 {2}/, '점검표 원문 장문은 싣지 않는다');
  assert.match(기준글(r, { 단계: '그림' }), /TST-IMG-01/);

  // 번호는 같아도 점검표 내용이나 흠갈래(담당 근거)가 바뀌면 원문 지문(sourceSha256)이 달라 그 자리에서 다시 짓는다.
  const 원점검표 = fs.readFileSync(path.join(d, 슬롭색인.원문자리), 'utf8');
  쓰기(path.join(d, 슬롭색인.원문자리), 원점검표.replace(/\n(\| 1 \|[^\n]*?)\|(\s*)$/m, (m, 앞, 뒤) => `\n${앞} 시험 덧말 |${뒤}`));
  assert.notEqual(fs.readFileSync(path.join(d, 슬롭색인.원문자리), 'utf8'), 원점검표, '시험이 점검표 1번 줄을 바꿨다');
  assert.match(기준글(r, { 단계: '편집' }), /그 자리에서 지음 — 색인 낡음/);
  쓰기(path.join(d, 슬롭색인.원문자리), 원점검표);
  assert.doesNotMatch(기준글(r, { 단계: '편집' }), /그 자리에서 지음/);
  쓰기(path.join(d, 슬롭색인.흠갈래자리), fs.readFileSync(path.join(뿌리, 슬롭색인.흠갈래자리), 'utf8') + '\n');
  assert.match(기준글(r, { 단계: '편집' }), /그 자리에서 지음 — 색인 낡음/, '흠갈래만 바뀜');
  쓰기(path.join(d, 슬롭색인.흠갈래자리), fs.readFileSync(path.join(뿌리, 슬롭색인.흠갈래자리), 'utf8'));
  // 받은 원격이 점검표를 고쳤으면 디스크 색인을 믿지 않는다.
  assert.match(기준글({ ...r, 원격원문: ['점검표'] }, { 단계: '편집' }), /그 자리에서 지음 — 받은 원격 원문/);
  // 색인 파일이 없으면 읽은 점검표로 그 자리에서 짓는다.
  fs.rmSync(path.join(d, 슬롭색인.색인자리));
  assert.match(기준글(r, { 단계: '편집' }), /그 자리에서 지음 — 색인 없음/);
});

test('막는 단계 — 막는줄최대(28)를 넘으면 잘린 번호를 「(+ 외 N줄: …)」로 밝히고, 번호가 글자여도 색인과 맞춘다', t => {
  const 최대 = 영상기준.막는줄최대;
  assert.equal(최대, 28);
  const 실 = 실제기준();
  const d = 임시(t);
  const 원문 = fs.readFileSync(path.join(뿌리, 슬롭색인.원문자리), 'utf8');
  const 흠갈래글 = fs.readFileSync(path.join(뿌리, 슬롭색인.흠갈래자리), 'utf8');
  쓰기(path.join(d, 슬롭색인.원문자리), 원문);
  쓰기(path.join(d, 슬롭색인.흠갈래자리), 흠갈래글);
  // 모든 줄을 기계가 못 잡는 마감 줄로 둔 색인(지문은 맞다) — id를 글자로 적어도 숫자 번호와 맞아야 한다.
  const 색인 = 슬롭색인.색인짓기(원문, { 흠갈래글 });
  색인.items = 색인.items.map(x => ({ ...x, id: String(x.id), owner: 'reviewer', stages: ['마감'] }));
  쓰기(path.join(d, 슬롭색인.색인자리), 색인);
  const r = { ...실, 공용작업본: d, 원격원문: [], 점검표: 실.점검표.map(x => ({ ...x, 번호: String(x.번호) })) };
  const { 글, 요약 } = 단계자료(r, '마감');
  assert.equal(요약.색인, 슬롭색인.색인자리, '저장된 색인을 썼다');
  assert.ok(실.점검표.length > 최대, `점검표 ${실.점검표.length}줄이 막는줄최대보다 많아야 이 시험이 자르기를 본다`);
  assert.equal(요약.막는줄.length, 최대);
  assert.equal(요약.잘린줄.length, 실.점검표.length - 최대);
  const 절 = /\[마감 · 기계가 아직 못 잡는 점검표 줄\]\n([\s\S]*?)\n\n/.exec(글)[1].split('\n');
  assert.equal(절.filter(x => /^#\d+ /.test(x)).length, 최대);
  const 끝 = 절.at(-1);
  assert.equal(끝, `(+ 외 ${요약.잘린줄.length}줄: ${요약.잘린줄.map(n => '#' + n).join(', ')} — 전체는 --단계 없이 확인)`);
  assert.deepEqual([...요약.막는줄, ...요약.잘린줄], 실.점검표.map(x => x.번호), '점검표(최근 말씀) 순서 그대로 자르고 잇는다');
  // 막는줄최대 이하면 그 줄이 없다
  색인.items = 색인.items.map((x, i) => ({ ...x, stages: i < 5 ? ['마감'] : ['기획'] }));
  쓰기(path.join(d, 슬롭색인.색인자리), 색인);
  const 짧음 = 단계자료(r, '마감');
  assert.deepEqual([짧음.요약.막는줄.length, 짧음.요약.잘린줄.length], [5, 0]);
  assert.doesNotMatch(짧음.글, /\(\+ 외 /);
  // GF13 — 개수 · 지문이 맞아도 번호가 겹치면(1, 1 — 한 번호가 빠짐) 저장된 색인을 믿지 않고 그 자리에서 짓는다.
  const 겹침 = { ...색인, items: 색인.items.map((x, i) => (i === 1 ? { ...x, id: 색인.items[0].id } : x)) };
  assert.equal(겹침.items.length, 실.점검표.length);
  쓰기(path.join(d, 슬롭색인.색인자리), 겹침);
  assert.equal(단계자료(r, '마감').요약.색인, `${슬롭색인.원문자리}(그 자리에서 지음 — 색인 낡음)`);
});

test('GF1 — 받은 원격 흠갈래로 색인을 그 자리에서 지을 때 디스크의 옛 흠갈래가 아니라 기준읽기가 읽은 글을 쓰고, --json · 기준판은 그대로다', t => {
  const 실 = 실제기준();
  // 읽은 흠갈래 원문은 열거되지 않는 칸 — JSON 출력 · 기준판 계산에 섞이지 않는다.
  assert.equal(typeof 실.흠갈래글, 'string');
  assert.ok(!Object.keys(실).includes('흠갈래글'));
  assert.ok(!('흠갈래글' in JSON.parse(JSON.stringify(실))));
  // 기준읽기는 공용 작업본이나 받은 origin/master의 글을 읽는다. 이 작업 사본의 글과는 다를 수 있으니, 도구가 읽었다고 적은 자리를 열어 견준다.
  const 읽은자리 = 실.원문.find(x => x.이름 === '흠갈래');
  const 읽은글 = 읽은자리.Git원문
    ? spawnSync('git', ['-C', 실.공용작업본, 'show', 읽은자리.Git원문], { encoding: 'utf8', windowsHide: true, maxBuffer: 64 << 20 }).stdout
    : fs.readFileSync(읽은자리.경로, 'utf8');
  assert.ok(읽은글.length > 1000, '도구가 적은 자리에서 흠갈래 원문을 읽을 수 있다');
  assert.ok(실.흠갈래글 === 읽은글.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n'), '흠갈래글은 도구가 적은 자리의 원문 그대로다');
  const d = 임시(t);
  for (const 상대 of [슬롭색인.색인자리, 슬롭색인.원문자리, 슬롭색인.흠갈래자리]) 쓰기(path.join(d, 상대), fs.readFileSync(path.join(뿌리, 상대), 'utf8'));
  // 디스크에서는 2번이 reviewer — 원격 흠갈래만 2번에 온전한 검사를 올렸다.
  const 원격갈래 = JSON.parse(실.흠갈래글);
  원격갈래.줄 = 원격갈래.줄.map(x => (x.번호 === 2 ? { ...x, 올린검사: [...x.올린검사, { 검사: '시험 원격 검사', 날짜: '2026-12-07', 근거: '시험' }] } : x));
  const r = { ...실, 공용작업본: d, 원격원문: ['흠갈래'] };
  Object.defineProperty(r, '흠갈래글', { value: JSON.stringify(원격갈래), enumerable: false });
  const 고름 = 영상기준.색인고르기(r);
  assert.match(고름.출처, /그 자리에서 지음 — 받은 원격 원문/);
  assert.equal(고름.항목.find(x => x.id === 2).owner, 'machine', '원격 흠갈래 등록을 썼다');
  // 읽은 글이 없으면(옛 호출) 디스크로 지어 2번은 reviewer다.
  const 디스크 = 영상기준.색인고르기({ ...실, 공용작업본: d, 원격원문: ['흠갈래'] });
  assert.equal(디스크.항목.find(x => x.id === 2).owner, 'reviewer');
  assert.ok(!단계자료(r, '마감').요약.막는줄.includes(2) && !단계자료(r, '마감').요약.잘린줄.includes(2), '원격에서 기계가 잡는 줄은 마감 목록에서 빠진다');
  // 읽은 흠갈래가 깨졌으면 낱말 가르기로 내려가지 않는다.
  const 깨짐 = { ...실, 공용작업본: d, 원격원문: ['흠갈래'] };
  Object.defineProperty(깨짐, '흠갈래글', { value: '{ 깨짐', enumerable: false });
  assert.throws(() => 영상기준.색인고르기(깨짐), /JSON이 깨졌습니다/);
  // CLI --json(단계 없음)에도 흠갈래글 칸이 없다.
  const j = JSON.parse(노드('영상기준.js', ['컷표영상', '--json']).stdout);
  assert.ok(!('흠갈래글' in j));
  assert.equal(j.기준판, 실.기준판);
});

test('PULSE 실사 자동 학습 — export가 살아 있고, 기본 기준글 블록과 같은 줄이 단계 슬라이스에도 실린다(실사 편에서만)', () => {
  assert.equal(영상기준.실사학습자리, 'docs/마케팅/제작양식/PULSE_실사학습.json');
  assert.equal(typeof 영상기준.실사편인가, 'function');
  assert.equal(typeof 영상기준.실사학습참고읽기, 'function');
  for (const 이름 of ['기준읽기', '기준글', '단계정규화', '출처', '팩자리', 'main']) assert.ok(이름 in 영상기준, 이름);
  assert.ok(Array.isArray(영상기준.단계목록) && 영상기준.단계목록.length === 6);
  assert.equal(영상기준.실사편인가('컷표영상'), false);
  assert.equal(영상기준.실사학습참고읽기(path.join(os.tmpdir(), '없는-뿌리-' + process.pid)), null, '학습 파일이 없으면 조용히 null');
  const 실 = 실제기준();
  assert.equal(실.실사학습, undefined, '방식 이름(컷표영상)은 실사 편이 아니다');
  assert.doesNotMatch(기준글(실), /\[PULSE 실사 자동 학습\]/);
  const 학습 = { 갱신시각: '2026-12-07T00:00:00Z', 마지막수집시각: '2026-12-07T03:00:00Z', 낡음: true, 표본상태: '표본 3편',
    착오: [{ 열쇠: '손가락 수', 출처: '마감', 횟수: 2, 예방규칙: '손은 주먹으로 시작한다' }], 규칙: ['얼굴 빛은 옆에서'], 성과글: '저장 상위', 지문글: '상위 셋' };
  const r = { ...실, 실사학습: 학습 };
  const 기본 = 기준글(r).split('\n');
  const 처음 = 기본.findIndex(x => x.startsWith('[PULSE 실사 자동 학습]'));
  assert.ok(처음 > 0);
  const 블록 = 기본.slice(처음, 처음 + 5);
  assert.match(블록[0], /갱신 2026-12-07T00:00:00Z · 수집 확인 2026-12-07T03:00:00Z · 낡음 — 수집 다시 · 표본 3편 · 기준판 밖 참고/);
  assert.deepEqual(블록.slice(1), ['  시행착오 1. 손가락 수 (마감 · 2편) — 손은 주먹으로 시작한다', '  적용 규칙 1. 얼굴 빛은 옆에서', '  성과 지문  저장 상위', '  상하위 지문  상위 셋']);
  for (const 단계 of 단계목록) {
    const { 글, 요약 } = 단계자료(r, 단계);
    assert.ok(글.includes(블록.join('\n')), `${단계} 슬라이스에 실사 학습 블록`);
    assert.equal(요약.실사학습, true);
  }
});

test('CLI — --step 영문 별칭이 단계로 이어지고, 모르는 단계 · 서로 다른 두 단계는 끝 코드 2로 사용법을 보인다', () => {
  for (const [영, 한] of [['conti', '콘티'], ['image', '그림'], ['motion', '굽기'], ['edit', '편집'], ['finish', '마감']]) {
    const r = 노드('영상기준.js', ['컷표영상', '--step', 영]);
    assert.equal(r.status, 0, r.stderr);
    assert.ok(r.stdout.startsWith(`[영상 기준 · ${한} 단계] `), `${영} → ${r.stdout.slice(0, 40)}`);
  }
  const 틀림 = 노드('영상기준.js', ['컷표영상', '--단계', '촬영']);
  assert.equal(틀림.status, 2);
  assert.match(틀림.stderr, /--단계 기획\|콘티\|그림\|굽기\|편집\|마감/);
  assert.equal(노드('영상기준.js', ['컷표영상', '--단계', '기획', '--step', 'edit']).status, 2);
  for (const 이름 of ['constructor', '__proto__', 'toString']) {
    const r = 노드('영상기준.js', ['컷표영상', '--step', 이름]);
    assert.equal(r.status, 2, `--step ${이름}`);
    assert.match(r.stderr, /^사용: /);
  }
  assert.equal(노드('영상기준.js', ['컷표영상', '--단계', 'constructor']).status, 2);
  assert.equal(노드('영상기준.js', ['컷표영상', '--단계', '기획', '--step', 'plan']).status, 0);
  const 이미지 = 노드('영상기준.js', ['컷표영상', '--단계', '이미지']);
  assert.equal(이미지.status, 0, 이미지.stderr);
  assert.ok(이미지.stdout.startsWith('[영상 기준 · 그림 단계] '));
});

test('CLI --json — 단계가 없으면 기준읽기 결과 그대로, --단계와 함께면 단계글 · 단계요약 중심(점검표 · 원문 장문 없음)', () => {
  const 전체 = JSON.parse(노드('영상기준.js', ['컷표영상', '--json']).stdout);
  assert.ok(Array.isArray(전체.점검표) && 전체.기준판 && !('단계글' in 전체));
  const j = 노드('영상기준.js', ['컷표영상', '--json', '--step', 'finish']);
  assert.equal(j.status, 0, j.stderr);
  const r = JSON.parse(j.stdout);
  assert.equal(r.단계, '마감');
  assert.equal(r.기준판, 전체.기준판, '기준판은 단계와 상관없이 같다');
  assert.equal(r.피드백판, 전체.피드백판);
  assert.ok(r.단계글.startsWith(`[영상 기준 · 마감 단계] ${전체.기준판}`));
  assert.equal(r.단계요약.단계, '마감');
  assert.equal(r.단계요약.만듦, false);
  assert.equal(r.단계요약.글자수, r.단계글.length);
  assert.ok(Array.isArray(r.단계요약.막는줄) && r.단계요약.막는줄.length <= 영상기준.막는줄최대 && Array.isArray(r.단계요약.잘린줄));
  for (const 칸 of ['점검표', '원문', '기본원칙', '만족사례', '경로기준']) assert.ok(!(칸 in r), `${칸} 장문이 샜다`);
  const 기획 = JSON.parse(노드('영상기준.js', ['컷표영상', '--json', '--단계', '기획']).stdout);
  assert.equal(기획.단계요약.만듦, true);
  assert.ok(!('막는줄' in 기획.단계요약));
});

// ── 도달성 · 절단 방지(12-08) — 승인 사례 · 취향 · LAB 교훈 · 막는 줄 · 현장 카드가 단계 슬라이스에 조용히 빠지지 않는지 ──
const 줄끝정리 = 글 => 글.replace(/^﻿/, '').replace(/\r\n/g, '\n');
const 한국오늘 = () => new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
const 카드끄기풀기 = t => {
  const 원값 = process.env.SYNK_FIELD_CARDS;
  delete process.env.SYNK_FIELD_CARDS;
  t.after(() => { if (원값 === undefined) delete process.env.SYNK_FIELD_CARDS; else process.env.SYNK_FIELD_CARDS = 원값; });
};

test('만족 사례 장부 — 방법 줄이 있는 모든 사례가 「분야별 찾기」 표에 있고, 기획 슬라이스가 분야의 첫 사례를 보인다', () => {
  const 글 = 줄끝정리(fs.readFileSync(path.join(뿌리, 영상기준.출처.만족사례), 'utf8'));
  const 목차 = /^## 분야별 찾기[^\n]*\n([\s\S]*?)(?=^## |(?![\s\S]))/m.exec(글)?.[1];
  assert.ok(목차, '분야별 찾기 절');
  const 표칸 = 목차.split('\n')
    .filter(x => /^\|/.test(x) && !/^\|\s*(?:분야\s*\||-+)/.test(x))
    .map(x => x.split('|')[2] || '')
    .join('\n');
  const 표 = new Set(표칸.match(/\bS\d+\b/g) || []);
  const 절 = [...글.matchAll(/^### (S\d+)\b[^\n]*\n([\s\S]*?)(?=^###? |(?![\s\S]))/gm)];
  // 방법 줄이 없는 절은 기각된 사례라 표에 없어도 된다
  const 활성 = 절.filter(m => /^- \*\*방법[:：]?\*\*/m.test(m[2])).map(m => m[1]);
  assert.ok(활성.length, '방법 줄이 있는 사례를 하나도 찾지 못했다(정규식 확인)');
  assert.deepEqual(활성.filter(id => !표.has(id)), [], '분야별 찾기 표에 빠진 사례');
  // 기획 슬라이스는 분야마다 220자 안에서 잘라 보이므로, 표의 맨 앞 사례가 그대로 보여야 한다
  const 뮤직 = 실제기준().만족사례.분야.find(x => /^\|\s*뮤직비디오 한 편\s*\|/.test(x));
  const 첫사례 = /^\s*(S\d+)\b/.exec((뮤직 || '').split('|')[2] || '')?.[1];
  assert.ok(첫사례, '뮤직비디오 줄의 첫 사례');
  assert.match(단계자료(실제기준(), '기획').글, new RegExp(`^뮤직비디오 한 편 {2}${첫사례} `, 'm'));
});

test('기획 · 콘티 — 장부의 공통 원칙이 다 실리고 90/10 취향 블록이 붙으며, 뮤직 한정 줄은 뮤직 편에만, 긴 영상 멀미 줄은 뮤직 편에서 빠지며, 얇은 팩은 바깥 참고 안내를 단다', t => {
  const 실 = 실제기준();
  assert.equal(영상기준.취향자리, 'docs/오리진/취향.md');
  const 장부번호 = 실.만족사례.공통원칙.map(x => /^\d+/.exec(x)[0]);
  assert.ok(장부번호.length, '장부의 공통 원칙 번호 줄');
  const 취향블록 = 글 => /\[유호님 취향 · 90% 수집 근거 우선 \/ 10% 보조\][^\n]*\n((?: {2}[^\n]*\n?)+)/.exec(글)?.[1] || '';
  for (const 단계 of ['기획', '콘티']) {
    const { 글, 요약 } = 단계자료(실, 단계);
    const 원칙 = /\[만족 사례 공통 원칙\][^\n]*\n((?:\d+\. [^\n]+\n?)+)/.exec(글)?.[1].trim().split('\n') || [];
    assert.deepEqual(원칙.map(x => /^\d+/.exec(x)[0]), 장부번호, `${단계} 공통 원칙 줄`);
    assert.ok(원칙.every(x => !x.includes('**') && !x.endsWith('.')), '굵은 제목만 짧게');
    assert.equal(요약.공통원칙, 장부번호.length);
    const 취향 = 취향블록(글);
    assert.match(취향, /^ {2}판단 순서 {2}대중 만족 수집 근거 90% 우선, 개인 취향은 나머지 10% 보조\(근거와 부딪치면 근거 우선\)$/m, `${단계} 판단 순서`);
    assert.match(취향, /바깥 참고부터.*참고 다섯 편 이상/);
    assert.match(취향, /감정 장면을 클로즈업/);
    assert.doesNotMatch(취향, /3초 안 컷/, '컨셉이 없는 편에는 뮤직 한정 줄이 새지 않는다');
    assert.equal(요약.취향, true);
  }
  // 그림 · 굽기 · 마감에는 공통 원칙도 취향도 싣지 않고, 편집에는 취향만 싣는다.
  for (const 단계 of ['그림', '굽기', '편집', '마감']) {
    const { 글, 요약 } = 단계자료(실, 단계);
    assert.doesNotMatch(글, /\[만족 사례 공통 원칙\]/, 단계);
    assert.equal(요약.공통원칙, 0);
    assert.equal(요약.취향, 단계 === '편집', `${단계} 취향`);
    assert.equal(/\[유호님 취향/.test(글), 단계 === '편집');
  }
  // 전역과 컨셉 한정을 가른다 — 감동에는 뮤직 줄이 새지 않고, 뮤직 · 오팔린 편에는 들고, 뮤직 · 스펙터클 · MV 편에서는 긴 영상 멀미 줄이 빠진다.
  const 읽기 = 옵션 => 영상기준.취향참고읽기(뿌리, 옵션);
  const 감동 = 취향블록(단계자료({ ...실, 취향: 읽기({ 컨셉: '감동' }) }, '기획').글);
  assert.doesNotMatch(감동, /3초 안 컷/);
  assert.match(감동, /감정 장면을 클로즈업/);
  assert.match(감동, /길게 보는 영상에서 화면이 계속 움직이면 멀미/);
  const 뮤직 = 취향블록(단계자료({ ...실, 취향: 읽기({ 컨셉: '뮤직' }) }, '기획').글);
  assert.match(뮤직, /^ {2}· 이 편만 {2}뮤직비디오는 3초 안 컷에 앵글을 다양하게, 아이돌은 상큼하게$/m);
  assert.doesNotMatch(뮤직, /멀미/, '뮤직 편에 긴 영상 카메라 줄이 섞이지 않는다');
  assert.match(뮤직, /감정 장면을 클로즈업/);
  const 오팔린 = 읽기({ 입력: path.join(os.tmpdir(), 'OPALIN_시험편_20261208') });
  assert.deepEqual(오팔린.컨셉한정, ['뮤직비디오는 3초 안 컷에 앵글을 다양하게, 아이돌은 상큼하게']);
  assert.ok(!오팔린.공통.some(x => x.includes('멀미')), '오팔린 편은 뮤직으로 보아 멀미 줄도 뺀다');
  assert.ok(!읽기({ 컨셉: '스펙터클' }).공통.some(x => x.includes('멀미')), '스펙터클은 멀미 줄을 뺀다');
  const 엠브이 = 읽기({ 입력: path.join(os.tmpdir(), '여름_MV_20261208') });
  assert.deepEqual(엠브이.컨셉한정, ['뮤직비디오는 3초 안 컷에 앵글을 다양하게, 아이돌은 상큼하게'], '폴더 이름 MV는 뮤직 한정 줄도 싣는다');
  assert.ok(!엠브이.공통.some(x => x.includes('멀미')), '폴더 이름의 MV는 멀미 줄을 뺀다');
  assert.deepEqual(읽기({ 컨셉: '코믹' }).컨셉한정, []);
  // 원문의 판단 비중이 80/20으로 바뀌면 90/10 상수를 쓰지 않고 원문 비중을 그대로 반영한다.
  const d = 임시(t);
  쓰기(path.join(d, 영상기준.취향자리), '**먼저 볼 것.** 수집된 근거 80%, 개인 취향 20%로 진행한다.\n');
  const 팔십 = 영상기준.취향참고읽기(d);
  assert.equal(팔십.근거비중, 80);
  assert.equal(팔십.취향비중, 20);
  assert.match(팔십.판단순서, /80% 우선.*20% 보조/);
  assert.match(단계자료({ ...실, 취향: 팔십 }, '기획').글, /\[유호님 취향 · 80% 수집 근거 우선 \/ 20% 보조\]/);
  // 파일이 없거나 비었거나 꼴을 못 읽으면 조용히 null.
  const d2 = 임시(t);
  assert.equal(영상기준.취향참고읽기(d2), null);
  쓰기(path.join(d2, 영상기준.취향자리), '  \n');
  assert.equal(영상기준.취향참고읽기(d2), null);
  쓰기(path.join(d2, 영상기준.취향자리), '# 다른 문서\n\n본문만 있다.\n');
  assert.equal(영상기준.취향참고읽기(d2), null);
  assert.deepEqual(단계자료({ ...실, 취향: null }, '기획').요약.취향, false);
  // 얇은 팩(멜로 — 감독 칸 0줄)은 팩 블록 끝에 바깥 참고 안내 한 줄을 단다. 실제 팩 파일로 읽는다.
  const 편 = path.join(d, '멜로시험_20261208');
  쓰기(path.join(편, '컷표.json'), { 컨셉: '멜로', 컷: [] });
  const 멜로 = 기준읽기(편, { 편이력: false });
  assert.equal(멜로.팩?.컨셉, '멜로');
  assert.ok(!멜로.팩.없음 && 멜로.팩.줄.length <= 1, `멜로 팩 감독 줄 ${멜로.팩.줄?.length}`);
  assert.equal(멜로.기준판 === 실.기준판, false, '팩이 있는 편은 기준판이 다르다(팩 지문)');
  for (const 단계 of 만드는단계) {
    // 팩 줄은 줄임()이 앞 공백을 걷어 내므로 들여쓰기와 상관없이 팩 머리 뒤 같은 덩이(빈 줄 전) 끝에 안내가 붙는지 본다.
    assert.match(단계자료(멜로, 단계).글, /^\[컨셉 팩 · 이 단계\][^\n]*\n(?:[^\n]+\n)*? {2}안내 {2}이 컨셉 팩은 아직 비어 있어 바깥 검증 참고 5편부터 보고 시작한다$/m, 단계);
  }
  // 감독 줄이 둘 이상인 팩에는 안내가 없다.
  const 찬팩 = { 컨셉: '시험', 이기나: '', 줄: [{ 칸: '작가', 번: 'T1', 기준: '하나', 근거: '' }, { 칸: '작가', 번: 'T2', 기준: '둘', 근거: '' }], 먼저볼: [] };
  assert.doesNotMatch(단계자료({ ...실, 팩: 찬팩 }, '기획').글, /바깥 검증 참고 5편/);
});

test('LAB 교훈 — 기획 · 콘티 · 편집 · 마감 모두에 완결된 항목 줄로 실리고, 700자에서 문장 가운데가 잘리지 않으며 남은 수를 밝힌다', () => {
  const r = 기준읽기('LAB');
  const 교훈 = r.이력?.LAB교훈;
  assert.ok(교훈 && !교훈.표없음 && 교훈.줄.length >= 6, 'LAB 교훈 표를 읽었다');
  const 원문 = new Map(교훈.줄.map(e => [e.id, e.할것.replace(/\s+/g, ' ').trim()]));
  for (const 단계 of ['기획', '콘티', '편집', '마감']) {
    const { 글, 요약 } = 단계자료(r, 단계);
    const 블록 = new RegExp(`\\[LAB 교훈 · ${단계}\\][^\\n]*\\n((?: {2}[^\\n]*\\n?)+)`).exec(글)?.[1];
    assert.ok(블록, `${단계}에 LAB 교훈 블록`);
    const 항목 = 블록.split('\n').filter(x => /^ {2}· [LP]\d{2} /.test(x));
    assert.equal(항목.length, 6, `${단계} 교훈 줄`);
    assert.equal(요약.LAB교훈, 6);
    for (const x of 항목) {
      assert.ok(!x.includes('…'), `${단계} 항목이 글자 수로 잘렸다: ${x}`);
      assert.match(x, /다(?:\([^()]*(?:\([^()]*\)[^()]*)*\))?\.?( \(올린 뒤에도 \d+번 다시\))?$/, `${단계} 항목이 문장으로 끝난다: ${x}`);
      const [, id, 본문] = /^ {2}· ([LP]\d{2}) (.*?)(?: \(올린 뒤에도 \d+번 다시\))?$/.exec(x);
      assert.ok(원문.get(id)?.startsWith(본문), `${id}는 할 것 원문의 앞 문장 그대로다`);
    }
    if (교훈.교훈수 > 6) assert.match(블록, new RegExp(`^ {2}\\(\\+ 외 ${교훈.교훈수 - 6}개 — node tools/LAB교훈\\.js 시작 ${교훈.단계} --모두\\)$`, 'm'));
    assert.doesNotMatch(글, /\[LAB 교훈\] 이 편을 기획하고/, '옛 시작글을 통째로 줄여 붙이지 않는다');
  }
  for (const 단계 of ['그림', '굽기']) assert.doesNotMatch(단계자료(r, 단계).글, /\[LAB 교훈/, 단계);
  // 마감의 흠 장부 — 검사가 못 잡는 흠부터 세 줄, 줄마다 완결.
  const 흠수 = (r.이력.줄 || []).length + (r.이력.넘김줄 || []).length;
  const 마감 = 단계자료(r, '마감').글;
  if (흠수) {
    const 흠블록 = /\[흠 장부 · 최근 반복 흠\] LAB · 최근 \d+편[^\n]*\n((?: {2}[^\n]*\n?)+)/.exec(마감)?.[1];
    assert.ok(흠블록, '마감에 흠 장부 블록');
    const 흠줄 = 흠블록.split('\n').filter(x => /^ {2}· \S+ /.test(x));
    assert.equal(흠줄.length, Math.min(3, 흠수));
    for (const x of 흠줄) assert.match(x, / — \d+편/);
    if (흠수 > 3) assert.match(흠블록, new RegExp(`\\(\\+ 외 ${흠수 - 3}개 — node tools/흠장부\\.js 시작 LAB\\)`));
  }
  for (const 단계 of ['기획', '콘티', '편집']) assert.doesNotMatch(단계자료(r, 단계).글, /\[흠 장부/, `${단계}에는 흠 장부를 싣지 않는다`);
  // 이력단계줄 — 까닭만 있는 이력은 그 한 줄, 이력이 없으면 빈 블록.
  assert.deepEqual(영상기준.이력단계줄({ 이력: { 줄: [], 까닭: 'SYNK_FLAW_LEDGER=off' } }, '마감'), { 줄: ['', '[흠 장부] SYNK_FLAW_LEDGER=off'], LAB교훈: 0 });
  assert.deepEqual(영상기준.이력단계줄({ 이력: null }, '기획'), { 줄: [], LAB교훈: 0 });
  assert.deepEqual(영상기준.이력단계줄({ 이력: { 줄: [], LAB교훈: { 표없음: true, 줄: [] } } }, '기획'), { 줄: [], LAB교훈: 0 });
  // 긴 첫 문장만 그 항목 안에서 줄이고(…), 블록은 자르지 않는다.
  const 긴 = '가'.repeat(200) + '다 — 뒤 문장';
  const 합성 = 영상기준.이력단계줄({ 이력: { 줄: [], LAB교훈: { 단계: '원본', 교훈수: 1, 줄: [{ id: 'L99', 할것: 긴, 다시: 0 }] } } }, '기획');
  assert.equal(합성.LAB교훈, 1);
  assert.ok(합성.줄.at(-1).startsWith('  · L99 ') && 합성.줄.at(-1).endsWith('…') && 합성.줄.at(-1).length < 130);
  assert.doesNotMatch(합성.줄.join('\n'), /\(\+ 외/, '보인 수가 전체 수와 같으면 남은 수 줄이 없다');
  // 괄호 조건, 괄호 안 마침표, 보조사(-마다) 뒤 괄호 · 가운뎃점을 문장 끝으로 잘못 자르지 않는다.
  for (const [id, 원, 기대] of [
    ['L91', '최종 영상을 넘긴다(소리와 자막을 모두 확인한 뒤에만).', '최종 영상을 넘긴다(소리와 자막을 모두 확인한 뒤에만).'],
    ['L92', '컷마다(첫 장 포함) 손가락과 소품을 대조한다.', '컷마다(첫 장 포함) 손가락과 소품을 대조한다.'],
    ['L93', '칸마다 · 장면마다 구도를 바꾼다.', '칸마다 · 장면마다 구도를 바꾼다.'],
    ['L94', '화면 글(자막을 포함한다. 이모지 제외)은 안전선 안에 둔다. 다음 문장은 뺀다.', '화면 글(자막을 포함한다. 이모지 제외)은 안전선 안에 둔다.'],
  ]) {
    const 결과 = 영상기준.이력단계줄({ 이력: { 줄: [], LAB교훈: { 단계: '원본', 교훈수: 1, 줄: [{ id, 할것: 원, 다시: 0 }] } } }, '마감');
    assert.equal(결과.줄.at(-1), `  · ${id} ${기대}`, `${id} 문장 보존`);
  }
});

test('막는 단계 — 실제 저장소의 편집 · 마감은 기계가 못 잡는 줄을 하나도 자르지 않고, 합성 입력(점검표 전체)에서는 잘린 번호를 그대로 밝힌다', t => {
  const 실 = 실제기준();
  const 색인 = 영상기준.색인고르기(실);
  const 자리 = new Map(색인.항목.map(x => [Number(x.id), x]));
  for (const 단계 of ['편집', '마감']) {
    const { 글, 요약 } = 단계자료(실, 단계);
    const 기대 = 실.점검표.map(x => 자리.get(Number(x.번호))).filter(x => x && x.owner !== 'machine' && x.stages.includes(단계)).map(x => Number(x.id));
    assert.ok(기대.length >= 1 && 기대.length <= 영상기준.막는줄최대, `${단계} 기계가 못 잡는 줄 ${기대.length}개 — 막는줄최대를 넘으면 상한을 다시 정한다`);
    assert.equal(요약.잘린줄.length, 0, `${단계}에서 ${요약.잘린줄.join(', ')}번이 잘렸다`);
    assert.deepEqual([...요약.막는줄].sort((a, b) => a - b), [...기대].sort((a, b) => a - b));
    assert.doesNotMatch(글, /\(\+ 외 \d+줄:/);
    assert.ok(글.length <= 6500, `${단계} ${글.length}자`);
    const 절 = new RegExp(`\\[${단계} · 기계가 아직 못 잡는 점검표 줄\\]\\n([\\s\\S]*?)\\n\\n`).exec(글)[1].split('\n');
    assert.equal(절.length, 기대.length);
    for (const x of 절) assert.match(x, /^#\d+ .{1,32}( \(유호님 눈\))? — .{1,85}$/, x);
  }
  // 합성 — 점검표 모든 줄을 기계가 못 잡는 마감 줄로 둔 색인이면 막는줄최대에서 자르고 남은 번호를 밝힌다.
  const d = 임시(t);
  const 원문 = fs.readFileSync(path.join(뿌리, 슬롭색인.원문자리), 'utf8');
  const 흠갈래글 = fs.readFileSync(path.join(뿌리, 슬롭색인.흠갈래자리), 'utf8');
  쓰기(path.join(d, 슬롭색인.원문자리), 원문);
  쓰기(path.join(d, 슬롭색인.흠갈래자리), 흠갈래글);
  const 합성색인 = 슬롭색인.색인짓기(원문, { 흠갈래글 });
  합성색인.items = 합성색인.items.map(x => ({ ...x, owner: 'reviewer', stages: ['마감'] }));
  쓰기(path.join(d, 슬롭색인.색인자리), 합성색인);
  const r = { ...실, 공용작업본: d, 원격원문: [] };
  const { 글, 요약 } = 단계자료(r, '마감');
  assert.ok(실.점검표.length > 영상기준.막는줄최대, `점검표 ${실.점검표.length}행`);
  assert.equal(요약.막는줄.length, 영상기준.막는줄최대);
  assert.equal(요약.잘린줄.length, 실.점검표.length - 영상기준.막는줄최대);
  assert.match(글, new RegExp(`^\\(\\+ 외 ${요약.잘린줄.length}줄: ${요약.잘린줄.map(n => '#' + n).join(', ')} — 전체는 --단계 없이 확인\\)$`, 'm'));
});

test('긴 현장 카드는 만드는 단계에서 온전한 줄만 싣고 안내한 명령으로 빠진 번호까지 읽는다', t => {
  카드끄기풀기(t);
  const d = 임시(t);
  const 카드 = Array.from({ length: 7 }, (_, i) => ({
    id: `TST-LNG-0${i + 1}`, 단계: ['영상지시문', '편집'], 도구: ['시험도구.js'], 스택: '시험', 상태: '활성',
    중요도: '높음', 확인일: 한국오늘(), 유통일: 30, 제목: `시험 카드 ${i + 1}`, 행동: '가'.repeat(220) + ` 끝 ${i + 1}`,
  }));
  쓰기(path.join(d, 'docs', '현장카드', '영상.json'), { 기본유통일: 45, 카드 });
  const r = { ...실제기준(), 공용작업본: d };
  const { 글, 요약 } = 단계자료(r, '콘티');
  assert.deepEqual(요약.탈락카드, 카드.slice(2).map(c => c.id));
  for (const c of 카드.slice(0, 2)) assert.ok(글.includes(c.행동));
  assert.ok(!글.includes(카드[2].행동));
  const 명령 = 글.match(/전체는 node tools\/현장주입\.js ([^\n)]+)\)/);
  assert.ok(명령);
  const 조회 = spawnSync(process.execPath, [path.join(뿌리, 'tools', '현장주입.js'), ...명령[1].split(' '), '--json'], {
    cwd: 뿌리, encoding: 'utf8', windowsHide: true, timeout: 240000,
    env: { ...process.env, SYNK_FIELD_CARDS: 'on', SYNK_FIELD_CARDS_ROOT: d },
  });
  assert.equal(조회.status, 0, 조회.stderr);
  assert.deepEqual(JSON.parse(조회.stdout).map(c => c.id), 카드.map(c => c.id));
  assert.deepEqual(단계자료(r, '편집').요약.탈락카드, 카드.slice(5).map(c => c.id));
});

test('현장 카드 — 실제 영상 원장은 단계마다 활성 카드가 7장 이하이고, 넘치는 단계는 다섯 장만 싣고 빠진 카드 번호를 밝힌다', t => {
  const 원장 = JSON.parse(fs.readFileSync(path.join(뿌리, 'docs', '현장카드', '영상.json'), 'utf8'));
  const 활성 = 원장.카드.filter(c => c.상태 === '활성');
  const 셈 = {};
  for (const c of 활성) for (const s of c.단계) 셈[s] = (셈[s] || 0) + 1;
  for (const [s, n] of Object.entries(셈)) assert.ok(n <= 7, `${s} 단계 활성 카드 ${n}장 — 다섯 장 상한에서 오래된 카드가 조용히 빠진다`);
  // 12-08에 단계 태그만 덜어 낸 아홉 장은 활성 그대로이고, 도구 문맥으로는 여전히 뜬다(도구 배열 유지).
  for (const id of ['VID-ED-03', 'VID-AUD-01', 'VID-GAT-01', 'VID-HF-01', 'VID-AE-01', 'VID-AE-02', 'VID-REV-04', 'VID-REV-05', 'VID-SDR-07']) {
    const c = 활성.find(x => x.id === id);
    assert.ok(c && c.단계.length && c.도구.length, `${id} 활성 · 단계 · 도구`);
  }
  assert.ok(활성.find(x => x.id === 'VID-AUD-01').단계.includes('마감검수'), 'VID-AUD-01은 렌더 뒤 올리기전검사 ㉕로 마감검수에도 든다');
  // 시험 원장 — 같은 단계 일곱 장이면 다섯 장만 싣고 나머지 둘의 번호를 밝힌다.
  카드끄기풀기(t);
  const d = 임시(t);
  const 카드 = n => Array.from({ length: n }, (_, i) => ({ id: `TST-PLN-${String(i + 1).padStart(2, '0')}`, 단계: ['영상지시문'], 도구: ['시험도구.js'], 스택: '시험', 상태: '활성',
    중요도: '높음', 확인일: 한국오늘(), 유통일: 30, 제목: `시험 카드 ${i + 1}`, 행동: '짧게 본다' }));
  쓰기(path.join(d, 'docs', '현장카드', '영상.json'), { 기본유통일: 45, 카드: 카드(7) });
  const r = { ...실제기준(), 공용작업본: d };
  const { 글, 요약 } = 단계자료(r, '기획');
  assert.match(글, /\[현장 지식 카드\] 기획 단계에서 자주 놓치는 살아있는 함정 \(5건\)/);
  assert.deepEqual([...글.matchAll(/^- \[(TST-PLN-\d+)\]/gm)].map(m => m[1]), ['TST-PLN-01', 'TST-PLN-02', 'TST-PLN-03', 'TST-PLN-04', 'TST-PLN-05']);
  assert.match(글, /^\(\+ 외 2장: TST-PLN-06, TST-PLN-07 — 전체는 node tools\/현장주입\.js 뽑기 --단계 영상지시문,그림지시문 --최대 20\)$/m);
  assert.deepEqual(요약.탈락카드, ['TST-PLN-06', 'TST-PLN-07']);
  assert.equal(요약.현장카드, true);
  // 21장 넘치는 원장이면 안내 명령의 --최대도 전체 장수(21)에 맞춘다.
  쓰기(path.join(d, 'docs', '현장카드', '영상.json'), { 기본유통일: 45, 카드: 카드(21) });
  const 스물하나 = 단계자료(r, '기획');
  assert.equal(스물하나.요약.탈락카드.length, 16);
  assert.match(스물하나.글, /--최대 21\)$/m);
  // 다섯 장 이하면 빠진 줄이 없다.
  쓰기(path.join(d, 'docs', '현장카드', '영상.json'), { 기본유통일: 45, 카드: 카드(5) });
  const 다섯 = 단계자료(r, '기획');
  assert.doesNotMatch(다섯.글, /\(\+ 외 \d+장:/);
  assert.deepEqual(다섯.요약.탈락카드, []);
  // 카드를 끄면 카드 블록도 빠진 줄도 없다.
  process.env.SYNK_FIELD_CARDS = 'off';
  쓰기(path.join(d, 'docs', '현장카드', '영상.json'), { 기본유통일: 45, 카드: 카드(7) });
  const 꺼짐 = 단계자료(r, '기획');
  assert.doesNotMatch(꺼짐.글, /\[현장 지식 카드\]|\(\+ 외 \d+장:/);
  assert.deepEqual([꺼짐.요약.현장카드, 꺼짐.요약.탈락카드], [false, []]);
});

test('매일 만드는 편은 만드는 네 단계에서 그 길의 도구와 카드, 사례를 보고, 광고와 실사 편은 광고 도구의 것을 그대로 본다', t => {
  // 12-25: 새 LAB 편을 세우면 그림 단계에 「그림은 Seedream만」과 시드림 카드, 유호님 얼굴 사례가 떴다. 매일 만드는 편은 GPT 이미지와 Flow로 굽는다.
  카드끄기풀기(t);
  const d = 임시(t);
  const 카드 = (id, 단계) => ({ id, 단계, 도구: ['시험도구.js'], 스택: '시험', 상태: '활성', 중요도: '높음', 확인일: 한국오늘(), 유통일: 30, 제목: `시험 ${id}`, 행동: '짧게 본다' });
  쓰기(path.join(d, 'docs', '현장카드', '영상.json'), { 기본유통일: 45, 카드: [
    카드('TST-SDR-01', ['시드림', '그림지시문']), 카드('TST-SDC-01', ['시댄스', '영상지시문']), 카드('TST-FLW-01', ['플로우'])] });
  const 보인카드 = 글 => [...글.matchAll(/^- \[(TST-[A-Z]+-\d+)\]/gm)].map(m => m[1]).sort();
  const 실 = 실제기준();
  const 사전 = JSON.parse(fs.readFileSync(path.join(뿌리, 'docs', '마케팅', '제작양식', '영상양식', '컨셉주전.json'), 'utf8')).일일갈래;
  for (const 길 of ['LAB', '그래픽']) {
    const { 도구 } = 사전[길];
    const 파일들 = 도구.match(/tools\/[^\s(),]+/g) || [];
    assert.ok(파일들.length >= 2, `${길} 도구 칸에 그림과 영상 도구가 적혀 있다`);
    for (const x of 파일들) assert.ok(fs.existsSync(path.join(뿌리, x)), `${길} 도구 칸의 ${x}가 저장소에 있다`);
    const r = { ...실, 공용작업본: d, 길, 매일: 길, 일일주전: 사전[길] };
    for (const 단계 of 만드는단계) {
      const { 글 } = 단계자료(r, 단계);
      assert.deepEqual(보인카드(글), ['TST-FLW-01'], `${길} ${단계} 카드`);
      assert.equal(글.split(도구).length - 1, 1, `${길} ${단계}에 도구 줄이 한 번`);
      assert.ok(글.indexOf(도구) < 글.indexOf(`[${단계} 단계 원칙]`), `${길} ${단계} 도구 줄이 원칙보다 먼저`);
      assert.match(글, 길 === 'LAB' ? /^마스코트[^\n]*S\d+/m : /^모션그래픽[^\n]*S\d+/m, `${길} ${단계}에 그 길의 사례`);
      assert.doesNotMatch(글, /^(?:유호님 얼굴|가상 모델|뮤직비디오)/m, `${길} ${단계}에 얼굴과 뮤직비디오 사례`);
      assert.ok(글.length <= 4500, `${길} ${단계} ${글.length}자`);
    }
    // 같은 길이어도 매일 편이 아니면(PULSE 실사 편, 컷표를 아직 안 만든 광고) 단계판 그대로다. 막는 단계는 매일 편도 같다.
    const 광고 = { ...r, 매일: undefined };
    assert.deepEqual(보인카드(단계자료(광고, '그림').글), ['TST-SDR-01']);
    assert.deepEqual(보인카드(단계자료(광고, '굽기').글), ['TST-FLW-01', 'TST-SDC-01']);
    assert.ok(!단계자료(광고, '그림').글.includes(도구));
    assert.equal(단계자료(광고, '편집').글, 단계자료(r, '편집').글);
  }
  const 컷표 = { ...실, 공용작업본: d };
  assert.deepEqual(만드는단계.map(단계 => 보인카드(단계자료(컷표, 단계).글).join(' ')),
    ['TST-SDC-01 TST-SDR-01', 'TST-SDC-01 TST-SDR-01', 'TST-SDR-01', 'TST-FLW-01 TST-SDC-01']);
});

test('매일 만드는 편인지는 길과 폴더 이름으로 가른다 — PULSE 실사 편과 컷표를 아직 안 만든 광고는 빠진다', t => {
  const d = 임시(t);
  const 편 = (이름, 준비) => { const p = path.join(d, 'docs', '마케팅', 이름); 쓰기(path.join(p, '게시', '준비.json'), 준비 || {}); return p; };
  const { 매일길 } = 영상기준;
  assert.equal(매일길('LAB', undefined, 'LAB'), 'LAB');
  assert.equal(매일길('그래픽', undefined, '그래픽'), '그래픽');
  assert.equal(매일길('컷표영상', undefined, '컷표영상'), '');
  assert.equal(매일길('', undefined, ''), '');
  assert.equal(매일길(편('LAB_더먹어_mn_20261225', { 브랜드: 'LAB', 형식: '이야기' }), undefined, 'LAB'), 'LAB');
  assert.equal(매일길(편('LAB_PULSE_인사_mn_20261225', { 브랜드: 'LAB', 형식: 'PULSE실사' }), undefined, 'LAB'), '');
  assert.equal(매일길(편('yuhobuilds_닫힌입_20261225'), undefined, '그래픽'), '그래픽');
  assert.equal(매일길(path.join(편('synkbrief_첫화면_20261225'), '게시'), undefined, '그래픽'), '그래픽');
  const 새광고 = 편('새손님_광고_20261225');
  assert.equal(매일길(새광고, undefined, '그래픽'), '', '컷표가 없는 새 광고도 길은 그래픽으로 잡힌다');
  assert.equal(매일길(새광고, '그래픽', '그래픽'), '그래픽', '--종류 그래픽으로 부르면 그 말을 따른다');
});

// ── 관문 효율 분석 ──
const 지적 = (id, 관점, 컷, 등급, 무엇, 더 = {}) => ({ id, 관점, 컷, 등급, 무엇, 근거: [], 고칠곳: '', 고칠법: '', 상태: '반박 안 함', ...더 });
const 글 = {
  컵: '왼손에 든 파란 컵이 다음 컷 첫 장에서 사라지고 탁자 위에도 없다',
  얼굴: '주인공 얼굴이 정면 평평한 빛이라 볼 그늘이 없고 피부가 플라스틱처럼 번들거린다',
  굳음: '둘레 손님 넷이 첫 이 초 동안 마네킹처럼 굳어 있다가 한꺼번에 움직인다',
  간판: '뒤쪽 가게 간판 한글 획이 뭉개져 외계 문자처럼 읽힌다',
  소리: '노크 소리가 문 두드리는 손보다 반 박 늦게 들린다',
  자막: '끝 자막이 일 초 만에 바뀌어 다 읽기 전에 사라진다',
  로고: '마지막 로고가 영상 끝과 함께 스쳐 지나가 브랜드가 남지 않는다',
  색: '컷마다 낮과 저녁 색이 바뀌어 같은 시간으로 읽히지 않는다',
};
function 가짜결과(d) {
  // 첫 결과는 투입 순서를 「검수자」 목록으로 적었다(R9는 지적 0건). 둘째는 순서 기록이 없고, 셋째는 지적마다 「순번」을 적었다.
  const 첫 = { 관문: '굽기전', 검수자: ['R1', 'R2', 'R3', 'R4', 'R5', 'R6', 'R7', 'R8', { 이름: 'R9' }], 지적: [
    지적('F1', 'R1', 'A', 'P1', 글.컵),
    지적('F2', 'R2', 'A', 'P1', 글.컵 + '.'),
    지적('F3', 'R3', 'B', 'P0', 글.얼굴),
    지적('F4', 'R4', 'C', 'P1', 글.굳음),
    지적('F5', 'R5', 'A', 'P2', 글.컵),
    지적('F6', 'R6', 'D', 'P1', 글.간판, { 상태: '기각', 반박: [{ 답: '틀림' }] }),
    지적('F7', 'R7', 'E', 'P1', 글.소리, { 상태: '유지', 반박: [{ 답: '맞음' }] }),
    지적('F8', 'R8', 'C', 'P1', 글.굳음)] };
  const 둘 = { 관문: '마감', 지적: [
    지적('G1', 'R1', 'A', 'P1', 글.자막), 지적('G2', 'R2', 'A', 'P1', 글.자막), 지적('G3', 'R3', 'B', 'P2', 글.로고)] };
  const 셋 = { 관문: '굽기전', 지적: [
    지적('H1', 'R5', 'Z', 'P0', 글.색, { 순번: 5 }), 지적('H2', 'R1', 'Z', 'P2', 글.로고, { 순번: 1 })] };
  쓰기(path.join(d, '편A', '검수', '굽기전_20261201-0900', '결과.json'), 첫);
  쓰기(path.join(d, '편A', '검수', '마감_20261202-0900', '결과.json'), 둘);
  쓰기(path.join(d, '편B', '컷', '검수', '굽기전_20261203-0900', '결과.json'), 셋);
  // 관문 폴더가 아닌 검수와 판 아래 결과는 세지 않는다.
  쓰기(path.join(d, '편B', '검수', '지시문검수_20261203-0900', '결과.json'), 첫);
  쓰기(path.join(d, '편A', '검수', '굽기전_20261201-0900', '판', '연속성', '결과.json'), 첫);
  return { 첫, 둘, 셋 };
}

test('관문 효율 — 가짜 결과 셋에서 고유 기여 · 중복률 · 4번 이후 추가 발견율 · 반박 기각률을 정확히 센다', async t => {
  const { analyzeGateDir, analyzeReviewResults, maskPath, similarity, 보고글 } = await import('../tools/관문효율분석.mjs');
  const d = 임시(t);
  const { 첫 } = 가짜결과(d);
  assert.ok(similarity(글.컵, 글.컵 + '.') >= 0.35);
  for (const a of Object.values(글)) for (const b of Object.values(글)) if (a !== b) assert.ok(similarity(a, b) < 0.35, `${a} ~ ${b}`);

  const 하나 = analyzeReviewResults([첫]);
  assert.equal(하나.지적, 8);
  assert.equal(하나.겹친지적, 5, 'F1 · F2 · F5 묶음과 F4 · F8 묶음');
  assert.equal(하나.높은묶음, 4, '기각된 F6만의 묶음은 세지 않는다');
  assert.equal(하나.넷째이후추가발견, 2, 'F4 · F8 묶음과 F7');
  assert.equal(하나.넷째이후추가발견율, 0.5);
  const 이름 = Object.fromEntries(하나.검수자별.map(x => [x.이름, x]));
  assert.deepEqual([이름.R1.고유유효P0P1, 이름.R2.고유유효P0P1, 이름.R3.고유유효P0P1, 이름.R4.고유유효P0P1, 이름.R7.고유유효P0P1, 이름.R8.고유유효P0P1], [0, 0, 1, 0, 1, 0]);
  assert.equal(이름.R6.유효P0P1, 0);
  assert.equal(이름.R6.기각, 1);
  assert.deepEqual([이름.R6.반박받음, 이름.R6.반박기각, 이름.R6.반박기각률], [1, 0, 0]);
  assert.deepEqual([이름.R7.반박받음, 이름.R7.반박기각, 이름.R7.반박기각률, 이름.R7.유지P0P1], [1, 1, 1, 1]);
  assert.deepEqual(하나.순번별.map(x => x.순번), [1, 2, 3, 4, 5, 6, 7, 8, 9]);
  // 「검수자」 목록에 있으나 지적 0건인 검수자도 검수자별 표에 지적 0으로 든다(감축 후보).
  assert.deepEqual([이름.R9.지적, 이름.R9.유효P0P1, 이름.R9.고유유효P0P1, 이름.R9.지적기각률], [0, 0, 0, null]);
  assert.equal(하나.순번별.find(x => x.순번 === 9).지적, 0);

  // 투입 순번이 적히지 않은 결과(검수자 목록 · 순번 없음)는 지적 배열 등장 순서를 순번으로 가정하지 않는다 — 컷순 정렬의 부산물 방지.
  const 순번없음 = analyzeReviewResults([{ 관문: '굽기전', 지적: 첫.지적 }]);
  assert.equal(순번없음.넷째이후추가발견율, null);
  assert.equal(순번없음.넷째이후추가발견, null);
  assert.equal(순번없음.순번기록결과수, 0);
  assert.deepEqual(순번없음.순번별, []);
  assert.equal(순번없음.결과[0].순번기록, false);
  assert.ok(순번없음.결과[0].검수자.every(x => x.순번 === null));
  assert.equal(순번없음.높은묶음, 4, '겹침 · 고유 기여는 순번 없이도 잰다');
  assert.equal(Object.fromEntries(순번없음.검수자별.map(x => [x.이름, x])).R3.고유유효P0P1, 1);
  const 표 = 보고글({ ...순번없음, 뿌리: '~/x', 못읽음: [] });
  assert.match(표, /4번 이후 추가 발견 — \(투입 순번 미기록\)/);
  assert.match(표, /순번별 표 — 투입 순번 미기록/);
  // 일부 검수자만 순번이 있으면 그 결과도 미기록이다(모르는 순번을 채우지 않는다).
  const 반쪽 = analyzeReviewResults([{ 관문: '굽기전', 지적: 첫.지적.map((x, i) => (i < 3 ? { ...x, 순번: i + 1 } : x)) }]);
  assert.equal(반쪽.넷째이후추가발견율, null);

  const 판정 = [{ 결과: '편A/검수/굽기전_20261201-0900', 컷: 'C', 유호님: '다시' }];
  const 고르심 = [{ 종류: '고르심', 묶음: 'm1', 고름: ['B'] }, { 종류: '예측', 묶음: 'm1', 누가: 'fable', 고름: ['B'] },
    { 종류: '예측', 묶음: 'm1', 누가: 'gpt', 고름: ['A'] }, { 종류: '예측', 묶음: '답없음', 누가: 'gpt', 고름: ['A'] }];
  fs.writeFileSync(path.join(d, '판정.jsonl'), 판정.map(x => JSON.stringify(x)).join('\n') + '\n');
  fs.writeFileSync(path.join(d, '고르심기록.jsonl'), 고르심.map(x => JSON.stringify(x)).join('\n') + '\n');
  const 모두 = analyzeGateDir(d, { 본보기: d });
  assert.equal(모두.결과수, 3, '지시문검수 · 판 아래 결과는 빠진다');
  assert.equal(모두.지적, 13);
  assert.equal(모두.겹친지적, 7);
  assert.equal(모두.중복률, Math.round((7 / 13) * 1000) / 1000);
  assert.equal(모두.높은묶음, 6);
  // 순번이 적힌 결과(첫 · 셋)만 4번 이후 발견율에 든다 — 순번 없는 마감 결과(둘)의 높은 묶음 1개는 분모에서 빠진다.
  assert.equal(모두.순번기록결과수, 2);
  assert.equal(모두.순번높은묶음, 5);
  assert.equal(모두.넷째이후추가발견, 3, '셋째 결과의 순번 5 P0도 4번 이후 발견이다');
  assert.equal(모두.넷째이후추가발견율, 0.6);
  assert.equal(모두.결과.find(x => x.관문 === '마감').넷째이후추가발견율, null);
  const 모은 = Object.fromEntries(모두.검수자별.map(x => [x.이름, x]));
  assert.deepEqual([모은.R1.지적, 모은.R1.유효P0P1, 모은.R1.고유유효P0P1], [3, 2, 0], '검수자별은 순번 없는 결과도 센다');
  assert.deepEqual([모은.R5.지적, 모은.R5.유효P0P1, 모은.R5.고유유효P0P1, 모은.R5.고유비율], [2, 1, 1, 1]);
  assert.equal(모은.R9.지적, 0);
  assert.equal(모두.순번별.find(x => x.순번 === 5).고유유효P0P1, 1);
  assert.equal(모두.순번별.find(x => x.순번 === 1).지적, 2, '순번 없는 둘째 결과의 G1은 순번별에 들지 않는다');
  assert.deepEqual(모은.R4.유호님일치, { 견줌: 1, 맞음: 1, 일치율: 1 });
  assert.deepEqual(모은.R1.유호님일치, { 견줌: 1, 맞음: 0, 일치율: 0 });
  assert.deepEqual(모두.예측일치, { fable: { 견줌: 1, 맞음: 1, 일치율: 1 }, gpt: { 견줌: 1, 맞음: 0, 일치율: 0 } });
  assert.match(보고글(모두), /4번 이후 추가 발견 3\/5 \(60% · 순번 기록 결과 2\/3\)/);

  // 편 단서 — 판정 줄의 「편」 · 「경로」가 있으면 같은 편 결과끼리만 견준다(다른 편의 같은 컷 이름 혼선 방지).
  const 두편 = [{ 경로: '편A/검수/굽기전_20261201-0900/결과.json', 내용: 첫 }, { 경로: '편B/컷/검수/굽기전_20261203-0900/결과.json', 내용: { 관문: '굽기전', 검수자: ['R1'], 지적: [지적('K1', 'R1', 'C', 'P1', 글.색)] } }];
  const 편판정 = p => Object.fromEntries(analyzeReviewResults(두편, { 판정: [p] }).검수자별.map(x => [x.이름, x.유호님일치]));
  assert.deepEqual(편판정({ 컷: 'C', 유호님: '그대로' }).R1, { 견줌: 2, 맞음: 1, 일치율: 0.5 }, '단서가 없으면 두 편 모두');
  assert.deepEqual(편판정({ 편: '편A', 컷: 'C', 유호님: '그대로' }).R1, { 견줌: 1, 맞음: 1, 일치율: 1 });
  assert.deepEqual(편판정({ 편: '편B', 컷: 'C', 유호님: '그대로' }).R1, { 견줌: 1, 맞음: 0, 일치율: 0 });
  assert.equal(편판정({ 편: '편B', 컷: 'C', 유호님: '그대로' }).R4, undefined, '편B 판정은 편A 검수자와 견주지 않는다');
  assert.deepEqual(편판정({ 경로: 'docs/마케팅/편B/컷/컷표.json', 컷: 'C', 유호님: '다시' }).R1, { 견줌: 1, 맞음: 1, 일치율: 1 });
  assert.deepEqual(편판정({ 경로: '편A/검수', 컷: 'C', 유호님: '다시' }).R1, { 견줌: 1, 맞음: 0, 일치율: 0 });
  // 고르심기록 — 두 줄에 편이 있으면 같은 편끼리만, 편 없는 예측은 그 묶음의 고르심이 한 편뿐일 때만 잇는다.
  const 편고르심 = analyzeReviewResults([], { 고르심: [
    { 종류: '고르심', 묶음: 'm', 편: 'X', 고름: ['A'] }, { 종류: '고르심', 묶음: 'm', 편: 'Y', 고름: ['B'] },
    { 종류: '예측', 묶음: 'm', 편: 'Y', 누가: 'fable', 고름: ['B'] }, { 종류: '예측', 묶음: 'm', 편: 'X', 누가: 'gpt', 고름: ['B'] },
    { 종류: '예측', 묶음: 'm', 누가: '모름편', 고름: ['A'] },
    { 종류: '고르심', 묶음: 'n', 편: 'Z', 고름: ['C'] }, { 종류: '예측', 묶음: 'n', 누가: 'claude', 고름: ['C'] }] }).예측일치;
  assert.deepEqual(편고르심, { fable: { 견줌: 1, 맞음: 1, 일치율: 1 }, gpt: { 견줌: 1, 맞음: 0, 일치율: 0 }, claude: { 견줌: 1, 맞음: 1, 일치율: 1 } });

  // GD9 — 편 단서는 경로 마디 단위로만 맞춘다(편A가 새편A와 맞지 않는다).
  const 새편 = [{ 경로: '편A/검수/굽기전_1/결과.json', 내용: { 검수자: ['Q1'], 지적: [지적('A1', 'Q1', 'C', 'P1', 글.컵)] } },
    { 경로: '새편A/검수/굽기전_1/결과.json', 내용: { 검수자: ['Q2'], 지적: [지적('B1', 'Q2', 'C', 'P1', 글.컵)] } },
    { 경로: '묶음/편B/컷/검수/굽기전_1/결과.json', 내용: { 검수자: ['Q3'], 지적: [지적('C1', 'Q3', 'C', 'P1', 글.컵)] } },
    { 경로: '묶음/새편B/컷/검수/굽기전_1/결과.json', 내용: { 검수자: ['Q4'], 지적: [지적('D1', 'Q4', 'C', 'P1', 글.컵)] } }];
  const 새편판정 = p => Object.keys(Object.fromEntries(analyzeReviewResults(새편, { 판정: [p] }).검수자별.filter(x => x.유호님일치).map(x => [x.이름, 1]))).sort();
  assert.deepEqual(새편판정({ 편: '편A', 컷: 'C', 유호님: '다시' }), ['Q1'], '새편A는 편A가 아니다');
  assert.deepEqual(새편판정({ 편: '새편A', 컷: 'C', 유호님: '다시' }), ['Q2']);
  assert.deepEqual(새편판정({ 편: '편B/컷', 컷: 'C', 유호님: '다시' }), ['Q3'], '여러 마디 단서는 끝 마디들과 맞춘다');
  assert.deepEqual(새편판정({ 편: 'B/컷', 컷: 'C', 유호님: '다시' }), [], '마디 중간에서 자른 단서는 맞지 않는다');

  // GD8 — 「검수자」 목록에 있으나 지적 0건인 검수자도 모든 컷 「그대로」로 유호님 일치율에 든다.
  const 영건 = [{ 경로: '편Z/검수/마감_1/결과.json', 내용: { 검수자: ['W1', 'W0'], 지적: [지적('Z1', 'W1', 'C', 'P1', 글.컵)] } }];
  const 영건판정 = 답 => Object.fromEntries(analyzeReviewResults(영건, { 판정: [{ 편: '편Z', 컷: 'C', 유호님: 답 }] }).검수자별.map(x => [x.이름, x.유호님일치]));
  assert.deepEqual(영건판정('그대로').W0, { 견줌: 1, 맞음: 1, 일치율: 1 }, '지적 0건 검수자는 그대로로 맞았다');
  assert.deepEqual(영건판정('그대로').W1, { 견줌: 1, 맞음: 0, 일치율: 0 });
  assert.deepEqual(영건판정('다시').W0, { 견줌: 1, 맞음: 0, 일치율: 0 });
  assert.deepEqual(모은.R9.유호님일치, { 견줌: 1, 맞음: 0, 일치율: 0 }, '첫 결과의 지적 0건 R9도 견줬다');

  // GD7 — 「같음」 링크라도 컷이 다르면 한 묶음으로 잇지 않는다.
  const 같음 = analyzeReviewResults([{ 검수자: ['S1', 'S2'], 지적: [
    지적('X1', 'S1', 'A', 'P1', 글.컵, { 같음: ['X2'] }), 지적('X2', 'S2', 'B', 'P1', 글.얼굴, { 같음: 'X1' }),
    지적('X3', 'S1', 'C', 'P1', 글.굳음, { 같음: ['X4'] }), 지적('X4', 'S2', 'C', 'P1', 글.간판)] }]);
  assert.equal(같음.겹친지적, 2, '같은 컷 C의 X3 · X4만 겹친다');
  assert.equal(같음.높은묶음, 3);
  const 같음별 = Object.fromEntries(같음.검수자별.map(x => [x.이름, x]));
  assert.deepEqual([같음별.S1.고유유효P0P1, 같음별.S2.고유유효P0P1], [1, 1], '다른 컷 A · B 지적은 각자 고유하다');

  // GD10 — 순번은 적혔는데 유효 P0 · P1 묶음이 0건이면 「투입 순번 미기록」이 아니라 「유효 P0·P1 0건」이다.
  const 낮음 = analyzeReviewResults([{ 검수자: ['L1', 'L2'], 지적: [지적('Y1', 'L1', 'A', 'P2', 글.컵), 지적('Y2', 'L2', 'B', 'P1', 글.얼굴, { 상태: '기각' })] }]);
  assert.deepEqual([낮음.순번기록결과수, 낮음.순번높은묶음, 낮음.넷째이후추가발견, 낮음.넷째이후추가발견율], [1, 0, 0, null]);
  const 낮음표 = 보고글({ ...낮음, 뿌리: '~/x', 못읽음: [] });
  assert.match(낮음표, /4번 이후 추가 발견 — \(유효 P0·P1 0건\)/);
  assert.doesNotMatch(낮음표, /투입 순번 미기록/);
  assert.match(보고글({ ...순번없음, 뿌리: '~/x', 못읽음: [] }), /4번 이후 추가 발견 — \(투입 순번 미기록\)/);

  const 빈 = analyzeGateDir(path.join(d, '없는폴더'));
  assert.equal(빈.결과수, 0);
  assert.equal(빈.중복률, null);
  assert.match(보고글(빈), /4번 이후 추가 발견 — \(투입 순번 미기록\)/);
  assert.equal(maskPath('C:\\Users\\someone\\docs\\x.json'), '~\\docs\\x.json');
  assert.equal(maskPath('/home/someone/x'), '~/x');
});

test('관문 효율 CLI — 빈 폴더는 0건으로 끝 코드 0, --json은 개인 경로를 가리고, 틀린 인자는 2', t => {
  const d = 임시(t);
  const 빈 = 노드('관문효율분석.mjs', ['--뿌리', d]);
  assert.equal(빈.status, 0, 빈.stderr);
  assert.match(빈.stdout, /결과 0건/);
  가짜결과(d);
  const j = 노드('관문효율분석.mjs', ['--뿌리', d, '--json']);
  assert.equal(j.status, 0, j.stderr);
  const r = JSON.parse(j.stdout);
  assert.equal(r.결과수, 3);
  const 집 = os.homedir();
  assert.ok(!j.stdout.includes(집) && !j.stdout.includes(집.replace(/\\/g, '\\\\')), '집 경로가 드러났다');
  assert.equal(노드('관문효율분석.mjs', ['--비슷함', '2']).status, 2);
  assert.equal(노드('관문효율분석.mjs', ['--뿌리', d, '--본보기', path.join(d, '없음.jsonl')]).status, 1);
});

// ── 슬림 절차(12-07 4계층 분리) 무결성 — 공통 코어 · 브랜드 안내 세 장이 짧게 유지되고, 정본 앵커와 도구 경로가 살아 있는지 ──
const 기획장부 = path.join(__dirname, '..', 'docs', '마케팅', '기획장부');
const 슬림절차 = ['절차_공통코어.md', '절차_LAB.md', '절차_synkbrief.md', '절차_yuhobuilds.md'];
const 슬림읽기 = (이름) => fs.readFileSync(path.join(기획장부, 이름), 'utf8');
// GitHub 꼴 머리말 앵커: 소문자, 글자 · 숫자 · 공백 · 하이픈 · 밑줄만 남기고 공백은 하이픈
const 머리말앵커 = (글) => 글.trim().toLowerCase().replace(/<[^>]+>/g, '').replace(/[^\p{L}\p{N}\p{M}\s_-]/gu, '').replace(/\s/g, '-');

test('슬림 절차 — 네 장이 모두 있고 장마다 2,500자 이하', () => {
  // 재는 줄은 tools/짝검사.js, 한도는 tools/lib/제작절차길이.json 한 곳이다. 올리기 전 짝 검사도 같은 줄로 막는다(12-22). 없는 장은 던진다.
  assert.deepEqual(절차길이줄들().map((줄) => 줄.함수(뿌리).글).filter(Boolean), []);
});

// GB5(12-08 GPT 6.2 교차 검수) — 펜스드 코드 블록(``` · ~~~) 안의 「# …」 줄은 머리말이 아니다 — 앵커를 모으기 전에 뺀다
function 정본밖코드(글) {
  const 남김 = [];
  let 울타리 = null;
  for (const 줄 of 글.split(/\r?\n/)) {
    const m = /^\s{0,3}(`{3,}|~{3,})/.exec(줄);
    if (울타리) { if (m && m[1][0] === 울타리[0] && m[1].length >= 울타리.length && !줄.slice(m.index + m[0].length).trim()) 울타리 = null; continue; }
    if (m) { 울타리 = m[1]; continue; }
    남김.push(줄);
  }
  return 남김.join('\n');
}
// GB6 — 백틱 속 도구 경로: 「./tools/…」도 잡는다
const 도구경로꼴 = /(?:^|[\s"'(=])(?:\.\/)?(tools\/[^\s`"')]+)/g;

test('GB5 · GB6 — 펜스드 코드 블록 안 머리말은 앵커로 세지 않고, ./tools/ 경로도 도구 경로로 잡는다', () => {
  const 글 = ['# 진짜 머리', '```bash', '# 코드 속 주석', '```', '~~~', '## 물결 속', '~~~', '## 둘째 머리'].join('\n');
  const 머리 = [...정본밖코드(글).matchAll(/^#{1,6}\s+(.+?)\s*#*\s*$/gm)].map(m => 머리말앵커(m[1]));
  assert.deepEqual(머리, ['진짜-머리', '둘째-머리']);
  const 잡힘 = (코드) => [...코드.matchAll(도구경로꼴)].map(m => m[1]);
  assert.deepEqual(잡힘('node ./tools/영상기준.js a'), ['tools/영상기준.js']);
  assert.deepEqual(잡힘('python tools/첫컷검사.py --x'), ['tools/첫컷검사.py']);
  assert.deepEqual(잡힘('node mytools/x.js'), [], '다른 낱말 안의 tools/는 잡지 않는다');
});

test('슬림 절차 — 제작절차.md#앵커 링크가 모두 정본의 <a id> 또는 머리말 앵커로 존재한다', () => {
  const 정본 = fs.readFileSync(path.join(기획장부, '제작절차.md'), 'utf8');
  const 앵커 = new Set();
  for (const m of 정본.matchAll(/<a\s+(?:id|name)="([^"]+)"/g)) 앵커.add(m[1]);
  for (const m of 정본밖코드(정본).matchAll(/^#{1,6}\s+(.+?)\s*#*\s*$/gm)) 앵커.add(머리말앵커(m[1]));
  let 링크수 = 0;
  for (const 이름 of 슬림절차) {
    for (const m of 슬림읽기(이름).matchAll(/제작절차\.md#([^)\s"'`>]+)/g)) {
      링크수++;
      const id = decodeURIComponent(m[1]);
      assert.ok(앵커.has(id), `${이름}: 제작절차.md#${id} 앵커가 정본에 없다`);
    }
  }
  assert.ok(링크수 >= 1, '앵커 링크를 하나도 찾지 못했다(정규식 확인)');
});

test('슬림 절차 — 백틱 명령 속 tools/<경로>가 모두 저장소에 있는 파일이다', () => {
  const 뿌리 = path.join(__dirname, '..');
  let 경로수 = 0;
  for (const 이름 of 슬림절차) {
    for (const 코드 of 슬림읽기(이름).matchAll(/`([^`\n]+)`/g)) {
      for (const m of 코드[1].matchAll(도구경로꼴)) {
        경로수++;
        const 파일 = path.join(뿌리, ...m[1].split('/'));
        assert.ok(fs.existsSync(파일) && fs.statSync(파일).isFile(), `${이름}: \`${m[1]}\`이 저장소에 없다`);
      }
    }
  }
  assert.ok(경로수 >= 10, `도구 경로를 ${경로수}개밖에 못 찾았다(정규식 확인)`);
});
