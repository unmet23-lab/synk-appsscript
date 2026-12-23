// 보도자료의 문맥으로 확인 순서를 정한다. 예산, 구매 의사나 수익을 추정해 거래 단계로 올리지 않는다.
export function cues(s){
 const lines=String(s).normalize('NFKC').split(/[!?\n。]|(?<!\d)\.(?!\d)/)
   .filter(x=>!/(?:취소|중단|종료|마감|미정|검토 중|계획 없|아니|않|무관|대행 서비스|솔루션 제공|광고 없이|광고비 없이)/.test(x));
 const has=re=>lines.some(v=>re.test(v));
 return {
  creative:has(/(?:광고\s*(?:영상|소재)|브랜드\s*필름|영상\s*제작|콘텐츠\s*제작|숏폼).{0,24}(?:입찰|파트너 모집|외주|제안 요청|제작사 모집)/),
  campaign:has(/(?:브랜드|마케팅|광고|디지털|프로모션)\s*캠페인.{0,24}(?:시작|전개|진행|공개|집행)|(?:광고|영상 광고|TV CF).{0,8}(?:집행|온에어)/),
  channel:has(/(?:팝업스토어|기획전|사전\s*예약|라이브\s*커머스|신규 입점|단독 판매|사전 판매|팝업 스토어)/),
  series:has(/(?:시리즈|라인업|신규 색상|신규 모델|리뉴얼|[2-9]\d*\s*종\s*출시)/)
 };
}
export function segment(title){
 if(/화장품|스킨케어|립스틱|립밤|립틴트|뷰티|세럼|코스메틱|파운데이션/.test(title))return '뷰티';
 if(/충전|카메라|전자기기|가전|키보드|무선|헤드폰|이어폰|프린터|노트북|스마트워치/.test(title))return '전자제품';
 if(/앱|플랫폼|서비스|솔루션|구독형|소프트웨어|SaaS/.test(title))return 'IT 서비스';
 if(/식품|음료|커피|스낵|간식|레시피/.test(title))return '식품';
 if(/주방|생활용품|그라인더|조리|텀블러/.test(title))return '생활용품';
 return '기타';
}
export function assess(row,dates=1){
 const c=row.cues||cues(row.title),labels=[];
 let rank=0;
 for(const [k,label,w] of [['creative','제작 파트너 관련 문구',12],['campaign','광고 캠페인 언급',6],['channel','판매 행사나 판매처 언급',3],['series','제품군 확장 언급',1]]){
   if(c[k]===true){rank+=w;labels.push(label);}
 }
 if(dates>=2){rank++;labels.push('여러 날짜에 발표');}
 const category=segment(row.title);
 return {rank,category,basis:labels.join(', ')||'출시 소식만 확인',
  action:c.creative===true?'발주처와 모집 원문부터 확인':c.campaign===true||c.channel===true?'외부 제작 여부와 제안 접수처 확인':'후속 공고 관찰'};
}
export function orderTitles(items){
 return items.map(x=>[x,assess(x)]).sort((a,b)=>b[1].rank-a[1].rank+Number(b[1].category!=='기타')-Number(a[1].category!=='기타')).map(([x])=>x);
}

export function shortlist(items,cap=14){
 const ordered=orderTitles(items),top=ordered.filter(x=>assess(x).rank>=6).slice(0,cap);
 const seen=new Set(top.map(x=>segment(x.title)));
 for(const row of ordered){
  const type=segment(row.title);
  if(!seen.has(type)&&top.length<cap){seen.add(type);top.push(row);}
 }
 return orderTitles([...top,...ordered.filter(x=>!top.includes(x))].slice(0,cap));
}
