// 수령 확인 직후 짧은 후기와 공개 동의(2026-12-05): 고객이 최종 묶음을 받았다고 누른 뒤 세 문항과 공개 범위를 남긴다.
// 후기는 묶음 열쇠(deliveryKey)마다 한 건이고, 고객은 자기 글만 보고, 직원 마감 카드는 공개 범위에 맞춘 후기 카드 초안을 받는다.
// 후기는 마감을 막지 않는다(client-closeout의 checks · canClose와 따로 논다). 보존 기한이 끝나 의뢰를 지우면 함께 지워진다(RETIRE_KEEP 밖).
// Node 기본 모듈만 쓴다(운영 컨테이너에 node_modules가 없다).

export const CONSENT_VALUES=Object.freeze(['private','anonymous','named']);
export const DELIVERY_REVIEW_LIMIT=50;
const INPUT_KEYS=['beforeWorry','helpfulPoint','changeAfter','consent','displayName'];
const CONSENT_LABEL=Object.freeze({private:'비공개(내부 참고용)',anonymous:'업종·익명 공개 동의',named:'브랜드명 공개 동의'});
// 의뢰서 업종(REQUEST_KINDS) → 사람을 가리키지 않는 업종 이름. 손님이 적은 상호 · 이름 · 연락처는 쓰지 않는다.
const KIND_LABEL=Object.freeze({food:'음료·식품',beauty:'화장품·뷰티',fashion:'패션·잡화',living:'생활용품·가전',app:'앱·웹 서비스',place:'매장·공간',brand:'브랜드·기업'});
const fail=(message,status=400)=>Object.assign(new Error(message),{status});
const records=value=>Array.isArray(value)?value:[];
const day=value=>{const at=Date.parse(value);return Number.isFinite(at)?new Date(at+9*3600000).toISOString().slice(0,10):'';};

// 비었으면 '', 글이 아니면 오류. 문장은 부르는 자리마다 고정 글로 던진다(손님 길 오류 문장 영어 대조 — pulse-i18n-server-errors.test.mjs).
function str(value){
  if(value===undefined||value===null)return '';
  if(typeof value!=='string')throw fail('입력 내용을 다시 봐 주세요.');
  return value.trim();
}

export function normalizeDeliveryReviewInput(input){
  if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(key=>!INPUT_KEYS.includes(key)))throw fail('입력 내용을 다시 봐 주세요.');
  const beforeWorry=str(input.beforeWorry),helpfulPoint=str(input.helpfulPoint),changeAfter=str(input.changeAfter);
  if(beforeWorry.length>600)throw fail('처음 신경 쓰였던 점은 600자 안쪽으로 적어 주세요.');
  if(!helpfulPoint)throw fail('가장 도움이 됐던 점을 적어 주세요.');
  if(helpfulPoint.length>1000)throw fail('가장 도움이 됐던 점은 1000자 안쪽으로 적어 주세요.');
  if(changeAfter.length>600)throw fail('달라진 점은 600자 안쪽으로 적어 주세요.');
  const consent=input.consent===undefined||input.consent===null||input.consent===''?'private':input.consent;
  if(!CONSENT_VALUES.includes(consent))throw fail('공개 범위를 다시 골라 주세요.');
  // 브랜드명은 이름 공개 동의일 때만 남긴다 — 동의를 거두면 이전 이름도 지운다(직원 초안에 남지 않게).
  let displayName='';
  if(consent==='named'){
    displayName=str(input.displayName);
    if(!displayName)throw fail('공개할 브랜드 이름을 적어 주세요.');
    if(displayName.length>80)throw fail('공개할 브랜드 이름은 80자 안쪽으로 적어 주세요.');
  }
  return {beforeWorry,helpfulPoint,changeAfter,consent,displayName};
}

export function deliveryReviewEntry(row,deliveryKey){
  if(!deliveryKey)return null;
  return records(row?.deliveryReviews).findLast(entry=>entry?.deliveryKey===deliveryKey)||null;
}

// 동시 수정 확인용 표시(r112 GA1): 같은 밀리초에 저장 · 철회가 겹쳐도 단조 증가하는 version으로 옛 화면의 재전송을 가려낸다. version이 없는 옛 기록은 updatedAt만 쓴다.
export function deliveryReviewStamp(entry){
  if(!entry)return '';
  const updatedAt=typeof entry.updatedAt==='string'?entry.updatedAt:'';
  const version=Number.isInteger(entry.version)&&entry.version>0?entry.version:0;
  return version?`${updatedAt}#${version}`:updatedAt;
}

export function customerDeliveryReview(row,deliveryKey){
  const entry=deliveryReviewEntry(row,deliveryKey);if(!entry)return null;
  const {beforeWorry='',helpfulPoint='',changeAfter='',consent='private',displayName='',submittedAt=null,updatedAt=null}=entry;
  return {beforeWorry,helpfulPoint,changeAfter,consent:CONSENT_VALUES.includes(consent)?consent:'private',displayName:consent==='named'?displayName:'',submittedAt,updatedAt,stamp:deliveryReviewStamp(entry)};
}

// 앞선 묶음의 후기(v2-r3 GA8): 최종본이 더해져 묶음이 바뀌어도 고객이 이전 후기를 열어 고치거나 동의를 거둘 수 있게 묶음 열쇠와 고객 본인 글만 내린다(최신순, 저장 상한 DELIVERY_REVIEW_LIMIT 안 전부 — v2-r4 GA10).
// 서버(client-projects submitDeliveryReview)는 이 열쇠와 updatedAt으로 고친다. 직원 초안 · 내부 표시는 내리지 않는다.
export function customerEarlierDeliveryReviews(row,deliveryKey){
  const at=entry=>{const value=Date.parse(entry.updatedAt||entry.submittedAt);return Number.isFinite(value)?value:0;};
  const latest=new Map();
  for(const entry of records(row?.deliveryReviews))if(entry&&typeof entry.deliveryKey==='string'&&entry.deliveryKey&&entry.deliveryKey!==deliveryKey)latest.set(entry.deliveryKey,entry);
  return [...latest.values()].sort((a,b)=>at(b)-at(a)).map(entry=>({deliveryKey:entry.deliveryKey,...customerDeliveryReview(row,entry.deliveryKey)}));
}

const escapeRegExp=value=>value.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
const EMAIL_RE=/(?:mailto:)?[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/gi;
// +82 (0)10-… 처럼 국가 번호 뒤에 (0)을 붙인 국제 표기도 잡는다(설계 검토 B-3).
// (02) 1234-5678 · 02) 1234-5678처럼 지역번호를 괄호로 감싼 표기도 잡는다(r112 GA4). 여는 괄호는 닫는 괄호와 짝일 때만 먹어 "(02-1234-5678)"의 바깥 괄호는 남긴다.
// 개인 전화번호는 앞뒤가 숫자가 아닐 때만 잡는다 — 주소 경로의 긴 주문 번호(/orders/202601012345678) 안에서 번호 조각을 떼어 가리지 않는다(r112-r4 GA1).
const PERSONAL_PHONE_RE=/(?<!\d)(?:\+?82[-.\s]?(?:\(0\)[-.\s]?)?(?:1[016789]|2|[3-6]\d|70|80|50\d)|\(0(?:1[016789]|2|[3-6]\d|70|80|50\d)\)|0(?:1[016789]|2|[3-6]\d|70|80|50\d)\)?)[-.\s]?\d{3,4}[-.\s]?\d{4}(?!\d)/g;
const PHONE_RE=new RegExp(`${PERSONAL_PHONE_RE.source}|\\b1[568]\\d{2}[-.\\s]?\\d{4}\\b`,'g');
// 주소는 한글 도메인 · 한글 계정 경로까지 통째로 잡는다(v2-r3 GA2). 영문 주소 바로 뒤에 붙은 한글 조사(https://brand.co에서)만 redactUrl이 살린다.
// 쉼표 앞에서 멈춘다 — 연락처 칸의 https://brand.test/contact,김유리에서 쉼표 뒤 이름을 살려 가린다(v2-r4 GA3).
const URL_RE=/(?:https?:\/\/|www\.)[^\s<>(),]+/gi;
// 복합 조사(에서만 · 으로도 · 에서는)까지 조사로 본다(v2-r4 GA6).
const PARTICLE_RE=/^(?:에서(?:만|는|도|부터|까지)?|으로(?:만|는|도|부터|까지)?|로(?:만|는|도|부터|까지)?|에(?:만|는|도|서|서는|서도|서만)?|은|는|이|가|을|를|도|와|과|의|까지|부터|이나|나|이랑|랑|하고|처럼|보다|마다|만|뿐)$/;
// 쿼리 · 조각 · 계정(?, #, =, &, @)이 있는 주소는 뒤 한글도 값으로 보고 통째로 가린다(v2-r4 GA8: ?customer=이랑).
const URL_TAIL_RE=/^((?:https?:\/\/|www\.)[^\s<>(),가-힣?#=&@]+)([가-힣]+)([.,!?…]*)$/i;
// 가린 자리 표시를 받아 주소를 가린다 — 영문 주소 뒤 한글이 조사일 때만 조사(와 그 뒤 문장 부호)를 남기고, 주소 안에 한글이 있으면 통째로 가린다.
const redactUrl=(match,mark)=>{const m=URL_TAIL_RE.exec(match);return m&&PARTICLE_RE.test(m[2])?mark+m[2]+m[3]:mark;};
// 본문에 적은 SNS 계정(@moonlight_bakery). 전자우편은 먼저 가려지고, 앞에 영숫자가 붙은 @는 계정으로 보지 않는다(설계 검토 B-3).
const HANDLE_RE=/(?<![A-Za-z0-9._%+-])@[A-Za-z0-9_][A-Za-z0-9._-]{2,}/g;
// 점과 영문 라벨이 있어야 걸린다 — 'AI' 같은 낱말은 걸리지 않는다(v2-r2 GA6: brand.co 같은 짧은 끝 이름도 가린다).
const DOMAIN_RE=/(?<![A-Za-z0-9@._-])(?:[A-Za-z0-9-]+\.)+(?:com|net|org|kr|co\.kr|or\.kr|go\.kr|io|im|ai|app|shop|store|site|test|me|tv|biz|info|dev|gg|co|cc|so|to|us|uk|jp|cn|eu|xyz|pro|studio|agency|design|media|works|link|page|live|cloud|online|company)(?![A-Za-z0-9-])(?:\/[^\s<>()가-힣]*)?/gi;
// 'great.So we'처럼 소문자 낱말 뒤 마침표 다음에 대문자로 시작한 두 글자 낱말이 오고, 그 뒤가 띄어쓴 영어 낱말일 때만 문장 경계로 보고 남긴다(설계 검토 B-4).
// 바로 뒤에 한글 조사가 붙은 dalbitbakery.Ai에도는 도메인으로 보고 가린다(v2-r3 GA3).
// 실제 영어 문장을 여는 낱말만 남긴다 — dalbitbakery.Ai 같은 도메인은 가린다(v2-r4 GA9).
const SENTENCE_TLD=new Set(['So','To','Me','Us']);
const redactDomain=(match,after='')=>{const m=/^(?:[a-z0-9-]+\.)+([A-Z][a-z])$/.exec(match);return m&&SENTENCE_TLD.has(m[1])&&/^\s+[A-Za-z]/.test(after)?match:'[비공개]';};
const URL_LIKE=/^(?:https?:\/\/|www\.)/i;
// 일반 플랫폼 · 예시 호스트의 첫 라벨은 상호가 아니므로 낱말로 등록하지 않는다(설계 검토 B-1).
const PLATFORM_LABELS=new Set(['naver','google','daum','kakao','youtube','youtu','instagram','tiktok','facebook','threads','twitter','notion','drive','docs','forms','smartstore','brand','store','shop','cafe','blog','link','linktr','vimeo','dropbox','github','gmail','outlook','example','test','localhost']);
// 첫 경로 칸이 계정 이름인 SNS · 스토어 호스트와, 계정이 아닌 예약 경로.
const ACCOUNT_HOSTS=new Set(['instagram.com','smartstore.naver.com','brand.naver.com','blog.naver.com','youtube.com','tiktok.com','threads.net','x.com','twitter.com','facebook.com','pf.kakao.com','linktr.ee']);
const RESERVED_PATHS=new Set(['p','reel','reels','stories','explore','watch','shorts','channel','c','user','users','posts','products','category','search','share','about','help','home','login','signup','live','playlist','videos','feed','events','groups','pages','marketplace','shop','store','item','items','product','article','blog','news','support','settings','privacy','terms','status','i','hashtag','discover','direct','accounts','tv','clips']);
// youtube.com은 @계정 또는 /c · /user · /channel 다음 칸만 계정으로 본다 — /playlist · /live · /shorts · /watch 같은 경로는 계정이 아니다(v2-r3 GA4 · GA7).
const YOUTUBE_ACCOUNT_PREFIX=new Set(['c','user','channel']);
// 등록 도메인 라벨을 고를 때 끝 두 칸을 한 덩어리로 보는 나라별 2단계 접미사(v2-r3 GA6 · v2-r4 GA5: com.br 같은 접미사도 포함).
const SECOND_LEVEL_RE=/^(?:co|com|or|org|go|gov|ne|net|ac|edu)\.[a-z]{2}$/;
// 하위 도메인이 손님 상호인 공용 호스팅(dalbitbakery.github.io → dalbitbakery, v2-r4 GA5). google.com은 여기에 없어 maps.google.com의 maps는 등록하지 않는다.
const TENANT_HOSTS=new Set(['github.io','gitlab.io','notion.site','vercel.app','netlify.app','pages.dev','web.app','firebaseapp.com','tistory.com','blogspot.com','wordpress.com','wixsite.com','imweb.me','cafe24.com','myshopify.com','shopify.com','framer.website','webflow.io','squarespace.com','carrd.co','modoo.at']);
// maps.google.com의 maps 같은 하위 도메인이 아니라 등록 도메인(google)의 라벨을 돌려준다.
function registrableLabel(bareHost){
  const parts=bareHost.split('.').filter(Boolean);
  const tail=parts.slice(-2).join('.');
  if(parts.length>=3&&(TENANT_HOSTS.has(tail)||SECOND_LEVEL_RE.test(tail)))return parts.at(-3);
  return parts.length>=2?parts.at(-2):'';
}
// 연락처 · 담당자 칸에서 사람 이름이 아닌 직책 · 호칭 낱말.
const TITLE_WORDS=new Set(['담당자','팀장','대표','매니저','과장','대리','부장','실장','이사','님','씨','원장','상무','전무','선생님','교사','강사']);
const ASCII_TOKEN=/^[A-Za-z0-9._-]+$/;
// 의뢰서 없이 들어온 프로젝트의 자리표시 고객 이름 — 낱말로 쪼개 가리면 본문의 평범한 낱말(고객 · 확인 · 필요)까지 가려진다(r112 CA1).
const PLACEHOLDER_NAMES=new Set(['고객 확인 필요']);
// 익명 공개 초안에서는 답변 본문 안에 고객이 자연스럽게 적은 상호·담당자 실명·승인자 실명·연락처·주소를 가린다(12-05 검수 GA4 · v2 GA2).
// 등록 주소는 통째 · 호스트 이름 · 자체 도메인 첫 라벨 · SNS 계정 경로만 쓴다 — 일반 사이트 경로(/ai, /shop)를 낱말로 쪼개면 본문의 평범한 낱말까지 가려진다(v2-r2 GA4).
function anonymousIdentifiers(row){
  const answers=row?.studio?.request?.answers||{};
  const urlFields=[answers.pageUrl,answers.driveUrl];
  // customerName은 상호(answers.company), answers.name은 프로젝트 제목이라 공백으로 쪼개지 않는 상호 · 제목 칸에 둔다(v2-r3 GA5).
  // 직접 접수 · 가져오기 프로젝트(의뢰서 없음)의 customerName에는 사람 이름 · 직함(김유리 대표)이 들어갈 수 있어 연락처처럼 이름을 뽑는다(v2-r4 GA2).
  const rawCustomerName=typeof row?.customerName==='string'?row.customerName.trim():'';
  const usableCustomerName=rawCustomerName&&!PLACEHOLDER_NAMES.has(rawCustomerName)?rawCustomerName:'';
  const request=row?.studio?.request,directName=!request&&!!usableCustomerName;
  const contactFields=[row?.contact,answers.contactName,answers.approverName,answers.email,answers.phone,...(directName?[usableCustomerName]:[])];
  const brandFields=[...(directName||!usableCustomerName?[]:[usableCustomerName]),row?.title,answers.name,answers.company,answers.brand,answers.product,answers.endCard];
  const seen=new Set(),tokens=[];
  const push=text=>{if(text.length>=2&&!seen.has(text.toLowerCase())){seen.add(text.toLowerCase());tokens.push(text);}};
  const add=item=>{
    if(typeof item!=='string')return;
    const text=item.trim();
    push(text);
    if(text.includes('@')){const local=text.split('@')[0].trim();if(local.length>=3)push(local);}
  };
  const addUrl=item=>{
    if(typeof item!=='string')return;
    const text=item.trim();if(!text)return;
    add(text);
    let url=null;
    try{url=new URL(/^https?:\/\//i.test(text)?text:'https://'+text);}catch{url=null;}
    const host=url?.hostname.toLowerCase()||'';
    if(!host)return;
    const bareHost=host.startsWith('www.')?host.slice(4):host;
    add(host);add(bareHost);
    if(ACCOUNT_HOSTS.has(bareHost)){
      const segs=url.pathname.split('/').filter(Boolean).map(seg=>{try{return decodeURIComponent(seg);}catch{return seg;}});
      let account='';
      if(bareHost==='youtube.com'){
        if(segs[0]?.startsWith('@'))account=segs[0].slice(1);
        else if(YOUTUBE_ACCOUNT_PREFIX.has(segs[0]?.toLowerCase()))account=segs[1]||'';
      }else{
        // 첫 칸이 @로 시작하면 계정 이름이 분명하다 — 예약 경로 목록과 겹쳐도 가린다(v2-r4 GA4: tiktok.com/@clips).
        const rawSeg=segs[0]||'',explicitAt=rawSeg.startsWith('@');
        account=explicitAt?rawSeg.slice(1):rawSeg;
        if(!explicitAt&&RESERVED_PATHS.has(account.toLowerCase()))account='';
      }
      if(account.length>=3)add(account);
      return;
    }
    const sld=registrableLabel(bareHost);
    if(sld.length>=4&&!PLATFORM_LABELS.has(sld))add(sld);
  };
  for(const item of urlFields)addUrl(item);
  // 의뢰서가 있어도 customerName이 직책 · 호칭으로 끝나면 그 앞의 이름도 가린다(김유리 대표 → 김유리).
  if(request&&usableCustomerName){const m=/^(.+?)\s+(?:대표|팀장|실장|부장|과장|대리|매니저|담당자|님|씨|원장|이사|상무|전무|선생님|교사|강사)$/.exec(usableCustomerName);if(m)push(m[1].trim());}
  for(const item of contactFields){
    if(typeof item!=='string'||!item.trim())continue;
    // 주소 · 전자우편 · 전화번호를 먼저 떼어 낸 뒤 남은 글에서 이름을 뽑는다 — "홍길동 010-…", "홍길동/hong@…", "홍길동(마케팅팀)" 모두 "홍길동"이 남는다(설계 검토 B-2).
    for(const mail of item.match(EMAIL_RE)||[])add(mail.replace(/^mailto:/i,''));
    const noMail=item.replace(EMAIL_RE,' ');
    for(const link of noMail.match(URL_RE)||[])addUrl(link);
    for(const link of noMail.replace(URL_RE,' ').match(DOMAIN_RE)||[])addUrl(link);
    for(const phone of item.match(PHONE_RE)||[])add(phone);
    const rest=item.replace(EMAIL_RE,' ').replace(URL_RE,' ').replace(DOMAIN_RE,' ').replace(PHONE_RE,' ');
    const whole=rest.replace(/\s+/g,' ').trim();
    if(whole&&!/[·|,\n()[\]{}/]/.test(whole)&&!TITLE_WORDS.has(whole))push(whole);
    for(const part of rest.split(/[·|,\n()[\]{}/]+|\s+/)){const text=part.trim();if(text.length>=2&&!TITLE_WORDS.has(text))push(text);}
  }
  for(const item of brandFields){
    if(typeof item!=='string')continue;
    if(URL_LIKE.test(item.trim())){addUrl(item);continue;}
    add(item);
    // 상호 · 제목 칸은 일반 공백으로 쪼개지 않는다("AI 제품 소개 영상"의 AI · 영상은 남긴다). 결합 구분자와 앞뒤가 띄어진 빗금만 나눈다.
    if(/[·|,\n]|\s\/\s/.test(item))for(const part of item.split(/[·|,\n]+|\s+\/\s+/)){if(URL_LIKE.test(part.trim()))addUrl(part);else add(part);}
  }
  return tokens.sort((a,b)=>b.length-a.length);
}
// 브랜드명 공개 초안(r112 GA3): 브랜드명 · 브랜드 주소 · SNS 계정은 공개 범위라 남기고, 담당자 개인 전자우편 · 전화번호만 자동으로 가린다.
// 브랜드 이름 공개 초안은 웹 주소를 남기고 전화번호만 가린다. 주소 · 도메인을 한 번에 먼저 잡아 통째로 넘겨, https://15881234.example.test 안의 숫자가 대표번호로 깨지지 않게 한다(r112-r2 GA3).
// 주소의 호스트는 그대로 두고, 경로 · 쿼리 · 조각(/contact/010-..., ?tel=010-...)에 든 개인 전화번호만 가린다(r112-r3 GA1).
// 경로 · 쿼리에는 대표번호 규칙을 쓰지 않는다 — ?productId=15881234 같은 상품 번호가 대표번호로 깨지지 않는다(r112-r4 GA1).
const CONTACT_OR_LINK_RE=new RegExp(`${URL_RE.source}|${DOMAIN_RE.source}|${PHONE_RE.source}`,'gi');
const LINK_HOST_SPLIT_RE=/^((?:https?:\/\/|www\.)?[^/?#\s<>(),]+)(.*)$/i;
function redactPersonalContacts(text){
  if(!text)return '';
  return text.replace(EMAIL_RE,'[비공개]').replace(CONTACT_OR_LINK_RE,match=>{
    if(!/[A-Za-z]/.test(match))return '[비공개]';
    const m=LINK_HOST_SPLIT_RE.exec(match);
    return m&&m[2]?m[1]+m[2].replace(PERSONAL_PHONE_RE,'[비공개]'):match;
  });
}
function redactAnonymousText(text,row){
  if(!text)return '';
  // 전자우편을 먼저 가린다 — 주소 규칙이 먼저 돌면 ella@www.example.test의 www. 뒤만 가려져 앞부분이 남는다(v2-r2 GA2). 계정(@…)은 전자우편 · 주소 다음에 가린다.
  // 가린 자리는 잠시 한글이 아닌 표시(U+E000)로 둔다 — 주소 규칙이 한글 조사 앞에서 멈추므로 주소 안의 가린 전자우편에서 끊기지 않게 한다.
  const MARK='\uE000';
  let out=text.replace(EMAIL_RE,MARK).replace(URL_RE,match=>redactUrl(match,MARK)).replace(HANDLE_RE,MARK).replace(DOMAIN_RE,(match,offset,full)=>redactDomain(match,full.slice(offset+match.length))===match?match:MARK).replace(PHONE_RE,MARK).replaceAll(MARK,'[비공개]');
  for(const token of anonymousIdentifiers(row)){
    const parts=token.split(/\s+/).filter(Boolean).map(escapeRegExp);
    if(!parts.length)continue;
    // 영문 토큰은 낱말 경계로만 가린다 — 전자우편 앞부분 info가 information을 가리지 않는다(설계 검토 B-4).
    const body=parts.join('\\s*'),pattern=ASCII_TOKEN.test(token)?'(?<![A-Za-z0-9])'+body+'(?![A-Za-z0-9])':body;
    out=out.replace(new RegExp(pattern,'gi'),'[비공개]');
  }
  return out;
}

export function staffDeliveryReview(row,deliveryKey){
  const review=customerDeliveryReview(row,deliveryKey);if(!review)return null;
  const publishable=review.consent==='anonymous'||review.consent==='named',consentLabel=CONSENT_LABEL[review.consent];
  const kind=KIND_LABEL[row?.studio?.request?.answers?.kind];
  const attribution=review.consent==='named'?review.displayName:review.consent==='anonymous'?(kind?kind+' 고객님':'고객님'):'비공개';
  const clean=value=>review.consent==='anonymous'?redactAnonymousText(value,row):review.consent==='named'?redactPersonalContacts(value):value;
  const before=clean(review.beforeWorry),helpful=clean(review.helpfulPoint),after=clean(review.changeAfter);
  const textBody=publishable?[
    `[${attribution} 후기 초안]`,
    ...(before?[`처음 걱정: ${before}`]:[]),
    `도움이 된 점: ${helpful}`,
    ...(after?[`달라진 점: ${after}`]:[]),
    `공개 동의: ${consentLabel} (${day(review.updatedAt||review.submittedAt)})`,
    ...(review.consent==='anonymous'?['※ 익명 공개 동의예요. 게시 전 본문에 상호나 개인정보가 남지 않았는지 한 번 더 확인해 주세요.']:[]),
    ...(review.consent==='named'?['※ 브랜드명 공개 동의예요. 게시 전 본문에 담당자 실명·연락처 같은 개인정보가 남지 않았는지 한 번 더 확인해 주세요.']:[]),
  ].join('\n'):'비공개 후기예요. 내부 참고로만 보고 외부에 공개하지 마세요.';
  return {...review,publishable,consentLabel,attribution,caseStudyDraft:{publishable,consentLabel,attribution,text:textBody}};
}
