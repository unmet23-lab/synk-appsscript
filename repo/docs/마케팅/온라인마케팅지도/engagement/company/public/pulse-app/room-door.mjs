// PULSE 방의 문 자리(2026-12-25, 설계 docs/마케팅/PULSE_의뢰흐름_20261104/손끝과선물_설계_20261224.md 6 · 7절).
// 차례마다 문 안에 무엇을 걸고, 문이 닫혀 있는지 열려 있는지, 문 아래에 무엇이 서는지를 여기서 정한다. 들판과 문과 카메라는 door-stage.mjs가, 컷 띠는 cut-strip.mjs가 맡는다.
// 걸 것의 차례: 도착한 영상과 사진 → 만드는 중인 컷 → 장면 이미지 → 작업 소식 → 고른 방향 → 접수한 날의 초안 → 보내 주신 제품 사진 → 모델 장면. 손님의 광고가 늘 먼저이고 모델은 마지막이다.
import {esc,safeUrl} from './api.mjs';
import {t,locale} from './i18n.mjs';
import {reduced} from './motion.mjs';
import {buzz,drag,rubber,zoomed} from './touch.mjs';
import {cutStrip,mountStrip} from './cut-strip.mjs';
import {doorStage,standingStage,pushed,wideNow,TALL,BROAD} from './door-stage.mjs';
import {sceneSet} from './request-data.mjs';
import {noteOf} from './hall.mjs';

// 앱 안 그림(./assets)은 그대로, 그 밖은 같은 출처의 매체 주소만.
const media=value=>typeof value==='string'&&/^\.\/assets\/[\w./-]+$/.test(value)?value:safeUrl(value,{media:true});
// 차례가 나아갈수록 구름이 조금씩 흐른다(장면이 이어지는 하루로 읽히게).
const DRIFT=Object.freeze({write:0,check:1,ask:1,model:2,direction:2,redirect:2,prepare:3,script:3,pay:4,'prepare-images':4,images:5,revise:5,make:6,review:7,deliver:8,done:9});
const LENGTH=Object.freeze({s15:15,s30:30,s60:60});

// ── 이 기기가 본 것 ── 문을 연 것, 받아 둔 것, 이미 본 컷. 서버에는 알리지 않는다(남이 대신 연 문이 손님 화면에서 열려 있지 않게). 못 쓰는 브라우저면 이번 화면에서만 기억한다(memory에는 기기에 적지 못한 것만 남는다: 다른 탭이 적은 것을 이 탭의 옛 기억이 이기지 않게).
const SEEN='synk-pulse-door-v1',memory=new Map();
function readSeen(){try{const kept=JSON.parse(globalThis.localStorage?.getItem(SEEN)||'{}');return kept&&typeof kept==='object'&&!Array.isArray(kept)?kept:{};}catch{return {};}}
export function doorSeen(project){const kept=readSeen()[project];return {...(kept&&typeof kept==='object'?kept:{}),...(memory.get(project)||{})};}
export function markSeen(project,patch){
  if(!project)return;memory.set(project,{...(memory.get(project)||{}),...patch});
  const box=project.startsWith('example:')?null:(()=>{try{return globalThis.localStorage||null;}catch{return null;}})();if(!box)return; // 둘러보기 예시는 기기에 적지 않는다(올 때마다 문이 닫혀 있고, 진짜 방의 기억을 밀어내지 않게)
  // 오래된 방부터 덜어 스무 방까지만 남긴다.
  try{const all=readSeen(),next={...all};delete next[project];next[project]={...(all[project]||{}),...memory.get(project)};const keys=Object.keys(next);for(const key of keys.slice(0,Math.max(0,keys.length-20)))delete next[key];box.setItem(SEEN,JSON.stringify(next));if(readSeen()[project])memory.delete(project);}catch{}
}

// ── 무엇을 거는가 ──
// 한 조각: {id, still 멈춘 그림, clip 움직이는 것, back 바탕 그림, lines 초안 글, tag 이름표, say 아래 한 줄, sec 초, state 컷 상태}
const usable=list=>list.filter(item=>item.still||item.clip||item.back||item.words||item.rows?.length);
function hung(p){
  const cuts=(p.board?.cuts||[]).map(cut=>({...cut,src:media(cut.src),clip:media(cut.clip)})).filter(cut=>cut.src||cut.clip),first=cuts[0]?.src||'';
  // 시안을 받은 뒤 고친 판을 다시 확인하는 동안에는 앞 시안을 걸지 않는다(12-19).
  if(!p.pastPreview){
    const film=media(p.film?.src);if(film)return {kind:'film',go:'review',version:p.film.version||'',list:[{id:`film:${p.film.version||film}`,clip:film,still:first,say:p.film.label||'',...(p.film.trim?{trim:p.film.trim}:{})}]};
    const shots=(p.shots||[]).map((shot,i)=>({id:`shot:${shot?.version||i}`,still:media(shot?.src),say:shot?.label||'',version:shot?.version||''})).filter(shot=>shot.still);
    if(shots.length)return {kind:'shots',go:'review',version:shots[0].version,list:shots.slice(0,12)};
    const pv=p.preview,src=media(pv?.src);
    if(pv?.kind==='video'&&src)return {kind:'film',go:pv.go||'review',version:pv.version||'',list:[{id:`film:${pv.version||src}`,clip:src,still:first,say:pv.label||''}]};
    if(pv?.kind==='image'&&src)return {kind:'shots',go:pv.go||'review',version:pv.version||'',list:[{id:`shot:${pv.version||src}`,still:src,say:pv.label||''}]};
    if(pv?.kind==='media'&&pv.html)return null; // 밖의 주소로만 온 영상은 문 안에 걸 수 없다(지금 화면 그대로)
  }
  const news=(Array.isArray(p.news?.media)?p.news.media:[]).map((item,i)=>({src:media(item.src),video:item.kind==='video',i})).filter(item=>item.src);
  const working=()=>({kind:'news',news:p.news.id,list:news.map(item=>({id:`news:${p.news.id}:${item.i}`,...(item.video?{clip:item.src}:{still:item.src}),tag:t('작업 중'),say:t('아직 만드는 중이에요. 완성본이 아니에요.')}))});
  if(p.state==='make'&&cuts.length){
    // 대표가 보여 드린 컷이 아직 없고 작업 소식에 그림이 있으면 그 소식을 먼저 건다.
    if(news.length&&!cuts.some(cut=>cut.state==='shown'))return working();
    return {kind:'cuts',list:cuts.map(cut=>({id:`cut:${cut.id}`,still:cut.src,clip:cut.state==='shown'?cut.clip:'',sec:cut.sec,state:cut.state,at:cut.at||'',say:cut.state==='making'?t('지금 만들고 있어요'):cut.state==='wait'?t('곧 움직일 그림이에요'):cut.what||''}))};
  }
  if(news.length)return working();
  if(['images','revise','prepare-images'].includes(p.state)&&cuts.length)return {kind:'cuts',go:p.state==='images'?'draft':'',list:cuts.map(cut=>({id:`cut:${cut.id}`,still:cut.src,sec:p.photo?0:cut.sec,say:cut.what||''}))};
  // 한 장만 거는 차례. 앞의 그림을 받지 못하면 다음 차례의 그림이 대신 걸리게(spare) 뒤따르는 것도 함께 싣는다.
  const turn=[],add=(id,still,rest={})=>{if(still)turn.push({id,still,...rest});};
  add('first',media(p.firstShot));if(cuts.length&&p.state==='pay')add(`cut:${cuts[0].id}`,first);
  const d=p.direction,way=d?.chosen||(['redirect','direction'].includes(p.state)?null:d?.options?.find(option=>option.recommended));
  add(`way:${way?.id||''}`,media(way?.src));
  const sketch=p.sketch,back=media(sketch?.back),photo=media(p.files?.[0]?.src),scene=media(p.scene);
  if(back&&!turn.length)return {kind:'sketch',list:[{id:'sketch',back,still:photo,tag:t('초안'),lines:(sketch.lines||[]).filter(Boolean)}]};
  // 보내 주신 사진과 모델 장면은 저희가 만든 광고로 읽히지 않게 무엇인지 적는다.
  add('photo',photo,{tag:t('보내 주신 자료예요'),small:true});
  const who=/model-scene-([a-z]\d+)\.webp$/.exec(scene)?.[1]?.toUpperCase()||'',set=sceneSet(scene);add('scene',scene,{...(set?{set}:{}),...(who?{tag:noteOf(who)}:{})});
  const [top,...rest]=turn;return top?{kind:'one',list:[{...top,...(rest.length?{spare:rest.map(({id,...item})=>item)}:{})}]}:{kind:'empty',list:[]};
}
// ── 선물 문(설계 4절) ── 완성본을 담았거나 받았다고 하신 뒤에 문이 다시 닫히고, 안에 선물이 있다. 이 기기에서 연 뒤에는 완성본과 선물이 한 줄에 선다. 선물이 늘면(늦게 완성한 캐릭터 시트) 문은 다시 닫혀 있다.
// 다시 납품하면 앞에서 연 문은 접어 둔다: 새 완성본을 받으시는 것이 먼저다.
// 글만 바뀐 것은 새 선물로 치지 않는다(문이 다시 닫히지 않게 파일로만 센다).
const given=p=>(p.gifts||[]).filter(item=>!['words','replies'].includes(item.kind));
// 열어 본 것은 파일마다 짧은 이름표로 적는다. 하나를 거두거나 같은 것을 다시 보내도 연 문은 열려 있고, 못 본 파일이 하나라도 오면 닫힌다.
const tagOf=id=>{let sum=5381;for(const char of String(id))sum=((sum*33)^char.codePointAt(0))>>>0;return sum.toString(36);};
const opened=project=>{const kept=doorSeen(project||'').gift;return typeof kept==='string'?kept.split('.').filter(Boolean):[];};
const giftToken=p=>[...new Set([...given(p).map(item=>tagOf(item.id)),...opened(p.projectId)])].slice(0,40).join('.');
export function giftState(p){
  const gifts=given(p);if(!gifts.length)return '';
  const seen=doorSeen(p.projectId||'');
  if(p.state!=='done'&&!(p.got&&seen.kept===p.got.key))return 'later';
  const known=new Set(opened(p.projectId));return gifts.every(item=>known.has(tagOf(item.id)))?'open':'shut';
}
// 문에 걸린 완성본에서 담을 파일: 사진 상품은 이번 사진을 모두 함께, 그 밖에는 걸린 바로 그 파일. 걸린 것이 지난 시안이거나 본편을 밖의 주소로 드렸으면 없다.
const savable=(p,version)=>{const k=p.keepFile;if(!k||!version)return [];return k.files.some(file=>file.id===version)?k.files:(k.each||[]).filter(file=>file.id===version);};
// 선물 하나가 무엇이고(name) 어디에 쓰는지 한 줄(say), 담는 단추의 이름(keep), 띠의 칸 아래에 서는 짧은 이름(short).
const GIFT={
  reel:g=>({short:g.main?t('다른 시작'):g.seconds?t('{seconds}초',{seconds:g.seconds}):t('짧은 판'),name:g.main?t('첫 3초를 바꾼 영상'):g.seconds?t('{seconds}초 영상',{seconds:g.seconds}):t('짧은 영상'),say:g.main?t('본편과 내용은 같고 첫 3초만 달라요. 번갈아 올려 어느 쪽을 더 오래 보는지 비교해 보세요.'):g.seconds?t('광고를 {seconds}초로 줄인 영상이에요. 짧은 광고 자리에 바로 올릴 수 있어요.',{seconds:g.seconds}):t('광고를 짧게 줄인 영상이에요. 짧은 광고 자리에 바로 올릴 수 있어요.')}),
  feed:()=>({short:t('피드'),name:t('피드 사진'),say:t('인스타그램 피드에 맞춘 사진이에요. 그대로 올리시면 돼요.'),keep:t('피드 사진 모두 저장하기')}),
  cover:()=>({short:t('표지'),name:t('영상 표지'),say:t('영상을 올릴 때 첫 화면으로 고르는 그림 세 장이에요.'),keep:t('표지 모두 저장하기')}),
  words:g=>({short:t('글'),name:t('함께 올릴 글'),say:g.photo?t('사진과 함께 올릴 글 세 가지와 해시태그예요. 복사해서 그대로 붙여 넣으세요.'):t('영상과 함께 올릴 글과 해시태그예요. 복사해서 그대로 붙여 넣으세요.'),keep:t('이 글 복사하기')}),
  replies:g=>({short:t('답변'),name:t('댓글과 메시지 답변'),say:t('자주 오는 질문 {count}가지와 바로 붙여 넣을 답변이에요.',{count:g.rows.length}),keep:t('답변 모두 보기')}),
  sheet:()=>({short:t('시트'),name:t('캐릭터 시트'),say:t('캐릭터의 앞모습과 옆모습, 표정을 모았어요. 다음에 다른 것을 만들 때 기준으로 쓰세요.'),keep:t('캐릭터 시트 저장하기')}),
  profile:()=>({short:t('프로필'),name:t('프로필 그림'),say:t('SNS 프로필에 바로 쓰는 캐릭터 그림이에요.'),keep:t('프로필 그림 저장하기')}),
  loop:()=>({short:t('매장용'),name:t('매장 화면용 영상'),say:t('매장 화면에 틀어 두는 소리 없는 가로 영상이에요. 끊기지 않고 계속 이어져요.')}),
  making:()=>({short:t('과정'),name:t('제작 과정 영상'),say:t('확인하신 그림이 광고가 되는 과정을 담았어요. SNS에 만든 이야기로 올려 보세요.')}),
};
// 파일 화면(views.mjs giftsBlock)과 글만 온 방의 칸(film-views.mjs giftCard)이 쓰는 선물 목록: 문 안과 같은 이름, 같은 쓰임이고 종류마다 한 줄이다.
export function giftRows(p){
  const rows=[];
  for(const g of p.gifts||[]){
    let row=rows.find(item=>item.kind===g.kind);
    if(!row){const word=GIFT[g.kind]({...g,photo:p.photo});rows.push(row={kind:g.kind,name:word.name,say:word.say,clip:!!g.clip,files:g.files,items:[]});}
    row.items.push(g);
  }
  return rows;
}
function giftPieces(p,owns,scene=''){
  const first=owns[0]||null,many=owns.length>1;
  const lead=new Map(); // 여러 장인 선물(표지 셋, 글 셋)은 띠에서 한 칸이다: 첫 장의 id가 그 칸이다
  // 영상이 오기 전에 문을 채우는 멈춘 그림: 과정 영상은 확인하신 첫 장면, 나머지는 영상 표지다. 없으면 완성본의 그림을 쓴다.
  const cover=media(p.gifts.find(item=>item.kind==='cover')?.src),start=scene||first?.still||'',wait=g=>g.kind==='making'?start||cover:cover||start;
  const one=g=>{
    const word=GIFT[g.kind]({...g,photo:p.photo}),src=media(g.src);if(!src&&!g.words&&!g.rows)return null;if(!lead.has(g.kind))lead.set(g.kind,g.id);
    return {id:g.id,cell:lead.get(g.kind),...(g.words?{words:g.words,...(g.tags?{tags:g.tags}:{}),copy:[g.words,g.tags].filter(Boolean).join('\n\n')}:g.rows?{rows:g.rows}:g.clip?{clip:src,...(wait(g)?{still:wait(g),poster:true}:{})}:{still:src}),kind:g.kind,short:word.short,name:g.n?`${word.name} ${g.n}`:word.name,n:g.n,count:g.count,say:word.say,keep:word.keep||t('{name} 저장하기',{name:locale()==='ko'?word.name:word.name.charAt(0).toLowerCase()+word.name.slice(1)}),files:g.files,...(g.sound?{sound:true}:{}),...(g.kind==='loop'?{sweep:true}:{}),...(g.kind==='sheet'?{page:true}:{})};
  };
  // 사진 상품의 완성본은 여러 장이다: 표지처럼 한 칸에 묶고, 또 누르면 다음 장이 나온다. 담으면 모두 함께 담긴다.
  const own=owns.map((item,i)=>({...item,cell:first.id,kind:'own',short:t('완성본'),name:many?`${t('완성본')} ${i+1}`:t('완성본'),n:many?i+1:0,count:owns.length,say:t('주문하신 완성본이에요.'),keep:p.photo?t('사진 모두 저장하기'):t('완성본 저장하기'),...(item.clip?{sound:true}:{})}));
  return [...own,...p.gifts.map(one).filter(Boolean)];
}
// 띠의 칸: 여러 장인 것은 한 칸이고, 고르면 몇 번째 장인지 이름 옆에 선다(표지 1/3). 상영 창(premiere.mjs)도 같은 띠를 쓴다.
const called=(item,on)=>item.count>1?on?`${item.short} ${item.n}/${item.count}`:`${item.short} ${item.count}`:item.short||'';
export function stripOf(pieces,pick=''){
  const named=pieces.some(item=>item.cell),now=pieces.find(item=>item.id===pick);
  const face=item=>item.poster?{src:'',clip:item.clip,under:item.still}:{src:item.still||'',clip:item.still?'':item.clip||''};
  if(!named)return {cells:pieces.map(item=>({id:item.id,...face(item),sec:item.sec||0,state:item.state||'',...(item.name?{name:item.name}:{})})),pick};
  return {named:true,pick:now?.cell||pick,label:t('완성본과 선물'),cells:pieces.filter(item=>item.cell===item.id).map(item=>({id:item.id,...face(item),words:item.words||(item.rows||[]).slice(0,4).join('\n'),sec:0,name:item.count>1?`${item.name.replace(/ \d+$/,'')} ${item.count}`:item.name,short:called(item.cell===now?.cell?now:item,item.cell===now?.cell)}))};
}
// 고른 것에 띠를 맞춘다: 칸과 그 이름.
export function markStrip(strip,pieces,id){
  if(!strip)return;const now=pieces.find(item=>item.id===id);if(!now?.cell){strip.mark(id);return;}
  strip.mark(now.cell);for(const item of pieces)if(item.cell===item.id&&item.count>1)strip.call(item.id,called(item.id===now.cell?now:item,item.id===now.cell));
}
// 이미 고른 칸을 또 누르면 그 칸의 다음 장이다(표지 셋, 글 셋). 한 장뿐이면 빈 값.
export function nextInCell(pieces,id){const now=pieces.find(item=>item.id===id),group=now?.cell?pieces.filter(item=>item.cell===now.cell):[];return group.length>1?group[(group.indexOf(now)+1)%group.length].id:'';}
// 띠 위의 한 줄: 얼마나 움직이기 시작했는지. 컷 길이의 합이 상품 길이와 1초 안에서 맞을 때만 초로 말하고, 아니면 컷 수로 말한다.
export function movingLine(cuts,pkg=''){
  const shown=cuts.filter(cut=>cut.state==='shown'),known=cuts.some(cut=>cut.state);if(!known)return '';
  if(!shown.length)return cuts.some(cut=>cut.state==='making')?t('첫 컷을 만들고 있어요'):'';
  if(shown.length===cuts.length)return t('모든 컷이 다 움직여요');
  const sum=list=>list.reduce((total,cut)=>total+(Number(cut.sec)||0),0),total=sum(cuts),whole=LENGTH[pkg]||0;
  if(whole&&Math.abs(total-whole)<=1){const count=Math.max(1,Math.min(whole-1,Math.round(sum(shown)*whole/total)));return t('{total}초 가운데 {count}초가 움직여요',{total:whole,count});}
  return t('컷 {total}개 가운데 {count}개가 움직여요',{total:cuts.length,count:shown.length});
}
// 방의 문 한 장. 제 무대를 쓰는 화면(맞춤 인물, 모델 복도, 밖의 주소로만 온 영상)이면 null.
export function doorOf(p,{main=false}={}){
  if(main||p.state==='model'&&p.proposal)return null;
  const lay=hung(p),project=p.projectId||'',box=giftState(p),files=['film','shots'].includes(lay?.kind)?savable(p,lay.version):[],own=files.length?{...lay.list[0],files}:null;
  if(box==='shut'||box==='open'){
    // 본편을 밖의 주소나 묶음 파일로 드린 방은 문에 걸 완성본이 없다. 그때는 선물만으로 선다.
    const owns=!own?[]:lay.kind==='shots'&&files.length>1?lay.list.map(item=>({...item,files})):[own],pieces=usable(giftPieces(p,owns,media(p.board?.cuts?.[0]?.src))),shut=box==='shut'?'gift':'';
    // 문을 열면 처음 나오는 것: 짧은 판, 없으면 과정 영상, 매장용 영상, 그다음이 그림이다. 띠의 차례는 그대로다. 앞서 연 문에 새 선물이 와서 다시 닫혔으면 새로 온 것 가운데서 고른다.
    const known=opened(project),late=known.length?pieces.filter(item=>!['own','words','replies'].includes(item.kind)&&!known.includes(tagOf(item.id))):[],from=late.length?late:pieces;
    const first=(['reel','making','loop'].map(kind=>from.find(item=>item.kind===kind)).find(Boolean)||from.find(item=>item.kind!=='own')||pieces[0])?.id||'';
    return {kind:'gift',project,keepKey:p.got?.key||'',cells:[],state:p.state,drift:DRIFT[p.state]??0,pieces,pick:first,shut,token:giftToken(p),go:'',version:own?lay.version:'',news:'',sum:'',step:'',
      strip:!shut&&pieces.length>1?stripOf(pieces,first):null,
      hand:shut?t('문을 열고 선물 보기'):t('크게 보기')};
  }
  if(!lay)return null;
  const seen=doorSeen(project),list=usable(lay.list),film=lay.kind==='film',token=film?lay.list[0].id:'';
  // 문 앞에서 바로 담는 완성본(12-25): 걸린 것을 크게 보는 자리와 담는 단추가 같은 파일을 쓴다.
  if(own&&list[0])list[0]=own;
  // 처음 거는 것: 가장 최근에 보여 드린 컷 → 만드는 중인 컷 → 첫 컷.
  const newest=list.filter(item=>item.state==='shown').sort((a,b)=>Date.parse(b.at||0)-Date.parse(a.at||0))[0],pick=(newest||list.find(item=>item.state==='making')||list[0])?.id||'';
  // 닫힌 문: 손님이 볼 차례의 새 영상은 문을 열어야 보인다. 이 기기에서 한 번 연 영상, 이미 확정하셨거나 고치는 중인 영상은 열린 문에 걸려 있다.
  const shut=film&&p.state==='review'&&(p.review||'open')==='open'&&token&&seen.film!==token&&!p.reopened?'film':'';
  const strip=list.length>1?stripOf(list,pick):null;
  // 한 편의 시간 띠에 깔 컷 그림: 확인하신 장면 이미지가 모두 있을 때만. 없으면 한 칸짜리 띠다.
  const cells=film&&p.board?.cuts?.length?p.board.cuts.map(cut=>({id:cut.id,src:media(cut.src),sec:cut.sec})):[];
  return {kind:lay.kind,project,keep:!!own,keepKey:p.got?.key||'',cells:cells.every(cell=>cell.src)?cells:[],state:p.state,drift:DRIFT[p.state]??0,pieces:list,pick,shut,token,go:lay.go||'',version:lay.version||'',news:lay.news&&lay.news!==p.word?.id?lay.news:'',strip,
    sum:lay.kind==='cuts'&&p.state==='make'?movingLine(list,p.pkg):'',
    step:p.make?t(p.make.steps[p.make.now]?.name||''):'',
    // 걸린 자료에 이름이 있으면 손잡이가 그 이름으로 말한다(완성본 자리에 지난 시안이 걸린 방에서도 무엇인지 알게).
    hand:shut?t('문을 열고 영상 보기'):['film','shots'].includes(lay.kind)&&list.length===1&&list[0].say?t('{name} 크게 보기',{name:list[0].say}):film?t('영상 크게 보기'):list.length?t('문 안의 그림 크게 보기'):''};
}
export function doorSeat(door){
  const spec={project:door.project,state:door.state,drift:door.drift,pieces:door.pieces,pick:door.pick,shut:door.shut,token:door.token,kind:door.kind,version:door.version,go:door.go,...(door.keepKey?{keepKey:door.keepKey}:{}),...(door.cells.length?{cells:door.cells}:{})};
  return `<div class="sx-gate-seat" data-gate="${esc(JSON.stringify(spec))}"${door.shut?` data-shut="${esc(door.shut)}"`:''}>${door.hand?`<button type="button" class="sx-gate-hand" data-gate-hand aria-label="${esc(door.hand)}"></button>`:''}</div>`;
}
// 문 아래: 얼마나 움직이는지, 지금 단계(누르면 의뢰서 서랍의 제작 단계), 컷 띠, 고른 컷의 한 줄.
export function doorFoot(door){
  if(door.kind==='gift')return door.strip?`<div class="sx-gate-foot" data-gate-foot data-room-in>${cutStrip(door.strip)}</div>`:'';
  const say=door.pieces.find(item=>item.id===door.pick)?.say||'',told=['cuts','news'].includes(door.kind)||door.kind==='shots'&&door.pieces.length>1||['film','shots'].includes(door.kind)&&['deliver','done'].includes(door.state)&&!door.keep; // 저장할 완성본이 아닌 것이 걸렸으면 무엇인지 화면에도 적는다
  const step=door.step?`<button type="button" class="sx-gate-step" data-room-do="paper" data-paper="make"><span>${esc(t('지금'))}</span> <b>${esc(door.step)}</b></button>`:'';
  const head=door.sum||step?`<p class="sx-gate-sum">${door.sum?`<b>${esc(door.sum)}</b>`:''}${step}</p>`:'';
  const link=door.news?` <button type="button" class="sx-link" data-room-do="journal" data-journal-target="n:${esc(door.news)}">${esc(t('소식 보기'))}</button>`:'';
  const line=told&&(say||link)?`<p class="sx-gate-say"><span data-gate-say aria-live="polite">${esc(say)}</span>${link}</p>`:'';
  return head||door.strip||line?`<div class="sx-gate-foot" data-gate-foot data-room-in>${head}${door.strip?cutStrip({...door.strip,label:door.state==='make'?t('광고의 컷'):''}):''}${line}</div>`:'';
}

// ── 장면과 잇기 ──
// 지금 붙어 있는 자리 하나. 다시 그리면 앞 자리를 버리고 새 자리를 잡되, 장면(그림, 재생, 문)은 그대로 이어진다.
let now=null;
const picks=new Map(); // 방마다 손님이 고른 조각과, 그때 이미 나와 있던 컷
const release=()=>{const last=now;now=null;last?.off();};
export const doorHand=()=>now?.handle||null;
export function mountDoor(host,{animate=true,onOpen=()=>{},onLook=()=>{},onPick=()=>{}}={}){
  const seat=host?.querySelector?.('[data-gate]');if(!seat){release();standingStage()?.sleep();return null;}
  const stage=doorStage(seat);if(!stage)return null;
  const spec=JSON.parse(seat.dataset.gate),before=now?.spec,again=!!before&&before.project===spec.project,fresh=stage.fresh||!stage.shown||!again;release();
  const hand=seat.querySelector('[data-gate-hand]'),stripEl=host.querySelector('[data-cutline]'),sayEl=host.querySelector('[data-gate-say]'),stops=[];

  // 무엇을 걸어 둘까: 손님이 고른 것이 있으면 그대로, 그사이 새로 움직이기 시작한 컷이 있으면 그 컷으로 데려간다.
  const remembered=picks.get(spec.project),shownIds=spec.pieces.filter(item=>item.state==='shown').map(item=>`${item.id}@${item.at}`),fresher=remembered?shownIds.filter(id=>!remembered.shown.includes(id)):[];
  // 닫힌 선물 문 안에 걸어 둔 것은 문이 열린 뒤에도 그대로 걸려 있다.
  const wanted=spec.kind==='gift'&&(spec.shut||!again)?spec.pick:fresher.length?fresher.at(-1).split('@')[0]:remembered&&spec.pieces.some(item=>item.id===remembered.id)?remembered.id:spec.pick;
  const keep=id=>picks.set(spec.project,{id,shown:shownIds});keep(wanted);
  stage.wide(wideNow());stage.put(spec.pieces,wanted);

  const strip=stripEl?mountStrip(stripEl,{pick:id=>{stage.show(id);choose(id);},again:()=>{const id=nextInCell(spec.pieces,stage.id);if(!id)return;buzz('tick');stage.show(id);choose(id);}}):null;
  function tell(id){markStrip(strip,spec.pieces,id);const line=spec.pieces.find(item=>item.id===id)?.say||'';if(sayEl&&sayEl.textContent!==line)sayEl.textContent=line;onPick(spec.pieces.find(item=>item.id===id)||null);}
  const choose=id=>{keep(id);tell(id);};
  tell(wanted);
  if(fresher.length&&again){buzz('set');stripEl?.querySelector(`[data-cut-cell="${CSS.escape(wanted)}"]`)?.classList.add('is-new');}

  // 자리 잡기. 처음에는 조금 멀리서 다가오고, 같은 방에서 차례가 바뀌면 서 있던 곳에서 이어 움직인다.
  const place=ms=>{
    const box=seat.getBoundingClientRect();if(!(box.width>0&&box.height>0)||stage.lifted)return;stage.wide(wideNow());stage.stand(box,{ms,drift:spec.drift});
    // 손이 닿는 자리는 문틀 크기 그대로다(하늘을 누르면 아무 일도 없게).
    if(hand&&stage.aim){hand.style.width=`${(stage.aim.u*BROAD).toFixed(1)}px`;hand.style.height=`${(stage.aim.u*TALL).toFixed(1)}px`;}
  };
  if(fresh){
    const box=seat.getBoundingClientRect();stage.wake();
    if(animate&&!reduced()){const far=.9;stage.stand({left:box.left+box.width*(1-far)/2,width:box.width*far,bottom:box.bottom-box.height*.02,height:box.height*far},{drift:spec.drift-1.5});void stage.root.offsetWidth;place(1500);}else place(0);
  }else{stage.wake();place(before.state!==spec.state||before.shut!==spec.shut?950:420);}
  stage.fresh=false;

  // 문: 닫힌 채 온 것은 닫혀 있고(열려 있던 방에서 이어지면 흔들리며 닫힌다), 그 밖에는 열려 있다.
  let rest=0;const timers=[],later=(run,ms)=>timers.push(setTimeout(run,ms));
  if(spec.shut){
    // 같은 문이 다시 그려진 것이면(소식이 오거나 답이 늦게 와도 방은 새로 그려진다) 닫던 것을 되풀이하지 않는다. 한 번 연 문은 새로 닫는다.
    const same=again&&before.shut===spec.shut&&before.token===spec.token&&stage.shutNow&&stage.root.dataset.glow!=='gone';
    if(!same){stage.shut({swing:!fresh});stage.knockAt=performance.now()+(fresh?1500:1300);}
    // 안에 무엇이 와 있다: 두 번 두드리고 조금 열린 채로 선다. 두드리기 전이나 두드리는 사이에 다시 그려지면 남은 것만 이어 한다.
    const late=performance.now()-(stage.knockAt||0),ajar=feel=>{rest=7;if(stage.door.goal!==rest)stage.door.to(rest,feel);};
    if(reduced()){rest=7;if(stage.door.goal!==rest)stage.door.set(rest);}
    else if(late>=620)ajar({stiffness:130,damping:12});
    else for(const [ms,run]of [[0,()=>stage.door.kick(74)],[190,()=>stage.door.kick(74)],[620,()=>ajar({stiffness:40,damping:11})]])if(ms>late)later(run,ms-late);
  }else if(!stage.lifted&&!stage.opening)stage.bare(); // 막 열리는 중이면 문짝이 옆으로 다 설 때까지 그대로 둔다

  let gone=false;
  const open=()=>{
    if(gone||!spec.shut)return;gone=true;stage.openedAt=performance.now();timers.forEach(clearTimeout);buzz('set');markSeen(spec.project,{[spec.shut]:spec.token});seat.removeAttribute('data-shut');
    onOpen(spec,stage);
  };
  if(hand){
    // 문은 닿는 만큼 열린다. 끝까지 밀지 않아도 되고, 톡 눌러도, Enter로도 열린다.
    let base=0;const width=()=>stage.aim?stage.aim.u*.9:hand.offsetWidth;
    hand.addEventListener('pointerdown',event=>{if(!spec.shut||gone||event.button!==0)return;timers.forEach(clearTimeout);stage.door.to(rest+4,{stiffness:300,damping:26});});
    const settle=()=>{if(spec.shut&&!gone){rest=7;stage.door.to(rest,{stiffness:130,damping:12});}};
    hand.addEventListener('pointercancel',settle);
    stops.push(drag(hand,{axis:'x',slop:5,allow:()=>!!spec.shut&&!gone&&!zoomed(),start:()=>{base=0;buzz('tick');},
      move:way=>{const angle=pushed(way,width());if(base<=12&&angle>12)buzz('tick');base=angle;stage.door.to(angle,{stiffness:460,damping:38});},
      end:(way,velocity,cancelled)=>{if(!cancelled&&(base>31||Math.abs(velocity)>520&&Math.abs(way)>14))open();else settle();}}));
    // 열린 문: 걸린 것이 여럿이면 옆으로 밀어 넘긴다. 끝에서는 버티다 돌아온다. 문은 휴대폰 폭의 셋 중 하나라, 문 옆 하늘에서 시작한 손도 받는다(누르는 자리는 문 그대로다).
    const beside=way=>spec.pieces[spec.pieces.findIndex(item=>item.id===stage.id)+(way<0?1:-1)]||null;
    if(!spec.shut&&spec.pieces.length>1&&spec.kind!=='way'){ // 방향은 way-wipe.mjs가 같은 자리에서 겹쳐 민다
      let from=0;const at=way=>{const x=from+way,next=beside(x);return {x:next?x:rubber(x),next};};
      stops.push(drag(seat,{axis:'x',slop:6,allow:()=>!stage.lifted&&!zoomed(),start:()=>{from=stage.grab();},move:way=>{const {x,next}=at(way);stage.slide(x,next?.id||'');},
        end:(way,velocity,cancelled)=>{const {x,next}=at(way),go=!cancelled&&!!next&&(Math.abs(x)>stage.aim.u*.3||Math.abs(velocity)>380&&Math.sign(velocity)===Math.sign(x));if(go){buzz('tick');choose(next.id);}void stage.land(go,velocity);}}));
    }
    hand.addEventListener('click',()=>{
      if(spec.shut&&!gone){open();return;}
      if(performance.now()-(stage.openedAt||-2000)<1000)return; // 문을 두 번 누르신 것이다: 열리는 문 위로 크게 보기가 덮이지 않게
      if(stage.again()){buzz('tick');strip?.refill?.();return;} // 걸린 것이 오지 않은 문은 크게 보기보다 다시 받기가 먼저다
      onLook(spec,stage);
    });
    // 마우스는 올려 두기만 해도 문이 손가락 한 마디만큼 열린다(누를 수 있다는 표시).
    if(spec.shut&&globalThis.matchMedia?.('(hover:hover)').matches){hand.addEventListener('pointerenter',()=>{if(!gone&&rest)stage.door.to(13,{stiffness:90,damping:13});});hand.addEventListener('pointerleave',()=>{if(!gone&&rest)stage.door.to(rest,{stiffness:90,damping:13});});}
  }
  // 글꼴이 오거나 창이 바뀌어 자리가 달라지면 문도 따라 선다. 자리가 사라지면(다른 화면으로 가면) 장면은 쉰다.
  const box=()=>{const r=seat.getBoundingClientRect();return `${Math.round(r.width)}x${Math.round(r.height)}@${Math.round(r.top-stage.root.getBoundingClientRect().top)}`;};let was=box();
  const fit=()=>{if(!seat.isConnected||now?.seat!==seat)return;const next=box();if(next===was)return;was=next;place(0);};
  if(typeof ResizeObserver==='function'){const watch=new ResizeObserver(fit);watch.observe(seat);watch.observe(stage.root);const main=seat.closest('.sx-room-a');if(main)watch.observe(main);stops.push(()=>watch.disconnect());}
  const owner=seat.closest('#request-root')||seat.ownerDocument.querySelector('#main');
  if(owner&&typeof MutationObserver==='function'){const gonewatch=new MutationObserver(()=>{if(!seat.isConnected&&now?.seat===seat){release();if(!stage.lifted)stage.sleep();}});gonewatch.observe(owner,{childList:true,subtree:true});stops.push(()=>gonewatch.disconnect());}
  if(strip?.refill){const back=()=>strip.refill();globalThis.addEventListener?.('online',back);stops.push(()=>globalThis.removeEventListener?.('online',back));}
  const handle={spec,stage,strip,place,open,tell,choose,stops,get seat(){return seat;}}; // stops: 이 자리를 떠날 때 함께 떼는 일(way-wipe.mjs)
  now={seat,spec,handle,off(){timers.forEach(clearTimeout);stops.forEach(stop=>stop());}};
  return handle;
}
