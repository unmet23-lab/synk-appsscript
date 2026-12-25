// 영문 60초 광고 견적 진단(/en/studio/fit/) 시험. node --test experiences/studio-fit-en/core.test.mjs
// 한국어 화면과 결정표 전수 대조, 진단 인계 256조합, 1회 소비와 철회, 영문 진단서, 결과 카드, 화면 글 금지 문자를 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as EN from './core.mjs';
import * as DATA from './data.mjs';
import * as AUDIT from './audit.mjs';
import * as HAND from './handoff.mjs';
import * as CARD from './share-card.mjs';
import * as KO from '../studio-fit/core.mjs';
import * as KO_DATA from '../studio-fit/data.mjs';
import * as KO_HAND from '../studio-fit/handoff.mjs';
import * as DIAG from '../boss-diagnosis-en/core.mjs';
import * as DIAG_DATA from '../boss-diagnosis-en/data.mjs';

const HERE = import.meta.dirname;
const read = (f) => fs.readFileSync(path.join(HERE, f), 'utf8').replaceAll('\r\n', '\n');
const ids = (list) => list.map((x) => x.id);
const { CATEGORIES, INDUSTRIES, PLACES, BUDGETS, FEELS, COPY } = DATA;
/** 대외 글 금지: 가운뎃점, 줄표, 외부 AI 도구 이름 */
const BANNED = /[·—–]|\b(Claude|GPT|Gemini|ChatGPT|Seedance|Suno|ElevenLabs|OpenAI|Anthropic|Midjourney|HappyWan)\b/i;
const CODE = 'SYNK-ABCD-EF23';

function combos() {
  const out = [];
  for (const cat of ids(CATEGORIES)) for (const place of ids(PLACES)) for (const budget of ids(BUDGETS)) out.push({ cat, place, budget });
  return out;
}
function fullPicks() {
  return combos().flatMap((c) => ids(FEELS).flatMap((feel) => (c.cat === 'product' ? ids(INDUSTRIES) : ['etc']).map((ind) => ({ ...c, ind, feel }))));
}
function strings(v, out = []) {
  if (typeof v === 'string') out.push(v);
  else if (Array.isArray(v)) v.forEach((x) => strings(x, out));
  else if (v && typeof v === 'object') Object.values(v).forEach((x) => strings(x, out));
  return out;
}
function memStorage(init = {}) {
  const m = new Map(Object.entries(init));
  return { m, getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: (k) => { m.delete(k); } };
}
const fakeFetch = (status, json, calls = []) => async (url, init) => {
  calls.push({ url, init, body: JSON.parse(init.body) });
  return { ok: status >= 200 && status < 300, status, json: async () => json };
};

test('96조합 전부 decide와 recommend의 주 추천, 대안, 안내가 한국어 화면과 같다', () => {
  for (const k of ['CATEGORIES', 'INDUSTRIES', 'PLACES', 'BUDGETS', 'FEELS']) assert.deepEqual(ids(DATA[k]), ids(KO_DATA[k]), k);
  assert.deepEqual(DATA.LEGACY_BUDGETS, KO_DATA.LEGACY_BUDGETS);
  const all = combos();
  assert.equal(all.length, 96);
  const noticeKey = (data, text) => Object.keys(data.NOTICES).find((k) => data.NOTICES[k] === text);
  for (const pick of all) {
    const tag = JSON.stringify(pick);
    assert.deepEqual(EN.decide(pick), KO.decide(pick), tag);
    const a = EN.recommend(pick), b = KO.recommend(pick);
    assert.deepEqual([a.main.code, a.alt.code, a.notices], [b.main.code, b.alt.code, b.notices], tag);
    const en = EN.resultOf({ ...pick, feel: 'ask' }), ko = KO.resultOf({ ...pick, feel: 'ask' });
    assert.deepEqual(en.notices.map((n) => noticeKey(DATA, n)), ko.notices.map((n) => noticeKey(KO_DATA, n)), tag);
    assert.equal(EN.isDimBudget(pick.cat, pick.budget), KO.isDimBudget(pick.cat, pick.budget));
  }
  assert.equal(EN.recommend({ cat: 'product', place: 'short' }), null);
  assert.equal(EN.resultOf({ cat: 'product', place: 'short', budget: 'b29' }), null);
  assert.equal(EN.cleanPick({ budget: 'b89' }).budget, 'b59');
});

test('정가 다섯 가지 숫자가 한국어 화면과 같다', () => {
  const won = (t) => Number(/([\d.]+)만원/.exec(t)[1]) * 10000;
  for (const code of Object.keys(KO_DATA.PRODUCTS)) {
    assert.equal(Number(DATA.PRODUCTS[code].price.replace(/[^\d]/g, '')), Math.round(won(KO_DATA.PRODUCTS[code].price)), code);
  }
  for (const [i, b] of BUDGETS.entries()) {
    if (b.id !== 'unknown') assert.equal(Number(b.label.replace(/[^\d]/g, '')), Math.round(won(KO_DATA.BUDGETS[i].label)), b.id);
  }
  // 60초 영상 세 편으로 읽히지 않게 이름에 30초 세 편이라고 적는다
  assert.match(DATA.PRODUCTS.p60.name, /60s .* Three 30s/);
});

test('이유 문장: 예산 때문에 15초가 먼저 나오면 확정 틀을 쓰고, 가리키는 대안이 실제 대안과 같다', () => {
  let short = 0;
  for (const pick of combos()) {
    const r = EN.resultOf({ ...pick, feel: 'ask' });
    assert.ok(r.reason && !/undefined|null/.test(r.reason), JSON.stringify(pick));
    if (pick.budget === 'b29' && pick.place !== 'short') {
      short += 1;
      const tail = DATA.BUDGET_SHORT_TAILS[pick.place][r.alt.code];
      assert.equal(r.reason, `To fit your selected budget, we recommend starting light with a 15-second vertical ad focused on ${DATA.BUDGET_SHORT_TARGETS[pick.cat]}. ${tail}`);
      if (/the alternative/.test(tail)) assert.ok(tail.includes(r.alt.name), tail);
    }
  }
  assert.equal(short, 12);
  assert.equal(EN.resultOf({ cat: 'space', place: 'short', budget: 'b99', feel: 'fun' }).reason, DATA.REASONS.photoOnly);
});

test('준비 메모: 모든 조합에서 같은 줄 차례, 사진 구성에는 영상 지시(first 3 second)가 없다', () => {
  const r = EN.resultOf({ cat: 'product', ind: 'food', place: 'short', budget: 'b29', feel: 'hook' });
  assert.equal(EN.memoOf(r), [
    'Ad Brief',
    'Ad focus: Product Ad (Food and Supplements)',
    'Primary channel: Short-Form 9:16',
    'Budget range: KRW 290,000+',
    'Recommended package: 15s Vertical Ad',
    'Starting list price: KRW 290,000+ (Alternative: 5 Product Ad Photos, KRW 99,000+)',
    'Suggested direction: First-3-second visual impact flow (Brief tone: Instant impact)',
    'Prep checklist:',
    '1. Real product photos (front, side, and back in bright light)',
    '2. Original logo file (high-resolution transparent image)',
    '3. One key product summary line and store or product URL',
    'Request form: https://workspace.synk.im/pulse-app/?start=request&lang=en',
  ].join('\n'));
  assert.ok(r.warnings.includes(DATA.WARNINGS.food));
  for (const pick of fullPicks()) {
    const x = EN.resultOf(pick), memo = EN.memoOf(x);
    assert.equal(memo.split('\n').length, 12);
    assert.ok(!BANNED.test(memo) && !/[가-힣]/.test(memo) && !/undefined|null/.test(memo), memo);
    assert.equal(x.warnings.includes(DATA.WARNINGS.food), pick.cat === 'product' && pick.ind === 'food');
    if (x.main.code === 'photo') assert.ok(!/first-3-second|very first frame/i.test(x.direction + x.displayDirection) || pick.feel !== 'hook');
  }
});

test('의뢰서 주소: 고른 값 4종(fit_*)이 전 조합에서 한국어 화면과 같고, 손님이 적은 글은 주소에 절대 싣지 않는다', () => {
  const audit = { productName: 'SECRETNAME', summary: 'SECRETSUM', hooks: [{ type: 'empathy', line: 'SECRETHOOK' }] };
  const allowed = ['start', 'lang', 'fit_kind', 'fit_group', 'fit_channel', 'fit_pkg', 'fit_win'];
  for (const pick of fullPicks()) {
    const href = EN.requestUrlOf(EN.resultOf(pick), audit);
    assert.equal(href, EN.requestUrlOf(EN.resultOf(pick)), '둘째 인자를 받아도 무시한다');
    assert.ok(!/SECRET|fit_name|fit_note/.test(href), href);
    const en = new URL(href), ko = new URL(KO.requestUrlOf(KO.resultOf(pick)));
    assert.ok([...en.searchParams.keys()].every((k) => allowed.includes(k)), href);
    assert.equal(en.searchParams.get('lang'), 'en');
    en.searchParams.delete('lang');
    assert.deepEqual([...en.searchParams], [...ko.searchParams], JSON.stringify(pick));
    assert.equal(en.origin + en.pathname, ko.origin + ko.pathname);
  }
});

test('영문 진단 256조합: fitPickOf 값을 이 화면이 그대로 받아 진단 준비서와 같은 구성을 추천한다', () => {
  const [a, b, c, d] = DIAG_DATA.QUESTIONS.map((q) => ids(q.list));
  let n = 0;
  for (const role of a) for (const bottleneck of b) for (const mode of c) for (const budget of d) {
    const pick = { role, bottleneck, mode, budget }, fit = DIAG.fitPickOf(pick), plan = DIAG.marketingPlan(pick), r = EN.recommend(fit);
    assert.deepEqual([r.main.code, r.alt.code], [plan.main.code, plan.alt.code], JSON.stringify(pick));
    assert.deepEqual(HAND.fitPickOf(pick), fit);
    assert.deepEqual(HAND.fitPickOf(pick), KO_HAND.fitPickOf(pick));
    assert.deepEqual([r.main, r.alt].map((x) => x.price.replace(/[^\d]/g, '')), [plan.main, plan.alt].map((x) => x.price.replace(/[^\d]/g, '')));
    n += 1;
  }
  assert.equal(n, 256);
  assert.equal(DIAG_DATA.HANDOFF_TARGETS.marketing, '/en/studio/fit/');
  assert.equal(DIAG_DATA.STUDIO_FIT_EN_STORE_KEY, DATA.STORE_KEY);
});

test('저장: 한국어 화면과 열쇠가 다르고, 막힌 저장소에서도 메모리로 이어 간다', () => {
  assert.equal(DATA.STORE_KEY, 'synk.studioFitEn.v1');
  assert.notEqual(DATA.STORE_KEY, KO_DATA.STORE_KEY);
  const tab = memStorage();
  const pick = EN.cleanPick({ cat: 'app', place: 'wide', budget: 'b59', feel: 'fun' });
  EN.makeStore(() => tab).save({ pick, screen: 'result', sourceHandoffCode: CODE });
  assert.deepEqual([...tab.m.keys()], [DATA.STORE_KEY]);
  assert.deepEqual(EN.makeStore(() => tab).load(), { pick, screen: 'result', sourceHandoffCode: CODE });
  tab.setItem(DATA.STORE_KEY, JSON.stringify({ pick: { cat: 'app', feel: 'x' }, screen: 'result', sourceHandoffCode: 'bad' }));
  assert.deepEqual(EN.makeStore(() => tab).load(), { pick: EN.cleanPick({ cat: 'app' }), screen: 'pick' });
  tab.setItem(DATA.STORE_KEY, '{bad');
  assert.equal(EN.makeStore(() => tab).load().screen, 'pick');
  const blocked = EN.makeStore(() => { throw new Error('blocked'); });
  assert.equal(blocked.ok, false);
  blocked.save({ pick, screen: 'result' });
  assert.equal(blocked.load().screen, 'result');
});

/* ── 진단 인계 ── */

test('인계 상수: 서버 주소, 철회 기록, 같은 탭 기록 이름이 한국어 화면과 같고 돌아갈 진단만 영문이다', () => {
  assert.equal(HAND.HANDOFF_REDEEM_URL, 'https://workspace.synk.im/api/public/handoff/redeem');
  for (const k of ['HANDOFF_REDEEM_URL', 'HANDOFF_REVOKED_KEY', 'DIAGNOSIS_HANDOFF_KEY', 'HANDOFF_TARGET', 'FIT_CAT', 'FIT_PLACE', 'FIT_BUDGET', 'FIT_BUDGET_BY_ROLE', 'SETTLED_STATUSES']) {
    assert.deepEqual(HAND[k], KO_HAND[k], k);
  }
  assert.deepEqual(HAND.EMPTY_STATUSES, [...KO_HAND.EMPTY_STATUSES, 'rate-limited'], '영문 화면만 429 안내를 따로 둔다');
  assert.equal(HAND.DIAGNOSIS_URL, '/en/diagnosis/');
  for (const k of HAND.EMPTY_STATUSES) assert.ok(DATA.HANDOFF_NOTES[k], k);
});

test('인계: SYNK 코드는 서버에서 1회 꺼내고, 409와 410은 같은 탭 기록이 있어도 채우지 않으며, 끊기면 다시 시도할 수 있게 남긴다', async () => {
  const rec = () => memStorage({ [HAND.DIAGNOSIS_HANDOFF_KEY]: JSON.stringify({ code: CODE, savedAt: new Date().toISOString(), fit: { cat: 'brand', place: 'wide', budget: 'b250' } }) });
  const calls = [];
  const tab = rec();
  const ok = await HAND.redeemDiagnosisHandoff({ hash: `#handoff=${CODE}`, storage: tab, fetchImpl: fakeFetch(200, { ok: true, payload: { role: 'store', bottleneck: 'ad', budget: 'mid' } }, calls) });
  assert.deepEqual([ok.status, ok.settled, ok.pick], ['redeemed', true, { cat: 'space', place: 'short', budget: 'b29' }]);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, HAND.HANDOFF_REDEEM_URL);
  assert.deepEqual(calls[0].body, { handoffCode: CODE, targetService: 'studio-fit' });
  assert.deepEqual([calls[0].init.credentials, calls[0].init.referrerPolicy], ['omit', 'no-referrer']);
  assert.equal(tab.m.size, 0);
  for (const [status, want] of [[409, 'consumed'], [410, 'gone'], [400, 'rejected']]) {
    const t = rec();
    const out = await HAND.redeemDiagnosisHandoff({ hash: `#handoff=${CODE}`, storage: t, fetchImpl: fakeFetch(status, {}) });
    assert.deepEqual([out.status, out.settled, out.pick, t.m.size], [want, true, {}, 0], String(status));
  }
  for (const fetchImpl of [fakeFetch(503, {}), async () => { throw new TypeError('offline'); }, null]) {
    const t = rec();
    const out = await HAND.redeemDiagnosisHandoff({ hash: `#handoff=${CODE}`, storage: t, fetchImpl });
    assert.deepEqual([out.status, out.settled, out.pick, t.m.size], ['network-error', false, {}, 1]);
  }
  assert.equal(await HAND.redeemDiagnosisHandoff({ search: '?utm_source=x' }), null);
});

test('인계: 429는 전용 안내(rate-limited)로 알리고, 코드가 살아 있으니 같은 탭 기록과 주소를 남긴다', async () => {
  const t = memStorage({ [HAND.DIAGNOSIS_HANDOFF_KEY]: JSON.stringify({ code: CODE }) });
  const out = await HAND.redeemDiagnosisHandoff({ hash: `#handoff=${CODE}`, storage: t, fetchImpl: fakeFetch(429, {}) });
  assert.deepEqual([out.status, out.settled, out.pick, t.m.size], ['rate-limited', false, {}, 1]);
  assert.equal(DATA.HANDOFF_NOTES['rate-limited'], 'Too many requests right now. Wait a moment and refresh this page to try again.');
});

test('인계: LOCAL 코드는 서버에 묻지 않고 한 번만 쓰며, 철회된 코드는 서버에 묻지 않고 막는다', async () => {
  const local = 'LOCAL-0A1B2C';
  const tab = memStorage({ [HAND.DIAGNOSIS_HANDOFF_KEY]: JSON.stringify({ code: local, savedAt: new Date().toISOString(), fit: { cat: 'product', place: 'multi', budget: 'b149' } }) });
  const calls = [];
  const go = (extra = {}) => HAND.redeemDiagnosisHandoff({ hash: `#handoff=${local}`, storage: tab, fetchImpl: fakeFetch(200, {}, calls), ...extra });
  const first = await go();
  assert.deepEqual([first.status, first.pick], ['local', { cat: 'product', place: 'multi', budget: 'b149' }]);
  assert.equal((await go()).status, 'local-missing');
  const revoked = memStorage({ [HAND.HANDOFF_REVOKED_KEY]: JSON.stringify([{ code: CODE, at: new Date().toISOString() }]) });
  const out = await HAND.redeemDiagnosisHandoff({ hash: `#handoff=${CODE}`, storage: memStorage(), revokedStorage: revoked, fetchImpl: fakeFetch(200, {}, calls) });
  assert.equal(out.status, 'gone');
  assert.equal(calls.length, 0);
  assert.equal(HAND.handoffRevoked({ sourceHandoffCode: CODE }, revoked), true);
  assert.equal(HAND.handoffRevoked({ sourceHandoffCode: 'SYNK-ZZZZ-ZZZZ' }, revoked), false);
  assert.equal(HAND.handoffRevoked({}, revoked), false);
});

test('주소 정리: 인계 칸만 지우고 utm_*와 #audit은 남긴다', () => {
  const pathname = '/en/studio/fit/';
  assert.equal(HAND.cleanHandoffUrl({ pathname, search: '?utm_source=ig&utm_campaign=w4', hash: `#handoff=${CODE}` }), `${pathname}?utm_source=ig&utm_campaign=w4`);
  assert.equal(HAND.cleanHandoffUrl({ pathname, search: '?from=diagnosis&cat=space&utm_medium=a%20b', hash: '' }), `${pathname}?utm_medium=a%20b`);
  assert.equal(HAND.cleanHandoffUrl({ pathname, search: '?cat=keep', hash: `#handoff=${CODE}&audit` }), `${pathname}?cat=keep#audit`);
});

/* ── 영문 1장 광고 진단서 ── */

const PICK = {
  beauty: { cat: 'product', ind: 'beauty' }, food: { cat: 'product', ind: 'food' }, living: { cat: 'product', ind: 'living' },
  etc: { cat: 'product', ind: 'etc' }, app: { cat: 'app' }, place: { cat: 'space' }, brand: { cat: 'brand' },
};
const wordsOf = (pick, productText, productName = 'Daily Item') => AUDIT.buildAudit({ productName, productText }, pick).risks.map((r) => r.word);

test('진단서 주의 표현: 공통과 업종별 영문 표현을 모두 찾는다', () => {
  const cases = [
    ['brand', ['No.1 choice', '#1 choice', 'number one choice', 'The best choice'], 'No.1 or best'],
    ['brand', ["The world's first design"], 'World\'s first'],
    ['brand', ['100% satisfaction'], '100%'],
    ['brand', ['Results guaranteed'], 'Guaranteed'],
    ['brand', ['Zero side effects', 'No side effects'], 'Zero side effects'],
    ['beauty', ['It can cure dry skin', 'Treats wrinkles', 'Heals overnight'], 'Cure, treat, or heal'],
    ['beauty', ['Regenerate cells', 'Regenerates your skin cells'], 'Regenerate cells'],
    ['beauty', ['For acne', 'For eczema'], 'Skin condition names'],
    ['beauty', ['Dermatologist recommended'], 'Dermatologist recommended'],
    ['food', ['Helps prevent disease', 'Prevents heart disease'], 'Prevent disease'],
    ['food', ['It can cure fatigue'], 'Cure'],
    ['food', ['Fast weight loss', 'Lose weight now'], 'Weight loss'],
    ['food', ['Burn fat faster', 'Burns belly fat'], 'Burn fat'],
    ['food', ['Daily detox tea'], 'Detox'],
    ['food', ['Doctor recommended'], 'Doctor recommended'],
    ['living', ['99.9% antibacterial', 'Antibacterial surface'], '99.9% antibacterial'],
    ['living', ['Non-toxic coating'], 'Non-toxic'],
    ['living', ['Eco-friendly box'], 'Eco-friendly'],
    ['app', ['Guaranteed profit'], 'Guaranteed profit'],
    ['app', ['Free forever'], 'Free forever'],
    ['app', ['The #1 app'], '#1 app'],
    ['place', ['The original noodle house'], 'Original'],
    ['place', ['#1 restaurant in town'], '#1 restaurant'],
    ['place', ['Michelin dinner'], 'Michelin'],
    ['brand', ['Industry #1'], 'Industry #1'],
    ['brand', ['Officially certified'], 'Officially certified'],
  ];
  for (const [kind, texts, word] of cases) for (const t of texts) assert.ok(wordsOf(PICK[kind], t).includes(word), `${kind}: ${t}`);
  // Other 제품이 옷이나 가방이면 패션 규칙으로 본다
  assert.ok(wordsOf(PICK.etc, 'A handbag. Luxury replica quality.').includes('Luxury replica'));
  assert.ok(wordsOf(PICK.etc, 'Lowest price jacket').includes('Lowest price'));
});

test('진단서 주의 표현: 흔한 평범한 말과 보충제 고지를 잘못 잡지 않고, 같은 낱말을 두 번 세지 않는다', () => {
  for (const [kind, t] of [
    ['brand', 'Best before Dec 2027. Founded in 2011. Step 10 of 12.'], ['beauty', 'A secure pump for your manicure table.'],
    ['food', 'Dry-cured ham and a sweet treat.'], ['food', 'This product is not intended to diagnose, treat, cure, or prevent any disease.'],
    ['living', 'A 1990 classic lamp.'], ['brand', 'Pick #12 or No. 10 today.'],
  ]) assert.deepEqual(wordsOf(PICK[kind], t), [], t);
  assert.deepEqual(wordsOf(PICK.app, 'Guaranteed profit. The #1 app.'), ['Guaranteed profit', '#1 app']);
  assert.ok(wordsOf(PICK.beauty, 'Best no.1 cure for acne. Guaranteed 100%. Zero side effects. Regenerates cells. World first. Dermatologist approved.').length <= 5);
});

const auditOf = (pick, productText) => AUDIT.buildAudit({ productName: 'Daily Item', productText }, pick);
const ownStrengths = (pick, productText) => auditOf(pick, productText).strengths.filter((s) => productText.includes(s));

test('진단서 고지: 표준 고지 절만 빼서, but 뒤의 효능 주장은 잡고 고지 토막은 강점과 훅에 나오지 않는다', () => {
  assert.deepEqual(wordsOf(PICK.food, 'Not intended to replace exercise, but it helps you lose weight.'), ['Weight loss']);
  assert.deepEqual(wordsOf(PICK.food, 'Not intended to treat any disease, but it helps you lose weight.'), ['Weight loss']);
  assert.deepEqual(wordsOf(PICK.food, 'Not intended to cure any disease; burns fat.'), ['Burn fat']);
  for (const t of [
    'This daily supplement is not intended to diagnose, treat, cure, or prevent any disease.',
    'This daily supplement is\nnot intended to diagnose, treat, cure, or prevent any disease.',
    'This product is not intended to diagnose, treat, cure, or prevent any disease. Baked fresh every morning.',
  ]) {
    const a = auditOf(PICK.food, t), out = JSON.stringify([a.strengths, a.hooks]);
    assert.deepEqual(a.risks, [], t);
    assert.ok(!/supplement is|product is|intended/i.test(out), out);
  }
  assert.deepEqual(ownStrengths(PICK.food, 'This product is not intended to diagnose any disease. Baked fresh every morning.'), ['Baked fresh every morning.']);
});

test('진단서 항균 수치: 재질 비율 99%는 잡지 않고 강점이 되며, 항균 맥락의 수치만 잡는다', () => {
  const t = 'Made from 99% recycled plastic.';
  assert.deepEqual(wordsOf(PICK.living, t), []);
  assert.deepEqual(ownStrengths(PICK.living, t), [t]);
  for (const x of ['99.9% antibacterial spray', 'kills 99.9% of germs', '99% germ removal', '99.9% of bacteria', 'Antibacterial surface']) assert.deepEqual(wordsOf(PICK.living, x), ['99.9% antibacterial'], x);
});

test('진단서 강점: 사용상 주의와 보관 문구, 근거 없는 긴 문장은 강점으로 내지 않는다', () => {
  for (const t of ['Keep out of reach of children.', 'For external use only, 50ml daily.', 'Store in a cool, dry place for 30 days.', 'Avoid contact with eyes when using daily.',
    'Discontinue use if the 2 day rash stays.', 'Do not exceed 2 tablets daily.', 'Consult your doctor before daily use.', 'We are a company located in the city.']) {
    assert.deepEqual(ownStrengths(PICK.beauty, t), [], t);
  }
});

test('진단서 항균 수치(GA1·GA6·CA1·CA5): 세균 맥락이 같은 절에 있을 때만 잡고, 얼룩·털·재질 99%는 통과한다', () => {
  for (const t of ['Made from 99% recycled plastic.', 'Removes 99% of stains.', 'Removes 99% of pet hair.']) assert.deepEqual(wordsOf(PICK.living, t), [], t);
  for (const t of ['99.9% antimicrobial coating.', '99.9% effective against bacteria.', '99% germ removal.', 'Kills 99.9% of germs.', '99.9% antibacterial spray.', 'Sterilizes 99% of kitchen tools.']) {
    assert.deepEqual(wordsOf(PICK.living, t), ['99.9% antibacterial'], t);
  }
});

test('진단서 고지 절 경계(GA2·GA4·GA5): 일반 부정절까지 벗기되 접속사 뒤 새 주장에서 멈춘다', () => {
  const t = 'This product is not intended to diagnose, treat, cure, or prevent any disease. Baked fresh every morning with whole wheat.';
  const a = auditOf(PICK.food, t);
  assert.deepEqual(a.risks, []);
  assert.deepEqual(ownStrengths(PICK.food, t), ['Baked fresh every morning with whole wheat.']);
  assert.ok(!/intended|product is/i.test(JSON.stringify([a.strengths, a.hooks])));
  assert.deepEqual(wordsOf(PICK.food, 'This protein shake is not intended to help you burn fat.'), []);
  assert.deepEqual(wordsOf(PICK.food, 'Not intended to replace exercise, but it helps you lose weight.'), ['Weight loss']);
  assert.deepEqual(wordsOf(PICK.food, 'Not intended to treat any disease and it helps you lose weight.'), ['Weight loss']);
});

test('진단서 강점(GA7): 보관·주의 명령문은 강점과 훅 자막으로 고르지 않는다', () => {
  for (const t of ['Keep out of reach of children.', 'Store below 25°C in a dry place.', 'Keep refrigerated after opening.', 'Store at room temperature for 3 days.',
    'Warning: 2 capsules daily max.', 'Directions: mix 30g with water daily.', 'Refrigerate after opening for 7 days.', 'Keep away from heat for 2 hours.']) {
    for (const pick of [PICK.food, PICK.beauty, PICK.living]) {
      const a = auditOf(pick, t);
      assert.deepEqual(ownStrengths(pick, t), [], t);
      assert.ok(!a.hooks[1].line.includes('caption it'), a.hooks[1].line);
    }
  }
});

test('진단서 훅 자막: 물음표, 줄임표, 느낌표 뒤에 마침표를 덧찍지 않는다', () => {
  for (const [t, want] of [
    ['Want smooth skin every morning?', '"Want smooth skin every morning?"'], ['Freshly roasted...', '"Freshly roasted."'], ['Freshly roasted\u2026', '"Freshly roasted."'],
    ['Freshly roasted!', '"Freshly roasted."'], ['Freshly roasted', '"Freshly roasted."'],
  ]) {
    const line = auditOf(PICK.beauty, t).hooks[1].line;
    assert.ok(line.endsWith(`then caption it ${want}`), line);
  }
});

test('설계 검토 회귀: 단수 virus, 세미콜론 절 경계, 고지 뒤 , and 새 절, Keep in 보관, 따옴표 자막', () => {
  assert.deepEqual(wordsOf(PICK.living, 'Kills 99.9% of the flu virus.'), ['99.9% antibacterial']);
  assert.deepEqual(wordsOf(PICK.living, 'Removes 99% of stains; bacteria were not tested.'), []);
  assert.ok(wordsOf(PICK.food, 'Not intended to replace exercise, and the formula burns fat.').includes('Burn fat'));
  assert.deepEqual(wordsOf(PICK.food, 'This product is not intended to diagnose, treat, cure, or prevent any disease.'), []);
  assert.deepEqual(wordsOf(PICK.food, 'This protein shake is not intended to help you burn fat.'), []);
  const keep = 'Keep in a cool, dry place below 25°C.';
  for (const pick of [PICK.food, PICK.beauty, PICK.living]) {
    assert.deepEqual(ownStrengths(pick, keep), [], keep);
    assert.ok(!auditOf(pick, keep).hooks[1].line.includes('caption it'), keep);
  }
  const line = auditOf(PICK.beauty, '"Light enough for daily use?"').hooks[1].line;
  assert.ok(line.endsWith('then caption it "Light enough for daily use?"'), line);
  assert.ok(!/""|\?"\./.test(line), line);
});

test('진단서 업종: 포장 단위 bag은 패션이 아니고, 들고 다니는 가방 이름만 패션으로 본다', () => {
  const pick = { cat: 'product', ind: 'etc' };
  assert.equal(AUDIT.auditIndustryOf(pick, 'Morning Oat Cookies\n120g per bag, lightly sweetened.'), 'brand');
  const full = { ...pick, place: 'wide', budget: 'b59', feel: FEELS[0].id };
  assert.equal(AUDIT.buildAudit({ productName: 'Morning Oat Cookies', productText: '120g per bag, lightly sweetened.' }, full).industry, 'brand');
  for (const t of ['handbag', 'Canvas tote bags', 'shoulder bag', 'crossbody bag', 'backpacks', 'purse', 'leather wallet']) assert.equal(AUDIT.auditIndustryOf(pick, t), 'fashion', t);
});

test('진단서: 손님 글에서 강점을 뽑고 모자라면 업종 기본 강점으로 셋을 채우며, 훅 세 갈래에 제품 이름이 들어간다', () => {
  const text = 'Baked fresh every morning with Korean whole wheat.\n120g per bag, lightly sweetened.\nBest cookie in the world.\nhi';
  const a = AUDIT.buildAudit({ productName: 'Morning Oat Cookies', productText: text }, PICK.food);
  assert.equal(a.strengths.length, 3);
  assert.ok(a.strengths.slice(0, 2).includes('Baked fresh every morning with Korean whole wheat.'));
  assert.ok(a.strengths.slice(0, 2).includes('120g per bag, lightly sweetened.'));
  assert.ok(!a.strengths.some((s) => /Best cookie/.test(s)), '주의 표현이 든 문장은 강점으로 내지 않는다');
  assert.deepEqual(a.hooks.map((x) => AUDIT.HOOK_LABELS[x.type]), ['Empathy Hook', 'Visual Impact Hook', 'Curiosity Twist Hook']);
  assert.ok(a.hooks[0].line.includes('Morning Oat Cookies') && a.hooks[2].line.includes('Morning Oat Cookies'));
  assert.deepEqual(AUDIT.buildAudit({ productName: 'Morning Oat Cookies', productText: text }, PICK.food), a, '같은 입력이면 같은 결과');
  for (const [kind, pick] of Object.entries(PICK)) {
    const base = AUDIT.buildAudit({ productName: 'Item', productText: 'abc' }, pick);
    assert.equal(new Set(base.strengths).size, 3, kind);
    assert.equal(base.hooks.length, 3);
    assert.ok(AUDIT.AUDIT_INDUSTRIES.includes(base.industry));
    const out = AUDIT.auditText(base);
    assert.ok(!BANNED.test(out) && !/[가-힣]/.test(out) && !/undefined|null/.test(out), out);
    assert.ok(out.endsWith(AUDIT.AUDIT_DISCLAIMER));
  }
  const r = EN.resultOf({ ...PICK.food, place: 'short', budget: 'b29', feel: 'ask' });
  assert.equal(EN.auditRequestText(a, r), `${AUDIT.auditText(a)}\n\n${EN.memoOf(r)}`);
});

test('진단서 칸: 이름과 설명만 받고(이메일, 주소 없음), 갈래나 업종이 바뀌면 만든 진단서를 지운다', () => {
  assert.deepEqual(Object.keys(AUDIT.freshAuditState().draft), ['productName', 'productText']);
  assert.equal(AUDIT.checkAuditForm({ productName: ' ', productText: 'x' }).field, 'productName');
  assert.equal(AUDIT.checkAuditForm({ productName: 'x', productText: '\n' }).field, 'productText');
  assert.deepEqual(AUDIT.checkAuditForm({ productName: ' A  B ', productText: 'one\r\ntwo', email: 'a@b.co' }), { ok: true, form: { productName: 'A B', productText: 'one\ntwo' } });
  const state = { draft: { productName: 'A', productText: 'B' }, result: {}, error: {} };
  assert.deepEqual(AUDIT.auditAfterPick(state, PICK.food, PICK.beauty), { audit: { draft: state.draft, result: null, error: null }, reset: true });
  assert.equal(AUDIT.auditAfterPick(state, PICK.food, { ...PICK.food, place: 'wide' }).audit, state);
});

test('문의 메일: 긴 글, 한글, 이모지, 짝 잃은 글자가 있어도 주소 전체가 1,800자 안이고 줄였다고 밝힌다', () => {
  const r = EN.resultOf({ cat: 'product', ind: 'food', place: 'photo', budget: 'b250', feel: 'story' });
  const risky = 'Best no.1. 100% guaranteed. Weight loss. Detox. Doctor recommended. Burn fat.';
  for (const [name, text] of [
    ['Tea', 'Fresh leaves daily.'], ['Tea', `${risky}\n${'Fresh organic leaves picked every single morning by hand. '.repeat(60)}`],
    ['국산 통밀 쿠키'.repeat(9), '매일 아침 굽는 통밀 쿠키 120g\n'.repeat(80)], ['🍪'.repeat(80), '🍪 fresh 120g '.repeat(300)], ['bad\ud83c', 'x \udf6a fresh 10g daily'],
  ]) {
    const form = AUDIT.checkAuditForm({ productName: name, productText: text }).form;
    const a = AUDIT.buildAudit(form, r.pick);
    for (const res of [r, null]) {
      const href = AUDIT.auditMailHref(a, res);
      assert.ok(href.startsWith('mailto:hello@synk.im?subject='));
      assert.ok(href.length <= 1800, `${href.length}`);
      const [subject, body] = href.slice('mailto:hello@synk.im?subject='.length).split('&body=').map(decodeURIComponent);
      assert.ok(subject.startsWith('Ad review request: '));
      const full = AUDIT.auditText(a).replace(/\n/g, '\r\n');
      assert.ok(body.endsWith(full) || body.endsWith(COPY.audit.shortened), body.slice(-80));
      if (res) assert.ok(body.startsWith('Recommended package: '));
    }
  }
});

/* ── 결과 카드 ── */

test('결과 카드: 전 조합이 1080x1350 안에 들어가고 말줄임, 금지 문자, 손님이 적은 글이 0건이다', () => {
  assert.equal(CARD.CARD_FILE_NAME, 'synk-studio-fit-en-result.png');
  assert.equal(CARD.CARD_LABEL, 'SYNK PULSE 60s Ad Quote Check');
  assert.equal(CARD.CARD_URL, 'synk.im/en/studio/fit/');
  assert.equal(CARD.CARD_NOTE, 'Matched ad direction and starting price from four quick picks');
  assert.deepEqual([CARD.CARD_ALT_PREFIX, CARD.CARD_PRICE_LABEL, ...CARD.CARD_FACT_KEYS], ['Alternative', 'Starting list price', 'Ad focus', 'Primary channel', 'Budget range']);
  assert.deepEqual([CARD.CARD_COLORS.bg, CARD.CARD_COLORS.gold], ['#0B0B0B', '#FED027']);
  const measure = (font, s) => Number(/(\d+)px/.exec(font)[1]) * 0.62 * Array.from(s).length;
  for (const pick of fullPicks()) {
    const r = EN.resultOf(pick);
    const m = CARD.buildShareCardModel({ ...r, email: 'a@b.co', audit: { productName: 'SECRET' }, sourceHandoffCode: CODE });
    const json = JSON.stringify(m);
    assert.ok(!BANNED.test(json) && !/[가-힣]|SECRET|@|SYNK-ABCD/.test(json), json);
    assert.equal(m.title, r.main.name);
    assert.equal(m.footValue, r.main.price);
    const { ops, bottom } = CARD.planShareCard(m, measure);
    assert.ok(bottom <= CARD.CONTENT_BOTTOM, `${bottom}`);
    assert.ok(ops.some((o) => o.kind === 'rect' && o.h === 1 && o.color === '#FED027'));
    for (const o of ops) {
      if (o.kind !== 'text') continue;
      assert.ok(!o.text.includes('…'), o.text);
      assert.ok(measure(o.font, o.text) <= o.box.width + 0.01, o.text);
      assert.ok(o.x + o.box.width <= CARD.CARD_WIDTH - CARD.CARD_PAD + 0.01 && o.y + o.box.height <= CARD.CARD_HEIGHT);
    }
  }
  assert.equal(CARD.buildShareCardModel(null), null);
});

test('결과 카드 글꼴: 700은 Inter Tight, 400과 500은 SUIT으로 재고 그리고 내려받는다', async () => {
  assert.equal(CARD.cardFont(76, 700), '700 76px "Inter Tight", SUIT, sans-serif');
  assert.equal(CARD.cardFont(40, 400), '400 40px SUIT, sans-serif');
  assert.equal(CARD.cardFont(40), CARD.cardFont(40, 400));
  assert.equal(CARD.cardFont(38, 500), '500 38px SUIT, sans-serif');
  const model = CARD.buildShareCardModel(EN.resultOf(fullPicks()[0]));
  const loaded = [], drawn = new Map();
  const ctx = { measureText: (s) => ({ width: s.length * 10 }), fillRect() {}, fillText(s) { drawn.set(s, this.font); } };
  const doc = { fonts: { load: async (font) => { loaded.push(font); }, ready: Promise.resolve() } };
  await CARD.renderShareCard(model, { getContext: () => ctx }, { doc });
  assert.deepEqual(loaded, [400, 500, 700].map((w) => CARD.cardFont(40, w)));
  assert.match(drawn.get(model.title), /^700 .*"Inter Tight"/);
  for (const [text, weight] of [[model.subtitle, 500], [model.facts[0][0], 400], [model.note, 400]]) assert.match(drawn.get(text), new RegExp(`^${weight} \\d+px SUIT, sans-serif$`), text);
});

/* ── 화면 동작: 최소 DOM 흉내로 app.js를 그대로 돌린다 ── */

let appRun = 0;
/** app.js를 새로 띄우고 누르기, 화살표 이동, 화면 확인 도구를 돌려준다 */
async function openApp(t, saved = null, { revoked = [], hash = '', fetchImpl = null } = {}) {
  class Node {}
  class El extends Node {
    constructor(tag) { super(); Object.assign(this, { tag, attrs: {}, kids: [], on: {}, className: '' }); }
    get dataset() { return { key: this.attrs['data-key'] }; }
    get all() { return this.kids.flatMap((k) => (k instanceof El ? [k, ...k.all] : [])); }
    get text() { return this.kids.map((k) => (k instanceof El ? k.text : k.data)).join(''); }
    setAttribute(k, v) { this.attrs[k] = String(v); }
    getAttribute(k) { return this.attrs[k] ?? null; }
    addEventListener(k, f) { this.on[k] = f; }
    append(...n) { this.kids.push(...n); }
    replaceChildren(...n) { this.kids = n; document.activeElement = null; }
    querySelectorAll(sel) { assert.equal(sel, '[role="radio"]'); return this.all.filter((e) => e.attrs.role === 'radio'); }
    focus() { document.activeElement = this; }
    scrollIntoView() {}
  }
  const root = new El('main');
  const byId = (id) => root.all.find((e) => e.attrs.id === id) || null;
  const byKey = (key) => root.all.find((e) => e.attrs['data-key'] === key) || null;
  const document = {
    activeElement: null,
    getElementById: (id) => (id === 'app' ? root : byId(id)),
    createElement: (tag) => new El(tag),
    createTextNode: (data) => Object.assign(new Node(), { data }),
    querySelector: (sel) => byKey(/^\[data-key="(.+)"\]$/.exec(sel)[1]),
  };
  const sessionStorage = memStorage(saved ? { [DATA.STORE_KEY]: JSON.stringify(saved) } : {});
  const listeners = {};
  const localStorage = memStorage({ [HAND.HANDOFF_REVOKED_KEY]: JSON.stringify(revoked.map((code) => ({ code }))) });
  const window = { location: { hash, search: '', pathname: '/en/studio/fit/' }, sessionStorage, localStorage, history: { state: null, replaceState() {} }, addEventListener: (k, f) => { listeners[k] = f; }, scrollTo() {} };
  const fakes = { Node, document, window, CSS: { escape: (s) => s }, ...(fetchImpl ? { fetch: fetchImpl } : {}) };
  const before = Object.keys(fakes).map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]);
  for (const [k, value] of Object.entries(fakes)) Object.defineProperty(globalThis, k, { value, configurable: true, writable: true });
  t.after(() => before.forEach(([k, d]) => { if (d) Object.defineProperty(globalThis, k, d); else delete globalThis[k]; }));
  appRun += 1;
  await import(`./app.js?test=${appRun}`);
  return {
    byId,
    byKey,
    click: (key) => byKey(key).on.click(),
    /** 그 물음의 홈에서 키 하나를 누른다(초점은 고른 칸, 없으면 첫 칸) */
    press(q, key) {
      const g = root.all.find((e) => e.attrs.role === 'radiogroup' && e.className.split(' ').includes(`g-${q}`));
      g.querySelectorAll('[role="radio"]').find((e) => e.attrs.tabindex === '0').focus();
      g.on.keydown({ key, currentTarget: g, preventDefault() {} });
    },
    screen: () => root.className,
    text: () => root.text,
    clickText: (text) => root.all.find((e) => e.tag === 'button' && e.text === text).on.click(),
    revoke: (code) => localStorage.setItem(HAND.HANDOFF_REVOKED_KEY, JSON.stringify([{ code }])),
    fire: (type, e) => listeners[type](e),
    saved: () => JSON.parse(sessionStorage.getItem(DATA.STORE_KEY)),
    focused: () => document.activeElement,
  };
}

test('고르기: 넷째 물음을 화살표, Home, End로 채우면 머물며 See My Result 단추가 나오고, 누르면 결과가 열린다', async (t) => {
  for (const key of ['ArrowRight', 'Home', 'End']) {
    const a = await openApp(t);
    for (const k of ['cat:app', 'place:wide', 'budget:b59']) a.click(k);
    assert.equal(a.byId('see-result-btn'), null, '셋만 골랐을 때는 단추가 없다');
    a.press('feel', key);
    assert.ok(EN.isComplete(a.saved().pick), key);
    assert.deepEqual([a.screen(), a.saved().screen], ['screen-pick', 'pick'], key);
    assert.equal(a.focused().dataset.key, `feel:${a.saved().pick.feel}`);
    const btn = a.byId('see-result-btn');
    assert.deepEqual([btn.tag, btn.attrs.type, btn.className, btn.text], ['button', 'button', 'primary', 'See My Result']);
    btn.on.click();
    assert.deepEqual([a.screen(), a.saved().screen], ['screen-result', 'result'], key);
    assert.equal(a.focused().attrs.id, 'result-title');
    assert.equal(a.byId('see-result-btn'), null);
  }
});

test('고르기: 화살표로 다 채운 뒤 다른 보기나 고른 보기를 누르면 결과가 열리고, 화살표와 업종 바꾸기는 머문다', async (t) => {
  const pick = { cat: 'product', ind: 'etc', place: 'wide', budget: 'b59', feel: FEELS[0].id };
  for (const key of [`feel:${FEELS[1].id}`, `feel:${FEELS[0].id}`, 'place:short', 'cat:app']) {
    const a = await openApp(t, { pick, screen: 'pick' });
    assert.equal(a.screen(), 'screen-pick');
    a.click(key);
    const [q, id] = key.split(':');
    assert.deepEqual([a.screen(), a.saved().screen, a.saved().pick[q]], ['screen-result', 'result', id], key);
  }
  const a = await openApp(t, { pick, screen: 'pick' });
  a.press('place', 'ArrowRight');
  assert.notEqual(a.saved().pick.place, pick.place);
  assert.equal(a.screen(), 'screen-pick');
  const ind = INDUSTRIES.find((x) => x.id !== 'etc').id;
  a.click(`ind:${ind}`);
  assert.deepEqual([a.screen(), a.saved().pick.ind], ['screen-pick', ind]);
  assert.ok(a.byId('see-result-btn'));
});

test('인계 안내 줄: 손님이 직접 고르거나 결과를 열거나 처음부터 누르면 오래된 철회 안내가 사라진다', async (t) => {
  const NOTE = DATA.HANDOFF_NOTES.revoked;
  const pick = { cat: 'app', ind: 'etc', place: 'wide', budget: 'b59', feel: FEELS[0].id };
  const opened = async () => {
    const a = await openApp(t, { pick, screen: 'result', sourceHandoffCode: CODE }, { revoked: [CODE] });
    assert.equal(a.screen(), 'screen-pick');
    assert.ok(a.text().includes(NOTE), '철회된 값을 지우고 안내를 보인다');
    return a;
  };
  const a = await opened();
  a.click('cat:app');
  assert.ok(!a.text().includes(NOTE), '고르기');
  for (const k of ['place:wide', 'budget:b59', `feel:${FEELS[0].id}`]) a.click(k);
  assert.equal(a.screen(), 'screen-result');
  assert.ok(!a.text().includes(NOTE), '결과 화면');

  const b = await opened();
  b.press('cat', 'ArrowRight');
  assert.ok(!b.text().includes(NOTE), '화살표로 고르기');

  // 안내 줄이 결과 화면에 함께 남는 길: 저장된 결과가 있는데 이미 철회된 다른 코드로 들어왔다
  const withResult = async () => {
    const c = await openApp(t, { pick, screen: 'result' }, { revoked: [CODE], hash: `#handoff=${CODE}` });
    await new Promise((done) => { setTimeout(done, 0); });
    assert.equal(c.screen(), 'screen-result');
    assert.ok(Object.values(DATA.HANDOFF_NOTES).some((n) => c.text().includes(n)), '결과 화면의 인계 실패 안내');
    return c;
  };
  for (const act of [(c) => c.clickText(COPY.restart), (c) => c.click('place:short')]) {
    const c = await withResult();
    act(c);
    assert.ok(!Object.values(DATA.HANDOFF_NOTES).some((n) => c.text().includes(n)));
  }
});

test('늦게 온 인계: 손님이 먼저 고른 칸은 지키고 나머지만 채워 결과까지 이어지며, 처음부터를 눌렀거나 실패한 답은 방해하지 않는다', async (t) => {
  const tick = () => new Promise((done) => { setTimeout(done, 0); });
  /** 답을 손에 쥐고 있다가 reply로 돌려주는 화면 */
  const waiting = async (saved = null) => {
    let reply;
    const gate = new Promise((done) => { reply = done; });
    const a = await openApp(t, saved, { hash: `#handoff=${CODE}`, fetchImpl: async () => { const [status, json] = await gate; return fakeFetch(status, json)('', { body: '{}' }); } });
    return { a, reply: async (status, json) => { reply([status, json]); await tick(); await tick(); } };
  };
  const good = { ok: true, payload: { role: 'store', bottleneck: 'ad', budget: 'mid' } };
  const feel = FEELS[1].id;

  const one = await waiting();
  one.a.click(`feel:${feel}`);
  assert.equal(one.a.screen(), 'screen-pick');
  await one.reply(200, good);
  assert.deepEqual(one.a.saved().pick, EN.cleanPick({ cat: 'space', place: 'short', budget: 'b29', feel }));
  assert.deepEqual([one.a.screen(), one.a.saved().screen, one.a.saved().sourceHandoffCode], ['screen-result', 'result', CODE]);

  // 제품 업종까지 직접 고른 값은 지키고, 아직 안 고른 느낌이 남았으면 초점을 지킨 채 머문다
  const two = await waiting();
  two.a.click('cat:product');
  two.a.click('ind:beauty');
  two.a.byKey('ind:beauty').focus();
  await two.reply(200, good);
  assert.deepEqual(two.a.saved().pick, EN.cleanPick({ cat: 'product', ind: 'beauty', place: 'short', budget: 'b29' }));
  assert.deepEqual([two.a.screen(), two.a.focused().dataset.key], ['screen-pick', 'ind:beauty']);

  // 넘어온 칸을 모두 직접 골랐으면 그대로 두고, 철회 때 지워질 코드도 붙이지 않는다
  const three = await waiting();
  for (const k of ['cat:app', 'place:wide', 'budget:b59']) three.a.click(k);
  await three.reply(200, good);
  assert.deepEqual(three.a.saved(), { pick: EN.cleanPick({ cat: 'app', place: 'wide', budget: 'b59' }), screen: 'pick' });

  const four = await waiting();
  four.a.click(`feel:${feel}`);
  await four.reply(410, {});
  assert.equal(four.a.saved().pick.feel, feel);
  assert.ok(!Object.values(DATA.HANDOFF_NOTES).some((n) => four.a.text().includes(n)), '고르기 시작했으면 실패 안내를 띄우지 않는다');

  const five = await waiting({ pick: { cat: 'app', ind: 'etc', place: 'wide', budget: 'b59', feel }, screen: 'result' });
  five.a.clickText(COPY.restart);
  await five.reply(200, good);
  assert.deepEqual(five.a.saved(), { pick: EN.cleanPick(null), screen: 'pick' });

  const six = await waiting();
  await six.reply(429, {});
  assert.ok(six.a.text().includes(DATA.HANDOFF_NOTES['rate-limited']));
});

test('bfcache: 뒤로 가기로 되살아난 화면에서 그 사이 철회된 이어받기 값을 지우고, 그냥 열린 화면은 건드리지 않는다', async (t) => {
  const pick = { cat: 'app', ind: 'etc', place: 'wide', budget: 'b59', feel: FEELS[0].id };
  const a = await openApp(t, { pick, screen: 'result', sourceHandoffCode: CODE });
  assert.equal(a.screen(), 'screen-result');
  a.fire('pageshow', { persisted: true });
  assert.equal(a.screen(), 'screen-result', '철회하지 않았으면 그대로 둔다');
  a.revoke(CODE);
  a.fire('pageshow', { persisted: false });
  assert.equal(a.screen(), 'screen-result');
  a.fire('pageshow', { persisted: true });
  assert.equal(a.screen(), 'screen-pick');
  assert.ok(a.text().includes(DATA.HANDOFF_NOTES.revoked));
  assert.ok(!EN.isComplete(a.saved().pick));
  assert.equal(a.saved().sourceHandoffCode, undefined);
});

/* ── 화면 파일 ── */

test('금지 문자: 폴더의 모든 파일에 가운뎃점, 줄표, 외부 AI 도구 이름이 없고 화면 글의 한글은 언어 전환 한 곳뿐이다', () => {
  const all = strings({ ...DATA });
  assert.ok(all.length > 180);
  assert.deepEqual(all.filter((s) => /[가-힣]/.test(s)), ['한국어']);
  for (const s of all) assert.ok(!BANNED.test(s), s);
  for (const f of fs.readdirSync(HERE).filter((x) => x !== 'core.test.mjs')) assert.equal(read(f).match(BANNED), null, f);
  // app.js, audit.mjs, 카드의 문자열 리터럴에도 한글이 없다(주석만 한국어)
  for (const f of ['app.js', 'audit.mjs', 'core.mjs', 'share-card.mjs', 'handoff.mjs', 'index.html']) {
    let code = read(f).replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/[^\n]*/g, '$1');
    // index.html은 앱 첫 화면을 미리 그려 두므로 언어 전환 이름(lang="ko") 한 곳만 한글이다
    if (f === 'index.html') code = code.replace(/(<a class="lang-switch"[^>]*lang="ko">)한국어(<\/a>)/, '$1$2');
    assert.ok(!/[가-힣]/.test(code), f);
  }
});

test('index.html: 제목, 설명, canonical, hreflang 셋, OG, 방문 측정 1회, JSON-LD 세 노드', () => {
  const html = read('index.html');
  for (const s of [
    '<html lang="en">', '<title>60-Second Ad Quote Check | SYNK PULSE</title>', '<link rel="canonical" href="https://synk.im/en/studio/fit/">',
    '<link rel="alternate" hreflang="ko" href="https://synk.im/studio/fit/">', '<link rel="alternate" hreflang="en" href="https://synk.im/en/studio/fit/">',
    '<link rel="alternate" hreflang="x-default" href="https://synk.im/studio/fit/">', '<meta property="og:url" content="https://synk.im/en/studio/fit/">',
    '<meta property="og:image" content="https://synk.im/assets/v13/og/studio-en.jpg?v=b38e4eb5c1">', `<meta name="description" content="${COPY.lead}">`,
  ]) assert.equal(html.split(s).length, 2, s);
  assert.equal((html.match(/visit-count\.js/g) || []).length, 1);
  const graph = JSON.parse(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(html)[1])['@graph'];
  assert.deepEqual(graph.map((x) => x['@type']), ['Organization', 'WebApplication', 'Service']);
  assert.equal(graph[0]['@id'], 'https://synk.im/#org');
  assert.deepEqual([graph[1].inLanguage, graph[1].isAccessibleForFree, graph[1].offers.price, graph[1].offers.priceCurrency], ['en', true, '0', 'KRW']);
  assert.deepEqual([graph[2].name, graph[2].areaServed], ['SYNK PULSE Ad Production', 'Global']);
  const ko = fs.readFileSync(path.join(HERE, '../studio-fit/index.html'), 'utf8');
  for (const lang of ['ko', 'en', 'x-default']) assert.ok(ko.includes(`hreflang="${lang}"`), lang);
  assert.match(fs.readFileSync(path.join(HERE, '../studio-fit/app.js'), 'utf8'), /h\('a', \{ class: 'lang-switch', href: '\/en\/studio\/fit\/', hreflang: 'en', lang: 'en', 'aria-label': 'English version' \}, 'ENG'\)/);
});

test('화면 코드: 안전한 글 넣기, 바깥 요청 한 곳, 철회 동기화, 라디오 묶음, 공용 글꼴만', () => {
  const app = read('app.js'), css = read('style.css');
  assert.ok(!/innerHTML|insertAdjacentHTML|outerHTML|document\.write|XMLHttpRequest|sendBeacon/.test(app));
  assert.deepEqual([...app.matchAll(/\bfetch\(([^,)]*)/g)].map((m) => m[1]), ['HANDOFF_REDEEM_URL']);
  assert.ok(!/free-audit|\bfetch\(/.test(read('audit.mjs').replace(/\/\*[\s\S]*?\*\//g, '')));
  assert.ok(!/type: 'email'|email/i.test(app));
  assert.equal(app.match(/requestUrlOf\(r\)/g).length, 3, '의뢰서 링크 세 곳 모두 고른 값만 싣는다');
  assert.ok(!/requestUrlOf\(r,/.test(app));
  assert.match(css, /\.audit-field input, \.audit-field textarea \{[^}]*border: 1px solid #767676;/);
  assert.match(app, /window\.addEventListener\('storage',[\s\S]*HANDOFF_REVOKED_KEY[\s\S]*dropRevokedHandoff\(\)/);
  assert.match(app, /role: 'radiogroup'/);
  assert.match(app, /'aria-checked': on \? 'true' : 'false', tabindex: on \|\| \(!value && i === 0\) \? '0' : '-1'/);
  assert.match(app, / {2}const ok = await copyText\(memoText\);\n {2}if \(ok\) \{[\s\S]*?\n {2}\} else \{/);
  assert.deepEqual([...css.matchAll(/url\(([^)]+)\)/g)].map((m) => m[1]), ['/assets/v13/fonts/SUIT.woff2', '/assets/v13/fonts/InterTight-Variable.woff2']);
  assert.ok(!fs.existsSync(path.join(HERE, 'assets')), '글꼴과 로고를 이 폴더에 복사하지 않는다');
  for (const f of ['app.js', 'core.mjs', 'handoff.mjs', 'audit.mjs', 'share-card.mjs']) for (const m of read(f).matchAll(/from '(\.\/[^']+)'/g)) assert.match(m[1], /\?v=1$/, `${f}: ${m[1]}`);
});
