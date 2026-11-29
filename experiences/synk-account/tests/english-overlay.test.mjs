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
