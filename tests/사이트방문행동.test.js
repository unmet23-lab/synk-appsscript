'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { 돌리기, 숫자줄, 보기글 } = require('../tools/사이트방문/모으기.js');
const { 요약쓰기, 행동보기글 } = require('../tools/사이트방문/요약.js');
const { 재계산 } = require('../tools/사이트방문/재집계.js');
const 설정 = require('../tools/사이트방문/설정.json');
const { 범위읽기, 마감범위 } = require('../tools/사이트방문/측정범위.js');
const { 마감판독 } = require('../tools/사이트방문/방문셈.js');

const 관용구 = '/korean/idioms/', 업무 = '/shift/ai-one-task/';
const 공개범위 = { version: 1, measured: ['/', 관용구, 업무], excluded: [] };
const 마감 = '2026-12-02T12:00:00+09:00', 오전 = '2026-12-02T09:00:00+09:00';
const 완료 = { 판: 'action-v1', 쪽: 관용구, 행동: 'idiom_daily_complete' };
const 복사 = { 판: 'action-v1', 쪽: 업무, 행동: 'ai_one_task_copy' };
const 방문 = { 판: 'visit-v1', 기록: '들어옴', 쪽: 관용구, '쪽 언어': '한국어 쪽', '들어온 곳': '직접', 기기: '휴대폰' };
const 줄 = (몸, 때 = 오전) => [때, JSON.stringify(몸)];

test('시트의 열 순서와 공백이 바뀌거나 이름이 겹쳐도 기존 마지막 열로 마감한다', () => {
  const 머리 = ['기록', '타임스탬프', '메모', ' 빼기 ', ' 기록 ', ' 타임스탬프 '];
  const 행 = (값, 때 = 오전, 빼기 = '') => ['invalid', 마감, '읽지 않는 값', 빼기, JSON.stringify(값), 때];
  const 판독 = 마감판독([머리, 행(방문), 행(완료), 행(완료, 마감),
    행(완료, 오전, '시험'), 행(복사, 'invalid'), 행(복사, 'invalid', '시험'), 행(방문, 'invalid'), []],
    설정.방문기록, 공개범위.measured, Date.parse(마감));
  assert.deepEqual(판독.줄들.map(r => r.쪽), [관용구]);
  assert.deepEqual(판독.행동줄들.map(r => r.행동), ['idiom_daily_complete']);
  assert.deepEqual(판독.행동버림까닭, { 시각: 1 });
  assert.equal(판독.시각미상, 2);
});

function 임시폴더(t) {
  const 폴더 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-action-'));
  t.after(() => fs.rmSync(폴더, { recursive: true, force: true }));
  return 폴더;
}

// 운영 수집 함수에 설문 응답과 범위 HTTP 응답만 주입한다.
async function 모으기(폴더, 행들, { 범위 = 공개범위, 앞요약 = null, 지금 = 마감, 시트실패 = false } = {}) {
  const fetch기 = async u => {
    if (u === 'https://synk.im/site-visit-scope.json' && 범위) return { ok: true, json: async () => 범위 };
    if (u.startsWith('https://sheets.googleapis.com/') && !시트실패) {
      return { ok: true, json: async () => ({ values: [['타임스탬프', '기록'], ...행들] }) };
    }
    throw Error('시험용 오프라인');
  };
  const { 요약 } = await 돌리기({ 지금: new Date(지금), 설정, 건너뛰기: ['목적', 'AI', '검색'],
    의존: { 장부폴더: 폴더, 앞요약, fetch기, 열쇠: {}, 접근토큰: async () => 'test' } });
  return 요약;
}

function 조회(자리, ...인자) {
  return spawnSync(process.execPath, [require.resolve('../tools/사이트방문/모으기.js'), '행동보기', ...인자],
    { encoding: 'utf8', env: { ...process.env, SYNK_SITE_VISITS_SUMMARY: 자리 } });
}

test('실제 수집, 요약 파일, CLI가 같은 한국 날짜의 분모와 분자를 쓴다', async t => {
  const 폴더 = 임시폴더(t), 자리 = path.join(폴더, 'summary.json');
  const 행들 = [줄(방문), 줄({ ...방문, '들어온 곳': 'SYNK 안' }), 줄(완료),
    줄(복사), 줄(완료, 마감), 줄(방문, '2026-12-01T14:59:59Z'), 줄(완료, '2026-12-01T14:59:59Z')];
  const s = await 모으기(폴더, 행들);
  요약쓰기(s, 자리);
  const cli = 조회(자리, '--경로', 관용구);
  assert.equal(cli.status, 0);
  assert.equal(cli.stdout.trim(), '2026-12-02 /korean/idioms/ 방문 2회, 핵심 행동 1건 (idiom_daily_complete 1건), 전환율 50% (한국 시간 12:00:00 마감)');
  assert.equal(cli.stdout.trim().split('\n').length, 1);
  assert.ok(보기글(s).includes(cli.stdout.trim()));
  assert.match(조회(자리, '--경로', 관용구, '--날', '2026-12-01').stdout, /방문 1회, 핵심 행동 1건 .*전환율 100%/);
  assert.match(조회(자리, '--경로', 업무).stdout, /방문 0회, 핵심 행동 1건 .*전환율 계산 안 함/);
  assert.equal(조회(자리, '--경로', 관용구, '--날', '2026-02-30').status, 1);
  assert.equal(조회(자리, '--경로', 관용구 + '?id=123').status, 1);
  assert.equal(숫자줄(s).화면별행동[0].핵심행동, 1);
  const 내일 = await 모으기(폴더, 행들, { 앞요약: s, 지금: '2026-12-03T01:00:00+09:00' });
  요약쓰기(내일, 자리);
  assert.match(조회(자리, '--경로', 관용구, '--날', '2026-12-02').stdout, /방문 2회, 핵심 행동 2건 .*전환율 100%/);
});

test('미허용 쌍, 식별 정보와 임의 필드는 사유 수만 남기고 기존 방문 수와 버림 사유는 보존한다', async t => {
  const 폴더 = 임시폴더(t);
  const 방문행 = [줄(방문), 줄({ ...방문, 쪽: '/' }), 줄({ ...방문, 기록: '누름', '누른 것': '문의 양식' }),
    줄({ ...방문, 기기: 'invalid' })];
  const 기존 = await 모으기(폴더, 방문행);
  const 예 = 'private-value';
  const 이상 = [{ ...완료, 행동: 예 }, { ...복사, 쪽: 관용구 }, { ...완료, 쪽: '/' },
    { ...완료, 쪽: 관용구 + '?email=' + 예 }, { ...완료, 쪽: 관용구 + '#' + 예 },
    { ...완료, email: 예 }, { ...완료, uid: 예 }, { ...완료, note: { text: 예 } },
    { ...완료, '들어온 곳': '직접' }, { ...완료, 쪽: ['\u002f'] }, { ...완료, 쪽: '__proto__' }];
  const s = await 모으기(폴더, [...방문행, 줄(완료), 줄(완료, 'invalid'), ...이상.map(o => 줄(o))]);
  assert.deepEqual(s.방문, 기존.방문);
  assert.deepEqual(s.쪽, 기존.쪽);
  const { 화면별, 버림까닭, ...나머지 } = s.행동;
  const { 화면별: 이전화면, 버림까닭: 이전버림, ...옛행동 } = 기존.행동;
  assert.deepEqual(나머지, 옛행동);
  assert.deepEqual(버림까닭, { '행동 이름': 2, '화면 경로': 5, '추가 필드': 4, 시각: 1 });
  assert.match(보기글(s), /마지막 수집까지 버린 핵심 행동 행은 .*행동 이름 2건.*입니다/);
  assert.equal(화면별[0].날마다.at(-1).핵심행동, 1);
  assert.ok(!JSON.stringify([s, 숫자줄(s)]).includes(예));
  assert.match(행동보기글(기존, 관용구, '2026-12-01'), /측정 자료가 없습니다/);
  assert.match(행동보기글({ ...s, 행동: 옛행동 }, 관용구), /측정 자료가 없습니다/);
});

test('행동 수신 전에는 방문만 표시하고, 수신이 확인된 뒤부터 행동 0건을 센다', async t => {
  const 폴더 = 임시폴더(t);
  const 방문행 = [줄(방문), 줄(방문, '2026-12-01T10:00:00+09:00')];
  const 첫판 = await 모으기(폴더, 방문행);
  assert.match(행동보기글(첫판, 관용구), /방문 1회, 핵심 행동 미측정, 전환율 계산 안 함/);
  assert.equal(첫판.행동.화면별[0].첫집계날, null);
  assert.equal(숫자줄(첫판).화면별행동[0].핵심행동, null);
  const 확인전 = await 모으기(폴더, 방문행, { 앞요약: 첫판 });
  assert.match(행동보기글(확인전, 관용구), /방문 1회, 핵심 행동 미측정/);
  const 첫행동 = await 모으기(폴더, [...방문행, 줄(완료)], { 앞요약: 확인전 });
  assert.match(행동보기글(첫행동, 관용구, '2026-12-01'), /방문 1회, 핵심 행동 미측정/);
  // 원시트에서 전날의 행동을 더 이상 읽지 못해도 앞 성공 요약의 시작일을 잇는다.
  const 다음 = await 모으기(폴더, [줄(방문, '2026-12-03T10:00:00+09:00')], {
    앞요약: 첫행동, 지금: '2026-12-03T11:00:00+09:00' });
  assert.match(행동보기글(다음, 관용구), /방문 1회, 핵심 행동 0건 .*전환율 0%/);
  assert.match(보기글(다음), /버린 핵심 행동 행은 0건입니다/);
});

test('분당 30건을 넘긴 화면의 해당 날짜에만 초과 수를 표시하고 전환율은 비운다', async t => {
  const 폴더 = 임시폴더(t);
  const 몰림 = Array.from({ length: 35 }, (_, i) => 줄(완료, `2026-12-02T09:00:${String(i).padStart(2, '0')}+09:00`));
  const 행들 = [줄(방문), ...몰림,
    줄(완료, '2026-12-02T09:01:00+09:00'), 줄({ ...방문, 쪽: 업무 }), 줄(복사)];
  const s = await 모으기(폴더, 행들);
  assert.deepEqual(s.행동.버림까닭, { '분당 한도': 5 });
  assert.match(행동보기글(s, 관용구), /핵심 행동 31건 .*전환율 계산 안 함 \(급증 의심, 한도 초과 5건\)/);
  assert.match(행동보기글(s, 업무), /핵심 행동 1건 .*전환율 100%/);
  assert.equal(s.방문.급증, null);
});

test('공개 범위, 캐시, 동봉본을 구분하고, 수집 실패 때 옛 값을 오늘 0건으로 쓰지 않는다', async t => {
  const 폴더 = 임시폴더(t), 행들 = [줄(완료), 줄(복사)];
  const 초회 = await 모으기(폴더, 행들, { 범위: null });
  assert.equal(초회.범위.상태, '동봉 목록 사용');
  assert.deepEqual(초회.행동.버림까닭, { '화면 경로': 1 });
  assert.match(행동보기글(초회, 업무), /범위 밖/);
  assert.match(행동보기글(초회, 관용구), /핵심 행동 1건/);
  const 확인 = await 모으기(폴더, 행들);
  const 캐시 = await 모으기(폴더, 행들, { 범위: null, 앞요약: 확인 });
  assert.equal(캐시.범위.상태, '마지막 확인본 사용');
  assert.match(행동보기글(캐시, 업무), /ai_one_task_copy 1건/);
  const 실패 = await 모으기(폴더, 행들, { 앞요약: 캐시, 시트실패: true, 지금: '2026-12-03T09:00:00+09:00' });
  assert.match(행동보기글(실패, 업무), /^2026-12-02 .*이전 수집값/);
  assert.equal(숫자줄(실패).화면별행동, undefined);
  const 옛범위 = await 범위읽기({ 설정, 지금: new Date('2026-11-30T09:00Z'), 공개확인: false });
  assert.equal(옛범위.measured.includes(관용구), false);
});

test('동봉본은 공개 확인 시각부터 SHIFT를 승인하고, 최신 제외·퇴역 캐시와 당시 마감을 보존한다', async () => {
  const 직전 = '2026-12-02T16:35:45.752Z', 공개 = '2026-12-02T16:35:45.753Z', 이후 = '2026-12-02T16:37:00.000Z';
  const 조회 = (때, 앞요약) => 범위읽기({ 설정, 지금: new Date(때), 앞요약, 공개확인: false });
  const 구판 = await 조회(직전);
  const 신판 = await 조회(공개, { 범위: { ...구판, 확인때: 직전 } });
  assert.deepEqual(구판.measured, require('../tools/사이트방문/site-visit-scope-20261202.json').measured);
  assert.ok(!구판.measured.includes(업무));
  // 업무 공개 시각의 동봉본은 광고 진단 공개(12-04) 전이라 /studio/fit/만 뺀 현재 동봉 목록이다.
  const 동봉정본 = require('../tools/사이트방문/site-visit-scope.json').measured;
  assert.deepEqual(신판.measured, 동봉정본.filter(p => p !== '/studio/fit/'));
  assert.ok(신판.measured.includes(업무));
  assert.ok(동봉정본.includes('/studio/fit/'));
  const 진단공개 = await 조회('2026-12-04T15:30:42.000Z');
  assert.deepEqual(진단공개.measured, 동봉정본);
  assert.equal(진단공개.동봉적용때, '2026-12-04T15:30:42.000Z');
  assert.ok(!(await 조회('2026-12-04T15:30:41.999Z')).measured.includes('/studio/fit/'));
  assert.deepEqual(구판.excluded, 신판.excluded);
  assert.deepEqual(구판.retiredMeasured, 신판.retiredMeasured);
  assert.equal(신판.확인때, null);

  const 미래 = { ...신판, 확인때: 이후 };
  assert.deepEqual(await 조회(직전, { 현재범위: 미래 }), 구판);
  const 퇴역 = { ...구판, 확인때: 공개, excluded: [...구판.excluded, 업무], retiredMeasured: [...구판.retiredMeasured, { path: 업무, until: 공개 }] };
  const 현재 = await 조회(공개, { 현재범위: 미래, 범위: 퇴역 });
  assert.equal(현재.상태, '마지막 확인본 사용');
  assert.ok(!현재.measured.includes(업무));
  assert.deepEqual(현재.excluded, 퇴역.excluded);
  assert.deepEqual(현재.retiredMeasured, 퇴역.retiredMeasured);

  const 개별확인 = { ...구판, measured: ['/', 관용구, '/event/'], 확인때: 직전 };
  assert.deepEqual(마감범위(설정, 신판, 직전, { 만든때: 직전, 범위: 개별확인 }).measured, 개별확인.measured);
  assert.deepEqual(마감범위(설정, 신판, 직전, { 만든때: 직전, 범위: 미래 }).measured, 구판.measured);
  const { 측정범위변경, ...옛설정 } = 설정;
  assert.deepEqual(마감범위(옛설정, 신판, 직전).measured, 구판.measured);
  assert.equal(마감범위(설정, 신판, 공개), 신판);
  const 같은판최신 = { ...현재, 확인때: 이후 };
  assert.equal(마감범위(설정, 같은판최신, 공개, { 만든때: 공개, 범위: 신판 }), 같은판최신);
});

test('공개 뒤 첫 오프라인 수집은 SHIFT 공개 직전의 복사와 전환율 분모를 소급하지 않는다', async t => {
  const 직전 = '2026-12-02T16:35:45.752Z', 공개 = '2026-12-02T16:35:45.753Z';
  const 업무방문 = { ...방문, 쪽: 업무 };
  const 행들 = [줄(방문, 직전), 줄(업무방문, 직전), 줄(복사, 직전), 줄(업무방문, 공개), 줄(복사, 공개)];
  const s = await 모으기(임시폴더(t), 행들, { 범위: null, 지금: '2026-12-02T16:36:00Z' });
  assert.equal(s.행동수집범위.하한[업무], 공개);
  assert.match(행동보기글(s, 업무), /방문 1회, 핵심 행동 1건 .*전환율 100%/);
  assert.equal(s.방문.본쪽, 3);
});

test('온라인 수집이 이미 센 SHIFT 기간은 캐시나 하루 장부로 이어도 그대로 집계한다', async t => {
  const 직전 = '2026-12-02T16:35:45.752Z', 첫때 = '2026-12-02T16:40:00.000Z', 다음때 = '2026-12-02T16:45:00.000Z';
  const 행들 = [줄({ ...방문, 쪽: 업무 }, 직전), 줄(복사, 직전)];
  const 퇴역범위 = { version: 1, measured: ['/', 관용구], excluded: [업무], retiredMeasured: [{ path: 업무, until: 첫때 }] };
  for (const 범위 of [공개범위, 퇴역범위]) {
    const 첫판 = await 모으기(임시폴더(t), 행들, { 범위, 지금: 첫때 });
    assert.equal(첫판.행동수집범위.하한[업무], undefined);
    assert.deepEqual(첫판.행동.버림까닭, {});
    for (const 앞요약 of [첫판, null]) {
      const 폴더 = 임시폴더(t);
      if (!앞요약) fs.writeFileSync(path.join(폴더, '하루.jsonl'), JSON.stringify(숫자줄(첫판)) + '\n');
      const 재개 = await 모으기(폴더, 행들, { 범위: null, 앞요약, 지금: 다음때 });
      // 동봉본에서 퇴역 화면이 다시 측정되면 기존 재등록 규칙을 따른다.
      if (!앞요약 && 범위 === 퇴역범위) {
        assert.equal(재개.행동수집범위.하한[업무], 첫때);
      } else {
        assert.equal(재개.행동수집범위.하한[업무], undefined);
        assert.deepEqual(재개.행동.버림까닭, {});
        if (범위 === 공개범위) assert.match(행동보기글(재개, 업무), /방문 1회, 핵심 행동 1건 .*전환율 100%/);
      }
    }
  }
});

test('첫 오프라인 수집의 하한은 하루 장부만 남거나 요약의 행동 범위가 깨져도 유지된다', async t => {
  const 공개 = '2026-12-02T16:35:45.753Z', 직전 = '2026-12-02T16:35:45.752Z';
  const 행들 = [줄({ ...방문, 쪽: 업무 }, 직전), 줄(복사, 직전), 줄(방문, 직전), 줄(완료, 직전)];
  const 첫때 = '2026-12-02T16:36:00.000Z', 재시도 = '2026-12-02T16:37:00.000Z';
  const 첫판 = await 모으기(임시폴더(t), 행들, { 범위: null, 지금: 첫때 });
  const 장부줄 = 숫자줄(첫판);
  const 손상 = { ...첫판, 행동수집범위: { measured: '손상' } };
  const 구판줄 = { ...장부줄 };
  delete 구판줄.행동하한;
  const 제외줄 = { 집계때: '2026-12-02T16:35:30.000Z', 사람: 0, 방문범위: { measured: ['/', 관용구] } };
  const 손상하한 = [[공개], { '/unknown/': 공개 }, { [업무]: '2026-12-03' }, { [업무]: 재시도 }];
  const 상태들 = [[null, [장부줄]], [손상, []], [손상, [장부줄]], [null, [구판줄]], [null, [제외줄, 구판줄]]];
  for (const 하한 of 손상하한) {
    const 요약 = { ...첫판, 행동수집범위: { ...첫판.행동수집범위, 하한 } };
    assert.equal(숫자줄(요약).행동하한, undefined);
    상태들.push([요약, [{ ...장부줄, 행동하한: 하한 }]]);
  }
  for (const [앞요약, 장부] of 상태들) {
    const 폴더 = 임시폴더(t);
    fs.writeFileSync(path.join(폴더, '하루.jsonl'), 장부.map(행 => JSON.stringify(행)).join('\n'));
    const s = await 모으기(폴더, 행들, { 범위: null, 앞요약, 지금: 재시도 });
    assert.equal(s.행동수집범위.하한[업무], 공개);
    assert.match(행동보기글(s, 업무), /방문 0회, 핵심 행동 미측정/);
    assert.match(행동보기글(s, 관용구), /방문 1회, 핵심 행동 1건/);
    assert.equal(s.방문.본쪽, 2);
  }
  assert.deepEqual(장부줄.행동하한, { [업무]: 공개 });
});

test('공개 뒤 시트 수집에 실패한 측정·퇴역 캐시는 최초 또는 제외 뒤 성공해도 공개 전 행을 승인하지 않는다', async t => {
  const 직전 = '2026-12-02T16:35:45.752Z', 공개 = '2026-12-02T16:35:45.753Z';
  const 행들 = [줄({ ...방문, 쪽: 업무 }, 직전), 줄(복사, 직전)];
  const 폴더 = 임시폴더(t);
  const 제외 = { version: 1, measured: ['/', 관용구], excluded: [업무] };
  const 퇴역 = { ...제외, retiredMeasured: [{ path: 업무, until: '2026-12-02T16:36:00.000Z' }] };
  const 지난제외 = await 모으기(폴더, 행들, { 범위: 제외, 지금: '2026-12-02T16:35:30Z' });
  for (const 앞요약 of [null, 지난제외]) {
    for (const 범위 of [공개범위, 퇴역]) {
      const 실패 = await 모으기(폴더, 행들, { 범위, 앞요약, 지금: '2026-12-02T16:36:00Z', 시트실패: true });
      const s = await 모으기(폴더, 행들, { 범위: null, 앞요약: 실패, 지금: '2026-12-02T16:37:00Z' });
      assert.equal(s.범위.상태, '마지막 확인본 사용');
      assert.equal(s.행동수집범위.하한[업무], 공개);
      assert.equal(s.행동.버림까닭['화면 경로'], 1);
      if (범위 === 공개범위) assert.match(행동보기글(s, 업무), /방문 0회, 핵심 행동 미측정/);
      assert.equal(s.방문.본쪽, 1);
    }
  }
});

test('방문 재집계를 반복해도 같은 마감의 행동과 과거 장부가 보존된다', async t => {
  const 행들 = [줄(방문), 줄(완료)];
  const s = await 모으기(임시폴더(t), 행들);
  // 당시 요약을 만든 뒤 원시트에 이른 시각의 행동이 한 줄 더 있어도 방문 재집계는 행동 기록을 바꾸지 않는다.
  const 입력 = { 값: [['타임스탬프', '기록'], ...행들, 줄(완료)], 설정, 범위: s.범위, 앞: s, 장부: [숫자줄(s)] };
  const 첫째 = 재계산(입력);
  assert.deepEqual(첫째.요약.행동.화면별, s.행동.화면별);
  assert.deepEqual(첫째.장부[0].화면별행동, 숫자줄(s).화면별행동);
  assert.deepEqual(재계산({ ...입력, 앞: 첫째.요약, 장부: 첫째.장부 }), 첫째);
});

test('화면 재등록 시 마지막 성공 수집에서 거른 행동과 방문 분모를 되살리지 않는다', async t => {
  const 폴더 = 임시폴더(t), 이전 = '2026-12-01T10:00:00+09:00';
  const 업무방문 = { ...방문, 쪽: 업무 };
  const 옛행 = [줄(업무방문, 이전), 줄(복사, 이전)];
  const 공개때 = await 모으기(폴더, 옛행, { 지금: '2026-12-01T12:00:00+09:00' });
  const 첫장부 = 숫자줄(공개때);
  const 앞행 = [...옛행, 줄(업무방문), 줄(복사)];
  const 제외범위 = { ...공개범위, measured: ['/', 관용구], excluded: [업무] };
  const 제외 = await 모으기(폴더, 앞행, { 범위: 제외범위, 앞요약: 공개때 });
  const 실제마감 = 제외.행동수집범위.받은때;
  assert.equal(제외.행동.버림까닭['화면 경로'], 2);
  const 실패 = await 모으기(폴더, 앞행, { 앞요약: 제외, 시트실패: true, 지금: '2026-12-02T14:00:00+09:00' });
  assert.deepEqual(실패.행동수집범위, 제외.행동수집범위);
  // 실패한 회차의 마감과 지난 성공 회차의 마감 사이에 온 줄은 다음 수집이 처음 판정한다.
  const 뒤행 = [...앞행, 줄(업무방문, 마감), 줄(복사, 마감), 줄(업무방문, '2026-12-02T13:00:00+09:00')];
  const 재개 = await 모으기(폴더, 뒤행, { 앞요약: 실패, 지금: '2026-12-03T11:00:00+09:00' });
  assert.equal(재개.행동수집범위.하한[업무], 실제마감);
  assert.deepEqual(재개.행동.버림까닭, { '화면 경로': 2 });
  assert.match(행동보기글(재개, 업무, '2026-12-02'), /방문 2회, 핵심 행동 1건 .*50%/);
  assert.equal(재개.방문.본쪽, 4, '기존 방문 통계의 종전 범위 규칙은 유지한다');
  assert.match(행동보기글(재개, 업무, '2026-12-01'), /측정 자료가 없습니다/);
  assert.equal(첫장부.화면별행동.find(r => r.쪽 === 업무).핵심행동, 1);
  const 반복 = await 모으기(폴더, 뒤행, { 범위: null, 앞요약: 재개, 지금: '2026-12-04T11:00:00+09:00' });
  assert.equal(반복.행동수집범위.하한[업무], 실제마감);
  assert.match(행동보기글(반복, 업무, '2026-12-02'), /방문 2회, 핵심 행동 1건 .*50%/);
});

test('구판 성공 요약의 범위와 세는쪽에서 당시 제외를 복구한다', async t => {
  const 폴더 = 임시폴더(t), 받은때 = new Date(마감).toISOString();
  const 옛요약 = { 판: 1, 만든때: 받은때, 방문: { 상태: '됨', 받은때 } };
  const 뒤행 = [줄(복사), 줄(복사, 마감), 줄({ ...방문, 쪽: 업무 }, 마감)];
  for (const 기록 of [{ 범위: { measured: ['/', 관용구] } }, { 세는쪽: ['/', 관용구] }]) {
    const 다음 = await 모으기(폴더, 뒤행, { 앞요약: { ...옛요약, ...기록 }, 지금: '2026-12-02T14:00:00+09:00' });
    assert.equal(다음.행동수집범위.하한[업무], 받은때);
    assert.match(행동보기글(다음, 업무), /방문 1회, 핵심 행동 1건/);
    assert.deepEqual(다음.행동.버림까닭, { '화면 경로': 1 });
  }
});

test('구판의 낡은 결과는 새 요약의 시각을 쓰지 않고 같은 마감의 공개 범위 또는 성공 장부를 복원한다', async t => {
  const 폴더 = 임시폴더(t), 받은때 = new Date(마감).toISOString();
  const 낡은 = { 판: 1, 만든때: '2026-12-02T05:00:00.000Z', 방문: { 상태: '됨', 낡음: true, 받은때 } };
  const 범위 = { measured: ['/', 관용구], excluded: [업무] };
  const 행들 = [줄(완료), 줄(복사), 줄(복사, 마감)];
  const 읽기 = s => 모으기(폴더, 행들, { 앞요약: s, 지금: '2026-12-02T16:00:00+09:00' });
  const 확인 = await 읽기({ ...낡은, 범위: { ...범위, 확인때: 받은때 } });
  assert.equal(확인.행동수집범위.하한[업무], 받은때);
  assert.match(행동보기글(확인, 관용구), /핵심 행동 1건/);
  const 시각만 = { ...낡은, 범위: { ...공개범위, 확인때: 낡은.만든때 } };
  const 불명 = await 읽기(시각만);
  assert.equal(불명.행동수집범위.하한[관용구], 받은때);
  assert.equal(불명.행동수집범위.하한[업무], 받은때);
  assert.match(행동보기글(불명, 업무), /핵심 행동 1건/);
  const 장부 = [
    { 집계때: 받은때, 사람: 0, 방문범위: 범위 },
    { 집계때: 낡은.만든때, 방문낡음: true, 사람: 0, 방문범위: 공개범위 },
  ];
  fs.writeFileSync(path.join(폴더, '하루.jsonl'), 장부.map(r => JSON.stringify(r)).join('\n') + '\n');
  const 복원 = await 읽기(시각만);
  assert.equal(복원.행동수집범위.하한[관용구], undefined);
  assert.equal(복원.행동수집범위.하한[업무], 받은때);
  assert.match(행동보기글(복원, 관용구), /핵심 행동 1건/);
  assert.match(행동보기글(복원, 업무), /핵심 행동 1건/);
});

test('손상된 행동 필드와 구판 시작일만으로 방문 수집을 막거나 미계측 화면을 0%로 만들지 않는다', async t => {
  const 폴더 = 임시폴더(t);
  const 첫판 = await 모으기(폴더, [줄(방문)]);
  const 손상범위 = { 받은때: 첫판.만든때, measured: '/', retired: null, 하한: {} };
  const 양수없음 = { 쪽: 관용구, 첫집계날: '2026-11-23', 날마다: [null, { 날: '2026-12-02', 핵심행동: 0 }] };
  for (const 화면별 of [null, {}, [null, 양수없음]]) {
    const 앞요약 = { ...첫판, 행동수집범위: 손상범위, 행동: { ...첫판.행동, 화면별 } };
    const s = await 모으기(폴더, [줄(방문)], { 앞요약 });
    assert.equal(s.방문.사람, 1);
    assert.match(행동보기글(s, 관용구), /방문 1회, 핵심 행동 미측정/);
    assert.doesNotThrow(() => 보기글(앞요약));
    assert.doesNotThrow(() => 숫자줄(앞요약));
  }
  const 양수 = { ...양수없음, 날마다: [{ 날: '2026-12-01', 핵심행동: 1 }] };
  const s = await 모으기(폴더, [줄(방문)], { 앞요약: { ...첫판, 행동수집범위: null, 행동: { ...첫판.행동, 화면별: [양수] } } });
  assert.equal(s.행동수집범위.첫수신[관용구], '2026-12-01');
  assert.match(행동보기글(s, 관용구), /방문 1회, 핵심 행동 0건/);
});

test('광고 진단의 준비 메모 복사는 허용 목록의 쌍만 세고, 측정 범위에 든 뒤에만 전환율을 낸다', async t => {
  const 진단 = '/studio/fit/';
  const 진단방문 = { ...방문, 쪽: 진단 };
  const 진단복사 = { 판: 'action-v1', 쪽: 진단, 행동: 'studio_fit_brief_copy' };
  assert.deepEqual(require('../tools/사이트방문/핵심행동목록.json')[진단], ['studio_fit_brief_copy']);
  const 행들 = [줄(진단방문), 줄(진단방문), 줄(진단복사), 줄({ ...진단복사, 행동: 'ai_one_task_copy' }),
    줄({ ...복사, 행동: 'studio_fit_brief_copy' }), 줄(복사)];
  const 폴더 = 임시폴더(t), 자리 = path.join(폴더, 'summary.json');
  const s = await 모으기(폴더, 행들, { 범위: { version: 1, measured: ['/', 관용구, 업무, 진단], excluded: [] } });
  assert.match(행동보기글(s, 진단), /방문 2회, 핵심 행동 1건 \(studio_fit_brief_copy 1건\), 전환율 50%/);
  assert.match(행동보기글(s, 업무), /ai_one_task_copy 1건/);
  assert.deepEqual(s.행동.버림까닭, { '행동 이름': 2 });
  요약쓰기(s, 자리);
  const cli = 조회(자리, '--경로', 진단);
  assert.equal(cli.status, 0);
  assert.equal(cli.stdout.trim(), '2026-12-02 /studio/fit/ 방문 2회, 핵심 행동 1건 (studio_fit_brief_copy 1건), 전환율 50% (한국 시간 12:00:00 마감)');
  // 공개 범위에 오르기 전에는 같은 행을 세지 않는다.
  const 전 = await 모으기(임시폴더(t), 행들);
  assert.match(행동보기글(전, 진단), /측정 범위 밖/);
  assert.equal(전.행동.버림까닭['화면 경로'], 2);
});

test('유학 확인 화면은 측정 목록에 들어간 뒤 path_study_check_copy만 세고 다른 화면의 행동 이름은 버린다', async t => {
  const 유학 = '/study-abroad/check/';
  const 폴더 = 임시폴더(t), 자리 = path.join(폴더, 'summary.json');
  const 유학방문 = { ...방문, 쪽: 유학 };
  const 유학복사 = { 판: 'action-v1', 쪽: 유학, 행동: 'path_study_check_copy' };
  const 범위 = { version: 1, measured: ['/', 관용구, 업무, 유학], excluded: [] };
  const 행들 = [줄(방문), 줄(완료), 줄(유학방문), 줄(유학방문, '2026-12-02T10:00:00+09:00'), 줄(유학복사),
    줄({ ...유학복사, 행동: 'ai_one_task_copy' }), 줄({ ...복사, 쪽: 유학 }), 줄({ ...유학복사, 쪽: 관용구 })];
  const s = await 모으기(폴더, 행들, { 범위 });
  요약쓰기(s, 자리);
  const cli = 조회(자리, '--경로', 유학);
  assert.equal(cli.status, 0);
  assert.equal(cli.stdout.trim(), '2026-12-02 /study-abroad/check/ 방문 2회, 핵심 행동 1건 (path_study_check_copy 1건), 전환율 50% (한국 시간 12:00:00 마감)');
  assert.deepEqual(s.행동.버림까닭, { '행동 이름': 3 });
  assert.match(조회(자리, '--경로', 관용구).stdout, /방문 1회, 핵심 행동 1건 \(idiom_daily_complete 1건\), 전환율 100%/);
  const 전 = await 모으기(임시폴더(t), 행들);
  assert.ok(!전.행동.화면별.some(x => x.쪽 === 유학));
});

test('같은 동봉판 기간에 공개 목록이 넓어져도 재집계는 그 마감에 확인한 목록으로 사람 수를 지킨다', async t => {
  const 진단 = '/studio/fit/';
  const 최신 = { version: 1, measured: ['/', 관용구, 업무, 진단], excluded: [], retiredMeasured: [],
    상태: '공개본 확인', 확인때: '2026-12-05T02:00:00.000Z' };
  // 12-03은 진단 공개 전 동봉판, 12-05 09:00은 최신 확인본과 같은 동봉판 기간이다.
  for (const [당시, 오전당시] of [['2026-12-03T12:00:00+09:00', '2026-12-03T09:00:00+09:00'],
    ['2026-12-05T09:00:00+09:00', '2026-12-05T08:00:00+09:00']]) {
    const 행들 = [줄(방문, 오전당시), 줄({ ...방문, 쪽: 진단 }, 오전당시)];
    const s = await 모으기(임시폴더(t), 행들, { 지금: 당시 });
    assert.equal(s.방문.사람, 1);
    const 범위 = 마감범위(설정, 최신, s.만든때, s);
    assert.ok(!범위.measured.includes(진단));
    const 입력 = { 값: [['타임스탬프', '기록'], ...행들], 설정, 범위, 앞: s, 장부: [숫자줄(s)] };
    const 결과 = 재계산(입력);
    assert.equal(결과.요약.방문.사람, 1);
    assert.equal(결과.장부[0].사람, 1);
    // 1회차 결과를 저장한 뒤 그 저장본으로 2회차, 3회차를 돌려도 당시 공개 목록을 지킨다.
    let 앞 = 결과.요약, 장부 = 결과.장부;
    for (let 회차 = 2; 회차 <= 3; 회차++) {
      앞 = JSON.parse(JSON.stringify(앞));
      const 다음범위 = 마감범위(설정, 최신, 앞.만든때, 앞);
      assert.ok(!다음범위.measured.includes(진단), 회차 + '회차');
      assert.equal(다음범위.상태, '당시 공개 목록');
      const 다음 = 재계산({ ...입력, 범위: 다음범위, 앞, 장부 });
      assert.equal(다음.요약.방문.사람, 1, 회차 + '회차');
      assert.equal(다음.장부[0].사람, 1, 회차 + '회차');
      앞 = 다음.요약; 장부 = 다음.장부;
    }
    // 최신 목록을 그대로 쓰면 당시 세지 않던 화면이 사람 수에 섞인다.
    assert.equal(재계산({ ...입력, 범위: 최신 }).요약.방문.사람, 2);
  }
});

test('동봉본은 광고 진단 공개 뒤 오프라인 회차에도 /studio/fit/ 행동을 보존하고 공개 전 행은 소급하지 않는다', async t => {
  const 진단 = '/studio/fit/', 진단공개 = '2026-12-04T15:30:42.000Z';
  const 진단방문 = { ...방문, 쪽: 진단 }, 진단복사 = { 판: 'action-v1', 쪽: 진단, 행동: 'studio_fit_brief_copy' };
  const 공개전 = '2026-12-05T00:20:00+09:00', 공개뒤 = '2026-12-05T08:00:00+09:00';
  const 행들 = [줄(진단방문, 공개전), 줄(진단복사, 공개전), 줄(진단방문, 공개뒤), 줄(진단복사, 공개뒤)];
  const 폴더 = 임시폴더(t);
  const 오프라인 = await 모으기(폴더, 행들, { 범위: null, 지금: '2026-12-05T09:00:00+09:00' });
  assert.equal(오프라인.범위.상태, '동봉 목록 사용');
  assert.ok(오프라인.범위.measured.includes(진단));
  assert.equal(오프라인.행동수집범위.하한[진단], 진단공개);
  assert.match(행동보기글(오프라인, 진단), /방문 1회, 핵심 행동 1건/);
  const 복구 = await 모으기(폴더, 행들, { 범위: { version: 1, measured: ['/', 관용구, 업무, 진단], excluded: [] },
    앞요약: 오프라인, 지금: '2026-12-05T10:00:00+09:00' });
  assert.equal(복구.범위.상태, '공개본 확인');
  assert.equal(복구.행동수집범위.하한[진단], 진단공개);
  assert.match(행동보기글(복구, 진단), /방문 1회, 핵심 행동 1건 .*전환율 100%/);
});

test('요약 없이 하루 장부만 남아도 장부에 적힌 첫 행동 수신을 이어 다음 날 0건을 센다', async t => {
  const 첫판 = await 모으기(임시폴더(t), [줄(방문), 줄(완료)]);
  const 장부줄 = 숫자줄(첫판);
  assert.equal(장부줄.화면별행동.find(r => r.쪽 === 관용구).핵심행동, 1);
  const 폴더 = 임시폴더(t);
  fs.writeFileSync(path.join(폴더, '하루.jsonl'), JSON.stringify(장부줄) + '\n');
  const 다음 = await 모으기(폴더, [줄(방문, '2026-12-03T10:00:00+09:00')], { 지금: '2026-12-03T11:00:00+09:00' });
  assert.equal(다음.행동수집범위.첫수신[관용구], '2026-12-02');
  assert.match(행동보기글(다음, 관용구), /방문 1회, 핵심 행동 0건 .*전환율 0%/);
  // 장부에 행동이 없던 화면은 그대로 미측정이다.
  assert.match(행동보기글(다음, 업무), /핵심 행동 미측정/);
});

test('60초 진단은 측정 목록에 들어간 뒤 boss_diagnosis_copy만 세고, 다른 화면의 행동 이름이나 쪽을 섞은 행은 버린다', async t => {
  const 맞춤진단 = '/diagnosis/';
  assert.deepEqual(require('../tools/사이트방문/핵심행동목록.json')[맞춤진단], ['boss_diagnosis_copy']);
  // 다섯째 화면을 더해도 기존 네 화면의 차례는 그대로다(요약의 화면별 첫 줄이 관용구)
  assert.deepEqual(Object.keys(require('../tools/사이트방문/핵심행동목록.json')),
    [관용구, 업무, '/studio/fit/', '/study-abroad/check/', 맞춤진단, '/en/diagnosis/', '/en/studio/fit/',
      '/entertainment/artist/', '/en/entertainment/artist/', '/entertainment/contents/', '/en/entertainment/contents/', '/world/', '/korean/topik-mock/']);
  const 폴더 = 임시폴더(t), 자리 = path.join(폴더, 'summary.json');
  const 진단방문 = { ...방문, 쪽: 맞춤진단 };
  const 진단복사 = { 판: 'action-v1', 쪽: 맞춤진단, 행동: 'boss_diagnosis_copy' };
  const 범위 = { version: 1, measured: ['/', 관용구, 업무, 맞춤진단], excluded: [] };
  const 행들 = [줄(방문), 줄(완료), 줄(진단방문), 줄(진단방문, '2026-12-02T10:00:00+09:00'), 줄(진단복사),
    줄({ ...진단복사, 행동: 'studio_fit_brief_copy' }), 줄({ ...복사, 쪽: 맞춤진단 }), 줄({ ...진단복사, 쪽: 업무 })];
  const s = await 모으기(폴더, 행들, { 범위 });
  요약쓰기(s, 자리);
  const cli = 조회(자리, '--경로', 맞춤진단);
  assert.equal(cli.status, 0);
  assert.equal(cli.stdout.trim(), '2026-12-02 /diagnosis/ 방문 2회, 핵심 행동 1건 (boss_diagnosis_copy 1건), 전환율 50% (한국 시간 12:00:00 마감)');
  assert.deepEqual(s.행동.버림까닭, { '행동 이름': 3 });
  assert.match(조회(자리, '--경로', 관용구).stdout, /방문 1회, 핵심 행동 1건 \(idiom_daily_complete 1건\), 전환율 100%/);
  // 공개 범위에 오르기 전에는 같은 행을 세지 않는다
  const 전 = await 모으기(임시폴더(t), 행들);
  assert.ok(!전.행동.화면별.some(x => x.쪽 === 맞춤진단 && x.날마다.some(d => d.핵심행동 > 0)));
});

test('영문 60초 진단은 측정 목록에 들어간 뒤 boss_diagnosis_en_copy만 세고, 한국어 진단의 행동 이름이나 쪽을 섞은 행은 버린다', async t => {
  const 영문진단 = '/en/diagnosis/', 맞춤진단 = '/diagnosis/';
  assert.deepEqual(require('../tools/사이트방문/핵심행동목록.json')[영문진단], ['boss_diagnosis_en_copy']);
  const 폴더 = 임시폴더(t), 자리 = path.join(폴더, 'summary.json');
  const 영문방문 = { ...방문, 쪽: 영문진단 };
  const 영문복사 = { 판: 'action-v1', 쪽: 영문진단, 행동: 'boss_diagnosis_en_copy' };
  const 범위 = { version: 1, measured: ['/', 관용구, 맞춤진단, 영문진단], excluded: [] };
  const 행들 = [줄(방문), 줄(영문방문), 줄(영문방문, '2026-12-02T10:00:00+09:00'), 줄(영문복사),
    줄({ ...영문복사, 행동: 'boss_diagnosis_copy' }), 줄({ ...영문복사, 쪽: 맞춤진단 })];
  const s = await 모으기(폴더, 행들, { 범위 });
  요약쓰기(s, 자리);
  const cli = 조회(자리, '--경로', 영문진단);
  assert.equal(cli.status, 0);
  assert.equal(cli.stdout.trim(), '2026-12-02 /en/diagnosis/ 방문 2회, 핵심 행동 1건 (boss_diagnosis_en_copy 1건), 전환율 50% (한국 시간 12:00:00 마감)');
  assert.deepEqual(s.행동.버림까닭, { '행동 이름': 2 });
});

test('영문 광고 견적과 Artist·Contents 허브 네 쪽은 측정 목록에 든 뒤 제 행동만 세고, 섞은 행동과 추가 필드는 버린다', async t => {
  const 쌍 = { '/en/studio/fit/': 'studio_fit_en_brief_copy', '/entertainment/artist/': 'artist_hub_outbound', '/en/entertainment/artist/': 'artist_hub_en_outbound',
    '/entertainment/contents/': 'contents_hub_outbound', '/en/entertainment/contents/': 'contents_hub_en_outbound' };
  const 쪽들 = Object.keys(쌍), 목록 = require('../tools/사이트방문/핵심행동목록.json');
  assert.equal(Object.keys(목록).length, 13); // 허브·영문 광고 견적 다섯 + 기존 여섯 + WORLD + 모의시험
  const 범위 = { version: 1, measured: ['/', 관용구, ...쪽들], excluded: [] };
  const 예 = 'private-value';
  const 행들 = [];
  쪽들.forEach((쪽, i) => {
    assert.deepEqual(목록[쪽], [쌍[쪽]]);
    const 행동 = { 판: 'action-v1', 쪽, 행동: 쌍[쪽] };
    행들.push(줄({ ...방문, 쪽 }), 줄({ ...방문, 쪽 }, '2026-12-02T10:00:00+09:00'), 줄(행동),
      줄({ ...행동, 행동: 쌍[쪽들[(i + 1) % 쪽들.length]] }), 줄({ ...행동, url: 'https://example.com/' + 예 }), 줄({ ...행동, email: 예 }),
      줄({ ...행동, 쪽: 쪽 + '?to=' + 예 }));
  });
  행들.push(줄({ 판: 'action-v1', 쪽: '/entertainment/life/', 행동: 'artist_hub_outbound' }));
  const 폴더 = 임시폴더(t), 자리 = path.join(폴더, 'summary.json');
  const s = await 모으기(폴더, 행들, { 범위 });
  요약쓰기(s, 자리);
  for (const 쪽 of 쪽들) {
    const cli = 조회(자리, '--경로', 쪽);
    assert.equal(cli.status, 0);
    assert.equal(cli.stdout.trim(), `2026-12-02 ${쪽} 방문 2회, 핵심 행동 1건 (${쌍[쪽]} 1건), 전환율 50% (한국 시간 12:00:00 마감)`);
  }
  assert.deepEqual(s.행동.버림까닭, { '행동 이름': 5, '추가 필드': 10, '화면 경로': 6 });
  assert.ok(!JSON.stringify([s, 숫자줄(s)]).includes(예));
  // 공개본 측정 목록에 다섯 쪽이 모두 들어 있어야 실제로 세어진다
  const 공개본 = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../experiences/synk-home-v2/public/site-visit-scope.json'), 'utf8'));
  for (const 쪽 of 쪽들) assert.ok(공개본.measured.includes(쪽), 쪽);
});

test('TOPIK 모의시험은 측정 목록에 든 뒤 topik_mock_complete만 세고, 목록에 들기 전의 행과 섞은 행동은 버린다', async t => {
  const 모의시험 = '/korean/topik-mock/';
  assert.deepEqual(require('../tools/사이트방문/핵심행동목록.json')[모의시험], ['topik_mock_complete']);
  const 폴더 = 임시폴더(t), 자리 = path.join(폴더, 'summary.json');
  const 시험방문 = { ...방문, 쪽: 모의시험 }, 시험완료 = { 판: 'action-v1', 쪽: 모의시험, 행동: 'topik_mock_complete' };
  const 행들 = [줄(시험방문), 줄(시험방문, '2026-12-02T10:00:00+09:00'), 줄(시험완료),
    줄({ ...시험완료, 행동: 'idiom_daily_complete' }), 줄({ ...시험완료, 쪽: 관용구 }), 줄({ ...시험완료, 점수: 80 })];
  const s = await 모으기(폴더, 행들, { 범위: { version: 1, measured: ['/', 관용구, 모의시험], excluded: [] } });
  요약쓰기(s, 자리);
  const cli = 조회(자리, '--경로', 모의시험);
  assert.equal(cli.status, 0);
  assert.equal(cli.stdout.trim(), '2026-12-02 /korean/topik-mock/ 방문 2회, 핵심 행동 1건 (topik_mock_complete 1건), 전환율 50% (한국 시간 12:00:00 마감)');
  const 전 = await 모으기(임시폴더(t), 행들);
  assert.ok(!전.행동.화면별.some(x => x.쪽 === 모의시험 && x.날마다.some(d => d.핵심행동 > 0)));
});

test('공개 원천의 측정 목록과 사이트맵에 모의시험이 한 번씩 있고 공개사본이 내는 꼴과 같다', () => {
  const 원천 = 이름 => fs.readFileSync(path.resolve(__dirname, '../experiences/synk-home-v2/public', 이름), 'utf8').replaceAll('\r\n', '\n');
  const 범위 = 원천('site-visit-scope.json');
  assert.equal(JSON.parse(범위).measured.filter(x => x === '/korean/topik-mock/').length, 1);
  assert.equal(범위, JSON.stringify(JSON.parse(범위), null, 2) + '\n');
  assert.equal((원천('sitemap.xml').match(/<url><loc>https:\/\/synk\.im\/korean\/topik-mock\/<\/loc><lastmod>\d{4}-\d{2}-\d{2}<\/lastmod><\/url>/g) || []).length, 1);
});
