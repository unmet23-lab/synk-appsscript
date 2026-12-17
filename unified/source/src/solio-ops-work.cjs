'use strict';
// The fixed recipes can only turn typed business records into local files.
const schemas={
  주문:['주문번호','거래처','품목','수량','단위','상태'],
  수업:['일자','과정','수강번호','이름','상태','학습내용','다음과제'],
  원가:['메뉴','재료','매입금액','매입수량','사용수량','단위'],
  현장:['작업번호','장소','일자','공정','작업내용','확인사항','사진']
};
const guide={
  주문:'한 품목에 한 줄을 씁니다. 같은 주문번호에서 같은 품목과 단위는 한 번만 적으세요. 상태가 접수인 것만 거래처별로 합칩니다. 취소와 완료는 제외합니다.',
  수업:'선택한 정산 월의 수업을 정리합니다. 상태는 신청, 출석, 결석, 취소 중 하나입니다. 신청자는 수업별 명단에, 출석과 결석은 수강번호별 월간 보고서에 들어갑니다.',
  원가:'같은 단위로 매입수량과 1인분 사용수량을 적습니다. 예) 떡볶이,떡,5000,1000,200,g. 매입금액은 원화입니다. 원 단위로 올림한 재료비를 합산합니다.',
  현장:'작업번호마다 날짜, 공정, 작업 내역을 적어 주세요. 사진은 납품 폴더의 작업번호 아래에 넣은 JPG 또는 PNG 파일 이름입니다. 한 줄에 한 장씩 적습니다.'
};
const positive=v=>/^[1-9]\d*$/.test(v)&&Number.isSafeInteger(+v);
const day=d=>/^\d{4}-\d\d-\d\d$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
const single=s=>!!s&&s.length<=120&&!/[\x00-\x1f]/.test(s);
const check=v=>{if(!v)throw Error('row');};
const group=(rows,keys)=>Map.groupBy(rows,r=>JSON.stringify(keys.map(k=>r[k])));
const once=(rows,keys)=>check(group(rows,keys).size===rows.length);
function orders(rows){
  check(rows.every(r=>[r.주문번호,r.거래처,r.품목,r.단위].every(single)&&positive(r.수량)&&['접수','취소','완료'].includes(r.상태)));
  once(rows,['주문번호','거래처','품목','단위']);
  const list=[];
  for(const batch of group(rows.filter(r=>r.상태==='접수'),['거래처']).values()){
    const lines=['발주 요청서',batch[0].거래처,''];
    for(const items of group(batch,['품목','단위']).values()){
      const total=items.reduce((a,b)=>a+BigInt(b.수량),0n);
      lines.push(items[0].품목+'  '+total+' '+items[0].단위);
    }
    list.push({name:'발주서 '+(list.length+1)+'.txt',bytes:lines.join('\n')});
  }
  return list;
}
function classes(rows,ctx){
  check(rows.every(r=>day(r.일자)&&[r.수강번호,r.이름,r.과정].every(single)&&['신청','출석','결석','취소'].includes(r.상태)));
  const list=[], current=rows.filter(r=>r.일자.startsWith(ctx.month));
  once(current,['수강번호','과정','일자']);
  for(const batch of group(current.filter(r=>r.상태==='신청'),['일자','과정']).values()){
    const header=batch[0].일자+' '+batch[0].과정;
    list.push({name:'수업준비/명단 '+(list.length+1)+'.txt',bytes:[header+' 신청 명단',...batch.map(r=>'□ '+r.이름+' ('+r.수강번호+')')].join('\n')});
  }
  for(const batch of group(current.filter(r=>['출석','결석'].includes(r.상태)),['수강번호']).values()){
    check(new Set(batch.map(r=>r.이름)).size===1);
    const lines=[batch[0].이름+'님의 '+ctx.month+' 학습 보고서','출석 '+batch.filter(r=>r.상태==='출석').length+'회 / 전체 '+batch.length+'회'];
    for(const r of batch.sort((a,b)=>a.일자.localeCompare(b.일자)))lines.push('',r.일자+' '+r.과정+' '+r.상태,r.학습내용,r.다음과제&&'다음 과제  '+r.다음과제);
    list.push({name:'개별보고서/수강생 '+(list.length+1)+'.txt',bytes:lines.join('\n')});
  }
  return list;
}
function cost(rows){
  const fixed=v=>{check(/^(0|[1-9]\d{0,9})(\.\d{1,3})?$/.test(v)&&+v>0);return BigInt(Math.round(Number(v)*1000));};
  once(rows,['메뉴','재료']);
  const lines=[];
  for(const batch of group(rows,['메뉴']).values()){
    let total=0n;
    lines.push(batch[0].메뉴);
    for(const r of batch){
      check([r.메뉴,r.재료,r.단위].every(single)&&positive(r.매입금액));
      const q=fixed(r.매입수량),cost=(BigInt(r.매입금액)*fixed(r.사용수량)+q-1n)/q;
      lines.push(r.재료+' '+r.사용수량+r.단위+'  '+cost.toLocaleString('ko-KR')+'원');
      total+=cost;
    }
    lines.push('1인분 재료비  '+total.toLocaleString('ko-KR')+'원','');
  }
  return [{name:'메뉴별 원가.txt',bytes:lines.join('\n')}];
}
function reports(rows,ctx){
  const list=[],files=new Map(ctx.files.map(f=>[f.name,f.bytes]));
  once(rows,['작업번호','사진']);
  let n=0;
  for(const batch of group(rows,['작업번호']).values()){
    const base='현장 '+(++n)+'/',lines=[batch[0].장소+' 시공 결과 보고서'];
    for(const [i,r] of batch.entries()){
      check(r.장소===batch[0].장소&&single(r.장소)&&day(r.일자)&&single(r.공정)&&r.작업내용&&/^[가-힣a-zA-Z0-9_-]+$/.test(r.작업번호));
      const bytes=files.get('납품/'+r.작업번호+'/'+r.사진);
      const ext=/^[^/\\]+\.(jpg|jpeg|png)$/i.exec(r.사진)?.[1].toLowerCase();
      check(bytes&&ext&&(ext==='png'?bytes.readUInt32BE(0)===0x89504e47:bytes.readUInt16BE(0)===0xffd8));
      const photo='사진 '+(i+1)+'.'+ext;
      lines.push('',r.일자+' '+r.공정+' ('+photo+')',r.작업내용,r.확인사항);
      list.push({name:base+photo,bytes});
    }
    list.push({name:base+'보고서.txt',bytes:lines.join('\n')});
  }
  return list;
}
const tasks={주문:['거래처별 발주서',orders],수업:['수업 명단과 개인별 학습 보고서',classes],원가:['메뉴별 재료비',cost],현장:['사진이 포함된 시공 결과 보고서',reports]};
function build(ctx){
  const items=[];
  for(const [i,[key,[title,make]]] of Object.entries(tasks).entries()){
    const rows=ctx.tables[key];if(!rows?.length)continue;
    const base={kind:'work',id:'work-'+i,title};
    try{
      const outputs=make(rows,ctx);
      if(outputs.length)items.push({...base,outputs,label:'자료 저장',detail:key+' 표 '+rows.length+'행에서 파일 '+outputs.length+'개를 준비했습니다.\n'+
        outputs.filter(f=>typeof f.bytes==='string').slice(0,4).map(f=>f.bytes.slice(0,450)).join('\n\n')});
      else items.push({...base,blocked:true,detail:'이번에 준비할 자료가 없습니다. '+guide[key]});
    }catch{items.push({...base,blocked:true,detail:key+' 표에 누락되거나 중복된 값이 있습니다. '+guide[key]});}
  }
  return items;
}
module.exports={schemas,guide,build};
