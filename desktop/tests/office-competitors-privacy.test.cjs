'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const {privateText} = require('../src/office-page-privacy.cjs');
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
