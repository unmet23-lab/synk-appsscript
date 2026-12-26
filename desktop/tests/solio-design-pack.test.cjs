'use strict';
// 솔리오 디자인실 6번째 방 「브랜드 팩」(2026-12-08)의 본체 시험.
// QR 인코더(ISO/IEC 18004, 바이트 모드 M), 팩 저장소(정본과 키트로 5종 생성, 칸 고치기, 회원 격리, 세션 확인, 내보내기 7종)와
// 디자인실 본체 호스트 연결(snapshot().pack, packGenerate, packUpdate, packExport, accountChanged)을 본다. 자료는 모두 합성이다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');

const Q = require('../src/solio-qr-svg.cjs');
const H = require('../src/office-homepage-html.cjs');
const C = require('../src/solio-design-common.cjs');
const {createDesignPack, PACK_MODULES, EXPORT_FORMATS, AI_MODULES, publicHttps, keyOf, romanize} = require('../src/solio-design-pack.cjs');
const {createDesktopSolioDesign} = require('../src/solio-design-desktop.cjs');

const BANNED = /[\u00B7\u2014]|Claude Code/;
const POSIX = process.platform !== 'win32';
const WHO_A = {id: 'member-a', subjectHash: C.memberSubjectHash('member-a'), generation: 1};
const WHO_B = {id: 'member-b', subjectHash: C.memberSubjectHash('member-b'), generation: 1};
const CANON = Object.freeze({
  canonReady: true, brandName: '달빛 공방', oneLiner: '매달 새 그릇을 받아 보는 생활 도자기 구독', products: ['손잡이 머그', '오븐 접시'], industry: ['생활 도자기'],
  targetCustomers: ['자취하는 1인 가구'], customerPain: '예쁜 그릇은 비싸고 금방 질립니다', solution: '매달 다른 유약의 그릇 한 점을 집 앞으로 보냅니다',
  pricing: '월 19,000원 구독, 언제든 해지', differentiators: ['작가가 직접 빚은 한정 수량', '깨지면 한 번 무료 교환'], proof: '', conversionGoal: '첫 달 구독 신청',
  brandMood: '따뜻하고 차분한', voiceTone: '다정한 존댓말', visualKeywords: ['흙빛', '자연광'], avoidStyle: '번쩍이는 네온',
});
const KIT = Object.freeze({brandName: '달빛 공방', palette: {primary: '#2B2118', secondary: '#6B5A4A', accent: '#B5643C', surface: '#F6EFE6', ink: '#1A1410'},
  tagline: '매일 쓰는 그릇을 천천히', voice: '다정하게', typography: {heading: 'Noto Serif KR', body: 'SUIT'}});
const NOW = () => Date.UTC(2026, 11, 8, 3, 0);

async function tmp(t) {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'sdp-'));
  t.after(() => fsp.rm(dir, {recursive: true, force: true}));
  return dir;
}
function fakeSave(dir) {
  const calls = [];
  return {calls, saveFile: async ({defaultName, filters}) => { calls.push({defaultName, filters}); return path.join(dir, defaultName); }};
}

/* ── 1. QR 인코더 ── */
test('qr: a public URL becomes a version 1~10 ECC-M matrix with three 7x7 finders, separators, timing and the dark module', () => {
  const r = Q.encodeQrMatrix('https://synk.im');
  assert.equal(r.ok, true);
  assert.equal(r.version, 2);
  assert.equal(r.size, 25);
  const m = r.modules;
  const finderOk = (x0, y0) => {
    for (let y = 0; y < 7; y++) for (let x = 0; x < 7; x++) {
      const d = Math.max(Math.abs(x - 3), Math.abs(y - 3));
      assert.equal(m[y0 + y][x0 + x], d !== 2, `finder ${x0},${y0} at ${x},${y}`);
    }
  };
  finderOk(0, 0); finderOk(r.size - 7, 0); finderOk(0, r.size - 7);
  // 분리대(파인더 바깥 한 줄)는 밝다
  for (let i = 0; i < 8; i++) { assert.equal(m[7][i], false); assert.equal(m[i][7], false); assert.equal(m[7][r.size - 1 - i], false); assert.equal(m[r.size - 8][i], false); }
  // 타이밍 줄은 번갈아 가고 다크 모듈은 늘 어둡다
  for (let i = 8; i < r.size - 8; i++) { assert.equal(m[6][i], i % 2 === 0); assert.equal(m[i][6], i % 2 === 0); }
  assert.equal(m[r.size - 8][8], true);
  // 버전 2의 정렬 패턴 가운데(18,18)
  assert.equal(m[18][18], true);
  assert.equal(m[17][18], false);
  assert.equal(m[16][18], true);
  // 형식 정보(15비트)는 두 자리에 같은 값으로 적힌다
  const fmt = Q.formatBits(r.mask);
  const bitsA = [];
  for (let i = 0; i <= 5; i++) bitsA.push(m[i][8]);
  const bitsB = [];
  for (let i = 0; i < 8; i++) bitsB.push(m[8][r.size - 1 - i]);
  for (let i = 0; i < 6; i++) assert.equal(bitsA[i], ((fmt >>> i) & 1) === 1);
  for (let i = 0; i < 8; i++) assert.equal(bitsB[i], ((fmt >>> i) & 1) === 1);
});

test('qr: Reed-Solomon, capacity table, version info from 7 and the length limit', () => {
  // ECC 10낱말 생성 다항식(ISO 18004 부록 A의 첫 계수 α^251 = 216)
  assert.equal(Q.rsDivisor(10)[0], 216);
  assert.deepEqual([1, 2, 7, 10, 18].map(Q.byteCapacity), [14, 26, 122, 213, 560]);
  assert.deepEqual(Q.ALIGN_POS[7], [6, 22, 38]);
  assert.deepEqual(Q.ALIGN_POS[18], [6, 30, 56, 82]);
  const long = Q.encodeQrMatrix('https://example.com/' + 'a'.repeat(150));
  assert.equal(long.ok, true);
  assert.ok(long.version >= 7);
  assert.equal(Q.encodeQrMatrix('https://example.com/' + 'a'.repeat(193)).version, 10, '213바이트까지는 버전 10');
  assert.equal(Q.encodeQrMatrix('https://example.com/' + 'a'.repeat(492)).version, 18, '512바이트 주소도 버전 18 안에 들어간다');
  assert.equal(Q.encodeQrMatrix('https://example.com/' + 'a'.repeat(540)).version, 18, '560바이트까지는 버전 18');
  assert.deepEqual(Q.encodeQrMatrix('https://example.com/' + 'a'.repeat(541)), {ok: false, code: 'TOO_LONG'});
  assert.deepEqual(Q.encodeQrMatrix(''), {ok: false, code: 'VALUE'});
  assert.deepEqual(Q.renderQrSvg('x'.repeat(600)), {ok: false, code: 'TOO_LONG'});
  // 한글 주소는 UTF-8 바이트로 싣는다
  assert.equal(Q.encodeQrMatrix('https://예시.kr/브랜드팩').ok, true);
});

test('qr: the SVG uses only svg, rect and path with a 4 module quiet zone and passes sanitizeHomepageHtml untouched', () => {
  const r = Q.renderQrSvg('https://synk.im/pack', {dark: '#1A1410', label: '달빛 공방 QR'});
  assert.equal(r.ok, true);
  const n = r.size + 8;
  assert.ok(r.svg.startsWith(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n} ${n}" width="220" height="220" role="img" aria-label="달빛 공방 QR">`));
  assert.deepEqual([...new Set(r.svg.match(/<\/?([a-z]+)/g).map(x => x.replace(/[</]/g, '')))].sort(), ['path', 'rect', 'svg']);
  assert.ok(Buffer.byteLength(r.svg) < 4096);
  const doc = H.sanitizeHomepageHtml(`<!doctype html><html><head><title>q</title></head><body>${r.svg}</body></html>`);
  const d = r.svg.match(/ d="([^"]+)"/)[1];
  assert.ok(doc.includes(` d="${d}"`), '경로가 그대로 남는다');
  assert.ok(doc.includes('fill="#1A1410"') && doc.includes(`viewbox="0 0 ${n} ${n}"`));
  // 안전하지 않은 색은 기본색으로
  assert.ok(Q.renderQrSvg('https://synk.im', {dark: 'red;x'}).svg.includes('#111113'));
});

/* ── 2. 팩 저장소 ── */
test('pack: canon and brand kit fill all five assets with no AI (30 presets, 3 hooks, sanitized certificate, 3 tracks, sanitized QR widget)', async t => {
  const root = await tmp(t);
  const pack = createDesignPack({root, now: NOW});
  const s = await pack.snapshot(WHO_A, {canonBrief: CANON, brandKit: KIT});
  assert.equal(s.saved, false, '아직 저장하지 않은 판은 메모리에서만 짓는다');
  assert.equal(fs.existsSync(path.join(root, WHO_A.subjectHash, 'pack', 'state.json')), false);
  assert.deepEqual(s.modules, PACK_MODULES);
  // 프리셋 30종: 상세 10, 시즌 10, SNS 10. 번호와 제목은 지시서 순서 그대로
  assert.equal(s.presets.items.length, 30);
  assert.deepEqual(['detail', 'season', 'sns'].map(c => s.presets.items.filter(x => x.cat === c).length), [10, 10, 10]);
  assert.deepEqual(s.presets.items.map(x => x.no), Array.from({length: 30}, (_, i) => String(i + 1).padStart(2, '0')));
  assert.deepEqual([s.presets.items[0].title, s.presets.items[9].title, s.presets.items[10].title, s.presets.items[19].title, s.presets.items[20].title, s.presets.items[29].title],
    ['정면 히어로 패키지', '상세 하단 신뢰 마무리 컷', '봄 햇살 창가 에디토리얼', '밤 도시 무드 캠페인 컷', '릴스 커버 시선 고정 컷', '자사몰 배너 와이드 컷']);
  for (const x of s.presets.items) {
    for (const w of ['달빛 공방', '손잡이 머그', '따뜻하고 차분한', '#2B2118', '#B5643C', s.inputs.presets.loraTrigger, '0.80', x.ratio]) assert.ok(x.prompt.includes(w), `${x.no} ${w}`);
    assert.ok(x.negative.includes('번쩍이는 네온'));
  }
  assert.equal(s.presets.guidebook.steps.length, 4);
  // 훅 3종: 접사, 공감 질문(정본의 고객 고민), 시선 고정
  assert.deepEqual(s.hooks.items.map(x => [x.key, x.type]), [['A', '제품 접사 충격형'], ['B', '공감 질문형'], ['C', '모델 시선 고정형']]);
  assert.ok(s.hooks.items[1].hook.includes('예쁜 그릇은 비싸고 금방 질립니다'));
  assert.ok(s.hooks.items.every(x => x.beats.length === 2 && x.beats[0].t === '0~1초' && x.beats[1].t === '1~3초' && x.safeZone && x.script.includes('내레이션')));
  assert.deepEqual(Object.keys(s.hooks.aspectGuides), ['9:16', '1:1', '16:9']);
  // 보증서: 무해화를 지난 자립형 문서, 인쇄 스타일, 등록 번호와 64자리 지문
  const cert = s.certificate.html;
  assert.equal(H.sanitizeHomepageHtml(cert, {tidy: true}), cert, '무해화를 한 번 더 지나도 그대로다');
  assert.ok(cert.startsWith('<!doctype html>') && cert.includes('@media print') && cert.includes('전속 IP 안전 보증서'));
  assert.match(s.inputs.certificate.exclusiveId, /^SYNK-IP-2026-[0-9A-F]{8}$/);
  assert.ok(cert.includes(s.inputs.certificate.exclusiveId));
  assert.match(s.certificate.loraHash, /^[0-9a-f]{64}$/);
  assert.ok(cert.includes(s.certificate.loraHash) && cert.includes('확인 전'), '점검 스위치를 켜기 전에는 통과라고 쓰지 않는다');
  // 사운드 3트랙(징글 3초, 등장음 1.8초, 폴리 2.8초)과 C 장조 으뜸화음
  assert.deepEqual(s.sound.tracks.map(x => [x.key, x.seconds]), [['jingle', 3], ['mascot', 1.8], ['foley', 2.8]]);
  assert.deepEqual(s.sound.tracks[0].preview.notes, [261.63, 329.63, 392]);
  assert.ok(s.sound.tracks.every(x => x.prompt.includes('108') || x.prompt.includes('C Major')));
  // QR 앰배서더: details 대화형 Q&A(첫 질문만 열림), 실제 QR SVG, 정본에서 채운 FAQ 3개
  const amb = s.ambassador.html;
  assert.equal(H.sanitizeHomepageHtml(amb, {tidy: true}), amb);
  assert.equal((amb.match(/<details/g) || []).length, 3);
  assert.equal((amb.match(/<details class="qa" open="">/g) || []).length, 1);
  assert.ok(amb.includes('<svg') && amb.includes('<path') && !/<script/i.test(amb));
  assert.ok(s.ambassador.qrSvg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"'));
  assert.deepEqual(s.inputs.ambassador.faqs.map(f => f.q), ['손잡이 머그는 어떤 상품인가요?', '가격과 구성은 어떻게 되나요?', '달빛 공방만의 다른 점은 무엇인가요?']);
  assert.equal(s.inputs.ambassador.faqs[1].a, '월 19,000원 구독, 언제든 해지');
  assert.equal(s.inputs.ambassador.targetUrl, 'https://synk.im/');
  // 화면과 문서로 나가는 글에 금지 글자가 없다
  assert.ok(!BANNED.test(JSON.stringify(s)), '가운뎃점, 줄표, 옛 도구 이름이 없다');
  // 정본과 키트가 없어도 무너지지 않는다
  const bare = await pack.snapshot(WHO_A, {});
  assert.equal(bare.presets.items.length, 30);
  assert.equal(bare.brandName, '우리 브랜드');
});

test('pack: generate saves 0600 state under SolioDesign/<hash>/pack, update edits each module and survives a reread', async t => {
  const root = await tmp(t);
  const pack = createDesignPack({root, now: NOW});
  const g = await pack.generate(WHO_A, {canonBrief: CANON, brandKit: KIT, isCurrent: () => true});
  assert.equal(g.ok, true);
  assert.equal(g.pack.saved, true);
  const file = path.join(root, WHO_A.subjectHash, 'pack', 'state.json');
  assert.ok(fs.existsSync(file));
  if (POSIX) assert.equal(fs.statSync(file).mode & 0o777, 0o600);
  const edits = {
    presets: {subjectName: '달이', loraTrigger: 'DALI_MOON_V2', loraWeight: '0.72', studioUrl: 'https://studio.synk.im/dali'},
    hooks: {productFocus: '손잡이 머그, 손에 꼭 맞는 곡선', campaignGoal: '첫 달 구독 신청', aspect: '1:1'},
    certificate: {brandName: '달빛 공방', modelName: '달이', exclusiveId: 'SYNK-IP-2026-ABCD1234', loraHash: 'A'.repeat(64), assetScope: '전용 LoRA 학습 파일', mediaScope: '자사몰 상세페이지', similarityChecked: true, exclusiveLocked: true},
    sound: {soundMood: '맑고 포근한', tempoBpm: 96, keySignature: 'A minor', instruments: '마림바와 첼로'},
    ambassador: {personaName: '달이', roleLine: '달빛 공방 안내 담당', greeting: '안녕하세요, 달이입니다.', targetUrl: 'https://moon.example.kr/shop', voiceTone: '차분한 존댓말',
      faqs: [{q: '배송은 언제 오나요?', a: '매달 첫째 주 화요일에 보냅니다.'}, {q: '해지는 어떻게 하나요?', a: '마이페이지에서 바로 해지할 수 있습니다.'}, {q: '선물도 되나요?', a: '받는 분 주소로 보낼 수 있습니다.'}, {q: '깨지면요?', a: '한 번 무료로 바꿔 드립니다.'}]},
  };
  for (const [module, patch] of Object.entries(edits)) {
    const r = await pack.update(WHO_A, {module, patch, canonBrief: CANON, brandKit: KIT, isCurrent: () => true});
    assert.equal(r.ok, true, module + JSON.stringify(r));
  }
  const again = await createDesignPack({root, now: NOW}).snapshot(WHO_A, {canonBrief: CANON, brandKit: KIT});
  assert.equal(again.inputs.presets.loraTrigger, 'DALI_MOON_V2');
  assert.equal(again.inputs.presets.loraWeight, '0.72');
  assert.ok(again.presets.items[0].prompt.startsWith('DALI_MOON_V2, 달이,'));
  assert.ok(again.presets.guidebook.steps[3].includes('https://studio.synk.im/dali'));
  assert.equal(again.hooks.aspect, '1:1');
  assert.ok(again.hooks.items[0].safeZone.includes('가운데 80%'));
  assert.equal(again.certificate.loraHash, 'a'.repeat(64), '직접 넣은 지문은 소문자로 맞춰 쓴다');
  assert.ok(again.certificate.html.includes('SYNK-IP-2026-ABCD1234') && again.certificate.html.includes('통과'));
  assert.equal(again.sound.key, 'A Minor');
  assert.deepEqual(again.sound.tracks[0].preview.notes, [440, 523.25, 659.26]);
  assert.equal(again.inputs.ambassador.faqs.length, 4);
  assert.equal((again.ambassador.html.match(/<details/g) || []).length, 4);
  assert.ok(again.ambassador.html.includes('https://moon.example.kr/shop'));
  // 다시 채우기는 그 모듈만 정본으로 돌리고, 대상 모델명과 지문이 바뀌면 이전 점검 표시는 승계하지 않으며 발급한 등록 번호는 지킨다(GA2)
  const re = await pack.generate(WHO_A, {module: 'certificate', canonBrief: CANON, brandKit: KIT, isCurrent: () => true});
  assert.equal(re.ok, true);
  assert.deepEqual([re.pack.inputs.certificate.modelName, re.pack.inputs.certificate.similarityChecked, re.pack.inputs.certificate.exclusiveLocked, re.pack.inputs.certificate.exclusiveId], ['달빛 공방 전속 모델', false, false, 'SYNK-IP-2026-ABCD1234']);
  assert.equal(re.pack.inputs.presets.subjectName, '달이', '다른 모듈은 그대로다');
  assert.equal(keyOf('F# minor').name, 'F# Minor');
  assert.equal(keyOf('F♯ minor').name, 'F# Minor');
  assert.equal(keyOf('B♭ major').name, 'Bb Major');
});

test('pack: bad values are refused whole (javascript:, http:, private hosts, out of range numbers, unknown fields, bad FAQ lists) and secrets never land', async t => {
  const root = await tmp(t);
  const pack = createDesignPack({root, now: NOW});
  const up = (module, patch) => pack.update(WHO_A, {module, patch, canonBrief: CANON, brandKit: KIT, isCurrent: () => true});
  for (const url of ['javascript:alert(1)', 'http://plain.example.com', 'https://localhost/a', 'https://192.168.0.2/x', 'https://user:pw@shop.example.com', 'https://nodot', 'data:text/html,1'])
    assert.deepEqual(await up('ambassador', {targetUrl: url}), {ok: false, code: 'VALUE'}, url);
  assert.deepEqual(await up('presets', {studioUrl: 'http://studio.example.com'}), {ok: false, code: 'VALUE'});
  assert.equal((await up('presets', {studioUrl: ''})).ok, true, '스튜디오 주소는 비울 수 있다');
  for (const [module, patch] of [['sound', {tempoBpm: 59}], ['sound', {tempoBpm: 181}], ['sound', {tempoBpm: 100.5}], ['presets', {loraWeight: '0.49'}], ['presets', {loraWeight: 1.2}],
    ['certificate', {loraHash: 'xyz'}], ['certificate', {similarityChecked: 'yes'}], ['hooks', {aspect: '4:3'}], ['hooks', {path: 'C:/x'}], ['ambassador', {faqs: []}],
    ['ambassador', {faqs: Array.from({length: 6}, () => ({q: '질문', a: '답'}))}], ['ambassador', {faqs: [{q: '질문', a: '답', extra: 1}]}], ['nope', {a: 1}], ['presets', {}]])
    assert.equal((await up(module, patch)).ok, false, `${module} ${JSON.stringify(patch)}`);
  assert.deepEqual(publicHttps('https://Shop.Example.com/a?b=1'), 'https://shop.example.com/a?b=1');
  // 비밀값은 저장 전에 막는다
  assert.deepEqual(await up('hooks', {productFocus: 'sk-ant-api03-' + 'x'.repeat(40)}), {ok: false, code: 'SECRET_DETECTED'});
  assert.deepEqual(await up('ambassador', {faqs: [{q: '키', a: 'AQ.' + 'b'.repeat(30)}]}), {ok: false, code: 'SECRET_DETECTED'});
  const file = path.join(root, WHO_A.subjectHash, 'pack', 'state.json');
  const disk = fs.readFileSync(file, 'utf8');
  assert.ok(!disk.includes('sk-ant') && !disk.includes('AQ.'));
  // 손상된 판은 CORRUPT로 멈추고 덮어쓰지 않는다
  fs.writeFileSync(file, '{broken');
  await assert.rejects(pack.snapshot(WHO_A, {}), e => e.code === 'CORRUPT');
  assert.deepEqual(await up('hooks', {campaignGoal: '구독'}), {ok: false, code: 'CORRUPT'});
  assert.equal(fs.readFileSync(file, 'utf8'), '{broken');
});

test('pack: members are isolated, and a session change (isCurrent false) returns AUTH_CHANGED without touching disk', async t => {
  const root = await tmp(t);
  const pack = createDesignPack({root, now: NOW});
  await pack.update(WHO_A, {module: 'presets', patch: {subjectName: '에이 모델'}, canonBrief: CANON, brandKit: KIT, isCurrent: () => true});
  const b = await pack.snapshot(WHO_B, {canonBrief: CANON, brandKit: KIT});
  assert.equal(b.saved, false);
  assert.equal(b.inputs.presets.subjectName, '달빛 공방 전속 모델');
  assert.equal((await pack.snapshot(WHO_A, {canonBrief: CANON, brandKit: KIT})).inputs.presets.subjectName, '에이 모델');
  const bFile = path.join(root, WHO_B.subjectHash, 'pack', 'state.json');
  assert.deepEqual(await pack.generate(WHO_B, {canonBrief: CANON, brandKit: KIT, isCurrent: () => false}), {ok: false, code: 'AUTH_CHANGED'});
  assert.deepEqual(await pack.update(WHO_B, {module: 'hooks', patch: {aspect: '16:9'}, canonBrief: CANON, isCurrent: () => false}), {ok: false, code: 'AUTH_CHANGED'});
  assert.equal(fs.existsSync(bFile), false);
  // 저장 직전에 세션이 바뀌어도(처음엔 참, 나중엔 거짓) 쓰지 않는다
  let n = 0;
  assert.deepEqual(await pack.update(WHO_B, {module: 'hooks', patch: {aspect: '16:9'}, canonBrief: CANON, isCurrent: () => n++ < 1}), {ok: false, code: 'AUTH_CHANGED'});
  assert.equal(fs.existsSync(bFile), false);
});

test('pack: AI polish needs a connected AI, keeps state on failure, and only polishes hooks, sound and ambassador copy', async t => {
  const root = await tmp(t);
  const none = createDesignPack({root, now: NOW});
  await none.generate(WHO_A, {canonBrief: CANON, brandKit: KIT, isCurrent: () => true});
  const file = path.join(root, WHO_A.subjectHash, 'pack', 'state.json');
  const before = fs.readFileSync(file, 'utf8');
  assert.deepEqual(await none.generate(WHO_A, {module: 'hooks', useAi: true, canonBrief: CANON, brandKit: KIT}), {ok: false, code: 'NO_AI'});
  const failing = createDesignPack({root, now: NOW, llm: {runJson: async () => ({ok: false, code: 'NO_AI'})}});
  assert.deepEqual(await failing.generate(WHO_A, {module: 'all', useAi: true, canonBrief: CANON, brandKit: KIT}), {ok: false, code: 'NO_AI'});
  const junk = createDesignPack({root, now: NOW, llm: {runJson: async () => ({ok: true, value: {hooks: {A: {hook: 'x'}}}})}});
  assert.deepEqual(await junk.generate(WHO_A, {module: 'hooks', useAi: true, canonBrief: CANON, brandKit: KIT}), {ok: false, code: 'AI_SCHEMA'});
  assert.equal(fs.readFileSync(file, 'utf8'), before, '실패하면 저장된 판을 건드리지 않는다');
  assert.deepEqual(await none.generate(WHO_A, {module: 'presets', useAi: true, canonBrief: CANON}), {ok: false, code: 'VALUE'}, '프리셋은 AI로 다듬지 않는다');
  assert.deepEqual(await none.generate(WHO_A, {module: 'logo', canonBrief: CANON}), {ok: false, code: 'VALUE'});
  const seen = [];
  const good = createDesignPack({root, now: NOW, llm: {runJson: async ({prompt, schema}) => {
    seen.push({prompt, required: schema.required});
    const hook = k => ({hook: `${k} 다듬은 첫 장면 · 강조`, develop: `${k} 다듬은 전개`, caption: `${k} 자막`, narration: `${k} 내레이션`});
    return {ok: true, value: {hooks: {A: hook('A'), B: hook('B'), C: hook('C')}}, provider: 'claude'};
  }}});
  const r = await good.generate(WHO_A, {module: 'hooks', useAi: true, canonBrief: CANON, brandKit: KIT, isCurrent: () => true});
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual(seen[0].required, ['hooks']);
  assert.ok(seen[0].prompt.includes('달빛 공방') && seen[0].prompt.includes('지어내지 않는다'));
  assert.equal(r.pack.hooks.items[0].hook, 'A 다듬은 첫 장면, 강조', 'AI 글의 가운뎃점도 걸러 넣는다');
  assert.equal(r.pack.polished.hooks, true);
  assert.equal(r.pack.inputs.presets.subjectName, '달빛 공방 전속 모델', '다듬기는 입력 칸을 바꾸지 않는다');
  // 훅 칸을 고치면 어긋난 AI 문구는 버리고 다시 짓는다
  const u = await good.update(WHO_A, {module: 'hooks', patch: {aspect: '16:9'}, canonBrief: CANON, brandKit: KIT, isCurrent: () => true});
  assert.equal(u.pack.polished.hooks, false);
  // AI 답에 비밀값이 섞이면 저장하지 않는다
  const leak = createDesignPack({root, now: NOW, llm: {runJson: async () => ({ok: true, value: {ambassador: {greeting: 'sk-ant-api03-' + 'z'.repeat(40), answers: ['a', 'b', 'c']}}})}});
  assert.deepEqual(await leak.generate(WHO_A, {module: 'ambassador', useAi: true, canonBrief: CANON, brandKit: KIT}), {ok: false, code: 'AI'});
});

test('pack: exportArtifact sends the first seven formats through saveText only, with fixed names and no paths back to the caller', async t => {
  const root = await tmp(t);
  const out = await tmp(t);
  const pack = createDesignPack({root, now: NOW});
  await pack.generate(WHO_A, {canonBrief: CANON, brandKit: KIT, isCurrent: () => true});
  const s = fakeSave(out);
  const names = {};
  // 처음 일곱 형식(새 열한 형식은 아래 「18종」 시험이 본다)
  assert.deepEqual(EXPORT_FORMATS.slice(0, 7), ['presets-json', 'presets-md', 'hooks-md', 'certificate-html', 'sound-md', 'ambassador-html', 'ambassador-qr-svg']);
  for (const format of EXPORT_FORMATS.slice(0, 7)) {
    const r = await pack.exportArtifact(WHO_A, {format, canonBrief: CANON, brandKit: KIT, saveFile: s.saveFile, isCurrent: () => true});
    assert.equal(r.ok, true, format);
    assert.deepEqual(Object.keys(r).sort(), ['fileName', 'ok'], '경로를 돌려주지 않는다');
    names[format] = r.fileName;
  }
  assert.deepEqual(names, {
    'presets-json': '솔리오_브랜드팩_촬영프리셋.json', 'presets-md': '솔리오_브랜드팩_가이드북.md', 'hooks-md': '솔리오_브랜드팩_첫3초훅.md', 'certificate-html': '솔리오_전속IP_보증서.html',
    'sound-md': '솔리오_브랜드팩_시그니처사운드.md', 'ambassador-html': '솔리오_QR앰배서더_위젯.html', 'ambassador-qr-svg': '솔리오_QR앰배서더.svg'});
  const json = JSON.parse(fs.readFileSync(path.join(out, names['presets-json']), 'utf8'));
  assert.equal(json.presets.length, 30);
  assert.equal(json.guidebook.length, 4);
  assert.ok(fs.readFileSync(path.join(out, names['presets-md']), 'utf8').includes('### 30 자사몰 배너 와이드 컷'));
  assert.ok(fs.readFileSync(path.join(out, names['hooks-md']), 'utf8').includes('## 훅 B. 공감 질문형'));
  assert.ok(fs.readFileSync(path.join(out, names['sound-md']), 'utf8').includes('마스코트 전용 등장음'));
  const html = fs.readFileSync(path.join(out, names['certificate-html']), 'utf8');
  assert.equal(H.sanitizeHomepageHtml(html, {tidy: true}), html);
  assert.ok(fs.readFileSync(path.join(out, names['ambassador-qr-svg']), 'utf8').startsWith('<svg xmlns='));
  assert.deepEqual(s.calls.map(c => c.filters[0].extensions[0]), ['json', 'md', 'md', 'html', 'md', 'html', 'svg']);
  assert.deepEqual(await pack.exportArtifact(WHO_A, {format: 'exe', saveFile: s.saveFile}), {ok: false, code: 'VALUE'});
  assert.deepEqual(await pack.exportArtifact(WHO_A, {format: 'hooks-md', saveFile: s.saveFile, isCurrent: () => false}), {ok: false, code: 'AUTH_CHANGED'});
  assert.deepEqual(await pack.exportArtifact(WHO_A, {format: 'hooks-md'}), {ok: false, code: 'NOT_AVAILABLE'});
});

/* ── 3. 디자인실 본체 호스트 ── */
async function desktop(t) {
  const base = await tmp(t);
  const userData = path.join(base, 'ud');
  const homeDir = path.join(base, 'home');
  const out = path.join(base, 'out');
  await Promise.all([userData, homeDir, out].map(d => fsp.mkdir(d, {recursive: true})));
  let auth = {signedIn: true, account: {synk_user_id: 'member-a'}, sessionGeneration: 1};
  const sockDir = POSIX ? await fsp.mkdtemp('/tmp/sdp-') : null;
  if (sockDir) t.after(() => fsp.rm(sockDir, {recursive: true, force: true}));
  const socketPath = POSIX ? path.join(sockDir, 'd.sock') : `\\\\.\\pipe\\synk-solio-design-pack-test-${process.pid}-${Date.now()}`;
  const saved = fakeSave(out);
  const changes = [];
  const host = createDesktopSolioDesign({userData, getAuthState: () => auth, homeDir, appDataDir: path.join(homeDir, 'AppData'), nodeExecutable: process.execPath,
    saveFile: saved.saveFile, onChanged: () => changes.push(1), archiveDir: path.join(base, 'archive'),
    deps: {llm: {runJson: async () => ({ok: false, code: 'NO_AI'}), describe: () => ({mode: 'none', cliProviders: [], byokProviders: [], imageProviders: [], notice: ''}), pickJudge: () => null},
      images: null, fetchSignals: null, socketPath, canonicalDesignBrief: async () => CANON, now: NOW}});
  t.after(() => host.close().catch(() => {}));
  return {host, userData, out, saved, changes, as: id => { auth = {signedIn: true, account: {synk_user_id: id}, sessionGeneration: auth.sessionGeneration + 1}; }};
}

test('desktop: snapshot carries pack, packGenerate / packUpdate / packExport work through asMember, and switching accounts isolates the pack', async t => {
  const d = await desktop(t);
  const snap = await d.host.snapshot();
  assert.equal(snap.ok, true);
  assert.ok(snap.pack && snap.pack.presets.items.length === 30 && snap.pack.saved === false);
  assert.equal(snap.pack.brandName, '달빛 공방');
  assert.ok(!JSON.stringify(snap.pack).includes(d.userData), '렌더러에 경로를 보내지 않는다');
  assert.deepEqual(await d.host.packGenerate({module: 'logo'}), {ok: false, code: 'VALUE'});
  assert.deepEqual(await d.host.packGenerate({useAi: 'yes'}), {ok: false, code: 'VALUE'});
  const g = await d.host.packGenerate({module: 'all', useAi: false});
  assert.equal(g.ok, true);
  assert.ok(d.changes.length >= 1, '바뀌면 화면에 알린다');
  assert.deepEqual(await d.host.packGenerate({module: 'hooks', useAi: true}), {ok: false, code: 'NO_AI'});
  assert.deepEqual(await d.host.packUpdate({module: 'ambassador', patch: {targetUrl: 'javascript:x'}}), {ok: false, code: 'VALUE'});
  assert.deepEqual(await d.host.packUpdate({module: 'hooks', patch: 'x'}), {ok: false, code: 'VALUE'});
  const u = await d.host.packUpdate({module: 'presets', patch: {subjectName: '달이'}});
  assert.equal(u.ok, true);
  assert.equal((await d.host.snapshot()).pack.inputs.presets.subjectName, '달이');
  assert.deepEqual(await d.host.packExport({format: 'bad'}), {ok: false, code: 'VALUE'});
  const ex = await d.host.packExport({format: 'ambassador-qr-svg'});
  assert.deepEqual(ex, {ok: true, fileName: '솔리오_QR앰배서더.svg'});
  // 계정을 바꾸면 다른 회원의 팩이 보이지 않는다
  d.as('member-b');
  await d.host.accountChanged();
  const other = await d.host.snapshot();
  assert.equal(other.ok, true);
  assert.equal(other.pack.saved, false);
  assert.equal(other.pack.inputs.presets.subjectName, '달빛 공방 전속 모델');
  // 손상된 팩 판은 팩 칸에만 오류로 담고 다른 방은 연다
  const packFile = path.join(d.userData, 'SolioDesign', C.memberSubjectHash('member-b'), 'pack', 'state.json');
  await d.host.packGenerate({});
  fs.writeFileSync(packFile, 'nope');
  const broken = await d.host.snapshot();
  assert.equal(broken.ok, true);
  assert.deepEqual(broken.pack, {ok: false, code: 'CORRUPT'});
  assert.ok(broken.brand && broken.refs, '다른 방 판은 그대로다');
});

test('carbon review regressions (A1~A4): 512B QR URLs work, percent-encoded overflow refused, stale AI polish conflicts, presets reset clears hook polish', async t => {
  const root = await tmp(t);
  let tick = NOW();
  const nextNow = () => { tick += 1000; return tick; };
  // A1: 300~512바이트 UTM 긴 주소도 QR SVG와 내보내기가 정상 생성된다
  const pack = createDesignPack({root, now: nextNow});
  const utmUrl = 'https://example.com/landing?' + 'utm_param=' + 'a'.repeat(320);
  const u1 = await pack.update(WHO_A, {module: 'ambassador', patch: {targetUrl: utmUrl}, canonBrief: CANON, brandKit: KIT});
  assert.equal(u1.ok, true);
  assert.ok(u1.pack.ambassador.qrSvg.startsWith('<svg') && u1.pack.ambassador.qrVersion >= 13);
  assert.ok(u1.pack.ambassador.html.includes('<svg'));
  // A2: 퍼센트 인코딩 뒤 512바이트를 넘는 한글 주소는 저장 전에 거절한다
  const overKorean = 'https://example.com/' + '가'.repeat(60);
  assert.equal(publicHttps(overKorean), null);
  assert.deepEqual(await pack.update(WHO_A, {module: 'ambassador', patch: {targetUrl: overKorean}, canonBrief: CANON, brandKit: KIT}), {ok: false, code: 'VALUE'});
  // A4: presets 초기화 시 어긋난 hooks AI 문구도 함께 지운다
  let resolveAi;
  const aiPack = createDesignPack({root, now: nextNow, llm: {runJson: async () => new Promise(r => { resolveAi = r; })}});
  const pInit = aiPack.generate(WHO_A, {module: 'hooks', useAi: true, canonBrief: CANON, brandKit: KIT});
  // A3: AI 대기 중 update가 먼저 저장되면 뒤늦은 AI 응답은 VERSION_CONFLICT로 거절하고 덮어쓰지 않는다
  await new Promise(r => setImmediate(r));
  const mid = await aiPack.update(WHO_A, {module: 'hooks', patch: {productFocus: '새 주력 상품'}, canonBrief: CANON, brandKit: KIT});
  assert.equal(mid.ok, true);
  resolveAi({ok: true, value: {hooks: {
    A: {hook: '옛 훅A', develop: '옛 전개A', caption: '옛 자막A', narration: '옛 내레이션A'},
    B: {hook: '옛 훅B', develop: '옛 전개B', caption: '옛 자막B', narration: '옛 내레이션B'},
    C: {hook: '옛 훅C', develop: '옛 전개C', caption: '옛 자막C', narration: '옛 내레이션C'},
  }}});
  assert.deepEqual(await pInit, {ok: false, code: 'VERSION_CONFLICT'});
  assert.equal((await aiPack.snapshot(WHO_A, {canonBrief: CANON, brandKit: KIT})).inputs.hooks.productFocus, '새 주력 상품');
  // 정상 AI 다듬기 뒤 presets만 초기화하면 hooks polish도 정리된다
  const okPack = createDesignPack({root, now: nextNow, llm: {runJson: async () => ({ok: true, value: {hooks: {
    A: {hook: '다듬은 훅A', develop: '전개A', caption: '자막A', narration: '내레이션A'},
    B: {hook: '다듬은 훅B', develop: '전개B', caption: '자막B', narration: '내레이션B'},
    C: {hook: '다듬은 훅C', develop: '전개C', caption: '자막C', narration: '내레이션C'},
  }}})}});
  const pol = await okPack.generate(WHO_A, {module: 'hooks', useAi: true, canonBrief: CANON, brandKit: KIT});
  assert.equal(pol.ok, true);
  assert.equal(pol.pack.polished.hooks, true);
  const resetPresets = await okPack.generate(WHO_A, {module: 'presets', useAi: false, canonBrief: CANON, brandKit: KIT});
  assert.equal(resetPresets.ok, true);
  assert.equal(resetPresets.pack.polished.hooks, false, '프리셋 초기화 시 이전 모델명 기반 훅 AI 문구도 함께 비운다');
});

test('gpt review regressions (GA1~GA3, GA7~GA8, GA10~GA12): honest auto hash, PII URL block, isolated cert date, consistent hook product, strict FAQ, unicode key, running false', async t => {
  const root = await tmp(t);
  let clock = Date.UTC(2026, 11, 8, 3, 0);
  const pack = createDesignPack({root, now: () => clock});
  // GA1: LoRA 지문 미입력 시 임시 식별 해시로 명시하고, 실측 SHA-256 입력 시 정식 지문으로 표시한다
  const init = await pack.generate(WHO_A, {module: 'all', canonBrief: CANON, brandKit: KIT});
  assert.equal(init.ok, true);
  assert.equal(init.pack.certificate.autoHash, true);
  assert.ok(init.pack.certificate.html.includes('임시 식별 해시 (실제 LoRA 파일 등록 전)'));
  assert.ok(init.pack.certificate.summary.includes('임시 식별 해시'));
  // GA7: 10일 보증서 수정 시 발행일이 10일로 바뀌고, 12일 훅만 다시 채워도 보증서 발행일은 10일을 유지한다
  clock = Date.UTC(2026, 11, 10, 3, 0);
  const certUp = await pack.update(WHO_A, {module: 'certificate', patch: {loraHash: 'b'.repeat(64), similarityChecked: true}, canonBrief: CANON, brandKit: KIT});
  assert.equal(certUp.ok, true);
  assert.equal(certUp.pack.certificate.issuedAt, '2026.12.10');
  assert.ok(certUp.pack.certificate.html.includes('전용 LoRA 고유 지문 (SHA-256)'));
  clock = Date.UTC(2026, 11, 12, 3, 0);
  const hookRe = await pack.generate(WHO_A, {module: 'hooks', canonBrief: CANON, brandKit: KIT});
  assert.equal(hookRe.ok, true);
  assert.equal(hookRe.pack.certificate.issuedAt, '2026.12.10', '다른 모듈 재생성이 보증서 발행일을 바꾸지 않는다');
  // GA3: 개인정보(전화번호, 이메일)가 담긴 URL은 공개 주소로 저장하지 않는다
  assert.equal(publicHttps('https://example.com/shop?tel=010-1234-5678'), null);
  assert.deepEqual(await pack.update(WHO_A, {module: 'ambassador', patch: {targetUrl: 'https://example.com/shop?tel=010-1234-5678'}, canonBrief: CANON, brandKit: KIT}), {ok: false, code: 'VALUE'});
  // GA8: 훅의 productFocus를 오븐 접시로 바꾸면 A, B, C 모든 훅이 오븐 접시로 통일된다
  const focusUp = await pack.update(WHO_A, {module: 'hooks', patch: {productFocus: '오븐 접시'}, canonBrief: CANON, brandKit: KIT});
  assert.equal(focusUp.ok, true);
  for (const hk of focusUp.pack.hooks.items) {
    assert.ok(!hk.script.includes('손잡이 머그'), `훅 ${hk.key}에 옛 상품이 섞이지 않는다`);
    assert.ok(hk.script.includes('오븐 접시'), `훅 ${hk.key}에 지정 주력 상품이 들어간다`);
  }
  // GA10: 일부 답변이 비어 있는 FAQ 배열은 조용히 삭제하지 않고 VALUE로 거절한다
  assert.deepEqual(await pack.update(WHO_A, {module: 'ambassador', patch: {faqs: [{q: '배송?', a: '내일 도착'}, {q: '교환?', a: '   '}]}, canonBrief: CANON, brandKit: KIT}), {ok: false, code: 'VALUE'});
  // GA11: 유니코드 ♯, ♭ 조성을 정확히 해석한다
  const sharpUp = await pack.update(WHO_A, {module: 'sound', patch: {keySignature: 'F♯ minor'}, canonBrief: CANON, brandKit: KIT});
  assert.equal(sharpUp.ok, true);
  assert.equal(sharpUp.pack.sound.key, 'F# Minor');
  assert.ok(sharpUp.pack.sound.tracks[0].prompt.includes('F# Minor'));
  // GA12: AI 다듬기 성공 응답의 pack.running은 false여야 한다
  const aiPack = createDesignPack({root, now: () => clock, llm: {runJson: async () => ({ok: true, value: {hooks: {
    A: {hook: '훅A', develop: '전개A', caption: '자막A', narration: '내레이션A'},
    B: {hook: '훅B', develop: '전개B', caption: '자막B', narration: '내레이션B'},
    C: {hook: '훅C', develop: '전개C', caption: '자막C', narration: '내레이션C'},
  }}})}});
  const aiRes = await aiPack.generate(WHO_A, {module: 'hooks', useAi: true, canonBrief: CANON, brandKit: KIT});
  assert.equal(aiRes.ok, true);
  assert.equal(aiRes.pack.running, false, 'AI 완료 직후 응답에서 running은 false다');
});

/* ── 4. 브랜드 팩 10종 확장(12-08): 실물 굿즈, CS 스티커 12종, 광고 표시, 다국어 해외몰, 운영 룰북 ── */
const NEW_MODULES = ['goods', 'stickers', 'compliance', 'localization', 'rulebook'];
const SVG_OK_TAGS = new Set(['svg', 'g', 'path', 'circle', 'ellipse', 'rect', 'line', 'polyline', 'polygon']);
/* 그림 하나가 무해화를 그대로 지나는지: 허용 꼬리표만 쓰고, 글자(text)가 없고, 문서에 넣어 무해화해도 xmlns 말고는 한 글자도 바뀌지 않는다 */
function svgSurvives(svg) {
  const tags = [...new Set((svg.match(/<\/?([a-zA-Z]+)/g) || []).map(x => x.replace(/[</]/g, '').toLowerCase()))];
  assert.ok(tags.every(t => SVG_OK_TAGS.has(t)), `허용 밖 꼬리표: ${tags}`);
  assert.ok(!/<text|<script|<foreignobject|href|on[a-z]+=/i.test(svg));
  const doc = H.sanitizeHomepageHtml(`<!doctype html><html><head><title>t</title></head><body>${svg}</body></html>`);
  const expected = svg.replace(' xmlns="http://www.w3.org/2000/svg"', '').replace('viewBox=', 'viewbox=');
  assert.ok(doc.includes(expected), '무해화 뒤에도 그림이 그대로다');
}
const FRIENDLY_BADGES = ['주문 감사합니다', '오늘 출발해요', '곧 품절돼요', '신상 나왔어요', '소중한 리뷰 감사해요', '바로 확인 중이에요', '지금 혜택 중이에요', '생일 축하해요',
  '빠르게 도와드릴게요', '다시 돌아왔어요', '만나서 반가워요', '늘 찾아 주셔서 감사해요'];
const POLITE_BADGES = ['주문 감사합니다', '오늘 출발합니다', '곧 품절됩니다', '신상이 출시되었습니다', '소중한 리뷰 감사합니다', '바로 확인 중입니다', '특별 혜택이 시작되었습니다', '생일을 축하합니다',
  '빠르게 도와드리겠습니다', '재입고되었습니다', '첫 구매를 환영합니다', '항상 찾아 주셔서 감사합니다'];

test('pack 10: canon and kit fill the five new modules with no AI (print kit SVGs, 12 CS stickers, ad disclosure kit, three languages, rulebook voucher)', async t => {
  const root = await tmp(t);
  const pack = createDesignPack({root, now: NOW});
  const s = await pack.snapshot(WHO_A, {canonBrief: CANON, brandKit: KIT});
  assert.deepEqual(PACK_MODULES, ['presets', 'hooks', 'certificate', 'sound', 'ambassador', ...NEW_MODULES]);
  assert.deepEqual(s.modules, PACK_MODULES);
  assert.deepEqual(AI_MODULES, ['hooks', 'sound', 'ambassador', 'localization']);
  assert.equal(EXPORT_FORMATS.length, 18);
  // 실물 굿즈: 기본값, 순수 기하 SVG 둘, 인쇄 사양서
  assert.deepEqual(s.inputs.goods, {itemName: '달빛 공방 마스코트', productTypes: '컵홀더, 택배 박스, 원형 스티커, 아크릴 키링', stickerShape: 'diecut', bleedMm: 3, stampInk: '#2B2118'});
  const g = s.goods;
  svgSurvives(g.stampSvg);
  svgSurvives(g.diecutSvg);
  assert.ok(g.stampSvg.includes('fill="#2B2118"') && !/fill="#(?!2B2118)[0-9A-F]{6}"/.test(g.stampSvg), '스탬프는 잉크 한 가지만 쓴다');
  assert.ok(g.diecutSvg.includes('width="90mm"') && g.diecutSvg.includes('<g id="CutContour">'));
  for (const c of ['#E11D48', '#D946EF', '#0284C7']) assert.ok(g.diecutSvg.includes(c), c);
  assert.equal(H.sanitizeHomepageHtml(g.html, {tidy: true}), g.html, '사양서는 무해화를 한 번 더 지나도 그대로다');
  for (const w of ['300DPI', 'CMYK', '도련선 3mm', '안전 여백 3mm', 'CutContour', '@media print', '캐릭터 윤곽 칼선', '컵홀더', '아크릴 키링']) assert.ok(g.html.includes(w), w);
  assert.ok(g.html.includes('<svg') && !/<text|<script/i.test(g.html));
  assert.ok(g.summary.includes('도련: 재단선 바깥으로 3mm') && g.summary.includes('- 택배 박스:'));
  // CS 스티커 12종: 순서, 해요체 배지, 정본 브랜드와 상품이 든 응대 문구, 기하 배지 그림
  const st = s.stickers;
  assert.deepEqual(st.items.map(x => x.no), Array.from({length: 12}, (_, i) => String(i + 1).padStart(2, '0')));
  assert.deepEqual(st.items.map(x => x.situation), ['주문 감사', '배송 출발', '품절 임박', '신상 오픈', '리뷰 감사', '문의 확인', '할인 시작', '생일 축하', '교환 안내', '재입고 알림', '첫 구매 환영', '단골 감사']);
  assert.deepEqual(st.items.map(x => x.badgeText), FRIENDLY_BADGES);
  assert.equal(st.items[0].replyText, '달빛 공방을 찾아 주셔서 고마워요. 주문하신 손잡이 머그는 정성껏 준비해서 보내 드릴게요.');
  assert.equal(st.items[9].replyText, '기다리시던 손잡이 머그가 다시 들어왔어요. 지금 바로 주문하실 수 있어요.');
  for (const x of st.items) {
    assert.deepEqual(Object.keys(x).sort(), ['badgeText', 'expression', 'iconSvg', 'motionCue', 'no', 'prompt', 'replyText', 'situation']);
    svgSurvives(x.iconSvg);
    assert.ok(x.iconSvg.includes('#2B2118'), '배지 바탕은 브랜드 대표색');
    assert.ok(x.prompt.includes('PNG') && x.prompt.includes('GIF') && x.prompt.includes(x.badgeText) && x.prompt.includes('#B5643C'));
    assert.ok(st.copyAll.includes(x.replyText));
  }
  assert.equal(H.sanitizeHomepageHtml(st.html, {tidy: true}), st.html);
  assert.equal((st.html.match(/<li class="tile">/g) || []).length, 12);
  assert.equal((st.html.match(/<svg/g) || []).length, 12);
  // 광고 표시: 화면 표시, 캡션 첫 줄, 모델 이미지 옆 문구, 네 매체 점검 항목(네이버 다섯, 나머지 넷)
  const c = s.compliance;
  assert.deepEqual([c.screenBadge, c.captionNotice], ['AI 가상인물', 'AI를 기반으로 생성된 가상인물이 포함된 게시물입니다. 이 콘텐츠는 광고입니다.']);
  assert.equal(c.detailNotice, '이 이미지는 AI로 만들었으며, 모델은 가상인물입니다. 제품을 사용하는 모습은 연출된 장면입니다.');
  assert.deepEqual(c.checklists.map(m => [m.label, m.items.length, m.inUse]), [['메타 인스타그램', 4, true], ['네이버 스마트스토어', 5, true], ['유튜브 쇼츠', 4, true], ['쿠팡 로켓', 4, true]]);
  assert.equal(H.sanitizeHomepageHtml(c.html, {tidy: true}), c.html);
  assert.ok(c.html.includes('s-minimal') && c.html.includes('법률 자문을 대신하지 않습니다'));
  // 다국어: 세 언어 모두, 로마자 브랜드 표기, 품목 낱말, 근거 없는 최상급 없음
  const loc = s.localization;
  assert.deepEqual(loc.langs.map(x => [x.code, x.label, x.market]), [['en', '영어 Amazon', 'Amazon US'], ['ja', '일본어 Qoo10', 'Qoo10 Japan'], ['zh', '중국어 Xiaohongshu', 'Xiaohongshu']]);
  assert.equal(loc.brandLatin, 'Dalbit Gongbang');
  assert.equal(romanize('달빛 공방'), 'Dalbit Gongbang');
  for (const x of loc.langs) {
    for (const k of ['hookSubtitle', 'voiceScript', 'storeTitle', 'cta', 'culturalNote', 'script']) assert.ok(x[k] && typeof x[k] === 'string', `${x.code} ${k}`);
    assert.equal(x.bullets.length, 3);
    assert.ok(x.storeTitle.includes('Dalbit Gongbang') && x.script.includes('15초 대본'));
    assert.ok(!/\bbest\b|No\.1|#1|最高|第一/i.test(x.storeTitle + x.bullets.join('') + x.hookSubtitle));
  }
  assert.ok(loc.langs[0].storeTitle.includes('Mug') && loc.langs[1].storeTitle.includes('マグカップ') && loc.langs[2].storeTitle.includes('马克杯'));
  assert.deepEqual(loc.brief, {brandName: '달빛 공방', heroProduct: '손잡이 머그', keyBenefit: '매달 다른 유약의 그릇 한 점을 집 앞으로 보냅니다', pricePoint: '월 19,000원 구독, 언제든 해지'});
  // 운영 룰북: Do 4, Don't 4(정본의 피할 느낌부터), 보장권 번호
  const r = s.rulebook;
  assert.equal(r.doList.length, 4);
  assert.equal(r.dontList.length, 4);
  assert.equal(r.dontList[0], '번쩍이는 네온은 피합니다.');
  assert.match(r.voucherCode, /^SYNK-TUNE-2026-[0-9A-F]{6}$/);
  assert.equal(H.sanitizeHomepageHtml(r.html, {tidy: true}), r.html);
  for (const w of [r.voucherCode, '30일 데이터 피드백 1회 무료 튜닝 보장권', '#2B2118', '#B5643C', 'Do', 'Don', '외주 전달 3단계', '@media print']) assert.ok(r.html.includes(w), w);
  assert.equal(s.inputs.rulebook.captionRule, '다정하게 유지, 과장된 홈쇼핑 느낌의 느낌표 남발 금지, 한 줄 16자 이내');
  // 같은 회원은 늘 같은 보장권 번호, 다른 회원은 다른 번호
  assert.equal((await pack.snapshot(WHO_A, {canonBrief: CANON, brandKit: KIT})).rulebook.voucherCode, r.voucherCode);
  assert.notEqual((await pack.snapshot(WHO_B, {canonBrief: CANON, brandKit: KIT})).rulebook.voucherCode, r.voucherCode);
  assert.ok(!BANNED.test(JSON.stringify(s)), '새 모듈의 화면과 문서 글에도 금지 글자가 없다');
  // 정본과 키트가 없어도 무너지지 않는다(스탬프는 먹색)
  const bare = await pack.snapshot(WHO_A, {});
  assert.equal(bare.inputs.goods.stampInk, '#111113');
  assert.equal(bare.stickers.items.length, 12);
  assert.equal(bare.localization.langs.length, 3);
  assert.equal(bare.localization.langs[0].storeTitle.includes('Signature Item'), true, '모르는 품목은 대표 상품 낱말로 둔다');
});

test('pack 10: edits to shape, bleed, ink, speech, disclosure, health, language and tuning rebuild the outputs and survive a reread', async t => {
  const root = await tmp(t);
  const pack = createDesignPack({root, now: NOW});
  const up = (module, patch) => pack.update(WHO_A, {module, patch, canonBrief: CANON, brandKit: KIT, isCurrent: () => true});
  const shapes = {};
  for (const stickerShape of ['round', 'rounded', 'arch', 'diecut']) {
    const u = await up('goods', {stickerShape});
    assert.equal(u.ok, true, stickerShape);
    svgSurvives(u.pack.goods.diecutSvg);
    shapes[stickerShape] = u.pack.goods.diecutSvg;
  }
  assert.equal(new Set(Object.values(shapes)).size, 4, '모양마다 칼선이 다르다');
  const g = await up('goods', {itemName: '달이', stickerShape: 'arch', bleedMm: 5, stampInk: '#0a3d62'});
  assert.equal(g.ok, true);
  assert.equal(g.pack.inputs.goods.stampInk, '#0A3D62', '색 코드는 대문자로 맞춘다');
  assert.ok(g.pack.goods.stampSvg.includes('fill="#0A3D62"') && g.pack.goods.html.includes('도련선 5mm') && g.pack.goods.html.includes('아치형 라벨'));
  assert.equal((await up('stickers', {speechStyle: 'polite', characterName: '달이'})).ok, true);
  assert.equal((await up('certificate', {similarityChecked: true})).ok, true);
  const c = await up('compliance', {disclosureStyle: 'detailed', hasHealthClaim: true, adChannels: '쿠팡 로켓'});
  assert.equal(c.ok, true);
  assert.ok(c.pack.compliance.detailNotice.startsWith('[AI 생성물 안내] 달빛 공방은 브랜드 전속 모델 이미지와 광고 영상 생성에 생성형 AI를 활용했습니다.'));
  assert.ok(c.pack.compliance.detailNotice.includes('사전 유사도 점검을 마쳤습니다'), '보증서 점검을 마친 경우에만 점검 사실을 적는다');
  assert.deepEqual(c.pack.compliance.checklists.map(m => [m.items.length, m.inUse]), [[6, false], [7, false], [6, false], [6, true]]);
  assert.ok(c.pack.compliance.html.includes('s-detailed') && c.pack.compliance.html.includes('시험 성적서와 인증서 원본으로 확인'));
  assert.equal((await up('localization', {activeLang: 'ja', heroProduct: '오븐 접시'})).ok, true);
  const rb = await up('rulebook', {tuningIncluded: false, forbiddenLook: '보라색 조명'});
  assert.equal(rb.ok, true);
  assert.equal(rb.pack.rulebook.voucherCode, null);
  assert.ok(rb.pack.rulebook.html.includes('무료 튜닝 보장권이 포함되어 있지 않습니다') && !rb.pack.rulebook.html.includes('SYNK-TUNE-'));
  assert.deepEqual(rb.pack.rulebook.dontList.slice(0, 2), ['보라색 조명은 피합니다.', '다른 브랜드 로고나 상표가 보이는 컷은 피합니다.']);
  // 새 판으로 다시 읽어도 그대로다
  const again = await createDesignPack({root, now: NOW}).snapshot(WHO_A, {canonBrief: CANON, brandKit: KIT});
  assert.deepEqual([again.inputs.goods.stickerShape, again.inputs.goods.bleedMm, again.inputs.goods.stampInk], ['arch', 5, '#0A3D62']);
  assert.deepEqual(again.stickers.items.map(x => x.badgeText), POLITE_BADGES);
  assert.equal(again.stickers.items[0].replyText, '달빛 공방을 찾아 주셔서 감사합니다. 주문하신 손잡이 머그는 정성껏 준비해 보내 드리겠습니다.');
  assert.equal(again.compliance.style, 'detailed');
  assert.equal(again.localization.activeLang, 'ja');
  assert.ok(again.localization.langs[0].storeTitle.includes('Plate'), '해외 주력 상품을 바꾸면 품목 낱말도 바뀐다');
  assert.equal(again.inputs.rulebook.tuningIncluded, false);
  // 다시 채우기는 그 모듈만 정본 기본값으로 돌린다
  const re = await pack.generate(WHO_A, {module: 'goods', canonBrief: CANON, brandKit: KIT, isCurrent: () => true});
  assert.deepEqual([re.pack.inputs.goods.stickerShape, re.pack.inputs.goods.bleedMm, re.pack.inputs.stickers.speechStyle], ['diecut', 3, 'polite']);
  assert.ok(!BANNED.test(JSON.stringify(again)));
});

/* ── 광고 표시 키트(2026-12-25): 가상인물 표시는 인물이 나오는 동안 얼굴 가까이에 계속 띄운다 ── */
test('pack 10: the ad disclosure kit keeps the on-screen label up while the person is on screen, names the current platform menus, and never falls back to an end-card notice', async t => {
  const root = await tmp(t);
  const pack = createDesignPack({root, now: NOW});
  const seen = {};
  for (const style of ['minimal', 'standard', 'detailed']) for (const health of [false, true]) {
    const r = await pack.update(WHO_A, {module: 'compliance', patch: {disclosureStyle: style, hasHealthClaim: health}, canonBrief: CANON, brandKit: KIT, isCurrent: () => true});
    assert.equal(r.ok, true, style);
    const c = r.pack.compliance, all = `${c.html}\n${c.summary}`;
    if (!health) seen[style] = [c.styleLabel, c.screenHint, c.detailNotice];
    assert.equal(H.sanitizeHomepageHtml(c.html, {tidy: true}), c.html, style);
    // 형식이 달라도 언제 어디에 띄우는지는 같고, 문서와 복사한 글 양쪽에 있다
    assert.ok(c.screenPlace.includes('나오는 동안 얼굴 가까운 자리에 계속'), style);
    assert.ok(c.html.includes(c.screenPlace) && c.summary.includes(c.screenPlace) && c.summary.includes(c.screenHint) && c.summary.includes(c.captionNotice) && c.summary.includes(c.detailNotice), style);
    assert.equal(c.html.split('<p class="mark">AI 가상인물</p>').length - 1, 2, '세로 영상과 상세페이지 이미지 두 그림 모두에 표시가 있다');
    // 확인한 지금의 메뉴 이름
    for (const menu of ['「AI 레이블 추가」', '「속성」', '「AI 사용」', '「예」']) assert.ok(c.summary.includes(menu), menu);
    // 낡은 안내로 되돌아가지 않는다
    assert.ok(!/엔딩|마지막 \d초|상세페이지 (?:하단|끝)|변경되거나 합성된|AI 정보 표시|AI 기본법|안심|초미니멀|가상 인물|가상 모델/.test(all), style);
    // 식품과 화장품 점검: 전문가 추천으로 오인하게 하는 연출은 네 매체 모두에서 막고, 끄면 나오지 않는다
    assert.deepEqual(c.checklists.map(m => m.items.filter(x => x.includes('의사, 약사, 교수')).length), health ? [1, 1, 1, 1] : [0, 0, 0, 0], style);
    assert.ok(!c.checklists.some(m => m.items.some(x => /체험 효과를 보여|개인에 따라 결과가/.test(x))), '써 본 적 없는 효과를 보여 주라고 권하지 않는다');
    assert.deepEqual(c.checklists.map(m => m.items.filter(x => x.includes('직접 써 본')).length), [1, 1, 1, 1], '네 매체 모두 써 본 적 없는 경험처럼 쓰지 말라고 알린다');
    assert.ok(c.checklists.find(m => m.key === 'naver').items.some(x => x.includes('상품 종류와 상관없이') && x.includes('의사나 약사 같은 전문가')), '네이버는 상품을 가리지 않고 전문가로 오인할 가상인물을 막는다');
    // 복사한 글만 받아도 어떤 형식인지, 점검표가 참고용인지 안다. 표시는 작게 하라고 권하지 않는다
    assert.ok(c.summary.includes(`표시 형식: ${c.styleLabel}`) && c.summary.endsWith('각 매체의 최신 정책을 한 번 더 확인하시기 바랍니다.') && !/작게/.test(all), style);
    // 긴 상호와 매체를 적어도 휴대폰 폭에서 줄이 접히고, 점검표는 앞 쪽이 길어진 만큼 이어서 인쇄된다
    assert.ok(c.html.includes('overflow-wrap:anywhere') && c.html.includes('.check{break-inside:avoid}') && !c.html.includes('break-before:page'), style);
  }
  for (const i of [0, 1, 2]) assert.equal(new Set(Object.values(seen).map(x => x[i])).size, 3, '세 형식은 이름과 모습, 붙여 넣는 문구가 서로 다르다');
  const reels = await pack.update(WHO_A, {module: 'compliance', patch: {adChannels: '릴스, 쇼츠'}, canonBrief: CANON, brandKit: KIT, isCurrent: () => true});
  assert.deepEqual(reels.pack.compliance.checklists.map(m => m.inUse), [true, false, true, false], '「릴스」와 「쇼츠」만 적어도 메타와 유튜브를 알아본다');
  assert.ok(!/1인칭/.test(reels.pack.localization.langs.find(x => x.code === 'zh').culturalNote), '샤오홍슈 도움말도 써 본 사람인 척 쓰라고 권하지 않는다');
});

test('pack 10: media the shop says it will skip are not marked as planned, and only long copy prints one size smaller', async t => {
  const root = await tmp(t);
  const pack = createDesignPack({root, now: NOW});
  const make = async patch => (await pack.update(WHO_A, {module: 'compliance', patch, canonBrief: CANON, brandKit: KIT, isCurrent: () => true})).pack.compliance;
  // 빼는 말에 바로 이어진 이름만 뺀다. 같은 매체의 다른 자리를 쓰면 그 매체는 남고, 「제한 없이」나 「빼빼로데이」는 빼는 말이 아니다
  for (const [adChannels, want] of [['릴스 없이 쇼츠만', 'youtube'], ['쿠팡만, 릴스는 집행 안 함', 'coupang'], ['YouTube Shorts only (no Reels)', 'youtube'], ['네이버 제외 쿠팡', 'coupang'], ['네이버와 쿠팡은 보류, 유튜브', 'youtube'],
    ['유튜브 (제외: 릴스, 쿠팡)', 'youtube'], ['인스타 피드만, 릴스 제외', 'meta'], ['네이버와 쿠팡, 예산 제한 없이', 'naver coupang'], ['네이버, 쿠팡 제외 없이 전부', 'naver coupang'], ['쿠팡 빼빼로데이 기획전', 'coupang']]) {
    const c = await make({adChannels}), planned = c.checklists.filter(m => m.inUse).map(m => m.key).join(' ');
    assert.equal(planned, want, adChannels);
    assert.equal(c.summary.split('] 집행 예정').length - 1, want.split(' ').length, adChannels);
  }
  // 흔한 길이는 그대로 인쇄하고, 상호와 매체, 활용 범위를 길게 적었을 때만 두 쪽에 담기게 줄인다
  for (const disclosureStyle of ['minimal', 'standard', 'detailed']) {
    assert.ok((await make({disclosureStyle, brandName: '달빛 공방', adChannels: '인스타그램, 쿠팡', aiUsageScope: '모델 이미지'})).html.includes('<main class="doc">'), disclosureStyle);
    assert.ok((await make({disclosureStyle, brandName: '달'.repeat(80), adChannels: '빛'.repeat(160), aiUsageScope: '공'.repeat(160)})).html.includes('<main class="doc long">'), disclosureStyle);
  }
});

test('pack 10: bad values for the new modules are refused whole (bleed out of range, non-hex ink, unknown choices, non-boolean switches, extra keys) and secrets never land', async t => {
  const root = await tmp(t);
  const pack = createDesignPack({root, now: NOW});
  const up = (module, patch) => pack.update(WHO_A, {module, patch, canonBrief: CANON, brandKit: KIT, isCurrent: () => true});
  for (const [module, patch] of [
    ['goods', {bleedMm: 9}], ['goods', {bleedMm: 1}], ['goods', {bleedMm: 3.5}], ['goods', {bleedMm: '3'}], ['goods', {stampInk: 'red'}], ['goods', {stampInk: '#12345'}],
    ['goods', {stampInk: '#GGGGGG'}], ['goods', {stampInk: 'url(#x)'}], ['goods', {stickerShape: 'star'}], ['goods', {path: 'C:/x'}], ['goods', {bleedMm: 3, extra: 1}],
    ['stickers', {speechStyle: 'casual'}], ['stickers', {speechStyle: 'polite', stampInk: '#111111'}], ['compliance', {disclosureStyle: 'none'}], ['compliance', {hasHealthClaim: 'yes'}],
    ['localization', {activeLang: 'fr'}], ['localization', {activeLang: 'EN'}], ['rulebook', {tuningIncluded: 1}], ['rulebook', {captionRule: 7}], ['rulebook', {}]])
    assert.deepEqual(await up(module, patch), {ok: false, code: 'VALUE'}, `${module} ${JSON.stringify(patch)}`);
  assert.deepEqual(await up('rulebook', {captionRule: 'sk-ant-api03-' + 'x'.repeat(40)}), {ok: false, code: 'SECRET_DETECTED'});
  assert.deepEqual(await up('localization', {keyBenefit: 'AQ.' + 'b'.repeat(30)}), {ok: false, code: 'SECRET_DETECTED'});
  assert.equal(fs.existsSync(path.join(root, WHO_A.subjectHash, 'pack', 'state.json')), false, '거절한 칸은 한 글자도 쓰지 않는다');
  // 저장 판에 잘못 남은 값은 다시 읽을 때 기본값으로 돌아간다
  const file = path.join(root, WHO_A.subjectHash, 'pack', 'state.json');
  await pack.generate(WHO_A, {canonBrief: CANON, brandKit: KIT});
  const disk = JSON.parse(fs.readFileSync(file, 'utf8'));
  disk.inputs.goods = {...disk.inputs.goods, bleedMm: 40, stampInk: 'javascript:x', stickerShape: 'star'};
  disk.inputs.localization.activeLang = 'fr';
  fs.writeFileSync(file, JSON.stringify(disk));
  const s = await pack.snapshot(WHO_A, {canonBrief: CANON, brandKit: KIT});
  assert.deepEqual([s.inputs.goods.bleedMm, s.inputs.goods.stampInk, s.inputs.goods.stickerShape, s.inputs.localization.activeLang], [3, '#2B2118', 'diecut', 'en']);
  // 이름과 대본 칸에 든 가운뎃점과 줄표는 쉼표로 바꿔 넣는다
  const u = await up('stickers', {characterName: '달이 · 둘째 — 모델'});
  assert.equal(u.ok, true);
  assert.ok(!BANNED.test(JSON.stringify(u.pack.stickers)));
});

test('pack 10: exportArtifact sends all eighteen formats through saveText only, with fixed names, valid JSON, sanitized HTML and SVG files', async t => {
  const root = await tmp(t);
  const out = await tmp(t);
  const pack = createDesignPack({root, now: NOW});
  await pack.generate(WHO_A, {canonBrief: CANON, brandKit: KIT, isCurrent: () => true});
  await pack.update(WHO_A, {module: 'localization', patch: {activeLang: 'zh'}, canonBrief: CANON, brandKit: KIT});
  const s = fakeSave(out);
  const names = {};
  for (const format of EXPORT_FORMATS) {
    const r = await pack.exportArtifact(WHO_A, {format, canonBrief: CANON, brandKit: KIT, saveFile: s.saveFile, isCurrent: () => true});
    assert.equal(r.ok, true, format);
    assert.deepEqual(Object.keys(r).sort(), ['fileName', 'ok'], '경로를 돌려주지 않는다');
    names[format] = r.fileName;
  }
  assert.equal(Object.keys(names).length, 18);
  assert.deepEqual(Object.fromEntries(Object.entries(names).slice(7)), {
    'goods-html': '솔리오_굿즈키트_인쇄사양서.html', 'goods-diecut-svg': '솔리오_굿즈키트_칼선.svg', 'goods-stamp-svg': '솔리오_굿즈키트_1도스탬프.svg',
    'stickers-html': '솔리오_CS스티커_12종.html', 'stickers-json': '솔리오_CS스티커_제작팩.json', 'compliance-html': '솔리오_광고표시키트.html',
    'compliance-md': '솔리오_광고표시키트_표시문구.md', 'localization-md': '솔리오_다국어_캠페인.md', 'localization-json': '솔리오_다국어_캠페인.json',
    'rulebook-html': '솔리오_브랜드모델_운영룰북.html', 'rulebook-md': '솔리오_브랜드모델_운영룰북.md'});
  assert.deepEqual(s.calls.map(c => c.filters[0].extensions[0]), ['json', 'md', 'md', 'html', 'md', 'html', 'svg', 'html', 'svg', 'svg', 'html', 'json', 'html', 'md', 'md', 'json', 'html', 'md']);
  const read = f => fs.readFileSync(path.join(out, names[f]), 'utf8');
  for (const f of ['goods-html', 'stickers-html', 'compliance-html', 'rulebook-html']) { const html = read(f); assert.equal(H.sanitizeHomepageHtml(html, {tidy: true}), html, f); }
  for (const f of ['goods-diecut-svg', 'goods-stamp-svg']) { const svg = read(f); assert.ok(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"'), f); svgSurvives(svg); }
  const stickers = JSON.parse(read('stickers-json'));
  assert.equal(stickers.stickers.length, 12);
  assert.ok(stickers.stickers.every(x => x.prompt && x.replyText && x.iconSvg.startsWith('<svg')));
  const loc = JSON.parse(read('localization-json'));
  assert.deepEqual([loc.activeLang, loc.langs.map(x => x.code), loc.brandLatin], ['zh', ['en', 'ja', 'zh'], 'Dalbit Gongbang']);
  const md = read('localization-md');
  assert.ok(md.indexOf('## 중국어 Xiaohongshu') < md.indexOf('## 영어 Amazon'), '주력 시장을 맨 앞에 둔다');
  assert.ok(md.includes('주력 시장: 중국어 Xiaohongshu'));
  const kit = read('compliance-md');
  assert.ok(kit.includes('- [ ] ') && kit.includes('인물이 나오는 동안') && kit.includes('## 캡션과 설명란 첫 줄') && kit.includes('이미지 바로 옆에 안내 문구를 함께 붙입니다.') && kit.includes('법률 자문을 대신하지 않습니다'));
  assert.ok(read('rulebook-md').includes('보장권 번호: SYNK-TUNE-2026-'));
  for (const f of EXPORT_FORMATS) assert.ok(!BANNED.test(read(f)), f);
  assert.deepEqual(await pack.exportArtifact(WHO_A, {format: 'goods-png', saveFile: s.saveFile}), {ok: false, code: 'VALUE'});
});

test('pack 10: localization AI polish rewrites the four native lines in three languages, survives a language switch, and refuses stale or leaking answers', async t => {
  const root = await tmp(t);
  let tick = NOW();
  const now = () => { tick += 1000; return tick; };
  const none = createDesignPack({root, now});
  await none.generate(WHO_A, {canonBrief: CANON, brandKit: KIT, isCurrent: () => true});
  assert.deepEqual(await none.generate(WHO_A, {module: 'localization', useAi: true, canonBrief: CANON, brandKit: KIT}), {ok: false, code: 'NO_AI'});
  for (const module of ['goods', 'stickers', 'compliance', 'rulebook'])
    assert.deepEqual(await none.generate(WHO_A, {module, useAi: true, canonBrief: CANON, brandKit: KIT}), {ok: false, code: 'VALUE'}, `${module}는 AI로 다듬지 않는다`);
  const junk = createDesignPack({root, now, llm: {runJson: async () => ({ok: true, value: {localization: {en: {hookSubtitle: 'x'}}}})}});
  assert.deepEqual(await junk.generate(WHO_A, {module: 'localization', useAi: true, canonBrief: CANON, brandKit: KIT}), {ok: false, code: 'AI_SCHEMA'});
  const native = code => ({hookSubtitle: `${code} polished hook · now`, voiceScript: `${code} polished voice`, storeTitle: `${code} polished title`, cta: `${code} polished cta`});
  const seen = [];
  const good = createDesignPack({root, now, llm: {runJson: async ({prompt, schema}) => {
    seen.push({prompt, schema});
    return {ok: true, value: {localization: {en: native('en'), ja: native('ja'), zh: native('zh')}}};
  }}});
  const r = await good.generate(WHO_A, {module: 'localization', useAi: true, canonBrief: CANON, brandKit: KIT, isCurrent: () => true});
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual(seen[0].schema.required, ['localization']);
  assert.deepEqual(seen[0].schema.properties.localization.required, ['en', 'ja', 'zh']);
  assert.deepEqual(seen[0].schema.properties.localization.properties.ja.required, ['hookSubtitle', 'voiceScript', 'storeTitle', 'cta']);
  for (const w of ['원어민', 'Dalbit Gongbang', '손잡이 머그', '월 19,000원 구독', '지어내지 않는다']) assert.ok(seen[0].prompt.includes(w), w);
  assert.deepEqual(r.pack.localization.langs.map(x => x.hookSubtitle), ['en polished hook, now', 'ja polished hook, now', 'zh polished hook, now'], 'AI 글의 가운뎃점도 걸러 넣는다');
  assert.equal(r.pack.localization.langs[1].bullets.length, 3, '장점 세 줄은 정본 초안을 지킨다');
  assert.equal(r.pack.polished.localization, true);
  assert.equal(r.pack.running, false);
  // 보기 언어만 바꾸면 다듬은 문구를 지키고, 상품을 바꾸면 버린다
  const sw = await good.update(WHO_A, {module: 'localization', patch: {activeLang: 'zh'}, canonBrief: CANON, brandKit: KIT});
  assert.deepEqual([sw.pack.polished.localization, sw.pack.localization.langs[2].storeTitle], [true, 'zh polished title']);
  const ch = await good.update(WHO_A, {module: 'localization', patch: {heroProduct: '오븐 접시'}, canonBrief: CANON, brandKit: KIT});
  assert.equal(ch.pack.polished.localization, false);
  // AI를 기다리는 동안 칸이 바뀌면 늦은 답은 VERSION_CONFLICT로 버리고 덮지 않는다
  let resolveAi;
  const slow = createDesignPack({root, now, llm: {runJson: () => new Promise(res => { resolveAi = res; })}});
  const pending = slow.generate(WHO_A, {module: 'localization', useAi: true, canonBrief: CANON, brandKit: KIT});
  await new Promise(res => setImmediate(res));
  assert.equal((await slow.update(WHO_A, {module: 'localization', patch: {keyBenefit: '손에 꼭 맞는 곡선'}, canonBrief: CANON, brandKit: KIT})).ok, true);
  resolveAi({ok: true, value: {localization: {en: native('en'), ja: native('ja'), zh: native('zh')}}});
  assert.deepEqual(await pending, {ok: false, code: 'VERSION_CONFLICT'});
  const after = await slow.snapshot(WHO_A, {canonBrief: CANON, brandKit: KIT});
  assert.deepEqual([after.inputs.localization.keyBenefit, after.polished.localization], ['손에 꼭 맞는 곡선', false]);
  // AI 답에 비밀값이 섞이면 저장하지 않는다
  const leak = createDesignPack({root, now, llm: {runJson: async () => ({ok: true, value: {localization: {en: {...native('en'), cta: 'sk-ant-api03-' + 'z'.repeat(40)}, ja: native('ja'), zh: native('zh')}}})}});
  assert.deepEqual(await leak.generate(WHO_A, {module: 'localization', useAi: true, canonBrief: CANON, brandKit: KIT}), {ok: false, code: 'AI'});
  // 전체 다듬기에는 현지화도 함께 든다
  const all = [];
  const allPack = createDesignPack({root, now, llm: {runJson: async ({schema}) => { all.push(schema.required); return {ok: false, code: 'NO_AI'}; }}});
  await allPack.generate(WHO_A, {module: 'all', useAi: true, canonBrief: CANON, brandKit: KIT});
  assert.deepEqual(all[0], ['hooks', 'sound', 'ambassador', 'localization']);
});

test('desktop: the brand pack host accepts the five new modules and the eleven new export formats through asMember', async t => {
  const d = await desktop(t);
  for (const module of NEW_MODULES) assert.equal((await d.host.packGenerate({module, useAi: false})).ok, true, module);
  assert.deepEqual(await d.host.packGenerate({module: 'localization', useAi: true}), {ok: false, code: 'NO_AI'});
  assert.equal((await d.host.packUpdate({module: 'goods', patch: {bleedMm: 4, stampInk: '#123456'}})).ok, true);
  assert.deepEqual(await d.host.packUpdate({module: 'goods', patch: {bleedMm: 8}}), {ok: false, code: 'VALUE'});
  const snap = await d.host.snapshot();
  assert.deepEqual([snap.pack.inputs.goods.bleedMm, snap.pack.inputs.goods.stampInk, snap.pack.stickers.items.length, snap.pack.localization.langs.length], [4, '#123456', 12, 3]);
  assert.ok(!JSON.stringify(snap.pack).includes(d.userData), '렌더러에 경로를 보내지 않는다');
  for (const format of EXPORT_FORMATS.slice(7)) assert.equal((await d.host.packExport({format})).ok, true, format);
});

test('pack 10 GPT review regressions (GA1~GA11): cert reset, brand match, diecut dimensions, sound stale polish, loc brief, ice cream, latin accents, full dontList, korean keys, dark palette, ambassador voiceTone', async t => {
  const root = await tmp(t);
  const out = await tmp(t);
  let clock = NOW();
  const now = () => { clock += 1000; return clock; };
  const seenPrompts = [];
  const pack = createDesignPack({root, now, llm: {runJson: async ({prompt, schema}) => {
    seenPrompts.push({prompt, required: schema.required});
    if (schema.required.includes('sound')) {
      return {ok: true, value: {sound: {
        jingle: {design: '징글 다듬음', prompt: 'polished jingle'},
        mascot: {design: '마스코트 다듬음', prompt: 'polished mascot'},
        foley: {design: '머그컵 손잡이 폴리 다듬음', prompt: 'polished mug foley'},
      }}};
    }
    return {ok: true, value: {ambassador: {greeting: '안녕하십니까, 달빛 공방입니다.', answers: ['답변 1입니다.', '답변 2입니다.', '답변 3입니다.']}}};
  }}});
  const up = (module, patch, extra = {}) => pack.update(WHO_A, {module, patch, canonBrief: extra.canon || CANON, brandKit: extra.kit || KIT, isCurrent: () => true});

  // GA1: 보증서 점검·독점 보관 완료 뒤 LoRA 지문만 새 유효 SHA-256으로 바꾸면 두 완료 상태가 초기화된다
  const sha1 = 'a'.repeat(64);
  const sha2 = 'b'.repeat(64);
  assert.equal((await up('certificate', {loraHash: sha1, similarityChecked: true, exclusiveLocked: true})).ok, true);
  const certSwap = await up('certificate', {loraHash: sha2});
  assert.equal(certSwap.ok, true);
  assert.equal(certSwap.pack.inputs.certificate.loraHash, sha2);
  assert.equal(certSwap.pack.inputs.certificate.similarityChecked, false, 'GA1: 지문 변경 시 유사도 점검 초기화');
  assert.equal(certSwap.pack.inputs.certificate.exclusiveLocked, false, 'GA1: 지문 변경 시 독점 보관 초기화');
  assert.ok(!certSwap.pack.certificate.html.includes('>통과<'), 'GA1: 새 지문 보증서에 통과 배지가 남지 않는다');

  // GA2: 보증서(달빛 공방) 유사도 점검 완료 후 광고 표시 키트 브랜드를 다른 브랜드로 바꾸면 사전 유사도 점검 문구를 넣지 않는다
  assert.equal((await up('certificate', {similarityChecked: true})).ok, true);
  const compDiff = await up('compliance', {brandName: '별빛 아틀리에', disclosureStyle: 'detailed'});
  assert.equal(compDiff.ok, true);
  assert.ok(!compDiff.pack.compliance.detailNotice.includes('사전 유사도 점검을 마쳤습니다'), 'GA2: 브랜드 불일치 시 보증서 점검 결과 미적용');

  // GA3: 실물 굿즈 칼선 치수가 CutContour 좌표와 일치하고, diecut 도련이 전 방향 3mm 이상이다
  const gDie = await up('goods', {stickerShape: 'diecut', bleedMm: 3});
  const pathBox = (svg, id) => {
    const m = new RegExp(`<g id="${id}"><path d="([^"]+)"`).exec(svg);
    const nums = m[1].match(/-?\d+(?:\.\d+)?/g).map(Number);
    const xs = nums.filter((_, i) => i % 2 === 0), ys = nums.filter((_, i) => i % 2 === 1);
    return {minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys)};
  };
  const cutB = pathBox(gDie.pack.goods.diecutSvg, 'CutContour');
  const bleedB = pathBox(gDie.pack.goods.diecutSvg, 'bleed');
  assert.ok(Math.abs((cutB.maxX - cutB.minX) - gDie.pack.goods.trimWidthMm) <= 0.15, 'GA3: diecut 가로 치수 일치');
  assert.ok(Math.abs((cutB.maxY - cutB.minY) - gDie.pack.goods.trimHeightMm) <= 0.15, 'GA3: diecut 세로 치수 일치');
  assert.ok(bleedB.maxY - cutB.maxY >= 2.95, `GA3: diecut 아래 도련 3mm 확보 (${bleedB.maxY - cutB.maxY})`);
  assert.ok(gDie.pack.goods.summary.includes(gDie.pack.goods.trimLabel) && gDie.pack.goods.html.includes(gDie.pack.goods.trimLabel));
  const gArch = await up('goods', {stickerShape: 'arch', bleedMm: 3});
  assert.equal(gArch.pack.goods.trimLabel, '52×64mm', 'GA3: 아치형 실제 치수 52×64mm 표기');
  assert.ok(gArch.pack.goods.summary.includes('52×64mm') && gArch.pack.goods.html.includes('52×64mm'));

  // GA4: 사운드 AI 다듬기 후 정본 대표 상품이 바뀌면 옛 상품 AI 문구를 무시한다
  const sndAi = await pack.generate(WHO_A, {module: 'sound', useAi: true, canonBrief: CANON, brandKit: KIT});
  assert.equal(sndAi.ok, true);
  assert.equal(sndAi.pack.polished.sound, true);
  assert.ok(sndAi.pack.sound.tracks[2].design.includes('머그컵'));
  const changedCanon = {...CANON, products: ['오븐 접시']};
  const afterProd = await pack.snapshot(WHO_A, {canonBrief: changedCanon, brandKit: KIT});
  assert.equal(afterProd.polished.sound, false, 'GA4: 정본 상품 변경 시 스테일 사운드 polish 해제');
  assert.ok(!afterProd.sound.tracks[2].design.includes('머그컵') && afterProd.sound.tracks[2].design.includes('오븐 접시'));
  assert.ok(!afterProd.sound.tracks[2].prompt.includes('mug') && afterProd.sound.tracks[2].prompt.includes('오븐 접시'));

  // GA5: AI 없이도 핵심 장점과 현지 프로모션이 영·일·중 대본과 상품 문구에 모두 반영된다
  const locUp = await up('localization', {keyBenefit: '식기세척기 사용 가능', pricePoint: '첫 주문 10% 할인'});
  assert.equal(locUp.ok, true);
  for (const lang of locUp.pack.localization.langs) {
    assert.ok(lang.voiceScript.includes('식기세척기 사용 가능'), `GA5 ${lang.code} voiceScript benefit`);
    assert.ok(lang.voiceScript.includes('첫 주문 10% 할인'), `GA5 ${lang.code} voiceScript pricePoint`);
    assert.ok(lang.bullets.join(' ').includes('식기세척기 사용 가능'), `GA5 ${lang.code} bullets benefit`);
    assert.ok(lang.bullets.join(' ').includes('첫 주문 10% 할인'), `GA5 ${lang.code} bullets pricePoint`);
    assert.ok(lang.script.includes('식기세척기 사용 가능') && lang.script.includes('첫 주문 10% 할인'));
  }

  // GA6: '바닐라 아이스크림'이 화장품 크림(面霜)으로 오매칭되지 않고 아이스크림으로 매칭된다
  const iceUp = await up('localization', {heroProduct: '바닐라 아이스크림'});
  assert.equal(iceUp.ok, true);
  assert.ok(iceUp.pack.localization.langs[0].storeTitle.includes('Ice Cream'));
  assert.ok(iceUp.pack.localization.langs[1].storeTitle.includes('アイスクリーム'));
  assert.ok(iceUp.pack.localization.langs[2].storeTitle.includes('冰淇淋') && !iceUp.pack.localization.langs[2].storeTitle.includes('面霜'));
  const butterUp = await up('localization', {heroProduct: '버터크림 롤'});
  assert.ok(!butterUp.pack.localization.langs[2].storeTitle.includes('面霜'), 'GA6: 식품 크림 합성어도 면상(面霜)으로 오분류하지 않는다');

  // GA7: 이미 확정된 라틴 문자 브랜드 표기('café de lune')의 악센트와 대소문자를 보존한다
  assert.equal(romanize('café de lune'), 'café de lune');
  const cafeUp = await up('localization', {brandName: 'café de lune'});
  assert.equal(cafeUp.pack.localization.brandLatin, 'café de lune');
  assert.ok(cafeUp.pack.localization.langs[0].storeTitle.startsWith('café de lune '));

  // GA8: 금지 연출 5개 이상 입력 시 다섯 번째 항목도 HTML, Markdown, summary에서 누락되지 않는다
  const rb5 = await up('rulebook', {forbiddenLook: '네온, 손떨림, 배경 인물, 줌인, 가격표 노출'});
  assert.equal(rb5.ok, true);
  assert.equal(rb5.pack.rulebook.dontList.length, 5);
  assert.ok(rb5.pack.rulebook.html.includes('가격표 노출') && rb5.pack.rulebook.summary.includes('가격표 노출'));
  const sv = fakeSave(out);
  assert.equal((await pack.exportArtifact(WHO_A, {format: 'rulebook-md', canonBrief: CANON, brandKit: KIT, saveFile: sv.saveFile})).ok, true);
  assert.ok(fs.readFileSync(path.join(out, '솔리오_브랜드모델_운영룰북.md'), 'utf8').includes('가격표 노출'));

  // GA9: 한국어 음이름 조성('라단조', '내림나장조', '올림바단조')을 정확히 해석한다
  assert.deepEqual(keyOf('라단조'), {root: 2, minor: true, name: 'D Minor'});
  assert.deepEqual(keyOf('내림나장조'), {root: 10, minor: false, name: 'Bb Major'});
  assert.deepEqual(keyOf('올림바단조'), {root: 6, minor: true, name: 'F# Minor'});
  const koKey = await up('sound', {keySignature: '라단조'});
  assert.equal(koKey.pack.sound.key, 'D Minor');
  assert.ok(koKey.pack.sound.tracks[0].prompt.includes('D Minor'));

  // GA10: 다크 팔레트(surface #121212, ink #FFFFFF) 키트로 문서를 지어도 흰 종이 위 글자가 사라지지 않는다
  const darkKit = {...KIT, palette: {primary: '#F5F5F5', secondary: '#CCCCCC', accent: '#F5C451', surface: '#121212', ink: '#FFFFFF'}};
  const darkSnap = await pack.snapshot(WHO_A, {canonBrief: CANON, brandKit: darkKit});
  assert.ok(darkSnap.certificate.html.includes('color:#141715') && !darkSnap.certificate.html.includes('body{margin:0;background:#121212;color:#FFFFFF'), 'GA10: 보증서 본문 어두운 글자색 보장');
  assert.ok(darkSnap.goods.html.includes('color:#141715') && darkSnap.compliance.html.includes('color:#141715'));
  assert.ok(darkSnap.rulebook.html.includes('color:#141715') && darkSnap.rulebook.html.includes('#121212') && darkSnap.rulebook.html.includes('#FFFFFF'), 'GA10: 룰북 본문은 선명하고 브랜드 색 칩 원본은 유지');

  // GA11: 앰배서더 응대 말투를 키트와 다르게 저장한 뒤 AI 다듬기하면 저장한 응대 말투가 프롬프트에 전달된다
  assert.equal((await up('ambassador', {voiceTone: '정중한 합니다체'})).ok, true);
  const ambAi = await pack.generate(WHO_A, {module: 'ambassador', useAi: true, canonBrief: CANON, brandKit: KIT});
  assert.equal(ambAi.ok, true);
  const lastAmb = seenPrompts.at(-1);
  assert.ok(lastAmb.required.includes('ambassador') && lastAmb.prompt.includes('정중한 합니다체'), 'GA11: 저장한 앰배서더 응대 말투 전달');

  // 카본 A1: 같은 브랜드·모델명에서 보증서를 정본 기준으로 다시 채워도 등록해 둔 loraHash와 점검 표시가 사라지지 않는다
  assert.equal((await up('certificate', {loraHash: sha1, similarityChecked: true, exclusiveLocked: true})).ok, true);
  const certRebuild = await pack.generate(WHO_A, {module: 'certificate', useAi: false, canonBrief: CANON, brandKit: KIT});
  assert.equal(certRebuild.ok, true);
  assert.equal(certRebuild.pack.inputs.certificate.loraHash, sha1, 'A1: 동일 대상 재채우기 시 LoRA 지문 보존');
  assert.equal(certRebuild.pack.inputs.certificate.similarityChecked, true, 'A1: 동일 대상 재채우기 시 유사도 점검 보존');
  assert.equal(certRebuild.pack.inputs.certificate.exclusiveLocked, true, 'A1: 동일 대상 재채우기 시 독점 보관 보존');
  const otherCanon = {...CANON, brandName: '새 브랜드'};
  const certNewBrand = await pack.generate(WHO_A, {module: 'certificate', useAi: false, canonBrief: otherCanon, brandKit: {...KIT, brandName: '새 브랜드'}});
  assert.equal(certNewBrand.pack.inputs.certificate.loraHash, '', 'A1: 브랜드 변경 재채우기 시 지문 초기화');
  assert.equal(certNewBrand.pack.inputs.certificate.similarityChecked, false, 'A1: 브랜드 변경 재채우기 시 점검 초기화');

  // 카본 A2: hooks AI 프롬프트에 수정한 productFocus·campaignGoal이 전달된다
  const hooksPack = createDesignPack({root, now, llm: {runJson: async ({prompt}) => {
    seenPrompts.push({prompt, required: ['hooks']});
    return {ok: true, value: {hooks: {
      A: {hook: '훅A', develop: '전개A', caption: '자막A', narration: '내A'},
      B: {hook: '훅B', develop: '전개B', caption: '자막B', narration: '내B'},
      C: {hook: '훅C', develop: '전개C', caption: '자막C', narration: '내C'},
    }}};
  }}});
  assert.equal((await hooksPack.update(WHO_A, {module: 'hooks', patch: {productFocus: '초경량 세라믹 텀블러', campaignGoal: '체험 키트 신청'}, canonBrief: CANON, brandKit: KIT})).ok, true);
  assert.equal((await hooksPack.generate(WHO_A, {module: 'hooks', useAi: true, canonBrief: CANON, brandKit: KIT})).ok, true);
  const lastHooks = seenPrompts.at(-1);
  assert.ok(lastHooks.prompt.includes('초경량 세라믹 텀블러') && lastHooks.prompt.includes('체험 키트 신청'), 'A2: 수정한 hooks 입력값 전달');

  // 카본 A3: 잘못된 subjectHash는 readState가 CORRUPT로 뭉개지 않고 ACCOUNT를 일관되게 유지한다
  const badWho = {subjectHash: '../escape'};
  await assert.rejects(() => pack.snapshot(badWho, {canonBrief: CANON, brandKit: KIT}), e => e?.code === 'ACCOUNT');
  assert.deepEqual(await pack.exportArtifact(badWho, {format: 'goods-html', saveFile: sv.saveFile}), {ok: false, code: 'ACCOUNT'});
  assert.deepEqual(await pack.generate(badWho, {module: 'goods', useAi: false}), {ok: false, code: 'ACCOUNT'});

  // 카본 A4: 한자+숫자/기호 브랜드명은 깨진 숫자·기호 대신 원문으로 폴백하고, 괄호 병기(솔리오(SOLIO))는 공백으로 구분된다
  assert.equal(romanize('百味堂 1964'), '');
  assert.equal(romanize('美&愛'), '');
  assert.equal(romanize('솔리오(SOLIO)'), 'Sollio SOLIO');
  const hanjaLoc = await up('localization', {brandName: '百味堂 1964'});
  assert.equal(hanjaLoc.pack.localization.brandLatin, '百味堂 1964', 'A4: 비한글+숫자 원문 폴백 유지');

  // 카본 A5: 미저장 snapshot과 저장 후 snapshot의 기본 targetUrl이 끝 슬래시까지 동일하다
  const freshRoot = await tmp(t);
  const freshPack = createDesignPack({root: freshRoot, now});
  const unsavedSnap = await freshPack.snapshot(WHO_A, {canonBrief: CANON, brandKit: KIT});
  const savedSnap = (await freshPack.update(WHO_A, {module: 'goods', patch: {bleedMm: 4}, canonBrief: CANON, brandKit: KIT})).pack;
  assert.equal(unsavedSnap.inputs.ambassador.targetUrl, 'https://synk.im/');
  assert.equal(unsavedSnap.inputs.ambassador.targetUrl, savedSnap.inputs.ambassador.targetUrl, 'A5: 미저장·저장 후 기본 targetUrl 일치');
  assert.equal(unsavedSnap.ambassador.qrSvg, savedSnap.ambassador.qrSvg, 'A5: 기본 QR SVG 일관성');
});
