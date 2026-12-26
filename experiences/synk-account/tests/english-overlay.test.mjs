import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as acorn from 'acorn';
import { accountLanguage, englishFor } from '../src/english-overlay.mjs';
import { pageLanguage, signInLanguage } from '../src/account-language.mjs';
import { ROWS, speakSignIn, wordsIn } from '../src/sign-in-words.mjs';
import { FIRST, ACCOUNT } from '../src/sign-in-first.mjs';
import { startOverlay, written } from '../src/overlay.mjs';
import { countryNames } from '../src/country-names.mjs';
import { COUNTRY_CODES } from '../src/google-auth.mjs';
import { passwordProblem } from '../src/portal-security.mjs';
import { authErrorMessage } from '../src/portal.mjs';
import { createAccountClient } from '../src/generated/account-client.cjs';
import { beginOAuth, PRODUCTS, readConfig } from '../src/core.mjs';
import { SmallDocument, watchWrites } from './small-document.mjs';

const win = ({ search = '', referrer = '', saved = null, origin = 'https://synk.im' } = {}) => {
  const store = new Map(saved ? [['synk.account.lang', saved]] : []);
  return { location: { search, origin }, document: { referrer }, localStorage: { getItem: key => store.get(key) ?? null, setItem: (key, value) => store.set(key, value) }, store };
};

test('language: the address wins, then the saved choice, then an arrival from the English site; Korean otherwise', () => {
  assert.equal(accountLanguage(win()), 'ko');
  const asked = win({ search: '?lang=en' });
  assert.equal(accountLanguage(asked), 'en');assert.equal(asked.store.get('synk.account.lang'), 'en');
  assert.equal(accountLanguage(win({ search: '?lang=ko', saved: 'en' })), 'ko');
  assert.equal(accountLanguage(win({ saved: 'en' })), 'en');
  assert.equal(accountLanguage(win({ referrer: 'https://synk.im/en/' })), 'en');
  assert.equal(accountLanguage(win({ referrer: 'https://synk.im/english/' })), 'ko');
  assert.equal(accountLanguage(win({ referrer: 'https://elsewhere.example/en/' })), 'ko');
  assert.equal(accountLanguage(win({ search: '?lang=fr' })), 'ko');
  assert.equal(accountLanguage({}), 'ko');
});

test('words: only known screen text changes; names and unknown text stay as written', () => {
  assert.equal(englishFor('Google로 계속'), 'Continue with Google');
  assert.equal(englishFor('  내 홈\n'), 'Home');
  assert.equal(englishFor('합성 사용자 님'), '합성 사용자');
  assert.equal(englishFor('웹에서 열었어요 · 2026. 11. 28.'), 'Opened on the web · 2026. 11. 28.');
  assert.equal(englishFor('화면 테마: 낮. 누르면 밤(으)로 바꿔요'), 'Theme: light. Press to switch to dark');
  assert.equal(englishFor('둘러보기 · SYNK 플랫폼'), 'Discover · SYNK Platform');
  assert.equal(englishFor('웹에서 열림 · 즐겨찾는 앱'), 'Opens on the web · Favorite');
  // 로그인 화면의 내 계정 구역은 이 사전만 쓴다. 전부터 영어로 보이던 넷이 빠지지 않게 한다
  for (const [ko, english] of [['로그인 방법', 'Sign-in method'], ['비밀번호', 'Password'], ['재설정 메일 보내기', 'Send reset email'], ['SYNK 홈', 'SYNK home']]) assert.equal(englishFor(ko), english);
  assert.equal(englishFor('합성 사용자'), null);
  assert.equal(englishFor('사전에 없는 안내예요.'), null);
  assert.equal(englishFor('Already English'), null);
  assert.equal(englishFor(null), null);
});

// ── SYNK ID 로그인 화면(index.html)과 돌아오는 화면(client.html): 한국어, 영어, 몽골어
const HANGUL = /[가-힣]/, en = wordsIn('en'), mn = wordsIn('mn'), root = path.resolve(import.meta.dirname, '..'), read = name => fs.readFileSync(path.join(root, name), 'utf8');
// 표에 없는 오류를 덮는 글. 화면이 실제로 넘기는 것을 읽는다
const sorryOf = name => read(`src/${name}.mjs`).match(/speakSignIn\(\{ sorry: '([^']+)'/)[1];

test('sign-in words: the SYNK HANGUL 365 return lines and the portal reauth lines, whichever service asked', () => {
  assert.equal(en('로그인을 마치면 SYNK HANGUL 365로 돌아가요.'), 'When you finish signing in, you will go back to SYNK HANGUL 365.');
  assert.equal(en('SYNK HANGUL 365로 돌아가려면 SYNK ID로 다시 로그인해 주세요.'), 'To go back to SYNK HANGUL 365, sign in with SYNK ID again.');
  for (const name of ['Workspace', 'SYNK HANGUL 365', 'SYNK LEVEL']) {
    assert.equal(en(`${name}에서 다시 확인을 요청했어요. SYNK ID로 한 번 더 로그인해 주세요.`), `${name} asked you to confirm again that it is you. Please sign in with SYNK ID again.`);
    assert.equal(en(`${name}에서 다시 확인을 요청했어요. 로그인 화면으로 옮기고 있어요…`), `${name} asked you to confirm again that it is you. Taking you to sign-in…`);
  }
  assert.equal(en('이 브라우저에서 로그아웃하지 못해 다시 로그인을 시작하지 못했어요. Workspace로 돌아가 「SYNK ID로 다시 로그인」을 한 번 더 눌러 주세요.'),
    'We could not sign you out of this browser, so we could not start signing you in again. Go back to Workspace and press “Sign in again with SYNK ID” once more.');
  assert.equal(en('이 브라우저에서 로그아웃하지 못해 다시 로그인을 시작하지 못했어요. SYNK HANGUL 365로 돌아가 「SYNK ID로 이어서 하기」를 한 번 더 눌러 주세요.'),
    'We could not sign you out of this browser, so we could not start signing you in again. Go back to SYNK HANGUL 365 and press “Continue with SYNK ID” once more.');
});

// 따옴표로 적었지만 표에 이름이 없는 것. 그 자리는 이 말로 열리지 않아(내 계정 화면, 확인 메일, PATH) 단추 이름 대신 하는 일을 풀어 쓴다
const NOT_A_LABEL_HERE = new Set(['로그인과 보안', '학습 기록 연결', '변경 확인하기', '가입·로그인']);
test('sign-in words: every row has all three languages, the same slots, and the translated names of the buttons it mentions', () => {
  const slots = text => (text.match(/\{\w+\}/g) || []).sort().join(' '), label = new Map(ROWS.map(([ko, ...rest]) => [ko, rest]));
  assert.equal(label.size, ROWS.length, '같은 한국어가 두 번 적혔다');
  for (const row of ROWS) {
    assert.equal(row.length === 3 && row.every(text => typeof text === 'string' && text.trim() === text && text !== ''), true, `세 말이 다 있어야 한다: ${row[0]}`);
    const [ko, english, mongolian] = row;
    assert.equal(HANGUL.test(english + mongolian), false, `옮긴 글에 한국어가 남았다: ${ko}`);
    assert.deepEqual([slots(english), slots(mongolian)], [slots(ko), slots(ko)], `값이 들어갈 자리가 다르다: ${ko}`);
    if (/[а-яөү]/i.test(english) || !/[а-яөүё]/i.test(mongolian) && !/^SYNK( Platform| PLEASURE| PATH Travel)?$/.test(mongolian)) assert.fail(`두 말이 자리를 바꿔 앉았거나 옮기지 않았다: ${ko}`);
    for (const [, name] of ko.matchAll(/「([^」]+)」/g)) {
      if (NOT_A_LABEL_HERE.has(name)) continue;
      assert.ok(label.has(name), `단추 이름이 표에 없다: ${name}`);
      assert.ok(english.includes(`“${label.get(name)[0]}”`) && mongolian.includes(`«${label.get(name)[1]}»`), `단추에 적힌 이름과 다르게 부른다: ${ko}`);
    }
    const platform = englishFor(ko);if (platform !== null) assert.equal(platform, english, `플랫폼 사전과 영어가 다르다: ${ko}`);
  }
});

test('sign-in screens: no Korean is left in English or Mongolian, and every element stays where the code expects it', () => {
  watchWrites();
  for (const [page, sorry, accountEnglish] of [['index.html', sorryOf('app'), true], ['client.html', sorryOf('client'), true], ['client.html', sorryOf('client'), false]]) for (const lang of ['en', 'mn']) {
    const doc = new SmallDocument(read(page)), ids = () => doc.querySelectorAll('[id]').map(el => `${el.tagName}#${el.getAttribute('id')}<${el.parentElement.getAttribute('id') || el.parentElement.tagName}`).sort(), before = ids();
    speakSignIn({ doc, win: { location: { search: `?lang=${lang}` } }, sorry, accountEnglish });
    assert.equal(doc.documentElement.lang, lang);
    assert.ok(ids().join() === before.join(), '요소가 사라지거나 다른 자리로 갔다');
    const left = doc.texts().filter(node => HANGUL.test(node.nodeValue) && !node.parentElement.closest(`head,script,style,#preview-banner,${ACCOUNT}`)).map(node => node.nodeValue.trim());
    const attrs = doc.querySelectorAll('[aria-label],[placeholder],[title],[alt]').filter(el => !el.closest(ACCOUNT)).flatMap(el => ['aria-label', 'placeholder', 'title', 'alt'].map(name => el.getAttribute(name) || '')).filter(text => HANGUL.test(text));
    assert.deepEqual([...left, ...attrs], [], `${page} ${lang}`);
    // 내 계정 구역은 통째로 한국어다. 전부터 영어 사전을 쓰던 화면에서만 그 사전에 있는 글이 전처럼 바뀐다
    const mixed = lang === 'en' && accountEnglish;
    if (!mixed) for (const section of doc.querySelectorAll(ACCOUNT)) assert.equal(section.lang, 'ko', '한국어로 둔 구역은 한국어라고 적어 둔다(읽어 주는 기기)');
    for (const node of doc.texts().filter(node => node.parentElement.closest(ACCOUNT))) assert.equal(node.nodeValue.trim(), (mixed && englishFor(written(node))) || written(node).trim());
  }
});

test('sign-in screens: Korean stays exactly as written when no other language was chosen', () => {
  const watch = watchWrites(), doc = new SmallDocument(read('index.html')), before = doc.documentElement.textContent;
  speakSignIn({ doc, win: { location: { search: '' } }, sorry: '다시 시작해 주세요.' });
  assert.ok(doc.documentElement.textContent === before);assert.equal(doc.documentElement.lang, 'ko');assert.equal(watch.count(), 0);
});

// 코드가 띄우는 글. 문자열마다 값을 넣어 보고, 화면에 뜨지 않는 것은 까닭과 함께 뺀다
const SOURCES = ['portal', 'client', 'google-auth', 'core', 'app', 'desktop-account', 'recent-login', 'login-intent', 'study-login', 'level-login', 'mongle-login', 'platform-entry'].map(name => `src/${name}.mjs`).filter(name => fs.existsSync(path.join(root, name)));
const VALUES = [[/email|recoveredOver|\bover\b/, 'a@b.example'], [/Seconds|PASSWORD_MIN/, '30'], [/recentMethodName/, 'Google'], [/RATE_ACTIONS/, '가입 메일'], [/^button$/, '「SYNK ID로 로그인」을'], [/^used$/, '이 이메일 변경 확인 링크는 이미 썼거나 만료됐어요. 이 링크를 이미 눌렀다면 다른 주소로 간 메일의 「변경 확인하기」를 눌러 주세요.'], [/PRODUCTS|^name$/, 'SYNK LEVEL']];
const NOT_SHOWN = [
  ['값으로만 쓰인다(문장에 끼워 넣어 본다)', /^(가입 메일|비밀번호 재설정 메일|비밀번호 변경|이메일 변경 확인|계정 연결|확인 메일|다른|새|「SYNK ID로 (다시 로그인|이어서 하기|로그인)」[을를])$/],
  ['화면이 이미 바뀌어 버려지는 오류(ACCOUNT_CHANGED)', /^(로그인 상태가|로그인 화면이|계정 연결이) 바뀌었어요\.$/],
  ['합성 화면(preview.html)에만 뜬다', /^(제품과 연결할 정보를 확인한 뒤 선택해 주세요\.|합성 계정 화면 예시 · |예시 계정을 닫았어요\.)/],
  ['다시 시작 카드가 없는 옛 화면에만 뜬다(index.html에는 늘 있다)', /사용하던 앱에서 로그인을 다시 시작해 주세요\.$|^SYNK 앱이 연결을 기다리는 5분이 지났어요\./],
  ['설정 파일을 잘못 적었을 때 만드는 사람이 보는 오류', /^(로그인 도착 주소의 형식|HTTPS 또는 로컬 개발 주소만|공개 설정 파일의 형식|서버 비밀 키를|브라우저에는 공개 publishable|공개 OAuth 클라이언트에는|제품별 로그인 도착 주소 설정)/],
  ['로그인한 뒤의 내 계정 화면이다(이 표의 범위 밖)', /^(이 SYNK 계정에 Google이 연결돼 있어요\. |지금 계정에 Google 로그인을 더해요\. |다른 Google 계정 더하기$|Google 계정 연결$)/],
  ['로그인한 PC 앱 창의 앱 열기 단추다', /^SYNK LEVEL( 앱)?을 열(었|지 못했)어요\./],
  ['요청을 멈춘 뒤 버려지는 오류(ABORTED)와 로그인한 뒤의 수업 오류', /^(요청을 취소했어요\.|수업 연결을 확인하지 못했어요\.)$/],
];
function koreanIn(source) {
  const found = new Set(), add = text => { const one = text.replace(/\s+/g, ' ').trim();if (HANGUL.test(one)) found.add(one); };
  const value = node => { const code = source.slice(node.start, node.end);return VALUES.find(([pattern]) => pattern.test(code))?.[1] ?? null; };
  // 조건으로 갈리는 조각은 두 쪽을 다 넣어 본다. 다른 값은 VALUES에서 고르고, 모르는 값이면 시험이 멈춘다
  const spell = node => node.type === 'Literal' ? [String(node.value)] : node.type === 'ConditionalExpression' ? [...spell(node.consequent), ...spell(node.alternate)]
    : node.type === 'TemplateLiteral' ? node.quasis.reduce((all, part, i) => all.flatMap(head => (i < node.expressions.length ? spell(node.expressions[i]) : ['']).map(tail => head + part.value.cooked + tail)), [''])
      : [value(node) ?? assert.fail(`값의 보기를 모른다: ${source.slice(node.start, node.end)}`)];
  (function walk(node, inside) {
    if (!node || typeof node.type !== 'string') return;
    if (node.type === 'Literal' && typeof node.value === 'string' && !inside) add(node.value);
    if (node.type === 'TemplateLiteral' && node.quasis.some(part => HANGUL.test(part.value.cooked))) { for (const text of spell(node)) add(text);inside = true; }
    for (const key in node) { const child = node[key];if (Array.isArray(child)) for (const each of child) walk(each, inside);else if (child && typeof child.type === 'string') walk(child, inside); }
  })(acorn.parse(source, { ecmaVersion: 'latest', sourceType: 'module' }), false);
  return [...found];
}
test('sign-in notices: every Korean line the sign-in code can show has English and Mongolian', () => {
  const missing = [], used = new Set();
  for (const name of SOURCES) for (const text of koreanIn(read(name))) {
    const why = NOT_SHOWN.find(([, pattern]) => pattern.test(text));if (why) { used.add(why[0]);continue; }
    if (en(text) === null || mn(text) === null || HANGUL.test(en(text) + mn(text))) missing.push(`${name}: ${text}`);
  }
  for (const [next, confirm] of [['짧다', '짧다'], ['a'.repeat(80), 'a'.repeat(80)], ['long-enough-1', 'long-enough-2']]) {
    const problem = passwordProblem({ next, confirm, needsCurrent: false });
    if (en(problem) === null || mn(problem) === null) missing.push(`portal-security: ${problem}`);
  }
  assert.deepEqual(missing, [], '이 글의 영어와 몽골어를 src/sign-in-words.mjs에 더한다');
  assert.deepEqual(NOT_SHOWN.filter(([why]) => !used.has(why)).map(([why]) => why), [], '이제 없는 글의 예외는 지운다');
});

test('sign-in notices: text the app writes later is swapped too, unknown errors fall back to a known line, and the app still reads its own Korean', () => {
  const watch = watchWrites(), doc = new SmallDocument(read('index.html')), notice = doc.getElementById('notice');
  const write = (text, error = false) => { notice.setAttribute('class', error ? 'notice error' : 'notice');notice.textContent = text;watch.tell([{ type: 'childList', target: notice, addedNodes: notice.childNodes }]);return notice.textContent; };
  speakSignIn({ doc, win: { location: { search: '?lang=mn' } }, sorry: sorryOf('app') });
  const shown = write('먼저 로그인해 주세요.');
  assert.equal(shown, 'Эхлээд нэвтэрнэ үү.');assert.equal(written(notice), '먼저 로그인해 주세요.', '앱은 자기가 적은 글로 견준다(setText가 되풀이해 적지 않는다)');
  assert.equal(write('서버가 처음 보내는 오류예요.', true), mn(sorryOf('app')));
  assert.equal(write('표에 없는 안내예요.'), '표에 없는 안내예요.', '오류가 아닌 모르는 글은 지어내지 않는다');
  notice.childNodes[0].nodeValue = '다시 로그인해 주세요.';watch.tell([{ type: 'characterData', target: notice.childNodes[0] }]);
  assert.equal(notice.textContent, 'Дахин нэвтэрнэ үү.');
  // 손님이 적으신 글과 받은 이메일은 그대로다
  const account = doc.getElementById('consent-account');account.textContent = '로그인한 계정: 다시@example.invalid';watch.tell([{ type: 'childList', target: account, addedNodes: account.childNodes }]);
  assert.equal(account.textContent, 'Нэвтэрсэн бүртгэл: 다시@example.invalid');
});

test('sign-in notices: an account server that cannot be reached right after signing in is told as it is, in English and Mongolian too', async () => {
  const says = (status, code) => async () => new Response(JSON.stringify({ ok: false, error: { code, message: code } }), { status });
  const slow = (_, { signal }) => new Promise((_, reject) => signal.addEventListener('abort', () => reject(new DOMException('', 'AbortError')))), missing = [];
  for (const [when, fetch] of [['인터넷이 끊김', async () => { throw new TypeError('Failed to fetch'); }], ['답이 늦음', slow], ['서버 점검', says(503, 'AUTH_UNAVAILABLE')], ['다른 곳에서 로그아웃함', says(401, 'SESSION_REVOKED')], ['로그인이 끝남', says(401, 'AUTH_REQUIRED')], ['다른 제품의 로그인', says(403, 'PRODUCT_FORBIDDEN')],
    ['계정 삭제를 요청함', says(403, 'ACCOUNT_UNAVAILABLE')], ['까닭이 없는 거절', says(404)]]) {
    const client = createAccountClient({ url: 'https://auth.example.test', anonKey: 'sb_publishable_example', product: 'world', guard: () => {}, getAccessToken: () => 't', timeoutMs: 20, fetch });
    const error = await client.load().then(() => assert.fail(when), failure => failure);
    // 로그인 화면(portal)은 authErrorMessage를 거치고, 돌아오는 화면(client)은 그대로 적으며 로그인이 남아 있으면 한 문장을 더 붙인다
    for (const text of [authErrorMessage(error), error.message, `${error.message} 로그인 정보는 유지했으니 「연결 다시 확인」을 눌러 주세요.`]) if (en(text) === null || mn(text) === null) missing.push(`${when}: ${text}`);
  }
  assert.deepEqual(missing, [], '표에 없으면 까닭을 말하지 못하는 글로 덮인다. src/sign-in-words.mjs에 더한다');
});

// SYNK PC 앱은 돌아오는 화면을 자기 창에 띄우고, 로그인은 앱 본체가 맡아 까닭을 한국어로 넘긴다(client.mjs의 startDesktop). 본체의 글을 그대로 읽어 견준다
test('sign-in notices: every reason the PC app hands over keeps its meaning in English and Mongolian', () => {
  const app = read('../../desktop/src/auth-service.cjs'), answers = read('../../desktop/src/account-response-contract.cjs'), pick = (source, pattern) => [...source.matchAll(pattern)].map(hit => hit[1]);
  const told = [...pick(app.match(/^const MESSAGES=\{.*\};?$/m)[0], /'([^']*[가-힣][^']*)'/g), ...pick(app, /^MESSAGES\.\w+='([^']+)'/gm), ...pick(app, /MESSAGES\[[\w.]+\]\|\|'([^']+)'/g), ...pick(answers, /kind:'error'.*?message:'([^']+)'/g)];
  assert.ok(told.length >= 17 && told.every(text => HANGUL.test(text)), '본체가 글을 적는 꼴이 바뀌었다. 이 시험이 읽는 자리를 맞춘다');
  assert.deepEqual([...new Set(told)].filter(text => en(text) === null || mn(text) === null), [], '표에 없으면 까닭을 말하지 못하는 글로 덮인다. src/sign-in-words.mjs에 더한다');
});

test('signed in: an error of the account screen is not told as a failed sign-in, and its confirm window stays in one language', () => {
  watchWrites();
  const sorry = sorryOf('client'), raw = '삭제를 이미 처리하고 있어서 취소할 수 없어요.';
  for (const [lang, words] of [['en', en], ['mn', mn]]) for (const open of [false, true]) {
    const doc = new SmallDocument(`<p id="notice" class="notice error">${raw}</p><section id="account"${open ? '' : ' hidden'}></section><div class="wp-tabs"><h3 id="name">솔리오</h3></div><dialog><h2>맞춤 기록을 모두 비울까요?</h2><button id="no">취소</button></dialog>`);
    speakSignIn({ doc, win: { location: { search: `?lang=${lang}` } }, sorry });
    assert.equal(doc.getElementById('notice').textContent, open ? raw : words(sorry), `${lang} ${open ? '로그인한 뒤' : '로그인하는 동안'}`);
    assert.equal(doc.getElementById('no').textContent, '취소');assert.equal(doc.querySelectorAll('dialog')[0].lang, 'ko');
    assert.equal(doc.getElementById('name').textContent, '솔리오', '회원 이름이 사전의 낱말과 같아도 옮기지 않는다');
  }
  // 로그인은 됐는데 표에 없는 오류로 내 계정을 못 연 때. 로그인 실패라고 하지 않고 화면에 있는 단추를 말한다
  const kept = '로그인 정보는 유지했으니 「연결 다시 확인」을 눌러 주세요.';assert.ok(read('src/client.mjs').includes(`' ${kept}'`), 'client.mjs가 붙이는 말과 같아야 한다');
  for (const [lang, words] of [['en', en], ['mn', mn]]) {
    const doc = new SmallDocument(`<p id="notice" class="notice error">반 목록을 읽지 못했어요. ${kept}</p><section id="account" hidden></section>`);
    speakSignIn({ doc, win: { location: { search: `?lang=${lang}` } }, sorry });
    assert.equal(doc.getElementById('notice').textContent, `${words('계정 연결을 확인하지 못했어요.')} ${words(kept)}`);
    // 이름이 들어가는 자리는 앞 문장을 삼키지 않는다. 삼키면 옮긴 글에 한국어가 남는다
    assert.equal(words('반 목록을 읽지 못했어요. SYNK LEVEL에 로그인했어요.'), null);
    // 이름 자리에는 우리 서비스의 이름만 온다. 처음 보는 문장의 앞부분을 이름으로 받으면 거절이 「로그인했어요」로 뒤집힌다
    for (const name of [...Object.values(PRODUCTS), 'SYNK 서비스', 'SYNK HANGUL 365']) assert.equal(HANGUL.test(words(`${name}에 로그인했어요.`) ?? '없음'), false, name);
    for (const text of ['이미 다른 기기에 로그인했어요.', '3-4분 전에 다른 기기에 로그인했어요.', '다른 계정으로 이 기기에 로그인했어요.', '다른 서비스에서 다시 확인을 요청했어요.', '이 계정의 새 비밀번호예요.']) assert.equal(words(text), null, text);
  }
});

test('sign-in notices: a sentence with links keeps the same elements, in the order the language needs', () => {
  watchWrites();
  const doc = new SmallDocument('<p>「<b id="app">SYNK LEVEL</b>에 <a id="link">연결</a>해요.</p>'), app = doc.getElementById('app'), line = app.parentElement;
  startOverlay({ doc, lang: 'en', frames: true, find: text => ({ '「{0}에 {1}해요.': 'Press {1} for {0}.', 연결: 'Connect' })[text.trim()] ?? null });
  assert.equal(line.textContent, 'Press Connect for SYNK LEVEL.');assert.ok(doc.getElementById('app') === app, '같은 요소를 옮긴다');
});

test('first paint: early.mjs knows every line the two pages show before their bundle arrives, and leaves when the full table starts', () => {
  const first = new Set(FIRST.map(([ko]) => ko)), watch = watchWrites();
  for (const page of ['index.html', 'client.html']) {
    const doc = new SmallDocument(read(page)), ready = doc.texts().filter(node => HANGUL.test(node.nodeValue) && !node.parentElement.closest('head,script,style,[hidden]')).map(node => node.nodeValue.replace(/\s+/g, ' ').trim());
    assert.deepEqual(ready.filter(text => !first.has(text)), [], `${page}: src/sign-in-first.mjs에 옮긴다`);
    assert.match(read(page), /<script src="\.\/dist\/early\.js\?v=[\w-]+"><\/script>/);
  }
  const doc = new SmallDocument(read('index.html'));
  startOverlay({ doc, lang: 'mn', keep: ACCOUNT, find: text => FIRST.find(([ko]) => ko === text.trim())?.[2] ?? null });assert.equal(watch.count(), 1);
  speakSignIn({ doc, win: { location: { search: '?lang=mn' } }, sorry: '다시 시작해 주세요.' });assert.equal(watch.count(), 1, '먼저 뜬 판이 물러났다');
});

test('first paint: a page keeps the language it opened in, even when another tab changes it before the bundle arrives', () => {
  watchWrites();
  for (const [first, later] of [['en', 'ko'], ['ko', 'en']]) {
    const page = win({ saved: first }), doc = new SmallDocument(read('index.html'));
    assert.equal(pageLanguage(page), first);page.store.set('synk.account.lang', later); // early.mjs가 정한 뒤에 다른 탭에서 바꾸셨다
    speakSignIn({ doc, win: page, sorry: sorryOf('app') });assert.equal(doc.documentElement.lang, first);
    assert.equal(pageLanguage(win({ saved: later })), later, '다시 연 화면은 바꾸신 말로 열린다');
  }
});

// ── 말을 정하는 차례
class Shelf { constructor(cells = {}) { this.cells = { ...cells }; } get length() { return Object.keys(this.cells).length; } key(i) { return Object.keys(this.cells)[i] ?? null; } getItem(key) { return this.cells[key] ?? null; } setItem(key, value) { this.cells[key] = String(value); } removeItem(key) { delete this.cells[key]; } }
const NOW = 1_800_000_000_000, said = (lang, at = NOW - 10_000) => ({ 'synk.me.v1': JSON.stringify({ v: 1, rows: { 'lang|level': { said: { v: lang, at } } } }) });
const pending = (product, request) => ({ [`synk.oauth.pending.${product}`]: JSON.stringify({ product, createdAt: NOW - 5000, ...request }) });
const visit = ({ search = '', hash = '', local = {}, tab = {}, referrer = '' } = {}) => { const page = { location: { search, hash, origin: 'https://synk.im' }, document: { referrer }, localStorage: new Shelf(local), sessionStorage: new Shelf(tab) };return { lang: signInLanguage(page, NOW), page }; };

test('sign-in language: the address first, then the screen that started this sign-in, then what was said in any app', () => {
  const lang = options => visit(options).lang;
  assert.equal(lang(), 'ko');
  for (const [asked, seen] of [['mn', 'mn'], ['en', 'en'], ['ko', 'ko'], ['fr', 'en'], ['MN', 'en']]) assert.equal(lang({ search: `?lang=${asked}`, local: said('en') }), seen, asked);
  assert.equal(lang({ search: '?authorization_id=a&lang=en', local: said('ko'), tab: pending('world', { lang: 'mn' }) }), 'en');
  // 로그인을 누른 화면의 말이 상자나 남긴 고름보다 먼저다
  assert.equal(lang({ search: '?authorization_id=a', local: { ...said('en'), 'synk.account.lang': 'en' }, tab: pending('world', { lang: 'mn' }) }), 'mn');
  assert.equal(lang({ search: '?authorization_id=a', local: said('mn'), tab: pending('world', { lang: 'ko' }) }), 'ko');
  assert.equal(lang({ tab: { ...pending('platform', { lang: 'en', createdAt: NOW - 9000 }), ...pending('world', { lang: 'mn' }) } }), 'mn', '가장 나중에 시작한 로그인');
  // 요청은 로그인과 함께 10분이면 끝난다. 그 뒤로는 남긴 고름과 상자가 먼저고, 고르신 것이 없을 때만 하던 말로 연다
  for (const [age, seen, alone] of [[0, 'mn', 'mn'], [600_000, 'mn', 'mn'], [600_001, 'en', 'mn'], [86_399_999, 'en', 'mn'], [90_000_000, 'en', 'ko'], [-60_000, 'en', 'ko']]) {
    const tab = pending('world', { lang: 'mn', createdAt: NOW - age });
    assert.equal(lang({ local: { 'synk.account.lang': 'en' }, tab }), seen, `${age}`);assert.equal(lang({ tab }), alone, `고르신 것이 없을 때 ${age}`);
  }
  assert.equal(lang({ local: said('en', NOW - 100), tab: pending('world', { lang: 'mn' }) }), 'en', '로그인을 시작한 뒤에 앱에서 바꾸신 말');
  // 말을 적지 않던 때의 앱이 보낸 요청은 없는 것과 같다. 아래 차례를 그대로 따른다
  for (const product of ['platform', 'world']) {
    assert.equal(lang({ local: { ...said('mn'), 'synk.account.lang': 'en' }, tab: pending(product) }), 'en');
    assert.equal(lang({ local: said('mn'), tab: pending(product) }), 'mn');
    assert.equal(lang({ referrer: 'https://synk.im/en/', tab: pending(product) }), 'en');
    assert.equal(lang({ tab: pending(product) }), 'ko');
  }
  // 요청 없이 연 화면
  assert.equal(lang({ local: said('mn') }), 'mn');
  assert.equal(lang({ local: { ...said('mn'), 'synk.account.lang': 'en' } }), 'en', '이 화면들에서 직접 고르신 말');
  assert.equal(lang({ referrer: 'https://synk.im/en/' }), 'en');
});

test('sign-in language: the mail link and the way back from Google go on in the language of that sign-in, for a day', () => {
  const local = visit({ search: '?authorization_id=a', tab: pending('world', { lang: 'mn' }) }).page.localStorage.cells, lang = options => visit({ local, ...options }).lang;
  for (const address of [{ search: '?authorization_id=a&code=c' }, { search: '?authorization_id=a' }, { search: '?code=c' }, { search: '?view=reset&token_hash=h&type=recovery' }, { hash: '#access_token=t&type=signup' }, { hash: '#error=access_denied&error_code=otp_expired' }])
    assert.equal(lang(address), 'mn', JSON.stringify(address));
  assert.equal(lang({}), 'ko', '그 길이 아닌 화면에는 남지 않는다');
  assert.equal(visit({ search: '?code=c', local: { ...local, ...said('en', NOW + 1) } }).lang, 'en', '그 뒤에 앱에서 바꾸신 말');
  assert.equal(signInLanguage({ location: { search: '?code=c' }, localStorage: new Shelf(local) }, NOW + 90_000_000), 'ko');
});

test('sign-in language: a new sign-in does not take over the language of the one before it, and keeps one language from start to end', () => {
  // [이 화면들에 남긴 고름, 상자의 말, 아침에 로그인한 앱과 그 말, 낮에 새로 시작한 로그인의 말]
  for (const [saved, box, product, morning, noon] of [['ko', null, 'world', 'mn', 'ko'], ['ko', null, 'world', 'en', 'ko'], ['en', null, 'path-app', 'ko', 'en'], ['en', null, 'world', 'mn', 'en'], [null, 'mn', 'path-app', 'ko', 'mn'], [null, null, 'world', 'mn', 'ko']]) {
    const who = `${product} ${morning}`, local = { ...saved && { 'synk.account.lang': saved }, ...box && said(box, NOW - 9_000_000) };
    const first = visit({ search: '?authorization_id=a', local, tab: pending(product, { lang: morning }) });assert.equal(first.lang, morning, who);
    const then = first.page.localStorage.cells, open = (cells, search, after) => { const shelf = new Shelf(cells);return [signInLanguage({ location: { search, origin: 'https://synk.im' }, document: { referrer: '' }, localStorage: shelf, sessionStorage: new Shelf() }, NOW + after), shelf.cells]; };
    assert.equal(open(then, '?authorization_id=a&code=c', 600_000)[0], morning, `${who}: 그 로그인의 메일 링크`);
    for (const start of ['?authorization_id=b', '']) { // PC 앱처럼 이 탭에 요청을 남기지 않는 곳에서 온 로그인, 앱을 거치지 않고 바로 연 SYNK ID
      const [lang, cells] = open(then, start, 14_400_000);assert.equal(lang, noon, `${who}: 새 로그인 ${start}`);
      assert.equal(open(cells, `${start || '?'}&google_flow=n&code=c`, 14_460_000)[0], noon, `${who}: Google에 다녀온 뒤 ${start}`);
    }
  }
});

test('sign-in language: blocked or broken storage opens the screen anyway', () => {
  const shut = { location: { search: '?code=c' }, document: { referrer: '' }, get localStorage() { throw new Error('막힘'); }, get sessionStorage() { throw new Error('막힘'); } };
  assert.equal(signInLanguage(shut, NOW), 'ko');assert.equal(signInLanguage({ location: { search: '?lang=mn' }, get localStorage() { throw new Error('막힘'); } }, NOW), 'mn');
  assert.equal(signInLanguage({}, NOW), 'ko');
  assert.equal(visit({ search: '?code=c', local: { 'synk.me.v1': '{깨짐', 'synk.id.lang.v1': '{깨짐' }, tab: { 'synk.oauth.pending.world': '{깨짐' } }).lang, 'ko');
  assert.equal(visit({ search: '?code=c', local: { 'synk.id.lang.v1': JSON.stringify({ lang: 'fr', at: NOW }) } }).lang, 'ko');
  // 적어 둔 때가 숫자가 아니거나 시계보다 앞서면 믿지 않는다. 견주다 던지면 로그인 화면이 통째로 멈춘다
  for (const at of [{ toString: null }, [NOW - 5], String(NOW - 5), null, NOW + 1000]) assert.equal(visit({ search: '?code=c', local: { 'synk.id.lang.v1': JSON.stringify({ lang: 'mn', at }) } }).lang, 'ko', JSON.stringify(at));
  assert.equal(visit({ search: '?code=c', local: { 'synk.id.lang.v1': JSON.stringify({ lang: 'mn', at: NOW - 5 }) } }).lang, 'mn');
});

test('sign-in language: the request remembers the screen language only on this device, never in the address sent to the server', async () => {
  const config = readConfig({ version: 1, supabaseUrl: 'https://auth.example.test', supabasePublishableKey: 'sb_publishable_example', portalUrl: 'https://id.example.test/index.html',
    clients: { world: { clientId: 'world-web', redirectUri: 'https://world.example.test/client.html?product=world' } } }, 'https://id.example.test/index.html');
  const had = Object.getOwnPropertyDescriptor(globalThis, 'document');
  try {
    for (const [lang, kept] of [['mn', 'mn'], ['en-US', 'en'], ['ko', 'ko'], ['ja', undefined], ['', undefined]]) {
      globalThis.document = { documentElement: { lang } };
      const storage = new Shelf(), address = await beginOAuth({ config, product: 'world', storage, now: NOW });
      assert.equal(JSON.parse(storage.getItem('synk.oauth.pending.world')).lang, kept, lang);
      assert.equal(new URL(address).searchParams.has('lang'), false);
    }
  } finally { if (had) Object.defineProperty(globalThis, 'document', had);else delete globalThis.document; }
});

test('country list: every language offers the same countries and sends the same codes', () => {
  const codes = [...COUNTRY_CODES].sort().join();
  for (const lang of ['ko', 'en', 'mn', undefined]) {
    const rows = countryNames(COUNTRY_CODES, lang);
    assert.equal(rows.map(([code]) => code).sort().join(), codes, String(lang));assert.equal(new Set(rows.map(([, name]) => name)).size, rows.length);
    assert.equal(rows.some(([, name]) => HANGUL.test(name)), lang !== 'en' && lang !== 'mn');
  }
  assert.equal(new Map(countryNames(COUNTRY_CODES, 'mn')).get('MN'), 'Монгол');assert.equal(new Map(countryNames(COUNTRY_CODES, 'mn')).get('KR'), 'Өмнөд Солонгос');
});
