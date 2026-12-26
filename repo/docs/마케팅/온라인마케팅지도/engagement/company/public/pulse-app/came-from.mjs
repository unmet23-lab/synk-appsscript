// 어느 광고나 글을 보고 오셨는지(12-25): 우리 주소에 붙인 from 값 하나(예: ig-ad-pulse-reels). 의뢰서를 보낼 때 함께 가고 담당자만 본다.
// 앱이 켜지며 주소를 지우기 전에 읽어야 해서, 이 모듈을 가져오는 순간 읽어 이 창에만 적어 둔다(창을 닫으면 사라진다). 이름 꼴이 아니면 버린다.
const KEY='synk-pulse-came-from',NAME=/^[a-z0-9][a-z0-9_-]{1,59}$/i;
const clean=value=>typeof value==='string'&&NAME.test(value)?value.toLowerCase():'';
const kept=()=>{try{return clean(sessionStorage.getItem(KEY)||'');}catch{return '';}};
let from=clean(typeof location==='undefined'?'':new URLSearchParams(location.search).get('from')||'');
if(from){try{sessionStorage.setItem(KEY,from);}catch{}}else from=kept();
export const cameFrom=()=>from;
