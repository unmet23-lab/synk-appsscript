'use strict';
// ㉖ LAB 이야기 짜임(tools/lib/LAB이야기관문.js) — 12-03 유호님 「끝의 힘이나 사건 없고 내용이 재미가 점점 없어지고 있거든」.
// S74 「더 먹어」 짜임(8~16칸 · 앵글 섞기 · 3단 쌓임 · 반전 · 끝 새 사건 · 사건 소리)을 12-04부터 만든 LAB 이야기 원본의 기획.md에서 센다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const 관문 = require('../tools/lib/LAB이야기관문.js');

const CLI = path.join(__dirname, '..', 'tools', 'lib', 'LAB이야기관문.js');
const 레벨 = (list) => list.map((f) => `${f.level}:${f.code}`);
const 코드 = (list, level = '고칠 것') => list.filter((f) => f.level === level).map((f) => f.code);

const 기본위 = {
  '무엇으로 이기나': '**이야기 쌓임과 끝 사진 반전 한 장.** 감사 인사 뒤 열어 본 사진 정중앙을 까몽이 포토밤으로 가려 버렸다.',
  '재미가 나는 초와 장면': '0.95초 까몽의 부추김 · 2.8초 굳는 마린 · 9.1초 정수리만 찍힌 첫 사진 · 24.0초 포토밤 사진(핵심)',
  '첫 2초': '0.0초 공원 돗자리 위 몽글과 민트 폰, 머리 글 «3 хэллэг» · 0.95초 까몽이 날아와 귓속말',
};
// S74 꼴의 좋은 칸표 — 10칸 · 크기 셋 · 3연속 없음 · 사건 소리 둘
const 좋은칸 = [
  ['1', '0.00–2.70', '2.70', '넓게 · s1', '공원 돗자리 위 몽글과 폰, 까몽이 날아와 귓속말', '머리 글 · 까몽 「그냥 찍어! 해~」'],
  ['2', '2.70–5.10', '2.40', '가깝게 · s2', '몽글이 으스대며 외침, 마린이 굳음(쌓임 1)', '몽글 ✗ 「사진 찍어!」'],
  ['3', '5.10–9.00', '3.90', '넓게 · s3', '**배우는 말 ①.** 몽글이 깊이 꾸벅, 마린이 폰을 집어 듦', '몽글 ✓ 「사진 좀 찍어 주세요!」 · 두 번(m1 · m1b)'],
  ['4', '9.00–10.90', '1.90', '아주 가깝게 · s4', '폰 화면 — 하늘과 몽글 정수리만(쌓임 2)', '마린 「여기요~!」 · 찰칵'],
  ['5', '10.90–13.20', '2.30', '아주 가깝게 · s4 이어', '까몽이 홱 날아들어 버럭, 마린이 다시 굳음', '까몽 ✗ 「다시!」'],
  ['6', '13.20–17.60', '4.40', '가깝게(s5) → 넓게(s6)', '**배우는 말 ②.** 마린 잔디에 엎드려 촬영(쌓임 3)', '몽글 ✓ 「한 번만 더 찍어 주세요!」'],
  ['7', '17.60–19.60', '2.00', '넓게(당김) · s6 이어', '마린이 구르며 연사', '마린 「좋아요!」 · 찰칵 연사'],
  ['8', '19.60–23.90', '4.30', '가깝게(s7) → 넓게(s8)', '**배우는 말 ③.** 마린이 폰을 돌려주고 퇴장', '몽글 ✓ 「찍어 주셔서 감사해요!」'],
  ['9', '23.90–26.20', '2.30', '아주 가깝게 · s9', '**반전.** 폰 화면 가득 까몽 포토밤', '글 없음 · 까몽 「히히」'],
  ['10', '26.20–31.85', '5.65', '가깝게 · s10', '진땀 흘리는 몽글이 멀어지는 마린 향해 외침', '몽글 「한 번만 더 찍어 주세요…!」 → 끝 줄'],
];
function 기획(위 = 기본위, 칸 = 좋은칸, { 원본 = '', 머리 = ['#', '초', '길이', '크기 · 샷', '새로 일어나는 일', '말 · 글'] } = {}) {
  const 위줄 = Object.entries(위).filter(([, v]) => v !== null).map(([k, v]) => `| ${k} | ${v} |`).join('\n');
  const 표 = [`| ${머리.join(' | ')} |`, `|${머리.map(() => '---').join('|')}|`, ...칸.map((c) => `| ${c.join(' | ')} |`)].join('\n');
  return `기획 · LAB\n\n# 제목\n\n| 칸 | 내용 |\n|---|---|\n${위줄}\n\n## 칸표(편 전체를 영상으로)\n\n${칸.length ? 표 : '아직 없음'}\n${원본 ? `\n## 원본 1:1\n\n${원본}\n` : ''}\n## 되풀이 뿌리\n\n- G03\n`;
}
const 칸바꿈 = (i, k, v) => 좋은칸.map((c, j) => (j === i ? c.map((x, n) => (n === k ? v : x)) : c));

test('좋은 S74 꼴 칸표는 걸림이 없다 — 한 칸 안의 「가깝게 → 넓게」는 시작 · 끝 크기를 따로 세어 3연속으로 잘못 잡지 않는다', () => {
  assert.deepEqual(관문.판정(기획(), {}), []);
  assert.deepEqual(관문.크기들('가깝게(s5) → 넓게(s6)'), ['CU', 'W']);
  assert.deepEqual(관문.크기들('아주 가깝게 · s4'), ['ECU']);
  assert.deepEqual(관문.크기들('아주 가깝게(위에서) → 더 가깝게 · a4'), ['ECU'], '한 칸 안의 같은 크기 거듭 표기는 하나로(GA8)');
  assert.deepEqual(관문.크기들('넓게(당김) · s6 이어'), ['W']);
  assert.deepEqual(관문.크기들('중간(둘) · z8'), ['CU']);
  assert.deepEqual(관문.크기들('s4 이어'), []);
});

test('칸표 없음 · 칸 수(8칸 미만 · 16칸 넘음) · 빈 사건', () => {
  assert.deepEqual(코드(관문.판정(기획(기본위, []), {})), ['lab-story-plan', 'lab-story-event-sfx']);
  const 여섯 = 좋은칸.slice(0, 6);
  assert.ok(코드(관문.판정(기획(기본위, 여섯), {})).includes('lab-story-beat-count'), '칸 여섯은 슬라이드쇼');
  const 열일곱 = Array.from({ length: 17 }, (_, i) => [String(i + 1), `${i * 2}–${i * 2 + 2}`, '2.0', i % 2 ? '가깝게' : '넓게', `몽글이 ${i + 1}번째로 놀란다`, i % 3 ? '「와!」' : '쿵 소리']);
  const f17 = 관문.판정(기획({ ...기본위, '무엇으로 이기나': '끝 새 사건 — 과일 접시' }, 열일곱), {});
  assert.deepEqual(코드(f17), ['lab-story-beat-count']);
  assert.match(f17[0].message, /칸이 17개다/);
  const 빈 = 관문.판정(기획(기본위, 칸바꿈(3, 4, '굳음')), {});
  assert.deepEqual(코드(빈), ['lab-story-empty-event']);
  assert.match(빈[0].message, /4자 미만인 칸: 4/);
  const 열없음 = 관문.판정(기획(기본위, 좋은칸.map((c) => [c[0], c[1], c[2], c[3], c[5]]), { 머리: ['#', '초', '길이', '크기 · 샷', '말 · 글'] }), {});
  assert.ok(코드(열없음).includes('lab-story-empty-event'));
  assert.match(열없음.find((f) => f.code === 'lab-story-empty-event').message, /열이 없다/);
});

test('늘어짐: 표시 없는 이야기 칸 3.5초 넘음은 고칠 것 — 배우는 말 · 표현 · 핵심 · 끝 · 반전(①, 1/3, 두 번, 천천히 꼴 포함) 칸은 뺀다', () => {
  const 느림 = 관문.판정(기획(기본위, 칸바꿈(6, 2, '3.80')), {});
  assert.deepEqual(코드(느림), ['lab-story-slow-cut']);
  assert.match(느림[0].message, /7번 3\.8초/);
  for (const 표시 of ['표현 「좋아요!」', '핵심 장면', '끝 줄', '반전 — 마린', '**2/3** 「좋아요!」', '① 「좋아요!」', '몽글 두 번(m2 · m2b)', '천천히 한 번 더']) {
    assert.deepEqual(관문.판정(기획(기본위, 칸바꿈(6, 2, '3.80').map((c, j) => (j === 6 ? [...c.slice(0, 5), 표시] : c))), {}), [], 표시);
  }
  // 길이 열이 없으면 초 범위에서 센다(「우리 초」 열이 따로 있는 원본 1:1 · 칸표 꼴)
  const 합친꼴 = 좋은칸.map((c) => [c[0], `${c[1]} 원본`, c[1], c[3], c[4], c[5]]);
  assert.deepEqual(관문.판정(기획(기본위, 합친꼴, { 머리: ['칸', '원본 초 · 하는 일', '우리 초', '크기 · 샷', '이 칸에서 새로 일어나는 일', '글 · 소리'] }), {}), []);
  const 합친느림 = 합친꼴.map((c, j) => (j === 6 ? [c[0], c[1], '17.60–22.00', c[3], c[4], c[5]] : c));
  assert.deepEqual(코드(관문.판정(기획(기본위, 합친느림, { 머리: ['칸', '원본 초 · 하는 일', '우리 초', '크기 · 샷', '이 칸에서 새로 일어나는 일', '글 · 소리'] }), {})), ['lab-story-slow-cut']);
});

test('훅: 1번 칸 3.2초 넘음 · 「첫 2초」 빈 칸은 고칠 것', () => {
  const 긴훅 = 관문.판정(기획(기본위, 칸바꿈(0, 2, '3.40')), {});
  assert.deepEqual(코드(긴훅), ['lab-story-slow-hook']);
  assert.match(긴훅[0].message, /1번 칸이 3\.4초다/);
  assert.deepEqual(코드(관문.판정(기획({ ...기본위, '첫 2초': '' }), {})), ['lab-story-slow-hook']);
  assert.deepEqual(코드(관문.판정(기획({ ...기본위, '첫 2초': null }), {})), ['lab-story-slow-hook']);
});

test('앵글: 크기 한 가지뿐이면 2종 미만, 같은 크기 3칸 잇달음은 고칠 것 — 전환 칸의 끝 크기에서 이어 센다', () => {
  const 한가지 = 좋은칸.map((c) => [c[0], c[1], c[2], '가깝게', c[4], c[5]]);
  const f = 관문.판정(기획(기본위, 한가지), {});
  assert.deepEqual(코드(f), ['lab-story-angle-variety', 'lab-story-same-angle-3x']);
  assert.match(f[0].message, /가깝게 한 가지뿐/);
  // 7번(넓게) 뒤 8번이 넓게로 시작하면 6번 끝(넓게)부터 넓게 셋
  const 셋 = 관문.판정(기획(기본위, 칸바꿈(7, 3, '넓게 · s7')), {});
  assert.deepEqual(코드(셋), ['lab-story-same-angle-3x']);
  assert.match(셋[0].message, /넓게\(6 · 7 · 8번\)/);
  // 크기를 안 적은 칸은 잇달음을 끊는다(모르는 크기로 잘못 막지 않는다)
  assert.deepEqual(관문.판정(기획(기본위, 칸바꿈(6, 3, 's6 이어')), {}), []);
});

test('3단 쌓임: 「재미가 나는 초와 장면」 초 표기가 셋 미만이면 고칠 것', () => {
  assert.deepEqual(코드(관문.판정(기획({ ...기본위, '재미가 나는 초와 장면': '0.95초 부추김 · 24초 포토밤' }), {})), ['lab-story-escalation']);
  assert.deepEqual(코드(관문.판정(기획({ ...기본위, '재미가 나는 초와 장면': null }), {})), ['lab-story-escalation']);
  assert.deepEqual(관문.판정(기획({ ...기본위, '재미가 나는 초와 장면': '1초 · 2.5초 · 10 초 반전' }), {}), []);
});

test('끝의 힘: 요약 · 정리 · 복습 · 설명 카드 · 배운 말 나열로 닫으면 고칠 것, 반전 · 끝 새 사건 근거가 어디에도 없어도 고칠 것', () => {
  const 짧은끝 = 칸바꿈(9, 2, '2.50'); // 마지막 칸 길이를 줄여 늘어짐과 섞이지 않게
  for (const 끝 of ['오늘 배운 말 요약 카드', '복습 — 세 마디 다시', '설명 카드로 마무리', '표현 정리 화면', 'Later… 끝 카드', '「사진 좀 찍어 주세요」 · 「한 번만 더」 · 「감사해요」']) {
    const f = 관문.판정(기획(기본위, 짧은끝.map((c, j) => (j === 9 ? [...c.slice(0, 5), 끝] : c))), {});
    assert.deepEqual(코드(f), ['lab-story-ending-punch'], 끝);
    assert.match(f[0].message, /요약 · 정리 · 복습 · 설명 카드로 닫는다/);
  }
  // 반전 근거가 하나도 없는 편 — 마지막 두 칸 · 무엇으로 이기나 · 끝 새 사건 · 원본 1:1 모두 밋밋
  const 밋밋위 = { ...기본위, '무엇으로 이기나': '세 마디를 차례로 배운다' };
  const 밋밋칸 = 좋은칸.map((c, j) => (j === 8 ? [c[0], c[1], c[2], c[3], '마린이 사진을 보여 준다', '「잘 나왔어요」'] : c));
  const f = 관문.판정(기획(밋밋위, 밋밋칸), {});
  assert.deepEqual(코드(f), ['lab-story-ending-punch']);
  assert.match(f[0].message, /반전이나 끝 새 사건이 없다/);
  // 「끝 새 사건」 칸 · 원본 1:1(첫 열 꼬리표가 아닌 글) · 무엇으로 이기나의 사건 서술이면 받는다
  assert.deepEqual(관문.판정(기획({ ...밋밋위, '끝 새 사건': '어머니가 과일 접시를 내민다' }, 밋밋칸), {}), []);
  assert.deepEqual(관문.판정(기획(밋밋위, 밋밋칸, { 원본: '| 칸 | 원본 | 우리 |\n|---|---|---|\n| 끝 새 사건 | 15.0 | 9 — 까몽이 갑자기 끼어든다 |' }), {}), []);
  assert.deepEqual(코드(관문.판정(기획(밋밋위, 밋밋칸, { 원본: '| 칸 | 원본 | 우리 |\n|---|---|---|\n| 끝 새 사건 | 15.0 | 9 — 사진 확인 |' }), {})), ['lab-story-ending-punch'], '첫 열 꼬리표 「끝 새 사건」만으로는 근거가 아니다');
});

test('사건 소리: 0곳이면 고칠 것, 1곳이면 확인할 것, 2곳 넘으면 통과 — 낱말 속 글자(부탁 · 카톡 · 목소리 · 첫 훅)는 세지 않는다', () => {
  const 소리없앰 = (칸) => 칸.map((c) => [c[0], c[1], c[2], c[3], c[4].replace('구르며 연사', '구르며 사진을 찍는다'), c[5].replace(/ · 찰칵( 연사)?/, '')]);
  const 없음 = 소리없앰(좋은칸);
  assert.deepEqual(레벨(관문.판정(기획(기본위, 없음), {})), ['고칠 것:lab-story-event-sfx']);
  const 하나 = 없음.map((c, j) => (j === 6 ? [...c.slice(0, 5), '마린 「좋아요!」 · 찰칵 연사'] : c));
  assert.deepEqual(레벨(관문.판정(기획(기본위, 하나), {})), ['확인할 것:lab-story-event-sfx']);
  assert.deepEqual(관문.판정(기획({ ...기본위, '사건 소리': '4번 찰칵 · 9번 띵' }, 없음), {}), [], '「사건 소리」 칸의 두 곳');
  assert.deepEqual(레벨(관문.판정(기획({ ...기본위, '사건 소리': '없음' }, 없음), {})), ['고칠 것:lab-story-event-sfx']);
  const 헷갈림 = 없음.map((c, j) => (j < 4 ? [...c.slice(0, 5), ['사진 부탁', '카톡 확인', '목소리 두 번', '첫 훅'][j]] : c));
  assert.deepEqual(레벨(관문.판정(기획(기본위, 헷갈림), {})), ['고칠 것:lab-story-event-sfx']);
  const 여럿 = 없음.map((c, j) => (j < 4 ? [...c.slice(0, 5), ['쿵!', '문이 쾅', '알람 소리', '톡 톡'][j]] : c));
  assert.deepEqual(관문.판정(기획(기본위, 여럿), {}), []);
});

test('「이야기판단」 — 코드나 전체에 5자 이상 까닭이 있으면 고칠 것이 확인할 것으로 내려간다(짧은 까닭은 받지 않는다)', () => {
  const 글 = 기획({ ...기본위, '첫 2초': '' }, 칸바꿈(0, 2, '3.40'));
  assert.deepEqual(레벨(관문.판정(글, {})), ['고칠 것:lab-story-slow-hook', '고칠 것:lab-story-slow-hook']);
  const 내림 = 관문.판정(글, { 이야기판단: { 'lab-story-slow-hook': '원본 첫 컷이 3.4초인 오마주라 그대로 둔다' } });
  assert.deepEqual(레벨(내림), ['확인할 것:lab-story-slow-hook', '확인할 것:lab-story-slow-hook']);
  assert.match(내림[0].message, /「이야기판단」: 원본 첫 컷이/);
  assert.deepEqual(레벨(관문.판정(글, { 이야기판단: { 전체: '유호님이 고르신 실험 편이다' } })), ['확인할 것:lab-story-slow-hook', '확인할 것:lab-story-slow-hook']);
  assert.deepEqual(레벨(관문.판정(글, { 이야기판단: { 'lab-story-slow-hook': '그냥' } })), ['고칠 것:lab-story-slow-hook', '고칠 것:lab-story-slow-hook']);
  assert.match(관문.판정(글, {})[0].message, /「이야기판단」 \{"lab-story-slow-hook": "까닭\(5자 이상\)"\}/);
});

test('대상: 12-04부터 만든 LAB 이야기 원본만 — 12-03 이하 · 노래 · 퀴즈 · 다른 브랜드는 보지 않고, --강제는 날짜만 넘는다', (t) => {
  const 뿌리 = fs.mkdtempSync(path.join(os.tmpdir(), '이야기관문-'));
  t.after(() => fs.rmSync(뿌리, { recursive: true, force: true }));
  const 편 = (name, prep, 글 = 기획(기본위, 좋은칸.slice(0, 5))) => {
    const dir = path.join(뿌리, name);
    fs.mkdirSync(path.join(dir, '게시'), { recursive: true });
    if (글 !== null) fs.writeFileSync(path.join(dir, '기획.md'), 글);
    fs.writeFileSync(path.join(dir, '게시', '준비.json'), JSON.stringify(prep));
    return { dir, name, prep };
  };
  const 새 = 편('LAB_새이야기_mn_20261204', { 브랜드: 'LAB', 돌림: { 형식: '이야기' } });
  assert.deepEqual(코드(관문.storyFindings(새)), ['lab-story-beat-count']);
  assert.deepEqual(관문.storyFindings(편('LAB_옛이야기_mn_20261203', { 브랜드: 'LAB' })), [], '12-03 이하 원본은 보지 않는다');
  assert.deepEqual(관문.storyFindings(편('LAB_노래_새노래_20261205', { 브랜드: 'LAB', 돌림: { 형식: '노래' } })), []);
  assert.deepEqual(관문.storyFindings(편('LAB_새퀴즈_mn_20261205', { 브랜드: 'LAB', 돌림: { 형식: '퀴즈' } })), []);
  assert.deepEqual(관문.storyFindings(편('LAB_퀴즈_ㄱ셋_mn_20261205', { 브랜드: 'LAB' })), []);
  assert.deepEqual(관문.storyFindings(편('synkbrief_새편_20261205', { 브랜드: 'synkbrief' })), []);
  assert.deepEqual(코드(관문.storyFindings(편('LAB_옛강제_mn_20261130', { 브랜드: 'LAB' }), { 강제: true })), ['lab-story-beat-count']);
  const 기획없음 = 편('LAB_기획없음_mn_20261206', { 브랜드: 'LAB' }, null);
  assert.deepEqual(레벨(관문.storyFindings(기획없음)), ['고칠 것:lab-story-plan']);
  assert.deepEqual(레벨(관문.storyFindings({ ...기획없음, prep: { 브랜드: 'LAB', 이야기판단: { 'lab-story-plan': '기획은 장부 줄에 있다' } } })), ['확인할 것:lab-story-plan']);
  // 단독 실행 — 고칠 것이면 끝 코드 1, 관문 밖이면 0, 사용법 오류 2
  const 실행 = (...args) => spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8' });
  const r = 실행(새.dir);
  assert.equal(r.status, 1);
  assert.match(r.stdout, /lab-story-beat-count/);
  const 밖 = 실행(path.join(뿌리, 'LAB_옛이야기_mn_20261203'));
  assert.equal(밖.status, 0);
  assert.match(밖.stdout, /이야기 관문 밖/);
  const 강제 = 실행(path.join(뿌리, 'LAB_옛이야기_mn_20261203'), '--강제', '--json');
  assert.equal(강제.status, 1);
  assert.equal(JSON.parse(강제.stdout).대상, true);
  assert.equal(실행().status, 2);
  // 준비.json이 없어도(그림 굽기 전 기획 단계) 폴더 이름으로 LAB을 알아본다
  const 기획단계 = path.join(뿌리, 'LAB_기획단계_mn_20261207');
  fs.mkdirSync(기획단계);
  fs.writeFileSync(path.join(기획단계, '기획.md'), 기획());
  const 기획단계결과 = 실행(기획단계);
  assert.equal(기획단계결과.status, 0);
  assert.match(기획단계결과.stdout, /이야기 관문 통과/);
});

test('실제 본보기 「사진 좀 찍어 주세요」(LAB_사진부탁_mn_20261202)를 --강제로 보면 고칠 것 0 · 사건 소리 확인할 것 하나뿐', (t) => {
  const dir = path.join(__dirname, '..', 'docs', '마케팅', 'LAB_사진부탁_mn_20261202');
  if (!fs.existsSync(path.join(dir, '기획.md'))) { t.skip('본보기 기획.md가 없는 사본'); return; }
  const prep = JSON.parse(fs.readFileSync(path.join(dir, '게시', '준비.json'), 'utf8'));
  const b = { dir, name: path.basename(dir), prep };
  assert.deepEqual(관문.storyFindings(b), [], '12-02 편이라 날짜로는 관문 밖');
  assert.deepEqual(레벨(관문.storyFindings(b, { 강제: true })), ['확인할 것:lab-story-event-sfx']);
});

// ── 12-03 교차 검수(lab-quality4) GA5 ~ GA12 · CA2 ~ CA6 ──
const 좋은위끝 = { ...기본위, '사건 소리': '4번 찰칵 · 9번 띵' };

test('GA5: 셀 안의 이스케이프한 파이프(\\|)는 열을 가르지 않고 | 로 되돌린다', () => {
  const 칸 = 좋은칸.map((c, j) => (j === 1 ? [c[0], c[1], c[2], c[3], '몽글이 A\\|B 팻말을 들고 으스대며 외친다', c[5]] : c));
  const 읽음 = 관문.기획읽기(기획(기본위, 칸));
  assert.equal(읽음.칸표.칸.length, 10);
  assert.equal(읽음.칸표.칸[1].일, '몽글이 A|B 팻말을 들고 으스대며 외친다');
  assert.equal(읽음.칸표.칸[1].말, '몽글 ✗ 「사진 찍어!」', '뒤 열이 한 칸 밀리지 않는다');
  assert.deepEqual(관문.판정(기획(기본위, 칸), {}), []);
});

test('CA6: 「앵글」 머리(글 포함)는 크기 열이고 말 열로 오인하지 않는다', () => {
  const 머리 = ['#', '초', '길이', '앵글', '새로 일어나는 일', '대사'];
  const 읽음 = 관문.기획읽기(기획(기본위, 좋은칸, { 머리 }));
  assert.equal(읽음.칸표.열.크기, 3);
  assert.equal(읽음.칸표.열.말, 5);
  assert.equal(읽음.칸표.칸[1].말, '몽글 ✗ 「사진 찍어!」');
  assert.deepEqual(관문.판정(기획(기본위, 좋은칸, { 머리 }), {}), []);
});

test('GA6 · CA2: mm:ss 범위 · 초 범위 · 길이와 범위의 큰 쪽 · 시작 초만 적은 표 · 길이를 못 읽으면 lab-story-timing-missing', () => {
  const 첫칸 = (c) => 관문.기획읽기(기획(기본위, 좋은칸.map((x, j) => (j === 0 ? c : x)), { 머리: ['#', '초', '길이', '크기 · 샷', '새로 일어나는 일', '말 · 글'] })).칸표.칸[0].길이;
  assert.equal(첫칸(['1', '0:03–0:09', '', '넓게', '공원 돗자리 위 몽글과 폰', '머리 글']), 6);
  assert.equal(첫칸(['1', '01:02.5–01:05.0', '', '넓게', '공원 돗자리 위 몽글과 폰', '머리 글']), 2.5);
  assert.equal(첫칸(['1', '0.00–2.70', '', '넓게', '공원 돗자리 위 몽글과 폰', '머리 글']), 2.7);
  assert.equal(첫칸(['1', '0–5', '2초', '넓게', '공원 돗자리 위 몽글과 폰', '머리 글']), 5, '낡은 길이 2초가 실제 0–5초를 가리지 않는다');
  // 낡은 길이 열 → 큰 쪽으로 늘어짐을 잡는다
  const 낡음 = 칸바꿈(6, 1, '17.60–22.00').map((c, j) => (j === 6 ? [c[0], c[1], '2.00', ...c.slice(3)] : c));
  assert.deepEqual(코드(관문.판정(기획(기본위, 낡음), {})), ['lab-story-slow-cut']);
  // 시작 초만 적은 표(길이 열 없음) — 다음 칸 시작과의 차
  const 시작만 = 좋은칸.map((c) => [c[0], c[1].split('–')[0], c[3], c[4], c[5]]);
  const 머리 = ['#', '초', '크기 · 샷', '새로 일어나는 일', '말 · 글'];
  const 읽음 = 관문.기획읽기(기획(기본위, 시작만, { 머리 }));
  assert.equal(읽음.칸표.칸[0].길이, 2.7);
  assert.equal(읽음.칸표.칸[5].길이, 4.4);
  assert.deepEqual(관문.판정(기획(기본위, 시작만, { 머리 }), {}), []);
  const 시작느림 = 시작만.map((c, j) => (j === 0 ? [c[0], '0.0', ...c.slice(2)] : j === 1 ? [c[0], '4.0', ...c.slice(2)] : c));
  assert.deepEqual(코드(관문.판정(기획(기본위, 시작느림, { 머리 }), {})), ['lab-story-slow-hook']);
  // 길이를 하나도 못 읽음 · 1번 칸을 못 읽음 → 고칠 것
  const 없음 = 좋은칸.map((c) => [c[0], '', c[3], c[4], c[5]]);
  const f = 관문.판정(기획(기본위, 없음, { 머리 }), {});
  assert.deepEqual(코드(f), ['lab-story-timing-missing']);
  assert.match(f[0].message, /모든 칸/);
  const 첫없음 = 좋은칸.map((c, j) => (j === 0 ? [c[0], '?', '', ...c.slice(3)] : c));
  const g = 관문.판정(기획(기본위, 첫없음), {});
  assert.deepEqual(코드(g), ['lab-story-timing-missing']);
  assert.match(g[0].message, /1번 칸/);
});

test('GA7 · CA3: 일상 낱말 속 끝 · 표현 · 핵심 · 반전은 늘어짐을 면제하지 않는다 — 마지막 칸 · 표식 꼴은 면제', () => {
  const 느린칸 = (일, 말) => 칸바꿈(6, 2, '3.80').map((c, j) => (j === 6 ? [c[0], c[1], c[2], c[3], 일, 말] : c));
  for (const [일, 말] of [['마린이 복도 끝으로 굴러간다', '「좋아요!」'], ['마린이 끝까지 연사한다', '「좋아요!」'], ['손끝으로 셔터를 누른다', '「좋아요!」'],
    ['연사가 끝나자 마린이 일어난다', '「좋아요!」'], ['마린이 기쁨을 표현했다', '「좋아요!」'], ['핵심은 마린의 자세다', '「좋아요!」'], ['반전없이 마린이 연사한다', '「좋아요!」']]) {
    assert.deepEqual(코드(관문.판정(기획(기본위, 느린칸(일, 말)), {})), ['lab-story-slow-cut'], 일);
  }
  for (const [일, 말] of [['마린이 구르며 연사', '끝 줄'], ['마린이 구르며 연사', '끝 새 사건'], ['마린이 구르며 연사', '마지막 칸'], ['배우는 표현 둘째', '「좋아요!」'],
    ['핵심 장면 — 연사', '「좋아요!」'], ['**반전.** 마린이 연사', '「좋아요!」'], ['마린이 구르며 연사', '표현 「좋아요!」']]) {
    assert.deepEqual(코드(관문.판정(기획(기본위, 느린칸(일, 말)), {})), [], `${일} / ${말}`);
  }
  // 마지막 칸은 표식이 없어도 끝 칸이라 면제(좋은칸 10번 5.65초)
  const 끝칸 = 좋은칸.map((c, j) => (j === 9 ? [c[0], c[1], c[2], c[3], '진땀 흘리는 몽글이 외친다', '「한 번만 더 찍어 주세요…!」'] : c));
  assert.deepEqual(관문.판정(기획(기본위, 끝칸), {}), []);
});

test('GA8: 한 칸 안 같은 크기 거듭 표기(넓게 → 와이드)는 하나로 — 두 칸이 3연속으로 오탐되지 않는다', () => {
  assert.deepEqual(관문.크기들('넓게 → 와이드(옆으로 팬)'), ['W']);
  assert.deepEqual(관문.크기들('가깝게 → 넓게'), ['CU', 'W']);
  // 6번 가깝게 · 7번 넓게 → 와이드 · 8번 가깝게 — 넓게는 한 번뿐
  const 칸 = 칸바꿈(6, 3, '넓게 → 와이드(옆으로 팬)').map((c, j) => (j === 5 ? [c[0], c[1], c[2], '가깝게 · s5', c[4], c[5]] : j === 7 ? [c[0], c[1], c[2], '가깝게 · s7', c[4], c[5]] : c));
  assert.deepEqual(관문.판정(기획(기본위, 칸), {}), []);
});

test('GA9: 「2초~4초에 한 번 웃고 2초 동안 유지」는 장면 하나로 센다 — 범위 끝 · 지속 시간은 장면 시작이 아니다', () => {
  assert.deepEqual(코드(관문.판정(기획({ ...기본위, '재미가 나는 초와 장면': '2초~4초에 한 번 웃고 2초 동안 유지' }), {})), ['lab-story-escalation']);
  assert.deepEqual(코드(관문.판정(기획({ ...기본위, '재미가 나는 초와 장면': '1초–3초 웃음 · 5초 정도 정적 · 9초' }), {})), ['lab-story-escalation']);
  assert.deepEqual(관문.판정(기획({ ...기본위, '재미가 나는 초와 장면': '2초~4초 웃음 · 9초 쌓임; 20초 반전' }), {}), []);
  const f = 관문.판정(기획({ ...기본위, '재미가 나는 초와 장면': '2초~4초에 한 번 웃고 2초 동안 유지' }), {});
  assert.match(f[0].message, /초 표기가 1곳이다/);
});

test('GA10: 일상 행동 「책상 정리 중 컵을 떨어뜨린다」는 요약 카드로 닫는 끝이 아니다', () => {
  const 짧은끝 = 칸바꿈(9, 2, '2.50');
  const 끝 = 짧은끝.map((c, j) => (j === 9 ? [c[0], c[1], c[2], c[3], '책상 정리 중 컵을 떨어뜨린다', '「아이고!」'] : c));
  assert.deepEqual(관문.판정(기획(기본위, 끝), {}), []);
  for (const 요약 of ['정리 카드', '핵심 정리', '오늘 배운 정리', '한 줄 정리', '내용 정리']) {
    const f = 관문.판정(기획(기본위, 짧은끝.map((c, j) => (j === 9 ? [...c.slice(0, 5), 요약] : c))), {});
    assert.deepEqual(코드(f), ['lab-story-ending-punch'], 요약);
  }
});

test('GA11 · CA5: 「끝 새 사건」의 없음 · 아직 · 미정 · 유지 · 그대로는 근거가 아니고, 「원본 1:1」은 우리 열만 본다', () => {
  const 밋밋위 = { ...기본위, '무엇으로 이기나': '세 마디를 차례로 배운다' };
  const 밋밋칸 = 좋은칸.map((c, j) => (j === 8 ? [c[0], c[1], c[2], c[3], '마린이 사진을 보여 준다', '「잘 나왔어요」'] : c));
  for (const 답 of ['없음', '없다', '해당 없음', '아직 못 정함', '미정입니다', '유지', '그대로 둔다', '없음 — 다음 편에서']) {
    assert.deepEqual(코드(관문.판정(기획({ ...밋밋위, '끝 새 사건': 답 }, 밋밋칸), {})), ['lab-story-ending-punch'], 답);
  }
  // 원본 쪽 열 · 표 밖 본문에 「반전」 · 「과일」이 있어도 우리 열이 밋밋하면 고칠 것
  const 원본 = '원본은 끝에 과일 접시 반전이 있다.\n\n| 칸 | 원본 | 우리 칸 |\n|---|---|---|\n| 끝 | 15.0 과일 접시 반전 | 9 — 사진 확인 |';
  assert.deepEqual(코드(관문.판정(기획(밋밋위, 밋밋칸, { 원본 }), {})), ['lab-story-ending-punch']);
  // 우리 열에 사건이 있으면 받는다
  const 원본2 = '| 칸 | 원본 | 우리 칸 |\n|---|---|---|\n| 끝 | 15.0 과일 접시 | 9 — 까몽이 갑자기 끼어든다 |';
  assert.deepEqual(관문.판정(기획(밋밋위, 밋밋칸, { 원본: 원본2 }), {}), []);
});

test('GA12 · CA4: 「사건 소리」는 효과음 표식이 있는 항목만 센다 — 쿵 · 톡 둘, 찰칵 · 셔터가 터진다 하나, 대사만 · 미정 · 없음은 0', () => {
  const 소리없앰 = (칸) => 칸.map((c) => [c[0], c[1], c[2], c[3], c[4].replace('구르며 연사', '구르며 사진을 찍는다'), c[5].replace(/ · 찰칵( 연사)?/, '')]);
  const 없음 = 소리없앰(좋은칸);
  const 판 = (소리) => 레벨(관문.판정(기획({ ...기본위, '사건 소리': 소리 }, 없음), {}));
  assert.deepEqual(판('쿵 · 톡'), []);
  assert.deepEqual(판('찰칵 · 셔터가 터진다'), ['확인할 것:lab-story-event-sfx']);
  assert.deepEqual(판('대사만 · 배경음악만'), ['고칠 것:lab-story-event-sfx']);
  assert.deepEqual(판('아직 못 정함, 나중에 정함'), ['고칠 것:lab-story-event-sfx']);
  assert.deepEqual(판('없음 — 조용한 편'), ['고칠 것:lab-story-event-sfx']);
  assert.deepEqual(판('BGM만 · 미정'), ['고칠 것:lab-story-event-sfx']);
  // 칸표의 효과음 열도 같은 규칙
  const 머리 = ['#', '초', '길이', '크기 · 샷', '새로 일어나는 일', '말 · 글', '사건 소리'];
  const 열칸 = 없음.map((c, j) => [...c, j === 2 ? '대사만' : j === 4 ? '나중에' : '']);
  assert.deepEqual(레벨(관문.판정(기획(기본위, 열칸, { 머리 }), {})), ['고칠 것:lab-story-event-sfx']);
  const 열칸2 = 없음.map((c, j) => [...c, j === 2 ? '쿵' : j === 4 ? '톡' : '']);
  assert.deepEqual(관문.판정(기획(좋은위끝, 열칸2, { 머리 }), {}), []);
});

// ── 12-04 r2 교차 검수 GA5 ~ GA12 · CA2 ~ CA6 · GPT · Claude 신규 ──
test('r2 GA5: 칸들()은 글자 단위로 읽는다 — \\\\는 글자 \\, \\|는 글자 |, 그 뒤 이스케이프 안 된 |는 열 가름', () => {
  assert.deepEqual(관문.칸들('| 2 | 2–4 | 2초 | 넓게\\\\| 표정이 굳는다 |'), ['2', '2–4', '2초', '넓게\\', '표정이 굳는다']);
  // 「넓게\\| |」 — \\ 뒤 |가 4열을 닫고, 이어진 「 |」는 빈 5열을 닫는다(옛 정규식은 4열 · 5열을 한 칸으로 붙였다)
  assert.deepEqual(관문.칸들('| 2 | 2–4 | 2초 | 넓게\\\\| | 표정이 굳는다 |'), ['2', '2–4', '2초', '넓게\\', '', '표정이 굳는다']);
  assert.deepEqual(관문.칸들('| A\\|B | C\\\\\\|D | E |'), ['A|B', 'C\\|D', 'E']);
  assert.deepEqual(관문.칸들('| a | |'), ['a', '']);
  assert.equal(관문.칸들('|---|:--:|'), 'sep');
  const 머리 = ['#', '초', '길이', '크기 · 샷', '새로 일어나는 일', '말 · 글'];
  const 칸 = 좋은칸.map((c, j) => (j === 1 ? [c[0], c[1], c[2], '넓게\\\\', '표정이 굳는다', c[5]] : c));
  const 읽음 = 관문.기획읽기(기획(기본위, 칸, { 머리 }));
  assert.equal(읽음.칸표.칸[1].크기글, '넓게\\');
  assert.equal(읽음.칸표.칸[1].일, '표정이 굳는다');
  assert.equal(읽음.칸표.칸[1].말, '몽글 ✗ 「사진 찍어!」');
});

test('r2 GPT 신규 P1 · CA6: 원본 「일어나는 일」 열이 앞에 있어도 우리 열을 고르고, 크기 열이 따로 있을 때 「앵글」을 말 열로 읽지 않는다', () => {
  const 머리 = ['#', '초', '길이', '원본 새로 일어나는 일', '우리 새로 일어나는 일', '크기', '앵글', '말 · 글'];
  const 칸 = 좋은칸.map((c) => [c[0], c[1], c[2], '원본 사건', c[4], c[3], '눈높이', c[5]]);
  const 읽음 = 관문.기획읽기(기획(기본위, 칸, { 머리 }));
  assert.equal(읽음.칸표.열.일, 4);
  assert.equal(읽음.칸표.열.크기, 5);
  assert.equal(읽음.칸표.열.말, 7);
  assert.equal(읽음.칸표.칸[1].일, '몽글이 으스대며 외침, 마린이 굳음(쌓임 1)');
  assert.deepEqual(관문.판정(기획(기본위, 칸, { 머리 }), {}), []);
});

test('r2 GA6 · CA2: 시작 초 차가 낡은 「길이」보다 크면 큰 쪽 · 가운데 칸 하나라도 길이를 못 읽으면 timing-missing', () => {
  // 길이 열에 낡은 2초가 남은 0.0 · 5.0 표 — 1번 칸은 5초라 훅에 걸린다
  const 머리 = ['#', '초', '길이', '크기 · 샷', '새로 일어나는 일', '말 · 글'];
  const 시작 = [0, 5, 7.4, 11.3, 13.2, 15.5, 19.9, 21.9, 26.2, 28.5];
  const 낡음 = 좋은칸.map((c, j) => [c[0], String(시작[j].toFixed(1)), '2초', ...c.slice(3)]);
  const 읽음 = 관문.기획읽기(기획(기본위, 낡음, { 머리 }));
  assert.equal(읽음.칸표.칸[0].길이, 5);
  assert.equal(읽음.칸표.칸[9].길이, 2, '마지막 칸은 길이 열 그대로');
  assert.ok(코드(관문.판정(기획(기본위, 낡음, { 머리 }), {})).includes('lab-story-slow-hook'));
  // 가운데 칸(4번)의 길이를 못 읽음 — 빈 칸 · 「길게」 모두
  for (const [초, 길이] of [['?', ''], ['', '길게']]) {
    const 칸 = 좋은칸.map((c, j) => (j === 3 ? [c[0], 초, 길이, ...c.slice(3)] : c));
    const f = 관문.판정(기획(기본위, 칸), {});
    assert.deepEqual(코드(f), ['lab-story-timing-missing'], `${초}/${길이}`);
    assert.match(f[0].message, /4번 칸/);
  }
  // 마지막 칸이라도 길이 열이 있는 표에서 비면 잡는다(시작 초만 적은 표의 마지막 칸만 예외)
  const 끝빔 = 좋은칸.map((c, j) => (j === 9 ? [c[0], '', '', ...c.slice(3)] : c));
  assert.match(관문.판정(기획(기본위, 끝빔), {}).find((f) => f.code === 'lab-story-timing-missing').message, /10번 칸/);
});

test('r2 GA7 · CA3 · Claude 신규 P2: 일상 서술은 늘어짐을 면제하지 않고, 실제 표식만 면제한다 — 안내문도 표식 이름과 같다', () => {
  const 느린칸 = (일, 말) => 칸바꿈(6, 2, '3.80').map((c, j) => (j === 6 ? [c[0], c[1], c[2], c[3], 일, 말] : c));
  for (const [일, 말] of [['몽글이 책의 끝줄을 손가락으로 짚는다', '「좋아요!」'], ['마린이 연사한다', '놀란 감정을 크게 표현.'], ['천천히 걷는다', '「좋아요!」'], ['마린이 끝 장면을 떠올리며 웃는다', '「좋아요!」']]) {
    const f = 관문.판정(기획(기본위, 느린칸(일, 말)), {});
    assert.deepEqual(코드(f), ['lab-story-slow-cut'], `${일} / ${말}`);
    assert.match(f[0].message, /배우는 말 · 배우는 표현 · 천천히 반복\/한 번 더 · 두 번\( · ①~⑩ · 1\/3 · \*\*반전\*\*/);
  }
  for (const [일, 말] of [['**핵심** 마린이 연사', '「좋아요!」'], ['**끝** 마린이 연사', '「좋아요!」'], ['**표현** 연사', '「좋아요!」'], ['마린이 연사', '천천히 반복 「좋아요」'],
    ['마린이 연사 · 끝 반응', '「좋아요!」'], ['마린이 연사', '끝 카드'], ['반전. 마린이 연사', '「좋아요!」'], ['마린이 연사', '핵심 문장 「좋아요」'], ['마린이 연사', '배우는 말 「좋아요」']]) {
    assert.deepEqual(코드(관문.판정(기획(기본위, 느린칸(일, 말)), {})), [], `${일} / ${말}`);
  }
});

test('r2 GA9 · Claude P3: 끝 시각(4초까지 · ~6초)과 지속 시간은 빼고, 「12초 정도에」 · 「7초쯤」 · 「12초 무렵」 같은 시점은 센다', () => {
  const f = 관문.판정(기획({ ...기본위, '재미가 나는 초와 장면': '2초부터 4초까지 웃고 6초까지 그 표정을 유지한다' }), {});
  assert.deepEqual(코드(f), ['lab-story-escalation']);
  assert.match(f[0].message, /초 표기가 1곳이다/);
  assert.deepEqual(코드(관문.판정(기획({ ...기본위, '재미가 나는 초와 장면': '2초 웃음 ~ 6초 · 3초짜리 정적 · 4초간 멈춤' }), {})), ['lab-story-escalation']);
  assert.deepEqual(관문.판정(기획({ ...기본위, '재미가 나는 초와 장면': '3초 웃음 · 7초쯤 쌓임 · 12초 정도에 반전' }), {}), []);
  assert.deepEqual(관문.판정(기획({ ...기본위, '재미가 나는 초와 장면': '3초 웃음 · 7초 이상에 쌓임 · 12초 무렵 반전' }), {}), []);
});

test('r2 GA10: 「몽글이 복습하다가 컵을 떨어뜨린다」는 사건이라 요약 끝이 아니다 — 복습 카드 · 오늘 복습은 요약 끝', () => {
  const 짧은끝 = 칸바꿈(9, 2, '2.50');
  const 끝 = 짧은끝.map((c, j) => (j === 9 ? [c[0], c[1], c[2], c[3], '몽글이 복습하다가 컵을 떨어뜨린다', '「아이고!」'] : c));
  assert.deepEqual(관문.판정(기획(기본위, 끝), {}), []);
  for (const 요약 of ['복습 카드', '오늘 복습', '배운 말 복습', '복습 화면으로 닫음']) {
    assert.deepEqual(코드(관문.판정(기획(기본위, 짧은끝.map((c, j) => (j === 9 ? [...c.slice(0, 5), 요약] : c))), {})), ['lab-story-ending-punch'], 요약);
  }
});

test('r2 GA11 · CA5: 「끝 새 사건」의 부정 답 확장 · 「원본 1:1」은 끝 · 반전 행의 우리 열만 본다', () => {
  const 밋밋위 = { ...기본위, '무엇으로 이기나': '세 마디를 차례로 배운다' };
  const 밋밋칸 = 좋은칸.map((c, j) => (j === 8 ? [c[0], c[1], c[2], c[3], '마린이 사진을 보여 준다', '「잘 나왔어요」'] : c));
  for (const 답 of ['새 사건 없음', '따로 없음', '특별히 없음', '별도 없음', '반전 없음', '없어요', '없습니다', '끝 사건은 없어요', '기존 장면 유지', '그대로 유지', '그대로 끝', '그대로 마무리']) {
    assert.deepEqual(코드(관문.판정(기획({ ...밋밋위, '끝 새 사건': 답 }, 밋밋칸), {})), ['lab-story-ending-punch'], 답);
  }
  // 초반 행동 행의 「과일을 든다」는 끝 근거가 아니다
  const 원본 = '| 칸 | 원본 | 우리 |\n|---|---|---|\n| 초반 | 1.0 과일 | 몽글이 과일을 든다 |\n| 끝 | 15.0 | 사진 확인 |';
  assert.deepEqual(코드(관문.판정(기획(밋밋위, 밋밋칸, { 원본 }), {})), ['lab-story-ending-punch']);
  const 원본반전 = '| 칸 | 원본 | 우리 |\n|---|---|---|\n| 초반 | 1.0 | 사진 확인 |\n| 반전 | 15.0 | 까몽이 갑자기 끼어든다 |';
  assert.deepEqual(관문.판정(기획(밋밋위, 밋밋칸, { 원본: 원본반전 }), {}), []);
});

test('r2 GA12 · CA4: 짧은 효과음도 한글 경계에서만 세고, 같은 계열 동의어(찰칵 · 셔터)는 시각 · 번호가 다르지 않으면 한 곳이다', () => {
  const 소리없앰 = (칸) => 칸.map((c) => [c[0], c[1], c[2], c[3], c[4].replace('구르며 연사', '구르며 사진을 찍는다'), c[5].replace(/ · 찰칵( 연사)?/, '')]);
  const 없음 = 소리없앰(좋은칸);
  const 판 = (소리) => 레벨(관문.판정(기획({ ...기본위, '사건 소리': 소리 }, 없음), {}));
  assert.deepEqual(판('부탁한다 · 카톡 · 식탁 · 종이 · 빵집'), ['고칠 것:lab-story-event-sfx']);
  assert.deepEqual(판('레벨 업 · 종일'), ['고칠 것:lab-story-event-sfx']);
  assert.deepEqual(판('찰칵 · 셔터 소리'), ['확인할 것:lab-story-event-sfx']);
  assert.deepEqual(판('딩동 · 초인종 · 벨'), ['확인할 것:lab-story-event-sfx']);
  assert.deepEqual(판('쿵 · 쾅 · 꽈당'), ['확인할 것:lab-story-event-sfx']);
  assert.deepEqual(판('톡 · 노크 · 똑똑'), ['확인할 것:lab-story-event-sfx']);
  assert.deepEqual(판('3초 찰칵 · 9초 연사'), [], '시각이 다르면 두 곳');
  assert.deepEqual(판('3초 찰칵 · 연사'), ['확인할 것:lab-story-event-sfx'], '시각 없는 동의어는 시각 붙은 항목과 한 곳');
  assert.deepEqual(판('2번 쿵 · 7번 쾅'), [], '컷 번호가 다르면 두 곳');
  assert.deepEqual(판('찰칵 · 쿵'), [], '다른 계열은 두 곳');
  assert.deepEqual(판('종 · 빵'), [], '홀로 선 한 글자 소리는 센다');
});

// ── 12-04 r3 교차 검수(GPT 6.2 · Claude Fable 5.2) ──
test('r3 Claude P1 #2: 3단 쌓임 — 줄표 뒤의 초(「첫 거절 — 3초」)는 장면 시각이라 지우지 않는다', () => {
  for (const 글 of ['첫 거절 — 3초 · 더 큰 거절 — 7초 · 반전 — 12초', '3초 첫 거절 — 7초 더 큰 거절 — 12초 반전']) {
    assert.deepEqual(관문.판정(기획({ ...기본위, '재미가 나는 초와 장면': 글 }), {}), [], 글);
  }
  // 물결 · 「까지」 끝 시각은 그대로 지운다
  assert.deepEqual(코드(관문.판정(기획({ ...기본위, '재미가 나는 초와 장면': '2초 웃음 ~ 6초 · 9초까지 정적' }), {})), ['lab-story-escalation']);
});

test('r3 GPT P1 #11: 「3초씩 반복」 · 「1초 더 유지」 같은 지속 시간은 장면 시각이 아니다', () => {
  const f = 관문.판정(기획({ ...기본위, '재미가 나는 초와 장면': '2초에 문을 연다 · 3초씩 반복 · 1초 더 유지' }), {});
  assert.deepEqual(코드(f), ['lab-story-escalation']);
  assert.match(f[0].message, /초 표기가 1곳이다/);
  assert.deepEqual(코드(관문.판정(기획({ ...기본위, '재미가 나는 초와 장면': '2초 웃음 · 2초 더 머문다 · 5초 넘게 끈다' }), {})), ['lab-story-escalation']);
});

test('r3 GPT P1 #8 · Claude P2: 열찾기 — 원본 길이 · 장면 크기 · 원본 효과음 열은 우리 길이 · 일 · 소리로 고르지 않는다', () => {
  const 열 = (머리) => 관문.기획읽기(기획(기본위, 좋은칸.map((c) => 머리.map((_, i) => c[i % c.length])), { 머리 })).칸표.열;
  const a = 열(['#', '초', '원본 길이', '우리 길이', '장면 크기', '원본 장면', '우리 장면', '말 · 글', '원본 효과음', '효과음']);
  assert.equal(a.길이, 3);
  assert.equal(a.크기, 4);
  assert.equal(a.일, 6);
  assert.deepEqual(a.소리, [9]);
  const b = 열(['#', '초', '원본 길이', '길이', '장면 크기', '장면', '말 · 글']);
  assert.equal(b.길이, 3);
  assert.equal(b.일, 5, '「장면 크기」는 일 열이 아니다');
  const c = 열(['#', '초', '장면 크기', '말 · 글']);
  assert.equal(c.일, -1, '크기 열 하나뿐이면 일 열이 없다');
});

test('r3 GPT P1 #9: 시작 초만 적은 표의 마지막 칸이라도 뒤집힌 범위(「26.2~24.0초」)면 timing-missing', () => {
  const 머리 = ['#', '초', '크기 · 샷', '새로 일어나는 일', '말 · 글'];
  const 시작 = ['0.0', '2.7', '5.1', '9.0', '10.9', '13.2', '17.6', '19.6', '23.9'];
  const 표 = (끝) => 좋은칸.map((c, j) => [c[0], j < 9 ? 시작[j] : 끝, c[3], c[4], c[5]]);
  assert.ok(!코드(관문.판정(기획(기본위, 표('26.2'), { 머리 }), {})).includes('lab-story-timing-missing'), '시작 초만 적은 마지막 칸은 예외');
  const f = 관문.판정(기획(기본위, 표('26.2~24.0초'), { 머리 }), {});
  assert.ok(코드(f).includes('lab-story-timing-missing'));
  assert.match(f.find((x) => x.code === 'lab-story-timing-missing').message, /10번 칸/);
});

test('r3 GPT P1 #10: 「케이크 1/3을 잘라」 같은 분수는 늘어짐을 면제하지 않고, 홀로 선 진행 표식 1/3만 면제한다', () => {
  const 느린칸 = (일, 말) => 칸바꿈(6, 2, '3.80').map((c, j) => (j === 6 ? [c[0], c[1], c[2], c[3], 일, 말] : c));
  assert.deepEqual(코드(관문.판정(기획(기본위, 느린칸('몽글이 케이크 1/3을 잘라 접시에 담는다', '「좋아요!」')), {})), ['lab-story-slow-cut']);
  for (const [일, 말] of [['**1/3** 마린이 연사', '「좋아요!」'], ['마린이 연사', '1/3 「좋아요」'], ['마린이 연사 · 2/3', '「좋아요!」']]) {
    assert.deepEqual(코드(관문.판정(기획(기본위, 느린칸(일, 말)), {})), [], `${일} / ${말}`);
  }
});

test('r3 GPT P1 #12 · Claude P2: 원본 1:1은 끝 · 반전 행 이름표만 · 빈 답 셀은 빼고, 「그대로 끝나는 줄 알았는데」는 반전 근거다', () => {
  const 밋밋위 = { ...기본위, '무엇으로 이기나': '세 마디를 차례로 배운다' };
  const 밋밋칸 = 좋은칸.map((c, j) => (j === 8 ? [c[0], c[1], c[2], c[3], '마린이 사진을 보여 준다', '「잘 나왔어요」'] : c));
  // 첫 열이 「1번 복도 끝에서 시작」인 행은 끝 행이 아니다
  const 복도 = '| 칸 | 원본 | 우리 |\n|---|---|---|\n| 1번 복도 끝에서 시작 | 1.0 | 까몽이 갑자기 끼어든다 |\n| 끝 | 15.0 | 사진 확인 |';
  assert.deepEqual(코드(관문.판정(기획(밋밋위, 밋밋칸, { 원본: 복도 }), {})), ['lab-story-ending-punch']);
  // 끝 행의 우리 셀이 「새 사건 없음」이면 근거가 아니다(반전식의 「새 사건」에 걸리지 않는다)
  const 없음 = '| 칸 | 원본 | 우리 |\n|---|---|---|\n| 끝 새 사건 | 15.0 과일 | 새 사건 없음 |';
  assert.deepEqual(코드(관문.판정(기획(밋밋위, 밋밋칸, { 원본: 없음 }), {})), ['lab-story-ending-punch']);
  const 있음 = '| 칸 | 원본 | 우리 |\n|---|---|---|\n| 끝 새 사건 | 15.0 과일 | 까몽이 갑자기 끼어든다 |';
  assert.deepEqual(관문.판정(기획(밋밋위, 밋밋칸, { 원본: 있음 }), {}), []);
  // 부정답 정밀화 — 반전 앞머리 「그대로 끝나는 줄 알았는데」 · 「아직 아무도 모르게」는 근거, 「아직 정하지 못함」 · 「그대로 끝」은 아니다
  for (const 답 of ['그대로 끝나는 줄 알았는데 할머니가 떡을 또 내온다', '아직 아무도 모르게 까몽이 떡을 숨긴다']) {
    assert.deepEqual(관문.판정(기획({ ...밋밋위, '끝 새 사건': 답 }, 밋밋칸), {}), [], 답);
  }
  for (const 답 of ['아직 정하지 못함', '아직', '그대로 끝', '그대로 끝.', '미정']) {
    assert.deepEqual(코드(관문.판정(기획({ ...밋밋위, '끝 새 사건': 답 }, 밋밋칸), {})), ['lab-story-ending-punch'], 답);
  }
});

test('r3 GPT P1 #13: 「몽글이 요약본을 집다가 컵을 떨어뜨린다」는 소품이라 요약 끝이 아니다 — 요약 카드 · 오늘 요약 · 「요약 —」은 요약 끝', () => {
  const 짧은끝 = 칸바꿈(9, 2, '2.50');
  const 끝 = 짧은끝.map((c, j) => (j === 9 ? [c[0], c[1], c[2], c[3], '몽글이 요약본을 집다가 컵을 떨어뜨린다', '「아이고!」'] : c));
  assert.deepEqual(관문.판정(기획(기본위, 끝), {}), []);
  for (const 요약 of ['요약 카드', '오늘 요약', '핵심 요약', '요약 — 세 마디', '요약']) {
    assert.deepEqual(코드(관문.판정(기획(기본위, 짧은끝.map((c, j) => (j === 9 ? [...c.slice(0, 5), 요약] : c))), {})), ['lab-story-ending-punch'], 요약);
  }
});

test('r3 GPT P1 #14 · Claude P2: 일상어 「소리」(잔소리 · 큰 소리로 · 무슨 소리야?)는 효과음이 아니고, 뚝! · 팡!은 말 · 글에서도 센다', () => {
  const 소리없앰 = (칸) => 칸.map((c) => [c[0], c[1], c[2], c[3], c[4].replace('구르며 연사', '구르며 사진을 찍는다'), c[5].replace(/ · 찰칵( 연사)?/, '')]);
  const 없음 = 소리없앰(좋은칸);
  const 말바꿈 = (말들) => 없음.map((c, j) => (j < 말들.length ? [...c.slice(0, 5), 말들[j]] : c));
  assert.deepEqual(레벨(관문.판정(기획(기본위, 말바꿈(['엄마 잔소리', '큰 소리로 외친다', '「무슨 소리야?」', '목소리 두 번'])), {})), ['고칠 것:lab-story-event-sfx']);
  assert.deepEqual(관문.판정(기획(기본위, 말바꿈(['뚝!', '「팡!」 풍선이 터진다'])), {}), []);
  assert.deepEqual(관문.판정(기획(기본위, 말바꿈(['셔터 소리', '문 소리'])), {}), [], '구체적 효과음 복합어는 센다');
  // 「빵 하나를 집는다」 · 「첫 훅」은 소리가 아니다 — 「빵!」은 소리다
  assert.deepEqual(레벨(관문.판정(기획(기본위, 말바꿈(['몽글이 빵 하나를 집는다', '첫 훅'])), {})), ['고칠 것:lab-story-event-sfx']);
  assert.deepEqual(관문.판정(기획(기본위, 말바꿈(['빵!', '쿵'])), {}), []);
});

test('r3 GPT P1 #14: 「효과음 없음」 · 「소리: 미정」 · 「무음」은 말 · 글 · 소리 열 · 「사건 소리」 칸 어디서도 효과음으로 세지 않는다', () => {
  const 소리없앰 = (칸) => 칸.map((c) => [c[0], c[1], c[2], c[3], c[4].replace('구르며 연사', '구르며 사진을 찍는다'), c[5].replace(/ · 찰칵( 연사)?/, '')]);
  const 없음 = 소리없앰(좋은칸);
  const 말바꿈 = (말들) => 없음.map((c, j) => (j < 말들.length ? [...c.slice(0, 5), 말들[j]] : c));
  assert.deepEqual(레벨(관문.판정(기획(기본위, 말바꿈(['효과음 없음', '「좋아요」 · 효과음 없음', '소리: 미정', '무음'])), {})), ['고칠 것:lab-story-event-sfx']);
  assert.deepEqual(관문.판정(기획(기본위, 말바꿈(['효과음 없음 · 쿵!', '톡'])), {}), [], '부정 구문을 지운 뒤 남은 절의 소리는 센다');
  const 판 = (소리) => 레벨(관문.판정(기획({ ...기본위, '사건 소리': 소리 }, 없음), {}));
  assert.deepEqual(판('효과음 없음 · 무음'), ['고칠 것:lab-story-event-sfx']);
  const 머리 = ['#', '초', '길이', '크기 · 샷', '새로 일어나는 일', '말 · 글', '효과음'];
  const 열칸 = 없음.map((c, j) => [...c, j === 2 ? '효과음 없음' : j === 4 ? '무음' : '']);
  assert.deepEqual(레벨(관문.판정(기획(기본위, 열칸, { 머리 }), {})), ['고칠 것:lab-story-event-sfx']);
});

test('r3 GPT P2 #1: 시각은 수로 맞춘다 — 「2초 찰칵」 · 「2.0초 셔터 소리」는 한 곳, 딸깍 · 스위치 · 버튼은 한 계열', () => {
  const 소리없앰 = (칸) => 칸.map((c) => [c[0], c[1], c[2], c[3], c[4].replace('구르며 연사', '구르며 사진을 찍는다'), c[5].replace(/ · 찰칵( 연사)?/, '')]);
  const 없음 = 소리없앰(좋은칸);
  const 판 = (소리) => 레벨(관문.판정(기획({ ...기본위, '사건 소리': 소리 }, 없음), {}));
  assert.deepEqual(판('2초 찰칵 · 2.0초 셔터 소리'), ['확인할 것:lab-story-event-sfx']);
  assert.deepEqual(판('2초 찰칵 · 2.5초 셔터 소리'), [], '시각이 다르면 두 곳');
  assert.deepEqual(판('딸깍 · 스위치 소리'), ['확인할 것:lab-story-event-sfx']);
  assert.deepEqual(판('3초 버튼 소리 · 3.00초 딸깍'), ['확인할 것:lab-story-event-sfx']);
  assert.deepEqual(판('3초 스위치 소리 · 8초 딸깍'), []);
});

// ── 12-04 r4 교차 검수(GPT 6.2 · Claude Fable 5.2) 마지막 엣지 ──
test('r4 GPT P1: 시작 초만 적은 표의 중간 칸이 뒤집힌 범위(「5.1~3.0초」)면 시작 초 차로 메우지 않고 timing-missing', () => {
  const 머리 = ['#', '초', '크기 · 샷', '새로 일어나는 일', '말 · 글'];
  const 시작 = ['0.0', '2.7', '5.1~3.0초', '9.0', '10.9', '13.2', '17.6', '19.6', '23.9', '26.2'];
  const f = 관문.판정(기획(기본위, 좋은칸.map((c, j) => [c[0], 시작[j], c[3], c[4], c[5]]), { 머리 }), {});
  assert.ok(코드(f).includes('lab-story-timing-missing'));
  assert.match(f.find((x) => x.code === 'lab-story-timing-missing').message, /3번 칸/);
  assert.equal(관문.기획읽기(기획(기본위, 좋은칸.map((c, j) => [c[0], 시작[j], c[3], c[4], c[5]]), { 머리 })).칸표.칸[2].길이, null);
});

test('r4 GPT P1: 「케이크를 1/3 크기로 잘라」는 문장 속 분수라 면제하지 않고, **1/3** · (1/3) · 「1/3 · …」만 면제한다', () => {
  const 느린칸 = (일, 말) => 칸바꿈(6, 2, '3.80').map((c, j) => (j === 6 ? [c[0], c[1], c[2], c[3], 일, 말] : c));
  assert.deepEqual(코드(관문.판정(기획(기본위, 느린칸('케이크를 1/3 크기로 잘라 접시에 놓는다', '「좋아요!」')), {})), ['lab-story-slow-cut']);
  for (const 일 of ['**1/3** 마린이 연사', '(1/3) 마린이 연사', '1/3 · 마린이 연사', '[1/3] 마린이 연사']) {
    assert.deepEqual(코드(관문.판정(기획(기본위, 느린칸(일, '「좋아요!」')), {})), [], 일);
  }
});

test('r4 GPT P1: 「3초 더 반복한다」는 지속 시간이라 장면 시각이 아니다', () => {
  const f = 관문.판정(기획({ ...기본위, '재미가 나는 초와 장면': '2초에 문을 연다 · 3초 더 반복한다 · 1초 더 유지' }), {});
  assert.deepEqual(코드(f), ['lab-story-escalation']);
  assert.match(f[0].message, /초 표기가 1곳이다/);
});

test('r4 GPT P1 · Claude P2: 「그대로 마무리한다」 · 「반전 없이」는 끝 새 사건이 아니고, 「반전 없음」의 반전은 근거가 아니다', () => {
  const 밋밋위 = { ...기본위, '무엇으로 이기나': '세 마디를 차례로 배운다' };
  const 밋밋칸 = 좋은칸.map((c, j) => (j === 8 ? [c[0], c[1], c[2], c[3], '마린이 사진을 보여 준다', '「잘 나왔어요」'] : c));
  for (const 답 of ['그대로 마무리한다', '그대로 유지함', '그대로 마무리됨', '반전 없이 인사로 닫는다', '새 사건 없이 손을 흔들고 퇴장한다', '사건 없이 끝까지 걷는다']) {
    assert.deepEqual(코드(관문.판정(기획({ ...밋밋위, '끝 새 사건': 답 }, 밋밋칸), {})), ['lab-story-ending-punch'], 답);
  }
  assert.deepEqual(관문.판정(기획({ ...밋밋위, '끝 새 사건': '그대로 끝나는 줄 알았는데 할머니가 떡을 또 내온다' }, 밋밋칸), {}), [], '반전 앞머리는 그대로 받는다');
  // 「무엇으로 이기나」 · 마지막 두 칸에 적힌 「반전 없음」은 근거가 아니다
  assert.deepEqual(코드(관문.판정(기획({ ...밋밋위, '무엇으로 이기나': '반전 없음 — 세 마디를 차례로 배운다' }, 밋밋칸), {})), ['lab-story-ending-punch']);
  const 끝반전없음 = 밋밋칸.map((c, j) => (j === 9 ? [c[0], c[1], c[2], c[3], '반전 없음 · 몽글이 손을 흔든다', c[5]] : c));
  assert.deepEqual(코드(관문.판정(기획(밋밋위, 끝반전없음), {})), ['lab-story-ending-punch']);
  assert.deepEqual(관문.판정(기획({ ...밋밋위, '무엇으로 이기나': '반전 없음은 아니다 — 끝에 까몽이 갑자기 끼어든다' }, 밋밋칸), {}), [], '다른 반전 근거는 그대로');
});

test('r4 GPT P1: 「몽글이 오늘 요약본을 집다가」는 소품이라 요약 끝이 아니다', () => {
  const 짧은끝 = 칸바꿈(9, 2, '2.50');
  const 끝 = 짧은끝.map((c, j) => (j === 9 ? [c[0], c[1], c[2], c[3], '몽글이 오늘 요약본을 집다가 컵을 떨어뜨린다', '「아이고!」'] : c));
  assert.deepEqual(관문.판정(기획(기본위, 끝), {}), []);
  for (const 요약 of ['오늘 요약', '오늘 요약 카드', '핵심 정리', '오늘 복습 —']) {
    assert.deepEqual(코드(관문.판정(기획(기본위, 짧은끝.map((c, j) => (j === 9 ? [...c.slice(0, 5), 요약] : c))), {})), ['lab-story-ending-punch'], 요약);
  }
});

test('r4 GPT P1 · Claude P2: 「찰칵 효과음 없음」은 0곳, 「조용한 복도에 쿵」 · 「아직 웃는데 딩동」은 효과음, 「똑똑하네요」 · 「펑펑」은 아니다', () => {
  const 소리없앰 = (칸) => 칸.map((c) => [c[0], c[1], c[2], c[3], c[4].replace('구르며 연사', '구르며 사진을 찍는다'), c[5].replace(/ · 찰칵( 연사)?/, '')]);
  const 없음 = 소리없앰(좋은칸);
  const 판 = (소리) => 레벨(관문.판정(기획({ ...기본위, '사건 소리': 소리 }, 없음), {}));
  assert.deepEqual(판('찰칵 효과음 없음'), ['고칠 것:lab-story-event-sfx']);
  assert.deepEqual(판('쿵 소리 미정'), ['고칠 것:lab-story-event-sfx']);
  assert.deepEqual(판('조용한 복도에 쿵 · 아직 웃는데 딩동'), []);
  assert.deepEqual(판('조용 · 아직 · 나중에'), ['고칠 것:lab-story-event-sfx']);
  const 말바꿈 = (말들) => 없음.map((c, j) => (j < 말들.length ? [...c.slice(0, 5), 말들[j]] : c));
  assert.deepEqual(레벨(관문.판정(기획(기본위, 말바꿈(['「똑똑하네요」', '「눈이 펑펑 와요」', '「띵하다」', '「쨍쨍해요」'])), {})), ['고칠 것:lab-story-event-sfx']);
  assert.deepEqual(관문.판정(기획(기본위, 말바꿈(['똑똑!', '펑!'])), {}), [], '홀로 선 소리는 센다');
});

test('12-07 이후 편 — 칸표 전체 길이 26초 초과는 확인할 것(lab-story-long-runtime), 26초 이하 및 12-06 이전 편은 조용하다', (t) => {
  assert.equal(관문.RUNTIME_WARN_FROM, '20261207');
  assert.equal(관문.MAX_TARGET_SEC, 26);
  const 뿌리 = fs.mkdtempSync(path.join(os.tmpdir(), '이야기길이-'));
  t.after(() => fs.rmSync(뿌리, { recursive: true, force: true }));
  const 짧은칸 = 좋은칸.map((c, i) => [c[0], `${(i * 2.2).toFixed(2)}–${((i + 1) * 2.2).toFixed(2)}`, '2.20', c[3], c[4], c[5]]);
  const 만들기 = (name, 글) => {
    const dir = path.join(뿌리, name);
    fs.mkdirSync(path.join(dir, '게시'), { recursive: true });
    fs.writeFileSync(path.join(dir, '기획.md'), 글);
    fs.writeFileSync(path.join(dir, '게시', '준비.json'), JSON.stringify({ 브랜드: 'LAB' }));
    return { dir, name, prep: { 브랜드: 'LAB' } };
  };
  // 좋은칸 = 31.85초 → 20261207 편은 확인할 것 1줄(막지 않음), 20261206 편은 조용함
  const 긴새편 = 관문.storyFindings(만들기('LAB_긴새편_mn_20261207', 기획()));
  assert.deepEqual(레벨(긴새편), ['확인할 것:lab-story-long-runtime']);
  assert.match(긴새편[0].message, /31\.85초/);
  assert.deepEqual(관문.storyFindings(만들기('LAB_긴옛편_mn_20261206', 기획())), []);
  // 22.0초 짧은 칸표는 20261207에서도 통과
  assert.deepEqual(관문.storyFindings(만들기('LAB_짧은새편_mn_20261207', 기획(기본위, 짧은칸))), []);
});

test('몽골 하루 3편 B안(12-07) — 손글씨이름 편은 짜임을 보지 않고, 오팔린실사 편은 입모양 기록 · 26초 권장만 확인할 것으로 낸다', (t) => {
  const 뿌리 = fs.mkdtempSync(path.join(os.tmpdir(), '이야기관문-B안-'));
  t.after(() => fs.rmSync(뿌리, { recursive: true, force: true }));
  const 편 = (name, prep, { 글 = 기획(기본위, 좋은칸.slice(0, 5)), 입모양 = false, 길이 = null } = {}) => {
    const dir = path.join(뿌리, name);
    fs.mkdirSync(path.join(dir, '게시'), { recursive: true });
    if (글 !== null) fs.writeFileSync(path.join(dir, '기획.md'), 글);
    fs.writeFileSync(path.join(dir, '게시', '준비.json'), JSON.stringify(prep));
    if (입모양) fs.writeFileSync(path.join(dir, '게시', '입모양검사.json'), '{"영상":"video.mp4","걸림":0,"확인":0,"컷":[]}');
    if (길이 !== null) fs.writeFileSync(path.join(dir, '게시', '미디어지문.json'), JSON.stringify({ 항목: { a: { 지문: { 파일: { 길이초: 길이 } } } } }));
    return { dir, name, prep };
  };
  // 손글씨이름 — 몽골 편(_mn_ 또는 몽골 계정 판)의 폴더 이름(몽골이름 · 손글씨이름) 또는 「형식」
  for (const 이름 of ['LAB_몽골이름바트_mn_20261208', 'LAB_손글씨이름_mn_20261208']) {
    assert.deepEqual(관문.storyFindings(편(이름, { 브랜드: 'LAB' })), [], 이름);
    assert.equal(관문.대상({ name: 이름, prep: { 브랜드: 'LAB' } }).대상, false);
  }
  assert.deepEqual(관문.storyFindings(편('LAB_새편_mn_20261208', { 브랜드: 'LAB', 형식: '손글씨이름' })), [], '준비.json 형식');
  assert.equal(관문.대상({ name: 'LAB_몽골이름바트_mn_20261208', prep: {} }, { 강제: true }).대상, false, '--강제로도 짜임을 보지 않는다');
  assert.equal(관문.대상({ name: 'LAB_새이름_20261208', prep: { 판: [{ 계정: 'lab-tiktok' }], 포맷: '손글씨이름' } }).대상, false, '준비.json 「포맷」');
  // 오팔린실사 — 짜임(칸 다섯 · 8칸 미만) 걸림 없이 실사 권장만
  const 실사 = 관문.storyFindings(편('LAB_오팔린한단어억양_mn_20261208', { 브랜드: 'LAB' }));
  assert.deepEqual(레벨(실사), ['확인할 것:lab-real-lipsync'], '입모양 기록이 없으면 권장 안내 하나');
  assert.deepEqual(코드(실사), [], '고칠 것은 없다');
  assert.deepEqual(레벨(관문.storyFindings(편('LAB_실사긴편_mn_20261208', { 브랜드: 'LAB', 형식: '오팔린실사' }, { 글: 기획(기본위, 좋은칸), 입모양: true }))), ['확인할 것:lab-real-runtime'], '칸표 31.85초 > 26초');
  assert.deepEqual(관문.storyFindings(편('LAB_오팔린짧은편_mn_20261208', { 브랜드: 'LAB' }, { 글: null, 입모양: true, 길이: 22.5 })), [], '기획이 없으면 미디어 지문 길이로 — 26초 이하는 통과');
  assert.deepEqual(레벨(관문.storyFindings(편('LAB_오팔린긴편_mn_20261208', { 브랜드: 'LAB' }, { 글: null, 입모양: true, 길이: 33.5 }))), ['확인할 것:lab-real-runtime'], '게시 영상이 아직 없으면 가장 늦게 잰 항목');
  // 12-07 v2 확인 검수 GC17 · GB11: 게시 영상이 디스크에 있으면 실제 해시(또는 이름 · 바이트)가 맞는 항목만 — 맞으면 잰 길이, 안 맞으면 잰 값 없음(칸표)
  const 영상편 = (name, 열쇠) => {
    const b = 편(name, { 브랜드: 'LAB' }, { 글: null, 입모양: true });
    fs.mkdirSync(path.join(b.dir, '게시', '01-instagram'));
    fs.writeFileSync(path.join(b.dir, '게시', '01-instagram', 'video.mp4'), Buffer.alloc(77));
    fs.writeFileSync(path.join(b.dir, '게시', '미디어지문.json'), JSON.stringify({ 항목: { [열쇠]: { 지문: { 파일: { 경로: '게시/01-instagram/video.mp4', 바이트: 77, 길이초: 33.5 } } } } }));
    return b;
  };
  const 실해시 = require('node:crypto').createHash('sha256').update(Buffer.alloc(77)).digest('hex');
  assert.deepEqual(레벨(관문.storyFindings(영상편('LAB_오팔린해시맞음_mn_20261208', 실해시.toUpperCase()))), ['확인할 것:lab-real-runtime'], '실제 해시 항목(대소문자 무관) 33.5초');
  assert.deepEqual(관문.storyFindings(영상편('LAB_오팔린해시다름_mn_20261208', 'd'.repeat(64))), [], '해시가 다른 항목(같은 이름 · 바이트라도)은 지금 영상이 아니다 — 잰 값 · 칸표 없음');
  assert.equal(관문.별칸형식('LAB_더먹어_mn_20261122', {}), null, '펠트 이야기 편은 그대로 짜임을 본다');
});

test('12-07 교차 검수 GA2 — 「처음쓰는」 같은 흔한 낱말은 별칸으로 고르지 않는다: lab-us-youtube 이야기 편은 ㉖ 대상이고 기획이 없으면 lab-story-plan', (t) => {
  const 뿌리 = fs.mkdtempSync(path.join(os.tmpdir(), '이야기관문-GA2-'));
  t.after(() => fs.rmSync(뿌리, { recursive: true, force: true }));
  const prep = { 브랜드: 'LAB', 판: [{ 계정: 'lab-us-youtube' }] };
  assert.equal(관문.별칸형식('LAB_처음쓰는닭_20261206', prep), null);
  assert.deepEqual(관문.대상({ name: 'LAB_처음쓰는닭_20261206', prep }), { 대상: true });
  const dir = path.join(뿌리, 'LAB_처음쓰는닭_20261206');
  fs.mkdirSync(path.join(dir, '게시'), { recursive: true });
  assert.deepEqual(관문.storyFindings({ dir, name: 'LAB_처음쓰는닭_20261206', prep }).map((f) => f.code), ['lab-story-plan']);
  // 영어 계정 판이면 이름에 오팔린 · 손글씨이름이 있어도 별칸이 아니고, 계정 글이 없으면 _mn_ 표기가 있어야 이름으로 고른다
  assert.equal(관문.별칸형식('LAB_오팔린인사_20261208', { 판: [{ 계정: 'lab-us-youtube' }] }), null);
  // v2 GB3: LAB_오팔린 폴더는 계정이 아직 없는 기획 단계에서도 영상기준.js와 같이 오팔린실사(_mn_ 무관)
  assert.equal(관문.별칸형식('LAB_오팔린인사_20261208', {}), '오팔린실사');
  // 12-09: LAB_손글씨이름_ 편 폴더는 나라와 무관하게 손글씨이름 칸(VN · JP · UZ · BR · US 확장) — 「처음쓰는」 같은 흔한 낱말 판정은 그대로 막는다
  assert.equal(관문.별칸형식('LAB_손글씨이름_20261208', {}), '손글씨이름', 'LAB_손글씨이름_ 폴더는 나라와 무관하게 손글씨이름');
  assert.equal(관문.별칸형식('LAB_오팔린인사_20261208', { 판: [{ 계정: 'lab-instagram' }] }), '오팔린실사');
  assert.equal(관문.별칸형식('LAB_손글씨이름_20261208', { 계정: 'lab-youtube' }), '손글씨이름');
  // GD6(12-09 핵심 등급): 해외 계정이 명시된 손글씨이름 · 참여그래픽 편 폴더도 나라와 무관하게 그 칸 형식이다(편형식판정 · 별칸형식 모두)
  for (const 계정 of ['lab-us-youtube', 'lab-vn-youtube', 'lab-jp-instagram', 'lab-uz-instagram', 'lab-br-youtube']) {
    const 판 = { 판: [{ 계정 }] };
    assert.equal(관문.편형식판정('LAB_손글씨이름_20261216', 판), '손글씨이름', `${계정} 손글씨이름`);
    assert.equal(관문.별칸형식('LAB_손글씨이름_20261216', 판), '손글씨이름', `${계정} 손글씨이름 별칸`);
    assert.equal(관문.편형식판정('LAB_참여그래픽_20261220', 판), '참여그래픽', `${계정} 참여그래픽`);
    assert.equal(관문.별칸형식('LAB_참여그래픽_20261220', 판), '참여그래픽', `${계정} 참여그래픽 별칸`);
    assert.equal(관문.대상({ name: 'LAB_손글씨이름_20261216', prep: { 브랜드: 'LAB', ...판 } }).대상, false, `${계정} 손글씨이름 편은 ㉖ 이야기 관문 밖`);
  }
  // 해외 계정 판의 흔한 이름 편은 그대로 형식 없음(일반 이야기 편)
  assert.equal(관문.편형식판정('LAB_처음쓰는닭_20261206', { 판: [{ 계정: 'lab-us-youtube' }] }), null);
  assert.equal(관문.별칸형식('LAB_처음쓰는닭_mn_20261208', {}), null, '몽골 편이어도 「처음쓰는」은 이름 표지가 아니다');
  // 실제 편(있으면) — lab-us-youtube 판이라 ㉖ 대상
  const 실제 = path.join(__dirname, '..', 'docs', '마케팅', 'LAB_처음쓰는닭_20261206');
  if (fs.existsSync(path.join(실제, '게시', '준비.json'))) {
    const p = JSON.parse(fs.readFileSync(path.join(실제, '게시', '준비.json'), 'utf8').replace(/^\uFEFF/, ''));
    assert.equal(관문.대상({ name: 'LAB_처음쓰는닭_20261206', prep: p }).대상, true);
  }
});

test('12-07 교차 검수 GA3 · GA9 — 입모양 기록은 표준 출력 자리 어디든 인정하고(안내에 절대경로 · --json 옮겨 적기 없음), 길이는 지금 게시 영상의 지문으로', (t) => {
  const 뿌리 = fs.mkdtempSync(path.join(os.tmpdir(), '이야기관문-GA3-'));
  t.after(() => fs.rmSync(뿌리, { recursive: true, force: true }));
  const prep = { 브랜드: 'LAB', 형식: '오팔린실사' };
  const 편 = (name) => { const dir = path.join(뿌리, name); fs.mkdirSync(path.join(dir, '게시'), { recursive: true }); return { dir, name, prep }; };
  const 없음 = 관문.storyFindings(편('LAB_오팔린가_mn_20261208'));
  assert.deepEqual(없음.map((f) => f.code), ['lab-real-lipsync']);
  // 12-07 v2 확인 검수 GB9: 입모양검사.py는 저장소 절대 경로를 큰따옴표로(편 폴더에서 그대로 돈다) — 영상 · --밖은 편 폴더 기준 상대 경로
  const 검사기 = `"${path.resolve(__dirname, '..', 'tools', '입모양검사.py')}"`;
  assert.ok(없음[0].message.includes(`python -X utf8 ${검사기} 게시/<판>/video.mp4`), 없음[0].message);
  assert.doesNotMatch(없음[0].message.replace(검사기, ''), /--json 결과를|[A-Za-z]:\\|\/Users\/|\/home\//, '검사기 밖에는 절대 경로가 없다');
  assert.match(없음[0].message, /게시\/<판>\/video\.mp4 --종류 말 --밖 게시\/<판>\/video_입모양/, '12-07 GC1: 판마다 결과를 따로 남긴다');
  assert.match(없음[0].message, /기록 없음/);
  for (const 자리 of ['게시/입모양.json', '게시/입모양검사.json', 'video_입모양/입모양.json', '게시/video_입모양/입모양.json', '게시/01-instagram/video_입모양/입모양.json']) {
    const b = 편(`LAB_오팔린${자리.replace(/[\/.]/g, '_')}_mn_20261208`);
    fs.mkdirSync(path.dirname(path.join(b.dir, 자리)), { recursive: true });
    fs.writeFileSync(path.join(b.dir, 자리), JSON.stringify({ 영상: 'C:\\Users\\someone\\video.mp4', 걸림: 0, 확인: 0, 컷: [] }));
    assert.deepEqual(관문.storyFindings(b), [], 자리);
  }
  // GA9 — 옛 초안(33.5초) 항목이 남아도 지금 게시 영상(22초, 바이트가 같은 video.mp4)의 길이로 판정. 12-07 GB11 뒤로는 지금 영상의 실제 SHA-256이
  // 열쇠인 항목만 지금 영상으로 고른다(지금 영상 항목 열쇠는 Buffer.alloc(1234)의 실제 해시)
  const b = 편('LAB_오팔린길이_mn_20261208');
  const 지금해시 = require('node:crypto').createHash('sha256').update(Buffer.alloc(1234)).digest('hex');
  fs.writeFileSync(path.join(b.dir, '게시', '입모양.json'), '{"영상":"../01-instagram/video.mp4","걸림":0,"컷":[]}');
  fs.mkdirSync(path.join(b.dir, '게시', '01-instagram'));
  fs.writeFileSync(path.join(b.dir, '게시', '01-instagram', 'video.mp4'), Buffer.alloc(1234));
  const 항목 = (경로, 바이트, 길이초, 시각) => ({ 경로, 바이트, 시각, 지문: { 파일: { 경로, 바이트, 길이초 } } });
  const 지문 = (x) => fs.writeFileSync(path.join(b.dir, '게시', '미디어지문.json'), JSON.stringify({ 항목: x }));
  지문({ ['a'.repeat(64)]: 항목('초안/video.mp4', 999, 33.5, '2026-12-09T00:00:00Z'), [지금해시]: 항목('게시/01-instagram/video.mp4', 1234, 22, '2026-12-08T00:00:00Z') });
  assert.deepEqual(관문.storyFindings(b), [], '지금 영상 22초 — 초안 33.5초를 쓰지 않는다');
  지문({ ['a'.repeat(64)]: 항목('초안/video.mp4', 999, 22, '2026-12-08T00:00:00Z'), [지금해시]: 항목('게시/01-instagram/video.mp4', 1234, 30, '2026-12-07T00:00:00Z') });
  assert.deepEqual(관문.storyFindings(b).map((f) => f.code), ['lab-real-runtime'], '지금 영상이 30초면 초안이 짧아도 걸린다');
});

test('12-07 교차 검수 GB2 · CB2 · GB10 · GB11 — 적은 형식이 먼저 · 깨진 입모양 기록 · 실제 해시로 고른 잰 길이가 칸표보다 앞선다', (t) => {
  const crypto = require('node:crypto');
  const 실사기록 = require('../tools/lib/실사기록.js');
  const 뿌리 = fs.mkdtempSync(path.join(os.tmpdir(), '이야기관문-GB-'));
  t.after(() => fs.rmSync(뿌리, { recursive: true, force: true }));
  // GB2 · CB2 — 준비.json에 「이야기」를 적은 편은 폴더 이름에 오팔린 · 손글씨이름이 있어도 별칸이 아니다(이름 짐작은 형식이 빌 때만)
  const 몽골판 = { 판: [{ 계정: 'lab-instagram' }] };
  assert.equal(관문.별칸형식('LAB_오팔린인사_mn_20261208', { ...몽골판, 형식: '이야기' }), null);
  assert.equal(관문.별칸형식('LAB_손글씨이름_mn_20261208', { ...몽골판, 포맷: '이야기' }), null);
  assert.equal(관문.별칸형식('LAB_오팔린인사_mn_20261208', { ...몽골판, 돌림: { 형식: '노래' } }), null);
  assert.equal(관문.별칸형식('LAB_오팔린인사_mn_20261208', { ...몽골판, 형식: ' 손글씨이름 ' }), '손글씨이름', '적은 형식이 이름보다 먼저');
  assert.equal(관문.별칸형식('LAB_오팔린인사_mn_20261208', 몽골판), '오팔린실사', '형식이 비면 이름으로');
  assert.deepEqual(관문.대상({ name: 'LAB_오팔린인사_mn_20261208', prep: { 브랜드: 'LAB', ...몽골판, 형식: '이야기' } }), { 대상: true });

  const prep = { 브랜드: 'LAB', 형식: '오팔린실사' };
  const 편 = (name) => { const dir = path.join(뿌리, name); fs.mkdirSync(path.join(dir, '게시'), { recursive: true }); return { dir, name, prep }; };
  // GB10 — 입모양 파일이 있어도 읽히는 기록이 없으면(깨진 json · 배열) 깨진 파일 경로와 함께 lab-real-lipsync
  const 깨짐 = 편('LAB_오팔린깨짐_mn_20261208');
  fs.writeFileSync(path.join(깨짐.dir, '게시', '입모양.json'), '{"걸림":0, 컷');
  fs.mkdirSync(path.join(깨짐.dir, 'video_입모양'));
  fs.writeFileSync(path.join(깨짐.dir, 'video_입모양', '입모양.json'), '[1,2]');
  const 깨진것 = 관문.storyFindings(깨짐);
  assert.deepEqual(깨진것.map((f) => `${f.level}:${f.code}`), ['확인할 것:lab-real-lipsync']);
  assert.match(깨진것[0].message, /게시\/입모양\.json/);
  assert.match(깨진것[0].message, /video_입모양\/입모양\.json/);
  assert.match(깨진것[0].where, /게시\/입모양\.json/);
  // 하나라도 제대로 읽히면 통과
  fs.writeFileSync(path.join(깨짐.dir, 'video_입모양', '입모양.json'), '{"걸림":0,"컷":[]}');
  assert.deepEqual(관문.storyFindings(깨짐), []);

  const 짧은칸 = 좋은칸.map((c, i) => [c[0], `${(i * 2.2).toFixed(2)}–${((i + 1) * 2.2).toFixed(2)}`, '2.20', c[3], c[4], c[5]]); // 22.0초
  // GB11 · CA6 — 지금 게시 영상(Buffer.alloc(1234))의 실제 SHA-256 열쇠 항목을 고르고, 같은 경로 · 바이트의 옛 항목은 쓰지 않는다
  const b = 편('LAB_오팔린잰길이_mn_20261208');
  fs.writeFileSync(path.join(b.dir, '게시', '입모양.json'), '{"영상":"../01-instagram/video.mp4","걸림":0,"컷":[]}');
  fs.mkdirSync(path.join(b.dir, '게시', '01-instagram'));
  fs.writeFileSync(path.join(b.dir, '게시', '01-instagram', 'video.mp4'), Buffer.alloc(1234));
  const 지금해시 = crypto.createHash('sha256').update(Buffer.alloc(1234)).digest('hex');
  const 항목 = (길이초, 시각) => ({ 경로: '게시/01-instagram/video.mp4', 바이트: 1234, 시각, 지문: { 파일: { 경로: '게시/01-instagram/video.mp4', 바이트: 1234, 길이초 } } });
  const 지문 = (x) => fs.writeFileSync(path.join(b.dir, '게시', '미디어지문.json'), JSON.stringify({ 항목: x }));
  지문({ ['c'.repeat(64)]: 항목(33.5, '2026-12-09T00:00:00Z'), [지금해시]: 항목(22, '2026-12-08T00:00:00Z') });
  assert.deepEqual(관문.storyFindings(b), [], '옛 항목(같은 경로 · 바이트, 더 늦게 잼 33.5초)이 아니라 실제 해시 항목 22초');
  assert.equal(실사기록.지문항목고르기(b.dir, { ['c'.repeat(64)]: 항목(33.5, 'z') }, [지금해시]), null, '준 해시에 맞는 항목이 없으면 초안을 고르지 않는다');
  // 잰 길이가 칸표 길이보다 먼저 — 칸표 31.85초(> 26)여도 잰 22초면 통과, 잰 30초면 칸표가 짧아도 걸린다
  fs.writeFileSync(path.join(b.dir, '기획.md'), 기획(기본위, 좋은칸));
  assert.deepEqual(관문.storyFindings(b), [], '잰 22초가 칸표 31.85초보다 앞선다');
  지문({ [지금해시]: 항목(30, '2026-12-08T00:00:00Z') });
  fs.writeFileSync(path.join(b.dir, '기획.md'), 기획(기본위, 짧은칸));
  assert.deepEqual(관문.storyFindings(b).map((f) => f.code), ['lab-real-runtime'], '잰 30초 — 칸표 22초가 아니라 잰 값');
  // 잰 값이 없으면(지금 영상 항목 없음) 칸표 길이로
  지문({ ['c'.repeat(64)]: 항목(40, '2026-12-08T00:00:00Z') });
  assert.deepEqual(관문.storyFindings(b), [], '잰 값이 없으면 칸표 22초');
  fs.writeFileSync(path.join(b.dir, '기획.md'), 기획(기본위, 좋은칸));
  assert.deepEqual(관문.storyFindings(b).map((f) => f.code), ['lab-real-runtime'], '잰 값이 없으면 칸표 31.85초');
});

test('12-07 교차 검수 GB8 — 최종확인.json에 해시가 없으면 최종확인_이력.jsonl의 가장 늦은 통과 · 작은 흠 줄의 파일 해시로 지문 항목을 고른다', (t) => {
  const 실사기록 = require('../tools/lib/실사기록.js');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), '이야기관문-GB8-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.mkdirSync(path.join(dir, '게시'));
  // GA9: a~f가 든 64자리 해시 — 대소문자를 가리지 않는다
  const [가, 나, 다, 라] = ['1a', '2b', '3c', 'ef'].map((c) => c.repeat(32));
  // v2 GC7 · CC3: 최종확인.json이 미흡이면 그 해시(쓸 수 있는 꼴이어도)는 확정 영상이 아니다
  fs.writeFileSync(path.join(dir, '게시', '최종확인.json'), JSON.stringify({ 결과: '미흡', 파일: [{ 경로: 'v.mp4', sha256: 라.toUpperCase() }] }));
  fs.writeFileSync(path.join(dir, '게시', '최종확인_이력.jsonl'), [
    JSON.stringify({ 결과: '통과', 파일: [{ sha256: 가 }] }),
    JSON.stringify({ 결과: '작은 흠', 파일: [{ sha256: 나.toUpperCase() }] }),
    '{깨진 줄',
    JSON.stringify({ 결과: '미흡', 파일: [{ sha256: 다 }] }),
  ].join('\n') + '\n');
  assert.deepEqual(실사기록.최종확인해시들(dir), [나], '미흡 줄 · 깨진 줄은 건너뛰고 가장 늦은 통과 · 작은 흠 줄');
  assert.match(나, /^[0-9a-f]{64}$/);
  assert.match(나, /[a-f]/);
  const 항목들 = { [가]: { 시각: '2026-12-09' }, [나.toUpperCase()]: { 시각: '2026-12-01' }, [라]: { 시각: '2026-12-10' } };
  assert.equal(실사기록.지문항목고르기(dir, 항목들)[0], 나.toUpperCase(), '대문자 열쇠도 같은 해시');
  // 최종확인.json에 쓸 해시가 있으면 그것이 먼저
  fs.writeFileSync(path.join(dir, '게시', '최종확인.json'), JSON.stringify({ 결과: '통과', 파일: [{ sha256: 가 }] }));
  assert.deepEqual(실사기록.최종확인해시들(dir), [가]);
  // 확정 해시가 있는데 맞는 항목이 없으면 이름 · 늦은 항목으로 넘어가지 않는다
  assert.equal(실사기록.지문항목고르기(dir, { [다]: { 시각: '2026-12-09' } }), null);
});

test('12-07 v2 확인 검수 GB1 · GB7 · CB4 — 편형식판정: 적은 「이야기」가 노래 폴더 이름보다 먼저 · 「포맷: 현지어인사」는 건너뜀 · LAB_OPALIN은 계정 없이도 오팔린실사 · 비몽골 계정 편은 제외', () => {
  const 나라 = require('../tools/lib/게시성과나라.js');
  assert.equal(관문.편형식판정('LAB_노래_새노래_20261205', { 형식: '이야기' }), '이야기', '적은 형식이 폴더 이름의 노래보다 먼저');
  assert.equal(관문.편형식판정('LAB_노래_새노래_20261205', {}), '노래', '적은 형식이 없으면 폴더 이름');
  assert.equal(관문.편형식판정('LAB_새이야기_mn_20261205', { 형식: '노래' }), '노래');
  assert.equal(관문.편형식판정('LAB_오팔린인사_mn_20261208', { 포맷: '현지어인사' }), '오팔린실사', '세부 포맷은 건너뛰고 폴더 이름으로');
  assert.equal(관문.편형식판정('LAB_오팔린인사_mn_20261208', { 포맷: '현지어인사', 돌림: { 형식: '이야기' } }), '이야기', '세부 포맷을 건너뛰고 다음 칸의 형식');
  assert.equal(관문.편형식판정('LAB_OPALIN_hello_20261208', {}), '오팔린실사', '계정이 아직 없는 LAB_OPALIN');
  assert.equal(관문.편형식판정('LAB_OPALIN_hello_20261208', { 판: [{ 계정: 'lab-us-youtube' }] }), null, '비몽골 계정만 적힌 편은 제외');
  assert.equal(관문.편형식판정('LAB_오팔린인사_20261208', { 계정: ['lab-us-youtube', 'lab-jp-tiktok'] }), null);
  assert.equal(관문.편형식판정('LAB_새이야기_20261208', {}), null);
  // 성과 표(게시성과나라)도 같은 셈 — 모르면 줄 편
  assert.equal(나라.형식Of({ 형식: '이야기' }, 'LAB_노래_새노래_20261205'), '이야기');
  assert.equal(나라.형식Of({}, 'LAB_노래_새노래_20261205'), '노래');
  assert.equal(나라.형식Of({ 포맷: '현지어인사' }, 'LAB_오팔린인사_mn_20261208'), '오팔린실사');
  assert.equal(나라.형식Of({ 포맷: '현지어인사' }), 나라.LINE_PIECE);
  assert.equal(나라.형식Of(null, 'LAB_OPALIN_hello_20261208'), '오팔린실사');
  // ㉖ 대상: 「형식: 이야기」인 노래 이름 폴더는 대상, 「형식: 노래」는 제외
  assert.deepEqual(관문.대상({ name: 'LAB_노래_새노래_20261205', prep: { 브랜드: 'LAB', 형식: '이야기' } }), { 대상: true });
  assert.equal(관문.대상({ name: 'LAB_새이야기_mn_20261205', prep: { 브랜드: 'LAB', 형식: '노래' } }).대상, false);
});

test('12-07 v2 확인 검수 GB7 — 대상: 보통 실행은 LAB 브랜드 · STORY_FROM 날짜를 오팔린실사 · 손글씨이름 갈래보다 먼저 보고, --강제는 그대로 넘는다', () => {
  const 옛오팔린 = { name: 'LAB_오팔린인사_mn_20261130', prep: { 브랜드: 'LAB' } };
  const 옛 = 관문.대상(옛오팔린);
  assert.equal(옛.대상, false);
  assert.match(옛.까닭, new RegExp(관문.STORY_FROM));
  assert.deepEqual(관문.대상(옛오팔린, { 강제: true }), { 대상: true, 형식: '오팔린실사' });
  const 남의오팔린 = { name: 'PULSE_오팔린인사_mn_20261208', prep: { 브랜드: 'PULSE', 형식: '오팔린실사' } };
  assert.deepEqual(관문.대상(남의오팔린), { 대상: false, 까닭: 'LAB 편이 아니다' });
  assert.deepEqual(관문.대상(남의오팔린, { 강제: true }), { 대상: true, 형식: '오팔린실사' });
  assert.match(관문.대상({ name: 'LAB_손글씨이름_mn_20261130', prep: { 브랜드: 'LAB' } }).까닭, /날짜/, '옛 손글씨이름 편은 날짜로 먼저 빠진다');
  assert.equal(관문.대상({ name: 'LAB_손글씨이름_mn_20261130', prep: { 브랜드: 'LAB' } }, { 강제: true }).대상, false, '--강제여도 손글씨이름은 짜임을 보지 않는다');
  assert.deepEqual(관문.대상({ name: 'LAB_오팔린인사_mn_20261208', prep: { 브랜드: 'LAB' } }), { 대상: true, 형식: '오팔린실사' });
});

test('12-07 v2 확인 검수 GB5 · CB1 · GB6 — 입모양 기록은 지금 게시 영상(해시 먼저, 없으면 이름)의 것만 · 걸림 N건 · 영상마다 잰 길이(없으면 칸표)', (t) => {
  const crypto = require('node:crypto');
  const 뿌리 = fs.mkdtempSync(path.join(os.tmpdir(), '이야기관문-v2-'));
  t.after(() => fs.rmSync(뿌리, { recursive: true, force: true }));
  const prep = { 브랜드: 'LAB', 형식: '오팔린실사' };
  const 해시 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
  const 편 = (name, 영상들 = { '01-instagram': Buffer.alloc(500) }) => {
    const dir = path.join(뿌리, name);
    fs.mkdirSync(path.join(dir, '게시'), { recursive: true });
    for (const [판, buf] of Object.entries(영상들)) { fs.mkdirSync(path.join(dir, '게시', 판)); fs.writeFileSync(path.join(dir, '게시', 판, 'video.mp4'), buf); }
    return { dir, name, prep };
  };
  const 입 = (b, 값, 자리 = '게시/video_입모양/입모양.json') => { fs.mkdirSync(path.dirname(path.join(b.dir, 자리)), { recursive: true }); fs.writeFileSync(path.join(b.dir, 자리), JSON.stringify(값)); };
  const 입모양 = (list) => list.filter((f) => f.code === 'lab-real-lipsync');
  // 해시가 맞는 기록(대문자도) · 걸림 2 → 입모양 걸림 2건
  const 가 = 편('LAB_오팔린걸림_mn_20261208');
  입(가, { 영상: '../01-instagram/video.mp4', 영상sha256: 해시(Buffer.alloc(500)).toUpperCase(), 걸림: 2, 컷: [] });
  const 걸림 = 입모양(관문.storyFindings(가));
  assert.deepEqual(걸림.map((f) => f.level), ['확인할 것']);
  assert.match(걸림[0].message, /입모양 걸림 2건/);
  // 「걸림」 수가 없으면 컷 판정으로 센다
  입(가, { 영상sha256: 해시(Buffer.alloc(500)), 컷: [{ 판정: '걸림' }, { 판정: '확인' }] });
  assert.match(입모양(관문.storyFindings(가))[0].message, /입모양 걸림 1건/);
  // 해시가 다르면 이름이 같아도 지금 영상 기록이 아니다 → 기록 없음
  입(가, { 영상: 'video.mp4', 영상sha256: 'e'.repeat(64), 걸림: 0, 컷: [] });
  const 다른 = 입모양(관문.storyFindings(가));
  assert.equal(다른.length, 1);
  assert.match(다른[0].message, /기록 없음/);
  // 해시가 없으면 파일 이름으로 — 같은 이름 · 걸림 0은 조용하고, 다른 이름은 기록 없음
  입(가, { 영상: 'video.mp4', 걸림: 0, 컷: [] });
  assert.deepEqual(입모양(관문.storyFindings(가)), []);
  입(가, { 영상: 'draft.mp4', 걸림: 0, 컷: [] });
  assert.match(입모양(관문.storyFindings(가))[0].message, /기록 없음/);

  // 게시 영상 둘 — 영상마다 제 해시 항목의 잰 길이. 하나라도 26초를 넘으면 lab-real-runtime
  const [짧은, 긴] = [Buffer.alloc(600), Buffer.alloc(700)];
  const 나 = 편('LAB_오팔린두판_mn_20261208', { '01-instagram': 짧은, '02-youtube': 긴 });
  입(나, { 영상: 'video.mp4', 걸림: 0, 컷: [] });
  // 12-07 GC2 · GA2: 두 판이 다 video.mp4이고 판을 가릴 수 없는 해시 없는 옛 기록뿐이면 영상마다 다시 잴 안내
  assert.deepEqual(입모양(관문.storyFindings(나)).map((f) => f.where), ['게시/01-instagram/video.mp4', '게시/02-youtube/video.mp4']);
  const 지문 = (항목) => fs.writeFileSync(path.join(나.dir, '게시', '미디어지문.json'), JSON.stringify({ 항목 }));
  const 잰 = (길이초) => ({ 지문: { 파일: { 길이초 } } });
  const 길이 = () => 관문.storyFindings(나).filter((f) => f.code === 'lab-real-runtime');
  지문({ [해시(짧은)]: 잰(20), [해시(긴)]: 잰(28) });
  const 넘음 = 길이();
  assert.equal(넘음.length, 1, '둘째 판이 28초');
  assert.match(넘음[0].message, /28초/);
  assert.match(넘음[0].message, /02-youtube/);
  지문({ [해시(짧은)]: 잰(20), [해시(긴)]: 잰(24) });
  assert.deepEqual(길이(), []);
  // 잰 값이 없는 영상(항목 없음 · 0 · null · 빈 글)은 칸표 길이로 — 칸표 22초면 조용, 31.85초면 걸린다
  const 짧은칸 = 좋은칸.map((c, i) => [c[0], `${(i * 2.2).toFixed(2)}–${((i + 1) * 2.2).toFixed(2)}`, '2.20', c[3], c[4], c[5]]);
  for (const 빈 of [undefined, 0, null, '']) {
    지문({ [해시(짧은)]: 잰(20), ...(빈 === undefined ? {} : { [해시(긴)]: 잰(빈) }) });
    fs.writeFileSync(path.join(나.dir, '기획.md'), 기획(기본위, 짧은칸));
    assert.deepEqual(길이(), [], `잰 값 ${JSON.stringify(빈)} — 칸표 22초`);
    fs.writeFileSync(path.join(나.dir, '기획.md'), 기획(기본위, 좋은칸));
    const 칸표 = 길이();
    assert.equal(칸표.length, 1, `잰 값 ${JSON.stringify(빈)} — 칸표 31.85초`);
    assert.match(칸표[0].message, /31\.85초/);
  }
});

test('12-07 v2 확인 검수 GC7 · CC3 · GC6 · GC17 — 실사기록: 미흡 최종확인은 해시를 주지 않고, 준 우선해시 밖으로 넘어가지 않으며, 게시 영상과 안 맞는 초안 지문은 고르지 않는다', (t) => {
  const 실사기록 = require('../tools/lib/실사기록.js');
  const 뿌리 = fs.mkdtempSync(path.join(os.tmpdir(), '이야기관문-실사기록-'));
  t.after(() => fs.rmSync(뿌리, { recursive: true, force: true }));
  const 새편 = (name) => { const dir = path.join(뿌리, name); fs.mkdirSync(path.join(dir, '게시'), { recursive: true }); return dir; };
  const [가, 나, 다] = ['ab', 'cd', 'ef'].map((c) => c.repeat(32));
  // GC7 · CC3 — 최종확인.json이 미흡이면 그 해시를 쓰지 않고 이력의 마지막 통과 줄로, 통과 · 작은 흠이면 그 해시
  const 확인편 = 새편('확인');
  const 확인 = (결과) => fs.writeFileSync(path.join(확인편, '게시', '최종확인.json'), JSON.stringify({ 결과, 파일: [{ sha256: 가 }] }));
  확인('미흡');
  assert.deepEqual(실사기록.최종확인해시들(확인편), [], '이력도 없으면 빈 배열');
  fs.writeFileSync(path.join(확인편, '게시', '최종확인_이력.jsonl'), `${JSON.stringify({ 결과: '통과', 파일: [{ sha256: 나 }] })}\n${JSON.stringify({ 결과: '미흡', 파일: [{ sha256: 가 }] })}\n`);
  assert.deepEqual(실사기록.최종확인해시들(확인편), [나]);
  확인('작은 흠');
  assert.deepEqual(실사기록.최종확인해시들(확인편), [가]);
  // GC6 — 우선해시를 주면 그 안에서만: 맞는 항목이 없으면 최종확인 해시(가) 항목이 있어도 null
  const 항목들 = { [가]: { 시각: '2026-12-09' }, [나]: { 시각: '2026-12-08' } };
  assert.equal(실사기록.지문항목고르기(확인편, 항목들, [다]), null);
  assert.equal(실사기록.지문항목고르기(확인편, 항목들, [나.toUpperCase()])[0], 나);
  assert.equal(실사기록.지문항목고르기(확인편, 항목들)[0], 가, '우선해시가 없으면 최종확인 해시');
  // GC17 — 해시가 없는 편: 게시 영상이 디스크에 있는데 이름 · 바이트가 맞는 항목이 없으면 null, 맞으면 그 항목, 게시 영상이 없으면 가장 늦은 항목
  const 해시없음 = 새편('해시없음');
  const 초안 = { [다]: { 경로: '초안/video.mp4', 바이트: 999, 시각: '2026-12-09' } };
  assert.equal(실사기록.지문항목고르기(해시없음, 초안)[0], 다, '게시 영상이 없으면 가장 늦은 항목');
  fs.mkdirSync(path.join(해시없음, '게시', '01-instagram'));
  fs.writeFileSync(path.join(해시없음, '게시', '01-instagram', 'video.mp4'), Buffer.alloc(321));
  assert.equal(실사기록.지문항목고르기(해시없음, 초안), null, '상관없는 초안 지문을 고르지 않는다');
  // 12-07 GD4 · GA1: 이름 · 바이트가 맞아도 열쇠가 그 파일의 실제 SHA-256과 다르면 null, 실제 해시 열쇠면 고른다
  assert.equal(실사기록.지문항목고르기(해시없음, { ...초안, [나]: { 경로: '게시/01-instagram/video.mp4', 바이트: 321, 시각: '2026-12-01' } }), null, '이름 · 바이트만 같은 옛 항목');
  const 실해시 = require('node:crypto').createHash('sha256').update(Buffer.alloc(321)).digest('hex');
  const 맞는항목 = { 경로: '게시/01-instagram/video.mp4', 바이트: 321, 시각: '2026-12-01' };
  assert.equal(실사기록.지문항목고르기(해시없음, { ...초안, [나]: { ...맞는항목, 시각: '2026-12-09' }, [실해시]: 맞는항목 })[0], 실해시, '실제 SHA-256 열쇠 항목');
  assert.equal(실사기록.지문항목고르기(해시없음, { [실해시.slice(0, 12).toUpperCase()]: 맞는항목 })[0], 실해시.slice(0, 12).toUpperCase(), '12자리 이상 앞자리 열쇠도 실제 해시와 맞으면');
});

test('12-07 GC1 · GC2 · GC3 · GA2 — 입모양 기록은 서로 다른 게시 영상(해시)마다 따로 · 해시 맞는 기록이 있으면 그것만 · 해시 없는 옛 기록은 영상 하나뿐이거나 판으로 묶일 때만', (t) => {
  const crypto = require('node:crypto');
  const 뿌리 = fs.mkdtempSync(path.join(os.tmpdir(), '이야기관문-GC2-'));
  t.after(() => fs.rmSync(뿌리, { recursive: true, force: true }));
  const prep = { 브랜드: 'LAB', 형식: '오팔린실사' };
  const 해시 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
  const 편 = (name, 영상들) => {
    const dir = path.join(뿌리, name);
    fs.mkdirSync(path.join(dir, '게시'), { recursive: true });
    for (const [판, buf] of Object.entries(영상들)) { fs.mkdirSync(path.join(dir, '게시', 판)); fs.writeFileSync(path.join(dir, '게시', 판, 'video.mp4'), buf); }
    return { dir, name, prep };
  };
  const 입 = (b, 자리, 값) => { fs.mkdirSync(path.dirname(path.join(b.dir, 자리)), { recursive: true }); fs.writeFileSync(path.join(b.dir, 자리), JSON.stringify(값)); };
  const 입모양 = (b) => 관문.storyFindings(b).filter((f) => f.code === 'lab-real-lipsync');
  const [인스타, 유튜브] = [Buffer.alloc(800), Buffer.alloc(900)];

  // 인스타판만 기록이 있으면 유튜브판 영상 경로를 짚고, 안내는 그 판의 --밖으로
  const 가 = 편('LAB_오팔린두판기록_mn_20261208', { '01-instagram': 인스타, '02-youtube': 유튜브 });
  입(가, '게시/01-instagram/video_입모양/입모양.json', { 영상: 'video.mp4', 영상sha256: 해시(인스타), 걸림: 0, 컷: [] });
  const 빠짐 = 입모양(가);
  assert.equal(빠짐.length, 1);
  assert.equal(빠짐[0].where, '게시/02-youtube/video.mp4');
  assert.match(빠짐[0].message, /지금 게시 영상\(게시\/02-youtube\/video\.mp4\)의 입모양검사 기록 없음/);
  assert.match(빠짐[0].message, /게시\/02-youtube\/video\.mp4 --종류 말 --밖 게시\/02-youtube\/video_입모양/);
  입(가, '게시/02-youtube/video_입모양/입모양.json', { 영상: 'video.mp4', 영상sha256: 해시(유튜브), 걸림: 2, 컷: [] });
  const 유튜브걸림 = 입모양(가);
  assert.equal(유튜브걸림.length, 1);
  assert.match(유튜브걸림[0].message, /입모양 걸림 2건\(게시\/02-youtube\/video_입모양\/입모양\.json\)/);
  입(가, '게시/02-youtube/video_입모양/입모양.json', { 영상: 'video.mp4', 영상sha256: 해시(유튜브), 걸림: 0, 컷: [] });
  assert.deepEqual(입모양(가), [], '두 판 모두 제 해시 기록이 있으면 조용');

  // 해시 맞는 기록이 있으면 같은 이름의 해시 없는 옛 기록(걸림 1)을 섞지 않는다
  const 나 = 편('LAB_오팔린옛기록_mn_20261208', { '01-instagram': 인스타 });
  입(나, '게시/입모양.json', { 영상: 'video.mp4', 걸림: 1, 컷: [] });
  assert.match(입모양(나)[0].message, /입모양 걸림 1건/, '영상이 하나뿐이면 해시 없는 옛 기록도 보조로 본다');
  입(나, '게시/01-instagram/video_입모양/입모양.json', { 영상: 'video.mp4', 영상sha256: 해시(인스타), 걸림: 0, 컷: [] });
  assert.deepEqual(입모양(나), [], '해시 맞는 기록만으로 판정');

  // 두 판 다 video.mp4 · 해시 없는 기록뿐: 판 폴더 아래 기록이나 「영상」의 판 폴더로 묶이면 인정, 못 묶으면 다시 잴 안내
  const 다 = 편('LAB_오팔린해시없는두판_mn_20261208', { '01-instagram': 인스타, '02-youtube': 유튜브 });
  입(다, '게시/01-instagram/video_입모양/입모양.json', { 영상: 'video.mp4', 걸림: 0, 컷: [] });
  assert.deepEqual(입모양(다).map((f) => f.where), ['게시/02-youtube/video.mp4'], '판 폴더 아래 기록은 그 판에만');
  입(다, '게시/입모양.json', { 영상: '../02-youtube/video.mp4', 걸림: 0, 컷: [] });
  assert.deepEqual(입모양(다), [], '「영상」의 판 폴더로 묶인 기록');
  입(다, '게시/입모양.json', { 영상: 'video.mp4', 걸림: 0, 컷: [] });
  assert.deepEqual(입모양(다).map((f) => f.where), ['게시/02-youtube/video.mp4'], '판을 못 가리는 기록은 유튜브판 기록이 아니다');

  // 두 판이 같은 내용(같은 해시)이면 한 영상 — 해시 없는 기록 하나로 둘 다 본다
  const 라 = 편('LAB_오팔린같은영상_mn_20261208', { '01-instagram': 인스타, '02-youtube': 인스타 });
  입(라, '게시/video_입모양/입모양.json', { 영상: 'video.mp4', 걸림: 0, 컷: [] });
  assert.deepEqual(입모양(라), []);
});

test('12-07 GC4 · GA3 — 게시 영상이 디스크에 없고 최종확인 해시가 있으면 그 해시와 맞는 입모양 기록만 본다(초안 기록이 최종본 기록 없음을 가리지 않는다)', (t) => {
  const 뿌리 = fs.mkdtempSync(path.join(os.tmpdir(), '이야기관문-GC4-'));
  t.after(() => fs.rmSync(뿌리, { recursive: true, force: true }));
  const dir = path.join(뿌리, 'LAB_오팔린최종본_mn_20261208');
  fs.mkdirSync(path.join(dir, '게시'), { recursive: true });
  const b = { dir, name: path.basename(dir), prep: { 브랜드: 'LAB', 형식: '오팔린실사' } };
  const [최종, 초안] = ['5a', '6b'].map((c) => c.repeat(32));
  const 입 = (값) => fs.writeFileSync(path.join(dir, '게시', '입모양.json'), JSON.stringify(값));
  const 입모양 = () => 관문.storyFindings(b).filter((f) => f.code === 'lab-real-lipsync');
  입({ 영상: 'video.mp4', 영상sha256: 초안, 걸림: 0, 컷: [] });
  assert.deepEqual(입모양(), [], '최종확인 해시가 없으면(기획 · 굽기 단계) 읽힌 기록을 모두 본다');
  fs.writeFileSync(path.join(dir, '게시', '최종확인.json'), JSON.stringify({ 결과: '통과', 파일: [{ 경로: 'video.mp4', sha256: 최종 }] }));
  const 초안만 = 입모양();
  assert.equal(초안만.length, 1);
  assert.match(초안만[0].message, /최종확인한 영상.*입모양검사 기록 없음/);
  입({ 영상: 'video.mp4', 걸림: 0, 컷: [] });
  assert.equal(입모양().length, 1, '해시 없는 기록도 최종본 기록이 아니다');
  입({ 영상: 'video.mp4', 영상sha256: 최종.toUpperCase(), 걸림: 0, 컷: [] });
  assert.deepEqual(입모양(), []);
  입({ 영상: 'video.mp4', 영상sha256: 최종, 걸림: 3, 컷: [] });
  assert.match(입모양()[0].message, /입모양 걸림 3건/);
});

test('12-07 GC6 — 26초 상한(lab-real-runtime)은 LAB 몽골어 오팔린 학습 편에만: _en_ · _us_ · _jp_ · 비몽골 언어 · 공모전 · 광고 편은 길이를 보지 않고 입모양 권장만', (t) => {
  const 뿌리 = fs.mkdtempSync(path.join(os.tmpdir(), '이야기관문-GC6-'));
  t.after(() => fs.rmSync(뿌리, { recursive: true, force: true }));
  const 편 = (name, prep = {}, 입모양 = true) => {
    const dir = path.join(뿌리, name);
    fs.mkdirSync(path.join(dir, '게시'), { recursive: true });
    fs.writeFileSync(path.join(dir, '기획.md'), 기획(기본위, 좋은칸)); // 칸표 31.85초
    if (입모양) fs.writeFileSync(path.join(dir, '게시', '입모양.json'), '{"영상":"video.mp4","걸림":0,"컷":[]}');
    return { dir, name, prep: { 브랜드: 'LAB', ...prep } };
  };
  assert.deepEqual(레벨(관문.storyFindings(편('LAB_오팔린귀테스트_mn_20261208'))), ['확인할 것:lab-real-runtime'], '몽골 편은 26초 상한');
  assert.deepEqual(레벨(관문.storyFindings(편('LAB_오팔린귀테스트_20261208'))), ['확인할 것:lab-real-runtime'], '꼬리표가 없으면 몽골어 기본');
  for (const [이름, prep] of [
    ['LAB_오팔린귀테스트_en_20261208', {}],
    ['LAB_오팔린귀테스트_us_20261208', {}],
    ['LAB_OPALIN_hello_jp_20261208', {}],
    ['LAB_오팔린귀테스트언어_20261208', { 언어: 'en' }],
    ['LAB_오팔린공모_mn_20261208', {}],
    ['LAB_오팔린출품편_mn_20261208', { 공모전: true }],
    ['LAB_오팔린인사_AD_mn_20261208', {}],
    ['LAB_오팔린인사광고_mn_20261208', {}],
    ['LAB_오팔린인사_mn_20261209', { 광고: true }],
  ]) {
    assert.equal(관문.대상({ name: 이름, prep: { 브랜드: 'LAB', ...prep } }).형식, '오팔린실사', 이름);
    assert.deepEqual(관문.storyFindings(편(이름, prep)), [], `${이름} — 26초 상한 없음`);
  }
  assert.deepEqual(레벨(관문.storyFindings(편('LAB_오팔린귀테스트입없음_en_20261208', {}, false))), ['확인할 것:lab-real-lipsync'], '실사 입모양 권장은 그대로');
});

test('12-09 교차 검수 A1·CA1·GA1·CA4 — PULSE실사 경계 판정(피아노아저씨·택시우산·다시우산·drivetime 비오탐) 및 오팔린실사↔PULSE실사 호환·AI표시관문', () => {
  for (const 이름 of [
    'LAB_피아노아저씨_mn_20261210',
    'LAB_택시우산_mn_20261210',
    'LAB_다시우산을쓴몽글_mn_20261209',
    'LAB_노아의방주_mn_20261210',
    'LAB_drivetime_mn_20261210',
    'LAB_impulse_mn_20261210',
  ]) {
    assert.equal(관문.편형식판정(이름, {}), null, `${이름} — 실사로 오탐 금지`);
  }
  for (const 이름 of [
    'LAB_손글씨이름_노아_mn_20261210',
    'LAB_노아_손글씨이름_mn_20261210',
    'LAB_시우_몽골이름_mn_20261210',
  ]) {
    assert.equal(관문.편형식판정(이름, {}), '손글씨이름', `${이름} — 손글씨이름 우선`);
  }
  for (const 이름 of [
    'LAB_리벳인사_mn_20261209',
    'LAB_녹틴진짜_mn_20261208',
    'LAB_윤슬_인사_mn_20261210',
    'LAB_노아실사_mn_20261210',
    'LAB_RIVET_intro_mn_20261210',
    'LAB_PULSE실사_인사_mn_20261210',
  ]) {
    assert.equal(관문.편형식판정(이름, {}), 'PULSE실사', `${이름} — PULSE실사 판정`);
  }
  assert.equal(관문.같은칸형식인가('PULSE실사', '오팔린실사'), true);
  assert.equal(관문.같은칸형식인가('PULSE실사', '손글씨이름'), false);
  const ai = require('../tools/lib/AI표시관문.js');
  const sig = ai.aiEvidenceItems({ name: 'LAB_신규편_mn_20261210', dir: os.tmpdir(), prep: { 브랜드: 'LAB', 형식: 'PULSE실사', 실사포맷: '현지어인사' } }, []);
  assert.ok(sig.some((x) => x.kind === 'realistic'), 'PULSE실사 · 실사포맷도 AI표시관문 실사 신호로 잡힌다');
});

test('GC2 — 명시 폴더 접두가 몽골 이름 낱말보다 먼저다(LAB_참여그래픽_손글씨이름_mn_… 은 참여그래픽)', () => {
  assert.equal(관문.편형식판정('LAB_참여그래픽_손글씨이름_mn_20261216'), '참여그래픽');
  assert.equal(관문.편형식판정('LAB_댓글참여_몽골이름_mn_20261216'), '댓글참여');
  assert.equal(관문.편형식판정('LAB_손글씨이름_참여그래픽_mn_20261216'), '손글씨이름');
  assert.equal(관문.편형식판정('LAB_몽골이름한글3_mn_20261216'), '손글씨이름', '접두 없는 몽골 이름 편은 예전 그대로');
});

test('2026-12-10 r2 GE5 — 오팔린 명시 접두가 「손글씨이름」 부분 문자열보다 먼저다', () => {
  assert.equal(관문.편형식판정('LAB_오팔린_손글씨이름_mn_20261216', {}), '오팔린실사');
  assert.equal(관문.편형식판정('LAB_OPALIN_몽골이름_mn_20261216', {}), '오팔린실사');
  assert.equal(관문.편형식판정('LAB_겨울_손글씨이름_mn_20261216', {}), '손글씨이름');
  assert.equal(관문.편형식판정('LAB_손글씨이름_노민_mn_20261216', {}), '손글씨이름');
});

test('날짜 뒤에 영문자 하나가 붙은 폴더도 12-15부터 퇴역 출연을 막는다', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lab-story-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.writeFileSync(path.join(dir, '기획.md'), 기획());
  const 걸림 = (name) => 코드(관문.storyFindings({ dir, name, prep: { 브랜드: 'LAB' } }));
  assert.deepEqual(걸림('LAB_가게_mn_20261214b'), []);
  for (const 이름 of ['LAB_가게_mn_20261215b', 'LAB_가게_mn_20261215B']) {
    assert.ok(걸림(이름).includes('lab-story-mascot-human-role'));
    assert.ok(걸림(이름).includes('lab-story-long-runtime'));
  }
});

function 개편기획() {
  const 검사 = (글, 준비 = {}, 날짜 = '20261215') => 관문.판정(글, 준비, { 날짜 });
  const 새배역 = (글) => 글.replaceAll('마린이', '솔리오가').replaceAll('마린', '솔리오').replaceAll('까몽이', '노야가').replaceAll('까몽', '노야');
  const 위 = Object.fromEntries(Object.entries(기본위).map(([k, v]) => [k, 새배역(v)]));
  const 표 = (끝 = 2, 첫 = 2) => 좋은칸.map(([번호, , , ...나머지], i) =>
    [번호, '', String(i === 0 ? 첫 : i === 9 ? 끝 : 2), ...나머지.map(새배역)]);
  const 정상 = 기획(위, 표());
  assert.deepEqual(검사(정상), []);
  const 차단 = (글, code, 옛레벨) => {
    const 찾기 = (...args) => 검사(글, ...args).find((f) => f.code === code)?.level;
    assert.equal(찾기(), '고칠 것', code);
    assert.equal(찾기({ 이야기판단: { [code]: '원본과 같은 박자를 살림' } }), '확인할 것');
    assert.equal(찾기({}, '20261214'), 옛레벨);
  };
  return { 검사, 새배역, 위, 표, 정상, 차단 };
}

test('12-15부터 전체와 끝 칸, 배우는 말의 길이를 검사하고 사유가 있으면 확인으로 낮춘다', () => {
  const { 검사, 새배역, 위, 표, 차단 } = 개편기획();
  const 길이 = 'lab-story-long-runtime';
  const 느림 = 'lab-story-slow-cut';
  const 시간표 = (초) => 기획(위, 표(초).map((행, i) => i >= 1 && i <= 3 ? [...행.slice(0, 2), '3', ...행.slice(3)] : 행));
  assert.deepEqual(검사(시간표(3.5)), []); // 24.5초
  차단(시간표(3.6), 길이);
  차단(새배역(기획()), 길이, '확인할 것');
  차단(기획(위, 표(3.6)), 느림);
  const 배우는말 = 표();
  배우는말[2][2] = '3.6';
  차단(기획(위, 배우는말), 느림);
  assert.deepEqual(코드(검사(기획(위, 표(2, 3.3)))), ['lab-story-slow-hook']);
});

test('12-15부터 시작 초만 적은 표도 마지막 칸 길이가 필요하다', () => {
  const { 검사, 위, 표, 차단 } = 개편기획();
  const 머리 = ['#', '초', '크기 · 샷', '새로 일어나는 일', '말 · 글'];
  const 시작만 = 표().map(([번호, , , ...나머지], i) => [번호, String(i * 2), ...나머지]);
  const 글 = 기획(위, 시작만, { 머리 });
  assert.deepEqual(검사(글, {}, '20261214'), []);
  차단(글, 'lab-story-timing-missing');
  assert.match(검사(글)[0].message, /10번 칸/);
  const 범위 = 시작만.map(([번호, 초, ...나머지]) => [번호, 초 + '–' + (Number(초) + 2), ...나머지]);
  assert.deepEqual(검사(기획(위, 범위, { 머리 })), []);
});

test('표현의 앞뒤 수량은 잡고 사건 속 사물의 가짓수, 소유격과 대사는 뺀다', () => {
  const { 검사, 위, 표, 정상, 차단 } = 개편기획();
  const 나열 = 'lab-story-listicle-format';
  for (const 글 of [
    '세 가지 표현', '3가지 표현', '네 마디', '4표현', '다섯 가지 표현', '5마디', '네 가지 표현', '네 개 표현',
    '카페 표현 5개', '여섯 가지 인사', '10가지 표현', '표현 세 개', '인사말 6가지', '한국어 7마디', '10표현',
    '석 마디', '넉 마디', '일곱 문장', '여덟 가지 질문', '아홉 가지 대답', '열 가지 핵심', '표현 4개',
    '세 마디만', '네 문장으로', '3인사말을 배운다', '5표현부터', '세 질문에서', '4 대답이나', '3 핵심까지',
  ]) {
    차단(정상.replace('# 제목', '# 빵집 ' + 글), 나열);
    차단(정상.replace('귓속말 | 머리 글', 글 + ' | 머리 글'), 나열);
  }
  차단(정상.replace('# 제목', '# 빵집 다섯 가지'), 나열);
  for (const k of ['꼴', '한 문장', '첫 2초']) {
    for (const 글 of ['다섯 가지', '다섯 가지 표현', '인사 6가지']) 차단(기획({ ...위, [k]: 글 }, 표()), 나열);
  }
  for (const 글 of ['14가지 맛', '15가지', '네 가지고 있어요', '네 가지는 건 내 거야', '네 표현', '두 마디', '2가지 표현',
    '세 가지 맛', '세 가지 색깔', '재료 세 가지', '반찬 다섯 가지', '과일 여섯 가지', '열 가지 음식']) {
    assert.deepEqual(검사(정상.replace('# 제목', '# ' + 글).replaceAll('귓속말', 글)), [], 글);
  }
  assert.deepEqual(검사(정상.replace('# 제목', '# 숫자 4 말실수')), []);
  for (const 글 of ['반찬 세 가지가 식탁에 쏟아진다', '과일 다섯 가지를 담는다', '네 표현이 이상하다며 웃는다', '다섯 가지를 꺼낸다',
    '솔리오가 18 말했다가 혼난다', '숫자 4 말하다 멈춘다', '손님 3 인사한다', '손님 4 질문한다', '등장 3 문장력이 좋다']) {
    assert.deepEqual(검사(정상.replace('귓속말 | 머리 글', 글 + ' | 머리 글')), [], 글);
  }
  for (const 글 of ['네 가지고 있어요', '세 마디만 해']) assert.deepEqual(검사(정상.replace('사진 찍어!', 글)), [], 글);
});

test('표현 수 뒤에 복수형이나 서술어가 붙어도 제목, 한 문장, 칸표에서 나열을 잡는다', () => {
  const { 정상, 위, 표, 차단 } = 개편기획();
  const 나열 = 'lab-story-listicle-format';
  for (const 제목 of [
    '# 카페 주문, 세 마디면 끝', '# 빵집 필수 3가지 표현들', '# 여행 필수 세 마디입니다',
    '# 3가지 말이다', '# 3가지 말로 끝', '# 3가지 인사말', '# 3가지 질문과 대답',
    '# 여행 가서 자주 하는 세 가지 말실수', '# 카페에서 세 가지 말하는 법', '# 세 가지 질문하는 법',
  ]) 차단(정상.replace('# 제목', 제목), 나열);
  const 요약 = '빵집에서 자주 쓰는 3가지 표현이다';
  차단(기획({ ...위, '한 문장': 요약 }, 표()), 나열);
  차단(정상.replace('# 제목', '# 제목\n한 문장: ' + 요약), 나열);
  차단(정상.replace('# 제목', '# 제목\n한 문장: 네 가지 말버릇을 알려준다'), 나열);
  차단(정상.replace('귓속말 | 머리 글', '세 가지 표현들을 차례로 보여준다 | 머리 글'), 나열);
});

test('숫자 다음에 오는 동사 활용과 다른 뜻의 복합어는 표현 수에서 뺀다', () => {
  const { 검사, 정상 } = 개편기획();
  for (const 글 of [
    '숫자 4 말실수', '솔리오가 18 말했다가 혼난다', '3번 말합니다', '3번 인사한다', '3번 인사드린다',
    '3가지 인사이트', '세 가지 인사이트', '3번 말없이 웃는다', '3번 말린다', '네 표현이 이상하다며 웃는다',
    '3 말합니다', '3 인사한다', '3 인사드린다', '3 말없이 웃는다', '3 말린다', '3 말다', '3 인사이동',
    '4 질문자', '4 질문지', '4 대답시켰다', '4 표현력', '4 표현하는 법', '4 문장부호', '4 말풍선', '4 말투',
  ]) {
    assert.deepEqual(검사(정상.replace('# 제목', '# ' + 글)), [], 글);
    assert.deepEqual(검사(정상.replace('귓속말 | 머리 글', 글 + ' | 머리 글')), [], 글);
  }
});

test('나열 번호는 같은 분모의 두 단계를 서로 다른 칸에서 찾아야 한다', () => {
  const { 검사, 정상, 차단 } = 개편기획();
  const 나열 = 'lab-story-listicle-format';
  const 두칸 = (첫, 다음) => 정상.replace('머리 글 · 노야', 첫).replace('사진 찍어!', 다음);
  for (const [첫, 다음] of [
    ['케이크 1/3을 잘라', '케이크 2/3를 먹어'], ['1/3씩', '2/3만'], ['11/30', '12/31'], ['1/3', '1/3'],
    ['1/4', '2/5'], ['1/2', '2/2'], ['1/5', '6/5'], ['케이크 1/3조각', '2/3컵'], ['1/3스푼', '2/3개'],
    ['별점 1/5', '별점 5/5!'], ['점수 3/10', '점수 10/10'], ['평점 4/5', '평점 5/5'],
    ['페이지 1/5', '쪽 2/5'], ['레벨 1/3', '등급 2/3'], ['출구 1/4', '호선 3/4'], ['만점 5/5', '학점 3/5'],
    ['별점 1/5', '2/5'],
  ]) {
    assert.deepEqual(검사(두칸(첫, 다음)), [], 첫 + ' ' + 다음);
  }
  for (const [첫, 다음] of [
    ['**1/3**', '(2/3) 사진'], ['『1/3』', '『2/3』'], ['"1/3"', '"2/3"'], ['“1/4”', '“2/4”'],
    ['‘1/5’', '‘5/5’'], ["'1/6'", "'2/6'"], ['«1/7»', '«2/7»'], ['머리 1 / 10,', '단계 10/10!'], ['1/3 1/4', '2/4'],
    ['별점 4/5, 1/5', '2/5'],
  ]) 차단(두칸(첫, 다음), 나열);
  assert.deepEqual(검사(정상.replace('귓속말 | 머리 글', '1/5 귓속말 | 2/5 머리 글')), []);
  for (const n of [3, 4, 5, 12]) {
    const 하나 = 정상.replace('귓속말 | 머리 글', `1/${n} 귓속말 | 1/${n} 머리 글`);
    assert.deepEqual(검사(하나), []);
    차단(하나.replace('사진 찍어!', `2/${n} 사진 찍어!`), 나열);
  }
});

test('12-15 칸표에 사건이나 말 열이 없어도 누락된 내용과 남은 열의 나열 번호를 검사한다', () => {
  const { 검사, 위, 표 } = 개편기획();
  const 머리 = ['#', '초', '길이', '크기 · 샷', '새로 일어나는 일', '말 · 글'];
  for (const 제외 of [[4], [5], [4, 5]]) {
    const 남긴칸 = (행) => 행.filter((_, i) => !제외.includes(i));
    const 칸 = 표();
    const 읽기 = () => 코드(검사(기획(위, 칸.map(남긴칸), { 머리: 남긴칸(머리) })));
    assert.equal(읽기().includes('lab-story-empty-event'), 제외.includes(4));
    assert.ok(!읽기().includes('lab-story-listicle-format'));
    for (const 열 of [4, 5]) {
      칸[0][열] = '1/3 첫 번째';
      칸[1][열] = '2/3 두 번째';
    }
    assert.equal(읽기().includes('lab-story-listicle-format'), 제외.length === 1);
  }
});

test('12-15 퇴역 출연은 개별 사유와 전체 사유로도 낮출 수 없고 명시적 금지와 대체 안내만 허용한다', () => {
  const { 검사, 정상 } = 개편기획();
  const code = 'lab-story-mascot-human-role';
  const 출연차단 = (글, 예) => {
    assert.deepEqual(검사(글, {}, '20261214'), [], 예);
    for (const 이야기판단 of [{}, { [code]: '특별 출연으로 처리' }, { 전체: '다른 편과 같은 배역' }]) {
      const 결과 = 검사(글, { 이야기판단 });
      assert.deepEqual(레벨(결과), ['고칠 것:' + code], 예);
      assert.doesNotMatch(결과[0].message, /이야기판단|일부러 다르게/);
    }
  };
  for (const 글 of ['마린이 금지 구역에 들어가다 넘어진다', '까몽이 은퇴식 케이크를 엎는다', '마린 사용 금지', '까몽 제외']) {
    출연차단(정상.replace('귓속말 | 머리 글', 글 + ' | 머리 글'), 글);
    출연차단(정상.replace('머리 글 · 노야', 글), 글);
  }
  for (const 배역 of [
    '까몽 사장님', '마린 (빵집 사장님)', '사장님 = 까몽', '까몽 교수님', '마린 알바', '까몽이 빵집 사장님을 맡는다', '| 간호사 | 마린 |',
    '마린이 사장님께 인사한다', '까몽과 빵집 사장님이 함께 등장', '까몽 사장님이 계산하지 않고 도망간다', '마린: 빵이 아니라 떡이에요',
    '목소리만 마린', '몽글의 친구 까몽', '까몽 대신 사장님', '솔리오 대신 까몽', '솔리오 대신 까몽을 쓴다',
    '마린이 금지 구역에 들어간다', '까몽이 은퇴식 케이크를 엎는다', '마린 금지선', '마린이 금지 표지를 읽는다',
    '마린이 금지 구역에 들어가다 넘어진다',
    '마린을 제외하고 혼자 달린다', '마린·까몽 출연 금지 — 까몽이 달린다', '마린' + ' '.repeat(25) + '퇴역',
    '마린은 쓰지 않고 ' + '새 배역만 '.repeat(13) + '쓴다', '아쿠아마린 앞에 마린이 선다',
    '까몽 은퇴 파티', '마린은 퇴역 군인', '까몽이 제외하고 혼자 달린다', '마린은 퇴역했는데 까몽은 웃는다',
    '마린은 퇴역하고 까몽은 웃는다', '퇴역' + ' '.repeat(41) + '마린', '「마린 사용 금지\n이게 뭐야?」',
    '"마린 사용 금지"', "'까몽 제외'", '‘까몽 미사용’', '『마린 출연 불가』', '«마린 퇴역»',
    '마린은 퇴역, 까몽이 웃는다', '몽글 「마린은 퇴역했어」', '“까몽은 쓰지 않는다”', '마린\n사용 금지', '마린' + ' '.repeat(26) + '퇴역',
    '까몽이 사장님 없이 빵집을 지킨다', '까몽은 은퇴해서 빵집 사장님이 됐다', '마린은 퇴역했다 돌아온다',
    '까몽은 배제하지 않는다', '까몽은 은퇴, 이번 화에 깜짝 등장', '까몽 퇴역(이번 화만 특별 출연)',
    '까몽은 퇴역, 솔리오 옆에 깜짝 출연',
    '까몽은 출연하지 않고 구경한다', '마린은 은퇴해서', '까몽은 퇴역하여', '까몽은 쓰지 않는다 돌아온다',
    '마린 없이 시작해 다시 나온다', '까몽 출연 없이 진행, 끝에 카메오', '까몽(퇴역) 이번 화만 등장',
    '마린(퇴역, 특별 출연)', '까몽은 쓰지 않는다(이번 화는 예외)', '마린 대신 유주를 쓴다(마지막에 복귀)',
    '마린 대신 유주(이번 화만 특별 출연)를 쓴다', '까몽은 쓰지 않고 유주(깜짝 등장)를 쓴다',
    '마린은 퇴역했다 - 돌아온다', '퇴역 마스코트: 마린·까몽, 이번 화만 등장', '까몽 대신 솔리오를 쓴다며 웃는다',
    '## 지킬 교훈\n까몽 사장님\n## 등장인물\n마린',
  ]) {
    출연차단(정상 + '\n## 배역\n' + 배역, 배역);
  }
  const 안내문 = 검사(정상 + '\n## 배역\n까몽 사장님').find((f) => f.code === code).message;
  for (const 문장 of [
    '사장님 역에 마린 · 까몽은 쓰지 않는다', '마린 · 까몽은 퇴역하여 쓰지 않는다', '마린·까몽 출연 금지', '마린과 까몽을 등장시키지 않는다',
    '퇴역 마스코트(마린·까몽) 출연 금지', '마린·까몽(퇴역)', '마린 사장님 금지', '마린 사장님 역은 사용하지 않는다',
    '마린은 더 이상 쓰지 않는다', '마린·까몽 없이', '마린·까몽 제외', '[마린/까몽] 미사용', '마린, 까몽 출연 불가',
    '마린은 퇴역 대상', '마린은 퇴역 캐릭터', '마린은 퇴역 처리', '마린은 퇴역하고 까몽은 제외',
    '마린은 퇴역했지만 까몽도 퇴역', '마린은 퇴역했는데 까몽은 등장 금지', '마린(퇴역) / 까몽(퇴역)',
    '까몽 대신 솔리오를 쓴다', '마린 대신 펠트 한국인 사장님을 쓴다', '사장님 역은 마린 대신 펠트 배우로 한다',
    '까몽은 퇴역, 사장님은 솔리오가 맡는다', '마린·까몽 출연 금지 — 오리지널 5종만 출연한다', '까몽 대신 솔리오를 등장시킨다',
    안내문, '마린·까몽 출연 금지(12-15 개편)', '마린·까몽[퇴역]', '마린·까몽 없이 오리지널 5종으로 간다',
    ...['—', '–', '→', '-'].map((기호) => '마린·까몽 출연 금지 ' + 기호 + ' 오리지널 5종만 쓴다'),
    '마린·까몽은 쓰지 않고 오리지널 5종만 쓴다', '마린은 나오지 않으며 유주가 등장한다',
    '마린·까몽은 쓰지 않고 이번 편부터는 모든 이야기에서 오리지널 마스코트 다섯 종만 쓴다',
    '마린 대신 유주로 간다', '까몽 대신 솔리오를 배정한다', '마린·까몽은 쓰지 않고 모루가 맡는다', '까몽 대신 모루를 등장시킨다', '마린은 퇴역 상태', '마린은 퇴역했다',
    '퇴역 마스코트: 마린·까몽', '까몽 출연 없이 진행', '[까몽] 없이 진행', '까몽은 은퇴해서 더는 쓰지 않는다',
    '까몽 은퇴', '마린 이제 쓰지 않는다', '까몽 이번 화부터 출연하지 않는다',
    '까몽은 은퇴했으므로 앞으로 캐스팅하지 않기로 한다', '마린은 이제 이번 화부터 배정하지 않습니다',
    '마린은 출연시키지 않음(12-15 개편)', '까몽은 퇴역입니다', '마린은 퇴역, 출연 금지',
    '까몽 대신 솔리오를 쓴다(개편)', '마린은 등장하지 않고 펠트 배우를 쓴다', '까몽은 퇴역. 유주가 등장한다',
    '마린 대신 솔리오, 유주를 쓴다', '까몽 대신 노야·비토를 쓴다', '마린은 은퇴(12-15, 개편)',
    '마린블루 셔츠', '마린보이, 마린걸, 마린시티, 마린파크, 마린룩, 마린스키, 마린코프, 마린드, 서브마린',
    '아쿠아마린, 울트라마린, 서브마린, 로즈마린', '「아쿠아마린 반지」를 든다',
    "## 주의\n- 영어 대사는 Let's go 한 번만\n- 마린·까몽 출연 금지\n- 자막은 '안녕' 한 줄",
    "## 주의\n- Let's go, 마린·까몽 출연 금지(영어 don't 포함)",
    '## 주의\n- 자막은 "한 줄\n- 마린·까몽 출연 금지\n- 마지막 줄"',
    '## 지킬 교훈\n마린이 까몽을 부른다\n## 새 배역\n유주와 비토',
  ]) {
    assert.deepEqual(검사(정상 + '\n' + 문장), [], 문장);
  }
});

// ── 첫 줄 시험(lab-story-first-line-test, tools/lib/첫줄시험셈.js) — 장의 시험 계획 3. 임시 뿌리의 사전등록 · 원장 · 결과만 읽는다 ──
{
  const 셈 = require('../tools/lib/첫줄시험셈.js');
  const 틀 = require('./fixtures/첫줄시험틀.js');
  const { 칸들, 줄, 판of, 판칸, 편만들기, 쓰기, 게시 } = 틀;
  const { 경로 } = 셈;
  const 첫코드 = 'lab-story-first-line-test';
  const 첫관문 = require('../tools/lib/LAB이야기관문.js');
  const 묶 = (dir, prep) => ({ dir, name: path.basename(dir), prep: prep || JSON.parse(fs.readFileSync(path.join(dir, '게시', '준비.json'), 'utf8')) });
  const 본 = (dir, prep) => 첫관문.storyFindings(묶(dir, prep));
  const 첫걸림 = (dir, prep) => 본(dir, prep).filter((f) => f.code === 첫코드);
  /** 첫 줄 고칠 것이 식과 차례대로 하나씩 맞는가(다른 걸림 없음) */
  const 잡음 = (dir, 식들, 말 = path.basename(dir), prep) => {
    const fs_ = 첫걸림(dir, prep);
    assert.equal(fs_.length, 식들.length, `${말}: ${JSON.stringify(fs_.map((f) => f.message))}`);
    식들.forEach((식, i) => { assert.equal(fs_[i].level, '고칠 것'); assert.match(`${fs_[i].where} ${fs_[i].message}`, 식, 말); });
  };
  /** 사전등록을 치운 때(시험이 없는 때)와 걸림이 똑같은가 */
  const 같다 = (root, dir, 말 = path.basename(dir), prep) => {
    const 지금 = 본(dir, prep); const f = path.join(root, 경로.사전등록);
    fs.renameSync(f, `${f}.치움`);
    try { assert.deepEqual(지금, 본(dir, prep), 말); } finally { fs.renameSync(`${f}.치움`, f); }
  };
  const 편이름 = (x) => `LAB_${x}_mn_20261221`;
  const 물음 = 'Яах вэ?\n둘째 줄'; const 사실 = 'Солонгос найзын «뭐 먹었어?» гэдэг нь\n물음?';

  test('첫 줄 시험 관문: 시험 편의 네 가지를 잡고 「이야기판단」 면제는 듣지 않으며, CLI 끝 코드가 1이다', (t) => {
    const [가칸, 나칸] = [판칸('가'), 판칸('나')];
    const root = 틀.뿌리(t, { 원장: [줄.배정(가칸, 편이름('가편')), 줄.배정(나칸, 편이름('나편'))] });
    const 가 = (o = {}) => 편만들기(root, 편이름('가편'), { 슬롯: 가칸, 판: '가', 캡션: 물음, 첫댓글: '댓글', 캡션fb: '글', ...o });
    const 나 = (o = {}) => 편만들기(root, 편이름('나편'), { 슬롯: 나칸, 판: '나', 캡션: 사실, 첫댓글: '댓글', 캡션fb: '글', ...o });
    잡음(가(), []); 잡음(나(), []); 같다(root, 가()); 같다(root, 나());
    잡음(가({ 판: undefined }), [/줄이 없다/]);
    잡음(가({ 판: '나' }), [/원장의 판 「가」과 다르다/]);
    // 판을 받은 뒤 슬롯을 시험 밖이나 다른 시험 칸으로 옮겨도 받은 판과 말로 본다
    for (const 슬롯 of ['2026-12-26(토) 21:00', '2027-03-01(월) 21:00', 칸들[39], 나칸]) { 잡음(가({ 슬롯 }), [], 슬롯); 잡음(가({ 슬롯, 판: undefined, 남는것: '「다른 말」' }), [/「- 첫줄시험: 가」 줄이 없다/, /한국어 말이/], 슬롯); }
    // 몽골어 뜻 · 말 순서 · 문장부호만 고치면 지나고 한국어 말을 바꾸면 잡는다
    잡음(가({ 남는것: '「약 주세요.」 = эм (약 · 처방) · 「어디가  아프세요」 = өөр утга' }), []);
    잡음(가({ 남는것: '「어디가 불편하세요?」 · 「약 주세요」' }), [/한국어 말이 판을 받을 때와 다르다.*빠짐/]);
    잡음(가({ 남는것: '「어디가 아프세요?」 · 「약 주세요」 · 감사합니다 = x' }), [/받는 꼴이 아니다/]);
    잡음(가({ 남는것: '고맙습니다! / 「어디가 아프세요?」 · 「약 주세요」' }), [/받는 꼴이 아니다/], '첫 묶음 앞에 글');
    잡음(가({ 캡션: '«Яах вэ?» гэж\nЯах вэ?' }), [/따옴표 밖에 물음표가 없다/]);
    for (const x of ['「왜?」 гэдэг', '"왜?" гэдэг', '“왜?” гэдэг', '«왜?» гэдэг', '‘왜?’ гэдэг', '『왜?』 гэдэг']) 잡음(나({ 캡션: x }), [], x);
    잡음(나({ 캡션: '«왜» гэж юу вэ？' }), [/따옴표 밖에 물음표가 있다/]);
    fs.rmSync(path.join(가(), '게시', '01-ig', '캡션_ig.txt')); 잡음(path.join(root, 'docs', '마케팅', 편이름('가편')), [], '캡션 원고가 아직 없으면 보지 않는다');
    잡음(가({ 첫댓글: '첫줄시험 중' }), [/첫댓글 원고에 「첫줄시험」/]);
    잡음(나({ 캡션fb: '첫줄시험' }), [/캡션_fb\.txt 게시글 원고/]);
    잡음(나({ 첫댓글fb: '댓글' }), []); 잡음(나({ 첫댓글fb: '첫줄시험' }), [/첫댓글_fb\.txt 첫댓글 원고/]);
    // 원고 하나를 읽지 못해도 다른 원고에서 찾은 시험 말은 남는다. 읽지 못한 것만 나간 편에서 확인할 것으로 내린다
    for (const [게시결과, 수준] of [[undefined, '고칠 것'], [게시(), '확인할 것']]) {
      const d = 나({ 캡션: '첫줄시험', 캡션fb: '첫줄시험', 첫댓글: '댓글', 첫댓글fb: '첫줄시험', 게시결과 }); const 원래 = fs.readFileSync;
      const 막 = t.mock.method(fs, 'readFileSync', (f, ...z) => { if (String(f).endsWith('첫댓글.txt')) throw Object.assign(new Error('EACCES'), { code: 'EACCES' }); return 원래(f, ...z); });
      const 본것 = 셈.관문검사(묶(d)); 막.mock.restore();
      assert.deepEqual(본것.map((x) => [x.level, /원고를 읽지 못해\(EACCES\)/.test(x.message) ? '못 읽음' : /「첫줄시험」이라는 말/.test(x.message) ? path.basename(x.where) : x.message]), [['고칠 것', '캡션_ig.txt'], [수준, '못 읽음'], ['고칠 것', '캡션_fb.txt'], ['고칠 것', '첫댓글_fb.txt']], '읽기 오류 앞뒤에서 찾은 것이 모두 남는다');
      fs.rmSync(path.join(d, '게시', '게시결과.json'), { force: true });
    }
    // 권한 때문에 볼 수 없는 자리는 아직 없는 원고가 아니다. 원고 칸에 글이 통째로 들어 있으면 파일이 아니라서 보지 않는다
    {
      const d = 나(); const 원래 = fs.statSync; const 막 = t.mock.method(fs, 'statSync', (f, ...z) => { if (String(f).includes('01-ig')) throw Object.assign(new Error('EACCES'), { code: 'EACCES' }); return 원래(f, ...z); });
      const 본것 = 셈.관문검사(묶(d)); 막.mock.restore();
      assert.equal(본것.length, 3); assert.ok(본것.every((x) => x.level === '고칠 것' && /원고를 읽지 못해\(EACCES\)/.test(x.message)), JSON.stringify(본것));
      잡음(d, [], '긴 글', { ...묶(d).prep, 판: [{ 계정: 'lab-instagram', 게시글: `Яах вэ\n${'글'.repeat(400)}` }] });
    }
    // 원고 칸이 폴더를 가리키거나 원고 자리에 폴더가 놓였으면 아직 없는 원고가 아니라 잘못된 것이다
    {
      const d = 나(); for (const 게시글 of ['게시', '.', '게시/01-ig']) 잡음(d, [/원고를 읽지 못해\(EISDIR\)/], 게시글, { ...묶(d).prep, 판: [{ 계정: 'lab-instagram', 게시글 }] });
      const f = path.join(d, '게시', '01-ig', '캡션_ig.txt'); fs.rmSync(f); fs.mkdirSync(f); 잡음(d, [/원고를 읽지 못해\(EISDIR\)/]); fs.rmdirSync(f);
      // 원고 폴더 자리에 대상이 사라진 링크가 놓인 것도 아직 없는 원고가 아니다. 링크를 치우면 정말 없는 것이라 조용하다
      const 폴더 = path.dirname(f); fs.rmSync(폴더, { recursive: true }); 잡음(d, [], '원고 폴더가 아직 없다');
      fs.symlinkSync(path.join(root, '없는폴더'), 폴더, 'junction'); const 본것 = 셈.관문검사(묶(d)); fs.unlinkSync(폴더);
      assert.ok(본것.length && 본것.every((x) => /원고를 읽지 못해\(ENOENT\)/.test(x.message)), JSON.stringify(본것));
    }
    // 검사 이력 같은 기록 파일은 보지 않는다
    쓰기(root, `docs/마케팅/${편이름('가편')}/게시/검사.json`, '첫줄시험'); 잡음(가(), []);
    const dir = 가({ 판: undefined });
    const 면제 = { ...묶(dir).prep, 이야기판단: { 전체: '일부러 다르게 짠 까닭이 있다', [첫코드]: '일부러 다르게 짠 까닭이 있다' } };
    잡음(dir, [/줄이 없다/], '면제', 면제);
    for (const 인자 of [dir, `${path.relative(process.cwd(), dir)}${path.sep}`]) {
      const cli = spawnSync(process.execPath, [CLI, 인자, '--json'], { encoding: 'utf8' });
      assert.equal(cli.status, 1, cli.stderr);
      assert.deepEqual(JSON.parse(cli.stdout).걸림, 본(dir), 'CLI와 storyFindings가 같다');
    }
    // 끝 코드가 첫 줄 걸림 하나로 갈린다: 기존 이야기 검사의 고칠 것은 「이야기판단」으로 모두 내린 편
    for (const [판, 바람] of [[undefined, [1, [첫코드]]], ['가', [0, []]]]) {
      가({ 판, prep: 면제 });
      const cli = spawnSync(process.execPath, [CLI, dir, '--json'], { encoding: 'utf8' });
      assert.deepEqual([cli.status, JSON.parse(cli.stdout).걸림.filter((x) => x.level === '고칠 것').map((x) => x.code)], 바람, cli.stdout);
    }
    가({ 판: undefined });
    // 깨진 준비.json은 기획 단계(파일 없음)와 다르다
    const 준비 = path.join(dir, '게시', '준비.json'); const 전 = fs.readFileSync(준비, 'utf8');
    const cli = () => JSON.parse(spawnSync(process.execPath, [CLI, dir, '--json'], { encoding: 'utf8' }).stdout).걸림.filter((x) => x.code === 첫코드).map((x) => x.where);
    fs.writeFileSync(준비, `${전},`); assert.deepEqual(cli(), ['게시/준비.json', '기획.md']);
    // 판을 바르게 받은 편이라 준비.json 하나만 틀렸을 때: 나가기 전에는 막는다
    가({}); fs.writeFileSync(준비, `${전},`);
    const 깨진준비 = spawnSync(process.execPath, [CLI, dir, '--json'], { encoding: 'utf8' });
    assert.equal(깨진준비.status, 1); assert.deepEqual(JSON.parse(깨진준비.stdout).걸림.filter((x) => x.code === 첫코드).map((x) => [x.where, x.level]), [['게시/준비.json', '고칠 것']]);
    fs.writeFileSync(준비, 전);
    가({ 판: undefined });
    fs.rmSync(준비); assert.deepEqual(cli(), ['기획.md']);
    fs.symlinkSync(path.join(root, '없는것'), 준비, 'junction'); assert.deepEqual(cli(), ['게시/준비.json', '기획.md'], '대상이 사라진 링크는 아직 없는 파일이 아니다'); fs.unlinkSync(준비);
    가({ 게시결과: 게시() }); fs.writeFileSync(준비, `${전},`);
    const 나간뒤 = spawnSync(process.execPath, [CLI, dir, '--json'], { encoding: 'utf8' });
    assert.deepEqual(JSON.parse(나간뒤.stdout).걸림.filter((x) => x.code === 첫코드).map((x) => [x.where, x.level]), [['게시/준비.json', '확인할 것']]);
    fs.rmSync(path.join(dir, '게시', '게시결과.json'));
    // JSON으로는 읽히는데 「판」의 꼴이 틀린 준비.json도 원고를 못 본 것이다. 「판」이 아직 없으면 기획 단계다
    for (const 판 of [{ 계정: 'lab-instagram', 게시글: 'x.txt' }, 'x', [null], [['lab-instagram']], [{ 계정: 'lab-instagram', 게시글: ['x.txt'] }], [{ 계정: 'lab-instagram', 첫댓글: 3 }], [{ 계정: ['lab-instagram'] }]]) {
      잡음(가(), [/^게시\/준비\.json 준비\.json을 읽지 못해\(「판」/], JSON.stringify(판), { 형식: '이야기', 판 });
      가({ 게시결과: 게시() }); assert.deepEqual(첫걸림(dir, { 형식: '이야기', 판 }).map((x) => [x.where, x.level]), [['게시/준비.json', '확인할 것']]);
      fs.rmSync(path.join(dir, '게시', '게시결과.json'));
    }
    잡음(가(), [], '판이 아직 없다', { 형식: '이야기' }); 잡음(가(), [], '글이 빈 칸인 판', { 형식: '이야기', 판: [{ 계정: 'lab-instagram', 게시글: null }] });
    // 게시됨 뒤에는 넷째만 본다
    잡음(가({ 판: undefined, 남는것: '없음', 캡션: '첫줄시험', 게시결과: 게시() }), [/게시글 원고에 「첫줄시험」/]);
    잡음(나({ 판: undefined, 게시결과: { 판: [{ 계정: 'lab-facebook', 상태: '게시됨' }, { 계정: 'lab-instagram', 상태: '예약됨' }] } }), [/줄이 없다/], '인스타 판이 아직이면 본다');
  });

  test('첫 줄 시험 관문: 시험 편이 아닌 볼 편의 네 자리를 잡고, 빈칸이나 빠짐으로 적으면 지난다', (t) => {
    const root = 틀.뿌리(t);
    const 원장 = (...z) => 쓰기(root, 경로.원장, 틀.이음(z));
    const dir = 편만들기(root, 편이름('새편'));
    잡음(dir, [/판을 받지 않았다.*배정 docs\/마케팅\/LAB_새편_mn_20261221.*따라간다.*빈칸/]);
    fs.rmSync(path.join(root, 경로.원장)); 잡음(dir, [/판을 받지 않았다/], '원장 파일이 없으면 줄이 없는 원장');
    원장(줄.빈칸(칸들[0])); 잡음(dir, []); 같다(root, dir);
    원장();
    // 날짜는 시험 칸과 같은데 글자열이 다르다: 등록된 시각(KST 꼬리 · 요일 없음 · 요일이 달력과 다름)이나 두 자리 시각을 못 읽으면 잡고 그날 칸 글자열을 모두 찍는다. 빈칸 안내는 넣지 않는다
    const 그날 = /^기획.md 첫 줄 요일과 시각 글을 이 가운데 하나와 글자까지 같게 고치라: 「2026-12-27\(일\) 13:00」 · 「2026-12-27\(일\) 21:00」 — /;
    for (const 슬롯 of [`${칸들[0]} KST`, '2026-12-27 21:00', '2026-12-27(토) 13:00', '2026-12-27(금) 21:00 KST', '2026-12-27(일)', '2026-12-27(일) 오후 9:00', '2026-12-27(일) 9:00 PM']) {
      const d = 편만들기(root, 편이름('새편'), { 슬롯 }); 잡음(d, [그날], 슬롯);
      assert.doesNotMatch(첫걸림(d)[0].message, /빈칸/, 슬롯);
    }
    // 그날 등록되지 않은 시각(14:00 · 20:00 · 수요일 13:00)은 시험 밖 편으로 지난다
    for (const 슬롯 of ['2026-12-27(일) 14:00', '2026-12-27(일) 20:00', '2026-12-30(수) 13:00']) 잡음(편만들기(root, 편이름('새편'), { 슬롯 }), [], 슬롯);
    // `슬롯 후보 **…**` 꼴도 `슬롯 **…**`과 같게 읽는다
    잡음(편만들기(root, 편이름('새편'), { 첫줄: `기획 · LAB · 슬롯 후보 **${칸들[2]}**` }), [/시험 칸 2026-12-28\(월\) 13:00의 이야기 편인데 판을 받지 않았다/]);
    원장(줄.빈칸(칸들[2])); 잡음(편만들기(root, 편이름('새편'), { 첫줄: `기획 · LAB · 슬롯 후보 **${칸들[2]}**` }), [], '후보 꼴도 빈칸으로 적은 칸이면 시험 밖');
    원장();
    for (const 첫줄 of ['기획 · LAB', '슬롯 **미정**', '슬롯 2026-12-27(일) 21:00', '슬롯 **2026-02-30(월) 21:00**']) 잡음(편만들기(root, 편이름('새편'), { 첫줄 }), [/슬롯을 읽지 못했다/], 첫줄);
    잡음(편만들기(root, 'LAB_전날_mn_20270116', { 첫줄: '기획' }), [/슬롯을 읽지 못했다/]);
    for (const d of ['20270117', '20270301']) 잡음(편만들기(root, `LAB_뒤_mn_${d}`, { 첫줄: '기획' }), [], d);
    // 주인 편의 폴더가 없다
    const 뒤편 = 편만들기(root, 편이름('뒤편'));
    원장(줄.배정(칸들[0], 편이름('주인')));
    const 이상한 = 편만들기(root, 'LAB_이름_mn_v2_20261221', { 슬롯: 칸들[1] }); 잡음(이상한, [/판을 받지 않았다\. 폴더 이름의 꼴이 맞지 않아/]); fs.rmSync(이상한, { recursive: true });
    // 다른 편의 칸이어도 같은 시각을 다른 글로 적으면 잡고, 정말 다른 시각이면 지난다
    for (const 슬롯 of [`${칸들[0]} KST`, '2026-12-27 21:00', '2026-12-27(일)', '2026-12-27(일) 오후 9:00', '2026-12-27(일) 9:00 PM']) { const d = 편만들기(root, 편이름('글다름'), { 슬롯 }); 잡음(d, [그날], 슬롯); }
    잡음(편만들기(root, 편이름('글다름'), { 슬롯: '2026-12-27(일) 14:00' }), []); fs.rmSync(path.join(root, 'docs', '마케팅', 편이름('글다름')), { recursive: true });
    잡음(뒤편, [/이 칸을 받은 LAB_주인_mn_20261221\(받은 때 2026-12-16T10:00:00\+09:00\) 폴더가 없다/]);
    // 판을 받은 폴더의 영문 대소문자만 바꾸면 원장의 이름과 달라 시험 편으로 알아보지 못한다. 주인 폴더가 없다고 알린다
    {
      원장(줄.배정(칸들[1], 편이름('TOPIK'))); const 바뀐 = 편만들기(root, 편이름('topik'), { 슬롯: 칸들[1] });
      잡음(바뀐, [/이 칸을 받은 LAB_TOPIK_mn_20261221.*폴더가 없다.*이름을 바꾼 것이면 되돌리고/]); fs.rmSync(바뀐, { recursive: true });
    }
    // 같은 이름의 파일은 폴더가 아니다
    원장(줄.배정(칸들[0], 편이름('주인'))); 쓰기(root, `docs/마케팅/${편이름('주인')}`, 'x'); 잡음(뒤편, [/폴더가 없다/]); fs.rmSync(path.join(root, 'docs', '마케팅', 편이름('주인')));
    원장(줄.배정(칸들[0], 편이름('주인')), 줄.빠짐(편이름('주인'))); 잡음(뒤편, [], '빠짐으로 적으면 지난다');
    원장(줄.배정(칸들[0], 편이름('주인'))); 편만들기(root, 편이름('주인'), { 판: 판of(칸들[0]) }); 잡음(뒤편, []); 같다(root, 뒤편);
    // 배우는 말을 바꿔 걸린 시험 편은 빠짐을 적으면 시험 밖 편이다
    const 주인 = 편만들기(root, 편이름('주인'), { 판: 판of(칸들[0]), 남는것: '「다른 말」' });
    잡음(주인, [/한국어 말이/]); 원장(줄.배정(칸들[0], 편이름('주인')), 줄.빠짐(편이름('주인'))); 잡음(주인, []); 같다(root, 주인);
  });

  test('첫 줄 시험 관문: 볼 편이 아닌 편과 시험 밖 편, 시험이 끝난 뒤, 사전등록이 없을 때는 지금과 같고 git 없이 돈다', (t) => {
    const root = 틀.뿌리(t);
    for (const [편, o] of [['LAB_이야기_20261221', {}], ['LAB_이야기_uz_20261221', {}], ['LAB_노아_mn_20261221', { prep: {} }], ['LAB_별_노래_mn_20261221', { prep: {} }], ['LAB_별_mn_20261221', { prep: { 형식: '퀴즈' } }], ['LAB_별_mn_20261222', { prep: { 형식: '한줄' } }], ['LAB_참여그래픽_가_mn_20261221', { prep: {} }], ['LAB_댓글참여_가_mn_20261221', { prep: {} }], ['LAB_손글씨이름_가_mn_20261221', { prep: {} }], ['LAB_오팔린_mn_20261221', { prep: {} }], ['LAB_당일_mn_20261219', {}], ['LAB_옛편_mn_20261223', {}], [편이름('토요일'), { 슬롯: '2026-12-26(토) 21:00' }], [편이름('나간편'), { 게시결과: 게시() }]]) {
      const dir = 편만들기(root, 편, o); 잡음(dir, []); 같다(root, dir);
    }
    const dir = 편만들기(root, 편이름('새편'));
    // 판을 받은 편의 검사도 시험이 끝나면 함께 꺼진다
    const 받은 = 편만들기(root, 편이름('받은편'), { 슬롯: 칸들[1] }); 쓰기(root, 경로.원장, 틀.이음([줄.배정(칸들[1], 편이름('받은편'))]));
    const 안꺼짐 = [[줄.결과('중간', '계속')], [줄.결과('끝', '채택')], [줄.결과('중간', '계속'), 줄.결과('중간', '멈춤', { 바탕: 'b'.repeat(40) })]];
    for (const z of 안꺼짐) { 쓰기(root, 경로.결과, 틀.이음(z)); 잡음(dir, [/판을 받지 않았다/], z.join()); 잡음(받은, [/「- 첫줄시험: .」 줄이 없다/], z.join()); }
    for (const z of [[줄.결과('중간', '멈춤')], [줄.결과('중간', '계속'), 줄.결과('끝', '정하지 못함')]]) { 쓰기(root, 경로.결과, 틀.이음(z)); 잡음(dir, [], z.join()); 같다(root, dir); 잡음(받은, [], z.join()); }
    fs.rmSync(path.join(root, 경로.결과));
    const cli = spawnSync(process.execPath, [CLI, dir, '--json'], { encoding: 'utf8', env: { ...process.env, PATH: root, Path: root } });
    assert.equal(cli.status, 1, cli.stderr); assert.deepEqual(JSON.parse(cli.stdout).걸림, 본(dir), 'git이 없는 자리에서도 같다');
    // git을 불렀다가 실패를 삼키는 것도 아니다: 자식 프로세스를 부르면 흔적을 남기는 고리를 걸고 돌린다
    const 고리 = 쓰기(root, '고리.js', `const cp = require('node:child_process'); for (const k of ['spawn', 'spawnSync', 'exec', 'execSync', 'execFile', 'execFileSync', 'fork']) { const f = cp[k]; cp[k] = (...z) => { require('node:fs').appendFileSync(process.env.SYNK_TRACE, k + '\\n'); return f(...z); }; }`);
    const 흔적 = path.join(root, '흔적.txt'); const env = { ...process.env, SYNK_TRACE: 흔적 };
    assert.equal(spawnSync(process.execPath, ['-r', 고리, '-e', "require('child_process').spawnSync('git', ['--version'])"], { env }).status, 0); assert.equal(fs.readFileSync(흔적, 'utf8'), 'spawnSync\n', '고리가 실제로 잡는다'); fs.rmSync(흔적);
    const 걸고 = spawnSync(process.execPath, ['-r', 고리, CLI, dir, '--json'], { encoding: 'utf8', env }); assert.equal(걸고.status, 1, 걸고.stderr); assert.ok(!fs.existsSync(흔적), '관문은 다른 프로그램을 부르지 않는다');
    fs.rmSync(path.join(root, 경로.사전등록)); 잡음(dir, [], '사전등록이 없으면 시험이 없다');
  });

  test('첫 줄 시험 관문: 깨진 블록 · 원장 · 결과는 아직 나가지 않은 볼 편만 막고, 어느 쪽 오류도 다른 쪽 고칠 것을 지우지 않는다', (t) => {
    const root = 틀.뿌리(t);
    const 새 = 편만들기(root, 편이름('새편')); const 나간 = 편만들기(root, 편이름('나간편'), { 게시결과: 게시() });
    const 그대로 = [편만들기(root, 'LAB_옛편_mn_20261223'), 편만들기(root, 'LAB_당일_mn_20261219'), 편만들기(root, 편이름('참여그래픽_가'), { prep: { 형식: '참여그래픽' } })];
    const 다른 = (dir) => 본(dir).filter((f) => f.code !== 첫코드);
    const 원래 = 다른(새); assert.ok(원래.length, '꾸민 편은 이야기 짜임에도 걸린다');
    const v = 틀.값();
    const 깨짐 = [
      [경로.사전등록, '블록이 없다'], [경로.사전등록, 틀.사전등록글(JSON.stringify(v, null, 2).replace('"씨앗"', '씨앗'))], [경로.사전등록, 틀.사전등록글({ ...v, 차례해시: '0' })], [경로.사전등록, 틀.사전등록글({ ...v, D: 3 })],
      // D가 늦은 날로 잘못 적혔다: 적힌 D를 믿으면 모든 편이 D 앞이 되어 조용히 지난다
      [경로.사전등록, 틀.사전등록글({ ...v, D: '2027-06-01' })], [경로.사전등록, 틀.사전등록글({ ...v, D: '2027-06-01', 칸: [] })],
      [경로.원장, '{\n'], [경로.원장, `${줄.빈칸(칸들[3], { 때: [1] })}\n`], [경로.결과, 'null\n'], [경로.결과, `${줄.결과('중간', '계속', { R: null })}\n`],
    ];
    for (const [rel, 글] of 깨짐) {
      const f = path.join(root, rel); const 전 = fs.existsSync(f) ? fs.readFileSync(f) : null;
      쓰기(root, rel, 글);
      잡음(새, [/첫 줄 시험 검사가 멈췄다/], 글.slice(0, 40)); assert.deepEqual(다른(새), 원래);
      assert.deepEqual(첫걸림(나간).map((x) => x.level), ['확인할 것'], 글.slice(0, 40));
      // 블록이 통째로 없으면 제외 목록을 알 길이 없어 그 편(첫째)만 뺀다
      for (const d of 글 === '블록이 없다' ? 그대로.slice(1) : 그대로) 같다(root, d, `${path.basename(d)} ${글.slice(0, 30)}`);
      if (글 === '블록이 없다') { 잡음(그대로[0], [/첫 줄 시험 검사가 멈췄다/], '제외된 편인지 알 수 없으면 막는 쪽이다'); assert.equal(본(그대로[0]).filter((f) => f.code !== 첫코드).length, 원래.length); }
      if (전 === null) fs.rmSync(f); else fs.writeFileSync(f, 전);
    }
    // 위 폴더 자리에 파일이 놓여 사전등록을 못 읽는 것은 사전등록이 없는 것이 아니다. 정말 없는 것은 시험이 없는 것이다
    {
      const 위 = path.join(root, 'docs', '오리진'); fs.renameSync(위, `${위}_`); 잡음(새, [], '사전등록이 없다');
      fs.writeFileSync(위, '폴더 자리의 파일'); 잡음(새, [/첫 줄 시험 검사가 멈췄다/]); fs.rmSync(위); fs.renameSync(`${위}_`, 위); 잡음(새, [/판을 받지 않았다/]);
    }
    // 게시결과.json을 못 읽으면 나갔는지 모르는 것이다: JSON이 아니든 「판」의 꼴이 틀렸든 판을 받은 편과 받을 편에서 알리고, 볼 편이 아닌 편은 지금과 같다
    {
      const 받은 = 편만들기(root, 편이름('받은편'), { 슬롯: 칸들[1], 판: 판of(칸들[1]) }); const f = path.join(root, 경로.원장); const 전 = fs.existsSync(f) ? fs.readFileSync(f) : null;
      쓰기(root, 경로.원장, 틀.이음([줄.배정(칸들[1], 편이름('받은편'))])); 잡음(받은, []);
      for (const 글 of ['{', '{"판":{}}', '{"판":[null]}', '{"판":[{"계정":"lab-instagram","상태":["게시됨"]}]}']) {
        for (const d of [받은, 새, 그대로[0]]) 쓰기(d, '게시/게시결과.json', 글);
        잡음(받은, [/^게시\/게시결과\.json .*이미 나간 편인지 모른다/], 글); 잡음(새, [/^게시\/게시결과\.json /, /판을 받지 않았다/], 글); 같다(root, 그대로[0], 글);
      }
      for (const d of [받은, 새, 그대로[0]]) fs.rmSync(path.join(d, '게시', '게시결과.json'));
      if (전 === null) fs.rmSync(f); else fs.writeFileSync(f, 전);
    }
    // 본문이나 덧붙임에 적힌 편 이름과 날짜는 제외 목록도 D도 아니다: 결과만 깨져도, 블록까지 깨져도 새 편을 막는다
    {
      const f = path.join(root, 경로.사전등록); const 전 = fs.readFileSync(f, 'utf8');
      const 덧 = `${전}\n## 덧붙임\n\n- 2026-12-24 사례 "${편이름('새편')}", "2027-05-01(토) 21:00"\n`;
      쓰기(root, 경로.사전등록, 덧); 쓰기(root, 경로.결과, 'null\n'); 잡음(새, [/첫 줄 시험 검사가 멈췄다/]); 같다(root, 그대로[0]);
      fs.rmSync(path.join(root, 경로.결과)); 잡음(새, [/판을 받지 않았다/]);
      쓰기(root, 경로.사전등록, 덧.replace('"씨앗"', '씨앗')); 잡음(새, [/첫 줄 시험 검사가 멈췄다/]); 같다(root, 그대로[0]);
      쓰기(root, 경로.사전등록, 덧.replace('```첫줄시험값\n', '')); 잡음(새, [/첫 줄 시험 검사가 멈췄다/]); 같다(root, 그대로[0], '여는 줄만 지워졌으면 그 아래 값에서 제외 목록을 건진다');
      fs.writeFileSync(f, 전);
    }
    // 칸 수가 모자라 깨진 블록이어도 적힌 D까지의 편은 지금과 같고 D 뒤 편만 막는다
    {
      const f = path.join(root, 경로.사전등록); const 전 = fs.readFileSync(f);
      쓰기(root, 경로.사전등록, 틀.사전등록글({ ...v, D: '2026-12-22', 칸: 칸들.filter((k) => k >= '2026-12-30') }));
      const 그날 = 편만들기(root, 'LAB_그날_mn_20261222'); 잡음(그날, []); 같다(root, 그날);
      잡음(편만들기(root, 'LAB_다음날_mn_20261223'), [/첫 줄 시험 검사가 멈췄다/]);
      fs.writeFileSync(f, 전);
    }
    // 기존 검사가 멈춰도 첫 줄 고칠 것은 남는다
    const 거울 = 묶(새); const prep = { ...거울.prep }; Object.defineProperty(prep, '이야기판단', { get() { throw new Error('기존 검사 오류'); } });
    // 명령으로 불러 대상을 가리다 멈출 때도 같다(대상이 읽는 첫 칸에 오류를 심는다)
    {
      const 심기 = 쓰기(root, '심기.js', `const 원 = JSON.parse; JSON.parse = (...z) => { const v = 원(...z); if (v && v.브랜드 === 'LAB' && v.판) Object.defineProperty(v, '브랜드', { enumerable: true, get() { throw new Error('대상 오류'); } }); return v; };`);
      const cli = spawnSync(process.execPath, ['-r', 심기, CLI, 새, '--json'], { encoding: 'utf8' });
      assert.equal(cli.status, 1, cli.stderr); const 걸 = JSON.parse(cli.stdout).걸림;
      assert.ok(걸.some((f) => f.code === 'lab-story-failed' && /대상 오류/.test(f.message)), cli.stdout); assert.ok(걸.some((f) => f.code === 첫코드 && /판을 받지 않았다/.test(f.message)));
    }
    const 둘 = 첫관문.storyFindings({ ...거울, prep });
    assert.ok(둘.some((f) => f.code === 'lab-story-failed')); assert.ok(둘.some((f) => f.code === 첫코드 && /판을 받지 않았다/.test(f.message)));
  });

  test('첫 줄 시험 관문: 뿌리는 편 폴더가 놓인 저장소이고 인자로 바꿀 수 있으며, 올리기 전 검사도 같은 걸림을 낸다', (t) => {
    const root = 틀.뿌리(t); const dir = 편만들기(root, 편이름('새편'), { 캡션: 물음 });
    assert.equal(셈.뿌리of(`${dir}${path.sep}`), root);
    // 저장소 꼴이 아닌 임시 편은 어느 사전등록도 읽지 않는다
    const 밖 = path.join(틀.임시(t), 편이름('새편')); fs.cpSync(dir, 밖, { recursive: true });
    assert.equal(셈.뿌리of(밖), null); 잡음(밖, []);
    assert.equal(첫관문.storyFindings(묶(밖), { 뿌리: root }).filter((f) => f.code === 첫코드).length, 1);
    fs.mkdirSync(path.join(root, 'tools'));  // 올리기 전 검사가 임시 뿌리를 저장소로 보게 한다. 없으면 진짜 저장소의 편들을 훑는다
    const 올리기전 = spawnSync(process.execPath, [path.join(__dirname, '..', 'tools', '올리기전검사.js'), dir, '--json', '--저장안함', '--링크건너뛰기', '--글자인식건너뛰기', '--오디오청취건너뛰기', '--소리박자건너뛰기', '--자료PDF건너뛰기', '--패러디권리건너뛰기', '--인물권리건너뛰기', '--음악층자동끔'], { encoding: 'utf8' });
    const 걸림들 = []; const 모으기 = (v) => { if (Array.isArray(v)) v.forEach(모으기); else if (v && typeof v === 'object') { if (v.code === 첫코드) 걸림들.push(v); Object.values(v).forEach(모으기); } };
    const 기록 = JSON.parse(올리기전.stdout); 모으기(기록);
    assert.equal(기록.결과, '고칠 것'); assert.equal(기록.고칠것.filter((x) => /판을 받지 않았다/.test(x)).length, 1, '첫 줄 걸림이 판정에 드는 고칠 것 목록에 있다');
    assert.ok(걸림들.length, 올리기전.stderr); assert.ok(걸림들.every((x) => x.level === '고칠 것' && /판을 받지 않았다/.test(x.message)));
    assert.equal(올리기전.status, 1);
  });
}
