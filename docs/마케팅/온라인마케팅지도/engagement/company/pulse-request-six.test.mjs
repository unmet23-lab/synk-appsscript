// 의뢰서 여섯 장(하늘 3판, 2026-12-05): 12-03 진단의 「이번 주 흐름 줄이기」(유호님 「웅 부탁해」)를 의뢰서에 옮긴 규칙을 지킨다.
// 칸이 하나뿐이던 이름 화면은 자료 화면 맨 위로, 날짜 화면은 보내기 전 확인 화면으로 합쳤다. 페이지 주소가 있으면 거기서 볼 수 있는 사진은 「있으면」이고,
// 느낌 · 과감함 · 목소리는 의뢰서에서 묻지 않는다(방향 두 안을 보신 뒤에 정한다). 설계는 docs/디자인/PULSE고객앱_다시짓기_20261203/하늘_짓기.md.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

globalThis.location??=new URL('http://localhost/pulse-app/');
const {stepView}=await import('./public/pulse-app/request-flow.mjs');
const {STEPS,OLD_STEPS,SLOTS,emptyAnswers,needOf,hasPage,pageLinkOk}=await import('./public/pulse-app/request-data.mjs');
const flow=readFileSync(new URL('./public/pulse-app/request-flow.mjs',import.meta.url),'utf8');
const stepOf=id=>STEPS.find(step=>step.id===id);
const render=(id,answers,ctx={})=>stepView(id,{...emptyAnswers(),...answers},stepOf(id),0,STEPS.length,ctx);
const PAGE='https://example.com/shop';

test('여섯 장: 이름은 자료 화면으로, 날짜는 확인 화면으로 옮기고, 옛 초안의 단계는 새 자리로 잇는다',()=>{
  assert.deepEqual(STEPS.map(step=>step.id),['what','where','files','more','model','who','review'],'모델 화면은 내 모델 · 맞춤 인물일 때만 선다');
  assert.equal(OLD_STEPS.name,'files');assert.equal(OLD_STEPS.when,'review');
  for(const id of ['message','words','feel'])assert.equal(OLD_STEPS[id],'more',id);
  assert.equal(/views\.(name|when)\b|^\s+(name|when)\(a,step,i,n/m.test(flow),false,'옛 두 화면은 남지 않는다');
});

test('페이지 주소가 있으면 사진 칸만 「있으면」이 되고 「지금 없어요」가 빠진다. 로고는 그대로 「꼭」이다',()=>{
  const front=SLOTS.product.find(slot=>slot.id==='front'),logo=SLOTS.product.find(slot=>slot.id==='logo');
  assert.equal(hasPage({pageUrl:PAGE}),true);assert.equal(hasPage({pageUrl:'없어요'}),false,'점이 없는 낱말은 주소가 아니다');
  assert.equal(needOf({pageUrl:''},front),true);assert.equal(needOf({pageUrl:PAGE},front),false);assert.equal(needOf({pageUrl:PAGE},logo),true);
  const bare=render('files',{kind:'food'}),paged=render('files',{kind:'food',pageUrl:PAGE});
  assert.ok(bare.includes('data-do="none" data-id="front"'),'주소가 없으면 사진도 「지금 없어요」를 고를 수 있다');
  assert.equal(paged.includes('data-do="none" data-id="front"'),false);assert.ok(paged.includes('data-do="none" data-id="logo"'));
  const at=key=>paged.indexOf(key);
  assert.ok(at('data-bind="name"')>0&&at('data-bind="name"')<at('data-bind="pageUrl"')&&at('data-bind="pageUrl"')<at('class="sx-slot '),'이름, 주소, 자료 칸 차례');
  assert.ok(flow.includes("if(bind==='pageUrl')redrawNeeds();"),'주소를 적거나 지우면 사진 칸을 바로 다시 그린다');
});

test('주소로 보는 글은 모두 보낼 때도 받히고, 서버가 거절할 글이면 보내기 전에 자료 화면의 주소 칸으로 데려간다(3판 검수 Fable P2 · 다시 검수 P3)',()=>{
  assert.equal(hasPage({pageUrl:'예시.제품 검색하면 나와요'}),false,'빈칸 섞인 검색어는 주소가 아니다');
  assert.equal(hasPage({pageUrl:'smartstore.naver.com/omitok'}),true);
  // 사진을 「있으면」으로 바꾸는 주소(hasPage, 판정은 pulse-url-optional-photos가 지킨다)는 보낼 때 막히지 않는다.
  for(const ok of ['한글.kr','example.com:8080/a','www.instagram.com/example_shop','  https://smartstore.naver.com/omitok  ']){assert.equal(hasPage({pageUrl:ok}),true,ok);assert.equal(pageLinkOk(ok),true,ok);}
  for(const no of ['','없어요','예시샵','@example_shop','네이버에서 예시샵 검색','a b.com','javascript:alert(1)','https://kim:pw@example.com/x'])assert.equal(hasPage({pageUrl:no}),false,no);
  for(const ok of ['','  ','smartstore.naver.com/omitok','https://example.com/a','http://example.com/a','https://example.com/my shop'])assert.equal(pageLinkOk(ok),true,ok);
  for(const bad of ['예시.제품 검색하면 나와요','javascript:alert(1)','https://kim:pw@example.com','네이버에서 예시샵 검색','naver.com 검색'])assert.equal(pageLinkOk(bad),false,bad);
  // 크롬 · 엣지의 URL은 주인 이름의 빈칸을 %20으로 바꿔 받아 준다(12-05 엣지에서 잼). 그런 너그러운 URL이어도 서버(node)가 거절할 글은 막는다.
  const Real=globalThis.URL;
  globalThis.URL=class{constructor(s){const m=/^([a-z][a-z0-9+-]*:)\/*([^/?#]*)/i.exec(String(s));this.protocol=m[1].toLowerCase();this.username='';this.password='';this.hostname=m[2].replace(/ /g,'%20');}};
  try{
    for(const bad of ['네이버에서 예시샵 검색','예시.제품 검색하면 나와요','a b.com']){assert.equal(pageLinkOk(bad),false,`너그러운 URL · ${bad}`);assert.equal(hasPage({pageUrl:bad}),false,`너그러운 URL · ${bad}`);}
    assert.equal(pageLinkOk('smartstore.naver.com/omitok'),true);assert.equal(hasPage({pageUrl:'smartstore.naver.com/omitok'}),true);
  }finally{globalThis.URL=Real;}
  assert.ok(flow.includes("!pageLinkOk(a.pageUrl)?{step:'files',bind:'pageUrl',text:k('적어 주신 주소를 다시 확인해 주세요')}"),'보내기 단추가 주소 칸을 짚는다');
});

test('「지금 없어요」를 눌러 둔 사진 칸도 주소가 있는 동안은 「있으면」 차림이고, 주소를 지우면 다시 선다(3판 검수 Fable P2)',()=>{
  const slots={front:{none:true,files:[]}};
  const paged=render('files',{kind:'food',pageUrl:PAGE,slots}),bare=render('files',{kind:'food',slots});
  const front=html=>html.slice(html.indexOf('data-slot="front"')-60,html.indexOf('</article>',html.indexOf('data-slot="front"')));
  assert.equal(/is-none/.test(front(paged)),false);assert.equal(front(paged).includes('나중에 보내 주세요'),false);
  assert.ok(/is-none/.test(front(bare)));assert.ok(front(bare).includes('나중에 보내 주세요'));
});

test('느낌 · 과감함 · 목소리는 의뢰서에서 묻지 않고, 마무리 화면은 방향 두 안을 본 뒤에 정해도 된다고만 말한다',()=>{
  assert.equal(/data-do="(win|bold|voice)"/.test(flow),false);
  const more=render('more',{kind:'food',package:'s15',finish:'custom'});
  assert.ok(more.includes('느낌과 목소리는 방향 두 안을 보신 뒤에 정하셔도 돼요.'));
  assert.equal(/함께 골라요/.test(more),false,'방향 판에 목소리 칸이 생기기 전에는 고른다고 약속하지 않는다');
  // 12-18 핵심 세 칸: 기억했으면 하는 한 가지(oneThing)는 맨 위 세 칸에 한 번만 있고, 꼭 들어갈 말은 화면에 그대로 넣을 글로 따로 한 칸이다.
  assert.ok(more.indexOf('data-bind="screenText"')>0&&more.split('data-bind="oneThing"').length===2&&more.indexOf('data-bind="oneThing"')<more.indexOf('data-bind="screenText"')&&!more.includes('data-bind="endLine"'),'꼭 들어갈 말 한 칸');
  // 비워 두면: 추천 목록의 「문구 한 줄 · 담당자가 써서 미리 보여 드려요」와 같은 약속(3판 검수 Fable P2).
  assert.ok(more.includes('비워 두시면 담당자가 써서 미리 보여 드려요.'));assert.equal(more.includes('이름만 얹어요'),false);
  // 사진 주문에는 방향 두 안도 목소리도 없다. 첫 장을 먼저 보여 드린다(3판 검수 A1 · Fable P1).
  const photo=render('more',{kind:'food',package:'photo',finish:'custom'});
  assert.ok(photo.includes('비워 두신 것은 저희가 골라 첫 장으로 먼저 보여 드려요.'));
  assert.equal(/방향 두 안|목소리/.test(photo),false);
});

test('옛 초안에 적어 둔 끝 문구는 값이 있을 때만 그 칸을 남겨 고치거나 지울 수 있고, 「마지막 화면」 알약을 따라 켜지고 꺼진다(3판 검수 Fable P2 · 다시 검수 P2)',()=>{
  const base={kind:'food',package:'s15',finish:'custom'};
  const lined=render('more',{...base,endCard:'line',endLine:'오늘 한 캔 어때요'});
  assert.ok(lined.includes('<div data-end-line><label')&&lined.includes('data-bind="endLine"'),'한 줄이면 보인다');
  assert.equal(render('more',{...base,endCard:'line'}).includes('data-bind="endLine"'),false,'새 의뢰서에는 없다');
  // 「로고만」이면 요약에도 안 보이니 칸을 숨겨 두고, 그 화면에서 「로고 + 한 줄」을 누르면 다시 켠다(화면을 떠났다 오지 않아도 고치거나 지울 수 있게).
  const logo=render('more',{...base,endCard:'logo',endLine:'오늘 한 캔 어때요'});
  assert.ok(logo.includes('<div data-end-line hidden><label')&&logo.includes('data-bind="endLine"'),'로고만이면 숨겨 둔다');
  assert.ok(/end\(el\)\{[^}]*\.forEach\([^)]*\)\);const line=form\.querySelector\('\[data-end-line\]'\);if\(line\)line\.hidden=a\.endCard==='logo';/.test(flow),'알약을 바꾸면 칸도 같이 켜고 끈다');
  assert.equal(render('more',{...base,package:'photo',endCard:'line',endLine:'오늘 한 캔 어때요'}).includes('data-bind="endLine"'),false,'사진에는 마지막 화면이 없다');
});

test('확인 화면의 받고 싶은 날: 두 알약이 먼저, 달력은 접혀 있고, 다른 날을 골라 두었으면 펼친 채 그린다',()=>{
  const closed=render('review',{kind:'food',package:'s15'});
  assert.match(closed,/<div class="sx-q-when" data-in><div class="sx-sub"><span class="sx-small">받고 싶은 날<\/span><div class="sx-duo is-picks"><button type="button" class="sx-chip "[^>]*data-do="recdate">추천 날짜 · /);
  assert.ok(closed.includes('<details class="sx-q-cal" data-cal-box><summary class="sx-small">달력에서 고르기</summary>'));
  assert.ok(closed.indexOf('class="sx-q-when"')<closed.indexOf('class="sx-tick"'),'날짜는 동의 칸보다 위');
  const far=render('review',{kind:'food',package:'s15',date:'2027-03-02'});
  assert.ok(far.includes('<details class="sx-q-cal" data-cal-box open>'));
  // 고른 추천 날짜는 「정해진 날짜는 없어요」처럼 고른 차림이다(그릴 때와 누른 뒤 둘 다).
  assert.ok(flow.includes(`chip(t('추천 날짜 · {date}',{date:dayLabel(rec)}),!!a.date&&a.date===rec,'data-do="recdate"')`));
  assert.ok(flow.includes("rec.classList.toggle('is-on',on);rec.setAttribute('aria-pressed',on?'true':'false');"));
  // 달력이 접혀 있으면 색 이야기는 하지 않는다. 걸리는 날수는 바로 아래 줄이 말한다.
  assert.ok(flow.includes("if(!a.date&&need&&!$('[data-cal-box]')?.open){note.hidden=true;note.textContent='';return;}"));
  assert.ok(flow.includes("view.calOpen=event.target.open;updateDateAdvice();"));
});

test('제작 자리가 찼으면 자리 한 줄은 확인 화면의 날짜 묶음 안에 한 번만 선다',()=>{
  const html=render('review',{kind:'food',package:'s15'},{seat:{kinds:['video'],noticeDate:''}});
  const when=html.slice(html.indexOf('<div class="sx-q-when"'),html.indexOf('<label class="sx-tick"'));
  assert.ok(when.includes('<p class="sx-small sx-q-seat">지금은 영상 제작 자리가 차 있어요.'));
  assert.equal((html.match(/sx-q-seat/g)||[]).length,1);
  assert.equal(render('review',{kind:'food',package:'s15'}).includes('sx-q-seat'),false);
});
