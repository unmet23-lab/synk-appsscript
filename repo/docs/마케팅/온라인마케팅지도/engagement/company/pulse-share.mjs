// PULSE 읽기 전용 팀원 · 대표님 공유 링크(2026-12-07).
// 최종 영상(없으면 최신 시안 1편)과 공개된 판매 성과 리포트만 안전하게 보여 주고,
// 연락처 · 계좌 안내 · 내부 메모 · 대화 · 수정/승인 권한은 절대 노출하지 않는다.
// 토큰은 해시만 저장하고 프로젝트의 inviteRevision에 묶어 초대 해지/재발급/보관 시 자동 무효화된다.
// 선택 기능(pulse-marketing.mjs) 파일이 빠진 배포에서도 서버가 정상 기동하도록 저장소 kind 상수만 로컬에 둔다.
import {createHash,randomBytes} from 'node:crypto';
import {freshTranslation,customerFileName} from './pulse-translations.mjs';
import {staffDisplayName} from './pulse-locale.mjs';
import {ratioOf} from './public/pulse-app/request-data.mjs';
import {clientDeliveryIdentity} from './client-closeout.mjs';

// 정적 자산 분리 배포(deploy-static-swap)를 지키기 위해 public/pulse-app 모듈을 직접 불러오지 않는다.
const PACKAGE_LABELS=Object.freeze({
  s15:'15초 한 편',
  s30:'30초 + 15초 · 6초 편집본',
  s60:'60초 브랜드 필름, 또는 30초 시리즈 3편',
  corp:'기업 홍보영상',
  photo:'모델 제품 사진 5장',
});
const PACKAGE_LABELS_EN=Object.freeze({
  s15:'15s ad film',
  s30:'30s + 15s & 6s cutdowns',
  s60:'60s brand film, or a series of three 30s films',
  corp:'Corporate film',
  photo:'5 model product photos',
});

const PULSE_SALES_INDEX='pulseSalesIndex';
const PULSE_MARKETING_INDEX='pulseMarketingIndex';
const PULSE_MARKETING_REPORTS='pulseMarketingReports';

export const PULSE_SHARE_KIND='pulseShareLinks';
const SHARE_DAYS=30;
const fail=(message,status=400)=>Object.assign(new Error(message),{status});
const sha256=value=>createHash('sha256').update(String(value||''),'utf8').digest('hex');
const object=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
const safeHttps=value=>{if(typeof value!=='string'||!value.trim())return '';try{const u=new URL(value.trim());return u.protocol==='https:'&&!u.username&&!u.password?u.href:'';}catch{return '';}};

function activeRow(store,projectId){
  const row=store.get('clientProjects',projectId);
  if(!row||row.stage==='archived'||!row.inviteHash)return null;
  return row;
}

export function createPulseShare({store,features=null,localeOf=null,clock=()=>new Date().toISOString()}){
  if(!store)throw new TypeError('공유 링크 저장소가 필요해요.');

  function status(projectId){
    const row=activeRow(store,projectId);
    const doc=row?store.get(PULSE_SHARE_KIND,projectId):null;
    const nowMs=Date.parse(clock());
    const valid=!!doc&&!doc.revokedAt&&doc.inviteRevision===row.inviteRevision&&Date.parse(doc.expiresAt)>nowMs;
    if(!valid)return {active:false,createdAt:null,expiresAt:null};
    return {active:true,createdAt:doc.createdAt,expiresAt:doc.expiresAt};
  }

  function issue(projectId,{byKind='customer',byName=''}={}){
    const row=activeRow(store,projectId);
    if(!row)throw fail('공유 링크를 만들 수 없는 프로젝트예요.',409);
    const rawToken=randomBytes(32).toString('base64url');
    const now=clock();
    const expiresAt=new Date(Date.parse(now)+SHARE_DAYS*86400000).toISOString();
    store.put(PULSE_SHARE_KIND,projectId,{
      projectId,
      tokenHash:sha256(rawToken),
      inviteRevision:row.inviteRevision,
      createdAt:now,
      expiresAt,
      createdByKind:byKind,
      createdByName:String(byName||'').slice(0,80),
      revokedAt:null,
    });
    return {token:rawToken,createdAt:now,expiresAt};
  }

  function revoke(projectId){
    const doc=store.get(PULSE_SHARE_KIND,projectId);
    if(!doc)return {ok:true,active:false};
    store.put(PULSE_SHARE_KIND,projectId,{...doc,revokedAt:clock()});
    return {ok:true,active:false};
  }

  function verify(rawToken){
    if(typeof rawToken!=='string'||!/^[A-Za-z0-9_-]{24,120}$/.test(rawToken))throw fail('공유 링크가 만료되었거나 닫혔어요.',404);
    const digest=sha256(rawToken);
    const nowMs=Date.parse(clock());
    const docs=store.all(PULSE_SHARE_KIND);
    const doc=docs.find(item=>object(item)&&item.tokenHash===digest&&!item.revokedAt&&Date.parse(item.expiresAt)>nowMs);
    if(!doc)throw fail('공유 링크가 만료되었거나 닫혔어요.',404);
    const row=activeRow(store,doc.projectId);
    if(!row||doc.inviteRevision!==row.inviteRevision)throw fail('공유 링크가 만료되었거나 닫혔어요.',404);
    return {doc,row};
  }

  function shareMediaVersions(row){
    const versions=Array.isArray(row.versions)?row.versions:[];
    const usable=v=>!!(v?.media?.diskName||safeHttps(v?.url));
    // 현재 납품 묶음(최신 승인 시안에 연결된 최종본 — clientDeliveryIdentity)만 공유한다(이전 납품 회차 혼입 방지).
    const currentDelivery=clientDeliveryIdentity(row).finals.filter(usable);
    if(currentDelivery.length)return {finals:currentDelivery,latestPreview:null};
    const allFinals=versions.filter(v=>v?.kind==='final'&&usable(v));
    if(allFinals.length){
      const linked=allFinals.filter(v=>v.approvedPreviewId);
      if(!linked.length)return {finals:allFinals,latestPreview:null};
      if(row.stage==='delivered'){
        const lastKey=linked.at(-1).approvedPreviewId;
        return {finals:linked.filter(v=>v.approvedPreviewId===lastKey),latestPreview:null};
      }
    }
    const previews=versions.filter(v=>v?.kind==='preview'&&usable(v));
    return {finals:[],latestPreview:previews.at(-1)||null};
  }

  function readSharedMarketing(projectId){
    const marketingOn=features?.read?.().marketing===true;
    if(!marketingOn)return {sales:[],memo:null};
    const byNewest=(a,b)=>(Date.parse(b?.measuredAt?.to||'')||0)-(Date.parse(a?.measuredAt?.to||'')||0)
      ||(Date.parse(b?.uploadedAt||'')||0)-(Date.parse(a?.uploadedAt||'')||0)
      ||String(b?.runId||'').localeCompare(String(a?.runId||''));
    const sales=[];
    const salesIdx=store.get(PULSE_SALES_INDEX,projectId);
    if(object(salesIdx)&&salesIdx.projectId===projectId&&Array.isArray(salesIdx.heads)){
      for(const head of [...salesIdx.heads].sort(byNewest).slice(0,6)){
        if(head?.kind!=='sales'||typeof head.runId!=='string')continue;
        const doc=store.get(PULSE_MARKETING_REPORTS,`${projectId}:sales:${head.runId}`);
        if(object(doc)&&doc.projectId===projectId&&doc.kind==='sales'&&doc.runId===head.runId&&object(doc.report)&&doc.report.kind==='sales'){
          const r=doc.report;
          sales.push({
            runId:r.runId,
            title:r.title,
            measuredAt:r.measuredAt,
            store:{name:r.store?.name||'',hours:r.store?.hours||24,path:r.store?.path||''},
            film:{title:r.film?.title||'',postedAt:r.film?.postedAt||null},
            total:r.total,
            channels:r.channels||[],
            checkedAt:r.checkedAt||null,
          });
        }
      }
    }
    let memo=null;
    const mkIdx=store.get(PULSE_MARKETING_INDEX,projectId);
    if(object(mkIdx)&&mkIdx.projectId===projectId&&Array.isArray(mkIdx.heads)){
      const head=[...mkIdx.heads].sort(byNewest).find(item=>item?.kind==='memo'&&typeof item.runId==='string');
      if(head){
        const doc=store.get(PULSE_MARKETING_REPORTS,`${projectId}:memo:${head.runId}`);
        if(object(doc)&&doc.projectId===projectId&&doc.kind==='memo'&&doc.runId===head.runId&&object(doc.report)&&doc.report.kind==='memo'){
          memo={
            runId:doc.report.runId,
            title:doc.report.title,
            measuredAt:doc.report.measuredAt,
            headline:doc.report.headline,
            body:doc.report.body||[],
            nextActions:doc.report.nextActions||[],
          };
        }
      }
    }
    return {sales,memo};
  }

  function publicView(rawToken){
    const {doc,row}=verify(rawToken);
    const {finals,latestPreview}=shareMediaVersions(row);
    const pkgId=row.studio?.request?.answers?.package||'';
    const ratio=ratioOf(row.studio?.request?.answers||{}); // 의뢰의 올릴 곳 비율. 영상이 오기 전에 그 크기로 자리를 잡아 둔다
    const packageLabelKo=Object.hasOwn(PACKAGE_LABELS,pkgId)?PACKAGE_LABELS[pkgId]:'';
    const packageLabelEn=Object.hasOwn(PACKAGE_LABELS_EN,pkgId)?PACKAGE_LABELS_EN[pkgId]:'';
    const owner=store.get('users',row.ownerId);
    const {sales,memo}=readSharedMarketing(row.id);
    const projectLocale=typeof localeOf==='function'?localeOf(row):'ko';
    const trMap=row.studio?.translations;
    const titleEn=freshTranslation(trMap,'project:title',row.title||'','en')||'';
    const ownerName=staffDisplayName(projectLocale,owner,owner?.name||'SYNK PULSE');
    const mapVersion=v=>{
      const hasFile=!!v.media?.diskName;
      const extUrl=hasFile?'':safeHttps(v.url);
      const labelKo=v.label||'';
      const guideKo=v.guide||'';
      const labelEn=freshTranslation(trMap,`version:${v.id}:label`,labelKo,'en')||'';
      const guideEn=freshTranslation(trMap,`version:${v.id}:guide`,guideKo,'en')||'';
      return {
        id:v.id,
        label:projectLocale==='en'?(labelEn||labelKo):labelKo,
        guide:projectLocale==='en'?(guideEn||guideKo):guideKo,
        ...(projectLocale==='en'&&labelKo?{labelKo}:{}),
        ...(projectLocale==='en'&&guideKo?{guideKo}:{}),
        ...(labelEn?{labelEn}:{}),
        ...(guideEn?{guideEn}:{}),
        fileName:hasFile?customerFileName(row,v,projectLocale):'',
        mimeType:hasFile?(v.media?.mimeType||''):'',
        mediaUrl:hasFile?`/pulse/api/shared/media/${encodeURIComponent(row.id)}/${encodeURIComponent(v.id)}`:'',
        ...(extUrl?{externalUrl:extUrl}:{}),
      };
    };
    const titleKo=row.title||'';
    return {
      project:{
        id:row.id,
        title:projectLocale==='en'?(titleEn||titleKo):titleKo,
        ...(projectLocale==='en'&&titleKo?{titleKo}:{}),
        ...(titleEn?{titleEn}:{}),
        stage:row.stage||'',
        locale:projectLocale,
        ...(pkgId?{packageId:pkgId}:{}),
        ...(ratio!=='9:16'?{ratio}:{}),
        packageLabel:projectLocale==='en'?(packageLabelEn||packageLabelKo):packageLabelKo,
        ...(projectLocale==='en'&&packageLabelKo?{packageLabelKo}:{}),
        ...(packageLabelEn?{packageLabelEn}:{}),
        ownerName,
        finals:finals.map(mapVersion),
        latestPreview:latestPreview?mapVersion(latestPreview):null,
        sales,
        memo,
        expiresAt:doc.expiresAt,
      },
    };
  }

  function mediaDoc(rawToken,versionId,expectedProjectId=''){
    if(typeof versionId!=='string'||!/^[a-f0-9-]{36}$/i.test(versionId))throw fail('파일을 찾지 못했어요.',404);
    const {row}=verify(rawToken);
    if(expectedProjectId&&row.id!==expectedProjectId)throw fail('파일을 찾지 못했어요.',404);
    const {finals,latestPreview}=shareMediaVersions(row);
    const allowed=[...finals,...(latestPreview?[latestPreview]:[])];
    const match=allowed.find(v=>v.id===versionId);
    if(!match?.media)throw fail('파일을 찾지 못했어요.',404);
    return {...match.media,fileName:customerFileName(row,match,typeof localeOf==='function'?localeOf(row):'ko')};
  }

  return {status,issue,revoke,verify,publicView,mediaDoc};
}
