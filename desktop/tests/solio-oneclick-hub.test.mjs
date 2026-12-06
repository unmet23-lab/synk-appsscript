// 솔리오 「원클릭」 통합 허브와 전역 명령 팔레트의 순수 모델(renderer/solio-oneclick-hub.mjs)과 화면 · 스타일의 약속
// (docs/디자인/솔리오_로비리디자인_20261206/설계.md 4절). 자료는 모두 합성이다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  ONECLICK_TOOLS, ONECLICK_GROUPS, ONECLICK_TITLE, ONECLICK_NEED_DEPT, OFFICE_AXIS_PROGS, OFFICE_SUBNAV_LABEL, AXIS,
  buildOneclickHub, filterOneclickHub, buildCommandPalette, bizplanStatus, backupStatus, normalizeQuery, cleanText,
} from '../renderer/solio-oneclick-hub.mjs';

const office = (departments = [{ id: 'd1', name: '개발부' }, { id: 'd2', name: '기획부' }], extra = {}) => ({ visible: true, departments, tasking: true, idea: true, ...extra });
const FULL = { programs: [{ key: 'subs' }, { key: 'backup' }, { key: 'office' }], office: office(), backupRaw: { view: 'status', status: { state: 'safe', folders: 3 } }, bizplan: { ok: true, free: { left: 2 } }, pcOn: true, exportable: true };
const keys = hub => hub.groups.flatMap(g => g.items.map(i => i.key));
const strings = v => (typeof v === 'string' ? [v] : Array.isArray(v) ? v.flatMap(strings) : v && typeof v === 'object' ? Object.entries(v).filter(([k]) => k !== 'keywords' && k !== 'run').flatMap(([, x]) => strings(x)) : []);
const BANNED = /[·—]|Claude Code/;

test('13 tools in three groups, each tied to a real run the controller knows', () => {
  assert.equal(ONECLICK_TOOLS.length, 13);
  assert.deepEqual(ONECLICK_GROUPS.map(g => [g.key, g.label]), [['plan', '사업 기획'], ['brand', '브랜드와 고객'], ['pc', '내 PC와 안전']]);
  assert.deepEqual(ONECLICK_TOOLS.map(t => [t.group, t.key]), [
    ['plan', 'bizplan'], ['plan', 'contests'], ['plan', 'competitors'], ['plan', 'market-demand'], ['plan', 'idea'],
    ['brand', 'branding'], ['brand', 'homepage'], ['brand', 'auto-reply'],
    ['pc', 'backup'], ['pc', 'pc'], ['pc', 'harness-clean'], ['pc', 'oss'], ['pc', 'export'],
  ]);
  const byKey = Object.fromEntries(ONECLICK_TOOLS.map(t => [t.key, t]));
  assert.deepEqual(byKey.bizplan.run, { kind: 'room', key: 'bizplan' });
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
  assert.equal(byKey.idea.desc, '주제를 적으면 AI 직원 둘이 답하고 팀장이 견줘 추천합니다.');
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
  assert.equal(hub.count, 13);
  assert.equal(hub.lead, '13가지를 한 곳에 모았습니다');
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
  assert.deepEqual(keys(plain), ['bizplan']);
  assert.deepEqual(plain.groups.map(g => g.key), ['plan'], '브랜드와 내 PC 묶음은 숨는다');
  assert.equal(plain.deptNeeded, false);
  assert.deepEqual(keys(buildOneclickHub({ programs: [{ key: 'backup' }], pcOn: true })), ['bizplan', 'backup', 'pc']);
  assert.deepEqual(keys(buildOneclickHub({ exportable: true })), ['bizplan', 'export']);
  // 사무실은 있지만 일 맡기기가 꺼진 판이면 부서 기능을 열 수 없다
  assert.deepEqual(keys(buildOneclickHub({ office: office(undefined, { tasking: false }) })), ['bizplan']);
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

test('a plain member without the office axis still finds 「구독」 in the palette (GPT 검수 GA4)', () => {
  const plain = buildCommandPalette({ hub: buildOneclickHub({ programs: [{ key: 'subs' }] }), seg: { tabs: ['work', 'oneclick'], on: 'work' }, subsOn: true });
  const subs = plain.items.find(i => i.id === 'sub:subs');
  assert.ok(subs, '구독 항목이 있다');
  assert.equal(subs.label, '구독');
  assert.deepEqual(subs.run, { kind: 'room', key: 'subs' });
  assert.equal(buildCommandPalette({ query: '구독', seg: { tabs: ['work', 'oneclick'] }, subsOn: true }).items[0].id, 'sub:subs');
  assert.equal(buildCommandPalette({ seg: { tabs: ['work', 'oneclick'] } }).items.some(i => i.id === 'sub:subs'), false, 'without the subs room there is no entry');
  // 사무실 하위 탭에 이미 있으면 두 번 세우지 않는다
  const officeSubnav = { items: ['office', 'subs'].map(key => ({ key })) };
  assert.equal(buildCommandPalette({ officeSubnav, subsOn: true }).items.filter(i => i.id === 'sub:subs').length, 1);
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
  assert.equal(filterOneclickHub(hub, '').count, 13);
  assert.deepEqual(keys(buildOneclickHub({ ...FULL, query: '백업' })), ['backup'], 'query를 넘기면 바로 거른다');
  assert.equal(normalizeQuery(' Auto Reply '), 'autoreply');
});

test('command palette: tools, the four axes, open office rooms, theme, settings and account, sorted by match', () => {
  const hub = buildOneclickHub(FULL);
  const seg = { tabs: ['work', 'oneclick', 'office'], on: 'work' };
  const officeSubnav = { items: ['office', 'subs', 'workflows'].map(key => ({ key, label: OFFICE_SUBNAV_LABEL[key] })), on: null };
  const all = buildCommandPalette({ hub, seg, officeSubnav, theme: 'light', communityOn: true });
  const ids = all.items.map(i => i.id);
  assert.equal(ids.filter(i => i.startsWith('tool:')).length, 13);
  assert.deepEqual(ids.filter(i => i.startsWith('nav:')), ['nav:work', 'nav:oneclick', 'nav:office', 'nav:community']);
  assert.deepEqual(ids.filter(i => i.startsWith('sub:')), ['sub:office', 'sub:subs', 'sub:workflows']);
  assert.deepEqual(ids.slice(-3), ['theme', 'settings', 'account']);
  assert.equal(all.items.find(i => i.id === 'theme').label, '화면 테마 바꾸기 (라이트/다크)');
  assert.deepEqual(all.items.find(i => i.id === 'theme').run, { kind: 'theme-toggle' });
  assert.deepEqual(all.items.find(i => i.id === 'settings').run, { kind: 'aside', key: 'settings' });
  assert.deepEqual(all.items.find(i => i.id === 'account').run, { kind: 'aside', key: 'account' });
  assert.deepEqual(all.items.find(i => i.id === 'sub:workflows').run, { kind: 'room', key: 'workflows' });
  assert.deepEqual(all.items.find(i => i.id === 'nav:office').run, { kind: 'nav', target: 'office' });
  // 사무실 축이 없고 커뮤니티 길이 없으면 그 이동은 없다
  const plain = buildCommandPalette({ hub: buildOneclickHub({}), seg: { tabs: ['work', 'oneclick'], on: 'work' } });
  assert.deepEqual(plain.items.filter(i => i.id.startsWith('nav:')).map(i => i.id), ['nav:work', 'nav:oneclick']);
  const first = (query, extra = {}) => buildCommandPalette({ query, hub, seg, officeSubnav, communityOn: true, ...extra }).items[0]?.id;
  assert.equal(first('백업'), 'tool:backup');
  assert.equal(first('공모전'), 'tool:contests');
  assert.equal(first('경쟁사'), 'tool:competitors');
  assert.equal(first('시장'), 'tool:market-demand');
  assert.equal(first('아이디어'), 'tool:idea');
  assert.equal(first('브랜딩'), 'tool:branding');
  assert.equal(first('홈페이지'), 'tool:homepage');
  assert.equal(first('자동답장'), 'tool:auto-reply');
  assert.equal(first('보안'), 'tool:pc');
  assert.equal(first('오픈소스'), 'tool:oss');
  assert.equal(first('내보내기'), 'tool:export');
  assert.equal(first('구독'), 'sub:subs');
  assert.equal(first('워크플로우'), 'sub:workflows');
  assert.equal(first('테마'), 'theme');
  assert.equal(first('다크'), 'theme');
  assert.equal(first('light'), 'theme');
  assert.equal(first('설정'), 'settings');
  assert.equal(first('커뮤니티'), 'nav:community');
  assert.equal(first('today'), 'nav:work');
  const none = buildCommandPalette({ query: '아무것도없음', hub, seg });
  assert.equal(none.empty, true);
  assert.equal(buildCommandPalette({ hub, theme: 'dark' }).items.find(i => i.id === 'theme').hint, '라이트로 바꿉니다');
});

test('no screen string carries a middle dot, an em dash or the words Claude Code', () => {
  const hub = buildOneclickHub({ ...FULL, office: office([{ id: 'x', name: 'Claude Code · 개발 — 부' }]), next: '할 일 · 하나' });
  // 사람이 지은 부서 이름은 우리 글이 아니라 원문 그대로 둔다(GPT 검수 GB6). 그 칸만 빼고 본다
  const ours = v => (Array.isArray(v) ? v.map(ours) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).filter(([k]) => !['departments', 'activeDeptName', 'deptName'].includes(k)).map(([k, x]) => [k, ours(x)])) : v);
  for (const s of strings(ours(hub))) assert.ok(!BANNED.test(s), s);
  assert.equal(hub.activeDeptName, 'Claude Code · 개발 — 부');
  const pal = buildCommandPalette({ hub, seg: { tabs: ['work', 'oneclick', 'office'] }, officeSubnav: { items: OFFICE_AXIS_PROGS.map(key => ({ key })) }, communityOn: true });
  for (const it of pal.items) for (const s of [it.label, it.hint, it.section]) assert.ok(!BANNED.test(s), s);
  for (const t of ONECLICK_TOOLS) for (const s of [t.name, t.desc]) assert.ok(!BANNED.test(s), s);
  for (const a of AXIS) assert.ok(!BANNED.test(a.label));
  for (const s of Object.values(OFFICE_SUBNAV_LABEL)) assert.ok(!BANNED.test(s));
  assert.equal(cleanText('A · B — C'), 'A B C');
  const view = fs.readFileSync(new URL('../renderer/solio-oneclick-hub-view.mjs', import.meta.url), 'utf8');
  const literals = [...view.matchAll(/'([^'\n]*[가-힣][^'\n]*)'/g)].map(m => m[1]);
  assert.ok(literals.length > 5);
  for (const s of literals) assert.ok(!BANNED.test(s), s);
});

test('the hub sheet: linked after the lobby sheet, scoped under #portal-entry, three to two to one columns, both themes', () => {
  const html = fs.readFileSync(new URL('../renderer/index.html', import.meta.url), 'utf8');
  const lobby = html.indexOf('href="./solio-lobby.css"'), hub = html.indexOf('href="./solio-oneclick-hub.css"');
  assert.ok(lobby > 0 && hub > lobby, 'solio-lobby.css 뒤에 링크한다');
  const css = fs.readFileSync(new URL('../renderer/solio-oneclick-hub.css', import.meta.url), 'utf8');
  const body = css.replace(/\/\*[\s\S]*?\*\//g, '');
  for (const block of body.split('}')) {
    const sel = block.split('{')[0].trim();
    if (!sel || sel.startsWith('@media') || /^[\d.%\s,from to]+$/.test(sel)) continue;
    const parts = sel.replace(/^@media[^{]*\{/, '').split(',').map(s => s.trim()).filter(Boolean);
    for (const p of parts) assert.ok(/#portal-entry/.test(p), '모든 선택자를 #portal-entry 아래에: ' + p);
  }
  assert.match(css, /\.oc-groups\{display:grid;grid-template-columns:repeat\(3,minmax\(0,1fr\)\)/);
  assert.match(css, /@media \(max-width:980px\)\{#portal-entry \.room-oneclick \.oc-groups\{grid-template-columns:repeat\(2,minmax\(0,1fr\)\)\}\}/);
  assert.match(css, /@media \(max-width:660px\)\{\s*#portal-entry \.room-oneclick \.oc-groups\{grid-template-columns:minmax\(0,1fr\)\}/);
  assert.match(css, /grid-template-columns:minmax\(0,960px\)/, '허브 폭은 넉넉히 960px까지');
  assert.match(css, /\.cmdk-panel\{width:100%;max-width:560px/);
  assert.match(css, /backdrop-filter:blur\(6px\)/);
  assert.match(css, /\.orb-stage\[data-lobby="oneclick"\]/, '원클릭 허브는 로비 무대 위에 선다');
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
  // 다크: 카드 #141417, 본문 #F3F1EC, 보조 rgba(180,180,188,.90), 셋째 rgba(154,154,164,.88)
  assert.ok(ratio([243, 241, 236], dark) >= 7);
  assert.ok(ratio(over([180, 180, 188, 0.9], dark), dark) >= 4.5);
  assert.ok(ratio(over([154, 154, 164, 0.88], dark), dark) >= 4.5);
  // 검정 방 위의 사무실 하위 탭 rgba(243,241,236,.66)
  assert.ok(ratio(over([243, 241, 236, 0.66], [0, 0, 0]), [0, 0, 0]) >= 4.5);
  const lobby = fs.readFileSync(new URL('../renderer/solio-lobby.css', import.meta.url), 'utf8');
  for (const token of ['--lobby-label2:rgba(50,50,58,.86)', '--lobby-label3:rgba(82,82,92,.86)', '--lobby-label2:rgba(180,180,188,.90)', '--lobby-label3:rgba(154,154,164,.88)', '--lobby-card:#FFFFFF', '--lobby-card:#141417']) assert.ok(lobby.includes(token), token);
});

test('the side rail adds 「원클릭 전체 보기」 under the frequent one-click shortcuts', async () => {
  const { solioSideRail, SIDE_QUICK_ALL } = await import('../renderer/solio-side-rail.mjs');
  assert.deepEqual(SIDE_QUICK_ALL, { key: 'oneclick', label: '원클릭 전체 보기' });
  assert.deepEqual(solioSideRail({ member: true }).all, { key: 'oneclick', label: '원클릭 전체 보기' });
  const view = fs.readFileSync(new URL('../renderer/orb-face-view.mjs', import.meta.url), 'utf8');
  assert.match(view, /button\('quick-all', '', \{ 'data-orb-act': 'room-go', 'data-orb-arg': all\.key, 'data-quick-all': '' \}\)/);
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

test('light lobby uses the light color scheme and thin scrollbars, all scoped under #portal-entry', () => {
  const css = fs.readFileSync(new URL('../renderer/solio-lobby.css', import.meta.url), 'utf8');
  assert.ok(css.includes('#portal-entry .orb-stage[data-lobby]:not([data-lobby-theme="dark"]){color-scheme:light}'));
  assert.ok(css.includes('#portal-entry .orb-stage[data-lobby][data-lobby-theme="dark"]{color-scheme:dark}'));
  const body = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const rules = [...body.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(m => /scrollbar|color-scheme/.test(m[1] + m[2]));
  for (const t of ['.todo-wrap', '.room-oneclick', '.cmdk-list']) {
    assert.ok(rules.some(m => m[1].includes(t) && m[2].includes('scrollbar-width:thin') && m[2].includes('scrollbar-color:rgba(var(--lobby-ink-rgb),.22) transparent')), t);
    for (const [pseudo, decl] of [['::-webkit-scrollbar', 'width:6px'], ['::-webkit-scrollbar-track', 'background:transparent'], ['::-webkit-scrollbar-thumb', 'background:rgba(var(--lobby-ink-rgb),.22);border-radius:999px'], ['::-webkit-scrollbar-thumb:hover', 'background:rgba(var(--lobby-ink-rgb),.36)'], ['::-webkit-scrollbar-button', 'display:none']]) {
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
  // 「설정」(이동 둘과 화면 테마 다음, 넷째 줄)을 고른다
  for (let i = 0; i < 3; i++) dispatch(input, 'keydown', { key: 'ArrowDown' });
  const list = host.children[0].children.find(c => c.dataset.cmdkList !== undefined);
  assert.equal(list.children.find(li => li.attrs['aria-selected'] === 'true').children[0].textContent, '설정');
  // 도구가 늦게 와 목록 앞에 13줄이 생겨도 고른 줄은 「설정」이다
  hub = buildOneclickHub(FULL);
  pk.refresh();
  const picked = list.children.find(li => li.attrs['aria-selected'] === 'true');
  assert.equal(picked.children[0].textContent, '설정');
  assert.equal(input.attrs['aria-activedescendant'], picked.id);
  dispatch(input, 'keydown', { key: 'Enter' });
  assert.deepEqual(ran, [{ kind: 'aside', key: 'settings' }]);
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

test('the palette and hub sheets: a clear selected row, an always visible open cue, no duplicate shortcut inside the hub search, and the hub fades its top when scrolled (GPT 검수 GB9 · GB7 · 카본 맹검 V2)', () => {
  const css = fs.readFileSync(new URL('../renderer/solio-oneclick-hub.css', import.meta.url), 'utf8');
  assert.ok(css.includes('#portal-entry .cmdk-item[aria-selected="true"]{background:rgba(var(--lobby-ink-rgb),.11);box-shadow:inset 2px 0 0 var(--lobby-ink)}'));
  assert.match(css, /#portal-entry \.room-oneclick \.oc-open\{[^}]*opacity:\.52/);
  assert.ok(css.includes('#portal-entry .room-oneclick .oc-item:hover .oc-open,#portal-entry .room-oneclick .oc-item:focus-visible .oc-open{opacity:1;transform:translateX(2px)}'));
  assert.ok(!css.includes('.oc-kbd'));
  assert.ok(css.includes('#portal-entry .orb-stage[data-lobby="oneclick"] .room-oneclick.scrolled{-webkit-mask-image:linear-gradient(transparent 76px,#000 116px);mask-image:linear-gradient(transparent 76px,#000 116px)}'));
  const view = fs.readFileSync(new URL('../renderer/solio-oneclick-hub-view.mjs', import.meta.url), 'utf8');
  assert.ok(!view.includes("'oc-kbd'"), '찾기 칸 안의 Ctrl K는 없다');
  assert.ok(view.includes("if (it.status) b.append(mk(doc, 'span', 'oc-st' + (it.needsDept ? ' warn' : ''), it.status));"), '빈 상태 줄은 그리지 않는다');
  assert.ok(view.includes("it.deptName ? `${it.deptName}에서 엽니다` : ''"), '읽는 이름에는 부서가 들어간다');
  const face = fs.readFileSync(new URL('../renderer/orb-face-view.mjs', import.meta.url), 'utf8');
  assert.ok(face.includes("if (r === ocEl) { const down = r.scrollTop > 4; if (r.classList.contains('scrolled') !== down) r.classList.toggle('scrolled', down); }"));
});

test('the same tool has the same name in the hub and the right rail: 「PC 보안 진단」, still found by 시작앱 (GPT 검수 GC7)', async () => {
  const { SIDE_QUICK } = await import('../renderer/solio-side-rail.mjs');
  const pc = ONECLICK_TOOLS.find(t => t.key === 'pc');
  assert.equal(pc.name, SIDE_QUICK.find(q => q.key === 'pc').label);
  assert.equal(pc.name, 'PC 보안 진단');
  const hub = buildOneclickHub(FULL);
  for (const q of ['시작앱', '시작프로그램', '내PC진단', '보안']) assert.ok(keys(filterOneclickHub(hub, q)).includes('pc'), q);
});

test('narrow header: below 820px the jelly tabs drop to a second row, and at 390×844 they clear every right-hand button (GPT 검수 GB2)', () => {
  const css = fs.readFileSync(new URL('../renderer/solio-oneclick-hub.css', import.meta.url), 'utf8');
  const block = css.slice(css.indexOf('@media (max-width:820px){'), css.indexOf('/* ── 원클릭 통합 허브 ── */'));
  assert.ok(block.includes('#portal-entry .orb-stage .here .seg{position:absolute;left:9px;top:46px;margin-left:0}'));
  assert.ok(block.includes('#portal-entry .orb-stage[data-lobby="todo"][data-seg]{--tc-top:calc(clamp(12px,3.4vh,38px) + 100px)}'));
  assert.ok(block.includes('#portal-entry .orb-stage[data-lobby="oneclick"][data-seg] .room-oneclick:not([hidden]){padding-top:calc(clamp(12px,3.4vh,38px) + 96px)}'));
  assert.ok(block.includes('#portal-entry .orb-stage[data-seg] .office-subnav{top:calc(clamp(12px,3.4vh,38px) + 90px)}'));
  // 390×844의 계산: 머리 위끝 = clamp(12, 3.4vh, 38)
  const W = 390, H = 844, vh = H / 100, clamp = (a, v, b) => Math.min(b, Math.max(a, v));
  const head = clamp(12, 3.4 * vh, 38);
  const segTop = head + 46, segBottom = segTop + 38; // 젤리 홈: 안쪽 4px + 30px 칸 + 4px
  // 519px 아래의 오른쪽 단추(solio-lobby.css · solio-oneclick-hub.css · solio-community.css · solio-inbox.css)
  const theme = { top: Math.max(head + 5, 34), h: 34 }, community = { top: Math.max(head + 7, 36), h: 30 }, inbox = { top: Math.max(head + 7, 36), h: 30 };
  for (const [name, b] of Object.entries({ theme, community, inbox })) assert.ok(segTop >= b.top + b.h + 1, `${name} ends at ${b.top + b.h}, tabs start at ${segTop}`);
  assert.ok(W <= 519);
  // 본문은 둘째 줄 아래에서 시작한다
  assert.ok(head + 96 > segBottom && head + 100 > segBottom && head + 90 > segBottom);
  const lobby = fs.readFileSync(new URL('../renderer/solio-lobby.css', import.meta.url), 'utf8');
  assert.ok(lobby.includes('@media (max-width:519px){#portal-entry .orb-stage[data-lobby="todo"] .theme-btn:not([hidden]){top:max(calc(clamp(12px,3.4vh,38px) + 5px),34px)'));
  const cm = fs.readFileSync(new URL('../renderer/solio-community.css', import.meta.url), 'utf8');
  assert.ok(cm.includes('@media (max-width:519px){#portal-entry .community-btn{top:max(calc(clamp(12px,3.4vh,38px) + 7px),36px);right:calc(16px + var(--ib-w,0px));height:30px}}'));
  const ib = fs.readFileSync(new URL('../renderer/solio-inbox.css', import.meta.url), 'utf8');
  assert.ok(ib.includes('@media (max-width:519px){#portal-entry .inbox-btn{top:max(calc(clamp(12px,3.4vh,38px) + 7px),36px);right:16px;height:30px}}'));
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
  // 로비 오늘 카드는 흐름 안에 서는 카드라 top:auto를 지킨다(390x844에서 「오늘 솔리오가 끝낸 일」을 덮지 않는다)
  assert.ok(lobby.includes('#portal-entry .orb-stage[data-lobby="todo"] .room-todo{position:relative;left:auto;right:auto;top:auto;'));
});
