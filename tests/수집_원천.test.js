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

test('path원천수집: 기본은 3단계, --카본보내기 시 4단계이며 코드 4(아직)를 정상 대기로 처리한다', async () => {
  assert.throws(() => 패스.인자([]), /--회차/);
  const o1 = 패스.인자(['--회차', '05', '--날짜', '2026-12-01']);
  assert.deepEqual(패스.단계만들기(o1).map((x) => x.이름), ['원문대조', '카본읽기', 'GPT조사']);

  const o2 = 패스.인자(['--회차', '17', '--카본보내기', '--날짜', '2026-12-01']);
  assert.deepEqual(패스.단계만들기(o2).map((x) => x.이름), ['원문대조', '카본읽기', 'GPT조사', '카본보내기']);

  const r = await 공통.단계실행(패스.단계만들기(o1), {
    실행기: async (파일) => {
      if (파일.endsWith('카본조사.js')) return { code: 4, 초: 2, 메모: '아직 생성 중' };
      return { code: 0, 초: 3, 메모: 'ok' };
    },
  });
  assert.equal(r.종료코드, 0);
  assert.equal(r.요약.결과, '받음');
  assert.equal(r.요약.단계[1].상태, '대기(4)');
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
