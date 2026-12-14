'use strict';

// 수집 한 장(tools/수집/) — 목록 · 때 판정 · 공모 보고서 바꾸기 · 찾은 AI 합치기. AI를 부르지 않는다. 공고 · 주소는 모두 지어낸 값이다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const 돌 = require('../tools/수집/돌리기.js');
const 원천수집 = require('../tools/수집/오리진원천수집.js');
const 찾기 = require('../tools/수집/공모찾기.js');
const 상태 = require('../tools/수집/상태.js');
const 그록 = require('../tools/lib/grok-contests.cjs');

const 뿌리 = path.resolve(__dirname, '..');
const 종류들 = ['수집 예약', 'Windows 예약', 'Claude 예약', 'Codex 앱 예약', '그록봇', '회사 서버 예약', '손으로'];

test('목록: 일마다 이름 · 누가 · 돌리는 곳 · 주기 · 결과 · 읽는 곳이 있고, 수집 예약은 있는 명령과 시각을 가진다', () => {
  const 목록 = 돌.목록읽기();
  const id들 = new Set();
  for (const 일 of 목록) {
    assert.ok(/^[^\s]+$/.test(일.id) && !id들.has(일.id), `id ${일.id}`);
    id들.add(일.id);
    for (const k of ['이름', '누가', '결과', '읽는곳']) assert.ok(String(일[k] || '').trim(), `${일.id}.${k}`);
    assert.ok(종류들.includes(일.돌리는곳?.종류), `${일.id} 돌리는곳`);
    if (일.돌리는곳.종류 === '수집 예약') {
      assert.ok(fs.existsSync(path.join(뿌리, 일.명령[0])), `${일.id} 명령 파일`);
      assert.ok(돌.오늘회차(일, Date.now()), `${일.id} 주기 시각`);
    } else assert.ok(일.돌리는곳.이름 && 일.주기?.글, `${일.id} 예약 이름 · 주기 글`);
  }
  for (const id of ['공모-opus', '공모-sol', '공모-gemini', '공모-그록']) assert.ok(id들.has(id), `공모전 찾기 넷: ${id}`);
});

test('오리진원천-EXPERIENCE는 매주 월요일과 목요일 02:30에 수집하고 화요일은 건너뛴다', () => {
  const 예약 = 돌.목록읽기().find((x) => x.id === '오리진원천-EXPERIENCE');
  assert.ok(예약, '목록.json에 오리진원천-EXPERIENCE 수집 예약이 없다');
  assert.equal(예약.돌리는곳.종류, '수집 예약');
  assert.deepEqual(예약.주기.매주, ['월', '목']);
  assert.equal(예약.주기.시각, '02:30');
  assert.deepEqual(예약.명령, ['tools/수집/오리진원천수집.js', 'EXPERIENCE']);
  assert.equal(원천수집.인자(예약.명령.slice(1)).부서, 예약.명령[1]);

  for (const [시각, 기대] of [
    ['2026-12-14T02:29:00+09:00', false],
    ['2026-12-14T02:30:00+09:00', true],
    ['2026-12-14T02:35:00+09:00', true],
    ['2026-12-17T02:29:00+09:00', false],
    ['2026-12-17T02:30:00+09:00', true],
    ['2026-12-17T02:35:00+09:00', true],
  ]) {
    assert.equal(돌.때인가(예약, [], Date.parse(시각)).돌림, 기대, 시각);
  }
  const 화요일 = 돌.때인가(예약, [], Date.parse('2026-12-15T02:35:00+09:00'));
  assert.equal(화요일.돌림, false);
  assert.equal(화요일.까닭, '매주 월 · 목요일 회차');
});

test('오리진 AI 맞춤 컴퓨터 연구는 Codex 앱에서만 돌며 날짜별 비공개 노트로 상태를 본다', () => {
  const 연구 = 돌.목록읽기().find((x) => x.id === '오리진-AI맞춤컴퓨터');
  assert.equal(연구.돌리는곳.종류, 'Codex 앱 예약');
  assert.equal(연구.주기.글, '매주 화요일과 금요일 10:30 KST');
  assert.match(연구.마지막.최근파일.폴더, /SYNK-보관함\/SHIFT\/AI맞춤컴퓨터\/오리진연구$/);
  const 노트 = new RegExp(연구.마지막.최근파일.꼴);
  assert.ok(노트.test('2026-12-15.md'));
  assert.ok(!노트.test('연구장부.md') && !노트.test('2026-12-15.md.tmp'));
});

const 일 = { id: 't', 이름: '시험', 돌리는곳: { 종류: '수집 예약' }, 주기: { 매일: '08:30' }, 명령: ['x.js'] };
const 때 = (s) => Date.parse(`2026-11-25T${s}:00+09:00`);
const 줄 = (회차, 결과, 시작) => ({ id: 't', 회차, 결과, 시작: new Date(시작).toISOString(), 끝: new Date(시작 + 60e3).toISOString() });

test('때인가: 시각 전 · 첫 회차 · 받은 뒤 · 실패 다시 · 두 번 실패 · 못 부름 · 많이 늦음', () => {
  assert.equal(돌.때인가(일, [], 때('08:00')).돌림, false);
  const 첫 = 돌.때인가(일, [], 때('08:31'));
  assert.equal(첫.돌림, true);
  assert.equal(첫.회차.열쇠, '2026-11-25 08:30');
  assert.equal(돌.때인가(일, [줄('2026-11-25 08:30', '받음', 때('08:31'))], 때('09:30')).돌림, false);
  const 실패 = [줄('2026-11-25 08:30', '실패', 때('08:31'))];
  assert.equal(돌.때인가(일, 실패, 때('08:45')).돌림, false, '실패 뒤 30분은 기다린다');
  assert.equal(돌.때인가(일, 실패, 때('09:10')).돌림, true, '30분 뒤 한 번 더');
  assert.equal(돌.때인가(일, [...실패, 줄('2026-11-25 08:30', '실패', 때('09:10'))], 때('10:00')).돌림, false, '두 번 실패면 다음 회차');
  assert.equal(돌.때인가(일, [줄('2026-11-25 08:30', '못 부름', 때('08:31'))], 때('10:00')).돌림, false, '한도 · 로그인은 다음 회차');
  assert.equal(돌.때인가(일, [], 때('21:00')).돌림, false, '12시간 넘게 늦으면 건너뛴다');
  assert.equal(돌.때인가({ ...일, 켜짐: false }, [], 때('08:31')).돌림, false);
  assert.equal(돌.때인가({ ...일, 돌리는곳: { 종류: '그록봇' } }, [], 때('08:31')).돌림, false);
});

test('때인가: 간격일 2는 마지막 받은 회차가 이틀(− 6시간) 지나야 돈다', () => {
  const 이틀 = { ...일, 주기: { 간격일: 2, 시각: '08:30' } };
  const 어제 = Date.parse('2026-11-24T08:31:00+09:00');
  const 그제 = Date.parse('2026-11-23T08:31:00+09:00');
  assert.equal(돌.때인가(이틀, [{ ...줄('2026-11-24 08:30', '받음', 어제) }], 때('08:31')).돌림, false);
  assert.equal(돌.때인가(이틀, [{ ...줄('2026-11-23 08:30', '받음', 그제) }], 때('08:31')).돌림, true);
});

test('알릴까: 두 번째 실패와 로그인 · 설치 막힘만, 한도는 알리지 않는다', () => {
  assert.equal(돌.알릴까({ 결과: '실패' }, 1), false);
  assert.equal(돌.알릴까({ 결과: '실패' }, 2), true);
  assert.equal(돌.알릴까({ 결과: '꼴 아님' }, 2), true);
  assert.equal(돌.알릴까({ 결과: '못 부름', 요약: { 막힘: '한도' } }, 1), false);
  assert.equal(돌.알릴까({ 결과: '못 부름', 요약: { 막힘: '로그인' } }, 1), true);
  assert.match(돌.알림문({ 이름: '공모전 찾기 · Sol' }, { 회차: '2026-11-25 14:30', 결과: '못 부름', 요약: { 막힘: '로그인', 까닭: 'login required' } }), /공모전 찾기 · Sol 2026-11-25 14:30 회차: 못 부름\(로그인\)/);
});

test('공모찾기: 답에서 JSON을 꺼내 그록 보고서 꼴로 바꾸고, 제목이나 주소가 없는 줄은 버린다', () => {
  const 답 = '찾았어요.\n```json\n' + JSON.stringify({
    reports: ['콘테스트코리아 영상 분야'],
    unavailable: ['어느 게시판 — 403'],
    items: [
      { title: '  제1회 시험 AI 영상 공모전 ', organizer: '시험재단', video: true, discoveryUrl: 'https://www.contestkorea.com/x?id=1', officialUrl: 'https://example.org/notice/1',
        ai: { status: 'allowed', url: 'https://example.org/notice/1', quote: '생성형 AI 활용 가능' },
        deadline: { date: '2026-12-10', kst: '2026-12-10T18:00+09:00', url: 'https://example.org/notice/1', quote: '12월 10일 18시까지' },
        deliverables: { items: ['영상 파일', '기획서'], url: 'https://example.org/notice/1', quote: '영상과 기획서 제출' }, rights: '' },
      { title: '', officialUrl: 'https://example.org/2' },
      { title: '주소 없는 공고' },
      { title: '시각이 날짜와 다른 공고', officialUrl: 'https://example.org/3', ai: { status: 'maybe' }, deadline: { date: '2026-12-01', kst: '2026-12-02T10:00+09:00' } },
    ],
  }) + '\n```';
  const j = 찾기.JSON꺼내기(답);
  const r = 찾기.보고서로(j, 'opus', Date.parse('2026-11-25T08:41:00+09:00'));
  assert.equal(r.보고서.schema, 'synk-grok-contests-v1');
  assert.equal(r.보고서.reportId, '2026-11-25_0841-opus');
  assert.equal(r.보고서.finder, 'opus');
  assert.deepEqual(r.보고서.reports, ['콘테스트코리아 영상 분야']);
  assert.equal(r.버림, 2);
  assert.equal(r.못연곳.length, 1);
  assert.equal(r.보고서.items[0].title, '제1회 시험 AI 영상 공모전');
  assert.equal(r.보고서.items[0].deadline.kst, '2026-12-10T18:00+09:00');
  assert.equal(r.보고서.items[1].ai.status, 'unconfirmed', '모르는 판정은 확인 필요');
  assert.equal(r.보고서.items[1].deadline.kst, '', '날짜와 다른 시각은 버린다');
  assert.equal(r.보고서.items[1].discoveryUrl, 'https://example.org/3', '찾은 주소가 없으면 공식 주소');
  assert.equal(찾기.JSON꺼내기('답 없음'), null);
  assert.equal(찾기.보고서로({ items: 'x' }, 'sol'), null);
  assert.equal(그록.회차시각(r.보고서), Date.parse('2026-11-25T08:41+09:00'), '회차 시각이 AI 꼬리를 달아도 읽힌다');
});

test('공모찾기: 요청문에 오늘 날짜와 이미 아는 공고를 붙인다', () => {
  const p = 찾기.프롬프트(['시험 공모전 하나', '시험 공모전 둘'], Date.parse('2026-11-25T08:30:00+09:00'));
  assert.match(p, /# SYNK 공모전 찾기/);
  assert.match(p, /오늘은 한국 시각 2026-11-25 08:30이다/);
  assert.match(p, /## 이미 아는 공고\n\n- 시험 공모전 하나\n- 시험 공모전 둘/);
  assert.match(찾기.프롬프트([], 0), /- \(없음\)/);
  assert.throws(() => 찾기.인자(['claude']));
  assert.equal(찾기.인자(['gemini', '--시간분', '10']).시간분, 10);
});

test('합치기: 같은 공고를 여러 AI가 찾으면 찾은 곳을 모으고, finder가 없는 옛 보고서는 그록이다', () => {
  const 행 = (t, url) => ({ title: t, organizer: '시험재단', edition: '', noticeId: '', video: true, discoveryUrl: url, officialUrl: url,
    ai: { status: 'allowed' }, deadline: { date: '2026-12-10', kst: '' }, deliverables: { items: [] } });
  const 보고 = [
    { schema: 'synk-grok-contests-v1', reportId: '2026-11-24_0830', reports: ['x'], importedAt: '2026-11-24T00:00:00Z', items: [행('제1회 시험 영상 공모전', 'https://example.org/a')] },
    { schema: 'synk-grok-contests-v1', reportId: '2026-11-25_0841-opus', finder: 'opus', reports: ['x'], importedAt: '2026-11-25T00:00:00Z', items: [행('제1회 시험 영상 공모전', 'https://example.org/a'), 행('다른 시험 공모', 'https://example.org/b')] },
    { schema: 'synk-grok-contests-v1', reportId: '2026-11-25_2005-gemini', finder: 'gemini', reports: ['x'], importedAt: '2026-11-25T12:00:00Z', items: [행('다른 시험 공모', 'https://example.org/b')] },
  ];
  const 합 = 그록.합치기({ items: [] }, 보고);
  const a = 합.items.find((o) => o.title === '제1회 시험 영상 공모전');
  const b = 합.items.find((o) => o.title === '다른 시험 공모');
  assert.deepEqual(a.grok_contest.foundBy, ['grok', 'opus']);
  assert.deepEqual(b.grok_contest.foundBy, ['opus', 'gemini']);
  assert.equal(그록.찾은곳('Opus'), '', '소문자 영문만');
  assert.equal(그록.찾은곳('mail'), 'mail');
});

test('관문 한 장의 수집 표는 목록에서 만든 것과 같다(손으로 고치면 걸린다)', () => {
  const 문서 = fs.readFileSync(path.join(뿌리, 'docs', '_ops', '관문_자동화.md'), 'utf8').replace(/\r\n/g, '\n');
  const i = 문서.indexOf(상태.표시작), j = 문서.indexOf(상태.표끝);
  assert.ok(i >= 0 && j > i, '관문 문서에 수집목록 표 자리가 있다');
  assert.equal(문서.slice(i + 상태.표시작.length, j).trim(), 상태.관문표(돌.목록읽기()).trim(), '`node tools/수집/상태.js --표 --쓰기`로 다시 만든다');
});

test('공모찾기: 한도 · 로그인 · 설치는 회차를 닫고(3), 시간 넘김 · 빈 답 같은 실패는 한 번 더 돈다(2)', () => {
  for (const m of ['한도', '로그인', '설치']) assert.equal(찾기.막힘코드(m), 3, m);
  assert.equal(찾기.막힘코드('실패'), 2);
  // 11-27 agy가 로그인이 풀렸을 때 낸 말. 옛 꼴은 「실패」로 적어 텔레그램을 보내지 않았다.
  assert.match('"status":"ERROR","error":"authentication failed or timed out"', 찾기.로그인말);
  // 11-30 Gemini가 ReadFile을 불러 빈 답으로 끝났다. 요청문 앞에 웹 도구만 쓰라는 줄을 붙인다.
  assert.match(찾기.제미나이머리, /ReadFile/);
});

test('목록: 명령에 --시간분을 준 수집은 돌리기 한도(시간분 + 5분)가 그보다 길다', () => {
  for (const 일 of 돌.목록읽기()) {
    const i = (일.명령 || []).indexOf('--시간분');
    if (i < 0) continue;
    assert.ok(Number(일.시간분) >= Number(일.명령[i + 1]), `${일.id}: 시간분 ${일.시간분} < --시간분 ${일.명령[i + 1]}`);
  }
});

test('상태: 꺼진 수집은 주기 앞에 「꺼짐」이 붙고 다음 차례가 없다', () => {
  const 꺼진 = { ...일, id: '꺼진', 이름: '꺼진 시험', 누가: 'x', 결과: 'x', 읽는곳: 'x', 켜짐: false, 마지막: { 수집기록: '꺼진' } };
  const [줄하나] = 상태.상태([꺼진], [], 때('09:00'));
  assert.equal(줄하나.언제, '꺼짐(옛 주기 매일 08:30)');
  assert.equal(줄하나.다음, '');
  assert.equal(줄하나.나쁨, false);
  assert.match(상태.관문표([꺼진]), /\| 꺼짐\(옛 주기 매일 08:30\) \|/);
});

// 12-03 기록 맞추기: 다른 곳이 돌리는 수집(예비 서버 · 팁 · 오리진 원천)도 목록에 싣되, SYNK 수집은 돌리지 않는다.
test('목록: 수집 예약이 아닌 줄은 SYNK 수집이 하루 내내 돌리지 않고, 명령이 없으며, 상태에서 실패로 세지 않는다', () => {
  const 목록 = 돌.목록읽기();
  for (const id of ['예비서버-full', '팁받기', '팁판단', '오리진원천']) assert.ok(목록.some((x) => x.id === id), `목록에 ${id}`);
  for (const 일 of 목록.filter((x) => x.돌리는곳?.종류 !== '수집 예약')) {
    // 명령이 있으면 `돌리기.js --하나 <id>`로 돌 수 있다 — 수집 예약이 아닌 줄은 명령을 두지 않는다
    assert.ok(!일.명령, `${일.id}: 수집 예약이 아닌 줄에 명령이 있다`);
    for (let 분 = 0; 분 < 24 * 60; 분 += 30) {
      assert.equal(돌.때인가(일, [], 때('00:00') + 분 * 60e3).돌림, false, `${일.id} ${분}분`);
    }
  }
  const 줄들 = 상태.상태(목록.filter((x) => ['예비서버-full', '오리진원천'].includes(x.id)), [], 때('09:00'));
  assert.equal(줄들.length, 2);
  for (const r of 줄들) {
    assert.equal(r.나쁨, false, r.id);
    assert.equal(r.다음, '', r.id);
    assert.ok(r.마지막, r.id);
  }
  assert.match(줄들.find((r) => r.id === '예비서버-full').마지막, /run-status.*에서 본다$/);
});

// 12-08 주간 AI 레이더: 주간 주기 {"매주": "일", "시각": "21:00"} — 그 요일에만 돌고, 다음 차례는 이레 안에서 찾는다.
test('때인가: 매주 일요일 21:00은 일요일 시각 뒤에만 돌고 다른 요일은 「매주 … 회차」로 넘긴다', () => {
  const 주간 = { ...일, id: '주간', 주기: { 매주: '일', 시각: '21:00' } };
  const 서 = (s) => Date.parse(`${s}+09:00`);
  assert.equal(돌.요일('2026-12-13'), '일');
  assert.equal(돌.요일('2026-12-14'), '월');
  const 화 = 돌.때인가(주간, [], 서('2026-12-08T21:30:00'));
  assert.deepEqual([화.돌림, 화.까닭], [false, '매주 일요일 회차']);
  assert.equal(돌.때인가(주간, [], 서('2026-12-13T20:59:00')).돌림, false, '일요일 시각 전');
  const 일요 = 돌.때인가(주간, [], 서('2026-12-13T21:01:00'));
  assert.equal(일요.돌림, true);
  assert.equal(일요.회차.열쇠, '2026-12-13 21:00');
  assert.equal(돌.때인가(주간, [{ id: '주간', 회차: '2026-12-13 21:00', 결과: '받음', 시작: '2026-12-13T12:01:00Z' }], 서('2026-12-13T22:00:00')).돌림, false, '받은 회차는 다시 돌지 않는다');
  assert.equal(돌.때인가(주간, [], 서('2026-12-14T08:00:00')).돌림, false, '월요일에는 돌지 않는다');
  // 모든 요일에 회차 꼴은 있다(목록 시험의 오늘회차 검사)
  for (let i = 0; i < 7; i += 1) assert.ok(돌.오늘회차(주간, 서('2026-12-07T12:00:00') + i * 864e5));
  const 둘 = { ...주간, 주기: { 매주: ['일', '수'], 시각: '21:00' } };
  assert.equal(돌.때인가(둘, [], 서('2026-12-09T21:30:00')).돌림, true, '수요일');
  assert.equal(돌.때인가(둘, [], 서('2026-12-10T21:30:00')).까닭, '매주 일 · 수요일 회차');
  assert.equal(돌.오늘회차({ ...주간, 주기: { 매주: '일요일', 시각: '21:00' } }, Date.now()), null, '모르는 요일');
  assert.equal(돌.오늘회차({ ...주간, 주기: { 매주: [], 시각: '21:00' } }, Date.now()), null);
  assert.equal(돌.오늘회차({ ...주간, 주기: { 매주: '일', 시각: '9:00' } }, Date.now()), null);
});

test('상태: 매주 일요일 21:00의 다음 차례는 이번 주 일요일, 받은 뒤에는 다음 주 일요일', () => {
  const 주간 = { ...일, id: '주간', 이름: '주간 시험', 누가: 'x', 결과: 'x', 읽는곳: 'x', 주기: { 매주: '일', 시각: '21:00' }, 마지막: { 수집기록: '주간' } };
  const 서 = (s) => Date.parse(`${s}+09:00`);
  assert.equal(상태.다음차례(주간, [], 서('2026-12-08T10:00:00')), '2026-12-13 21:00');
  assert.equal(상태.다음차례(주간, [], 서('2026-12-14T08:00:00')), '2026-12-20 21:00', '월요일 아침이면 다음 일요일');
  const 받음 = [{ id: '주간', 회차: '2026-12-13 21:00', 결과: '받음', 시작: '2026-12-13T12:01:00Z' }];
  assert.equal(상태.다음차례(주간, 받음, 서('2026-12-13T22:00:00')), '2026-12-20 21:00');
  assert.equal(상태.다음차례(주간, [], 서('2026-12-13T21:10:00')), '지금(다음 돌리기 때)');
  const [줄하나] = 상태.상태([주간], [], 서('2026-12-08T10:00:00'));
  assert.equal(줄하나.언제, '매주 일 21:00');
  assert.equal(줄하나.다음, '2026-12-13 21:00');
  assert.equal(상태.상태([{ ...주간, 주기: { 매주: ['일', '수'], 시각: '21:00' } }], [], 서('2026-12-08T10:00:00'))[0].언제, '매주 일 · 수 21:00');
  assert.match(상태.관문표(돌.목록읽기()), /\| 주간 AI 레이더 초안 · 굽기 \| .* \| 매주 일 21:00 \|/);
});

// GA13: 오늘 회차가 한 번 실패하면 다음 차례는 다음 주가 아니라 같은 날 30분 뒤 재시도 시각이다.
test('상태: 일요일 21:00 첫 실패 뒤 21:10에 보면 같은 날 21:31 재시도 시각을 낸다(GA13)', () => {
  const 주간 = { ...일, id: '주간', 이름: '주간 시험', 누가: 'x', 결과: 'x', 읽는곳: 'x', 주기: { 매주: '일', 시각: '21:00' }, 마지막: { 수집기록: '주간' } };
  const 서 = (s) => Date.parse(`${s}+09:00`);
  const 기록줄 = (결과, 시작, 끝) => ({ id: '주간', 회차: '2026-12-13 21:00', 결과, 시작: new Date(서(시작)).toISOString(), 끝: new Date(서(끝)).toISOString() });
  const 첫실패 = [기록줄('실패', '2026-12-13T21:00:20', '2026-12-13T21:01:00')];
  assert.equal(상태.다음차례(주간, 첫실패, 서('2026-12-13T21:10:00')), '2026-12-13 21:31');
  assert.equal(상태.다음차례(주간, [기록줄('꼴 아님', '2026-12-13T21:00:20', '2026-12-13T21:01:00')], 서('2026-12-13T21:10:00')), '2026-12-13 21:31', '꼴 아님도 같다');
  assert.equal(상태.다음차례(주간, 첫실패, 서('2026-12-13T21:40:00')), '지금(다음 돌리기 때)', '재시도 시각이 지났으면 지금');
  assert.equal(상태.다음차례(주간, [...첫실패, 기록줄('실패', '2026-12-13T21:31:00', '2026-12-13T21:32:00')], 서('2026-12-13T21:45:00')), '2026-12-20 21:00', '두 번 실패면 다음 주');
  assert.equal(상태.다음차례(주간, [기록줄('못 부름', '2026-12-13T21:00:20', '2026-12-13T21:01:00')], 서('2026-12-13T21:10:00')), '2026-12-20 21:00', '못 부름은 다음 주');
  // 12시간 늦음 한도를 넘는 재시도는 내지 않는다(다음 주)
  const 늦은 = [{ ...기록줄('실패', '2026-12-14T08:40:00', '2026-12-14T08:45:00') }];
  assert.equal(상태.다음차례(주간, 늦은, 서('2026-12-14T08:50:00')), '2026-12-20 21:00');
  const [줄하나] = 상태.상태([주간], 첫실패, 서('2026-12-13T21:10:00'));
  assert.equal(줄하나.다음, '2026-12-13 21:31');
});

// GA6(r2): 12시간 한도가 지나 이미 과거가 된 재시도 시각은 내지 않고 다음 회차로 넘긴다.
test('상태: 매일 03:30 회차가 03:31에 실패한 뒤 18:00에 보면 지난 04:01이 아니라 다음 날 03:30(GA6)', () => {
  const 매일 = { ...일, id: '매일', 이름: '매일 시험', 누가: 'x', 결과: 'x', 읽는곳: 'x', 주기: { 매일: '03:30' }, 마지막: { 수집기록: '매일' } };
  const 서 = (s) => Date.parse(`${s}+09:00`);
  const 실패 = [{ id: '매일', 회차: '2026-12-08 03:30', 결과: '실패', 시작: new Date(서('2026-12-08T03:30:20')).toISOString(), 끝: new Date(서('2026-12-08T03:31:00')).toISOString() }];
  assert.equal(상태.다음차례(매일, 실패, 서('2026-12-08T03:40:00')), '2026-12-08 04:01', '한도 안에서는 재시도 시각');
  assert.equal(상태.다음차례(매일, 실패, 서('2026-12-08T18:00:00')), '2026-12-09 03:30');
  assert.equal(상태.상태([매일], 실패, 서('2026-12-08T18:00:00'))[0].다음, '2026-12-09 03:30');
});
