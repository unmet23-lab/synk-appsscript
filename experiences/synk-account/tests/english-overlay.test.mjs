import test from 'node:test';
import assert from 'node:assert/strict';
import { accountLanguage, englishFor } from '../src/english-overlay.mjs';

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
  assert.equal(englishFor('에 있어요.'), ' for details.');
  assert.equal(englishFor('합성 사용자'), null);
  assert.equal(englishFor('사전에 없는 안내예요.'), null);
  assert.equal(englishFor('Already English'), null);
  assert.equal(englishFor(null), null);
});

test('words: the SYNK HANGUL 365 return lines and the portal reauth lines, whichever service asked', () => {
  assert.equal(englishFor('로그인을 마치면 SYNK HANGUL 365로 돌아가요.'), 'When you finish signing in, you go back to SYNK HANGUL 365.');
  assert.equal(englishFor('SYNK HANGUL 365로 돌아가려면 SYNK ID로 다시 로그인해 주세요.'), 'To go back to SYNK HANGUL 365, sign in with SYNK ID again.');
  for (const name of ['Workspace', 'SYNK HANGUL 365', 'SYNK LEVEL']) {
    assert.equal(englishFor(`${name}에서 다시 확인을 요청했어요. SYNK ID로 한 번 더 로그인해 주세요.`), `${name} asked to confirm it is you. Sign in with SYNK ID once more.`);
    assert.equal(englishFor(`${name}에서 다시 확인을 요청했어요. 로그인 화면으로 옮기고 있어요…`), `${name} asked to confirm it is you. Taking you to sign-in…`);
  }
  assert.equal(englishFor('이 브라우저에서 로그아웃하지 못해 다시 로그인을 시작하지 못했어요. Workspace로 돌아가 「SYNK ID로 다시 로그인」을 한 번 더 눌러 주세요.'),
    'This browser could not sign out, so signing in again did not start. Go back to Workspace and press “Sign in again with SYNK ID” once more.');
  assert.equal(englishFor('이 브라우저에서 로그아웃하지 못해 다시 로그인을 시작하지 못했어요. SYNK HANGUL 365로 돌아가 「SYNK ID로 이어서 하기」를 한 번 더 눌러 주세요.'),
    'This browser could not sign out, so signing in again did not start. Go back to SYNK HANGUL 365 and press “Continue with SYNK ID” once more.');
});
