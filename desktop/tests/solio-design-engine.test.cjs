'use strict';
// 솔리오 디자인실 엔진(설계 2.2): 4포맷 생성 · 규칙 슬롭 감사 · 교차 심판과 한 번 고치기 · BYOK 원장 경유 · 옵션 이미지와 사유별 SVG ·
// 분리 용량 무해화 · 대화형 수정 · React TSX · 브랜드 대비 · 정본 기반 참고 추천.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const {DatabaseSync} = require('node:sqlite');

const E = require('../src/solio-design-engine.cjs');
const H = require('../src/office-homepage-html.cjs');
const Img = require('../src/solio-design-images.cjs');
const Refs = require('../src/solio-design-refs.cjs');
const Brand = require('../src/solio-design-brand.cjs');
const Branding = require('../src/office-feature-branding.cjs');
const Llm = require('../src/solio-design-llm.cjs');
const {createSolioByokHost} = require('../src/solio-byok-host.cjs');
const {createSolioByokDesignProviders, DESIGN_OUTPUT} = require('../src/solio-byok-providers.cjs');

const WHO = {id: 'member-a', subjectHash: 'a'.repeat(32), generation: 1};
/* 실제 IHDR 머리를 가진 PNG 바이트(가로 · 세로를 머리에서 읽을 수 있다) */
function pngOf(width, height, pad = 40) {
  const ihdr = Buffer.alloc(25);
  ihdr.writeUInt32BE(13, 0); ihdr.write('IHDR', 4, 'ascii'); ihdr.writeUInt32BE(width, 8); ihdr.writeUInt32BE(height, 12); ihdr[16] = 8; ihdr[17] = 6;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), ihdr, Buffer.alloc(pad, 1)]);
}
const PNG = pngOf(64, 48);
const WEBP = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBP'), Buffer.alloc(40, 2)]);
const GOOD = fmt => `<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>달빛</title><style>
body{margin:0;color:#1F2430;background:#FBF8F3}.hero{padding:64px 24px;display:flex;gap:24px}.cta{background:#7A3B1D;color:#FFFFFF;padding:12px 20px}
@media (max-width:640px){.hero{flex-direction:column}}</style></head><body><main><section class="hero"><div><h1>달빛 베이커리</h1>
<p>${fmt} 시안입니다. 새벽에 구운 천연 발효빵을 문 앞까지 가져다드립니다.</p><a class="cta" href="#go">이번 주 빵 고르기</a></div>[[SLOT:hero]]</section></main></body></html>`;
const SLOP = `<html><head><style>body{color:#999999;background:#AAAAAA}.a{background:linear-gradient(90deg,#7c3aed,#a855f7)}
.g1{grid-template-columns:repeat(3,1fr)}.g2{grid-template-columns:repeat(3,1fr)}.g3{grid-template-columns:repeat(3,1fr)}</style></head>
<body><img src="https://cdn.example.com/x.png"><p>Lorem ipsum · 혁신적인 최고의 솔루션 — 혁신적인</p></body></html>`;

function temp(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'solio-design-'));
  t.after(() => fsp.rm(dir, {recursive: true, force: true}));
  return dir;
}
/* 작성은 Claude 구독 도구, 심판은 다른 회사. 심판 점수 · 고친 판을 바꿔 끼울 수 있다 */
function fakeLlm({judgeScore = 92, judgeIssues = [], fixHtml = null, html = GOOD, crossVendor = true} = {}) {
  const calls = [];
  return {
    calls,
    async runJson({prompt, schema, only, isCurrent}) {
      if (!isCurrent()) return {ok: false, code: 'AUTH_CHANGED'};
      if (schema === E.judgeSchema) { calls.push({kind: 'judge', only}); return {ok: true, value: {score: judgeScore, issues: judgeIssues}, mode: only.mode, provider: only.provider}; }
      if (/결함을 고친 새 판/.test(prompt)) { calls.push({kind: 'fix', only}); return {ok: true, value: {title: '고친 판', html: fixHtml || html('고친'), sections: ['첫 화면'], imageSlots: []}, mode: 'cli', provider: 'claude'}; }
      const fmt = /포맷: (\S+)/.exec(prompt)?.[1] || /(랜딩 페이지|웹 앱|모바일 화면|슬라이드)/.exec(prompt)?.[1] || '시안';
      calls.push({kind: /고칠 요청/.test(prompt) ? 'revise' : 'design', prompt});
      return {ok: true, value: {title: `${fmt} 시안`, html: html(fmt), sections: ['첫 화면', '행동 유도'], imageSlots: [{id: 'hero', prompt: '새벽 빵집 진열대', alt: '갓 구운 빵', aspect: 'landscape'}]}, mode: 'cli', provider: 'claude', vendor: 'anthropic'};
    },
    describe: () => ({mode: 'cli', cliProviders: ['claude'], byokProviders: ['openai'], imageProviders: ['openai'], notice: ''}),
    pickJudge: () => (crossVendor ? {mode: 'byok', provider: 'openai', vendor: 'openai', crossVendor: true} : {mode: 'cli', provider: 'claude', vendor: 'anthropic', crossVendor: false}),
  };
}

test('4포맷 시안: 초안 A · B, 저장, 교차 점검 배지, 슬롯은 SVG로 채운다', async t => {
  const root = temp(t);
  const llm = fakeLlm();
  const engine = E.createDesignEngine({root, llm, images: Img.createDesignImages({getByokApp: () => null})});
  for (const format of E.FORMATS) {
    const res = await engine.generate(WHO, {format, brief: '동네 빵집', brandKit: {palette: {primary: '#7A3B1D'}}, canonBrief: {brandName: '달빛'}});
    assert.equal(res.ok, true, format + JSON.stringify(res));
    assert.equal(res.drafts.length, 2);
    for (const d of res.drafts) {
      assert.doesNotMatch(d.html, /\[\[SLOT:/);
      assert.match(d.html, /solio-slot-svg/);
      assert.equal(d.slop.badge, '교차 점검 완료');
      assert.equal(d.images.requested, false);
    }
  }
  assert.equal(llm.calls.filter(c => c.kind === 'judge').every(c => c.only.provider === 'openai'), true, '심판은 다른 회사');
  const list = await engine.list(WHO, {limit: 10});
  assert.equal(list.runs.length, 4);
  assert.equal((await engine.generate(WHO, {format: 'poster'})).code, 'VALUE');
  assert.equal((await engine.generate(WHO, {format: 'landing', brief: 'AKIA' + 'ABCDEFGHIJKLMNOP'})).code, 'SECRET_DETECTED');
});

test('슬롭 심판: P1이거나 85점 미만이면 한 번만 고치고, 한 회사뿐이면 정직한 배지', async t => {
  const root = temp(t);
  const llm = fakeLlm({judgeScore: 60, judgeIssues: [{severity: 'P1', message: '글이 잘립니다'}]});
  const engine = E.createDesignEngine({root, llm});
  const res = await engine.generate(WHO, {format: 'landing', count: 1});
  assert.equal(res.ok, true);
  assert.equal(llm.calls.filter(c => c.kind === 'fix').length, 1, '고치기는 한 번');
  assert.equal(res.drafts[0].slop.fixed, true);

  const single = fakeLlm({crossVendor: false});
  const one = await E.createDesignEngine({root: temp(t), llm: single}).generate(WHO, {format: 'mobile', count: 1});
  assert.equal(one.drafts[0].slop.badge, '규칙과 단일 모델 점검');
  const off = await E.createDesignEngine({root: temp(t), llm: fakeLlm()}).generate(WHO, {format: 'mobile', count: 1, slopCheck: false});
  assert.equal(off.drafts[0].slop.judge, null);
});

test('규칙 감사기: 0토큰으로 뻔한 티를 잡는다', () => {
  const bad = E.auditDesignSlop(SLOP, {format: 'landing', brandKit: {palette: {primary: '#7A3B1D'}}, canon: {brandName: '달빛', avoidColors: '#AAAAAA 회색'}});
  const codes = bad.issues.map(i => i.code).sort();
  for (const code of ['MIDDOT_DASH', 'EXTERNAL_RESOURCE', 'PURPLE_GRADIENT', 'THREE_CARD_GRID', 'LOW_CONTRAST', 'NO_MEDIA_QUERY', 'PLACEHOLDER', 'BRAND_PRIMARY_MISSING', 'BRAND_NAME_MISSING', 'AVOID_COLOR_USED', 'GENERIC_COPY'])
    assert.ok(codes.includes(code), code);
  assert.equal(bad.score, 0);
  assert.ok(bad.recommendations.length > 3);
  const good = E.auditDesignSlop(GOOD('랜딩').replace('[[SLOT:hero]]', ''), {format: 'landing', brandKit: {palette: {primary: '#7A3B1D'}}, canon: {brandName: '달빛'}});
  assert.deepEqual(good.issues, []);
  assert.equal(good.score, 100);
  assert.ok(!E.auditDesignSlop('<html><body><p>슬라이드</p></body></html>', {format: 'slides'}).issues.some(i => i.code === 'NO_MEDIA_QUERY'), '슬라이드는 반응형을 묻지 않는다');
  assert.equal(E.auditDesignSlop('').issues[0].code, 'EMPTY');
});

test('분리 용량 무해화: 3MB 입력, 120KB 마크업, 이미지 700K · 2.4M, 스크립트와 외부 주소 제거, 기본 판은 그대로', () => {
  const img = 'data:image/webp;base64,' + 'A'.repeat(1000);
  const html = `<html><head><style>.a{color:#111}</style><script>alert(1)</script></head><body onload="x()"><img src="${img}" alt="빵"><img src="https://evil.example/x.png"><a href="javascript:alert(1)">x</a><p>본문</p></body></html>`;
  const out = H.sanitizeHomepageHtml(html, {allowEmbeddedImages: true});
  assert.match(out, /data:image\/webp;base64,A{1000}/);
  assert.doesNotMatch(out, /<script|onload|javascript:|evil\.example/);
  const mid = `<html><body><img src="data:image/png;base64,${'A'.repeat(300 * 1024)}" alt="빵"><p>본문</p></body></html>`;
  assert.equal(H.sanitizeHomepageHtml(mid), '', '홈페이지 기본 판의 200KB 입력 상한은 그대로');
  assert.match(H.sanitizeHomepageHtml(mid, {allowEmbeddedImages: true}), /data:image\/png/, '디자인 판은 이미지 용량을 따로 센다');
  assert.doesNotMatch(H.sanitizeHomepageHtml(html.replace('image/webp', 'image/svg+xml'), {allowEmbeddedImages: true}) || '', /svg\+xml/, 'SVG data URI는 받지 않는다');
  const tooBigOne = `<html><body><img src="data:image/png;base64,${'A'.repeat(H.DESIGN_HTML_LIMITS.maxSingleImageDataChars + 10)}"><p>x</p></body></html>`;
  assert.doesNotMatch(H.sanitizeHomepageHtml(tooBigOne, {allowEmbeddedImages: true}) || '', /data:image\/png/);
  assert.equal(H.sanitizeHomepageHtml('<p>' + 'x'.repeat(H.DESIGN_HTML_LIMITS.maxInputBytes) + '</p>', {allowEmbeddedImages: true}) || '', '', '3MB 넘는 입력은 거절');
  assert.equal(H.fitsDesignHtml(out), true);
  assert.equal(H.fitsDesignHtml('<p>' + 'x'.repeat(H.DESIGN_HTML_LIMITS.maxMarkupBytes + 1) + '</p>'), false);
  assert.doesNotMatch(H.stripEmbeddedImages(out, ''), /base64/);
});

test('옵션 이미지: 허용 꼴만, 480KiB 이하, 실패 사유는 정직하게 SVG로', async t => {
  assert.equal(Img.sniffMime(PNG), 'image/png');
  assert.equal(Img.sniffMime(WEBP), 'image/webp');
  assert.equal(Img.sniffMime(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>')), null);
  const slots = [{id: 'hero', prompt: '빵', alt: '빵', aspect: 'landscape'}, {id: 'b', prompt: '가게', alt: '가게'}, {id: 'c', prompt: '손', alt: '손'}, {id: 'd', prompt: '넷째', alt: '넷째'}];
  const asked = [];
  const app = (answer = () => ({ok: true, binary: PNG, chargedMicros: 1000})) => ({designProviders: () => ['openai'], runDesignTask: async input => { asked.push(input); return answer(input); }});
  const images = (a, compress = async b => ({buffer: b, mime: Img.sniffMime(b)})) => Img.createDesignImages({getByokApp: () => a, deps: {compress}});
  const ok = await images(app()).generate({slots, includeImages: true});
  assert.equal(ok.slots.length, 3, '시안당 최대 3슬롯');
  assert.deepEqual([ok.images.generated, ok.images.fallback, ok.images.reason, ok.images.chargedMicros], [3, 0, 'none', 3000]);
  assert.match(ok.slots[0].markup, /^<img class="solio-slot-img" src="data:image\/png;base64,/);
  assert.equal(asked[0].kind, 'image');
  assert.equal(asked[0].provider, 'openai');

  const none = await images(null).generate({slots, includeImages: true});
  assert.equal(none.images.reason, 'no_key');
  assert.ok(none.slots.every(s => s.kind === 'svg'));
  assert.equal((await images(app(() => ({ok: false, code: 'daily_budget'}))).generate({slots, includeImages: true})).images.reason, 'budget');
  let n = 0;
  const partial = await images(app(() => (n++ === 0 ? {ok: true, binary: PNG} : {ok: false, code: 'provider_failure'}))).generate({slots, includeImages: true});
  assert.deepEqual([partial.images.generated, partial.images.reason], [1, 'partial']);
  const slow = await images(app(() => new Promise(() => {}))).generate({slots: slots.slice(0, 1), includeImages: true, slotMs: 20, lateGraceMs: 10});
  assert.equal(slow.images.reason, 'timeout');
  const big = await images(app(), async () => ({buffer: Buffer.concat([PNG, Buffer.alloc(Img.MAX_BINARY)]), mime: 'image/png'})).generate({slots: slots.slice(0, 1), includeImages: true});
  assert.equal(big.images.reason, 'error', '480KiB 넘으면 SVG');
  const off = await images(app()).generate({slots, includeImages: false});
  assert.equal(off.images.requested, false);
  // sharp 없이도 이미 조건을 채운 허용 꼴은 쓰고, 큰 PNG/JPEG는 Electron nativeImage로 JPEG 압축한다
  assert.deepEqual(await Img.compressImage(PNG, {sharp: null, nativeImage: null}), {buffer: PNG, mime: 'image/png'});
  const bigPng = pngOf(1536, 1024, Img.MAX_BINARY + 1024);
  const fakeJpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]);
  let resizedTo = 0;
  const fakeNative = {createFromBuffer: () => ({isEmpty: () => false, getSize: () => ({width: 1536, height: 1024}), resize(opts) { resizedTo = opts.width; return this; }, toJPEG: () => fakeJpeg})};
  assert.deepEqual(await Img.compressImage(bigPng, {sharp: null, nativeImage: fakeNative}), {buffer: fakeJpeg, mime: 'image/jpeg'});
  assert.equal(resizedTo, 960);
  await assert.rejects(Img.compressImage(Buffer.from('GIF89a' + 'x'.repeat(20)), {sharp: null, nativeImage: null}), e => e.code === 'IMAGE_COMPRESS');
  assert.doesNotMatch(Img.fallbackSvg({id: 'x', alt: '<script>'}, {primary: 'url(javascript:1)'}), /<script|javascript/);
});

test('BYOK 디자인 작업은 원장(예약 · 정산) 안에서만 돌고, 그림 바이트는 문자열 가림을 거치지 않는다', async t => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const state = {owner: 'member-A', tick: Date.UTC(2026, 11, 8)};
  const mask = input => Buffer.from(input.map(b => b ^ 0x6a));
  const safeStorage = {isEncryptionAvailable: () => true, getSelectedStorageBackend: () => 'gnome_libsecret', encryptString: text => mask(Buffer.from(text)), decryptString: bytes => mask(bytes).toString('utf8')};
  // 실제 디자인 어댑터에 가짜 fetch. base64 안에 키처럼 보이는 글자 조합이 있어도 바이트가 그대로 와야 한다
  const tricky = Buffer.concat([PNG, Buffer.from('AIza' + 'B'.repeat(35))]);
  const sent = [];
  const fetch = async (url, init) => {
    sent.push({url, body: JSON.parse(init.body)});
    const body = url.includes('images') ? {data: [{b64_json: tricky.toString('base64')}], usage: {input_tokens: 20, output_tokens: 1000}}
      : {choices: [{message: {content: '{"title":"x","html":"<p>x</p>","sections":[],"imageSlots":[]}'}}], usage: {prompt_tokens: 30, completion_tokens: 40}, output: [{content: [{type: 'output_text', text: '{"title":"x"}'}]}]};
    return new Response(JSON.stringify(body), {status: 200, headers: {'content-type': 'application/json'}});
  };
  const designProviders = createSolioByokDesignProviders({fetch});
  const providers = {openai: {async verifyKey() { return true; }, prepare(value) { return {request: {value}, rates: {inputMicrosPerMillion: 1, outputMicrosPerMillion: 1}, maxTokens: {inputTokens: 10, outputTokens: 10}}; }, async execute() { return {value: 'x'}; }}};
  const host = createSolioByokHost({db, safeStorage, providers, designProviders, platform: 'win32', now: () => state.tick, getMemberId: () => state.owner, ensureSafeStorageReady: () => true});
  const key = 'sk-' + 'design-fixture-key-'.repeat(2);
  await host.registerKey('openai', key);
  const req = (kind, extra = {}) => host.runDesignTask({provider: 'openai', kind, prompt: '새벽 빵집', requestId: 'req-' + kind + '-' + sent.length + '-' + Math.random().toString(36).slice(2, 10), ...extra});
  assert.equal((await req('image')).reason, 'consent_or_budget_missing', '동의 · 예산 없이는 보내지 않는다');
  assert.equal(sent.length, 0);
  host.setPolicy({enabledProviders: ['openai'], limits: {dailyMicros: 5_000_000, monthlyMicros: 20_000_000}});
  const img = await req('image', {size: '1536x1024'});
  assert.equal(img.route, 'byok', JSON.stringify(img));
  assert.ok(Buffer.isBuffer(img.binary));
  assert.equal(img.binary.equals(tricky), true, '그림 바이트가 그대로');
  assert.ok(Number.isSafeInteger(img.chargedMicros) && img.chargedMicros > 0);
  assert.equal(img.model, 'gpt-image-2.6-flare');
  assert.equal(sent[0].body.size, '1536x1024');
  assert.doesNotMatch(JSON.stringify(img, (k, v) => (k === 'binary' ? undefined : v)), new RegExp(key));
  const receipts = db.prepare('SELECT count(*) AS n FROM solio_byok_receipt').get().n;
  assert.ok(receipts >= 1, '정산 영수증이 남는다');
  // 예산을 넘으면 보내지 않는다
  host.setPolicy({enabledProviders: ['openai'], limits: {dailyMicros: 1, monthlyMicros: 20_000_000}});
  const before = sent.length;
  assert.equal((await req('image')).reason, 'daily_budget');
  assert.equal(sent.length, before);
  // 계정이 바뀌면 막는다
  host.setPolicy({enabledProviders: ['openai'], limits: {dailyMicros: 5_000_000, monthlyMicros: 20_000_000}});
  assert.equal((await req('image', {isCurrent: () => false})).reason, 'account_changed');
  assert.equal(DESIGN_OUTPUT, 16384);
  assert.equal(host.designReady('openai'), true);
  assert.equal(host.designReady('claude'), false);
});

test('대화형 수정 · 되돌리기 · 초안 고르기 · React TSX', async t => {
  const root = temp(t);
  const llm = fakeLlm();
  const engine = E.createDesignEngine({root, llm});
  const gen = await engine.generate(WHO, {format: 'landing'});
  const [a, b] = gen.drafts;
  const pick = await engine.selectDraft(WHO, {runId: gen.runId, draftId: 'B'});
  assert.equal(pick.revisionId, b.revisionId);
  const rev = await engine.revise(WHO, {revisionId: a.revisionId, instruction: '첫 화면 제목을 더 짧게'});
  assert.equal(rev.ok, true);
  assert.equal(rev.parent, a.revisionId);
  assert.match(llm.calls.find(c => c.kind === 'revise').prompt, /첫 화면 제목을 더 짧게/);
  const chain = await engine.revisionChain(WHO, rev.revisionId);
  assert.deepEqual(chain.map(c => c.id), [rev.revisionId, a.revisionId]);
  const back = await engine.revert(WHO, {revisionId: rev.revisionId});
  assert.equal(back.revisionId, a.revisionId);
  assert.equal((await engine.revert(WHO, {revisionId: a.revisionId})).code, 'NO_PARENT');
  assert.equal((await engine.revise(WHO, {revisionId: 'rev-none-12345678', instruction: 'x'})).code, 'NOT_FOUND');

  const tsx = E.convertHtmlToReactTsx(a.html, 'BakeryLanding');
  assert.match(tsx, /^import type React from 'react';/);
  assert.match(tsx, /export default function BakeryLanding\(\): React\.ReactElement/);
  assert.match(tsx, /className=/);
  assert.doesNotMatch(tsx, /\sclass="|<script|dangerouslySetInnerHTML=\{\{__html: [^}]*<script/);
  // 로그인이 바뀌면 저장하지 않는다
  let live = true;
  const stop = await engine.generate(WHO, {format: 'mobile', isCurrent: () => live && (live = false, true)});
  assert.equal(stop.ok, false);
  assert.equal((await engine.list(WHO)).runs.length, 1);
});

test('스튜디오 보관: 시안 묶음 10개까지만 남는다', async t => {
  const root = temp(t);
  const engine = E.createDesignEngine({root, llm: fakeLlm()});
  for (let i = 0; i < E.MAX_RUNS + 2; i++) assert.equal((await engine.generate(WHO, {format: 'slides', count: 1, slopCheck: false})).ok, true);
  assert.equal((await engine.list(WHO, {limit: 10})).runs.length, E.MAX_RUNS);
  const runs = fs.readdirSync(path.join(root, WHO.subjectHash, 'studio', 'runs'));
  assert.ok(runs.length <= E.MAX_RUNS);
  if (process.platform !== 'win32') assert.equal(fs.statSync(path.join(root, WHO.subjectHash, 'studio', 'list.json')).mode & 0o777, 0o600);
});

test('브랜드 대비: 기존 WCAG 계산을 그대로 쓴다', () => {
  assert.equal(Math.round(Branding.contrastRaw('#FFFFFF', '#000000')), 21);
  assert.ok(Branding.contrastRaw('#777777', '#FFFFFF') < 4.5);
  const c = Branding.contrastFor({primary: '#7A3B1D', secondary: '#2B2B2B', accent: '#B8643A', surface: '#FBF8F3', ink: '#1F2430'});
  assert.equal(c.inkOnSurface.grade, 'AAA');
  assert.equal(c.accentOnSurface.grade, '주의', 'AA에 못 미치는 조합은 주의로 보인다');
  assert.equal(Brand.reviveKit({v: 1, palette: {}}), null, '꼴이 틀린 키트는 되살리지 않는다');
  assert.deepEqual(Branding.ABOUT_KEYS, ['brandName', 'work', 'target', 'audienceMood', 'avoidColors']);
});

test('참고 추천: 정본 키워드로 프리셋을 고르고, 주소는 https만 받는다', async t => {
  const bakery = Refs.recommendReferencesForCanon({industry: ['베이커리'], brandMood: '따뜻한 동네 빵집', visualKeywords: ['자연']}, Refs.PRESETS);
  assert.equal(bakery[0].id, 'warm_craft');
  const tech = Refs.recommendReferencesForCanon({industry: ['소프트웨어'], oneLiner: 'AI 데이터 플랫폼', brandMood: '정밀하고 어두운'}, Refs.PRESETS);
  assert.equal(tech[0].id, 'dark_tech');
  const refs = Refs.createDesignRefs({root: temp(t), archiveDir: path.join(temp(t), 'none'), fetchSignals: null});
  assert.equal((await refs.add(WHO, {url: 'http://example.com'})).code, 'URL_HTTPS');
  assert.equal((await refs.add(WHO, {url: 'https://127.0.0.1/x'})).ok, false);
  const added = await refs.add(WHO, {url: 'https://example.com/page?utm=1', label: '참고'});
  assert.equal(added.ok, true);
  assert.match(added.id, /^url-[0-9a-f]{12}$/);
  assert.equal((await refs.add(WHO, {url: 'https://example.com/page?token=abc'})).code, 'SECRET_DETECTED');
  const auto = await refs.autoPick(WHO, {canonBrief: {industry: ['카페'], brandMood: '따뜻한'}});
  assert.equal(auto.ok, true);
  assert.ok(auto.selected.includes('warm_craft'));
  assert.equal((await refs.select(WHO, {ids: ['a', 'b', 'c', 'd', 'e']})).code, 'VALUE');
  const snap = await refs.snapshot(WHO, {canonBrief: {industry: ['카페']}});
  assert.equal(snap.trendsEmpty, true);
  assert.equal(snap.presets.length, 4);
  assert.equal((await refs.remove(WHO, {id: added.id})).ok, true);
});

test('실행 길: 구독 도구가 먼저, 없으면 BYOK, 둘 다 없으면 안내', async () => {
  const byokApp = {designProviders: () => ['openai', 'gemini'], runDesignTask: async () => ({ok: true, value: '```json\n{"a":1}\n```', chargedMicros: 5})};
  const cli = Llm.detectRuntime({byokApp, deps: {findCli: bin => (bin === 'claude' ? '/bin/claude' : null)}});
  assert.equal(cli.mode, 'cli');
  assert.deepEqual(Llm.pickJudge(cli, {mode: 'cli', provider: 'claude'}), {mode: 'cli', provider: 'claude', vendor: 'anthropic', crossVendor: false});
  const dualCli = Llm.detectRuntime({byokApp, deps: {findCli: bin => `/bin/${bin}`}});
  assert.deepEqual(Llm.pickJudge(dualCli, {mode: 'cli', provider: 'claude'}), {mode: 'cli', provider: 'codex', vendor: 'openai', crossVendor: true});
  const byok = Llm.detectRuntime({byokApp, deps: {findCli: () => null}});
  assert.equal(byok.mode, 'byok');
  assert.deepEqual(byok.imageProviders, ['openai', 'gemini']);
  assert.equal(Llm.detectRuntime({deps: {findCli: () => null}}).mode, 'none');
  const llm = Llm.createDesignLlm({byokApp, deps: {findCli: () => null}});
  const res = await llm.runJson({prompt: 'x', schema: {type: 'object'}});
  assert.deepEqual([res.ok, res.mode, res.value], [true, 'byok', {a: 1}]);
  const viaCli = Llm.createDesignLlm({byokApp, deps: {findCli: () => '/bin/claude', runCli: async ({provider}) => ({from: provider})}});
  const c = await viaCli.runJson({prompt: 'x', schema: {type: 'object'}});
  assert.deepEqual([c.mode, c.provider, c.value], ['cli', 'claude', {from: 'claude'}]);
  assert.equal((await Llm.createDesignLlm({deps: {findCli: () => null}}).runJson({prompt: 'x', schema: {}})).code, 'NO_AI');
});

// ───────────── R3 회귀(GD1 ~ GD21) ─────────────

const studioDir = root => path.join(root, WHO.subjectHash, 'studio');
const readJson = file => JSON.parse(fs.readFileSync(file, 'utf8'));
/* 한 번에 하나씩 답을 꺼내 쓰는 가짜 LLM. answers 함수는 (kind, prompt, call) → 답 */
function scriptedLlm(answers, {crossVendor = true} = {}) {
  const calls = [];
  return {
    calls,
    async runJson({prompt, schema, only, isCurrent}) {
      if (!isCurrent()) return {ok: false, code: 'AUTH_CHANGED'};
      const kind = schema === E.judgeSchema ? 'judge' : /결함을 고친 새 판/.test(prompt) ? 'fix' : /고칠 요청/.test(prompt) ? 'revise' : 'design';
      calls.push({kind, prompt, only});
      const value = answers(kind, prompt, calls.filter(c => c.kind === kind).length);
      if (value && value.__fail) return {ok: false, code: value.__fail};
      return {ok: true, value, mode: kind === 'judge' ? 'byok' : 'cli', provider: kind === 'judge' ? 'openai' : 'claude', vendor: kind === 'judge' ? 'openai' : 'anthropic'};
    },
    describe: () => ({mode: 'cli', cliProviders: ['claude'], byokProviders: [], imageProviders: [], notice: ''}),
    pickJudge: () => (crossVendor ? {mode: 'byok', provider: 'openai', vendor: 'openai', crossVendor: true} : {mode: 'cli', provider: 'claude', vendor: 'anthropic', crossVendor: false}),
  };
}
const design = (html, extra = {}) => ({title: '시안', html, sections: ['첫 화면'], imageSlots: [{id: 'hero', prompt: '빵', alt: '빵', aspect: 'landscape'}], ...extra});

test('GD1: BYOK 답의 JSON · 스키마가 깨져도 과금 표시를 남기고 다음 유료 공급자로 넘어가지 않는다', async () => {
  const asked = [];
  const mk = answer => ({designProviders: () => ['claude', 'openai', 'gemini'], runDesignTask: async input => { asked.push(input.provider); return answer(input); }});
  const noCli = {findCli: () => null};
  // JSON이 아닌 답 + 과금
  let llm = Llm.createDesignLlm({byokApp: mk(() => ({ok: true, value: '죄송합니다', chargedMicros: 1200})), deps: noCli});
  let res = await llm.runJson({prompt: 'x', schema: {type: 'object'}, preferred: 'byok'});
  assert.deepEqual([res.ok, res.code, res.chargedMicros], [false, 'AI_FORMAT', 1200]);
  assert.deepEqual(asked, ['claude'], '두 번째 유료 공급자를 부르지 않는다');
  // 스키마 불일치 + 과금
  asked.length = 0;
  llm = Llm.createDesignLlm({byokApp: mk(() => ({ok: true, value: '{"score":"높음"}', chargedMicros: 30})), deps: noCli});
  res = await llm.runJson({prompt: 'x', schema: E.judgeSchema, preferred: 'byok'});
  assert.deepEqual([res.ok, res.code, res.chargedMicros, asked.length], [false, 'AI_SCHEMA', 30, 1]);
  // 정산 대기(금액 미확정)도 멈춘다
  asked.length = 0;
  llm = Llm.createDesignLlm({byokApp: mk(() => ({ok: false, code: 'settlement_pending_after_send', settlementPending: true})), deps: noCli});
  res = await llm.runJson({prompt: 'x', schema: {type: 'object'}, preferred: 'byok'});
  assert.deepEqual([res.ok, res.settlementPending, asked.length], [false, true, 1]);
  // 돈이 나가지 않은 실패만 다음 공급자로
  asked.length = 0;
  let n = 0;
  llm = Llm.createDesignLlm({byokApp: mk(() => (n++ === 0 ? {ok: false, code: 'key_unavailable'} : {ok: true, value: '{"a":1}', chargedMicros: 5})), deps: noCli});
  res = await llm.runJson({prompt: 'x', schema: {type: 'object'}, preferred: 'byok'});
  assert.deepEqual([res.ok, asked], [true, ['claude', 'openai']]);
  assert.equal(Llm.matchesSchema({score: 50, issues: []}, E.judgeSchema), true);
  assert.equal(Llm.matchesSchema({}, E.judgeSchema), false);
});

test('GD2: 구독 도구를 고르면 유료 키로 몰래 넘어가지 않고, 안내 문구가 실제 실행 길과 같다', async () => {
  const asked = [];
  const byokApp = {designProviders: () => ['openai'], runDesignTask: async input => { asked.push(input.provider); return {ok: true, value: '{"a":1}', chargedMicros: 5}; }};
  const failingCli = async () => { throw Object.assign(new Error('x'), {code: 'NATIVE'}); };
  for (const preferred of ['claude', 'codex', 'auto']) {
    const llm = Llm.createDesignLlm({byokApp, deps: {findCli: bin => (bin === 'claude' ? '/bin/claude' : null), runCli: failingCli}});
    const res = await llm.runJson({prompt: 'x', schema: {type: 'object'}, preferred});
    assert.equal(res.ok, false, preferred);
    assert.equal(asked.length, 0, `${preferred}: 구독 도구 실패 뒤 API 키를 부르지 않는다`);
  }
  const llm = Llm.createDesignLlm({byokApp, deps: {findCli: bin => (bin === 'claude' ? '/bin/claude' : null), runCli: failingCli}});
  assert.match(llm.describe({preferred: 'claude'}).notice, /연결된 구독 도구로 실행합니다/);
  assert.equal(llm.describe({preferred: 'claude'}).judge.mode, 'cli', '구독 도구를 고르면 심판도 구독 도구');
  assert.match(llm.describe({preferred: 'byok'}).notice, /연결한 API 키로 실행합니다/);
  assert.equal(llm.describe({preferred: 'byok'}).mode, 'byok');
  assert.equal(llm.describe({preferred: 'auto'}).judge.mode, 'cli', 'Carbon-G1: auto에서 구독 도구가 있으면 유료 BYOK 심판으로 넘어가지 않는다');
  assert.equal(llm.describe({preferred: 'auto'}).notice, '연결된 구독 도구로 실행합니다.');
  const res = await llm.runJson({prompt: 'x', schema: {type: 'object'}, preferred: 'byok'});
  assert.deepEqual([res.ok, res.mode], [true, 'byok']);
  // CLI가 전혀 없는 auto만 API 키로
  const none = Llm.createDesignLlm({byokApp, deps: {findCli: () => null}});
  assert.equal((await none.runJson({prompt: 'x', schema: {type: 'object'}})).mode, 'byok');
  assert.equal(none.describe().mode, 'byok');
});

test('GD4: Claude CLI는 임시 폴더 뒤 실행 전 · 실행 중 로그인 변경을 감지해 바로 멈춘다', async () => {
  let spawned = 0;
  const turn = ({signal}) => { spawned++; return new Promise((resolve, reject) => signal.addEventListener('abort', () => reject(Object.assign(new Error('c'), {code: 'CANCELLED'})), {once: true})); };
  // mkdtemp 직후 확인에서 걸린다(실행하지 않는다)
  let calls = 0;
  await assert.rejects(Llm.defaultRunCli({provider: 'claude', file: '/bin/claude', prompt: 'x', schema: {}, isCurrent: () => ++calls < 2, deps: {claudeSchemaTurn: turn}}), e => e.code === 'AUTH_CHANGED');
  assert.equal(spawned, 0);
  // 실행 중 로그아웃 → 폴링으로 끊는다
  let live = true;
  const started = Date.now();
  const p = Llm.defaultRunCli({provider: 'claude', file: '/bin/claude', prompt: 'x', schema: {}, isCurrent: () => live, pollMs: 20, timeoutMs: 60_000, deps: {claudeSchemaTurn: turn}});
  setTimeout(() => { live = false; }, 30);
  await assert.rejects(p, e => e.code === 'AUTH_CHANGED');
  assert.ok(Date.now() - started < 2000);
  // 부른 쪽 signal도 잇는다
  const ac = new AbortController();
  const q = Llm.defaultRunCli({provider: 'claude', file: '/bin/claude', prompt: 'x', schema: {}, isCurrent: () => true, signal: ac.signal, deps: {claudeSchemaTurn: turn}});
  setTimeout(() => ac.abort(), 10);
  await assert.rejects(q, e => e.code === 'CANCELLED');
});

test('GD3: 이미지 마감을 signal · timeoutMs로 넘기고, 늦은 과금 · 허용 끔을 반영한다', async () => {
  const slots = [{id: 'a', prompt: '빵'}, {id: 'b', prompt: '가게'}, {id: 'c', prompt: '손'}];
  const seen = [];
  const quick = {designProviders: () => ['openai'], runDesignTask: async input => { seen.push(input); return {ok: true, binary: PNG, chargedMicros: 100}; }};
  const passthrough = async b => ({buffer: b, mime: Img.sniffMime(b)});
  const ok = await Img.createDesignImages({getByokApp: () => quick, deps: {compress: passthrough}}).generate({slots: slots.slice(0, 1), includeImages: true, slotMs: 5000, totalMs: 9000});
  assert.equal(ok.images.generated, 1);
  assert.ok(seen[0].signal instanceof AbortSignal);
  assert.ok(seen[0].timeoutMs > 0 && seen[0].timeoutMs <= 5000);
  // 시간 초과 뒤 늦게 온 답의 과금도 센다, 신호는 끊긴다
  let sig = null;
  const late = {designProviders: () => ['openai'], runDesignTask: input => { sig = input.signal; return new Promise(r => setTimeout(() => r({ok: true, binary: PNG, chargedMicros: 700}), 60)); }};
  const res = await Img.createDesignImages({getByokApp: () => late, deps: {compress: passthrough}}).generate({slots: slots.slice(0, 1), includeImages: true, slotMs: 20, lateGraceMs: 500});
  assert.deepEqual([res.images.reason, res.images.chargedMicros, sig.aborted], ['timeout', 700, true]);
  // 실패 답에 남은 과금도 센다
  const failed = {designProviders: () => ['openai'], runDesignTask: async () => ({ok: false, code: 'provider_failure', chargedMicros: 55})};
  assert.equal((await Img.createDesignImages({getByokApp: () => failed}).generate({slots: slots.slice(0, 1), includeImages: true})).images.chargedMicros, 55);
  // 압축도 남은 전체 예산 안에서
  const slowCompress = () => new Promise(r => setTimeout(() => r({buffer: PNG, mime: 'image/png'}), 5000).unref());
  const t0 = Date.now();
  const sc = await Img.createDesignImages({getByokApp: () => quick, deps: {compress: slowCompress}}).generate({slots: slots.slice(0, 1), includeImages: true, totalMs: 1200, slotMs: 1000});
  assert.equal(sc.images.reason, 'timeout');
  assert.ok(Date.now() - t0 < 3000, '압축이 전체 마감을 넘기지 않는다');
  // 허용을 생성 도중 끄면 그 뒤 슬롯은 보내지 않고 SVG
  seen.length = 0;
  let allow = true;
  const toggling = {designProviders: () => ['openai'], runDesignTask: async input => { seen.push(input); allow = false; return {ok: true, binary: PNG, chargedMicros: 1}; }};
  const tg = await Img.createDesignImages({getByokApp: () => toggling, deps: {compress: passthrough}}).generate({slots, includeImages: true, allowImages: async () => allow});
  assert.equal(seen.length, 1);
  assert.deepEqual(tg.slots.map(x => x.kind), ['image', 'svg', 'svg']);
  assert.equal(tg.images.reason, 'partial');
  const off = await Img.createDesignImages({getByokApp: () => toggling, deps: {compress: passthrough}}).generate({slots, includeImages: true, allowImages: () => false});
  assert.equal(off.images.reason, 'disabled');
});

test('GD19 · GD21: sharp 없는 압축은 실제 머리의 가로를 확인하고, 맞춤 SVG 좌표는 음수가 없다', async () => {
  const opts = {sharp: null, nativeImage: null};
  assert.deepEqual(await Img.compressImage(pngOf(800, 600), opts), {buffer: pngOf(800, 600), mime: 'image/png'});
  await assert.rejects(Img.compressImage(pngOf(2000, 1000), opts), e => e.code === 'IMAGE_COMPRESS', '가로가 960을 넘으면 거절');
  await assert.rejects(Img.compressImage(pngOf(0, 10), opts), e => e.code === 'IMAGE_COMPRESS');
  const badPng = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(40, 1)]);
  await assert.rejects(Img.compressImage(badPng, opts), e => e.code === 'IMAGE_COMPRESS', '머리를 못 읽으면 거절');
  const jpeg = w => Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x01, 0x00, w >> 8, w & 0xff, 0x03, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  assert.equal((await Img.compressImage(jpeg(640), opts)).mime, 'image/jpeg');
  assert.deepEqual(Img.imageDimensions(jpeg(640)), {mime: 'image/jpeg', width: 640, height: 256});
  await assert.rejects(Img.compressImage(jpeg(1500), opts), e => e.code === 'IMAGE_COMPRESS');
  const riff = (chunk, body, extra = Buffer.alloc(0)) => {
    const chunkHdr = Buffer.alloc(8);
    chunkHdr.write(chunk, 0, 'ascii');
    chunkHdr.writeUInt32LE(body.length, 4);
    const pad = body.length & 1 ? Buffer.alloc(1) : Buffer.alloc(0);
    const payload = Buffer.concat([Buffer.from('WEBP'), chunkHdr, body, pad, extra]);
    const hdr = Buffer.alloc(8);
    hdr.write('RIFF', 0, 'ascii');
    hdr.writeUInt32LE(payload.length, 4);
    return Buffer.concat([hdr, payload]);
  };
  const vp8x = (w, h, extra = Buffer.alloc(0)) => { const b = Buffer.alloc(10); b.writeUIntLE(w - 1, 4, 3); b.writeUIntLE(h - 1, 7, 3); return riff('VP8X', b, extra); };
  const vp8l = (w, h) => { const b = Buffer.alloc(5); b[0] = 0x2f; b.writeUInt32LE(((w - 1) & 0x3fff) | (((h - 1) & 0x3fff) << 14), 1); return riff('VP8L', b); };
  const vp8 = (w, h) => { const b = Buffer.alloc(10); b[3] = 0x9d; b[4] = 0x01; b[5] = 0x2a; b.writeUInt16LE(w, 6); b.writeUInt16LE(h, 8); return riff('VP8 ', b); };
  assert.equal(Img.imageDimensions(vp8x(1200, 800)).width, 1200);
  assert.equal(Img.imageDimensions(vp8l(500, 300)).height, 300);
  assert.equal(Img.imageDimensions(vp8(700, 400)).width, 700);
  assert.equal((await Img.compressImage(vp8l(500, 300), opts)).mime, 'image/webp');
  assert.equal((await Img.compressImage(vp8(700, 400), opts)).mime, 'image/webp');
  await assert.rejects(Img.compressImage(vp8x(1200, 800), opts), e => e.code === 'IMAGE_COMPRESS', 'WebP 가로가 넘으면 sharp 없이는 거절');
  await assert.rejects(Img.compressImage(WEBP, opts), e => e.code === 'IMAGE_COMPRESS', '머리를 못 읽는 WebP 거절');
  // nativeImage: 디코딩 실패면 거절, 작은 이미지는 원본, 큰 이미지는 줄여 JPEG
  await assert.rejects(Img.compressImage(pngOf(500, 500), {sharp: null, nativeImage: {createFromBuffer: () => ({isEmpty: () => true})}}), e => e.code === 'IMAGE_COMPRESS');
  const small = pngOf(500, 500);
  assert.deepEqual(await Img.compressImage(small, {sharp: null, nativeImage: {createFromBuffer: () => ({isEmpty: () => false, getSize: () => ({width: 500, height: 500})})}}), {buffer: small, mime: 'image/png'});
  // GD21: 높은 비트가 선 씨앗에서도 좌표 · 반지름이 음수가 아니다
  for (let i = 0; i < 300; i++) {
    const svg = Img.fallbackSvg({id: 'slot' + i + 'zzzzzzzz'.slice(0, i % 8)});
    assert.doesNotMatch(svg, /(?:cx|cy|r)="-/, 'slot' + i);
  }
});

test('GD5 · GD17: 템플릿에 실제로 남은 슬롯만 그림을 만들고 최종 슬롯 기준으로 센다', async t => {
  const root = temp(t);
  const asked = [];
  const fakeImages = {async generate({slots}) {
    asked.push(slots.map(s => s.id));
    return {images: {requested: true, generated: slots.length, fallback: 0, reason: 'none', message: '', provider: 'openai', chargedMicros: 10},
      slots: slots.map(s => ({id: s.id, alt: s.alt, kind: 'image', mime: 'image/png', bytes: PNG.length, markup: `<img class="solio-slot-img" src="data:image/png;base64,${PNG.toString('base64')}" alt="${s.alt}" width="960">`}))};
  }};
  const twoSlots = GOOD('랜딩').replace('</section>', '<figure>[[SLOT:extra]]</figure></section>');
  let revHtml = twoSlots;
  const llm = scriptedLlm(kind => (kind === 'judge' ? {score: 95, issues: []} : kind === 'revise' ? design(revHtml, {imageSlots: []})
    : design(twoSlots, {imageSlots: [{id: 'hero', prompt: '빵', alt: '빵', aspect: 'landscape'}, {id: 'ghost', prompt: '없는 자리', alt: '유령', aspect: 'square'}, {id: 'extra', prompt: '가게', alt: '가게', aspect: 'square'}]})));
  const engine = E.createDesignEngine({root, llm, images: fakeImages});
  const gen = await engine.generate(WHO, {format: 'landing', count: 1, includeImages: true});
  assert.equal(gen.ok, true, JSON.stringify(gen));
  assert.deepEqual(asked[0], ['hero', 'extra'], '템플릿에 없는 ghost 슬롯은 만들지 않는다');
  assert.deepEqual([gen.drafts[0].images.generated, gen.drafts[0].images.fallback], [2, 0]);
  // GD7: 판 JSON의 slots에는 그림 바이트가 없고, html 한 곳에만 있다
  const revFile = path.join(studioDir(root), 'revisions', gen.drafts[0].revisionId + '.json');
  const saved = readJson(revFile);
  assert.doesNotMatch(JSON.stringify(saved.slots), /base64/);
  assert.deepEqual(saved.slots.hero.kind, 'image');
  assert.equal(fs.readFileSync(revFile, 'utf8').split(PNG.toString('base64')).length - 1, 2, '그림 두 장이 html에만 한 번씩');
  // GD17: 고친 템플릿에서 extra가 빠지면 슬롯 · 메타도 따라 준다. 남은 hero 그림은 다시 쓴다
  revHtml = GOOD('수정');
  const rev = await engine.revise(WHO, {revisionId: gen.drafts[0].revisionId, instruction: '그림 하나 빼기'});
  assert.equal(rev.ok, true, JSON.stringify(rev));
  assert.deepEqual([rev.images.generated, rev.images.fallback], [1, 0]);
  assert.match(rev.html, /solio-slot-img/);
  const revSaved = readJson(path.join(studioDir(root), 'revisions', rev.revisionId + '.json'));
  assert.deepEqual(Object.keys(revSaved.slots), ['hero']);
  // 슬롯이 아예 사라지면 그림 0장
  revHtml = GOOD('없음').replace('[[SLOT:hero]]', '');
  const none = await engine.revise(WHO, {revisionId: rev.revisionId, instruction: '그림 빼기'});
  assert.deepEqual([none.images.generated, none.images.fallback], [0, 0]);
  assert.doesNotMatch(none.html, /solio-slot-img/);
});

test('GD6 · GD15: 모든 묶음 · 초안의 head 판은 20판 정리에서 지키고, 목록과 묶음 파일이 늘 같다', async t => {
  const root = temp(t);
  const engine = E.createDesignEngine({root, llm: fakeLlm()});
  const gen = await engine.generate(WHO, {format: 'landing', slopCheck: false});
  const [a, b] = gen.drafts;
  let head = a.revisionId;
  for (let i = 0; i < E.MAX_ACTIVE_REVISIONS + 2; i++) {
    const r = await engine.revise(WHO, {revisionId: head, instruction: `고침 ${i}`, slopCheck: false});
    assert.equal(r.ok, true);
    head = r.revisionId;
  }
  assert.ok(await engine.revision(WHO, b.revisionId), 'B 초안의 head(가장 오래된 판)는 지운 판이 되지 않는다');
  assert.equal(await engine.revision(WHO, a.revisionId), null, 'keep 밖의 오래된 과거 판은 정리된다');
  const list = readJson(path.join(studioDir(root), 'list.json'));
  const run = readJson(path.join(studioDir(root), 'runs', gen.runId + '.json'));
  const la = list.runs[0].drafts.find(d => d.draftId === 'A'), ra = run.drafts.find(d => d.draftId === 'A');
  assert.equal(la.head, head);
  assert.equal(ra.head, head, 'runs/<id>.json의 head도 함께');
  assert.equal(ra.title, la.title);
  assert.equal(ra.revisions.at(-1), head);
  // 되돌리기도 양쪽을 함께
  const back = await engine.revert(WHO, {revisionId: head});
  assert.equal(back.ok, true);
  assert.equal(readJson(path.join(studioDir(root), 'list.json')).runs[0].drafts.find(d => d.draftId === 'A').head, back.revisionId);
  assert.equal(readJson(path.join(studioDir(root), 'runs', gen.runId + '.json')).drafts.find(d => d.draftId === 'A').head, back.revisionId);
});

test('GD7: 40MB 상한은 keep 밖 과거 판부터 비우고, keep만으로 넘으면 저장 전에 STORAGE_LIMIT', async t => {
  const root = temp(t);
  const probe = E.createDesignEngine({root: temp(t), llm: fakeLlm()});
  const one = await probe.generate(WHO, {format: 'landing', count: 1, slopCheck: false});
  const revBytes = fs.statSync(path.join(probe.store.dirOf(WHO), 'revisions', one.drafts[0].revisionId + '.json')).size;
  const limit = Math.round(revBytes * 3.5);
  const engine = E.createDesignEngine({root, llm: fakeLlm(), maxStudioBytes: limit});
  const gen = await engine.generate(WHO, {format: 'landing', count: 1, slopCheck: false});
  let head = gen.drafts[0].revisionId;
  const first = head;
  for (let i = 0; i < 6; i++) {
    const r = await engine.revise(WHO, {revisionId: head, instruction: `고침 ${i}`, slopCheck: false});
    assert.equal(r.ok, true, JSON.stringify(r));
    head = r.revisionId;
  }
  assert.ok(await engine.store.studioBytes(WHO) <= limit);
  assert.equal(await engine.revision(WHO, first), null, '과거 판이 먼저 비워진다');
  assert.ok(await engine.revision(WHO, head), '지금 판은 남는다');
  const tiny = E.createDesignEngine({root: temp(t), llm: fakeLlm(), maxStudioBytes: 2_000});
  const res = await tiny.generate(WHO, {format: 'landing', count: 1, slopCheck: false});
  assert.deepEqual([res.ok, res.code], [false, 'STORAGE_LIMIT']);
  assert.equal((await tiny.list(WHO)).runs.length, 0, '저장 전에 멈춘다');
});

test('GD8 · GD9: 목록 커밋 전에는 지우지 않고, 자동 삭제도 경로 · 링크를 다시 본다', async t => {
  const root = temp(t);
  const engine = E.createDesignEngine({root, llm: fakeLlm()});
  for (let i = 0; i < E.MAX_RUNS; i++) await engine.generate(WHO, {format: 'slides', count: 1, slopCheck: false});
  const before = readJson(path.join(studioDir(root), 'list.json'));
  const oldest = before.runs.at(-1);
  // 새 판 파일을 쓴 뒤(목록 커밋 전) 로그인이 바뀐다
  const revDir = path.join(studioDir(root), 'revisions');
  const known = new Set(fs.readdirSync(revDir));
  const res = await engine.generate(WHO, {format: 'slides', count: 1, slopCheck: false, isCurrent: () => fs.readdirSync(revDir).every(n => known.has(n))});
  assert.deepEqual([res.ok, res.code], [false, 'AUTH_CHANGED']);
  assert.deepEqual(readJson(path.join(studioDir(root), 'list.json')), before, '목록은 그대로');
  assert.ok(fs.existsSync(path.join(studioDir(root), 'runs', oldest.id + '.json')), '목록 커밋 전에는 오래된 묶음을 지우지 않는다');
  // 정상 커밋 뒤에는 목록에서 빠진 묶음만 지운다
  assert.equal((await engine.generate(WHO, {format: 'slides', count: 1, slopCheck: false})).ok, true);
  assert.equal(fs.existsSync(path.join(studioDir(root), 'runs', oldest.id + '.json')), false);
  if (process.platform !== 'win32') {
    const outside = temp(t);
    const victim = path.join(outside, 'rev-keep-12345678.json');
    fs.writeFileSync(victim, '{}');
    const runsDir = path.join(studioDir(root), 'revisions');
    fs.renameSync(runsDir, runsDir + '.bak');
    fs.symlinkSync(outside, runsDir);
    await engine.store.safeUnlink(WHO, 'revisions', 'rev-keep-12345678');
    assert.ok(fs.existsSync(victim), '링크된 폴더 너머 파일은 지우지 않는다');
    assert.ok(engine.store.cleanupErrors.some(e => e.code === 'SYMLINK_FORBIDDEN'));
  }
});

test('GD10: 되돌리기는 같은 락 안에서 목록 · 디스크에 남은 판만 고른다', async t => {
  const root = temp(t);
  const engine = E.createDesignEngine({root, llm: fakeLlm()});
  const gen = await engine.generate(WHO, {format: 'landing', count: 1, slopCheck: false});
  const r1 = await engine.revise(WHO, {revisionId: gen.drafts[0].revisionId, instruction: '하나', slopCheck: false});
  // 부모 판 파일이 사라졌으면 NOT_FOUND, active는 그대로
  fs.unlinkSync(path.join(studioDir(root), 'revisions', gen.drafts[0].revisionId + '.json'));
  assert.equal((await engine.revert(WHO, {revisionId: r1.revisionId})).code, 'NOT_FOUND');
  assert.equal(readJson(path.join(studioDir(root), 'list.json')).active.revisionId, r1.revisionId);
  // 목록에 없는 판은 NOT_FOUND
  const stray = {...readJson(path.join(studioDir(root), 'revisions', r1.revisionId + '.json')), id: 'rev-stray-12345678'};
  fs.writeFileSync(path.join(studioDir(root), 'revisions', 'rev-stray-12345678.json'), JSON.stringify(stray));
  assert.equal((await engine.revert(WHO, {revisionId: 'rev-stray-12345678'})).code, 'NOT_FOUND');
  assert.equal((await engine.revert(WHO, {revisionId: '../list'})).code, 'NOT_FOUND');
});

test('GD11 · GD12 · GD20: 같은 판은 고친 것으로 치지 않고, 심판 P1은 재확인 전까지 남고, 빈 심판 답은 규칙 전용 배지', async t => {
  const p1 = [{severity: 'P1', message: '첫 화면 글이 잘립니다'}];
  // 같은 템플릿을 돌려준다 → fixed false, P1 유지
  const same = scriptedLlm((kind, prompt) => (kind === 'judge' ? {score: 60, issues: p1} : kind === 'fix' ? design(GOOD('랜딩'), {title: '바뀐 제목'}) : design(GOOD('랜딩'))));
  const a = await E.createDesignEngine({root: temp(t), llm: same}).generate(WHO, {format: 'landing', count: 1});
  assert.equal(a.drafts[0].slop.fixed, false);
  assert.ok(a.drafts[0].slop.issues.some(i => i.code === 'JUDGE' && i.severity === 'P1'));
  assert.equal(a.drafts[0].title, '시안');
  // GF6: 재심판이 실패하면 수정 후보를 채택하지 않고 원본 판 · 최초 심판 점수 · P1 이슈를 유지한다
  const noRejudge = scriptedLlm((kind, prompt, n) => (kind === 'judge' ? (n === 1 ? {score: 60, issues: p1} : {__fail: 'TIMEOUT'}) : kind === 'fix' ? design(GOOD('고친'), {title: '고친 제목', sections: ['새 첫 화면', '새 근거']}) : design(GOOD('랜딩'))));
  const b = await E.createDesignEngine({root: temp(t), llm: noRejudge}).generate(WHO, {format: 'landing', count: 1});
  assert.equal(b.drafts[0].slop.fixed, false);
  assert.equal(b.drafts[0].slop.judge.ok, true);
  assert.equal(b.drafts[0].slop.issues.some(i => i.code === 'JUDGE' && i.severity === 'P1'), true);
  assert.equal(b.drafts[0].slop.score, 80);
  assert.equal(b.drafts[0].title, '시안');
  // 재심판이 통과하면 그때 채택하고 GD20 제목 · 구역을 반영한다
  const rejudge = scriptedLlm((kind, prompt, n) => (kind === 'judge' ? (n === 1 ? {score: 60, issues: p1} : {score: 96, issues: []}) : kind === 'fix' ? design(GOOD('고친'), {title: '고친 제목', sections: ['새 첫 화면', '새 근거']}) : design(GOOD('랜딩'))));
  const c = await E.createDesignEngine({root: temp(t), llm: rejudge}).generate(WHO, {format: 'landing', count: 1});
  assert.equal(c.drafts[0].slop.fixed, true);
  assert.equal(c.drafts[0].slop.issues.length, 0);
  assert.equal(c.drafts[0].slop.score, 98);
  assert.equal(c.drafts[0].title, '고친 제목', 'GD20: 고친 판의 제목');
  assert.deepEqual(c.drafts[0].sections, ['새 첫 화면', '새 근거']);
  // GD12: {}나 범위 밖 점수는 ok:false, 규칙 점검 배지
  for (const bad of [{}, {score: 150, issues: []}, {score: 90}]) {
    const llm = scriptedLlm(kind => (kind === 'judge' ? bad : design(GOOD('랜딩'))));
    const d = (await E.createDesignEngine({root: temp(t), llm}).generate(WHO, {format: 'landing', count: 1})).drafts[0];
    assert.equal(d.slop.judge.ok, false, JSON.stringify(bad));
    assert.equal(d.slop.badge, '규칙 점검 완료');
  }
});

test('GD13 · GD14: React 변환은 늘 컴파일되는 TSX이고 모든 선택자를 뿌리 아래로 가둔다', () => {
  const html = `<html><head><style>:root{--ink:#111}html,body{margin:0}button{color:red}p,.card{padding:4px}*{box-sizing:border-box}body .hero > a{x:1}
@media (max-width:640px){.card{display:block}@supports (display:grid){p{display:grid}}}@keyframes fade{from{opacity:0}50%{opacity:.5}to{opacity:1}}</style></head>
<body><p title="a&quot;b {c}" data-x="&lt;&amp;&gt;" class="card">안녕 {중괄호}</p><button aria-label="닫기 &quot;x&quot;">x</button></body></html>`;
  const tsx = E.convertHtmlToReactTsx(html);
  assert.match(tsx, /title=\{"a\\"b \{c\}"\}/);
  assert.doesNotMatch(tsx, /title="a\\"/);
  const css = JSON.parse(/const css = (".*");/.exec(tsx)[1]);
  const scopeMatch = /className=\{"(solio-design-root-[0-9a-f]{8})\b/.exec(tsx);
  assert.ok(scopeMatch, 'GE10: 고유 범위 해시 클래스');
  const scope = '.' + scopeMatch[1];
  for (const rule of [`${scope} button{`, `${scope} p,${scope} .card{`, `${scope} *{`, `${scope} .hero > a{`, `${scope}{margin:0}`,
    `@media (max-width:640px){${scope} .card{`, `@supports (display:grid){${scope} p{`]) assert.ok(css.includes(rule), rule + ' in ' + css);
  const hash = scopeMatch[1].slice(-8);
  assert.ok(css.includes(`@keyframes fade-${hash}{from{opacity:0}50%{opacity:.5}to{opacity:1}}`), 'keyframes 이름은 고유 해시로 격리하고 안쪽은 그대로: ' + css);
  let esbuild = null;
  try { esbuild = require('esbuild'); } catch { esbuild = null; }
  if (esbuild) assert.doesNotThrow(() => esbuild.transformSync(tsx, {loader: 'tsx'}), '컴파일되는 TSX');
});

test('GD16: 고칠 때 전체 템플릿을 그대로 보내고, 한도를 넘으면 자르지 않고 TOO_LARGE', async t => {
  const root = temp(t);
  const big = GOOD('랜딩').replace('</main>', `<section><p>${'bread '.repeat(18_500)}</p><p>끝표시ZZ</p></section></main>`);
  const llm = scriptedLlm(kind => (kind === 'judge' ? {score: 95, issues: []} : design(big)));
  const engine = E.createDesignEngine({root, llm});
  const gen = await engine.generate(WHO, {format: 'landing', count: 1, slopCheck: false});
  assert.equal(gen.ok, true, JSON.stringify(gen));
  const rev = await engine.revise(WHO, {revisionId: gen.drafts[0].revisionId, instruction: '고침', slopCheck: false});
  assert.equal(rev.ok, true);
  assert.match(llm.calls.find(c => c.kind === 'revise').prompt, /끝표시ZZ/, '110,000자에서 잘리지 않는다');
  const file = path.join(studioDir(root), 'revisions', rev.revisionId + '.json');
  const saved = readJson(file);
  fs.writeFileSync(file, JSON.stringify({...saved, template: saved.template + 'x'.repeat(E.MAX_TEMPLATE_CHARS)}));
  assert.equal((await engine.revise(WHO, {revisionId: rev.revisionId, instruction: '또 고침'})).code, 'TOO_LARGE');
});

test('GD18: 대비 검사는 :root 변수를 풀고 마지막 유효 선언으로 본다', () => {
  const page = css => `<html><head><style>${css}@media (max-width:640px){p{margin:0}}</style></head><body><p>달빛 베이커리 본문</p></body></html>`;
  const codes = css => E.auditDesignSlop(page(css)).issues.map(i => i.code);
  assert.ok(!codes(':root{--ink:#999999;--bg:#ffffff}body{color:var(--ink);background:#aaaaaa}body{color:#111111;background:var(--bg)}').includes('LOW_CONTRAST'), '뒤 선언이 앞을 덮는다');
  assert.ok(codes(':root{--ink:#111111;--bg:#ffffff}body{color:var(--ink);background:var(--bg)}body{color:#BBBBBB}').includes('LOW_CONTRAST'), '마지막 글자색이 낮은 대비');
  assert.ok(codes(':root{--ink:#cccccc}:root{--ink:#dddddd}body{color:var(--ink);background-color:#ffffff}').includes('LOW_CONTRAST'), '변수도 마지막 선언');
  assert.ok(codes('body{color:var(--missing, #EEEEEE);background:#ffffff}').includes('LOW_CONTRAST'), 'var 대체값');
  assert.deepEqual(E.rootColors('html{color:#000;background:#fff}body{color:#222222;background:#fefefe}'), {fg: '#222222', bg: '#FEFEFE'}, 'body가 html보다 우선');
});

// ───────────── GPT 6.2 Astra r2 회귀(GE1 ~ GE19, GF1 ~ GF8, GF13 ~ GF15, GF18) ─────────────

test('GE1: generate와 revise 모두 scope({useCanon, useBrand, useRefs})로 비활성 재료를 프롬프트에서 가린다', async t => {
  const root = temp(t);
  const llm = fakeLlm();
  const engine = E.createDesignEngine({root, llm});
  const canonBrief = {brandName: '비밀정본브랜드', oneLiner: '정본한줄소개'};
  const brandKit = {palette: {primary: '#123456', secondary: '#234567', accent: '#345678', surface: '#FBF8F3', ink: '#1F2430'}, tagline: '브랜드태그라인'};
  const refs = [{label: '참고시그널ALPHA', background: 'light', colors: ['#987654']}];
  const gen = await engine.generate(WHO, {
    format: 'landing', count: 1, slopCheck: false,
    canonBrief, brandKit, refs,
    scope: {useCanon: false, useBrand: false, useRefs: false},
  });
  assert.equal(gen.ok, true, JSON.stringify(gen));
  const genPrompt = llm.calls.find(c => c.kind === 'design').prompt;
  assert.doesNotMatch(genPrompt, /비밀정본브랜드|정본한줄소개|사업계획서 정본/);
  assert.doesNotMatch(genPrompt, /#123456|브랜드태그라인|확정 브랜드 키트/);
  assert.doesNotMatch(genPrompt, /참고시그널ALPHA|참고 디자인 시그널/);
  // revise에서도 원 판의 scope를 읽어 비활성 재료를 동일하게 가린다
  const rev = await engine.revise(WHO, {
    revisionId: gen.drafts[0].revisionId, instruction: '제목만 다듬기', slopCheck: false,
    canonBrief, brandKit, refs,
  });
  assert.equal(rev.ok, true, JSON.stringify(rev));
  const revPrompt = llm.calls.find(c => c.kind === 'revise').prompt;
  assert.doesNotMatch(revPrompt, /비밀정본브랜드|#123456|참고시그널ALPHA/);
  // 일부만 끈 경우(useCanon: true, useBrand: false, useRefs: false)
  llm.calls.length = 0;
  const partial = await engine.generate(WHO, {
    format: 'landing', count: 1, slopCheck: false,
    canonBrief, brandKit, refs,
    scope: {useCanon: true, useBrand: false, useRefs: false},
  });
  assert.equal(partial.ok, true);
  const pPrompt = llm.calls.find(c => c.kind === 'design').prompt;
  assert.match(pPrompt, /비밀정본브랜드/);
  assert.doesNotMatch(pPrompt, /#123456|참고시그널ALPHA/);
});

test('GE2 · GE17 · GE19: list.json 커밋 전 로그아웃은 기존 run · 판을 손상하지 않고, 고아 파일은 다음 저장 때 청소하며 studioBytes에 list.json을 포함한다', async t => {
  const root = temp(t);
  let tick = 10_000;
  const engine = E.createDesignEngine({root, llm: fakeLlm(), now: () => ++tick});
  const gen = await engine.generate(WHO, {format: 'landing', slopCheck: false});
  const [a] = gen.drafts;
  let head = a.revisionId;
  // 20개 살아 있는 판을 채운다(초안 A 19판 + 초안 B 1판 = 20판)
  for (let i = 0; i < E.MAX_ACTIVE_REVISIONS - 2; i++) {
    const r = await engine.revise(WHO, {revisionId: head, instruction: `차례 ${i}`, slopCheck: false});
    assert.equal(r.ok, true);
    head = r.revisionId;
  }
  const listBefore = readJson(path.join(studioDir(root), 'list.json'));
  const runBefore = readJson(path.join(studioDir(root), 'runs', gen.runId + '.json'));
  const oldestBefore = readJson(path.join(studioDir(root), 'revisions', a.revisionId + '.json'));
  assert.equal(oldestBefore.pruned, false);
  // GE2: 새 판을 쓴 뒤 list.json 커밋 직전에 로그아웃 → 기존 runs/<id>.json과 prune 예정 옛 판이 전혀 바뀌지 않는다
  const revDir = path.join(studioDir(root), 'revisions');
  const knownRevs = new Set(fs.readdirSync(revDir));
  const aborted = await engine.revise(WHO, {
    revisionId: head, instruction: '중간 로그아웃', slopCheck: false,
    isCurrent: () => fs.readdirSync(revDir).filter(n => n.endsWith('.json')).every(n => knownRevs.has(n)),
  });
  assert.deepEqual([aborted.ok, aborted.code], [false, 'AUTH_CHANGED']);
  assert.deepEqual(readJson(path.join(studioDir(root), 'list.json')), listBefore, 'list.json 무손상');
  assert.deepEqual(readJson(path.join(studioDir(root), 'runs', gen.runId + '.json')), runBefore, 'runs/<id>.json 무손상');
  assert.deepEqual(readJson(path.join(studioDir(root), 'revisions', a.revisionId + '.json')), oldestBefore, '옛 판이 prune되지 않는다');
  // 중단 때 디스크에 남은 고아 판 파일 + 인위적 고아 묶음 파일
  const strayNewRevs = fs.readdirSync(revDir).filter(n => !knownRevs.has(n));
  assert.equal(strayNewRevs.length, 1, '커밋 전 작성된 고아 판 1개');
  const orphanRunPath = path.join(studioDir(root), 'runs', 'run-orphan00-12345678.json');
  fs.writeFileSync(orphanRunPath, '{"v":1}');
  // GE17: 다음 정상 커밋 때 목록 밖 고아 파일이 모두 청소된다
  const committed = await engine.revise(WHO, {revisionId: head, instruction: '정상 커밋', slopCheck: false});
  assert.equal(committed.ok, true);
  assert.equal(fs.existsSync(path.join(revDir, strayNewRevs[0])), false, '이전 중단 고아 판 파일 청소');
  assert.equal(fs.existsSync(orphanRunPath), false, '이전 고아 묶음 파일 청소');
  assert.equal(readJson(path.join(studioDir(root), 'revisions', a.revisionId + '.json')).pruned, true, '커밋 뒤에는 정상 prune');
  // GE19: studioBytes가 list.json + runs + revisions 바이트 합과 정확히 같다
  const dir = studioDir(root);
  let manual = fs.statSync(path.join(dir, 'list.json')).size;
  for (const sub of ['runs', 'revisions']) {
    for (const n of fs.readdirSync(path.join(dir, sub))) manual += fs.statSync(path.join(dir, sub, n)).size;
  }
  assert.equal(await engine.store.studioBytes(WHO), manual);
  assert.ok(manual > manual - fs.statSync(path.join(dir, 'list.json')).size);
});

test('GE3: 깨지거나 스키마가 틀린 list.json은 CORRUPT를 던지고 기존 이력을 덮어쓰지 않는다', async t => {
  const root = temp(t);
  const engine = E.createDesignEngine({root, llm: fakeLlm()});
  // ENOENT는 빈 목록
  assert.deepEqual((await engine.list(WHO)).runs, []);
  const gen = await engine.generate(WHO, {format: 'landing', count: 1, slopCheck: false});
  assert.equal(gen.ok, true);
  const listFile = path.join(studioDir(root), 'list.json');
  const orphanRev = path.join(studioDir(root), 'revisions', 'rev-keepme00-12345678.json');
  fs.writeFileSync(orphanRev, '{"v":1}');
  for (const bad of ['{broken', '{"v":2,"runs":[]}', '{"v":1,"runs":"nope"}', 'null']) {
    fs.writeFileSync(listFile, bad);
    await assert.rejects(engine.store.readList(WHO), e => e.code === 'CORRUPT', bad);
    await assert.rejects(engine.list(WHO), e => e.code === 'CORRUPT', bad);
    assert.deepEqual(await engine.generate(WHO, {format: 'slides', count: 1, slopCheck: false}), {ok: false, code: 'CORRUPT'});
    assert.equal(fs.readFileSync(listFile, 'utf8'), bad, '깨진 list.json을 덮어쓰지 않는다');
    assert.equal(fs.existsSync(orphanRev), true, '깨진 목록에서는 고아 청소를 돌지 않는다');
  }
});

test('GE4: 모델이 돌려준 HTML의 비밀값은 심판 전송 · 저장 전에(slopCheck=false 포함) SECRET_DETECTED로 막는다', async t => {
  const secretHtml = fmt => GOOD(fmt).replace('달빛 베이커리', '달빛 AKIAABCDEFGHIJKLMNOP');
  // slopCheck: true → 심판 0회, 저장 0건
  const llm1 = fakeLlm({html: secretHtml});
  const e1 = E.createDesignEngine({root: temp(t), llm: llm1});
  const r1 = await e1.generate(WHO, {format: 'landing', count: 1, slopCheck: true});
  assert.deepEqual([r1.ok, r1.code], [false, 'SECRET_DETECTED']);
  assert.equal(llm1.calls.filter(c => c.kind === 'judge').length, 0, '심판에 비밀 HTML을 보내지 않는다');
  assert.equal((await e1.list(WHO)).runs.length, 0);
  // slopCheck: false에서도 저장 차단
  const e2 = E.createDesignEngine({root: temp(t), llm: fakeLlm({html: secretHtml})});
  const r2 = await e2.generate(WHO, {format: 'landing', count: 1, slopCheck: false});
  assert.deepEqual([r2.ok, r2.code], [false, 'SECRET_DETECTED']);
  assert.equal((await e2.list(WHO)).runs.length, 0);
  // r6 H3: fixTurn이 비밀값을 넣어도 재심판 · 저장하지 않고, 이미 검증된 원본 시안을 보존한다
  let judgeCount = 0;
  const fixSecret = scriptedLlm(kind => {
    if (kind === 'judge') { judgeCount++; return {score: 50, issues: [{severity: 'P1', message: '결함'}]}; }
    if (kind === 'fix') return design(secretHtml('고친'));
    return design(GOOD('랜딩'));
  });
  const e3 = E.createDesignEngine({root: temp(t), llm: fixSecret});
  const r3 = await e3.generate(WHO, {format: 'landing', count: 1, slopCheck: true});
  assert.deepEqual([r3.ok, r3.drafts[0].slop.fixed], [true, false]);
  assert.equal(judgeCount, 1, '비밀이 든 고친 판은 재심판하지 않는다');
  assert.doesNotMatch(r3.drafts[0].html, /AKIA/);
  assert.equal((await e3.list(WHO)).runs.length, 1);
  // revise에서도 차단
  const e4 = E.createDesignEngine({root: temp(t), llm: scriptedLlm(kind => (kind === 'revise' ? design(secretHtml('수정')) : design(GOOD('랜딩'))))});
  const base = await e4.generate(WHO, {format: 'landing', count: 1, slopCheck: false});
  const rev = await e4.revise(WHO, {revisionId: base.drafts[0].revisionId, instruction: '수정', slopCheck: false});
  assert.deepEqual([rev.ok, rev.code], [false, 'SECRET_DETECTED']);
});

test('GE5: 10묶음 × 2초안(20개 보호 head) 상태에서 head를 수정해도 살아 있는 판이 20판을 넘지 않는다', async t => {
  const root = temp(t);
  let tick = 1000;
  const engine = E.createDesignEngine({root, llm: fakeLlm(), now: () => ++tick});
  let lastGen = null;
  for (let i = 0; i < E.MAX_RUNS; i++) {
    lastGen = await engine.generate(WHO, {format: 'slides', count: 2, slopCheck: false});
    assert.equal(lastGen.ok, true);
  }
  const prevHead = lastGen.drafts[0].revisionId;
  // 최신 head를 수정 → 이전 head는 비보호(인덱스 1 < 20 위치)가 되고 즉시 prune되어 살아 있는 판이 20개 유지
  const r1 = await engine.revise(WHO, {revisionId: prevHead, instruction: '다듬기 1', slopCheck: false});
  assert.equal(r1.ok, true);
  const r2 = await engine.revise(WHO, {revisionId: r1.revisionId, instruction: '다듬기 2', slopCheck: false});
  assert.equal(r2.ok, true);
  const revDir = path.join(studioDir(root), 'revisions');
  const allRevs = fs.readdirSync(revDir).map(n => readJson(path.join(revDir, n)));
  const live = allRevs.filter(r => !r.pruned);
  assert.equal(live.length, E.MAX_ACTIVE_REVISIONS, '살아 있는 판은 20판 상한을 지킨다');
  assert.equal(await engine.revision(WHO, prevHead), null, 'head에서 내려온 이전 판은 prune');
  assert.equal(await engine.revision(WHO, r1.revisionId), null, '중간 판도 prune');
  assert.ok(await engine.revision(WHO, r2.revisionId), '새 head는 생존');
});

test('GE6: revise 중 동시 revise · revert로 head가 바뀌면 VERSION_CONFLICT로 덮어쓰기를 막는다', async t => {
  const root = temp(t);
  let release = null, entered = null;
  const resetGate = () => new Promise(r => { entered = r; });
  let gateP = null;
  const baseLlm = fakeLlm();
  const llm = {
    ...baseLlm,
    async runJson(input) {
      if (/고칠 요청/.test(input.prompt) && gateP) {
        entered?.();
        await gateP;
      }
      return baseLlm.runJson(input);
    },
  };
  const engine = E.createDesignEngine({root, llm});
  const gen = await engine.generate(WHO, {format: 'landing', count: 1, slopCheck: false});
  const a0 = gen.drafts[0].revisionId;
  const a1 = (await engine.revise(WHO, {revisionId: a0, instruction: '1차 수정', slopCheck: false})).revisionId;
  // (1) revise(a1) 실행 중 revert(a1)가 a0로 되돌림 → VERSION_CONFLICT
  const entered1 = resetGate();
  gateP = new Promise(r => { release = r; });
  const staleRevise = engine.revise(WHO, {revisionId: a1, instruction: '느린 수정', slopCheck: false});
  await entered1;
  const reverted = await engine.revert(WHO, {revisionId: a1});
  assert.equal(reverted.ok, true);
  assert.equal(reverted.revisionId, a0);
  gateP = null;
  release();
  const conflict1 = await staleRevise;
  assert.deepEqual([conflict1.ok, conflict1.code], [false, 'VERSION_CONFLICT']);
  assert.equal((await engine.list(WHO)).active.revisionId, a0, 'active가 덮어씌워지지 않는다');
  assert.equal(readJson(path.join(studioDir(root), 'runs', gen.runId + '.json')).drafts[0].head, a0);
  // (2) 같은 head(a0)에 동시 revise 2건 → 하나만 성공, 다른 하나는 VERSION_CONFLICT
  const entered2 = resetGate();
  gateP = new Promise(r => { release = r; });
  const slow = engine.revise(WHO, {revisionId: a0, instruction: '느린 동시 수정', slopCheck: false});
  await entered2;
  gateP = null;
  const fast = await engine.revise(WHO, {revisionId: a0, instruction: '빠른 동시 수정', slopCheck: false});
  assert.equal(fast.ok, true);
  release();
  const conflict2 = await slow;
  assert.deepEqual([conflict2.ok, conflict2.code], [false, 'VERSION_CONFLICT']);
  assert.equal((await engine.list(WHO)).active.revisionId, fast.revisionId);
});

test('GE8 · GE9 · GE10 · GE16: React TSX 숫자 속성 · body 속성 · 고유 범위 해시 · Tailwind 변환', () => {
  const html1 = `<!doctype html><html><head><style>
    body#landing { margin: 0; color: #1F2430; background-color: #FBF8F3; }
    .hero { display: flex; flex-direction: column; align-items: center; justify-content: space-between; gap: 24px; padding: 64px 24px; margin: 0 auto; max-width: 1200px; width: 100%; height: 480px; position: relative; overflow: hidden; }
    .cta { background-color: #7A3B1D; color: #FFFFFF; border-radius: 12px; font-size: 18px; font-weight: 700; line-height: 1.5; text-align: center; box-shadow: 0 4px 12px rgba(0,0,0,0.1); }
    .cta:hover { opacity: 0.9; }
    @media (width <= 640px) { .hero { gap: 12px; } }
  </style></head>
  <body id="landing" class="page" style="background-color: #FBF8F3; color: #1F2430" dir="rtl" lang="ko">
    <section class="hero">
      <a class="cta" href="#go" tabindex="0">시작</a>
      <table><colgroup><col span="2"></colgroup><tr><td colspan="2" rowspan="3">셀</td></tr></table>
      <ol start="5"><li>항목</li></ol>
    </section>
  </body></html>`;
  const tsx1 = E.convertHtmlToReactTsx(html1);
  // GE8: 숫자 JSX 속성(전체 TSX 경로 + toJsx 직접 경로 모두 검증)
  for (const attr of ['colSpan={2}', 'rowSpan={3}', 'tabIndex={0}', 'span={2}', 'start={5}']) {
    assert.ok(tsx1.includes(attr), `${attr} expected in:\n${tsx1}`);
  }
  const formJsx = E.toJsx('<textarea rows="4" cols="40" maxlength="100" minlength="2"></textarea><input type="text" size="10" tabindex="-1" />');
  for (const attr of ['rows={4}', 'cols={40}', 'maxLength={100}', 'minLength={2}', 'size={10}', 'tabIndex={-1}']) {
    assert.ok(formJsx.includes(attr), `${attr} expected in: ${formJsx}`);
  }
  assert.doesNotMatch(tsx1 + formJsx, /colSpan=\{"2"\}|rowSpan=\{"3"\}|tabIndex=\{"0"\}|rows=\{"4"\}/);
  // GE9: body 속성 보존 + body#landing 스코핑
  assert.ok(tsx1.includes('id={"landing"}'));
  assert.ok(tsx1.includes('style={{backgroundColor: "#FBF8F3", color: "#1F2430"}}'));
  assert.ok(tsx1.includes('dir={"rtl"}'));
  assert.ok(tsx1.includes('lang={"ko"}'));
  const scope1 = /className=\{"(solio-design-root-[0-9a-f]{8})\b/.exec(tsx1)?.[1];
  assert.ok(scope1);
  const css1 = JSON.parse(/const css = (".*");/.exec(tsx1)[1]);
  assert.ok(css1.includes(`.${scope1}#landing{`), 'body#landing 선택자 유지: ' + css1);
  // GE10: 다른 시안은 기본 이름으로 내보내도 서로 다른 고유 범위 클래스
  const html2 = html1.replace('시작', '다른 시안');
  const tsx2 = E.convertHtmlToReactTsx(html2);
  const scope2 = /className=\{"(solio-design-root-[0-9a-f]{8})\b/.exec(tsx2)?.[1];
  assert.ok(scope2 && scope1 !== scope2, `고유 범위 해시 분리: ${scope1} vs ${scope2}`);
  // GE16: Tailwind 유틸리티가 요소에 직접 적용되고, 미변환 · 의사 클래스 · @media는 <style>에 고유 범위로 남는다
  for (const tw of ['flex', 'flex-col', 'items-center', 'justify-between', 'gap-[24px]', 'p-[64px_24px]', 'm-[0_auto]', 'max-w-[1200px]', 'w-full', 'h-[480px]', 'relative', 'overflow-hidden', 'bg-[#7A3B1D]', 'text-[#FFFFFF]', 'rounded-[12px]', 'text-[18px]', 'font-bold', 'leading-[1.5]', 'text-center']) {
    assert.ok(tsx1.includes(tw), `Tailwind ${tw} expected`);
  }
  assert.ok(css1.includes(`.${scope1} .cta{box-shadow:0 4px 12px rgba(0,0,0,0.1)}`), '미변환 선언은 <style> 유지: ' + css1);
  assert.match(css1, new RegExp(`\\.${scope1} \\.cta:hover\\{\\s*opacity:\\s*0\\.9;?\\s*\\}`), '의사 클래스 유지: ' + css1);
  assert.ok(css1.includes(`@media (width <= 640px){.${scope1} .hero{`), '@media 규칙 유지');
  assert.ok(!css1.includes(`.${scope1} .hero{display:flex`), '변환된 단순 규칙은 <style>에서 제거');
  let esbuild = null;
  try { esbuild = require('esbuild'); } catch { esbuild = null; }
  if (esbuild) assert.doesNotThrow(() => esbuild.transformSync(tsx1, {loader: 'tsx'}), 'Tailwind + 숫자 속성 TSX 컴파일');
});

test('GE11: revise 때 기존 SVG 슬롯의 원본 마크업과 alt · aspect 메타를 그대로 보존한다', async t => {
  const root = temp(t);
  const llm = scriptedLlm(kind => (kind === 'revise'
    ? design(GOOD('수정본'), {imageSlots: []})
    : design(GOOD('원본'), {imageSlots: [{id: 'hero', prompt: '빵집', alt: '세로 빵집 사진', aspect: 'portrait'}]})));
  const engine = E.createDesignEngine({root, llm});
  const gen = await engine.generate(WHO, {format: 'landing', count: 1, slopCheck: false, brandKit: {palette: {primary: '#7A3B1D', accent: '#B8643A', surface: '#FBF8F3'}}});
  assert.equal(gen.ok, true);
  assert.match(gen.drafts[0].html, /viewBox="0 0 600 800"/i, 'portrait SVG 생성');
  assert.match(gen.drafts[0].html, /aria-label="세로 빵집 사진"/);
  const origSvg = /<svg\b[^>]*\bclass="solio-slot-svg"[^>]*>[\s\S]*?<\/svg>/.exec(gen.drafts[0].html)?.[0];
  assert.ok(origSvg);
  // brandKit 없이 revise해도 원본 SVG와 alt · aspect가 그대로 유지된다
  const rev = await engine.revise(WHO, {revisionId: gen.drafts[0].revisionId, instruction: '문구 수정', slopCheck: false});
  assert.equal(rev.ok, true);
  assert.ok(rev.html.includes(origSvg), '기존 SVG 마크업 그대로 보존');
  const saved = readJson(path.join(studioDir(root), 'revisions', rev.revisionId + '.json'));
  assert.deepEqual(saved.slots.hero, {kind: 'svg', alt: '세로 빵집 사진', aspect: 'portrait'});
});

test('GE12 · GE13 · GE14 · GE15: 이름 색 · rgb/hsl 대비, 정상 한국어 폼 라벨, Media Query Level 4, canon.title[0] 검사', () => {
  const mk = (css, body = '<p>솔리오 본문</p>') => `<html><head><style>${css}</style></head><body>${body}</body></html>`;
  const codes = (html, opts) => E.auditDesignSlop(html, opts).issues.map(i => i.code);
  // GE12: 이름 색 · transparent · rgb/rgba(쉼표/공백) · hsl/hsla
  assert.ok(codes(mk('body{color:white;background-color:white}@media (width<=640px){p{margin:0}}')).includes('LOW_CONTRAST'));
  assert.ok(codes(mk('body{color:rgb(255,255,255);background:rgb(250 250 250)}@media (width<=640px){p{margin:0}}')).includes('LOW_CONTRAST'));
  assert.ok(codes(mk('body{color:hsl(0, 0%, 95%);background:hsl(0 0% 100%)}@media (width<=640px){p{margin:0}}')).includes('LOW_CONTRAST'));
  assert.ok(codes(mk('body{color:white;background-color:transparent}@media (width<=640px){p{margin:0}}')).includes('LOW_CONTRAST'));
  assert.ok(!codes(mk('html{background:#111111}body{color:white;background:transparent}@media (width<=640px){p{margin:0}}')).includes('LOW_CONTRAST'));
  assert.ok(!codes(mk('body{color:black;background-color:white}@media (width<=640px){p{margin:0}}')).includes('LOW_CONTRAST'));
  // GE13: 폼 UI 라벨 회사명 · 브랜드명은 오탐하지 않고, 실제 자리표시자만 잡는다
  assert.ok(!codes(mk('body{color:#111;background:#fff}@media (width<=640px){p{margin:0}}', '<label for="c">회사명</label><input id="c" type="text"><label for="b">브랜드명</label><input id="b" type="text">')).includes('PLACEHOLDER'));
  for (const ph of ['Lorem ipsum', 'TBD', 'TODO', '여기에 입력', '샘플 텍스트', '[회사명]', '{{회사명}}', '회사명 입력', '브랜드명 입력', '[브랜드명]', '[[SLOT:hero]]']) {
    assert.ok(codes(mk('body{color:#111;background:#fff}@media (width<=640px){p{margin:0}}', `<p>${ph}</p>`)).includes('PLACEHOLDER'), ph);
  }
  // GE14: CSS Media Queries Level 4 범위 문법 인정
  for (const mq of ['@media (width <= 640px){p{margin:0}}', '@media (640px >= width){p{margin:0}}', '@media (width >= 768px){p{margin:0}}', '@media (320px <= width <= 640px){p{margin:0}}']) {
    assert.ok(!codes(mk(`body{color:#111;background:#fff}${mq}`)).includes('NO_MEDIA_QUERY'), mq);
  }
  assert.ok(codes(mk('body{color:#111;background:#fff}@media print{p{margin:0}}')).includes('NO_MEDIA_QUERY'));
  // GE15: canon.title[0] 브랜드 이름 검사
  assert.ok(!codes(mk('body{color:#111;background:#fff}@media (width<=640px){p{margin:0}}', '<p>솔리오 소개</p>'), {canon: {title: ['솔리오']}}).includes('BRAND_NAME_MISSING'));
  assert.ok(codes(mk('body{color:#111;background:#fff}@media (width<=640px){p{margin:0}}', '<p>다른 가게 소개</p>'), {canon: {title: ['솔리오']}}).includes('BRAND_NAME_MISSING'));
});

test('GE18: 심판 응답의 issues에 null · 빈 메시지 · 잘못된 항목이 섞여 있으면 AI_SCHEMA로 거절한다', async t => {
  for (const bad of [
    {score: 100, issues: [null]},
    {score: 100, issues: [{severity: 'P1', message: '   '}]},
    {score: 100, issues: [{severity: 'CRITICAL', message: '심각'}]},
    {score: 100, issues: [{severity: 'P1', code: '', message: '메시지'}]},
    {score: 100, issues: ['문자열 항목']},
  ]) {
    const llm = scriptedLlm(kind => (kind === 'judge' ? bad : design(GOOD('랜딩'))));
    const res = await E.createDesignEngine({root: temp(t), llm}).generate(WHO, {format: 'landing', count: 1});
    assert.equal(res.drafts[0].slop.judge.ok, false, JSON.stringify(bad));
    assert.equal(res.drafts[0].slop.badge, '규칙 점검 완료');
  }
});

test('GF1 · GF6 · GF7 · GF8 · GF15 · GF18: LLM 유료 재시도 차단 · 정산 메타 전파 · 코드 울타리 포함 JSON · 취소 분리 · 프로토타입 방어 · 확정 안내문', async () => {
  const noCli = {findCli: () => null};
  // GF1: chargedMicros가 없거나 0이어도 AI_FORMAT · AI_SCHEMA · TIMEOUT · invalid_provider_response · unbilled:false는 두 번째 유료 공급자로 넘어가지 않는다
  for (const reply of [
    {ok: true, value: 'JSON 아님'},
    {ok: true, value: '{"wrong":1}'},
    {ok: false, code: 'TIMEOUT'},
    {ok: false, code: 'invalid_provider_response'},
    {ok: false, code: 'provider_failure', unbilled: false},
  ]) {
    const asked = [];
    const byokApp = {designProviders: () => ['claude', 'openai'], runDesignTask: async i => { asked.push(i.provider); return reply; }};
    const res = await Llm.createDesignLlm({byokApp, deps: noCli}).runJson({prompt: 'x', schema: E.judgeSchema, preferred: 'byok'});
    assert.equal(res.ok, false);
    assert.deepEqual(asked, ['claude'], '유료 2중 전송 금지: ' + JSON.stringify(reply));
  }
  // GF6: 성공 경로에서도 settlementPending · meterOverrun · estimatedAtCeiling · requestId 전파
  const byokSuccess = {
    designProviders: () => ['openai'],
    runDesignTask: async () => ({ok: true, value: '{"a":1}', chargedMicros: 42, settlementPending: true, meterOverrun: true, estimatedAtCeiling: true, requestId: 'req-99'}),
  };
  const okRes = await Llm.createDesignLlm({byokApp: byokSuccess, deps: noCli}).runJson({prompt: 'x', schema: {type: 'object'}, preferred: 'byok'});
  assert.deepEqual([okRes.ok, okRes.chargedMicros, okRes.settlementPending, okRes.meterOverrun, okRes.estimatedAtCeiling, okRes.requestId], [true, 42, true, true, true, 'req-99']);
  // GF7: HTML 문자열 안에 코드 울타리(```)가 들어 있는 유효 JSON을 첫 시도에서 바로 파싱한다
  const fencedInside = '{"html":"<pre>```js\\nconst x = 1;\\n```</pre>"}';
  assert.deepEqual(Llm.parseJsonText(fencedInside), {html: '<pre>```js\nconst x = 1;\n```</pre>'});
  assert.deepEqual(Llm.parseJsonText('```json\n' + fencedInside + '\n```'), {html: '<pre>```js\nconst x = 1;\n```</pre>'});
  // GF8: CANCELLED는 AUTH_CHANGED로 바뀌지 않는다(사전 중단 signal 포함)
  const ac = new AbortController();
  ac.abort();
  await assert.rejects(Llm.defaultRunCli({provider: 'claude', file: '/bin/claude', prompt: 'x', schema: {}, isCurrent: () => true, signal: ac.signal}), e => e.code === 'CANCELLED');
  const cliLlm = Llm.createDesignLlm({deps: {findCli: () => '/bin/claude', runCli: Llm.defaultRunCli}});
  const preCancelled = await cliLlm.runJson({prompt: 'x', schema: {type: 'object'}, signal: ac.signal});
  assert.deepEqual([preCancelled.ok, preCancelled.code], [false, 'CANCELLED']);
  const byokCancelled = await Llm.createDesignLlm({byokApp: {designProviders: () => ['openai'], runDesignTask: async () => ({ok: false, code: 'CANCELLED', chargedMicros: 7})}, deps: noCli})
    .runJson({prompt: 'x', schema: {type: 'object'}, preferred: 'byok'});
  assert.deepEqual([byokCancelled.ok, byokCancelled.code, byokCancelled.chargedMicros], [false, 'CANCELLED', 7]);
  // GF15: 프로토타입 상속 속성(constructor · toString)이 additionalProperties:false · required를 통과하지 못한다
  const strictSchema = {type: 'object', additionalProperties: false, required: ['a'], properties: {a: {type: 'string'}}};
  assert.equal(Llm.matchesSchema({a: 'ok', constructor: 'evil'}, strictSchema), false);
  assert.equal(Llm.matchesSchema({a: 'ok', toString: 'evil'}, strictSchema), false);
  assert.equal(Llm.matchesSchema({}, {type: 'object', required: ['toString']}), false);
  assert.equal(Llm.matchesSchema({}, {type: 'object', required: ['constructor']}), false);
  // GF18: 로컬 CLI가 없을 때 describe() · detectRuntime() BYOK 안내문이 설계.md 3절 확정 문구와 일치
  const EXPECTED_BYOK = '로컬 구독 도구가 없어 등록된 본인 API 키로 실행합니다. 설정한 예산 한도 안에서 사용됩니다.';
  assert.equal(Llm.detectRuntime({byokApp: byokSuccess, deps: noCli}).notice, EXPECTED_BYOK);
  assert.equal(Llm.createDesignLlm({byokApp: byokSuccess, deps: noCli}).describe().notice, EXPECTED_BYOK);
});

test('GF2 · GF3 · GF4 · GF5 · GF13 · GF14: 이미지 이중 과금 방지 · 세션 전환 과금 보존 · 압축 후 세션 확인 · 마감 계산 · WebP 완결성 · null 슬롯 방어', async () => {
  const passthrough = async b => ({buffer: b, mime: Img.sniffMime(b)});
  // GF2: 슬롯 Promise가 chargedMicros와 함께 거부돼도 한 번만 합산한다
  const rejectPaid = {designProviders: () => ['openai'], runDesignTask: async () => { throw Object.assign(new Error('fail'), {code: 'provider_failure', chargedMicros: 500}); }};
  const r2 = await Img.createDesignImages({getByokApp: () => rejectPaid, deps: {compress: passthrough}})
    .generate({slots: [{id: 'a', prompt: '빵'}], includeImages: true, lateGraceMs: 50});
  assert.equal(r2.images.chargedMicros, 500, '거부된 슬롯 과금은 1회만 합산');
  assert.equal(r2.images.settlementPending, undefined);
  // GF3: 유료 응답 수신 뒤(또는 2번째 슬롯에서) 세션이 바뀌면 AUTH_CHANGED에 누적 chargedMicros · settlementPending 보존
  let cur1 = true;
  let call1 = 0;
  const authAfterPaid = {designProviders: () => ['openai'], runDesignTask: async () => {
    call1++;
    if (call1 === 1) return {ok: true, binary: PNG, chargedMicros: 300};
    cur1 = false;
    return {ok: true, binary: PNG, chargedMicros: 400, settlementPending: true};
  }};
  await assert.rejects(
    Img.createDesignImages({getByokApp: () => authAfterPaid, deps: {compress: passthrough}})
      .generate({slots: [{id: 'a', prompt: '빵'}, {id: 'b', prompt: '가게'}], includeImages: true, isCurrent: () => cur1}),
    e => e.code === 'AUTH_CHANGED' && e.chargedMicros === 700 && e.settlementPending === true
  );
  // GF4: compress 진행 중 세션이 바뀌면 이전 세션의 이미지 바이트를 돌려주지 않고 AUTH_CHANGED(과금 보존)
  let cur2 = true;
  const paidOk = {designProviders: () => ['openai'], runDesignTask: async () => ({ok: true, binary: PNG, chargedMicros: 250})};
  await assert.rejects(
    Img.createDesignImages({getByokApp: () => paidOk, deps: {compress: async b => { cur2 = false; return {buffer: b, mime: 'image/png'}; }}})
      .generate({slots: [{id: 'a', prompt: '빵'}], includeImages: true, isCurrent: () => cur2}),
    e => e.code === 'AUTH_CHANGED' && e.chargedMicros === 250
  );
  // GF5: 압축 마감은 Math.min(slotRemainingMs, totalRemainingMs)로 묶이고, left는 allowImages() 대기 뒤에 계산한다
  const t0 = Date.now();
  const slowComp = () => new Promise(r => setTimeout(() => r({buffer: PNG, mime: 'image/png'}), 5000).unref());
  const r5 = await Img.createDesignImages({getByokApp: () => paidOk, deps: {compress: slowComp}})
    .generate({slots: [{id: 'a', prompt: '빵'}], includeImages: true, slotMs: 120, totalMs: 90_000});
  assert.equal(r5.images.reason, 'timeout');
  assert.ok(Date.now() - t0 < 2000, '전체 예산이 커도 압축이 슬롯 마감을 넘기지 않는다');
  const seenTimeouts = [];
  const capTimeout = {designProviders: () => ['openai'], runDesignTask: async i => { seenTimeouts.push(i.timeoutMs); return {ok: true, binary: PNG}; }};
  let fakeClock = 0;
  const r5b = await Img.createDesignImages({getByokApp: () => capTimeout, deps: {compress: passthrough, now: () => fakeClock}})
    .generate({slots: [{id: 'a', prompt: '빵'}], includeImages: true, slotMs: 35_000, totalMs: 5000, allowImages: async () => { fakeClock += 3500; return true; }});
  assert.equal(r5b.images.generated, 1);
  assert.equal(seenTimeouts[0], 1500, 'allowImages 대기 시간이 left에 반영된다');
  // GF13: 잘린 WebP · RIFF 길이 초과 · 페이로드 없는 VP8X는 거절하고 정상 WebP만 통과한다
  const opts = {sharp: null, nativeImage: null};
  const makeWebp = (chunks, overrideRiffSize = null) => {
    const body = Buffer.concat([Buffer.from('WEBP'), ...chunks]);
    const hdr = Buffer.alloc(8);
    hdr.write('RIFF', 0, 'ascii');
    hdr.writeUInt32LE(overrideRiffSize ?? body.length, 4);
    return Buffer.concat([hdr, body]);
  };
  const chunk = (fourcc, data, overrideSize = null) => {
    const h = Buffer.alloc(8);
    h.write(fourcc, 0, 'ascii');
    h.writeUInt32LE(overrideSize ?? data.length, 4);
    const pad = data.length & 1 ? Buffer.alloc(1) : Buffer.alloc(0);
    return Buffer.concat([h, data, pad]);
  };
  const vp8lData = Buffer.alloc(5);
  vp8lData[0] = 0x2f;
  vp8lData.writeUInt32LE(((400 - 1) & 0x3fff) | (((300 - 1) & 0x3fff) << 14), 1);
  const vp8xData = Buffer.alloc(10);
  vp8xData.writeUIntLE(400 - 1, 4, 3);
  vp8xData.writeUIntLE(300 - 1, 7, 3);
  const validVp8x = makeWebp([chunk('VP8X', vp8xData), chunk('VP8L', vp8lData)]);
  assert.equal((await Img.compressImage(validVp8x, opts)).mime, 'image/webp');
  // RIFF 길이가 버퍼보다 큰 잘린 파일
  await assert.rejects(Img.compressImage(makeWebp([chunk('VP8L', vp8lData)], 9999), opts), e => e.code === 'IMAGE_COMPRESS');
  // 청크 payload 크기가 잘린 파일
  await assert.rejects(Img.compressImage(makeWebp([chunk('VP8L', vp8lData, 500)]), opts), e => e.code === 'IMAGE_COMPRESS');
  // 페이로드 청크 없는 헤더 전용 VP8X
  await assert.rejects(Img.compressImage(makeWebp([chunk('VP8X', vp8xData)]), opts), e => e.code === 'IMAGE_COMPRESS');
  // GF14: null · 비객체 · id 누락 슬롯이 안전하게 처리된다('undefined' 매칭 금지)
  const r14 = await Img.createDesignImages({getByokApp: () => null}).generate({
    slots: [null, undefined, 42, {prompt: '빵'}, {id: 123, prompt: '가게'}],
    includeImages: false,
  });
  assert.deepEqual(r14.slots.map(s => s.id), ['slot1', 'slot2']);
});

// ───────────── GPT 6.2 Astra r3 회귀(GG1 ~ GG18, GH1 ~ GH8) ─────────────

test('GG1 · GG2 · GG3: list.json 누락 이력 보호 · runs/<id>.json 충돌 복구 · 커밋 후 checkpoint 재확인', async t => {
  const C = require('../src/solio-design-common.cjs');
  // GG1: list.json만 빠지고 runs/ 또는 revisions/에 기존 .json이 남아 있으면 CORRUPT를 던지고 sweepOrphans가 지우지 않는다
  const root1 = temp(t);
  const e1 = E.createDesignEngine({root: root1, llm: fakeLlm()});
  const g1 = await e1.generate(WHO, {format: 'landing', count: 1, slopCheck: false});
  assert.equal(g1.ok, true);
  const listFile1 = path.join(studioDir(root1), 'list.json');
  const revFile1 = path.join(studioDir(root1), 'revisions', g1.drafts[0].revisionId + '.json');
  const runFile1 = path.join(studioDir(root1), 'runs', g1.runId + '.json');
  fs.unlinkSync(listFile1);
  await assert.rejects(e1.store.readList(WHO), e => e.code === 'CORRUPT');
  assert.deepEqual(await e1.generate(WHO, {format: 'slides', count: 1, slopCheck: false}), {ok: false, code: 'CORRUPT'});
  assert.equal(fs.existsSync(revFile1), true, '복구 가능한 revision 파일 유지');
  assert.equal(fs.existsSync(runFile1), true, '복구 가능한 run 파일 유지');

  // GG2: list.json 원자 커밋 뒤 runs/<id>.json 쓰기가 실패해도 성공을 돌려주고, readRun · 다음 revise가 복구한다
  const root2 = temp(t);
  let failRunSync = false;
  const e2 = E.createDesignEngine({
    root: root2, llm: fakeLlm(),
    writeJson: async (file, value, boundary) => {
      if (failRunSync && file.includes(`${path.sep}runs${path.sep}`)) throw Object.assign(new Error('EIO'), {code: 'EIO'});
      return C.writeJson(file, value, boundary);
    },
  });
  const g2 = await e2.generate(WHO, {format: 'landing', count: 1, slopCheck: false});
  const r0 = g2.drafts[0].revisionId;
  failRunSync = true;
  const r1 = await e2.revise(WHO, {revisionId: r0, instruction: '1차 수정', slopCheck: false});
  assert.equal(r1.ok, true, 'list.json 커밋 뒤 runs/<id>.json 동기화 실패는 성공을 뒤집지 않는다');
  // 디스크의 runs/<id>.json은 아직 r0이지만 readRun은 list.json 기준으로 r1을 반환한다
  assert.equal(readJson(path.join(studioDir(root2), 'runs', g2.runId + '.json')).drafts[0].head, r0);
  assert.equal((await e2.store.readRun(WHO, g2.runId)).drafts[0].head, r1.revisionId);
  failRunSync = false;
  const r2 = await e2.revise(WHO, {revisionId: r1.revisionId, instruction: '2차 수정', slopCheck: false});
  assert.equal(r2.ok, true, '다음 revise가 list.json 기준으로 정상 진행');
  assert.equal(readJson(path.join(studioDir(root2), 'runs', g2.runId + '.json')).drafts[0].head, r2.revisionId, '디스크 runs/<id>.json 치유');

  // GG3: list.json 커밋 직후 세션이 끊기면 existingUpdates · prunedRevs · 고아 삭제를 즉시 멈춘다
  const root3 = temp(t);
  let tick = 5000;
  let sessionLive = true;
  let dropAfterList = false;
  const e3 = E.createDesignEngine({
    root: root3, llm: fakeLlm(), now: () => ++tick,
    writeJson: async (file, value, boundary) => {
      await C.writeJson(file, value, boundary);
      if (dropAfterList && file.endsWith(`${path.sep}list.json`)) sessionLive = false;
    },
  });
  const g3 = await e3.generate(WHO, {format: 'landing', slopCheck: false});
  let head3 = g3.drafts[0].revisionId;
  const oldest3 = head3;
  for (let i = 0; i < E.MAX_ACTIVE_REVISIONS - 2; i++) {
    const r = await e3.revise(WHO, {revisionId: head3, instruction: `수정 ${i}`, slopCheck: false});
    assert.equal(r.ok, true);
    head3 = r.revisionId;
  }
  const orphan3 = path.join(studioDir(root3), 'runs', 'run-orphan01-12345678.json');
  fs.writeFileSync(orphan3, '{"v":1}');
  dropAfterList = true;
  const rPost = await e3.revise(WHO, {revisionId: head3, instruction: '커밋 직후 로그아웃', slopCheck: false, isCurrent: () => sessionLive});
  assert.deepEqual([rPost.ok, rPost.code], [false, 'AUTH_CHANGED'], 'r7 GH2: 커밋 직후 세션이 바뀌면 이전 회원 결과를 돌려주지 않고 AUTH_CHANGED로 중단');
  assert.equal(readJson(path.join(studioDir(root3), 'runs', g3.runId + '.json')).drafts[0].head, head3, '세션 종료 후 existingUpdates 중단');
  assert.equal(readJson(path.join(studioDir(root3), 'revisions', oldest3 + '.json')).pruned, false, '세션 종료 후 prunedRevs 중단');
  assert.equal(fs.existsSync(orphan3), true, '세션 종료 후 고아 파일 삭제 중단');
});

test('GG4 · GG5 · GG6 · GG7 · GG8 · GG9 · GG10 · Fable r4: React TSX 타입 · 무계층 특수성 · body 클래스/id 스코핑 · 줄임 속성 · 커스텀 속성 · 키프레임 격리', () => {
  const htmlA = `<!doctype html><html><head><style>
    :root { --BrandInk: #1F2430; }
    section { display: block; }
    section.card { display: grid; }
    .row { display: flex; }
    .card { display: flex; --CardAccent: #7A3B1D; }
    .box { margin-top: 8px; margin: 16px; overflow-x: scroll; overflow: hidden; }
    .theme h1 { color: var(--BrandInk); }
    #landing h1 { font-size: 28px; }
    .theme-sub h1 { font-size: 16px; }
    .anim { animation: fade 0.4s ease-in-out, pulse 1s infinite; animation-name: fade; }
    @keyframes fade { from { opacity: 0 } to { opacity: 1 } }
    @keyframes pulse { 0% { opacity: 1 } 100% { opacity: 0.5 } }
    @media (max-width: 640px) { .row { display: block; } }
  </style></head>
  <body id="landing" class="theme" style="--RootBg: #fff; color: #111">
    <section class="row"><h1 class="anim" style="animation: fade 0.5s linear">제목</h1></section>
    <section class="card"><div class="box" style="--accent: #f00; color: #222">내용</div><p style="color: #333">일반</p></section>
    <div class="theme-sub"><h1>보조</h1></div>
  </body></html>`;
  const tsxA = E.convertHtmlToReactTsx(htmlA, 'StudioDemo');
  // GG4: import type React + React.ReactElement
  assert.match(tsxA, /^import type React from 'react';/);
  assert.match(tsxA, /export default function StudioDemo\(\): React\.ReactElement \{/);
  assert.doesNotMatch(tsxA, /JSX\.Element/);
  const scopeA = /className=\{"(studio-demo-root-[0-9a-f]{8})\b/.exec(tsxA)?.[1];
  assert.ok(scopeA);
  const hashA = scopeA.slice(-8);
  const cssA = JSON.parse(/const css = (".*");/.exec(tsxA)[1]);
  // GG5 · Fable r4: @layer components를 쓰지 않아 Tailwind v3 preflight에 기본 스타일이 지지 않고, section{display:block}과 충돌하는 .row/.card display는 추출하지 않아 특수성 역전을 막는다
  assert.equal(cssA.includes('@layer'), false, '@layer 없이 출력: ' + cssA);
  assert.ok(cssA.includes(`.${scopeA} section{`), 'section 규칙 유지');
  assert.match(tsxA, /<section className=\{"row"\}>/, 'section{display:block}과 충돌하는 .row display는 추출하지 않음');
  assert.ok(cssA.includes(`.${scopeA} .row{display:flex}`), '.row display는 .scope .row로 유지되어 .scope section을 이긴다: ' + cssA);
  assert.match(tsxA, /<section className=\{"card"\}>/, 'section.card와 충돌하는 .card display는 추출하지 않음');
  assert.ok(cssA.includes(`.${scopeA} .card{display:flex;--CardAccent:#7A3B1D}`), '.card display와 대소문자 보존 커스텀 속성 유지: ' + cssA);
  assert.ok(cssA.indexOf(`@media (max-width: 640px)`) > cssA.indexOf(`.${scopeA} .row{display:flex}`), '@media 원순서 유지');
  // GG6: body class/id를 겨냥하는 선택자는 래퍼에 바로 붙이고, 다른 접두사(.theme-sub)는 자손 선택자 유지
  assert.ok(cssA.includes(`.${scopeA}.theme h1{`), 'body .theme 직접 부착: ' + cssA);
  assert.ok(cssA.includes(`.${scopeA}#landing h1{`), 'body #landing 직접 부착: ' + cssA);
  assert.ok(cssA.includes(`.${scopeA} .theme-sub h1{`), '.theme-sub는 자손 선택자 유지: ' + cssA);
  // GG7: margin · overflow 줄임 속성이 개별 속성(mt-[8px], overflow-x-scroll)을 정리한다
  assert.match(tsxA, /className=\{"box m-\[16px\] overflow-hidden"\}/, 'GG7 margin/overflow 정리: ' + tsxA);
  assert.doesNotMatch(tsxA, /mt-\[8px\]|overflow-x-scroll/);
  // GG8: CSS 커스텀 속성 대소문자 보존(React 변환 + rootColors)
  assert.ok(cssA.includes('--BrandInk'), 'CSS --BrandInk 대소문자 보존');
  assert.ok(cssA.includes('--CardAccent'), 'CSS --CardAccent 대소문자 보존');
  assert.deepEqual(E.rootColors(':root{--BrandInk:#EEEEEE;--BrandBg:#FFFFFF}body{color:var(--BrandInk);background:var(--BrandBg)}'), {fg: '#EEEEEE', bg: '#FFFFFF'});
  assert.deepEqual(E.rootColors(':root{--BrandInk:#EEEEEE}body{color:var(--brandink);background:#FFFFFF}'), {fg: null, bg: '#FFFFFF'});
  // GG9: 인라인 style에 --* 커스텀 속성이 있으면 as React.CSSProperties 단언, 없으면 생략
  assert.ok(tsxA.includes('style={{"--RootBg": "#fff", color: "#111"} as React.CSSProperties}'));
  assert.ok(tsxA.includes('style={{"--accent": "#f00", color: "#222"} as React.CSSProperties}'));
  assert.ok(tsxA.includes('style={{color: "#333"}}'));
  // GG10: @keyframes 이름과 animation/animation-name(인라인 포함)이 고유 해시로 격리되어 다른 시안과 충돌하지 않는다
  assert.ok(cssA.includes(`@keyframes fade-${hashA}{ from { opacity: 0 } to { opacity: 1 } }`), 'fade 키프레임 격리: ' + cssA);
  assert.ok(cssA.includes(`@keyframes pulse-${hashA}{`), 'pulse 키프레임 격리: ' + cssA);
  assert.ok(cssA.includes(`animation:fade-${hashA} 0.4s ease-in-out, pulse-${hashA} 1s infinite`), 'animation 참조 갱신: ' + cssA);
  assert.ok(cssA.includes(`animation-name:fade-${hashA}`), 'animation-name 참조 갱신: ' + cssA);
  assert.ok(tsxA.includes(`style={{animation: "fade-${hashA} 0.5s linear"}}`), '인라인 animation 참조 갱신: ' + tsxA);
  const tsxB = E.convertHtmlToReactTsx(htmlA.replace('제목', '다른 시안'), 'StudioDemo');
  const hashB = /className=\{"studio-demo-root-([0-9a-f]{8})\b/.exec(tsxB)?.[1];
  assert.ok(hashB && hashB !== hashA);
  assert.ok(JSON.parse(/const css = (".*");/.exec(tsxB)[1]).includes(`@keyframes fade-${hashB}{`));
  let esbuild = null;
  try { esbuild = require('esbuild'); } catch { esbuild = null; }
  if (esbuild) assert.doesNotThrow(() => esbuild.transformSync(tsxA, {loader: 'tsx'}), 'GG4~GG10 TSX 컴파일');
});

test('GG11 ~ GG18: auditDesignSlop 인라인 body 대비 · 기본 캔버스 대비 · !important · srcset/poster/data · 3열 클래스 사용 · rgb/hsl/이름색 · 엔티티 · @media print', () => {
  const codes = (html, opts) => E.auditDesignSlop(html, opts).issues.map(i => i.code);
  const mq = '@media (max-width:640px){p{margin:0}}';
  // GG11: <body style="color:white;background:white">
  assert.ok(codes(`<html><head><style>${mq}</style></head><body style="color:white;background:white"><p>본문</p></body></html>`).includes('LOW_CONTRAST'));
  // GG12: bg 미지정(기본 #FFFFFF) · fg 미지정(기본 #000000)
  assert.ok(codes(`<html><head><style>body{color:white}${mq}</style></head><body><p>본문</p></body></html>`).includes('LOW_CONTRAST'));
  assert.ok(codes(`<html><head><style>body{background:#111111}${mq}</style></head><body><p>본문</p></body></html>`).includes('LOW_CONTRAST'));
  assert.ok(!codes(`<html><head><style>body{color:#111111}${mq}</style></head><body><p>본문</p></body></html>`).includes('LOW_CONTRAST'));
  // GG13: !important 선언은 뒤 일반 선언에 덮이지 않는다
  assert.ok(codes(`<html><head><style>body{color:white !important;background:white}body{color:#111111}${mq}</style></head><body><p>본문</p></body></html>`).includes('LOW_CONTRAST'));
  assert.ok(!codes(`<html><head><style>body{color:#111111 !important;background:white}body{color:white}${mq}</style></head><body><p>본문</p></body></html>`).includes('LOW_CONTRAST'));
  // GG14: srcset · poster · data 외부 리소스 차단(data-* 커스텀 속성은 제외)
  assert.ok(codes(`<html><head><style>${mq}</style></head><body><img srcset="https://example.org/hero.png 1x"><p>본문</p></body></html>`).includes('EXTERNAL_RESOURCE'));
  assert.ok(codes(`<html><head><style>${mq}</style></head><body><video poster="https://example.org/p.jpg"></video><p>본문</p></body></html>`).includes('EXTERNAL_RESOURCE'));
  assert.ok(codes(`<html><head><style>${mq}</style></head><body><object data="https://example.org/x.svg"></object><p>본문</p></body></html>`).includes('EXTERNAL_RESOURCE'));
  assert.ok(!codes(`<html><head><style>${mq}</style></head><body><div data-url="https://example.org/ok">본문</div></body></html>`).includes('EXTERNAL_RESOURCE'));
  // GG15: .cards 3열 그리드 클래스를 3개 요소에 적용하면 THREE_CARD_GRID
  const gridHtml = n => `<html><head><style>body{color:#111;background:#fff}.cards{display:grid;grid-template-columns:repeat(3,1fr)}${mq}</style></head><body>${'<section class="cards">a</section>'.repeat(n)}</body></html>`;
  assert.ok(codes(gridHtml(3)).includes('THREE_CARD_GRID'));
  assert.ok(!codes(gridHtml(2)).includes('THREE_CARD_GRID'));
  // GG16: rgb/rgba/hsl/이름 색으로 브랜드 주색 · 피할 색 검사
  const cPage = style => `<html><head><style>body{color:#111;background:#fff}${style}${mq}</style></head><body><p>달빛</p></body></html>`;
  assert.ok(!codes(cPage('.cta{background:rgb(122, 59, 29)}'), {brandKit: {palette: {primary: '#7A3B1D'}}}).includes('BRAND_PRIMARY_MISSING'));
  assert.ok(!codes(cPage('.cta{color:red}'), {brandKit: {palette: {primary: '#FF0000'}}}).includes('BRAND_PRIMARY_MISSING'));
  assert.ok(!codes(cPage('.cta{color:hsl(0 100% 50%)}'), {brandKit: {palette: {primary: '#FF0000'}}}).includes('BRAND_PRIMARY_MISSING'));
  assert.ok(codes(cPage('.box{background:rgba(255, 0, 0, 0.8)}'), {canon: {avoidColors: '#FF0000'}}).includes('AVOID_COLOR_USED'));
  assert.ok(codes(cPage('.box{border:1px solid red}'), {canon: {avoidColors: '#FF0000'}}).includes('AVOID_COLOR_USED'));
  assert.ok(!codes(cPage('.red-box{background:transparent;color:#111}'), {canon: {avoidColors: '#000000 #FF0000'}}).includes('AVOID_COLOR_USED'));
  // GG17: HTML 엔티티 디코딩으로 A&amp;B가 브랜드 이름 A&B와 매칭된다
  assert.ok(!codes(`<html><head><style>body{color:#111;background:#fff}${mq}</style></head><body><h1>A&amp;B</h1><p>Tom&#39;s &#x26; Co</p></body></html>`, {canon: {brandName: 'A&B'}}).includes('BRAND_NAME_MISSING'));
  assert.ok(!codes(`<html><head><style>body{color:#111;background:#fff}${mq}</style></head><body><p>Tom&#39;s &#x26; Co</p></body></html>`, {canon: {brandName: "Tom's & Co"}}).includes('BRAND_NAME_MISSING'));
  // GG18: @media print and (max-width:640px)는 반응형으로 인정하지 않는다
  assert.ok(codes('<html><head><style>body{color:#111;background:#fff}@media print and (max-width:640px){p{margin:0}}</style></head><body><p>본문</p></body></html>').includes('NO_MEDIA_QUERY'));
  assert.ok(!codes('<html><head><style>body{color:#111;background:#fff}@media screen and (max-width:640px){p{margin:0}}</style></head><body><p>본문</p></body></html>').includes('NO_MEDIA_QUERY'));
});

test('GH2 · GH3 · GH5 · GH6 · GH7: stale revise 충돌 · 초안별 head revert · 실패 과금 전파 · 유료 이미지 보존 · 재심판 퇴보 거부', async t => {
  // GH2: 이미 R2가 저장된 상태에서 옛 판 R1을 고치려 하면 LLM 호출 없이 VERSION_CONFLICT
  const root1 = temp(t);
  const llm1 = fakeLlm();
  const e1 = E.createDesignEngine({root: root1, llm: llm1});
  const g1 = await e1.generate(WHO, {format: 'landing', slopCheck: false});
  const [a1, b1] = g1.drafts;
  const a2 = await e1.revise(WHO, {revisionId: a1.revisionId, instruction: 'R2', slopCheck: false});
  assert.equal(a2.ok, true);
  const beforeCalls = llm1.calls.length;
  const stale = await e1.revise(WHO, {revisionId: a1.revisionId, instruction: 'R1 덮어쓰기 시도', slopCheck: false});
  assert.deepEqual([stale.ok, stale.code], [false, 'VERSION_CONFLICT']);
  assert.equal(llm1.calls.length, beforeCalls, 'stale revise는 LLM을 호출하지 않는다');
  assert.equal((await e1.store.readRun(WHO, g1.runId)).drafts.find(d => d.draftId === 'A').head, a2.revisionId);

  // GH3: 다른 탭에서 B를 선택(active=B1)한 상태에서 A2를 revert하면 A2가 아니라 A1으로 되돌리고, A1은 NO_PARENT
  assert.equal((await e1.selectDraft(WHO, {runId: g1.runId, draftId: 'B'})).revisionId, b1.revisionId);
  const revA = await e1.revert(WHO, {revisionId: a2.revisionId});
  assert.equal(revA.ok, true);
  assert.equal(revA.revisionId, a1.revisionId, '전역 active가 B여도 A2는 부모 A1으로 되돌린다');
  assert.equal((await e1.selectDraft(WHO, {runId: g1.runId, draftId: 'B'})).revisionId, b1.revisionId);
  assert.deepEqual(await e1.revert(WHO, {revisionId: a1.revisionId}), {ok: false, code: 'NO_PARENT'});

  // GH5: LLM · 이미지 실패 반환에 과금 · 정산 메타(chargedMicros · settlementPending · requestId · meterOverrun · estimatedAtCeiling) 전파
  const paidFailLlm = {
    async runJson() {
      return {ok: false, code: 'AI_FORMAT', chargedMicros: 1234, settlementPending: true, requestId: 'req-gh5', meterOverrun: true, estimatedAtCeiling: true};
    },
    pickJudge: () => null,
  };
  const gFail = await E.createDesignEngine({root: temp(t), llm: paidFailLlm}).generate(WHO, {format: 'landing', count: 1, slopCheck: false});
  assert.deepEqual(
    [gFail.ok, gFail.code, gFail.chargedMicros, gFail.settlementPending, gFail.requestId, gFail.meterOverrun, gFail.estimatedAtCeiling],
    [false, 'AI_FORMAT', 1234, true, 'req-gh5', true, true]
  );
  // revise LLM 실패에서도 전파
  const rRoot = temp(t);
  let failRev = false;
  const baseLlm = fakeLlm();
  const revBillLlm = {
    ...baseLlm,
    async runJson(input) {
      if (failRev) return {ok: false, code: 'provider_failure', chargedMicros: 777, settlementPending: true, requestId: 'req-rev5', meterOverrun: true, estimatedAtCeiling: true};
      return baseLlm.runJson(input);
    },
  };
  const eRev = E.createDesignEngine({root: rRoot, llm: revBillLlm});
  const baseGen = await eRev.generate(WHO, {format: 'landing', count: 1, slopCheck: false});
  failRev = true;
  const rFail = await eRev.revise(WHO, {revisionId: baseGen.drafts[0].revisionId, instruction: '수정', slopCheck: false});
  assert.deepEqual(
    [rFail.ok, rFail.code, rFail.chargedMicros, rFail.settlementPending, rFail.requestId, rFail.meterOverrun, rFail.estimatedAtCeiling],
    [false, 'provider_failure', 777, true, 'req-rev5', true, true]
  );
  // 이미지 생성 중 AUTH_CHANGED 시 LLM + 이미지 누적 과금 전파
  const paidGenLlm = {
    async runJson() { return {ok: true, value: design(GOOD('랜딩')), mode: 'byok', provider: 'openai', vendor: 'openai', chargedMicros: 400, requestId: 'req-llm'}; },
    pickJudge: () => null,
  };
  const paidImgAbort = {
    async generate() { throw Object.assign(new Error('AUTH_CHANGED'), {code: 'AUTH_CHANGED', chargedMicros: 300, settlementPending: true}); },
  };
  const gImgFail = await E.createDesignEngine({root: temp(t), llm: paidGenLlm, images: paidImgAbort}).generate(WHO, {format: 'landing', count: 1, includeImages: true, slopCheck: false});
  assert.deepEqual([gImgFail.ok, gImgFail.code, gImgFail.chargedMicros, gImgFail.settlementPending, gImgFail.requestId], [false, 'AUTH_CHANGED', 700, true, 'req-llm']);

  // GH6: 자동 수정 후보가 유료 생성 이미지 슬롯을 빼면 후보를 거절하고 원본 유료 이미지를 보존한다
  const paidImages = {
    async generate({slots}) {
      return {
        images: {requested: true, generated: slots.length, fallback: 0, reason: 'none', message: '', provider: 'openai', chargedMicros: 500},
        slots: slots.map(s => ({id: s.id, alt: s.alt, kind: 'image', mime: 'image/png', bytes: PNG.length, markup: `<img class="solio-slot-img" src="data:image/png;base64,${PNG.toString('base64')}" alt="${s.alt}" width="960">`})),
      };
    },
  };
  const dropImgFix = scriptedLlm((kind, prompt, n) => {
    if (kind === 'judge') return n === 1 ? {score: 60, issues: [{severity: 'P1', message: '개선 필요'}]} : {score: 95, issues: []};
    if (kind === 'fix') return design(GOOD('이미지 빠짐').replace('[[SLOT:hero]]', '<p>그림 제거됨</p>'), {title: '그림 뺀 판'});
    return design(GOOD('원본'));
  });
  const gh6 = await E.createDesignEngine({root: temp(t), llm: dropImgFix, images: paidImages}).generate(WHO, {format: 'landing', count: 1, includeImages: true});
  assert.equal(gh6.ok, true);
  assert.equal(gh6.drafts[0].slop.fixed, false, '유료 이미지 슬롯을 뺀 수정 후보는 거절');
  assert.match(gh6.drafts[0].html, /solio-slot-img/, '원본 유료 이미지 보존');
  assert.equal(gh6.drafts[0].images.generated, 1);

  // GH7: 재심판 점수가 내려가거나 P1이 늘면 자동 수정 후보를 채택하지 않고 원본을 유지한다
  for (const worse of [
    {score: 40, issues: [{severity: 'P1', message: '더 나빠짐'}]},
    {score: 80, issues: [{severity: 'P1', message: '결함1'}, {severity: 'P1', message: '결함2'}]},
  ]) {
    const regFix = scriptedLlm((kind, prompt, n) => {
      if (kind === 'judge') return n === 1 ? {score: 70, issues: [{severity: 'P1', message: '원본 결함'}]} : worse;
      if (kind === 'fix') return design(GOOD('나쁜 수정본'), {title: '나쁜 수정본'});
      return design(GOOD('원본 유지'), {title: '원본 제목'});
    });
    const gh7 = await E.createDesignEngine({root: temp(t), llm: regFix}).generate(WHO, {format: 'landing', count: 1});
    assert.equal(gh7.ok, true);
    assert.equal(gh7.drafts[0].slop.fixed, false, '재심판 퇴보 후보는 거절: ' + JSON.stringify(worse));
    assert.equal(gh7.drafts[0].title, '원본 제목');
    assert.match(gh7.drafts[0].html, /원본 유지/);
    assert.equal(gh7.drafts[0].slop.score, 85, '원본 점수((100+70)/2=85) 유지');
  }
});

test('GH1 · GH8 · GH4: BYOK 불확실 오류 재시도 차단 · byok 선택 시 타사 무료 CLI 교차 심판 · 이미지 타임아웃-완료 경합 과금 보존', async () => {
  const noCli = {findCli: () => null};
  // GH1: BYOK 모드에서는 불확실 오류(ECONNRESET · provider_failure · provider_outcome_unknown 등 unbilled !== true)는 두 번째 공급자로 재시도하지 않는다
  for (const reply of [
    {ok: false, code: 'ECONNRESET'},
    {ok: false, code: 'provider_failure'},
    {ok: false, code: 'provider_outcome_unknown'},
    {ok: false, code: 'BYOK_FAILED'},
  ]) {
    const asked = [];
    const byokApp = {designProviders: () => ['claude', 'openai'], runDesignTask: async i => { asked.push(i.provider); return reply; }};
    const res = await Llm.createDesignLlm({byokApp, deps: noCli}).runJson({prompt: 'x', schema: {type: 'object'}, preferred: 'byok'});
    assert.equal(res.ok, false);
    assert.deepEqual(asked, ['claude'], '불확실 BYOK 실패 2중 시도 금지: ' + reply.code);
  }
  // throw된 ECONNRESET도 중단
  {
    const asked = [];
    const byokApp = {designProviders: () => ['claude', 'openai'], runDesignTask: async i => { asked.push(i.provider); throw Object.assign(new Error('reset'), {code: 'ECONNRESET'}); }};
    const res = await Llm.createDesignLlm({byokApp, deps: noCli}).runJson({prompt: 'x', schema: {type: 'object'}, preferred: 'byok'});
    assert.deepEqual([res.ok, res.code, asked], [false, 'ECONNRESET', ['claude']]);
  }
  // unbilled: true 또는 전송 전 로컬 거절 코드(daily_budget · circuit_open 등)는 다음 BYOK 공급자로 재시도 허용
  for (const retryable of [
    {ok: false, code: 'provider_failure', unbilled: true},
    {ok: false, code: 'daily_budget'},
    {ok: false, code: 'circuit_open'},
    {ok: false, code: 'invalid_key'},
  ]) {
    const asked = [];
    let n = 0;
    const byokApp = {designProviders: () => ['claude', 'openai'], runDesignTask: async i => { asked.push(i.provider); return n++ === 0 ? retryable : {ok: true, value: '{"ok":1}', chargedMicros: 5}; }};
    const res = await Llm.createDesignLlm({byokApp, deps: noCli}).runJson({prompt: 'x', schema: {type: 'object'}, preferred: 'byok'});
    assert.deepEqual([res.ok, asked], [true, ['claude', 'openai']], '무과금 확정 실패만 재시도: ' + JSON.stringify(retryable));
  }

  // GH8: preferred='byok' 또는 'byok:openai'여도 다른 회사 무료 구독 CLI(claude)가 있으면 교차 심판으로 우선 선택한다
  const rtBoth = Llm.detectRuntime({
    byokApp: {designProviders: () => ['openai']},
    deps: {findCli: bin => (bin === 'claude' ? '/bin/claude' : null)},
  });
  assert.deepEqual(
    Llm.pickJudge(rtBoth, {mode: 'byok', provider: 'openai'}, 'byok'),
    {mode: 'cli', provider: 'claude', vendor: 'anthropic', crossVendor: true}
  );
  assert.deepEqual(
    Llm.pickJudge(rtBoth, {mode: 'byok', provider: 'openai'}, 'byok:openai'),
    {mode: 'cli', provider: 'claude', vendor: 'anthropic', crossVendor: true}
  );
  // Carbon-G1: auto에서 로컬 구독 CLI(claude)가 있으면 타사 BYOK(openai)를 심판으로 몰래 호출하지 않는다
  assert.deepEqual(
    Llm.pickJudge(rtBoth, {mode: 'cli', provider: 'claude'}, 'auto'),
    {mode: 'cli', provider: 'claude', vendor: 'anthropic', crossVendor: false}
  );
  const descByok = Llm.createDesignLlm({
    byokApp: {designProviders: () => ['openai']},
    deps: {findCli: bin => (bin === 'claude' ? '/bin/claude' : null)},
  }).describe({preferred: 'byok'});
  assert.deepEqual(descByok.judge, {mode: 'cli', provider: 'claude', crossVendor: true});
  assert.match(descByok.notice, /교차 점검에는 연결된 구독 도구를 씁니다/);
  // 같은 회사 CLI(codex)뿐이면 작성 BYOK(openai) 유지(crossVendor:false)
  const rtSame = Llm.detectRuntime({
    byokApp: {designProviders: () => ['openai']},
    deps: {findCli: bin => (bin === 'codex' ? '/bin/codex' : null)},
  });
  assert.deepEqual(
    Llm.pickJudge(rtSame, {mode: 'byok', provider: 'openai'}, 'byok:openai'),
    {mode: 'byok', provider: 'openai', vendor: 'openai', crossVendor: false}
  );

  // GH4: 슬롯 타이머가 TIMEOUT으로 거부하는 순간 abort에 반응해 task가 과금 메타와 함께 즉시 완료/거부돼도 taskOutcome 과금이 유실되지 않는다
  const passthrough = async b => ({buffer: b, mime: Img.sniffMime(b)});
  for (const mode of ['resolve', 'reject']) {
    const raceApp = {
      designProviders: () => ['openai'],
      runDesignTask: ({signal}) => new Promise((resolve, reject) => {
        signal.addEventListener('abort', () => {
          if (mode === 'resolve') resolve({ok: true, binary: PNG, chargedMicros: 950, settlementPending: true});
          else reject(Object.assign(new Error('aborted_after_bill'), {code: 'provider_failure', chargedMicros: 950, settlementPending: true}));
        }, {once: true});
      }),
    };
    const r = await Img.createDesignImages({getByokApp: () => raceApp, deps: {compress: passthrough}})
      .generate({slots: [{id: 'hero', prompt: '빵'}], includeImages: true, slotMs: 15, lateGraceMs: 5});
    assert.deepEqual([r.images.reason, r.images.chargedMicros, r.images.settlementPending], ['timeout', 950, true], 'GH4 경합 과금 보존(' + mode + ')');
  }
});

test('Fable r4 설계검토 P1: 첫 시안 저장 중 list.json 쓰기 실패나 로그아웃이 일어나도 스튜디오가 CORRUPT로 잠기지 않고 다음 저장이 성공한다', async t => {
  const C = require('../src/solio-design-common.cjs');
  // 1) 첫 저장의 2단계 list.json 커밋에서 쓰기 실패(ENOSPC) 주입 → 다음 열기 · 저장 성공
  const root1 = temp(t);
  let listWrites = 0;
  let failSecondListWrite = true;
  const eng1 = E.createDesignEngine({
    root: root1, llm: fakeLlm(),
    writeJson: async (file, val, boundary) => {
      if (path.basename(file) === 'list.json') {
        listWrites++;
        if (failSecondListWrite && listWrites === 2) throw Object.assign(new Error('ENOSPC'), {code: 'ENOSPC'});
      }
      return C.writeJson(file, val, boundary);
    },
  });
  await assert.rejects(
    eng1.store.transaction(WHO, async tx => {
      await tx.writeRevision({id: 'rev-first001', at: 1, html: '<p>a</p>', pruned: false});
      await tx.writeRun({id: 'run-first001', at: 1, drafts: [{id: 'A', head: 'rev-first001'}], revisions: ['rev-first001']});
      tx.list.runs.unshift({id: 'run-first001', at: 1, drafts: [{id: 'A', head: 'rev-first001'}], revisions: ['rev-first001']});
      return {ok: true};
    }, () => true),
    e => e.code === 'ENOSPC'
  );
  failSecondListWrite = false;
  assert.deepEqual((await eng1.store.readList(WHO)).runs, [], '실패 뒤 빈 목록으로 정상 열림');
  const ok1 = await eng1.store.transaction(WHO, async tx => {
    await tx.writeRevision({id: 'rev-first002', at: 2, html: '<p>b</p>', pruned: false});
    await tx.writeRun({id: 'run-first002', at: 2, drafts: [{id: 'A', head: 'rev-first002'}], revisions: ['rev-first002']});
    tx.list.runs.unshift({id: 'run-first002', at: 2, drafts: [{id: 'A', head: 'rev-first002'}], revisions: ['rev-first002']});
    return {ok: true};
  }, () => true);
  assert.equal(ok1.ok, true);
  assert.equal((await eng1.store.readList(WHO)).runs.length, 1);

  // 2) 첫 저장 도중 1단계 파일 작성 뒤 2단계 list.json 커밋 직전 로그아웃(AUTH_CHANGED) → 다음 열기 · 저장 성공 + 고아 정리
  const root2 = temp(t);
  const eng2 = E.createDesignEngine({root: root2, llm: fakeLlm()});
  const orphanOutRun = path.join(studioDir(root2), 'runs', 'run-out001.json');
  await assert.rejects(
    eng2.store.transaction(WHO, async tx => {
      await tx.writeRevision({id: 'rev-out001', at: 1, html: '<p>a</p>', pruned: false});
      await tx.writeRun({id: 'run-out001', at: 1, drafts: [{id: 'A', head: 'rev-out001'}], revisions: ['rev-out001']});
      tx.list.runs.unshift({id: 'run-out001', at: 1, drafts: [{id: 'A', head: 'rev-out001'}], revisions: ['rev-out001']});
      return {ok: true};
    }, () => !fs.existsSync(orphanOutRun)),
    e => e.code === 'AUTH_CHANGED'
  );
  assert.equal(fs.existsSync(path.join(studioDir(root2), 'revisions', 'rev-out001.json')), true, '1단계 고아 판 파일 작성 확인');
  assert.deepEqual((await eng2.store.readList(WHO)).runs, [], '로그아웃 뒤에도 CORRUPT 없이 정상 열림');
  const ok2 = await eng2.store.transaction(WHO, async tx => {
    await tx.writeRevision({id: 'rev-out002', at: 2, html: '<p>b</p>', pruned: false});
    await tx.writeRun({id: 'run-out002', at: 2, drafts: [{id: 'A', head: 'rev-out002'}], revisions: ['rev-out002']});
    tx.list.runs.unshift({id: 'run-out002', at: 2, drafts: [{id: 'A', head: 'rev-out002'}], revisions: ['rev-out002']});
    return {ok: true};
  }, () => true);
  assert.equal(ok2.ok, true);
  assert.equal((await eng2.store.readList(WHO)).runs.length, 1);
  assert.equal(fs.existsSync(path.join(studioDir(root2), 'revisions', 'rev-out001.json')), false, '다음 저장에서 고아 파일 청소');
});

// ───────────── GPT 6.2 Astra r4 회귀(GF1 ~ GF15, GG1 ~ GG3, GG5, GG6) ─────────────

test('r4 GF1~GF4 · GG1 · GG2: 손상 목록 차단 · rename 직전 세션 검증 · 다중 중단 판 복원 · preferences 보존 · 중복 revert 충돌 · 성공 과금 전파', async t => {
  const C = require('../src/solio-design-common.cjs');
  // GF1: 항목 ID나 판 참조가 손상되면 조용히 걸러내지 않고 CORRUPT로 중단해 복구 가능한 run · rev 파일을 지우지 않는다
  const root1 = temp(t);
  const e1 = E.createDesignEngine({root: root1, llm: fakeLlm()});
  const g1 = await e1.generate(WHO, {format: 'landing', count: 1, slopCheck: false});
  const listFile1 = path.join(studioDir(root1), 'list.json');
  const runFile1 = path.join(studioDir(root1), 'runs', g1.runId + '.json');
  const revFile1 = path.join(studioDir(root1), 'revisions', g1.drafts[0].revisionId + '.json');
  const origList1 = readJson(listFile1);
  for (const mutated of [
    {...origList1, runs: [{...origList1.runs[0], id: ''}]},
    {...origList1, runs: [{...origList1.runs[0], revisions: ['bad']}]},
    {...origList1, runs: [{...origList1.runs[0], drafts: [{draftId: 'A', head: 'bad'}]}]},
  ]) {
    fs.writeFileSync(listFile1, JSON.stringify(mutated));
    await assert.rejects(e1.store.readList(WHO), e => e.code === 'CORRUPT');
    assert.deepEqual(await e1.generate(WHO, {format: 'slides', count: 1, slopCheck: false}), {ok: false, code: 'CORRUPT'});
    assert.equal(fs.existsSync(runFile1), true);
    assert.equal(fs.existsSync(revFile1), true);
  }
  // GF4: preferences를 검증해 readList에 포함하고 no-op 트랜잭션 뒤에도 보존한다
  fs.writeFileSync(listFile1, JSON.stringify({...origList1, preferences: {useBrand: false}}));
  assert.deepEqual((await e1.store.readList(WHO)).preferences, {useBrand: false});
  assert.deepEqual(await e1.store.transaction(WHO, async () => ({ok: true}), () => true), {ok: true});
  assert.deepEqual(readJson(listFile1).preferences, {useBrand: false});

  // GF2: list.json 비동기 쓰기 시작 뒤 완료 전 세션이 바뀌면 renameSync 직전 checkpoint가 AUTH_CHANGED로 커밋을 막는다
  const root2 = temp(t);
  let live2 = true, flipOnList = false;
  const e2 = E.createDesignEngine({
    root: root2, llm: fakeLlm(),
    writeJson: async (file, val, boundary, opts) => {
      if (flipOnList && path.basename(file) === 'list.json') {
        await new Promise(r => setTimeout(r, 15));
        live2 = false;
      }
      return C.writeJson(file, val, boundary, opts);
    },
  });
  const g2 = await e2.generate(WHO, {format: 'landing', slopCheck: false});
  const beforeActive = readJson(path.join(studioDir(root2), 'list.json')).active;
  flipOnList = true;
  const sel = await e2.selectDraft(WHO, {runId: g2.runId, draftId: 'B', isCurrent: () => live2});
  assert.deepEqual(sel, {ok: false, code: 'AUTH_CHANGED'});
  assert.deepEqual(readJson(path.join(studioDir(root2), 'list.json')).active, beforeActive);

  // GF3: list.json 커밋 후 runs/<id>.json 동기화가 두 차례 연속 실패해도 중간 판(1 · 2 · 3판) 전체가 복원된다
  const root3 = temp(t);
  let failRun3 = false;
  const e3 = E.createDesignEngine({
    root: root3, llm: fakeLlm(),
    writeJson: async (file, val, boundary, opts) => {
      if (failRun3 && file.includes(`${path.sep}runs${path.sep}`)) throw Object.assign(new Error('EIO'), {code: 'EIO'});
      return C.writeJson(file, val, boundary, opts);
    },
  });
  const g3 = await e3.generate(WHO, {format: 'landing', slopCheck: false});
  const r1 = g3.drafts[0].revisionId;
  failRun3 = true;
  const r2 = await e3.revise(WHO, {revisionId: r1, instruction: '2판', slopCheck: false});
  const r3 = await e3.revise(WHO, {revisionId: r2.revisionId, instruction: '3판', slopCheck: false});
  assert.equal(r2.ok && r3.ok, true);
  assert.deepEqual(readJson(path.join(studioDir(root3), 'runs', g3.runId + '.json')).drafts[0].revisions, [r1], '디스크 run은 1판만');
  const rec = await e3.store.readRun(WHO, g3.runId);
  assert.deepEqual(rec.drafts[0].revisions, [r1, r2.revisionId, r3.revisionId], '중간 2판 포함 전체 복원');
  assert.equal(rec.drafts[0].head, r3.revisionId);

  // GG1: 같은 R2 되돌리기 중복 요청은 첫 요청만 R1으로 돌리고 두 번째는 VERSION_CONFLICT(취소 방지), 특정 판 선택은 targetRevisionId+expectedHead로 분리
  failRun3 = false;
  const back1 = await e3.revert(WHO, {revisionId: r3.revisionId});
  assert.deepEqual([back1.ok, back1.revisionId], [true, r2.revisionId]);
  const dup = await e3.revert(WHO, {revisionId: r3.revisionId});
  assert.deepEqual(dup, {ok: false, code: 'VERSION_CONFLICT'});
  assert.equal((await e3.store.readRun(WHO, g3.runId)).drafts[0].head, r2.revisionId);
  const jump = await e3.revert(WHO, {targetRevisionId: r1, expectedHead: r2.revisionId});
  assert.deepEqual([jump.ok, jump.revisionId], [true, r1]);
  assert.deepEqual(await e3.revert(WHO, {targetRevisionId: r1, expectedHead: r2.revisionId}), {ok: false, code: 'VERSION_CONFLICT'});

  // GG2: 유료 생성(부분 성공 포함) · 수정 성공 응답과 개별 초안에 과금 · 정산 메타를 1회씩만 합산해 전파한다
  let genCall = 0;
  const paidLlm = {
    async runJson({prompt, schema}) {
      if (schema === E.judgeSchema) return {ok: true, value: {score: 94, issues: []}, mode: 'byok', provider: 'openai', vendor: 'openai', chargedMicros: 10, requestId: 'req-j'};
      if (/고칠 요청/.test(prompt)) return {ok: true, value: design(GOOD('수정')), mode: 'byok', provider: 'openai', vendor: 'openai', chargedMicros: 30, settlementPending: true, requestId: 'req-rev', meterOverrun: true, estimatedAtCeiling: true};
      genCall++;
      if (genCall === 2) return {ok: false, code: 'AI_FORMAT', chargedMicros: 15, requestId: 'req-fail-b'};
      return {ok: true, value: design(GOOD('유료')), mode: 'byok', provider: 'openai', vendor: 'openai', chargedMicros: 25, settlementPending: true, requestId: 'req-a', meterOverrun: true, estimatedAtCeiling: true};
    },
    pickJudge: () => ({mode: 'byok', provider: 'openai', vendor: 'openai', crossVendor: true}),
  };
  const ePaid = E.createDesignEngine({root: temp(t), llm: paidLlm});
  const gPaid = await ePaid.generate(WHO, {format: 'landing', count: 2});
  assert.equal(gPaid.ok, true);
  assert.deepEqual([gPaid.chargedMicros, gPaid.settlementPending, gPaid.meterOverrun, gPaid.estimatedAtCeiling, gPaid.requestId, gPaid.pendingRequestIds], [50, true, true, true, 'req-a', ['req-a']]);
  assert.deepEqual([gPaid.drafts[0].chargedMicros, gPaid.drafts[0].settlementPending, gPaid.drafts[0].meterOverrun, gPaid.drafts[0].estimatedAtCeiling, gPaid.drafts[0].requestId, gPaid.drafts[0].pendingRequestIds], [35, true, true, true, 'req-a', ['req-a']]);
  assert.equal(gPaid.failed[0].chargedMicros, 15);
  const rPaid = await ePaid.revise(WHO, {revisionId: gPaid.drafts[0].revisionId, instruction: '다듬기'});
  assert.deepEqual([rPaid.ok, rPaid.chargedMicros, rPaid.settlementPending, rPaid.meterOverrun, rPaid.estimatedAtCeiling, rPaid.requestId, rPaid.pendingRequestIds], [true, 40, true, true, true, 'req-rev', ['req-rev']]);
});

test('r4 GF5~GF10: 새 P1 자동수정 거부 · 이미지 예외 SVG 대체+과금 보존 · 요소 대비 · 중첩 print 미디어 · 상대 리소스 차단', async t => {
  const mq = '@media (max-width:640px){p{margin:0}}';
  // GF5: P2+P2(84점) 시안을 흰 글자/흰 바탕 P1(85점)으로 고친 후보는 총점이 올라도 거부한다
  const p2Html = `<!doctype html><html lang="ko"><head><style>body{color:#111;background:#fff}.a{background:linear-gradient(90deg,#7c3aed,#a855f7)}.g{grid-template-columns:repeat(3,1fr)}${mq}</style></head><body><section class="g">1</section><section class="g">2</section><section class="g">3</section><p>달빛 베이커리 안내</p></body></html>`;
  const newP1Html = `<!doctype html><html lang="ko"><head><style>body{color:#fff;background:#fff}${mq}</style></head><body><p>달빛 베이커리 안내</p></body></html>`;
  let gf5FixCalls = 0;
  const gf5Llm = {
    async runJson({prompt}) {
      if (/결함을 고친 새 판/.test(prompt)) { gf5FixCalls++; return {ok: true, value: design(newP1Html, {imageSlots: []}), mode: 'cli', provider: 'claude'}; }
      return {ok: true, value: design(p2Html, {imageSlots: []}), mode: 'cli', provider: 'claude'};
    },
    pickJudge: () => null,
  };
  const gf5 = await E.createDesignEngine({root: temp(t), llm: gf5Llm}).generate(WHO, {format: 'landing', count: 1});
  assert.equal(gf5.ok, true);
  assert.equal(gf5FixCalls, 1, '84점이라 자동 수정이 실행됨');
  assert.equal(gf5.drafts[0].slop.fixed, false, '새 P1(LOW_CONTRAST)을 넣은 수정 후보는 거부');
  assert.equal(gf5.drafts[0].slop.score, 84);
  assert.equal(gf5.drafts[0].slop.issues.some(i => i.code === 'LOW_CONTRAST'), false);

  // GF7: 이미지 생성기가 AUTH_CHANGED 외 예외를 던져도 SVG 시안과 완료된 텍스트 과금(5000)을 보존한다
  const textPaidLlm = {
    async runJson() { return {ok: true, value: design(GOOD('랜딩')), mode: 'byok', provider: 'openai', vendor: 'openai', chargedMicros: 5000, requestId: 'req-gf7'}; },
    pickJudge: () => null,
  };
  const boomImg = {async generate() { throw Object.assign(new Error('boom'), {code: 'ECONNRESET', chargedMicros: 200}); }};
  const gf7 = await E.createDesignEngine({root: temp(t), llm: textPaidLlm, images: boomImg}).generate(WHO, {format: 'landing', count: 1, includeImages: true, slopCheck: false});
  assert.equal(gf7.ok, true);
  assert.match(gf7.drafts[0].html, /solio-slot-svg/);
  assert.equal(gf7.drafts[0].images.reason, 'error');
  assert.equal(gf7.chargedMicros, 5200);
  assert.equal(gf7.drafts[0].chargedMicros, 5200);

  // GF8 · GF9 · GF10: 요소/클래스/단추 대비, @media print 중첩, 상대 경로 리소스
  const codes = html => E.auditDesignSlop(html).issues.map(i => i.code);
  assert.ok(codes(`<html><head><style>body{color:#000;background:#fff}main.hero{color:#fff;background:#fff}${mq}</style></head><body><main class="hero"><p>모든 본문</p></main></body></html>`).includes('LOW_CONTRAST'), 'GF8 main.hero 대비');
  assert.ok(codes(`<html><head><style>body{color:#000;background:#fff}.cta{color:#eee;background:#fff}${mq}</style></head><body><button class="cta">시작</button></body></html>`).includes('LOW_CONTRAST'), 'GF8 CTA 대비');
  assert.ok(!codes(`<html><head><style>body{color:#000;background:#fff}main.hero{color:#111;background:#fafafa}.cta{color:#fff;background:#7A3B1D}${mq}</style></head><body><main class="hero"><p>본문</p><a class="cta" href="#go">시작</a></main></body></html>`).includes('LOW_CONTRAST'));
  assert.ok(codes('<html><head><style>body{color:#111;background:#fff}@media print{@media (max-width:640px){p{margin:0}}}</style></head><body><p>본문</p></body></html>').includes('NO_MEDIA_QUERY'), 'GF9 @media print 중첩');
  assert.ok(codes('<html><head><style>body{color:#111;background:#fff}@media not screen{@media (max-width:640px){p{margin:0}}}</style></head><body><p>본문</p></body></html>').includes('NO_MEDIA_QUERY'), 'GF9 not screen 중첩');
  assert.ok(!codes('<html><head><style>body{color:#111;background:#fff}@media screen{@media (max-width:640px){p{margin:0}}}</style></head><body><p>본문</p></body></html>').includes('NO_MEDIA_QUERY'));
  for (const ext of [
    '<img src="/assets/banner.webp">', '<img src="./img.png">', '<img srcset="/a.webp 1x">',
    '<link rel="stylesheet" href="/app.css">', '<style>.bg{background:url(/bg.png)}</style>',
  ]) {
    assert.ok(codes(`<html><head><style>body{color:#111;background:#fff}${mq}</style></head><body>${ext}<p>본문</p></body></html>`).includes('EXTERNAL_RESOURCE'), 'GF10: ' + ext);
  }
  assert.ok(!codes(`<html><head><style>body{color:#111;background:#fff}${mq}</style></head><body><img src="data:image/png;base64,AAAA"><svg><defs><linearGradient id="g"></linearGradient></defs><rect fill="url(#g)"/><use href="#g"/></svg><p>본문</p></body></html>`).includes('EXTERNAL_RESOURCE'));
});

test('r4 GF11~GF15 · GG3 · GG5 · GG6: Tailwind 순서/다중클래스 · React 형제 style/html dir·lang/SVG ID 격리 · 이미지 AUTH_STOP/WebP · 유니코드 maxLength', async () => {
  // GF11 · GF12 · GF13 · GF14 · GF15
  const mkSvgHtml = color => `<!doctype html><html lang="ar" dir="rtl"><head><style>
    @media (max-width: 640px) { .hero { display: none; } }
    .hero { display: flex; }
    .base { width: calc(100% - 1rem); }
    .wide { width: 100%; }
    body > section:first-child { color: #111; }
  </style></head><body>
    <section class="hero"><div class="base wide">본문</div>
      <svg viewBox="0 0 10 10"><defs><linearGradient id="paint"><stop offset="0" stop-color="${color}"/></linearGradient></defs><rect fill="url(#paint)" width="10" height="10"/></svg>
    </section>
  </body></html>`;
  const tsxRed = E.convertHtmlToReactTsx(mkSvgHtml('#ff0000'), 'RedCard');
  const tsxBlue = E.convertHtmlToReactTsx(mkSvgHtml('#0000ff'), 'BlueCard');
  const cssRed = JSON.parse(/const css = (".*");/.exec(tsxRed)[1]);
  const scopeRed = /className=\{"(red-card-root-[0-9a-f]{8})\b/.exec(tsxRed)?.[1];
  const hashRed = scopeRed.slice(-8);
  const hashBlue = /className=\{"blue-card-root-([0-9a-f]{8})\b/.exec(tsxBlue)?.[1];
  assert.ok(cssRed.indexOf(`.${scopeRed} .hero{display:flex}`) > cssRed.indexOf('@media (max-width: 640px)'), 'GF11: .hero가 @media 뒤에 원순서 유지');
  assert.doesNotMatch(tsxRed, /className=\{"hero flex"\}/, 'GF11: display:flex 미추출');
  assert.ok(cssRed.indexOf(`.${scopeRed} .wide{width:100%}`) > cssRed.indexOf(`.${scopeRed} .base{width:calc(100% - 1rem)}`), 'GF12: .wide가 .base 뒤에 원순서 유지');
  assert.doesNotMatch(tsxRed, /w-full/, 'GF12: w-full 미추출');
  assert.match(tsxRed, /<>\s*<style>\{css\}<\/style>\s*<div\b/, 'GF13: <style>을 래퍼 형제로 배치');
  assert.ok(cssRed.includes(`.${scopeRed} > section:first-child{`), 'GF13: :first-child 선택자 보존');
  assert.ok(tsxRed.includes('dir={"rtl"}') && tsxRed.includes('lang={"ar"}'), 'GF14: html dir · lang 상속');
  assert.ok(hashRed !== hashBlue);
  assert.ok(tsxRed.includes(`id={\`paint-${hashRed}-\${uid}\`}`) && tsxRed.includes(`fill={\`url(#paint-${hashRed}-\${uid})\`}`), 'GF15: Red SVG ID 격리');
  assert.ok(tsxBlue.includes(`id={\`paint-${hashBlue}-\${uid}\`}`) && tsxBlue.includes(`fill={\`url(#paint-${hashBlue}-\${uid})\`}`), 'GF15: Blue SVG ID 격리');
  assert.doesNotMatch(tsxRed, /id=\{"paint"\}|url\(#paint\)/);
  let esbuild = null;
  try { esbuild = require('esbuild'); } catch { esbuild = null; }
  if (esbuild) assert.doesNotThrow(() => esbuild.transformSync(tsxRed, {loader: 'tsx'}), 'GF11~GF15 TSX 컴파일');

  // GG3: runDesignTask가 AUTH_CHANGED · account_changed · authentication_required 실패 응답을 반환하면 즉시 중단 + 과금 보존
  for (const reply of [
    {ok: false, reason: 'account_changed', chargedMicros: 50, settlementPending: true},
    {ok: false, code: 'AUTH_CHANGED', chargedMicros: 40},
    {ok: false, code: 'authentication_required'},
  ]) {
    let calls = 0;
    const app = {designProviders: () => ['openai'], runDesignTask: async () => { calls++; return reply; }};
    await assert.rejects(
      Img.createDesignImages({getByokApp: () => app}).generate({slots: [{id: 'a', prompt: '빵'}, {id: 'b', prompt: '가게'}], includeImages: true}),
      e => e.code === 'AUTH_CHANGED' && e.chargedMicros === (reply.chargedMicros || 0) && !!e.settlementPending === !!reply.settlementPending
    );
    assert.equal(calls, 1, 'GG3: 두 번째 슬롯 호출 금지');
  }

  // GG5: sharp 없는 설치판에서 960px 초과 정상 WebP는 nativeImage 축소 시도, 유료 호출 전 outputFormat:'jpeg' 요청
  const vp8l = (w, h) => {
    const b = Buffer.alloc(5); b[0] = 0x2f; b.writeUInt32LE(((w - 1) & 0x3fff) | (((h - 1) & 0x3fff) << 14), 1);
    const ch = Buffer.alloc(8); ch.write('VP8L', 0, 'ascii'); ch.writeUInt32LE(5, 4);
    const body = Buffer.concat([Buffer.from('WEBP'), ch, b, Buffer.alloc(1)]);
    const hdr = Buffer.alloc(8); hdr.write('RIFF', 0, 'ascii'); hdr.writeUInt32LE(body.length, 4);
    return Buffer.concat([hdr, body]);
  };
  const fakeJpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]);
  let webpResized = 0;
  const fakeNative = {createFromBuffer: () => ({isEmpty: () => false, getSize: () => ({width: 1536, height: 1024}), resize(o) { webpResized = o.width; return this; }, toJPEG: () => fakeJpeg})};
  assert.deepEqual(await Img.compressImage(vp8l(1536, 1024), {sharp: null, nativeImage: fakeNative}), {buffer: fakeJpeg, mime: 'image/jpeg'});
  assert.equal(webpResized, 960);
  const reqs = [];
  const noSharpApp = {designProviders: () => ['openai'], runDesignTask: async i => { reqs.push(i); return {ok: true, binary: PNG}; }};
  await Img.createDesignImages({getByokApp: () => noSharpApp, deps: {loadSharp: () => null}}).generate({slots: [{id: 'a', prompt: '빵'}], includeImages: true});
  assert.equal(reqs[0].outputFormat, 'jpeg', 'GG5: sharp 없으면 축소 가능한 jpeg 형식 요청');

  // GG6: JSON Schema minLength · maxLength는 유니코드 코드 포인트 수로 검사한다
  assert.equal(Llm.matchesSchema({icon: '💡'}, {type: 'object', properties: {icon: {type: 'string', maxLength: 1, minLength: 1}}}), true);
  assert.equal(Llm.matchesSchema({icon: '💡'}, {type: 'object', properties: {icon: {type: 'string', minLength: 2}}}), false);
  assert.equal(Llm.matchesSchema({icon: '💡💡'}, {type: 'object', properties: {icon: {type: 'string', maxLength: 1}}}), false);
  const emojiRes = await Llm.createDesignLlm({
    byokApp: {designProviders: () => ['openai'], runDesignTask: async () => ({ok: true, value: '{"icon":"💡"}', chargedMicros: 25})},
    deps: {findCli: () => null},
  }).runJson({prompt: 'x', schema: {type: 'object', required: ['icon'], properties: {icon: {type: 'string', maxLength: 1}}}, preferred: 'byok'});
  assert.deepEqual([emojiRes.ok, emojiRes.value?.icon, emojiRes.chargedMicros], [true, '💡', 25]);
});

test('r4 Carbon-F1~F4: quality AUTH_CHANGED 즉시 중단 · font/gap/flex-flow 줄임 충돌 · 다크 그라데이션/비단색 대비 · JSX 불리언/카멜/엔티티', async t => {
  // Carbon-F1: judgeTurn · re-judge에서 AUTH_CHANGED가 오면 fixTurn 호출이나 정상 반환 없이 과금을 보존해 즉시 중단한다
  for (const stage of ['judge', 'rejudge']) {
    let judgeN = 0, fixCalls = 0;
    const llm = {
      async runJson({prompt, schema}) {
        if (schema === E.judgeSchema) {
          judgeN++;
          if (stage === 'judge' || judgeN === 2) return {ok: false, code: 'AUTH_CHANGED', chargedMicros: 12};
          return {ok: true, value: {score: 60, issues: [{severity: 'P1', message: '결함'}]}, mode: 'byok', provider: 'openai', vendor: 'openai', chargedMicros: 10};
        }
        if (/결함을 고친 새 판/.test(prompt)) {
          fixCalls++;
          return {ok: true, value: design(GOOD('수정')), mode: 'byok', provider: 'claude', vendor: 'anthropic', chargedMicros: 20};
        }
        const badNoMq = '<html><head><style>body{color:#111;background:#fff}</style></head><body><p>본문</p></body></html>';
        return {ok: true, value: design(stage === 'judge' ? badNoMq : GOOD('원본'), {imageSlots: []}), mode: 'byok', provider: 'claude', vendor: 'anthropic', chargedMicros: 100};
      },
      pickJudge: () => ({mode: 'byok', provider: 'openai', vendor: 'openai', crossVendor: true}),
    };
    const res = await E.createDesignEngine({root: temp(t), llm}).generate(WHO, {format: 'landing', count: 1});
    assert.deepEqual([res.ok, res.code], [false, 'AUTH_CHANGED'], stage);
    assert.equal(fixCalls, stage === 'judge' ? 0 : 1, 'judge AUTH_CHANGED 뒤 fixTurn 금지');
    assert.equal(res.chargedMicros, stage === 'judge' ? 112 : 142, '누적 과금 보존: ' + stage);
  }

  // Carbon-F2: font · flex-flow 줄임 속성은 개별 속성 추출을 막고, 다중 클래스의 나중 margin/gap 줄임 속성은 앞선 개별 속성을 제거한다
  const f2Html = `<!doctype html><html><head><style>
    .f1 { font: 700 18px/1.4 sans-serif; }
    .f2 { font-size: 14px; font-weight: 400; line-height: 1.5; }
    .fl1 { flex-flow: column wrap; }
    .fl2 { flex-direction: row; flex-wrap: nowrap; }
    .a { margin-top: 8px; row-gap: 4px; }
    .b { margin: 16px; gap: 24px; }
  </style></head><body>
    <p class="f1 f2">글</p><div class="fl1 fl2">플렉스</div><div class="b a">간격</div>
  </body></html>`;
  const f2Tsx = E.convertHtmlToReactTsx(f2Html, 'ShorthandDemo');
  assert.doesNotMatch(f2Tsx, /text-\[14px\]|font-normal|leading-\[1\.5\]|flex-row|flex-nowrap/, 'font/flex-flow 충돌 속성 미추출');
  assert.match(f2Tsx, /className=\{"b a m-\[16px\] gap-\[24px\]"\}/, '나중 margin/gap 줄임 속성이 앞선 mt/gap-y 정리: ' + f2Tsx);
  assert.doesNotMatch(f2Tsx, /mt-\[8px\]|gap-y-\[4px\]/);

  // Carbon-F3: 다크 그라데이션 · background-image · url · 미해석 var 배경은 #FFFFFF로 오판하지 않고, 실제 저대비는 계속 잡는다
  const mq = '@media (max-width:640px){p{margin:0}}';
  const codes = css => E.auditDesignSlop(`<html><head><style>${css}${mq}</style></head><body><p>다크 본문</p></body></html>`).issues.map(i => i.code);
  assert.deepEqual(E.rootColors('body{background:linear-gradient(180deg,#0b0d12,#161b26);color:#f8fafc}'), {fg: '#F8FAFC', bg: '#0B0D12'});
  for (const okCss of [
    'body{background:linear-gradient(180deg,#0b0d12,#161b26);color:#f8fafc}',
    'body{background:radial-gradient(circle,rgba(255,255,255,0.1),transparent),#0b0d12;color:#f8fafc}',
    'body{background-image:linear-gradient(180deg,#0b0d12,#161b26);color:#f8fafc}',
    'body{background:url(data:image/png;base64,AAAA);color:#f8fafc}',
    'body{background-color:var(--unresolved-bg);color:#f8fafc}',
  ]) assert.equal(codes(okCss).includes('LOW_CONTRAST'), false, '오탐 금지: ' + okCss);
  assert.equal(codes('body{background:linear-gradient(180deg,#0b0d12,#161b26);color:#111111}').includes('LOW_CONTRAST'), true, '어두운 그라데이션 위 어두운 글자');
  assert.equal(codes('body{color:#EEEEEE}').includes('LOW_CONTRAST'), true, 'GG12 단색 미지정 캔버스 유지');

  // Carbon-F4: 전체 불리언 속성, React/SVG camelCase 매핑, 속성 엔티티 복원
  const f4Jsx = E.toJsx('<form novalidate=""><input required="required" autofocus="autofocus" multiple autocomplete="email" inputmode="email" title="다음&nbsp;&#8594;" /><video playsinline muted loop controls></video><svg><filter id="b"><fegaussianblur stddeviation="2"></fegaussianblur><femerge><femergenode></femergenode></femerge></filter><textpath xlink:href="#p">t</textpath><foreignobject></foreignobject></svg></form>');
  for (const piece of ['noValidate', 'required', 'autoFocus', 'multiple', 'autoComplete={"email"}', 'inputMode={"email"}', 'title={"다음 →"}', 'playsInline', 'muted', 'loop', 'controls', '<feGaussianBlur stdDeviation={"2"}>', '<feMerge><feMergeNode></feMergeNode></feMerge>', '<textPath xlinkHref={"#p"}>', '<foreignObject></foreignObject>']) {
    assert.ok(f4Jsx.includes(piece), `${piece} expected in: ${f4Jsx}`);
  }
  assert.doesNotMatch(f4Jsx, /required=\{"required"\}|autoFocus=\{"autofocus"\}|noValidate=\{""\}|&nbsp;|&#8594;/);
});

test('r5 GA12~GA15 · GA21~GA23 · GA40~GA45 · GA47: count=2 AUTH_CHANGED 즉시 중단 · 배경 분리/최악 대비 · TSX 폼/SVG useId · 디스크 run 대조 · 레거시 2초안 복원 · 구조 의사 클래스 · SVG url() · 과거 판 revert · BYOK outputFormat', async t => {
  // GA21(Q9): count=2에서 1번 시안 심판이 AUTH_CHANGED를 반환하면 2번 시안을 시작하지 않고 즉시 중단한다
  let designN = 0, judgeN = 0;
  const authLlm = {
    async runJson({schema}) {
      if (schema === E.judgeSchema) { judgeN++; return {ok: false, code: 'AUTH_CHANGED', chargedMicros: 15}; }
      designN++;
      return {ok: true, value: design(GOOD('초안')), mode: 'byok', provider: 'claude', vendor: 'anthropic', chargedMicros: 100};
    },
    pickJudge: () => ({mode: 'byok', provider: 'openai', vendor: 'openai', crossVendor: true}),
  };
  const authRes = await E.createDesignEngine({root: temp(t), llm: authLlm}).generate(WHO, {format: 'landing', count: 2});
  assert.deepEqual([authRes.ok, authRes.code, authRes.chargedMicros, designN, judgeN], [false, 'AUTH_CHANGED', 115, 1, 1]);

  // GA14 · GA15 · GA22(Q11) · GA42(Q67) · GA43(Q69): background-color/image 분리 · 불투명 그라데이션 최악 대비 · 구조 의사 클래스 · SVG 외부 url()
  const mq = '@media (max-width:640px){p{margin:0}}';
  const codes = (css, body = '<p>본문</p>') => E.auditDesignSlop(`<html><head><style>${css}${mq}</style></head><body>${body}</body></html>`).issues.map(i => i.code);
  assert.equal(codes('body{background:linear-gradient(#111,#111);background-color:#fff;color:#fff}').includes('LOW_CONTRAST'), false, 'GA15: background-color는 기존 gradient를 지우지 않는다');
  assert.equal(codes('body{background-image:linear-gradient(#000,#000);background:#fff;color:#fff}').includes('LOW_CONTRAST'), true, 'GA15: background 줄임은 background-image를 지운다');
  assert.equal(codes('body{background:linear-gradient(#fff,#fff),#000;color:#fff}').includes('LOW_CONTRAST'), true, 'GA14: 불투명 흰 그라데이션 아래 숨은 #000으로 통과 금지');
  assert.equal(codes('body{background:linear-gradient(#fff,#000);color:#fff}').includes('LOW_CONTRAST'), true, 'GA14: 그라데이션 최악 정지점 기준 검사');
  assert.equal(codes('body{color:#000;background:#fff}main>section:first-child{color:#fff;background:#fff}', '<main><section><p>첫 구역</p></section><section><p>둘째</p></section></main>').includes('LOW_CONTRAST'), true, 'GA42: :first-child 대비');
  assert.equal(codes('body{color:#000;background:#fff}main>section:last-child{color:#fff;background:#fff}', '<main><section><p>첫 구역</p></section><section><p>끝 구역</p></section></main>').includes('LOW_CONTRAST'), true, 'GA42: :last-child 대비');
  assert.equal(codes('body{color:#111;background:#fff}', '<svg><rect fill="url(/defs.svg#paint)" width="10" height="10"/></svg><p>본문</p>').includes('EXTERNAL_RESOURCE'), true, 'GA43: SVG fill 외부 url() 차단');
  assert.equal(codes('body{color:#111;background:#fff}', '<svg><path stroke="url(https://cdn.example/s.svg#g)"/></svg><p>본문</p>').includes('EXTERNAL_RESOURCE'), true, 'GA43: SVG stroke 외부 url() 차단');

  // GA23(Q12) · GA13 · GA44(Q74): convertHtmlToReactTsx 폼 속성 보존 + CSS #id 재작성 + useId() 다중 마운트 격리
  const formTsx = E.convertHtmlToReactTsx('<!doctype html><html><body><form novalidate><input type="email" required autocomplete="email" inputmode="email"></form></body></html>', 'SignupForm');
  for (const piece of ['noValidate', 'type={"email"}', 'required', 'autoComplete={"email"}', 'inputMode={"email"}']) assert.ok(formTsx.includes(piece), `GA23 ${piece} in:\n${formTsx}`);
  const svgCssTsx = E.convertHtmlToReactTsx('<!doctype html><html><head><style>#badge{fill:red}.wrap{clip-path:url(#clip1)}</style></head><body><div class="wrap"><svg viewBox="0 0 10 10"><defs><linearGradient id="paint"><stop offset="0" stop-color="#f00"/></linearGradient><clipPath id="clip1"><rect width="10" height="10"/></clipPath></defs><rect id="badge" fill="url(#paint)" width="10" height="10"/></svg></div></body></html>', 'BadgeBox');
  const bHash = /className=\{"badge-box-root-([0-9a-f]{8})\b/.exec(svgCssTsx)?.[1];
  const bCss = JSON.parse(/const css = (".*");/.exec(svgCssTsx)[1]);
  assert.ok(bCss.includes(`#badge-${bHash}{`) && new RegExp(`url\\(["']?#clip1-${bHash}["']?\\)`).test(bCss), 'GA13: CSS #badge · url(#clip1) 재작성: ' + bCss);
  assert.match(svgCssTsx, /^import type React from 'react';\nimport \{ useId \} from 'react';/);
  let esbuild = null;
  try { esbuild = require('esbuild'); } catch { esbuild = null; }
  if (esbuild) {
    assert.doesNotThrow(() => esbuild.transformSync(formTsx, {loader: 'tsx'}), 'GA23 TSX 컴파일');
    const js = esbuild.transformSync(svgCssTsx, {loader: 'tsx', format: 'cjs', jsx: 'transform'}).code;
    let seq = 0;
    const h = (type, props, ...children) => ({type, props, children});
    const fakeReact = {Fragment: 'frag', createElement: h, useId: () => `:r${seq++}:`};
    const mod = {exports: {}};
    new Function('require', 'module', 'exports', 'React', js)(m => (m === 'react' ? fakeReact : require(m)), mod, mod.exports, fakeReact);
    const inst1 = JSON.stringify(mod.exports.default()), inst2 = JSON.stringify(mod.exports.default());
    assert.ok(inst1.includes(`#badge-${bHash}-r0`) && inst1.includes(`"id":"badge-${bHash}-r0"`) && inst1.includes(`url(#paint-${bHash}-r0)`), 'GA44 인스턴스 1');
    assert.ok(inst2.includes(`#badge-${bHash}-r1`) && inst2.includes(`"id":"badge-${bHash}-r1"`) && inst2.includes(`url(#paint-${bHash}-r1)`), 'GA44 인스턴스 2');
    assert.ok(!inst2.includes(`-${bHash}-r0`), 'GA44 두 마운트 ID 완전 분리');
  }

  // GA40(Q60) · GA41(Q62) · GA12 · GA45(Q75): 유효 문자로 바뀐 runId CORRUPT 보호 · 레거시 2초안 중간 판 복원 · 과거 판 선택/중복 충돌
  const root = temp(t);
  const eng = E.createDesignEngine({root, llm: fakeLlm()});
  const gen = await eng.generate(WHO, {format: 'landing', count: 2, slopCheck: false});
  const [a1, b1] = gen.drafts;
  const a2 = await eng.revise(WHO, {revisionId: a1.revisionId, instruction: '2판', slopCheck: false});
  const a3 = await eng.revise(WHO, {revisionId: a2.revisionId, instruction: '3판', slopCheck: false});
  // GA41: 레거시 v1 2초안 list.json(drafts[].revisions 없음) + 오래된 runs/<id>.json([a1]만)에서도 중간 a2까지 복원
  const listFile = path.join(studioDir(root), 'list.json');
  const runFile = path.join(studioDir(root), 'runs', gen.runId + '.json');
  const savedList = readJson(listFile), savedRun = readJson(runFile);
  const legacyList = {...savedList, runs: savedList.runs.map(r => ({...r, drafts: r.drafts.map(({revisions: _, ...rest}) => rest)}))};
  const staleRun = {...savedRun, drafts: savedRun.drafts.map(d => (d.draftId === 'A' ? {...d, head: a1.revisionId, revisions: [a1.revisionId]} : d))};
  fs.writeFileSync(listFile, JSON.stringify(legacyList));
  fs.writeFileSync(runFile, JSON.stringify(staleRun));
  const rec = await eng.store.readRun(WHO, gen.runId);
  assert.deepEqual(rec.drafts.find(d => d.draftId === 'A').revisions, [a1.revisionId, a2.revisionId, a3.revisionId], 'GA41: 레거시 2초안 중간 a2 복원');
  assert.deepEqual(rec.drafts.find(d => d.draftId === 'B').revisions, [b1.revisionId]);
  // r6 GH6 · GA45: expectedHead 없는 {revisionId}는 현재 head 불일치 시 VERSION_CONFLICT, 특정 과거 판은 targetRevisionId+expectedHead로 선택
  assert.deepEqual(await eng.revert(WHO, {revisionId: a2.revisionId}), {ok: false, code: 'VERSION_CONFLICT'}, 'GH6: 구식 revisionId로 최신 R3 덮기 차단');
  const jumpExplicit = await eng.revert(WHO, {targetRevisionId: a1.revisionId, expectedHead: a3.revisionId});
  assert.deepEqual([jumpExplicit.ok, jumpExplicit.revisionId], [true, a1.revisionId], 'targetRevisionId+expectedHead 과거 R1 선택');
  assert.deepEqual(await eng.revert(WHO, {revisionId: a3.revisionId}), {ok: false, code: 'VERSION_CONFLICT'}, 'GA45: 뒤판 R3 중복 되돌리기 차단');
  // GA40: list.json의 run ID 한 글자가 다른 유효 문자로 바뀌면 CORRUPT로 멈추고 디스크 run · rev 파일을 지우지 않는다
  const curList = readJson(listFile);
  const badRunId = gen.runId.slice(0, -1) + (gen.runId.endsWith('a') ? 'b' : 'a');
  fs.writeFileSync(listFile, JSON.stringify({...curList, runs: [{...curList.runs[0], id: badRunId}], active: {...curList.active, runId: badRunId}}));
  await assert.rejects(eng.store.readList(WHO), e => e.code === 'CORRUPT');
  assert.deepEqual(await eng.generate(WHO, {format: 'slides', count: 1, slopCheck: false}), {ok: false, code: 'CORRUPT'});
  assert.equal(fs.existsSync(runFile), true, 'GA40: 기존 묶음 파일 유지');
  assert.equal(fs.existsSync(path.join(studioDir(root), 'revisions', a1.revisionId + '.json')), true, 'GA40: 기존 판 파일 유지');

  // GA47(Q79): 실제 createSolioByokApp · createSolioByokHost · createSolioByokDesignProviders 경로에서 sharp 없으면 outputFormat:'jpeg'가 통과하고 축소 저장된다
  const {createSolioByokApp} = require('../src/solio-byok-app.cjs');
  const byokDir = temp(t);
  fs.writeFileSync(path.join(byokDir, 'Local State'), JSON.stringify({os_crypt: {encrypted_key: Buffer.concat([Buffer.from('DPAPI'), Buffer.from('01000000d08c9ddf0115d1118c7a00c04fc297eb', 'hex'), Buffer.alloc(100, 7)]).toString('base64')}}));
  const mask = input => Buffer.from(input.map(b => b ^ 0x5a));
  const safeStorage = {isEncryptionAvailable: () => true, getSelectedStorageBackend: () => 'gnome_libsecret', encryptString: s => mask(Buffer.from(s)), decryptString: b => mask(b).toString('utf8')};
  const jpeg1536 = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x04, 0x00, 0x06, 0x00, 0x03, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  const jpeg960 = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x02, 0x80, 0x03, 0xc0, 0x03, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  const sentBodies = [];
  const designAdapters = createSolioByokDesignProviders({
    fetch: async (url, init) => {
      sentBodies.push(JSON.parse(init.body));
      return new Response(JSON.stringify({data: [{b64_json: jpeg1536.toString('base64')}], usage: {input_tokens: 10, output_tokens: 500}}), {status: 200, headers: {'content-type': 'application/json'}});
    },
  });
  const baseAdapters = {openai: {async verifyKey() { return true; }, prepare(v) { return {request: {v}, rates: {inputMicrosPerMillion: 1, outputMicrosPerMillion: 1}, maxTokens: {inputTokens: 10, outputTokens: 10}}; }, async execute() { return {value: 'ok'}; }}};
  const byokApp = createSolioByokApp({
    directory: byokDir, sessionDataPath: byokDir, safeStorage, adapters: baseAdapters, designAdapters,
    accountStatus: () => ({signedIn: true, account: {synk_user_id: 'member-q79'}, sessionGeneration: 1}),
    subscriptions: {isLoggedOut: () => true}, readObservation: () => null, runSubscription: async () => ({ok: false}),
  });
  try {
    const st0 = await byokApp.call('state', {provider: 'openai', accountId: 'acc-q79'});
    assert.equal((await byokApp.call('register', {provider: 'openai', accountId: 'acc-q79', key: 'sk-' + 'q79-fixture-key-'.repeat(2), stamp: st0.stamp})).ok, true);
    assert.equal((await byokApp.call('policy', {provider: 'openai', accountId: 'acc-q79', enabled: true, dailyMicros: 5_000_000, monthlyMicros: 20_000_000, stamp: st0.stamp})).ok, true);
    const fakeNative = {createFromBuffer: () => ({isEmpty: () => false, getSize: () => ({width: 1536, height: 1024}), resize: () => ({toJPEG: () => jpeg960})})};
    const imgOut = await Img.createDesignImages({getByokApp: () => byokApp, deps: {loadSharp: () => null, loadNativeImage: () => fakeNative}})
      .generate({slots: [{id: 'hero', prompt: '새벽 빵집', alt: '빵', aspect: 'landscape'}], includeImages: true});
    assert.equal(imgOut.images.generated, 1, JSON.stringify(imgOut.images));
    assert.equal(sentBodies[0].output_format, 'jpeg');
    assert.match(imgOut.slots[0].markup, /^<img class="solio-slot-img" src="data:image\/jpeg;base64,/);
  } finally {
    byokApp.close?.();
  }
});

test('R6-Wave5 (H1~H3 · GG1 · GH1~GH11): rename 직전 검증 · 모델 텍스트 비밀차단 · fixTurn 원본보존 · 인라인 CSS 승격 · 참조 정합성 · 모드 고정 · BYOK reason · revert/revise 사전검증 · 레거시 id · 유료이미지 보존 · 정산 ID 분리', async t => {
  const C = require('../src/solio-design-common.cjs');
  const SECRET = 'AKIAABCDEFGHIJKLMNOP';

  // H1 · GH5: 1단계 newFiles 쓰기 중 renameSync 직전 세션이 끊기면 디스크에 .json이 남지 않고 스튜디오가 CORRUPT로 잠기지 않는다
  const rH1 = temp(t);
  let live1 = true;
  const eH1 = E.createDesignEngine({
    root: rH1, llm: fakeLlm(),
    writeJson: async (file, val, boundary, opts) => {
      if (file.includes(`${path.sep}revisions${path.sep}`)) { await new Promise(r => setTimeout(r, 10)); live1 = false; }
      return C.writeJson(file, val, boundary, opts);
    },
  });
  assert.deepEqual(await eH1.generate(WHO, {format: 'landing', count: 1, slopCheck: false, isCurrent: () => live1}), {ok: false, code: 'AUTH_CHANGED'});
  const revDir1 = path.join(studioDir(rH1), 'revisions');
  assert.deepEqual(fs.existsSync(revDir1) ? fs.readdirSync(revDir1).filter(n => n.endsWith('.json')) : [], [], 'H1: 미커밋 판 미잔류');
  live1 = true;
  assert.equal((await eH1.store.readList(WHO)).runs.length, 0);

  // H2 · GH4 · H3: title/sections/judge issues 비밀 차단 + fixTurn 비밀 후보는 원본 보존
  const eSecTitle = E.createDesignEngine({root: temp(t), llm: scriptedLlm(() => design(GOOD('랜딩'), {title: `제목 ${SECRET}`}))});
  assert.deepEqual(await eSecTitle.generate(WHO, {format: 'landing', count: 1, slopCheck: false}), {ok: false, code: 'SECRET_DETECTED'});
  const eSecSec = E.createDesignEngine({root: temp(t), llm: scriptedLlm(() => design(GOOD('랜딩'), {sections: ['소개', SECRET]}))});
  assert.deepEqual(await eSecSec.generate(WHO, {format: 'landing', count: 1, slopCheck: false}), {ok: false, code: 'SECRET_DETECTED'});
  let jSecretFixes = 0;
  const eJudgeSec = E.createDesignEngine({root: temp(t), llm: scriptedLlm(kind => {
    if (kind === 'judge') return {score: 60, issues: [{severity: 'P1', code: 'LEAK', message: `연락처 010-1234-5678 ${SECRET}`}]};
    if (kind === 'fix') { jSecretFixes++; return design(GOOD('고침')); }
    return design(GOOD('랜딩'));
  })});
  const rJudgeSec = await eJudgeSec.generate(WHO, {format: 'landing', count: 1, slopCheck: true});
  assert.equal(rJudgeSec.ok, true);
  assert.equal(rJudgeSec.drafts[0].slop.judge.ok, false, 'H2: 비밀 심판 결과 기각');
  assert.equal(jSecretFixes, 0, 'H2: 비밀 심판 메시지가 fixTurn으로 유입되지 않는다');
  assert.doesNotMatch(JSON.stringify(rJudgeSec.drafts[0].slop.issues), new RegExp(SECRET));
  let h3JudgeN = 0;
  const imgAppH3 = {designProviders: () => ['openai'], runDesignTask: async () => ({ok: true, binary: PNG, chargedMicros: 30, requestId: 'img-h3'})};
  const eH3 = E.createDesignEngine({
    root: temp(t),
    images: Img.createDesignImages({getByokApp: () => imgAppH3, deps: {compress: async b => ({buffer: b, mime: 'image/png'})}}),
    llm: scriptedLlm(kind => {
      if (kind === 'judge') { h3JudgeN++; return {score: 55, issues: [{severity: 'P1', message: '보정 필요'}]}; }
      if (kind === 'fix') return design(GOOD('고침').replace('달빛 베이커리', SECRET), {title: '고침'});
      return design(GOOD('원본'));
    }),
  });
  const rH3 = await eH3.generate(WHO, {format: 'landing', count: 1, includeImages: true, slopCheck: true});
  assert.deepEqual([rH3.ok, rH3.drafts[0].slop.fixed, h3JudgeN, rH3.drafts[0].images.generated], [true, false, 1, 1], 'H3: fixTurn 비밀 후보 기각 및 원본/유료이미지 보존');
  assert.doesNotMatch(rH3.drafts[0].html, new RegExp(SECRET));
  // revise 제목 비밀값 차단
  const rRevSec = await E.createDesignEngine({root: temp(t), llm: scriptedLlm(k => (k === 'revise' ? design(GOOD('수정'), {title: SECRET}) : design(GOOD('원본'))))});
  const bSec = await rRevSec.generate(WHO, {format: 'landing', count: 1, slopCheck: false});
  assert.deepEqual(await rRevSec.revise(WHO, {revisionId: bSec.drafts[0].revisionId, instruction: '제목 변경', slopCheck: false}), {ok: false, code: 'SECRET_DETECTED'});

  // GG1: 중복 선언 · !important 인라인 스타일을 CSS 규칙으로 승격해 TSX 컴파일과 선언 순서 · 우선순위를 보존한다
  const gg1Tsx = E.convertHtmlToReactTsx('<!doctype html><html><body style="color:#111;color:#222"><div class="card" style="display:flex;display:grid;text-align:center !important">본문</div></body></html>', 'InlineCard');
  const gg1Css = JSON.parse(/const css = (".*");/.exec(gg1Tsx)[1]);
  assert.ok(gg1Css.includes('display:flex;display:grid;text-align:center !important'), 'GG1 CSS 승격: ' + gg1Css);
  assert.ok(gg1Css.includes('color:#111;color:#222'), 'GG1 body 중복 선언 승격');
  assert.doesNotMatch(gg1Tsx, /style=\{\{[^}]*!important|display:\s*"flex",\s*display:\s*"grid"/);
  assert.doesNotMatch(E.toJsx('<div style="display:flex;display:grid">x</div>'), /display:\s*"flex",\s*display:\s*"grid"/);
  let esbuild = null;
  try { esbuild = require('esbuild'); } catch { esbuild = null; }
  if (esbuild) assert.doesNotThrow(() => esbuild.transformSync(gg1Tsx, {loader: 'tsx'}), 'GG1 TSX 컴파일');

  // GH1 · GH6 · GH7 · GH8: 부모/묶음 참조 불일치 보존 · 구식 revert 충돌 · revise 전 목록 검증 · 레거시 draft.id 정규화
  const rStore = temp(t);
  let llmCalls = 0;
  const spyLlm = {
    async runJson() { llmCalls++; return {ok: true, value: design(GOOD('응답')), mode: 'cli', provider: 'claude', vendor: 'anthropic'}; },
    pickJudge: () => null,
  };
  const eStore = E.createDesignEngine({root: rStore, llm: spyLlm});
  const gS = await eStore.generate(WHO, {format: 'landing', count: 2, slopCheck: false});
  const r1Id = gS.drafts[0].revisionId;
  const r2 = await eStore.revise(WHO, {revisionId: r1Id, instruction: '2판', slopCheck: false});
  const r3 = await eStore.revise(WHO, {revisionId: r2.revisionId, instruction: '3판', slopCheck: false});
  assert.deepEqual(await eStore.revert(WHO, {revisionId: r2.revisionId}), {ok: false, code: 'VERSION_CONFLICT'}, 'GH6: 구식 R2 revert 차단');
  assert.equal((await eStore.store.readRun(WHO, gS.runId)).drafts[0].head, r3.revisionId);
  const listPath = path.join(studioDir(rStore), 'list.json');
  const origList = readJson(listPath);
  // GH8: 레거시 draft.id 정규화 -> list() · selectDraft() 정상 동작
  const legacyIdList = {...origList, runs: origList.runs.map(r => ({...r, drafts: r.drafts.map(({draftId, ...rest}) => ({...rest, id: draftId}))}))};
  fs.writeFileSync(listPath, JSON.stringify(legacyIdList));
  assert.equal((await eStore.list(WHO)).runs[0].drafts[0].draftId, 'A', 'GH8: list draftId 정규화');
  assert.equal((await eStore.selectDraft(WHO, {runId: gS.runId, draftId: 'B'})).ok, true, 'GH8: 레거시 id selectDraft 성공');
  // GH1: 목록에서 R1이 빠졌으나 R2.parent와 run 파일이 R1을 가리키면 selectDraft가 CORRUPT로 중단하고 R1.json을 보존한다
  const curList = readJson(listPath);
  const missingR1 = {...curList, runs: [{...curList.runs[0], revisions: curList.runs[0].revisions.filter(id => id !== r1Id), drafts: curList.runs[0].drafts.map(d => ({...d, revisions: (d.revisions || []).filter(id => id !== r1Id)}))}]};
  fs.writeFileSync(listPath, JSON.stringify(missingR1));
  assert.deepEqual(await eStore.selectDraft(WHO, {runId: gS.runId, draftId: 'A'}), {ok: false, code: 'CORRUPT'}, 'GH1: 참조 불일치 CORRUPT');
  assert.equal(fs.existsSync(path.join(studioDir(rStore), 'revisions', r1Id + '.json')), true, 'GH1: 복구 가능 R1 보존');
  // GH7: 손상 목록 · 목록 이탈 묶음에서는 LLM을 호출하지 않고 CORRUPT · NOT_FOUND로 즉시 차단한다
  const callsBefore = llmCalls;
  fs.writeFileSync(listPath, '{broken');
  assert.deepEqual(await eStore.revise(WHO, {revisionId: r3.revisionId, instruction: '손상 중 수정', slopCheck: false}), {ok: false, code: 'CORRUPT'}, 'GH7: 손상 목록 선차단');
  assert.equal(llmCalls, callsBefore, 'GH7: CORRUPT 시 LLM 0회');
  fs.writeFileSync(listPath, JSON.stringify({v: 1, runs: [], active: null, preferences: null}));
  assert.deepEqual(await eStore.revise(WHO, {revisionId: r3.revisionId, instruction: '이탈 묶음 수정', slopCheck: false}), {ok: false, code: 'NOT_FOUND'}, 'GH7: 미등록 묶음 선차단');
  assert.equal(llmCalls, callsBefore, 'GH7: NOT_FOUND 시 LLM 0회');

  // GH2: auto 구독 실행 중 CLI가 로그아웃되면 B 초안에서 BYOK로 전환하지 않고 중단한다
  let cliOff = false, byokHits = 0;
  const gh2Llm = Llm.createDesignLlm({
    subscriptions: {isLoggedOut: () => cliOff},
    byokApp: {designProviders: () => ['openai'], runDesignTask: async () => { byokHits++; return {ok: true, value: JSON.stringify(design(GOOD('유료'))), chargedMicros: 99}; }},
    deps: {
      findCli: b => (b === 'claude' ? '/fake/claude' : null),
      runCli: async () => { cliOff = true; return design(GOOD('구독A')); },
    },
  });
  const gh2Res = await E.createDesignEngine({root: temp(t), llm: gh2Llm}).generate(WHO, {format: 'landing', count: 2, preferred: 'auto', slopCheck: false});
  assert.deepEqual([gh2Res.ok, gh2Res.code, byokHits, gh2Res.chargedMicros], [false, 'NO_AI', 0, undefined], 'GH2: CLI 이탈 시 BYOK 전환 차단');

  // GH3: BYOK 실패 응답의 reason:'account_changed'를 AUTH_CHANGED로 즉시 중단해 두 번째 공급자를 부르지 않는다
  const gh3Providers = [];
  const gh3Llm = Llm.createDesignLlm({
    byokApp: {
      designProviders: () => ['claude', 'openai'],
      runDesignTask: async ({provider}) => {
        gh3Providers.push(provider);
        if (provider === 'claude') return {ok: false, reason: 'account_changed', unbilled: true, chargedMicros: 5, requestId: 'req-gh3'};
        return {ok: true, value: '{"ok":true}', chargedMicros: 50};
      },
    },
    deps: {findCli: () => null},
  });
  const gh3Res = await gh3Llm.runJson({prompt: 'x', schema: {type: 'object'}, preferred: 'byok'});
  assert.deepEqual([gh3Res.ok, gh3Res.code, gh3Providers, gh3Res.chargedMicros], [false, 'AUTH_CHANGED', ['claude'], 5], 'GH3: reason:account_changed 즉시 중단');

  // GH9: 부분 수정이 삭제 요청이 아닌데 기존 유료 이미지 슬롯을 빠뜨리면 저장을 거절한다
  let revMode = false;
  const eGh9 = E.createDesignEngine({
    root: temp(t),
    images: Img.createDesignImages({getByokApp: () => ({designProviders: () => ['openai'], runDesignTask: async () => ({ok: true, binary: PNG, chargedMicros: 20})}), deps: {compress: async b => ({buffer: b, mime: 'image/png'})}}),
    llm: {
      async runJson() {
        if (!revMode) return {ok: true, value: design(GOOD('원본')), mode: 'cli', provider: 'claude'};
        return {ok: true, value: design(GOOD('제목변경').replace('[[SLOT:hero]]', '')), mode: 'cli', provider: 'claude'};
      },
      pickJudge: () => null,
    },
  });
  const g9 = await eGh9.generate(WHO, {format: 'landing', count: 1, includeImages: true, slopCheck: false});
  assert.equal(g9.drafts[0].images.generated, 1);
  revMode = true;
  const dropped = await eGh9.revise(WHO, {revisionId: g9.drafts[0].revisionId, instruction: '제목만 바꿔줘', slopCheck: false});
  assert.deepEqual([dropped.ok, dropped.code], [false, 'AI_HTML'], 'GH9: 유료 이미지 무단 누락 저장 거절');
  assert.equal((await eGh9.store.readRun(WHO, g9.runId)).drafts[0].head, g9.drafts[0].revisionId);

  // GH10: 이미지 응답 · 슬롯 · 인증 중단 오류에 meterOverrun · estimatedAtCeiling · requestId · pendingRequestIds · slotBilling을 보존한다
  const gh10App = {
    designProviders: () => ['openai'],
    runDesignTask: async () => ({ok: true, binary: PNG, chargedMicros: 37, settlementPending: true, meterOverrun: true, estimatedAtCeiling: true, requestId: 'img-req-37'}),
  };
  const gh10Out = await Img.createDesignImages({getByokApp: () => gh10App, deps: {compress: async b => ({buffer: b, mime: 'image/png'})}})
    .generate({slots: [{id: 'hero', prompt: '빵집', alt: '빵', aspect: 'landscape'}], includeImages: true});
  assert.deepEqual([gh10Out.images.chargedMicros, gh10Out.images.settlementPending, gh10Out.images.meterOverrun, gh10Out.images.estimatedAtCeiling, gh10Out.images.requestId, gh10Out.images.pendingRequestIds],
    [37, true, true, true, 'img-req-37', ['img-req-37']], 'GH10 이미지 정산 메타');
  assert.equal(gh10Out.slots[0].requestId, 'img-req-37');
  assert.equal(gh10Out.images.slotBilling[0].meterOverrun, true);
  let imgCur = true;
  await assert.rejects(
    Img.createDesignImages({getByokApp: () => ({designProviders: () => ['openai'], runDesignTask: async () => { imgCur = false; return {ok: true, binary: PNG, chargedMicros: 37, meterOverrun: true, estimatedAtCeiling: true, settlementPending: true, requestId: 'img-auth-37'}; }}), deps: {compress: async b => ({buffer: b, mime: 'image/png'})}})
      .generate({slots: [{id: 'hero', prompt: '빵집'}], includeImages: true, isCurrent: () => imgCur}),
    e => e.code === 'AUTH_CHANGED' && e.chargedMicros === 37 && e.meterOverrun === true && e.estimatedAtCeiling === true && e.requestId === 'img-auth-37' && e.pendingRequestIds?.[0] === 'img-auth-37'
  );

  // GH11: 심판이 정산 대기로 실패하고 자동 보정이 정상 정산돼도 pendingRequestIds와 requestId가 정산 대기 요청을 유지한다
  const lowRuleHtml = '<!doctype html><html lang="ko"><head><style>body{color:#111;background:#fff}</style></head><body><p>달빛 베이커리</p></body></html>';
  const gh11Llm = {
    async runJson({prompt, schema}) {
      if (schema === E.judgeSchema) return {ok: false, code: 'AI', settlementPending: true, requestId: 'req-judge-pending'};
      if (/결함을 고친 새 판/.test(prompt)) return {ok: true, value: design(GOOD('보정완료'), {imageSlots: []}), mode: 'byok', provider: 'openai', vendor: 'openai', chargedMicros: 20, requestId: 'req-fix-settled'};
      return {ok: true, value: design(lowRuleHtml, {imageSlots: []}), mode: 'byok', provider: 'openai', vendor: 'openai', chargedMicros: 10, requestId: 'req-draft-settled'};
    },
    pickJudge: () => ({mode: 'byok', provider: 'claude', vendor: 'anthropic', crossVendor: true}),
  };
  const gh11 = await E.createDesignEngine({root: temp(t), llm: gh11Llm}).generate(WHO, {format: 'landing', count: 1, slopCheck: true});
  assert.equal(gh11.ok, true);
  assert.deepEqual([gh11.chargedMicros, gh11.settlementPending, gh11.requestId, gh11.pendingRequestIds], [30, true, 'req-judge-pending', ['req-judge-pending']], 'GH11 정산 대기 ID 분리');
  assert.equal(gh11.billingRequests.find(x => x.requestId === 'req-fix-settled')?.settlementPending, undefined);
  assert.equal(gh11.billingRequests.find(x => x.requestId === 'req-judge-pending')?.settlementPending, true);

  // r7 회귀 (GH1 · GH4 · GH6 · GH7 · GH8): 내부 run.id 변조, 부정 이미지 삭제 지시 보존, 탈락 판 조회 차단, 예외 과금 합산
  const r7Root = temp(t);
  const r7Eng = E.createDesignEngine({root: r7Root, llm: fakeLlm()});
  const r7Gen = await r7Eng.generate(WHO, {format: 'landing', count: 1, slopCheck: false});
  const r7RunFile = path.join(studioDir(r7Root), 'runs', r7Gen.runId + '.json');
  const r7OrigRun = readJson(r7RunFile);
  fs.writeFileSync(r7RunFile, JSON.stringify({...r7OrigRun, id: 'run-tampered-12345678'}));
  await assert.rejects(r7Eng.list(WHO), e => e.code === 'CORRUPT', 'r7 GH1: runs 파일 내부 id 불일치 차단');
  fs.writeFileSync(r7RunFile, JSON.stringify(r7OrigRun));
  const r7ListFile = path.join(studioDir(r7Root), 'list.json');
  const r7OrigList = readJson(r7ListFile);
  fs.writeFileSync(r7ListFile, JSON.stringify({...r7OrigList, runs: [], active: null}));
  assert.equal(await r7Eng.revision(WHO, r7Gen.drafts[0].revisionId), null, 'r7 GH6: 목록 탈락 판은 revision null');
  assert.deepEqual(await r7Eng.revisionChain(WHO, r7Gen.drafts[0].revisionId), [], 'r7 GH6: 목록 탈락 판은 revisionChain 빈 배열');
  let errStep = 0;
  const r7ErrEng = E.createDesignEngine({root: temp(t), llm: {
    async runJson() {
      if (++errStep === 1) return {ok: true, value: design(GOOD('초안A'), {imageSlots: []}), mode: 'byok', provider: 'openai', vendor: 'openai', chargedMicros: 70, requestId: 'req-r7-a'};
      throw Object.assign(new Error('B_FAIL'), {chargedMicros: 3, requestId: 'req-r7-b'});
    },
  }});
  await assert.rejects(r7ErrEng.generate(WHO, {format: 'landing', count: 2, slopCheck: false}),
    e => e.chargedMicros === 73 && e.billingRequests?.length === 2, 'r7 GH7: 두 번째 초안 예외에도 첫 초안 과금 합산');

  // r8 회귀 (GA6 · GA14 · GA15 · GA16 · GA17 · GA18): 판 내부 ID 불일치 · 잠금 해제 뒤 세션 전환 · 절 단위/단일 이미지 삭제 · 동시 탈락 재조회 · 초안 간 이력 차단
  // 1) GA14 · GA18: 판 내부 id 변조 차단 및 초안 A→B 교차 부모 차단
  const r8Root = temp(t);
  const r8Eng = E.createDesignEngine({root: r8Root, llm: fakeLlm()});
  const r8Gen = await r8Eng.generate(WHO, {format: 'landing', count: 2, slopCheck: false});
  const revAId = r8Gen.drafts[0].revisionId;
  const revBId = r8Gen.drafts[1].revisionId;
  const revAFile = path.join(studioDir(r8Root), 'revisions', revAId + '.json');
  const revAOrig = readJson(revAFile);
  fs.writeFileSync(revAFile, JSON.stringify({...revAOrig, parent: revBId}));
  assert.deepEqual((await r8Eng.revisionChain(WHO, revAId)).map(x => x.id), [revAId], 'r8 GA18: 초안 B 부모 참조 차단');
  fs.writeFileSync(revAFile, JSON.stringify({...revAOrig, id: revBId}));
  await assert.rejects(r8Eng.revision(WHO, revAId), e => e.code === 'CORRUPT', 'r8 GA14: 판 파일 내부 id 불일치 차단');
  fs.writeFileSync(revAFile, JSON.stringify(revAOrig));

  // 2) GA15: 파일 잠금 해제 직후 세션 전환 시 revert가 이전 회원 HTML을 반환하지 않고 AUTH_CHANGED
  const r8Rev2 = await r8Eng.revise(WHO, {revisionId: revAId, instruction: '제목만 바꿔줘', slopCheck: false});
  assert.equal(r8Rev2.ok, true);
  let curAfterUnlock = true;
  const lockPath = path.join(studioDir(r8Root), '.studio.lock');
  const origUnlink = fs.promises.unlink;
  fs.promises.unlink = async (...args) => {
    const out = await origUnlink.apply(fs.promises, args);
    if (String(args[0]) === lockPath) curAfterUnlock = false;
    return out;
  };
  try {
    const revOut = await r8Eng.revert(WHO, {revisionId: r8Rev2.revisionId, isCurrent: () => curAfterUnlock});
    assert.deepEqual([revOut.ok, revOut.code, revOut.html], [false, 'AUTH_CHANGED', undefined], 'r8 GA15: 잠금 해제 중 세션 전환 시 HTML 미반환');
  } finally {
    fs.promises.unlink = origUnlink;
  }

  // 3) GA6 · GA16: 절 단위 삭제 허용("이미지는 삭제하고 제목은 삭제하지 말아")과 단일 슬롯 삭제("첫 번째 사진만 제거")
  const TWO_SLOT_HTML = GOOD('원본').replace('[[SLOT:hero]]', '[[SLOT:hero]][[SLOT:feat]]');
  let r8ImgReply = TWO_SLOT_HTML;
  const r8ImgEng = E.createDesignEngine({
    root: temp(t),
    images: Img.createDesignImages({
      getByokApp: () => ({designProviders: () => ['openai'], runDesignTask: async () => ({ok: true, binary: PNG, chargedMicros: 20})}),
      deps: {compress: async b => ({buffer: b, mime: 'image/png'})},
    }),
    llm: {
      async runJson({prompt}) {
        if (/고칠 요청/.test(prompt)) return {ok: true, value: design(r8ImgReply, {imageSlots: []}), mode: 'cli', provider: 'claude'};
        return {ok: true, value: design(TWO_SLOT_HTML, {imageSlots: [{id: 'hero', prompt: '빵1', alt: '빵1', aspect: 'landscape'}, {id: 'feat', prompt: '빵2', alt: '빵2', aspect: 'square'}]}), mode: 'cli', provider: 'claude'};
      },
      pickJudge: () => null,
    },
  });
  const gTwo = await r8ImgEng.generate(WHO, {format: 'landing', count: 1, includeImages: true, slopCheck: false});
  assert.equal(gTwo.drafts[0].images.generated, 2);
  r8ImgReply = GOOD('제목유지').replace('[[SLOT:hero]]', '');
  const dropBoth = await r8ImgEng.revise(WHO, {revisionId: gTwo.drafts[0].revisionId, instruction: '첫 번째 사진만 제거해 주세요', slopCheck: false});
  assert.deepEqual([dropBoth.ok, dropBoth.code], [false, 'AI_HTML'], 'r8 GA16: 첫 번째 사진만 제거 요청에 두 슬롯 모두 삭제하면 거절');
  r8ImgReply = GOOD('하나만유지').replace('[[SLOT:hero]]', '[[SLOT:feat]]');
  const dropOne = await r8ImgEng.revise(WHO, {revisionId: gTwo.drafts[0].revisionId, instruction: '첫 번째 사진만 제거해 주세요', slopCheck: false});
  assert.equal(dropOne.ok, true, 'r8 GA16: 첫 번째 사진만 제거하고 두 번째 보존하면 통과');
  r8ImgReply = GOOD('제목유지').replace('[[SLOT:hero]]', '');
  const posAndNeg = await r8ImgEng.revise(WHO, {revisionId: dropOne.revisionId, instruction: '이미지는 삭제하고 제목은 삭제하지 말아 주세요', slopCheck: false});
  assert.equal(posAndNeg.ok, true, 'r8 GA6: 이미지 삭제 + 제목 삭제 금지 혼합 문장 통과');

  // 4) GA17: readList가 옛 목록을 읽은 직후 동시 정리로 묶음이 빠져 파일이 삭제돼도 한 번 재조회해 정상 성공
  const r8RaceRoot = temp(t);
  const r8RaceEng = E.createDesignEngine({root: r8RaceRoot, llm: fakeLlm()});
  const rr1 = await r8RaceEng.generate(WHO, {format: 'landing', count: 1, slopCheck: false});
  const rr2 = await r8RaceEng.generate(WHO, {format: 'landing', count: 1, slopCheck: false});
  const raceListFile = path.join(studioDir(r8RaceRoot), 'list.json');
  const raceRun1File = path.join(studioDir(r8RaceRoot), 'runs', rr1.runId + '.json');
  const origReadFile = fs.promises.readFile;
  let injectedPrune = false;
  fs.promises.readFile = async (...args) => {
    const out = await origReadFile.apply(fs.promises, args);
    if (!injectedPrune && String(args[0]) === raceListFile) {
      injectedPrune = true;
      const cur = JSON.parse(out.toString('utf8'));
      const pruned = {...cur, runs: cur.runs.filter(r => r.id !== rr1.runId)};
      fs.writeFileSync(raceListFile, JSON.stringify(pruned));
      fs.unlinkSync(raceRun1File);
    }
    return out;
  };
  try {
    const listed = await r8RaceEng.list(WHO);
    assert.deepEqual(listed.runs.map(r => r.id), [rr2.runId], 'r8 GA17: 동시 탈락 묶음 재조회 성공');
  } finally {
    fs.promises.readFile = origReadFile;
  }
});

test('GA5 · GA1: list.json의 draft.revisions가 빈 배열이어도 revisionChain과 다음 저장이 같은 초안 이력을 유지하고 다른 초안은 차단한다', async t => {
  const root = temp(t);
  const engine = E.createDesignEngine({root, llm: fakeLlm()});
  const gen = await engine.generate(WHO, {format: 'landing', count: 2, slopCheck: false});
  const rev1 = gen.drafts[0].revisionId;
  const otherDraftRev = gen.drafts[1].revisionId;
  const rev2 = (await engine.revise(WHO, {revisionId: rev1, instruction: '제목을 더 짧게', slopCheck: false})).revisionId;
  const rev3 = (await engine.revise(WHO, {revisionId: rev2, instruction: '버튼 강조', slopCheck: false})).revisionId;
  assert.ok(rev2 && rev3);
  const dir = studioDir(root);
  const listFile = path.join(dir, 'list.json');
  const runFile = path.join(dir, 'runs', gen.runId + '.json');
  const revFile = id => path.join(dir, 'revisions', id + '.json');
  // GA1 재현: runs/<id>.json이 1판 상태에 머물고 list.json의 draftA.revisions가 []인 상태에서 4판 저장 시 2판이 유실되지 않아야 한다
  const diskRun = readJson(runFile);
  diskRun.drafts[0].head = rev1;
  diskRun.drafts[0].revisions = [rev1];
  fs.writeFileSync(runFile, JSON.stringify(diskRun));
  const list = readJson(listFile);
  const entry = list.runs.find(r => r.id === gen.runId);
  const draftA = entry.drafts.find(d => d.head === rev3);
  assert.ok(draftA, '초안 A 항목의 머리는 rev3');
  draftA.revisions = [];
  fs.writeFileSync(listFile, JSON.stringify(list));
  // GA5 보강: rev1의 parent를 다른 초안(B) 판으로 가리켜도 draftId 일치 검사가 차단함을 실제로 검증한다
  const rev1Orig = readJson(revFile(rev1));
  fs.writeFileSync(revFile(rev1), JSON.stringify({...rev1Orig, parent: otherDraftRev}));
  const chainWithCrossParent = (await engine.revisionChain(WHO, rev3)).map(x => x.id);
  assert.deepEqual(chainWithCrossParent, [rev3, rev2, rev1], 'GA5: 빈 draft.revisions 복원 중 다른 초안 parent는 차단');
  assert.equal(chainWithCrossParent.includes(otherDraftRev), false, 'GA5: 다른 초안의 판은 섞이지 않는다');
  fs.writeFileSync(revFile(rev1), JSON.stringify(rev1Orig));
  // GA1: 4판을 정상 저장해도 중간 판(rev2)이 목록과 이력에서 사라지지 않는다
  const rev4 = (await engine.revise(WHO, {revisionId: rev3, instruction: '여백 조정', slopCheck: false})).revisionId;
  assert.ok(rev4);
  const chainAfterSave = (await engine.revisionChain(WHO, rev4)).map(x => x.id);
  assert.deepEqual(chainAfterSave, [rev4, rev3, rev2, rev1], 'GA1: 빈 배열 복원 후 다음 저장에서도 중간 판(rev2) 보존');
});

test('GA6 · GA3 · GA4: revision · revisionChain은 list.json, 대상 묶음, 대상(사슬) 판 파일만 한 번씩 읽고 변조 · 중복 등록 · 비문자열 parent는 CORRUPT로 막는다', async t => {
  const root = temp(t);
  const engine = E.createDesignEngine({root, llm: fakeLlm()});
  const gens = [];
  for (let i = 0; i < 4; i += 1) gens.push(await engine.generate(WHO, {format: 'landing', count: 2, slopCheck: false}));
  const target = gens[2];
  const base = target.drafts[0].revisionId;
  const head = (await engine.revise(WHO, {revisionId: base, instruction: '버튼 문구를 바꿔줘', slopCheck: false})).revisionId;
  assert.ok(head);
  const dir = studioDir(root);
  const listFile = path.join(dir, 'list.json');
  const runFile = path.join(dir, 'runs', target.runId + '.json');
  const revFile = id => path.join(dir, 'revisions', id + '.json');
  const origReadFile = fs.promises.readFile;
  const reads = [];
  const measure = async fn => {
    reads.length = 0;
    fs.promises.readFile = async (...args) => {
      if (String(args[0]).startsWith(dir)) reads.push(path.resolve(String(args[0])));
      return origReadFile.apply(fs.promises, args);
    };
    try { return await fn(); } finally { fs.promises.readFile = origReadFile; }
  };
  const counts = () => reads.reduce((m, f) => m.set(f, (m.get(f) || 0) + 1), new Map());

  const one = await measure(() => engine.revision(WHO, head));
  assert.equal(one.id, head);
  assert.equal(reads.length, 3, 'GA6: revision은 파일 3개만 읽는다 ' + JSON.stringify(reads));
  assert.deepEqual([...counts()].sort(), [[listFile, 1], [revFile(head), 1], [runFile, 1]].sort(), 'GA6: list.json · 대상 묶음 · 대상 판 각 1회');
  for (const g of gens.filter(g => g !== target)) {
    assert.equal(reads.includes(path.join(dir, 'runs', g.runId + '.json')), false, 'GA6: 다른 묶음 파일 0회');
    for (const d of g.drafts) assert.equal(reads.includes(revFile(d.revisionId)), false, 'GA6: 다른 묶음 판 0회');
  }
  assert.equal(reads.includes(revFile(target.drafts[1].revisionId)), false, 'GA6: 같은 묶음의 무관한 판 0회');

  const chain = await measure(() => engine.revisionChain(WHO, head));
  assert.deepEqual(chain.map(x => x.id), [head, base]);
  assert.deepEqual([...counts()].sort(), [[listFile, 1], [revFile(base), 1], [revFile(head), 1], [runFile, 1]].sort(), 'GA6: 사슬 판만 각 1회');
  assert.equal(reads.length, 4);

  assert.equal(await measure(() => engine.revision(WHO, '../bad')), null);
  assert.equal(reads.length, 0, 'GA6: 형식이 틀린 id는 0회 읽기');

  const orig = readJson(revFile(head));
  const otherRunRev = gens[0].drafts[0].revisionId;
  const tamper = [
    [{...orig, id: base}, '판 id 변조'],
    [{...orig, parent: otherRunRev}, 'parent가 묶음 밖'],
    [{...orig, parent: [base]}, 'GA4: parent 비문자열(배열)'],
    [{...orig, runId: gens[0].runId}, 'runId 불일치'],
    [{...orig, runId: [target.runId]}, 'GA4: runId 비문자열(배열)'],
  ];
  for (const [bad, why] of tamper) {
    fs.writeFileSync(revFile(head), JSON.stringify(bad));
    await assert.rejects(engine.revision(WHO, head), e => e.code === 'CORRUPT', 'GA6 revision: ' + why);
    await assert.rejects(engine.revisionChain(WHO, head), e => e.code === 'CORRUPT', 'GA6 revisionChain: ' + why);
  }
  fs.writeFileSync(revFile(head), '{깨진 JSON');
  await assert.rejects(engine.revision(WHO, head), e => e.code === 'CORRUPT', 'GA6: JSON 깨짐');
  fs.writeFileSync(revFile(head), JSON.stringify(orig));
  assert.equal((await engine.revision(WHO, head)).id, head, '복구 뒤 정상');

  // GA3: 같은 판 ID가 두 묶음의 revisions에 중복 등록된 경우 단건 조회도 CORRUPT를 던진다
  const listOrig = readJson(listFile);
  const dupList = structuredClone(listOrig);
  const otherEntry = dupList.runs.find(r => r.id !== target.runId);
  otherEntry.revisions.push(head);
  fs.writeFileSync(listFile, JSON.stringify(dupList));
  await assert.rejects(engine.revision(WHO, head), e => e.code === 'CORRUPT', 'GA3: 두 묶음 중복 판 ID revision 차단');
  await assert.rejects(engine.revisionChain(WHO, head), e => e.code === 'CORRUPT', 'GA3: 두 묶음 중복 판 ID revisionChain 차단');
  fs.writeFileSync(listFile, JSON.stringify(listOrig));
  assert.equal((await engine.revision(WHO, head)).id, head, 'GA3 복구 뒤 정상');
});
