import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile, access as fileAccess } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import { createCompanyApp } from './server.mjs';
import { createRequire } from 'node:module';
import crypto from 'node:crypto';
import vm from 'node:vm';
import { parseCommunityAdminRequest, readCommunityResponse, buildCommunityOverdueNotice, communityNoticeDay, communityMessage, COMMUNITY_OPS, COMMUNITY_OP_LABELS, COMMUNITY_ENDPOINTS, REPORT_REASONS, COMMUNITY_RESULT_MESSAGES } from './community-moderation.mjs';

// 관리자 화면 「커뮤니티 신고」(커뮤니티 · 사람 멘토 설계 1.3 · 1.4 · 1.5절)의 회사 서버 쪽 시험.
// 운영자 함수(community-moderate · community-admin-takedown-pii)는 가짜 fetch로 대신한다. 실제 Supabase나 비밀키는 쓰지 않는다.

const here=new URL('.',import.meta.url);
const password='fixture-company-password-2026';
const ids={one:'11111111-1111-4111-8111-111111111111',two:'22222222-2222-4222-8222-222222222222'};
const access={one:'synthetic-access-one-not-for-operation',two:'synthetic-access-two-not-for-operation'};
const postId='aaaaaaaa-1111-4aaa-8aaa-aaaaaaaaaaaa',commentId='bbbbbbbb-2222-4bbb-8bbb-bbbbbbbbbbbb',authorId='cccccccc-3333-4ccc-8ccc-cccccccccccc',appealId='dddddddd-4444-4ddd-8ddd-dddddddddddd';
const sha='a'.repeat(64);
const route='/api/admin/community-moderation';

/* 순수 계약 */

test('every op maps to exactly one allowed endpoint, action and payload; confirm and the irreversible check are never forwarded',()=>{
  const cases=[
    [{op:'queue'},'community-moderate',false,{action:'queue'}],
    [{op:'overdue_summary'},'community-moderate',false,{action:'overdue_summary'}],
    [{op:'inspect',targetType:'comment',targetId:commentId.toUpperCase()},'community-moderate',false,{action:'inspect',targetType:'comment',targetId:commentId}],
    [{op:'dismiss_reports',targetType:'post',targetId:postId,reason:'작성자가 지운 글이에요',expectedState:'deleted',expectedEditedAt:null,confirm:true},'community-moderate',true,{action:'dismiss_reports',targetType:'post',targetId:postId,reason:'작성자가 지운 글이에요',expectedState:'deleted',expectedEditedAt:null}],
    [{op:'dismiss_reports',targetType:'post',targetId:postId,reason:'문제없음',expectedState:'visible',expectedEditedAt:'2026-12-04T03:00:00.000Z',confirm:true},'community-moderate',true,{action:'dismiss_reports',targetType:'post',targetId:postId,reason:'문제없음',expectedState:'visible',expectedEditedAt:'2026-12-04T03:00:00.000Z'}],
    [{op:'restore',targetType:'post',targetId:postId.toUpperCase(),reason:'신고가 잘못됐어요',expectedState:'blinded',expectedEditedAt:null,confirm:true},'community-moderate',true,{action:'restore',targetType:'post',targetId:postId,reason:'신고가 잘못됐어요',expectedState:'blinded',expectedEditedAt:null}],
    [{op:'delete',targetType:'comment',targetId:commentId,reason:'광고 글이에요',confirm:true},'community-moderate',true,{action:'delete',targetType:'comment',targetId:commentId,reason:'광고 글이에요'}],
    [{op:'sanction',memberId:authorId,level:'suspend_7d',reason:'광고 반복',confirm:true},'community-moderate',true,{action:'sanction',memberId:authorId,level:'suspend_7d',reason:'광고 반복'}],
    [{op:'resolve_appeal',appealId,decision:'accepted',note:'확인했어요',confirm:true},'community-moderate',true,{action:'resolve_appeal',appealId,decision:'accepted',note:'확인했어요'}],
    [{op:'resolve_appeal',appealId,decision:'rejected',note:'',confirm:true},'community-moderate',true,{action:'resolve_appeal',appealId,decision:'rejected'}],
    [{op:'takedown_pii',targetType:'post',targetId:postId,reason:'secret',expectedEditedAt:null,confirm:true,acknowledgeIrreversible:true},'community-admin-takedown-pii',true,{targetType:'post',targetId:postId,reason:'secret',expectedEditedAt:null}],
    [{op:'takedown_pii',targetType:'post',targetId:postId,reason:'illegal',expectedEditedAt:null,confirm:true,acknowledgeIrreversible:true},'community-admin-takedown-pii',true,{targetType:'post',targetId:postId,reason:'illegal',expectedEditedAt:null}],
    [{op:'takedown_pii',targetType:'post',targetId:postId,reason:'pii',expectedEditedAt:'2026-12-04T03:00:00.000Z',confirm:true,acknowledgeIrreversible:true},'community-admin-takedown-pii',true,{targetType:'post',targetId:postId,reason:'pii',expectedEditedAt:'2026-12-04T03:00:00.000Z'}],
    [{op:'takedown_pii',targetType:'comment',targetId:commentId,reason:'pii',expectedEditedAt:null,confirm:true,acknowledgeIrreversible:true},'community-admin-takedown-pii',true,{targetType:'comment',targetId:commentId,reason:'pii',expectedEditedAt:null}],
  ];
  for(const [input,endpoint,write,payload]of cases){
    const parsed=parseCommunityAdminRequest(input);
    assert.equal(parsed.endpoint,endpoint,input.op);assert.equal(parsed.write,write,input.op);assert.deepEqual(parsed.payload,payload,input.op);
    assert.ok(COMMUNITY_ENDPOINTS.includes(parsed.endpoint));
  }
  assert.deepEqual(Object.keys(COMMUNITY_OPS).sort(),['bounty_queue','bounty_resolve','credit_adjust','credit_freeze','credit_overview','delete','dismiss_reports','inspect','member_badge','overdue_summary','queue','resolve_appeal','restore','sanction','takedown_pii']);
  assert.equal(COMMUNITY_OPS.inspect.write,false,'inspect is read-only');
  assert.throws(()=>parseCommunityAdminRequest({op:'inspect',targetType:'post',targetId:postId,confirm:true}),error=>error.code==='COMMUNITY_INVALID_REQUEST','a read takes no confirm');
  assert.throws(()=>parseCommunityAdminRequest({op:'inspect',targetType:'post'}),error=>error.code==='COMMUNITY_INVALID_REQUEST');
  assert.throws(()=>parseCommunityAdminRequest({op:'dismiss_reports',targetType:'post',targetId:postId,reason:'닫아요',expectedState:'deleted',expectedEditedAt:null}),error=>error.code==='CONFIRM_REQUIRED');
  assert.deepEqual([...COMMUNITY_ENDPOINTS],['community-moderate','community-admin-takedown-pii']);
});

test('request validation rejects unknown keys, bad ids, unknown values, control characters and missing confirmations',()=>{
  const code=input=>{try{parseCommunityAdminRequest(input);return 'ok';}catch(error){assert.equal(error.community,true);assert.ok(!/[A-Z_]{4,}/.test(error.message),'messages stay plain Korean');return error.status+':'+error.code;}};
  const restore={op:'restore',targetType:'post',targetId:postId,reason:'신고가 잘못됐어요',expectedState:'blinded',expectedEditedAt:null,confirm:true};
  assert.equal(code(null),'400:COMMUNITY_INVALID_REQUEST');
  assert.equal(code([]),'400:COMMUNITY_INVALID_REQUEST');
  assert.equal(code({op:'purge'}),'400:COMMUNITY_INVALID_REQUEST');
  assert.equal(code({op:'__proto__'}),'400:COMMUNITY_INVALID_REQUEST');
  assert.equal(code({op:'queue',extra:1}),'400:COMMUNITY_INVALID_REQUEST');
  assert.equal(code({op:'queue',confirm:true}),'400:COMMUNITY_INVALID_REQUEST','reads take no confirm key');
  assert.equal(code({...restore,action:'delete'}),'400:COMMUNITY_INVALID_REQUEST','a caller cannot smuggle a different action');
  assert.equal(code({...restore,targetType:'board'}),'400:COMMUNITY_INVALID_REQUEST');
  assert.equal(code({...restore,targetId:'not-a-uuid'}),'400:COMMUNITY_INVALID_REQUEST');
  assert.equal(code({...restore,targetId:postId+' '}),'400:COMMUNITY_INVALID_REQUEST');
  assert.equal(code({...restore,reason:'a'}),'400:COMMUNITY_REASON_REQUIRED');
  assert.equal(code({...restore,reason:' 앞뒤 빈칸 '}),'400:COMMUNITY_REASON_REQUIRED');
    assert.equal(code({...restore,reason:'줄\n바꿈'}),'400:COMMUNITY_REASON_REQUIRED');
  assert.equal(code({...restore,reason:'방향\u202e뒤집기'}),'400:COMMUNITY_REASON_REQUIRED');
  assert.equal(code({...restore,reason:'널\u0000글자'}),'400:COMMUNITY_REASON_REQUIRED');
  assert.equal(code({...restore,reason:42}),'400:COMMUNITY_REASON_REQUIRED');
  assert.equal(code({...restore,confirm:'true'}),'400:CONFIRM_REQUIRED');
  const {confirm,...unconfirmed}=restore;assert.equal(confirm,true);assert.equal(code(unconfirmed),'400:CONFIRM_REQUIRED');
  assert.equal(code({op:'sanction',memberId:authorId,level:'ban_forever',reason:'광고 반복',confirm:true}),'400:COMMUNITY_INVALID_REQUEST');
  assert.equal(code({op:'sanction',memberId:authorId,reason:'광고 반복',confirm:true}),'400:COMMUNITY_INVALID_REQUEST');
  assert.equal(code({op:'resolve_appeal',appealId,decision:'maybe',confirm:true}),'400:COMMUNITY_INVALID_REQUEST');
  assert.equal(code({op:'resolve_appeal',appealId,decision:'accepted',note:'x'.repeat(501),confirm:true}),'400:COMMUNITY_REASON_REQUIRED');
  assert.equal(code({op:'resolve_appeal',appealId,decision:'accept',confirm:true}),'400:COMMUNITY_INVALID_REQUEST','only the Supabase values accepted and rejected');
  assert.equal(code({...restore,reason:'x'.repeat(201)}),'400:COMMUNITY_REASON_REQUIRED','restore and delete reasons stop at 200 like Supabase');
  assert.equal(code({op:'sanction',memberId:authorId,level:'warn',reason:'x'.repeat(500),confirm:true}),'ok','sanction reasons go up to 500');
  const takedown={op:'takedown_pii',targetType:'comment',targetId:commentId,reason:'pii',expectedEditedAt:null,confirm:true,acknowledgeIrreversible:true};
  assert.equal(code(takedown),'ok');
  assert.equal(code({...takedown,reason:'spam'}),'400:COMMUNITY_INVALID_REQUEST','only pii, secret or illegal');
  assert.equal(code({...takedown,acknowledgeIrreversible:false}),'400:IRREVERSIBLE_CONFIRM_REQUIRED');
  const {acknowledgeIrreversible,...unacknowledged}=takedown;assert.equal(acknowledgeIrreversible,true);assert.equal(code(unacknowledged),'400:IRREVERSIBLE_CONFIRM_REQUIRED');
  assert.equal(code({...restore,acknowledgeIrreversible:true}),'400:COMMUNITY_INVALID_REQUEST');
  assert.equal(code({...takedown,expectedEditedAt:'yesterday'}),'400:COMMUNITY_INVALID_REQUEST','the edit stamp is null or an ISO time');
  assert.equal(code({...takedown,expectedEditedAt:12}),'400:COMMUNITY_INVALID_REQUEST');
  assert.equal(code({op:'delete',targetType:'post',targetId:postId,reason:'광고 글이에요',expectedEditedAt:null,confirm:true}),'400:COMMUNITY_INVALID_REQUEST','delete carries no edit stamp');
  assert.equal(code({op:'delete',targetType:'post',targetId:postId,reason:'광고 글이에요',expectedState:'visible',confirm:true}),'400:COMMUNITY_INVALID_REQUEST','delete carries no expected state');
});

const report=(extra={})=>({targetType:'post',targetId:postId,state:'blinded',reportCount:3,reasons:[{reason:'spam',count:2},{reason:'pii',count:1}],firstReportedAt:'2026-12-01T00:00:00Z',blindedAt:'2026-12-01T01:00:00Z',authorId,title:'제목',preview:'본문 미리보기',blindReason:'신고 3건',...extra});
const appeal=(extra={})=>({id:appealId,targetType:'post',targetId:postId,authorId,status:'open',createdAt:'2026-12-02T00:00:00Z',purged:false,reason:'다시 봐 주세요',...extra});
const queueBody=(extra={})=>({ok:true,generatedAt:'2026-12-05T00:00:00Z',summary:{openReports:4,overdue:2,openAppeals:1,oldestOverdueAt:'2026-12-01T00:00:00Z'},reports:[report()],appeals:[appeal()],audit:[{id:'1',actorId:ids.one,action:'takedown_pii',target:'post:'+postId.slice(0,8),at:'2026-12-04T00:00:00Z',bodySha256:sha}],...extra});

test('operator responses keep only known fields, clip customer text and reject malformed shapes as 503',()=>{
  const result=readCommunityResponse('queue',200,queueBody({secret:'drop',reports:[report({title:'<img src=x onerror=alert(1)>\u202e'+'가'.repeat(400),preview:'줄\n바꿈\u0000끝',internal:'drop',reporterIds:[ids.two]})]}));
  assert.equal(result.ok,true);assert.equal(result.op,'queue');assert.equal(result.secret,undefined);
  const row=result.reports[0];
  assert.equal(row.internal,undefined);assert.equal(row.reporterIds,undefined,'reporters are never passed to the screen');
  assert.equal(row.title.length,200);assert.ok(row.title.endsWith('…'));assert.ok(!row.title.includes('\u202e'));
  assert.ok(row.title.startsWith('<img'),'markup stays text; the screen escapes it');
  assert.equal(row.preview,'줄 바꿈 끝');
  assert.deepEqual(result.summary,{openReports:4,overdue:2,openAppeals:1,oldestOverdueAt:'2026-12-01T00:00:00Z'});
  assert.equal(result.audit[0].bodySha256,sha);
  const broken=body=>{try{readCommunityResponse('queue',200,body);return null;}catch(error){return error.status+':'+error.code;}};
  assert.equal(broken({ok:false}),'503:COMMUNITY_UNAVAILABLE');
  assert.equal(broken(queueBody({summary:{openReports:1,overdue:2,openAppeals:0}})),'503:COMMUNITY_UNAVAILABLE','overdue never exceeds open reports');
  assert.equal(broken(queueBody({reports:[report({targetId:'x'})]})),'503:COMMUNITY_UNAVAILABLE');
  assert.equal(broken(queueBody({reports:[report({state:'gone'})]})),'503:COMMUNITY_UNAVAILABLE');
  assert.equal(broken(queueBody({reports:[report({title:{html:true}})]})),'503:COMMUNITY_UNAVAILABLE');
  assert.equal(broken(queueBody({reports:Array.from({length:301},()=>report())})),'503:COMMUNITY_UNAVAILABLE');
  assert.equal(broken(queueBody({appeals:[appeal({purged:'no'})]})),'503:COMMUNITY_UNAVAILABLE');
  assert.equal(broken(null),'503:COMMUNITY_UNAVAILABLE');
  assert.deepEqual(readCommunityResponse('overdue_summary',200,{ok:true,generatedAt:'2026-12-05T00:00:00Z',summary:{openReports:3,overdue:1,openAppeals:0}}),{ok:true,op:'overdue_summary',generatedAt:'2026-12-05T00:00:00Z',summary:{openReports:3,overdue:1,openAppeals:0}});
});

test('takedown receipt needs purgedAt and a SHA-256; storage failure and auth errors map to safe codes',()=>{
  assert.deepEqual(readCommunityResponse('takedown_pii',200,{ok:true,purgedAt:'2026-12-05T01:02:03Z',bodySha256:sha.toUpperCase(),body:'원문'}),{ok:true,op:'takedown_pii',purgedAt:'2026-12-05T01:02:03Z',bodySha256:sha});
  const fail=(op,status,data)=>{try{readCommunityResponse(op,status,data);return null;}catch(error){return [error.status,error.code,error.retryable===true,error.message];}};
  assert.deepEqual(fail('takedown_pii',200,{ok:true,purgedAt:'2026-12-05T01:02:03Z'}).slice(0,3),[502,'COMMUNITY_RESULT_UNCERTAIN',false],'no hash means not confirmed, and not a retryable connection failure');
  assert.deepEqual(fail('takedown_pii',200,{ok:true,purgedAt:'2026-12-05T01:02:03Z',bodySha256:'abc'}).slice(0,3),[502,'COMMUNITY_RESULT_UNCERTAIN',false]);
  assert.deepEqual(fail('takedown_pii',200,{ok:true,bodySha256:sha}).slice(0,3),[502,'COMMUNITY_RESULT_UNCERTAIN',false]);
  const storage=fail('takedown_pii',500,{ok:false,error:{code:'STORAGE'}});
  assert.deepEqual(storage.slice(0,3),[503,'STORAGE',true]);assert.match(storage[3],/원문은 아직 남아 있으니 다시 눌러/);
  assert.deepEqual(fail('takedown_pii',404,{error:{code:'NOT_FOUND'}}).slice(0,2),[404,'NOT_FOUND']);
  assert.match(fail('takedown_pii',404,{error:{code:'NOT_FOUND'}})[3],/이미 파기됐을 수/);
  assert.deepEqual(fail('restore',403,{error:{code:'NOT_ALLOWED'}}).slice(0,2),[403,'COMMUNITY_FORBIDDEN']);
  assert.deepEqual(fail('restore',401,{error:{code:'REAUTH_REQUIRED'}}).slice(0,2),[409,'REAUTH_REQUIRED']);
  assert.deepEqual(fail('restore',401,{code:'AUTH_REQUIRED'}).slice(0,2),[403,'COMMUNITY_FORBIDDEN']);
  assert.deepEqual(fail('restore',409,{error:'ALREADY_RESOLVED'}).slice(0,2),[409,'ALREADY_RESOLVED']);
  assert.deepEqual(fail('restore',409,{error:{code:'<script>'}}).slice(0,2),[409,'STATE_CHANGED'],'unknown codes never reach the screen');
  assert.deepEqual(fail('restore',426,{}).slice(0,2),[503,'CONTRACT_UNSUPPORTED']);
  assert.deepEqual(fail('restore',500,{error:{code:'BOOM',message:'stack trace token=abc'}}).slice(0,3),[503,'COMMUNITY_UNAVAILABLE',true]);
  assert.deepEqual(readCommunityResponse('restore',200,{ok:true,state:'visible',debug:1}),{ok:true,op:'restore',state:'visible'});
  assert.deepEqual(readCommunityResponse('delete',200,{ok:true}),{ok:true,op:'delete'});
});

test('a repeated takedown comes back as the first receipt with a plain note, and an accepted appeal on a purged body says it stays purged',()=>{
  assert.deepEqual(readCommunityResponse('takedown_pii',200,{ok:true,purgedAt:'2026-12-05T01:02:03Z',bodySha256:sha,alreadyPurged:false}),{ok:true,op:'takedown_pii',purgedAt:'2026-12-05T01:02:03Z',bodySha256:sha,alreadyPurged:false});
  const again=readCommunityResponse('takedown_pii',200,{ok:true,purgedAt:'2026-12-05T01:02:03Z',bodySha256:sha.toUpperCase(),alreadyPurged:true});
  assert.deepEqual(again,{ok:true,op:'takedown_pii',purgedAt:'2026-12-05T01:02:03Z',bodySha256:sha,alreadyPurged:true,message:COMMUNITY_RESULT_MESSAGES.alreadyPurged});
  assert.match(again.message,/이미 파기된 글이에요/);
  assert.equal(readCommunityResponse('takedown_pii',200,{ok:true,purgedAt:'2026-12-05T01:02:03Z',bodySha256:null,alreadyPurged:true}).bodySha256,null,'an old scheduled purge without a hash is still a receipt');
  const fail=data=>{try{readCommunityResponse('takedown_pii',200,data);return null;}catch(error){return error.code;}};
  assert.equal(fail({ok:true,purgedAt:'2026-12-05T01:02:03Z',bodySha256:null}),'COMMUNITY_RESULT_UNCERTAIN','a fresh takedown always needs the hash');
  assert.equal(fail({ok:true,purgedAt:'2026-12-05T01:02:03Z',bodySha256:null,alreadyPurged:false}),'COMMUNITY_RESULT_UNCERTAIN');
  assert.equal(fail({ok:true,purgedAt:'2026-12-05T01:02:03Z',bodySha256:sha,alreadyPurged:'yes'}),'COMMUNITY_RESULT_UNCERTAIN');
  const kept=readCommunityResponse('resolve_appeal',200,{ok:true,appealId,status:'accepted',restored:false});
  assert.deepEqual(kept,{ok:true,op:'resolve_appeal',appealId,status:'accepted',restored:false,message:'이의를 받아들였지만 이미 영구 파기된 글이라 본문은 복구되지 않았어요.'});
  assert.deepEqual(readCommunityResponse('resolve_appeal',200,{ok:true,appealId,status:'accepted',restored:true}),{ok:true,op:'resolve_appeal',appealId,status:'accepted',restored:true});
  assert.deepEqual(readCommunityResponse('resolve_appeal',200,{ok:true,appealId,status:'rejected',restored:false}),{ok:true,op:'resolve_appeal',appealId,status:'rejected',restored:false},'a rejection needs no purge note');
  assert.equal(readCommunityErrorMessage('takedown_pii',409,'STATE_CHANGED').includes('새로 불러온'),true);
});

test('the raw Supabase queue rows are grouped per target for the screen and write receipts pass through exactly',()=>{
  const other='eeeeeeee-5555-4eee-8eee-eeeeeeeeeeee';
  const raw=(extra={})=>({id:crypto.randomUUID(),targetType:'post',targetId:postId,targetState:'blinded',targetTitle:'제목',targetBody:'본문\n미리보기',targetAuthorId:authorId,targetBlindReason:'reports_threshold',
    targetReportCount:3,targetPurgeAt:null,reason:'spam',note:'신고자 메모',reporterId:ids.two,createdAt:'2026-12-01T00:00:00.000Z',overdue72h:true,...extra});
  const body={ok:true,overdueCount:1,generatedAt:'2026-12-05T00:00:00.000Z',summary:{openReports:4,overdue:1,openAppeals:1,oldestOverdueAt:'2026-12-01T00:00:00.000Z'},
    reports:[raw(),raw({reason:'copyright',createdAt:'2026-12-03T00:00:00.000Z'}),raw({reason:'spam',createdAt:'2026-11-30T00:00:00.000Z'}),
      raw({targetType:'comment',targetId:other,targetState:null,targetTitle:null,targetBody:null,targetAuthorId:null,targetBlindReason:null,targetReportCount:0,reason:'pii'})],
    appeals:[{id:appealId,targetType:'post',targetId:postId,targetState:'deleted_by_admin',targetBlindReason:'pii',bodyPurged:true,authorId,reason:'다시 봐 주세요',status:'open',createdAt:'2026-12-02T00:00:00.000Z'}],
    audit:[{id:crypto.randomUUID(),actorId:ids.one,action:'takedown',target:'post:'+postId,before:{state:'blinded'},after:{body_sha256:sha.toUpperCase(),reason:'pii',at:'2026-12-04T00:00:00.000Z'},at:'2026-12-04T00:00:00.000Z'},
      {id:crypto.randomUUID(),actorId:null,action:'purge',target:'comment:'+other,before:null,after:null,at:'2026-12-04T00:00:00.000Z'}]};
  const result=readCommunityResponse('queue',200,body);
  assert.equal(result.reports.length,2);
  const [post,comment]=result.reports;
  assert.deepEqual(post,{targetType:'post',targetId:postId,state:'blinded',reportCount:3,firstReportedAt:'2026-11-30T00:00:00.000Z',lastReportedAt:'2026-12-03T00:00:00.000Z',authorId,
    reasons:[{reason:'spam',count:2},{reason:'copyright',count:1}],title:'제목',preview:'본문 미리보기',blindReason:'reports_threshold'});
  assert.equal(comment.state,'deleted','a missing target shows as deleted');assert.equal(comment.preview,null);assert.equal(comment.authorId,null);
  assert.ok(!JSON.stringify(result).includes('신고자 메모')&&!JSON.stringify(result).includes(ids.two),'reporters and their notes never reach the screen');
  assert.deepEqual(result.appeals,[{id:appealId,targetType:'post',targetId:postId,authorId,status:'open',createdAt:'2026-12-02T00:00:00.000Z',purged:true,reason:'다시 봐 주세요'}]);
  assert.equal(result.audit[0].note,'pii');assert.equal(result.audit[0].bodySha256,sha);assert.equal(result.audit[0].after,undefined);
  assert.equal(result.audit[1].note,undefined);assert.equal(result.audit[1].actorId,null);
  assert.deepEqual(result.summary,body.summary);assert.equal(result.generatedAt,body.generatedAt);
  const broken=extra=>{try{readCommunityResponse('queue',200,{...body,...extra});return null;}catch(error){return error.code;}};
  assert.equal(broken({reports:[raw({targetState:'gone'})]}),'COMMUNITY_UNAVAILABLE');
  assert.equal(broken({reports:[raw({targetBody:{html:true}})]}),'COMMUNITY_UNAVAILABLE');
  assert.equal(broken({reports:Array.from({length:301},()=>raw())}),'COMMUNITY_UNAVAILABLE');
  assert.equal(broken({summary:undefined}),'COMMUNITY_UNAVAILABLE','a server without summary is not guessed');
  assert.deepEqual(readCommunityResponse('overdue_summary',200,{ok:true,overdueCount:1,oldestOverdueAt:null,generatedAt:'2026-12-05T00:00:00.123456+00:00',summary:{openReports:2,overdue:1,openAppeals:0,oldestOverdueAt:null}}),{ok:true,op:'overdue_summary',generatedAt:'2026-12-05T00:00:00.123456+00:00',summary:{openReports:2,overdue:1,openAppeals:0,oldestOverdueAt:null}});
  const sanctionId='ffffffff-6666-4fff-8fff-ffffffffffff';
  assert.deepEqual(readCommunityResponse('sanction',200,{ok:true,sanctionId,until:'2026-12-12T00:00:00.000Z'}),{ok:true,op:'sanction',sanctionId,until:'2026-12-12T00:00:00.000Z'});
  assert.deepEqual(readCommunityResponse('sanction',200,{ok:true,sanctionId,until:null}),{ok:true,op:'sanction',sanctionId,until:null});
  for(const op of ['restore','delete','resolve_appeal'])assert.deepEqual(readCommunityResponse(op,200,{ok:true}),{ok:true,op});
  assert.match(readCommunityErrorMessage('resolve_appeal',409,'NOT_ELIGIBLE'),/이미 처리했어요/);
  assert.match(readCommunityErrorMessage('restore',409,'NOT_RESTORABLE'),/되살릴 수 없는/);
});
const readCommunityErrorMessage=(op,status,code)=>{try{readCommunityResponse(op,status,{ok:false,error:{code}});}catch(error){assert.equal(error.code,code);return error.message;}throw Error('no error');};

test('reason labels match the six Supabase report reasons (other included) and screen copy drops interpuncts and dashes',async()=>{
  assert.deepEqual(Object.keys(REPORT_REASONS),['spam','pii','abuse','copyright','illegal','other']);assert.equal(REPORT_REASONS.copyright,'저작권 침해');assert.equal(REPORT_REASONS.other,'기타');
  const screen=await readFile(new URL('public/admin-community.js',here),'utf8'),server=await readFile(new URL('community-moderation.mjs',here),'utf8');
  assert.ok(screen.includes("copyright: '저작권 침해'"));assert.ok(screen.includes("other: '기타'"));
  assert.equal(readCommunityResponse('queue',200,queueBody({reports:[report({reasons:[{reason:'other',count:1}]})]})).reports[0].reasons[0].reason,'other');
  // 문구 검사는 아래 r3 GA3 시험의 렉서(extractJsStrings)와 실제 렌더링 검사가 맡는다.
  for(const source of [screen,server])for(const text of extractJsStrings(source))assert.ok(!/[·—]/.test(text),text);
  if(process.env.SYNK_TALK_DIR){
    const talk=await readFile(join(process.env.SYNK_TALK_DIR,'lib/solio-community-server.js'),'utf8');
    const listed=/const REPORT_REASONS = Object\.freeze\(\[([^\]]+)\]\)/.exec(talk)[1].match(/'([a-z]+)'/g).map(value=>value.slice(1,-1));
    assert.deepEqual(Object.keys(REPORT_REASONS),listed);
  }
});

test('the morning notice helper is pure, never throws and stays silent without a usable summary',()=>{
  const now=Date.parse('2026-12-05T00:00:00Z');
  for(const value of [undefined,null,0,'',[],{},{summary:null},{openReports:1},{openReports:2,overdue:-1,openAppeals:0},{openReports:1,overdue:2,openAppeals:0},{openReports:3,overdue:0,openAppeals:1}])assert.equal(buildCommunityOverdueNotice(value,{now}),null);
  const hostile={get summary(){throw Error('boom');}};assert.equal(buildCommunityOverdueNotice(hostile),null);
  const notice=buildCommunityOverdueNotice({openReports:5,overdue:2,openAppeals:1,oldestOverdueAt:'2026-12-01T00:00:00Z'},{now});
  assert.equal(notice.count,2);assert.equal(notice.level,'danger');assert.equal(notice.kind,'community-overdue');assert.equal(notice.href,'/?tab=admin');
  assert.match(notice.text,/72시간 안에 처리하지 못한 커뮤니티 신고가 2건/);assert.match(notice.text,/4일째/);
  assert.deepEqual(buildCommunityOverdueNotice({summary:{openReports:1,overdue:1,openAppeals:0}},{now}).count,1,'accepts the route result shape too');
  assert.equal(communityNoticeDay('2026-12-04T15:30:00Z'),'2026-12-05','days follow Korean time');
  assert.equal(communityNoticeDay('nope'),null);
});

/* 회사 서버 경로 */

// 브라우저 로그인 갱신 토큰을 내줄지(쉬는 관리자 세션의 아침 점검 시험만 켠다)와 갱신 요청 수.
// rotate=true면 갱신 때 새 접속 토큰(access.two, 같은 SYNK ID)을 내주고, 한 번 갱신한 뒤의 옛 토큰(access.one)은 거절한다(GPT 검수 GA6).
const refreshFixture={issue:false,count:0,rotate:false};
async function fixture(t,central,extra={}){
  const dir=await mkdtemp(join(tmpdir(),'community-moderation-'));let stamp=Date.now();const calls=[];let gate=null;
  const verifier=async value=>{
    if(refreshFixture.rotate){
      if(value===access.one&&refreshFixture.count>0)throw Object.assign(new Error('expired token'),{status:401});
      if(value===access.two)return {synkUserId:ids.one,expiresAt:stamp+3600_000};
    }
    return {synkUserId:value===access.one?ids.one:ids.two,expiresAt:stamp+3600_000};
  };
  const fetcher=async(url,init)=>{
    if(String(url).endsWith('/oauth/token')){
      const refreshing=String(init.body).includes('grant_type=refresh_token');
      if(refreshing)refreshFixture.count++;
      return Response.json({access_token:refreshing&&refreshFixture.rotate?access.two:init.body.includes('second-code')?access.two:access.one,...(refreshFixture.issue?{refresh_token:'synthetic-refresh-'+(refreshFixture.count+1)}:{})});
    }
    const body=JSON.parse(init.body);
    if(body.action==='admin-reauth-claim')return Response.json({ok:true,bound:true,loginAt:new Date(stamp).toISOString()});
    calls.push({url:String(url),init,body});
    if(gate){const current=gate;gate=null;current.enter();await current.released;}
    return central(body,String(url),init);
  };
  const options={dataDir:dir,port:0,allowTestHost:true,schedule:false,synkIdentityConfig:{accountApiUrl:'https://identity.example.test/functions/v1/synk-account',publishableKey:'fixture-public',issuer:'https://identity.example.test',clientId:'messenger-browser'},synkIdentityVerifier:verifier,synkIdentityFetch:fetcher,synkIdentityNow:()=>stamp,clock:()=>new Date(stamp).toISOString(),messengerDriveStorage:{active:async()=>null,status:async()=>({provider:'local'})},...extra};
  const app=createCompanyApp(options),address=await app.start();
  t.after(async()=>{await app.stop();assert.ok(resolve(dir).startsWith(resolve(tmpdir())+sep));await rm(dir,{recursive:true,force:true});});
  const staff=app.store.createUser({name:'회사 크루',email:'staff@example.test',password,role:'member'});
  const admin=app.store.createUser({name:'회사 관리자',email:'admin@example.test',password,role:'admin'});
  app.store.put('settings','workspaceOwner',{userId:admin.id,setAt:new Date(stamp).toISOString(),setBy:'test'});
  const holdNext=()=>{let enter,release;const started=new Promise(r=>{enter=r;}),released=new Promise(r=>{release=r;});gate={enter,released};return {started,release};};
  const client=()=>{const jar=new Map();return {jar,csrf:'',async request(path,{body,token,origin=app.origin,csrf=this.csrf,method=body===undefined?'GET':'POST',headers:extra={}}={}){
    const headers={Cookie:[...jar].map(([key,value])=>key+'='+value).join('; '),...extra};
    if(method==='POST'){headers.Origin=origin;headers['Content-Type']='application/json';if(csrf)headers['X-CSRF-Token']=csrf;}
    if(token)headers.Authorization='Bearer '+token;
    const response=await fetch(`http://127.0.0.1:${address.port}`+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body),redirect:'manual'});
    for(const c of response.headers.getSetCookie()){const [name,value]=c.split(';')[0].split('=');if(value)jar.set(name,value);else jar.delete(name);}
    const data=await response.json().catch(()=>null);if(data?.csrfToken)this.csrf=data.csrfToken;return {status:response.status,data,headers:response.headers};
  },async login(user=staff){return this.request('/api/login',{body:{email:user.email,password}});},
  async link(user=admin,value=access.one){await this.login(user);const begun=await this.request('/api/synk-id/challenge',{body:{action:'link',currentPassword:password,confirm:true}});assert.equal(begun.status,200);return this.request('/api/synk-id/exchange',{token:value,body:{challenge:begun.data.challenge,confirm:true}});},
  async interactive(){const start=await this.request('/api/synk-id/start',{body:{action:'login',expectedAccountId:ids.one,returnTo:'admin'}});assert.equal(start.status,200);const s=new URL(start.data.authorizationUrl).searchParams.get('state');const back=await this.request('/api/synk-id/callback?state='+s+'&code=synthetic-code');assert.equal(back.status,302);assert.equal(back.headers.get('location'),'/?tab=admin&synkConnected=1');assert.equal((await this.request('/api/me')).status,200);}};};
  return {app,staff,admin,calls,client,holdNext,port:address.port,advance:ms=>{stamp+=ms;},set:ms=>{stamp=ms;},get now(){return stamp;}};
}
const okCentral=(body,url)=>{
  if(url.endsWith('/community-admin-takedown-pii'))return Response.json({ok:true,purgedAt:'2026-12-05T01:02:03Z',bodySha256:sha});
  if(body.action==='queue')return Response.json(queueBody());
  if(body.action==='overdue_summary')return Response.json({ok:true,generatedAt:'2026-12-05T00:00:00Z',summary:{openReports:4,overdue:2,openAppeals:1,oldestOverdueAt:'2026-12-01T00:00:00Z'}});
  return Response.json({ok:true});
};

test('the route needs an administrator, CSRF, same origin, a SYNK session and never a launch, demo or query request',async t=>{
  const f=await fixture(t,okCentral);
  const member=f.client();await member.login(f.staff);
  assert.equal((await member.request(route,{body:{op:'queue'}})).status,403);
  const company=f.client();await company.login(f.admin);
  const plain=await company.request(route,{body:{op:'queue'}});assert.equal(plain.status,403);assert.equal(plain.data.code,'SYNK_LOGIN_REQUIRED');
  const launch=f.client();assert.equal((await launch.request('/api/launch',{body:{token:f.app.store.mint('launch',f.admin.id,{},5)}})).status,200);
  const launched=await launch.request(route,{body:{op:'queue'}});assert.equal(launched.status,403);assert.equal(launched.data.code,'SYNK_LOGIN_REQUIRED');
  const c=f.client();assert.equal((await c.link()).status,200);
  assert.equal((await c.request(route,{csrf:'wrong',body:{op:'queue'}})).status,403);
  assert.equal((await c.request(route,{csrf:'',body:{op:'queue'}})).status,403);
  assert.equal((await c.request(route,{origin:'https://other.example.test',body:{op:'queue'}})).status,403);
  assert.equal((await c.request(route+'?op=queue',{body:{op:'queue'}})).status,403);
  assert.equal((await c.request(route,{body:{op:'queue'},headers:{'X-Synk-Demo':'1'}})).status,403);
  assert.equal((await c.request(route)).status,404,'GET does not reach the proxy');
  assert.equal(f.calls.length,0,'nothing reached the operator functions');
  const bad=await c.request(route,{body:{op:'queue',action:'delete'}});assert.equal(bad.status,400);assert.equal(bad.data.code,'COMMUNITY_INVALID_REQUEST');
  const ok=await c.request(route,{body:{op:'queue'}});assert.equal(ok.status,200);
  assert.equal(f.calls.length,1);
  const sent=f.calls[0];
  assert.equal(sent.url,'https://identity.example.test/functions/v1/community-moderate');
  assert.deepEqual(sent.body,{action:'queue'});
  assert.equal(sent.init.method,'POST');assert.equal(sent.init.redirect,'error');assert.ok(sent.init.signal instanceof AbortSignal);
  assert.equal(sent.init.headers.Authorization,'Bearer '+access.one,'the administrator\'s own SYNK ID token');
  assert.equal(sent.init.headers.apikey,'fixture-public','only the publishable key');
  assert.ok(!JSON.stringify(sent.init.headers).includes('service_role'));
  assert.equal(ok.data.reports[0].title,'제목');assert.equal(ok.data.summary.overdue,2);assert.equal(ok.data.notice.count,2);
});

test('writes need a browser SYNK ID login within 15 minutes and proxy each op to its own endpoint without confirmations',async t=>{
  const f=await fixture(t,okCentral),c=f.client();await c.link();
  const restore={op:'restore',targetType:'post',targetId:postId,reason:'신고가 잘못됐어요',expectedState:'blinded',expectedEditedAt:null,confirm:true};
  const early=await c.request(route,{body:restore});assert.equal(early.status,409);assert.equal(early.data.code,'REAUTH_REQUIRED');assert.equal(f.calls.length,0);
  assert.equal((await c.request(route,{body:{op:'overdue_summary'}})).status,200,'reads do not need a recent login');
  await c.interactive();
  const writes=[
    [restore,'community-moderate',{action:'restore',targetType:'post',targetId:postId,reason:'신고가 잘못됐어요',expectedState:'blinded',expectedEditedAt:null}],
    [{op:'delete',targetType:'comment',targetId:commentId,reason:'광고 글이에요',confirm:true},'community-moderate',{action:'delete',targetType:'comment',targetId:commentId,reason:'광고 글이에요'}],
    [{op:'sanction',memberId:authorId,level:'ban_permanent',reason:'광고 반복',confirm:true},'community-moderate',{action:'sanction',memberId:authorId,level:'ban_permanent',reason:'광고 반복'}],
    [{op:'resolve_appeal',appealId,decision:'rejected',confirm:true},'community-moderate',{action:'resolve_appeal',appealId,decision:'rejected'}],
    [{op:'takedown_pii',targetType:'post',targetId:postId,reason:'illegal',expectedEditedAt:'2026-12-04T03:00:00.000Z',confirm:true,acknowledgeIrreversible:true},'community-admin-takedown-pii',{targetType:'post',targetId:postId,reason:'illegal',expectedEditedAt:'2026-12-04T03:00:00.000Z'}],
    [{op:'takedown_pii',targetType:'post',targetId:postId,reason:'pii',expectedEditedAt:null,confirm:true,acknowledgeIrreversible:true},'community-admin-takedown-pii',{targetType:'post',targetId:postId,reason:'pii',expectedEditedAt:null}],
  ];
  for(const [body,endpoint,forwarded]of writes){
    const result=await c.request(route,{body});assert.equal(result.status,200,body.op);assert.equal(result.data.op,body.op);
    const sent=f.calls.at(-1);assert.equal(sent.url,'https://identity.example.test/functions/v1/'+endpoint,body.op);assert.deepEqual(sent.body,forwarded,body.op);
  }
  const rows=f.app.store.all('audit').filter(row=>row.action==='community-moderation');
  assert.equal(rows.length,6);assert.ok(rows.every(row=>row.userId===f.admin.id&&row.result==='ok'));
  const takedowns=rows.filter(row=>row.op==='takedown_pii');assert.ok(takedowns.every(row=>row.bodySha256===sha));assert.deepEqual(takedowns.map(row=>row.takedownReason),['illegal','pii']);
  assert.ok(!JSON.stringify(rows).includes('신고가 잘못됐어요'),'company audit keeps no reason text');
  f.advance(15*60_000+1000);
  assert.equal((await c.request(route,{body:restore})).data.code,'REAUTH_REQUIRED');
});

test('takedown answers with the synchronous receipt; storage failure, malformed receipts and network errors are safe',async t=>{
  let mode='ok';
  const f=await fixture(t,(body,url)=>{
    if(mode==='storage')return Response.json({ok:false,error:{code:'STORAGE'}},{status:500});
    if(mode==='nohash')return Response.json({ok:true,purgedAt:'2026-12-05T01:02:03Z'});
    if(mode==='network')throw new TypeError('fetch failed');
    if(mode==='forbidden')return Response.json({ok:false,error:{code:'NOT_ALLOWED'}},{status:403});
    return okCentral(body,url);
  }),c=f.client();await c.link();await c.interactive();
  const body={op:'takedown_pii',targetType:'comment',targetId:commentId,reason:'secret',expectedEditedAt:null,confirm:true,acknowledgeIrreversible:true};
  const ok=await c.request(route,{body});assert.equal(ok.status,200);assert.deepEqual(ok.data,{ok:true,op:'takedown_pii',purgedAt:'2026-12-05T01:02:03Z',bodySha256:sha});
  mode='storage';const storage=await c.request(route,{body});assert.equal(storage.status,503);assert.equal(storage.data.code,'STORAGE');assert.equal(storage.data.retryable,true);assert.match(storage.data.error,/다시 눌러/);
  mode='nohash';const nohash=await c.request(route,{body});assert.equal(nohash.status,502);assert.equal(nohash.data.code,'COMMUNITY_RESULT_UNCERTAIN');assert.equal(nohash.data.retryable,undefined);assert.match(nohash.data.error,/확인 영수증을 확인하지 못했어요/);
  mode='network';const network=await c.request(route,{body});assert.equal(network.status,503);assert.equal(network.data.code,'COMMUNITY_UNAVAILABLE');
  mode='forbidden';const forbidden=await c.request(route,{body});assert.equal(forbidden.status,403);assert.equal(forbidden.data.code,'COMMUNITY_FORBIDDEN');
  const results=f.app.store.all('audit').filter(row=>row.action==='community-moderation').map(row=>row.result).sort();
  assert.deepEqual(results,['COMMUNITY_FORBIDDEN','COMMUNITY_RESULT_UNCERTAIN','COMMUNITY_UNAVAILABLE','STORAGE','ok']);
  const unackd=await c.request(route,{body:{...body,acknowledgeIrreversible:false}});assert.equal(unackd.status,400);assert.equal(unackd.data.code,'IRREVERSIBLE_CONFIRM_REQUIRED');
});

test('a write the operator applied while the session changed comes back as result unknown and is still recorded',async t=>{
  const f=await fixture(t,okCentral),c=f.client();await c.link();await c.interactive();
  const hold=f.holdNext();
  const pending=c.request(route,{body:{op:'delete',targetType:'post',targetId:postId,reason:'광고 글이에요',confirm:true}});
  await hold.started;
  f.app.store.put('users',f.admin.id,{...f.app.store.get('users',f.admin.id),role:'member'});
  hold.release();
  const result=await pending;
  assert.equal(result.status,503);assert.equal(result.data.code,'COMMUNITY_UNCONFIRMED');assert.equal(result.data.retryable,true);
  const rows=f.app.store.all('audit').filter(row=>row.action==='community-moderation');
  assert.equal(rows.length,1);assert.equal(rows[0].result,'ok','the applied write is recorded once');
});

test('overdue reports raise one owner alert per Korean day and an unreachable operator never breaks existing alerts',async t=>{
  let mode='ok';
  const f=await fixture(t,(body,url)=>{if(mode==='down')throw new TypeError('down');if(mode==='zero')return Response.json({ok:true,generatedAt:'2026-12-05T00:00:00Z',summary:{openReports:1,overdue:0,openAppeals:0}});return okCentral(body,url);}),c=f.client();await c.link();
  const alerts=()=>f.app.store.all('ownerAlerts').filter(row=>row.action==='community-overdue');
  const first=await c.request(route,{body:{op:'overdue_summary'}});assert.equal(first.status,200);assert.equal(first.data.notice.count,2);
  assert.equal(alerts().length,1);assert.match(alerts()[0].text,/72시간 안에 처리하지 못한 커뮤니티 신고가 2건/);
  await c.request(route,{body:{op:'queue'}});await c.request(route,{body:{op:'overdue_summary'}});
  assert.equal(alerts().length,1,'once per day');
  const list=await c.request('/messenger/api/notifications');
  // 메신저 알림 목록의 실제 칸 이름은 items다. 예전 조건부 검사(notifications 칸)는 한 번도 돌지 않았다(GPT 검수 GA5).
  assert.equal(list.status,200);
  assert.ok(Array.isArray(list.data?.items));
  assert.ok(list.data.items.some(row=>row.title==='커뮤니티 신고 72시간 넘음'),'the owner sees the overdue line in the messenger list');
  f.advance(24*3600_000);
  await c.link();
  await c.request(route,{body:{op:'overdue_summary'}});assert.equal(alerts().length,2,'the next morning raises a new line');
  const before=f.app.store.all('ownerAlerts').length;
  mode='down';const down=await c.request(route,{body:{op:'overdue_summary'}});assert.equal(down.status,503);assert.equal(down.data.code,'COMMUNITY_UNAVAILABLE');
  mode='zero';const zero=await c.request(route,{body:{op:'overdue_summary'}});assert.equal(zero.status,200);assert.equal(zero.data.notice,null);
  assert.equal(f.app.store.all('ownerAlerts').length,before,'no alert without overdue reports or without a connection');
});

test('the proxy passes a stale-edit 409 and an already-purged receipt through, and records the repeat in the company audit',async t=>{
  let mode='ok';
  const f=await fixture(t,(body,url)=>{
    if(url.endsWith('/community-admin-takedown-pii')){
      if(mode==='stale')return Response.json({ok:false,error:{code:'STATE_CHANGED'}},{status:409});
      if(mode==='again')return Response.json({ok:true,purgedAt:'2026-12-05T01:02:03Z',bodySha256:sha,alreadyPurged:true});
    }
    if(body.action==='resolve_appeal')return Response.json({ok:true,appealId,status:'accepted',restored:false});
    return okCentral(body,url);
  }),c=f.client();await c.link();await c.interactive();
  const body={op:'takedown_pii',targetType:'post',targetId:postId,reason:'pii',expectedEditedAt:'2026-12-04T03:00:00.000Z',confirm:true,acknowledgeIrreversible:true};
  mode='stale';const stale=await c.request(route,{body});assert.equal(stale.status,409);assert.equal(stale.data.code,'STATE_CHANGED');assert.match(stale.data.error,/새로 불러온/);
  assert.deepEqual(f.calls.at(-1).body,{targetType:'post',targetId:postId,reason:'pii',expectedEditedAt:'2026-12-04T03:00:00.000Z'});
  mode='again';const again=await c.request(route,{body});assert.equal(again.status,200);
  assert.equal(again.data.alreadyPurged,true);assert.equal(again.data.bodySha256,sha);assert.match(again.data.message,/이미 파기된 글이에요/);
  const appealed=await c.request(route,{body:{op:'resolve_appeal',appealId,decision:'accepted',confirm:true}});
  assert.equal(appealed.status,200);assert.equal(appealed.data.restored,false);assert.match(appealed.data.message,/영구 파기된 글이라 본문은 복구되지 않았어요/);
  const rows=f.app.store.all('audit').filter(row=>row.action==='community-moderation');
  assert.deepEqual(rows.map(row=>row.op+':'+row.result),['takedown_pii:STATE_CHANGED','takedown_pii:ok','resolve_appeal:ok']);
  assert.equal(rows[1].alreadyPurged,true);assert.equal(rows[1].bodySha256,sha);assert.equal(rows[2].restored,false);
});

const LONG_BODY='첫 줄 '+'가'.repeat(500)+'\n마지막 줄 010-●●●';
const inspectBody=(extra={})=>({ok:true,
  target:{targetType:'post',id:postId,postId:null,boardSlug:'rules',authorId,state:'blinded',blindReason:'report_pii',title:'<b>제목</b>',body:LONG_BODY,meta:{department:'손님 응대',before:['느림','실수'],after:['빠름'],verified:true,score:3},bodyPurged:false,accepted:false,reportCount:2,
    createdAt:'2026-12-01T00:00:00.000Z',editedAt:null,deletedAt:null,purgeAt:null,internal:'drop'},
  reports:[{id:'eeeeeeee-5555-4eee-8eee-eeeeeeeeeeee',reason:'pii',note:'전화번호가 보여요 <script>',reporterId:ids.two,createdAt:'2026-12-01T01:00:00.000Z',resolvedAt:null,resolvedBy:null,resolution:null}],
  appeals:[{id:appealId,authorId,reason:'다시 봐 주세요',status:'open',createdAt:'2026-12-02T00:00:00.000Z',resolvedAt:null,resolvedBy:null,note:null}],
  audit:[{id:'ffffffff-6666-4fff-8fff-ffffffffffff',actorId:null,action:'auto_blind',before:{state:'visible'},after:{state:'blinded',reason:'신고 2건'},at:'2026-12-01T01:00:00.000Z'}],
  revisions:[],...extra});

test('inspect returns the full body, meta of every allowed kind, report notes, appeals and audit; never reporter ids or raw before/after; malformed shapes are 503',()=>{
  const result=readCommunityResponse('inspect',200,inspectBody());
  assert.equal(result.op,'inspect');
  assert.equal(result.target.body,LONG_BODY,'the full body past 400 characters, newlines kept');
  assert.equal(result.target.title,'<b>제목</b>','markup stays text; the screen escapes it');
  assert.deepEqual(result.target.meta,{department:'손님 응대',before:['느림','실수'],after:['빠름'],verified:true,score:3});
  assert.equal(result.target.internal,undefined);
  assert.equal(result.reports[0].note,'전화번호가 보여요 <script>');assert.equal(result.reports[0].reporterId,undefined,'reporters stay hidden');
  assert.equal(result.appeals[0].reason,'다시 봐 주세요');
  assert.deepEqual(result.audit[0],{id:'ffffffff-6666-4fff-8fff-ffffffffffff',actorId:null,action:'auto_blind',at:'2026-12-01T01:00:00.000Z',note:'신고 2건'});
  assert.equal(result.revisions,undefined);
  const purged=readCommunityResponse('inspect',200,inspectBody({target:{...inspectBody().target,title:null,body:null,meta:null,bodyPurged:true,state:'deleted_by_admin'}}));
  assert.equal(purged.target.body,null);assert.equal(purged.target.bodyPurged,true);
  const broken=body=>{try{readCommunityResponse('inspect',200,body);return null;}catch(error){return error.status+':'+error.code;}};
  assert.equal(broken(inspectBody({target:{...inspectBody().target,bodyPurged:true}})),'503:COMMUNITY_UNAVAILABLE','purged flag must match the body');
  assert.equal(broken(inspectBody({target:{...inspectBody().target,body:'x'.repeat(20001)}})),'503:COMMUNITY_UNAVAILABLE');
  assert.equal(broken(inspectBody({target:{...inspectBody().target,meta:{nested:{a:1}}}})),'503:COMMUNITY_UNAVAILABLE');
  assert.equal(broken(inspectBody({target:{...inspectBody().target,meta:{before:[1,2]}}})),'503:COMMUNITY_UNAVAILABLE');
  assert.equal(broken(inspectBody({reports:[{id:'x',reason:'pii',createdAt:'2026-12-01T00:00:00Z'}]})),'503:COMMUNITY_UNAVAILABLE');
  assert.equal(broken(inspectBody({target:null})),'503:COMMUNITY_UNAVAILABLE');
  assert.deepEqual(readCommunityResponse('dismiss_reports',200,{ok:true,closed:2,resolution:'author_deleted'}),{ok:true,op:'dismiss_reports',closed:2,resolution:'author_deleted'});
  assert.throws(()=>readCommunityResponse('dismiss_reports',409,{ok:false,error:{code:'TAKEDOWN_REQUIRED'}}),error=>error.code==='TAKEDOWN_REQUIRED'&&/즉시 파기/.test(error.message));
});

/* 아침 자동 점검: 관리자가 화면을 열지 않아도 */

// 가장 최근에 지난 한국 시간 hour시(UTC 기준 시각).
const lastKstHour=hour=>{const now=Date.now(),day=Math.floor((now+9*3600_000)/86400_000)*86400_000-9*3600_000;let at=day+hour*3600_000;if(at>now)at-=86400_000;return at;};

test('the morning check reads the overdue summary once a Korean day after 9 with a live admin SYNK session and stays silent otherwise',async t=>{
  let mode='ok';
  const f=await fixture(t,(body,url)=>{if(mode==='down')throw new TypeError('down');return okCentral(body,url);});
  const ten=lastKstHour(10);f.set(ten);
  const alerts=()=>f.app.store.all('ownerAlerts').filter(row=>row.action==='community-overdue');
  assert.deepEqual(await f.app.scanCommunityOverdue(new Date(ten).toISOString()),{skipped:'no-session'},'no admin session and no token: nothing happens');
  assert.equal(f.calls.length,0);
  const member=f.client();await member.login(f.staff);
  const plain=f.client();await plain.login(f.admin);
  assert.deepEqual(await f.app.scanCommunityOverdue(new Date(ten).toISOString()),{skipped:'no-session'},'a company-password admin session has no SYNK token');
  const c=f.client();await c.link();
  assert.deepEqual(await f.app.scanCommunityOverdue(new Date(ten-2*3600_000).toISOString()),{skipped:'before-morning'});
  assert.equal(f.calls.length,0);
  mode='down';assert.deepEqual(await f.app.scanCommunityOverdue(new Date(ten).toISOString()),{skipped:'unavailable'});assert.equal(alerts().length,0);
  mode='ok';const done=await f.app.scanCommunityOverdue(new Date(ten).toISOString());
  assert.equal(done.checked,true);assert.equal(done.notice.count,2);
  assert.deepEqual(f.calls.at(-1).body,{action:'overdue_summary'});assert.equal(f.calls.at(-1).init.headers.Authorization,'Bearer '+access.one,'the admin\'s own token');
  assert.equal(alerts().length,1);assert.match(alerts()[0].text,/72시간 안에 처리하지 못한 커뮤니티 신고가 2건/);
  const calls=f.calls.length;
  assert.deepEqual(await f.app.scanCommunityOverdue(new Date(ten+3600_000).toISOString()),{skipped:'checked'});
  assert.equal(f.calls.length,calls,'once a day');assert.equal(alerts().length,1);
  assert.ok(!f.app.store.all('audit').some(row=>row.action==='community-moderation'),'a read leaves no write audit');
});

test('the morning check falls back to COMMUNITY_OVERDUE_CHECK_TOKEN only for reads and skips quietly when the token is refused',async t=>{
  let refuse=false;
  const f=await fixture(t,(body,url,init)=>{if(refuse)return Response.json({ok:false,error:{code:'NOT_ALLOWED'}},{status:403});return okCentral(body,url);},{communityOverdueCheckToken:'synthetic-overdue-check-token'});
  const ten=lastKstHour(10);f.set(ten);
  refuse=true;assert.deepEqual(await f.app.scanCommunityOverdue(new Date(ten).toISOString()),{skipped:'unavailable'});
  assert.equal(f.app.store.all('ownerAlerts').filter(row=>row.action==='community-overdue').length,0);
  refuse=false;const done=await f.app.scanCommunityOverdue(new Date(ten).toISOString());
  assert.equal(done.checked,true);assert.equal(done.notice.count,2);
  const sent=f.calls.at(-1);
  assert.equal(sent.url,'https://identity.example.test/functions/v1/community-moderate');assert.deepEqual(sent.body,{action:'overdue_summary'});
  assert.equal(sent.init.headers.Authorization,'Bearer synthetic-overdue-check-token');assert.equal(sent.init.headers.apikey,'fixture-public');
  assert.equal(f.app.store.all('ownerAlerts').filter(row=>row.action==='community-overdue').length,1);
});

test('the morning check still runs for an idle admin SYNK session: it re-checks centrally once and renews an expired token with the saved refresh token',async t=>{
  refreshFixture.issue=true;refreshFixture.rotate=true;refreshFixture.count=0;t.after(()=>{refreshFixture.issue=false;refreshFixture.rotate=false;});
  const f=await fixture(t,okCentral);
  const ten=lastKstHour(10);f.set(ten);
  const alerts=()=>f.app.store.all('ownerAlerts').filter(row=>row.action==='community-overdue');
  const c=f.client();await c.link();await c.interactive();
  // 관리자가 화면을 닫고 두 시간 쉬었다: 메모리 확인은 식었고 접속 토큰(1시간)도 만료됐다. 갱신 토큰만 저장돼 있다.
  f.advance(2*3600_000);
  const done=await f.app.scanCommunityOverdue(new Date(f.now).toISOString());
  assert.equal(done.checked,true,'idle session is renewed instead of skipped');assert.equal(done.notice.count,2);
  assert.ok(refreshFixture.count>=1,'the saved refresh token renewed the expired access token once');
  assert.deepEqual(f.calls.at(-1).body,{action:'overdue_summary'});
  assert.equal(f.calls.at(-1).init.headers.Authorization,`Bearer ${access.two}`,'the operator call carries the renewed access token, not the expired one');
  assert.notEqual(f.calls.at(-1).init.headers.Authorization,`Bearer ${access.one}`);
  assert.equal(alerts().length,1);
  assert.ok(!f.app.store.all('audit').some(row=>row.action==='community-moderation'),'still a read only');
});

test('the morning check re-checks an idle (cooled) admin session that needs no renewal and falls back to the check token when the session has ended',async t=>{
  const f=await fixture(t,okCentral,{communityOverdueCheckToken:'synthetic-overdue-check-token'});
  const ten=lastKstHour(10);f.set(ten);
  const c=f.client();await c.link();
  f.advance(10*60_000);
  const done=await f.app.scanCommunityOverdue(new Date(f.now).toISOString());
  assert.equal(done.checked,true);assert.equal(f.calls.at(-1).init.headers.Authorization,'Bearer '+access.one,'the cooled session was re-verified and used');
  // 다음 날: 데스크톱 연결(갱신 토큰 없음)의 접속 토큰이 만료돼 끝난 로그인이다. 세션 대신 점검 토큰으로 읽는다.
  f.advance(24*3600_000);
  const next=await f.app.scanCommunityOverdue(new Date(f.now).toISOString());
  assert.equal(next.checked,true);assert.equal(f.calls.at(-1).init.headers.Authorization,'Bearer synthetic-overdue-check-token');
});

/* 화면 동작: 실제 admin-community.js를 vm 안에서 돌린다(브라우저 대신 최소한의 가짜 전역). */

const plain=value=>JSON.parse(JSON.stringify(value));
async function loadScreen({queue=queueBody(),user={id:'company-admin'},synkUserId=ids.one,reply=null}={}){
  const source=await readFile(new URL('public/admin-community.js',here),'utf8');
  const storage=new Map(),modals=[],notes=[],calls=[],assigned=[],listeners={};
  const sessionStorage={getItem:key=>storage.has(key)?storage.get(key):null,setItem:(key,value)=>storage.set(key,String(value)),removeItem:key=>storage.delete(key)};
  const escape=value=>String(value).replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  const context={console,URL,JSON,Date,Promise,Object,Array,String,Number,Boolean,Set,Map,
    state:{user,synkUserId},adminState:{tab:'community'},sessionStorage,escape,
    adminCanUse:()=>true,adminFormatDateTime:value=>String(value),adminInt:value=>String(value),
    document:{addEventListener(type,fn){(listeners[type]||=[]).push(fn);},querySelector:()=>null},
    modal:(title,subtitle,body)=>modals.push({title,subtitle,body}),closeModal(){},notify:text=>notes.push(text),
    api:async(path,body)=>{calls.push(body);if(reply){const answer=await reply(body);if(answer!==undefined)return answer;}if(body.op==='queue')return readCommunityResponse('queue',200,structuredClone(queue));if(body.op==='overdue_summary')return {ok:true,op:'overdue_summary',generatedAt:queue.generatedAt,summary:queue.summary};if(body.op==='dismiss_reports')return {ok:true,op:body.op,closed:1,resolution:body.expectedState==='visible'?'dismissed':'author_deleted'};return {ok:true,op:body.op};},
    fetch:async path=>({ok:true,json:async()=>path==='/api/synk-id/status'?{reauthNeeded:false}:{authorizationUrl:'https://identity.example.test/authorize?x=1'}}),
    location:{assign:href=>assigned.push(href)}};
  vm.createContext(context);
  vm.runInContext(source+'\n;globalThis.__screen={get community(){return adminCommunity;}};',context);
  return {context,storage,modals,notes,calls,assigned,listeners,get community(){return context.__screen.community;}};
}

test('screen: a visible reported post offers 「신고 기각 (공개 유지)」 and sends dismiss_reports (GA8), and the takedown sends the open edit stamp',async()=>{
  const visible=report({state:'visible',blindedAt:null,reasons:[{reason:'other',count:1}],editedAt:'2026-12-03T00:00:00.000Z'});
  const s=await loadScreen({queue:queueBody({reports:[visible]})});
  await s.context.adminCommunityLoad();
  const markup=s.context.adminCommunityPanelMarkup();
  assert.ok(markup.includes('신고 기각 (공개 유지)'));assert.ok(markup.includes('data-community-action="dismiss"'));assert.ok(!markup.includes('data-community-action="restore"'),'a visible post never offers restore');assert.ok(markup.includes('기타 1'),'the other reason has a label');
  s.context.communityOpen('dismiss','post:'+postId);
  assert.equal(s.community.pending.op,'dismiss_reports');assert.match(s.modals.at(-1).title,/신고 기각/);assert.equal(s.community.pending.values.reason,'문제없음');
  assert.equal(s.context.communityDoneText(s.community.pending,{ok:true,resolution:'dismissed'}),'신고를 기각했어요. 글은 공개된 채로 둬요.');
  assert.deepEqual(plain(s.community.pending.payload),{targetType:'post',targetId:postId,expectedState:'visible',expectedEditedAt:'2026-12-03T00:00:00.000Z'});
  s.context.communityOpen('takedown','post:'+postId);
  assert.deepEqual(plain(s.community.pending.payload),{targetType:'post',targetId:postId,expectedEditedAt:'2026-12-03T00:00:00.000Z'});
  // 대기열이 고친 시각을 주지 않으면 원문 전체 보기로 먼저 읽어 명시적인 null이나 ISO 시각을 채운다. 칸을 빼고 보내는 길은 없다(GA1).
  const blinded=await loadScreen({reply:body=>body.op==='inspect'?readCommunityResponse('inspect',200,inspectBody()):undefined});await blinded.context.adminCommunityLoad();
  blinded.context.communityOpen('takedown','post:'+postId);
  assert.equal(blinded.community.pending.checkingEditedAt,true,'the edit stamp is being checked');
  assert.match(blinded.modals.at(-1).body,/data-community-submit disabled/,'no takedown before the stamp is known');
  await blinded.community.pending.editedAtTask;
  assert.deepEqual(plain(blinded.calls.at(-1)),{op:'inspect',targetType:'post',targetId:postId});
  assert.deepEqual(plain(blinded.community.pending.payload),{targetType:'post',targetId:postId,expectedEditedAt:null},'an unedited target sends an explicit null');
  assert.ok(!blinded.context.adminCommunityPanelMarkup().includes('신고 기각 (공개 유지)'),'a blinded post keeps the restore button instead');
  const done=blinded.community.pending;
  assert.equal(blinded.context.communityDoneText(done,{alreadyPurged:true,bodySha256:sha}),'이미 파기된 글이에요.');
  done.receipt={purgedAt:'2026-12-05T01:02:03Z',bodySha256:sha,alreadyPurged:true};blinded.context.communityRenderConfirm();
  assert.match(blinded.modals.at(-1).body,/이미 파기된 글이에요/);assert.ok(blinded.modals.at(-1).body.includes(sha));
  assert.equal(blinded.context.communityDoneText({op:'resolve_appeal',payload:{decision:'accepted'}},{restored:false}),'이의를 받아들였지만 이미 영구 파기된 글이라 본문은 복구되지 않았어요.');
  assert.equal(blinded.context.communityDoneText({op:'resolve_appeal',payload:{decision:'accepted'}},{restored:true}),'이의를 받아들였어요.');
});

test('screen: going to SYNK ID reauth saves only non-sensitive identifiers, comes back to the same row, and logout clears the saved entry',async()=>{
  const secretTitle='전화번호 010-0000-0000 제목',secretPreview='주소가 적힌 본문 미리보기';
  const s=await loadScreen({queue:queueBody({reports:[report({title:secretTitle,preview:secretPreview})]})});
  await s.context.adminCommunityLoad();
  s.context.communityOpen('delete','post:'+postId);
  s.community.pending.values={reason:'광고 글이에요',level:'warn',note:'',acknowledgeIrreversible:false};
  await s.context.communityReauth(null);
  assert.equal(s.assigned.length,1,'the browser goes to the SYNK ID portal');
  const raw=s.storage.get('synk.admin.community.pending');assert.ok(raw);
  assert.ok(!raw.includes(secretTitle)&&!raw.includes(secretPreview)&&!raw.includes('다시 봐 주세요'),'no customer text in sessionStorage');
  const saved=JSON.parse(raw);
  assert.deepEqual(Object.keys(saved.pending).sort(),['level','note','op','reason','targetId','targetType']);
  assert.ok(Object.keys(saved.pending).every(key=>['op','decision','targetType','targetId','appealId','memberId','expectedState','expectedEditedAt','reason','level','note'].includes(key)));
  assert.equal(saved.pending.reason,'광고 글이에요');
  // 돌아오면(새 페이지) 대기열을 다시 읽어 같은 줄로 확인 창을 연다. 페이지를 처음 띄울 때(회사 사용자 없음)의 초기화는 저장본을 지우지 않는다.
  const back=await loadScreen({queue:queueBody({reports:[report({title:secretTitle,preview:secretPreview})]}),user:null});
  back.storage.set('synk.admin.community.pending',raw);
  back.context.resetAdminCommunity();
  assert.ok(back.storage.has('synk.admin.community.pending'),'boot reset keeps the entry for the returning page');
  back.context.state.user={id:'company-admin'};
  assert.equal(back.context.adminCommunityEnter(),true);
  assert.equal(back.storage.has('synk.admin.community.pending'),false,'read once, then gone');
  await new Promise(resolve=>setTimeout(resolve,10));
  assert.equal(back.community.pending.op,'delete');assert.equal(back.community.pending.row.title,secretTitle,'the text comes from the fresh queue');
  assert.deepEqual(plain(back.community.pending.payload),{targetType:'post',targetId:postId});assert.equal(back.community.pending.values.reason,'광고 글이에요');
  // 로그아웃(회사 사용자가 있는 동안의 초기화)은 남은 저장본을 바로 지운다.
  back.storage.set('synk.admin.community.pending',raw);
  back.context.resetAdminCommunity();
  assert.equal(back.storage.has('synk.admin.community.pending'),false);
  // 다른 계정의 저장본은 열지 않는다.
  const other=await loadScreen({user:{id:'someone-else'}});other.storage.set('synk.admin.community.pending',raw);
  assert.equal(other.context.adminCommunityEnter(),false);assert.equal(other.storage.has('synk.admin.community.pending'),false);
  // 그사이 처리돼 줄이 없으면 확인 창 대신 알린다.
  const gone=await loadScreen({queue:queueBody({reports:[]})});gone.storage.set('synk.admin.community.pending',raw);
  assert.equal(gone.context.adminCommunityEnter(),true);await new Promise(resolve=>setTimeout(resolve,10));
  assert.equal(gone.community.pending,null);assert.match(gone.notes.at(-1),/이미 처리됐어요/);
});

/* 정적 파일과 Docker 허용 목록 */

test('new server and screen files are served, linked from the page and inside the Docker allowlist',async t=>{
  for(const file of ['community-moderation.mjs','public/admin-community.js','public/admin-community.css'])await fileAccess(new URL(file,here));
  const html=await readFile(new URL('public/index.html',here),'utf8');
  assert.ok(html.includes('<script src="/admin-community.js"></script>'));assert.ok(html.includes('<link rel="stylesheet" href="/admin-community.css">'));
  assert.ok(html.indexOf('/admin-community.js')>html.indexOf('/admin-grants.js')&&html.indexOf('/admin-community.js')<html.indexOf('/app.js'));
  const docker=await readFile(new URL('Dockerfile',here),'utf8'),ignore=(await readFile(new URL('Dockerfile.dockerignore',here),'utf8')).split(/\r?\n/);
  const company='docs/마케팅/온라인마케팅지도/engagement/company';
  assert.ok(docker.includes(`COPY ["${company}/*.mjs","/workspace/${company}/"]`),'company *.mjs (community-moderation.mjs) is copied');
  assert.ok(docker.includes(`COPY ["${company}/public","/workspace/${company}/public"]`),'company public (admin-community.*) is copied');
  assert.ok(ignore.includes(`!${company}/*.mjs`));assert.ok(ignore.includes(`!${company}/public/**`));
  assert.ok(ignore.includes(`${company}/*.test.mjs`),'tests stay out of the image');
  const f=await fixture(t,okCentral);
  for(const [path,type]of [['/admin-community.js','text/javascript'],['/admin-community.css','text/css']]){
    const response=await fetch(`http://127.0.0.1:${f.port}${path}`);
    assert.equal(response.status,200,path);assert.match(response.headers.get('content-type'),new RegExp(type));
  }
});

test('the screen escapes customer text, keeps the irreversible check and shows the takedown receipt',async()=>{
  const source=await readFile(new URL('public/admin-community.js',here),'utf8');
  assert.ok(!/innerHTML\s*=\s*[^;]*row\.(title|preview|reason)/.test(source),'customer text never goes straight into innerHTML');
  for(const field of ['row.title','row.preview','row.reason','row.blindReason','row.note'])assert.ok(source.includes(`escape(${field}`),field+' is escaped');
  assert.ok(source.includes('acknowledgeIrreversible'));assert.ok(source.includes('bodySha256'));
  assert.ok(source.includes("op: 'overdue_summary'")&&source.includes("op: 'queue'"));
  for(const op of ['restore','delete','takedown_pii','sanction','resolve_appeal'])assert.ok(source.includes(`'${op}'`),op);
  const workspace=await readFile(new URL('public/admin-workspace.js',here),'utf8');
  assert.ok(workspace.includes('data-admin-tab="community"'));assert.ok(workspace.includes('data-community-alert'));
});

/* 실연동: SYNK_TALK_DIR가 있으면 실제 SYNK-talk Edge 함수(createCommunityService) + PGlite 저장층을 회사 서버 프록시 뒤에 붙인다. */

const talkDir=process.env.SYNK_TALK_DIR;
// 상태를 들고 있는 community-moderate v3 모의 백엔드(r4 GA3). SYNK_TALK_DIR이 없는 CI와 리눅스 컨테이너에서도 서버 판 확인(expectedState, expectedEditedAt)의
// 409 STATE_CHANGED 거절부터 정상 처리까지 회사 프록시를 거친 종단간 흐름이 빠지지 않고 돈다. 시각 비교는 화면과 같은 나노초 기준(communityIsoNanos)을 쓴다.
function communityBackend(nanosOf){
  const base=Date.parse('2026-12-05T00:00:00Z'),old='2026-12-01T00:00:00Z',recent='2026-12-04T12:00:00Z';
  let tickNo=0,auditNo=0;
  const now=()=>`2026-12-05T00:00:00.${String(100000+(++tickNo)).padStart(6,'0')}Z`;
  const same=(a,b)=>a===b||(a!==null&&b!==null&&nanosOf(a)!==null&&nanosOf(a)===nanosOf(b));
  const ids={blinded:crypto.randomUUID(),falsely:crypto.randomUUID(),authorDeleted:crypto.randomUUID(),comment:crypto.randomUUID(),appealed:crypto.randomUUID(),appeal:crypto.randomUUID(),author:crypto.randomUUID(),other:crypto.randomUUID()};
  const targets=new Map();
  const add=(targetType,id,extra)=>targets.set(targetType+':'+id,{targetType,id,postId:null,editedAt:null,blindReason:null,purge:null,createdAt:'2026-11-30T00:00:00Z',reports:[],...extra});
  const report=(reason,createdAt)=>({id:crypto.randomUUID(),reason,createdAt,resolvedAt:null,resolution:null});
  add('post',ids.blinded,{state:'blinded',authorId:ids.author,title:'신고가 쌓인 글',body:'신고가 쌓인 글 본문',blindReason:'reports_threshold',reports:[report('spam',old),report('abuse',recent),report('copyright',recent)]});
  add('post',ids.falsely,{state:'visible',authorId:ids.other,title:'허위 신고를 받은 글',body:'허위 신고를 받은 글 본문',editedAt:'2026-12-02T03:04:05.123456Z',reports:[report('other',old)]});
  add('post',ids.authorDeleted,{state:'deleted',authorId:ids.other,title:null,body:null,reports:[report('spam',recent)]});
  add('comment',ids.comment,{state:'visible',authorId:ids.author,postId:ids.falsely,title:null,body:'개인정보가 섞인 댓글 010-0000-0000',reports:[report('pii',recent)]});
  add('post',ids.appealed,{state:'deleted_by_admin',authorId:ids.author,title:'운영자가 지운 글',body:'운영자가 지운 글 본문'});
  const appeals=[{id:ids.appeal,targetType:'post',targetId:ids.appealed,authorId:ids.author,status:'open',createdAt:recent,resolvedAt:null,reason:'다시 봐 주세요'}];
  const audit=[];
  const record=(action,t,after)=>audit.push({id:String(++auditNo),actorId:null,action,target:t.targetType+':'+t.id.slice(0,8),at:now(),before:null,after});
  const open=t=>t.reports.filter(r=>!r.resolvedAt);
  const close=(t,resolution)=>{let n=0;for(const r of open(t)){r.resolvedAt=now();r.resolution=resolution;n++;}return n;};
  const summary=()=>{
    const rows=[...targets.values()].flatMap(open),overdue=rows.filter(r=>Date.parse(r.createdAt)<=base-72*3600_000);
    const oldest=overdue.map(r=>r.createdAt).sort()[0]??null;
    return {openReports:rows.length,overdue:overdue.length,openAppeals:appeals.filter(a=>a.status==='open').length,oldestOverdueAt:oldest};
  };
  const fail=(status,code)=>Response.json({ok:false,error:{code}},{status});
  const find=body=>targets.get(body.targetType+':'+body.targetId);
  const sha256=text=>crypto.createHash('sha256').update(text,'utf8').digest('hex');
  const handle=(body,url,init)=>{
    if(init.headers.Authorization!=='Bearer '+access.one)return fail(403,'NOT_ALLOWED');
    if(url.endsWith('/community-admin-takedown-pii')){
      const t=find(body);if(!t)return fail(404,'NOT_FOUND');
      if(t.purge)return Response.json({ok:true,...t.purge,alreadyPurged:true});
      if(!same(t.editedAt,body.expectedEditedAt))return fail(409,'STATE_CHANGED');
      t.purge={purgedAt:now(),bodySha256:sha256(t.body)};t.body=null;t.state='deleted_by_admin';close(t,'taken_down');record('takedown',t,{reason:body.reason,body_sha256:t.purge.bodySha256});
      return Response.json({ok:true,...t.purge,alreadyPurged:false});
    }
    switch(body.action){
      case 'queue':{
        const reports=[...targets.values()].flatMap(t=>open(t).map(r=>({targetType:t.targetType,targetId:t.id,targetState:t.state,targetAuthorId:t.authorId,targetReportCount:t.reports.length,targetEditedAt:t.editedAt,targetTitle:t.title,targetBody:t.body,targetBlindReason:t.blindReason,reason:r.reason,createdAt:r.createdAt,reporterId:crypto.randomUUID()})));
        const rawAppeals=appeals.filter(a=>a.status==='open').map(a=>({id:a.id,targetType:a.targetType,targetId:a.targetId,authorId:a.authorId,status:a.status,createdAt:a.createdAt,bodyPurged:!!targets.get(a.targetType+':'+a.targetId)?.purge,reason:a.reason}));
        return Response.json({ok:true,generatedAt:now(),summary:summary(),reports,appeals:rawAppeals,audit});
      }
      case 'overdue_summary':return Response.json({ok:true,generatedAt:now(),summary:summary()});
      case 'inspect':{
        const t=find(body);if(!t)return fail(404,'NOT_FOUND');
        return Response.json({ok:true,target:{targetType:t.targetType,id:t.id,postId:t.postId,authorId:t.authorId,state:t.state,blindReason:t.blindReason,bodyPurged:t.body===null,reportCount:t.reports.length,createdAt:t.createdAt,editedAt:t.editedAt,title:t.title,body:t.body,meta:null},
          reports:t.reports.map(r=>({id:r.id,reason:r.reason,createdAt:r.createdAt,resolvedAt:r.resolvedAt,resolution:r.resolution,note:null})),appeals:[],audit:audit.filter(a=>a.target===t.targetType+':'+t.id.slice(0,8))});
      }
      case 'restore':{
        const t=find(body);if(!t)return fail(404,'NOT_FOUND');
        if(t.state!==body.expectedState||!same(t.editedAt,body.expectedEditedAt))return fail(409,'STATE_CHANGED');
        if(t.purge)return fail(409,'NOT_RESTORABLE');
        t.state='visible';close(t,'restored');record('restore',t,{reason:body.reason});return Response.json({ok:true});
      }
      case 'dismiss_reports':{
        const t=find(body);if(!t)return fail(404,'NOT_FOUND');
        if(t.state!==body.expectedState||!same(t.editedAt,body.expectedEditedAt))return fail(409,'STATE_CHANGED');
        if(t.state==='deleted'&&open(t).some(r=>r.reason==='pii'||r.reason==='illegal'))return fail(409,'TAKEDOWN_REQUIRED');
        const resolution=t.state==='visible'?'dismissed':'author_deleted';
        const closed=close(t,resolution);record('dismiss_reports',t,{reason:body.reason});return Response.json({ok:true,closed,resolution});
      }
      case 'sanction':return Response.json({ok:true,sanctionId:crypto.randomUUID(),memberId:body.memberId,level:body.level,until:'2026-12-12T00:00:00Z'});
      case 'resolve_appeal':{
        const a=appeals.find(item=>item.id===body.appealId);if(!a)return fail(404,'NOT_FOUND');
        if(a.status!=='open')return fail(409,'NOT_ELIGIBLE');
        a.status=body.decision;a.resolvedAt=now();
        const t=targets.get(a.targetType+':'+a.targetId),restored=body.decision==='accepted'&&!t.purge;if(restored)t.state='visible';
        return Response.json({ok:true,appealId:a.id,status:a.status,restored});
      }
      default:return fail(400,'VALUE');
    }
  };
  return {ids,targets,handle,state:key=>targets.get(key)};
}

// 항상 등록되고 항상 도는 종단간 계약 시험이다(건너뜀 0건). 모의 백엔드 흐름을 끝까지 본 뒤, SYNK_TALK_DIR이 있으면 같은 시험 안에서 실제 SYNK-talk 함수 연동도 본다(r4 GA3).
test('end to end: the company proxy drives a stateful community-moderate v3 backend from queue to resolve_appeal with state and edit-stamp checks, and the real SYNK-talk functions when SYNK_TALK_DIR is set',async t=>{
  {
    const nanosOf=(await loadScreen()).context.communityIsoNanos;
    const mock=communityBackend(nanosOf),{ids:m}=mock;
    const forwarded=[];
    const f=await fixture(t,(body,url,init)=>{forwarded.push(new URL(url).pathname.split('/').pop()+':'+(body.action||'takedown'));return mock.handle(body,url,init);}),c=f.client();await c.link();await c.interactive();
    const send=async body=>{const r=await c.request(route,{body});assert.equal(r.status,200,body.op+' '+JSON.stringify(r.data));assert.equal(r.data.ok,true);assert.equal(r.data.op,body.op);return r.data;};
    const refuse=async(body,code)=>{const r=await c.request(route,{body});assert.equal(r.status,409,body.op+' '+JSON.stringify(r.data));assert.equal(r.data.code,code);return r.data;};

    const queue=await send({op:'queue'});
    assert.deepEqual(queue.summary,{openReports:6,overdue:2,openAppeals:1,oldestOverdueAt:'2026-12-01T00:00:00Z'});
    assert.equal(queue.reports.length,4);assert.equal(queue.notice.count,2);
    const row=id=>queue.reports.find(item=>item.targetId===id);
    assert.equal(row(m.blinded).state,'blinded');assert.equal(row(m.blinded).reportCount,3);assert.equal(row(m.blinded).editedAt,null);
    assert.equal(row(m.falsely).editedAt,'2026-12-02T03:04:05.123456Z');assert.equal(row(m.comment).targetType,'comment');
    assert.ok(!JSON.stringify(queue).includes('reporterId'),'reporters stay on the community side');
    assert.deepEqual(queue.appeals.map(item=>[item.id,item.purged,item.status]),[[m.appeal,false,'open']]);

    // 별도 요약은 대기열보다 마이크로초 단위로 늦게 집계된다. 밀리초(Date.parse)로는 같지만 나노초로는 요약이 더 늦다(r4 GA5).
    const summary=await send({op:'overdue_summary'});
    assert.deepEqual(summary.summary,queue.summary);assert.equal(summary.notice.count,2);
    assert.equal(Date.parse(summary.generatedAt),Date.parse(queue.generatedAt));
    assert.ok(nanosOf(summary.generatedAt)>nanosOf(queue.generatedAt),'the later aggregation is later in nanoseconds');

    const inspected=await send({op:'inspect',targetType:'post',targetId:m.blinded});
    assert.equal(inspected.target.state,'blinded');assert.equal(inspected.target.body,'신고가 쌓인 글 본문');assert.equal(inspected.reports.length,3);

    // 되살리기: 상태나 고친 시각이 화면이 본 값과 다르면 409 STATE_CHANGED로 막고 아무것도 바꾸지 않는다.
    const restore={op:'restore',targetType:'post',targetId:m.blinded,reason:'신고 내용과 맞지 않아요',expectedState:'blinded',expectedEditedAt:inspected.target.editedAt??null,confirm:true};
    await refuse({...restore,expectedState:'deleted_by_admin'},'STATE_CHANGED');
    await refuse({...restore,expectedEditedAt:'2026-01-01T00:00:00.000Z'},'STATE_CHANGED');
    assert.equal(mock.state('post:'+m.blinded).state,'blinded');
    assert.deepEqual(await send(restore),{ok:true,op:'restore'});
    assert.equal(mock.state('post:'+m.blinded).state,'visible');

    // 신고 기각: 틀린 상태, 마이크로초만 다른 고친 시각은 막고, 같은 순간을 다른 시간대로 적은 값은 받는다.
    const dismiss={op:'dismiss_reports',targetType:'post',targetId:m.falsely,reason:'문제없음',expectedState:'visible',expectedEditedAt:'2026-12-02T03:04:05.123456Z',confirm:true};
    await refuse({...dismiss,expectedState:'deleted'},'STATE_CHANGED');
    await refuse({...dismiss,expectedEditedAt:'2026-12-02T03:04:05.123900Z'},'STATE_CHANGED');
    assert.equal((await send({op:'overdue_summary'})).summary.overdue,1,'nothing was closed');
    assert.deepEqual(await send({...dismiss,expectedEditedAt:'2026-12-02T12:04:05.123456+09:00'}),{ok:true,op:'dismiss_reports',closed:1,resolution:'dismissed'});
    assert.equal(mock.state('post:'+m.falsely).state,'visible');
    // 작성자가 지운 글의 남은 신고는 작성자 삭제로 닫힌다.
    assert.deepEqual(await send({op:'dismiss_reports',targetType:'post',targetId:m.authorDeleted,reason:'작성자가 지웠어요',expectedState:'deleted',expectedEditedAt:null,confirm:true}),{ok:true,op:'dismiss_reports',closed:1,resolution:'author_deleted'});

    const commentBody=mock.state('comment:'+m.comment).body;
    const takedown={op:'takedown_pii',targetType:'comment',targetId:m.comment,reason:'pii',expectedEditedAt:null,confirm:true,acknowledgeIrreversible:true};
    const receipt=await send(takedown);
    assert.equal(receipt.bodySha256,crypto.createHash('sha256').update(commentBody,'utf8').digest('hex'));assert.equal(receipt.alreadyPurged,false);
    assert.equal(mock.state('comment:'+m.comment).body,null);
    const repeat=await send(takedown);
    assert.deepEqual({sha:repeat.bodySha256,at:repeat.purgedAt,already:repeat.alreadyPurged},{sha:receipt.bodySha256,at:receipt.purgedAt,already:true});
    assert.match(repeat.message,/이미 파기된 글이에요/);

    const sanction=await send({op:'sanction',memberId:m.author,level:'suspend_7d',reason:'광고를 거듭 올렸어요',confirm:true});
    assert.match(sanction.sanctionId,/^[0-9a-f-]{36}$/);assert.equal(sanction.level,'suspend_7d');

    assert.deepEqual(await send({op:'resolve_appeal',appealId:m.appeal,decision:'accepted',note:'다시 보니 괜찮아요',confirm:true}),{ok:true,op:'resolve_appeal',appealId:m.appeal,status:'accepted',restored:true});
    assert.equal(mock.state('post:'+m.appealed).state,'visible');
    await refuse({op:'resolve_appeal',appealId:m.appeal,decision:'rejected',confirm:true},'NOT_ELIGIBLE');

    const done=await send({op:'overdue_summary'});
    assert.deepEqual(done.summary,{openReports:0,overdue:0,openAppeals:0,oldestOverdueAt:null});assert.equal(done.notice,null);
    const after=await send({op:'queue'});
    assert.equal(after.reports.length,0);assert.equal(after.appeals.length,0);
    assert.equal(after.audit.find(item=>item.action==='takedown').bodySha256,receipt.bodySha256);
    assert.ok(after.audit.every(item=>item.before===undefined&&item.after===undefined));

    assert.deepEqual(forwarded,['community-moderate:queue','community-moderate:overdue_summary','community-moderate:inspect',
      'community-moderate:restore','community-moderate:restore','community-moderate:restore',
      'community-moderate:dismiss_reports','community-moderate:dismiss_reports','community-moderate:overdue_summary','community-moderate:dismiss_reports','community-moderate:dismiss_reports',
      'community-admin-takedown-pii:takedown','community-admin-takedown-pii:takedown','community-moderate:sanction','community-moderate:resolve_appeal','community-moderate:resolve_appeal',
      'community-moderate:overdue_summary','community-moderate:queue']);
    const companyAudit=f.app.store.all('audit').filter(item=>item.action==='community-moderation');
    assert.deepEqual(companyAudit.map(item=>item.op+':'+item.result),['restore:STATE_CHANGED','restore:STATE_CHANGED','restore:ok','dismiss_reports:STATE_CHANGED','dismiss_reports:STATE_CHANGED','dismiss_reports:ok','dismiss_reports:ok',
      'takedown_pii:ok','takedown_pii:ok','sanction:ok','resolve_appeal:ok','resolve_appeal:NOT_ELIGIBLE']);
  }
  // 실제 SYNK-talk 함수 연동(SYNK_TALK_DIR이 있는 로컬 환경). 없으면 위 모의 흐름만으로 같은 계약을 본다.
  if(talkDir){
    const fixturePath=join(talkDir,'tests/lib/solio-community-fixture.js');
    const {createCommunityFixture}=createRequire(fixturePath)(fixturePath);
    const live=await createCommunityFixture();
    t.after(()=>live.close());
    const operator=await live.member({name:'운영자'});await live.grantAdmin(operator.id,'admin.community-moderate');
    // 회원 명부 열람권이나 작업 공간 권한 관리 권한만 있는 계정은 커뮤니티 운영자가 아니다.
    const directoryOnly=await live.member({name:'명부 관리자'});await live.grantAdmin(directoryOnly.id,'admin.member-directory');await live.grantAdmin(directoryOnly.id,'admin.workspace-grants');
    // 회사 관리자의 SYNK ID 토큰(access.one)이 Supabase에서는 운영 권한이 있는 이 계정으로 확인된다. 회사 서버를 거친 토큰이라 messenger 제품이다.
    const operatorIdentity=live.tokens.get(operator.token);operatorIdentity.product='messenger';
    live.tokens.set(access.one,operatorIdentity);
    // 재확인 표(운영 DB에는 20261121120000 조각이 만든다)를 이 시험 DB에도 만든다. 있으면 messenger 쓰기는 15분 안의 재확인 claim이 있어야 한다.
    const reauthTables=(await live.db.query("select to_regclass('engine.synk_admin_reauth_claims') is not null as present")).rows[0].present;
    if(!reauthTables)await live.db.exec(`create table engine.synk_admin_reauth_marks(mark_id bigint primary key, auth_user_id uuid not null, login_at timestamptz not null);
      create table engine.synk_admin_reauth_claims(mark_id bigint primary key references engine.synk_admin_reauth_marks(mark_id), claimed_session_id uuid not null unique,
        session_created_at timestamptz not null default clock_timestamp(), claimed_at timestamptz not null default clock_timestamp());`);
    const author=await live.member({name:'작성자'}),reporters=[await live.member({name:'신고1'}),await live.member({name:'신고2'}),await live.member({name:'신고3'})];
    const write=async(m,name,body)=>{const r=await m.call(name,body);assert.equal(r.status,200,name+' '+JSON.stringify(r));return r;};
    // 글에 섞는 표식에는 숫자를 넣지 않는다. 무작위 번호에 숫자가 열 개쯤 이어지면 서버가 전화번호로 보고 가려서, 원문과 견주는 줄이 어쩌다 깨졌다.
    const mark=()=>crypto.randomUUID().replace(/\d/g,digit=>'ghijklmnop'[digit]);
    const makePost=async title=>{const r=await write(author,'community-post',{board:'cases',title,body:title+' 본문 '+mark()});await live.age('post',r.id,'2 minutes');return r.id;};
    const blindedPost=await makePost('신고가 쌓일 글'),keptPost=await makePost('댓글이 달릴 글'),deletedPost=await makePost('지워질 글');
    const commentBody='개인정보가 섞인 댓글 '+mark();
    const comment=(await write(author,'community-comment',{postId:keptPost,body:commentBody})).id;
    for(const [i,reason]of ['spam','abuse','copyright'].entries())await write(reporters[i],'community-report',{targetType:'post',targetId:blindedPost,reason});
    await write(reporters[0],'community-report',{targetType:'comment',targetId:comment,reason:'pii'});
    await write(reporters[1],'community-report',{targetType:'post',targetId:deletedPost,reason:'illegal'});
    const oldest=(await live.db.query("select id from engine.community_reports where target_id=$1 and reason='spam'",[blindedPost])).rows[0].id;
    await live.db.query("update engine.community_reports set created_at=created_at-interval '73 hours' where id=$1",[oldest]);

    const forwarded=[];
    const f=await fixture(t,async(body,url,init)=>{
      const name=new URL(url).pathname.split('/').pop(),token=/^Bearer (\S+)$/.exec(init.headers.Authorization)?.[1];
      forwarded.push(name+':'+(body.action||'takedown'));
      // live.call은 HTTP 상태를 status 칸에 싣는데, resolve_appeal 응답에도 status('accepted' · 'rejected') 칸이 있어 덮어쓴다. 숫자가 아니면 그 칸은 응답 본문이고 HTTP는 200이다.
      const {status,...data}=await live.call(name,{token,body});
      if(typeof status!=='number'){data.status=status;return Response.json(data,{status:200});}
      return Response.json(data,{status});
    }),c=f.client();await c.link();await c.interactive();
    const send=async body=>{const r=await c.request(route,{body});assert.equal(r.status,200,body.op+' '+JSON.stringify(r.data));assert.equal(r.data.ok,true);assert.equal(r.data.op,body.op);return r.data;};

    // queue: 신고 줄이 대상마다 한 줄로 묶이고 신고자는 화면에 오지 않는다.
    const queue=await send({op:'queue'});
    assert.deepEqual(queue.summary,{openReports:5,overdue:1,openAppeals:0,oldestOverdueAt:queue.summary.oldestOverdueAt});
    assert.ok(Date.parse(queue.summary.oldestOverdueAt)<=f.now-72*3600_000||Date.parse(queue.summary.oldestOverdueAt)<=Date.now()-72*3600_000);
    assert.ok(Date.parse(queue.generatedAt)>0);
    assert.equal(queue.reports.length,3);
    const row=id=>queue.reports.find(item=>item.targetId===id);
    assert.equal(row(blindedPost).state,'blinded');assert.equal(row(blindedPost).reportCount,3);assert.equal(row(blindedPost).blindReason,'reports_threshold');
    assert.deepEqual(row(blindedPost).reasons.map(item=>item.reason).sort(),['abuse','copyright','spam']);
    assert.equal(row(blindedPost).title,'신고가 쌓일 글');assert.equal(row(blindedPost).authorId,author.id);
    assert.equal(row(comment).targetType,'comment');assert.equal(row(comment).preview,commentBody);assert.equal(row(comment).state,'visible');
    assert.ok(!JSON.stringify(queue).includes(reporters[0].id),'reporters stay on the Supabase side');
    assert.equal(queue.notice.count,1);

    const summary=await send({op:'overdue_summary'});
    assert.deepEqual(summary.summary,queue.summary);assert.equal(summary.notice.count,1);
    // v3 요약도 DB 시각(clock_timestamp) 기반 generatedAt을 시간대가 붙은 ISO로 준다(r3 GA1).
    assert.match(summary.generatedAt,/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2})$/);
    assert.ok(Date.parse(summary.generatedAt)>=Date.parse(queue.generatedAt),'the later read is not aggregated earlier');

    // 명부 열람권 · 작업 공간 권한만 있는 SYNK ID는 회사 프록시를 거쳐도 403이다(읽기도 막힌다).
    live.tokens.set(access.one,live.tokens.get(directoryOnly.token));
    const refused=await c.request(route,{body:{op:'queue'}});assert.equal(refused.status,403);assert.equal(refused.data.code,'COMMUNITY_FORBIDDEN');
    assert.equal((await live.call('community-moderate',{token:directoryOnly.token,body:{action:'queue'}})).status,403);
    live.tokens.set(access.one,operatorIdentity);
    // 회사 쪽 15분 재로그인은 했어도 Supabase 재확인 claim이 이 세션에 묶이지 않았으면 쓰기는 409 REAUTH_REQUIRED다(아무것도 바뀌지 않는다).
    const blindedEditedAt=row(blindedPost).editedAt??null;
    const unclaimed=await c.request(route,{body:{op:'restore',targetType:'post',targetId:blindedPost,reason:'신고 내용과 맞지 않아요',expectedState:'blinded',expectedEditedAt:blindedEditedAt,confirm:true}});
    assert.equal(unclaimed.status,409);assert.equal(unclaimed.data.code,'REAUTH_REQUIRED');
    assert.equal((await live.db.query('select state from engine.community_posts where id=$1',[blindedPost])).rows[0].state,'blinded');
    await live.db.query("insert into engine.synk_admin_reauth_marks(mark_id,auth_user_id,login_at) values(9001,$1,clock_timestamp()-interval '1 minute')",[operator.authId]).catch(async()=>{
      // 운영 조각의 표면 칸이 더 많다. 그 꼴에 맞춰 합성 값을 채운다.
      await live.db.query(`insert into engine.synk_admin_reauth_marks(mark_id,auth_user_id,synk_user_id,browser_session_id,oauth_client_id,authorization_id,code_hash,code_challenge,login_at,approved_at)
        overriding system value values(9001,$1,$2,gen_random_uuid(),gen_random_uuid(),'synthetic',$3,$4,clock_timestamp()-interval '1 minute',clock_timestamp()-interval '1 minute')`,[operator.authId,operator.id,'b'.repeat(64),'c'.repeat(43)]);
    });
    await live.db.query('insert into engine.synk_admin_reauth_claims(mark_id,claimed_session_id) values(9001,$1)',[operatorIdentity.sessionId]);

    const state=async(table,id)=>(await live.db.query(`select state, body from engine.community_${table} where id=$1`,[id])).rows[0];
    // 창을 열 때의 상태(expectedState)가 지금과 다르면 커뮤니티 서버가 409 STATE_CHANGED로 막고 아무것도 바꾸지 않는다(r3 GA2, GA5).
    const staleRestore=await c.request(route,{body:{op:'restore',targetType:'post',targetId:blindedPost,reason:'신고 내용과 맞지 않아요',expectedState:'deleted_by_admin',expectedEditedAt:blindedEditedAt,confirm:true}});
    assert.equal(staleRestore.status,409);assert.equal(staleRestore.data.code,'STATE_CHANGED');
    assert.equal((await state('posts',blindedPost)).state,'blinded');
    assert.deepEqual(await send({op:'restore',targetType:'post',targetId:blindedPost,reason:'신고 내용과 맞지 않아요',expectedState:'blinded',expectedEditedAt:blindedEditedAt,confirm:true}),{ok:true,op:'restore'});
    assert.equal((await state('posts',blindedPost)).state,'visible');
    assert.deepEqual(await send({op:'delete',targetType:'post',targetId:deletedPost,reason:'위험한 안내가 있어요',confirm:true}),{ok:true,op:'delete'});
    assert.equal((await state('posts',deletedPost)).state,'deleted_by_admin');

    const receipt=await send({op:'takedown_pii',targetType:'comment',targetId:comment,reason:'pii',expectedEditedAt:null,confirm:true,acknowledgeIrreversible:true});
    assert.equal(receipt.bodySha256,crypto.createHash('sha256').update(commentBody,'utf8').digest('hex'));assert.ok(Date.parse(receipt.purgedAt)>0);
    assert.deepEqual(await state('comments',comment),{state:'deleted_by_admin',body:null});
    // 같은 건을 다시 누르면(중복 클릭) 처음 파기의 해시와 시각을 그대로 돌려준다.
    const repeat=await send({op:'takedown_pii',targetType:'comment',targetId:comment,reason:'pii',expectedEditedAt:null,confirm:true,acknowledgeIrreversible:true});
    assert.equal(receipt.alreadyPurged,false);assert.equal(receipt.message,undefined);
    assert.deepEqual({sha:repeat.bodySha256,at:repeat.purgedAt,already:repeat.alreadyPurged},{sha:receipt.bodySha256,at:receipt.purgedAt,already:true});
    assert.match(repeat.message,/이미 파기된 글이에요/);
    assert.equal((await live.db.query("select count(*)::int n from engine.community_audit where action='takedown' and target=$1",['comment:'+comment])).rows[0].n,1,'the canonical audit keeps one takedown');
    // 그사이 고친 글은 화면이 본 판(expectedEditedAt)과 달라 파기하지 않는다.
    const editedPost=await makePost('고쳐질 글');
    const edited=await write(author,'community-edit-post',{postId:editedPost,title:'고친 제목',body:'고친 본문 '+mark()});
    const stale=await c.request(route,{body:{op:'takedown_pii',targetType:'post',targetId:editedPost,reason:'secret',expectedEditedAt:null,confirm:true,acknowledgeIrreversible:true}});
    assert.equal(stale.status,409);assert.equal(stale.data.code,'STATE_CHANGED');assert.match(stale.data.error,/새로 불러온/);
    assert.notEqual((await state('posts',editedPost)).body,null);
    assert.ok(Date.parse(edited.editedAt)>0);

    const sanction=await send({op:'sanction',memberId:author.id,level:'suspend_7d',reason:'광고를 거듭 올렸어요',confirm:true});
    assert.match(sanction.sanctionId,/^[0-9a-f-]{36}$/);assert.ok(Date.parse(sanction.until)>Date.now()+6*86400_000);
    assert.deepEqual(Object.keys(sanction).sort(),['ok','op','sanctionId','until']);

    const appealed=await write(author,'community-appeal',{targetType:'post',targetId:deletedPost,reason:'위험한 내용이 아니에요'});
    const withAppeal=await send({op:'queue'});
    assert.equal(withAppeal.summary.openAppeals,1);assert.equal(withAppeal.summary.openReports,0);assert.equal(withAppeal.reports.length,0);
    assert.deepEqual(withAppeal.appeals.map(item=>[item.id,item.purged,item.status]),[[appealed.appealId,false,'open']]);
    const takedownAudit=withAppeal.audit.find(item=>item.action==='takedown');
    assert.equal(takedownAudit.bodySha256,receipt.bodySha256);assert.equal(takedownAudit.note,'pii');
    assert.equal(withAppeal.audit.find(item=>item.action==='restore').note,'신고 내용과 맞지 않아요');
    assert.ok(withAppeal.audit.every(item=>item.before===undefined&&item.after===undefined));

    assert.deepEqual(await send({op:'resolve_appeal',appealId:appealed.appealId,decision:'accepted',note:'다시 보니 괜찮아요',confirm:true}),{ok:true,op:'resolve_appeal',appealId:appealed.appealId,status:'accepted',restored:true});
    assert.equal((await state('posts',deletedPost)).state,'visible');
    const again=await c.request(route,{body:{op:'resolve_appeal',appealId:appealed.appealId,decision:'rejected',confirm:true}});
    assert.equal(again.status,409);assert.equal(again.data.code,'NOT_ELIGIBLE');
    // 개인정보로 파기한 댓글의 이의는 받아들여도 원문을 되살리지 않는다(restored: false)고 분명히 알린다.
    const purgedAppeal=await write(author,'community-appeal',{targetType:'comment',targetId:comment,reason:'개인정보가 아니었어요'});
    const withPurged=await send({op:'queue'});
    assert.equal(withPurged.appeals.find(item=>item.id===purgedAppeal.appealId).purged,true);
    const kept=await send({op:'resolve_appeal',appealId:purgedAppeal.appealId,decision:'accepted',confirm:true});
    assert.deepEqual(kept,{ok:true,op:'resolve_appeal',appealId:purgedAppeal.appealId,status:'accepted',restored:false,message:'이의를 받아들였지만 이미 영구 파기된 글이라 본문은 복구되지 않았어요.'});
    assert.deepEqual(await state('comments',comment),{state:'deleted_by_admin',body:null});
    const done=await send({op:'overdue_summary'});
    assert.deepEqual(done.summary,{openReports:0,overdue:0,openAppeals:0,oldestOverdueAt:null});assert.equal(done.notice,null);

    // 보이는 글에 들어온 허위 신고(기타 사유)는 「신고 기각 (공개 유지)」(dismiss_reports)로 닫고 72시간 넘은 수에서 뺀다. 글은 그대로 보인다(GA8).
    // 앞의 작성자는 7일 쓰기 정지 중이라 다른 회원이 쓴다.
    const writer=await live.member({name:'다른 작성자'});
    const falselyReported=(await write(writer,'community-post',{board:'cases',title:'허위 신고를 받을 글',body:'허위 신고를 받을 글 본문 '+mark()})).id;
    await live.age('post',falselyReported,'2 minutes');
    const falseReport=await write(reporters[2],'community-report',{targetType:'post',targetId:falselyReported,reason:'other'});
    await live.db.query("update engine.community_reports set created_at=created_at-interval '73 hours' where target_id=$1",[falselyReported]);
    const before=await send({op:'queue'});
    assert.equal(before.summary.overdue,1);assert.equal(before.reports.length,1);
    assert.equal(before.reports[0].state,'visible');assert.deepEqual(before.reports[0].reasons,[{reason:'other',count:1}]);
    assert.ok(falseReport);
    const falseEditedAt=before.reports[0].editedAt??null;
    // 고친 시각(expectedEditedAt)이 지금과 다르면 신고를 닫지 않는다(r3 GA2, GA5).
    const staleDismiss=await c.request(route,{body:{op:'dismiss_reports',targetType:'post',targetId:falselyReported,reason:'문제없음',expectedState:'visible',expectedEditedAt:'2026-01-01T00:00:00.000Z',confirm:true}});
    assert.equal(staleDismiss.status,409);assert.equal(staleDismiss.data.code,'STATE_CHANGED');
    assert.equal((await send({op:'overdue_summary'})).summary.overdue,1,'nothing was closed');
    assert.deepEqual(await send({op:'dismiss_reports',targetType:'post',targetId:falselyReported,reason:'문제없음',expectedState:'visible',expectedEditedAt:falseEditedAt,confirm:true}),{ok:true,op:'dismiss_reports',closed:1,resolution:'dismissed'});
    const after=await send({op:'overdue_summary'});
    assert.deepEqual(after.summary,{openReports:0,overdue:0,openAppeals:0,oldestOverdueAt:null});
    assert.equal((await state('posts',falselyReported)).state,'visible');assert.notEqual((await state('posts',falselyReported)).body,null);

    assert.deepEqual(forwarded,['community-moderate:queue','community-moderate:overdue_summary','community-moderate:queue','community-moderate:restore',
      'community-moderate:restore','community-moderate:restore','community-moderate:delete','community-admin-takedown-pii:takedown','community-admin-takedown-pii:takedown','community-admin-takedown-pii:takedown',
      'community-moderate:sanction','community-moderate:queue','community-moderate:resolve_appeal','community-moderate:resolve_appeal','community-moderate:queue','community-moderate:resolve_appeal','community-moderate:overdue_summary',
      'community-moderate:queue','community-moderate:dismiss_reports','community-moderate:overdue_summary','community-moderate:dismiss_reports','community-moderate:overdue_summary']);
    const companyAudit=f.app.store.all('audit').filter(item=>item.action==='community-moderation');
    assert.deepEqual(companyAudit.map(item=>item.op+':'+item.result),['restore:STATE_CHANGED','restore:ok','delete:ok','takedown_pii:ok','takedown_pii:ok','takedown_pii:STATE_CHANGED','sanction:ok','resolve_appeal:ok','resolve_appeal:NOT_ELIGIBLE','resolve_appeal:ok','dismiss_reports:STATE_CHANGED','dismiss_reports:ok']);
    assert.equal(companyAudit.find(item=>item.op==='resolve_appeal').decision,'accepted');
    assert.equal(companyAudit.filter(item=>item.op==='takedown_pii')[1].alreadyPurged,true);
    assert.equal(companyAudit.filter(item=>item.op==='resolve_appeal').at(-1).restored,false);
  }
});

test('screen: 「원문 전체 보기」 shows the whole body, meta and report notes escaped, with the same actions; deleted rows can close leftover reports',async()=>{
  const deleted=report({targetId:commentId,targetType:'comment',state:'deleted',title:null,preview:null,blindedAt:null,editedAt:null});
  const s=await loadScreen({queue:queueBody({reports:[report(),deleted]}),reply:body=>body.op==='inspect'?readCommunityResponse('inspect',200,inspectBody()):undefined});
  await s.context.adminCommunityLoad();
  const markup=s.context.adminCommunityPanelMarkup();
  assert.ok(markup.includes('data-community-action="inspect" data-key="post:'+postId+'"'),'report rows offer the full view');
  assert.ok(markup.includes('data-community-action="dismiss" data-key="comment:'+commentId+'"'),'an author-deleted row can close its leftover reports');
  s.community.view='appeals';assert.ok(s.context.adminCommunityPanelMarkup().includes('data-community-action="inspect" data-key="post:'+postId+'"'),'appeal rows offer the full view too');
  await s.context.communityInspect('post:'+postId);
  assert.deepEqual(plain(s.calls.at(-1)),{op:'inspect',targetType:'post',targetId:postId});
  const body=s.modals.at(-1).body;
  assert.ok(body.includes('마지막 줄 010-●●●'),'text past the 400-character preview is shown');
  assert.ok(body.includes('&lt;b&gt;제목&lt;/b&gt;')&&!body.includes('<b>제목</b>'),'title escaped');
  assert.ok(body.includes('전화번호가 보여요 &lt;script&gt;')&&!body.includes('<script>'),'report note shown and escaped');
  assert.ok(body.includes('느림, 실수')&&body.includes('손님 응대'),'array and string meta values');
  assert.ok(body.includes('data-community-action="takedown"')&&body.includes('data-community-action="restore"'),'the decision buttons live in the same window');
  assert.ok(!body.includes('data-community-action="inspect"'));
  s.context.communityOpen('dismiss','comment:'+commentId);
  assert.equal(s.community.pending.op,'dismiss_reports');assert.match(s.modals.at(-1).title,/남은 신고 닫기/);
  assert.deepEqual(plain(s.community.pending.payload),{targetType:'comment',targetId:commentId,expectedState:'deleted',expectedEditedAt:null});
  assert.equal(s.context.communityDoneText(s.community.pending,{ok:true}),'남은 신고를 닫았어요.');
  assert.equal(s.context.communityDoneText(s.community.pending,{ok:true,resolution:'author_deleted'}),'작성자가 지운 글의 남은 신고를 닫았어요.');
});

test('screen: a takedown answer without a full receipt never says 「원문을 파기했어요」 and locks the window as uncertain',async()=>{
  for(const answer of [{ok:true,op:'takedown_pii',purgedAt:'2026-12-05T01:02:03Z'},{ok:true,op:'takedown_pii',purgedAt:'2026-12-05T01:02:03Z',bodySha256:'abc'},{ok:true,op:'takedown_pii',bodySha256:sha},{ok:false,purgedAt:'2026-12-05T01:02:03Z',bodySha256:sha},{ok:true,op:'takedown_pii',purgedAt:'2026-12-05T01:02:03Z',bodySha256:null}]){
    const s=await loadScreen({queue:queueBody({reports:[report({editedAt:null})]}),reply:body=>body.op==='takedown_pii'?answer:undefined});
    await s.context.adminCommunityLoad();
    s.context.communityOpen('takedown','post:'+postId);
    const form={};s.community.pending.values={reason:'pii',acknowledgeIrreversible:true};
    s.context.FormData=class{constructor(){}get(key){return {reason:'pii',acknowledgeIrreversible:'on'}[key]??null;}};
    await s.context.communitySubmit(form);
    assert.equal(s.community.pending.receipt,null,JSON.stringify(answer));
    assert.equal(s.community.pending.uncertain,true);
    assert.ok(!s.notes.includes('원문을 파기했어요.'),'no success toast');
    assert.match(s.modals.at(-1).body,/처리됐는지 확인하지 못했어요/);
    assert.match(s.modals.at(-1).body,/data-community-submit disabled/);
  }
  const ok=await loadScreen({queue:queueBody({reports:[report({editedAt:null})]}),reply:body=>body.op==='takedown_pii'?{ok:true,op:'takedown_pii',purgedAt:'2026-12-05T01:02:03Z',bodySha256:sha.toUpperCase()}:undefined});
  await ok.context.adminCommunityLoad();ok.context.communityOpen('takedown','post:'+postId);
  ok.context.FormData=class{get(key){return {reason:'pii',acknowledgeIrreversible:'on'}[key]??null;}};
  await ok.context.communitySubmit({});
  assert.equal(ok.community.pending.receipt.bodySha256,sha);assert.ok(ok.notes.some(note=>note.startsWith('원문을 파기했어요.')&&note.includes(sha)));
});

/* GPT 검수 14건(P1 7건, P2 7건) 회귀 시험 */

const tick=()=>new Promise(resolve=>setTimeout(resolve,10));
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};};
const formOf=values=>({values});
const useForm=s=>{s.context.FormData=class{constructor(form){this.form=form;}get(key){return this.form?.values?.[key]??null;}};};
const clickAction=(s,action,dataset={})=>{const button={disabled:false,dataset:{communityAction:action,...dataset}};const target={closest:selector=>selector==='[data-community-action]'?button:null};for(const fn of s.listeners.click||[])fn({target});};
const screenError=(status,code,message='처리하지 못했어요.')=>Object.assign(new Error(message),{status,code});

test('GA1: the takedown needs an explicit expectedEditedAt (null or ISO); a missing or undefined key is a 400 VALIDATION_ERROR and never reaches the operator',async t=>{
  const base={op:'takedown_pii',targetType:'post',targetId:postId,reason:'pii',confirm:true,acknowledgeIrreversible:true};
  for(const input of [base,{...base,expectedEditedAt:undefined}])assert.throws(()=>parseCommunityAdminRequest(input),error=>error.status===400&&error.code==='VALIDATION_ERROR'&&/고쳐졌는지/.test(error.message));
  assert.deepEqual(parseCommunityAdminRequest({...base,expectedEditedAt:null}).payload,{targetType:'post',targetId:postId,reason:'pii',expectedEditedAt:null});
  assert.deepEqual(parseCommunityAdminRequest({...base,expectedEditedAt:'2026-12-04T03:00:00.000Z'}).payload.expectedEditedAt,'2026-12-04T03:00:00.000Z');
  assert.throws(()=>parseCommunityAdminRequest({...base,expectedEditedAt:'2026-12-04'}),error=>error.code==='COMMUNITY_INVALID_REQUEST');
  const f=await fixture(t,okCentral),c=f.client();await c.link();await c.interactive();
  const missing=await c.request(route,{body:base});assert.equal(missing.status,400);assert.equal(missing.data.code,'VALIDATION_ERROR');
  assert.equal(f.calls.length,0,'nothing reached the takedown function');
});

test('GA1 screen: a row without targetEditedAt reads inspect first, never sends a takedown without the stamp, and a failed inspect keeps the takedown blocked',async()=>{
  // 대기열 줄에 editedAt 칸이 없다(report()). 원문 전체 보기가 고친 시각을 준다.
  const edited='2026-12-04T03:00:00.000Z';let inspectFails=true;
  const s=await loadScreen({reply:body=>{
    if(body.op==='inspect'){if(inspectFails)throw screenError(503,'COMMUNITY_UNAVAILABLE','커뮤니티 서버에 연결하지 못했어요.');return readCommunityResponse('inspect',200,inspectBody({target:{...inspectBody().target,editedAt:edited}}));}
    if(body.op==='takedown_pii')return {ok:true,op:'takedown_pii',purgedAt:'2026-12-05T01:02:03Z',bodySha256:sha};
  }});
  useForm(s);await s.context.adminCommunityLoad();
  s.context.communityOpen('takedown','post:'+postId);await tick();
  assert.equal(s.community.pending.checkingEditedAt,false);assert.match(s.modals.at(-1).body,/고쳐졌는지 확인하지 못했어요|연결하지 못했어요/);
  await s.context.communitySubmit(formOf({reason:'pii',acknowledgeIrreversible:'on'}));
  assert.ok(!s.calls.some(body=>body.op==='takedown_pii'),'no takedown while the stamp is unknown');
  inspectFails=false;
  await s.context.communitySubmit(formOf({reason:'pii',acknowledgeIrreversible:'on'}));
  // 최신 원문을 읽은 뒤에는 확인란이 풀려 그 원문을 보여 주고 멈춘다(GA1, GA2, GA7).
  assert.ok(!s.calls.some(body=>body.op==='takedown_pii'),'the first submit after inspect only shows the fresh body');
  assert.equal(s.community.pending.values.acknowledgeIrreversible,false);assert.ok(s.modals.at(-1).body.includes('마지막 줄 010-●●●'));
  await s.context.communitySubmit(formOf({reason:'pii',acknowledgeIrreversible:'on'}));
  const sent=s.calls.find(body=>body.op==='takedown_pii');
  assert.ok(sent&&Object.hasOwn(sent,'expectedEditedAt'));assert.equal(sent.expectedEditedAt,edited,'the stamp from inspect is sent');
  assert.equal(s.community.pending.receipt.bodySha256,sha);
});

test('GA2: illegal is a takedown reason on the server and the screen; illegal reports and author-deleted rows default to it and a TAKEDOWN_REQUIRED close jumps to the takedown',async()=>{
  assert.deepEqual(COMMUNITY_OPS.takedown_pii.keys.reason[0]('illegal'),true);
  assert.deepEqual(parseCommunityAdminRequest({op:'takedown_pii',targetType:'post',targetId:postId,reason:'illegal',expectedEditedAt:null,confirm:true,acknowledgeIrreversible:true}).payload.reason,'illegal');
  const deletedRow=report({targetId:commentId,targetType:'comment',state:'deleted',title:null,preview:null,blindedAt:null,editedAt:null,reasons:[{reason:'illegal',count:1}]});
  const s=await loadScreen({queue:queueBody({reports:[deletedRow]}),reply:body=>{
    if(body.op==='dismiss_reports')throw screenError(409,'TAKEDOWN_REQUIRED','개인정보나 불법 신고가 남아 있어 신고만 닫을 수 없어요.');
    if(body.op==='takedown_pii')return {ok:true,op:'takedown_pii',purgedAt:'2026-12-05T01:02:03Z',bodySha256:sha};
  }});
  useForm(s);await s.context.adminCommunityLoad();
  const markup=s.context.adminCommunityPanelMarkup();
  assert.ok(markup.includes('data-community-action="takedown" data-key="comment:'+commentId+'"'),'an author-deleted row without a preview still offers the takedown');
  assert.ok(markup.includes('불법 내용 즉시 파기'));
  s.context.communityOpen('takedown','comment:'+commentId);
  const body=s.modals.at(-1).body;
  assert.ok(body.includes('value="illegal" checked'),'illegal is chosen first for an illegal report');
  assert.ok(body.includes('불법이나 위험한 내용'));assert.ok(!/[·—]/.test(body),'no interpuncts or dashes on screen');
  // 남은 신고 닫기 → TAKEDOWN_REQUIRED → 즉시 파기로 넘어가 illegal로 보낸다.
  s.context.communityOpen('dismiss','comment:'+commentId);
  await s.context.communitySubmit(formOf({reason:'작성자가 지운 글이에요'}));
  assert.equal(s.community.pending.code,'TAKEDOWN_REQUIRED');assert.ok(s.modals.at(-1).body.includes('data-community-action="takedown-instead"'));
  clickAction(s,'takedown-instead');
  assert.equal(s.community.pending.op,'takedown_pii');assert.equal(s.community.pending.values.reason,'illegal');
  await s.context.communitySubmit(formOf({reason:'illegal',acknowledgeIrreversible:'on'}));
  assert.deepEqual(plain(s.calls.find(item=>item.op==='takedown_pii')),{op:'takedown_pii',targetType:'comment',targetId:commentId,expectedEditedAt:null,reason:'illegal',confirm:true,acknowledgeIrreversible:true});
});

test('GB1: buttons inside 「원문 전체 보기」 follow the fresh inspect target, not the old queue row',async()=>{
  const edited='2026-12-04T09:00:00.000Z';let state='blinded';
  const visible=report({state:'visible',blindedAt:null,editedAt:null});
  const s=await loadScreen({queue:queueBody({reports:[visible]}),reply:body=>body.op==='inspect'?readCommunityResponse('inspect',200,inspectBody({target:{...inspectBody().target,state,editedAt:edited,...(state==='deleted'?{title:null,body:null,meta:null,bodyPurged:true}:{})}})):undefined});
  await s.context.adminCommunityLoad();
  assert.ok(s.context.adminCommunityPanelMarkup().includes('신고 기각 (공개 유지)'),'the queue still thinks it is visible');
  await s.context.communityInspect('post:'+postId);
  let body=s.modals.at(-1).body;
  assert.ok(body.includes('복구 (공개로 되돌리기)'),'blinded now: restore');assert.ok(!body.includes('신고 기각 (공개 유지)'));
  assert.ok(body.includes('data-source="inspect"'));
  s.context.communityOpenFromInspect('restore','post:'+postId);
  assert.equal(s.community.pending.row.state,'blinded');assert.match(s.modals.at(-1).title,/복구/);assert.equal(s.context.communityDismiss(s.community.pending),false);
  await s.context.communityInspect('post:'+postId);
  const callsBefore=s.calls.length;
  s.context.communityOpenFromInspect('takedown','post:'+postId);
  assert.deepEqual(plain(s.community.pending.payload),{targetType:'post',targetId:postId,expectedEditedAt:edited},'the inspect stamp, not the queue null');
  assert.equal(s.calls.length,callsBefore,'no extra inspect when the stamp is known');
  state='deleted';await s.context.communityInspect('post:'+postId);
  body=s.modals.at(-1).body;
  assert.ok(body.includes('data-community-action="dismiss"')&&body.includes('data-community-action="takedown"'),'deleted: close leftover reports or take down');
  assert.ok(!body.includes('data-community-action="restore"')&&!body.includes('data-community-action="delete"'));
});

test('GB2: while a write is in flight the window cannot be closed, and a takedown that succeeds after the window changed still shows its receipt and reloads the queue',async()=>{
  const gate=deferred();
  const s=await loadScreen({queue:queueBody({reports:[report({editedAt:null})]}),reply:body=>body.op==='takedown_pii'?gate.promise:undefined});
  useForm(s);await s.context.adminCommunityLoad();
  s.context.communityOpen('takedown','post:'+postId);
  const sending=s.context.communitySubmit(formOf({reason:'secret',acknowledgeIrreversible:'on'}));
  assert.equal(s.community.pending.busy,true);
  assert.match(s.modals.at(-1).body,/data-action="close-modal" disabled/,'the close button is disabled');
  const stopped=[];
  const event=(extra)=>({...extra,preventDefault(){},stopPropagation(){},stopImmediatePropagation(){stopped.push(extra.type);}});
  s.context.communityGuardClose(event({type:'keydown',key:'Escape'}));
  s.context.communityGuardClose(event({type:'click',target:{classList:{contains:name=>name==='modal-backdrop'}}}));
  assert.deepEqual(stopped,['keydown','click'],'Esc and backdrop clicks are swallowed while busy');
  // 그래도 창이 사라졌다고 해 보자(다른 길로 닫힘). 성공 응답이 오면 영수증과 새로고침은 남는다.
  s.community.pending=null;
  const queueCalls=s.calls.filter(body=>body.op==='queue').length;
  gate.resolve({ok:true,op:'takedown_pii',purgedAt:'2026-12-05T01:02:03Z',bodySha256:sha});await sending;await tick();
  assert.equal(s.community.pending.receipt.bodySha256,sha,'the receipt comes back');assert.match(s.modals.at(-1).body,/원문을 파기했어요/);
  assert.ok(s.notes.some(note=>note.startsWith('원문을 파기했어요.')&&note.includes(sha)&&note.includes('2026-12-05T01:02:03Z')));
  assert.ok(s.calls.filter(body=>body.op==='queue').length>queueCalls,'the queue reloads');
  stopped.length=0;s.context.communityGuardClose(event({type:'keydown',key:'Escape'}));assert.deepEqual(stopped,[],'idle windows close normally');
});

test('GB3: right before SYNK ID reauth the current inputs are read from the window, saved without customer text and restored for the same account',async()=>{
  const secretTitle='전화번호 010-0000-0000 제목';
  const s=await loadScreen({queue:queueBody({reports:[report({title:secretTitle,editedAt:null})]})});
  useForm(s);await s.context.adminCommunityLoad();
  s.context.communityOpen('sanction','post:'+postId);
  const form=formOf({reason:'광고를 거듭 올렸어요',level:'ban_permanent'});
  await s.context.communityReauth({disabled:false,closest:selector=>selector.includes('data-community-form')?form:null});
  const raw=s.storage.get('synk.admin.community.pending');assert.ok(raw&&!raw.includes(secretTitle));
  assert.equal(JSON.parse(raw).pending.reason,'광고를 거듭 올렸어요');assert.equal(JSON.parse(raw).pending.level,'ban_permanent');
  const back=await loadScreen({queue:queueBody({reports:[report({title:secretTitle,editedAt:null})]})});back.storage.set('synk.admin.community.pending',raw);
  assert.equal(back.context.adminCommunityEnter(),true);await tick();
  assert.equal(back.community.pending.op,'sanction');assert.equal(back.community.pending.values.reason,'광고를 거듭 올렸어요');assert.equal(back.community.pending.values.level,'ban_permanent');
  assert.ok(back.modals.at(-1).body.includes('value="광고를 거듭 올렸어요"'));
  // 즉시 파기: 사유와 되돌릴 수 없다는 확인란도 돌아온다.
  s.context.communityOpen('takedown','post:'+postId);
  const takedownForm=formOf({reason:'secret',acknowledgeIrreversible:'on'});
  await s.context.communityReauth({disabled:false,closest:()=>takedownForm});
  const savedTakedown=JSON.parse(s.storage.get('synk.admin.community.pending')).pending;
  assert.deepEqual({reason:savedTakedown.reason,ack:savedTakedown.acknowledgeIrreversible,stamp:savedTakedown.expectedEditedAt},{reason:'secret',ack:true,stamp:null});
  const again=await loadScreen({queue:queueBody({reports:[report({editedAt:null})]})});again.storage.set('synk.admin.community.pending',s.storage.get('synk.admin.community.pending'));
  again.context.adminCommunityEnter();await tick();
  assert.equal(again.community.pending.values.reason,'secret');assert.equal(again.community.pending.values.acknowledgeIrreversible,true);
  assert.ok(again.modals.at(-1).body.includes('value="secret" checked'));
});

test('GB4: restoring a community window on entry still loads the other admin tabs in the background, and an unloaded tab loads on switch',async()=>{
  // Windows 작업본(CRLF)에서도 같은 함수를 잘라 내도록 줄끝을 먼저 맞춘다(GA4).
  const source=(await readFile(new URL('public/admin-workspace.js',here),'utf8')).replace(/\r\n/g,'\n');
  const start=source.indexOf('function adminWorkspaceSyncMount() {'),end=source.indexOf('\n}\n',start)+2;
  assert.ok(start>=0&&end>start,'adminWorkspaceSyncMount is found');
  const loads=[];
  const context={adminLeaveIfNeeded(){},adminCanUse:()=>true,state:{tab:'admin'},adminState:{entered:false,data:null,loading:false},memberDirectory:{mode:'staff'},
    directoryGrantsVisible:()=>false,adminGrantsLoadAudit(){},adminCommunityEnter:()=>true,adminGrantsRestore:()=>false,loadAdminWorkspace:options=>{loads.push(options);},
    directoryGrantsMode:()=>false,adminGrantsLoad(){},loadMemberDirectory(){}};
  vm.createContext(context);vm.runInContext(source.slice(start,end)+'\nadminWorkspaceSyncMount();',context);
  assert.deepEqual(plain(loads),[{reason:'enter'}],'the staff, invitation and performance data still load');
  const tabSwitch=source.slice(source.indexOf("if (['members', 'invitations', 'performance'].includes(nextTab))"),source.indexOf("} else if (nextTab === 'community'"));
  assert.match(tabSwitch,/!adminState\.data && !adminState\.loading[^\n]*loadAdminWorkspace/,'switching to an unloaded tab loads it');
});

test('GB5, GA3 and GA10: the overdue warning follows the newer summary by server generatedAt, then by request start order on an exact tie, never by arrival order',async()=>{
  // 집계 시각이 밀리초까지 같으면 나중에 보낸 요청이 이긴다. 어느 쪽이 먼저 도착해도 같다.
  for(const order of [['queue','summary'],['summary','queue']]){
    const gates={queue:deferred(),overdue_summary:deferred()};
    const s=await loadScreen({reply:body=>gates[body.op]?.promise});
    const loading=s.context.adminCommunityLoad(),summarizing=s.context.adminCommunityLoadSummary();
    const answers={queue:readCommunityResponse('queue',200,queueBody({generatedAt:'2026-12-05T00:00:05.000Z',summary:{openReports:1,overdue:0,openAppeals:0}})),summary:{ok:true,op:'overdue_summary',generatedAt:'2026-12-05T00:00:05Z',summary:{openReports:1,overdue:1,openAppeals:0}}};
    for(const name of order){gates[name==='summary'?'overdue_summary':'queue'].resolve(answers[name]);await tick();}
    await loading;await summarizing;
    assert.equal(s.context.adminCommunityOverdueCount(),1,'the summary request started last: '+order.join(' then '));
    assert.ok(s.context.adminCommunityAlertMarkup().includes('72시간 넘음'));
  }
  // GA10: 먼저 시작한 별도 요약(0건)이 늦게 도착해도 나중에 집계된 대기열(1건)의 경고를 덮지 않는다. 집계 시각이 없는 요약은 아예 덮지 못한다.
  for(const stamped of [false,true]){
    const gates={queue:deferred(),overdue_summary:deferred()};
    const s=await loadScreen({reply:body=>gates[body.op]?.promise});
    const summarizing=s.context.adminCommunityLoadSummary(),loading=s.context.adminCommunityLoad();
    gates.queue.resolve(readCommunityResponse('queue',200,queueBody({generatedAt:'2026-12-05T00:00:05Z',summary:{openReports:1,overdue:1,openAppeals:0}})));await tick();
    gates.overdue_summary.resolve({ok:true,op:'overdue_summary',summary:{openReports:0,overdue:0,openAppeals:0},...(stamped?{generatedAt:'2026-12-05T00:00:01Z'}:{})});await tick();
    await loading;await summarizing;
    assert.equal(s.context.adminCommunityOverdueCount(),1,stamped?'older generatedAt loses':'a summary without generatedAt is ignored');
    assert.ok(s.context.adminCommunityAlertMarkup().includes('72시간 넘음'));
  }
  // GA3: 먼저 보낸 요청이라도 서버 집계 시각이 더 늦으면 그쪽을 쓴다.
  const gates={queue:deferred(),overdue_summary:deferred()};
  const s=await loadScreen({reply:body=>gates[body.op]?.promise});
  const loading=s.context.adminCommunityLoad(),summarizing=s.context.adminCommunityLoadSummary();
  gates.overdue_summary.resolve({ok:true,op:'overdue_summary',generatedAt:'2026-12-05T00:00:01Z',summary:{openReports:0,overdue:0,openAppeals:0}});await tick();
  gates.queue.resolve(readCommunityResponse('queue',200,queueBody({generatedAt:'2026-12-05T00:00:09Z',summary:{openReports:2,overdue:2,openAppeals:0}})));await tick();
  await loading;await summarizing;
  assert.equal(s.context.adminCommunityOverdueCount(),2,'the later generatedAt wins over the later request');
  // 회사 서버도 요약의 generatedAt을 넘긴다.
  assert.deepEqual(readCommunityResponse('overdue_summary',200,{ok:true,generatedAt:'2026-12-05T00:00:01Z',summary:{openReports:0,overdue:0,openAppeals:0}}),{ok:true,op:'overdue_summary',summary:{openReports:0,overdue:0,openAppeals:0},generatedAt:'2026-12-05T00:00:01Z'});
});

test('GB6: the reauth restore waits in memory until the queue loads, survives a failed first load, and is dropped on logout',async()=>{
  let fail=true;
  const s0=await loadScreen();await s0.context.adminCommunityLoad();
  s0.context.communityOpen('delete','post:'+postId);s0.community.pending.values={reason:'광고 글이에요',level:'warn',note:'',acknowledgeIrreversible:false};
  await s0.context.communityReauth(null);const raw=s0.storage.get('synk.admin.community.pending');
  const s=await loadScreen({reply:body=>{if(body.op==='queue'&&fail)throw screenError(503,'COMMUNITY_UNAVAILABLE','커뮤니티 서버에 연결하지 못했어요.');}});
  s.storage.set('synk.admin.community.pending',raw);
  assert.equal(s.context.adminCommunityEnter(),true);await tick();
  assert.equal(s.community.pending,null);assert.ok(s.community.queue.error);assert.ok(s.community.pendingRestore,'kept in memory after the failed load');
  fail=false;await s.context.adminCommunityLoad();
  assert.equal(s.community.pending.op,'delete');assert.equal(s.community.pending.values.reason,'광고 글이에요');assert.equal(s.community.pendingRestore,null);
  const out=await loadScreen({reply:body=>{if(body.op==='queue')throw screenError(503,'COMMUNITY_UNAVAILABLE','연결하지 못했어요.');}});
  out.storage.set('synk.admin.community.pending',raw);out.context.adminCommunityEnter();await tick();
  assert.ok(out.community.pendingRestore);
  out.context.resetAdminCommunity();assert.equal(out.community.pendingRestore,null,'logout drops it at once');
  // 다른 SYNK ID로 바뀐 뒤 읽히면 되살리지 않는다.
  const swap=await loadScreen({reply:body=>{if(body.op==='queue'&&fail)throw screenError(503,'COMMUNITY_UNAVAILABLE','연결하지 못했어요.');}});
  fail=true;swap.storage.set('synk.admin.community.pending',raw);swap.context.adminCommunityEnter();await tick();
  swap.context.state.synkUserId=ids.two;fail=false;await swap.context.adminCommunityLoad();
  assert.equal(swap.community.pending,null);assert.equal(swap.community.pendingRestore,null);
});

test('GA3 and GA4: a takedown 200 without a receipt locks the screen as uncertain, and an old scheduled purge says honestly that no hash was kept',async()=>{
  const s=await loadScreen({queue:queueBody({reports:[report({editedAt:null})]}),reply:body=>{if(body.op==='takedown_pii')throw screenError(502,'COMMUNITY_RESULT_UNCERTAIN','파기 요청의 확인 영수증을 확인하지 못했어요.');}});
  useForm(s);await s.context.adminCommunityLoad();s.context.communityOpen('takedown','post:'+postId);
  await s.context.communitySubmit(formOf({reason:'pii',acknowledgeIrreversible:'on'}));
  assert.equal(s.community.pending.uncertain,true);assert.match(s.modals.at(-1).body,/처리됐는지 확인하지 못했어요/);assert.match(s.modals.at(-1).body,/data-community-submit disabled/);
  const old=readCommunityResponse('takedown_pii',200,{ok:true,purgedAt:'2026-12-05T01:02:03Z',bodySha256:null,alreadyPurged:true});
  assert.equal(old.message,'이미 파기된 글이에요. 예약 파기로 정리된 건이라 본문 해시는 남지 않았어요.');assert.ok(!old.message.includes('다시 보여'));
  assert.equal(readCommunityResponse('takedown_pii',200,{ok:true,purgedAt:'2026-12-05T01:02:03Z',bodySha256:sha,alreadyPurged:true}).message,COMMUNITY_RESULT_MESSAGES.alreadyPurged);
  const r=await loadScreen({queue:queueBody({reports:[report({editedAt:null})]}),reply:body=>body.op==='takedown_pii'?{ok:true,op:'takedown_pii',purgedAt:'2026-12-05T01:02:03Z',bodySha256:null,alreadyPurged:true}:undefined});
  useForm(r);await r.context.adminCommunityLoad();r.context.communityOpen('takedown','post:'+postId);
  await r.context.communitySubmit(formOf({reason:'pii',acknowledgeIrreversible:'on'}));
  const receipt=r.modals.at(-1).body;
  assert.match(receipt,/예약 파기로 정리된 건이라 본문 해시는 남지 않았어요/);assert.ok(!receipt.includes('다시 보여')&&!receipt.includes('그대로 보여'));
  assert.ok(receipt.includes('2026-12-05T01:02:03Z'),'GA5: the purge time is still shown');
  assert.ok(r.notes.some(note=>note.startsWith('이미 파기된 글이에요. 예약 파기로 정리된 건이라 본문 해시는 남지 않았어요.')&&note.includes('2026-12-05T01:02:03Z')));
});

test('GB7: stop() waits for an in-flight morning check and no owner alert is recorded once stopping',async t=>{
  const f=await fixture(t,okCentral);
  const ten=lastKstHour(10);f.set(ten);
  const c=f.client();await c.link();
  // 멈춘 뒤에는 저장소가 닫히므로 알림 줄 쓰기를 가로채어 센다.
  const written=[];const put=f.app.store.put.bind(f.app.store);f.app.store.put=(kind,...rest)=>{if(kind==='ownerAlerts')written.push(rest[1]?.action);return put(kind,...rest);};
  const hold=f.holdNext();
  const scan=f.app.scanCommunityOverdue(new Date(ten).toISOString());
  await hold.started;
  let stopped=false;const stopping=f.app.stop().then(()=>{stopped=true;});
  await tick();
  assert.equal(stopped,false,'stop waits for the check that is still running');
  hold.release();
  // 멈추는 동안 SYNK ID 연결이 닫혀 읽기가 끊기거나(unavailable), 읽혀도 멈춤 표시를 보고 기록하지 않는다(stopping).
  assert.ok(['stopping','unavailable'].includes((await scan).skipped));await stopping;
  assert.deepEqual(written,[],'nothing recorded after stop began');
  assert.deepEqual(await f.app.scanCommunityOverdue(new Date(ten).toISOString()),{skipped:'stopping'});
});

test('GB8: the day is marked checked only after the alert line is really recorded, so a failed record retries on the next tick',async t=>{
  const f=await fixture(t,okCentral);
  const ten=lastKstHour(10);f.set(ten);
  const c=f.client();await c.link();
  const alerts=()=>f.app.store.all('ownerAlerts').filter(row=>row.action==='community-overdue');
  const owner=f.app.store.get('settings','workspaceOwner');f.app.store.remove('settings','workspaceOwner');
  assert.deepEqual(await f.app.scanCommunityOverdue(new Date(ten).toISOString()),{skipped:'record-failed'});assert.equal(alerts().length,0);
  f.app.store.put('settings','workspaceOwner',owner);
  const retried=await f.app.scanCommunityOverdue(new Date(ten+600_000).toISOString());
  assert.equal(retried.checked,true,'same day, next tick retries');assert.equal(alerts().length,1);
  assert.deepEqual(await f.app.scanCommunityOverdue(new Date(ten+1_200_000).toISOString()),{skipped:'checked'});
});

/* GPT 검수 r2 지적 10건(GA1~GA10) 회귀 시험 */

const freshInspect=(extra={})=>readCommunityResponse('inspect',200,inspectBody({target:{...inspectBody().target,editedAt:'2026-12-04T03:00:00.000Z',body:'최신 본문 <img src=x onerror=alert(1)> 전화 010-1111-2222',...extra}}));

test('GA1 and GA2: a row without targetEditedAt shows the fresh inspected body escaped inside the takedown window and leaves the irreversible check off',async()=>{
  const gate=deferred();
  const s=await loadScreen({reply:body=>body.op==='inspect'?gate.promise:undefined});
  useForm(s);await s.context.adminCommunityLoad();
  s.context.communityOpen('takedown','post:'+postId);
  s.community.pending.values={...s.community.pending.values,acknowledgeIrreversible:true};s.context.communityRenderConfirm();
  assert.match(s.modals.at(-1).body,/data-community-ack[^>]*disabled/,'GA7: the check is locked while the body is read');
  gate.resolve(freshInspect());await s.community.pending.editedAtTask;
  const p=s.community.pending;
  assert.equal(p.inspectedBody,'최신 본문 <img src=x onerror=alert(1)> 전화 010-1111-2222');
  assert.equal(p.payload.expectedEditedAt,'2026-12-04T03:00:00.000Z');
  assert.equal(p.values.acknowledgeIrreversible,false,'the operator checks again after seeing the fresh body');
  const body=s.modals.at(-1).body;
  assert.ok(body.includes('방금 다시 읽은 최신 원문'));
  assert.ok(body.includes('최신 본문 &lt;img src=x onerror=alert(1)&gt; 전화 010-1111-2222')&&!body.includes('<img src=x'),'escaped');
  assert.ok(!/data-community-ack[^>]*checked/.test(body)&&!/data-community-ack[^>]*disabled/.test(body),'unchecked and unlocked after inspect');
  assert.match(body,/data-community-submit disabled/);
  assert.ok(!s.calls.some(item=>item.op==='takedown_pii'),'nothing is purged in the background');
  assert.ok(!/[·—]/.test(body));
});

test('GA7: the irreversible check is locked while sending, and an unchecked box after the await never sends the takedown',async()=>{
  // 원문 확인이 한 번 실패한 뒤, 제출이 원문을 다시 읽는 사이 확인란이 풀리면 보내지 않는다.
  let fails=true;const gate=deferred();
  const s=await loadScreen({reply:body=>{
    if(body.op==='inspect'){if(fails)throw screenError(503,'COMMUNITY_UNAVAILABLE','커뮤니티 서버에 연결하지 못했어요.');return gate.promise;}
    if(body.op==='takedown_pii')return {ok:true,op:'takedown_pii',purgedAt:'2026-12-05T01:02:03Z',bodySha256:sha};
  }});
  useForm(s);await s.context.adminCommunityLoad();
  s.context.communityOpen('takedown','post:'+postId);await tick();
  fails=false;
  const sending=s.context.communitySubmit(formOf({reason:'pii',acknowledgeIrreversible:'on'}));
  assert.equal(s.community.pending.checkingEditedAt,true);
  gate.resolve(freshInspect());await sending;
  assert.ok(!s.calls.some(item=>item.op==='takedown_pii'),'unchecked after the await: nothing is sent');
  assert.match(s.modals.at(-1).body,/방금 다시 읽은 원문을 확인한 뒤 확인란을 눌러 주세요/);
  // 화면의 확인란이 꺼져 있으면 값이 남아 있어도 보내지 않는다.
  const box={checked:false};s.context.document.querySelector=selector=>selector.includes('data-community-ack')?box:null;
  await s.context.communitySubmit(formOf({reason:'pii',acknowledgeIrreversible:'on'}));
  assert.ok(!s.calls.some(item=>item.op==='takedown_pii'),'the live checkbox is off');
  // 직접 다시 누르면 보낸다. 보내는 동안 확인란은 잠긴다.
  box.checked=true;const hold=deferred();
  const r=await loadScreen({queue:queueBody({reports:[report({editedAt:null})]}),reply:body=>body.op==='takedown_pii'?hold.promise:undefined});
  useForm(r);await r.context.adminCommunityLoad();r.context.communityOpen('takedown','post:'+postId);
  const busy=r.context.communitySubmit(formOf({reason:'pii',acknowledgeIrreversible:'on'}));
  assert.equal(r.community.pending.busy,true);assert.match(r.modals.at(-1).body,/data-community-ack[^>]*disabled/);
  hold.resolve({ok:true,op:'takedown_pii',purgedAt:'2026-12-05T01:02:03Z',bodySha256:sha});await busy;
  await s.context.communitySubmit(formOf({reason:'pii',acknowledgeIrreversible:'on'}));
  const sent=s.calls.find(item=>item.op==='takedown_pii');
  assert.ok(sent);assert.equal(sent.expectedEditedAt,'2026-12-04T03:00:00.000Z');
});

test('GA8: 「신고 기각 (공개 유지)」 on a visible post sends dismiss_reports, and a post blinded meanwhile is refused with 409 instead of being made public',async()=>{
  const visible=report({state:'visible',blindedAt:null,editedAt:null});
  const s=await loadScreen({queue:queueBody({reports:[visible]}),reply:body=>{if(body.op==='dismiss_reports')throw screenError(409,'NOT_ELIGIBLE','그사이 다른 운영자가 이미 처리했어요. 대기열을 새로 불러와 주세요.');}});
  useForm(s);await s.context.adminCommunityLoad();
  clickAction(s,'dismiss',{key:'post:'+postId});
  assert.equal(s.community.pending.op,'dismiss_reports');assert.ok(s.modals.at(-1).body.includes('value="문제없음"'),'the default reason');
  await s.context.communitySubmit(formOf({reason:'문제없음'}));
  assert.deepEqual(plain(s.calls.find(item=>item.op==='dismiss_reports')),{op:'dismiss_reports',targetType:'post',targetId:postId,expectedState:'visible',expectedEditedAt:null,reason:'문제없음',confirm:true});
  assert.ok(!s.calls.some(item=>item.op==='restore'),'restore is never sent for a visible post');
  assert.equal(s.community.pending.stale,true);assert.match(s.modals.at(-1).body,/data-community-submit disabled/);assert.ok(s.modals.at(-1).body.includes('refresh-close'));
  // 예전 restore 단추 경로로 열어도 공개 글이면 dismiss_reports가 된다.
  s.community.pending=null;s.context.communityOpen('restore','post:'+postId);assert.equal(s.community.pending.op,'dismiss_reports');
  // 직접 적은 사유를 보낸다.
  const ok=await loadScreen({queue:queueBody({reports:[visible]})});useForm(ok);await ok.context.adminCommunityLoad();
  ok.context.communityOpen('dismiss','post:'+postId);await ok.context.communitySubmit(formOf({reason:'신고 내용과 맞지 않아요'}));
  assert.equal(ok.calls.find(item=>item.op==='dismiss_reports').reason,'신고 내용과 맞지 않아요');assert.ok(ok.notes.includes('신고를 기각했어요. 글은 공개된 채로 둬요.'));
  // 블라인드나 운영자 삭제 글의 「복구 (공개로 되돌리기)」만 restore다.
  for(const state of ['blinded','deleted_by_admin']){
    const b=await loadScreen({queue:queueBody({reports:[report({state,editedAt:null})]})});useForm(b);await b.context.adminCommunityLoad();
    const markup=b.context.adminCommunityPanelMarkup();assert.ok(markup.includes('data-community-action="restore"')&&markup.includes('복구 (공개로 되돌리기)'),state);
    b.context.communityOpen('restore','post:'+postId);await b.context.communitySubmit(formOf({reason:'다시 보니 괜찮아요'}));
    assert.equal(b.calls.find(item=>item.op==='restore')?.reason,'다시 보니 괜찮아요',state);
    assert.deepEqual({state:b.calls.find(item=>item.op==='restore')?.expectedState,editedAt:b.calls.find(item=>item.op==='restore')?.expectedEditedAt},{state,editedAt:null},state);
  }
  // 회사 서버 계약도 공개 글 기각 응답(dismissed)을 그대로 받는다.
  assert.deepEqual(readCommunityResponse('dismiss_reports',200,{ok:true,closed:1,resolution:'dismissed'}),{ok:true,op:'dismiss_reports',closed:1,resolution:'dismissed'});
  assert.throws(()=>readCommunityResponse('dismiss_reports',409,{ok:false,error:{code:'NOT_ELIGIBLE'}}),error=>error.status===409&&error.code==='NOT_ELIGIBLE');
});

test('GA9: while a write is in flight no other confirm or inspect window replaces it, and the takedown receipt and toast carry purgedAt and the hash',async()=>{
  const gate=deferred();
  const s=await loadScreen({queue:queueBody({reports:[report({editedAt:null}),report({targetId:commentId,targetType:'comment',editedAt:null})]}),reply:body=>body.op==='takedown_pii'?gate.promise:undefined});
  useForm(s);await s.context.adminCommunityLoad();
  s.context.communityOpen('takedown','post:'+postId);
  const p=s.community.pending;
  const sending=s.context.communitySubmit(formOf({reason:'pii',acknowledgeIrreversible:'on'}));
  assert.equal(p.busy,true);
  s.context.communityOpen('delete','comment:'+commentId);assert.equal(s.community.pending,p,'communityOpen is ignored while busy');
  clickAction(s,'sanction',{key:'comment:'+commentId});assert.equal(s.community.pending,p,'row buttons are ignored while busy');
  await s.context.communityInspect('comment:'+commentId);assert.equal(s.community.pending,p,'inspect is ignored while busy');assert.equal(s.community.inspect,null);
  clickAction(s,'appeal-accept',{appealId});assert.equal(s.community.pending,p);
  gate.resolve({ok:true,op:'takedown_pii',purgedAt:'2026-12-05T01:02:03Z',bodySha256:sha});await sending;
  assert.equal(s.community.pending,p);
  const receipt=s.modals.at(-1).body;
  assert.ok(receipt.includes('파기한 시각')&&receipt.includes('2026-12-05T01:02:03Z')&&receipt.includes(sha));
  assert.ok(s.notes.includes(`원문을 파기했어요. 파기 시각 2026-12-05T01:02:03Z, 해시 ${sha}`));
  // 끝난 뒤에는 다른 창을 다시 열 수 있다.
  s.context.communityOpen('delete','comment:'+commentId);assert.equal(s.community.pending.op,'delete');
});

test('GA4: the adminWorkspaceSyncMount extraction works the same on CRLF and LF checkouts',async()=>{
  const raw=await readFile(new URL('public/admin-workspace.js',here),'utf8');
  const lf=raw.replace(/\r\n/g,'\n');
  for(const source of [lf,lf.replace(/\n/g,'\r\n')]){
    const text=source.replace(/\r\n/g,'\n');
    const start=text.indexOf('function adminWorkspaceSyncMount() {'),end=text.indexOf('\n}\n',start)+2;
    assert.ok(start>=0&&end>start);
    const loads=[];
    const context={adminLeaveIfNeeded(){},adminCanUse:()=>true,state:{tab:'admin'},adminState:{entered:false,data:null,loading:false},memberDirectory:{mode:'staff'},
      directoryGrantsVisible:()=>false,adminGrantsLoadAudit(){},adminCommunityEnter:()=>true,adminGrantsRestore:()=>false,loadAdminWorkspace:options=>{loads.push(options);},
      directoryGrantsMode:()=>false,adminGrantsLoad(){},loadMemberDirectory(){}};
    vm.createContext(context);vm.runInContext(text.slice(start,end)+'\nadminWorkspaceSyncMount();',context);
    assert.deepEqual(plain(loads),[{reason:'enter'}]);
  }
});

test('GA5: an already-purged answer without a hash still shows its purge time; only a missing purgedAt says the time is gone too',async()=>{
  const server=readCommunityResponse('takedown_pii',200,{ok:true,purgedAt:'2026-12-05T01:02:03Z',bodySha256:null,alreadyPurged:true});
  assert.equal(server.message,'이미 파기된 글이에요. 예약 파기로 정리된 건이라 본문 해시는 남지 않았어요.');assert.equal(server.purgedAt,'2026-12-05T01:02:03Z');
  const s=await loadScreen();await s.context.adminCommunityLoad();
  s.context.communityOpen('takedown','post:'+postId);const p=s.community.pending;
  p.receipt={purgedAt:'2026-12-05T01:02:03Z',bodySha256:null,alreadyPurged:true};s.context.communityRenderConfirm();
  let body=s.modals.at(-1).body;
  assert.ok(body.includes('본문 해시는 남지 않았어요')&&body.includes('2026-12-05T01:02:03Z'),'time shown, hash missing');
  assert.ok(!body.includes('파기 시각과 본문 해시가 남지 않았어요'));
  p.receipt={purgedAt:null,bodySha256:null,alreadyPurged:true};s.context.communityRenderConfirm();
  body=s.modals.at(-1).body;
  assert.ok(body.includes('파기 시각과 본문 해시가 남지 않았어요'));
  assert.equal(s.context.communityDoneText(p,{alreadyPurged:true,bodySha256:null,purgedAt:'2026-12-05T01:02:03Z'}),'이미 파기된 글이에요. 예약 파기로 정리된 건이라 본문 해시는 남지 않았어요.');
  assert.ok(!/[·—]/.test(body));
});

test('GA6: an accepted appeal on a purged body never claims the reason was personal data or a secret, on the server or the screen',async()=>{
  const text='이의를 받아들였지만 이미 영구 파기된 글이라 본문은 복구되지 않았어요.';
  assert.equal(readCommunityResponse('resolve_appeal',200,{ok:true,appealId,status:'accepted',restored:false}).message,text);
  assert.equal(COMMUNITY_RESULT_MESSAGES.appealKeptPurged,text);
  const s=await loadScreen({queue:queueBody({appeals:[appeal({purged:true})]}),reply:body=>body.op==='resolve_appeal'?{ok:true,op:'resolve_appeal',appealId,status:'accepted',restored:false}:undefined});
  useForm(s);await s.context.adminCommunityLoad();
  s.context.communityOpen('appeal-accept',appealId);
  const confirm=s.modals.at(-1).body;
  assert.ok(confirm.includes('이미 영구 파기됐어요')&&!confirm.includes('개인정보나 비밀값'));
  await s.context.communitySubmit(formOf({note:''}));
  assert.ok(s.notes.includes(text));
  const source=await readFile(new URL('public/admin-community.js',here),'utf8')+await readFile(new URL('community-moderation.mjs',here),'utf8');
  assert.ok(!source.includes('개인정보나 비밀값으로 파기된')&&!source.includes('개인정보나 비밀값 때문에'));
});

/* GPT 검수 r3 지적(GA1~GA6) 회귀 시험 */

// JS 원본에서 사람에게 보일 수 있는 글 조각을 모두 꺼낸다. 주석은 건너뛰고, 작은따옴표, 큰따옴표, 템플릿 리터럴의 글 조각을 꺼낸다.
// 템플릿 안의 ${ ... }는 중괄호 깊이를 세어 끝을 찾고, 그 안의 문자열과 중첩 템플릿도 다시 꺼낸다. 정규식 리터럴은 앞 토큰으로 가려 건너뛴다.
// 이스케이프(\uXXXX, \u{...}, \n 등)는 실제 글자로 풀어 숨은 가운뎃점이나 줄표도 잡는다(r3 GA3).
function extractJsStrings(source){
  const src=String(source).replace(/\r\n?/g,'\n'),n=src.length,out=[];let i=0;
  const KEYWORDS=new Set(['return','typeof','case','in','of','void','delete','throw','new','else','do','instanceof','yield','await']);
  const decode=raw=>raw.replace(/\\(u\{[0-9a-fA-F]+\}|u[0-9a-fA-F]{4}|x[0-9a-fA-F]{2}|[\s\S])/g,(_,e)=>{
    if(e[0]==='u'&&e[1]==='{')return String.fromCodePoint(parseInt(e.slice(2,-1),16));
    if(e[0]==='u'&&e.length===5)return String.fromCharCode(parseInt(e.slice(1),16));
    if(e[0]==='x'&&e.length===3)return String.fromCharCode(parseInt(e.slice(1),16));
    return ({n:'\n',t:'\t',r:'\r',b:'\b',f:'\f',v:'\v','0':'\0','\n':''})[e]??e;
  });
  // 정규식과 나눗셈은 앞에서부터 읽은 토큰 상태로 가린다(r4 GA4). 제어문(if, while, for, with)의 닫는 괄호 뒤의 /는 정규식,
  // 함수 호출이나 묶음 괄호 뒤의 /는 나눗셈이다. 공백과 주석은 상태를 바꾸지 않는다. 외부 패키지(acorn 등) 없이 Node만으로 돈다.
  const CONTROL_PARENS=new Set(['if','while','for','with']);
  const quoted=q=>{
    let j=i+1,raw='';
    while(j<n&&src[j]!==q){if(src[j]==='\\'){raw+=src.slice(j,j+2);j+=2;continue;}if(src[j]==='\n')throw new Error('unterminated string at '+i);raw+=src[j++];}
    if(j>=n)throw new Error('unterminated string at '+i);
    out.push(decode(raw));i=j+1;
  };
  const regex=()=>{
    let j=i+1,klass=false;
    while(j<n){const c=src[j];if(c==='\\'){j+=2;continue;}if(c==='\n')throw new Error('unterminated regex at '+i);if(klass){if(c===']')klass=false;}else if(c==='[')klass=true;else if(c==='/')break;j++;}
    j++;while(j<n&&/[a-z]/i.test(src[j]))j++;i=j;
  };
  const template=()=>{
    i++;let raw='';
    while(i<n){
      const c=src[i];
      if(c==='\\'){raw+=src.slice(i,i+2);i+=2;continue;}
      if(c==='`'){i++;out.push(decode(raw));return;}
      if(c==='$'&&src[i+1]==='{'){out.push(decode(raw));raw='';i+=2;code(true);continue;}
      raw+=c;i++;
    }
    throw new Error('unterminated template');
  };
  const code=inExpression=>{
    let depth=0,regexOk=true,lastIdent='',postfix=false,afterDot=false;const parenStack=[];
    while(i<n){
      const c=src[i],next=src[i+1];
      if(/\s/.test(c)){if(c==='\n'&&postfix){regexOk=true;postfix=false;}i++;continue;}
      if(c==='/'&&next==='/'){while(i<n&&src[i]!=='\n')i++;continue;}
      if(c==='/'&&next==='*'){const e=src.indexOf('*/',i+2);if(e<0)throw new Error('unterminated comment');if(postfix&&src.slice(i,e).includes('\n')){regexOk=true;postfix=false;}i=e+2;continue;}
      postfix=false;
      if(c==="'"||c==='"'){afterDot=false;quoted(c);regexOk=false;lastIdent='';continue;}
      if(c==='`'){afterDot=false;template();regexOk=false;lastIdent='';continue;}
      if(c==='/'){
        afterDot=false;
        if(regexOk){regex();regexOk=false;lastIdent='';continue;}
        i+=next==='='?2:1;regexOk=true;lastIdent='';continue;
      }
      if(/[A-Za-z_$]/.test(c)){
        let j=i;while(j<n&&/[A-Za-z0-9_$]/.test(src[j]))j++;
        const word=src.slice(i,j),member=afterDot;i=j;afterDot=false;
        regexOk=!member&&KEYWORDS.has(word);lastIdent=member?'':word;continue;
      }
      if(/[0-9]/.test(c)||(c==='.'&&/[0-9]/.test(next))){
        afterDot=false;
        let j=i+1;while(j<n&&/[0-9A-Za-z_.]/.test(src[j]))j++;
        i=j;regexOk=false;lastIdent='';continue;
      }
      if((c==='+'||c==='-')&&next===c){afterDot=false;i+=2;regexOk=false;lastIdent='';postfix=true;continue;}
      if(c==='('){afterDot=false;parenStack.push(CONTROL_PARENS.has(lastIdent));i++;regexOk=true;lastIdent='';continue;}
      if(c===')'){afterDot=false;const wasControl=parenStack.length?parenStack.pop():false;i++;regexOk=wasControl;lastIdent='';continue;}
      if(c===']'){afterDot=false;i++;regexOk=false;lastIdent='';continue;}
      if(c==='{'){afterDot=false;depth++;i++;regexOk=true;lastIdent='';continue;}
      if(c==='}'){afterDot=false;i++;if(inExpression&&depth===0)return;depth--;regexOk=true;lastIdent='';continue;}
      if(c==='?'&&next==='.'&&!/[0-9]/.test(src[i+2]||'')){i+=2;regexOk=false;lastIdent='';afterDot=true;continue;}
      if(c==='.'&&src.startsWith('...',i)){afterDot=false;i+=3;regexOk=true;lastIdent='';continue;}
      if(c==='.'){i++;regexOk=false;lastIdent='';afterDot=true;continue;}
      // 그 밖의 연산자와 구분자(, = : [ ! & | ? ; + - * % < > ~ ^ 등) 뒤에는 새 식이 온다.
      afterDot=false;i++;regexOk=true;lastIdent='';
    }
    if(inExpression)throw new Error('unterminated template expression');
  };
  code(false);
  return out;
}
const DOT_OR_DASH=/[·—]/;

test('r3 GA3: the nested-template lexer finds every screen string, catches a planted interpunct or dash inside the nested 「신고 기각 (공개 유지)」 template, and all copy is clean',async()=>{
  const screen=await readFile(new URL('public/admin-community.js',here),'utf8'),server=await readFile(new URL('community-moderation.mjs',here),'utf8');
  const pieces=extractJsStrings(screen);
  assert.ok(pieces.some(text=>text.includes('신고 기각 (공개 유지)</button>')),'the nested template text is extracted');
  assert.ok(pieces.some(text=>text.includes('복구 (공개로 되돌리기)</button>')));
  assert.ok(pieces.some(text=>text.includes('방금 다시 읽은 원문을 확인한 뒤 한 번 더 눌러 주세요.')));
  assert.ok(!pieces.some(text=>text.includes('관리자 화면 「커뮤니티 신고」 칸')),'comments are skipped');
  // 자체 회귀: 실제 communityRowActionsMarkup의 중첩 템플릿에 가운뎃점과 줄표를 심으면 반드시 잡아야 한다.
  const fn=screen.indexOf('function communityRowActionsMarkup(');assert.ok(fn>=0);
  const target='신고 기각 (공개 유지)</button>',at=screen.indexOf(target,fn);assert.ok(at>fn,'the button lives in communityRowActionsMarkup');
  for(const mark of ['·','—','\\u00b7','\\u2014']){
    const planted=screen.slice(0,at)+'신고 기각 '+mark+' 공개 유지</button>'+screen.slice(at+target.length);
    assert.ok(extractJsStrings(planted).some(text=>DOT_OR_DASH.test(text)),'planted '+mark+' is caught');
  }
  // 깨진 옛 정규식은 같은 심은 글자를 놓쳤다(작은따옴표 사이 템플릿을 가로질러 잘못 짝짓는다). 렉서는 줄 하나에 섞인 따옴표에도 흔들리지 않는다.
  const tricky="const a = `x ${b ? `<i>${c ? '안' : '밖'}</i>` : ''} ·y`; const r = /['`]/g; const d = '끝';";
  assert.deepEqual(extractJsStrings(tricky),['x ','<i>','안','밖','</i>','',' ·y','끝']);
  // r4 GA4 + r5 GA2: 제어문 괄호 뒤의 정규식, 끼어든 주석, 묶음 괄호와 멤버 호출(obj.if) 뒤의 나눗셈을 토큰 상태로 가린다.
  assert.deepEqual(extractJsStrings('if (ok) /"/.test(text); const s = "ok·";'),['ok·']);
  assert.ok(extractJsStrings('if (ok) /"/.test(text); const s = "ok·";').some(text=>DOT_OR_DASH.test(text)),'the dot after an if-paren regex is caught');
  assert.deepEqual(extractJsStrings("const n = obj.if(8) / render('안·내') / 2;"),['안·내']);
  assert.deepEqual(extractJsStrings("const n = obj?.if(8) / render('안·내') / 2;"),['안·내']);
  assert.deepEqual(extractJsStrings("const n = obj.return / '안—내'.length;"),['안—내']);
  assert.deepEqual(extractJsStrings('if (ok) /* comment */ /"/.test(text); const s = "ok·";'),['ok·']);
  const mixed="while (a) /* comment */ /'/.test(b); const x = (a + b) / 2; const y = `안 ${c ? '—' : ''}`;";
  assert.deepEqual(extractJsStrings(mixed),['안 ','—','','']);
  assert.ok(extractJsStrings(mixed).some(text=>DOT_OR_DASH.test(text)),'the dash after a while-paren regex and a division is caught');
  assert.deepEqual(extractJsStrings('for (;;) /"/.test(c); const t = "끝";'),['끝']);
  assert.deepEqual(extractJsStrings('const h = f(a) / 2 / g; const t = "나눗셈";'),['나눗셈']);
  assert.deepEqual(extractJsStrings('const k = x++ / 2; const z = "뒤";'),['뒤']);
  assert.deepEqual(extractJsStrings('x++\n/"/.test(q); const w = "새 문장";'),['새 문장']);
  assert.deepEqual(extractJsStrings('const v = a[0] / 2, u = 10 / 5; return /"/.test(v) ? "참" : "거짓";'),['참','거짓']);
  for(const text of pieces)assert.ok(!DOT_OR_DASH.test(text),text);
  for(const text of extractJsStrings(server))assert.ok(!DOT_OR_DASH.test(text),text);
  for(const text of [...Object.values(COMMUNITY_RESULT_MESSAGES),...Object.values(COMMUNITY_OP_LABELS),...Object.values(REPORT_REASONS)])assert.ok(!DOT_OR_DASH.test(text),text);
  const codes=[...server.matchAll(/^\s{2}([A-Z][A-Z0-9_]+):'/gm)].map(match=>match[1]);
  assert.ok(codes.includes('VALIDATION_ERROR')&&codes.includes('STATE_CHANGED')&&codes.length>20);
  for(const op of [null,...Object.keys(COMMUNITY_OPS)])for(const code of [...codes,'UNKNOWN_CODE'])assert.ok(!DOT_OR_DASH.test(communityMessage(code,op)),op+':'+code);
});

test('r3 GA3: every rendered community screen state, window and receipt shows no interpunct or dash to the operator',async()=>{
  const ids4={visible:'10000000-0000-4000-8000-000000000001',blinded:'10000000-0000-4000-8000-000000000002',deleted:'10000000-0000-4000-8000-000000000003',deleted_by_admin:'10000000-0000-4000-8000-000000000004'};
  const rows=Object.entries(ids4).map(([state,id])=>report({targetId:id,state,editedAt:null,blindedAt:state==='blinded'?'2026-12-01T01:00:00Z':null,reasons:[{reason:'pii',count:1},{reason:'illegal',count:1},{reason:'other',count:1}],...(state==='deleted'?{title:null,preview:null}:{})}));
  const purgedAppealId='dddddddd-5555-4ddd-8ddd-dddddddddddd';
  const queue=queueBody({reports:[...rows,report({targetId:'10000000-0000-4000-8000-000000000005',state:'visible',reasons:[{reason:'spam',count:1}]})],appeals:[appeal(),appeal({id:purgedAppealId,purged:true})],
    audit:['takedown_pii','restore','delete','sanction','resolve_appeal','dismiss_reports','auto_blind','unknown_action'].map((action,index)=>({id:String(index+1),actorId:index%2?null:ids.one,action,target:'post:'+postId.slice(0,8),at:'2026-12-04T00:00:00Z',note:'메모',...(index===0?{bodySha256:sha}:{})}))});
  const s=await loadScreen({queue,reply:body=>{
    if(body.op==='inspect')return readCommunityResponse('inspect',200,inspectBody({target:{...inspectBody().target,id:body.targetId,state:'blinded',editedAt:'2026-12-04T03:00:00.000Z'}}));
  }});
  useForm(s);await s.context.adminCommunityLoad();await s.context.adminCommunityLoadSummary();
  const shown=[];const keep=html=>shown.push(String(html));
  for(const view of ['reports','appeals','audit']){s.community.view=view;keep(s.context.adminCommunityPanelMarkup());}
  s.community.view='reports';
  keep(s.context.adminCommunityAlertMarkup());keep(s.context.adminCommunityTabLabel());
  assert.ok(s.context.adminCommunityAlertMarkup().includes('72시간 넘음'),'the top warning is rendered');
  for(const label of ['신고 기각 (공개 유지)','복구 (공개로 되돌리기)','남은 신고 닫기','일반 정책 삭제','즉시 파기','작성자 제재'])assert.ok(shown[0].includes(label),label);
  await s.context.communityInspect('post:'+ids4.blinded);keep(s.modals.at(-1).body);
  const open=async(kind,key,options)=>{s.community.pending=null;s.context.communityOpen(kind,key,options);await s.community.pending?.editedAtTask;await tick();s.context.communityRenderConfirm();};
  await open('dismiss','post:'+ids4.visible);assert.match(s.modals.at(-1).title,/신고 기각/);
  await open('dismiss','post:'+ids4.deleted);assert.match(s.modals.at(-1).title,/남은 신고 닫기/);
  await open('restore','post:'+ids4.blinded);assert.match(s.modals.at(-1).title,/복구/);
  await open('restore','post:'+ids4.deleted_by_admin);
  await open('delete','post:'+ids4.blinded);
  await open('sanction','post:'+ids4.blinded);
  // 원문 재조회가 붙는 즉시 파기: 대기열 줄에 고친 시각 칸이 없다.
  await open('takedown','post:10000000-0000-4000-8000-000000000005');assert.equal(s.community.pending.inspected,true);assert.ok(s.modals.at(-1).body.includes('방금 다시 읽은 최신 원문'));
  // 복구와 공개 유지도 원문 재조회를 거친다.
  const noStamp=await loadScreen({queue:queueBody({reports:[report({state:'blinded'})]}),reply:body=>body.op==='inspect'?freshInspect({state:'blinded'}):undefined});
  await noStamp.context.adminCommunityLoad();noStamp.context.communityOpen('restore','post:'+postId);await noStamp.community.pending.editedAtTask;
  assert.ok(noStamp.modals.at(-1).body.includes('방금 다시 읽은 최신 원문'));
  noStamp.community.pending.editedAtError='원문 상태를 확인하지 못했어요. 잠시 뒤 다시 해 주세요.';noStamp.community.pending.checkingEditedAt=true;noStamp.context.communityRenderConfirm();
  for(const modal of noStamp.modals)keep(modal.title+' '+modal.subtitle+' '+modal.body);
  await open('appeal-accept',appealId);await open('appeal-accept',purgedAppealId);assert.ok(s.modals.at(-1).body.includes('이미 영구 파기됐어요'));
  await open('appeal-reject',appealId);
  // 잠긴 창 문구: 다시 로그인, 그사이 바뀜, 결과 모름, 즉시 파기로 넘어가기.
  const p=s.community.pending;
  for(const patch of [{code:'REAUTH_REQUIRED',error:''},{stale:true,code:'STATE_CHANGED',error:''},{uncertain:true,error:''}]){Object.assign(p,{stale:false,uncertain:false,code:null,error:''},patch);s.context.communityRenderConfirm();}
  await open('dismiss','post:'+ids4.deleted);Object.assign(s.community.pending,{code:'TAKEDOWN_REQUIRED',error:'개인정보나 불법 신고가 남아 있어 신고만 닫을 수 없어요.'});s.context.communityRenderConfirm();
  assert.ok(s.modals.at(-1).body.includes('즉시 파기로 처리하기'));
  // 파기 영수증 네 가지.
  await open('takedown','post:'+ids4.blinded);
  for(const receipt of [{purgedAt:'2026-12-05T01:02:03Z',bodySha256:sha,alreadyPurged:false},{purgedAt:'2026-12-05T01:02:03Z',bodySha256:sha,alreadyPurged:true},{purgedAt:'2026-12-05T01:02:03Z',bodySha256:null,alreadyPurged:true},{purgedAt:null,bodySha256:null,alreadyPurged:true}]){
    s.community.pending.receipt=receipt;s.context.communityRenderConfirm();
    keep(s.context.communityDoneText(s.community.pending,receipt)+s.context.communityReceiptNote(receipt));
  }
  for(const modal of s.modals)keep(modal.title+' '+modal.subtitle+' '+modal.body);
  // 알림 문구도 모두 본다.
  for(const result of [{resolution:'dismissed'},{resolution:'author_deleted'},{resolution:'mystery'},{}])keep(s.context.communityDoneText({op:'dismiss_reports',row:{state:'visible'}},result));
  for(const op of ['restore','delete','sanction'])keep(s.context.communityDoneText({op},{ok:true}));
  for(const decision of ['accepted','rejected'])for(const restored of [true,false])keep(s.context.communityDoneText({op:'resolve_appeal',payload:{decision}},{restored}));
  keep(s.notes.join('\n'));
  const visibleText=html=>html.replace(/<[^>]*>/g,' ').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/&amp;/g,'&');
  assert.ok(shown.length>40,'many states were rendered: '+shown.length);
  for(const html of shown){const text=visibleText(html);assert.ok(!DOT_OR_DASH.test(text),text.slice(Math.max(0,text.search(DOT_OR_DASH)-60),text.search(DOT_OR_DASH)+60));}
});

test('r3 GA1, GA4 and GA6: queue and overdue_summary both need a timezone ISO generatedAt, and the screen keeps one summary state that only a later aggregation replaces',async()=>{
  const fail=(op,body)=>{try{readCommunityResponse(op,200,body);return null;}catch(error){return error.status+':'+error.code;}};
  const summaryBody=extra=>({ok:true,summary:{openReports:1,overdue:1,openAppeals:0},...extra});
  for(const generatedAt of [undefined,null,'','2026-12-05T00:00:00','2026-12-05 00:00:00Z','2026-12-05','yesterday',12,'2026-12-05T00:00:00+0900','2026-13-45T00:00:00Z']){
    const extra=generatedAt===undefined?{}:{generatedAt};
    const queue=queueBody(extra);if(generatedAt===undefined)delete queue.generatedAt;
    assert.equal(fail('queue',queue),'503:COMMUNITY_UNAVAILABLE','queue '+String(generatedAt));
    assert.equal(fail('overdue_summary',summaryBody(extra)),'503:COMMUNITY_UNAVAILABLE','summary '+String(generatedAt));
  }
  for(const generatedAt of ['2026-12-05T00:00:00Z','2026-12-05T09:00:00+09:00','2026-12-05T00:00:00.123456+00:00','2026-12-05T00:00:00.1Z']){
    assert.equal(readCommunityResponse('queue',200,queueBody({generatedAt})).generatedAt,generatedAt);
    assert.deepEqual(readCommunityResponse('overdue_summary',200,summaryBody({generatedAt})),{ok:true,op:'overdue_summary',generatedAt,summary:{openReports:1,overdue:1,openAppeals:0}});
  }
  // 별도 요약을 먼저(1번) 보내고 대기열을 나중에(2번) 보냈다. 대기열은 0건을 T1에 집계해 먼저 오고, 요약은 1건을 T2(> T1)에 집계해 늦게 온다.
  {
    const gates={queue:deferred(),overdue_summary:deferred()};
    const s=await loadScreen({reply:body=>gates[body.op]?.promise});
    const summarizing=s.context.adminCommunityLoadSummary(),loading=s.context.adminCommunityLoad();
    gates.queue.resolve(readCommunityResponse('queue',200,queueBody({generatedAt:'2026-12-05T00:00:01Z',summary:{openReports:0,overdue:0,openAppeals:0}})));await tick();
    assert.equal(s.context.adminCommunityOverdueCount(),0);
    gates.overdue_summary.resolve({ok:true,op:'overdue_summary',generatedAt:'2026-12-05T00:00:02Z',summary:{openReports:1,overdue:1,openAppeals:0}});await tick();
    await loading;await summarizing;
    assert.equal(s.community.summary.requestSeq<s.community.queue.seq+100,true);
    assert.equal(s.context.adminCommunityOverdueCount(),1,'the later aggregation wins even though its request started first');
    assert.ok(s.context.adminCommunityAlertMarkup().includes('72시간 넘음 1건'));
  }
  // 반대로 대기열(1번)이 1건을 T2에 집계해 먼저 오고, 요약(2번)이 0건을 T1(< T2)에 집계해 늦게 오면 0건은 버린다.
  {
    const gates={queue:deferred(),overdue_summary:deferred()};
    const s=await loadScreen({reply:body=>gates[body.op]?.promise});
    const loading=s.context.adminCommunityLoad(),summarizing=s.context.adminCommunityLoadSummary();
    gates.queue.resolve(readCommunityResponse('queue',200,queueBody({generatedAt:'2026-12-05T00:00:02Z',summary:{openReports:1,overdue:1,openAppeals:0}})));await tick();
    gates.overdue_summary.resolve({ok:true,op:'overdue_summary',generatedAt:'2026-12-05T00:00:01Z',summary:{openReports:0,overdue:0,openAppeals:0}});await tick();
    await loading;await summarizing;
    assert.equal(s.context.adminCommunityOverdueCount(),1,'an earlier aggregation never replaces a later one, whatever the request order');
    assert.ok(s.context.adminCommunityAlertMarkup().includes('72시간 넘음 1건'));
  }
  // 집계 시각이 없거나 꼴이 틀린 요약은 지금의 최신 요약을 덮지 못한다. 요약의 정본은 summary.data 하나다.
  const s=await loadScreen();await s.context.adminCommunityLoad();
  const latest=s.community.summary.data;assert.ok(latest&&latest.overdue===2);
  for(const generatedAt of [undefined,null,'2026-12-09T00:00:00','not a time']){
    assert.equal(s.context.communityNoteSummary({openReports:0,overdue:0,openAppeals:0},{...(generatedAt===undefined?{}:{generatedAt}),requestSeq:999}),false,String(generatedAt));
    assert.equal(s.community.summary.data,latest);
  }
  assert.equal(s.context.communityNoteSummary({openReports:3,overdue:3,openAppeals:0},{generatedAt:'2026-12-09T00:00:00Z',requestSeq:0}),true,'a later aggregation is taken');
  assert.equal(s.context.adminCommunityOverdueCount(),3);
  // 대기열 응답의 summary는 따로 보지 않는다.
  s.community.queue.data={...s.community.queue.data,summary:{openReports:9,overdue:9,openAppeals:0}};
  assert.equal(s.context.adminCommunityOverdueCount(),3);
  s.community.summary.data=null;assert.equal(s.context.communityCurrentSummary(),null,'no fallback to queue.data.summary');
  s.context.resetAdminCommunity();
  assert.deepEqual(plain({data:s.community.summary.data,generatedAt:s.community.summary.generatedAt,requestSeq:s.community.summary.requestSeq}),{data:null,generatedAt:null,requestSeq:0});
});

test('r3 GA2 and GA5 proxy: restore and dismiss_reports need expectedState and expectedEditedAt; wrong states are 400, null and ISO stamps pass',()=>{
  const restore={op:'restore',targetType:'post',targetId:postId,reason:'다시 보니 괜찮아요',expectedState:'blinded',expectedEditedAt:null,confirm:true};
  const dismiss={op:'dismiss_reports',targetType:'post',targetId:postId,reason:'문제없음',expectedState:'visible',expectedEditedAt:null,confirm:true};
  const result=input=>{try{parseCommunityAdminRequest(input);return 'ok';}catch(error){return error.status+':'+error.code+':'+error.message;}};
  for(const [base,message]of [[restore,'되살릴 글의 상태와 고친 시각을 확인하지 못했어요. 대기열을 새로 불러온 뒤 다시 해 주세요.'],[dismiss,'신고를 닫을 글의 상태와 고친 시각을 확인하지 못했어요. 대기열을 새로 불러온 뒤 다시 해 주세요.']]){
    for(const key of ['expectedState','expectedEditedAt']){
      const {[key]:dropped,...missing}=base;assert.ok(dropped!==undefined||key==='expectedEditedAt');
      assert.equal(result(missing),'400:VALIDATION_ERROR:'+message,base.op+' without '+key);
      assert.equal(result({...base,[key]:undefined}),'400:VALIDATION_ERROR:'+message,base.op+' with undefined '+key);
    }
    assert.ok(!DOT_OR_DASH.test(message));
    for(const stamp of [null,'2026-12-04T03:00:00.000Z','2026-12-04T12:00:00+09:00','2026-12-04T03:00:00.123456+00:00'])assert.equal(result({...base,expectedEditedAt:stamp}),'ok',base.op+' '+stamp);
    for(const stamp of ['2026-12-04','2026-12-04T03:00:00','yesterday',0,false])assert.match(result({...base,expectedEditedAt:stamp}),/^400:COMMUNITY_INVALID_REQUEST/,base.op+' '+stamp);
  }
  for(const state of ['blinded','deleted_by_admin'])assert.equal(result({...restore,expectedState:state}),'ok');
  for(const state of ['visible','deleted','gone',null,''])assert.match(result({...restore,expectedState:state}),/^400:COMMUNITY_INVALID_REQUEST/,'restore '+state);
  for(const state of ['visible','deleted'])assert.equal(result({...dismiss,expectedState:state}),'ok');
  for(const state of ['blinded','deleted_by_admin','gone',null,''])assert.match(result({...dismiss,expectedState:state}),/^400:COMMUNITY_INVALID_REQUEST/,'dismiss '+state);
  assert.deepEqual(parseCommunityAdminRequest({...restore,expectedState:'deleted_by_admin',expectedEditedAt:'2026-12-04T03:00:00.000Z'}).payload,{action:'restore',targetType:'post',targetId:postId,reason:'다시 보니 괜찮아요',expectedState:'deleted_by_admin',expectedEditedAt:'2026-12-04T03:00:00.000Z'});
  // 커뮤니티 서버가 VALIDATION_ERROR를 돌려줘도 op에 맞는 안내가 나온다. 즉시 파기 안내는 그대로다.
  assert.match(readCommunityErrorMessage('restore',400,'VALIDATION_ERROR'),/되살릴 글의 상태/);
  assert.match(readCommunityErrorMessage('takedown_pii',400,'VALIDATION_ERROR'),/파기할 글이 그사이 고쳐졌는지/);
  assert.match(readCommunityErrorMessage('dismiss_reports',409,'STATE_CHANGED'),/새로 불러온/);
});

test('r3 GA2 and GA5 screen: dismiss and restore send expectedState and expectedEditedAt, and a 409 STATE_CHANGED locks the window with a reload button',async()=>{
  const visibleId='20000000-0000-4000-8000-000000000001',deletedId='20000000-0000-4000-8000-000000000002',blindedId='20000000-0000-4000-8000-000000000003',adminDeletedId='20000000-0000-4000-8000-000000000004';
  const stamp='2026-12-03T00:00:00.000Z';
  const queue=queueBody({reports:[report({targetId:visibleId,state:'visible',blindedAt:null,editedAt:stamp}),report({targetId:deletedId,state:'deleted',title:null,preview:null,blindedAt:null,editedAt:null}),report({targetId:blindedId,state:'blinded',editedAt:stamp}),report({targetId:adminDeletedId,state:'deleted_by_admin',editedAt:null})]});
  const s=await loadScreen({queue});useForm(s);await s.context.adminCommunityLoad();
  const send=async(kind,id,reason)=>{s.community.pending=null;s.context.communityOpen(kind,'post:'+id);const p=s.community.pending;await s.context.communitySubmit(formOf({reason}));return [p,s.calls.at(-2)];};
  // 마지막 호출은 성공 뒤 대기열 새로고침이라 그 앞이 쓰기다.
  let [p,sent]=await send('dismiss',visibleId,'문제없음');
  assert.deepEqual(plain(sent),{op:'dismiss_reports',targetType:'post',targetId:visibleId,expectedState:'visible',expectedEditedAt:stamp,reason:'문제없음',confirm:true});
  assert.ok(s.notes.includes('신고를 기각했어요. 글은 공개된 채로 둬요.'));
  [p,sent]=await send('dismiss',deletedId,'작성자가 지운 글이에요');
  assert.deepEqual(plain(sent),{op:'dismiss_reports',targetType:'post',targetId:deletedId,expectedState:'deleted',expectedEditedAt:null,reason:'작성자가 지운 글이에요',confirm:true});
  assert.equal(s.notes.at(-1),'작성자가 지운 글의 남은 신고를 닫았어요.');
  [p,sent]=await send('restore',blindedId,'다시 보니 괜찮아요');
  assert.deepEqual(plain(sent),{op:'restore',targetType:'post',targetId:blindedId,expectedState:'blinded',expectedEditedAt:stamp,reason:'다시 보니 괜찮아요',confirm:true});
  [p,sent]=await send('restore',adminDeletedId,'다시 보니 괜찮아요');
  assert.deepEqual(plain(sent),{op:'restore',targetType:'post',targetId:adminDeletedId,expectedState:'deleted_by_admin',expectedEditedAt:null,reason:'다시 보니 괜찮아요',confirm:true});
  assert.equal(p.stale,false);
  // 블라인드 글 복구 창을 연 사이 다른 운영자가 지웠다: 커뮤니티 서버가 409 STATE_CHANGED를 돌려준다.
  const r=await loadScreen({queue,reply:body=>{if(body.op==='restore')throw screenError(409,'STATE_CHANGED','그사이 글의 상태가 바뀌었어요. 대기열을 새로 불러온 뒤 다시 해 주세요.');}});
  useForm(r);await r.context.adminCommunityLoad();
  r.context.communityOpen('restore','post:'+blindedId);await r.context.communitySubmit(formOf({reason:'다시 보니 괜찮아요'}));
  assert.equal(r.calls.filter(item=>item.op==='restore').length,1);
  assert.equal(r.community.pending.stale,true);assert.equal(r.community.pending.code,'STATE_CHANGED');
  const body=r.modals.at(-1).body;
  assert.ok(body.includes('data-community-action="refresh-close"')&&body.includes('대기열 새로 불러오기'));assert.match(body,/data-community-submit disabled/);
  await r.context.communitySubmit(formOf({reason:'다시 보니 괜찮아요'}));
  assert.equal(r.calls.filter(item=>item.op==='restore').length,1,'a stale window never sends again');
  // 판 확인 값 없이는 보내지 않는다.
  r.community.pending=null;r.context.communityOpen('restore','post:'+adminDeletedId);delete r.community.pending.payload.expectedState;
  await r.context.communitySubmit(formOf({reason:'다시 보니 괜찮아요'}));
  assert.equal(r.calls.filter(item=>item.op==='restore').length,1);assert.match(r.modals.at(-1).body,/상태와 고친 시각을 확인하지 못했어요/);
});

test('r3 GA2 and GA5 screen: without editedAt the restore and dismiss windows read inspect first, lock as stale when the state moved, and pause once to show the fresh body',async()=>{
  for(const [kind,from,to,op]of [['dismiss','visible','deleted','dismiss_reports'],['dismiss','visible','blinded','dismiss_reports'],['restore','blinded','deleted_by_admin','restore'],['restore','blinded','deleted','restore']]){
    const s=await loadScreen({queue:queueBody({reports:[report({state:from,blindedAt:from==='blinded'?'2026-12-01T01:00:00Z':null})]}),reply:body=>{
      if(body.op==='inspect')return freshInspect({state:to,...(to==='deleted'||to==='deleted_by_admin'?{title:null,body:null,meta:null,bodyPurged:true}:{})});
    }});
    useForm(s);await s.context.adminCommunityLoad();
    s.context.communityOpen(kind,'post:'+postId);
    const p=s.community.pending;assert.equal(p.op,op);assert.equal(p.checkingEditedAt,true);
    assert.match(s.modals.at(-1).body,/data-community-submit disabled/,'no write while checking');
    assert.ok(s.modals.at(-1).body.includes('원문이 그사이 고쳐졌는지 확인하는 중이에요.'));
    assert.equal(await p.editedAtTask,false,from+' to '+to);
    assert.equal(p.stale,true);assert.equal(p.code,'STATE_CHANGED');assert.equal(p.payload.expectedState,from,'the expected state is never overwritten');
    assert.equal(p.payload.expectedEditedAt,undefined);assert.equal(p.inspected,undefined);
    assert.ok(s.modals.at(-1).body.includes('refresh-close'));assert.match(s.modals.at(-1).body,/data-community-submit disabled/);
    await s.context.communitySubmit(formOf({reason:'다시 보니 괜찮아요'}));
    assert.ok(!s.calls.some(item=>item.op===op),'nothing is sent for '+from+' to '+to);
  }
  // 상태가 같으면 방금 읽은 원문과 고친 시각을 채운다. 창을 연 직후 확인이 끝났으면 바로 보낸다.
  const ok=await loadScreen({queue:queueBody({reports:[report({state:'blinded'})]}),reply:body=>body.op==='inspect'?freshInspect({state:'blinded'}):undefined});
  useForm(ok);await ok.context.adminCommunityLoad();
  ok.context.communityOpen('restore','post:'+postId);await ok.community.pending.editedAtTask;
  assert.equal(ok.community.pending.inspected,true);assert.ok(ok.modals.at(-1).body.includes('방금 다시 읽은 최신 원문'));
  assert.ok(ok.modals.at(-1).body.includes('최신 본문 &lt;img'),'escaped');assert.ok(!/data-community-submit disabled/.test(ok.modals.at(-1).body));
  await ok.context.communitySubmit(formOf({reason:'다시 보니 괜찮아요'}));
  assert.deepEqual(plain(ok.calls.find(item=>item.op==='restore')),{op:'restore',targetType:'post',targetId:postId,expectedState:'blinded',expectedEditedAt:'2026-12-04T03:00:00.000Z',reason:'다시 보니 괜찮아요',confirm:true});
  // 창을 연 직후 확인이 실패했고 제출이 원문을 처음 읽게 됐으면, 그 원문을 보여 주고 한 번 멈춘다.
  let fails=true;
  const pause=await loadScreen({queue:queueBody({reports:[report({state:'visible',blindedAt:null})]}),reply:body=>{if(body.op==='inspect'){if(fails)throw screenError(503,'COMMUNITY_UNAVAILABLE','커뮤니티 서버에 연결하지 못했어요.');return freshInspect({state:'visible'});}}});
  useForm(pause);await pause.context.adminCommunityLoad();
  pause.context.communityOpen('dismiss','post:'+postId);await tick();
  assert.match(pause.modals.at(-1).body,/연결하지 못했어요/);assert.ok(pause.modals.at(-1).body.includes('확인 단추를 다시 누르면 한 번 더 확인해요.'));
  fails=false;
  await pause.context.communitySubmit(formOf({reason:'문제없음'}));
  assert.ok(!pause.calls.some(item=>item.op==='dismiss_reports'),'the first submit only shows the fresh body');
  assert.ok(pause.modals.at(-1).body.includes('방금 다시 읽은 원문을 확인한 뒤 한 번 더 눌러 주세요.'));assert.ok(pause.modals.at(-1).body.includes('방금 다시 읽은 최신 원문'));
  assert.ok(pause.modals.at(-1).body.includes('value="문제없음"'),'the typed reason stays');
  await pause.context.communitySubmit(formOf({reason:'문제없음'}));
  assert.deepEqual(plain(pause.calls.find(item=>item.op==='dismiss_reports')),{op:'dismiss_reports',targetType:'post',targetId:postId,expectedState:'visible',expectedEditedAt:'2026-12-04T03:00:00.000Z',reason:'문제없음',confirm:true});
});

test('r3 GA2 and GA5 screen: the SYNK ID reauth restore keeps expectedState and expectedEditedAt and locks as stale when the row moved meanwhile',async()=>{
  const stamp='2026-12-03T00:00:00.000Z';
  const s=await loadScreen({queue:queueBody({reports:[report({state:'blinded',editedAt:stamp})]})});useForm(s);await s.context.adminCommunityLoad();
  s.context.communityOpen('restore','post:'+postId);
  await s.context.communityReauth({disabled:false,closest:()=>formOf({reason:'다시 보니 괜찮아요'})});
  const raw=s.storage.get('synk.admin.community.pending');const saved=JSON.parse(raw).pending;
  assert.deepEqual({op:saved.op,state:saved.expectedState,editedAt:saved.expectedEditedAt,reason:saved.reason},{op:'restore',state:'blinded',editedAt:stamp,reason:'다시 보니 괜찮아요'});
  const back=async row=>{const b=await loadScreen({queue:queueBody({reports:[row]})});useForm(b);b.storage.set('synk.admin.community.pending',raw);assert.equal(b.context.adminCommunityEnter(),true);await tick();return b;};
  // 그대로면 저장한 값으로 되살리고 보낸다.
  const same=await back(report({state:'blinded',editedAt:stamp}));
  assert.deepEqual(plain(same.community.pending.payload),{targetType:'post',targetId:postId,expectedState:'blinded',expectedEditedAt:stamp});assert.equal(same.community.pending.stale,false);
  await same.context.communitySubmit(formOf({reason:'다시 보니 괜찮아요'}));
  assert.deepEqual(plain(same.calls.find(item=>item.op==='restore')),{op:'restore',targetType:'post',targetId:postId,expectedState:'blinded',expectedEditedAt:stamp,reason:'다시 보니 괜찮아요',confirm:true});
  // 상태가 바뀌었거나(운영자 삭제) 고친 시각이 바뀌었으면 새 줄 값으로 덮지 않고 잠근다.
  for(const row of [report({state:'deleted_by_admin',editedAt:stamp}),report({state:'blinded',editedAt:'2026-12-04T09:00:00.000Z'})]){
    const moved=await back(row);const p=moved.community.pending;
    assert.equal(p.stale,true,row.state+' '+row.editedAt);assert.equal(p.code,'STATE_CHANGED');
    assert.equal(p.payload.expectedState,'blinded');assert.equal(p.payload.expectedEditedAt,stamp,'saved values are kept, not replaced by the fresh row');
    assert.ok(moved.modals.at(-1).body.includes('refresh-close'));assert.match(moved.modals.at(-1).body,/data-community-submit disabled/);
    await moved.context.communitySubmit(formOf({reason:'다시 보니 괜찮아요'}));
    assert.ok(!moved.calls.some(item=>item.op==='restore'));
  }
  // 공개 유지(dismiss_reports)도 같다.
  const v=await loadScreen({queue:queueBody({reports:[report({state:'visible',blindedAt:null,editedAt:null})]})});useForm(v);await v.context.adminCommunityLoad();
  v.context.communityOpen('dismiss','post:'+postId);
  await v.context.communityReauth({disabled:false,closest:()=>formOf({reason:'문제없음'})});
  const rawDismiss=v.storage.get('synk.admin.community.pending');
  assert.deepEqual((({expectedState,expectedEditedAt})=>({expectedState,expectedEditedAt}))(JSON.parse(rawDismiss).pending),{expectedState:'visible',expectedEditedAt:null});
  const gone=await loadScreen({queue:queueBody({reports:[report({state:'deleted',title:null,preview:null,blindedAt:null,editedAt:null})]})});
  gone.storage.set('synk.admin.community.pending',rawDismiss);gone.context.adminCommunityEnter();await tick();
  assert.equal(gone.community.pending.stale,true);assert.equal(gone.community.pending.payload.expectedState,'visible');
});

test('r3 GA2: the dismiss_reports toast follows the server resolution, never the state the window was opened with',async()=>{
  const s=await loadScreen({queue:queueBody({reports:[report({state:'visible',blindedAt:null,editedAt:null})]}),reply:body=>body.op==='dismiss_reports'?{ok:true,op:'dismiss_reports',closed:1,resolution:'author_deleted'}:undefined});
  useForm(s);await s.context.adminCommunityLoad();
  s.context.communityOpen('dismiss','post:'+postId);assert.equal(s.context.communityDismiss(s.community.pending),true,'opened as keep public');
  await s.context.communitySubmit(formOf({reason:'문제없음'}));
  assert.equal(s.notes.at(-1),'작성자가 지운 글의 남은 신고를 닫았어요.');
  assert.ok(!s.notes.some(note=>note.includes('공개된 채로')),'never claims the post stays public');
  const p={op:'dismiss_reports',row:{state:'visible'}};
  assert.equal(s.context.communityDoneText(p,{resolution:'author_deleted'}),'작성자가 지운 글의 남은 신고를 닫았어요.');
  assert.equal(s.context.communityDoneText(p,{resolution:'dismissed'}),'신고를 기각했어요. 글은 공개된 채로 둬요.');
  for(const result of [{resolution:'mystery'},{},null,undefined,{resolution:null}]){
    const text=s.context.communityDoneText(p,result);assert.equal(text,'남은 신고를 닫았어요.');assert.ok(!text.includes('공개된 채로'));
  }
  assert.equal(s.context.communityDoneText({op:'dismiss_reports',row:{state:'deleted'}},{resolution:'dismissed'}),'신고를 기각했어요. 글은 공개된 채로 둬요.','the server answer decides');
});

/* GPT 검수 r4 지적(GA1~GA7) 회귀 시험. GA3은 위 종단간 시험, GA4는 r3 GA3 렉서 시험 안의 자체 회귀가 맡는다. */

test('r4 GA1 and r5 GA1/GA4: communityOverdueSchedule honors explicit on/off independently of schedule:false and starts a periodic timer when needed',async t=>{
  const eightIso=new Date(lastKstHour(8)).toISOString(),tenIso=new Date(lastKstHour(10)).toISOString();
  // ① schedule:false, communityOverdueSchedule 미지정이면 시작 점검도 주기 점검도 돌지 않는다.
  {
    const f=await fixture(t,okCentral,{communityOverdueCheckToken:'synthetic-overdue-check-token',clock:()=>tenIso});
    for(let k=0;k<5;k++)await tick();
    assert.equal(f.calls.length,0,'default off when schedule:false');
    assert.equal(f.app.store.all('ownerAlerts').filter(row=>row.action==='community-overdue').length,0);
    const done=await f.app.scanCommunityOverdue(tenIso);
    assert.equal(done.checked,true);assert.deepEqual(f.calls.at(-1).body,{action:'overdue_summary'});
  }
  // ② schedule:true, communityOverdueSchedule:false면 관리자가 끈 커뮤니티 점검은 시작·주기 모두 돌지 않는다(r5 GA1).
  {
    const timers=[],orig=globalThis.setInterval;
    t.mock.method(globalThis,'setInterval',(cb,ms,...a)=>{const h=orig(cb,ms,...a);timers.push({cb,ms,h});return h;});
    const f=await fixture(t,okCentral,{schedule:true,communityOverdueSchedule:false,communityOverdueCheckToken:'synthetic-overdue-check-token',clock:()=>tenIso});
    for(let k=0;k<5;k++)await tick();
    assert.equal(f.calls.length,0,'explicit communityOverdueSchedule:false blocks startup check');
    assert.equal(f.app.store.all('ownerAlerts').filter(row=>row.action==='community-overdue').length,0);
    // checkResearch(30초 주기)가 돌아도 커뮤니티 점검은 호출되지 않는다.
    const research=timers.find(row=>row.cb.name==='checkResearch');assert.ok(research);
    await research.cb();for(let k=0;k<5;k++)await tick();
    assert.equal(f.calls.length,0,'explicit communityOverdueSchedule:false blocks periodic check');
    t.mock.restoreAll();
  }
  // ③ schedule:false, communityOverdueSchedule:true면 시작 점검뿐 아니라 독립 10분 주기도 등록돼 가동 중 72시간을 넘긴 신고를 자동 알림한다(r4 GA1, r5 GA4).
  {
    const timers=[],orig=globalThis.setInterval;
    t.mock.method(globalThis,'setInterval',(cb,ms,...a)=>{const h=orig(cb,ms,...a);timers.push({cb,ms,h});return h;});
    let nowIso=eightIso;
    const f=await fixture(t,okCentral,{schedule:false,communityOverdueSchedule:true,communityOverdueCheckToken:'synthetic-overdue-check-token',clock:()=>nowIso});
    for(let k=0;k<5;k++)await tick();
    assert.equal(f.calls.length,0,'before 9 KST startup skips without network call');
    const periodic=timers.find(row=>row.ms===10*60_000);assert.ok(periodic,'independent 10-minute timer registered when schedule:false');
    // 가동 중 10시가 되어 72시간 넘은 신고가 생기면 주기 콜백이 알림을 저장한다.
    nowIso=tenIso;
    periodic.cb();
    for(let k=0;k<20;k++)await tick();
    assert.equal(f.calls.length,1,'periodic callback called overdue_summary');
    assert.equal(f.app.store.all('ownerAlerts').filter(row=>row.action==='community-overdue').length,1,'owner alert recorded by periodic check');
    t.mock.restoreAll();
  }
});

test('r4 GA5, GA6 and GA7: summaries compare generatedAt in BigInt nanoseconds across time zones, ties fall to the later request, and impossible dates or offsets are refused by the proxy and the screen',async t=>{
  const summaryAnswer=(generatedAt,overdue)=>({ok:true,op:'overdue_summary',generatedAt,summary:{openReports:overdue,overdue,openAppeals:0}});
  const queueAnswer=(generatedAt,overdue)=>readCommunityResponse('queue',200,queueBody({generatedAt,summary:{openReports:overdue,overdue,openAppeals:0}}));
  // 요약(1번, .123900Z, 1건)이 늦게 오고 대기열(2번, .123100Z, 0건)이 먼저 와도 마이크로초가 더 늦은 1건을 쓴다. 밀리초로는 같은 시각이다.
  {
    const gates={queue:deferred(),overdue_summary:deferred()};
    const s=await loadScreen({reply:body=>gates[body.op]?.promise});
    const summarizing=s.context.adminCommunityLoadSummary(),loading=s.context.adminCommunityLoad();
    gates.queue.resolve(queueAnswer('2026-12-05T00:00:00.123100Z',0));await tick();
    assert.equal(s.context.adminCommunityOverdueCount(),0);
    gates.overdue_summary.resolve(summaryAnswer('2026-12-05T00:00:00.123900Z',1));await tick();
    await loading;await summarizing;
    assert.equal(s.context.adminCommunityOverdueCount(),1,'the later microsecond aggregation wins although its request started first');
  }
  // 반대로 대기열(1번, .123900Z, 1건)이 먼저 오고 요약(2번, .123100Z, 0건)이 늦게 오면 0건은 버린다.
  {
    const gates={queue:deferred(),overdue_summary:deferred()};
    const s=await loadScreen({reply:body=>gates[body.op]?.promise});
    const loading=s.context.adminCommunityLoad(),summarizing=s.context.adminCommunityLoadSummary();
    gates.queue.resolve(queueAnswer('2026-12-05T00:00:00.123900Z',1));await tick();
    gates.overdue_summary.resolve(summaryAnswer('2026-12-05T00:00:00.123100Z',0));await tick();
    await loading;await summarizing;
    assert.equal(s.context.adminCommunityOverdueCount(),1,'an earlier microsecond aggregation never replaces a later one');
  }
  // 같은 순간을 다른 시간대로 적으면 동률이고, 나중에 보낸 요청이 이긴다. 도착 순서는 보지 않는다.
  for(const [first,arrive] of [['summary',['queue','summary']],['summary',['summary','queue']],['queue',['queue','summary']],['queue',['summary','queue']]]){
    const gates={queue:deferred(),overdue_summary:deferred()};
    const s=await loadScreen({reply:body=>gates[body.op]?.promise});
    const started=first==='summary'?[s.context.adminCommunityLoadSummary(),s.context.adminCommunityLoad()]:[s.context.adminCommunityLoad(),s.context.adminCommunityLoadSummary()];
    const answers={queue:queueAnswer('2026-12-05T00:00:00.123456Z',first==='summary'?4:3),summary:summaryAnswer('2026-12-05T09:00:00.123456+09:00',first==='summary'?3:4)};
    for(const name of arrive){gates[name==='summary'?'overdue_summary':'queue'].resolve(answers[name]);await tick();}
    await Promise.all(started);
    assert.equal(s.context.adminCommunityOverdueCount(),4,'the request started last wins: '+first+' started first, arrival '+arrive.join(' then '));
  }
  const s=await loadScreen();
  const nanos=s.context.communityIsoNanos;
  assert.equal(nanos('2026-12-05T00:00:00.123456Z'),nanos('2026-12-05T09:00:00.123456+09:00'));
  assert.equal(nanos('2026-12-05T00:00:00.123456789Z')-nanos('2026-12-05T00:00:00.123456788Z'),1n,'nanoseconds survive');
  assert.ok(nanos('2026-12-05T00:00:00.123900Z')>nanos('2026-12-05T00:00:00.123100Z'));
  // r5 GA3: 두 자리 연도(0000~0099)도 Date.UTC의 1900 보정 없이 그대로 검증하고 비교한다.
  assert.equal(readCommunityResponse('overdue_summary',200,{ok:true,generatedAt:'0099-01-01T00:00:00Z',summary:{openReports:0,overdue:0,openAppeals:0}}).generatedAt,'0099-01-01T00:00:00Z');
  assert.notEqual(nanos('0099-01-01T00:00:00Z'),null);
  assert.ok(nanos('0099-01-01T00:00:00Z')<nanos('1999-01-01T00:00:00Z'),'year 99 is not mapped to 1999');
  assert.equal(nanos('0099-02-29T00:00:00Z'),null,'year 99 is not a leap year');
  assert.equal(nanos('2026-12-04T15:30:00-08:30'),nanos('2026-12-05T00:00:00Z'));
  // 달력에 없는 날과 틀린 시간대는 화면과 프록시가 같이 거절한다.
  const bad=['2026-02-30T00:00:00Z','2026-12-05T00:00:00+25:00','2026-12-05T00:00:00+09:60','2026-04-31T00:00:00Z','2025-02-29T00:00:00Z','2026-12-05T24:00:00Z','2026-12-05T00:60:00Z','2026-12-05T00:00:60Z','2026-00-05T00:00:00Z','2026-12-00T00:00:00Z'];
  await s.context.adminCommunityLoad();const latest=s.community.summary.data;
  for(const generatedAt of bad){
    assert.equal(nanos(generatedAt),null,generatedAt);
    assert.equal(s.context.communityNoteSummary({openReports:0,overdue:0,openAppeals:0},{generatedAt,requestSeq:999}),false,generatedAt);
    assert.equal(s.community.summary.data,latest);
    assert.throws(()=>readCommunityResponse('overdue_summary',200,{ok:true,generatedAt,summary:{openReports:0,overdue:0,openAppeals:0}}),{status:503,code:'COMMUNITY_UNAVAILABLE'},generatedAt);
    assert.throws(()=>readCommunityResponse('queue',200,queueBody({generatedAt})),{status:503,code:'COMMUNITY_UNAVAILABLE'},generatedAt);
  }
  assert.equal(nanos('2024-02-29T00:00:00Z')!==null,true,'a real leap day is fine');
  assert.equal(readCommunityResponse('overdue_summary',200,{ok:true,generatedAt:'2024-02-29T23:59:59.999999999-12:00',summary:{openReports:0,overdue:0,openAppeals:0}}).generatedAt,'2024-02-29T23:59:59.999999999-12:00');
  // 프록시를 거치면 꼴이 틀린 집계 시각은 503이다. 판 확인 값(expectedEditedAt)에 같은 꼴이 오면 400으로 거절한다.
  let stamp='2026-02-30T00:00:00Z';
  const f=await fixture(t,(body,url)=>body.action==='overdue_summary'?Response.json({ok:true,generatedAt:stamp,summary:{openReports:1,overdue:1,openAppeals:0}}):okCentral(body,url)),c=f.client();await c.link();
  for(const value of ['2026-02-30T00:00:00Z','2026-12-05T00:00:00+25:00']){
    stamp=value;const r=await c.request(route,{body:{op:'overdue_summary'}});assert.equal(r.status,503,value);assert.equal(r.data.code,'COMMUNITY_UNAVAILABLE');
  }
  stamp='2026-12-05T09:00:00.123456+09:00';assert.equal((await c.request(route,{body:{op:'overdue_summary'}})).status,200);
  for(const expectedEditedAt of ['2026-02-30T00:00:00Z','2026-12-05T00:00:00+25:00'])
    assert.throws(()=>parseCommunityAdminRequest({op:'restore',targetType:'post',targetId:postId,reason:'다시 보니 괜찮아요',expectedState:'blinded',expectedEditedAt,confirm:true}),{status:400},expectedEditedAt);
});

test('r4 GA2: the SYNK ID reauth restore treats the same instant in another time zone as unchanged and a sub-millisecond edit as changed',async()=>{
  const reauthWith=async stamp=>{
    const s=await loadScreen({queue:queueBody({reports:[report({state:'blinded',editedAt:stamp})]})});useForm(s);await s.context.adminCommunityLoad();
    s.context.communityOpen('restore','post:'+postId);
    await s.context.communityReauth({disabled:false,closest:()=>formOf({reason:'다시 보니 괜찮아요'})});
    return s.storage.get('synk.admin.community.pending');
  };
  const back=async(raw,editedAt)=>{const b=await loadScreen({queue:queueBody({reports:[report({state:'blinded',editedAt})]})});useForm(b);b.storage.set('synk.admin.community.pending',raw);assert.equal(b.context.adminCommunityEnter(),true);await tick();return b;};
  // 같은 순간(+09:00과 Z): 잠그지 않고 저장한 값으로 보낸다.
  const savedUtc='2026-12-03T00:00:00.000Z',raw=await reauthWith(savedUtc);
  assert.equal(JSON.parse(raw).pending.expectedEditedAt,savedUtc);
  const same=await back(raw,'2026-12-03T09:00:00+09:00');
  assert.equal(same.community.pending.stale,false,'the same instant written in KST is not a change');
  assert.equal(same.community.pending.code,null);
  assert.equal(same.community.pending.payload.expectedEditedAt,savedUtc);
  await same.context.communitySubmit(formOf({reason:'다시 보니 괜찮아요'}));
  assert.ok(same.calls.some(item=>item.op==='restore'&&item.expectedEditedAt===savedUtc),'the restore is sent');
  // 마이크로초만 달라도 다른 판이다: STATE_CHANGED로 잠그고 보내지 않는다.
  const rawMicro=await reauthWith('2026-12-03T00:00:00.123100Z');
  const moved=await back(rawMicro,'2026-12-03T00:00:00.123900Z');
  assert.equal(moved.community.pending.stale,true);assert.equal(moved.community.pending.code,'STATE_CHANGED');
  assert.equal(moved.community.pending.payload.expectedEditedAt,'2026-12-03T00:00:00.123100Z');
  await moved.context.communitySubmit(formOf({reason:'다시 보니 괜찮아요'}));
  assert.ok(!moved.calls.some(item=>item.op==='restore'));
  // 고친 적 없음(null)과 시각은 다른 판이다.
  const rawNull=await reauthWith(null);
  const edited=await back(rawNull,'2026-12-03T00:00:00Z');
  assert.equal(edited.community.pending.stale,true);
  assert.equal(edited.context.communitySameInstant(null,null),true);
  assert.equal(edited.context.communitySameInstant(null,'2026-12-03T00:00:00Z'),false);
  assert.equal(edited.context.communitySameInstant('2026-12-03T00:00:00Z','2026-12-03T09:00:00.000000000+09:00'),true);
  assert.equal(edited.context.communitySameInstant('not a time','not a time'),true,'identical strings are equal as they are');
  assert.equal(edited.context.communitySameInstant('2026-02-30T00:00:00Z','2026-03-02T00:00:00Z'),false,'an impossible date never matches');
});

test('커뮤니티 3단계(바운티·크레딧·배지) 운영자 요청 계약과 응답 정제',()=>{
  const bountyId='eeeeeeee-5555-4eee-8eee-eeeeeeeeeeee';
  assert.deepEqual(parseCommunityAdminRequest({op:'bounty_queue'}).payload,{action:'bounty_queue'});
  assert.deepEqual(parseCommunityAdminRequest({op:'credit_overview',targetUserId:authorId.toUpperCase()}).payload,{action:'credit_overview',targetUserId:authorId});
  assert.deepEqual(parseCommunityAdminRequest({op:'bounty_resolve',bountyId,outcome:'award',winnerCommentId:commentId,reason:'해결 확인',confirm:true}).payload,
    {action:'bounty_resolve',bountyId,outcome:'award',winnerCommentId:commentId,reason:'해결 확인'});
  const reqId='ffffffff-6666-4fff-8fff-ffffffffffff';
  assert.deepEqual(parseCommunityAdminRequest({op:'credit_adjust',targetUserId:authorId,delta:100,bucket:'promo',reason:'이벤트 보너스',requestId:reqId,confirm:true}).payload,
    {action:'credit_adjust',targetUserId:authorId,delta:100,bucket:'promo',reason:'이벤트 보너스',requestId:reqId});
  assert.throws(()=>parseCommunityAdminRequest({op:'credit_adjust',targetUserId:authorId,delta:100,bucket:'promo',reason:'키 누락 차단',confirm:true}),{code:'COMMUNITY_INVALID_REQUEST'});
  assert.deepEqual(parseCommunityAdminRequest({op:'credit_freeze',targetUserId:authorId,frozen:true,reason:'이상 거래 확인',confirm:true}).payload,
    {action:'credit_freeze',targetUserId:authorId,frozen:true,reason:'이상 거래 확인'});
  assert.deepEqual(parseCommunityAdminRequest({op:'member_badge',targetUserId:authorId,badge:'mentor',enabled:true,reason:'공개 배지 동의',confirm:true}).payload,
    {action:'member_badge',targetUserId:authorId,badge:'mentor',enabled:true,reason:'공개 배지 동의'});
  assert.deepEqual(parseCommunityAdminRequest({op:'delete',targetType:'post',targetId:postId,reason:'스팸 삭제',bountyOutcome:'forfeit',confirm:true}).payload,
    {action:'delete',targetType:'post',targetId:postId,reason:'스팸 삭제',bountyOutcome:'forfeit'});
  assert.throws(()=>parseCommunityAdminRequest({op:'credit_adjust',targetUserId:authorId,delta:0,reason:'0 불가',requestId:reqId,confirm:true}),{code:'COMMUNITY_INVALID_REQUEST'});
  const wallet={available:300,escrowed:0,buckets:{promoAvailable:300,earnedAvailable:0,paidAvailable:0,promoEscrowed:0,earnedEscrowed:0,paidEscrowed:0},lifetimeEarned:300,lifetimeSpent:0,welcomeGrantedAt:'2026-12-09T00:00:00Z',frozen:false,extraDrop:'x'};
  const adj=readCommunityResponse('credit_adjust',200,{ok:true,wallet});
  assert.equal(adj.wallet.available,300);
  assert.equal('extraDrop' in adj.wallet,false);
  const bq=readCommunityResponse('bounty_queue',200,{ok:true,bounties:[{id:bountyId,postId,postTitle:'제목',postState:'visible',sponsorId:authorId,amount:100,status:'review_requested',winnerCommentId:null,winnerUserId:null,reviewRequestedBy:null,reviewReason:'검토',expiresAt:'2026-12-23T00:00:00Z',createdAt:'2026-12-09T00:00:00Z'}],privateDiagnostics:[{id:bountyId,state:'open',feature:'자동 답장',symptomExcerpt:'요약',bountyAmount:100,bountyStatus:'review_requested',reviewReason:'가'.repeat(450),createdAt:'2026-12-09T00:00:00Z'}]});
  assert.equal(bq.bounties.length,1);
  assert.equal(bq.privateDiagnostics[0].symptomExcerpt,'요약');
  assert.equal(bq.privateDiagnostics[0].reviewReason.length,450);

  // r1·r2 회귀(GA3 · GA6 · GA9 · GA10 · GA12 · CA6 · CA11): requestId 필수, 32비트 상한, 필수 배열 누락 503, 2xx 형식 불일치 UNCERTAIN, inspect 파기·화이트리스트 정제
  assert.throws(()=>parseCommunityAdminRequest({op:'credit_adjust',targetUserId:authorId,delta:2147483648,reason:'32비트 초과',requestId:reqId,confirm:true}),{code:'COMMUNITY_INVALID_REQUEST'});
  const inspPurged=readCommunityResponse('inspect',200,{ok:true,target:{targetType:'post',id:postId,boardSlug:'qna',state:'deleted_by_admin',bodyPurged:true,reportCount:0,createdAt:'2026-12-09T00:00:00Z',title:null,body:null,meta:null,diagnostic:{feature:'자동 답장',privateNote:'노출금지'}},reports:[],appeals:[],audit:[]});
  assert.equal('diagnostic' in inspPurged.target,false);
  const longSymptom='😀'.repeat(3000);
  const inspLive=readCommunityResponse('inspect',200,{ok:true,target:{targetType:'post',id:postId,boardSlug:'qna',state:'visible',bodyPurged:false,reportCount:0,createdAt:'2026-12-09T00:00:00Z',title:'제목',body:'본문',meta:{},diagnostic:{feature:'자동 답장',symptom:longSymptom,environment:{appVersion:'1.0',recentErrorCodes:[]},triedSteps:[],suspectedCauses:[],humanAsk:'질문',selfChecks:[],privateNote:'제거되어야함'}},reports:[],appeals:[],audit:[]});
  assert.equal(inspLive.target.diagnostic.feature,'자동 답장');
  assert.equal([...inspLive.target.diagnostic.symptom].length,3000);
  assert.equal('privateNote' in inspLive.target.diagnostic,false);
  // A5(r3) · Fable P3: 필수 feature/symptom 없는 빈 diagnostic 객체는 503 거부, 작성 상한 최대 경계(80/3000/1000/10×300/5×120)는 통과
  assert.throws(()=>readCommunityResponse('inspect',200,{ok:true,target:{targetType:'post',id:postId,boardSlug:'qna',state:'visible',bodyPurged:false,reportCount:0,createdAt:'2026-12-09T00:00:00Z',title:'제목',body:'본문',meta:{},diagnostic:{}},reports:[],appeals:[],audit:[]}),{status:503,code:'COMMUNITY_UNAVAILABLE'});
  const maxDiag={feature:'가'.repeat(80),symptom:'나'.repeat(3000),humanAsk:'다'.repeat(1000),triedSteps:Array.from({length:10},()=>'라'.repeat(300)),suspectedCauses:Array.from({length:10},()=>'마'.repeat(300)),selfChecks:Array.from({length:10},()=>'바'.repeat(300)),environment:{appVersion:'1'.repeat(40),platform:'2'.repeat(40),arch:'3'.repeat(40),aiTool:'4'.repeat(40),recentErrorCodes:Array.from({length:5},()=>'E'.repeat(120))},diagnosticSource:'local_fallback'};
  const inspMax=readCommunityResponse('inspect',200,{ok:true,target:{targetType:'post',id:postId,boardSlug:'qna',state:'visible',bodyPurged:false,reportCount:0,createdAt:'2026-12-09T00:00:00Z',title:'제목',body:'본문',meta:{},diagnostic:maxDiag},reports:[],appeals:[],audit:[]});
  assert.equal([...inspMax.target.diagnostic.feature].length,80);
  assert.equal([...inspMax.target.diagnostic.symptom].length,3000);
  assert.equal(inspMax.target.diagnostic.triedSteps.length,10);
  assert.equal(inspMax.target.diagnostic.environment.recentErrorCodes.length,5);
  assert.throws(()=>readCommunityResponse('bounty_queue',200,{ok:true,bounties:[]}),{status:503,code:'COMMUNITY_UNAVAILABLE'});
  assert.throws(()=>readCommunityResponse('credit_overview',200,{ok:true,wallet}),{status:503,code:'COMMUNITY_UNAVAILABLE'});
  assert.throws(()=>readCommunityResponse('credit_adjust',200,{ok:true,wallet:{broken:true}}),{status:502,code:'COMMUNITY_RESULT_UNCERTAIN'});
  assert.throws(()=>readCommunityResponse('bounty_resolve',200,{ok:true,bounty:{}}),{status:502,code:'COMMUNITY_RESULT_UNCERTAIN'});
  assert.throws(()=>readCommunityResponse('bounty_resolve',200,{ok:true,bountyId,outcome:'award',settled:false}),{status:502,code:'COMMUNITY_RESULT_UNCERTAIN'});
  assert.equal(readCommunityResponse('bounty_resolve',200,{ok:true,bountyId,outcome:'forfeit',settled:true}).outcome,'forfeit');
  assert.equal(readCommunityResponse('delete',200,{ok:true,state:'deleted_by_admin',bountySettled:{bountyId,outcome:'forfeited',amount:100}}).bountySettled.outcome,'forfeited');
  // r4~r6 GA7·GA8: 공개 동의가 통과시키는 ZWNJ/ZWJ(U+200C~U+200D)는 보존하되, 글자 방향 강제 BiDi(U+202E/U+202C)는 공백으로 치환한다
  const inspZwj=readCommunityResponse('inspect',200,{ok:true,target:{targetType:'post',id:postId,boardSlug:'qna',state:'visible',bodyPurged:false,reportCount:0,createdAt:'2026-12-09T00:00:00Z',title:'제목',body:'본문',meta:{},diagnostic:{feature:'\u200c\u200d',symptom:'증상\u200d\u202e123\u202c테스트',environment:{appVersion:'1.0',recentErrorCodes:[]},triedSteps:[],suspectedCauses:[],humanAsk:'',selfChecks:[]}},reports:[],appeals:[],audit:[]});
  assert.equal(inspZwj.target.diagnostic.feature,'\u200c\u200d');
  assert.equal(inspZwj.target.diagnostic.symptom,'증상\u200d 123 테스트');
});

test('server startup directTaskCancellations migration handles tabs, preserves malformed rows, and enforces 410 cancellation blocks (r3 GA1/GA2/GA9/CA1)',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'company-cancel-mig-'));
  const opts={dataDir:dir,port:0,allowTestHost:true,schedule:false,messengerDriveStorage:{active:async()=>null,status:async()=>({provider:'local'})}};
  let app1=null,app2=null;
  t.after(async()=>{
    if(app2)await app2.stop();
    if(app1)await app1.stop();
    assert.ok(resolve(dir).startsWith(resolve(tmpdir())+sep));
    await rm(dir,{recursive:true,force:true});
  });
  app1=createCompanyApp(opts);
  const uid='u-mig-1';
  const idTab='aaaaaaaa-1111-4111-8111-111111111111';
  const idBad='bbbbbbbb-2222-4222-8222-222222222222';
  const idBoth='cccccccc-3333-4333-8333-333333333333';
  // 기존 완료 마커를 지우고 3종 레거시 행(탭 공백 정상행, 손상 단독행, 정규행 공존 손상행)을 직접 삽입한다
  app1.store.remove('migrations','directTaskCancellations_canonical_v1');
  const ins=app1.store.db.prepare("INSERT OR REPLACE INTO documents(kind, id, body) VALUES('directTaskCancellations', ?, ?)");
  ins.run(`${uid}:\t${idTab}\n`,JSON.stringify({id:`${uid}:\t${idTab}\n`,cancelledAt:'2026-12-09T01:00:00Z'}));
  ins.run(`${uid}:${idBad.toUpperCase()}`,'{"cancelledAt":"2026-12-09T01:00:00Z"');
  ins.run(`${uid}:${idBoth}`,JSON.stringify({id:`${uid}:${idBoth}`,cancelledAt:'2026-12-09T02:00:00Z'}));
  ins.run(`${uid}:${idBoth.toUpperCase()}`,'{"cancelledAt":"2026-12-09T01:00:00Z"');
  await app1.stop();
  app1=null;

  app2=createCompanyApp(opts);
  // GA2: 탭·줄바꿈 포함 소문자 키도 정규화 이관되고 원본이 삭제된다
  assert.ok(app2.store.get('directTaskCancellations',`${uid}:${idTab}`));
  assert.equal(app2.store.get('directTaskCancellations',`${uid}:\t${idTab}\n`),null);
  // GA1 · CA1: 손상 단독행은 원본을 보존하면서도 정규 키에 410 차단 표식을 남긴다
  const rawBad=app2.store.db.prepare("SELECT body FROM documents WHERE kind='directTaskCancellations' AND id=?").get(`${uid}:${idBad.toUpperCase()}`);
  assert.equal(rawBad?.body,'{"cancelledAt":"2026-12-09T01:00:00Z"');
  const markerBad=app2.store.get('directTaskCancellations',`${uid}:${idBad}`);
  assert.equal(markerBad?.malformed,true);
  // GA9: 정규 키가 이미 있어도 손상 원본은 절대 삭제하지 않는다
  const rawBoth=app2.store.db.prepare("SELECT body FROM documents WHERE kind='directTaskCancellations' AND id=?").get(`${uid}:${idBoth.toUpperCase()}`);
  assert.equal(rawBoth?.body,'{"cancelledAt":"2026-12-09T01:00:00Z"');
  assert.equal(app2.store.get('directTaskCancellations',`${uid}:${idBoth}`)?.cancelledAt,'2026-12-09T02:00:00Z');
  // 완료 마커가 기록되어 기동마다 오류 로그가 반복되지 않는다
  assert.equal(app2.store.get('migrations','directTaskCancellations_canonical_v1')?.malformedPreserved,2);
  // 실제 취소 차단(410)이 탭 키·손상 키 모두에서 동작한다
  for(const reqId of [idTab,idBad,idBoth]){
    assert.throws(()=>app2.messenger.createTaskForCompanyUser(uid,{requestId:reqId}),err=>err?.status===410);
  }
});
