import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import { spawnSync } from 'node:child_process';
import { 길들, makePlayLink, parsePlaySource, 집계, 기준선, 배분메모짓기, 아침점검용 } from '../tools/마케팅성적표/성적표.mjs';
import { websiteInquiryRegistration } from '../docs/마케팅/온라인마케팅지도/engagement/company/website-inquiry-registration.mjs';
import 아침점검 from '../tools/아침점검.js';

const 기준일 = '2026-12-20';
const 주소 = 'https://synk.im/diagnosis/?lang=ko#apply';
function 자리(t) {
  const 보관폴더 = fs.mkdtempSync(path.join(os.tmpdir(), 'play-score-'));
  t.after(() => fs.rmSync(보관폴더, { recursive: true, force: true }));
  const 상태파일 = path.join(보관폴더, '상태.json');
  const 문의파일 = path.join(보관폴더, '문의.json');
  fs.writeFileSync(문의파일, JSON.stringify({ inquiries: [{ source: 'bid-b1', createdAt: '2026-12-13' }] }));
  fs.writeFileSync(path.join(보관폴더, '원장.json'), JSON.stringify({ entries: {
    'SHIFT-A3': { sentStages: { initial: { at: '2026-12-14' }, followup1: { at: '2026-12-19' } }, replyCount: 0 },
  } }));
  return { 보관폴더, 상태파일, 문의파일 };
}

test('아홉 길의 링크를 사전예약 등록과 일반 문의에서 한 번씩 읽는다', () => {
  for (const play of 길들) {
    const 링크 = makePlayLink(주소, { play, card: 'a3', followup: 'f1' });
    assert.equal(링크, 'https://synk.im/diagnosis/?lang=ko&from=' + play + '-a3-f1#apply');
    const source = new URL(링크).searchParams.get('from');
    const message = '[SYNK 사전예약]\n관심: 솔리오\n들어온 곳: ' + source + ' · 화면 언어 한국어';
    const registration = websiteInquiryRegistration({ type: '출시 소식 문의', message });
    assert.equal(registration.source, source);
    for (const 원문 of [링크, source, message, '?from=' + source]) {
      assert.deepEqual(parsePlaySource(원문), { play, card: 'a3', followup: 'f1' });
    }
    const 요약 = 집계({ 기준일, 문의들: [{ registration, message, createdAt: 기준일 }, { url: 링크, createdAt: 기준일, status: '견적 요청' }] });
    assert.equal(요약.길별[play].문의, 2);
    assert.equal(요약.길별[play].유효의뢰, 1);
    assert.equal(요약.길별[play].보낸10건당유효의뢰, null);
    assert.doesNotMatch(JSON.stringify(요약), /a3|솔리오|화면 언어/);
  }
  assert.equal(parsePlaySource('out-list-ab12cd34-f2').followup, 'f2');
  assert.equal(parsePlaySource('radar-20261221').play, 'radar');
});

test('자유 입력, 주문 식별자, 긴 숫자와 출처가 두 개인 링크를 거부한다', () => {
  for (const card of ['비공개', 'private', 'a%40', 'a@', 'order-123', '01234567890', 'b1?x']) {
    assert.throws(() => makePlayLink(주소, { play: 'bid', card }));
    assert.equal(parsePlaySource('bid-' + card), null);
  }
  assert.throws(() => makePlayLink(주소, { play: 'bid', card: 'a1-f1' }));
  for (const 값 of ['bad-a1', 'out-shift-a1-f3', '?from=bid-a1&from=bid-a2', 'dm-ig-a1%40', '들어온 곳: bid-a1\n들어온 곳: radar-a1']) {
    assert.equal(parsePlaySource(값), null);
  }
});

test('보낸 단계와 회신은 각각 한국 시각으로 거른다. 확인 전 기본 0은 쓰지 않는다', () => {
  const { 길별 } = 집계({ 기준일, 원장들: [{ entries: {
    'LIST-ab12cd34': {
      sentStages: { initial: { at: '2026-12-13T14:59:59Z' }, followup1: { at: '2026-12-13T15:00:00Z' } },
      replyLog: [{ date: '2026-12-20T14:59:59Z' }, { date: '2026-12-20T15:00:00Z' }], replyCount: 2,
    },
    'SHIFT-A1': { firstSentAt: 기준일, replyCount: 0 },
  } }, { 길: 'dm-mn', 보냄: 12, 답장: 4, 유효의뢰: 3, 계약: 1, 금액: 20000, 날짜: 기준일 },
  { play: 'bid', firstSentAt: 기준일, lastCheckedAt: 기준일, replyCount: 0 },
  { play: 'radar', sent: 2, date: '2026-12-21' }] });
  assert.equal(길별['out-list'].보냄, 1);
  assert.equal(길별['out-list'].답장, 1);
  assert.equal(길별['out-shift'].답장, null);
  assert.equal(길별.bid.답장, 0);
  assert.equal(길별.radar.보냄, null);
  assert.deepEqual(길별['dm-mn'], { 보냄: 12, 답장: 4, 문의: null, 유효의뢰: 3, 계약: 1, 금액: 20000, 보낸10건당유효의뢰: 2.5 });
});

test('2주 배분은 0건과 안 잼을 가르고 10건 미만은 순위에서 뺀다', () => {
  const 요약 = 집계({ 기준일, 기간일수: 14, 원장들: [
    { play: 'bid', sent: 20, qualified: 4, date: '2026-12-07' }, { play: 'geo-kr', sent: 10, qualified: 1 },
    { play: 'geo-en', sent: 10, qualified: false }, { play: 'dm-ig', sent: 9, qualified: 8 }, { play: 'radar', sent: 10 },
  ].map(x => ({ date: 기준일, ...x })) });
  assert.equal(요약.길별['geo-en'].보낸10건당유효의뢰, 0);
  assert.equal(요약.길별.radar.보낸10건당유효의뢰, null);
  const [, 상위, 하위, 부족] = 배분메모짓기(요약).split('## ');
  assert.match(상위, /bid .*10건당 2/);
  assert.match(하위, /geo-kr.*\n.*geo-en .*10건당 0/);
  assert.match(부족, /dm-ig/);
  assert.match(부족, /radar .*안 잼/);
});

test('기준선은 14일 전까지만 세며 모르는 출처는 노출하지 않는다', () => {
  assert.equal(기준선().문의수, null);
  assert.equal(기준선([]).문의수, 0);
  const 결과 = 기준선([{ source: 'direct', createdAt: '2026-12-13T14:59:59Z' },
    { source: 'bid-c1', createdAt: '2026-12-13T15:00:00Z' }, { source: '비공개', createdAt: '2026-12-12' }]);
  assert.deepEqual(결과.출처별, { direct: 1, 기타: 1 });
});

function 성적표CLI(보관폴더, ...인자) {
  const 출력 = path.join(보관폴더, 'cli.txt');
  const fd = fs.openSync(출력, 'w');
  try {
    const 결과 = spawnSync(process.execPath, [path.resolve(import.meta.dirname, '../tools/마케팅성적표/성적표.mjs'),
      ...인자, '--보관폴더', 보관폴더, '--json'], {
      stdio: ['ignore', fd, 'inherit'], env: { ...process.env, SYNK_MARKETING_INQUIRIES: '' },
    });
    assert.equal(결과.status, 0);
  } finally { fs.closeSync(fd); }
  return JSON.parse(fs.readFileSync(출력, 'utf8'));
}

test('확인된 무응답 열 건은 2주 메모에서 줄일 길이며 문의 파일 유무도 구분한다', t => {
  const { 보관폴더, 문의파일 } = 자리(t);
  const entries = Object.fromEntries(Array.from({ length: 10 }, (_, i) => ['SHIFT-A' + i,
    { firstSentAt: '2026-12-10', lastCheckedAt: 기준일, replyCount: 0 }]));
  fs.writeFileSync(path.join(보관폴더, '원장.json'), JSON.stringify({ entries }));
  const 요약 = () => 성적표CLI(보관폴더, '배분메모', '--기준일', 기준일);
  const { 길별, 메모 } = 요약();
  assert.deepEqual(길별['out-shift'], { 보냄: 10, 답장: 0, 문의: 0, 유효의뢰: 0,
    보낸10건당유효의뢰: 0, 계약: null, 금액: null });
  assert.equal(길별.bid.문의, 1);
  assert.match(메모.split('## 줄일 길')[1].split('## 표본 부족')[0], /out-shift .*10건당 0/);
  fs.writeFileSync(문의파일, '[]');
  assert.equal(요약().길별.bid.문의, 0);
  fs.writeFileSync(문의파일, '{');
  assert.equal(요약().길별.bid.문의, null);
  fs.unlinkSync(문의파일);
  assert.equal(요약().길별.bid.문의, null);
});

test('아직 확인하지 않은 발송이나 미분류 답장은 안 잼으로 남기고 확인된 의뢰 수는 보존한다', () => {
  const { 길별 } = 집계({ 기준일, 원장들: [
    { play: 'bid', firstSentAt: 기준일, replyCount: 0 },
    { play: 'dm-mn', date: 기준일, sent: 10, replied: 1 },
    { play: 'dm-ig', date: 기준일, sent: 10, replied: 0, qualified: 2 },
  ] });
  assert.equal(길별.bid.유효의뢰, null);
  assert.equal(길별['dm-mn'].유효의뢰, null);
  assert.equal(길별['dm-ig'].유효의뢰, 2);
});

test('월요일만 아홉 줄을 모두 표시하고 메모는 두 주에 한 번만 저장한다', t => {
  const 옵션 = 자리(t);
  const 점검 = (지금, 쓰기 = true) => 아침점검용({ ...옵션, 지금, 쓰기 });
  assert.deepEqual(점검('2026-12-20T14:59:59Z'), []);
  assert.deepEqual(점검('2026-12-21T15:00:00Z'), []);
  const [이벤트] = 점검('2026-12-20T15:00:00Z', false);
  assert.equal(이벤트.kind, 'marketing_scoreboard');
  assert.match(이벤트.detail, /out-shift .*안 잼 \/ 2 \/ 안 잼/);
  const 본문 = 아침점검.본문만들기([...Array(9).fill({ title: '일반' }), 이벤트]);
  for (const 길 of 길들) assert.ok(본문.includes(길));
  const 영업 = ['pulse-brief-radar', 'shift-b2b-lead-radar', 'inquiry-approval', 'cs-overdue']
    .map(id => ({ id, title: '영업 알림', detail: '영'.repeat(240) }));
  const 경보 = Array.from({ length: 8 }, (_, i) => ({ title: '점검 ' + i, detail: '경보' + i + '가'.repeat(220) }));
  const 월요일 = 아침점검.본문만들기([이벤트, ...영업, ...경보]);
  assert.ok(월요일.length <= 4096);
  for (const 길 of 길들) assert.ok(월요일.includes(길));
  for (const 항목 of 경보) assert.ok(월요일.includes(항목.detail.slice(0, 60)));
  assert.equal(fs.existsSync(옵션.상태파일), false);
  for (const 날 of ['2026-12-21', '2026-12-21', '2026-12-28', '2027-01-04']) 점검(날);
  assert.deepEqual(fs.readdirSync(옵션.보관폴더).filter(x => x.endsWith('.md')).sort(), ['배분메모-2026-12-20.md', '배분메모-2027-01-03.md']);
});

test('CLI는 미리보기에서 출력 파일을 만들지 않고 기준선과 메모에 원문을 남기지 않는다', t => {
  const { 보관폴더, 문의파일 } = 자리(t);
  const cli = (...인자) => 성적표CLI(보관폴더, ...인자, '--문의파일', 문의파일);
  const 파일 = path.join(보관폴더, '배분.md');
  const args = ['배분메모', '--출력', 파일, '--기준일', 기준일];
  assert.equal(cli(...args).저장, false);
  assert.equal(fs.existsSync(파일), false);
  assert.equal(cli(...args, '--실행').메모, fs.readFileSync(파일, 'utf8'));
  assert.deepEqual(cli('기준선').출처별, { bid: 1 });
  assert.equal(cli('요약', '--일수', '14', '--기준일', 기준일).길별.bid.문의, 1);
});

test('아침 점검이 월요일에만 점검 함수를 부르고 오류가 나도 다른 점검을 마친다', async t => {
  const 입력 = 자리(t);
  const 점검방 = 입력.보관폴더;
  const 빈경로 = path.join(점검방, '없음');
  const 받은 = [];
  const 돌리기 = 옵션 => 아침점검.실행({
    now: '2026-12-20T23:00:00Z', dryRun: true, 점검방, uptimeSeconds: 7200,
    backupHealthFile: 빈경로, opsStatusFile: 빈경로, gitLockLogFile: 빈경로,
    readSnsRemote: async () => ({ connections: [], inbox: [], jobs: {} }),
    staleWorktreesCheck: () => [], fieldCardsCheck: () => ({ 오류: [], 스택충돌: [], 만료: [] }),
    docHealthCheck: () => [], 실행: () => ({ code: 0, stdout: '[]' }),
    scoreboardCheck: 인자 => { 받은.push(인자); return 아침점검용({ ...입력, ...인자 }); },
    ...옵션,
  });
  const 월요일 = await 돌리기();
  assert.ok(월요일.shownIds.includes('marketing-play-scoreboard'));
  assert.match(월요일.text, /radar .*안 잼/);
  await 돌리기({ now: '2026-12-21T15:00:00Z' });
  await 돌리기({ skipScoreboardCheck: true });
  assert.deepEqual(받은, [{ 지금: Date.parse('2026-12-20T23:00:00Z'), 쓰기: false }]);
  const 실패 = await 돌리기({ scoreboardCheck() { throw new Error('비공개'); } });
  assert.ok(실패.attentionIds.includes('marketing-play-scoreboard-failed'));
  assert.doesNotMatch(실패.text, /비공개/);
});

test('날짜가 없거나 잘못된 행은 매주 신규 실적에 넣지 않고 행당 한 번만 센다', () => {
  for (const 끝날 of [기준일, '2026-12-27']) {
    const 요약 = 집계({ 기준일: 끝날, 원장들: [
      { play: 'bid', sent: 10, qualified: 3, won: 2, revenue: 2000, date: null },
      { play: 'bid', date: '2026-02-30', sent: 1 },
    ], 문의들: [{ source: 'bid-a1', status: '계약' }] });
    assert.equal(요약.날짜미상, 3);
    const { 문의, ...나머지 } = 요약.길별.bid;
    assert.equal(문의, 0);
    assert.ok(Object.values(나머지).every(x => x === null));
  }
});

test('영업 원장의 발송 단계와 마지막 발송, 최신 유효 회신으로 의뢰와 계약 금액을 한 주에만 센다', () => {
  const 원장들 = { entries: {
    'SHIFT-A1': { sentStages: { initial: { at: '2026-12-05' } }, status: '계약', revenue: 100 },
    'SHIFT-A2': { lastSentAt: '2026-12-09', status: '계약', revenue: 200 },
    'SHIFT-A3': { sentStages: { initial: { at: '2026-12-03' } }, lastSentAt: '2026-12-09',
      replyLog: [{ date: '2026-12-13T15:00:00Z' }, { at: '2026-12-09' }, { date: '잘못된 날짜' }],
      status: '계약', revenue: 300 },
  } };
  for (const [끝날, 금액] of [['2026-12-06', 100], ['2026-12-13', 200], [기준일, 300], ['2026-12-27', null]]) {
    const 줄 = 집계({ 기준일: 끝날, 원장들 }).길별['out-shift'];
    assert.equal(줄.금액, 금액, 끝날);
    assert.equal(줄.계약, 금액 ? 1 : null);
    assert.equal(줄.유효의뢰, 줄.계약);
  }
});
