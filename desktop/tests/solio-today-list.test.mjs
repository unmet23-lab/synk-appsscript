// 솔리오 「오늘」 한 목록의 순수 셈(renderer/solio-today-list.mjs).
// docs/SHIFT/솔리오_오늘_한목록_구현설계_20261215.md 3절과 8절 「단위」. 매일 점검 셈은 solio-today-schedule.test.mjs, 지키는 시험은 solio-today-entry.test.mjs에 있다. 자료는 모두 합성이다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  TODAY_SOURCES, LIST_BANDS, ITEM_ID, TITLE_MAX, ACTS_MAX, LEDGER_DAYS, LEDGER_MAX, COPY_GUARD_MS, CANON_FIELDS, canonFillOf,
  placeWords, hashText, safeKey, cutTitle, dayWords, validateItem, degradeItem, rememberCheck, keptVerdicts, KEPT_ROWS, UNSET_WORDS, fromCheck, CHECK_SAY, queueFp, fromQueue, doneForQueue,
  opsFp, fromOps, fromCollect, fromSetup, mailOff, ledgerOf, ledgerPrune, ledgerMark, ledgerDrop, listHead, busyKey, textKey, buildTodayModel, buildTodayList, nextAfter,
} from '../renderer/solio-today-list.mjs';
import { TODAY_CTA, TODAY_PICK_ORDER } from '../renderer/solio-today-oneclick.mjs';
import { solioQueue, solioTodoItems } from '../renderer/solio-queue.mjs';
import { collectConsent, COLLECT_TEXT } from '../renderer/solio-collect-model.mjs';

const NOW = Date.parse('2026-12-15T10:00:00+09:00');
/* 서울 날짜로 오늘에서 n일 뒤 */
const day = n => new Date(NOW + 9 * 3600e3 + n * 864e5).toISOString().slice(0, 10);
const WORD = { ok: '양호', warn: '확인 필요', idle: '확인 전', run: '최신화 중', off: '열리지 않음' };
const row = (key, tone, extra = {}) => ({ key, tone, word: WORD[tone], value: '', unit: '', line: `${key} 줄`, title: `${key} 제목`, open: { kind: 'room', key }, checked: false, result: null, why: [], ...extra });
const checkup = (...rows) => ({ visible: true, actions: {}, rows });
const office = (...rows) => ({ visible: true, rows });
const ids = list => list.map(i => i.id);
const acts = item => item.detail.acts.map(a => `${a.id}:${a.kind}${a.go ? ':go' : ''}`);
const FIVE = ['하나', '둘', '셋', '넷', '다섯'].map((label, i) => ({ id: 'c' + i, label }));

/* ── ① 점검 결과 ── */
test('점검: 경고 줄 하나는 고칠 동작이 노랗고 여는 곳이 따르는 줄이 된다', () => {
  const { items, rows } = fromCheck({
    checkup: checkup(row('backup', 'warn', { word: '확인 필요', line: '7일 넘게 백업하지 않았습니다', value: '3', unit: '개 폴더' })),
    fixes: { backup: { id: 'start', label: '백업 시작', note: '백업 폴더를 고르면 시작합니다' } },
  });
  assert.deepEqual(ids(items), ['check:backup']);
  const it = items[0];
  assert.equal(it.band, 'now');
  assert.equal(it.rank, 600 + TODAY_PICK_ORDER.indexOf('backup'));
  assert.equal(it.title, '업무 파일 백업 확인하기');
  assert.equal(it.line, '7일 넘게 백업하지 않았습니다.', '문장으로 끝난 글에는 마침표를 찍는다');
  assert.equal(it.meta, '', '지키는 폴더의 수는 할 일의 까닭이 아니다');
  assert.deepEqual(it.detail.table, [['지키는 폴더', '3개']]);
  assert.deepEqual(acts(it), ['fix:do:go', 'open:open']);
  assert.deepEqual(it.detail.acts[0].run, { fix: { key: 'backup', id: 'start' } });
  assert.equal(it.detail.acts[1].label, '백업 열기');
  assert.equal(it.detail.note, '백업 폴더를 고르면 시작합니다');
  assert.equal(rows[0].kind, 'item');
  assert.deepEqual(validateItem(it), []);
});

test('점검: 고칠 동작이 없으면 여는 곳이 노랗고, 실패한 고침은 실패 때 여는 곳을 더한다', () => {
  const plain = fromCheck({ checkup: checkup(row('pc', 'warn')) }).items[0];
  assert.deepEqual(acts(plain), ['open:open:go']);
  const failed = fromCheck({ checkup: checkup(row('pc', 'warn')), fixes: { pc: { id: 'clean', label: '정리하기', fail: true, failOpen: { kind: 'aside', key: 'pc' }, failLabel: 'PC 진단 보기' } } }).items[0];
  assert.deepEqual(acts(failed), ['fix:do:go', 'failopen:open', 'open:open']);
  assert.equal(failed.detail.fail, true);
});

test('점검: 백업 일감이 대기열이나 미룸에 있으면 백업 줄은 서지 않고 조건이 간 곳을 남긴다', () => {
  const live = fromCheck({ checkup: checkup(row('backup', 'warn')), queue: { queue: [{ key: 'backup:x' }] } });
  assert.equal(live.items.length, 0);
  assert.deepEqual([live.rows[0].kind, live.rows[0].held], ['covered', 'list']);
  const later = fromCheck({ checkup: checkup(row('backup', 'warn')), queue: { queue: [], later: [{ key: 'backup:y' }] } });
  assert.equal(later.items.length, 0);
  assert.deepEqual([later.rows[0].kind, later.rows[0].held], ['covered', 'later']);
});

test('점검: 구독 일감이 선 서비스의 재로그인만 빼고, 남은 조건으로 낱말과 둘째 줄을 다시 짓는다', () => {
  const why = [{ c: 'linked', info: true, text: '연결한 서비스 2곳' }, { c: 'relogin', svc: 'claude', text: 'Claude 다시 로그인 필요', word: '다시 로그인' }, { c: 'low', text: 'Codex 사용량 적음', word: '사용량 적음' }];
  const ai = row('ai', 'warn', { word: '다시 로그인', line: '연결한 서비스 2곳, Claude 다시 로그인 필요, Codex 사용량 적음', value: '2', unit: '곳', why });
  const kept = fromCheck({ checkup: checkup(ai), queue: { queue: [{ key: 'login:x', svc: 'claude' }] } });
  assert.equal(kept.items.length, 1);
  assert.equal(kept.items[0].title, 'AI 구독과 비용 사용량 적음', '이름을 정하지 않은 낱말은 줄 이름과 낱말로 선다');
  assert.equal(kept.items[0].line, 'Codex 사용량 적음', '둘째 줄은 까닭만 말한다');
  assert.deepEqual(kept.items[0].detail.facts, ['연결한 서비스 2곳'], '함께 확인한 것은 자세히의 「확인한 내용」에 선다');
  assert.equal(kept.items[0].meta, '', '조건이 바뀌면 줄의 값은 쓰지 않는다');
  // 다른 서비스의 로그인 일감은 이 조건을 덮지 않는다
  const other = fromCheck({ checkup: checkup(ai), queue: { queue: [{ key: 'login:gemini', svc: 'gemini' }] } });
  assert.equal(other.items[0].title, 'AI 구독과 비용 다시 로그인');
  // 조건이 모두 일감으로 가면 줄은 서지 않는다. 미룸에만 있으면 간 곳은 later
  const only = row('ai', 'warn', { why: [why[0], why[1]] });
  const gone = fromCheck({ checkup: checkup(only), queue: { queue: [], later: [{ key: 'login:claude' }] } });
  assert.equal(gone.items.length, 0);
  assert.deepEqual([gone.rows[0].kind, gone.rows[0].held], ['covered', 'later']);
  const goneLive = fromCheck({ checkup: checkup(only), queue: { queue: [{ key: 'login:claude' }] } });
  assert.deepEqual([goneLive.rows[0].kind, goneLive.rows[0].held], ['covered', 'list']);
});

test('점검: 줄에는 까닭만, 자세히에는 잰 숫자와 함께 확인한 것이 선다', () => {
  const bars = { kind: 'bars', items: [{ name: 'Codex', pct: 12 }, { name: 'Claude', pct: 64.4 }, { name: 'Gemini', pct: null }, { name: 'Higgsfield', pct: null, credit: true, credits: 1400 }, { name: 'GPT', pct: 3, relogin: true }] };
  const why = [{ c: 'linked', info: true, text: 'Codex, Claude 연결' }, { c: 'low', text: '', word: '한도 적음', name: 'Higgsfield', left: '40 크레딧' }, { c: 'low', text: '', word: '한도 적음', name: 'Codex', left: '12%' }, { c: 'bill', info: true, text: '7일 안 결제 1건' }];
  const ai = fromCheck({ checkup: checkup(row('ai', 'warn', { word: '한도 적음', value: '12', unit: '% Codex 남음', line: 'Codex, Claude 연결, 7일 안 결제 1건', why, gauge: bars })) }).items[0];
  assert.deepEqual([ai.title, ai.line, ai.meta], ['얼마 남지 않은 AI 사용량 확인하기', '다 쓰면 다시 채워질 때까지 그 AI를 쓸 수 없습니다.', 'Codex 12%']);
  assert.deepEqual(ai.detail.table, [['Codex', '12% 남음'], ['Claude', '64% 남음'], ['Gemini', '확인 전'], ['Higgsfield', '1,400 크레딧'], ['GPT', '다시 로그인 필요']]);
  assert.deepEqual(ai.detail.facts, ['Codex, Claude 연결', '7일 안 결제 1건']);
  // 조건 칸이 없는 줄은 조각(bits)에서 까닭과 나머지를 가른다
  const pc = fromCheck({ checkup: checkup(row('pc', 'warn', { word: '확인 필요', why: undefined, value: '88', unit: 'GB 여유', line: '보안 항목 양호, 시작 앱 정상, 비밀키 노출 위험 1건, AI 캐시 1.2GB 확인', gauge: { kind: 'line', pct: 18, label: 'C 드라이브 전체 476GB' },
    bits: [{ text: '보안 항목 양호', bad: false }, { text: '시작 앱 정상', bad: false }, { text: '비밀키 노출 위험 1건', bad: true }, { text: 'AI 캐시 1.2GB 확인', bad: false }] })) }).items[0];
  assert.deepEqual([pc.title, pc.line, pc.meta], ['내 PC 보안 확인하기', '비밀키 노출 위험 1건', '']);
  assert.deepEqual(pc.detail.table, [['C 드라이브', '476GB 가운데 88GB 여유']]);
  assert.deepEqual(pc.detail.facts, ['보안 항목 양호', '시작 앱 정상', 'AI 캐시 1.2GB 확인']);
  for (const it of [ai, pc]) assert.deepEqual(validateItem(it), []);
});

test('점검: 새 판 줄은 무엇의 새 판인지 제목으로 말하고, 지금 판과 새 판을 표에 나란히 세운다', () => {
  const at = extra => { const it = fromCheck({ checkup: checkup(row('update', 'warn', { word: '업데이트 필요', value: '0.6.2', unit: '현재 판', open: { kind: 'aside', key: 'settings', focus: 'update' }, ...extra })) }).items[0]; assert.deepEqual(validateItem(it), []); return [it.title, it.detail.table, acts(it), it.detail.acts[0].label]; };
  assert.deepEqual(at({ fresh: [['솔리오', '0.6.2', '0.6.3']] }), ['솔리오 새 판 설치하기', [['솔리오', '지금 0.6.2, 새 판 0.6.3']], ['open:open:go'], '새 판 보기']);
  assert.deepEqual(at({ todo: '자동 백업 새 판 설치하기', fresh: [['자동 백업', '1.4.0', '1.5.0']] }).slice(0, 2), ['자동 백업 새 판 설치하기', [['자동 백업', '지금 1.4.0, 새 판 1.5.0']]]);
  // 새 판의 번호를 모르면 아는 것만 말하고, 확인에 실패한 줄은 지금 판만 보인다
  assert.deepEqual(at({ fresh: [['솔리오', '', '0.6.3'], ['자동 백업', '1.4.0', '']] })[1], [['솔리오', '새 판 0.6.3'], ['자동 백업', '지금 1.4.0']]);
  assert.deepEqual(at({ word: '확인 실패' }).slice(0, 2), ['솔리오 새 판 다시 확인하기', [['지금 판', '0.6.2']]]);
});

test('점검: 자동 답장 비서가 써 둔 초안은 일감 줄들과 따로 한 줄로 서고, 초안이 없거나 자리를 모르면 일감에 맡긴다', () => {
  const at = extra => fromCheck({ office: office(row('todo', 'warn', { word: '할 일 3건', ...extra })), queue: { queue: [{ key: 'quote:t1' }] } });
  const on = at({ replies: { n: 2, deptId: 'd1' } });
  assert.deepEqual([ids(on.items), on.rows[0].kind], [['check:todo'], 'item']);
  const it = on.items[0];
  assert.deepEqual([it.title, it.meta, it.band, acts(it), it.detail.acts[0].run], ['답장 초안 2건 확인하고 보내기', '', 'now', ['open:open:go'], { open: { kind: 'office-feature', feature: 'auto-reply', deptId: 'd1' } }]);
  assert.deepEqual(validateItem(it), []);
  for (const replies of [undefined, { n: 0, deptId: 'd1' }, { n: 2, deptId: '' }, { n: NaN, deptId: 'd1' }]) { const r = at({ replies }); assert.deepEqual([ids(r.items), r.rows[0].kind], [[], 'todo'], JSON.stringify(replies)); }
});

/* 경고가 아닌 낱말(확인 전, 도는 중, 괜찮음). 허브에 새 낱말이 생기면 이 목록이나 CHECK_SAY 가운데 하나에 넣는다 */
const CALM = ['열리지 않음', '점검 전', '확인 전', '확인 중', 'Windows 전용', '기다리는 중', '지키는 중', '첫 백업 전', '일부 확인', '폴더 없음', '양호', '연결 전', '불러오는 중', '정상', '업데이트 중', '최신', '직접 관리', '점검 중', '완료',
  '모두 처리', '건강', '진단 전', '최신화 중', '등록 전', '일부 확인 못함', '사이트 등록 전', '조사 전', '심사 중', '잰 적 없음', '내 가게 정보 비어 있음', '다시 켜야 함', '자료 모으기 꺼짐', '나라 고르기 전'];
test('점검: 허브가 내는 경고 낱말에는 모두 할 일의 이름이 있다', () => {
  const src = fs.readFileSync(new URL('../renderer/solio-oneclick-hub.mjs', import.meta.url), 'utf8');
  const cockpits = src.slice(src.indexOf('export function buildOneclickCockpit'));
  const words = new Set();
  const add = text => { for (const q of text.matchAll(/'([^'\n]*[가-힣][^'\n]*)'/g)) words.add(q[1]); };
  for (const m of cockpits.matchAll(/\bword: ([^,;\n]+)/g)) add(m[1]);
  for (const m of src.matchAll(/\bword = ([^;\n]+)/g)) add(m[1].split(/, (?:line|bits) = /)[0]);
  // 결제와 영수증의 낱말은 조각(put)의 둘째 값이다
  for (const m of src.matchAll(/\bput\(`[^`]*`, '([^']+)'\)/g)) words.add(m[1]);
  // 구독 줄이 빈 까닭의 낱말은 표에 있다
  for (const m of src.matchAll(/\bEMPTY_WORD = \{([^}]+)\}/g)) add(m[1]);
  assert.ok(words.size > 30, '허브의 낱말을 읽어야 이 시험이 선다: ' + words.size);
  const known = new Set([...Object.values(CHECK_SAY).flatMap(t => Object.keys(t)), ...CALM]);
  assert.deepEqual([...words].filter(w => !known.has(w)), []);
  // 아직 시작하지 않은 것의 낱말도 허브가 실제로 내는 낱말이고 경고가 아니다
  for (const [key, list] of Object.entries(UNSET_WORDS)) for (const w of list) assert.ok(words.has(w) && CALM.includes(w) && TODAY_PICK_ORDER.includes(key), `${key} ${w}`);
  for (const [key, table] of Object.entries(CHECK_SAY)) {
    assert.ok(TODAY_PICK_ORDER.includes(key), key);
    for (const [word, s] of Object.entries(table)) { assert.match(s.title, /기$/, `${key} ${word}`); assert.ok(s.title.length <= 30, s.title); assert.doesNotMatch(s.title + s.line, /[·—]/); }
  }
});

test('점검: biz 줄은 처음 설정과 솔리오 자리 공모전을 빼고 다른 부서 소식만 남긴다', () => {
  const setup = { title: '내 가게 정보 채우기', line: '네 칸을 채우면 맞는 자료를 모읍니다', open: { kind: 'nav', target: 'design' } };
  const why = [{ c: 'first', info: true, text: '처음 설정' }, { c: 'contests', from: 'solio', n: 2, word: '마감 임박' }, { c: 'competitors', from: 'dept', n: 3, word: '경쟁사 변동' }];
  const both = fromCheck({ office: office(row('biz', 'warn', { word: '마감 임박', why, setup, value: '5', unit: '건' })), collectRows: { live: 2 } });
  assert.equal(both.items[0].title, '내 가게 정보와 조사 경쟁사 변동');
  assert.equal(both.items[0].line, '경쟁사 변동 3건');
  assert.equal(both.items[0].meta, '3건');
  assert.deepEqual(both.setups.map(s => s.key), ['biz'], '처음 설정은 판정과 상관없이 처음 할 일로 넘긴다');
  // 솔리오 자리 공모전뿐이면 줄은 서지 않고, 처음 설정이 있으니 setup이다
  const solioOnly = fromCheck({ office: office(row('biz', 'warn', { why: why.slice(0, 2), setup })), collectRows: { live: 2 } });
  assert.equal(solioOnly.items.length, 0);
  assert.equal(solioOnly.rows[0].kind, 'setup');
  const noSetup = fromCheck({ office: office(row('biz', 'warn', { why: why.slice(1, 2) })), collectRows: { live: 2 } });
  assert.deepEqual([noSetup.items.length, noSetup.rows[0].kind, noSetup.rows[0].held], [0, 'covered', 'list']);
  // 모은 자료 줄이 서지 않았으면(모은 자료를 읽지 못함) 솔리오 자리 공고도 점검 줄이 말한다. 공고를 모두 넘겼으면 「확인했습니다」다(카본 화면 검수 E1)
  const unread = fromCheck({ office: office(row('biz', 'warn', { why: why.slice(1, 2) })) });
  assert.deepEqual([unread.items.length, unread.rows[0].kind], [1, 'item']);
  const skipped = fromCheck({ office: office(row('biz', 'warn', { why: why.slice(1, 2) })), collectRows: { live: 0, skipped: 2 } });
  assert.deepEqual([skipped.items.length, skipped.rows[0].kind, skipped.rows[0].held], [0, 'covered', 'seen']);
  // 모은 자료를 아직 읽는 중이면 그 줄이 곧 서므로 점검 줄을 잠깐 세웠다 지우지 않는다
  const reading = fromCheck({ office: office(row('biz', 'warn', { why: why.slice(1, 2) })), collectRows: { state: 'loading' } });
  assert.deepEqual([reading.items.length, reading.rows[0].kind, reading.rows[0].held], [0, 'covered', 'list']);
  // 솔리오 자리의 경쟁사 변동은 그 자리의 일감 카드가 말한다. 카드가 없으면 점검 줄이 말한다
  const seat = [{ c: 'competitors', from: 'solio', n: 2, word: '변동 있음' }], card = 'competitors:solio:read:r1';
  const at = queue => { const r = fromCheck({ office: office(row('biz', 'warn', { word: '변동 있음', why: seat })), queue }); return [r.items.length, r.rows[0].kind, r.rows[0].held]; };
  assert.deepEqual(at({ queue: [{ key: card }] }), [0, 'covered', 'list']);
  assert.deepEqual(at({ queue: [], later: [{ key: card }] }), [0, 'covered', 'later']);
  assert.deepEqual(at({ queue: [], past: [card] }), [0, 'covered', 'seen']);
  assert.deepEqual(at({ queue: [] }), [1, 'item', undefined]);
  assert.deepEqual(at({ queue: [], state: 'loading' }), [0, 'covered', 'list'], '일감을 읽는 중이면 그 카드가 곧 선다');
  // 읽는 중인 판을 알면 그 카드를 내는 경쟁사 판만 기다린다. 상관없는 방을 읽는 동안에는 점검 줄이 그대로 말한다(Fable 화면 검수 2회차 FA1)
  assert.deepEqual(at({ queue: [], state: 'loading', checking: ['subs', 'backup'] }), [1, 'item', undefined]);
  assert.deepEqual(at({ queue: [], state: 'loading', checking: ['competitors'] }), [0, 'covered', 'list']);
});

test('점검: 「자료 모으기 켜기」는 처음 할 일 줄의 단추라, 경고인 biz 줄은 그 켜기를 집어 들지 않는다(Fable 화면 검수 F4)', () => {
  const setup = { word: '자료 모으기 꺼짐', title: '자료 모으기 켜기', short: '지원사업과 경쟁사 소식을 모읍니다', line: '켜면 솔리오가 저절로 모읍니다', open: { kind: 'collect' }, label: '모은 자료 보기', fixable: 'collect-on' };
  const why = [{ c: 'first', info: true, text: '' }, { c: 'competitors', from: 'dept', n: 2, word: '변동 있음', card: 'competitors:dmk:read:' }];
  const fixes = { biz: { id: 'collect-on', label: '켜기' } };
  const r = fromCheck({ office: office(row('biz', 'warn', { word: '변동 있음', why, setup })), fixes });
  assert.equal(r.items.length, 1);
  assert.ok(!r.items[0].detail.acts.some(a => a.id === 'fix'), '경고 줄의 노란 단추가 켜기로 바뀌지 않는다');
  const s = fromSetup({ setups: r.setups, fixes });
  assert.ok(s.find(i => i.id === 'setup:collect')?.detail.acts.some(a => a.label === '켜기'), '켜기는 처음 할 일 줄에 선다');
});

test('점검: 부서 조사관의 소식은 일감 카드가 같은 일을 말하면 점검 줄로 두 번 서지 않는다', () => {
  const why = [{ c: 'competitors', from: 'dept', n: 3, word: '변동 있음', card: 'competitors:dmk:read:' }, { c: 'failed', from: 'dept', n: 1, word: '확인 필요', card: 'oss:ddev:fail:' }];
  const at = (queue, list = why) => { const r = fromCheck({ office: office(row('biz', 'warn', { word: '변동 있음', why: list, value: '3', unit: '건' })), queue }); return [r.items.map(i => [i.title, i.line, i.meta]), r.rows[0].kind, r.rows[0].held]; };
  const read = { key: 'competitors:dmk:read:r1' }, fail = { key: 'oss:ddev:fail:l1' };
  assert.deepEqual(at({ queue: [read, fail] }), [[], 'covered', 'list'], '두 소식이 모두 일감 줄에 서 있다');
  assert.deepEqual(at({ queue: [read] }), [[['사업 조사 다시 확인하기', '멈춘 조사 1곳', '']], 'item', undefined], '일감에 없는 소식은 남는다');
  assert.deepEqual(at({ queue: [fail] }), [[['경쟁사 새 소식 보기', '경쟁사 변동 3건', '3건']], 'item', undefined]);
  assert.deepEqual(at({ queue: [], later: [read, fail] }), [[], 'covered', 'later']);
  assert.deepEqual(at({ queue: [], past: [read.key, fail.key] }), [[], 'covered', 'seen'], '「봤어요」로 넘긴 소식이 점검 줄로 다시 서지 않는다');
  assert.deepEqual(at({ queue: [read], past: [fail.key] }), [[], 'covered', 'list']);
  assert.deepEqual(at({ queue: [{ key: 'competitors:other:read:r1' }, { key: 'oss:ddev:read:r1' }] })[1], 'item', '다른 부서와 다른 일의 카드는 가리지 않는다');
});

test('점검: 회차가 도는 동안 확인 전으로 바뀐 줄은 마지막으로 정해진 판정을 지킨다', () => {
  let memory = rememberCheck(null, checkup(row('backup', 'warn', { word: '백업 필요' })), office(row('sns', 'ok')));
  memory = rememberCheck(memory, checkup(row('backup', 'idle')), null);
  assert.equal(memory.backup.tone, 'warn', '확인 전은 기억을 덮지 않는다');
  const during = fromCheck({ checkup: checkup(row('backup', 'idle')), memory, running: true });
  assert.deepEqual(ids(during.items), ['check:backup']);
  const after = fromCheck({ checkup: checkup(row('backup', 'idle')), memory, running: false });
  assert.deepEqual([after.items.length, after.rows[0].kind], [0, 'unsure']);
});

/* 어젯밤 회차가 읽은 두 줄과, 앱을 다시 켜 본체가 잊은 두 줄 */
const NIGHT = () => ({
  checkup: checkup(row('pc', 'warn', { bits: [{ text: '보안 항목 1건 확인 필요', bad: true }, { text: '시작 앱 정상', bad: false }] }), row('runtime', 'warn', { word: '설치 필요', bits: [{ text: 'Codex 미설치', bad: true }, { text: 'Claude 정상', bad: false }, { text: '확인 3분 전', bad: false }] }), row('backup', 'ok')),
});
const MORNING = () => ({
  checkup: checkup(row('pc', 'idle', { word: '점검 전', value: '120', unread: true }), row('runtime', 'idle', { word: '점검 전', unread: true })),
});
test('점검: 앱을 다시 켜 본체가 잊은 줄은 저장해 둔 판정으로 서고, 지금 몫의 회차가 읽은 줄만 믿는다', () => {
  const night = NIGHT(), kept = JSON.parse(JSON.stringify(keptVerdicts(rememberCheck(null, night.checkup, null))));
  assert.deepEqual(Object.keys(kept), [...KEPT_ROWS], '본체가 잊는 줄만 남긴다');
  assert.deepEqual(kept.runtime, { tone: 'warn', word: '설치 필요', line: 'Codex 미설치, Claude 정상', bits: [{ text: 'Codex 미설치', bad: true }, { text: 'Claude 정상', bad: false }] }, '때가 지나면 틀리는 「확인 3분 전」은 남기지 않는다');
  const back = fromCheck({ ...MORNING(), memory: kept, officeTrust: true }), before = fromCheck({ ...night, officeTrust: true });
  assert.deepEqual(back.items.map(i => [i.id, i.title, i.line]), [['check:pc', '내 PC 보안 확인하기', '보안 항목 1건 확인 필요'], ['check:runtime', 'AI 도구 설치하기', 'Codex 미설치']]);
  assert.deepEqual(back.items.map(i => i.fp), before.items.map(i => i.fp), '어젯밤에 남긴 표시가 다시 켠 뒤에도 맞는다');
  assert.deepEqual(back.items[0].detail.table, [['남은 공간', '120GB 여유']], '남은 공간은 지금 값이다');
  assert.deepEqual(back.rows.map(r => r.kind), ['item', 'item']);
  const late = fromCheck({ ...MORNING(), memory: kept, officeTrust: false });
  assert.deepEqual([late.items.length, late.rows.map(r => r.kind)], [0, ['unsure', 'unsure']], '다음 점검 시각이 지났으면 옛 판정을 쓰지 않는다');
  const missed = fromCheck({ ...MORNING(), memory: kept, officeTrust: true, unread: ['pc'] });
  assert.deepEqual([ids(missed.items), missed.rows[0].kind], [['check:runtime'], 'unsure'], '그 회차가 읽지 못한 줄의 판정은 더 옛것이다');
  // 다시 켠 뒤 회차가 도는 동안에도 같은 판정으로 선다
  assert.deepEqual(ids(fromCheck({ ...MORNING(), memory: kept, running: true, officeTrust: true }).items), ['check:pc', 'check:runtime']);
  assert.deepEqual(ids(fromCheck({ ...MORNING(), memory: kept, running: true, officeTrust: false }).items), []);
  assert.deepEqual(keptVerdicts({ pc: { tone: 'idle', word: '점검 전' }, runtime: { tone: 'warn', word: '' } }), {}, '꼴이 틀린 칸은 읽지 않는다');
  // 옛 판이 남긴 사이트의 판정은 버린다. 이제 솔리오 표준의 「내 사이트」가 스스로 기억한다
  assert.deepEqual(keptVerdicts({ pc: 'x', site: { tone: 'warn', word: '접속 오류', line: '', bits: [] } }), {});
});

test('점검: 일부만 읽은 판은 기억을 덮지 않고, 새 경고는 감추지 않는다', () => {
  const kept = { runtime: { tone: 'warn', word: '설치 필요', line: 'Codex 미설치', bits: [{ text: 'Codex 미설치', bad: true }] } };
  const part = row('runtime', 'warn', { unread: true, bits: [{ text: '구독을 연결하지 않은 단계 1곳', bad: true }] });
  assert.equal(rememberCheck(kept, checkup(part), null).runtime, kept.runtime);
  const title = memory => fromCheck({ checkup: checkup(part), memory, officeTrust: true }).items.map(i => i.title);
  assert.deepEqual(title(kept), ['AI 도구 설치하기']);
  assert.deepEqual(title({ runtime: { tone: 'ok', word: '정상', line: '', bits: [] } }), ['AI 도구 확인하기'], '앞의 판정이 괜찮음이면 새 경고가 맞다');
  const held = { pc: { tone: 'ok', word: '정상', line: '', bits: [] } }, idle = more => row('pc', 'idle', { word: '점검 전', ...more });
  assert.equal(fromCheck({ checkup: checkup(idle({ unread: true })), memory: held, officeTrust: true }).rows[0].kind, 'ok', '아직 읽지 못했으면 앞의 판정을 지킨다');
  assert.deepEqual(rememberCheck(held, checkup(idle({})), null), {}, '다 읽고도 판정이 없으면 앞의 판정을 잊는다');
  // 비밀키를 점검할 폴더만 없는 PC는 괜찮은 것이다
  assert.equal(fromCheck({ checkup: checkup(row('pc', 'idle', { word: '폴더 없음' })) }).rows[0].kind, 'ok');
});

test('점검: 사무실 줄의 양호는 이번 실행의 회차나 믿을 근거가 있을 때만 괜찮음이다', () => {
  const sns = row('sns', 'ok', { result: 'done' });
  assert.equal(fromCheck({ office: office(sns) }).rows[0].kind, 'unsure');
  assert.equal(fromCheck({ office: office(sns), run: { stage: 'done', officeStarted: true } }).rows[0].kind, 'ok');
  assert.equal(fromCheck({ office: office(row('sns', 'ok')), run: { stage: 'done', officeStarted: true } }).rows[0].kind, 'unsure', '이번 회차가 지나지 않은 줄');
  assert.equal(fromCheck({ office: office(sns), officeTrust: true }).rows[0].kind, 'ok');
  assert.equal(fromCheck({ office: office(sns), officeTrust: true, unread: ['sns'] }).rows[0].kind, 'unsure');
  assert.equal(fromCheck({ checkup: checkup(row('pc', 'ok')) }).rows[0].kind, 'ok', '점검실 줄은 읽어 온 판정을 믿는다');
  assert.equal(fromCheck({ checkup: checkup(row('pc', 'off')) }).rows.length, 0, 'off는 빼고 세지 않는다');
});

/* ── ② 일감 ── */
test('일감: 문의 초안은 문의 묶음으로, 처음 안내는 처음 할 일로, 차례는 단계로 정한다', () => {
  const out = fromQueue({ queue: [
    { key: 'quote:a1', say: '김민지님 견적 답장', then: '돌잔치 촬영 문의', tier: 1, acts: [{ id: 'copy', label: '초안 복사', kind: 'copy', run: { copy: '안녕하세요 김민지님' } }, { id: 'mail', label: '메일에 넣어 열기', kind: 'mail' }, { id: 'done', label: '보냈어요', kind: 'mark' }] },
    { key: 'firstrun:start', say: '처음 안내', then: '', tier: 2, acts: [{ id: 'go', label: '시작', kind: 'go' }] },
    { key: 'backup:x', say: '업무 백업을 시작해 주세요', then: '백업 폴더를 고르세요', tier: 3, acts: [{ id: 'do', label: '백업 시작', kind: 'do' }, { id: 'odd', label: '모르는 종류', kind: 'zap' }] },
    { key: 'until:svc', say: '구독 갱신 확인', tier: 4, acts: [] },
    { say: '열쇠 없는 카드' },
  ] });
  assert.deepEqual(ids(out), ['queue:quote:a1', 'queue:firstrun:start', 'queue:backup:x', 'queue:until:svc']);
  assert.deepEqual(out.map(i => i.band), ['now', 'setup', 'now', 'now']);
  assert.deepEqual(out.map(i => Math.floor(i.rank)), [110, 150, 700, 710]);
  assert.equal(out[0].group, 'reply');
  assert.deepEqual(acts(out[0]), ['copy:copy', 'mail:open:go', 'done:mark'], '메일 열기가 있으면 그것이 노랗다');
  assert.equal(out[0].detail.acts[2].ends, true);
  assert.equal(out[0].detail.draft.text, '안녕하세요 김민지님');
  assert.deepEqual(acts(out[2]), ['do:do:go'], '모르는 종류의 동작은 옮기지 않는다');
  for (const it of out) assert.deepEqual(validateItem(it), [], it.id);
});

test('일감: 줄에는 첫 문장만 서고, 자세히의 첫 글은 나머지까지 말한다', () => {
  const then = '업무 폴더를 지키지 않고 있습니다. 폴더를 고르면 바로 시작합니다.';
  const [it, one] = fromQueue({ queue: [{ key: 'backup:x', say: '업무 백업', then, tier: 3, acts: [] }, { key: 'backup:y', say: '업무 백업', then: '1.2판으로 올릴 수 있습니다', tier: 3, acts: [] }] });
  assert.deepEqual([it.line, it.detail.lead], ['업무 폴더를 지키지 않고 있습니다.', then]);
  assert.equal(one.line, '1.2판으로 올릴 수 있습니다', '숫자 사이의 점은 문장의 끝이 아니다');
});

test('일감: 한글 열쇠는 짧은 해시가 되고, 80자 제목은 낱말 경계에서 잘린다', () => {
  const long = '가족사진 촬영 문의 '.repeat(8).trim();
  const [it] = fromQueue({ queue: [{ key: 'quote:김민지', say: long, tier: 1, acts: [{ id: '보내기', label: '보내기', kind: 'do' }] }] });
  assert.match(it.id, /^queue:h[0-9a-z]{7,}$/);
  assert.equal(it.id, 'queue:' + safeKey('quote:김민지'));
  assert.ok(it.title.length <= TITLE_MAX && it.title.endsWith('…'));
  assert.ok(!/\s…$/.test(it.title));
  assert.match(it.detail.acts[0].id, /^h[0-9a-z]{7,}$/);
  assert.deepEqual(validateItem(it), []);
});

test('일감: 실제 일감 모듈이 낸 카드의 단추는 목록에서 하나도 빠지지 않고 계약을 지킨다', () => {
  const H = 3600e3, at = h => new Date(NOW - h * H).toISOString();
  const task = more => ({ provider: 'codex', status: 'completed', reason: '', prompt: '주간 보고 쓰기', createdAt: at(3), updatedAt: at(1), ...more });
  const quote = { parentId: 'p1', subject: '12월 행사 촬영 견적', from: '"한가람" <gaeram@example.com>', date: at(26) };
  const office = { ok: true, available: true, state: { sessions: {} }, departments: [], assignments: {}, tasking: { tasks: [
    task({ id: 'q1', quoteSource: quote, quoteOutcome: 'draft', answer: '안녕하세요. 견적을 보내 드립니다.' }),
    task({ id: 'q2', provider: 'claude', status: 'terminal', canOpenTerminal: true }),
    task({ id: 'q3', status: 'paused' }), task({ id: 'q4', status: 'failed', reason: 'TIMEOUT' }),
  ] } };
  const subs = { rows: [{ id: 'a:1', source: 'auto', service: 'claude', state: 'needs-login' }, { id: 'b:2', source: 'auto', service: 'codex', state: 'error' }] };
  const backup = { visible: true, note: '시작 전', say: '업무 폴더 보호를 시작해 주세요.', then: '폴더를 고르면 시작합니다.', acts: [{ act: 'backup-start', arg: '', label: '보호 시작' }, { act: 'backup-open', arg: 'home', label: '화면 열기' }] };
  const cards = solioQueue(solioTodoItems({ office, subs, backup, backupRaw: {} }, NOW), NOW);
  const items = fromQueue(cards);
  assert.equal(items.length, cards.queue.length);
  assert.ok(items.length >= 7, String(items.length));
  for (const [i, card] of cards.queue.entries()) {
    const it = items[i];
    assert.deepEqual(validateItem(it), [], card.key);
    assert.deepEqual(it.detail.acts.map(a => [a.run.queue.act, a.run.queue.kind, a.label]), card.acts.map(a => [a.id, a.kind, a.label]), card.key + '의 단추');
  }
  const by = key => items[cards.queue.findIndex(c => c.key === key)];
  assert.deepEqual(by('task:q2:terminal').detail.acts.map(a => a.kind), ['do', 'open'], '밖의 창을 여는 일은 그 자리에서 하는 일이다');
  assert.deepEqual(by('backup:시작 전').detail.acts.map(a => [a.kind, a.go]), [['do', true], ['do', false]]);
  // 문의 묶음에서는 사람 이름과 메일 제목이 서고, 누르기 전에 나가는 것 한 줄을 보인다
  const s = buildTodayModel({ queue: { ...cards, state: 'ready' }, now: NOW, ui: { sel: 'queue:replies' } }).scene;
  assert.deepEqual([s.detail.asks[0].who, s.detail.asks[0].said], ['한가람님 견적 문의', '「12월 행사 촬영 견적」']);
  assert.equal(s.detail.note, 'gaeram@example.com 앞으로 답장 한 통이 나갑니다. 첨부는 없고, 보내기는 메일 프로그램에서 누릅니다.');
  // 초안에 배달이나 쉬는 날 영업을 한다는 말이 있으면 초안 바로 위에 한 줄로 알린다. 지문은 그대로라 이미 보냈다고 표시한 답장이 다시 서지 않는다
  const quoteCard = cards.queue.find(c => c.key === 'quote:q1'), noted = { ...quoteCard, caution: '가게 사정과 맞는지 보고 보내 주세요.' };
  const lead = card => buildTodayModel({ queue: { ...cards, queue: [card], state: 'ready' }, now: NOW, ui: { sel: 'queue:replies' } }).scene.detail.asks[0].lead;
  assert.deepEqual([lead(quoteCard), lead(noted), queueFp(noted)], ['', '가게 사정과 맞는지 보고 보내 주세요.', queueFp(quoteCard)]);
  // 누를 것이 없는 카드는 무엇을 하면 빠지는지를 쪽글로 말한다
  const admin = fromQueue(solioQueue(solioTodoItems({ backup: { ...backup, acts: [] }, backupRaw: { install: { phase: 'admin' } } }, NOW), NOW))[0];
  assert.deepEqual([admin.detail.acts.length, admin.detail.note], [0, '「예」를 누르면 이 일은 목록에서 빠집니다.']);
});

test('일감: 끝냄을 모르는 원천의 done은 지문이 바뀐 일감만 빼서 다시 세운다', () => {
  const card = { key: 'backup:x', say: '백업', then: '폴더' };
  const ledger = ledgerMark(null, 'queue:backup:x', queueFp(card), 'done', NOW);
  assert.deepEqual(doneForQueue({ 'backup:x': NOW }, ledger, [card]), { 'backup:x': NOW });
  assert.deepEqual(doneForQueue({ 'backup:x': NOW }, ledger, [{ ...card, then: '다른 폴더' }]), {});
  assert.deepEqual(doneForQueue({ other: NOW }, null, [card]), { other: NOW });
});

/* ── ③ 가게 업무 ── */
test('가게 업무: 초안 있는 문의는 문의 묶음, 막힌 문의는 견적 비서만, 다른 카드는 종류대로 묶음과 차례를 받는다', () => {
  const { items, asks } = fromOps({ cards: [
    { id: 'inbox-l1', kind: 'lead', title: '이수진님 문의', detail: '가족사진\n토요일 가능한가요', draft: '안녕하세요 이수진님' },
    { id: 'inbox-l2', kind: 'lead', title: '박하늘님 문의', detail: '연락처가 없습니다', draft: '초안', blocked: true },
    { id: 'inbox-l3', kind: 'lead', title: '최유나님 문의', detail: '돌잔치' },
    { id: 'b1', kind: 'balance', title: '박서준님 잔금 안내', detail: '잔금 15만 원', draft: '잔금 안내 초안', choices: FIVE },
    { id: 't1', kind: 'tax', title: '부가세 자료 정리', detail: `${day(5)}까지\n영수증 모으기`, choices: FIVE },
    { id: 'w1', kind: 'work', title: '작업 정리', detail: '' },
    { kind: 'lead', title: '열쇠 없음' },
  ] });
  assert.deepEqual(asks.map(a => a.id), ['ops:inbox-l1']);
  assert.deepEqual(asks[0].acts.map(a => `${a.id}:${a.kind}${a.go ? ':go' : ''}`), ['copy:copy:go', 'estimate:open', 'sent:mark']);
  assert.deepEqual(ids(items), ['ops:inbox-l2', 'ops:inbox-l3', 'ops:b1', 'ops:t1', 'ops:w1']);
  const by = Object.fromEntries(items.map(i => [i.id, i]));
  assert.deepEqual(acts(by['ops:inbox-l2']), ['estimate:open:go']);
  assert.deepEqual(acts(by['ops:inbox-l3']), ['estimate:open:go', 'seen:mark']);
  assert.deepEqual([by['ops:b1'].band, by['ops:b1'].rank], ['now', 200]);
  assert.deepEqual(acts(by['ops:b1']), ['copy:copy:go', 'sent:mark', 'ch0:do', 'panel:open'], '초안이 있는 손님 일은 복사해 보내고 끝낸다');
  assert.deepEqual([by['ops:t1'].band, by['ops:t1'].rank], ['week', 801]);
  assert.deepEqual(acts(by['ops:t1']), ['ch0:do:go', 'ch1:do', 'panel:open', 'skip:skip'], '이번 주 카드는 고르기 둘과 넘기기를 든다');
  assert.equal(by['ops:t1'].detail.acts[3].said, '이번에는 넘겼습니다.');
  assert.deepEqual(acts(by['ops:w1']), ['seen:mark', 'panel:open:go']);
  assert.equal(by['ops:t1'].line, dayWords(`${day(5)}까지`), '날짜는 읽는 말로 선다');
  assert.match(by['ops:t1'].line, /월 \d+일까지$/);
  for (const it of items) { assert.deepEqual(validateItem(it), [], it.id); assert.ok(it.detail.acts.length <= ACTS_MAX); }
});

test('가게 업무: 업무 폴더에서 온 문의는 그 카드가 아는 고르기로 끝내고, 견적 비서 단추를 달지 않는다', () => {
  const handled = { id: 'handled', label: '이 연락은 처리했어요' };
  const { items, asks } = fromOps({ cards: [
    { id: 'sales_lead_a', kind: 'lead', title: '한가람님 문의에 답변이 필요합니다', detail: '마지막 문의에 답한 기록이 없습니다.', draft: '안녕하세요 한가람님', choices: [handled, { id: 'undoConsent', label: '재연락 동의 확인 취소' }] },
    { id: 'sales_lead_b', kind: 'lead', title: '정다온님 재연락 동의 확인', detail: '원문을 확인하세요.', choices: [{ id: 'consent', label: '재연락 동의를 직접 확인했어요' }, { id: 'skip', label: '이 건은 다시 연락하지 않기' }] },
    { id: 'inbox-c', kind: 'lead', title: '견적 검토 딸기 케이크 2호', detail: '건번호 7', draft: '안녕하세요, 안내드립니다', choices: [{ id: 'quoted', label: '이 금액으로 견적을 전달했어요' }] },
    { id: 'order_d', kind: 'lead', title: '예약 확정 딸기 케이크 2호', detail: '픽업 2026-12-20 14:00', choices: [{ id: 'forget', label: '이 주문의 처리 표시 지우기' }] },
    { id: 'sales-lead', kind: 'lead', title: '문의 자료를 확인하세요', detail: '문의 시트를 채워 주세요', blocked: true },
  ] });
  assert.deepEqual(asks.map(a => a.id), ['ops:sales_lead_a', 'ops:inbox-c']);
  assert.deepEqual(asks.map(a => a.who), ['한가람님 문의', '견적 검토 딸기 케이크 2호'], '답하기 묶음 안이라 「답변이 필요합니다」를 되풀이하지 않는다');
  assert.deepEqual(asks.map(a => a.acts.map(x => x.label)), [['초안 복사', '이 연락은 처리했어요', '가게 업무에서 보기'], ['초안 복사', '이 금액으로 견적을 전달했어요', '가게 업무에서 보기']], '되돌리는 고르기는 목록에 두지 않는다');
  assert.deepEqual(asks[0].acts[1].run, { ops: { id: 'sales_lead_a', choose: 'handled' } });
  const by = Object.fromEntries(items.map(i => [i.id, i]));
  assert.deepEqual(acts(by['ops:sales_lead_b']), ['ch0:do:go', 'ch1:do', 'panel:open']);
  assert.deepEqual(acts(by['ops:order_d']), ['seen:mark', 'panel:open:go'], '할 고르기가 없는 손님 카드는 확인하고 내린다');
  assert.deepEqual(acts(by['ops:sales-lead']), ['seen:mark', 'panel:open:go'], '견적 비서에서 오지 않은 막힌 문의는 가게 업무으로 간다');
  assert.equal(by['ops:sales-lead'].band, 'week', '시트에 적은 값이 어긋난 것은 손님이 기다리는 일이 아니다');
  for (const it of items) { if (it.id !== 'ops:sales-lead') assert.deepEqual([it.band, it.rank], ['now', 120]); assert.deepEqual(validateItem(it), [], it.id); }
});

test('가게 업무: 이미 끝낸 이번 주 카드와 그날의 묶음 카드는 줄로 서지 않는다', () => {
  const pick = (id, label) => [{ id, label }];
  const { items } = fromOps({ cards: [
    { id: 'order-day', kind: 'work', title: '오늘 먼저 확인할 주문과 연락', detail: '오늘 받은 미처리 메일 2건', blocked: true },
    { id: 'order-watch', kind: 'work', title: '메일 문의 먼저 읽어 두기  켜짐', choices: pick('stop', '끄기') },
    { id: 'order-notice-1', kind: 'work', title: '서류 준비 표시 완료 지원사업', choices: pick('ready', '준비 표시 취소') },
    { id: 'order-link-1', kind: 'work', title: '케이크 주문 메일 접수처 확인', draft: '주문 링크', choices: pick('clear', '접수처 선택 해제') },
    { id: 'receipt-1', kind: 'tax', title: '확인한 결제 메일', choices: pick('receipt', '확인 취소') },
    { id: 'receipt-2', kind: 'tax', title: '결제 메일 확인', choices: pick('receipt', '내역을 확인하고 정산에 포함') },
    { id: 'pack-1', kind: 'delivery', title: '박서준님 납품 파일 3개', detail: '납품', draft: '안녕하세요', choices: pick('undo', '최종본 확인 취소') },
  ] });
  assert.deepEqual(ids(items), ['ops:receipt-2', 'ops:pack-1']);
  assert.deepEqual(acts(items[0]), ['ch0:do:go', 'panel:open', 'skip:skip']);
  assert.deepEqual(acts(items[1]), ['copy:copy:go', 'sent:mark', 'panel:open'], '최종본을 확인한 납품은 메일을 보내고 끝낸다');
});

test('가게 업무: 날짜가 든 줄만 바뀌면 지문이 같고, 다른 줄이 바뀌면 달라진다', () => {
  const a = { kind: 'tax', title: '부가세', detail: `${day(1)}까지\n영수증` };
  assert.equal(opsFp(a), opsFp({ ...a, detail: `${day(2)}까지\n영수증` }));
  assert.notEqual(opsFp(a), opsFp({ ...a, detail: `${day(1)}까지\n카드 명세` }));
  const lead = { kind: 'lead', title: '문의', detail: '내용', draft: '초안' };
  assert.notEqual(opsFp(lead), opsFp({ ...lead, draft: '고친 초안' }));
});

/* ── ④ 모은 자료 ── */
test('모은 자료: 마감 7일 안 공고만, 가운뎃점 든 이름은 그대로, https 주소만 연다', () => {
  const long = '2027년 지역 소상공인 온라인 판로 개척과 디지털 전환을 함께 돕는 통합 지원 사업 2차 공모 안내와 온라인 접수 일정';
  const snap = { read: { picks: [
    { id: 'c1', title: '2027 소상공인·청년 창업 지원사업', url: 'https://example.org/c1', fit: 80, deadline: day(3), organizer: '중소벤처기업부', scale: '최대 5천만 원', why: '1인 창업 대상' },
    { id: 'c2', title: long, url: 'http://example.org/c2', fit: 90, deadline: day(0) },
    { id: 'c3', title: '먼 공모', fit: 90, deadline: day(8) },
    { id: 'c4', title: '지난 공모', fit: 90, deadline: day(-1) },
    { id: 'c5', title: '점수 낮은 공모', fit: 10, deadline: day(2) },
    { id: 'c6', title: '마감일 모름', fit: 90 },
  ] } };
  const out = fromCollect(snap, NOW);
  assert.deepEqual(ids(out), ['collect:c2', 'collect:c1']);
  const [today, soon] = out;
  // 남은 날은 오른쪽 값에만 둔다. 제목에 되풀이하지 않는다
  assert.ok(today.title.endsWith('…') && today.title.length <= TITLE_MAX && !today.title.includes('마감'));
  assert.equal(today.meta, '오늘 마감');
  assert.deepEqual(acts(today), ['look:open:go', 'skip:skip'], '노란 단추는 모은 자료의 그 공고다. 본체가 짓는 꼴의 번호가 없는 판에는 원문 단추가 서지 않는다');
  assert.deepEqual(today.detail.acts[0].run, { open: { kind: 'collect' } });
  assert.equal(soon.title, '2027 소상공인·청년 창업 지원사업');
  assert.deepEqual([soon.band, soon.rank, soon.meta, soon.line], ['week', 403, '3일 남음', '중소벤처기업부']);
  assert.deepEqual(acts(soon), ['look:open:go', 'skip:skip']);
  assert.equal(soon.detail.acts[1].said, '이번 공고는 넘겼습니다.');
  assert.deepEqual(soon.detail.acts[1].run, { ledger: 'skip' });
  assert.equal(soon.detail.table[0][0], '마감');
  assert.match(soon.detail.table[0][1], /3일 남음$/);
  for (const it of out) assert.deepEqual(validateItem(it), [], it.id);
  assert.deepEqual(fromCollect({ ok: false }, NOW), []);
  assert.deepEqual(fromCollect(null, NOW), []);
});

test('모은 자료: 본체가 짓는 꼴의 번호와 https 주소가 있는 공고에는 둘째 단추로 원문 열기가 선다(12-16)', () => {
  const RC = '20261215T010000Z-00000000-0000-4000-8000-0000000000c1';
  const snap = { ok: true, read: { id: RC, picks: [
    { id: 'aaaaaaaaaaaaaaa1', title: '청년 창업 지원', url: 'https://www.k-startup.go.kr/a1', fit: 80, deadline: day(2), organizer: '창업진흥원' },
    { id: 'aaaaaaaaaaaaaaa2', title: '평문 주소 공고', url: 'http://plain.example/a2', fit: 80, deadline: day(3) },
  ] } };
  const [https, http] = fromCollect(snap, NOW);
  assert.deepEqual(acts(https), ['look:open:go', 'source:open', 'skip:skip'], '노란 단추는 그대로 모은 자료, 둘째가 원문');
  assert.equal(https.detail.acts[1].label, '원문 열기');
  assert.deepEqual(https.detail.acts[1].run, { collect: { readId: RC, contestId: 'aaaaaaaaaaaaaaa1' } }, '주소 대신 번호 둘만 든다');
  assert.equal(https.detail.acts[1].ends, false, '원문을 열어도 줄은 끝나지 않는다');
  assert.deepEqual(acts(http), ['look:open:go', 'skip:skip'], 'https가 아닌 공고는 원문 단추가 서지 않는다');
  for (const it of [https, http]) assert.deepEqual(validateItem(it), [], it.id);
});

/* ── ⑤ 처음 할 일 ── */
const SETUPS = [
  { key: 'biz', setup: { title: '내 가게 정보 채우기', line: '네 칸을 채우면 맞는 자료를 모읍니다', open: { kind: 'nav', target: 'design' } } },
  { key: 'biz', setup: { title: '맞는 자료 모으기 켜기', line: '공모전과 경쟁사 소식을 매일 모읍니다', fixable: 'collect-on', open: { kind: 'office-feature', feature: 'contests' }, label: '모으기 설정 보기' } },
  { key: 'pc', setup: { title: '점검할 폴더 고르기', line: '폴더를 고르면 매일 살펴봅니다', open: { kind: 'aside', key: 'pc' } } },
];
test('처음 할 일: 정본 폼, 모으기 켜기, 점검 줄의 처음 설정, 업무 폴더, 처음 안내가 서고 모두 「나중에 하기」를 든다', () => {
  const out = fromSetup({ setups: SETUPS, fixes: { biz: { id: 'collect-on', label: '모으기 켜기', consent: collectConsent(['oneLiner', 'industry']) } },
    canon: { ok: true, canon: {} }, opsNoFolder: true, firstrunDue: true });
  assert.deepEqual(ids(out), ['setup:canon', 'setup:collect', 'setup:' + safeKey('pc-점검할 폴더 고르기'), 'setup:ops-folder', 'setup:firstrun']);
  assert.deepEqual(out.map(i => i.rank), [100, 130, 141, 120, 160]);
  const by = Object.fromEntries(out.map(i => [i.id, i]));
  assert.equal(by['setup:canon'].detail.kind, 'form');
  assert.deepEqual(by['setup:canon'].detail.fields.map(f => f.key), CANON_FIELDS.map(f => f.key));
  const save = by['setup:canon'].detail.acts[0];
  assert.deepEqual([save.id, save.go, save.disabled], ['save', true, true], '네 칸이 다 비면 저장을 막는다');
  assert.deepEqual(acts(by['setup:collect']), ['fix:do:go', 'open:open', 'later:skip']);
  assert.ok(by['setup:collect'].detail.acts[0].consent);
  assert.deepEqual(acts(by['setup:ops-folder']), ['connect:do:go', 'create:do', 'later:skip']);
  assert.deepEqual(acts(by['setup:firstrun']), ['start:open:go', 'later:skip']);
  for (const it of out) {
    assert.deepEqual(validateItem(it), [], it.id);
    const later = it.detail.acts.at(-1);
    assert.deepEqual([later.id, later.kind, later.ends, later.undo, later.run], ['later', 'skip', true, true, { ledger: 'skip' }]);
  }
  assert.equal(fromSetup({ setups: SETUPS.slice(0, 1), canon: { ok: false } }).length, 0, '정본을 읽지 못하면 폼을 세우지 않는다');
  assert.equal(fromSetup({ firstrunDue: true, firstrunOpen: true }).length, 0, '처음 안내 겹창이 열려 있으면 세우지 않는다');
});

test('처음 할 일: 줄에는 짧은 글이 서고, 사업계획서 심사는 처음 안내가 물을 일이거나 이미 답한 일이면 서지 않는다', () => {
  const plan = [{ key: 'biz', setup: { title: '사업계획서 심사받기', short: 'AI가 읽고 고칠 곳을 짚어 줍니다', line: '파일을 놓으면 AI가 읽고 고칠 곳과 고친 문장을 보여 줍니다', open: { kind: 'room', key: 'bizplan' }, label: '파일 고르기' } }];
  const [it] = fromSetup({ setups: plan });
  assert.deepEqual([it.title, it.line, it.detail.lead], ['사업계획서 심사받기', 'AI가 읽고 고칠 곳을 짚어 줍니다.', '파일을 놓으면 AI가 읽고 고칠 곳과 고친 문장을 보여 줍니다.']);
  assert.deepEqual(acts(it), ['open:open:go', 'later:skip']);
  assert.deepEqual(fromSetup({ setups: plan, planHeld: true }), [], '계획서가 없다고 답했다');
  assert.deepEqual(ids(fromSetup({ setups: plan, firstrunDue: true })), ['setup:firstrun'], '처음 안내가 곧 묻는다');
  // 목록의 좁은 칸에 들어가는 길이다
  for (const i of fromSetup({ canon: { ok: true, canon: {} }, setups: [SETUPS[0]], opsNoFolder: true, firstrunDue: true })) assert.ok(i.line.length <= 24, i.line);
});

test('메일 문의 먼저 읽어 두기: 꺼져 있고 켤 수 있을 때만 처음 할 일로 서고, 업무 줄로는 켜져 있든 꺼져 있든 서지 않는다', () => {
  const data = (on, ...choices) => ({ mail: { reading: false, on }, cards: [{ id: 'order-watch', kind: 'work', title: '메일 문의 먼저 읽어 두기', choices: choices.map(id => ({ id, label: id === 'on' ? '켜 두기' : '끄기' })) }] });
  assert.deepEqual([data(false, 'on'), data(false, 'on', 'stop'), data(true, 'stop'), data(false, 'stop'), { mail: { on: false }, cards: [] }, { mail: { on: false } }, {}, null].map(mailOff), [true, true, false, false, false, false, false, false]);
  for (const d of [data(false, 'on'), data(true, 'stop')]) assert.deepEqual(fromOps(d).items, []);
  const [it, ...rest] = fromSetup({ mailOff: true, opsNoFolder: true });
  assert.deepEqual([it.id, it.title, it.line, acts(it), ids(rest)], ['setup:mail', '메일 문의 먼저 읽어 두기', '답장과 견적을 써 둡니다.', ['on:do:go', 'later:skip'], ['setup:ops-folder']]);
  assert.deepEqual([it.detail.acts[0].label, it.detail.acts[0].run], ['켜 두기', { ops: { id: 'order-watch', choose: 'on', mail: true } }]);
  assert.match(it.detail.lead, /보내는 것은 사장님이 누르실 때만/);
  assert.deepEqual(validateItem(it), []);
  assert.deepEqual(ids(fromSetup({})), [], '켜져 있거나 이 PC에서 켤 수 없으면 서지 않는다');
});

test('복사한 글 알아서 넣기: 손으로 넣어 보신 뒤에 한 번 권하고, 메일을 권하는 동안에는 기다린다', () => {
  const [it, ...rest] = fromSetup({ copyOff: true, opsNoFolder: true });
  assert.deepEqual([it.id, it.title, it.line, acts(it), ids(rest)], ['setup:copy', '복사한 글 알아서 넣기', '복사만 해 오시면 답장을 써 둡니다.', ['on:do:go', 'later:skip'], ['setup:ops-folder']]);
  assert.deepEqual([it.detail.acts[0].label, it.detail.acts[0].run], ['켜 두기', { ops: { catch: true } }]);
  assert.match(it.detail.lead, /앞으로 나온 그때 한 번만 보고, 문의가 아닌 글은 버립니다/);
  assert.ok(it.line.length <= 24, it.line);
  assert.deepEqual(validateItem(it), []);
  assert.deepEqual(ids(fromSetup({ copyOff: true, mailOff: true })), ['setup:mail']);
});

test('끊긴 메일함은 지금 하실 일로 서고, 단추 하나가 다시 잇는 자리를 연다', () => {
  const lost = { id: 'order-mail-lost', kind: 'work', title: '메일함 다시 잇기', detail: 'shop@example.com의 비밀번호가 맞지 않습니다.', blocked: true };
  const { items } = fromOps({ cards: [lost] }), [it] = items;
  assert.deepEqual([items.length, it.band, it.title, it.detail.acts.map(a => a.label)], [1, 'now', '메일함 다시 잇기', ['다시 잇기']]);
  assert.deepEqual(it.detail.acts[0].run, { ops: { id: 'order-mail-lost', estimate: true } });
  assert.deepEqual(validateItem(it), []);
});

/* 웹에서 넣은 견적 한 건(synk.im 솔리오 쪽의 「PC 앱에서 이어 쓰기」, 2026-12-23) */
const WEB_QUOTE = (over = {}) => ({ industry: 'cake', product: '딸기 케이크 1호', price: 42000, quantity: 2, option: '레터링', extra: 3000, ...over });
test('웹에서 넣은 견적은 가게 정보 세 칸의 글이 된다. 손님 칸은 비워 두고, 케이크는 크기를 뺀 이름이 상품이다', () => {
  assert.deepEqual(canonFillOf(WEB_QUOTE()), { oneLiner: '케이크 공방', products: '딸기 케이크, 레터링', pricing: '딸기 케이크 1호 42,000원, 레터링 추가금 3,000원' });
  assert.deepEqual(canonFillOf(WEB_QUOTE({ industry: 'flower', product: '장미 다발 1호', price: 35000, option: '', extra: 0 })),
    { oneLiner: '꽃집', products: '장미 다발 1호', pricing: '장미 다발 1호 35,000원' }, '크기를 떼는 것은 케이크뿐이다');
  assert.deepEqual(canonFillOf(WEB_QUOTE({ product: '', price: 0, option: '', extra: 0 })), { oneLiner: '케이크 공방', products: '', pricing: '' }, '업종만 골랐다');
  assert.equal(canonFillOf(WEB_QUOTE({ option: '레터링 추가금' })).pricing, '딸기 케이크 1호 42,000원, 레터링 추가금 3,000원', '추가금을 두 번 적지 않는다');
  assert.equal(canonFillOf(WEB_QUOTE({ price: 0, extra: 0 })).pricing, '', '값이 없는 상품에 0원을 적지 않는다');
  assert.deepEqual(['cake', 'flower', 'nail', 'photo', 'cup'].map(industry => canonFillOf(WEB_QUOTE({ industry })).oneLiner), ['케이크 공방', '꽃집', '네일샵', '사진관', '주문 제작 공방']);
  for (const bad of [null, [], {}, WEB_QUOTE({ industry: 'toString' })]) assert.equal(canonFillOf(bad), null);
  for (const f of CANON_FIELDS) assert.ok(String(canonFillOf(WEB_QUOTE({ product: '가'.repeat(60), option: '나'.repeat(60), price: 9999999, extra: 9999999 }))[f.key] || '').length <= f.max, f.key);
});

test('처음 할 일: 웹에서 넣은 값이 적힌 폼은 글만 다른 같은 줄이고, 손님 칸이 적혀 있으면 비었다고 말하지 않는다', () => {
  const values = canonFillOf(WEB_QUOTE()), of = (form, canon = {}) => fromSetup({ setups: [], canon: { ok: true, canon }, form: { typing: true, values, ...form } })[0];
  const web = of({ web: true }), typed = of({});
  assert.deepEqual(validateItem(web), []);
  assert.deepEqual([web.id, web.title, web.fp], [typed.id, typed.title, typed.fp]);
  assert.deepEqual([web.line, typed.line], ['웹에서 적은 내용을 확인합니다.', '네 칸만 적으면 됩니다.']);
  // 가장 작은 창(960)에서는 친구 이름 뒤로 열일곱 자까지 보인다
  assert.ok(web.line.length <= 17, web.line);
  assert.equal(web.detail.lead, '웹에서 적은 내용이 채워져 있습니다. 비어 있는 손님 칸을 채우고 바꿀 곳을 고친 뒤 저장하면 됩니다.');
  assert.equal(of({ web: true }, { audience: { targetCustomers: '돌잔치 앞둔 부모' } }).detail.lead, '웹에서 적은 내용이 채워져 있습니다. 바꿀 곳을 고친 뒤 저장하면 됩니다.');
  assert.deepEqual([web.detail.acts[0].disabled, web.detail.fields.map(f => f.value)], [false, ['케이크 공방', '', values.products, values.pricing]]);
});

test('처음 할 일: 적기 시작한 폼은 서는 조건이 풀려도 남고, 적은 값과 다른 곳의 글을 보인다', () => {
  const form = { typing: true, values: { oneLiner: '망원동 사진관' }, other: { products: '웨딩 스냅' } };
  const [it] = fromSetup({ setups: [], canon: { ok: true, canon: { identity: { oneLiner: '옛 값' } } }, form });
  assert.equal(it.id, 'setup:canon');
  assert.equal(it.detail.fields[0].value, '망원동 사진관');
  assert.equal(it.detail.fields[2].other, '다른 곳에서 적은 글: 웨딩 스냅');
  assert.equal(it.detail.acts[0].disabled, false);
  assert.ok(it.detail.preview.parts.some(p => p.filled === true && p.text === '망원동 사진관'));
  assert.deepEqual(fromSetup({ setups: [], canon: { ok: true, canon: {} }, form: { typing: false } }), []);
});

/* ── 장부 ── */
test('장부: 30일과 200줄을 넘으면 오래된 것부터 지우고, 꼴이 틀린 줄은 읽지 않는다', () => {
  let l = ledgerMark(null, 'collect:old', 'f', 'skip', NOW - (LEDGER_DAYS + 1) * 864e5);
  l = ledgerMark(l, 'collect:new', 'f', 'skip', NOW);
  assert.deepEqual(Object.keys(l.rows), ['collect:new']);
  let big = { v: 1, rows: {} };
  for (let i = 0; i < LEDGER_MAX + 20; i++) big.rows['ops:k' + i] = { fp: 'f', at: NOW - i * 1000, how: 'done' };
  big = ledgerPrune(big, NOW);
  assert.equal(Object.keys(big.rows).length, LEDGER_MAX);
  assert.ok(big.rows['ops:k0'] && !big.rows['ops:k' + (LEDGER_MAX + 5)]);
  assert.deepEqual(ledgerOf({ v: 1, rows: { 'nope:x': { fp: 'f', at: 1 }, 'ops:a': { fp: 1, at: 1 }, 'ops:b': { fp: 'f', at: 'x' } } }).rows, {});
  assert.deepEqual(ledgerOf({ v: 2, rows: { 'ops:a': { fp: 'f', at: 1 } } }).rows, {}, '모르는 판은 빈 장부');
  assert.deepEqual(ledgerOf('깨진 글').rows, {});
  assert.deepEqual(ledgerDrop(ledgerMark(null, 'ops:a', 'f', 'done', NOW), 'ops:a').rows, {});
});

const OPS = { data: { cards: [
  { id: 'inbox-l1', kind: 'lead', title: '이수진님 문의', detail: '가족사진 문의\n다음 주 토요일 가능한가요', draft: '안녕하세요 이수진님' },
  { id: 'inbox-l1', kind: 'lead', title: '이수진님 문의', detail: '같은 문의가 두 번', draft: '초안' },
  { id: 'b1', kind: 'balance', title: '박서준님 잔금 안내', detail: '잔금 15만 원', draft: '잔금 안내 초안' },
  { id: 't1', kind: 'tax', title: '부가세 자료 정리', detail: '이번 주까지' },
] } };
const QUEUE = { queue: [
  { key: 'quote:a1', say: '김민지님 견적 답장', then: '돌잔치 촬영 문의', tier: 1, acts: [{ id: 'copy', label: '초안 복사', kind: 'copy', run: { copy: '안녕하세요 김민지님' } }, { id: 'done', label: '보냈어요', kind: 'mark' }] },
  { key: 'backup:x', say: '업무 백업을 시작해 주세요', then: '백업 폴더를 고르세요', tier: 3, acts: [{ id: 'do', label: '백업 시작', kind: 'do' }] },
], later: [] };
const CHECK = () => ({
  checkup: { ...checkup(row('pc', 'ok', { word: '정상', open: { kind: 'aside', key: 'pc' } }), row('backup', 'warn', { word: '백업 필요' }), row('ai', 'idle')), actions: { backup: true } },
  office: office(row('todo', 'warn', { word: '일감 2건' }), row('site', 'idle', { setup: SETUPS[2].setup }), row('biz', 'idle', { open: { kind: 'nav', target: 'bizplan' } })),
});
const SNAP = { read: { picks: [{ id: 'c1', title: '청년 창업 지원사업', url: 'https://example.org/c1', fit: 80, deadline: day(2) }] } };
const SCHED = { ask: false, line: '매일 밤 11시에 저절로 점검합니다.', lineKind: 'wait', ranOnce: true, next: { kind: 'at', words: '오늘 밤 11시에' } };
const world = (more = {}) => ({ check: CHECK(), queue: QUEUE, ops: OPS, collect: { snap: SNAP }, setup: { canon: { ok: true, canon: {} } }, sched: SCHED, now: NOW, ...more });
const allRows = scene => [...scene.bands.setup.rows, ...scene.bands.now.rows, ...scene.bands.week.rows];

test('계약 검사: 어긴 칸을 모두 말하고, 낮춘 줄은 검사를 지난다', () => {
  const bad = { id: '틀린 열쇠', src: 'nope', band: 'later', title: 'x'.repeat(TITLE_MAX + 1), line: 1, meta: '', fp: '',
    detail: { kind: 'card', acts: [...FIVE.map((f, i) => ({ id: 'a' + i, label: f.label, kind: 'do', go: true, run: {} }))] } };
  const problems = validateItem(bad);
  for (const p of ['열쇠 꼴', '원천', '묶음', '제목 길이', '글 칸', '동작 넷까지', '노란 단추 하나까지']) assert.ok(problems.includes(p), p);
  assert.deepEqual(validateItem({ ...fromQueue(QUEUE)[1], detail: { kind: 'card', acts: [{ id: 'a', label: 'x', kind: 'do', run: {} }, { id: 'a', label: 'y', kind: 'do', run: {} }] } }), ['동작 열쇠 겹침']);
  assert.deepEqual(validateItem(null), ['줄이 아니다']);
  const low = degradeItem(bad);
  assert.deepEqual(validateItem(low), []);
  assert.equal(low.src, 'check');
  assert.match(low.id, ITEM_ID);
  for (const src of TODAY_SOURCES) assert.match(`${src}:a`, ITEM_ID);
  assert.deepEqual(LIST_BANDS, ['setup', 'now', 'week']);
});

test('글 다듬기: 자리 수, 해시, 열쇠, 제목 자르기', () => {
  assert.deepEqual([placeWords(1), placeWords(2), placeWords(10), placeWords(12), placeWords(0)], ['한 곳', '두 곳', '열 곳', '12곳', '0곳']);
  assert.equal(hashText('같은 글'), hashText('같은 글'));
  assert.notEqual(hashText('가'), hashText('나'));
  assert.equal(safeKey('quote:a1'), 'quote:a1');
  assert.match(safeKey('견적/1 번'), /^h[0-9a-z]{7,}$/);
  assert.equal(cutTitle('짧은 제목'), '짧은 제목');
  assert.equal(cutTitle('줄\n바꿈   겹친 빈칸'), '줄 바꿈 겹친 빈칸');
  const t = cutTitle('아주 긴 공고 이름 '.repeat(10));
  assert.ok(/[가-힣]…$/.test(t) && !/\s…$/.test(t) && t.length <= TITLE_MAX, t);
  // 가게 업무의 날짜는 읽는 말로 바꾸고, 적는 법을 알려 주는 줄과 파일 이름은 그대로 둔다
  const at = new Date(2026, 11, 15, 9).getTime();
  assert.equal(dayWords('2026-12-14 받은 문의 기록을 확인했습니다.\n픽업 2026-12-20 14:00\n2027-01-05까지', at), '12월 14일 받은 문의 기록을 확인했습니다.\n픽업 12월 20일 14:00\n2027년 1월 5일까지');
  for (const keep of ['날짜는 2026-12-14처럼 적으세요.', '견적_2026-12-14.xlsx', '예) 기준,영업시간,10:00~18:00,2026-12-14', 'T101,2026-12-14,종이상점']) assert.equal(dayWords(keep, at), keep);
});

/* ── 목록 장면 ── */
test('문의 묶음: 일감의 답장 초안과 견적 비서 문의가 한 줄이고, 같은 원천의 같은 문의는 한 번이다', () => {
  const m = buildTodayModel(world({ ui: { sel: 'queue:replies' } }));
  const s = m.scene;
  const replies = s.bands.now.rows.find(r => r.id === 'queue:replies');
  assert.deepEqual([replies.title, replies.meta, replies.line], ['문의 2건에 답하기', '', '김민지님 견적 답장, 이수진님 문의'], '건수는 제목에 있으니 오른쪽에 되풀이하지 않는다');
  assert.equal(s.detail.lead, '초안을 보낸 뒤 끝냈다고 표시하면 다음 문의가 펼쳐집니다.');
  assert.equal(s.detail.kind, 'reply');
  assert.deepEqual(s.detail.asks.map(a => a.key), ['queue:quote:a1', 'ops:inbox-l1']);
  assert.equal(s.detail.cur, 'queue:quote:a1');
  assert.deepEqual(s.detail.draft, { text: '안녕하세요 김민지님', label: '답장 초안' });
  assert.ok(s.controls.some(c => c.id === 'ask:ops:inbox-l1' && c.label === '이수진님 문의'));
  assert.ok(!allRows(s).some(r => r.id === 'queue:quote:a1' || r.id === 'ops:inbox-l1'), '묶인 문의는 따로 서지 않는다');
  const other = buildTodayModel(world({ ui: { sel: 'queue:replies', ask: 'ops:inbox-l1' } }));
  assert.equal(other.scene.detail.cur, 'ops:inbox-l1');
  assert.deepEqual(other.scene.detail.acts.map(a => a.id), ['ops:inbox-l1:copy', 'ops:inbox-l1:estimate', 'ops:inbox-l1:sent', 'ops:inbox-l1:skip']);
  const sent = other.resolve('act:ops:inbox-l1:sent');
  assert.deepEqual(sent, { slot: 'act', item: 'queue:replies', owner: 'ops:inbox-l1', fp: sent.fp, act: sent.act, step: 'press' });
  // resolve가 준 지문으로 장부에 적으면 그 문의만 묶음에서 빠진다(조정기가 끝냄을 적는 길, 3-4)
  const after = buildTodayModel(world({ ledger: ledgerMark(null, sent.owner, sent.fp, 'done', NOW), ui: { sel: 'queue:replies' } })).scene;
  assert.deepEqual(after.detail.asks.map(a => a.key), ['queue:quote:a1']);
  assert.equal(after.detail.lead, '초안을 보낸 뒤 끝냈다고 표시하면 목록에서 빠집니다.', '마지막 문의면 다음 문의를 말하지 않는다');
  assert.ok(!after.detail.acts.some(a => 'fp' in a), '장면의 동작에는 지문을 싣지 않는다');
  assert.deepEqual(other.resolve('act:ops:inbox-l1:sent').act.run, { ops: { id: 'inbox-l1', mark: 'sent' } });
});

/* AI 계정 이야기(2026-12-22 정리): 다시 로그인할 계정, 연결을 볼 계정, 로그인 기한이 다가온 계정, 곧 바닥나는 계정, 쓸 곳이 빈 단계 */
const SUB = { login: { id: 'a:1', source: 'auto', service: 'claude', state: 'needs-login' }, read: { id: 'b:2', source: 'auto', service: 'codex', state: 'error' }, until: { id: 'c:3', source: 'auto', service: 'claude', state: 'ok', loginUntil: NOW + 36e5 } };
const accountWorld = (rows, checks = [], more = {}) => ({ check: { checkup: checkup(row('pc', 'ok'), ...checks) }, queue: { queue: [QUEUE.queue[1], ...solioQueue(solioTodoItems({ subs: { rows } }, NOW), NOW).queue], later: [] }, sched: SCHED, now: NOW, ...more });
test('AI 계정 묶음: 계정 이야기는 둘부터 한 줄로 서고, 하나씩 펼치며, 단추와 지문은 저마다의 것 그대로다', () => {
  const low = row('ai', 'warn', { word: '사용량 적음', line: 'Codex 사용량 적음' }), idle = row('runtime', 'warn', { line: '쓸 곳이 빈 단계 1곳' });
  const m = buildTodayModel(accountWorld([SUB.login, SUB.read, SUB.until], [low, idle], { ui: { sel: 'queue:accounts' } })), s = m.scene, d = s.detail;
  const keys = d.asks.map(a => a.key);
  assert.deepEqual(new Set(keys), new Set(['queue:until:c:3', 'queue:login:a:1', 'queue:read:b:2', 'check:runtime', 'check:ai']));
  assert.deepEqual(s.bands.now.rows.map(r => r.id).sort(), ['queue:accounts', 'queue:backup:x'], '묶인 것은 따로 서지 않고, 가게 일은 제 줄로 선다');
  const line = s.bands.now.rows.find(r => r.id === 'queue:accounts');
  assert.deepEqual([line.title, line.line, line.friend.nick, s.count], ['AI 계정에서 5가지 확인하기', `${d.asks[0].who} 외 4가지`, '솔리오', 2]);
  assert.deepEqual([d.cur, d.more, d.unit], [keys[0], '함께 확인할 것', '가지'], '급한 것부터 펼친다');
  for (const key of keys) {
    const one = buildTodayModel(accountWorld([SUB.login, SUB.read, SUB.until], [low, idle], { ui: { sel: 'queue:accounts', ask: key } }));
    assert.equal(one.scene.detail.cur, key);
    assert.equal(one.scene.detail.acts.filter(a => a.go).length, 1, key + '의 노란 단추는 하나');
    for (const a of one.scene.detail.acts) { const to = one.resolve('act:' + a.id); assert.deepEqual([to.item, to.owner], ['queue:accounts', key]); assert.ok(to.fp && to.act.run); }
  }
  // 점검 줄의 표와 까닭은 묶음 안에서도 보인다
  const ai = d.asks.find(a => a.key === 'check:ai');
  assert.ok(ai.lead && Array.isArray(ai.table), JSON.stringify(ai));
  assert.equal(d.asks.every(a => a.said === '' && a.draft === ''), true, '손님 글이나 답장 초안으로 그리지 않는다');
});

test('AI 계정 묶음: 하나뿐이면 묶지 않고, 묶이거나 풀릴 때 보던 것을 그대로 따라간다', () => {
  const one = buildTodayModel(accountWorld([SUB.login], [], { ui: { sel: 'queue:accounts', ask: 'queue:read:b:2' } }));
  assert.deepEqual(one.scene.bands.now.rows.map(r => r.id).sort(), ['queue:backup:x', 'queue:login:a:1']);
  assert.deepEqual([one.scene.sel, one.moved], ['queue:login:a:1', { sel: 'queue:login:a:1', ask: null }], '하나만 남아 풀리면 남은 것을 고른다');
  const two = buildTodayModel(accountWorld([SUB.login, SUB.read], [], { ui: { sel: 'queue:read:b:2' } }));
  assert.deepEqual([two.scene.sel, two.scene.detail.cur, two.moved], ['queue:accounts', 'queue:read:b:2', { sel: 'queue:accounts', ask: 'queue:read:b:2' }], '원래 줄의 열쇠로 찾아와도 묶음에서 그것을 편다');
  // 앞서 다른 것을 펼쳐 둔 채로 찾아와도 방금 찾아온 것을 편다
  const found = buildTodayModel(accountWorld([SUB.login, SUB.read], [], { ui: { sel: 'queue:read:b:2', ask: 'queue:login:a:1' } }));
  assert.equal(found.scene.detail.cur, 'queue:read:b:2');
  const none = buildTodayModel(accountWorld([], [], { ui: { sel: 'queue:accounts' } }));
  assert.deepEqual([none.scene.sel, none.moved], ['queue:backup:x', null]);
  // 문의도 같다
  const quote = buildTodayModel(world({ ui: { sel: 'ops:inbox-l1' } }));
  assert.deepEqual([quote.scene.sel, quote.scene.detail.cur], ['queue:replies', 'ops:inbox-l1']);
});

test('AI 계정 묶음: 점검 줄로만 된 묶음은 일감이 아니다. 괜찮은 것 판의 일감 줄이 없는 일을 있다고 하지 않는다', () => {
  const rows = [row('ai', 'warn'), row('runtime', 'warn')], office2 = office(row('todo', 'warn'));
  const say = queue => Object.fromEntries(buildTodayList({ check: { checkup: checkup(...rows), office: office2 }, queue, sched: SCHED, now: NOW, ui: { sel: 'fine' } }).detail.groups.flatMap(g => g.rows).map(r => [r.key, r.state]));
  assert.deepEqual(say({ queue: [], later: [] }), { ai: 'listed', runtime: 'listed', todo: 'unsure' });
  assert.deepEqual(say({ queue: [QUEUE.queue[1]], later: [] }), { ai: 'listed', runtime: 'listed', todo: 'listed' });
});

test('묶음과 차례와 셈: 처음 할 일, 직접 하실 일, 접힌 이번 주 안에 할 일', () => {
  const s = buildTodayList(world());
  assert.deepEqual(s.bands.setup.rows.map(r => r.id), ['setup:' + safeKey('site-점검할 폴더 고르기')]);
  // 백업 일감이 대기열에 있어 점검의 백업 줄은 서지 않는다(조건 단위 겹침)
  assert.deepEqual(s.bands.now.rows.map(r => r.id), ['queue:replies', 'ops:b1', 'queue:backup:x']);
  assert.equal(s.bands.week.n, 2);
  assert.deepEqual(s.bands.week.rows, [], '접힌 동안 줄은 장면에 없다');
  assert.equal(s.count, 4);
  assert.deepEqual(allRows(s).map(r => r.no), [1, 2, 3, 4]);
  assert.deepEqual(s.head, { l1: '오늘 직접 하실 일은', l2: '네 가지입니다.', sub: '' });
  const noCard = buildTodayList(world({ queue: { queue: [QUEUE.queue[0]] } }));
  assert.deepEqual(noCard.bands.now.rows.map(r => r.id), ['queue:replies', 'ops:b1', 'check:backup']);
  const open = buildTodayList(world({ ui: { week: true } }));
  assert.deepEqual(open.bands.week.rows.map(r => r.id), ['collect:c1', 'ops:t1']);
  assert.equal(open.bands.setup.name, '처음 할 일');
});

test('머리 글의 표(3-1): 도는 중, 모으는 중, 첫날, 기본, 읽기 실패, 중간에 멈춤, 첫 점검 전, 다 끝남과 이번 주 규칙', () => {
  const at = { kind: 'at', words: '오늘 밤 11시에' }, soon = { kind: 'soon', words: '' }, off = { kind: 'off', words: '' };
  const done = '다 끝났습니다.';
  const cases = [
    [{ running: true, n: 3 }, '오늘 할 일을', '점검하는 중입니다.', ''],
    [{ running: true, n: 0, w: 1 }, '오늘 할 일을', '점검하는 중입니다.', '이번 주 안에 할 일 한 가지는 아래에 있습니다.'],
    [{ loading: true, n: 0 }, '오늘 할 일을', '모으는 중입니다.', ''],
    [{ loading: true, n: 2 }, '오늘 직접 하실 일은', '지금까지 두 가지입니다.', ''],
    [{ n: 2, setupOnly: true, fresh: true }, '반갑습니다.', '두 가지만 해 두세요.', ''],
    [{ n: 2, setupOnly: true, fresh: false }, '오늘 직접 하실 일은', '두 가지입니다.', ''],
    [{ n: 4, w: 3 }, '오늘 직접 하실 일은', '네 가지입니다.', ''],
    [{ n: 0, failed: 2 }, '오늘 보이는 일은', '없습니다.', '두 곳을 읽지 못해 다 확인하지는 못했습니다.'],
    [{ n: 0, failed: 1, w: 3 }, '오늘 보이는 일은', '없습니다.', '한 곳을 읽지 못해 다 확인하지는 못했습니다. 이번 주 안에 할 일 세 가지는 아래에 있습니다.'],
    [{ n: 0, halted: true, next: at }, '오늘 보이는 일은', '없습니다.', '점검이 중간에 멈춰 다 확인하지는 못했습니다.'],
    [{ n: 0, failed: 1, halted: true }, '오늘 보이는 일은', '없습니다.', '한 곳을 읽지 못해 다 확인하지는 못했습니다.'],
    [{ n: 2, halted: true }, '오늘 직접 하실 일은', '두 가지입니다.', ''],
    [{ n: 0, ranOnce: false, first: at }, '준비를 마쳤습니다.', '오늘 밤 11시에 첫 점검을 합니다.', ''],
    [{ n: 0, ranOnce: false, first: soon }, '준비를 마쳤습니다.', '잠시 뒤 첫 점검을 합니다.', ''],
    [{ n: 0, ranOnce: false, first: off }, '준비를 마쳤습니다.', '아래 점검 단추를 누르면 첫 점검을 합니다.', ''],
    [{ n: 0, next: at }, '오늘 할 일은', done, '오늘 밤 11시에 다시 점검하고, 새로 생긴 일만 여기에 올립니다.'],
    [{ n: 0, next: soon }, '오늘 할 일은', done, '잠시 뒤 다시 점검하고, 새로 생긴 일만 여기에 올립니다.'],
    [{ n: 0, next: off }, '오늘 할 일은', done, '다시 점검하면 새로 생긴 일만 여기에 올립니다.'],
    [{ n: 0, w: 2, next: at }, '오늘 할 일은', done, '오늘 밤 11시에 다시 점검하고, 새로 생긴 일만 여기에 올립니다. 이번 주 안에 할 일 두 가지는 아래에 있습니다.'],
  ];
  for (const [args, l1, l2, sub] of cases) assert.deepEqual(listHead(args), { l1, l2, sub }, JSON.stringify(args));
});

test('괜찮은 것 판: 괜찮음, 확인하지 못함, 오늘 목록에 있음과 미뤄 둔 일', () => {
  const s = buildTodayList(world({ ui: { sel: 'fine' } }));
  assert.equal(s.detail.kind, 'fine');
  const say = Object.fromEntries(s.detail.groups.flatMap(g => g.rows).map(r => [r.key, `${r.state}:${r.say}`]));
  assert.deepEqual(say, {
    pc: 'ok:정상', backup: 'listed:오늘 목록에 있습니다', ai: 'unsure:확인하지 못함',
    todo: 'listed:오늘 목록에 있습니다', site: 'listed:오늘 목록에 있습니다', biz: 'unsure:확인하지 못함',
  });
  assert.deepEqual(s.detail.groups.map(g => [g.name, g.n]), [['PC와 파일', '1가지'], ['AI 도구', ''], ['손님과 일', ''], ['사이트와 사업', '']], '묶음 수도 괜찮음만 센다. 더하면 제목의 수다');
  assert.equal(s.fine.label, '괜찮은 것 1가지, 확인하지 못한 것 2가지');
  assert.deepEqual(s.controls.filter(c => c.slot === 'open').map(c => c.id), ['open:pc', 'open:backup', 'open:ai', 'open:site', 'open:biz'], '일감 자리는 이 목록 자신이라 「열기」가 없다');
  // 조건이 미룸에만 있는 경고 줄은 「미뤄 두었습니다」. 솔리오 자리 공모전이 모은 자료 줄로 간 사업 줄은 처음 설정이 없어도 「오늘 목록에 있습니다」
  const bizWarn = row('biz', 'warn', { why: [{ c: 'first', info: true, text: '' }, { c: 'contests', from: 'solio', n: 1 }], setup: SETUPS[0].setup });
  const check = { checkup: checkup(row('backup', 'warn')), office: office(row('todo', 'warn'), bizWarn) };
  const later = buildTodayList({ check, queue: { queue: [], later: [{ key: 'backup:y' }, { key: 'todo:z' }] }, collect: { snap: SNAP }, sched: SCHED, now: NOW, ui: { sel: 'fine' } });
  const lsay = Object.fromEntries(later.detail.groups.flatMap(g => g.rows).map(r => [r.key, `${r.state}:${r.say}`]));
  assert.deepEqual(lsay, { backup: 'listed:미뤄 두었습니다', todo: 'listed:미뤄 두었습니다', biz: 'listed:오늘 목록에 있습니다' });
  const news = row('biz', 'warn', { why: [{ c: 'competitors', from: 'dept', n: 1, card: 'competitors:dmk:read:' }] });
  const seen = buildTodayList({ check: { office: office(news) }, queue: { queue: [], past: ['competitors:dmk:read:r1'] }, sched: SCHED, now: NOW, ui: { sel: 'fine' } });
  assert.deepEqual(seen.detail.groups.flatMap(g => g.rows).map(r => `${r.state}:${r.say}`), ['listed:확인했습니다']);
  assert.equal(later.fine.label, '괜찮은 것 0가지');
  assert.equal(later.count, 0, '정본을 읽지 못하면 정본 폼은 서지 않는다');
});

test('괜찮은 것 판: 첫 점검 전에는 못 읽은 것이 아니라 「점검 전」이다. 점검이 한 번 돌았거나 중간에 멈췄으면 「확인하지 못함」이다', () => {
  const check = { checkup: checkup(row('pc', 'ok'), row('ai', 'idle', { unread: true, word: '확인 전' })), office: office(row('site', 'idle', { unread: true, word: '확인 전' })) };
  const say = (sched, more = {}) => { const s = buildTodayList({ check: { ...check, ...more }, sched, now: NOW, ui: { sel: 'fine' } }); return [s.detail.groups.flatMap(g => g.rows).filter(r => r.state === 'unsure').map(r => r.say), s.fine.label, s.fine.unsure]; };
  assert.deepEqual(say({ ...SCHED, ranOnce: false }), [['점검 전', '점검 전'], '괜찮은 것 1가지, 점검 전 2가지', 2]);
  assert.deepEqual(say(SCHED), [['확인하지 못함', '확인하지 못함'], '괜찮은 것 1가지, 확인하지 못한 것 2가지', 2]);
  assert.deepEqual(say({ ...SCHED, ranOnce: false }, { run: { stage: 'aborted', officeStarted: true } }), [['확인하지 못함', '확인하지 못함'], '괜찮은 것 1가지, 확인하지 못한 것 2가지', 2], '점검이 중간에 멈춘 날');
});

test('괜찮은 것 판: 아직 시작하지 않은 것은 제 낱말로 서고, 확인하지 못한 것으로 세지 않는다', () => {
  const say = check => { const s = buildTodayList({ check, sched: SCHED, now: NOW, ui: { sel: 'fine' } }); return [Object.fromEntries(s.detail.groups.flatMap(g => g.rows).map(r => [r.key, `${r.state}:${r.say}`])), s.fine.label]; };
  assert.deepEqual(say({ checkup: checkup(row('pc', 'ok'), row('ai', 'idle', { word: '연결 전' }), row('backup', 'idle', { word: '첫 백업 전' })), office: office(row('rsi', 'idle', { word: '잰 적 없음' }), row('biz', 'idle', { word: '조사 전' })) }),
    [{ pc: 'ok:양호', backup: 'unset:첫 백업 전', ai: 'unset:연결 전', rsi: 'unset:잰 적 없음', biz: 'unset:조사 전' }, '괜찮은 것 1가지']);
  // 같은 낱말이라도 아직 읽지 못한 줄이면 확인하지 못한 것이다
  assert.deepEqual(say({ office: office(row('sns', 'idle', { word: '진단 전', unread: true })) }), [{ sns: 'unsure:확인하지 못함' }, '괜찮은 것 0가지, 확인하지 못한 것 1가지']);
  // 처음 할 일에서 넘긴 줄도 같은 낱말로 선다
  const id = 'setup:' + safeKey('sns-점검할 폴더 고르기');
  const check = { office: office(row('sns', 'idle', { word: '진단 전', setup: SETUPS[2].setup })) };
  const open = buildTodayModel({ check, sched: SCHED, now: NOW, ui: {} });
  const fp = open.resolve(open.scene.controls.find(c => c.act === 'later')?.id || `act:${id}:later`)?.fp;
  assert.ok(fp, '넘기는 동작의 지문');
  const skipped = buildTodayList({ check, sched: SCHED, now: NOW, ledger: ledgerMark(null, id, fp, 'skip', NOW), ui: { sel: 'fine' } });
  assert.deepEqual(skipped.detail.groups.flatMap(g => g.rows).map(r => [r.key, r.state, r.say]), [['sns', 'unset', '진단 전']]);
});

test('처음 할 일 넘기기와 되돌리기: 넘긴 지문이 같으면 숨고, 장부에서 빼면 다시 선다', () => {
  const m = buildTodayModel(world({ ui: { sel: 'setup:' + safeKey('site-점검할 폴더 고르기') } }));
  const later = m.resolve('act:' + m.scene.sel + ':later');
  assert.deepEqual([later.slot, later.step, later.act.kind, later.act.run], ['act', 'press', 'skip', { ledger: 'skip' }]);
  const fp = fromSetup({ setups: [{ key: 'site', setup: SETUPS[2].setup }] })[0].fp;
  const ledger = ledgerMark(null, m.scene.sel, fp, 'skip', NOW);
  const hidden = buildTodayList(world({ ledger }));
  assert.equal(hidden.bands.setup.rows.length, 0);
  assert.equal(nextAfter(m.scene, m.scene.sel), 'queue:replies');
  const back = buildTodayList(world({ ledger: ledgerDrop(ledger, m.scene.sel) }));
  assert.equal(back.bands.setup.rows.length, 1);
  // 넘긴 뒤 글이 바뀌면(지문이 다르면) 다시 선다
  const changed = buildTodayList(world({ ledger: ledgerMark(null, m.scene.sel, 'old-fp', 'skip', NOW) }));
  assert.equal(changed.bands.setup.rows.length, 1);
});

test('직접 하실 일과 처음 할 일에는 모두 넘기는 단추가 하나 있다. 원천이 낸 넘기기는 그대로 쓰고, 이번 주의 줄에는 더하지 않는다', () => {
  const agenda = { id: 'm1', title: '거래처 미팅', detail: '오후에 만납니다.', at: NOW + 36e5 };
  const full = { key: 'quote:a2', say: '박서준님 견적 답장', then: '간식 문의', tier: 1, acts: ['mail', 'copy', 'mark', 'go'].map((kind, i) => ({ id: 'a' + i, label: '단추 ' + i, kind, run: {} })) };
  const all = world({ queue: { ...QUEUE, agenda, queue: [...QUEUE.queue, full] } }), at = (sel, ask) => buildTodayModel({ ...all, ui: { sel, ask, week: true } });
  const base = at().scene, passes = s => s.detail.acts.filter(a => a.kind === 'skip').map(a => [a.id, a.label]);
  for (const r of [...base.bands.setup.rows, ...base.bands.now.rows]) assert.equal(passes(at(r.id).scene).length, 1, r.id);
  assert.deepEqual(base.bands.setup.rows.map(r => passes(at(r.id).scene)[0][1]), base.bands.setup.rows.map(() => '나중에 하기'));
  assert.deepEqual(passes(at('queue:agenda-m1').scene), [['queue:agenda-m1:skip', '오늘은 넘기기']]);
  // 원천이 낸 동작 넷은 그대로 두고 맨 끝에 선다. 노란 단추도 그대로다
  const four = at('queue:replies', 'queue:quote:a2').scene.detail.acts;
  assert.deepEqual(four.map(a => [a.label, a.go]), [['단추 0', true], ['단추 1', false], ['단추 2', false], ['단추 3', false], ['오늘은 넘기기', false]]);
  assert.ok(base.bands.week.rows.every(r => !at(r.id).scene.detail.acts.some(a => a.label === '오늘은 넘기기')));
});

test('할 일을 오늘은 모두 넘겼으면 괜찮은 것 판의 일감 줄도 미뤄 두었다고 말한다. 확인하지 못한 것으로 세지 않는다', () => {
  const day = more => ({ check: { checkup: checkup(row('pc', 'ok')), office: office(row('todo', 'warn')) }, queue: { queue: [QUEUE.queue[1]], later: [] }, sched: SCHED, now: NOW, ...more });
  const m = buildTodayModel(day({})), id = m.scene.bands.now.rows[0].id, press = buildTodayModel(day({ ui: { sel: id } })).resolve(`act:${id}:skip`);
  const todo = x => x.scene.detail.groups.flatMap(g => g.rows).find(r => r.key === 'todo'), fine = ledger => buildTodayModel(day({ ledger, ui: { sel: 'fine' } }));
  assert.deepEqual([todo(fine(null)).state, m.scene.fine.unsure], ['listed', 0]);
  const passed = fine(ledgerMark(null, press.owner, press.fp, 'today', NOW));
  assert.deepEqual([passed.scene.bands.now.rows.length, todo(passed).state, todo(passed).say, passed.scene.fine.unsure], [0, 'listed', '미뤄 두었습니다', 0]);
  assert.ok(Object.values(passed.tally.bots).every(b => b.miss === 0), JSON.stringify(passed.tally.bots));
});

test('오늘은 넘긴 줄은 그날에만, 글이 그대로일 때만 숨는다. 점검 줄이면 괜찮은 것 판이 미뤄 두었다고 말한다', () => {
  const day = more => world({ queue: { queue: [QUEUE.queue[0]] }, ...more }), m = buildTodayModel(day({ ui: { sel: 'check:backup' } })), press = m.resolve('act:check:backup:skip');
  assert.deepEqual([press.act.run, press.act.undo, m.tally.off], [{ ledger: 'today' }, true, 0]);
  const ledger = ledgerMark(null, press.owner, press.fp, 'today', NOW), later = (more = {}) => buildTodayModel(day({ ledger, ui: { sel: 'fine' }, ...more })), has = x => allRows(x.scene).some(r => r.id === 'check:backup');
  const hid = later();
  assert.deepEqual([has(hid), hid.tally.off, hid.tally.total.now], [false, 1, m.tally.total.now - 1]);
  assert.deepEqual(hid.scene.detail.groups.flatMap(g => g.rows).filter(r => r.key === 'backup').map(r => [r.state, r.say]), [['listed', '미뤄 두었습니다']]);
  assert.deepEqual([has(later({ now: NOW + 864e5 })), later({ now: NOW + 864e5 }).tally.off], [true, 0], '다음 날에는 다시 선다');
  assert.equal(has(later({ ledger: ledgerMark(null, press.owner, 'old-fp', 'today', NOW) })), true, '글이 바뀌면 그날에도 다시 선다');
  // 묶음에서는 그 하나만 빠진다
  const r = buildTodayModel(world({ ui: { sel: 'queue:replies' } })).resolve('act:queue:quote:a1:skip');
  const rest = buildTodayModel(world({ ledger: ledgerMark(null, r.owner, r.fp, 'today', NOW), ui: { sel: 'queue:replies' } }));
  assert.deepEqual([rest.scene.detail.asks.map(a => a.key), rest.tally.off], [['ops:inbox-l1'], 1]);
});

test('도는 동안: 고른 줄의 자세히를 지키고, 고른 줄이 없으면 도는 차례를 보인다', () => {
  const running = { ...CHECK(), run: { stage: 'checkup', officeStarted: false } };
  const kept = buildTodayList(world({ check: running, ui: { sel: 'queue:replies' } }));
  assert.equal(kept.phase, 'running');
  assert.equal(kept.detail.id, 'queue:replies');
  assert.equal(kept.run.head, '지금 점검 중');
  assert.deepEqual(kept.foot.progress && kept.foot.progress.label, `점검 중 1 / ${kept.run.total}`);
  assert.deepEqual(kept.controls.filter(c => c.slot === 'fixed').map(c => c.id), ['week', 'fine'], '도는 동안 점검 단추와 시각 줄은 서지 않는다');
  const empty = buildTodayList({ check: { ...running, checkup: checkup(row('pc', 'idle')), office: office() }, sched: SCHED, now: NOW });
  assert.equal(empty.sel, null);
  assert.equal(empty.detail, null);
  assert.deepEqual(empty.run.steps.map(x => x.state), ['now']);
});

test('하는 중, 복사 직후 0.6초 동안의 보냈어요 막기, 그 뒤 노란 단추가 보냈어요로 옮겨 가는 것', () => {
  const sel = 'queue:replies', owner = 'queue:quote:a1';
  const busy = buildTodayList(world({ ui: { sel, busy: { [busyKey(owner, 'copy')]: true } } }));
  assert.equal(busy.bands.now.rows.find(r => r.id === sel).meta, '하는 중');
  assert.equal(busy.controls.find(c => c.id === `act:${owner}:copy`).off, true);
  const just = buildTodayList(world({ ui: { sel, copied: { [owner]: NOW - 100 } } }));
  assert.equal(just.controls.find(c => c.id === `act:${owner}:done`).off, true);
  const after = buildTodayList(world({ ui: { sel, copied: { [owner]: NOW - COPY_GUARD_MS } } }));
  assert.equal(after.controls.find(c => c.id === `act:${owner}:done`).off, false);
  // 누르기 전과 막는 동안에는 초안 쪽이 노랗고, 그 뒤에는 보냈어요가 노랗다. 단추의 차례는 그대로다
  const plain = buildTodayList(world({ ui: { sel } })), yellow = s => s.detail.acts.filter(a => a.go).map(a => a.id);
  assert.deepEqual([yellow(plain), yellow(just), yellow(after)], [yellow(plain), yellow(plain), [`${owner}:done`]]);
  assert.ok(yellow(plain).length === 1 && yellow(plain)[0] !== `${owner}:done`);
  assert.deepEqual(after.detail.acts.map(a => a.id), plain.detail.acts.map(a => a.id));
  // 복사한 뒤에 그 글이 달라졌으면 복사했다는 표시와 말을 거두고, 새 글을 다시 복사하게 한다. 복사 말고 다른 일이 남긴 말은 그대로 보인다
  const wrote = (text, note) => buildTodayList(world({ ui: { sel, copied: { [owner]: NOW - COPY_GUARD_MS }, wrote: { [owner]: { id: 'copy', text } }, notes: { [owner]: note } } })), said = { text: '초안을 복사했습니다.', fail: false, copied: true };
  const run = JSON.stringify(buildTodayModel(world({ ui: { sel } })).resolve(`act:${owner}:copy`).act.run ?? null);
  assert.deepEqual([run, '"앞 글"'].map(x => wrote(x, said)).map(s => [yellow(s), s.detail.note]), [[[`${owner}:done`], said.text], [yellow(plain), plain.detail.note]]);
  // 방금 누르신 일의 답이라는 표시(told)는 잘된 답에만 붙는다. 거둔 말과 누르기 전에는 없다
  assert.deepEqual([wrote(run, said), wrote('"앞 글"', said), plain].map(s => s.detail.told === true), [true, false, false]);
  for (const [text, fail] of [['복사하지 못했습니다.', true], ['파일 둘을 만들고 폴더를 열었습니다.', false]]) { const s = wrote('"앞 글"', { text, fail, copied: false }); assert.deepEqual([s.detail.note, s.detail.told === true], [text, !fail]); }
  assert.equal(textKey({ run: { work: { quote: { id: 'q' }, today: '2026-12-22' } } }), textKey({ run: { work: { quote: { id: 'q' }, today: '2026-12-23' } } }), '견적 글은 날이 바뀌어도 같은 글이다');
});

test('일감 자리는 이 목록 자신이라 괜찮은 것에 「열기」가 서지 않고, 자동 답변 자리로 가는 일감은 그대로 열린다', () => {
  const openOf = todo => {
    const s = buildTodayList({ check: { checkup: checkup(row('pc', 'ok')), office: office(todo) }, queue: { queue: [] }, sched: SCHED, now: NOW, ui: { sel: 'fine' } });
    const r = s.detail.groups.flatMap(g => g.rows).find(x => x.key === 'todo');
    return [r.open, s.controls.some(c => c.slot === 'open' && c.id === 'open:todo')];
  };
  assert.deepEqual(openOf(row('todo', 'ok')), [false, false]);
  assert.deepEqual(openOf(row('todo', 'ok', { open: { kind: 'office-feature', feature: 'auto-reply', deptId: 'd1' } })), [true, true]);
});

test('동의 글을 펼친 동작은 확인과 닫기로 서고, 노란 단추는 확인 하나다', () => {
  const fixes = { backup: { id: 'start', label: '백업 시작', consent: { ...collectConsent(['oneLiner', 'industry'], true), confirm: '복사하고 시작', cancel: '닫기' } } };
  const m = buildTodayModel(world({ check: { ...CHECK(), fixes }, queue: { queue: [QUEUE.queue[0]] }, ui: { sel: 'check:backup' } }));
  const act = m.scene.controls.filter(c => c.slot === 'act');
  assert.deepEqual(act.map(c => [c.id, c.label, c.go]), [['ok:check:backup:fix', '복사하고 시작', true], ['no:check:backup:fix', '닫기', false], ['act:check:backup:open', '업무 파일 백업 열기'.replace('업무 파일 ', ''), false], ['act:check:backup:skip', '오늘은 넘기기', false]]);
  assert.equal(m.resolve('ok:check:backup:fix').step, 'confirm');
  assert.equal(m.resolve('no:check:backup:fix').step, 'cancel');
  assert.deepEqual(m.resolve('ok:check:backup:fix').act.run, { fix: { key: 'backup', id: 'start' } });
  // 동의 글은 수집기가 주는 모양 그대로 들어온다. 다시 켜야 하는 까닭과 보내는 내용, 세계은행 한 줄이 빠짐없이 보인다
  const cs = m.scene.detail.acts[0].consent;
  assert.ok(cs.text.startsWith(COLLECT_TEXT.consentAgain + ' ') && cs.text.endsWith(COLLECT_TEXT.consentHead), cs.text);
  assert.deepEqual(cs.points, ['보내는 내용: 한 줄 소개, 업종', COLLECT_TEXT.consentMarket]);
});

test('노랑은 화면 전체에 하나: 자세히의 노란 단추가 있으면 점검 단추는 노랗지 않다', () => {
  const scenes = [
    buildTodayList(world()), buildTodayList(world({ ui: { sel: 'fine' } })), buildTodayList(world({ ui: { sel: 'ops:b1' } })),
    buildTodayList({ check: CHECK(), sched: SCHED, now: NOW, ui: { sel: 'fine' } }),
  ];
  for (const s of scenes) assert.ok(s.controls.filter(c => c.go).length <= 1, s.sel);
  assert.equal(scenes[1].controls.find(c => c.id === 'sweep').go, true, '괜찮은 것 판에는 노란 동작이 없어 점검 단추가 노랗다');
  assert.equal(scenes[2].controls.find(c => c.id === 'sweep').go, false);
  assert.equal(scenes[0].controls.find(c => c.id === 'sweep').label, TODAY_CTA.backup);
});

test('점검 단추 글: 이번 실행에 끝난 회차 뒤에만 다시이고, 저절로 돈 회차 뒤 백업 단추는 그대로다', () => {
  const sweep = check => buildTodayList({ check, sched: SCHED, now: NOW }).controls.find(c => c.id === 'sweep');
  const base = { checkup: { ...checkup(row('pc', 'ok', { result: 'done' })), actions: {} }, office: office() };
  assert.equal(sweep(base).label, TODAY_CTA.plain);
  assert.equal(sweep({ ...base, run: { stage: 'done' } }).label, TODAY_CTA.plainAgain);
  const bk = { ...base, checkup: { ...base.checkup, actions: { backup: true } } };
  assert.equal(sweep({ ...bk, run: { stage: 'done', auto: true } }).label, TODAY_CTA.backup);
  assert.equal(sweep({ ...bk, run: { stage: 'done' } }).label, TODAY_CTA.backupAgain);
  assert.equal(sweep({ ...base, run: { stage: 'aborted' } }).label, TODAY_CTA.plainAgain, '하나라도 돈 뒤 멈춘 회차');
  assert.equal(sweep({ checkup: { visible: true, rows: [], actions: {} }, office: office() }).off, true, '점검할 줄이 없으면 막는다');
});

test('읽기 실패와 시각 묻기: 상태줄의 글과 단추', () => {
  const failed = buildTodayList(world({ ops: { state: 'failed' }, collect: { state: 'failed' } }));
  assert.equal(failed.foot.failLine, '두 곳을 읽지 못했습니다.');
  assert.ok(failed.controls.some(c => c.id === 'reread'));
  assert.ok(!allRows(failed).some(r => r.id.startsWith('ops:') || r.id.startsWith('collect:')));
  // 일감의 방 가운데 하나만 읽지 못했으면(partial) 읽은 줄은 서고, 읽지 못한 곳으로 센다
  const part = buildTodayList(world({ queue: { ...QUEUE, state: 'partial' } }));
  assert.equal(part.foot.failLine, '한 곳을 읽지 못했습니다.');
  assert.ok(allRows(part).some(r => r.id.startsWith('queue:')), '읽은 일감 줄은 그대로 선다');
  const ask = buildTodayList(world({ sched: { ...SCHED, ask: true } }));
  assert.equal(ask.foot.ask, true);
  assert.equal(ask.foot.line, '');
  assert.deepEqual(ask.controls.filter(c => c.slot === 'fixed').map(c => c.id), ['week', 'fine', 'ask-move', 'ask-keep', 'sweep']);
  const quiet = buildTodayList(world({ sched: { ...SCHED, ask: true, lineKind: 'stop', line: '저절로 점검을 마치지 못했습니다.' } }));
  assert.equal(quiet.foot.ask, false, '멈춤 글이 묻기보다 앞선다');
  assert.equal(quiet.foot.line, '저절로 점검을 마치지 못했습니다.');
  // 끝까지 돌지 못한 회차: 아래 줄이 멈췄다고 말하고 묻기는 물러난다. 세 번 다 멈춘 저절로 점검은 제 글이 앞선다
  const cutRun = { stage: 'aborted', officeStarted: true, auto: false };
  const cut = buildTodayList(world({ check: { ...CHECK(), run: cutRun }, sched: { ...SCHED, ask: true } }));
  assert.deepEqual([cut.phase, cut.foot.ask, cut.foot.line], ['idle', false, '점검이 중간에 멈췄습니다. 다시 점검하면 남은 것을 확인합니다.']);
  assert.ok(cut.controls.some(c => c.id === 'sweep' && !c.off), '바로 다시 점검할 수 있다');
  const tried = buildTodayList(world({ check: { ...CHECK(), run: { ...cutRun, auto: true } }, sched: { ...SCHED, lineKind: 'stop', line: '저절로 점검을 마치지 못했습니다.' } }));
  assert.equal(tried.foot.line, '저절로 점검을 마치지 못했습니다.');
});

test('좁은 판: 목록이 자리를 채우고, 연 줄은 덮는 판에서 앞뒤로 옮긴다', () => {
  const list = buildTodayList(world({ ui: { narrow: true } }));
  assert.equal(list.detail, null);
  assert.ok(list.controls.some(c => c.slot === 'row'));
  const sheet = buildTodayModel(world({ ui: { narrow: true, open: true, sel: 'ops:b1' } }));
  const s = sheet.scene;
  assert.deepEqual([s.open, s.detail.id, s.detail.pos, s.detail.of], [true, 'ops:b1', 3, 4]);
  assert.deepEqual(s.controls.filter(c => c.slot === 'fixed').map(c => `${c.id}:${c.off}`), ['back:false', 'prev:false', 'next:false']);
  assert.ok(!s.controls.some(c => c.slot === 'row'), '덮는 판이 열리면 목록 단추는 없다');
  assert.equal(sheet.resolve('back').fixed, 'back');
  const first = buildTodayList(world({ ui: { narrow: true, open: true, sel: allRows(list)[0].id } }));
  assert.equal(first.controls.find(c => c.id === 'prev').off, true);
  // 괜찮은 것은 목록의 맨 끝이다. 앞은 마지막 줄이고 다음은 없다. 할 일이 하나도 없는 날에는 갈 곳이 없어 둘 다 쉰다
  const edges = scene => ['prev', 'next'].map(id => scene.controls.find(c => c.id === id).off);
  const fine = buildTodayList(world({ ui: { narrow: true, open: true, sel: 'fine' } }));
  assert.equal(fine.detail.kind, 'fine');
  assert.deepEqual(edges(fine), [false, true]);
  const calm = buildTodayList({ check: { checkup: checkup(row('pc', 'ok'), row('backup', 'ok')) }, sched: SCHED, now: NOW, ui: { narrow: true, open: true, sel: 'fine' } });
  assert.deepEqual([calm.count, calm.detail.kind], [0, 'fine']);
  assert.deepEqual(edges(calm), [true, true]);
});

test('메뉴: 오른쪽 클릭한 줄의 동작에 따라 칸이 서고, resolve가 그 동작을 준다', () => {
  const m = buildTodayModel(world({ ui: { week: true, menu: 'collect:c1' } }));
  assert.deepEqual(m.scene.menu, { id: 'collect:c1', items: ['menu-open', 'menu-orig', 'menu-skip'] });
  assert.equal(m.resolve('menu-orig').act.id, 'look');
  assert.equal(m.resolve('menu-skip').act.kind, 'skip');
  const r = buildTodayModel(world({ ui: { menu: 'queue:replies' } }));
  assert.deepEqual(r.scene.menu.items, ['menu-open', 'menu-copy']);
  assert.equal(r.resolve('menu-copy').owner, 'queue:quote:a1');
  assert.equal(buildTodayList(world({ ui: { menu: '없는 줄' } })).menu, null);
});

test('알림과 resolve: 되돌리기 단추, 없는 열쇠는 null', () => {
  const m = buildTodayModel(world({ ui: { toast: { text: '끝냈습니다', undo: true } } }));
  assert.deepEqual(m.scene.toast, { text: '끝냈습니다', undo: true });
  assert.equal(m.resolve('undo').fixed, 'undo');
  assert.equal(m.resolve('없는 단추'), null);
  assert.equal(m.resolve(undefined), null);
  assert.equal(buildTodayModel(world({ ui: { toast: { text: '복사했습니다' } } })).resolve('undo'), null);
  const row1 = m.scene.controls.find(c => c.slot === 'row');
  assert.equal(m.resolve(row1.id).item, row1.id.slice(4));
});

test('nextAfter: 끝낸 줄의 바로 뒤, 마지막이면 바로 앞', () => {
  const s = buildTodayList(world());
  const order = allRows(s).map(r => r.id);
  assert.equal(nextAfter(s, order[0]), order[1]);
  assert.equal(nextAfter(s, order.at(-1)), order.at(-2));
  assert.equal(nextAfter(s, '없는 줄'), null);
});

test('처음 안내 줄을 넘길 때의 알림 글은 다시 여는 자리(설정)를 말하고, 다른 처음 할 일의 넘기기는 글을 따로 싣지 않는다(설계 4회차 GA1)', () => {
  const items = fromSetup({ firstrunDue: true, opsNoFolder: true });
  const fr = items.find(i => i.id === 'setup:firstrun'), ops = items.find(i => i.id === 'setup:ops-folder');
  const frLater = fr.detail.acts.find(a => a.kind === 'skip'), opsLater = ops.detail.acts.find(a => a.kind === 'skip');
  assert.equal(frLater.said, '처음 안내는 설정에서 언제든 다시 열 수 있습니다.');
  assert.equal(frLater.undo, true);
  assert.equal('said' in opsLater, false);
  assert.deepEqual(validateItem(fr), []);
});

test('오른쪽 클릭 메뉴의 넘기기와 줄의 동작은 그 줄의 지문을 resolve로 주고, 그 지문으로 적으면 줄이 빠진다', () => {
  const m = buildTodayModel(world({ ui: { menu: 'collect:c1', week: true } }));
  const r = m.resolve('menu-skip');
  assert.equal(r.item, 'collect:c1');
  assert.equal(r.owner, 'collect:c1');
  assert.ok(typeof r.fp === 'string' && r.fp);
  const gone = buildTodayModel(world({ ledger: ledgerMark(null, r.owner, r.fp, 'skip', NOW), ui: { week: true } })).scene;
  assert.ok(!gone.bands.week.rows.some(x => x.id === 'collect:c1'));
  const b = buildTodayModel(world({ ui: { sel: 'ops:b1' } }));
  const press = b.scene.controls.find(c => c.slot === 'act' && c.go);
  assert.ok(b.resolve(press.id).fp);
});

test('한 일을 마친 줄은 노란 단추를 다음 단추로 옮기고(next), 복사한 뒤의 보냈어요가 그보다 먼저다', () => {
  const sel = 'queue:replies', owner = 'queue:quote:a1', yellow = s => s.detail.acts.filter(a => a.go).map(a => a.id);
  const plain = buildTodayList(world({ ui: { sel } }));
  // 조정기는 누른 그때의 지문과 그 단추가 하는 일을 함께 적는다
  const was = buildTodayModel(world({ ui: { sel } })).resolve(`act:${owner}:done`);
  const mark = { id: 'done', fp: JSON.stringify(was.fp ?? null), run: JSON.stringify(was.act.run ?? null) };
  const moved = buildTodayList(world({ ui: { sel, next: { [owner]: mark } } }));
  assert.notDeepEqual(yellow(plain), [`${owner}:done`]);
  assert.deepEqual(yellow(moved), [`${owner}:done`]);
  assert.deepEqual(moved.detail.acts.map(a => a.id), plain.detail.acts.map(a => a.id));
  // 다음 단추가 다른 단추여도, 복사하고 0.6초가 지났으면 보냈어요가 노랗다
  const first = yellow(plain)[0].slice(owner.length + 1), was2 = buildTodayModel(world({ ui: { sel } })).resolve(`act:${owner}:${first}`);
  const mark2 = { id: first, fp: JSON.stringify(was2.fp ?? null), run: JSON.stringify(was2.act.run ?? null) };
  assert.notEqual(first, 'done');
  assert.deepEqual(yellow(buildTodayList(world({ ui: { sel, next: { [owner]: mark2 } } }))), [`${owner}:${first}`]);
  assert.deepEqual(yellow(buildTodayList(world({ ui: { sel, next: { [owner]: mark2 }, copied: { [owner]: NOW - COPY_GUARD_MS } } }))), [`${owner}:done`]);
  // 없는 단추 이름이거나, 그 뒤 줄의 지문이나 단추가 하는 일이 바뀌었으면(과세 유형을 바꿔 글이 달라짐) 그대로다
  for (const m of [{ ...mark, id: '없음' }, { ...mark, fp: '["다른 지문"]' }, { ...mark, run: '{"copy":"앞의 글"}' }, 'done'])
    assert.deepEqual(yellow(buildTodayList(world({ ui: { sel, next: { [owner]: m } } }))), yellow(plain), JSON.stringify(m));
});

/* ── 일정에서 오는 줄(2026-12-26) ── */
const HOUR = 36e5, GO = { id: 'e1', kind: 'go', title: '한빛 유치원 배달', start: NOW + 5 * HOUR, at: NOW + 5 * HOUR, detail: '오늘 오후 3시입니다. 오후 2시 30분에 나서면 됩니다.', urgent: false, then: [] };
const agendaDay = (agenda, more) => buildTodayModel({ queue: { queue: [], later: [], agenda }, sched: SCHED, now: NOW, ...more });
test('일정: 오늘 약속은 약속 시각을 말하고 「확인했어요」로 그날은 걷힌다. 뒤의 약속이 늘어도 다시 서지 않고, 시작이 가까워지면 한 번 다시 선다', () => {
  const id = 'queue:agenda-e1', then = [{ title: '다온상점 미팅', start: NOW + 7 * HOUR }, { title: '월세 입금', start: NOW + 8 * HOUR }];
  const it = fromQueue({ agenda: [{ ...GO, then }] }, NOW)[0];
  assert.deepEqual([it.id, it.title, it.line, it.meta, it.detail.lead], [id, '한빛 유치원 배달', '오늘 오후 3시입니다.', '', GO.detail]);
  assert.match(it.detail.table[0].join(' '), /^그다음 오[전후] \d{1,2}시 다온상점 미팅 외 1건$/);
  assert.deepEqual(it.detail.acts.map(a => [a.label, a.kind, a.go]), [['확인했어요', 'skip', true], ['일정 보기', 'open', false]]);
  assert.deepEqual(it.detail.acts[1].run, { open: { kind: 'room', key: 'chief', agenda: true, agendaId: 'e1' } });
  assert.deepEqual(validateItem(it), []);
  const press = agendaDay([GO], { ui: { sel: id } }).resolve(`act:${id}:seen`);
  assert.deepEqual([press.act.run, press.act.undo], [{ ledger: 'known' }, true]);
  // 확인한 것은 넘긴 일이 아니다. 끝 화면이 「넘긴 한 가지는 내일 다시 올려 둡니다」라고 하지 않는다
  assert.deepEqual(['known', 'today'].map(how => { const m = agendaDay([GO], { ledger: ledgerMark(null, press.owner, press.fp, how, NOW) }); return [m.scene.bands.now.rows.length, m.tally.off]; }), [[0, 0], [0, 1]]);
  const seen = ledgerMark(null, press.owner, press.fp, 'known', NOW), shown = (row, now = NOW) => agendaDay([row], { ledger: seen, now }).scene.bands.now.rows.map(r => r.id);
  assert.deepEqual([shown(GO), shown({ ...GO, then, detail: '오늘 오후 3시입니다.' })], [[], []]);
  assert.deepEqual(shown({ ...GO, urgent: true }, NOW + 4.6 * HOUR), [id]);
  assert.deepEqual(shown({ ...GO, start: GO.start + HOUR }), [id], '시각을 옮긴 약속은 새로 알린다');
});
test('일정: 준비와 결과, 보낼 글은 따로 서고 카드에서 바로 답한다. 종류를 모르는 줄에도 여는 길은 있다', () => {
  const more = [{ id: 'e2', kind: 'prep', title: '다온상점 미팅', step: 'brief', start: NOW + 3 * 24 * HOUR, detail: '12월 18일 금요일 오전 10시 약속입니다. 오늘 상담 내용을 정리해 두면 됩니다.' }, { id: 'e3', kind: 'result', title: '가온 상담', start: NOW - 2 * HOUR, detail: '오늘 오전 8시 약속이었습니다. 어떻게 끝났나요?' },
    { id: 'e4', kind: 'reply', title: '가람 회의', draft: '안녕하세요.\n자료를 보냅니다.', start: NOW - 26 * HOUR, detail: '보내기로 한 자료가 있습니다. 함께 보낼 글은 써 두었습니다.' }];
  // 늦게 온 자료에서도 오늘 약속이 맨 앞이다
  const all = [...more, GO], rows = agendaDay(all).scene.bands.now.rows.map(r => r.id);
  assert.deepEqual(rows, ['queue:agenda-e1', 'queue:agenda-e2-prep', 'queue:agenda-e3-result'], '본체가 정한 차례 그대로 셋까지다');
  assert.deepEqual(agendaDay([...all].reverse()).scene.bands.now.rows.map(r => r.id), ['queue:agenda-e1', 'queue:agenda-e4-reply', 'queue:agenda-e3-result']);
  // 오늘은 넘긴 줄은 자리를 차지하지 않는다. 하나를 넘기면 뒤에 있던 일이 선다
  const passed = fromQueue({ agenda: all }, NOW).find(i => i.id === 'queue:agenda-e3-result');
  assert.deepEqual(agendaDay(all, { ledger: ledgerMark(null, passed.id, passed.fp, 'today', NOW) }).scene.bands.now.rows.map(r => r.id), ['queue:agenda-e1', 'queue:agenda-e2-prep', 'queue:agenda-e4-reply']);
  // 급한 보낼 글이 셋 쌓여도 오늘 약속은 밀려나지 않는다
  assert.deepEqual(agendaDay([GO, ...[1, 2, 3].map(n => ({ ...more[2], id: 'r' + n, urgent: true }))]).scene.bands.now.rows.map(r => r.id), ['queue:agenda-r1-reply', 'queue:agenda-r2-reply', 'queue:agenda-e1']);
  const see = sel => { const { head, acts, draft } = agendaDay(all.filter(x => sel.includes(x.id)), { ui: { sel } }).scene.detail; return [head, acts.filter(a => a.go).map(a => a.label), acts.filter(a => !a.go).map(a => a.label), draft?.text ?? '']; };
  assert.deepEqual([...rows, 'queue:agenda-e4-reply'].map(see), [
    ['한빛 유치원 배달', ['확인했어요'], ['일정 보기'], ''],
    ['다온상점 미팅 준비하기', ['챙겼어요'], ['준비할 것 보기', '오늘은 넘기기'], ''],
    ['가온 상담 결과 적기', ['잘 마쳤어요'], ['자료를 보내기로 했어요', '거절하셨어요', '일정 보기', '오늘은 넘기기'], ''],
    ['가람 회의 자료 보내기', ['보낼 글 복사'], ['보냈어요', '일정 보기', '오늘은 넘기기'], '안녕하세요.\n자료를 보냅니다.']]);
  for (const it of fromQueue({ agenda: all }, NOW)) assert.deepEqual(validateItem(it), [], it.id);
  // 준비는 셋까지 잇달아 선다. 이름이 저마다 달라야 방금 끝낸 카드가 되돌아온 것으로 보이지 않는다
  assert.deepEqual(['brief', 'quote', 'review'].map(step => fromQueue({ agenda: { ...more[0], step } }, NOW)[0].title), ['다온상점 미팅 준비하기', '다온상점 미팅 견적 준비하기', '다온상점 미팅 자료 확인하기']);
  // 이동 시간을 적은 약속은 시작이 아니라 나설 때가 가까운 것이다
  const leave = NOW + 20 * 6e4, meta = row => fromQueue({ agenda: { ...GO, ...row } }, NOW)[0].meta;
  assert.deepEqual([meta({ start: NOW + 2 * HOUR, leave, urgent: true }), meta({ start: NOW + 2 * HOUR, leave: NOW - 6e4, urgent: true }), meta({ start: NOW + 20 * 6e4, urgent: true }), meta({ start: NOW - 6e4, urgent: true }), meta({ start: NOW + 2 * HOUR, urgent: false })], ['곧 출발', '', '곧 시작', '', '']);
  // 이름이 길어도 할 일은 잘리지 않는다
  assert.match(fromQueue({ agenda: { ...more[1], title: '아주 긴 이름의 '.repeat(12) + '미팅' } }, NOW)[0].title, /^.{1,50}… 결과 적기$/);
  assert.deepEqual(fromQueue({ agenda: { id: 'm1', title: '거래처 미팅', detail: '오후에 만납니다.' } }, NOW)[0].detail.acts.map(a => a.label), ['일정 보기']);
  assert.deepEqual(fromQueue({ agenda: [null, {}, 'x'] }, NOW), []);
});
