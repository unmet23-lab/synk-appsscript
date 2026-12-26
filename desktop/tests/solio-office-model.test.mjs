// 솔리오 사무실의 순수 셈(renderer/solio-office-model.mjs)과 오늘 목록 줄의 봇 칸.
// docs/SHIFT/솔리오_봇여섯_사무실_구현설계_20261217.md 4절에서 6절과 9절. 자료는 모두 합성이다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import {
  BOT_ORDER, BOTS, PAL, FACE_WORD, SOLIO_FACE, faceSrc, friendOf, fullName, checkBot, bizBots, queueBot, opsBot, setupBot, collectBot, inboxBot,
  botState, faceOf, sayOf, stateWord, levelOf, guardWhen, officeLedgerRead, officeLedgerAdd, OFFICE_MAX, OFFICE_KEEP_MS, journalOf, officeScene, allOfficeStrings, SAY_MS, JUST_MS, OFFICE_TEXT,
} from '../renderer/solio-office-model.mjs';
import { buildTodayModel, fromCheck, fromQueue, fromOps, fromSetup, fromBots, degradeItem, ledgerMark } from '../renderer/solio-today-list.mjs';
import { TODAY_GROUPS, TODAY_CHECKUP_STEPS } from '../renderer/solio-today-oneclick.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DESKTOP = path.join(HERE, '..');
const read = p => fs.readFileSync(path.join(DESKTOP, p), 'utf8');
const NOW = Date.parse('2026-12-17T21:00:00+09:00');
// 다음 실행 시각과 일지의 오늘, 어제는 공고 마감일과 달리 PC 현지 시각으로 표시한다.
const LOCAL_EVENING = new Date(2026, 11, 17, 21).getTime();
const MIN = 60e3, HOUR = 60 * MIN;
const day = n => new Date(NOW + 9 * HOUR + n * 864e5).toISOString().slice(0, 10);
const row = (key, tone, extra = {}) => ({ key, tone, word: tone === 'warn' ? '확인 필요' : tone === 'ok' ? '양호' : '확인 전', value: '', unit: '', line: `${key} 줄`, title: `${key} 제목`, open: { kind: 'room', key }, checked: false, result: null, why: [], ...extra });

/* ── 봇과 친구 ── */
test('봇은 여섯이고, 차례는 영업, 회계, 마케팅, 디자인, 기획, 점검이다. 친구 하나가 봇 하나를 맡고, 디자인은 모루다', () => {
  assert.deepEqual(BOT_ORDER, ['guest', 'money', 'mkt', 'design', 'grant', 'guard']);
  assert.deepEqual(BOT_ORDER.map(b => BOTS[b].name), ['영업 봇', '회계 봇', '마케팅 봇', '디자인 봇', '기획 봇', '점검 봇']);
  assert.deepEqual(BOT_ORDER.map(b => PAL[b].nick), ['몽글', '유주', '노야', '모루', '비토', '솔리오']);
  assert.equal(fullName('grant'), '기획 봇 비토');
  assert.equal(fullName('nope'), '');
});

test('친구 얼굴 그림: 봇마다 표정 다섯과 전신이 앱 안에 있고, 오늘 목록 줄의 얼굴은 기본 표정이다', () => {
  for (const b of BOT_ORDER) {
    for (const n of [1, 2, 3, 4, 5]) for (const full of [false, true]) {
      const src = faceSrc(PAL[b].c, n, full);
      assert.match(src, /^\/assets\/friends\/[a-z]+_[1-5](_full)?\.webp$/);
      assert.ok(fs.existsSync(path.join(DESKTOP, src.replace(/^\//, ''))), `${src} 그림이 있다`);
    }
    for (const n of [PAL[b].work, ...PAL[b].lv]) assert.ok(n >= 1 && n <= 5 && FACE_WORD[n]);
  }
  assert.deepEqual(['mongle', 'yuzu', 'noya', 'moru', 'bito', 'solio'].map(c => faceSrc(c, 2)),
    ['mongle_3', 'yuzu_2', 'noya_5', 'moru_2', 'bito_2', 'solio_1'].map(x => `/assets/friends/${x}.webp`), '웃는 반달눈은 유주만 쓴다');
  assert.deepEqual(friendOf('money'), { bot: 'money', nick: '유주', src: '/assets/friends/yuzu_1.webp', word: '회계 봇 유주, 기본 표정' });
  assert.equal(friendOf(null), null);
  assert.equal(friendOf(undefined), null);
  assert.deepEqual(SOLIO_FACE, { bot: null, nick: '솔리오', src: '/assets/friends/solio_1.webp', word: '솔리오, 기본 표정' }, '봇의 일이 아닌 줄의 얼굴. 봇 이름은 말하지 않는다');
});

/* ── 줄마다의 봇(5절) ── */
test('점검 줄 열쇠는 모두 봇이 있다: 점검 묶음의 모든 줄과 매일 점검의 점검실 단계', () => {
  // 솔리오 표준의 기능은 카드가 제 봇을 말하고, 그 봇이 본체의 답에 실려 온다. 여기 표에 또 적지 않는다
  const cards = createRequire(import.meta.url)('../src/cards/index.cjs').IDS;
  for (const key of [...TODAY_GROUPS.flatMap(g => g.rows), ...TODAY_CHECKUP_STEPS]) assert.equal(checkBot(key) === undefined, cards.includes(key), key);
  assert.deepEqual(['pc', 'backup', 'update', 'ai', 'runtime', 'rsi', 'site'].map(checkBot), Array(7).fill('guard'));
  assert.deepEqual([checkBot('todo'), checkBot('sns'), checkBot('biz')], ['guest', 'mkt', 'grant']);
  assert.equal(checkBot('새 줄'), undefined, '표에 없는 새 줄은 시험이 알 수 있게 undefined다');
});

test('가게 업무 줄은 남은 조건으로 봇을 정하고, 섞이면 얼굴은 기획 봇이며 두 봇에 든다. 알림 조각과 처음 할 일은 조건이 아니다', () => {
  assert.deepEqual(bizBots([]), { bot: 'grant', bots: ['grant'] });
  assert.deepEqual(bizBots([{ c: 'competitors', n: 2 }]), { bot: 'mkt', bots: ['mkt'] });
  assert.deepEqual(bizBots([{ c: 'competitors', n: 2 }, { c: 'plan', info: true }, { c: 'oss', info: true }, { c: 'first', info: true }]), { bot: 'mkt', bots: ['mkt'] });
  assert.deepEqual(bizBots([{ c: 'contests', n: 1 }]), { bot: 'grant', bots: ['grant'] });
  assert.deepEqual(bizBots([{ c: 'judges' }]), { bot: 'grant', bots: ['grant'] });
  assert.deepEqual(bizBots([{ c: 'competitors', n: 1 }, { c: 'contests', n: 1 }]), { bot: 'grant', bots: ['mkt', 'grant'] });
  // 점검 줄로 서면 두 봇이 줄에 실린다
  const it = fromCheck({ office: { visible: true, rows: [row('biz', 'warn', { why: [{ c: 'competitors', n: 1, text: '경쟁사 변동 1곳', word: '변동 있음' }, { c: 'contests', n: 1, text: '마감 임박 공모전 1건', word: '마감 임박' }] })] } }).items[0];
  assert.equal(it.bot, 'grant');
  assert.deepEqual(it.bots, ['mkt', 'grant']);
  const only = fromCheck({ office: { visible: true, rows: [row('biz', 'warn', { why: [{ c: 'competitors', n: 1, text: '경쟁사 변동 1곳', word: '변동 있음' }] })] } }).items[0];
  assert.equal(only.bot, 'mkt');
  assert.equal(only.bots, undefined);
});

test('일감 카드: 대기열이 만드는 모든 열쇠 앞말에 봇 칸이 있다. AI 직원과 처음 안내의 일은 봇이 없다', () => {
  // 대기열 모듈이 만드는 카드 열쇠의 앞말을 코드에서 읽는다. 새 앞말이 생기면 여기서 걸린다
  const src = read('renderer/solio-queue.mjs');
  const made = [...new Set([...src.matchAll(/key: ?[`'"]([a-z][a-z-]*):/g)].map(m => m[1]))];
  assert.ok(made.length >= 8, '카드 열쇠 앞말을 읽었다');
  for (const p of made) assert.notEqual(queueBot(p + ':x'), undefined, `${p}: 앞말의 봇`);
  const want = { 'quote:a': 'guest', 'quote-held:a': 'guest', 'quote-retry:a': 'guest', 'quote-paused:a': 'guest', 'quote-stopped:a': 'guest', 'agenda-a': 'guest',
    'login:gem': 'guard', 'read:gem': 'guard', 'until:gem': 'guard', 'backup:update': 'guard', 'bizplan:x': 'grant', 'oss:solio:read:1': 'grant', 'competitors:solio:read:1': 'mkt',
    'task:1:terminal': null, 'staff:1': null, 'ask:1': null, 'done:1': null, 'firstrun:plan': null };
  for (const [k, b] of Object.entries(want)) assert.equal(queueBot(k), b, k);
  assert.equal(queueBot('nope:1'), undefined);
  const items = fromQueue({ queue: Object.keys(want).map(key => ({ key, say: key, acts: [] })), agenda: { id: 'a1', title: '상담', at: NOW + HOUR } });
  for (const i of items) assert.notEqual(i.bot, undefined, i.id);
  assert.equal(items.find(i => i.id.startsWith('queue:agenda-')).bot, 'guest');
});

test('가게 업무 카드: 종류로 가르고, 업무 카드는 번호의 앞말로 가른다. 본체가 만드는 업무 카드 번호는 모두 봇이 있다', () => {
  const kinds = { lead: 'guest', wait: 'guest', delivery: 'guest', balance: 'money', tax: 'money', shop: 'mkt', faq: 'mkt' };
  for (const [k, b] of Object.entries(kinds)) assert.equal(opsBot(k, 'x'), b, k);
  const work = { 'order-gmail': 'guest', 'order-mail-entry': 'guest', 'order-watch': 'guest', 'order-link-a1': 'guest', 'order-counts': 'guest', 'order-finance': 'money',
    'order-promo': 'mkt', 'order-rival-a1': 'mkt', 'order-demand': 'mkt', 'order-notice-a1': 'grant', 'work-0': 'guest', 'work-1': 'guest', 'work-2': 'money', 'work-3': 'guest' };
  for (const [id, b] of Object.entries(work)) assert.equal(opsBot('work', id), b, id);
  assert.equal(opsBot('work', 'shop-new'), undefined);
  assert.equal(opsBot('newkind', 'x'), undefined);
  // 본체(src)가 만드는 업무 카드 번호의 앞말을 읽어 모두 가른다
  const ids = new Set();
  for (const f of fs.readdirSync(path.join(DESKTOP, 'src')).filter(f => f.endsWith('.cjs'))) {
    const s = read('src/' + f);
    if (!/kind: ?'work'/.test(s)) continue;
    for (const m of s.matchAll(/id: ?['`]((?:order|customer|work)-[a-z0-9-]*)/g)) ids.add(m[1]);
  }
  assert.ok(ids.size >= 6, '업무 카드 번호를 읽었다');
  for (const id of ids) assert.notEqual(opsBot('work', id + 'x'), undefined, id);
  const { items } = fromOps({ cards: [{ id: 'c-tax', kind: 'tax', title: '부가세 준비', detail: '자료를 모았습니다' }, { id: 'order-promo', kind: 'work', title: '알릴 글', detail: '새 글' }] }, NOW);
  assert.deepEqual(items.map(i => [i.id, i.bot]), [['ops:c-tax', 'money'], ['ops:order-promo', 'mkt']]);
});

test('처음 할 일과 정해진 때의 줄: 점검 줄이 넘긴 설정은 그 줄의 봇, 업무 폴더와 처음 안내는 봇이 없다. 끝내지 못함과 다음 때 줄에는 표시가 붙는다', () => {
  assert.equal(setupBot('collect'), 'grant');
  assert.equal(setupBot('canon'), 'grant');
  assert.equal(setupBot('mail'), 'guest');
  assert.equal(setupBot('copy'), 'guest');
  assert.equal(setupBot('x', 'site'), 'guard');
  assert.equal(setupBot('ops-folder'), null);
  assert.equal(setupBot('firstrun'), null);
  const s = fromSetup({ setups: [{ key: 'site', setup: { title: '사이트 연결하기', line: '사이트 주소를 적습니다', open: { kind: 'room', key: 'site' } } }], opsNoFolder: true, firstrunDue: true });
  assert.deepEqual(s.map(i => [i.row, i.bot]), [['site', 'guard'], [null, null], [null, null]]);
  assert.deepEqual(s.slice(1).map(i => i.id), ['setup:ops-folder', 'setup:firstrun']);
  const bots = fromBots({ snap: { ok: true, open: true, ready: true, on: true, consent: 9, level: 2, rows: [{ no: 'n1', title: '공고 하나', deadline: day(3) }], failed: true, lastAt: new Date(NOW - HOUR).toISOString() } }, NOW);
  assert.ok(bots.every(i => i.bot === 'grant'));
  assert.deepEqual(bots.filter(i => i.failed).map(i => i.id), ['collect:bot-fail']);
  assert.equal(collectBot('contests'), 'grant');
  assert.equal(collectBot('market-demand'), 'mkt');
  // 계약을 어겨 낮춘 줄도 봇을 지킨다
  assert.deepEqual([degradeItem({ ...bots[0], title: '' }).bot, degradeItem({ id: 'check:biz', src: 'check', bot: 'grant', bots: ['mkt', 'grant'] }).bots], ['grant', ['mkt', 'grant']]);
});

/* ── 오늘 목록이 내는 봇마다의 수(4-2) ── */
test('봇마다의 수: 올린 줄(m), 괜찮은 줄(k), 읽지 못한 줄(miss), 실패 줄(failed). 합은 오늘 화면이 말하는 수다', () => {
  const { tally, scene } = buildTodayModel({
    check: {
      checkup: { visible: true, actions: {}, rows: [row('pc', 'ok'), row('backup', 'warn'), row('ai', 'idle', { unread: true })] },
      office: { visible: true, rows: [row('sns', 'warn'), row('biz', 'warn', { why: [{ c: 'competitors', n: 1, text: '경쟁사 변동 1곳', word: '변동 있음' }, { c: 'contests', n: 1, text: '마감 임박 1건', word: '마감 임박' }] })] },
      run: { stage: 'done', officeStarted: true }, officeTrust: true, unread: ['ai'],
    },
    queue: { queue: [{ key: 'quote:q1', say: '견적 문의', acts: [] }, { key: 'task:t1:manual', say: 'AI 직원 일', acts: [] }] },
    bots: { snap: { ok: true, open: true, ready: true, on: true, consent: 9, level: 2, rows: [], failed: true, lastAt: new Date(NOW - HOUR).toISOString() } },
    sched: { ranOnce: true }, now: NOW,
  });
  const pick = b => { const t = tally.bots[b]; return [t.m, t.k, t.miss, t.failed]; };
  assert.deepEqual(pick('guard'), [1, 1, 1, 0], '백업 줄, PC 괜찮음, AI 읽지 못함');
  assert.deepEqual(pick('mkt'), [2, 0, 0, 0], 'SNS 줄과 가게 업무 줄');
  assert.deepEqual(pick('grant'), [1, 0, 0, 1], '가게 업무 줄, 끝내지 못함 줄은 실패로만 센다');
  assert.deepEqual(pick('guest'), [1, 0, 0, 0], '견적 줄. AI 직원의 일은 봇이 없다');
  assert.deepEqual(tally.total, { now: 5, week: 1, fine: 1 });
  assert.deepEqual([tally.total.now, tally.total.week], [scene.count, scene.bands.week.n], '오늘 화면의 머리가 말하는 수와 같다');
  assert.ok(tally.bots.mkt.ids.some(x => x.id === 'check:biz'));
  // 장면 줄에는 친구가 실리고, 봇이 없는 줄은 솔리오 얼굴로 선다(얼굴과 번호가 섞이지 않게)
  const rows = [...scene.bands.setup.rows, ...scene.bands.now.rows];
  assert.equal(rows.find(r => r.id === 'check:biz').friend.nick, '비토');
  assert.equal(rows.find(r => r.id === 'queue:task-t1-manual' || r.id.startsWith('queue:task')).friend, SOLIO_FACE);
});

test('첫날 아직 점검하지 않은 줄은 읽지 못한 것으로 세지 않고, 읽지 못한 원천을 알린다', () => {
  const first = buildTodayModel({ check: { checkup: { visible: true, actions: {}, rows: [row('pc', 'idle', { unread: true })] } }, sched: { ranOnce: false }, now: NOW });
  assert.equal(first.tally.bots.guard.miss, 0);
  const failed = buildTodayModel({ ops: { state: 'failed' }, now: NOW });
  assert.deepEqual(failed.tally.failedSrc, ['ops']);
});

test('오늘은 넘기신 줄이 있으면 봇이 모두 괜찮다고 하지 않는다. 다음 날 줄이 다시 서면 그 줄을 말한다', () => {
  const check = { checkup: { visible: true, actions: {}, rows: [row('pc', 'warn'), row('backup', 'ok')] } }, open = buildTodayModel({ check, sched: { ranOnce: true }, now: NOW });
  const { id } = open.scene.bands.now.rows[0], press = buildTodayModel({ check, sched: { ranOnce: true }, ui: { sel: id }, now: NOW }).resolve(`act:${id}:skip`), ledger = ledgerMark(null, press.owner, press.fp, 'today', NOW);
  const said = (at, l) => { const m = buildTodayModel({ check, sched: { ranOnce: true }, ledger: l, now: at }), g = m.tally.bots.guard; return [[g.m, g.k, g.held], sayOf('guard', botState('guard', { tally: m.tally, guard: { ...GUARD, last: at - HOUR, next: at + HOUR }, now: at }))]; };
  assert.deepEqual(said(NOW, null), [[1, 1, 0], '오늘 목록에 1가지 올려 두었습니다.']);
  assert.deepEqual(said(NOW, ledger), [[0, 1, 1], '확인했습니다. 지금은 올릴 것이 없습니다.']);
  assert.deepEqual(said(NOW + 864e5, ledger)[0], [1, 1, 0]);
  assert.equal(sayOf('guard', botState('guard', { tally: T('guard', { k: 5 }), guard: GUARD, now: NOW })), '확인했습니다. 모두 괜찮습니다.');
});

/* ── 상태와 표정(4-3) ── */
const T = (b, t) => ({ bots: { [b]: { m: 0, k: 0, miss: 0, failed: 0, ids: [], ...t } }, total: { now: 0, fine: 0 }, failedSrc: [] });
const GUARD = { on: true, time: '23:00', lv: 0, next: NOW + 2 * HOUR, last: NOW - 22 * HOUR };
test('상태는 위에서부터: 일하는 중, 확인하지 못함, 확인할 것, 꺼짐, 쉬는 중, 끝냄', () => {
  assert.equal(botState('guard', { tally: T('guard', { m: 2 }), guard: GUARD, run: { bot: 'guard' }, now: NOW }).state, 'work');
  assert.equal(botState('guard', { tally: T('guard', { m: 2, miss: 1 }), guard: GUARD, now: NOW }).state, 'miss');
  assert.equal(botState('guard', { tally: T('guard', { m: 2 }), guard: GUARD, now: NOW }).state, 'check');
  assert.equal(botState('guard', { tally: T('guard', {}), guard: { ...GUARD, on: false }, now: NOW }).state, 'off');
  assert.equal(botState('design', { tally: T('design', {}), guard: GUARD, now: NOW }).state, 'off', '디자인 봇은 아직 정해진 일이 없다');
  assert.equal(botState('guard', { tally: T('guard', {}), guard: { ...GUARD, last: null }, now: NOW }).state, 'rest', '한 번도 돌지 않았으면 쉬는 중');
  const done = botState('guard', { tally: T('guard', {}), guard: GUARD, now: NOW });
  assert.equal(done.state, 'done');
  assert.equal(stateWord(done), '끝냄');
  assert.equal(stateWord({ state: 'off' }, 'design'), '연습 중', '디자인 봇은 꺼 둔 것이 아니라 아직 정해진 일이 없다');
  assert.equal(stateWord({ state: 'off' }, 'mkt'), '정해진 일 없음');
  assert.equal(stateWord(botState('guard', { tally: T('guard', { m: 3 }), guard: GUARD, now: NOW })), '확인할 것 3');
  const localGuard = { ...GUARD, next: LOCAL_EVENING + 2 * HOUR, last: null };
  assert.equal(stateWord(botState('guard', { tally: T('guard', {}), guard: localGuard, now: LOCAL_EVENING })), '오늘 밤 11시');
  // 읽지 못한 원천은 그 원천이 걸치는 봇을 확인하지 못함으로 만든다
  assert.equal(botState('money', { tally: { ...T('money', {}), failedSrc: ['ops'] }, guard: GUARD, now: NOW }).state, 'miss');
  assert.equal(botState('grant', { tally: { ...T('grant', {}), failedSrc: ['ops'] }, guard: GUARD, now: NOW }).state, 'miss', '공고 알림 업무 카드는 기획 봇의 줄이다(카본 검수 D3)');
  assert.equal(botState('guard', { tally: { ...T('guard', {}), failedSrc: ['ops'] }, guard: GUARD, now: NOW }).state, 'miss', '되풀이하는 할 일은 점검 봇의 줄이다');
  assert.equal(opsBot('work', 'day-job-20261222'), 'guard');
  assert.notEqual(botState('design', { tally: { ...T('design', {}), failedSrc: ['ops'] }, guard: GUARD, now: NOW }).state, 'miss', '가게 업무의 줄을 받지 않는 봇은 그대로다');
});

test('기획 봇: 지원사업 찾기의 미룸은 쉬는 중이고, 실패는 확인하지 못함, 도는 중은 일하는 중이다', () => {
  const g = { ok: true, open: true, on: true, level: 2, top: 3, next: new Date(NOW + 2 * HOUR).toISOString(), lastAt: new Date(NOW - HOUR).toISOString() };
  assert.equal(botState('grant', { tally: T('grant', {}), grant: g, now: NOW }).state, 'done');
  assert.equal(botState('grant', { tally: T('grant', {}), grant: { ...g, later: new Date(NOW + 9 * HOUR).toISOString() }, now: NOW }).state, 'rest');
  assert.equal(botState('grant', { tally: T('grant', {}), grant: { ...g, failed: true }, now: NOW }).state, 'miss');
  assert.equal(botState('grant', { tally: T('grant', {}), grant: { ...g, running: true }, now: NOW }).state, 'work');
  assert.equal(botState('grant', { tally: T('grant', {}), grant: { ...g, on: false }, now: NOW }).state, 'off');
});

test('표정: 일하는 중은 몰두(몽글과 유주는 기본), 확인할 것과 확인하지 못함은 놀람, 꺼짐과 쉬는 중은 졸림, 방금 끝냈으면 기쁨', () => {
  assert.equal(faceOf('guard', { state: 'work' }), 5);
  assert.equal(faceOf('guest', { state: 'work' }), 1);
  assert.equal(faceOf('money', { state: 'check' }), 3);
  assert.equal(faceOf('mkt', { state: 'miss' }), 3);
  assert.equal(faceOf('mkt', { state: 'off' }), 4);
  assert.equal(faceOf('design', { state: 'off' }), 1, '디자인 봇은 꺼 둔 것이 아니라 아직 정해진 일이 없어 깨어 있다');
  assert.equal(faceOf('grant', { state: 'rest' }), 4);
  assert.equal(faceOf('guard', { state: 'done', just: true }), 2);
  assert.equal(faceOf('guard', { state: 'done', just: false }), 1);
  // 업무 강도를 막 바꾼 봇은 6초 동안 그 강도의 표정과 대답이다
  const say = { b: 'guard', v: 2, at: NOW - 1000 };
  assert.equal(faceOf('guard', { state: 'done' }, say, NOW), PAL.guard.lv[2]);
  assert.equal(faceOf('guard', { state: 'done' }, say, NOW + SAY_MS), 1);
  assert.match(sayOf('guard', { state: 'done' }, say, { time: '23:00', now: NOW }), /한 시간마다/);
  assert.match(sayOf('guard', { state: 'done' }, { ...say, v: 0 }, { time: '21:30', now: NOW }), /밤 9시 30분/);
  assert.ok(JUST_MS > 0);
});

/* ── 업무 강도(6절) ── */
test('점검 봇의 강도 칸은 정한 시각으로 말하고, 매일 점검이 꺼지면 켜는 단추와 함께 잠근다', () => {
  assert.deepEqual([0, 1, 2].map(v => guardWhen(v, '23:00')), ['매일 밤 11시', '밤 11시와 켤 때', '밤 11시와 한 시간마다']);
  const on = levelOf('guard', { guard: { on: true, time: '07:00', lv: 1 } });
  assert.equal(on.cur, 1);
  assert.equal(on.locked, null);
  assert.deepEqual(on.cells.map(c => c.when), ['매일 오전 7시', '오전 7시와 켤 때', '오전 7시와 한 시간마다']);
  const off = levelOf('guard', { guard: { on: false, time: '23:00', lv: 2 } });
  assert.equal(off.locked.act.go, 'settings');
  assert.ok(off.cells.every(c => !c.can));
});

test('기획 봇의 강도 칸: 받기 전, 실패, 열리지 않음, 켜지 않음을 나눠 잠그고, 요금제의 끝을 넘는 칸은 고르지 못한다', () => {
  assert.equal(levelOf('grant', { grant: null }).locked.why, '확인하는 중입니다.');
  assert.equal(levelOf('grant', { grant: { ok: false } }).locked.why, '지금은 불러오지 못했습니다.');
  assert.equal(levelOf('grant', { grant: { ok: true, known: false } }).locked.why, '확인하는 중입니다.');
  assert.equal(levelOf('grant', { grant: { ok: true, known: true, open: false } }).locked.why, '아직 이 계정에서 쓸 수 없습니다.');
  const off = levelOf('grant', { grant: { ok: true, known: true, open: true, on: false } });
  assert.equal(off.locked.act.go, 'setup');
  const two = levelOf('grant', { grant: { ok: true, known: true, open: true, on: true, level: 2, top: 2 }, tz: -540 });
  assert.equal(two.cur, 1);
  assert.deepEqual(two.cells.map(c => c.can), [true, true, false]);
  assert.equal(two.cells[2].why, '지금 요금제에서는 중까지 고르실 수 있습니다.', '「여기까지」 대신 요금제의 끝 칸 이름을 말한다(카본 검수 D4)');
  assert.equal(two.cells[1].when, '매일 밤 11시', '한국 시각인 PC에는 꼬리를 달지 않는다');
  assert.match(levelOf('grant', { grant: { ok: true, known: true, open: true, on: true, level: 1, top: 1 }, tz: 0 }).cells[0].when, /^한국 시각으로 /);
  const lowered = levelOf('grant', { grant: { ok: true, known: true, open: true, on: true, want: 3, level: 1, top: 1 }, tz: -540 });
  assert.equal(lowered.cur, 0);
  assert.equal(lowered.note, '요금제를 바꿔 지금은 하까지 돕니다. 요금제가 다시 오르면 고르신 칸으로 돌아갑니다.');
  for (const b of ['guest', 'money', 'mkt', 'design']) assert.ok(levelOf(b).locked, `${b}는 판 1에서 잠근다`);
  assert.match(levelOf('mkt').locked.why, /^정해진 때에 하는 일이 생기면/);
  assert.match(levelOf('mkt', { busy: true }).locked.why, /^정해진 때에 알아서 일합니다/, '이미 정해진 때에 일하는 봇에게 아직 일이 없다고 말하지 않는다');
  assert.match(levelOf('grant', { grant: { ok: true, known: true, open: false }, busy: true }).locked.why, /^정해진 때에 알아서 일합니다/, '매일 점검으로 일하는 기획 봇을 쓸 수 없는 봇처럼 말하지 않는다');
});

/* ── 일지(4-4) ── */
test('일지 장부: 7일, 120줄, 미래와 모르는 봇은 버리고, 같은 봇과 종류와 끝 시각은 한 번만 적는다', () => {
  let l = officeLedgerRead(null, NOW);
  l = officeLedgerAdd(l, { b: 'guard', at: NOW - HOUR, k: 'check', n: 2 }, NOW);
  l = officeLedgerAdd(l, { b: 'guard', at: NOW - HOUR, k: 'check', n: 2 }, NOW);
  assert.equal(l.rows.length, 1);
  l = officeLedgerAdd(l, { b: 'nope', at: NOW - HOUR, k: 'check', n: 1 }, NOW);
  l = officeLedgerAdd(l, { b: 'guard', at: NOW + HOUR, k: 'check', n: 1 }, NOW);
  l = officeLedgerAdd(l, { b: 'guard', at: NOW - OFFICE_KEEP_MS, k: 'check', n: 1 }, NOW);
  l = officeLedgerAdd(l, { b: 'guard', at: NOW - HOUR, k: 'secret', n: 1 }, NOW);
  assert.equal(l.rows.length, 1);
  for (let i = 0; i < 200; i++) l = officeLedgerAdd(l, { b: 'grant', at: NOW - i * MIN - 1, k: 'grant', n: i }, NOW);
  assert.equal(l.rows.length, OFFICE_MAX);
  assert.deepEqual(Object.keys(l.rows[0]).sort(), ['at', 'b', 'k', 'n'], '글은 적지 않는다');
  assert.deepEqual(officeLedgerRead('{깨짐', NOW), { v: 1, rows: [] });
});

test('일지: 장부와 알림 기록을 합쳐 새것부터 날로 묶고, 봇에 걸리지 않는 알림은 서지 않는다', () => {
  const ledger = { rows: [{ b: 'guard', at: LOCAL_EVENING - HOUR, k: 'check', n: 2 }, { b: 'grant', at: LOCAL_EVENING - 2 * HOUR, k: 'grant', n: 1 }, { b: 'guard', at: LOCAL_EVENING - 26 * HOUR, k: 'lv', n: 2, p: 0 }] };
  const inbox = [{ key: 'bk:look', at: LOCAL_EVENING - 30 * MIN, say: '업무 백업에 확인할 일이 생겼습니다.', fresh: true }, { key: 'news:1', at: LOCAL_EVENING - 10 * MIN, say: 'AI 직원이 일을 끝냈습니다.', fresh: true }];
  const g = journalOf('guard', { ledger, inbox, time: '23:00', now: LOCAL_EVENING });
  assert.deepEqual(g.map(x => x.day), ['오늘', '어제']);
  assert.deepEqual(g[0].rows.map(r => r.text), ['업무 백업에 확인할 일이 생겼습니다.', '매일 점검에서 살폈습니다. 오늘 목록에 2가지를 올렸습니다.']);
  assert.equal(g[0].rows[0].inbox, 'bk:look');
  assert.equal(g[1].rows[0].text, '업무 강도를 하에서 상으로 올렸습니다.');
  assert.equal(inboxBot('news:1'), null);
  assert.equal(journalOf('grant', { ledger, inbox, now: LOCAL_EVENING })[0].rows[0].text, '새 지원사업 공고를 찾아봤습니다. 오늘 목록에 1가지를 올렸습니다.');
});

/* ── 사무실 장면(4-1) ── */
test('사무실 장면: 머리는 지금 오늘 목록에 있는 봇의 일을 말하고, 처음에는 확인할 것이 가장 많은 봇을 고른다', () => {
  const tally = { bots: Object.fromEntries(BOT_ORDER.map(b => [b, { m: 0, k: 0, miss: 0, failed: 0, ids: [] }])), total: { now: 3, fine: 5 }, failedSrc: [] };
  tally.bots.mkt.m = 2; tally.bots.mkt.ids = [{ id: 'check:sns', title: 'SNS 확인하기' }, { id: 'ops:order-promo', title: '알릴 글' }];
  tally.bots.guest.m = 1;
  const s = officeScene({ tally, guard: GUARD, now: NOW });
  assert.equal(s.head, '오늘 하실 일 3가지를 올려 두었습니다');
  assert.deepEqual(s.stats.map(x => [x.label, x.n]), [['오늘 하실 일', 3], ['이번 주 안에', 0], ['괜찮은 것', 5]]);
  // 오늘 것은 없고 이번 주 것만 있으면 그대로 말한다
  const week = officeScene({ tally: { ...tally, total: { now: 0, week: 2, fine: 5 } }, guard: GUARD, now: NOW });
  assert.deepEqual([week.head, week.listed], ['이번 주 안에 하실 일 2가지를 올려 두었습니다', 2]);
  assert.equal(s.sel, 'mkt');
  assert.deepEqual(s.rows.map(r => r.bot), BOT_ORDER);
  assert.equal(s.rows.find(r => r.bot === 'mkt').word, '확인할 것 2');
  assert.equal(s.detail.did, '오늘 목록에 2가지가 있습니다.');
  assert.deepEqual(s.detail.listed.map(x => x.id), ['check:sns', 'ops:order-promo']);
  assert.equal(s.detail.pub, BOTS.mkt.pub, '개발판 목록을 받지 않으면 넓은 한 줄만 보인다');
  assert.equal(s.detail.dev, null);
  assert.equal(officeScene({ now: NOW }).head, '불러오는 중입니다');
});

test('수는 지금 상태를 말한다: 줄을 넘기면 바로 줄고, 0이면 숫자 문장이 서지 않으며, 끝난 회차가 있으면 올린 일이 없다고, 없으면 아직 확인한 것이 없다고 말한다', () => {
  const zero = { bots: Object.fromEntries(BOT_ORDER.map(b => [b, { m: 0, k: 0, miss: 0, failed: 0, ids: [] }])), total: { now: 0, fine: 0 }, failedSrc: [] };
  const ran = officeScene({ tally: zero, guard: GUARD, ui: { sel: 'guard' }, now: NOW });
  assert.equal(ran.head, '지금 오늘 목록에 올린 일이 없습니다');
  assert.equal(ran.detail.did, '지금 오늘 목록에 올린 일은 없습니다.');
  const never = officeScene({ tally: zero, guard: { ...GUARD, last: null }, ui: { sel: 'guard' }, now: NOW });
  assert.equal(never.head, '아직 확인한 것이 없습니다');
  assert.equal(never.detail.did, '아직 이 가게에서 한 일이 없습니다.');
  // 지원사업 찾기가 맞는 것 없이 끝난 직후에도 0가지 문장이 서지 않는다
  const grant = { ok: true, known: true, open: true, on: true, level: 2, top: 2, lastAt: new Date(NOW - MIN).toISOString(), next: new Date(NOW + HOUR).toISOString() };
  const g = officeScene({ tally: zero, guard: { on: false }, grant, ui: { sel: 'grant' }, now: NOW });
  assert.equal(g.head, '지금 오늘 목록에 올린 일이 없습니다');
  assert.doesNotMatch(`${g.head} ${g.detail.did}`, /0가지/);
  // 괜찮은 것만 있으면 지금 괜찮다고 말한다
  const fine = { ...zero, bots: { ...zero.bots, guard: { m: 0, k: 3, miss: 0, failed: 0, ids: [] } }, total: { now: 0, fine: 3 } };
  assert.equal(officeScene({ tally: fine, guard: GUARD, ui: { sel: 'guard' }, now: NOW }).detail.did, '3가지는 괜찮습니다. 오늘 목록에 올린 일은 없습니다.');
  // 공고 둘 가운데 하나를 넘기면 지금 있는 수가 하나 준다. 지난 일을 센 글이 아니라 줄어드는 것이 맞다
  const two = { ...zero, bots: { ...zero.bots, grant: { m: 2, k: 0, miss: 0, failed: 0, ids: [] } }, total: { now: 2, fine: 0 } };
  const one = { ...zero, bots: { ...zero.bots, grant: { m: 1, k: 0, miss: 0, failed: 0, ids: [] } }, total: { now: 1, fine: 0 } };
  const said = t => { const x = officeScene({ tally: t, guard: GUARD, grant, ui: { sel: 'grant' }, now: NOW }); return [x.head, x.detail.did]; };
  assert.deepEqual(said(two), ['오늘 하실 일 2가지를 올려 두었습니다', '오늘 목록에 2가지가 있습니다.']);
  assert.deepEqual(said(one), ['오늘 하실 일 1가지를 올려 두었습니다', '오늘 목록에 1가지가 있습니다.']);
  for (const t of [two, one, fine, zero]) for (const w of said(t)) assert.doesNotMatch(w, /확인했습니다|올렸습니다/, w);
});

test('일지: 그 봇의 줄을 하나도 읽지 못한 회차는 살폈다가 아니라 다 확인하지 못했다로 선다', () => {
  const ledger = { rows: [{ b: 'mkt', at: NOW - HOUR, k: 'check-fail', n: 0 }, { b: 'guard', at: NOW - 2 * HOUR, k: 'extra-fail', n: 0 }] };
  assert.equal(journalOf('mkt', { ledger, now: NOW })[0].rows[0].text, '매일 점검에서 다 확인하지 못했습니다. 다음 회차에 다시 봅니다.');
  assert.equal(journalOf('guard', { ledger, now: NOW })[0].rows[0].text, '더 자주 하는 점검에서 다 확인하지 못했습니다. 다음 회차에 다시 봅니다.');
});

test('개발판 목록은 받았을 때만 자세히에 서고, 「출시판으로 보기」를 켜면 다시 가린다', () => {
  const dev = { bots: { guest: { job: '개발판 한 줄', reads: ['가게 이름'], sees: '보는 곳', caps: [{ name: '기능 하나', when: '매일', where: '오늘' }], lv: ['하 문장', '중 문장', '상 문장'] } } };
  const s = officeScene({ dev, ui: { sel: 'guest' }, now: NOW });
  assert.equal(s.detail.pub, '개발판 한 줄');
  assert.deepEqual(s.detail.dev.caps.map(c => c.name), ['기능 하나']);
  assert.equal(s.detail.level.cells[1].do, '중 문장');
  assert.equal(s.canRelease, true);
  const rel = officeScene({ dev, ui: { sel: 'guest', release: true }, now: NOW });
  assert.equal(rel.detail.pub, BOTS.guest.pub);
  assert.equal(rel.detail.dev, null);
  assert.ok(rel.detail.level.cells.every(c => c.do === ''));
});

/* 카본 검수 D1: 매일 점검을 꺼 둔 뒤에도 지난 회차와 일지가 남았으면 아직 한 일이 없다고 말하지 않는다 */
test('a daily check that ran before it was turned off, a journal line or a fine finding still counts as work done; the design bot is not part of the daily check', () => {
  const zero = { bots: Object.fromEntries(BOT_ORDER.map(b => [b, { m: 0, k: 0, miss: 0, failed: 0, ids: [] }])), total: { now: 0, fine: 0 }, failedSrc: [] };
  const off = { on: false, time: '23:00', lv: 0, next: null, last: NOW - 3 * HOUR };
  const s = officeScene({ tally: zero, guard: off, ui: { sel: 'guard' }, now: NOW });
  assert.equal(s.head, '지금 오늘 목록에 올린 일이 없습니다');
  assert.equal(s.detail.did, '지금 오늘 목록에 올린 일은 없습니다.');
  assert.equal(officeScene({ tally: zero, guard: off, ui: { sel: 'design' }, now: NOW }).detail.did, '아직 이 가게에서 한 일이 없습니다.', '꾸미기 봇은 매일 점검에 들지 않는다');
  // 매일 점검의 때가 없어도 일지에 적은 일이 있으면 한 일이 있다. 강도를 바꾼 줄은 한 일이 아니다
  const never = { on: false, time: '23:00', lv: 0, next: null, last: null };
  const lvOnly = { rows: [{ b: 'mkt', at: NOW - HOUR, k: 'lv', n: 1, p: 0 }] };
  assert.equal(officeScene({ tally: zero, guard: never, ledger: lvOnly, ui: { sel: 'mkt' }, now: NOW }).head, '아직 확인한 것이 없습니다');
  const worked = { rows: [{ b: 'mkt', at: NOW - HOUR, k: 'collect', n: 0 }] };
  const w = officeScene({ tally: zero, guard: never, ledger: worked, ui: { sel: 'mkt' }, now: NOW });
  assert.deepEqual([w.head, w.detail.did], ['지금 오늘 목록에 올린 일이 없습니다', '지금 오늘 목록에 올린 일은 없습니다.']);
  // 괜찮다고 본 것이 있으면 확인한 것이다
  assert.equal(officeScene({ tally: { ...zero, total: { now: 0, fine: 2 } }, guard: never, now: NOW }).head, '지금 오늘 목록에 올린 일이 없습니다');
});

/* 카본 검수 D3: 원천을 못 읽은 봇은 끝냈다고 말하지 않는다. 원천마다 줄을 받을 수 있는 봇이 모두 걸린다 */
test('a source that could not be read marks every bot it can feed, and an unreadable grant or collect board is a miss, not done', () => {
  const T = (failedSrc) => ({ bots: Object.fromEntries(BOT_ORDER.map(b => [b, { m: 0, k: 0, miss: 0, failed: 0, ids: [] }])), total: { now: 0, fine: 0 }, failedSrc });
  const st = (b, ctx) => botState(b, { guard: GUARD, now: NOW, ...ctx }).state;
  assert.equal(st('mkt', { tally: T([]) }), 'done', '읽은 원천뿐이면 끝냈다');
  assert.equal(st('mkt', { tally: T(['queue']) }), 'miss', '경쟁사 카드는 마케팅 봇의 줄이다');
  assert.equal(st('grant', { tally: T(['ops']) }), 'miss', '공고 알림 업무 카드는 기획 봇의 줄이다');
  assert.equal(st('mkt', { tally: T(['collect']) }), 'miss', '경쟁사와 시장 수요 자료는 마케팅 봇의 줄이다');
  assert.equal(st('design', { tally: T(['queue', 'ops', 'collect', 'setup']) }), 'off', '꾸미기 봇은 어느 원천의 줄도 받지 않는다');
  // 판을 읽지 못했으면 끝냈다고 하지 않는다
  const done = { ...GUARD, last: NOW - 10 * MIN };
  assert.equal(st('grant', { tally: T([]), guard: done }), 'done');
  assert.equal(st('grant', { tally: T([]), guard: done, grant: { ok: false } }), 'miss');
  assert.equal(st('mkt', { tally: T([]), guard: done, collect: { ok: false } }), 'miss');
  assert.equal(st('money', { tally: T([]), guard: done, collect: { ok: false }, grant: { ok: false } }), 'done', '회계 봇은 두 판에 걸리지 않는다');
});

/* 카본 검수 D5, D6: 0인 때는 끝낸 때가 아니고, 서머타임이 바뀌는 날도 어제는 어제이며, 시계보다 앞선 알림은 일지에 들지 않는다 */
test('a zero time is not a finish time, yesterday stays yesterday across a daylight saving change, and an alert from the future is not in the journal', () => {
  const z = botState('guard', { guard: { on: true, time: '23:00', lv: 0, next: NOW + HOUR, last: 0 }, now: NOW });
  assert.deepEqual([z.last, z.state], [null, 'rest']);
  const s = officeScene({ guard: { on: true, time: '23:00', lv: 0, next: NOW + HOUR, last: 0 }, tally: { bots: {}, total: { now: 0, fine: 0 }, failedSrc: [] }, ui: { sel: 'guard' }, now: NOW });
  assert.doesNotMatch(s.detail.stateLine, /^에 /);
  const tz = process.env.TZ;
  try {
    process.env.TZ = 'America/New_York';
    // 2027년 3월 14일 새벽 2시에 한 시간이 당겨져 그날은 23시간이다. 14일 낮의 일은 15일 낮에서 어제다
    const now = Date.parse('2027-03-15T12:00:00-04:00'), at = Date.parse('2027-03-14T12:00:00-04:00');
    assert.equal(journalOf('guard', { ledger: { rows: [{ b: 'guard', at, k: 'check', n: 0 }] }, now })[0].day, '어제');
  } finally {
    if (tz === undefined) delete process.env.TZ; else process.env.TZ = tz;
  }
  const ahead = [{ key: 'ver:9.9.9', at: NOW + 2 * HOUR, say: '앞선 때의 알림', fresh: true }, { key: 'ver:9.9.8', at: NOW - HOUR, say: '지난 알림', fresh: false }];
  assert.deepEqual(journalOf('guard', { inbox: ahead, now: NOW }).flatMap(g => g.rows.map(r => r.text)), ['지난 알림']);
});

/* 카본 검수 D2: 매일 점검이 꺼져 있어도 낮춘 상의 칸은 세 시간마다라고 적는다 */
test('the lowered high cell says every three hours also while the daily check is off', () => {
  const L = levelOf('guard', { guard: { on: false, time: '23:00', lv: 2, slow: true } });
  assert.match(L.cells[2].when, /세 시간마다/);
  assert.match(levelOf('guard', { guard: { on: false, time: '23:00', lv: 2 } }).cells[2].when, /한 시간마다/);
});

test('오른쪽 클릭 메뉴는 그 봇이 오늘 목록에 올린 첫 줄을 안다. 올린 일이 없거나 이름 없는 줄뿐이면 비우고, 자세히의 올린 일과 같은 줄을 본다(4-1)', () => {
  const bots = Object.fromEntries(BOT_ORDER.map(b => [b, { m: 0, k: 0, miss: 0, failed: 0, ids: [] }]));
  const at = ids => officeScene({ tally: { bots: { ...bots, grant: { m: ids.length, k: 0, miss: 0, failed: 0, ids } }, total: { now: ids.length, fine: 0 }, failedSrc: [] }, guard: GUARD, ui: { sel: 'grant', menu: 'grant' }, now: NOW });
  const s = at([{ id: 'r1', title: '공고 하나' }, { id: 'r2', title: '공고 둘' }]);
  assert.equal(s.menu.first, 'r1');
  assert.deepEqual(s.detail.listed.map(x => x.id), ['r1', 'r2']);
  const bare = at([null, { id: '', title: '이름만' }, { id: 'r3', title: '' }]);
  assert.equal(bare.menu.first, null, '쓸 수 있는 줄이 없으면 메뉴에 서지 않는다');
  assert.deepEqual(bare.detail.listed, []);
  assert.equal(officeScene({ guard: GUARD, ui: { sel: 'grant', menu: 'guard' }, now: NOW }).menu.first, null, '오늘 목록을 아직 못 읽었으면 비운다');
});
test('사무실 CSS: 키보드 초점은 어디서나 보이고 잘리지 않으며, 업무 강도 칸의 글은 트랙 위에서 읽힌다(카본 검수 F1에서 F6)', () => {
  const css = read('renderer/solio-office.css'), places = read('renderer/solio-places.css');
  const rule = (src, sel) => { const i = src.indexOf(sel + '{'); assert.ok(i >= 0, `${sel} 규칙이 있다`); return src.slice(i + sel.length + 1, src.indexOf('}', i)); };
  assert.match(rule(css, '#portal-entry .room-more .of .o-row:focus-visible'), /outline-offset:-2px/, '목록 줄의 초점 테두리는 안쪽에 그려 좁은 판에서도 잘리지 않는다');
  assert.match(rule(css, '#portal-entry .room-more .of .of-undo:focus-visible'), /outline-color:var\(--of-on-fill\)/, '되돌리기 단추의 초점 테두리는 알림 바탕과 반대 색이다');
  const mi = rule(css, '#portal-entry .room-more .of .of-mi:focus-visible');
  assert.match(mi, /outline:2px solid var\(--of-ink\)/, '메뉴 칸의 초점이 보인다');
  assert.match(rule(places, '#portal-entry .sh-lnk:focus-visible'), /outline-offset:-2px/, '가게 화면의 작은 단추도 초점 테두리가 칸 안에 든다');
  assert.doesNotMatch(css, /\.say\{grid-column/, '말풍선에 듣지 않는 격자 자리를 주지 않는다');
  // 업무 강도 칸의 글: 트랙의 가장 밝거나 짙은 곳 위에서도 4.5:1, 고를 수 없는 칸은 흐리되 3:1을 넘는다
  const lum = hex => { const c = hex.match(/[0-9a-f]{2}/gi).map(h => parseInt(h, 16) / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const mix = (fg, bg, a) => '#' + [0, 1, 2].map(i => Math.round(parseInt(fg.slice(1 + 2 * i, 3 + 2 * i), 16) * a + parseInt(bg.slice(1 + 2 * i, 3 + 2 * i), 16) * (1 - a)).toString(16).padStart(2, '0')).join('');
  const lv = [...css.matchAll(/--of-lv:(#[0-9a-f]{6})/gi)].map(m => m[1]);
  assert.equal(lv.length, 2, '어두운 판과 밝은 판의 칸 글자색');
  const [dark, light] = [['#202020', lv[0]], ['#e7e7e7', lv[1]]];
  assert.ok(ratio(dark[1], dark[0]) >= 4.5, `어두운 판 칸 글자 ${dark[1]}: ${ratio(dark[1], dark[0]).toFixed(2)}`);
  assert.ok(ratio(light[1], light[0]) >= 4.5, `밝은 판 칸 글자 ${light[1]}: ${ratio(light[1], light[0]).toFixed(2)}`);
  const op = Number((css.match(/\.locked\{opacity:([\d.]+)\}/) || [])[1]);
  for (const [bg, fg] of [dark, light]) assert.ok(ratio(mix(fg, bg, op), bg) >= 3, `막힌 칸 ${fg} 흐림 ${op}: ${ratio(mix(fg, bg, op), bg).toFixed(2)}`);
});
test('좁은 판에서는 J와 K가 꺼지므로 단축키 안내 줄을 두지 않고 그 자리를 목록에 준다', () => {
  const css = read('renderer/solio-office.css');
  assert.ok(css.includes('#portal-entry .room-more .of[data-narrow] .of-foot{display:none}'), '좁은 판의 안내 줄을 감춘다');
  assert.ok(css.includes('#portal-entry .room-more .of[data-narrow]{grid-template-rows:minmax(0,1fr)}'), '안내 줄 자리를 비워 두지 않는다');
});
test('화면 글에는 가운뎃점과 줄표가 없다', () => {
  for (const t of allOfficeStrings()) assert.doesNotMatch(t, /[·—–]/, t);
  const s = officeScene({ guard: GUARD, now: NOW });
  for (const r of s.rows) assert.doesNotMatch(`${r.say} ${r.word}`, /[·—–]/);
});

/* ── Fable 최종 검수 ── */
test('사무실: 점검 봇을 상으로 두어도 다른 봇의 다음 때는 정한 시각 회차이고, 더하는 회차의 때는 점검 봇만 말한다(Fable 검수 F2)', () => {
  const slot = NOW + 2 * HOUR, extra = NOW + 41 * MIN;
  const guard = { on: true, time: '23:00', lv: 2, next: extra, slotNext: slot, last: NOW - 22 * HOUR, extraLast: NOW - 19 * MIN };
  assert.equal(botState('guard', { guard, now: NOW }).next, extra);
  for (const b of ['guest', 'money', 'mkt', 'grant']) assert.equal(botState(b, { guard, now: NOW }).next, slot, b);
  // 정한 시각 회차의 다음 때를 따로 주지 않는 호출은 next를 그대로 쓴다
  const { slotNext, ...old } = guard;
  assert.equal(slotNext, slot);
  assert.equal(botState('guest', { guard: old, now: NOW }).next, extra);
  // 곧 도는 회차라 정한 시각을 말하지 않으면 다른 봇도 다음 때를 말하지 않는다
  assert.equal(botState('money', { guard: { ...guard, slotNext: null }, now: NOW }).next, null);
});

test('사무실: 일지 구역의 이름은 안에 드는 지난 7일의 줄과 맞는다(Fable 검수 F6)', () => {
  assert.equal(OFFICE_TEXT.journal, '일지');
  assert.equal(OFFICE_TEXT.journalSub, '지난 7일');
});
