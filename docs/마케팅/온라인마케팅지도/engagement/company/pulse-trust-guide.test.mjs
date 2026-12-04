// 권리와 안전 안내(2026-12-04): 첫 고객이 맡기기 전에 가장 많이 걱정하는 다섯 가지(상업적 이용 · 모델 초상권과 중복 · 표시와 심의 · 연락과 수정 · 환불 · 잘 맞는 브랜드)를
// 첫 화면 1쪽 다이얼로그와 의뢰서 확인 단계의 접이식 안내로 보여 주고, 의뢰서 2단계에는 사진으로 먼저 시작하는 한 줄을 둔다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

globalThis.location??=new URL('http://localhost/pulse-app/');
const {entryView}=await import('./public/pulse-app/film-home.mjs');
const {stepView}=await import('./public/pulse-app/request-flow.mjs');
const {TRUST_GUIDE,trustGuideFor,STEPS,emptyAnswers}=await import('./public/pulse-app/request-data.mjs');
const {loadLocale,setLocale}=await import('./public/pulse-app/i18n.mjs');
const {default:en}=await import('./public/pulse-app/i18n/en.mjs');
const appDir=new URL('./public/pulse-app/',import.meta.url);
const read=name=>readFileSync(new URL(name,appDir),'utf8');
const doorOf=html=>{const at=html.indexOf('<section class="sx-p is-door"');return html.slice(at,html.indexOf('</section>',at));};
const dialogOf=html=>{const at=html.indexOf('<dialog class="sx-trust-dialog"');assert.ok(at>0,'다이얼로그');return html.slice(at,html.indexOf('</dialog>',at)+9);};
const stepOf=id=>STEPS.find(step=>step.id===id)||{id,part:''};
const render=(id,answers,ctx={})=>stepView(id,answers,stepOf(id),0,STEPS.length,ctx);
const BANNED=/Claude|Fable|Seedance|Higgsfield|Gemini|GPT|Kling|Sora|Veo|Omni|Suno|아르곤|Argon|페이블|시댄스|힉스필드|실제 촬영|실사 촬영|실사|납기|부가세|세금계산서|같은 얼굴|결제 전|무제한|최고|최초|유일|1위|모루|MORU|드립백|유리결|YURIGYEOL|서리꽃 앰플|霜花|솔서리|CLIENT ROOM|함께 완성해요|연기를 가르칩니다/;
const textOf=html=>html.replace(/<[^>]+>/g,' ');

test('안내는 다섯 가지이고 질문과 답에 금지어가 없다',()=>{
  assert.deepEqual(TRUST_GUIDE.map(item=>item.id),['commercial','model-rights','compliance','process-refund','fit']);
  assert.ok(Object.isFrozen(TRUST_GUIDE));
  for(const item of TRUST_GUIDE){assert.ok(item.q&&item.a,item.id);assert.doesNotMatch(`${item.q} ${item.a}`,BANNED,item.id);}
});

test('첫 화면: 1쪽에 안내 단추 하나, 화면 끝에 다섯 가지를 담은 네이티브 다이얼로그',()=>{
  const html=entryView({}),door=doorOf(html),dialog=dialogOf(html);
  assert.equal((door.match(/data-trust-open/g)||[]).length,1);
  assert.ok(door.includes('</ul>\n        <button type="button" class="sx-door-link sx-small sx-trust-open" data-trust-open aria-haspopup="dialog">권리와 안전 안내 보기</button>'),'체크 목록 바로 아래');
  assert.ok(dialog.startsWith('<dialog class="sx-trust-dialog" data-trust-dialog aria-labelledby="trust-dialog-title"><div class="sx-trust-sheet">'));
  assert.ok(dialog.includes('<h2 class="sx-trust-title" id="trust-dialog-title">권리와 안전 안내</h2><button type="button" class="sx-small sx-trust-close" data-trust-close>닫기</button>'));
  assert.ok(html.indexOf('<dialog class="sx-trust-dialog"')>html.indexOf('<nav class="sx-nums"'),'.sx-home 끝');
  assert.equal((dialog.match(/<div class="sx-trust-item" data-trust-id="/g)||[]).length,5);
  for(const item of TRUST_GUIDE){assert.ok(dialog.includes(`data-trust-id="${item.id}"><dt>${item.q}</dt><dd>${item.a}</dd>`),item.id);}
  // 첫 화면에는 값이 없다(기존 약속) — 금지어와 인라인 스타일도 없다.
  assert.doesNotMatch(html,/만원/);
  assert.doesNotMatch(textOf(door)+textOf(dialog),BANNED);
  assert.doesNotMatch(door+dialog,/\sstyle=/);
});

test('첫 화면 다이얼로그는 열고 닫을 때 초점을 옮기고 되돌리며, 화면을 떠날 때 닫는다',()=>{
  const home=read('film-home.mjs');
  assert.match(home,/if\(typeof trustDialog\.showModal==='function'\)trustDialog\.showModal\(\);else trustDialog\.setAttribute\('open',''\);/);
  assert.match(home,/\(trustDialog\.querySelector\('\[data-trust-close\]'\)\|\|trustDialog\.querySelector\('#trust-dialog-title'\)\)\?\.focus\(\)/);
  assert.match(home,/if\(event\.target===trustDialog\|\|event\.target\.closest\?\.\('\[data-trust-close\]'\)\)closeTrust\(\);/);
  assert.match(home,/const onTrustClose=\(\)=>\{if\(!gone\)trustOpen\?\.focus\(\);\};/);
  assert.match(home,/trustDialog\?\.removeEventListener\('close',onTrustClose\);closeTrust\(\);/);
});

test('의뢰서 확인 단계: 약관 바로 아래 접이식 안내가 실제 인물 스위치에 맞춰 다섯 가지를 보여 준다',()=>{
  for(const [pkg,real] of [['s15',false],['photo',false],['s15',true]]){
    const html=render('review',{...emptyAnswers(),kind:'food',package:pkg},{flags:{real}});
    assert.match(html,/<p class="sx-small sx-q-terms" data-in>[^<]*<\/p><details class="sx-trust-box" data-trust-box data-in><summary class="sx-small">권리와 안전 안내 보기<\/summary><dl class="sx-trust-list">/,`${pkg}/${real}`);
    const box=html.slice(html.indexOf('<details class="sx-trust-box"'),html.indexOf('</details>')+10);
    assert.equal((box.match(/data-trust-id=/g)||[]).length,5);
    for(const item of trustGuideFor({real}))assert.ok(box.includes(`<dt>${item.q}</dt><dd>${item.a}</dd>`),item.id);
    assert.equal(box.includes('실존 인물을 닮게 만드는 요청은 받지 않아요'),!real);
    assert.equal(box.includes('실제 인물 출연은 출연하실 분의 동의를 따로 확인한 뒤에만'),real);
    assert.doesNotMatch(box,/\sstyle=/);
  }
});

test('의뢰서 2단계: 사진 상품이 있는 업종에만 사진으로 먼저 시작하는 한 줄이 보인다',()=>{
  const line='<p class="sx-small sx-q-starter" data-in>영상이 처음이라 부담되시면 사진 상품으로 제품 느낌부터 먼저 확인해 보실 수 있어요. 첫 장을 먼저 보신 뒤 나머지를 만들어요.</p>';
  const food=render('where',{...emptyAnswers(),kind:'food'});
  assert.ok(food.includes(line),'food');
  assert.ok(food.indexOf(line)>food.indexOf('sx-q-why'),'추천 까닭 바로 아래');
  assert.match(food,/<p class="sx-small sx-q-why" data-in>[^<]*<\/p><p class="sx-small sx-q-starter"/);
  const brand=render('where',{...emptyAnswers(),kind:'brand'});
  assert.ok(brand.includes('sx-q-why'));
  assert.ok(!brand.includes('sx-q-starter'),'brand');
  assert.doesNotMatch(textOf(food),BANNED);
});

test('film.css의 새 .sx-trust 구간은 14px을 쓰지 않고 스크롤 여백을 둔다',()=>{
  const css=read('film.css'),at=css.indexOf('/* 권리와 안전 안내(12-04)');
  assert.ok(at>0);
  const part=css.slice(at);
  assert.match(part,/\.sx-trust-dialog\{/);assert.match(part,/\.sx-trust-box\{flex:none;scroll-margin-top:84px;/);assert.match(part,/\.sx-q-starter\{flex:none;/);
  assert.doesNotMatch(part,/14px/);
  for(const size of part.match(/font-size:[^;}]+/g))assert.match(size,/font-size:(13|15|17)px/,size);
  assert.match(part,/prefers-reduced-motion:reduce/);
});

test('영어 사전으로 바꾸면 다섯 가지 질문과 답, 단추 · 제목 · 첫 시작 안내가 모두 영어다',async()=>{
  const keys=['권리와 안전 안내 보기','권리와 안전 안내','맡기기 전에 가장 많이 물어보시는 다섯 가지를 먼저 적어 두었어요.','영상이 처음이라 부담되시면 사진 상품으로 제품 느낌부터 먼저 확인해 보실 수 있어요. 첫 장을 먼저 보신 뒤 나머지를 만들어요.',...trustGuideFor({real:false}).flatMap(item=>[item.q,item.a]),...trustGuideFor({real:true}).flatMap(item=>[item.q,item.a])];
  for(const key of keys){assert.ok(en[key],key);assert.doesNotMatch(en[key],/[가-힣]|scene image/,key);assert.doesNotMatch(en[key],BANNED,key);}
  assert.equal(await loadLocale('en'),true);
  try{
    await setLocale('en');
    const dialog=dialogOf(entryView({})),box=render('review',{...emptyAnswers(),kind:'food',package:'s15'}),boxReal=render('review',{...emptyAnswers(),kind:'food',package:'s15'},{flags:{real:true}}),where=render('where',{...emptyAnswers(),kind:'food'});
    for(const item of trustGuideFor({real:false})){
      assert.ok(dialog.includes(`<dt>${en[item.q]}</dt><dd>${en[item.a]}</dd>`),item.id);
      assert.ok(box.includes(`<dt>${en[item.q]}</dt><dd>${en[item.a]}</dd>`),item.id);
    }
    for(const item of trustGuideFor({real:true}))assert.ok(boxReal.includes(`<dt>${en[item.q]}</dt><dd>${en[item.a]}</dd>`),item.id);
    assert.doesNotMatch(textOf(dialog),/[가-힣]/);
    assert.ok(box.includes('<summary class="sx-small">Rights and safety, explained</summary>'));
    assert.ok(where.includes(en['영상이 처음이라 부담되시면 사진 상품으로 제품 느낌부터 먼저 확인해 보실 수 있어요. 첫 장을 먼저 보신 뒤 나머지를 만들어요.']));
  }finally{await setLocale('ko');}
});
