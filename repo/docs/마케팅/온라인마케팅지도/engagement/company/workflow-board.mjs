// 워크플로우 계기판(2026-12-02): PC의 로컬 통합 계기판(tools/워크플로우계기판.js)이 만든 마스킹 스냅샷을
// 관리자 더보기 서랍에서 웹과 휴대폰으로 언제든 보게 한다. PC가 「node tools/워크플로우계기판.js --동기화 --실행」으로 판 하나를 통째로 올리고
// 서버는 최신 판 하나만 둔다. 저장은 documents 표의 한 종류(workflowBoardSnapshot / latest)라 스키마가 바뀌지 않는다.
// 서버는 받은 판을 그대로 믿지 않는다. 제어 문자를 지우고, 절대 경로 열쇠(rawPath 같은 것)는 버리고,
// 남은 글에 사용자 폴더(C:\Users\<이름>, /c/Users, /mnt/c/Users, /Users, /home)가 있으면 ~로 가리고, 쿠키와 인증 머리말 값도 가린다
// (JSON 덤프처럼 따옴표로 감싼 이름 뒤의 값 포함). 가림을 글 전체에 다 마친 뒤에 글자 수 한도로 자른다.
// 링크는 자격 증명과 비밀 쿼리, 사용자 폴더가 없는 http(s)만 남긴다. & 로 나뉜 비밀 칸은 떼고, ; 로 나뉜 조각에 비밀 이름이 있으면 링크를 버린다.

export const WORKFLOW_BOARD_KIND='workflowBoardSnapshot';
export const WORKFLOW_BOARD_ID='latest';
export const WORKFLOW_BOARD_LIMITS=Object.freeze({bytes:2000000,workflows:600,github:300,huggingface:300,stages:40,actors:40,
  array:600,keys:120,depth:7,text:4000,futureSkewMs:5*60000});

export const workflowBoardError=(message,status,code)=>Object.assign(new Error(message),{status,code});
const invalid=field=>{throw workflowBoardError(`계기판 스냅샷의 ${field} 값을 확인해 주세요.`,400,'SYNK_WORKFLOW_BOARD_INVALID');};
const plain=value=>!!value&&typeof value==='object'&&!Array.isArray(value)&&(Object.getPrototypeOf(value)===Object.prototype||Object.getPrototypeOf(value)===null);

// 줄바꿈과 탭만 남기고 제어 문자, 방향 뒤집기 문자를 지운다. 자르기는 가림을 마친 뒤 clip이 한다.
const CONTROL=/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g;
const stripControl=value=>String(value).replace(CONTROL,'');
// 짝 없는 대리 문자는 바꿔 둔다.
const wellFormed=text=>typeof text.toWellFormed==='function'?text.toWellFormed():text;
// 가림을 마친 글을 글자 수 한도로 자른다. 자른 자리에서 이모지 같은 대리 쌍이 갈라지면 남은 앞 반쪽도 뗀다.
function clip(text,max){
  if(text.length<=max)return wellFormed(text);
  const last=text.charCodeAt(max-1);
  return wellFormed(text.slice(0,last>=0xd800&&last<=0xdbff?max-1:max));
}

// 사용자 폴더. 이름은 Windows 계정 이름에 못 쓰는 글자(" / \ [ ] : ; | = , + * ? < >)와 공백에서 끊는다.
// 공백이 든 계정(C:\Users\Jane Doe)은 낱말을 이어 붙이되, 뒤가 경로 구분자나 따옴표, 줄 끝, 글 끝일 때만 통째로 가린다.
// 그 꼴이 아니면 첫 낱말만 가린다. Git Bash(/c/Users), WSL(/mnt/c/Users), macOS(/Users), 리눅스(/home)도 같다.
// 앞에 글자가 붙은 주소 경로(https://github.com/Users/x)는 사용자 폴더가 아니다.
// Windows 드라이브(C:\USERS\x)와 Git Bash, WSL(/c/USERS/x)의 Users는 대소문자를 가리지 않는다(Windows 경로는 대소문자를 구별하지 않는다).
const HOME_RULES=[
  /[A-Za-z]:[\\/]+users[\\/]+[^\\/\s"'<>|:;,=+*?[\]]+(?:[ \t]+[^\\/\s"'<>|:;,=+*?[\]]+)*(?=[\\/"'<>|\r\n]|$)/gi,
  /[A-Za-z]:[\\/]+users[\\/]+[^\\/\s"'<>|:;,=+*?[\]]+/gi,
  /(?<![A-Za-z0-9._~-])(?:\/mnt)?\/[A-Za-z]\/users\/[^\\/\s"'<>|:;,=+*?[\]]+(?:[ \t]+[^\\/\s"'<>|:;,=+*?[\]]+)*(?=[\\/"'<>|\r\n]|$)/gi,
  /(?<![A-Za-z0-9._~-])(?:\/mnt)?\/[A-Za-z]\/users\/[^\\/\s"'<>|:;,=+*?[\]]+/gi,
  /(?<![A-Za-z0-9._~-])\/(?:Users|home)\/[^\\/\s"'<>|:;,=+*?[\]]+(?:[ \t]+[^\\/\s"'<>|:;,=+*?[\]]+)*(?=[\\/"'<>|\r\n]|$)/g,
  /(?<![A-Za-z0-9._~-])\/(?:Users|home)\/[^\\/\s"'<>|:;,=+*?[\]]+/g,
];
export function workflowBoardMaskHome(value){return HOME_RULES.reduce((text,rule)=>text.replace(rule,'~'),String(value));}

// 주소 쿼리에서 이 낱말이 든 칸은 비밀로 본다. 낱말로 나눠 맞추므로 keyword, design, author 같은 이름은 그대로 둔다.
const SECRET_PARAM_WORDS=new Set(['token','auth','key','apikey','secret','password','passwd','pwd','sig','signature','credential','credentials',
  'session','sessionid','accesstoken','authtoken','idtoken','refreshtoken','clientsecret','jwt']);
export function workflowBoardSecretParam(name){
  const words=String(name||'').replace(/([a-z0-9])([A-Z])/g,'$1 $2').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  return words.some(word=>SECRET_PARAM_WORDS.has(word))||SECRET_PARAM_WORDS.has(words.join(''));
}
// 쿼리 칸 이름의 퍼센트 인코딩(%73ession, 두 번 싼 %2573ession)을 풀어서도 본다. 통째로 풀리지 않는 이름(%ZZ가 섞인 이름)은
// 원문을 두고 ASCII 조각만 풀어 본다. 원문과 푼 이름 중 하나라도 비밀이면 비밀이다.
function decodeParamName(name){
  let text=String(name??'');
  for(let round=0;round<4;round++){
    let next;
    try{next=decodeURIComponent(text);}catch{next=text.replace(/%([0-7][0-9A-Fa-f])/g,(_,hex)=>String.fromCharCode(parseInt(hex,16)));}
    if(next===text)break;
    text=next;
  }
  return text;
}
const secretQueryName=name=>workflowBoardSecretParam(name)||workflowBoardSecretParam(decodeParamName(name));
// 알려진 열쇠 모양. 허깅페이스 토큰은 hf_ 뒤에 밑줄 없는 영숫자가 20자 이상일 때만 본다(hf_transfer, hf_hub_download, hf_model_scan.py는 그대로).
// 일반 sk- 열쇠도 20자 이상만 본다(sk-learn 같은 저장소 이름은 그대로).
export const WORKFLOW_BOARD_SECRET_SHAPES=Object.freeze([
  /\b(?:sk-ant-[A-Za-z0-9_-]{8,}|sk-[A-Za-z0-9_-]{20,}|(?:ghp|gho|ghs|ghu|ghr)_[A-Za-z0-9_-]{8,}|github_pat_[A-Za-z0-9_-]{8,}|xox[abpr]-[A-Za-z0-9_-]{8,})/g,
  /\bhf_[A-Za-z0-9]{20,}\b/g,
  /\bAKIA[0-9A-Z]{16}\b/g,
  /\bAIza[0-9A-Za-z_-]{35}(?![0-9A-Za-z_-])/g,
]);
// 가림은 자르기 전의 글 전체(본문 한도 2MB까지)에 걸리므로 모든 규칙이 글 길이에 비례하는 시간 안에 끝나야 한다.
// 메일 주소는 주소 글자 무리의 맨 앞에서만 시작한다(긴 aaaa…@ 글을 자리마다 다시 훑지 않는다). 붙어 이어진 주소(a@b.co-c@d.com)는 한 덩어리로 가린다.
const EMAIL=/(?<![A-Za-z0-9._%+-])(?:[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})+/g;
// 주소의 사용자 정보(https://user:pass!word@host)는 마지막 @까지 지운다. 메일 가림보다 먼저 해야 비밀번호 조각이 남지 않는다.
// 주소 틀 글자 무리(-http, git+https)의 맨 앞에서만 시작해 a.a.a.… 같은 긴 글도 한 번만 훑는다.
const USERINFO=/(?<![a-z0-9+.-])([a-z0-9+.-]+:\/\/)[^\/\s?#"'<>]*@/gi;
// 글 속 http(s) 주소는 # 뒤를 떼고 비밀 쿼리 값을 가린다. 한글이 나오면 주소가 끝난 것으로 본다.
const WEB_URL=/\bhttps?:\/\/[^\s"'<>\u1100-\u11ff\u3130-\u318f\uac00-\ud7a3]+/gi;
// 명령줄 플래그(--api-key, --hf-token=..., --password ...), 환경 변수 꼴(API_KEY=, HF_TOKEN:), 인증 머리말 뒤의 값.
// JSON 덤프와 JS 객체처럼 이름이 따옴표로 감싸여 있어도("password": "…", 'Authorization': '…') 값을 가린다.
// 따옴표 값 안의 \" 같은 이스케이프는 값의 일부로 읽는다. 한 글자 칸에서 역슬래시를 빼 두어야 역슬래시가 길게 이어져도 되짚기가 폭증하지 않는다.
const FLAG_SECRET=/(--(?:[A-Za-z0-9]+[-_])*(?:api[-_]?key|access[-_]?token|auth[-_]?token|token|secret|password|passwd|pwd|auth)(?:=|[ \t]+))(?!--)("[^"]*"|'[^']*'|[^\s"'&;,]+)/gi;
// 이름이 따옴표로 감싸인 칸(JSON, JS 객체)과 맨 이름(환경 변수, 로그)을 나눠 본다. 따옴표 이름 뒤의 맨 값은 } ] 앞에서 멈춰
// {"password": 12345, "ok": 1}의 괄호를 지킨다. 맨 이름 뒤의 맨 값은 }가 앞이나 가운데에 있어도 값으로 읽고(PASSWORD=}fixture, abc}def),
// 값 끝에 붙은 }만 남겨 JS 객체({password: hunter2})의 닫는 괄호를 지킨다. ]는 값의 글자다(앞 규칙이 남긴 --token=[비공개키]를 다시 덮어도 그대로).
// } 무리와 보통 글자는 첫 글자가 겹치지 않는다. 따옴표 값은 줄이 바뀌어도 닫는 따옴표까지 가린다(PASSWORD='첫 줄⏎둘째 줄').
// 이스케이프 한 쌍과 보통 글자도 첫 글자가 겹치지 않아 한 번만 훑는다.
const ENV_SECRET=/(["'])([A-Za-z0-9_]*(?:API[_-]?KEY|TOKEN|SECRET|PASSWORD|PASSWD))\1([ \t]*[=:][ \t]*)(?:"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|[^\s"'&;,}\]]+)|\b([A-Za-z0-9_]*(?:API[_-]?KEY|TOKEN|SECRET|PASSWORD|PASSWD)[ \t]*[=:][ \t]*)(?:"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|(?:[^\s"'&;,}]|\}+(?=[^\s"'&;,}]))+)/gi;
// 인증 머리말은 따옴표 값이면 같은 줄의 닫는 따옴표까지, 아니면 같은 줄의 낱말 하나(curl -H "Authorization: Basic …"의 닫는 " 앞)까지 가린다.
// 비밀 칸과 같은 결로 따옴표 이름 뒤의 맨 값은 } ] 앞에서 멈추고, 맨 이름 뒤의 맨 값(Authorization: }fixture)은 끝에 붙은 }만 남긴다.
const AUTH_HEADER=/(["'])(Authorization)\1([ \t]*[:=][ \t]*)(?:"(?:\\.|[^"\\\r\n])*"|'(?:\\.|[^'\\\r\n])*'|(?:(?:Bearer|Basic|Token)[ \t]+)?[^\s"',;}\]]+)|\b(Authorization[ \t]*[:=][ \t]*)(?:"(?:\\.|[^"\\\r\n])*"|'(?:\\.|[^'\\\r\n])*'|(?:(?:Bearer|Basic|Token)[ \t]+)?(?:[^\s"',;}]|\}+(?=[^\s"',;}]))+)/gi;
// 따옴표 이름 칸은 이름과 따옴표, 구분을 그대로 두고 값만 가린다. 맨 이름 칸은 앞머리 뒤를 가린다.
function maskNamedSecret(_all,quote,name,separator,prefix){
  return quote?`${quote}${name}${quote}${separator}[비공개키]`:`${prefix}[비공개키]`;
}
const BEARER=/\b(Bearer)[ \t]+[A-Za-z0-9._~+\/=-]{6,}/gi;
// 쿠키 머리말(Cookie:, Set-Cookie:)은 한 번 훑기로 가린다. 분기는 차례로
// ① JSON과 JS 객체의 따옴표 이름("Cookie": "…"), ② 값이 빈 큰따옴표 머리말("Cookie:", "Cookie: "), ③ 값이 있는 큰따옴표 머리말,
// ④ 값이 빈 작은따옴표 머리말, ⑤ 값이 있는 작은따옴표 머리말, ⑥ 줄 단위 머리말이다.
// 빈 머리말은 그대로 돌려줘 ⑥이 닫는 따옴표와 뒤의 주소까지 삼키지 못하게 막는다.
// 따옴표 머리말 안의 겹따옴표(PowerShell "sessionid=""값""", 작은따옴표 ''값'')는 값의 일부로 읽는다.
// 콜론 뒤 공백과 값의 첫 글자, 이스케이프 한 쌍과 겹따옴표와 보통 글자는 첫 글자가 서로 겹치지 않아
// 닫는 따옴표 없이 공백만 길게 이어져도 되짚기가 글 길이에 비례한다.
// 값이 빈 머리말(Cookie:⏎Accept:, 공백만 있는 Cookie:   ⏎)은 다음 줄을 건드리지 않는다.
const COOKIE_HEADER=/(["'])((?:Set-)?Cookie)\1([ \t]*:[ \t]*)(?:"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|[^\s"'&;,}\]]+)|"(?:Set-)?Cookie[ \t]*:[ \t]*"(?!")|"((?:Set-)?Cookie[ \t]*:)([ \t]*)(?:\\.|""|[^"\\\r\n \t])(?:\\.|""|[^"\\\r\n])*"|'(?:Set-)?Cookie[ \t]*:[ \t]*'(?!')|'((?:Set-)?Cookie[ \t]*:)([ \t]*)(?:\\.|''|[^'\\\r\n \t])(?:\\.|''|[^'\\\r\n])*'|\b((?:Set-)?Cookie[ \t]*:)([ \t]*)[^\r\n \t][^\r\n]*/gi;
function maskCookieHeader(all,quote,name,separator,dqName,dqSpace,sqName,sqSpace,bareName,bareSpace){
  if(quote)return `${quote}${name}${quote}${separator}[비공개키]`;
  if(dqName)return `"${dqName}${dqSpace}[비공개키]"`;
  if(sqName)return `'${sqName}${sqSpace}[비공개키]'`;
  if(bareName)return `${bareName}${bareSpace}[비공개키]`;
  return all;
}
function maskUrlText(url){
  const hash=url.indexOf('#'),bare=hash<0?url:url.slice(0,hash);
  return bare.replace(/([?&;])([^=&#;?]+)=([^&#;]*)/g,(all,sep,name)=>secretQueryName(name)?`${sep}${name}=[비공개키]`:all);
}

// 표시용 글에 남은 사용자 폴더와 열쇠, 메일 주소를 가린다(PC 동기화 도구의 maskUploadText와 같은 결, 서버에서 한 번 더).
// 제어 문자만 먼저 지우고 글 전체를 가린 뒤에 4000자로 자른다. 먼저 자르면 경계에 걸친 열쇠(sk-…)나 메일 주소가
// 모양 문턱 밑으로 잘려 앞부분이 그대로 남는다.
export function workflowBoardMask(value){
  let text=workflowBoardMaskHome(stripControl(value).replace(USERINFO,'$1'))
    .replace(WEB_URL,maskUrlText)
    .replace(COOKIE_HEADER,maskCookieHeader)
    .replace(AUTH_HEADER,maskNamedSecret).replace(BEARER,'$1 [비공개키]')
    .replace(FLAG_SECRET,'$1[비공개키]').replace(ENV_SECRET,maskNamedSecret);
  for(const shape of WORKFLOW_BOARD_SECRET_SHAPES)text=text.replace(shape,'[비공개키]');
  if(text.includes('@'))text=text.replace(EMAIL,'[계정]');
  return clip(text,WORKFLOW_BOARD_LIMITS.text);
}

// 링크 경로와 쿼리에 사용자 폴더, 알려진 열쇠, 메일 주소가 있는지 본다. 퍼센트 인코딩을 푼 글도 본다.
const LINK_HOME=[/[A-Za-z]:[\\/]+users[\\/]/i,/(?:^|[^A-Za-z0-9._~-])\/(?:mnt\/)?[A-Za-z]\/users\//i,/(?:^|[^A-Za-z0-9._~-])\/(?:Users|home)\/[^\/\s]+/];
const once=rule=>new RegExp(rule.source,rule.flags.replace('g',''));
const LINK_LEAKS=[...LINK_HOME,...WORKFLOW_BOARD_SECRET_SHAPES.map(once),once(EMAIL)];
function linkLeaks(text){
  let decoded=text;try{decoded=decodeURIComponent(text);}catch{}
  return [text,decoded].some(value=>LINK_LEAKS.some(rule=>rule.test(value)));
}
// 쿼리 조각(name=value)의 이름이 비밀인지 본다.
const secretQueryPart=part=>secretQueryName(part.split('=')[0]);
// 링크는 http, https이고 자격 증명이 없을 때만 남긴다. & 로 나뉜 비밀 쿼리 칸과 # 뒤는 떼고,
// 남은 경로나 쿼리에 사용자 폴더, 열쇠, 메일 주소가 있으면 빈 글이다(판 전체를 거절하지 않는다).
// URLSearchParams는 & 로만 나누므로 next=1;token=… 의 token은 next 값 속 글자로 읽힌다. 게다가 칸을 지우면 남은 값의 ;가 %3B로 바뀌어
// 지운 뒤에는 그 조각을 다시 찾을 수 없다. 그래서 지우기 전에 원래 쿼리의 & 조각마다 ; 뒤 조각의 이름을 보고, 비밀이면 빈 글이다.
// 지운 뒤에도 쿼리를 [&;]로 나눠 비밀 이름이 남았으면 빈 글이다.
export function workflowBoardLink(value){
  if(typeof value!=='string'||!value)return '';
  const text=stripControl(value);
  if(text.length>2000)return '';
  let parsed;try{parsed=new URL(wellFormed(text).trim());}catch{return '';}
  if(!['http:','https:'].includes(parsed.protocol)||!parsed.hostname||parsed.username||parsed.password)return '';
  parsed.hash='';
  if(parsed.search.slice(1).split('&').some(piece=>piece.split(';').slice(1).some(secretQueryPart)))return '';
  for(const name of [...new Set(parsed.searchParams.keys())].filter(secretQueryName))parsed.searchParams.delete(name);
  if(parsed.search.slice(1).split(/[&;]/).some(secretQueryPart))return '';
  if(linkLeaks(parsed.pathname+parsed.search))return '';
  return parsed.href;
}

// 절대 경로나 비밀을 담을 수 있는 열쇠는 무조건 버린다. 마스킹된 표시용 경로 열쇠만 남긴다.
const KEEP_PATH_KEYS=new Set(['pathDisplay','localPathDisplay','sourcePath','codePath','location','repoRootDisplay']);
const DROP_KEY=/(?:path|paths|dir|dirs|root|home|cwd)$/i;
const SECRET_KEY=/(?:token|password|passwd|secret|cookie|credential|credentials|apikey|api_key|authorization|session|env)$/i;
const LINK_KEY=/(?:url|href|homepage)$/i;
const SAFE_KEY=/^[\p{L}_][\p{L}\p{N}_-]{0,63}$/u;
const BLOCKED_KEYS=new Set(['__proto__','constructor','prototype']);
export function workflowBoardKeyKept(key){
  if(typeof key!=='string'||!SAFE_KEY.test(key)||BLOCKED_KEYS.has(key))return false;
  if(KEEP_PATH_KEYS.has(key))return true;
  return !DROP_KEY.test(key)&&!SECRET_KEY.test(key);
}

function clean(value,field,depth,key=''){
  if(value===null)return null;
  if(typeof value==='string')return LINK_KEY.test(key)?workflowBoardLink(value):workflowBoardMask(value);
  if(typeof value==='number')return Number.isFinite(value)?value:null;
  if(typeof value==='boolean')return value;
  if(typeof value!=='object')return undefined;
  if(depth>=WORKFLOW_BOARD_LIMITS.depth)invalid(field);
  if(Array.isArray(value)){
    if(value.length>WORKFLOW_BOARD_LIMITS.array)invalid(field);
    return value.map((item,i)=>clean(item,`${field}[${i}]`,depth+1)).filter(item=>item!==undefined);
  }
  if(!plain(value))invalid(field);
  const keys=Object.keys(value);
  if(keys.length>WORKFLOW_BOARD_LIMITS.keys)invalid(field);
  const out={};
  for(const name of keys){
    if(!workflowBoardKeyKept(name))continue;
    const next=clean(value[name],`${field}.${name}`,depth+1,name);
    if(next!==undefined)out[name]=next;
  }
  return out;
}

function items(value,max,field){
  if(!Array.isArray(value)||value.length>max)invalid(field);
  return value.map((item,i)=>{if(!plain(item))invalid(`${field}[${i}]`);return clean(item,`${field}[${i}]`,1);});
}
function optionalItems(value,max,field){return value===undefined?undefined:items(value,max,field);}
function optionalObject(value,field,{nullable=false,array=false}={}){
  if(value===undefined)return undefined;
  if(value===null&&nullable)return null;
  if(array&&Array.isArray(value))return clean(value,field,0);
  if(!plain(value))invalid(field);
  return clean(value,field,0);
}

// ISO 시각을 나노초까지 읽는다(Z 또는 +09:00 같은 시간대 표기 포함). 밀리초로 자르면 .0019Z와 .0011Z가 같아져
// 늦게 온 옛 판이 새 판을 덮으므로 소수부 아홉 자리를 그대로 비교한다. 없는 날과 없는 시각은 받지 않는다.
const ISO_INSTANT=/^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d)(?::(\d\d)(?:\.(\d{1,9}))?)?(Z|[+-]\d\d:\d\d)$/;
export function workflowBoardInstant(value){
  if(typeof value!=='string'||value.length>40)return null;
  const m=ISO_INSTANT.exec(value);
  if(!m||Number(m[4])>23||Number(m[5])>59||Number(m[6]||0)>59)return null;
  const day=`${m[1]}-${m[2]}-${m[3]}`,check=Date.parse(day+'T00:00:00Z');
  if(!Number.isFinite(check)||new Date(check).toISOString().slice(0,10)!==day)return null;
  const base=Date.parse(`${day}T${m[4]}:${m[5]}:${m[6]||'00'}${m[8]}`);
  if(!Number.isFinite(base))return null;
  const fraction=(m[7]||'').padEnd(9,'0');
  return {ns:BigInt(base)*1000000n+BigInt(fraction),ms:base+Math.floor(Number(fraction)/1e6),exact:`${new Date(base).toISOString().slice(0,19)}.${fraction}Z`};
}
// 두 ISO 시각의 앞뒤. 읽지 못하는 시각이 있으면 null이다.
export function compareIsoInstant(a,b){
  const x=workflowBoardInstant(a),y=workflowBoardInstant(b);
  if(!x||!y)return null;
  return x.ns<y.ns?-1:x.ns>y.ns?1:0;
}

function normalizeWithInstant(input,now){
  if(!plain(input))invalid('body');
  let bytes;try{bytes=Buffer.byteLength(JSON.stringify(input),'utf8');}catch{invalid('body');}
  if(bytes>WORKFLOW_BOARD_LIMITS.bytes)throw workflowBoardError('계기판 스냅샷이 너무 커요. 항목 수를 줄여 다시 올려 주세요.',413,'SYNK_WORKFLOW_BOARD_TOO_LARGE');
  if(input.version!==1)invalid('version');
  const instant=workflowBoardInstant(input.generatedAt);
  if(!instant)invalid('generatedAt');
  if(instant.ms>now+WORKFLOW_BOARD_LIMITS.futureSkewMs)invalid('generatedAt');
  if(!plain(input.summary))invalid('summary');
  const snapshot={version:1,generatedAt:new Date(instant.ms).toISOString(),summary:clean(input.summary,'summary',0),
    workflows:items(input.workflows,WORKFLOW_BOARD_LIMITS.workflows,'workflows'),
    github:items(input.github,WORKFLOW_BOARD_LIMITS.github,'github'),
    huggingface:items(input.huggingface,WORKFLOW_BOARD_LIMITS.huggingface,'huggingface')};
  const rsi=optionalObject(input.rsi,'rsi',{nullable:true});if(rsi!==undefined)snapshot.rsi=rsi;
  const stages=optionalItems(input.stages,WORKFLOW_BOARD_LIMITS.stages,'stages');if(stages)snapshot.stages=stages;
  const actors=optionalItems(input.actors,WORKFLOW_BOARD_LIMITS.actors,'actors');if(actors)snapshot.actors=actors;
  const guide=optionalObject(input.guide,'guide',{nullable:true});if(guide!==undefined)snapshot.guide=guide;
  if(input.scanMs!==undefined){if(typeof input.scanMs!=='number'||!Number.isFinite(input.scanMs)||input.scanMs<0)invalid('scanMs');snapshot.scanMs=Math.round(input.scanMs);}
  const sources=optionalObject(input.sources,'sources',{nullable:true,array:true});if(sources!==undefined)snapshot.sources=sources;
  return {snapshot,instant};
}
export function normalizeWorkflowBoardSnapshot(input,{now=Date.now()}={}){return normalizeWithInstant(input,now).snapshot;}

function canonicalJson(value){
  if(Array.isArray(value))return `[${value.map(canonicalJson).join(',')}]`;
  if(plain(value))return `{${Object.keys(value).sort().map(key=>`${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(',')}}`;
  return JSON.stringify(value);
}

export function createWorkflowBoardService({store,clock=()=>Date.now()}){
  const nowMs=()=>{const value=clock();const ms=typeof value==='number'?value:Date.parse(value);if(!Number.isFinite(ms))throw workflowBoardError('서버 시각을 읽지 못했어요.',500,'SYNK_WORKFLOW_BOARD_CLOCK');return ms;};
  function admin(user){
    if(!user)throw workflowBoardError('먼저 로그인해 주세요.',401,'SYNK_WORKFLOW_BOARD_LOGIN');
    if(user.role!=='admin')throw workflowBoardError('관리자만 볼 수 있어요.',403,'SYNK_WORKFLOW_BOARD_ADMIN');
  }
  const current=()=>store.get(WORKFLOW_BOARD_KIND,WORKFLOW_BOARD_ID);
  const countsOf=snapshot=>({workflows:snapshot?.workflows?.length||0,github:snapshot?.github?.length||0,huggingface:snapshot?.huggingface?.length||0});
  // 판 번호. 저장할 때마다 1씩 오른다. 화면은 이 번호가 바뀌면 새 판으로 보고 열린 상세를 닫는다(번호가 없던 예전 판은 0에서 센다).
  const revisionOf=doc=>Number.isSafeInteger(doc?.revision)&&doc.revision>0?doc.revision:null;

  function getSnapshot(user){
    admin(user);
    const doc=current();
    if(!doc||!plain(doc.snapshot))return {hasSnapshot:false,snapshot:null,syncedAt:null,syncedBy:null,revision:null};
    return {hasSnapshot:true,snapshot:doc.snapshot,syncedAt:doc.syncedAt||null,syncedBy:doc.syncedBy||null,revision:revisionOf(doc)};
  }

  // PC 동기화 도구가 부른다. 판을 통째로 갈아 끼운다. 겹친 두 실행에서 늦게 읽은 옛 판이 새 판을 덮지 않게, 더 이른 판은 받지 않는다.
  // 비교는 저장해 둔 원래 시각(generatedAtExact, 나노초 아홉 자리)으로 한다. 같은 시각이라도 내용이 다르면 갈아 끼우고,
  // 같은 시각에 같은 내용(같은 판을 다시 보낸 것)이면 저장하지 않는다. 그래야 옛 판을 다시 보내도 동기화 시각이 새로워지지 않는다.
  // 저장하지 않을 때는 까닭(reason)을 함께 돌려준다. 더 이른 판은 'older', 같은 판을 다시 보낸 것은 'same'이다. 저장한 응답의 꼴은 그대로다.
  function saveSnapshot(user,input){
    admin(user);
    const now=nowMs(),{snapshot,instant}=normalizeWithInstant(input,now),syncedAt=new Date(now).toISOString();
    return store.transaction(()=>{
      const prev=current();
      const prevAt=workflowBoardInstant(prev?.generatedAtExact||'')||workflowBoardInstant(prev?.generatedAt||'');
      const sameBoard=()=>prevAt.ns===instant.ns&&canonicalJson(prev.snapshot)===canonicalJson(snapshot);
      const reason=!prevAt?'':prevAt.ns>instant.ns?'older':sameBoard()?'same':'';
      if(reason)
        return {stored:false,reason,syncedAt:prev.syncedAt||null,revision:revisionOf(prev),counts:countsOf(plain(prev.snapshot)?prev.snapshot:snapshot)};
      const revision=(revisionOf(prev)||0)+1;
      store.put(WORKFLOW_BOARD_KIND,WORKFLOW_BOARD_ID,{version:1,revision,generatedAt:snapshot.generatedAt,generatedAtExact:instant.exact,syncedAt,syncedBy:user.id,snapshot});
      return {stored:true,syncedAt,revision,counts:countsOf(snapshot)};
    });
  }

  const KNOWN_STATUSES=new Set(['active','running','attention','paused','one_off']);
  const STALE_MS=24*3600000;
  function badgeCount(user){
    admin(user);
    const doc=current();
    if(!doc||!plain(doc.snapshot))return {attention:0,stale:false};
    const workflows=Array.isArray(doc.snapshot.workflows)?doc.snapshot.workflows:[];
    let attention=0;
    for(const item of workflows){
      const status=plain(item)&&KNOWN_STATUSES.has(item.status)?item.status:'attention';
      if(status==='attention')attention++;
    }
    const times=[doc.snapshot.generatedAt,doc.syncedAt].map(iso=>typeof iso==='string'?Date.parse(iso):NaN).filter(Number.isFinite);
    const basisMs=times.length?Math.min(...times):NaN;
    const stale=Number.isFinite(basisMs)&&nowMs()-basisMs>STALE_MS;
    return {attention,stale};
  }

  return {getSnapshot,badgeCount,saveSnapshot};
}
