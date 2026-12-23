'use strict';
const {hasSecret,kstDay}=require('./solio-design-common.cjs');
const {business}=require('./solio-opportunity-model.cjs');

// Offline nearest-neighbour classifier. Only fixed examples are indexed.
const corpus={
  purchase:['구매 방법','얼마에요','얼마인가요','판매 일정','가격이 궁금해요','이용 요금','어디서 사나요','구독료가 있나요','49만원 구매','구입하려면','유료 맞춤 설정','맞춤 설정 상담','상담 신청','결제는 어디서 하나요'],
  payment:['결제 확인','결제가 안돼요','카드 승인','승인 대기','돈이 빠져나갔어요','결제했는데 안 열려요','입금 확인','주문 대기','중복 결제'],
  refund:['환불','결제 취소','카드 취소','돈 돌려받기','환불 처리 상태','주문 취소','구매를 취소하고 싶어요','취소 신청'],
  setup:['초기 설정','업종 입력','사업 정보','처음 시작','세팅 방법','설정 실패','설정이 안돼요','상품 등록','상호 설정','사업자 정보 수정'],
  backup:['백업','복원','기기 변경','컴퓨터를 바꾸고 싶어요','자료 옮기기','파일 복구','자료 복원','내보내기','가져오기','새 PC 이전'],
  notice:['공고 찾기','공고 검색','지원 사업 검색','모집 공고','직접 입력','지원 자격','원문 보기','신청 마감','공고 추가'],
  profit:['원가','이익 계산','얼마나 남나요','손익 분기점','비용 계산','판매 수량','고정비','마진 확인'],
  account:['로그인','계정 변경','로그아웃','아이디','다른 회원','인증 실패','계정이 달라요','회원 가입'],
  error:['오류','오류가 나요','작동하지 않아요','연결 실패','새로 고침','먹통','화면이 멈췄어요','네트워크 문제','앱이 안 열려요'],
  report:['보고서','성과 확인','활동 요약','절약한 시간','시간 계산','저장한 업무','최근 한 달','진행 상황','서류 준비율']
};
function grams(s){
  const v=s.toLowerCase().replace(/[^가-힣a-z0-9]/g,'');
  const set=new Set();
  for(const n of [2,3])for(let i=0;i<=v.length-n;i++)set.add(v.slice(i,i+n));
  return set;
}
const samples=Object.entries(corpus).flatMap(([k,v])=>v.map(s=>[k,grams(s)]));
const weights=new Map();
for(const [,set] of samples)for(const g of set)weights.set(g,(weights.get(g)||0)+1);
function weight(g){return Math.log(1+samples.length/(weights.get(g)||1))}
// Domain words carry more evidence than shared endings like "어디서" or "안돼요".
// 결제를 하려고 묻는 말은 값을 묻는 말과 같다. 이미 한 결제를 확인하는 말은 payment에 둔다.
const toPay=/결제(?:는|은|를)?(?:(?:어디서|어떻게)[하해할]|하고싶|하려면)/;
const anchors={purchase:new RegExp('구매|가격|요금|얼마|구입|구독료|맞춤설정|상담신청|49만|'+toPay.source),payment:/결제|입금|카드|승인/,
  refund:/환불|취소|돌려받/,setup:/설정|세팅|사업정보|업종|상호/,backup:/백업|복원|복구|옮기|이전|기기변경/,
  notice:/공고|모집|지원사업|신청마감|지원자격/,profit:/원가|이익|수량|손익|마진|비용|고정비/,
  account:/로그인|로그아웃|계정|아이디|회원/,error:/오류|먹통|멈췄|네트워크|새로고침/,
  report:/보고서|성과|활동요약|절약|진행상황/};
const filler=/(?:이|가)?\s*안\s*(?:돼요|돼|됩니다|되네요|됐어요|됨)|알려\s*주세요|하고\s*싶어요|어떻게|하나요|주세요|할까요|방법이|궁금해요|싶습니다|되나요|할래요|해주세요/g;
function classify(text){
  const v=text.normalize('NFKC');
  const screened=v.replace(/(?<!\d)(?:19|20)\d{2}([-./])(?:0[1-9]|1[0-2])\1(?:0[1-9]|[12]\d|3[01])(?!\d)/g,' ');
  if(hasSecret(v)||/@|(?:\d[\s.-]*){7}|[가-힣]*(?:주민번호|계좌번호|인증번호|비밀번호)\s*[:=]|https?:\/\//iu.test(screened))return 'private';
  if(/(?:저장|검색|불러오기|붙여넣기|열기|업로드|다운로드)(?:이|가|을|를)?(?:안[돼되됐]|실패|오류|할수없)/.test(v.replace(/\s+/g,'')))return 'error';
  const query=grams(v.replace(filler,''));
  if(!query.size)return 'unknown';
  const scores={};
  for(const [label,set] of samples){
    let match=0,total=0;
    for(const g of set){
      total+=weight(g);
      if(query.has(g))match+=weight(g);
    }
    if(match) scores[label]=Math.max(scores[label]||0,match/Math.sqrt(total*Math.max(4,query.size*3.6)));
  }
  const compact=v.replace(/\s+/g,'');
  const keys=Object.keys(anchors).filter(k=>anchors[k].test(compact));
  const unique=keys.filter(k=>!(keys.includes('refund')&&['purchase','payment'].includes(k))&&
    !(keys.includes('profit')&&k==='purchase'&&compact.includes('얼마'))&&
    !(k==='setup'&&compact.includes('맞춤설정'))&&!(k==='payment'&&toPay.test(compact)));
  if(unique.length===1&&scores[unique[0]]>=0.09)return unique[0];
  if(!unique.length&&!/구입|사나요|얼마|카드|빠져|주문|시작|등록|입력|컴퓨터|PC|파일|가져오|내보내|검색|자격|원문|마감|얼마나|남나|인증|작동|연결|열려|시간|저장|한달|서류/i.test(compact))return 'unknown';
  const [[label,score]=[],[,second=0]=[]]=Object.entries(scores).sort((a,b)=>b[1]-a[1]);
  return score>=0.23&&score-second>=0.025?label:'unknown';
}
const segments=[
  ['cake',/제과|베이커리|케이[크키]|디저트|제빵/],
  ['lesson',/교육|학원|수업|강의|레슨|과외/],
  ['video',/영상|촬영|비디오|유튜브/],
  ['shop',/소매|쇼핑몰|의류|온라인몰|스마트스토어|전자상거래/],
  ['service',/서비스|미용|상담|컨설팅|디자인|관리실/]
];
function report(canon,board,at){
  const {industry,product,target}=business(canon);
  const match=s=>segments.find(([,rx])=>rx.test(s));
  const segment=(match(industry)||match(product)||['general'])[0];
  const today=Date.parse(kstDay(at));
  let recent=0,active=0,prepared=0,remaining=0,lastDay=null,gap=null;
  for(const {form,updated} of board.items){
    if(form.status==='active')active++;
    for(const d of form.docs)d.done?prepared++:remaining++;
    const time=Date.parse(updated);
    if(!Number.isFinite(time)||time>at)continue;
    const date=kstDay(time),days=(today-Date.parse(date))/86400000;
    if(days<30)recent++;
    if(gap===null||days<gap){lastDay=date;gap=days}
  }
  const recovery=Boolean(board.recovery);
  const signal=recovery?'recovery':gap===null?'new':gap>=30?'month':gap>=7?'week':'resume';
  return {segment,product,target,total:board.items.length,recent,active,prepared,remaining,lastDay,gap,signal,
    recovery,alerts:board.alerts.slice(0,3)};
}
module.exports={classify,report};
