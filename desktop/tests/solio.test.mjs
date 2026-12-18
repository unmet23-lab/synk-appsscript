// SYNK SOLIO 판(2026-11-13): 솔리오 공용 글 · 옛 회원 혜택 경로 옮김 · 찾기 · 홈 후보 · 내 계정 「맞춤 정보」.
import test from 'node:test';
import assert from 'node:assert/strict';
import {SOLIO,SOLIO_SECTIONS,SOLIO_DESIGN,SOLIO_BACKUP,SOLIO_SUBSCRIPTIONS,SOLIO_CALM,SOLIO_SEARCH,solioSection,solioMigrateRoute,solioSearch} from '../renderer/solio.mjs';
import {parseDesktopHashRoute,formatDesktopRouteHash} from '../renderer/portal-host.mjs';
import {MEMBER_BENEFITS,MEMBER_INSIGHT,memberBenefit} from '../renderer/benefits.mjs';
import {normalizeRoute} from '../renderer/convenience-state.mjs';
import {renderAccountPage} from '../renderer/account-page.mjs';

test('SOLIO names itself once, keeps the four tabs and falls back to home',()=>{
  assert.equal(SOLIO.name,'SYNK SOLIO');assert.equal(SOLIO.koName,'싱크 솔리오');assert.equal(SOLIO.menu,'솔리오');assert.equal(SOLIO.tagline,'AI 1인기업을 위한 통합 업무 앱');
  assert.deepEqual(SOLIO_SECTIONS.map(([id])=>id),['home','design','subscriptions','backup']);
  assert.deepEqual(SOLIO_SECTIONS.map(([,label])=>label),['홈','디자인실','AI 구독 관리','백업·복구']);
  for(const value of ['home','design','backup','subscriptions'])assert.equal(solioSection(value),value);
  for(const value of [undefined,null,'','pay','__proto__','toString'])assert.equal(solioSection(value),'home');
});

test('backup is described as in preparation only — no install, download, sign-up or price promise',()=>{
  assert.equal(SOLIO_BACKUP.statusLabel,'준비 중');
  const copy=[SOLIO_BACKUP.headline,...SOLIO_BACKUP.rows.flat(),SOLIO.summary].join(' ');
  assert.doesNotMatch(copy,/출시|베타|신청하기|신청해 주|구매|결제|가격|\d+%/);
  assert.match(copy,/설치 파일과 요금은 아직 공개하지 않았어요/);
});

test('AI subscription management keeps the old board facts: PC app, free for members, records stay on this PC',()=>{
  assert.equal(SOLIO_SUBSCRIPTIONS.formerName,'AI 구독 계정판');assert.equal(SOLIO_SUBSCRIPTIONS.statusLabel,'PC 앱 · 회원 무료');
  assert.match(SOLIO_SUBSCRIPTIONS.availability,/기록은 이 PC에만 저장해요/);
  // 웹 안내는 새 판(「솔리오」 → 「AI 구독 관리」)과 0.4.88 이하 이전 판(「회원 혜택」 → 「AI 구독 계정판」)을 모두 실제 이름으로 적는다.
  assert.match(SOLIO_SUBSCRIPTIONS.pcEntry,/「솔리오」 → 「AI 구독 관리」/);
  assert.match(SOLIO_SUBSCRIPTIONS.pcEntry,/이전 판에서는 「회원 혜택」 → 「AI 구독 계정판」/);
  assert.doesNotMatch(SOLIO_SUBSCRIPTIONS.pcEntry,/이전 판은 「회원 혜택」\)에서 「AI 구독 관리」/);
});

test('member benefits now hold only PLEASURE; insight keeps its definition outside the list',()=>{
  assert.deepEqual(MEMBER_BENEFITS.map(item=>item.id),['care']);
  assert.equal(memberBenefit('insight'),null);assert.equal(memberBenefit('subscriptions'),null);assert.equal(memberBenefit('care')?.id,'care');
  assert.equal(MEMBER_INSIGHT.id,'insight');assert.equal(MEMBER_INSIGHT.name,'내 성향');
});

test('old benefit routes move to the new places; PLEASURE and unknown routes stay put',()=>{
  assert.deepEqual(solioMigrateRoute({view:'benefits',benefitId:'subscriptions',scroll:300,pageScroll:20}),{view:'solio',benefitId:null,section:'subscriptions',scroll:0,pageScroll:0});
  assert.deepEqual(solioMigrateRoute({view:'benefits',benefitId:'insight',scroll:300}),{view:'insight',benefitId:null,scroll:0,pageScroll:0});
  const care={view:'benefits',benefitId:'care',scroll:5};assert.equal(solioMigrateRoute(care),care);
  for(const value of [null,undefined,{view:'benefits',benefitId:'__proto__'},{view:'benefits',benefitId:'hasOwnProperty'},{view:'home',benefitId:'insight'}])assert.equal(solioMigrateRoute(value),value);
  // 저장된 마지막 화면도 같은 길로 옮긴다.
  assert.deepEqual(['view','section','benefitId'].map(key=>normalizeRoute({view:'benefits',benefitId:'insight'})[key]),['insight',null,null]);
  assert.deepEqual(['view','section','benefitId'].map(key=>normalizeRoute({view:'benefits',benefitId:'care'})[key]),['benefits',null,'care']);
  assert.deepEqual(['view','section'].map(key=>normalizeRoute({view:'solio',section:'backup'})[key]),['solio','backup']);
});

test('search finds the new places by their old names too',()=>{
  const ids=query=>solioSearch(query).map(item=>item.id);
  assert.deepEqual(ids('계정판'),['solio-subscriptions']);assert.deepEqual(ids('구독'),['solio-subscriptions']);
  assert.ok(ids('성향').includes('insight'));assert.ok(ids('백업').includes('solio-backup'));assert.ok(ids('솔리오').includes('solio'));
  assert.ok(ids('회원 혜택').includes('care'));assert.deepEqual(ids('   '),[]);
  assert.equal(SOLIO_SEARCH.find(item=>item.id==='insight').where,'내 계정 · 맞춤 정보');
  assert.equal(SOLIO_SEARCH.find(item=>item.id==='solio-subscriptions').hash,'#solio/subscriptions');
});

test('SYNK Calm is one public address shared by the web row and the PC window, free without sign-in, and searchable',()=>{
  assert.equal(SOLIO_CALM.id,'calm');assert.equal(SOLIO_CALM.name,'SYNK Calm');assert.equal(SOLIO_CALM.url,'https://synk.im/calm/');
  assert.equal(SOLIO_CALM.statusLabel,'로그인 없이 무료');
  assert.ok(Object.isFrozen(SOLIO_CALM));
  // Calm 화면 문구 규칙: 가운뎃점 · 줄표를 새 글에 쓰지 않는다
  assert.doesNotMatch(SOLIO_CALM.headline+SOLIO_CALM.statusLabel,/[·—]/);
  // 입구 문구도 앱 문구표처럼 효과를 단정하지 않는다(2026-12-18, 앱 소개서 「약속하지 않는 것」). 앱이 보여 주고 들려주는 것만 적는다
  assert.doesNotMatch(SOLIO_CALM.headline,/식히|식혀|식힙|가라앉|되돌|효과|개선|입증|유도|촉진|치료|진단|과학적 근거/);
  const ids=query=>solioSearch(query).map(item=>item.id);
  for(const word of ['명상','호흡','쉼','calm','Calm','수면'])assert.ok(ids(word).includes('solio-calm'),word);
  // 증상 이름으로는 Calm을 찾지 않는다(2026-12-18, 앱 소개서 「약속하지 않는 것」)
  for(const word of ['두통','피로'])assert.ok(!ids(word).includes('solio-calm'),word);
  assert.equal(SOLIO_SEARCH.find(item=>item.id==='solio-calm').hash,'#solio');
});

test('the account page shows 맞춤 정보 with 내 성향 right after the profile and before sign-in',()=>{
  const html=renderAccountPage({signedIn:true,native:true,auth:{account:{display_name:'합성 회원'}},identity:{email:'synthetic@example.invalid'},data:{account:{status:'active',profile:{display_name:'합성 회원'}},sessions:[]}});
  const at=key=>html.indexOf(`data-section="${key}"`);
  assert.ok(at('01-profile')>=0&&at('01-profile')<at('02-personal')&&at('02-personal')<at('03-sign-in'),'profile → personal → sign-in');
  assert.match(html,/data-section="02-personal"><h2>맞춤 정보<\/h2>/);assert.match(html,/<h3>내 성향<\/h3>/);assert.match(html,/data-account-action="insight"/);
  assert.doesNotMatch(html.slice(at('02-personal'),at('03-sign-in')),/솔리오|진단|성격/);
});

test('디자인실 intro uses the confirmed copy, is frozen, has no middle dot or dash, and is reachable by route and search',()=>{
  assert.equal(SOLIO.summary,'혼자 하는 사업에 필요한 도구를 한곳에 모아요. 지금은 디자인실과 사업계획서 정본, AI 구독 관리를 쓸 수 있고, 백업과 복구는 준비하고 있어요.');
  assert.equal(SOLIO_DESIGN.id,'design');assert.equal(SOLIO_DESIGN.name,'디자인실');
  assert.equal(SOLIO_DESIGN.kicker,'사업계획서 정본과 시안 제작');
  assert.equal(SOLIO_DESIGN.statusLabel,'PC 앱 회원 무료');assert.equal(SOLIO_DESIGN.homeStatus,'PC 앱에서 써요');
  assert.equal(SOLIO_DESIGN.asset,'solio-object.webp');
  assert.equal(SOLIO_DESIGN.steps.length,3);
  assert.deepEqual(SOLIO_DESIGN.steps.map(step=>step.title),['사업계획서 정본부터 탄탄하게','브랜드 키트와 화면 시안을 바로','외부 AI 도구에서도 같은 기준으로']);
  assert.ok(Object.isFrozen(SOLIO_DESIGN)&&Object.isFrozen(SOLIO_DESIGN.steps)&&SOLIO_DESIGN.steps.every(Object.isFrozen));
  assert.match(SOLIO_DESIGN.availability,/공식 AI 프로그램에 연결하거나 본인 API 키를 등록해 실행하며, 작업 기록은 이 PC에만 저장해요/);
  assert.match(SOLIO_DESIGN.pcEntry,/PC 앱 위 메뉴 「디자인실」에서 바로 열어요/);
  const copy=[SOLIO.summary,SOLIO_DESIGN.kicker,SOLIO_DESIGN.headline,SOLIO_DESIGN.description,SOLIO_DESIGN.statusLabel,SOLIO_DESIGN.homeStatus,SOLIO_DESIGN.alt,SOLIO_DESIGN.availability,SOLIO_DESIGN.pcEntry,...SOLIO_DESIGN.steps.flatMap(step=>[step.title,step.body])];
  for(const text of copy){assert.doesNotMatch(text,/[·—]/,text);assert.doesNotMatch(text,/Claude Code/,text);}
  for(const id of ['solio-design','solio-canon']){const item=SOLIO_SEARCH.find(entry=>entry.id===id);assert.ok(Object.isFrozen(item)&&Object.isFrozen(item.route));assert.equal(item.hash,'#solio/design');assert.deepEqual(item.route,{view:'solio',section:'design'});}
  assert.equal(SOLIO_SEARCH.find(entry=>entry.id==='solio-design').where,'솔리오 · PC 앱 · 회원 무료');
  assert.equal(SOLIO_SEARCH.find(entry=>entry.id==='solio-canon').where,'솔리오 디자인실 · PC 앱');
  assert.deepEqual(SOLIO_SEARCH.slice(0,4).map(item=>item.id),['solio','solio-design','solio-canon','solio-subscriptions']);
  const ids=query=>solioSearch(query).map(item=>item.id);
  assert.ok(ids('디자인실').includes('solio-design'));assert.ok(ids('사업계획서 정본').includes('solio-canon'));
  assert.ok(ids('브랜드 키트').includes('solio-design'));assert.ok(ids('mcp').includes('solio-design'));assert.ok(ids('MCP').includes('solio-design'));
  assert.deepEqual(['view','section'].map(key=>normalizeRoute({view:'solio',section:'design'})[key]),['solio','design']);
  // PC 앱 안 포털도 같은 주소로 디자인실 소개를 오간다
  assert.deepEqual(parseDesktopHashRoute('#solio/design'),{view:'solio',section:'design',canonicalHash:'#solio/design'});
  assert.equal(formatDesktopRouteHash({view:'solio',section:'design'}),'#solio/design');
});
