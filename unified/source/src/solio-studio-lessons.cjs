'use strict';
const {randomBytes}=require('node:crypto');
const {hash}=require('./solio-ops-sources.cjs');
const {validDay}=require('./solio-order-shop.cjs');
const sources={
  주문:{groups:['품목','상태'],values:['수량'],filter:'상태',allowed:['접수','취소','완료'],unit:'단위',id:['주문번호','거래처','품목','단위']},
  영업진행:{groups:['단계'],values:[],filter:'단계',allowed:['문의','상담','계약','매출확인','종료'],date:'변경일',id:['건번호']},
  게시반응:{groups:['날짜','게시키'],values:['방문','체험'],date:'날짜',id:['게시키','날짜']},
  작업비:{groups:['건번호'],values:['작업분','수정분','기타비용'],id:['건번호']}
};
function check(ok,msg='업무에 필요한 표와 조건을 확인하세요.'){if(!ok)throw Error(msg);}
function normalize(v){
  const shape=typeof v.sheet==='string'&&Object.hasOwn(sources,v.sheet)&&sources[v.sheet];
  check(shape&&shape.groups.includes(v.group)&&['건수',...shape.values].includes(v.value)&&
    (v.filter===''||shape.allowed?.includes(v.filter))&&['높은 순','낮은 순'].includes(v.sort)&&
    Number.isInteger(v.day)&&v.day>=0&&v.day<=6&&['전체',...(shape.date?['지난 7일']:[])].includes(v.period));
  const {sheet,group,value,filter,sort,day,period}=v;
  return {sheet,group,value,filter,sort,day,period};
}
const title=l=>[l.sheet,l.filter,l.period,l.group+'별 '+l.value+' '+l.sort].filter(Boolean).join(' / ');
const shift=(d,n)=>new Date(Date.parse(d)+n*86400000).toISOString().slice(0,10);
function run(ctx,l,asOf){
  const src=sources[l.sheet],table=ctx.tables[l.sheet],seen=new Set(),groups=new Map();
  check(table?.length,'연결한 표에 자료가 없습니다.');
  const first=shift(asOf,-7);
  let used=0;
  for(const row of table){
    const key=src.id.map(k=>row[k]);
    check(key.every(x=>typeof x==='string'&&x.trim())&&!seen.has(JSON.stringify(key)),'번호나 필수 항목의 중복과 누락을 확인하세요.');
    seen.add(JSON.stringify(key));
    if(src.date){
      const d=row[src.date];check(validDay(d),'날짜가 맞지 않아 집계를 멈췄습니다.');
      if(l.period==='지난 7일'&&(d<first||d>=asOf))continue;
    }
    if(src.filter){
      check(src.allowed.includes(row[src.filter]),'표에 새 상태가 있습니다. 조건을 다시 확인하세요.');
      if(l.filter&&row[src.filter]!==l.filter)continue;
    }
    const name=row[l.group],unit=l.value==='수량'?row[src.unit]:'';
    check(typeof name==='string'&&name.trim()&&name.length<=80&&!/[\r\n]/.test(name)&&typeof unit==='string'&&unit.length<=12);
    const n=l.value==='건수'?'1':row[l.value];
    check(/^(0|[1-9]\d{0,11})$/.test(n),'빈칸이나 잘못된 숫자가 있어 합계를 내지 않았습니다.');
    const id=JSON.stringify([name,unit]);
    const prior=groups.get(id)||{name,unit,n:0n};
    prior.n+=BigInt(n);groups.set(id,prior);used++;
  }
  check(groups.size<=250,'분류 결과가 250개를 넘습니다. 조건을 좁혀 주세요.');
  const sorted=[...groups.values()].sort((a,b)=>a.unit.localeCompare(b.unit,'ko')||
    (a.n===b.n?a.name.localeCompare(b.name,'ko'):(a.n>b.n?-1:1)*(l.sort==='높은 순'?1:-1)));
  return [title(l),l.period==='지난 7일'?first+' ~ '+shift(asOf,-1):'현재 표 전체 기준',
    used+'행을 집계했습니다.'+(l.value==='수량'?' 같은 단위 안에서만 정렬했습니다.':''),...sorted.map(g=>g.name+'   '+g.n.toLocaleString('ko-KR')+g.unit)].join('\n');
}
function training(ctx,lessons=[],command=null){
  let changed=false,preview='',stamp='';
  if(command){
    if(command.op==='preview'||command.op==='save'){
      const spec=normalize(command.spec);
      preview=run(ctx,spec,ctx.today);stamp=hash(JSON.stringify([spec,preview]));
      if(command.op==='save'){
        check(command.stamp===stamp,'결과가 달라졌습니다. 다시 미리 보세요.');
        check(lessons.length<10&&!lessons.some(l=>JSON.stringify(normalize(l))===JSON.stringify(spec)),'같은 업무가 이미 있거나 10개를 모두 사용했습니다.');
        lessons=[...lessons,{...spec,id:randomBytes(8).toString('hex'),enabled:true,start:ctx.today}];
        changed=true;preview='';stamp='';
      }
    }else{
      check(['toggle','delete'].includes(command.op)&&lessons.some(l=>l.id===command.id));
      lessons=command.op==='delete'?lessons.filter(l=>l.id!==command.id):lessons.map(l=>l.id===command.id?{...l,enabled:!l.enabled,start:ctx.today}:l);
      changed=true;
    }
  }
  const cards=[],list=[];
  for(const l of lessons){
    const due=shift(ctx.today,-((new Date(ctx.today).getUTCDay()-l.day+7)%7));
    let status=l.enabled?'다음 실행을 기다립니다.':'중지됨';
    if(l.enabled&&validDay(l.start)&&due>=l.start){
      const label=due+'  '+title(l);
      const card={id:'lesson-'+l.id,kind:'work',title:label};
      try{
        const report=run(ctx,normalize(l),due);
        status=due+' 보고서 준비 완료';
        Object.assign(card,{detail:report.slice(0,1800),label:'보고서 저장',outputs:[{name:'업무 보고서 '+due+' '+l.id+'.txt',bytes:due+'\n'+report}]});
      }catch(e){status=e.message;Object.assign(card,{blocked:true,detail:status});}
      cards.push(card);
    }
    list.push({id:l.id,title:title(l),day:l.day,enabled:l.enabled,status});
  }
  return {lessons,changed,cards,view:{list,preview,stamp,sources}};
}
module.exports={training};
