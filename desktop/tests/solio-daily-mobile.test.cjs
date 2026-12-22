'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const mobile=require('../src/solio-daily-mobile.cjs');
const now=1797000000000,id='cb12345678faa101',v={op:'export',id,version:2,approved:true};
const fixture=()=>({daily:{customers:[{code:'내부고객',memo:'초콜릿 제외'}]},orders:[{id,version:2,item:'케이크',terms:'공개 조건',count:1,
  date:'2026-12-20',time:'14:00',expires:now+172800000,amount:42000,price:42000}]});
function issue(data){
  const {mobileHtml}=mobile.modify({},data,v,now);
  assert.doesNotMatch(mobileHtml,/내부고객|초콜릿 제외|공개 조건/);
  assert.ok(!JSON.stringify(mobile.view({},data,now)).includes(data.daily.mobile[id].nonce));
  return {...JSON.parse(/id="data"[^>]*>([^<]+)</.exec(mobileHtml)[1]),op:'accept',decision:'approve',amount:8600,approved:true};
}
test('휴대폰은 발급한 회원과 가게에서만 처리하며 옛 요청, 재사용과 기한 초과를 거절한다',()=>{
  const a=fixture(),b=fixture(),old=issue(a),current=issue(a);
  issue(b);
  for(const [data,reply,t] of [[a,old,now],[b,current,now],[a,current,current.expires],[a,{...current,version:3},now],[a,{...current,amount:1.2},now]]){
    assert.throws(()=>mobile.modify({},data,reply,t));
  }
  assert.equal(mobile.modify({},a,{...current,op:'preview'},now).amount,42000);
  assert.throws(()=>mobile.modify({},a,{...current,image:'영수증 원문'},now));
  mobile.modify({},a,current,now);
  assert.equal(a.daily.mobile[id].review.amount,8600);
  assert.ok(!JSON.stringify(a).includes('영수증 원문'));
  assert.equal(a.orders[0].confirmed,undefined);
  assert.throws(()=>mobile.modify({},a,current,now));
});
test('재발급 전 주문 또는 취소된 주문의 검토를 적용하지 않는다',()=>{
  for(const change of [{version:3},{cancelled:true},{confirmed:true},{change:true}]){
    const data=fixture(),reply=issue(data);Object.assign(data.orders[0],change);
    assert.throws(()=>mobile.modify({},data,reply,now));
  }
});
