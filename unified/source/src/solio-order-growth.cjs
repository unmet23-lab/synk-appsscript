'use strict';

const {hash}=require('./solio-ops-sources.cjs');
const {cakeShop}=require('./solio-cake-inquiry.cjs');
const {validDay}=require('./solio-order-shop.cjs');
const {checkUrl}=require('./site-probe.cjs');
const sign=(...values)=>hash(JSON.stringify(values));
const topics=['가게 공지','숏폼','매장'];
function link(address,channel){
  const subject='[케이크 주문 / '+channel+'] 주문 가능 여부 및 진행 방법 문의드립니다';
  const body=['안녕하세요, 주문 진행이 가능한지 먼저 여쭤보려고 연락드렸습니다.','수령일: ','픽업 시각: ','케이크 종류: ','크기: ','수량: ','레터링 문구: '].join('\r\n');
  return 'mailto:'+address+'?subject='+encodeURIComponent(subject)+'&body='+encodeURIComponent(body);
}
function intake(ctx,cards,app){
  if(!cakeShop(ctx.canon))return;
  for(const box of app.boxes){
    const addr=box.label;
    if(!box.id||box.phase!=='complete'||typeof addr!=='string'||addr.length>254||addr.includes('..')||/[\r\n]/.test(addr)||
      !/^[a-z0-9][a-z0-9._+-]{0,63}@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,63}$/i.test(addr))continue;
    const id=sign(box.id,addr),key='intake';
    const card={kind:'work',id:'order-link-'+id,title:'케이크 주문 메일 접수처 확인',detail:addr+
      '\n선택한 주소는 공유할 주문 링크에 그대로 표시됩니다. 고객이 메일 앱에서 내용을 채우고 보내야 접수됩니다.'};
    if(ctx.state[key]!==id)card.choices=[{id:'select',key,value:id,label:'이 주소로 주문 링크 만들기'}];
    else{
      card.choices=[{id:'clear',key,value:null,label:'접수처 선택 해제'}];
      const guide='요청 단계에서는 아직 예약이 확정되지 않으며, 확인 절차를 거쳐 최종 확정 여부를 안내해 드립니다.';
      const links=topics.map(s=>s+'\n'+link(addr,s));
      card.draft=[guide,...links].join('\n\n');
      card.label='게시 위치별 주문 링크 저장';
      card.outputs=[{name:'주문 메일 링크.txt',bytes:card.draft}];
      card.detail+='\n현재 확인 가능한 메일 제목 기준입니다. 입금은 이 목록에서 증빙과 대조한 완납만 셉니다.';
      for(const s of topics){
        const items=app.inbox.filter(m=>!m.closed&&!m.proof?.blocked&&m.t.boxId===box.id&&m.t.subject?.startsWith('[케이크 주문 / '+s+']'));
        const paid=cards.filter(c=>c.channel===s&&c.store===sign(box.id)&&c.settlement?.known&&c.settlement.diff===0);
        card.detail+='\n'+s+' 문의 '+items.length+'건, 완납 '+paid.length+'건';
      }
    }
    cards.push(card);
  }
}
function outreach(ctx,cards){
  const faq=cards.find(c=>c.id==='shop-faq'&&!c.blocked);
  if(!faq?.promotion?.length)return;
  const first=faq.promotion[0];
  const promo='이용 전에 자주 묻는 질문을 먼저 살펴보시면 필요한 정보를 빠르게 확인하실 수 있습니다.\n\n'+faq.promotion.join('\n\n');
  const short=['0~3초  가게 전경과 질문 자막',first.split('\n')[0],
    '3~12초  안내판이나 해당 장소를 보여주며 설명',first.slice(first.indexOf('\n')+1),
    '12~15초  예약 전 확인할 내용으로 마무리','주문을 접수하기 전에 원하시는 세부 조건을 먼저 알려주시기 바랍니다.'].join('\n');
  const id='order-promo',stamp=sign(promo,short);
  const done=ctx.state[id]===stamp;
  cards.push({id,kind:'faq',title:done?'가게 공지와 숏폼 검토 완료':'반복 질문으로 만든 가게 공지와 15초 숏폼',
    detail:'최근 30일 동안 두 번 이상 받은 질문과 가게에서 확인한 안내만 담았습니다. 게시 전 내용과 사진을 확인하세요.',
    draft:promo+'\n\n'+short,outputs:[{name:'가게 공지.txt',bytes:promo},{name:'숏폼 구성.txt',bytes:short}],
    label:'공지와 숏폼 저장',choices:[{id:'reviewed',key:id,value:done?null:stamp,label:done?'검토 표시 취소':'내용을 검토했어요'}]});
}
function sources(ctx,cards){
  const changes=new Map(),notes=new Map();
  for(const line of String(ctx.canon.referenceNotes||'').split(/[;\n]/)){
    const parts=line.split('|').map(s=>s.trim());
    const [kind,day,name,value,url]=parts;
    if(parts.length!==5||!validDay(day)||!name||!value||!/^https:\/\/[^\s?#@]+$/i.test(url))continue;
    try{if(checkUrl(url).protocol!=='https:')continue;}catch{continue;}
    if(kind==='공고'&&day>=ctx.today){
      const id='order-notice-'+sign(name,url);
      const stamp=sign(...parts),done=ctx.state[id]===stamp;
      notes.set(id,{id,kind:'work',title:(done?'서류 준비 표시 완료 ':'공고 준비 ')+name,
        detail:['마감일 '+day,'준비할 서류 '+value,url,'사업계획서 참고 메모에 저장한 정보입니다. 자격과 접수 시간은 원문에서 확인하세요.'].join('\n'),
        choices:[{id:'ready',label:done?'준비 표시 취소':'서류를 준비했어요',key:id,value:done?null:stamp}]});
    }else if(kind==='경쟁사'&&day<=ctx.today){
      const key=sign(name,url);
      changes.set(key,[...(changes.get(key)||[]),{name,day,value,url}]);
    }
  }
  cards.push(...notes.values());
  for(const [key,rows] of changes){
    rows.sort((a,b)=>a.day.localeCompare(b.day));
    const a=rows.at(-2),b=rows.at(-1);
    if(!a||a.value===b.value||new Set(rows.map(r=>r.day)).size!==rows.length)continue;
    cards.push({id:'order-rival-'+key,kind:'work',title:b.name+' 안내 변경 확인',blocked:true,
      detail:[a.day+' '+a.value,b.day+' '+b.value,b.url,'저장한 두 관찰 기록입니다. 원문을 확인하고 우리 가게의 가격과 포함 조건도 함께 비교하세요.'].join('\n')});
  }
}
function growth(ctx,cards,app){
  intake(ctx,cards,app);
  outreach(ctx,cards);
  sources(ctx,cards);
  const demand=cards.find(c=>c.id==='shop-faq')?.demand;
  if(demand)cards.push({kind:'work',id:'order-demand',title:'문의가 늘어난 주제 '+demand.field,blocked:true,
    detail:'최근 7일 '+demand.current+'건, 그 전 7일 '+demand.previous+'건입니다. '+demand.location+'에 답을 추가하고 다음 주 문의 건수를 비교해 보세요.'});
}
module.exports={growth};
