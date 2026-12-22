// 두 공개 의뢰 게시판의 목록은 탐색 입구로만 사용한다. 상태, 기한, 예산은 상세 글에서 확인한다.
import {publicUrl,key} from './선별.mjs';
export const boards=['https://www.filmmakers.co.kr/productionrequest','https://creativebox.kr/recruit'];
export function isBoard(url){
  return typeof url==='string'&&/^https:\/\/(?:[\w-]+\.)*(?:filmmakers\.co\.kr|creativebox\.kr|wishket\.com)(?:\/|$)/i.test(url);
}
export function plain(html){
  return html.replace(/<(script|style|noscript|template|nav|footer)\b[^>]*>[\s\S]*?<\/\1>/gi,' ')
    .replace(/<!--[\s\S]*?-->|<[^>]*>/g,' ').replace(/&nbsp;|&#160;/gi,' ').replace(/&amp;/gi,'&')
    .replace(/&quot;/gi,'"').replace(/&#39;/gi,"'").replace(/\s+/g,' ').trim();
}
const target=/브랜드|광고|커머스|홍보|제품|기업|전시|쇼핑|대행사|프로덕션|외주|광고주|콘티 제공|소재 변형|베리에이션|배리에이션|리사이징|리사이즈|월 정산|물량 초과/;
export const video=/유튜브.{0,15}편집|영상|숏폼|쇼츠|릴스|필름|컷\s*편집|후반\s*작업|동영상|모션그래픽|video/i;
export const request=/의뢰|(?<!(?:재|제\s*3\s*자|2\s*차)\s*)외주(?!\s*(?:불가|금지))|제작\s*(?:요청|용역)|제안\s*요청|입찰|(?:업체|제작사|제작자|편집자|파트너|전문가|포스트\s*프로덕션|팀).{0,12}(?:모집|찾|구합|구함|모십)|(?:편집자|편집 가능하신 분|제작자|파트너)(?:을|를)?\s*(?:찾|모집|구하|구합|모십|구함)|견적\s*요청|\brfp\b/i;
export const invalid=/채용|정규직|계약직|출연자|모델\s*모집|상근|일반\s*채용|편집.{0,14}해\s*드립니다|제작해\s*드립니다|상시\s*등록|아르바이트|인턴\s*모집|구직|제작해\s*드|제작합니다|견적\s*안내|현물만|제품만\s*제공|무보수|체험단|공모전|인재풀|협력사\s*풀|무료\s*편집|무페이|(?<!(?:재|제\s*3\s*자|2\s*차)\s*)외주\s*(?:금지|불가)|AI.{0,16}(?:금지|불가|받지 않|허용하지 않)|종료된|마감된 의뢰|마감됨|\[(?:전체\s*)?마감\]|(?:마감|접수)\s*종료|조기\s*마감되|(?:모집|접수|지원)\s*(?:종료|완료)|마감했|마감되었|applications? closed|careers?|job description/i;
const remote=/온라인\s*\/\s*상관없음|원격|재택|비대면|(?:원본|소스).{0,8}(?:전달|제공)|remote/i;
const urgent=/납기 임박|긴급|교체|급구|일정 지연|납품 차질/;
// 발주 주체와 직접 작업 의무는 독립이다. 광고주가 대행사를 찾는다는 말은 자기소개가 아니다.
const agencySelf=/(?:대행사|프로덕션)\s*(?:입니다|인\s*저희|로서|인\s*당사)|(?:저희|당사|우리)\s*(?:는|가|은)?[^.!?]{0,28}(?:대행사|프로덕션)(?:로|를)\s*(?:운영|활동)/;
// 상호가 들어간 자기소개만 인정한다. 발주자가 광고대행사를 찾는 문구와 과거 경력은 분리한다.
const namedAgency=/(?:안녕하세요[,.!，。\s]*|저희(?:는|가)?\s*|^)(?:광고|마케팅)\s*(?:대행사|에이전시)\s+[가-힣a-z0-9]{2,20}(?:입니다|에서(?:는)?\s*(?:직접\s*)?(?:광고주|유튜브|영상|편집자|콘텐츠|숏폼|광고\s*영상))/i;
const agencyHiring=/(?:대행사|프로덕션)에서\s*(?:직접\s*)?(?:광고주|외주|영상|편집자|숏폼|릴스|협력|제작사|파트너)[^.!?]{0,36}(?:모집|구합|찾습|의뢰합|모십)/;
const seeking=/(?:대행사|프로덕션)(?:를|을|와|과|도)?\s*(?:선정|모집|구합|구함|찾|추천|지원|입찰|교체)|(?:대행사|프로덕션)\s*(?:아닙니다|가\s*아니|가\s*아닌)/;
const directOnly=/(?:재\s*(?:외주|위탁|하청)|대리\s*작업|(?:제\s*3\s*자|2\s*차)\s*(?:위탁|외주))[^.!?]{0,12}(?:금지|불가|불허|허용하지|안\s*됩|없이|않습)|본인\s*(?:직접\s*)?(?:작업|편집)\s*필수/;
const handoff=/광고주\s*(?:촬영|영상|원본|소스|자료)|(?:콘티|기획안|원본|소스)\s*(?:을|를)?\s*(?:제공|전달)|소재\s*(?:변형|[베배]리에이션)|리사이[즈징]|월\s*정산|물량\s*초과|화이트\s*라벨/;
export function buyerType(body){
  if(seeking.test(body)&&!agencySelf.test(body)&&!/(?:대행사|에이전시)이자\s*브랜드사/.test(body))return '';
  if(/(?:마케팅|광고)\s*(?:대행사|에이전시)이자\s*브랜드사/.test(body))return '겸업';
  if(/(?:마케팅|광고|디지털)\s*(?:대행사|에이전시|회사)\s*(?:입니다|이자|로서|에서)|우리는 광고 회사이지만/.test(body))return '광고대행사';
  if(/제작하는.{0,16}스튜디오입니다|(?:제작사|프로덕션)입니다/.test(body))return '제작사';
  return '';
}
export function agencyBuyer(body){
  if(invalid.test(body))return false;
  // 제작사 교체 대상이나 과거 직장에 대한 언급보다 발주자 본인의 명시적인 소개를 우선한다.
  return !!buyerType(body)||agencySelf.test(body)||/(?:광고|마케팅)\s*에이전시\s*입니다|(?:광고|브랜드).{0,12}영상.{0,8}제작하는[^.?!]{1,20}스튜디오입니다/.test(body)||(!seeking.test(body)&&(agencyHiring.test(body)||namedAgency.test(body)));
}
const payment=/\d[\d,.]*\s*(?:만|천)?\s*원|유료|유상|건당\s*(?:기본\s*)?제작비|(?:예산|제작비|단가|비용|페이)\s*(?:별도\s*)?협의/;
const applied=/접수\s*(?:방법|창구|주소|양식)|신청\s*(?:방법|하기|양식)|제출|지원\s*(?:시|방법|하기)|보내\s*주|제안\s*방법|양식으로 접수/;
const wishket=/^https:\/\/project\.wishket\.com\/project\/\d+\/$/;
const item=/^https:\/\/(?:www\.filmmakers\.co\.kr\/productionrequest|creativebox\.kr\/recruit)\/\d+$/;
export function candidates(html,site,full=false){
  const links=[];
  const re=site===boards[0]?/<a\b[^>]*href="\/productionrequest\/(\d+)(?:\?[^"]*)?"[^>]*>([\s\S]*?)<\/a>/gi:
    /<a\b[^>]*href="https:\/\/creativebox\.kr\/recruit\/(\d+)"[^>]*>([\s\S]*?)<\/a>/gi;
  for(const [,id,part] of html.matchAll(re)){
    const headline=plain(part);
    if(site===boards[0]&&!/모집 중/.test(headline)&&!full)continue;
    const hint=handoff.test(headline);
    if(!target.test(headline)&&!hint)continue;
    if(!video.test(headline)&&!(hint&&/편집/.test(headline)))continue;
    if(!full&&(invalid.test(headline)||/오늘 마감/.test(headline)))continue;
    const url=publicUrl(site+'/'+id);
    if(url&&item.test(url))links.push({url,...(full?{headline,closed:invalid.test(headline)||/마감됨/.test(headline)||site===boards[0]&&!/모집 중/.test(headline)}:{}),priority:Number(remote.test(headline))+2*Number(hint||agencyBuyer(headline))});
  }
  return links;
}
export function article(html,url){
  const main=html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)?.[1]??html;
  if(wishket.test(url)){
    const text=plain(main).split('유사 프로젝트 모집')[0];
    const at=text.search(/모집 중 외주 등록일자/);
    return at<0?'':text.slice(at).split('프로젝트 지원하기')[0]+(text.slice(at).includes('프로젝트 지원하기')?' 프로젝트 지원하기':'');
  }
  if(url.startsWith(boards[0]+'/')){
    const head=main.match(/<header\b[^>]*>([\s\S]*?)<\/header>/i)?.[1]||'';
    if(!/모집 중/.test(plain(head)))return '';
    // PC에서만 분류하며 머리말은 제목 외에 버린다.
    return plain(main.replace(head,()=>head.match(/<h1\b[^>]*>[\s\S]*?<\/h1>/i)?.[0]||''));
  }
  if(url.startsWith(boards[1]+'/')){
    const start=html.indexOf('class="rc_wrap1_ul2'),end=html.indexOf('id="bo_v_share"',start);
    if(start<0||end<=start)return '';
    const title=plain(html.slice(start,end).split('</ul>')[0].split('>').slice(1).join('>'));
    const details=html.slice(start,end).split('모집/근무조건')[1];
    return details?title+' '+plain(details).split('본 정보는 등록자가')[0].trim():'';
  }
  return plain(main.replace(/<header\b[^>]*>[\s\S]*?<\/header>/gi,' '));
}
export const noEditing=/(?:영상\s*)?편집\s*(?:업무|작업)?\s*(?:제외|미포함)/;
export function screen(body){
  if(noEditing.test(body))return {error:'편집 제외'};
  const flags=[];
  if(!video.test(body)||!request.test(body))return {error:'영상 제작 요청 미확인'};
  if(invalid.test(body))return {error:'접수 제한과 채용'};
  if(!payment.test(body))return {error:'제작 대가 미확인'};
  if(!applied.test(body))return {error:'지원 절차 미확인'};
  if(/(?:현장|방문|출장|상주|직접)\s*(?:촬영|근무).{0,8}(?:필수|의무)|상주 필수|촬영 필수/.test(body))return {error:'현장 인력 필수'};
  if(directOnly.test(body))flags.push('계약자 직접 수행 조건 확인');
  const meeting=/(?<!비)(?<!비\s)대면\s*(?:미팅|회의|면접)\s*필수/.test(body);
  if(meeting)flags.push('대면 미팅 필수');
  if(!remote.test(body))flags.push('원격 납품 미확인');
  if(/실적|포트폴리오/.test(body))flags.push('유사 실적 확인');
  if(/자격증|인증서|직접생산|전담\s*인력|전문\s*인력|상주|등록증/.test(body))flags.push('인력 및 자격 확인');
  if(!/AI\s*(?:활용|사용)?\s*(?:가능|허용)/i.test(body))flags.push('AI 허용 미확인');
  const buyer=agencyBuyer(body);
  const tags=[buyer?'대행사 발주 근거':'발주처 유형 확인',remote.test(body)?'원격 단서':'현장 여부 확인',
    ...['숏폼','브랜드','제품','전시','부스','엔지니어','조립','로봇','다국어','자막','편집','색보정','사운드','그래픽','원본','성과급'].filter(k=>body.includes(k))];
  if(/쇼츠|릴스/.test(body)&&!tags.includes('숏폼'))tags.push('숏폼');
  if(/본편|롱폼/.test(body))tags.push('본편 포함');
  if(/로그인 후 바로지원/.test(body))flags.push('로그인 후 접수 가능 여부 확인');
  if(/(?:2인|두 명).{0,30}제작팀|PD.{0,8}편집.{0,10}제작팀/i.test(body))flags.push('2인 제작팀 필요 여부 확인');
  if(/편집만\s*(?:진행할 경우|진행 시|의뢰|가능|맡)/.test(body))tags.push('편집 단독 조건');
  if(/북클럽|책을.{0,10}소개|도서 소개/.test(body))tags.push('도서 소개');
  if(/소리 없이|무음/.test(body))tags.push('음소거 상영 시 이해도 확인');
  if(/원본.{0,8}(?:제공|전달)|제공.{0,10}원본/.test(body))tags.push('촬영 원본 제공 단서');
  if(/광고주\s*(?:촬영|영상|원본|소스|자료)|(?:콘티|기획안)\s*(?:을|를)?\s*(?:제공|전달)/.test(body))tags.push('광고주 자료 또는 기획안 인계');
  if(/소재\s*(?:변형|[베배]리에이션)|리사이[즈징]|훅\s*변형/.test(body))tags.push('소재 변형');
  if(/월\s*정산|물량\s*초과|정기\s*발주/.test(body))tags.push('물량 또는 정산 조건');
  if(urgent.test(body))tags.push('납기 또는 교체');
  const priority=Number(remote.test(body))*3+Number(buyer)+Number(/숏폼|릴스|쇼츠/.test(body))
    +Number(/원본|소스 제공/.test(body))-Number(meeting)*3-flags.length;
  return {flags,priority,tags};
}
export const openDate=s=>s?.replace(/\s/g,'').replace(/\./g,'-').replace(/-(\d)(?=-|$)/g,'-0$1');
export function boardItem(url,doc){
  if(!(item.test(url)||wishket.test(url))||!doc?.됨||!doc.형식?.includes('html')||publicUrl(doc.끝주소)!==url)return null;
  const html=doc.글,body=article(html,url);
  if(!body)return null;
  if(wishket.test(url)){
    const post=body.match(/모집 중 외주 등록일자 (20\d\d\.\d\d\.\d\d)\. (.{8,90}?) 모집 마감일: (20\d\d\.\d\d\.\d\d)\./);
    if(!post||!body.includes('프로젝트 지원하기'))return null;
    return {url,date:openDate(post[1]),deadline:openDate(post[3]),evidence:post[2],lane:agencyBuyer(body)?'대행사':'중소기업',board:true};
  }
  const film=url.startsWith(boards[0]+'/');
  const date=film?html.match(/<time datetime="(\d{4}-\d\d-\d\d)/)?.[1]:html.match(/property="article:published_time" content="(\d{4}-\d\d-\d\d)/)?.[1];
  const deadline=openDate(film?body.match(/(\d{4}\.\s*\d\d?\.\s*\d\d?)\s*모집 마감/)?.[1]:
    body.match(/모집기간\s*\d{4}-\d\d-\d\d\s*~\s*(\d{4}-\d\d-\d\d)/)?.[1])||'';
  const evidence=film?plain(html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1]||''):body.split(' 급여 ')[0];
  const lane=agencyBuyer(body)?'대행사':'중소기업';
  return {url,date,deadline,evidence,lane,board:true};
}
export async function boardLinks(read,seen,errors,preferAgency=false,full=false){
  const lists=await Promise.all([...boards,boards[1]+'?page=2'].map(async site=>{
    try{
      const d=await read(site,{전체시한:10000,시한:7500});
      if(d?.됨&&d.형식?.includes('html')&&publicUrl(d.끝주소)===site)return candidates(d.글,site.split('?')[0],full);
    }catch{}
    errors.push(new URL(site).hostname+' 목록 미확인');
    return [];
  }));
  const ranked=[...new Map(lists.flat().sort((a,b)=>b.priority-a.priority).map(x=>[x.url,x])).values()]
    .filter(x=>!seen.has(key(x.url)));
  if(full)return ranked;
  const extra=preferAgency&&ranked[4]?.priority>=2;
  return ranked.slice(0,extra?5:4).map(x=>x.url);
}
