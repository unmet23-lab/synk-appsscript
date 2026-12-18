'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {groupOf,trials,start,end,plan,accountLink} = require('../tools/SNS편성확인.cjs');
const yt = require('../tools/유튜브편성확인.cjs');
const {accounts} = require('../docs/마케팅/sns-계정.json');
const {원고주소적용} = require('../tools/lib/지금걸주소.js');

test('기존 유튜브와 세 플랫폼의 계정별 방문 주소가 서로 다르고 다시 붙여도 같다',()=>{
  const keys = [...Object.keys(yt.groupOf),...Object.keys(groupOf)];
  const links = keys.map(k=>accountLink(k,'https://synk.im/prompts/?lang=mn&from=old#item',accounts));
  assert.equal(new Set(links).size,52);
  for (const [i,k] of keys.entries()) {
    assert.equal(links[i],'https://synk.im/prompts/?lang=mn&from='+k+'#item');
    assert.equal(accountLink(k,links[i],accounts),links[i]);
    if(groupOf[k]) assert.equal(Boolean(accounts[k].dailyLine),groupOf[k]==='주력');
  }
  for(const bad of ['https://synk.im.example.org/','https://synk.im/?from=qa','https://synk.im/?nocount=1','https://synk.im/?synk_ref=xyz']) {
    assert.throws(()=>accountLink('lab-tiktok',bad,accounts));
  }
  assert.throws(()=>accountLink('yuhobuilds-tiktok','https://synk.im/',accounts));
});
test('각 시장에 두 자리만 두고 보류, 중복, 종료를 구분한다',()=>{
  const account='lab-uz-instagram', time=Date.parse(trials[account][0]), r={account,time,state:'보류'};
  assert.equal(plan(start,[]).slots.length,4);
  assert.equal(plan(start,[r]).slots[0].action,'신규 제외');
  assert.equal(plan(start,[r,r]).slots[0].action,'중복 확인');
  assert.equal(plan(start,[{...r,time:time+1,state:'원고'}]).확인필요.length,1);
  assert(plan(end,[r]).slots.every(x=>x.action==='시험 종료'));
});
test('계정별 자동 끝줄을 중복 없이 만들고 다른 브랜드가 섞이면 멈춘다',()=>{
  const s={브랜드:'synkbrief',언어:'ko',채널:'youtube',계정:'synkbrief-youtube'};
  const a=원고주소적용('첫 문장',s);
  assert.match(a.본문,/\?from=synkbrief-youtube$/);
  assert.deepEqual(원고주소적용(a.본문,s,{이전끝줄:a.자동끝줄}),a);
  assert.equal(원고주소적용(a.본문,s).본문,a.본문);
  assert.throws(()=>원고주소적용('첫 문장',{...s,계정:'yuhobuilds-youtube'}));
});
