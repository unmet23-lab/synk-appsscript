'use strict';
// 「브랜딩」(유료 5, 12-04) 본체: 저장, 계정 변경 차단, 사업계획서 읽기, 색 값 검증, 시안 생성(AI · 요약), 내보내기, latestBrandGuide.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {fixture, YUHO, OTHER} = require('./fixtures/office-next3.cjs');
const {features, attached} = require('../src/office-features.cjs');
const B = require('../src/office-feature-branding.cjs');
const C = require('../src/office-feature-common.cjs');

const HEX = /^#[0-9A-F]{6}$/;
const aiOption = (id, over = {}) => ({id, concept: '차분한 방향', toneWords: ['담백한', '또렷한', '따뜻한'], fonts: {display: 'MaruBuri', body: 'Pretendard'}, slogans: ['배움이 남는 하루', '퇴근 뒤의 공부'],
  palette: [{role: 'background', name: '흰빛', hex: '#ffffff'}, {role: 'text', name: '먹', hex: '#111111'}, {role: 'accent', name: '남색', hex: '#223366'}, {role: 'support', name: '회색', hex: '#777777'}],
  doList: ['하나', '둘', '셋'].map(x => x + '를 지킵니다'), dontList: ['가', '나', '다'].map(x => x + '는 피합니다'), ...over});
const made = async o => { const r = await o.act('branding', 'generate', {}); assert.equal(r.ok, true, JSON.stringify(r)); return r.readId; };

test('브랜딩: 유료 기능으로 등록되고 이름에 맞는 부서에만 붙는다', () => {
  assert.deepEqual([features().branding.name, features().branding.tier], ['브랜딩', 'paid']);
  for (const name of ['디자인부', '브랜드실', '브랜딩팀', '마케팅부', '기획부']) assert.ok(attached({id: 'x001', name}).some(f => f.id === 'branding'), name);
  for (const name of ['회계부', '개발부', '법무부']) assert.ok(!attached({id: 'x001', name}).some(f => f.id === 'branding'), name);
});

test('브랜딩: 요약이 없으면 만들지 않고, 사업계획서가 있으면 저절로 채우며 손님이 적은 칸이 먼저다', async t => {
  const o = fixture(t);
  assert.deepEqual(await o.act('branding', 'generate', {}), {ok: false, code: 'ABOUT_EMPTY'});
  o.plan();
  let s = await o.snap('branding');
  assert.equal(s.ok, true);
  assert.match(s.effective.work, /온라인 강의/);
  assert.deepEqual([s.effective.target, s.effective.strength, s.about.target], ['직장인', '1:1 맞춤 코칭', '']);
  assert.equal((await o.act('branding', 'about-save', {target: '취업 준비생', name: '배움터'})).ok, true);
  s = await o.snap('branding');
  assert.deepEqual([s.effective.target, s.effective.name, s.effective.strength], ['취업 준비생', '배움터', '1:1 맞춤 코칭']);
  for (const bad of [{}, {work: 'x'.repeat(401)}, {path: 'C:\\x'}, {work: 'a\nb'}, {work: 3}]) assert.equal((await o.act('branding', 'about-save', bad)).code, 'VALUE', JSON.stringify(bad));
});

test('브랜딩: AI가 없어도 대비되는 두 시안을 정해진 규칙으로 만들고, 같은 요약이면 같은 시안이다', async t => {
  const o = fixture(t); o.plan();
  const id = await made(o), s = await o.snap('branding');
  assert.equal(s.read.id, id);
  const [a, b] = s.read.options;
  assert.deepEqual([a.id, b.id, a.source, b.source], ['a', 'b', 'plan_draft', 'plan_draft']);
  for (const x of [a, b]) {
    assert.ok(B.validOption(x));
    assert.deepEqual([x.toneWords.length, x.palette.length, x.slogans.length, x.doList.length, x.dontList.length], [3, 4, 2, 3, 3]);
    assert.ok(x.palette.every(p => HEX.test(p.hex) && p.role && p.name));
    assert.ok(C.contrast(x.palette[0].hex, x.palette[1].hex) >= 4.5, '바탕과 글자는 읽힌다');
    assert.ok(!C.inventsFacts([x.concept, ...x.slogans].join(' '), '1:1 맞춤 코칭'), '지어낸 사실이 없다');
  }
  assert.notDeepEqual(a.palette, b.palette);
  assert.ok(C.contrast(a.palette[0].hex, b.palette[0].hex) > 10, '바탕이 밝고 어둡게 갈린다');
  const id2 = await made(o);
  assert.ok(id2 > id, '새 이력이 뒤에 온다');
  assert.deepEqual((await o.snap('branding')).read.options, s.read.options);
  // 하는 일을 모르면 지어내지 않고 자리표시다
  assert.match(B.planDraft({name: '', work: '', target: '직장인', strength: '', toneHint: ''})[0].slogans[0], /「\(하는 일을 알려 주세요\)」/);
});

test('브랜딩: AI 시안은 꼴과 사실을 다시 보고, 틀린 시안만 요약의 시안으로 바꾼다. AI가 실패해도 시안이 남는다', async t => {
  let answer = {options: [aiOption('a'), aiOption('b', {palette: aiOption('b').palette.map(p => ({...p, hex: 'red'}))})]};
  const seen = [];
  const o = fixture(t, {turn: async (prompt, schema) => { seen.push({prompt, schema}); if (answer instanceof Error) throw answer; return answer; }}); o.plan();
  await made(o);
  let s = await o.snap('branding');
  assert.deepEqual(s.read.options.map(x => x.source), ['ai', 'plan_draft']);
  assert.equal(s.read.options[0].palette[0].hex, '#FFFFFF');
  assert.match(seen[0].prompt, /온라인 강의/);
  assert.equal(seen[0].schema.properties.options.minItems, 2);
  const bad = ['02-123-4567로 전화하세요', '강남구 테헤란로에 있습니다', '만 원에 배웁니다', '후기가 증명합니다', 'a@b.co로 주세요', 'shop.example.com', '만족도 1위', '서울특별시 중심'];
  for (const slogan of bad) {
    const [x] = B.takeOptions({options: [aiOption('a', {slogans: [slogan, '둘째']}), aiOption('b')]}, {work: '강의', target: '직장인', strength: '1:1 코칭', name: '', toneHint: ''});
    assert.equal(x.source, 'plan_draft', slogan);
  }
  assert.equal(B.takeOptions({options: [aiOption('a', {slogans: ['1:1로 배웁니다', '둘째']})]}, {work: '', target: '', strength: '1:1 코칭', name: '', toneHint: ''})[0].source, 'ai', '받은 숫자는 쓸 수 있다');
  assert.equal(B.takeOptions({options: [aiOption('a', {palette: aiOption('a').palette.map(p => ({...p, hex: '#808080'}))})]}, {work: 'x', target: '', strength: '', name: '', toneHint: ''})[0].source, 'plan_draft', '읽히지 않는 색은 쓰지 않는다');
  answer = Object.assign(new Error('x'), {code: 'LIMIT'});
  const r = await o.act('branding', 'generate', {});
  assert.deepEqual([r.ok, r.aiFailed, r.sources], [true, true, ['plan_draft', 'plan_draft']]);
});

test('브랜딩: AI에게 다시 제안받기는 업무 줄에 서고, 설 수 없으면 요약으로 만든다. 업무 줄의 run도 사업계획서를 읽는다', async t => {
  const submitted = [];
  const o = fixture(t, {submit: s => { submitted.push(s); return {ok: true, id: s.id}; }}); o.plan();
  const q = await o.act('branding', 'generate', {mode: 'ai'});
  assert.deepEqual([q.ok, q.queued, submitted[0].feature, submitted[0].provider], [true, true, 'branding', 'claude']);
  const out = await o.f.run({id: '00000000-0000-4000-8000-0000000000aa', feature: 'branding', provider: 'claude', departmentId: 'mkt001', member: YUHO.synk_user_id}, {signal: new AbortController().signal, progress() {}, changed() {}},
    {turn: async prompt => { assert.match(prompt, /온라인 강의/); return {options: [aiOption('a'), aiOption('b')]}; }});
  assert.equal(out.alert, true, JSON.stringify(out));
  assert.match(out.ref, /00000000-0000-4000-8000-0000000000aa$/);
  assert.equal((await o.snap('branding')).read.id, out.ref);
  const p = fixture(t); p.plan();
  const f = await p.act('branding', 'generate', {mode: 'ai'});
  assert.deepEqual([f.ok, f.aiFailed], [true, true]);
  // 취소된 업무는 아무것도 남기지 않는다
  const c = fixture(t), ac = new AbortController(); c.plan();
  await assert.rejects(c.f.run({id: '00000000-0000-4000-8000-0000000000ab', feature: 'branding', provider: 'claude', departmentId: 'mkt001', member: YUHO.synk_user_id}, {signal: ac.signal, progress() {}, changed() {}},
    {turn: async () => { ac.abort(); return {options: []}; }}), {code: 'CANCELLED'});
  assert.equal(fs.existsSync(c.dir('branding')), false);
});

test('업무 줄: 실제 업무 접수가 브랜딩을 받는다', () => {
  const src = fs.readFileSync(path.join(__dirname, '../src/office-tasks.cjs'), 'utf8');
  assert.match(src, /FEATURE_PROMPT=\{[^}]*branding:/);
});

test('브랜딩: 고르고 다듬은 값이 저장되고, 색 값은 여섯 자리만 받으며, 확정한 가이드는 이력이 정리돼도 남는다', async t => {
  const o = fixture(t); o.plan();
  assert.deepEqual(await o.act('branding', 'customize', {slogan: '먼저'}), {ok: false, code: 'NOT_SELECTED'});
  const readId = await made(o);
  for (const bad of [{readId, optionId: 'c'}, {readId: '../x', optionId: 'a'}, {readId}, {readId, optionId: 'a', path: 'x'}]) assert.equal((await o.act('branding', 'select', bad)).code, 'VALUE');
  assert.equal((await o.act('branding', 'select', {readId: '20200101T000000Z-00000000-0000-4000-8000-000000000001', optionId: 'a'})).code, 'NOT_FOUND');
  assert.equal((await o.act('branding', 'select', {readId, optionId: 'b'})).ok, true);
  for (const palette of [['red'], ['#FFF'], ['#12345G'], [], ['#111111', '#222222', '#333333', '#444444', '#555555'], '#111111', ['#111111; background:url(x)']]) assert.equal((await o.act('branding', 'customize', {palette})).code, 'HEX', JSON.stringify(palette));
  const r = await o.act('branding', 'customize', {name: '배움터', slogan: '퇴근 뒤의 공부', palette: ['#abcdef', '#010203']});
  assert.equal(r.ok, true);
  assert.deepEqual([r.guide.name, r.guide.slogan, r.guide.palette[0].hex, r.guide.palette[1].hex], ['배움터', '퇴근 뒤의 공부', '#ABCDEF', '#010203']);
  assert.ok(HEX.test(r.guide.palette[2].hex));
  const dir = o.dir('branding');
  const picked = JSON.parse(fs.readFileSync(path.join(dir, 'list.json'), 'utf8')).selected;
  assert.deepEqual([picked.readId, picked.optionId], [readId, 'b']);
  assert.equal(fs.existsSync(path.join(dir, 'state.json')), false);
  for (let i = 0; i < 14; i += 1) await made(o);
  assert.equal(fs.readdirSync(path.join(dir, 'reads')).length, 12, '이력은 12개까지다');
  assert.equal((await o.snap('branding')).guide.slogan, '퇴근 뒤의 공부');
  assert.ok(!o.files().some(n => n.endsWith('.tmp')));
});

test('브랜딩: 계정이 바뀌면 쓰지 않고, 다른 회원은 앞 회원의 값을 보지 못한다', async t => {
  const o = fixture(t, {turn: async () => { o.as(OTHER); return {options: [aiOption('a'), aiOption('b')]}; }}); o.plan();
  assert.equal((await o.act('branding', 'generate', {})).code, 'AUTH_CHANGED');
  assert.equal(fs.existsSync(o.dir('branding')), false);
  o.as(YUHO);
  const readId = (await o.act('branding', 'generate', {mode: 'draft'})).readId;
  assert.equal((await o.act('branding', 'select', {readId, optionId: 'a'})).ok, true);
  o.as(OTHER);
  assert.equal((await o.act('branding', 'customize', {slogan: '늦은 저장'})).code, 'NOT_ALLOWED');
  assert.equal((await o.snap('branding', 'mkt001', OTHER)).guide, null);
  assert.equal(fs.existsSync(o.dir('branding', 'mkt001', OTHER)), false);
  // 파일을 쓰는 도중에 바뀌어도 이름을 바꿔 넣지 않는다
  let flip = false;
  const p = fixture(t, {io: {...fs.promises, open: async (...a) => { const h = await fs.promises.open(...a); if (flip) p.as(OTHER); return h; }}});
  flip = true;
  assert.equal((await p.act('branding', 'about-save', {work: '강의'})).code, 'AUTH_CHANGED');
  assert.deepEqual(p.files(), []);
});

test('브랜딩: 내보내기는 본체가 정한 파일 이름으로 저장 창만 거치고, 화면에는 경로를 돌려주지 않는다', async t => {
  const asked = [];
  let target = null, during = () => {};
  const o = fixture(t, {saveFile: async opt => { asked.push(opt); during(); return target; }}); o.plan();
  assert.equal((await o.act('branding', 'export-guide', {})).code, 'NOT_SELECTED');
  await o.act('branding', 'select', {readId: await made(o), optionId: 'a'});
  assert.deepEqual(await o.act('branding', 'export-guide', {}), {ok: false, code: 'CANCELLED'});
  target = path.join(o.userData, 'brand-guide.md');
  assert.deepEqual(await o.act('branding', 'export-guide', {}), {ok: true, name: 'brand-guide.md'});
  assert.equal(asked.at(-1).defaultName, 'brand-guide.md');
  const md = fs.readFileSync(target, 'utf8');
  assert.match(md, /「\(브랜드 이름을 알려 주세요\)」 브랜드 가이드/);
  assert.match(md, /\| 강조 \| .+ \| #[0-9A-F]{6} \|/);
  target = path.join(o.userData, 'brand-guide.json');
  assert.equal((await o.act('branding', 'export-guide', {format: 'json'})).name, 'brand-guide.json');
  assert.equal(JSON.parse(fs.readFileSync(target, 'utf8')).palette.length, 4);
  assert.equal((await o.act('branding', 'export-guide', {name: '../x.md'})).code, 'VALUE');
  // 저장 창이 열린 동안 계정이 바뀌면 쓰지 않는다
  target = path.join(o.userData, 'late.md'); during = () => o.as(OTHER);
  assert.equal((await o.act('branding', 'export-guide', {})).code, 'AUTH_CHANGED');
  assert.equal(fs.existsSync(target), false);
  o.as(YUHO); during = () => {};
  fs.mkdirSync(path.join(o.userData, 'folder.md')); target = path.join(o.userData, 'folder.md');
  assert.equal((await o.act('branding', 'export-guide', {})).code, 'UNSAFE_PATH');
  assert.ok(!fs.readdirSync(o.userData).some(n => n.endsWith('.tmp')));
});

test('브랜딩: latestBrandGuide는 모든 부서에서 가장 최근에 확정한 유효한 가이드를 준다', async t => {
  const o = fixture(t); o.plan();
  const ctx = {store: o.store, member: YUHO.synk_user_id, dept: {id: 'dev001'}, departments: async () => [{id: 'mkt001'}, {id: 'plan01'}, {id: 'dev001'}]};
  assert.equal(await B.latestBrandGuide(ctx), null);
  const gen = async dept => { const r = await o.act('branding', 'generate', {}, dept); await o.act('branding', 'select', {readId: r.readId, optionId: 'a'}, dept); };
  await gen('mkt001'); await gen('plan01');
  assert.equal((await B.latestBrandGuide(ctx)).departmentId, 'plan01');
  await o.act('branding', 'customize', {slogan: '마케팅부가 나중'}, 'mkt001');
  const g = await B.latestBrandGuide(ctx);
  assert.deepEqual([g.departmentId, g.slogan], ['mkt001', '마케팅부가 나중']);
  // 깨진 가이드는 건너뛴다
  const file = path.join(o.dir('branding'), 'list.json'), v = JSON.parse(fs.readFileSync(file, 'utf8'));
  v.selected.option.palette[0].hex = 'url(x)'; fs.writeFileSync(file, JSON.stringify(v));
  assert.equal((await B.latestBrandGuide(ctx)).departmentId, 'plan01');
  const s = await o.snap('branding');
  assert.deepEqual([s.ok, s.broken, s.guide], [true, true, null]);
});

/* ── GPT 6.2 1차 검수 지적(12-04) ── */
test('브랜딩: 다시 만들다 list.json을 쓰는 순간 계정이 바뀌어도 보던 시안과 확정한 시안이 그대로다', async t => {
  let flip = false;
  const o = fixture(t, {io: {...fs.promises, open: async (...a) => { const h = await fs.promises.open(...a); if (flip && path.basename(a[0]).startsWith('.list.json')) o.as(OTHER); return h; }}}); o.plan();
  const readId = await made(o);
  await o.act('branding', 'select', {readId, optionId: 'b'});
  flip = true;
  assert.equal((await o.act('branding', 'generate', {})).code, 'AUTH_CHANGED');
  flip = false; o.as(YUHO);
  assert.equal(fs.readdirSync(path.join(o.dir('branding'), 'reads')).length, 2, '새 이력 파일만 남은 상태다');
  const s = await o.snap('branding');
  assert.deepEqual([s.read.id, s.selected.readId, s.selected.optionId], [readId, readId, 'b']);
  const next = await made(o);
  assert.equal((await o.snap('branding')).read.id, next);
  // 최신 번호가 없으면 폴더에 남은 파일을 시안으로 세우지 않는다
  const file = path.join(o.dir('branding'), 'list.json'), {latestReadId, ...old} = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.equal(latestReadId, next);
  fs.writeFileSync(file, JSON.stringify(old));
  assert.deepEqual([(await o.snap('branding')).broken, (await o.snap('branding')).read], [false, null]);
});

test('사실 검사: 같은 숫자라도 단위나 주장이 다르면 지어낸 것이다', () => {
  for (const [text, source, want] of [['운영 경력 12년', '상품 12종 판매', true], ['상품 12종을 정성껏 만듭니다', '상품 12종 판매', false], ['상품 12 종', '상품 12종', false], ['12년 이어 온 손맛', '112년 전통', true],
    ['누적 12', '상품 12종', true], ['누적 12', '누적 12', false], ['경력이 12', '상품 12', true], ['경력 12년', '경력 12년', false], ['1인을 위한 12 more', '1인, 12', false], ['후\u200d기가 증명', '', true], ['1:1로 배웁니다', '1:1 코칭', false]])
    assert.equal(C.inventsFacts(text, source), want, text + ' / ' + source);
});

/* ── GPT 6.2 2차 검수 지적(12-04) ── */
test('브랜딩: 첫 생성에서 list.json을 쓰기 전에 계정이 바뀌면 시안이 서지 않고, 쓴 뒤에 바뀌면 성공으로 답한다', async t => {
  let at = '', after = false;
  const o = fixture(t, {io: {...fs.promises, renameSync: (a, b) => { fs.renameSync(a, b); if (after && path.basename(b) === 'list.json') o.as(OTHER); }, open: async (...a) => { const h = await fs.promises.open(...a); if (at && path.basename(a[0]).startsWith(at)) o.as(OTHER); return h; }}}); o.plan();
  at = '.list.json';
  assert.equal((await o.act('branding', 'generate', {})).code, 'AUTH_CHANGED');
  o.as(YUHO);
  let s = await o.snap('branding');
  assert.equal(fs.readdirSync(path.join(o.dir('branding'), 'reads')).length, 1);
  assert.deepEqual([s.ok, s.read, s.lastGeneratedAt], [true, null, null]);
  at = ''; after = true;
  const r = await o.act('branding', 'generate', {});
  assert.equal(r.ok, true, JSON.stringify(r));
  o.as(YUHO);
  s = await o.snap('branding');
  assert.deepEqual([s.read.id, s.lastGeneratedAt], [r.readId, s.read.at]);
  assert.equal((await o.act('branding', 'select', {readId: r.readId, optionId: 'b'})).ok, true);
  after = false; o.as(YUHO);
  assert.equal((await o.snap('branding')).selected.optionId, 'b');
  assert.equal(fs.existsSync(path.join(o.dir('branding'), 'state.json')), false);
});

test('사실 검사: 경력과 숫자의 주인을 넓히면 지어낸 것이다', () => {
  for (const [text, source, want] of [['전 직원 경력 12년', '대표 경력 12년', true], ['전직원 12년', '대표 경력 12년', true], ['직원 경력 12년', '대표 경력 12년', true], ['업계 최초 12년', '대표 경력 12년', true], ['모두 12년', '대표 경력 12년', true],
    ['대표 경력 12년의 전문성', '대표 경력 12년', false], ['대표경력 12년', '대표 경력 12년', false], ['전 직원 경력 12년', '전직원 경력 12년', false], ['모두를 위한 강의', '강의', false], ['모두의 강의입니다. 상품 12종', '상품 12종', false], ['경력단절 여성의 강의', '경력단절 여성', false], ['다시 서는 경력단절 여성', '경력단절 여성', false]])
    assert.equal(C.inventsFacts(text, source), want, text + ' / ' + source);
});

/* ── GPT 6.2 3차 검수 지적(12-04) ── */
test('브랜딩: 읽을 수 없는 state.json이 있어도 화면이 열리고, list.json을 남긴 뒤에는 더 쓰지 않는다', async t => {
  const o = fixture(t, {io: {...fs.promises, stat: async f => { if (path.basename(f) === 'state.json') throw Object.assign(new Error('x'), {code: 'EACCES'}); return fs.promises.stat(f); }}}); o.plan();
  const readId = (await o.act('branding', 'generate', {})).readId, file = path.join(o.dir('branding'), 'state.json');
  for (const put of [() => fs.mkdirSync(file), () => { fs.rmdirSync(file); fs.writeFileSync(file, '{깨짐'); }]) {
    put();
    const s = await o.snap('branding');
    assert.deepEqual([s.ok, s.read.id, s.lastGeneratedAt], [true, readId, s.read.at]);
  }
  // 실제 저장소: 저장(이름 바꾸기)한 순간부터 답이 올 때까지 이벤트 루프를 한 번도 넘기지 않는다
  const opened = [], open = fs.promises.open, rm = fs.promises.rm;
  t.after(() => { fs.promises.open = open; fs.promises.rm = rm; });
  const p = fixture(t); p.plan();
  for (let i = 0; i < 12; i += 1) await p.act('branding', 'generate', {});
  let tick = 0, slow = 0;
  fs.promises.open = async (...a) => { opened.push(path.basename(a[0])); return open(...a); };
  fs.promises.rm = async (...a) => { slow += 1; return rm(...a); };
  const real = C.trimReadsSync;
  let trimmed = 0;
  C.trimReadsSync = (...a) => { trimmed += 1; setImmediate(() => { tick += 1; }); return real(...a); };
  try { const r = await p.act('branding', 'generate', {}); assert.deepEqual([r.ok, tick, trimmed], [true, 0, 1]); }
  finally { C.trimReadsSync = real; fs.promises.open = open; fs.promises.rm = rm; }
  assert.equal(slow, 0, '저장한 뒤 임시 파일을 치우려고 기다리지 않는다');
  assert.match(opened.at(-1), /^\.list\.json\./);
  assert.equal(opened.length, 2, '이력과 list.json뿐이다');
  assert.equal(fs.readdirSync(path.join(p.dir('branding'), 'reads')).length, 12);
});

test('사실 검사: 경력은 주인과 기간을 한 쌍으로 본다', () => {
  const src = '대표 경력 12년, 전 직원 경력 3년';
  for (const [text, source, want] of [['전 직원 경력(12년)', src, true], ['대표 경력(12년)', src, false], ['전 직원 경력(3년)', src, false], ['전 직원(경력: 12년)', src, true], ['전 직원 [12년] 경력', src, true], ['대표 경력 12년', '대표 경력(12년), 전 직원 경력(3년)', false], ['전 직원 경력 12년', '대표 경력(12년), 전 직원 경력(3년)', true], ['전 직원 경력 12년', src, true], ['대표 경력 12년', src, false], ['전 직원 경력 3년', src, false], ['대표 경력 3년', src, true], ['전 직원 12년 경력', src, true], ['대표 경력은 약 3년', src, true], ['대표경력 12 년의 손맛', src, false],
    ['전 직원 12년 경력', '전 직원 12년 경력', false], ['개발팀 직원 경력 12년', '영업팀 직원 경력 12년, 개발팀 직원 경력 3년', true], ['대표 경력 12년', '부대표 경력 12년, 대표 경력 3년', true],
    ['대표 업력 6개월', '대표 업력 6개월', false], ['디자인스튜디오대표님 경력 12년', '디자인스튜디오대표님 경력 12년', false], ['3년 경력단절 여성의 강의', '3년 경력단절 여성', false]])
    assert.equal(C.inventsFacts(text, source), want, text + ' / ' + source);
});
