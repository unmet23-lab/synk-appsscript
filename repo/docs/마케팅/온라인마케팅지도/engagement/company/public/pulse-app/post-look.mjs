// PULSE 올라간 모습(2026-12-25, 설계 docs/마케팅/PULSE_의뢰흐름_20261104/손끝과선물_설계_20261224.md).
// 확정하기 직전에, 릴스와 쇼츠와 틱톡에 올라갔을 때의 모습 그대로 한 번 본다. 앱의 단추와 글이 서는 자리에 내 글자나 제품이 걸리는지 눈으로 확인하고 정한다.
// 남의 서비스 로고는 쓰지 않는다: 이름은 글자로, 단추는 흔한 모양으로만 그린다. 자리는 영상 폭에 맞춰 함께 커지고 작아진다(film.css --post).
import {esc} from './api.mjs';
import {t,k} from './i18n.mjs';
import {buzz,clamp} from './touch.mjs';

const MARK={
  heart:'<path d="M19 14c1.5-1.5 3-3.2 3-5.500A5.500 5.500 0 0 0 16.500 3c-1.800 0-3 .5-4.500 2-1.500-1.500-2.700-2-4.500-2A5.500 5.500 0 0 0 2 8.500c0 2.300 1.500 4 3 5.500l7 7Z"/>',
  talk:'<path d="M7.900 20A9 9 0 1 0 4 16.100L2 22Z"/>',
  send:'<path d="M21.900 2.100 14.800 21.800l-4-8.700-8.700-4Z"/><path d="M21.900 2.100 10.800 13.100"/>',
  more:'<circle cx="5.500" cy="12" r=".8"/><circle cx="12" cy="12" r=".8"/><circle cx="18.500" cy="12" r=".8"/>',
  up:'<path d="M7 10v12"/><path d="M15 5.900 14 10h5.800a2 2 0 0 1 2 2.600l-2.400 8a2 2 0 0 1-1.900 1.400H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.800a2 2 0 0 0 1.700-1.100L12 2a3.100 3.100 0 0 1 3 3.900Z"/>',
  down:'<path d="M17 14V2"/><path d="M9 18.100 10 14H4.200a2 2 0 0 1-2-2.600l2.400-8A2 2 0 0 1 6.500 2H20a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-2.800a2 2 0 0 0-1.700 1.100L12 22a3.100 3.100 0 0 1-3-3.900Z"/>',
  save:'<path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z"/>',
};
const mark=(name,label='')=>`<div><svg viewBox="0 0 24 24" aria-hidden="true">${MARK[name]}</svg>${label?`<span>${esc(label)}</span>`:''}</div>`;
const APPS=[
  {id:'reels',name:k('릴스'),head:()=>`<b>${esc(t('릴스'))}</b>`,side:()=>mark('heart')+mark('talk')+mark('send')+mark('more'),go:k('더 알아보기')},
  {id:'shorts',name:k('쇼츠'),head:()=>`<b>${esc(t('쇼츠'))}</b>`,side:()=>mark('up',t('좋아요'))+mark('down',t('싫어요'))+mark('talk',t('댓글'))+mark('send',t('공유')),go:k('사이트 방문')},
  {id:'tiktok',name:k('틱톡'),head:()=>`<span>${esc(t('팔로잉'))}</span><b>${esc(t('추천'))}</b>`,side:face=>face+mark('heart')+mark('talk')+mark('save')+mark('send'),go:k('더 알아보기')},
];
// 세로 영상을 릴스, 쇼츠, 틱톡에 올리는 의뢰인가. 가로나 정사각 영상, 다른 곳에만 올리는 의뢰는 이 자리를 건너뛴다.
export const postable=({channels=[],film=null}={})=>channels.includes('shorts')&&(!film?.videoWidth||film.videoWidth/film.videoHeight<.65);

// name: 손님의 가게나 회사 이름. confirm: 확정하는 단추의 HTML(slide-decide.mjs), mount(el)은 그것을 붙이는 함수. onBack은 고칠 곳 짚기로.
export function postLook(show,{name='',caption='',confirm='',mount=()=>{},onBack=()=>{}}={}){
  const film=show?.film;if(!show?.isFilm||!film)return false;
  const handle=name.trim()||t('내 가게'),face=`<i class="sx-post-face">${esc(Array.from(handle)[0]||'')}</i>`;
  const room=show.room('post',`<header class="sx-mark-head"><h2>${esc(t('실제로 올라가면 이렇게 보여요'))}</h2><p>${esc(t('글자나 제품이 화면 단추에 가려지지 않는지 살펴봐 주세요.'))}</p></header>
    <div class="sx-show-seat" data-show-seat></div>
    <div class="sx-mark-foot"><div class="sx-post-tabs" role="group" aria-label="${esc(t('올릴 곳'))}"><u aria-hidden="true"></u>${APPS.map(app=>`<button type="button" data-post="${app.id}" aria-pressed="false">${esc(t(app.name))}</button>`).join('')}</div>${confirm}<button type="button" class="sx-show-again" data-post-back>${esc(t('고칠 곳이 있어요'))}</button></div>`,{label:t('멈춤'),leave,wake});
  const tabs=[...room.el.querySelectorAll('[data-post]')],slide=room.el.querySelector('.sx-post-tabs>u');
  function draw(id){
    const index=Math.max(0,APPS.findIndex(app=>app.id===id)),app=APPS[index];
    tabs.forEach((tab,i)=>tab.setAttribute('aria-pressed',String(i===index)));slide.style.transform=`translateX(${index*100}%)`;
    room.over.innerHTML=`<div class="sx-post" data-post-app="${app.id}"><div class="sx-post-head">${app.head()}</div><div class="sx-post-side">${app.side(face)}</div><div class="sx-post-foot"><p class="sx-post-who">${app.id==='tiktok'?'':face}<b>${esc(handle)}</b><span>${esc(app.id==='shorts'?t('스폰서'):t('광고'))}</span></p>${caption?`<p class="sx-post-say">${esc(caption)}</p>`:''}<p class="sx-post-go">${esc(t(app.go))}</p></div></div>`;
  }
  const press=event=>{
    const hit=event.target.closest('button');if(!hit)return;
    if(hit.dataset.post){buzz('tick');draw(hit.dataset.post);return;}
    if(hit.matches('[data-post-back]'))onBack();
  };
  // 화살표로도 옆 자리를 본다. 초점은 고른 이름을 따라간다.
  const arrows=event=>{const way=event.key==='ArrowRight'?1:event.key==='ArrowLeft'?-1:0,from=tabs.indexOf(event.target.closest?.('[data-post]'));if(!way||from<0)return;event.preventDefault();const next=tabs[clamp(from+way,0,tabs.length-1)];if(next===tabs[from])return;buzz('tick');draw(next.dataset.post);next.focus({preventScroll:true});};
  let rested=false; // 눌러서 멈춰 두신 것인지. 다른 앱에 갔다 오느라 멈춘 것이면 돌아와서 이어 튼다.
  const toggle=()=>{rested=!film.paused;if(rested)film.pause();else film.play().catch(()=>{});room.tap.setAttribute('aria-label',rested?t('재생'):t('멈춤'));};
  function wake(){if(rested)return false;film.play().catch(()=>{});return true;}
  room.el.addEventListener('click',press);room.el.addEventListener('keydown',arrows);room.tap.addEventListener('click',toggle);
  // 방의 칸(room.el)은 상영 내내 하나라, 떠날 때 듣던 것을 모두 거둔다: 남겨 두면 다시 왔을 때 한 번 눌러 두 번 불린다.
  function leave(){room.el.removeEventListener('click',press);room.el.removeEventListener('keydown',arrows);room.tap.removeEventListener('click',toggle);film.pause();film.loop=false;film.muted=false;}
  draw('reels');mount(room.el);
  film.loop=true;film.muted=true;film.currentTime=0;film.play().catch(()=>{});
  return true;
}
