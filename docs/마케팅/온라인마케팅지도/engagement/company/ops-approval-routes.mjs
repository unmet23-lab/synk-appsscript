// 운영 승인함 API(2026-12-07). 모든 경로는 로그인한 관리자만 쓴다. 공유한 게시물(tip-share-routes.mjs)과 같은 관문이다.
// 보기 전용 체험(데모) 요청과 주소 뒤 쿼리는 받지 않는다. POST는 같은 출처와 세션의 CSRF 토큰을 요구하고,
// 본문을 다 읽은 뒤 세션과 관리자 권한, CSRF 토큰이 그대로인지 한 번 더 본다(읽는 동안 로그아웃하거나 권한을 거둔 경우).
// 시안 미리보기(2026-12-07 설계 기능 1): POST /media는 본문을 JSON으로 읽지 않고 studio-media.mjs의 receiveStudioMedia로 받아
// 25MiB 상한 · 매직 바이트 · 확장자를 본 뒤, 받기가 끝나면 세션 · 관리자 · CSRF를 다시 보고서야 commit한다(실패하면 discard).
// GET|HEAD /media/:id는 serveStudioMedia(Range · nosniff · sandbox CSP · private, no-store · mediaCloud 복원)를 그대로 쓴다.
import {createHash} from 'node:crypto';
import {createReadStream} from 'node:fs';
import {resolve} from 'node:path';
import {opsApprovalError,OPS_APPROVAL_LIMITS,OPS_APPROVAL_MEDIA_TYPES,OPS_APPROVAL_MEDIA_ID_RE} from './ops-approvals.mjs';

const ROOT='/api/ops-approvals';
const POSTS=new Map([[ROOT+'/decide','decide'],[ROOT+'/cancel','cancel'],[ROOT+'/sync','sync'],[ROOT+'/scan-hits','scanHits']]);
const MEDIA=ROOT+'/media';
const MEDIA_ID=/^\/api\/ops-approvals\/media\/([0-9a-fA-F-]{36})$/;
const fileSha256=path=>new Promise((done,fail)=>{const hash=createHash('sha256');createReadStream(path).on('error',fail).on('data',chunk=>hash.update(chunk)).on('end',()=>done(hash.digest('hex')));});
// 결정과 되돌리기는 작은 본문이다(다시 요청 사유 600자까지). 판 올리기는 900KB까지다.
const SMALL_BODY={maxBytes:8000,maxChars:4000};
const SYNC_BODY={maxBytes:OPS_APPROVAL_LIMITS.bytes,maxChars:OPS_APPROVAL_LIMITS.bytes};

export function createOpsApprovalRoutes({service,body,send,session,origin,isStopped=()=>false,storeDirectory=null,
  receiveStudioMedia=null,commitStudioMedia=null,discardStudioMedia=null,serveStudioMedia=null}){
  const mediaReady=Boolean(storeDirectory&&receiveStudioMedia&&commitStudioMedia&&discardStudioMedia&&serveStudioMedia&&service.saveMedia&&service.getMedia);
  function running(){if(isStopped())throw opsApprovalError('서버가 잠시 멈추는 중이에요. 조금 뒤 다시 해 주세요.',503,'SYNK_OPS_STOPPING');}
  function adminOf(auth){
    if(!auth?.user)throw opsApprovalError('먼저 로그인해 주세요.',401,'SYNK_OPS_LOGIN');
    if(auth.user.role!=='admin')throw opsApprovalError('관리자만 볼 수 있어요.',403,'SYNK_OPS_ADMIN');
    return auth.user;
  }
  // 출처와 CSRF는 비어 있지 않은 글자일 때만 맞다고 본다(둘 다 없어서 같아지는 일이 없게).
  const csrfOk=(req,token)=>typeof origin==='string'&&Boolean(origin)&&req.headers.origin===origin&&typeof token==='string'&&Boolean(token)&&req.headers['x-csrf-token']===token;
  return async function opsApprovalRoutes(req,res,{url,demoRequest=false}){
    const path=url.pathname;
    if(path!==ROOT&&!path.startsWith(ROOT+'/'))return false;
    res.setHeader('Cache-Control','no-store');
    running();
    const auth=session(req);adminOf(auth);
    if(demoRequest||req.headers['x-synk-demo']==='1')throw opsApprovalError('체험 화면에서는 쓸 수 없어요.',403,'SYNK_OPS_DEMO');
    if(url.search)throw opsApprovalError('운영 승인함 주소를 확인해 주세요.',400,'SYNK_OPS_INVALID');
    if(path===ROOT){
      if(req.method!=='GET')throw opsApprovalError('운영 승인함 요청을 확인해 주세요.',405,'SYNK_OPS_METHOD');
      if(req.headers['transfer-encoding']||Number(req.headers['content-length']||0)>0)throw opsApprovalError('운영 승인함 조회 요청을 확인해 주세요.',400,'SYNK_OPS_INVALID');
      send(res,200,service.workspace(auth.user));return true;
    }
    const mediaMatch=MEDIA_ID.exec(path);
    if(mediaMatch){
      if(!mediaReady)throw opsApprovalError('시안 미리보기를 쓸 수 없어요.',404,'SYNK_OPS_NOT_FOUND');
      if(!['GET','HEAD'].includes(req.method))throw opsApprovalError('시안 미리보기 요청을 확인해 주세요.',405,'SYNK_OPS_METHOD');
      const id=mediaMatch[1].toLowerCase();
      if(!OPS_APPROVAL_MEDIA_ID_RE.test(id))throw opsApprovalError('시안 파일을 찾지 못했어요.',404,'SYNK_OPS_MEDIA_NOT_FOUND');
      const doc=service.getMedia(auth.user,id);
      if(!doc)throw opsApprovalError('시안 파일을 찾지 못했어요. PC가 다시 올리면 보여요.',404,'SYNK_OPS_MEDIA_NOT_FOUND');
      // 내보내기 직전에 세션과 관리자 권한을 한 번 더 본다(버킷에서 받아 놓기 전에).
      const authorize=()=>{const latest=session(req);if(!latest||latest.hash!==auth.hash)throw opsApprovalError('로그인 상태를 다시 확인해 주세요.',401,'SYNK_OPS_LOGIN');adminOf(latest);if(!service.getMedia(latest.user,id))throw opsApprovalError('시안 파일을 찾지 못했어요.',404,'SYNK_OPS_MEDIA_NOT_FOUND');};
      await serveStudioMedia(req,res,storeDirectory,doc,authorize);
      return true;
    }
    if(path===MEDIA){
      if(!mediaReady)throw opsApprovalError('시안 미리보기를 쓸 수 없어요.',404,'SYNK_OPS_NOT_FOUND');
      if(req.method!=='POST')throw opsApprovalError('시안 올리기 요청을 확인해 주세요.',405,'SYNK_OPS_METHOD');
      if(!csrfOk(req,auth.body?.csrfToken))throw opsApprovalError('회사 프로그램 화면에서 요청해 주세요.',403,'SYNK_OPS_CSRF');
      const mime=String(req.headers['content-type']||'').split(';')[0].trim().toLowerCase();
      if(!Object.hasOwn(OPS_APPROVAL_MEDIA_TYPES,mime))throw opsApprovalError('MP4, WebM 영상과 PNG, JPEG 이미지만 올릴 수 있어요.',415,'SYNK_OPS_MEDIA_TYPE');
      // 크기를 미리 알 수 없는 본문(chunked)은 받지 않는다. 25MiB를 넘으면 읽기 전에 막는다.
      const length=Number(req.headers['content-length']);
      if(req.headers['transfer-encoding']||!req.headers['content-length']||!Number.isSafeInteger(length)||length<1)
        throw opsApprovalError('파일 크기를 알 수 있게 다시 올려 주세요.',411,'SYNK_OPS_MEDIA_LENGTH');
      if(length>OPS_APPROVAL_LIMITS.mediaBytes){req.resume();throw opsApprovalError('시안 파일은 25MB 이하만 올릴 수 있어요.',413,'SYNK_OPS_MEDIA_TOO_LARGE');}
      let upload=null;
      try{
        upload=await receiveStudioMedia(req,storeDirectory);
        running();
        const latest=session(req);
        if(!latest||latest.hash!==auth.hash||latest.user?.id!==auth.user.id)throw opsApprovalError('로그인 상태를 다시 확인해 주세요.',401,'SYNK_OPS_LOGIN');
        const user=adminOf(latest);
        if(!csrfOk(req,latest.body?.csrfToken))throw opsApprovalError('회사 프로그램 화면에서 요청해 주세요.',403,'SYNK_OPS_CSRF');
        if(upload.metadata.byteSize>OPS_APPROVAL_LIMITS.mediaBytes)throw opsApprovalError('시안 파일은 25MB 이하만 올릴 수 있어요.',413,'SYNK_OPS_MEDIA_TOO_LARGE');
        if(!Object.hasOwn(OPS_APPROVAL_MEDIA_TYPES,upload.metadata.mimeType))throw opsApprovalError('MP4, WebM 영상과 PNG, JPEG 이미지만 올릴 수 있어요.',415,'SYNK_OPS_MEDIA_TYPE');
        await commitStudioMedia(upload,storeDirectory);
        const sha256=await fileSha256(resolve(storeDirectory,'studio-media',upload.metadata.diskName));
        // 원본 파일 이름(upload.metadata.fileName · label)은 저장하지 않는다.
        const result=service.saveMedia(user,{id:upload.metadata.id,diskName:upload.metadata.diskName,mimeType:upload.metadata.mimeType,byteSize:upload.metadata.byteSize,sha256});
        send(res,200,result);
        return true;
      }catch(error){
        await discardStudioMedia(upload,storeDirectory).catch(()=>{});
        throw error;
      }
    }
    const action=POSTS.get(path);
    if(!action)throw opsApprovalError('운영 승인함 주소를 확인해 주세요.',404,'SYNK_OPS_NOT_FOUND');
    if(req.method!=='POST')throw opsApprovalError('운영 승인함 요청을 확인해 주세요.',405,'SYNK_OPS_METHOD');
    if(!csrfOk(req,auth.body?.csrfToken))throw opsApprovalError('회사 프로그램 화면에서 요청해 주세요.',403,'SYNK_OPS_CSRF');
    const input=await body(req,action==='sync'?SYNC_BODY:SMALL_BODY);
    running();
    const latest=session(req);
    if(!latest||latest.hash!==auth.hash||latest.user?.id!==auth.user.id)throw opsApprovalError('로그인 상태를 다시 확인해 주세요.',401,'SYNK_OPS_LOGIN');
    const user=adminOf(latest);
    if(!csrfOk(req,latest.body?.csrfToken))throw opsApprovalError('회사 프로그램 화면에서 요청해 주세요.',403,'SYNK_OPS_CSRF');
    send(res,200,service[action](user,input));
    return true;
  };
}
