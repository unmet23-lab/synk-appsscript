'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const 공통 = require('../tools/수집/원천공통.js');
const 초보 = require('../tools/수집/초보원천수집.js');
const 수요 = require('../tools/수집/수요원천수집.js');
const 패스 = require('../tools/수집/path원천수집.js');

test('초보원천수집: 인자 검증과 08시/14시 단계 구성', () => {
  assert.throws(() => 초보.인자([]), /--회차/);
  assert.throws(() => 초보.인자(['--회차', '20']), /--회차/);
  assert.throws(() => 초보.인자(['--회차', '08', '--날짜', '20261201']), /--날짜/);

  const o08 = 초보.인자(['--회차', '08', '--도구포함', '--날짜', '2026-12-01']);
  const s08 = 초보.단계만들기(o08);
  assert.deepEqual(s08.map((x) => x.이름), ['도구인기', '릴스', '카본읽기', '카본보내기']);
  assert.deepEqual(s08[1].인자, ['읽기', 'synkbrief', 'yuhobuilds', '--날짜', '2026-12-01']);

  const o14 = 초보.인자(['--회차', '14', '--날짜', '2026-12-01']);
  const s14 = 초보.단계만들기(o14);
  assert.deepEqual(s14.map((x) => x.이름), ['릴스', '카본읽기', '카본보내기']);

  const 쉼 = (...인자) => 초보.단계만들기(초보.인자([...인자, '--카본안함', '--날짜', '2026-12-26'])).map((x) => x.이름);
  assert.deepEqual([쉼('--회차', '08', '--도구포함'), 쉼('--회차', '14')], [['도구인기', '릴스'], ['릴스']]);
  const 멈춘때 = require('../tools/수요스캔/릴스.js').멈춤읽기() ? [3] : undefined;
  const 저녁 = 수요.단계만들기(수요.인자(['--날짜', '2026-12-26', '--카본안함'])).find((x) => x.이름 === '릴스');
  assert.deepEqual([s14[0].허용코드, 저녁.허용코드], [멈춘때, 멈춘때], '릴스를 멈춘 동안 쉰 것은 낮에도 저녁에도 막힘으로 적지 않는다');
});

test('수요원천수집: 이미 존재하는 뜨는원본.json은 건너뛰고 --다시일 때만 다시 실행한다', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-src-collect-'));
  try {
    fs.writeFileSync(path.join(dir, '뜨는원본.json'), '{}\n');
    const 호출 = [];
    const 가짜실행 = async (파일, 인자) => { 호출.push([파일, ...인자]); return { code: 0, 초: 1, 메모: 'ok' }; };

    const 단계 = 수요.단계만들기(수요.인자(['--날짜', '2026-12-01', '--카본안함']), { 저장폴더: dir });
    // 운영 사본에서 도는 실행기라 git이 추적하는 누적을 고치면 운영 사본 따라가기가 멈춘다(12-02) — 누적은 19:30 회차가 올린다
    assert.deepEqual(단계.find((x) => x.이름 === '유튜브·틱톡').인자, ['전부', '--누적안씀', '--기획인계', '--날짜', '2026-12-01']);
    const r1 = await 공통.단계실행(단계, { 실행기: 가짜실행 });
    assert.equal(r1.종료코드, 0);
    assert.equal(r1.요약.단계.find((x) => x.이름 === '뜨는원본').상태, '이미있음');
    assert.ok(!호출.some((c) => c[0].endsWith('뜨는원본.js')));

    호출.length = 0;
    const r2 = await 공통.단계실행(단계, { 다시: true, 실행기: 가짜실행 });
    assert.equal(r2.종료코드, 0);
    assert.ok(호출.some((c) => c[0].endsWith('뜨는원본.js')));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// 12-03 수집 재편: Gemini 딥리서치 보내기를 판단 회차(synk-path-refresh)에서 원천 수집의 끝 단계로 옮겼다.
test('path원천수집: 기본은 딥리서치 보내기까지 4단계이고 보내기는 맨 끝, --카본안함이면 3단계', () => {
  assert.throws(() => 패스.인자([]), /--회차/);
  assert.throws(() => 패스.인자(['--회차', '05', '--모름']), /모르는 인자/);
  const o1 = 패스.인자(['--회차', '05', '--날짜', '2026-12-01']);
  const s1 = 패스.단계만들기(o1);
  assert.deepEqual(s1.map((x) => x.이름), ['원문대조', '카본읽기', 'GPT조사', '카본보내기']);
  assert.deepEqual(s1.at(-1).인자, ['보내기', '--갈래', '전부', '--회차', '05', '--사이', '30', '--날짜', '2026-12-01']);
  assert.equal(s1.at(-1).파일, 'tools/path자료/카본조사.js');

  // 12-03 전의 선택 인자는 받아도 그대로 기본이다
  const o2 = 패스.인자(['--회차', '17', '--카본보내기', '--날짜', '2026-12-01']);
  assert.deepEqual(패스.단계만들기(o2).map((x) => x.이름), ['원문대조', '카본읽기', 'GPT조사', '카본보내기']);

  const o3 = 패스.인자(['--회차', '17', '--카본안함', '--날짜', '2026-12-01']);
  assert.deepEqual(패스.단계만들기(o3).map((x) => x.이름), ['원문대조', '카본읽기', 'GPT조사']);

  const o4 = 패스.인자(['--회차', '17', '--조사안함', '--날짜', '2026-12-26']);
  assert.deepEqual(패스.단계만들기(o4).map((x) => x.이름), ['원문대조'], '조사를 쉬어도 공식 원문 대조는 한다');
});

for (const [코드, 상태] of [[3, '막힘'], [1, '실패'], [124, '실패'], [5, '대기(5)']]) {
  test(`path원천수집: 딥리서치 보내기가 ${코드}(${상태})여도 앞 단계는 다 돌고 원천은 받음(0)으로 끝난다`, async () => {
    const 부름 = [];
    const 실행기 = async (파일, 인자) => {
      부름.push(`${path.basename(파일)} ${인자[0] || ''}`.trim());
      if (파일.endsWith('카본조사.js') && 인자[0] === '보내기') return { code: 코드, 초: 6000, 메모: 'Gemini 오류 답: 서버 용량이 부족합니다' };
      if (파일.endsWith('카본조사.js')) return { code: 4, 초: 2, 메모: '아직 · 대학-05(보냄)' };
      return { code: 0, 초: 3, 메모: 'ok' };
    };
    const 찍힘 = [];
    const 원래 = console.log;
    console.log = (x) => 찍힘.push(String(x));
    let 끝코드;
    try { 끝코드 = await 패스.main(['--회차', '05', '--날짜', '2026-12-03'], { 실행기 }); } finally { console.log = 원래; }
    assert.equal(끝코드, 0);
    assert.deepEqual(부름, ['원문대조.mjs 받기', '카본조사.js 읽기', 'GPT조사.js --갈래', '카본조사.js 보내기']);
    const 요약 = JSON.parse(찍힘.at(-1));
    assert.equal(요약.결과, '받음');
    assert.equal(요약.단계.at(-1).이름, '카본보내기');
    assert.equal(요약.단계.at(-1).상태, 상태);
    assert.deepEqual(요약.단계.slice(0, 3).map((x) => x.상태), ['됨', '대기(4)', '됨']);
    if (코드 === 5) assert.equal(요약.까닭, undefined);
    else assert.match(요약.까닭, new RegExp(`카본보내기 ${상태}`));
  });
}

test('목록: path원천의 돌리기 한도(시간분)는 단계 한도의 합 이상이고, 쉬게 한 딥리서치와 PC GPT 조사는 어느 원천에서도 돌지 않는다(12-26)', () => {
  const 목록 = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'tools', '수집', '목록.json'), 'utf8')).수집;
  for (const id of ['path원천-오전', 'path원천-오후']) {
    const 일 = 목록.find((x) => x.id === id);
    const o = 패스.인자(일.명령.slice(1));
    const 합 = 패스.단계만들기(o).reduce((n, s) => n + s.시간분, 0);
    assert.deepEqual(패스.단계만들기(o).map((s) => s.이름), ['원문대조'], id);
    assert.ok(일.시간분 >= 합, `${id}: 시간분 ${일.시간분} < 단계 합 ${합}`);
    // Windows 「SYNK 수집」은 4시간에 끊긴다 — 돌리기 한도(시간분 + 5)가 그 안이어야 한다
    assert.ok(일.시간분 + 5 <= 240, `${id}: 돌리기 한도가 4시간을 넘는다`);
  }
  const 단계 = (id, 도구) => 도구.단계만들기(도구.인자(목록.find((x) => x.id === id).명령.slice(1))).map((s) => s.이름);
  assert.deepEqual([단계('수요원천', 수요), 단계('초보원천-오전', 초보), 단계('초보원천-오후', 초보)], [['유튜브·틱톡', '뜨는원본', '릴스'], ['도구인기', '릴스'], ['릴스']]);
});

test('원천공통 메모줄: 현장 카드 안내 · 스택 · node 판 줄을 빼고 까닭다운 줄을 고른다', () => {
  const 카드 = '\n[현장 지식 카드] 수집 실행 주의 (2건)\n- [COL-WEB-01] Awwwards 목록 403은 우회하지 않는다 → 공식 RSS만 받는다\n- [COL-IG-01] 릴스 재생 수는 로그인 프로필에만 → ego 유호 프로필로 연다\n';
  // 12-02 13:30 · 18:30 릴스 막힘 재현: stderr에는 카드만, 진짜 까닭은 stdout에 있다
  const 릴스 = '[synkbrief] 막힘 — 인스타그램이 로그아웃 화면을 보였다\n[yuhobuilds] 막힘 — 인스타그램이 로그아웃 화면을 보였다\n→ C:/x/릴스.md\n';
  assert.equal(공통.메모줄(릴스, 카드, { 탈: true }), '[synkbrief] 막힘 — 인스타그램이 로그아웃 화면을 보였다 · [yuhobuilds] 막힘 — 인스타그램이 로그아웃 화면을 보였다');
  // node가 죽으면 마지막 줄이 「Node.js v26…」이다(12-02 공모-sol 기록)
  const 죽음 = "C:\\x\\a.js:3\n  throw new Error('boom');\n  ^\n\nError: 로그인 쿠키가 없다\n    at Object.<anonymous> (C:\\x\\a.js:3:9)\n\nNode.js v26.13.0\n";
  assert.match(공통.메모줄('', 죽음, { 탈: true }), /Error: 로그인 쿠키가 없다$/);
  // stderr · stdout 양쪽에 까닭이 있으면 하나씩
  assert.equal(공통.메모줄('막힘 · 한도\n', '오류: 연결 거절\n', { 탈: true }), '오류: 연결 거절 · 막힘 · 한도');
  // 끝줄 JSON 요약은 까닭으로 고르지 않는다
  assert.equal(공통.메모줄('Gemini 오류 답: 서버 용량이 부족합니다\n{"보내기":"전부","갈래":[{"갈래":"대학","코드":3,"상태":"Gemini오류"}]}\n', '', { 탈: true }), 'Gemini 오류 답: 서버 용량이 부족합니다');
  // 까닭다운 줄이 없으면 카드를 뺀 마지막 줄, 성공 · 허용 코드도 카드를 뺀 마지막 줄
  assert.equal(공통.메모줄('처리 중\n끝났다\n', 카드, { 탈: true }), '끝났다');
  assert.equal(공통.메모줄('아직 · 대학-05(보냄)\n', 카드), '아직 · 대학-05(보냄)');
  assert.equal(공통.메모줄('', 카드), '');
  assert.equal(공통.메모줄('', ''), '');
});

test('원천공통 하위실행: 카드 안내가 stderr에 찍혀도 메모는 진짜 까닭이고, 허용 코드는 마지막 줄을 남긴다', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-memo-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const 카드글 = "process.stderr.write('\\n[현장 지식 카드] 수집 실행 주의 (1건)\\n- [COL-WEB-01] Awwwards 목록 403 → 공식 RSS만\\n');";
  const 막힘 = path.join(dir, '막힘.js');
  fs.writeFileSync(막힘, [카드글, "console.log('[synkbrief] 막힘 — 인스타그램 로그아웃');", "console.log('→ C:/x/릴스.md');", 'process.exitCode = 3;'].join('\n'));
  const r1 = await 공통.하위실행(path.relative(공통.뿌리, 막힘), [], { 시간분: 1 });
  assert.equal(r1.code, 3);
  assert.equal(r1.메모, '[synkbrief] 막힘 — 인스타그램 로그아웃');

  const 대기 = path.join(dir, '대기.js');
  fs.writeFileSync(대기, [카드글, "console.log('아직 · 대학-05(보냄)');", 'process.exitCode = 4;'].join('\n'));
  const r2 = await 공통.하위실행(path.relative(공통.뿌리, 대기), [], { 시간분: 1, 허용코드: [4] });
  assert.equal(r2.code, 4);
  assert.equal(r2.메모, '아직 · 대학-05(보냄)');
});

test('원천공통: 모든 단계가 코드 3 막힘이면 종료 3(못 부름), 모두 실패면 종료 1(실패), 일부 성공이면 종료 0', async () => {
  const 단계 = [
    { 이름: '하나', 파일: 'a.js', 인자: [] },
    { 이름: '둘', 파일: 'b.js', 인자: [] },
  ];
  const 막힘 = await 공통.단계실행(단계, { 실행기: async () => ({ code: 3, 초: 1, 메모: '한도' }) });
  assert.equal(막힘.종료코드, 3);
  assert.equal(막힘.요약.결과, '못 부름');

  const 실패 = await 공통.단계실행(단계, { 실행기: async () => ({ code: 1, 초: 1, 메모: 'err' }) });
  assert.equal(실패.종료코드, 1);
  assert.equal(실패.요약.결과, '실패');

  let n = 0;
  const 일부 = await 공통.단계실행(단계, { 실행기: async () => ({ code: n++ === 0 ? 0 : 1, 초: 1, 메모: 'x' }) });
  assert.equal(일부.종료코드, 0);
  assert.equal(일부.요약.결과, '받음');
  assert.match(일부.요약.까닭, /둘 실패/);
});
