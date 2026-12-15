// 솔리오 「오늘」 첫 화면의 순수 장면(renderer/solio-today-oneclick.mjs)과 다섯 자리 표(renderer/solio-places.mjs).
// docs/SHIFT/솔리오_메뉴정리_구현설계_20261213.md 3절 · 4절. 자료는 모두 합성이다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TODAY_GROUPS, TODAY_CHECKUP_STEPS, TODAY_PICK_ORDER, TODAY_CTA, buildTodayOneclick, countWords, dateWords, openLabel, todayOfficeSteps, valueWords, nameWord,
} from '../renderer/solio-today-oneclick.mjs';
import {
  PLACE_LABEL, SETUP_ROOMS, SETUP_DROPPED, placeKey, placeOf, placeBar, moreItems, moreLabel, fanPlaces, AXIS_ALIAS,
} from '../renderer/solio-places.mjs';
import { buildOneclickCockpit, buildOfficeCockpit } from '../renderer/solio-oneclick-hub.mjs';

const NOW = Date.UTC(2026, 11, 13, 3, 0, 0);
const strings = v => (typeof v === 'string' ? [v] : Array.isArray(v) ? v.flatMap(strings) : v && typeof v === 'object' ? Object.entries(v).filter(([k]) => k !== 'open' && k !== 'run').flatMap(([, x]) => strings(x)) : []);
const BANNED = /[·—]|Claude Code/;
// 2단계 전에는 약속하지 않는 말(설계 3-2절 「오른쪽 한 줄」, 7절. 아스트라 설계 검토)
const PROMISE = /오전\s*\d|오후\s*\d|매일|자동으로 점검|다시 점검합니다\.|맞췄습니다|사업계획서를 보고/;

/* 콕핏 줄 하나 */
const row = (key, tone, extra = {}) => ({ key, tone, word: { ok: '양호', warn: '확인 필요', idle: '확인 전', run: '최신화 중', off: '열리지 않음' }[tone], value: '', unit: '', line: `${key} 줄`, title: `${key} 제목`, open: { kind: 'room', key }, checked: false, result: null, ...extra });
const ran = (r, result = r.tone === 'warn' ? 'warn' : 'done') => ({ ...r, checked: true, result });
const checkup = (rows, extra = {}) => ({ visible: true, kind: 'checkup', phase: 'idle', stepKey: null, rows, actions: { backup: false, free: false }, foot: '점검실 일', ...extra });
const office = (rows, extra = {}) => ({ visible: true, kind: 'office', phase: 'idle', stepKey: null, rows, foot: '사무실 일', ...extra });
const CK = ['pc', 'backup', 'ai', 'runtime', 'update'];
const OF = ['todo', 'sns', 'site', 'biz', 'rsi'];
const allOk = (keys, fn = r => r) => keys.map(k => fn(row(k, 'ok')));

test('네 묶음과 줄 이름, 도는 차례가 묶음 차례와 같다', () => {
  assert.deepEqual(TODAY_GROUPS.map(g => [g.key, g.name, [...g.rows]]), [
    ['pc', 'PC와 파일', ['pc', 'backup', 'update']], ['ai', 'AI 도구', ['ai', 'runtime', 'rsi']],
    ['work', '손님과 일', ['todo', 'sns']], ['biz', '사이트와 사업', ['site', 'biz']],
  ]);
  // 점검실 회차와 사무실 회차를 이어 붙이면 묶음 차례가 된다(rsi는 운영 계정에만 서므로 사무실 맨 앞이어도 AI 도구 묶음 끝이다)
  assert.deepEqual([...TODAY_CHECKUP_STEPS], ['pc', 'backup', 'update', 'ai', 'runtime']);
  assert.deepEqual(todayOfficeSteps(['todo', 'sns', 'site', 'biz', 'rsi']), ['rsi', 'todo', 'sns', 'site', 'biz']);
  assert.deepEqual(todayOfficeSteps(['todo', 'site', 'biz', 'chief']), ['todo', 'site', 'biz']);
  assert.deepEqual(todayOfficeSteps(null), []);
  assert.deepEqual(TODAY_PICK_ORDER.slice(0, 3), ['todo', 'backup', 'pc']);
});

test('이 계정에 없는 줄(off)은 묶음과 개수에서 빠지고, 빈 묶음은 서지 않는다', () => {
  const sc = buildTodayOneclick({ checkup: checkup([row('pc', 'ok'), row('backup', 'off'), row('ai', 'ok'), row('runtime', 'ok'), row('update', 'ok')]), office: office([row('todo', 'ok'), row('site', 'idle'), row('biz', 'idle')]), now: NOW });
  assert.equal(sc.total, 7);
  assert.deepEqual(sc.groups.map(g => [g.key, g.rows.map(r => r.key)]), [['pc', ['pc', 'update']], ['ai', ['ai', 'runtime']], ['work', ['todo']], ['biz', ['site', 'biz']]]);
  assert.deepEqual(sc.say, ['오늘 챙길 일곱 가지,', '한 번에 점검합니다.']);
  assert.equal(sc.head.title, '오늘 점검할 것');
  assert.equal(sc.head.count, '7가지');
  // 사무실 장면이 없으면(회원이 아닌 판 따위) 점검실 줄만 선다
  assert.equal(buildTodayOneclick({ checkup: checkup(allOk(CK)), office: null, now: NOW }).total, 5);
  assert.equal(buildTodayOneclick({ checkup: null }).visible, false);
});

test('주 단추는 누르면 실제로 하는 일을 말하고, 끝난 뒤의 「다시」도 같은 일을 말한다', () => {
  const rows = allOk(CK);
  const say = actions => buildTodayOneclick({ checkup: checkup(rows, { actions }), office: office(allOk(OF.slice(0, 4))), now: NOW });
  assert.deepEqual([say({}).cta.label, say({ backup: true }).cta.label, say({ backup: true, free: true }).cta.label], ['지금 점검하기', '점검하고 백업하기', '공간 비우고 백업하기']);
  assert.deepEqual([say({}).say[1], say({ backup: true }).say[1], say({ backup: true, free: true }).say[1]], ['한 번에 점검합니다.', '점검하고 백업까지 한 번에 합니다.', '공간을 비우고 백업까지 한 번에 합니다.']);
  const done = actions => buildTodayOneclick({ checkup: checkup(rows.map(r => ran(r)), { actions }), office: office(allOk(OF.slice(0, 4), r => ran(r))), run: { stage: 'done', officeStarted: true, doneAt: NOW - 60000 }, now: NOW });
  assert.deepEqual([done({}).cta.label, done({ backup: true }).cta.label, done({ free: true, backup: true }).cta.label], [TODAY_CTA.plainAgain, TODAY_CTA.backupAgain, TODAY_CTA.freeAgain]);
  assert.deepEqual([TODAY_CTA.plainAgain, TODAY_CTA.backupAgain, TODAY_CTA.freeAgain], ['다시 점검하기', '다시 점검하고 백업하기', '다시 비우고 백업하기']);
  assert.equal(done({}).cta.again, true);
});

test('도는 동안: 점검실 회차 중에는 사무실 줄이 지난 결과를 갖고 있어도 대기이고, 단추는 흐린 진행 수다', () => {
  // 앞 누름의 사무실 결과(checked)가 남아 있어도 이번 누름의 사무실 회차가 시작되기 전이면 점검한 것으로 세지 않는다
  const ck = checkup([ran(row('pc', 'ok')), ran(row('backup', 'warn')), { ...row('update', 'run'), word: '점검 중' }, row('ai', 'ok'), row('runtime', 'ok')], { phase: 'running', stepKey: 'update' });
  const of = office([ran(row('todo', 'ok')), ran(row('site', 'ok')), ran(row('biz', 'ok'))]);
  const sc = buildTodayOneclick({ checkup: ck, office: of, run: { stage: 'checkup', officeStarted: false }, now: NOW });
  assert.equal(sc.phase, 'running');
  assert.equal(sc.step, 2);
  assert.equal(sc.total, 8);
  assert.deepEqual(sc.cta, { label: '점검 중 3/8', busy: true, disabled: true, kind: 'plain', again: false });
  assert.equal(sc.percent, 25);
  assert.deepEqual(sc.say, ['여덟 가지를 점검하는 중,', '다른 일을 하셔도 됩니다.']);
  assert.equal(sc.head.title, '지금 점검하는 것');
  assert.equal(sc.chief, '점검실 일');
  assert.deepEqual(sc.groups.map(g => [g.key, g.state, g.st]), [['pc', 'run', '점검 중 3/3'], ['ai', 'wait', '대기'], ['work', 'wait', '대기'], ['biz', 'wait', '대기']]);
  // 도는 동안에는 챙길 것을 고르지 않는다
  assert.deepEqual(sc.picks, []);
  // 점검실 회차가 끝나 done을 그린 순간에도 오늘 회차는 아직 점검실 단계라 끝났다고 하지 않는다(아스트라 설계 검토)
  const between = buildTodayOneclick({ checkup: { ...ck, phase: 'done', stepKey: null, rows: ck.rows.map(r => ran({ ...r, tone: r.tone === 'run' ? 'ok' : r.tone })) }, office: of, run: { stage: 'checkup', officeStarted: false }, now: NOW });
  assert.equal(between.phase, 'running');
  assert.deepEqual(between.groups.map(g => g.state), ['done', 'done', 'wait', 'wait']);
  assert.equal(between.groups[0].st, '챙길 일 1건');
  assert.equal(between.groups[1].st, '정상');
  // 사무실 단계로 넘어가면 그 단계의 줄이 돈다
  const off = buildTodayOneclick({ checkup: between.groups && { ...ck, phase: 'done', stepKey: null, rows: ck.rows.map(r => ran({ ...r, tone: r.tone === 'run' ? 'ok' : r.tone })) },
    office: office([{ ...row('todo', 'run'), word: '최신화 중' }, row('site', 'ok'), row('biz', 'ok')], { phase: 'running', stepKey: 'todo', foot: '일감을 다시 읽고 있습니다' }), run: { stage: 'office', officeStarted: true }, now: NOW });
  assert.equal(off.groups.find(g => g.key === 'work').state, 'run');
  assert.equal(off.groups.find(g => g.key === 'biz').st, '대기');
  assert.equal(off.chief, '일감을 다시 읽고 있습니다');
});

test('도는 동안 건너뛴 줄(skip)도 지나간 차례로 세어, 그 묶음은 마침에 이르고 차례 수가 멈추지 않는다', () => {
  // 이 PC에 백업 다리가 없어 backup이 건너뛰어진 뒤 ai를 점검하는 중
  const ck = checkup([ran(row('pc', 'ok')), ran(row('backup', 'idle'), 'skip'), ran(row('update', 'ok')), { ...row('ai', 'run'), word: '점검 중' }, row('runtime', 'ok')], { phase: 'running', stepKey: 'ai' });
  const sc = buildTodayOneclick({ checkup: ck, office: office(allOk(OF.slice(0, 4))), run: { stage: 'checkup', officeStarted: false }, now: NOW });
  assert.equal(sc.total, 9);
  assert.equal(sc.step, 3);
  assert.equal(sc.percent, 33);
  assert.equal(sc.cta.label, '점검 중 4/9');
  assert.deepEqual(sc.groups.map(g => [g.key, g.state, g.st]), [['pc', 'done', '마침'], ['ai', 'run', '점검 중 1/2'], ['work', 'wait', '대기'], ['biz', 'wait', '대기']]);
  // 같은 묶음의 앞 줄이 건너뛰어졌으면 그 묶음의 차례도 그만큼 나아간다
  const mid = buildTodayOneclick({ checkup: checkup([ran(row('pc', 'ok')), ran(row('backup', 'idle'), 'skip'), { ...row('update', 'run'), word: '점검 중' }, row('ai', 'ok'), row('runtime', 'ok')], { phase: 'running', stepKey: 'update' }),
    office: office(allOk(OF.slice(0, 4))), run: { stage: 'checkup', officeStarted: false }, now: NOW });
  assert.deepEqual([mid.groups[0].state, mid.groups[0].st, mid.cta.label], ['run', '점검 중 3/3', '점검 중 3/9']);
  // 끝낸 셈은 그대로다. 건너뛴 줄은 끝낸 것으로 세지 않는다(아래 시험)
});

test('머리글 셈: 끝낸 것은 이번에 점검한 양호 줄만, 경고는 챙길 것, 나머지는 확인 전', () => {
  const run = { stage: 'done', officeStarted: true, doneAt: NOW - 3 * 3600e3 };
  // 열 줄 모두 양호
  const all = buildTodayOneclick({ checkup: checkup(allOk(CK, r => ran(r))), office: office(allOk(OF, r => ran(r))), run, now: NOW });
  assert.deepEqual([all.ok, all.warn, all.unsettled], [10, 0, 0]);
  assert.deepEqual(all.say, ['열 가지를 모두 끝냈습니다.', '오늘은 더 챙길 것이 없습니다.']);
  assert.equal(all.sub, '');
  assert.equal(all.chief, '마지막 점검 3시간 전');
  assert.equal(all.head.title, '오늘 점검한 것');
  // 경고 1, 확인 전 3(연결 전 · 등록 전 · 조사 전), 최신화 중 1, 없는 방 1이 섞인 계정
  const mixed = buildTodayOneclick({
    checkup: checkup([ran(row('pc', 'ok')), ran(row('backup', 'off')), ran(row('ai', 'idle')), ran(row('runtime', 'ok')), ran(row('update', 'ok'))]),
    office: office([ran(row('todo', 'warn')), ran(row('sns', 'run'), 'warn'), ran(row('site', 'idle')), ran(row('biz', 'idle'))]), run, now: NOW });
  assert.equal(mixed.total, 8);
  assert.deepEqual([mixed.ok, mixed.warn, mixed.unsettled], [3, 1, 4]);
  assert.deepEqual(mixed.say, ['점검을 마쳤습니다.', '한 가지만 챙겨 주세요.']);
  assert.equal(mixed.sub, '연결 전이거나 확인 전인 네 가지는 오른쪽에 있습니다.');
  // 경고만 있고 확인 전이 없으면 끝낸 수를 말한다
  const warnOnly = buildTodayOneclick({ checkup: checkup([ran(row('pc', 'warn')), ...allOk(CK.slice(1), r => ran(r))]), office: office(allOk(OF.slice(0, 4), r => ran(r))), run, now: NOW });
  assert.deepEqual(warnOnly.say, ['여덟 가지는 끝냈습니다.', '한 가지만 챙겨 주세요.']);
  // 경고 없이 확인 전만 남았으면 끝냈다고 하지 않는다
  const idleOnly = buildTodayOneclick({ checkup: checkup([ran(row('pc', 'ok')), ran(row('backup', 'idle')), ...allOk(CK.slice(2), r => ran(r))]), office: office(allOk(OF.slice(0, 4), r => ran(r))), run, now: NOW });
  assert.deepEqual(idleOnly.say, ['점검을 마쳤습니다.', '지금 직접 챙길 것은 없습니다.']);
  assert.equal(idleOnly.sub, '연결 전이거나 확인 전인 한 가지는 오른쪽에 있습니다.');
});

test('건너뛴 단계(skip)와 이번에 돌지 않은 사무실 줄은 양호여도 끝낸 것으로 세지 않는다', () => {
  const run = { stage: 'done', officeStarted: true, doneAt: NOW };
  const sc = buildTodayOneclick({ checkup: checkup([ran(row('pc', 'ok'), 'skip'), ...allOk(CK.slice(1), r => ran(r))]), office: office(allOk(OF.slice(0, 4), r => ran(r))), run, now: NOW });
  assert.deepEqual([sc.ok, sc.warn, sc.unsettled], [8, 0, 1]);
  assert.notEqual(sc.say[0], '아홉 가지를 모두 끝냈습니다.');
  // 사무실 회차가 시작되지 않은 채 멈췄으면 사무실 줄은 앞 누름의 결과가 있어도 확인 전이다
  const stopped = buildTodayOneclick({ checkup: checkup(allOk(CK, r => ran(r))), office: office(allOk(OF.slice(0, 4), r => ran(r))), run: { stage: 'aborted', officeStarted: false, doneAt: NOW }, now: NOW });
  assert.equal(stopped.phase, 'done');
  assert.deepEqual([stopped.ok, stopped.unsettled], [5, 4]);
  assert.deepEqual(stopped.say, ['점검이 중간에 멈췄습니다.', '다시 점검하면 남은 것을 확인합니다.']);
  assert.equal(stopped.chief, '점검이 중간에 멈췄습니다. 다시 점검하면 남은 것을 확인합니다.');
  // 한 줄도 돌기 전에 멈췄으면 누르기 전으로 돌아간다
  assert.equal(buildTodayOneclick({ checkup: checkup(allOk(CK)), office: office(allOk(OF.slice(0, 4))), run: { stage: 'aborted', officeStarted: false }, now: NOW }).phase, 'idle');
});

test('직접 챙길 것: 손님이 기다리는 차례로 셋까지, 단추 글은 실제로 여는 곳을 말한다', () => {
  const run = { stage: 'done', officeStarted: true, doneAt: NOW };
  const sc = buildTodayOneclick({
    checkup: checkup([ran(row('pc', 'warn', { open: { kind: 'aside', key: 'pc' }, value: '42', unit: 'GB 여유' })), ran(row('backup', 'warn')), ran(row('ai', 'warn', { open: { kind: 'room', key: 'subs' } })), ran(row('runtime', 'ok')), ran(row('update', 'warn', { open: { kind: 'aside', key: 'settings', focus: 'update' } }))]),
    office: office([ran(row('todo', 'warn')), ran(row('site', 'ok')), ran(row('biz', 'warn', { open: { kind: 'office-feature', feature: 'competitors', deptId: 'd1' } }))]), run, now: NOW });
  assert.deepEqual(sc.picks.map(p => [p.key, p.rank, p.label]), [['todo', '1순위', '일감 보기'], ['backup', '2순위', '백업 열기'], ['pc', '3순위', 'PC 진단 보기']]);
  assert.equal(sc.picks[2].count, '42GB 여유');
  // 묶음 시트의 값 줄도 같은 글이다
  assert.equal(sc.groups.find(g => g.key === 'pc').rows.find(r => r.key === 'pc').val, '42GB 여유');
  assert.equal(sc.more, 3);
  assert.equal(sc.moreLine, '그 밖에 3건은 오른쪽 묶음에 있습니다.');
  // 묶음 시트의 줄도 같은 단추 글이고, 부서 기능은 그 부서에서만 연다(strict)
  const biz = sc.groups.find(g => g.key === 'biz').rows.find(r => r.key === 'biz');
  assert.equal(biz.label, '조사 결과 보기');
  assert.deepEqual(biz.open, { kind: 'office-feature', feature: 'competitors', deptId: 'd1', strict: true });
  // 여는 곳이 없는 경고 줄은 그 묶음을 여는 「묶음 보기」를 단다. 머리글의 k와 목록이 늘 맞는다
  const lone = buildTodayOneclick({ checkup: checkup([ran(row('pc', 'warn', { open: null })), ...allOk(CK.slice(1), r => ran(r))]), office: office([]), run, now: NOW });
  assert.deepEqual(lone.picks.map(p => [p.key, p.label, p.open, p.group]), [['pc', '묶음 보기', null, 'pc']]);
  assert.equal(lone.warn, lone.picks.length + lone.more);
});

test('수와 단위는 한국어로 읽히게 붙이고, 이름과 판정의 겹친 낱말은 한 번만 쓴다', () => {
  assert.deepEqual([valueWords('3', '건'), valueWords('12', '% Codex 남음'), valueWords('6', 'GB 여유'), valueWords('2', '개 폴더'), valueWords('5/6', '곳 정상'), valueWords('0.4.97', '현재 판'), valueWords('12', 'Claude 크레딧'), valueWords('7', ''), valueWords('', '건')],
    ['3건', '12% Codex 남음', '6GB 여유', '2개 폴더', '5/6곳 정상', '0.4.97 현재 판', '12 Claude 크레딧', '7', '']);
  assert.deepEqual([nameWord('사업계획서와 조사', '조사 전'), nameWord('AI 도구 연결', '재로그인'), nameWord('앱 새 판', '최신'), nameWord('일감과 문의', ''), nameWord('내 사이트', '사이트')],
    ['사업계획서와 조사 전', 'AI 도구 연결 재로그인', '앱 새 판 최신', '일감과 문의', '내 사이트']);
  // 끝난 뒤 묶음 한 줄에서도 겹치지 않는다
  const sc = buildTodayOneclick({ checkup: checkup(allOk(CK, r => ran(r))), office: office([ran(row('todo', 'ok')), ran(row('site', 'ok')), { ...ran(row('biz', 'idle')), word: '조사 전' }]), run: { stage: 'done', officeStarted: true, doneAt: NOW }, now: NOW });
  assert.match(sc.groups.find(g => g.key === 'biz').line, /사업계획서와 조사 전$/);
});

test('단추 글 표(설계 3-2절)', () => {
  const cases = [
    [{ kind: 'aside', key: 'pc' }, 'PC 진단 보기'], [{ kind: 'room', key: 'backup' }, '백업 열기'], [{ kind: 'room', key: 'subs' }, '구독 보기'],
    [{ kind: 'room', key: 'workflows', tab: 'map' }, '협업 흐름 보기'], [{ kind: 'room', key: 'todo' }, '일감 보기'], [{ kind: 'room', key: 'health' }, 'SNS 상태 보기'],
    [{ kind: 'room', key: 'visits' }, '사이트 보기'], [{ kind: 'room', key: 'rsi' }, '시스템 건강 보기'], [{ kind: 'room', key: 'bizplan' }, '사업계획서 열기'],
    [{ kind: 'office-feature', feature: 'contests', deptId: 'd' }, '조사 결과 보기'], [{ kind: 'office-feature', feature: 'auto-reply', deptId: 'd' }, '답장 초안 보기'],
    [{ kind: 'aside', key: 'settings', focus: 'update' }, '새 판 보기'], [{ kind: 'room', key: 'unknown' }, '자세히 보기'], [null, ''],
  ];
  for (const [open, label] of cases) assert.equal(openLabel(open), label, JSON.stringify(open));
});

test('수 읽기와 날짜, 처음 안내 줄, 아래 세 자리', () => {
  assert.deepEqual([1, 2, 3, 4, 10, 11, 12, 13, 0].map(countWords), ['한 가지', '두 가지', '세 가지', '네 가지', '열 가지', '열한 가지', '열두 가지', '13가지', '0가지']);
  // 날짜 글은 이 PC의 현지 날짜다. 현지 정오를 넣어 어느 시간대에서 돌려도 같은 날이 되게 한다(카본 검수 C1)
  assert.equal(dateWords(new Date(2026, 11, 13, 12).getTime()), '12월 13일 일요일');
  const base = { checkup: checkup(allOk(CK)), office: office(allOk(OF.slice(0, 4))), now: NOW };
  assert.equal(buildTodayOneclick(base).firstrun, null);
  assert.deepEqual(buildTodayOneclick({ ...base, firstrun: true }).firstrun, { label: '처음 안내 시작하기', run: { kind: 'room', key: 'todo' } });
  // 도는 동안에는 처음 안내 줄을 세우지 않는다
  assert.equal(buildTodayOneclick({ ...base, firstrun: true, checkup: checkup(allOk(CK), { phase: 'running', stepKey: 'pc' }), run: { stage: 'checkup' } }).firstrun, null);
  assert.deepEqual(buildTodayOneclick(base).spots.map(s => [s.key, s.label, s.run]), [['setup', '내 AI 세팅', { kind: 'nav', target: 'design' }], ['bizplan', '사업계획서', { kind: 'room', key: 'bizplan' }]]);
  const withSf = buildTodayOneclick({ ...base, spots: { shortform: true, bizplanLine: '심사 완료' } });
  assert.deepEqual(withSf.spots.map(s => s.key), ['setup', 'shortform', 'bizplan']);
  assert.equal(withSf.spots[2].line, '심사 완료');
  assert.equal(buildTodayOneclick({ ...base, spots: { bizplanLine: '계획서를 놓으면 시작합니다' } }).spots[1].line, 'AI 심사위원 둘이 읽고 고칠 곳을 짚어 줍니다.');
});

test('보이는 글에 가운뎃점과 줄표, 2단계 전의 자동 점검 약속이 없다', () => {
  const run = { stage: 'done', officeStarted: true, doneAt: NOW };
  const scenes = [
    buildTodayOneclick({ checkup: checkup(allOk(CK), { actions: { backup: true, free: true } }), office: office(allOk(OF)), firstrun: true, spots: { shortform: true }, now: NOW }),
    buildTodayOneclick({ checkup: checkup(allOk(CK), { phase: 'running', stepKey: 'pc' }), office: office(allOk(OF)), run: { stage: 'checkup' }, now: NOW }),
    buildTodayOneclick({ checkup: checkup([ran(row('pc', 'warn', { line: 'A · B — C' })), ...allOk(CK.slice(1), r => ran(r))]), office: office(allOk(OF, r => ran(r))), run, now: NOW }),
  ];
  for (const sc of scenes) for (const s of strings(sc)) { assert.doesNotMatch(s, BANNED, s); assert.doesNotMatch(s, PROMISE, s); }
});

test('실제 두 콕핏 장면과 맞물린다(점검실 다섯 줄 + 사무실 세 줄, 백업이 열리지 않은 계정)', () => {
  const ck = buildOneclickCockpit({ backupOn: false, sweep: { phase: 'done', results: { pc: 'done', backup: 'skip', update: 'done', ai: 'done', runtime: 'skip' }, steps: [...TODAY_CHECKUP_STEPS] }, now: NOW });
  const of = buildOfficeCockpit({ todo: { queue: [], load: { office: 'ok' } }, sweep: { phase: 'done', results: { todo: 'done', site: 'done', biz: 'done' }, steps: ['todo', 'site', 'biz'] }, now: NOW });
  assert.equal(ck.rows.find(r => r.key === 'backup').tone, 'off');
  assert.equal(ck.rows.find(r => r.key === 'runtime').result, 'skip');
  const sc = buildTodayOneclick({ checkup: ck, office: of, run: { stage: 'done', officeStarted: true, doneAt: NOW }, now: NOW });
  // 백업 줄(off)은 서지 않는다: PC와 파일 묶음은 PC와 앱 새 판 둘
  assert.deepEqual(sc.groups.find(g => g.key === 'pc').rows.map(r => r.key), ['pc', 'update']);
  assert.equal(sc.total, 7);
  // 일감은 모두 처리(ok)로 끝낸 것, 판을 읽지 못한 줄은 확인 전. 한 번도 조사하지 않은 사업 줄은 처음 한 번으로 챙길 것에 선다(메뉴 정리 2단계 4-2절)
  assert.equal(sc.ok + sc.warn + sc.setup + sc.unsettled, sc.total);
  assert.deepEqual(sc.picks.map(p => [p.key, p.rank, p.word]), [['biz', '처음 한 번', '조사 전']]);
  assert.equal(sc.setup, 1);
  assert.ok(sc.groups.every(g => g.line.length > 0));
});

test('일감 없이 답장 초안만 남았으면 오늘의 일감 줄은 초안이 있는 부서의 답장 화면을 연다', () => {
  const pending = { ok: true, drafts: [{ id: 'x', status: 'pending' }] };
  const of = buildOfficeCockpit({ todo: { queue: [], load: { office: 'ok' } }, autoReply: [pending], replyDept: 'd7', now: NOW });
  const todo = of.rows.find(r => r.key === 'todo');
  assert.equal(todo.tone, 'warn');
  assert.deepEqual(todo.open, { kind: 'office-feature', feature: 'auto-reply', deptId: 'd7' });
  // 초안 부서를 모르면 예전처럼 일감 카드로 간다
  assert.deepEqual(buildOfficeCockpit({ todo: { queue: [], load: {} }, autoReply: [pending], now: NOW }).rows.find(r => r.key === 'todo').open, { kind: 'room', key: 'todo' });
  // 일감이 있으면 일감 카드로 간다
  const withQueue = buildOfficeCockpit({ todo: { queue: [{ key: 'quote:1' }], load: {} }, autoReply: [pending], replyDept: 'd7', now: NOW });
  assert.deepEqual(withQueue.rows.find(r => r.key === 'todo').open, { kind: 'room', key: 'todo' });
  const sc = buildTodayOneclick({ checkup: checkup(allOk(CK, r => ran(r))), office: { ...of, rows: of.rows.map(r => ran(r)) }, run: { stage: 'done', officeStarted: true, doneAt: NOW }, now: NOW });
  assert.equal(sc.picks[0].label, '답장 초안 보기');
  assert.equal(sc.picks[0].open.strict, true);
});

test('다섯 자리: 옛 열쇠 별칭과 지금 자리', () => {
  assert.deepEqual(['office-oneclick', 'office-axis', 'custom', 'design-studio', 'design-pack', 'oneclick', 'pc', 'bizplan'].map(placeKey),
    ['oneclick', 'oneclick', 'oneclick', 'design-canon', 'design-canon', 'oneclick', 'pc', 'bizplan']);
  assert.deepEqual([...SETUP_DROPPED], ['design-studio', 'design-pack']);
  assert.deepEqual(AXIS_ALIAS, { oneclick: 'oneclick', office: 'oneclick', custom: 'oneclick', design: 'design', work: 'todo', todo: 'todo' });
  assert.deepEqual(placeOf({ prog: 'oneclick' }), { place: 'oneclick', room: null });
  assert.deepEqual(placeOf({ prog: 'office-oneclick' }), { place: 'oneclick', room: null });
  assert.deepEqual(placeOf({ prog: 'subs', todoOpen: true }), { place: 'oneclick', room: 'todo' });
  assert.deepEqual(placeOf({ prog: 'oneclick', aside: 'pc' }), { place: 'oneclick', room: 'pc' });
  assert.deepEqual(placeOf({ prog: 'oneclick', aside: 'manage' }), { place: 'oneclick', room: 'subs' });
  assert.deepEqual(placeOf({ prog: 'design-brand', aside: 'settings' }), { place: 'more', room: 'settings' });
  assert.deepEqual(placeOf({ prog: 'design-brand' }), { place: 'setup', room: 'design-brand' });
  assert.deepEqual(placeOf({ prog: 'design-studio' }), { place: 'setup', room: 'design-canon' });
  assert.deepEqual(placeOf({ prog: 'bizplan' }), { place: 'bizplan', room: null });
  assert.deepEqual(placeOf({ prog: 'health' }), { place: 'oneclick', room: 'health' });
});

test('머리 아래 한 줄: 오늘에서는 없고, 다른 곳에서는 「‹ 오늘」이 맨 앞에 선다', () => {
  assert.equal(placeBar({ place: 'oneclick', room: null }), null);
  const setup = placeBar({ place: 'setup', room: 'design-refs', can: { motif: true, export: false } });
  assert.equal(setup.back.label, '오늘');
  assert.deepEqual(setup.items.map(i => [i.key, i.label, i.kind]), [
    ['design-canon', '사업계획서 정본', 'room'], ['design-brand', '브랜드 키트', 'room'], ['design-refs', '참고 디자인', 'room'], ['design-mcp', '외부 도구 연결', 'room'], ['motif', '내 모티프', 'window']]);
  assert.equal(setup.on, 'design-refs');
  assert.equal(placeBar({ place: 'setup', room: 'design-canon', can: { motif: true, export: true } }).items.length, 6);
  assert.equal(placeBar({ place: 'setup', room: 'design-canon' }).items.length, SETUP_ROOMS.length);
  assert.deepEqual(placeBar({ place: 'bizplan' }), { axis: 'bizplan', back: { label: '오늘' }, here: '사업계획서', items: [], on: null });
  assert.deepEqual(placeBar({ place: 'oneclick', room: 'todo' }), { axis: 'detail', back: { label: '오늘' }, here: '일감 확인', items: [], on: null });
  assert.equal(placeBar({ place: 'oneclick', room: 'visits' }).here, '방문자와 사이트');
});

test('더 보기 시트의 줄과 새 알림 수', () => {
  assert.deepEqual(moreItems().map(i => i.key), ['inbox', 'settings']);
  const all = moreItems({ books: true, community: true, calm: true, account: true, inboxCount: 2 });
  assert.deepEqual(all.map(i => [i.key, i.label]), [['inbox', '알림'], ['books', 'SYNK 서재'], ['community', '커뮤니티'], ['calm', 'SYNK Calm'], ['settings', '설정'], ['account', '내 계정']]);
  assert.equal(all[0].line, '새 알림 2건');
  assert.equal(all[0].count, 2);
  assert.equal(moreLabel(2), '더 보기, 새 알림 2건');
  assert.equal(moreLabel(0), '더 보기');
  for (const s of strings(all)) { assert.doesNotMatch(s, BANNED, s); }
});

test('「SOLIO ⌄」 펼침의 방 목록과 지금 자리', () => {
  assert.deepEqual(fanPlaces({ place: 'oneclick', warns: 2 }).map(f => [f.key, f.label, f.desc, f.current]), [
    ['oneclick', '오늘', '챙길 일 2건', true], ['setup', '내 AI 세팅', '사업계획서 정본과 브랜드', false], ['bizplan', '사업계획서', 'AI 심사와 고칠 곳', false]]);
  assert.deepEqual(fanPlaces({ place: 'setup', shortform: true }).map(f => [f.key, f.current]), [['oneclick', false], ['setup', true], ['shortform', false], ['bizplan', false]]);
  assert.equal(PLACE_LABEL.more, '더 보기');
});
test('매일 점검 한 줄: 넘겨받은 줄만 서고 도는 동안 숨으며, 그 줄이 마지막 점검을 말할 때만 오른쪽 줄을 비운다(2단계 2절)', () => {
  const rows = allOk(CK, r => ran(r));
  const run = { stage: 'done', officeStarted: true, doneAt: NOW - 60_000 };
  const go = { kind: 'aside', key: 'settings', focus: 'today' };
  const base = buildTodayOneclick({ checkup: checkup(rows), run, now: NOW });
  assert.equal(base.sched, null);
  assert.match(base.chief, /^마지막 점검/);
  const says = buildTodayOneclick({ checkup: checkup(rows), run, schedule: { line: '마지막 점검 오늘 오후 3:10', saysLast: true, run: go }, now: NOW });
  assert.deepEqual(says.sched, { line: '마지막 점검 오늘 오후 3:10', run: go });
  assert.equal(says.chief, '');
  const not = buildTodayOneclick({ checkup: checkup(rows), run, schedule: { line: '내일부터 매일 오전 9시에 저절로 점검합니다.', saysLast: false, run: go }, now: NOW });
  assert.match(not.chief, /^마지막 점검/, '마지막 점검을 말하지 않는 줄이면 오른쪽이 그대로 말한다');
  const running = buildTodayOneclick({ checkup: checkup(rows, { phase: 'running', stepKey: 'pc' }), run: { stage: 'checkup' }, schedule: { line: '매일 오전 9시에 저절로 점검합니다.', run: go }, now: NOW });
  assert.equal(running.sched, null, '도는 동안에는 막대에 자리를 내준다');
});

test('저절로 돈 회차 뒤의 주 단추는 「다시」를 붙이지 않고, 그냥 점검이면 「다시 점검하기」다(2단계 2절)', () => {
  const rows = allOk(CK, r => ran(r));
  const done = { stage: 'done', officeStarted: true, doneAt: NOW - 60_000 };
  const backupKind = checkup(rows, { actions: { backup: true, free: false } });
  assert.equal(buildTodayOneclick({ checkup: backupKind, run: { ...done, auto: true }, now: NOW }).cta.label, TODAY_CTA.backup);
  assert.equal(buildTodayOneclick({ checkup: backupKind, run: done, now: NOW }).cta.label, TODAY_CTA.backupAgain);
  assert.equal(buildTodayOneclick({ checkup: checkup(rows), run: { ...done, auto: true }, now: NOW }).cta.label, TODAY_CTA.plainAgain);
});

/* ── 화면: 점검이 끝난 순간의 한 번짜리 전환과 시트 개방(2026-12-15 안쪽 전환) ── */
import { createTodayOneclickView } from '../renderer/solio-today-oneclick-view.mjs';
import { createMiniWindow } from './fixtures/mini-dom.mjs';

const viewScene = (phase, extra = {}) => ({ visible: true, phase, date: '12월 15일', say: ['오늘도', '챙겨 볼게요'], groups: [], spots: [], picks: [], ...extra });
const pickOf = key => ({ key, rank: '1순위', word: '확인 필요', count: '', title: `${key} 제목`, line: '', label: '열기', open: { kind: 'room', key }, group: 'g' });
function mountToday(opts = {}) {
  const { document } = createMiniWindow();
  const host = document.createElement('div');
  document.body.append(host);
  const done = [], anims = [];
  const view = createTodayOneclickView(host, () => {}, document, { onSweepDone: e => done.push(e), ...opts });
  const td = host.querySelector('.td');
  const sheet = host.querySelector('.td-sheet');
  sheet.animate = (frames, o) => { anims.push({ frames, o }); return { cancel() {} }; };
  return { view, td, sheet, done, anims };
}

test('화면: running에서 done으로 넘어간 한 번에만 data-just-done을 세우고 onSweepDone을 부르며, 0.72초 뒤에 지운다', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const v = mountToday();
  v.view.render(viewScene('idle'));
  v.view.render(viewScene('running'));
  assert.equal(v.td.dataset.justDone, undefined);
  v.view.render(viewScene('done', { picks: [pickOf('a'), pickOf('b')] }));
  assert.equal(v.td.dataset.justDone, '1');
  assert.deepEqual(v.done, [{ warnCount: 2 }]);
  // 같은 done을 다시 그려도 다시 하지 않는다
  v.view.render(viewScene('done', { picks: [pickOf('a'), pickOf('b')] }));
  assert.equal(v.done.length, 1);
  t.mock.timers.tick(719);
  assert.equal(v.td.dataset.justDone, '1');
  t.mock.timers.tick(1);
  assert.equal(v.td.dataset.justDone, undefined, '끝나면 속성이 남지 않는다');
  v.view.render(viewScene('done'));
  assert.equal(v.td.dataset.justDone, undefined);
  assert.equal(v.done.length, 1);
});

test('화면: 처음부터 done이거나, 숨었다가 done으로 다시 설 때는 완료 전환을 하지 않는다', () => {
  const v = mountToday();
  v.view.render(viewScene('done', { picks: [pickOf('a')] }));
  assert.equal(v.td.dataset.justDone, undefined);
  v.view.render({ visible: false });
  v.view.render(viewScene('done'));
  v.view.render(viewScene('idle'));
  v.view.render(viewScene('done'));
  assert.equal(v.td.dataset.justDone, undefined);
  assert.deepEqual(v.done, []);
});

test('화면: 움직임을 줄이면 완료 전환은 서지 않지만 완료 알림(소리)은 그대로 간다. setSweepDone으로 붙이고 뗀다', () => {
  const v = mountToday({ reduced: () => true, onSweepDone: null });
  const got = [];
  v.view.setSweepDone(e => got.push(e));
  v.view.render(viewScene('running'));
  v.view.render(viewScene('done'));
  assert.equal(v.td.dataset.justDone, undefined);
  assert.deepEqual(got, [{ warnCount: 0 }]);
  v.view.setSweepDone(null);
  v.view.render(viewScene('running'));
  v.view.render(viewScene('done'));
  assert.equal(got.length, 1);
});

test('화면: 숨거나 거두면 도는 완료 전환과 시트 개방 표시를 바로 지운다', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const v = mountToday();
  v.view.render(viewScene('running'));
  v.view.render(viewScene('done'));
  assert.equal(v.td.dataset.justDone, '1');
  v.view.render({ visible: false });
  assert.equal(v.td.dataset.justDone, undefined);
  v.view.render(viewScene('running'));
  v.view.render(viewScene('done'));
  assert.equal(v.td.dataset.justDone, '1');
  v.view.dispose();
  assert.equal(v.td.dataset.justDone, undefined);
  t.mock.timers.tick(1000);
  // 시트가 막 열린 표시도 숨기면 바로 지우고, 앞 타이머가 다시 연 시트의 표시를 일찍 지우지 않는다(카본 검수 A2)
  const g = { key: 'g', name: '묶음', lead: '', state: 'done', st: '', line: '', warn: 0, rows: [{ key: 'r1', name: '줄', word: '양호', value: '', line: '' }] };
  const s = mountToday();
  s.view.render(viewScene('done', { groups: [g], sheet: 'g' }));
  assert.equal(s.sheet.dataset.sheetEnter, '1');
  t.mock.timers.tick(200);
  s.view.render({ visible: false });
  assert.equal(s.sheet.dataset.sheetEnter, undefined, '숨기면 바로 지운다');
  s.view.render(viewScene('done', { groups: [g], sheet: 'g' }));
  assert.equal(s.sheet.dataset.sheetEnter, '1');
  t.mock.timers.tick(200);
  assert.equal(s.sheet.dataset.sheetEnter, '1', '숨길 때 거둔 앞 타이머가 남아 있지 않다');
  s.view.dispose();
  assert.equal(s.sheet.dataset.sheetEnter, undefined, '거두면 바로 지운다');
  t.mock.timers.tick(1000);
  assert.equal(s.sheet.dataset.sheetEnter, undefined);
});

test('화면: 묶음 시트는 닫힘에서 열릴 때만 미세 원근으로 들어오고 0.36초 동안 data-sheet-enter를 세우며, 닫거나 줄이면 하지 않는다', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const g = { key: 'g', name: '묶음', lead: '', state: 'done', st: '', line: '', warn: 0, rows: [{ key: 'r1', name: '줄', word: '양호', value: '', line: '' }] };
  const v = mountToday();
  v.view.render(viewScene('done', { groups: [g], sheet: 'g' }));
  assert.equal(v.sheet.hidden, false);
  assert.deepEqual(v.anims.at(-1), { frames: [{ opacity: 0, transform: 'translateX(14px) scale(.992)' }, { opacity: 1, transform: 'none' }], o: { duration: 260, easing: 'cubic-bezier(.22,1,.36,1)' } });
  assert.equal(v.sheet.dataset.sheetEnter, '1');
  // 열린 채 다시 그리면 다시 하지 않는다
  v.view.render(viewScene('done', { groups: [g], sheet: 'g' }));
  assert.equal(v.anims.length, 1);
  t.mock.timers.tick(360);
  assert.equal(v.sheet.dataset.sheetEnter, undefined);
  v.view.render(viewScene('done', { groups: [g], sheet: null }));
  v.view.render(viewScene('done', { groups: [g], sheet: 'g' }));
  assert.equal(v.sheet.dataset.sheetEnter, '1');
  v.view.render(viewScene('done', { groups: [g], sheet: null }));
  assert.equal(v.sheet.dataset.sheetEnter, undefined, '닫으면 바로 지운다');
  const r = mountToday({ reduced: () => true });
  r.view.render(viewScene('done', { groups: [g], sheet: 'g' }));
  assert.deepEqual([r.anims.length, r.sheet.dataset.sheetEnter], [0, undefined]);
});
