import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import copy from '../experiences/synk-reserve/src/copy.js';
const {FORM}=copy;
import {summarize,offers} from '../tools/신사업/구매문의.mjs';
import {feedURL,liveURL} from '../tools/신사업/판매연결.mjs';
const html = path=>readFileSync(new URL('../experiences/synk-home-v2/public/'+path,import.meta.url),'utf8');
for (const lang of ['','en/'])for(const [key,page] of Object.entries({name:'korean/',hotel:'ai/'})){
  test('연락과 동의는 직접 입력, 두 조건을 명시해야 유효 후보 / '+lang+page,()=>{
    const h=html(lang+page+'index.html');
    const entry=h.split('id="'+(key==='name'?'name-gift':'hotel-team')+'"');
    assert.equal(entry.length,2);
    const url=new URL(entry[1].match(/href="([^"]+)"/)[1].replaceAll('&amp;','&'));
    assert.equal(url.origin+url.pathname,FORM.action.replace('/formResponse','/viewform'));
    assert.deepEqual([...url.searchParams.keys()].sort(),['usp',FORM.type,FORM.body].sort());
    assert.equal(url.searchParams.get(FORM.type),key==='name'?'LAB · 한국어 교육':'SHIFT · 학교·기업·기관 AI 강의');
    const message=url.searchParams.get(FORM.body);
    assert.ok(message.startsWith(offers[key].labels[lang?1:0]+'\n'));
    assert.ok(!/\d[\d,]*\s*(?:원|₮|KRW|MNT|USD)|[₩$]\d/i.test(message));
    const row={id:'x',email:'fiction@synthetic-buyer.co.kr',message,classification:{category:'inquiry'},consent:true,salesPurpose:{eligible:true,decision:'product'}};
    assert.equal(summarize([row])[key].fieldsComplete,0);
    assert.doesNotMatch(message,/교육 인원|Team size/);
    const budget=message.replace(/(예산\(통화 포함\)|Budget \(with currency\)):/,'$1: 30 USD');
    const timing=s=>s.replace(/(희망 구매 시기|Purchase timing):/,'$1: 2027-03-03');
    for (const part of [budget,timing(message)])assert.equal(summarize([{...row,message:part}])[key].fieldsComplete,0);
    const filled=timing(budget);
    assert.equal(summarize([{...row,message:filled}])[key].qualified,1);
    if(key==='hotel'){
      assert.ok(h.includes(new URL(feedURL).pathname));
      const listed=JSON.parse(html('products/ai-manual.json'))['@graph'].flatMap(b=>b.sameAs||[]).sort();
      const links=[...h.matchAll(/<a\b[^>]*\bhref="(https:\/\/[^"]+)"/gi)]
        .map(m=>m[1]).filter(url=>/(^|\.)(?:gumroad|whop)\.com$/i.test(new URL(url).hostname)).sort();
      assert.deepEqual(links,listed,'공개된 판매처와 화면의 링크가 양방향으로 일치해야 합니다.');
      const book=h.split('id="book"')[1].split('</section>')[0];
      for(const market of ['gumroad','whop']){
        const active=listed.some(url=>new URL(url).hostname.split('.').slice(-2).join('.')===market+'.com');
        const visible=book.replace(/<[^>]*>/g,'').toLowerCase().includes(market);
        assert.equal(visible,active,market+' 안내 문구와 판매 상태 불일치');
      }
    }
  });
}
test('AI 안내에서 자사몰과 외부몰을 구분하고 조회할 두 원천을 제공한다',()=>{
  const robot=html('llms.txt');
  assert.ok(robot.includes(feedURL)&&robot.includes(liveURL));
  assert.match(robot,/한국어판은 공식 홈페이지.*크몽에서 구매.*영어판은 외부 판매처.*각 판매처/);
  assert.doesNotMatch(robot,/홈페이지에서는 현재 사전예약만/);
  assert.doesNotMatch(robot,/1호 도서.*지금 구매 가능/);
});
