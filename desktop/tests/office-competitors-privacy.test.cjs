'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const {privateText, privateUrl} = require('../src/office-page-privacy.cjs');
const {emptyList, updateList} = require('../src/office-competitors-store.cjs');
const base = 'https://shop.example';
const sid = '0123456789abcdef0123456789abcdef';

function register(path, label = '공개 소식') {
  const list = emptyList();
  updateList(list, 'page-add', {url:base + path, label}, 1);
  return list.rivals[0].pages[0];
}

for (const [name, path] of [
  ['password reset verification', '/password-reset/verify?code=fixture'],
  ['password reset with an underscore', '/member/password_reset?code=fixture'],
  ['account reset action', '/account-reset?code=fixture'],
  ['member password reset action', '/member-password-reset?code=fixture'],
  ['session path parameter', '/catalog;sid=' + sid + '/item'],
  ['callback with a client-side finish route', '/oauth/callback#finish?result=ok&code=fixture'],
  ['relative hash route with an ampersand', '/app#help&support/callback?code=fixture'],
  ['relative hash route with a named credential', '/app#view&settings?access_token=fixture'],
  ['nested return address in a path parameter', '/catalog;next=%2Faccount%3Fsessionid%3Dfixture'],
  ['relative return address with a session path parameter', '/signin?returnTo=account%3Bjsessionid%3Dfixture'],
]) {
  test('registration rejects ' + name, () => {
    assert.throws(() => register(path), {code:'SECRET_DETECTED'});
  });
}

for (const path of [
  '/support/factory-reset?code=MODEL-42', '/support/social-login/board.html?code=board1',
  '/support/password-reset/board.html?code=board1',
  '/board?code=board1#/archive?state=published', '/catalog;code=board1;state=published',
  '/board?returnTo=account%2Fcallback&code=board1', '/catalog;sid=sale/item'
]) {
  test('registration preserves ' + path, () => assert.equal(register(path).url, base + path));
}

test('quoted URLs have the same credential policy in a label and in a notice', () => {
  for (const wrap of [u => "'" + u + "'", u => "('" + u + "')", u => '[공지](' + u + ')',
    u => '"' + u + '"를 확인하세요', u => "'" + u + "'를 확인하세요",
    u => '"' + u + '"로(PC에서) 접속하세요', u => "'" + u + "'로(PC에서) 접속하세요"]) {
    const label = '안내 ' + wrap(base + '/board?token=');
    assert.equal(register('/board', label).label, label);
    assert.equal(privateText(label), false);
    assert.equal(privateText('안내 ' + wrap(base + '/board?token=value')), true);
  }
  assert.equal(register('/board', '공지:"/board?token="').label, '공지:"/board?token="');
});

test('a nested URL keeps its own query when it appears in prose', () => {
  const publicLabel = '공지 ' + base + '/view?target=' + base + '/board?code=board1&state=published';
  assert.equal(privateText(publicLabel), false);
  const shortLabel = publicLabel.replaceAll(base, 'https://a.test');
  assert.equal(register('/board', shortLabel).label, shortLabel);
  for (const label of [
    '안내 /account?sessionid=fixture&returnTo=' + base + '/board',
    '안내 ' + base + '/view?target=' + encodeURIComponent(base + '/oauth/callback?code=fixture')
  ]) assert.throws(() => register('/board', label), {code:'SECRET_DETECTED'});
});

test('punctuation between two links keeps their parameters separate', () => {
  const a = 'https://a.test/b?code=board1', b = 'https://a.test/b?view=list&state=published';
  for (const join of [(x,y)=>'"'+x+'","'+y+'"', (x,y)=>"'"+x+"','"+y+"'", (x,y)=>'<td>'+x+'</td><td>'+y+'</td>',
    (x,y)=>'[공지]('+x+'),[관련]('+y+')', (x,y)=>x+','+y]) {
    assert.equal(privateText('목록 ' + join(a,b)), false);
    assert.equal(privateText('목록 ' + join(a,'https://a.test/cb?token=abc')), true);
    assert.equal(privateText('목록 ' + join('https://a.test','https://member:fixture@a.test')), true);
  }
});

test('a reset endpoint rejects codes on its forms and index pages but keeps its help documents', () => {
  for (const path of ['/password-reset/index.php?code=fixture', '/password-reset/new?code=fixture',
    '/reset-password/form?code=fixture', '/password-reset/verify?code=fixture'])
    assert.throws(() => register(path), {code:'SECRET_DETECTED'}, path);
  for (const path of ['/support/password-reset/board.html?code=board1', '/password-reset/help?code=123',
    '/support/factory-reset?code=MODEL-42', '/support/social-login/board.html?code=board1'])
    assert.equal(register(path).url, base + path);
});

test('an apostrophe inside a Latin word stays in the URL, a closing quote before Korean does not', () => {
  assert.equal(privateText("안내 https://a.test/oauth/callback?name=L'Étranger&code=fixture"), true);
  assert.throws(() => register('/board', "안내 https://a.test/oauth/callback?name=L'Étranger&code=fixture"), {code:'SECRET_DETECTED'});
  for (const label of ["안내 'https://shop.example/board?token='를 확인하세요", "안내 'https://shop.example/board?a=1'를 확인하세요"]) {
    assert.equal(privateText(label), false, label);
    assert.equal(register('/board', label).label, label);
  }
});

test('a comma list inside a query value belongs to that value', () => {
  assert.equal(privateText('목록 https://a.test/b?code=board1,https://a.test/b?view=list&state=published'), false);
  assert.equal(privateText('목록 https://a.test/b?code=board1,https://a.test/cb?token=abc'), true);
  const published = '목록 https://a.test/?u=https://b.test/a,https://b.test/b?code=b1&state=published';
  assert.equal(privateText(published), false);
  assert.equal(register('/board', published).label, published);
  assert.equal(privateText('https://a.test/view?urls=https://x.test/1,https://y.test/2&token=abc'), true);
  assert.equal(privateText('https://a.test/view?urls=https://x.test/1|https://y.test/2&token=abc'), true);
  assert.equal(privateText('목록 https://a.test/?u=https://b.test/a,https://b.test/oauth/callback?code=fixture&state=published'), true);
});

test('long nested queries and hash routes finish quickly and are withheld past the nesting bound', () => {
  for (const label of ['/x' + '?a='.repeat(1500), '/x' + '#/'.repeat(3000), base + '/x' + '?a='.repeat(1500),
    '안내 ' + base + '/x' + '#/'.repeat(3000)]) {
    const started = performance.now();
    assert.equal(privateText(label), true, label.slice(0, 20));
    assert.ok(performance.now() - started < 500, label.slice(0, 20));
  }
});

test('padding a link with nested values cannot hide a credential past the bound', () => {
  for (const count of [31, 40, 200]) {
    const padding = Array.from({length: count}, (_, i) => 'r' + i + '=/a?b&').join('');
    const link = base + '/go?' + padding + 'next=%2Faccount%3Ftoken%3Dabc';
    assert.equal(privateUrl(link), true, String(count));
    assert.equal(privateText('안내 ' + link), true, String(count));
  }
  // An ordinary link with a few nested values stays public.
  assert.equal(privateUrl(base + '/go?r1=/a?b&r2=/c?d&next=%2Faccount%3Fpage%3D2'), false);
});

test('an address the URL parser rejects is still checked for credentials', () => {
  for (const link of ['http://a:bad/?token=abc', 'https://shop.example:99999/x?refresh_token=abc',
    'http://user:pw@a:bad/notice', 'http://[bad/x#access_token=abc']) {
    assert.equal(privateUrl(link), true, link);
    assert.equal(privateText('공지 ' + link), true, link);
  }
  assert.equal(privateUrl('http://a:bad/notice?page=2'), false);
});

test('an empty credential parameter at the end of a link does not assign the next word', () => {
  assert.equal(privateText('공지 주소 https://shop.example/notice?token= Official notice'), false);
  assert.equal(privateText('공지 주소 https://shop.example/notice?token=Official'), true);
  assert.equal(privateText('공지 token = Official123'), true);
});

// GA1: a quote right after "=" opens the value, so the link must not be cut there and treated as empty.
test('a quoted credential value right after a link is still detected', () => {
  assert.equal(privateText('https://shop.example/notice?token="example123"'), true);
  assert.equal(privateText("https://shop.example/notice?token='example123'"), true);
  assert.equal(privateText('공지 https://shop.example/notice?token="example123" 확인'), true);
  assert.equal(privateText('공지 주소 https://shop.example/notice?token= Official notice'), false);
  assert.equal(privateText('공지 주소 https://shop.example/notice?token=\n다음 줄'), false);
});

// GA1 (r3): inside a quoted link an empty credential followed by "&" or "#" is still empty.
test('an empty credential parameter in the middle of a quoted link is not a secret', () => {
  assert.equal(privateText('Notice "https://shop.example/notice?token=&page=2"'), false);
  assert.equal(privateText("Notice 'https://shop.example/notice?token=&page=2'"), false);
  assert.equal(privateText('Notice "https://shop.example/notice?token=#top"'), false);
  assert.equal(privateText('https://shop.example/notice?token="example123"'), true);
  assert.equal(privateText("https://shop.example/notice?token='example123'"), true);
  assert.equal(privateText('공지 주소 https://shop.example/notice?token= Official notice'), false);
  assert.equal(privateText('공지 주소 https://shop.example/notice?token=Official'), true);
  assert.equal(privateText('공지 token = Official123'), true);
});
