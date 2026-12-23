import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mergeSnapshots,record,slot} from '../tools/그록마케팅/서버목록.mjs';
import {assess,cues,orderTitles,segment} from '../tools/그록마케팅/광고주근거.mjs';
const now=Date.parse('2026-12-23T08:15:00+09:00'),h=3600000;
const x={url:'https://creativebox.kr/recruit/3456',stamp:'1234567890abcdef',score:17,agency:true,due:'2026-12-24',title:'저장 안 함'};
test('PC 부재 중 사라진 주소만 한 번 합치고 제목을 저장하지 않는다',()=>{
 const state=record(record(null,[x],[],now),[x],[],now+h);
 assert.ok(!JSON.stringify(state).includes('저장 안 함'));
 const items=[];
 assert.equal(mergeSnapshots(state,items,now+3*h).added,1);
 assert.equal(mergeSnapshots(state,items,now+3*h).added,0);
 assert.equal(items[0].fast,1);
 const closed=[{...x,closed:true}];
 assert.equal(mergeSnapshots(state,closed,now+4*h).added,0);
 assert.equal(closed[0].closed,true);
});
test('오래된 목록, 다른 도메인, 마감, 위조된 시간, 본문 필드는 거절한다',()=>{
 const state=record(null,[x,{...x,url:'https://creativebox.kr/recruit/123',due:'2026-12-22'}],[],now);
 assert.equal(mergeSnapshots(state,[],now+25*h).added,0);
 const f=state.frames[slot(now)];
 f.rows.push({...x,url:'https://example.org/recruit/567'},{...x,url:x.url+'?track=1'});
 const items=[];assert.equal(mergeSnapshots(state,items,now).invalid,2);assert.equal(items.length,1);
 assert.equal(items[0].title,undefined);
 f.at+=h;assert.equal(mergeSnapshots(state,[],now).added,0);
});
test('같은 시간의 부분 재조회와 다음 시간 마감 반영',()=>{
 const a=record(record(null,[x],[],now),[],['접근 제한'],now+30000);
 assert.equal(mergeSnapshots(a,[],now+30000).partial.length,1);
 assert.equal(mergeSnapshots(a,[],now+30000).added,1);
 const b=record(a,[{...x,closed:true}],[],now+h);
 assert.equal(mergeSnapshots(b,[],now+h).added,0);
});
test('행사와 제작 파트너 탐색 문구는 다른 근거다. 종료 부정문과 단순 출시를 발주로 세지 않는다',()=>{
 const t='스킨케어 세럼 3종 출시',u='무선 이어폰 영상 제작 파트너 모집',w='앱 출시 마케팅 캠페인 시작';
 assert.equal(assess({title:t}).category,'뷰티');
 assert.equal(segment(u),'전자제품');assert.equal(segment(w),'IT 서비스');
 assert.deepEqual(orderTitles([t,w,u].map(title=>({title}))).map(x=>x.title),[u,w,t]);
 for(const s of ['광고 캠페인 종료','광고를 집행하지 않았다','진행한 광고 캠페인 종료','광고 없이 신제품 출시'])assert.equal(cues(s).campaign,false);
 assert.equal(cues('영상 제작 파트너 모집 마감').creative,false);
 assert.equal(assess({title:'출시'}).rank,0);
});
import {shortlist} from '../tools/그록마케팅/광고주근거.mjs';
import {shortlistNews,confirmNews} from '../tools/그록마케팅/직접광고주.mjs';
test('제작 모집과 채용을 목록 및 원문에서 구분하고 비주력 업종도 남긴다',()=>{
 const url='https://www.newswire.co.kr/newsRead.php?no=1234567';
 const title='가상상점, 영상 제작 파트너 모집',day='2026-12-23';
 const html='<h5><a href="'+url+'">'+title+'</a></h5>';
 assert.equal(shortlistNews(html.replace('파트너 모집','직원 모집')).length,0);
 const detail='<h1>'+title+'</h1><meta property="article:published_time" content="'+day+'T14:00:00+09:00"><div>뉴스 제공</div><span><a href="/">가상상점 <i></i></a></span><div class="release-time">'+day+' 14:00</div><section class="article_column">'+title+'<br></section>';
 const row=confirmNews(shortlistNews(html)[0],{됨:true,끝주소:url,형식:'text/html',글:detail},day);
 assert.equal(row.cues.creative,true);
 assert.ok(shortlist([...Array.from({length:18},(_,i)=>({title:'무선 이어폰 '+i+'종 출시'})),{title:'커피 출시'}]).some(x=>x.title==='커피 출시'));
});
