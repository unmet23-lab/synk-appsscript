// 일러스트나 광고 영상을 새로 만들지 않는 사내 콘티 점검용 재생기다.
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import font from '../lib/브랜드폰트.js';
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
export function pricing(){
  try{
    const file=fileURLToPath(new URL('../../docs/마케팅/PULSE_가격_20261217/가격표/가격.json',import.meta.url));
    const data=JSON.parse(fs.readFileSync(file,'utf8'));
    const results=[15,30,60].map(seconds=>({seconds,...data.상품.find(x=>x.id==='s'+seconds)}));
    return results.every(v=>[v.값,v.일,v.컷,v.수정].every(n=>Number.isSafeInteger(n)&&n>0))?results:[];
  }catch{return [];}
}
const scenes={
  '대행사 교체':['기존 장면의 한계','같은 소재로 도입 두 가지 비교','선택한 판과 수정 범위'],
  '납기 문제':['출시까지 남은 시간','먼저 납품할 핵심 장면','추가 규격의 납품 순서'],
  '해외 진출':['현지 고객이 겪는 문제','같은 시연을 현지 자막으로 비교','국가별 구매 경로'],
  '개점':['거리에서 본 새 매장','문을 열고 만나는 대표 상품','방문 동선과 영업시간'],
  '신제품 출시':['제품이 필요한 순간','한 번의 조작으로 달라지는 결과','구매 전에 확인할 규격']
};
function actions(){
  const el=s=>document.getElementById(s),frames=[...document.querySelectorAll('li')];
  let start=0,raf;
  function show(n){
    el('bar').value=n;
    el('seconds').textContent=n.toFixed(1)+' / 15초';
    frames.forEach((f,i)=>f.classList.toggle('on',i===(n<3?0:n<11?1:2)));
  }
  function tick(t){
    const n=Math.min((t-start)/1000,15);show(n);
    if(n<15)raf=requestAnimationFrame(tick);else el('play').textContent='다시 재생';
  }
  el('play').onclick=()=>{
    cancelAnimationFrame(raf);start=performance.now();el('play').textContent='처음부터 재생';raf=requestAnimationFrame(tick);
  };
  el('bar').oninput=()=>{cancelAnimationFrame(raf);show(+el('bar').value);};
  const choice=el('price');
  function draw(){
    const o=choice.selectedOptions[0];
    el('terms').textContent=o.dataset.terms;
    el('memo').textContent='희망 규격  '+o.textContent+' / 희망일  '+(el('date').value||'협의 필요')+' / 추가 수정과 사용 권한은 별도 확인';
  }
  choice.onchange=draw;el('date').oninput=draw;
  show(0);draw();
}
export function salesPage(p,prices,strategy,face=font.면()){
  const captions=scenes[p.signal]||['고객이 겪는 문제','결과가 달라지는 핵심 장면','다음 행동 한 가지'];
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; font-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>15초 광고 구성 검토</title><style>${face}
*{box-sizing:border-box}body{margin:0;background:#f5f4ef;color:#133c31;font:17px/1.6 'SUIT Variable',sans-serif;word-break:keep-all;overflow-wrap:anywhere}main{max-width:980px;margin:auto;padding:36px 5%}header{font-weight:800;border-bottom:1px solid #aac2b8;padding-bottom:15px}h1{font-size:clamp(28px,4vw,42px);letter-spacing:-.04em;line-height:1.2}ol{display:grid;grid-template-columns:repeat(3,1fr);gap:12px;padding:0}li{display:flex;flex-direction:column;background:white;border:2px solid #cbd7d1;border-radius:12px;padding:22px;gap:28px;font-size:1.15em}li.on{border-color:#164f3c;background:#164f3c;color:white}small{font-size:14px}button,select,input{font:inherit;border:1px solid #aac2b8;background:#fff;color:inherit;border-radius:9px;padding:9px;max-width:100%}button{background:#123c31;color:white;cursor:pointer}#bar{display:block;width:100%;accent-color:#164f3c;padding:0;margin:16px 0}section{background:#fff;padding:22px;border-radius:12px;margin-top:24px}h2{margin:0 0 12px;font-size:22px}label{display:inline-block;margin:4px}#memo{font-weight:700}@media(max-width:630px){ol{grid-template-columns:1fr}li{padding:12px;gap:2px}main{padding-top:18px}}</style></head>
<body><main><header>SYNK PULSE &nbsp; / &nbsp; 사내 검토용</header><h1>${esc(p.signal)}에 맞춘 15초 광고 구성</h1>
<p>${esc(strategy?.구매이유||'의뢰 목적을 먼저 확인합니다.')}</p>
<ol>${captions.map((x,i)=>'<li><small>'+['0~3초','3~11초','11~15초'][i]+'</small><b>'+esc(x)+'</b></li>').join('')}</ol>
<button id="play">15초 재생</button> &nbsp; <span id="seconds"></span><input id="bar" aria-label="콘티 재생 위치" type="range" min="0" max="15" step="0.1">
<section><h2>기본 상품과 희망일 비교</h2><label>상품 <select id="price">${prices.map(x=>'<option data-terms="'+x.컷+'컷 / 제작 '+x.일+'일 / 수정 '+x.수정+'회">'+x.seconds+'초 '+x.값.toLocaleString('ko-KR')+'원</option>').join('')}</select></label>
<label>희망일 <input id="date" type="date"></label><p id="terms"></p><p id="memo"></p>
<small>기준표 비교용입니다. 납기와 견적은 확정되지 않았으며 외부로 전송하지 않습니다.</small></section>
<h2>먼저 확인할 질문</h2><p>${esc(strategy?.첫질문||'납품 규격과 마감일은 어떻게 되나요?')}</p></main><script>(${actions.toString()})();</script></body></html>`;
}
