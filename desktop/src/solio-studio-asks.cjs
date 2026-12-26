'use strict';

// 받은 주문을 바꿔 달라는 글을 읽는다(solio-studio-orders.cjs의 parse).
// 글을 앞에서부터 조각으로 나눈다. 조각은 값(품목, 수량, 날짜, 시각, 단가)이거나, 뜻을 바꾸지 않는 아는 말이거나, 모르는 말이다.
// 값의 뜻은 바로 뒤의 말로만 정한다. 「3개로」는 바꿀 값(to), 「2개에서」는 앞 값(old), 「3개 부탁드려요」는 아마 바꿀 값(may)이고,
// 「오후 4시에 전화 주세요」나 「포크 2개 챙겨 주세요」는 이 주문의 값이 아니다(no).
// 값이 든 문장을 모두 알아들었을 때만 또렷하다고 한다. 모르는 말이 하나라도 있으면 넣은 값도 받은 글과 견주어 보게 하고(unsure),
// 글에는 있는데 넣지 못한 칸은 이름을 알린다(unread). 조용히 틀리는 것보다 한 번 더 보게 하는 쪽이 낫다
const {validDay}=require('./solio-order-shop.cjs');
const {unlisted}=require('./solio-studio-counts.cjs');

const NATIVE=['한','두','세','네','다섯','여섯','일곱','여덟','아홉','열'],LONE=['하나','둘','셋','넷'];
const UNIT='(?:개(?!월)|건|판|세트)',PEOPLE='(?:명|장|인분|인(?!용)|사람|잔|병|송이|다발|박스|상자|팩|권|벌|조각|묶음|그릇|통|줄)';
// 「두 개」도 숫자와 똑같이 읽는다. 「네 통화」나 「한 건물」처럼 다른 낱말이 이어지면 수가 아니다
const many=unit=>new RegExp('(?:([1-9]\\d{0,2})\\s*'+unit+'|(?<![가-힣])('+NATIVE.join('|')+')\\s*'+unit+
  '(?=$|[^가-힣]|으?로|[은는이가을를도만요면씩더]|에서|말고|대신|보다|정도|쯤|까지|이[상하]|추가|부탁|중에))','y');
const amountOf=word=>+word||NATIVE.indexOf(word)+1||LONE.indexOf(word)+1;
const plainNumber=text=>+(text||'0').replaceAll(',','');
const two=n=>String(n).padStart(2,'0');

// 연도 없이 적은 지난 날짜는 다음 해가 반년 안일 때만 다음 해로 본다. 요일이 맞지 않으면 어느 쪽이 맞는지 모른다
function dayOf(year,month,date,week,today){
  const at=y=>[y,two(month),two(date)].join('-'),now=at(year||today.slice(0,4)),next=at(+today.slice(0,4)+1);
  const day=year||now>=today?now:validDay(next)&&Date.parse(next)-Date.parse(today)<=183*86400000?next:'';
  return validDay(day)&&day>=today&&(!week||'일월화수목금토'[new Date(day+'T00:00:00Z').getUTCDay()]===week)?day:null;
}
// 때(오전, 저녁)를 함께 적은 시각만 또렷하다. 13시부터는 때가 없어도 안다
const PART={오전:h=>h<12?h:null,아침:h=>h>4&&h<12?h:null,새벽:h=>h>1&&h<7?h:null,점심:h=>h>10?h:h<4?h+12:null,낮:h=>h>11?h:h<6?h+12:null,
  오후:h=>h>11?h:h+12,저녁:h=>h>3&&h<12?h+12:null,밤:h=>h>5&&h<12?h+12:null};
function timeOf([,part,hour,half,minute,colon]){
  const h=+hour,m=half?30:+(minute||colon||0),late=/오후|낮|저녁|점심/.test(part||'');
  const at=!h||h>23||m>59?null:h>12?/오전|아침|새벽/.test(part||'')?null:h:part?PART[part](h):colon&&h>7?h:null;
  return {value:at===null?null:two(at)+':'+two(m),guess:!part&&h<13,late,hour:part?0:h,minute:m};
}
const T='(오전|오후|아침|점심|낮|저녁|밤|새벽)?\\s*',WEEK='(?:\\s*(?:\\(\\s*([일월화수목금토])(?:요일)?\\s*\\)|([일월화수목금토])요일))?';
const MD='(1[0-2]|0?[1-9])\\s*월\\s*(3[01]|[12]\\d|0?[1-9])\\s*일';
// 앞에 있는 것부터 맞춰 본다. 값이 없는 조각(value가 null)은 그 칸을 말했지만 앱이 읽지 못한 말이다
const READERS=[
  ['known',/(?:좋은|즐거운|행복한|편안한)\s*(?:하루|주말|저녁|밤|아침|오후|시간|날|한\s*주|연말|명절)\s*(?:되|보내)(?:세요|시고|시길(?:\s*바랍니다)?)|새해\s*복\s*많이\s*받으세요|메리\s*크리스마스/y],
  ['price',/(?:(단가|개당|(?:한|1)\s*개(?:당|에))\s*(?:[은는이가을를]\s*)?)?(?=\d)(?:(\d[\d,.]*)\s*만\s*)?(?:(\d[\d,]*)\s*천\s*)?(\d[\d,]*)?\s*원(?![형하])/y,
    ([,unit,man,thousand,rest])=>{const sum=Math.round(plainNumber(man)*10000+plainNumber(thousand)*1000+plainNumber(rest));return {sum,value:unit&&sum>0&&sum<=1e9?sum:null};}],
  ['price',/(?:단가|개당)\s*(?:[은는이가을를]\s*)?\d[\d,.]*\s*만?|\d[\d.]*\s*(?:%|퍼센트|프로)|할인|깎|에누리/y],
  ['date',new RegExp('(?:(20\\d\\d)\\s*년\\s*)?'+MD+WEEK,'y'),([,y,m,d,a,b],today)=>({value:dayOf(y,m,d,a||b,today)})],
  ['date',new RegExp('(20\\d\\d)\\s*[./-]\\s*(1[0-2]|0?[1-9])\\s*[./-]\\s*(3[01]|[12]\\d|0?[1-9])(?!\\d)\\.?'+WEEK,'y'),([,y,m,d,a,b],today)=>({value:dayOf(y,m,d,a||b,today)})],
  ['date',new RegExp('(1[0-2]|0?[1-9])(?:/(3[01]|[12]\\d|0?[1-9])|\\.(3[01]|[12]\\d|0[1-9]))(?![\\d./])'+WEEK,'y'),([,m,d,e,a,b],today)=>({value:dayOf('',m,d||e,a||b,today),guess:true})],
  ['time',new RegExp(T+'(\\d{1,2})(?:\\s*시(?!간)(?:\\s*(반)(?!드시)|\\s*(\\d{1,2})\\s*분)?|:([0-5]\\d)(?!\\d))','y'),timeOf],
  ['time',/(?:\d{1,3}|(?<![가-힣])(?:한|두|세|네|다섯|반|몇))\s*시간(?:\s*반)?|\d{1,3}\s*분|정오|자정|오전|오후|아침|점심|저녁|새벽|밤(?![색빵식양])|낮(?![추춰은게])/y],
  ['date',/(3[01]|[12]\d|0?[1-9])\s*일(\s*(?:전|뒤|후|간|동안|만|정도|이상|이내))?/y,([,day,span])=>({day:span?0:+day})],
  ['date',/오늘(?!\s*(?:중|안))|금일|내일|명일|모레|글피|주말|평일|[일월화수목금토]요일|(?:이번|다음|다다음|담|지난|저번)\s*(?:주|달)|하루|이틀|사흘|나흘|일주일|보름|(?:\d{1,2}|(?<![가-힣])(?:한|두|세|몇))\s*(?:주일?|달|개월)(?=$|[^가-힣]|[만은는이가을를도뒤후전간])|크리스마스|성탄절|연말|연초|새해|신정|구정|설날|설(?=\s|에|로)|추석|명절|월초|월말|(?:1[0-2]|[1-9])\s*월(?:\s*(?:초|중순|말))?/y],
  ['shift',/앞?(?:미[루뤄룰]|늦[추춰출게]|당[기겨길])|일찍|연기/y],
  ['count',new RegExp('(?:\\d{1,3}\\s*[~\\-]\\s*\\d{1,3}|한두|두세|서너|몇)\\s*(?:'+UNIT+'|명|장)','y')],
  ['count',many(UNIT),([,n,word])=>({value:amountOf(n||word)})],
  ['count',/(?<![가-힣])(하나|둘|셋|넷)(?!님)/y,([,n])=>({value:amountOf(n)})],
  // 사람 수나 장수는 이 주문의 수량이 아닐 수 있다. 「4명으로」라고 했을 때만 넣고 견주어 보게 한다
  ['count',many(PEOPLE),([,n,word])=>({value:amountOf(n||word),guess:true})],
];
// 뜻을 바꾸지 않는 말. 여기 없는 말이 값과 한 문장에 있으면 또렷하다고 하지 않으므로, 아니라거나 말라는 말은 넣지 않는다
const KNOWN=['known',new RegExp('(?:'+['안녕하(?:세요|십니까)','사장님','대표님','선생님','감사(?:합니다|해요|드려요|드립니다|하겠습니다)','고맙(?:습니다|겠습니다)','고마워요','죄송(?:합니다|해요|하지만|한데요?)','미안(?:해요|한데요?|하지만)','수고하세요',
  '혹시','그럼','그러면','그리고','그냥','이제','다시','우선','일단','저희','제가','저','좀','조금','꼭','총','모두','전부','합(?:쳐서|해서)','이번(?:에는|엔|에)?','[이그]\\s*(?:거|걸|건)','네','넵','넹','예',
  '주문(?:한|하신)?','예약(?:한|하신)?','수량','개수','갯수','날짜','날','시간','시각','일정','단가','가격','픽업','수령','방문','견적','조건','건','거','것',
  '변경','수정','조정','추가','부탁','진행','가능','바[꾸꿔꿀]','옮[기겨길]','맞[추춰출]','늘[리려릴]','줄[이여일]',
  '주(?:세요|셔요|시고|시면|실|시겠(?:어요|습니까))','줘요?','드(?:려요|립니다|릴게요|릴께요|리겠습니다|리고|려도)','했으면','하(?:려고|려구|고|면|게|기|나|겠습니다|는)?','해','할','합니다','한(?:가요|지요|데요?)?','되(?:나요|면|는)?','될','돼요?','됩니다',
  '있(?:을까요|나요|을지요?|을는지요?|으면)','수','싶(?:어요|습니다|은데요?|어서요?)','같(?:아요|습니다)','좋(?:겠어요|겠습니다|을)','까요','[게께]요','려[고구]요?','으?로','에서?','까지','랑','[은는이가을를의도만고구서면요더또]'].join('|')+')','y')];
// 어느 칸의 것인지 모르는 숫자(1.5배, 010)는 점에서 끊지 않고 통째로 모르는 말로 둔다
const DIGITS=['strange',/\d(?:[\d.,:/~-]*\d)?/y],MARK=['mark',/[\p{P}\p{S}\p{M}\p{Cf}\u1100-\u11ff\u3130-\u318f]+/yu],GAP=['gap',/\s+/y];

const OLD=/^\s*(?:에서(?!\s*(?:받|찾|픽업|수령|만나|뵐|보))|말고|이?[였었]는데|인데|이?\s*아니라|이?\s*아니고|대신|보다|부터)/;
// 「5시로는」과 「5시로도」는 바꿔 달라는 말이 아니다. 뒤 두 낱말 안에 예약했다거나 안 된다는 말이 있어도 그렇다
const TO=/^\s*(?:까지|쯤|정도|경)?으?로(?![은는도])/,NOT=/알고|들었|(?:예약|주문|신청|말씀|부탁|얘기|요청)(?:했|드렸|드린)|잡[았혀]|적혀|있는|돼\s*있|되어|했(?:는데|었|지만)|안\s*(?:돼|되|될|맞)|못|어렵|어려|힘들|불가|곤란|말아|말고|마세요|그대로|싫|고민|보류/;
const MAY=/^\s*(?:까지|쯤|정도|경|만)?\s*(?:에|날)?\s*(?:받(?![은았])|찾(?![은았])|픽업|수령|방문|갈게|가겠|가지러|부탁|가능|될까|되나|괜찮|해\s*주|주세|주시|할[게께]|하겠|하고\s*싶|이?요(?![가-힣])|이?[에예]요|입니다|$|[.,!~?？\n])/;
const LESS=/^\s*[만은는을를]?\s*(?:더\s*)?(?:빼|뺄|뺀|뺍|덜|줄[이여일]|제외|없애)/;
// 「2장만 먼저」는 일부를 먼저 달라는 말이고 「2장씩」은 나눠 담는 수다. 어느 쪽도 이 주문의 전체 수량이 아니다
const FIRST=/^\s*만?\s*(?:먼저|우선|나중)/,EACH=/^\s*씩/,SOME=/(?:일부만?|나머지)\s*$/,PACK=/한\s*(?:봉|봉지|묶음|상자|박스)에\s*$/;
const EITHER=/또는|아니면|혹은|중(?:에서?)?\s*(?:하나|골라|고르|선택)|[일시분개건판장명원]\s*이?나\s/;
// 물음표 없이 묻는 말도 물음이다. 「단가 3만원 맞나요」는 그렇게 바꿔 달라는 말이 아니다
const ASKS=/[?？]|까요|(?<!만)나요|[은는인한떤던]가요|[습입됩합]니까|는지요|맞는지|[맞되](?:죠|지요)/;
// 「2개로 늘릴 수 있을까요?」는 묻는 꼴의 부탁이다. 값이나 까닭을 묻는 말(「2개면 얼마인가요?」)은 부탁이 아니다
const asking=text=>/수\s*있|가능|괜찮|될까요|되(?:나요|까요)|주(?:실|시)\S{0,3}(?:까요|나요|래요)/.test(text)&&!/얼마|몇|언제|어디|어떤|어떻|무슨|뭐|며칠/.test(text);
// 값이 없는 문장에 있어도 앞에서 한 말을 뒤집을 수 있는 말
const UNDO=/아니|말고|그대로|잘못|무시|됐어|보류|생각해|나중에/;
// 까닭을 말하고 끊은 자리(인원이 늘어서, 아이가 아프다고). 그 앞의 모르는 말은 뒤에 오는 수량의 이름이 아니다
const CLAUSE=/(?:서|고|니|니까|는데|은데|인데|지만|세요|네요|[어아해]요|니다|거든요)$/;
const VALUES=['item','count','date','time','price'];

// 카카오톡에서 여러 줄을 복사하면 보낸 사람과 보낸 시각이 줄마다 붙고, 날이 바뀐 자리에는 날짜만 적힌 줄이 낀다. 손님이 한 말이 아니다.
// 줄표가 없는 날짜 줄은 바로 아래가 보낸 시각이고 오늘보다 뒤가 아닐 때만 그 줄로 본다. 그 밖에는 손님이 받을 날을 따로 적은 것이다
const FROM='[ \\t]*(?:\\[[^\\]\\n]{1,40}\\][ \\t]*\\[(?:오전|오후)\\s*\\d{1,2}:\\d{2}\\]|20\\d\\d(?:년|\\.)\\s*\\d{1,2}(?:월|\\.)\\s*\\d{1,2}(?:일|\\.)?\\s*(?:오전|오후)\\s*\\d{1,2}:\\d{2})';
const HEAD=new RegExp('^[ \\t]*(-{3,})?[ \\t]*(20\\d\\d)년\\s*(\\d{1,2})월\\s*(\\d{1,2})일\\s*[일월화수목금토]요일[ \\t]*-*[ \\t]*$(?=(\\s*\\n'+FROM+')?)','gm');
const dayText=(y,m,d)=>[y,m.padStart(2,'0'),d.padStart(2,'0')].join('-');
// 날짜와 시각이 함께 적힌 줄머리도 지난 때일 때만 보낸 시각으로 본다. 앞으로 올 때면 손님이 받을 날과 시각을 적은 것이다
const SENT=/^[ \t]*(20\d\d)(?:년|\.)\s*(\d{1,2})(?:월|\.)\s*(\d{1,2})(?:일|\.)?\s*(오전|오후)\s*(\d{1,2}):(\d{2})(?:,[ \t]*[^:\n]{1,40}[ \t]:[ \t]*|[ \t]*$)/gm;
// PC의 시계가 조금 느릴 수 있어, 10분 뒤까지는 방금 온 글의 보낸 시각으로 본다
const soon=clock=>{const [h,m]=clock.split(':').map(Number),t=h*60+m+10;return two(Math.floor(t/60))+':'+two(t%60);};
const spoken=(text,today,clock='24:00')=>text.replace(HEAD,(line,dash,y,m,d,next)=>dash||next&&dayText(y,m,d)<=today?'':line)
  .replace(/^[ \t]*\[[^\]\n]{1,40}\][ \t]*\[(?:오전|오후)\s*\d{1,2}:\d{2}\][ \t]*/gm,'')
  .replace(SENT,(line,y,m,d,half,h,min)=>dayText(y,m,d)+' '+two(h%12+(half==='오후'?12:0))+':'+min<=today+' '+soon(clock)?'':line);
// 문자나 톡톡은 시각만 적힌 줄이 따라온다. 하루가 지나면 「어제 오후 9:12」로 바뀐다. 손님이 적은 시각일 수도 있어, 바꿔 달라는 글에서는 넣지 않고 읽지 못했다고 알린다. 양식에 답하며 붙인 번호도 여기서 뗀다
const STAMP=/^[ \t]*(?:(?:어제|그제|그저께)\s*)?(?:오전|오후)\s*\d{1,2}:\d{2}[ \t]*$/gm,unstamped=text=>unlisted(text.replace(STAMP,'').trim()?text.replace(STAMP,''):text);

// 품목 이름은 띄어쓰기와 상관없이 찾는다. 이름 뒤에 다른 말이 붙어 있으면(편집본) 그 품목이 아니다
function named(kind,name,extra){
  const word=[...name.normalize('NFKC').replace(/\s/g,'')].map(c=>c.replace(/[^\p{L}\p{N}]/u,'\\$&')).join('\\s*');
  return [kind,new RegExp((/^.$/u.test(name)?'(?<![가-힣])':'')+word+'(?=$|[^가-힣]|(?:은|는|이|가|을|를|도|으?로|만|의|와|과|랑|하고|에|까지|부터|말고|대신|요|이요)(?![가-힣])|으?로)','yi'),()=>extra];
}
const same=s=>s.normalize('NFKC').replace(/\s/g,'').toLowerCase(),unitWord=name=>/^(?:개|건|판|세트|장|명)$/.test(same(name));

function pieces(text,readers,today){
  const parts=[];
  let turn=0;
  for(let at=0;at<text.length;){
    let hit=null;
    for(const [kind,regex,read] of readers){
      regex.lastIndex=at;
      const m=regex.exec(text);
      if(m?.[0]){hit={kind,at,end:regex.lastIndex,turn,value:null,...read?.(m,today)};break;}
    }
    const last=parts.at(-1);
    if(hit)parts.push(hit);
    else if(last?.kind==='strange')last.end++;
    else parts.push(hit={kind:'strange',at,end:at+1,turn});
    at=hit?hit.end:at+1;
    // 물결은 말끝에 붙었을 때만 문장의 끝이다(3시~5시는 이어진 말)
    const end=hit&&['mark','gap'].includes(hit.kind)?text.slice(hit.at,hit.end):'';
    if(/[.!?？…\n]/.test(end)||/~$/.test(end)&&/^(?:\s|$)/.test(text.slice(at)))turn++;
  }
  return parts;
}

// 묶음 견적이면 lines에 지금 견적의 줄이 모두 들어온다. 그 품목과 수량, 가격을 다시 말한 것은 바꿔 달라는 말이 아니다
function asks(text,before,{items=[],today,lines=null,plus=false}){
  const kept=[...new Set([before.item,...(lines||[]).map(x=>x.item)])].filter(name=>!unitWord(name)),long=(a,b)=>same(b[0]).length-same(a[0]).length;
  const others=items.filter(row=>![before.item,...kept].some(name=>same(row.item)===same(name))&&!unitWord(row.item));
  // 「쿠키」와 「쿠키 세트」처럼 이름이 이름을 품으면 긴 이름부터 맞춰 본다. 「마카롱」 주문에 온 「마카롱 6개로」는 6개들이 상품인지 수량인지 글만으로 모른다
  const pack=name=>[before.item,...items.map(x=>x.item)].some(x=>same(name).startsWith(same(x))&&/^\d+(?:개|건|판|세트|장|명)$/.test(same(name).slice(same(x).length)));
  const readers=[...[...others.map(row=>[row.item,named('item',row.item,{value:row.item,row,guess:pack(row.item)})]),...kept.map(name=>[name,named('same',name)])].sort(long).map(([,reader])=>reader),
    ...kept.flatMap(name=>name.split(/\s+/).filter(w=>/[가-힣]{2}/.test(w)&&!unitWord(w))).map(name=>named('same',name)),
    ...READERS,KNOWN,GAP,DIGITS,MARK];
  // 지금 견적에 이미 있는 값인가. 묶음 견적의 수량과 돈은 바로 앞에 적은 품목의 줄과만 견준다. 다른 품목에 같은 수가 있다고 넘기지 않고,
  // 어느 품목의 말인지 적혀 있지 않으면 모든 줄이 그 값일 때만 다시 말한 것으로 본다
  const already=p=>{
    if(p.sum&&p.sum===before.amount)return true;
    if(!lines||!['count','price'].includes(p.kind))return p.value===now[p.kind]||!!p.sum&&p.sum===now.price;
    const words=[];
    for(let i=parts.indexOf(p)-1;i>=0&&parts[i].turn===p.turn;i--){
      if(VALUES.includes(parts[i].kind)){if(words.length||parts[i].kind===p.kind)break;}
      else if(parts[i].kind==='same')words.unshift(same(word(parts[i])));
    }
    const exact=lines.filter(x=>same(x.item)===words.join('')),rows=exact.length?exact:lines.filter(x=>words.every(w=>same(x.item).includes(w)));
    return rows.length>0&&rows.every(x=>p.kind==='count'?x.count===p.value:p.value!==null?x.price===p.value:[x.price,x.amount].includes(p.sum));
  };
  const parts=pieces(text,readers,today),now={item:before.item,count:before.count,date:before.date||'',time:before.time||'',price:before.price};
  const sentence=turn=>text.slice(parts.find(p=>p.turn===turn).at,parts.findLast(p=>p.turn===turn).end);
  const either=EITHER.test(text),near=(i,step,skip)=>{let j=i+step;while(parts[j]&&skip(parts[j]))j+=step;return parts[j];};
  const stamps=unstamped(text)===text?[]:[...text.matchAll(STAMP)].map(m=>m.index),stamped=p=>stamps.some(at=>at<=p.at&&!text.slice(at,p.at).trim());
  const word=p=>text.slice(p.at,p.end),loose=p=>p.kind==='gap'||p.kind==='mark'&&/^,$/.test(word(p));
  // 값 앞의 모르는 말. 수량은 「포크 2개」처럼 바로 앞의 이름이 다른 물건일 수 있고, 날짜와 단가는 「잔금은 28일로」처럼 은과 는이 붙은 말만 본다
  function other(p,i){
    for(let j=i-1;j>=0&&parts[j].turn===p.turn;j--){
      const q=parts[j];
      if(q.kind==='item')return p.kind==='count'&&q.how!=='to'&&q;
      if(q.kind==='strange')return (p.kind==='count'?!CLAUSE.test(text.slice(0,q.end).match(/[^\s,]*$/)[0]+text.slice(q.end).match(/^[^\s,]*/)[0]):/^[은는]/.test(text.slice(q.end)))&&q;
      if(!['known','gap','mark'].includes(q.kind)||p.kind==='count'&&q.kind==='known'&&CLAUSE.test(word(q)))return false;
      if(p.kind!=='count'&&q.kind==='known'&&!/^[은는]$/.test(word(q)))return false;
    }
    return false;
  }
  // 「배달은 1월 9일로」의 배달은 이 주문을 받는 날이다. 앞에 모르는 이름이 붙었으면(「꽃다발 배송은」, 「다른 주문의 배송은」) 그렇지 않다
  const ours=q=>{
    if(!/^(?:배달|배송|택배|퀵|출장|설치|포장)$/.test(word(q)))return false;
    for(let j=parts.indexOf(q)-1;j>=0&&parts[j].turn===q.turn&&['gap','known','strange','item'].includes(parts[j].kind);j--){
      if(parts[j].kind==='item')return false;
      if(parts[j].kind==='strange')return CLAUSE.test(word(parts[j])+text.slice(parts[j].end).match(/^[^\s,]*/)[0]);
    }
    return true;
  };
  for(const [i,p] of parts.entries()){
    if(!VALUES.includes(p.kind))continue;
    // 「12월 27일 오후 5시로」는 날짜와 시각을, 「쿠키 3개로」는 품목과 수량을 함께 옮기자는 말이다. 「쿠키 3개 부탁드려요」는 따로 더 시키는 말일 수 있다
    const next=near(i,1,loose),goods=p.kind==='item'&&next?.kind==='count'&&next.turn===p.turn,when=['date','time'].includes(p.kind)&&['date','time'].includes(next?.kind)&&next.kind!==p.kind;
    const after=text.slice((goods||when?next:p).end),to=TO.exec(after);
    p.how=OLD.test(after)?'old':to?NOT.test(after.slice(to[0].length).match(/^\s*\S*\s*\S*/)[0])?'no':'to':!goods&&MAY.test(after)?'may':'no';
    if(to&&/쯤|정도|경/.test(to[0]))p.guess=true;
    const past=near(i,-1,q=>q.kind!==p.kind&&q.turn===p.turn),from=past?.kind===p.kind&&past.turn===p.turn&&past.how==='old'?past:null;
    if(p.kind==='count'){
      // 「하나 더」는 지금 수에 더한다. 「1개 더 빼 주세요」는 몇 개가 남는지, 「11장에서 2장 더」는 어느 수에 더하는지 글만으로 모른다
      // 「추가 사진 2장」은 더해 달라는 말인지 따로 파는 상품인지 모른다
      const lead=text.slice(0,p.at),head=near(i,-1,q=>['gap','same'].includes(q.kind)),apart=/추가\s*\S/.test(lead)&&head?.turn===p.turn&&word(head)==='추가';
      const more=/^\s*만?\s*(?:더|추가)/.test(after),plusOf=/추가(?:로|해서)?\s*$/.test(lead);
      p.said=p.value;
      p.part=FIRST.test(after)||SOME.test(lead)?'first':EACH.test(after)||PACK.test(lead)?'pack':'';
      if(p.how!=='to'&&LESS.test(after)||apart||more&&from&&from.value!==now.count)p.value=null;
      else if(p.value!==null&&(more||plusOf&&p.how==='may')){p.value=p.value+now.count<=999?p.value+now.count:null;p.how='to';p.guess||=plusOf;}
    }
    // 「단가 3,000원에서 2,000원으로」의 뒤 값도 단가다. 앞 값이 지금 단가와 다르면 어느 주문의 말인지 몰라 넣지 않는다
    if(p.kind==='price'&&p.value===null&&p.sum&&from&&(from.value||from.sum)===now.price){p.value=p.sum;p.guess=!from.value;}
    // 「오후 1시에서 3시로」의 3시는 오후이고, 「12월 26일에서 28일로」의 28일은 12월이다. 앞 값을 「2시에서」나 「26일 말고」로만 적었으면
    // 지금 주문의 시각과 날짜에 맞춰 본다. 짐작이라 견주어 보게 한다
    if(p.value===null&&from){
      const hour=+now.time.slice(0,2),month=from.value||(from.day===+now.date.slice(8)?now.date:'');
      if(p.kind==='time'&&(from.late||from.hour&&hour>=12&&hour%12===from.hour%12)&&p.hour&&p.hour<10){p.value=two(p.hour+12)+':'+two(p.minute);p.guess=true;}
      if(p.kind==='date'&&month&&p.day){p.value=dayOf('',+month.slice(5,7),p.day,'',today);p.guess=true;}
    }
    // 앞 값이 다른 물건의 것이면(쿠키 2개에서 3개로) 뒤 값도 그렇다
    const lead=other(p,i);
    p.way=!!lead&&['date','time'].includes(p.kind)&&ours(lead);
    if(either||lead&&!p.way||from&&other(from,parts.indexOf(from))||stamped(p)||ASKS.test(sentence(p.turn))&&!asking(sentence(p.turn)))p.how=p.how==='old'?'old':'no';
  }
  const said=parts.filter(p=>VALUES.includes(p.kind)),fields={},unread=[],part=['first','pack'].find(k=>said.some(p=>p.part===k))||'';
  let sure=!either&&!part;
  for(const kind of VALUES){
    const all=said.filter(p=>p.kind===kind&&!p.part);
    // 앞 값을 가리킨 말과 지금 값을 다시 말한 것은 뺀다. 우리가 보낸 견적까지 함께 복사하면 지금 값이 그대로 들어 있다
    const live=all.filter(p=>p.how!=='old'&&(p.how==='to'||!already(p)));
    if(!live.length)continue;
    const pick=how=>[...new Set(live.filter(p=>p.how===how).map(p=>p.value))],to=pick('to'),may=pick('may');
    // 「소파는 9일로, 배송은 12일로」처럼 받는 날과 다른 날을 함께 말했으면 어느 날인지 여쭌다
    const value=live.some(p=>p.way)&&new Set(live.map(p=>p.value)).size>1?null:to.length===1?to[0]:!to.length&&may.length===1&&live.every(p=>p.how==='may')?may[0]:null;
    // 묶음 견적은 어느 줄의 수량과 단가인지 모른다
    if(value===null||lines&&!['date','time'].includes(kind)){unread.push(kind);sure=false;continue;}
    fields[kind]=value;
    if(live.some(p=>p.how!=='to'||p.guess)||all.some(p=>p.how==='old'&&p.value!==null&&p.value!==now[kind]))sure=false;
  }
  const change=fields.item&&others.find(row=>row.item===fields.item);
  // 지금 단가와 같은 값을 다시 말했으면(쿠키로 바꾸되 3,000원에) 등록된 단가를 넣지 않고 직접 보게 한다
  const told=said.some(p=>p.kind==='price'&&p.value===now.price&&p.how!=='old');
  if(change&&!('price' in fields)&&!unread.includes('price'))plus||told?unread.push('price'):fields.price=change.price;
  if(parts.some(p=>p.kind==='shift')&&!['date','time'].some(k=>k in fields||unread.includes(k)))unread.push('date');
  for(const turn of new Set(parts.map(p=>p.turn))){
    const row=parts.filter(p=>p.turn===turn),full=row.some(p=>p.kind==='shift'||VALUES.includes(p.kind));
    if(full?row.some(p=>p.kind==='strange')||ASKS.test(sentence(turn)):UNDO.test(sentence(turn)))sure=false;
  }
  return {fields,part,counts:[...new Set(said.filter(p=>p.said).map(p=>p.said))],
    unread,unsure:!sure||unread.length>0||!Object.keys(fields).length};
}

module.exports={asks,spoken,unstamped};
