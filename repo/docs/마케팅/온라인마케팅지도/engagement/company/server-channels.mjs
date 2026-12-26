import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { setTimeout as sleep } from 'node:timers/promises';
import { today, hash } from './store.mjs';
import { normalizeChannelUrl } from './collectors.mjs';
import { analyzeSteps, companyOverviewSteps, analyticsCsvSteps, finish, shiftDate, dateRange, METRICS, metricPoint, compareMetric, metricIndex } from '../analytics.mjs';
import { providers, refreshCredentials } from './oauth.mjs';
import { canReadChannel,canWriteChannel,canManageOwners,visibleMembers,seedOwnership,recordOwnershipChange,ownerAt } from './organization.mjs';
import {
  planFailure, shouldCollect, recentPolicyChannel, recentNextCheckAt, shouldCollectRecent,
  RECENT_INTERVAL_MINUTES,
} from './collection-policy.mjs';
import { accountCatalog, classifiedChannel } from './account-catalog.mjs';
import {createExternalObservations,externalCollectionSummary} from './external-observations.mjs';
import {createCollectionProgress,measuredApiMetrics} from './collection-progress.mjs';
import { recordsForOwnerSteps } from './ownership-report.mjs';
import { finishInSlices, jsonSteps } from './response-slices.mjs';
import { buildHypeFeed } from './hype.mjs';
import { createDailyTrendsService } from './daily-trends-service.mjs';
import { buildGrowthSummary, buildGrowthSummarySteps } from './growth-summary.mjs';
import { buildGrowthHistorySteps } from './growth-history.mjs';
import { buildContentLeaders } from './content-leaders.mjs';
import { ownerFirstAdmin } from './workspace-owner.mjs';
import { hasWorkspaceFeature } from './workspace-access.mjs';
import { httpError, safeError, text } from './server-runtime.mjs';

// GA5: compare channel addresses after the same normalization (threads.net ↔ threads.com).
function canonicalOf(raw){if(typeof raw!=='string'||!raw.trim())return null;try{return normalizeChannelUrl(raw).canonicalUrl;}catch{return raw;}}
const catalogAccountIds=new Set(accountCatalog.accounts.map(a=>a.id));
const metricKeys=['views','likes','comments','shares','saves','reach'];
const HYPE_RECENT_MS=7*86400000,HYPE_RETENTION_MS=8*86400000;
const recentFields=value=>Object.fromEntries(Object.entries(value).map(([key,val])=>['recent'+key[0].toUpperCase()+key.slice(1),val]));
// 갱신이 실패했거나 다음 갱신을 기다리는 동안에도 아직 유효한 토큰은 그대로 쓴다. Instagram은 만료 7일 전부터 갱신하므로
// 갱신 주소의 일시 오류 한 번이 남은 며칠의 게시·수집을 막았다(10-20). 남은 시간이 여유(Instagram 1일, 그 밖 2분)보다 짧으면 지금처럼 멈춘다.
const usableToken=(platform,value,at)=>{const expires=Date.parse(value?.expiresAt||'');return Number.isFinite(expires)&&expires-Date.parse(at)>(platform==='instagram'?86400000:120000);};
// 새 연결을 확인하면 전체·최근 수집의 지난 실패와 재시도 기록을 모두 지운다. 일부만 지우면 다시 연결해도 자동 수집이 멈춰 있다(10-20).
const COLLECTION_RESET=Object.freeze({status:'ready',lastError:null,failureKind:null,failureCode:null,retryCount:0,nextRetryAt:null,requiresReconnect:false,lastFailureAt:null,lastAttemptAt:null,...recentFields({status:'ready',failureKind:null,failureCode:null,retryCount:0,nextRetryAt:null,requiresReconnect:false,lastFailureAt:null,lastAttemptAt:null,lastError:null})});
// Why stored channel credentials must not be used right now; the code lets publishers show the reason instead of a generic failure.
export function credentialHoldReason(live,channel,connectedBy){
  if(!live?.active)return ['CHANNEL_INACTIVE','이 계정이 비활성이라 연결 정보를 쓰지 않았어요. 계정을 다시 켠 뒤 시도해 주세요.'];
  if(live.collectionDisabled)return ['COLLECTION_DISABLED','이 계정의 연결이 꺼져 있어요. 계정 관리에서 다시 연결한 뒤 시도해 주세요.'];
  if((live.connectionVersion||0)!==(channel.connectionVersion||0))return ['CONNECTION_CHANGED','계정 연결이 바뀌었어요. 새 연결로 다시 시도해 주세요.'];
  if(connectedBy!==undefined&&!connectedBy?.active)return ['CONNECTION_OWNER_INACTIVE','이 계정을 연결한 사람의 회사 계정이 비활성이에요. 지금 담당자가 계정을 다시 연결해 주세요.'];
  return null;
}
const count=value=>typeof value==='number'&&Number.isSafeInteger(value)&&value>=0?value:null;

export { canonicalOf, catalogAccountIds, COLLECTION_RESET, recentFields };

export function createChannelServices(runtime) {
  const {
    options, lifecycle, legacyMapPath, legacyRecordsPath, backgroundJobsEnabled,
    channelCollectionEnabled, origin, store, collector, clock, admin, audit, teamFor, session, send, sendJson,
  } = runtime;

  const dailyTrends=createDailyTrendsService({store,clock,collector:options.dailyTrendsCollector,fetchImpl:options.dailyTrendsFetch});
  const externalObservations=createExternalObservations({store,clock,isConnected:hasConnection,audit});
  const collectionProgress=createCollectionProgress({store,clock,connected:hasConnection,enqueue:enqueueCollection,
    currentRun:channelId=>store.latestIn('runs','channelId',[channelId],'startedAt',5).find(r=>['queued','running'].includes(r.status)),
    record:externalObservations.record});

  const inflight = new Set();
  let queue = Promise.resolve();

  function pending(c){const h=c.pendingHandoffId&&store.get('handoffs',c.pendingHandoffId);return h?.status==='awaiting-connection'?h:null;}
  function incoming(user,c){return !!pending(c)?.toOwnerIds.includes(user.id);}
  function visibleChannels(user) {if(!hasWorkspaceFeature(user,'pages'))return [];return store.all('channels').filter(c=>canReadChannel(user,c)||incoming(user,c));}
  function channelFor(user,id,mode='read') {const c=store.get('channels',id);const allowed=c&&(mode==='write'?canWriteChannel(user,c):mode==='connect'?(user.role!=='viewer'&&(canWriteChannel(user,c)||incoming(user,c))):canReadChannel(user,c)||incoming(user,c));if(!allowed)throw httpError('채널을 찾지 못했어요. 새로고침해 주세요.',404);return c;}
  function connection(c) {return store.secret('channel:'+c.id);}
  function providerConfig(platform) {return {...store.secret('provider:'+platform),redirectUri:origin+`/api/oauth/${platform}/callback`};}
  function publicYouTubeReader(c){if(c.platform!=='youtube'||c.collectionDisabled||c.active===false)return null;const reader=store.secret('collection:youtube-public');return reader?.accessToken&&reader.refreshToken&&reader.clientId&&reader.clientSecret&&Array.isArray(reader.channelIds)&&reader.channelIds.includes(c.id)&&store.get('users',reader.connectedBy)?.active?reader:null;}
  function hasConnection(c) {return !c.collectionDisabled&&(!!connection(c)?.accessToken||(c.platform==='youtube'&&!!(connection(c)?.apiKey||providerConfig(c.platform).apiKey||publicYouTubeReader(c))));}
  function disconnectChannel(c){store.transaction(()=>{const handoff=pending(c);if(handoff)store.put('handoffs',handoff.id,{...handoff,status:'cancelled',cancelledAt:clock(),reasonClosed:'connection-disconnected'});store.deleteSecret('channel:'+c.id);const ids=new Set(store.all('posts').filter(p=>p.channelId===c.id).map(p=>p.id));for(const kind of ['snapshots','channelSnapshots','posts','hypeObservations'])for(const row of store.all(kind))if(row.source?.startsWith('api:')&&(row.channelId===c.id||ids.has(row.postId)))store.remove(kind,row.id);store.put('channels',c.id,{...c,pendingHandoffId:null,status:'not-connected',lastCollectedAt:null,recentStatus:'not-connected',recentLastCollectedAt:null,collectionDisabled:true,connectionVersion:(c.connectionVersion||0)+1});});}
  function namedUsers(ids){return ids.map(id=>({id,name:store.get('users',id)?.name||'이전 담당자'}));}
  function safeChannel(c,user) {const connectedBy=connection(c)?.connectedBy;return {...c,owners:namedUsers(c.ownerIds),teamName:(c.teamId&&store.get('teams',c.teamId)?.name)||'팀 없음',connected:hasConnection(c),canEdit:user?canWriteChannel(user,c):false,canManageOwners:user?canManageOwners(user,c):false,canConnect:user?user.role!=='viewer'&&(canWriteChannel(user,c)||incoming(user,c)):false,connectionOwner:connectedBy?namedUsers([connectedBy])[0]:null,pendingHandoff:pending(c),externalCollection:externalCollectionSummary(store,c),collectionProgress:user&&canReadChannel(user,c)?collectionProgress.item(c):null};}
  function scopeTeamId(user,query){return query.get('teamId')||(query.get('scope')==='team'?user.teamId:null)||null;}
  function scopedChannels(user,query){
    let channels=visibleChannels(user);const scope=query.get('scope'),teamId=scopeTeamId(user,query);
    if(scope==='team'&&(!teamId||!store.get('teams',teamId)?.active))return [];
    if(teamId)channels=channels.filter(c=>c.teamId===teamId);
    if(scope==='mine')channels=channels.filter(c=>c.ownerIds.includes(user.id));
    return channels;
  }
  function completeHandoff(c,actor){const h=pending(c);if(!h)return c;const updated={...c,ownerIds:h.toOwnerIds,teamId:h.toTeamId||null,pendingHandoffId:null,connectionVersion:(c.connectionVersion||0)+1};recordOwnershipChange(store,c,updated,{actorId:actor.id,at:clock(),reason:h.reason||'담당자 인계'});store.put('channels',c.id,updated);store.put('handoffs',h.id,{...h,status:'completed',completedAt:clock(),completedBy:actor.id});return updated;}
  function changeOwners(user,c,input){
    if(!canManageOwners(user,c))throw httpError('담당자는 관리자나 이 채널의 팀장만 정할 수 있어요.',403);
    if(!Array.isArray(input.userIds)||!input.userIds.length||input.userIds.length>100)throw httpError('담당자를 한 명 이상 골라 주세요.');
    const ids=[...new Set(input.userIds)],people=ids.map(id=>store.get('users',id));
    if(people.some(u=>!u?.active||u.role==='viewer'))throw httpError('이용 중인 관리자·팀장·실무자 가운데서 골라 주세요.');
    if(user.role==='manager'&&people.some(u=>u.teamId!==user.teamId))throw httpError('같은 팀 크루만 담당자로 정할 수 있어요.',403);
    if(user.role!=='admin'&&input.teamId!==undefined&&input.teamId!==(c.teamId||null))throw httpError('채널의 팀은 관리자만 바꿀 수 있어요.',403);
    const teamId=input.teamId===undefined?(c.teamId||null):(input.teamId||null);teamFor(teamId);
    if(pending(c))throw httpError('담당자를 바꾸는 중이에요. 그 요청이 끝나거나 취소된 뒤 다시 정해 주세요.',409);
    if(teamId===(c.teamId||null)&&ids.length===c.ownerIds.length&&ids.every(id=>c.ownerIds.includes(id)))return {ok:true,requiresReconnect:false};
    const reason=text(input.reason,300)||'담당자 배정';const creds=connection(c);
    if(creds?.accessToken&&creds.connectedBy&&!ids.includes(creds.connectedBy)){
      const h={id:randomUUID(),channelId:c.id,fromOwnerIds:c.ownerIds,fromTeamId:c.teamId||null,toOwnerIds:ids,toTeamId:teamId,requestedBy:user.id,requestedAt:clock(),reason,status:'awaiting-connection'};
      store.transaction(()=>{store.put('handoffs',h.id,h);store.put('channels',c.id,{...c,pendingHandoffId:h.id});audit(user,'handoff-requested',c.id,{handoffId:h.id});});
      return {ok:true,requiresReconnect:true,handoff:h,message:'지금 담당자와 기록은 그대로예요. 새 담당자가 계정을 연결하면 담당자가 바뀌어요.'};
    }
    store.transaction(()=>{const updated={...c,ownerIds:ids,teamId,status:c.status==='collecting'?(hasConnection(c)?'ready':'not-connected'):c.status,lastAttemptAt:c.status==='collecting'?null:c.lastAttemptAt,connectionVersion:(c.connectionVersion||0)+1};recordOwnershipChange(store,c,updated,{actorId:user.id,at:clock(),reason});store.put('channels',c.id,updated);audit(user,'owners',c.id,{beforeOwnerIds:c.ownerIds,afterOwnerIds:ids,beforeTeamId:c.teamId||null,afterTeamId:teamId});});
    return {ok:true,requiresReconnect:false};
  }
  function providerStates(){return providers(Object.fromEntries(['youtube','instagram','facebook','tiktok','threads'].map(p=>[p,providerConfig(p)]))).map(p=>({...p,label:p.label||p.name,redirectUri:origin+`/api/oauth/${p.id}/callback`,publicApiConfigured:p.id==='youtube'&&!!providerConfig(p.id).apiKey}));}

  // 네 종류를 전부 읽어 지우던 것을 SQLite 조건 삭제로 바꿨다(10-20). 지우는 대상은 같다: 보관 기한이 지난 행, 8일 지난 관측, 게시물이 없는 관측.
  // 수집 기록(runs)은 30분마다 채널 수만큼 쌓인다. 끝난 기록 가운데 시작 시각(startedAt)이 14일보다 오래된 것만 지운다. 대기 중이거나 수집 중인 기록은 남긴다(11-15 검수 P1). 화면은 최근 100건만 읽는다.
  // 지우는 시작 시각은 서버가 Date.toISOString()으로 쓰는 모양(YYYY-MM-DDTHH:MM:SS.sssZ) 그대로인 실제 달력 시각뿐이다(11-15 재검수 P1). SQLite julianday()는 없는 날짜와 시각을 뒤로 넘겨 읽는다. 평년 2월 29일은 3월 1일로, 4월 31일은 5월 1일로, 24시는 다음 날 0시로 읽는다.
  // 그래서 julianday()로 읽은 숫자를 strftime()으로 같은 모양의 글자로 다시 쓰고, 그 글자가 원래 값과 똑같을 때만 지운다. strftime()에 원래 글자를 바로 넣으면 읽은 칸을 고치지 않고 그대로 쓸 수 있어서(예: 24시) 반드시 숫자를 거친다.
  // 이 모양이 아닌 시작 시각은 오래돼도 남긴다. 밀리초가 없는 값, 시간대가 붙은 값, T 대신 띄어쓰기를 쓴 값, 소문자 z로 끝나는 값, 숫자, 빈 값, 없는 값이 여기에 든다.
  const RUN_RETENTION_MS=14*86400000;let lastMaintenanceAt=0;
  function maintainCollectionRecords(at=clock()){const time=Date.parse(at);if(!Number.isFinite(time)||time-lastMaintenanceAt<3600000)return;purgeExpired(at);store.removeWhere('runs',"json_extract(body,'$.status') IN ('success','partial','error','cancelled','interrupted') AND strftime('%Y-%m-%dT%H:%M:%fZ',julianday(json_extract(body,'$.startedAt')))=json_extract(body,'$.startedAt') AND julianday(json_extract(body,'$.startedAt'))<julianday(?)",new Date(time-RUN_RETENTION_MS).toISOString());lastMaintenanceAt=time;}
  const EXPIRED="json_extract(body,'$.expiresAt') IS NOT NULL AND julianday(json_extract(body,'$.expiresAt'))<=julianday(?)";
  const STALE_HYPE="julianday(json_extract(body,'$.checkedAt')) IS NULL OR julianday(json_extract(body,'$.checkedAt'))<=julianday(?)";
  const ORPHAN_HYPE="IFNULL(json_extract(body,'$.postId'),'') NOT IN (SELECT id FROM documents WHERE kind='posts')";
  const hypeCutoff=at=>new Date(Date.parse(at)-HYPE_RETENTION_MS).toISOString();
  function purgeExpired(at=clock()){const cutoff=hypeCutoff(at);store.transaction(()=>{for(const kind of ['snapshots','channelSnapshots','posts','hypeObservations'])store.removeWhere(kind,EXPIRED,at);store.removeWhere('hypeObservations',STALE_HYPE,cutoff);store.removeWhere('hypeObservations',ORPHAN_HYPE);});}
  // 배경 정리가 꺼진 서버에서는 화제 화면을 연 때가 만료된 기록을 지우는 유일한 자리다. 예전에는 응답 앞에서 한 번에 지워서, 오래 아무도 열지 않아
  // 25만 줄이 쌓인 뒤 여는 사람과 그 순간의 모든 고객이 함께 기다려야 했다(2026-12-23). 읽는 쪽은 만료된 줄을 스스로 거르므로 응답 뒤에 조금씩 지운다.
  // 규칙은 purgeExpired와 같다. 날마다의 숫자와 글은 YouTube 보관 연장과 엇갈려 일부만 남지 않게 한 거래로 지운다(기한이 지난 줄은 메모리에서 먼저 고른다).
  // 줄이 많은 화제 관측만 한 번에 200줄씩 훑고, 쓴 시간의 네 배를 쉬어 다른 요청이 먼저 지나가게 한다. 큰 응답과 같은 줄에 서서, 짓고 있는 응답이 끝난 뒤에 지우고 요청이 이어져도 밀리지 않는다. 한 시간에 한 번만 시작한다.
  const SWEEP_ROWS=200,SWEEP_PAUSE_MS=options.expirySweepPauseMs??40;let expirySweep=null,lastSweepAt=-Infinity;
  function sweepExpired(at=clock()){
    const time=Date.parse(at);if(expirySweep||lifecycle.stopRequested||!Number.isFinite(time)||time-lastSweepAt<3600000)return;
    lastSweepAt=time;
    const inTurn=async(ms,work)=>{await sleep(ms);return takeTurn(()=>lifecycle.stopRequested?null:work());};
    expirySweep=(async()=>{
      const late=row=>row.expiresAt!=null&&!(Date.parse(row.expiresAt)>time);
      const daily=()=>store.transaction(()=>{for(const kind of ['snapshots','channelSnapshots'])store.removeViewed(kind,late,EXPIRED,at);store.removeWhere('posts',EXPIRED,at);return true;});
      if(!await inTurn(SWEEP_PAUSE_MS,daily))return;
      for(let after='',spent=0;after!==null;){
        const step=await inTurn(Math.max(SWEEP_PAUSE_MS,spent*4),()=>{const started=performance.now(),swept=store.sweepWhere('hypeObservations',after,SWEEP_ROWS,`(${EXPIRED}) OR (${STALE_HYPE}) OR (${ORPHAN_HYPE})`,at,hypeCutoff(at));spent=performance.now()-started;return swept;});
        if(!step)return;after=step.after;
      }
    })().catch(()=>{lastSweepAt=-Infinity;console.error('SYNK_COMPANY_EXPIRY_SWEEP_FAILED');}).finally(()=>{expirySweep=null;});
  }
  // 메모리에 들고 있는 얼린 줄에서 고른다. 받은 줄은 고치지 않고 {...row}로 옮겨 쓴다.
  const rowsIn=(kind,field,values)=>{const wanted=new Set(values);return store.view(kind).filter(row=>wanted.has(row[field]));};
  // Reads enforce retention immediately; scheduledTick owns physical expiry cleanup.
  function records(channels){
    const at=Date.parse(clock()),retained=row=>!(row.expiresAt&&Date.parse(row.expiresAt)<=at);
    const channelIds=channels.map(channel=>channel.id);
    const posts=store.allWhere('posts','channelId',channelIds).filter(post=>!post.unavailableAt&&retained(post));
    return {version:1,posts,
      snapshots:rowsIn('snapshots','postId',posts.map(post=>post.id)).filter(retained),
      channelSnapshots:rowsIn('channelSnapshots','channelId',channelIds).filter(retained)};
  }
  function selectRecords(source,channels){const ids=new Set(channels.map(c=>c.id)),posts=source.posts.filter(p=>ids.has(p.channelId)),postIds=new Set(posts.map(p=>p.id));return{version:source.version,posts,snapshots:source.snapshots.filter(s=>postIds.has(s.postId)),channelSnapshots:source.channelSnapshots.filter(s=>ids.has(s.channelId))};}
  function assistantPerformance(user,{scope,asOf}){
    const {catalog,data}=reportSource(user,new URLSearchParams({scope}),asOf);
    const team=typeof user.teamId==='string'&&user.teamId?store.get('teams',user.teamId):null;
    return {channelCount:catalog.channels.length,teamName:team?.active?team.name:null,growth:buildGrowthSummary(data,catalog,{asOf})};
  }
  function teamOverview(user,query){
    const end=query.get('end')||today(),start=query.get('start')||shiftDate(end,-29);
    dateRange(start,end);if(end>today())throw httpError('오늘 뒤 날짜는 볼 수 없어요.');
    const teams=store.all('teams').filter(team=>team.active&&(user.role==='admin'||team.id===user.teamId));
    const groups=new Map(teams.map(team=>[team.id,{id:team.id,name:team.name,memberCount:0,channels:[],posts:[]} ]));
    if(!groups.size)return {start,end,teams:[]};
    for(const member of visibleMembers(store,user))if(member.active&&groups.has(member.teamId))groups.get(member.teamId).memberCount++;
    const channels=visibleChannels(user).filter(channel=>groups.has(channel.teamId));
    const channelTeams=new Map(channels.map(channel=>[channel.id,channel.teamId]));
    for(const channel of channels)groups.get(channel.teamId).channels.push(channel);
    // Read each record collection once. Expired records are omitted without a write on this GET.
    const at=Date.parse(clock()),retained=row=>!(row.expiresAt&&Date.parse(row.expiresAt)<=at);
    const posts=store.all('posts').filter(post=>channelTeams.has(post.channelId)&&!post.unavailableAt&&post.publishedDate<=end&&retained(post));
    const postIds=new Set(posts.map(post=>post.id));
    for(const post of posts)groups.get(channelTeams.get(post.channelId)).posts.push(post);
    const postIndex=metricIndex(rowsIn('snapshots','postId',postIds).filter(retained),'postId');
    const accountIndex=metricIndex(rowsIn('channelSnapshots','channelId',channelTeams.keys()).filter(retained),'channelId');
    const dayBase=shiftDate(end,-1),periodBase=shiftDate(start,-1);
    return {start,end,teams:[...groups.values()].map(group=>{
      const metrics=Object.fromEntries(METRICS.map(({key})=>{
        const src=key==='followers'?{entities:group.channels,index:accountIndex,isPost:false}:{entities:group.posts,index:postIndex,isPost:true};
        return [key,{...metricPoint(src,key,end),day:compareMetric(src,key,dayBase,end),period:compareMetric(src,key,periodBase,end)}];
      }));
      return {id:group.id,name:group.name,memberCount:group.memberCount,channelCount:group.channels.length,
        connectedCount:group.channels.filter(channel=>channel.active!==false&&hasConnection(channel)).length,
        postCount:group.posts.length,newPosts:group.posts.filter(post=>post.publishedDate>=start).length,metrics};
    })};
  }
  // 성과 셈에 쓸 자료를 한 번에 읽는다. 담당자로 거르는 셈은 읽지 않고 이 자료만 쓰므로 ownerSourceSteps가 나눠 한다.
  function reportInputs(user,query,{overview=false}={}){
    const all=scopedChannels(user,query).map(c=>classifiedChannel(c));const ownerId=['admin','manager'].includes(user.role)?query.get('ownerId'):null;
    const candidates=all.filter(c=>(!query.get('platform')||c.platform===query.get('platform'))&&(!query.get('channel')||c.id===query.get('channel'))&&(!query.get('business')||c.business===query.get('business'))&&(!query.get('country')||c.country===query.get('country')));
    // The overview and selected report share one read and one expiry cutoff.
    const events=store.all('ownershipEvents'),overviewData=overview?records(all):null,raw=overviewData?selectRecords(overviewData,candidates):records(candidates);
    return {all,candidates,ownerId,events,raw,overviewData};
  }
  function* ownerSourceSteps({candidates,ownerId,events,raw},end){
    const {records:data,channels}=ownerId?yield* recordsForOwnerSteps(raw,candidates,events,ownerId,end):{records:raw,channels:candidates};
    const catalog={channels:channels.map(c=>({...c,ready:true,brand:c.displayName,handle:c.handle||'',publicUrl:c.canonicalUrl}))};
    return {events,catalog,data};
  }
  const reportSource=(user,query,end)=>finish(ownerSourceSteps(reportInputs(user,query),end));
  function* contentLeaderSteps(user,query){
    const date=query.get('date')||query.get('end')||today();dateRange(date,date);if(date>today())throw httpError('오늘 뒤 날짜는 볼 수 없어요.');
    const inputs=reportInputs(user,query),users=visibleMembers(store,user);yield;
    const {data,catalog,events}=yield* ownerSourceSteps(inputs,date);yield;
    return buildContentLeaders(data,catalog,{date,metric:query.get('metric')||'views',mode:query.get('mode')||'change',users,ownershipEvents:events});
  }
  // 크루마다 관측 당시 담당했던 기록만 모아 센다. 관리 화면은 이 셈만 쓴다.
  const MEMBER_BASIS='수집할 때의 담당자로 셌어요. 예전 담당자를 알 수 없는 기록과 담당자가 바뀐 날을 건너는 증감은 크루별 증가량에서 뺐어요. 여럿이 맡은 채널은 사람마다 겹쳐 셀 수 있어요.';
  const REPORT_DEFINITIONS={basis:'수집 시점의 누적값 차이',missing:'—는 미확인 또는 제공되지 않는 지표입니다.',history:'등록 전 날짜별 실적은 누적값으로 복원하지 않습니다.',members:'관측 당시 담당자에 귀속하며 공동 담당은 크루별 합계에 중복될 수 있습니다. 회사 합계는 채널을 한 번만 셉니다.'};
  function* memberGroupSteps(members,{data,catalog,events},{start,end}){
    const groups=[];
    for(const u of members){
      yield;const mine=yield* recordsForOwnerSteps(data,catalog.channels,events,u.id,end),item=yield* analyzeSteps(mine.records,{channels:mine.channels},{start,end},{summaryOnly:true});
      groups.push({id:u.id,name:u.name,active:u.active,teamId:u.teamId,channelCount:mine.channels.length,metrics:item.metrics});
    }
    return groups;
  }
  function reportPeriod(query,day=false){
    const end=query.get('date')||query.get('end')||today();const start=day?end:query.get('start')||shiftDate(end,-29);
    dateRange(start,end);if(end>today())throw httpError('오늘 뒤 날짜는 볼 수 없어요.');return {start,end};
  }
  function* memberReportSteps(user,query){
    const period=reportPeriod(query),source=reportSource(user,query,period.end);
    return {memberGroups:yield* memberGroupSteps(visibleMembers(store,user),source,period),memberGroupsBasis:MEMBER_BASIS,definitions:REPORT_DEFINITIONS};
  }
  // 읽기는 처음에 한 번에 하고, 셈은 조금씩 나눠 한다. 성과 화면을 여는 동안 다른 직원과 고객의 요청이 사이사이 지나간다(2026-12-23).
  function* reportSteps(user,query,day=false){
    const {start,end}=reportPeriod(query,day);
    const inputs=reportInputs(user,query,{overview:true}),{all,candidates,ownerId,overviewData}=inputs,members=visibleMembers(store,user);
    const observedSteps=externalObservations.forAnalyticsSteps(ownerId?candidates.filter(c=>(c.ownerIds||[]).includes(ownerId)):candidates,{start,end});yield;
    const {events,catalog,data}=yield* ownerSourceSteps(inputs,end);
    const result=yield* analyzeSteps(data,catalog,{start,end,business:query.get('business')||'',country:query.get('country')||''});
    result.unassignedChannelCount=all.filter(c=>c.business==='UNASSIGNED'&&(!query.get('platform')||c.platform===query.get('platform'))&&(!query.get('channel')||c.id===query.get('channel'))).length;
    if(query.get('growth')==='1')result.growth=yield* buildGrowthSummarySteps(data,catalog,{asOf:end});
    if(query.get('history')==='1')result.history=yield* buildGrowthHistorySteps(data,catalog,{asOf:end,selectionStart:query.get('historyStart')||undefined,selectionEnd:query.get('historyEnd')||undefined});
    const groups=yield* result.groupSteps('channel'),memberGroups=yield* memberGroupSteps(members,{data,catalog,events},{start,end});
    const overviewCatalog={channels:all.map(c=>({...c,ready:true,brand:c.displayName,publicUrl:c.canonicalUrl}))};
    const observed=yield* observedSteps,overview=yield* companyOverviewSteps(overviewData,overviewCatalog,end);
    return {...result,groups,memberGroups,externalObservations:observed,memberGroupsBasis:MEMBER_BASIS,overview,_csvSteps:()=>analyticsCsvSteps(result),scope:{...result.scope,ownerId:ownerId||'',teamId:scopeTeamId(user,query)||'',scope:query.get('scope')||'all'},definitions:REPORT_DEFINITIONS};
  }
  function saveCollection(channel,result,runId,withinTransaction=false,mode='full'){
    const live=store.get('channels',channel.id);
    if(!live?.active||(live.connectionVersion||0)!==(channel.connectionVersion||0))throw httpError('수집하는 사이 채널 연결이 바뀌어 이번 결과는 저장하지 않았어요.');
    const externalId=result.channel.externalId||channel.externalId;
    const duplicate=store.all('channels').find(c=>c.id!==channel.id&&c.platform===channel.platform&&externalId&&c.externalId===externalId);
    if(duplicate)throw httpError('같은 계정이 다른 주소로 이미 등록돼 있어요. 그 채널에 담당자를 더해 주세요.');
    const stamp=clock(),date=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(stamp));
    // 페이스북: 이번에 주소를 못 읽은 콘텐츠도 같은 줄(채널:externalId)에 https 주소가 저장돼 있으면 그 주소로 적는다 — 그 줄의 이번 수치가 빠지지 않게(8회차 perf GA2).
    // 다른 줄은 보지 않는다. 목록 완전 여부는 수집기가 정한 그대로다. 저장된 주소를 쓰면 그 주소의 표시(urlFromAttachment)도 저장된 그대로 둔다 — 주소가 바뀌지 않았다.
    const httpsUrl=value=>{try{return new URL(value).protocol==='https:';}catch{return false;}};
    if(channel.platform==='facebook')result={...result,posts:result.posts.map(p=>{if(!p?.externalId||httpsUrl(p.url))return p;const stored=store.get('posts',`${channel.id}:${p.externalId}`);return stored?.channelId===channel.id&&httpsUrl(stored.url)?{...p,url:stored.url,urlFromAttachment:stored.urlFromAttachment===true}:p;})};
    const validPosts=result.posts.filter(p=>{try{return !!p.externalId&&!!p.publishedAt&&!Number.isNaN(Date.parse(p.publishedAt))&&new URL(p.url).protocol==='https:';}catch{return false;}});
    if(validPosts.length!==result.posts.length){
      const omitted=result.posts.length-validPosts.length;
      result={...result,posts:validPosts,coverage:{...result.coverage,status:'partial',inventoryComplete:false,omittedPosts:(result.coverage?.omittedPosts||0)+omitted},warnings:[...(result.warnings||[]),`주소나 게시일이 없는 콘텐츠 ${omitted}개는 집계에서 뺐어요.`]};
    }
    // Renew retention only for data confirmed in this collection. Expired grants do not extend old data.
    const expiresAt=channel.platform==='youtube'?new Date(Date.parse(stamp)+30*86400000).toISOString():null;
    const write=()=>{
      const complete=result.coverage?.status==='complete';
      const successState={status:complete?'success':'partial',lastCollectedAt:stamp,lastSuccessAt:complete?stamp:live.lastSuccessAt,lastError:null,failureKind:null,failureCode:null,lastFailureAt:null,retryCount:0,nextRetryAt:null,requiresReconnect:false,coverage:result.coverage,warnings:result.warnings||[]};
      const recentState=recentFields({...successState,lastSuccessAt:complete?stamp:live.recentLastSuccessAt});
      if(result.coverage?.collectionError)Object.assign(recentState,recentFields(planFailure(result.coverage.collectionError,recentPolicyChannel(live),stamp)),{recentStatus:'error',recentLastError:'일부 수치는 권한이나 호출 한도 때문에 못 받았어요. 권한을 확인하거나 다음 시도를 기다려 주세요.'});
      const collectedChannel={...live,externalId,displayName:result.channel.displayName||live.displayName,...(mode==='full'?successState:{}),...recentState};
      store.put('channels',channel.id,collectedChannel);
      collectionProgress.identifyAfterApi(live,collectedChannel,runId);
      const ownership=ownerAt(store.all('ownershipEvents'),live,stamp);
      const channelSnapshot={id:`${channel.id}:${date}`,channelId:channel.id,date,followers:count(result.channel.followers),views:count(result.channel.views),postCount:count(result.channel.metrics?.posts),collectedPostCount:result.posts.length,checkedAt:stamp,source:`api:${channel.platform}`,expiresAt,ownership};
      if(mode==='full')store.put('channelSnapshots',channelSnapshot.id,channelSnapshot);
      const renewedPosts=new Set();
      for(const p of result.posts){
        if(!p.externalId||!p.publishedAt||Number.isNaN(Date.parse(p.publishedAt)))continue;
        const id=`${channel.id}:${p.externalId}`,previous=store.get('posts',id);
        const publishedDate=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(p.publishedAt));
        const link=new URL(p.url);if(link.protocol!=='https:')continue;
        const publicationFormat=['youtube-shorts','youtube-video','instagram-reels'].includes(p.publicationFormat)?p.publicationFormat:previous?.publicationFormat||null;
        // 페이스북 줄에는 게시 성과가 같은 게시물을 찾을 칸 둘을 적는다 — 페이지 게시물 번호(pagePostId, 「페이지번호_게시물번호」)와 영상 번호(videoId).
        // 칸으로만 저장하고 같은 게시물의 줄을 잇거나 합치지 않는다(11-19 유호님 결정). 게시물 번호는 수집기가 「이 줄에는 번호가 없다」고 밝힌 줄(null — post_id를
        // 받았는데 그 게시물의 번호 줄이 아닌 영상)에서만 지우고, 밝히지 않은 줄(칸 없음 — post_id를 못 받은 영상)은 앞 값을 둔다(8회차 GA3 · 9회차 GA1 · GA7).
        // 영상 번호는 이번 회차가 다 알 수 있었을 때(전체 수집 · 목록 완전 · 영상 목록을 읽음)만 빈 값으로 지우고, 아니면 앞 값을 둔다.
        // 표시 칸 urlFromAttachment(11-20)는 이번 주소가 게시물 주소가 아니라 첨부 영상의 주소일 때만 true다. 그 밖의 줄은 저장된 값까지 지운다 — 앞 회차 값을
        // 이어 받지 않는다(...previous로 남지 않게 빈 값으로 덮는다).
        const facebook=channel.platform==='facebook',knows=facebook&&mode==='full'&&result.coverage?.inventoryComplete===true&&!!result.coverage?.videoPostIds;
        const pagePostId=facebook&&typeof p.pagePostId==='string'&&/^\d{1,50}_\d{1,50}$/.test(p.pagePostId)?p.pagePostId:null;
        const videoId=facebook&&typeof p.videoId==='string'&&/^\d{1,40}$/.test(p.videoId)?p.videoId:null;
        const keys=!facebook?{}:{pagePostId:pagePostId||(p.pagePostId===null?undefined:previous?.pagePostId)||undefined,videoId:videoId||(knows?undefined:previous?.videoId)||undefined,urlFromAttachment:p.urlFromAttachment===true||undefined};
        store.put('posts',id,{...previous,id,channelId:channel.id,externalId:p.externalId,title:text(p.title,1000)||'제목 없음',url:link.href,publishedDate,publishedAt:p.publishedAt,thumbnailUrl:p.thumbnailUrl||null,publicationFormat,...keys,source:`api:${channel.platform}`,expiresAt,unavailableAt:null,lastSeenAt:stamp});
        const snapshot={id:`${id}:${date}`,postId:id,date,checkedAt:stamp,source:`api:${channel.platform}`,expiresAt,ownership},raw={};
        for(const key of metricKeys)snapshot[key]=raw[key]=count(p.metrics?.[key]);
        // 페이스북 당일 스냅샷: 이번 회차에 못 받은(null) 수치는 같은 날 앞서 받은 값을 지우지 않는다 — 조회수는 따로 받는 영상 목록에서 오고 그 목록만 실패한 회차가
        // 있다(8회차 GA1). 담당(담당자 묶음 · 팀)이 같을 때만 채운다(9회차 GA3 · 10회차 GA2 — 담당자 순서는 보지 않는다). 조회수는 그 값의 영상 번호(videoId)를
        // 스냅샷에 함께 두고, 이번에 적은 줄의 영상 번호(최근 수집이 바꾼 값 포함)와 같을 때만 채운다(9회차 perf GA1). 영상 번호가 없는 스냅샷(배포 전에 쓴 것 포함)의
        // 조회수는 어느 영상 것인지 몰라 채우지 않는다(10회차 GA1). 시각별 관측은 이번 값 그대로다.
        if(facebook&&mode==='full'){
          const owners=value=>Array.isArray(value?.ownerIds)?[...new Set(value.ownerIds)].sort():[];
          const sameOwner=(a,b)=>(a?.teamId??null)===(b?.teamId??null)&&!!a?.known===!!b?.known&&JSON.stringify(owners(a))===JSON.stringify(owners(b));
          const found=store.get('snapshots',snapshot.id),before=found&&sameOwner(found.ownership,ownership)?found:null;
          const rowVideo=keys.videoId??null,keepViews=!!before&&raw.views===null&&typeof before.videoId==='string'&&before.videoId===rowVideo;
          if(before)for(const key of metricKeys)if(snapshot[key]===null&&(key!=='views'||keepViews))snapshot[key]=before[key]??null;
          snapshot.videoId=raw.views!==null?videoId:keepViews?before.videoId:null;
        }
        if(mode==='full')store.put('snapshots',snapshot.id,snapshot);
        if(Date.parse(p.publishedAt)>=Date.parse(stamp)-HYPE_RECENT_MS&&Date.parse(p.publishedAt)<=Date.parse(stamp)){
          const observation={...snapshot,...raw,...(facebook?{videoId}:{}),id:`${id}:${stamp}`,channelId:channel.id,metricPeriods:result.coverage?.metricPeriods||{},expiresAt:new Date(Math.min(Date.parse(stamp)+HYPE_RETENTION_MS,expiresAt?Date.parse(expiresAt):Infinity)).toISOString()};
          store.put('hypeObservations',observation.id,observation);
        }
        renewedPosts.add(id);
      }
      // 소유자 확인 YouTube의 보관 기한 연장. 게시물마다 snapshots 전체를 읽던 것을 한 번 읽기로 바꿨다(10-20: 3만 행·60편에서 9초 멈춤).
      if(mode==='full'&&channel.platform==='youtube'&&result.coverage?.ownerAuthorized){for(const old of store.view('snapshots'))if(renewedPosts.has(old.postId)&&old.source==='api:youtube')store.put('snapshots',old.id,{...old,expiresAt});}
      if(mode==='full'&&channel.platform==='youtube'&&result.coverage?.ownerAuthorized)for(const old of store.view('channelSnapshots').filter(s=>s.channelId===channel.id&&s.source==='api:youtube'))store.put('channelSnapshots',old.id,{...old,expiresAt});
      if(mode==='full'&&result.coverage?.inventoryComplete===true){const seen=new Set(result.posts.map(p=>`${channel.id}:${p.externalId}`));for(const old of store.all('posts'))if(old.channelId===channel.id&&old.source?.startsWith('api:')&&!seen.has(old.id)&&!old.unavailableAt)store.put('posts',old.id,{...old,unavailableAt:stamp});}
      const run=store.get('runs',runId);store.put('runs',runId,{...run,status:complete?'success':'partial',finishedAt:stamp,message:result.warnings?.join(' · ')||`콘텐츠 ${result.posts.length}개를 확인했어요`,postCount:result.posts.length,coverage:result.coverage,measuredMetrics:measuredApiMetrics(result)});
    };
    return withinTransaction?write():store.transaction(write);
  }
  const credentialRefreshes=new Map(),credentialRefreshState='oauthRefreshStates';
  // A separate, explicitly bound reader can fetch public YouTube statistics.
  // It is never passed to publishing, comments or owner-only Analytics calls.
  async function collectionCredentialsFor(c){
    const own=connection(c)||{},provider=providerConfig(c.platform);
    if(c.platform!=='youtube'||own.accessToken||own.apiKey||provider.apiKey||!publicYouTubeReader(c))return credentialsFor(c);
    const key='collection:youtube-public',reader=publicYouTubeReader(c),binding=hash(JSON.stringify(reader));
    const check=()=>{const live=store.get('channels',c.id);if(!live||!publicYouTubeReader(live)||(live.connectionVersion||0)!==(c.connectionVersion||0)||hash(JSON.stringify(publicYouTubeReader(live)))!==binding)throw Object.assign(httpError('공개 통계 조회 연결이 변경됐어요. 다시 확인해 주세요.',409),{code:'CONNECTION_CHANGED'});};
    check();
    const saved=store.get(credentialRefreshState,key);
    if(saved?.binding===binding&&Date.parse(saved.nextRetryAt)>Date.parse(clock())){if(usableToken('youtube',reader,clock()))return {accessToken:reader.accessToken,publicOnly:true};throw Object.assign(httpError('공개 통계 인증 갱신을 기다리고 있어요.',503),{code:saved.code,retryable:saved.retryable,nextRetryAt:saved.nextRetryAt});}
    let pending=credentialRefreshes.get(key);
    if(!pending||pending.binding!==binding){
      const task=Promise.resolve().then(async()=>{
        if(hash(JSON.stringify(store.secret(key)))!==binding)throw Object.assign(httpError('공개 통계 연결이 변경됐어요.',409),{code:'CONNECTION_CHANGED'});
        let renewed;
        try{renewed={...reader,...await refreshCredentials('youtube',reader,reader,{fetchImpl:options.oauthFetch,clock})};}
        catch(error){if(hash(JSON.stringify(store.secret(key)))===binding)store.put(credentialRefreshState,key,{id:key,binding,code:error.code||'token_exchange_failed',retryable:error.retryable===true,nextRetryAt:new Date(Date.parse(clock())+(error.retryable===true?15:60)*60000).toISOString()});if(usableToken('youtube',reader,clock()))return reader;throw error;}
        if(lifecycle.stopRequested||hash(JSON.stringify(store.secret(key)))!==binding)throw Object.assign(httpError('공개 통계 연결이 변경됐어요.',409),{code:'CONNECTION_CHANGED'});
        if(JSON.stringify(renewed)!==JSON.stringify(reader))store.setSecret(key,renewed);
        if(store.get(credentialRefreshState,key))store.remove(credentialRefreshState,key);
        return renewed;
      }).finally(()=>{if(credentialRefreshes.get(key)?.task===task)credentialRefreshes.delete(key);});
      pending={binding,task};credentialRefreshes.set(key,pending);
    }
    const current=await pending.task,live=store.get('channels',c.id);
    if(!live||!publicYouTubeReader(live)||(live.connectionVersion||0)!==(c.connectionVersion||0)||hash(JSON.stringify(publicYouTubeReader(live)))!==hash(JSON.stringify(current)))throw Object.assign(httpError('채널 또는 공개 통계 연결이 변경됐어요.',409),{code:'CONNECTION_CHANGED'});
    return {accessToken:current.accessToken,publicOnly:true};
  }
  async function credentialsFor(c){
    const provider=providerConfig(c.platform),credentials=connection(c)||{};
    if(!credentials.accessToken)return {...provider,...credentials};
    const fingerprint=(channel,value,config)=>hash(JSON.stringify([channel?.id,channel?.platform,channel?.externalId,channel?.handle,channel?.connectionVersion||0,channel?.ownerIds,channel?.teamId,value,config]));
    const binding=fingerprint(c,credentials,provider),check=()=>{
      const live=store.get('channels',c.id),hold=credentialHoldReason(live,c,credentials.connectedBy?store.get('users',credentials.connectedBy)||null:undefined);
      if(hold)throw Object.assign(httpError(hold[1]),{code:hold[0]});
      if(fingerprint(live,connection(c)||{},providerConfig(c.platform))!==binding)throw Object.assign(httpError('계정 인증 정보가 바뀌었어요. 새 연결로 다시 시도해 주세요.',409),{code:'CONNECTION_CHANGED'});
    };check();
    const existing=credentialRefreshes.get(c.id);if(existing?.binding===binding)return existing.task;
    const saved=store.get(credentialRefreshState,c.id);
    if(saved?.binding===binding&&Date.parse(saved.nextRetryAt)>Date.parse(clock())){if(usableToken(c.platform,credentials,clock()))return {...provider,...credentials};throw Object.assign(httpError('인증 갱신을 잠시 기다리고 있어요. 안내된 시각 이후 다시 확인해 주세요.',saved.retryable?503:409),{code:saved.code,retryable:saved.retryable,nextRetryAt:saved.nextRetryAt});}
    // Health, collection and publishing may arrive together. Only one renewal of
    // this exact connection may run; stale responses never overwrite a new login.
    const task=Promise.resolve().then(async()=>{
      check();
      let renewed;
      try{renewed={...credentials,...await refreshCredentials(c.platform,credentials,provider,{fetchImpl:options.oauthFetch,clock})};}
      catch(error){
        check();const retryable=error.retryable===true,nextRetryAt=new Date(Date.parse(clock())+(retryable?15:60)*60000).toISOString();
        store.put(credentialRefreshState,c.id,{id:c.id,binding,code:error.code||'token_exchange_failed',retryable,lastAttemptAt:clock(),nextRetryAt});
        if(usableToken(c.platform,credentials,clock()))return {...provider,...credentials};
        error.nextRetryAt=nextRetryAt;throw error;
      }
      check();
      if(JSON.stringify(renewed)!==JSON.stringify(credentials))store.setSecret('channel:'+c.id,renewed);
      if(store.get(credentialRefreshState,c.id))store.remove(credentialRefreshState,c.id);
      return {...provider,...renewed};
    }).finally(()=>{if(credentialRefreshes.get(c.id)?.task===task)credentialRefreshes.delete(c.id);});
    credentialRefreshes.set(c.id,{binding,task});return task;
  }
  function enqueueCollection(user,c,{mode='full'}={}){
    if(!c.active)throw httpError('보관한 채널은 수집하지 않아요.');
    if(inflight.has(c.id))return {channelId:c.id,status:'already-running'};
    if(!hasConnection(c))throw httpError('먼저 계정을 연결해 주세요. 관리자가 플랫폼 연결을 먼저 준비해야 할 수도 있어요.');
    const id=randomUUID(),startedAt=clock();inflight.add(c.id);
    store.put('runs',id,{id,channelId:c.id,channelName:c.displayName,status:'queued',startedAt,requestedBy:user.id,mode,message:mode==='recent'?'최근 7일 게시물을 곧 수집해요':'전체 게시물을 곧 수집해요',connectionVersion:c.connectionVersion||0});
    store.put('channels',c.id,{...c,...(mode==='recent'?{recentStatus:'collecting',recentLastAttemptAt:startedAt}:{status:'collecting',lastAttemptAt:startedAt})});
    queue=queue.then(async()=>{try{
      const live=store.get('channels',c.id);if(!live?.active)throw httpError('수집하기 전에 채널이 보관됐어요.');if(!hasConnection(live))throw httpError('수집하기 전에 채널 연결이 끊겼어요.');if((live.connectionVersion||0)!==(c.connectionVersion||0))throw httpError('수집하기 전에 담당자나 연결이 바뀌었어요.');
      store.put('runs',id,{...store.get('runs',id),status:'running'});
      const at=clock(),result=await collector(live,await collectionCredentialsFor(live),mode==='recent'?{recentSince:new Date(Date.parse(at)-HYPE_RECENT_MS).toISOString(),now:at}:undefined);saveCollection(live,result,id,false,mode);
    }catch(error){const live=store.get('channels',c.id);
      // 대기 중에 보관한 채널은 실패로 적지 않는다. 실패로 적으면 보관을 풀어도 자동 수집이 다시 돌지 않는다(10-20).
      if(live&&live.active===false){store.put('channels',c.id,{...live,...(mode==='recent'?{recentStatus:'ready',recentLastAttemptAt:null}:{status:'ready',lastAttemptAt:null})});store.put('runs',id,{...store.get('runs',id),status:'cancelled',finishedAt:clock(),message:safeError(error.message)});return;}
      const failure=planFailure(error,mode==='recent'?recentPolicyChannel(live||c):(live||c),clock());if(live&&!live.collectionDisabled&&(live.connectionVersion||0)===(c.connectionVersion||0))store.put('channels',c.id,{...live,...(mode==='recent'?{...recentFields(failure),recentStatus:'error',recentLastError:safeError(error.message)}:{...failure,status:'error',lastError:safeError(error.message)})});store.put('runs',id,{...store.get('runs',id),...failure,status:'error',finishedAt:clock(),message:safeError(error.message)});
    }finally{inflight.delete(c.id);const latest=store.get('channels',c.id);if(mode==='recent'&&latest?.recentStatus==='collecting'&&(latest.connectionVersion||0)!==(c.connectionVersion||0))store.put('channels',c.id,{...latest,recentStatus:hasConnection(latest)?'ready':'not-connected',recentLastAttemptAt:null});
      if(mode==='recent'&&!lifecycle.stopRequested)collectionProgress.afterRecent(c.id,id);
    }})
    // 한 채널의 저장 오류(디스크 가득 등)가 사슬을 끊으면 뒤의 모든 수집이 조용히 멈추고, 처리기가 없으면 프로세스가 죽는다.
      .catch(()=>{});
    return{id,channelId:c.id,status:'queued'};
  }
  async function scheduledTick(at=clock()){
    if(lifecycle.stopRequested||!channelCollectionEnabled)return;
    // 보관 정리(만료 자료와 끝난 수집 기록 지우기)는 배경 작업(BG=1)이 켜졌을 때만 돈다. 작업실 예약만 켠 서버(BG=0, 작업실 예약=1)는 예약 회차에서 자료를 지우지 않는다. 일반 원천의 purgeExpired 관문과 같다(11-15 검수 P1).
    if(backgroundJobsEnabled){try{maintainCollectionRecords(at);}catch{console.error('SYNK_COMPANY_RUN_MAINTENANCE_FAILED');}}const system=ownerFirstAdmin(store,()=>store.all('users').find(u=>u.role==='admin'&&u.active));if(!system)return;
    if(backgroundJobsEnabled&&(options.schedule!==false||options.dailyTrendsCollector||options.dailyTrendsFetch))dailyTrends.tick(at).catch(()=>{});
    const settings=store.get('settings','company');if(!settings.enabled)return;
    for(const c of store.all('channels')){
      const policy={at,enabled:settings.enabled,hourKst:settings.hourKst,hoursKst:settings.hoursKst,connected:hasConnection(c)};
      try{
        // 최근 수집의 실패가 하루 전체 수집까지 막지 않는다(10-20: 한 번 영구·인증 실패로 분류되면 두 수집이 모두 멈췄다).
        // 플랫폼 한도에 걸린 동안만 전체 수집도 한도가 풀릴 때까지 기다린다.
        if(c.recentFailureKind==='rate-limit'&&!c.failureKind&&Date.parse(c.recentNextRetryAt||'')>Date.parse(at))continue;
        if(shouldCollect(c,policy))enqueueCollection(system,c);
        else if(shouldCollectRecent(c,policy))enqueueCollection(system,c,{mode:'recent'});
      }catch{}
    }
  }
  function* hypeFeedSteps(user,query){
    const version=()=>[store.outsideVersion(),...['channels','posts','hypeObservations'].map(kind=>store.generation(kind))].join('/');
    // 화제는 최근 7일에 올린 글의 관측만 본다(buildHypeFeed). 그 글들의 관측만 글마다 골라 읽고 사이사이 다른 요청에 차례를 준다. 예전에는 31만 줄을 모두 읽었다.
    // 읽는 사이 채널, 글, 관측이 바뀌었으면(연결을 끊으면 그 채널의 관측을 한꺼번에 지운다) 기준 시각부터 다시 잡아 처음부터 읽는다. 세 번째에는 쉬지 않고 한 거래 안에서 읽는다.
    const readSteps=function*(){
      const at=clock(),time=Date.parse(at),channels=scopedChannels(user,query).filter(c=>c.active!==false),observations=[],ids=new Set(channels.map(c=>c.id));
      const posts=store.all('posts').filter(p=>ids.has(p.channelId)&&!p.unavailableAt&&!(p.expiresAt&&Date.parse(p.expiresAt)<=time));
      for(const post of posts){
        const published=Date.parse(post.publishedAt);if(!(published<=time&&published>=time-HYPE_RECENT_MS))continue;
        for(const row of store.under('hypeObservations',post.id))if(row.postId===post.id&&ids.has(row.channelId))observations.push(row);
        yield;
      }
      return {at,channels,posts,observations};
    };
    let read;for(let tries=0;tries<2&&!read;tries++){const before=version(),made=yield* readSteps();if(version()===before)read=made;}
    const {at,channels,posts,observations}=read||store.transaction(()=>finish(readSteps()));
    const settings=store.get('settings','company'),safe=channels.map(c=>({...c,connected:hasConnection(c)}));
    const connected=safe.filter(c=>c.connected),busy=connected.filter(c=>inflight.has(c.id));
    const backoffs=connected.flatMap(c=>{const failure=c.recentFailureKind?recentPolicyChannel(c):c;return failure.failureKind?[{channelId:c.id,kind:failure.failureKind,code:failure.failureCode||null,nextRetryAt:failure.nextRetryAt||null,requiresReconnect:failure.requiresReconnect===true}]:[];});
    const next=connected.flatMap(c=>{const due=recentNextCheckAt(c,{at,enabled:settings.enabled,hourKst:settings.hourKst,hoursKst:settings.hoursKst,connected:true});return due?[due]:settings.enabled&&c.nextRetryAt&&!c.requiresReconnect?[new Date(Math.max(Date.parse(at),Date.parse(c.nextRetryAt))).toISOString()]:[];});
    const checked=connected.map(c=>c.recentLastCollectedAt||c.lastCollectedAt).filter(x=>x&&Number.isFinite(Date.parse(x))&&Date.parse(x)<=Date.parse(at));
    return {...buildHypeFeed({channels:safe,posts,observations,users:visibleMembers(store,user),now:at}),collection:{intervalMinutes:RECENT_INTERVAL_MINUTES,activeChannels:channels.length,connectedChannels:connected.length,waitingChannels:connected.filter(c=>!c.recentLastCollectedAt&&!c.lastCollectedAt).length,collectingChannels:busy.length,partialChannels:connected.filter(c=>c.recentCoverage?.status==='partial').length,backoffChannels:backoffs.length,failedChannels:backoffs.filter(x=>!x.nextRetryAt).length,nextCheckAt:next.length?next.sort()[0]:null,lastCheckedAt:checked.length?checked.sort().at(-1):null,enabled:settings.enabled===true,backoffs}};
  }
  // web-r12 GA1: legacy rows already imported into a manually registered channel leave 'legacy:' posts behind.
  // When a later rename breaks the canonicalUrl match, those posts still point at the original channel, so importLegacy must adopt it instead of creating a duplicate.
  // web-r13 GA1: the 'legacy:' posts actually imported from this ledger row are the primary attribution evidence, and an address match comes before
  // any snapshot inference. Snapshot equality is only a last resort for unlinked snapshot-only channels and never resolves an ambiguous match.
  const legacyImportScope=row=>Boolean(row&&((row.channelScope==='기존 운영'&&row.publishable)||row.channelScope==='확장 확보'));
  // web-r14 GA2 · GA3 · GA5: one attribution rule shared by importLegacy and legacyRowIdForChannel.
  // A manual-import snapshot only counts as evidence when both its date and every stored value equal the ledger row's snapshot.
  const legacySnapshotKey=v=>{
    if(!v||typeof v!=='object')return '';
    const {id,channelId,source,...rest}=v;
    return JSON.stringify(Object.keys(rest).sort().map(key=>[key,rest[key]]));
  };
  const legacyChannelSnapshots=legacy=>Array.isArray(legacy?.channelSnapshots)?legacy.channelSnapshots:[];
  const legacyPosts=legacy=>Array.isArray(legacy?.posts)?legacy.posts:[];
  const channelManualSnapshots=chId=>store.all('channelSnapshots').filter(s=>s?.channelId===chId&&s.source==='manual-import'&&s.date);
  const rowSnapshotKeys=(rowId,legacy)=>new Set(legacyChannelSnapshots(legacy).filter(s=>s?.channelId===rowId&&s.date).map(legacySnapshotKey));
  // web-r15 GA2: every manual snapshot the channel stores must come from this row. The ledger may have gained newer snapshots or posts since that import.
  function storedSnapsBelongToRow(chId,rowId,legacy,stored=channelManualSnapshots(chId)){
    if(stored.length===0)return false;
    const keys=rowSnapshotKeys(rowId,legacy);
    return keys.size>0&&stored.every(s=>keys.has(legacySnapshotKey(s)));
  }
  // web-r15 GA3: one shared snapshot is enough for another row to explain the channel's history, so the attribution is ambiguous.
  function anyStoredSnapOverlapsRow(chId,otherRowId,legacy,stored=channelManualSnapshots(chId)){
    if(stored.length===0)return false;
    const keys=rowSnapshotKeys(otherRowId,legacy);
    return stored.some(s=>keys.has(legacySnapshotKey(s)));
  }
  // web-r15 GA1: snapshot evidence never joins two different platforms or two different official account IDs.
  const channelIdentityCompatible=(ch,parsed)=>ch.platform===parsed.platform&&!(parsed.externalId&&ch.externalId&&ch.externalId!==parsed.externalId);
  const hasManualImportPosts=chId=>store.all('posts').some(p=>p.channelId===chId&&p.source==='manual-import');
  function legacyLinkedChannel(rowId,legacy){
    const ids=new Set();
    for(const p of legacyPosts(legacy)){if(p?.channelId!==rowId||p.id==null)continue;const post=store.get('posts','legacy:'+p.id);if(post?.channelId)ids.add(post.channelId);}
    if(ids.size!==1)return null;
    const ch=store.get('channels',[...ids][0]);
    return ch&&(!ch.legacyId||ch.legacyId===rowId)?ch:null;
  }
  // Only runs when no channel matched by legacyId, legacy posts or address: an unlinked channel whose manual snapshots all come from this row
  // (an old snapshot-only import that was renamed since) is adopted. Any ambiguity is reported as a conflict instead of guessing or duplicating.
  function legacySnapshotFallback(rowId,parsed,legacy,scopeRowIds){
    const none={channel:null,conflict:false};
    if(!legacyChannelSnapshots(legacy).some(s=>s?.channelId===rowId&&s.date))return none;
    const cand=store.all('channels').filter(ch=>!ch.legacyId&&!hasManualImportPosts(ch.id)&&storedSnapsBelongToRow(ch.id,rowId,legacy));
    if(cand.length===0)return none;
    if(cand.length>1)return {channel:null,conflict:true};
    const ch=cand[0];
    if(!channelIdentityCompatible(ch,parsed))return {channel:null,conflict:true};
    const stored=channelManualSnapshots(ch.id);
    if(scopeRowIds.some(otherId=>otherId!==rowId&&anyStoredSnapOverlapsRow(ch.id,otherId,legacy,stored)))return {channel:null,conflict:true};
    return {channel:ch,conflict:false};
  }
  // web-r12 GA1: before a rename drops the old address, find the legacy ledger row this channel was actually imported from so its legacyId survives. Any read failure keeps the old behavior.
  // web-r13 GA2 · web-r14 GA5: a bare URL match or a shared snapshot date is not import history. Snapshot evidence must match dates and values,
  // belong to this row alone, and the channel must hold no extra manual snapshots from another row.
  // web-r15 GA3: another row sharing even one stored snapshot leaves the channel unlinked.
  async function legacyRowIdForChannel(channel){
    try{
      const map=JSON.parse(await readFile(legacyMapPath,'utf8'));const rows=Array.isArray(map?.queries?.channels?.rows)?map.queries.channels.rows:[];
      const current=canonicalOf(channel.canonicalUrl);
      let legacy=null;try{legacy=JSON.parse(await readFile(legacyRecordsPath,'utf8'));}catch{legacy=null;}
      const scoped=rows.filter(legacyImportScope),rowIds=new Set(scoped.map(row=>row.id));
      const takenElsewhere=rowId=>store.all('channels').some(x=>x.id!==channel.id&&x.legacyId===rowId);
      const matched=new Set();
      for(const p of legacyPosts(legacy)){if(!rowIds.has(p?.channelId)||p.id==null)continue;if(store.get('posts','legacy:'+p.id)?.channelId===channel.id)matched.add(p.channelId);}
      if(matched.size===1){const rowId=[...matched][0];return takenElsewhere(rowId)?null:rowId;}
      if(matched.size>1)return null;
      if(hasManualImportPosts(channel.id))return null;
      const stored=channelManualSnapshots(channel.id);
      for(const row of scoped){
        let parsedRow=null;try{parsedRow=normalizeChannelUrl(row.publicUrl);}catch{continue;}
        if(parsedRow.canonicalUrl!==current)continue;
        if(!channelIdentityCompatible(channel,parsedRow))continue;
        if(!storedSnapsBelongToRow(channel.id,row.id,legacy,stored))continue;
        if([...rowIds].some(otherId=>otherId!==row.id&&anyStoredSnapOverlapsRow(channel.id,otherId,legacy,stored)))continue;
        if(takenElsewhere(row.id))continue;
        return row.id;
      }
    }catch{}
    return null;
  }
  async function importLegacy(user){admin(user);const map=JSON.parse(await readFile(legacyMapPath,'utf8'));
    let legacy={posts:[],snapshots:[],channelSnapshots:[]};try{legacy=JSON.parse(await readFile(legacyRecordsPath,'utf8'));}catch(e){if(e.code!=='ENOENT')throw e;}
    return store.transaction(()=>{const mappings=new Map(),added=[],skipped=[];
      const scopeRowIds=map.queries.channels.rows.filter(legacyImportScope).map(row=>row.id);
      for(const row of map.queries.channels.rows){if(!legacyImportScope(row))continue;
        let parsed;try{parsed=normalizeChannelUrl(row.publicUrl);}catch{skipped.push({id:row.id,url:row.publicUrl,reason:'지원하지 않는 주소라 예전 기록장에 그대로 뒀어요.'});continue;}
        let c=store.all('channels').find(x=>x.legacyId&&x.legacyId===row.id)||legacyLinkedChannel(row.id,legacy)||null;
        if(!c){
          // web-r14 GA3: an address match always wins over snapshot inference, and a channel already linked to another ledger row is never duplicated.
          const byUrl=store.all('channels').find(x=>canonicalOf(x.canonicalUrl)===parsed.canonicalUrl);
          if(byUrl&&byUrl.legacyId&&byUrl.legacyId!==row.id){skipped.push({id:row.id,url:row.publicUrl,reason:'이미 다른 예전 기록과 연결된 채널이 같은 주소를 쓰고 있어 건너뛰었어요.'});continue;}
          // web-r15 GA1: the same official account ID is the same account even at another address, so it is linked or reported, never duplicated.
          const byExternalId=parsed.externalId?store.all('channels').filter(x=>x.platform===parsed.platform&&x.externalId===parsed.externalId):[];
          if(byExternalId.some(x=>x.legacyId&&x.legacyId!==row.id)){skipped.push({id:row.id,url:row.publicUrl,reason:'이미 다른 예전 기록과 연결된 채널이 같은 공식 계정을 쓰고 있어 건너뛰었어요.'});continue;}
          c=byUrl||byExternalId[0]||null;
        }
        if(!c){
          // web-r14 GA2: a renamed snapshot-only channel from an older manual import is adopted instead of duplicated; ambiguity is skipped.
          const snap=legacySnapshotFallback(row.id,parsed,legacy,scopeRowIds);
          if(snap.conflict){skipped.push({id:row.id,url:row.publicUrl,reason:'예전 수동 가져오기 스냅샷과 겹치는 기존 채널이 있어 귀속을 확정한 뒤 다시 가져와 주세요.'});continue;}
          if(snap.channel)c=snap.channel;
        }
        if(c&&!c.legacyId){c={...c,legacyId:row.id};store.put('channels',c.id,c);}
        if(!c){const id=randomUUID();c={...parsed,id,displayName:[row.brand,row.country,row.handle].filter(Boolean).join(' · '),ownerIds:[user.id],active:true,status:'not-connected',createdAt:clock(),teamId:user.teamId||null,legacyId:row.id};store.put('channels',id,c);seedOwnership(store,c,clock());added.push(id);}
        mappings.set(row.id,c.id);
      }
      for(const p of legacy.posts){const channelId=mappings.get(p.channelId);if(!channelId)continue;const id='legacy:'+p.id;store.put('posts',id,{...p,id,channelId,source:'manual-import'});}
      for(const s of legacy.snapshots){const postId='legacy:'+s.postId;if(!store.get('posts',postId))continue;const id=`${postId}:${s.date}`;store.put('snapshots',id,{...s,id,postId,source:'manual-import'});}
      for(const s of legacy.channelSnapshots){const channelId=mappings.get(s.channelId);if(!channelId)continue;const id=`${channelId}:${s.date}`;store.put('channelSnapshots',id,{...s,id,channelId,source:'manual-import'});}
      audit(user,'import-legacy',`${added.length} channels`);return {added:added.length,skipped};});
  }

  // 성과와 화제처럼 셈이 많은 응답은 짧게 끊어 만들며 사이사이 다른 요청에 차례를 준다. 한꺼번에 여러 벌을 짓지 않게 하나씩 차례로 만든다.
  // 만드는 사이 로그아웃하거나 볼 수 있는 채널이 바뀌었으면 보내지 않고, 지금 권한으로 다시 만든다(social-routes의 답글함 응답과 같은 약속).
  let reportTurn=Promise.resolve();
  const takeTurn=work=>{const turn=reportTurn.then(work);reportTurn=turn.then(()=>{},()=>{});return turn;};
  const reportAccess=id=>{const live=store.get('users',id);return JSON.stringify([live,live?visibleChannels(live).map(c=>[c.id,canReadChannel(live,c)]):[]]);};
  async function sendInSlices(req,res,auth,stepsFor,type='application/json; charset=utf-8'){
    const json=type.startsWith('application/json');
    const authorize=()=>{if(lifecycle.stopRequested)throw httpError('서버가 종료 중입니다.',503);const latest=session(req);if(!latest||latest.hash!==auth.hash||latest.user.id!==auth.user.id)throw httpError('로그인 상태를 다시 확인해 주세요.',401);return latest.user;};
    for(let tries=0;tries<3;tries++){
      let access;
      const build=()=>{if(res.destroyed)return null;const live=authorize();access=reportAccess(live.id);return finishInSlices(function*(){const made=yield* stepsFor(live);return json?yield* jsonSteps(made):made;}(),{abandoned:()=>res.destroyed||lifecycle.stopRequested});};
      const made=await takeTurn(build),still=()=>reportAccess(authorize().id)===access;
      if(res.destroyed)return;
      if(json?await sendJson(res,200,made,still):still()){if(!json)send(res,200,made,type);return;}
    }
    throw httpError('계정 권한이 방금 바뀌었어요. 잠시 후 새로고침해 주세요.',409);
  }

  return {
    dailyTrends, externalObservations, collectionProgress, pending, visibleChannels, channelFor,
    connection, providerConfig, hasConnection, disconnectChannel, namedUsers, safeChannel,
    scopedChannels, completeHandoff, changeOwners, providerStates, records, assistantPerformance,
    teamOverview, contentLeaderSteps, report:(user,query,day)=>finish(reportSteps(user,query,day)), reportSteps, memberReportSteps, saveCollection, collectionCredentialsFor, credentialsFor,
    enqueueCollection, scheduledTick, hypeFeedSteps, sweepExpired, sendInSlices, legacyRowIdForChannel, importLegacy,
    get queue() { return queue; },
    get slicesIdle() { return Promise.all([expirySweep,reportTurn]); },
  };
}
