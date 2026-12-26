export class PulseError extends Error {
  constructor(message,status=0,code=''){super(message);this.name='PulseError';this.status=status;if(code)this.code=code;}
}
// 서버 오류 문장(다국어 판 1 · 11-09, 기획 12-2 「서버 오류」): 한국어 화면은 받은 문장 그대로다. 다른 언어는 손님 글이 끼는 동적 문장을
// 코드로(서버 pulse-requests.mjs의 SYNK_PULSE_…), 고정 문장은 그 한국어 문장을 키로 번역한다. 사전에 없으면 한국어 원문이 나온다.
// 의견 · 문의 글(client-projects customerAction — 칸 이름이 끼는 서버 문장)은 손님이 보낸 글 하나를 가리키는 고정 문장으로 옮긴다(판 2).
export const ERROR_CODE_TEXT=Object.freeze({SYNK_PULSE_MAIL_SAME:k('이미 이 주소로 알려 드리고 있어요.'),SYNK_PULSE_FILE_MISSING:k('올린 파일 하나를 찾지 못했어요. 지우고 다시 올려 주세요.'),SYNK_PULSE_INVALID_MESSAGE:k('보내실 글을 확인해 주세요. 3,000자까지 보낼 수 있어요.'),SYNK_PULSE_REQUIRED_MESSAGE:k('보내실 글을 적어 주세요.'),SYNK_PULSE_PERSONA_STALE:k('새 판이 도착했어요. 새 판을 보고 다시 확인해 주세요.'),
  // 판 4 내 모델 · 다시 쓰기(pulse-workspaces.mjs). 직원 길 code(연결 요청 · 동의 범위 · 참조)도 표에 둔다 — 서버가 SYNK_ code를 그대로 내리기 때문이다(직원 화면은 한국어 문장 그대로).
  SYNK_PULSE_PROOF:k('확인 시간이 지났거나 맞지 않아요. 화면에서 다시 시도해 주세요.'),SYNK_PULSE_ATTACH_STALE:k('내 모델에서 다시 골라 주세요. 로그인이 필요할 수 있어요.'),SYNK_PULSE_MODEL_UNUSABLE:k('지금은 이 모델로 의뢰할 수 없어요. 내 모델에서 상태를 확인해 주세요.'),
  SYNK_PULSE_MODEL_PAUSED:k('사용 중지된 모델이에요. 담당자가 중지를 먼저 풀고, 그 뒤 보관 동의를 새로 하셔야 다시 써요.'),SYNK_PULSE_REUSE_UNAVAILABLE:k('지금은 이 모델의 보관을 정할 수 없어요. 내 모델을 새로 불러와 주세요.'),SYNK_PULSE_REUSE_STALE:k('보관 조건이 바뀌었어요. 새 조건을 보고 다시 확인해 주세요.'),
  SYNK_PULSE_CLAIM_STALE:k('손님이 다시 요청해야 해요. 초대 링크가 바뀌었거나 닫힌 프로젝트예요.'),SYNK_PULSE_CONSENT_SCOPE:k('당사자 동의 범위 밖이에요. 새 당사자 동의를 받은 뒤 확인해 주세요.'),SYNK_PULSE_PERSONA_REFERENCED:k('이 인물을 쓰는 끝나지 않은 프로젝트나 의뢰가 있어요. 그 일을 먼저 끝내거나 정리해 주세요.'),
  // 보낸 지 하루가 넘은 초안(pulse-requests.mjs draftOf). 화면은 이 code를 받으면 기한 지난 초안으로 치지 않아, 같은 의뢰를 새로 만들지 않는다.
  SYNK_PULSE_REQUEST_SENT:k('이미 보낸 의뢰서예요. 받은 링크로 열어 주세요.'),
  // 접수를 쉬는 동안의 새 의뢰서 시작(pulse-requests.mjs start).
  SYNK_PULSE_INTAKE_PAUSED:k('지금은 잠시 접수를 쉬어요. 다시 열리면 이 화면에서 바로 시작하실 수 있어요.'),
  // 운영 조각 6-B: 영상 · 사진 제작 자리와 대기 자리가 모두 찼을 때 새 의뢰서 시작(409).
  SYNK_PULSE_INTAKE_FULL:k('지금은 예약이 찼어요. 자리가 나면 이 화면에서 다시 받아요.'),
  // 운영 조각 6-B: 자리 차례를 기다리는 건의 결제 요청을 자리 확인 없이 보냄(409 — 직원 결제 요청 창).
  SYNK_PULSE_SEAT_WAIT:k('이 건은 아직 제작 자리 차례가 아니에요. 결제 요청 창을 닫고 다시 열면 자리 경고가 떠요. 그걸 보고 보내 주세요.'),
  // 운영 조각 6-C: 알림 명단 등록(pulse-waitlist.mjs) — 그 사이 열림 · 메일 꺼짐 · 명단이 참(그 사이 쉬기로 바뀌면 위 INTAKE_PAUSED).
  SYNK_PULSE_WAITLIST_OPEN:k('그 사이 자리가 났어요. 이 화면에서 바로 시작하실 수 있어요.'),
  SYNK_PULSE_WAITLIST_OFF:k('지금은 메일 알림을 받을 수 없어요. 잠시 뒤 이 화면에서 다시 봐 주세요.'),
  SYNK_PULSE_WAITLIST_FULL:k('알림 명단이 찼어요. 이 화면에서 자리를 다시 봐 주세요.'),
  SYNK_PULSE_WAITLIST_BUSY:k('알림 요청이 많았어요. 한 시간쯤 뒤에 이 화면에서 다시 남겨 주세요.'),
  // 직원 결과 칸: 전용 주소 저장이 다른 창의 저장과 엇갈림(409 · pulse-marketing.mjs saveLinks). 화면은 이 code에만 「다시 불러오기」를 둔다.
  SYNK_PULSE_LINKS_STALE:k('그사이 다른 창에서 전용 주소를 바꿨어요. 새로 불러온 뒤 다시 저장해 주세요.')});
export const errorText=(message,code='')=>locale()==='ko'?message:Object.hasOwn(ERROR_CODE_TEXT,code)?t(ERROR_CODE_TEXT[code]):t(message);
export const serverError=(result,status,fallback)=>{const message=typeof result?.error==='string'?result.error:result?.error?.message||fallback,code=typeof result?.code==='string'?result.code:'';return new PulseError(errorText(message,code),status,code);};
// member(판 4): 고객 SYNK ID 회원 경로(/api/customer/*)는 직원 경로처럼 X-CSRF-Token을 쓴다. 보관 조건이 바뀐 409(SYNK_PULSE_REUSE_STALE)는 새 조건(offer)을 오류에 싣는다.
const cutOff=()=>Object.assign(new PulseError(t('연결하지 못했어요. 인터넷 연결을 확인한 뒤 다시 시도해 주세요.')),{offline:true});
// 문서나 발표 자료에서 붙여 넣은 글에는 보이지 않는 제어 글자가 섞인다(파워포인트의 줄 바꿈은 \u000b다). 서버는 그 글을 통째로 돌려보내, 까닭을 알 수 없는 채 저장도 보내기도 막혔다. 보내는 이 한 곳에서 빈칸으로 바꾼다(12-26 검수).
const plain=(key,value)=>typeof value==='string'?value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,' '):value;
// limit(12-26): 이 시간 안에 답이 다 오지 않으면 놓고 끊긴 것으로 친다. 옛 사파리는 한도로 끊긴 것도 AbortError로 알려서, 이름 대신 한도 신호가 울렸는지로 가린다.
export async function request(path,{body,csrf='',staff=false,member=false,file,headers={},signal,method,limit=0,keepalive=false}={}){
  if(!path.startsWith('/pulse/api/')&&!path.startsWith('/api/'))throw new PulseError(t('요청 주소를 확인해 주세요.'));
  let response;const timed=limit?globalThis.AbortSignal?.timeout?.(limit):null;
  try{response=await fetch(path,{method:method||(body!==undefined||file?'POST':'GET'),credentials:'same-origin',cache:'no-store',referrerPolicy:'no-referrer',signal:signal||timed||undefined,...(keepalive?{keepalive:true}:{}),headers:{...(body!==undefined?{'Content-Type':'application/json'}:{}),...(csrf?{[staff||member?'X-CSRF-Token':'X-Pulse-CSRF']:csrf}:{}),...headers},body:file|| (body!==undefined?JSON.stringify(body,plain):undefined)});}
  catch(error){if(error.name==='AbortError'&&!timed?.aborted)throw error;throw cutOff();}
  let torn=false;const result=await response.json().catch(error=>{if(error?.name==='AbortError'&&!timed?.aborted)throw error;torn=true;return {};});
  // 서버가 문장을 주지 않았을 때의 대신 글은 serverError(errorText)가 지금 언어로 옮긴다.
  // 읽거나 여는 요청에는 저장하지 못했다고 하지 않는다. 접수증에서 방을 열다 막힌 손님이 의뢰가 저장되지 않은 줄 알고, 나눔 링크를 연 분은 저장한 것이 없다(12-26).
  const reads=method?method==='GET':body===undefined&&!file||path.endsWith('/open');
  if(!response.ok){const error=serverError(result,response.status,reads?k('인터넷 연결을 확인한 뒤 다시 불러와 주세요.'):k('요청을 저장하지 못했어요. 다시 시도해 주세요.'));if(result?.offer&&typeof result.offer==='object')error.offer=result.offer;if(Array.isArray(result?.gone))error.gone=result.gone.filter(ref=>typeof ref==='string'&&/^media:[a-f0-9-]{36}$/.test(ref));throw error;}
  // 잘 받았다는 답이 오다 끊겨 본문을 읽지 못했다. 빈 답으로 넘기면 방이 없거나 저장된 것처럼 보인다(12-26 검수). 연결이 끊긴 것과 같게 알려 다시 누르시게 한다.
  if(torn&&response.status!==204)throw cutOff();
  return result;
}
// 마케팅 성과(11-16 계약 docs/마케팅/PULSE_마케팅성과_20261116/계약.md): 직원이 올린 리포트를 고객이 읽기만 한다. 두 GET 모두 고객 세션 쿠키로 그 프로젝트 하나만 본다.
// 스위치(features.marketing)가 꺼져 있으면 서버가 404를 낸다. 종류는 넷이고, 회차 이름은 서버가 정한 짧은 글자(20261116-1 · 2026-11)라 꼴이 다르면 부르지 않는다.
export const MARKETING_KINDS=Object.freeze(['memo','ai-search','competitor-ads','label-review','sales']);
export const marketingRunOk=value=>typeof value==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.-]{0,39}$/.test(value);
export const marketingList=({signal}={})=>request('/pulse/api/marketing',{signal});
// 인플루언서 광고 창(11-21 조각 ①): 고를 수 있는 채널 목록. 스위치가 꺼졌거나 고를 채널이 없으면 서버가 404를 낸다.
export const peopleList=({signal}={})=>request('/pulse/api/people',{signal});
export function marketingReport(kind,run,{signal}={}){
  if(!MARKETING_KINDS.includes(kind)||!marketingRunOk(run))return Promise.reject(new PulseError(t('요청 주소를 확인해 주세요.'),400));
  return request(`/pulse/api/marketing/report?kind=${encodeURIComponent(kind)}&run=${encodeURIComponent(run)}`,{signal});
}
// 링크 토큰, 링크 전체, 짧은 초대코드(12-18 · 대소문자 · 띄어쓰기 · 하이픈 무시)를 받는다. 코드는 K7M3-Q9X2-HT4P 꼴로 돌려주고 서버가 같은 규칙으로 다시 읽는다.
export function parseInvite(value){
  const text=String(value||'').trim();if(/^[A-Za-z0-9_-]{16,500}$/.test(text))return text;
  const code=formatInviteCode(text);if(code)return code;
  try{const url=new URL(text);if(!['https:','http:'].includes(url.protocol))return '';const token=new URLSearchParams(url.hash.slice(1)).get('invite');return /^[A-Za-z0-9_-]{16,500}$/.test(token||'')?token:formatInviteCode(token||'');}catch{return '';}
}
// 미디어(media:true)는 이 서비스 주소 말고는 SYNK 공개 미디어 CDN만 받는다(12-07): cdn.synk.im 전체와, GCS 공개 버킷 둘의 경로 접두사.
// 사용자정보 · http · 다른 호스트 · 다른 버킷은 그대로 막는다. 접두사는 URL이 정규화한 href(점 경로가 풀린 뒤)에 맞춘다.
export const MEDIA_CDN_PREFIXES=Object.freeze(['https://cdn.synk.im/','https://storage.googleapis.com/synk-cdn-media-unmet25/','https://storage.googleapis.com/synk-public-cdn-media/']);
export function safeUrl(value,{media=false}={}){
  if(typeof value!=='string'||!value||/[\u0000-\u0020]/.test(value))return '';
  try{const url=new URL(value,location.origin);if(url.username||url.password)return '';if(url.origin===location.origin&&['http:','https:'].includes(url.protocol))return url.href;if(!media&&url.protocol==='https:')return url.href;if(media&&url.protocol==='https:'&&MEDIA_CDN_PREFIXES.some(prefix=>url.href.startsWith(prefix)))return url.href;return '';}catch{return '';}
}
// 「파일 받기」 링크의 주소(12-23). 카카오톡 같은 앱 안 브라우저(embedded)는 링크의 download 표시를 따르지 않아, 받는 대신 그 자리에서 재생된다.
// 그 안에서만 이 서비스가 내는 파일에 ?download=1을 붙여 서버가 손님에게 보이는 이름의 첨부로 내리게 한다(server.mjs · studio-media.mjs).
// 다른 브라우저는 download 표시로 잘 받으니 주소를 바꾸지 않는다. 이미 나간 PC 앱은 물음 꼬리가 붙은 파일 주소를 내려받지 않는다(desktop/src/pulse-app.cjs pulseAppDownloadLimits).
export function saveUrl(href,embedded=false){
  if(!href||!embedded)return href||'';
  try{const url=new URL(href,location.origin);return url.origin===location.origin&&url.pathname.startsWith('/pulse/api/')&&!url.search&&!url.hash?url.href+'?download=1':href;}catch{return href;}
}
// 내려받을 때 파일 이름을 「프로젝트_버전.확장자」로(제작자가 올린 원래 이름 대신). 화면 비율 「9:16」은 파일 이름에 못 쓰는 「:」 대신 「9x16」으로 적는다(P2-11).
export const downloadName=(p,v)=>{const ext=(String(v?.media?.fileName||'').match(/\.([A-Za-z0-9]{2,5})$/)?.[1]||({'video/mp4':'mp4','video/webm':'webm','image/png':'png','image/jpeg':'jpg'}[v?.media?.mimeType]||'bin')).toLowerCase(),part=(value,max)=>String(value).replace(/(\d)\s*[:：]\s*(\d)/g,'$1x$2').replace(/[\\/:*?"<>|]+/g,' ').replace(/\s+/g,' ').trim().slice(0,max).replace(/\p{Surrogate}/gu,'').trim(),tail=part(v?.label||t('파일',null,'filename'),80);return `${part(p?.title||'PULSE',119-tail.length)}_${tail}.${ext}`;};
import {t,k,locale,intlLocale} from './i18n.mjs';
import {formatInviteCode} from './entry-code.mjs';
export const esc=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
// 날짜는 「10월 13일 오전 8:54」처럼 읽는 말로 쓴다. 올해가 아니면 연도를 붙인다(2026-10-13 글자 2판).
// 영어 화면은 같은 내용을 그 언어의 꼴로(「Nov 13, 8:54 AM」).
export const stamp=value=>{const date=new Date(value);if(!Number.isFinite(date.getTime()))return '';const year=date.getFullYear()!==new Date().getFullYear();return new Intl.DateTimeFormat(intlLocale(locale()),{...(year?{year:'numeric'}:{}),month:'long',day:'numeric',hour:'numeric',minute:'2-digit'}).format(date);};
// 날짜만 있는 값(YYYY-MM-DD)은 「10월 31일 (금)」. 형식이 다르면 받은 글자를 그대로 둔다. 한국어 꼴의 글자(요일 · 년 · 월 · 일)는 번역할 문장이 아니다 — 다른 언어는 같은 줄의 Intl 갈래.
export const day=value=>{const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value||''));if(!m)return String(value||'');const date=new Date(+m[1],+m[2]-1,+m[3]);if(date.getMonth()!==+m[2]-1)return String(value);if(locale()!=='ko')return new Intl.DateTimeFormat(intlLocale(locale()),{...(date.getFullYear()!==new Date().getFullYear()?{year:'numeric'}:{}),month:'short',day:'numeric',weekday:'short'}).format(date);const week='일월화수목금토'[date.getDay()];return (date.getFullYear()!==new Date().getFullYear()?date.getFullYear()+'년 ':'')+(date.getMonth()+1)+'월 '+date.getDate()+'일 ('+week+')';}; // i18n-skip
// 어림 날짜(운영 조각 6-B 「○일쯤」): 요일 없이 달 · 날만 — 「11월 20일」 · 영어 「Nov 20」. 해가 다르면 해를 붙인다. 읽을 수 없는 날은 빈 글자.
export const aboutDay=value=>{const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value||''));if(!m)return '';const date=new Date(+m[1],+m[2]-1,+m[3]);if(date.getMonth()!==+m[2]-1)return '';const other=date.getFullYear()!==new Date().getFullYear();if(locale()!=='ko')return new Intl.DateTimeFormat(intlLocale(locale()),{...(other?{year:'numeric'}:{}),month:'short',day:'numeric'}).format(date);return (other?date.getFullYear()+'년 ':'')+(date.getMonth()+1)+'월 '+date.getDate()+'일';}; // i18n-skip
export const keepDots=html=>String(html).replace(/([^\s<>]+·[^\s<>]+)/g,'<span class="nw">$1</span>');
// 손님이 읽는 문장(12-23, 12-24): 낫표나 문장 부호가 낱말 안에 끼면 한 덩어리로 둔다. 사파리 엔진은 keep-all이어도 부호 바로 뒤에서 줄을 나눠
// 「9.」과 「9만원부터」가 갈라지고 여는 괄호만 줄 끝에 남는다. 붙임 빈칸과 U+2060도 지키지 않아 조각으로 감싸는 길뿐이다. 이음 점( · )은 앞 낱말에 붙여 줄 맨 앞에 서지 않게 한다. 영어 화면은 word-break:normal이라 한국어 글만 본다.
// 화면에 놓는 글에만 쓴다(속성 값에는 esc). 긴 낱말은 좁은 화면을 넘을 수 있어 그대로 둔다: max는 한글 글자 수로 센 폭이고, 값 칸처럼 좁은 자리는 9.5를 준다.
const MARKED=/[\p{Ps}\p{Pe}\p{Pi}\p{Pf}\p{Po}][^ \t\r\n]/u;
// 글을 글자 수로 자를 때 이모지가 반쪽(깨진 글자)으로 남지 않게 한다.
export const cutAt=(text,size)=>{const cut=String(text??'').slice(0,size);return /[\ud800-\udbff]$/.test(cut)?cut.slice(0,-1):cut;};
// 글 한 줄의 폭을 한글 글자 수로 어림한다(영문과 숫자는 0.6, 빈칸과 기호는 0.35).
export const wideOf=text=>[...String(text??'')].reduce((sum,char)=>sum+(char>'\u2fff'?1:/[\p{L}\p{N}]/u.test(char)?.6:.35),0);
// 괄호에 영어 이름을 함께 적은 한국어 이름(유스업(Youth UP!))은 빈칸이 있어도 한 덩어리다(12-25).
const NAMED=/[가-힣]+\([A-Za-z][^()가-힣\r\n]*\)[^ \t\r\n]*|[^ \t\r\n]+/g; // i18n-skip
export const prose=(value,max=14)=>{const text=String(value??''),korean=/[가-힣]/.test(text),one=word=>(/[「」『』]/.test(word)||korean&&MARKED.test(word))&&wideOf(word)<=max?`<span class="sx-nw">${esc(word)}</span>`:esc(word);return (korean?text.replace(/ · /g,'\u00a0· '):text).replace(NAMED,run=>run.includes(' ')&&wideOf(run)>max?run.replace(/[^ \t\r\n]+/g,one):one(run));}; // i18n-skip
// 방의 제목 아래 한두 줄은 줄 길이를 고르게 나눠(text-wrap:balance) 「내용을 봐」와 「주세요」가 갈라진다. 한 글자 동사는 「주세요」와 한 덩어리로 둔다(12-25).
// 만드는 방의 「다음에 받으실 것은」도 떨어지지 않는다. 설명이 세 줄이 되는 단계에서 「다음에」 하나만 앞줄 끝에 매달렸다(12-26).
export const proseLead=value=>prose(value).replace(/(^|[ \t\r\n])((?:[가-힣] 주세요|다음에 받으실 것은)[^ \t\r\n<]*)/g,'$1<span class="sx-nw">$2</span>'); // i18n-skip
// 글 칸에 낱말 하나를 더하거나 뺀다. 적어 두신 말은 한 글자도 바꾸지 않는다(「19,900원」의 쉼표도): 더할 때는 끝에 붙이고, 뺄 때는 그 낱말 조각만 지운다. 자리가 모자라면 그대로 둔다.
// 마침표나 물음표로 끝낸 말 뒤에는 쉼표 없이 빈칸만 두고 붙인다(「제품이 작아요. 더 밝게」).
// 낱말의 앞뒤는 글의 처음과 끝, 줄바꿈, 그리고 글자도 숫자도 아닌 부호다. 마침표로 맺거나 「더 밝게~」, 「- 더 밝게」, 「(더 밝게)」처럼 적으셔도 누른 그 낱말이다(12-25 검수). 빈칸만 두고 이어진 말(「더 밝게 해 주세요」)은 아니다.
// ㆍ는 가운뎃점으로 많이 치지만 유니코드에서는 글자라 따로 적는다.
// 이모지는 적어 두신 말이다(12-25 검수): 반쪽만 자르면 깨진 글자가 남는다. 뒤에 붙는 모양 고름과 이어 주는 글자(❤️, 👨‍👩‍👧)까지 한 덩이로 본다. 낱말 바로 뒤에 붙여 적으신 것(「더 밝게😊」)만 그 낱말과 함께 빠진다.
const DOT='\u318d',SAID=/^[\p{L}\p{M}\p{Nd}\p{Extended_Pictographic}\p{Emoji_Modifier}\p{Regional_Indicator}\u200d]/u,FACE=/^[\p{Extended_Pictographic}\p{Emoji_Modifier}\p{Regional_Indicator}\u200d\ufe0f]+/u,MARK='[^\\p{L}\\p{M}\\p{Nd}\\s]|[\\ufe0f\\u20e3]|'+DOT,wordAt=word=>new RegExp(`(^|\\n|${MARK})([^\\S\\n]*)${word.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')}([^\\S\\n]*)(?=$|\\n|${MARK})`,'u'); // i18n-skip
const PAIRS=new Map(['()','[]','{}','<>','「」','『』','“”','‘’','《》','〈〉','""',"''"].map(pair=>[pair[0],pair[1]])); // 낱말을 감싸는 부호
const LISTED=/(?:^|\n)[^\S\n]*(?:[-*•·ㆍ–—▶▷✓✔✅☑👉📌🔹🔸◆◇■□●○★☆※]\ufe0f?|\p{No}|\(?\p{Nd}{1,2}[.)]|\p{Nd}\ufe0f?\u20e3)$/u; // 줄 머리의 「- 」, 「1. 」, 「①」, 「✅ 」
// 낱말 뒤의 부호: 말을 나누는 부호와, 혼자 선 부호만이다. 뒤에 이어 적으신 말의 첫 부호(-30%, +10%, ₩19,900, #봄신상, @가게, *강조*, ~30%, .5초)는 그 말의 것이라 남긴다(12-26 검수). 새로 여는 괄호도 남긴다.
const STOP='[^\\p{L}\\p{M}\\p{Nd}\\p{Extended_Pictographic}\\p{Emoji_Modifier}\\p{Regional_Indicator}\\u200d\\s([{<「『“‘《〈"\']',BEHIND=new RegExp(`^(?:(?:[.~〜](?!\\p{Nd})|[,/·•;:!?…、。，．！？；：)\\]}>」』”’》〉|\\\\]|ㆍ|${STOP}(?=${STOP}*(?:\\s|$)))+[^\\S\\n]*)+`,'u'); // i18n-skip
export const hasWord=(text,word)=>wordAt(word).test(String(text||''));
// 앞말에 붙여 적으신 부호(할인 30%, 5℃, 닫는 괄호와 따옴표)도 그 말의 것이다. 낱말과 함께 빠지는 것은 나누는 부호와 혼자 선 부호뿐이다(12-26 검수).
const SPLIT=/[,/·•;:|\\ㆍ、，；：–—-]/u,ownMark=(before,mark)=>!SPLIT.test(mark)&&/\S/u.test(before.at(-1-mark.length)||''); // i18n-skip
// 찾은 낱말 하나를 뺀 글
function without(text,hit){
  let before=text.slice(0,hit.index)+hit[1],after=text.slice(hit.index+hit[0].length),gap=hit[2],loose=hit[3];
  if(!loose&&FACE.test(after)){after=after.replace(FACE,'');loose=/^[^\S\n]*/.exec(after)[0];after=after.slice(loose.length);}
  // 괄호나 따옴표로 혼자 감싼 낱말은 그 괄호까지 한 덩이다.
  while(before&&after&&PAIRS.get(before.at(-1))===after[0]){before=before.slice(0,-1);after=after.slice(1);gap=/[^\S\n]*$/.exec(before)[0];before=before.slice(0,before.length-gap.length);loose=/^[^\S\n]*/.exec(after)[0];after=after.slice(loose.length);}
  const head=[...before.slice(-2)].at(-1)||'',rest=after.replace(BEHIND,''); // 이모지 하나는 두 칸을 쓴다
  if(!head)return rest.trimStart();
  if(head==='\n')return rest?before+rest.replace(/^\n/,''):before.slice(0,-1);
  // 목록 머리에 혼자 선 낱말은 그 줄째 빠지고, 뒤에 이은 말이 있으면 머리는 남는다.
  if(LISTED.test(before))return rest&&rest[0]!=='\n'?before+gap+rest:before.replace(LISTED,'')+rest;
  // 문장이나 괄호가 시작되는 자리의 낱말은 제 뒤의 부호까지 데려간다.
  if(/[.!?…。]/.test(head)||PAIRS.has(head))return before+(rest&&rest[0]!=='\n'?gap+rest:rest);
  // 쉼표나 빗금으로 이은 낱말은 그 부호와 함께 빠진다. 감쌌던 괄호가 빠진 자리면 앞뒤 말만 남는다.
  const joined=head!==DOT&&(SAID.test(head)||ownMark(before,head));if(!joined&&after[0]!==DOT&&SAID.test(after))return before+gap+after; // 부호 없이 이어지는 말이 뒤에 남으면(「로고 크게, 더 밝게 👍」) 앞의 부호도 그대로 둔다
  const front=joined?before:before.slice(0,before.length-head.length).replace(/[^\S\n]+$/,''),spaced=joined?gap||loose:/[^\S\n]$/.test(before.slice(0,before.length-head.length));
  return front+(spaced&&after&&!/^[\n,.!?…。)\]}>」』”’》〉]/.test(after)?' ':'')+after;
}
export function toggleWord(text,word,max=Infinity){
  const was=String(text||''),at=wordAt(word);let hit=at.exec(was);
  if(hit){let left=was;for(;hit;hit=at.exec(left))left=without(left,hit);return left.trimStart();}
  const own=was.replace(/[\s,]+$/,''),next=own?`${own}${/[.!?…。]$/.test(own)?'':','} ${word}`:word;return next.length>max?was:next;
}
// 글 복사(12-24): 카카오톡처럼 앱 안에서 열린 브라우저는 navigator.clipboard가 없거나 거절한다. 그때는 보이지 않는 칸을 골라 옛 방식으로 복사한다(누른 자리에서 바로 불러야 한다).
export async function copyOut(value){
  const text=String(value??'');
  try{if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(text);return;}}catch{}
  const area=document.createElement('textarea'),before=document.activeElement;let ok=false;
  area.value=text;area.readOnly=true;area.className='sr';area.setAttribute('aria-hidden','true');(before?.closest?.('dialog[open]')||document.body).append(area);
  try{area.select();area.setSelectionRange(0,text.length);ok=document.execCommand('copy');}catch{}
  area.remove();before?.focus?.({preventScroll:true});
  if(!ok)throw new Error('copy');
}
export const clock=value=>{const time=Math.max(0,Number(value)||0);return Math.floor(time/60)+':'+String(Math.floor(time%60)).padStart(2,'0');};
// 그림을 실제 화소의 1.5배 넘게 늘리지 않는다(11-13): data-cap을 단 그림은 받은 파일(currentSrc)의 실제 화소를 --cap-w · --cap-h로 적고,
// film.css가 칸을 「실제 화소 × 화소비 띠의 몫」 안으로 줄여 가운데 둔다(넘칠 때만 — 둘레는 그 칸의 어두운 바탕).
// 손님 사진 · 내 모델 그림처럼 크기를 모르는 그림과, 큰 판이 모자란 예시 그림 · 장면 사진에 쓴다.
// srcset 그림은 naturalWidth가 밀도로 나눈 값이라, 받은 판의 폭 표기(960w · 1600w)를 실제 폭으로 삼고 높이는 비율로 낸다.
// srcset을 그린 적 없는 img는 naturalWidth가 곧 실제 화소라 그 자리에서 적는다. 같은 img가 앞서 srcset 그림을 그렸다가 srcset을 떼고 src만 바꾸면
// 크롬은 naturalWidth를 앞 판의 밀도로 나눈 채 돌려주므로(11-13 — 손님 사진 640이 328로 적혀 칸이 반쯤으로 줄었다) 그때만 그 파일을 새 Image로 열어 잰다.
// 같은 문서가 받은 그림이라 다시 받지 않는다(no-store 그림도 크롬 · 웹킷 요청 1번, 11-13 실측). 표시는 srcset을 뗄 때 dropSrcset이 단다 — 밀도는 srcset 판을 고를 때 남으므로
// 그 판이 아직 오는 중이거나 못 받았어도 낡는다(손님 사진 1080이 607로, 11-13 실측). 문서의 load 듣개도 srcset으로 받은 img를 표시한다.
export function capPixels(img){
  const src=img?.currentSrc||img?.src;if(!src)return;
  const put=(w,h)=>{if(!(w>0&&h>0)||(img.currentSrc||img.src)!==src)return;img.style.setProperty('--cap-w',`${Math.round(w)}px`);img.style.setProperty('--cap-h',`${Math.round(h)}px`);};
  const set=img.getAttribute('srcset');
  if(set){
    img.__drewSet=true;
    const base=img.ownerDocument?.baseURI||globalThis.location?.href;
    const real=set.split(',').map(item=>item.trim().split(/\s+/)).find(([url,w])=>/^\d+w$/.test(w||'')&&(()=>{try{return new URL(url,base).href===src;}catch{return false;}})());
    if(real&&img.naturalWidth>0){const w=Number(real[1].slice(0,-1));put(w,img.naturalHeight*w/img.naturalWidth);return;}
  }
  if(!img.__drewSet&&img.naturalWidth>0){put(img.naturalWidth,img.naturalHeight);return;}
  const probe=new Image();probe.onload=()=>put(probe.naturalWidth,probe.naturalHeight);probe.src=src;
}
// img에서 srcset을 뗄 때는 이것으로 — 떼는 순간 표시를 달아, 그 판이 오기 전에 떼었어도 capPixels가 낡은 naturalWidth를 믿지 않는다.
export function dropSrcset(img){if(img.hasAttribute('srcset'))img.__drewSet=true;img.removeAttribute('srcset');img.removeAttribute('sizes');}
// 문서 전체에서 한 번 — 그림을 그리는 화면 모듈은 모두 이 파일을 먼저 읽으므로, 이 파일이 읽힐 때(무엇을 그리기 전) 듣기 시작한다.
// load는 거품이 없어 붙잡기 단계로 듣는다. data-cap이 없어도 srcset으로 받은 img는 표시해 둔다(뒤에 srcset을 떼면 새로 연다). 이미 받아 둔 그림은 그 자리에서 잰다. 문서가 없는 곳(서버 · node 시험)에서는 아무것도 하지 않는다.
export function watchPixelCaps(root=globalThis.document){
  if(!root?.addEventListener||root.__pixelCaps)return;root.__pixelCaps=true;
  root.addEventListener('load',event=>{const img=event.target;if(img?.tagName!=='IMG')return;if(img.hasAttribute('srcset'))img.__drewSet=true;if(img.hasAttribute('data-cap'))capPixels(img);},true);
  for(const img of root.querySelectorAll?.('img[srcset]')||[])if(img.complete&&img.naturalWidth)img.__drewSet=true;
  for(const img of root.querySelectorAll?.('img[data-cap]')||[])if(img.complete&&img.naturalWidth)capPixels(img);
}
watchPixelCaps();
