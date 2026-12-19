// 같은 메시지에서 당일 표준 보고서와 발견 실험 절만 읽는다. 다른 대화로 거슬러 올라가지 않는다.
export const sources = {
  lead: {name:'PULSE 수주 발굴',role:'사냥꾼',limit:5},
  promo: {name:'SHIFT 무료 홍보',role:'침투자',limit:3},
  partner: {name:'제휴 제안',role:'협상가',limit:2},
  market: {name:'시장 조사와 전략',role:'정보원',limit:1}
};

export function targets(bots) {
  const seen=new Set();
  return Object.entries(sources).map(([desk,{name,limit}])=>{
    const id=bots?.[desk];
    if(!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(id)||seen.has(id)) throw Error('봇 설정 확인');
    seen.add(id);
    return {desk,name,limit,url:'https://grok.com/bot/'+id};
  });
}

// page.evaluate 안에서만 실행한다. 같은 날짜에 정정본이 있으면 맨 아래 보고서를 쓴다.
export function reportBlock({url,name,desk,limit,day,run}){
  if(location.origin+location.pathname!==url||
    !document.querySelector('[aria-label="'+name+'에게 메시지"]'))return null;
  const blocks=document.querySelectorAll('[role=log] [data-bot-message-text="true"] pre');
  for(const node of [...blocks].reverse()){
    const s=(node.querySelector('code')||node).innerText.trim();
    if(s.length>30000||!s.includes('synk-brief-v1'))continue;
    let row;
    try{row=JSON.parse(s);}catch{continue;}
    if(row?.schema!=='synk-brief-v1'||row.day!==day||row.desk!==desk||row.run!==run)continue;
    if(!Array.isArray(row.items)||row.items.length>limit)return null;
    const fields=['org','product','url','evidence','signal','idea','channel','route','date','deadline'];
    const body=run==='daily'?node.closest?.('[data-bot-message-text="true"]')?.innerText:'';
    const start=body?.lastIndexOf('어둠의 마케팅')??-1;
    // 날짜가 다른 블록이나 다른 봇의 보고서와 한 메시지에 섞였으면 제목만 보고 연결하지 않는다.
    const experiment=start<0||body.split('synk-brief-v1').length!==2?'':body.slice(start)
      .split(/\n\s*(?:③|공개 실험안|다음 행동\s*(?:\n|[:：])|\d+\.\s*실적|\{\s*"schema"|\x60\x60\x60|json\s*\n|synk-brief-v1)/i)[0].trim();
    return {schema:row.schema,day,desk,run,...(experiment&&experiment.length<=12000?{experiment}:{}),items:row.items.map(x=>Object.fromEntries(fields.map(k=>
      [k,typeof x?.[k]==='string'&&x[k].length<=700?x[k]:''])))};
  }
  return null;
}

export async function collect(page,{bots,day,run,needed}){
  const reports={};
  const queue=targets(bots).filter(s=>needed.includes(s.desk));
  // 새 창이 늦게 열리면 첫 대화만 비는 경우가 있다. 같은 창에서 누락분만 한 번 더 본다.
  for(const source of [...queue,...queue]){
    const {url,name,desk}=source;
    if(reports[desk])continue;
    const input={...source,day,run};
    try{
      await page.goto(url,{waitUntil:'commit',timeout:16000});
      await page.waitForFunction(n=>document.querySelector('[aria-label="'+n+'에게 메시지"]')&&
        document.querySelector('[role=log] [data-bot-message-text="true"]'),name,{timeout:22000});
      await page.waitForFunction(reportBlock,input,{timeout:4200}).catch(()=>{});
      for(let i=0;i<6;i++){
        const row=await page.evaluate(reportBlock,input);
        if(row){reports[desk]=row;break;}
        // 최근 대화가 길어 화면 위로 밀린 경우. 사용자 브라우저의 다른 탭은 건드리지 않는다.
        const more=await page.evaluate(()=>{
          const log=document.querySelector('[role=log]');
          if(!log)return false;
          const scroller=[log,...log.querySelectorAll('[data-has-overflow-y]')].find(x=>x.scrollHeight>x.clientHeight&&x.scrollTop>0);
          if(!scroller)return false;
          scroller.scrollBy(0,-Math.max(400,scroller.clientHeight*0.85));return true;
        });
        if(!more)break;
        await page.waitForFunction(reportBlock,input,{timeout:680}).catch(()=>{});
      }
    }catch{ /* 읽을 수 없으면 이 봇만 다음 회차에 다시 확인한다. */ }
  }
  return reports;
}
