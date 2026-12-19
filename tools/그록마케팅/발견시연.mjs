// 파일 하나로 열어 보는 사내 시연. 사용자 입력과 웹봇 텍스트를 코드로 해석하지 않는다.
import font from '../lib/브랜드폰트.js';
const esc=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const scenes={
  '콘티 변경 비교':{
    title:'이번 견적에서 무엇이 바뀌었나요?',
    lead:'15초 커피 광고를 예로 들었습니다. 각 장면의 조건을 바꿔 보고, 수정된 곳만 한눈에 확인하세요.',
    question:'제작하려는 영상에도 이 비교 방식을 적용할까요?',
    rows:[['첫 장면','00–03초','수정 1회','수정 2회'],['제품 소개','03–10초','가로 영상 1편','가로 영상과 세로 영상 각 1편'],['마지막 로고','10–15초','음원 사용 3개월','음원 사용 1년']]
  },
  '답장 빈칸 찾기':{
    title:'답장을 보내기 전에 빠진 조건을 찾아보세요',
    lead:'토요일 세 시에 쿠키 열 상자를 찾으러 오는 손님의 문의입니다. 답장에 넣을 내용을 선택하세요.',
    question:'우리 매장의 주문 양식으로 구성해 볼까요?',
    rows:[['픽업 날짜','날짜','날짜 누락','토요일'],['픽업 시각','시각','시각 누락','오후 3시'],['주문 수량','수량','수량 누락','쿠키 10상자']]
  },
  '상황 짝맞춤':{
    title:'이럴 때 어떤 말을 건네면 될까요?',
    lead:'한 사람은 장면을 보고, 다른 사람은 필요한 표현을 떠올립니다. 카드를 열어 서로의 답을 대조하세요.',
    question:'방문객에게 필요한 장면으로 바꿔 볼까요?',
    rows:[['공항 통신사','첫날','휴대폰 연결','유심은 어디서 사요?'],['지하철역','둘째 날','교통카드 잔액 부족','교통카드 어디서 충전해요?'],['강의실 앞','셋째 날','수업 장소 확인','이 수업은 어디서 들어요?']]
  },
  '음성 인계 카드':{
    title:'광고 문구가 바뀌면 무엇을 다시 녹음할까요?',
    lead:'가격 한 줄을 고치는데 기존 음성을 쓸 수 없습니다. 구간을 골라 다음 편집자에게 넘길 내용을 확인하세요.',
    question:'우리 광고의 음성 교체 범위를 정리할까요?',
    rows:[['첫 인사','도입','기존 음성','인사 재녹음'],['새 가격','본문','기존 음성','가격 재녹음'],['가게 이름','마무리','기존 음성','상호 재녹음']]
  }
};
function storyboard(i){
  const stroke='stroke="#143e31" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"';
  const scenes=[
    '<path d="M108 49q-11-9 1-18t0-15m15 30q-8-8 3-14" fill="none"/><path d="M144 64c35-7 23 29-6 25" fill="none"/><path d="M82 58h65q-2 44-32 44T82 58" fill="#fffcf1"/><ellipse cx="114" cy="58" rx="32" ry="7" fill="#7d4834"/><path d="M76 104h84" />',
    '<path d="M79 43h60l-6 66H85Z" fill="#fffcf1"/><path d="M80 62h58l-2 28H83Z" fill="#1d513e"/><path d="M74 43l5-10h60l5 10Z" fill="#fffcf1"/><path d="M115 33l5-20h14" fill="none"/><path d="M101 76l8-7 8 7-8 7Z" fill="#f1dfb4"/><path d="M154 45l12-8m-11 17h15m-16 9 10 7" fill="none"/>',
    '<circle cx="110" cy="65" r="48" fill="#fffcf1"/><ellipse cx="110" cy="65" rx="21" ry="32" fill="#955a39" transform="rotate(32 110 65)"/><path d="M128 38q-26 8-18 27t-18 27M72 66h4m68 0h4" fill="none"/>'
  ];
  return '<svg aria-hidden="true" width="210" height="126" viewBox="0 0 220 130"><g '+stroke+'>'+scenes[i]+'</g></svg>';
}
function behavior(){
  const el=id=>document.getElementById(id);
  const buttons=Array.from(document.querySelectorAll('.choice'));
  function draw(){
    const picked=buttons.filter(b=>b.getAttribute('aria-pressed')==='true');
    el('count').textContent='선택한 항목 '+picked.length+' / '+buttons.length;
    for(const b of buttons){
      const active=picked.includes(b);
      b.querySelector('strong').textContent=active?b.dataset.to:b.dataset.from;
      b.querySelector('small').textContent=active?'선택 취소':'선택하기';
    }
    const memo=buttons.map(b=>b.dataset.field+'  '+b.querySelector('strong').textContent);
    if(document.body.dataset.kind==='답장 빈칸 찾기')memo.push('확인할 항목  '+(buttons.filter(b=>!picked.includes(b)).map(b=>b.dataset.field).join(', ')||'모두 작성했습니다.'));
    if(document.body.dataset.kind==='음성 인계 카드'&&picked.length)memo.push('음성 사용 권한을 확인한 뒤 같은 목소리로 세 구간을 맞춥니다.');
    const when=el('date').value;
    el('memo').value=[el('brief').textContent,...memo,'희망일  '+(when||'협의 필요'),'이 조건으로 가능한 범위와 견적을 부탁드립니다.'].join('\n');
  }
  for(const b of buttons)b.onclick=()=>{b.setAttribute('aria-pressed',String(b.getAttribute('aria-pressed')!=='true'));draw();};
  el('date').oninput=draw;
  el('reset').onclick=()=>{for(const b of buttons)b.setAttribute('aria-pressed','false');el('date').value='';draw();};
  el('select').onclick=()=>{el('memo').focus();el('memo').select();};
  draw();
}
export function preview(d,face=font.면()){
  const c=d.pick;
  const demo=scenes[c.form]||{title:'두 방식의 차이를 직접 비교하세요',lead:c.moment,
    question:'이 방식을 어느 업무에서 먼저 시험해 볼까요?',
    rows:[['첫 접점','01','일반 안내','상황에 맞춘 안내'],['체험','02','예시만 보기','직접 사용하기'],['전달','03','혼자 보기','동료와 비교하기']]};
  const frames=['◒','◍','✳'];
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; font-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>${esc(c.form)} | SYNK</title>
<style>${face}
*{box-sizing:border-box}body{background:#f6f5f0;color:#142822;margin:0;font:16px/1.55 'SUIT Variable',sans-serif;word-break:keep-all;overflow-wrap:anywhere}
main{max-width:1100px;margin:auto;padding:24px clamp(16px,4vw,48px) 54px}header,.bar{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
header{border-bottom:1px solid #bdc6be;padding-bottom:16px;font-size:14px}header b{font-size:23px;letter-spacing:-1px}
h1{margin:40px 0 10px;font-size:clamp(28px,4.1vw,46px);letter-spacing:-.05em;line-height:1.22}
h2{font-size:23px;line-height:1.35;margin:0 0 12px}p{margin:0 0 20px;color:#495e55}button,input,textarea{font:inherit;color:inherit}
button{cursor:pointer;background:white;border:1px solid #afbeb6;padding:7px 14px;border-radius:8px;font-weight:700}
button:focus-visible,input:focus-visible,textarea:focus-visible{outline:3px solid #317cfb;outline-offset:3px}
.grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px;margin-top:13px}
.choice{display:flex;flex-direction:column;align-items:stretch;text-align:left;padding:12px;gap:8px;border-radius:16px}
.scene{position:relative;display:grid;place-items:center;overflow:hidden;border-radius:10px;background:#cde4d5;min-height:138px}
.choice:nth-child(2) .scene{background:#f1dfb4}.choice:nth-child(3) .scene{background:#e4dff3}
.scene i{font:86px/1 Georgia,serif;transform:rotate(-17deg);color:#174738}
.scene span{position:absolute;left:10px;top:8px;background:#ffffffcf;padding:3px 8px;border-radius:5px;font-size:13px}
.scene svg{max-width:100%}.scene em{max-width:calc(100% - 18px);display:none;position:absolute;right:9px;bottom:9px;color:#fff;background:#a4321f;border-radius:6px;font:700 14px/1.2 'SUIT Variable',sans-serif;padding:6px 9px}
.choice[aria-pressed=true]{border-color:#a4321f;box-shadow:inset 0 0 0 1px #a4321f}
.choice[aria-pressed=true] em{display:block}.choice[aria-pressed=true] strong{color:#a4321f}
small{margin-top:auto;color:#51665d}strong{font-size:20px}section{margin-top:30px;border-top:1px solid #bdc6be;padding-top:24px;display:grid;grid-template-columns:1fr 1.12fr;gap:24px}
textarea,input{background:white;border:1px solid #afbeb6;padding:11px;border-radius:8px;max-width:100%}textarea{width:100%;display:block;margin-bottom:12px;resize:vertical}
#select{background:#143e31;color:white;border:0;padding:10px 18px}
details{margin-top:24px}summary{cursor:pointer;font-weight:700}pre{white-space:pre-wrap;overflow-wrap:anywhere;font:inherit}
@media(max-width:670px){.grid,section{grid-template-columns:1fr}.scene{min-height:96px}.scene i{font-size:60px}.choice{gap:4px}h1{margin-top:26px}}
</style></head><body data-kind="${esc(c.form)}"><main>
<header><b>SYNK</b><span>${esc(c.product)} / 내부 시연 &nbsp; ${d.day}</span></header>
<h1>${esc(demo.title)}</h1><p>${esc(demo.lead)}</p>
<div class="bar"><b id="count" aria-live="polite"></b><button id="reset">처음으로</button></div>
<div class="grid">${demo.rows.map(([name,time,from,to],i)=>`<button class="choice" aria-pressed="${i===1}" data-field="${esc(name)}" data-from="${esc(from)}" data-to="${esc(to)}">
<span class="scene">${c.form==='콘티 변경 비교'?storyboard(i):'<i aria-hidden="true">'+frames[i]+'</i>'}<span>${esc(time)}</span><em>${esc(to)}</em></span><span>${esc(name)} / ${esc(from)}</span><strong></strong><small></small></button>`).join('')}</div>
<section><div><h2>${esc(demo.question)}</h2><p>조건을 바꾸면 문의 메모가 갱신됩니다. 이 파일에서는 저장하거나 전송하지 않습니다.</p><label>희망일 &nbsp;<input id="date" type="date"></label></div>
<div><b id="brief">${esc(c.form)} 문의 준비</b><textarea aria-labelledby="brief" id="memo" rows="7" readonly></textarea><button id="select">메모 전체 선택</button></div></section>
<details><summary>실험 의도와 중단 기준 보기</summary><pre>${esc(d.raw)}</pre></details>
</main><script>(${behavior.toString()})();</script></body></html>`;
}
