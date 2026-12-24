import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {rangeFromDiffs,changedRange,stripCount,holdPoster,POSTER_AT} from './public/pulse-app/film-review.mjs';
import {draftView,mountRoom} from './public/pulse-app/film-views.mjs';
import {entryView,WORKS} from './public/pulse-app/film-home.mjs';
import {projectView} from './public/pulse-app/views.mjs';
import {FINISHED_FILMS,filmLine,filmNote,filmFine} from './public/pulse-app/films-view.mjs';

// 시사실 판(2026-11-05 유호님 「A 시사실로」): 화면을 다시 그려도 지키는 약속. 화면 그림은 끝까지 눌러 보는 점검(docs/마케팅/PULSE_프론트재구성_20261104/README.md 10절)이 본다.
globalThis.location??=new URL('http://localhost/pulse-app/');
const appDir=new URL('./public/pulse-app/',import.meta.url);
const read=name=>readFileSync(new URL(name,appDir),'utf8');
const SCREEN_FILES=['film-home.mjs','film-views.mjs','film-review.mjs','request-flow.mjs','request-draft.mjs','demo-film.mjs','films-view.mjs','feedback-rounds-view.mjs','room-view.mjs','persona-view.mjs','marketing-view.mjs'];
// 손님 화면과 공개 파일에 쓰지 않는 도구 이름은 이 한 줄에서만 늘린다(검수 r2 FA1 — 시험마다 따로 두면 한쪽만 빠진다).
const TOOL_NAMES='Claude|Fable|Seedance|Higgsfield|Gemini|GPT|Kling|Sora|Veo|Omni|Suno|아르곤|Argon|페이블|시댄스|힉스필드';
// webp 그림의 폭과 높이(머리 바이트에서)
function webpSize(bytes){
  const kind=bytes.toString('latin1',12,16);
  if(kind==='VP8 ')return [bytes.readUInt16LE(26)&0x3fff,bytes.readUInt16LE(28)&0x3fff];
  if(kind==='VP8L'){const bits=bytes.readUInt32LE(21);return [(bits&0x3fff)+1,((bits>>>14)&0x3fff)+1];}
  if(kind==='VP8X')return [bytes.readUIntLE(24,3)+1,bytes.readUIntLE(27,3)+1];
  throw new Error(`not a webp: ${kind}`);
}

test('every new screen stays inside the content security policy: no style attributes in markup, no inline scripts',()=>{
  for(const name of SCREEN_FILES)assert.doesNotMatch(read(name),/\bstyle=["']|<style|setAttribute\('style'|\son[a-z]+=["']|javascript:/,name);
  // 스크립트는 같은 곳의 파일만(CSP script-src 'self'): 화면 모듈 app.mjs와, 11-11부터 첫 기다림 글의 언어를 먼저 바꾸는 고전 스크립트 boot-locale.js 하나. 인라인은 없다.
  const index=read('index.html');assert.doesNotMatch(index,/<style|\bstyle="|<script(?![^>]*\bsrc="\.\/[a-z-]+\.m?js")/);
  assert.deepEqual(index.match(/<script[^>]*>[^<]*<\/script>/g),['<script type="module" src="./app.mjs"></script>','<script src="./boot-locale.js"></script>'],'스크립트 몸에는 글이 없다');
});
test('the first screen reads only the new stylesheet; the old sheets stay served for staff and project screens',()=>{
  const index=read('index.html');
  assert.match(index,/<html lang="ko" class="sx">/);
  assert.equal((index.match(/rel="stylesheet"/g)||[]).length,1);assert.match(index,/href="\.\/film\.css" id="film-css"/);
  const app=read('app.mjs');
  assert.match(app,/const LEGACY_CSS=\['app\.css','casting\.css','production\.css','preview\.css','slate\.css','slate-screens\.css','slate-legacy\.css'\];/);
  assert.match(app,/if\(\(s\.mode==='staff'\|\|s\.project\)&&!legacyCssReady\)\{void ensureLegacyCss\(\)\.then\(\(\)=>render\(\{remote\}\)\);return;\}/,'project and staff screens wait for the old sheets instead of flashing unstyled');
  assert.match(app,/if\(staffMode\)\{document\.documentElement\?\.classList\?\.remove\?\.\('sx'\)/,'staff screens never take the dark theme');
});
test('the server serves every new file and the service worker caches the shell but not the films',()=>{
  const server=readFileSync(new URL('./server.mjs',import.meta.url),'utf8'),sw=read('sw.js');
  for(const name of ['film-home.mjs','film-review.mjs','hall.mjs'])assert.ok(server.includes(`'${name}'`),name);
  for(const name of ["'film.css'","'film-legacy.css'","'reel-wide','reel-tall'","'reel-wide-poster','reel-tall-poster','shard','end'","'file-dodam-cover','file-dodam-hall','still-opalin'","'sheet-dodam-'","'film-jamkkan','film-rivet-ep01','film-noctin-ep01','film-rivet-ep02','film-noctin-ep02'","'jamkkan','rivet-ep01','noctin-ep01','rivet-ep02','noctin-ep02','rivet-ep03','noctin-ep03','rivet-ep04','noctin-ep04','rivet-ep05','noctin-ep05'","'film-opalin-seethrough','film-opalin-seethrough-v','film-rivet-ep01','film-noctin-ep01','how-still-rivet','how-ondo-pack','how-ondo-scene','check-ondo-linen','check-ondo-gallery','check-ondo-bar','check-ondo-box','cast-ip01','cast-ip02','cast-ip03','cast-ip04','cast-ip05','cast-ip06','film-rivet-ep02','film-noctin-ep02','film-rivet-ep03','film-noctin-ep03','film-rivet-ep04','film-noctin-ep04','film-rivet-ep05','film-noctin-ep05'","'reel-wide','reel-tall','how-film-rivet'","'film-opalin-seethrough','film-opalin-seethrough-s','film-opalin-seethrough-v','film-opalin-seethrough-v-s','door-opalin','film-rivet-ep03','film-noctin-ep03','film-rivet-ep04','film-noctin-ep04','film-rivet-ep05','film-noctin-ep05'","['dodam-v1.mp4']","'model-scene-'","NotoSerifKR-300.woff2"])assert.ok(server.includes(name),name);
  for(const name of ['film.css','film-legacy.css','film-home.mjs','film-review.mjs','hall.mjs','assets/NotoSerifKR-300.woff2'])assert.ok(sw.includes(name),name);
  assert.doesNotMatch(sw,/reel-(wide|tall)\.mp4/,'the reel is not stored on the device');
  assert.match(sw,/const CACHE = 'synk-pulse-shell-v110-photo-ready-20261223';/);
  // 1쪽 복도의 모델 그림 · 걷는 영상은 캐스팅북 주소(synk.im)라 기기에 담지 않는다(2026-11-24). 주석은 제외하고 실제 캐시 본문을 본다.
  const swCode=sw.replace(/^\s*\/\/.*$/gm,'');
  assert.doesNotMatch(swCode,/-(?:loop|wall)\.mp4|wall\.webp/,'the corridor media are not stored on the device');
});
test('the seven home pages stand on one sky picture and the last one on the same field at night, with sky colour before the picture arrives',()=>{
  // 12-04 하늘 2판: 쪽마다 다른 그림을 깔던 무대가 하늘 한 장(의뢰서와 같은 그림)과 끝 쪽의 밤 한 장이 됐다.
  // 12-15 첫 화면 기본 겉은 흰 룩북이라 무대 그림이 없다(종이 쪽만). 하늘 겉은 ?look=sky로 그대로 그린다.
  const layersOf=html=>[...html.matchAll(/data-layer="([a-z]+)"><img data-src="\.\/assets\/request\/([a-z-]+)\.webp"/g)].map(([,id,file])=>[id,file]);
  assert.deepEqual(layersOf(entryView({look:'sky'})),[['sky','sky-opalin'],['end','end']]);
  assert.deepEqual(layersOf(entryView({})),[],'흰 룩북은 무대 그림을 깔지 않는다');
  assert.doesNotMatch(entryView({}),/<div class="sx-stage"/);
  for(const [file,least] of [['sky-opalin',1920],['end',2160]]){const [width]=webpSize(readFileSync(new URL(`assets/request/${file}.webp`,appDir)));assert.ok(width>=least,`${file}.webp ${width}`);}
  const css=read('film.css');
  assert.match(css,/\.sx-stage\{position:fixed;inset:0;overflow:hidden;background:#2A6BB0\}/);
  assert.ok(css.includes("background:#2A6BB0 url('./assets/request/sky-opalin.webp')"),'the request form stands on the same picture');
});

test('words stand beside the pictures, never on a face: the maker page, the example and the work cards carry only a short label',()=>{
  // 11-10에는 글 묶음이 쇼릴의 얼굴을 덮지 않게 그늘과 정렬로 막았다. 하늘 2판은 글과 그림을 나란히 세워 덮을 일이 없다.
  const html=entryView({}),page=cls=>{const from=html.indexOf(`<section class="sx-p ${cls}"`);assert.ok(from>=0,`the ${cls} page is drawn`);return html.slice(from,html.indexOf('</section>',from));};
  assert.match(page('is-maker'),/<\/ul><\/div>\s*<figure class="sx-maker-shot"[^>]*><img[^>]*><figcaption>/,'the credits end before the picture begins');
  // 12-15 흰 룩북: 작품 칸의 이름 · 재생 표시는 그림 아래 줄에 선다. 12-16 1쪽 예시는 초안 칸이라 그림 옆 목록에 칸 이름과 값이 선다. 하늘 겉은 그림 위 알약 그대로다.
  assert.match(page('is-door'),/<div class="sx-draft-shot" data-draft-shot>(?:<img[^>]*>)+<\/div>\s*<dl class="sx-draft-spec"/,'the draft example keeps its words in the list beside the pictures');
  assert.match(page('is-works'),/<span class="sx-work-shot"><img[^>]*><video[^>]*><\/video><\/span><span class="sx-work-name"><b>/);
  assert.match(entryView({look:'sky'}),/<button type="button" class="sx-door-play"[^>]*><img[^>]*><span class="sx-play-tag">/);
  assert.doesNotMatch(page('is-works'),/<img[^>]*><h|<img[^>]*><p/,'a work card names the film under its picture');
  assert.equal((page('is-works').match(/<button type="button" class="sx-work" data-work="/g)||[]).length,5,'the works page lists the five kept works');
  assert.doesNotMatch(read('film.css'),/\.sx-maker-credits\{[^}]*display:none/);
});
test('customer screens name no tool and promise nothing the rules forbid',()=>{
  const words=new RegExp(`${TOOL_NAMES}|같은 얼굴|결제 전|무제한|납기|최고|최초|유일|1위|모루|MORU|드립백`);
  const body=source=>source.split('\n').filter(line=>!line.trim().startsWith('//')).join('\n');
  for(const name of ['film-home.mjs','film-views.mjs','film-review.mjs','demo-film.mjs','request-flow.mjs','request-draft.mjs','films-view.mjs','feedback-rounds-view.mjs','room-view.mjs'])assert.doesNotMatch(body(read(name)),words,name);
  // 11-06 대표작 이름을 「霜の肌理」로 바꿨다(유호님 「이 판으로 바꿔」) — 손님이 읽는 글에 옛 이름 · 뺀 라인 이름(서리꽃 앰플 = 霜花)이 남지 않는다.
  for(const name of ['film-home.mjs','film-views.mjs','demo-film.mjs','demo.mjs','request-data.mjs','request-flow.mjs','films-view.mjs','views.mjs'])assert.doesNotMatch(body(read(name)),/유리결|YURIGYEOL|서리꽃 앰플|霜花/,name);
  // 명조 칸(제목 · 작품 이름)에 들어간 「霜の肌理」는 기기 명조가 아니라 고딕으로 그린다 — 앱 글꼴 줄인 판에는 이 네 글자가 없다.
  const css=read('film.css');assert.match(css,/@font-face\{font-family:'SX Name';src:local\('Malgun Gothic'\)[^}]*unicode-range:U\+306E,U\+7406,U\+808C,U\+971C\}/);assert.match(css,/--sx-serif:'SX Latin','Noto Serif KR','SX Name',serif/);
  const text=entryView({}).replace(/<[^>]+>/g,' ');
  assert.doesNotMatch(text,words);
  // 장면 이미지를 말하면 단서를 함께 둔다.
  assert.match(text,/장면 이미지는 그 컷의 첫 화면이라 움직이는 동안 작은 부분은 달라질 수 있고, 제품과 로고, 글자는 합성이라 달라지지 않아요\./);
});
test('the home page credits every film it shows: own films as virtual brands, the contest film as a contest entry',()=>{
  // 공모전 수상작 두 편에 이어 RIVET과 NOCTIN의 다섯 번째 공식 필름을 보여 준다.
  // 「시스루」는 새 뮤직비디오가 나올 때까지 작품 쪽에 세로로 선다(12-16 1쪽에서 옮김). 도담중공업 · 깨노니는 목록에서 내렸다(작품.json down).
  assert.deepEqual(FINISHED_FILMS.map(film=>film.id),['jamkkan','seoullo-bridge','rivet-ep05','noctin-ep05','opalin-seethrough']);
  for(const film of FINISHED_FILMS){assert.ok(filmLine(film),film.id);assert.ok(filmNote(film),film.id);}
  assert.deepEqual(FINISHED_FILMS.map(filmNote),['숏츠 부문 대상작','공모전 당선작','버추얼 걸그룹','버추얼 보이그룹','AI 아이돌 뮤직비디오']);
  assert.deepEqual(FINISHED_FILMS.map(filmFine),['','','','','']);
  assert.equal(filmNote({entry:'공모전'}),'공모전 출품작');
  // 3쪽 완성 작품 다섯 편(세로 「시스루」 포함)만 작품을 연다. 1쪽 예시와 출연진 쪽 「필름 보기」는 12-16에 걷었다. 모두 남긴 작품 가운데서만 고른다.
  assert.equal(entryView({}).split('data-work="').length-1,5);
  for(const [,id] of entryView({}).matchAll(/data-work="([^"]+)"/g))assert.ok(FINISHED_FILMS.some(film=>film.id===id&&film.featured),id);
  assert.doesNotMatch(entryView({}),/is-contest/,'the entry list is the reel films');
  // 3쪽의 도는 장면도 남긴 작품만 가리키고, 저마다 누르면 본편이 열린다(「시스루」는 세로 장면으로 돈다).
  assert.deepEqual(WORKS.map(([id])=>id).sort(),FINISHED_FILMS.map(film=>film.id).sort());
  for(const id of ['rivet-ep05','noctin-ep05'])assert.deepEqual(WORKS.find(work=>work[0]===id),[id,`./assets/request/film-${id}.webp`,720,1280,`./assets/request/film-${id}.mp4`]);
  for(const [id,,,,clip] of WORKS){assert.ok(FINISHED_FILMS.find(film=>film.id===id).full?.src,id);assert.match(clip,/^\.\/assets\/request\/(film-jamkkan|film-rivet-ep05|film-noctin-ep05|film-opalin-seethrough-v|film-seoullo)\.mp4$/,id);}
});
test('changed places are marked only when one stretch clearly stands out; otherwise nothing is claimed',()=>{
  const quiet=Array(15).fill(3);
  assert.equal(rangeFromDiffs(quiet),null,'regenerated cuts differ a little everywhere: no claim');
  const stretch=[...Array(6).fill(3),40,50,45,44,38,42,41,...Array(2).fill(3)];
  assert.deepEqual(((({from,to})=>({from,to}))(rangeFromDiffs(stretch))),{from:6,to:13});
  assert.equal(rangeFromDiffs(Array(15).fill(60)),null,'everything changed: the median rises and nothing stands out');
  assert.equal(rangeFromDiffs([...Array(5).fill(3),...Array(10).fill(40)]),null,'more than a little over half: not a useful mark');
  assert.equal(rangeFromDiffs([]),null);
  // 길이가 다른 앞 판(11-26): 같은 초끼리 대고, 앞 판이 먼저 끝난 칸은 새로 더한 곳이다.
  const was=globalThis.document;globalThis.document={createElement:()=>{let gray=0;return {getContext:()=>({drawImage(frame){gray=frame.gray;},getImageData:()=>({data:Uint8ClampedArray.from({length:24*24*4},()=>gray)})})};}};
  try{
    const now=Array.from({length:27},()=>({gray:90})),before=[...Array.from({length:24},()=>({gray:92})),null,null,null];
    assert.deepEqual((({from,to})=>({from,to}))(changedRange(now,before)),{from:24,to:27},'the stretch added after the old ending is the changed place');
    assert.equal(changedRange(now,before.slice(0,20)),null,'strips of different lengths are never compared');
  }finally{globalThis.document=was;}
  const review=read('film-review.mjs');
  assert.ok(review.includes('ensureStrip(previous.id,previous.src,count,other,total)'),'the older version is read at the same seconds as the current one');
  assert.ok(review.includes('poster?.moveTo((range.from+.5)/count*total);'),'the player waits on the frame that was measured as different');
  assert.equal(stripCount(15),15);assert.equal(stripCount(3),6);assert.equal(stripCount(200),30);
});
const at='2026-11-05T01:00:00.000Z';
const version=(id,label,extra={})=>({id,label,kind:'preview',guide:'',createdAt:at,media:{url:`/pulse/api/studio/media/${id}`,mimeType:'video/mp4',fileName:`${id}.mp4`},...extra});
const reviewState=(extra={})=>({mode:'customer',tab:'review',versionId:'',project:{id:'p',title:'오미톡 15초',ownerName:'담당',stage:'review',revision:3,versions:[version('v1','1차 시안'),version('v2','2차 시안')],messages:[{id:'m1',author:'customer',authorName:'고객',action:'feedback',versionId:'v1',seconds:8,text:'더 크게',resolved:true,at}],studio:{preferences:{},references:[],concepts:[],scenes:[],comments:[],sceneReviews:[],feedbackRounds:{drafts:[],rounds:[{id:'r1',number:1,versionId:'v1',versionLabel:'1차 시안',representativeName:'고객',submittedAt:at,items:[{id:'i1',messageId:'m1',seconds:8,text:'더 크게',resolved:true}]}],latestVersionId:'v2',latestVersionLabel:'2차 시안',canDraft:true,maxItems:20,nextNumber:2}}},...extra});
test('the review room keeps every contract the app and notifications reach for',()=>{
  const html=projectView(reviewState());
  for(const hook of ['id="review-video"','data-version="v2"','id="video-error"','id="review-approval"','id="review-feedback"','class="review-form','data-form="round-draft"','data-form="feedback"','data-action="approve" data-id="v2"','data-action="version-pick"','data-action="compare"','data-action="review-panel"','data-message-id="m1"','data-feedback-round-id="r1"','data-action="seek"','download="','data-mutate'])assert.ok(html.includes(hook),hook);
  assert.match(html,/2차 시안이에요\. 지난 의견 1개 중 1개를 반영했어요\./,'the compare sentence counts real notes');
  assert.doesNotMatch(html,/\scontrols[\s>=]/,'the room draws its own play button and timeline');
  // 쓰던 글을 다시 채우는 초안 키는 data-form + data-id다. 새 의견 칸은 언제나 new:<최신 판>이다.
  assert.match(html,/data-form="round-draft" data-id="new:v2" data-item-id="" data-draft-id="" data-version-id="v2"/);
  const drafting=reviewState();drafting.project.studio.feedbackRounds.drafts=[{id:'d1',current:true,versionId:'v2',versionLabel:'2차 시안',items:[{id:'n1',seconds:4,text:'글자를 키워요'}]}];
  const two=projectView(drafting);
  assert.match(two,/data-action="open-round-submit"[^>]*><span>의견 1개 보내기/,'the main button sends what was collected');
  assert.doesNotMatch(two,/data-action="approve"/,'collected notes come before approval');
  assert.match(two,/class="round-submit sx-round-sheet"/);assert.match(two,/name="representativeName"[^>]*required/);assert.match(two,/name="confirmed" value="yes" required/);
  assert.match(two,/data-action="round-remove-item" data-draft-id="d1" data-id="n1"/);
  assert.match(two,/class="sx-mark is-draft"/);
});
test('an older cut of the film shows where the new one is and takes no new note',()=>{
  const html=projectView(reviewState({versionId:'v1'}));
  assert.doesNotMatch(html,/data-form="round-draft" data-id="new:/);
  assert.match(html,/data-action="latest-version"/);
  assert.match(html,/1차 시안이에요\. 지금 보고 계신 판은 수정 전이에요\./);
  assert.match(html,/최신 시안으로 돌아오면 새 의견을 모을 수 있어요\./);
});
test('side by side uses the shared compare group so playing one does not stop the other',()=>{
  const html=projectView(reviewState({compare:true}));
  assert.match(html,/class="sx-dr-films compare-grid"/);
  assert.equal(html.split('<video').length-1,2);
  const app=read('app.mjs');
  assert.ok(app.includes(".closest('.compare-grid')"),'the play listener lets the compare group play together');
  assert.ok(app.includes("Array.from(main.querySelectorAll('.compare-grid video'))"));
});
test('redraws keep the film playing: the review video node is kept on every render, not only live refreshes',()=>{
  const app=read('app.mjs');
  assert.ok(app.includes("const media=remote||main.querySelector('#review-video')?Array.from(main.querySelectorAll('video,audio'))"));
  assert.ok(app.includes("for(const fresh of media.length?main.querySelectorAll('video,audio'):[])"));
  assert.ok(app.includes(".sx-draft[data-playing=\"true\"]"),'a playing draft still holds back live refresh');
});
test('the reel does not hold back live refresh, and the first screen is never redrawn over itself',()=>{
  assert.doesNotMatch(read('film-home.mjs'),/data-film-player/);
  assert.doesNotMatch(read('film-views.mjs'),/data-room-film data-film-player/);
  const app=read('app.mjs');
  assert.ok(app.includes("const keepEntry=!!entryHandle&&!s.project&&s.mode!=='staff';if(keepEntry)entryHandle.update("));
  assert.ok(app.includes("function overlayState(open){if(open)entryHandle?.pause();else entryHandle?.resume();"));
});
// 심사가 가장 약하다고 본 그림이 영상의 첫 프레임이었다(2026-11-05 맹검 5차). 멈춘 영상은 끝 컷에 서서 기다리고, 재생은 처음부터다.
const fakeVideo=({duration=15,readyState=1,currentTime=0,dataset={}}={})=>{const handlers={};return {duration,readyState,currentTime,paused:true,dataset,addEventListener(type,fn){(handlers[type]??=[]).push(fn);},fire(type){for(const fn of handlers[type]||[])fn();}};};
test('a paused film waits on its end shot and plays from the start',()=>{
  const video=fakeVideo();holdPoster(video);
  assert.equal(video.currentTime,15*POSTER_AT);assert.equal(Number(video.dataset.holding),15*POSTER_AT);
  video.fire('play');
  assert.equal(video.currentTime,0,'the first play starts the film from the beginning');assert.equal(video.dataset.holding,undefined);
  const later=fakeVideo({readyState:0});holdPoster(later);assert.equal(later.currentTime,0,'it waits for the length');later.fire('loadedmetadata');assert.equal(later.currentTime,15*POSTER_AT);
  const unknown=fakeVideo({duration:NaN});holdPoster(unknown);assert.equal(unknown.currentTime,0,'a film whose length is unknown stays put');
});
test('a revised film waits where it changed, and plays on from there',()=>{
  const video=fakeVideo(),poster=holdPoster(video);
  poster.moveTo(6);
  assert.equal(video.currentTime,6);assert.equal(video.dataset.holding,undefined);
  video.fire('play');assert.equal(video.currentTime,6,'it keeps going from the changed part');
  poster.moveTo(9);assert.equal(video.currentTime,6,'once the viewer has the film, nothing moves it');
});
test('redrawing the screen around the same film node does not move it',()=>{
  const seen=fakeVideo({currentTime:4.5});holdPoster(seen);assert.equal(seen.currentTime,4.5,'a film someone already moved stays where they left it');assert.equal(seen.dataset.holding,undefined);
  const waiting=fakeVideo({currentTime:12.6,dataset:{holding:'12.6'}});holdPoster(waiting);assert.equal(waiting.currentTime,12.6);
  waiting.fire('play');assert.equal(waiting.currentTime,0,'a film still waiting on its end shot still plays from the start after a redraw');
  const seeked=fakeVideo();holdPoster(seeked).release();seeked.fire('play');assert.equal(seeked.currentTime,15*POSTER_AT,'after a seek, play continues from the seek');
  // 의견의 시간을 눌러 옮기는 것처럼 다른 데서 옮기면 기다림이 풀리고, 달라진 곳을 찾아도 끌려가지 않는다.
  const moved=fakeVideo(),hold=holdPoster(moved);moved.currentTime=3;moved.fire('seeking');assert.equal(moved.dataset.holding,undefined);
  hold.moveTo(6);assert.equal(moved.currentTime,3);moved.fire('play');assert.equal(moved.currentTime,3);
  const own=fakeVideo();holdPoster(own);own.fire('seeking');assert.ok(own.dataset.holding,'its own seek does not count');
  // 손님이 0초에 세워 둔 영상은 화면을 다시 그려도 끝 컷으로 안 간다.
  const atZero=fakeVideo();holdPoster(atZero).release();atZero.currentTime=0;holdPoster(atZero);assert.equal(atZero.currentTime,0);assert.equal(atZero.dataset.holding,undefined);
});
test('delivery draws its own player over the same film and keeps live refresh from interrupting it',()=>{
  const state=reviewState({tab:'history'});
  state.project.stage='delivered';state.project.versions=[...state.project.versions,{...version('f1','15초 최종본'),kind:'final'}];
  const html=projectView(state);
  assert.match(html,/class="sx-room-screen sx-final" data-final><video class="sx-q-fill" src="[^"]+f1" playsinline preload="metadata" data-film-player aria-label="15초 최종본">/);
  assert.doesNotMatch(html,/\scontrols[\s>=]/);
  for(const hook of ['data-film-toggle','data-final-time','data-final-line','role="slider"','data-final-sound','data-final-full'])assert.ok(html.includes(hook),hook);
  assert.match(html,/download="[^"]+"/,'the file can still be taken from the same place');
  const app=read('app.mjs');
  assert.ok(app.includes("if(main.querySelector('[data-final]'))finalHandle=mountFinal(main);"));
  assert.ok(app.includes("finalHandle?.unmount();finalHandle=null;"),'the old listeners go when the screen is redrawn');
});
const scriptDraft={round:1,oneLine:'물에서도 번쩍 건져요',ratio:'9:16',model:null,cuts:[{seconds:1.5,what:'결정이 자라요.',say:'',text:''},{seconds:2,what:'이름이 떠요.',say:'한번 발라 봐요',text:'霜の肌理'}]};
test('12-04 하늘: the first draft is one list — each row carries its picture or number, the line, the on-screen words and its own answer buttons',()=>{
  const html=draftView(scriptDraft);
  assert.match(html,/^<div class="sx-room sx-draft is-script" data-room-a data-draft data-state="script" data-ratio="9:16">/);
  assert.equal(html.split('<li class="sx-cut').length-1,2,'one row per cut');
  assert.match(html,/<ol class="sx-cuts" data-cuts aria-label="컷 목록">/);
  const second=html.slice(html.indexOf('data-cut="1"'));
  assert.match(second,/<span class="sx-cut-pic is-no"><b class="sx-no">2<\/b>/,'a script row has its number where the picture will stand');
  assert.match(second,/<p class="sx-cut-what">이름이 떠요\.<\/p><p class="sx-cut-say"><span class="sx-nw">「한번<\/span> 발라 <span class="sx-nw">봐요」<\/span><\/p><p class="sx-small sx-cut-word">화면 글자 <b>霜の肌理<\/b><\/p>/);
  assert.doesNotMatch(html.slice(html.indexOf('data-cuts'),html.indexOf('</ol>',html.indexOf('data-cuts'))),/<img/,'no empty picture frame in the list');
  assert.equal(html.split('data-draft-do="ok"').length-1,2);assert.equal(html.split('data-draft-do="fix"').length-1,2,'every row is answered in place');
  // mountDraft가 찾는 칸은 모두 있어야 한다.
  for(const hook of ['data-cuts','data-count','data-decide-note','data-comment-input','data-draft-do="approve"','data-draft-do="send"'])assert.ok(html.includes(hook),hook);
  // 글을 시간에 맞춰 넘기면 읽기에 방해라(의뢰 흐름 9절 5번) 글 콘티 판에는 「차례로 보기」가 없다. 장면 이미지 판은 큰 그림 위에 있다.
  assert.doesNotMatch(html,/data-draft-do="play"/);
  const pictures=draftView({...scriptDraft,cuts:scriptDraft.cuts.map(cut=>({...cut,src:'./a.webp'}))});
  assert.match(pictures,/<div class="sx-cut-view" data-cut-view><img src="\.\/a\.webp" alt="" decoding="async" data-cut-big>/);assert.match(pictures,/data-draft-do="play"/);
  assert.match(pictures,/<button type="button" class="sx-cut-pic" data-cut-see aria-pressed="true" aria-label="[^"]+"><img src="\.\/a\.webp" alt="" loading="lazy" decoding="async"><span class="sx-no sx-cut-at">0:00<\/span><\/button>/);
  for(const hook of ['data-head','data-tc','data-cut-no','data-cut-line','data-draft-do="shut"'])assert.ok(pictures.includes(hook),hook);
  assert.match(pictures,/<section class="sx-room-a" data-stage="cuts">/);
});
// 맹검 6차: 21명 얼굴 격자는 「판매 목록」으로 읽혔다. 첫 판은 제작사가 고른 넷이고 전체(12-08부터 29명)는 손님이 열 때만 펼친다.
test('every kind offers four hand-picked models who fit that kind, and the whole cast stays one press away',async()=>{
  const {MODEL_PICKS,MODEL_LINES,KINDS}=await import('./public/pulse-app/request-data.mjs');
  const {ACTIVE_ROSTER_MODELS,IDOL_TEAMS,ACTIVE_SOLO_MODELS,ORIGINAL_CHARACTERS}=await import('./public/pulse-app/casting-catalog.mjs');
  // 12-08 3축 개편: 추천 넷은 지금 내놓는 출연진(버추얼 아이돌 · 오리지널 캐릭터)에서만 고른다.
  for(const kind of KINDS){
    const picks=MODEL_PICKS[kind.id];
    assert.equal(picks?.length,4,kind.id);assert.equal(new Set(picks).size,4,kind.id);
    for(const id of picks){assert.ok(ACTIVE_ROSTER_MODELS.some(model=>model.id===id),id);assert.ok(MODEL_LINES[id].fits.includes(kind.id),`${id} fits ${kind.id}`);}
  }
  const flow=read('request-flow.mjs');
  // 전체 출연진은 탭 셋 가운데 하나를 누르면 바로 보인다(12-15 2팀 + 솔로 2인): 아이돌 탭은 두 팀 여덟 명과 그 아래 펼친 전속 솔로 모델 두 명, 캐릭터는 다섯 종 전부. 접는 칸은 없다.
  assert.ok(flow.includes("monSwap(castStage(a,{tab:castTab},ctx))"));
  assert.ok(flow.includes("${IDOL_TEAMS.map(team=>castTeam(a,team)).join('')}"),'both teams');
  assert.ok(flow.includes("${ACTIVE_SOLO_MODELS.map(item=>castTile(a,item,fitOf(a,item))).join('')}"),'the two solo models, open under the teams');
  assert.doesNotMatch(flow,/moreidols|data-cast-extra|MORE_IDOLS|LESS_IDOLS|extraTeamOn/,'no fold left');
  assert.ok(flow.includes("${ORIGINAL_CHARACTERS.map(item=>castTile(a,item,fitOf(a,item))).join('')}"),'all five characters');
  assert.equal(IDOL_TEAMS.flatMap(team=>team.members).length+ACTIVE_SOLO_MODELS.length+ORIGINAL_CHARACTERS.length,ACTIVE_ROSTER_MODELS.length);
});
test('a customer is not shown empty scene fields, staff still are',()=>{
  const scene={id:'s1',title:'한 장면',description:'설명',duration:3,visibility:'customer',narration:'없음',screenText:''};
  const said={...scene,id:'s2',narration:'한번 발라 봐요',screenText:'霜の肌理'};
  const build=mode=>projectView({mode,tab:'storyboard',canEdit:true,project:{id:'p',title:'편',ownerName:'담당',stage:'review',revision:1,versions:[],messages:[],studio:{scenes:[scene,said],sceneReviews:[],assets:[],comments:[]}}});
  const customer=build('customer');
  assert.doesNotMatch(customer,/<dd>없음<\/dd>/);assert.match(customer,/<dd>한번 발라 봐요<\/dd>/);assert.match(customer,/<dd>霜の肌理<\/dd>/);
  assert.match(build('staff'),/<dd>없음<\/dd>/,'staff keep the full table');
});
// 11-05 밤 다음 판: 아르곤 H2 · M2, B3, B6, Fable F5, FA1 · FA2(r2), FA1(r3)과 운영에서 잰 쇼릴 이름 늦음.
// 브라우저처럼: src를 붙이거나 load()하면 시각 0 · readyState 0, loadedmetadata가 오면 readyState 1. once 듣개는 한 번 돌고 빠진다.
const reelVideo=()=>{const attrs=new Map(),handlers={},frames=[];let src='';
  return {muted:false,playsInline:false,loop:false,preload:'',poster:'',paused:true,currentTime:0,readyState:0,duration:14.08,loads:0,
    buffered:{length:0,start:()=>0,end:()=>0},
    get src(){return src;},set src(value){src=value;attrs.set('src',value);this.currentTime=0;this.readyState=0;},
    setAttribute(key,value){attrs.set(key,value);},removeAttribute(key){attrs.delete(key);if(key==='src')src='';},getAttribute(key){return attrs.get(key)??null;},
    load(){this.loads++;this.currentTime=0;this.readyState=0;},play(){this.paused=false;return Promise.resolve();},pause(){this.paused=true;},
    addEventListener(type,fn,opts){(handlers[type]??=[]).push({fn,once:!!opts?.once});},removeEventListener(type,fn){handlers[type]=(handlers[type]||[]).filter(item=>item.fn!==fn);},
    listeners(type){return (handlers[type]||[]).length;},
    fire(type){if(type==='loadedmetadata')this.readyState=1;const list=handlers[type]||[];handlers[type]=list.filter(item=>!item.once);for(const item of list)item.fn();},
    requestVideoFrameCallback(fn){frames.push(fn);return frames.length;},cancelVideoFrameCallback(){},
    frame(mediaTime){for(const fn of frames.splice(0))fn(0,{mediaTime});}};};
test('one scene moves at a time on the works page, it follows the hand, and an overlay lets go of a half-loaded file',async()=>{
  const {mountClips}=await import('./public/pulse-app/film-home.mjs');
  const card=id=>{const classes=new Set(),video=Object.assign(reelVideo(),{dataset:{clip:`./assets/request/${id}.mp4`}});return {dataset:{work:id},video,classes,classList:{add:name=>classes.add(name),remove:name=>classes.delete(name)},querySelector:()=>video};};
  const a=card('a'),b=card('b'),clips=mountClips([a,b]);
  assert.equal(a.video.getAttribute('src'),null,'그 쪽에 오기 전에는 파일을 받지 않는다');
  clips.play();assert.equal(a.video.getAttribute('src'),'./assets/request/a.mp4');assert.equal(b.video.getAttribute('src'),null);assert.equal(a.video.paused,false);
  // 영상은 첫 화면이 나온 뒤에 보인다. 그 전에는 아래 그림이 보인다.
  assert.equal(a.classes.has('is-live'),false);a.video.fire('playing');assert.equal(a.classes.has('is-live'),true);
  clips.pick('b');assert.equal(clips.current(),'b');assert.equal(a.video.paused,true);assert.equal(a.classes.has('is-live'),false,'앞 칸은 그림으로 돌아간다');assert.equal(b.video.paused,false);
  clips.pick('없는 칸');assert.equal(clips.current(),'b');
  // 의뢰서나 예시가 위를 덮으면 멈추고, 다 받지 못한 파일은 놓는다. 다 받은 파일은 멈추기만 한다.
  a.video.buffered={length:1,start:()=>0,end:()=>14.08};
  clips.suspend();assert.equal(b.video.paused,true);assert.equal(b.video.getAttribute('src'),null);assert.equal(a.video.getAttribute('src'),'./assets/request/a.mp4');
  b.video.fire('playing');assert.equal(b.classes.has('is-live'),false,'멈춘 뒤 늦게 온 신호는 칸을 켜지 않는다');
  clips.play();assert.equal(b.video.getAttribute('src'),'./assets/request/b.mp4','돌아오면 보던 칸부터 잇는다');
  clips.stop();assert.equal(a.video.getAttribute('src'),null);assert.equal(b.video.getAttribute('src'),null);
});
test('the request form reads choose-then-next: back and next come after the screen, which is named for what it holds',()=>{
  const flow=read('request-flow.mjs');
  const aside=flow.indexOf('<aside class="sx-q-screen"'),asideEnd=flow.indexOf('</aside>'),foot=flow.indexOf('<footer class="sx-q-foot">');
  assert.ok(aside>0&&asideEnd>aside&&foot>asideEnd,'이전 · 다음은 화면 칸 뒤 — 모델 단계에서 Tab이 모델 칸을 먼저 지난다');
  assert.ok(flow.includes(`$('.sx-q-screen').setAttribute('aria-label',s.id==='model'?t('모델 고르기'):t('미리 보기'));`));
  assert.ok(flow.includes(`form.scrollTop=0;$('.sx-q-ask').scrollTop=0;$('.sx-q-stage').scrollTop=0;`),'휴대폰은 바깥 칸이 스크롤된다 — 단계를 바꾸면 맨 위에서 연다');
  const css=read('film.css');
  assert.match(css,/\.sx-q-foot\{grid-column:1;grid-row:2;/);assert.match(css,/\.sx-q-screen\{grid-column:2;grid-row:1\/3;/);assert.match(css,/  \.sx-q-foot\{order:3;position:sticky;bottom:0;/);
});
test('the reopen forms live on the first page in one set, the link field unfolds from its own button, and the first screen keeps to the rules it set itself',()=>{
  // 2026-11-24 시안 A 「캐스팅 복도」: 숨은 다시 열기 판(닫기 단추 · 여는 단추 둘)이 1쪽 왼쪽 문 판의 양식 한 벌이 됐다.
  const html=entryView({});
  const door=html.slice(html.indexOf('<section class="sx-p is-door"'),html.indexOf('</section>',html.indexOf('<section class="sx-p is-door"')));
  assert.ok(door.includes('<div class="sx-invite" data-entry-invite>'),'the forms sit in the door, always shown');
  assert.equal((html.match(/data-entry-invite/g)||[]).length,1,'one set of forms only');
  assert.match(door,/<button type="button" class="sx-door-link sx-small" data-door-link aria-expanded="false" aria-controls="door-invite">초대코드로 열기<\/button><form class="sx-invite-form" id="door-invite" data-form="invite" hidden>/);
  assert.doesNotMatch(html,/data-entry="close"|sx-invite-close/,'nothing to close');
  const home=read('film-home.mjs');
  assert.ok(home.includes(`if(what==='open'){goDoor();return;}`),'the top button goes to the door');
  assert.ok(home.includes(`if(event.key!=='Escape'||$('[data-entry-mail]')?.hidden)return;showLink(false);linkButton.focus();`),'Esc folds the link field back while the mail form is there');
  assert.ok(home.includes('let closed=false;\n  function close(){if(closed)return;closed=true;')||home.includes('let closed=false;\r\n  function close(){if(closed)return;closed=true;'),'상영 창은 한 번만 닫힌다');
  assert.ok(home.includes(`if(!host){listScreening?.close();return;}`),'완성 광고 목록이 사라지면 그 목록에서 연 상영도 닫는다');
  assert.ok(read('app.mjs').includes(`held:!!(filmDemo||startRequest)`),'예시 · 의뢰서가 곧바로 열리는 주소에서는 첫 화면의 영상을 받지 않는다');
  const css=read('film.css')+read('film-legacy.css');
  assert.doesNotMatch(css,/min-aspect-ratio:1\/1\)/,'넓은 화면 질의는 좁은 화면 질의((max-aspect-ratio:1/1))의 정확한 여집합');
  assert.doesNotMatch(css,/box-shadow:0 -22px/,'가리는 것은 그라데이션으로 — 그림자 없음');
  assert.doesNotMatch(read('film.css'),/font-size:14px/,'글자 크기는 넷(제목 · 준제목 · 본문 15 · 작은 글 13)');
  // Fable 최종(pulse-film-20261105-next) F2~F5(F1 「닫아도 되감지 않음」은 닫는 판이 없어져 11-24에 거뒀다).
  const legacy=read('film-legacy.css'),film=read('film.css'),flow=read('request-flow.mjs');
  assert.match(legacy,/@media \(min-width:821px\) and \(min-aspect-ratio:10001\/10000\)\{html\.has-demo-nav \.sx-room-hero\{min-height:calc\(100dvh - var\(--demo-bar\)\)\}/,'F2 예시 방 높이는 넓은 화면만');
  assert.doesNotMatch(legacy,/^html\.has-demo-nav \.sx-room-hero\{/m);
  assert.match(film,/  \.sx-q\.sheet-open \.sx-q-credits\{transform:none;visibility:visible;/,'F3 닫힌 시트는 초점 밖');assert.ok(flow.includes('sheet(){setSheet(!host.classList.contains(\'sheet-open\'));}'));
  assert.ok(legacy.includes('  html.has-demo-nav .sx-q-top{top:var(--demo-bar)}'),'F4 예시 안 의뢰서 머리 막대는 예시 막대 아래');
  assert.doesNotMatch(film,/^\.sx-q-credits:not\(:has\(\.sx-q-line\)\)\{background:none\}/m,'F5 투명 처리는 넓은 화면 크레딧에만');
  // 12-16 유호님이 PC 앱에서 보신 겹침: 적은 내용 판이 미리 보기 칸(z-index 1) 안에 갇혀 답하는 칸(z-index 2) 밑에 깔렸고, 휴대폰에서는 칸이 숨어 열리지 않았다.
  // 판은 칸 밖 의뢰서 맨 위 층에 서고, 어느 단계에서든 열리며, 연 동안만 눌리고, Esc나 판 밖 누름으로 닫힌다.
  assert.match(flow,/<div class="sx-q-view" data-mon><\/div><\/aside>/,'미리 보기 칸 안에는 적은 내용 판이 없다');
  assert.ok(flow.indexOf('<div class="sx-q-credits" data-slate>')>flow.indexOf('<footer class="sx-q-foot">'),'적은 내용 판은 무대(답하는 칸 · 아래 단추 줄) 뒤, 의뢰서 맨 위 층에 선다');
  assert.match(film,/\.sx-q\[data-act\] \.sx-q-credits\{display:flex;position:fixed;[^}]*z-index:6;/,'하늘 판의 적은 내용 판은 어느 단계에서든 보이는 맨 위 판');
  assert.match(film,/\.sx-q\[data-act\]\.sheet-open \.sx-q-credits\{[^}]*pointer-events:auto;/,'연 판은 누를 수 있다');
  // Esc는 창에 건다: 판 안의 글이나 바탕을 눌러 초점이 body로 빠져도 닫힌다(12-16 교차 검수 A1 · GA1). 의뢰서를 닫으면 듣개도 뗀다.
  assert.ok(flow.includes(`const onSheetKey=event=>{if(event.key!=='Escape'||event.defaultPrevented||!host.classList.contains('sheet-open')||document.querySelector('dialog[open]'))return;event.preventDefault();setSheet(false);`),'Esc로 닫되, 위에 모달 대화상자가 떠 있으면 그 대화상자에 양보한다');
  assert.ok(flow.includes(`\n  addEventListener('keydown',onSheetKey);`)&&flow.includes(`unmount(){closed=true;removeEventListener('keydown',onSheetKey);`),'Esc 듣개는 창에 걸고 의뢰서를 닫을 때 뗀다');
  assert.doesNotMatch(flow,/host\.addEventListener\('keydown',event=>\{if\(event\.key==='Escape'/,'host에만 건 Esc 듣개는 남기지 않는다');
  assert.ok(flow.includes(`if(host.classList.contains('sheet-open')&&!event.target.closest?.('[data-slate],.sx-q-open-credits'))setSheet(false);`),'판 밖을 누르면 닫는다');
});
test('on narrow screens the ratio label sits inside the frame, and the end page keeps its three-line title on every height',()=>{
  const css=read('film.css');
  const narrowRequest=css.slice(css.indexOf('.sx-q{--ask:100%}'),css.indexOf('/* ── 머리 막대(프로젝트 화면) ── */'));
  assert.match(narrowRequest,/\.sx-q-finder \.sx-no\{top:6px;left:6px;padding:1px 6px;background:#000\}/,'above the frame it hides under the top bar and the box on the right');
  assert.doesNotMatch(css,/\.sx-end \.sx-display\{display:none\}/,'nothing covers the night sky, so the title never steps aside');
  assert.match(css,/  \.sx-end\{flex:1;padding:0 8px\}\s*\.sx-end-act\{margin-top:auto\}/,'on a phone the button stands at the bottom, over the grass');
});
// 11-10 제목(synk.im과 같은 세 줄) · 이력 소개 줄: 휴대폰 세로에서 둘 다 두면 글 묶음이 옛 판보다 61px 올라와 쇼릴 세로 컷(오미톡)의 턱에 닿았다(390×844 실측).
test('the first page has one h1 and the end page closes with the same two-line shape, short enough for the narrowest phone',()=>{
  const html=entryView({}),css=read('film.css');
  // 2026-12-04 하늘 한 벌: 1쪽 제목은 하늘 입구의 한 줄(문서의 h1 하나)이다. 끝 쪽 제목은 12-23부터 1쪽과 같은 두 줄이고 경력을 말하지 않는다(경력은 「만드는 사람」 쪽).
  // 12-15 흰 룩북: 앞 줄은 가늘게, 뒤 줄은 굵게 서도록 두 조각으로 둔다. 12-16 제목은 주소 한 줄로 15초 초안을 받는다는 말이다(하늘 겉은 예전 제목).
  assert.deepEqual(html.match(/<h1\b[\s\S]*?<\/h1>/g),['<h1 class="sx-door-title" data-door-title><span>상세페이지 주소만 넣으면</span> <b>15초 광고 초안이 나와요</b></h1>']);
  assert.match(html,/<div class="sx-end"><p class="sx-display"><span class="sx-ln"><span>우리 상품은 어떻게 나올지<\/span><\/span><span class="sx-ln"><span>초안부터 먼저 살펴보세요<\/span><\/span><\/p>/,'the end page title says what the client gets');
  assert.doesNotMatch(css,/\.sx-end \.sx-ln:(?:nth|last)-child/,'앞 줄은 가늘게, 뒤 줄은 굵게: 두 언어가 같은 규칙 하나를 쓴다');
  // 폭 320 화면의 글 자리는 280px이다. 제목 첫 줄은 36px에서 288px이었으니 32px이면 들어간다(Fable 11-10 P2).
  assert.match(css,/  \.sx-home \.sx-display\{font-size:32px;line-height:1\.22\}/);assert.match(css,/  \.sx-door-title\{font-size:32px;line-height:1\.22\}/);
});
// 11-10 큰 모니터 인물 장면 배율 시험은 저장소 시험 tests/pulse-film-scale.test.mjs에 있다 — 저장소 전용 도구 tools/화면배율.mjs를
// 쓰므로, 이 파일(회사 이미지 판의 격리 QA에 실림)에 두면 판 사본에서 ERR_MODULE_NOT_FOUND로 실패한다.
test('no public file of the customer app quotes internal decisions by name — comments included, a customer can read them with view-source',async()=>{
  const {readdirSync}=await import('node:fs');
  const dir=new URL('./public/pulse-app/',import.meta.url);
  const files=readdirSync(dir,{recursive:true}).map(String).filter(name=>/\.(mjs|js|css|html|webmanifest)$/.test(name));
  assert.ok(files.length>30);
  for(const name of files)assert.doesNotMatch(readFileSync(new URL(name.split('\\').join('/'),dir),'utf8'),/유호님/,name);
});
test('no public file of the customer app names an AI tool, comments included — a customer can read them with view-source',async()=>{
  const {readdirSync}=await import('node:fs');
  const dir=new URL('./public/pulse-app/',import.meta.url);
  const files=readdirSync(dir,{recursive:true}).map(String).filter(name=>/\.(mjs|js|css|html|webmanifest)$/.test(name));
  assert.ok(files.length>30,'공개 글 파일을 모두 읽는다');
  const tools=new RegExp(TOOL_NAMES);
  for(const name of files)assert.doesNotMatch(readFileSync(new URL(name.split('\\').join('/'),dir),'utf8'),tools,name);
});
// 11-11 판 6 시나리오 12: 끊긴 채 다시 연 앱에서 알림(「연결하지 못했어요」)이 맨 위 끊김 안내와 같은 자리에 겹쳐 그 첫 줄을 덮었다.
test('while the offline banner is up, the notice moves to the bottom so the two never share the top slot',()=>{
  const css=read('film.css');
  assert.match(css,/html\.sx \.connection-banner\{position:fixed;left:50%;top:12px;/,'the offline banner sits at the top');
  assert.match(css,/html\.sx \.notice\{position:fixed;left:50%;top:calc\(var\(--sx-m\) - 8px\);bottom:auto;/,'the notice normally sits at the top too');
  assert.match(css,/html\.sx body:has\(#connection-banner:not\(\[hidden\]\)\) \.notice\{top:auto;bottom:calc\(var\(--sx-m\) - 8px\)\}/,'with the banner up, the notice goes to the bottom');
  const html=read('index.html');
  assert.ok(html.indexOf('id="connection-banner"')>0&&html.indexOf('id="notice"')>0,'both live in the shell page');
});

// 화면 최종 검수(pulse-roster3axis-fe-20261208) F1 · F4: 고객 방 모델 제안 복도는 지금 출연진(+ 제안 · 고른 모델)만 두고, 오리지널 캐릭터는 그 사실을 적는다.
test('the model proposal corridor centres the proposed original character, marks it as ours, and keeps an older proposed model',async()=>{
  const {emptyAnswers}=await import('./public/pulse-app/request-data.mjs');
  const {hallOne}=await import('./public/pulse-app/hall.mjs');
  const room=modelId=>projectView({mode:'customer',tab:'overview',live:{},project:{id:'p',title:'오미톡',stage:'received',versions:[],studio:{assets:[],scenes:[],request:{number:'P-1',status:'submitted',answers:{...emptyAnswers(),models:[]},files:[],asks:[],notes:[],rounds:[],modelProposal:{modelId,status:'open',note:''}},strategy:{data:{}}}}});
  const centre=html=>{const first=html.match(/<div class="sx-hall" data-hall data-first="(\d+)" data-hall-key="models:/)?.[1];assert.ok(first,'a model corridor');return html.match(new RegExp(`data-hall-i="${first}" data-hall-id="([^"]+)"`))?.[1];};
  const ip=room('IP01');
  assert.match(ip,/data-hall-key="models:IP01:"/);
  assert.equal(centre(ip),'IP01','the proposed character stands in the middle');
  assert.match(ip,/data-hall-id="IP01"[^>]*><img class="is-char-img" src="/,'character art keeps its own framing');
  assert.match(ip,/<p class="sx-hall-note sx-small" data-hall-note>저희가 만든 오리지널 캐릭터예요<\/p>/);
  assert.doesNotMatch(ip,/AI로 만든 가상 인물이에요<\/p>/);
  assert.doesNotMatch(ip,/data-hall-id="(?:F09|M03)"/,'retired models and M03 stay out of the corridor');
  const old=room('M03');
  assert.match(old,/data-hall-key="models:M03:"/);
  assert.equal(centre(old),'M03','a room that was offered an older model (M03, outside the active roster) keeps it, in the middle');
  assert.doesNotMatch(old,/data-hall-id="M03"[^>]*><img class="is-char-img"/);
  // 12-09: 옛 스톡모델 12명은 지웠다 — M01을 제안받은 방이라도 복도에 세울 카드가 없다.
  assert.doesNotMatch(room('M01'),/data-hall-id="M01"/);
  const one=hallOne('IP02');
  assert.match(one,/^<div class="sx-hall is-one" data-hall-one data-hall-key="one:IP02" role="img"/);
  assert.match(one,/<img class="is-char-img" src="[^"]+" alt="" decoding="async">/);
  assert.doesNotMatch(one,/data-walk=/,'original characters do not carry a walking video URL');
  assert.match(one,/<p class="sx-hall-note sx-small">저희가 만든 오리지널 캐릭터예요<\/p><\/div>$/);
  const css=read('film.css');
  assert.ok(css.includes('.sx-hall-strip>img.is-char-img{object-position:56% 48%}'));
  for(const [id,pos] of [['IP01','59% 50%'],['IP02','60% 48%'],['IP03','59% 48%'],['IP04','57% 48%'],['IP05','58% 48%'],['IP06','62% 48%']])
    assert.ok(css.includes(`.sx-hall-strip[data-hall-id="${id}"]>img.is-char-img{object-position:${pos}}`),`${id} vertical strip focal point`);
  // 멈춘 복도(의뢰서 쓰기 · 모델 없는 방)도 현행 출연진(F12 중심, 아이돌 8 + 솔로 2 + 캐릭터 6)으로 통일되고 예전 일반 모델은 서지 않는다.
  const writing=projectView({mode:'customer',tab:'overview',live:{},project:{id:'p2',title:'오미톡',stage:'received',versions:[],studio:{assets:[],scenes:[],request:{number:'P-2',status:'writing',answers:{...emptyAnswers(),models:[]},files:[],asks:[],notes:[],rounds:[]},strategy:{data:{}}}}});
  const stoppedFirst=writing.match(/<div class="sx-hall" data-hall data-first="(\d+)" data-hall-key="stopped"/)?.[1];
  assert.ok(stoppedFirst,'stopped hall renders');
  assert.equal(writing.match(new RegExp(`data-hall-i="${stoppedFirst}" data-hall-id="([^"]+)"`))?.[1],'F12','stopped hall centres on RIVET leader F12');
  assert.doesNotMatch(writing,/data-hall-id="(F02|M01)"/,'stopped hall excludes deleted stock models');
  for(const id of ['IP01','IP02','IP03','IP04','IP05','IP06'])assert.ok(writing.includes(`data-hall-id="${id}"`),`stopped hall includes ${id}`);
  // 현행 아이돌(F08)은 앱 내 정본 사진을 쓰고(외부 wall.webp · 자동 반복 영상 없음), M03도 사진으로 선다. 걷는 영상이 있던 옛 스톡모델 12명(F02 등)은 12-09에 지워 띠가 없다.
  const oneF08=hallOne('F08');
  assert.match(oneF08,/src="\.\/assets\/casting\/f08\.webp"/);
  assert.doesNotMatch(oneF08,/data-walk=/,'active idols do not depend on omitted external wall video or unpausable autoplay');
  assert.doesNotMatch(hallOne('M03'),/data-walk=/,'M03 stands on its app photo');
  assert.equal(hallOne('F02'),'','a deleted stock model has no strip');
});

// 12-10 옛 스톡모델 삭제 후속(GA4 · GB3): 사진 상품의 열린 모델 제안이 지운 모델이면 빈 화면 대신 「다른 모델을 골라 주세요」와 말로 알려 주기,
// 지금 출연진 복도를 세운다. 지운 모델은 복도에 서지 않고, 다른 모델을 고르기 전에는 받아들이는 단추가 없다.
test('a photo room whose open proposal names a deleted model shows the fallback card, the say form and the current corridor without the deleted model',async()=>{
  const {emptyAnswers}=await import('./public/pulse-app/request-data.mjs');
  const {ACTIVE_ROSTER_MODELS}=await import('./public/pulse-app/casting-catalog.mjs');
  const html=projectView({mode:'customer',tab:'overview',live:{},project:{id:'p',title:'오미톡',stage:'received',versions:[],studio:{assets:[],scenes:[],request:{number:'P-1',status:'confirmed',answers:{...emptyAnswers(),package:'photo',models:[]},files:[],asks:[],notes:[],rounds:[],modelProposal:{modelId:'F01',status:'open',note:'합성 제안 메모',at:'2026-12-09T01:00:00.000Z'}},strategy:{data:{}}}}});
  assert.match(html,/<section class="sx-propose" data-room-in><h2 class="sx-serif">다른 모델을 골라 주세요<\/h2><p class="sx-body sx-propose-line">이전에 제안된 모델은 현재 선택할 수 없어요\. 사진을 눌러 다른 모델을 고르거나 아래에서 말로 알려 주세요\.<\/p><p class="sx-small">합성 제안 메모<\/p>/);
  assert.match(html,/data-form="model-say"/,'answering in words stays');
  // F2: 큰 제목 · 이끄는 글도 「이 모델로 갈까요?」 대신 다시 골라 달라고 말한다(사진 상품은 첫 장 앞).
  assert.match(html,/<h1 class="sx-display" data-room-title>모델을 다시 골라 주세요<\/h1>/);
  assert.match(html,/전에 제안드렸던 모델은 지금 고를 수 없어요\. 첫 장을 만들기 전에 다른 모델을 골라 주세요\./);
  assert.doesNotMatch(html,/오른쪽에서/);
  assert.match(html,/data-propose-key="unavailable:2026-12-09T01:00:00\.000Z"/);
  assert.match(html,/data-hall-key="models:unavailable:2026-12-09T01:00:00\.000Z"/,'a corridor to pick another model');
  const ids=[...html.matchAll(/data-hall-id="([^"]+)"/g)].map(match=>match[1]);
  assert.deepEqual([...new Set(ids)],ACTIVE_ROSTER_MODELS.map(model=>model.id),'only the current roster stands in the corridor');
  assert.doesNotMatch(html,/data-hall-id="F01"/);assert.doesNotMatch(html,/data-room-do="model-accept"/,'the deleted proposal itself is never accepted');
  // 12-10 2차 보완: 복도를 열자마자 가운데 선 현행 모델을 넘기지 않고 바로 고를 수 있다(hallView 처음 가운데 칸과 같은 사람).
  const first=Number(html.match(/data-first="(\d+)" data-hall-key="models:unavailable:/)?.[1]);
  const centre=html.match(new RegExp(`data-hall-i="${first}" data-hall-id="([^"]+)"`))?.[1];
  assert.ok(centre&&ACTIVE_ROSTER_MODELS.some(model=>model.id===centre),'the corridor opens on a current model');
  const {modelCard}=await import('./public/pulse-app/room-view.mjs');
  const name=modelCard(centre).name;
  assert.match(html,new RegExp(`<div class="sx-room-go" data-room-in data-room-pick-go><button type="button" class="sx-go is-solid" data-room-model="${centre}"><span>${name}(?:으로|로) 바꿀게요</span>`),'the centred model can be chosen at once');
  assert.match(html,/<form class="sx-propose-say" id="room-model-say" data-form="model-say"/,'answering in words renders at once');
  // 복도에서 다른 모델을 가운데로 데려오면 주 단추가 「{이름}{로} 바꿀게요」(data-room-model)로 다시 그려진다.
  const views=read('film-views.mjs');
  assert.match(views,/if\(m\.unavailable&&!pick\)return '<div class="sx-room-go" data-room-in data-room-pick-go><\/div>';/);
  assert.match(views,/m=unavailable\?\{id:'',unavailable:true\}:modelCard\(proposal\);/);
});

// 12-10 3차 보완(GB3): 고를 수 없는 방에서 복도 모델을 바꾸면 주 단추(data-room-model)가 새로 고른 모델로 다시 그려지고, 누르면 그 모델이 answer_model로 간다.
test('in an unavailable room a corridor pick redraws the main button for that model and pressing it sends that model id',()=>{
  const listeners={},replaced=[];
  const elementOf=html=>{const id=html.match(/data-room-model="([^"]+)"/)?.[1];return {html,dataset:id?{roomModel:id}:{}};};
  let go={html:'<div class="sx-room-go" data-room-in data-room-pick-go></div>',replaceWith(next){replaced.push(next);go={...next,replaceWith:go.replaceWith};}};
  const host={
    matches:selector=>selector==='[data-propose-key^="unavailable:"]'||selector==='[data-propose-key]',
    querySelector:selector=>selector==='[data-room-pick-go]'?go:null,
    querySelectorAll:()=>[],
    addEventListener:(type,fn)=>{(listeners[type]||=[]).push(fn);},
  };
  const root={querySelector:selector=>selector==='.sx-room,.sx-shell,.sx-draft'?host:null};
  const hadDocument=Object.hasOwn(globalThis,'document'),oldDocument=globalThis.document;
  globalThis.document={createElement:()=>{const box={};Object.defineProperty(box,'innerHTML',{set(value){box.first=elementOf(value);}});Object.defineProperty(box,'firstElementChild',{get:()=>box.first});return box;}};
  try{
    const sent=[],ui={};
    mountRoom(root,{animate:false,ui,onModel:value=>sent.push(value)});
    for(const id of ['F13','F12']){
      for(const fn of listeners['sx-hall-pick']||[])fn({detail:{id}});
      assert.equal(ui.pick,id);
      assert.match(replaced.at(-1).html,new RegExp(`data-room-model="${id}"`),'the main button now names '+id);
    }
    const target={closest:selector=>selector==='[data-room-model]'?replaced.at(-1):null};
    for(const fn of listeners.click||[])fn({target});
    assert.deepEqual(sent,[{modelId:'F12'}],'pressing the redrawn button answers with the newly picked model');
  }finally{if(hadDocument)globalThis.document=oldDocument;else delete globalThis.document;}
});

// 12-10 4차 보완(F2): 영상 주문의 열린 모델 제안이 지운 모델이면 큰 제목과 이끄는 글이 「장면을 만들기 전」으로 다시 골라 달라고 말한다.
test('F2: a film room whose open proposal names a deleted model asks again before the scenes',async()=>{
  const {emptyAnswers}=await import('./public/pulse-app/request-data.mjs');
  const html=projectView({mode:'customer',tab:'overview',live:{},project:{id:'p',title:'오미톡',stage:'received',versions:[],studio:{assets:[],scenes:[],request:{number:'P-1',status:'confirmed',answers:{...emptyAnswers(),package:'s15',models:[]},files:[],asks:[],notes:[],rounds:[],modelProposal:{modelId:'F01',status:'open',note:'',at:'2026-12-09T01:00:00.000Z'}},strategy:{data:{}}}}});
  assert.match(html,/<h1 class="sx-display" data-room-title>모델을 다시 골라 주세요<\/h1>/);
  assert.match(html,/전에 제안드렸던 모델은 지금 고를 수 없어요\. 장면을 만들기 전에 다른 모델을 골라 주세요\./);
  assert.match(html,/사진을 눌러 다른 모델을 고르거나 아래에서 말로 알려 주세요\./);
  assert.doesNotMatch(html,/이 모델로 갈까요\?/);
});

// 12-10 4차 보완(F1): 방향 제안의 모델이 지워져 대체 모델을 먼저 세운 방향 고르기 화면은 「추천대로 맡기기」를 내지 않는다 —
// 제목 「모델과 방향을 함께 골라 주세요」, 대체 모델을 밝히는 이끄는 글, 무대 아래 대체 안내, 주 단추 「이대로 정하기」 + 방향 이름.
test('F1: a direction whose proposed model was deleted never offers 「leave it to our pick」 and names the stand-in model',async()=>{
  const {roomModel}=await import('./public/pulse-app/room-view.mjs');
  const {directionView}=await import('./public/pulse-app/film-views.mjs');
  const {emptyAnswers}=await import('./public/pulse-app/request-data.mjs');
  globalThis.location??=new URL('http://localhost/pulse-app/');
  const option=(id,name,extra={})=>({id,name,sentence:`${name} 한 문장`,flow:[{at:'0:00',text:'처음'}],why:'왜',assetId:'img-'+id,recommended:false,...extra});
  const project={id:'p1',title:'오미톡',ownerName:'김하늘',stage:'received',versions:[],messages:[],requestFlow:true,studio:{assets:[{id:'img-a',mimeType:'image/jpeg',fileName:'a.jpg',url:'/pulse/api/studio/media/img-a'},{id:'img-b',mimeType:'image/jpeg',fileName:'b.jpg',url:'/pulse/api/studio/media/img-b'}],scenes:[],strategy:{revision:1,data:{}},
    request:{status:'confirmed',number:'P-2026-ABCD',submittedAt:'2026-12-09T00:00:00.000Z',confirmedAt:'2026-12-09T01:00:00.000Z',answers:{...emptyAnswers(),kind:'food',package:'s15',models:[]},files:[],asks:[],notes:[],rounds:[],
      directionProposal:{round:1,status:'open',lead:'두 방향으로 나눴어요.',options:[option('a','아니, 잠깐',{recommended:true}),option('b','톡')],modelId:'F01',price:390000,dueDate:'2026-12-20',revisions:2}}}};
  const p=roomModel(project),d=p.direction;
  assert.equal(d.model,null,'the deleted proposal model is gone');assert.equal(d.noModel,false);
  const html=directionView(p);
  assert.match(html,/<h1 class="sx-display" data-room-title data-dp-title>모델과 방향을 함께 골라 주세요<\/h1>/);
  const stand=html.match(/data-dp-lede>제안드렸던 모델은 지금 고를 수 없어 (.+?) 모델을 먼저 세워 두었어요\. 띠를 눌러 다른 모델로 바꿀 수 있어요\.<\/p>/);
  assert.ok(stand,'the lede names the stand-in model');
  assert.doesNotMatch(html,/추천대로 맡기|추천드려요/,'nothing reads as our recommendation');
  assert.match(html,/<span data-dp-go>이대로 정하기<\/span><span class="sx-dp-go-name" data-dp-go-name>「아니, 잠깐」<\/span>/);
  assert.match(html,/data-dp-hint>제안 모델 대신 먼저 세워 둔 모델이에요\. 띠를 누르면 다른 모델로 바뀌어요\.<\/p>/);
  assert.doesNotMatch(html,/data-hall-id="F01"/);
  // 손님이 다른 모델을 고르면 무대 아래는 바꾼 모델 안내로 돌아간다.
  const start=html.match(/<input type="hidden" name="modelId" value="(\w*)">/)?.[1];
  assert.ok(start,'the stand-in model goes with the form so the server accepts the pick');
  const other=[...new Set([...html.matchAll(/data-hall-id="(\w+)"/g)].map(m=>m[1]))].find(id=>id!==start);
  assert.ok(other);
  const picked=directionView(p,{ui:{modelId:other}});
  assert.match(picked,/data-dp-hint>이 모델로 바꿔 장면 이미지에서 보여 드려요\.<\/p>/);
  assert.doesNotMatch(picked,/추천대로 맡기/);
});

// 12-10 4차 보완(F4): 지운 모델(F01)과 그 헤어 · 옷이 남은 체험 기록을 복구하면 모델 · 헤어 · 옷을 모두 비운다(「미정 / 모델 헤어 2」처럼 엇갈리지 않게).
test('F4: restoring a demo trial that names a deleted model clears its hair and outfit too',async()=>{
  const {createDemoSession}=await import('./public/pulse-app/demo.mjs');
  const values=new Map(),storage={getItem:key=>values.get(key)||null,setItem:(key,value)=>values.set(key,value),removeItem:key=>values.delete(key)};
  let demo=createDemoSession({storage});const project=demo.snapshot().project;
  await demo.request('/pulse/api/studio',{method:'POST',body:{action:'save_strategy',revision:project.revision,strategy:{...project.studio.strategy.data,scheduleNotes:'체험 메모'}}});
  const key=[...values.keys()][0],saved=JSON.parse(values.get(key));
  saved.project.studio.strategy.data.castingSelection={...saved.project.studio.strategy.data.castingSelection,modelId:'F01',hair:'look-2',outfit:'look-1',notes:'합성 메모'};
  values.set(key,JSON.stringify(saved));
  demo=createDemoSession({storage});
  const casting=demo.snapshot().project.studio.strategy.data.castingSelection;
  assert.equal(casting.modelId,'');assert.equal(casting.hair,'');assert.equal(casting.outfit,'');
  assert.equal(casting.notes,'합성 메모','other casting fields stay');
  assert.equal(demo.snapshot().project.studio.strategy.data.scheduleNotes,'체험 메모','the trial progress stays');
});
test('F4: a deleted model clears only its own hair (look-2) and outfit, a shared hair like wave stays',async()=>{
  const {createDemoSession}=await import('./public/pulse-app/demo.mjs');
  const values=new Map(),storage={getItem:key=>values.get(key)||null,setItem:(key,value)=>values.set(key,value),removeItem:key=>values.delete(key)};
  let demo=createDemoSession({storage});const project=demo.snapshot().project;
  await demo.request('/pulse/api/studio',{method:'POST',body:{action:'save_strategy',revision:project.revision,strategy:{...project.studio.strategy.data,scheduleNotes:'체험 메모'}}});
  const key=[...values.keys()][0],saved=JSON.parse(values.get(key));
  saved.project.studio.strategy.data.castingSelection={...saved.project.studio.strategy.data.castingSelection,modelId:'F01',hair:'wave',outfit:'look-1'};
  saved.project.studio.strategy.history=saved.project.studio.strategy.history.map(previous=>previous?.data?.castingSelection?{...previous,data:{...previous.data,castingSelection:{...previous.data.castingSelection,modelId:'F01',hair:'look-2',outfit:'look-1'}}}:previous);
  values.set(key,JSON.stringify(saved));
  demo=createDemoSession({storage});
  const {data,history}=demo.snapshot().project.studio.strategy,casting=data.castingSelection;
  assert.equal(casting.modelId,'');assert.equal(casting.hair,'wave','a shared hair is not tied to the deleted model');assert.equal(casting.outfit,'');
  assert.ok(history.some(previous=>previous?.data?.castingSelection),'the history row with look-2 is really checked');
  for(const previous of history.filter(previous=>previous?.data?.castingSelection)){const c=previous.data.castingSelection;assert.equal(c.modelId,'');assert.equal(c.hair,'','model-only hair look-2 is cleared');assert.equal(c.outfit,'');}
});
// 사진 주문(모델 사진 다섯 장)은 보낼 때만 목소리, 소리, 끝 화면을 빼고, 초안 저장은 골라 둔 값을 지킨다. 칸 목록과 보내기 약속도 사진을 따른다(12-14 화면 최종 검수 FA2 · FA3).
test('photo order: hidden parts leave only on send, and the photo draft promises the first photo',async()=>{
  const {emptyAnswers,answersForServer}=await import('./public/pulse-app/request-data.mjs');
  const film={...emptyAnswers(),package:'s15',voice:'narration',music:'warm',endCard:'line',endLine:'오늘만 20% 할인'},photo={...film,package:'photo'};
  const sent=answersForServer(photo);
  for(const key of ['voice','music','endCard','endLine'])assert.equal(key in sent,false,`${key} is not sent with a photo order`);
  const kept=answersForServer(photo,{draft:true});
  assert.deepEqual([kept.voice,kept.music,kept.endCard,kept.endLine],['narration','warm','line','오늘만 20% 할인'],'a draft save keeps what was picked, so switching back to a film restores it');
  assert.equal('endLine' in answersForServer({...film,endCard:'logo'}),false,'a logo-only end card sends no line');
  assert.equal(answersForServer({...film,endCard:'logo'},{draft:true}).endLine,'오늘만 20% 할인','but the draft keeps the typed line');
  const draft=read('request-draft.mjs'),backend=read('request-backend.mjs');
  assert.ok(draft.includes("const parts=()=>isPhoto()?PARTS.filter(id=>id!=='sound'&&id!=='end'):PARTS;"),'photo drafts have no sound or end-screen part');
  assert.ok(draft.includes("t('담당자가 이 초안을 보고 첫 장과 확정 금액을 연락받을 곳으로 보내 드립니다."),'the photo send sheet promises the first photo, not two directions');
  assert.ok(draft.includes("t('{why} 초안은 그대로입니다.',{why:mode==='capture'?shotSay||reasonText(shotReason,true):reasonText(reason,true)})"),'a failed re-read inside a draft does not ask to start over with the name');
  assert.ok(backend.includes('body:{answers:answersForServer(values,{draft:true}),step}'),'the public draft save keeps hidden parts');
  assert.ok(backend.includes("async save(values){await act('request_save',{answers:answersForServer(values)});}"),'the room save writes the answers staff read, so it follows the send rules');
  assert.equal((backend.match(/answersForServer\(values,\{draft:true\}\)/g)||[]).length,1,'only the public draft keeps hidden parts');
  assert.equal((backend.match(/answersForServer\(values\)/g)||[]).length,3,'the room save and both submits use the send rules');
});

// 195 핵심 검수: 마우스를 올린 단추의 글자가 바탕에 묻히지 않는다. 흰 알약의 밝은 바탕 규칙이 흰 글자 단추(공유하기, 이미 받은 뒤의 단추)에 닿지 않아야 한다.
test('the light hover of the white pills never reaches a button with white letters',()=>{
  const css=read('film.css'),hover=[...css.matchAll(/([^{}]+):hover\{background:(#F2F6FB|#EEF3FA)\}/g)].map(([,selector])=>selector.split(',').at(-1).trim());
  assert.ok(hover.length>=4,'밝은 hover 규칙이 있다');
  assert.ok(hover.includes('.sx-watch:not([data-got]) .sx-gets .sx-go:not(.sx-share-btn)'),'납품 칸의 공유하기 단추는 빠져 있다');
  assert.match(css,/\.sx-watch\[data-got\] \.sx-gets \.sx-go:not\(\.is-gap\):hover/);
  assert.match(css,/:is\(\.sx-room-media,\.sx-watch-film\)>\.empty-visual \.button\{background:#fff;border-color:transparent;color:var\(--sky-navy\)\}/,'링크로만 준 파일의 판은 방과 영상 화면에서 같은 단추다');
});
