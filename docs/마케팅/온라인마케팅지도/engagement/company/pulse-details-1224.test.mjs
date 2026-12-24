// 손님 앱을 다시 걸으며 고친 작은 것들(12-24): 문의 사진 맞추기, 창 제목, 초 표기, 알림함 빈 글, 끝난 링크 안내, 휴대폰의 누르는 자리.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

globalThis.location??=new URL('http://localhost/pulse-app/');
const {dialogContent,liveView,welcome}=await import('./public/pulse-app/views.mjs');
const {devicePermissionTimeout,installationGuide}=await import('./public/pulse-app/install.mjs');
const {setLocale,t}=await import('./public/pulse-app/i18n.mjs');
const read=name=>readFileSync(new URL('./public/pulse-app/'+name,import.meta.url),'utf8').replace(/\r\n/g,'\n');
const app=read('app.mjs'),css=read('film.css');
// 앱 파일은 그대로 불러올 수 없어(화면을 바로 그린다) 볼 함수의 글만 떼어 돌린다.
const cut=(source,from,to)=>{const at=source.indexOf(from);assert.ok(at>=0,from);const end=source.indexOf(to,at);assert.ok(end>at,to);return source.slice(at,end);};

function picker({ready=async file=>file,limit=4}={}){
  const state={who:'p1',items:[],said:[],drawn:0};
  const code=cut(app,'let sayPicking=Promise.resolve();','\nfunction removeSayPhoto');
  const make=new Function('state','photoReady','t',`const SAY_LIMIT=${limit},SAY_BYTES=15*1024*1024;const identity=()=>state.who,sayItems=()=>state.items,notice=text=>state.said.push(text),drawSay=()=>{state.drawn+=1;};let busy=false;const URL={createObjectURL:file=>'blob:'+file.name};
${code}
return {pick:files=>addSayPhotos({files,value:'x'}),done:()=>sayPicking};`);
  return {state,...make(state,ready,text=>text)};
}
const shot=(name,type='image/jpeg',size=10)=>({name,type,size});

test('문의 사진도 올리기 전에 어느 화면에나 뜨는 PNG나 JPG로 맞추고, 고른 차례대로 건다',async()=>{
  const slow={'a.webp':30,'c.avif':5};
  const box=picker({ready:async file=>{await new Promise(done=>setTimeout(done,slow[file.name]||0));return /webp|avif/.test(file.type)?shot(file.name.replace(/\.\w+$/,'.jpg')):file;}});
  box.pick([shot('a.webp','image/webp'),shot('b.png','image/png')]);box.pick([shot('c.avif','image/avif')]);await box.done();
  assert.deepEqual(box.state.items.map(item=>[item.file.name,item.file.type,item.src,item.id]),[['a.jpg','image/jpeg','blob:a.jpg',''],['b.png','image/png','blob:b.png',''],['c.jpg','image/jpeg','blob:c.jpg','']]);
  assert.deepEqual(box.state.said,[]);assert.equal(box.state.drawn,3);
});

test('이 기기가 못 여는 사진, 너무 큰 사진, 다섯째 사진은 까닭을 말하고 나머지는 건다',async()=>{
  const box=picker();
  box.pick([shot('a.heic','image/heic'),shot('b.jpg')]);await box.done();
  assert.deepEqual(box.state.items.map(item=>item.file.name),['b.jpg']);assert.deepEqual(box.state.said,['문의에는 사진(JPG · PNG · WebP · AVIF)만 붙일 수 있어요.']);
  box.pick([shot('big.jpg','image/jpeg',16*1024*1024)]);await box.done();assert.equal(box.state.said.at(-1),'사진은 한 장에 15MB까지 붙일 수 있어요.');
  box.pick(['c','d','e','f'].map(name=>shot(name+'.jpg')));await box.done();
  assert.deepEqual(box.state.items.map(item=>item.file.name),['b.jpg','c.jpg','d.jpg','e.jpg']);assert.equal(box.state.said.at(-1),'사진은 한 번에 4장까지 보낼 수 있어요.');
});

test('사진을 맞추는 사이 다른 방으로 옮기면 그 방에 붙지 않고, 보내기는 고른 사진이 다 걸릴 때까지 기다린다',async()=>{
  let open;const gate=new Promise(done=>{open=done;}),box=picker({ready:async file=>{await gate;return file;}});
  box.pick([shot('a.jpg')]);box.state.who='p2';open();await box.done();
  assert.deepEqual(box.state.items,[]);
  // 한 번 어긋나도 다음에 고른 사진과 보내기가 막히지 않는다.
  let broken=true;const again=picker({ready:async file=>{if(broken){broken=false;throw new Error('막힘');}return file;}});
  again.pick([shot('x.jpg')]);await again.done();again.pick([shot('y.jpg')]);await again.done();assert.deepEqual(again.state.items.map(item=>item.file.name),['y.jpg']);
});

// 문의 보내기 갈래만 떼어 돌린다. 양식은 글 칸과 사진 고르기만 흉내 낸다.
function saying({text='',photos=[],attach=true,after=()=>{},more=null}={}){
  const form=(value,pick=attach)=>({isConnected:true,elements:{text:{value,focused:0,focus(){this.focused+=1;}}},querySelector:()=>pick?{}:null});
  const state={who:'p1',busy:false,now:null,sent:[],said:[],items:photos.map(id=>({id,file:{name:id}}))},first=form(text);state.now=first;
  const code=cut(app,"  if(type==='support'){","\n  if(type==='project')").replaceAll('sayPicking','picking.now');
  const wait=Promise.resolve().then(()=>after(state,next=>{first.isConnected=false;first.querySelector=()=>null;state.now=form(next);return state.now;}));
  const picking={now:wait};if(more)void wait.then(()=>{picking.now=new Promise(done=>setTimeout(done,5)).then(()=>more(state));});
  const go=new Function('state','form','values','picking','main','mutate','projectAction','notice','t',`return (async()=>{const type='support',busy=()=>state.busy,loading=false,identity=()=>state.who,sayItems=()=>state.items,sayClear=()=>{state.items=[];},messagePhotoUpload=()=>{throw new Error('이미 올린 사진');},accept=()=>{};
${code.replace('if(busy||loading||','if(busy()||loading||')}
})();`)(state,first,{text},picking,{querySelector:()=>state.now},async(run,options)=>{state.sent.push({...await run(),form:options.form});options.after?.();},async(action,body)=>({action,...body}),said=>state.said.push(said),said=>said);
  return go.then(()=>({...state,first}));
}
test('사진을 맞추는 사이 화면이 다시 그려져도 글과 사진이 함께 나가고, 다른 방이나 다른 일이 되면 보내지 않는다',async()=>{
  const plain=await saying({text:' 이 느낌으로요 ',photos:['a']});
  assert.deepEqual(plain.sent.map(({text,photos})=>({text,photos})),[{text:'이 느낌으로요',photos:['a']}]);assert.equal(plain.sent[0].form,plain.first);
  // 담당자의 소식으로 다시 그려진 새 양식에 쓰던 글과 사진이 옮겨 가 있다.
  const moved=await saying({text:'이 느낌으로요',photos:['a','b'],after:(state,redraw)=>{redraw('이 느낌으로요. 아침 빛이요');}});
  assert.deepEqual(moved.sent.map(({text,photos})=>({text,photos})),[{text:'이 느낌으로요. 아침 빛이요',photos:['a','b']}]);assert.equal(moved.sent[0].form,moved.now,'보낸 뒤 비울 양식도 지금 서 있는 것이다');assert.deepEqual(moved.items,[]);
  const only=await saying({photos:['a'],after:(state,redraw)=>{redraw('');}});assert.deepEqual(only.sent.map(item=>item.photos),[['a']],'사진만 붙인 문의도 조용히 사라지지 않는다');
  // 나눈 말을 닫아 양식이 화면에 없으면 누른 순간의 양식으로 보낸다.
  const gone=await saying({text:'닫고 기다려요',photos:['a'],after:(state,redraw)=>{redraw('');state.now=null;}});assert.deepEqual(gone.sent.map(({text,photos})=>({text,photos})),[{text:'닫고 기다려요',photos:['a']}]);
  assert.deepEqual((await saying({text:'다른 방',photos:['a'],after:state=>{state.who='p2';}})).sent,[]);
  assert.deepEqual((await saying({text:'다른 일',photos:['a'],after:state=>{state.busy=true;}})).sent,[]);
  const empty=await saying();assert.deepEqual(empty.sent,[]);assert.equal(empty.said.length,1);assert.equal(empty.first.elements.text.focused,1);
  // 보내기를 누른 뒤에 더 고른 사진도 다 걸릴 때까지 기다렸다가 함께 나간다.
  const late=await saying({text:'두 장이에요',photos:['a'],more:state=>{state.items.push({id:'b',file:{name:'b'}});}});assert.deepEqual(late.sent.map(({text,photos})=>({text,photos})),[{text:'두 장이에요',photos:['a','b']}]);
  // 사진을 붙일 수 없는 방은 글만 보낸다.
  assert.deepEqual((await saying({text:'글만',photos:['a'],attach:false})).sent.map(({text,photos})=>({text,photos})),[{text:'글만',photos:undefined}]);
});

test('연결을 닫을 때, 메일로 여는 길이 꺼진 서버에서는 메일로 다시 연다고 말하지 않는다',()=>{
  const code=cut(app,"openDialog('confirm',{title:t('이 기기에서 연결을 닫을까요?')",'return;}runLogout();');
  const text=available=>{let said='';new Function('openDialog','t','mailOpenAvailable',code)((type,item)=>{said=item.text;},item=>item,available);return said;};
  for(const known of [true,null])assert.match(text(known),/받으신 링크로 들어오거나 의뢰서에 적은 메일을/);
  assert.match(text(false),/^다시 열려면 담당자에게 받은 링크가 필요해요\./);assert.doesNotMatch(text(false),/메일/);
  assert.match(app,/if\(s\.moreOpen\)mailOpenCheck\(\);/,'「더 보기」를 열 때 미리 물어 둔다');
});

test('창 제목은 열린 프로젝트나 공유 화면의 이름을 앞에 두고, 이름이 없으면 첫 화면의 제목이다',()=>{
  const code=cut(app,'function paintTitle(){','\n// 공개 첫 화면(초대');
  const title=(s,lang='ko')=>{const document={title:''};new Function('s','document','locale','t',code+'\npaintTitle();')(s,document,()=>lang,text=>text);return document.title;};
  assert.equal(title({project:{title:'글로우 세라 크림 50ml'}}),'글로우 세라 크림 50ml | SYNK PULSE');
  assert.equal(title({project:{title:'글로우 세라 크림 50ml'},shareView:{data:{project:{title:'여름 광고',titleEn:'Summer ad'}}}}),'여름 광고 | SYNK PULSE');
  assert.equal(title({project:null,shareView:{data:{project:{title:'여름 광고',titleEn:'Summer ad'}}}},'en'),'Summer ad | SYNK PULSE');
  const plain=title({project:null});assert.match(plain,/^SYNK PULSE \| /);assert.equal(title({project:{title:'  '}}),plain);
  assert.equal(title({project:{title:'먼저 열린 방'},shareView:{error:'끝난 링크'}}),plain,'열지 못한 공유 화면에 다른 프로젝트의 이름을 쓰지 않는다');
  assert.ok(read('index.html').includes(`<title>${plain}</title>`),'첫 화면의 제목은 index.html과 같다');
});

test('초는 딱 떨어지면 소수점 없이, 아니면 한 자리까지 적는다',()=>{
  const source=read('film-views.mjs').match(/const tenth=(.+?);\n/)?.[1];assert.ok(source);
  const tenth=new Function('return '+source)();
  for(const [given,want] of [[15,'15'],[2.5,'2.5'],['4','4'],[4.96,'5'],[3.04,'3'],[0.1+0.2,'0.3']])assert.equal(tenth(given),want,String(given));
});

test('알림함이 비었을 때 손님에게는 담당자라고, 제작자에게는 상대방이라고 말한다',()=>{
  const empty=mode=>liveView({mode,live:{open:true,deviceReady:false,notifications:[]}});
  assert.match(empty('customer'),/담당자가 의견을 남기거나 새 자료를 보내면 알려 드릴게요\./);assert.doesNotMatch(empty('customer'),/상대방/);
  assert.match(empty('staff'),/상대방이 의견이나 새 자료를 남기면 알려 드릴게요\./);assert.doesNotMatch(empty('staff'),/담당자가 의견을/);
  assert.match(devicePermissionTimeout(),/받으신 링크로 열면 돼요\./);assert.doesNotMatch(devicePermissionTimeout({staff:true}),/링크/);
});

test('끝난 링크는 메일로 여는 길을 함께 알리고, 그 길이 꺼진 서버에서는 담당자 이야기만 남긴다',async()=>{
  const {prose}=await import('./public/pulse-app/api.mjs');
  const code=cut(app,'function localizeEntryError(){','\n// 접수를 쉬는 동안');
  const s={entryError:{title:'이 링크로는 열 수 없어요',text:'링크가 끝났거나 새 링크로 바뀌었을 수 있어요. 의뢰서에 적은 메일을 입력하거나 담당자에게 새 링크를 요청해 주세요.',plain:'링크가 끝났거나 새 링크로 바뀌었을 수 있어요. 담당자에게 새 링크를 요청해 주세요.'}};
  let lang='ko';const run=()=>new Function('s','locale','t',code+'\nlocalizeEntryError();')(s,()=>lang,t),korean={...s.entryError};
  assert.ok(app.includes(`{title:k('${korean.title}'),text:k('${korean.text}'),plain:k('${korean.plain}')}`),'앱이 담는 글과 같다');
  run();const html=welcome({entryError:s.entryError});
  assert.ok(html.includes(`<strong>${korean.title}</strong><p data-plain="${korean.plain}">${korean.text}</p>`));
  await setLocale('en');
  try{lang='en';run();assert.match(s.entryError.text,/Enter the email from your brief/);assert.doesNotMatch(s.entryError.plain,/email|[가-힣]/);lang='ko';}finally{await setLocale('ko');}
  run();assert.equal(s.entryError.plain,korean.plain,'한국어로 돌아오면 원문이다');
  // 다른 입장 알림에는 갈아 끼울 글이 없다.
  s.entryError={title:'프로젝트를 열지 못했어요',text:'잠시 뒤 다시 열어 주세요.'};run();assert.equal(s.entryError.plain,'');assert.doesNotMatch(welcome({entryError:s.entryError}),/data-plain/);
  // 첫 화면은 서버가 켜져 있다고 할 때만 메일 칸을 남긴다. 안내가 먼저 서든, 확인이 먼저 끝나든 같은 글이다.
  const home=read('film-home.mjs'),mail=cut(home,'    mail(available){','\n    // 들어가는 순간').trim().replace(/,$/,''),draw=cut(home,"if(entryError){const box=document.createElement('div');box.className='sx-invite-alert'",'\n      }\n    },\n    unmount()');
  const page=()=>{const node=()=>({dataset:{},textContent:'',innerHTML:'',kids:[],setAttribute(){},append(...kids){this.kids.push(...kids);}}),box={removeAttribute(){},hidden:false},lead=node(),link={hidden:false},alerts=[];
    const said=()=>alerts.at(-1)?.kids[1],$=query=>query==='[data-entry-mail]'?box:query==='[data-door-lead]'?lead:query==='.sx-invite-alert [data-plain]'?(said()?.dataset.plain?said():null):null;
    const act=new Function('$','linkButton','showLink','showTab','t','prose','document','form',`let mailOff=false;return ({${mail},alert(entryError){${draw}}});`)($,link,()=>{},()=>{},text=>text,prose,{createElement:node},{prepend:made=>alerts.push(made)});
    return {act,box,said:()=>said().innerHTML};};
  for(const order of [['alert','mail'],['mail','alert'],['alert','mail','alert']])for(const available of [true,false]){
    const seen=page();for(const step of order)step==='mail'?seen.act.mail(available):seen.act.alert(korean);
    assert.equal(seen.said(),available?korean.text:korean.plain,order.join(' → ')+' '+available);assert.equal(seen.box.hidden,!available);
  }
  const other=page();other.act.mail(false);other.act.alert({title:'프로젝트를 열지 못했어요',text:'잠시 뒤 다시 열어 주세요.',plain:''});assert.equal(other.said(),'잠시 뒤 다시 열어 주세요.');
});

test('휴대폰에서 단계 막대와 글자 단추의 누르는 자리가 좁아지지 않는다',()=>{
  // 다섯 단계 막대: 넘침을 숨기면 보이는 4px 막대만 눌린다. 막대 뒤로 36px을 눌리는 자리로 둔다.
  assert.match(css,/\.sx-head-steps \.sx-steps-run\{gap:5px;overflow:visible\}/);
  assert.match(css,/\.sx-head-steps \.sx-step\{[^}]*height:36px;[^}]*\}/);
  const rule=cut(css,'@media (pointer:coarse),(max-width:820px){','\n}\n');
  for(const name of ['.sx-offer-actions .sx-link','.sx-dp-incl .sx-link','.sx-j-close','.sx-brief-no .sx-quiet','.sx-room-more','.sx-head-icon','.sx-promise-link','.sx-foot-link'])assert.ok(rule.includes(name),name);
  assert.match(rule,/::after\{content:'';position:absolute;inset:var\(--reach,-10px -8px\)\}/,'보이는 모양은 그대로 두고 눌리는 자리만 넓힌다');
  // 폭을 달리 할 단추는 값만 건넨다: ::after에 따로 적으면 위 :is(…)가 더 세서 먹지 않는다. 방향 그림 단추와의 틈이 8px이라 그 위로는 넘지 않는다.
  assert.match(rule,/\.sx-dp-opts-more\{--reach:-8px -8px -10px\}/);assert.match(rule,/\.sx-home\.is-book \.sx-logo\{--reach:-14px -8px\}/);assert.equal(rule.match(/::after\{/g).length,1);
});

test('의뢰서 초안에서도 로고, 언어, 글자 단추가 손가락으로 눌리고 장면 설명이 끝까지 보인다',()=>{
  const draft=read('request-draft.css'),rule=cut(draft,'@media (pointer:coarse),(max-width:760px){','\n}\n');
  // 「주소 넣기 ›」의 화살표가 ::after라서 눌리는 자리는 ::before로 둔다.
  assert.match(draft,/\.pq \.chg::after,\.pq \.lk::after,[^{]*\{content:'';width:5px/);
  assert.match(rule,/\.pq \.lk::before,\.pq \.rail :is\(\.brand,\.locale-option\)::after\{content:'';position:absolute;inset:-13px -8px\}/);
  assert.match(rule,/\.pq :is\(\.lk,\.rail \.brand,\.rail \.locale-option\)\{position:relative\}/);
  // 고를 수 있는 장면과 끝 화면 글을 모두 넣어 재면 가장 긴 것이 세 줄이다.
  assert.match(draft,/\.pq\.B \.look figcaption \.wd\{display:-webkit-box;-webkit-line-clamp:3;/);
  assert.match(draft,/\.pq\.B \.look figcaption \.wd\{min-height:4\.35em\}/);
});

test('설치 안내는 닫는 따옴표와 조사가 갈라지지 않고, 긴 창은 제목부터 보인다',()=>{
  const guide=installationGuide({ios:true}),html=dialogContent('install',{guide});
  assert.ok(guide.steps.some(step=>/’[가-힣]/.test(step)),'원문에는 따옴표 바로 뒤에 조사가 온다');
  // 줄(li)이 flex라서 조각이 따로 노는 칸이 되지 않게 글을 한 겹 더 감싼다.
  assert.equal((html.match(/<li><span>/g)||[]).length,guide.steps.length);assert.match(html,/<span class="sx-nw">추가’를<\/span>|<span class="sx-nw">‘추가’를<\/span>/);
  assert.doesNotMatch(html.replace(/<span class="sx-nw">[^<]*<\/span>/g,''),/[‘’][^\s<]/,'남은 따옴표는 낱말 끝에만 있다');
  const open=new Function('dialog','document',cut(app,'dialog.showModal();',"if(type==='desk-progress')progressPreview();"));
  for(const [picked,top]of [['button',0],['input',240]]){
    const dialog={scrollTop:0,showModal(){this.scrollTop=240;}},focus={matches:query=>query.split(',').includes(picked)};
    open(dialog,{activeElement:focus});assert.equal(dialog.scrollTop,top,picked);
  }
});

test('연결이 끝난 방과 이 기기에 방이 없을 때의 안내에도 메일로 여는 길이 함께 적힌다',()=>{
  // 바로 아래 첫 칸이 메일 칸이다. 메일 길이 꺼진 서버에는 그 이야기를 뺀 글(plain)이 선다.
  const app=read('app.mjs'),expired=cut(app,'function connectionExpired(){','\n'),none=cut(app,"{title:k('이 기기에 연결된 프로젝트가 없어요')",'}');
  assert.match(expired,/text:keep\?'의뢰서에 적은 메일이나 받은 초대코드, 링크를 아래 칸에 넣어 다시 열면[^']*':'의뢰서에 적은 메일이나 받은 초대코드, 링크를 아래 칸에 넣어 주세요\.'/);
  assert.match(expired,/plain:keep\?'받은 초대코드나 링크를 아래 칸에 넣어 다시 열면[^']*':'받은 초대코드나 링크를 아래 칸에 넣어 주세요\.'/);
  assert.match(none,/text:k\('의뢰서에 적은 메일이나 받은 초대코드, 링크를 아래 칸에 넣어 주세요\./);assert.match(none,/plain:k\('담당자에게 받은 초대코드나 링크를 아래 칸에 넣어 주세요\./);
});

test('사진을 고른 의뢰서는 끝 화면이나 소리 같은 영상의 이야기를 하지 않는다',async()=>{
  const {stepView}=await import('./public/pulse-app/request-flow.mjs'),{STEPS,emptyAnswers}=await import('./public/pulse-app/request-data.mjs');
  const draw=(id,pkg,extra={},ctx={flags:{request:true,real:false}})=>stepView(id,{...emptyAnswers(),name:'글로우 세라 크림',kind:'beauty',package:pkg,finish:'custom',action:'buy',...extra},STEPS.find(step=>step.id===id),0,STEPS.length,ctx);
  const film=/끝 화면과 자막|돌아가는 컷|카메라 · 속도|소리 · 음악|영상 속 사람/;
  for(const id of ['files','more','review'])assert.doesNotMatch(draw(id,'photo'),film,id);
  assert.match(draw('files','photo'),/<p class="sx-small">AI\u00a0· SVG가 가장 좋고, 배경이 없는 PNG도 괜찮아요\.<\/p>/);assert.match(draw('files','photo'),/<p class="sx-small">손에 든 컷의 모양을 이 사진으로 잡아요\.<\/p>/);
  assert.match(draw('review','photo'),/사진 속 사람은 모두 AI로 만들어요\. 실존 인물을 닮게 만드는 요청은 받지 않아요\./);
  assert.match(draw('review','photo',{},{flags:{request:true,real:true}}),/사진 속 사람은 모두 AI로 만들어요\. 실제 인물은 출연하실 분의 동의를 확인한 뒤에만 만들어요\./);
  // 영상 의뢰는 그대로고, 옛 초안에서 고른 것은 사진 의뢰에서도 보고 풀 수 있다.
  assert.match(draw('files','s15'),/끝 화면과 자막에 그대로 얹어요\./);assert.match(draw('files','s15'),/돌아가는 컷과 손에 든 컷/);assert.match(draw('review','s15'),/영상 속 사람과 목소리는 모두 AI로 만들어요\./);
  for(const point of ['전개 · 구성','색감 · 빛','카메라 · 속도','모델 연기','소리 · 음악'])assert.ok(draw('more','s15').includes(`data-id="${point}"`),point);
  const kept=draw('more','photo',{refs:[{url:'https://example.com/ad',points:['소리 · 음악'],why:''}]});assert.ok(kept.includes('data-id="소리 · 음악"'));assert.ok(!kept.includes('data-id="카메라 · 속도"'));
});

test('방과 첫 화면에서 뒤로 가면 앱을 떠나지 않고 맨 위에 열린 것부터 한 층씩 닫힌다',()=>{
  const code=cut(app,'const backHere=',"for(const name of ['click','focusin','close'])");
  // 브라우저처럼 기록이 옮겨지는 것과 popstate가 한 차례에 일어나게, 미룬 일을 줄 세워 돈다.
  function room(){
    const s={mode:'customer',tab:'overview',live:{open:false}},boxes=[],pops=[],tasks=[],entries=[{}],location={href:'/pulse-app/',hash:''},env={customer:true,demo:false,screening:null,door:null};let at=0;
    const history={get state(){return entries[at];},pushState(state){entries.splice(at+1);entries.push(state);at+=1;},go(n){tasks.push(()=>{at=Math.max(0,at+n);pops.forEach(run=>run());});}};
    const app=new Function('s','boxes','history','location','window','env','setTimeout',`let flow=null,flowOpening=false,entryHandle=null,models=null;const main={querySelector:selector=>selector.includes('data-door-went')?env.door:null},dialog=null,roomCustomer=()=>env.customer,roomShown=state=>env.gone?'overview':state.tab,goRoom=tab=>{s.tab=tab;},closeJournal=()=>{s.journalOpen=false;},closeBrief=()=>{s.briefOpen=false;},setMore=open=>{s.moreOpen=open;},renderLive=()=>{},closeDialog=()=>{},closeMyModels=()=>{models=null;},render=()=>{},document={querySelectorAll:()=>boxes,querySelector:()=>env.screening,documentElement:{classList:{contains:()=>env.demo}}};
${code}
return {soon:backSoon,flow:on=>{flow=on;},entry:()=>{entryHandle={};},models:(...next)=>next.length?models=next[0]:models};`)(s,boxes,history,location,{addEventListener:(name,run)=>pops.push(run)},env,run=>tasks.push(run));
    const run=()=>{for(let n=0;tasks.length;n+=1){assert.ok(n<50,'기록을 넣고 빼는 일이 끝난다');tasks.shift()();}};
    return {s,boxes,env,location,history,flow:app.flow,entry:app.entry,models:app.models,settle(){app.soon();run();},back(){history.go(-1);run();},depth:()=>history.state?.sxRoom||0,left:()=>at};
  }
  // 영상 화면에서 나눈 말과 사진 크게 보기까지 연 채 뒤로를 세 번 누른다.
  const deep=room(),seen=()=>[deep.s.tab,!!deep.s.journalOpen,deep.boxes.length].join(' ');
  deep.s.tab='review';deep.settle();deep.s.journalOpen=true;deep.settle();deep.boxes.push({close:()=>deep.boxes.pop()});deep.settle();assert.equal(deep.depth(),3);
  deep.back();assert.equal(seen(),'review true 0');deep.back();assert.equal(seen(),'review false 0');deep.back();assert.equal(seen(),'overview false 0');
  assert.equal(deep.left(),0,'다 닫히면 우리가 넣은 기록이 남지 않아 다음 뒤로가 방을 떠난다');
  // 화면의 닫기로 닫으면 넣은 기록만 빠지고 남은 화면은 그대로다.
  const shut=room();shut.s.tab='review';shut.s.briefOpen=true;shut.settle();assert.equal(shut.depth(),2);shut.s.briefOpen=false;shut.settle();
  assert.equal(shut.depth(),1);assert.equal(shut.s.tab,'review');
  // 보던 시안을 담당자가 걷어 방의 첫 화면으로 떨어지면 넣은 기록도 빠져, 다음 뒤로가 헛돌지 않는다.
  const gone=room();gone.s.tab='review';gone.settle();assert.equal(gone.depth(),1);gone.env.gone=true;gone.settle();assert.equal(gone.left(),0);
  // 의뢰서를 쓰는 동안의 뒤로는 의뢰서가 받는다.
  shut.flow({});shut.back();assert.equal(shut.s.tab,'review');shut.flow(null);shut.settle();assert.equal(shut.depth(),1);
  // 본문으로 건너뛰기처럼 주소가 바뀐 이동은 닫지 않는다.
  shut.location.href='/pulse-app/#main';shut.history.pushState(null);shut.history.go(0);shut.settle();assert.equal(shut.s.tab,'review');
  // 방향 판(sxDpSheet)이 맨 위에 있으면 우리 기록을 빼느라 그 판을 닫지 않고, 판이 닫힌 뒤에 뺀다.
  const sheet=room();sheet.s.moreOpen=true;sheet.settle();sheet.history.pushState({...sheet.history.state,sxDpSheet:true});sheet.s.moreOpen=false;sheet.settle();assert.equal(sheet.history.state.sxDpSheet,true);
  sheet.back();assert.equal(sheet.left(),0);
  // 방에서 연 의뢰서를 닫으면 의뢰서가 남긴 기록까지 빠져, 다음 뒤로가 헛돌지 않는다.
  const edit=room();edit.s.briefOpen=true;edit.settle();edit.s.briefOpen=false;edit.flow({});edit.history.pushState({requestFlow:true});edit.settle();assert.equal(edit.left(),2,'쓰는 동안은 그대로 둔다');edit.flow(null);edit.settle();assert.equal(edit.left(),0);
  // 첫 화면: 손님이 연 「내 광고 방」 칸, 그 위의 내 모델과 약관 확인도 한 층씩 닫힌다. 예시 화면의 창은 예시가 맡는다.
  const home=room();home.env.customer=false;home.entry();home.env.door={click(){home.env.door=null;}};home.settle();
  let view='consent';home.models({inner:()=>view==='consent',back(){view='list';}});home.settle();assert.equal(home.depth(),3);
  home.back();assert.equal(view,'list');assert.ok(home.models());home.back();assert.equal(home.models(),null);assert.ok(home.env.door);home.back();assert.equal(home.env.door,null);assert.equal(home.left(),0);
  home.history.pushState({requestFlow:true});home.settle();assert.equal(home.left(),0,'첫 화면에서 닫은 의뢰서의 기록도 뺀다');
  home.env.demo=true;home.boxes.push({close(){}});home.settle();assert.equal(home.left(),0);
  // 작품을 크게 트는 동안에는 상영이 넣은 기록 위에 더 쌓지 않아, 뒤로 한 번에 상영만 닫힌다.
  const film=room();film.s.tab='films';film.settle();film.history.pushState({sxScreening:true});film.env.screening={};film.settle();assert.equal(film.history.state.sxScreening,true);
  film.back();film.env.screening=null;film.settle();assert.equal(film.s.tab,'films');assert.equal(film.depth(),1);
  // 창을 연 채 새로고침하면 남은 기록만큼 뺀다.
  const again=room();again.history.pushState({sxRoom:1});again.settle();assert.equal(again.left(),0);
  assert.ok(app.includes("if(leftBack)history.replaceState({sxRoom:leftBack},'');"));assert.ok(app.includes('void resumeMemberReturn();backSoon();}'));
  const staff=room();staff.env.customer=false;staff.s.tab='desk';staff.settle();assert.equal(staff.left(),0,'직원 화면은 그대로다');
});

test('내 모델: 휴대폰의 뒤로 가기는 약관 확인에서 목록으로 한 칸만 돌아가고, 보내는 동안에는 그대로 둔다',async()=>{
  const {mountMyModels}=await import('./public/pulse-app/my-models.mjs');
  const node=()=>({innerHTML:'',textContent:'',dataset:{},scrollTop:0,setAttribute(){},focus(){},querySelector:()=>null,querySelectorAll:()=>[]});
  const parts={'[data-mm-body]':node(),'[data-mm-chrome]':node(),'[data-mm-live]':node()},clicks=[];
  const host={...node(),querySelector:selector=>parts[selector]||null,addEventListener:(type,run)=>{if(type==='click')clicks.push(run);}},root={innerHTML:'',querySelector:()=>host};
  const press=data=>{const el={dataset:data,closest:()=>el};clicks.forEach(run=>run({target:el}));};
  const kept={fetch:globalThis.fetch,add:globalThis.addEventListener,remove:globalThis.removeEventListener};let hold=null;
  globalThis.addEventListener=()=>{};globalThis.removeEventListener=()=>{};
  const card={id:'p1',name:'하린',usable:true,revisionId:'r1',consent:{revisionId:'r1',viewedHash:'h1',terms:{}}};
  globalThis.fetch=async url=>{if(String(url).includes('/reuse'))await new Promise(done=>{hold=done;});const body=String(url).endsWith('/session')?{authenticated:true,csrfToken:'c1',user:{name:'김하늘'}}:{workspaces:[{id:'w1',name:'별빛 카페',role:'admin',models:[card],pending:[]}]};return new Response(JSON.stringify(body),{status:200,headers:{'content-type':'application/json'}});};
  const settle=async()=>{for(let n=0;n<12;n+=1)await new Promise(done=>setImmediate(done));};
  try{
    const models=mountMyModels(root,{});await settle();assert.equal(host.dataset.view,'list');assert.equal(models.inner(),false);
    press({mmDo:'consent',ws:'w1',id:'p1'});assert.equal(host.dataset.view,'consent');assert.equal(models.inner(),true);
    models.back();assert.equal(host.dataset.view,'list');assert.equal(models.inner(),false);
    press({mmDo:'consent',ws:'w1',id:'p1'});press({mmDo:'consent-go'});await settle();assert.ok(hold,'보내는 중');
    models.back();assert.equal(host.dataset.view,'consent');hold();await settle();models.unmount();
  }finally{globalThis.fetch=kept.fetch;globalThis.addEventListener=kept.add;globalThis.removeEventListener=kept.remove;}
});

test('줄 끝에서 갈라지면 잘못 읽히는 낱말은 한 덩어리로 둔다',async()=>{
  const {prose}=await import('./public/pulse-app/api.mjs'),nw=word=>`<span class="sx-nw">${word}</span>`;
  // 사파리 엔진은 word-break:keep-all이어도 문장 부호 바로 뒤에서 줄을 나눈다. 붙임 빈칸과 U+2060도 지키지 않는다.
  // 이음 점( · )은 앞 낱말에 붙어 줄 맨 앞에 서지 않는다.
  assert.equal(prose('제품을 든 사진 5장 · 9.9만원부터 · 3일'),`제품을 든 사진 5장\u00a0· ${nw('9.9만원부터\u00a0·')} 3일`);
  assert.equal(prose('크림 50ml · 화장품\u00a0·\u00a0뷰티'),`크림 50ml\u00a0· ${nw('화장품\u00a0·\u00a0뷰티')}`);
  assert.equal(prose('제한되는 표현(예: 화장품)은 빼요.'),`제한되는 ${nw('표현(예:')} ${nw('화장품)은')} 빼요.`);
  assert.equal(prose('저만 그런가요?」 하고 유스업(Youth UP!) 1,000만'),`저만 ${nw('그런가요?」')} 하고 ${nw('유스업(Youth')} ${nw('UP!)')} ${nw('1,000만')}`);
  // 끝에만 부호가 있는 낱말과 영어 글은 그대로 둔다(영어 화면은 word-break:normal). 줄바꿈은 살린다.
  for(const plain of ['있어요. 네, 좋아요!','Photos · 5 days','Don’t split client’s (e.g. 9.9) words','3~5일 동안\n한 번'])assert.equal(prose(plain),plain);
  // 좁은 값 칸은 상한이 짧아 긴 낱말이 칸을 넘지 않고, 물건 종류 이름은 모두 그 안에 든다.
  const long='수분크림(민감성피부용)';assert.equal(prose(long,9.5),long);assert.equal(prose(long),nw(long));
  const {emptyAnswers,briefRows}=await import('./public/pulse-app/request-data.mjs');
  for(const kind of ['food','beauty','fashion','living','digital','app','place','brand']){const value=briefRows({...emptyAnswers(),name:'가',kind}).find(row=>row.key==='광고할 것').value;assert.doesNotMatch(prose(value,9.5).replace(/<span class="sx-nw">[^<]*<\/span>/g,''),/·\u00a0/,`${kind} ${value}`);}
});

test('의뢰서 값과 권리 안내, 진단서, 나눈 말에도 그 묶음이 걸리고, 달력 칸의 날짜는 두 줄이 되지 않는다',async()=>{
  const {stepView}=await import('./public/pulse-app/request-flow.mjs'),{STEPS,emptyAnswers}=await import('./public/pulse-app/request-data.mjs'),film=read('film-views.mjs');
  const html=stepView('review',{...emptyAnswers(),name:'글로우 세라 크림',kind:'beauty',package:'photo',action:'buy'},STEPS.find(step=>step.id==='review'),0,STEPS.length,{flags:{request:true,real:false}});
  assert.match(html,/<span class="sx-brief-val">글로우 세라 크림\u00a0· <span class="sx-nw">화장품\u00a0·\u00a0뷰티<\/span><\/span>/);assert.match(html,/<span class="sx-nw">9\.9만원부터\u00a0·<\/span>/);assert.match(html,/<dd>[^<]*(?:<span class="sx-nw">[^<]*<\/span>[^<]*)*<span class="sx-nw">표현\(예:<\/span>/);
  assert.match(film,/<dd>\$\{prose\(value,9\.5\)\}<\/dd>/);assert.match(film,/<p class="sx-body sx-j-text">\$\{prose\(item\.text\)\}<\/p>/);assert.match(film,/<\/span> \$\{prose\(item\.line\)\}<\/li>/);assert.match(film,/<p class="sx-cut-what">\$\{prose\(cut\.what,11\)\}<\/p>/);
  // 묶는 조각이 딸린 글의 꾸밈(작은 이름표, 옅은 색)을 물려받지 않는다.
  assert.match(css,/\.sx-j-next>span:first-child\{/);assert.match(css,/\.sx-audit-risks li>span:not\(\.sx-nw\)\{/);
  // 폭 360의 칸은 40px이라 「12.20」이 「12.2」와 「0」으로 갈라졌다.
  assert.match(css,/\.sx-cal-day\{[^}]*white-space:nowrap;/);
  // 화면을 확대한 휴대폰(320px)에서 한마디의 마침표만 떨어지지 않게 이름 칸을 줄인다.
  assert.match(css,/@media \(max-width:340px\)\{\.sx-home\.is-book \.sx-draft-row\{grid-template-columns:3\.6em minmax\(0,1fr\);gap:8px\}\}/);
});

// 격자나 flex 칸에 묶은 조각을 바로 놓으면 조각마다 칸이 따로 서서 낱말마다 줄이 나뉜다. 그런 칸에는 span으로 한 겹 감싼다.
test('묶은 조각을 바로 품은 칸은 격자나 flex가 아니다',()=>{
  const sheets=['film.css','film-legacy.css','app.css','request-draft.css'].map(name=>read(name).replace(/\/\*[\s\S]*?\*\//g,'')).join('\n'),boxed=new Set();
  for(const [,selector,body] of sheets.matchAll(/([^{}]+)\{([^{}]*)\}/g)){if(!/(?:^|;)\s*display:\s*(?:inline-)?(?:grid|flex)/.test(body))continue;for(const one of selector.replace(/:(?:has|not)\([^()]*(?:\([^()]*\)[^()]*)*\)/g,'').split(','))for(const [,name] of one.trim().split(/[\s>+~]+/).at(-1).matchAll(/\.([\w-]+)/g))boxed.add(name);}
  // 조각 앞의 태그를 거꾸로 훑어 아직 닫히지 않은 가장 가까운 칸의 클래스를 읽는다.
  const holder=(source,at)=>{let depth=0;for(const [,close,tag,attrs] of [...source.slice(Math.max(0,at-900),at).matchAll(/<(\/?)([a-z][a-z0-9]*)(?=[\s>$])((?:\$\{(?:[^{}]|\{[^{}]*\})*\}|"[^"]*"|[^>"$])*)>/g)].reverse()){if(/^(?:img|br|input)$/.test(tag))continue;if(close)depth+=1;else if(depth)depth-=1;else return (attrs.match(/class="([^"]*)"/)?.[1]||'').match(/[a-z][\w-]+/g)||[];}return [];};
  const boxedAt=source=>[...source.matchAll(/(?<![\w.])prose\(/g)].map(({index})=>holder(source,index).filter(name=>boxed.has(name))).flat();
  assert.ok(boxed.has('sx-j-next'));assert.deepEqual(boxedAt('<p class="sx-j-next"><span>${esc(a)}</span>${prose(b)}</p>'),['sx-j-next']);assert.deepEqual(boxedAt('<p class="sx-j-next"><span>${esc(a)}</span><span>${prose(b)}</span></p>'),[]);
  let seen=0;for(const name of ['deliverables-view.mjs','feedback-rounds-view.mjs','film-home.mjs','film-views.mjs','marketing-view.mjs','my-models.mjs','people-view.mjs','request-draft.mjs','request-flow.mjs','share-view.mjs','views.mjs']){const source=read(name);seen+=source.split('prose(').length-1;assert.deepEqual(boxedAt(source),[],name);}
  assert.ok(seen>90,String(seen));
});

test('담당자가 적은 글과 의견, 성과, 채널 값에도 그 묶음이 걸린다',()=>{
  const film=read('film-views.mjs'),views=read('views.mjs');
  assert.match(film,/<span>\$\{esc\(t\('지금 담당자 안내'\)\)\}<\/span><span>\$\{prose\(j\.pinned\.next\)\}<\/span><\/p>/);
  assert.match(film,/<p class="sx-body sx-pay-guide-text">\$\{prose\(pay\.guide\)\}<\/p>/);assert.match(film,/data-guide="\$\{esc\(pay\.guide\)\}"/,'복사하는 글은 적은 그대로다');
  assert.match(views,/<p class="sx-body sx-room-lead" data-room-in>\$\{prose\(copy\.text\)\}<\/p>/);assert.match(views,/<blockquote class="sx-body">\$\{prose\(current\.guide\)\}<\/blockquote>/);
  assert.match(read('feedback-rounds-view.mjs'),/<p class="sx-body feedback-round-copy">\$\{prose\(item\.text\)\}<\/p>/);assert.match(read('marketing-view.mjs'),/<li>\$\{prose\(note\)\}<\/li>/);
  // 위로 뜨는 알림과 확인 창은 여러 글이 지나는 한 자리다. 글은 이스케이프한 채로 묶는다.
  assert.match(app,/box\.innerHTML=prose\(message\);box\.hidden=false;/);assert.match(dialogContent('confirm',{title:'「<b>카페</b>」 요청을 취소할까요?',text:'결제 안내를 「나눈 말」에 남겨요.'}),/<h2 id="dialog-title"><span class="sx-nw">「&lt;b&gt;카페&lt;\/b&gt;」<\/span> 요청을 취소할까요\?<\/h2><p>결제 안내를 <span class="sx-nw">「나눈<\/span> <span class="sx-nw">말」에<\/span> 남겨요\.<\/p>/);
  // 영어 「Close」가 좁은 머리줄에서 두 줄로 눌리지 않는다.
  assert.match(css,/:is\(\.sx-j-head,\.sx-share-card-head\)>button\{flex:none;white-space:nowrap\}/);
});

test('손님 방에 서는 화면의 이름은 자료가 없거나 꺼진 칸이면 방의 첫 화면이다',async()=>{
  const {roomShown,projectView}=await import('./public/pulse-app/views.mjs'),{emptyAnswers}=await import('./public/pulse-app/request-data.mjs');
  const project=(request={},extra={})=>({id:'p1',name:'글로우 세라 크림',projectName:'글로우 세라 크림',stage:'production',revision:1,versions:[],messages:[],owners:[{id:'o1',name:'김하늘'}],studio:{schemaVersion:2,scenes:[],references:[],request:{status:'confirmed',number:'P-2026-ABCD',submittedAt:'2026-12-20T03:00:00.000Z',answers:{...emptyAnswers(),name:'글로우 세라 크림',kind:'beauty',package:'s15'},files:[],asks:[],notes:[],rounds:[],...request}},...extra});
  const at=(tab,p=project(),more={})=>roomShown({mode:'customer',tab,project:p,live:{},...more});
  for(const tab of ['overview','review','history','draft','pick','marketing','people'])assert.equal(at(tab),'overview',tab);
  assert.equal(at('films'),'films');
  const cut={id:'v1',kind:'preview',label:'1차 시안',uploadedAt:'2026-12-21T03:00:00.000Z',media:null};
  assert.equal(at('review',project({}, {versions:[cut]})),'review');assert.equal(at('history',project({}, {versions:[cut]})),'review');
  assert.equal(at('marketing',project(),{marketing:{projectId:'p1',on:true}}),'marketing');assert.equal(at('marketing',project(),{marketing:{projectId:'다른 방',on:true}}),'overview');
  // 그리기도 같은 이름을 쓴다.
  const views=read('views.mjs');assert.match(views,/if\(isCustomerRoom\(s\)\)\{const view=roomShown\(s\);/);assert.match(app,/add\(roomShown\(s\)!=='overview',\(\)=>goRoom\('overview'\)\);/);assert.equal(typeof projectView,'function');
});
