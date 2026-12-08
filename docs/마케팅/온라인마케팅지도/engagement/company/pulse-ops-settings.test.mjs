// PULSE 관리자 운영 설정(기본 입금 계좌 · 카톡 템플릿 · 기능 스위치 연동) 테스트(2026-12-07).
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,dirname,resolve} from 'node:path';
import {createCompanyApp} from './server.mjs';
import {formatBankGuide,DEFAULT_KAKAO_TEMPLATES} from './pulse-ops-settings.mjs';

test('formatBankGuide는 계좌 정보를 깔끔하게 조립하고 빈 값은 빈 문자열을 돌려준다',()=>{
  assert.equal(formatBankGuide({bank:'',account:'',holder:'',note:''}),'');
  assert.equal(formatBankGuide({bank:'신한은행',account:'110-123-456789',holder:'주식회사 싱크',note:'입금자명에 접수 번호를 적어 주세요.'}),'신한은행 110-123-456789 (예금주: 주식회사 싱크)\n입금자명에 접수 번호를 적어 주세요.');
});

test('운영 설정 HTTP 경로: 직원은 읽기 가능 · 관리자만 쓰기 가능 · 기능 스위치까지 원자적으로 저장',async t=>{
  const directory=await mkdtemp(join(tmpdir(),'synk-pulse-ops-'));
  const app=createCompanyApp({dataDir:join(directory,'server'),clientIntakeDir:join(directory,'inbox'),host:'127.0.0.1',port:0,origin:'http://127.0.0.1:0',allowTestHost:true,schedule:false,workNotificationsEnabled:false,webPushEnabled:false,synkIdentityConfig:null,synkCustomerIdentityConfig:null});
  const address=await app.start(),base='http://127.0.0.1:'+address.port;
  t.after(async()=>{await app.stop();assert.equal(dirname(resolve(directory)),resolve(tmpdir()));await rm(directory,{recursive:true,force:true});});

  const admin=app.store.createUser({name:'관리자',email:'admin@synth.test',role:'admin',teamId:null});
  const member=app.store.createUser({name:'담당자',email:'member@synth.test',role:'member',teamId:'team-a'});
  const tok=u=>app.store.mint('session',u.id,{csrfToken:'csrf-'+u.role},120);
  const aTok=tok(admin),mTok=tok(member);

  const req=(who,token,path,{body,csrf='csrf-'+who.role,origin=app.origin}={})=>fetch(base+path,{
    method:body===undefined?'GET':'POST',
    headers:{Cookie:'synk_company_session='+token,...(origin?{Origin:origin}:{}),...(csrf?{'X-CSRF-Token':csrf}:{}),...(body===undefined?{}:{'Content-Type':'application/json'})},
    body:body===undefined?undefined:JSON.stringify(body),
  }).then(async r=>({status:r.status,data:await r.json()}));

  // 초기 기본값 읽기
  const initial=await req(member,mTok,'/api/pulse/ops-settings');
  assert.equal(initial.status,200);
  assert.equal(initial.data.canEdit,false);
  assert.equal(initial.data.features,null);
  assert.equal(initial.data.kakaoTemplates.direction,DEFAULT_KAKAO_TEMPLATES.direction);

  // 일반 직원은 저장 403
  const denied=await req(member,mTok,'/api/pulse/ops-settings',{body:{revision:0,bankGuide:{bank:'국민',account:'123',holder:'홍길동',note:''}}});
  assert.equal(denied.status,403);

  // CSRF 불일치 403
  const badCsrf=await req(admin,aTok,'/api/pulse/ops-settings',{csrf:'wrong',body:{revision:0,bankGuide:{bank:'국민',account:'123',holder:'홍길동',note:''}}});
  assert.equal(badCsrf.status,403);

  // 판 번호 누락 시 400 거절(CA12)
  const noRev=await req(admin,aTok,'/api/pulse/ops-settings',{body:{bankGuide:{bank:'카카오뱅크',account:'3333',holder:'싱크',note:''}}});
  assert.equal(noRev.status,400);

  // 관리자 저장 (계좌 + 카톡 템플릿 + 기능 스위치 동시 저장)
  const saved=await req(admin,aTok,'/api/pulse/ops-settings',{
    body:{
      revision:0,
      bankGuide:{bank:'카카오뱅크',account:'3333-01-2345678',holder:'싱크',note:'입금 후 알려 주세요.'},
      kakaoTemplates:{nudge:'안녕하세요 {customer}님, {title} 확인 부탁드려요.\n{link}'},
      features:{marketing:true},
    },
  });
  assert.equal(saved.status,200);
  assert.equal(saved.data.canEdit,true);
  assert.match(saved.data.bankGuide.formatted,/카카오뱅크 3333-01-2345678/);
  assert.equal(saved.data.features.marketing,true);
  assert.equal(saved.data.kakaoTemplates.nudge,'안녕하세요 {customer}님, {title} 확인 부탁드려요.\n{link}');

  // 일반 직원도 저장된 계좌와 템플릿은 바로 읽음
  const afterMember=await req(member,mTok,'/api/pulse/ops-settings');
  assert.equal(afterMember.status,200);
  assert.equal(afterMember.data.revision,1);
  assert.match(afterMember.data.bankGuide.formatted,/카카오뱅크/);
  assert.equal(afterMember.data.features,null);

  // 낡은 revision으로 덮어쓰기 시도하면 409 충돌(GA19)
  const stale=await req(admin,aTok,'/api/pulse/ops-settings',{body:{revision:0,bankGuide:{bank:'옛은행',account:'000',holder:'옛',note:''}}});
  assert.equal(stale.status,409);
  const fresh=await req(admin,aTok,'/api/pulse/ops-settings',{body:{revision:1,bankGuide:{bank:'신한은행',account:'110-555-666',holder:'싱크',note:'확인'}}});
  assert.equal(fresh.status,200);
  assert.equal(fresh.data.revision,2);

  // GB2: 서로게이트 쌍 이모지(💳)가 300번째 문자에 와도 UTF-16 단위로 쪼개지지 않고 정상 보존된다
  const emojiNote='가'.repeat(299)+'💳';
  const emojiSaved=await req(admin,aTok,'/api/pulse/ops-settings',{body:{revision:2,bankGuide:{bank:'신한은행',account:'110-555-666',holder:'싱크',note:emojiNote}}});
  assert.equal(emojiSaved.status,200);
  assert.equal(emojiSaved.data.bankGuide.note,emojiNote,'300번째 이모지가 깨지지 않는다');
  assert.equal(emojiSaved.data.bankGuide.note.isWellFormed(),true);
});
