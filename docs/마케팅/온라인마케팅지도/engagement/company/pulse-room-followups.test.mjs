import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

// 판 1b Fable 다시 검수(pulse-room-1b-20261107-s3) 후속: 다시 고르기에 붙어 가는 말 보이기 · 휴대폰 오류 상자 여백 · 사진 상품 「제품만」 접수증.
const read=name=>readFileSync(new URL('./public/pulse-app/'+name,import.meta.url),'utf8');
test('다시 고르기(2판 ②): 앞서 덧붙인 말은 한마디 칩에 보이고, 한마디 판을 열면 같은 말이 칸에 있다',()=>{
  const src=read('film-views.mjs');
  assert.ok(src.includes("out.push(chip('note',DP_ICON.note,t('한마디'),said||t('덧붙이기'),said!==start.note.trim(),sheet('note')));"),'the chip shows the note, or 「덧붙이기」');
  assert.ok(src.includes("<textarea name=\"note\" form=\"dp-pick\" rows=\"3\" maxlength=\"200\""),'the note belongs to the pick form wherever the sheet is');
  assert.ok(src.includes("host.addEventListener('input',event=>{if(event.target.matches('[data-dp-note]')){ui.note=event.target.value;sync();}});"),'what is typed lives in ui, so a live redraw keeps it');
});
test('방 틀(12-04 하늘): 주 단추는 판 아래 늘 보이는 줄에 있고(화면 차례와 글 차례가 같다), 고른 방향 카드는 칩 줄 바로 뒤에서 열린다',async()=>{
  const {roomView}=await import('./public/pulse-app/film-views.mjs');
  const base={title:'오미톡',number:'P-1',manager:'김하늘',brief:[],files:[],others:[],asks:[],answered:[],canEdit:false,stage:'draft',hasRound:true,rounds:{script:{at:'new',open:true},images:{at:'next',open:false}},chosen:{id:'M11',name:'태혁',image:'./assets/casting/m11.webp'},direction:{chosen:{id:'a',name:'아니, 잠깐',sentence:'한 문장',src:''},status:'chosen',options:[],price:'39만원',due:'12월 1일',revisions:2,canPick:false}};
  const you=roomView({...base,state:'script'}),us=roomView({...base,state:'prepare-images',rounds:{script:{at:'done',open:false},images:{at:'writing',open:false}}});
  for(const [name,html] of [['your turn',you],['our turn',us]])assert.ok(html.indexOf('sx-room-lead')<html.indexOf('class="sx-folds"')&&html.indexOf('class="sx-folds"')<html.indexOf('id="room-chosen"'),name+': the chosen-direction card opens right under its chips');
  assert.ok(you.indexOf('id="room-chosen"')<you.indexOf('class="sx-room-side-foot"')&&you.indexOf('class="sx-room-side-foot"')<you.indexOf('class="sx-room-go"'),'the main button sits in the row under the panel — last on screen, last for Tab and screen readers');
  const css=read('film.css');
  assert.doesNotMatch(css,/\.sx-folds\{order:1\}/,'no CSS order moves the chips away from the reading order');
  assert.match(css,/\.sx-room-side>\.sx-room-main\{flex:1 1 auto;[^}]*overflow-y:auto;/,'only the cards scroll, the button row stays');
  // 작품 세 편 판 후속(11-26): 실제 인물을 바탕으로 만든 모델(M03)이 서는 무대는 「AI로 만든 가상 인물이에요」라고 쓰지 않는다.
  const {hallOne,hallView,hallModels}=await import('./public/pulse-app/hall.mjs');
  assert.match(hallOne('M03'),/<p class="sx-hall-note sx-small">실제 인물을 바탕으로 만든 AI 모델이에요<\/p>/);assert.match(hallOne('F12'),/AI로 만든 가상 인물이에요/);
  assert.match(hallView(hallModels(['F12','M03']),{start:'M03'}),/data-hall-note>실제 인물을 바탕으로 만든 AI 모델이에요<\/p>/);
  assert.ok(read('hall.mjs').includes("const note=box.querySelector('[data-hall-note]');if(note)note.textContent=noteOf(strip.dataset.hallId||'');"),'the line follows whoever stands in the middle');
});
test('작품 세 편 판 후속 F2 · F5: 실시간 다시 그리기 뒤에도 의뢰서 서랍의 펼친 칸과 초점이 남고, 휴대폰 방 머리는 이름이 한 줄을 쓴다',()=>{
  const app=read('app.mjs');
  assert.ok(app.includes("briefDetails=remote&&briefHost?Array.from(briefHost.querySelectorAll('details')).map((node,index)=>node.open?index:-1):[]"),'which drawer sections were open is read before the drawer is rewritten');
  assert.ok(app.includes("if(briefHost)for(const [index,node] of Array.from(briefHost.querySelectorAll('details')).entries())if(briefDetails.includes(index))node.open=true;"),'and opened again after');
  assert.ok(app.includes("else if(focusKey.brief&&briefHost?.querySelector('[data-brief].is-open'))briefHost.querySelector('#room-brief-title')?.focus({preventScroll:true});"),'focus that was in the open drawer goes back to its title when nothing else matches');
  // 12-04 하늘: 이름은 로고 · 단추 줄 아래 제 줄에 서고, 오른쪽 108px만 지금 단계에 내준다.
  assert.match(read('film.css'),/\n  \.sx-head-title\{grid-area:2\/1\/3\/4;[^}]*max-width:calc\(100% - 108px\);/);
});
test('장면 이미지(12-04 하늘): 휴대폰의 큰 그림은 화면 높이의 46%까지, 말이 없는 컷에는 말 줄이 없고, 사진 첫 장에는 초와 「차례로 보기」가 없다',async()=>{
  const css=read('film.css');
  assert.ok(css.includes('  .sx-room.sx-draft[data-room-a]:has(.sx-cut-view) .sx-room-stage.sx-cut-stage{height:min(46vh,400px)}'),'heavier than .sx-room[data-room-a]:has(.sx-turn>i.is-you) .sx-room-stage');
  const {draftView}=await import('./public/pulse-app/film-views.mjs');
  const cut={id:'s1',what:'벤치 위 캔을 따는 태혁',say:'',text:'',seconds:3,src:'/pulse/api/studio/media/a1'};
  const base={round:1,kind:'images',ratio:'9:16',oneLine:'한 문장',note:'',cuts:[cut],model:null,look:null};
  const photo=draftView({...base,photo:true}),video=draftView(base),spoken=draftView({...base,cuts:[{...cut,say:'톡, 하고 열어요',text:'오미톡'}]});
  for(const html of [photo,video])assert.doesNotMatch(html,/class="sx-cut-say"|sx-cut-word/);
  assert.match(spoken,/<p class="sx-cut-say"><span class="sx-nw">「톡,<\/span> 하고 <span class="sx-nw">열어요」<\/span><\/p><p class="sx-small sx-cut-word">화면 글자 <b>오미톡<\/b><\/p>/);
  assert.doesNotMatch(photo,/data-tc|data-draft-do="play"|sx-cut-at/);
  assert.match(video,/data-tc/);assert.match(video,/data-draft-do="play"/);assert.match(video,/<span class="sx-no sx-cut-at">0:00<\/span>/);
});
test('휴대폰 방향 화면: 오류 상자가 앞서면 제목 위 여백을 한 번만 둔다',()=>{
  assert.match(read('film.css'),/\.sx-dp-sheet>\.sx-alert\+\.sx-dp-top\{padding-top:14px\}/);
});
test('사진 상품 접수증: 「사람 없이 제품만」이면 첫 장도 제품만',()=>{
  // 다국어 판 2: 조각을 잇지 않고 문장 하나씩(번역 틀의 키).
  assert.ok(read('request-flow.mjs').includes("a.modelChoice==='none'?k('제품만 담은 첫 장으로 방향을 맞춰요. 의견을 주시면 그 결로 나머지를 만들어요.'):k('모델이 제품을 든 첫 장으로 방향을 맞춰요. 의견을 주시면 그 결로 나머지를 만들어요.')"));
});
test('2판 ② · ③ 카본 고침: 서랍 스크롤 · summary 초점, 컷 목록의 눌림 표시, 사진 첫 장 말, 그림 없는 안, 옷 · 머리 없는 모델',async()=>{
  const app=read('app.mjs'),src=read('film-views.mjs'),css=read('film.css');
  // A1 · A2
  assert.ok(app.includes("if(briefDetails.includes(index))node.open=true;const briefBox=briefHost?.querySelector('[data-brief]');if(briefBox&&briefTop)briefBox.scrollTop=briefTop;"),'the scroll is set again after the drawer sections reopen');
  assert.ok(app.includes("summary:previousFocus.matches?.('summary')?")&&app.includes('else if(summaryNode)summaryNode.focus({preventScroll:true});'),'focus on a section head comes back to the same head');
  // B1(12-04 하늘 — 한 장씩 넘기던 띠 대신 목록): 작은 그림마다 단추이고, 크게 보는 장면만 눌린 상태다. 글 콘티의 번호는 단추가 아니다.
  const {draftView}=await import('./public/pulse-app/film-views.mjs');
  const cut=(id,what,src)=>({id,what,say:'',text:'',seconds:2,src}),of=(kind,src)=>draftView({round:1,kind,ratio:'9:16',oneLine:'한 문장',note:'',cuts:[cut('a','하나',src),cut('b','둘',src)],model:null,look:null});
  const images=of('images','/pulse/api/studio/media/a1'),script=of('script','');
  assert.deepEqual([...images.matchAll(/class="sx-cut-pic" data-cut-see aria-pressed="(true|false)" aria-label="([^"]+)"/g)].map(match=>match[1]),['true','false']);
  assert.match(script,/<ol class="sx-cuts" data-cuts aria-label="컷 목록"><li class="sx-cut is-on" data-cut="0"><span class="sx-cut-pic is-no"><b class="sx-no">1<\/b>/);assert.doesNotMatch(script,/data-cut-see/);
  assert.equal((script.match(/data-draft-do="ok" aria-pressed="false"/g)||[]).length,2,'every cut has its own answer buttons');
  // B3
  // 카본 b B3: 잠긴 판의 진행 줄은 보낸 표시가 있을 때만, 「컷마다」라고 단정하지 않는다.
  assert.ok(src.includes("locked?(d.cuts.some(cut=>cut.sent?.react)||d.board?.sent?.react||d.sound?.sent?.react?t('보내 주신 표시는 그대로 남아 있어요.'):''):decideNote(d,photo)"),'룩 보드 · 가편집 칸에 보낸 표시만 있어도 잠긴 판이 그 줄을 보인다(12-18)');
  assert.doesNotMatch(src,/컷마다 보내 주신 표시/);
  // 카본 b B1 · B2 · B4 · C2
  assert.ok(src.includes("ui.focus!==start.focus||!d.options.some(o=>o.recommended)&&!!ui.picked||")&&src.includes("if(pick){ui.picked=true;setFocus("),'with no recommendation, picking the first option still counts as a choice');
  assert.ok(src.includes("if(key!=='dir'&&ui.view==='neither')setView('choose',{quiet:true});"),'moving to another sheet takes the direction sheet back to its cards');
  assert.ok(src.includes("if(what==='ok'){stop();")&&src.includes("if(what==='fix'){stop();"),'a reaction stops the play-through first');
  // 카본 b C1: 옷 · 머리 줄은 제안 모델의 사진 유무로 막지 않는다 — 모델마다의 유무는 화면이 지금 모델로 가린다.
  assert.ok(read('room-view.mjs').includes('  const looks=!!r.castingLooks&&!!d.modelId&&canPick&&!persona;'));
  // Fable F1 · F2 · F3(최종 검수 pulse-room-pan2-20261129-b)
  assert.ok(css.includes('.sx-draft-decide .sx-go b,.sx-draft-go .sx-go b{font-weight:600;color:inherit}'),'the count keeps the button text colour on the solid send button');
  assert.ok(src.includes("el.querySelector('[data-comment]').hidden=s.react!=='fix';"),'the note box opens under the cut it belongs to');
  assert.ok(css.includes('.sx-pay-terms{display:grid;grid-template-columns:repeat(3,minmax(max-content,1fr));column-gap:clamp(16px,2vw,28px);margin:0}'),'a long English price does not run over the next column');
  // B4
  assert.ok(src.includes("'<img class=\"sx-q-fill\" data-cap alt=\"\" decoding=\"async\" data-dp-still hidden>'")&&src.includes("if(img){img.hidden=!o.src;if(o.src)img.src=o.src;else img.removeAttribute('src');}"));
  assert.ok(css.includes('.sx-dp-still>img[hidden]{display:none}'));
  // B5
  assert.ok(src.includes("if(['outfit','hair'].includes(ui.sheet)&&!modelLooks(now))closeSheet({focus:false});"));
});
