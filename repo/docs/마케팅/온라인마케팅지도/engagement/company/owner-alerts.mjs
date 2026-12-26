import {randomUUID} from 'node:crypto';
import {workspaceOwner} from './workspace-owner.mjs';

// 대표 알림(관리자 직접부여 설계 2절 「하루 상한과 대표 알림」). 반 · 명부 · 이용 권한 쓰기와 관리자 올리기 · 내리기가 끝날 때마다
// 회사 주인에게 메신저 알림을 한 줄 남긴다. 기본 대표 알림은 기기 알림(web push)으로도 가며, 솔리오 의뢰는 새로 연결한 알림만 기기에 보낸다. 이전 알림을 다시 울리지 않는다. 자동화 알림과 같은 꼴로 messenger에 넘긴다.
const KIND='ownerAlerts',PREFIX='owner-alert:',HREF='/?tab=admin',KEEP=200,KEEP_MS=90*86400000,INTERNAL_ONLY=new Set(['solio-ask','solio-trouble']);
const isInternal=action=>INTERNAL_ONLY.has(action);
const linked=row=>typeof row.orderId==='string'&&/^[a-f0-9]{32}$/.test(row.orderId);
const solioLink=row=>'/?tab=admin#solioNotice='+row.id;
const byNewest=(a,b)=>b.createdAt.localeCompare(a.createdAt)||b.id.localeCompare(a.id);
const fail=(message,status=400)=>Object.assign(new Error(message),{status});

export function createOwnerAlertsService({store,clock=()=>new Date().toISOString(),onChange=()=>{},onInternalChange=onChange}){
  const notify=(ids,emit=onChange)=>{if(!ids.length)return;try{emit([...new Set(ids)]);}catch{/* 알림 줄은 저장돼 있어 다음 읽기에 보인다. */}};
  function current(user){const live=store.get('users',typeof user==='string'?user:user?.id);if(!live?.active)throw fail('먼저 로그인해 주세요.',401);return live;}
  function prune(ownerId,at,internal,addedId){
    // 같은 밀리초에 보관 한도를 넘겨도 방금 넣은 의뢰를 지우지 않는다. 기존 대표 알림은 원래 순서와 한도를 쓴다.
    const rows=store.all(KIND).filter(row=>row.ownerId===ownerId&&isInternal(row.action)===internal&&(!internal||row.id!==addedId));
    if(internal)rows.reverse(); // store.all은 rowid 오름차순이다. 같은 시각엔 마지막 입력부터 남긴다.
    rows.sort((a,b)=>b.createdAt.localeCompare(a.createdAt));
    const limit=internal?KEEP-1:KEEP;
    const cutoff=Date.parse(at)-KEEP_MS;
    rows.forEach((row,index)=>{if(index>=limit||Date.parse(row.createdAt)<cutoff)store.remove(KIND,row.id);});
  }
  // 이름 · 이메일은 적지 않는다. 화면 글은 그때 만든 한 줄만 둔다.
  const safeHref=value=>typeof value==='string'&&/^\/\?[A-Za-z0-9._~:/?#[\]@!$&'()*+,;=%-]{1,300}$/.test(value)?value:null;
  function record({actorId,action,text,href=null,orderId=null,afterWrite=null}){
    const owner=workspaceOwner(store);if(!owner)return null;
    const at=clock(),id=randomUUID(),link=safeHref(href);
    const row={schema:1,id,ownerId:owner.id,actorId:actorId||null,action:String(action||'').slice(0,60),text:String(text||'').slice(0,300),...(link?{href:link}:{}),createdAt:at,readAt:null};
    const internal=isInternal(row.action);
    if(internal&&linked({orderId}))row.orderId=orderId;
    store.transaction(()=>{store.put(KIND,id,row);prune(owner.id,at,internal,id);if(afterWrite)afterWrite(row);});
    notify([owner.id],internal&&!linked(row)?onInternalChange:onChange);return row;
  }
  // 목록과 읽음 처리 모두 같은 시점의 대표 자격으로 판단한다.
  function visibleTo(user){
    const boss=workspaceOwner(store)?.id===user.id;
    return row=>row?.ownerId===user.id&&(boss||!isInternal(row.action));
  }
  function projected(user){
    const owned=store.all(KIND).filter(visibleTo(user));
    const rows=[
      ...owned.filter(row=>!isInternal(row.action)).sort(byNewest).slice(0,KEEP),
      ...owned.filter(row=>isInternal(row.action)).sort(byNewest).slice(0,KEEP),
    ].sort(byNewest);
    return rows
      .map(row=>({id:PREFIX+row.id,kind:'admin_grant',title:row.action==='cs-follow-up'?(row.text.startsWith('솔리오')?'솔리오 앱 글 확인':'홈페이지 문의 답장 확인'):row.action==='cs-urgent'?'긴급 고객 문의':row.action==='community-overdue'?'커뮤니티 신고 72시간 넘음':row.action==='solio-ask'?'솔리오 맡기기 새 의뢰':row.action==='solio-trouble'?'솔리오 맡기기 문제 신고':'관리자 화면 기록',text:row.text,body:row.text,createdAt:row.createdAt,readAt:row.readAt||null,unread:!row.readAt,href:isInternal(row.action)?solioLink(row):safeHref(row.href)||(row.action==='cs-urgent'?'/?tab=crm&section=inquiries':HREF),...(isInternal(row.action)&&!linked(row)?{pushEligible:false}:{}),message:null}));
  }
  // 링크에는 알림 번호만 둔다. 대표가 바뀌면 이전 알림으로 주문을 열 수 없다.
  function orderForNotice(userId,notice){
    if(!userId||workspaceOwner(store)?.id!==userId)return null;
    const row=store.get(KIND,notice);
    if(!row||row.ownerId!==userId||!isInternal(row.action))return null;
    if(linked(row))return row.orderId;
    // 연결 번호가 없던 첫 비공개 시험만 지원한다. 실제 주문이나 여러 후보는 추정하지 않는다.
    if(row.action!=='solio-ask'||row.orderId!=null)return null;
    const at=Date.parse(row.createdAt);
    const candidates=store.all('solioOrders').filter(order=>order.mode==='TEST'&&
      Number.isSafeInteger(order.asked?.at)&&at>=order.asked.at&&at-order.asked.at<1000);
    if(candidates.length!==1)return null;
    const same=store.all(KIND).filter(item=>item.ownerId===userId&&item.action==='solio-ask'&&
      Math.abs(Date.parse(item.createdAt)-at)<1000);
    return same.length===1?candidates[0].id:null;
  }
  function list(user){user=current(user);const notifications=projected(user);return {notifications,unreadCount:notifications.filter(row=>row.unread).length};}
  function read(user,id){
    user=current(user);
    const key=typeof id==='string'&&id.startsWith(PREFIX)?id.slice(PREFIX.length):'',row=key&&store.get(KIND,key);
    if(!row||!visibleTo(user)(row))throw fail('알림을 찾을 수 없습니다.',404);
    if(!row.readAt){store.put(KIND,key,{...row,readAt:clock()});notify([user.id],isInternal(row.action)?onInternalChange:onChange);}
    return {ok:true,id,unreadCount:projected(user).filter(item=>item.unread).length};
  }
  function readAll(user){
    user=current(user);const unread=store.all(KIND).filter(visibleTo(user)).filter(row=>!row.readAt);
    if(unread.length){const at=clock();store.transaction(()=>{for(const row of unread)store.put(KIND,row.id,{...row,readAt:at});});notify([user.id],unread.every(row=>isInternal(row.action))?onInternalChange:onChange);}
    return {ok:true,count:unread.length,unreadCount:0};
  }
  return {record,list,read,readAll,orderForNotice,owns:id=>typeof id==='string'&&id.startsWith(PREFIX)};
}
