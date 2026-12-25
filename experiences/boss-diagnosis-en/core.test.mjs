// 영문 60초 진단(/en/diagnosis/) 시험. node --test experiences/boss-diagnosis-en/core.test.mjs
// 한국어 experiences/boss-diagnosis/core.mjs와 256조합 추천 대조, 영문 준비서, mailto 길이, 결과 카드 모델, 이어받기 동의와 철회를 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  recommendLadder, buildDeliverable, buildHandoffPayload, fitPickOf, marketingPlan, nextUrlOf, deliverableMailHref,
  restoreState, freshState, withdrawnState, makeStore, MAIL_SUMMARY_MAX, MAILTO_URL_MAX, clipText,
} from './core.mjs';
import * as KO from '../boss-diagnosis/core.mjs';
import * as KO_DATA from '../boss-diagnosis/data.mjs';
import * as FIT from '../studio-fit/core.mjs';
import * as FIT_EN from '../studio-fit-en/core.mjs';
import * as FIT_EN_DATA from '../studio-fit-en/data.mjs';
import * as FIT_DATA from '../studio-fit/data.mjs';
import * as DATA from './data.mjs';
import { requestHandoff, withdrawHandoff, localTokenOf } from './handoff-client.mjs';
import * as card from './share-card.mjs';

const { COPY, QUESTIONS, PATHS, DELIVERABLE_TITLES, HANDOFF_SESSION_KEY, CONSENT_VERSION } = DATA;
const HERE = import.meta.dirname;
const ROOT = path.resolve(HERE, '../..');
const TOKEN = 'a'.repeat(64);
const FACT_KEYS = ['Business type', 'Main bottleneck', 'Budget range'];
/** 대외 글 금지: 가운뎃점, 줄표, 외부 AI 도구 이름 */
const BANNED = /[·—–]|\b(Claude|GPT|Gemini|ChatGPT|Seedance|Suno|ElevenLabs|OpenAI|Anthropic|Midjourney)\b/;

function allPicks() {
  const out = [];
  const [a, b, c, d] = QUESTIONS.map((q) => q.list.map((o) => o.id));
  for (const role of a) for (const bottleneck of b) for (const mode of c) for (const budget of d) out.push({ role, bottleneck, mode, budget });
  return out;
}

function memStorage() {
  const m = new Map();
  return { m, getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: (k) => { m.delete(k); } };
}

/** 문자열 값만 모두 꺼낸다(화면에 나가는 글) */
function strings(v, out = []) {
  if (typeof v === 'string') out.push(v);
  else if (Array.isArray(v)) v.forEach((x) => strings(x, out));
  else if (v && typeof v === 'object') Object.values(v).forEach((x) => strings(x, out));
  return out;
}

test('256조합 전체: 영문 recommendLadder의 primary, secondary, 까닭 열쇠가 한국어 core.mjs와 100% 같다', () => {
  const picks = allPicks();
  assert.equal(picks.length, 256);
  assert.deepEqual(QUESTIONS.map((q) => [q.key, q.list.map((o) => o.id)]), KO_DATA.QUESTIONS.map((q) => [q.key, q.list.map((o) => o.id)]));
  let same = 0;
  for (const pick of picks) {
    const en = recommendLadder(pick);
    const ko = KO.recommendLadder(pick);
    assert.equal(en.primary, ko.primary, JSON.stringify(pick));
    assert.equal(en.secondary, ko.secondary, JSON.stringify(pick));
    assert.equal(en.reasonKey, ko.reasonKey, JSON.stringify(pick));
    assert.deepEqual(en.ladder.map((s) => [s.id, s.rank]), ko.ladder.map((s) => [s.id, s.rank]));
    assert.equal(en.reason, DATA.REASONS[en.reasonKey]);
    assert.equal(en.secondReason, DATA.SECOND_REASONS[en.secondary]);
    same += 1;
  }
  assert.equal(same, 256);
  assert.equal(recommendLadder({ role: 'store' }), null);
});

test('서버 계약: 전송 묶음(payload, snapshotHash, target, purpose, 동의 판)과 견적 승계 값이 한국어 화면과 256조합 모두 같다', () => {
  for (const pick of allPicks()) {
    const en = buildHandoffPayload(pick);
    const ko = KO.buildHandoffPayload(pick);
    for (const k of ['allowedFields', 'payload', 'snapshotHash', 'sourceService', 'targetService', 'purpose', 'consentVersion', 'fitPick']) {
      assert.deepEqual(en[k], ko[k], `${k} ${JSON.stringify(pick)}`);
    }
    assert.deepEqual(en.preview.map((f) => f.label), DATA.HANDOFF_FIELDS.map((f) => f.label));
    assert.deepEqual(fitPickOf(pick), KO.fitPickOf(pick));
    const a = marketingPlan(pick), b = KO.marketingPlan(pick);
    assert.equal(a.main.code, b.main.code);
    assert.equal(a.alt.code, b.alt.code);
    const fit = FIT.recommend(fitPickOf(pick));
    assert.ok(fit, `studio-fit recommend ${JSON.stringify(pick)}`);
    assert.equal(a.main.code, fit.main.code, `studio-fit main ${JSON.stringify(pick)}`);
    assert.equal(a.alt.code, fit.alt.code, `studio-fit alt ${JSON.stringify(pick)}`);
    const fitEn = FIT_EN.recommend(fitPickOf(pick));
    assert.ok(fitEn, `studio-fit-en recommend ${JSON.stringify(pick)}`);
    assert.equal(a.main.code, fitEn.main.code, `studio-fit-en main ${JSON.stringify(pick)}`);
    assert.equal(a.alt.code, fitEn.alt.code, `studio-fit-en alt ${JSON.stringify(pick)}`);
  }
  assert.equal(CONSENT_VERSION, KO_DATA.CONSENT_VERSION);
  assert.equal(HANDOFF_SESSION_KEY, KO_DATA.HANDOFF_SESSION_KEY);
  assert.notEqual(DATA.STORE_KEY, KO_DATA.STORE_KEY, '두 언어 화면의 진행 상태는 따로 저장한다');
  for (const k of ['FIT_CAT', 'FIT_PLACE', 'FIT_BUDGET', 'FIT_BUDGET_BY_ROLE']) assert.deepEqual(DATA[k], KO_DATA[k], k);
  for (const id of Object.keys(PATHS)) {
    for (const k of ['target', 'purpose', 'nextStep']) assert.equal(PATHS[id][k], KO_DATA.PATHS[id][k], `${id}.${k}`);
  }
});

test('확정 영문 문구: 제목, 설명, 질문 16칸, 세 경로 CTA, 결과 카드 문구가 글자 그대로 들어 있다', () => {
  assert.equal(COPY.title, '60-Second SYNK Diagnosis | SYNK');
  assert.equal(COPY.description, 'Answer four questions without signing in to get your top execution path and a ready-to-use one-page action brief in 60 seconds.');
  assert.equal(COPY.h1, 'Find the right execution path for your business in 60 seconds');
  assert.equal(COPY.lead, 'Select four answers without signing in to see whether to learn, build with tools, or delegate, along with a one-page action brief you can use today.');
  assert.equal(COPY.quoteLink, 'Ad Studio (EN)');
  assert.equal(COPY.quoteHref, '/en/studio/');
  assert.deepEqual(QUESTIONS.map((q) => q.title), ['What kind of business do you run?', 'Which bottleneck do you want to solve first?',
    'Which working style fits you best right now?', 'What is your current budget and timeline?']);
  assert.deepEqual(QUESTIONS[3].list.map((o) => o.label), ['Under KRW 150,000/mo (~$100), Start Immediately', 'KRW 150,000 to 2,000,000 (~$100 to $1,500), Start This Month', 'KRW 2,000,000+ (~$1,500+), Focused Buildout', 'Not Decided Yet']);
  assert.deepEqual(PATHS.academy.cta, { label: 'View AI Training Curriculum', href: '/en/ai/' });
  assert.deepEqual(PATHS.shift.cta, { label: 'Explore SYNK SHIFT', href: '/en/shift/' });
  assert.deepEqual(PATHS.shift.sub, { label: 'Practical AI Book', href: '/ai/book/en/' });
  assert.deepEqual(PATHS.marketing.cta, { label: 'Check Ad Quote & Materials', href: '/en/studio/fit/' });
  assert.deepEqual(PATHS.marketing.sub, { label: 'Explore Ad Studio (EN)', href: '/en/studio/' });
  // 대표 단추는 이어받기 동의 뒤 /en/studio/fit/을 열고, 코드가 없어도 같은 곳을 연다(라벨과 실제 동작이 같다)
  assert.equal(PATHS.marketing.cta.href, DATA.HANDOFF_TARGETS.marketing);
  assert.equal(COPY.localOpenMarketingFallback, 'Open 60s Ad Quote Check');
  assert.equal(COPY.auditLink, 'Get a free 1-page ad review');
  assert.equal(COPY.codeHint, 'The button below passes this code automatically so your answers apply right away. Marketing opens in English, while Academy and SHIFT guides open in Korean for now. You can also paste the code into a consultation email.');
  assert.deepEqual([PATHS.academy.short, PATHS.shift.short, PATHS.marketing.short], ['Learn (SYNK Academy)', 'Build Yourself (SYNK SHIFT)', 'Delegate (SYNK Marketing)']);
  assert.deepEqual([COPY.saveCard, COPY.cardSaved, COPY.cardShared, COPY.cardFailed], ['Save Result Card', 'Saved diagnosis result card (PNG).',
    'Shared diagnosis result card.', 'Could not save the card image in this browser. Please copy the brief above.']);
  assert.equal(card.CARD_FILE_NAME, 'synk-diagnosis-en-result.png');
  assert.equal(card.CARD_LABEL, '60-Second SYNK Diagnosis');
  assert.equal(card.CARD_URL, 'synk.im/en/diagnosis/');
});

test('화면 글 전체(data.mjs의 모든 문자열): 가운뎃점, 줄표, 외부 AI 도구 이름 0건, 한글은 한국어 전환 링크 하나뿐', () => {
  const all = strings(Object.fromEntries(Object.entries(DATA)));
  assert.ok(all.length > 150);
  for (const s of all) {
    assert.ok(!BANNED.test(s), s);
    if (/[가-힣]/.test(s)) assert.equal(s, '한국어', s);
  }
  // 영문 화면 폴더의 모든 파일(주석 포함)에도 금지 문자와 외부 AI 도구 이름이 없다
  for (const f of fs.readdirSync(HERE)) {
    if (f === 'core.test.mjs') continue;
    const text = fs.readFileSync(path.join(HERE, f), 'utf8');
    const m = text.match(BANNED);
    assert.equal(m, null, `${f}: ${m && m[0]}`);
  }
});

test('영문 실물 준비서: 256조합 모두 경로별 제목, 다섯 사실 칸, 섹션, 다음 단계 줄이 결정적으로 나오고 한글이 없다', () => {
  for (const pick of allPicks()) {
    const r = recommendLadder(pick);
    const d = buildDeliverable(r);
    assert.deepEqual(buildDeliverable(pick), d, '고른 값만 줘도 같은 준비서');
    assert.equal(d.kind, r.primary);
    assert.equal(d.title, DELIVERABLE_TITLES[r.primary]);
    assert.deepEqual(d.facts.map(([k]) => k), ['Business type', 'Main bottleneck', 'Working style', 'Budget range', 'Recommended path']);
    assert.equal(d.facts[4][1], `${PATHS[r.primary].short}, then ${PATHS[r.secondary].short}`);
    assert.equal(d.sections.length, r.primary === 'academy' ? 3 : 4);
    assert.ok(d.text.startsWith(`${d.title}\n`));
    assert.ok(d.text.endsWith(`Next step: ${PATHS[r.primary].nextLabel} (synk.im${PATHS[r.primary].cta.href})`));
    assert.ok(!/[가-힣]/.test(d.text), d.text);
    assert.ok(!BANNED.test(d.text));
    if (r.primary === 'academy') assert.equal(d.sections[0].items.length, 7);
    // 솔리오 미리보기판에서 지금 되는 일만 적는다
    if (r.primary === 'shift') assert.doesNotMatch(d.text + PATHS.shift.title + PATHS.shift.desc, /Motif|mascot|voice|short-form/i);
    if (r.primary === 'marketing') {
      const plan = marketingPlan(pick);
      assert.equal(d.sections[0].items[0], `Recommended: ${plan.main.name}, ${plan.main.price}`);
    }
  }
});

test('mailto: 256조합 모두 본문 1,200자와 전체 주소 1,900자 이하, 개인정보 없이 서버 SYNK 코드만 싣고 LOCAL 토큰은 뺀다', () => {
  assert.equal(MAIL_SUMMARY_MAX, 1200);
  assert.equal(MAILTO_URL_MAX, 1900);
  for (const pick of allPicks()) {
    const r = recommendLadder(pick);
    const d = buildDeliverable(r);
    for (const code of ['', 'SYNK-ABCD-EF23', 'LOCAL-ABCDEF123456', 'not-a-code']) {
      const href = deliverableMailHref(r, d, code);
      assert.ok(href.startsWith('mailto:hello@synk.im?subject='));
      assert.ok(href.length <= 1900, `${href.length}`);
      const body = decodeURIComponent(href.split('&body=')[1]);
      assert.ok(Array.from(body.replace(/\r\n/g, '\n')).length <= 1200);
      assert.ok(body.includes(`Business type: ${QUESTIONS[0].list.find((o) => o.id === pick.role).label}`));
      assert.equal(body.includes('Handoff code: SYNK-ABCD-EF23'), code === 'SYNK-ABCD-EF23');
      assert.ok(!body.includes('LOCAL-'));
      assert.ok(!/[가-힣]/.test(body));
      assert.ok(!BANNED.test(body));
    }
  }
  const long = Array.from({ length: 400 }, (_, i) => `line ${i}`).join('\n');
  const clipped = clipText(long, 300);
  assert.ok(Array.from(clipped).length <= 300);
  assert.ok(clipped.endsWith('(Shortened here: please copy the full brief from the screen and paste it in)'));
});

test('다음 화면 주소: 코드가 있으면 코드를 꺼내 쓰는 화면에 #handoff=로만 넘기고(검색 칸 0건), 없으면 영문 안내 화면을 연다', () => {
  const pickOf = { academy: { role: 'org', bottleneck: 'skill', mode: 'learn', budget: 'mid' }, shift: { role: 'store', bottleneck: 'workflow', mode: 'diy', budget: 'zero' },
    marketing: { role: 'brand', bottleneck: 'ad', mode: 'delegate', budget: 'high' } };
  const want = { academy: ['/ai/', '/en/ai/'], shift: ['/shift/solio/', '/en/shift/'], marketing: ['/en/studio/fit/', '/en/studio/fit/'] };
  for (const [id, pick] of Object.entries(pickOf)) {
    const r = recommendLadder(pick);
    assert.equal(r.primary, id);
    assert.equal(nextUrlOf(r, 'SYNK-ABCD-EF23'), `${want[id][0]}#handoff=SYNK-ABCD-EF23`);
    // 마케팅만 영문 견적 화면이 코드를 받고, 아카데미와 SHIFT는 한국어 화면과 같은 곳이 받는다
    assert.equal(nextUrlOf(r, 'SYNK-ABCD-EF23').replace(/^\/en\/studio\//, '/studio/'), KO.nextUrlOf(KO.recommendLadder(pick), 'SYNK-ABCD-EF23'));
    assert.equal(nextUrlOf(r), want[id][1]);
    assert.ok(!nextUrlOf(r, 'SYNK-ABCD-EF23').includes('?'));
  }
});

const fakeMeasure = (font, s) => {
  const size = Number(/(\d+)px/.exec(font)[1]);
  let w = 0;
  for (const ch of Array.from(s)) w += /[A-Z0-9]/.test(ch) ? size * 0.68 : size * 0.56;
  return w;
};
const wideMeasure = (font, s) => Number(/(\d+)px/.exec(font)[1]) * 1.25 * Array.from(s).length;

test('결과 카드 모델: 256조합 모두 1080x1350 안에 들어가고, 금지 문자, 개인정보, 이어받기 코드가 0건이다', () => {
  const allowed = ['width', 'height', 'fileName', 'label', 'title', 'subtitle', 'facts', 'docLabel', 'docTitle', 'url', 'note'];
  for (const pick of allPicks()) {
    const r = recommendLadder(pick);
    const d = buildDeliverable(r);
    const m = card.buildShareCardModel({ ...r, handoff: { handoffCode: 'SYNK-ABCD-EF23', withdrawToken: TOKEN } }, d);
    assert.deepEqual(Object.keys(m), allowed);
    assert.equal(m.width, 1080);
    assert.equal(m.height, 1350);
    assert.equal(m.title, PATHS[r.primary].short);
    assert.equal(m.subtitle, `Second pick: ${PATHS[r.secondary].short}`);
    assert.deepEqual(m.facts.map(([k]) => k), FACT_KEYS);
    assert.ok(m.facts.every(([, v]) => v.length > 0));
    const json = JSON.stringify(m);
    assert.ok(!BANNED.test(json), json);
    assert.ok(!/[가-힣]/.test(json), json);
    assert.ok(!/SYNK-[A-Z0-9]{4}-|LOCAL-|@|withdraw|handoff/i.test(json), json);
    for (const measure of [fakeMeasure, wideMeasure]) {
      const { ops, bottom } = card.layoutShareCard(m, measure);
      assert.ok(bottom <= card.CONTENT_BOTTOM, `${bottom}`);
      for (const op of ops) if (op.kind === 'text') assert.ok(op.box.width === undefined || measure(op.font, op.text) <= op.box.width + 0.01, op.text);
      for (const op of ops) if (op.kind === 'text') assert.ok(measure(op.font, op.text) <= card.CARD_WIDTH - card.CARD_PAD * 2 + 0.01, op.text);
    }
  }
  assert.equal(card.buildShareCardModel(null, null), null);
});

test('결과 카드 요약표: 예산 칸은 짧은 cardLabel을 쓰고, 256조합 모든 칸이 근사 폭 0.62em에서도 말줄임 없이 들어간다', () => {
  const budget = DATA.QUESTIONS.find((q) => q.key === 'budget').list;
  assert.deepEqual(Object.fromEntries(budget.map((o) => [o.id, o.cardLabel])), {
    zero: 'Under KRW 150k / mo', mid: 'KRW 150k - 2M / mo', high: 'KRW 2M+ buildout', undecided: 'Not decided yet' });
  const approx = (font, s) => Number(/(\d+)px/.exec(font)[1]) * 0.62 * Array.from(s).length;
  for (const pick of allPicks()) {
    const r = recommendLadder(pick);
    const d = buildDeliverable(r);
    const m = card.buildShareCardModel(r, d);
    assert.equal(m.facts.find(([k]) => k === 'Budget range')[1], budget.find((o) => o.id === pick.budget).cardLabel);
    assert.ok(d.facts.some(([k, v]) => k === 'Budget range' && v === budget.find((o) => o.id === pick.budget).label), '준비서는 질문지 라벨 그대로');
    for (const measure of [fakeMeasure, approx]) {
      const texts = card.layoutShareCard(m, measure).ops.filter((op) => op.kind === 'text').map((op) => op.text);
      assert.ok(!texts.some((t) => t.includes('…')), `${JSON.stringify(pick)} ${JSON.stringify(m.facts)}`);
    }
  }
});

test('이어받기: 서버가 코드를 주면 server, 실패하면 local-fallback, 철회하면 같은 탭 기록을 지운다', async () => {
  const hp = buildHandoffPayload({ role: 'store', bottleneck: 'ad', mode: 'delegate', budget: 'mid' });
  const args = (extra) => ({ payload: hp.payload, allowedFields: hp.allowedFields, snapshotHash: hp.snapshotHash, sourceService: hp.sourceService,
    targetService: hp.targetService, purpose: hp.purpose, consentVersion: hp.consentVersion, idempotencyKey: 'bd_test_0001', ...extra });
  const storage = memStorage();
  const calls = [];
  const ok = await requestHandoff(args({ storage, fetchImpl: async (url, init) => { calls.push([url, JSON.parse(init.body)]); return { ok: true, status: 201,
    json: async () => ({ ok: true, handoffCode: 'SYNK-ABCD-EF23', withdrawToken: TOKEN, expiresAt: new Date(Date.now() + 7 * 86400_000).toISOString(), consentId: 'c' }) }; } }));
  assert.equal(ok.mode, 'server');
  // 서버 반환도 local-fallback, 같은 탭 기록과 같은 savedAt 칸을 갖는다
  assert.equal(ok.savedAt, JSON.parse(storage.getItem(HANDOFF_SESSION_KEY)).savedAt);
  assert.match(ok.savedAt, /^\d{4}-\d{2}-\d{2}T/);
  assert.equal(calls[0][0], 'https://workspace.synk.im/api/public/handoff');
  assert.equal(calls[0][1].consentAccepted, true);
  assert.equal(calls[0][1].consentVersion, '2026-12-07-v1');
  assert.ok(!/@|name|phone|email/i.test(JSON.stringify(calls[0][1].payload)));
  assert.equal(JSON.parse(storage.getItem(HANDOFF_SESSION_KEY)).code, 'SYNK-ABCD-EF23');
  const down = await requestHandoff(args({ storage: memStorage(), fetchImpl: async () => { throw new TypeError('offline'); } }));
  assert.equal(down.mode, 'local-fallback');
  assert.equal(down.localToken, localTokenOf(hp.snapshotHash));
  const w = await withdrawHandoff({ handoffCode: 'SYNK-ABCD-EF23', withdrawToken: TOKEN, storage,
    fetchImpl: async (url) => { calls.push([url]); return { ok: true, status: 200, json: async () => ({ ok: true, withdrawn: true }) }; } });
  assert.deepEqual(w, { localCleared: true, server: 'withdrawn' });
  assert.equal(calls.at(-1)[0], 'https://workspace.synk.im/api/public/handoff/withdraw');
  assert.equal(storage.getItem(HANDOFF_SESSION_KEY), null);
  const forbidden = await withdrawHandoff({ handoffCode: 'SYNK-ABCD-EF23', withdrawToken: TOKEN, storage, fetchImpl: async () => ({ ok: false, status: 403, json: async () => ({}) }) });
  assert.equal(forbidden.server, 'failed');
  // 같은 탭 저장소가 없으면(storage: null) 기록이 남지 않았다고 알린다
  const noStore = await requestHandoff(args({ storage: null, fetchImpl: async () => ({ ok: true, status: 201,
    json: async () => ({ ok: true, handoffCode: 'SYNK-ABCD-EF23', withdrawToken: TOKEN, expiresAt: new Date(Date.now() + 7 * 86400_000).toISOString(), consentId: 'c' }) }) }));
  assert.equal(noStore.mode, 'server');
  assert.equal(noStore.sessionSaved, false);
  const noStoreLocal = await requestHandoff(args({ storage: null, fetchImpl: async () => { throw new TypeError('offline'); } }));
  assert.equal(noStoreLocal.sessionSaved, false);
});

test('복구 철회: 404, 410, 400, 422만 already_gone이고 403, 408, 409는 서버 기록이 살아 있을 수 있어 failed', async () => {
  const pendingRecovery = { idempotencyKey: 'bd_test_0002', requestBody: { payload: {}, idempotencyKey: 'bd_test_0002' } };
  const run = (status) => withdrawHandoff({ pendingRecovery, storage: memStorage(), fetchImpl: async () => ({ ok: false, status, json: async () => ({}) }) });
  for (const status of [403, 408, 409]) assert.equal((await run(status)).server, 'failed', String(status));
  for (const status of [400, 404, 410, 422]) assert.equal((await run(status)).server, 'already_gone', String(status));
});

test('동의와 철회: 동의 체크는 저장도 복원도 하지 않고, 철회 뒤 답변과 코드가 모두 처음으로 돌아간다', () => {
  const pick = { role: 'solo', bottleneck: 'growth', mode: 'recommend', budget: 'undecided' };
  const saved = { pick, step: 3, screen: 'result', consent: true, nonce: 'abc', handoff: null, orphans: [] };
  const back = restoreState(saved);
  assert.equal(back.consent, false);
  assert.equal(back.screen, 'result');
  const s = makeStore(() => memStorage(), DATA.STORE_KEY);
  s.save({ ...back, consent: true });
  assert.equal(s.load().consent, false);
  const gone = withdrawnState({ ...back, orphans: [{ handoffCode: 'SYNK-ABCD-EF23', withdrawToken: TOKEN, expiresAt: '2099-01-01T00:00:00.000Z' }] });
  assert.deepEqual(gone.pick, freshState().pick);
  assert.equal(gone.handoff, null);
  assert.equal(gone.consent, false);
  assert.equal(gone.screen, 'pick');
  assert.equal(gone.orphans.length, 1);
  assert.notEqual(gone.nonce, '');
});

test('app.js: 문서 전체 복사 성공 분기 구조가 공개사본.mjs 주입 규칙과 맞고, 헤더는 영문 스튜디오와 한국어 전환을 둔다', async () => {
  const src = fs.readFileSync(path.join(HERE, 'app.js'), 'utf8').replaceAll('\r\n', '\n');
  assert.match(src, / {2}async function doCopy\(\) \{\n {4}const ok = await copyText\(d\.text\);\n {4}if \(ok\) \{/);
  assert.match(src, /h\('a', \{ class: 'top-link lang', href: COPY\.langHref, hreflang: COPY\.langCode, lang: COPY\.langCode \}, COPY\.langLink\)/);
  assert.deepEqual([DATA.COPY.homeHref, DATA.COPY.quoteHref], ['/en/', '/en/studio/']);
  assert.deepEqual([DATA.COPY.langHref, DATA.COPY.langCode, DATA.COPY.langLink], ['/diagnosis/', 'ko', '한국어']);
  const { 화면앱 } = await import('../../tools/사이트방문/공개사본.mjs');
  const copy = 화면앱('/en/diagnosis/', src);
  assert.equal(copy.split('./core-action.mjs').length, 2);
});

/** app.js에서 이름 붙은 함수 하나를 잘라 낸다(DOM 없이 상태 전이만 돌려 보려고) */
function cutFunction(src, head) {
  const start = src.indexOf(head);
  assert.ok(start >= 0, head);
  let depth = 0;
  for (let i = src.indexOf('{', start); i < src.length; i += 1) {
    if (src[i] === '{') depth += 1;
    else if (src[i] === '}' && --depth === 0) return src.slice(start, i + 1);
  }
  throw new Error(`닫히지 않은 함수: ${head}`);
}

test('app.js 안내 상태: 복사 뒤 철회는 진행 중 문구만 남기고, markUsed 뒤에는 옛 Copied 안내가 남지 않는다', async () => {
  const vm = await import('node:vm');
  const src = fs.readFileSync(path.join(HERE, 'app.js'), 'utf8');
  const code = `${cutFunction(src, 'async function withdraw(r, hp)')}\n${cutFunction(src, 'function markUsed()')}`;
  const seen = [];
  let release;
  const ctx = vm.createContext({
    COPY: DATA.COPY, FLOW: DATA.FLOW, busy: false, seq: 0, note: DATA.COPY.copied, withdrawMsg: DATA.COPY.withdrawn,
    state: { handoff: { mode: 'server', handoffCode: 'SYNK-ABCD-EF23', withdrawToken: TOKEN }, pick: {}, orphans: [] },
    recoveryOf: () => null, orphanOf: () => null, save: () => {}, sessionStore: () => null, handoffFetch: null,
    renderResult: (_x, focus) => seen.push({ focus, note: ctx.note, withdrawMsg: ctx.withdrawMsg }),
    withdrawHandoff: () => new Promise((res) => { release = res; }),
    newNonce: () => 'n2', addOrphan: (a) => a, dropOrphan: (a) => a, withdrawnState: (x) => x, wipeBrowserRecords: () => {}, renderPick: () => {},
  });
  vm.runInContext(`${code}\nglobalThis.__w = withdraw; globalThis.__m = markUsed;`, ctx);
  const pending = ctx.__w({}, {});
  assert.deepEqual(seen[0], { focus: 'handoff-status', note: DATA.COPY.withdrawing, withdrawMsg: '' });
  release({ server: 'failed', reason: 'network' });
  await pending;
  assert.equal(seen.at(-1).note, DATA.COPY.withdrawFailed);

  // 실패 화면의 진행 중 문구는 #handoff-status 한 곳만: busy일 때 .local-note에 withdrawing을 다시 쓰지 않는다
  const section = cutFunction(src, 'function handoffSection(');
  assert.equal(DATA.FLOW.singleStatus, true);
  assert.match(section, /busy && FLOW\.singleStatus \? null : h\('p', \{ class: 'local-note' \}, busy \? COPY\.withdrawing : COPY\.withdrawPending\)/);

  // 다음 화면으로 넘긴 뒤(bfcache로 돌아와도) 옛 복사 안내가 남지 않는다
  ctx.busy = false;
  ctx.note = DATA.COPY.copied;
  ctx.withdrawMsg = 'old';
  ctx.state = { handoff: { mode: 'server', handoffCode: 'SYNK-ABCD-EF23' }, consent: true, nonce: 'n1' };
  ctx.__m();
  assert.equal(ctx.note, '');
  assert.equal(ctx.withdrawMsg, '');
  assert.equal(ctx.state.handoff.used, true);
});

test('마케팅 결과의 광고 점검 링크: 주소는 COPY.auditHref 하나이고 영문 견적 화면의 #audit을 연다', () => {
  const src = fs.readFileSync(path.join(HERE, 'app.js'), 'utf8');
  assert.equal(DATA.COPY.auditHref, '/en/studio/fit/#audit');
  assert.ok(!src.includes('studio/fit/#audit'));
  assert.match(fs.readFileSync(path.join(ROOT, 'experiences/studio-fit-en/app.js'), 'utf8'), /id: 'audit'/);
  assert.match(src, /h\('a', \{ class: 'sub-link', href: COPY\.auditHref \}, `\$\{COPY\.auditLink\} →`\)/);
  assert.ok(!JSON.stringify(DATA).includes('Solio'));
});

test('동의 철회: 철회한 코드로 채운 한국어와 영문 견적 값만 두 저장소에서 지우고, 따로 작성한 견적은 남긴다', async () => {
  assert.equal(DATA.STUDIO_FIT_STORE_KEY, FIT_DATA.STORE_KEY);
  assert.equal(DATA.STUDIO_FIT_EN_STORE_KEY, FIT_EN_DATA.STORE_KEY);
  const vm = await import('node:vm');
  const { markRevoked, HANDOFF_REVOKED_KEY } = await import('./handoff-client.mjs');
  const src = fs.readFileSync(path.join(HERE, 'app.js'), 'utf8');
  const keys = Object.fromEntries(['HANDOFF_SESSION_KEY', 'STUDIO_FIT_STORE_KEY', 'STUDIO_FIT_EN_STORE_KEY', 'AI_HANDOFF_STORE_KEY', 'SOLIO_HANDOFF_STORE_KEY', 'STORE_KEY'].map((k) => [k, DATA[k]]));
  const fitKeys = [keys.STUDIO_FIT_STORE_KEY, keys.STUDIO_FIT_EN_STORE_KEY];
  /** 견적 두 열쇠에 fitValue를 넣고 철회한 뒤 두 저장소에 남은 열쇠 */
  const wipe = (fitValue, codes) => {
    const tab = memStorage(), local = memStorage();
    for (const s of [tab, local]) for (const k of Object.values(keys)) s.setItem(k, fitKeys.includes(k) ? fitValue : '{}');
    const ctx = vm.createContext({ ...keys, FLOW: DATA.FLOW, markRevoked, sessionStore: () => tab, localStore: () => local, store: { clear() {} }, state: { orphans: [] } });
    const fns = ['removeKey', 'removeFitStoreIfMatched', 'wipeBrowserRecords'].map((n) => cutFunction(src, `function ${n}(`)).join('\n');
    vm.runInContext(`${fns}\nwipeBrowserRecords(${codes ? JSON.stringify(codes) : ''});`, ctx);
    if (codes) assert.ok(local.m.has(HANDOFF_REVOKED_KEY));
    return [tab, local].map((s) => [...s.m.keys()].filter((k) => k !== HANDOFF_REVOKED_KEY));
  };
  const CODE = 'SYNK-ABCD-EF23', pick = { cat: 'app' };
  // 1. 철회한 코드(서버 코드, 임시 코드)로 채운 견적은 지운다
  assert.deepEqual(wipe(JSON.stringify({ pick, sourceHandoffCode: CODE }), [CODE]), [[], []]);
  assert.deepEqual(wipe(JSON.stringify({ pick, sourceHandoffCode: 'LOCAL-0A1B' }), [CODE, 'LOCAL-0A1B']), [[], []]);
  // 2. 손님이 직접 작성했거나 다른 코드로 채운 견적, 깨진 기록은 남긴다
  for (const v of [JSON.stringify({ pick }), JSON.stringify({ pick, sourceHandoffCode: 'SYNK-ZZZZ-ZZZZ' }), 'null', '{bad']) assert.deepEqual(wipe(v, [CODE]), [fitKeys, fitKeys], v);
  assert.deepEqual(wipe(JSON.stringify({ pick, sourceHandoffCode: CODE })), [fitKeys, fitKeys], '철회 코드가 없으면 남긴다');
});

test('index.html: canonical, hreflang 셋, og:url, 방문 측정 1회, JSON-LD(WebApplication + Organization, inLanguage en)', () => {
  const html = fs.readFileSync(path.join(HERE, 'index.html'), 'utf8');
  assert.match(html, /<html lang="en">/);
  assert.match(html, /<link rel="canonical" href="https:\/\/synk\.im\/en\/diagnosis\/">/);
  assert.match(html, /<link rel="alternate" hreflang="ko" href="https:\/\/synk\.im\/diagnosis\/">/);
  assert.match(html, /<link rel="alternate" hreflang="en" href="https:\/\/synk\.im\/en\/diagnosis\/">/);
  assert.match(html, /<link rel="alternate" hreflang="x-default" href="https:\/\/synk\.im\/diagnosis\/">/);
  assert.match(html, /<meta property="og:url" content="https:\/\/synk\.im\/en\/diagnosis\/">/);
  assert.equal((html.match(/<script type="module" src="\/assets\/v10\/visit-count\.js\?v=37cff7e301e4"><\/script>/g) || []).length, 1);
  const ld = JSON.parse(html.match(/<script type="application\/ld\+json">\s*([\s\S]*?)\s*<\/script>/)[1]);
  const types = ld['@graph'].map((x) => x['@type']);
  assert.deepEqual(types, ['Organization', 'WebApplication']);
  assert.equal(ld['@graph'][1].inLanguage, 'en');
  assert.equal(ld['@graph'][1].url, 'https://synk.im/en/diagnosis/');
  const ko = fs.readFileSync(path.join(ROOT, 'experiences/boss-diagnosis/index.html'), 'utf8');
  assert.match(ko, /<link rel="alternate" hreflang="en" href="https:\/\/synk\.im\/en\/diagnosis\/">/);
  assert.match(ko, /href="\/en\/diagnosis\/" hreflang="en" lang="en">EN<\/a>/);
});
