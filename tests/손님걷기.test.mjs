// 손님걷기(tools/손님걷기.mjs, tools/lib/손님눈.mjs): 12월에 새어 나간 흠의 꼴을 흉내 낸 작은 화면을 실제 브라우저로 걸어, 잡을 것을 잡고
// 멀쩡한 것을 흠이라 하지 않는지 본다. 서버는 127.0.0.1에만 띄운다. 브라우저를 못 띄우는 곳에서는 브라우저 시험만 건너뛴다.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test, { after, before } from 'node:test';
import { 달라진점수, 대비재기, 심기 } from '../tools/lib/손님눈.mjs';
import { main, 걷는회차, 견주기, 기록폴더, 다시본뒤, 링크보기, 바뀐길들, 바뀐쪽시간, 살아있나, 새벽칸들, 영수증, 인자읽기, 지도읽기, 차례, 칸들, 칸몫초, 흠줄 } from '../tools/손님걷기.mjs';
import { 브라우저열기 } from '../tools/체험스모크.mjs';

const 글 = '손님이 읽는 안내 글입니다. 이 화면에서는 무엇을 얻는지 한눈에 보입니다. ';
// 글자 폭이 기계마다 다르면(GitHub 기계에는 한글 글꼴이 없다) 넘치고 끊기는 자리가 달라진다. 그래서 시험 화면이 저장소의 글꼴을 직접 싣는다
const 글꼴 = [new URL('../desktop/installer/fonts/SUIT-Regular.otf', import.meta.url)].filter((u) => fs.existsSync(u)).map((u) => fs.readFileSync(u))[0];
const 글꼴칸 = 글꼴 ? '@font-face{font-family:시험글꼴;src:url(/시험글꼴)}' : '';
const 없어야 = (것들, 말 = '') => assert.ok(!것들.length, `${말}${것들.join(' | ')}`); // 무엇이 남았는지가 첫 줄에 보이게 한다
const 틀 = (몸, 머리 = '') => `<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>시험</title><style>${글꼴칸}*{box-sizing:border-box}body{margin:0;padding:20px;font:16px/1.6 시험글꼴,sans-serif;word-break:keep-all}button{padding:10px 16px}</style>${머리}<body><h1>시험 화면</h1><p>${글}</p>${몸}</body></html>`;
const 단추 = (글, 할일) => `<button type="button" onclick="${할일}">${글}</button>`;
const 바꾸는단추 = 단추('열기', "document.getElementById('나옴').textContent='열렸습니다 '+(window.n=(window.n||0)+1)") + '<p id="나옴">아직</p>';

/** 12월에 새어 나간 흠의 꼴. [조사 번호, 폭, 잡혀야 할 종류, 화면, 덧] */
const 새어나간것 = {
  '순간 맞춤 실험실의 단추가 안 들음': [1, 390, ['못 받은 것', '눌러도 그대로'], 틀('<button type="button" id="b">음 고르기</button><script type="module">import "/없는것/josa.mjs";document.getElementById("b").onclick=()=>{document.title="x";document.body.append("소리")}</script>')],
  '움직임을 켜면 판이 높이 0으로 접힘': [2, 390, ['접힌 칸'], 틀(`${바꾸는단추}<main style="position:relative;height:500px"><section class="g" style="width:100%"><div style="position:absolute;inset:0;overflow:hidden"><p>${글}${글}${글}</p></div></section></main>`, '<style>.g{animation:a .3s both}@keyframes a{from{translate:0 10px;scale:.98}to{translate:0 0;scale:1}}</style>')],
  '두 번 누르면 다가갔다 물러남': [3, 390, ['두 번 누르면 되돌아감'], 틀(`<div id="마당" style="height:300px;background:#eee"><button type="button" id="친구">몽글 만나기</button></div><p id="방">멀리서 봅니다</p><p id="때"></p><script>let 번=0;setInterval(()=>{document.getElementById('때').textContent=++번+'번째 장면이 저절로 지나갑니다'},300);const f=document.getElementById('친구'),y=document.getElementById('마당'),r=document.getElementById('방');f.onclick=e=>{e.stopPropagation();f.hidden=true;r.textContent='가까이 왔습니다'};y.onclick=()=>{f.hidden=false;r.textContent='멀리서 봅니다'}</script>`)],
  '태블릿 세로에서 친구가 반쪽으로 잘림': [4, 820, ['단추가 잘림'], 틀(`<div style="position:relative;height:300px;overflow:hidden;margin:0 -20px"><button type="button" style="position:absolute;left:720px;width:220px;height:200px" onclick="this.textContent='안녕'">몽글</button></div>`)],
  '보이지 않는 층이 휴대폰 화면을 막음': [8, 390, ['화면이 막힘'], 틀(`${바꾸는단추}<div style="position:fixed;inset:0;z-index:9"></div>`)],
  '세로 태블릿에서 글이 한 글자씩 섬': [9, 820, ['한 글자씩 섬'], 틀(`${바꾸는단추}<div style="display:flex"><div style="flex:none;width:740px;height:80px;background:#ccc"></div><p style="word-break:break-all;min-width:0;width:20px">보낸 뒤에 보이는 안내 글</p></div>`)],
  '목차를 누를 때마다 맨 위로 튐': [10, 1366, ['목록이 튐'], 틀(`<div id="목차" style="height:300px;overflow:auto;width:260px"></div><p id="값">고른 것 없음</p><script>const t=document.getElementById('목차');const 그리기=()=>{t.innerHTML=Array.from({length:30},(_,i)=>'<div><button type="button" class="r'+(i>27?' 끝':'')+'" onclick="고르기('+i+')">'+(i+1)+'번째 물음</button></div>').join('')};window.고르기=i=>{const s=t;s.scrollTop=0;그리기();document.getElementById('값').textContent=i+1+'번째를 골랐습니다'};그리기()</script>`)],
  '안내 글이 흰 구름에 묻힘': [11, 390, ['글이 묻힘'], 틀(`${바꾸는단추}<div style="padding:40px;background:linear-gradient(#6aa6e0,#fdfdfd 30%,#fff)"><br><br><p style="color:#fff">곧 연락을 드릴게요. 조금만 기다려 주세요.</p></div>`)],
  '단추 둘이 예시 막대 뒤에 숨음': [12, 390, ['단추가 가림'], 틀(`<div style="position:fixed;top:0;left:0;right:0;height:56px;background:#111;color:#fff;z-index:9">예시 화면입니다</div><div style="position:fixed;top:8px;right:8px;z-index:1">${단추('적은 내용', "this.textContent='봄'")}</div><div style="height:60px"></div>${바꾸는단추}`)],
  '마우스를 올리면 흰 바탕에 흰 글자': [13, 1440, ['올리면 글이 묻힘'], 틀(`<div id="방"><button type="button" onclick="document.getElementById('방').innerHTML='<h2>납품 화면</h2><p>완성본이 도착했습니다. 내려받아 확인해 주세요.</p><button type=button class=s>보기 링크 만들기</button>'">납품 보기</button></div>`, '<style>.s{background:#fff!important;color:#111;border:1px solid #111}button:hover{background:#111;color:#fff}</style>'), { 걸음들: [{ 이름: '납품 보기', 누름: 'button', 나와: '.s' }] }],
  '앱 안쪽에서 뒤로 가면 떠남': [18, 390, ['뒤로 가면 떠남'], 틀(`<div id="앱">${단추('방으로', "document.getElementById('앱').innerHTML='<h2 id=방>손님 방</h2><p>안쪽 화면입니다. 여기에서 이야기를 나눕니다.</p>'")}</div>`), { 앱: true, 걸음들: [{ 이름: '방으로 들어가기', 누름: 'button', 나와: '#방' }] }],
  '접기가 안 열림': [21, 390, ['눌러도 그대로'], 틀(`<button type="button" aria-expanded="false">더 알려 주실 것</button><div hidden>${글}</div>${바꾸는단추}`)],
  '좁은 화면에서 직무 이름이 한 글자씩 끊김': [22, 320, ['한 글자씩 섬'], 틀(`${바꾸는단추}<table style="width:100%;table-layout:fixed"><tr><td style="width:262px">2026년 상반기 공고</td><td style="word-break:break-all">기계설계 담당자</td></tr></table>`)],
  '좁은 화면에서 영어 낱말이 가운데서 끊김': [23, 320, ['낱말이 갈림'], 틀(`${바꾸는단추}<div style="width:70px;word-break:break-all">Undergraduate program</div>`)],
  '누름 칸이 서로 겹침': [27, 390, ['단추가 가림'], 틀(`<p class="줄"><a href="#가">인스타그램에서 최근 작업 보기</a><a href="#나">유튜브에서 지난 강의 보기</a></p><p id="가">가</p><p id="나">나</p>`, '<style>.줄{display:flex;flex-wrap:wrap;gap:4px 22px}.줄 a{padding:10px 0;margin:-10px 0}</style>')],
  '첫 로딩 카드의 글이 넘쳐 깨짐': [35, 390, ['글자 잘림'], 틀(`${바꾸는단추}<div style="width:220px;overflow:hidden;border:1px solid #000"><p style="white-space:nowrap">워크스페이스를 준비하고 있으니 조금만 기다려 주세요</p></div>`)],
  '지운 구역을 가리키는 링크': [21, 390, ['눌러도 그대로'], 틀(`<a href="#지운자리">더 알려 주실 것</a>${바꾸는단추}`)],
  '여는 중에서 멈춤': [36, 390, ['여는 중에 멈춤'], 틀(`${바꾸는단추}<p>앱을 여는 중</p>`)],
  '글이 쪼개지고 단추가 잘림': [37, 1366, ['한 글자씩 섬', '단추가 잘림'], 틀(`<div style="position:relative;overflow-x:clip;height:120px;margin-right:-20px"><p style="width:18px;word-break:break-all">계정 관리 안내 글</p><button type="button" style="position:absolute;left:1290px;top:0;width:160px" onclick="this.textContent='끝'">계정 바꾸기</button></div>`)],
  '바닥의 로고 글자가 반쯤 잘림': [44, 1440, ['글자 잘림'], 틀(`${바꾸는단추}<footer style="height:20px;overflow:hidden"><b style="display:block;font-size:40px;line-height:44px">SYNK SHIFT</b></footer>`)],
  '글과 글이 겹침': [45, 390, ['글이 겹침'], 틀(`${바꾸는단추}<div style="position:relative"><p style="margin:0">오늘 할 일 세 가지를 적었습니다</p><p style="position:absolute;top:4px;left:10px;margin:0">확인하지 않은 알림이 있습니다</p></div>`)],
  '건넨 화면이 열리지 않음': [47, 390, ['안 열림'], null],
  '글 위에 다른 칸이 올라탐': [45, 390, ['글이 가림'], 틀(`${바꾸는단추}<div style="position:relative;width:200px"><p style="margin:0">남은 자리는 128명</p><div style="position:absolute;top:0;left:80px;width:90px;height:26px;background:#222"></div></div>`)],
  '연결하라는데 누를 단추가 없음': [43, 390, ['누를 것이 없음'], 틀('<p>아래에서 계정을 연결해 주세요.</p>')],
  '작업실 자료가 409로 막힘': [77, 390, ['못 받은 것'], 틀(`${바꾸는단추}<script>fetch('/막힘409').then(r=>r.ok||document.body.append('자료를 받지 못했습니다'))</script>`)],
};

/** 멀쩡한데 흠처럼 보이기 쉬운 것을 한데 모은 화면. 어느 폭에서도 아무것도 나오지 않아야 한다. */
const 멀쩡한화면 = 틀(`
<header style="position:sticky;top:0;background:#fff;z-index:5"><a href="#둘째">둘째 자리</a> <button type="button" aria-pressed="true">한국어</button> <button type="button" disabled>준비 전</button></header>
<div id="고르기"></div>
<div style="overflow:hidden"><div style="display:flex;width:max-content;animation:m 8s linear infinite">${'<span style="padding:0 30px">흐르는 소식 한 줄</span>'.repeat(12)}</div></div>
<div style="display:flex;overflow-x:auto;gap:12px">${Array.from({ length: 12 }, (_, i) => `<a href="#둘째" style="flex:none;width:160px;height:90px;border:1px solid #999">카드 ${i + 1} 이야기</a>`).join('')}</div>
<details><summary>자주 묻는 것</summary><p>한국 유학을 준비하는 중이신가요? 가게를 여는 중요한 이유 세 가지부터 보세요</p></details><p>창업을 준비하는 중이라면 이 순서로 보세요</p>
<button type="button" aria-expanded="false" onclick="const p=this.nextElementSibling;const o=p.style.height==='0px';p.style.height=o?'auto':'0px';this.setAttribute('aria-expanded',o)">펼쳐 보기</button><div style="height:0px;overflow:hidden"><p>${글}${글}</p></div>
<div style="width:200px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">아주 긴 제목이라 끝을 점으로 줄여 보여 주는 카드입니다</div>
<div style="position:absolute;opacity:0;pointer-events:none"><p>숨겨 둔 차림표의 긴 안내 글입니다</p></div>
<div style="background:#111;color:#fff;padding:20px"><p>어두운 바탕 위의 흰 글입니다</p><button type="button" class="h" onclick="this.textContent='골랐습니다'">올리면 뒤집힘</button></div>
<label><input type="checkbox"> 동의합니다</label>
<div id="고름" role="radiogroup"><button type="button" role="radio" aria-checked="false" onclick="this.setAttribute('aria-checked','true');this.style.background='#111';this.style.color='#fff'">제품 광고</button></div>
<button type="button" onclick="document.getElementById('창').showModal()">창 열기</button><dialog id="창"><p>안내 창입니다</p><form method="dialog"><button>닫기</button></form></dialog>
<div class="넘김"><button type="button" onclick="장(-1)">앞 장</button> <span id="장">1</span> <button type="button" onclick="장(1)">뒤 장</button></div>
<a href="#방/하나">방 하나 보기</a><p id="방글">고른 방이 없습니다</p>
<div style="position:relative;height:190px"><p style="margin:0;position:absolute;top:0">점수를 넣으면 바로 보입니다</p><b style="position:absolute;top:0;left:0;font:100 150px/1.2 sans-serif">150</b></div>
<div style="position:relative;width:220px;height:160px"><a href="#둘째" style="display:block;height:160px;background:#eee">상품 이야기</a><button type="button" onclick="this.textContent='담았습니다'" style="position:absolute;left:0;bottom:0;width:220px;height:70px">담기</button></div>
<div style="position:relative;height:44px"><button type="button" onclick="this.textContent='견줍니다'" style="width:200px;background:#ddd">담은 것 견주기</button><p style="position:absolute;top:0;left:60px;margin:0;background:#111;color:#fff;pointer-events:none">하나를 담았습니다. 언제든 다시 뺄 수 있습니다</p></div>
<div id="단계" style="height:180px;overflow:auto"><p>${글.repeat(6)}</p><button type="button" onclick="const p=this.parentElement;p.innerHTML='<h2>둘째 단계</h2><p>'+'여기부터는 다른 것을 여쭙니다. '.repeat(40)+'</p>';p.scrollTop=0">다음 단계</button></div>
<p style="width:44px">맞춤 학습 입구</p>
<div><p role="status" hidden>${글}${글}</p></div>
<div style="position:relative"><button type="button" onclick="const p=document.getElementById('판');p.hidden=!p.hidden">찾기</button><div id="판" hidden style="position:absolute;z-index:3;left:60px;top:46px;width:220px;background:#fff;border:1px solid #999;padding:12px"><a href="#둘째">찾은 글 하나를 보여 드립니다</a></div></div><p>많이 찾는 것을 모아 두었으니 여기에서 골라 보셔도 됩니다</p>
<form id="양식"><input name="email" type="email" placeholder="이메일" required><button>보내기</button></form><p id="보냄"></p>
<a href="mailto:walk@example.com">메일 쓰기</a> <a href="/다음">다음 쪽</a> <button type="button" onclick="window.open('/다음','_blank','noopener')">새 창으로 보기</button>
<section class="늦게"><p>굴려서 닿으면 천천히 나타나는 글입니다</p></section>
<a href="#둘째" class="밀림"><span>지난 작업 보기</span><span>지난 작업 보기</span></a>
<div style="height:700px"></div><section id="둘째"><h2>둘째 자리</h2><p>${글}</p></section><div style="height:500px"></div>
<script>
document.getElementById('양식').onsubmit=e=>{e.preventDefault();fetch('/api/apply',{method:'POST',body:'x'}).then(r=>r.json()).then(j=>{document.getElementById('보냄').textContent=j.ok?'받았습니다':'실패'})};
new IntersectionObserver(l=>l.forEach(e=>e.isIntersecting&&e.target.classList.add('보임'))).observe(document.querySelector('.늦게'));
const 고른=new Set();window.고르기=(x)=>{고른.has(x)?고른.delete(x):고른.add(x);그리기()};const 그리기=()=>{document.getElementById('고르기').innerHTML=['글쓰기','영상'].map(x=>'<button type="button" onclick="고르기(\\''+x+'\\')">'+x+(고른.has(x)?' 고름':'')+'</button>').join('')};그리기();
let 쪽=1;window.장=(n)=>{쪽=Math.max(1,Math.min(3,쪽+n));document.getElementById('장').textContent=쪽};
addEventListener('hashchange',()=>{if(location.hash.includes('%2F')||location.hash.includes('/'))document.getElementById('방글').textContent='하나 방입니다'});
setInterval(()=>{document.title=document.getElementById('고름').dataset.t=Date.now()},300);
</script>`, '<style>@keyframes m{to{transform:translateX(-50%)}}.h{background:#fff;color:#111;transition:.2s}.h:hover{background:#111;color:#fff;outline:1px solid #fff}.늦게{opacity:0;transition:opacity .5s}.늦게.보임{opacity:1}.밀림{display:block;width:max-content;height:26px;line-height:26px;overflow:hidden}.밀림 span{display:block;transition:translate .7s}.밀림:hover span{translate:0 -100%}html{scroll-behavior:smooth}</style>');

/** 연 때에는 창 끝에 2px만 걸쳐 바닥 띠 밑에 있는 단추. 조금 굴려서 눌러야 한다. */
const 걸친단추 = 틀('<button type="button" style="position:absolute;top:calc(100vh - 2px)" onclick="this.textContent=\'봤습니다\'">더 보기</button><div style="height:200vh"></div><div style="position:fixed;bottom:0;left:0;right:0;height:60px;background:#111;color:#fff">바닥 띠</div>');

/** 눌러서 길어진 뒤 다른 쪽에 다녀오면 처음 길이로 돌아온다. 빈 것이 아니다. */
const 길어지는화면 = 틀(`${단추('펼치기', `this.nextElementSibling.textContent='${글.repeat(8)}'`)}<p></p><a href="/다음">다음 쪽</a>`);
/** 짧은 안쪽 화면(#안)으로 들어가 있다가 다른 쪽에 다녀오면 그 안쪽 화면으로 돌아온다. */
const 짧아지는화면 = 틀(`<main><p>${글.repeat(8)}</p></main><button type="button" onclick="location.hash='안'">한 사람 보기</button> <a href="/다음">다음 쪽</a><script>(window.onhashchange=()=>{if(location.hash)document.querySelector('main').innerHTML='<h2>한 사람</h2>'})()</script>`);
/** 마우스를 올린 칸이 넓어지고 옆 칸이 좁아지는 네 칸. 굴리는 동안 왼쪽 위 모서리를 지나간다. */
const 넓어지는칸 = 틀(`<div style="height:70vh"></div><div class="칸들">${['한국살이', '한국어', '대학 입학', '한국에서 일하기'].map((x) => `<a href="#끝"><b>${x}</b></a>`).join('')}</div><div id="끝" style="height:150vh">${글}</div>`,
  '<style>.칸들{display:flex;height:400px;margin:0 -20px}.칸들 a{position:relative;flex:1 1 0;min-width:0;overflow:hidden;color:#111;transition:flex-grow .3s}.칸들 a:hover{flex-grow:4}.칸들 b{position:absolute;left:20px;bottom:20px;font-size:36px;white-space:nowrap}</style>');
/** 색도 움직임도 없이 곧바로 넓어지는 같은 꼴의 두 단추. 둘째에 올려야 첫째의 긴 글이 잘리고, 첫째에 올리면 뒤의 두 안내가 함께 잘린다. */
const 곧바로넓어지는줄 = 틀(`<nav>${['신청 결과 확인하기', '접수'].map((x) => `<button type="button" onclick="this.parentElement.style.display='none'">${x}</button>`).join('')}<span>운영 시간 안내</span><span>상담 신청하는 곳</span></nav>`,
  '<style>nav{display:flex;width:1100px}nav>*{flex:1 1 0;min-width:0;overflow:hidden;white-space:nowrap;text-align:left;padding:8px;font:28px sans-serif;border:0;color:#111;background:#eee}button:hover{flex-grow:5}</style>');
/** 올린 단추가 넓어지며 옆 안내를 크기는 그대로 둔 채 줄 밖으로 밀어낸다. */
const 밀어내는줄 = 틀('<nav><button type="button" onclick="this.parentElement.remove()">접수</button><span>방문 상담 시간표</span></nav><script>{const n=document.querySelector("nav");n.style.width=n.offsetWidth+20+"px"}</script>',
  '<style>nav{display:flex;width:max-content;overflow:hidden}nav>*{flex:none;white-space:nowrap;font:28px sans-serif;border:0;padding:8px;color:#111;background:#eee}button:hover{padding-right:108px}</style>');
/** 0.8초에 걸쳐 넓어진다. 옆 안내는 반쯤 지날 때까지 다 보이다가 끝에 가서 잘린 채 남는다. */
const 느리게넓어지는줄 = 틀('<nav><button type="button" onclick="this.parentElement.remove()">접수</button><span>방문 상담 시간표</span></nav>',
  '<style>nav{display:flex;width:620px}nav>*{white-space:nowrap;overflow:hidden;font:28px sans-serif;text-align:left;border:0;color:#111;background:#eee}button{width:200px;transition:width .8s linear}button:hover{width:540px}span{flex:1;min-width:0}</style>');
/** 같은 안내가 두 번 나오고, 저마다 창 바닥에서 떨어져 올라오면 검어진다. 첫째가 가운데에 올 때 둘째는 아직 바닥에 걸려 희다. */
const 거듭나오는안내 = 틀(`${바꾸는단추}<p class="안내" style="top:800px">자세한 내용 확인하기</p><p class="안내" style="top:1170px">자세한 내용 확인하기</p><div style="height:2600px"></div><script>const o=new IntersectionObserver(l=>l.forEach(e=>{if(e.isIntersecting)e.target.style.color='black'}),{rootMargin:'0px 0px -300px 0px'});document.querySelectorAll('.안내').forEach(p=>o.observe(p))</script>`,
  '<style>.안내{position:absolute;margin:0;left:50px;font-size:32px;color:#fff}</style>');
const 번호만다른그림 = 틀(`${바꾸는단추}${['/cover/1.webp', '/cover/2.webp'].map((x) => `<img width="60" height="60" src="${x}">`).join('')}`);
/** 창 가운데로 오면 class가 붙고 조금 올라오는데, 그래도 흰 바탕에 흰 글이라 끝내 안 읽힌다. */
const 와도안보이는글 = 틀(`${바꾸는단추}<p id="마감">오늘 오후 여섯 시에 신청이 마감됩니다</p><div style="height:200vh"></div><script>new IntersectionObserver(l=>l[0].isIntersecting&&l[0].target.classList.add('보임'),{rootMargin:'0px 0px -45% 0px'}).observe(document.getElementById('마감'))</script>`,
  '<style>#마감{position:absolute;top:calc(100vh - 90px);margin:0;font-size:32px;color:#fff;transition:translate .3s}#마감.보임{translate:0 -5px}</style>');
/** 창의 아래쪽 셋째 토막을 지나야 흰 막대가 올라오고, 그 위의 검은 숫자가 보인다. 연 때에는 창 바닥의 검은 칸만 보인다. 붙박이 글은 흰 자리에 오면 정말로 안 읽힌다. */
const 올라오는막대 = (붙박이글) => 틀(`${바꾸는단추}<div class="칸"><i></i><b>4.19배</b></div><div style="height:160vh;padding-top:40vh">${글}</div>${붙박이글 ? '<p class="붙박이">문의는 언제든 받습니다</p>' : ''}<script>new IntersectionObserver(l=>l.forEach(e=>e.isIntersecting&&e.target.classList.add('보임')),{rootMargin:'0px 0px -33% 0px'}).observe(document.querySelector('.칸'))</script>`,
  '<style>.칸{position:absolute;top:calc(100vh - 150px);left:0;right:0;height:110px;background:#0a0a0a;overflow:hidden}.칸 i{position:absolute;inset:0;background:#fff;translate:0 100%;transition:translate .9s}.칸.보임 i{translate:0 0}.칸 b{position:absolute;left:20px;top:20px;font-size:40px;color:#0a0a0a}.붙박이{position:fixed;left:20px;bottom:60px;margin:0;color:#fff}</style>');
/** 화면을 다 덮은 시작 화면 뒤에 깔린 글은 손님 눈에 안 보인다. */
const 시작화면 = '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>x</title><h1>우리 동네</h1><p>Loading…</p><dialog id="d" style="position:fixed;inset:0;width:100%;height:100%;max-width:none;max-height:none;border:0;background:#0b0b0b;color:#fff"><h2>Speak Korean in every scene</h2><button type="button" onclick="this.textContent=\'Welcome\'">Start</button></dialog><script>d.showModal()</script>';

/** 누르면 두 글이 같은 자리에서 0.5초에 걸쳐 바뀐다. 움직임이 어디에 걸렸느냐에 따라 둘이 겹쳐 비치거나, 앞 글이 먼저 비켜선다. */
const 장면바뀜 = (어디) => 틀(`${단추('다음 장면', "document.querySelectorAll('.장').forEach(x=>x.classList.toggle('켬'))")}<div style="position:relative;height:60px"><p class="장 켬">첫 장면에서 읽는 안내 글입니다</p><p class="장">둘째 장면에서 읽는 다른 글입니다</p></div>`, `<style>.장{position:absolute;margin:0;opacity:0}.장.켬{opacity:1}${어디}{transition:opacity .5s}</style>`);
/** 먼 자리로 미끄러져 내려가는 링크. 0.2초 뒤의 두 번째 누름은 그 순간 지나가던 링크에 닿아 맨 위에 멈춘다. */
const 내려가는링크 = 틀(`<p id="위">맨 위입니다</p><a href="#체험" style="display:block;padding:20px 0">무료 체험</a>${'<a href="#위" class="지나감">지나가는 링크</a>'.repeat(20)}<section id="체험" style="height:100vh"></section><script>onscroll=()=>{const 내림=scrollY>innerHeight;document.getElementById('위').textContent=내림?'내려왔습니다':'맨 위입니다';document.getElementById('체험').innerHTML=내림?'<p>케이크를 고릅니다</p><p>문구를 적습니다</p><p>값을 봅니다</p><p>답장을 보냅니다</p>':''}</script>`,
  '<style>html{scroll-behavior:smooth}.지나감{display:block;height:400px;margin:0 -20px}</style>');
/** 화면째로 바깥 접수 쪽에 보내는 양식. 기계가 바쁘면 보낸 뒤 길어진 화면을 훑는 사이에 넘어간다. */
const 늦은접수 = '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>x</title><h1>Join the first class</h1><form id="f" method="post" action="https://walk.example/apply"><button>Apply now</button></form><p id="done"></p><script>f.onsubmit=e=>{e.preventDefault();f.querySelector("button").disabled=true;fetch("/api/apply",{method:"POST",body:"x"}).then(()=>{done.innerHTML="We are sending your answers.<br>Please keep this page open.<br>It takes a moment.<div style=height:3000px></div>Thank you for waiting.";setTimeout(()=>f.submit(),900)})}</script>';
/** 질의가 붙었을 뿐인 링크와, 주소에 담아 보내는 양식 넷(그대로, 새 창으로, 끼운 틀로, POST 양식 안의 GET 단추). 쪽을 떠날 때도 저장을 보낸다. */
const 주소양식 = 틀('<a href="/다음?쪽=2">다음 쪽</a><form action="/접수"><input name="email" value="walk@example.com"><button>신청 보내기</button></form><form action="/접수" target="_blank"><button>새 창으로 보내기</button></form><form method="post" action="/접수"><button formmethod="get">주소로 보내기</button></form><form action="/접수" target="틀"><input type="hidden" name="자리" value="틀"><button class="틀로">틀로 보내기</button></form><iframe name="틀" title="접수 결과"></iframe><script>addEventListener("pagehide",()=>{navigator.sendBeacon("/떠날때","x");fetch("/떠날때",{method:"POST",keepalive:true,body:"x"})})</script>');
/** 보낸다는 사건을 쪽이 삼키는 양식, 갈 틀을 base가 정하는 양식, 대본이 만든 안쪽 틀에서 보내는 양식. 쪽 안의 사건으로는 보내는 줄 알 수 없다. */
const 숨은양식 = 틀(`<form action="/접수" onsubmit="event.stopPropagation()"><input name="email" value="walk@example.com"><button>신청 보내기</button></form><button type="button" onclick="const i=document.createElement('iframe');document.body.append(i);const d=i.contentDocument,g=d.createElement('form');g.action='/접수';g.innerHTML='<input name=email value=walk@example.com>';d.body.append(g);g.submit()">안쪽 틀에서 보내기</button><iframe name="틀" title="접수 결과"></iframe>`, '<base target="틀">');

/** 검은 방 위에 흰 방이 미닫이처럼 반쯤 덮인 화면. 손님이 옆으로 굴릴 수 없는 판이라 도구가 굴려 놓으면 글과 단추가 잘려 보인다. */
const 미닫이 = 틀(`<main id="판" class="방"><section class="방 검은"><canvas role="button" tabindex="-1" aria-label="꾹 눌러 채우기" class="방"></canvas><p>채울수록 잔이 맞춰져요</p><a href="#잔" onclick="판.dataset.곳='잔';this.previousElementSibling.textContent='꾹 누르면 차고 떼면 멈춰요'">한 잔 채우기</a></section>
<section class="방 흰"><div role="button" tabindex="-1" aria-label="사진 찍기" class="방 사진" onclick="this.nextElementSibling.textContent='한 장 찍었어요'"></div><p>찍을수록 또렷해져요</p><a href="#컷" onclick="판.dataset.곳='컷';this.previousElementSibling.textContent='눈을 크게 떠 보세요'">한 컷 찍기</a></section></main>`,
'<style>html,body{height:100%;overflow:hidden}.방{position:absolute;inset:0;width:100%;height:100%;overflow:hidden}.방>p,.방>a{position:absolute;left:20px;bottom:90px;margin:0;width:max-content}.방>a{bottom:40px}.검은{background:#0a0a0a;color:#fff}.검은 a{color:#fff}.흰{background:#fff;transform:translate(50vw,0)}.사진{width:50vw}[data-곳=잔] .흰{transform:translate(100vw,0)}[data-곳=컷] .흰{transform:none}</style>');

const 쪽들 = new Map([['/멀쩡', 멀쩡한화면], ['/내려감', 내려가는링크], ['/미닫이', 미닫이], ['/주소양식', 주소양식], ['/숨은양식', 숨은양식], ['/늦은접수', 늦은접수], ['/덜된글', 틀(`${바꾸는단추}<p>TODO 소개 글 넣기</p>`)], ['/넓어짐', 넓어지는칸], ['/곧바로', 곧바로넓어지는줄], ['/느리게', 느리게넓어지는줄], ['/밀어냄', 밀어내는줄], ['/거듭', 거듭나오는안내], ['/번호만다름', 번호만다른그림], ['/와도안보임', 와도안보이는글], ['/올라옴', 올라오는막대(false)], ['/붙박이글', 올라오는막대(true)], ['/스침', 장면바뀜('.장')], ['/비켜섬', 장면바뀜('.장.켬')], ['/꺼진그림', 틀(`${바꾸는단추}<img src="/꺼짐1"><img src="/꺼짐2"><img src="/꺼짐3">`)], ['/걸친단추', 걸친단추], ['/길어짐', 길어지는화면], ['/짧아짐', 짧아지는화면], ['/시작화면', 시작화면], ['/다음', 틀('<a href="/멀쩡">돌아가기</a>')],
  ['/영어', `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>x</title><h1>We make short films</h1><p id="a">지금 바로 문의하세요</p><button type="button" lang="ko" onclick="document.getElementById('b').textContent='짧은 영상을 만듭니다'">한국어</button><p id="b">We also teach.</p><p>Loading dock workers learn Korean here</p><button type="button" onclick="this.nextSibling.textContent='Thank you '+(window.n=(window.n||0)+1)">Say hello</button><p></p>`],
  ['/두번양식', 틀('<form id="f"><button>신청하기</button></form><p id="끝"></p><script>f.onsubmit=e=>{e.preventDefault();fetch("/api/apply",{method:"POST",body:"x"}).then(()=>{document.getElementById("끝").innerHTML="<b id=됨>신청을 받았습니다</b>"})}</script>')],
  // 스크립트로 그리는 앱. 열리고 몇 초는 빈 틀이 화면을 덮는다
  ['/늦게뜨는앱', 틀(`<div id="덮개" style="position:fixed;inset:0;background:#fff;z-index:9"><h1>SYNK</h1></div>${바꾸는단추}<script>setTimeout(()=>document.getElementById("덮개").remove(),3500)</script>`)],
  ['/틀속이야기', 틀('<iframe src="/늦게뜨는앱" title="이야기" style="width:100%;height:600px;border:0"></iframe>')],
  ['/바로접수', 틀('<form id="f" method="post" action="https://walk.example/apply"><button>신청하기</button></form><p id="끝"></p><script>f.onsubmit=()=>{f.querySelector("button").disabled=true;document.getElementById("끝").textContent="접수 화면으로 가는 중입니다"}</script>')],
  ['/틀양식', 틀('<iframe name="h" hidden></iframe><form id="f" method="post" action="/접수" target="h"><button>신청하기</button></form><p id="끝"></p><script>let 보냄=false;f.onsubmit=()=>보냄?false:(보냄=true);document.querySelector("iframe").onload=()=>{if(보냄)document.getElementById("끝").innerHTML="<b id=됨>신청을 받았습니다</b>"}</script>')],
  ['/양식', 틀('<form id="f"><input name="email" type="email"><button>신청하기</button></form><p id="끝" hidden>신청을 받았습니다</p><script>f.onsubmit=e=>{e.preventDefault();f.querySelector("button").disabled=true;fetch("/api/apply",{method:"POST",body:"x"}).then(r=>r.json()).then(j=>{if(j.번호===7){f.hidden=true;document.getElementById("끝").hidden=false}})}</script>')]]);
for (const [이름, [, , , 화면]] of Object.entries(새어나간것)) if (화면) 쪽들.set(`/${이름}`, 화면);

let 서버, 바탕, 브라우저없음 = false;
const 닿은것 = [];
before(async () => {
  서버 = http.createServer((q, r) => {
    const 길 = decodeURIComponent(new URL(q.url, 'http://x').pathname);
    if (!['GET', 'HEAD'].includes(q.method) || 길 === '/접수') 닿은것.push(`${q.method} ${길}`);
    if (길 === '/잠깐503' && (서버.셈 = (서버.셈 || 0) + 1) < 3) { r.writeHead(503).end(); return; }
    if (길.startsWith('/꺼짐')) { r.writeHead(503).end(); return; }
    if (길 === '/막힘409') { r.writeHead(409).end(); return; }
    if (길 === '/자주' && Date.now() < 서버.풀릴때) { r.writeHead(429).end(); return; }
    if (길 === '/늘막힘') { r.writeHead(429).end(); return; }
    if (길 === '/시험글꼴') { r.writeHead(200, { 'content-type': 'font/otf' }).end(글꼴); return; }
    if (길 === '/느린모양') { setTimeout(() => r.writeHead(200, { 'content-type': 'text/css', 'cache-control': 'no-store' }).end(), Number(new URL(q.url, 'http://x').searchParams.get('ms'))).unref(); return; }
    const 몸 = 서버.한번?.[길] || 쪽들.get(길 === '/잠깐503' ? '/다음' : 길);
    delete 서버.한번?.[길];
    r.writeHead(몸 ? 200 : 404, { 'content-type': 'text/html; charset=utf-8' }).end(몸 || '없음');
  });
  await new Promise((ok) => 서버.listen(0, '127.0.0.1', ok));
  바탕 = `http://127.0.0.1:${서버.address().port}`;
  try { const { browser } = await 브라우저열기((await import('playwright')).chromium); await browser.close(); } catch (e) { 브라우저없음 = `브라우저를 못 띄운다: ${String(e.message).split('\n')[0]}`; }
});
after(() => { 서버.closeAllConnections(); 서버.close(); });
const 걷기 = async (t, 길들, 폭들, 덧 = {}) => {
  const 폴더 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-walk-'));
  t.after(() => fs.rmSync(폴더, { recursive: true, force: true }));
  return 걷는회차({ 칸들: 길들.flatMap((g) => 칸들([g], g.폭 ? [g.폭] : 폭들)), 한도초: 300, 칸한도초: 60, 폴더, 일꾼: 4, 다시걷기: false, ...덧 });
};
const 길 = (이름, 덧 = {}) => ({ 이름, 주소: { ko: `${바탕}/${encodeURIComponent(이름)}` }, ...덧 });

test('12월에 새어 나간 흠 스물셋의 꼴을 그 폭에서 잡는다', { timeout: 280_000 }, async (t) => {
  if (브라우저없음) return t.skip(브라우저없음);
  const r = await 걷기(t, Object.entries(새어나간것).map(([이름, [, 폭, , , 덧]]) => 길(이름, { 폭, ...덧 })));
  const 못잡음 = [];
  for (const [이름, [번호, , 종류들]] of Object.entries(새어나간것)) {
    const 칸 = r.칸.find((x) => x.길 === 이름);
    for (const 종류 of 종류들) if (!칸?.흠.some((x) => x.종류 === 종류)) 못잡음.push(`#${번호} ${이름}: ${종류} (나온 것 ${칸?.흠.map((x) => `${x.종류} ${x.글}`).join(', ') || '없음'}, 누름 ${칸?.누름}${칸?.덜봄.length ? `, 덜 본 것 ${칸.덜봄}` : ''}${칸?.못걸음 ? `, ${칸.못걸음}` : ''})`);
  }
  없어야(못잡음);
});

test('멀쩡한 화면은 여섯 폭 어디에서도 흠이 없고, 보낸 것은 붙잡혀 서버에 닿지 않는다', { timeout: 280_000 }, async (t) => {
  if (브라우저없음) return t.skip(브라우저없음);
  const r = await 걷기(t, [길('멀쩡'), 길('걸친단추', { 폭: 390 }), 길('길어짐', { 폭: 390 }), 길('짧아짐', { 폭: 390 }), ...[390, 1440].map((폭) => 길('미닫이', { 폭 })), { 이름: '시작화면', 폭: 1366, 주소: { en: `${바탕}/${encodeURIComponent('시작화면')}` } }], [320, 390, 820, 1024, 1366, 1440]);
  없어야(r.칸.flatMap((x) => x.흠.map((v) => `${x.이름.split('|')[2]} ${v.종류} ${v.글}`)));
  없어야([...r.칸.filter((x) => x.못걸음).map((x) => x.못걸음), ...r.도구오류]);
  assert.ok(r.칸.every((x) => x.덜봄.length || x.누름 >= (x.길 === '멀쩡' ? 5 : 1)), '눌러 본 것이 너무 적다'); // 느린 기계에서 시간이 모자라 덜 본 칸은 빼고 센다
  assert.deepEqual(닿은것, []);
});

test('주소에 담아 보내는 양식(GET)도, 쪽을 떠날 때 보내는 저장도 서버에 닿지 않고, 질의가 붙은 링크는 그대로 열린다', { timeout: 200_000 }, async (t) => {
  if (브라우저없음) return t.skip(브라우저없음);
  const r = await 걷기(t, [길('주소양식'), 길('숨은양식')], [390], { 칸한도초: 150 });
  assert.deepEqual(r.칸.map((칸) => [칸.길, 칸.누름, 칸.흠, 칸.가로챔.filter((x) => x === `GET ${바탕}/${encodeURIComponent('접수')}`).length]).sort(), [['숨은양식', 2, [], 2], ['주소양식', 5, [], 4]]);
  await new Promise((r) => setTimeout(r, 1500)); // 창을 닫으며 나간 요청이 닿을 만큼 기다린다
  assert.deepEqual(닿은것, []);
});

test('영어 화면에 남은 한국어와 덜 쓴 글과 두 번 보내지는 양식을 찾고, 정한 답을 받아 끝 화면까지 가며, 잠깐 503이던 쪽은 흠이 아니다', { timeout: 280_000 }, async (t) => {
  if (브라우저없음) return t.skip(브라우저없음);
  const 양식 = { 걸음들: [{ 이름: '신청', 적기: { 'input[name=email]': 'walk@example.com' }, 누름: 'form button', 보냄: true, 나와: '#끝' }] };
  const 영어길 = (이름, 덧) => ({ 이름, 주소: { en: `${바탕}/${encodeURIComponent(이름)}` }, ...덧 });
  const r = await 걷기(t, [영어길('영어'), 영어길('늦은접수', { 걸음들: [{ 이름: '신청', 부터: '2026-01-01', 누름: 'form button', 보냄: true }] }), 길('양식', 양식), ...['두번양식', '틀양식'].map((x) => 길(x, { 걸음들: [{ 이름: '신청', 누름: 'form button', 보냄: true, 나와: '#됨' }] })), 길('바로접수', { 폭: 1440, 걸음들: [{ 이름: '신청', 누름: 'form button', 보냄: true }, { 이름: '아직 안 연 접수', 부터: '2999-01-01', 누름: '#없는단추', 보냄: true }] }), 길('덜된글'), 길('잠깐503'), 길('늦게뜨는앱')], [390], { 답들: [{ 주소: '/api/apply$', 답: { 번호: 7 } }] });
  const 칸 = Object.fromEntries(r.칸.map((x) => [x.길, x]));
  assert.deepEqual(칸.영어.흠.map((x) => x.글), ['「지금 바로 문의하세요」']);
  assert.deepEqual(칸.덜된글.흠.map((x) => `${x.종류} ${x.글}`), ['덜 된 글 「TODO 소개 글 넣기」']);
  assert.deepEqual([칸.양식, 칸.틀양식, 칸.바로접수].flatMap((x) => x.흠.map((v) => `${x.길} ${v.종류} ${v.글} ${x.까닭}`)), []);
  assert.deepEqual(칸.두번양식.흠.map((x) => x.종류), ['두 번 보내짐']);
  assert.ok(칸.양식.가로챔.some((x) => x.endsWith('/api/apply')));
  assert.deepEqual([칸.늦은접수.흠.map((x) => `${x.종류} ${x.글}`), 칸.늦은접수.가로챔.includes('POST https://walk.example/apply')], [[], true]);
  assert.deepEqual([칸.잠깐503.흠, 칸.잠깐503.서버], [[], []]);
  assert.deepEqual([칸.늦게뜨는앱.흠.map((x) => `${x.종류} ${x.글}`), 칸.늦게뜨는앱.누름], [[], 1]);
  assert.deepEqual(닿은것, []);
});

test('새 흠은 한 번 더 걸어 또 나올 때만 믿고, 이튿날 고쳐지면 풀렸다고 한다', { timeout: 200_000 }, async (t) => {
  if (브라우저없음) return t.skip(브라우저없음);
  const 폴더 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-walk-'));
  t.after(() => fs.rmSync(폴더, { recursive: true, force: true }));
  const 깨진것 = 틀(`${바꾸는단추}<div style="width:220px;overflow:hidden"><p style="white-space:nowrap">워크스페이스를 준비하고 있으니 조금만 기다려 주세요</p></div><a href="/없는쪽">지난 안내</a>`), 고친것 = 틀(`${바꾸는단추}<a href="/다음">새 안내</a>`);
  const 하루 = (...덧) => 걷기(t, [길('날마다'), 길('가끔'), ...덧], [390], { 폴더, 다시걷기: true });
  쪽들.set('/날마다', 깨진것);
  서버.한번 = { '/가끔': 깨진것 }; 쪽들.set('/가끔', 고친것); // 처음 열 때만 깨져 있다
  const 첫날 = await 하루(길('두번양식', { 걸음들: [{ 이름: '신청', 누름: 'form button', 보냄: true, 나와: '#됨' }] }));
  assert.deepEqual([첫날.새것.map((x) => x.종류).sort(), 첫날.한번만보임.length], [['글자 잘림', '두 번 보내짐', '빈 화면', '죽은 링크'], 2]);
  assert.deepEqual(['', '다시'].map((덧) => fs.readdirSync(첫날.방).some((f) => new RegExp(`_390_${덧}\\d+\\.png$`).test(f))), [true, true], '확인하느라 다시 걸은 캡처가 첫 캡처를 덮는다');
  const 둘째 = await 하루(); // 「가끔」에서는 죽은 링크가 빠졌지만 「날마다」에는 남아 있다
  assert.deepEqual([둘째.새것, 둘째.풀린것], [[], []]);
  쪽들.set('/날마다', 고친것);
  assert.deepEqual((await 하루()).풀린것.map((x) => x.종류).sort(), ['글자 잘림', '빈 화면', '죽은 링크']);
});

test('누른 직후에만 겹쳐 비치는 글도 찾고, 앞 글이 먼저 비켜서는 화면은 흠이 아니다', { timeout: 200_000 }, async (t) => {
  if (브라우저없음) return t.skip(브라우저없음);
  const r = await 걷기(t, [길('스침'), 길('비켜섬')], [390, 1440]);
  assert.deepEqual(r.칸.map((x) => [x.길, x.누름, ...x.흠.map((v) => v.종류)].join(' ')).sort(), ['비켜섬 1', '비켜섬 1', '스침 1 순간 겹침', '스침 1 순간 겹침']);
});

test('먼 자리로 미끄러져 내려가는 링크를 두 번 눌러 그사이 지나가던 것에 닿은 것은, 되돌아간 것이 아니다', { timeout: 200_000 }, async (t) => {
  if (브라우저없음) return t.skip(브라우저없음);
  const r = await 걷기(t, [길('내려감')], [390, 1440]);
  없어야(r.칸.flatMap((x) => x.흠.map((v) => `${x.이름} ${v.종류} ${v.글}`)));
});

test('마우스를 올리면 좁아지는 옆 칸의 잘린 글을 하나도 빠뜨리지 않고 브라우저와 상관없이 같은 말로 찾고, 자리에 와야 읽히는 글은 흠이 아니다', { timeout: 200_000 }, async (t) => {
  if (브라우저없음) return t.skip(브라우저없음);
  const r = await 걷기(t, [길('넓어짐'), 길('곧바로'), 길('느리게'), 길('밀어냄'), 길('올라옴'), 길('거듭'), 길('붙박이글'), 길('와도안보임'), 길('번호만다름')], [1440]);
  const 흠들 = r.칸.flatMap((x) => x.흠.map((v) => `${x.길} ${v.종류} ${v.글}`)).sort();
  assert.deepEqual(흠들, [
    '곧바로 글자 잘림 「신청 결과 확인하기」에 마우스를 올리면 잘리는 「상담 신청하는 곳」', '곧바로 글자 잘림 「신청 결과 확인하기」에 마우스를 올리면 잘리는 「운영 시간 안내」', '곧바로 글자 잘림 「접수」에 마우스를 올리면 잘리는 「신청 결과 확인하기」',
    '넓어짐 글자 잘림 「한국살이」에 마우스를 올리면 잘리는 「한국에서 일하기」', ...['느리게', '밀어냄'].map((x) => `${x} 글자 잘림 「접수」에 마우스를 올리면 잘리는 「방문 상담 시간표」`),
    ...[1, 2].flatMap((n) => [`번호만다름 깨진 그림 /cover/${n}.webp`, `번호만다름 못 받은 것 404 ${바탕}/cover/${n}.webp`]),
    '붙박이글 글이 묻힘 「문의는 언제든 받습니다」의 색이 바탕과 거의 같다', '와도안보임 글이 묻힘 「오늘 오후 여섯 시에 신청이 마감됩니다」의 색이 바탕과 거의 같다',
  ].sort());
});

test('시간이 모자라 덜 본 칸은 걸은 것으로 적지 않고, 파는 길이 그렇게 이틀을 넘기면 밀렸다고 센다', { timeout: 100_000 }, async (t) => {
  if (브라우저없음) return t.skip(브라우저없음);
  const 폴더 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-walk-')), 상태 = path.join(폴더, '상태.json');
  t.after(() => fs.rmSync(폴더, { recursive: true, force: true }));
  fs.writeFileSync(상태, JSON.stringify({ 시작: new Date(Date.now() - 72 * 3600e3).toISOString() }));
  const r = await 걷기(t, [길('다음', { 사는길: true })], [390], { 폴더, 칸한도초: 0.1 });
  assert.ok(r.칸[0].덜봄.length);
  const { 걸은때, 간때 } = JSON.parse(fs.readFileSync(상태, 'utf8'));
  assert.deepEqual([r.밀린매일칸, r.칸[0].이름 in 걸은때, r.칸[0].이름 in 간때], [[r.칸[0].이름], false, true]); // 간 때는 적어 두어야 다음 회차에 다른 칸을 밀어내지 않는다
});

test('두 세션이 함께 걸어도 먼저 끝난 쪽이 적은 것을 덮지 않는다', { timeout: 200_000 }, async (t) => {
  if (브라우저없음) return t.skip(브라우저없음);
  const 폴더 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-walk-'));
  t.after(() => fs.rmSync(폴더, { recursive: true, force: true }));
  await Promise.all(['다음', '덜된글'].map((이름) => 걷기(t, [길(이름)], [390], { 폴더 })));
  const { 걸은때, 흠 } = JSON.parse(fs.readFileSync(path.join(폴더, '상태.json'), 'utf8'));
  assert.deepEqual([Object.keys(걸은때).filter((k) => k.endsWith('|390')).length, Object.values(흠).map((x) => x.종류)], [2, ['덜 된 글']]);
});

test('이 PC에서 띄운 화면은 날마다 견주는 기록에 남기지 않고, 목록에 없는 쪽이면 무엇까지 봤는지 말하며, 멈춘 서버는 한 줄로만 말한다', { timeout: 200_000 }, async (t) => {
  const 앞값 = process.env.LOCALAPPDATA, 임시 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-walk-'));
  process.env.LOCALAPPDATA = 임시;
  t.after(() => { if (앞값 === undefined) delete process.env.LOCALAPPDATA; else process.env.LOCALAPPDATA = 앞값; fs.rmSync(임시, { recursive: true, force: true }); });
  const 말 = t.mock.method(console, 'log', () => {}), 상태 = path.join(기록폴더(), '상태.json');
  fs.mkdirSync(기록폴더(), { recursive: true });
  fs.writeFileSync(상태, '{}');
  assert.equal(await main(['--지금']), 0);
  if (브라우저없음) return t.skip(브라우저없음);
  assert.equal(await main(['--바뀐쪽', ...['꺼진그림', '틀속이야기', '덜된글', '꺼짐'].map((x) => `${바탕}/${encodeURIComponent(x)}`), '--폭', '390', '--시간', '90']), 1);
  const 줄들 = 말.mock.calls.map((c) => c.arguments[0]);
  assert.ok(fs.existsSync(/^처음 걸어 찾음 \[덜 된 글\] .*\n {3}(\S.*\.png)$/m.exec(줄들.join('\n'))[1]), '흠 아래에 열어 볼 캡처가 없다');
  assert.match(줄들.join('\n'), /목록에 없는 주소라 첫 화면과 누르기만 봤어요: 127\.0\.0\.1/);
  assert.match(decodeURI(줄들.filter((x) => x.startsWith('하나도 눌러 보지 못한 곳')).join('\n')), /^[^:]+: 127\.0\.0\.1:\d+\/틀속이야기 폭 390$/);
  assert.match(줄들.filter((x) => x.startsWith('서버 사정')).join('\n'), /^서버 사정\(흠이 아님\): http\S+ .+ 외 같은 서버 3곳$/);
  assert.match(줄들.at(-1), /^걸은 칸 3, 서버가 답하지 않아 못 연 칸 1, 링크 /, '열지도 못한 칸을 걸었다고 세지 않는다');
  assert.equal(fs.readFileSync(상태, 'utf8'), '{}');
  const [방] = fs.readdirSync(기록폴더()).filter((d) => d !== '상태.json');
  assert.ok(Math.abs(Date.parse(방.replace(/^(\d+-\d+-\d+)-(\d+)-(\d+)-(\d+)$/, '$1T$2:$3:$4+09:00')) - Date.now()) < 200_000, `한국 시각으로 짓지 않은 기록 폴더 ${방}`);
});

test('너무 자주 연다고 막히면(429) 함께 쉬었다가 그 칸을 다시 걷고, 끝내 막힌 칸은 흠도 풀림도 아니다', { timeout: 200_000 }, async (t) => {
  if (브라우저없음) return t.skip(브라우저없음);
  쪽들.set('/자주', 틀(바꾸는단추));
  서버.풀릴때 = Date.now() + 15_000;
  const r = await 걷기(t, [길('자주'), 길('늘막힘')], [390], { 막히면쉼: 6000 });
  const 칸 = Object.fromEntries(r.칸.map((x) => [x.길, x]));
  assert.deepEqual([r.칸.length, r.새것, 칸.자주.못엶, 칸.자주.누름, 칸.늘막힘.못엶], [2, [], undefined, 1, true]);
});

test('서버가 답을 못 했거나 사이트맵을 못 받은 새벽에는, 어제 죽어 있던 링크를 풀렸다고 하지 않는다', { timeout: 200_000 }, async (t) => {
  if (브라우저없음) return t.skip(브라우저없음);
  const 앞값 = process.env.LOCALAPPDATA, 임시 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-walk-'));
  process.env.LOCALAPPDATA = 임시;
  t.after(() => { if (앞값 === undefined) delete process.env.LOCALAPPDATA; else process.env.LOCALAPPDATA = 앞값; fs.rmSync(임시, { recursive: true, force: true }); });
  const 말 = t.mock.method(console, 'log', () => {});
  const 셋째날 = { '/503': 503, '/429': 429, '/403': 403, '/끊김': null, '/404': 404, '/200': 200 };
  let 날 = 0;
  t.mock.method(globalThis, 'fetch', async (주소) => {
    const u = new URL(주소), 길 = decodeURIComponent(u.pathname);
    if (길 === '/sitemap.xml') return new Response(Object.keys(셋째날).map((x) => `<loc>https://walk.example${encodeURI(x)}</loc>`).join(''), { status: 날 === 2 ? 503 : 200 });
    if (u.host !== 'walk.example') return new Response('{"ok":true}', { headers: { 'content-type': 'application/json' } });
    if (날 === 3 && 셋째날[길] === null) throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNRESET' } });
    return new Response('x', { status: 날 === 3 ? 셋째날[길] : 404 });
  });
  const 하루 = async () => {
    날 += 1;
    await main(['--전부', '--길', '걷지 않고 링크만 본다', '--시간', '150']);
    return Object.keys(JSON.parse(fs.readFileSync(path.join(기록폴더(), '상태.json'), 'utf8')).흠).map((k) => decodeURIComponent(new URL(k.split('|')[0]).pathname)).sort();
  };
  const 모두 = Object.keys(셋째날).sort();
  assert.deepEqual([await 하루(), await 하루()], [모두, 모두]);
  assert.match(말.mock.calls.map((c) => c.arguments[0]).join('\n'), /^서버 사정\(흠이 아님\): \S+sitemap\.xml HTTP 503$/m);
  assert.deepEqual(await 하루(), 모두.filter((x) => x !== '/200'));
});

test('사이트맵에 틀린 줄이 섞여도 맞는 주소는 모두 걷고, 틀린 줄은 따로 알린다', async () => {
  const 답 = (들) => 지도읽기('https://x.test/sitemap.xml', async () => new Response(들.map((x) => `<url><loc>${x}</loc></url>`).join('')));
  assert.deepEqual(await 답([' https://x.test/a/ ', '/b/', '   ', 'https://', 'https://x.test:칸/', 'https://x.test/?a=1&amp;b=2']), { 주소들: ['https://x.test/a/', 'https://x.test/?a=1&b=2'], 못받음: '틀린 주소 4줄: /b/, , https://, https://x.test:칸/' });
  assert.deepEqual(await 답(['https://x.test/a/']), { 주소들: ['https://x.test/a/'] });
});

test('화면에 남은 여는 중 알림은 알아보고 안내 문장은 알림이라 하지 않으며, 점 하나의 밝기가 한 눈금 다른 것은 달라진 화면이 아니다', { timeout: 60_000 }, async (t) => {
  if (브라우저없음) return t.skip(브라우저없음);
  const { browser } = await 브라우저열기((await import('playwright')).chromium);
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.evaluate(심기);
  const 알림 = ['불러오는 중이에요!', '계정 자료를 불러오는 중입니다…', '불러오는 중… 40%', '여는 중 (3/10)', '라디오 화면을 불러오는 중입니다. 잠시 뒤 다시 입혀 주세요.', '요청을 보내고 있어요. 잠시만 기다려 주세요.', 'Loading…', 'Loading, please wait', 'Loading postings', 'Loading the conditions saved to your account.', 'Ачаалж байна.'];
  const 안내 = ['유학을 준비하는 중이신가요?', '가게를 여는 중요한 이유 세 가지', '창업을 준비하는 중이라면 이 순서로 보세요', '책을 읽는 중간에 물어보세요', '잠시만 기다리면 답이 오는 상담', 'Loading dock workers learn Korean here'];
  assert.deepEqual(await page.evaluate((글들) => 글들.filter((글) => { document.body.innerHTML = '<p></p>'; document.querySelector('p').textContent = 글; return window.__손님눈.여는중(); }), [...알림, ...안내]), 알림);
  const [처음, 한점, 단추] = await page.evaluate(() => [[1, '#a2a2a2'], [1, '#a1a1a1'], [8, '#000']].map(([크기, 색]) => {
    const 판 = Object.assign(document.createElement('canvas'), { width: 60, height: 40 }), 붓 = 판.getContext('2d');
    붓.fillStyle = '#fff'; 붓.fillRect(0, 0, 60, 40); 붓.fillStyle = 색; 붓.fillRect(9, 9, 크기, 크기);
    return 판.toDataURL().split(',')[1];
  }));
  assert.deepEqual([await page.evaluate(달라진점수, [처음, 한점]), await page.evaluate(달라진점수, [처음, 단추])], [0, 64]);
});

test('바탕과 섞어 그리는 글(mix-blend-mode)은 적힌 색이 아니라 화면에 획이 보이는지로 재고, 섞이지 않는 층에 갇혀 안 보이는 글도 찾는다', { timeout: 60_000 }, async (t) => {
  if (브라우저없음) return t.skip(브라우저없음);
  const { browser } = await 브라우저열기((await import('playwright')).chromium);
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 820, height: 600 } });
  await page.goto(`${바탕}/${encodeURIComponent('멀쩡')}`);
  await page.evaluate(심기);
  // 획이 가늘고 사이가 넓어, 글자 획이 덮은 화소가 다섯에 하나가 안 되는 글이다
  const 줄 = (이름, 바탕색, 글색, 덧 = '', 속칸 = '') => `<div style="isolation:isolate;background:${바탕색}"><div style="${속칸}"><span id="${이름}" style="display:inline-block;font:300 34px/40px 시험글꼴,sans-serif;letter-spacing:14px;color:${글색};${덧}">${이름}</span></div></div>`;
  const 섞음 = 'mix-blend-mode:difference', 제층 = 'transform:translateZ(0)';
  await page.evaluate((몸) => { document.body.innerHTML = 몸; }, [
    줄('흰바탕에뒤집은흰글', '#fff', '#fff', 섞음), 줄('검은바탕에뒤집은흰글', '#0a0a0a', '#fff', 섞음), 줄('흰바탕의검은글', '#fff', '#111'),
    줄('흰바탕에뒤집은검은글', '#fff', '#000', 섞음), 줄('회색바탕에뒤집은흰글', '#808080', '#fff', 섞음), 줄('흰바탕의흰글', '#fff', '#fff'), 줄('제바탕을깐칸의흰글', '#000', '#fff', `${섞음};background:#fff`),
    줄('제층에갇힌흰글', '#fff', '#fff', 섞음, 제층), 줄('제층에갇힌검은글', '#fff', '#111', 섞음, 제층), 줄('곱해진검은글', '#fff', '#111', 'mix-blend-mode:multiply'),
  ].join(''));
  await page.evaluate(() => document.fonts.ready.then(() => 0));
  const { 줄들 } = await page.evaluate(() => window.__손님눈.둘러보기({ 언어: 'ko' }));
  const 몫들 = await (await browser.newPage()).evaluate(대비재기, [(await page.screenshot()).toString('base64'), 줄들]);
  assert.equal(줄들.length, 10);
  assert.deepEqual(줄들.filter((_, i) => 몫들[i] >= 0.5).map((x) => x.글), ['흰바탕에뒤집은검은글', '회색바탕에뒤집은흰글', '흰바탕의흰글', '제바탕을깐칸의흰글', '제층에갇힌흰글']);
});

test('열린 창이 그림자를 퍼뜨려 어둡게 한 뒤엣글은 흠이 아니고, 그 창 안의 글과 창 위의 알림과 바탕을 넓힌 칸 둘레의 안 읽히는 글은 찾는다', { timeout: 60_000 }, async (t) => {
  if (브라우저없음) return t.skip(브라우저없음);
  const { browser } = await 브라우저열기((await import('playwright')).chromium);
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } }), 재는쪽 = await browser.newPage();
  await page.goto(`${바탕}/${encodeURIComponent('멀쩡')}`);
  await page.evaluate(심기);
  const 묻힌것 = async (몸) => {
    await page.evaluate((x) => { document.body.innerHTML = x; }, 몸);
    const { 줄들 } = await page.evaluate(() => window.__손님눈.둘러보기({ 언어: 'ko' }));
    const 몫들 = await 재는쪽.evaluate(대비재기, [(await page.screenshot()).toString('base64'), 줄들]);
    return 줄들.filter((_, i) => 몫들[i] >= 0.5).map((x) => x.글);
  };
  const 뒤 = '<p style="position:absolute;left:800px;top:820px;margin:0;color:#111">화질과 답변 저장 안내</p>', 그늘 = 'box-shadow:0 0 0 100vmax rgba(6,7,9,.8),0 40px 120px rgba(0,0,0,.6)';
  const 창 = (덧, 속 = '') => `<div style="position:fixed;left:100px;top:90px;width:1240px;height:700px;z-index:100;background:#0c0d10;${덧}"><p style="color:#fff">방을 둘러봅니다</p>${속}</div>`;
  const 흰글 = (글, 덧 = '') => `<p style="background:#fff;color:#fff;${덧}">${글}</p>`;
  assert.deepEqual(await 묻힌것(뒤 + 창(그늘)), []);
  assert.deepEqual(await 묻힌것(뒤 + 창(그늘, 흰글('창 안의 흰 글')) + 흰글('창 위에 뜬 알림', 'position:fixed;left:20px;bottom:10px;margin:0;z-index:200')), ['창 안의 흰 글', '창 위에 뜬 알림']);
  // 뒤를 덮지 않는 그림자 옆의 글과, 바탕색을 옆으로 넓히려고 같은 그림자를 쓴 칸 둘레의 글은 손님이 읽는 글이다
  assert.deepEqual(await 묻힌것(흰글('그림자 옆의 흰 글', 'position:absolute;left:800px;top:820px;margin:0') + 창('box-shadow:0 8px 20px rgba(0,0,0,.6)')), ['그림자 옆의 흰 글']);
  assert.deepEqual(await 묻힌것(`<section style="width:600px;margin:0 auto;background:#0c0d10;color:#fff;box-shadow:0 0 0 100vmax #0c0d10;clip-path:inset(0 -100vmax)">넓힌 바탕</section>${흰글('그 아래의 흰 글')}`), ['그 아래의 흰 글']);
});

test('무거운 쪽을 드나드느라 10초 넘게 여는 중인 화면은 비었다고 하지 않고, 끝내 못 본 것은 덜 본 칸으로 남기며, 정말 빈 화면은 찾는다', { timeout: 200_000 }, async (t) => {
  if (브라우저없음) return t.skip(브라우저없음);
  // 모양 파일을 기다리는 동안에는 글이 한 줄도 없다
  const 느린모양 = (ms) => `<link rel="stylesheet" href="/느린모양?ms=${ms}"><script>1</script>`;
  const 돌아올때 = (할일) => `<script>if(performance.getEntriesByType('navigation')[0].type==='back_forward'){${할일}}</script><script>1</script>`;
  const 화면 = (갈곳, 머리 = '', 끝 = '') => 틀(`<p>${글.repeat(3)}</p><a href="${갈곳}">내 홈</a>${끝}`, 머리);
  const 늦게 = (ms) => 돌아올때(`document.write('<link rel="stylesheet" href="/느린모양?ms=${ms}">')`);
  쪽들.set('/느린쪽', 틀(`<p>${글}</p>`, 느린모양(13_000)));
  쪽들.set('/느린쪽에감', 화면('/느린쪽'));
  쪽들.set('/늦게돌아옴', 화면('/다음', 늦게(13_000)));
  쪽들.set('/못돌아옴', 화면('/다음', 늦게(90_000)));
  쪽들.set('/돌아오면빔', 화면('/다음', '', 돌아올때("document.body.innerHTML=''")));
  const r = await 걷기(t, ['느린쪽에감', '늦게돌아옴', '못돌아옴', '돌아오면빔'].map((x) => 길(x)), [1440], { 칸한도초: 26 });
  const 칸 = Object.fromEntries(r.칸.map((x) => [x.길, x]));
  assert.deepEqual(Object.fromEntries(Object.entries(칸).map(([이름, x]) => [이름, x.흠.map((v) => v.종류)])), { 느린쪽에감: [], 늦게돌아옴: [], 못돌아옴: [], 돌아오면빔: ['뒤로 오면 빔'] });
  assert.deepEqual([칸.못돌아옴.덜봄.includes('눌러 보기'), 칸.돌아오면빔.덜봄, r.도구오류], [true, [], []]);
});

test('다시 걷다가 시간이 끝나거나 쪽이 안 열리면, 처음에 본 흠을 없던 일로 하지 않고 덜 본 칸으로 남긴다', () => {
  const 흠 = (열쇠, 구간) => ({ 열쇠, 구간 }), 처음 = [흠('가', '훑기'), 흠('나', '훑기'), 흠('다', '눌러 보기')];
  const 가른것 = (다시) => { const { 믿을것, 한번만, 못봄 } = 다시본뒤(처음, { 흠: [], 덜봄: [], ...다시 }); return [믿을것.map((x) => x.열쇠).join(''), 한번만.map((x) => x.열쇠).join(''), 못봄]; };
  assert.deepEqual(가른것({ 흠: [흠('가', '훑기')] }), ['가', '나다', false]);
  assert.deepEqual(가른것({ 흠: [흠('가', '훑기')], 덜봄: ['눌러 보기'] }), ['가다', '나', true]);
  assert.deepEqual([가른것({ 못엶: true }), 가른것({ 못걸음: '도구가 멈춤' })], [['가나다', '', true], ['가나다', '', true]]);
});

test('견주기: 새것과 풀린 것만 내고, 어제도 있던 것과 이번에 안 걸은 칸은 말하지 않는다', () => {
  const 흠 = (쪽, 폭, 글) => ({ 열쇠: `${쪽}|ko|글자 잘림|${글}`, 종류: '글자 잘림', 글, 폭, 구간: '훑기' });
  const 칸 = (쪽, ...폭) => 폭.map((p) => `${쪽}|ko|${p}`);
  const 첫날 = 견주기({ 걸은때: {}, 흠: {} }, { 흠들: [흠('a', 390, '가'), 흠('a', 320, '가'), 흠('b', 390, '나')], 걸은칸들: [...칸('a', 320, 390), ...칸('b', 390)], 때: '1' });
  assert.deepEqual(첫날.새것.map((x) => [x.글, x.폭들, x.처음봄]), [['가', [390, 320], true], ['나', [390], true]]);
  assert.match(흠줄(첫날.새것, '새로 깨짐')[0], /^처음 걸어 찾음 /);
  // 이튿날 b만 걸었고 고쳐졌다. a는 안 걸었으니 풀렸다고 하지 않는다
  const 둘째 = 견주기(첫날.상태, { 흠들: [], 걸은칸들: 칸('b', 390), 때: '2' });
  assert.deepEqual([둘째.새것.length, 둘째.풀린것.map((x) => x.글)], [0, ['나']]);
  // a를 한 폭만 걸었으면 아직 풀림이 아니고, 또 보이면 조용하다
  assert.deepEqual(견주기(둘째.상태, { 흠들: [], 걸은칸들: 칸('a', 390), 때: '3' }).풀린것, []);
  const 셋째 = 견주기(둘째.상태, { 흠들: [흠('a', 390, '가')], 걸은칸들: 칸('a', 320, 390), 때: '3' });
  assert.deepEqual([셋째.새것.length, 셋째.풀린것.length, Object.values(셋째.상태.흠)[0].처음, 셋째.상태.시작], [0, 0, '1', '1']);
  // 걸어 본 적 있는 쪽에서 새로 나온 것은 새로 깨진 것이고, 같은 머리줄의 흠은 여러 쪽에 나와도 한 줄이다
  const 넷째 = 견주기(셋째.상태, { 흠들: [흠('a', 390, '「메뉴」'), 흠('b', 390, '「메뉴」')], 걸은칸들: [...칸('a', 390), ...칸('b', 390)], 때: '4' });
  assert.deepEqual(흠줄(넷째.새것, '새로 깨짐'), ['새로 깨짐 [글자 잘림] a 외 1곳 폭 390: 「메뉴」']);
  // 한 자리에서 함께 걸린 글은 모두 남기고, 이튿날 글이 달라져도 처음 본 글로 부른다
  const 자리 = (글) => ({ ...흠('c', 390, ''), 글 }), 함께 = 견주기(넷째.상태, { 흠들: ['가', '나', '가'].map(자리), 걸은칸들: 칸('c', 390), 때: '5' });
  assert.deepEqual([함께.새것[0].글들, 흠줄(함께.새것, '새로 깨짐')], [['가', '나'], ['처음 걸어 찾음 [글자 잘림] c 폭 390: 가, 나']]);
  const { 글: 부르는글, 글들 } = 견주기(함께.상태, { 흠들: [자리('다')], 걸은칸들: 칸('c', 390), 때: '6' }).상태.흠[자리('').열쇠];
  assert.deepEqual([부르는글, 글들], ['가', ['다']]);
});

test('영수증의 흠 목록은 새것과 남은 것을 모두 싣고, 이번에 못 걸은 흠은 마지막으로 본 때가 그대로이며, 길 목록에서 뺀 쪽에만 있던 옛 흠은 싣지도 세지도 않는다', () => {
  const 흠 = (쪽) => ({ 열쇠: `${쪽}|ko|글자 잘림|p`, 종류: '글자 잘림', 글: `「${쪽}」`, 폭: 390 });
  const 첫 = 견주기({ 걸은때: {}, 흠: {} }, { 흠들: [흠('가'), 흠('나')], 걸은칸들: ['가|ko|390', '나|ko|390'], 때: '밤1' });
  const 둘째 = 견주기(첫.상태, { 흠들: [흠('가'), 흠('다')], 걸은칸들: ['가|ko|390', '다|ko|390'], 때: '밤2' });
  const 그대로 = Object.entries(둘째.상태.흠).filter(([k]) => 첫.상태.흠[k]).map(([열쇠, v]) => ({ 열쇠, ...v }));
  const r = { 때: '밤2', 초: 1, 칸: [], 새것: 둘째.새것, 풀린것: [], 그대로, 서버: [], 밀린매일칸: [], 못간칸수: 0 };
  assert.deepEqual(영수증(r, new Set(['가|ko', '나|ko', '다|ko'])).흠.map((x) => [x.글, x.처음, x.본때, x.폭들]).sort(), [['「가」', '밤1', '밤2', [390]], ['「나」', '밤1', '밤1', [390]], ['「다」', '밤2', '밤2', [390]]]);
  const 링크 = (...쪽들) => ({ 열쇠: `https://a.example/${쪽들}|링크|죽은 링크`, 종류: '죽은 링크', 글: `${쪽들}`, 폭들: [], 쪽들 });
  const 옛 = 'synk.im/없어진길/', 들 = [링크('synk.im/|ko'), 링크(`${옛}|ko`), 링크(`${옛}|ko`, '손님길.json'), ...['synk.im/', 옛].map((쪽) => ({ ...흠(쪽), 폭들: [390] }))];
  for (const 칸 of ['새것', '그대로']) {
    const v = 영수증({ ...r, 새것: [], 그대로: [], [칸]: 들 }, new Set(['손님길.json', 'synk.im/|ko']));
    assert.deepEqual([v.흠.map((x) => x.글), v.summary.failed + v.summary.known, v.failures.length + v.still.length], [['synk.im/|ko', `${옛}|ko,손님길.json`, '「synk.im/」'], 3, 3]);
  }
  assert.equal(영수증({ ...r, 새것: [], 그대로: 들 }, null).흠.length, 들.length, '사이트맵을 못 받아 무엇을 걷는지 모르는 밤에 남은 흠을 빼면 고침 회차가 다 나은 것으로 닫는다');
});

test('링크: 404와 지운 유튜브 영상은 죽은 것, 403은 모름, 503은 세 번 다시 보고 서버 사정이다', async () => {
  let 번 = 0;
  const 답 = (status, 몸 = null) => async (주소) => { 번 += 1; 답.주소 = 주소; return new Response(몸, { status, headers: 몸 ? { 'content-type': 'application/json' } : {} }); };
  assert.equal((await 살아있나('https://a/', 답(200))).상태, '산다');
  assert.equal((await 살아있나('https://a/', 답(200, '{"ok":false}'))).상태, '없다');
  assert.deepEqual([(await 살아있나('https://a/health', 답(200, '{"ok":true}'))).상태, (await 살아있나('https://a/health', 답(200, '{}'))).상태, (await 살아있나('https://a/health', 답(200))).상태], ['산다', '없다', '없다']);
  assert.equal((await 살아있나('https://a/', 답(404))).상태, '없다');
  assert.equal((await 살아있나('https://a/', 답(403))).상태, '모름');
  assert.equal((await 살아있나('https://youtu.be/abcdefghijk', 답(400))).상태, '없다');
  assert.match(답.주소, /oembed.*abcdefghijk/);
  번 = 0;
  assert.equal((await 살아있나('https://a/', 답(503), 1)).상태, '서버');
  assert.equal(번, 3);
});

test('링크: 아무 답도 못 받은 곳은 한 번만 두드리고 나머지 링크를 모두 보며, 한 쪽만 503인 서버의 다른 링크는 그대로 본다', async () => {
  const 사전 = Array.from({ length: 30 }, (_, i) => `https://dict${i % 2}.example/${i}`), 산곳 = ['https://a.example/1', 'https://b.example/503', 'https://b.example/1', 'https://a.example/2'];
  const 두드림 = [], 답 = new Map();
  await 링크보기([...사전, ...산곳], (주소, v) => 답.set(주소, v.상태), { 보기: async (주소) => {
    두드림.push(주소);
    return 주소.includes('dict') ? { 상태: '서버', 까닭: 주소.includes('dict0') ? 'UND_ERR_CONNECT_TIMEOUT' : 'TimeoutError' } : 주소.endsWith('503') ? { 상태: '서버', 까닭: 'HTTP 503' } : { 상태: '산다' };
  } });
  assert.deepEqual(두드림.sort(), [...산곳, 사전[0], 사전[1]].sort());
  assert.deepEqual([사전.every((x) => 답.get(x) === '서버'), 답.get('https://b.example/1'), 답.size], [true, '산다', 34]);
});

test('새벽에는 파는 길의 두 폭을 먼저, 그다음은 오래 안 걸은 칸부터 걷는다', () => {
  const 길들 = [{ 이름: '곁', 주소: { ko: 'https://x.test/b/' } }, { 이름: '홈', 사는길: true, 주소: { ko: 'https://x.test/', en: ['https://x.test/', 'button.en'] } }];
  const 들 = 칸들(길들, [320, 390]);
  assert.equal(들.length, 6);
  assert.deepEqual(차례(들, { 'x.test/b/|ko|320': '2' }).map((k) => k.이름), ['x.test/|ko|390', 'x.test/|en|390', 'x.test/b/|ko|390', 'x.test/|ko|320', 'x.test/|en|320', 'x.test/b/|ko|320']);
});

test('바뀐 쪽: 목록에 있는 쪽은 그 길의 걸음까지, 없는 쪽은 첫 화면과 누르기만 본다', () => {
  const 길들 = [{ 이름: '사전예약', 걸음들: [{}], 주소: { ko: 'https://x.test/r/?lang=ko', en: 'https://x.test/r/?lang=en' } }, { 이름: '예약 영화', 주소: { ko: 'https://x.test/r/?demo=film' } }, { 이름: '소개', 주소: { ko: 'https://x.test/s/', en: 'https://x.test/en/s/', mn: ['https://x.test/s/', '#mn'] } }];
  const 찾기 = (...주소들) => 바뀐길들(주소들, 길들).map((g) => `${g.이름} ${Object.keys(g.주소)}${g.걸음들 ? ' 걸음' : ''}${g.목록밖 ? ' 목록밖' : ''}`);
  assert.deepEqual(찾기('https://x.test/r/?lang=en', 'https://x.test/en/s/index.html', 'https://x.test/en/new/'), ['사전예약 en 걸음', '소개 en', 'x.test/en/new/ en 목록밖']);
  // 질의를 안 적으면 그 쪽의 언어와 길을 모두 걷고, 끝 빗금과 index.html과 광고 꼬리표가 달라도 같은 쪽으로 본다
  for (const 쪽 of ['https://x.test/r/', 'https://x.test/r', 'https://x.test/r/index.html', 'https://x.test/r/?utm_source=ig&igsh=1']) assert.deepEqual(찾기(쪽), ['사전예약 ko,en 걸음', '예약 영화 ko'], 쪽);
  assert.deepEqual(찾기('https://x.test/r/?lang=en&utm_source=ig', 'https://x.test/s'), ['사전예약 en 걸음', '소개 ko,mn']);
  // 새벽에는 목록의 길을 여섯 폭으로, 사이트맵에만 있는 쪽을 두 폭으로 걷는다. 목록에 있는 쪽을 사이트맵 때문에 또 걷지 않는다
  const 새벽 = 새벽칸들([{ 이름: '소개', 주소: { ko: 'https://x.test/s/' } }], ['https://x.test/s/', 'https://x.test/mn/new/']).map((k) => k.이름);
  assert.deepEqual(새벽.sort(), ['x.test/mn/new/|mn|1440', 'x.test/mn/new/|mn|390', ...[1024, 1366, 1440, 320, 390, 820].map((폭) => `x.test/s/|ko|${폭}`)]);
  assert.throws(() => 인자읽기([]));
  assert.throws(() => 인자읽기(['--전부', '--폭', '777']));
  assert.deepEqual(인자읽기(['--바뀐쪽', 'https://a/', 'https://b/', '--폭', '390']).바뀐쪽, ['https://a/', 'https://b/']);
});

test('바뀐 쪽을 볼 때 칸이 일꾼보다 많아도, 앞 차례는 눌러 볼 만큼 쓰고 마지막 차례도 걸을 시간이 남는다', () => {
  assert.equal(칸몫초(115, 6, 4), 칸몫초(115, 4, 4)); // 여섯 칸이라고 반씩 나누면 어느 칸도 눌러 보기까지 가지 못했다
  for (const 칸수 of [6, 8, 12, 16]) assert.ok((Math.ceil(칸수 / 4) - 1) * 칸몫초(115, 칸수, 4) <= 115 - 12 - 40, `${칸수}칸`);
  // 시간을 안 적으면 칸 수로 정한다. 열두 쪽(스물네 칸)까지 한 칸에 1분쯤 돌아가고, 아무리 많아도 십 분을 넘지 않는다
  assert.deepEqual([1, 8, 16, 24, 400].map((칸수) => 바뀐쪽시간(칸수, 4)), [115, 115, 312, 512, 600]);
  for (const 칸수 of [2, 8, 16, 24]) assert.ok(칸몫초(바뀐쪽시간(칸수, 4), 칸수, 4) >= 60, `${칸수}칸`);
  assert.deepEqual([인자읽기(['--바뀐쪽', 'https://a/']).시간, 인자읽기(['--바뀐쪽', 'https://a/', '--시간', '30']).시간, 인자읽기(['--전부']).시간], [null, 30, 3000]);
});

test('길 목록: 이름이 겹치지 않고, 주소마다 언어가 맞고, 걸음에는 이름과 누를 것이나 적을 것이 있다', () => {
  const { 길: 길들, 답, 살아있어야 } = JSON.parse(fs.readFileSync(new URL('../tools/손님길.json', import.meta.url), 'utf8'));
  assert.equal(new Set(길들.map((g) => g.이름)).size, 길들.length);
  for (const g of 길들) {
    for (const [언어, 값] of Object.entries(g.주소)) { assert.match(언어, /^(ko|en|mn)$/); assert.match([값].flat()[0], /^https:\/\//, g.이름); }
    for (const s of g.걸음들 || []) assert.ok(s.이름 && (s.누름 || s.적기) && (s.나와 || s.보냄) && (!s.부터 || Date.parse(s.부터)), `${g.이름} ${JSON.stringify(s)}`);
  }
  for (const x of 답) new RegExp(x.주소);
  for (const x of 살아있어야) assert.match(x, /^https:\/\//);
});
