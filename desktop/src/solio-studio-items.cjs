'use strict';

// 손님이 적은 글에서 가격표의 상품을 찾는다(2026-12-25). 손님은 이름을 그대로 적지 않는다. 「딸기 케이크 1호」를 「딸기 1호」라고, 「딸기 1호」를 「딸기 케이크 1호」라고,
// 「레터링 케이크 1호(15cm)」를 「레터링 1호」라고 한다. 이름을 낱말로 나누고, 「케이크」와 그 가게의 모든 상품에 붙는 낱말은 있어도 없어도 되는 말로 본다.
// 나머지 낱말이 이름의 차례대로 이어져 있으면 그 상품이다(item). 떨어져 있거나, 다른 상품의 낱말이 함께 있거나, 한 낱말로 줄여 불렀으면 확인을 받을 짐작이다(maybe).
// 둘 이상으로 읽히면 고르지 않는다(many)
const plain=s=>s.normalize('NFKC').toLowerCase().replace(/케[익잌잇]/g,'케이크').replace(/(?<=\d),(?=\d{3}(?!\d))/g,'');
const flat=s=>plain(s).replace(/\s/g,'');
const PART=/\d+(?:[.x×*]\d+)*(?:(?:개|구|매|장|병|봉|팩|알|조각)입|호|인분|인용|인|장|구|개월|개|종|부|입|단|분|시간|회|컷|매|병|봉지|봉|팩|판|박스|상자|세트|묶음|조각|송이|다발|벌|켤레|권|잔|캔|통|포기|포|알|마리|줄|cm|mm|ml|kg|g|l|p)?(?![a-z])|\d+[a-z]+|[a-z]+\d*|[가-힣]+/g;
// 단위 낱말 하나로 된 이름은 적힌 그대로일 때만 본다
const UNIT=/^(?:개|건|판|세트|장|명)$/;
const SIZE=/^(?:\d.*|특대|[대중소]형?|x?[sml])$/;
// 이름 바로 뒤에 붙는 말. 「초코칩」의 초코나 「딸기잼」의 딸기는 그 상품이 아니다
const TAIL='맛|으?로|(?:은|는|이|가|을|를|도|만|의|와|과|이?랑|하고|이?나|에|이?요|이?[구고]|짜리|사이즈|크기)(?![가-힣])';
// 한 낱말로 줄여 부른 이름(「초코 하나요」)은 뒤에 수나 주문하는 말이 올 때만 그 상품으로 본다. 「초코 쿠키 하나요」의 초코는 다른 물건이다
const NEXT=/^(?:맛|으?로|은|는|이|가|을|를|도|만|이?요)?\s*(?:$|[^\s가-힣a-z]|하나|둘|셋|넷|(?:한|두|세|네|다섯|여섯|일곱|여덟|아홉|열)(?!\s*(?:번|달|주|시))|중(?:에|\s)|가운데|주문|예약|부탁|문의|가능|얼마|가격|견적|픽업|포장|있|되|될|돼|주세|주실|할게|할께|할까|할려|하려|바[꾸꿀꿔]|변경|추가)/;

// 상품 둘을 잇는 말과 그 사이의 수: 「딸기랑 초코 1호」, 「초코 1호 하나랑 딸기 하나요」
const LINK='(?:이?랑|하고|와|과|이?나|및|그리고|또는|,|/)\\s{0,3}',SOME='(?:\\s{0,2}(?:하나|둘|셋|(?:한|두|세|\\d{1,2})\\s?개)(?:씩|요)?)?';

// exact는 이름이 그대로 적힌 상품이고 rest는 그 이름을 표시로 바꾼 글이다
function choose(rows,said,{exact=[],rest=said}={}){
  const text=plain(rest),whole=plain(said),names=rows.map(row=>plain(row.item));
  const every=names.length>1?(names[0].match(/[가-힣]{2,}/g)||[]).filter(w=>names.every(n=>n.includes(w))):[],extra=[...new Set([...(names.some(n=>/케이크|\d\s*호/.test(n))?['케이크']:[]),...every])],any=extra.join('|')||'케이크(?!.)';
  const cut=w=>extra.includes(w)?'':w.replace(/케이크$/,'');
  const regex=w=>/^\d/.test(w)?'(?<![\\d.,:/])'+w.replace(/[.*]/g,'\\$&').replace(/(\d)(?=[^\d\\.x×*])/,'$1\\s*')+(/[a-z]$/.test(w)?'(?![a-z\\d])':'(?!\\d)'):
    /^[a-z]/.test(w)?`(?<![a-z\\d])${w}(?![a-z\\d])`:`(?<![가-힣a-z])${w}(?=$|[^가-힣a-z]|${any}|${TAIL})`;
  const gap=`(?:[\\s()\\[\\]/:,\\-]|맛|사이즈|크기|${any}|(?:으?로|은|는|이|가|을|를|요)(?=[\\s\\d])){0,8}`;
  // 가격표에 적힌 차례(「마카롱 10구 세트」)로도, 크기를 뒤나 앞에 두고도(「1호 딸기 케이크」) 찾는다. 크기를 앞에 둔 말은 쉼표나 줄이 끼면 다른 물건의 크기일 수 있어 바로 이어진 것만 본다
  const tight=`(?:[ \\t]|짜리|사이즈|크기|으?로|${any}){0,6}`,phrases=g=>[...new Set([g.need.map(regex).join(gap),...(g.size&&g.name.length?[[...g.name,g.size].map(regex).join(gap),[g.size,...g.name].map(regex).join(tight)]:[])])];
  const skip=new RegExp(`^(?:\\s{0,3}(?:${any}|맛))+`),next=at=>NEXT.test(text.slice(at,at+30).replace(skip,''));
  const memo=new Map(),seen=w=>{if(!memo.has(w))memo.set(w,new RegExp(regex(w)).test(text));return memo.get(w);};
  // 크기를 두 가지로 적은 이름(「1호(15cm)」)은 앞의 것만 있으면 된다
  const goods=rows.map((row,i)=>{const parts=(names[i].match(PART)||[]).map(cut).filter(Boolean),size=parts.find(w=>SIZE.test(w));
    return {row,parts,need:parts.filter(w=>!SIZE.test(w)||w===size),name:parts.filter(w=>!SIZE.test(w)),size};}).filter(g=>g.need.length&&!UNIT.test(flat(g.row.item)));
  // 「2호 말고 1호로」의 2호는 이제 시키지 않는 말이다
  const not=new Set(goods.flatMap(g=>g.need).filter(w=>new RegExp(regex(w)+`(?:\\s|${any}){0,4}(?:으?로)?\\s{0,3}(?:말고|아니고|아니라|대신)`).test(whole)));
  // 상품을 고쳐 말한 글(「딸기 1호 말고 초코 2호로」)은 그 말 뒤에 적은 상품을 먼저 본다. 뒤에 「2호로」뿐이면 아래에서 앞의 낱말과 함께 찾는다
  const turned=not.size?/^.*(?:말고|아니고|아니라|대신)(.*)$/s.exec(whole):null,last=turned&&choose(rows,turned[1]);
  if(last&&(last.many||last.item||last.maybe))return {item:null,maybe:last.item||last.maybe,many:last.many};
  const live=goods.filter(g=>!g.need.some(w=>not.has(w)));
  const spans=live.filter(g=>g.need.every(seen)).flatMap(g=>phrases(g).flatMap(p=>[...text.matchAll(new RegExp(p,'g'))].slice(0,40)).map(m=>({g,at:m.index,end:m.index+m[0].length})))
    .filter(s=>s.g.need.length>1||next(s.end));
  // 이름이 이름을 품으면(초코, 화이트 초코) 긴 이름만 남긴다
  const near=new Set(spans.filter(s=>!spans.some(o=>o.g!==s.g&&o.at<=s.at&&o.end>=s.end&&o.end-o.at>s.end-s.at)).map(s=>s.g.row));
  const found=[...new Set([...exact.filter(row=>!goods.some(g=>g.row===row&&g.need.some(w=>not.has(w)))),...near])];
  if(found.length>1)return {item:null,maybe:null,many:true};
  if(found.length){
    const [row]=found,own=goods.find(g=>g.row===row),mine=own?.parts||[];
    // 다른 상품의 이름을 이어 말했으면 둘을 시킨 것이다. 뒤에 이은 것은 수나 주문하는 말이 붙었을 때만 본다(「딸기 1호랑 초코 소스 추가요」는 하나다)
    const words=own?[...new Set(goods.flatMap(g=>g.name))].filter(w=>w.length>1&&!mine.includes(w)&&seen(w)):[],me=own&&`(?:${[...phrases(own),'[\\uE010-\\uE0FF]'].join('|')})`,link=`(?:\\s|맛|${any}){0,4}${LINK}`;
    if(words.some(w=>new RegExp(regex(w)+link+me).test(text)||[...text.matchAll(new RegExp(me+SOME+link+regex(w),'g'))].slice(0,10).some(m=>next(m.index+m[0].length))))return {item:null,maybe:null,many:true};
    // 다른 상품의 낱말(「초코도 하나요」, 「2호는 얼마예요」)이 함께 있거나, 낱말이 더 있을 뿐 똑같이 읽히는 상품(딸기 타르트 1호)이 있으면 확인을 받는다
    const others=goods.some(g=>g!==own&&g.need.some(w=>w.length>1&&!mine.includes(w)&&seen(w))),rival=!exact.length&&goods.some(g=>g!==own&&own.need.every(w=>g.parts.includes(w)));
    const sure=!not.size&&!others&&!rival&&(exact.length>0||own.need.length>1||flat(whole).replace(/맛(?=케이크)/g,'').includes(flat(row.item)));
    return {item:sure?row:null,maybe:sure?null:row,many:false};
  }
  // 떨어져 있는 낱말은 이름을 표시로 바꾸지 않은 글에서 찾는다(「딸기 케이크 1호 말고 2호로」): 「제일 큰 3호로 생크림 하나요」. 이름의 낱말이 하나는 있어야 하고, 크기가 여럿인 상품이면 크기도 있어야 한다
  const loose=live.map(g=>({g,on:g.need.filter(w=>new RegExp(regex(w)).test(whole))})).filter(({g,on})=>g.name.some(w=>on.includes(w))&&(!g.size||on.includes(g.size))&&on.length>1);
  const best=loose.filter(a=>!loose.some(b=>b!==a&&b.on.length>a.on.length&&a.on.every(w=>b.on.includes(w))));
  return {item:null,maybe:best.length===1?best[0].g.row:null,many:best.length>1};
}

module.exports={choose,plain,flat};
