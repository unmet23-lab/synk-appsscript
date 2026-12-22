import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { 길들, makePlayLink, parsePlaySource, 집계, 기준선, 배분메모짓기, 아침점검용, 문의동기화 } from '../tools/마케팅성적표/성적표.mjs';
import { websiteInquiryRegistration } from '../docs/마케팅/온라인마케팅지도/engagement/company/website-inquiry-registration.mjs';
import 아침점검 from '../tools/아침점검.js';
import 작업실 from '../tools/작업실예약.js';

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
  return 실행CLI(보관폴더, 인자);
}

function 실행CLI(보관폴더, 인자, 사전실행) {
  const 출력 = path.join(보관폴더, 'cli.txt');
  const fd = fs.openSync(출력, 'w');
  try {
    const 옵션 = 사전실행 ? ['--import', 'data:text/javascript,' + encodeURIComponent(사전실행)] : [];
    const 결과 = spawnSync(process.execPath, [...옵션, path.resolve(import.meta.dirname, '../tools/마케팅성적표/성적표.mjs'),
      ...인자, '--보관폴더', 보관폴더, '--json'], {
      stdio: ['ignore', fd, 'inherit'], env: { ...process.env, LOCALAPPDATA: 보관폴더, SYNK_MARKETING_INQUIRIES: '' },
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

test('월요일만 아홉 줄을 모두 표시하고 메모는 두 주에 한 번만 저장한다', async t => {
  const 옵션 = 자리(t);
  const 점검 = (지금, 쓰기 = true) => 아침점검용({ ...옵션, 지금, 쓰기 });
  assert.deepEqual(await 점검('2026-12-20T14:59:59Z'), []);
  assert.deepEqual(await 점검('2026-12-21T15:00:00Z'), []);
  const [이벤트] = await 점검('2026-12-20T15:00:00Z', false);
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
  for (const 날 of ['2026-12-21', '2026-12-21', '2026-12-28', '2027-01-04']) await 점검(날);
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

test('첫연락의 실제 발송만 링크나 id로 더하고 원장과 카드의 같은 단계는 한 번만 센다', t => {
  const { 보관폴더 } = 자리(t);
  const cards = {
    원장중복: { id: 'SHIFT-A3', stage: 'initial', state: 'sent', sentAt: 기준일 },
    다음: { id: 'SHIFT-A3', stage: 'followup2', state: 'sent', closedAt: 기준일 },
    카드중복: { id: 'SHIFT-A3', stage: 'followup2', sentAt: 기준일 },
    링크: { id: 'SHIFT-A4', stage: 'initial', link: 'https://synk.im/ai/?from=dm-ig-a4', sentAt: '2026-12-13T15:00:00Z' },
    이전: { id: 'SHIFT-A5', stage: 'initial', sentAt: '2026-12-13T14:59:59Z', closedAt: 기준일 },
    날짜없음: { id: 'SHIFT-A6', stage: 'initial', state: 'sent' },
  };
  for (const state of ['open', 'rejected', 'cancelled', 'revise']) {
    cards[state] = { state, id: 'SHIFT-A7', stage: 'initial', closedAt: 기준일, link: 'https://synk.im/?from=bid-a7' };
  }
  fs.writeFileSync(path.join(보관폴더, '첫연락.json'), JSON.stringify({ builtOn: 기준일, cards }));
  const 읽기 = () => 성적표CLI(보관폴더, '요약', '--기준일', 기준일);
  const { 길별, 날짜미상 } = 읽기();
  assert.equal(길별['out-shift'].보냄, 3);
  assert.equal(길별['dm-ig'].보냄, 1);
  assert.equal(길별.bid.보냄, null);
  assert.equal(날짜미상, 1);
  fs.unlinkSync(path.join(보관폴더, '원장.json'));
  assert.equal(읽기().길별['out-shift'].보냄, 2);
});

test('동기화는 허용한 필드만 원자 저장하고 미리보기와 집계에서 시험, 종료, 권리 요청을 뺀다', async t => {
  const { 보관폴더, 문의파일 } = 자리(t);
  const 출력 = path.join(보관폴더, 'synk', 'marketing-scoreboard', '문의요약.json');
  const items = [
    { type: '출시 소식 문의', source: 'website', message: '[SYNK 사전예약]\n관심: 솔리오\n들어온 곳: out-shift-a1 · 화면 언어 한국어' },
    { message: '비공개 원문\n들어온 곳: bid-c1', status: 'reviewing' },
    { source: '비공개@example.invalid', registration: { source: '010-0000-0000' }, status: '비공개',
      createdAt: '2026-12-20 12:00 (secret@example.invalid)Z', submittedAt: 기준일 },
    { isTest: true, source: 'bid-a1' }, { classification: { isTest: true }, source: 'bid-a2' },
    { status: 'closed', source: 'bid-a3' }, { classification: { category: 'privacy' }, source: 'bid-a4' },
    { message: '개인정보 삭제 요청\n들어온 곳: bid-a5' },
  ].map((행, i) => ({ id: '원본번호' + i, createdAt: 기준일, status: 'new', name: '비공개 이름',
    email: 'secret@example.invalid', phone: '010-0000-0000', replyDraft: '비공개 답장', ...행 }));
  const ws = { async get(url) { assert.equal(url, '/api/website-inquiries'); return { items }; } };
  const 미리 = await 문의동기화({ ws, 출력 });
  assert.equal(fs.existsSync(출력), false);
  assert.equal(미리.전체, items.length);
  assert.equal(미리.집계수, 3);
  assert.equal(미리.길별.bid, 1);
  assert.equal(미리.길별['out-shift'], 1);
  assert.doesNotMatch(JSON.stringify(미리), /비공개|원본번호|idHash|bid-c1|example/);
  assert.deepEqual(await 문의동기화({ ws, 출력, 실행: true }), 미리);
  const 파일 = fs.readFileSync(출력, 'utf8');
  assert.doesNotMatch(파일, /비공개|원본번호|example|010-0000|솔리오|message|replyDraft|email|phone|name/);
  const 저장 = JSON.parse(파일).items;
  assert.deepEqual(저장[0], { idHash: createHash('sha256').update(items[0].id).digest('hex').slice(0, 16),
    createdAt: 기준일, source: 'website', registrationSource: 'out-shift-a1', play: 'out-shift', status: 'new', isTest: false });
  assert.equal(저장[1].registrationSource, 'bid-c1');
  assert.equal(저장[2].play, null);
  if (process.platform !== 'win32') assert.equal(fs.statSync(출력).mode & 0o777, 0o600);
  assert.deepEqual(fs.readdirSync(path.dirname(출력)), ['문의요약.json']);
  await assert.rejects(문의동기화({ ws: { get: async () => ({}) }, 출력, 실행: true }));
  assert.equal(fs.readFileSync(출력, 'utf8'), 파일);
  assert.equal(기준선(저장, '2026-12-21').문의수, 3);
  const 요약 = (...args) => 성적표CLI(보관폴더, '요약', '--기준일', 기준일, ...args).길별;
  assert.equal(요약().bid.문의, 0);
  fs.unlinkSync(문의파일);
  assert.equal(요약().bid.문의, 1);
  assert.equal(요약()['out-shift'].문의, 1);
  const 지정 = path.join(보관폴더, '지정.json');
  fs.writeFileSync(지정, '[]');
  assert.equal(요약('--문의파일', 지정).bid.문의, 0);
});

test('동기화는 본문, 등록, 문의 순으로 안전한 출처와 길을 각각 찾는다', async t => {
  const { 문의파일: 출력 } = 자리(t);
  const items = [
    { id: 1, message: '들어온 곳: 지인 추천 · 화면 언어 한국어', registration: { source: 'bid-a1' }, source: 'dm-ig-a2' },
    { id: 2, message: '들어온 곳: https://example.org/', registration: { source: '미확인' }, source: 'geo-kr-a3' },
    { id: 3, message: '들어온 곳: friend', registration: { source: 'out-shift-a4' }, source: 'dm-ig-a3' },
    { id: 4, message: '들어온 곳: radar-a5', registration: { source: 'bid-a6' } },
  ].map(행 => ({ ...행, createdAt: 기준일 }));
  const { 길별 } = await 문의동기화({ ws: { get: async () => ({ items }) }, 출력, 실행: true });
  const 저장 = JSON.parse(fs.readFileSync(출력, 'utf8')).items;
  assert.deepEqual(저장.map(행 => [행.registrationSource, 행.play]), [
    ['bid-a1', 'bid'], ['geo-kr-a3', 'geo-kr'], ['friend', 'out-shift'], ['radar-a5', 'radar'],
  ]);
  assert.equal(길별.bid, 1);
  assert.equal(길별['dm-ig'], 0);
  const 재집계 = 집계({ 기준일, 문의들: 저장 });
  assert.equal(재집계.길별['out-shift'].문의, 1);
  assert.equal(재집계.길별['dm-ig'].문의, 0);
  assert.doesNotMatch(JSON.stringify(저장), /지인 추천|example\.org|미확인/);
});

for (const [경우, 인자] of [['옵션 생략', []], ['signal 미지정', [{ method: 'GET', signal: undefined }]]]) {
  test('작업실 연결 시 ' + 경우 + '에도 동기화 중단 신호를 전달한다', async t => {
    const { 문의파일: 출력 } = 자리(t);
    const { signal } = new AbortController();
    const 요청 = t.mock.method(globalThis, 'fetch', async () => Response.json({}));
    t.mock.method(작업실, 'connect', async ({ fetchImpl }) => {
      await fetchImpl(주소, ...인자);
      return { get: async () => ({ items: [] }) };
    });
    await 문의동기화({ 출력, signal });
    const [url, options] = 요청.mock.calls[0].arguments;
    assert.equal(url, 주소);
    assert.equal(options.signal, signal);
    assert.equal(options.method, 인자[0]?.method);
  });
}

test('동기화 CLI는 작업실 세션으로 읽고 실행할 때만 기본 캐시를 교체한다', t => {
  const { 보관폴더 } = 자리(t);
  const 파일 = path.join(보관폴더, 'synk', 'marketing-scoreboard', '문의요약.json');
  const cli = (길, ...옵션) => 실행CLI(보관폴더, ['동기화', ...옵션], `
    process.env.SYNK_WORKSPACE_SESSION = 'fixture';
    globalThis.fetch = async (url, options) => {
      if ((options.method ?? 'GET') !== 'GET') throw Error('읽기만 허용');
      const route = new URL(url).pathname;
      if (route === '/api/me') return Response.json({ csrfToken: 'fixture' });
      if (route !== '/api/website-inquiries') throw Error('예상 밖의 경로');
      return Response.json({ items: [{ id: 'fixture', createdAt: '2026-12-20', source: '${길}-a1' }] });
    };
  `);
  assert.equal(cli('bid', '--미리보기').길별.bid, 1);
  assert.equal(fs.existsSync(파일), false);
  cli('bid', '--실행');
  const 읽기 = () => JSON.parse(fs.readFileSync(파일, 'utf8')).items[0].play;
  assert.equal(읽기(), 'bid');
  assert.equal(cli('dm-ig').길별['dm-ig'], 1);
  assert.equal(읽기(), 'bid');
  cli('dm-ig', '--실행');
  assert.equal(읽기(), 'dm-ig');
});

test('저장소 안으로 향하는 출력은 작업실 연결 전에 거절하고 CLI에서 2로 끝난다', async t => {
  const { 보관폴더 } = 자리(t);
  const 저장소 = path.resolve(import.meta.dirname, '..');
  const 경유 = path.join(보관폴더, '경유');
  fs.symlinkSync(저장소, 경유, 'junction');
  let 요청 = 0;
  const ws = { async get() { 요청++; return { items: [] }; } };
  await assert.rejects(문의동기화({ ws, 출력: path.join(경유, '없는폴더', '문의요약.json') }), { code: 'SCOREBOARD_IN_REPO' });
  assert.equal(요청, 0);
  for (const 옵션 of ['--미리보기', '--실행']) {
    const 결과 = spawnSync(process.execPath, [path.join(저장소, 'tools/마케팅성적표/성적표.mjs'),
      '동기화', 옵션, '--출력', path.join(저장소, '문의요약.json')], { stdio: 'ignore' });
    assert.equal(결과.status, 2);
  }
});

function 캐시격리(t, 폴더) {
  for (const [키, 값] of Object.entries({ LOCALAPPDATA: 폴더, SYNK_MARKETING_INQUIRIES: '' })) {
    const 원래 = process.env[키];
    process.env[키] = 값;
    t.after(() => { if (원래 === undefined) delete process.env[키]; else process.env[키] = 원래; });
  }
}

test('월요일 쓰기 직전에만 한 번 갱신하고 실패하면 캐시 또는 안 잼으로 이어간다', async t => {
  const { 보관폴더, 상태파일, 문의파일 } = 자리(t);
  캐시격리(t, 보관폴더);
  const 옵션 = { 보관폴더, 상태파일, 지금: '2026-12-21', 쓰기: true };
  let 호출 = 0;
  const ws = { get: async () => ({ items: [{ id: '1', source: 'bid-a1', createdAt: 기준일 }] }) };
  const 문의동기화함수 = 인자 => { 호출++; return 문의동기화({ ...인자, ws }); };
  const 점검 = 추가 => 아침점검용({ ...옵션, 문의동기화함수, ...추가 });
  await 점검({ 지금: '2026-12-22' });
  await 점검({ 쓰기: false });
  await 점검({ 문의파일 });
  assert.equal(호출, 0);
  fs.unlinkSync(문의파일);
  const 실패 = { 문의동기화함수: async () => { throw new Error('비공개'); } };
  assert.match((await 점검(실패))[0].detail, /bid +안 잼 \/ 안 잼 \/ 안 잼 \/ 안 잼/);
  assert.match((await 점검())[0].detail, /bid +안 잼 \/ 안 잼 \/ 안 잼 \/ 1/);
  assert.equal(호출, 1);
  const [기존] = await 점검(실패);
  assert.match(기존.detail, /bid +안 잼 \/ 안 잼 \/ 안 잼 \/ 1/);
  assert.doesNotMatch(기존.detail, /비공개/);

  t.mock.timers.enable({ apis: ['setTimeout'] });
  let 신호, 완료;
  const 대기 = 점검({ 문의동기화함수: 인자 => {
    신호 = 인자.signal;
    return 문의동기화({ ...인자, ws: { get: () => new Promise(resolve => { 완료 = resolve; }) } });
  } });
  t.mock.timers.tick(14999);
  assert.equal(신호.aborted, false);
  t.mock.timers.tick(1);
  assert.equal(신호.aborted, true);
  assert.deepEqual(await 대기, [기존]);
  완료({ items: [] });
  await Promise.resolve();
  assert.deepEqual(await 점검({ 쓰기: false }), [기존]);
});
