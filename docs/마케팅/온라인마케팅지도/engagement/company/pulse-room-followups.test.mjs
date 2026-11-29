import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

// 판 1b Fable 다시 검수(pulse-room-1b-20261107-s3) 후속: 다시 고르기에 붙어 가는 말 보이기 · 휴대폰 오류 상자 여백 · 사진 상품 「제품만」 접수증.
const read=name=>readFileSync(new URL('./public/pulse-app/'+name,import.meta.url),'utf8');
test('다시 고르기(2판 ②): 앞서 덧붙인 말은 한마디 칩에 보이고, 한마디 판을 열면 같은 말이 칸에 있다',()=>{
  const src=read('film-views.mjs');
  assert.ok(src.includes("out.push(chip('note',DP_ICON.note,t('한마디'),said||t('없음'),said!==start.note.trim(),sheet('note')));"),'the chip shows the note, or 「없음」');
  assert.ok(src.includes("<textarea name=\"note\" form=\"dp-pick\" rows=\"3\" maxlength=\"200\""),'the note belongs to the pick form wherever the sheet is');
  assert.ok(src.includes("host.addEventListener('input',event=>{if(event.target.matches('[data-dp-note]')){ui.note=event.target.value;sync();}});"),'what is typed lives in ui, so a live redraw keeps it');
});
test('2판 ① 후속(②에서 고침): 손님 차례에는 지난 결정 줄을 주 단추 뒤에 그리고(CSS order 없이), 고른 방향 카드는 칩 줄 바로 뒤에, 컨테이너 쿼리가 없는 Safari도 무대 두 표가 겹치지 않는다',async()=>{
  const {roomView}=await import('./public/pulse-app/film-views.mjs');
  const base={title:'오미톡',number:'P-1',manager:'김하늘',brief:[],files:[],others:[],asks:[],answered:[],canEdit:false,stage:'draft',hasRound:true,rounds:{script:{at:'new',open:true},images:{at:'next',open:false}},chosen:{id:'M06',name:'한결',image:'./assets/casting/m06.webp'},direction:{chosen:{id:'a',name:'아니, 잠깐',sentence:'한 문장',src:''},status:'chosen',options:[],price:'39만원',due:'12월 1일',revisions:2,canPick:false}};
  const you=roomView({...base,state:'script'}),us=roomView({...base,state:'prepare-images',rounds:{script:{at:'done',open:false},images:{at:'writing',open:false}}});
  assert.ok(you.indexOf('class="sx-room-go"')<you.indexOf('class="sx-folds"'),'your turn: the main button comes first in the markup (Tab and screen readers follow it)');
  assert.ok(you.indexOf('class="sx-folds"')<you.indexOf('id="room-chosen"'),'the chosen-direction card opens right under its chips');
  assert.ok(us.indexOf('sx-room-lead')<us.indexOf('class="sx-folds"')&&us.indexOf('class="sx-folds"')<us.indexOf('id="room-chosen"'),'our turn: the chips stay right under the lead, the card right under them');
  const css=read('film.css');
  assert.doesNotMatch(css,/\.sx-folds\{order:1\}/,'no CSS order moves the chips away from the reading order');
  const fallback='@media (max-width:820px),(max-aspect-ratio:1/1){.sx-room-hint{left:auto;right:16px;top:52px;max-width:calc(100% - 32px)}.sx-room-stage .sx-hall-tag{padding:40px 16px 14px}}';
  assert.ok(css.includes(fallback)&&css.indexOf(fallback)<css.indexOf('@container (max-width:560px){.sx-room-hint{'),'the plain media rule comes first, the container rule after it wins where it is supported');
  // 2판 ② · ③ 카본 b C3: 폴백은 컨테이너 쿼리가 없는 브라우저에서만 걸린다(넓은 무대에 좁은 무대 배치가 남지 않게).
  assert.ok(css.includes('@supports not (container-type:inline-size){'+fallback+'}'),'the fallback is fenced off where container queries work');
  // 작품 세 편 판 후속(11-26): 실제 인물을 바탕으로 만든 모델(M03)이 서는 무대는 「AI로 만든 가상 인물이에요」라고 쓰지 않는다.
  const {hallOne,hallView,hallModels}=await import('./public/pulse-app/hall.mjs');
  assert.match(hallOne('M03'),/<p class="sx-hall-note sx-small">실제 인물을 바탕으로 만든 AI 모델이에요<\/p>/);assert.match(hallOne('F02'),/AI로 만든 가상 인물이에요/);
  assert.match(hallView(hallModels(['F02','M03']),{start:'M03'}),/data-hall-note>실제 인물을 바탕으로 만든 AI 모델이에요<\/p>/);
  assert.ok(read('hall.mjs').includes("const note=box.querySelector('[data-hall-note]');if(note)note.textContent=noteOf(strip.dataset.hallId||'');"),'the line follows whoever stands in the middle');
});
test('작품 세 편 판 후속 F2 · F5: 실시간 다시 그리기 뒤에도 의뢰서 서랍의 펼친 칸과 초점이 남고, 휴대폰 방 머리는 이름에 자리를 더 준다',()=>{
  const app=read('app.mjs');
  assert.ok(app.includes("briefDetails=remote&&briefHost?Array.from(briefHost.querySelectorAll('details')).map((node,index)=>node.open?index:-1):[]"),'which drawer sections were open is read before the drawer is rewritten');
  assert.ok(app.includes("if(briefHost)for(const [index,node] of Array.from(briefHost.querySelectorAll('details')).entries())if(briefDetails.includes(index))node.open=true;"),'and opened again after');
  assert.ok(app.includes("else if(focusKey.brief&&briefHost?.querySelector('[data-brief].is-open'))briefHost.querySelector('#room-brief-title')?.focus({preventScroll:true});"),'focus that was in the open drawer goes back to its title when nothing else matches');
  const css=read('film.css').replace(/\r\n/g,'\n'),at=css.indexOf('@media (max-width:520px){\n',css.indexOf('휴대폰 방 머리의 이름 폭')),phone=css.slice(at,css.indexOf('\n}',at));
  assert.ok(at>0);
  for(const rule of ['{column-gap:6px}','>#pulse-live:not(:has(.is-reconnecting,.is-offline)){position:absolute}','.sx-head-title{margin:0 6px}','.header-actions>.sx-head-icon{min-width:40px;padding:3px}','.brand img{height:17px}'])assert.ok(phone.includes(rule),rule);
});
test('2판 ③ 휴대폰: 1차안 무대는 띠 높이를 따르고(「내 차례」의 낮춘 무대가 자르지 않게), 세로 컷은 화면 높이의 46%까지, 사진 첫 장에는 「말」 줄이 없다',async()=>{
  const css=read('film.css');
  assert.ok(css.includes('  .sx-room.sx-draft[data-room-a]:has(.sx-cut-hall) .sx-room-stage.sx-cut-stage{height:auto;min-height:0}'),'heavier than .sx-room[data-room-a]:has(.sx-turn>i.is-you) .sx-room-stage');
  assert.ok(css.includes('.sx-room[data-room-a]:has(.sx-turn>i.is-you) .sx-room-stage{height:28vh;height:28dvh;min-height:200px}'),'the lowered stage stays for the other rooms');
  const src=read('film-views.mjs');
  assert.ok(src.includes('const most=innerHeight*.46;'));
  assert.ok(src.includes("const say=$('[data-cut-say]');if(say)say.textContent=cut.say||t('없음');"),'moving between photos does not need the say row');
  const {draftView}=await import('./public/pulse-app/film-views.mjs');
  const cut={id:'s1',what:'벤치 위 캔을 따는 한결',say:'',text:'',seconds:3,src:'/pulse/api/studio/media/a1'};
  const base={round:1,kind:'images',ratio:'9:16',oneLine:'한 문장',note:'',cuts:[cut],model:null,look:null};
  const photo=draftView({...base,photo:true}),video=draftView(base);
  assert.doesNotMatch(photo,/data-cut-say/);assert.match(photo,/data-cut-text/);
  assert.match(video,/<dd data-cut-say>없음<\/dd>/);
});
test('휴대폰 방향 화면: 오류 상자가 앞서면 제목 위 여백을 한 번만 둔다',()=>{
  assert.match(read('film.css'),/\.sx-dp-sheet>\.sx-alert\+\.sx-dp-top\{padding-top:14px\}/);
});
test('사진 상품 접수증: 「사람 없이 제품만」이면 첫 장도 제품만',()=>{
  // 다국어 판 2: 조각을 잇지 않고 문장 하나씩(번역 틀의 키).
  assert.ok(read('request-flow.mjs').includes("a.modelChoice==='none'?k('제품만 담은 첫 장으로 방향을 맞춰요. 의견을 주시면 그 결로 나머지를 만들어요.'):k('모델이 제품을 든 첫 장으로 방향을 맞춰요. 의견을 주시면 그 결로 나머지를 만들어요.')"));
});
test('2판 ② · ③ 카본 고침: 서랍 스크롤 · summary 초점, 컷 띠의 탭 차례 · 굴림, 배지 자리, 사진 첫 장 말, 그림 없는 안, 옷 · 머리 없는 모델',async()=>{
  const app=read('app.mjs'),src=read('film-views.mjs'),css=read('film.css');
  // A1 · A2
  assert.ok(app.includes("if(briefDetails.includes(index))node.open=true;const briefBox=briefHost?.querySelector('[data-brief]');if(briefBox&&briefTop)briefBox.scrollTop=briefTop;"),'the scroll is set again after the drawer sections reopen');
  assert.ok(app.includes("summary:previousFocus.matches?.('summary')?")&&app.includes('else if(summaryNode)summaryNode.focus({preventScroll:true});'),'focus on a section head comes back to the same head');
  // B1
  assert.ok(src.includes("tabindex=\"${i===0?'0':'-1'}\" data-cut=\"${i}\""),'only the chosen cut is in the tab order');
  assert.ok(src.includes("el.tabIndex=i===index?0:-1;")&&src.includes("if(held&&document.activeElement!==cuts[index])cuts[index].focus({preventScroll:true});"));
  assert.ok(src.includes("hall?.addEventListener('scroll',()=>{if(hall.scrollLeft)hall.scrollLeft=0;},{passive:true});")&&src.includes('if(hall.scrollLeft)hall.scrollLeft=0;'));
  const {draftView}=await import('./public/pulse-app/film-views.mjs');
  const cut=(id,what)=>({id,what,say:'',text:'',seconds:2,src:''});
  const html=draftView({round:1,kind:'script',ratio:'9:16',oneLine:'한 문장',note:'',cuts:[cut('a','하나'),cut('b','둘')],model:null,look:null});
  assert.match(html,/aria-selected="true" aria-label="[^"]+" tabindex="0" data-cut="0"/);assert.match(html,/aria-selected="false" aria-label="[^"]+" tabindex="-1" data-cut="1"/);
  // B2
  assert.ok(css.includes('.sx-cut:is([data-state=ok],[data-state=fix]) .sx-cut-card-at{right:40px}'));
  assert.ok(css.includes('  .sx-cut:not(.is-on) .sx-strip-state{left:9px;right:auto;top:auto;bottom:8px}'));
  // B3
  // 카본 b B3: 잠긴 판의 진행 줄은 보낸 표시가 있을 때만, 「컷마다」라고 단정하지 않는다.
  assert.ok(src.includes("locked?(d.cuts.some(cut=>cut.sent?.react)?t('보내 주신 표시는 그대로 남아 있어요.'):''):decideNote(d,photo)"));
  assert.doesNotMatch(src,/컷마다 보내 주신 표시/);
  // 카본 b B1 · B2 · B4 · C2
  assert.ok(src.includes("ui.focus!==start.focus||!d.options.some(o=>o.recommended)&&!!ui.picked||")&&src.includes("if(pick){ui.picked=true;setFocus("),'with no recommendation, picking the first option still counts as a choice');
  assert.ok(src.includes("if(key!=='dir'&&ui.view==='neither')setView('choose',{quiet:true});"),'moving to another sheet takes the direction sheet back to its cards');
  assert.ok(src.includes("if(what==='ok'){stop();")&&src.includes("if(what==='fix'){stop();"),'a reaction stops the play-through first');
  assert.ok(css.includes('.sx-cut:not(.is-on) .sx-cut-card{overflow:hidden}'));
  // 카본 b C1: 옷 · 머리 줄은 제안 모델의 사진 유무로 막지 않는다 — 모델마다의 유무는 화면이 지금 모델로 가린다.
  assert.ok(read('room-view.mjs').includes('  const looks=!!r.castingLooks&&!!d.modelId&&canPick&&!persona;'));
  // Fable F1 · F2 · F3(최종 검수 pulse-room-pan2-20261129-b)
  assert.ok(css.includes('.sx-draft-decide .sx-go b,.sx-draft-go .sx-go b{font-weight:600;color:inherit}'),'the count keeps the button text colour on the solid send button');
  assert.ok(src.includes("wasHidden=box.hidden;box.hidden=s.react!=='fix';")&&src.includes("if(wasHidden!==box.hidden&&track){track.classList.add('is-still');place();"),'opening or closing the note box re-places the strip, so the chosen cut is not cropped');
  assert.ok(css.includes('.sx-pay-terms{display:grid;grid-template-columns:repeat(3,minmax(max-content,1fr));column-gap:clamp(16px,2vw,28px);margin:0}'),'a long English price does not run over the next column');
  // B4
  assert.ok(src.includes("'<img class=\"sx-q-fill\" data-cap alt=\"\" decoding=\"async\" data-dp-still hidden>'")&&src.includes("if(img){img.hidden=!o.src;if(o.src)img.src=o.src;else img.removeAttribute('src');}"));
  assert.ok(css.includes('.sx-dp-still>img[hidden]{display:none}'));
  // B5
  assert.ok(src.includes("if(['outfit','hair'].includes(ui.sheet)&&!modelLooks(now))closeSheet({focus:false});"));
});
