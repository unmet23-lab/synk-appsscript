// PULSE 출연진 3축 개편(2026-12-08)과 2팀 + 전속 솔로 2인 체제(12-15 로스터 개편): 첫 화면과 새 의뢰서에서 예전 일반 모델 13명(M01~M06 · F01~F07)과
// 퇴역한 여섯 명(F09 세린 · F10 미아 · F11 소이 · F15 보니 · M09 재윤 · M10 유찬)을 빼고, ① 버추얼 아이돌 2팀(RIVET · NOCTIN)과 전속 솔로 모델 2인(M07 노아 · M08 시우)
// ② 오리지널 캐릭터 6종(IP01~IP06) ③ 브랜드 맞춤 전속 제작을 세운다. OPALIN · SWELL은 해체해 어디에도 서지 않는다.
// 12-09 유호님 지시로 예전 일반 모델 가운데 M03 유호를 뺀 12명(REMOVED_IDS)은 카탈로그 · 자산에서 모두 지웠다(CASTING_MODELS 29 → 17, ALL 34 → 22).
// 카탈로그와 서버 검증은 남은 M03과 퇴역한 여섯 명은 계속 읽고, 지운 12명의 ID는 더 이상 받지 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,dirname,resolve} from 'node:path';

globalThis.location??=new URL('http://localhost/pulse-app/');
const appDir=new URL('./public/pulse-app/',import.meta.url);
// PULSE 채널에 공개 중인 데뷔 필름. 12-16 옛 데뷔 티저 두 편을 채널에서 내려 RIVET은 EP.01 데뷔 필름으로 잇고, NOCTIN은 12-17 공개한 EP.01로 잇는다.
function checkTeasers(html,section){
  const expected={RIVET:'https://www.youtube.com/shorts/Slki-jECk4I',NOCTIN:'https://www.youtube.com/shorts/PoSKroHaNH0'};
  const links=[...html.matchAll(/<a class="sx-team-teaser" [^>]+>/g)].map(m=>m[0]);
  assert.equal(links.length,2,section);
  assert.ok(!html.includes('AQSesHhCqWU')&&!html.includes('nc0wngklxjw'),`${section} 내린 옛 티저 주소가 남지 않는다`);
  for(const [team,url] of Object.entries(expected)){
    assert.equal(IDOL_TEAMS.find(item=>item.id===team).teaserUrl,url,`${section} teaser ${team}`);
    const link=links.find(s=>s.includes(`href="${url}"`));
    assert.ok(link?.includes(`aria-label="데뷔 필름 보기: ${team} (새 탭)"`),team);
    assert.match(link,/target="_blank" rel="noopener noreferrer"/);
  }
}
// 첫 화면의 「필름 보기」(12-15): 유튜브로 나가지 않고 앱 안 상영 창이 열린다. 목록에 제 영상이 있는 팀만 단추가 서고(12-17부터 RIVET과 NOCTIN 둘 다), 들리는 이름에 보이는 글이 들어 있다.
function checkTeamFilms(html){
  const buttons=[...html.matchAll(/<button type="button" class="sx-team-teaser" data-work="([^"]+)" aria-label="([^"]+)">(?:<svg[\s\S]*?<\/svg>)?([^<]+)<\/button>/g)].map(m=>m.slice(1));
  const withFilm=IDOL_TEAMS.filter(team=>FINISHED_FILMS.some(film=>film.cast===team.name));
  assert.ok(withFilm.length>=1,'적어도 한 팀은 제 영상이 있다');
  // 들리는 이름은 보이는 글(「필름 보기」)로 시작하고 작품 이름이 뒤따른다(12-16 작품 이름이 「RIVET EP.01」이 되며 「… 보기」 꼴이 보이는 글을 잃었다).
  assert.deepEqual(buttons.map(([id,label,text])=>[FINISHED_FILMS.find(film=>film.id===id)?.cast,label.startsWith(text),text]),withFilm.map(team=>[team.name,true,'필름 보기']));
  assert.doesNotMatch(html,/youtube\.com|target="_blank"/,'the first screen plays the team film in the app');
}
const read=name=>readFileSync(new URL(name,appDir),'utf8');
const {entryView}=await import('./public/pulse-app/film-home.mjs');
const {FINISHED_FILMS}=await import('./public/pulse-app/films-view.mjs');
const catalog=await import('./public/pulse-app/casting-catalog.mjs');
const {CASTING_MODELS,ORIGINAL_CHARACTERS,IDOL_TEAMS,ACTIVE_IDOL_MODELS,SOLO_MODEL_IDS,ACTIVE_SOLO_MODELS,isSoloModel,ACTIVE_ROSTER_MODELS,ALL_CASTING_MODELS,isOriginalCharacter,modelLooks}=catalog;
const {MODEL_PICKS,MODEL_LINES,KINDS,WIN,STEPS,emptyAnswers,modelOf}=await import('./public/pulse-app/request-data.mjs');
const {stepView,castStageView,castSet,modelFilm,castTabOf}=await import('./public/pulse-app/request-flow.mjs');
const {modelCard}=await import('./public/pulse-app/room-view.mjs');
const {dialogContent}=await import('./public/pulse-app/views.mjs');
const {normalizeDemoCasting}=await import('./public/pulse-app/casting-view.mjs');
const {normalizeRequestAnswers}=await import('./pulse-requests.mjs');

const LEGACY_IDS=['M01','M02','M03','M04','M05','M06','F01','F02','F03','F04','F05','F06','F07'];
const LEGACY_NAMES=['유나','하린','이안','지유','태준','서진','소연','민재','은정','채원','준호','한결'];
const LEGACY_FILES=LEGACY_IDS.map(id=>`${id.toLowerCase()}.webp`);
// 12-09 카탈로그 · 자산에서 지운 12명(예전 일반 모델 가운데 M03 유호만 남는다).
const REMOVED_IDS=LEGACY_IDS.filter(id=>id!=='M03');
const CHAR_FILES=['mongle','solio','noya','yuzu','bito','moru'].map(name=>`${name}-studio-169.webp`);
const doorOf=html=>{const at=html.indexOf('<section class="sx-p is-door"');return html.slice(at,html.indexOf('</section>',at));};
// 12-15 흰 룩북: 출연진은 1쪽 문 판에서 나와 제 쪽(2쪽 is-cast)에 선다. 하늘 겉(?look=sky)도 같은 쪽 짜임이다.
const castOf=html=>{const at=html.indexOf('<section class="sx-p is-cast"');return html.slice(at,html.indexOf('</section>',at));};
// 퇴역한 여섯 명(12-09 다섯 명 + 12-15 F15 보니)과 해체한 두 팀, 전속 솔로 모델 두 명(F08 윤슬은 12-15 RIVET 편입).
const RETIRED_IDS=['F09','F10','F11','F15','M09','M10'];
const RETIRED_NAMES=['세린','미아','소이','보니','재윤','유찬'];
const DISBANDED=['OPALIN','SWELL'];
const SOLOS=[['M07','노아'],['M08','시우']];
const gone=html=>{
  for(const id of RETIRED_IDS)assert.doesNotMatch(html,new RegExp(`data-id="${id}"|value="${id}"|/${id.toLowerCase()}[.-]|model-scene-${id.toLowerCase()}(?:-l)?\\.webp`),id);
  for(const name of [...RETIRED_NAMES,...DISBANDED])assert.ok(!html.includes(name),name);
};

test('카탈로그: 활성 출연진은 아이돌 8명 + 전속 솔로 모델 2명 + 오리지널 캐릭터 6종(16)이고 예전 일반 모델과 퇴역한 여섯 명은 0명, 조회 정본은 23종',()=>{
  assert.equal(CASTING_MODELS.length,17,'12-09 옛 스톡모델 12명을 지운 사람 카탈로그(M03 + 퇴역 6 + 아이돌 8 + 솔로 2)');
  assert.deepEqual(ORIGINAL_CHARACTERS.map(item=>[item.id,item.name,item.nameEn]),[['IP01','몽글','MONGLE'],['IP02','솔리오','SOLIO'],['IP03','노야','NOYA'],['IP04','유주','YUZU'],['IP05','비토','BITO'],['IP06','모루','MORU']]);
  for(const item of ORIGINAL_CHARACTERS){assert.equal(item.category,'character');assert.match(item.image,/^\.\/assets\/casting\/ip\/[a-z]+-studio-169\.webp$/);assert.equal(item.photos[0].src,item.image);assert.equal(modelLooks(item.id),null,`${item.id}: 옷 · 머리 없음`);assert.ok(isOriginalCharacter(item.id));}
  assert.deepEqual(IDOL_TEAMS.map(team=>[team.id,team.featured,team.members.join(',')]),[['RIVET',true,'F12,F13,F14,F08'],['NOCTIN',true,'M11,M12,M13,M14']],'OPALIN · SWELL 해체');
  assert.deepEqual(ACTIVE_IDOL_MODELS.map(item=>item.id),['F12','F13','F14','F08','M11','M12','M13','M14']);
  assert.deepEqual(SOLO_MODEL_IDS,['M07','M08']);assert.ok(Object.isFrozen(SOLO_MODEL_IDS)&&Object.isFrozen(ACTIVE_SOLO_MODELS));
  assert.deepEqual(ACTIVE_SOLO_MODELS.map(item=>[item.id,item.name]),SOLOS);
  for(const item of ACTIVE_SOLO_MODELS){assert.equal(item,CASTING_MODELS.find(model=>model.id===item.id),`${item.id}: 카탈로그의 같은 사람`);assert.ok(isSoloModel(item.id));assert.ok(!isOriginalCharacter(item.id));assert.ok(modelLooks(item.id),`${item.id}: 옷 · 머리 사진 그대로`);}
  for(const id of [...RETIRED_IDS,'F08','F12','M14','IP01','M01'])assert.equal(isSoloModel(id),false,id);
  assert.deepEqual(ACTIVE_ROSTER_MODELS.map(item=>item.id),['F12','F13','F14','F08','M11','M12','M13','M14','M07','M08','IP01','IP02','IP03','IP04','IP05','IP06'],'아이돌 8 → 솔로 2 → 캐릭터 6');
  assert.equal(ACTIVE_ROSTER_MODELS.length,16);assert.equal(ALL_CASTING_MODELS.length,23);
  for(const id of ['M03',...RETIRED_IDS]){assert.ok(!ACTIVE_ROSTER_MODELS.some(item=>item.id===id),id);assert.ok(ALL_CASTING_MODELS.some(item=>item.id===id),`${id} still reads`);assert.ok(!isOriginalCharacter(id));}
  for(const id of REMOVED_IDS){assert.ok(!CASTING_MODELS.some(item=>item.id===id),`${id} removed 12-09`);assert.ok(!ALL_CASTING_MODELS.some(item=>item.id===id),`${id} removed 12-09`);assert.equal(modelOf(id),undefined,id);assert.equal(modelLooks(id),null,id);}
  for(const item of ALL_CASTING_MODELS)assert.equal(modelOf(item.id),item,item.id);
  // 예전 방이 퇴역한 사람을 골라 두었으면 직원 목록 끝에 그 한 명만 붙는다.
  assert.deepEqual(catalog.rosterWith('F09','F09','M10','F15','F15','IP02','').map(item=>item.id).slice(16),['F09','M10','F15']);
});

test('첫 화면 1쪽: 예전 일반 모델 13명과 퇴역한 여섯 명, 해체한 두 팀은 이름 · 그림 어느 것도 서지 않는다',()=>{
  const html=entryView({});
  for(const name of LEGACY_NAMES)assert.ok(!html.includes(name),name);
  for(const file of LEGACY_FILES)assert.ok(!html.includes(`/${file}`),file);
  for(const id of LEGACY_IDS)assert.doesNotMatch(html,new RegExp(`model-scene-${id.toLowerCase()}\\.webp`),id);
  gone(html);gone(entryView({custom:true,real:true}));
  assert.doesNotMatch(html,/광고에 나올 모델|AI 모델 29명|아이돌 4팀/);
});

test('하늘 겉 2쪽 출연진: 두 팀은 나란히, 그 아래 전속 솔로 모델 두 명의 가로 카드 — 접는 칸과 더보기 단추는 없다. 흰 룩북은 출연진 쪽이 없다',()=>{
  const html=entryView({look:'sky'}),door=castOf(html);assert.ok(!entryView({}).includes('<section class="sx-p is-cast"'),'12-16 흰 룩북은 출연진 쪽을 걷었다(맡길 수 있는 일 쪽의 작은 얼굴 한 줄뿐)');
  assert.ok(door.includes('<h2 class="sx-display sx-door-cast-head" id="door-cast-head" data-in>광고에 나올 출연진</h2>'));
  assert.ok(!doorOf(html).includes('sx-door-cast'),'1쪽 문 판에는 출연진이 없다');
  assert.ok(door.includes('<b>버추얼 아이돌</b><span>대표 여자 1팀 RIVET, 남자 1팀 NOCTIN</span></p></div>'));
  const grid=door.slice(door.indexOf('<div class="sx-door-team-grid">'),door.indexOf('<div class="sx-door-solos"'));
  assert.equal((grid.match(/<div class="sx-door-team" role="group" aria-label="(RIVET|NOCTIN)">/g)||[]).length,2,'두 팀이 한 격자에 나란히');
  for(const name of ['RIVET','카린','레아','루이','윤슬','NOCTIN','태혁','카일','제이든','도하'])assert.ok(grid.includes(name),name);
  checkTeamFilms(grid);
  for(const id of ['f12','f13','f14','f08','m11','m12','m13','m14'])assert.ok(grid.includes(`./assets/casting/${id}.webp`),id);
  // 솔로 칸: 팀 격자 바로 아래, 캐릭터 칸 위. 제목 · 부제는 확정 문구, 두 장은 노아 · 시우 차례.
  const solos=door.slice(door.indexOf('<div class="sx-door-solos"'),door.indexOf('<div class="sx-door-chars">'));
  assert.ok(door.indexOf('<div class="sx-door-solos"')>door.indexOf('<div class="sx-door-team-grid">'));
  assert.ok(solos.startsWith('<div class="sx-door-solos" role="group" aria-labelledby="door-solos-head"><p class="sx-door-axis-label" id="door-solos-head"><b>전속 솔로 모델</b><span>광고에 바로 투입하는 2인</span></p><ol>'));
  assert.equal((solos.match(/<li>/g)||[]).length,2);
  // 고르지 않는 하늘 겉에서는 사진 설명을 그대로 읽어 준다.
  const sky=castOf(entryView({look:'sky'}));
  for(const [id,name] of SOLOS)assert.ok(sky.includes(`<li><img data-src="./assets/casting/${id.toLowerCase()}.webp" alt="${MODEL_LINES[id].line}" width="540" height="720" loading="lazy" decoding="async"><span>${name}</span></li>`),name);
  assert.ok(!solos.includes('윤슬'),'윤슬은 RIVET 칸에만');assert.ok(solos.indexOf('노아')<solos.indexOf('시우'));
  for(const word of ['다른 팀 더보기','추가 팀','sx-door-more','data-door-more-teams','data-door-extra-teams','door-more-teams','is-extra'])assert.ok(!door.includes(word),word);
  gone(door);
  assert.doesNotMatch(door,/style=/,'CSP: style 속성 없음');
  const home=read('film-home.mjs');
  assert.doesNotMatch(home,/DOOR_MORE|DOOR_LESS|data-door-more-teams|data-door-extra-teams/,'더보기 글 · 단추 · 손잡이를 모두 걷었다');
  // 솔로 카드는 팀 칸과 같은 판(옅은 남색 · 흰 테두리 · 16px 모서리)이고 두 장이 한 줄, 낮은 창의 얼굴 칸 규칙보다 한 단계 위 선택자다.
  const css=read('film.css');
  assert.ok(css.includes('.sx-door-cast .sx-door-solos ol{grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}'));
  assert.ok(css.includes('.sx-door-cast .sx-door-solos li{position:static;display:flex;align-items:center;gap:10px;min-width:0;padding:8px 10px 8px 8px;border-radius:16px;background:rgba(8,30,62,.28);box-shadow:inset 0 0 0 1px rgba(255,255,255,.14)}'));
  assert.ok(css.includes('.sx-door-team{min-width:0;padding:10px 10px 8px;border-radius:16px;background:rgba(8,30,62,.28);box-shadow:inset 0 0 0 1px rgba(255,255,255,.14)}'),'팀 칸과 같은 판');
  assert.doesNotMatch(css,/\.sx-door-more|\.sx-door-team-grid\.is-extra|\.sx-cast-more|\.sx-cast-extra/,'걷은 단추 · 칸의 규칙도 남기지 않는다');
});

test('하늘 겉 2쪽 출연진: 오리지널 캐릭터 6종의 스튜디오 정본 그림과 브랜드 맞춤 전속 제작 입구(흰 룩북은 맡길 수 있는 일 쪽의 전속 제작 줄)',()=>{
  const html=entryView({look:'sky',custom:true}),door=castOf(html);
  assert.ok(door.includes('<b>오리지널 캐릭터 6종</b>'));
  for(const name of ['몽글','솔리오','노야','유주','비토','모루'])assert.ok(door.includes(`<span>${name}</span>`),name);
  for(const file of CHAR_FILES)assert.ok(door.includes(`<img class="is-char-img" data-src="./assets/casting/ip/${file}"`),file);
  assert.ok(door.includes('<span class="sx-door-custom-badge">전속 제작</span><p class="sx-door-custom-title">브랜드 맞춤 전속 제작</p>'));
  assert.ok(door.includes('우리 브랜드 전용 AI 모델과 가게 마스코트를 새로 제작해 내 광고 방에 보관하고 다음 편에도 이어 써요.'));
  assert.ok(!door.includes('대표나 직원 디지털 모델'),'real=false일 때는 실존 인물 안내를 숨긴다');
  assert.match(door,/<button type="button" class="sx-door-custom-go" data-entry="start-custom"><span>맞춤 전속 제작으로 의뢰하기<\/span>/);
  // 요약 한 줄은 맞춤 전속 제작 스위치와 상관없이 같다(맞춤 제작은 제 칸이 말한다).
  const sum='<span>버추얼 아이돌 2팀과 전속 솔로 모델 2인, 오리지널 캐릭터 6종 가운데 골라요.</span> <span>다음 편도 같은 모델로 이어 가요.</span>';
  assert.ok(door.includes(sum));
  assert.doesNotMatch(door,/style=/,'CSP: style 속성 없음');
  // real=true일 때만 대표나 직원 디지털 모델 안내가 함께 보인다.
  const withReal=castOf(entryView({look:'sky',custom:true,real:true}));
  assert.ok(withReal.includes('우리 브랜드 전용 AI 모델, 가게 마스코트, 대표나 직원 디지털 모델까지 새로 제작해 내 광고 방에 보관하고 다음 편에도 이어 써요.'));
  // personaRequest(custom=false)가 꺼져 있으면 맞춤 전속 제작 카드와 단추가 숨는다.
  const noCustom=castOf(entryView({look:'sky',custom:false}));
  assert.match(noCustom,/data-door-custom hidden>/);
  assert.match(noCustom,/data-entry="start-custom" hidden>/);
  assert.ok(noCustom.includes(sum));
  // 접수를 쉬는 동안은 이어 쓰기가 있어도 맞춤 전속 제작 단추는 숨는다.
  const paused=castOf(entryView({look:'sky',custom:true,paused:{state:'paused',until:'',note:'',noteEn:''}}));
  assert.match(paused,/data-entry="start-custom" hidden>/);
  const pausedResume=castOf(entryView({look:'sky',custom:true,resume:true,paused:{state:'paused',until:'',note:'',noteEn:''}}));
  assert.match(pausedResume,/data-entry="start-custom" hidden>/);
  const home=read('film-home.mjs');
  assert.ok(home.includes("if(what==='start-custom'){if(event.target.closest('[data-entry]').hidden)return;(onStartCustom||onStart)?.();return;}"));
  assert.ok(home.includes("const syncCustomButtons=()=>{const off=!customOn||!!intake.paused;$$('[data-entry=\"start-custom\"]').forEach(button=>{button.hidden=off;});};"),'접수 상태 · 스위치가 바뀌면 단추도 따라 숨는다');
  // 앱은 맞춤 전속 제작을 고른 채 의뢰서를 연다.
  assert.ok(read('app.mjs').includes('onStartCustom:()=>openPublicRequest({customExclusive:true}),'));
  assert.ok(read('request-backend.mjs').includes('customExclusive:customExclusive===true,'));
  assert.ok(read('request-flow.mjs').includes("if(backend.customExclusive&&ctx.flags.request&&!a.modelChoice&&!a.models.length)a.modelChoice='custom';"));
});

test('첫 화면 3쪽 · 5쪽 · index.html: 현행 아이돌 장면과 확정 문구',()=>{
  // 12-16 흰 룩북은 세 번 확인 1/3이 방향 두 안이라 모델 장면은 하늘 겉에만 돈다. 5쪽 둘째 약속은 명단을 늘어놓지 않고 「출연자는 제품에 맞게」로 말한다.
  const html=entryView({}),sky=entryView({look:'sky'});
  for(const id of ['f12','m13','f14','m08']){assert.ok(sky.includes(`./assets/request/model-scene-${id}.webp`),id);assert.ok(existsSync(new URL(`assets/request/model-scene-${id}-l.webp`,appDir)),id);assert.ok(!html.includes(`model-scene-${id}`),id);}
  assert.ok(html.includes('제품과 결이 맞는 모델이나 캐릭터를 추천받거나, 브랜드 전용 모델과 마스코트를 새로 만들어요. 내 광고 방에 보관해 두고 다음 편도 같은 모델로 이어 갈 수 있어요.'));
  assert.doesNotMatch(html,/버추얼 아이돌 2팀과 전속 솔로 모델 2인|자막 규격으로 이어 가요/);
  // 12-23 창 제목과 공유 카드의 소개 글에서도 명단을 내리고 첫 화면과 같은 말로 시작한다.
  assert.ok(read('index.html').includes('<meta name="description" content="모델과 장면, 한마디까지 채운 초안을 무료로 확인해요. 맡기신 뒤에는 전용 방에서 시안을 보고 완성본 파일까지 받아요.">'));assert.doesNotMatch(read('index.html'),/버추얼 아이돌|전속 솔로|오리지널 캐릭터/);
});

test('추천 넷 · 업종 예시 · 의뢰서 출연진 단계에 예전 일반 모델과 퇴역한 여섯 명의 ID가 0건이다',()=>{
  // 12-15 확정 추천 넷: 모두 지금 내놓는 출연진이고 그 업종이 fits에 든다.
  assert.deepEqual({...MODEL_PICKS},{beauty:['F12','M12','M08','IP04'],food:['F08','M07','F14','IP03'],fashion:['F12','M11','F14','M13'],living:['M07','IP01','IP04','M08'],digital:['F13','M14','IP02','F14'],app:['IP02','IP05','M14','F14'],place:['F08','M11','IP03','IP01'],brand:['F12','M11','IP01','IP02']});
  for(const [kind,ids] of Object.entries(MODEL_PICKS))for(const id of ids){assert.ok(!LEGACY_IDS.includes(id)&&!RETIRED_IDS.includes(id),`${kind}: ${id}`);assert.ok(ACTIVE_ROSTER_MODELS.some(item=>item.id===id),`${kind}: ${id}`);assert.ok(MODEL_LINES[id].fits.includes(kind),`${id} fits ${kind}`);}
  for(const item of ORIGINAL_CHARACTERS)assert.equal(MODEL_LINES[item.id].line,item.description,item.id);
  // 솔로 두 명의 한 줄은 확정 문구다.
  assert.deepEqual(SOLOS.map(([id])=>MODEL_LINES[id].line),['햇살 같은 밝은 혼혈 솔로 모델','눈 밑 매력점이 돋보이는 감성 장발 솔로 모델']);
  // 업종 예시 장면(확정표): 퇴역한 세린 · 미아 · 소이(f09 · f10 · f11)를 모두 걷고 지금 출연진 장면으로.
  const shots=Object.fromEntries(KINDS.filter(item=>item.shotShape==='scene').map(item=>[item.id,[item.shot,item.who]]));
  assert.deepEqual(shots,{
    food:['./assets/request/model-scene-f08.webp','예시 장면 · 윤슬 · 검은 단발과 흰 재킷, 편안하게 웃는 얼굴'],
    beauty:['./assets/request/model-scene-f12.webp','예시 장면 · 카린 · 긴 백금발과 은빛 재킷, 서늘하고 세련된 분위기'],
    fashion:['./assets/request/model-scene-m08.webp','예시 장면 · 시우 · 눈 밑 매력점이 돋보이는 감성 장발 솔로 모델'],
    living:['./assets/request/model-scene-m07.webp','예시 장면 · 노아 · 햇살 같은 밝은 혼혈 솔로 모델'],
    digital:['./assets/request/model-scene-f13.webp','예시 장면 · 레아 · 긴 검은 생머리와 짙은 파란 셔츠, 또렷한 눈매'],
    app:['./assets/request/model-scene-m14.webp','예시 장면 · 도하 · 얇은 안경과 먹색 니트, 차분하고 지적인 분위기'],
    place:['./assets/request/model-scene-m11.webp','예시 장면 · 태혁 · 목을 덮는 검은 머리와 검은 롱코트, 깊은 눈빛'],
  });
  for(const [shot] of Object.values(shots)){assert.ok(existsSync(new URL(shot.replace('./',''),appDir)),shot);assert.ok(existsSync(new URL(shot.replace('./','').replace(/\.webp$/,'-l.webp'),appDir)),`${shot}: 큰 판`);}
  gone(JSON.stringify(KINDS));
  gone(JSON.stringify(WIN));
  const laugh=WIN.find(item=>item.id==='laugh');
  assert.equal(laugh.poster,'./assets/request/model-scene-m07.webp');
  assert.ok(laugh.cap.includes('노아'));
  const step=STEPS.find(item=>item.id==='model'),ctx={flags:{request:true,real:false,models:false}};
  for(const kind of Object.keys(MODEL_PICKS)){
    const a={...emptyAnswers(),kind};
    const html=[stepView('model',a,step,0,1,ctx),castStageView(a,{tab:'idol'},ctx),castStageView(a,{tab:'character'},ctx),castStageView(a,{tab:'custom'},ctx)].join('');
    for(const id of LEGACY_IDS)assert.doesNotMatch(html,new RegExp(`data-id="${id}"|/${id.toLowerCase()}[.-]|model-scene-${id.toLowerCase()}\\.webp`),`${kind}: ${id}`);
    for(const name of LEGACY_NAMES)assert.ok(!html.includes(name),`${kind}: ${name}`);
    gone(html);
  }
});

test('의뢰서 출연진 단계: 안내 문구, 브랜드 맞춤 전속 제작 카드, 탭 셋, 대표 팀 · 펼친 전속 솔로 모델 2인, 캐릭터 여섯, 맞춤 제작 안내',()=>{
  const step=STEPS.find(item=>item.id==='model'),on={flags:{request:true,real:false,models:false}},onReal={flags:{request:true,real:true,models:false}},off={flags:{request:false,real:false,models:false}};
  const a={...emptyAnswers(),kind:'food'};
  const left=stepView('model',a,step,0,1,on);
  assert.ok(left.includes('버추얼 아이돌 2팀, 전속 솔로 모델 2인, 오리지널 캐릭터 6종, 브랜드 맞춤 전속 제작 가운데 고르실 수 있어요. 출연진은 두 명까지 함께 고를 수 있어요.'));
  assert.ok(left.includes('<div class="sx-custom-appeal" data-custom-appeal data-in><span class="sx-custom-appeal-badge" data-custom-badge>전속 제작</span><b class="sx-custom-appeal-title">우리 브랜드만의 전속 모델이나 마스코트가 필요하신가요?</b>'));
  assert.ok(left.includes('브랜드 전용 AI 모델과 가게 마스코트를 새로 제작해 드려요. 승인 후 내 광고 방에 저장되어 시리즈로 계속 쓸 수 있어요.'));
  assert.ok(stepView('model',a,step,0,1,onReal).includes('브랜드 전용 AI 모델, 가게 마스코트, 대표나 직원 디지털 모델을 새로 제작해 드려요.'));
  assert.ok(left.includes('<button type="button" class="sx-custom-appeal-go" aria-pressed="false" data-do="modelchoice" data-id="custom">브랜드 맞춤 전속 제작 신청</button>'));
  for(const chip of ['추천해 주세요','사람 없이 제품만'])assert.ok(left.includes(chip),chip);
  const picked=stepView('model',{...a,modelChoice:'custom'},step,0,1,on);
  assert.ok(picked.includes('<div class="sx-custom-appeal is-on" data-custom-appeal data-in><span class="sx-custom-appeal-badge" data-custom-badge>브랜드 맞춤 전속 제작 선택됨</span>'));
  assert.ok(picked.includes('aria-pressed="true" data-do="modelchoice" data-id="custom"'));
  const leftOff=stepView('model',a,step,0,1,off);
  assert.ok(!leftOff.includes('sx-custom-appeal'),'스위치가 꺼져 있으면 카드가 없다(서버가 그 고름을 받지 않는다)');
  assert.ok(leftOff.includes('버추얼 아이돌 2팀, 전속 솔로 모델 2인, 오리지널 캐릭터 6종 가운데 고르실 수 있어요. 출연진은 두 명까지 함께 고를 수 있어요.'));
  // 탭 셋
  const idol=castStageView(a,{tab:'idol'},on);
  assert.ok(idol.includes('<div class="sx-cast-tabs" role="tablist" aria-label="광고에 나올 출연진">'));
  for(const [id,label,on2] of [['idol','아이돌과 솔로 모델',true],['character','오리지널 캐릭터',false],['custom','브랜드 맞춤 제작',false]])assert.ok(idol.includes(`aria-selected="${on2}" tabindex="${on2?0:-1}" data-do="casttab" data-id="${id}">${label}</button>`),id);
  assert.ok(idol.includes('<p class="sx-cast-group sx-small">대표 팀</p>'));
  for(const [team,line] of [['RIVET','대표 걸그룹 4인'],['NOCTIN','대표 보이그룹 4인']])assert.ok(idol.includes(`<b>${team}</b><span class="sx-small">${line}</span>`),team);
  checkTeasers(idol,'request');
  // 대표 팀 바로 아래 전속 솔로 모델 2인 묶음이 펼친 채 선다(접는 단추 없음). 이름 줄은 SOLO와 확정 쓰임 한 줄, 두 칸은 노아 · 시우.
  const soloAt=idol.indexOf('<p class="sx-cast-group sx-small">전속 솔로 모델 2인</p><div class="sx-cast-team is-solos" role="group" aria-label="전속 솔로 모델 2인"><p class="sx-cast-team-head"><b>SOLO</b><span class="sx-small">음료, 카페, 뷰티, 라이프스타일 광고 모델</span></p><div class="sx-cast-row is-solos">');
  assert.ok(soloAt>idol.indexOf('<b>NOCTIN</b>'),'솔로 묶음은 두 팀 바로 아래');
  const soloRow=idol.slice(soloAt,idol.indexOf('</div></div>',soloAt));
  assert.deepEqual([...soloRow.matchAll(/data-do="model" data-id="(\w+)"/g)].map(m=>m[1]),['M07','M08']);
  for(const word of ['moreidols','data-cast-extra','cast-more-teams','다른 팀 더보기','추가 팀'])assert.ok(!idol.includes(word),word);
  gone(idol);
  for(const id of [...IDOL_TEAMS.flatMap(team=>team.members),...SOLO_MODEL_IDS])assert.ok(idol.includes(`data-do="model" data-id="${id}"`),id);
  assert.equal((idol.match(/data-do="model" data-id="/g)||[]).length,10,'아이돌 탭에는 여덟 명 + 솔로 두 명');
  for(const item of ORIGINAL_CHARACTERS)assert.ok(!idol.includes(`data-id="${item.id}"`),`${item.id} is on its own tab`);
  // 아이돌 큰 칸은 장면 사진(960 · 1600 판), 캐릭터 큰 칸은 스튜디오 정본 그림(없는 model-scene-ip*.webp를 부르지 않는다).
  assert.ok(idol.includes('./assets/request/model-scene-f08.webp'),'food: 첫 추천(윤슬, RIVET)이 큰 칸에');
  assert.ok(idol.includes('data-portrait-name aria-hidden="true">윤슬 · 검은 단발과 흰 재킷, 편안하게 웃는 얼굴<'));
  // 윤슬이나 솔로 모델을 고르면 아이돌 탭에서 그 사람이 큰 칸에 선다.
  for(const [id,name,line] of [['F08','윤슬','검은 단발과 흰 재킷, 편안하게 웃는 얼굴'],['M07','노아','햇살 같은 밝은 혼혈 솔로 모델'],['M08','시우','눈 밑 매력점이 돋보이는 감성 장발 솔로 모델']]){
    const picked={...a,kind:'app',models:[id]};assert.equal(castTabOf(picked,on),'idol',id);
    const board=castStageView(picked,{tab:castTabOf(picked,on)},on);
    assert.ok(board.includes(`./assets/request/model-scene-${id.toLowerCase()}.webp`),id);assert.ok(board.includes(`data-portrait-name aria-hidden="true">${name} · ${line}<`),id);
    assert.match(board,new RegExp(`class="sx-cast is-on" aria-pressed="true" aria-label="[^"]*" data-do="model" data-id="${id}"`),`${id}: 칸이 눌린 채`);
  }
  const chars=castStageView(a,{tab:'character'},on);
  assert.ok(chars.includes('<p class="sx-cast-group sx-small">오리지널 캐릭터 6종</p>'));
  for(const item of ORIGINAL_CHARACTERS){assert.ok(chars.includes(`data-do="model" data-id="${item.id}"><img class="is-char-img" src="${item.image}"`),item.id);}
  assert.ok(chars.includes(`<img data-portrait src="./assets/casting/ip/noya-studio-169.webp"`),'food: 첫 추천 캐릭터(노야)가 큰 칸에');
  assert.doesNotMatch(chars+idol,/model-scene-ip\d/);
  // 맞춤 제작 탭
  const custom=castStageView(a,{tab:'custom'},on);
  assert.ok(custom.includes('<span class="sx-cast-custom-badge">전속 제작</span><h2 class="sx-cast-custom-title">우리 브랜드만의 전속 모델이나 마스코트가 필요하신가요?</h2>'));
  for(const kind of ['브랜드 전용 AI 모델','가게 마스코트','내 광고 방 보관과 시리즈 재사용'])assert.ok(custom.includes(`<b>${kind}</b>`),kind);
  assert.ok(!custom.includes('대표나 직원 디지털 모델'));
  assert.ok(castStageView(a,{tab:'custom'},onReal).includes('<b>대표나 직원 디지털 모델</b>'));
  assert.ok(custom.includes('data-do="modelchoice" data-id="custom"><span>브랜드 맞춤 전속 제작 신청</span>'));
  assert.ok(castStageView({...a,modelChoice:'custom'},{tab:'custom'},on).includes('<span class="sx-cast-custom-badge">브랜드 맞춤 전속 제작 선택됨</span>'));
  const stageOff=castStageView(a,{tab:'custom'},off);
  assert.ok(!stageOff.includes('data-id="custom"'),'스위치가 꺼져 있으면 맞춤 제작 탭 자체를 숨긴다');
  assert.ok(!stageOff.includes('data-do="modelchoice"'));
  // 고른 것에 맞는 탭에서 다시 선다.
  assert.equal(castTabOf({...a,models:['IP02']},on),'character');assert.equal(castTabOf({...a,models:['M12']},on),'idol');assert.equal(castTabOf({...a,modelChoice:'custom'},on),'custom');assert.equal(castTabOf({...a,modelChoice:'custom'},off),'idol');
  // 탭 전환은 둘러보기 전용(기존 선택을 바꾸지 않음)이고, modelchoice는 맞춤 탭에서도 showChoice()를 부른다.
  const flow=read('request-flow.mjs');
  assert.ok(!flow.includes("if(id==='custom'&&ctx.flags.request&&a.modelChoice!=='custom')"),'B1: 탭 전환이 modelChoice를 덮지 않는다');
  assert.ok(flow.includes("if(!choiceText(a)&&!a.models.length&&id!=='custom')showModel(leadOf(a,id)?.id);"),'B3: 미선택 탭 전환 시 왼쪽 소개도 갱신');
  assert.ok(flow.includes("if(a.modelChoice==='custom'&&ctx.flags.request)castTab='custom';renderMonitor('model');}showChoice();"),'B2: 맞춤 탭에서도 modelchoice 뒤 showChoice 실행');
  assert.ok(read('app.mjs').includes('rosterWith(d?.modelId,...(a.models||[]),r.modelProposal?.modelId)'),'A5: 예전 모델 2명 모두 유지');
});

test('안전장치: 캐릭터는 큰 판 srcset · 캐스팅북 영상 · 옷 머리 사진을 부르지 않고, 고객 방 카드는 정본 그림을 쓴다',()=>{
  for(const item of ORIGINAL_CHARACTERS){
    assert.equal(castSet(item),'',item.id);assert.equal(modelFilm(item),null,item.id);
    const card=modelCard(item.id);assert.equal(card.name,item.name);assert.equal(card.scene,item.image);assert.equal(card.character,true);
  }
  assert.equal(modelCard('F08').scene,undefined,'아이돌은 그대로 장면 사진 경로(film-views modelScene)');
  assert.ok(read('film-views.mjs').includes("const modelScene=id=>isOriginalCharacter(id)?modelCard(id)?.image||'':`${ASSET}model-scene-${String(id).toLowerCase()}.webp`;"));
  const flow=read('request-flow.mjs');
  assert.ok(flow.includes("const bigScene=item=>isOriginalCharacter(item.id)?item.image:`${ASSET}model-scene-${String(item.id).toLowerCase()}.webp`;"));
  assert.ok(flow.includes("if(isOriginalCharacter(a.models[0]))a.hair=a.outfit='';"),'캐릭터를 고르면 옷 · 머리를 비운다');
  // 직원 캐스팅 폼 · 데모 캐스팅은 캐릭터 ID도 읽는다(옷 · 머리 선택은 공통 값).
  assert.equal(normalizeDemoCasting({modelId:'IP03'}).modelId,'IP03');
  assert.throws(()=>normalizeDemoCasting({modelId:'IP09'}));
});

test('고객 · 직원 모델 고르기: 고객은 활성 16종만, 직원은 활성 목록 + 예전 방의 고른 모델 한 명만 끝에',()=>{
  const recast=dialogContent('recast');
  assert.equal(recast.split('name="modelId"').length-1,16);
  for(const id of [...LEGACY_IDS,...RETIRED_IDS])assert.ok(!recast.includes(`value="${id}"`),id);
  for(const item of [...ACTIVE_IDOL_MODELS,...ACTIVE_SOLO_MODELS,...ORIGINAL_CHARACTERS])assert.ok(recast.includes(`value="${item.id}"`),item.id);
  for(const [id,line] of [['F08','검은 단발과 흰 재킷, 편안하게 웃는 얼굴'],['M07','햇살 같은 밝은 혼혈 솔로 모델'],['M08','눈 밑 매력점이 돋보이는 감성 장발 솔로 모델']])assert.ok(recast.includes(line),`${id}: 바뀐 한 줄`);
  gone(recast);
  const fresh=dialogContent('desk-propose',{kind:'app',modelId:''});
  assert.equal(fresh.split('<option ').length-1,16);for(const id of [...LEGACY_IDS,...RETIRED_IDS])assert.ok(!fresh.includes(`value="${id}"`),id);
  gone(fresh);
  const legacy=dialogContent('desk-propose',{kind:'food',modelId:'M03'});
  assert.equal(legacy.split('<option ').length-1,17);assert.match(legacy,/<option value="M03" selected>[^<]*<\/option><\/select>/,'예전 모델(M03)은 끝에 하나만');
  // 12-09 지운 옛 스톡모델(M06)을 골라 둔 방은 붙일 카탈로그 줄이 없어 활성 16종만 선다.
  const removed=dialogContent('desk-propose',{kind:'food',modelId:'M06'});
  assert.equal(removed.split('<option ').length-1,16);assert.ok(!removed.includes('value="M06"'));
  // 퇴역한 사람을 골라 둔 예전 방도 그 한 명만 끝에 붙어 저장된 고름이 읽힌다.
  const retired=dialogContent('desk-propose',{kind:'food',modelId:'F10'});
  assert.equal(retired.split('<option ').length-1,17);assert.match(retired,/<option value="F10" selected>[^<]*<\/option><\/select>/);
  assert.deepEqual(catalog.rosterWith('M03','M03','IP02','').map(item=>item.id).slice(16),['M03']);
  assert.deepEqual(catalog.rosterWith('F01','M06').map(item=>item.id).slice(16),[],'지운 12명은 끝에 붙지 않는다');
  assert.ok(read('app.mjs').includes('models=[...active,...rosterWith(d?.modelId,...(a.models||[]),r.modelProposal?.modelId).filter(model=>!active.includes(model))];'),'방향 제안 대화상자도 같은 규칙(예전 모델 2명 모두 유지)');
});

test('서버 답 정리: 캐릭터 ID를 받고 옷 · 머리는 비우며, 남은 예전 ID(M03 · 퇴역 6명)는 계속 받고 지운 12명의 ID는 거절한다',()=>{
  const base={name:'합성 제품',kind:'food',channels:['shorts'],package:'s15',consent:true,rights:true};
  const ip=normalizeRequestAnswers({...base,models:['IP03','IP01'],hair:'look-2',outfit:'look-1'});
  assert.deepEqual(ip.models,['IP03','IP01']);assert.equal(ip.hair,'');assert.equal(ip.outfit,'');
  const mixed=normalizeRequestAnswers({...base,models:['F08','IP05'],hair:'look-2',outfit:'look-1'});
  assert.deepEqual(mixed.models,['F08','IP05']);assert.equal(mixed.hair,'look-2','첫 출연진이 사람이면 옷 · 머리는 그대로');
  assert.deepEqual(normalizeRequestAnswers({...base,models:['M03']}).models,['M03'],'예전 방 · 예전 초안(대표 기반 모델 M03)');
  for(const id of REMOVED_IDS)assert.throws(()=>normalizeRequestAnswers({...base,models:[id]}),id+' was deleted 12-09');
  assert.deepEqual(normalizeRequestAnswers({...base,models:['F09','M10']}).models,['F09','M10'],'12-09 퇴역한 사람을 고른 예전 초안도 그대로 받는다');
  assert.deepEqual(normalizeRequestAnswers({...base,models:['M08','IP04']}).models,['M08','IP04'],'전속 솔로 모델');
  assert.throws(()=>normalizeRequestAnswers({...base,models:['IP07']}));
});

// HTTP: 의뢰 접수 · 모델 제안 · 방향 제안이 IP01~IP06을 받고, 예전 ID 프로젝트도 그대로 돈다.
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=','base64');
const answers=(extra={})=>({name:'합성 캐릭터 음료',kind:'food',channels:['shorts'],package:'s15',audience:'퇴근길 20대',oneThing:'한 모금에 기분이 바뀐다',action:'buy',screenText:'톡.',avoid:[],win:'story',refs:[],models:[],modelChoice:'ask',date:'',dateFree:true,approver:'one',contactName:'김합성',company:'합성 음료',email:'buyer@pulse-synthetic.test',phone:'',consent:true,rights:true,slots:{},...extra});
const kstToday=()=>new Date(Date.now()+9*3600000).toISOString().slice(0,10);
const dayAfter=days=>{const at=new Date(kstToday()+'T00:00:00Z');at.setUTCDate(at.getUTCDate()+days);return at.toISOString().slice(0,10);};
async function fixture(t){
  const {createCompanyApp}=await import('./server.mjs');
  const directory=mkdtempSync(join(tmpdir(),'synk-pulse-roster3axis-'));
  const options={dataDir:join(directory,'server'),clientIntakeDir:join(directory,'inbox'),host:'127.0.0.1',port:0,origin:'http://127.0.0.1:0',allowTestHost:true,schedule:false,workNotificationsEnabled:false,webPushEnabled:false,synkIdentityConfig:null,synkCustomerIdentityConfig:null,pulseRequestFreeBytes:async()=>100*1024**3};
  const app=createCompanyApp(options),address=await app.start(),base='http://127.0.0.1:'+address.port;
  const owner=app.store.createUser({name:'담당자',email:'owner@pulse-synthetic.test',role:'admin'}),token=app.store.mint('session',owner.id,{csrfToken:'staff-csrf'},120);
  t.after(async()=>{await app.stop();assert.equal(dirname(resolve(directory)),resolve(tmpdir()));rmSync(directory,{recursive:true,force:true});});
  const jar=new Map();
  const remember=response=>{for(const line of response.headers.getSetCookie?.()||[]){const [pair,...rest]=line.split(';'),[name,value]=pair.split('=');if(value&&!/max-age=0/i.test(rest.join(';')))jar.set(name,value);else jar.delete(name);}};
  const parse=async response=>{const bytes=Buffer.from(await response.arrayBuffer());let data=null;try{data=JSON.parse(bytes.toString());}catch{}return {status:response.status,data,bytes,type:response.headers.get('content-type')};};
  const call=async(path,{body,csrf=''}={})=>{const response=await fetch(base+path,{method:body===undefined?'GET':'POST',headers:{...(jar.size?{Cookie:[...jar].map(([k,v])=>`${k}=${v}`).join('; ')}:{}),Origin:app.origin,...(csrf?{'X-Pulse-CSRF':csrf}:{}),...(body!==undefined?{'Content-Type':'application/json'}:{})},body:body===undefined?undefined:JSON.stringify(body)});remember(response);return parse(response);};
  const staff=async(path,{body,raw,headers={}}={})=>parse(await fetch(base+path,{method:body===undefined&&raw===undefined?'GET':'POST',headers:{Cookie:'synk_company_session='+token,'X-CSRF-Token':'staff-csrf',Origin:app.origin,...(body!==undefined?{'Content-Type':'application/json'}:{}),...headers},body:raw??(body===undefined?undefined:JSON.stringify(body))}));
  return {base,call,staff};
}
async function project(t,extra={}){
  const f=await fixture(t);
  const draft=(await f.call('/pulse/api/request/start',{body:{}})).data.draft;
  const sent=await f.call('/pulse/api/request/submit',{body:{answers:answers(extra)},csrf:draft.csrf});assert.equal(sent.status,201,JSON.stringify(sent.data));
  const id=sent.data.projectId;let row=(await f.staff('/api/client-projects/'+id+'/studio')).data.project;
  const act=async body=>{const result=await f.staff('/api/client-projects/'+id+'/studio',{body:{revision:row.revision,...body}});assert.equal(result.status,200,JSON.stringify(result.data));row=result.data.project;return row;};
  const upload=async name=>{const result=await f.staff(`/api/client-projects/${id}/studio/media`,{raw:png,headers:{'Content-Type':'image/png','X-File-Name':encodeURIComponent(name),'X-Project-Revision':String(row.revision)}});assert.equal(result.status,201,JSON.stringify(result.data));row=result.data.project;return result.data.asset.id;};
  let room=null;
  const cact=async body=>{room=(await f.call('/pulse/api/project')).data;const result=await f.call('/pulse/api/studio',{body:{revision:room.project.revision,...body},csrf:room.csrf});assert.equal(result.status,200,JSON.stringify(result.data));room=result.data;return room;};
  return {f,id,act,upload,cact,get row(){return row;},refresh:async()=>{row=(await f.staff('/api/client-projects/'+id+'/studio')).data.project;return row;}};
}

test('HTTP: 캐릭터로 의뢰를 넣고, 직원이 캐릭터를 제안하고, 고객이 받으면 제작 설계까지 간다',async t=>{
  const h=await project(t,{models:['IP03'],modelChoice:''});
  assert.deepEqual(h.row.studio.request.answers.models,['IP03']);
  await h.act({action:'request_confirm'});
  await h.act({action:'propose_model',modelId:'IP01',note:'포근한 무드가 잘 어울려요'});
  const room=await h.cact({action:'answer_model',accept:true});
  assert.deepEqual(room.project.studio.request.answers.models,['IP01']);
  assert.equal((await h.refresh()).studio.strategy.data.castingSelection.modelId,'IP01','캐릭터가 제작 설계(castingSelection)에 들어간다');
});

test('HTTP: 방향 제안이 캐릭터를 함께 보내고, 고객이 고르면 의뢰 기록과 제작 설계에 캐릭터가 선다',async t=>{
  const h=await project(t);
  await h.act({action:'request_confirm'});
  const a=await h.upload('a.png'),b=await h.upload('b.png');
  const option=(assetId,extra={})=>({name:'한 모금',sentence:'한 모금에 기분이 바뀌어요.',flow:[{at:'0:00',text:'퇴근길 지하철'},{at:'0:03',text:'캔을 따요'},{at:'0:08',text:'표정이 풀려요'}],why:'한 문장이 그림으로 풀려요.',assetId,recommended:true,...extra});
  await h.act({action:'propose_direction',lead:'두 방향으로 나눴어요.',options:[option(a),option(b,{name:'톡',recommended:false})],modelId:'IP02',price:390000,dueDate:dayAfter(10),revisions:2});
  const d=h.row.studio.request.directionProposal;assert.equal(d.modelId,'IP02');
  await h.cact({action:'answer_direction',optionId:d.options[0].id,note:''});
  const r=(await h.refresh()).studio.request;
  assert.deepEqual(r.answers.models,['IP02']);assert.equal(h.row.studio.strategy.data.castingSelection.modelId,'IP02');
});

test('HTTP: 활성 16종 밖의 예전 모델(M03 · 퇴역 F09)로 진행 중인 방도 계속 제안 · 수락되고, 지운 12명(F01 · M06)은 거절된다',async t=>{
  const h=await project(t,{models:['M03'],modelChoice:''});
  assert.deepEqual(h.row.studio.request.answers.models,['M03']);
  await h.act({action:'request_confirm'});
  const gone=await h.f.staff('/api/client-projects/'+h.id+'/studio',{body:{revision:h.row.revision,action:'propose_model',modelId:'M06',note:''}});
  assert.equal(gone.status,400,'12-09 지운 M06은 제안할 수 없다');
  await h.act({action:'propose_model',modelId:'F09',note:''});
  const room=await h.cact({action:'answer_model',accept:true});
  assert.deepEqual(room.project.studio.request.answers.models,['F09']);
  const draft=(await h.f.call('/pulse/api/request/start',{body:{}})).data.draft;
  const sent=await h.f.call('/pulse/api/request/submit',{body:{answers:answers({models:['F01'],modelChoice:''})},csrf:draft.csrf});
  assert.equal(sent.status,400,'12-09 지운 F01로는 의뢰서를 보낼 수 없다');
});

test('정적 파일: 캐릭터 그림 여섯 장이 디스크에 있고, 서버가 image/webp로 내주고, 셸 캐시에 들어 있다',async t=>{
  const server=readFileSync(new URL('./server.mjs',import.meta.url),'utf8'),sw=read('sw.js');
  assert.ok(server.includes("for(const name of ['mongle','solio','noya','yuzu','bito','moru'])files['/pulse-app/assets/casting/ip/'+name+'-studio-169.webp']=['public/pulse-app/assets/casting/ip/'+name+'-studio-169.webp','image/webp'];"));
  assert.ok(server.includes("for(const team of ['rivet','noctin'])files['/pulse-app/assets/casting/logo-'+team+'.svg']=['public/pulse-app/assets/casting/logo-'+team+'.svg','image/svg+xml'];"));
  assert.ok(sw.includes("for(const name of ['mongle','solio','noya','yuzu','bito','moru'])FILES.push(BASE+'assets/casting/ip/'+name+'-studio-169.webp');"));
  assert.ok(sw.includes("for(const team of ['rivet','noctin'])FILES.push(BASE+'assets/casting/logo-'+team+'.svg');"));
  assert.match(sw,/const CACHE = 'synk-pulse-shell-v110-photo-ready-20261223';/);
  for(const item of ORIGINAL_CHARACTERS)assert.ok(CHAR_FILES.some(file=>item.image.endsWith('/'+file)),item.id);
  const f=await fixture(t);
  for(const file of CHAR_FILES){
    const path=new URL(`assets/casting/ip/${file}`,appDir);assert.ok(existsSync(path),file);
    const disk=readFileSync(path);assert.equal(disk.toString('latin1',0,4),'RIFF');assert.equal(disk.toString('latin1',8,12),'WEBP');
    const response=await fetch(`${f.base}/pulse-app/assets/casting/ip/${file}`),bytes=Buffer.from(await response.arrayBuffer());
    assert.equal(response.status,200,file);assert.match(response.headers.get('content-type')||'',/^image\/webp/,file);assert.ok(bytes.equals(disk),`${file}: same bytes`);
  }
  for(const team of ['rivet','noctin']){
    const file=`logo-${team}.svg`,path=new URL(`assets/casting/${file}`,appDir);assert.ok(existsSync(path),file);
    const disk=readFileSync(path);assert.match(disk.toString('utf8'),/^<svg\b/,file);
    const response=await fetch(`${f.base}/pulse-app/assets/casting/${file}`),bytes=Buffer.from(await response.arrayBuffer());
    assert.equal(response.status,200,file);assert.match(response.headers.get('content-type')||'',/^image\/svg\+xml/,file);assert.ok(bytes.equals(disk),`${file}: same bytes`);
  }
  assert.equal((await fetch(`${f.base}/pulse-app/assets/casting/ip/other.webp`)).status,404,'목록 밖 파일은 내주지 않는다');
  assert.equal((await fetch(`${f.base}/pulse-app/assets/casting/logo-opalin.svg`)).status,404,'해체 팀 로고는 내주지 않는다');
});

test('현역 소개에 과거 외형을 남기지 않고 후속 편의 자막 규격도 번역한다',async()=>{
  const {default:en}=await import('./public/pulse-app/i18n/en.mjs');
  for(const [id,old] of [['M12',/애쉬 블론드|헤이즐|ash.blonde|hazel/i],['M13',/플래티넘|오프화이트|platinum|off.white/i]]){
    const {line}=MODEL_LINES[id];
    assert.ok(en[line],id);
    assert.doesNotMatch(line+' '+en[line],old,id);
  }
  // 12-16 출연자 소개 칸은 명단(전속 솔로 모델 2인 등)을 늘어놓지 않는다. 자막 규격을 이어 가는 약속은 다른 약속 줄이 말하고, 그 영어도 자막을 말한다.
  const keys=[...read('film-home.mjs').matchAll(/k\('([^']+)'\)/g)].map(m=>m[1]);
  assert.equal(keys.filter(ko=>ko.includes('전속 솔로 모델')&&ko.includes('자막 규격')).length,0);
  const caption=keys.filter(ko=>ko.includes('자막 규격'));
  assert.ok(caption.length>=1,'자막 규격을 이어 가는 약속');
  for(const ko of caption){assert.ok(en[ko],ko);assert.match(en[ko],/subtitle|caption/i,ko);}
});
