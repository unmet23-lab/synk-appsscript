'use strict';

// 손님이 적은 글에서 가격표의 상품을 찾는다(2026-12-25). 손님은 이름을 그대로 적지 않는다. 「딸기 케이크 1호」를 「딸기 1호」라고, 「딸기 1호」를 「딸기 케이크 1호」라고,
// 「레터링 케이크 1호(15cm)」를 「레터링 1호」라고 한다. 이름을 낱말로 나누고, 「케이크」와 그 가게의 모든 상품에 붙는 낱말은 있어도 없어도 되는 말로 본다.
// 나머지 낱말이 이름의 차례대로 이어져 있으면 그 상품이다(item). 떨어져 있거나, 다른 상품의 낱말이 함께 있거나, 한 낱말로 줄여 불렀으면 확인을 받을 짐작이다(maybe).
// 둘 이상으로 읽히면 고르지 않는다(many). 글에 적힌 이름이 상품보다 긴지(「화이트 초코 1호」)는 이름을 읽는 화면(solio-ask-read.mjs)이 마지막으로 견준다
const {unknown,PAST,BREAK}=require('./solio-studio-counts.cjs');
const plain=s=>s.normalize('NFKC').toLowerCase().replace(/케[익잌잇]/g,'케이크').replace(/(?<=\d),(?=\d{3}(?!\d))/g,'').replace(/\d+\s*호(?=점|선)/g,' ')
  .replace(/(?<=\d)\s*(?:킬로(?:그램)?|키로(?:그램)?)/g,'kg').replace(/(?<=\d)\s*센[치티](?:미터)?/g,'cm').replace(/(?<=\d)\s*미터/g,'m');
const flat=s=>plain(s).replace(/\s/g,'');
// 세는 말로도 쓰는 단위. 「쿠키 세트 10개 주세요」의 10개는 수라서, 고른 상품의 크기와 단위가 같을 때만(「명함 200장 500장」) 다른 상품의 크기로 본다
const COUNTER='인분|장|개(?!월)|부|컷|매|병|봉지|봉|팩|판|박스|상자|세트|묶음|조각|송이|다발|벌|켤레|권|잔|캔|통|포기|알|마리',COUNTED=new RegExp(`^(\\d*)(${COUNTER})$`),unitOf=w=>COUNTED.exec(w)?.[1]&&COUNTED.exec(w)[2];
const PART=new RegExp(`\\d+(?:[.x×*]\\d+)*(?:(?:개|구|매|장|병|봉|팩|알|조각)입|호|${COUNTER}|인용|인|구|개월|종|입|단|분|시간|회|포|줄|cm|mm|ml|kg|g|l|p)?(?![a-z])|\\d+[a-z]+|[a-z]+\\d*|[가-힣]+`,'g');
// 단위 낱말 하나로 된 이름은 적힌 그대로일 때만 본다
const UNIT=/^(?:개|건|판|세트|장|명)$/;
const SIZE=/^(?:\d.*|특대|[대중소]형?|[상하특초고남여]|x?[sml])$/;
// 이름 바로 뒤에 붙는 말. 「초코칩」의 초코나 「딸기잼」의 딸기는 그 상품이 아니다
const TAIL='맛|으?로|(?:은|는|이|가|을|를|도|만|의|와|과|이?랑|하고|이?나|에|이?요|이?[구고]|짜리|사이즈|크기)(?![가-힣])';
// 등급이 한 글자인 이름(대 중 소, 상 중 하, 특, 초 중 고, 남 여)은 정해진 꼴로 부를 때만 그 상품이다. 「중」은 중짜, 중형, 중간 사이즈, 중등으로도 부른다.
// 「족발 중에 뭐가 잘 나가요」, 「족발 대량 주문」, 「과일바구니 하나요」, 「갈비탕 특히 맵게」, 「커트 남편이」는 그 등급이 아니다
const ONE=/(?:^|[^가-힣])[대중소상하특초고남여]$/,GRADE=/^(?:[대중소]형?|[상하특초고남여])$/;
const SOLO='(?:(?<=[초중고])(?:등|학(?=[생교]))|(?<=[남여])[자성](?!\\s?(?:친구|아이|애|아기))|(?:(?<=[대중소])[형품자짜]|(?<=중)간(?!\\s?(?:부분|쯤|지점|자리))|(?<=[상중하특])급)?(?=(?:[자짜]리|\\s?(?:사이즈|크기))?(?:은|는|이|가|을|를|도|만|이?랑|하고|으?로)?(?:이?요|(?<!중)(?:인데요?|이고요?|이에요|예요|입니다))?(?![가-힣a-z])|하나))';
// 한 낱말로 줄여 부른 이름(「초코 하나요」)은 뒤에 수나 주문하는 말이 올 때만 그 상품으로 본다. 「초코 쿠키 하나요」의 초코는 다른 물건이다
const NEXT=/^(?:맛|으?로|은|는|이|가|을|를|도|만|이?요)?\s*(?:$|[^\s가-힣a-z]|하나|둘|셋|넷|(?:한|두|세|네|다섯|여섯|일곱|여덟|아홉|열)(?!\s*(?:번|달|주(?![문세시실])|시))|중(?:에|\s)|가운데|주문|예약|부탁|문의|가능|얼마|가격|견적|픽업|포장|있|되|될|돼|주세|주실|할게|할께|할까|할려|하려|바[꾸꿀꿔]|변경|추가)/;

// 상품 둘을 잇는 말과 그 사이의 수: 「딸기랑 초코 1호」, 「초코 1호 하나랑 딸기 하나요」, 「티셔츠 30장이랑 에코백 30개」
const LINK='(?:이?랑|하고|와|과|이?나|및|그리고|또는|혹은|아니면|,|/)\\s{0,3}',ONCE='\\s{0,2}(?:하나|둘|셋|(?:한|두|세|네|\\d{1,4})\\s?[가-힣]{1,3}?)(?:씩|요)?',SOME=`(?:${ONCE})?`,LINKED=new RegExp(LINK+'$');
// 같은 상품의 두 크기를 함께 시키거나(「1호 하나 주시고 2호도 하나」, 「1호: 1개, 2호: 2개」) 값을 함께 물은 말(「1호는 얼마고 2호는 얼마예요」)
const AMID='(?:[\\s:(),./x×?]|도|은|는|으?로|이?요|주시고|주고|더){0,6}',TWIN=w=>[`(?:하나|둘|셋|(?:한|두|세|네|\\d{1,4})\\s?(?!인분)(?:${COUNTER}|건|줄|접시|그릇)|(?<=[x×]\\s?)\\d{1,3})(?:씩|요)?`,'(?:얼마|가격)[가-힣]{0,3}'].map((x,i)=>AMID+x+AMID+w+AMID+(i?`(?:${x}|요)`:x)).join('|');
const BOTH=/둘\s?다|각각|하나씩|한\s?(?:개|세트)씩|두\s?(?:개|가지|과목|종류)\s?(?:다|모두)/;
// 가격표에 없는 물건을 이은 말(「젤네일이랑 케어 같이요」, 「마들렌이랑 딸기 1호요」). 「커트하고 싶어요」나 「친구랑 커트」는 아니다
const MORE='(?:이?랑|하고|와|과|및)\\s{1,3}(?!싶|있|계[시신]|나서|나면|왔|갔|와서|가서|같은|똑같|관련|상관)(?:[가-힣]{2,}|[떡빵꽃책옷술김컵잼초](?![가-힣]))';
// 「100장짜리 두 세트(총 200장)」의 200장은 합친 수다
const TOTAL=/(?:총|합|합계|합쳐서?|합이|모두|전부|전체|해서|도합)[은는]?\s{0,2}$/;
// 지난 일이나 마다한 것으로 말한 문장(「지난번 전단지 잘 받았어요」, 「전단지 보고 연락드려요」, 「전단지 말고」)
const GONE=/저번|지난|작년|예전|전에|다음에|말구|대신|보고|소개|단골|던|(?:받|찍|뽑)은|만든|맡긴|올리신|올린|찾아간/;

// 호수만 말한 글(「2호 하나요」)의 호수 앞에 와도 되는 말: 글의 처음, 문장의 끝, 때와 인사. 끝 글자만 보면 「화분 2호」가 「30분」으로, 「휘낭시에 2호」가 「3시에」로 읽힌다
const ENDS='세|어|아|해|[이니]에|예|네|까|데|고|거|구|게|께|죠|지|나|래|려|줘|돼|되|와|워';
const BARE=new RegExp(`(?:^|\\d|(?:니|었|았|했|겠)다|(?:${ENDS})요|[죠까]|[인는은던]데|(?:이|거)라|려고|[장생]님|(?:(?:\\d\\s?|요|생|내|당|평|휴)일|(?:\\d|혹|다|[한두세네섯섭덟홉열])\\s?시|\\d\\s?분|시\\s?반|날|모레|오늘|주말|아침|점심|저녁|오전|오후|이번(?:\\s?주)?|다음\\s?주)에?|(?:저|저희|이번에|크기|사이즈|호수)(?:는|은)|(?:^|[^가-힣])(?:저|저희|그냥|그럼|일단|우선|기본|(?:제일|가장)\\s?(?:작은|큰)|(?:걸|거|것으)로))$`);
// 맛이나 종류를 골라 말한 꼴(「초코맛」, 「초코로요」, 「초코요」). 받는 방법과 내는 방법, 수와 때는 고른 말이 아니다
const PICKED=new RegExp(`맛(?![있나])|(?:^|[^가-힣])(?!(?:이?걸|이?거|그걸|그거|이대|그대|바|따|주|서|새|전화|문자|카톡|카드|현금|계좌|이체|택배|퀵|픽업|배달|배송|방문|시간|날짜|이름|개)으?로)[가-힣]+(?<!호|사이즈|크기|\\d\\s?[시분일])으?로(?=요|\\s|$|[^가-힣])|[가-힣](?<!${ENDS}|\\d\\s?[가-힣]|[개호씩])요(?![가-힣])`);

function choose(rows,said,{exact=[]}={}){
  const text=plain(said),names=rows.map(row=>plain(row.item));
  const every=names.length>1?(names[0].match(/[가-힣]{2,}/g)||[]).filter(w=>names.every(n=>n.includes(w))):[],extra=[...new Set([...(names.some(n=>/케이크|\d\s*호/.test(n))?['케이크']:[]),...every])],any=extra.join('|')||'케이크(?!.)';
  const cut=w=>extra.includes(w)?'':w.replace(/케이크$/,'');
  const regex=w=>/^\d/.test(w)?'(?<!\\d|\\d[.,:/])'+w.replace(/[.*]/g,'\\$&').replace(/(\d)(?=[^\d\\.x×*])/,'$1\\s*')+(/[a-z]$/.test(w)?'(?![a-z\\d])':'(?!\\d)'):
    /^[a-z]/.test(w)?`(?<![a-z\\d])${w}(?![a-z\\d])`:`(?<![가-힣a-z])${w.replace(/^([대중소])형$/,'$1')}${GRADE.test(w)?SOLO:`(?=$|[^가-힣a-z]|${any}|${TAIL})`}`;
  const gap=`(?:[\\s()\\[\\]/:,\\-]|맛|사이즈|크기|${any}|(?:으?로|은|는|이|가|을|를|요)(?=[\\s\\d])){0,8}`;
  // 가격표에 적힌 차례(「마카롱 10구 세트」)로도, 크기를 뒤나 앞에 두고도(「1호 딸기 케이크」) 찾는다. 크기를 앞에 둔 말은 쉼표나 줄이 끼면 다른 물건의 크기일 수 있어 바로 이어진 것만 본다
  const tight=`(?:[ \\t]|짜리|사이즈|크기|으?로|${any}){0,6}`,phrases=g=>[...new Set([g.need.map(regex).join(gap),...(g.size&&g.name.length?[[...g.name,...g.sizes].map(regex).join(gap),[...g.sizes,...g.name].map(regex).join(tight)]:[]),...(g.sizes.length>1?[[...g.name,...[...g.sizes].reverse()].map(regex).join(gap)]:[])])];
  const letters=row=>[...flat(row.item)].map(c=>c.replace(/[^\p{L}\p{N}]/u,'\\$&')).join('\\s*')+(ONE.test(plain(row.item))?SOLO:'');
  const skip=new RegExp(`^(?:\\s{0,3}(?:${any}|맛))+`),next=at=>NEXT.test(text.slice(at,at+30).replace(skip,''));
  const all=(source,at=()=>true)=>[...text.matchAll(new RegExp(source,'g'))].slice(0,40).filter(at),memo=new Map(),seen=w=>{if(!memo.has(w))memo.set(w,new RegExp(regex(w)).test(text));return memo.get(w);};
  const summed=at=>TOTAL.test(text.slice(Math.max(0,at-8),at));
  // 괄호에 덧붙인 크기(「1호(15cm)」)와 「1호 15cm」의 cm는 같은 크기의 다른 표기라 없어도 된다. 「5cm 100장」의 100장은 따로 파는 규격이라 있어야 한다.
  // 괄호에 덧붙인 말(「커트(샴푸 포함)」)은 빼고 불러도 그 상품으로 짐작한다(short). 빼면 다른 상품과 같아지는 이름은 그러지 않는다
  const goods=rows.flatMap((row,i)=>{
    const parts=[...names[i].matchAll(PART)].map(m=>({w:cut(m[0]),in:(names[i].slice(0,m.index).match(/[(\[]/g)||[]).length>(names[i].slice(0,m.index).match(/[)\]]/g)||[]).length})).filter(p=>p.w);
    const size=(parts.find(p=>SIZE.test(p.w)&&!p.in)||parts.find(p=>SIZE.test(p.w)))?.w,spare=p=>SIZE.test(p.w)&&p.w!==size&&(p.in||(/호$/.test(size)&&/^\d.*(?:cm|인분|인용|인)$/.test(p.w)));
    const make=(list,short)=>({row,short,size,parts:list.map(p=>p.w),need:list.filter(p=>!spare(p)).map(p=>p.w),name:list.filter(p=>!SIZE.test(p.w)).map(p=>p.w),sizes:list.filter(p=>SIZE.test(p.w)&&!spare(p)).map(p=>p.w)});
    const out=parts.filter(p=>!p.in);
    return UNIT.test(flat(row.item))?[]:[make(parts,false),...(out.length&&out.length<parts.length&&out.some(p=>!SIZE.test(p.w))?[make(out,true)]:[])];
  }).filter(g=>g.need.length).filter((g,_,list)=>!g.short||!list.some(o=>o.row!==g.row&&g.need.every(w=>o.parts.includes(w))));
  // 상품의 규격과 다른 수를 같은 단위로 말했으면(「스티커 5cm 200장」과 100장) 그 상품이 아니다
  const clash=g=>goods.find(o=>o.row===g.row&&!o.short).parts.some(w=>/^\d+[가-힣a-z]/.test(w)&&!seen(w)&&all('(?<![\\d.,])\\d+\\s*'+w.replace(/^[\d.x×*]+/,'')+'(?![입월분용a-z])').length>0);
  // 「2호 말고 1호로」와 「1호보다 큰 걸로」의 앞에 적은 크기는 시키지 않는 말이다
  const not=new Set(goods.flatMap(g=>g.need).filter(w=>new RegExp(regex(w)+`(?:\\s|${any}){0,4}(?:으?로)?\\s{0,3}(?:말고|아니고|아니라|대신|보다)`).test(text)));
  // 상품을 고쳐 말한 글(「딸기 1호 말고 초코 2호로」)은 그 말 뒤에 적은 상품을 먼저 본다. 뒤에 「2호로」뿐이면 아래에서 앞의 낱말과 함께 찾는다
  const turned=not.size?/^.*(?:말고|아니고|아니라|대신)(.*)$/s.exec(text):null,last=turned&&choose(rows,turned[1]);
  if(last&&(last.many||last.item||last.maybe))return {item:null,maybe:last.item||last.maybe,many:last.many};
  const live=goods.filter(g=>!g.need.some(w=>not.has(w)));
  // 글에서 상품으로 읽히는 자리. 이름이 그대로 적힌 자리(as)와 낱말이 이어진 자리를 함께 놓고 견준다
  const spot=(g,source,as)=>all(source).map(m=>({g,as,at:m.index,end:m.index+m[0].length}));
  const spots=[...exact.filter(row=>!goods.some(g=>g.row===row&&g.need.some(w=>not.has(w)))).flatMap(row=>spot(goods.find(g=>g.row===row&&!g.short)||{row,parts:[],need:[],name:[]},letters(row),true)),
    ...live.filter(g=>g.need.every(seen)&&!(g.short&&clash(g))).flatMap(g=>phrases(g).flatMap(p=>spot(g,p,false))).filter(s=>s.g.need.length>1||next(s.end))];
  // 겹친 자리에서는 낱말을 더 많이 맞힌 상품이 이긴다(「화이트 초코 1호」와 「초코 1호」). 그다음은 긴 자리, 그대로 적힌 이름 차례다
  // 낱말이 더 많은 상품이 먼저다. 짧은 이름이 그대로 적혔고 긴 이름에만 있는 말(「1호(15cm, 2~3인)」의 15cm)이 글에 없으면 그러지 않는다
  const more=(a,b)=>a.g.parts.length>b.g.parts.length&&b.g.parts.every(w=>a.g.parts.includes(w))&&!(b.as&&!a.as&&!a.g.parts.some(w=>!b.g.parts.includes(w)&&seen(w)));
  const beats=(o,s)=>o.g.row!==s.g.row&&o.at<s.end&&o.end>s.at&&(more(o,s)||(!more(s,o)&&o.at<=s.at&&o.end>=s.end&&(o.end-o.at>s.end-s.at||(o.as&&!s.as))));
  const kept=spots.filter(s=>!spots.some(o=>beats(o,s)));
  // 이름 없이 크기만 말한 것(「명함 100장이랑 200장」의 200장)은 이어 말했거나 수가 붙었을 때만 또 하나의 상품이다
  const only=s=>!s.as&&!s.g.name.length,named=kept.some(s=>!only(s)),also=s=>!summed(s.at)&&(LINKED.test(text.slice(Math.max(0,s.at-6),s.at))||/^(?:도(?![가-힣])|이?랑|하고|\s{0,2}(?:하나|둘|셋|(?:한|두|세|\d{1,2})\s?(?:개|세트|묶음|건)))/.test(text.slice(s.end,s.end+8)));
  const found=[...new Set(kept.filter(s=>!named||!only(s)||also(s)).map(s=>s.g.row))];
  if(found.length>1)return {item:null,maybe:null,many:true};
  if(found.length){
    const [row]=found,mySpots=kept.filter(s=>s.g.row===row),own=(mySpots.find(s=>!s.g.short)||mySpots[0]).g,mine=goods.find(g=>g.row===row&&!g.short)?.parts||[],as=mySpots.some(s=>s.as);
    // 다른 상품의 이름이나 크기를 이어 말했으면 둘을 시킨 것이다. 뒤에 이은 것은 수나 주문하는 말이 붙었을 때만 본다(「딸기 1호랑 초코 소스 추가요」는 하나다)
    const told=w=>!unitOf(w)||mine.some(m=>unitOf(m)===unitOf(w)),heard=w=>!mine.includes(w)&&seen(w)&&told(w)&&all(regex(w),m=>!summed(m.index)&&!(COUNTED.test(w)&&/[\d한두세네]\s?$/.test(text.slice(Math.max(0,m.index-2),m.index)))).length>0;
    const kin=key=>[...new Set(goods.flatMap(g=>g[key]))].filter(heard),words=kin('name'),me=`(?:${[...goods.filter(g=>g.row===row).flatMap(phrases),letters(row)].join('|')})`,pad=`(?:\\s|맛|${any}){0,4}`;
    // 같은 상품의 다른 크기: 가격표에 적힌 것과, 가격표에 없어도 같은 단위로 말한 것. 「마카롱 10개 2개요」의 2개는 수다
    const kinds=[...new Set([...goods.filter(g=>g.row!==row&&g.name.every(w=>mine.includes(w))).flatMap(g=>g.sizes).filter(w=>/\D/.test(w)),...mine.filter(seen).flatMap(w=>{const u=/^\d[\d.]*(\D+)$/.exec(w)?.[1];return u?all(`(?<!\\d|\\d[.,:/])\\d{${unitOf(w)?2:1},5}\\s*${u}(?![가-힣a-z]?씩)`).map(m=>m[0].replace(/\s/g,'')):[];})])].filter(heard),after=source=>new RegExp(me+`(?:${source})`).test(text);
    const named=[...words,...kin('sizes')],linked=w=>all(me+SOME+pad+LINK+regex(w)).slice(0,10).some(m=>next(m.index+m[0].length));
    if(named.some(w=>new RegExp(regex(w)+pad+SOME+pad+LINK+me).test(text)||linked(w))||kinds.some(linked)||(words.some(w=>w.length>1)&&BOTH.test(text))||
      // 잇는 말 없이 수를 붙여 이어 말하거나(「1호 하나 2호 하나요」) 크기 둘을 나란히 적은(「1호 2호 얼마예요」) 글도 둘이다
      words.some(w=>after(ONCE+pad+regex(w)+pad+ONCE))||kinds.some(w=>after('\\s{1,2}'+regex(w)+'|'+TWIN(regex(w)))))return {item:null,maybe:null,many:true};
    // 다른 상품의 낱말(「초코도 하나요」, 「2호는 얼마예요」)이 함께 있거나, 가격표에 없는 물건을 이어 말했거나, 낱말이 더 있을 뿐 똑같이 읽히는 상품(딸기 타르트 1호)이 있으면 확인을 받는다
    const others=goods.some(g=>g.row!==row&&g.need.some(w=>w.length>1&&heard(w)))||new RegExp(me+SOME+pad+MORE).test(text),rival=!as&&goods.some(g=>g.row!==row&&own.need.every(w=>g.parts.includes(w)));
    // 모든 상품에 붙는 이름(「전단지」)을 빼고 부른 글에 모르는 말이 함께 있으면(「명함 4,000장 단면」, 「4,000장 단면 명함이요」) 다른 물건일 수 있어 확인을 받는다. 앞 두 글자로 줄여 부른 것(「전단」)은 그 이름이다.
    // 규격에 이어 적지 않고 지난 일로만 말한 이름(「지난번 전단지 잘 받았어요. 이번엔 명함 4,000장 단면이요」)은 이번에 시키는 물건의 이름이 아니다
    const called=w=>{const name=w.slice(0,2);return mySpots.some(s=>text.slice(s.at,s.end).includes(name)||new RegExp(name+'[가-힣]{0,2}\\s*$').test(text.slice(0,s.at))||new RegExp('^\\s*'+name).test(text.slice(s.end)))||text.split(BREAK).some(part=>part.includes(name)&&!GONE.test(part)&&!PAST.test(part.replace(/[가-힣]으면/g,'')));};
    const left=()=>mySpots.reduce((t,s)=>t.slice(0,s.at)+' '.repeat(s.end-s.at)+t.slice(s.end),text).replace(new RegExp(any,'g'),' '),stray=every.some(w=>w!=='케이크'&&!called(w))&&unknown(left());
    const sure=!not.size&&!others&&!rival&&!stray&&!own.short&&(as||(!clash(own)&&(own.need.length>1||flat(text).replace(/맛(?=케이크)/g,'').includes(flat(row.item.replace(/\s*[(\[][^()\[\]]*[)\]]/g,''))))));
    return {item:sure?row:null,maybe:sure?null:row,many:false};
  }
  // 떨어져 있는 낱말도 본다: 「제일 큰 3호로 생크림 하나요」. 이름의 낱말이 하나는 있어야 하고, 크기가 여럿인 상품이면 크기도 있어야 한다
  const loose=live.filter(g=>!g.short&&!clash(g)).map(g=>({g,on:g.need.filter(seen)})).filter(({g,on})=>g.name.some(w=>on.includes(w))&&(!g.size||on.includes(g.size))&&on.length>1);
  const best=loose.filter(a=>!loose.some(b=>b!==a&&b.on.length>a.on.length&&a.on.every(w=>b.on.includes(w))));
  if(best.length)return {item:null,maybe:best.length===1?best[0].g.row:null,many:best.length>1};
  // 이름 없이 호수만 말했을 때(「안녕하세요, 2호 하나요」) 그 호수를 파는 상품이 하나뿐이면 그것으로 짐작한다. 앞뒤에 다른 이름이 적혔으면(「초코 케이크 2호」) 팔지 않는 물건일 수 있어 짐작하지 않는다
  const alone=at=>BARE.test(text.slice(0,at).replace(new RegExp(`(?:(?:${any})(?:은|는|이|도)?|[^가-힣a-z\\d])+$`),''));
  const said1=[...new Set(live.flatMap(g=>g.sizes))].filter(w=>/호$/.test(w)&&all(regex(w)).length>0),only1=said1.length===1?[...new Set(live.filter(g=>g.sizes.includes(said1[0])).map(g=>g.row))]:[];
  return {item:null,maybe:only1.length===1&&!PICKED.test(text)&&all(any).every(m=>alone(m.index)||/\d\s?호(?:짜리)?\s*$/.test(text.slice(0,m.index)))&&all(regex(said1[0])).every(m=>alone(m.index)&&next(m.index+m[0].length))?only1[0]:null,many:false};
}

module.exports={choose,plain,flat};
