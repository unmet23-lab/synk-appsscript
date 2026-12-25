import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { main as issue } from '../tools/책코드.mjs';
import { cutLine, draftFor, isUndone, main, mailOrders, normalizeOrder, parseIssued, plansIn, seatBook } from '../tools/책자동화/주문코드초안.mjs';

const now = Date.parse('2030-01-06T16:00Z');
const today = '2030-01-07';
const orderId = () => 'mock7-' + randomUUID();
const personal = () => ['SYNK', ...Array.from({ length: 2 }, () => randomBytes(2).toString('hex').toUpperCase())].join('-');
function setup(t, rows) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'orders-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const inbox = path.join(tmp, 'inbox.json');
  const ledger = path.join(tmp, 'private/processed.json');
  const archive = path.join(tmp, 'archive');
  fs.writeFileSync(inbox, JSON.stringify(rows));
  const args = ['--입력', inbox, '--원장', ledger, '--보관폴더', archive];
  return { tmp, inbox, ledger, archive, args, execute: [...args, '--실행'] };
}

// 실제 CLI가 찍는 안내문을 사용한다. 서버 연결과 응답만 대체한다.
async function reply(args, accessCode) {
  const output = [];
  await issue(args.slice(1), {
    connect: async () => ({ post: async (_, { weeks }) => ({
      codeId: 'rc_' + randomBytes(12).toString('hex'), accessCode, weeks,
    }) }),
    log: s => output.push(s),
  });
  return output.join('\r\n') + '\r\n';
}

test('기본 미리보기는 주문번호를 가리고 발급, 원장, 보관 폴더 생성이 없다', async t => {
  const id = orderId();
  const { tmp, args } = setup(t, { orders: [{ channel: '크몽', productId: 899460, orderId: id }, { channel: 'whop', productId: 'vibe-coding', orderId: id }] });
  const result = await main(args, { runner: assert.fail, now });
  assert.deepEqual(result.newOrders.map(x => [x.channel, x.lang, x.weeks]), [['kmong', 'ko', 52], ['whop', 'en', 52]]);
  assert.match(result.newOrders[0].command, /책코드.mjs 발급 --판매처 kmong --주문 \[가림\] --주 52 --언어 ko/);
  assert.ok(!JSON.stringify(result).includes(id));
  assert.deepEqual(fs.readdirSync(tmp), ['inbox.json']);
  await assert.rejects(main([...args, '--실행', '--미리보기'], { runner: assert.fail }));
});

test('개인 코드는 공식 안내문에만, 원장에는 판매처와 정규화한 해시 및 처리일만 보관한다', async t => {
  const id = orderId();
  const { execute, ledger, archive } = setup(t, [
    { channel: 'kmong', productId: '899460', orderId: ' ' + id + ' ' }, { channel: 'kmong', productId: '899460', orderId: id.toUpperCase() },
    { channel: 'gumroad', productId: 'ai-manual', orderId: id, weeks: '24' }, { channel: 'taling', productName: '실전 AI', orderId: id, weeks: 12 },
  ]);
  const calls = [], codes = [];
  const result = await main(execute, { now, runner: async args => {
    calls.push(args);
    const code = personal();
    codes.push(code);
    return reply(args, code);
  } });
  assert.deepEqual(calls[0], ['tools/책코드.mjs', '발급', '--판매처', 'kmong', '--주문', id, '--주', '52', '--언어', 'ko']);
  assert.equal(result.issued, 3);
  assert.equal(result.duplicateSkipped, 1);
  const sha = createHash('sha256').update(id.toUpperCase()).digest('hex');
  const text = fs.readFileSync(ledger, 'utf8');
  const state = JSON.parse(text);
  assert.deepEqual(Object.keys(state).sort(), ['gumroad', 'kmong', 'taling'].map(ch => ch + ':' + sha));
  assert.ok(!text.includes(id) && !JSON.stringify(result).includes(id));
  for (const [i, channel] of ['kmong', 'gumroad', 'taling'].entries()) {
    const filename = path.join(archive, today, channel + '-' + sha.slice(0, 8) + '.md');
    const message = fs.readFileSync(filename, 'utf8');
    const official = (await reply(calls[i], codes[i])).split('\r\n').slice(1).join('\n');
    assert.equal(message, channel === 'kmong' ? draftFor(official, { channel, lang: 'ko', weeks: 52, plans: [] }) : official);
    assert.ok(message.includes('#k=' + codes[i]));
    assert.ok(!message.includes(id) && !text.includes(codes[i]) && !JSON.stringify(result).includes(codes[i]));
    if (process.platform !== 'win32') assert.equal(fs.statSync(filename).mode & 0o777, 0o600);
  }
  const second = await main(execute, { now, runner: assert.fail });
  assert.equal(second.duplicateSkipped, 4);
  assert.equal(second.issued, 0);
  assert.deepEqual(second.errors, []);
});

test('크몽 초안은 산 구성에 맞는 문단만 담고, 구성을 모르거나 엇갈리면 보내는 글에 넣지 않고 확인하게 한다', async t => {
  const id = () => orderId();
  const rows = [
    ['STANDARD', '스탠다드 웹북 1년 + 매뉴얼 + 작업폴더 59,000원'], ['DELUXE', '스탠다드 + 1:1 질문 3회'], ['DELUXE', 'DELUXE 99,000원'],
    ['PREMIUM', '디럭스 + 1시간 화면 공유'], ['확인 필요', '199,000원'], ['PREMIUM', 'PREMIUM 199,000원'], ['DELUXE', 'deluxe'], ['PREMIUM', 'PREMIUM: 1:1 질문 3회 + 화면 공유 1시간'],
    ['확인 필요', '웹북 1년 + 매뉴얼 + 작업폴더 / 디럭스'], ['확인 필요', '스탠다드, 질문 3회'], ['확인 필요', '61,655원'], ['확인 필요', 'DELUXE 199,000원'],
  ].map(([want, plan]) => ({ want, row: { channel: 'kmong', productId: '899460', orderId: id(), plan } }));
  const same = id();
  const merged = [{ channel: 'kmong', productId: '899460', orderId: same }, { channel: 'kmong', productId: '899460', orderId: same, plan: 'PREMIUM' }];
  const { execute, archive } = setup(t, [...rows.map(x => x.row), ...merged]);
  const report = await main(execute, { now, runner: args => reply(args, personal()) });
  assert.deepEqual(report.newOrders.map(x => x.plan), [...rows.map(x => x.want), 'PREMIUM']);
  assert.equal(report.issued, rows.length + 1);
  for (const { ref, plan } of report.newOrders) {
    const [send, keep, ...rest] = fs.readFileSync(path.join(archive, today, ref + '.md'), 'utf8').split(cutLine);
    assert.equal(rest.length, 0);
    assert.equal(send.includes('1:1 질문 3회'), ['DELUXE', 'PREMIUM'].includes(plan), plan);
    assert.equal(send.includes('화면 공유 일정'), plan === 'PREMIUM', plan);
    assert.ok(send.includes('1년(52주)') && !/[{}]|undefined/.test(send) && !/SYNK-[A-Z0-9]{4}-/.test(keep));
    const codes = send.match(/SYNK-[A-Z0-9]{4}-[A-Z0-9]{4}/g);
    assert.ok(codes.length === 2 && codes[0] === codes[1]);
    assert.equal(/산 구성을 알 수 없습니다/.test(keep), plan === '확인 필요');
  }
  // 메일 한 통에서 읽은 구성도 같은 잣대로 본다
  assert.deepEqual(plansIn('PREMIUM 199,000원'), ['PREMIUM']);
  assert.deepEqual(plansIn('1,199,000원 159,000원'), []);
  // 요약이 말을 바꿔 써서 위 구성일 수도 있으면 아래 구성으로 정하지 않는다
  for (const text of ['1:1 질문 3회, 1시간 화상 코칭 포함', '옵션: 스탠다드 + 1:1 질의응답 3회', '옵션: 디럭스 + 1시간 화상 코칭', '옵션: Premium (질문 3회 포함)',
    'Deluxe (웹북 1년 + 매뉴얼 + 작업 폴더, 1:1 코칭 3회)', '웹북 1년 + 매뉴얼 + 작업폴더, 질문 3회', 'STANDARD 59,000원 디럭스', '스탠다드', '99,000원 화면 공유',
    '웹북 1년 + 매뉴얼 + 작업폴더에 1:1 QnA 3회가 포함된 구성', 'STANDARD + 1:1 문의 구성', '스탠다드 + 1:1 질문 3회에 60분 줌 미팅', 'DELUXE + 60분 만남',
    '크몽캐시 100,000원을 사용해 99,000원 결제', '추가 옵션을 포함해 총 99,000원', '기존 STANDARD에서 업그레이드 결제']) assert.equal(plansIn(text).length, 3, text);
  const [mail] = mailOrders('## 크몽 주문\n상품번호 899460 실전 AI 주문번호: ' + id() + '\n디럭스 + 1시간 화면 공유 199,000원', today);
  assert.deepEqual(normalizeOrder(mail).plans, ['PREMIUM']);
  assert.deepEqual(normalizeOrder({ channel: 'whop', productId: 'vibe-coding', orderId: id(), plan: 'PREMIUM' }).plans, null);
  // 옛 12주와 24주 주문은 구성을 가리지 않고 공식 안내문 그대로 남긴다
  const old = normalizeOrder({ channel: 'kmong', productId: '899460', orderId: id(), weeks: 24, plan: 'DELUXE' });
  assert.deepEqual([old.plans, draftFor('그대로', old)], [null, '그대로']);
});

// 화면 공유 자리 시험. 지금까지 들어온 주문으로 한 번 돌리고 새 주문의 [보내는 글, 대표만 보는 메모]를 돌려준다.
const full = '이번 달 화면 공유 다섯 자리가 찼습니다';
const sale = (plan = 'PREMIUM') => ({ channel: 'kmong', productId: '899460', orderId: orderId(), plan });
const sales = length => Array.from({ length }, () => sale());
async function sell({ tmp, archive, execute }, rows, at = now) {
  fs.writeFileSync(path.join(tmp, 'inbox.json'), JSON.stringify(rows));
  const report = await main(execute, { now: at, runner: args => reply(args, personal()) });
  assert.deepEqual(report.errors, []);
  const day = new Date(at + 9 * 3600000).toISOString().slice(0, 10);
  return { report, drafts: report.newOrders.map(x => fs.readFileSync(path.join(archive, day, x.ref + '.md'), 'utf8').split(cutLine)) };
}
// 보내는 글이 어느 달 날짜를 여쭙는지와, 대표 메모에 자리가 찼다는 줄이 있는지
const asked = text => text.includes('화면 공유 일정을 맞추기 위해') ? '이번 달' : text.match(/(\d+월) 중에 가능하신 날짜/)?.[1] ?? '없음';
const seen = ([send, keep]) => [asked(send), keep.includes(full)];

test('화면 공유는 한 달 다섯 자리까지 세어 다섯째부터 대표 메모에 알리고 여섯째부터 다음 달 날짜를 여쭙는다', async t => {
  const s = setup(t, []), first = sales(3);
  // 이미 처리한 주문이 다시 들어오거나, 다른 구성과 구성을 모르는 주문이 섞여도 자리는 줄지 않는다
  const rest = [sale('DELUXE'), sale('199,000원'), ...sales(4), sale('DELUXE'), sale('199,000원')];
  const a = await sell(s, first), b = await sell(s, [...first, ...rest]);
  assert.deepEqual(a.drafts.map(seen), Array(3).fill(['이번 달', false]));
  assert.deepEqual(b.drafts.map(seen), [['없음', false], ['없음', false],
    ['이번 달', false], ['이번 달', true], ['2월', true], ['2월', true], ['없음', false], ['없음', true]]);
  // 구성을 모르는 주문에는 대표가 붙여 넣을 문단을 그때 빈자리에 맞춰 둔다
  assert.deepEqual([b.drafts[1], b.drafts[7]].map(([, keep]) => asked(keep)), ['이번 달', '2월']);
  assert.deepEqual([a, b].map(x => x.report.notices), [[], [full + '. 다음 빈자리는 2월입니다.']]);
  const seats = path.dirname(s.ledger), read = () => fs.readFileSync(path.join(seats, 'share-seats.json'), 'utf8'), kept = read();
  assert.deepEqual(Object.values(JSON.parse(kept)), [...Array(5).fill('2030-01'), '2030-02', '2030-02']);
  assert.ok(![...first, ...rest].some(x => kept.includes(x.orderId)));
  // 실제로 보내는 도구가 같은 주문을 다시 물어도 처음 잡은 자리를 돌려주고 기록은 그대로다
  assert.deepEqual(Object.keys(JSON.parse(kept)).map(key => seatBook(seats).seat(today, key).later), [...Array(5).fill(''), '2월', '2월']);
  assert.equal(read(), kept);
});

test('화면 공유 자리의 달은 한국 시각으로 바뀌고, 앞 달에서 넘어온 분도 그 달 다섯 자리에 든다', async t => {
  const s = setup(t, []);
  const january = await sell(s, sales(6), Date.parse('2030-01-31T14:59Z'));
  const february = await sell(s, sales(6), Date.parse('2030-01-31T15:00Z'));
  assert.deepEqual(january.drafts.map(seen), [...Array(4).fill(['이번 달', false]), ['이번 달', true], ['2월', true]]);
  assert.deepEqual(february.drafts.map(seen), [...Array(3).fill(['이번 달', false]), ['이번 달', true], ['3월', true], ['3월', true]]);
  const december = await sell(setup(t, []), sales(6), Date.parse('2030-12-31T14:59Z'));
  assert.deepEqual(seen(december.drafts[5]), ['1월', true]);
});

test('화면 공유를 시작하기 전(2027년 1월 4일 전)에 산 분은 1월 자리로 센다', async t => {
  const s = setup(t, []);
  const before = await sell(s, sales(3), Date.parse('2026-12-28T03:00Z')), after = await sell(s, sales(3), Date.parse('2027-01-05T03:00Z'));
  assert.deepEqual([before, after].map(x => x.drafts.map(seen)), [Array(3).fill(['이번 달', false]), [['이번 달', false], ['이번 달', true], ['2월', true]]]);
  const seats = JSON.parse(fs.readFileSync(path.join(path.dirname(s.ledger), 'share-seats.json'), 'utf8'));
  assert.deepEqual(Object.values(seats), [...Array(5).fill('2027-01'), '2027-02']);
  // 12월에 다 찬 것은 이번 달이 아니라 1월이다
  const [send, keep] = (await sell(setup(t, []), sales(6), Date.parse('2026-12-28T03:00Z'))).drafts[5];
  assert.match(send, /1월 자리가 모두 찼습니다\. 2월 중에 가능하신 날짜/);
  assert.match(keep, /1월 화면 공유 다섯 자리가 찼습니다\. 다음 빈자리는 2월입니다\./);
});

test('끝난 취소와 환불만 자리를 풀고, 없거나 다른 주문이라는 말과 규정 안내에는 풀지 않는다', () => {
  const cancelled = tail => !!mailOrders('## 크몽 알림\n상품번호 899460 실전 AI 주문번호: ORD-2001\n' + tail + '\n', '2027-04-10')[0].cancelled;
  const over = ['구매자가 취소함', '구매자가 주문을 취소하셨습니다', '환불해 드렸습니다', '취소 완료', '환불 완료', '자동 취소됨', '환불 처리가 완료되었습니다', '구매자 요청으로 주문이 취소되었습니다',
    '구매자의 요청에 따라 환불 완료', '취소 요청이 승인되어 주문이 취소되었습니다', '환불이 정상적으로 완료되었습니다', '환불이 정상적으로 처리되었습니다', '환불 완료, 추가 조치 필요 없음',
    '24시간 안에 답이 없어 주문이 자동 취소되었습니다', '주문 상태: 취소 완료', '취소(환불) 완료', '환불 절차가 완료됨', '취소 처리를 완료했습니다', '취소 확정',
    '환불 요청이 승인되어 환불이 완료되었습니다', '전액 환불 완료, 추가 문의 없음', '주문 취소 및 전액 환불 완료', '환불 완료(199,000원)', '환불 완료 안내', '주문이 취소되었다는 알림', '즉시 환불됨',
    '[크몽] 주문이 취소되었습니다 - 실전 AI & 바이브 코딩 매뉴얼', '주문이 취소되었으며, 결제 금액은 전액 환불되었습니다.', '취소되어 정산에서 빠짐', '환불이 모두 끝나 거래가 닫혔습니다'];
  const alive = ['취소된 내역 없음', '환불된 건 없음', '취소됨 아님', '이전 주문은 취소됨', '다른 구매자의 주문이 취소되었습니다', '구매 확정 전 취소 시 전액 환불',
    '환불 완료 여부는 해당 없음', '환불이 완료되지 않았습니다', '환불 문의', '취소 요청이 접수됨', '환불 신청 완료', '일부 환불 완료', '취소와 환불 규정은 크몽 정책을 따름',
    '환불 승인 여부를 24시간 안에 결정해야 함', '취소 승인 필요', '환불 승인 전', '환불이 완료되면 다시 알려 드립니다', '구매자가 환불했으면 한다고 함', '취소됐는지 확인 바람',
    '할 일: 구매자와 상의 후 환불', '답이 없으면 자동 취소됨', '환불되나요', '환불 완료?', '환불돼야 함', '환불 완료 안내가 아직 없음', '취소했다가 다시 결제함', '환불 처리 중', '취소 시 전액 환불됨', '취소 승인',
    '환불 완료 시 코드가 회수됩니다', '환불 완료 후 3일 안에 입금됩니다', '취소가 확정되면 정산에서 빠집니다', '취소된 주문이 아닙니다', '환불된 경우 코드를 회수합니다', '환불 승인 전입니다',
    '화면 공유 일정이 취소되었습니다', '화면 공유만 취소됨', '취소 요청이 취소되었습니다', '환불(일부) 완료', '환불 완료(예정)', '취소 안 됨',
    '제주행 항공권이 취소되어 환불까지 완료되었습니다', '손님과의 온라인 상담이 취소돼 1월 첫 주로 미뤄졌어요', '크몽 수수료가 잘못 빠졌다가 환불되었습니다', '취소 요청이 접수 완료됨', '할 일: 환불',
    '구매자가 부록 서식 가운데 「환불 처리 완료 안내」 파일이 빠졌다고 알려 왔습니다', '쇼핑몰 예제에서 \'주문 취소 완료\' 창이 안 뜬다고 물었습니다',
    '메뉴 이름을 손봤습니다: 환불 완료', '디자인 도구 구독(취소 완료) 영수증도 함께 왔습니다', '주간 보고: 취소 완료 0건',
    // 끝났다는 말 뒤에 바람, 물음, 다시 산 이야기, 다른 것의 취소가 이어진다
    '환불 처리하고 싶다고 합니다', '환불 처리하고 나면 알려 드리겠습니다', '환불이 끝나 버리면 코드도 멈추는지 물음', '환불이 완료되어 코드가 막히는지 물음', '취소돼 버렸는지 궁금해함',
    '결제가 취소되어 새로 결제했습니다', '취소되어 재결제함', '취소되었으며 새로 주문했습니다', '환불 완료: 없음', '환불 완료(아직)', '취소 완료: 0건', '취소됨: 화면 공유 일정', '취소 완료: 1월 12일 화면 공유',
    '환불 완료: 추가 옵션 30,000원', '환불 완료(추가 작업 비용)', '취소 후 주문 완료', '취소 후 거래가 완료되었습니다', '취소 후 주문이 확정되었습니다', '환불 완료(30,000원)', '환불이 취소되었습니다',
    'PREMIUM(STANDARD 취소 완료)', '말고 다른 주문이 취소되었습니다', '환불', '전액 환불 처리'];
  assert.deepEqual(over.filter(tail => !cancelled(tail)), []);
  assert.deepEqual(alive.filter(cancelled), []);
  // 번호에 붙은 말도 읽는다. 조사는 되고, 그 주문이 아니라는 말이면 풀지 않는다
  assert.deepEqual(['이', '의', '말고', '이아닌'].map(tail => !!mailOrders(`크몽 실전 AI 주문번호 ORD-2001${tail} 주문이 취소되었습니다`, today)[0].cancelled), [true, true, false, false]);
  // 같은 말이 끝없이 되풀이되는 글에도 멈추지 않는다
  assert.equal(isUndone('오늘 주문이 '.repeat(3000) + '환불 완료 여부'), false);
});

test('하루 메일 요약의 다른 줄에 적힌 취소로 살아 있는 주문의 자리를 풀지 않는다', async t => {
  const paid = '크몽 실전 AI 주문번호 ORD-1001 PREMIUM 결제 완료', key = id => 'kmong:' + createHash('sha256').update(id).digest('hex');
  // 메일 훑기는 하루 요약 전체를 「## 시각」 한 절에 한 줄씩 적는다. 셋째 칸은 자리를 지킬 주문
  for (const [name, lines, kept] of [
    ['다른 손님이 환불', [paid, '크몽 실전 AI 주문번호 ORD-2002 환불 완료'], ['ORD-1001']],
    ['순서가 반대', ['크몽 실전 AI 주문번호 ORD-2002 주문이 취소되었습니다', paid], ['ORD-1001']],
    ['상관없는 구독 취소', [paid, '어도비 구독이 취소되었습니다'], ['ORD-1001', 'ORD-2002']],
    ['상관없는 항공권 환불', ['항공권 199,000원 환불 완료', paid], ['ORD-1001', 'ORD-2002']],
    ['상관없는 영문 알림', [paid, 'GitHub: subscription cancelled'], ['ORD-1001', 'ORD-2002']],
    ['어느 주문인지 모르는 줄', ['크몽 실전 AI 주문번호 ORD-1001, ORD-2002 가운데 하나 환불 완료'], ['ORD-1001', 'ORD-2002']],
    ['환불된 주문만', ['크몽 실전 AI 주문번호 ORD-2002 환불 완료'], ['ORD-1001']],
    ['표', ['| 크몽 | ' + paid + ' |', '| 크몽 | 주문이 취소되었습니다 |'], ['ORD-1001', 'ORD-2002']],
    ['번호 매긴 줄', ['1. ' + paid, '2. 결제가 취소되었습니다'], ['ORD-1001', 'ORD-2002']],
    ['작은 제목', ['### 크몽', '크몽 실전 AI 주문번호 ORD-1001', '', '### 어도비', '결제가 취소되었습니다.'], ['ORD-1001', 'ORD-2002']],
    ['딸린 줄이 뒤집음', ['크몽 실전 AI 주문번호 ORD-1001 취소 완료', '  - 구매자가 마음을 바꿔 주문은 그대로'], ['ORD-1001', 'ORD-2002']],
    ['위 제목이 할 일', ['### 할 일', '크몽 실전 AI 주문번호 ORD-1001 환불 완료'], ['ORD-1001', 'ORD-2002']],
    ['중요 알림', ['### 중요 알림', '크몽 실전 AI 주문번호 ORD-1001 환불 완료', '어도비 구독이 취소되었습니다'], ['ORD-2002']],
    ['번호 뒤에 조사', ['크몽 실전 AI 주문번호 ORD-2002의 환불이 완료되었습니다', '크몽 실전 AI 주문번호 ORD-1001이 취소되었습니다'], []],
    // 같은 주문을 적은 줄이 여럿이면 처음 산 줄을 빼고 모두 끝난 취소여야 한다. 줄의 차례는 시각 차례가 아니다
    ['뒤 메일에서 철회', ['크몽 실전 AI 주문번호 ORD-1001 취소 완료', '크몽 실전 AI 주문번호 ORD-1001 취소가 철회되어 주문이 유지됩니다'], ['ORD-1001', 'ORD-2002']],
    ['철회가 먼저 적힘', ['크몽 실전 AI 주문번호 ORD-1001 취소가 철회되어 주문이 유지됩니다', '크몽 실전 AI 주문번호 ORD-1001 취소 완료'], ['ORD-1001', 'ORD-2002']],
    ['딸린 줄이 번호를 다시 적고 뒤집음', ['크몽 실전 AI 주문번호 ORD-1001 취소 완료', '  - 주문번호 ORD-1001은 구매자가 마음을 바꿔 그대로 유지'], ['ORD-1001', 'ORD-2002']],
    ['다음 절에서 뒤집음', ['크몽 실전 AI 주문번호 ORD-1001 취소 완료', '', '## 21:30', '', '크몽 실전 AI 주문번호 ORD-1001 취소가 반려되어 거래를 계속합니다'], ['ORD-1001', 'ORD-2002']],
    ['다음 절에서 그대로라고 함', ['크몽 실전 AI 주문번호 ORD-1001 취소 완료', '', '## 21:30', '', '크몽 실전 AI 주문번호 ORD-1001 PREMIUM 그대로 진행'], ['ORD-1001', 'ORD-2002']],
    ['산 날에 바로 취소', [paid, '크몽 실전 AI 주문번호 ORD-1001 취소 완료'], ['ORD-2002']],
    ['문의한 다음 절에서 환불', ['크몽 실전 AI 주문번호 ORD-1001 환불 문의', '', '## 21:30', '', '크몽 실전 AI 주문번호 ORD-1001 환불 완료'], ['ORD-2002']],
    ['같은 취소를 두 번', ['크몽 실전 AI 주문번호 ORD-1001 취소 완료', '### 중요 알림', '크몽 실전 AI 주문번호 ORD-1001 취소 완료'], ['ORD-2002']],
    ['번호가 뒤에 옴', ['크몽 환불 완료: 실전 AI PREMIUM(주문번호 ORD-2002)', '크몽 실전 AI 구매자가 취소함(주문번호: ORD-1001, 199,000원)'], []],
  ]) {
    const s = setup(t, []), dir = path.dirname(s.ledger), book = (fs.mkdirSync(dir), seatBook(dir));
    for (const id of ['ORD-1001', 'ORD-2002']) book.seat(today, key(id));
    fs.writeFileSync(path.join(s.tmp, today + '.md'), `# 메일 요약 ${today}\n\n## 18:30\n\n${lines.map(line => /^(?:\s*[-|]|\d\.|#|$)/.test(line) ? line : '- ' + line).join('\n')}\n`);
    s.execute[1] = s.tmp;
    await main(s.execute, { now, runner: assert.fail });
    const seats = JSON.parse(fs.readFileSync(path.join(dir, 'share-seats.json'), 'utf8'));
    assert.deepEqual(['ORD-1001', 'ORD-2002'].filter(id => key(id) in seats), kept, name);
  }
});

test('한 알림에 두 주문이 적혀 있으면 끝난 취소가 적힌 주문만 자리를 돌려준다', () => {
  const over = mail => mailOrders('## 크몽 실전 AI 판매 알림\n' + mail, today).flatMap(row => {
    const [blocked, undone] = Object.getOwnPropertySymbols(row).filter(s => /Keys/.test(s.description)).map(s => row[s]);
    return blocked.map(key => undone.includes(key));
  });
  for (const mail of ['- 주문번호 ORD-1 환불 완료\n- 주문번호 ORD-2 결제 완료', '| 주문번호 ORD-1 | 취소 완료 |\n| 주문번호 ORD-2 | 구매 확정 |', '주문번호 ORD-1 환불 완료\n주문번호 ORD-2 일정 문의',
    '주문번호 ORD-1 주문이 취소되었습니다.\n같은 분이 주문번호 ORD-2 로 새로 결제했습니다.']) assert.deepEqual(over(mail), [true, false], mail);
});

test('구성을 모르는 주문의 초안도 그 주문이 이미 잡은 자리의 달을 쓰고 새로 잡지 않는다', async t => {
  for (const [before, gone, month] of [[4, 0, '이번 달'], [5, 0, '2월'], [5, 1, '2월']]) {
    const s = setup(t, []), dir = path.dirname(s.ledger), mine = sale('199,000원'), key = id => 'kmong:' + createHash('sha256').update(id.toUpperCase()).digest('hex');
    fs.mkdirSync(dir);
    const book = seatBook(dir), others = Array.from({ length: before }, (_, i) => key('OTHER-' + i));
    for (const other of others) book.seat(today, other);
    book.seat(today, key(mine.orderId)); // 크몽전달이 먼저 잡아 둔 자리
    for (const other of others.slice(0, gone)) book.free(other);
    const kept = fs.readFileSync(path.join(dir, 'share-seats.json'), 'utf8');
    const { drafts } = await sell(s, [mine]);
    assert.equal(asked(drafts[0][1]), month);
    assert.equal(fs.readFileSync(path.join(dir, 'share-seats.json'), 'utf8'), kept);
  }
});

test('취소나 환불이 끝난 주문은 화면 공유 자리에서 빼고, 묻거나 신청한 단계에서는 빼지 않는다', async t => {
  const s = setup(t, []), rows = sales(5);
  const { drafts } = await sell(s, [{ ...sale(), cancelled: true }, ...rows]);
  assert.deepEqual(drafts.map(seen), [...Array(4).fill(['이번 달', false]), ['이번 달', true]]);
  s.execute[1] = s.tmp;
  const next = async (mail, patch) => {
    fs.writeFileSync(path.join(s.tmp, today + '.md'), mail.map((tail, i) => '크몽 실전 AI 주문번호 ' + rows[i].orderId + ' ' + tail).join('\n'));
    const { drafts } = await sell(s, [rows[0], rows[1], { ...rows[2], ...patch }, rows[3], rows[4], sale()]);
    return drafts.map(seen);
  };
  assert.deepEqual(await next(['환불 문의', '취소 요청이 접수됨']), [['2월', true]]);
  assert.deepEqual(await next(['환불 완료']), [['이번 달', true]]);
  assert.deepEqual(await next(['환불 완료'], { refunded: true }), [['이번 달', true]]);
  // 같은 취소 기록을 다시 읽어도 자리가 더 비지 않고, 취소한 주문이 다시 들어오지도 않는다
  assert.deepEqual(await next(['환불 완료'], { refunded: true }), [['2월', true]]);
  // 주문 상태 칸에는 한 마디만 적혀도 끝난 취소로 읽는다. 신청한 단계는 아니다
  for (const [status, month] of [['환불 요청', '2월'], ['취소', '이번 달']]) {
    rows[3] = { ...rows[3], status };
    assert.deepEqual(await next([], { refunded: true }), [[month, true]], status);
  }
});

test('미리보기는 화면 공유 자리를 셈만 하고, 자리 기록이 손상되면 덮어쓰지 않고 멈춘다', async t => {
  const { tmp, args, execute, ledger } = setup(t, sales(6));
  const { notices } = await main(args, { runner: assert.fail, now });
  assert.deepEqual(notices, [full + '. 다음 빈자리는 2월입니다.']);
  assert.deepEqual(fs.readdirSync(tmp), ['inbox.json']);
  const file = path.join(path.dirname(ledger), 'share-seats.json');
  fs.mkdirSync(path.dirname(file));
  for (const broken of ['[]', '{"kmong:1":"2030-01"}', JSON.stringify({ ['kmong:' + 'a'.repeat(64)]: '2030-13' })]) {
    fs.writeFileSync(file, broken);
    await assert.rejects(main(execute, { now, runner: assert.fail }), /화면 공유 자리 기록/);
    assert.equal(fs.readFileSync(file, 'utf8'), broken);
  }
});

test('발급 실패와 손상된 링크는 기록하지 않고 다음 회차에 다시 시도한다', async t => {
  const id = orderId(), code = personal();
  const { execute, ledger } = setup(t, [{ channel: 'whop', productId: 'vibe-coding', orderId: id }]);
  for (const runner of [
    () => { throw Error(id + code); },
    async args => (await reply(args, code)).replace('#k=', '#invalid='),
    async args => (await reply(args, code)).replace('52주', '24주'),
  ]) {
    const report = await main(execute, { runner, now });
    assert.equal(report.errors.length, 1);
    assert.ok(!JSON.stringify(report).includes(id) && !JSON.stringify(report).includes(code));
    assert.equal(fs.existsSync(ledger), false);
  }
  const report = await main(execute, { runner: args => reply(args, code), now });
  assert.equal(report.issued, 1);
  assert.throws(() => parseIssued('', { weeks: 52, lang: 'ko' }));
});

test('판매처, 기간, 언어, 주문번호가 모호하거나 같은 주문의 조건이 다르면 발급하지 않는다', async t => {
  const row = { channel: 'kmong', productId: '899460', orderId: orderId() };
  const invalid = [{ channel: 'other' }, { lang: 'fr' }, { weeks: 13 }, { weeks: null }, { status: 'pending' },
    { orderId: '../escape' }, { orderId: '--flag' }, { orderId: 'invalid\n' }, { orderId: '899460' }, { orderId: 'unknown' }];
  const { execute, ledger } = setup(t, [...invalid.map(x => ({ ...row, orderId: orderId(), ...x })), row, { ...row, lang: 'en' }]);
  const result = await main(execute, { now, runner: assert.fail });
  assert.equal(result.needsManualReview.length, invalid.length + 1);
  assert.equal(result.newOrders.length, 0);
  assert.equal(fs.existsSync(ledger), false);
});

test('최근 7일 요약의 한 줄에서 상품과 주문을 식별하고 답장 초안과 오래된 파일은 건너뛴다', async t => {
  const { tmp, args } = setup(t, [{ channel: 'taling', productName: '실전 AI', orderId: orderId() }]);
  const dir = path.join(tmp, 'mail-sweep');
  fs.mkdirSync(dir);
  const lines = [
    '- 크몽 상품번호 899460 새 주문번호: ' + orderId(),
    '- Gumroad Practical AI sale ID: ' + orderId(),
    '- Whop Vibe Coding order #' + orderId(),
    '- 탈잉 바이브 코딩 주문번호 불명',
    '- 크몽 실전 AI 주문번호: ' + orderId() + ' 환불',
    '- 크몽 실전 AI 주문번호: ' + orderId() + ' 주문번호: ' + orderId(),
    '- 크몽 다른 상품 주문번호: ' + orderId(),
    '- 크몽 실전 AI 주문번호: 899460',
    '### 답장 초안', '- 크몽 실전 AI 주문번호: ' + orderId(),
  ];
  fs.writeFileSync(path.join(dir, '2030-01-01.md'), lines.join('\n'));
  fs.writeFileSync(path.join(dir, '2029-12-31.md'), lines[0]);
  args[1] = tmp;
  const report = await main(args, { now, runner: assert.fail });
  assert.deepEqual(report.newOrders.map(x => x.channel), ['taling', 'kmong', 'gumroad', 'whop']);
  assert.equal(report.needsManualReview.length, 5);
  assert.equal(normalizeOrder(mailOrders('Gumroad sale without number')[0]), undefined);
});

test('원장이 손상됐거나 다른 실행이 선점하면 발급하지 않는다', async t => {
  const { execute, ledger } = setup(t, [{ channel: 'taling', productName: '실전 AI', orderId: orderId() }]);
  fs.mkdirSync(path.dirname(ledger));
  fs.writeFileSync(ledger, '[]');
  await assert.rejects(main(execute, { now, runner: assert.fail }), /원장/);
  assert.equal(fs.readFileSync(ledger, 'utf8'), '[]');
  fs.writeFileSync(ledger + '.lock', '');
  await assert.rejects(main(execute, { now, runner: assert.fail }), /사용 중/);
});

test('실제 CLI는 저장소 안의 보관함과 원장을 종료 2로 막는다', t => {
  const { inbox, tmp } = setup(t, []);
  for (const flag of ['--보관폴더', '--원장']) {
    const file = path.join(tmp, 'error.txt');
    const fd = fs.openSync(file, 'w');
    try {
      const result = spawnSync(process.execPath, ['tools/책자동화/주문코드초안.mjs', '--입력', inbox, flag, process.cwd(), '--json'],
        { stdio: ['ignore', 'ignore', fd] });
      assert.equal(result.status, 2);
    } finally { fs.closeSync(fd); }
    assert.match(fs.readFileSync(file, 'utf8'), /저장소/);
  }
});

test('취소와 같은 주문이 함께 들어오면 순서와 무관하게 주문 전체를 보류한다', async t => {
  const id = orderId();
  const paid = '크몽 상품번호 899460 주문번호 ' + id;
  const cancelled = '크몽 주문번호 ' + id + ' 취소';
  for (const lines of [[paid, cancelled], [cancelled, paid]]) {
    const { tmp, execute } = setup(t, []);
    fs.writeFileSync(path.join(tmp, today + '.md'), lines.join('\n'));
    execute[1] = tmp;
    const result = await main(execute, { now, runner: assert.fail });
    assert.equal(result.newOrders.length, 0);
    assert.equal(result.needsManualReview[0].line, lines.indexOf(cancelled) + 1);
    assert.ok(!JSON.stringify(result).includes(id));
  }
});

test('중첩 실행은 선점한 원장이 풀릴 때까지 발급을 차단한다', async t => {
  const { execute, ledger } = setup(t, [{ channel: 'gumroad', productId: 'ai-manual', orderId: orderId() }]);
  const result = await main(execute, { now, runner: async args => {
    await assert.rejects(main(execute, { now, runner: assert.fail }), /사용 중/);
    return reply(args, personal());
  } });
  assert.equal(result.issued, 1);
  assert.ok(!fs.existsSync(ledger + '.lock'));
});

test('메일 제목이나 본문의 불확실한 상태가 섹션의 모든 주문과 다른 입력의 중복 발급을 막는다', async t => {
  const ids = Array.from({ length: 10 }, orderId);
  const { tmp, args } = setup(t, ids.map(orderId => ({ channel: 'kmong', productId: '899460', orderId })));
  const lines = [
    '## 크몽 환불', '실전 AI 주문번호 ' + ids[0], '주문번호 ' + ids[1],
    ...['취소', '미결제', '입금 전', '문의', '대기', '보류'].flatMap((status, i) =>
      ['## 판매 알림', '크몽 실전 AI 주문번호 ' + ids[i + 2], '', '처리 상태 ' + status]),
    '## 크몽 실전 AI', '주문번호 ' + ids[8], '### 답장 초안', '환불',
    '## 크몽 실전 AI', '주문번호 ' + orderId() + ', ' + ids[9],
    '## 크몽 결제완료', '상품번호 899460', '주문번호 ' + orderId(), '24주',
    '### 답장 초안', '크몽 실전 AI 주문번호 ' + orderId(),
  ];
  fs.writeFileSync(path.join(tmp, today + '.md'), lines.join('\r\n'));
  args[1] = tmp;
  const report = await main(args, { now, runner: assert.fail });
  assert.deepEqual(report.newOrders.map(x => [x.channel, x.weeks]), [['kmong', 52], ['kmong', 24]]);
  assert.equal(report.duplicateSkipped, 1);
  assert.equal(report.needsManualReview.length, 8);
  assert.equal(report.needsManualReview[0].line, 2);
  for (const id of ids) assert.ok(!JSON.stringify(report).includes(id));
});

test('금액, 날짜, 시각, 수량과 기간은 주문번호와 구분하고 두 번째 주문만 보류한다', () => {
  const line = '크몽 실전 AI 주문번호 AB-123';
  for (const tail of ['35,000원', '59,000 KRW', '$39', '2026-12-14', '2026.12.14', '14:20', '1건', '2개',
    '52주', '52 weeks', '35,000원, 2026-12-14 14:20 2개 52주']) {
    assert.equal(normalizeOrder(mailOrders(line + ' ' + tail)[0])?.orderId, 'AB-123', tail);
  }
  for (const tail of [', CD-456', '/98765', ' 또는 F9', ' & B_2', ' 123456', ' 1건, AB-457']) {
    assert.equal(normalizeOrder(mailOrders(line + tail)[0]), undefined, tail);
  }
});

test('네 판매처 모두 1호 책을 식별할 수 없거나 상품 정보가 서로 다르면 발급을 보류한다', async t => {
  const rows = [];
  for (const channel of ['kmong', 'gumroad', 'whop', 'taling']) {
    for (const product of [{}, { productId: ' ', productName: '' }, { productId: 'other' },
      { productName: '다른 책' }, { productId: '8994600', productName: '실전 AI' },
      { productId: 'ai-manual', productName: '다른 책' }, { productId: ['899460'] }]) {
      rows.push({ channel, orderId: orderId(), ...product });
    }
    for (const product of [{ productId: 899460 }, { productId: 'ai-manual', productName: '' },
      { productId: 'vibe-coding' }, { productId: 'ai-manual-en-24w' }, { productName: '실전 AI' },
      { productId: ' ', productName: '바이브 코딩' }, { productName: 'AI & Vibe Coding' }]) {
      assert.ok(normalizeOrder({ channel, orderId: orderId(), ...product }), JSON.stringify(product));
    }
  }
  const { execute, ledger } = setup(t, rows);
  const report = await main(execute, { now, runner: assert.fail });
  assert.equal(report.needsManualReview.length, rows.length);
  assert.deepEqual(report.newOrders, []);
  assert.deepEqual(report.errors, []);
  assert.equal(fs.existsSync(ledger), false);
});

test('구매 본문에서만 불확실한 표현을 찾고 링크의 물음표와 답장 초안은 제외한다', () => {
  const paid = '## 크몽 구매완료\n실전 AI 주문번호: 2026122101';
  for (const tail of ['\nhttps://example.org/order?ref=abc', '\n### 답장 초안\n환불 문의가 있으신가요? 주문번호: 99999',
    '\nhttps://example.org/?refund=0\n### 답장 초안\n취소 요청']) {
    const rows = mailOrders(paid + tail, today);
    assert.equal(rows.length, 1);
    assert.equal(normalizeOrder(rows[0])?.orderId, '2026122101', tail);
  }
  for (const tail of [' 환불', ' 결제 완료?', '\nhttps://example.org/?ok=1 취소']) {
    assert.equal(normalizeOrder(mailOrders(paid + tail, today)[0]), undefined);
  }
});

test('마크다운으로 강조한 주문번호와 끝 마침표를 벗기되 번호 내부의 기호는 보존한다', () => {
  for (const label of ['**주문번호**: 2026122101', '주문번호: **2026122101**', '주문번호: `2026122101`',
    '주문번호: 2026122101.', '**주문번호**: **2026122101**.', 'Order ID: `2026122101`.']) {
    const [row] = mailOrders('크몽 실전 AI ' + label, today);
    assert.equal(normalizeOrder(row)?.orderId, '2026122101', label);
  }
  const base = '크몽 실전 AI **주문번호**: **AB_1-2**';
  assert.equal(normalizeOrder(mailOrders(base + '.', today)[0])?.orderId, 'AB_1-2');
  for (const tail of [', CD-456', ' 또는 98765', ', **CD-456**.', ' 또는 `98765`.', ' 환불']) {
    assert.equal(normalizeOrder(mailOrders(base + tail, today)[0]), undefined);
  }
});
