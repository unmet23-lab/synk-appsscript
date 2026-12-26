// 우리 가게 한 장(packages/shop-sheet)을 들고 온 의뢰서(2026-12-25). 셈만 한다 — 화면은 request-draft.mjs, 여는 때는 app.mjs, 읽기는 서버 pulse-request-read.mjs가 맡는다.
// 한 장을 적은 사장님은 주소 끝의 #sheet=로 그 글을 들고 온다. 가게 이름, 소개, 값을 다시 적지 않고 이번에 광고할 것 하나만 고르면 초안을 짠다.
// 한 장은 「초안 만들기」를 누를 때 처음 서버로 간다. 그 앞에는 주소의 # 뒤와 이 화면의 메모리에만 있다.
// 의뢰서와 광고에 옮기는 말은 모두 확인이 끝난 말만 읽는다(sureSheet): 「확인 필요, 장부에서 세기」가 특징이나 한마디가 되지 않게. 담당자에게 가는 한 장과 표(sheetMark)는 적은 그대로다.
import {cleanSheet,countLines,sheetTo,sureSheet} from './shop-sheet.mjs';

/** 주소의 # 뒤에서 한 장의 코드. 실려 오지 않았으면 null, 실렸는데 비었거나 꼴이 틀리면 빈 글이다. */
export function sheetCode(hash){const at=/[#&]sheet=([\w-]*)/.exec(String(hash||''));return at?at[1]:null;}

const clip=(value,max)=>{const text=String(value??'').replace(/\s+/g,' ').trim(),cut=text.slice(0,max);return /[\uD800-\uDBFF]$/.test(cut)?cut.slice(0,-1):cut.trim();};
// 숫자 사이의 점은 남긴다. 떼면 1.5kg와 15kg가 같은 상품이 되어 남의 값이 붙는다(12-27 검수).
const flat=value=>String(value??'').normalize('NFC').toLowerCase().replace(/(\d)\.(?=\d)/g,'$1점');
export const nameKey=value=>flat(value).replace(/[^\p{L}\p{N}]+/gu,'');
const words=value=>flat(value).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
const noAside=value=>String(value??'').replace(/[(\[][^)\]]*[)\]]/g,' ');

// 수에 붙는 단위. 「1588-1234번」의 번은 넣지 않는다
const UNITS='호|인분|인용|인|명|개입|개|장|판|조각|잔|병|캔|컵|팩|봉지|봉|박스|상자|통|세트|송이|다발|마리|그릇|접시|줄|벌|켤레|권|kg|g|ml|l|cm|mm|회|분|시간|평|박|일|주|개월|달|년';

// ── 연락처 ──
// 메일, 링크, @ 계정, 전화번호, 계좌번호는 상품 이름에도, 읽는 AI에 싣는 글에도 두지 않는다. 번호의 꼴은 끝이 없어서(지역번호 없는 가게 전화, 띄어 적은 계좌) 하나씩 세지 않는다:
// 일곱 자리 넘게 이어진 숫자는 값과 날짜가 아니면 모두 뺀다. 뺀 자리에는 표(CUT)를 남겨, 부르는 쪽이 「문의」 같은 딸린 말까지 다듬는다.
const CUT='\u0001',HIDES=/\u0001/;
const MAIL=/[\p{L}\p{N}._+-]+@[\p{L}\p{N}_-]+(?:\.[\p{L}\p{N}_-]+)+/gu,URLS=/(?:https?:\/\/|www\.)[^\s()<>]+/giu,HANDLE=/@(?:[a-z0-9._]*[a-z][\w.]+|[a-z][\w.]*\d[\w.]*|[가-힣][\w가-힣.]+)/giu;
const HOSTS=/(?:[\p{L}\p{N}_-]+\.)+([a-z]{2,24}|한국|닷컴|닷넷)(?![\p{Script=Latin}\p{N}])((?:\/|:\d)[^\s()]*)?/giu;
const ENDS=/^(?:com|net|org|kr|co|io|shop|store|me|ly|ee|gl|gle|tv|cc|biz|info|link|page|site|app|dev|ai|at|im|us|uk|mn|jp|cn|vn|tw|hk|xyz|online|cafe|studio|life|today|world|asia|blog|한국|닷컴|닷넷)$/iu,TITLED=/^(?:dr|mr|mrs|ms|st|mt|ft|no|vs|vol|ver|jr|sr|prof|feat)\.[a-z]+$|^(?:asp|vb)\.net$|\.(?:js|ts|py|pdf|jpe?g|png|gif|mp[34]|mov|psd|hwpx?|docx?|xlsx?|pptx?|zip)$/iu;
const NAMED=/((?:인스타(?:그램)?|카톡|카카오톡?|라인|텔레그램|틱톡|유튜브|스레드|페이스북|insta(?:gram)?|kakao(?:talk)?|telegram|tiktok|threads)(?:\s?(?:아이디|계정|채널|id))?\s?[:=]?\s?)[a-z][\w.]*[_\d][\w.]*/giu,ID=/((?:아이디|계정)\s?[:=]?\s?|(?:인스타(?:그램)?|카톡|카카오톡?|라인|텔레그램|틱톡|유튜브|스레드|페이스북|insta(?:gram)?|kakao(?:talk)?|telegram|tiktok|threads)\s?ID\s|\bID\s?[:=]\s?)[a-z][\w.]{2,}/giu;
const OWNER=/예금주\s?[:：]?\s?\p{L}{2,20}/gu;
const RUN=/[(（]?\+?\d+(?:[ \t\-‐-―−－ㅡー.·ㆍ()（）/|_*~〜,]{1,5}\d+)*/gu,HARD=/[,|~〜]/,AREA=/^0(?:2|1\d|[3-6]\d|[78]0|50\d?)$/,YEAR=/^(?:19|20)\d\d(?:(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01]))?$/;
const PAYS=/^\s?(?:[천만]\s?)?(?:원(?![가-힣])|원(?:이|에|부터|대|짜리|입|으로|씩|정|선|까지|은|과|의|도|만)|달러|투그릭|[₩$€¥₮])/u,COUNTS=new RegExp(String.raw`^(?:${UNITS}|건|뷰|시|월|세|층|m|㎡|%)(?![\p{L}\p{N}])`,'iu');
/** 이어진 숫자 한 줄에서 전화번호와 계좌번호를 뺀다. 천 단위 쉼표, 날짜, 시각, 뒤에 원이나 단위가 붙은 수는 남긴다. */
function noDial(run,at,all){
  const bit=run.split(/(\d+)/),n=(bit.length-1)/2,num=i=>bit[2*i+1],gap=i=>bit[2*i+2],after=all.slice(at+run.length),safe=new Set(),gone=new Set();
  // 맨 앞: 「19:00 010-…」의 00은 시각이고, 기호가 붙은 「₩22,000」은 값이다
  let first=0;
  if(all[at-1]===':'&&num(0).length===2)first=1;
  else if(/[₩$€¥₮]\s?$/.test(all.slice(Math.max(0,at-2),at)))for(first=1;first<n&&gap(first-1)===','&&/^\d{3}$/.test(num(first));)first++;
  for(let i=0;i<first;i++)safe.add(i);
  for(let i=first;i<n;i++){
    // 지역번호나 010, 서너 자리, 네 자리는 사이에 무엇이 끼어도 전화다
    if(i+2<n&&AREA.test(num(i))&&/^\d{3,4}$/.test(num(i+1))&&/^\d{4}$/.test(num(i+2))){gone.add(i).add(i+1).add(i+2);i+=2;continue;}
    let j=i;if(/^[1-9]\d{0,2}$/.test(num(i)))while(j+1<n&&gap(j)===','&&/^\d{3}$/.test(num(j+1)))j++;
    if(j>i&&!(j+1<n&&gap(j)===',')){for(;i<=j;i++)safe.add(i);i--;continue;}
    const fresh=!i||safe.has(i-1)||HARD.test(gap(i-1));
    if(i+2<n&&fresh&&YEAR.test(num(i))&&/^[-‐-―−./ ]{1,2}$/.test(gap(i))&&gap(i).trim()===gap(i+1).trim()&&num(i+1).length<3&&num(i+1)<13&&num(i+2).length<3&&num(i+2)<32){safe.add(i).add(i+1).add(i+2);i+=2;}
  }
  for(let i=0;i<n;i++){
    if(safe.has(i)||gone.has(i))continue;
    // 가운데 열린 괄호는 지역번호 뒤에서만 잇는다(「02(712)3456」). 「다이어리 2026(100g」의 2026과 100은 남이다.
    const from=i,set=[num(i)];while(i+1<n&&!safe.has(i+1)&&!gone.has(i+1)&&!HARD.test(gap(i))&&!(/[(（]/.test(gap(i))&&num(from)[0]!=='0'))set.push(num(++i));
    // 맨 끝 수에 원, 호, g 같은 단위가 붙었으면 그 수는 값이나 크기이고, 앞의 것만 본다. 「만」은 「5678만 받습니다」의 만일 수 있어 세 자리까지만 값으로 친다.
    const end=set[set.length-1],lone=set.length<2||/^\s|\s$/.test(gap(i-1)),priced=i===n-1&&end[0]!=='0'&&end.length<10&&(PAYS.test(after)||COUNTS.test(after)||/^:\d\d/.test(after)||end.length<4&&lone&&set.slice(0,-1).join('').length<7&&/^\s?[억만천백](?:부터|까지|대|선|정도|(?![가-힣]))/.test(after));
    if(priced)set.pop();
    // 크기(24 26 28), 연도(2024 2025), 다섯씩 뛰는 크기(230 235 240), 값을 늘어놓은 줄(20000 35000)은 번호가 아니다
    const plain=set.join('').length<7||[/^\d\d?$/,YEAR,/^[1-9]?\d[05]$/].some(kind=>set.every(one=>kind.test(one)))||set.every(one=>/^[1-9]\d*00$/.test(one))&&(priced||set.length>2||set.some(one=>one.length>4)||gap(from).includes('/'));
    // 앞의 번호에 바로 이어진 나머지(「031 010-1234-5678」의 끝 네 자리)도 번호다
    const rest=from>0&&gone.has(from-1)&&!HARD.test(gap(from-1))&&(!/\s/.test(gap(from-1))||set.some(one=>one.length>2));
    if(!plain||rest)for(let k=0;k<set.length;k++)gone.add(from+k);
  }
  if(!gone.size)return run;
  // 뺀 자리에 표를 남긴다. 번호가 물고 온 괄호 한 짝은 돌려놓는다: 「(010-…)」의 여는 괄호, 「(문의 02)712-…」의 닫는 괄호
  const has=(text,sign)=>text.split(sign).length,line=all.slice(all.lastIndexOf('\n',at-1)+1,at),tail=after.split('\n',1)[0],inside=has(line,/[(（]/)>has(line,/[)）]/)&&has(tail,/[)）]/)<=has(tail,/[(（]/);
  let out=gone.has(0)?'':bit[0],drop=gone.has(0)?bit[0]:'';
  for(let i=0;i<n;i++){
    if(!gone.has(i)){out+=num(i)+gap(i);continue;}
    drop+=num(i);if(gone.has(i+1)){drop+=gap(i);continue;}
    const open=has(drop,/[(（]/),shut=has(drop,/[)）]/);out+=(open>shut?'(':'')+CUT+(shut>open&&inside?')':'')+gap(i);drop='';
  }
  return out;
}
/** 연락처를 뺀 글. wide면 처음 보는 끝말의 주소(yeondu.life)와 @ 없이 적은 아이디까지 빼고, links가 거짓이면 주소는 남긴다(주소로 된 가게 이름). */
function noReach(text,{wide=false,links=true}={}){
  let out=String(text??'').replace(/[０-９]/g,one=>String.fromCharCode(one.charCodeAt(0)-0xFEE0));const at=out.includes('@');
  if(at)out=out.replace(MAIL,CUT);if(links)out=out.replace(URLS,CUT);if(at)out=out.replace(HANDLE,CUT);
  if(links&&out.includes('.'))out=out.replace(HOSTS,(all,end,path)=>!TITLED.test(all)&&(path||ENDS.test(end)||wide&&/[a-z\d_-]{2,}\.[^.]+$/i.test(all))?(/^[가-힣]+(?=[a-z])/i.exec(all)?.[0]||'')+CUT:all);
  out=out.replace(NAMED,`$1${CUT}`);if(wide)out=out.replace(ID,`$1${CUT}`).replace(OWNER,CUT);
  return out.replace(RUN,noDial);
}
/** 읽는 AI에 싣는 글: 연락처를 빼고 빈자리와 빈 괄호를 메운다. */
export function washed(text,{links=true}={}){
  const src=String(text??''),out=noReach(src,{wide:true,links});
  return (HIDES.test(out)?out.replace(/[(\[]\s*\u0001[\s\u0001]*[)\]]/g,' ').replace(/\u0001/g,' ').replace(/\s+([)\]])/g,'$1'):src).replace(/[ \t]{2,}/g,' ').trim();
}
const CALLS=/(?:[\s,:·]*(?:예약|문의|주문|상담|신청|접수|전화(?:번호)?|연락처?|번호|카톡|카카오톡?|인스타(?:그램)?|블로그|홈페이지|누리집|링크|주소|계좌(?:번호)?|입금|이메일|메일|아이디|계정|☎|☏|📞|(?:농협|국민|신한|우리|하나|기업|카카오|케이|토스|신협|수협|우체국|새마을(?:금고)?|부산|대구|경남|광주|전북|제주|제일|산업|씨티|im)(?:은행|뱅크)?|tel|call|phone|dm|sns|instagram|insta|kakao|e-?mail|id))+[\s:]*$/iu;
/** 연락처가 붙은 상품 줄: 「케이크(문의 010-…)」는 케이크, 「단체 도시락 예약 010-…」은 단체 도시락이다. */
function offReach(piece){
  if(!HIDES.test(piece))return piece;
  const text=piece.replace(/[(\[][^()\[\]]*\u0001[^()\[\]]*[)\]]/g,' '),at=text.indexOf(CUT),head=(at<0?text:text.slice(0,at)).replace(CALLS,'').trim();
  return head||(at<0?'':text.slice(at).replace(/\u0001/g,' ').replace(CALLS,'').trim());
}

// ── 값 ──
// 값은 분명한 꼴만 읽고 나머지는 비운다. 남의 값이나 배송비를 상품값으로 보이느니 빈칸이 낫다.
// 돈의 꼴: 기호가 앞에 붙거나(₩22,000), 단위가 있거나(2만 5천원, 3천5백원, 1백20만), 세 자리마다 쉼표가 있거나(22,000), 00으로 끝나는 맨수(4500, 연도는 뺀다).
// 글로 적은 값(만원, 오천원, 만5천원)은 앞이 띄어져 있을 때만 값이다. 「1호」, 「아이폰 17」, 「2인」, 「필터 5030」은 값이 아니다.
// 앞 글자를 되돌아보는 정규식(뒤보기)은 쓰지 않는다: iOS 16.4 전 아이폰에서는 그 식이 든 모듈을 부르는 앱이 열리지 않는다.
const CUR='(?:원|달러|투그릭|төг(?:рөг)?|[₮€¥$])',PART=String.raw`(?!(?:19|20)\d\d\s만)\d[\d,.]*\s?(?:억|[천백십]?만|[천백십])\s?`,HAN='[일이삼사오육칠팔구]',TEN='[십백천]';
const WON=String.raw`(?:[₩$€¥₮]\s?\d[\d,.]*|(?:${PART}){0,4}\d[\d,.]*\s?${CUR}|(?:${PART}){1,5}${CUR})`,SURE=String.raw`(?:${WON}|(?:${PART}){0,3}\d[\d,.]*\s?[천백십]?만(?:\s?\d[\d,]*\s?[천백십]){0,3})`;
const SAID=String.raw`(?:(?:${HAN}?${TEN}){0,3}${HAN}?만\s?(?:(?:${HAN}?${TEN}){1,3}|\d[\d,]*\s?천(?:\s?\d\s?백)?|\d,?\d{3})?\s?원|(?:${HAN}?${TEN}){1,3}\s?원)`;
const BARE=String.raw`(?!(?:19|20)\d\d(?!\d))\d{2,6}00(?!\d|\s+[\-–]\s*[₩$€¥₮]?\s?\d)`,ONE=String.raw`(?:${SURE}|\d{1,3}(?:,\d{3})+|${BARE})`,MORE=String.raw`(?:\s?(?:부터|까지|대|선|정도|내외|짜리|씩|~))?(?:\/\d*\s?(?:${UNITS}))?`;
// 범위의 앞값도 돈의 꼴이어야 한다(1,500-2,000원, 3~5만원). 「다이어리 2026 - 4,500원」의 2026, 「아이폰 17 - 50,000원」의 17은 이름이다.
const FROM=String.raw`(?:\d{1,3}(?:,\d{3})+\s?[~\-–]\s?|${BARE}(?:\s?~\s?|[\-–])|\d{1,3}(?:\.\d)?(?:\s?~\s?|[\-–])(?=\d[\d.]*\s?[천백십]?[만천]))`;
const MONEY=String.raw`${FROM}?${ONE}(?:\s?(?:[~\-–]|부터|에서)\s?${ONE})?${MORE}`;
const TAIL=new RegExp(String.raw`^(.*?)([\s:=\-–—|→>…]*)(${MONEY})\s*[.!~]*$`,'iu'),SPOKEN=new RegExp(String.raw`^(.*?)(^|[\s:=\-–—|→>…]+)(${SAID}${MORE})\s*[.!~]*$`,'iu'),HEAD=new RegExp(String.raw`^(${WON}${MORE})\s+(\S.*)$`,'iu');
// 이름 속에 남은 값. 값에 단위가 없던 줄이면 이름 속의 맨수도 값으로 본다.
const PAID=new RegExp(String.raw`${SURE}|\d{1,3}(?:,\d{3})+(?![\d,\p{L}])`,'u'),PAID_BARE=new RegExp(String.raw`${SURE}|\d{1,3}(?:,\d{3})+(?![\d,\p{L}])|${BARE}`,'u'),TOLD=new RegExp(String.raw`(?:^|\s)${SAID}(?![\p{L}])`,'u');
// 값의 앞토막이 이름 끝에 남았다: 「라떼 3천 오백원」의 3천, 「라떼 삼천 5백원」의 삼천
const HALF=/(?:^|[^\d,.])\d[\d,.]*\s?[억만천백십]$/u,HALF_SAID=new RegExp(String.raw`(?:^|\s)${HAN}[십백천만]$`,'u');
// 값에 딸린 앞말: 「정기권 월 5만원」의 「월」, 「두피 관리 1회 3만원」의 「1회」. 「3월」처럼 다른 글자에 붙은 것은 이름의 한 부분이다
const PER=/^(|.*[^\p{L}\p{N}])((?:약|월|연|각|하루|(?:1?회|1?인|개|평|시간|1박)당?|from|about|each))$/iu;
// 괄호 안에서 값 곁에 있어도 되는 말: 크기와 묶음(1호, 2인 기준, 100g당, 한 판, 기본). 이 말뿐이면 그 상품의 값이다
const SIZE=new RegExp(String.raw`^(?:(?:\d+(?:[.,]\d+)?|한|두|세|네|반)?(?:${UNITS})(?:당|기준|짜리|용)?|\d+(?:[.,]\d+)?|한|두|세|네|반|당|기준|짜리|약|각|월|연|하루|기본|일반|보통|정가|판매가|가격|값|소|중|대|특|특대|소형|중형|대형|미니|s|m|xl|small|medium|large|regular)$`,'iu'),sized=text=>text.split(/\s+/).filter(Boolean).every(word=>SIZE.test(word));
// 돈이지만 상품값이 아닌 것: 배송비, 추가금, 예약금, 「3만원 이상 무료 배송」
const EXTRA=/배송|택배|배달|퀵|착불|추가|별도|예약금|계약금|보증금|선금|할인|쿠폰|적립|이상|이하|초과|미만|최소|무료|증정|상당|수수료|입회비|가입비|재료비|출장비|주차비|포장비|부가세|extra|shipping|delivery|deposit|minimum|\boff\b|\bfree\b/iu,COND=/^(?:이상|이하|초과|미만|할인|적립|쿠폰|상당|추가|별도)/u;
// 「꽃배달 5만원」의 꽃배달은 상품이고, 띄어 적은 「배달」과 배달비는 딸린 돈이다
const EXTRA_END=/(?:^|\s)(?:배송|택배|배달|퀵|\S*(?:배송비|택배비|배달비|퀵비|추가(?:금|비|요금|비용)?|별도|예약금|계약금|보증금|선금|할인|쿠폰|적립금?|최소(?:\s?(?:주문|금액))?|수수료|입회비|가입비|재료비|출장비|주차비|포장비|부가세|extra|shipping|delivery|deposit|minimum))$/iu,TAG_END=/(?:^|\s)(?:정가|정상가|판매가|할인가|행사가|특가|가격|금액|단가|값)$/u;
// 상품이 아니라 안내: 「무료 배송」, 「예약 문의」, 「포장 가능」
const NOTICE=/^(?:(?:무료|유료|당일|전국|지역|새벽|일반|단체|상담)\s?)?(?:(?:배송|택배|배달|퀵|추가|별도|예약|계약|보증|할인|쿠폰|적립|포장|주문|문의)(?:비|금|료|요금|비용)?(?:\s?(?:상담|접수))?\s?)+(?:(?:무료|별도|가능|불가|포함|추가|할인|환영|필수|있음|없음)\s?)*$/u;
const ENDING=/[\s.…·:=\-–—|→>]+$/,BARE_END=new RegExp(String.raw`(?:^|\s)${BARE}$`,'u');
// 목록의 앞 번호와 기호, 맨 끝의 「등」. 「무드등」, 「한우 1등」의 등은 이름이다
const BULLET=/^\s*(?:[-–—*•·>✓✔]+|\(?\d{1,2}[.)](?!\d)|[①-⑳])\s*/u,ETC=/(?:^|[\s,]+)(?:등등|등|외 다수|그 외)\s*[.]?$/u;
// 상품 이름이 아니라 문장이나 설명
const SAYS=/(?:니다|어요|아요|해요|에요|예요|네요|려요|세요|한다|된다|는다|있다|없다)[.!~]*$/u;

/** 한 칸에 이어 적은 것을 하나씩. 줄, 쉼표, 빗금, 가운뎃점으로 나누되 괄호 안과 천 단위 쉼표, 숫자나 영문 사이의 빗금(1/2, A/S), 값의 낱개(3,500원/개)는 나누지 않는다. 같은 줄에서 닫지 않은 괄호는 괄호로 치지 않는다. */
const EACH=new RegExp(String.raw`^\d*\s?(?:${UNITS})(?![\p{L}\p{N}])`,'iu');
function pieces(text){
  const src=String(text??'').replace(/[（【［]/g,'(').replace(/[）】］]/g,')'),shut=new Set(),open=[],out=[];
  for(let i=0;i<src.length;i++){if(src[i]==='\n')open.length=0;else if(/[(\[]/.test(src[i]))open.push(i);else if(/[)\]]/.test(src[i])&&open.length){shut.add(open.pop());shut.add(i);}}
  let depth=0,now='';const push=()=>{out.push(now);now='';};
  for(let i=0;i<src.length;i++){
    const ch=src[i],pre=src[i-1]||'',post=src[i+1]||'';
    if(shut.has(i))depth+=/[(\[]/.test(ch)?1:-1;
    if(ch==='\n'){push();continue;}
    if(!depth&&(ch==='·'||ch==='ㆍ'||ch==='、'||ch===';'||ch===','&&!(/\d/.test(pre)&&/\d{3}(?!\d)/.test(src.slice(i+1,i+5)))||ch==='/'&&!(/\d/.test(pre)&&/\d/.test(post)||/[a-z]/i.test(pre)&&/[a-z]/i.test(post)||/[\d원₮$€¥]$/.test(now)&&EACH.test(src.slice(i+1,i+12))))){push();continue;}
    now+=ch;
  }
  push();
  return out.map(row=>row.replace(BULLET,'').replace(/\s+/g,' ').trim()).filter(Boolean);
}
/** 맨 끝의 괄호 하나를 뗀다: 「커트 2만원(샴푸 포함)」 → {head:'커트 2만원', aside:'샴푸 포함'}. 짝이 맞는 괄호로 끝나지 않으면 null */
function endAside(text){
  const end=text.replace(/[\s.~]+$/,'');if(!/[)\]]$/.test(end))return null;
  for(let i=end.length-1,depth=0;i>=0;i--){if(/[)\]]/.test(end[i]))depth++;else if(/[(\[]/.test(end[i])&&--depth===0)return {head:end.slice(0,i).trim(),aside:end.slice(i+1,-1).trim()};}
  return null;
}
/** 짝이 없는 첫 괄호의 자리(없으면 -1) */
function oddBracket(text){const open=[];for(let i=0;i<text.length;i++){if(/[(\[]/.test(text[i]))open.push(i);else if(/[)\]]/.test(text[i])&&open.pop()===undefined)return i;}return open.length?open[0]:-1;}
/** 값을 뗀 이름을 다듬는다. 이름 속에 값이나 짝 없는 괄호가 남았으면 그 앞까지만 이름이고 값은 여럿이라 비운다(many): 「커트 여성 25,000원 남성 18,000원」. 배송비나 추가금이면 값이 없는 줄이다. */
function tidy(t,price){
  const at=t.search(/^[\d\s~\-–]+$/.test(price)?PAID_BARE:PAID);let name=at>0?t.slice(0,at):t;const odd=oddBracket(name);if(odd>=0)name=name.slice(0,odd);
  if(name!==t)return {t:name.replace(ENDING,'').replace(TAG_END,''),price:'',many:true};
  if(!price)return {t,price};
  if(HALF.test(t))return {t:t.replace(/\s*\d[\d,.]*\s?[억만천백십]$/u,'')||t,price:'',many:true};
  if(HALF_SAID.test(t)||TOLD.test(t.slice(1)))return {t,price:'',many:true};
  const extra=EXTRA_END.exec(t);return extra?{t:t.slice(0,extra.index).trim(),price:''}:{t:t.replace(TAG_END,'').trim(),price};
}
/** 「도시락 22,000원」 → {t:'도시락', price:'22,000원'}. 값이 없으면 price는 빈 글이고, 한 상품에 값이 여럿이라 하나로 말할 수 없으면 many다. */
function priced(piece,deep=0){
  const side=deep<4?endAside(piece):null;
  if(side){
    if(!side.head)return priced(side.aside,deep+1);
    // 괄호 앞에 값이 있으면 그 값이다. 없으면 괄호 안에 크기 하나와 값 하나(1호 43,000원)만 있을 때 그대로 값으로 적는다. 값이 없는 괄호는 이름의 한 부분이다.
    const out=priced(side.head,deep+1);if(out.price||out.many)return out;
    const notes=pieces(side.aside).map(said=>{const row=priced(said,deep+1);return {said,paid:!!(row.price||row.many||PAID.test(said)),fits:!!row.price&&sized(row.t)};}).filter(note=>note.paid);
    if(!notes.length)return {t:piece,price:''};
    const fits=notes.filter(note=>note.fits),many=fits.length>1||notes.some(note=>!note.fits&&!EXTRA.test(note.said));
    return {t:out.t,price:fits.length===1&&!many?clip(fits[0].said,40):'',...(many?{many}:{})};
  }
  // 숫자 한가운데서 갈린 값(「2026 만원」의 026)은 값이 아니다
  let digits=TAIL.exec(piece);if(digits&&!digits[2]&&/\d[.,]?$/.test(digits[1]))digits=null;
  const spoken=SPOKEN.exec(piece),tail=spoken&&!(digits&&digits[1].length<=spoken[1].length)?spoken:digits;
  if(tail){
    const [,name,gap,money]=tail,per=/^\s?$/.test(gap)?PER.exec(name):null;
    // 「붕어빵 1500 - 2000원」은 범위인지 이름의 숫자인지 모른다
    if(/[-–—]/.test(gap)&&BARE_END.test(name))return {t:name.trim(),price:'',many:true};
    return per?tidy(per[1].replace(ENDING,'').trim(),clip(per[2]+gap+money,40)):tidy(name.replace(ENDING,'').trim(),clip(money,40));
  }
  const head=HEAD.exec(piece);return head?COND.test(head[2])?{t:'',price:''}:tidy(head[2].trim(),clip(head[1],40)):tidy(piece,'');
}
/** 한 칸의 줄마다 이름과 값. 이름 없이 값만 이어지면(「커트 2만원, 3만원」) 앞 상품의 값이 여럿이다. */
function rowsOf(text){
  const out=[];
  for(const piece of pieces(noReach(text))){
    const row=piece.length>200?{t:clip(piece,200),price:''}:priced(offReach(piece).replace(ETC,'')),last=out[out.length-1];row.t=row.t.replace(ETC,'').trim();
    if(!row.t&&row.price&&last?.t&&(last.price||last.many)){last.price='';last.many=true;}else if(row.t||row.price||row.many)out.push(row);
  }
  return out;
}
/** 파는 것 칸의 줄. 단위도 쉼표도 없는 서너 자리 수(비타민 1000)는 이름일 수 있으니, 같은 꼴이 둘 이상이고 단위를 적은 값이 하나도 없을 때만 값이다(소금빵 3500, 식빵 4500). */
function goodsRows(text){
  const rows=rowsOf(text),loose=rows.filter(row=>row.t&&/^\d{3,4}$/.test(row.price));
  if(loose.length<2||rows.some(row=>row.price&&!/^\d+$/.test(row.price)))for(const row of loose){row.t+=' '+row.price;row.price='';}
  return rows;
}
// 상품 이름의 낱말 가운데 값 줄의 이름이 덮는 자리(at)와, 상품 이름에 없는 낱말의 수(extra).
// 온 낱말로만 견준다: 1호는 11호가 아니고, 컵은 컵케이크가 아니다. 띄어쓰기만 다른 것(레터링케이크, 1 호)은 같은 말이다.
// 한 글자 낱말은 크기(소, 중, 대, 특)이거나 이름의 끝말일 때만 근거로 친다: 「펌」은 디지털 펌의 값이지만 「꽃」은 꽃 케이크의 값이 아니다.
function covers(name,label){
  const mine=words(name),its=words(label),tail=words(noAside(name)).pop(),at=new Set();let extra=0;
  const run=word=>{for(let i=0;i<mine.length;i++)for(let j=i,said='';j<mine.length&&said.length<word.length;j++){said+=mine[j];if(said===word)return [i,j];}return null;};
  for(const word of run(its.join(''))?[its.join('')]:its){
    const hit=/^[가-힣]$/.test(word)&&!/[소중대특]/.test(word)&&word!==tail?null:run(word);
    if(hit)for(let i=hit[0];i<=hit[1];i++)at.add(i);else extra++;
  }
  return {at,extra};
}
// 값 칸에서 그 상품의 값. 어느 값인지 조금이라도 모르면 비운다: 남의 값을 붙이느니 빈칸이 낫다.
function costOf(name,goods,costs){
  const mine=nameKey(name);if(!mine)return '';
  // 이름이 똑같은 다른 상품이 파는 것에 있으면 그 상품의 값이다(「소금빵 3,500원」은 소금빵 세트의 값이 아니다). 괄호 속 설명은 떼고도 견준다.
  const same=new Set([mine,nameKey(noAside(name))]),others=new Set(goods.flatMap(row=>[nameKey(row.t),nameKey(noAside(row.t))]).filter(key=>key&&!same.has(key)));
  const rows=costs.filter(row=>row.t&&(row.price||row.many)&&!others.has(nameKey(row.t))).map(row=>({...row,...covers(name,row.t)}));
  // 맞는 줄이 여럿이면 나머지를 모두 품은 줄만 쓴다. 이 상품에 더 가까운데 다른 말이 섞인 줄(「커피 원두 200g」)이 있어도 비운다.
  const fits=rows.filter(row=>row.at.size&&!row.extra),best=fits.filter(row=>fits.every(one=>[...one.at].every(i=>row.at.has(i))));
  if(!best.length||best.some(row=>row.many||row.price!==best[0].price)||rows.some(row=>row.extra&&row.at.size>best[0].at.size))return '';
  return best[0].price;
}
export const priceOf=(name,sheet)=>{const s=sureSheet(sheet);return costOf(name,goodsRows(s.goods),rowsOf(s.price));};
export const GOODS_MAX=6;
/** 파는 것에서 이번에 광고할 것 후보. [{t, price}] — 문장이거나 너무 긴 줄은 상품 이름이 아니라서 뺀다. */
export function goodsOf(sheet){
  const s=sureSheet(sheet),goods=goodsRows(s.goods),costs=rowsOf(s.price),out=[],seen=new Map([[nameKey(s.name),null]]);let many=false;
  for(const row of goods){
    // 괄호 속 설명이 문장이거나 이름이 너무 길어지면 괄호를 떼고 이름만 쓴다.
    const t=([...row.t].length>40||SAYS.test(row.t.replace(/[)\]]+$/,'')))&&endAside(row.t)?.head||row.t,key=nameKey(t);
    if(!key||[...t].length>40||/^(?:\d+|[소중대특])$/.test(key)||SAYS.test(t)||!row.price&&NOTICE.test(t)||COND.test(t))continue;
    if(seen.has(key)){const twin=seen.get(key);if(twin&&row.price&&twin.price!==row.price)twin.price='';continue;}
    if(out.length===GOODS_MAX)break;
    const item={t,price:row.price||(row.many?'':costOf(t,goods,costs))};many=!!row.many;seen.set(key,item);out.push(item);
  }
  // 상품 하나에 이름 없는 값 하나면 그 값이다.
  if(out.length===1&&!many&&!out[0].price&&costs.length===1&&costs[0].price&&!costs[0].t)out[0].price=costs[0].price;
  return out;
}
/** 고를 것이 하나라도 있나(상품 이름이나 가게 이름) */
export const canPick=sheet=>!!(sureSheet(sheet).name||goodsOf(sheet).length);
/** 고른 이름이 가게 이름이면 가게 전체 광고다 */
export const isWholeShop=(name,sheet)=>{const shop=nameKey(sureSheet(sheet).name);return !!shop&&nameKey(name)===shop;};
/** 고른 것의 값. 가게 전체면 비우고, 목록에 있으면 그 줄의 값(모르면 빈 글), 목록에 없는 이름이면 값 칸에서 찾는다. 서버의 읽기와 화면의 예비 초안이 같이 쓴다. */
export function pickedPrice(name,sheet){if(isWholeShop(name,sheet))return '';const hit=goodsOf(sheet).find(item=>nameKey(item.t)===nameKey(name));return hit?hit.price:priceOf(name,sheet);}
/** 이 의뢰가 가게 전체 광고인가: 광고할 것의 이름이 한 장의 가게 이름이나 의뢰서에 고쳐 적은 가게 이름과 같다. 화면과 서버가 같이 쓴다. */
export const wholeAd=(answers,sheet)=>!!nameKey(answers.name)&&[sheet?.name,answers.company].some(name=>nameKey(name)===nameKey(answers.name));
/** 한 장으로 읽은 초안(read)의 값을 지금 한 장에서 다시 본다. */
const adPrice=(answers,read,sheet)=>wholeAd(answers,sheet)?'':pickedPrice(read?.name,sheet);

// 한마디(영상에 뜨는 글)는 한글이 들면 28자, 아니면 56자까지다(영어 문장은 같은 자리에 글자가 두 배쯤 든다, 12-14). 쪽 · 손님 글 · AI 답이 같은 법을 쓴다(검수 GA9).
export const URLISH=/https?:\/\/|www\.|[a-z0-9-]+\.(?:com|net|org|kr|co|io|shop|store|me)\b/i;
export const lineMax=text=>/[가-힣]/.test(text)?28:56;
export const fitsLine=text=>text.length>=2&&text.length<=lineMax(text)&&!URLISH.test(text);
/** 사장님이 적은 한 줄 소개를 고치지 않고 쓰는 한마디 후보. 길이가 맞지 않거나 링크가 들었으면 빈 글이다. */
export function ownLine(sheet){const text=clip(sureSheet(sheet).line,200).replace(/[.。]+$/,'');return fitsLine(text)?text:'';}
/** 한 장의 짧은 표. 같은 글이면 같은 값이라, 읽기 결과(read.mark)가 지금 한 장으로 읽은 것인지 견줄 때 쓴다. */
export function sheetMark(sheet){let n=0x811c9dc5;for(const ch of JSON.stringify(cleanSheet(sheet)))n=Math.imul(n^ch.codePointAt(0),0x01000193)>>>0;return n.toString(36);}
/** 읽기 결과에서 한 장의 글을 그대로 옮긴 자리(값, 한 줄 소개)를 지금 한 장에 맞춘다. 고친 한 장을 들고 와도 옛 값이 남지 않게, 의뢰서를 열 때와 서버가 접수할 때 같이 쓴다. 읽은 한 장 그대로면 손대지 않는다. */
export function readOnSheet(read,answers,sheet){
  if(!read||!countLines(sheet)||read.mark===sheetMark(sheet))return read;
  const mine=ownLine(sheet),lines=(Array.isArray(read.lines)?read.lines:[]).filter(Boolean),whole=read.from==='sheet';
  return {...read,...(whole?{price:adPrice(answers,read,sheet)}:{}),
    ...(whole||lines.some(item=>item.own)?{lines:[...lines.filter(item=>!item.own&&nameKey(item.t)!==nameKey(mine)),...(mine?[{t:mine,why:'',own:true}]:[])]}:{})};
}
/** 고쳐 온 한 장(now): 앞 한 장(was)의 글이 글자 그대로 남은 답(가게 전체 광고의 이름, 특징, 한마디)만 새 글로 바꾼다. 손님이 고치거나 읽기가 다듬은 글은 둔다. 하나라도 바뀌면 참이다. */
export function followSheet(answers,now,was){
  let moved=false;const turn=(key,before,next)=>{if(before&&answers[key]===before&&next!==before){answers[key]=next;moved=true;}};
  const name=clip(sureSheet(now).name,120);if(name)turn('name',clip(sureSheet(was).name,120),name);
  turn('facts',featsOf(was).join('\n'),featsOf(now).join('\n'));turn('oneThing',ownLine(was),ownLine(now));
  return moved;
}

// 가게 전체 광고의 종류: 손님이 찾아가는 가게면 매장(place), 온라인으로만 팔면 회사와 브랜드(brand). 회사 광고가 더 길고 비싸니, 가를 근거가 없으면 매장이다.
// 근거가 되는 말만 본다: 「2주차 발송」의 주차, 「전 지역 택배」의 역, 테이블 조명, 온라인 예약과 온라인 후기는 근거가 아니다. 「택배 불가」, 「방문은 받지 않고」처럼 아니라고 한 말은 지우고 본다.
const NO=String.raw`(?:없|불가|금지|제외|사양|중단|종료|사절|준비\s?중|어렵|힘들|힘듭|곤란|안\s(?!내|전)\S|안(?:돼|됩|되|됨|해|합|함|하|받)|못(?!난)|(?:받|하|보내|되|팔|부치|드리|나가|열)지\s?(?:않|못|마)|[xX×✕✖❌](?![\p{L}\p{N}]))[^\n,.;\s]*`;
// 매장이나 택배와 아니라는 말 사이에 올 수 있는 말. 다른 말이 끼면 그 말을 두고 한 말이다: 「매장에 주차장이 없습니다」, 「택배 발송 후 교환 불가」.
const AMID=String.raw`[\s은는이가을를도의로에잘]|에서|으로|따로|별도|아직|현재|지금|직접|당분간|일절|전혀|서비스|운영|이용|판매|구매|주문|접수|전국|당일|새벽|국내|해외|포장|(?:보내|부치|하|받)기`;
const NOSHOP=String.raw`(?:매장|방문|픽업|수령|오프라인)(?:${AMID}|매장|방문|픽업|수령|상담|영업|손님|고객|응대){0,12}?`,NOSEND=String.raw`(?:(?:택배|배송|발송)(?!\s?[비료])|온라인|인터넷)(?:${AMID}|택배|배송|발송){0,12}?`;
const SHUT=new RegExp(String.raw`${NOSHOP}${NO}|\bno\s(?:\w+\s){0,2}(?:visit|pick|walk)\w*`,'giu'),UNSENT=new RegExp(String.raw`${NOSEND}${NO}|\b(?:no|not|don'?t|doesn'?t)\s(?:\w+\s){0,2}(?:ship|deliver)\w*`,'giu');
const VISIT=/매장|방문|픽업|직접\s?수령|찾아오|찾아와|찾으러|오시는|오셔|들러|들르|(?:^|[^\d\s])\s*주차(?!별)|테이블\s?\d|좌석|출구|간판|visit|pick\s?up|walk-?in|parking/imu,NEAR=/동네|골목|근처|이웃|지나가|지도/u;
const NOSTORE=new RegExp(String.raw`(?:매장|오프라인)(?:${AMID}|매장|영업){0,12}?(?:없|(?:하|열)지\s?않)|무점포|online[\s-]?only`,'iu');
const TASK='(?:예약|상담|접수|문의|신청|주문|리뷰|후기|검색)',WEBTASK=new RegExp(String.raw`(?:온라인|인터넷)(?:으로|에서)?만?\s?(?:${TASK}|카페|설치|가입|통신)|${TASK}[은는을이가]?\s?(?:온라인|인터넷)(?:으로|에서)?만?`,'gu');
const WEBSHOP=/온라인|인터넷|스마트\s?스토어|쇼핑몰|자사몰|쿠팡|online/iu,WEBONLY=/(?:택배|배송|발송)(?:로|으로)?만|온라인\s?(?:전용|판매|(?:으로|에서)?만)/u,SHIP=/택배|배송|발송|스마트\s?스토어|쇼핑몰|자사몰|쿠팡|shipping/iu;
// 찾아가야 하는 곳(HOUSE)과, 온라인으로 팔 수도 있는 곳(STORE)
const HOUSE=/카페|커피숍|식당|레스토랑|음식점|분식|(?:떡|꽃|밥|빵|술|횟|고깃|치킨|피자)집|베이커리|주점|미용실|이발|헤어\s?(?:숍|샵|살롱)|네일\s?(?:숍|샵|아트)|왁싱|피부\s?(?:과|관리)|마사지|병원|의원|치과|약국|학원|교습소|공부방|독서실|필라테스|요가원|헬스장|체육관|연습장|숙소|펜션|호텔|민박|게스트\s?하우스|사진관|스튜디오|세탁소|정비소|노래방|당구장|볼링장|서점|책방|안경점|편의점|정육점|cafe|restaurant|salon|clinic|hospital|gym|bakery|hotel|academy/iu,STORE=/가게|상점|공방|방앗간|시장|마트|판매점|수선|수리/u;
export function shopKind(sheet){
  const s=sureSheet(sheet),join=(...rows)=>rows.filter(Boolean).join('\n'),type=String(s.type||'').replace(WEBTASK,' '),house=HOUSE.test(type);
  const said=join(s.type,s.line,s.goods,s.who,s.way,s.act,s.terms);
  if(VISIT.test(said.replace(SHUT,' ')))return 'place';
  if(NOSTORE.test(said)||WEBSHOP.test(type)||!house&&WEBONLY.test(said.replace(UNSENT,' ').replace(WEBTASK,' ')))return 'brand';
  return !house&&!STORE.test(type)&&!NEAR.test(said)&&SHIP.test(join(s.line,s.goods,s.act,s.terms).replace(UNSENT,' '))?'brand':'place';
}

// 먹고 마시는 가게인지는 「무슨 가게인지」 한 줄로만 본다. 파는 것까지 보면 향수의 과일 향도 음식이 된다.
const NIGHTS=/이자카야|포차|호프|주점|(?:술|맥줏)집|와인\s?바|칵테일|위스키|하이볼|펍/u;
const EATS=/카페|커피|다방|찻집|식당|레스토랑|음식|분식|뷔페|푸드|먹거리|(?:밥|국숫|고깃|횟)집|국밥|국수|김밥|도시락|반찬|김치|두부|만두|떡(?!메)|빵|제과|베이커리|디저트|케이크|쿠키|과자|마카롱|도[넛너]|초콜릿|아이스크림|빙수|간식|정육|한우|치킨|피자|버거|초밥|족발|보쌈|생선|수산|해산물|샌드위치|샐러드|수제청|잼|한과|약과|과일|청과|과수원|농원|사과|감귤|쌀|곡물|참기름|젓갈|cafe|café|coffee|restaurant|bakery|cakes?\b|bread|food/iu;
/** 먹고 마시는 가게의 장면(의뢰서 SCENES의 이름표): 술과 밤에 여는 가게는 바, 그 밖의 먹는 가게는 나무 식탁, 먹는 가게가 아니면 빈 글이다. 추천이 쉬어도 떡과 반찬이 침구 위에 놓이지 않게 한다. */
export function shopScene(sheet){const type=String(sureSheet(sheet).type||'');return NIGHTS.test(type)?'bar':EATS.test(type)?'table':'';}

/** 고르는 까닭과 확인한 근거에서 특징으로 쓸 마디 넷(4~60자). AI가 쉬어도 초안의 특징 칸이 비지 않게 서버의 읽기와 화면의 예비 초안이 같이 쓴다. */
export function featsOf(sheet){const s=sureSheet(sheet);return [...new Set([s.why,s.proof].filter(Boolean).flatMap(text=>text.split(/\s*\n\s*|,\s+|[.!?]\s+/)).map(item=>clip(item.replace(/[.!?。]+$/,''),200)))].filter(item=>item.length>=4&&item.length<=60).slice(0,4);}

// 의뢰서에서 한 장으로 채우는 칸(한 줄 소개와 고르는 까닭은 읽기가 한마디와 특징으로 다듬어 채운다). 글자 한도는 서버 normalizeRequestAnswers와 같다.
const FILL=Object.freeze({company:100,audience:300,avoidNote:300});
/** 빈칸을 한 장으로 채운다. 이미 적은 칸은 그대로 두고, 앞에 들고 온 한 장(old) 그대로인 칸만 새 한 장으로 바꾼다. 하나라도 바뀌면 참이다. only를 주면 그 칸만 본다. */
export function fillFromSheet(answers,sheet,old=null,only=null){
  const now=sheetTo('pulse',sureSheet(sheet)),was=old?sheetTo('pulse',sureSheet(old)):{};let moved=false;
  for(const [key,max] of Object.entries(FILL)){
    if(only&&!only.includes(key))continue;
    const next=clip(now[key],max),before=clip(was[key],max),cur=String(answers[key]||'');
    if(cur!==next&&(!cur.trim()||before&&cur===before)){answers[key]=next;moved=true;}
  }
  return moved;
}
/** 한 장은 빼고 보낼 때: 화면에 보이지 않는 칸(피할 것)이 한 장에서 온 그대로면 함께 뺀다. 손님이 보고 고칠 수 있는 칸은 남긴다. */
export function dropFromSheet(answers,sheet){const mine=clip(sheetTo('pulse',sureSheet(sheet)).avoidNote,FILL.avoidNote);if(mine&&answers.avoidNote===mine)answers.avoidNote='';}
