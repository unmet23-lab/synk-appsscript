'use strict';
// 문의 접수(회사 관리자만) — 제작 도구 13판 A 「목록 + 상세」(2026-10-21). 그리기 도우미(mt*)는 maker-tools.js 앞 절반에 있다.
// 머리(계기판 = 고객 문의 상태별 수) → 수집 줄(연결 · 자동 수집 · 마지막 전체 수집) → 왼쪽 옅은 판: 찾기 · 「처리 중 / 모두」 · 01 새 문의 · 02 검토 중
// (「모두」일 때 03 답변 완료 · 04 종결 · 05 기능 점검) / 오른쪽: 머리(분류 · 근거) → 「지금 할 일」 → 사실 칸 → 01 문의 내용 · 02 답변 초안(저장 · 복사) · 03 문의 지우기.
// 서버 계약(/api/website-inquiries · data-wi-* · 상태 new/reviewing/replied/closed · 답변은 보내지 않음)은 그대로다. 서버가 준 글(분류 이름 · 근거 · 다음 할 일 · 오류)은 그대로 보인다.
// 지우기는 두 번 부른다(10-22): …/erase-check가 Google 원본 상태 · 함께 지울 할 일과 10분짜리 확인 번호를 주고, …/erase가 그 번호로 지운다. 번호는 화면 메모리에만 둔다.
const websiteInquiryState={identity:'',request:0,loading:false,saving:false,busyKind:'',attempted:false,data:null,error:'',selected:null,draft:null,dirty:false,query:'',scope:'open',product:'',registrationStale:true,picking:false,folds:{},copied:{},lastTarget:'',erasure:null,eraseError:null};
const wiProducts=['app-reserve','ai-manual-season1','topik4','ub-academy','ub-consult'];
// 접은 상품(11-23 온라인 반, 유학 상담과 학원): 서버 집계에는 그대로 두고, 남은 등록이 있을 때만 카드를 보인다.
const wiRetired=['topik4','ub-academy','ub-consult'];
const wiStatus={new:'새 문의',reviewing:'검토 중',replied:'답변 완료',closed:'종결'};
const wiTones={new:'wait',reviewing:'info',replied:'ok',closed:'off'};
const wiRunStatus={'not-connected':'읽기 연결 필요',ready:'자동 수집 켜짐',paused:'자동 수집 꺼짐',running:'수집 중','catching-up':'지난 문의 수집 중',failed:'수집 멈춤'};
function wiIdentity(){return state.user?[state.user.id,state.user.role||''].join(':'):'';}
function websiteInquiriesReset(){Object.assign(websiteInquiryState,{identity:'',request:websiteInquiryState.request+1,loading:false,saving:false,busyKind:'',attempted:false,data:null,error:'',selected:null,draft:null,dirty:false,query:'',scope:'open',product:'',registrationStale:true,picking:false,folds:{},copied:{},lastTarget:'',erasure:null,eraseError:null});wiSalesReset();}
function wiActive(){return !!state.user&&(state.tab==='crm'&&typeof crmHubState!=='undefined'&&crmHubState.section==='inquiries'||state.tab==='workroom'&&typeof wr!=='undefined'&&wr.view==='tools'&&typeof makerTools!=='undefined'&&makerTools.view==='inquiries');}
function websiteInquiriesEnsure(){
  const s=websiteInquiryState;
  if(s.identity!==wiIdentity()){websiteInquiriesReset();s.identity=wiIdentity();}
  // 문의 화면을 떠나면 마지막 깊은 링크 기억을 지운다(검수 GC7) — 사무실에서 같은 카드를 다시 눌러도 그 문의가 열린다.
  if(state.user?.role!=='admin'||!wiActive()){s.lastTarget='';return;}
  if(!s.attempted&&!s.loading){void wiLoad();return;}
  if(s.data&&wiTarget()){wiRender();wiShowTarget();}
}
// 알림 링크로 열면 고른 문의가 목록 한참 아래에 있다. 링크로 연 그때 한 번만 그 문의 자리로 내린다.
function wiShowTarget(){if(typeof requestAnimationFrame==='function')requestAnimationFrame(()=>document.querySelector?.('[data-wi-detail]')?.scrollIntoView?.({block:'start'}));}
// 깊은 링크(?inquiryId=…): 처음 보거나 주소가 바뀌었을 때만 그 문의를 연다. 끝난 문의 · 기능 점검 응답이면 「모두」로 넓혀 목록에서도 보이게 한다.
// 쓰던 초안이 있으면 다른 문의로 바꾸지 않는다(떠나기 확인 없이 버리지 않게).
function wiTarget(){
  const s=websiteInquiryState,target=typeof location!=='undefined'?new URLSearchParams(location.search).get('inquiryId'):'';
  if(!target||target===s.lastTarget||!s.data)return false;
  const row=s.data.items.find(item=>item.id===target);if(!row||s.dirty&&s.selected!==target)return false;
  s.lastTarget=target;if(s.selected!==target)wiSelect(target);if(s.product&&!wiProductMatch(row,s.product))s.product='';if(!wiVisibleOpen(row))s.scope='all';s.picking=false;return true;
}
function wiRender(){if(wiActive())render();}
function wiForgetTargetUrl(){if(typeof location==='undefined'||typeof history==='undefined'||typeof history.replaceState!=='function')return;try{const url=new URL(location.href);if(!url.searchParams.has('inquiryId'))return;url.searchParams.delete('inquiryId');history.replaceState(history.state,'',url.pathname+url.search+url.hash);}catch{}}
async function wiLoad(){
  const s=websiteInquiryState,identity=wiIdentity(),request=++s.request;
  let opened=false;
  if(!identity||!wiActive())return;s.loading=true;s.attempted=true;s.registrationStale=true;s.error='';wiRender();
  try{
    const data=await api('/api/website-inquiries');
    if(identity!==wiIdentity()||request!==s.request||!wiActive())return;
    if(!Array.isArray(data?.items)||data.draftOnly!==true)throw new Error('받은 문의 접수함의 형식이 맞지 않아요. 새로 읽어 주세요.');
    s.data=data;s.registrationStale=false;
    opened=wiTarget();
    if(s.selected&&!s.dirty)wiSelect(s.selected);
    // 첫 화면에 할 일이 오게: 고른 것이 없으면 새 문의 → 검토 중 첫 줄을 연다(기능 점검 응답은 고르지 않는다).
    if(!s.selected){const rows=s.product?data.items.filter(row=>wiProductMatch(row,s.product)):wiOpenRows(data.items);if(rows[0])wiSelect(rows[0].id);}
  }catch(error){if(identity===wiIdentity()&&request===s.request){s.error=error.message;if([401,403].includes(error.status)){s.data=null;s.draft=null;s.selected=null;}}}
  finally{if(identity===wiIdentity()&&request===s.request){s.loading=false;if(!wiActive())s.attempted=false;wiRender();if(opened)wiShowTarget();}}
}
function wiSelect(id){
  const s=websiteInquiryState,row=s.data?.items.find(item=>item.id===id);
  // 깊은 링크가 아닌 다른 문의를 고르면 링크 기억과 주소의 inquiryId를 함께 지운다(검수 GC7).
  if(s.lastTarget&&(row?.id||null)!==s.lastTarget){s.lastTarget='';wiForgetTargetUrl();}
  s.selected=row?.id||null;s.draft=row?{revision:row.revision,status:row.status,replyDraft:row.replyDraft}:null;s.dirty=false;
  if(s.erasure?.id!==s.selected)s.erasure=null;
  if(s.eraseError?.id!==s.selected)s.eraseError=null;
}
function wiCanLeave(){return !websiteInquiryState.dirty||confirm('저장하지 않은 답변 초안 변경을 버릴까요?');}
const wiTest=row=>row?.classification?.isTest===true;
// 솔리오 앱의 「피드백 · 문의」에서 온 글(서버 solio-feedback.mjs): 이메일이 없고 계정 번호 · 앱 버전이 있다. 앱 안 답장 길이 없어 답변 초안을 두지 않는다.
const wiSolio=row=>row?.source==='solio-app';
// 솔리오 글에 함께 온 화면 사진(12-18). 줄에는 장수와 크기만 있고 그림은 관리자가 글을 열 때 한 장씩 읽는다
const wiShotList=row=>wiSolio(row)&&Array.isArray(row.shots)?row.shots.filter(x=>Number.isInteger(x?.n)&&x.n>=0&&x.n<3):[];
const wiShotUrl=(id,n)=>'/api/website-inquiries/'+encodeURIComponent(id)+'/shots/'+n;
const wiKb=bytes=>Math.max(1,Math.round((Number(bytes)||0)/1024)).toLocaleString('ko-KR')+'KB';
function wiShots(row){
  const shots=wiShotList(row);if(!shots.length)return '';
  return `<div class="wi-shots">${shots.map((x,i)=>`<button type="button" class="wi-shot" data-wi-shot="${x.n}" aria-label="화면 사진 ${i+1} 크게 보기"><img src="${escape(wiShotUrl(row.id,x.n))}" alt="" loading="lazy" decoding="async"><span>사진 ${i+1} · ${escape(wiKb(x.bytes))}</span></button>`).join('')}</div>`;
}
// 누르면 이 자리에서 크게 본다. 좌우 화살표로 넘기고 Esc · 닫기 · 바깥 누르기로 닫으면 누른 그림으로 초점이 돌아간다
let wiShotView=null;
function wiShowShot(row,n,from){
  const shots=wiShotList(row),at=shots.findIndex(x=>x.n===n);if(at<0)return;
  if(!wiShotView?.isConnected){
    const box=document.createElement('dialog');box.className='wi-shot-viewer';box.setAttribute('aria-label','화면 사진');
    box.innerHTML='<div class="wi-shot-bar"><strong data-wi-shot-name></strong><span data-wi-shot-size></span><a data-wi-shot-tab target="_blank" rel="noopener">새 탭에서 열기</a><button type="button" data-wi-shot-close>닫기</button></div><div class="wi-shot-pic" data-wi-shot-pic><img data-wi-shot-img alt=""></div>';
    box.addEventListener('click',e=>{if(e.target===box||e.target.closest('[data-wi-shot-close]')||e.target.matches('[data-wi-shot-pic]'))box.close();});
    box.addEventListener('keydown',e=>{if(e.key!=='ArrowRight'&&e.key!=='ArrowLeft')return;const v=box._wi;if(!v||v.shots.length<2)return;e.preventDefault();wiShotPaint((v.at+(e.key==='ArrowRight'?1:v.shots.length-1))%v.shots.length);});
    box.addEventListener('close',()=>{const back=box._wi?.from;box._wi=null;box.querySelector('[data-wi-shot-img]').removeAttribute('src');if(back?.isConnected)back.focus();});
    (document.querySelector('.synk-workspace')||document.body).append(box);wiShotView=box;
  }
  wiShotView._wi={row,shots,at,from};wiShotPaint(at);
  if(!wiShotView.open)wiShotView.showModal();
  wiShotView.querySelector('[data-wi-shot-close]').focus();
}
function wiShotPaint(at){
  const box=wiShotView,v=box?._wi;if(!v)return;v.at=at;const x=v.shots[at],url=wiShotUrl(v.row.id,x.n);
  const name=v.shots.length>1?`화면 사진 ${at+1} / ${v.shots.length}`:'화면 사진',img=box.querySelector('[data-wi-shot-img]');
  box.querySelector('[data-wi-shot-name]').textContent=name;
  box.querySelector('[data-wi-shot-size]').textContent=wiKb(x.bytes);
  box.querySelector('[data-wi-shot-tab]').href=url;
  // 새 그림이 올 때까지 앞 그림이 남지 않게 먼저 비운다(카본 화면 B1). 큰 그림은 이 창의 본문이라 이름을 대체 글로 단다(B2)
  img.alt=name;
  if(img.getAttribute('src')!==url){img.removeAttribute('src');img.src=url;}
}
document.addEventListener('click',event=>{
  const pic=event.target.closest?.('[data-wi-form] [data-wi-shot]');if(!pic)return;
  const s=websiteInquiryState,row=s.data?.items.find(item=>item.id===s.selected);if(!row)return;
  wiShowShot(row,Number(pic.dataset.wiShot),pic);
});
const wiWho=row=>wiSolio(row)?'계정 '+String(row.accountId||'').slice(0,8):row.email;
const wiRegistration=row=>!wiTest(row)&&!['privacy','test'].includes(row?.classification?.category)&&wiProducts.includes(row?.registration?.productId)?row.registration:null;
const wiProductMatch=(row,id)=>row.status!=='closed'&&wiRegistration(row)?.productId===id;
// 답장이 필요 없는 새 관심 등록(사전예약 「대기만」)은 새 문의 · 처리 중 · 메뉴 숫자에서 빼고 관심 등록 집계와 「사전예약 대기」 묶음에서만 본다(서버 crm-hub와 같은 기준).
const wiWaitlist=row=>row?.status==='new'&&wiRegistration(row)?.waitlistOnly===true;
// 집계는 서버 값만 쓴다. 연결·첫 전체 수집·최신 GET이 확인되기 전에는 0건으로 단정하지 않는다.
function wiRegistrationProducts(){
  const s=websiteInquiryState,data=s.data,products=data?.registrations?.products;
  if(s.registrationStale||!data?.connection?.configured||!data.run?.lastSuccessAt||!Array.isArray(products)||products.length!==wiProducts.length)return null;
  const count=value=>Number.isSafeInteger(value)&&value>=0,fields=['records','uniqueEmails','duplicateRecords','waitlistRecords','needsReviewRecords','resubmittedRecords'];
  if(!wiProducts.every(id=>products.filter(p=>p?.id===id).length===1)||!products.every(p=>fields.every(key=>count(p[key]))&&Array.isArray(p.sources)&&p.sources.every(row=>typeof row?.source==='string'&&count(row.records)&&count(row.uniqueEmails))&&
    (p.interests===undefined||Array.isArray(p.interests)&&p.interests.every(row=>typeof row?.label==='string'&&(row.name===undefined||typeof row.name==='string')&&count(row.records)&&count(row.uniqueEmails)))))return null;
  return wiProducts.map(id=>products.find(p=>p.id===id));
}
function wiRegistrations(){
  const s=websiteInquiryState,products=wiRegistrationProducts(),busy=s.loading||s.saving;
  const heading=`<div class="wi-registration-heading"><h2>관심 등록</h2><button type="button" class="btn small" data-wi-action="product" data-product="" aria-pressed="${!s.product}" ${busy?'disabled':''}>전체 문의 보기</button></div>`;
  const intro='<p class="mt-note">종결 · 기능 점검 · 개인정보 문의는 빼요. 고유 이메일은 제품별로 세요. 수강이나 가입을 확정한 사람 수가 아니에요.</p>';
  if(!products){const text=s.loading||s.saving?'관심 등록 집계를 새로 읽고 있어요.':!s.data?.connection?.configured?'읽기 연결 뒤 관심 등록 집계를 확인해요.':!s.data.run?.lastSuccessAt?'첫 전체 수집이 끝나면 관심 등록 집계를 확인해요.':'관심 등록 집계를 확인하지 못했어요. 새로 읽어 주세요.';return `<section class="wi-registrations" aria-label="관심 등록 집계">${heading}<p class="mt-note" role="status">${text}</p></section>`;}
  const cards=products.filter(p=>!wiRetired.includes(p.id)||p.records>0).map(p=>{const metrics=[['등록',p.records,'건'],['고유 이메일',p.uniqueEmails,'개'],['중복 등록',p.duplicateRecords,'건'],['답장 검토',p.needsReviewRecords,'건'],['대기만',p.waitlistRecords,'건'],['재등록',p.resubmittedRecords,'건']];return `<article class="wi-registration-card" data-wi-product-card="${p.id}"><h3><button type="button" data-wi-action="product" data-product="${p.id}" aria-pressed="${s.product===p.id}" ${busy?'disabled':''}>${escape(p.label)}</button></h3><dl>${metrics.map(([label,value,unit])=>`<div><dt>${label}</dt><dd>${mtNum(value)}<small>${unit}</small></dd></div>`).join('')}</dl>${Array.isArray(p.interests)&&p.interests.length?`<details class="wi-sources" open><summary>관심별 등록</summary><ul>${p.interests.map(row=>`<li><strong>${escape(row.name||row.label)}</strong><span>등록 ${mtNum(row.records)}건 · 고유 이메일 ${mtNum(row.uniqueEmails)}개</span></li>`).join('')}</ul><p class="mt-note">둘 다 고른 등록은 두 앱에 각각 세요. 관심별 수를 더하면 전체 등록보다 많을 수 있어요.</p></details>`:''}<details class="wi-sources"><summary>유입별 등록 ${mtNum(p.sources.length)}곳</summary>${p.sources.length?`<ul>${p.sources.map(row=>`<li><strong>${escape(row.source)}</strong><span>등록 ${mtNum(row.records)}건 · 고유 이메일 ${mtNum(row.uniqueEmails)}개</span></li>`).join('')}</ul><p class="mt-note">같은 이메일이 여러 유입에 있으면 각각 세요. 유입별 고유 이메일 수를 더하지 않아요.</p>`:'<p class="mt-note">아직 등록된 유입이 없어요.</p>'}</details></article>`;}).join('');
  return `<section class="wi-registrations" aria-label="관심 등록 집계">${heading}${intro}<div class="wi-registration-grid">${cards}</div></section>`;
}
// 「처리 중」 범위에 보이는 줄: 고객 문의의 새 문의 · 검토 중.
const wiVisibleOpen=row=>!!row&&!wiTest(row)&&['new','reviewing'].includes(row.status)&&!wiWaitlist(row);
function wiCustomer(items){return (items||[]).filter(row=>!wiTest(row));}
// 처리할 문의는 오래 기다린 것부터(접수 순), 끝난 문의는 서버 순서(최근에 바꾼 것부터) 그대로.
const wiOldest=rows=>[...rows].sort((a,b)=>String(a.createdAt||'').localeCompare(String(b.createdAt||'')));
function wiOpenRows(items){const rows=wiCustomer(items);return [...wiOldest(rows.filter(row=>row.status==='new'&&!wiWaitlist(row))),...wiOldest(rows.filter(row=>row.status==='reviewing'))];}
function wiCounts(items){const rows=wiCustomer(items),count=status=>rows.filter(row=>row.status===status).length,waitlist=rows.filter(wiWaitlist).length;return {new:count('new')-waitlist,waitlist,reviewing:count('reviewing'),replied:count('replied'),closed:count('closed'),open:count('new')-waitlist+count('reviewing'),customers:rows.length,tests:(items||[]).length-rows.length,all:(items||[]).length};}
function wiDate(value){const date=new Date(value);return value&&Number.isFinite(date.getTime())?date:null;}
function wiWhen(value,time=true){const date=wiDate(value);if(!date)return '';const year=d=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul',year:'numeric'}).format(d);return new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',...(year(date)!==year(new Date())?{year:'numeric'}:{}),month:'long',day:'numeric',...(time?{hour:'2-digit',minute:'2-digit',hourCycle:'h23'}:{})}).format(date);}
// 목록 줄 끝: 오늘이면 시각, 아니면 날짜.
function wiShort(value){const date=wiDate(value);if(!date)return '';const day=d=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul'}).format(d);return day(date)===day(new Date())?new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(date):wiWhen(value,false);}
function wiTime(value){return wiWhen(value)||'아직 없어요';}
// 수집 줄: 오늘이면 시각만, 아니면 날짜와 시각.
function wiStamp(value){const date=wiDate(value);if(!date)return '';const day=d=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul'}).format(d);return day(date)===day(new Date())?wiClock(value):wiWhen(value);}
function wiEvery(data){const minutes=Number(data?.settings?.intervalMinutes);return Number.isInteger(minutes)&&minutes>0?minutes:null;}
function wiButton(action,label,disabled=false,classes='small'){return `<button class="btn${classes?' '+classes:''}" type="button" data-wi-action="${escape(action)}" ${disabled?'disabled':''}>${escape(label)}</button>`;}
function wiSearchText(row){return [row.email,row.accountId,row.receiptNo,row.type,row.classification?.label,row.message].filter(Boolean).join(' ').toLowerCase();}
function wiStopped(data){return !!data.settings?.enabled&&data.schedulerEnabled===false&&!['failed','running','not-connected'].includes(data.run?.status);}
// 왼쪽 메뉴 숫자: 불러온 자료가 있을 때만, 새 고객 문의 수(내 차례라 코랄을 쓰지 않는다).
function websiteInquiriesNavCount(){const s=websiteInquiryState;if(!s.data||s.identity!==wiIdentity()||state.user?.role!=='admin')return null;return {value:wiCounts(s.data.items).new,tone:'',label:'새 문의'};}
function wiHead(){
  const s=websiteInquiryState,data=s.data,busy=s.saving||s.loading,counts=data?wiCounts(data.items):null;
  const actions=data?`${wiButton('collect','지금 수집',busy||!data.settings?.enabled||!data.connection?.configured,'')}<button type="button" class="btn icon" data-wi-action="reload" aria-label="새로 읽기" title="새로 읽기" ${busy?'disabled':''}>${mtIcon('refresh')}</button>${data.connection?.formId?`<a class="mt-link" href="https://docs.google.com/forms/d/${escape(data.connection.formId)}/edit#responses" target="_blank" rel="noopener noreferrer">Google 원본 열기</a>`:''}`:'';
  const meter=counts?mtMeter([{label:'새 문의',value:counts.new,unit:'건',tone:counts.new?'wait':''},...(counts.waitlist?[{label:'사전예약 대기',value:counts.waitlist,unit:'건'}]:[]),{label:'검토 중',value:counts.reviewing,unit:'건'},{label:'답변 완료',value:counts.replied,unit:'건'},{label:'종결',value:counts.closed,unit:'건'}]):'';
  return mtHead({tool:'inquiries',title:'문의 접수',desc:'홈페이지 문의를 모아 분류와 답변 초안까지 준비해요. 솔리오 앱에서 온 글도 여기서 읽어요. 답장은 직접 보내요.',actions,meter,layout:'desk'});
}
// 수집 줄: 서버 상태 값대로. 주기는 서버 설정(intervalMinutes)에서만 읽는다.
function wiSync(){
  const s=websiteInquiryState,data=s.data,busy=s.saving||s.loading,run=data.run||{},stopped=wiStopped(data),every=wiEvery(data),configured=!!data.connection?.configured;
  const tone=stopped?'off':{'not-connected':'wait',ready:'',paused:'off',running:'info','catching-up':'info',failed:'alert'}[run.status]??'wait';
  const label=stopped?'서버 자동 수집 꺼짐':wiRunStatus[run.status]||'수집 상태 모름';
  const last=run.lastSuccessAt?`마지막 전체 수집 ${wiStamp(run.lastSuccessAt)}`:'아직 끝난 전체 수집이 없어요';
  const next=data.settings?.enabled&&!stopped&&run.nextCheckAt&&['ready','catching-up'].includes(run.status)?` · 다음 수집 ${wiStamp(run.nextCheckAt)}`:'';
  const lines=[`${label}${run.status==='ready'&&!stopped&&every?` · ${every}분마다`:''} · ${last}${next}`];
  if(!configured)lines.push('Google 문의 양식을 읽을 연결이 아직 없어요. 연결 전에는 문의가 없다고 볼 수 없어요.');
  else if(stopped)lines.push('이 서버는 자동 실행이 꺼져 있어 주기적으로 돌지 않아요. 「지금 수집」으로 직접 모아요.');
  else if(run.status==='paused')lines.push(data.schedulerEnabled===false?'이 서버는 자동 실행이 꺼져 있어 설정을 켜도 주기적으로 돌지 않아요. 켠 뒤 「지금 수집」으로 직접 모아요.':every?`켜면 ${every}분마다 새 문의를 모아요.`:'켜면 새 문의를 자동으로 모아요.');
  if(run.error)lines.push(String(run.error));
  const toggle=data.settings?.enabled?'자동 수집 끄기':data.schedulerEnabled===false?'자동 수집 설정 켜기':every?`${every}분마다 자동 수집 켜기`:'자동 수집 켜기';
  return `<div class="wi-sync" data-tone="${tone}"><div class="mt-notice" data-tone="${tone}" role="status">${lines.map((line,index)=>index?`<p>${escape(line)}</p>`:`<strong>${escape(line)}</strong>`).join('')}</div><div class="mt-actions">${wiButton('verify','연결 확인',busy||!configured)}${wiButton('toggle',toggle,busy||!configured)}</div></div>`;
}
function websiteInquiriesPanel(){
  const s=websiteInquiryState;
  if(state.user?.role!=='admin')return `${mtHead({tool:'inquiries',title:'문의 접수',layout:'desk'})}${mtEmpty('회사 관리자만 볼 수 있어요','고객 연락처와 문의 내용이 있어 회사 관리자에게만 보여요.')}`;
  if(s.identity!==wiIdentity())return '<p class="mt-loading" role="status">문의 접수함을 불러오고 있어요.</p>';
  const head=wiHead();
  if(!s.data)return `<div class="wi-panel" aria-busy="${s.loading}">${head}${s.error?mtError(s.error,wiButton('reload','다시 읽기',s.loading)):'<p class="mt-loading" role="status">문의 접수함을 불러오고 있어요.</p>'}</div>`;
  return `<div class="wi-panel" aria-busy="${s.loading}">${head}${s.error?mtError(s.error):''}${wiSync()}${wiRegistrations()}<div class="mt-desk${s.picking?' is-picking':''}">${wiBand()}${wiList()}${wiDetail()}</div><p class="mt-note wi-foot">자동 수집은 분류 · 답변 초안 · 내 할 일까지만 만들어요. 질문 없는 관심 등록은 대기명단에 모아요. 고객에게 답하거나 홍보 목록에 넣지 않아요.</p></div>`;
}
// 휴대폰 띠: 고른 문의의 상태와 분류(위 계기판 숫자와 겹치지 않게). 목록보다 앞에 두어 「바꾸기」로 펼친 목록 위에 「닫기」가 남는다(넓은 화면에서는 숨는다).
function wiBand(){
  const s=websiteInquiryState,row=s.data.items.find(item=>item.id===s.selected);
  return `<div class="mt-list-mobile"><span>${row?`<b>${escape(wiTest(row)?'기능 점검':wiStatus[row.status]||'상태 모름')}</b> · ${escape(wiTest(row)?'기능 점검 응답':row.classification?.label||row.email)}`:'고른 문의 없음'}</span>${s.data.items.length?`<button type="button" class="btn small" data-wi-action="pick" aria-expanded="${s.picking}">${s.picking?'닫기':'바꾸기'}</button>`:''}</div>`;
}
function wiList(){
  const s=websiteInquiryState,data=s.data,items=s.product?data.items.filter(row=>wiProductMatch(row,s.product)):data.items,counts=wiCounts(items),q=s.query.trim().toLowerCase(),hit=row=>!q||wiSearchText(row).includes(q);
  const customers=wiCustomer(items),tests=items.filter(wiTest),all=s.scope==='all';
  const groups=[['new','새 문의',wiOldest(customers.filter(row=>row.status==='new'&&!wiWaitlist(row)))],['reviewing','검토 중',wiOldest(customers.filter(row=>row.status==='reviewing'))],...(all?[['waitlist','사전예약 대기',customers.filter(wiWaitlist)]]:[]),...(all?[['replied','답변 완료',customers.filter(row=>row.status==='replied')],['closed','종결',customers.filter(row=>row.status==='closed')],['test','기능 점검 응답',tests]]:[])].filter(([,,rows])=>rows.length);
  // 줄 하나: 첫 줄은 분류(무엇), 둘째 줄은 이메일 · 문의 첫 줄(누가 · 무엇이라고), 끝에 받은 때. 상태는 점 색과 묶음 이름으로 함께 보인다.
  const item=(row,key)=>{const text=wiSearchText(row),test=wiTest(row),tone=test?'off':wiTones[row.status]||'';return `<button type="button" class="mt-item wi-item" data-wi-open="${escape(row.id)}" data-wi-row="${key}" data-search="${escape(text)}" aria-current="${s.selected===row.id}" ${hit(row)?'':'hidden'}>${test?mtLed(tone):mtLed(tone,wiStatus[row.status]||'')}<span><strong>${escape(test?'기능 점검 응답':row.classification?.label||'분류 확인')}</strong><small><span class="mt-item-text">${escape(wiWho(row))}${wiShotList(row).length?' · 사진 '+wiShotList(row).length+'장':''} · ${escape(wiShortText(row.message))}</span></small></span><span class="mt-item-end">${escape(wiShort(row.createdAt))}</span></button>`;};
  const html=groups.map(([key,title,rows],index)=>`<h2 class="mt-list-group" data-wi-group="${key}" ${rows.some(hit)?'':'hidden'}><span class="mt-num">${String(index+1).padStart(2,'0')}</span>${escape(title)} <b>${mtNum(rows.length)}</b></h2>${rows.map(row=>item(row,key)).join('')}`).join('');
  const tools=items.length?`<div class="mt-list-tools"><label class="mt-search">${mtIcon('search')}<input type="search" data-wi-search value="${escape(s.query)}" placeholder="이메일 · 계정 번호 · 내용 찾기" aria-label="문의 찾기" autocomplete="off"></label><div class="mt-seg" role="group" aria-label="목록 범위">${[['open','처리 중',counts.open,!all],['all','모두',counts.all,all]].map(([id,label,count,on])=>`<button type="button" data-wi-action="scope" data-scope="${id}" aria-pressed="${on}">${label} <b>${mtNum(count)}</b></button>`).join('')}</div></div>`:'';
  const found=groups.some(([,,rows])=>rows.some(hit));
  const empty=!items.length?`<p class="mt-list-empty">${s.product?'이 제품의 진행 중인 관심 등록이 없어요.':!data.connection?.configured?'연결 전이라 비어 있어요.':data.run?.lastSuccessAt?`${escape(wiWhen(data.run.lastSuccessAt))} 수집 · 받은 문의가 없어요.`:'첫 수집 결과를 기다리고 있어요.'}</p>`:!groups.length?`<p class="mt-list-empty">처리할 문의가 없어요.</p>`:'';
  // 「모두」에서만 보이는 줄을 지금 목록(제품 칸으로 거른 목록이면 그 제품)에 있는 것만 건수와 함께 알린다.
  const hidden=[[counts.waitlist,'답장이 필요 없는 사전예약 대기'],[counts.replied,'답변 완료'],[counts.closed,'종결'],[counts.tests,'기능 점검 응답']].filter(([n])=>n).map(([n,label])=>`${label} ${mtNum(n)}건`);
  const foot=!all&&hidden.length?`<p class="mt-note mt-list-foot">${hidden.join(' · ')}은 「모두」에서 봐요.</p>`:'';
  const label=s.product?s.data.registrations?.products?.find(p=>p.id===s.product)?.label:'';
  return `<aside class="mt-list" aria-label="문의 목록">${label?`<p class="wi-product-filter">${escape(label)} · 진행 중인 등록</p>`:''}${tools}${html}<p class="mt-list-empty" data-wi-none ${q&&groups.length&&!found?'':'hidden'}>찾는 문의가 없어요.</p>${empty}${foot}</aside>`;
}
function wiDetail(){
  const s=websiteInquiryState,data=s.data,row=data.items.find(item=>item.id===s.selected),draft=s.draft;
  if(!row||!draft){
    const configured=!!data.connection?.configured,none=!data.items.length;
    const [title,text]=none?(!configured?['연결하면 여기서 문의를 처리해요','문의를 고르면 분류 · 답변 초안 · 처리 상태가 이 자리에 열려요.']:data.run?.lastSuccessAt?['받은 문의가 없어요','새 문의가 오면 분류와 답변 초안을 함께 준비해 둬요.']:['첫 수집을 기다리고 있어요','수집이 끝나면 받은 문의가 여기에 보여요.']):wiOpenRows(data.items).length?['목록에서 문의를 골라요','새 문의와 검토 중인 문의가 위에 와요.']:['처리할 문의가 없어요','답변 완료 · 종결 문의는 목록의 「모두」에서 봐요.'];
    const more=!none&&!wiOpenRows(data.items).length&&s.scope!=='all'?`<button type="button" class="btn small" data-wi-action="scope" data-scope="all" data-wi-pick>모두 보기</button>`:'';
    return `<div class="mt-detail"><div class="mt-detail-empty"><img src="${mtFelt('inquiries')}" alt="" width="120" height="117" decoding="async"><div><strong>${escape(title)}</strong><p>${escape(text)}</p></div>${more}</div></div>`;
  }
  const test=wiTest(row),c=row.classification||{},key=escape(row.id),lock=s.saving||s.loading?'disabled':'',tone=test?'off':wiTones[row.status]||'';
  const href=wiTaskHref(row),registration=wiRegistration(row);
  const chips=`${mtBadge(wiStatus[row.status]||'상태 모름',tone)}${test?mtBadge('기능 점검 · 고객 문의에서 빠짐','off'):''}${registration?mtBadge(registration.waitlistOnly?'관심 등록 · 대기':'관심 등록 · 답장 검토',registration.waitlistOnly?'off':'info'):''}${registration?.resubmitted?mtBadge(registration.waitlistOnly?'재등록':'재등록 · 수동 확인',registration.waitlistOnly?'off':'info'):''}${row.draftEdited?'<span>초안 고침</span>':''}`;
  const solio=wiSolio(row);
  const task=solio?'':href?`<div class="mt-actions"><a class="mt-link" href="${escape(href)}">내 할 일에서 열기</a></div>`:test||registration?.waitlistOnly&&!row.task?'':`<p class="mt-note">${row.task?.state==='unavailable'?'후속 할 일이 지워져 있어요. 자동으로 다시 만들지 않아요.':'후속 할 일을 잇는 중이에요. 다시 수집하면 겹치지 않게 이어요.'}</p>`;
  const registrationNote=registration?`<p class="mt-note wi-registration-note">${escape(registration.label)} · 유입 ${escape(registration.source)}${registration.resubmitted?registration.waitlistOnly?' · 고쳐 다시 낸 사전예약이에요. 답장하지 않고 이메일만 모아요.':' · 이메일이 바뀌었어도 자동으로 합치지 않아요. 원문을 보고 확인해요.':''}${row.status==='closed'?' · 종결되어 집계에서 빠져요.':''}</p>`:'';
  const head=`<div class="mt-detail-head is-plain"><div><div class="mt-chips">${chips}</div><h2>${escape(c.label||'분류 확인')}</h2>${c.reason?`<p>${escape(c.reason)}</p>`:''}${task}</div></div>`;
  const facts=solio?`<dl class="mt-facts wi-facts" data-cols="3"><div><dt>보낸 계정 번호</dt><dd class="wi-email">${escape(row.accountId||'—')}</dd></div><div><dt>접수</dt><dd>${escape(wiTime(row.createdAt))}</dd></div><div><dt>앱 버전 · 받은 번호</dt><dd>${escape(row.appVersion||'—')} · ${escape(row.receiptNo||'—')}</dd></div></dl>`:`<dl class="mt-facts wi-facts" data-cols="3"><div><dt>답변받을 이메일</dt><dd class="wi-email">${escape(row.email)}</dd></div><div><dt>접수</dt><dd>${escape(wiTime(row.createdAt))}</dd></div><div><dt>고른 문의 유형</dt><dd>${escape(row.type||'—')}</dd></div></dl>`;
  const sec=(name,num,title,sum,body,open)=>mtSec({num,title,sum,open:s.folds[name]??open,body,attrs:`id="wi-sec-${name}-${key}" data-wi-fold="${name}"`});
  const status=`<div class="wi-status" role="radiogroup" aria-label="처리 상태">${Object.entries(wiStatus).map(([id,label])=>`<label><input type="radio" name="status" value="${id}" ${draft.status===id?'checked':''}><span>${label}</span></label>`).join('')}</div>`;
  const copied=s.copied[row.id];
  const reply=`${c.nextAction&&!test&&row.status==='reviewing'?`<p class="mt-note wi-hint">${escape(c.nextAction)}</p>`:''}<div class="wi-draft"><p class="wi-draft-bar"><span>초안 · 저장하거나 복사해도 고객에게 보내지 않아요</span><span data-wi-copied>${copied?escape(wiClock(copied)+'에 복사했어요'):''}</span></p><label class="mt-field"><span class="sr-only">답변 초안</span><textarea name="replyDraft" maxlength="6000" rows="9" data-wi-draft placeholder="${test?'기능 점검 응답이라 초안이 없어요.':'고객에게 보낼 답장 초안'}">${escape(draft.replyDraft)}</textarea></label></div><div class="wi-status-row"><span class="wi-status-label">처리 상태</span>${status}</div><p class="mt-note">답변 완료는 메일을 보낸 뒤, 종결은 더 할 일이 없을 때 골라요.</p>`;
  const erasing=wiErasing(row);
  const handle=`<div class="wi-status-row"><span class="wi-status-label">처리 상태</span>${status}</div><p class="mt-note">더 할 일이 없으면 종결을 골라요. 이 화면에서 손님에게 나가는 것은 없어요.</p>`;
  const body=`<fieldset class="wi-fields" ${lock}>${sec('message','01','문의 내용',wiShortText(row.message)+(wiShotList(row).length?' · 사진 '+wiShotList(row).length+'장':''),`<pre class="wi-original">${escape(row.message)}</pre>${wiShots(row)}`,true)}${solio?sec('reply','02','처리 상태',wiStatus[draft.status]||'상태 모름',handle,true):sec('reply','02','답변 초안',draft.replyDraft?`${mtNum(draft.replyDraft.length)}자`:'비어 있어요',reply,true)}${sec('erase','03','문의 지우기',erasing?'지우기 전 확인 중':test?'기능 점검을 다 봤으면':'삭제 요청이 왔을 때',wiErase(row),erasing||s.eraseError?.id===row.id)}</fieldset>`;
  const foot=`<div class="mt-form-foot"><span class="mt-note" data-wi-dirty>${s.dirty?'저장하지 않은 변경이 있어요.':solio?'이 글은 관리자에게만 보여요.':'고객 연락처는 관리자에게만 보여요.'}</span>${solio?'':wiButton('copy','초안 복사',s.saving||!draft.replyDraft)}<button class="btn primary" type="submit" ${lock}>${wiBusy('save')?'저장 중…':'저장'}</button></div>`;
  return `<div class="mt-detail"><form class="wi-sheet" data-wi-form data-wi-detail="${key}">${head}${registrationNote}${wiNow(row,draft)}${facts}${body}${foot}</form>${purposeForm(row,'google')}${salesForm(row,'google')}</div>`;
}
function wiShortText(value){const text=value?String(value).replace(/\s+/g,' ').trim():'';return text?text.length>40?text.slice(0,40)+'…':text:'비어 있어요';}
// 03 문의 지우기: 삭제 요청이 오거나 기수가 끝났을 때만 연다. 「지우기 전에 확인」 → 서버가 Google 원본 상태와 함께 지울 할 일을 알려 주면
// → 「지우기」. 확인은 그 문의 · 그 판(revision)에만 맞고, 판이 바뀌면 처음으로 돌아간다. Google 원본이 남아 있으면 단추 글에 그대로 쓴다.
function wiErasing(row){const e=websiteInquiryState.erasure;return !!e&&e.id===row.id&&e.revision===row.revision;}
// 지금 도는 요청이 무엇인지: 저장 · 지우기 확인 · 지우기마다 단추 글이 따로다(지우는 중에 「저장 중…」이라고 쓰지 않는다).
function wiBusy(kind){const s=websiteInquiryState;return s.saving&&s.busyKind===kind;}
function wiErase(row){
  const s=websiteInquiryState,e=s.erasure,busy=s.saving||s.loading;
  // 확인 · 지우기가 실패한 글은 위 머리가 아니라 이 구역 안에 둔다 — 「지우기 전에 확인」을 다시 누를 자리 바로 위.
  const failed=s.eraseError?.id===row.id?mtError(s.eraseError.text,'','wi-erase-error'):'';
  const solio=wiSolio(row);
  const lead=solio?'삭제 요청이 오면 이 글을 지워요. Google에는 이 글이 없어요.':wiTest(row)?'기능 점검 응답이에요. 다 봤으면 지워도 돼요. Google 원본에서도 그 응답을 지우면 깔끔해요.':'개인정보 삭제 요청이 오면 이 문의를 지워요. Google 원본에서 그 응답을 먼저 지운 뒤 여기서 지워요.';
  if(!wiErasing(row))return `${failed}<p class="mt-note wi-erase-lead">${escape(lead)}</p><div class="mt-actions">${wiButton('erase-check',wiBusy('erase-check')?'확인 중…':'지우기 전에 확인',busy,'small danger')}</div>`;
  const google={deleted:'Google 원본에서는 이미 지웠어요.',present:'Google 원본에 이 응답이 아직 있어요. 원본에서 먼저 지우는 게 순서예요.'}[e.google]||'Google 원본을 확인하지 못했어요. 원본에서 지웠는지 직접 봐요.';
  const formId=s.data?.connection?.formId,source=e.google!=='deleted'&&formId?` <a class="mt-link" href="https://docs.google.com/forms/d/${escape(formId)}/edit#responses" target="_blank" rel="noopener noreferrer">Google 원본 열기</a>`:'';
  const task=['linked','pending'].includes(e.task)?' 이 문의로 만든 「홈페이지 문의 답변 검토」 할 일도 함께 지워요.':e.task==='unreachable'?' 그 할 일은 이제 쓰지 않는 관리자 계정의 방에 있어 그대로 둬요.':'';
  return `<div class="wi-erase" data-wi-erase tabindex="-1" role="group" aria-label="문의 지우기 확인"><strong>이 문의를 지울까요? 되돌릴 수 없어요.</strong><ul>${solio?`<li>이 서버에 있는 글 · 계정 번호 · 앱 버전${wiShotList(row).length?'과 화면 사진 '+wiShotList(row).length+'장':''}을 지워요.</li>`:`<li>이 서버에 있는 문의 내용 · 답변 이메일 · 답변 초안을 지워요.${escape(task)}</li><li data-wi-google="${escape(e.google)}">${escape(google)}${source}</li>`}<li>지운 시각과 줄 번호만 남아요. 같은 응답은 다시 들어오지 않아요.</li></ul><div class="mt-actions">${wiButton('erase',wiBusy('erase')?'지우는 중…':e.google==='present'?'Google 원본은 두고 지우기':'지우기',busy,'small danger')}${wiButton('erase-cancel','그만두기',busy)}</div><p class="mt-note">확인하고 10분이 지나면 다시 확인해요.</p></div>`;
}
// 「지금 할 일」: 저장된 상태로 고른다 — 새 문의 · 검토 중이면 포스터(흰 알약이 화면의 주 단추), 끝났거나 기능 점검이면 옅은 판.
// 이 화면은 메일을 보내지 않으니, 복사한 뒤 「답변 완료로 표시」를 바로 누르게 하고 복사한 시각만 남긴다(「보냄」이라고 쓰지 않는다).
function wiNow(row,draft){const s=websiteInquiryState,tool='inquiries',attrs='data-wi-now',c=row.classification||{},copied=s.copied[row.id],href=wiTaskHref(row),busy=s.saving||s.loading,empty=!String(draft.replyDraft||'').trim(),lock=busy||empty?'disabled':'',noDraft=busy||!draft.replyDraft?'disabled':'';
  const done=`<button type="button" class="mt-link" data-wi-action="replied" ${lock}>답변 완료로 표시</button>`;
  if(wiTest(row))return mtNow({tool,label:'기능 점검',title:'고객 문의가 아니에요',body:escape(c.nextAction||'기능 점검 응답이라 고객 문의 수에서 빠져요.'),tone:'quiet',attrs});
  if(wiSolio(row))return mtNow({tool,label:'솔리오',title:row.status==='closed'?'끝난 글이에요':'솔리오 앱에서 온 글이에요',body:escape(row.status==='closed'?'다시 이어 가려면 상태를 「검토 중」으로 바꿔 저장해요.':c.nextAction||'글을 읽고 처리 상태를 골라요.'),tone:'quiet',attrs});
  if(wiWaitlist(row))return mtNow({tool,label:'관심 등록',title:'안내를 기다리는 등록이에요',body:escape('질문이 없는 대기 등록이에요. 지금 답장할 필요는 없어요. 기존 처리 상태와 연결된 할 일은 그대로 둬요.'),tone:'quiet',attrs});
  if(['new','reviewing'].includes(row.status)&&copied)return mtNow({tool,label:'내 차례',title:'복사한 초안을 메일로 보냈나요?',body:escape(`${wiClock(copied)}에 초안을 복사했어요. 보냈으면 「답변 완료」로 표시해요.`),actions:`${mtPill('답변 완료로 표시',`data-wi-action="replied" ${lock}`)}<button type="button" class="mt-link" data-wi-action="copy" ${noDraft}>다시 복사</button>`,word:'문의',attrs});
  if(row.status==='new')return mtNow({tool,label:'내 차례',title:'답변 초안을 다듬어요',body:escape(c.nextAction||'문의 내용을 읽고 초안을 다듬어요.'),actions:`${mtPill('초안 다듬기','data-wi-action="draft"')}${done}`,word:'문의',attrs});
  if(row.status==='reviewing')return mtNow({tool,label:'내 차례',title:'다듬은 초안을 메일로 보내요',body:escape('초안을 복사해 메일로 보낸 뒤 「답변 완료로 표시」를 눌러요. 이 화면은 메일을 보내지 않아요.'),actions:`${mtPill('초안 복사',`data-wi-action="copy" ${noDraft}`)}${done}`,word:'문의',attrs});
  if(row.status==='replied')return mtNow({tool,label:'답변 완료',title:'답장을 보낸 문의예요',body:escape('더 할 일이 없으면 「종결」로 바꾸고, 내 할 일의 후속 작업도 끝내요.'),actions:href?`<a class="mt-link" href="${escape(href)}">내 할 일에서 열기</a>`:'',tone:'quiet',attrs});
  return mtNow({tool,label:'종결',title:'끝난 문의예요',body:escape('다시 이어 가려면 상태를 「검토 중」으로 바꿔 저장해요.'),tone:'quiet',attrs});
}
function wiClock(value){const date=wiDate(value);return date?new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(date):'';}
function wiTaskHref(row){return row.task?.href&&/^\/\?tab=messenger&panel=tasks&channelId=[^&]+&messageId=[^&]+$/.test(row.task.href)?row.task.href:'';}
// 찾기: 다시 그리지 않고 줄만 숨긴다(입력 칸 초점 유지). 다시 그릴 때는 wiList가 같은 규칙으로 숨긴다.
function wiFilterList(){if(typeof document.querySelectorAll!=='function')return;const q=websiteInquiryState.query.trim().toLowerCase(),seen=new Set();
  for(const row of document.querySelectorAll('[data-wi-row]')){const show=!q||String(row.dataset.search||'').includes(q);row.hidden=!show;if(show)seen.add(row.dataset.wiRow);}
  for(const head of document.querySelectorAll('[data-wi-group]'))head.hidden=!seen.has(head.dataset.wiGroup);
  const none=document.querySelector('[data-wi-none]');if(none)none.hidden=!q||seen.size>0||!document.querySelector('[data-wi-row]');
}
// 초안을 고칠 때는 다시 그리지 않고(쓰던 자리 · 초점 · 한글 조합 유지) 「저장하지 않은 변경」 줄과 복사 단추만 바꾼다.
function wiChanged(field){const s=websiteInquiryState;if(typeof document.querySelector!=='function')return;
  if(field==='replyDraft'&&s.selected&&s.copied[s.selected]){delete s.copied[s.selected];const copied=document.querySelector('[data-wi-copied]');if(copied)copied.textContent='';}
  const note=document.querySelector('[data-wi-dirty]');if(note)note.textContent='저장하지 않은 변경이 있어요.';
  const sum=document.querySelector('[data-wi-fold="reply"] .mt-sum');if(sum)sum.textContent=s.draft?.replyDraft?`${mtNum(s.draft.replyDraft.length)}자`:'비어 있어요';
  const row=s.data?.items.find(item=>item.id===s.selected),now=document.querySelector('[data-wi-now]');if(row&&s.draft&&now&&'outerHTML' in now)now.outerHTML=wiNow(row,s.draft);
  for(const button of document.querySelectorAll?.('[data-wi-action="copy"]')||[])button.disabled=s.saving||!s.draft?.replyDraft;}
function wiShowDraft(){const s=websiteInquiryState;s.folds.reply=true;render();const go=()=>{const box=document.querySelector?.('[data-wi-draft]');box?.scrollIntoView?.({block:'center',behavior:'smooth'});box?.focus?.({preventScroll:true});};if(typeof requestAnimationFrame==='function')requestAnimationFrame(go);}
// 다시 그리면 화면이 맨 위로 튀니, 그린 뒤 이어서 볼 자리를 화면 가운데로 끌어오고 초점을 옮긴다.
function wiReveal(selector){if(!wiActive())return;render();const go=()=>{const node=document.querySelector?.(selector);node?.scrollIntoView?.({block:'center',behavior:'smooth'});node?.focus?.({preventScroll:true});};if(typeof requestAnimationFrame==='function')requestAnimationFrame(go);}
// 확인 판은 상세 맨 아래라 판에 초점을 둔다(「지우기」 단추에는 두지 않는다 — Enter 한 번에 지워지지 않게).
function wiShowErase(){websiteInquiryState.folds.erase=true;wiReveal('[data-wi-erase]');}
// 그만두거나 실패하면 「지우기 전에 확인」으로 돌아간다. 실패 글은 그 구역 안에 둔다.
function wiBackToCheck(){websiteInquiryState.folds.erase=true;wiReveal('[data-wi-action="erase-check"]');}
function wiEraseFailed(id){const s=websiteInquiryState;if(!s.data||s.selected!==id||!s.error){wiRender();return;}s.eraseError={id,text:s.error};s.error='';wiBackToCheck();}
// 저장한 문의를 판에 바로 넣는다. 「처리 중」에서 끝낸 문의는 목록에서 사라지지 않게 「모두」로 넓힌다.
function wiAccept(result){const s=websiteInquiryState,item=result?.item;if(!item?.id||!s.data)return;s.data.items=s.data.items.map(row=>row.id===item.id?item:row);if(s.selected!==item.id)return;wiSelect(item.id);if(s.product&&!wiProductMatch(item,s.product))s.product='';if(s.scope==='open'&&!wiVisibleOpen(item))s.scope='all';}
async function wiMutate(action,body,{keepDraft=false,kind='save'}={}){
  const s=websiteInquiryState,identity=wiIdentity(),selected=s.selected,draft=s.draft,request=++s.request;s.saving=true;s.busyKind=kind;s.loading=false;s.error='';wiRender();
  try{const result=await api('/api/website-inquiries/'+action,body);if(identity!==wiIdentity()||request!==s.request)return null;if(!keepDraft&&s.selected===selected&&s.draft===draft)s.dirty=false;if(kind!=='erase-check')s.registrationStale=true;if(!wiActive())return null;return result||{};}
  catch(error){if(identity===wiIdentity()&&request===s.request){s.error=error.message;if([401,403].includes(error.status)){s.data=null;s.draft=null;s.selected=null;}}return null;}
  finally{if(identity===wiIdentity()&&request===s.request){s.saving=false;s.busyKind='';if(!wiActive()){s.attempted=false;s.registrationStale=true;}wiRender();}}
}
document.addEventListener('input',event=>{
  if(event.target.matches?.('[data-wi-search]')){websiteInquiryState.query=event.target.value;wiFilterList();return;}
  const form=event.target.closest?.('[data-wi-form]'),s=websiteInquiryState;if(!form||s.saving||!s.draft||s.identity!==wiIdentity())return;
  s.draft.replyDraft=String(new FormData(form).get('replyDraft')||'');s.dirty=true;wiChanged(event.target.name);
});
document.addEventListener('change',event=>{
  const form=event.target.closest?.('[data-wi-form]'),s=websiteInquiryState;if(!form||s.saving||!s.draft||s.identity!==wiIdentity())return;
  s.draft.status=String(new FormData(form).get('status')||'new');s.dirty=true;wiChanged(event.target.name);
});
document.addEventListener('submit',async event=>{
  if(!event.target.matches?.('[data-wi-form]'))return;event.preventDefault();
  const s=websiteInquiryState;if(s.saving||s.loading||!s.selected||!s.draft||s.identity!==wiIdentity())return;
  const values=new FormData(event.target),body={...s.draft,replyDraft:String(values.get('replyDraft')||''),status:String(values.get('status')||'')};
  // 솔리오 글에는 답변 초안 칸이 없다. 빈 초안을 보내 「초안 고침」으로 남기지 않는다.
  if(wiSolio(s.data?.items?.find(row=>row.id===s.selected)))delete body.replyDraft;
  if (body.status === 'closed') { const item = s.data?.items?.find((x) => x.id === s.selected); if (item && item.status !== 'closed' && item.salesPurpose) { if (item.salesPurpose.pending) { notify('먼저 문의 목적을 골라 저장해 주세요.'); return; } if (item.salesPurpose.eligible && !confirm('기존 개인별 유입/상담/계약이 삭제되며 접수일별 채널 합계만 보관됩니다. 다시 열어도 복원 불가합니다. 종료하시겠습니까?')) return; } }
  const result=await wiMutate(encodeURIComponent(s.selected),body);if(result){wiAccept(result);await wiLoad();}
});
// 접는 번호 구역의 열림을 기억한다(toggle은 거품이 없어 잡기 단계에서 듣는다).
document.addEventListener('toggle',event=>{const node=event.target;if(node?.matches?.('[data-wi-fold]'))websiteInquiryState.folds[node.dataset.wiFold]=node.open;},true);
const wiSalesState={identity:'',savingId:'',drafts:{},errors:{}};
function wiSalesReset(){Object.assign(wiSalesState,{identity:'',savingId:'',drafts:{},errors:{}});}
function wiSalesEsc(value){return String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
function wiSalesSurface(surface){return ['sns','social','social-workspace'].includes(surface)?'sns':'google';}
function wiSalesIdentity(){return wiIdentity()+'|'+(typeof snswIdentityKey==='function'?snswIdentityKey():'');}
function wiSalesSyncIdentity(){const next=wiSalesIdentity();if(wiSalesState.identity!==next){wiSalesReset();wiSalesState.identity=next;}}
function wiSalesKey(id,surface){return wiSalesSurface(surface)+':'+String(id||'');}
function wiValidYmd(value){
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;
  const [y,m,d]=value.split('-').map(Number),dt=new Date(Date.UTC(y,m-1,d));
  return dt.getUTCFullYear()===y&&dt.getUTCMonth()===m-1&&dt.getUTCDate()===d;
}
function wiSalesChoices(raw){
  if(!Array.isArray(raw))return [];
  const list=[];
  for(const entry of raw){
    if(typeof entry==='string'&&entry)list.push({value:entry,label:entry});
    else if(Array.isArray(entry)&&entry[0]!=null&&String(entry[0]))list.push({value:String(entry[0]),label:String(entry[1]??entry[0])});
    else if(entry&&typeof entry==='object'){
      const value=String(entry.value??entry.id??entry.channel??entry.key??'');
      if(value)list.push({value,label:String(entry.label??entry.name??entry.title??entry.displayName??value)});
    }
  }
  return list;
}
function wiSalesStageInit(value){
  if(value===false)return {mode:'false',date:''};
  if(typeof value==='string'&&wiValidYmd(value))return {mode:'date',date:value};
  return {mode:'null',date:''};
}
function salesForm(item,surface='google'){
  if(!item?.id||!item.salesOutcome||typeof item.salesOutcome!=='object')return '';
  wiSalesSyncIdentity();
  const kind=wiSalesSurface(surface),outcome=item.salesOutcome,key=wiSalesKey(item.id,kind);
  const choices=wiSalesChoices(outcome.choices);
  const initChannel=outcome.overrideChannel!==undefined?(outcome.overrideChannel??''):(outcome.channel??'');
  const initConsult=wiSalesStageInit(outcome.consultation),initContract=wiSalesStageInit(outcome.contract);
  const saved=wiSalesState.drafts[key],useSaved=Boolean(saved&&saved.revision===outcome.revision);
  const channel=useSaved?saved.channel:String(initChannel||'');
  const consultMode=useSaved?saved.consultationMode:initConsult.mode,consultDate=useSaved?saved.consultationDate:initConsult.date;
  const contractMode=useSaved?saved.contractMode:initContract.mode,contractDate=useSaved?saved.contractDate:initContract.date;
  if(channel&&!choices.some(c=>c.value===channel))choices.push({value:channel,label:channel});
  const baseChannel=outcome.channel?choices.find(c=>c.value===outcome.channel)?.label||String(outcome.channel):'';
  const defaultLabel=outcome.overrideChannel==null&&baseChannel?`기본 (${baseChannel})`:'기본 (선택 안 함)';
  const options=`<option value=""${channel===''?' selected':''}>${wiSalesEsc(defaultLabel)}</option>`+choices.map(c=>`<option value="${wiSalesEsc(c.value)}"${c.value===channel?' selected':''}>${wiSalesEsc(c.label)}</option>`).join('');
  const invalid=(consultMode==='date'&&!wiValidYmd(consultDate))||(contractMode==='date'&&!wiValidYmd(contractDate));
  const savingHere=wiSalesState.savingId===key;
  const busy=Boolean(wiSalesState.savingId)||(kind==='sns'?typeof socialWorkspaceState!=='undefined'&&(socialWorkspaceState.busy||socialWorkspaceState.loading):(websiteInquiryState.saving||websiteInquiryState.loading));
  const err=wiSalesState.errors[key]||'';
  const checkedRaw=outcome.checkedOn?`확인일 ${outcome.checkedOn}`:'미확인';
  const hintRaw=invalid?'실제 발생 날짜(YYYY-MM-DD)를 입력해야 저장할 수 있어요.':`유입 채널과 상담 · 계약 결과를 기록해요 · ${checkedRaw}`;
  const revType=typeof outcome.revision==='number'?'number':'string',revVal=String(outcome.revision??'');
  const stageOptions=mode=>`<option value="null"${mode==='null'?' selected':''}>미확인</option><option value="false"${mode==='false'?' selected':''}>진행 안 함</option><option value="date"${mode==='date'?' selected':''}>실제 발생 날짜</option>`;
  if(kind==='sns'){
    return `<form class="sw-sales-form" data-sales-form data-inquiry-id="${wiSalesEsc(item.id)}" data-sales-surface="sns" data-revision="${wiSalesEsc(revVal)}" data-revision-type="${revType}"><fieldset ${busy?'disabled':''}><p class="sw-warning" role="alert" data-sales-error ${err?'':'hidden'}>${wiSalesEsc(err)}</p><div class="sw-reply-bar"><label class="sw-field">유입 채널<select name="channel">${options}</select></label><label class="sw-field">상담<select name="consultation" data-sales-stage="consultation" data-initial-mode="${initConsult.mode}">${stageOptions(consultMode)}</select></label><label class="sw-field">상담일<input type="date" name="consultationDate" data-sales-date="consultation" value="${wiSalesEsc(consultDate)}"${consultMode==='date'?' required':''}></label><label class="sw-field">계약<select name="contract" data-sales-stage="contract" data-initial-mode="${initContract.mode}">${stageOptions(contractMode)}</select></label><label class="sw-field">계약일<input type="date" name="contractDate" data-sales-date="contract" value="${wiSalesEsc(contractDate)}"${contractMode==='date'?' required':''}></label><button class="btn" type="submit" data-sales-submit ${busy||invalid?'disabled':''}>${savingHere?'저장 중…':'상담 결과 저장'}</button></div><p class="sw-note" data-sales-hint data-checked="${wiSalesEsc(checkedRaw)}">${wiSalesEsc(hintRaw)}</p></fieldset></form>`;
  }
  return `<form class="wi-sheet wi-sales" data-sales-form data-inquiry-id="${wiSalesEsc(item.id)}" data-sales-surface="google" data-revision="${wiSalesEsc(revVal)}" data-revision-type="${revType}"><div class="mt-detail-head is-plain"><div><h2>상담 · 계약 결과</h2><p class="mt-note">${wiSalesEsc(checkedRaw)}</p></div></div><div class="mt-notice wi-sales-error" data-tone="alert" role="alert" data-sales-error ${err?'':'hidden'}>${err?`<p>${wiSalesEsc(err)}</p>`:''}</div><fieldset class="wi-fields" ${busy?'disabled':''}><div class="wi-sales-grid"><label class="mt-field"><span>유입 채널</span><select name="channel">${options}</select></label><label class="mt-field"><span>상담</span><select name="consultation" data-sales-stage="consultation" data-initial-mode="${initConsult.mode}">${stageOptions(consultMode)}</select></label><label class="mt-field"><span>상담일</span><input type="date" name="consultationDate" data-sales-date="consultation" value="${wiSalesEsc(consultDate)}"${consultMode==='date'?' required':''}></label><label class="mt-field"><span>계약</span><select name="contract" data-sales-stage="contract" data-initial-mode="${initContract.mode}">${stageOptions(contractMode)}</select></label><label class="mt-field"><span>계약일</span><input type="date" name="contractDate" data-sales-date="contract" value="${wiSalesEsc(contractDate)}"${contractMode==='date'?' required':''}></label></div></fieldset><div class="mt-form-foot"><span class="mt-note" data-sales-hint data-checked="${wiSalesEsc(checkedRaw)}">${wiSalesEsc(hintRaw)}</span><button class="btn primary" type="submit" data-sales-submit ${busy||invalid?'disabled':''}>${savingHere?'저장 중…':'상담 결과 저장'}</button></div></form>`;
}
if(typeof globalThis!=='undefined')globalThis.salesForm=salesForm;
function wiSalesResolveStage(form,name,dateName){
  const select=form.querySelector?.(`[name="${name}"]`),dateInput=form.querySelector?.(`[name="${dateName}"]`);
  let mode=String(select?.value??'null');
  const initMode=String(select?.dataset?.initialMode??mode),date=String(dateInput?.value??'').trim();
  if(mode!=='date'&&date&&mode===initMode)mode='date';
  if(mode==='null'||mode==='')return {ok:true,mode:'null',date:'',value:null};
  if(mode==='false')return {ok:true,mode:'false',date:'',value:false};
  if(mode==='date')return wiValidYmd(date)?{ok:true,mode:'date',date,value:date}:{ok:false,mode:'date',date,value:null};
  if(wiValidYmd(mode))return {ok:true,mode:'date',date:mode,value:mode};
  return {ok:false,mode:'date',date,value:null};
}
function wiSalesReadForm(form){
  const revRaw=String(form.dataset.revision??''),revision=form.dataset.revisionType==='number'?Number(revRaw):revRaw;
  const channelRaw=String(form.querySelector?.('[name="channel"]')?.value??'').trim(),channel=channelRaw?channelRaw:null;
  const consult=wiSalesResolveStage(form,'consultation','consultationDate'),contract=wiSalesResolveStage(form,'contract','contractDate');
  const draft={revision,channel:channelRaw,consultationMode:consult.mode,consultationDate:consult.date,contractMode:contract.mode,contractDate:contract.date};
  if(!consult.ok||!contract.ok)return {ok:false,error:'실제 발생 날짜(YYYY-MM-DD)를 입력해야 저장할 수 있어요.',draft,body:null};
  return {ok:true,error:'',draft,body:{revision,channel,consultation:consult.value,contract:contract.value}};
}
function wiSalesSyncFormDom(form,target){
  wiSalesSyncIdentity();
  const id=String(form.dataset.inquiryId||''),kind=wiSalesSurface(form.dataset.salesSurface);
  if(!id||wiSalesState.savingId)return;
  const stageName=target?.dataset?.salesStage,dateStage=target?.dataset?.salesDate;
  if(stageName){
    target.dataset.initialMode=target.value;
    const dateInput=form.querySelector?.(`[data-sales-date="${stageName}"]`);
    if(dateInput){if(target.value==='date')dateInput.required=true;else{dateInput.required=false;dateInput.value='';}}
  }else if(dateStage){
    const select=form.querySelector?.(`[data-sales-stage="${dateStage}"]`);
    if(select){select.value='date';select.dataset.initialMode='date';target.required=true;}
  }
  const parsed=wiSalesReadForm(form),key=wiSalesKey(id,kind);
  wiSalesState.drafts[key]=parsed.draft;
  if(parsed.ok)delete wiSalesState.errors[key];
  const submitBtn=form.querySelector?.('[data-sales-submit]');if(submitBtn)submitBtn.disabled=!parsed.ok;
  const hint=form.querySelector?.('[data-sales-hint]');
  if(hint){const checked=hint.dataset.checked||'미확인';hint.textContent=parsed.ok?`유입 채널과 상담 · 계약 결과를 기록해요 · ${checked}`:'실제 발생 날짜(YYYY-MM-DD)를 입력해야 저장할 수 있어요.';}
  if(parsed.ok){const errNode=form.querySelector?.('[data-sales-error]');if(errNode){errNode.hidden=true;errNode.textContent='';}}
}
function wiHasUnsavedDraft(id,surface){
  const kind=wiSalesSurface(surface);
  if(kind==='sns'){
    if(typeof socialWorkspaceState!=='undefined'){
      const item=typeof snswRows==='function'?snswRows('inbox').find(r=>r.id===id):null;
      const saved=socialWorkspaceState.forms?.['inbox:'+id];
      if(saved&&saved.replyDraft!==undefined&&String(saved.replyDraft??'')!==String(item?.replyDraft??''))return true;
      const preview=socialWorkspaceState.forms?.['reply-preview:'+id];
      if(preview&&String(preview.body??preview.replyDraft??preview.text??'').trim())return true;
    }
    if(typeof document!=='undefined'&&typeof document.querySelectorAll==='function'){
      const form=[...document.querySelectorAll('[data-sw-form="inbox-update"]')].find(f=>f.dataset?.id===id);
      const box=form?.querySelector?.('[name="replyDraft"]');
      if(box&&box.value!==box.defaultValue)return true;
    }
    return false;
  }
  const s=websiteInquiryState;
  if(s.selected===id&&s.dirty)return true;
  const box=typeof document!=='undefined'?document.querySelector?.('[data-wi-form] [name="replyDraft"]'):null;
  return Boolean(s.selected===id&&box&&box.value!==box.defaultValue);
}
function wiSalesGuard(surface){
  const kind=wiSalesSurface(surface);
  return {user:wiIdentity(),sns:kind==='sns'&&typeof snswGuard==='function'?snswGuard():null};
}
function wiSalesAlive(guard,surface){
  if(!state.user||!guard.user||guard.user!==wiIdentity())return false;
  if(wiSalesSurface(surface)==='sns'&&guard.sns&&typeof snswAlive==='function')return snswAlive(guard.sns);
  return true;
}
function wiSalesPatchDom(id,surface){
  if(typeof document==='undefined'||typeof document.querySelectorAll!=='function')return;
  const kind=wiSalesSurface(surface),key=wiSalesKey(id,kind),err=wiSalesState.errors[key]||'',savingHere=wiSalesState.savingId===key,busy=Boolean(wiSalesState.savingId);
  for(const form of document.querySelectorAll('[data-sales-form]')){
    if(form.dataset.inquiryId!==id||wiSalesSurface(form.dataset.salesSurface)!==kind)continue;
    const fieldset=form.querySelector('fieldset');if(fieldset)fieldset.disabled=busy;
    const parsed=wiSalesReadForm(form),submitBtn=form.querySelector('[data-sales-submit]');
    if(submitBtn){submitBtn.disabled=busy||!parsed.ok;submitBtn.textContent=savingHere?'저장 중…':'상담 결과 저장';}
    const errNode=form.querySelector('[data-sales-error]');
    if(errNode){errNode.hidden=!err;if(kind==='google')errNode.innerHTML=err?`<p>${wiSalesEsc(err)}</p>`:'';else errNode.textContent=err;}
  }
}
function wiSalesPaint(id,surface){
  const kind=wiSalesSurface(surface);
  if(kind==='sns'){if(typeof snswActive==='function'&&snswActive()&&typeof snswRender==='function'){snswRender();return;}}
  else if(wiActive()){wiRender();return;}
  wiSalesPatchDom(id,kind);
}
document.addEventListener('input',event=>{const form=event.target?.closest?.('[data-sales-form]');if(form)wiSalesSyncFormDom(form,event.target);});
document.addEventListener('change',event=>{const form=event.target?.closest?.('[data-sales-form]');if(form)wiSalesSyncFormDom(form,event.target);});
document.addEventListener('submit',async event=>{
  const form=event.target;if(!form?.matches?.('[data-sales-form]'))return;
  event.preventDefault();
  const id=String(form.dataset.inquiryId||''),kind=wiSalesSurface(form.dataset.salesSurface);
  if(!id||!state.user)return;
  wiSalesSyncIdentity();
  if(wiSalesState.savingId)return;
  if(kind==='google'&&(websiteInquiryState.saving||websiteInquiryState.loading||websiteInquiryState.identity&&websiteInquiryState.identity!==wiIdentity()))return;
  if(kind==='sns'&&typeof socialWorkspaceState!=='undefined'&&(socialWorkspaceState.busy||socialWorkspaceState.loading))return;
  const key=wiSalesKey(id,kind),parsed=wiSalesReadForm(form);
  wiSalesState.drafts[key]=parsed.draft;
  if(!parsed.ok){wiSalesState.errors[key]=parsed.error;wiSalesPaint(id,kind);return;}
  const hasDraft=wiHasUnsavedDraft(id,kind);
  if(hasDraft&&!confirm('저장하지 않은 답변 초안 변경을 버릴까요?'))return;
  const guard=wiSalesGuard(kind);
  wiSalesState.savingId=key;delete wiSalesState.errors[key];
  if(kind==='google'){websiteInquiryState.saving=true;websiteInquiryState.busyKind='sales';websiteInquiryState.error='';}
  else if(typeof socialWorkspaceState!=='undefined'){socialWorkspaceState.busy=true;socialWorkspaceState.error='';socialWorkspaceState.notice='';}
  wiSalesPaint(id,kind);
  let ok=false;
  try{
    await api('/api/website-inquiries/'+encodeURIComponent(id)+'/sales',parsed.body);
    if(!wiSalesAlive(guard,kind))return;
    ok=true;delete wiSalesState.drafts[key];delete wiSalesState.errors[key];
    if(kind==='sns'){
      if(typeof socialWorkspaceState!=='undefined'){
        if(hasDraft&&socialWorkspaceState.forms){delete socialWorkspaceState.forms['inbox:'+id];delete socialWorkspaceState.forms['reply-preview:'+id];}
        socialWorkspaceState.busy=false;socialWorkspaceState.notice='상담 결과를 저장했어요.';socialWorkspaceState.attempted=false;
      }
      if(typeof snswLoad==='function')await snswLoad(true);
    }else{
      if(websiteInquiryState.selected===id)websiteInquiryState.dirty=false;
      websiteInquiryState.saving=false;websiteInquiryState.busyKind='';websiteInquiryState.registrationStale=true;
      if(typeof notify==='function')notify('상담 결과를 저장했어요.');
      await wiLoad();
    }
  }catch(error){
    if(!wiSalesAlive(guard,kind))return;
    const message=error?.message||'상담 결과를 저장하지 못했어요.';
    wiSalesState.errors[key]=message;
    if(kind==='google'&&[401,403].includes(error?.status)){websiteInquiryState.error=message;websiteInquiryState.data=null;websiteInquiryState.draft=null;websiteInquiryState.selected=null;}
    else if(kind==='sns'&&typeof socialWorkspaceState!=='undefined'&&[401,403].includes(error?.status)){socialWorkspaceState.error=message;socialWorkspaceState.data=null;socialWorkspaceState.detail=null;}
  }finally{
    if(wiSalesState.savingId===key)wiSalesState.savingId='';
    if(kind==='google'&&websiteInquiryState.busyKind==='sales'){websiteInquiryState.saving=false;websiteInquiryState.busyKind='';}
    if(kind==='sns'&&typeof socialWorkspaceState!=='undefined'&&socialWorkspaceState.busy)socialWorkspaceState.busy=false;
    if(!ok&&wiSalesAlive(guard,kind))wiSalesPaint(id,kind);
  }
});
document.addEventListener('click',async event=>{
  // 새 탭으로 여는 링크(Google 원본 열기)는 이 화면을 떠나지 않으니 초안 버리기를 묻지 않는다.
  const link=event.target.closest?.('[data-wi-form] a[href]:not([target="_blank"])');if(link){if(!wiCanLeave())event.preventDefault();return;}
  const open=event.target.closest?.('[data-wi-open]'),button=event.target.closest?.('[data-wi-action]'),s=websiteInquiryState;
  if((!open&&!button)||s.saving||!wiActive()||s.identity!==wiIdentity())return;
  if(open){if(s.selected===open.dataset.wiOpen){s.picking=false;wiRender();return;}if(wiCanLeave()){wiSelect(open.dataset.wiOpen);s.picking=false;s.folds={};wiRender();}return;}
  if(button.disabled)return;
  const action=button.dataset.wiAction;
  if(s.loading&&!['pick','scope','draft','copy'].includes(action))return;
  if(action==='copy'){try{await navigator.clipboard.writeText(s.draft.replyDraft);if(s.selected)s.copied[s.selected]=new Date().toISOString();notify('답변 초안을 복사했어요.');wiRender();}catch{s.error='복사하지 못했어요. 초안 칸에서 글을 골라 직접 복사해요.';wiRender();}return;}
  if(action==='draft'){wiShowDraft();return;}
  if(action==='pick'){s.picking=!s.picking;wiRender();return;}
  // 복사해 메일로 보낸 뒤: 지금 고친 초안과 함께 「답변 완료」로 저장한다(버리는 게 아니라 저장이라 떠나기 확인을 거치지 않는다).
  if(action==='replied'){if(!s.selected||!s.draft||!String(s.draft.replyDraft||'').trim())return;const id=s.selected,body={revision:s.draft.revision,status:'replied',replyDraft:s.draft.replyDraft};const result=await wiMutate(encodeURIComponent(id),body);if(result){delete s.copied[id];wiAccept(result);notify('「답변 완료」로 바꿨어요.');await wiLoad();}return;}
  if(action==='scope'){s.scope=button.dataset.scope==='all'?'all':'open';if(button.hasAttribute?.('data-wi-pick'))s.picking=true;wiRender();return;}
  if(action==='product'){const product=button.dataset.product;if(product&&!wiProducts.includes(product)||!wiCanLeave())return;s.product=product||'';s.scope='all';const rows=s.data.items.filter(row=>!s.product||wiProductMatch(row,s.product));if(!rows.some(row=>row.id===s.selected))wiSelect(rows[0]?.id);s.picking=true;wiRender();return;}
  // 지우기 확인은 쓰던 초안을 그대로 둔다(아직 아무것도 지우지 않았다). 지우면 초안도 문의와 함께 사라지니 떠나기 확인을 거치지 않는다.
  if(action==='erase-check'){const row=s.data?.items.find(item=>item.id===s.selected);if(!row)return;s.eraseError=null;const result=await wiMutate(encodeURIComponent(row.id)+'/erase-check',{revision:row.revision},{keepDraft:true,kind:'erase-check'});
    if(result?.erasure?.id===row.id&&s.selected===row.id){s.erasure=result.erasure;wiShowErase();}else if(!result)wiEraseFailed(row.id);return;}
  if(action==='erase-cancel'){s.erasure=null;s.eraseError=null;wiBackToCheck();return;}
  if(action==='erase'){const e=s.erasure;if(!e||e.id!==s.selected)return;const result=await wiMutate(encodeURIComponent(e.id)+'/erase',{revision:e.revision,token:e.token},{kind:'erase'});s.erasure=null;
    if(!result?.erased){wiEraseFailed(e.id);return;}
    if(s.data)s.data.items=s.data.items.filter(row=>row.id!==e.id);delete s.copied[e.id];s.selected=null;s.draft=null;s.dirty=false;s.folds={};s.eraseError=null;
    notify(result.erased.task==='removed'?'문의와 그 할 일을 지웠어요.':result.erased.task==='unreachable'?'문의를 지웠어요. 할 일은 그 관리자 계정의 방에 그대로 있어요.':'문의를 지웠어요.');
    // 지운 뒤에는 새로 열린 문의의 목록 줄에 초점을 둔다(지운 단추와 함께 초점이 사라지지 않게).
    await wiLoad();wiReveal('[data-wi-open][aria-current="true"]');return;}
  if(!wiCanLeave())return;
  if(action==='reload'){if(s.dirty&&s.selected)wiSelect(s.selected);s.dirty=false;await wiLoad();return;}
  if(action==='toggle'){if(await wiMutate('configure',{enabled:!s.data.settings.enabled,revision:s.data.settings.revision},{kind:'sync'}))await wiLoad();}
  if(action==='verify'||action==='collect'){if(await wiMutate(action,{},{kind:'sync'}))await wiLoad();}
});
// 확인 판에서 Esc는 「그만두기」와 같다(지우지 않는다).
document.addEventListener('keydown',event=>{
  const s=websiteInquiryState;if(event.key!=='Escape'||!event.target?.closest?.('[data-wi-erase]')||s.saving||!wiActive()||s.identity!==wiIdentity())return;
  event.preventDefault();s.erasure=null;s.eraseError=null;wiBackToCheck();
});

function purposeForm(item, surface) {
  const p = item && item.salesPurpose;
  if (!p || typeof p !== 'object' || p.closed === true || p.editable === false) return '';
  const id = p.id ?? item.id;
  if (id == null || id === '') return '';
  const esc = typeof wiSalesEsc === 'function'
    ? wiSalesEsc
    : (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  const rawRev = p.revision !== undefined ? p.revision : item.revision;
  const dec = p.decision === 'product' || p.decision === 'privacy' || p.decision === 'other' ? p.decision : '';
  const rawId = typeof wiSalesIdentity === 'function' ? wiSalesIdentity() : (typeof wiSalesIdentity !== 'undefined' ? wiSalesIdentity : '');
  const ident = rawId && typeof rawId === 'object' ? JSON.stringify(rawId) : String(rawId || '');
  const clsMsg = '', draftMsg = '';
  return `<form class="wi-purpose-form" data-purpose="1" data-surface="${esc(String(surface || 'google'))}" data-id="${esc(String(id))}" data-revision="${esc(rawRev == null ? '' : String(rawRev))}" data-rev-type="${rawRev === null ? 'null' : typeof rawRev}" data-eligible="${p.eligible ? '1' : '0'}" data-suspected="${p.suspected ? '1' : '0'}" data-decision="${esc(dec)}" data-identity="${esc(ident)}">` +
    (clsMsg ? `<span data-purpose-classification>${esc(clsMsg)}</span>` : '') +
    (draftMsg ? `<span data-purpose-draft-basis>${esc(draftMsg)}</span>` : '') +
    `<select name="decision" aria-label="문의 목적 분류">` +
    `<option value=""${!dec ? ' selected' : ''}>확인 대기</option>` +
    `<option value="product"${dec === 'product' ? ' selected' : ''}>영업</option>` +
    `<option value="privacy"${dec === 'privacy' ? ' selected' : ''}>개인정보 권리 요청</option>` +
    `<option value="other"${dec === 'other' ? ' selected' : ''}>일반·비영업</option>` +
    `</select><button type="submit">저장</button><span data-purpose-msg role="alert"></span></form>`;
}

async function handlePurposeSubmit(e) {
  const raw = e?.currentTarget?.dataset?.purpose === '1' ? e.currentTarget : e?.target;
  const form = raw?.dataset?.purpose === '1' ? raw : (typeof raw?.closest === 'function' ? raw.closest(`form[data-purpose='1']`) : null);
  if (!form) return;
  if (typeof e?.preventDefault === 'function') e.preventDefault();
  const id = String(form.dataset.id || '').trim();
  const kind = typeof wiSalesSurface === 'function' ? wiSalesSurface(form.dataset.surface) : (form.dataset.surface === 'sns' ? 'sns' : 'google');
  if (!id || !state.user) return;
  const curIdent = wiSalesIdentity() || ''; if (!curIdent || curIdent !== (form.dataset.identity || '')) return;
  if (typeof wiSalesSyncIdentity === 'function') wiSalesSyncIdentity();
  if (wiSalesState.savingId) return;
  if (kind === 'google' && (websiteInquiryState.saving || websiteInquiryState.loading)) return;
  if (kind === 'sns' && typeof socialWorkspaceState !== 'undefined' && (socialWorkspaceState.busy || socialWorkspaceState.loading)) return;
  const sub = e?.submitter;
  let field = 'purpose', rawVal = null;
  if (sub && (typeof sub.hasAttribute === 'function' ? sub.hasAttribute('value') : sub.value != null && sub.value !== '')) {
    if (sub.name === 'decision' || sub.name === 'purpose') field = sub.name;
    rawVal = sub.value;
  } else {
    const ctrl = typeof form.querySelector === 'function' ? form.querySelector(`[name='purpose'],[name='decision'],select`) : (form.elements?.purpose || form.elements?.decision || null);
    if (ctrl) {
      if (ctrl.name === 'decision' || ctrl.name === 'purpose') field = ctrl.name;
      rawVal = ctrl.value;
    } else if (typeof FormData === 'function') {
      try {
        const fd = new FormData(form);
        if (fd.has('purpose')) { field = 'purpose'; rawVal = fd.get('purpose'); }
        else if (fd.has('decision')) { field = 'decision'; rawVal = fd.get('decision'); }
      } catch {}
    }
  }
  if (rawVal === null || rawVal === undefined) return;
  const nextVal = String(rawVal).trim();
  const hasDraft = wiHasUnsavedDraft(id, kind);
  if (hasDraft && !confirm('저장하지 않은 답변 초안 변경을 버릴까요?')) return;
  if ((nextVal === 'privacy' || nextVal === 'other') && !confirm('상담·계약 결과를 지워요. 계속할까요?')) return;
  if (!wiSalesIdentity() || wiSalesIdentity() !== curIdent || curIdent !== (form.dataset.identity || '')) return;
  if (wiSalesState.savingId) return;
  if (kind === 'google' && (websiteInquiryState.saving || websiteInquiryState.loading)) return;
  if (kind === 'sns' && typeof socialWorkspaceState !== 'undefined' && (socialWorkspaceState.busy || socialWorkspaceState.loading)) return;
  const body = { decision: nextVal || null };
  const revType = form.dataset.revType, revRaw = form.dataset.revision ?? '';
  if (revType === 'null') body.revision = null;
  else if (revType === 'number') body.revision = Number(revRaw);
  else if (revType === 'string') body.revision = revRaw;
  else if (revType === 'boolean') body.revision = revRaw === 'true';
  else if (revType !== 'undefined' && revRaw.trim() !== '') body.revision = Number.isFinite(Number(revRaw)) ? Number(revRaw) : revRaw;
  const guard = wiSalesGuard(kind);
  const lock = 'purpose:' + kind + ':' + id + ':' + (handlePurposeSubmit._seq = (handlePurposeSubmit._seq || 0) + 1);
  let holdsLock = true, ok = false;
  wiSalesState.savingId = lock;
  if (kind === 'google') {
    websiteInquiryState.saving = true;
    websiteInquiryState.busyKind = 'purpose';
    websiteInquiryState.error = '';
    handlePurposeSubmit._gLock = lock;
  } else if (typeof socialWorkspaceState !== 'undefined') {
    socialWorkspaceState.busy = true;
    socialWorkspaceState.error = '';
    socialWorkspaceState.notice = '';
    handlePurposeSubmit._sLock = lock;
  }
  if (typeof render === 'function') render();
  try {
    await api('/api/website-inquiries/' + encodeURIComponent(id) + '/purpose', body);
    if (!wiSalesAlive(guard, kind)) return;
    ok = true;
    holdsLock = false;
    if (wiSalesState.savingId === lock) wiSalesState.savingId = '';
    if ((nextVal === 'privacy' || nextVal === 'other') && typeof wiSalesKey === 'function') {
      const sKey = wiSalesKey(id, kind);
      if (wiSalesState.drafts) delete wiSalesState.drafts[sKey];
      if (wiSalesState.errors) delete wiSalesState.errors[sKey];
    }
    if (kind === 'sns') {
      if (typeof socialWorkspaceState !== 'undefined') {
        if (hasDraft && socialWorkspaceState.forms) {
          delete socialWorkspaceState.forms['inbox:' + id];
          delete socialWorkspaceState.forms['reply-preview:' + id];
        }
        if (handlePurposeSubmit._sLock === lock) socialWorkspaceState.busy = false;
        socialWorkspaceState.notice = '문의 목적을 저장했어요.';
        socialWorkspaceState.attempted = false;
      }
      if (typeof snswLoad === 'function') await snswLoad(true);
      else if (typeof render === 'function') render();
    } else {
      if (websiteInquiryState.selected === id) websiteInquiryState.dirty = false;
      if (websiteInquiryState.busyKind === 'purpose' && handlePurposeSubmit._gLock === lock) {
        websiteInquiryState.saving = false;
        websiteInquiryState.busyKind = '';
      }
      websiteInquiryState.registrationStale = true;
      if (typeof notify === 'function') notify('문의 목적을 저장했어요.');
      if (typeof wiLoad === 'function') await wiLoad();
      else if (typeof render === 'function') render();
    }
  } catch (error) {
    if (!wiSalesAlive(guard, kind)) return;
    const message = error?.message || '문의 목적을 저장하지 못했어요.';
    if (kind === 'google') {
      websiteInquiryState.error = message;
      if ([401, 403].includes(error?.status)) {
        websiteInquiryState.data = null;
        websiteInquiryState.draft = null;
        websiteInquiryState.selected = null;
      }
    } else if (typeof socialWorkspaceState !== 'undefined') {
      socialWorkspaceState.error = message;
      if ([401, 403].includes(error?.status)) {
        socialWorkspaceState.data = null;
        socialWorkspaceState.detail = null;
      }
    }
  } finally {
    if (wiSalesState.savingId === lock) wiSalesState.savingId = '';
    if (wiSalesAlive(guard, kind)) {
      if (holdsLock) {
        if (kind === 'google' && websiteInquiryState.busyKind === 'purpose' && handlePurposeSubmit._gLock === lock) {
          websiteInquiryState.saving = false;
          websiteInquiryState.busyKind = '';
        } else if (kind === 'sns' && typeof socialWorkspaceState !== 'undefined' && socialWorkspaceState.busy && handlePurposeSubmit._sLock === lock) {
          socialWorkspaceState.busy = false;
        }
      }
      if (!ok && typeof render === 'function') render();
    }
  }
}

if (typeof document !== 'undefined' && document.addEventListener) {
  document.addEventListener('submit', handlePurposeSubmit);
}
