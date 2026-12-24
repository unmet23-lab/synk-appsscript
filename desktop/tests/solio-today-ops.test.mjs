/* 솔리오 「오늘」의 가게 업무 읽기(2026-12-15, docs/SHIFT/솔리오_오늘_한목록_구현설계_20261215.md 3-3절 ③).
   앞의 시험은 지어낸 공방 자료를 실제 가게 업무 엔진(src/solio-ops-host.cjs)에 넣어 카드를 받고, 그 글이 오늘 목록에서 어떻게 서는지 본다.
   엔진의 글이 바뀌어 잔금 표나 납품 파일 표를 알아보지 못하게 되면 여기서 깨진다 */
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fromOps, validateItem, dayWords, buildTodayModel, ledgerMark, safeKey } from '../renderer/solio-today-list.mjs';
import { opsTask, opsDataError, readOps } from '../renderer/solio-today-ops.mjs';

const require = createRequire(import.meta.url);
const { createOps } = require('../src/solio-ops-host.cjs');
const schema = Object.assign({}, ...['pack', 'sales', 'shop', 'work'].map(n => require(`../src/solio-ops-${n}.cjs`).schemas));
const NOW = new Date(2026, 11, 15, 10, 20), AT = NOW.getTime();
const homes = [];
after(() => { for (const d of homes) fs.rmSync(d, { recursive: true, force: true }); });

/* 지어낸 자료를 넣은 업무 폴더로 엔진을 한 번 돌린다. files: 폴더 안 다른 파일 */
async function engine(tables, files = {}, threads = []) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'solio-today-ops-'));
  homes.push(home);
  let dir = '';
  const api = createOps({ userData: home, getAuthState: () => ({ signedIn: true, account: { synk_user_id: 'owner' }, sessionGeneration: 1 }),
    pick: async () => ({ path: home, online: false }), open: async p => { dir = p; return ''; }, now: () => NOW, checkSites: async () => [],
    readApp: async () => ({ plan: { ok: true, canon: { identity: { brandName: '달빛 공방', industry: '도자기 공방' }, essence: { pricing: '접시 1장 18,000원' } } }, estimate: { ok: true, data: { threads } } }) });
  const run = async input => { const r = input ? await api.run(input) : await api.snapshot(); assert.equal(r.ok, true, JSON.stringify(r)); return r.data; };
  await run({ action: 'setup', revision: (await run()).revision });
  const put = (name, content) => { const p = path.join(dir, name); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, content); };
  const cell = v => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  for (const [key, rows] of Object.entries(tables)) put(`${key}.csv`, '﻿' + [schema[key], ...rows].map(row => row.map(cell).join(',')).join('\r\n'));
  for (const [name, content] of Object.entries(files)) put(name, content);
  return { data: await run(), run };
}
const SHOP = {
  문의: [['M1', '김서연', '2026-12-14', '수신', '집들이 선물로 머그 네 개를 보내고 싶은데 포장이 되나요?', '예', 'A01'],
    ['M4', '서다은', '2026-12-13', '수신', '예약을 취소하고 싶어요.', '', 'A07']],
  견적: [['A03', '박지훈', '1', '2026-12-05', '확정', '그릇 세트 6벌과 이름 각인', '600000', 'KRW'],
    ['A05', '정유나', '1', '2026-12-05', '확정', '접시 열 장', '200000', 'KRW'],
    ['A06', '오세린', '1', '2026-12-08', '제안', '화병 두 개', '90000', 'KRW'],
    ['A08', '문가영', '1', '2026-12-05', '확정', '찻잔 세트', '100000', 'KRW'],
    ['A09', '백도현', '1', '2026-12-09', '확정', '접시 다섯 장', '90000', 'KRW'],
    ['A10', '류하준', '1', '2026-12-09', '취소', '머그 두 개', '44000', 'KRW']],
  입금: [['P1', 'A03', '2026-12-06', '입금', '150000', 'KRW', ''], ['P2', 'A05', '2026-12-06', '입금', '200000', 'KRW', ''], ['P3', 'A08', '2026-12-07', '입금', '130000', 'KRW', '']],
  취소자리: [['S1', '2026-12-16', '14:00', '16:00', '취소'], ['S2', '2026-12-17', '10:00', '12:00', '확정']],
  대기자: [['W1', 'S1', '윤하늘', '2026-12-16', '14:00', '16:00', '1', '예', '대기', '']],
  납품: [['A04', '이도윤', '안내문.txt', '안내문_최종.txt', '', '', '확인', '', '', ''], ['A04', '이도윤', '사용법.txt', '사용법.txt', '', '', '확인', '', '', ''],
    ['A11', '하지우', '사진.jpg', '사진.jpg', '', '', '확인', '', '', '']],
  카드거래: [['T101', '2026-12-03', '흙나라', '84000', 'KRW'], ['T102', '2026-12-08', '포장마을', '32000', 'KRW']],
  영수증: [['T101', '2026-12-03', '흙나라', '84000', 'KRW', '']],
  가게정보: [['기준', '영업시간', '10:00~19:00', '2026-12-10'], ['네이버', '영업시간', '10:00~18:00', '2026-12-10']],
  주문: [['O1', '흙나라', '백자토', '10', 'kg', '접수'], ['O2', '흙나라', '유약', '2', '통', '접수']],
};
const FILES = { '납품/A04/안내문_최종.txt': '그릇을 받으시면 먼저 미지근한 물로 헹궈 주세요.', '납품/A04/사용법.txt': '전자레인지에 넣지 마세요.', '납품/A11/사진.jpg': '그림이 아닌 글' };
const THREADS = [{ id: 'T1', status: 'reply', subject: '1월 워크숍 접시 30장 견적', sender: 'mina@example.com', request: '접시 30장을 1월 10일까지 받을 수 있을까요?', replyDraft: '최민아님, 안녕하세요. 달빛 공방입니다.\n1월 10일까지 준비할 수 있습니다.' }];
let once = null;
const shop = () => (once ??= engine(SHOP, FILES, THREADS));
const find = (items, re) => { const it = items.find(i => re.test(i.title)); assert.ok(it, `${re} 줄이 없다: ${items.map(i => i.title).join(' / ')}`); return it; };

/* 가게 업무(주문, 돈, 자주 하는 일)가 올리는 줄: 본체의 solio-daily-brief.cjs가 낸 카드를 그대로 읽는다 */
test('실제 본체: 가게 업무의 줄은 종류마다 하나이고, 누르면 그 주문이나 돈, 할 일이 있는 자리를 연다', () => {
  const { brief } = require('../src/solio-daily-brief.cjs');
  const cards = today => {
    const row = (step, over = {}) => ({ id: step + '1', step, item: '머그컵', date: today, time: '14:00', amount: 30000, paid: null, source: '직접 접수', ...over });
    return brief({ growth: { people: [{ code: '회사 간식', call: { why: '보통 10일마다 주문하셨고, 지난 주문은 2026-12-04입니다.', short: '지난 주문 2026-12-04', draft: '글' } }] },
      ledger: { today, external: [], rows: [row('late', { date: '2026-12-13', paid: 30000 }), row('today'), row('due', { paid: 10000 }), row('change'), row('heard'), row('quiet'), row('unsent')] },
      finance: { shortage: { date: '2026-12-28', balance: -120000 }, overdue: 2 }, routine: { jobs: [{ id: 'j1', title: '재료 발주', next: today, steps: ['가', '나'], checked: [0] }] } });
  };
  const { items, asks } = fromOps({ cards: cards('2026-12-15') }, AT);
  assert.deepEqual(asks, [], '손님께 답할 일도 그 방에서 끝내므로 문의 묶음에 들지 않는다');
  assert.deepEqual(items.map(i => [i.id, i.title, i.bot]), [
    ['ops:day-hand-20261215', '건넬 주문 2건 챙기기', 'guest'], ['ops:day-change-20261215', '머그컵 조건 바꿔 답하기', 'guest'], ['ops:day-reply-20261215', '머그컵 견적에 온 답 보기', 'guest'], ['ops:day-money-20261215', '머그컵 남은 돈 확인하기', 'money'],
    ['ops:day-quiet-20261215', '머그컵 견적 다시 연락하기', 'guest'], ['ops:day-send-20261215', '머그컵 견적 보내기', 'guest'],
    ['ops:day-cash-20261215', '모자라는 돈 미리 확인하기', 'money'], ['ops:day-job-20261215', '재료 발주 끝내기', 'guard'], ['ops:day-people-20261214', '회사 간식 손님께 연락하기', 'guest'],
  ]);
  for (const it of items) {
    assert.deepEqual(validateItem(it), [], it.title);
    const week = it.id.includes('people');
    assert.deepEqual([it.band, it.meta, it.detail.lead], [week ? 'week' : 'now', '', it.line], it.title);
    assert.equal(it.detail.acts[1].label, week ? '이번 주는 넘기기' : '오늘은 넘기기', it.title);
    assert.deepEqual(it.detail.acts.map(a => `${a.id}:${a.kind}${a.go ? ':go' : ''}`), ['panel:open:go', 'skip:skip'], it.title);
    for (const text of [it.title, it.line, ...it.detail.table.flat()]) assert.doesNotMatch(text, /\d{4}-\d{2}|\d{2}:\d{2}/, `날짜나 시각이 읽는 말이 아니다: ${text}`);
  }
  assert.deepEqual(items[0].detail.table, [['머그컵', '12월 13일 오후 2시, 다 받음'], ['머그컵', '오후 2시, 받은 돈을 아직 적지 않음']]);
  assert.equal(items[6].line, '12월 28일에 120,000원이 모자랄 수 있습니다.');
  assert.equal(items[8].line, '보통 10일마다 주문하셨고, 지난 주문은 12월 4일입니다.');
  assert.deepEqual(items.map(i => [i.detail.acts[0].label, i.detail.acts[0].run.ops.open.tab, i.detail.acts[0].run.ops.open.id]),
    [['주문 보기', 'orders', 'late1'], ['주문 보기', 'orders', 'change1'], ['주문 보기', 'orders', 'heard1'], ['주문 보기', 'orders', 'due1'], ['주문 보기', 'orders', 'quiet1'], ['주문 보기', 'orders', 'unsent1'], ['돈 보기', 'money', 'cash'], ['할 일 보기', 'routine', 'j1'], ['손님 보기', 'data', 'people']]);
  // 오늘 넘긴 줄은 오늘 다시 서지 않고, 내일도 남아 있으면 다시 선다
  const list = (date, ledger = null, ui = null) => buildTodayModel({ ops: { state: 'ready', data: { cards: cards(date) } }, ledger, ui, now: AT });
  const first = list('2026-12-15'), skip = first.resolve('act:ops:day-hand-20261215:skip') || (() => { throw new Error('넘기기가 없다'); })();
  const ledger = ledgerMark(null, skip.owner, skip.fp, 'skip', AT), ids = m => m.scene.bands.now.rows.map(r => r.id);
  assert.equal(first.scene.sel, 'ops:day-hand-20261215', '오늘 건넬 것이 가장 먼저다');
  assert.equal(ids(list('2026-12-15', ledger)).includes('ops:day-hand-20261215'), false);
  assert.equal(ids(list('2026-12-16', ledger))[0], 'ops:day-hand-20261216');
  // 주문의 줄은 넘긴 날에도 새 주문이 더해지면 다시 선다. 처리해서 줄어든 것만으로는 다시 서지 않는다
  const only = keep => buildTodayModel({ ops: { state: 'ready', data: { cards: cards('2026-12-15').map(c => (c.ids ? { ...c, ids: keep(c.ids) } : c)) } }, ledger, now: AT }), stands = m => ids(m).includes('ops:day-hand-20261215');
  assert.deepEqual([x => x, x => x.slice(1), x => [...x, 'fresh1'], x => ['fresh1', ...x.slice(1)]].map(keep => stands(only(keep))), [false, false, true, true]);
  // 손님께 연락하는 줄은 이번 주 묶음에 서고, 넘기면 그 주에는 다시 서지 않다가 다음 주에 선다
  const weekIds = m => m.scene.bands.week.rows.map(r => r.id), wide = list('2026-12-15', null, { week: true, sel: 'ops:day-people-20261214' });
  assert.deepEqual([first.scene.bands.week.n, weekIds(wide)], [1, ['ops:day-people-20261214']]);
  const later = wide.resolve('act:ops:day-people-20261214:skip'), passed = ledgerMark(null, later.owner, later.fp, 'skip', AT);
  assert.deepEqual(['2026-12-15', '2026-12-19', '2026-12-21'].map(d => weekIds(list(d, passed, { week: true }))), [[], [], ['ops:day-people-20261221']]);
});

test('실제 엔진: 오늘 넘긴 주문 줄은 새 주문이 더해지면 그날 다시 서고, 처리해서 줄어들기만 하면 다시 서지 않는다', async t => {
  const s = require('./fixtures/solio-work-shop.cjs').shop('today-skip'), row = 'ops:day-send-20261222';
  t.after(() => s.done());
  const make = async date => { const old = new Set((await s.studio('open')).model.orders.map(o => o.id)); return (await s.studio('issue', { item: '딸기 케이크 1호', price: 42000, count: 1, date, time: '15:00', terms: '', image: '', rush: false, rate: 0, leadMinutes: null, source: '대화 입력', approved: true, checkedDifference: '' })).model.orders.find(o => !old.has(o.id)); };
  const at = +s.clock.at, list = async (ledger, ui = null) => buildTodayModel({ ops: { state: 'ready', data: (await s.api.snapshot()).data }, ledger, ui, now: at }), stands = async ledger => (await list(ledger)).scene.bands.now.rows.some(r => r.id === row);
  const a = await make('2026-12-24'), b = await make('2026-12-26');
  // 넘기기는 주문마다 적힌다. 둘 가운데 하나만 넘기면 줄은 그대로 선다
  let ledger = null;
  const seen = [];
  for (const o of [a, b]) {
    const key = `${row}:${safeKey(o.id)}`, skip = (await list(ledger, { sel: row, ask: key })).resolve(`act:${key}:skip`);
    ledger = ledgerMark(ledger, skip.owner, skip.fp, 'today', at);
    seen.push(await stands(ledger));
  }
  await s.daily('ledger', { id: a.id, version: a.version, approved: true, op: 'sent' });
  seen.push(await stands(ledger));
  await make('2026-12-28');
  seen.push(await stands(ledger));
  assert.deepEqual(seen, [true, false, false, true]);
});

test('실제 엔진: 할 일이 아닌 결과는 오늘 목록에 줄로 서지 않고, 줄마다 할 말이 먼저 선다', async () => {
  const { data } = await shop();
  const { items, asks } = fromOps(data, AT);
  const titles = items.map(i => i.title);
  for (const t of titles) assert.match(t, /기$/, '오늘의 줄은 모두 할 일의 이름이다');
  const engineTitles = data.cards.map(c => c.title);
  // 엔진은 이 결과들을 카드로 낸다. 오늘은 할 일만 세운다
  // 주문 요약은 아래에서 실제 주문을 넘겨 카드 생성부터 검사한다.
  for (const [why, re] of [['돈을 다 받은 건', /^정유나님 정산 확인$/], ['더 안내할 것이 없는 자리', /^다음 안내를 멈췄습니다$/], ['찾지 못한 반복 질문', /질문을 찾지 못했습니다$|최근 질문이 없습니다$/]]) {
    assert.ok(engineTitles.some(t => re.test(t)), `엔진이 ${why}을 내야 이 시험이 선다: ${engineTitles.join(' / ')}`);
    assert.equal(titles.some(t => re.test(t)), false, why);
  }
  assert.ok(data.cards.some(c => /확정한 견적이 없어/.test(c.detail)), '아직 확정하지 않은 견적의 카드');
  assert.equal(items.some(i => /A06/.test(i.title)), false, '확정 전인 견적은 받을 돈이 아니다');
  for (const it of items) {
    assert.deepEqual(validateItem(it), [], it.title);
    assert.ok(it.line, `둘째 줄이 비었다: ${it.title}`);
    assert.doesNotMatch(it.line, /^(?:건번호|자리번호|납품) |^확정 견적|대조했습니다\.$|변경하지 않습니다\.$|살폈습니다/, it.title);
    for (const text of [it.title, it.line, it.detail.lead, ...it.detail.facts]) assert.doesNotMatch(text, /\d{4}-\d{2}(?!\d)/, `날짜가 읽는 말이 아니다: ${text}`);
  }
  for (const a of asks) { assert.ok(a.draft); assert.doesNotMatch(a.said, /건번호/, '건번호는 이름 옆에 작게 선다'); }
  assert.deepEqual(asks.map(a => [a.who, a.when]), [['김서연님 문의', '건번호 A01'], ['1월 워크숍 접시 30장 견적', '']]);
  assert.match(asks[0].said, /12월 14일에 받은 문의입니다\./);
  assert.equal(asks[1].said, '접시 30장을 1월 10일까지 받을 수 있을까요?');
  assert.match(asks[1].note, /^견적 비서에서 마지막으로 동기화한 메일입니다/);
});

test('실제 엔진: 잔금은 받을 돈을 줄 오른쪽에 보이고, 견적과 받은 돈을 표로 세운다', async () => {
  const { items } = fromOps((await shop()).data, AT);
  const due = find(items, /^박지훈님께 잔금 안내하기$/);
  assert.deepEqual([due.band, due.meta, due.line], ['now', '450,000원', '그릇 세트 6벌과 이름 각인 600,000원']);
  assert.deepEqual(due.detail.table, [['확정한 견적', '600,000원'], ['받은 돈', '150,000원'], ['받을 돈', '450,000원']]);
  assert.equal(due.detail.draft.label, '안내문 초안');
  assert.equal(due.detail.facts.at(-1), '건번호 A03');
  assert.equal(due.detail.facts.some(s => /잔금|입금액/.test(s)), false, '표에 선 값은 아래에 되풀이하지 않는다');
  const over = find(items, /^문가영님 정산 확인하기$/);
  assert.deepEqual([over.band, over.meta, over.line], ['now', '30,000원', '받은 돈이 확정한 견적보다 많습니다.']);
  const none = find(items, /^백도현님 정산 확인하기$/);
  assert.equal(none.line, '이 건의 입금 기록을 확인하지 못했습니다.');
  assert.match(none.detail.lead, /전혀 없을 때만 미입금을 확인하세요\.$/, '누르기 전에 읽을 말이 단추 위에 선다');
  assert.deepEqual(none.detail.acts.filter(a => a.go).map(a => a.label), ['입금이 없었음을 확인']);
  const cancelled = find(items, /^A10 견적 확인하기$/);
  assert.equal(cancelled.band, 'week', '장부를 고치면 되는 것은 이번 주 안이다');
});

test('실제 엔진: 납품은 보낼 파일을 표로 보이고, 최종본을 확인한 뒤에는 파일부터 만든다', async () => {
  const { data, run } = await engine({ 납품: SHOP.납품 }, FILES);
  const { items } = fromOps(data, AT);
  const it = find(items, /^이도윤님 납품 파일 2개 확인하기$/);
  assert.deepEqual(it.detail.table.map(r => r[0]), ['안내문.txt', '사용법.txt']);
  assert.match(it.detail.table[0][1], /^원래 이름 안내문_최종\.txt, \d+바이트$/);
  assert.match(it.detail.table[1][1], /^\d+바이트$/);
  assert.deepEqual([it.detail.preview.label, /^제목 {2}이도윤님께/.test(it.detail.preview.text)], ['문안 미리보기', true]);
  assert.equal(it.detail.facts.some(s => /바이트|문안 미리보기|제목/.test(s)), false);
  assert.deepEqual(it.detail.acts.map(a => `${a.label}${a.go ? '*' : ''}`), ['고객과 최종본 확인*', '가게 업무에서 보기']);
  const broken = find(items, /^A11 납품 확인하기$/);
  assert.deepEqual([broken.band, /^사진\.jpg: /.test(broken.line)], ['now', true]);
  // 최종본을 확인하면 ZIP부터 만들고 메일 글을 복사한다
  const card = data.cards.find(c => /납품 파일/.test(c.title));
  const next = await run({ action: 'choose', id: card.id, choice: 'approve', revision: data.revision });
  const ready = find(fromOps(next, AT).items, /^이도윤님 납품 파일 2개 보내기$/);
  assert.deepEqual(ready.detail.acts.map(a => `${a.label}${a.go ? '*' : ''}`), ['납품 ZIP과 백업 만들기*', '초안 복사', '보냈어요', '가게 업무에서 보기']);
  assert.deepEqual(ready.detail.acts[0].run, { ops: { id: card.id, make: true } });
  assert.equal(ready.detail.preview, null, '초안이 따로 있으면 미리 보기를 또 세우지 않는다');
});

test('실제 엔진: 빈자리, 가게 안내, 증빙, 만들어 둔 자료도 할 일의 말로 선다', async () => {
  const { items } = fromOps((await shop()).data, AT);
  const slot = find(items, /^윤하늘님께 빈자리 안내하기$/);
  assert.deepEqual([slot.band, slot.line], ['now', '12월 16일 오후 2시~4시']);
  assert.deepEqual(slot.detail.table, [['자리', '12월 16일 오후 2시~4시'], ['순서', '1번 윤하늘님']]);
  assert.deepEqual(slot.detail.acts.map(a => a.label), ['초안 복사', '직접 연락했어요', '이번 순서 넘기기', '가게 업무에서 보기'], '연락한 것은 가게 업무가 적어야 다음 사람을 부르지 않는다');
  const hours = find(items, /^네이버 영업시간 고치기$/);
  assert.deepEqual([hours.band, hours.line], ['week', '지금 10:00~18:00, 기준 10:00~19:00']);
  assert.deepEqual(hours.detail.table.slice(0, 2), [['네이버에 보이는 글', '10:00~18:00'], ['확인한 기준', '10:00~19:00']]);
  assert.equal(hours.detail.table[2][0], '고칠 곳');
  assert.deepEqual(hours.detail.acts.map(a => a.label), ['바꿀 글 복사', '확인했어요', '가게 업무에서 보기']);
  const tax = find(items, /^12월 증빙 \d+건 확인하기$/);
  assert.match(tax.line, /^짝을 찾지 못한 것 \d+건/);
  assert.deepEqual(tax.detail.acts.filter(a => a.go).map(a => a.run.ops.make), [true]);
  const order = find(items, /^거래처별 발주서 저장하기$/);
  assert.deepEqual([order.detail.preview.label, /흙나라/.test(order.detail.preview.text)], ['저장할 내용', true]);
  assert.deepEqual(order.detail.facts, []);
});

test('할 일인가: 막힌 카드 가운데 사람이 확인할 것만 남고, 모르는 종류와 글은 남긴다', () => {
  const blocked = (kind, title, detail = '') => ({ id: 'x', kind, title, detail, blocked: true });
  for (const c of [blocked('lead', '문의 확인 결과'), blocked('lead', '재연락 대상에서 제외했습니다'), blocked('balance', '견적 자료를 연결하세요'), blocked('delivery', '납품 목록을 입력하세요'),
    blocked('wait', '다음 안내를 멈췄습니다', '12월 16일 14:00~16:00\n등록한 대기자가 없습니다.'), blocked('tax', '정산 자료를 확인하세요', '12월에 대조할 자료가 없습니다. 정산 월과 자료의 날짜를 확인하세요.'),
    blocked('faq', '집계할 수 있는 최근 질문이 없습니다'), blocked('work', '메뉴별 재료비', '이번에 준비할 자료가 없습니다. 원가 시트를 채우세요.'), { id: 'x', kind: 'shop', title: '가게 안내를 점검했습니다', blocked: false }]) assert.equal(opsTask(c), false, c.title);
  for (const c of [blocked('lead', '최신 원문 확인 B12'), blocked('wait', '다음 안내를 멈췄습니다', '고객 또는 대기 순서가 겹칩니다.'), blocked('tax', '정산 자료를 확인하세요', '한 달에 15,000행까지 내보낼 수 있습니다.'),
    blocked('faq', '자주 묻는 질문 2가지의 답을 확인해 주세요'), blocked('work', '메뉴별 재료비', '원가 표에 누락되거나 중복된 값이 있습니다.'), blocked('review', '새 점검'), { id: 'x', kind: 'shop', title: '가게 안내에서 확인할 내용이 있습니다' }]) assert.equal(opsTask(c), true, c.title);
  assert.equal(opsDataError(blocked('balance', '견적 번호를 확인하세요')), true);
  assert.equal(opsDataError({ ...blocked('lead', '문의 확인 필요'), id: 'sales-lead-1' }), true);
  assert.equal(opsDataError({ ...blocked('lead', '확인 대기 B12'), id: 'inbox-1' }), false, '메일 원문을 확인할 문의는 오늘 할 일이다');
});

test('글 가르기: 알아보지 못한 글은 고치지 않고, 긴 설명은 줄 수를 줄여 가게 업무으로 안내한다', () => {
  const odd = readOps({ id: 'b', kind: 'balance', title: '박서준님 잔금 안내', detail: '잔금 15만 원\n계좌를 확인하세요' }, AT);
  assert.deepEqual([odd.title, odd.line, odd.lead, odd.meta, odd.table, odd.facts], ['박서준님께 잔금 안내하기', '잔금 15만 원', '잔금 15만 원', '', [], ['계좌를 확인하세요']]);
  const long = readOps({ id: 's', kind: 'shop', title: '가게 안내에서 확인할 내용이 있습니다', detail: Array.from({ length: 40 }, (_, i) => `확인할 것 ${i + 1}`).join('\n') }, AT);
  assert.equal(long.facts.length, 12);
  assert.equal(long.facts.at(-1), '그 밖에 28줄은 가게 업무에서 보실 수 있습니다.');
  const pack = readOps({ id: 'p', kind: 'delivery', title: '이도윤 납품 파일 24개', detail: Array.from({ length: 24 }, (_, i) => `사진 ${i + 1}.jpg → 사진 ${i + 1}.jpg (2,411,724바이트, 0a1b2c3d4e)`).join('\n') }, AT);
  assert.deepEqual([pack.table.length, pack.table[0], pack.table.at(-1)], [8, ['사진 1.jpg', '2.3MB'], ['그 밖에', '17개']]);
  const mail = readOps({ id: 'receipt-1', kind: 'tax', title: '결제 메일 확인', detail: '2026-12-08\nAdobe\n24000 KRW\n메일/수신/a.eml' }, AT);
  assert.deepEqual([mail.title, mail.line, mail.table[2]], ['Adobe 결제 확인하기', '12월 8일, 24,000원', ['금액', '24,000원']]);
  // 알아보지 못한 제목은 엔진의 말 그대로 둔다
  for (const [kind, from, to] of [['lead', '한지우님에게 다시 연락하기', '한지우님께 다시 연락하기'], ['lead', '확인 대기 B12', 'B12 문의 확인하기'], ['lead', '최신 원문 확인 B12', 'B12 최신 원문 확인하기'], ['lead', '한지우님 재연락 동의 확인', '한지우님 재연락 동의 확인하기'],
    ['wait', '윤하늘님 응답 대기', '윤하늘님 답 기다리기'], ['wait', '윤하늘님 기한 경과', '윤하늘님 답 기한 지난 것 정하기'], ['wait', '윤하늘님 예약금 확인', '윤하늘님 예약금 확인하기'], ['wait', '대기 명단을 다시 확인하세요', '대기 명단 다시 확인하기'],
    ['tax', '정산 자료를 확인하세요', '정산 자료 확인하기'], ['tax', '결제 메일 확인', '결제 메일 확인하기'], ['faq', '자주 묻는 질문 2가지의 답을 확인해 주세요', '자주 묻는 질문 2가지의 답 확인하기'], ['faq', '반복 질문 3가지 중 2가지 안내가 준비됐습니다', '자주 묻는 질문 2가지 안내하기'],
    ['review', '새 점검 소식', '새 점검 소식']]) assert.equal(readOps({ id: 'x', kind, title: from, detail: '' }, AT).title, to);
  assert.equal(readOps({}, AT).title, '');
});

test('달만 적은 글도 읽는 말로 바꾸고, 파일 이름과 적는 법은 그대로 둔다', () => {
  assert.equal(dayWords('2026-12 증빙 8건 대조', AT), '12월 증빙 8건 대조');
  assert.equal(dayWords('2025-12에 대조할 자료가 없습니다.', AT), '2025년 12월에 대조할 자료가 없습니다.');
  assert.equal(dayWords('세무사전달/2026-12-증빙대조.xlsx', AT), '세무사전달/2026-12-증빙대조.xlsx');
  assert.equal(dayWords('정산 월은 2026-12처럼 적으세요', AT), '정산 월은 2026-12처럼 적으세요');
  // 파일 이름이 든 줄, 쉼표로 이은 날짜, 없는 달과 날은 그대로 둔다. 문장 속 날짜는 그대로 바꾼다(카본 화면 검수 E2)
  for (const keep of ['2026-12-14.pdf → 2026-12-14.pdf (12,000바이트, a1b2c3)', '2026-12-14 견적서.pdf → 2026-12-14 견적서.pdf (12,000바이트, a1b2c3d4)', '2026-12 정산.xlsx',
    '2026-12-14,2026-12-15', '번호 1020-35-89', '2026-00-01 확인']) assert.equal(dayWords(keep, AT), keep);
  assert.equal(dayWords('마감은 2026-12-20. 늦지 않게 보내 주세요', AT), '마감은 12월 20일. 늦지 않게 보내 주세요');
  assert.equal(dayWords('2026-12-14, 2026-12-15에 보냈습니다', AT), '12월 14일, 12월 15일에 보냈습니다');
  // 납품 표의 파일 이름도 엔진이 쓴 그대로다
  const sent = readOps({ id: 'd', kind: 'delivery', title: '이도윤 납품 파일 1개', detail: '2026-12-14.pdf → 2026-12-14.pdf (12,000바이트, a1b2c3)' }, AT);
  assert.equal(sent.table[0][0], '2026-12-14.pdf');
});

test('이미 연락하고 손님의 답을 기다리는 줄은 지금 하실 일이 아니라 이번 주의 맨 위에 선다', () => {
  const band = title => fromOps({ cards: [{ id: 'w1', kind: 'wait', title, detail: '' }] }, AT).items[0]?.band;
  assert.deepEqual(['윤하늘님 응답 대기', '윤하늘님 기한 경과', '윤하늘님 예약금 확인', '응답 대기 명단 확인'].map(band), ['week', 'now', 'now', 'now']);
  const week = buildTodayModel({ ops: { state: 'ready', data: { asOf: '2026-12-15', cards: [{ id: 't1', kind: 'tax', title: '부가세 자료 모으기', detail: '' }, { id: 'w1', kind: 'wait', title: '윤하늘님 응답 대기', detail: '' }] } }, now: AT }).scene;
  assert.deepEqual([week.count, week.bands.week.ids[0]], [0, 'ops:w1']);
});
