// 관리자 화면 「커뮤니티 신고」(커뮤니티 · 사람 멘토 설계 1.3 · 1.4 · 1.5절)를 회사 서버가 Supabase 운영자 함수에 넘길 때 쓰는 계약.
// 정본: docs/디자인/솔리오_추가기능_20261130/커뮤니티_사람멘토_설계.md. 커뮤니티 자료는 Supabase에 있고 회사 서버는 관리자 프록시 · 화면 · 아침 알림만 맡는다.
// 회사 서버는 SQLite에 표를 만들지 않는다. 관리자 본인의 SYNK ID 토큰과 공개 키로만 부르고(synk-identity.mjs callCommunityAdmin), 서버 비밀키는 쓰지 않는다.
// 모양은 admin-grants.mjs와 같다. 화면이 보낸 본문은 op 계약대로만 읽고(모르는 키 · 빠진 키 · 틀린 꼴은 400), 운영자 함수 응답은 아는 칸만 남긴다(꼴이 틀리면 503).

const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// 제어 글자와 글 방향을 뒤집는 보이지 않는 글자는 사유 · 메모에 받지 않는다.
const CONTROL=/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]/;
const CODE=/^[A-Z][A-Z0-9_]{1,63}$/;
const HEX64=/^[0-9a-f]{64}$/i;
export const COMMUNITY_OVERDUE_MS=72*3600_000;
export const COMMUNITY_ENDPOINTS=Object.freeze(['community-moderate','community-admin-takedown-pii']);
export const COMMUNITY_REASON_MAX=500;
// Supabase community-moderate queue는 신고 · 이의 줄을 300줄까지 싣는다(lib/solio-community-store.js queue).
export const COMMUNITY_LIST_MAX=300;
export const SANCTION_LEVELS=Object.freeze(['warn','suspend_7d','ban_permanent']);
// 신고 사유 여섯 가지(기타 포함)는 Supabase community-report 정본(lib/solio-community-server.js REPORT_REASONS)과 같다.
export const REPORT_REASONS=Object.freeze({spam:'스팸, 광고',pii:'개인정보',abuse:'비방, 혐오',copyright:'저작권 침해',illegal:'불법, 위험',other:'기타'});
// 되살리기 · 일반 삭제 사유는 Supabase가 200자까지 받는다(제재는 500자).
export const COMMUNITY_TARGET_REASON_MAX=200;

const uuid=value=>typeof value==='string'&&UUID.test(value);
const oneOf=(...values)=>value=>values.includes(value);
const reasonText=({min=2,max=COMMUNITY_REASON_MAX}={})=>value=>typeof value==='string'&&value.length<=max&&!CONTROL.test(value)&&value.trim()===value&&value.length>=min;
const creditDelta=value=>Number.isSafeInteger(value)&&value!==0&&Math.abs(value)<=100_000;
const boolVal=value=>typeof value==='boolean';
const targetType=oneOf('post','comment');
// 시각은 시간대(Z 또는 +09:00 꼴)가 붙은 ISO-8601만 받는다. 시간대가 없으면 읽는 곳마다 다른 시각이 되어 판 확인과 요약 비교가 어긋난다(r3 GA1, GA4).
// 달력에 없는 날(2026-02-30)과 틀린 시간대(+25:00)도 거절한다. 화면(public/admin-community.js communityIsoNanos)과 같은 기준이다(r4 GA5, GA6, GA7).
const ISO_TIME=/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,9}))?(Z|([+-])(\d{2}):(\d{2}))$/;
function isoTimeValid(value){
  if(typeof value!=='string'||value.length>40)return false;
  const m=ISO_TIME.exec(value);if(!m)return false;
  const year=Number(m[1]),month=Number(m[2]),day=Number(m[3]),hour=Number(m[4]),minute=Number(m[5]),second=Number(m[6]);
  if(month<1||month>12||day<1||day>31||hour>23||minute>59||second>59)return false;
  const check=new Date(0);
  check.setUTCFullYear(year,month-1,day);check.setUTCHours(hour,minute,second,0);
  if(check.getUTCFullYear()!==year||check.getUTCMonth()+1!==month||check.getUTCDate()!==day)return false;
  if(m[8]!=='Z'&&(Number(m[10])>23||Number(m[11])>59))return false;
  return Number.isFinite(Date.parse(value));
}
const time=isoTimeValid;
// 판 확인 값(SYNK-talk expectedEditedAt): null이면 「고친 적 없음」, 글이면 화면에 열려 있던 대상의 고친 시각(ISO).
// 즉시 파기, 되살리기, 남은 신고 닫기는 꼭 보내야 한다(GPT 검수 GA1, r3 GA2, GA5). 키가 빠지면 판 확인 없이 처리될 수 있어 400으로 거절한다.
const editedAtValue=value=>value===null||time(value);
// 판 확인 값을 꼭 받아야 하는 쓰기와 그 키.
const PRECONDITION_KEYS=Object.freeze({takedown_pii:['expectedEditedAt'],restore:['expectedState','expectedEditedAt'],dismiss_reports:['expectedState','expectedEditedAt']});

// op → {endpoint, action(community-moderate의 action), write, keys:{이름:[검사, 꼭 있어야 하는지]}}.
// 쓰기 op에는 confirm:true가 따로 붙는다(운영자 함수에는 넘기지 않는다). 즉시 파기는 acknowledgeIrreversible:true도 따로 받는다.
export const COMMUNITY_OPS=Object.freeze({
  queue:{endpoint:'community-moderate',action:'queue',write:false,keys:{}},
  overdue_summary:{endpoint:'community-moderate',action:'overdue_summary',write:false,keys:{}},
  // 원문 전체 보기(읽기): 대기열의 400자 미리보기 너머 본문 전체 · meta · 신고 메모 · 이의 · 감사 줄을 한 대상씩 읽는다.
  inspect:{endpoint:'community-moderate',action:'inspect',write:false,keys:{targetType:[targetType,true],targetId:[uuid,true]}},
  // 되살리기는 화면에 열려 있던 상태(블라인드 또는 운영자 삭제)와 고친 시각을 함께 보낸다. 그사이 바뀌었으면 커뮤니티 서버가 409 STATE_CHANGED로 막는다(r3 GA2, GA5).
  restore:{endpoint:'community-moderate',action:'restore',write:true,keys:{targetType:[targetType,true],targetId:[uuid,true],reason:[reasonText({max:COMMUNITY_TARGET_REASON_MAX}),true],expectedState:[oneOf('blinded','deleted_by_admin'),true],expectedEditedAt:[editedAtValue,true]}},
  delete:{endpoint:'community-moderate',action:'delete',write:true,keys:{targetType:[targetType,true],targetId:[uuid,true],reason:[reasonText({max:COMMUNITY_TARGET_REASON_MAX}),true],bountyOutcome:[oneOf('refund','forfeit'),false]}},
  // 남은 신고 닫기: 공개 중이거나 작성자가 지운 대상의 미처리 신고만 종결한다(작성자 삭제에 개인정보 · 불법 신고가 남았으면 커뮤니티 서버가 즉시 파기를 먼저 요구한다).
  // 공개 중(visible)이나 작성자 삭제(deleted) 가운데 화면에 열려 있던 상태와 고친 시각을 함께 보낸다(r3 GA2, GA5).
  dismiss_reports:{endpoint:'community-moderate',action:'dismiss_reports',write:true,keys:{targetType:[targetType,true],targetId:[uuid,true],reason:[reasonText({max:COMMUNITY_TARGET_REASON_MAX}),true],expectedState:[oneOf('visible','deleted'),true],expectedEditedAt:[editedAtValue,true]}},
  sanction:{endpoint:'community-moderate',action:'sanction',write:true,keys:{memberId:[uuid,true],level:[oneOf(...SANCTION_LEVELS),true],reason:[reasonText(),true]}},
  resolve_appeal:{endpoint:'community-moderate',action:'resolve_appeal',write:true,keys:{appealId:[uuid,true],decision:[oneOf('accepted','rejected'),true],note:[reasonText({min:0})]}},
  takedown_pii:{endpoint:'community-admin-takedown-pii',action:null,write:true,keys:{targetType:[targetType,true],targetId:[uuid,true],reason:[oneOf('pii','secret','illegal'),true],expectedEditedAt:[editedAtValue,true],bountyOutcome:[oneOf('refund','forfeit'),false]}},
  bounty_queue:{endpoint:'community-moderate',action:'bounty_queue',write:false,keys:{}},
  bounty_resolve:{endpoint:'community-moderate',action:'bounty_resolve',write:true,keys:{bountyId:[uuid,true],outcome:[oneOf('award','refund','forfeit'),true],winnerCommentId:[uuid,false],reason:[reasonText({max:300}),true]}},
  credit_adjust:{endpoint:'community-moderate',action:'credit_adjust',write:true,keys:{targetUserId:[uuid,true],delta:[creditDelta,true],bucket:[oneOf('promo','earned','paid'),false],reason:[reasonText({max:300}),true],requestId:[uuid,true]}},
  credit_freeze:{endpoint:'community-moderate',action:'credit_freeze',write:true,keys:{targetUserId:[uuid,true],frozen:[boolVal,true],reason:[reasonText({max:300}),true]}},
  credit_overview:{endpoint:'community-moderate',action:'credit_overview',write:false,keys:{targetUserId:[uuid,true]}},
  member_badge:{endpoint:'community-moderate',action:'member_badge',write:true,keys:{targetUserId:[uuid,true],badge:[oneOf('mentor'),true],enabled:[boolVal,true],reason:[reasonText({max:300}),true]}},
});
export const COMMUNITY_OP_LABELS=Object.freeze({
  queue:'신고 대기열 보기',overdue_summary:'72시간 넘은 신고 보기',inspect:'원문 전체 보기',restore:'되살리기',delete:'일반 정책 삭제',dismiss_reports:'남은 신고 닫기',
  sanction:'작성자 제재',resolve_appeal:'이의 신청 처리',takedown_pii:'개인정보, 비밀값, 불법 내용 즉시 파기',
  bounty_queue:'크레딧 정산 대기열 보기',bounty_resolve:'크레딧 의뢰 정산',credit_adjust:'솔리오 크레딧 조정',credit_freeze:'크레딧 지갑 제한 변경',credit_overview:'회원 크레딧 원장 조회',member_badge:'공식 멘토 공개 배지 변경',
});

// 오류 코드마다 처음 읽는 사람이 알아듣는 한 문장.
const MESSAGES={
  COMMUNITY_INVALID_REQUEST:'요청 내용이 맞지 않아요. 화면을 새로 불러온 뒤 다시 해 주세요.',
  VALIDATION_ERROR:'파기할 글이 그사이 고쳐졌는지 확인하지 못했어요. 원문 전체 보기를 연 뒤 다시 파기해 주세요.',
  COMMUNITY_REASON_REQUIRED:'처리 사유를 2자 이상 적어 주세요. 되살리기와 삭제는 200자, 제재와 메모는 500자까지 쓸 수 있고, 줄바꿈이나 보이지 않는 글자는 빼 주세요.',
  CONFIRM_REQUIRED:'확인 창에서 직접 확인해 주세요.',
  IRREVERSIBLE_CONFIRM_REQUIRED:'원문을 되살릴 수 없다는 안내를 읽고 확인란을 눌러 주세요.',
  SYNK_LOGIN_REQUIRED:'커뮤니티 신고는 SYNK ID로 로그인했을 때만 처리할 수 있어요.',
  REAUTH_REQUIRED:'15분 안에 SYNK ID로 다시 로그인해야 이 일을 할 수 있어요. 「SYNK ID로 다시 로그인」을 눌러 한 번 더 로그인해 주세요.',
  COMMUNITY_FORBIDDEN:'이 SYNK ID에는 커뮤니티 운영 권한이 없어요.',
  NOT_ALLOWED:'이 SYNK ID에는 커뮤니티 운영 권한이 없어요.',
  NOT_FOUND:'그 글이나 댓글, 이의 신청을 찾지 못했어요. 대기열을 새로 불러와 주세요.',
  NOT_ELIGIBLE:'그사이 다른 운영자가 이미 처리했어요. 대기열을 새로 불러와 주세요.',
  NOT_RESTORABLE:'원문이 이미 파기됐거나 되살릴 수 없는 상태예요. 대기열을 새로 불러와 주세요.',
  ALREADY_RESOLVED:'그사이 다른 운영자가 이미 처리했어요. 대기열을 새로 불러와 주세요.',
  STATE_CHANGED:'그사이 글의 상태가 바뀌었어요. 대기열을 새로 불러온 뒤 다시 해 주세요.',
  TAKEDOWN_REQUIRED:'개인정보나 불법 신고가 남아 있어 신고만 닫을 수 없어요. 원문을 확인한 뒤 즉시 파기로 처리해 주세요.',
  VALUE:'요청 내용이 맞지 않아요. 화면을 새로 불러온 뒤 다시 해 주세요.',
  RATE_LIMIT:'짧은 시간에 너무 많이 처리했어요. 잠시 뒤 다시 해 주세요.',
  STORAGE:'원문을 덮어쓰지 못해 파기를 확정하지 않았어요. 원문은 아직 남아 있으니 다시 눌러 주세요.',
  CONTRACT_UNSUPPORTED:'회사 서버와 커뮤니티 서버의 판이 맞지 않아요. 관리자에게 알려 주세요.',
  COMMUNITY_NOT_CONFIGURED:'커뮤니티 운영 연결이 아직 설정 전이에요. SYNK ID 로그인 서버 설정을 확인해 주세요.',
  COMMUNITY_UNAVAILABLE:'커뮤니티 서버에 연결하지 못했어요. 잠시 뒤 다시 해 주세요.',
  COMMUNITY_RESULT_UNCERTAIN:'처리 확인 영수증을 확인하지 못했어요. 다시 보내기 전에 대기열이나 원장을 새로고침해 반영 여부를 먼저 확인해 주세요.',
  COMMUNITY_UNCONFIRMED:'처리됐는지 확인하지 못했어요. 그사이 로그인 상태를 다시 확인해야 했어요. 대기열을 새로 불러와 결과를 확인해 주세요.',
  ALREADY_SETTLED:'이미 정산이 끝난 의뢰예요.',
  INVALID_WINNER:'탈퇴했거나 활동이 제한된 회원의 답변에는 크레딧을 전달할 수 없어요.',
  INSUFFICIENT_CREDITS:'해당 버킷의 사용 가능 크레딧이 부족해 차감할 수 없어요.',
  WALLET_FROZEN:'대상 회원의 크레딧 지갑이 제한된 상태예요.',
  SELF_ACCEPT_NOT_ALLOWED:'의뢰자 본인의 댓글에는 크레딧을 전달할 수 없어요.',
};
const OP_MESSAGES={
  takedown_pii:{NOT_FOUND:'파기할 글이나 댓글을 찾지 못했어요. 이미 파기됐을 수 있으니 대기열을 새로 불러와 주세요.'},
  restore:{VALIDATION_ERROR:'되살릴 글의 상태와 고친 시각을 확인하지 못했어요. 대기열을 새로 불러온 뒤 다시 해 주세요.'},
  dismiss_reports:{VALIDATION_ERROR:'신고를 닫을 글의 상태와 고친 시각을 확인하지 못했어요. 대기열을 새로 불러온 뒤 다시 해 주세요.'},
  resolve_appeal:{NOT_FOUND:'그 이의 신청을 찾지 못했어요. 이의 신청 목록을 새로 불러와 주세요.'},
};
export function communityMessage(code,op=null){
  if(op&&Object.hasOwn(OP_MESSAGES,op)&&Object.hasOwn(OP_MESSAGES[op],code))return OP_MESSAGES[op][code];
  return MESSAGES[code]||'요청을 처리하지 못했어요. 화면을 새로 불러온 뒤 다시 해 주세요.';
}
export function communityError(status,code,{op=null,message=null,retryable=false}={}){
  return Object.assign(new Error(message||communityMessage(code,op)),{status,code,community:true,...(retryable?{retryable:true}:{})});
}

// 화면이 보낸 본문을 op 계약대로 읽는다. 받은 키만 운영자 함수 본문으로 만든다.
export function parseCommunityAdminRequest(input){
  const invalid=()=>communityError(400,'COMMUNITY_INVALID_REQUEST');
  if(!input||typeof input!=='object'||Array.isArray(input)||typeof input.op!=='string'||!Object.hasOwn(COMMUNITY_OPS,input.op))throw invalid();
  const op=input.op,spec=COMMUNITY_OPS[op];
  const allowed=new Set(['op',...Object.keys(spec.keys),...(spec.write?['confirm']:[]),...(op==='takedown_pii'?['acknowledgeIrreversible']:[])]);
  if(Object.keys(input).some(key=>!allowed.has(key)))throw invalid();
  const fields={};
  for(const [key,[check,required]]of Object.entries(spec.keys)){
    if(!Object.hasOwn(input,key)||input[key]===undefined){
      // 판 확인 값(상태, 고친 시각)이 빠지면 그사이 바뀐 글을 잘못 처리할 수 있어 따로 알린다(GA1, r3 GA2, GA5).
      if(PRECONDITION_KEYS[op]?.includes(key))throw communityError(400,'VALIDATION_ERROR',{op});
      if(required)throw invalid();continue;
    }
    if(!check(input[key]))throw (key==='reason'&&op!=='takedown_pii')||key==='note'?communityError(400,'COMMUNITY_REASON_REQUIRED'):invalid();
    fields[key]=input[key];
  }
  if(spec.write){
    if(input.confirm!==true)throw communityError(400,'CONFIRM_REQUIRED');
    if(op==='takedown_pii'&&input.acknowledgeIrreversible!==true)throw communityError(400,'IRREVERSIBLE_CONFIRM_REQUIRED');
  }
  for(const key of ['targetId','memberId','appealId','bountyId','winnerCommentId','targetUserId','requestId'])if(typeof fields[key]==='string')fields[key]=fields[key].toLowerCase();
  if(fields.note==='')delete fields.note;
  const payload=spec.action?{action:spec.action,...fields}:fields;
  return {op,endpoint:spec.endpoint,write:spec.write,payload};
}

// 응답 칸 검사. [검사, 없어도 되는지]
const nullable=check=>value=>value===null||check(value);
const count=value=>Number.isSafeInteger(value)&&value>=0&&value<=10_000_000;
const bool=value=>typeof value==='boolean';
const code=value=>typeof value==='string'&&value.length<=64&&/^[a-z][a-z0-9_]{0,63}$/.test(value);
// 글 제목 · 본문 미리보기 · 사유는 손님이 쓴 글이라 꼴로 거절하지 않고 화면에 보일 만큼만 남긴다. 제어 글자는 빈칸으로 바꾼다.
const STRIP=/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]/g;
function clip(value,max){if(value===null||value===undefined)return null;if(typeof value!=='string')return undefined;const text=value.replace(STRIP,' ').replace(/\s+/g,' ').trim();return text.length>max?text.slice(0,max-1)+'…':text;}
function pick(value,fields){
  if(!value||typeof value!=='object'||Array.isArray(value))return null;
  const result={};
  for(const [key,[check,optional]]of Object.entries(fields)){
    if(!Object.hasOwn(value,key)||value[key]===undefined){if(optional)continue;return null;}
    if(!check(value[key]))return null;
    result[key]=value[key];
  }
  return result;
}
function texts(row,source,fields){for(const [key,max]of Object.entries(fields)){if(!Object.hasOwn(source,key))continue;const value=clip(source[key],max);if(value===undefined)return null;row[key]=value;}return row;}
const list=(value,read)=>{if(!Array.isArray(value)||value.length>COMMUNITY_LIST_MAX)return null;const rows=value.map(read);return rows.every(Boolean)?rows:null;};

const STATE=oneOf('visible','blinded','deleted','deleted_by_admin');
const REPORT={targetType:[targetType],targetId:[uuid],state:[STATE],reportCount:[count],firstReportedAt:[time],lastReportedAt:[nullable(time),true],blindedAt:[nullable(time),true],editedAt:[nullable(time),true],authorId:[nullable(uuid),true],postId:[nullable(uuid),true],reasons:[value=>Array.isArray(value)&&value.length<=10]};
function readReport(item){
  const row=pick(item,REPORT);if(!row)return null;
  const reasons=row.reasons.map(entry=>pick(entry,{reason:[code],count:[count]}));if(!reasons.every(Boolean))return null;row.reasons=reasons;
  return texts(row,item,{title:200,preview:400,blindReason:120});
}
const APPEAL={id:[uuid],targetType:[targetType],targetId:[uuid],authorId:[nullable(uuid)],status:[oneOf('open','accepted','rejected')],createdAt:[time],resolvedAt:[nullable(time),true],purged:[bool]};
const readAppeal=item=>{const row=pick(item,APPEAL);return row&&texts(row,item,{reason:500,title:200});};
const AUDIT={id:[value=>typeof value==='string'&&value.length>0&&value.length<=64&&!CONTROL.test(value)],actorId:[nullable(uuid)],action:[code],at:[time]};
const readAudit=item=>{const row=pick(item,AUDIT);return row&&texts(row,item,{target:120,note:300,bodySha256:64});};
const SUMMARY={openReports:[count],overdue:[count],openAppeals:[count],oldestOverdueAt:[nullable(time),true]};
const readSummary=value=>{const row=pick(value,SUMMARY);return row&&row.overdue<=row.openReports?row:null;};

// Supabase queue는 신고 한 줄마다 대상 글을 붙여 준다(targetState · targetTitle · targetBody …). 화면은 대상마다 한 줄로 묶은 꼴을 쓰므로 여기서 묶는다.
// 신고자 · 신고 메모는 화면에 넘기지 않는다. 이미 묶인 꼴(reasons 배열이 있는 줄)은 그대로 읽는다.
const rawReport=item=>item&&typeof item==='object'&&!Array.isArray(item)&&!Object.hasOwn(item,'reasons');
const RAW_REPORT={targetType:[targetType],targetId:[uuid],targetState:[nullable(STATE),true],targetAuthorId:[nullable(uuid),true],targetReportCount:[count,true],targetEditedAt:[nullable(time),true],reason:[code],createdAt:[time]};
function groupReports(rows){
  if(!Array.isArray(rows)||rows.length>COMMUNITY_LIST_MAX)return null;
  const groups=new Map();
  for(const item of rows){
    const row=pick(item,RAW_REPORT);if(!row)return null;
    for(const key of ['targetTitle','targetBody','targetBlindReason'])if(Object.hasOwn(item,key)&&item[key]!==null&&typeof item[key]!=='string')return null;
    const key=row.targetType+':'+row.targetId;
    let group=groups.get(key);
    if(!group){
      // 대상이 이미 지워져 없으면(행 없음) 「삭제됨」으로 보이고 본문은 비운다.
      group={targetType:row.targetType,targetId:row.targetId,state:row.targetState??'deleted',reportCount:0,firstReportedAt:row.createdAt,lastReportedAt:row.createdAt,
        authorId:row.targetAuthorId??null,reasons:new Map(),title:item.targetTitle??null,preview:item.targetBody??null,blindReason:item.targetBlindReason??null,rows:0,stored:row.targetReportCount??0,
        // 커뮤니티 서버가 대상의 고친 시각을 주면 즉시 파기 때 판 확인 값(expectedEditedAt)으로 되돌려 보낸다. 주지 않으면 칸을 만들지 않는다.
        ...(Object.hasOwn(row,'targetEditedAt')?{editedAt:row.targetEditedAt}:{})};
      groups.set(key,group);
    }
    group.rows+=1;
    if(Date.parse(row.createdAt)<Date.parse(group.firstReportedAt))group.firstReportedAt=row.createdAt;
    if(Date.parse(row.createdAt)>Date.parse(group.lastReportedAt))group.lastReportedAt=row.createdAt;
    group.reasons.set(row.reason,(group.reasons.get(row.reason)||0)+1);
  }
  return [...groups.values()].map(({reasons,rows:seen,stored,...group})=>({...group,reportCount:Math.max(seen,stored),reasons:[...reasons].map(([reason,n])=>({reason,count:n})).slice(0,10)}));
}
const RAW_APPEAL=item=>item&&typeof item==='object'&&!Array.isArray(item)&&!Object.hasOwn(item,'purged')&&Object.hasOwn(item,'bodyPurged')?(({bodyPurged,targetState,targetBlindReason,...rest})=>({...rest,purged:bodyPurged}))(item):item;
// 감사 줄의 after는 jsonb다. 화면에는 사유(after.reason)와 본문 해시(after.body_sha256)만 넘기고 before · after 원본은 넘기지 않는다.
function rawAudit(item){
  if(!item||typeof item!=='object'||Array.isArray(item)||(!Object.hasOwn(item,'after')&&!Object.hasOwn(item,'before')))return item;
  const {before,after,...rest}=item,data=after&&typeof after==='object'&&!Array.isArray(after)?after:{};
  const note=typeof data.reason==='string'?data.reason:typeof data.level==='string'?data.level:typeof data.decision==='string'?data.decision:null;
  return {...rest,...(note!==null?{note}:{}),...(typeof data.body_sha256==='string'&&HEX64.test(data.body_sha256)?{bodySha256:data.body_sha256.toLowerCase()}:{})};
}
// 원문 전체 보기: 운영자가 복구 · 파기 · 이의를 판단할 수 있게 본문은 자르지 않고(20000자 정본 한도) 줄바꿈과 탭만 남긴다.
// 제목 · 사유 · 메모도 글 그대로 넘기고 화면이 escape()로 그린다. 신고자 ID와 감사 줄의 before · after 원본은 넘기지 않는다.
const KEEP_LINES=/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]/g;
function fullText(value,max){if(value===null||value===undefined)return null;if(typeof value!=='string'||value.length>max)return undefined;return value.replace(/\r\n?/g,'\n').replace(KEEP_LINES,' ');}
const META_KEY=/^[A-Za-z][A-Za-z0-9_]{0,39}$/;
function readMeta(value){
  if(value===null||value===undefined)return null;
  if(typeof value!=='object'||Array.isArray(value))return undefined;
  const entries=Object.entries(value);if(entries.length>20)return undefined;
  const out={};
  for(const [key,item]of entries){
    if(!META_KEY.test(key))return undefined;
    if(typeof item==='string'){const text=fullText(item,2000);if(text===undefined)return undefined;out[key]=text;}
    else if(Array.isArray(item)){if(item.length>50||!item.every(entry=>typeof entry==='string'&&entry.length<=2000))return undefined;out[key]=item.map(entry=>fullText(entry,2000));}
    else if(typeof item==='boolean'||(typeof item==='number'&&Number.isFinite(item)))out[key]=item;
    else return undefined;
  }
  return out;
}
const INSPECT_TARGET={targetType:[targetType],id:[uuid],postId:[nullable(uuid),true],boardSlug:[nullable(oneOf('cases','qna','rules')),true],authorId:[nullable(uuid),true],state:[STATE],blindReason:[nullable(value=>typeof value==='string'&&value.length<=200),true],
  bodyPurged:[bool],accepted:[bool,true],reportCount:[count],createdAt:[time],editedAt:[nullable(time),true],deletedAt:[nullable(time),true],purgeAt:[nullable(time),true]};
const INSPECT_REPORT={id:[uuid],reason:[code],createdAt:[time],resolvedAt:[nullable(time),true],resolution:[nullable(code),true]};
const INSPECT_APPEAL={id:[uuid],authorId:[nullable(uuid),true],status:[oneOf('open','accepted','rejected')],createdAt:[time],resolvedAt:[nullable(time),true]};
// GA7·GA8(r4~r6): 이모지·문자 결합용 ZWNJ/ZWJ(U+200C~U+200D)는 보존하고, 제어문자 · 글자 방향 강제 BiDi(U+202A~U+202E, U+2066~U+2069 등)는 공백 치환한다.
const DIAG_CONTROL=/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u200b\u200e\u200f\u2028-\u202e\u2060-\u2069\ufeff]/g;
function cpText(value,max){
  if(value===undefined||value===null)return null;
  if(typeof value!=='string'||value.length>200_000)return undefined;
  const cleaned=value.replace(/\r\n?/g,'\n').replace(DIAG_CONTROL,' ');
  return [...cleaned].length<=max?cleaned:undefined;
}
function readInspectDiagnostic(raw){
  if(raw==null)return null;
  if(typeof raw!=='object'||Array.isArray(raw))return undefined;
  if(typeof raw.feature!=='string'||typeof raw.symptom!=='string')return undefined;
  const feature=cpText(raw.feature,80),symptom=cpText(raw.symptom,3000);
  const humanAsk=raw.humanAsk==null?'':cpText(raw.humanAsk,1000);
  if(!feature||!feature.trim()||!symptom||!symptom.trim()||humanAsk===undefined)return undefined;
  const strList=(arr,maxItems,maxLen)=>{
    if(arr==null)return [];
    if(!Array.isArray(arr)||arr.length>maxItems)return undefined;
    const out=[];
    for(const x of arr){if(typeof x!=='string')return undefined;const s=cpText(x,maxLen);if(s===undefined||s===null)return undefined;out.push(s);}
    return out;
  };
  const triedSteps=strList(raw.triedSteps,10,300),suspectedCauses=strList(raw.suspectedCauses,10,300),selfChecks=strList(raw.selfChecks,10,300);
  if(!triedSteps||!suspectedCauses||!selfChecks)return undefined;
  if(raw.environment!=null&&(typeof raw.environment!=='object'||Array.isArray(raw.environment)))return undefined;
  const srcEnv=raw.environment||{};
  const errCodes=strList(srcEnv.recentErrorCodes,5,120);
  if(!errCodes)return undefined;
  const env={};
  for(const k of ['appVersion','platform','arch','aiTool']){
    const v=cpText(srcEnv[k],60);
    if(v===undefined)return undefined;
    if(v!==null)env[k]=v;
  }
  env.recentErrorCodes=errCodes;
  const diagnosticSource=cpText(raw.diagnosticSource,40);
  if(diagnosticSource===undefined)return undefined;
  return {feature,symptom,environment:env,triedSteps,suspectedCauses,humanAsk,selfChecks,...(diagnosticSource!==null?{diagnosticSource}:{})};
}
function readInspect(data){
  const source=data?.target;const target=pick(source,INSPECT_TARGET);if(!target)return null;
  const title=fullText(source.title,200),body=fullText(source.body,20000),meta=readMeta(source.meta);
  if(title===undefined||body===undefined||meta===undefined)return null;
  if(target.bodyPurged!==(body===null))return null;
  const diagnostic=target.bodyPurged?null:readInspectDiagnostic(source.diagnostic);
  if(diagnostic===undefined)return null;
  const reports=list(data.reports,item=>{const row=pick(item,INSPECT_REPORT);if(!row)return null;const note=fullText(item.note,500);return note===undefined?null:{...row,note};});
  const appeals=list(data.appeals,item=>{const row=pick(item,INSPECT_APPEAL);if(!row)return null;const reason=fullText(item.reason,2000),note=fullText(item.note,2000);return reason===undefined||note===undefined?null:{...row,reason,note};});
  const audit=list(Array.isArray(data.audit)?data.audit.map(rawAudit):data.audit??[],readAudit);
  if(!reports||!appeals||!audit)return null;
  return {target:{...target,title,body,meta,...(diagnostic?{diagnostic}:{})},reports,appeals,audit};
}
const CREDIT_MAX=2_147_483_647;
const creditCount=value=>Number.isSafeInteger(value)&&value>=0&&value<=CREDIT_MAX;
const signedCreditCount=value=>Number.isSafeInteger(value)&&Math.abs(value)<=CREDIT_MAX;
const WALLET_BUCKETS={promoAvailable:[creditCount],earnedAvailable:[creditCount],paidAvailable:[creditCount],promoEscrowed:[creditCount],earnedEscrowed:[creditCount],paidEscrowed:[creditCount]};
const readWallet=value=>{
  const row=pick(value,{available:[creditCount],escrowed:[creditCount],lifetimeEarned:[creditCount],lifetimeSpent:[creditCount],welcomeGrantedAt:[nullable(time),true],frozen:[bool]});
  if(!row)return null;
  const buckets=pick(value.buckets,WALLET_BUCKETS);
  return buckets?{...row,buckets}:null;
};
const LEDGER_ROW={id:[value=>typeof value==='string'&&value.length>0&&value.length<=64&&!CONTROL.test(value)],kind:[code],bucket:[oneOf('promo','earned','paid')],deltaAvailable:[signedCreditCount],deltaEscrowed:[signedCreditCount],afterAvailable:[creditCount],afterEscrowed:[creditCount],refType:[nullable(code),true],refId:[nullable(uuid),true],counterpartyId:[nullable(uuid),true],actorId:[nullable(uuid),true],createdAt:[time]};
const readLedgerRow=item=>{const row=pick(item,LEDGER_ROW);return row&&texts(row,item,{note:300});};
const BOUNTY_QUEUE_ROW={id:[uuid],postId:[uuid],postState:[STATE],sponsorId:[nullable(uuid)],amount:[creditCount],status:[oneOf('open','awarded','expired_refunded','cancelled_refunded','admin_refunded','forfeited','review_expired','review_requested')],winnerCommentId:[nullable(uuid),true],winnerUserId:[nullable(uuid),true],reviewRequestedBy:[nullable(uuid),true],expiresAt:[time],createdAt:[time]};
const readBountyQueueRow=item=>{const row=pick(item,BOUNTY_QUEUE_ROW);return row&&texts(row,item,{postTitle:200,reviewReason:500});};
const DIAG_QUEUE_ROW={id:[uuid],state:[oneOf('open','assigned','answered','resolved','closed','deleted','purged')],bountyAmount:[creditCount],bountyStatus:[oneOf('none','escrowed','awarded','refunded','forfeited','review_expired','review_requested')],bountyExpiresAt:[nullable(time),true],purgeAt:[nullable(time),true],createdAt:[time]};
const readDiagQueueRow=item=>{const row=pick(item,DIAG_QUEUE_ROW);return row&&texts(row,item,{feature:80,symptomExcerpt:200,symptomSummary:200,reviewReason:500});};
const READS={
  inspect:readInspect,
  queue(data){
    const raw=Array.isArray(data.reports)&&data.reports.some(rawReport);
    const reports=list(raw?groupReports(data.reports):data.reports,readReport);
    const appeals=list(Array.isArray(data.appeals)?data.appeals.map(RAW_APPEAL):data.appeals,readAppeal);
    const audit=list(Array.isArray(data.audit)?data.audit.map(rawAudit):data.audit??[],readAudit);
    const summary=readSummary(data.summary);
    // 집계 시각(DB clock_timestamp)이 없으면 어느 요약이 최신인지 가릴 수 없어 받지 않는다(r3 GA1, GA4, GA6).
    if(!time(data.generatedAt))return null;
    return summary&&reports&&appeals&&audit?{generatedAt:data.generatedAt,summary,reports,appeals,audit}:null;
  },
  // 요약도 집계 시각(generatedAt)이 꼭 있어야 한다. 화면은 대기열 요약과 별도 요약 가운데 더 늦게 집계된 쪽을 쓴다(GA3, GA10, r3 GA1).
  overdue_summary(data){if(!time(data.generatedAt))return null;const summary=readSummary(data.summary??data);return summary?{generatedAt:data.generatedAt,summary}:null;},
  bounty_queue(data){
    if(!Array.isArray(data.bounties)||!Array.isArray(data.privateDiagnostics))return null;
    const bounties=list(data.bounties,readBountyQueueRow);
    const privateDiagnostics=list(data.privateDiagnostics,readDiagQueueRow);
    return bounties&&privateDiagnostics?{bounties,privateDiagnostics}:null;
  },
  credit_overview(data){
    if(!Array.isArray(data.ledger))return null;
    const wallet=readWallet(data.wallet);
    const ledger=list(data.ledger,readLedgerRow);
    return wallet&&ledger?{wallet,ledger}:null;
  },
};
const bountySettledOk=value=>value===null||Boolean(pick(value,{bountyId:[uuid],outcome:[oneOf('refund','forfeit','admin_refunded','forfeited')],amount:[creditCount]}));
const WRITES={
  restore:{state:[oneOf('visible'),true]},
  delete:{state:[oneOf('deleted_by_admin'),true],purgeAt:[nullable(time),true],bountySettled:[bountySettledOk,true]},
  dismiss_reports:{closed:[count],resolution:[oneOf('dismissed','author_deleted')]},
  sanction:{sanctionId:[uuid,true],memberId:[uuid,true],level:[oneOf(...SANCTION_LEVELS),true],until:[nullable(time),true]},
  resolve_appeal:{appealId:[uuid,true],status:[oneOf('accepted','rejected'),true],restored:[bool,true]},
  // 즉시 파기 사유는 SYNK-talk community-admin-takedown-pii와 같은 셋(pii · secret · illegal)이다(GA2).
// 즉시 파기는 덮어쓴 시각과 지운 본문의 SHA-256 해시가 영수증이다. 둘 중 하나라도 없으면 확정으로 보지 않는다.
  // 이미 파기된 건을 다시 누르면 커뮤니티 서버가 처음 파기의 시각과 해시를 alreadyPurged:true로 돌려준다(중복 클릭 멱등).
  // 예약 파기처럼 해시를 남기지 않은 옛 건만 해시가 null일 수 있고, 그때도 alreadyPurged:true여야 영수증으로 받는다.
  takedown_pii:{purgedAt:[time],bodySha256:[nullable(value=>typeof value==='string'&&HEX64.test(value))],alreadyPurged:[bool,true],bountySettled:[bountySettledOk,true]},
  bounty_resolve:{bountyId:[uuid],outcome:[oneOf('award','refund','forfeit')],settled:[v=>v===true]},
  credit_adjust:{wallet:[value=>Boolean(readWallet(value))],replayed:[bool,true]},
  credit_freeze:{wallet:[value=>Boolean(readWallet(value))]},
  member_badge:{targetUserId:[uuid],badge:[oneOf('mentor')],enabled:[bool]},
};
// 결과마다 화면에 그대로 보일 한 문장(있을 때만).
export const COMMUNITY_RESULT_MESSAGES=Object.freeze({
  alreadyPurged:'이미 파기된 글이에요. 처음 파기했을 때의 시각과 해시를 다시 보여 드려요.',
  // 해시가 없어도 파기 시각(purgedAt)은 영수증에 남는다. 해시만 남지 않았다고 알린다(GA5).
  alreadyPurgedNoHash:'이미 파기된 글이에요. 예약 파기로 정리된 건이라 본문 해시는 남지 않았어요.',
  // 파기 사유(pii, secret, illegal)를 단정하지 않는다(GA6).
  appealKeptPurged:'이의를 받아들였지만 이미 영구 파기된 글이라 본문은 복구되지 않았어요.',
});
function resultMessage(op,result){
  if(op==='takedown_pii'&&result.alreadyPurged===true)return result.bodySha256===null?COMMUNITY_RESULT_MESSAGES.alreadyPurgedNoHash:COMMUNITY_RESULT_MESSAGES.alreadyPurged;
  if(op==='resolve_appeal'&&result.status==='accepted'&&result.restored===false)return COMMUNITY_RESULT_MESSAGES.appealKeptPurged;
  return null;
}

// 운영자 함수의 응답을 회사 화면의 답으로 바꾼다.
// 401 REAUTH_REQUIRED는 상태를 409로 준다(화면의 401은 「로그아웃됨」으로 읽혀 회사 세션 화면을 지운다). 그 밖의 401 · 403은 COMMUNITY_FORBIDDEN이다.
export function readCommunityResponse(op,status,data){
  const unavailable=()=>communityError(503,'COMMUNITY_UNAVAILABLE',{retryable:true});
  if(!Object.hasOwn(COMMUNITY_OPS,op))throw unavailable();
  if(status>=200&&status<300){
    if(data?.ok!==true)throw unavailable();
    // 즉시 파기가 200 ok:true로 돌아왔는데 영수증이 빠졌으면 운영자 함수에는 닿았다는 뜻이다. 연결 실패처럼 다시 누르게 하지 않고 결과 미확인으로 잠근다(GA3).
    const uncertain=()=>communityError(502,'COMMUNITY_RESULT_UNCERTAIN');
    const result=COMMUNITY_OPS[op].write?pick(data,WRITES[op]):READS[op](data);
    if(!result)throw (op==='takedown_pii'||op==='credit_adjust'||op==='bounty_resolve'||(op==='delete'&&data?.bountySettled!=null))?uncertain():unavailable();
    if(op==='takedown_pii'){
      if(result.bodySha256===null&&result.alreadyPurged!==true)throw uncertain();
      if(result.bodySha256!==null)result.bodySha256=result.bodySha256.toLowerCase();
    }
    if(op==='credit_adjust'||op==='credit_freeze')result.wallet=readWallet(result.wallet);
    if((op==='delete'||op==='takedown_pii')&&result.bountySettled)result.bountySettled=pick(result.bountySettled,{bountyId:[uuid],outcome:[oneOf('refund','forfeit','admin_refunded','forfeited')],amount:[creditCount]});
    const message=resultMessage(op,result);
    return {ok:true,op,...result,...(message?{message}:{})};
  }
  const raw=typeof data?.error?.code==='string'?data.error.code:typeof data?.code==='string'?data.code:typeof data?.error==='string'?data.error:null;
  const errorCode=raw&&CODE.test(raw)?raw:null;
  if(status===401&&errorCode==='REAUTH_REQUIRED')throw communityError(409,'REAUTH_REQUIRED');
  if(status===401||status===403)throw communityError(403,'COMMUNITY_FORBIDDEN');
  if(status===426)throw communityError(503,'CONTRACT_UNSUPPORTED');
  // 덮어쓰기 실패(STORAGE)는 확정하지 않았다는 뜻이라 다시 누르면 된다.
  if(errorCode==='STORAGE')throw communityError(503,'STORAGE',{op,retryable:true});
  if([400,404,409,429].includes(status)&&errorCode&&Object.hasOwn(MESSAGES,errorCode))throw communityError(status,errorCode,{op});
  if([400,404,409,429].includes(status))throw communityError(status,status===404?'NOT_FOUND':status===409?'STATE_CHANGED':status===429?'RATE_LIMIT':'VALUE',{op});
  throw unavailable();
}

// 아침 알림(설계 1.3 끝 문단): 72시간 안에 처리하지 못한 신고가 있으면 한 줄을 만든다. 순수 함수라 어떤 입력에서도 던지지 않는다.
// 요약이 없거나(미연결 · 오류) 꼴이 틀리거나 0건이면 null이다. null이면 부르는 쪽은 기존 알림을 그대로 둔다.
export function buildCommunityOverdueNotice(summary,{now=Date.now()}={}){
  try{
    const row=summary&&typeof summary==='object'&&!Array.isArray(summary)?readSummary(summary.summary&&typeof summary.summary==='object'?summary.summary:summary):null;
    if(!row||row.overdue<1)return null;
    const oldest=row.oldestOverdueAt?Date.parse(row.oldestOverdueAt):NaN;
    const hours=Number.isFinite(oldest)&&oldest<=now?Math.floor((now-oldest)/3600_000):null;
    const age=hours!==null&&hours>=COMMUNITY_OVERDUE_MS/3600_000?` 가장 오래된 건은 ${hours>=48*2?Math.floor(hours/24)+'일':hours+'시간'}째 기다리고 있어요.`:'';
    return {
      kind:'community-overdue',level:'danger',count:row.overdue,openReports:row.openReports,openAppeals:row.openAppeals,
      title:'커뮤니티 신고 72시간 넘음',
      text:`72시간 안에 처리하지 못한 커뮤니티 신고가 ${row.overdue.toLocaleString('ko-KR')}건 있어요.${age} 관리자 화면의 「커뮤니티 신고」에서 먼저 처리해 주세요.`,
      href:'/?tab=admin',
    };
  }catch{return null;}
}
// 같은 날(한국 시간) 이미 아침 알림을 올렸는지 가리는 날짜 열쇠.
export function communityNoticeDay(at){const value=Date.parse(at);return Number.isFinite(value)?new Date(value+9*3600_000).toISOString().slice(0,10):null;}
