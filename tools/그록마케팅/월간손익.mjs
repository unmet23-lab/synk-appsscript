// 공개 공고의 월 물량 하한만 계산한다. 입금과 계약은 이 모델에서 만들지 않는다.
const risks=/보장.{0,5}(?:안\s*함|불가|없|않|어렵|하지|미정)|미보장|보장\s*[X×]|무료|무급|성과급|건별로\s*상이|최대|수수료|인센티브|조회수|수익\s*배분|이월|검수\s*(?:완료|통과)|추가비|차감|촬영\s*(?:포함|필수)|무제한|면접|대면|재촬영|매입|수정\s*협의|프로젝트\s*전체|월\s*총|전체\s*물량|팀\s*전체|나누어|분배|인당\s*상이|최대치|총액|별도\s*정산|조건부|부터\s*협의/;
const notFixed=/보장.{0,8}(?:없|않|아님|불가|어렵|미정|못|하지|안\s*됨)|보장\s*(?:X|×)|미보장|보장하지|변동|예정|예상|평균|상황에 따라|협의 후|성과에 따라|테스트.{0,15}(?:이후|후에|통과)|가능성|추후|조정될|시범|정도|내외|희망|수습|전환|월\s*(?:고정|최소)?\s*\d+\s*(?:편|건|개).{0,12}(?:가능|협의|조건부)|보장\s*(?:안|어려|불확실)/i;
export function monthly(body,rate){
  const volume=[...body.matchAll(/(?<![0-9])(?:매월|월간|매달|월)\s*(?:최소|평균|고정|약|기본|최대)?\s*(\d{1,3})\s*(?:(?:편|건|개)?\s*[~～〜-]\s*(\d{1,3})\s*)?(편|건|개)(?!당|월|사|소|\s*(?:채널|계정|업체|브랜드|광고주|고객|팀|매장|이상\s*경력))/g)];
  const mixed=/분당|버전당|개당\s*\d|훅\s*변형.{0,15}\d+\s*만|여러\s*분야|\d+\s*개\s*분야/.test(body)||
    new Set([...body.matchAll(/(?:편당|건당|건별|작품당)\s*(?:최소|최저)?\s*([\d,.]+)\s*(만|천)?\s*원/g)].map(m=>m[1]+(m[2]||''))).size>1;
  if(mixed)return {state:'단가 분리',note:'편당, 분당, 추가 버전별 가격을 나누고 담당할 작업의 물량 확인'};
  if(!volume.length)return null;
  const [text,lo,hi]=volume[0],count=Number(lo);
  if(volume.length!==1||!count||hi&&Number(hi)<count||risks.test(body)||/최대/.test(text)||!rate.low||!Number.isFinite(rate.net))
    return {state:'조건 확인',note:'보장 편수와 같은 범위의 기본 단가, 추가 비용과 지급 조건 확인'};
  const maxMinutes=Math.max(0,Math.floor((rate.low*7/10-10000)/500));
  const tail=body.slice(volume[0].index+text.length).trim();
  const fixed=!notFixed.test(body)&&(!hi||/최소/.test(text))&&!/아닙|미확정|취소|건마다|전제|보장할 수 없|협의에 따라|조건 충족|이상 시|할 경우|미달|첫 달만|최초 1개월/.test(body)&&(/^(?:은|는|의|을|를)?\s*(?:물량\s*)?(?:보장|고정|확정)(?:합니다|됩니다|입니다|한다|됨|임)?(?:[.,!\s]|$)/.test(tail)||/월\s*고정/.test(text)&&!/^(?:[~～〜-]|이상|이하|가능|제작\s*가능|작업\s*가능|해낼|가능자)/.test(tail));
  const net=rate.net*count,hours=rate.hours*count;
  return {state:fixed?'공고상 고정':'가정',count,maxMinutes,upper:Number(hi||lo),net,hours,revenue:rate.low*count,
    profitable:net>0&&rate.net>=rate.low*0.3, fixed};
}
export function monthlyNote(rate){
  const m=rate?.monthly;
  if(!m)return '';
  if(m.note)return m.state+' 필요. '+m.note+'. 월 잔액 계산 보류.';
  return m.state+' 물량 기준 월 '+m.count+'편, '+m.hours+'시간, 세전 예상 잔액 '+m.net.toLocaleString('ko-KR')+'원. '+
    (m.fixed?'계약과 가용 시간 확인 필요.':'편수 보장 미확인. 계약액으로 합산하지 않음.')+
    (m.maxMinutes?' 잔액률 30% 기준 조율과 수정 포함 편당 '+m.maxMinutes+'분 이내.':'');
}
// 같은 진행 단계에서만 정렬한다. 수익 기준을 충족하는 반복 대행사 의뢰부터 보고 월 잔액과 시간을 함께 표시한다.
export function salesRank(row){
  const a=row?.estimate,m=a?.monthly,agency=row?.tags?.includes('대행사 발주 근거');
  if(!a||a.grade==='손익 보류'||m?.note||m&&!m.profitable)return 0;
  if(m?.profitable&&m.fixed&&m.count>=1)return (agency?75:50)+Math.min(9,m.net/500000);
  // 보장되지 않은 물량의 가정 금액은 순위에 쓰지 않는다.
  if(m?.profitable&&m.count>1)return (agency?35:10)+Number(a.grade==='우선 검토')*4;
  if(a.grade==='우선 검토')return (agency?30:10)+(row.tags?.includes('정기 협업 언급')?10:0);
  return 0;
}
