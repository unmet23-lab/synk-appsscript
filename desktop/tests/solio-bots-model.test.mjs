// 솔리오가 정해진 때에 스스로 한 일의 줄과 「내 가게」의 구역(renderer/solio-bots-model.mjs). 자료는 모두 합성이다.
import test from 'node:test';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { allBotStrings, BOT_CONSENT, BOT_PLACES, BOT_ROWS, BOT_TEXT, botFailSay, botOffer, botSection, daysLeft, laterWords, placeOf, readBots, whenWords } from '../renderer/solio-bots-model.mjs';
import { buildTodayModel, buildTodayList, fromBots, ledgerMark, ledgerOf, validateItem } from '../renderer/solio-today-list.mjs';
import { createTodayListCtl } from '../renderer/solio-today-list-ctl.mjs';
import { buildShop, createShopView } from '../renderer/solio-shop-view.mjs';
import { emptyCanon } from '../renderer/solio-design-model.mjs';
import { createMiniWindow } from './fixtures/mini-dom.mjs';

/* 날짜 글은 앱이 도는 PC의 시간대로 쓴다. 시험도 그 시간대의 벽시계로 기준을 잡는다 */
const at = (y, m, d, h = 0, min = 0) => new Date(y, m - 1, d, h, min).getTime();
const NOW = at(2026, 12, 17, 10);   // 목요일
const iso = t => new Date(t).toISOString();
const row = (no, over = {}) => ({ no, title: `[경기] 2026년 소상공인 스마트 기기 보급 ${no}차 모집 공고`, name: `스마트 기기 보급 ${no}차`, agency: '경기도', period: '2026.12.01 ~ 2026.12.24', deadline: '2026-12-24', found: iso(at(2026, 12, 16, 23)),
  gain: '키오스크 구입비를 최대 500만 원까지 지원합니다.', why: '매장에서 직접 만들어 파는 가게가 대상입니다.', check: '사업자 등록한 지 1년이 넘었는지 보세요.', ready: '사업자 등록증과 견적서', ...over });
const SNAP = { ok: true, open: true, on: true, consent: BOT_CONSENT, consentNow: 1, place: { sido: '경기', sigungu: '수원시' }, ready: true, level: 1, next: iso(at(2026, 12, 21, 7)), running: false, later: '', failed: false, lastAt: iso(at(2026, 12, 14, 7, 8)), rows: [] };
const snap = over => ({ ...SNAP, ...over });
const OFF = snap({ on: false, consent: 0, place: { sido: '', sigungu: '' }, lastAt: '' });

test('화면 글에는 가운뎃점, 줄표, 「Claude Code」가 없다', () => {
  for (const t of allBotStrings()) assert.doesNotMatch(t, /[\u00B7\u2014]|Claude\s*Code/, t);
});

test('안내의 판 번호와 시도 이름은 본체와 화면이 같다', () => {
  const require = createRequire(import.meta.url);
  assert.equal(BOT_CONSENT, require('../src/solio-bots.cjs').BOT_CONSENT);
  assert.deepEqual([...BOT_PLACES], [...require('../src/solio-bot-notices.cjs').SIDO]);
});

test('켜기를 권하는 때: 열려 있고 가게 정보가 있고 한 번도 켠 적이 없을 때만, 안내가 바뀌었으면 다시 여쭙는다', () => {
  assert.equal(botOffer(OFF), 'first');
  assert.equal(botOffer(snap({ on: false, consent: 0, open: false })), null, '서버가 열지 않았다');
  assert.equal(botOffer(snap({ on: false, consent: 0, ready: false })), null, '가게 정보가 비어 있으면 그것부터다');
  assert.equal(botOffer(snap({ on: false })), null, '사장님이 끈 것은 다시 권하지 않는다');
  assert.equal(botOffer(snap({})), null);
  assert.equal(botOffer(snap({ consent: BOT_CONSENT - 1 })), 'again');
  for (const bad of [null, undefined, { ok: false, code: 'LOGIN' }, { ok: false, code: 'STORAGE' }]) { assert.equal(botOffer(bad), null); assert.deepEqual(readBots(bad), []); }
});

test('켜기 줄은 시도를 고르기 전에는 흐리고, 고르면 본체에 보낼 자리가 그대로 실린다', () => {
  const [a] = fromBots({ snap: OFF, values: {} }, NOW);
  assert.deepEqual(validateItem(a), []);
  assert.deepEqual([a.id, a.src, a.band, a.detail.kind], ['setup:bot-plan', 'setup', 'setup', 'form']);
  assert.deepEqual(a.detail.fields.map(f => f.key), ['bot.sido', 'bot.sigungu']);
  assert.deepEqual(a.detail.fields[0].options.map(o => o.value), ['', ...BOT_PLACES]);
  assert.deepEqual(a.detail.acts.map(x => [x.id, x.label, x.go, x.disabled]), [['on', '이대로 켜기', true, true], ['later', '나중에 하기', false, false]]);
  assert.equal(a.detail.note, '', '아직 고르지 않은 것을 틀렸다고 하지 않는다');
  const on = v => fromBots({ snap: OFF, values: v }, NOW)[0].detail;
  const ok = on({ 'bot.sido': '경기', 'bot.sigungu': ' 수원시  영통구 ' });
  assert.deepEqual(ok.acts[0].run, { bot: { type: 'on', sido: '경기', sigungu: '수원시 영통구', consent: BOT_CONSENT } });
  assert.equal(ok.acts[0].disabled, false);
  const bad = on({ 'bot.sido': '경기', 'bot.sigungu': 'Suwon' });
  assert.equal(bad.acts[0].disabled, true);
  assert.equal(bad.note, BOT_TEXT.badPlace);
  assert.equal(on({ 'bot.sido': '평양' }).fields[0].value, '', '열일곱 곳에 없는 값은 고르지 않은 것이다');
});

test('켜기 전에 언제 찾는지, 무엇을 어디에 보내는지, 글이 어떻게 남는지를 모두 보인다', () => {
  const d = fromBots({ snap: OFF }, NOW)[0].detail;
  assert.deepEqual(d.table.map(r => r[0]), ['찾는 때', '보내는 글', '받는 곳', '글의 보관']);
  assert.match(d.table[0][1], /^매주 월요일 아침 7시 무렵\. PC가 꺼져 있었으면/);
  for (const name of ['OpenAI', 'DeepSeek', 'Anthropic', 'SYNK 서버']) assert.ok(d.table[2][1].includes(name), name);
  assert.match(d.table[3][1], /AI 회사는 .*보관할 수 있습니다/);
  assert.doesNotMatch(d.table[3][1], /어디에도/);
});

test('공고 줄: 계약을 지키고, 목록의 이름과 기관을 쓰고, 자격은 원문에서 확인하라고 말한다', () => {
  const [a] = fromBots({ snap: snap({ rows: [row('1')] }) }, NOW);
  assert.deepEqual(validateItem(a), []);
  assert.deepEqual([a.id, a.src, a.band, a.title, a.line, a.meta], ['collect:bot-1', 'collect', 'week', '스마트 기기 보급 1차', '경기도', '7일 남음']);
  assert.equal(a.detail.head, '[경기] 2026년 소상공인 스마트 기기 보급 1차 모집 공고');
  assert.equal(a.detail.lead, '키오스크 구입비를 최대 500만 원까지 지원합니다.');
  assert.deepEqual(a.detail.table.map(r => r[0]), ['마감', '맞는 까닭', '먼저 확인할 것', '준비할 것']);
  assert.equal(a.detail.table[0][1], '12월 24일, 7일 남음');
  assert.equal(a.detail.note, '지원할 수 있는지는 공고 원문의 자격 조건에서 직접 확인해 주세요.');
  assert.deepEqual(a.detail.acts.map(x => [x.id, x.kind, x.go]), [['source', 'open', true], ['skip', 'skip', false]]);
  assert.deepEqual(a.detail.acts[1].run, { ledger: 'skip', bot: { type: 'skip', no: '1' } });
  assert.deepEqual(fromBots({ snap: snap({ rows: [row('2', { name: '', why: '', check: '', ready: '', deadline: '2026-12-17' })] }) }, NOW).map(x => [x.title, x.meta, x.detail.table]), [['[경기] 2026년 소상공인 스마트 기기 보급 2차 모집 공고', '오늘 마감', [['마감', '12월 17일, 오늘']]]]);
  const free = fromBots({ snap: snap({ rows: [row('3', { deadline: '', period: '예산 소진 시까지' })] }) }, NOW)[0];
  assert.deepEqual([free.meta, free.detail.table[0]], ['', ['신청 기간', '예산 소진 시까지']]);
});

test('셋까지 세운다: 마감이 두 주 안인 것을 가까운 순으로, 그다음은 새로 찾은 순으로. 지난 것과 두 주 넘은 열린 마감은 빠진다', () => {
  const rows = [row('far-old', { deadline: '2027-02-01', found: iso(at(2026, 12, 2)) }), row('far-new', { deadline: '2027-01-31', found: iso(at(2026, 12, 17, 7)) }), row('soon-b', { deadline: '2026-12-30' }), row('soon-a', { deadline: '2026-12-18' }),
    row('past', { deadline: '2026-12-16' }), row('open-old', { deadline: '', found: iso(at(2026, 12, 1)) }), row('open-new', { deadline: '', found: iso(at(2026, 12, 17, 8)) })];
  const ids = fromBots({ snap: snap({ rows }) }, NOW).map(x => x.id);
  assert.equal(ids.length, BOT_ROWS);
  assert.deepEqual(ids, ['collect:bot-soon-a', 'collect:bot-soon-b', 'collect:bot-open-new']);
  // 목록의 차례도 같다: 두 주 안의 마감은 남은 날로, 나머지는 그 뒤에 새로 찾은 순으로
  assert.deepEqual(readBots(snap({ rows }), { now: NOW }).map(x => [x.key, x.rank]), [['bot-soon-a', 401], ['bot-soon-b', 413], ['bot-open-new', 415]]);
  const fresh = [row('undated-today', { deadline: '', found: iso(at(2026, 12, 17, 8)) }), row('far-older', { deadline: '2027-01-06', found: iso(at(2026, 12, 7)) })];
  assert.deepEqual(readBots(snap({ rows: fresh }), { now: NOW }).map(x => [x.key, x.rank]), [['bot-undated-today', 415], ['bot-far-older', 416]], '오늘 찾은 공고가 열흘 전 공고 뒤로 밀리지 않는다');
  assert.deepEqual(fromBots({ snap: snap({ rows: rows.filter(r => !r.no.startsWith('soon') && r.no !== 'open-new') }) }, NOW).map(x => x.id), ['collect:bot-far-new', 'collect:bot-far-old']);
  assert.deepEqual(fromBots({ snap: snap({ on: false, rows }) }, NOW), [], '껐으면 줄도 쉰다');
  assert.deepEqual(fromBots({ snap: snap({ rows: [null, { no: '../x', title: 'a' }, { no: '9', title: '' }, 'x'] }) }, NOW), []);
});

test('다 쓴 날에는 언제 이어서 하는지를, 못 읽은 날에는 다음에 다시 한다는 것을 한 줄로 말한다. 둘은 함께 서지 않는다', () => {
  const later = fromBots({ snap: snap({ later: iso(at(2026, 12, 18, 7, 12)), failed: true }) }, NOW);
  assert.deepEqual(later.map(x => [x.id, x.title]), [['collect:bot-later', '지원사업 찾기는 내일 아침에 이어서 합니다']]);
  assert.deepEqual(validateItem(later[0]), []);
  assert.equal(later[0].detail.note, '앞서 올린 공고는 그대로 있습니다.', '이 판은 알림을 보내지 않는다. 상한에 닿아도 남는 것은 앞서 올린 공고다');
  assert.equal(fromBots({ snap: snap({ later: iso(at(2026, 12, 21, 7)) }) }, NOW)[0].title, '지원사업 찾기는 월요일 아침에 이어서 합니다');
  const fail = fromBots({ snap: snap({ failed: true }) }, NOW);
  assert.deepEqual(fail.map(x => [x.id, validateItem(x).length]), [['collect:bot-fail', 0]]);
  assert.match(fail[0].detail.lead, /다음 차례에 다시/);
  // 앞서 올린 공고 줄은 상한 줄이나 실패 줄과 함께 그대로 선다
  assert.deepEqual(fromBots({ snap: snap({ rows: [row('1')], later: iso(at(2026, 12, 18, 7, 12)) }) }, NOW).map(x => x.id), ['collect:bot-1', 'collect:bot-later']);
  assert.deepEqual(fromBots({ snap: snap({ rows: [row('1')], failed: true }) }, NOW).map(x => x.id), ['collect:bot-1', 'collect:bot-fail']);
  assert.equal(laterWords(iso(at(2026, 12, 17, 7)), at(2026, 12, 17, 1)), '오늘 아침에');
  // 월요일에 닿은 상한은 다음 주 월요일이나 화요일 아침에 이어진다. 그날을 이번 주로 읽히게 두지 않는다
  assert.equal(laterWords(iso(at(2026, 12, 21, 7)), at(2026, 12, 14, 10)), '다음 주 월요일 아침에');
  assert.equal(laterWords(iso(at(2026, 12, 22, 7)), at(2026, 12, 14, 10)), '다음 주 화요일 아침에');
  assert.equal(laterWords(iso(at(2026, 12, 20, 7)), at(2026, 12, 14, 10)), '일요일 아침에');
  // 밤 11시에 찾는 세기에서는 밤이라고 말한다. 오후 넷 사이를 오후, 그 뒤 세 시간을 저녁이라고 한다(1단계 화면 검수 F5)
  assert.equal(laterWords(iso(at(2026, 12, 17, 23)), at(2026, 12, 17, 10)), '오늘 밤에');
  assert.equal(laterWords(iso(at(2026, 12, 18, 23)), at(2026, 12, 17, 10)), '내일 밤에');
  assert.equal(laterWords(iso(at(2026, 12, 18, 13)), at(2026, 12, 17, 10)), '내일 오후에');
  assert.equal(laterWords(iso(at(2026, 12, 18, 19)), at(2026, 12, 17, 10)), '내일 저녁에');
  assert.equal(laterWords(iso(at(2026, 12, 18, 2)), at(2026, 12, 17, 10)), '내일 새벽에');
  // 실패 줄은 실패한 회차로만 가린다. 앱을 막 열어 다음 때를 모를 때와 안 뒤에 같은 줄이다
  const failOf = next => readBots(snap({ failed: true, next }), { now: NOW }).find(x => x.key === 'bot-fail').fp;
  assert.deepEqual(failOf(''), failOf(iso(at(2026, 12, 21, 7))));
  assert.notDeepEqual(failOf(''), readBots(snap({ failed: true, lastAt: iso(at(2026, 12, 17, 7, 3)) }), { now: NOW }).find(x => x.key === 'bot-fail').fp);
  assert.equal(laterWords('', NOW), '');
  assert.equal(laterWords('x', NOW), '');
});

test('날짜는 자정을 기준으로 센다', () => {
  assert.equal(daysLeft('2026-12-18', at(2026, 12, 17, 23, 59)), 1);
  assert.equal(daysLeft('2026-12-18', at(2026, 12, 18, 0, 1)), 0);
  assert.equal(daysLeft('2027-01-01', at(2026, 12, 31, 23)), 1);
  assert.equal(daysLeft('상시', NOW), null);
  assert.deepEqual([whenWords(1), whenWords(2), whenWords(3), whenWords(9)].map(t => t.slice(0, 4)), ['매주 월', '매일 밤', '매일 아', '매주 월']);
});

test('자리는 열일곱 시도와 한글 시군구만 받는다. 시군구는 비워도 된다', () => {
  assert.deepEqual(placeOf({ sido: '세종', sigungu: '' }), { ok: true, sido: '세종', sigungu: '' });
  assert.equal(placeOf({ sido: '', sigungu: '수원시' }).note, BOT_TEXT.noPlace);
  assert.equal(placeOf({ sido: '경기', sigungu: '가'.repeat(21) }).ok, false);
  assert.equal(placeOf({ sido: '경기', sigungu: '수원시<b>' }).note, BOT_TEXT.badPlace);
  assert.match(botFailSay('CLOSED'), /지금은 켤 수 없습니다/);
  assert.equal(botFailSay('toString'), botFailSay('몰라'));
  for (const code of ['LOGIN', 'SIGN_IN_REQUIRED']) assert.match(botFailSay(code), /다시 로그인해 주세요/);
});

/* ── 오늘 목록에서 ── */
test('봇 줄은 다섯 원천의 줄과 함께 서고, 읽지 못해도 「읽지 못한 곳」으로 세지 않으며, 넘긴 줄은 장부로 빠진다', () => {
  const bots = { snap: snap({ rows: [row('1'), row('2', { deadline: '2026-12-20' })] }) };
  const s = buildTodayList({ bots, now: NOW, ui: { week: true } });
  assert.deepEqual(s.bands.week.rows.map(r => r.id), ['collect:bot-2', 'collect:bot-1']);
  const item = fromBots(bots, NOW).find(x => x.id === 'collect:bot-2');
  const ledger = ledgerMark(ledgerOf(null), item.id, item.fp, 'skip', NOW);
  assert.deepEqual(buildTodayList({ bots, ledger, now: NOW, ui: { week: true } }).bands.week.rows.map(r => r.id), ['collect:bot-1']);
  const none = buildTodayList({ bots: { snap: { ok: false, code: 'STORAGE' } }, now: NOW });
  assert.equal(none.foot.failed, 0);
  const form = buildTodayModel({ bots: { snap: OFF, values: { 'bot.sido': '경기' } }, now: NOW });
  assert.equal(form.scene.detail.kind, 'form');
  assert.equal(form.scene.detail.table.length, 4);
  assert.ok(form.scene.controls.some(c => c.id === 'act:setup:bot-plan:on' && c.go && !c.off));
});

const ctlOf = (run, first = OFF) => {
  let now = NOW, cur = first, acct = 'a';
  const said = [];
  const ctl = createTodayListCtl({ now: () => now, store: { get: () => null, set: () => true }, account: () => acct, setTimer: () => 1, clearTimer: () => {}, render: () => {}, run: { bot: (p, still) => { said.push(p); return run(p, still, v => { cur = v; }); } } });
  return { ctl, said, scene: () => ctl.scene({ bots: { snap: cur }, now }), account: v => { acct = v; }, set: v => { cur = v; }, tick: ms => { now += ms; } };
};
const settle = () => new Promise(r => setImmediate(r));

test('켜기: 고른 값으로 본체에 부탁하고, 켜지면 줄이 빠지며 결과 한 줄이 알림으로 선다', async () => {
  const x = ctlOf((p, still, set) => { set(snap({ place: { sido: p.sido, sigungu: p.sigungu } })); return { ok: true, say: BOT_TEXT.onSaid }; });
  x.scene();
  assert.equal(x.ctl.handle({ act: 'c', id: 'act:setup:bot-plan:on' }), false, '시도를 고르기 전에는 눌리지 않는다');
  assert.equal(x.ctl.handle({ act: 'field', key: 'bot.sido', value: '경기' }), true);
  assert.equal(x.ctl.handle({ act: 'field', key: 'bot.sigungu', value: '수원시' }), true);
  assert.equal(x.ctl.handle({ act: 'field', key: 'bot.nope', value: '수원시' }), false);
  x.scene();
  assert.equal(x.ctl.handle({ act: 'c', id: 'act:setup:bot-plan:on' }), true);
  await settle();
  assert.deepEqual(x.said, [{ type: 'on', sido: '경기', sigungu: '수원시', consent: BOT_CONSENT }]);
  const s = x.scene();
  assert.equal(s.bands.setup.rows.length, 0);
  assert.equal(s.toast.text, BOT_TEXT.onSaid);
});

test('켜지 못하면 줄과 고른 값이 그대로 있고 까닭이 그 줄에 선다. 계정이 바뀌면 고른 값도 비운다', async () => {
  const x = ctlOf(() => ({ ok: false, note: botFailSay('CLOSED') }));
  x.scene();
  x.ctl.handle({ act: 'field', key: 'bot.sido', value: '부산' });
  x.scene();
  x.ctl.handle({ act: 'c', id: 'act:setup:bot-plan:on' });
  await settle();
  const s = x.scene();
  assert.equal(s.detail.fields[0].value, '부산');
  assert.deepEqual([s.detail.note, s.detail.fail], [botFailSay('CLOSED'), true]);
  x.account('b');
  assert.equal(x.scene().detail.fields[0].value, '');
});

test('넘기기는 목록 장부와 본체에 함께 적고, 되돌리면 둘 다 돌린다', async () => {
  const rows = [row('1')], x = ctlOf(() => ({ ok: true }), snap({ rows }));
  x.scene();
  x.ctl.handle({ act: 'c', id: 'week' });
  x.scene();
  x.ctl.handle({ act: 'c', id: 'row:collect:bot-1' });
  x.scene();
  assert.equal(x.ctl.handle({ act: 'c', id: 'act:collect:bot-1:skip' }), true);
  await settle();
  assert.deepEqual(x.said, [{ type: 'skip', no: '1' }]);
  let s = x.scene();
  assert.equal(s.bands.week.n, 0);
  assert.deepEqual([s.toast.text, s.toast.undo], ['이번 공고는 넘겼습니다.', true]);
  assert.equal(x.ctl.handle({ act: 'c', id: 'undo' }), true);
  await settle();
  assert.deepEqual(x.said.at(-1), { type: 'unskip', no: '1' });
  s = x.scene();
  assert.equal(s.bands.week.n, 1);
});

/* ── 「내 가게」에서 ── */
const canon = { state: 'ready', snap: { ok: true, canon: emptyCanon(), expectedVersion: 1 } };
const sec = over => botSection(over, { now: NOW });
test('구역: 켜져 있으면 언제 어디를 찾는지 보이고, 꺼져 있으면 켜는 길을, 가게 정보가 비었으면 적는 길을 낸다', () => {
  const on = sec(snap({}));
  assert.deepEqual(on.rows.map(r => [r.label, r.text]), [['찾는 때', '매주 월요일 아침 7시 무렵'], ['가게가 있는 곳', '경기 수원시'], ['최근에 찾아본 때', '12월 14일 오전 7:08']]);
  assert.deepEqual([on.say, on.act.label, on.act.arg], ['', '바꾸기', 'bot:open']);
  assert.equal(sec(snap({ running: true })).say, BOT_TEXT.shopRun);
  assert.equal(sec(snap({ later: iso(at(2026, 12, 18, 7)) })).say, '지원사업 찾기는 내일 아침에 이어서 합니다.');
  assert.equal(sec(snap({ failed: true })).say, BOT_TEXT.shopFailed);
  assert.equal(sec(snap({ open: false })).say, BOT_TEXT.shopRest);
  assert.deepEqual([sec(OFF).say, sec(OFF).act.label], [BOT_TEXT.shopOff, '켜기']);
  assert.deepEqual([sec({ ...OFF, ready: false }).say, sec({ ...OFF, ready: false }).act.arg], [BOT_TEXT.shopEmpty, 'field:identity.oneLiner']);
  // 켜 둔 채 가게 정보를 비우면 본체가 회차를 멈춘다. 돌고 있는 것처럼 보이지 않고 쉬는 까닭을 말하며, 끌 수 있게 바꾸기 칸을 두고 적는 길은 줄 끝에 둔다(1단계 화면 검수 F4)
  const paused = sec(snap({ ready: false }));
  assert.deepEqual([paused.say, paused.act.arg, paused.rows.map(r => r.label)], [BOT_TEXT.shopPaused, 'bot:open', ['가게가 있는 곳', '하는 일과 상품']]);
  assert.deepEqual(paused.rows[1].go, { label: '적기', arg: 'field:identity.oneLiner', name: '지원사업 찾기 하는 일과 상품 적기' });
  assert.deepEqual(botSection(snap({ ready: false }), { form: { open: true }, now: NOW }).form.acts.map(a => a.arg), ['bot:place', 'bot:off'], '바꾸기 칸에서 끌 수 있다');
  assert.equal(sec({ ...OFF, open: false }), null, '서버가 열지 않은 계정에는 서지 않는다');
  assert.equal(sec(null), null);
  assert.equal(sec({ ok: false, code: 'LOGIN' }), null);
  assert.equal(sec({ ok: false, code: 'STORAGE' }).say, BOT_TEXT.shopLost);
});

test('그 자리에서 고르기: 켤 때는 안내를 함께 보이고, 바꿀 때는 저장과 끄기가 선다', () => {
  const on = botSection(snap({}), { form: { open: true }, now: NOW });
  assert.deepEqual(on.form.acts.map(a => [a.label, a.arg]), [['저장하기', 'bot:place'], ['끄기', 'bot:off']]);
  assert.deepEqual(on.form.fields.map(f => f.value), ['경기', '수원시']);
  assert.equal(on.form.table.length, 0);
  assert.equal(on.act.arg, 'bot:close');
  const off = botSection(OFF, { form: { open: true }, now: NOW });
  assert.deepEqual(off.form.acts.map(a => a.arg), ['bot:on']);
  assert.equal(off.form.table.length, 4);
  const again = botSection(snap({ consent: BOT_CONSENT - 1 }), { form: { open: true }, now: NOW });
  assert.deepEqual(again.form.acts.map(a => a.arg), ['bot:on', 'bot:off']);
});

test('고르는 동안 다른 구역이 바뀌어도 칸은 그대로이고, 누르면 적힌 글을 함께 보낸다', () => {
  const win = createMiniWindow(), doc = win.document, host = doc.createElement('div'), sent = [];
  doc.body.append(host);
  const view = createShopView(host, (...a) => sent.push(a), doc, { reduced: () => true });
  const scene = (form, ops) => buildShop({ canon, now: NOW, bots: { snap: snap({}), form }, ops: { state: 'ready', data: { source: ops, recipes: [] } }, bizplan: { ok: true } });
  view.render(scene({ open: true }, ''));
  const input = host.querySelector('[data-sh-field="bot.sigungu"]'), sido = host.querySelector('[data-sh-field="bot.sido"]');
  assert.deepEqual([sido.tagName.toLowerCase(), sido.value, input.value], ['select', '경기', '수원시']);
  input.focus();
  input.value = '용인시';
  view.render(scene({ open: true }, 'C:/업무'));
  assert.ok(host.querySelector('[data-sh-field="bot.sigungu"]') === input && doc.activeElement === input, '적던 칸이 다시 지어지지 않는다');
  // 같은 구역의 쪽글이 바뀌면 구역은 다시 짓되 적던 글과 초점을 잇는다
  view.render(scene({ open: true, note: BOT_TEXT.badPlace, fail: true }, 'C:/업무'));
  const next = host.querySelector('[data-sh-field="bot.sigungu"]');
  assert.ok(next !== input);
  assert.deepEqual([next.value, doc.activeElement === next], ['용인시', true]);
  [...host.querySelectorAll('[data-sh]')].find(b => b.dataset.sh === 'bot:place').click();
  assert.deepEqual(sent, [['bot:place', { 'bot.sido': '경기', 'bot.sigungu': '용인시' }]]);
  view.render(scene({ open: true, busy: true }, 'C:/업무'));
  [...host.querySelectorAll('[data-sh]')].find(b => b.dataset.sh === 'bot:off').click();
  assert.equal(sent.length, 1, '저장하는 동안에는 받지 않는다');
  view.render(scene(null, 'C:/업무'));
  assert.equal(host.querySelector('[data-sh-field]'), null);
  assert.deepEqual([...host.querySelectorAll('[data-sh-nav]')].map(b => b.dataset.shNav), ['work', 'guest', 'price', 'brand', 'bots', 'order', 'review']);
});

test('고르는 칸의 모양은 적는 칸과 같은 값을 쓴다. 전역의 알약 모양이 새지 않는다', () => {
  for (const [f, sel] of [['solio-today-list.css', '.d-f select{'], ['solio-places.css', '.sh-f :is(input,select){']]) {
    const css = fs.readFileSync(new URL('../renderer/' + f, import.meta.url), 'utf8'), at2 = css.indexOf(sel), rule = css.slice(at2, css.indexOf('}', at2));
    assert.ok(at2 > 0, f);
    for (const want of ['height:46px', 'border-radius:8px', 'box-shadow:none']) assert.ok(rule.includes(want), `${f} ${want}`);
  }
});
