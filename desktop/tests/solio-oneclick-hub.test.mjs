// 솔리오 「원클릭」 통합 허브와 전역 명령 팔레트의 순수 모델(renderer/solio-oneclick-hub.mjs)과 화면 · 스타일의 약속
// (docs/디자인/솔리오_로비리디자인_20261206/설계.md 4절). 자료는 모두 합성이다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from './fixtures/orb-face-source.mjs';
import {
  ONECLICK_TOOLS, ONECLICK_GROUPS, ONECLICK_TITLE, ONECLICK_NEED_DEPT, STATUS_CELLS, axisRoomOf, OFFICE_AXIS_PROGS, OFFICE_SUBNAV_LABEL, AXIS, AXIS_TABS, CHECKUP_AXIS_PROGS, OFFICE_ROOM_PROGS, DESIGN_AXIS_PROGS, SUBNAV_LABEL,
  buildOneclickHub, filterOneclickHub, buildCommandPalette, bizplanStatus, backupStatus, normalizeQuery, cleanText,
} from '../renderer/solio-oneclick-hub.mjs';

const office = (departments = [{ id: 'd1', name: '개발부' }, { id: 'd2', name: '기획부' }], extra = {}) => ({ visible: true, departments, tasking: true, idea: true, ...extra });
const FULL = { programs: [{ key: 'subs' }, { key: 'backup' }, { key: 'office' }], office: office(), backupRaw: { view: 'status', status: { state: 'safe', folders: 3 } }, bizplan: { ok: true, free: { left: 2 } }, pcOn: true, exportable: true };
const keys = hub => hub.groups.flatMap(g => g.items.map(i => i.key));
const strings = v => (typeof v === 'string' ? [v] : Array.isArray(v) ? v.flatMap(strings) : v && typeof v === 'object' ? Object.entries(v).filter(([k]) => k !== 'keywords' && k !== 'run').flatMap(([, x]) => strings(x)) : []);
const BANNED = /[·—]|Claude Code/;

test('15 tools in three groups, each tied to a real run the controller knows (2026-12-08 디자인실 둘 추가)', () => {
  assert.equal(ONECLICK_TOOLS.length, 15);
  assert.deepEqual(ONECLICK_GROUPS.map(g => [g.key, g.label]), [['plan', '사업 기획'], ['brand', '브랜드와 고객'], ['pc', '내 PC와 안전']]);
  assert.deepEqual(ONECLICK_TOOLS.map(t => [t.group, t.key]), [
    ['plan', 'bizplan'], ['plan', 'contests'], ['plan', 'competitors'], ['plan', 'market-demand'], ['plan', 'idea'],
    ['brand', 'design-studio'], ['brand', 'design-canon'], ['brand', 'branding'], ['brand', 'homepage'], ['brand', 'auto-reply'],
    ['pc', 'backup'], ['pc', 'pc'], ['pc', 'harness-clean'], ['pc', 'oss'], ['pc', 'export'],
  ]);
  const byKey = Object.fromEntries(ONECLICK_TOOLS.map(t => [t.key, t]));
  assert.deepEqual(byKey.bizplan.run, { kind: 'room', key: 'bizplan' });
  // 디자인실 둘(설계 3.1절 확정 문구 그대로, 설치판 모든 회원)
  assert.deepEqual([byKey['design-studio'].name, byKey['design-studio'].desc, byKey['design-studio'].need, byKey['design-studio'].run],
    ['디자인 스튜디오', '사업계획서 정본을 바탕으로 화면 시안 둘을 짓습니다.', 'member', { kind: 'room', key: 'design-studio' }]);
  assert.deepEqual([byKey['design-canon'].name, byKey['design-canon'].desc, byKey['design-canon'].need, byKey['design-canon'].run],
    ['사업계획서 정본', '모든 솔리오 기능이 함께 보는 기준 문서를 채우고 보강합니다.', 'member', { kind: 'room', key: 'design-canon' }]);
  assert.deepEqual(byKey.backup.run, { kind: 'room', key: 'backup' });
  assert.deepEqual(byKey.export.run, { kind: 'room', key: 'export' });
  assert.deepEqual(byKey.pc.run, { kind: 'aside', key: 'pc' });
  assert.deepEqual(byKey.idea.run, { kind: 'office-idea' });
  for (const f of ['contests', 'competitors', 'market-demand', 'branding', 'homepage', 'auto-reply', 'harness-clean', 'oss']) assert.deepEqual(byKey[f].run, { kind: 'office-feature', feature: f });
  assert.equal(byKey.bizplan.name, '사업계획서 심사');
  assert.equal(byKey.bizplan.desc, '심사위원 둘이 읽고 고칠 곳을 짚어 줍니다.');
  assert.equal(byKey.pc.name, 'PC 보안 진단', '오른쪽 레일과 같은 이름(GPT 검수 GC7)');
  // 이름과 설명은 실제로 열리는 기능 화면의 제목과 하는 일에 맞춘다(Fable 검수 F1 · F3)
  assert.equal(byKey.branding.name, '브랜딩 시안');
  assert.equal(byKey.branding.desc, '색과 글꼴, 말투가 다른 브랜드 시안 셋을 만들어 고르게 합니다.');
  assert.doesNotMatch(byKey.branding.desc, /로고/, '브랜딩 시안은 로고를 만들지 않는다(F1)');
  assert.equal(byKey.idea.name, '아이디어 띵킹');
  assert.equal(byKey.idea.desc, '주제를 적으면 AI 직원 둘이 답하고 팀장이 비교해 추천합니다.');
  assert.equal(byKey.homepage.name, '홈페이지 제작');
  assert.equal(byKey.homepage.desc, '참고 사이트를 읽고 첫 화면 초안 둘을 짓습니다.');
  assert.equal(byKey.contests.name, '공모전 조사관');
  assert.equal(byKey['auto-reply'].name, '자동 답장 비서');
  assert.equal(byKey.oss.name, '오픈소스');
  assert.equal(byKey.competitors.name, '경쟁사', '사무실 기능 줄과 화면 제목(조사관, 경쟁사)과 같은 이름');
  // 예전 이름으로 찾아도 그대로 걸린다
  const old = { branding: '브랜딩 스튜디오', idea: '아이디어 정리', homepage: '홈페이지 초안', contests: '공모전 조사', 'auto-reply': '메일 자동 답장', oss: '오픈소스 점검', competitors: '경쟁사 분석' };
  for (const [k, word] of Object.entries(old)) assert.ok(byKey[k].keywords.includes(word), k + ' keeps ' + word);
});

test('the full hub: every tool, live status lines, departments and the first department by default', () => {
  const hub = buildOneclickHub({ ...FULL, next: '백업 부품 새 판 0.8.0' });
  assert.equal(hub.title, ONECLICK_TITLE);
  assert.equal(hub.count, 15);
  assert.equal(hub.lead, '15가지를 한 곳에 모았습니다');
  assert.deepEqual(hub.departments, [{ id: 'd1', name: '개발부' }, { id: 'd2', name: '기획부' }]);
  assert.equal(hub.activeDeptId, 'd1');
  assert.equal(hub.next, '백업 부품 새 판 0.8.0');
  const item = k => hub.groups.flatMap(g => g.items).find(i => i.key === k);
  assert.equal(item('bizplan').status, '무료 심사 2번 남음');
  assert.equal(item('backup').status, '폴더 3개를 지키는 중');
  assert.equal(item('contests').status, '', '부서를 고른 채면 부서 기능의 상태 줄은 비운다(카본 맹검 V2-c)');
  assert.equal(item('contests').deptName, '개발부');
  assert.deepEqual(item('contests').run, { kind: 'office-feature', feature: 'contests', deptId: 'd1' });
  assert.deepEqual(item('idea').run, { kind: 'office-idea', deptId: 'd1' });
  // 고른 부서
  const picked = buildOneclickHub({ ...FULL, selectedDeptId: 'd2' });
  assert.equal(picked.activeDeptId, 'd2');
  assert.equal(picked.groups[0].items.find(i => i.key === 'market-demand').deptName, '기획부');
  // 사라진 부서를 골랐으면 첫 부서
  assert.equal(buildOneclickHub({ ...FULL, selectedDeptId: 'gone' }).activeDeptId, 'd1');
});

test('tools the account may not open are left out honestly, and an empty group hides', () => {
  const plain = buildOneclickHub({ programs: [{ key: 'subs' }] });
  assert.deepEqual(keys(plain), ['bizplan', 'design-studio', 'design-canon'], '디자인실 둘은 모든 회원에게 열린다');
  assert.deepEqual(plain.groups.map(g => g.key), ['plan', 'brand'], '내 PC 묶음은 숨는다');
  assert.equal(plain.deptNeeded, false);
  assert.deepEqual(keys(buildOneclickHub({ programs: [{ key: 'backup' }], pcOn: true })), ['bizplan', 'design-studio', 'design-canon', 'backup', 'pc']);
  assert.deepEqual(keys(buildOneclickHub({ exportable: true })), ['bizplan', 'design-studio', 'design-canon', 'export']);
  // 사무실은 있지만 일 맡기기가 꺼진 판이면 부서 기능을 열 수 없다
  assert.deepEqual(keys(buildOneclickHub({ office: office(undefined, { tasking: false }) })), ['bizplan', 'design-studio', 'design-canon']);
  // 아이디어 띵킹 다리가 없으면 아이디어 정리가 없다
  assert.ok(!keys(buildOneclickHub({ office: office(undefined, { idea: false }) })).includes('idea'));
  assert.ok(!keys(buildOneclickHub({ office: { visible: false } })).includes('contests'));
});

test('without a department the office tools ask to make one first', () => {
  const hub = buildOneclickHub({ office: office([]) });
  assert.equal(hub.deptNeeded, true);
  assert.equal(hub.activeDeptId, null);
  const contests = hub.groups[0].items.find(i => i.key === 'contests');
  assert.equal(contests.status, ONECLICK_NEED_DEPT);
  assert.equal(contests.needsDept, true);
  assert.deepEqual(contests.run, { kind: 'office-feature', feature: 'contests', deptId: null });
});

test('status lines follow the real snapshots', () => {
  assert.equal(bizplanStatus(null), '계획서를 놓으면 시작합니다');
  assert.equal(bizplanStatus({ ok: true, free: { left: 0 } }), '무료 심사를 다 썼습니다');
  assert.equal(bizplanStatus({ ok: true, free: { left: 1 }, view: { read: { status: 'ok' }, scores: { judges: [{ status: 'ok' }, { status: 'failed' }] } } }), '심사 완료');
  assert.equal(bizplanStatus({ ok: true, busy: 'read' }), '심사하는 중');
  assert.equal(backupStatus({ note: '업데이트 필요' }, { status: { state: 'safe', folders: 2 } }), '업데이트 필요');
  assert.equal(backupStatus({ note: '시작 전' }, null), '시작 전');
  assert.equal(backupStatus(null, null), '정해 둔 폴더를 한 번에 챙깁니다');
});

test('backup: a paused, off or troubled backup never says it is guarding folders, whatever the folder count (GPT 검수 GB1)', () => {
  const raw = (state, extra = {}) => ({ view: 'status', status: { state, folders: 4, ...extra } });
  assert.equal(backupStatus({ note: '지키는 중' }, raw('safe')), '폴더 4개를 지키는 중');
  assert.equal(backupStatus(null, raw('safe')), '폴더 4개를 지키는 중');
  assert.equal(backupStatus({ note: '멈춤' }, raw('paused')), '멈춤');
  assert.equal(backupStatus(null, raw('paused')), '멈춤');
  assert.equal(backupStatus({ note: '꺼짐' }, raw('off')), '꺼짐');
  assert.equal(backupStatus(null, raw('off')), '꺼짐');
  assert.equal(backupStatus({ note: '확인 필요' }, raw('attention')), '확인 필요');
  assert.equal(backupStatus(null, raw('error')), '확인 필요', 'a state Solio does not know is not called safe');
  assert.equal(backupStatus({ note: '확인 필요' }, raw('safe')), '확인 필요', 'safe with a failed restore proof still asks for a look');
  assert.equal(backupStatus({ note: '확인 중' }, { view: 'checking', status: { state: 'safe', folders: 4 } }), '확인 중');
  assert.equal(backupStatus(null, { status: { folders: 4 } }), '정해 둔 폴더를 한 번에 챙깁니다', 'no state, no claim');
  // 허브 줄도 같은 말을 한다
  const hub = buildOneclickHub({ ...FULL, backup: { visible: true, note: '멈춤' }, backupRaw: raw('paused') });
  assert.equal(hub.groups.flatMap(g => g.items).find(i => i.key === 'backup').status, '멈춤');
});

test('bizplan: 「심사 완료」 only when a judge actually scored it, even if the reading was partial (GPT 검수 GB5)', () => {
  const judged = (read, judges, extra = {}) => ({ ok: true, free: { left: 1 }, view: { read: { status: read }, scores: { judges } }, ...extra });
  assert.equal(bizplanStatus(judged('ok', [{ status: 'ok' }, { status: 'ok' }])), '심사 완료');
  assert.equal(bizplanStatus(judged('partial', [{ status: 'failed' }, { status: 'ok' }])), '심사 완료', 'partial reading with a real score is done');
  assert.equal(bizplanStatus(judged('ok', [{ status: 'failed' }, { status: 'failed' }])), '심사 결과를 내지 못했습니다');
  assert.equal(bizplanStatus(judged('partial', [{ status: 'failed' }])), '심사 결과를 내지 못했습니다');
  assert.equal(bizplanStatus({ ok: true, free: { left: 1 }, view: { read: { status: 'ok' } }, notice: { code: 'JUDGES_FAILED', counted: true } }), '심사 결과를 내지 못했습니다');
  assert.equal(bizplanStatus({ ok: true, free: { left: 1 }, view: { read: { status: 'ok' } } }), '무료 심사 1번 남음', 'read only, never judged: not done');
  assert.equal(bizplanStatus(judged('failed', [{ status: 'ok' }])), '무료 심사 1번 남음', 'a failed reading is not done');
});

test('department names are kept as the person wrote them, so 「Claude Code 운영」 and 「AI 운영」 stay two (GPT 검수 GB6)', () => {
  const hub = buildOneclickHub({ office: office([{ id: 'a', name: 'Claude Code 운영' }, { id: 'b', name: 'AI 운영' }, { id: 'c', name: '  ' }]) });
  assert.deepEqual(hub.departments, [{ id: 'a', name: 'Claude Code 운영' }, { id: 'b', name: 'AI 운영' }, { id: 'c', name: '이름 없는 부서' }]);
  assert.equal(hub.activeDeptName, 'Claude Code 운영');
});

test('a plain member without the office axis still finds 「구독과 정산」 in the palette (GPT 검수 GA4, 2026-12-13 안쪽 방)', () => {
  const plain = buildCommandPalette({ hub: buildOneclickHub({ programs: [{ key: 'subs' }] }), subsOn: true });
  const subs = plain.items.find(i => i.id === 'sub:subs');
  assert.ok(subs, '구독과 정산 항목이 있다');
  assert.equal(subs.label, '구독과 정산');
  assert.equal(subs.section, '자주 여는 것', '낱말 없이 열면 자주 여는 줄에 선다');
  assert.deepEqual(subs.run, { kind: 'room', key: 'subs' });
  assert.equal(buildCommandPalette({ query: '구독', subsOn: true }).items[0].section, '안쪽 방', '메뉴 정리 1단계부터 구독과 정산은 안쪽 방이다');
  assert.equal(buildCommandPalette({ query: '구독', subsOn: true }).items[0].id, 'sub:subs');
  assert.equal(buildCommandPalette({ query: '정산', subsOn: true }).items[0].id, 'sub:subs');
  assert.equal(subs.hint, 'AI 구독의 남은 양과 결제 영수증');
  // 매출 관리와 견적 비서는 방이 아니라 그 자리에서 여는 창이다. 이름으로 찾거나 모두 볼 때만 서고, 열 수 없는 PC에서는 서지 않는다
  const on = { workOn: true, revenueOn: true, estimateOn: true, subsOn: true };
  for (const [word, id, run] of [['매출 관리', 'revenue', { kind: 'revenue' }], ['받을 돈', 'revenue', { kind: 'revenue' }], ['견적 비서', 'estimate', { kind: 'estimate' }], ['메일', 'estimate', { kind: 'estimate' }]]) {
    const it = buildCommandPalette({ ...on, query: word }).items[0];
    assert.deepEqual([it.id, it.run, it.section], [id, run, '가게 일'], word);
  }
  // 「견적」과 「문의」는 날마다 만드는 새 견적이 먼저고, 견적 비서는 그 아래에 선다
  // 답장을 찾는 분도 메일을 이어 둔 분만은 아니다. 붙여 넣어 만드는 길이 먼저다(2026-12-24)
  for (const word of ['견적', '문의', '답장', '답변', '회신']) assert.deepEqual(buildCommandPalette({ ...on, query: word }).items.slice(0, 2).map(i => i.id), ['work:new', 'estimate'], word);
  const has = extra => buildCommandPalette(extra).items.filter(i => i.id === 'revenue' || i.id === 'estimate').length;
  assert.deepEqual([has(on), has({ ...on, every: true }), has({ every: true })], [0, 2, 0]);
  assert.equal(buildCommandPalette({}).items.some(i => i.id === 'sub:subs'), false, 'without the subs room there is no entry');
  // 하위 방 판에 이미 있으면 두 번 세우지 않는다
  const checkupSubnav = { items: ['oneclick', 'subs'].map(key => ({ key })) };
  assert.equal(buildCommandPalette({ checkupSubnav, subsOn: true }).items.filter(i => i.id === 'sub:subs').length, 1);
});

test('search filters by name, Korean and English synonyms, and hides empty groups', () => {
  const hub = buildOneclickHub(FULL);
  const q = query => keys(filterOneclickHub(hub, query));
  assert.deepEqual(q('백업'), ['backup']);
  assert.deepEqual(q('backup'), ['backup']);
  assert.deepEqual(q('공모전'), ['contests']);
  assert.deepEqual(q('경쟁사'), ['competitors']);
  assert.deepEqual(q('시장'), ['market-demand']);
  assert.deepEqual(q('아이디어'), ['idea']);
  assert.deepEqual(q('브랜딩'), ['branding']);
  assert.deepEqual(q('홈페이지'), ['homepage']);
  assert.deepEqual(q('자동 답장'), ['auto-reply']);
  for (const [word, key] of [['브랜딩 스튜디오', 'branding'], ['아이디어 정리', 'idea'], ['홈페이지 초안', 'homepage'], ['메일 자동 답장', 'auto-reply'], ['공모전 조사', 'contests'], ['오픈소스 점검', 'oss'], ['경쟁사 분석', 'competitors']]) assert.equal(q(word)[0], key, word + ' still finds ' + key + ' first');
  assert.ok(q('메일').includes('auto-reply'));
  assert.ok(q('보안').includes('pc'));
  assert.ok(q('코드').includes('harness-clean'));
  assert.ok(q('오픈소스').includes('oss'));
  assert.ok(q('내보내기').includes('export'));
  const none = filterOneclickHub(hub, '없는낱말');
  assert.equal(none.empty, true);
  assert.deepEqual(none.groups, []);
  assert.equal(filterOneclickHub(hub, '').count, 15);
  assert.deepEqual(q('디자인 스튜디오'), ['design-studio']);
  assert.deepEqual(q('정본')[0], 'design-canon');
  assert.deepEqual(q('브랜딩'), ['branding'], '「랜딩 페이지」 낱말이 브랜딩 찾기에 끼지 않는다');
  assert.deepEqual(keys(buildOneclickHub({ ...FULL, query: '백업' })), ['backup'], 'query를 넘기면 바로 거른다');
  assert.equal(normalizeQuery(' Auto Reply '), 'autoreply');
});

test('command palette(한 목록 설계 4-4절, 사무실 설계 3-2절): 낱말 없이 열면 자주 여는 줄만 서고, 모두 보면 내 가게의 방, 안쪽 방, 사무실, 화면과 계정 in order, with no axis rows and no hub tool rows', () => {
  const hub = buildOneclickHub(FULL);
  const checkupSubnav = { axis: 'oneclick', items: ['oneclick', 'pc', 'backup', 'subs', 'workflows'].map(key => ({ key, label: SUBNAV_LABEL[key] })), on: 'oneclick' };
  const officeSubnav = { axis: 'office', items: ['office-oneclick', 'todo', 'office', 'bizplan'].map(key => ({ key, label: SUBNAV_LABEL[key] })), on: null };
  const base = { hub, checkupSubnav, officeSubnav, communityOn: true, subsOn: true, booksOn: true, calmOn: true, inboxCount: 3 };
  // 한 화면에 들어오는 줄만 서고, 마지막 줄이 나머지를 편다(2026-12-23). 펴도 앞의 차례는 그대로다
  const quick = buildCommandPalette({ ...base, theme: 'light' }).items, often = ['place:oneclick', 'place:more', 'place:setup', 'sub:subs', 'more:inbox', 'settings'];
  assert.deepEqual(quick.map(i => i.id), [...often, 'every']);
  assert.deepEqual(quick.map(i => i.section), ['자리', '자리', '자리', '자주 여는 것', '자주 여는 것', '자주 여는 것', '']);
  assert.deepEqual([quick.at(-1).label, quick.at(-1).hint, quick.at(-1).run], ['모두 보기', '방과 봇, 설정 14가지', { kind: 'every' }]);
  assert.ok(buildCommandPalette({ ...base, workOn: true }).items.length <= 10, '낱말 없이 연 목록은 스크롤 없이 한 화면이다');
  assert.equal(quick.some(i => 'quick' in i || 'low' in i || 'order' in i), false, '안에서 쓰는 칸은 내보내지 않는다');
  const all = buildCommandPalette({ ...base, every: true, theme: 'light' });
  const ids = all.items.map(i => i.id);
  assert.deepEqual(ids, [
    ...often, 'sub:design-canon', 'sub:design-brand', 'sub:bizplan', 'sub:design-refs', 'sub:design-mcp',
    'sub:pc', 'sub:backup', 'sub:workflows', 'sub:office',
    'more:books', 'more:community', 'calm', 'account',
    'theme',
  ]);
  assert.deepEqual([...new Set(all.items.map(i => i.section))], ['자리', '자주 여는 것', '내 가게', '안쪽 방', '사무실', '화면과 계정']);
  // 옛 축 이동(점검실, 사무실, 디자인실, 커스텀)과 원클릭 허브의 15개 도구 줄은 서지 않는다
  assert.equal(ids.some(i => i.startsWith('nav:') || i.startsWith('tool:')), false);
  const at = id => all.items.find(i => i.id === id);
  assert.deepEqual(['place:oneclick', 'place:setup', 'place:more'].map(id => [at(id).label, at(id).run]), [
    ['오늘', { kind: 'nav', target: 'oneclick' }], ['내 가게', { kind: 'nav', target: 'design' }], ['사무실', { kind: 'nav', target: 'more' }]]);
  assert.deepEqual(['sub:design-canon', 'sub:design-brand', 'sub:bizplan', 'sub:design-refs', 'sub:design-mcp'].map(id => [at(id).label, at(id).hint]),
    [['내 가게 정보', ''], ['브랜드 키트', ''], ['AI 심사', ''], ['참고 디자인', ''], ['외부 도구 연결', '']], '어디의 방인지는 구역 이름이 말한다');
  assert.equal(at('sub:design-brand').section, '내 가게');
  assert.deepEqual(at('sub:bizplan').run, { kind: 'room', key: 'bizplan' });
  assert.deepEqual(['sub:pc', 'sub:backup', 'sub:subs', 'sub:workflows', 'sub:office'].map(id => at(id).label), ['내 PC 진단', '업무 백업', '구독과 정산', '협업 흐름', 'AI 직원']);
  assert.deepEqual(at('sub:pc').run, { kind: 'aside', key: 'pc' });
  assert.deepEqual([at('more:inbox').label, at('more:inbox').hint, at('more:inbox').run], ['알림 모두 보기', '새 알림 3건', { kind: 'more', key: 'inbox' }]);
  assert.equal(buildCommandPalette({ ...base, inboxCount: 0 }).items.find(i => i.id === 'more:inbox').hint, '지난 7일 동안 일어난 일');
  assert.deepEqual([at('more:books').run, at('more:community').run, at('calm').run], [{ kind: 'more', key: 'books' }, { kind: 'more', key: 'community' }, { kind: 'calm' }]);
  assert.deepEqual([at('settings').run, at('account').run, at('theme').run], [{ kind: 'aside', key: 'settings' }, { kind: 'aside', key: 'account' }, { kind: 'theme-toggle' }]);
  assert.equal(at('theme').label, '화면 테마 바꾸기 (라이트/다크)');
  assert.equal(buildCommandPalette({ hub, every: true, theme: 'dark' }).items.find(i => i.id === 'theme').hint, '라이트로 바꿉니다');
  // 열리지 않은 것은 줄이 없다: 서재, 커뮤니티, Calm, 내 계정, 구독(하위 방 판도 없을 때)
  const bare = buildCommandPalette({ accountOn: false, every: true }).items.map(i => i.id);
  assert.deepEqual(bare.filter(i => i.startsWith('more:') || ['calm', 'settings', 'account'].includes(i)), ['more:inbox', 'settings']);
  // 옛 낱말로 찾아도 새 자리가 나온다(설계 4-4절)
  const first = (query, extra = {}) => buildCommandPalette({ query, ...base, ...extra }).items[0]?.id;
  for (const word of ['오늘', '점검실', '점검실 원클릭', '사무실 원클릭', '원클릭', '커스텀', '일감', '일감 확인', '할 일', '견적', 'today']) assert.equal(first(word), 'place:oneclick', word);
  for (const word of ['내 가게', '내 AI 세팅', '디자인실', '디자인 스튜디오', '브랜드 팩']) assert.equal(first(word), 'place:setup', word);
  // 옛 이름 「더 보기」와 새 이름 「사무실」, 봇과 업무 강도는 사무실 자리로 간다(사무실 설계 3-2절)
  for (const word of ['사무실', '더 보기', '더보기', '봇', '업무 강도', 'office']) assert.equal(first(word), 'place:more', word);
  for (const word of ['AI 심사', '사업계획서', '계획서']) assert.equal(first(word), 'sub:bizplan', word);
  for (const word of ['내 가게 정보', '사업계획서 정본', '정본']) assert.equal(first(word), 'sub:design-canon', word);
  assert.equal(first('브랜드 키트'), 'sub:design-brand');
  assert.equal(first('외부 도구 연결'), 'sub:design-mcp');
  assert.equal(first('백업'), 'sub:backup');
  assert.equal(first('업무 백업'), 'sub:backup');
  assert.equal(first('내 PC 진단'), 'sub:pc');
  assert.equal(first('보안'), 'sub:pc');
  assert.equal(first('구독'), 'sub:subs');
  assert.equal(first('워크플로우'), 'sub:workflows');
  assert.equal(first('협업흐름'), 'sub:workflows');
  assert.equal(first('AI 직원'), 'sub:office');
  assert.equal(first('알림'), 'more:inbox');
  assert.equal(first('서재'), 'more:books');
  assert.equal(first('커뮤니티'), 'more:community');
  assert.equal(first('설정'), 'settings');
  assert.equal(first('계정'), 'account');
  assert.equal(first('테마'), 'theme');
  assert.equal(first('다크'), 'theme');
  assert.equal(first('light'), 'theme');
  assert.equal(first('숏폼'), undefined, '가게 숏폼이 열리지 않은 계정에는 숏폼 줄이 없다');
  assert.equal(first('숏폼', { shortformOn: true }), 'more:shortform');
  assert.deepEqual(buildCommandPalette({ query: '숏폼', shortformOn: true }).items[0].run, { kind: 'more', key: 'shortform' });
  // 가게 업무는 그 다리가 있는 PC에서만 선다. 낱말 없이 열면 자리 셋 바로 다음이고, 그 안의 새 견적과 가격표, 손님도 이름으로 바로 연다
  assert.equal(buildCommandPalette(base).items.some(i => /^(sub:work$|work:)/.test(i.id)), false);
  const shopFirst = buildCommandPalette({ ...base, workOn: true }).items.map(i => i.id);
  assert.deepEqual(shopFirst, ['place:oneclick', 'place:more', 'place:setup', 'sub:work', 'work:new', 'sub:subs', 'more:inbox', 'settings', 'every']);
  const work = (query, id) => buildCommandPalette({ ...base, query, workOn: true }).items.find(i => i.id === id);
  for (const word of ['가게 업무', '사업 점검', '주문', '일하는 순서', '재고', '취소', '환불', '발주', '재료']) assert.equal(first(word, { workOn: true }), 'sub:work', word);
  for (const word of ['새 견적', '견적', '견적서', '카톡', '문의', '답장', '손님 문의', '고객 답변']) assert.equal(first(word, { workOn: true }), 'work:new', word);
  for (const word of ['가격표', '단가']) assert.equal(first(word, { workOn: true }), 'work:prices', word);
  for (const word of ['영업시간', '운영시간', '휴무', '휴무일', '쉬는 날', '준비시간']) assert.equal(first(word, { workOn: true }), 'work:hours', word);
  assert.deepEqual(work('영업시간', 'work:hours').run, { kind: 'work', target: { tab: 'data', id: 'hours' } });
  for (const word of ['손님', '고객', '단골']) assert.equal(first(word, { workOn: true, officeBots: true }), 'work:people', word);
  assert.deepEqual([work('가게 업무', 'sub:work').run, work('새 견적', 'work:new').run, work('가격표', 'work:prices').run, work('손님', 'work:people').run],
    [{ kind: 'room', key: 'work' }, { kind: 'work', target: { tab: 'orders', id: 'new' } }, { kind: 'work', target: { tab: 'data', id: 'prices' } }, { kind: 'work', target: { tab: 'data', id: 'people' } }]);
  assert.equal(buildCommandPalette({ ...base, workOn: true, place: { place: 'setup', room: 'work' } }).items.find(i => i.id === 'sub:work').hint, '지금 여기');
  // 장부도 그 다리가 있는 PC에서만 가게 일에 선다
  assert.equal(buildCommandPalette({ ...base, query: '장부' }).items.some(i => i.id === 'sub:ledger'), false);
  for (const word of ['장부', '부가세', '세금', '홈택스']) assert.equal(first(word, { workOn: true, revenueOn: true, ledgerOn: true }), 'sub:ledger', word);
  assert.equal(first('매출 관리', { workOn: true, revenueOn: true, ledgerOn: true }), 'revenue');
  const none = buildCommandPalette({ query: '아무것도없음', ...base });
  assert.equal(none.empty, true);
});

test('command palette: 「지금 여기」 follows the place the person is in, and Solio Pick and attached products stand under 도구 after the inner rooms (2026-12-13)', () => {
  const hint = (place, id, extra = {}) => buildCommandPalette({ place, subsOn: true, every: true, ...extra }).items.find(i => i.id === id)?.hint;
  assert.equal(hint({ place: 'oneclick', room: null }, 'place:oneclick'), '지금 여기');
  assert.equal(hint({ place: 'oneclick', room: 'subs' }, 'place:oneclick'), '직접 하실 일과 점검', '오늘 뒤 안쪽 방에 있으면 오늘이 아니다');
  assert.equal(hint({ place: 'oneclick', room: 'subs' }, 'sub:subs'), '지금 여기');
  assert.equal(hint({ place: 'more', room: 'subs' }, 'sub:subs'), '지금 여기', '더 보기에서 연 방도 지금 여기다');
  assert.equal(hint({ place: 'more', room: null }, 'place:more'), '지금 여기');
  assert.equal(hint({ place: 'more', room: 'settings' }, 'settings'), '지금 여기');
  // 판 2부터 내 가게에도 첫 화면(요약 한 장)이 있어, 오늘처럼 안쪽 방에 있으면 자리 줄은 지금 여기가 아니다
  assert.equal(hint({ place: 'setup', room: null }, 'place:setup'), '지금 여기');
  assert.equal(hint({ place: 'setup', room: 'design-brand' }, 'place:setup'), '가게 일과 내 가게 정보', '내 가게 안쪽 방에 있으면 내 가게 첫 화면이 아니다');
  assert.equal(hint({ place: 'setup', room: 'design-brand' }, 'sub:design-brand'), '지금 여기');
  assert.equal(hint({ place: 'setup', room: 'design-brand' }, 'sub:design-canon'), '');
  assert.equal(hint({ place: 'setup', room: 'bizplan' }, 'sub:bizplan'), '지금 여기');
  assert.equal(hint(null, 'place:oneclick'), '직접 하실 일과 점검');
  const pickHub = { groups: [
    { key: 'plan', items: [{ key: 'contests', name: '공모전 조사', desc: '없는 줄', run: { kind: 'office-feature', feature: 'contests' } }] },
    { key: 'pick', items: [{ key: 'pick', name: 'Solio Pick', desc: '고르기를 돕습니다', status: '', run: { kind: 'pick' }, keywords: ['pick'] }] },
    { key: 'products', items: [{ key: 'p:proof', name: 'SYNK Proof', desc: '증빙을 정리합니다', status: '', run: { kind: 'product', key: 'proof' }, keywords: ['proof'] }] },
  ] };
  const ids = buildCommandPalette({ hub: pickHub, subsOn: true, every: true, booksOn: true }).items.map(i => i.id);
  assert.deepEqual(ids.filter(i => i.startsWith('tool:')), ['tool:pick', 'tool:p:proof'], '원클릭 허브의 도구(공모전 조사)는 서지 않고 Pick과 제품만 선다');
  assert.ok(ids.indexOf('sub:subs') < ids.indexOf('tool:pick') && ids.indexOf('tool:p:proof') < ids.indexOf('more:books'));
  assert.equal(buildCommandPalette({ hub: pickHub, every: true }).items.find(i => i.id === 'tool:pick').section, '도구');
});

test('command palette: 내 가게 lists its five rooms and, only when they can open, its two windows (한 목록 설계 4-2절)', () => {
  const sub = extra => buildCommandPalette({ every: true, ...extra }).items.filter(i => i.id.startsWith('sub:')).map(i => i.id);
  assert.deepEqual(sub({}), ['sub:design-canon', 'sub:design-brand', 'sub:bizplan', 'sub:design-refs', 'sub:design-mcp']);
  assert.deepEqual(sub({ motifable: true, exportable: true }), ['sub:design-canon', 'sub:design-brand', 'sub:bizplan', 'sub:design-refs', 'sub:design-mcp', 'sub:motif', 'sub:export']);
  assert.deepEqual(sub({ exportable: true }).slice(-1), ['sub:export']);
  const pal = buildCommandPalette({ motifable: true, exportable: true, every: true });
  const at = id => pal.items.find(i => i.id === id);
  assert.deepEqual([at('sub:motif').label, at('sub:motif').section, at('sub:motif').hint, at('sub:motif').run], ['내 모티프', '내 가게', '', { kind: 'room', key: 'motif' }]);
  assert.deepEqual([at('sub:export').label, at('sub:export').run], ['설정 내보내기', { kind: 'room', key: 'export' }]);
  // 메뉴에서 뺀 디자인 스튜디오와 브랜드 팩은 방 줄이 없다. 그 이름으로 찾으면 내 가게가 나온다
  assert.equal(pal.items.some(i => i.id === 'sub:design-studio' || i.id === 'sub:design-pack'), false);
  const first = q => buildCommandPalette({ query: q, motifable: true, exportable: true }).items[0]?.id;
  assert.equal(first('모티프'), 'sub:motif');
  assert.equal(first('내보내기'), 'sub:export');
  assert.equal(first('참고 디자인'), 'sub:design-refs');
  assert.equal(first('mcp'), 'sub:design-mcp');
  assert.equal(first('디자인실'), 'place:setup');
});

test('no screen string carries a middle dot, an em dash or the words Claude Code', () => {
  const hub = buildOneclickHub({ ...FULL, office: office([{ id: 'x', name: 'Claude Code · 개발 — 부' }]), next: '할 일 · 하나' });
  // 사람이 지은 부서 이름은 우리 글이 아니라 원문 그대로 둔다(GPT 검수 GB6). 그 칸만 빼고 본다
  const ours = v => (Array.isArray(v) ? v.map(ours) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).filter(([k]) => !['departments', 'activeDeptName', 'deptName'].includes(k)).map(([k, x]) => [k, ours(x)])) : v);
  for (const s of strings(ours(hub))) assert.ok(!BANNED.test(s), s);
  assert.equal(hub.activeDeptName, 'Claude Code · 개발 — 부');
  const pal = buildCommandPalette({ every: true, workOn: true, hub, seg: { tabs: [...AXIS_TABS] }, checkupSubnav: { items: CHECKUP_AXIS_PROGS.map(key => ({ key })) }, officeSubnav: { items: OFFICE_AXIS_PROGS.map(key => ({ key })) }, designSubnav: { items: DESIGN_AXIS_PROGS.map(key => ({ key })) }, communityOn: true, subsOn: true });
  for (const it of pal.items) for (const s of [it.label, it.hint, it.section]) assert.ok(!BANNED.test(s), s);
  for (const t of ONECLICK_TOOLS) for (const s of [t.name, t.desc]) assert.ok(!BANNED.test(s), s);
  for (const a of AXIS) assert.ok(!BANNED.test(a.label));
  for (const s of Object.values(OFFICE_SUBNAV_LABEL)) assert.ok(!BANNED.test(s));
  for (const s of Object.values(SUBNAV_LABEL)) assert.ok(!BANNED.test(s));
  assert.equal(cleanText('A · B — C'), 'A B C');
  const view = fs.readFileSync(new URL('../renderer/solio-oneclick-hub-view.mjs', import.meta.url), 'utf8');
  const literals = [...view.matchAll(/'([^'\n]*[가-힣][^'\n]*)'/g)].map(m => m[1]);
  assert.ok(literals.length > 5);
  for (const s of literals) assert.ok(!BANNED.test(s), s);
});

test('the cockpit sheet: linked after the lobby sheet, scoped under #portal-entry, two columns on one hairline, one column under 960px, both themes', () => {
  const html = fs.readFileSync(new URL('../renderer/index.html', import.meta.url), 'utf8');
  const lobby = html.indexOf('href="./solio-lobby.css"'), hub = html.indexOf('href="./solio-oneclick-hub.css"');
  assert.ok(lobby > 0 && hub > lobby, 'solio-lobby.css 뒤에 링크한다');
  const css = fs.readFileSync(new URL('../renderer/solio-oneclick-hub.css', import.meta.url), 'utf8');
  const body = css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/@keyframes [\w-]+\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, '').replace(/@font-face\{[^}]*\}/g, '');
  for (const block of body.split('}')) {
    const sel = block.split('{')[0].trim();
    if (!sel || sel.startsWith('@media') || /^[\d.%\s,from to]+$/.test(sel)) continue;
    const parts = sel.replace(/^@media[^{]*\{/, '').split(',').map(x => x.trim()).filter(Boolean);
    for (const one of parts) assert.ok(/#portal-entry/.test(one), '모든 선택자를 #portal-entry 아래에: ' + one);
  }
  // 시안 A 2열 콕핏: 최대 1240px, 왼쪽 무대와 오른쪽 네 영역 사이에는 가는 세로 헤어라인 하나만
  assert.match(css, /\.room-oneclick \.ck\{display:grid;grid-template-columns:minmax\(0,1fr\) minmax\(0,1\.12fr\);align-items:center;max-width:1240px/);
  assert.match(css, /--ck-rule:rgba\(243,241,236,\.09\)/);
  assert.match(css, /\.room-oneclick \.ck-areas\{[^}]*border-left:1px solid var\(--ck-rule\)/);
  assert.match(css, /@media \(max-width:960px\)\{\s*#portal-entry \.room-oneclick \.ck\{grid-template-columns:minmax\(0,1fr\)/);
  assert.match(css, /\.room-oneclick \.ck-areas\{padding:clamp\(22px,3\.4vh,32px\) 0 0;border-left:0;border-top:1px solid var\(--ck-rule\)\}/);
  // 계기판: 1px 기준 원, 1.5px 트랙, 2.4px 끝이 둥근 원호
  assert.match(css, /\.ck-ref\{fill:none;stroke:rgba\(var\(--ck-ink-rgb\),\.07\);stroke-width:1;/);
  assert.match(css, /\.ck-track\{fill:none;stroke:rgba\(var\(--ck-ink-rgb\),\.12\);stroke-width:1\.5;/);
  assert.match(css, /\.ck-arc\{fill:none;stroke:url\(#ck-arc-grad\);stroke-width:2\.4;stroke-linecap:round;/);
  assert.match(css, /--dial:clamp\(236px,34vh,326px\)/);
  assert.match(css, /\.ck\[data-phase="running"\] \.ck-sweep\{opacity:\.12\}/, '광학 스윕은 점검 중에만 .12로 선다');
  // 타이포그래피: Inter Tight 가벼운 숫자(앱에 실린 가는 굵기 글꼴), SUIT 300 제목
  assert.match(css, /@font-face\{font-family:'Solio Num';src:url\('\.\/fonts\/InterTight-Light-latin\.woff2'\) format\('woff2'\);font-weight:200 300/);
  assert.ok(fs.existsSync(new URL('../renderer/fonts/InterTight-Light-latin.woff2', import.meta.url)), '가는 숫자 글꼴이 앱과 함께 실린다');
  assert.ok(fs.existsSync(new URL('../renderer/fonts/InterTight-OFL.txt', import.meta.url)), '글꼴 사용 허락(OFL)도 함께 둔다');
  assert.match(css, /\.ck-pct\{margin:0;font:200 clamp\(38px,4\.8vh,54px\)\/1 var\(--ck-num\);letter-spacing:-\.04em;font-variant-numeric:tabular-nums/);
  assert.match(css, /\.ck-title\{margin:0;font:300 clamp\(22px,2\.3vw,31px\)\/1\.32 var\(--orb-sans\);letter-spacing:-\.022em/);
  // 단 하나의 주 단추: 아이보리 알약(#F3F1EC 바탕, 검정 글, 48px, 999px). 점검 중에는 투명 바탕 1px 캡슐
  assert.match(css, /--ck-cta-bg:#F3F1EC;--ck-cta-fg:#000000/);
  assert.match(css, /\.ck-cta\{[^}]*min-width:240px;height:48px;[^}]*border-radius:999px;[^}]*font:600 15px\/1 var\(--orb-sans\)/);
  assert.match(css, /\.ck-cta\.busy\{background:transparent;/);
  // 1px 헤어라인 줄과 2px 왼쪽 광선, 1px 계기와 1px × 9px 눈금
  assert.match(css, /\.ck-row\{[^}]*border-top:1px solid var\(--ck-hair\)/);
  assert.match(css, /\.ck-row::before\{content:"";position:absolute;left:0;top:16px;bottom:16px;width:2px;/);
  // 다섯 줄이 1280×720에서도 시원하게 들어가게 줄 위아래를 16px로 줄였다(2026-12-07)
  assert.match(css, /\.room-oneclick \.ck-row\{[^}]*padding:16px 4px 16px 16px;/);
  // 하위 탭 줄이 선 동안 두 콕핏과 내 PC 진단 곁방은 그 줄 아래에서 시작한다(설계 0절 P1-3)
  assert.ok(css.includes('#portal-entry .orb-stage[data-subnav] .room-oneclick:not([hidden]){padding-top:calc(clamp(12px,3.4vh,38px) + 96px)}'));
  assert.ok(css.includes('#portal-entry .orb-stage[data-seg][data-subnav] .room-oneclick:not([hidden]){padding-top:calc(clamp(12px,3.4vh,38px) + 136px)}'));
  assert.ok(css.includes('#portal-entry .orb-stage[data-subnav] .room.room-aside[data-room="pc"]{top:calc(clamp(12px,3.4vh,38px) + 88px);'));
  assert.ok(css.includes('#portal-entry .orb-stage[data-seg][data-subnav] .room.room-aside[data-room="pc"]{top:calc(clamp(12px,3.4vh,38px) + 130px);'));
  assert.match(css, /\.oc-line-gauge\{position:relative;display:block;[^}]*height:1px;/);
  assert.match(css, /\.oc-line-gauge \.tick\{position:absolute;top:-4px;width:1px;height:9px;/);
  // 색 역할: 조치 필요는 정본 주황 글자만, 끝난 확인은 세이지 4px 점만
  assert.match(css, /--ck-fix:#FF9F43;--ck-good:#8AD8A8/);
  assert.match(css, /\.ck-row\[data-tone="warn"\] \.ck-word\{color:var\(--ck-fix\)\}/);
  assert.match(css, /\.ck-row\[data-tone="ok"\] \.ck-word::before\{content:"";width:4px;height:4px;border-radius:50%;background:var\(--ck-good\)\}/);
  // 라이트를 고른 사람에게만 로비 라이트 토큰으로 바뀐다
  assert.match(css, /#portal-entry \.orb-stage\[data-lobby="oneclick"\] \.room-oneclick\{--ck-ink:#111113/);
  // 웹 싸구려 느낌의 원인은 넣지 않는다: 골드 버튼, 둥근 회색 카드 상자, 번지는 글로우
  const plain = css.replace(/\/\*[\s\S]*?\*\//g, '');
  assert.ok(!/#E6C78A/i.test(plain), '노란 · 골드 버튼 없음');
  const ckRules = plain.split('}').filter(b => /\.ck|\.room-oneclick/.test(b.split('{')[0]));
  for (const r of ckRules) {
    assert.ok(!/border-radius:(1[2-9]|2\d)px/.test(r), '둥근 카드 상자 없음: ' + r.trim().slice(0, 80));
    assert.ok(!/background:rgba\(255,255,255,\.0\d\)/.test(r), '회색 상자 바탕 없음: ' + r.trim().slice(0, 80));
    assert.ok(!/filter:blur|drop-shadow\(0 0/.test(r), '번지는 글로우 없음: ' + r.trim().slice(0, 80));
  }
  // 움직임 줄이기: 시스템 설정과 앱 설정 둘 다에서 모든 움직임을 멈춘다
  assert.match(css, /@media \(prefers-reduced-motion:reduce\)\{\s*#portal-entry \.room-oneclick \.ck,#portal-entry \.room-oneclick \.ck-orb/);
  assert.ok(css.includes('html[data-motion="reduced"] #portal-entry .room-oneclick .ck,html[data-motion="reduced"] #portal-entry .room-oneclick .ck-orb'));
  assert.match(css, /\.cmdk-panel\{width:100%;max-width:560px/);
  assert.ok(!/#FED027/i.test(css), '원색 노랑은 쓰지 않는다');
});

test('the hub sheet keeps the contrast on both themes: body 7:1, secondary 4.5:1', () => {
  const lum = ([r, g, b]) => { const f = c => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const over = ([r, g, b, a], [R, G, B]) => [r * a + R * (1 - a), g * a + G * (1 - a), b * a + B * (1 - a)];
  // 라이트: 카드 #FFFFFF, 본문 #111113, 보조 --lobby-label2 rgba(50,50,58,.86), 셋째 --lobby-label3 rgba(82,82,92,.86)
  const white = [255, 255, 255], dark = [20, 20, 23];
  assert.ok(ratio([17, 17, 19], white) >= 7);
  assert.ok(ratio(over([50, 50, 58, 0.86], white), white) >= 4.5);
  assert.ok(ratio(over([82, 82, 92, 0.86], white), white) >= 4.5);
  // 다크: 카드 #141417(순흑 바탕 위 불투명 새틴 카드), 본문 #F3F1EC, 보조 rgba(180,180,188,.90), 셋째 rgba(154,154,164,.88)
  assert.ok(ratio([243, 241, 236], dark) >= 7);
  assert.ok(ratio(over([180, 180, 188, 0.9], dark), dark) >= 4.5);
  assert.ok(ratio(over([154, 154, 164, 0.88], dark), dark) >= 4.5);
  // 검정 방 위의 사무실 하위 탭 rgba(243,241,236,.56), 콕핏의 보조 글 rgba(243,241,236,.52)
  assert.ok(ratio(over([243, 241, 236, 0.56], [0, 0, 0]), [0, 0, 0]) >= 4.5);
  assert.ok(ratio(over([243, 241, 236, 0.52], [0, 0, 0]), [0, 0, 0]) >= 4.5);
  const lobby = fs.readFileSync(new URL('../renderer/solio-lobby.css', import.meta.url), 'utf8');
  for (const token of ['--lobby-label2:rgba(50,50,58,.86)', '--lobby-label3:rgba(82,82,92,.86)', '--lobby-label2:rgba(180,180,188,.90)', '--lobby-label3:rgba(154,154,164,.88)', '--lobby-card:#FFFFFF', '--lobby-card:#141417']) assert.ok(lobby.includes(token), token);
});

/* 아주 작은 가짜 DOM: 팔레트 보기가 쓰는 만큼만 둔다. contains는 진짜 DOM처럼 Node가 아닌 값에 TypeError를 낸다 */
function fakeDom() {
  const listen = target => {
    const map = new Map();
    target.addEventListener = (type, fn) => { if (!map.has(type)) map.set(type, new Set()); map.get(type).add(fn); };
    target.removeEventListener = (type, fn) => map.get(type)?.delete(fn);
    target._fire = (type, event) => { for (const fn of [...(map.get(type) || [])]) { if (event._stopped) break; fn(event); } };
    return target;
  };
  const doc = listen({ nodeType: 9, activeElement: null });
  const el = tag => {
    const n = listen({
      nodeType: 1, tagName: String(tag).toUpperCase(), parentNode: null, children: [], dataset: {}, attrs: {}, hidden: false, className: '', id: '', value: '', textContent: '',
      set innerHTML(v) { this._html = v; }, get innerHTML() { return this._html || ''; },
      append(...xs) { for (const x of xs) { x.parentNode = this; this.children.push(x); } },
      replaceChildren(...xs) { this.children = []; this.append(...xs); },
      setAttribute(k, v) { this.attrs[k] = String(v); }, removeAttribute(k) { delete this.attrs[k]; }, getAttribute(k) { return this.attrs[k] ?? null; },
      contains(o) {
        if (!o || typeof o.nodeType !== 'number') throw new TypeError("Failed to execute 'contains' on 'Node': parameter 1 is not of type 'Node'.");
        for (let p = o; p; p = p.parentNode) if (p === this) return true;
        return false;
      },
      closest(sel) { const k = sel.match(/^\[data-([a-z-]+)\]$/)?.[1]?.replace(/-([a-z])/g, (_, c) => c.toUpperCase()); for (let p = this; p && p.nodeType === 1; p = p.parentNode) if (k && k in p.dataset) return p; return null; },
      focus() { doc.activeElement = this; }, select() {}, scrollIntoView() {},
    });
    return n;
  };
  doc.createElement = el;
  doc.createTextNode = t => ({ nodeType: 3, textContent: t, parentNode: null });
  doc.body = el('body');
  const page = el('main');
  doc.body.append(page);
  // 대상에서 문서까지 거품으로 올린다
  const dispatch = (target, type, init = {}) => {
    const event = { type, target, defaultPrevented: false, _stopped: false, isComposing: false, ...init, preventDefault() { this.defaultPrevented = true; }, stopPropagation() { this._stopped = true; } };
    const path = [];
    for (let p = target && typeof target.nodeType === 'number' ? target : null; p; p = p.parentNode) path.push(p);
    if (!path.includes(doc)) path.push(doc);
    for (const n of path) { if (event._stopped) break; n._fire?.(type, event); }
    return event;
  };
  return { doc, el, page, dispatch };
}

test('command palette view: Esc closes it from anywhere, and a non-Node target does not throw', async () => {
  const { createCommandPaletteView } = await import('../renderer/solio-oneclick-hub-view.mjs');
  const { doc, el, page, dispatch } = fakeDom();
  const host = el('div');
  doc.body.append(host);
  const outside = el('button');
  page.append(outside);
  outside.focus();
  const pk = createCommandPaletteView(host, { doc, model: () => ({ theme: 'light' }) });
  // 덮개 밖(문서, 다른 단추)에서 들어온 Esc도 닫는다
  assert.equal(pk.open(), true);
  assert.equal(pk.isOpen(), true);
  const e1 = dispatch(doc, 'keydown', { key: 'Escape' });
  assert.equal(pk.isOpen(), false);
  assert.equal(host.hidden, true);
  assert.equal(e1.defaultPrevented, true);
  pk.open();
  dispatch(outside, 'keydown', { key: 'Escape' });
  assert.equal(pk.isOpen(), false);
  // 한글 조합 중의 Esc는 팔레트를 닫지 않는다
  pk.open();
  dispatch(doc, 'keydown', { key: 'Escape', isComposing: true });
  assert.equal(pk.isOpen(), true);
  // 덮개 안에서의 Esc는 한 번만 닫고 문서까지 올라가지 않는다
  let reached = 0;
  const spy = () => { reached++; };
  doc.addEventListener('keydown', spy);
  dispatch(host.children[0], 'keydown', { key: 'Escape' });
  assert.equal(pk.isOpen(), false);
  assert.equal(reached, 0);
  doc.removeEventListener('keydown', spy);
  // 닫힌 동안의 Esc는 건드리지 않는다(뒤의 펼침 · 알림함이 받는다)
  const e2 = dispatch(doc, 'keydown', { key: 'Escape' });
  assert.equal(e2.defaultPrevented, false);
  // window로 보낸 합성 누름처럼 Node가 아닌 대상: 예외 없이 바깥 누름으로 보고 닫는다
  pk.open();
  const win = { addEventListener() {}, dispatchEvent() {} };
  assert.doesNotThrow(() => host._fire('mousedown', { type: 'mousedown', target: win, preventDefault() {}, stopPropagation() {} }));
  assert.equal(pk.isOpen(), false);
  pk.open();
  assert.doesNotThrow(() => host._fire('mousedown', { type: 'mousedown', target: null, preventDefault() {}, stopPropagation() {} }));
  assert.equal(pk.isOpen(), false);
  // 패널 안의 누름은 닫지 않는다
  pk.open();
  host._fire('mousedown', { type: 'mousedown', target: host.children[0], preventDefault() {}, stopPropagation() {} });
  assert.equal(pk.isOpen(), true);
  // dispose 뒤에는 문서 Esc를 듣지 않는다
  pk.dispose();
  dispatch(doc, 'keydown', { key: 'Escape' });
  assert.equal(pk.isOpen(), true);
});

test('orb face: Esc closes an open palette first, and contains() calls are guarded against non-Node targets', () => {
  const view = fs.readFileSync(new URL('../renderer/orb-face-view.mjs', import.meta.url), 'utf8');
  assert.match(view, /const isNode = n => !!n && typeof n\.nodeType === 'number';/);
  const esc = view.indexOf("if (event.key === 'Escape' && pkView.isOpen()) { event.preventDefault(); event.stopPropagation(); pkView.close(); return; }");
  assert.ok(esc > 0, '팔레트 Esc 가드');
  assert.ok(esc < view.indexOf("if ('community' in stageEl.dataset && cmRoom.isOpen())"), '커뮤니티 · 알림함 · 펼침보다 먼저');
  assert.match(view, /isNode\(t\) && app\.fan\.contains\(t\)/);
  assert.match(view, /isNode\(event\.target\) && stageEl\.contains\(event\.target\)/);
  const hub = fs.readFileSync(new URL('../renderer/solio-oneclick-hub-view.mjs', import.meta.url), 'utf8');
  assert.match(hub, /doc\.addEventListener\('keydown', onDocKey\)/);
  assert.match(hub, /doc\.removeEventListener\('keydown', onDocKey\)/);
});

test('light lobby uses the light color scheme and quiet webkit scrollbars only (no native gray bar or arrows), all scoped under #portal-entry', () => {
  const css = fs.readFileSync(new URL('../renderer/solio-lobby.css', import.meta.url), 'utf8');
  assert.ok(css.includes('#portal-entry .orb-stage[data-lobby]:not([data-lobby-theme="dark"]){color-scheme:light}'));
  assert.ok(css.includes('#portal-entry .orb-stage[data-lobby][data-lobby-theme="dark"]{color-scheme:dark}'));
  const body = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const rules = [...body.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(m => /scrollbar|color-scheme/.test(m[1] + m[2]));
  for (const t of ['.todo-wrap', '.room-oneclick', '.cmdk-list']) {
    // 표준 scrollbar-width가 있으면 Electron이 Windows 회색 막대와 삼각형 화살표를 그린다(실화면 검수 C014)
    assert.ok(!rules.some(m => m[1].split(',').some(x => x.trim().endsWith(t)) && /scrollbar-width:thin|scrollbar-color:rgba/.test(m[2])), t + ' 표준 thin 막대 선언 없음');
    assert.ok(rules.some(m => m[1].split(',').some(x => x.trim().endsWith(t)) && m[2].includes('scrollbar-width:auto;scrollbar-color:auto')), t + ' 물려받은 thin을 auto로 되돌린다');
    for (const [pseudo, decl] of [['::-webkit-scrollbar', 'width:5px;height:5px;background:transparent'], ['::-webkit-scrollbar-track', 'background:transparent'], ['::-webkit-scrollbar-thumb', 'background:rgba(var(--lobby-ink-rgb),.18);border-radius:999px'], ['::-webkit-scrollbar-thumb:hover', 'background:rgba(var(--lobby-ink-rgb),.36)'], ['::-webkit-scrollbar-button', 'display:none']]) {
      assert.ok(rules.some(m => m[1].split(',').some(x => x.trim().endsWith(t + pseudo)) && m[2].includes(decl)), t + pseudo);
    }
  }
  assert.ok(rules.length >= 7);
  for (const m of rules) for (const sel of m[1].split(',').map(s => s.trim()).filter(Boolean)) assert.match(sel, /^#portal-entry /, '#portal-entry 아래에: ' + sel);
});

test('command palette view: only a left click on a row runs it, a right click or a drag away does nothing, and the overlay closes on a left press only (GPT 검수 GB3)', async () => {
  const { createCommandPaletteView } = await import('../renderer/solio-oneclick-hub-view.mjs');
  const { doc, el, dispatch } = fakeDom();
  const host = el('div');
  doc.body.append(host);
  const runs = [];
  const pk = createCommandPaletteView(host, { doc, model: () => ({ theme: 'light' }), run: r => { runs.push(r.kind); return true; } });
  pk.open();
  const list = host.children[0].children.find(c => c.dataset.cmdkList !== undefined);
  const row = list.children[0];
  // 줄 위의 mousedown은 입력칸 초점만 지킨다(실행하지 않는다)
  const down = dispatch(row, 'mousedown', { button: 0 });
  assert.equal(down.defaultPrevented, true);
  assert.deepEqual(runs, [], 'mousedown alone does not run');
  assert.equal(pk.isOpen(), true);
  // 오른쪽 단추: 실행도 닫기도 하지 않는다
  dispatch(row, 'mousedown', { button: 2 });
  dispatch(row, 'click', { button: 2 });
  assert.deepEqual(runs, []);
  assert.equal(pk.isOpen(), true);
  dispatch(host, 'mousedown', { button: 2 });
  assert.equal(pk.isOpen(), true, 'a right press on the overlay does not close');
  // 왼쪽 click이 실행한다
  dispatch(row, 'click', { button: 0 });
  assert.deepEqual(runs, ['nav'], 'the first row (오늘) runs');
  assert.equal(pk.isOpen(), false);
  // 바깥 덮개의 왼쪽 누름은 닫는다
  pk.open();
  dispatch(host, 'mousedown', { button: 0 });
  assert.equal(pk.isOpen(), false);
  pk.dispose();
});

test('command palette view: the chosen row is kept by its id when late tools rebuild the list (GPT 검수 GB4)', async () => {
  const { createCommandPaletteView } = await import('../renderer/solio-oneclick-hub-view.mjs');
  const { doc, el, dispatch } = fakeDom();
  const host = el('div');
  doc.body.append(host);
  let hub = null;
  const ran = [];
  const pk = createCommandPaletteView(host, { doc, model: () => ({ theme: 'light', hub }), run: r => { ran.push(r); return true; } });
  pk.open();
  const input = host.children[0].children[0].children.find(c => c.dataset.cmdkInput !== undefined);
  const list = host.children[0].children.find(c => c.dataset.cmdkList !== undefined);
  const now = () => list.children.find(li => li.attrs['aria-selected'] === 'true');
  // 마지막 줄 「모두 보기」는 창을 닫지 않고 그 자리에서 편다. 고른 줄은 새로 나온 첫 줄이고, 앞의 줄은 그대로다
  dispatch(input, 'keydown', { key: 'ArrowUp' });
  assert.equal(now().children[0].textContent, '모두 보기');
  const before = list.children.length - 1;
  dispatch(input, 'keydown', { key: 'Enter' });
  assert.deepEqual([pk.isOpen(), ran.length, list.children.indexOf(now()), now().children[0].textContent], [true, 0, before, '내 가게 정보']);
  assert.ok(list.children.length > before + 5 && !list.children.some(li => li.children[0].textContent === '모두 보기'));
  // 맨 끝 줄을 고른 채 Solio Pick이 늦게 와 앞에 한 줄이 생겨도 고른 줄은 그대로다
  for (let i = 0; i <= before; i++) dispatch(input, 'keydown', { key: 'ArrowUp' });
  const last = now().children[0].textContent, at = list.children.indexOf(now());
  assert.equal(last, '화면 테마 바꾸기 (라이트/다크)');
  hub = { groups: [{ key: 'pick', items: [{ key: 'pick', name: 'Solio Pick', desc: '고르기를 돕습니다', status: '', run: { kind: 'pick' }, keywords: ['pick'] }] }] };
  pk.refresh();
  assert.deepEqual([now().children[0].textContent, list.children.indexOf(now())], [last, at + 1], '한 줄 아래로 밀렸다');
  assert.equal(input.attrs['aria-activedescendant'], now().id);
  dispatch(input, 'keydown', { key: 'Enter' });
  assert.deepEqual(ran, [{ kind: 'theme-toggle' }]);
  // 다시 열면 짧은 목록이다. 구역 이름은 그 구역의 첫 줄에만 선다
  pk.open();
  assert.equal(list.children.length, before + 1);
  assert.deepEqual(list.children.slice(0, 4).map(li => li.children[2].textContent), ['자리', '', '', '자주 여는 것']);
  pk.dispose();
});

test('command palette view: after a command that stays on this screen (theme) focus goes back where it was, and open and close are announced (GPT 검수 GB8 · GA3)', async () => {
  const { createCommandPaletteView } = await import('../renderer/solio-oneclick-hub-view.mjs');
  const { doc, el, page, dispatch } = fakeDom();
  const host = el('div');
  doc.body.append(host);
  const btn = el('button');
  page.append(btn);
  btn.focus();
  const toggles = [];
  const pk = createCommandPaletteView(host, { doc, model: () => ({ theme: 'light' }), run: () => true, onToggle: open => toggles.push(open) });
  pk.open();
  assert.deepEqual(toggles, [true]);
  const input = host.children[0].children[0].children.find(c => c.dataset.cmdkInput !== undefined);
  assert.equal(doc.activeElement, input);
  // 첫 줄은 화면 테마 바꾸기다(도구 없음 · 이동 둘 다음). 「테마」로 거른다
  input.value = '테마';
  dispatch(input, 'input');
  dispatch(input, 'keydown', { key: 'Enter' });
  assert.equal(pk.isOpen(), false);
  assert.equal(doc.activeElement, btn, 'focus is back on the button that opened it');
  assert.deepEqual(toggles, [true, false]);
  // 실행 뒤 초점이 사라졌으면(문서 몸통) 연 자리로 돌린다
  pk.open();
  const pk2run = () => { doc.activeElement = doc.body; return true; };
  pk.dispose();
  const pk2 = createCommandPaletteView(host, { doc, model: () => ({ theme: 'light' }), run: pk2run });
  btn.focus();
  pk2.open();
  dispatch(host.children[0].children[0].children.find(c => c.dataset.cmdkInput !== undefined), 'keydown', { key: 'Enter' });
  assert.equal(doc.activeElement, btn);
  pk2.dispose();
});

test('the palette and cockpit sheets: a clear selected row, an always visible open cue, and the cockpit fades its top when scrolled (GPT 검수 GB9 · GB7 · 카본 맹검 V2)', () => {
  const css = fs.readFileSync(new URL('../renderer/solio-oneclick-hub.css', import.meta.url), 'utf8');
  assert.ok(css.includes('#portal-entry .cmdk-item[aria-selected="true"]{background:rgba(var(--lobby-ink-rgb),.11);box-shadow:inset 2px 0 0 var(--lobby-ink)}'));
  // 콕핏 줄의 「›」는 늘 보이고(.58, 실화면 검수 K56), 가리키거나 초점이 오면 짙어지며 살짝 밀린다
  // 「눌러서 자세히 보기」 꺾쇠는 머리글과 같은 --ck-head(라이트 .64, GPT 2차 검수 GB9)
  assert.match(css, /#portal-entry \.room-oneclick \.ck-chev\{[^}]*color:var\(--ck-head\)/);
  // 「함께 점검하는 영역」 머리글은 --ck-head(라이트 .64, GPT 2차 검수 GB9)
  assert.match(css, /#portal-entry \.room-oneclick \.ck-areas-h\{[^}]*color:var\(--ck-head\)/);
  assert.ok(css.includes('#portal-entry .room-oneclick .ck-row[data-tone="warn"] .ck-word::before{content:"";width:4px;height:4px;border-radius:50%;background:var(--ck-fix)}'), '주의 줄도 상태 점을 단다');
  assert.match(css, /#portal-entry \.orb-stage \.room-oneclick:not\(\[hidden\]\)\{(?![^}]*scrollbar-width:thin)[^}]*scrollbar-width:auto;scrollbar-color:auto[^}]*\}/, '콕핏은 .room의 thin을 auto로 되돌린다(Windows 회색 막대)');
  assert.ok(css.includes('#portal-entry .room-oneclick .ck-row:not([aria-disabled="true"]):hover .ck-chev,#portal-entry .room-oneclick .ck-row:focus-visible .ck-chev{color:var(--ck-ink);transform:translateX(3px)}'));
  assert.ok(!css.includes('.oc-kbd'));
  assert.ok(css.includes('#portal-entry .orb-stage .room-oneclick.scrolled{-webkit-mask-image:linear-gradient(transparent 76px,#000 116px);mask-image:linear-gradient(transparent 76px,#000 116px)}'));
  const view = fs.readFileSync(new URL('../renderer/solio-oneclick-hub-view.mjs', import.meta.url), 'utf8');
  assert.ok(!view.includes("'oc-kbd'"), '찾기 칸 안의 Ctrl K는 없다');
  assert.ok(view.includes("if (it.status) b.append(mk(doc, 'span', 'oc-st' + (it.needsDept ? ' warn' : ''), it.status));"), '빈 상태 줄은 그리지 않는다');
  assert.ok(view.includes("it.deptName ? `${it.deptName}에서 엽니다` : ''"), '읽는 이름에는 부서가 들어간다');
  const face = fs.readFileSync(new URL('../renderer/orb-face-view.mjs', import.meta.url), 'utf8');
  assert.ok(face.includes("if (r === ocEl) { const down = r.scrollTop > 4; if (r.classList.contains('scrolled') !== down) r.classList.toggle('scrolled', down); }"));
});

test('the hub calls the pc tool 「PC 보안 진단」, still found by 시작앱 (GPT 검수 GC7)', () => {
  const pc = ONECLICK_TOOLS.find(t => t.key === 'pc');
  assert.equal(pc.name, 'PC 보안 진단');
  const hub = buildOneclickHub(FULL);
  for (const q of ['시작앱', '시작프로그램', '내PC진단', '보안']) assert.ok(keys(filterOneclickHub(hub, q)).includes('pc'), q);
});

test('narrow header: below 820px the jelly tabs drop to a second row, and at 390×844 they clear every right-hand button (GPT 검수 GB2)', () => {
  const css = fs.readFileSync(new URL('../renderer/solio-oneclick-hub.css', import.meta.url), 'utf8');
  const block = css.slice(css.indexOf('@media (max-width:820px){'), css.indexOf('/* ── 원클릭 콕핏 ──'));
  assert.ok(block.includes('#portal-entry .orb-stage .here .seg{position:absolute;left:9px;top:46px;margin-left:0}'));
  assert.ok(block.includes('#portal-entry .orb-stage[data-lobby="todo"][data-seg]{--tc-top:calc(clamp(12px,3.4vh,38px) + 100px)}'));
  assert.ok(block.includes('#portal-entry .orb-stage[data-seg] .room-oneclick:not([hidden]){padding-top:calc(clamp(12px,3.4vh,38px) + 100px)}'));
  assert.ok(block.includes('#portal-entry .orb-stage[data-seg] .office-subnav{top:calc(clamp(12px,3.4vh,38px) + 90px)}'));
  // 390×844의 계산: 머리 위끝 = clamp(12, 3.4vh, 38)
  const W = 390, H = 844, vh = H / 100, clamp = (a, v, b) => Math.min(b, Math.max(a, v));
  const head = clamp(12, 3.4 * vh, 38);
  const segTop = head + 46, segBottom = segTop + 38; // 젤리 홈: 안쪽 4px + 30px 칸 + 4px
  // 519px 아래의 오른쪽 단추(solio-lobby.css · solio-oneclick-hub.css · solio-community.css · solio-inbox.css)
  const settings = { top: Math.max(head + 7, 36), h: 30 }, community = { top: Math.max(head + 7, 36), h: 30 }, inbox = { top: Math.max(head + 7, 36), h: 30 };
  for (const [name, b] of Object.entries({ settings, community, inbox })) assert.ok(segTop >= b.top + b.h + 1, `${name} ends at ${b.top + b.h}, tabs start at ${segTop}`);
  // 찾기 단추는 519px 아래에서 서지 않는다(그래서 젤리 탭과 겹칠 수 없다). 숨김을 거두면 이 시험이 잡는다(GPT 2차 검수 GC4)
  assert.ok(css.includes('@media (max-width:519px){#portal-entry .palette-btn{display:none}}'), '좁은 창의 찾기 단추는 숨는다');
  const palAbs = css.match(/#portal-entry \.palette-btn\{appearance:none;position:absolute;[^}]*top:calc\(clamp\(12px,3\.4vh,38px\) \+ 5px\)/);
  assert.ok(palAbs, '넓은 창의 찾기 단추는 머리 첫 줄(설정 · 알림과 같은 높이)에 선다');
  assert.ok(css.includes('#portal-entry .settings-btn{top:max(calc(clamp(12px,3.4vh,38px) + 7px),36px);right:16px;height:30px;padding:0 8px}'), '좁은 창의 설정은 톱니만 남는다');
  assert.ok(W <= 519);
  // 본문은 둘째 줄 아래에서 시작한다
  assert.ok(head + 96 > segBottom && head + 100 > segBottom && head + 90 > segBottom);
  const cm = fs.readFileSync(new URL('../renderer/solio-community.css', import.meta.url), 'utf8');
  assert.ok(cm.includes('@media (max-width:519px){#portal-entry .community-btn{top:max(calc(clamp(12px,3.4vh,38px) + 7px),36px);right:calc(16px + var(--set-w,0px) + var(--ib-w,0px));height:30px}}'));
  const ib = fs.readFileSync(new URL('../renderer/solio-inbox.css', import.meta.url), 'utf8');
  assert.ok(ib.includes('@media (max-width:519px){#portal-entry .inbox-btn{top:max(calc(clamp(12px,3.4vh,38px) + 7px),36px);right:calc(16px + var(--set-w,0px));height:30px}}'));
  // 머리의 테마 전환 아이콘은 세우지 않는다(설정의 화면 테마와 Ctrl+K에서 바꾼다)
  assert.ok(css.includes('#portal-entry .theme-btn{display:none}'));
  const view = fs.readFileSync(new URL('../renderer/orb-face-view.mjs', import.meta.url), 'utf8');
  assert.ok(view.includes("if (g) { if (stageEl.dataset.seg !== '1') stageEl.dataset.seg = '1'; } else if ('seg' in stageEl.dataset) delete stageEl.dataset.seg;"));
});

test('narrow head rows push room-top cards down, but never the lobby today card (Fable 검수 F2)', () => {
  const hub = fs.readFileSync(new URL('../renderer/solio-oneclick-hub.css', import.meta.url), 'utf8');
  const lobby = fs.readFileSync(new URL('../renderer/solio-lobby.css', import.meta.url), 'utf8');
  const plain = hub.replace(/\/\*[\s\S]*?\*\//g, '');
  const tops = plain.match(/\.room-top[^,{]*/g) || [];
  assert.ok(tops.length >= 5, 'data-subnav, 820px, 640px rules are all here');
  for (const sel of tops) assert.equal(sel, '.room-top:not(.room-office):not(.room-todo)', 'every room-top push skips the lobby today card: ' + sel);
  // 로비의 옛 일감 카드는 한 목록 판 2에서 걷었다. 위의 :not(.room-todo)는 선택자 세기를 지키려고 그대로 둔다
  assert.ok(!lobby.includes('.room-todo{'), 'the old lobby card rules are gone');
});

/* 소스에서 한글이 든 문자열(작은따옴표 · 큰따옴표 · 템플릿)을 뽑는다(GPT 3차 검수 GD6) */
function cockpitLiterals(src) {
  // 주석은 화면 글이 아니다. 주석 속 따옴표가 짝을 흩뜨리지 않게 먼저 걷어 낸다
  src = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[\s;,{}()])\/\/.*$/gm, '$1');
  return [/'([^'\n]*[가-힣][^'\n]*)'/g, /"([^"\n]*[가-힣][^"\n]*)"/g, /`([^`]*[가-힣][^`]*)`/g].flatMap(re => [...src.matchAll(re)].map(m => m[1]));
}
test('GD6: the literal scan catches banned marks in single quotes, double quotes and template strings alike', () => {
  for (const src of ["const a = '솔리오 · 도구';", 'const a = "솔리오 · 도구";', 'const a = `솔리오 · ${x} 도구`;', "const a = '솔리오 — 도구';", 'const a = `Claude Code 솔리오`;']) {
    assert.ok(cockpitLiterals(src).some(s => BANNED.test(s)), src);
  }
  assert.deepEqual(cockpitLiterals("const a = '솔리오 도구';").filter(s => BANNED.test(s)), []);
});

/* ── 원클릭 콕핏 장면(buildOneclickCockpit, 2026-12-06 유호님 최종) ── */
test('cockpit model: five areas in a fixed order, honest 점검 전 without data, and one ivory call to action', async () => {
  const { buildOneclickCockpit, COCKPIT_TITLE, SWEEP_STEPS } = await import('../renderer/solio-oneclick-hub.mjs');
  assert.deepEqual(SWEEP_STEPS, ['pc', 'backup', 'ai', 'runtime', 'update']);
  const c = buildOneclickCockpit({ now: Date.UTC(2026, 11, 6, 3) });
  assert.deepEqual(c.rows.map(r => [r.no, r.key, r.title]), [['01', 'pc', COCKPIT_TITLE.pc], ['02', 'backup', '업무 파일 자동 백업'], ['03', 'ai', 'AI 구독, 비용과 정산'], ['04', 'runtime', 'AI 도구와 협업 흐름'], ['05', 'update', '앱과 설정 최신 유지']]);
  assert.equal(COCKPIT_TITLE.pc, '내 PC 보안과 공간 정리');
  assert.deepEqual(c.rows.map(r => [r.tone, r.word]), [['idle', '점검 전'], ['off', '열리지 않음'], ['idle', '불러오는 중'], ['idle', '점검 전'], ['idle', '확인 전']], '읽지 못한 판을 양호로 세지 않는다. 첫 구독 조회 전은 불러오는 중이다(GPT 3차 검수 GB5)');
  assert.deepEqual([c.kind, c.steps, c.phase, c.percent, c.progress, c.stage, c.step], ['checkup', [...SWEEP_STEPS], 'idle', 0, 0, '점검 전', -1]);
  assert.equal(c.headline, 'PC 점검과 AI 구독, AI 도구를 한 번에 확인합니다', '백업이 열리지 않은 계정의 머리글은 백업을 말하지 않는다(GPT 3차 검수 GD1)');
  // 주 단추는 실제로 하는 일만 약속한다. 백업이 준비되지 않았으면 점검만, 새 판은 확인만 한다(GPT 검수 GB8 · GC1)
  assert.deepEqual(c.cta, { label: '한 번에 점검하기', busy: false, disabled: false });
  assert.equal(c.lead, 'PC 점검, 구독과 AI 도구, 새 판 확인을 한 번에 합니다.', '백업이 열리지 않았으면 백업을 약속하지 않는다(GPT 2차 검수 GC1)');
  assert.deepEqual(c.links.map(l => [l.key, l.label, l.kbd || '']), [['palette', '모든 도구 찾기', 'Ctrl K']]);
  assert.equal(c.rows[4].open.focus, 'update', '05 줄은 설정의 업데이트 줄로 간다');
  assert.equal(c.rows[0].open, null, '진단 다리가 없으면 01 줄은 열 곳이 없다');
});

test('cockpit model: real numbers from the PC audit, the C drive, the backup engine, subscriptions and the app updater', async () => {
  const { buildOneclickCockpit } = await import('../renderer/solio-oneclick-hub.mjs');
  const now = Date.UTC(2026, 11, 6, 3), GB = 1024 ** 3;
  const c = buildOneclickCockpit({
    now, pcOn: true, backupOn: true, subsOn: true, exportable: true,
    pcAudit: { ok: true, security: { checks: [{ status: 'risk' }, { status: 'ok' }] }, startup: { items: [{ status: 'warn' }, { status: 'ok', impact: 'high', enabled: true, signature: 'valid' }] } },
    backup: { visible: true, note: '지키는 중' },
    backupRaw: { view: 'status', status: { state: 'safe', writer: true, folders: 4, spaceFree: 'on', lastBackupAt: new Date(now - 2 * 3600e3).toISOString() },
      space: { createdAt: new Date(now - 3600e3).toISOString(), drives: [{ letter: 'D', size: 1000 * GB, free: 900 * GB }, { letter: 'C', size: 400 * GB, free: 100 * GB }], groups: [{ grade: 'auto', group: 'temp', bytes: 12 * GB }, { grade: 'ask', group: 'temp', bytes: 30 * GB }] },
      engine: { version: '1.4.0' }, feed: { version: '1.5.0' } },
    subs: { rows: [{ id: 'a', service: 'claude', source: 'auto', kind: 'weekly', live: { readAt: now - 60000, weekly: { usedPercent: 40, resetsAt: now + 86400e3 } } },
      { id: 'b', service: 'claude', source: 'auto', kind: 'weekly', live: { readAt: now - 60000, weekly: { usedPercent: 80, resetsAt: now + 86400e3 } } },
      { id: 'c', service: 'gemini', source: 'auto', kind: 'weekly', live: { readAt: now - 60000, weekly: { usedPercent: 10, resetsAt: now + 86400e3 } } }], check: { at: now - 5 * 60000 } },
    update: { state: 'current', currentVersion: '0.6.2' },
  });
  const [pc, bak, ai, rt, up] = c.rows;
  assert.deepEqual([rt.tone, rt.word], ['idle', '점검 전'], 'AI 도구를 아직 확인하지 않았으면 04는 양호가 아니다');
  assert.deepEqual([pc.tone, pc.word, pc.value, pc.unit], ['warn', '확인 필요', '100', 'GB 여유'], 'C 드라이브를 먼저 본다');
  assert.equal(pc.gauge.label, 'C 드라이브 전체 400GB', '여유 숫자는 큰 숫자 한 번만 말한다');
  assert.equal(pc.line, '보안 항목 1건 확인 필요, 주의할 시작 앱 1개, 12.0GB 비울 수 있음');
  assert.deepEqual([pc.gauge.kind, pc.gauge.pct, pc.gauge.mark], ['line', 25, null], '1px 계기: 여유 25%. 드라이브가 둘이라 PC 전체 후보를 C 눈금에 더하지 않는다(GPT 2차 검수 GB5)');
  assert.deepEqual(pc.open, { kind: 'aside', key: 'pc' });
  assert.deepEqual([bak.tone, bak.word, bak.value, bak.unit], ['ok', '지키는 중', '4', '개 폴더']);
  assert.equal(bak.line, '폴더 4개를 지키는 중, 마지막 백업 2시간 전');
  assert.deepEqual([ai.tone, ai.word, ai.value, ai.unit], ['ok', '양호', '60', '% Claude 남음'], '서비스마다 가장 넉넉한 계정, 그 가운데 가장 적은 값과 그 서비스 이름');
  assert.deepEqual(ai.gauge.items.map(i => [i.name, i.pct]), [['Claude', 60], ['Gemini', 90]]);
  assert.equal(ai.line, 'Claude, Gemini 연결, 확인 5분 전');
  // 10% 이하는 한도 적음(주황)으로 말하고, 큰 숫자 옆에 그 서비스 이름을 붙인다(구독 모델 · 오른쪽 팀 카드와 같은 선, GPT 2차 검수 GB10)
  const gpt12 = buildOneclickCockpit({ now, subs: { rows: [{ id: 'g', service: 'gpt', source: 'auto', kind: 'weekly', live: { readAt: now - 60000, weekly: { usedPercent: 92, resetsAt: now + 86400e3 } } },
    { id: 'a', service: 'claude', source: 'auto', kind: 'weekly', live: { readAt: now - 60000, weekly: { usedPercent: 36, resetsAt: now + 86400e3 } } }] } }).rows[2];
  assert.deepEqual([gpt12.tone, gpt12.word, gpt12.value, gpt12.unit], ['warn', '한도 적음', '8', '% Codex 남음'], '오른쪽 팀 카드와 같은 이름(Codex)이다(GPT 검수 GC5)');
  assert.deepEqual([up.tone, up.word, up.value], ['warn', '업데이트 필요', '0.6.2'], '자동 백업 새 판도 업데이트로 센다');
  assert.equal(up.line, '새 업데이트가 있습니다 (자동 백업 1.5.0, 설정에서 업데이트)', 'PC 앱과 자동 백업을 한 업데이트로 말한다(2026-12-07)');
  assert.equal(c.warns, 2);
  assert.equal(c.headline, '확인이 필요한 영역이 2곳 있습니다', '다섯 영역 가운데 경고인 곳을 세고, 고친다고 약속하지 않는다(GPT 3차 검수 GD2)');
  assert.equal(c.cta.label, '한 번에 비우고 백업', '비우기를 켠 PC의 지키는 중인 백업이면 누를 때 비우고 백업한다(GPT 2차 검수 GB1)');
  assert.deepEqual(c.links.map(l => l.key), ['export', 'palette']);
  // 열 수 없는 PC 진단이면 백업 방을 연다
  assert.deepEqual(buildOneclickCockpit({ backupOn: true }).rows[0].open, { kind: 'room', key: 'backup' });
  // 바닥 글은 가운뎃점 · 줄표 · Claude Code가 없다
  for (const r of c.rows) for (const v of [r.title, r.line, r.word, r.unit, r.aria]) assert.ok(!BANNED.test(v), v);
});

test('cockpit model: the running phase lights one row, fills by finished steps, and done says 모두 최신 or 점검 완료', async () => {
  const { buildOneclickCockpit, sweepProgress } = await import('../renderer/solio-oneclick-hub.mjs');
  const now = Date.UTC(2026, 11, 6, 3);
  const run = buildOneclickCockpit({ now, sweep: { phase: 'running', step: 1, results: { pc: 'done' } } });
  assert.deepEqual([run.phase, run.step, run.stepKey, run.percent, run.stage], ['running', 1, 'backup', 20, '02 파일 백업']);
  assert.deepEqual(run.rows.map(r => r.tone), ['ok', 'run', 'idle', 'idle', 'idle']);
  assert.deepEqual([run.rows[0].word, run.rows[1].word], ['완료', '점검 중']);
  assert.equal(run.headline, '한 번에 점검하고 있습니다');
  assert.equal(run.foot, '업무 파일 백업을 확인하고 있습니다');
  assert.deepEqual(run.cta, { label: '점검하는 중', busy: true, disabled: true }, '숫자는 계기판 하나만 말한다');
  assert.equal(sweepProgress({ phase: 'running', results: { pc: 'done', backup: 'warn', ai: 'skip' } }), 0.6);
  // 04 도구 확인 단계
  const rtRun = buildOneclickCockpit({ now, sweep: { phase: 'running', step: 3, stepKey: 'runtime', results: { pc: 'done', backup: 'skip', ai: 'done' } } });
  assert.deepEqual([rtRun.stepKey, rtRun.percent, rtRun.stage, rtRun.foot], ['runtime', 60, '04 도구 확인', 'AI 도구의 설치와 로그인, 협업 흐름을 확인하고 있습니다']);
  assert.equal(sweepProgress(null), 0);
  // 백업이 열리지 않았고 구독도 연결 전이면 경고는 없어도 「모두 최신」이라 하지 않는다(GPT 검수 GC3)
  const done = buildOneclickCockpit({ now, update: { state: 'current', currentVersion: '1.0.0' }, sweep: { phase: 'done', results: { pc: 'done', backup: 'skip', ai: 'done', runtime: 'skip', update: 'done' }, lastRunAt: now - 3 * 60000 } });
  assert.deepEqual([done.percent, done.stage, done.headline, done.foot, done.cta.label], [100, '점검 완료', '확인을 마쳤습니다', '마지막 확인 3분 전', '다시 점검하기']);
  assert.deepEqual(done.rows.map(r => [r.tone, r.word]), [['ok', '완료'], ['off', '열리지 않음'], ['idle', '불러오는 중'], ['idle', '점검 전'], ['ok', '최신']], '불러오는 중인 구독과 확인하지 않은 AI 도구는 완료로 바꾸지 않는다');
  // 비울 공간이 남아 있어도 끝난 뒤 제목은 결과를 말한다
  const GB = 1024 ** 3;
  const fresh = { view: 'status', status: { state: 'safe', writer: true, spaceFree: 'on' }, space: { createdAt: new Date(now - 3600e3).toISOString(), drives: [{ letter: 'C', size: 400 * GB, free: 100 * GB }], groups: [{ grade: 'auto', group: 'build', bytes: 12 * GB }] } };
  const okSubs = { rows: [{ id: 'a', service: 'claude', source: 'auto', kind: 'weekly', live: { readAt: now - 60000, weekly: { usedPercent: 20, resetsAt: now + 86400e3 } } }], check: { at: now } };
  const doneRoom = buildOneclickCockpit({ now, backupOn: true, update: { state: 'current', currentVersion: '1.0.0' }, backupRaw: fresh, subs: okSubs, inspect: inspectOk(now),
    sweep: { phase: 'done', results: { pc: 'done', backup: 'done', ai: 'done', runtime: 'done', update: 'done' }, lastRunAt: now } });
  assert.deepEqual([doneRoom.stage, doneRoom.headline], ['모두 최신', '모든 영역을 최신으로 확인했습니다'], '다섯 영역이 모두 양호일 때만 모두 최신');
  assert.equal(buildOneclickCockpit({ now, backupOn: true, update: { state: 'current', currentVersion: '1.0.0' }, backupRaw: fresh, subs: okSubs,
    sweep: { phase: 'done', results: { pc: 'done', backup: 'done', ai: 'done', runtime: 'done', update: 'done' }, lastRunAt: now } }).stage, '점검 완료', 'AI 도구를 확인하지 못한 채면 모두 최신이라 하지 않는다');
  assert.equal(buildOneclickCockpit({ now, backupOn: true, update: { state: 'current', currentVersion: '1.0.0' }, backupRaw: fresh }).headline, '12.0GB 비우고 백업까지 한 번에');
  const warn = buildOneclickCockpit({ now, sweep: { phase: 'done', results: { pc: 'warn', backup: 'skip', ai: 'done', update: 'done' }, lastRunAt: now } });
  assert.deepEqual([warn.stage, warn.rows[0].tone, warn.rows[0].word], ['점검 완료', 'warn', '확인 필요'], '확인하지 못한 단계는 확인 필요로 남긴다');
  assert.equal(warn.headline, '확인이 필요한 영역이 1곳 남아 있습니다');
  assert.equal(warn.rows[1].tone, 'off', '열리지 않은 백업은 경고로 바꾸지 않는다');
});

test('cockpit view: the dial, the eyes and the counter follow the scene, the one button sends the sweep, rows open their rooms (mini DOM)', async () => {
  const { createMiniWindow } = await import('./fixtures/mini-dom.mjs');
  const { window, document } = createMiniWindow();
  const { createOneclickCockpitView, dialOffset, DIAL, EYE_LOOK } = await import('../renderer/solio-oneclick-cockpit-view.mjs');
  const { buildOneclickCockpit } = await import('../renderer/solio-oneclick-hub.mjs');
  const host = document.createElement('section');
  document.body.append(host);
  const sent = [];
  const v = createOneclickCockpitView(host, p => sent.push(p), document, { reduced: () => true });
  v.render(buildOneclickCockpit({ pcOn: true, subsOn: true, sweep: { phase: 'running', step: 2, results: { pc: 'done', backup: 'skip' } } }));
  const arc = host.querySelector('.ck-arc');
  assert.equal(arc.getAttribute('stroke-dashoffset'), dialOffset(0.4).toFixed(2), '움직임 줄이기면 원호가 바로 정착한다');
  assert.equal(host.querySelector('.ck-pct-n').textContent, '40');
  assert.equal(host.querySelector('[data-ck-stage]').textContent, '03 구독 확인');
  assert.equal(host.querySelector('[data-ck]').dataset.phase, 'running');
  assert.equal(host.querySelector('[data-ck-orb]').style.getPropertyValue('--ex'), String(EYE_LOOK.rows[2][0]), '눈이 지금 점검하는 03 줄을 본다');
  assert.ok(host.querySelector('[data-ck-open="ai"]').classList.contains('now'));
  assert.equal(host.querySelector('[data-ck-run]').getAttribute('aria-disabled'), 'true');
  host.querySelector('[data-ck-run]').click();
  assert.deepEqual(sent, [], '도는 동안 주 단추는 보내지 않는다');
  v.render(buildOneclickCockpit({ pcOn: true, subsOn: true }));
  host.querySelector('[data-ck-run]').click();
  host.querySelector('[data-ck-open="ai"]').click();
  host.querySelector('[data-ck-open="backup"]').click();
  host.querySelector('[data-ck-link="palette"]').click();
  assert.deepEqual(sent, [{ act: 'sweep', kind: 'checkup' }, { act: 'run', run: { kind: 'room', key: 'subs' } }, { act: 'run', run: { kind: 'palette' } }], '열리지 않은 백업 줄은 보내지 않는다');
  assert.equal(host.querySelector('[data-ck-open="backup"]').getAttribute('aria-disabled'), 'true');
  assert.ok(DIAL.track === 166 && DIAL.ref === 190);
  const src = fs.readFileSync(new URL('../renderer/solio-oneclick-cockpit-view.mjs', import.meta.url), 'utf8');
  // 작은따옴표, 큰따옴표, 템플릿 문자열 세 가지 모두를 본다(GPT 3차 검수 GD6)
  const literals = cockpitLiterals(src);
  assert.ok(literals.length > 5, '화면 글을 뽑았다');
  for (const s of literals) assert.ok(!BANNED.test(s), s);
  v.dispose();
  assert.deepEqual(window.__errors || [], []);
});

/* ── GPT 6.2 교차 검수(solio-oneclick-cockpit-20261206) 회귀 시험: 콕핏 모델의 정직함과 오른쪽 팀 카드와의 일치 ── */
const CK_NOW = Date.UTC(2026, 11, 6, 3), CK_GB = 1024 ** 3;
const ckWeekly = (id, service, left, extra = {}) => ({ id, service, source: 'auto', kind: 'weekly', email: `${id}@example.com`, live: { readAt: CK_NOW - 60000, weekly: { usedPercent: 100 - left, resetsAt: CK_NOW + 86400e3 } }, ...extra });
// 기본 판은 한 시간 전에 읽은 공간 보고서에 비울 후보가 없는 PC다. 보고서를 아직 못 읽은 PC는 누르면 본체가 최신 보고서로 비우므로 따로 시험한다(GPT 3차 검수 GB1)
const ckSafe = (over = {}) => ({ view: 'status', status: { state: 'safe', writer: true, folders: 2, spaceFree: 'on', lastBackupAt: new Date(CK_NOW - 86400e3).toISOString() },
  space: { createdAt: new Date(CK_NOW - 3600e3).toISOString(), groups: [] }, ...over });

test('GB1: unread security checks or startup sources are never 양호 or 시작 앱 정상', async () => {
  const { buildOneclickCockpit, cockpitAudit } = await import('../renderer/solio-oneclick-hub.mjs');
  const audit = { ok: true, security: { checks: [{ id: 'firewall', status: 'unknown', reason: 'permission' }, { id: 'defender', status: 'ok' }] },
    startup: { sources: [{ id: 'run', status: 'ok' }, { id: 'tasks', status: 'limited' }], items: [{ name: 'A', status: 'ok' }] } };
  assert.deepEqual([cockpitAudit(audit).secBlind, cockpitAudit(audit).stBlind, cockpitAudit(audit).blind], [1, 1, 2]);
  const pc = buildOneclickCockpit({ now: CK_NOW, pcOn: true, pcAudit: audit }).rows[0];
  assert.deepEqual([pc.tone, pc.word], ['warn', '일부 미확인']);
  assert.equal(pc.line, '일부 보안 항목 미확인, 시작 앱 일부 미확인');
  assert.ok(!/양호|정상/.test(pc.line + pc.word));
  // 확인할 항목이 함께 있으면 「확인 필요」가 먼저고, 미확인도 숨기지 않는다
  const both = buildOneclickCockpit({ now: CK_NOW, pcOn: true, pcAudit: { ...audit, security: { checks: [{ status: 'risk' }, { status: 'unknown' }] } } }).rows[0];
  assert.deepEqual([both.tone, both.word], ['warn', '확인 필요']);
  assert.match(both.line, /보안 항목 1건 확인 필요, 일부 보안 항목 미확인/);
  // 다 읽은 판은 그대로 양호
  const clean = buildOneclickCockpit({ now: CK_NOW, pcOn: true, pcAudit: { ok: true, security: { checks: [{ status: 'ok' }] }, startup: { sources: [{ status: 'ok' }], items: [] } } }).rows[0];
  assert.deepEqual([clean.tone, clean.word, clean.line], ['ok', '양호', '보안 항목 양호, 시작 앱 정상']);
});

test('GB2: an installed engine that has not started protecting says 시작 전, and 설치 필요 is only for a missing engine', async () => {
  const { buildOneclickCockpit } = await import('../renderer/solio-oneclick-hub.mjs');
  const row = raw => buildOneclickCockpit({ now: CK_NOW, backupOn: true, backup: { visible: true }, backupRaw: raw }).rows[1];
  assert.deepEqual([row({ ok: true, view: 'needs-setup', engine: { installed: true }, status: null }).word, row({ ok: true, view: 'needs-setup', engine: { installed: true } }).tone], ['시작 전', 'warn']);
  assert.equal(row({ ok: true, view: 'no-engine', engine: { installed: false } }).word, '설치 필요');
  assert.equal(row({ ok: true, view: 'install', engine: {} }).word, '설치 필요');
  assert.equal(row({ ok: true, engine: { installed: true }, view: 'status', status: {} }).word, '시작 전', '보호 상태가 비어 있으면 시작 전이다');
});

test('GB3 · GC3: a backup still waiting for the engine, an unopened backup or no subscription never ends on 모두 최신', async () => {
  const { buildOneclickCockpit } = await import('../renderer/solio-oneclick-hub.mjs');
  const subs = { rows: [ckWeekly('a', 'claude', 70)], check: { at: CK_NOW } };
  const update = { state: 'current', currentVersion: '0.6.2' };
  const pcAudit = { ok: true, security: { checks: [{ status: 'ok' }] }, startup: { items: [] } };
  const allDone = { phase: 'done', results: { pc: 'done', backup: 'done', ai: 'done', runtime: 'done', update: 'done' }, lastRunAt: CK_NOW };
  for (const [what, raw, backup] of [
    ['oneclick sent', ckSafe({ oneclick: { stage: 'sent' } }), { visible: true }],
    ['oneclick claimed', ckSafe({ oneclick: { stage: 'claimed' } }), { visible: true }],
    ['room busy', ckSafe(), { visible: true, busy: true }],
    ['room note', ckSafe(), { visible: true, note: '엔진 답을 기다리는 중' }],
  ]) {
    const c = buildOneclickCockpit({ now: CK_NOW, pcOn: true, pcAudit, backupOn: true, backup, backupRaw: raw, subs, update, sweep: allDone });
    assert.deepEqual([c.rows[1].tone, c.rows[1].word], ['run', '기다리는 중'], what);
    assert.deepEqual([c.stage, c.headline], ['점검 완료', '확인을 마쳤습니다'], what);
  }
  const off = buildOneclickCockpit({ now: CK_NOW, pcOn: true, pcAudit, backupOn: false, subs, update, sweep: allDone });
  assert.deepEqual([off.rows[1].word, off.stage, off.headline], ['열리지 않음', '점검 완료', '확인을 마쳤습니다']);
  const noSubs = buildOneclickCockpit({ now: CK_NOW, pcOn: true, pcAudit, backupOn: true, backupRaw: ckSafe(), subs: { rows: [] }, update, sweep: allDone });
  assert.deepEqual([noSubs.rows[2].tone, noSubs.rows[2].word, noSubs.stage], ['idle', '연결 전', '점검 완료'], '연결 전 구독은 완료로 바뀌지 않는다');
  const start = buildOneclickCockpit({ now: CK_NOW, pcOn: true, pcAudit, backupOn: true, backupRaw: ckSafe({ status: { state: 'starting', writer: true } }), subs, update, sweep: allDone });
  assert.deepEqual([start.rows[1].word, start.stage], ['첫 백업 전', '점검 완료']);
  const every = buildOneclickCockpit({ now: CK_NOW, pcOn: true, pcAudit, backupOn: true, backupRaw: ckSafe(), subs, update, inspect: inspectOk(CK_NOW), sweep: allDone });
  assert.deepEqual([every.stage, every.headline], ['모두 최신', '모든 영역을 최신으로 확인했습니다']);
});

test('GB4 · GC4 · GC5: the cockpit picks only usable accounts, keeps a low one in sight, and calls gpt Codex', async () => {
  const { buildOneclickCockpit, cockpitSubs } = await import('../renderer/solio-oneclick-hub.mjs');
  // GB4: 지금 로그인한 Gemini는 5%, 다른 기기에 로그인한 계정의 마지막 기록은 90%
  const gem = { rows: [ckWeekly('g1', 'gemini', 5), ckWeekly('g2', 'gemini', 90, { state: 'elsewhere' })], check: { at: CK_NOW } };
  const g = cockpitSubs(gem, CK_NOW)[0];
  assert.deepEqual([g.pct, g.low, g.lowPct], [5, true, 5]);
  const gr = buildOneclickCockpit({ now: CK_NOW, subs: gem }).rows[2];
  assert.deepEqual([gr.tone, gr.word, gr.value, gr.unit], ['warn', '한도 적음', '5', '% Gemini 남음']);
  // 쓸 수 없다고 한 계정(error)과 초기화가 지나 어림만 남은 값도 고르지 않는다
  const guess = { rows: [ckWeekly('c1', 'claude', 8), { ...ckWeekly('c2', 'claude', 90), live: { readAt: CK_NOW - 3 * 86400e3, weekly: { usedPercent: 10, resetsAt: CK_NOW - 86400e3 } } }], check: { at: CK_NOW } };
  assert.deepEqual([cockpitSubs(guess, CK_NOW)[0].pct, cockpitSubs(guess, CK_NOW)[0].low], [8, true]);
  // GC4 · GD3: Claude 60%와 5%. 막대와 대표 수치를 모두 5%로 맞추고, 계정 2개 중 최저라고 화면 글과 낭독 이름에 밝힌다(GPT 3차 검수 GB7 · GD3)
  const two = { rows: [ckWeekly('a', 'claude', 60), ckWeekly('b', 'claude', 5)], check: { at: CK_NOW } };
  const c = buildOneclickCockpit({ now: CK_NOW, subs: two }).rows[2];
  assert.deepEqual([c.tone, c.word, c.value, c.unit], ['warn', '한도 적음', '5', '% Claude 남음']);
  assert.deepEqual(c.gauge.items.map(i => [i.name, i.pct, i.low, i.multiLow, i.accounts]), [['Claude', 5, true, true, 2]]);
  assert.match(c.line, /Claude 계정 2개 중 최저 5%/);
  assert.match(c.aria, /Claude 5%, 계정 2개 중 최저, 가장 넉넉한 계정 60%/);
  assert.ok(!/60%/.test(c.line), '화면 글에 설명 없는 60%를 세우지 않는다');
  // GC5: gpt 구독은 Codex라 부른다
  const gpt = { rows: [ckWeekly('x', 'gpt', 5)], check: { at: CK_NOW } };
  const gptRow = buildOneclickCockpit({ now: CK_NOW, subs: gpt }).rows[2];
  assert.equal(gptRow.unit, '% Codex 남음');
  assert.ok(!/GPT/.test(gptRow.unit + gptRow.line + gptRow.aria));
});

test('GB5: a credit subscription with no credits left is 한도 적음, never 양호', async () => {
  const { buildOneclickCockpit } = await import('../renderer/solio-oneclick-hub.mjs');
  const tc = { rows: [{ id: 't', service: 'typecast', source: 'auto', kind: 'credit', live: { readAt: CK_NOW - 60000, credits: 0 } }], check: { at: CK_NOW } };
  const r = buildOneclickCockpit({ now: CK_NOW, subs: tc }).rows[2];
  assert.deepEqual([r.tone, r.word, r.value, r.unit], ['warn', '한도 적음', '0', 'Typecast 크레딧']);
  assert.deepEqual(r.gauge.items.map(i => [i.name, i.credit, i.credits, i.low]), [['Typecast', true, 0, true]]);
  const plenty = buildOneclickCockpit({ now: CK_NOW, subs: { ...tc, rows: [{ ...tc.rows[0], live: { readAt: CK_NOW - 60000, credits: 5000 } }] } }).rows[2];
  assert.deepEqual([plenty.tone, plenty.word], ['ok', '양호']);
  assert.match(plenty.aria, /Typecast 크레딧 5000 남음/);
});

test('GB6: an update check that failed says 확인 실패 and keeps the summary off 모두 최신', async () => {
  const { buildOneclickCockpit } = await import('../renderer/solio-oneclick-hub.mjs');
  const c = buildOneclickCockpit({ now: CK_NOW, update: { state: 'error', currentVersion: '0.6.2' }, sweep: { phase: 'done', results: { pc: 'done', backup: 'skip', ai: 'done', update: 'done' }, lastRunAt: CK_NOW } });
  assert.deepEqual([c.rows[4].tone, c.rows[4].word, c.rows[4].line], ['warn', '확인 실패', '업데이트 확인 실패']);
  assert.notEqual(c.stage, '모두 최신');
  assert.equal(c.headline, '확인이 필요한 영역이 1곳 남아 있습니다');
});

test('GB7 · GC2: only a fresh space report on a backup that can free space promises 비우고 백업까지', async () => {
  const { buildOneclickCockpit, cockpitReclaim } = await import('../renderer/solio-oneclick-hub.mjs');
  const space = (ageH, over = {}) => ({ createdAt: new Date(CK_NOW - ageH * 3600e3).toISOString(), drives: [{ letter: 'C', size: 400 * CK_GB, free: 100 * CK_GB }], groups: [{ grade: 'auto', group: 'build', bytes: 2 * CK_GB }], ...over });
  assert.equal(cockpitReclaim({ space: space(1) }, CK_NOW), 2 * CK_GB);
  // 묶음 이름이 없는 후보는 2판이 비우는 묶음인지 알 수 없어 0바이트로 센다(GPT 3차 검수 GD4)
  assert.equal(cockpitReclaim({ space: space(1, { groups: [{ grade: 'auto', bytes: 2 * CK_GB }] }) }, CK_NOW), 0, '묶음 이름이 없는 후보');
  assert.equal(cockpitReclaim({ space: space(1, { groups: [{ grade: 'auto', bytes: 2 * CK_GB }, { grade: 'auto', group: 'build', bytes: CK_GB }] }) }, CK_NOW), CK_GB, '허용 묶음만 더한다');
  assert.ok(!/비우고|비울 수 있음/.test(buildOneclickCockpit({ now: CK_NOW, backupOn: true, backupRaw: ckSafe({ space: space(1, { groups: [{ grade: 'auto', bytes: 2 * CK_GB }] }) }) }).headline));
  assert.equal(cockpitReclaim({ space: space(48) }, CK_NOW), 0, '이틀 지난 보고서');
  assert.equal(cockpitReclaim({ space: space(-1) }, CK_NOW), 0, '앞날의 보고서(5분 넘게)');
  assert.equal(cockpitReclaim({ space: space(1, { createdAt: undefined }) }, CK_NOW), 0, '만든 때를 모르는 보고서');
  const head = raw => buildOneclickCockpit({ now: CK_NOW, backupOn: true, backupRaw: raw });
  const stale = head(ckSafe({ space: space(48) }));
  assert.ok(!/비우고|비울 수 있음/.test(stale.headline + stale.rows[0].line), stale.headline + ' / ' + stale.rows[0].line);
  const noFree = head({ ...ckSafe({ space: space(1) }), status: { state: 'safe', writer: true } });
  assert.ok(!/비우고/.test(noFree.headline), '비우기를 열지 않은 엔진');
  const notReady = head(ckSafe({ space: space(1), status: { state: 'paused', writer: true, spaceFree: 'on' } }));
  assert.ok(!/비우고/.test(notReady.headline), '준비되지 않은 백업');
  assert.equal(head(ckSafe({ space: space(1) })).headline, '2.0GB 비우고 백업까지 한 번에');
});

test('GB8 · GC1: the main button promises only what it does', async () => {
  const { buildOneclickCockpit, COCKPIT_CTA, COCKPIT_LEADS } = await import('../renderer/solio-oneclick-hub.mjs');
  assert.deepEqual({ ...COCKPIT_CTA }, { free: '한 번에 비우고 백업', freeAgain: '다시 비우고 백업', backup: '한 번에 점검하고 백업', backupAgain: '다시 점검하고 백업', plain: '한 번에 점검하기', again: '다시 점검하기', busy: '점검하는 중' });
  assert.ok(!/업데이트/.test(Object.values(COCKPIT_CTA).join() + Object.values(COCKPIT_LEADS).join()));
  assert.equal(buildOneclickCockpit({ now: CK_NOW, backupOn: true, backupRaw: ckSafe() }).cta.label, '한 번에 점검하고 백업');
  assert.equal(buildOneclickCockpit({ now: CK_NOW, backupOn: true, backupRaw: ckSafe({ status: { state: 'paused', writer: true } }) }).cta.label, '한 번에 점검하기');
  assert.equal(buildOneclickCockpit({ now: CK_NOW, backupOn: false, backupRaw: ckSafe() }).cta.label, '한 번에 점검하기', '열리지 않은 백업은 약속하지 않는다');
  assert.equal(buildOneclickCockpit({ now: CK_NOW, update: { state: 'available', currentVersion: '0.6.2', latestVersion: '0.6.3' } }).cta.label, '한 번에 점검하기');
});

test('GB9: the faint cockpit words keep 4.5:1 on both themes', () => {
  const css = fs.readFileSync(new URL('../renderer/solio-oneclick-hub.css', import.meta.url), 'utf8');
  const L = c => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  const lum = ([r, g, b]) => 0.2126 * L(r) + 0.7152 * L(g) + 0.0722 * L(b);
  const ratio = (fg, a, bg) => { const m = fg.map((v, i) => v * a + bg[i] * (1 - a)); const x = lum(m), y = lum(bg); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const dark = Number(css.match(/--ck-faint:rgba\(243,241,236,(\.\d+)\)/)[1]);
  const light = Number(css.match(/--ck-faint:rgba\(17,17,19,(\.\d+)\)/)[1]);
  assert.ok(dark >= 0.62 && ratio([243, 241, 236], dark, [0, 0, 0]) >= 4.5, 'dark ' + dark);
  assert.ok(light >= 0.56 && ratio([17, 17, 19], light, [0xF4, 0xF5, 0xF7]) >= 4.5, 'light ' + light);
  // 「함께 점검하는 영역」 머리글과 「눌러서 자세히 보기」(--ck-head)도 두 테마에서 4.5:1을 넘는다(GPT 2차 검수 GB9)
  const headDark = Number(css.match(/--ck-head:rgba\(243,241,236,(\.\d+)\)/)[1]);
  const headLight = Number(css.match(/--ck-head:rgba\(17,17,19,(\.\d+)\)/)[1]);
  assert.ok(ratio([243, 241, 236], headDark, [0, 0, 0]) >= 4.5, 'head dark ' + headDark);
  assert.ok(ratio([17, 17, 19], headLight, [0xF4, 0xF5, 0xF7]) >= 4.5, 'head light ' + headLight + ' = ' + ratio([17, 17, 19], headLight, [0xF4, 0xF5, 0xF7]).toFixed(2));
  assert.ok(css.includes('.ck-areas-h{') && /\.ck-areas-h\{[^}]*color:var\(--ck-head\)/.test(css), '머리글이 --ck-head를 쓴다');
  assert.ok(!/\.ck-areas-h\{[^}]*\.58\)/.test(css), '옛 .58(라이트 4.44:1)이 남지 않는다');
});

test('GB10: row 03 speaks every connected service, since the bars are hidden from screen readers', async () => {
  const { buildOneclickCockpit } = await import('../renderer/solio-oneclick-hub.mjs');
  const subs = { rows: [ckWeekly('a', 'claude', 75), ckWeekly('b', 'gpt', 40), ckWeekly('c', 'gemini', 88), { id: 'd', service: 'typecast', source: 'auto', kind: 'credit', state: 'needs-login' }], check: { at: CK_NOW } };
  const r = buildOneclickCockpit({ now: CK_NOW, subs }).rows[2];
  for (const w of ['Claude 75%', 'Codex 40%', 'Gemini 88%']) assert.ok(r.aria.includes(w), r.aria);
  // 넷째 서비스 Typecast의 재로그인도 낭독기 이름에 들어 있다(GPT 2차 검수 GC5)
  assert.ok(r.aria.includes('Typecast 다시 로그인 필요'), r.aria);
  assert.deepEqual([r.tone, r.word], ['warn', '재로그인'], '넷째 서비스의 재로그인도 03 판정에 든다');
  const re = buildOneclickCockpit({ now: CK_NOW, subs: { rows: [ckWeekly('a', 'claude', 75), { id: 'g', service: 'gpt', source: 'auto', kind: 'weekly', state: 'needs-login' }], check: { at: CK_NOW } } }).rows[2];
  assert.ok(re.aria.includes('Claude 75%') && re.aria.includes('Codex 다시 로그인 필요'), re.aria);
  assert.ok(!BANNED.test(r.aria));
});

test('GA8: a new run after a finished one starts the dial at 0 instead of draining it backwards', async () => {
  const { createMiniWindow } = await import('./fixtures/mini-dom.mjs');
  const { window, document } = createMiniWindow();
  const { createOneclickCockpitView, dialOffset } = await import('../renderer/solio-oneclick-cockpit-view.mjs');
  const { buildOneclickCockpit } = await import('../renderer/solio-oneclick-hub.mjs');
  const frames = [];
  window.requestAnimationFrame = fn => { frames.push(fn); return frames.length; };
  window.cancelAnimationFrame = () => {};
  const host = document.createElement('section');
  document.body.append(host);
  const v = createOneclickCockpitView(host, () => {}, document, { reduced: () => false });
  const arc = host.querySelector('.ck-arc');
  const flush = t => { while (frames.length) frames.shift()(t); };
  v.render(buildOneclickCockpit({ now: CK_NOW, sweep: { phase: 'done', results: { pc: 'done', backup: 'done', ai: 'done', update: 'done' }, lastRunAt: CK_NOW } }));
  flush(1e9);
  assert.equal(host.querySelector('.ck-pct-n').textContent, '100');
  v.render(buildOneclickCockpit({ now: CK_NOW, sweep: { phase: 'running', step: 0, results: {} } }));
  assert.equal(host.querySelector('.ck-pct-n').textContent, '0', '새 회차는 0에서 시작한다');
  assert.equal(arc.getAttribute('stroke-dashoffset'), dialOffset(0).toFixed(2));
  v.render(buildOneclickCockpit({ now: CK_NOW, sweep: { phase: 'running', step: 1, results: { pc: 'done' } } }));
  const seen = [];
  const t0 = window.performance?.now?.() ?? Date.now();
  for (const k of [0.25, 0.5, 1]) { const fn = frames.shift(); if (!fn) break; fn(t0 + 900 * k); seen.push(Number(host.querySelector('.ck-pct-n').textContent)); }
  // 다음 프레임이 하나도 예약되지 않으면 빈 배열이 거짓으로 통과한다(GPT 2차 검수 GC6)
  assert.ok(seen.length > 0, '다시 점검의 첫 단계 뒤에 계기판 프레임이 예약된다');
  assert.ok(seen.every((p, i) => p >= 0 && p <= 20 && (i === 0 || p >= seen[i - 1])), '앞으로만 차오른다: ' + seen.join(','));
  // 0에서 멈춰도 위 두 검사는 통과한다. 끝에는 목표 20%(다섯 단계 가운데 하나)까지 차올라야 한다(GPT 3차 검수 GD5)
  assert.equal(seen.at(-1), 20, '첫 단계 뒤 목표 20%에 닿는다: ' + seen.join(','));
  v.dispose();
  assert.deepEqual(window.__errors || [], []);
});

/* ── GPT 6.2 2차 교차 검수(solio-oneclick-cockpit-20261206-r2) 회귀 시험: 콕핏 모델 ── */
const r2Space = (groups, drives = [{ letter: 'C', size: 200 * CK_GB, free: 40 * CK_GB }]) => ({ createdAt: new Date(CK_NOW - 3600e3).toISOString(), drives, groups });
const r2Audit = { ok: true, security: { checks: [{ status: 'ok' }] }, startup: { sources: [{ status: 'ok' }], items: [] } };

test('GB1: only a PC with space freeing on (spaceFree on) promises 비우고, and the button says what a press really does, also after a run', async () => {
  const { buildOneclickCockpit } = await import('../renderer/solio-oneclick-hub.mjs');
  const space = r2Space([{ grade: 'auto', group: 'temp', bytes: 6 * CK_GB }]);
  const build = (spaceFree, sweep) => buildOneclickCockpit({ now: CK_NOW, backupOn: true, backupRaw: ckSafe({ space, status: { state: 'safe', writer: true, spaceFree } }), sweep });
  // 세기만 하는 PC(off): 비운다고 약속하지 않고 후보만 알린다
  const off = build('off');
  assert.ok(!/비우고|비울 수 있음/.test(off.headline + off.rows[0].line + off.cta.label), off.headline + ' / ' + off.rows[0].line + ' / ' + off.cta.label);
  assert.match(off.rows[0].line, /정리 후보 6\.0GB 확인/);
  assert.equal(off.cta.label, '한 번에 점검하고 백업');
  assert.equal(off.rows[0].gauge.mark, null, '비우지 않는 PC는 비운 뒤 눈금을 그리지 않는다');
  // 켠 PC(on): 비우고 백업, 완료 뒤에도 다시 비우고 백업
  const on = build('on');
  assert.equal(on.headline, '6.0GB 비우고 백업까지 한 번에');
  assert.match(on.rows[0].line, /6\.0GB 비울 수 있음/);
  assert.equal(on.cta.label, '한 번에 비우고 백업');
  const again = build('on', { phase: 'done', results: { pc: 'done', backup: 'done', ai: 'done', update: 'done' }, lastRunAt: CK_NOW });
  assert.equal(again.cta.label, '다시 비우고 백업', '완료 뒤 다시 누르면 다시 비우므로 그렇게 말한다');
  // 준비된 백업이지만 비울 것이 없으면 점검하고 백업, 완료 뒤 다시 점검하고 백업
  const plainBak = (sweep) => buildOneclickCockpit({ now: CK_NOW, backupOn: true, backupRaw: ckSafe(), sweep });
  assert.equal(plainBak().cta.label, '한 번에 점검하고 백업');
  assert.equal(plainBak({ phase: 'done', results: {}, lastRunAt: CK_NOW }).cta.label, '다시 점검하고 백업');
  // 백업이 준비되지 않았으면 점검만
  const paused = sweep => buildOneclickCockpit({ now: CK_NOW, backupOn: true, backupRaw: ckSafe({ space, status: { state: 'paused', writer: true, spaceFree: 'on' } }), sweep });
  assert.equal(paused().cta.label, '한 번에 점검하기');
  assert.equal(paused({ phase: 'done', results: {}, lastRunAt: CK_NOW }).cta.label, '다시 점검하기');
  assert.ok(!/비울 수 있음/.test(paused().rows[0].line), '아직 백업을 부탁할 수 없으면 비울 수 있다고 하지 않는다');
});

test('GB5: only the groups the space freeing really empties count, and a PC-wide total is not added to one drive of many', async () => {
  const { buildOneclickCockpit, cockpitReclaim, FREE2_GROUPS } = await import('../renderer/solio-oneclick-hub.mjs');
  assert.deepEqual([...FREE2_GROUPS], ['temp', 'temp-profile', 'build']);
  const mixed = r2Space([{ grade: 'auto', group: 'cache', bytes: 6 * CK_GB }, { grade: 'auto', group: 'project-temp', bytes: 3 * CK_GB }, { grade: 'auto', group: 'build', bytes: 2 * CK_GB }, { grade: 'auto', group: 'temp-profile', bytes: CK_GB }, { grade: 'suggest', group: 'temp', bytes: 9 * CK_GB }]);
  assert.equal(cockpitReclaim({ space: mixed }, CK_NOW), 3 * CK_GB, 'build 2GB + temp-profile 1GB만 센다');
  // pnpm 캐시 6GB뿐이면 비우기를 약속하지 않는다
  const cacheOnly = buildOneclickCockpit({ now: CK_NOW, backupOn: true, backupRaw: ckSafe({ space: r2Space([{ grade: 'auto', group: 'cache', bytes: 6 * CK_GB }]) }) });
  assert.ok(!/비우고|비울/.test(cacheOnly.headline + cacheOnly.rows[0].line + cacheOnly.cta.label), cacheOnly.headline);
  // C 200GB 중 40GB 여유, D에도 드라이브가 있으면 PC 전체 후보 20GB를 C 눈금에 더하지 않는다
  const two = buildOneclickCockpit({ now: CK_NOW, backupOn: true, backupRaw: ckSafe({ space: r2Space([{ grade: 'auto', group: 'temp', bytes: 20 * CK_GB }], [{ letter: 'C', size: 200 * CK_GB, free: 40 * CK_GB }, { letter: 'D', size: 1000 * CK_GB, free: 100 * CK_GB }]) }) });
  assert.deepEqual([two.rows[0].gauge.pct, two.rows[0].gauge.mark], [20, null], 'C 20%, 30% 눈금은 그리지 않는다');
  // 드라이브가 하나이고 지금 비울 수 있으면 눈금을 그린다
  const one = buildOneclickCockpit({ now: CK_NOW, backupOn: true, backupRaw: ckSafe({ space: r2Space([{ grade: 'auto', group: 'temp', bytes: 20 * CK_GB }]) }) });
  assert.deepEqual([one.rows[0].gauge.pct, one.rows[0].gauge.mark], [20, 30]);
});

test('GB2: a backup request that just failed, was refused or expired shows 확인 필요 even while the old state says safe', async () => {
  const { buildOneclickCockpit } = await import('../renderer/solio-oneclick-hub.mjs');
  const row = oneclick => buildOneclickCockpit({ now: CK_NOW, backupOn: true, backup: { visible: true }, backupRaw: ckSafe({ oneclick }) }).rows[1];
  for (const oc of [{ stage: 'answered', result: 'failed' }, { stage: 'answered', result: 'rejected', reason: 'busy' }, { stage: 'expired', result: null }, { stage: 'gone', result: null },
    { stage: 'answered', result: 'done', free: { stage: 'answered', result: 'failed' } }, { stage: 'answered', result: 'done', free: { stage: 'answered', result: 'rejected', reason: 'invalid' } },
    { stage: 'answered', result: 'done', free: { stage: 'gone', result: null } }]) {
    const r = row(oc);
    assert.deepEqual([r.tone, r.word], ['warn', '확인 필요'], JSON.stringify(oc));
  }
  // 실패가 아닌 답(백업 됨, 비울 것이 없었음, 오래된 보고서)은 그대로 지키는 중이다
  for (const oc of [{ stage: 'answered', result: 'done' }, { stage: 'answered', result: 'done', free: { stage: 'answered', result: 'rejected', reason: 'not-available' } },
    { stage: 'answered', result: 'done', free: { stage: 'answered', result: 'rejected', reason: 'old-report' } }, { stage: 'answered', result: 'rested', reason: 'battery' }]) {
    const r = row(oc);
    assert.deepEqual([r.tone, r.word], ['ok', '지키는 중'], JSON.stringify(oc));
  }
  const all = buildOneclickCockpit({ now: CK_NOW, pcOn: true, pcAudit: r2Audit, backupOn: true, backupRaw: ckSafe({ oneclick: { stage: 'answered', result: 'failed' } }), subs: { rows: [ckWeekly('a', 'claude', 70)], check: { at: CK_NOW } },
    update: { state: 'current', currentVersion: '0.6.2' }, sweep: { phase: 'done', results: { pc: 'done', backup: 'warn', ai: 'done', update: 'done' }, lastRunAt: CK_NOW } });
  assert.notEqual(all.stage, '모두 최신');
});

test('GB3: the fourth and fifth services are judged too, and a troubled one moves into the three bars', async () => {
  const { buildOneclickCockpit, cockpitSubs } = await import('../renderer/solio-oneclick-hub.mjs');
  const subs = { rows: [ckWeekly('a', 'claude', 80), ckWeekly('b', 'gpt', 70), ckWeekly('c', 'gemini', 90),
    { id: 'h', service: 'higgsfield', source: 'auto', kind: 'credit', live: { readAt: CK_NOW - 60000, credits: 0 } }], check: { at: CK_NOW } };
  const list = cockpitSubs(subs, CK_NOW);
  assert.deepEqual(list.map(s => s.key), ['claude', 'gpt', 'gemini', 'higgsfield'], '네 서비스를 모두 낸다');
  const r = buildOneclickCockpit({ now: CK_NOW, subs }).rows[2];
  assert.deepEqual([r.tone, r.word], ['warn', '한도 적음'], '넷째 서비스의 잔액 0이 판정에 든다');
  assert.equal(r.gauge.items.length, 3, '막대는 셋만');
  assert.equal(r.gauge.items[0].key, 'higgsfield', '문제 있는 서비스가 막대 맨 앞에 선다');
  assert.match(r.aria, /Higgsfield 크레딧 0 남음, 부족/);
});

test('GB4: a service still 확인 전 (no fresh reading after a reset) keeps 03 at 확인 전, never 양호 or 모두 최신', async () => {
  const { buildOneclickCockpit } = await import('../renderer/solio-oneclick-hub.mjs');
  // Gemini는 한 시간 전에 한도가 초기화됐고 그 뒤로 새 사용량을 읽지 못해 어림만 남았다. 막대는 「확인 전」이다
  const stale = { ...ckWeekly('g', 'gemini', 90), live: { readAt: CK_NOW - 2 * 3600e3, weekly: { usedPercent: 10, resetsAt: CK_NOW - 3600e3 } } };
  const subs = { rows: [ckWeekly('a', 'claude', 70), stale], check: { at: CK_NOW } };
  const c = buildOneclickCockpit({ now: CK_NOW, pcOn: true, pcAudit: r2Audit, backupOn: true, backupRaw: ckSafe(), subs, update: { state: 'current', currentVersion: '0.6.2' },
    sweep: { phase: 'done', results: { pc: 'done', backup: 'done', ai: 'done', update: 'done' }, lastRunAt: CK_NOW } });
  const r = c.rows[2];
  assert.ok(r.gauge.items.some(i => i.key === 'gemini' && i.pct === null), '막대는 확인 전');
  assert.deepEqual([r.tone, r.word], ['idle', '확인 전']);
  assert.notEqual(c.stage, '모두 최신');
  assert.notEqual(c.headline, '모든 영역을 최신으로 확인했습니다');
});

test('GB6: with the backup engine installed, its unread or failed update list keeps 04 off 최신', async () => {
  const { buildOneclickCockpit } = await import('../renderer/solio-oneclick-hub.mjs');
  const up = feed => buildOneclickCockpit({ now: CK_NOW, backupOn: true, backupRaw: ckSafe({ engine: { version: '0.7.1' }, feed }), update: { state: 'current', currentVersion: '0.6.2' } }).rows[4];
  assert.deepEqual([up({ state: 'unknown', version: null }).tone, up({ state: 'unknown', version: null }).word], ['idle', '확인 전']);
  assert.match(up({ state: 'unknown', version: null }).line, /자동 백업 0\.7\.1, 새 판 확인 전/);
  assert.deepEqual([up({ state: 'error', version: null }).tone, up({ state: 'error', version: null }).word], ['warn', '확인 실패']);
  assert.deepEqual([up({ state: 'available', version: '0.7.2' }).tone, up({ state: 'available', version: '0.7.2' }).word], ['warn', '업데이트 필요']);
  assert.deepEqual([up({ state: 'available', version: '0.7.1' }).tone, up({ state: 'available', version: '0.7.1' }).word], ['ok', '최신']);
  // 백업이 열리지 않은 계정은 엔진 피드를 보지 않는다
  const noBak = buildOneclickCockpit({ now: CK_NOW, backupOn: false, backupRaw: ckSafe({ engine: { version: '0.7.1' }, feed: { state: 'unknown' } }), update: { state: 'current', currentVersion: '0.6.2' } }).rows[4];
  assert.deepEqual([noBak.tone, noBak.word], ['ok', '최신']);
});

test('GB7: a PC audit with only one of security and startup is 일부 확인, not 양호, and never 완료 after a run', async () => {
  const { buildOneclickCockpit, cockpitAudit } = await import('../renderer/solio-oneclick-hub.mjs');
  const half = { ok: true, security: { checks: [{ status: 'ok' }] }, startup: null };
  assert.equal(cockpitAudit(half).complete, false);
  assert.equal(cockpitAudit(r2Audit).complete, true);
  const pc = buildOneclickCockpit({ now: CK_NOW, pcOn: true, pcAudit: half }).rows[0];
  assert.deepEqual([pc.tone, pc.word], ['idle', '일부 확인']);
  const done = buildOneclickCockpit({ now: CK_NOW, pcOn: true, pcAudit: half, sweep: { phase: 'done', results: { pc: 'done' }, lastRunAt: CK_NOW } });
  assert.deepEqual([done.rows[0].tone, done.rows[0].word], ['idle', '일부 확인'], '완료로 올리지 않는다');
  assert.notEqual(done.stage, '모두 최신');
});

test('GB8: row 01 speaks which drive and how big, since the gauge is hidden from screen readers', async () => {
  const { buildOneclickCockpit } = await import('../renderer/solio-oneclick-hub.mjs');
  const r = buildOneclickCockpit({ now: CK_NOW, backupOn: true, backupRaw: ckSafe({ space: r2Space([]) }) }).rows[0];
  assert.match(r.aria, /40 GB 여유, C 드라이브 전체 200GB/);
  assert.ok(!BANNED.test(r.aria));
});

test('GC1: the lead promises backup only where a press really backs up', async () => {
  const { buildOneclickCockpit, COCKPIT_LEADS } = await import('../renderer/solio-oneclick-hub.mjs');
  const lead = (over) => buildOneclickCockpit({ now: CK_NOW, ...over }).lead;
  assert.equal(lead({ backupOn: false }), COCKPIT_LEADS.plain);
  assert.equal(COCKPIT_LEADS.plain, 'PC 점검, 구독과 AI 도구, 새 판 확인을 한 번에 합니다.');
  assert.equal(lead({ backupOn: true, backupRaw: { ok: true, view: 'no-engine', engine: { installed: false } } }), 'PC 점검, 백업 상태, 구독과 AI 도구, 새 판 확인을 한 번에 합니다.');
  assert.equal(lead({ backupOn: true, backupRaw: ckSafe({ status: { state: 'paused', writer: true } }) }), COCKPIT_LEADS.status);
  assert.equal(lead({ backupOn: true, backupRaw: ckSafe() }), 'PC 점검, 파일 백업, 구독과 AI 도구, 새 판 확인을 한 번에 합니다.');
  assert.equal(lead({ backupOn: true, backupRaw: ckSafe({ space: r2Space([{ grade: 'auto', group: 'temp', bytes: 2 * CK_GB }]) }) }), 'PC 점검, 공간 정리와 파일 백업, 구독과 AI 도구, 새 판 확인을 한 번에 합니다.');
  for (const v of Object.values(COCKPIT_LEADS)) assert.ok(!BANNED.test(v), v);
});

test('GB10: the cockpit calls a subscription low at 10% left, the same line as the subscription model', async () => {
  const { buildOneclickCockpit, SUB_LOW_LEFT } = await import('../renderer/solio-oneclick-hub.mjs');
  assert.equal(SUB_LOW_LEFT, 10);
  const at = left => buildOneclickCockpit({ now: CK_NOW, subs: { rows: [ckWeekly('a', 'claude', left)], check: { at: CK_NOW } } }).rows[2];
  assert.deepEqual([at(12).tone, at(12).word], ['ok', '양호'], '12%는 아직 적지 않다');
  assert.deepEqual([at(10).tone, at(10).word], ['warn', '한도 적음']);
});

test('F4: 남은 %가 12%여도 사용 속도 이력으로 48시간 안에 바닥나면 곧 소진이고, 이력이 없으면 예전처럼 양호다', async () => {
  const { buildOneclickCockpit, cockpitSubs } = await import('../renderer/solio-oneclick-hub.mjs');
  const row = { ...ckWeekly('a', 'claude', 12), plan: 'pro', live: { readAt: CK_NOW - 60000, weekly: { usedPercent: 88, resetsAt: CK_NOW + 3 * 86400e3 } } };
  // ① usage 없이는 SUB_LOW_LEFT 기준 그대로: 12%는 양호
  const plain = buildOneclickCockpit({ now: CK_NOW, subs: { rows: [row], check: { at: CK_NOW } } }).rows[2];
  assert.deepEqual([plain.tone, plain.word], ['ok', '양호']);
  assert.doesNotMatch(plain.line, /곧 바닥남/);
  assert.equal(cockpitSubs({ rows: [row], check: { at: CK_NOW } }, CK_NOW)[0].depleting, undefined);
  // ② 하루 20%씩 쓰면 12%는 약 14시간 뒤 바닥난다(초기화는 사흘 뒤)
  const usage = { accounts: { a: { rate3: 20 } } };
  const fast = buildOneclickCockpit({ now: CK_NOW, subs: { rows: [row], check: { at: CK_NOW }, usage } }).rows[2];
  assert.deepEqual([fast.tone, fast.word], ['warn', '곧 소진']);
  assert.match(fast.line, /Claude 곧 바닥남/);
  assert.equal(cockpitSubs({ rows: [row], check: { at: CK_NOW }, usage }, CK_NOW)[0].depleting, true);
  // 천천히 쓰면(하루 1%) 48시간 안에 바닥나지 않아 양호 그대로다
  const slow = buildOneclickCockpit({ now: CK_NOW, subs: { rows: [row], check: { at: CK_NOW }, usage: { accounts: { a: { rate3: 1 } } } } }).rows[2];
  assert.deepEqual([slow.tone, slow.word], ['ok', '양호']);
  for (const s of [fast.line, fast.word]) assert.ok(!BANNED.test(s), s);
});

/* ── GPT 6.2 3차 교차 검수(solio-oneclick-cockpit-20261206-r3) 회귀 시험: 콕핏 모델 ── */
test('r3 GB1: on a PC with freeing on, a press frees even before the screen has read the space report, and the button says so', async () => {
  const { buildOneclickCockpit } = await import('../renderer/solio-oneclick-hub.mjs');
  const build = (raw, sweep) => buildOneclickCockpit({ now: CK_NOW, backupOn: true, backupRaw: raw, sweep });
  const unread = { view: 'status', status: { state: 'safe', writer: true, folders: 2, spaceFree: 'on' } };
  assert.equal(build(unread).cta.label, '한 번에 비우고 백업');
  assert.equal(build(unread, { phase: 'done', results: {}, lastRunAt: CK_NOW }).cta.label, '다시 비우고 백업');
  // 엔진에 보고서가 아예 없다고 본체가 답한 판(space.missing)은 본체 readFreePick도 비우지 않으므로 비우기를 약속하지 않는다(Fable 설계 검토 P2-2)
  assert.equal(build({ ...unread, space: { missing: true } }).cta.label, '한 번에 점검하고 백업', '보고서가 없는 PC는 비운다고 하지 않는다');
  assert.equal(build(unread).lead, 'PC 점검, 공간 정리와 파일 백업, 구독과 AI 도구, 새 판 확인을 한 번에 합니다.');
  assert.ok(!/GB/.test(build(unread).headline), '모르는 양을 약속하지 않는다');
  // 세기만 하는 PC(off)와 읽은 보고서에 후보가 없는 PC는 그대로 점검하고 백업
  assert.equal(build({ ...unread, status: { ...unread.status, spaceFree: 'off' } }).cta.label, '한 번에 점검하고 백업');
  assert.equal(build(ckSafe()).cta.label, '한 번에 점검하고 백업');
});

test('r3 GB2: a late scheduled backup (view checking) is 확인 중, and a failed restore proof (확인 필요) is a warning, never 지키는 중 or 모두 최신', async () => {
  const { buildOneclickCockpit } = await import('../renderer/solio-oneclick-hub.mjs');
  const pcAudit = r2Audit, subs = { rows: [ckWeekly('a', 'claude', 70)], check: { at: CK_NOW } }, update = { state: 'current', currentVersion: '0.6.2' };
  const allDone = { phase: 'done', results: { pc: 'done', backup: 'done', ai: 'done', runtime: 'done', update: 'done' }, lastRunAt: CK_NOW };
  const late = buildOneclickCockpit({ now: CK_NOW, pcOn: true, pcAudit, backupOn: true, backup: { visible: true, note: '확인 중' }, backupRaw: ckSafe({ view: 'checking' }), subs, update, sweep: allDone });
  assert.deepEqual([late.rows[1].tone, late.rows[1].word], ['idle', '확인 중']);
  assert.notEqual(late.stage, '모두 최신');
  assert.notEqual(late.headline, '모든 영역을 최신으로 확인했습니다');
  const proof = buildOneclickCockpit({ now: CK_NOW, pcOn: true, pcAudit, backupOn: true, backup: { visible: true, note: '확인 필요' }, backupRaw: ckSafe({ status: { ...ckSafe().status, proof: { result: 'failed' } } }), subs, update, sweep: allDone });
  assert.deepEqual([proof.rows[1].tone, proof.rows[1].word], ['warn', '확인 필요']);
  assert.equal(proof.headline, '확인이 필요한 영역이 1곳 남아 있습니다');
});

test('r3 GB3: more than 100 candidates never promise an exact total or a drive mark, since the engine frees only the first 100', async () => {
  const { buildOneclickCockpit, cockpitReclaimInfo, FREE_ITEMS_MAX } = await import('../renderer/solio-oneclick-hub.mjs');
  assert.equal(FREE_ITEMS_MAX, 100);
  const many = r2Space([{ grade: 'auto', group: 'temp', bytes: 0.8 * CK_GB, count: 100 }, { grade: 'auto', group: 'build', bytes: 4 * CK_GB, count: 1 }]);
  assert.deepEqual(cockpitReclaimInfo({ space: many }, CK_NOW), { bytes: 4.8 * CK_GB, count: 101, capped: true });
  const c = buildOneclickCockpit({ now: CK_NOW, backupOn: true, backupRaw: ckSafe({ space: many }) });
  assert.equal(c.headline, '임시 파일 정리와 백업까지 한 번에');
  assert.ok(!/4\.8GB/.test(c.headline + c.rows[0].line + c.rows[0].aria), c.rows[0].line);
  assert.match(c.rows[0].line, /정리 후보 101곳, 한 번에 100곳까지 정리 가능/);
  assert.equal(c.rows[0].gauge.mark, null, '비운 뒤 눈금을 그리지 않는다');
  assert.equal(c.cta.label, '한 번에 비우고 백업');
  // 100곳 이하이거나 수를 모르면 정확한 양을 약속한다
  const few = r2Space([{ grade: 'auto', group: 'temp', bytes: 2 * CK_GB, count: 100 }]);
  assert.equal(buildOneclickCockpit({ now: CK_NOW, backupOn: true, backupRaw: ckSafe({ space: few }) }).headline, '2.0GB 비우고 백업까지 한 번에');
  assert.equal(cockpitReclaimInfo({ space: r2Space([{ grade: 'auto', group: 'temp', bytes: CK_GB }]) }, CK_NOW).count, null);
});

test('r3 GB4: an old failed press stops warning after 30 minutes or once a newer backup succeeded, like the backup room', async () => {
  const { buildOneclickCockpit } = await import('../renderer/solio-oneclick-hub.mjs');
  const row = (oneclick, lastBackupAt) => buildOneclickCockpit({ now: CK_NOW, backupOn: true, backup: { visible: true }, backupRaw: ckSafe({ oneclick, status: { ...ckSafe().status, lastBackupAt } }) }).rows[1];
  const ago = m => new Date(CK_NOW - m * 60000).toISOString();
  // 두 시간 전 실패, 1분 전 정기 백업 성공
  assert.deepEqual([row({ stage: 'answered', result: 'failed', at: ago(121), answeredAt: ago(120) }, ago(1)).tone, row({ stage: 'answered', result: 'failed', at: ago(121), answeredAt: ago(120) }, ago(1)).word], ['ok', '지키는 중']);
  // 10분 전 실패, 그 뒤 백업 없음: 아직 확인 필요
  assert.deepEqual([row({ stage: 'answered', result: 'failed', at: ago(11), answeredAt: ago(10) }, ago(600)).tone], ['warn']);
  // 10분 전 실패, 그 뒤 5분 전 정기 백업 성공: 지난 일
  assert.equal(row({ stage: 'answered', result: 'failed', at: ago(11), answeredAt: ago(10) }, ago(5)).tone, 'ok');
  // 40분 전 실패, 그 뒤 백업 없음: 30분이 지나 맨 위에서 내린다
  assert.equal(row({ stage: 'answered', result: 'failed', at: ago(41), answeredAt: ago(40) }, ago(600)).tone, 'ok');
});

test('r3 GB5: before the first subscription read the row says 불러오는 중, and only a real empty list says 연결 전', async () => {
  const { buildOneclickCockpit } = await import('../renderer/solio-oneclick-hub.mjs');
  const loading = buildOneclickCockpit({ now: CK_NOW, subsOn: true, subs: null }).rows[2];
  assert.deepEqual([loading.tone, loading.word, loading.line], ['idle', '불러오는 중', '연결한 AI 구독을 불러오고 있습니다']);
  assert.ok(!/연결합니다/.test(loading.line + loading.aria), '이미 연결한 회원에게 다시 연결하라고 하지 않는다');
  const none = buildOneclickCockpit({ now: CK_NOW, subsOn: true, subs: { rows: [] } }).rows[2];
  assert.deepEqual([none.tone, none.word, none.line], ['idle', '연결 전', '연결한 AI 구독이 없습니다. 눌러서 연결합니다']);
  assert.equal(buildOneclickCockpit({ now: CK_NOW, subsOn: false, subs: { rows: [] } }).rows[2].line, '구독 자료를 아직 읽지 못했습니다');
  const failed = buildOneclickCockpit({ now: CK_NOW, subsOn: true, subs: null, subsError: true }).rows[2];
  assert.deepEqual([failed.tone, failed.word], ['warn', '확인 필요'], '첫 조회가 실패했으면 불러오는 중에 머물지 않는다');
});

test('r3 GB6: a 0% account next to an account that needs signing in keeps the sign-in hint', async () => {
  const { buildOneclickCockpit, cockpitSubs } = await import('../renderer/solio-oneclick-hub.mjs');
  const subs = { rows: [ckWeekly('a', 'gpt', 0), { id: 'b', service: 'gpt', source: 'auto', kind: 'weekly', state: 'needs-login' }], check: { at: CK_NOW } };
  const s = cockpitSubs(subs, CK_NOW)[0];
  assert.deepEqual([s.pct, s.relogin, s.low], [0, true, true]);
  const r = buildOneclickCockpit({ now: CK_NOW, subs }).rows[2];
  assert.deepEqual([r.tone, r.word], ['warn', '재로그인']);
  assert.match(r.line, /Codex 다시 로그인 필요/);
  assert.match(r.aria, /Codex 0%, 다른 계정 다시 로그인 필요/);
  // 쓸 수 있는 계정이 넉넉하면 재로그인 안내로 덮지 않는다
  const fine = cockpitSubs({ rows: [ckWeekly('a', 'gpt', 50), subs.rows[1]], check: { at: CK_NOW } }, CK_NOW)[0];
  assert.equal(fine.relogin, false);
});

test('r3 GB7: two Codex accounts at 0% and 80% show the same 0% in the bar and the big number, and say it is the lowest of two', async () => {
  const { buildOneclickCockpit } = await import('../renderer/solio-oneclick-hub.mjs');
  const r = buildOneclickCockpit({ now: CK_NOW, subs: { rows: [ckWeekly('a', 'gpt', 0), ckWeekly('b', 'gpt', 80)], check: { at: CK_NOW } } }).rows[2];
  assert.deepEqual([r.value, r.unit], ['0', '% Codex 남음']);
  assert.deepEqual(r.gauge.items.map(i => [i.name, i.pct, i.multiLow]), [['Codex', 0, true]]);
  assert.match(r.line, /Codex 계정 2개 중 최저 0%/);
  assert.match(r.aria, /가장 넉넉한 계정 80%/);
});

test('cockpit 05 (통합 업데이트): one update line for the PC app and the backup, and 업데이트 중 while either installs', async () => {
  const { buildOneclickCockpit } = await import('../renderer/solio-oneclick-hub.mjs');
  const raw = (feed = '1.4.0', extra = {}) => ({ ok: true, available: true, engine: { installed: true, version: '1.4.0' }, feed: { state: 'available', version: feed }, update: { available: null, current: '1.4.0', phase: 'idle' }, ...extra });
  const row = args => { const r = buildOneclickCockpit({ now: CK_NOW, backupOn: true, ...args }).rows.find(x => x.key === 'update'); return [r.tone, r.word, r.line]; };
  const APP = { state: 'available', currentVersion: '0.6.2', latestVersion: '0.6.3' }, CUR = { state: 'current', currentVersion: '0.6.2' };
  assert.deepEqual(row({ update: APP, backupRaw: raw('1.5.0') }), ['warn', '업데이트 필요', '새 업데이트가 있습니다 (솔리오 0.6.3, 자동 백업 1.5.0, 설정에서 한 번에 설치)']);
  assert.deepEqual(row({ update: APP, backupRaw: raw() }), ['warn', '업데이트 필요', '새 업데이트가 있습니다 (솔리오 0.6.3, 설정에서 업데이트)']);
  assert.deepEqual(row({ update: CUR, backupRaw: raw('1.5.0') }), ['warn', '업데이트 필요', '새 업데이트가 있습니다 (자동 백업 1.5.0, 설정에서 업데이트)']);
  assert.deepEqual(row({ update: CUR, backupRaw: raw() }), ['ok', '최신', '솔리오 0.6.2 최신 (자동 백업 1.4.0 포함)']);
  assert.deepEqual(row({ update: CUR, backupOn: false }), ['ok', '최신', '솔리오 0.6.2 최신']);
  // 오늘 목록의 제목과 표(한 목록 3-3 ①): 자동 백업만 새 판이면 그 이름으로 부르고, 지금 판과 새 판을 함께 싣는다
  const said = args => { const r = buildOneclickCockpit({ now: CK_NOW, backupOn: true, ...args }).rows.find(x => x.key === 'update'); return [r.todo ?? null, r.fresh ?? null]; };
  assert.deepEqual(said({ update: CUR, backupRaw: raw('1.5.0') }), ['자동 백업 새 판 설치하기', [['자동 백업', '1.4.0', '1.5.0']]]);
  assert.deepEqual(said({ update: APP, backupRaw: raw('1.5.0') }), [null, [['솔리오', '0.6.2', '0.6.3'], ['자동 백업', '1.4.0', '1.5.0']]]);
  assert.deepEqual(said({ update: APP, backupRaw: raw() }), [null, [['솔리오', '0.6.2', '0.6.3']]]);
  assert.deepEqual(said({ update: CUR, backupRaw: raw() }), [null, null]);
  // 한 번에 업데이트가 돌거나 둘 중 하나가 올라가는 중이면 「업데이트 중」이다
  assert.deepEqual(row({ update: APP, backupRaw: raw('1.5.0'), unifiedUpdating: true, unifiedMode: 'both' }), ['run', '업데이트 중', '솔리오와 자동 백업을 업데이트하고 있습니다']);
  assert.deepEqual(row({ update: APP, backupRaw: raw(), unifiedUpdating: true, unifiedMode: 'app' }), ['run', '업데이트 중', '솔리오를 업데이트하고 있습니다']);
  assert.deepEqual(row({ update: CUR, backupRaw: raw('1.5.0'), unifiedUpdating: true, unifiedMode: 'backup' }), ['run', '업데이트 중', '자동 백업을 업데이트하고 있습니다']);
  assert.deepEqual(row({ update: CUR, backupRaw: raw('1.5.0', { update: { available: '1.5.0', current: '1.4.0', phase: 'installing' } }) }), ['run', '업데이트 중', '자동 백업을 업데이트하고 있습니다']);
  assert.deepEqual(row({ update: { ...APP, state: 'downloading', progress: 20 }, backupRaw: raw() }), ['run', '업데이트 중', '솔리오를 업데이트하고 있습니다']);
  assert.deepEqual(row({ update: { ...APP, state: 'opening' }, backupRaw: raw() }), ['run', '업데이트 중', '솔리오를 업데이트하고 있습니다']);
  // 새 문구는 가운뎃점 · 줄표가 없다
  for (const args of [{ update: APP, backupRaw: raw('1.5.0') }, { update: CUR, backupRaw: raw('1.5.0') }, { update: CUR, backupRaw: raw() }, { update: APP, unifiedUpdating: true }]) assert.ok(!/[·—]/.test(row(args)[2]), row(args)[2]);
});

test('r3 GB8: the model still keeps a sweep warning over an old good reading; the controller lifts it only after fresh data (orb-face sweepShown)', async () => {
  const { buildOneclickCockpit } = await import('../renderer/solio-oneclick-hub.mjs');
  const sweep = { phase: 'done', results: { pc: 'done', backup: 'skip', ai: 'done', update: 'warn' }, lastRunAt: CK_NOW };
  // 컨트롤러가 경고를 넘기면(새 자료가 오지 않았으면) 예전 최신 판으로 덮지 않는다(GPT 2차 검수 GA2 · GA5 · GA6)
  const stale = buildOneclickCockpit({ now: CK_NOW, update: { state: 'current', currentVersion: '0.6.2' }, sweep });
  assert.deepEqual([stale.rows[4].tone, stale.rows[4].word], ['warn', '확인 필요']);
  // 컨트롤러가 새로 온 최신 판을 보고 그 경고를 done으로 걷으면 최신이다
  const healed = buildOneclickCockpit({ now: CK_NOW, update: { state: 'current', currentVersion: '0.6.2' }, sweep: { ...sweep, results: { ...sweep.results, update: 'done' } } });
  assert.deepEqual([healed.rows[4].tone, healed.rows[4].word, healed.rows[4].line], ['ok', '최신', '솔리오 0.6.2 최신']);
  assert.ok(!/확인이 필요한/.test(healed.headline), healed.headline);
  const src = fs.readFileSync(new URL('../renderer/orb-face.mjs', import.meta.url), 'utf8');
  assert.ok(src.includes("sweep: sweepShown(state.accountKey, 'checkup')"), '점검실 콕핏은 걷어 낸 점검 결과를 받는다');
  assert.ok(src.includes("sweep: sweepShown(state.accountKey, 'office')"), '사무실 콕핏도 따로 걷어 낸 결과를 받는다');
});

test('r3 GB9: engine-unknown says 확인 중 and windows-only says Windows 전용, never 설치 필요', async () => {
  const { buildOneclickCockpit } = await import('../renderer/solio-oneclick-hub.mjs');
  const row = raw => buildOneclickCockpit({ now: CK_NOW, backupOn: true, backup: { visible: true }, backupRaw: raw }).rows[1];
  assert.deepEqual([row({ ok: true, view: 'engine-unknown', engine: { installed: false } }).tone, row({ ok: true, view: 'engine-unknown', engine: { installed: false } }).word], ['idle', '확인 중']);
  assert.deepEqual([row({ ok: true, view: 'windows-only', engine: { installed: false } }).tone, row({ ok: true, view: 'windows-only', engine: { installed: false } }).word], ['off', 'Windows 전용']);
  assert.equal(row({ ok: true, view: 'no-engine', engine: { installed: false } }).word, '설치 필요');
});

test('r3 GD1 · GD2: the headline never promises backup to an account without it and counts warning areas, not items', async () => {
  const { buildOneclickCockpit } = await import('../renderer/solio-oneclick-hub.mjs');
  assert.equal(buildOneclickCockpit({ now: CK_NOW, backupOn: false }).headline, 'PC 점검과 AI 구독, AI 도구를 한 번에 확인합니다');
  assert.equal(buildOneclickCockpit({ now: CK_NOW, backupOn: true, backupRaw: ckSafe({ status: { state: 'starting', writer: false } }) }).headline, 'PC 점검, 백업 상태, 구독을 한 번에 확인합니다');
  assert.equal(buildOneclickCockpit({ now: CK_NOW, backupOn: true, backupRaw: ckSafe({ status: { state: 'starting', writer: true, spaceFree: 'on' } }) }).headline, 'PC 점검부터 백업, 구독까지 한 번에');
  // 보안 1건, 주의할 시작 앱 1개(같은 01 영역), 자동 백업 새 판(04 영역): 두 영역
  const c = buildOneclickCockpit({ now: CK_NOW, pcOn: true, backupOn: true,
    pcAudit: { ok: true, security: { checks: [{ status: 'risk' }] }, startup: { items: [{ status: 'warn' }] } },
    backupRaw: ckSafe({ engine: { version: '1.4.0' }, feed: { version: '1.5.0' } }), update: { state: 'current', currentVersion: '0.6.2' } });
  assert.equal(c.headline, '확인이 필요한 영역이 2곳 있습니다');
  assert.ok(!/정리합니다|업데이트/.test(c.headline));
  const done = buildOneclickCockpit({ now: CK_NOW, backupOn: false, update: { state: 'error' }, sweep: { phase: 'done', results: { update: 'warn' }, lastRunAt: CK_NOW } });
  assert.equal(done.headline, '확인이 필요한 영역이 1곳 남아 있습니다');
  for (const h of [c.headline, done.headline]) assert.ok(!BANNED.test(h), h);
});

test('r3 GD7: all five services (claude, gpt, gemini, higgsfield, typecast) are judged, the fifth included', async () => {
  const { buildOneclickCockpit, cockpitSubs } = await import('../renderer/solio-oneclick-hub.mjs');
  const subs = { rows: [ckWeekly('a', 'claude', 80), ckWeekly('b', 'gpt', 70), ckWeekly('c', 'gemini', 90),
    { id: 'h', service: 'higgsfield', source: 'auto', kind: 'credit', live: { readAt: CK_NOW - 60000, credits: 500 } },
    { id: 't', service: 'typecast', source: 'auto', kind: 'credit', state: 'needs-login' }], check: { at: CK_NOW } };
  const list = cockpitSubs(subs, CK_NOW);
  assert.deepEqual(list.map(s => s.key), ['claude', 'gpt', 'gemini', 'higgsfield', 'typecast']);
  const r = buildOneclickCockpit({ now: CK_NOW, subs }).rows[2];
  assert.deepEqual([r.tone, r.word], ['warn', '재로그인'], '다섯째 서비스의 재로그인이 판정에 든다');
  assert.equal(r.gauge.items[0].key, 'typecast', '문제 있는 다섯째 서비스가 막대 맨 앞에 선다');
  assert.match(r.aria, /Typecast 다시 로그인 필요/);
});

/* ── Claude Fable 5.2 설계 검토(.tmp/solio-cockpit-fable-design-review.md) 회귀 시험: 모델과 화면 ── */
test('Fable P2-2: a PC whose engine has no space report at all (space.missing) never promises 비우고 백업', async () => {
  const { buildOneclickCockpit, COCKPIT_CTA } = await import('../renderer/solio-oneclick-hub.mjs');
  const missing = buildOneclickCockpit({ now: CK_NOW, backupOn: true, backupRaw: ckSafe({ space: { missing: true } }) });
  assert.equal(missing.cta.label, COCKPIT_CTA.backup, '본체 readFreePick이 null이라 비우지 않는다');
  assert.deepEqual(missing.actions, { backup: true, free: false });
  // 화면이 아직 보고서를 읽지 못한 판(space 없음)은 누르면 본체가 최신 보고서로 비우므로 그대로 비우기를 말한다(GPT 3차 검수 GB1)
  const unread = buildOneclickCockpit({ now: CK_NOW, backupOn: true, backupRaw: ckSafe({ space: undefined }) });
  assert.equal(unread.cta.label, COCKPIT_CTA.free);
  assert.deepEqual(unread.actions, { backup: true, free: true });
});

test('Fable P1-3: the cockpit hands out what a press really asks for (actions), the same facts the button speaks', async () => {
  const { buildOneclickCockpit } = await import('../renderer/solio-oneclick-hub.mjs');
  const act = over => buildOneclickCockpit({ now: CK_NOW, ...over }).actions;
  assert.deepEqual(act({ backupOn: false, backupRaw: ckSafe() }), { backup: false, free: false }, '백업이 열리지 않은 계정');
  assert.deepEqual(act({ backupOn: true, backupRaw: null }), { backup: false, free: false }, '첫 읽기 전');
  assert.deepEqual(act({ backupOn: true, backupRaw: ckSafe({ status: { state: 'paused', writer: true } }) }), { backup: false, free: false });
  assert.deepEqual(act({ backupOn: true, backupRaw: ckSafe() }), { backup: true, free: false });
  assert.deepEqual(act({ backupOn: true, backupRaw: ckSafe({ space: r2Space([{ grade: 'auto', group: 'temp', bytes: 2 * CK_GB }]) }) }), { backup: true, free: true });
  assert.deepEqual(act({ backupOn: true, backupRaw: ckSafe({ status: { state: 'safe', writer: true, spaceFree: 'off' }, space: r2Space([{ grade: 'auto', group: 'temp', bytes: 2 * CK_GB }]) }) }), { backup: true, free: false }, '세기만 하는 PC');
});

test('Fable P2-4: a change only in the spoken row name (a fourth service off the bars) still repaints the row label', async () => {
  const { createMiniWindow } = await import('./fixtures/mini-dom.mjs');
  const { document } = createMiniWindow();
  const { createOneclickCockpitView } = await import('../renderer/solio-oneclick-cockpit-view.mjs');
  const { buildOneclickCockpit } = await import('../renderer/solio-oneclick-hub.mjs');
  const host = document.createElement('section');
  document.body.append(host);
  const v = createOneclickCockpitView(host, () => {}, document, { reduced: () => true });
  const rows = left4 => [ckWeekly('a', 'claude', 80), ckWeekly('b', 'gpt', 70), ckWeekly('c', 'gemini', 90), { id: 'h', service: 'higgsfield', source: 'auto', kind: 'credit', live: { readAt: CK_NOW - 60000, credits: left4 } }];
  const scene = left4 => buildOneclickCockpit({ now: CK_NOW, subsOn: true, subs: { rows: rows(left4), check: { at: CK_NOW } } });
  const a = scene(500), b = scene(400);
  assert.deepEqual(a.rows[2].gauge, b.rows[2].gauge, '막대에 보이는 셋은 같다');
  assert.notEqual(a.rows[2].aria, b.rows[2].aria);
  v.render(a);
  assert.match(host.querySelector('[data-ck-open="ai"]').getAttribute('aria-label'), /크레딧 500 남음/);
  v.render(b);
  assert.match(host.querySelector('[data-ck-open="ai"]').getAttribute('aria-label'), /크레딧 400 남음/, '보이지 않는 넷째 서비스의 바뀜도 낭독 이름에 든다');
});

/* ── GPT 4차 검수 회귀 시험: 콕핏 01 · 02 ── */
test('r4 GB1: a two-day-old space report never hides the PC profile just measured, and a newer profile wins over a fresh report', async () => {
  const { cockpitDrive } = await import('../renderer/solio-oneclick-hub.mjs');
  const at = h => new Date(CK_NOW - h * 3600e3).toISOString();
  const space = h => ({ createdAt: at(h), drives: [{ letter: 'C', size: 200 * CK_GB, free: 40 * CK_GB }] });
  const pc = h => ({ profile: { readAt: at(h), drives: { shown: [{ letter: 'C', size: 200 * CK_GB, free: 100 * CK_GB }] } } });
  assert.equal(cockpitDrive({ backupRaw: { space: space(48) }, pcProfile: pc(0.01), now: CK_NOW }).free, 100 * CK_GB, '이틀 전 보고서보다 방금 잰 사양');
  assert.equal(cockpitDrive({ backupRaw: { space: space(48) }, pcProfile: pc(72), now: CK_NOW }).free, 100 * CK_GB, '하루 넘은 보고서는 사양 뒤로 간다');
  assert.equal(cockpitDrive({ backupRaw: { space: space(2) }, pcProfile: pc(1), now: CK_NOW }).free, 100 * CK_GB, '보고서 뒤에 잰 사양');
  assert.equal(cockpitDrive({ backupRaw: { space: space(1) }, pcProfile: pc(2), now: CK_NOW }).free, 40 * CK_GB, '사양보다 새 보고서는 그대로 먼저다');
  assert.equal(cockpitDrive({ backupRaw: { space: space(48) }, pcProfile: { profile: { readAt: at(0), drives: { shown: [] } } }, now: CK_NOW }).free, 40 * CK_GB, '사양에 드라이브가 없으면 보고서를 쓴다');
});

test('r4 GB2: a report with only C and a profile with C and D count two drives, so the PC-wide total is not drawn on C', async () => {
  const { buildOneclickCockpit, cockpitDrive } = await import('../renderer/solio-oneclick-hub.mjs');
  const space = r2Space([{ grade: 'auto', group: 'temp', bytes: 20 * CK_GB }]);
  const pcProfile = { profile: { readAt: new Date(CK_NOW - 2 * 3600e3).toISOString(), drives: { shown: [{ letter: 'C', size: 200 * CK_GB, free: 41 * CK_GB }, { letter: 'D', size: 1000 * CK_GB, free: 100 * CK_GB }] } } };
  const d = cockpitDrive({ backupRaw: { space }, pcProfile, now: CK_NOW });
  assert.deepEqual([d.letter, d.free, d.count], ['C', 40 * CK_GB, 2]);
  const c = buildOneclickCockpit({ now: CK_NOW, backupOn: true, backupRaw: ckSafe({ space }), pcProfile });
  assert.deepEqual([c.rows[0].gauge.pct, c.rows[0].gauge.mark], [20, null], 'D 후보까지 C 눈금에 더하지 않는다');
  assert.equal(buildOneclickCockpit({ now: CK_NOW, backupOn: true, backupRaw: ckSafe({ space }) }).rows[0].gauge.mark, 30, '드라이브가 정말 하나면 눈금을 그린다');
});

test('r4 GB3: a later scheduled backup clears an old backup failure but not a separate space freeing failure, and 02 never says 끝남 beside it', async () => {
  const { buildOneclickCockpit } = await import('../renderer/solio-oneclick-hub.mjs');
  const ago = m => new Date(CK_NOW - m * 60000).toISOString();
  const row = (free, lastBackupAt) => buildOneclickCockpit({ now: CK_NOW, backupOn: true, backup: { visible: true, note: '끝남' },
    backupRaw: ckSafe({ oneclick: { stage: 'answered', result: 'done', at: ago(11), answeredAt: ago(10), free }, status: { ...ckSafe().status, lastBackupAt } }) }).rows[1];
  const failed = row({ stage: 'answered', result: 'failed', answeredAt: ago(10) }, ago(1));
  assert.deepEqual([failed.tone, failed.word, failed.lastFailed], ['warn', '확인 필요', true], '1분 뒤 정기 백업이 성공해도 비우기 실패는 남는다');
  assert.ok(!/끝남/.test(failed.line), failed.line);
  assert.match(failed.line, /공간 비우기 확인 필요/);
  const old = row({ stage: 'answered', result: 'failed', answeredAt: ago(40) }, ago(1));
  assert.deepEqual([old.tone, old.lastFailed], ['ok', false], '30분이 지난 비우기 실패는 내린다');
  // 백업 요청 자체의 실패는 예전처럼 뒤의 정기 백업 성공이 지운다
  const bak = buildOneclickCockpit({ now: CK_NOW, backupOn: true, backup: { visible: true }, backupRaw: ckSafe({ oneclick: { stage: 'answered', result: 'failed', at: ago(11), answeredAt: ago(10) }, status: { ...ckSafe().status, lastBackupAt: ago(1) } }) }).rows[1];
  assert.equal(bak.tone, 'ok');
});

/* ── 2026-12-07 점검실 | 사무실 2축 재편과 두 원클릭 콕핏(docs/디자인/솔리오_점검실사무실원클릭_20261207/설계.md) ── */
const MB = 1024 ** 2;
// 본체 점검 판(oneclickInspect.snapshot)의 합성: 도구 다섯이 모두 정상이고 위생도 양호한 PC
function inspectOk(now, over = {}) {
  const tool = (id, label, version, service) => ({ id, label, version, status: 'ok', ...(service ? { authState: 'ok' } : {}) });
  return {
    ok: true,
    aiRuntime: { status: 'ok', tools: [tool('claude', 'Claude', '2.1.3', true), tool('codex', 'Codex', '0.60.1', true), tool('gemini', 'Gemini', '0.18.0', true), tool('node', 'Node.js', '22.11.0'), tool('git', 'Git', '2.47.1')] },
    pcHygiene: { secrets: { status: 'ok', reposChecked: 2, failedRepos: 0, riskCount: 0, items: [] }, aiCaches: { totalBytes: 40 * MB, capped: false, items: [{ id: 'npm', label: 'npm 캐시', bytes: 40 * MB, capped: false }] } },
    checkedAt: { aiRuntime: now - 60000, pcHygiene: now - 60000 }, running: [], ...over,
  };
}

test('4축 상수: 점검실, 사무실, 디자인실의 하위 방이 섞이지 않고, 탭 이름에 가운뎃점이 없다(설계 0절 P1-4 · P2-1, 2026-12-08 디자인실)', () => {
  assert.deepEqual(AXIS.map(a => [a.key, a.label]), [['oneclick', '점검실'], ['office', 'AI 직원'], ['design', '디자인실'], ['custom', '커스텀'], ['community', '커뮤니티']]);
  assert.deepEqual(AXIS_TABS, ['oneclick', 'office', 'design', 'custom'], '머리 젤리 탭은 4축이다(2026-12-08)');
  assert.deepEqual(DESIGN_AXIS_PROGS, ['design-studio', 'design-canon', 'design-brand', 'design-refs', 'design-pack', 'design-mcp']);
  assert.deepEqual(DESIGN_AXIS_PROGS.map(k => SUBNAV_LABEL[k]), ['디자인 스튜디오', '내 가게 정보', '브랜드 키트', '참고 디자인', '브랜드 팩', '외부 도구 연결']);
  for (const w of ['디자인실', '디자인', '스튜디오', '브랜드', '시안', '정본', 'design', 'studio', 'brand', 'mcp']) assert.ok(AXIS[2].keywords.includes(w), w);
  assert.ok(!DESIGN_AXIS_PROGS.some(k => CHECKUP_AXIS_PROGS.includes(k) || OFFICE_AXIS_PROGS.includes(k)), '디자인실 방은 다른 축과 섞이지 않는다');
  assert.equal(SUBNAV_LABEL.custom, '커스텀 목록');
  for (const w of ['점검실', '원클릭', 'pc', 'ai세팅', '최적화']) assert.ok(AXIS[0].keywords.includes(w), w);
  assert.deepEqual(CHECKUP_AXIS_PROGS, ['oneclick', 'pc', 'backup', 'subs', 'workflows']);
  assert.deepEqual(OFFICE_ROOM_PROGS, ['office', 'health', 'visits', 'rsi']);
  assert.deepEqual(OFFICE_AXIS_PROGS, ['office-oneclick', 'todo', 'office', 'chief', 'shortform', 'bizplan', 'status'], '12-10부터 SNS 상태 · 방문자와 사이트 · 시스템 건강이 현황 하나로 묶여 아홉 칸이 일곱 칸이 된다(솔리오 통합 합류 설계 2-5절)');
  assert.ok(!OFFICE_AXIS_PROGS.includes('workflows') && !OFFICE_ROOM_PROGS.includes('workflows'), '협업 흐름은 사무실 길에 섞이지 않는다');
  assert.deepEqual(CHECKUP_AXIS_PROGS.map(k => SUBNAV_LABEL[k]), ['점검실 원클릭', '내 PC 진단', '업무 백업', '구독과 정산', '협업 흐름']);
  assert.deepEqual(OFFICE_AXIS_PROGS.map(k => SUBNAV_LABEL[k]), ['AI 직원 원클릭', '일감 확인', 'AI 직원', '솔리오 치프', '가게 숏폼 제작', 'AI 심사', '현황']);
  assert.deepEqual(STATUS_CELLS.map(k => [axisRoomOf(k), SUBNAV_LABEL[k]]), [['status', 'SNS 상태'], ['status', '방문자와 사이트'], ['status', '시스템 건강']], '세 칸의 예전 열쇠와 이름은 그대로 남는다');
  assert.equal(OFFICE_SUBNAV_LABEL, SUBNAV_LABEL, '예전 이름도 같은 표를 내보낸다');
  for (const s of Object.values(SUBNAV_LABEL)) assert.ok(!BANNED.test(s), s);
});

test('점검실 01: 비밀키 위생과 AI 캐시를 정직하게 합친다(점검할 폴더 없음은 양호로 세지 않고, 상한에 닿은 캐시는 이상)', async () => {
  const { buildOneclickCockpit, cockpitHygiene } = await import('../renderer/solio-oneclick-hub.mjs');
  const pcAudit = { ok: true, security: { checks: [{ status: 'ok' }] }, startup: { items: [] } };
  const row = inspect => buildOneclickCockpit({ now: CK_NOW, pcOn: true, pcAudit, inspect }).rows[0];
  const ok = row(inspectOk(CK_NOW));
  assert.deepEqual([ok.tone, ok.word], ['ok', '양호']);
  assert.match(ok.line, /비밀키 위생 양호, 저장소 2곳/);
  assert.doesNotMatch(ok.line, /AI 캐시/, '0.1GB 아래 캐시는 말하지 않는다');
  const risk = row(inspectOk(CK_NOW, { pcHygiene: { secrets: { status: 'warn', reposChecked: 1, riskCount: 2, items: [{ repoName: 'shop', file: '.env', kind: 'tracked', type: 'env' }] }, aiCaches: { totalBytes: 3.2 * CK_GB, capped: true, items: [] } } }));
  assert.deepEqual([risk.tone, risk.word], ['warn', '확인 필요']);
  assert.match(risk.line, /비밀키 노출 위험 2건/);
  assert.match(risk.line, /AI 캐시 3\.2GB 이상 확인/, '상한에 닿은 실측은 이상을 붙인다');
  const none = row(inspectOk(CK_NOW, { pcHygiene: { secrets: { status: 'idle', reposChecked: 0, failedRepos: 0, riskCount: 0, items: [] }, aiCaches: null } }));
  assert.match(none.line, /비밀키 점검할 폴더 없음/);
  // 등록 폴더 0개는 OS 진단이 양호여도 양호로 세지 않고, 점검을 마쳐도 완료로 올리지 않는다(설계 P1-12, GPT 검수 GB5)
  assert.deepEqual([none.tone, none.word], ['idle', '폴더 없음']);
  const noneDone = buildOneclickCockpit({ now: CK_NOW, pcOn: true, pcAudit, inspect: inspectOk(CK_NOW, { pcHygiene: { secrets: { status: 'idle', reposChecked: 0, riskCount: 0, items: [] }, aiCaches: null } }), sweep: { phase: 'done', results: { pc: 'done' } } });
  assert.deepEqual([noneDone.rows[0].tone, noneDone.rows[0].word], ['idle', '폴더 없음']);
  assert.notEqual(noneDone.stage, '모두 최신');
  assert.equal(cockpitHygiene(inspectOk(CK_NOW, { pcHygiene: { secrets: { status: 'idle', reposChecked: 0, riskCount: 0, items: [] }, aiCaches: null } })).status, 'none');
  const unknown = row(inspectOk(CK_NOW, { pcHygiene: { secrets: { status: 'unknown', reposChecked: 0, failedRepos: 1, riskCount: 0, items: [], reason: 'GIT_MISSING' }, aiCaches: null } }));
  assert.deepEqual([unknown.tone, unknown.line.includes('비밀키 위생 확인 못함')], ['warn', true], '확인하지 못한 위생은 확인 필요다');
  // 한 번도 재지 않은 판(checkedAt 없음)은 아무 말도 더하지 않는다
  assert.equal(cockpitHygiene({ pcHygiene: { secrets: { status: 'idle' } }, checkedAt: { pcHygiene: null } }).status, 'unread');
  for (const r of [ok, risk, none, unknown]) assert.ok(!BANNED.test(r.line + r.aria), r.line);
});

test('점검실 03: 결제 실패, 끝나는 체험, 읽지 못한 영수증 줄은 한도가 넉넉해도 확인 필요이고, 결제 예정과 사라질 크레딧은 알림이다', async () => {
  const { buildOneclickCockpit, cockpitMoney } = await import('../renderer/solio-oneclick-hub.mjs');
  const subs = { rows: [ckWeekly('a', 'claude', 70)], check: { at: CK_NOW } };
  const day = t => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const ai = over => buildOneclickCockpit({ now: CK_NOW, subsOn: true, subs, ...over }).rows[2];
  assert.deepEqual([ai({}).tone, ai({}).word], ['ok', '양호']);
  const pastDue = ai({ billing: { ok: true, subscriptions: [{ service: 'Figma', status: 'past_due' }] } });
  assert.deepEqual([pastDue.tone, pastDue.word], ['warn', '결제 실패']);
  assert.match(pastDue.line, /결제 실패 1건/);
  const trial = ai({ billing: { ok: true, subscriptions: [{ service: 'Notion', status: 'trial', nextBillingDate: day(CK_NOW + 3 * 864e5) }, { service: 'X', status: 'trial', nextBillingDate: day(CK_NOW + 20 * 864e5) }] } });
  assert.deepEqual([trial.tone, trial.word], ['warn', '체험 종료']);
  assert.match(trial.line, /7일 안에 끝나는 체험 1건/, '20일 뒤 끝나는 체험은 세지 않는다');
  assert.match(ai({ billing: { ok: true, subscriptions: [{ status: 'trial_expired' }] } }).line, /체험이 끝난 구독 1건/);
  const pending = ai({ card: { ok: true, pending: 2, invalid: 0 } });
  assert.deepEqual([pending.tone, pending.line.includes('보류 거래 2건')], ['ok', true], '보류 거래는 알리되 경고는 아니다');
  const invalid = ai({ card: { ok: true, pending: 1, invalid: 1 } });
  assert.deepEqual([invalid.tone, invalid.word, invalid.line.includes('보류 거래 1건'), invalid.line.includes('명세와 영수증 오류 1건')], ['warn', '영수증 확인', true, true]);
  // 대조 보고서의 짝이 없는 영수증과 짝이 없는 카드 결제를 따로 센다(GPT 검수 GB1)
  const unmatched = ai({ card: { ok: true, pending: 0, invalid: 0, report: { unmatchedReceipts: 2, unmatchedStatements: 3 } } });
  assert.deepEqual([unmatched.tone, unmatched.line.includes('카드 명세에 없는 영수증 2건'), unmatched.line.includes('영수증이 없는 카드 결제 3건')], ['ok', true, true]);
  // 결제 비서의 이용 중 구독도 7일 안 결제로 세고, 구독 판과 겹치는 결제는 두 번 세지 않는다(GPT 검수 GB2)
  const active = cockpitMoney({ billing: { ok: true, subscriptions: [{ service: 'Figma', status: 'active', nextBillingDate: day(CK_NOW + 2 * 864e5) }, { service: 'Canva', status: 'active', nextBillingDate: day(CK_NOW + 30 * 864e5) }, { service: 'Old', status: 'canceled', nextBillingDate: day(CK_NOW + 1 * 864e5) }] }, now: CK_NOW });
  assert.deepEqual([active.soon, active.warn], [1, false]);
  assert.match(active.parts.join(), /7일 안 결제 1건/);
  // 실패한 판(ok:false)은 아무것도 세지 않는다
  assert.deepEqual(cockpitMoney({ billing: { ok: false, code: 'X' }, card: { ok: false } }).parts, []);
  // 7일 안 결제(결제일 넣은 구독)는 알림이다
  const billed = cockpitMoney({ subs: { rows: [{ id: 'm', service: 'claude', source: 'manual', kind: 'monthly', price: 20, currency: 'USD', billDay: new Date(CK_NOW + 2 * 864e5).getDate() }] }, now: CK_NOW });
  assert.deepEqual([billed.soon, billed.warn], [1, false]);
  assert.match(billed.parts.join(), /7일 안 결제 1건/);
  for (const r of [pastDue, trial, invalid, unmatched]) assert.ok(!BANNED.test(r.line + r.aria), r.line);
  // Gemini Flow는 가장 이른 계정 하나가 아니라 모든 Gemini 계정을 본다(GPT 검수 GB3)
  const flow = cockpitMoney({ subs: { rows: [
    { id: 'g1', service: 'gemini', source: 'manual', flowCredit: 0, flowCreditUntil: CK_NOW + 2 * 864e5 },
    { id: 'g2', service: 'gemini', source: 'manual', flowCredit: 300, flowCreditUntil: CK_NOW + 5 * 864e5 },
  ] }, now: CK_NOW });
  assert.ok(flow.fading.includes('Gemini Flow'), flow.fading.join());
  // GPT API 크레딧은 OpenAI API라 부른다(GPT 검수 GB4)
  const fs = await import('node:fs');
  const hubSrc = fs.readFileSync(new URL('../renderer/solio-oneclick-hub.mjs', import.meta.url), 'utf8');
  assert.match(hubSrc, /gpt: 'OpenAI API'/);
  assert.doesNotMatch(hubSrc, /Codex API/);
  // 점검실 콕핏도 사무실 최신화가 도는 동안 주 단추를 막는다(GPT 검수 GA10)
  assert.deepEqual(buildOneclickCockpit({ now: CK_NOW, otherRunning: 'office' }).cta, { label: 'AI 직원 최신화 중', busy: false, disabled: true });
});

test('점검실 04: AI 도구 다섯과 협업 흐름 경고를 합치고, 열린 계정은 협업 흐름으로, 일반 회원은 구독과 정산으로 간다(설계 0절 P1-11)', async () => {
  const { buildOneclickCockpit, cockpitRuntime, aiRuntimeBar } = await import('../renderer/solio-oneclick-hub.mjs');
  const rt = over => buildOneclickCockpit({ now: CK_NOW, subsOn: true, ...over }).rows[3];
  const fine = rt({ inspect: inspectOk(CK_NOW) });
  assert.deepEqual([fine.key, fine.tone, fine.word, fine.value, fine.unit], ['runtime', 'ok', '정상', '5/5', '정상']);
  assert.equal(fine.line, 'Claude, Codex, Gemini, Node.js, Git 정상');
  assert.match(fine.aria, /Claude 2\.1\.3 정상/, '낭독기는 판 번호까지 듣는다');
  assert.deepEqual(fine.open, { kind: 'room', key: 'subs' }, '협업 흐름을 열 수 없는 회원은 구독과 정산의 도구 줄로 간다');
  // 협업 흐름 지도가 서는 계정만 지도 탭으로 간다. 계기판만 있는 계정은 AI 도구 연결 상태 줄이 바로 보이는 구독과 정산으로 간다(GPT 검수 GA8 · GB13)
  assert.deepEqual(rt({ inspect: inspectOk(CK_NOW), workflowsOn: true, workflowsMapOn: true }).open, { kind: 'room', key: 'workflows', tab: 'map' });
  assert.deepEqual(rt({ inspect: inspectOk(CK_NOW), workflowsOn: true }).open, { kind: 'room', key: 'subs' });
  const tools = inspectOk(CK_NOW).aiRuntime.tools;
  const mixed = inspectOk(CK_NOW, { aiRuntime: { status: 'warn', tools: [{ ...tools[0], status: 'warn', authState: 'needs-login' }, { ...tools[1], status: 'missing', version: null }, { ...tools[2], status: 'unknown', version: null }, tools[3], tools[4]] } });
  const m = rt({ inspect: mixed });
  assert.deepEqual([m.tone, m.word, m.value, m.unit], ['warn', '설치 필요', '1', '개 미설치']);
  assert.equal(m.line, 'Codex 미설치, Claude 재로그인 필요, Gemini 확인 못함, 나머지 2개 정상');
  assert.deepEqual(aiRuntimeBar(mixed).items.map(i => [i.label, i.word]), [['Claude', '재로그인 필요'], ['Codex', '미설치'], ['Gemini', '확인 못함'], ['Node.js', '정상'], ['Git', '정상']]);
  // 협업 흐름: 작성과 1차 검수가 같은 회사면 경고, 예약 작업 가동 수도 말한다
  const map = { ok: true, nodes: [], warnings: [{ code: 'SAME_VENDOR_REVIEW', nodes: ['writer', 'reviewPrimary'] }, { code: 'UNCONNECTED_VENDOR', node: 'collect', model: 'x' }] };
  const flow = cockpitRuntime({ inspect: inspectOk(CK_NOW), workflowMap: map, workflowBoard: { ok: true, available: true, summary: { totalWorkflows: 6, activeWorkflows: 2 } } });
  assert.deepEqual([flow.tone, flow.word, flow.value, flow.unit], ['warn', '확인 필요', '2', '건 경고']);
  assert.match(flow.line, /작성과 1차 검수가 같은 회사 모델, 구독을 연결하지 않은 단계 1곳, 예약 작업 6개 가운데 2개 가동/);
  // 아무것도 읽지 않았으면 점검 전, 협업 흐름만 읽었으면 도구 확인 전으로 양호라 하지 않는다
  assert.deepEqual([rt({}).tone, rt({}).word], ['idle', '점검 전']);
  const mapOnly = cockpitRuntime({ workflowMap: { ok: true, nodes: [], warnings: [] } });
  assert.deepEqual([mapOnly.tone, mapOnly.word], ['idle', '점검 전']);
  // 찾았지만 답하지 않은 도구는 미설치가 아니라 확인 못함이다(설계 0절 P1-5)
  assert.equal(cockpitRuntime({ inspect: inspectOk(CK_NOW, { aiRuntime: { status: 'unknown', tools: tools.map(t => ({ ...t, status: 'unknown', version: null })) } }) }).word, '확인 못함');
  for (const r of [fine, m]) assert.ok(!BANNED.test(r.line + r.aria), r.line);
});

test('sweepProgress와 sweepStepKey: 분모는 그 회차의 steps이고, 지금 줄은 순번이 아니라 stepKey로 찾는다(설계 0절 P1-2)', async () => {
  const { sweepProgress, sweepStepKey, SWEEP_STEPS, OFFICE_SWEEP_STEPS } = await import('../renderer/solio-oneclick-hub.mjs');
  assert.deepEqual(OFFICE_SWEEP_STEPS, ['todo', 'sns', 'site', 'biz', 'rsi']);
  assert.equal(sweepProgress({ phase: 'running', steps: ['todo', 'site', 'biz'], results: { todo: 'done' } }), 1 / 3);
  assert.equal(sweepProgress({ phase: 'running', results: { todo: 'done', site: 'warn' } }, ['todo', 'site', 'biz']), 2 / 3);
  assert.equal(sweepProgress({ phase: 'running', results: { pc: 'done' } }), 1 / SWEEP_STEPS.length);
  assert.equal(sweepProgress({ phase: 'done', steps: ['todo'] }), 1);
  assert.equal(sweepStepKey({ phase: 'running', step: 0, stepKey: 'biz', steps: ['todo', 'site', 'biz'] }), 'biz', '순번이 어긋나도 열쇠가 먼저다');
  assert.equal(sweepStepKey({ phase: 'running', step: 1, steps: ['todo', 'site', 'biz'] }), 'site');
  assert.equal(sweepStepKey({ phase: 'running', stepKey: 'nope', step: 2 }, SWEEP_STEPS), 'ai', '모르는 열쇠면 순번으로 찾는다');
  assert.equal(sweepStepKey({ phase: 'done', stepKey: 'pc' }), null);
});

/* 사무실 원클릭 콕핏의 합성 판 */
const OFC_NOW = CK_NOW;
const snsRows = (...vals) => vals.map((val, i) => ({ key: 'a' + i, nm: '계정' + i, val, unread: 0, now: val === '건강하지 않음' ? 1 : 0, more: [] }));
const probeSnap = items => ({ ok: true, limit: 10, checkedAt: OFC_NOW - 2 * 60000, running: false, items });
const probeItem = (id, result) => ({ id, url: `https://${id}.example.com/`, label: id, result });

test('사무실 원클릭: 일반 회원은 일감, 내 사이트, 사업 조사 세 줄이고, 읽지 못한 판은 확인 중 · 등록 전 · 조사 전이며 모두 최신이라 하지 않는다', async () => {
  const { buildOfficeCockpit, OFFICE_COCKPIT_TITLE, OFFICE_CTA } = await import('../renderer/solio-oneclick-hub.mjs');
  const c = buildOfficeCockpit({ now: OFC_NOW });
  assert.deepEqual(c.rows.map(r => [r.no, r.key, r.title]), [['01', 'todo', OFFICE_COCKPIT_TITLE.todo], ['02', 'site', '내 사이트와 공개 링크'], ['03', 'biz', '사업과 실무 조사 최신화']]);
  assert.deepEqual(c.rows.map(r => [r.tone, r.word]), [['idle', '확인 중'], ['idle', '등록 전'], ['idle', '조사 전']], '등록 URL 0개, 미실행 조사관은 idle이다(설계 0절 P1-12)');
  assert.deepEqual([c.kind, c.steps, c.phase, c.percent, c.stage, c.warns], ['office', ['todo', 'site', 'biz'], 'idle', 0, '최신화 전', 0]);
  assert.equal(c.headline, '오늘 AI 직원 일을 한 번에 최신화합니다');
  assert.equal(c.lead, '일감과 고객 문의, 내 사이트, 사업 조사를 한 번에 다시 읽습니다.');
  assert.deepEqual(c.cta, { label: OFFICE_CTA.run, busy: false, disabled: false });
  assert.equal(OFFICE_CTA.run, 'AI 직원 일 한 번에 최신화');
  assert.deepEqual(c.rows.map(r => r.open), [{ kind: 'room', key: 'todo' }, { kind: 'room', key: 'visits' }, { kind: 'room', key: 'bizplan' }]);
  assert.deepEqual(c.links.map(l => l.key), ['bizplan', 'palette'], '사업계획서 바로가기는 늘 선다(GPT 검수 GB20)');
  assert.deepEqual(c.links[0], { key: 'bizplan', label: '사업계획서', run: { kind: 'room', key: 'bizplan' } });
  // 열린 운영 계정: SNS 상태와 시스템 건강이 더해져 다섯 줄, 방문자 분석을 보면 03 이름이 바뀐다
  const v = buildOfficeCockpit({ now: OFC_NOW, healthOn: true, rsiOn: true, visitsOn: true });
  assert.deepEqual(v.rows.map(r => [r.no, r.key]), [['01', 'todo'], ['02', 'sns'], ['03', 'site'], ['04', 'biz'], ['05', 'rsi']]);
  assert.equal(v.rows[2].title, '방문자와 내 사이트 생존');
  assert.deepEqual(v.rows.map(r => r.open.key || r.open.kind), ['todo', 'health', 'visits', 'bizplan', 'rsi']);
  for (const r of [...c.rows, ...v.rows]) for (const s of [r.title, r.line, r.word, r.aria]) assert.ok(!BANNED.test(s), s);
});

test('사무실 01 · 03: 일감과 고객 문의, 승인 대기, 답장 초안을 세고, 사이트 오류와 인증서 문제와 평균 응답을 말한다', async () => {
  const { buildOfficeCockpit } = await import('../renderer/solio-oneclick-hub.mjs');
  const load = { office: 'ok', backup: 'none', bizplan: 'ok', subs: 'ok' };
  const queue = [{ key: 'quote:q1', src: 'office' }, { key: 'ask:v1', src: 'office' }, { key: 'task:t1', src: 'office' }];
  const autoReply = [{ ok: true, drafts: [{ status: 'pending' }, { status: 'sent' }] }, { ok: false }];
  const c = buildOfficeCockpit({ now: OFC_NOW, todo: { queue, load }, autoReply,
    siteProbe: probeSnap([probeItem('shop', { status: 'ok', http: 200, ms: 180, sslDaysLeft: 80 }), probeItem('old', { status: 'error', reason: 'SSL_EXPIRED', reasonText: '인증서 만료' }), probeItem('cdn', { status: 'ok', http: 200, ms: 320 })]) });
  const [todo, site] = c.rows;
  assert.deepEqual([todo.tone, todo.word, todo.value, todo.unit], ['warn', '확인 필요', '4', '건']);
  assert.equal(todo.line, '대기 일감 3건, 고객 견적 문의 1건, 승인 대기 1건, 보내기 전 답장 초안 1건');
  // 답장 초안은 일감 대기열에 없어 수와 부서를 따로 준다. 오늘 목록이 이것으로 제 줄을 세운다. 부서를 모르거나 남은 초안이 없으면 주지 않는다(한 목록 설계 3-3 ①)
  const replies = over => buildOfficeCockpit({ now: OFC_NOW, todo: { queue, load }, autoReply, ...over }).rows[0].replies;
  assert.deepEqual([replies({ replyDept: 'd1' }), replies({}), replies({ replyDept: '' }), replies({ replyDept: 'd1', autoReply: [{ ok: true, drafts: [{ status: 'sent' }] }] })], [{ n: 1, deptId: 'd1' }, undefined, undefined, undefined]);
  // SSL 오류 주소는 접속 오류와 인증서 문제에 함께 세지 않고 인증서 만료로 말한다(F1)
  assert.deepEqual([site.tone, site.word, site.value, site.unit], ['warn', '인증서 만료', '2/3', '곳 정상']);
  assert.equal(site.line, '등록 주소 3곳, 인증서 문제 1곳, 평균 응답 250ms, 확인 2분 전');
  assert.doesNotMatch(site.line, /접속 오류/);
  // 일반 접속 오류와 SSL 오류가 함께 있으면 각각 한 번씩 세고, 상태 낱말은 접속 오류가 앞선다
  const both = buildOfficeCockpit({ now: OFC_NOW, siteProbe: probeSnap([probeItem('down', { status: 'error', reason: 'HTTP_500', http: 500 }), probeItem('old', { status: 'error', reason: 'SSL_EXPIRED' }), probeItem('shop', { status: 'ok', http: 200, ms: 100 })]) }).rows[1];
  assert.deepEqual([both.tone, both.word], ['warn', '접속 오류']);
  assert.equal(both.line, '등록 주소 3곳, 접속 오류 1곳, 인증서 문제 1곳, 평균 응답 100ms, 확인 2분 전');
  // 비밀이 담긴 주소는 접속 오류가 아니라 비밀 포함 주소로 따로 센다
  const secret = buildOfficeCockpit({ now: OFC_NOW, siteProbe: probeSnap([probeItem('key', { status: 'error', reason: 'SECRET_IN_URL' }), probeItem('shop', { status: 'ok', http: 200, ms: 100 })]) }).rows[1];
  assert.deepEqual([secret.tone, secret.word], ['warn', '비밀 주소 확인']);
  assert.equal(secret.line, '등록 주소 2곳, 비밀 포함 주소 1곳, 평균 응답 100ms, 확인 2분 전');
  // 인증서가 곧 끝나는 주소와 그 밖의 경고는 따로 센다
  const warnMix = buildOfficeCockpit({ now: OFC_NOW, siteProbe: probeSnap([probeItem('a', { status: 'warn', reason: 'SSL_SOON', sslDaysLeft: 5 }), probeItem('b', { status: 'warn', reason: 'SLOW' })]) }).rows[1];
  assert.deepEqual([warnMix.tone, warnMix.word], ['warn', '인증서 확인']);
  assert.equal(warnMix.line, '등록 주소 2곳, 인증서 문제 1곳, 확인할 곳 1곳, 확인 2분 전');
  // 인증서 경고 없이 비-SSL 경고만 있으면 인증서 확인이 아니라 확인 필요다(카본 A1)
  const slowOnly = buildOfficeCockpit({ now: OFC_NOW, siteProbe: probeSnap([probeItem('b', { status: 'warn', reason: 'SLOW' })]) }).rows[1];
  assert.deepEqual([slowOnly.tone, slowOnly.word], ['warn', '확인 필요']);
  assert.equal(slowOnly.line, '등록 주소 1곳, 확인할 곳 1곳, 확인 2분 전');
  // 다 처리했으면 모두 처리, 주소가 모두 정상이면 정상
  const calm = buildOfficeCockpit({ now: OFC_NOW, todo: { queue: [], load }, siteProbe: probeSnap([probeItem('shop', { status: 'ok', http: 200, ms: 90 })]) });
  assert.deepEqual(calm.rows.slice(0, 2).map(r => [r.tone, r.word]), [['ok', '모두 처리'], ['ok', '정상']]);
  // 일감을 불러오지 못했으면 확인 필요, 답을 기다리는 주소는 확인 전, 시간 안에 답이 없던 주소는 확인 못함이고 양호가 아니다
  assert.deepEqual([buildOfficeCockpit({ todo: { queue: [], load: { ...load, office: 'failed' } } }).rows[0].tone], ['warn']);
  assert.deepEqual(buildOfficeCockpit({ siteProbe: probeSnap([probeItem('a', null)]) }).rows[1].word, '확인 전');
  assert.deepEqual(buildOfficeCockpit({ siteProbe: probeSnap([probeItem('a', { status: 'unknown', reason: 'TIMEOUT' })]) }).rows[1].tone, 'idle');
  assert.deepEqual(buildOfficeCockpit({ siteProbe: { ...probeSnap([probeItem('a', null)]), running: true } }).rows[1].tone, 'run');
  // 방문자 숫자가 오래됐으면(볼 계정) 03은 확인 필요다
  const vis = buildOfficeCockpit({ visitsOn: true, visits: { visible: true, stale: true, problem: null }, siteProbe: probeSnap([]) }).rows[1];
  assert.deepEqual([vis.title, vis.tone, vis.line], ['방문자와 내 사이트 생존', 'warn', '방문자 숫자를 새로 모으지 못했습니다']);
});

test('사무실 02 · 04 · 05: SNS 상태, 사업 조사관 변동과 마감, 시스템 건강의 멈춤 · 끊김 · 결정 대기와 최신화 중', async () => {
  const { buildOfficeCockpit, officeResearch } = await import('../renderer/solio-oneclick-hub.mjs');
  const health = { visible: true, rows: snsRows('건강함', '지켜볼 것', '건강하지 않음'), stale: false, problem: null };
  const sns = buildOfficeCockpit({ healthOn: true, health }).rows[1];
  assert.deepEqual([sns.key, sns.tone, sns.word, sns.value, sns.unit], ['sns', 'warn', '확인 필요', '3', '개 계정']);
  assert.equal(sns.line, '진단한 계정 3개, 건강하지 않은 계정 1개, 지켜볼 계정 1개');
  assert.deepEqual(buildOfficeCockpit({ healthOn: true, health: { ...health, rows: snsRows('건강함') } }).rows[1].word, '건강');
  assert.deepEqual(buildOfficeCockpit({ healthOn: true, health: { ...health, stale: true } }).rows[1].word, '오래됨');
  const pending = buildOfficeCockpit({ healthOn: true, health, refreshing: { sns: true } }).rows[1];
  assert.deepEqual([pending.tone, pending.word], ['run', '최신화 중'], '시간 안에 끝나지 않은 진단은 최신화 중으로 남는다(설계 0절 P1-10)');
  // 04: 경쟁사 변동이 먼저, 그다음 마감 임박 공모전, 그다음 오픈소스 후보로 그 부서 화면을 연다
  const day = n => new Date(OFC_NOW + n * 864e5 + 9 * 3600e3).toISOString().slice(0, 10);
  const research = [
    { feature: 'competitors', deptId: 'dmk', snap: { ok: true, departmentId: 'dmk', read: { changes: [{}, {}] }, state: { unseen: ['x'] } } },
    { feature: 'contests', deptId: 'dpl', snap: { ok: true, departmentId: 'dpl', read: { picks: [{ id: 'p1', title: 'A', fit: 80, deadline: day(3) }, { id: 'p2', title: 'B', fit: 90, deadline: day(30) }, { id: 'p3', title: 'C', fit: 40, deadline: day(2) }] } } },
    { feature: 'oss', deptId: 'ddev', snap: { ok: true, departmentId: 'ddev', unseen: true, read: { fit: [{ id: 'gh:a' }, { id: 'gh:b' }] }, list: { hidden: ['gh:b'] } } },
  ];
  assert.deepEqual(officeResearch(research, OFC_NOW), { ran: true, notRan: 0, competitors: 2, competitorsDept: 'dmk', contests: 1, contestsDept: 'dpl', oss: 1, ossDept: 'ddev', failed: 0 });
  const biz = buildOfficeCockpit({ now: OFC_NOW, research, features: { competitors: 'dmk', contests: 'dpl', oss: 'ddev' } });
  const b = biz.rows.find(r => r.key === 'biz');
  assert.deepEqual([b.tone, b.word, b.value, b.unit], ['warn', '마감 임박', '4', '건 새 소식']);
  assert.equal(b.line, '경쟁사 변동 2건, 마감 7일 안 공모전 1건, 새 오픈소스 후보 1개');
  assert.deepEqual(b.open, { kind: 'office-feature', feature: 'competitors', deptId: 'dmk' });
  // 공모전 마감이 OFC_NOW 기준이라 now를 빼면 실제 날짜가 마감을 지난 날(12-10)부터 깨진다
  assert.deepEqual(buildOfficeCockpit({ now: OFC_NOW, research: research.slice(1) }).rows.find(r => r.key === 'biz').open, { kind: 'office-feature', feature: 'contests', deptId: 'dpl' });
  assert.deepEqual(buildOfficeCockpit({ now: OFC_NOW, research: research.slice(2) }).rows.find(r => r.key === 'biz').open, { kind: 'office-feature', feature: 'oss', deptId: 'ddev' });
  assert.deepEqual(biz.links.map(l => [l.key, l.label]), [['competitors', '경쟁사'], ['contests', '공모전 조사관'], ['oss', '오픈소스'], ['bizplan', '사업계획서'], ['palette', '모든 도구 찾기']]);
  // 조사 결과가 있고 변동이 없으면 최신, 심사 결과를 내지 못했으면 확인 필요
  const quiet = [{ feature: 'competitors', deptId: 'dmk', snap: { ok: true, departmentId: 'dmk', read: { changes: [] }, state: { unseen: [] } } }];
  assert.deepEqual(buildOfficeCockpit({ research: quiet }).rows.find(r => r.key === 'biz').word, '최신');
  // 열린 조사관 가운데 한 번도 돌리지 않은 곳이 남았으면 사업계획서 심사가 끝났어도 최신이 아니다(GPT 검수 GB7)
  const half = buildOfficeCockpit({ research: [...quiet, { feature: 'oss', deptId: 'ddev', snap: { ok: true, departmentId: 'ddev' } }] }).rows.find(r => r.key === 'biz');
  assert.deepEqual([half.tone, half.word], ['idle', '조사 전']);
  assert.match(half.line, /아직 돌리지 않은 조사관 1곳/);
  // 지켜볼 계정이 있으면 건강이 아니라 지켜볼 것이다(GPT 검수 GB6)
  const watchOnly = buildOfficeCockpit({ healthOn: true, health: { ...health, rows: snsRows('건강함', '지켜볼 것') } }).rows[1];
  assert.deepEqual([watchOnly.tone, watchOnly.word], ['warn', '지켜볼 것']);
  const failed = buildOfficeCockpit({ bizplan: { ok: true, notice: { code: 'JUDGES_FAILED' } } }).rows.find(r => r.key === 'biz');
  assert.deepEqual([failed.tone, failed.line], ['warn', '사업계획서 심사 결과를 내지 못했습니다']);
  // 05: 멈춤, 끊김, 결정 대기, 최신화 중
  const rsiView = { visible: true, stale: false, unchecked: false, problem: null, say: '자동 개선이 정상으로 돌고 있습니다.', rows: [{ key: 'proposals', unread: 0, more: [['acts', '', '결정'], ['acts', '', '결정']] }] };
  const rsi = over => buildOfficeCockpit({ rsiOn: true, rsi: rsiView, rsiRaw: { summary: { latest: { day: '2026-12-06' }, runs: [] } }, ...over }).rows.find(r => r.key === 'rsi');
  assert.deepEqual([rsi({}).tone, rsi({}).word, rsi({}).value, rsi({}).unit], ['warn', '결정 대기', '2', '건 결정 대기']);
  assert.equal(rsi({ rsiRaw: { summary: { off: true, latest: {} } } }).word, '멈춤');
  assert.equal(rsi({ rsiRaw: { summary: { latest: {}, runs: [{ 상태: '끊김' }] } } }).word, '끊김');
  assert.deepEqual([rsi({ rsi: { ...rsiView, rows: [] } }).tone, rsi({ rsi: { ...rsiView, rows: [] } }).word], ['ok', '건강']);
  assert.deepEqual([rsi({ refreshing: { rsi: true } }).tone, rsi({ refreshing: { rsi: true } }).word], ['run', '최신화 중']);
  for (const r of [sns, b, rsi({})]) assert.ok(!BANNED.test(r.line + r.aria), r.line);
});

test('사무실 원클릭의 회차: 보이는 줄만큼 고르게 차오르고, 도는 줄은 stepKey로 찾으며, 끝난 뒤 모두 최신은 모든 줄이 실제 양호일 때만이다', async () => {
  const { buildOfficeCockpit } = await import('../renderer/solio-oneclick-hub.mjs');
  const run = buildOfficeCockpit({ now: OFC_NOW, sweep: { phase: 'running', step: 1, stepKey: 'site', steps: ['todo', 'site', 'biz'], results: { todo: 'done' }, lastRunAt: null } });
  assert.deepEqual([run.phase, run.stepKey, run.step, run.percent, run.stage], ['running', 'site', 1, 33, '02 사이트 확인']);
  assert.deepEqual(run.rows.map(r => r.tone), ['idle', 'run', 'idle']);
  assert.equal(run.rows[1].word, '최신화 중');
  assert.deepEqual([run.headline, run.foot, run.cta.label, run.cta.disabled], ['AI 직원 일을 한 번에 최신화하고 있습니다', '내 사이트와 공개 링크가 살아 있는지 확인하고 있습니다', '최신화하는 중', true]);
  const load = { office: 'ok', bizplan: 'ok' };
  const calm = { now: OFC_NOW, todo: { queue: [], load }, siteProbe: probeSnap([probeItem('a', { status: 'ok', http: 200, ms: 10 })]), research: [{ feature: 'oss', deptId: 'd', snap: { ok: true, departmentId: 'd', read: { fit: [] } } }] };
  const done = buildOfficeCockpit({ ...calm, sweep: { phase: 'done', steps: ['todo', 'site', 'biz'], results: { todo: 'done', site: 'done', biz: 'done' }, lastRunAt: OFC_NOW - 60000 } });
  assert.deepEqual([done.percent, done.stage, done.headline, done.foot, done.cta.label], [100, '모두 최신', '모든 영역을 최신으로 확인했습니다', '마지막 최신화 1분 전', '다시 최신화하기']);
  const warn = buildOfficeCockpit({ ...calm, sweep: { phase: 'done', steps: ['todo', 'site', 'biz'], results: { todo: 'done', site: 'warn', biz: 'done' }, lastRunAt: OFC_NOW } });
  assert.deepEqual([warn.rows[1].tone, warn.rows[1].word, warn.stage, warn.headline], ['warn', '확인 필요', '최신화 완료', '확인이 필요한 영역이 1곳 남아 있습니다']);
  // 아직 최신화 중인 SNS 칸(refreshing)은 그 회차의 경고로 덮지 않는다
  const pend = buildOfficeCockpit({ healthOn: true, health: { visible: true, rows: snsRows('건강함') }, refreshing: { sns: true }, sweep: { phase: 'done', results: { sns: 'warn' }, lastRunAt: OFC_NOW } });
  assert.deepEqual([pend.rows[1].tone, pend.rows[1].word], ['run', '최신화 중']);
  // 아직 최신화 중인 줄이 남았으면 완료 문구를 쓰지 않는다(GPT 검수 GB8)
  assert.deepEqual([pend.stage, pend.headline], ['최신화 중', '일부 영역을 아직 최신화하고 있습니다']);
  // 다른 콕핏이 도는 중이면 주 단추를 막고 그 사실을 말한다(GPT 검수 GA10)
  assert.deepEqual(buildOfficeCockpit({ now: OFC_NOW, otherRunning: 'checkup' }).cta, { label: '점검실 점검 중', busy: false, disabled: true });
  // 처음 안내가 남은 회원에게는 맨 앞에 그 길이 선다
  assert.deepEqual(buildOfficeCockpit({ firstrunDue: true }).links[0], { key: 'firstrun', label: '처음 안내 시작하기', run: { kind: 'room', key: 'todo' } });
});

test('콕핏 화면: 줄 수에 맞춰 눈의 높이를 나누고, 사무실 콕핏의 주 단추는 kind office를 보내며, 콕핏이 바뀌면 원호를 거꾸로 내리지 않는다', async () => {
  const { createMiniWindow } = await import('./fixtures/mini-dom.mjs');
  const { window, document } = createMiniWindow();
  const { createOneclickCockpitView, eyeLookFor, EYE_LOOK, dialOffset } = await import('../renderer/solio-oneclick-cockpit-view.mjs');
  const { buildOfficeCockpit, buildOneclickCockpit } = await import('../renderer/solio-oneclick-hub.mjs');
  assert.deepEqual([eyeLookFor(0, 3)[1], eyeLookFor(2, 3)[1], eyeLookFor(1, 3)[1]], [-0.22, 0.24, 0.01], '첫 줄 -0.22, 끝 줄 +0.24, 가운데는 고르게 나눈다');
  assert.equal(EYE_LOOK.rows.length, 5);
  assert.deepEqual(EYE_LOOK.rows[0], eyeLookFor(0, 5));
  const host = document.createElement('section');
  document.body.append(host);
  const sent = [];
  const v = createOneclickCockpitView(host, p => sent.push(p), document, { reduced: () => true });
  v.render(buildOfficeCockpit({ now: OFC_NOW, sweep: { phase: 'running', step: 0, stepKey: 'biz', steps: ['todo', 'site', 'biz'], results: { todo: 'done', site: 'done' } } }));
  assert.equal(host.querySelector('[data-ck]').dataset.kind, 'office');
  assert.equal(host.querySelector('#orb-ck-areas-h').textContent, '함께 점검하는 영역', '두 콕핏 모두 같은 제목을 쓴다(GPT 검수 GA14)');
  assert.ok(host.querySelector('[data-ck-open="biz"]').classList.contains('now'), '순번(step 0)이 아니라 stepKey(biz)의 줄이 빛난다');
  assert.ok(!host.querySelector('[data-ck-open="todo"]').classList.contains('now'));
  assert.equal(host.querySelector('[data-ck-orb]').style.getPropertyValue('--ey'), String(eyeLookFor(2, 3)[1]), '눈이 셋째 줄을 본다');
  v.render(buildOfficeCockpit({ now: OFC_NOW }));
  host.querySelector('[data-ck-run]').click();
  host.querySelector('[data-ck-open="site"]').click();
  assert.deepEqual(sent, [{ act: 'sweep', kind: 'office' }, { act: 'run', run: { kind: 'room', key: 'visits' } }]);
  // 점검실 콕핏으로 바뀌면 그 진행에서 바로 시작한다
  v.render(buildOneclickCockpit({ now: OFC_NOW, sweep: { phase: 'running', step: 1, results: { pc: 'done' } } }));
  assert.equal(host.querySelector('[data-ck]').dataset.kind, 'checkup');
  assert.equal(host.querySelector('#orb-ck-areas-h').textContent, '함께 점검하는 영역');
  assert.equal(host.querySelector('.ck-arc').getAttribute('stroke-dashoffset'), dialOffset(0.2).toFixed(2));
  assert.equal(host.querySelectorAll('[data-ck-open]').length, 5);
  // 줄의 글이 같아도 누를 대상(부서)만 바뀌면 새 대상으로 연다(GPT 검수 GA7)
  const rowScene = deptId => ({ visible: true, kind: 'office', phase: 'idle', progress: 0, percent: 0, stage: '', headline: '', lead: '', foot: '', cta: { label: '최신화하기' }, links: [],
    rows: [{ key: 'biz', no: '04', title: '사업과 실무 조사', tone: 'idle', word: '조사 전', line: '', open: { kind: 'room', room: 'competitors', deptId } }] });
  sent.length = 0;
  v.render(rowScene('d1'));
  v.render(rowScene('d2'));
  host.querySelector('[data-ck-open="biz"]').click();
  assert.deepEqual(sent, [{ act: 'run', run: { kind: 'room', room: 'competitors', deptId: 'd2' } }]);
  v.dispose();
  assert.deepEqual(window.__errors || [], []);
});

/* GPT 2차 재검수 GA7: 사이트 목록 손상(BROKEN)은 「등록 전」이나 「정상」이 아니라 「목록 손상」 경고다 */
test('GA7: a broken site list shows 목록 손상 in the office cockpit, never 등록 전 or 정상', async () => {
  const { buildOfficeCockpit } = await import('../renderer/solio-oneclick-hub.mjs');
  for (const siteProbe of [{ ok: false, code: 'BROKEN', broken: true, limit: 10, items: [] }, { ok: false, code: 'BROKEN' }, { ok: true, broken: true, items: [] }]) {
    const row = buildOfficeCockpit({ now: OFC_NOW, siteProbe }).rows.find(r => r.key === 'site');
    assert.deepEqual([row.tone, row.word], ['warn', '목록 손상'], JSON.stringify(siteProbe));
    assert.match(row.line, /^저장한 주소 목록이 손상되어 불러오지 못했습니다/);
    assert.ok(!/[·—]|Claude Code/.test(row.line + row.word), row.line);
  }
  const fresh = buildOfficeCockpit({ now: OFC_NOW, siteProbe: { ok: true, limit: 10, items: [] } }).rows.find(r => r.key === 'site');
  assert.equal(fresh.word, '등록 전', 'an empty but healthy list is still 등록 전');
});

test('F5: 콕핏 첫 렌더의 아래 한 줄은 떠오름 없이 바로 보이고, 문장이 바뀔 때만 떠오른다', async () => {
  const { createMiniWindow } = await import('./fixtures/mini-dom.mjs');
  const { document } = createMiniWindow();
  const { createOneclickCockpitView } = await import('../renderer/solio-oneclick-cockpit-view.mjs');
  const { buildOneclickCockpit } = await import('../renderer/solio-oneclick-hub.mjs');
  const host = document.createElement('section');
  document.body.append(host);
  const v = createOneclickCockpitView(host, () => {}, document, { reduced: () => false });
  const footText = host.querySelector('.ck-foot-t');
  let calls = 0;
  footText.animate = () => { calls += 1; return { finished: Promise.resolve(), cancel() {}, finish() {} }; };
  const first = buildOneclickCockpit({ now: CK_NOW });
  assert.ok(first.foot, '첫 장면에도 아래 한 줄이 있다');
  v.render(first);
  assert.equal(footText.textContent, first.foot);
  assert.equal(calls, 0, '첫 렌더는 떠오르지 않는다');
  assert.equal(String(footText.style.opacity), '1', '첫 렌더는 바로 또렷하다');
  v.render(first);
  assert.equal(calls, 0, '같은 문장이면 다시 떠오르지 않는다');
  v.render({ ...first, foot: first.foot + ' 다른 문장' });
  assert.equal(calls, 1, '문장이 바뀔 때만 떠오른다');
  const css = fs.readFileSync(new URL('../renderer/solio-oneclick-hub.css', import.meta.url), 'utf8');
  assert.match(css, /\.room-oneclick\{[^}]*--ck-faint:rgba\(243,241,236,\.62\)/);
});

test('Fable solio-unified-update-v4-20261207 F4: cockpit 05 and the one-click board 04 say the same update words in all four cases, without 「·」 or 「—」', async () => {
  const { buildOneclickCockpit } = await import('../renderer/solio-oneclick-hub.mjs');
  const { oneClickBoard } = await import('../renderer/solio-backup-model.mjs');
  const raw = feed => ({ ok: true, available: true, engine: { installed: true, version: '1.4.0' }, feed: { state: 'available', version: feed }, update: { available: null, current: '1.4.0', phase: 'idle' } });
  const hubLine = (update, feed) => buildOneclickCockpit({ now: CK_NOW, backupOn: true, update, backupRaw: raw(feed) }).rows.find(x => x.key === 'update').line;
  const boardLine = (app, feed) => oneClickBoard({ ...raw(feed), view: 'status', status: { engine: '1.4.0', state: 'safe', attention: [], job: null }, oneclick: null, space: null, app }, CK_NOW).steps.find(x => x.k === 'update').mid;
  const cases = [
    [{ state: 'available', currentVersion: '0.6.2', latestVersion: '0.6.3' }, { state: 'available', current: '0.6.2', latest: '0.6.3' }, '1.5.0', '새 업데이트가 있습니다 (솔리오 0.6.3, 자동 백업 1.5.0, 설정에서 한 번에 설치)'],
    [{ state: 'available', currentVersion: '0.6.2', latestVersion: '0.6.3' }, { state: 'available', current: '0.6.2', latest: '0.6.3' }, '1.4.0', '새 업데이트가 있습니다 (솔리오 0.6.3, 설정에서 업데이트)'],
    [{ state: 'current', currentVersion: '0.6.2' }, { state: 'current', current: '0.6.2', latest: '0.6.2' }, '1.5.0', '새 업데이트가 있습니다 (자동 백업 1.5.0, 설정에서 업데이트)'],
    [{ state: 'current', currentVersion: '0.6.2' }, { state: 'current', current: '0.6.2', latest: '0.6.2' }, '1.4.0', '솔리오 0.6.2 최신 (자동 백업 1.4.0 포함)'],
  ];
  for (const [update, app, feed, want] of cases) {
    assert.equal(hubLine(update, feed), want, `cockpit 05: ${want}`);
    assert.equal(boardLine(app, feed), want, `board 04: ${want}`);
    assert.doesNotMatch(want, /[·—]/);
  }
});

test('command palette: SYNK Calm stands in 사무실 between 커뮤니티 and 설정, only on a PC with the Calm window bridge (2026-12-08, 12-13 메뉴 정리, 12-17 사무실)', () => {
  assert.equal(buildCommandPalette({ every: true }).items.some(i => i.id === 'calm'), false, 'Calm 창 다리가 없으면 줄이 없다');
  const all = buildCommandPalette({ calmOn: true, communityOn: true, every: true });
  const calm = all.items.find(i => i.id === 'calm');
  assert.deepEqual([calm.section, calm.label, calm.hint, calm.run], ['사무실', 'SYNK Calm', '숨 곡선과 섞어 들려주는 소리', { kind: 'calm' }]);
  // 입구 문구는 효과를 단정하지 않는다(2026-12-18, Calm 앱 소개서 「약속하지 않는 것」)
  assert.doesNotMatch(calm.hint, /식히|식혀|식힙|가라앉|되돌|효과|개선|입증|유도|촉진|치료|진단|과학적 근거/);
  assert.deepEqual(all.items.map(i => i.id).slice(-4), ['more:community', 'calm', 'account', 'theme']);
  assert.doesNotMatch(calm.label + calm.hint, /[·—]|해요|드려요/);
  for (const query of ['calm', 'Calm', '명상', '호흡', '쉼', '수면']) assert.equal(buildCommandPalette({ query, calmOn: true }).items[0]?.id, 'calm', query);
  // 증상 이름으로는 Calm을 찾지 않는다(2026-12-18): Calm은 증상을 다루겠다고 약속하지 않는다(앱 소개서 「약속하지 않는 것」)
  for (const query of ['두통', '피로']) assert.equal(buildCommandPalette({ query, calmOn: true }).items.some(i => i.id === 'calm'), false, query);
  // 얼굴 화면이 방 장면의 calmOn을 팔레트까지 그대로 넘기고, 찾기 화면은 받은 모델을 통째로 넘긴다
  assert.ok(fs.readFileSync(new URL('../renderer/orb-face-view.mjs', import.meta.url), 'utf8').includes('calmOn: ocRoom?.calmOn === true'));
  assert.ok(fs.readFileSync(new URL('../renderer/solio-oneclick-hub-view.mjs', import.meta.url), 'utf8').includes('buildCommandPalette({ ...m, query: input.value'));
});


test('command palette view: a fresh open sets data-cmdk-enter for 300ms only, never again while open, never when motion is reduced, and close and dispose clear it at once (2026-12-15 1px 결)', async t => {
  const { createCommandPaletteView } = await import('../renderer/solio-oneclick-hub-view.mjs');
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { doc, el, dispatch } = fakeDom();
  const host = el('div');
  doc.body.append(host);
  const pk = createCommandPaletteView(host, { doc, model: () => ({ theme: 'light' }) });
  const input = host.children[0].children[0].children[0];
  assert.equal(input.dataset.cmdkInput, '');
  // 새로 열리면 세우고, 300ms 뒤 스스로 지운다
  pk.open();
  assert.equal(host.dataset.cmdkEnter, '1');
  t.mock.timers.tick(299);
  assert.equal(host.dataset.cmdkEnter, '1');
  t.mock.timers.tick(1);
  assert.equal(host.dataset.cmdkEnter, undefined);
  // 이미 열린 동안 다시 열기, 다시 거르기, 타이핑은 세우지 않는다(목록 깜빡임 없음)
  pk.open();
  assert.equal(host.dataset.cmdkEnter, undefined);
  pk.refresh();
  assert.equal(host.dataset.cmdkEnter, undefined);
  input.value = '백업';
  dispatch(input, 'input');
  assert.equal(host.dataset.cmdkEnter, undefined);
  t.mock.timers.tick(1000);
  assert.equal(host.dataset.cmdkEnter, undefined);
  // 닫으면 남은 타이머와 표시를 바로 지운다
  pk.close();
  pk.open();
  assert.equal(host.dataset.cmdkEnter, '1');
  pk.close();
  assert.equal(host.dataset.cmdkEnter, undefined);
  host.dataset.cmdkEnter = 'probe';
  t.mock.timers.tick(1000);
  assert.equal(host.dataset.cmdkEnter, 'probe', 'no stale timer fires after close');
  delete host.dataset.cmdkEnter;
  // 열림 결이 끝나기 전(300ms 안)에 타이핑하거나 모델이 늦게 와 다시 그리면 바로 거두고, 남은 타이머도 다시 켜지 않는다(카본 A2)
  pk.open();
  assert.equal(host.dataset.cmdkEnter, '1');
  t.mock.timers.tick(50);
  input.value = '백';
  dispatch(input, 'input');
  assert.equal(host.dataset.cmdkEnter, undefined, 'typing right after open clears the entry mark');
  host.dataset.cmdkEnter = 'probe';
  t.mock.timers.tick(1000);
  assert.equal(host.dataset.cmdkEnter, 'probe', 'no stale timer fires after input');
  delete host.dataset.cmdkEnter;
  pk.close();
  pk.open();
  assert.equal(host.dataset.cmdkEnter, '1');
  t.mock.timers.tick(120);
  pk.refresh();
  assert.equal(host.dataset.cmdkEnter, undefined, 'an async refresh right after open clears the entry mark');
  host.dataset.cmdkEnter = 'probe';
  t.mock.timers.tick(1000);
  assert.equal(host.dataset.cmdkEnter, 'probe', 'no stale timer fires after refresh');
  delete host.dataset.cmdkEnter;
  pk.close();
  // 거둘 때도 바로 지운다
  pk.open();
  assert.equal(host.dataset.cmdkEnter, '1');
  pk.dispose();
  assert.equal(host.dataset.cmdkEnter, undefined);
  host.dataset.cmdkEnter = 'probe';
  t.mock.timers.tick(1000);
  assert.equal(host.dataset.cmdkEnter, 'probe', 'no stale timer fires after dispose');
  // 움직임을 줄이면 세우지 않고, reduced가 던져도 열린다
  const host2 = el('div');
  doc.body.append(host2);
  const pk2 = createCommandPaletteView(host2, { doc, model: () => ({ theme: 'light' }), reduced: () => true });
  assert.equal(pk2.open(), true);
  assert.equal(host2.dataset.cmdkEnter, undefined);
  pk2.dispose();
  const host3 = el('div');
  doc.body.append(host3);
  const pk3 = createCommandPaletteView(host3, { doc, model: () => ({ theme: 'light' }), reduced: () => { throw new Error('x'); } });
  assert.equal(pk3.open(), true);
  assert.equal(host3.dataset.cmdkEnter, '1');
  pk3.dispose();
  assert.equal(host3.dataset.cmdkEnter, undefined);
});

/* ── 점검 줄의 조건 표(docs/SHIFT/솔리오_오늘_한목록_구현설계_20261215.md 3-3절 ①): why 칸으로 지은 글이 지금 줄과 같고, 남은 칸으로 줄을 다시 짓는다 ── */
const whyPlain = why => why.map(w => w.text).filter(Boolean).join(', ');
const whyDrop = (why, out) => why.filter(w => !out(w));

test('조건 표 03: 재로그인과 못 읽음은 계정마다 한 칸이고, 칸으로 지은 글이 지금 줄이며, 일감이 선 계정의 칸을 빼면 남은 조건으로 줄을 다시 짓는다', async () => {
  const { buildOneclickCockpit, whyLine, whyWord } = await import('../renderer/solio-oneclick-hub.mjs');
  const login = (id, service) => ({ id, service, source: 'auto', kind: 'weekly', state: 'needs-login' });
  const rows = [ckWeekly('c1', 'claude', 5), ckWeekly('c2', 'claude', 80), login('g1', 'gpt'), login('m1', 'gemini'), login('m2', 'gemini'),
    { id: 'h1', service: 'higgsfield', source: 'auto', kind: 'credit', state: 'error' }];
  const ai = (over = {}) => buildOneclickCockpit({ now: CK_NOW, subsOn: true, subs: { rows, check: { at: CK_NOW - 5 * 60000 } }, ...over }).rows.find(r => r.key === 'ai');
  const r = ai();
  assert.deepEqual([r.tone, r.word, r.line], ['warn', '재로그인', 'Claude, Codex, Gemini, Higgsfield 연결, Codex, Gemini 다시 로그인 필요, Claude 계정 2개 중 최저 5%, 확인 5분 전']);
  assert.deepEqual(r.why.map(w => [w.c, w.svc ?? '', w.text, w.info === true]), [
    ['linked', '', 'Claude, Codex, Gemini, Higgsfield 연결', true],
    ['relogin', 'g1', 'Codex 다시 로그인 필요', false], ['relogin', 'm1', 'Gemini 다시 로그인 필요', false], ['relogin', 'm2', 'Gemini 다시 로그인 필요', false],
    ['low', '', 'Claude 계정 2개 중 최저 5%', false], ['error', 'h1', '', false], ['checked', '', '확인 5분 전', true]]);
  assert.deepEqual([whyLine('ai', r.why), whyWord('ai', r.why)], [r.line, r.word]);
  // 같은 서비스의 두 계정 가운데 한 계정만 일감이 서 있으면 그 서비스는 줄에 남는다
  assert.equal(whyLine('ai', whyDrop(r.why, w => w.svc === 'm1')), r.line);
  assert.equal(whyLine('ai', whyDrop(r.why, w => w.svc === 'g1' || w.svc === 'm1')), 'Claude, Codex, Gemini, Higgsfield 연결, Gemini 다시 로그인 필요, Claude 계정 2개 중 최저 5%, 확인 5분 전');
  const noLogin = whyDrop(r.why, w => w.c === 'relogin');
  assert.deepEqual([whyLine('ai', noLogin), whyWord('ai', noLogin)], ['Claude, Codex, Gemini, Higgsfield 연결, Claude 계정 2개 중 최저 5%, 확인 5분 전', '한도 적음']);
  const onlyErr = whyDrop(noLogin, w => w.c === 'low');
  assert.deepEqual([whyLine('ai', onlyErr), whyWord('ai', onlyErr)], ['Claude, Codex, Gemini, Higgsfield 연결, 확인 5분 전', '확인 필요']);
  // 경고 조건이 모두 빠지고 알림 조각만 남으면 줄을 세우지 않는다
  assert.deepEqual([whyLine('ai', whyDrop(r.why, w => !w.info)), whyWord('ai', whyDrop(r.why, w => !w.info)), whyLine('ai', []), whyLine('ai', null)], ['', '', '', '']);
  // 사용량을 6시간 넘게 못 읽었으면 확인 시각이 「다시 읽기」 조건(unread)이 되어 다른 조건이 다 빠져도 남는다
  const stale = ai({ subs: { rows, check: { at: CK_NOW - 7 * 3600e3 } } });
  assert.deepEqual(stale.why.at(-1), { c: 'unread', text: '확인 7시간 전', word: '확인 필요' });
  const staleLeft = whyDrop(stale.why, w => ['relogin', 'low', 'error'].includes(w.c));
  assert.deepEqual([whyLine('ai', staleLeft), whyWord('ai', staleLeft)], ['Claude, Codex, Gemini, Higgsfield 연결, 확인 7시간 전', '확인 필요']);
  // 다시 읽기가 실패했으면 방금 읽었어도 같다. 구독 다리가 없는 판(subsLive false)에는 다시 읽기가 없으니 알림 조각이다
  assert.deepEqual(ai({ rereadFailed: true }).why.at(-1), { c: 'unread', text: '확인 5분 전', word: '확인 필요' });
  // 확인 때가 지금보다 1분 넘게 뒤(PC 시계를 뒤로 돌림)면 「확인 방금」이라 하지 않는다. 다시 읽기가 실패했으면 빈 글의 「확인 필요」 칸만 선다.
  // 1분 안의 어긋남은 그대로 「확인 방금」이다(0.6.5 검수 후속, 계정 줄과 같은 readAhead)
  const ahead = ai({ subs: { rows, check: { at: CK_NOW + 3 * 60000 } } });
  assert.ok(!ahead.why.some(w => w.c === 'checked' || w.c === 'unread') && !ahead.line.includes('확인 방금'), JSON.stringify(ahead.why));
  assert.deepEqual(ai({ rereadFailed: true, subs: { rows, check: { at: CK_NOW + 3 * 60000 } } }).why.at(-1), { c: 'unread', text: '', word: '확인 필요' });
  assert.deepEqual(ai({ subs: { rows, check: { at: CK_NOW + 30e3 } } }).why.at(-1), { c: 'checked', text: '확인 방금', info: true });
  assert.equal(ai({ subsLive: false, subs: { rows, check: { at: CK_NOW - 7 * 3600e3 } } }).why.at(-1).c, 'checked');
  for (const w of [...r.why, ...stale.why]) assert.ok(!BANNED.test(w.text + (w.word || '')), w.text);
});

test('조건 표 03: 곧 바닥남, 결제와 정산, 구독 자료 못 읽음, 회차 경고도 칸으로 지은 글이 지금 줄과 같고, 경고가 아닌 줄은 빈 배열이다', async () => {
  const { buildOneclickCockpit, whyLine, whyWord } = await import('../renderer/solio-oneclick-hub.mjs');
  const ai = over => buildOneclickCockpit({ now: CK_NOW, subsOn: true, ...over }).rows.find(r => r.key === 'ai');
  const fast = ai({ subs: { rows: [{ ...ckWeekly('a', 'claude', 12), plan: 'pro', live: { readAt: CK_NOW - 60000, weekly: { usedPercent: 88, resetsAt: CK_NOW + 3 * 86400e3 } } },
    { id: 'g1', service: 'gpt', source: 'auto', kind: 'weekly', state: 'needs-login' }], check: { at: CK_NOW }, usage: { accounts: { a: { rate3: 20 } } } } });
  assert.equal(fast.line, 'Claude, Codex 연결, Codex 다시 로그인 필요, Claude 곧 바닥남, 확인 방금');
  assert.deepEqual(fast.why.map(w => w.c), ['linked', 'relogin', 'depleting', 'checked']);
  const fastLeft = whyDrop(fast.why, w => w.c === 'relogin');
  assert.deepEqual([whyLine('ai', fastLeft), whyWord('ai', fastLeft)], ['Claude, Codex 연결, Claude 곧 바닥남, 확인 방금', '곧 소진']);
  const subs = { rows: [ckWeekly('a', 'claude', 70)], check: { at: CK_NOW - 60000 } };
  const money = ai({ subs, billing: { ok: true, subscriptions: [{ service: 'Figma', status: 'past_due' }] }, card: { ok: true, pending: 1, invalid: 1 } });
  assert.deepEqual([money.word, money.line], ['결제 실패', 'Claude 연결, 결제 실패 1건, 보류 거래 1건, 명세와 영수증 오류 1건, 확인 1분 전']);
  assert.deepEqual(money.why.map(w => [w.c, w.info === true]), [['linked', true], ['money', false], ['bill', true], ['money', false], ['checked', true]]);
  assert.equal(whyWord('ai', whyDrop(money.why, w => w.text === '결제 실패 1건')), '영수증 확인');
  const failed = ai({ subsError: true });
  assert.deepEqual(failed.why.map(w => w.c), ['subs', 'unread']);
  const swept = ai({ subs, sweep: { phase: 'done', results: { ai: 'warn' }, lastRunAt: CK_NOW } });
  assert.deepEqual([swept.tone, swept.why.map(w => w.c)], ['warn', ['linked', 'checked', 'sweep']]);
  // 같은 이름의 칸이 하나뿐이면 글 조각을 그대로 이은 것도 줄이다
  for (const x of [fast, money, failed, swept]) {
    assert.equal(x.tone, 'warn');
    assert.deepEqual([whyLine('ai', x.why), whyPlain(x.why), whyWord('ai', x.why)], [x.line, x.line, x.word], x.line);
  }
  // 경고가 아닌 03 줄은 빈 배열이고, 조건 표는 03 줄에만 있다
  const calm = buildOneclickCockpit({ now: CK_NOW, subsOn: true, subs: { rows: [ckWeekly('a', 'claude', 70)], check: { at: CK_NOW } } });
  assert.deepEqual(calm.rows.map(x => [x.key, x.tone === 'warn' ? 'warn' : '', x.why]), [['pc', '', undefined], ['backup', '', undefined], ['ai', '', []], ['runtime', '', undefined], ['update', '', undefined]]);
  assert.deepEqual(ai({ subs, rereadFailed: true }).why, [], '경고가 아닌 줄은 다시 읽기 조건이 있어도 빈 배열이다');
  assert.deepEqual(ai({ subs, sweep: { phase: 'running', step: 2, stepKey: 'ai', results: {} } }).why, [], '점검 중인 줄도 빈 배열이다');
});

test('조건 표 04: 실제 부서의 소식은 조사관마다 한 칸이고, 같은 일을 말하는 일감 카드의 열쇠 앞머리를 단다. 다시 조사하는 동안은 멈춘 조사가 아니다', async () => {
  const { buildOfficeCockpit } = await import('../renderer/solio-oneclick-hub.mjs');
  const { ossTodoItems } = await import('../renderer/office-oss-model.mjs');
  const { competitorsTodoItems } = await import('../renderer/office-competitors-model.mjs');
  const at = OFC_NOW - 3600e3, about = { work: '반찬 가게', make: '', tools: '' };
  const oss = (departmentId, more) => ({ ok: true, feature: 'oss', departmentId, progress: null, list: { about, hidden: [] }, read: null, last: null, ...more });
  const shop = (departmentId, more) => ({ ok: true, departmentId, list: { pages: [] }, reads: ['r1'], read: { readAt: new Date(at).toISOString(), changes: [{}, {}] }, state: { unseen: ['x'] }, ...more });
  const research = [
    { feature: 'competitors', deptId: 'dm1', snap: shop('dm1') }, { feature: 'competitors', deptId: 'dm2', snap: shop('dm2', { broken: true }) },
    { feature: 'oss', deptId: 'd1', snap: oss('d1', { last: { id: 'l1', status: 'failed', reason: 'TIMEOUT', at } }) },
    { feature: 'oss', deptId: 'd2', snap: oss('d2', { list: { about: {}, hidden: [] }, last: { id: 'l2', status: 'failed', reason: 'ABOUT_EMPTY', at } }) },
    { feature: 'oss', deptId: 'd3', snap: oss('d3', { broken: true }) },
    { feature: 'oss', deptId: 'd4', snap: oss('d4', { progress: { part: 1, total: 5 }, last: { id: 'l4', status: 'failed', reason: 'TIMEOUT', at } }) },
    { feature: 'contests', deptId: 'dpl', snap: { ok: true, departmentId: 'dpl', last: { status: 'failed' } } },
  ];
  const b = buildOfficeCockpit({ now: OFC_NOW, research }).rows.find(r => r.key === 'biz');
  assert.deepEqual(b.why.filter(w => !w.info).map(w => [w.c, w.from, w.n, w.card]), [['competitors', 'dept', 2, 'competitors:dm1:read:'], ['failed', 'dept', 1, 'competitors:dm2:broken'], ['failed', 'dept', 1, 'oss:d1:fail:'],
    ['failed', 'dept', 1, 'oss:d2:about'], ['failed', 'dept', 1, 'oss:d3:broken'], ['failed', 'dept', 1, undefined]]);
  assert.match(b.line, /^경쟁사 변동 2건, 멈춘 조사 5곳/, '같은 조건의 칸은 한 조각으로 합쳐 말한다');
  // 앞머리마다 실제 카드가 하나씩 있다
  const cards = research.flatMap(r => (r.feature === 'oss' ? ossTodoItems(r.snap, OFC_NOW) : r.feature === 'competitors' ? competitorsTodoItems(r.snap, OFC_NOW) : [])).map(c => c.key);
  for (const w of b.why.filter(x => x.card)) assert.equal(cards.filter(k => k.startsWith(w.card)).length, 1, `${w.card} ${cards}`);
});

test('조건 표 04: 조사 소식은 솔리오 자리와 부서로 칸을 나누고, 솔리오 자리의 공모전과 경쟁사, 처음 설정을 빼면 부서 소식만으로 줄을 다시 짓는다', async () => {
  const { buildOfficeCockpit, officeResearch, whyLine, whyWord } = await import('../renderer/solio-oneclick-hub.mjs');
  const { SOLIO_SEAT } = await import('../renderer/solio-places.mjs');
  const day = n => new Date(OFC_NOW + n * 864e5 + 9 * 3600e3).toISOString().slice(0, 10);
  const research = [
    { feature: 'competitors', deptId: SOLIO_SEAT, snap: { ok: true, departmentId: SOLIO_SEAT, read: { changes: [{}, {}] }, state: { unseen: ['x'] } } },
    { feature: 'competitors', deptId: 'dmk', snap: { ok: true, departmentId: 'dmk', read: { changes: [{}] }, state: { unseen: ['y'] } } },
    { feature: 'contests', deptId: SOLIO_SEAT, snap: { ok: true, departmentId: SOLIO_SEAT, read: { picks: [{ id: 'p1', title: 'A', fit: 80, deadline: day(3) }] } } },
    { feature: 'oss', deptId: 'ddev', snap: { ok: true, departmentId: 'ddev' } },
    { feature: 'contests', deptId: 'dpl', snap: { ok: true, departmentId: 'dpl', broken: true } },
  ];
  const office = buildOfficeCockpit({ now: OFC_NOW, research });
  const b = office.rows.find(r => r.key === 'biz');
  assert.deepEqual([b.tone, b.word, b.value, b.line], ['warn', '마감 임박', '4', '경쟁사 변동 3건, 마감 7일 안 공모전 1건, 멈춘 조사 1곳, 아직 돌리지 않은 조사관 1곳']);
  assert.deepEqual(b.why.map(w => [w.c, w.from, w.n, w.text, w.info === true]), [
    ['competitors', 'solio', 2, '경쟁사 변동 2건', false], ['competitors', 'dept', 1, '경쟁사 변동 1건', false], ['contests', 'solio', 1, '마감 7일 안 공모전 1건', false],
    ['failed', 'dept', 1, '멈춘 조사 1곳', false], ['notRan', 'dept', 1, '아직 돌리지 않은 조사관 1곳', true]]);
  assert.deepEqual([whyLine('biz', b.why), whyWord('biz', b.why)], [b.line, b.word]);
  // 자리마다 나눈 수를 더하면 모은 셈(officeResearch)과 큰 수치다
  const r = officeResearch(research, OFC_NOW);
  const sum = c => b.why.filter(w => w.c === c).reduce((t, w) => t + w.n, 0);
  assert.deepEqual([sum('competitors'), sum('contests'), sum('oss'), sum('failed'), sum('notRan')], [r.competitors, r.contests, r.oss, r.failed, r.notRan]);
  assert.equal(String(sum('competitors') + sum('contests') + sum('oss')), b.value);
  // 오늘 목록처럼 솔리오 자리의 공모전과 경쟁사, 처음 설정을 빼면 부서의 소식만 남는다
  const kept = whyDrop(b.why, w => w.c === 'first' || ((w.c === 'contests' || w.c === 'competitors') && w.from === 'solio'));
  assert.deepEqual([whyLine('biz', kept), whyWord('biz', kept)], ['경쟁사 변동 1건, 멈춘 조사 1곳, 아직 돌리지 않은 조사관 1곳', '변동 있음']);
  const noNews = whyDrop(kept, w => w.c === 'competitors');
  assert.deepEqual([whyLine('biz', noNews), whyWord('biz', noNews)], ['멈춘 조사 1곳, 아직 돌리지 않은 조사관 1곳', '확인 필요']);
  assert.deepEqual([whyLine('biz', whyDrop(noNews, w => w.c === 'failed')), whyLine('biz', [])], ['', ''], '알림 조각만 남거나 아무 칸도 없으면 줄을 세우지 않는다');
  // 사업계획서: 심사 결과를 내지 못함은 경고 칸(judges), 심사 완료와 처음 설정은 알림 칸이다. 회차가 확인하지 못해 올린 경고는 sweep 칸이 남긴다
  const judged = { ok: true, view: { read: { status: 'ok' }, scores: { judges: [{ status: 'ok' }] } } };
  const calm = buildOfficeCockpit({ now: OFC_NOW, bizplan: judged, canonEmpty: true }).rows.find(x => x.key === 'biz');
  assert.deepEqual([calm.tone, calm.why], ['idle', []], '경고가 아닌 줄의 조건 표는 빈 배열이다');
  const swept = buildOfficeCockpit({ now: OFC_NOW, bizplan: judged, canonEmpty: true, sweep: { phase: 'done', results: { biz: 'warn' } } }).rows.find(x => x.key === 'biz');
  assert.deepEqual(swept.why.map(w => [w.c, w.info === true]), [['plan', true], ['first', true], ['sweep', false]]);
  assert.deepEqual([whyLine('biz', swept.why), whyWord('biz', swept.why), whyLine('biz', whyDrop(swept.why, w => w.c === 'first'))], [swept.line, swept.word, '사업계획서 심사 완료']);
  const failed = buildOfficeCockpit({ now: OFC_NOW, bizplan: { ok: true, notice: { code: 'JUDGES_FAILED' } } }).rows.find(x => x.key === 'biz');
  assert.deepEqual(failed.why, [{ c: 'judges', text: '사업계획서 심사 결과를 내지 못했습니다', word: '확인 필요' }]);
  assert.deepEqual([whyLine('biz', failed.why), whyWord('biz', failed.why)], [failed.line, failed.word]);
  // 같은 이름의 칸이 하나뿐이면 글 조각을 그대로 이은 것도 줄이다. 사무실 줄 가운데 조건 표는 04 줄에만 있다
  for (const x of [swept, failed]) assert.equal(whyPlain(x.why), x.line);
  assert.deepEqual(office.rows.filter(x => x.key !== 'biz' && x.why !== undefined), []);
  for (const w of [...b.why, ...swept.why, ...failed.why]) assert.ok(!BANNED.test(w.text + (w.word || '')), w.text);
});

test('본체의 결과가 비었거나 일부만 온 PC, AI 도구, 내 사이트 줄에는 unread가 선다(오늘 목록이 저장해 둔 판정을 쓸지 이것으로 정한다)', async () => {
  const { buildOneclickCockpit, buildOfficeCockpit } = await import('../renderer/solio-oneclick-hub.mjs');
  const audit = { ok: true, security: { checks: [{ status: 'ok' }] }, startup: { sources: [{ status: 'ok' }], items: [] } };
  const of = (key, o) => buildOneclickCockpit({ now: CK_NOW, pcOn: true, ...o }).rows.find(r => r.key === key).unread;
  const full = inspectOk(CK_NOW), part = { ...full, checkedAt: { ...full.checkedAt, pcHygiene: null } };
  assert.deepEqual([of('pc', {}), of('pc', { pcAudit: audit }), of('pc', { pcAudit: audit, inspect: part }), of('pc', { pcAudit: { ...audit, startup: null }, inspect: full }), of('pc', { pcAudit: audit, inspect: full })],
    [true, false, true, true, false], '진단, 위생 가운데 하나라도 비면 온전하지 않다. 위생을 읽지 않는 PC는 진단만 본다');
  assert.deepEqual([of('runtime', {}), of('runtime', { inspect: full }), of('runtime', { inspect: { ...full, checkedAt: { ...full.checkedAt, aiRuntime: null } } })], [true, false, true]);
  const site = siteProbe => buildOfficeCockpit({ now: OFC_NOW, siteProbe }).rows.find(r => r.key === 'site').unread;
  const item = probeItem('a', null);
  assert.deepEqual([site(null), site({ ...probeSnap([item]), checkedAt: null }), site(probeSnap([item])), site(probeSnap([])), site({ ok: false, code: 'BROKEN', broken: true, items: [] })], [true, true, false, false, false],
    '한 번 확인한 뒤 바꾼 목록과 빈 목록, 손상된 목록은 읽은 것이다');
});

test('command palette: 봇 여섯은 사무실 뒤 화면과 계정 앞에 서고, 이름과 친구 이름으로 찾히며, 같은 약한 낱말에서는 자리가 먼저다. 기능 이름 줄은 개발판에서 낱말을 친 때만 선다(사무실 설계 3-2절, 7절)', () => {
  const ids = buildCommandPalette({ officeBots: true, calmOn: true, every: true }).items.map(i => i.id);
  assert.deepEqual(ids.slice(-7), ['bot:guest', 'bot:money', 'bot:mkt', 'bot:design', 'bot:grant', 'bot:guard', 'theme']);
  assert.equal(buildCommandPalette({ every: true }).items.some(i => i.id.startsWith('bot:')), false, '사무실 봇이 없는 판에는 봇 줄이 없다');
  const guard = buildCommandPalette({ officeBots: true, every: true }).items.find(i => i.id === 'bot:guard');
  assert.deepEqual([guard.section, guard.label, guard.run], ['봇', '점검 봇 솔리오', { kind: 'office-bot', bot: 'guard' }]);
  assert.equal('low' in guard || 'order' in guard, false, '안에서 쓰는 칸은 내보내지 않는다');
  const top = (query, extra = {}) => buildCommandPalette({ query, officeBots: true, ...extra }).items.slice(0, 2).map(i => i.id);
  assert.deepEqual(top('몽글'), ['bot:guest']);
  assert.deepEqual(top('노야'), ['bot:mkt']);
  assert.deepEqual(top('모루'), ['bot:design']);
  assert.deepEqual(top('비토'), ['bot:grant']);
  assert.equal(top('점검')[0], 'place:oneclick', '「점검」은 오늘이 먼저다');
  assert.equal(top('점검 봇')[0], 'bot:guard');
  // 기능 이름 줄: 개발판(devCaps)에서 낱말을 친 때만. 출시판(null)과 빈 낱말에는 없다
  const devCaps = { bots: { guest: { job: '소개', caps: [{ name: '시험용가짜기능', when: '매일' }] } } };
  assert.equal(buildCommandPalette({ officeBots: true, devCaps, every: true }).items.some(i => i.id.startsWith('cap:')), false);
  assert.deepEqual(top('시험용가짜', { devCaps }), ['cap:guest:0']);
  assert.equal(buildCommandPalette({ query: '시험용가짜', officeBots: true }).items.some(i => i.id.startsWith('cap:')), false);
  const cap = buildCommandPalette({ query: '시험용가짜', officeBots: true, devCaps }).items[0];
  assert.deepEqual([cap.section, cap.label, cap.hint, cap.run], ['기능', '시험용가짜기능', '영업 봇 몽글', { kind: 'office-bot', bot: 'guest' }]);
});
