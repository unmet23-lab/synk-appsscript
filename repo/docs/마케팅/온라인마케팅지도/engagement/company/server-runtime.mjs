import { AsyncLocalStorage } from 'node:async_hooks';
import { createServer } from 'node:http';
import { existsSync, readFileSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { Store, now, token, hash, publicUser } from './store.mjs';
import {createJsonCompressor,acceptsGzip,compressJsonBody} from './json-compression.mjs';
import { createClientAddress, createAttemptLimiter, createConcurrencyGuard } from './request-security.mjs';
import { collectChannel, createYoutubeOwnerCache } from './collectors.mjs';
import { createStaticResponder } from './static-response.mjs';
import { createStaticSet } from './static-set.mjs';
import { isWorkspaceOwner } from './workspace-owner.mjs';
import { grantMessage, GRANT_OP_LABELS, ENTITLEMENT_CHOICES, ENTITLEMENT_REVOKE_ONLY } from './admin-grants.mjs';
import { buildCommunityOverdueNotice, communityNoticeDay } from './community-moderation.mjs';
import { hasWorkspaceFeature, requireWorkspaceFeature } from './workspace-access.mjs';
import { createCompanyDocumentChanges } from './company-document-changes.mjs';
import { createMediaCloud,metadataCredentials,cloudLoggingAlert,registerMediaCloud } from './studio-media-cloud.mjs';
import { createMessenger } from '../../../../../tools/company-messenger/server.mjs';
import { resolvePlatformUrl } from '../../../../../tools/company-messenger/platform-navigation.mjs';
import { createSynkIdentity, synkIdentityConfig } from './synk-identity.mjs';
import { createCustomerIdentity, customerIdentityConfig } from './customer-identity.mjs';

const here=dirname(fileURLToPath(import.meta.url));
const safeError=message=>String(message||'처리하지 못했어요.').replace(/(?:Bearer\s+|access_token=|refresh_token=)[^\s&]+/gi,'[보호된 값]').slice(0,400);
const httpError=(message,status=400)=>Object.assign(new Error(message),{status});
function decodeSegment(raw){try{return decodeURIComponent(raw);}catch{throw httpError('요청 주소를 확인해 주세요.',400);}}
const text=(value,max=200)=>String(value??'').trim().slice(0,max);
/* GA1 · GA3(merge3-r2): 광고 메일 보낸 곳 전화 검증 — 숫자 · 괄호 묶음 사이에 구분자(- . 공백) 하나씩, 맨 앞 + 하나만, 숫자 7~20자리. */
function validContactPhone(raw) {
  if (typeof raw !== 'string') return false;
  const s = raw.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!s || s.length > 40) return false;
  if (!/^\+?(?:\(\d{1,5}\)|\d)(?:(?:\s*[-.]\s*|\s)?(?:\(\d{1,5}\)|\d))*$/.test(s)) return false;
  if (/\([^)]*\)\s*\(/.test(s)) return false;
  const digits = s.replace(/\D/g, '');
  return digits.length >= 7 && digits.length <= 20;
}
const isLocalHost=host=>['127.0.0.1','localhost','::1'].includes(host);

export { here, httpError, safeError, decodeSegment, text, validContactPhone, isLocalHost };

export function createServerRuntime(options, lifecycle, getServices, responseHeaders) {
  for(const key of ['legacyMapPath','legacyRecordsPath'])if(options[key]!==undefined&&(typeof options[key]!=='string'||!options[key].trim()))throw new Error(`${key}는 비어 있지 않은 파일 경로 문자열이어야 합니다.`);
  const legacyMapPath=options.legacyMapPath??join(here,'../../dashboard/src/data.json');
  const legacyRecordsPath=options.legacyRecordsPath??join(here,'../data/records.json');
  const deliveryCheckSchedule=options.deliveryCheckSchedule??(options.schedule!==false);
  if(typeof deliveryCheckSchedule!=='boolean')throw httpError('납품 파일 점검 자동 실행 설정을 확인해 주세요.');
  const backgroundJobsSetting=process.env.SYNK_COMPANY_BACKGROUND_JOBS_ENABLED??'1';
  if(!['0','1'].includes(backgroundJobsSetting))throw new Error('SYNK_COMPANY_BACKGROUND_JOBS_ENABLED는 0 또는 1이어야 합니다.');
  const backgroundJobsEnabled=backgroundJobsSetting==='1';
  const workroomScheduleSetting=process.env.SYNK_COMPANY_WORKROOM_SCHEDULE_ENABLED;
  if(workroomScheduleSetting!==undefined&&!['0','1'].includes(workroomScheduleSetting))throw new Error('SYNK_COMPANY_WORKROOM_SCHEDULE_ENABLED는 0 또는 1이어야 합니다.');
  const workroomScheduleEnabled=workroomScheduleSetting===undefined?backgroundJobsEnabled:workroomScheduleSetting==='1';
  const channelCollectionEnabled=options.channelCollectionEnabled??(backgroundJobsEnabled||workroomScheduleEnabled);
  if(typeof channelCollectionEnabled!=='boolean')throw httpError('채널 통계 자동 수집 설정을 확인해 주세요.');
  const publicationPerformanceSchedule=options.publicationPerformanceSchedule??(workroomScheduleEnabled&&options.schedule!==false);
  if(typeof publicationPerformanceSchedule!=='boolean')throw httpError('게시 후 성과 자동 수집 설정을 확인해 주세요.');
  // 집계가 찾은 새 공개 게시물을 24·72시간 관측에 자동 등록한다(10-20). 성과 자동 수집이 도는 서버에서만 켜고, 환경 변수 0으로 끈다.
  const performanceAutoTrackSetting=process.env.SYNK_COMPANY_PERFORMANCE_AUTO_TRACK??'1';
  if(!['0','1'].includes(performanceAutoTrackSetting))throw new Error('SYNK_COMPANY_PERFORMANCE_AUTO_TRACK는 0 또는 1이어야 합니다.');
  const performanceAutoTrack=options.performanceAutoTrack??(publicationPerformanceSchedule&&performanceAutoTrackSetting==='1');
  if(typeof performanceAutoTrack!=='boolean')throw httpError('게시물 성과 자동 등록 설정을 확인해 주세요.');
  if(options.workNotificationsEnabled!==undefined&&typeof options.workNotificationsEnabled!=='boolean')throw new Error('workNotificationsEnabled는 boolean이어야 합니다.');
  const workNotificationsSetting=options.workNotificationsEnabled??process.env.SYNK_COMPANY_WORK_NOTIFICATIONS_ENABLED??backgroundJobsSetting;
  if(![true,false,'0','1'].includes(workNotificationsSetting))throw new Error('SYNK_COMPANY_WORK_NOTIFICATIONS_ENABLED는 0 또는 1이어야 합니다.');
  const workNotificationsEnabled=workNotificationsSetting===true||workNotificationsSetting==='1';
  const clientAddress=createClientAddress(options.trustedProxyIps??process.env.SYNK_COMPANY_TRUSTED_PROXY_IPS??'');
  const port=Number(options.port??process.env.SYNK_COMPANY_PORT??4191);
  const host=options.host??process.env.SYNK_COMPANY_HOST??'127.0.0.1';
  const production=options.production===true||process.env.NODE_ENV==='production'||!isLocalHost(host);
  const originUrl=new URL(options.origin??process.env.SYNK_COMPANY_ORIGIN??`http://127.0.0.1:${port}`);
  const origin=originUrl.origin;
  const webPushSetting=options.webPushEnabled??process.env.SYNK_COMPANY_WEB_PUSH_ENABLED??'0';
  if(![true,false,'0','1'].includes(webPushSetting))throw new Error('SYNK_COMPANY_WEB_PUSH_ENABLED는 0 또는 1이어야 합니다.');
  const webPushEnabled=webPushSetting===true||webPushSetting==='1';
  if(webPushEnabled&&originUrl.protocol!=='https:')throw new Error('기기 알림에는 HTTPS 회사 주소가 필요합니다.');
  if(!isLocalHost(host)&&originUrl.protocol!=='https:')throw new Error('크루용 서버에는 HTTPS 회사 주소가 필요합니다.');
  if(originUrl.pathname!=='/'||originUrl.search||originUrl.hash||originUrl.username)throw new Error('회사 주소에는 경로를 넣지 마세요.');
  const platformUrl=resolvePlatformUrl(options.platformUrl===undefined?process.env.SYNK_PLATFORM_URL:options.platformUrl,{origin});
  const dataDir=options.store?.directory??options.dataDir??process.env.SYNK_COMPANY_DATA??join(here,'data');
  if(existsSync(join(dataDir,'PREPARATION_INCOMPLETE')))throw new Error('복구 검증을 마치지 않은 데이터입니다. 복구 인수 절차를 완료한 뒤 시작해 주세요.');
  if((options.requireExistingData??process.env.SYNK_COMPANY_REQUIRE_EXISTING_DATA==='1')&&['company.sqlite','encryption.key','workspace-integration.json'].some(file=>!existsSync(join(dataDir,file))))throw new Error('클라우드용 회사 데이터와 암호화 키를 먼저 복구해야 합니다. 빈 데이터로 시작하지 않습니다.');
  const store=options.store??new Store(dataDir);
  // 작업실 영상 클라우드(2026-11-16 유호님 「클라우드로 옮기기」): 읽는 자리가 이 폴더로 찾는다. 스위치 파일이 없으면 아무것도 올리지 않고, 장부가 비었으면 버킷도 부르지 않는다.
  const mediaCloudCredentials=options.mediaCloudCredentials??metadataCredentials();
  const mediaCloud=options.mediaCloud===false?null:createMediaCloud({store,credentials:mediaCloudCredentials,gcs:options.mediaCloudGcs,alert:options.mediaCloudAlert??cloudLoggingAlert({credentials:mediaCloudCredentials}),options:options.mediaCloudOptions,log:(...parts)=>console.error('[media-cloud]',...parts.slice(1))});
  if(mediaCloud)registerMediaCloud(store.directory,mediaCloud);
  const integrationFile=join(store.directory,'workspace-integration.json');
  let integrationConfig={};
  if(existsSync(integrationFile)){
    try{integrationConfig=JSON.parse(readFileSync(integrationFile,'utf8'));}catch{throw new Error('사내 앱 통합 설정을 읽을 수 없습니다.');}
  }
  const messengerDataDir=options.messengerDataDir??integrationConfig.messengerDataDir??process.env.MESSENGER_DATA_DIR??((options.dataDir||options.store)?join(store.directory,'messenger'):resolve(here,'../../../../../tools/company-messenger/data'));
  // Screen files may come from a host static set (deploy/static/README.md); server-read files never do.
  const staticSet=options.staticSet??createStaticSet({root:options.staticRoot??process.env.SYNK_COMPANY_STATIC_ROOT??'',repository:resolve(here,'../../../../..')});
  let messenger;
  const synkIdentity=createSynkIdentity({store,origin,config:options.synkIdentityConfig===undefined?synkIdentityConfig():options.synkIdentityConfig,fetch:options.synkIdentityFetch,verifyIdentity:options.synkIdentityVerifier,now:options.synkIdentityNow,onRevoked:()=>messenger?.disconnectRevoked(),clientAddress});
  const customerConfig=options.synkCustomerIdentityConfig===undefined?customerIdentityConfig():options.synkCustomerIdentityConfig;
  const customerIdentity=createCustomerIdentity({store,origin,config:customerConfig,fetch:options.synkCustomerIdentityFetch,now:options.synkCustomerIdentityNow,clientAddress});
  const documentChanges=createCompanyDocumentChanges(store.db);
  const messengerHttpScope=new AsyncLocalStorage();
  const inMessengerHttp=fn=>messengerHttpScope.getStore()?store.readScope(fn):fn();
  messenger=createMessenger({dataDir:messengerDataDir,staticResponderFactory:createStaticResponder,publicFile:file=>staticSet.file(file),driveStorage:options.messengerDriveStorage,voice:options.messengerVoice,basePath:'/messenger',platformUrl,backgroundJobsEnabled,workNotificationsEnabled,integration:{
    origin,identityLinks:options.messengerIdentityLinks??integrationConfig.identityLinks??[],
    directoryRevision:documentChanges.directoryRevision,
    listUsers:()=>store.all('users'),listTeams:()=>store.all('teams'),workspaceName:()=>store.get('settings','company')?.companyName||'SYNK',
    notifications:{
      list:companyUserId=>inMessengerHttp(()=>{
        const { clientNotifications, automationNotifications, socialMarketing, socialPublishing, ownerAlerts, pathCases } = getServices() ?? {};
        const user=store.get('users',companyUserId);return [...(hasWorkspaceFeature(user,'clients')?clientNotifications?.list(user).notifications||[]:[]),...(hasWorkspaceFeature(user,'production')?automationNotifications?.list(user).notifications||[]:[]),...(hasWorkspaceFeature(user,'social')?socialMarketing?.notifications(user,socialPublishing.summary(user))||[]:[]),...(user?.active&&ownerAlerts?ownerAlerts.list(user).notifications:[]),...(pathCases?pathCases.notifications(user):[])];}),
      read:(companyUserId,id)=>inMessengerHttp(()=>{
        const { clientNotifications, automationNotifications, socialMarketing, socialPublishing, ownerAlerts, pathCases } = getServices() ?? {};
        const user=store.get('users',companyUserId);if(ownerAlerts?.owns(id))return ownerAlerts.read(user,id);if(pathCases?.owns(id))return pathCases.readAlert(user,id);requireWorkspaceFeature(user,id.startsWith('social:')?'social':id.startsWith('automation:')?'production':'clients');return id.startsWith('social:')?socialMarketing.readNotifications(user,socialPublishing.summary(user),id):id.startsWith('automation:')?automationNotifications.read(user,id):clientNotifications.read(user,id);}),
      readAll:companyUserId=>inMessengerHttp(()=>{
        const { clientNotifications, automationNotifications, socialMarketing, socialPublishing, ownerAlerts, pathCases } = getServices() ?? {};
        const user=store.get('users',companyUserId);if(hasWorkspaceFeature(user,'clients'))clientNotifications.readAll(user);if(hasWorkspaceFeature(user,'production'))automationNotifications?.readAll(user);if(hasWorkspaceFeature(user,'social'))socialMarketing?.readNotifications(user,socialPublishing.summary(user));if(user?.active)ownerAlerts?.readAll(user);if(user?.active)pathCases?.readAllAlerts(user);}),
    },
    // 통화 초대는 45초만 산다(10-20). 30초 주기를 기다리지 않고 PULSE 변경과 같은 깨우기로 기기 알림을 바로 한 번 보낸다. 기기 알림이 꺼져 있으면 아무것도 하지 않는다.
    wakeDeviceNotifications:()=>getServices().notifyPulseDevices(),
    authenticate(req){const auth=session(req);if(!auth)return null;return {companyUserId:auth.user.id,role:auth.user.role,canWrite:auth.user.role!=='viewer',canManage:auth.user.role==='admin',csrfToken:auth.body.csrfToken,token:auth.hash,parentOrigin:origin};},
    resolveWorkspaceLink({companyUserId,recipientCompanyUserIds,workspaceLink,purpose}){
      const url=new URL(workspaceLink.url,origin),params=new URLSearchParams(url.hash?url.hash.slice(1):url.search),draftId=params.get('draftId');
      if(draftId){const {content}=getServices();return (purpose==='restore'?content.reviewRestore:content.reviewShare)(store.get('users',companyUserId),draftId,recipientCompanyUserIds).workspaceLink;}
      if(workspaceLink.kind==='content-review')throw httpError('검토할 기획을 선택해 주세요.');
      return workspaceLink;
    },
  }});
  // 메신저 구판(direct-task-service.mjs 미포함 배포판 포함)에서도 삭제 취소된 requestId의 뒤늦은 할 일 생성 자체를 410으로 차단한다.
  // UUID를 소문자로 정규화하고, company.sqlite BEGIN IMMEDIATE 거래로 생성·취소를 직렬화해 두 프로세스 경합을 막는다.
  const rawCreateTask=messenger.createTaskForCompanyUser,rawRemoveTask=messenger.removeTaskForCompanyUser;
  const inCancelTx=fn=>store.db.isTransaction?fn():store.transaction(fn);
  const normReqId=requestId=>{if(typeof requestId!=='string')return null;const norm=requestId.trim().toLowerCase();return norm||null;};
  // r6 GA4 · r2 GA3/GA5 · r3 GA1/GA2/GA9/CA1: 기동 시 전체 취소 키를 요청 경로와 동일한 normReqId로 1회 정규화 이관한다.
  // 손상 본문 행은 원본을 삭제하지 않고 그대로 보존하면서 정규 키가 없을 때만 410 차단 표식을 함께 기록해 삭제 취소 차단을 유지한다.
  const hasCancelRow=store.db.prepare("SELECT 1 FROM documents WHERE kind='directTaskCancellations' AND id=?");
  const isCancelObject=v=>Boolean(v&&typeof v==='object'&&!Array.isArray(v));
  // web-r12 GA8: 빈 객체처럼 실제 취소 기록 필드가 없는 본문은 유효한 취소 기록으로 보지 않는다
  // web-r13 GA5: cancelledAt은 실제로 파싱되는 시각일 때만 유효하다. "invalid-date" 같은 문자열은 손상 본문으로 본다
  // web-r14 GA6: Date.parse silently rolls 2026-02-30 over to March 2, so a calendar-impossible date must be rejected before parsing.
  const ISO_CANCEL_AT_RE=/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,3}))?(Z|[+-]\d{2}:\d{2})$/;
  const isValidCancelAt=v=>{
    if(typeof v==='number')return Number.isFinite(v)&&!Number.isNaN(new Date(v).getTime());
    if(typeof v!=='string')return false;
    const s=v.trim(),m=ISO_CANCEL_AT_RE.exec(s);
    if(!m)return false;
    const y=Number(m[1]),mo=Number(m[2]),d=Number(m[3]),h=Number(m[4]),mi=Number(m[5]),sc=Number(m[6]),tz=m[8];
    if(mo<1||mo>12||d<1||d>31||h>23||mi>59||sc>59)return false;
    if(tz!=='Z'){const tzh=Number(tz.slice(1,3)),tzm=Number(tz.slice(4,6));if(tzh>23||tzm>59)return false;}
    const cal=new Date(Date.UTC(y,mo-1,d));
    if(cal.getUTCFullYear()!==y||cal.getUTCMonth()+1!==mo||cal.getUTCDate()!==d)return false;
    return Number.isFinite(Date.parse(s));
  };
  const isValidCancel=v=>isCancelObject(v)&&v.malformed!==true&&(isValidCancelAt(v.cancelledAt)||(v.cancelled===true&&(v.cancelledAt===undefined||v.cancelledAt===null)));
  const readCancelRow=id=>{try{return store.get('directTaskCancellations',id);}catch{return null;}};
  inCancelTx(()=>{
    if(store.get('migrations','directTaskCancellations_canonical_v1'))return;
    const rows=store.db.prepare("SELECT id, body FROM documents WHERE kind='directTaskCancellations'").all();
    let malformedPreserved=0;
    const migratedAt=new Date().toISOString();
    for(const row of rows){
      const sep=row.id.indexOf(':');
      if(sep<1)continue;
      const uid=row.id.slice(0,sep),norm=normReqId(row.id.slice(sep+1));
      if(!norm)continue;
      const canonical=`${uid}:${norm}`;
      if(canonical===row.id)continue;
      let parsed=null;
      try{parsed=JSON.parse(row.body);}catch{parsed=null;}
      // web-r11 GA5: 정규 키 본문이 null이나 비객체면 유효한 취소 기록이 없는 것으로 보고 덮어쓰며, 정규 키에 유효한 기록이 확인된 뒤에만 구 키를 지운다
      const existing=readCancelRow(canonical);
      // web-r12 GA8: 객체여도 취소 기록 필드가 없는 본문(예: {})은 손상 본문과 같이 원본을 보존하고 차단 표식만 남긴다
      if(!isValidCancel(parsed)){
        malformedPreserved++;
        console.error('[company-server] directTaskCancellations migration preserved malformed row:',row.id);
        // web-r12 GA2: 정규 키 행이 아예 없을 때만 차단 표식을 쓴다. 이미 있는 정규 키 본문(손상본 포함)은 복구 가능성을 위해 절대 덮어쓰지 않는다
        if(!hasCancelRow.get(canonical)){
          store.put('directTaskCancellations',canonical,{id:canonical,legacyId:row.id,malformed:true,migratedAt});
        }
        continue;
      }
      if(!isValidCancel(existing)){
        store.put('directTaskCancellations',canonical,{...parsed,id:canonical});
      }
      if(isValidCancel(readCancelRow(canonical))){
        store.remove('directTaskCancellations',row.id);
      }else{
        malformedPreserved++;
        console.error('[company-server] directTaskCancellations migration kept legacy row (canonical not valid):',row.id);
      }
    }
    store.put('migrations','directTaskCancellations_canonical_v1',{version:1,migratedAt,malformedPreserved});
  });
  const isTaskCancelled=(companyUserId,norm)=>Boolean(hasCancelRow.get(`${companyUserId}:${norm}`));
  messenger.removeTaskForCompanyUser=(companyUserId,input)=>inCancelTx(()=>{
    const res=rawRemoveTask(companyUserId,input);
    const norm=typeof companyUserId==='string'&&companyUserId?normReqId(input?.requestId):null;
    if(norm)store.put('directTaskCancellations',`${companyUserId}:${norm}`,{id:`${companyUserId}:${norm}`,cancelledAt:clock()});
    return res;
  });
  messenger.createTaskForCompanyUser=(companyUserId,input)=>inCancelTx(()=>{
    const norm=typeof companyUserId==='string'&&companyUserId?normReqId(input?.requestId):null;
    if(norm&&isTaskCancelled(companyUserId,norm))throw httpError('처음 등록한 업무가 지워졌거나 취소됐어요. 새 업무로 등록해 주세요.',410);
    return rawCreateTask(companyUserId,input);
  });
  const legacyPort=options.legacyMessengerPort??integrationConfig.legacyMessengerPort;
  if(legacyPort!==undefined&&(!Number.isInteger(legacyPort)||legacyPort<1||legacyPort>65535||legacyPort===port))throw new Error('이전 메신저 연결 포트를 확인해 주세요.');
  const redirectServer=legacyPort===undefined?null:createServer((req,res)=>{
    if(!['GET','HEAD'].includes(req.method)){res.writeHead(405,{'Allow':'GET, HEAD'});res.end();return;}
    if(req.url==='/api/health'){const value=JSON.stringify({service:'synk-workspace-redirect',version:1});res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(req.method==='HEAD'?undefined:value);return;}
    res.writeHead(302,{'Location':origin+'/?tab=messenger','Cache-Control':'no-store'});res.end();
  });
  // One YouTube owner-check cache for channel collection, post performance and the comment inbox (shared daily quota).
  const youtubeOwnerCache=options.youtubeOwnerCache??createYoutubeOwnerCache(),collector=options.collector??((input,credentials,collectOptions={})=>collectChannel(input,credentials,{...collectOptions,youtubeOwnerCache}));
  const loginNow=options.loginNow??(()=>Date.now()),loginWork=createConcurrencyGuard(4);
  const loginPair=createAttemptLimiter({limit:8,windowMs:15*60000,now:loginNow});
  const loginIp=createAttemptLimiter({limit:30,windowMs:15*60000,now:loginNow});
  const loginAccount=createAttemptLimiter({limit:50,windowMs:15*60000,now:loginNow});
  const loginGlobal=createAttemptLimiter({limit:120,windowMs:60000,maxEntries:1,now:loginNow});
  // Password-reset links (2026-10-23): an unknown or used link counts against the address like a failed login.
  const resetIp=createAttemptLimiter({limit:30,windowMs:15*60000,now:loginNow});
  const RESET_LINK_MINUTES=60,RESET_LINK_EXPIRED='이 재설정 링크는 만료됐거나 이미 썼어요. 관리자에게 새 링크를 부탁해 주세요.';
  const pulseAttempts=createAttemptLimiter({limit:30,windowMs:15*60000,now:loginNow});
  const pulseShareAttempts=createAttemptLimiter({limit:30,windowMs:15*60000,now:loginNow});
  // 내 모델 증표(판 4): 주소(IP)마다 분당 30번.
  const pulseProofIp=createAttemptLimiter({limit:30,windowMs:60000,now:loginNow});
  // 메일 코드로 다시 열기(판 4): 주소(IP)마다 한 시간에 코드 요청 10번 · 틀린 확인 20번.
  const waitlistIp=createAttemptLimiter({limit:10,windowMs:60*60000,now:loginNow});
  const mailOpenIp=createAttemptLimiter({limit:10,windowMs:60*60000,now:loginNow}),mailVerifyIp=createAttemptLimiter({limit:20,windowMs:60*60000,now:loginNow});
  // 공통 초대 조회(/api/invite/inspect): 주소(IP)마다 15분에 30번까지 틀릴 수 있다. 한 종류로 확인된 조회와 저장소 오류는 몫을 돌려받고, 틀렸거나 둘 다 맞은 조회만 남는다(메모리 카운터일 뿐 저장소에는 쓰지 않는다).
  const inviteLookupIp=createAttemptLimiter({limit:30,windowMs:15*60000,now:loginNow});
  const INVITE_LOOKUP_REFUSED='초대를 확인하지 못했어요. 받은 링크나 코드가 맞는지, 아직 유효한지 확인해 주세요.';
  const clock=()=>options.clock?.()||now();

  function admin(user) {if(user.role!=='admin')throw httpError('관리자만 바꿀 수 있어요.',403);}
  const inFlightCodeIssues=new Map();
  const acquireCodeIssueSlot=(userId,requestId)=>{
    let map=inFlightCodeIssues.get(userId);
    if(!map){map=new Map();inFlightCodeIssues.set(userId,map);}
    map.set(requestId,(map.get(requestId)||0)+1);
    let released=false;
    return ()=>{
      if(released)return;
      released=true;
      const prev=map.get(requestId)||0;
      if(prev<=1)map.delete(requestId);
      else map.set(requestId,prev-1);
      if(!map.size&&inFlightCodeIssues.get(userId)===map)inFlightCodeIssues.delete(userId);
    };
  };
  const pendingCodeIssuesToday=(userId,excludeRequestId)=>{
    const since=Date.parse(clock())-86400_000,seen=new Set();
    for(const row of store.all('audit')){
      if(row.userId===userId&&row.action==='admin-access-code-issue'&&row.outcome==='ok'&&row.requestId&&row.requestId!==excludeRequestId&&Date.parse(row.at)>since)seen.add(row.requestId);
    }
    const active=inFlightCodeIssues.get(userId);
    if(active){
      for(const [id,count] of active.entries()){
        if(count>0&&id!==excludeRequestId)seen.add(id);
      }
    }
    return seen.size;
  };
  function audit(user,action,subject,details={}) {const id=randomUUID();store.put('audit',id,{id,userId:user.id,action,subject,...details,at:clock()});}
  // 이용 권한 쓰기의 회사 쪽 기록(관리자 직접부여 설계 4절). 하루 상한은 중앙처럼 같은 사람의 같은 op에서 실제로 바뀐(applied) 건을 요청 번호로 센다.
  function grantWritesToday(userId,op,requestId){const since=Date.parse(clock())-86400000,seen=new Set();for(const row of store.all('audit'))if(row.action==='synk-grant'&&row.userId===userId&&row.op===op&&row.result==='ok'&&row.outcome==='applied'&&row.requestId!==requestId&&Date.parse(row.at)>since)seen.add(row.requestId);return seen.size;}
  // 회사 주인 알림 글. 사람 이름은 제어 · 방향 글자를 빼고 40자로 줄인다. 거절은 내부 코드 대신 첫 문장의 한국어 까닭을 쓴다.
  function grantAlertName(value,fallback){const text=String(value||'').replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]/g,'').replace(/\s+/g,' ').trim();return !text?fallback:text.length>40?text.slice(0,39)+'…':text;}
  function grantAlertText(actor,request,code,result){
    const label=GRANT_OP_LABELS[request.op],payload=request.payload,name=grantAlertName(actor.name,'관리자');
    const choice=payload.capability&&[...ENTITLEMENT_CHOICES,...ENTITLEMENT_REVOKE_ONLY].find(row=>row.product===payload.product&&row.capability===payload.capability);
    const detail=payload.capability?' ('+(choice?choice.label:grantAlertName(payload.product+'.'+payload.capability,'이용 권한'))+')':'';
    if(code==='GRANTS_UNAVAILABLE'||code==='GRANTS_UNCONFIRMED')return name+' 님의 '+label+' 요청은 결과를 확인하지 못했어요'+detail+'. 이미 반영됐을 수도 있어요.';
    if(code!=='ok')return name+' 님의 '+label+' 요청이 거절됐어요'+detail+'. 까닭: '+(grantMessage(code,null,request.op).match(/^[^.]*\./)?.[0]||grantMessage(code,null,request.op));
    return result?.outcome==='duplicate'?name+' 님이 관리자 화면에서 '+label+'를 눌렀지만 이미 되어 있었어요'+detail+'.':name+' 님이 관리자 화면에서 '+label+'를 했어요'+detail+'.';
  }
  function recordGrantWrite(actor,request,code,result){
    const requestId=request.payload.requestId;
    // 한 요청 번호의 같은 결과는 한 번만 남긴다. 응답을 놓친(503) 쓰기를 같은 번호로 다시 보내 중앙이 replayed로 답하면 그때 처음 성공 줄과 알림을 남긴다.
    if(store.all('audit').some(row=>row.action==='synk-grant'&&row.requestId===requestId&&row.result===code))return;
    const payload=request.payload,targets={synkUserId:payload.synkUserId||null,entitlement:payload.capability?payload.product+'.'+payload.capability:null};
    audit(actor,'synk-grant',targets.synkUserId||'',{op:request.op,requestId,targets,result:code,outcome:result?.outcome||null,change:result?.change||null});
    getServices().ownerAlerts.record({actorId:actor.id,action:'synk-grant',text:grantAlertText(actor,request,code,result)});
  }
  // 커뮤니티 신고 처리의 회사 쪽 기록(커뮤니티 · 사람 멘토 설계 1.3절 감사 기록). 원문 · 사유 글은 적지 않고 무엇을 어디에 했는지와 결과만 남긴다.
  // 정본 감사 기록은 Supabase community_audit이다. 이 줄은 회사 관리자 화면에서 누가 눌렀는지를 회사 쪽에서도 따라가기 위한 것이다.
  function recordCommunityWrite(actor,request,code,result){
    try{
      const p=request.payload;
      audit(actor,'community-moderation',p.targetId||p.memberId||p.appealId||p.bountyId||p.targetUserId||'',{op:request.op,targetType:p.targetType||null,level:p.level||null,decision:p.decision||null,outcome:p.outcome||p.bountyOutcome||null,bountyOutcome:p.bountyOutcome||null,winnerCommentId:p.winnerCommentId||null,bountySettled:result?.bountySettled||null,delta:Number.isInteger(p.delta)?p.delta:null,bucket:p.bucket||null,frozen:typeof p.frozen==='boolean'?p.frozen:null,badge:p.badge||null,enabled:typeof p.enabled==='boolean'?p.enabled:null,requestId:p.requestId||null,takedownReason:request.op==='takedown_pii'?p.reason:null,result:code,bodySha256:result?.bodySha256||null,purgedAt:result?.purgedAt||null,alreadyPurged:result?.alreadyPurged===true?true:null,restored:typeof result?.restored==='boolean'?result.restored:null});
    }catch{/* 회사 쪽 기록이 실패해도 운영자 함수의 결과와 정본 감사 기록은 그대로다. */}
  }
  // 72시간 넘은 신고 아침 알림: 관리자가 SYNK ID로 대기열을 읽은 그날(한국 시간) 처음 한 번만 회사 주인 알림에 올린다.
  // 회사 서버는 비밀키 없이 관리자 본인 토큰으로만 읽으므로, 요약이 없거나 오류면 아무것도 하지 않고 기존 알림은 그대로 둔다.
  // 알림 줄을 실제로 남겼거나(또는 그날 이미 남아 있으면) notice를, 0건이거나 기록하지 못했으면 null을 돌려준다(GB8: 부르는 쪽이 재시도를 가린다).
  // 서버가 멈추는 중(lifecycle.stopRequested)에는 새 알림을 남기지 않는다(GB7).
  function noteCommunityOverdue(summary){
    try{
      const notice=buildCommunityOverdueNotice(summary,{now:Date.parse(clock())});if(!notice)return null;
      const today=communityNoticeDay(clock());if(!today)return null;
      if(store.all('ownerAlerts').some(row=>row.action==='community-overdue'&&communityNoticeDay(row.createdAt)===today))return notice;
      if(lifecycle.stopRequested)return null;
      return getServices().ownerAlerts.record({actorId:null,action:'community-overdue',text:notice.text})?notice:null;
    }catch{return null;}
  }
  // 72시간 넘은 신고 아침 점검: 관리자가 화면을 열지 않아도 한국 시간 아침 9시 뒤 하루 한 번 요약을 읽어 회사 주인 알림에 올린다.
  // 읽을 길은 둘이다. ① 관리자 SYNK ID 세션(본인 토큰). 쉬는 세션도 중앙에 한 번 다시 묻고, 만료됐으면 저장된 갱신 토큰으로 한 번 갱신해 쓴다(communityOverdueSessions).
  // ② 그런 세션으로 읽지 못했을 때 COMMUNITY_OVERDUE_CHECK_TOKEN(선택).
  // 둘 다 없거나 SYNK ID 연결이 설정 전이면 조용히 건너뛴다. 읽기에 성공한 날은 다시 부르지 않고, 실패하면 다음 점검(10분 뒤)에 다시 해 본다.
  const communityOverdueSchedule=options.communityOverdueSchedule??(options.schedule!==false);
  const communityOverdueToken=()=>{const value=options.communityOverdueCheckToken??process.env.COMMUNITY_OVERDUE_CHECK_TOKEN;return typeof value==='string'&&value.trim()?value.trim():null;};
  const COMMUNITY_OVERDUE_HOUR_KST=9,COMMUNITY_OVERDUE_INTERVAL_MS=10*60_000;
  let communityOverdueTick=null,communityOverdueCheckedDay=null,communityOverdueLastAttemptAt=-Infinity;
  function tickCommunityOverdueScheduled(){
    const now=Date.parse(clock());
    if(Number.isFinite(now)&&now>=communityOverdueLastAttemptAt&&now-communityOverdueLastAttemptAt<COMMUNITY_OVERDUE_INTERVAL_MS)return Promise.resolve({skipped:'throttled'});
    if(Number.isFinite(now))communityOverdueLastAttemptAt=now;
    return scanCommunityOverdue();
  }
  function scanCommunityOverdue(at=clock()){
    if(communityOverdueTick)return communityOverdueTick;
    if(lifecycle.stopRequested)return Promise.resolve({skipped:'stopping'});
    communityOverdueTick=(async()=>{
      const stamp=Date.parse(at),today=communityNoticeDay(at);
      if(!today||!Number.isFinite(stamp))return {skipped:'clock'};
      if(new Date(stamp+9*3600_000).getUTCHours()<COMMUNITY_OVERDUE_HOUR_KST)return {skipped:'before-morning'};
      if(communityOverdueCheckedDay===today)return {skipped:'checked'};
      if(store.all('ownerAlerts').some(row=>row.action==='community-overdue'&&communityNoticeDay(row.createdAt)===today)){communityOverdueCheckedDay=today;return {skipped:'already-noted'};}
      const rows=typeof synkIdentity.communityOverdueSessions==='function'?await synkIdentity.communityOverdueSessions().catch(()=>[]):typeof synkIdentity.communityAdminSessions==='function'?synkIdentity.communityAdminSessions():[];
      const token=communityOverdueToken();
      if(!rows.length&&!token)return {skipped:'no-session'};
      let result=null;
      for(const row of rows){try{result=await synkIdentity.callCommunityAdmin(row,'community-moderate',{action:'overdue_summary'},'overdue_summary');break;}catch{result=null;}}
      if(!result&&token){try{result=await synkIdentity.readCommunityOverdueWithToken(token);}catch{result=null;}}
      if(!result)return {skipped:'unavailable'};
      if(lifecycle.stopRequested)return {skipped:'stopping'};
      // 밀린 신고가 0건이면 그날 점검은 끝이다. 밀린 신고가 있으면 알림 줄을 실제로 남긴 뒤에만 끝으로 적고, 기록이 실패하면 다음 틱(10분 뒤)에 다시 한다(GB8).
      if(!buildCommunityOverdueNotice(result.summary,{now:Date.parse(clock())})){communityOverdueCheckedDay=today;return {checked:true,notice:null};}
      const notice=noteCommunityOverdue(result.summary);
      if(!notice)return {skipped:lifecycle.stopRequested?'stopping':'record-failed'};
      communityOverdueCheckedDay=today;
      return {checked:true,notice};
    })().catch(()=>({skipped:'error'})).finally(()=>{communityOverdueTick=null;});
    return communityOverdueTick;
  }
  function teamFor(id){if(!id)return null;const team=store.get('teams',id);if(!team?.active)throw httpError('운영 중인 팀을 골라 주세요.');return team;}
  // manageAdmins: 다른 직원을 관리자로 올리고 내릴 수 있는 회사 주인에게만 true다. 화면은 role로 짐작하지 않는다.
  function permissions(user){return {manageOrganization:user.role==='admin',manageTeam:['admin','manager'].includes(user.role),readOnly:user.role==='viewer',manageAdmins:isWorkspaceOwner(store,user)};}

  function rawSession(req){const raw=/\bsynk_company_session=([^;]+)/.exec(req.headers.cookie||'')?.[1];const row=store.readToken(raw,'session');if(!row)return null;const user=store.get('users',row.userId);return user?.active?{...row,user,raw}:null;}
  function session(req){const row=rawSession(req);return row&&synkIdentity.sessionAllowed(row)?row:null;}
  // localOnly(2026-12-04): 기기 알림 배달 차례가 맨 먼저 묻는 확인으로, 이 서버의 기록만 보고 중앙 SYNK ID에는 묻지 않는다. 끝난 로그인
  // (로그아웃 · 회사 세션 만료 · 비활성 계정 · 갱신할 길 없이 만료된 SYNK ID 자격 증명)은 false로 알려 알림 원본을 읽기 전에 기기를 끄게 한다.
  // 중앙 확인은 보낼 알림이 있을 때만 그 뒤에 한다. PULSE 갈래는 원래 이 서버의 기록만 본다.
  async function currentPushSession(userId,sessionHash,{localOnly=false}={}){
    if(lifecycle.stopRequested)return null;
    if(userId.startsWith('pulse:')){
      const remembered=getServices().clientProjects.devices.current(sessionHash);
      if(remembered)return userId===`pulse:${remembered.row.id}:${remembered.row.inviteRevision}`;
      const stored=store.db.prepare("SELECT * FROM tokens WHERE hash=? AND purpose='pulse-session' AND expiresAt>?").get(sessionHash,now());
      if(!stored)return false;
      const body=JSON.parse(stored.body),row=store.get('clientProjects',body.projectId);
      return !!row&&row.stage!=='archived'&&!!row.inviteHash&&row.inviteRevision===body.inviteRevision&&Date.parse(row.inviteExpiresAt)>Date.parse(clock())&&userId===`pulse:${row.id}:${row.inviteRevision}`;
    }
    if(userId.startsWith('pulse-staff:'))userId=userId.slice('pulse-staff:'.length);
    const read=()=>{
      const stored=store.db.prepare("SELECT * FROM tokens WHERE hash=? AND purpose='session' AND userId=? AND expiresAt>?").get(sessionHash,userId,now());
      const user=stored&&store.get('users',userId);
      return user?.active?{...stored,body:JSON.parse(stored.body),user}:null;
    };
    const row=read();if(!row)return false;
    if(localOnly)return synkIdentity.checkLocally(row);
    // 쉬는 세션은 쉬기 시작한 뒤에 시작한 중앙 확인만 믿는다(rested). 중앙이 방금 승인했는데 막히는 것은, 확인이 도는 사이 직원이 돌아와
    // 첫 요청이 그 확인을 버렸거나 쉬기 전에 떠난 확인을 타이머가 버린 경우다(2026-12-04, GPT 검수 -c GA1). 쉬는 동안 시작한 확인은 타이머가
    // 버리지 않는다(-d2 GA2). 버려졌으면 한 번만 곧바로 다시 묻고(-d GA2), 그래도 막히면 이 서버에서 끝난 로그인이 아닌 한 기기를 끄지 않고
    // 모른다(null)로 그 차례만 건너뛴다.
    for(let attempt=0;;attempt++){
      let valid;try{valid=await synkIdentity.validateSession(row,{rested:true});}catch{return null;}
      if(lifecycle.stopRequested)return null;
      if(valid!==true)return valid===false?false:null;
      const latest=read();if(!latest)return false;
      if(synkIdentity.sessionAllowed(latest))return true;
      if(synkIdentity.checkLocally(latest)===false)return false;
      if(attempt)return null;
    }
  }
  function setSession(res,user,extra={}){const csrfToken=token(),value=store.mint('session',user.id,{csrfToken,...extra},7*24*60),prior=res.getHeader('Set-Cookie');res.setHeader('Set-Cookie',[...(prior?Array.isArray(prior)?prior:[prior]:[]),`synk_company_session=${value}; HttpOnly; SameSite=Lax; Path=/; Max-Age=604800${originUrl.protocol==='https:'?'; Secure':''}`]);return {user:publicUser(user),csrfToken,...(extra.synkIdentity?{sessionHash:hash(value)}:{})};}
  function setPulseCookie(res,name,value,seconds){
    const prior=res.getHeader('Set-Cookie'),cookie=`${name}=${value}; Path=/pulse; HttpOnly; SameSite=Strict; Max-Age=${seconds}${originUrl.protocol==='https:'?'; Secure':''}`;
    res.setHeader('Set-Cookie',[...(prior?Array.isArray(prior)?prior:[prior]:[]),cookie]);
  }
  function pulseDeviceCookie(res,raw,device){setPulseCookie(res,'synk_pulse_device',raw,Math.max(0,Math.floor((Date.parse(device.auth.expiresAt)-Date.parse(clock()))/1000)));}

  function withVaryAcceptEncoding(headers,res){
    const existing=res.getHeader?.('vary');
    if(!existing)return {...headers,'Vary':'Accept-Encoding'};
    const list=String(existing).split(',').map(v=>v.trim().toLowerCase());
    return list.includes('accept-encoding')?headers:{...headers,'Vary':`${existing}, Accept-Encoding`};
  }
  let dataResponseSeq=0;
  const dataVersionPath=rawUrl=>{
    const p=String(rawUrl||'').split('?')[0];
    return p==='/api/workspace-summary'||p==='/api/ops-approvals'||p.startsWith('/api/ops-approvals/')||p==='/api/tip-shares'||p.startsWith('/api/tip-shares/')||p==='/api/collected'||p.startsWith('/api/collected/')||p==='/api/workflow-board'||p.startsWith('/api/workflow-board/')||p==='/api/rsi-health'||p.startsWith('/api/rsi-health/')
      ||p==='/api/origin-board'||p.startsWith('/api/origin-board/')||p==='/api/ops-cockpit'||p.startsWith('/api/ops-cockpit/')||p==='/api/ops-quick-decisions';
  };
  function writeResponse(res,status,body,type='application/json; charset=utf-8'){
    const headers=responseHeaders(type);
    if(status===204||status===304){res.writeHead(status,headers);res.end();return;}
    if(!type.startsWith('application/json')){res.writeHead(status,headers);res.end(res.req?.method==='HEAD'?undefined:body);return;}
    const versionHeader=status>=200&&status<300&&typeof store.dataVersion==='function'&&dataVersionPath(res.req?.url)?{'X-SYNK-Data-Version':`${store.dataVersion()}:${++dataResponseSeq}`}:{};
    const jsonHeaders={...headers,...versionHeader};
    const raw=Buffer.from(JSON.stringify(body));
    if(raw.length>=1024){
      const outHeaders=withVaryAcceptEncoding(jsonHeaders,res);
      if(acceptsGzip(res.req?.headers?.['accept-encoding'])){
        const zipped=gzipSync(raw,{level:1});
        if(zipped.length<raw.length){
          res.writeHead(status,{...outHeaders,'Content-Encoding':'gzip','Content-Length':String(zipped.length)});
          res.end(res.req?.method==='HEAD'?undefined:zipped);
          return;
        }
      }
      res.writeHead(status,{...outHeaders,'Content-Length':String(raw.length)});
      res.end(res.req?.method==='HEAD'?undefined:raw);
      return;
    }
    res.writeHead(status,{...jsonHeaders,'Content-Length':String(raw.length)});
    res.end(res.req?.method==='HEAD'?undefined:raw);
  }
  function send(res,status,body,type='application/json; charset=utf-8'){messenger.disconnectRevoked();writeResponse(res,status,body,type);}
  // 이미 글자로 만든 큰 JSON을 보낸다. 압축은 따로 도는 줄(zlib 스레드)에 맡겨 다른 요청이 기다리지 않는다.
  // 압축을 기다리는 사이 로그아웃하거나 권한이 바뀔 수 있어, 보내기 직전에 still()로 다시 본다. 거짓이면 보내지 않고 false를 준다.
  async function sendJson(res,status,raw,still=()=>true){
    if(!still())return false;raw=Buffer.isBuffer(raw)?raw:Buffer.from(raw);const zipped=raw.length>=1024&&acceptsGzip(res.req?.headers?.['accept-encoding'])?await compressJsonBody(raw):null;
    if(res.destroyed||res.headersSent)return true;if(!still())return false;messenger.disconnectRevoked();
    const headers=raw.length>=1024?withVaryAcceptEncoding(responseHeaders('application/json; charset=utf-8'),res):responseHeaders('application/json; charset=utf-8'),out=zipped||raw;
    res.writeHead(status,{...headers,...(zipped?{'Content-Encoding':'gzip'}:{}),'Content-Length':String(out.length)});res.end(res.req?.method==='HEAD'?undefined:out);return true;
  }
  const encodeResearchJson=createJsonCompressor();
  async function body(req,{maxBytes=768000,maxChars=256000}={}){
    if(String(req.headers['content-type']||'').split(';')[0].trim().toLowerCase()!=='application/json')throw httpError('JSON 입력이 필요합니다.');
    const chunks=[];let bytes=0;
    for await(const part of req.iterator({destroyOnReturn:false})){bytes+=part.length;if(bytes>maxBytes){req.resume();throw httpError('입력이 너무 큽니다. 내용이나 항목 수를 줄여 주세요.',413);}chunks.push(part);}
    let raw;try{raw=new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks));}catch{throw httpError('UTF-8 JSON 입력을 확인해 주세요.');}
    if(raw.length>maxChars)throw httpError('입력이 너무 큽니다. 내용이나 항목 수를 줄여 주세요.',413);
    try{return JSON.parse(raw);}catch{throw httpError('입력 형식을 확인해 주세요.');}
  }

  return {
    options, lifecycle, responseHeaders, legacyMapPath, legacyRecordsPath, deliveryCheckSchedule,
    backgroundJobsEnabled, workroomScheduleEnabled, channelCollectionEnabled,
    publicationPerformanceSchedule, performanceAutoTrack, clientAddress, port, host, production,
    originUrl, origin, webPushEnabled, platformUrl, dataDir, store, mediaCloud, messengerDataDir,
    staticSet, messenger, synkIdentity, customerConfig, customerIdentity, documentChanges,
    messengerHttpScope, legacyPort, redirectServer, youtubeOwnerCache, collector, loginWork, loginPair,
    loginIp, loginAccount, loginGlobal, resetIp, RESET_LINK_MINUTES, RESET_LINK_EXPIRED, pulseAttempts,
    pulseShareAttempts, pulseProofIp, waitlistIp, mailOpenIp, mailVerifyIp, inviteLookupIp,
    INVITE_LOOKUP_REFUSED, clock, admin, acquireCodeIssueSlot, pendingCodeIssuesToday, audit,
    grantWritesToday, recordGrantWrite, recordCommunityWrite, noteCommunityOverdue,
    communityOverdueSchedule, COMMUNITY_OVERDUE_INTERVAL_MS, tickCommunityOverdueScheduled,
    scanCommunityOverdue, teamFor, permissions, rawSession, session, currentPushSession, setSession,
    setPulseCookie, pulseDeviceCookie, writeResponse, send, sendJson, encodeResearchJson, body,
    get communityOverdueTick() { return communityOverdueTick; },
  };
}
